---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Read network YAML with js-yaml 5. A YAML with no document, such as an empty file, is reported as an input issue instead of failing with a TypeError. Dates such as `2024-01-01` are read as strings, and merge keys (`<<`) are still read.
