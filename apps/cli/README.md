# @shumoku/cli

Command-line renderer for [Shumoku](https://github.com/konoe-akitoshi/shumoku). Turns a network YAML file into an **SVG**, interactive **HTML**, or **PNG** diagram.

SVG, PNG, and standalone HTML use the canonical framework-free `@shumoku/renderer/static` path, so every CLI format follows the same drawing model as the server, Editor export, Playground, and Svelte renderer. HTML adds pan/zoom and tooltips around that shared SVG; the whole network is one page.

## Install

The CLI runs on Node.js 22 or later. Run it with `npx` (no install):

```bash
npx @shumoku/cli render network.yaml -o diagram.svg
```

Beta snapshots are published under the `beta` npm dist-tag:

```bash
npx @shumoku/cli@beta render network.yaml -o diagram.svg
```

Or, from a clone of this monorepo, build and run the source:

```bash
cd apps/cli
pnpm run build
node dist/shumoku.js render network.yaml -o diagram.svg
```

## Usage

```
shumoku render [options] <input>
```

| Argument / option | Description |
|-------------------|-------------|
| `<input>` | Network YAML file. Use `-` to read from stdin. |
| `-f, --format <type>` | Output format: `svg` \| `html` \| `png` (default: auto from output extension) |
| `-o, --output <file>` | Output file (default: `output.<format>`, the extension following the format) |
| `--theme <theme>` | `light` \| `dark` (default: `light`) |
| `--scale <number>` | PNG scale factor (default: `2`) |
| `-h, --help` | Show help |
| `-v, --version` | Show version |

## Examples

```bash
# SVG (default)
shumoku render network.yaml -o diagram.svg

# Interactive HTML (pan / zoom / tooltips)
shumoku render network.yaml -f html -o diagram.html

# High-resolution PNG
shumoku render network.yaml -f png -o diagram.png --scale 3

# Dark theme
shumoku render network.yaml --theme dark -o diagram.svg

# Pipe from stdin
cat network.yaml | shumoku render - -o diagram.svg
```

See the [YAML Reference](https://docs.shumoku.dev/library/yaml) for the input format. For programmatic rendering, use the [`@shumoku/renderer`](../../libs/@shumoku/renderer) library.

## License

AGPL-3.0-only. For commercial licensing, contact contact@shumoku.dev.
