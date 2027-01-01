// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { type Base, resolveTokens, type TextRole, type Tokens } from './tokens.js'

/** Width of a text in the font a role is drawn with. */
export interface TextMetrics {
  width(text: string, role: TextRole): number
}

/** What every measure needs: the sizes, and a way to measure text in them. */
export interface Kit {
  tokens: Tokens
  text: TextMetrics
}

/**
 * East Asian wide and full-width characters, and emoji, take a whole em. The range starting
 * at U+F900 must not be normalized: NFC turns U+F900 into U+8C48, which widens the range.
 */
const WIDE = /[ᄀ-ᅟ⺀-꓏ꥠ-꥿가-힣豈-﫿︰-﹯＀-｠￠-￦\u{1F300}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u

/**
 * A deterministic estimate: the same number in Node and in the browser. A canvas-based
 * measurer can stand in for it wherever the real font is known.
 */
function estimateText(tokens: Tokens): TextMetrics {
  return {
    width(text, role) {
      const { fontSize } = tokens.text[role]
      let total = 0
      for (const char of text) {
        total += fontSize * (WIDE.test(char) ? tokens.glyph.wide : tokens.glyph.ascii)
      }
      return total
    },
  }
}

/** The kit for a base, measuring text by estimate unless a measurer is given. */
export function createKit(base?: Partial<Base>, text?: TextMetrics): Kit {
  const tokens = resolveTokens(base)
  return { tokens, text: text ?? estimateText(tokens) }
}
