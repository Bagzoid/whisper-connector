import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { connect, openThread, ask } from '../src/codex.mjs';

function stub(changes = {}) {
  return { request: async (method, p) => {
    assert.equal(method, p.threadId ? 'thread/resume' : 'thread/start');
    assert.equal(p.sandbox, 'read-only');
    return { cwd: p.cwd, thread: { id: 'local' }, approvalPolicy: 'never',
      sandbox: { type: 'readOnly', networkAccess: false }, ...changes };
  }};
}

test('starts a new thread, resumes an existing one, rejects ID changes', async () => {
  assert.equal(await openThread(stub(), '/sample'), 'local');
  assert.equal(await openThread(stub(), '/sample', 'local'), 'local');
  await assert.rejects(openThread(stub(), '/sample', 'different'));
});

test('fails closed on a different directory or permission profile', async () => {
  for (const change of [{ cwd: '/other' }, { sandbox: { type: 'workspaceWrite' } },
    { sandbox: { type: 'readOnly', networkAccess: true } }, { approvalPolicy: 'on-request' }])
    await assert.rejects(openThread(stub(change), '/sample'));
});

test('handles fast notifications, ignores commentary and other threads', async () => {
  const client = connect(spawn(process.execPath, ['-e', `
    process.stdin.once('data', raw => {
      const {id, method, params} = JSON.parse(raw);
      if (method !== 'turn/start' || params.sandboxPolicy.type !== 'readOnly') process.exit(1);
      const item = (threadId, text, phase) => ({ method: 'item/completed',
        params: { threadId, turnId: 't', item: {type: 'agentMessage', phase, text} } });
      process.stdout.write([
        { id, result: { turn: { id: 't' } } },
        item('local','private','commentary'), item('local','final','final_answer'),
        item('other','unrelated','final_answer'),
        { method:'turn/completed', params:{ threadId:'local', turn:{ id:'t', status:'completed' } } }
      ].map(v => JSON.stringify(v)).join('\\n') + '\\n');
    });
  `]));
  try { assert.equal(await ask(client, 'local', 'hello', 2000), 'final'); }
  finally { client.close(); }
});

test('passes Codex reasoning effort to the turn and leaves it unset by default', async () => {
  const calls=[];
  const events=new EventEmitter();
  const client={events,request:async(method,params)=>{
    calls.push({method,params});
    if(method==='turn/start'){
      queueMicrotask(()=>events.emit('notification',{method:'turn/completed',params:{
        threadId:'local',turn:{id:'t',status:'completed',items:[{type:'agentMessage',phase:'final_answer',text:'ok'}]}
      }}));
      return {turn:{id:'t'}};
    }
    return {};
  }};
  assert.equal(await ask(client,'local','hello',2000,{reasoningEffort:'high'}),'ok');
  assert.equal(calls[0].params.effort,'high');
});

test('failed turns never produce an answer', async () => {
  const events = new EventEmitter();
  const request = async () => {
    events.emit('notification', { method:'turn/completed', params:{
      threadId:'local', turn:{ id:'t', status:'failed' } } });
    return { turn: { id:'t' } };
  };
  await assert.rejects(ask({ request, events }, 'local', 'test'));
  assert.equal(events.listenerCount('notification'), 0);
});
