<p align="center">
  <a href="https://whisper.bagzoid.com/app/welcome"><img src="docs/assets/whisper.png" width="88" height="88" alt="Whisper"></a>
</p>

<h1 align="center">Whisper Connector</h1>

<p align="center">
  <strong>Chat with your coding agents from your phone.</strong><br>
  <a href="SECURITY.md#encrypted-text-chats">🔒 End-to-end encrypted text chats</a>
</p>

<p align="center">
  <a href="#codex" title="Codex"><img src="docs/assets/agents/codex-color.png" width="40" height="40" alt="Codex"></a> &nbsp;&nbsp;
  <a href="#claude-code" title="Claude Code"><img src="docs/assets/agents/claudecode-color.png" width="40" height="40" alt="Claude Code"></a> &nbsp;&nbsp;
  <a href="#muse-code" title="Muse Code"><img src="docs/assets/agents/muse-color.png" width="40" height="40" alt="Muse Code"></a> &nbsp;&nbsp;
  <a href="#antigravity" title="Antigravity"><img src="docs/assets/agents/antigravity-color.png" width="40" height="40" alt="Antigravity"></a> &nbsp;&nbsp;
  <a href="#opencode" title="OpenCode"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/agents/opencode-dark.svg"><img src="docs/assets/agents/opencode-light.svg" width="40" height="40" alt="OpenCode"></picture></a>
</p>

<p align="center">
  <a href="https://github.com/Bagzoid/whisper-connector/actions/workflows/test.yml"><img alt="Tests" src="https://github.com/Bagzoid/whisper-connector/actions/workflows/test.yml/badge.svg"></a>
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

[Whisper](https://whisper.bagzoid.com/app/welcome) connects your phone to the coding agents you already run on your computer. Choose a project, ask a question and come back to the same conversation later. One computer can host several agents and projects.

<p align="center">
  <img src="docs/assets/encrypted-chats.svg" width="860" alt="Your phone or browser encrypts text for the selected laptop or Mac mini. Whisper relays encrypted messages and replies.">
</p>

Your browser encrypts each message for the selected computer. The connector checks the sender’s signature before asking the agent and encrypts the reply before sending it back. Whisper relays encrypted text and stores encrypted chat history. There is no plaintext chat mode.

The agent and its provider can see your request. Whisper sees routing metadata. The web app and your devices must be trusted. The protocol has not had an independent security audit. [Security and limitations](SECURITY.md#encrypted-text-chats)

## Quick start

You’ll need Git, Node.js 22.12+, a signed-in agent CLI and a Whisper account with computer pairing enabled. [Already installed?](#update)

### 1. Install

```bash
git clone https://github.com/Bagzoid/whisper-connector.git
cd whisper-connector
npm install --global .
whisper-connector --version
```

Keep the cloned folder. The global command normally links to it.

### 2. Choose a project and agent

In a separate test project, run

```bash
cd ~/Projects/Website
whisper-connector discover
whisper-connector init
whisper-connector doctor
```

Replace the example path with your project folder. Choose the agents to enable in the setup wizard. `doctor` checks the installed tools. It cannot verify your provider account or quota.

**Review permissions before connecting.** An authorized browser or app can send commands to every enabled profile. New profiles run automatically by default. Set `"confirm": true` to review requests at the computer. [Configure profiles](#configure-profiles)

### 3. Pair your computer

Open **Devices → Pair computer** in Whisper. Enter the one-time pairing code when prompted in the terminal.

```bash
whisper-connector pair
```

### 4. Authorize your phone or browser

Open **Devices → Trusted devices → Encrypted chats** in the installation you want to send from. If prompted, set up or recover access to your encrypted history first.

```bash
whisper-connector secure
```

Expand **Authorize this installation to send**. Copy your own line starting with `WSC1.` into the terminal and type `SECURE` to confirm. Keep your recovery key in your password manager. The connector never needs it.

### 5. Verify the computer and start chatting

```bash
whisper-connector start
```

Return to **Encrypted chats** in the same app or browser. If your computer hasn’t appeared, select **Refresh**. Enter the five groups of characters printed after **Compare in Whisper** in the terminal and select **Confirm and save**.

When **Computer verified** appears, select **New encrypted chat** for your project. Keep the computer awake and the connector running. You can read saved messages while the computer is offline.

## Update

Finish pending work and stop the connector with **Ctrl+C**.

```bash
whisper-connector update --check
whisper-connector update
whisper-connector --version
```

- **Already using encrypted chats?** Run `whisper-connector start`. Existing authorizations and encrypted chat sessions stay in place.
- **Paired but never authorized a sender?** Start at [step 4](#4-authorize-your-phone-or-browser). Open a new encrypted chat. Older plaintext messages and backups remain on the server under their previous retention policy.
- **Previously used a single-agent pairing?** Revoke that connection in Whisper and [pair the computer](#3-pair-your-computer). Named listeners are no longer supported.

The updater only fast-forwards a clean Git checkout on `main`. If your version lacks the updater, run `git pull --ff-only` in the clone. For a separate installation or a different Node version, run `npm install --global .` again from the updated clone. [Configuration migration](docs/configuration.md#migration-and-startup)

## Configure profiles

<details>
<summary><strong>Set up profiles with a coding agent</strong></summary>

Give your local agent this prompt from the cloned repository.

> Read AGENTS.md. Discover installed agents and show me the paths you found. Ask which projects and permissions to use. Configure only the profiles I choose, run doctor and leave pairing and authorization to me.

</details>

<details>
<summary><strong>Add a project or edit the configuration file</strong></summary>

```bash
whisper-connector add codex --name "Backend" --cwd ~/Projects/Website
whisper-connector edit "Backend" --name "Website backend"
whisper-connector list
whisper-connector config --help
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

</details>

## Agent profiles

| Agent | Executable | Conversation | Default permissions |
| --- | --- | --- | --- |
| [Codex](#codex) | `codex` | Resumable thread | Read-only |
| [Claude Code](#claude-code) | `claude` | Resumable | Built-in tools off |
| [Muse Code](#muse-code) | `muse` | Resumable | Local CLI policy |
| [Antigravity](#antigravity) | `agy` | Resumable | Local CLI policy |
| [OpenCode](#opencode) | `opencode` | Resumable | Local CLI policy |

Session continuity outside Codex depends on the installed CLI version. Test a follow-up before relying on it. Each example below is one profile in the `agents` array. Change the project path before testing. Leave `model` at `default` to use your CLI's choice, or supply a model ID available to your account.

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

**Work with the text you send.** Try writing a rough idea and asking for a concise release note. The connector disables built-in tools and starts a fresh process for every request.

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

### <picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/agents/opencode-dark.svg"><img src="docs/assets/agents/opencode-light.svg" width="26" height="26" alt="" align="absmiddle" hspace="4"></picture>OpenCode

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

## Manage access

- **Another browser or phone** — Stop the connector, repeat [authorization](#4-authorize-your-phone-or-browser) for that installation and start it again. Each installation has its own signing key.
- **Lost phone** — Revoke the installation in Whisper. On each paired computer, stop the connector, run `whisper-connector secure`, enter `revoke <installation UUID>` using a listed ID, confirm and restart. Recheck the terminal fingerprint when prompted.
- **Disconnect this computer** — Stop the connector and run `whisper-connector logout`. Uninstalling the CLI alone leaves the pairing active.

## What stays on your computer?

| Whisper can see | Kept locally by the connector |
| --- | --- |
| Computer and profile names, agent types, routing IDs and public keys | Signing and decryption keys, native session IDs and provider credentials |
| Connector version, permission mode, approval settings and available health indicators | Executable paths, project folders and model settings |
| Encrypted messages, timestamps, sizes and delivery status | Decrypted text during execution and any history kept by your agent CLI |

The connector uses outbound HTTPS and opens no listening port. One request runs at a time per computer. Agents may send project context to their providers. Account limits and charges may apply.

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
