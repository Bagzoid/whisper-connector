# Whisper Connector

**Ask a question from your phone. Choose Codex, Claude Code, Muse Code or Antigravity on your computer.**

[Explore Whisper](https://whisper.bagzoid.com/app/welcome) · [Try the offline demo](#try-the-offline-demo) · [Server protocol](docs/protocol.md) · [Security](SECURITY.md)

> **Developer alpha 2** · Four local adapters · Node.js 22.12+ · MIT
>
> The offline demo works without an account. Live use requires a compatible server with agent pairing enabled, a supported local CLI and a person at the terminal to approve each request. The public website does not guarantee access to this preview.

## From a voice note to a conversation

[Whisper](https://whisper.bagzoid.com/app/welcome) helps you capture spoken ideas and turn them into notes and tasks. We're building a way to ask a follow-up question about a project without copying the conversation between devices.

Imagine choosing **Laptop · Website** on your phone, asking “Which builds passed?” and following up with “Which was faster?” The connector keeps both questions in the same local Codex thread. A second computer can have its own pairing.

This repository contains the part that runs on your computer. It receives **text** from a trusted server, asks for your approval and sends the final answer back. Voice capture, transcription and delivery to your phone belong to the client and server. They are outside this package.

## Choose your agent

| Agent | Profile setting | What to test |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/cli/) | `codex` (default) | Ask a follow-up in the same read-only thread |
| [Claude Code](https://code.claude.com/docs/en/cli-reference) | `claude` | Ask a self-contained question with built-in tools disabled |
| [Muse Code](https://dev.meta.ai/docs/muse-code/configuration) | `muse` | Ask one question via `muse exec` |
| [Antigravity CLI](https://antigravity.google/docs/cli/headless/) | `antigravity` | Ask one question via `agy` |

**Experimental adapters:** Claude Code, Muse Code and Antigravity use a fresh process for every question. We tested their message formats with fixtures. Live account tests are pending. They do not inherit Codex's read-only policy. Use a disposable environment without private files or credentials beyond the chosen agent's sign-in. [Check what each agent can access](SECURITY.md).

## Try the offline demo

With Git and Node.js installed, run:

```sh
git clone https://github.com/Bagzoid/whisper-connector.git
cd whisper-connector
npm run demo
```

```text
Offline demo • simulated server and agent
You: Which builds passed?
Agent: Both builds passed. A took 12 seconds and B took 9.
You: Which one was faster?
Agent: Build B was 3 seconds faster.
```

The demo uses scripted replies. It makes no network requests, reads no project files and consumes no model credits. There are no runtime dependencies.

## Connect a test project

Use a disposable project without secrets. Review [the trust model](SECURITY.md) first. You need the selected CLI on your PATH and a single-use pairing code from a trusted [compatible server](docs/protocol.md). A normal Whisper recording key cannot pair a computer.

From the cloned repository, install the CLI locally on your machine using npm's global command location:

```sh
npm install --global .
cd /path/to/your/test-project
whisper-connector doctor
whisper-connector setup laptop
whisper-connector start laptop
```

For another agent, create a separate profile with a matching pairing code. For example, to try Muse on the same laptop:

```sh
whisper-connector doctor muse
whisper-connector setup laptop-muse muse
whisper-connector start laptop-muse
```

For Claude Code use `setup laptop-claude claude`. For Antigravity use `setup laptop-agy antigravity`. Use the full command prefix `whisper-connector` each time. Run `whisper-connector status laptop-muse` to check the destination. Existing profiles keep using Codex. There is no automatic fallback between agents.

1. **Doctor** checks the required CLI help flags for experimental adapters. For Codex it opens an empty read-only thread through [Codex App Server](https://learn.chatgpt.com/docs/app-server). It does not send a model prompt or verify billing.
2. **Setup** asks for the server's HTTPS origin, a label and the pairing code. Check the displayed origin and project before confirming. The code is visible in the terminal during entry.
3. **Start** runs in the foreground. Send a question from the paired client, read it in the terminal and type `yes` to authorize both model use and the return of the answer. Anything else declines that request. Your provider's limits or charges may apply.
4. With Codex, ask a follow-up from the same client. Stop with **Ctrl+C**. Run `whisper-connector status laptop` to inspect the saved destination. Use a different profile for a different project.

The package is available from this repository only. It has not been published to npm. The alpha has no background installer, automatic updates, QR pairing or unattended mode.

## How it works

```text
Phone → Whisper or compatible server ← outbound HTTPS polling ← Connector
                         ↑                                        ↕ stdio
                         └──────────── final answer ─────────── Local CLI
```

Each profile maps one server connection to one local project and agent. The server sees a random reference. The connector creates a fresh Codex thread at the first approved request and resumes the saved thread on subsequent launches. It never silently picks another conversation. The computer must be awake and online.

The connector opens no listening port. The server sees prompts and answers. Your agent may send project context to its configured provider. Read-only mode still allows reading data. Review [permissions, recovery and removal](SECURITY.md).

## Development

```sh
npm test
npm pack --dry-run
```

Tests use synthetic data and simulated agent responses. A successful test run does not establish that a specific account or server is connected. To build your own integration, start with the [three HTTP endpoints](docs/protocol.md) and [offline example](src/demo.mjs).

Feedback on setup, session continuity and the protocol is welcome in [Issues](https://github.com/Bagzoid/whisper-connector/issues). Keep private prompts, credentials and security reports out of public issues.

[MIT license](LICENSE) · Independent project by Bagzoid.
