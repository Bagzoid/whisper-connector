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
  <img alt="Alpha 8" src="https://img.shields.io/badge/release-alpha%208-704FD5">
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

One computer can host several projects and agents with a single pairing. Each persistent profile can keep multiple independent chats across restarts. Session support for Claude Code, Muse Code, Antigravity and OpenCode is experimental.

## Quick start

### 1. Try it offline

With Git and Node.js 22.12+ installed, run the scripted demo. It uses no account, network access or model credits.

```bash
git clone https://github.com/Bagzoid/whisper-connector.git
cd whisper-connector
npm run demo
```

### 2. Find your agents

Install from the local checkout. This alpha has no npm registry release or runtime dependencies.

```bash
npm install --global .
cd ~/Projects/Website
whisper-connector discover
whisper-connector init
```

Replace the example folder with an **isolated test project**. Discovery looks for installed binaries without running them. Init creates a configuration with every profile disabled.

<details>
<summary><strong>Prefer to have your coding agent set this up?</strong></summary>

Give your local agent this prompt from the cloned repository.

> Read AGENTS.md. Discover installed agents and show me the paths you found. Ask which projects and permissions to use. Configure only the profiles I choose, run doctor and leave pairing to me.

The [setup guide for agents](AGENTS.md) covers JSON output and non-interactive checks. Keep your pairing code out of chat.

</details>

### 3. Choose a profile

Edit `~/.config/whisper-connector/config.json`. Set the device name, then enable the profiles you want. Here is a complete example for two projects on one computer.

```json
{
  "version": 2,
  "server": "https://whisper.bagzoid.com",
  "device": "Laptop",
  "agents": {
    "website": {
      "kind": "codex",
      "enabled": true,
      "cwd": "~/Projects/Website",
      "mode": "read-only",
      "session": "persistent"
    },
    "writing": {
      "kind": "claude",
      "enabled": true,
      "cwd": "~/Projects/Writing",
      "mode": "no-tools"
    }
  }
}
```

[All five agents](config.example.json) · [Configuration guide](docs/configuration.md) · [JSON Schema](config.schema.json)

### 4. Pair and start

> [!IMPORTANT]
> Live use requires a compatible server with device pairing enabled. Access to the public Whisper welcome page does not grant access to this preview.

```bash
whisper-connector doctor
whisper-connector login
whisper-connector start
```

1. On your phone, open **Devices → Pair computer**. Enter the ten-minute code at the login prompt on your computer.
2. After starting the connector, open Agents. Choose a computer, profile and agent. Review the question before sending.
3. Read the reply on your phone. Keep the computer awake and the connector running. Press **Ctrl+C** to stop.

**Automatic by default in config v2.** Enabled profiles process requests from the paired server and send replies automatically. Check the [permissions](SECURITY.md) before enabling a profile, especially native or full access. Set `"confirm": true` on any profile to review its requests in the terminal. Older v1 configs keep manual review unless you set `"confirm": false` on a profile. Restart after editing. Use `whisper-connector status` to see which profiles require review.

## Agent status

Whisper 0.8 shows connected computers and profile checks in **Devices**. **Agents** keeps the conversation. Dictation and retries put editable text in the composer. Press the send arrow to submit it. One failed turn does not stop other profiles. A profile that fails startup checks stays unavailable until you fix it and restart the connector. See [troubleshooting](docs/troubleshooting.md).

## Continue a conversation

With Whisper 0.8 and Alpha 8, tap an agent to choose a chat or start a new one. Tap a recent chat to resume that specific conversation. Switch projects without losing your place. Previously opened desktop chats are not imported. If the local session is gone, you can review an excerpt before sending it to a new session. Voice shortcuts can also send directly to a chosen destination without phone preview. Check your profile permissions before enabling them.

Config v2 defaults to `"session": "persistent"`. Set `"session": "temporary"` to ask independent questions. [Session settings and upgrades](docs/configuration.md#sessions).

## Agent profiles

| Agent | Executable | Conversation | Default permissions |
| --- | --- | --- | --- |
| [Codex](#codex) | `codex` | Resumable thread | Read-only |
| [Claude Code](#claude-code) | `claude` | Resumable · experimental | Built-in tools off |
| [Muse Code](#muse-code) | `muse` | Resumable · experimental | Local CLI policy |
| [Antigravity](#antigravity) | `agy` | Resumable · experimental | Local CLI policy |
| [OpenCode](#opencode) | `opencode` | Resumable · experimental | Local CLI policy |

Each example below is an entry for the `agents` object. Change the project path before testing. Leave `model` at `default` to use your CLI's choice, or supply a model ID available to your account.

### <img src="docs/assets/agents/codex-color.png" width="26" height="26" alt="" align="absmiddle" hspace="4">Codex

**Continue a project conversation.** Ask which tests cover a feature, then ask a follow-up in the same thread. The connector checks the returned project and permission settings before sending a question.

```json
{
  "website": {
    "kind": "codex",
    "enabled": true,
    "cwd": "~/Projects/Website",
    "mode": "read-only",
    "model": "default"
  }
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
  "writing": {
    "kind": "claude",
    "enabled": true,
    "cwd": "~/Projects/Writing",
    "mode": "no-tools"
  }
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
  "research": {
    "kind": "muse",
    "enabled": true,
    "cwd": "~/Projects/Research",
    "mode": "native"
  }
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
  "prototype": {
    "kind": "antigravity",
    "enabled": true,
    "bin": "agy",
    "cwd": "~/Projects/Prototype",
    "mode": "native"
  }
}
```

```bash
whisper-connector doctor --profile prototype
```

[Antigravity setup](docs/agents/antigravity.md) · [Headless mode](https://antigravity.google/docs/cli/headless/)

### OpenCode

**Run OpenCode non-interactively.** The connector sends the question on stdin to `opencode run --format json` and returns the text of the final step. Set `bin` to an absolute path if discovery misses your installation. The server must accept the `opencode` route kind (Whisper 0.6.6 and newer; older servers rejected these profiles with HTTP 403 at sync); upgrade it before enabling this profile.

```json
{
  "sandbox": {
    "kind": "opencode",
    "enabled": true,
    "bin": "opencode",
    "cwd": "~/Projects/Sandbox",
    "mode": "native",
    "session": "temporary"
  }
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
| Computer label, profile names, agent kinds, session modes and routing IDs | Executable paths, project folders, model settings and permissions |
| Connector version, profile mode, approval setting, available usage and sign-in indicators | Raw provider errors and account identifiers |
| Questions and final replies | Provider credentials and native session IDs |

The connector uses one outbound HTTPS long poll per computer and opens no listening port. One request can run per computer at a time. Your agent may include project context in requests to its provider. Provider charges and limits may apply. [Read the security guide](SECURITY.md) before pairing.

<details>
<summary><strong>Manage profiles, disconnect or upgrade from Alpha 2</strong></summary>

Stop the listener before editing the config. Restart to sync, or publish the new list without starting the listener.

```bash
whisper-connector status
whisper-connector sync
whisper-connector logout
```

Logout revokes the whole computer. Changing a profile's project, binary, permissions or model creates a new destination. A request never switches to another agent automatically.

Alpha 2 profiles still support `start <profile>` and `status <profile>`. Device login creates a separate pairing. Revoke old tokens separately.

</details>

## Development

```bash
npm test
npm run demo
npm pack --dry-run
```

[Server protocol](docs/protocol.md) · [Troubleshooting](docs/troubleshooting.md) · [Report an issue](https://github.com/Bagzoid/whisper-connector/issues)

Keep credentials, personal prompts and security reports out of public issues.

---

[MIT license](LICENSE) · [Agent icons](docs/assets/agents/README.md) · An independent project by [Bagzoid](https://github.com/Bagzoid)
