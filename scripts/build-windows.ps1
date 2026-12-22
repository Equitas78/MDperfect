# Builds the standalone Windows executable: MD-Perfect.exe
$ErrorActionPreference = "Stop"

Write-Host "Checking prerequisites (Node.js & Rust)..." -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js 20+ is required. Install from https://nodejs.org/"
}
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    throw "Rust toolchain is required. Install from https://rustup.rs/"
}

Write-Host "Installing frontend dependencies..." -ForegroundColor Cyan
if (Test-Path (Join-Path $PSScriptRoot "..\package-lock.json")) {
    npm ci --legacy-peer-deps
} else {
    npm install --legacy-peer-deps
}

Write-Host "Building web bundle and MD-Perfect.exe via Tauri v2..." -ForegroundColor Cyan
npx --yes @tauri-apps/cli@2 build

$exeSource = Join-Path $PSScriptRoot "..\src-tauri\target\release\MD-Perfect.exe"
if (-not (Test-Path $exeSource)) {
    throw "Build finished but MD-Perfect.exe was not found at $exeSource"
}

$releaseDir = Join-Path $PSScriptRoot "..\release"
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$exeDest = Join-Path $releaseDir "MD-Perfect.exe"
Copy-Item -Force $exeSource $exeDest

Write-Host ""
Write-Host "SUCCESS: Standalone Windows app built!" -ForegroundColor Green
Write-Host "  Portable EXE: $exeDest" -ForegroundColor Green
Write-Host "  Installers:   src-tauri\target\release\bundle\nsis\ and bundle\msi\" -ForegroundColor DarkGray
