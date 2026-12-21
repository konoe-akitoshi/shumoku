import path from 'node:path'
import { loadServerVersions } from '#lib/data/loaders.js'
import { loadCliReference } from '#lib/data/references/cli.js'
import { loadCoreReference } from '#lib/data/references/core.js'
import { loadYamlReference } from '#lib/data/references/yaml.js'
import { loadRepositoryDocs } from '#lib/data/repository-sources.js'
import { unwrapResult } from '#lib/server/unwrap-result.js'

// What the site is built from, read once, when this module loads. `pnpm run dev` has to restart to
// read a change.

// Vite runs from `apps/docs`.
const REPOSITORY_ROOT = path.resolve('../..')

export const repositoryDocs = unwrapResult(await loadRepositoryDocs(REPOSITORY_ROOT))
export const serverVersions = unwrapResult(await loadServerVersions())
export const coreReference = unwrapResult(await loadCoreReference(REPOSITORY_ROOT))
export const cliReference = unwrapResult(await loadCliReference(REPOSITORY_ROOT))
export const yamlReference = unwrapResult(await loadYamlReference(REPOSITORY_ROOT))
