---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Two lines between the same two boxes no longer cross between them. Their ports stood in the order of their own names on each side, which could disagree from one end to the other (`Ethernet12` before `Ethernet2` above, `Ethernet1` before `eth0` below); they now stand in the order of their lines in the input at both ends.
