---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

`resolveNetwork` no longer lets the project's own entity for a node name a cluster when a source's element carries that entity: a node the project still writes at a device's old address took the device's entity, and the device went without. `renameElements` (unreleased) moves out of core into the Server, its only user.
