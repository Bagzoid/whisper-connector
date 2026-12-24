# Device protocol v1

Use HTTPS and POST JSON. Responses include `ok: true` on success. Never redirect bearer requests. A server may disable these routes entirely. The device token is independent of audio upload keys.

1. An authenticated user requests `POST /app/agents/pairing` with CSRF protection and `{"kind":"device"}`. Show the short-lived single-use code only to that user.
2. `/api/v1/connectors/pair` accepts `{"label":"Laptop","code":"ONE_TIME_CODE"}` and returns `{"ok":true,"kind":"device","connectionId":"ID","token":"SECRET"}`. Store a hash server-side. Subsequent calls require `Authorization: Bearer SECRET` and the connectionId in the body.
3. `/api/v1/connectors/sync` replaces the complete profile list. Send `profiles` as an array of up to 32 unique destinations, for example `["codex.website.12345678-1234-4123-a123-123456789abc"]`. Each combines the agent kind, profile name and local random UUID. Alpha 5 appends .persistent or .temporary after the UUID. Accept unsuffixed older routes. Removed routes invalidate pending work. An empty list removes all destinations.
4. The phone lists devices via `GET /app/agents` and sends a turn with an exact `connectionId` and `threadRef`. One question may be queued or running per device. Missing, stale or unknown device routes must fail.
5. `/api/v1/connectors/poll` waits up to 20 seconds for a job, returning `{"ok":true,"job":null}` when idle. A job contains id, connectionId, threadRef and text. For persistent destinations, optional boolean newDialog requests a fresh session for this turn. Never accept native session IDs from the server. Only the local profile controls whether a request needs confirmation. Jobs cannot override this policy.
6. `/api/v1/connectors/result` accepts connectionId, turnId and either status answered with text or status failed with errorCode. Reject revoked, cancelled and duplicate results. The limits below also apply to v1.
7. `/api/v1/connectors/revoke` invalidates the device and all its routes. The authenticated owner can also revoke via `/app/agents/revoke`.

## Stable profiles in Alpha 9

Use `POST /api/v1/connectors/sync-v3` on Whisper 0.9+ with chatVersion 1, profiles, a new generation UUID and inventory entries {ref, name, revision}. The UUID in the third component of ref identifies a profile on this computer. The second component is opaque and can retain an old name. Never infer identity from display text. A revision is a local random UUID rotated when execution settings change. Sync invalidates pending work for changed or absent routes. Poll must include the current generation, including after a long wait. Earlier clients can still sync until this device switches protocols. Stop the listener before syncing. Disabled profiles stay local.

## Multiple chats in Alpha 8

Send chatVersion 1 in sync and poll. The updated server rejects a downgrade on the same connection. For chat jobs the server supplies a Whisper chatId (UUID) and chatMode. Native IDs stay on the computer.

- start opens an independent session. Legacy route suffixes are opaque. Alpha 11 accepts all chat modes even on an existing .temporary route.
- resume requires the exact binding for that profile and chatId.
- adopt transfers the previous single session to the latest eligible legacy chat.
- restore starts a fresh session with a user-reviewed excerpt included in the text.

Save a persistent binding only after success. Report thread_lost for a missing resume target. The optional result title is display metadata. Whisper keeps manual titles. A voice shortcut can submit a job without a preview. The local profile's permissions and confirmation policy still apply.

## Optional Alpha 7 status

Sync and poll may include version and details. Each entry identifies a registered ref with mode, confirm and optional checked (Unix seconds), issue, auth (ok or required), used (0–100), resetAt (Unix seconds). These hints never control dispatch. The server recommends a compatible connector version without querying GitHub on the phone.

A failed turn carries one safe errorCode. Supported values include quota_exceeded, rate_limited, permission_denied, auth_required, agent_unavailable, timeout, context_full, thread_lost and agent_error. A known quota reset may be appended as an underscore followed by Unix seconds. Legacy clients still receive failed status.

## Legacy single-agent protocol


All routes use POST with JSON over HTTPS. The configured URL is an origin without a path. Redirects are rejected. Success responses contain `"ok": true`. All IDs and tokens below are placeholders.

### 1. Pair

Choose an agent explicitly when creating the pairing code. Whisper accepts a JSON body such as `{"kind":"muse"}` at the authenticated `/app/agents/pairing` endpoint with CSRF protection. Supported values are `codex`, `claude`, `muse`, `antigravity` and `opencode`. Missing kind means Codex for legacy clients. Bind the code to that choice. Verify the kind at claim before consuming the code and return it in the response. The connector refuses a mismatch. A job never selects the agent.

Example for Muse:

The server first issues a short-lived, single-use code to an authenticated user. Bind it to that user's workspace, rate-limit attempts and redeem it atomically. The connector generates a random reference for this pairing and sends it to `/app/agents/claim`.

```json
{"kind":"muse","code":"ONE_TIME_CODE","label":"Laptop","threadRef":"LOCAL_ALIAS"}
```

```json
{"ok":true,"kind":"muse","connectionId":"DEVICE","token":"DEVICE_TOKEN"}
```

The remaining requests use `Authorization: Bearer DEVICE_TOKEN`. Verify token, workspace, connection and revocation on every call. Never log the token. Never send local paths, command lines or actual Codex thread IDs to the connector.

### 2. Claim one job

At `/app/agents/jobs/next` accept `{"connectionId":"DEVICE"}`. Atomically mark one queued job as running and return it only to its own device. Return `{"ok":true,"job":null}` when idle. Idle clients wait two seconds before polling again.

```json
{"ok":true,"job":{"id":"TURN","connectionId":"DEVICE","threadRef":"LOCAL_ALIAS","text":"Which builds passed?"}}
```

The legacy alias is a routing identifier. Only legacy Codex maintains conversation history. The alias must match the pairing. Missing or null means the one thread bound to this profile. Requests are limited to 8,000 UTF-16 code units. A local operator approves each one.

### 3. Report the result

At `/app/agents/jobs/result` accept a result only for the matching running job. Return `{"ok":true}` on success. A rejected or cancelled job should not accept a later result.

```json
{"connectionId":"DEVICE","turnId":"TURN","status":"answered","text":"Both builds passed."}
```

```json
{"connectionId":"DEVICE","turnId":"TURN","status":"failed","errorCode":"declined"}
```

Other failure codes are `invalid_job`, `answer_too_large` and `agent_error`. An answer must fit 32,000 UTF-16 code units and the whole result must fit 65,536 bytes of UTF-8 JSON. Oversized responses fail without truncation. Track timeouts on the server. A lost connection after dispatch leaves execution uncertain. Require a deliberate user decision before resubmission.

## Protected mode

Alpha 12 adds a protected descriptor to sync-v3. A listener requires explicit acknowledgement and polls only with protected=1. The descriptor binds the origin, account scope, device, machine keys, locally enrolled installation keys and enabled routes. Verify its fingerprint directly against the running terminal.

Commands use compact ES256 JWS with a ten-minute lifetime. The signed payload binds a fresh ID, previous ID, sequence, chat, peer, sender and profile revision. A compact RSA-OAEP-256 / A256GCM JWE carries the prompt and a random one-use reply key. A second direct A256GCM envelope stores the same content for trusted readers. The result signs the request digest and a direct A256GCM reply envelope. Only fixed protected headers are accepted.

Local exclusive ID and sequence markers are written before invoking the CLI. Keep them for the lifetime of the pairing. An interruption may leave an unknown outcome. Check the project before repeating an action. Protected and ordinary sessions have separate local bindings.
