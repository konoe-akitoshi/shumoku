# Shumoku Server Setup Script (Windows)
# Usage: .\scripts\setup.ps1

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ServerDir = Split-Path -Parent $ScriptDir
$RootDir = Split-Path -Parent (Split-Path -Parent $ServerDir)

Write-Host "=== Shumoku Server Setup ===" -ForegroundColor Cyan
Write-Host ""

# The build needs Node.js and pnpm; the Server runs on Bun.
# `mise install` in the repository installs all three (mise.toml).
foreach ($Tool in @("node", "pnpm", "bun")) {
    if (-not (Get-Command $Tool -ErrorAction SilentlyContinue)) {
        Write-Host "Error: $Tool is not installed." -ForegroundColor Red
        Write-Host "Install the toolchain with mise (https://mise.jdx.dev): mise install"
        exit 1
    }
}

Write-Host "[1/2] Installing dependencies..." -ForegroundColor Yellow
Set-Location $RootDir
pnpm install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "[2/2] Building server (API + Web UI and their dependencies)..." -ForegroundColor Yellow
pnpm exec turbo run build --filter=@shumoku/server-api --filter=@shumoku/server-web
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "=== Setup Complete ===" -ForegroundColor Green
Write-Host ""
Write-Host "To start the server:"
Write-Host "  pnpm run dev:server    # Development mode (API + Web UI)"
Write-Host "  cd apps/server && pnpm run start    # Production mode"
Write-Host ""
Write-Host "Development: http://localhost:5173"
Write-Host "Production:  http://localhost:8080"
