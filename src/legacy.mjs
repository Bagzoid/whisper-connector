#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { mkdirSync, readFileSync, realpathSync, statSync, existsSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { origin, pair, run } from './bridge.mjs';
import { openCodex, openThread, ask } from './codex.mjs';
import { demo } from './demo.mjs';

import { agents, askOnce, doctor } from './agents.mjs';

const [command, arg, selected, ...extra] = process.argv.slice(2);
const profile = arg ?? 'default';
const help = `Whisper Connector • Alpha
  whisper-connector demo             Offline example with simulated replies
  whisper-connector doctor [agent]    Check local CLI compatibility
  whisper-connector setup [profile] [agent]  Pair this project
  whisper-connector start [profile]  Review each incoming request here
  whisper-connector status [profile] Show the saved destination

Agents: codex (default), claude, muse, antigravity. Only Codex resumes threads.
Run setup inside a trusted project. Start requires an interactive terminal.
Use Ctrl+C to stop. No service is installed.`;

function save(file, state) {
  const temp = file + '.' + randomUUID();
  writeFileSync(temp, JSON.stringify(state), { flag: 'wx', mode: 0o600, flush: true });
  renameSync(temp, file);
}

async function main() {
  if (!command || ['--help', '-h', 'help'].includes(command)) return console.log(help);
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(profile) || extra.length || (selected && command !== 'setup')) throw Error();
  if (command === 'demo') return demo();
  const dir = join(homedir(), '.config', 'whisper-connector');
  const file = join(dir, profile + '.json');
  if (profile === 'config' && (!existsSync(file) || JSON.parse(readFileSync(file,'utf8')).version === 1))
    throw Error('Reserved name');
  const cwd = realpathSync(process.cwd());
  if (command === 'doctor') {
    const kind = arg ?? 'codex';
    if (kind !== 'codex') {
      await doctor(kind, cwd);
      console.log(kind + ' CLI advertises the expected options. No model request sent.');
      return;
    }
    const client = await openCodex(cwd);
    try {
      await openThread(client, cwd);
      console.log('Codex App Server opened a read-only thread. No model request sent.');
    } finally { client.close(); }
    return;
  }
  if (!['setup', 'start', 'status'].includes(command)) throw Error();
  const setup = command === 'setup';
  if (setup === existsSync(file)) {
    console.error(setup ? 'Profile already exists. Choose another name.' : 'Run setup first.');
    process.exitCode = 1;
    return;
  }
  const state = setup ? null : JSON.parse(readFileSync(file, 'utf8'));
  const kind = setup ? selected ?? 'codex' : state.kind ?? 'codex';
  if (!Object.hasOwn(agents, kind)) throw Error();
  if (state) {
    console.log(JSON.stringify({ kind, server: state.server, project: state.cwd, label: state.label }));
    if (command === 'status') return;
    if (realpathSync(state.cwd) !== state.cwd || !statSync(state.cwd).isDirectory()) throw Error();
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error();
  const ui = createInterface({ input: process.stdin, output: process.stdout, historySize: 0 });
  const controller = new AbortController();
  let client, busy = false;
  ui.on('SIGINT', () => {
    controller.abort();
    client?.close();
    ui.close();
    if (!busy) process.exit(130);
    process.exitCode = 130;
  });
  try {
    if (kind !== 'codex') {
      await doctor(kind, setup ? cwd : state.cwd);
      console.log('Experimental single questions. Local CLI permissions, hooks and billing apply. Use an isolated test account and project.');
    }
    if (setup) {
      const server = origin((await ui.question('Trusted HTTPS server origin: ')).trim());
      const label = (await ui.question('Computer and project label: ')).trim();
      if (!label || label.length > 80 || /[\\/\p{C}]/u.test(label)) throw Error();
      console.log(JSON.stringify({ kind, server, label, project: cwd }));
      console.log('This server supplies prompts and receives answers. Use an isolated test project.');
      if (await ui.question('Pair this project? Type yes: ') !== 'yes') return;
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const code = (await ui.question('Single-use pairing code (visible here): ')).trim();
      if (!code) throw Error();
      const paired = await pair(server, code, label, cwd, undefined, kind);
      save(file, paired);
      console.log('Paired. Run whisper-connector start ' + profile);
      return;
    }

    if (kind === 'codex') client = await openCodex(state.cwd);
    let active;
    console.log('Listening. Review each message before sending it to ' + kind + '.');
    await run(state, async text => {
      const preview = JSON.stringify(text).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?');
      console.log('Incoming request:', preview);
      return await ui.question('Send to ' + kind + ' and return the answer to this server? Type yes: ') === 'yes';
    }, async text => {
      if (kind !== 'codex') {
        busy = true;
        try { return await askOnce(kind, text, state.cwd, controller.signal); }
        finally { busy = false; }
      }
      if (!active) {
        active = await openThread(client, state.cwd, state.threadId);
        if (!state.threadId) {
          state.threadId = active;
          save(file, state);
        }
      }
      return ask(client, active, text);
    });
  } finally { ui.close(); client?.close(); }
}

main().catch(() => {
  console.error('Connector stopped. Check the command, saved profile, server access and local agent installation. See README for recovery.');
  process.exitCode ||= 1;
});
