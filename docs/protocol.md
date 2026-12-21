# Implement a compatible server

All routes use POST with JSON over HTTPS. The configured URL is an origin without a path. Redirects are rejected. Success responses contain `"ok": true`. All IDs and tokens below are placeholders.

### 1. Pair

Choose an agent explicitly when creating the pairing code. Whisper accepts a JSON body such as `{"kind":"muse"}` at the authenticated `/app/agents/pairing` endpoint with CSRF protection. Supported values are `codex`, `claude`, `muse` and `antigravity`. Missing kind means Codex for legacy clients. Bind the code to that choice. Verify the kind at claim before consuming the code and return it in the response. The connector refuses a mismatch. A job never selects the agent.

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

The alias is a routing identifier. Only Codex maintains conversation history. The alias must match the pairing. Missing or null means the one thread bound to this profile. Requests are limited to 8,000 UTF-16 code units. A local operator approves each one.

### 3. Report the result

At `/app/agents/jobs/result` accept a result only for the matching running job. Return `{"ok":true}` on success. A rejected or cancelled job should not accept a later result.

```json
{"connectionId":"DEVICE","turnId":"TURN","status":"answered","text":"Both builds passed."}
```

```json
{"connectionId":"DEVICE","turnId":"TURN","status":"failed","errorCode":"declined"}
```

Other failure codes are `invalid_job`, `answer_too_large` and `agent_error`. An answer must fit 32,000 UTF-16 code units and the whole result must fit 65,536 bytes of UTF-8 JSON. Oversized responses fail without truncation. Track timeouts on the server. A lost connection after dispatch leaves execution uncertain. Require a deliberate user decision before resubmission.
