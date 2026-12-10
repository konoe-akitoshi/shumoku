#!/bin/bash
# Shumoku Server Setup Script
# Usage: ./scripts/setup.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$(dirname "$SCRIPT_DIR")"
ROOT_DIR="$(dirname "$(dirname "$SERVER_DIR")")"

echo "=== Shumoku Server Setup ==="
echo ""

# The build needs Node.js and pnpm; the Server runs on Bun.
# `mise install` in the repository installs all three (mise.toml).
for tool in node pnpm bun; do
    if ! command -v "$tool" &> /dev/null; then
        echo "Error: $tool is not installed."
        echo "Install the toolchain with mise (https://mise.jdx.dev): mise install"
        exit 1
    fi
done

echo "[1/2] Installing dependencies..."
cd "$ROOT_DIR"
pnpm install

echo ""
echo "[2/2] Building server (API + Web UI and their dependencies)..."
pnpm exec turbo run build --filter=@shumoku/server-api --filter=@shumoku/server-web

echo ""
echo "=== Setup Complete ==="
echo ""
echo "To start the server:"
echo "  pnpm run dev:server    # Development mode (API + Web UI)"
echo "  cd apps/server && pnpm run start    # Production mode"
echo ""
echo "Development: http://localhost:5173"
echo "Production:  http://localhost:8080"
