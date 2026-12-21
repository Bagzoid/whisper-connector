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

Stop the listener before editing. Run doctor and restart to sync. If all profiles are disabled, run `sync` explicitly to withdraw them. A new route starts a new conversation. Reopen Dialogs to refresh the list.

Setup commands support `--json` and `--non-interactive`. For automated login pipe a one-time code from a trusted source on stdin. The listener never accepts unattended approvals.
