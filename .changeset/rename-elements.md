---
'@shumoku/core': patch
---

`renameElements(model, observation, ids)` renames a model's nodes and links everywhere they are named (node ids, hosts, redundancy sets, segment addresses, link ids and ends, the drawing's keys and order, the record's keys), never taking an id another element has. The Server names a merged network by its registry entities with it before drawing.
