param(
  [switch]$Https
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'Ошибка: не найден Node.js (нужна версия 20+). Скачайте с https://nodejs.org/' -ForegroundColor Red
  exit 1
}

if (-not (Test-Path 'node_modules')) {
  Write-Host 'Устанавливаем зависимости npm install...' -ForegroundColor Cyan
  npm install
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if ($Https) {
  npm run dev:local:https
} else {
  npm run dev:local
}
