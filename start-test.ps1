# Starts everything needed for manual testing, each part in its own window (close a window to stop it).
#   .\start-test.ps1                     normal rules (idle logout after 30 minutes)
#   .\start-test.ps1 -IdleSeconds 120    short idle limit: the warning appears after 1 minute
#   .\start-test.ps1 -Database new.db    use another (new) test database
param([int]$IdleSeconds = 1800, [string]$Database = 'r4-test.db')
$ErrorActionPreference = 'Stop'
$backend = Join-Path $PSScriptRoot 'backend'
$frontend = Join-Path $PSScriptRoot 'frontend'
$python = Join-Path $backend 'venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python) -or -not (Test-Path -LiteralPath (Join-Path $backend '.env'))) {
    throw 'Run backend\run.ps1 once first: it creates the virtual environment and .env.'
}
foreach ($port in 8000, 5173, 1025, 8025) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $port is already in use. Close the earlier test windows first."
    }
}

# Inherited by the windows started below; nothing is written to .env.
$env:DATABASE_URL = "sqlite:///./$Database"
$env:APP_ENV = 'development'
$env:PUBLIC_BASE_URL = 'http://localhost:5173'
$env:SMTP_HOST = '127.0.0.1'
$env:SMTP_PORT = '1025'
$env:SMTP_SECURITY = 'none'
$env:SMTP_USER = ''
$env:SMTP_PASSWORD = ''
$env:IDLE_TIMEOUT_SECONDS = "$IdleSeconds"
$env:VITE_BACKEND_URL = 'http://127.0.0.1:8000'

Push-Location $backend
try {
    & $python init_data.py --demo
    if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the test database.' }
} finally { Pop-Location }
if (-not (Test-Path -LiteralPath (Join-Path $frontend 'node_modules\vue-i18n'))) {
    Push-Location $frontend
    try { npm.cmd ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' } } finally { Pop-Location }
}

Start-Process -FilePath $python -ArgumentList 'scripts\dev_mailbox.py' -WorkingDirectory $backend
Start-Process -FilePath $python -ArgumentList '-m uvicorn main:app --host 127.0.0.1 --port 8000' -WorkingDirectory $backend
Start-Process -FilePath $python -ArgumentList 'worker.py' -WorkingDirectory $backend
Start-Process -FilePath 'npm.cmd' -ArgumentList 'run dev -- --port 5173 --strictPort' -WorkingDirectory $frontend

Write-Host ''
Write-Host 'Website:      http://localhost:5173'
Write-Host 'Test mailbox: http://127.0.0.1:8025'
Write-Host 'Demo accounts and password: see README.md'
