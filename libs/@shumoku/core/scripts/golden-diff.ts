// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

import { runCli } from './golden-diff-lib.js'

process.exitCode = runCli(process.argv.slice(2))
