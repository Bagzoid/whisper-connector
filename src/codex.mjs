import { failure, providerFailure } from './failures.mjs';
import pkg from '../package.json' with {type:'json'};
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { EventEmitter } from 'node:events';

export function connect(child) {
  const events = new EventEmitter();
  const requests = new Map();
  let seq = 0, closed = false;
  function close() {
    if (closed) return;
    closed = true;
    child.kill();
    for (const reject of requests.values()) reject(new Error('Codex unavailable'));
    requests.clear();
    events.emit('closed');
  }
  child.once('error', close);
  child.once('exit', close);
  child.stdin.on('error', close);
  const write = message => child.stdin.write(JSON.stringify(message) + '\n');
  createInterface({ input: child.stdout }).on('line', line => {
    let msg;
    try { msg = JSON.parse(line); } catch { return close(); }
    if (!msg || closed) return;
    // Never approve a request for tools, credentials or interactive permissions.
    if (msg.method && msg.id != null) {
      write({ id: msg.id, error: { code: -32601, message: 'Unsupported client request' } });
    } else if (msg.method) events.emit('notification', msg);
    else requests.get(msg.id)?.(msg.error ? providerFailure(msg.error) : null, msg.result);
  });
  function request(method, params) {
    return new Promise((resolve, reject) => {
      if (closed) return reject(new Error('Disconnected'));
      const id = ++seq;
      const optional = method==='thread/read' || method==='account/read' || method==='account/rateLimits/read';
      const timer = setTimeout(() => {
        requests.delete(id);
        reject(failure('timeout'));
        if (!optional) close();
      },optional ? 2500 : 30000);
      requests.set(id, (error, result) => {
        clearTimeout(timer);
        requests.delete(id);
        if (error) reject(error);
        else resolve(result);
      });
      write({ id, method, params });
    });
  }
  return { events, request, close, initialized: () => write({ method: 'initialized' }) };
}

export async function openCodex(cwd, bin = 'codex') {
  const client = connect(spawn(bin, ['app-server'], {
    cwd, stdio: ['pipe', 'pipe', 'ignore'],
  }));
  try {
    await client.request('initialize', {
      clientInfo: { name: 'whisper-connector', version: pkg.version },
      capabilities: { experimentalApi: false },
    });
    client.initialized();
    return client;
  } catch (error) {
    client.close();
    throw error;
  }
}

function policy({mode = 'read-only', cwd} = {}) {
  if (mode === 'read-only') return ['read-only', {type:'readOnly',networkAccess:false}];
  if (mode === 'sandbox' && cwd) return ['workspace-write', {type:'workspaceWrite',writableRoots:[cwd],
    networkAccess:false,excludeTmpdirEnvVar:true,excludeSlashTmp:true}];
  if (mode === 'full-access') return ['danger-full-access', {type:'dangerFullAccess'}];
  throw Error('Unsupported Codex policy');
}

export async function openThread(client, cwd, threadId, options = {}) {
  const [sandbox, expected] = policy({...options,cwd});
  const model = options.model === 'default' ? undefined : options.model;
  const result = await client.request(threadId ? 'thread/resume' : 'thread/start', {
    cwd, sandbox, ...(model ? {model} : {}), approvalPolicy: 'never', ...(threadId ? { threadId } : {}),
  });
  const id = result.thread?.id;
  if (!id || (threadId && id !== threadId) || result.cwd !== cwd ||
      result.sandbox?.type !== expected.type || (expected.networkAccess === false && result.sandbox.networkAccess !== false) ||
      (model && result.model !== model) ||
      result.approvalPolicy !== 'never') throw new Error('Unexpected thread or permissions');
  return id;
}

export async function ask(client, threadId, text, timeout = 600000, options = {}) {
  // Notifications can share a stdout chunk with the turn/start response.
  const early = [];
  let turnId, answer, finish;
  const done = new Promise(resolve => { finish = resolve; });
  const closed = () => finish(null);
  function handle(message) {
    const { method, params: p } = message;
    if (!p || p.threadId !== threadId) return;
    if (!turnId) { early.push(message); return; }
    if (method === 'error' && p.turnId===turnId && !p.willRetry) finish(providerFailure(p.error));
    if (method === 'item/completed' && p.turnId === turnId &&
        p.item?.type === 'agentMessage' && p.item.phase !== 'commentary') answer = p.item.text;
    if (method === 'turn/completed' && p.turn?.id === turnId) {
      const last = p.turn.items?.findLast(i => i.type === 'agentMessage' && i.phase !== 'commentary');
      finish(p.turn.status === 'completed' && !p.turn.error ? last?.text ?? answer : providerFailure(p.turn.error));
    }
  }
  client.events.on('notification', handle);
  client.events.once('closed', closed);
  const timer = setTimeout(() => { finish(failure('timeout')); client.close(); }, timeout);
  try {
    const result = await client.request('turn/start', {
      threadId, input: [{ type: 'text', text, text_elements: [] }],
      sandboxPolicy: policy(options)[1], approvalPolicy: 'never',
      ...(options.reasoningEffort ? {effort:options.reasoningEffort} : {}),
    });
    if (result.turn?.error) throw providerFailure(result.turn.error);
    turnId = result.turn?.id;
    if (!turnId) throw new Error('Missing turn');
    for (const event of early) handle(event);
    const final = await done;
    if (final instanceof Error) throw final;
    if (typeof final !== 'string' || !final.trim()) throw new Error('No final answer');
    return final;
  } finally {
    clearTimeout(timer);
    client.events.off('notification', handle);
    client.events.off('closed', closed);
  }
}

// Only store the numeric window with the highest usage. No account data leaves the client.
export function quotaSnapshot(data, now = Date.now()/1000) {
  const limits = data?.rateLimitsByLimitId?.codex ?? data?.rateLimits;
  const windows = [limits?.primary,limits?.secondary].filter(w=>Number.isInteger(w?.usedPercent) &&
    w.usedPercent>=0 && w.usedPercent<=100 && (w.resetsAt==null || (Number.isSafeInteger(w.resetsAt) && w.resetsAt>now)));
  const w = windows.sort((a,b)=>b.usedPercent-a.usedPercent || (b.resetsAt||0)-(a.resetsAt||0))[0];
  return w ? {used:w.usedPercent,resetAt:w.resetsAt??undefined} : {};
}
