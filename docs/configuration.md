# Profile reference

Run `whisper-connector init` from the project folder. Use the [example](../config.example.json) and [JSON Schema](../config.schema.json). The CLI also validates combinations that depend on the selected adapter.

- `server` is a canonical HTTPS origin without a trailing slash. The default is https://whisper.bagzoid.com. The server must support the [device protocol](protocol.md).
- `device` sets the display label at login. To rename, log out and pair again.
- `agents` is an ordered array of up to 32 profiles. Each entry requires `name`, `kind` and `enabled`. Names must be unique, 1–64 characters long, with no path separators or control characters. Keep the generated `id` when editing the name. For a new profile, use `add KIND` or omit its ID in the file.
- `bin` is an executable name, absolute path or ~/ path, without arguments. Lookup checks PATH, ~/.local/bin, /opt/homebrew/bin and /usr/local/bin. Use an absolute path for another installation. `cwd` is the project folder. Init uses your current directory. Omission uses your home directory, so set it explicitly for project work.
- `model` defaults to `default`, leaving the choice to the CLI. For a specific model use its provider ID. Compatibility checks cannot confirm account access.
- `reasoningEffort` is optional for Codex, Claude Code, Muse Code and OpenCode profiles. Accepted values depend on the CLI and model: Codex supports `minimal`, `low`, `medium`, `high`, `xhigh`; Claude Code supports `low`, `medium`, `high`, `xhigh`, `max`; Muse Code supports `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, `ultra`; OpenCode uses the selected model's variant. OpenCode profiles need an explicit model to set a variant. Omission uses the model default. Set it with `edit NAME --reasoning-effort high`.
- `mode` is local. Unsupported combinations fail validation. No job can change it.

| Profile guide | Default | Other modes |
| --- | --- | --- |
| [Codex](agents/codex.md) | read-only | sandbox, full-access |
| [Claude Code](agents/claude.md) | no-tools | — |
| [Muse Code](agents/muse.md) | native | — |
| [Antigravity](agents/antigravity.md) | native | — |
| [OpenCode](agents/opencode.md) | native | — |

Stop the listener before editing. Run doctor and restart to sync. If all profiles are disabled, run `sync` explicitly to withdraw them. Use `list`, `edit NAME --name "New name"`, `edit NAME --enabled false`, or `remove NAME`. Use `--yes` for unattended removal. Disabling retains local sessions. Removing and syncing drops their bindings. Recreating the same name creates an independent agent. Reopen Agents to refresh the list.

Setup commands support `--json` and `--non-interactive`. For automated login pipe a one-time code from a trusted source on stdin. Run `start --non-interactive` without a terminal when all enabled profiles are automatic. If any enabled profile requires review, start in a terminal. Only manual requests prompt, but while a prompt waits, subsequent requests on that computer must wait too.

## Confirmation

Set `"confirm": true` per profile for manual review. Type `yes` for a normal request or `FULL ACCESS` in full-access mode. Other answers decline. Set `"confirm": false` to run automatically. This setting does not change agent permissions.

New profiles default to automatic. Before pairing, starting, syncing or managing old profiles, the connector backs up the old config next to it and migrates to v3. It preserves v1 manual approval defaults. Exact local matches retain their previous UUID. Changing model, permissions, executable, directory or approval invalidates queued work. Changing directories also clears native session bindings. A display override in Whisper Devices can be cleared to show the local name again.

## Sessions

Whisper selects a chat for each message. A new chat starts a fresh session. The connector keeps the mapping from chat to native session locally and resumes only that chat. Start a new encrypted chat if the local binding has been lost. Previously opened desktop chats are not imported.

All device profiles support session continuity. The obsolete `session` setting is removed during migration. Previously temporary profiles (including implicit v1 defaults outside Codex) can now save history on disk. Check `config migrate --dry-run` for affected names before starting. Retention for existing provider data is managed by the provider CLI.

## CLI reference

Use `config --help` for field names and accepted modes. `config show --profile NAME` includes resolved defaults. `config schema` prints the bundled JSON Schema. `config validate` checks the whole file, including mode compatibility. These commands do not execute agents or access pairing credentials. Settings may contain private local paths.

## Migration and startup

Migration converts older configuration objects into an ordered v3 array. The keys become profile names. Existing IDs and settings are preserved.

Run `whisper-connector config migrate --dry-run` to preview a migration without writing files, launching agents or contacting the server. It checks local bindings for older configs. Check unmatched profiles before proceeding. Use `config migrate` to apply now or let `start` migrate automatically. A completed migration prints the backup path. Add `--json` to either migration command for a structured report.

Startup prints the installed version. After a successful device sync, the listener remembers its version locally and reports changes on subsequent starts. The first run has no previous version to compare. Pairing again resets that record. Failed jobs write [local diagnostic metadata](troubleshooting.md#local-error-log). Manual confirmation prints request text in the terminal, so keep terminal recordings private.

## Older installations

Revoke old single-agent tokens in Whisper. Pair the computer and authorize your installation using [Quick start](../README.md#quick-start). Existing encrypted pairings keep their keys.
