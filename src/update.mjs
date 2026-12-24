import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import pkg from '../package.json' with {type:'json'};

const root = fileURLToPath(new URL('../',import.meta.url));
const official = /^(?:https:\/\/github\.com\/|git@(?:github\.com|github-bagzoid):|ssh:\/\/git@github\.com\/)Bagzoid\/whisper-connector(?:\.git)?$/i;

export class UpdateError extends Error {}

function gitCommand(cwd, args) {
  const env = {...process.env,GIT_TERMINAL_PROMPT:'0'};
  for (const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY']) delete env[key];
  return execFileSync('git',args,{cwd,env,encoding:'utf8',timeout:60000,stdio:['ignore','pipe','pipe']}).trim();
}

// Resolve the installation from this module, never from the user's current project.
export function update(checkOnly, run=gitCommand) {
  const git = (...args)=>run(root,args);
  const local = {version:pkg.version,directory:realpathSync(root)};
  let top;
  try { top = git('rev-parse','--show-toplevel'); } catch {}
  if (!top || realpathSync(top)!==local.directory)
    throw new UpdateError('Expected a Git checkout. Install Git, clone https://github.com/Bagzoid/whisper-connector.git and run npm install --global . inside it.');
  let origin;
  try { origin = git('remote','get-url','origin'); } catch {}
  if (!official.test(origin)) throw new UpdateError('Expected the official Bagzoid/whisper-connector origin. Update this checkout manually.');
  const dirty = () => !!git('status','--porcelain','--untracked-files=normal');
  function verify() {
    if (git('branch','--show-current')!=='main') throw new UpdateError('Update requires the main branch.');
    if (dirty()) throw new UpdateError('Local changes found. Commit or stash them before updating.');
  }
  if (!checkOnly) verify();
  const head = git('rev-parse','HEAD');
  let target;
  try {
    git('fetch','--no-tags','--no-recurse-submodules','origin','refs/heads/main');
    target = git('rev-parse','--verify','FETCH_HEAD^{commit}');
  } catch { throw new UpdateError('Cannot fetch main. Check Git access and your connection.'); }
  const next = JSON.parse(git('show',target+':package.json'));
  if (next.name!==pkg.name || typeof next.version!=='string') throw new UpdateError('Unexpected package on main.');
  const info = {...local,localChanges:checkOnly && dirty(),commit:head,remoteVersion:next.version,remoteCommit:target};
  if (head===target) return {...info,status:'current'};
  try { git('merge-base','--is-ancestor',head,target); }
  catch { throw new UpdateError('Local history is ahead of main or has diverged. Update manually.'); }
  if (checkOnly) return {...info,status:'available'};
  if (Object.keys(next.dependencies||{}).length || Object.keys(next.optionalDependencies||{}).length ||
      next.engines?.node!==pkg.engines.node || JSON.stringify(next.bin)!==JSON.stringify(pkg.bin))
    throw new UpdateError('Installation requirements changed. Review the new README and reinstall manually.');
  verify();
  if (git('rev-parse','HEAD')!==head) throw new UpdateError('HEAD changed during update. Try again.');
  try { git('merge','--ff-only','--no-edit',target); }
  catch { throw new UpdateError('Fast-forward failed. Inspect git status in the connector checkout.'); }
  return {...info,version:next.version,commit:target,status:'updated',next:'Restart whisper-connector start.'};
}
