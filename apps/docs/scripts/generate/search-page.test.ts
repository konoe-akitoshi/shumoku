import { expect, test } from 'vitest'
import { searchPage } from './search-page'

const document = (main: string, attributes = 'data-search-scope="default"', head = '') =>
  `<html lang="ja"><head><title>Guide · Shumoku Docs</title><link rel="canonical" href="https://docs.shumoku.dev/ja/server/next/guide">${head}</head><body><nav>NAVIGATION</nav><main data-docs-body data-docs-version="next" ${attributes}>${main}</main></body></html>`

test('cuts the page at its h2 and h3 headings, keeping the text between blocks apart', () => {
  const page = searchPage(
    document(
      '<h1>Guide</h1><p>Intro<code>x</code></p><p>more</p><h2 id="setup">Setup</h2><ul><li>one</li><li>two</li></ul><h3 id="keys">Keys</h3><p>key text</p><h4>Minor</h4><p>minor text</p>',
    ),
  )
  expect(page).toEqual({
    lang: 'ja',
    scope: 'default',
    version: 'next',
    url: '/ja/server/next/guide',
    page: 'Guide',
    sections: [
      { url: '/ja/server/next/guide', title: 'Guide', text: 'Introx more' },
      { url: '/ja/server/next/guide#setup', title: 'Setup', text: 'one two' },
      {
        url: '/ja/server/next/guide#keys',
        title: 'Keys',
        text: 'key text Minor minor text',
      },
    ],
  })
})

test('leaves out page actions, hidden text, buttons and scripts', () => {
  const page = searchPage(
    document(
      '<h1>Guide</h1><div data-machine-ignore>ACTIONS</div><span aria-hidden="true">HIDDEN</span><button>BUTTON</button><script>SCRIPT</script><p>kept</p>',
    ),
  )
  expect(page?.sections.map((section) => section.text)).toEqual(['kept'])
})

test('skips a page that is not searchable, not indexed or not a document', () => {
  expect(searchPage(document('<h1>Guide</h1><p>text</p>', ''))).toBeUndefined()
  expect(
    searchPage(document('<p>text</p>', undefined, '<meta name="robots" content="noindex">')),
  ).toBeUndefined()
  expect(searchPage('<html><body>redirect</body></html>')).toBeUndefined()
})
