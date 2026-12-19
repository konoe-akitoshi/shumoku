---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Read and write network YAML with js-yaml 5. Every network YAML in the repository reads as it did with js-yaml 4, merge keys (`<<`) included. Three things change: a date such as `2024-01-01` is read as the string written, not as a `Date`; a YAML with no document, such as an empty file, is reported as an input issue instead of failing with a `TypeError`; and `writeNetworkModel` no longer quotes a string that starts with `?`, which reads back as the same string.
