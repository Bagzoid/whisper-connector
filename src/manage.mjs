import {createInterface} from 'node:readline/promises';
import {randomUUID} from 'node:crypto';
import {initial,init,configPath,binary,modes,reasoningEfforts,readConfig,validName} from './config.mjs';
import {agents} from './agents.mjs';
import {replaceConfig} from './identity.mjs';

export class Usage extends Error {}
function requireValue(ok,message='Unexpected options. See config --help.'){
  if(!ok)throw new Usage(message);
}
function options(args){
  const flags={};
  for(let i=0;i<args.length;i+=2){
    const raw=args[i].slice(2), key=raw==='reasoning-effort'?'reasoningEffort':raw, value=args[i+1];
    requireValue(args[i].startsWith('--') && ['name','bin','cwd','model','reasoningEffort','mode','enabled','confirm'].includes(key)
      && !Object.hasOwn(flags,key) && value && !value.startsWith('--'));
    flags[key]=value;
  }
  return flags;
}
export async function manage(command,args,interactive,prepareConfig){
  if(command==='list'){
    requireValue(!args.length);
    return readConfig().config.profiles.map(({name,kind,mode,enabled})=>({name,kind,mode,status:enabled?'enabled':'disabled'}));
  }
  const rl=interactive?createInterface({input:process.stdin,output:process.stderr,historySize:0}):null;
  const ask=async(label,value)=>rl?(await rl.question(label+' ['+value+'] ')).trim()||value:value;
  const kinds=Object.keys(agents);
  async function profile(kind,name,current,flags){
    requireValue(Object.hasOwn(agents,kind),'Choose an agent type from discover.');
    const next={id:current.id??randomUUID(),name,kind,enabled:true,cwd:current.id?'~':process.cwd(),mode:modes[kind][0],
      model:'default',bin:agents[kind],confirm:false,...current,...flags};
    const label=flags.name??await ask('Agent name',name);
    requireValue(validName(label),'Use a name of 1–64 characters without path separators.');
    for(const [key,text] of [['bin','Executable'],['cwd','Project directory'],['model','Model'],
      ...(reasoningEfforts[kind]?[['reasoningEffort','Reasoning effort ('+reasoningEfforts[kind].join(', ')+')']]:[]),
      ['mode','Permissions ('+modes[kind].join(', ')+')'],['confirm','Manual approval (true/false)'],['enabled','Enabled (true/false)']]){
      if(!Object.hasOwn(flags,key))next[key]=await ask(text,next[key]);
      if(['enabled','confirm'].includes(key)){
        requireValue(['true','false'].includes(String(next[key])),'Use true or false.');
        next[key]=String(next[key])==='true';
      }
    }
    next.name=label;
    return next;
  }
  try{
    if(command==='init'){
      requireValue(!args.length);
      const data=initial();
      if(rl){
        data.device=await ask('Computer name',data.device);
        for(const kind of kinds)console.error(kind+' · '+(binary(agents[kind])||'not found'));
        const selected=await ask('Agent types to configure, comma separated','none');
        data.agents=[];
        if(selected!=='none')for(const kind of selected.split(',').map(s=>s.trim())){
          const row=await profile(kind,kind,{},{});
          requireValue(!data.agents.some(p=>p.name===row.name),'Agent name already exists.');
          data.agents.push(row);
        }
      }
      init(data);
      return {configPath,next:'whisper-connector pair'};
    }
    const add=command==='add';
    const data=prepareConfig(),original=JSON.stringify(data);
    const choices=add?kinds:data.agents.map(p=>p.name);
    let selected=args.shift();
    if(!selected&&rl){
      choices.forEach((v,i)=>console.error((i+1)+'. '+v));
      selected=choices[Number(await ask('Select number',''))-1];
    }
    requireValue(choices.includes(selected),'Unknown profile or type. See list or discover.');
    if(command==='remove'){
      requireValue(args.length===1&&args[0]==='--yes'||!args.length&&rl&&(await ask('Remove '+selected+'? Type yes','no'))==='yes','Removal requires --yes or interactive confirmation.');
      data.agents.splice(choices.indexOf(selected),1);
    }else{
      const flags=options(args);
      requireValue(rl||add||Object.keys(flags).length);
      const index=add?data.agents.length:choices.indexOf(selected);
      const old=data.agents[index]??{};
      const row=await profile(add?selected:old.kind,selected,old,flags);
      requireValue(!data.agents.some((p,i)=>i!==index&&p.name===row.name),'Agent name already exists. Use --name.');
      data.agents[index]=row;
    }
    replaceConfig(data,original);
    return {configPath,next:'Restart the connector or run sync with the listener stopped.'};
  }finally{rl?.close()}
}
