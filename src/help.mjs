import pkg from '../package.json' with {type:'json'};
import {agents} from './agents.mjs';
import {modes} from './config.mjs';

export const title = 'Whisper Connector v'+pkg.version;
export const help = title+`
  init       Set up agents (disabled templates with --json or --non-interactive)
  list       Show configured agents
  add KIND   Create a profile, e.g. add codex --name "My project"
  edit NAME  Change settings or rename with --name
  remove NAME  Delete a profile (--yes for unattended removal)
  pair       Pair this computer (alias for login)
  discover   Locate supported CLIs without running them
  config     Show settings and defaults (config --help for allowed values)
  doctor     Check enabled profiles without a model prompt [--profile NAME]
  login      Pair with a one-time code (stdin with --non-interactive)
  sync       Publish enabled profiles and withdraw removed ones
  secure     Authorize a sender before first start (secure --help)
  start      Listen for signed, encrypted requests (Ctrl+C to stop)
  status     Show local pairing and enabled profiles
  logout     Revoke this computer and remove its credentials
  update     Fast-forward the installed Git checkout [--check]
  --version  Print the installed version

First run pair → secure → start. Use Encrypted chats in Whisper. The terminal runs the connector.
Setup options: --json, --non-interactive. Manual approval requires a terminal.`;

export const configHelp = title+`
  config [show] [--profile NAME]    Print effective settings, including defaults
  config path                       Print the configuration file path
  config log-path                   Print the local error log path
  config validate                   Check the file without starting agents
  config migrate --dry-run          Preview migration without writing files
  config migrate                    Apply migration now (automatic on start)
  config schema                     Print the JSON Schema
  config --help                     List supported settings

~/.config/whisper-connector/config.json
  version   3 (configuration format)
  server    HTTPS origin without path or trailing slash (https://whisper.bagzoid.com)
  device    Computer label, 1–80 characters
  agents    Ordered array of up to 32 profiles

agents[]
  name      Unique display name, 1–64 characters, no path separators
  id        Generated UUID. Keep it on rename. Omit for new profiles.
  kind      Agent type (required)
  enabled   true or false (required, init sets false)
  bin       Executable name, absolute path or ~/ path, no arguments
  cwd       Absolute project directory or ~/ path (init uses current folder, omitted uses ~)
  model     default or provider model ID (up to 128 characters)
  reasoningEffort  Optional for Codex, Claude Code, Muse Code and OpenCode; values depend on the CLI and model
  mode      One of the modes below. First is the default
  confirm   true for terminal approval, false for automatic execution (default)

  kind         binary       modes
`+Object.entries(modes).map(([k,values])=>'  '+k.padEnd(13)+agents[k].padEnd(13)+values.join(', ')).join('\n')+`

Edit the file, validate and restart. Choose the chat in Whisper.
add KIND and edit NAME accept --name, --bin, --cwd, --model, --reasoning-effort, --mode,
--enabled true|false and --confirm true|false. Add enables by default.
Start a new chat after changing the project directory or execution settings.
Use --json for machine-readable output. No pairing secrets are displayed.`;

export const updateHelp = title+`
  update --check    Fetch main and compare commits without changing installed files
  update            Apply a fast-forward to a clean main checkout

Stop the listener before applying updates. Global links use the same checkout.
Run whisper-connector start again after an update. No automatic installs.`;

export const stopGuide = `If whisper-connector start is running on this computer, stop it first.
Press Ctrl+C in each terminal running it, or stop its background service.
If it is already stopped, continue. Leave Whisper open.`;
export const cardGuide = `On the phone or browser you want to send messages from, open Whisper.
Go to Devices → Trusted devices → Encrypted chats.
Expand “Authorize this installation to send” and copy the entire line starting with WSC1.
This identifies the browser or app you are authorizing. Only use your own card.
Never paste a recovery key, password or pairing code here.`;
export const restartGuide = `Run whisper-connector start on this computer.
Return to Encrypted chats in the same browser or app. Enter the fingerprint shown here and select Confirm and save. If the computer does not appear, select Refresh.`;
export const secureHelp = [title, 'whisper-connector secure', stopGuide,
  'Pair this computer first. All enabled agents on this connection will accept only signed, encrypted messages.',
  cardGuide, 'Paste the line in the terminal and type SECURE to confirm. To remove access, enter revoke followed by a listed installation ID instead.',
  restartGuide].join('\n\n');
export function enabledAgents(profiles) {
  const enabled=profiles.filter(p=>p.enabled);
  return enabled.length ? enabled.map(p=>'  • '+p.name+' ('+p.kind+', '+p.mode+')').join('\n')
    : '  No agents enabled yet. Run whisper-connector list to check your settings.';
}
