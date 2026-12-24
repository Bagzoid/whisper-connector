# Configure Whisper Connector for a user

Use Node.js 22.12+. From a checkout run `node bin/whisper-connector.mjs --help` or use the installed `whisper-connector`. Read [permissions](SECURITY.md) before choosing a profile.

1. Run `whisper-connector discover --json --non-interactive`. Use `whisper-connector config --help` for the supported fields and modes. Report binaries found, enabled profiles and missing agents separately. Discovery does not prove provider login. Never install a missing CLI without the user's approval.
2. If the config is absent, run `whisper-connector init --json --non-interactive` from the intended project. Use an array of profiles with explicit name, kind and enabled in v3. Preserve unrelated profiles and all existing IDs. Use list and edit NAME --name for renames. Do not copy IDs to new profiles. Edit only `~/.config/whisper-connector/config.json`. See [example](config.example.json) and [schema](config.schema.json).
3. Confirm the trusted HTTPS origin, project directory, executable and desired permissions with the user. Use default models unless requested. Keep unknown agents disabled. Never silently increase permissions or substitute another agent.
4. Omit session in new profiles. Preserve existing settings. Run `whisper-connector config validate --json` first. Run `whisper-connector doctor --json --non-interactive`. This executes enabled CLIs. Report unresolved checks and the exact names of enabled destinations. Do not claim a live account test.
5. Leave pairing, sender authorization and fingerprint verification to the user unless explicitly asked. Explain the required order of pair, secure and start. Never read or print credential files, ask for a pairing code in chat or pass a secret on the command line. Explain that enabled v3 profiles run automatically by default, including full access. Set confirm to true for requested manual review. Preserve existing v1 defaults when editing older configs.

For development run `npm test`, `node bin/whisper-connector.mjs --version` and `npm pack --dry-run`. Do not publish to npm.
