/**
 * ID Generation Utilities
 */

/** 64 characters, so a byte's low six bits pick each one equally often. */
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'

/**
 * Generate a random ID. Uses `getRandomValues`, not `randomUUID`, which a page served over
 * plain http (not a secure context) does not have.
 */
export function nanoid(size = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(size))
  return Array.from(bytes, (byte) => alphabet[byte & 63]).join('')
}
