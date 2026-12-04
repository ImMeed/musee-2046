$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location "$root\web"
try { npm run build; if ($LASTEXITCODE) { throw 'web build failed' } } finally { Pop-Location }
Push-Location "$root\server"
try { npx wrangler deploy; if ($LASTEXITCODE) { throw 'deploy failed' } } finally { Pop-Location }
