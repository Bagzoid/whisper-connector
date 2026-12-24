import {wire} from './secure-wire.mjs';
import {handleProtected,descriptor} from './secure.mjs';
import {stableRoute} from './identity.mjs';
import {logFailure} from './diagnostics.mjs';
import pkg from '../package.json' with {type:'json'};
import { failure, failures } from './failures.mjs';
import { readFileSync, existsSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { credentials, savePrivate, resolveProfile } from './config.mjs';
import { doctor, askSession, lostThread } from './agents.mjs';
import { openCodex, openThread, ask, quotaSnapshot } from './codex.mjs';
import { devicePost, run } from './bridge.mjs';

export function loadDevice(server) {
  const state = JSON.parse(readFileSync(credentials,'utf8'));
  if (!state.connectionId || !state.token || state.server !== server) throw Error('Wrong server');
  return state;
}
export async function login(config, code, send = devicePost) {
  if (existsSync(credentials) || !code) throw Error('Already paired or missing code');
  const {server,device:label} = config;
  const {connectionId,token,kind} = await send(server,'pair',{label,code});
  if (!connectionId || !token || kind !== 'device') throw Error('Pairing rejected');
  savePrivate({server,label,connectionId,token,profiles:[]});
}
export async function logout(server, send = devicePost) {
  const {connectionId,token} = loadDevice(server);
  await send(server,'revoke',{connectionId},token);
  unlinkSync(credentials);
}

export async function check(profile) {
  const p = resolveProfile(profile);
  if (p.kind !== 'codex') await doctor(p.kind,p.cwd,p);
  else {
    const client = await openCodex(p.cwd,p.bin);
    try { await openThread(client,p.cwd,null,p); await inspectCodex(client,p); } finally { client.close(); }
  }
  return p;
}

export function destinations(profiles, saved) {
  return profiles.map(profile => {
    if(profile.id)return stableRoute(profile,saved);
    // Pre-v2 keys represent manual approval. Preserve their existing threads.
    // Switching policy rotates the route so pending jobs cannot inherit a new policy.
    const {confirm,session,...settings} = profile;
    const key = JSON.stringify(confirm === false ? {...settings,confirm} : settings);
    const previous = saved.find(p => p.key === key);
    if(previous)return previous;
    return {key,ref:profile.kind+'.'+profile.name+'.'+randomUUID()+'.persistent'};
  });
}

// Per-process observations only. Never include these in destination identity.
const health = new WeakMap();
const unavailable = new WeakSet();
export function report(state, profiles) {
  return {chatVersion:1,version:pkg.version,details:profiles.map((p,i)=>({
    ref:state.profiles[i].ref,mode:p.mode,confirm:p.confirm,...health.get(p)
  }))};
}
async function inspectCodex(client,p) {
  const info={checked:Math.floor(Date.now()/1000)};
  try {
    const {account,requiresOpenaiAuth} = await client.request('account/read',{refreshToken:false});
    if (account) info.auth='ok';
    else if (requiresOpenaiAuth) info.auth='required';
    if (account?.type==='chatgpt') Object.assign(info,quotaSnapshot(await client.request('account/rateLimits/read',{})));
  } catch {} // Account reporting is optional.
  health.set(p,info);
}
export async function sync(config, send = devicePost) {
  const state = loadDevice(config.server);
  const profiles = [];
  for (const profile of config.profiles.filter(p=>p.enabled)) {
    // Keep an unavailable destination visible, but never execute an unchecked profile.
    // A restart after fixing the local installation re-runs all checks.
    let resolved;
    try {
      resolved = resolveProfile(profile);
      profiles.push(await check(resolved));
    } catch (error) {
      const blocked = resolved || {...profile};
      unavailable.add(blocked);
      const issue = failures.has(error.code) ? error.code : 'agent_unavailable';
      health.set(blocked,{issue,checked:Math.floor(Date.now()/1000)});
      profiles.push(blocked);
    }
  }
  const saved=[...state.profiles,...(state.disabled||[])];
  state.profiles = destinations(profiles,saved);
  const disabled=config.profiles.filter(p=>!p.enabled);
  state.disabled=saved.filter(r=>disabled.some(p=>p.id===r.ref.split('.')[2]));
  state.generation=randomUUID();
  savePrivate(state);
  const payload = {connectionId:state.connectionId,profiles:state.profiles.map(p=>p.ref),...report(state,profiles)};
  // Earlier servers accept 8 KiB. Poll carries the same metadata on the next request.
  if (Buffer.byteLength(JSON.stringify(payload))>8192) delete payload.details;
  payload.generation=state.generation;
  payload.inventory=profiles.map((p,i)=>({name:p.name,ref:state.profiles[i].ref,revision:state.profiles[i].revision}));
  if(state.secure) payload.protected=descriptor(state,profiles);
  try {
    const response=await send(state.server,'sync-v3',payload,state.token);
    if(state.secure && response?.protected!==1) throw Error('Secure sync unavailable');
  }
  catch(error){
    if(error.message==='HTTP 404')throw Error('Whisper 0.9 or newer is required for sync-v3');
    throw error;
  }
  return {state,profiles,unavailable:profiles.filter(p=>unavailable.has(p)).map(p=>p.name)};
}

// The agent and capabilities come from the local configuration, never the job.
export async function pollOnce({state,profiles,diagnose}, confirm, answer, send = devicePost, signal) {
  const {connectionId,server,token} = state;
  const poll = {connectionId,generation:state.generation,...report(state,profiles)};
  if (Buffer.byteLength(JSON.stringify(poll))>8192) delete poll.details;
  if(state.secure) poll.protected=1;
  const {job} = await send(server,'poll',poll,token,signal);
  if (job === null) return;
  if (!job?.id || job.connectionId !== connectionId) throw Error('Invalid job');
  if(state.secure || job.packet!==undefined) {
    if(!state.secure || typeof job.packet!=='string') throw Error('Rejected unprotected job');
    let packet;
    try {
      packet=await handleProtected(state,profiles,job,confirm,async(p,...args)=>{
        if(unavailable.has(p)) throw failure('agent_unavailable');
        return answer(p,...args);
      },signal);
    } catch {
      diagnose?.({turnId:job.id,stage:'validation',code:'invalid_job'});
      return send(server,'result',{connectionId,turnId:job.id,protected:1,rejected:true},token);
    }
    return send(server,'result',{connectionId,turnId:job.id,protected:1,packet},token);
  }
  const index = state.profiles.findIndex(p=>p.ref === job.threadRef);
  const route = state.profiles[index], profile = profiles[index];
  const multi=job.chatId!==undefined||job.chatMode!==undefined;
  let stage='validation';
  const finish=body=>{
    if(body.status==='failed')diagnose?.({turnId:job.id,kind:profile?.kind,mode:job.chatMode,
      stage,code:body.errorCode?.replace(/_[0-9]{10}$/,'')});
    return send(server,'result',body,token);
  };
  if(!route||!profile||(job.newDialog!==undefined&&typeof job.newDialog!=='boolean')||
      (multi&&!validChat(job.chatId,job.chatMode))){
    return finish({connectionId,turnId:job.id,status:'failed',errorCode:'invalid_job'});
  }
  let title;
  await run({...state,threadRef:route.ref}, text=>!signal?.aborted && (profile.confirm === false || confirm(profile,text,job.newDialog)), async text=>{
    try {
      stage='execution';
      if (unavailable.has(profile)) throw failure(health.get(profile).issue);
      const result = await answer(profile,route,text,job.newDialog,multi?{
        chatId:job.chatId,mode:job.chatMode,onTitle:value=>{title=value}
      }:undefined);
      stage='result';
      const info = health.get(profile) || {};
      delete info.issue;
      if (info.auth==='required') delete info.auth;
      return result;
    } catch (error) {
      if(error?.stage)stage=error.stage;
      const info = health.get(profile) || {};
      info.issue = failures.has(error?.code) ? error.code : 'agent_error';
      if (info.issue==='auth_required') info.auth='required';
      if (info.issue==='quota_exceeded' && info.used===100 && info.resetAt) error.resetAt=info.resetAt;
      info.checked = Math.floor(Date.now()/1000);
      health.set(profile,info);
      throw error;
    }
  },
    (_,action,body)=>{
      if(action==='jobs/next')return {job};
      if(body.status==='answered'&&title&&Buffer.byteLength(JSON.stringify({...body,title}))<=65536)body.title=title;
      return finish(body);
    },true);
}

function validChat(id,mode){
  return typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)&&['start','resume','restore','adopt'].includes(mode);
}

// Commit a new binding only after a successful turn. The server cannot supply a native ID.
export async function answerTurn(state,p,route,text,newDialog,signal,execute,save=savePrivate,chat) {
  if(chat&&!validChat(chat.chatId,chat.mode))throw lostThread();
  const bindings=chat?.protected?'protectedChats':'chats';
  let previous = !newDialog ? route.threadId : undefined;
  if(chat){
    previous=route[bindings]?.[chat.chatId];
    if(chat.mode==='adopt')previous ||= route.threadId;
    if(chat.mode==='restore'||chat.mode==='start')previous=undefined;
    else if(!previous)throw Object.assign(lostThread(),{stage:'binding'});
  }
  let title;
  let answer, id;
  if (p.kind !== 'codex') {
    ({answer,id} = await askSession(p.kind,text,p.cwd,signal,execute,p,previous));
  } else {
    const client = await openCodex(p.cwd,p.bin);
    signal.addEventListener('abort',client.close,{once:true});
    try {
      try { id = await openThread(client,p.cwd,previous,p); }
      catch (error) { if (previous && !failures.has(error.code)) throw lostThread(); throw error; }
      try { answer = await ask(client,id,text,600000,p); }
      finally { if (!signal.aborted) await inspectCodex(client,p); }
      if(chat&&!signal.aborted){
        try{
          const {thread}=await client.request('thread/read',{threadId:id,includeTurns:false});
          if(thread?.id===id&&typeof thread.name==='string'&&thread.name!==id&&thread.name.length<=80)
            title=thread.name.trim();
        }catch{} // Optional display metadata cannot invalidate an answer.
      }
    } finally {
      signal.removeEventListener('abort',client.close);
      client.close();
    }
  }
  if(chat){
    if(!id||(previous&&id!==previous))throw lostThread();
    if(route[bindings]?.[chat.chatId]!==id){
      const backup={...route};
      route[bindings]={...route[bindings],[chat.chatId]:id};
      if(chat.mode==='adopt')delete route.threadId;
      try{save(state)}catch(error){
        delete route[bindings];Object.assign(route,backup);throw error;
      }
    }
    if(title)chat.onTitle?.(title);
  } else if (id !== route.threadId) {
    route.threadId = id;
    save(state);
  }
  return answer;
}

export async function listen(config, confirm, signal, onReady) {
  const session = await sync(config);
  session.diagnose=logFailure;
  if (!session.profiles.length) throw Error('No profiles enabled');
  const previous=session.state.lastStartedVersion;
  if(previous!==pkg.version){
    session.state.lastStartedVersion=pkg.version;
    savePrivate(session.state);
  }
  onReady?.(previous,session.state.secure?await wire.fingerprint(descriptor(session.state,session.profiles)):null);
  if (session.unavailable.length) console.warn('Unavailable until restart:',session.unavailable.join(', '));
  while (!signal.aborted) {
    await pollOnce(session, confirm, (p,route,text,newDialog,chat) =>
      answerTurn(session.state,p,route,text,newDialog,signal,undefined,savePrivate,chat),devicePost,signal);
  }
}
