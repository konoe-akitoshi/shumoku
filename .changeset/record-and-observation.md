---
'@shumoku/core': patch
'shumoku-plugin-netbox': patch
---

A source says what it claims: `record` (what is written down to be so) or `observation` (what the devices say now, the default) — `PluginDescriptor.claims`, `SourceSnapshot.claims`. Where a record and an observation put the same cables between two devices on different ports, and leave as many lines of each, `resolveNetwork` draws one line per cable, as observed, marks it `conflicting` and keeps the record's ports (`metadata.recordedPorts`). NetBox declares itself a record.
