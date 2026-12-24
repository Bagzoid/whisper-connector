# Whisper Connector protocol

Requires Whisper 0.12.0+ with computer pairing enabled. All requests use HTTPS POST under `/api/v1/connectors/`. The client refuses redirects and checks its paired origin. The bearer token authenticates transport. Local signing keys authorize commands.

| Route | Purpose |
| --- | --- |
| `pair` | Exchange a one-time code and computer label for a device ID and bearer token. No permission to send commands yet. |
| `sync-v3` | Publish the current generation, profile inventory, chatVersion 1 and protected descriptor. Require an explicit protected=1 acknowledgement. |
| `poll` | Request one encrypted job for this generation with protected=1. A null job means no work. |
| `result` | Send a signed encrypted packet bound to the command, or mark an invalid packet rejected without echoing any content. |
| `revoke` | Revoke the paired computer. |

## Protected mode

Authorize a browser by copying its WSC1 public card directly into the local CLI. The descriptor binds the origin, account scope, device, machine keys, locally enrolled installation keys and enabled routes. Verify its fingerprint directly against the running terminal. There is no plaintext fallback.

Commands use compact ES256 JWS with a ten-minute lifetime. The signed payload binds a fresh ID, previous ID, sequence, chat, peer, sender and profile revision. A compact RSA-OAEP-256 / A256GCM JWE carries the prompt and a random one-use reply key. A second direct A256GCM envelope stores the same content for trusted readers. The result signs the request digest and a direct A256GCM reply envelope. Only fixed protected headers are accepted.

Local exclusive ID and sequence markers are written before invoking the CLI. Keep them for the lifetime of the pairing. An interruption may leave an unknown outcome. Check the project before repeating an action. Only the protected session mapped to the signed chat ID can resume. Old plaintext sessions cannot be adopted.
