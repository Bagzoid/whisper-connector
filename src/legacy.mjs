#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readFileSync, realpathSync, statSync, existsSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { run } from './bridge.mjs';
import { openCodex, openThread, ask } from './codex.mjs';
import { agents, askOnce, doctor } from './agents.mjs';

const [command, profile] = process.argv.slice(2);

function save(file, state) {
  const temp = file + '.' + randomUUID();
  writeFileSync(temp, JSON.stringify(state), { flag: 'wx', mode: 0o600, flush: true });
  renameSync(temp, file);
}

async function main() {
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(profile) || profile === 'config') throw Error();
  const file = join(homedir(), '.config', 'whisper-connector', profile + '.json');
  if (!existsSync(file)) throw Error();
  const state = JSON.parse(readFileSync(file, 'utf8'));
  const kind = state.kind ?? 'codex';
  if (!Object.hasOwn(agents,kind)) throw Error();
  console.log(JSON.stringify({ kind, server:state.server, project:state.cwd, label:state.label }));
  if (command === 'status') return;
  if (command !== 'start' || realpathSync(state.cwd) !== state.cwd || !statSync(state.cwd).isDirectory()) throw Error();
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
      await doctor(kind, state.cwd, {}, true);
      console.log('Experimental single questions. Local CLI permissions, hooks and billing apply. Use an isolated test account and project.');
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
