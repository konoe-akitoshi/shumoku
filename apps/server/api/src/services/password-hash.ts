// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only

import { hash, verify } from '@node-rs/argon2'

/**
 * argon2id with the parameters Bun.password used (`m=65536,t=2,p=1`), so a new hash is as strong
 * as one an earlier Server stored. Hashes are PHC strings, which carry their own parameters.
 */
const OPTIONS = { memoryCost: 65536, timeCost: 2, parallelism: 1 }

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS)
}

export function verifyPasswordHash(password: string, phc: string): Promise<boolean> {
  return verify(phc, password)
}
