import { failures } from './failures.mjs';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export function origin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) throw new Error('Expected HTTPS origin');
  return url.origin;
}

export function post(server, route, payload, token) {
  return request(server, '/app/agents/' + route, payload, token);
}

export function devicePost(server, route, payload, token, signal) {
  return request(server, '/api/v1/connectors/' + route, payload, token, signal);
}

async function request(server, path, payload, token, signal) {
  const deadline = AbortSignal.timeout(path.endsWith('/poll') ? 30000 : 15000);
  const res = await fetch(origin(server) + path, {
    method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([signal,deadline]) : deadline,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const result = await res.json();
  if (result?.ok !== true) throw new Error('Invalid response');
  return result;
}

export async function pair(server, code, label, cwd, send = post, kind = 'codex') {
  const threadRef = randomUUID();
  const body = { code, label, threadRef };
  if (kind !== 'codex') body.kind = kind;
  const { connectionId, token, kind: bound = 'codex' } = await send(server, 'claim', body);
  if (bound !== kind) throw Error('Agent mismatch');
  if (!connectionId || !token) throw new Error('Pairing failed');
  return { server, label, kind, cwd, connectionId, token, threadRef };
}

export async function run(state, confirm, answer, send = post, once = false) {
  const { server, connectionId, token, threadRef } = state;
  while (true) {
    const { job } = await send(server, 'jobs/next', { connectionId }, token);
    if (job === null) {
      if (once) return;
      await sleep(2000);
      continue;
    }
    if (!job?.id || job.connectionId !== connectionId) throw new Error('Unexpected job');
    const result = { connectionId, turnId: job.id, status: 'failed' };
    if ((job.threadRef != null && job.threadRef !== threadRef) ||
        typeof job.text !== 'string' || !job.text.trim() || job.text.length > 8000) {
      result.errorCode = 'invalid_job';
    } else if (!await confirm(job.text)) {
      result.errorCode = 'declined';
    } else {
      try {
        const text = await answer(job.text);
        const success = { ...result, status: 'answered', text };
        if (text.length > 32000 || Buffer.byteLength(JSON.stringify(success)) > 65536)
          result.errorCode = 'answer_too_large';
        else Object.assign(result, success);
      } catch (error) {
        result.errorCode = failures.has(error?.code) ? error.code : 'agent_error';
        if (['quota_exceeded','rate_limited'].includes(result.errorCode) &&
            Number.isSafeInteger(error.resetAt) && error.resetAt > Date.now()/1000 && error.resetAt < 1e10)
          result.errorCode += '_' + error.resetAt;
      }
    }
    await send(server, 'jobs/result', result, token);
    if (once) return;
  }
}
