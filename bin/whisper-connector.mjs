#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { configPath, credentials, discover, loadConfig, readConfig, modes } from '../src/config.mjs';
import { EnrollmentError, login, logout, listen, loadDevice, check, sync } from '../src/device.mjs';
import pkg from '../package.json' with {type:'json'};
import {title, help, configHelp, updateHelp, secureHelp, stopGuide, cardGuide, restartGuide, enabledAgents} from '../src/help.mjs';
import {update, UpdateError} from '../src/update.mjs';

import {authorize} from '../src/secure.mjs';
import {savePrivate} from '../src/config.mjs';
import {manage,Usage} from '../src/manage.mjs';
import {migrateConfig,retentionChanges} from '../src/identity.mjs';
const args = process.argv.slice(2);
const json = args.includes('--json');
const unattended = args.includes('--non-interactive');
const [action, ...rest] = args.filter(x => !['--json','--non-interactive'].includes(x));
const command=action==='pair'?'login':action;
let migration;
const retentionWarning=names=>'Session retention change: local CLIs may now save chat history on disk for '+names.join(', ')+'. Old chats may need a reviewed excerpt to resume.';
function prepareConfig({explicit=false,dryRun=false}={}){
  const {data,report}=migrateConfig({dryRun});
  if(report.needed||explicit){
    migration=report;
    if(!json){
      const label=report.from===report.to?'Config v'+report.to+(report.fromFormat==='object'?' · object → array':''):'Config v'+report.from+' → v'+report.to;
      const result=!report.needed?'already current':dryRun?'preview':'migration complete';
      console.log(label+' · '+result+' · IDs kept: '+report.kept.length+' · new: '+report.added.length);
      if(report.retentionChanged.length)console.warn(retentionWarning(report.retentionChanged));
      if(report.added.length)console.log('New IDs for:',report.added.join(', '));
      if(report.unmatched)console.warn('Unmatched previous profiles:',report.unmatched,'· Their chats may not resume.');
      if(report.backup)console.log('Backup:',report.backup);
      if(dryRun)console.log('No changes made.');
    }
  }
  return data;
}
function show(data) {
  if (json) console.log(JSON.stringify(migration?{...data,migration}:data));
  else if (Array.isArray(data)) {
    for (const p of data) console.log([p.name,p.kind,p.status,p.mode,p.bin].filter(Boolean).join(' · '));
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

import {logPath} from '../src/diagnostics.mjs';

function configuration() {
  const sub = rest[0] && !rest[0].startsWith('-') ? rest[0] : 'show';
  const options = rest.slice(sub===rest[0]?1:0);
  if(sub==='migrate'){
    if(options.length && (options.length!==1||options[0]!=='--dry-run'))throw Error('Unexpected options');
    if(!existsSync(configPath))throw Error('Run init first');
    prepareConfig({explicit:true,dryRun:options.length===1});
    if(json)show({ok:true});
    return;
  }
  const filtered = sub==='show' && options.length===2 && options[0]==='--profile';
  if (options.length && !filtered) throw Error('Unexpected options');
  if (sub==='log-path') return json ? show({logPath:logPath()}) : console.log(logPath());
  if (sub==='path') return json ? show({configPath}) : console.log(configPath);
  if (sub==='schema') return console.log(readFileSync(new URL('../config.schema.json',import.meta.url),'utf8').trim());
  if (!['show','validate'].includes(sub)) throw Error('Unexpected options');
  if (!existsSync(configPath)) throw Error('Run init first');
  const {data,config} = readConfig();
  const warnings = [];
  if (data.version===1) warnings.push('Older config. Omitted confirm means manual approval. Preserve existing settings when upgrading.');
  const changes=retentionChanges(data,config);
  if(changes.length)warnings.push(retentionWarning(changes));
  if (!json && sub==='show') for (const warning of warnings) console.error(warning);
  if (sub==='validate') return show({valid:true,...(warnings.length?{warnings}:{})});
  const entries = config.profiles.filter(p=>!filtered || p.name===options[1]).map(({name,...settings})=>[name,settings]);
  const agents=data.version===3?entries.map(([name,p])=>({name,...p})):Object.fromEntries(entries);
  if (filtered && !entries.length) throw Error('Unknown profile');
  const settings = {version:data.version,server:config.server,device:config.device,agents};
  if (json) show({configPath,settings,warnings});
  else console.log(configPath+'\n'+JSON.stringify(settings,null,2));
}

async function main() {
  if (!command || ['help','--help','-h'].includes(command) || rest.includes('--help') || rest.includes('-h')) {
    const topic = command==='help' ? rest[0] : command;
    const text = topic==='secure'?secureHelp:topic==='config'?configHelp:topic==='update'?updateHelp:help;
    return json ? show({version:pkg.version,help:text,modes}) : console.log(text);
  }
  if(command==='secure') {
    if(json || unattended || rest.length || !process.stdin.isTTY || !process.stdout.isTTY) throw Error('Unexpected options');
    prepareConfig();
    const config=loadConfig();
    if(!existsSync(credentials)) throw new Usage('Pair this computer first with whisper-connector pair. Then run whisper-connector secure.');
    const state=loadDevice(config.server);
    const before=JSON.stringify(state);
    const rl=createInterface({input:process.stdin,output:process.stdout,historySize:0});
    try {
      console.log(stopGuide);
      console.log('\nThis app can send encrypted requests to all enabled agents on this computer.');
      console.log(enabledAgents(config.profiles));
      console.log('\n'+cardGuide);
      const senders=state.secure?.senders||[];
      if(senders.length) {
        console.log('\nTo remove access instead, type revoke followed by one of these installation IDs.');
        for(const row of senders) console.log('  '+row.id);
      }
      const value=(await rl.question('\nPaste the WSC1. line here (Enter to cancel) > ')).trim();
      if(!value)return;
      if(value.startsWith('revoke ')) {
        const id=value.slice(7).trim();
        if(!senders.some(r=>r.id===id)) throw new Usage('Unknown installation ID. Run whisper-connector secure and use a listed ID.');
        state.secure.senders=state.secure.senders.filter(r=>r.id!==id);
      } else {
        try { await authorize(state,value); }
        catch { throw new Usage('Could not authorize this installation. Run whisper-connector secure again and copy the full WSC1. line from your own Whisper account on '+config.server+'.'); }
      }
      const change=value.startsWith('revoke ')?'remove access for this installation':'allow this installation to send commands to all enabled agents';
      if(await rl.question('Type SECURE to '+change+' > ')!=='SECURE') return;
      if(JSON.stringify(loadDevice(config.server))!==before || JSON.stringify(loadConfig())!==JSON.stringify(config))
        throw new Usage('Settings changed during setup. Stop Whisper Connector and run whisper-connector secure again.');
      savePrivate(state);
      console.log('Saved.\n'+restartGuide);
    } finally { rl.close(); }
    return;
  }
  if (['init','list','add','edit','remove'].includes(command))
    return show(await manage(command,rest,!json&&!unattended&&process.stdin.isTTY,prepareConfig));
  if (command==='config') return configuration();
  if (command==='update') {
    if (rest.length && (rest.length!==1 || rest[0]!=='--check')) throw Error('Unexpected options');
    return show(update(rest[0]==='--check'));
  }
  if(command==='start'&&!json)console.log(title);
  const filter = command === 'doctor' && rest[0] === '--profile';
  if(['start','status'].includes(command) && rest.length)
    throw new Usage('Use whisper-connector pair and secure for this computer. Run start or status without a profile name.');
  if (filter ? rest.length !== 2 : rest.length) throw Error('Unexpected options');
  if (['--version','-v','version'].includes(command))
    return json ? show({version:pkg.version}) : console.log('v'+pkg.version);
  if (command==='demo') throw Error('Open Agents in Whisper to chat. Use doctor to check local profiles.');
  if (command==='setup') throw Error('Use init and login to pair this computer.');
  if (!['init','discover','status','doctor','login','logout','sync','start'].includes(command)) throw Error('Unknown command. See --help.');
  if (command === 'discover') return show(discover(existsSync(configPath) ? loadConfig() : null));
  if (!existsSync(configPath)) throw Error('Run init first');
  if(command==='start'&&json)throw Error('Unexpected options');
  if(['sync','start','login'].includes(command))prepareConfig();
  const config = loadConfig();
  const enabled = config.profiles.filter(p=>p.enabled && (!filter || p.name === rest[1]));
  if (filter && !enabled.length) throw Error('No profiles enabled');
  if (command === 'status') {
    const saved = existsSync(credentials) && loadDevice(config.server);
    return show({version:pkg.version,server:config.server,device:saved?.label || config.device,paired:!!saved,protectedOnly:true,authorizedInstallations:saved?.secure?.senders?.length||0,enabled:enabled.map(p=>p.name),manual:enabled.filter(p=>p.confirm).map(p=>p.name)});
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
    return show({paired:true,device:config.device,next:'Run whisper-connector secure to authorize your Whisper app.'});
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
    console.log('Starting',enabled.map(p=>p.name+' ('+p.mode+', '+(p.confirm?'manual':'automatic')+')').join(', '),'on',config.server,'· Ctrl+C to stop');
    await listen(config, async (p,text,newDialog) => {
      if (!rl || stop.signal.aborted) return false;
      console.log(JSON.stringify({profile:p.name,agent:p.kind,newDialog:!!newDialog,mode:p.mode,model:p.model,cwd:p.cwd,text})
        .replace(/[\p{C}\p{Zl}\p{Zp}]/gu,'?'));
      const word = p.mode === 'full-access' ? 'FULL ACCESS' : 'yes';
      return await rl.question('Run and send the encrypted reply via '+config.server+'? Type '+word+': ',{signal:stop.signal}) === word;
    },stop.signal,(previous,fingerprint)=>{
      if(fingerprint){
        console.log('Protected only · Compare in Whisper:',fingerprint);
        console.log('Setting up? Return to Encrypted chats in Whisper and enter the fingerprint above. If the computer is missing, select Refresh.');
      }
      if(typeof previous==='string' && /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(previous) && previous!==pkg.version)
        console.log('Version changed: v'+previous+' → v'+pkg.version);
      console.log('Connected · Listening on '+config.device);
    });
  } finally {
    rl?.close();
    process.off('SIGINT',interrupt);
    process.off('SIGTERM',interrupt);
  }
}

main().catch(error => {
  if (process.exitCode === 130) return;
  const message = error instanceof Usage || error instanceof EnrollmentError || /^(Invalid or duplicate agent ID|Configuration changed|Invalid profile: create)/.test(error.message) || error instanceof UpdateError || /^(Unexpected options|Unknown profile|Use init and login|Open Agents in Whisper|Unknown command)/.test(error.message) ? error.message : /^(Manual profiles require a terminal|Already paired|No profiles enabled|Run init first|Wrong server|Invalid (profile|config|agent)|Configuration already exists|Check bin and cwd|HTTP [0-9]{3})/.exec(error.message)?.[0]
    || 'Check configuration, CLI compatibility, terminal and server access. See --help.';
  if (json) show({ok:false,error:message});
  else console.error(message);
  process.exitCode = 1;
});
