#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { mkdirSync, readFileSync, realpathSync, statSync, existsSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { origin, pair, run } from '../src/bridge.mjs';
import { openCodex, openThread, ask } from '../src/codex.mjs';
import { demo } from '../src/demo.mjs';

const [command, profile = 'default', ...extra] = process.argv.slice(2);
const help = `Whisper Connector • Alpha
  whisper-connector demo             Offline example with simulated replies
  whisper-connector doctor           Check Codex in the current directory
  whisper-connector setup [profile]  Pair a trusted server with this project
  whisper-connector start [profile]  Review each incoming request here
  whisper-connector status [profile] Show the saved destination

Run setup inside a trusted project. Start requires an interactive terminal.
Use Ctrl+C to stop. No service is installed.`;

function save(file, state) {
  const temp = file + '.' + randomUUID();
  writeFileSync(temp, JSON.stringify(state), { flag: 'wx', mode: 0o600, flush: true });
  renameSync(temp, file);
}

async function main() {
  if (!command || ['--help', '-h', 'help'].includes(command)) return console.log(help);
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(profile) || extra.length) throw Error();
  if (command === 'demo') return demo();
  const dir = join(homedir(), '.config', 'whisper-connector');
  const file = join(dir, profile + '.json');
  const cwd = realpathSync(process.cwd());
  if (command === 'doctor') {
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
  if (state) {
    console.log(JSON.stringify({ server: state.server, project: state.cwd, label: state.label }));
    if (command === 'status') return;
    if (realpathSync(state.cwd) !== state.cwd || !statSync(state.cwd).isDirectory()) throw Error();
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error();
  const ui = createInterface({ input: process.stdin, output: process.stdout, historySize: 0 });
  let client;
  ui.on('SIGINT', () => { client?.close(); process.exit(130); });
  try {
    if (setup) {
      const server = origin((await ui.question('Trusted HTTPS server origin: ')).trim());
      const label = (await ui.question('Computer and project label: ')).trim();
      if (!label || label.length > 80 || /[\\/\p{C}]/u.test(label)) throw Error();
      console.log(JSON.stringify({ server, label, project: cwd }));
      console.log('This server supplies prompts and receives answers. Use an isolated test project.');
      if (await ui.question('Pair this project? Type yes: ') !== 'yes') return;
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const code = (await ui.question('Single-use pairing code (visible here): ')).trim();
      if (!code) throw Error();
      const paired = await pair(server, code, label, cwd);
      save(file, paired);
      console.log('Paired. Run whisper-connector start ' + profile);
      return;
    }

    client = await openCodex(state.cwd);
    let active;
    console.log('Listening. Review each message before sending it to Codex.');
    await run(state, async text => {
      const preview = JSON.stringify(text).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?');
      console.log('Incoming request:', preview);
      return await ui.question('Send to Codex and return the answer to this server? Type yes: ') === 'yes';
    }, async text => {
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
  console.error('Connector stopped. Check the command, saved profile, server access and Codex installation. See README for recovery.');
  process.exitCode = 1;
});
