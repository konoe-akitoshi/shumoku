# @shumoku/editor

Visual editor for designing **physical** network topologies. Manage devices, modules, and cables as first-class *products*, lay them out on a canvas, and derive a bill of materials — then export a portable project file.

> Status: early and under active development. Some pages are still being built out.

## Deployments

The Editor is hosted at [editor.shumoku.dev](https://editor.shumoku.dev/) using
Vercel's Git integration:

- Branch pushes and pull requests create isolated Preview deployments.
- Merges to `main` create Production deployments.
- `vercel.json` builds the Editor with its workspace dependencies through `vp run`.
  The build is not cached, so it receives Vercel's environment variables.
- The running version, deployment channel, and Git commit are shown on the home
  screen.

Use a Preview deployment for beta testing. Because projects are stored in
browser IndexedDB, its separate origin also keeps test data isolated from
Production. Keep Vercel's **Automatically expose System Environment Variables**
setting enabled so the deployment channel and commit are embedded at build
time.

## Develop

```bash
pnpm install            # from the repo root
cd apps/editor
pnpm run dev            # http://localhost:5173
```

| Script | Purpose |
|--------|---------|
| `pnpm run dev` | Vite dev server |
| `pnpm run build` | Production build (SvelteKit) |
| `pnpm run preview` | Preview the production build |
| `pnpm run test` | Vitest regression tests |
| `pnpm run typecheck` | `rsvelte typecheck` |

Versioning and release tag conventions are documented in
[`docs/releasing.md`](../../docs/releasing.md).

## What it does

- **Projects** — a project list on the home page, with a built-in sample (a multi-site campus network with PoE) and file import.
- **Diagram canvas** — edit the topology with ShumokuRenderer, pan/zoom, and undo support.
- **Scene canvas** — place equipment over a floor plan and edit physical cable routes. See the [Scene guide](../docs/content/editor/scene.md) for selection, precise dragging, and zoom behavior.
- **Materials** — a product catalog of devices, modules, and cables with quantities and specs.
- **Bill of materials** — derived from the materials and the diagram.
- **PoE analysis** — power-budget calculations across the topology.

Projects persist locally in IndexedDB. Export a complete **`.neted.zip`** backup from Settings, and reopen it with **Import Project** on the home page. **Import Diagram** accepts NetworkGraph `.json` files. See [project and storage operations](../docs/content/editor/projects.md).

## Stack

SvelteKit + Svelte 5, [@xyflow/svelte](https://svelteflow.dev) for the Scene canvas; ShumokuRenderer for Diagram, Tailwind CSS, and Vite. Rendering and layout reuse the shared Shumoku engine.

## Internals

Architecture and data-model design notes live in [`docs/`](docs/) (data structures, icon flow, layout, the sheet model, and per-page design). Start there before changing the project schema — migrations live in [`src/lib/migrations/`](src/lib/migrations).

## License

AGPL-3.0-only. For commercial licensing, contact contact@shumoku.dev.
