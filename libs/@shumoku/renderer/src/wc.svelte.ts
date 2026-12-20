// Copyright (C) 2026-present Akitoshi Saeki
// SPDX-License-Identifier: AGPL-3.0-only
// For commercial licensing, contact: contact@shumoku.dev

/**
 * WebComponent wrapper for ShumokuRenderer
 *
 * Per-instance $state in class fields for reactive props.
 * mount() once — prop changes propagate automatically.
 */

import type { Theme } from '@shumoku/core'
import type { ComponentProps } from 'svelte'
import { mount, unmount } from 'svelte'
import ShumokuRenderer from './components/ShumokuRenderer.svelte'
import type { Scene } from './kit/scene.js'

type RendererProps = ComponentProps<typeof ShumokuRenderer>

export class ShumokuRendererElement extends HTMLElement {
  // Per-instance reactive state (requires .svelte.ts extension)
  private _props = $state<RendererProps>({})

  private _instance: ReturnType<typeof mount> | null = null
  private _mounted = false

  constructor() {
    super()
    this.attachShadow({ mode: 'open' })
  }

  // --- Props (setter updates $state, Svelte auto-reacts, no remount) ---

  set scene(value: Scene | undefined) {
    if (value !== undefined) this._props.scene = value
    else delete this._props.scene
    if (value && !this._mounted) this._mount()
  }
  get scene(): Scene | undefined {
    return this._props.scene
  }

  set theme(value: Theme | undefined) {
    if (value !== undefined) this._props.theme = value
    else delete this._props.theme
  }
  get theme() {
    return this._props.theme
  }

  set mode(value: 'view' | 'edit') {
    this._props.mode = value
  }
  get mode() {
    return this._props.mode ?? 'view'
  }

  // --- Callbacks (prefixed to avoid HTMLElement conflicts) ---

  set onshumokuselect(fn: RendererProps['onselect']) {
    if (fn !== undefined) this._props.onselect = fn
    else delete this._props.onselect
  }
  get onshumokuselect() {
    return this._props.onselect
  }

  set onshumokucontextmenu(fn: RendererProps['oncontextmenu']) {
    if (fn !== undefined) this._props.oncontextmenu = fn
    else delete this._props.oncontextmenu
  }
  get onshumokucontextmenu() {
    return this._props.oncontextmenu
  }

  set onshumokulabeledit(fn: RendererProps['onlabeledit']) {
    if (fn !== undefined) this._props.onlabeledit = fn
    else delete this._props.onlabeledit
  }
  get onshumokulabeledit() {
    return this._props.onlabeledit
  }

  // --- SVG ---

  get svgElement(): SVGSVGElement | null {
    return this.shadowRoot?.querySelector('svg') ?? null
  }

  // --- Lifecycle ---

  connectedCallback() {
    // Migrate pre-upgrade plain properties to $state setters
    // (properties set before customElements.define shadow class setters)
    for (const prop of [
      'scene',
      'theme',
      'mode',
      'onshumokuselect',
      'onshumokucontextmenu',
      'onshumokulabeledit',
    ] as const) {
      if (Object.hasOwn(this, prop)) {
        // oxlint-disable-next-line typescript/no-explicit-any -- pre-upgrade property migration requires dynamic access
        const value = (this as any)[prop]
        // oxlint-disable-next-line typescript/no-explicit-any -- pre-upgrade property migration requires dynamic access
        delete (this as any)[prop]
        // oxlint-disable-next-line typescript/no-explicit-any -- pre-upgrade property migration requires dynamic access
        ;(this as any)[prop] = value
      }
    }
    if (this._props.scene && !this._mounted) this._mount()
  }

  disconnectedCallback() {
    if (this._instance) {
      unmount(this._instance)
      this._instance = null
      this._mounted = false
    }
  }

  private _mount() {
    if (!this.shadowRoot) return
    if (this._instance) unmount(this._instance)
    this._instance = mount(ShumokuRenderer, {
      target: this.shadowRoot,
      props: this._props,
    })
    this._mounted = true
  }
}

if (typeof window !== 'undefined') {
  if (!customElements.get('shumoku-renderer')) {
    customElements.define('shumoku-renderer', ShumokuRendererElement)
  }
}
