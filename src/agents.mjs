import { failure, providerFailure } from './failures.mjs';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const agents = Object.freeze({ codex: 'codex', claude: 'claude', muse: 'muse', antigravity: 'agy', opencode: 'opencode' });

function launch(kind, args, input, cwd, signal, timeout = 600000, bin = agents[kind]) {
  if (!Object.hasOwn(agents, kind)) throw Error('Unsupported agent');
  return new Promise((resolve, reject) => {
    const child = execFile(bin, args, {
      cwd, timeout, signal, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      if (error.killed) return reject(failure('timeout'));
      if (error.code==='ENOENT') return reject(failure('agent_unavailable'));
      if (error.code==='EACCES') return reject(failure('permission_denied'));
      reject(providerFailure(stderr.slice(-4096)+' '+stdout.slice(-4096)));
    });
    child.stdin.on('error', () => reject(Error('Input failed')));
    child.stdin.end(input);
  });
}

export async function doctor(kind, cwd, {bin,model} = {}, legacy=false) {
  const args = kind === 'muse' ? ['exec', '--help'] : kind === 'opencode' ? ['run', '--help'] : ['--help'];
  // agy 1.5.x печатает --help в stderr (stdout пуст) — для проверки флагов
  // собираем оба потока; runtime-парсинг launch() не трогаем.
  const help = await new Promise((resolve, reject) => {
    const cmd = bin || agents[kind];
    execFile(cmd, args, { cwd, timeout: 15000, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => error ? reject(Error('Local CLI failed')) : resolve(String(stdout) + String(stderr)));
  });
  const flags = {
    muse: ['--workspace', '--prompt-file', '--json', legacy?'--no-session-log':'--session-id'],
    claude: ['--tools', '--permission-mode', '--strict-mcp-config', legacy?'--no-session-persistence':'--resume', '--output-format'],
    antigravity: ['--input-format', '--output-format', '--disable-slash-commands'],
    opencode: ['--format', '--session', '--model', '--continue'],
  };
  if (!legacy && kind==='antigravity') flags[kind].push('--conversation');
  if (model && model !== 'default') flags[kind].push('--model');
  if (!flags[kind].every(flag => help.includes(flag))) throw Error('Incompatible CLI');
}

export function finalAnswer(kind, output) {
  return parseReply(kind, output).answer;
}
function parseReply(kind, output) {
  let answer, id;
  if (kind === 'claude') {
    const result = JSON.parse(output);
    if (result.is_error || result.subtype?.startsWith('error')) throw providerFailure(result);
    id = result.session_id;
    if (result.type === 'result' && result.subtype === 'success' && !result.is_error) answer = result.result;
  } else {
    const events = output.split(/\r?\n/).filter(s => s.trim()).map(s => JSON.parse(s));
    if (kind === 'muse') {
      const results = events.map(e => e.payload).filter(p => p?.kind === 'run_terminal');
      if (results[0]?.error) throw providerFailure(results[0].error);
      id = results[0]?.session_id;
      if (results.length === 1 && !results[0].error) answer = results[0].text;
    } else if (kind === 'antigravity') {
      const results = events.filter(e => e.event === 'result');
      if (results[0]?.result?.status==='ERROR') throw providerFailure(results[0].result.error);
      id = results[0]?.result?.conversation_id;
      if (results.length === 1 && results[0].result?.status === 'SUCCESS') answer = results[0].result.response;
    } else if (kind === 'opencode') {
      // opencode run --format json: события text/step_start/step_finish с
      // sessionID вида ses_…; финальный ответ — текст последнего шага.
      id = events.find(e => e.sessionID)?.sessionID;
      const failed = events.find(e => e.type === 'error');
      if (failed) throw providerFailure(failed.error ?? failed);
      const lastStep = events.reduce((acc, e, i) => e.type === 'step_start' ? i : acc, -1);
      answer = events.slice(lastStep + 1).filter(e => e.type === 'text').map(e => e.part?.text || '').join('');
    }
  }
  if (typeof answer !== 'string' || !answer.trim()) throw Error('Missing final answer');
  return {answer,id};
}

export function lostThread() {
  return Object.assign(Error('Cannot verify agent session'),{code:'thread_lost'});
}
const validId = id => typeof id === 'string' && (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) || /^ses_[A-Za-z0-9]{10,64}$/.test(id));

// One approved request per process. Never interpolate incoming text into a command line.
export async function askOnce(kind, text, cwd, signal, execute = launch, options = {}) {
  return (await invoke(kind,text,cwd,signal,execute,options,undefined,false)).answer;
}

export function askSession(kind,text,cwd,signal,execute=launch,options={},previous) {
  return invoke(kind,text,cwd,signal,execute,options,previous,true);
}

async function invoke(kind,text,cwd,signal,execute,{bin,model},previous,persist) {
  const resume = persist && previous !== undefined;
  if (resume && !validId(previous)) throw lostThread();
  const museId = kind === 'muse' && persist ? previous ?? randomUUID() : undefined;
  if (!text.trim() || text.trimStart().startsWith('/')) throw Error('Expected a question');
  let temp;
  try {
    let args, input = '';
    if (kind === 'claude') {
      args = ['-p', '--output-format', 'json', '--permission-mode', 'dontAsk',
        '--tools', '', '--strict-mcp-config'];
      if (!persist) args.push('--no-session-persistence');
      if (resume) args.push('--resume',previous);
      input = text;
    } else if (kind === 'antigravity') {
      args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands'];
      if (resume) args.push('--conversation',previous);
      input = JSON.stringify({ event: 'user', message: { content: text } }) + '\n';
    } else if (kind === 'opencode') {
      // Без --auto: неинтерактивный run сам отклоняет запросы разрешений.
      args = ['run', '--format', 'json'];
      if (resume) args.push('--session',previous);
      input = text;
    } else if (kind === 'muse') {
      temp = await mkdtemp(join(tmpdir(), 'whisper-muse-'));
      const file = join(temp, 'question.txt');
      await writeFile(file, text, { flag: 'wx', mode: 0o600 });
      // A new UUID can start an empty Muse session. Check retained state before reuse.
      if (resume) {
        try {
          await execute(kind,['export','--session',previous,'--out',join(temp,'check.json')],'',cwd,signal,30000,bin);
        } catch(error) {
          const cause=error?.code && error.code!=='agent_error'?error:lostThread();
          throw Object.assign(cause,{stage:'export'});
        }
      }
      args = ['exec','--workspace',cwd,'--json',...(persist ? ['--session-id',museId] : ['--no-session-log']),'--prompt-file',file];
    } else throw Error('Unsupported agent');
    if (model && model !== 'default') args.push('--model', model);
    const reply = parseReply(kind,await execute(kind,args,input,cwd,signal,600000,bin));
    const id = reply.id ?? museId;
    if (persist && (!validId(id) || (resume && id !== previous) || (museId && id !== museId))) throw lostThread();
    return {answer:reply.answer,id:persist ? id : undefined};
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true });
  }
}
