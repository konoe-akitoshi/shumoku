import type { Attachment } from 'svelte/attachments'
import { on } from 'svelte/events'

/**
 * Closes a `<details>` menu when the visitor presses outside it, follows one of its links or
 * presses Escape. Escape returns focus to the summary when focus was inside the menu.
 */
export const dismissible: Attachment<HTMLDetailsElement> = (details) => {
  const close = () => {
    details.open = false
  }
  const removers = [
    on(document, 'pointerdown', (event) => {
      if (details.open && event.target instanceof Node && !details.contains(event.target)) close()
    }),
    on(details, 'click', (event) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) close()
    }),
    on(document, 'keydown', (event) => {
      if (!details.open || event.key !== 'Escape') return
      const focused = details.matches(':focus-within')
      close()
      if (focused) details.querySelector('summary')?.focus()
    }),
  ]
  return () => {
    for (const remove of removers) remove()
  }
}
