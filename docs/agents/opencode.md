# OpenCode

The executable is `opencode`. Set bin to its absolute path if needed. Native mode inherits local policies: the connector does not pass `--auto`, so non-interactive runs decline permission requests instead of approving them. Review terminal, network and filesystem permissions first, and test in an isolated project.

Doctor runs `opencode run --help` and checks the format, session, model and continue flags. The adapter sends the question on stdin to `opencode run --format json` and returns the text events of the last step; any error event fails the turn. Session IDs look like `ses_…`.

Whisper chats continue the exact session via `--session <id>`. Note that OpenCode creates the session if it does not exist, so a deleted session silently starts fresh instead of failing as a lost thread. Check that context survived before relying on an earlier answer.

The server must accept the `opencode` route kind in its connector sync validation; older servers reject the profile with HTTP 403.
