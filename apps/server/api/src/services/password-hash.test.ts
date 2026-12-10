import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPasswordHash } from './password-hash.js'

// Bun.password.hash('correct horse') on Bun 1.4.2, the hash an earlier Server stored.
const BUN_HASH =
  '$argon2id$v=19$m=65536,t=2,p=1$pap4kWq6Yi33cBElENnEJPZSaXkxmkXxiV0kfL49v20$Xc7UrvzemAv3mcORqT5MGk9xwy4ROjOfel4qJrXBENg'

describe('password hashes', () => {
  it('verifies a hash Bun.password stored', async () => {
    expect(await verifyPasswordHash('correct horse', BUN_HASH)).toBe(true)
    expect(await verifyPasswordHash('wrong horse', BUN_HASH)).toBe(false)
  })

  it('hashes with argon2id at the parameters Bun.password used', async () => {
    const phc = await hashPassword('correct horse')
    expect(phc).toMatch(/^\$argon2id\$v=19\$m=65536,t=2,p=1\$/)
    expect(await verifyPasswordHash('correct horse', phc)).toBe(true)
  })
})
