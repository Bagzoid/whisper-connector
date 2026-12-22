# Profile reference

Run `whisper-connector init` from the project folder. Use the [example](../config.example.json) and [JSON Schema](../config.schema.json). The CLI also validates combinations that depend on the selected adapter.

- `server` is a canonical HTTPS origin without a trailing slash. The default is https://whisper.bagzoid.com. The server must support the [device protocol](protocol.md).
- `device` sets the display label at login. To rename, log out and pair again.
- `agents` holds up to 32 profiles. Names use 1–48 letters, digits, underscores or hyphens. The name defaults to the agent kind when `kind` is omitted, so custom names need `kind`. Set `enabled` explicitly.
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

Stop the listener before editing. Run doctor and restart to sync. If all profiles are disabled, run `sync` explicitly to withdraw them. A new route starts a new conversation. Reopen Dialogs to refresh the list.

Setup commands support `--json` and `--non-interactive`. For automated login pipe a one-time code from a trusted source on stdin. Run `start --non-interactive` without a terminal when all enabled profiles are automatic. If any enabled profile requires review, start in a terminal. Only manual requests prompt, but while a prompt waits, subsequent requests on that computer must wait too.

## Confirmation

Set `"confirm": true` per profile for manual review. Type `yes` for a normal request or `FULL ACCESS` in full-access mode. Other answers decline. Set `"confirm": false` to run automatically. This setting does not change agent permissions.

New v2 configs default to automatic. Existing v1 configs default to manual. To migrate one profile, set its flag explicitly and keep version 1. Switching the version to 2 affects every omitted flag. Changing the effective policy creates a new route and conversation. The legacy single-agent command still requires confirmation.

## Sessions

Each enabled profile owns one active session. Config v2 defaults to persistent for all agents. With v1, Codex defaults to persistent and the other agents to temporary. Set the profile's session field explicitly to override this. Updating confirmation, mode, project, executable, model or session policy changes the destination. Refresh Dialogs after sync. Upgrade the server before starting Alpha 5.

- **persistent** reuses the saved local session ID after a restart. A failed resume never retries as a fresh prompt. Check the CLI and account, or select Start a new conversation before sending the next question. Previous history can still be read but cannot be resumed through the new conversation.
- **temporary** starts a separate context on each turn. The provider or local CLI may retain records. Whisper still keeps question and reply history.
