import path from 'node:path'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { Val } from 'valof'
import {
  type MissingRepositorySourceError,
  type RepositoryDocsModel,
  type RepositoryDocumentSource,
  RepositoryPage,
} from '#lib/domain/repository.ts'
import type { ServerDocsArtifact } from '#lib/domain/server-docs.ts'
import type { ServerVersion } from '#lib/domain/server-version.ts'
import { type Lang, RAW_REPOSITORY_URL, repositoryFileUrl } from '#lib/domain/site.ts'

/** What the relative links of repository pages resolve to: a page of the site, or a file at `ref`. */
export type RepositoryLinks = Val<
  'RepositoryLinks',
  {
    pages: RepositoryPage[]
    ref: string
    serverVersion: ServerVersion | undefined
  }
>
export const RepositoryLinks = Val.companion<RepositoryLinks>()
  .implAssoc(({ seal }) => ({
    fromRepository: ({ pages, sourceCommit }: RepositoryDocsModel): RepositoryLinks =>
      seal({ pages, ref: sourceCommit, serverVersion: undefined }),
    /** The links of a Server version's pages, which replace the repository's own Server pages. */
    fromServerArtifact: (
      repository: RepositoryDocsModel,
      { pages, release }: ServerDocsArtifact,
    ): RepositoryLinks =>
      seal({
        pages: [...repository.pages.filter(({ owner }) => owner !== 'server'), ...pages],
        ref: release.tag ?? release.sourceCommit,
        serverVersion: release.version,
      }),
  }))
  .build()

/** The page's Markdown without its title, with its relative links resolved. */
export function prepareRepositoryMarkdown(
  page: RepositoryPage,
  lang: Lang,
  links: RepositoryLinks,
): Result.Result<string, MissingRepositorySourceError> {
  return pipe(
    RepositoryPage.localized(page, lang),
    Result.map(({ source }) => {
      const rewrite = targetRewriter(source, lang, links)

      return source.body
        .replace(/^#\s+[^\n]+\n+/, '')
        .replace(
          /(\[!\[[^\]]*\]\([^)]+\)\])\(([^\s)]+)([^)]*)\)/g,
          (_match, imageLink, target, rest) => `${imageLink}(${rewrite.link(target)}${rest})`,
        )
        .replace(/(!?)\[([^\]]*)\]\(([^\s)]+)([^)]*)\)/g, (_match, marker, label, target, rest) => {
          const rewritten = marker === '!' ? rewrite.image(target) : rewrite.link(target)

          return `${marker}[${label}](${rewritten}${rest})`
        })
        .replace(/\b(href|src)="([^"]+)"/g, (_match, attribute, target) => {
          const rewritten = attribute === 'src' ? rewrite.image(target) : rewrite.link(target)

          return `${attribute}="${rewritten}"`
        })
        .replace(/\bsrcset="([^"]+)"/g, (_match, value: string) => {
          const candidates = value.split(',').map((candidate) => {
            const [target = '', ...descriptors] = candidate.trim().split(/\s+/)

            return [rewrite.image(target), ...descriptors].join(' ')
          })

          return `srcset="${candidates.join(', ')}"`
        })
    }),
  )
}

/** Rewrites the relative targets in `source`; absolute URLs, site paths and anchors stay. */
function targetRewriter(source: RepositoryDocumentSource, lang: Lang, links: RepositoryLinks) {
  const directory = path.posix.dirname(source.file)
  const registered = registeredSources(links.pages)
  const rewriteWith = (toUrl: (file: string) => string) => (target: string) => {
    if (/^(?:$|[#/]|[a-z][a-z0-9+.-]*:)/i.test(target)) return target

    const { pathname, suffix } = splitTarget(target)

    return `${toUrl(path.posix.join(directory, pathname))}${suffix}`
  }

  return {
    image: rewriteWith((file) => `${RAW_REPOSITORY_URL}/${links.ref}/${file}`),
    link: rewriteWith((file) => {
      const page = registered.get(file.replace(/\/$/, ''))

      return page
        ? RepositoryPage.path(page, lang, links.serverVersion)
        : repositoryFileUrl(links.ref, file)
    }),
  }
}

/** The published pages by source file, and by directory for a `README.md`. */
function registeredSources(pages: readonly RepositoryPage[]): ReadonlyMap<string, RepositoryPage> {
  return new Map(
    pages
      .filter((page) => !RepositoryPage.isPrivate(page))
      .flatMap((page) =>
        RepositoryPage.allSources(page).flatMap(({ file }) =>
          path.posix.basename(file) === 'README.md'
            ? [[file, page] as const, [path.posix.dirname(file), page] as const]
            : [[file, page] as const],
        ),
      ),
  )
}

function splitTarget(target: string): { pathname: string; suffix: string } {
  const boundary = target.search(/[?#]/)

  return boundary === -1
    ? { pathname: target, suffix: '' }
    : { pathname: target.slice(0, boundary), suffix: target.slice(boundary) }
}
