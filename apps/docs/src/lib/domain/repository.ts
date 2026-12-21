import { Result } from '@praha/byethrow'
import { ErrorFactory } from '@praha/error-factory'
import * as v from 'valibot'
import { Val } from 'valof'
import { LocaleSchema } from '#lib/domain/site.js'
import { type SchemaParseError, optionalField, parseWithContext } from '#lib/shared/valibot.js'

export class MissingRepositorySourceError extends ErrorFactory({
  name: 'MissingRepositorySourceError',
  message: ({ pageId }) => `Repository page ${pageId} has no source`,
  fields: ErrorFactory.fields<{ pageId: string }>(),
}) {}

const RepositoryDocumentOwnerSchema = v.picklist(['project', 'library', 'cli', 'server', 'editor'])
export type RepositoryDocumentOwner = Val<
  'RepositoryDocumentOwner',
  v.InferOutput<typeof RepositoryDocumentOwnerSchema>
>
export const RepositoryDocumentOwner = Val.companion<RepositoryDocumentOwner>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentOwnerSchema,
        v.transform((value) => seal(value)),
      ),
  }))
  .build()

const RepositoryDocumentKindSchema = v.picklist(['overview', 'guide', 'reference', 'policy'])
export type RepositoryDocumentKind = Val<
  'RepositoryDocumentKind',
  v.InferOutput<typeof RepositoryDocumentKindSchema>
>
export const RepositoryDocumentKind = Val.companion<RepositoryDocumentKind>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentKindSchema,
        v.transform((value) => seal(value)),
      ),
  }))
  .build()

const RepositoryDocumentAudienceSchema = v.picklist(['user', 'developer', 'maintainer'])
export type RepositoryDocumentAudience = Val<
  'RepositoryDocumentAudience',
  v.InferOutput<typeof RepositoryDocumentAudienceSchema>
>
export const RepositoryDocumentAudience = Val.companion<RepositoryDocumentAudience>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentAudienceSchema,
        v.transform((value) => seal(value)),
      ),
  }))
  .build()

const RepositoryDocumentPublicationSchema = v.picklist(['public', 'unlisted', 'private'])
export type RepositoryDocumentPublication = Val<
  'RepositoryDocumentPublication',
  v.InferOutput<typeof RepositoryDocumentPublicationSchema>
>
export const RepositoryDocumentPublication = Val.companion<RepositoryDocumentPublication>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentPublicationSchema,
        v.transform((value) => seal(value)),
      ),
  }))
  .build()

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
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryDocumentSourceSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const LocalizedTextSchema = v.object({
  en: optionalField(v.string()),
  ja: optionalField(v.string()),
})
export type LocalizedText = Val<'LocalizedText', v.InferOutput<typeof LocalizedTextSchema>>
export const LocalizedText = Val.companion<LocalizedText>()
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        LocalizedTextSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const LocalizedSourcesSchema = v.object({
  en: optionalField(RepositoryDocumentSource.schema()),
  ja: optionalField(RepositoryDocumentSource.schema()),
})
export type LocalizedSources = Val<'LocalizedSources', v.InferOutput<typeof LocalizedSourcesSchema>>
export const LocalizedSources = Val.companion<LocalizedSources>()
  .impl(() => ({
    all: (sources): readonly RepositoryDocumentSource[] =>
      [sources.en, sources.ja].filter(
        (source): source is RepositoryDocumentSource => source !== undefined,
      ),
  }))
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        LocalizedSourcesSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
  }))
  .build()

const RepositoryPageSchema = v.object({
  id: v.string(),
  owner: RepositoryDocumentOwner.schema(),
  route: v.string(),
  kind: RepositoryDocumentKind.schema(),
  audience: RepositoryDocumentAudience.schema(),
  publication: RepositoryDocumentPublication.schema(),
  searchable: v.boolean(),
  canonicalLocale: LocaleSchema,
  title: LocalizedText.schema(),
  description: LocalizedText.schema(),
  sources: LocalizedSources.schema(),
})
export type RepositoryPage = Val<'RepositoryPage', v.InferOutput<typeof RepositoryPageSchema>>
export const RepositoryPage = Val.companion<RepositoryPage>()
  .impl(() => ({
    /** The page in `lang`, or in the language it has when `lang` is missing. */
    localized: (
      page,
      lang: 'en' | 'ja',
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
        page.sources[lang] ??
        page.sources[page.canonicalLocale] ??
        LocalizedSources.all(page.sources)[0]
      if (!source) return Result.fail(new MissingRepositorySourceError({ pageId: page.id }))

      return Result.succeed({
        source,
        title: page.title[lang] ?? page.title[page.canonicalLocale] ?? page.id,
        description: page.description[lang] ?? page.description[page.canonicalLocale] ?? '',
        fallback: source.locale !== lang,
      })
    },
    path: ({ owner, route }, lang: 'en' | 'ja', serverVersion: string | undefined): string => {
      if (owner === 'project') return `/${lang}/${route}`

      const base =
        owner === 'server' && serverVersion
          ? `/${lang}/server/${serverVersion}`
          : `/${lang}/${owner}`

      return route === 'overview' ? base : `${base}/${route}`
    },
  }))
  .implAssoc(({ seal }) => ({
    schema: () =>
      v.pipe(
        RepositoryPageSchema,
        v.transform((value) => seal.nocopy(value)),
      ),
    fromRaw: (value: unknown, context: string): Result.Result<RepositoryPage, SchemaParseError> =>
      parseWithContext(RepositoryPage.schema(), value, context),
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
