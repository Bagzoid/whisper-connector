import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {wire} from '../src/secure-wire.mjs';

const isolated=mkdtempSync(join(tmpdir(),'whisper-muse-encrypted-'));
process.env.HOME=process.env.USERPROFILE=isolated;
test.after(()=>rmSync(isolated,{recursive:true,force:true}));
const {privateDir}=await import('../src/config.mjs');
assert.equal(privateDir,join(isolated,'.config','whisper-connector','device'));
const {answerTurn,destinations,pollOnce}=await import('../src/device.mjs');
const {authorize,descriptor}=await import('../src/secure.mjs');
const {logFailure,logDirectory,logPath}=await import('../src/diagnostics.mjs');

test('diagnostics use platform log folders and create them on first failure',t=>{
  assert.equal(logDirectory('darwin','/home/me',{}),'/home/me/Library/Logs/Whisper Connector');
  assert.equal(logDirectory('linux','/home/me',{XDG_STATE_HOME:'relative'}),'/home/me/.local/state/whisper-connector');
  assert.equal(logDirectory('linux','/home/me',{XDG_STATE_HOME:'/state'}),'/state/whisper-connector');
  assert.equal(logDirectory('win32','C:\\me',{LOCALAPPDATA:'D:\\local'}),'D:\\local\\Whisper Connector\\Logs');
  const dir=join(temp(t),'nested','logs');
  logFailure({code:'invalid_job'},dir);
  assert.equal(JSON.parse(readFileSync(logPath(dir),'utf8')).code,'invalid_job');
});

function temp(t){
  const home=mkdtempSync(join(tmpdir(),'whisper-muse-test-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  return home;
}

test('migrate a temporary profile, including an Alpha 10 array with an ID',t=>{
  for(const version of [1,2,3]){
    const home=temp(t),env={...process.env,HOME:home,USERPROFILE:home};
    const run=(...args)=>execFileSync(process.execPath,args,{env,encoding:'utf8'});
    const cli=(...args)=>JSON.parse(run('bin/whisper-connector.mjs',...args,'--json'));
    const {configPath}=cli('init'),id=randomUUID();
    const row={kind:'muse',enabled:true,bin:join(home,'missing'),cwd:home};
    if(version!==1)row.session='temporary';
    const agents=version===3?[{id,name:'Muse',...row}]:{Muse:row};
    const data={version,agents,device:'Mini',server:'https://test.invalid'};
    writeFileSync(configPath,JSON.stringify(data));
    if(version!==3)run('--input-type=module','-e',`
      import {loadConfig,savePrivate} from './src/config.mjs';
      const {confirm,...settings}=loadConfig().profiles[0];
      const key=JSON.stringify(confirm?settings:{...settings,confirm});
      savePrivate({server:'https://test.invalid',profiles:[{key,session:'temporary',ref:'muse.Muse.${id}.temporary'}]});
    `);
    const preview=cli('config','migrate','--dry-run').migration;
    assert.deepEqual(preview.retentionChanged,['Muse']);
    assert.deepEqual(JSON.parse(readFileSync(configPath)),data);
    const report=cli('config','migrate').migration;
    assert.deepEqual(report.kept,['Muse']);
    assert.deepEqual(JSON.parse(readFileSync(report.backup)),data);
    const migrated=JSON.parse(readFileSync(configPath)).agents[0];
    assert.equal(migrated.id,id);
    assert.equal(migrated.confirm,version===1);
    assert.ok(!('session' in migrated));
    assert.equal(cli('config','migrate').migration.needed,false);
  }
});

test('pollOnce routes Muse resume after restart, rejects lost bindings and keeps logs private',async t=>{
  const dir=temp(t),chatId=randomUUID(),id=randomUUID();
  const p={kind:'muse',id,name:'Private project',cwd:dir,confirm:false,enabled:true,mode:'native',bin:'muse'};
  const ref='muse.demo.'+id+'.temporary',previous={...destinations([p],[])[0],ref,session:'temporary'};
  const connectionId=randomUUID(),server='https://example.test',author=randomUUID(),owner='0123456789abcdef';
  const state={server,connectionId,profiles:destinations([p],[previous])};
  const identity=await wire.identity();
  await authorize(state,'WSC1.'+wire.pack({origin:server,owner,id:author,pub:identity.pub}));
  const peer=descriptor(state,[p]);
  assert.equal(state.profiles[0].ref,ref);
  assert.notEqual(state.profiles[0].revision,previous.revision);
  const calls=[];
  let exportFailure;
  const execute=async(_,args)=>{
    if(args[0]==='export'){
      calls.push(['export',args[2]]);
      if(exportFailure)throw exportFailure;
      return '{}';
    }
    assert.ok(!args.includes('--no-session-log'));
    assert.ok(args.includes('--session-id'));
    const session_id=args[args.indexOf('--session-id')+1];
    calls.push(['exec',session_id]);
    return JSON.stringify({payload:{kind:'run_terminal',text:'private reply',session_id}});
  };
  const turn=async(chatMode,chat=chatId)=>{
    const head=state.secure.heads[chat];
    const epoch=wire.random(),id=randomUUID();
    const packet=await wire.question({author,origin:server,owner,connection:connectionId,peer:peer.verify,
      ref,revision:state.profiles[0].revision,mode:p.mode,chat,id,prev:head?.id??null,
      seq:chatMode==='bad-mode'?0:(head?.seq||0)+1,expires:Date.now()+600000},'private question',identity,peer,epoch);
    const m=await wire.verify('command',packet,identity.pub);
    const body=await wire.open('history',m.history,epoch,true);
    let reply;
    await pollOnce({state,profiles:[p],diagnose:event=>logFailure(event,dir)},null,
      (profile,route,text,fresh,slot)=>answerTurn(state,profile,route,text,fresh,undefined,execute,()=>{},slot),
      async(_,action,result)=>{
        if(action==='poll')return {job:{connectionId,id,author,packet}};
        reply=result.rejected?{error:'invalid_job'}:await wire.readAnswer(packet,result.packet,peer,body.reply);
      });
    return reply;
  };
  const missing=randomUUID();
  state.secure.heads[missing]={seq:1,id:randomUUID(),ref};
  assert.equal((await turn('resume',missing)).error,'thread_lost');
  assert.equal(calls.length,0);
  assert.equal((await turn('start')).text,'private reply');
  const native=calls[0][1];
  state.profiles=destinations([p],structuredClone(state.profiles));
  assert.equal((await turn('resume')).text,'private reply');
  assert.deepEqual(calls,[['exec',native],['export',native],['exec',native]]);
  const fresh=randomUUID();
  assert.equal((await turn('start',fresh)).text,'private reply');
  const second=calls.at(-1)[1];
  assert.notEqual(second,native);
  assert.equal((await turn('resume',fresh)).text,'private reply');
  assert.deepEqual(calls.slice(-2),[['export',second],['exec',second]]);
  exportFailure=Object.assign(Error('private stderr'),{code:'permission_denied'});
  assert.equal((await turn('resume')).error,'permission_denied');
  exportFailure=Error('private stderr');
  assert.equal((await turn('resume')).error,'thread_lost');
  assert.equal(calls.at(-1)[0],'export');
  assert.equal((await turn('bad-mode')).error,'invalid_job');
  const file=join(dir,'connector.err.log'),log=readFileSync(file,'utf8');
  assert.doesNotMatch(log,/private|bad-mode/i);
  for(const value of [native,second,id,chatId,dir])assert.ok(!log.includes(value));
  assert.deepEqual(log.trim().split('\n').map(line=>JSON.parse(line).stage),['binding','export','export','validation']);
  if(process.platform!=='win32')assert.equal(statSync(file).mode&0o777,0o600);
  writeFileSync(file,'x'.repeat(262144));
  logFailure({code:'unsafe details',turnId:'secret',kind:'unsafe'},dir);
  assert.equal(statSync(file+'.1').size,262144);
  assert.equal(JSON.parse(readFileSync(file)).code,'agent_error');
  assert.doesNotMatch(readFileSync(file,'utf8'),/secret|unsafe/);
});
