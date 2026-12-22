import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import { pipe } from '@shumoku/utils'
import * as v from 'valibot'
import { Val } from 'valof'
import type { ServerVersion } from '#lib/domain/server-version.ts'
import { Lang, LocaleSchema } from '#lib/domain/site.ts'
import {
  optionalField,
  parseWithContext,
  schemaFrom,
  type SealInput,
  type SchemaParseError,
} from '#lib/shared/valibot.ts'

export class MissingRepositorySourceError extends ErrorFactory({
  name: 'MissingRepositorySourceError',
  message: ({ pageId }) => `Repository page ${pageId} has no source`,
  fields: ErrorFactory.fields<{ pageId: string }>(),
}) {}

export const DocumentOwnerSchema = v.picklist(['project', 'library', 'cli', 'server', 'editor'])

export const DocumentKindSchema = v.picklist(['overview', 'guide', 'reference', 'policy'])

export const DocumentAudienceSchema = v.picklist(['user', 'developer', 'maintainer'])

export const DocumentPublicationSchema = v.picklist(['public', 'unlisted', 'private'])

const RepositoryDocumentSourceSchema = v.object({
  locale: LocaleSchema,
  file: v.string(),
  body: v.string(),
})
export type RepositoryDocumentSource = Val<
  'RepositoryDocumentSource',
  v.InferOutput<typeof RepositoryDocumentSourceSchema>
>
export const RepositoryDocumentSource = Val.companion<RepositoryDocumentSource>()
  .implSeal(
    (
      value: SealInput<typeof RepositoryDocumentSourceSchema>,
      seal,
    ): Result.Result<RepositoryDocumentSource, SchemaParseError> =>
      pipe(
        parseWithContext(RepositoryDocumentSourceSchema, value, 'RepositoryDocumentSource'),
        Result.map(seal),
      ),
  )
  .build()

const LocalizedTextSchema = v.object({
  en: optionalField(v.string()),
  ja: optionalField(v.string()),
})

const RepositoryPageSchema = v.object({
  id: v.string(),
  owner: DocumentOwnerSchema,
  route: v.string(),
  kind: DocumentKindSchema,
  audience: DocumentAudienceSchema,
  publication: DocumentPublicationSchema,
  searchable: v.boolean(),
  canonicalLocale: LocaleSchema,
  title: LocalizedTextSchema,
  description: LocalizedTextSchema,
  sources: v.object({
    en: optionalField(schemaFrom(RepositoryDocumentSource.seal)),
    ja: optionalField(schemaFrom(RepositoryDocumentSource.seal)),
  }),
})
export type RepositoryPage = Val<'RepositoryPage', v.InferOutput<typeof RepositoryPageSchema>>
export const RepositoryPage = Val.companion<RepositoryPage>()
  .implSeal(
    (
      value: SealInput<typeof RepositoryPageSchema>,
      seal,
    ): Result.Result<RepositoryPage, SchemaParseError> =>
      pipe(parseWithContext(RepositoryPageSchema, value, 'RepositoryPage'), Result.map(seal)),
  )
  .impl(() => ({
    isPrivate: ({ publication }): boolean => publication === 'private',
    /** The overview page is served at its section's root. */
    isOverview: ({ route }): boolean => route === 'overview',
    allSources: ({ sources }): readonly RepositoryDocumentSource[] =>
      [sources.en, sources.ja].filter((source) => source !== undefined),
    /** The page in `lang`, or in the language it has when `lang` is missing. */
    localized: (
      page,
      lang: Lang,
    ): Result.Result<
      {
        source: RepositoryDocumentSource
        title: string
        description: string
        fallback: boolean
      },
      MissingRepositorySourceError
    > => {
      const source =
        Lang.pick(lang, page.sources) ??
        page.sources[page.canonicalLocale] ??
        RepositoryPage.allSources(page)[0]
      if (!source) return Result.fail(new MissingRepositorySourceError({ pageId: page.id }))

      return Result.succeed({
        source,
        title: Lang.pick(lang, page.title) ?? page.title[page.canonicalLocale] ?? page.id,
        description:
          Lang.pick(lang, page.description) ?? page.description[page.canonicalLocale] ?? '',
        fallback: source.locale !== lang,
      })
    },
    /** The page's `[...document]` parameter in its owner's route. */
    routeParam: (page): string =>
      page.owner !== 'project' && RepositoryPage.isOverview(page) ? '' : page.route,
    path: (page, lang: Lang, serverVersion: ServerVersion | undefined): string => {
      const { owner, route } = page
      if (owner === 'project') return `/${lang}/${route}`

      const base =
        owner === 'server' && serverVersion
          ? `/${lang}/server/${serverVersion}`
          : `/${lang}/${owner}`

      return RepositoryPage.isOverview(page) ? base : `${base}/${route}`
    },
  }))
  .build()

export type RepositoryDocsModel = Val<
  'RepositoryDocsModel',
  {
    sourceCommit: string
    pages: RepositoryPage[]
  }
>
export const RepositoryDocsModel = Val.companion<RepositoryDocsModel>().build()
