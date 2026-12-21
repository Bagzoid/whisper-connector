import { readFileSync, existsSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { credentials, savePrivate, resolveProfile } from './config.mjs';
import { doctor, askSession, lostThread } from './agents.mjs';
import { openCodex, openThread, ask } from './codex.mjs';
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
    try { await openThread(client,p.cwd,null,p); } finally { client.close(); }
  }
  return p;
}

export function destinations(profiles, saved) {
  return profiles.map(profile => {
    // Pre-v2 keys represent manual approval. Preserve their existing threads.
    // Switching policy rotates the route so pending jobs cannot inherit a new policy.
    const {confirm,session,...settings} = profile;
    const key = JSON.stringify(confirm === false ? {...settings,confirm} : settings);
    const previous = saved.find(p => p.key === key);
    const oldMode = profile.kind === 'codex' ? 'persistent' : 'temporary';
    if (previous && (previous.session ?? oldMode) === session) {
      if (previous.session) return previous;
      return {...previous,session,ref:previous.ref+'.'+session};
    }
    return {key,session,ref:profile.kind+'.'+profile.name+'.'+randomUUID()+'.'+session};
  });
}

export async function sync(config, send = devicePost) {
  const state = loadDevice(config.server);
  const profiles = [];
  for (const profile of config.profiles.filter(p=>p.enabled)) profiles.push(await check(profile));
  state.profiles = destinations(profiles,state.profiles);
  savePrivate(state);
  await send(state.server,'sync',{connectionId:state.connectionId,profiles:state.profiles.map(p=>p.ref)},state.token);
  return {state,profiles};
}

// The agent and capabilities come from the local configuration, never the job.
export async function pollOnce({state,profiles}, confirm, answer, send = devicePost, signal) {
  const {connectionId,server,token} = state;
  const {job} = await send(server,'poll',{connectionId},token,signal);
  if (job === null) return;
  if (!job?.id || job.connectionId !== connectionId) throw Error('Invalid job');
  const index = state.profiles.findIndex(p=>p.ref === job.threadRef);
  if (index < 0 || !profiles[index] || (job.newDialog !== undefined &&
      (typeof job.newDialog !== 'boolean' || (job.newDialog && profiles[index].session !== 'persistent')))) {
    await send(server,'result',{connectionId,turnId:job.id,status:'failed',errorCode:'invalid_job'},token);
    return;
  }
  const route = state.profiles[index], profile = profiles[index];
  await run({...state,threadRef:route.ref}, text=>!signal?.aborted && (profile.confirm === false || confirm(profile,text,job.newDialog)), text=>answer(profile,route,text,job.newDialog),
    (_,action,body)=>action === 'jobs/next' ? {job} : send(server,'result',body,token),true);
}

// Commit a new binding only after a successful turn. The server cannot supply a native ID.
export async function answerTurn(state,p,route,text,newDialog,signal,execute,save=savePrivate) {
  const persistent = p.session === 'persistent';
  const previous = persistent && !newDialog ? route.threadId : undefined;
  let answer, id;
  if (p.kind !== 'codex') {
    ({answer,id} = await askSession(p.kind,text,p.cwd,signal,execute,p,previous));
  } else {
    const client = await openCodex(p.cwd,p.bin);
    signal.addEventListener('abort',client.close,{once:true});
    try {
      try { id = await openThread(client,p.cwd,previous,p); }
      catch (error) { if (previous) throw lostThread(); throw error; }
      answer = await ask(client,id,text,600000,p);
    } finally {
      signal.removeEventListener('abort',client.close);
      client.close();
    }
  }
  if (persistent && id !== route.threadId) {
    route.threadId = id;
    save(state);
  }
  return answer;
}

export async function listen(config, confirm, signal) {
  const session = await sync(config);
  if (!session.profiles.length) throw Error('No profiles enabled');
  while (!signal.aborted) {
    await pollOnce(session, confirm, (p,route,text,newDialog) =>
      answerTurn(session.state,p,route,text,newDialog,signal),devicePost,signal);
  }
}
