import {mkdirSync,constants,openSync,fstatSync,writeSync,closeSync,renameSync} from 'node:fs';
import {join,posix,win32} from 'node:path';
import {homedir} from 'node:os';
import {uuid} from './config.mjs';
import {failures} from './failures.mjs';
import {agents} from './agents.mjs';
import pkg from '../package.json' with {type:'json'};

const codes=new Set([...failures,'invalid_job','answer_too_large','declined']);
const modes=new Set(['start','resume','restore','adopt']);
const stages=new Set(['validation','binding','export','execution','result']);
let warned=false;

export function logDirectory(platform=process.platform,home=homedir(),env=process.env){
  if(platform==='darwin')return posix.join(home,'Library','Logs','Whisper Connector');
  if(platform==='win32'){
    const base=win32.isAbsolute(env.LOCALAPPDATA||'')?env.LOCALAPPDATA:win32.join(home,'AppData','Local');
    return win32.join(base,'Whisper Connector','Logs');
  }
  const base=posix.isAbsolute(env.XDG_STATE_HOME||'')?env.XDG_STATE_HOME:posix.join(home,'.local','state');
  return posix.join(base,'whisper-connector');
}
export const logPath=(directory=logDirectory())=>join(directory,'connector.err.log');

// Only allowlisted metadata. Never serialize errors, jobs or provider output.
export function logFailure({turnId,kind,mode,stage,code},directory=logDirectory()){
  const file=logPath(directory);
  const flags=constants.O_CREAT|constants.O_APPEND|constants.O_WRONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK;
  let fd;
  try {
    mkdirSync(directory,{recursive:true,mode:0o700});
    const row={time:new Date().toISOString(),version:pkg.version,
      turnId:typeof turnId==='string'&&uuid.test(turnId)?turnId:undefined,
      kind:Object.hasOwn(agents,kind)&&typeof kind==='string'?kind:undefined,
      mode:modes.has(mode)?mode:undefined,stage:stages.has(stage)?stage:'result',
      code:codes.has(code)?code:'agent_error'};
    fd=openSync(file,flags,0o600);
    const info=fstatSync(fd);
    if(!info.isFile()||info.nlink!==1||(process.platform!=='win32'&&(info.mode&0o077)))throw Error();
    if(info.size>=256*1024){
      closeSync(fd);fd=undefined;
      renameSync(file,file+'.1');
      fd=openSync(file,flags|constants.O_EXCL,0o600);
    }
    writeSync(fd,JSON.stringify(row)+'\n');
  }catch{
    if(!warned)console.warn('Cannot write the local connector error log.');
    warned=true;
  }finally{if(fd!==undefined)try{closeSync(fd)}catch{}}
}
