import { test } from 'node:test';
import assert from 'node:assert/strict';
import { origin, pair, run } from '../src/bridge.mjs';

const state = { server: 'https://example.org', token: 'fixture', connectionId: 'device', threadRef: 'local' };
const job = { id: 'one', connectionId: 'device', text: 'Which build?' };
async function processJob(overrides, confirm, answer) {
  let reply;
  await run(state, confirm, answer, async (server, route, payload, token) => {
    assert.equal(server, state.server);
    assert.equal(token, state.token);
    if (route === 'jobs/next') return { job: { ...job, ...overrides } };
    assert.equal(route, 'jobs/result');
    reply = payload;
  }, true);
  return reply;
}

test('rejects insecure origins and embedded credentials', () => {
  for (const url of ['http://example.org', 'https://a@example.org', 'https://example.org/path'])
    assert.throws(() => origin(url));
  assert.equal(origin('https://example.org/'), state.server);
});

test('pairing keeps local path and pairing code out of the wrong places', async () => {
  const saved = await pair(state.server, 'sample', 'Laptop', '/project', async (_, route, body) => {
    assert.equal(route, 'claim');
    assert.deepEqual(Object.keys(body), ['code', 'label', 'threadRef']);
    return state;
  });
  assert.equal(saved.code, undefined);
  assert.equal(saved.cwd, '/project');
});

test('refuses another device or thread before asking the agent', async () => {
  let called = false;
  const fail = () => { called = true; };
  await assert.rejects(processJob({ connectionId: 'other' }, fail, fail), /Unexpected job/);
  const r = await processJob({ threadRef: 'other' }, fail, fail);
  assert.equal(r.errorCode, 'invalid_job');
  assert.equal(called, false);
});

test('declining prevents model access', async () => {
  const r = await processJob({}, () => false, () => assert.fail());
  assert.equal(r.errorCode, 'declined');
});

test('returns only the approved result and identifiers', async () => {
  const r = await processJob({ threadRef: 'local' }, () => true, text => text + ' B');
  assert.deepEqual(r, { connectionId: 'device', turnId: 'one', status: 'answered', text: 'Which build? B' });
});

test('oversized UTF-8 reply is never partially delivered', async () => {
  const r = await processJob({}, () => true, () => '界'.repeat(25000));
  assert.equal(r.errorCode, 'answer_too_large');
  assert.equal(r.text, undefined);
});
