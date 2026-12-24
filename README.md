<p align="center">
  <a href="https://whisper.bagzoid.com/app/welcome"><img src="docs/assets/whisper.png" width="88" height="88" alt="Whisper"></a>
</p>

<h1 align="center">Whisper Connector</h1>

<p align="center">
  <strong>Ask from your phone. Get an answer from the agent on your computer.</strong>
</p>

<p align="center">
  <a href="#codex" title="Codex"><img src="docs/assets/agents/codex-color.png" width="40" height="40" alt="Codex"></a> &nbsp;&nbsp;
  <a href="#claude-code" title="Claude Code"><img src="docs/assets/agents/claudecode-color.png" width="40" height="40" alt="Claude Code"></a> &nbsp;&nbsp;
  <a href="#muse-code" title="Muse Code"><img src="docs/assets/agents/muse-color.png" width="40" height="40" alt="Muse Code"></a> &nbsp;&nbsp;
  <a href="#antigravity" title="Antigravity"><img src="docs/assets/agents/antigravity-color.png" width="40" height="40" alt="Antigravity"></a>
</p>

<p align="center">
  <a href="https://github.com/Bagzoid/whisper-connector/actions/workflows/test.yml"><img alt="Tests" src="https://github.com/Bagzoid/whisper-connector/actions/workflows/test.yml/badge.svg"></a>
  <img alt="Package version" src="https://img.shields.io/github/package-json/v/Bagzoid/whisper-connector?color=704FD5">
  <img alt="Node.js 22.12 or newer" src="https://img.shields.io/badge/Node.js-22.12%2B-357A52">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-605D70"></a>
</p>

<p align="center">
  <a href="https://whisper.bagzoid.com/app/welcome">Explore Whisper</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#agent-profiles">Agent profiles</a> ·
  <a href="docs/protocol.md">API</a> ·
  <a href="SECURITY.md">Security</a>
</p>

[Whisper](https://whisper.bagzoid.com/app/welcome) turns spoken ideas into notes and tasks. This open-source bridge lets you choose a computer and an agent for a question. The agent runs on that computer and the final reply comes back to your phone.

> **Laptop · Website · Codex**<br>
> **You** — Which build finished first?<br>
> **Codex** — Build B took 9 seconds. Build A took 12.<br>
> **You** — How much faster was it?<br>
> **Codex** — Three seconds.

One computer can host several projects and agents with a single pairing. Each project can have multiple independent chats. Choose a chat in Whisper and the connector resumes it after a restart. Session support for Claude Code, Muse Code, Antigravity and OpenCode is experimental.

## Quick start

> [!IMPORTANT]
### Encrypted text chats · experimental

Requires Whisper **0.12.0+** and Connector **0.1.0-alpha.12+**. Use a disposable project. Pair the computer normally, stop any running `whisper-connector start` on this computer (Ctrl+C in its terminal, or stop the background service) and check the permissions of **every enabled profile**. Switching covers the entire pairing. Existing ordinary chats stay readable on the server.

1. In Whisper open Devices → Trusted devices → Encrypted chats → Authorize this installation to send on the phone or browser you want to authorize. Copy the full line starting with `WSC1.`.
2. Run `whisper-connector secure` locally. Paste the card, then type `SECURE`. Never paste a recovery code.
3. Run `whisper-connector start`. Return to Encrypted chats in the same browser or app. Whisper 0.12.1+ looks for your computer automatically while setup is open. If it does not appear, select Refresh. Enter the fingerprint printed by your terminal and select Confirm and save. Verify it again after changing profiles or authorized installations.
4. Start a new encrypted chat. Repeat enrollment locally for each installation allowed to send. To remove one, stop the listener, run `secure`, enter `revoke <installation UUID>`, confirm and restart. Also revoke it in Whisper.

[Security limits and recovery](SECURITY.md#encrypted-text-chats) · [Wire format](docs/protocol.md#protected-mode)

> Ordinary device pairing requires Whisper **0.9.0 or later** with device pairing enabled. Upgrade the server first. Already paired? Skip setup and follow [Update](#update) on each computer.

### 1. Install the connector

Use Git and Node.js 22.12 or newer. Keep the cloned folder in place. The global command links to it.

```bash
git clone https://github.com/Bagzoid/whisper-connector.git
cd whisper-connector
npm install --global .
whisper-connector --version
```

### 2. Find your agents

```bash
cd ~/Projects/Website
whisper-connector discover
whisper-connector init
```

Replace the example folder with an **isolated test project**. Discovery looks for installed binaries without running them. Interactive init asks which agents to configure. Use `init --non-interactive` for disabled templates.

<details>
<summary><strong>Prefer to have your coding agent set this up?</strong></summary>

Give your local agent this prompt from the cloned repository.

> Read AGENTS.md. Discover installed agents and show me the paths you found. Ask which projects and permissions to use. Configure only the profiles I choose, run doctor and leave pairing to me.

The [setup guide for agents](AGENTS.md) covers JSON output and non-interactive checks. Keep your pairing code out of chat.

</details>

### 3. Review your profiles

Run `whisper-connector list` to see configured profiles. If you already selected your project in the wizard, continue to [pairing](#4-pair-and-start). To add a second project and rename it, run the following commands.

```bash
whisper-connector add codex --name "Backend" --cwd ~/Projects/Website
whisper-connector edit "Backend" --name "Website backend"
whisper-connector list
```

You can also edit `~/.config/whisper-connector/config.json`. This example is for a **new** configuration. The connector fills in missing IDs. Keep each existing ID when changing a name so its chats stay linked.

```json
{
  "version": 3,
  "server": "https://whisper.bagzoid.com",
  "device": "Laptop",
  "agents": [
    {
      "name": "website",
      "kind": "codex",
      "enabled": true,
      "cwd": "~/Projects/Website",
      "mode": "read-only"
    },
    {
      "name": "writing",
      "kind": "claude",
      "enabled": true,
      "cwd": "~/Projects/Writing",
      "mode": "no-tools"
    }
  ]
}
```

[All five agents](config.example.json) · [Configuration guide](docs/configuration.md) · [JSON Schema](config.schema.json)

### 4. Pair and start

> [!IMPORTANT]
> Live use requires a compatible server with device pairing enabled. Access to the public Whisper welcome page does not grant access to this preview.

```bash
whisper-connector doctor
whisper-connector pair
whisper-connector start
```

1. On your phone, open **Devices → Pair computer**. Enter the ten-minute code at the login prompt on your computer.
2. After starting the connector, open Agents. Choose a computer, profile and agent. Write or dictate a message and press the send arrow.
3. Read the reply on your phone. Keep the computer awake and the connector running. Press **Ctrl+C** to stop.

**Automatic by default in config v3.** Enabled profiles process requests from the paired server and send replies automatically. Check the [permissions](SECURITY.md) before enabling a profile, especially native or full access. Set `"confirm": true` on any profile to review its requests in the terminal. Restart after editing. Use `whisper-connector status` to see which profiles require review.

## Agent status

Open **Devices** to check computers and set a display name for each profile in Whisper. A grey dot means the connector is offline. A red dot means the computer is connected but that agent is unavailable. You can still read previous chats in **Agents**. Dictation and retries put editable text in the composer. Press the send arrow to submit it. One failed turn does not stop other profiles. A profile that fails startup checks stays unavailable until you fix it and restart the connector. See [troubleshooting](docs/troubleshooting.md).

## Continue a conversation

Tap an agent to choose a chat or start a new one. Tap a recent chat to resume that specific conversation. Switch projects without losing your place. Previously opened desktop chats are not imported. If the local session is gone, you can review an excerpt before sending it to a new session. To continue with another agent, open the chat menu, choose the destination and review the excerpt. It goes to a new chat only when you send a message. Voice shortcuts can also send directly to a chosen destination without phone preview. Check your profile permissions before enabling them.

## Inspect your configuration

```bash
whisper-connector config --help
whisper-connector config path
whisper-connector config
whisper-connector config show --profile website
whisper-connector config validate
```

The first command lists options and modes for each agent. The settings view includes defaults and local paths. It never reads the pairing file. Validation checks the configuration without running an agent. Use `doctor` to check enabled executables. [Full configuration reference](docs/configuration.md)

## Update

Finish pending requests and stop the listener with **Ctrl+C**. On your first upgrade from Alpha 8 or earlier, run `git pull --ff-only` in the original clone. For later updates use the built-in commands below.

```bash
whisper-connector --version
whisper-connector update --check
```

The check fetches the official main branch and compares commits, even when both package versions match. Review incoming changes before installing.

```bash
whisper-connector update
whisper-connector --version
```

### Upgrade an existing configuration

Repeat on each paired computer. Keep its local configuration and pairing files in place. The optional preview checks existing IDs locally without writing files or contacting Whisper.

```bash
whisper-connector config migrate --dry-run
```

If any previous profiles are unmatched, check their original names, paths and settings before starting. The first sync cancels pending requests made under the old policy. Once this computer has synced with Alpha 9, older clients cannot sync the same pairing.

```bash
whisper-connector start
```

**Session storage changes in Alpha 11.** All device profiles now resume chats. Local CLIs may save history on disk, including for previously temporary profiles. Review `config migrate --dry-run` before restarting. A chat without a saved session requires a reviewed excerpt or a new chat. See [local error diagnostics](docs/troubleshooting.md#local-error-log).

Alpha 11 converts v1, v2 and Alpha 9’s keyed v3 profiles to an ordered v3 array. Each former key becomes the profile’s `name`. Existing IDs are preserved. Startup prints the backup path after migration. Keep the backup if you plan to return to Alpha 9, which cannot read arrays. The server protocol and pairing stay the same. To migrate separately, run `whisper-connector config migrate`. The console shows the installed version and reports changes since the last successful listener startup. [Migration and startup](docs/configuration.md#migration-and-startup)

An installation linked with `npm install --global .` uses the original checkout. Run these commands from any folder. The updater only fast-forwards a clean main branch. It leaves local edits, settings and pairing files alone. Updates run only on request.

If your installation is a separate copy or you switched Node versions, reinstall from the updated clone with `npm install --global .`. This alpha is distributed through GitHub. There is no npm registry release.


## Agent profiles

| Agent | Executable | Conversation | Default permissions |
| --- | --- | --- | --- |
| [Codex](#codex) | `codex` | Resumable thread | Read-only |
| [Claude Code](#claude-code) | `claude` | Resumable · experimental | Built-in tools off |
| [Muse Code](#muse-code) | `muse` | Resumable · experimental | Local CLI policy |
| [Antigravity](#antigravity) | `agy` | Resumable · experimental | Local CLI policy |
| [OpenCode](#opencode) | `opencode` | Resumable · experimental | Local CLI policy |

Each example below is one profile in the `agents` array. Change the project path before testing. Leave `model` at `default` to use your CLI's choice, or supply a model ID available to your account.

### <img src="docs/assets/agents/codex-color.png" width="26" height="26" alt="" align="absmiddle" hspace="4">Codex

**Continue a project conversation.** Ask which tests cover a feature, then ask a follow-up in the same thread. The connector checks the returned project and permission settings before sending a question.

```json
{
  "name": "website",
  "kind": "codex",
  "enabled": true,
  "cwd": "~/Projects/Website",
  "mode": "read-only",
  "model": "default"
}
```

```bash
whisper-connector doctor --profile website
```

[Codex permissions and thread recovery](docs/agents/codex.md) · [Codex CLI](https://developers.openai.com/codex/cli/)

### <img src="docs/assets/agents/claudecode-color.png" width="26" height="26" alt="" align="absmiddle" hspace="4">Claude Code

**Work with the text you send.** Try dictating a rough idea and asking for a concise release note. The connector disables built-in tools and starts a fresh process for every request.

```json
{
  "name": "writing",
  "kind": "claude",
  "enabled": true,
  "cwd": "~/Projects/Writing",
  "mode": "no-tools"
}
```

```bash
whisper-connector doctor --profile writing
```

[Claude Code setup](docs/agents/claude.md) · [CLI reference](https://code.claude.com/docs/en/cli-reference)

### <img src="docs/assets/agents/muse-color.png" width="26" height="26" alt="" align="absmiddle" hspace="4">Muse Code

**Pick up a saved session.** Muse receives a temporary prompt file. Only the final answer from its terminal event is returned to Whisper.

```json
{
  "name": "research",
  "kind": "muse",
  "enabled": true,
  "cwd": "~/Projects/Research",
  "mode": "native"
}
```

```bash
whisper-connector doctor --profile research
```

[Muse Code setup](docs/agents/muse.md) · [Configuration reference](https://dev.meta.ai/docs/muse-code/configuration)

### <img src="docs/assets/agents/antigravity-color.png" width="26" height="26" alt="" align="absmiddle" hspace="4">Antigravity

**Connect the local Antigravity CLI.** Its executable is called `agy`. The connector sends one structured message and waits for a successful final result. If discovery misses your installation, replace `agy` with its absolute path.

```json
{
  "name": "prototype",
  "kind": "antigravity",
  "enabled": true,
  "bin": "agy",
  "cwd": "~/Projects/Prototype",
  "mode": "native"
}
```

```bash
whisper-connector doctor --profile prototype
```

[Antigravity setup](docs/agents/antigravity.md) · [Headless mode](https://antigravity.google/docs/cli/headless/)

### OpenCode

**Run OpenCode non-interactively.** The connector sends the question on stdin to `opencode run --format json` and returns the text of the final step. Set `bin` to an absolute path if discovery misses your installation.

```json
{
  "name": "sandbox",
  "kind": "opencode",
  "enabled": true,
  "bin": "opencode",
  "cwd": "~/Projects/Sandbox",
  "mode": "native"
}
```

```bash
whisper-connector doctor --profile sandbox
```

[OpenCode setup](docs/agents/opencode.md) · [OpenCode CLI](https://opencode.ai/docs/cli/)

> [!WARNING]
> Native mode inherits local permissions. Muse, Antigravity and OpenCode may access files, run commands or use the network. Test in an isolated environment. Muse Code, Antigravity and OpenCode have also been tried with live accounts. Verify your own profile before relying on it.

## What stays on your computer?

| Shared with the paired server | Kept by the connector locally |
| --- | --- |
| Computer label, profile names, agent kinds and routing IDs | Executable paths, project folders, model settings and permissions |
| Connector version, profile mode, approval setting, available usage and sign-in indicators | Raw provider errors and account identifiers |
| Questions and final replies | Provider credentials and native session IDs |

The connector uses one outbound HTTPS long poll per computer and opens no listening port. One request can run per computer at a time. Your agent may include project context in requests to its provider. Provider charges and limits may apply. [Read the security guide](SECURITY.md) before pairing.

<details>
<summary><strong>Manage profiles, disconnect or upgrade from Alpha 2</strong></summary>

Stop the listener before editing the config. Use `edit NAME --enabled false` to disable a profile while preserving local bindings. Use `remove NAME` to delete it. Restart to sync, or publish the new list without starting the listener.

```bash
whisper-connector status
whisper-connector sync
```

Run `whisper-connector logout` only to revoke the whole computer. Renames preserve chat links. Changes to execution settings cancel pending requests at sync. Changing project folders requires explicit context recovery. A request never switches to another agent automatically.

Alpha 2 profiles still support `start <profile>` and `status <profile>`. Device login creates a separate pairing. Revoke old tokens separately.

</details>

## Development

```bash
npm test
node bin/whisper-connector.mjs --version
npm pack --dry-run
```

[Server protocol](docs/protocol.md) · [Troubleshooting](docs/troubleshooting.md) · [Report an issue](https://github.com/Bagzoid/whisper-connector/issues)

Keep credentials, personal prompts and security reports out of public issues.

---

[MIT license](LICENSE) · [Agent icons](docs/assets/agents/README.md) · An independent project by [Bagzoid](https://github.com/Bagzoid)
