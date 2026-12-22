import { expect, test } from 'vitest'
import { ServerVersion } from './server-version'

test.each(['next', '0.3.0', '0.4.0-beta.2'])('ServerVersion accepts %s', (value) => {
  expect(ServerVersion.seal(value)).toBe(value)
})

test.each(['', 'latest', 'v0.3.0', '0.3', '0.4.0-rc.1'])('ServerVersion rejects "%s"', (value) => {
  expect(() => ServerVersion.seal(value)).toThrow('must be `next` or a product version')
})

test('ServerVersion.compare orders releases semantically, each beta before its release', () => {
  const compare = (left: string, right: string) =>
    ServerVersion.compare(ServerVersion.seal(left), ServerVersion.seal(right))

  expect(compare('0.2.0-beta.2', '0.2.0-beta.10')).toBeLessThan(0)
  expect(compare('0.2.0-beta.10', '0.2.0')).toBeLessThan(0)
  expect(compare('0.2.0', '0.1.9')).toBeGreaterThan(0)
  expect(compare('0.2.0', 'next')).toBeLessThan(0)
  expect(compare('0.2.0', '0.2.0')).toBe(0)
})
