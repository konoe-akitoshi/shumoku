import assert from 'node:assert/strict'
import MiniSearch from 'minisearch'
import { describe, test } from 'vitest'
import { excerpt, indexOptions, type SearchDocument, searchIndexPath, toHit } from './search'

const documents: SearchDocument[] = [
  {
    id: 0,
    url: '/ja/server',
    page: 'Server',
    sections: [
      { url: '/ja/server', title: 'Server', text: 'トポロジー監視環境を構築します。' },
      { url: '/ja/server#alerts', title: 'アラート', text: 'トポロジーにアラートを重ねます。' },
      { url: '/ja/server#hosts', title: 'ホスト', text: 'ホストを一覧します。' },
    ],
  },
  {
    id: 1,
    url: '/ja/cli',
    page: 'CLI',
    sections: [{ url: '/ja/cli', title: 'CLI', text: 'YAMLからトポロジー図を描きます。' }],
  },
  {
    id: 2,
    url: '/en/alerts',
    page: 'Alerts',
    sections: [{ url: '/en/alerts', title: 'Alerts', text: 'What the sources report.' }],
  },
  {
    id: 3,
    url: '/en/guide',
    page: 'Guide',
    sections: [{ url: '/en/guide', title: 'Guide', text: 'A page that mentions alerts once.' }],
  },
]

// Built and serialized as the build does, then loaded as the browser does.
const built = new MiniSearch<SearchDocument>(indexOptions)
built.addAll(documents)
const index = MiniSearch.loadJSON<SearchDocument>(JSON.stringify(built), indexOptions)
const search = (term: string) => index.search(term).map(toHit)

describe('search', () => {
  test('finds a Japanese word inside unspaced text, and the word being typed', () => {
    assert.deepEqual(
      search('監視').map((hit) => hit.url),
      ['/ja/server'],
    )
    assert.deepEqual(
      search('トポロ')
        .map((hit) => hit.url)
        .sort(),
      ['/ja/cli', '/ja/server'],
    )
  })

  test('requires every word of the query', () => {
    assert.deepEqual(
      search('トポロジー ホスト').map((hit) => hit.url),
      ['/ja/server'],
    )
  })

  test('ranks a page titled with the word above a page that mentions it', () => {
    assert.deepEqual(
      search('alerts').map((hit) => hit.url),
      ['/en/alerts', '/en/guide'],
    )
  })

  test('lists the matching sections, not the top of the page, and excerpts the best one', () => {
    const [server] = search('アラート')
    assert.equal(server?.title, 'Server')
    assert.deepEqual(
      server?.sections.map((section) => section.url),
      ['/ja/server#alerts'],
    )
    assert.ok(server?.excerpt.some((part) => part.match && part.text === 'アラート'))
  })
})

describe('excerpt', () => {
  test('marks every match, case ignored', () => {
    assert.deepEqual(excerpt('A Topology and a topology.', ['topology']), [
      { text: 'A ', match: false },
      { text: 'Topology', match: true },
      { text: ' and a ', match: false },
      { text: 'topology', match: true },
      { text: '.', match: false },
    ])
  })

  test('cuts a long text around the first match', () => {
    const text = `${'a '.repeat(200)}needle${' b'.repeat(200)}`
    const parts = excerpt(text, ['needle'])
    assert.equal(parts[0]?.text, '… ')
    assert.equal(parts.at(-1)?.text, ' …')
    assert.ok(parts.some((part) => part.match && part.text === 'needle'))
  })

  test('treats a term as text, not a pattern', () => {
    assert.deepEqual(
      excerpt('a.b axb', ['a.b']).filter((part) => part.match),
      [{ text: 'a.b', match: true }],
    )
  })
})

test('a Server version searches its own index', () => {
  assert.equal(searchIndexPath('en'), '/search/en/default.json')
  assert.equal(searchIndexPath('ja', '0.0.2'), '/search/ja/server/0.0.2.json')
})
