import {wire} from './secure-wire.mjs';
import {handleProtected,descriptor} from './secure.mjs';
import {stableRoute} from './identity.mjs';
import {logFailure} from './diagnostics.mjs';
import pkg from '../package.json' with {type:'json'};
import { failure, failures } from './failures.mjs';
import { readFileSync, existsSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { credentials, savePrivate, resolveProfile, uuid } from './config.mjs';
import { doctor, askSession, lostThread } from './agents.mjs';
import { openCodex, openThread, ask, quotaSnapshot } from './codex.mjs';
import { devicePost } from './bridge.mjs';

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
export class EnrollmentError extends Error {}
function requireKeys(state) {
  if(!state.secure?.machine || !Array.isArray(state.secure.senders))
    throw new EnrollmentError('Run whisper-connector secure to authorize your Whisper app before starting or syncing.');
}

export async function sync(config, send = devicePost) {
  if(!existsSync(credentials)) throw new EnrollmentError("Run whisper-connector pair, then whisper-connector secure.");
  const state = loadDevice(config.server);
  requireKeys(state);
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
  payload.protected=descriptor(state,profiles);
  try {
    const response=await send(state.server,'sync-v3',payload,state.token);
    if(response?.protected!==1) throw new EnrollmentError('Encrypted sync was not acknowledged. Check the server and upgrade to Whisper 0.12.0 or later.');
  }
  catch(error){
    if(error.message==='HTTP 404')throw new EnrollmentError('Encrypted chats require Whisper 0.12.0 or later. Check your server.');
    throw error;
  }
  return {state,profiles,unavailable:profiles.filter(p=>unavailable.has(p)).map(p=>p.name)};
}

// The agent and capabilities come from the local configuration, never the job.
export async function pollOnce({state,profiles,diagnose}, confirm, answer, send = devicePost, signal) {
  const {connectionId,server,token} = state;
  requireKeys(state);
  const poll = {protected:1,connectionId,generation:state.generation,...report(state,profiles)};
  if (Buffer.byteLength(JSON.stringify(poll))>8192) delete poll.details;
  const {job} = await send(server,'poll',poll,token,signal);
  if (job === null) return;
  if (!job?.id || job.connectionId !== connectionId) throw Error('Invalid job');
  if(typeof job.packet!=='string' || Object.hasOwn(job,'text'))throw new EnrollmentError('Rejected an unencrypted job. Check your Whisper server.');
  let packet;
  try {
    packet=await handleProtected(state,profiles,job,confirm,async(p,route,text,fresh,chat)=>{
      try {
        if(unavailable.has(p))throw failure(health.get(p)?.issue || 'agent_unavailable');
        return await answer(p,route,text,fresh,chat);
      } catch(error) {
        const info=health.get(p)||{};
        info.issue=failures.has(error?.code)?error.code:'agent_error';
        if(info.issue==='auth_required')info.auth='required';
        info.checked=Math.floor(Date.now()/1000);
        health.set(p,info);
        diagnose?.({turnId:job.id,kind:p.kind,mode:chat.mode,stage:error?.stage||'execution',code:info.issue});
        throw error;
      }
    },signal);
  } catch {
    diagnose?.({turnId:job.id,stage:'validation',code:'invalid_job'});
    return send(server,'result',{connectionId,turnId:job.id,protected:1,rejected:true},token);
  }
  return send(server,'result',{connectionId,turnId:job.id,protected:1,packet},token);
}

// Only locally bound encrypted conversations may resume a provider session.
export async function answerTurn(state,p,route,text,newDialog,signal,execute,save=savePrivate,chat) {
  if(!chat?.protected || typeof chat.chatId!=='string' || !uuid.test(chat.chatId) ||
     chat.mode!==(newDialog?'start':'resume'))throw lostThread();
  const previous=route.protectedChats?.[chat.chatId];
  if(newDialog ? previous!==undefined : !previous)throw Object.assign(lostThread(),{stage:'binding'});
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
    } finally {
      signal.removeEventListener('abort',client.close);
      client.close();
    }
  }
  if(!id||(previous&&id!==previous))throw lostThread();
  if(!previous){
    const backup=route.protectedChats;
    route.protectedChats={...backup,[chat.chatId]:id};
    try{save(state)}catch(error){
      route.protectedChats=backup;
      throw error;
    }
  }
  return answer;
}

export async function listen(config, confirm, signal, onReady) {
  const session = await sync(config);
  if(!session.state.secure.senders.length)throw new EnrollmentError('No authorized installations. Run whisper-connector secure.');
  session.diagnose=logFailure;
  if (!session.profiles.length) throw Error('No profiles enabled');
  const previous=session.state.lastStartedVersion;
  if(previous!==pkg.version){
    session.state.lastStartedVersion=pkg.version;
    savePrivate(session.state);
  }
  onReady?.(previous,await wire.fingerprint(descriptor(session.state,session.profiles)));
  if (session.unavailable.length) console.warn('Unavailable until restart:',session.unavailable.join(', '));
  while (!signal.aborted) {
    await pollOnce(session, confirm, (p,route,text,newDialog,chat) =>
      answerTurn(session.state,p,route,text,newDialog,signal,undefined,savePrivate,chat),devicePost,signal);
  }
}
