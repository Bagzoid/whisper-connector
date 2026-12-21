import { readFileSync, existsSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { credentials, savePrivate, resolveProfile } from './config.mjs';
import { doctor, askOnce } from './agents.mjs';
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
    const key = JSON.stringify(profile);
    const previous = saved.find(p => p.key === key);
    return previous || {key,ref:profile.kind+'.'+profile.name+'.'+randomUUID()};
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
  if (index < 0 || !profiles[index]) {
    await send(server,'result',{connectionId,turnId:job.id,status:'failed',errorCode:'invalid_job'},token);
    return;
  }
  const route = state.profiles[index], profile = profiles[index];
  await run({...state,threadRef:route.ref}, text=>confirm(profile,text), text=>answer(profile,route,text),
    (_,action,body)=>action === 'jobs/next' ? {job} : send(server,'result',body,token),true);
}

export async function listen(config, confirm, signal) {
  const session = await sync(config);
  if (!session.profiles.length) throw Error('No profiles enabled');
  while (!signal.aborted) {
    await pollOnce(session, confirm, async (p,route,text) => {
      if (p.kind !== 'codex') return askOnce(p.kind,text,p.cwd,signal,undefined,p);
      const client = await openCodex(p.cwd,p.bin);
      signal.addEventListener('abort',client.close,{once:true});
      try {
        const id = await openThread(client,p.cwd,route.threadId,p);
        route.threadId = id;
        savePrivate(session.state);
        return await ask(client,id,text,600000,p);
      } finally {
        signal.removeEventListener('abort',client.close);
        client.close();
      }
    },devicePost,signal);
  }
}
