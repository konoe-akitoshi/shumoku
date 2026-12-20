import path from 'node:path'
import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import {
  LocalizedSources,
  type RepositoryDocumentSource,
  type RepositoryPage,
} from '#lib/domain/model.js'
import type { MarkdownRenderer } from '#lib/shared/markdown/markdown.js'

const REPOSITORY_URL = 'https://github.com/konoe-akitoshi/shumoku'
const RAW_REPOSITORY_URL = 'https://raw.githubusercontent.com/konoe-akitoshi/shumoku'

export class MissingRepositorySourceError extends ErrorFactory({
  name: 'MissingRepositorySourceError',
  message: ({ pageId }) => `Repository page ${pageId} has no source`,
  fields: ErrorFactory.fields<{ pageId: string }>(),
}) {}

export function repositoryPagePath(
  page: RepositoryPage,
  lang: 'en' | 'ja',
  serverVersion?: string,
): string {
  if (page.owner === 'project') return `/${lang}/${page.route}`

  const base =
    page.owner === 'server' && serverVersion
      ? `/${lang}/server/${serverVersion}`
      : `/${lang}/${page.owner}`

  return page.route === 'overview' ? base : `${base}/${page.route}`
}

export function localizedPage(page: RepositoryPage, lang: 'en' | 'ja') {
  return pipe(
    localizedSource(page, lang),
    Result.map((source) => ({
      source,
      title: page.title[lang] ?? page.title[page.canonicalLocale] ?? page.id,
      description: page.description[lang] ?? page.description[page.canonicalLocale] ?? '',
      fallback: source.locale !== lang,
    })),
  )
}

export function prepareRepositoryMarkdown(
  page: RepositoryPage,
  pages: readonly RepositoryPage[],
  lang: 'en' | 'ja',
  sourceRef: string,
  options: { serverVersion?: string; stripTitle?: boolean } = {},
): Result.Result<string, MissingRepositorySourceError> {
  return pipe(
    localizedSource(page, lang),
    Result.map((source) => {
      const stripped = options.stripTitle ? source.body.replace(/^#\s+[^\n]+\n+/, '') : source.body

      return stripped
        .replace(
          /(\[!\[[^\]]*\]\([^)]+\)\])\(([^\s)]+)([^)]*)\)/g,
          (_match, imageLink, target, rest) => {
            const rewritten = rewriteTarget(
              target,
              source,
              pages,
              lang,
              sourceRef,
              options.serverVersion,
            )
            return `${imageLink}(${rewritten}${rest})`
          },
        )
        .replace(/(!?)\[([^\]]*)\]\(([^\s)]+)([^)]*)\)/g, (_match, marker, label, target, rest) => {
          const rewritten = rewriteTarget(
            target,
            source,
            pages,
            lang,
            sourceRef,
            options.serverVersion,
            marker === '!',
          )
          return `${marker}[${label}](${rewritten}${rest})`
        })
        .replace(/\b(href|src)="([^"]+)"/g, (_match, attribute, target) => {
          const rewritten = rewriteTarget(
            target,
            source,
            pages,
            lang,
            sourceRef,
            options.serverVersion,
            attribute === 'src',
          )
          return `${attribute}="${rewritten}"`
        })
        .replace(/\bsrcset="([^"]+)"/g, (_match, value: string) => {
          const rewritten = value
            .split(',')
            .map((candidate) => {
              const trimmed = candidate.trim()
              const [target, ...descriptors] = trimmed.split(/\s+/)
              if (!target) return trimmed
              const next = rewriteTarget(
                target,
                source,
                pages,
                lang,
                sourceRef,
                options.serverVersion,
                true,
              )
              return [next, ...descriptors].join(' ')
            })
            .join(', ')
          return `srcset="${rewritten}"`
        })
    }),
  )
}

export async function renderRepositoryPage(
  page: RepositoryPage,
  pages: readonly RepositoryPage[],
  lang: 'en' | 'ja',
  sourceRef: string,
  renderer: MarkdownRenderer,
  options: { serverVersion?: string; stripTitle?: boolean } = {},
): Result.ResultAsync<string, MissingRepositorySourceError> {
  const prepared = prepareRepositoryMarkdown(page, pages, lang, sourceRef, options)
  if (Result.isFailure(prepared)) return prepared

  return Result.succeed(await renderer.render(prepared.value))
}

function localizedSource(
  page: RepositoryPage,
  lang: 'en' | 'ja',
): Result.Result<RepositoryDocumentSource, MissingRepositorySourceError> {
  const source =
    page.sources[lang] ??
    page.sources[page.canonicalLocale] ??
    LocalizedSources.all(page.sources)[0]
  if (!source) return Result.fail(new MissingRepositorySourceError({ pageId: page.id }))

  return Result.succeed(source)
}

function registeredSources(pages: readonly RepositoryPage[]): Map<string, RepositoryPage> {
  const sources = new Map<string, RepositoryPage>()
  for (const page of pages) {
    if (page.publication === 'private') continue
    for (const source of LocalizedSources.all(page.sources)) {
      sources.set(source.file, page)
      if (path.posix.basename(source.file) === 'README.md') {
        sources.set(path.posix.dirname(source.file), page)
      }
    }
  }

  return sources
}

function splitTarget(target: string): { pathname: string; suffix: string } {
  const boundary = target.search(/[?#]/)

  return boundary === -1
    ? { pathname: target, suffix: '' }
    : { pathname: target.slice(0, boundary), suffix: target.slice(boundary) }
}

function rewriteTarget(
  target: string,
  source: RepositoryDocumentSource,
  pages: readonly RepositoryPage[],
  lang: 'en' | 'ja',
  sourceRef: string,
  serverVersion?: string,
  image = false,
): string {
  if (
    target === '' ||
    target.startsWith('#') ||
    target.startsWith('/') ||
    /^[a-z][a-z0-9+.-]*:/i.test(target)
  ) {
    return target
  }

  const { pathname, suffix } = splitTarget(target)
  const sourcePath = pipe(
    path.posix.dirname(source.file),
    (dir) => path.posix.join(dir, pathname),
    path.posix.normalize,
  )
  if (image) return `${RAW_REPOSITORY_URL}/${sourceRef}/${sourcePath}${suffix}`

  const registered = registeredSources(pages).get(sourcePath.replace(/\/$/, ''))
  if (registered) {
    const version = registered.owner === 'server' ? serverVersion : undefined
    return `${repositoryPagePath(registered, lang, version)}${suffix}`
  }

  return `${REPOSITORY_URL}/blob/${sourceRef}/${sourcePath}${suffix}`
}
