import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { askOnce, finalAnswer, agents } from '../src/agents.mjs';
import { pair, run } from '../src/bridge.mjs';

const outputs = {
  claude: { type: 'result', subtype: 'success', result: 'final' },
  muse: { payload: { kind: 'run_terminal', text: 'final' } },
  antigravity: { event: 'result', result: { status: 'SUCCESS', response: 'final' } },
  opencode: { type: 'text', sessionID: 'ses_abcdefghijklmnopqrstuv', part: { type: 'text', text: 'final' } },
};
for (const kind of Object.keys(outputs)) {
  test(kind + ' pairs explicitly and returns only the final message', async () => {
    const claim = async (_, route, body) => {
      assert.equal(route, 'claim');
      assert.equal(body.kind, kind);
      return { kind, token: 'test', connectionId: 'target' };
    };
    const state = await pair('https://example.org','code','label','/project',claim,kind);
    assert.equal(state.kind, kind);
    const question = '--flag\n$(example)';
    let file, result;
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
    await run(state, () => true, text => askOnce(kind, text, state.cwd, undefined, execute),
      async (_, route, body) => {
        if (route === 'jobs/next') return { job: { id:'one', connectionId:'target', text:question } };
        result = body;
      }, true);
    assert.equal(result.text, 'final');
    if (file) await assert.rejects(stat(file), { code: 'ENOENT' });
    assert.throws(() => finalAnswer(kind, '{"event":"internal"}'));
    await assert.rejects(askOnce(kind, '/command', '/project', undefined, execute));
    await assert.rejects(pair('https://example.org','code','label','/project',async()=>({kind:'codex',token:'x',connectionId:'test'}),kind));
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
  await assert.rejects(askOnce('shell','hello','/project'));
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
    assert.equal(await askOnce(kind, 'sample question', bin), 'final');
  }
});
