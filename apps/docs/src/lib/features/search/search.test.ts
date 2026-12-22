import assert from 'node:assert/strict'
import { Result } from '@praha/byethrow'
import MiniSearch from 'minisearch'
import { describe, test } from 'vitest'
import { SearchSection } from '#lib/domain/search-section.ts'
import { ServerVersion } from '#lib/domain/server-version.ts'
import { Excerpt, INDEX_OPTIONS, SearchDocument, SearchHit, SearchIndexPath } from './search'

const documents: SearchDocument[] = [
  SearchDocument.create(0, '/ja/server', 'Server', [
    SearchSection.create('/ja/server', 'Server', 'トポロジー監視環境を構築します。'),
    SearchSection.create('/ja/server#alerts', 'アラート', 'トポロジーにアラートを重ねます。'),
    SearchSection.create('/ja/server#hosts', 'ホスト', 'ホストを一覧します。'),
  ]),
  SearchDocument.create(1, '/ja/cli', 'CLI', [
    SearchSection.create('/ja/cli', 'CLI', 'YAMLからトポロジー図を描きます。'),
  ]),
  SearchDocument.create(2, '/en/alerts', 'Alerts', [
    SearchSection.create('/en/alerts', 'Alerts', 'What the sources report.'),
  ]),
  SearchDocument.create(3, '/en/guide', 'Guide', [
    SearchSection.create('/en/guide', 'Guide', 'A page that mentions alerts once.'),
  ]),
]

// Built and serialized as the build does, then loaded as the browser does.
const built = new MiniSearch<SearchDocument>(INDEX_OPTIONS)
built.addAll(documents)
const index = MiniSearch.loadJSON<SearchDocument>(JSON.stringify(built), INDEX_OPTIONS)
const search = (term: string) => index.search(term).map((result) => SearchHit.fromResult(result))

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

describe('Excerpt.around', () => {
  test('marks every match, case ignored', () => {
    assert.deepEqual(Excerpt.around('A Topology and a topology.', ['topology']), [
      { text: 'A ', match: false },
      { text: 'Topology', match: true },
      { text: ' and a ', match: false },
      { text: 'topology', match: true },
      { text: '.', match: false },
    ])
  })

  test('cuts a long text around the first match', () => {
    const text = `${'a '.repeat(200)}needle${' b'.repeat(200)}`
    const parts = Excerpt.around(text, ['needle'])
    assert.equal(parts[0]?.text, '… ')
    assert.equal(parts.at(-1)?.text, ' …')
    assert.ok(parts.some((part) => part.match && part.text === 'needle'))
  })

  test('treats a term as text, not a pattern', () => {
    assert.deepEqual(
      Excerpt.around('a.b axb', ['a.b']).filter((part) => part.match),
      [{ text: 'a.b', match: true }],
    )
  })
})

test('a Server version searches its own index', () => {
  assert.equal(SearchIndexPath.forScope('en', undefined), '/search/en/default.json')
  assert.equal(
    SearchIndexPath.forScope('ja', Result.unwrap(ServerVersion.seal('0.0.2'))),
    '/search/ja/server/0.0.2.json',
  )
})
