import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const agents = Object.freeze({ codex: 'codex', claude: 'claude', muse: 'muse', antigravity: 'agy' });

function launch(kind, args, input, cwd, signal, timeout = 600000, bin = agents[kind]) {
  if (!Object.hasOwn(agents, kind)) throw Error('Unsupported agent');
  return new Promise((resolve, reject) => {
    const child = execFile(bin, args, {
      cwd, timeout, signal, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout) => error ? reject(Error('Local CLI failed')) : resolve(stdout));
    child.stdin.on('error', () => reject(Error('Input failed')));
    child.stdin.end(input);
  });
}

export async function doctor(kind, cwd, {bin,model} = {}) {
  const args = kind === 'muse' ? ['exec', '--help'] : ['--help'];
  const help = await launch(kind, args, '', cwd, undefined, 15000, bin);
  const flags = {
    muse: ['--workspace', '--prompt-file', '--json', '--no-session-log'],
    claude: ['--tools', '--permission-mode', '--strict-mcp-config', '--no-session-persistence', '--output-format'],
    antigravity: ['--input-format', '--output-format', '--disable-slash-commands'],
  };
  if (model && model !== 'default') flags[kind].push('--model');
  if (!flags[kind].every(flag => help.includes(flag))) throw Error('Incompatible CLI');
}

export function finalAnswer(kind, output) {
  let answer;
  if (kind === 'claude') {
    const result = JSON.parse(output);
    if (result.type === 'result' && result.subtype === 'success' && !result.is_error) answer = result.result;
  } else {
    const events = output.split(/\r?\n/).filter(s => s.trim()).map(s => JSON.parse(s));
    if (kind === 'muse') {
      const results = events.map(e => e.payload).filter(p => p?.kind === 'run_terminal');
      if (results.length === 1 && !results[0].error) answer = results[0].text;
    } else if (kind === 'antigravity') {
      const results = events.filter(e => e.event === 'result');
      if (results.length === 1 && results[0].result?.status === 'SUCCESS') answer = results[0].result.response;
    }
  }
  if (typeof answer !== 'string' || !answer.trim()) throw Error('Missing final answer');
  return answer;
}

// One approved request per process. Never interpolate incoming text into a command line.
export async function askOnce(kind, text, cwd, signal, execute = launch, {bin,model} = {}) {
  if (!text.trim() || text.trimStart().startsWith('/')) throw Error('Expected a question');
  let temp;
  try {
    let args, input = '';
    if (kind === 'claude') {
      args = ['-p', '--output-format', 'json', '--permission-mode', 'dontAsk',
        '--tools', '', '--strict-mcp-config', '--no-session-persistence'];
      input = text;
    } else if (kind === 'antigravity') {
      args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands'];
      input = JSON.stringify({ event: 'user', message: { content: text } }) + '\n';
    } else if (kind === 'muse') {
      temp = await mkdtemp(join(tmpdir(), 'whisper-muse-'));
      const file = join(temp, 'question.txt');
      await writeFile(file, text, { flag: 'wx', mode: 0o600 });
      args = ['exec', '--workspace', cwd, '--json', '--no-session-log', '--prompt-file', file];
    } else throw Error('Unsupported agent');
    if (model && model !== 'default') args.push('--model', model);
    return finalAnswer(kind, await execute(kind, args, input, cwd, signal, 600000, bin));
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true });
  }
}
