# Troubleshooting

- Missing CLI: set bin to an absolute executable path and run discover again. Check the working directory exists and the CLI works under the same OS user.
- Doctor failed: check the adapter guide, local permissions, model and installed CLI version. Doctor does not verify billing or sign-in.
- 404: check the server origin and whether the operator enabled device pairing. 403: check the code expiry or revoke the old pairing and start over.
- No destinations: enable at least one profile, start the listener and reopen Dialogs. A paired device can have zero published profiles.
- Lost connection: inspect the turn status on the phone before resending. The listener stops on errors. It never automatically repeats a model request.
- Wrong origin: restore the original server address and log out there first. If a device is lost, revoke it on the phone.
