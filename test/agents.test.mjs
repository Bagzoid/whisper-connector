import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { askSession, finalAnswer, agents } from '../src/agents.mjs';
import { randomUUID } from 'node:crypto';

const outputs = {
  claude: { session_id:randomUUID(), type: 'result', subtype: 'success', result: 'final' },
  muse: { payload: { kind: 'run_terminal', text: 'final' } },
  antigravity: { event: 'result', result: { conversation_id:randomUUID(), status: 'SUCCESS', response: 'final' } },
  opencode: { type: 'text', sessionID: 'ses_abcdefghijklmnopqrstuv', part: { type: 'text', text: 'final' } },
};
for (const kind of Object.keys(outputs)) {
  test(kind + ' returns only the final message', async () => {
    const question = '--flag\n$(example)';
    let file;
    async function execute(agent, args, input, cwd) {
      assert.equal(agent, kind);
      assert.equal(cwd, '/project');
      assert.ok(!args.includes(question));
      assert.doesNotMatch(args.join(' '), /yolo|skip-permissions/);
      if (kind === 'muse') {
        file = args[args.indexOf('--prompt-file') + 1];
        assert.equal(await readFile(file, 'utf8'), question);
        if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o077, 0);
      } else if (kind === 'claude') {
        assert.equal(input, question);
        assert.equal(args[args.indexOf('--tools') + 1], '');
      } else if (kind === 'antigravity') {
        assert.equal(agents[kind], 'agy');
        assert.equal(JSON.parse(input).message.content, question);
      } else {
        assert.equal(agents[kind], 'opencode');
        assert.equal(args[0], 'run');
        assert.equal(args[args.indexOf('--format') + 1], 'json');
        assert.equal(input, question);
      }
      return (kind === 'claude' ? '' : '{"event":"internal","text":"private"}\n') + JSON.stringify(outputs[kind]);
    }
    assert.equal((await askSession(kind,question,'/project',undefined,execute)).answer,'final');
    if (file) await assert.rejects(stat(file), { code: 'ENOENT' });
    assert.throws(() => finalAnswer(kind, '{"event":"internal"}'));
    await assert.rejects(askSession(kind, '/command', '/project', undefined, execute));
  });
}
test('errors and ambiguous results never become answers', async () => {
  assert.throws(() => finalAnswer('claude', JSON.stringify({...outputs.claude,is_error:true})));
  assert.throws(() => finalAnswer('antigravity', '{"event":"result","result":{"status":"ERROR","response":"x"}}'));
  assert.throws(() => finalAnswer('muse', [outputs.muse,outputs.muse].map(o=>JSON.stringify(o)).join('\n')));
  assert.throws(() => finalAnswer('opencode', '{"type":"error","error":{"message":"boom"}}'));
  // Только текст последнего шага, промежуточный не попадает в ответ.
  assert.equal(finalAnswer('opencode', [
    '{"type":"step_start","sessionID":"ses_abcdefghijklmnopqrstuv"}',
    '{"type":"text","part":{"text":"draft "}}',
    '{"type":"step_start","sessionID":"ses_abcdefghijklmnopqrstuv"}',
    '{"type":"text","part":{"text":"final"}}',
  ].join('\n')), 'final');
  await assert.rejects(askSession('shell','hello','/project'));
});

test('passes reasoning effort using each CLI native interface', async () => {
  const cases=[
    ['claude',{reasoningEffort:'high'},['--effort','high']],
    ['muse',{reasoningEffort:'high'},['--reasoning-effort','high']],
    ['opencode',{model:'deepseek/deepseek-v4-pro',reasoningEffort:'high'},['--model','deepseek/deepseek-v4-pro#high']],
  ];
  for(const [kind,profile,expected] of cases){
    let argsSeen;
    await askSession(kind,'question','/project',undefined,async(_kind,args)=>{
      argsSeen=args;
      return kind==='claude'?JSON.stringify(outputs.claude):JSON.stringify(outputs[kind]);
    },profile);
    if(kind==='opencode') assert.deepEqual(argsSeen.slice(argsSeen.indexOf('--model'),argsSeen.indexOf('--model')+2),expected);
    else assert.deepEqual(argsSeen.slice(argsSeen.indexOf(expected[0]),argsSeen.indexOf(expected[0])+2),expected);
  }
});

test('starts the selected executable and reads only final output', {skip: process.platform === 'win32'}, async t => {
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { doctor } = await import('../src/agents.mjs');
  const bin = await mkdtemp(join(tmpdir(), 'connector-test-'));
  const original = process.env.PATH;
  t.after(async () => { process.env.PATH = original; await rm(bin, { recursive:true, force:true }); });
  process.env.PATH = bin + ':' + original;
  for (const [kind, result] of Object.entries(outputs)) {
    const source = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes('--help')) console.log('--workspace --prompt-file --json --session-id --conversation --resume --no-session-log --tools --permission-mode --strict-mcp-config --no-session-persistence --output-format --input-format --disable-slash-commands --format --session --model --continue');
else {
  let input = require('node:fs').readFileSync(args.includes('--prompt-file') ? args.at(-1) : 0, 'utf8');
  if (args.includes('--input-format')) input = JSON.parse(input).message.content;
  if (input !== 'sample question') process.exit(1);
  console.log(JSON.stringify(${JSON.stringify(result)}));
}`;
    await writeFile(join(bin, agents[kind]), source, {mode:0o700});
    await doctor(kind, bin);
    assert.equal((await askSession(kind, 'sample question', bin)).answer, 'final');
  }
});
