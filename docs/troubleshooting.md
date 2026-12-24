# Troubleshooting

- Grey dot in Whisper means the computer or connector is offline. Check that the listener is running. A red dot on a connected computer means the agent is unavailable. Check `list`, `discover` and `doctor`, then restart the connector. Keep the existing ID if you rename an agent.
- A 404 on sync-v3 requires Whisper 0.9 or later. Upgrade the server first. If another listener took over, stop both and start one instance.
- Missing CLI: set bin to an absolute executable path and run discover again. Check the working directory exists and the CLI works under the same OS user.
- Doctor failed: check the adapter guide, local permissions, model and installed CLI version. Doctor does not verify billing or sign-in.
- 404: check the server origin and whether the operator enabled device pairing. 403: check the code expiry or revoke the old pairing and start over.
- No destinations: enable at least one profile, start the listener and reopen Agents. A paired device can have zero published profiles.
- Lost connection: inspect the turn status on the phone before resending. Transport failures can stop the listener. Agent failures are isolated. It never automatically repeats a model request.
- Wrong origin: restore the original server address and log out there first. If a device is lost, revoke it on the phone.
