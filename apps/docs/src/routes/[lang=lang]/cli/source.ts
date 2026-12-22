import { resolve } from '$app/paths'
import { Result } from '@praha/byethrow'
import { pipe } from '@shumoku/utils'
import { type Dyn, Val } from 'valof'
import type { RepositoryPage } from '#lib/domain/repository.ts'
import { Lang, SiteUrl } from '#lib/domain/site.ts'
import { cliOverviewText } from '#lib/features/landing/landing.ts'
import { cliReference } from '#lib/server/content.ts'
import {
  langEntries,
  PageOutro,
  repositoryPageContent,
  requireRepositoryPage,
} from '#lib/server/docs.ts'
import { LlmsScope } from '#lib/server/llms.ts'
import { type DocsError, DocsPage } from '#lib/server/page-source.ts'

export const entries = langEntries

export function cliOverviewPage() {
  return requireRepositoryPage('cli-overview')
}

type CliOverviewPage = Val<'CliOverviewPage', { overview: RepositoryPage }, DocsPage>
const CliOverviewPage = Val.companion<CliOverviewPage>()
  .implTrait(DocsPage, () => ({
    content: ({ overview, lang, url }) => {
      const text = cliOverviewText(lang)
      const commandList = cliReference.commands
        .map(({ name, usage, summary }) => {
          const href = resolve('/[lang=lang]/cli/commands/[command=html]', { lang, command: name })

          return `- [\`${usage}\`](${SiteUrl.resolve(SiteUrl.docs(), href)}) — ${summary}`
        })
        .join('\n')

      return repositoryPageContent({
        page: overview,
        lang,
        url,
        fallbackNote: 'english',
        title: text.title,
        lead: [`${cliReference.package.name} · ${cliReference.package.version}`, text.description],
        outro: PageOutro.seal({
          blocks: [`## ${text.commandReference}`, commandList],
          text: [
            text.commandReference,
            ...cliReference.commands.flatMap(({ usage, summary }) => [usage, summary]),
          ],
        }),
      })
    },
  }))
  .build()

export function cliOverviewPages(): Result.Result<readonly Dyn<DocsPage>[], DocsError> {
  const overview = cliOverviewPage()
  if (Result.isFailure(overview)) return overview

  return Result.sequence(Lang.all(), (lang) =>
    pipe(
      DocsPage.fields({
        lang,
        path: resolve('/[lang=lang]/cli', { lang }),
        title: cliOverviewText(lang).title,
        llmsScope: LlmsScope.Cli.create({}),
      }),
      Result.map((fields) =>
        CliOverviewPage.dyn<DocsPage>(
          CliOverviewPage.seal({ ...fields, overview: overview.value }),
        ),
      ),
    ),
  )
}
