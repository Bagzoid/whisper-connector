# Troubleshooting

## Local error log

Run `whisper-connector config log-path` on the computer running the listener. It prints the path even before the first failed turn creates the file.

- macOS — `~/Library/Logs/Whisper Connector/connector.err.log`
- Linux — `$XDG_STATE_HOME/whisper-connector/connector.err.log` (defaults to `~/.local/state/whisper-connector/connector.err.log`)
- Windows — `%LOCALAPPDATA%\Whisper Connector\Logs\connector.err.log`

Match a turn ID from Whisper's technical details to its timestamp, connector version, adapter, chat mode, failure stage and code. No prompts, replies, paths, native session IDs, tokens or CLI output are logged. The current file rotates at 256 KiB with one previous copy (`.1`). Log failures do not block replies.

- `validation` indicates a rejected job. Check that the selected profile is still active.
- `binding` indicates a missing local chat link. In Whisper, start a new encrypted chat.
- `export` means the Muse session check failed. Check permissions, sign-in and CLI compatibility before restoring.
- `execution` and `result` cover agent calls and reply validation respectively.

## Common issues

- If startup asks for authorization, follow [Authorize your phone or browser](../README.md#4-authorize-your-phone-or-browser). A pairing code alone cannot authorize a command.

- Grey dot in Whisper means the computer or connector is offline. Check that the listener is running. A red dot on a connected computer means the agent is unavailable. Check `list`, `discover` and `doctor`, then restart the connector. Keep the existing ID if you rename an agent.
- A 404 on sync-v3 requires Whisper 0.12.0 or later. Upgrade the server first. If another listener took over, stop both and start one instance.
- Missing CLI: set bin to an absolute executable path and run discover again. Check the working directory exists and the CLI works under the same OS user.
- Doctor failed: check the adapter guide, local permissions, model and installed CLI version. Doctor does not verify billing or sign-in.
- 404: check the server origin and whether the operator enabled device pairing. 403: check the code expiry or revoke the old pairing and start over.
- No destinations: enable at least one profile, start the listener and reopen Encrypted chats. A paired device can have zero published profiles.
- Lost connection: inspect the turn status on the phone before resending. Transport failures can stop the listener. Agent failures are isolated. It never automatically repeats a model request.
- Wrong origin: restore the original server address and log out there first. If a device is lost, revoke it on the phone.
