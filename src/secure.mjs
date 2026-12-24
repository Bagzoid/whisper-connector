import {wire} from './secure-wire.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {privateDir,savePrivate,uuid} from './config.mjs';
import {failures} from './failures.mjs';

const valid=x=>typeof x==='string' && uuid.test(x);
const {check}=wire;

// Enrolment is local and interactive. Never accept a sender key from poll or sync.
export async function authorize(state,card) {
  check(typeof card==='string' && card.length<1024 && card.startsWith('WSC1.'));
  const {origin,owner,id,pub}=wire.unpack(card.slice(5));
  check(origin===state.server && /^[a-f0-9]{16}$/.test(owner) && valid(id));
  await wire.verifier(pub);
  if(!state.secure) state.secure={owner,machine:await wire.machine(),senders:[],heads:{}};
  const s=state.secure;
  check(s.owner===owner);
  const old=s.senders.find(x=>x.id===id);
  if(old) check(old.pub===pub);
  else {
    check(s.senders.length<16 && !s.senders.some(x=>x.pub===pub));
    s.senders.push({id,pub});
  }
}
export function descriptor(state,profiles) {
  const {owner,machine,senders}=state.secure;
  return {v:1,origin:state.server,owner,connection:state.connectionId,box:machine.box,verify:machine.sign.pub,senders,
    profiles:state.profiles.map(({ref,revision},i)=>({ref,revision,name:profiles[i].name,mode:profiles[i].mode}))};
}
export function reserve(state,meta) {
  // Exclusive creation survives crashes and excludes concurrent listeners even with stale state.
  check(valid(state.connectionId)&&valid(meta.chat)&&valid(meta.id));
  const folder=join(privateDir,'processed',state.connectionId);
  mkdirSync(folder,{recursive:true,mode:0o700});
  const options={flag:'wx',mode:0o600,flush:true};
  writeFileSync(join(folder,meta.id), '',options);
  writeFileSync(join(folder,meta.chat+'.'+meta.seq), '',options);
  state.secure.heads[meta.chat]={seq:meta.seq,id:meta.id,ref:meta.ref};
  savePrivate(state);
}

export async function handleProtected(state,profiles,job,confirm,answer,signal,claim=reserve,now=Date.now()) {
  const s=state.secure;
  check(s && typeof job.packet==='string' && job.packet.length<=200000 && valid(job.id));
  const sender=s.senders.find(x=>x.id===job.author);
  check(sender);
  const m=await wire.verify('command',job.packet,sender.pub);
  check(m.sender===sender.pub && m.author===sender.id && m.owner===s.owner && m.origin===state.server &&
    m.id===job.id && m.connection===state.connectionId && m.connection===job.connectionId &&
    m.peer===s.machine.sign.pub && valid(m.chat) && valid(m.id) && valid(m.revision) &&
    Number.isSafeInteger(m.expires) && m.expires>now && m.expires<=now+660000);
  const index=state.profiles.findIndex(r=>r.ref===m.ref && r.revision===m.revision);
  const route=state.profiles[index], profile=profiles[index], head=s.heads[m.chat];
  check(route && profile && m.mode===profile.mode && !signal?.aborted);
  check(m.seq===(head?.seq||0)+1 && m.prev===(head?.id||null) && (!head||head.ref===m.ref));
  const {text,reply}=await wire.open('prompt',m.box,s.machine.decrypt,false);
  check(typeof text==='string' && !!text.trim() && text.length<=8000 && wire.decode(reply).length===32);
  claim(state,m);
  let result;
  try {
    if(profile.confirm!==false && !await confirm(profile,text,!head)) result={error:'declined'};
    else if(signal?.aborted || Date.now()>m.expires) result={error:'expired'};
    else {
      const value=await answer(profile,route,text,!head,{chatId:m.chat,mode:head?'resume':'start',protected:true});
      result=typeof value==='string' && value.trim() && value.length<=32000 ? {text:value} : {error:'answer_too_large'};
    }
  } catch(e) { result={error:failures.has(e.code)?e.code:'agent_error'}; }
  return wire.answer(job.packet,reply,result,s.machine.sign.key);
}
