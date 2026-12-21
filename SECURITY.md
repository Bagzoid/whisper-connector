# Security and privacy

This is an experimental foreground client. Use a trusted HTTPS server and an isolated, non-sensitive test project. Run one process per profile.

## What you authorize

- Pairing shares your display label, a random thread reference and a one-time code with the selected server. The server issues a bearer token. No provider sign-in credential is requested by the connector.
- The server controls incoming text. Treat it as untrusted. Every accepted prompt is sent to the selected CLI and its final answer is returned automatically. There is no separate outbound review step. Reject any request that could reveal sensitive files or history.
- For Codex, the connector requests a read-only sandbox with network access disabled for the task, checks the returned thread settings and declines interactive server requests. Codex itself still needs its provider. The project directory is a working directory, not a guarantee of filesystem isolation. Review your local tools, plugins, credentials and Codex configuration. Use a separate OS account or isolated environment for sensitive machines.
- The connector makes outbound HTTPS requests. It does not provide end-to-end encryption between devices. The paired server can read, store and forward messages. The connector does not implement analytics. Terminal scrollback and Codex history may contain sensitive text.

## Experimental single-question adapters

The agent is selected locally at setup and must match the pairing code. A server cannot supply a binary, CLI flags or working directory. Every approved question goes to a new process. Provider charges and local settings apply.

- Claude Code reads stdin. The adapter requests no built-in tools, strict MCP configuration, no session persistence and the dontAsk permission mode. Installed hooks and managed settings may still apply.
- Muse reads a temporary owner-only prompt file. The connector removes it after the process finishes. A crash can leave a file behind. Muse returns a terminal event in its JSON log.
- Antigravity reads a single JSON message from stdin. The connector disables slash commands and reads the final result event.
- Muse and Antigravity use their local permission policies. Depending on your settings they may read or change files, execute commands or access the network. Test in an isolated account or VM. Review your permissions, workspace instructions, plugins and connected tools before approving prompts. The connector never enables automatic permission bypasses.

## Storage and removal

Profiles live under `~/.config/whisper-connector/<profile>.json`. Files contain the server token in plaintext, the project path, the label and thread identifiers. New files request owner-only permissions on POSIX. Check OS permissions yourself, especially on shared computers. Keep this directory out of version control and shared backups.

Stop with Ctrl+C, revoke the connection on the server, then remove the matching profile file. Removing the CLI with `npm uninstall --global @bagzoid/whisper-connector` does not revoke tokens or delete profiles, server history or Codex history. If a token might have leaked, revoke it on the server and pair again.

## Recovery

A network error, lost thread or failed agent stops the foreground process. Check the server's job status before retrying. An interrupted or unacknowledged job may still be marked running. Do not blindly replay a request. If a saved thread cannot be resumed, revoke the old pairing and set up a fresh profile.

## Reporting

Use GitHub private vulnerability reporting if available. Otherwise open an issue asking for a private contact channel without including exploit details, logs, project data or credentials.
