#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { configPath, credentials, discover, init, loadConfig, modes } from '../src/config.mjs';
import { login, logout, listen, loadDevice, check, sync } from '../src/device.mjs';
import { demo } from '../src/demo.mjs';

const args = process.argv.slice(2);
const json = args.includes('--json');
const unattended = args.includes('--non-interactive');
const [command, ...rest] = args.filter(x => !['--json','--non-interactive'].includes(x));
const help = `Whisper Connector • Alpha 7
  init       Create disabled profiles in ~/.config/whisper-connector/config.json
  discover   Locate supported CLIs without running them
  doctor     Check enabled profiles without a model prompt (optional --profile NAME)
  login      Pair a computer with a one-time code (stdin with --non-interactive)
  sync       Publish enabled profile names and withdraw removed profiles
  start      Sync and listen using the local confirmation policy of each profile
  status     Show local pairing and enabled profiles
  logout     Revoke this computer and remove its credentials
  demo       Run an offline example
Options: --json, --non-interactive for setup commands. Start supports --non-interactive for automatic profiles only.
Session per profile: persistent (v2 default) or temporary (independent requests).
Config v2: confirm defaults to false. Set confirm: true per profile for terminal review.
Config v1 keeps manual review unless confirm is explicitly false.
Profiles: codex, claude, muse, antigravity, opencode. See AGENTS.md and config.schema.json.
Legacy: setup [profile] [agent], start <profile>, status <profile>, doctor <agent>.`;
function show(data) {
  if (json) console.log(JSON.stringify(data));
  else if (Array.isArray(data)) {
    for (const p of data) console.log([p.name,p.kind,p.status,p.bin].filter(Boolean).join(' · '));
    if (!data.length) console.log('No enabled profiles. Edit ' + configPath);
  } else console.log(Object.entries(data).map(([k,v])=>k+' = '+(Array.isArray(v)?v.join(', '):v)).join('\n'));
}
async function readCode(server) {
  if (unattended) {
    if (process.stdin.isTTY) throw Error('Pipe the code on stdin');
    let code = '';
    for await (const chunk of process.stdin) {
      code += chunk;
      if (code.length > 256) throw Error('Invalid code');
    }
    return code.trim();
  }
  if (!process.stdin.isTTY) throw Error('Use --non-interactive');
  const rl = createInterface({input:process.stdin,output:process.stderr,historySize:0});
  try { return (await rl.question('Pair with '+server+' · one-time code (visible): ')).trim(); }
  finally { rl.close(); }
}

async function main() {
  if (!command || ['help','--help','-h'].includes(command) || rest.includes('--help'))
    return json ? show({help,modes}) : console.log(help);
  const filter = command === 'doctor' && rest[0] === '--profile';
  const legacy = !filter && (command === 'setup' || (['start','status','doctor'].includes(command) && rest.length) ||
    (['start','status'].includes(command) && !existsSync(configPath)));
  if (legacy && !json && !unattended) return import('../src/legacy.mjs');
  if (filter ? rest.length !== 2 : rest.length) throw Error('Unexpected options');
  if (command === 'demo') return demo();
  if (command === 'init') { init(); return show({configPath}); }
  if (command === 'discover') return show(discover(existsSync(configPath) ? loadConfig() : null));
  if (!existsSync(configPath)) throw Error('Run init first');
  const config = loadConfig();
  const enabled = config.profiles.filter(p=>p.enabled && (!filter || p.name === rest[1]));
  if (filter && !enabled.length) throw Error('No profiles enabled');
  if (command === 'status') {
    const saved = existsSync(credentials) && loadDevice(config.server);
    return show({server:config.server,device:saved?.label || config.device,paired:!!saved,enabled:enabled.map(p=>p.name),manual:enabled.filter(p=>p.confirm).map(p=>p.name)});
  }
  if (command === 'doctor') {
    const results = [];
    for (const p of enabled) {
      try { await check(p); results.push({name:p.name,kind:p.kind,status:'compatible'}); }
      catch { process.exitCode = 1; results.push({name:p.name,kind:p.kind,status:'check binary, cwd, model and permissions'}); }
    }
    return show(results);
  }
  if (command === 'login') {
    if (existsSync(credentials)) throw Error('Already paired');
    await login(config,await readCode(config.server));
    return show({paired:true,device:config.device});
  }
  if (command === 'logout') { await logout(config.server); return show({paired:false}); }
  if (command === 'sync') { const {unavailable}=await sync(config); return show({synced:enabled.map(p=>p.name),unavailable}); }
  if (command !== 'start' || json) throw Error('Check command');
  if (!enabled.length) throw Error('No profiles enabled');
  const manual = enabled.some(p=>p.confirm);
  if (manual && (unattended || !process.stdin.isTTY || !process.stdout.isTTY))
    throw Error('Manual profiles require a terminal');
  const rl = manual ? createInterface({input:process.stdin,output:process.stdout,historySize:0}) : null;
  const stop = new AbortController();
  const interrupt = () => { stop.abort(); process.exitCode = 130; };
  rl?.on('SIGINT',interrupt);
  process.on('SIGINT',interrupt);
  process.on('SIGTERM',interrupt);
  try {
    console.log('Starting',enabled.map(p=>p.name+' ('+p.mode+', '+p.session+', '+(p.confirm?'manual':'automatic')+')').join(', '),'on',config.server,'· Ctrl+C to stop');
    await listen(config, async (p,text,newDialog) => {
      if (!rl || stop.signal.aborted) return false;
      console.log(JSON.stringify({profile:p.name,agent:p.kind,session:p.session,newDialog:!!newDialog,mode:p.mode,model:p.model,cwd:p.cwd,text})
        .replace(/[\p{C}\p{Zl}\p{Zp}]/gu,'?'));
      const word = p.mode === 'full-access' ? 'FULL ACCESS' : 'yes';
      return await rl.question('Run and return the answer to '+config.server+'? Type '+word+': ',{signal:stop.signal}) === word;
    },stop.signal);
  } finally {
    rl?.close();
    process.off('SIGINT',interrupt);
    process.off('SIGTERM',interrupt);
  }
}

main().catch(error => {
  if (process.exitCode === 130) return;
  const message = /^(Manual profiles require a terminal|Already paired|No profiles enabled|Run init first|Wrong server|Invalid (profile|config|agent)|Configuration already exists|Check bin and cwd|HTTP [0-9]{3})/.exec(error.message)?.[0]
    || 'Check configuration, CLI compatibility, terminal and server access. See --help.';
  if (json) show({ok:false,error:message});
  else console.error(message);
  process.exitCode = 1;
});
