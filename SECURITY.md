# Security and privacy

This is an experimental foreground client. Use a trusted HTTPS server and an isolated, non-sensitive test project. Run only one listener per device. Stop it before changing settings, syncing or logging out.

## Encrypted text chats

Experimental, without independent security review or forward secrecy. The browser code served by Whisper, the computer, the provider and all trusted installations are part of the trust boundary. A malicious web update can read messages or use the browser's signing key. The relay sees routing, public keys, profile names, timestamps, lengths and delivery state. It can delay or discard messages. Local CLI history may persist.

Paste only your own public card through a trusted channel. Every authorized sender can run **all enabled profiles** under their configured permissions. Recovery restores access to history. Sending requires local authorization. Remove lost installations both locally and in Whisper. Stop all listeners before making changes. Never roll back or copy a paired device's state or processed markers. If lost, revoke the pairing and start over. Old ordinary chats and backups remain accessible to the server.

## What you authorize

- Pairing and sync share a display label, profile names, agent kinds, random destination IDs and a one-time code with the selected server. The server issues a bearer token. No provider sign-in credential is requested by the connector.
- In ordinary mode the server controls incoming text. Treat it as untrusted. Every accepted prompt is sent to the selected CLI and its final answer is returned automatically. There is no separate outbound review step. With config v2 or v3, each enabled profile accepts requests automatically unless you set `"confirm": true`. This includes full access. Anyone controlling the paired server can submit prompts with those capabilities and receive the results. Only enable profiles whose data and tools you trust that server to access. Manual confirmation lets you reject a request before execution.
- Codex defaults to read-only. Workspace sandbox mode allows writes. Both restrict task network access. Full access allows commands, file writes and network access with the authority of the local account. Choose it only in an isolated environment. The connector checks the returned sandbox type and rejects interactive tool requests. Codex itself still needs its provider. The project directory is a working directory, not a guarantee of filesystem isolation. Review your local tools, plugins, credentials and Codex configuration. Use a separate OS account or isolated environment for sensitive machines.
- The connector makes outbound HTTPS requests. In ordinary mode the paired server can read, store and forward messages. The connector does not implement analytics. Terminal scrollback and Codex history may contain sensitive text.

## Experimental adapters

The agent is selected locally at setup and must match the pairing code. A server cannot supply a binary, CLI flags or working directory. Every approved question goes to a new process. Provider charges and local settings apply.

- Claude Code reads stdin. The adapter requests no built-in tools, strict MCP configuration, the dontAsk permission mode and local session persistence for device profiles. Installed hooks and managed settings may still apply.
- Muse reads a temporary owner-only prompt file. The connector removes it after the process finishes. A crash can leave a file behind. Muse returns a terminal event in its JSON log.
- Antigravity reads a single JSON message from stdin. The connector disables slash commands and reads the final result event.
- OpenCode reads the question from stdin via `opencode run --format json`. The connector does not pass `--auto`, so non-interactive runs decline permission requests instead of approving them; the final step's text is returned and any error event fails the turn.
- Muse, Antigravity and OpenCode use their local permission policies. Depending on your settings they may read or change files, execute commands or access the network. Test in an isolated account or VM. Review your permissions, workspace instructions, plugins and connected tools before enabling a profile. None of these adapters requests a permission bypass.

## Storage and removal

Device settings live in `~/.config/whisper-connector/config.json`. The separate `device/credentials.json` in the same directory holds a plaintext bearer token, destination bindings and thread IDs. Protect both files and local config backups. Keep existing agent UUIDs private to their profiles. Sharing an ID across projects can break session continuity. Anyone who can modify the config can select an executable. The client checks the paired origin before using its token. Run `logout` before changing servers. Use the phone to disconnect a lost computer. Disconnecting cannot recall information already sent or stop an active local process.

Legacy profiles live under `~/.config/whisper-connector/<profile>.json`. Files contain the server token in plaintext, the project path, the label and thread identifiers. New files request owner-only permissions on POSIX. Check OS permissions yourself, especially on shared computers. Keep this directory out of version control and shared backups.

Stop with Ctrl+C, revoke the connection on the server, then remove the matching profile file. Removing the CLI with `npm uninstall --global @bagzoid/whisper-connector` does not revoke tokens or delete profiles, server history or Codex history. If a token might have leaked, revoke it on the server and pair again.

All device profiles allow the CLI to retain context on disk. A follow-up can refer to earlier turns. The connector keeps native IDs in the private device file. Muse checks saved sessions by exporting to a private temporary directory. A crash may leave this file behind. Starting a new conversation or revoking a device does not erase existing history. Upgrading a temporary profile enables local retention. Failed jobs log only allowlisted diagnostic metadata in a separate user log directory. See [log contents and rotation](docs/troubleshooting.md#local-error-log).

## Diagnostics

Sync and poll share the version, configured permission mode, confirmation policy, and last known diagnostic code per profile. Codex may also report sign-in state, highest usage percentage across rate windows and the associated reset time. No raw stderr, account identifiers or credentials are included in these fields.

## Recovery

Transport and protocol failures can stop the foreground process. An individual agent error returns a short code and leaves the listener running. Check the server's job status before retrying. An interrupted or unacknowledged job may still be marked running. Do not blindly replay a request. If a saved thread cannot be resumed, check your local CLI or explicitly start a new conversation.

## Reporting

Use GitHub private vulnerability reporting if available. Otherwise open an issue asking for a private contact channel without including exploit details, logs, project data or credentials.
