import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import { absolutizeMarkdownLinks, MarkdownRenderer } from './markdown'

const renderer = new MarkdownRenderer()

describe('MarkdownRenderer.render', () => {
  test('renders GitHub Flavored Markdown tables', async () => {
    const html = await renderer.render('| a | b |\n| - | - |\n| 1 | 2 |\n')
    assert.match(html, /<table>/)
    assert.match(html, /<td>2<\/td>/)
  })

  test('gives headings the ids GitHub gives them', async () => {
    const html = await renderer.render('## Data sources\n\n## Data sources\n')
    assert.match(html, /<h2 id="data-sources">/)
    assert.match(html, /<h2 id="data-sources-1">/)
  })

  test('sets quotes and apostrophes typographically outside code', async () => {
    const html = await renderer.render(`The source's "name" and \`"value"\`\n`)
    assert.match(html, /source’s “name”/)
    assert.match(html, /<code>"value"<\/code>/)
  })

  test('keeps raw HTML', async () => {
    const html = await renderer.render('<picture><img src="a.png" alt="A"></picture>\n')
    assert.match(html, /<picture><img src="a.png" alt="A"><\/picture>/)
  })

  test('highlights a loaded language and keeps its name on the code element', async () => {
    const html = await renderer.render('```ts\nconst a = 1\n```\n')
    assert.match(html, /<pre class="shiki github-dark" style="background-color:#24292e;/)
    assert.match(html, /<code class="language-ts">/)
    assert.match(html, /<span style="color:#F97583">const<\/span>/)
  })

  test('sets a block in a language it has not loaded, or in none, as plain text', async () => {
    for (const fence of ['```caddyfile', '```']) {
      const html = await renderer.render(`${fence}\ngraph TD\n\`\`\`\n`)
      assert.match(html, /<pre class="shiki github-dark"[^>]*><code class="language-text">/)
      assert.match(html, /graph TD/)
    }
  })
})

describe('MarkdownRenderer.searchSections', () => {
  test('cuts at h2 and h3 with the exact heading ids render emits', async () => {
    const md = [
      'Intro paragraph.',
      '',
      '## Data sources',
      '',
      'First body.',
      '',
      '### Options',
      '',
      'Nested body.',
      '',
      '## Data sources',
      '',
      'Second body.',
    ].join('\n')
    const html = await renderer.render(md)
    const sections = await renderer.searchSections(md, '/en/guide', 'Guide', {
      intro: 'Lead line.',
      outro: 'Footer cards.',
    })
    assert.deepEqual(sections, [
      { url: '/en/guide', title: 'Guide', text: 'Lead line. Intro paragraph.' },
      { url: '/en/guide#data-sources', title: 'Data sources', text: 'First body.' },
      { url: '/en/guide#options', title: 'Options', text: 'Nested body.' },
      {
        url: '/en/guide#data-sources-1',
        title: 'Data sources',
        text: 'Second body. Footer cards.',
      },
    ])
    for (const section of sections.slice(1)) {
      const id = section.url.split('#')[1]
      assert.ok(html.includes(`id="${id}"`), `HTML must include heading id ${id}`)
    }
  })

  test('skips h1, script, style, button and aria-hidden elements and separates table cells', async () => {
    const md = [
      '# Ignored title',
      '',
      '<span aria-hidden="true">HIDDEN</span><button>CLICK</button>',
      '',
      '| A | B |',
      '| - | - |',
      '| one | two |',
    ].join('\n')
    const sections = await renderer.searchSections(md, '/en/doc', 'Doc')
    assert.deepEqual(sections, [{ url: '/en/doc', title: 'Doc', text: 'A B one two' }])
  })
})

describe('absolutizeMarkdownLinks', () => {
  test('resolves root-relative links outside fenced and inline code', () => {
    const md = [
      'See [YAML](/en/library/yaml#nodes) and `inline [x](/y)` and <a href="/en/cli">CLI</a>.',
      '',
      '```md',
      '[kept](/relative/in/code)',
      '```',
      '',
      'Also [external](https://example.com) and [proto](//cdn.example.com).',
    ].join('\n')
    assert.equal(
      absolutizeMarkdownLinks(md, 'https://docs.shumoku.dev'),
      [
        'See [YAML](https://docs.shumoku.dev/en/library/yaml#nodes) and `inline [x](/y)` and <a href="https://docs.shumoku.dev/en/cli">CLI</a>.',
        '',
        '```md',
        '[kept](/relative/in/code)',
        '```',
        '',
        'Also [external](https://example.com) and [proto](//cdn.example.com).',
      ].join('\n'),
    )
  })
})
