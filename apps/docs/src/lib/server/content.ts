import path from 'node:path'
import { Result } from '@praha/byethrow'
import { loadServerVersions } from '#lib/data/loaders.ts'
import { loadCliReference } from '#lib/data/references/cli.ts'
import { loadCoreReference } from '#lib/data/references/core.ts'
import { loadYamlReference } from '#lib/data/references/yaml.ts'
import { loadRepositoryDocs } from '#lib/data/repository-sources.ts'

// What the site is built from, read once, when this module loads. `pnpm run dev` has to restart to
// read a change.

// Vite runs from `apps/docs`.
const REPOSITORY_ROOT = path.resolve('../..')

export const repositoryDocs = Result.unwrap(await loadRepositoryDocs(REPOSITORY_ROOT))
export const serverVersions = Result.unwrap(await loadServerVersions())
export const coreReference = Result.unwrap(await loadCoreReference(REPOSITORY_ROOT))
export const cliReference = Result.unwrap(await loadCliReference(REPOSITORY_ROOT))
export const yamlReference = Result.unwrap(await loadYamlReference(REPOSITORY_ROOT))
