# Profile reference

Run `whisper-connector init` from the project folder. Use the [example](../config.example.json) and [JSON Schema](../config.schema.json). The CLI also validates combinations that depend on the selected adapter.

- `server` is a canonical HTTPS origin without a trailing slash. The default is https://whisper.bagzoid.com. The server must support the [device protocol](protocol.md).
- `device` sets the display label at login. To rename, log out and pair again.
- `agents` is an ordered array of up to 32 profiles. Each entry requires `name`, `kind` and `enabled`. Names must be unique, 1–64 characters long, with no path separators or control characters. Keep the generated `id` when editing the name. For a new profile, use `add KIND` or omit its ID in the file.
- `bin` is an executable name, absolute path or ~/ path, without arguments. Lookup checks PATH, ~/.local/bin, /opt/homebrew/bin and /usr/local/bin. Use an absolute path for another installation. `cwd` is the project folder. Init uses your current directory. Omission uses your home directory, so set it explicitly for project work.
- `model` defaults to `default`, leaving the choice to the CLI. For a specific model use its provider ID. Compatibility checks cannot confirm account access.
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

New profiles default to automatic. Before pairing, starting, syncing or managing old profiles, the connector backs up the old config next to it and migrates to v3. It preserves v1 manual defaults and temporary sessions. Exact local matches retain their previous UUID. Changing model, permissions, executable, directory or approval invalidates queued work. Changing directories also clears native session bindings. A display override in Whisper Devices can be cleared to show the local name again.

## Sessions

Whisper selects a chat for each message. A new chat starts a fresh session. The connector keeps the mapping from chat to native session locally and resumes only that chat. A missing binding requires an explicit restart or a reviewed excerpt. Previously opened desktop chats are not imported.

Leave the session field out of new profiles. Existing v2 profiles with `"session": "persistent"` can omit it without changing their destination. Existing `temporary` profiles still request independent turns and can disable local session logs on some CLIs. Create a separate profile to change session retention or provider. Version 1 defaults to temporary for agents other than Codex. Check the effective settings before migrating.

## CLI reference

Use `config --help` for field names and accepted modes. `config show --profile NAME` includes resolved defaults. `config schema` prints the bundled JSON Schema. `config validate` checks the whole file, including mode compatibility. These commands do not execute agents or access pairing credentials. Settings may contain private local paths.

## Migration and startup

Alpha 10 accepts older objects, including Alpha 9 config v3. Migration copies the keys to `name` and preserves IDs and settings. The file stays at version 3. Alpha 9 cannot read the resulting array. The wire protocol is unchanged.

Run `whisper-connector config migrate --dry-run` to preview a migration without writing files, launching agents or contacting the server. It checks local bindings for older configs. Check unmatched profiles before proceeding. Use `config migrate` to apply now or let `start` migrate automatically. A completed migration prints the backup path. Add `--json` to either migration command for a structured report.

Startup prints the installed version. After a successful device sync, the listener remembers its version locally and reports changes on subsequent starts. The first run has no previous version to compare. Pairing again resets that record. There is no built-in log file. Manual confirmation prints request text in the terminal, so keep terminal recordings private.

## Older installations

For an existing single-agent pairing use `start NAME` or `status NAME`. For the former default profile specify `default` explicitly. Create new pairings with `init` and `login`. Revoke older tokens separately. See [updates](../README.md#update).
