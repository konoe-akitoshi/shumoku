import { Result } from '@praha/byethrow'
import { expect, test } from 'vitest'
import { ServerVersion } from './server-version'

test.each(['next', '0.3.0', '0.4.0-beta.2'])('ServerVersion accepts %s', (value) => {
  expect(Result.unwrap(ServerVersion.seal(value))).toBe(value)
})

test.each(['', 'latest', 'v0.3.0', '0.3', '0.4.0-rc.1'])('ServerVersion rejects "%s"', (value) => {
  expect(Result.isFailure(ServerVersion.seal(value))).toBe(true)
})
