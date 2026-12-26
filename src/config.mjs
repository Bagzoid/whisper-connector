import { accessSync, constants, existsSync, statSync, realpathSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { agents } from './agents.mjs';
import { origin } from './bridge.mjs';

export const dir = join(homedir(), '.config', 'whisper-connector');
export const configPath = join(dir, 'config.json');
// Legacy profiles use <name>.json. Keep device state in a separate directory.
export const privateDir = join(dir, 'device');
export const credentials = join(privateDir, 'credentials.json');
export const modes = {
  codex: ['read-only', 'sandbox', 'full-access'],
  claude: ['no-tools'],
  muse: ['native'],
  antigravity: ['native'],
  opencode: ['native'],
};
export const reasoningEfforts = {
  codex: ['minimal', 'low', 'medium', 'high', 'xhigh'],
  claude: ['low', 'medium', 'high', 'xhigh', 'max'],
  muse: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
  opencode: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
};
export function savePrivate(value) {
  mkdirSync(privateDir, {recursive:true, mode:0o700});
  const tmp = credentials + '.' + randomUUID();
  writeFileSync(tmp, JSON.stringify(value), {flag:'wx',mode:0o600,flush:true});
  renameSync(tmp, credentials);
}
function expand(path) {
  if (path === '~') return homedir();
  return path.startsWith('~/') ? join(homedir(), path.slice(2)) : path;
}
export function binary(value, path = process.env.PATH || '') {
  const name = expand(value);
  const dirs = [...path.split(delimiter), join(homedir(),'.local/bin'), '/opt/homebrew/bin', '/usr/local/bin'];
  const candidates = isAbsolute(name) ? [name] : dirs.filter(isAbsolute).map(d => join(d,name));
  for (const file of candidates) {
    try {
      accessSync(file, constants.X_OK);
      if (statSync(file).isFile()) return realpathSync(file);
    } catch {}
  }
  return null;
}
export function initial() {
  const entries = Object.entries(agents).map(([kind, bin]) => ({
    id:randomUUID(), name:kind, kind, enabled:false, confirm:false, bin, cwd:process.cwd(), model:'default', mode:modes[kind][0],
  }));
  return {version:3, server:'https://whisper.bagzoid.com', device:hostname().split('.')[0] || 'Computer', agents:entries};
}
export function init(data=initial()) {
  mkdirSync(dir, {recursive:true,mode:0o700});
  if (existsSync(configPath)) throw Error('Configuration already exists');
  validate(data);
  writeFileSync(configPath, JSON.stringify(data,null,2)+'\n', {flag:'wx',mode:0o600});
}
const record = obj => obj && typeof obj === 'object' && !Array.isArray(obj);
const only = (obj, keys) => record(obj) && Object.keys(obj).every(k => keys.includes(k));
export const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export const validName=s=>typeof s==='string' && s===s.trim() && s.length>0 && s.length<=64 && !/[\/\\\p{C}\p{Zl}\p{Zp}]/u.test(s);
export function validate(data) {
  const array=data?.version===3 && Array.isArray(data.agents);
  if (!only(data,['version','server','device','agents']) || ![1,2,3].includes(data.version) ||
      typeof data.device !== 'string' || !data.device.trim() || data.device.length > 80 ||
      /[\\/\p{C}]/u.test(data.device) || (array ? data.agents.length>32 : !record(data.agents)||Object.keys(data.agents).length>32) ||
      typeof data.server !== 'string' || origin(data.server) !== data.server) throw Error('Invalid config');
  const profiles = [];
  for (const [key, a] of Object.entries(data.agents)) {
    const name=array?a?.name:key;
    if (array && (!a?.kind || profiles.some(p=>p.name===name))) throw Error('Invalid profile: missing kind or duplicate name');
    if (!(data.version===3 ? validName(name) : /^[\w-]{1,48}$/.test(name)) || !only(a,[...(array?['name']:[]),'id','kind','enabled','bin','cwd','model','reasoningEffort','mode','confirm','session'])) throw Error('Invalid profile');
    const {kind = name, enabled, confirm = data.version === 1, model = 'default', cwd = '~'} = a;
    if (typeof kind !== 'string' || !Object.hasOwn(agents,kind) || typeof enabled !== 'boolean' || typeof confirm !== 'boolean') throw Error('Invalid agent');
    const {mode=modes[kind][0],bin=agents[kind]} = a;
    const reasoningEffort=a.reasoningEffort;
    if (!modes[kind].includes(mode) || typeof model !== 'string' || !/^[a-zA-Z0-9][\w.:/-]{0,127}$/.test(model) ||
        (reasoningEffort!==undefined && (!reasoningEfforts[kind]?.includes(reasoningEffort) || (kind==='opencode' && model==='default'))) ||
        typeof cwd !== 'string' || !isAbsolute(expand(cwd)) || typeof bin !== 'string' ||
        !(isAbsolute(expand(bin)) || /^[\w][\w.-]*$/.test(bin))) throw Error('Invalid profile settings: '+name);
    if ('session' in a && !['persistent','temporary'].includes(a.session)) throw Error('Invalid profile session: '+name);
    if ('id' in a && (typeof a.id!=='string'||!uuid.test(a.id)||profiles.some(p=>p.id===a.id))) throw Error('Invalid or duplicate agent ID');
    profiles.push({...(a.id?{id:a.id}:{}),name,kind,enabled,model,...(reasoningEffort?{reasoningEffort}:{}),mode,cwd:expand(cwd),bin,confirm});
  }
  return {server:data.server,device:data.device,profiles};
}
export function readConfig() {
  let data;
  try { data = JSON.parse(readFileSync(configPath,'utf8')); }
  catch { throw Error('Invalid config'); }
  const config = validate(data);
  return {data,config};
}
export function loadConfig() {
  return readConfig().config;
}
export function discover(config) {
  const rows = config ? [...config.profiles] : [];
  for (const [kind,bin] of Object.entries(agents)) {
    const configured = rows.filter(p => p.kind === kind);
    if (!configured.length || (!configured.some(p => binary(p.bin)) && binary(bin)))
      rows.push({kind,bin,enabled:false});
  }
  return rows.map(p => {
    const file = binary(p.bin);
    const status = !file ? 'not-found' : p.enabled ? 'enabled' : 'not-configured';
    return {name:p.name || null,kind:p.kind,status,confirm:p.confirm,bin:file || p.bin,modes:modes[p.kind]};
  });
}
export function resolveProfile(profile) {
  const bin = binary(profile.bin);
  if (!bin || !statSync(profile.cwd).isDirectory()) throw Error('Check bin and cwd: '+profile.name);
  return {...profile,bin,cwd:realpathSync(profile.cwd)};
}
