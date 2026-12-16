---
'@shumoku/renderer': patch
'@shumoku/cli': patch
---

Text width estimate: only East Asian wide characters and emoji count as wide. Vai, Hangul Jamo Extended-B, private-use characters and other astral characters such as mathematical letters now count as narrow; before, a corrupted range counted them wide.
