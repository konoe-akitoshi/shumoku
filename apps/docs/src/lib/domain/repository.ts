import { type } from 'arktype'
import { schema, Val } from 'valof'
import type { ServerVersion } from '#lib/domain/server-version.ts'
import { Lang, LocaleSchema } from '#lib/domain/site.ts'
import { optionalField, unwrap, valSchema } from '#lib/shared/schema.ts'

export const DocumentOwnerSchema = type("'project' | 'library' | 'cli' | 'server' | 'editor'")

export const DocumentKindSchema = type("'overview' | 'guide' | 'reference' | 'policy'")

export const DocumentAudienceSchema = type("'user' | 'developer' | 'maintainer'")

export const DocumentPublicationSchema = type("'public' | 'unlisted' | 'private'")

const RepositoryDocumentSourceSchema = type({
  locale: LocaleSchema,
  file: 'string',
  body: 'string',
})
export type RepositoryDocumentSource = Val<
  'RepositoryDocumentSource',
  typeof RepositoryDocumentSourceSchema.infer
>
export const RepositoryDocumentSource = Val.companion<RepositoryDocumentSource>()
  .use(schema(RepositoryDocumentSourceSchema, unwrap))
  .build()

const LocalizedTextSchema = type({
  en: optionalField(type('string')),
  ja: optionalField(type('string')),
})

export const RepositoryPageSchema = type({
  id: 'string',
  owner: DocumentOwnerSchema,
  route: 'string',
  kind: DocumentKindSchema,
  audience: DocumentAudienceSchema,
  publication: DocumentPublicationSchema,
  searchable: 'boolean',
  canonicalLocale: LocaleSchema,
  title: LocalizedTextSchema,
  description: LocalizedTextSchema,
  sources: {
    en: optionalField(valSchema(RepositoryDocumentSourceSchema, RepositoryDocumentSource)),
    ja: optionalField(valSchema(RepositoryDocumentSourceSchema, RepositoryDocumentSource)),
  },
})
export type RepositoryPage = Val<'RepositoryPage', typeof RepositoryPageSchema.infer>
export const RepositoryPage = Val.companion<RepositoryPage>()
  .use(schema(RepositoryPageSchema, unwrap))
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
    ): {
      source: RepositoryDocumentSource
      title: string
      description: string
      fallback: boolean
    } => {
      const source =
        Lang.pick(lang, page.sources) ??
        page.sources[page.canonicalLocale] ??
        RepositoryPage.allSources(page)[0]
      if (!source) throw new Error(`Repository page ${page.id} has no source`)

      return {
        source,
        title: Lang.pick(lang, page.title) ?? page.title[page.canonicalLocale] ?? page.id,
        description:
          Lang.pick(lang, page.description) ?? page.description[page.canonicalLocale] ?? '',
        fallback: source.locale !== lang,
      }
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
