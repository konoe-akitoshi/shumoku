import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import { renderMarkdown } from './markdown'

describe('renderMarkdown', () => {
  test('renders GitHub Flavored Markdown tables', async () => {
    const html = await renderMarkdown('| a | b |\n| - | - |\n| 1 | 2 |\n')
    assert.match(html, /<table>/)
    assert.match(html, /<td>2<\/td>/)
  })

  test('gives headings the ids GitHub gives them', async () => {
    const html = await renderMarkdown('## Data sources\n\n## Data sources\n')
    assert.match(html, /<h2 id="data-sources">/)
    assert.match(html, /<h2 id="data-sources-1">/)
  })

  test('sets quotes and apostrophes typographically outside code', async () => {
    const html = await renderMarkdown(`The source's "name" and \`"value"\`\n`)
    assert.match(html, /source’s “name”/)
    assert.match(html, /<code>"value"<\/code>/)
  })

  test('keeps raw HTML', async () => {
    const html = await renderMarkdown('<picture><img src="a.png" alt="A"></picture>\n')
    assert.match(html, /<picture><img src="a.png" alt="A"><\/picture>/)
  })

  test('highlights a loaded language and keeps its name on the code element', async () => {
    const html = await renderMarkdown('```ts\nconst a = 1\n```\n')
    assert.match(html, /<pre class="shiki github-dark" style="background-color:#24292e;/)
    assert.match(html, /<code class="language-ts">/)
    assert.match(html, /<span style="color:#F97583">const<\/span>/)
  })

  test('sets a block in a language it has not loaded, or in none, as plain text', async () => {
    for (const fence of ['```caddyfile', '```']) {
      const html = await renderMarkdown(`${fence}\ngraph TD\n\`\`\`\n`)
      assert.match(html, /<pre class="shiki github-dark"[^>]*><code class="language-text">/)
      assert.match(html, /graph TD/)
    }
  })
})
