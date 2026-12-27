# Windows, không cần Docker và không cần quyền admin. Cách dùng:
#   powershell -ExecutionPolicy Bypass -File scripts\local.ps1 start|stop|status|logs
# Node.js, PostgreSQL 16 + pgvector (conda-forge chưa có pgvector cho 18 trên Windows), uv được tải vào .local\ (conda-forge), không cài vào Windows.
# start -SkipBuild: dùng lại bản build web lần trước.
param(
  [Parameter(Position = 0)][ValidateSet("start", "stop", "status", "logs")][string]$Command = "status",
  [switch]$SkipBuild
)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue" # thanh tiến trình làm Invoke-WebRequest rất chậm

$Root = Split-Path $PSScriptRoot -Parent
Set-Location $Root
$Local = Join-Path $Root ".local"
$Tools = Join-Path $Local "env"
$PgData = Join-Path $Local "pgdata"
$Run = Join-Path $Local "run"
$Py = Join-Path $Root "ai\.venv\Scripts\python.exe"

# Chạy lệnh ngoài, dừng script nếu lỗi.
# Không khai param(): PowerShell sẽ nhận nhầm "-E" của initdb là viết tắt tên tham số.
function Invoke-Tool {
  $exe, $rest = $args
  $rest = @($rest) # một tham số mà không bọc mảng thì splat thành từng ký tự
  & $exe @rest
  if ($LASTEXITCODE -ne 0) { throw "Lỗi ($LASTEXITCODE): $args" }
}

function New-Secret([int]$Bytes) {
  $buffer = New-Object byte[] $Bytes
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
  -join ($buffer | ForEach-Object { $_.ToString("x2") })
}

function New-EnvFile {
  $password = New-Secret 16
  $admin = New-Secret 8
  $values = @{
    DB_PASSWORD = $password; AI_TOKEN = New-Secret 32; CAMERA_SECRET = New-Secret 32
    CRON_SECRET = New-Secret 32; ADMIN_PASSWORD = $admin
  }
  $lines = Get-Content .env.example -Encoding UTF8 | ForEach-Object {
    $line = $_ -replace "<DB_PASSWORD>", $password
    if ($line -match "^([A-Z_]+)=$" -and $values.ContainsKey($Matches[1])) { $line + $values[$Matches[1]] } else { $line }
  }
  # Không BOM: Node và Docker đọc được.
  [IO.File]::WriteAllLines((Join-Path $Root ".env"), [string[]]$lines)
  Write-Host "Đã tạo .env. Đăng nhập: admin@example.com / $admin"
}

# .env vào biến môi trường của script này (tiến trình con thừa hưởng). Biến đã đặt sẵn được ưu tiên.
function Import-EnvFile {
  foreach ($line in Get-Content .env -Encoding UTF8) {
    if ($line -notmatch "^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$") { continue }
    $name = $Matches[1]
    $value = $Matches[2].Trim()
    if ($value -match "^(`"|')(.*)\1$") { $value = $Matches[2] }
    if ($value -and -not [Environment]::GetEnvironmentVariable($name)) { [Environment]::SetEnvironmentVariable($name, $value) }
  }
}

function Get-Setting([string]$Name, [string]$Default) {
  $value = [Environment]::GetEnvironmentVariable($Name)
  if ($value) { $value } else { $Default }
}

function Install-Tools {
  $env:PATH = "$Tools;$Tools\Scripts;$Tools\Library\bin;$env:PATH"
  # Đánh dấu chỉ ghi khi cài xong: bị ngắt giữa chừng thì lần sau cài lại.
  if (Test-Path "$Local\tools.ok") { return }
  New-Item -ItemType Directory -Force $Local | Out-Null
  $mamba = Join-Path $Local "micromamba.exe"
  if (-not (Test-Path $mamba)) {
    Write-Host "Tải micromamba..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest "https://github.com/mamba-org/micromamba-releases/releases/latest/download/micromamba-win-64.exe" -OutFile "$mamba.part" -UseBasicParsing
    Move-Item "$mamba.part" $mamba -Force
  }
  Write-Host "Cài Node.js, PostgreSQL, pgvector, uv vào .local\ (vài phút)..."
  Invoke-Tool $mamba create -y -r "$Local\mamba" -p $Tools --override-channels -c conda-forge "nodejs=24" "postgresql=16" pgvector uv
  New-Item -ItemType File "$Local\tools.ok" | Out-Null
}

function Start-Database {
  $port = Get-Setting DB_PORT "5500"
  $env:PGPASSWORD = $env:DB_PASSWORD
  if (-not (Test-Path "$PgData\PG_VERSION")) {
    Write-Host "Khởi tạo database..."
    $pwfile = Join-Path $Local "pwfile"
    [IO.File]::WriteAllText($pwfile, $env:DB_PASSWORD)
    try { Invoke-Tool initdb -D $PgData -U app --pwfile=$pwfile --auth=scram-sha-256 -E UTF8 --locale=C }
    finally { Remove-Item $pwfile }
  }
  & pg_ctl status -D $PgData | Out-Null
  if ($LASTEXITCODE -ne 0) {
    # Console riêng: đóng cửa sổ gọi script không kéo database tắt theo.
    $pg = Start-Process "$Tools\Library\bin\pg_ctl.exe" -WindowStyle Hidden -PassThru `
      -ArgumentList "start -w -D `"$PgData`" -l `"$Run\db.log`" -o `"-p $port -h 127.0.0.1`""
    $null = $pg.Handle # thiếu dòng này thì ExitCode luôn trống
    $pg.WaitForExit()
    if ($pg.ExitCode -ne 0) { throw "Database không khởi động được, xem $Run\db.log" }
  }
  $found = Invoke-Tool psql -h 127.0.0.1 -p $port -U app -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'app'"
  if (-not $found) { Invoke-Tool createdb -h 127.0.0.1 -p $port -U app app }
}

# Trả về pid nếu tiến trình còn đúng là của thư mục này (pid có thể đã cấp cho tiến trình khác).
function Get-ServicePid([string]$Name) {
  $file = "$Run\$Name.pid"
  if (-not (Test-Path $file)) { return }
  $id = [int](Get-Content $file)
  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $id"
  if ($process -and $process.CommandLine -like "*$Root*") { $id }
}

function Stop-App([string]$Name) {
  $id = Get-ServicePid $Name
  if ($id) { Invoke-Tool taskkill /PID $id /T /F | Out-Null }
  Remove-Item "$Run\$Name.pid" -ErrorAction SilentlyContinue
}

function Test-Url([string]$Url) {
  try { Invoke-WebRequest $Url -UseBasicParsing -TimeoutSec 2 | Out-Null; $true } catch { $false }
}

function Start-App([string]$Name, [string]$Exe, [string[]]$Arguments, [string]$Url) {
  if (Test-Url $Url) { throw "Cổng của dịch vụ $Name đang bị tiến trình khác dùng ($Url): đổi cổng trong .env" }
  $process = Start-Process $Exe -ArgumentList $Arguments -WorkingDirectory $Root -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput "$Run\$Name.out.log" -RedirectStandardError "$Run\$Name.log"
  Set-Content "$Run\$Name.pid" $process.Id
  for ($i = 0; $i -lt 90 -and -not $process.HasExited; $i++) {
    if (Test-Url $Url) { return }
    Start-Sleep -Seconds 1
  }
  Get-Content "$Run\$Name.out.log", "$Run\$Name.log" -Tail 30 -Encoding UTF8
  Stop-App $Name
  throw "Dịch vụ $Name không khởi động được"
}

function Start-All {
  if (-not (Test-Path .env)) { New-EnvFile }
  Import-EnvFile
  foreach ($name in "DB_PASSWORD", "AI_TOKEN", "CAMERA_SECRET", "ADMIN_EMAIL", "ADMIN_PASSWORD") {
    if (-not [Environment]::GetEnvironmentVariable($name)) { throw "Thiếu $name trong .env" }
  }
  $webPort = Get-Setting WEB_PORT "3100"
  $aiPort = Get-Setting AI_PORT "8010"
  $dbPort = Get-Setting DB_PORT "5500"

  New-Item -ItemType Directory -Force $Run, "$Root\ai\.models" | Out-Null
  # Dừng trước khi cài và build: Windows khoá tệp đang chạy.
  Stop-App web
  Stop-App ai
  Install-Tools
  Start-Database

  $env:DATABASE_URL = "postgresql://app:$([Uri]::EscapeDataString($env:DB_PASSWORD))@127.0.0.1:$dbPort/app"
  $env:DATABASE_URL_UNPOOLED = ""
  $env:AI_URL = "http://127.0.0.1:$aiPort"
  $env:NEXT_TELEMETRY_DISABLED = "1"

  Write-Host "Cài thư viện Python..."
  if (-not (Test-Path $Py)) { Invoke-Tool uv venv "$Root\ai\.venv" --python 3.12 }
  # onnxruntime và onnxruntime-directml chung thư mục gói: chỉ được cài một. Gỡ cả hai nếu còn bản CPU cũ.
  if (Test-Path "$Root\ai\.venv\Lib\site-packages\onnxruntime-*.dist-info") {
    Invoke-Tool uv pip uninstall -q --python $Py onnxruntime onnxruntime-directml
  }
  $base = "$Local\requirements-base.txt"
  Get-Content "$Root\ai\requirements.txt" | Where-Object { $_ -notmatch "^onnxruntime==" } | Set-Content $base
  Invoke-Tool uv pip install -q --python $Py -r $base -r "$Root\ai\requirements-windows.txt"

  $hash = (Get-FileHash package-lock.json).Hash
  if (-not (Test-Path "$Local\npm.ok") -or (Get-Content "$Local\npm.ok") -ne $hash) {
    Write-Host "Cài thư viện web..."
    Invoke-Tool npm.cmd ci
    Set-Content "$Local\npm.ok" $hash
  }
  if (-not $SkipBuild -or -not (Test-Path .next\BUILD_ID)) {
    Write-Host "Build web..."
    Invoke-Tool npm.cmd run build
  }
  Invoke-Tool node node_modules\prisma\build\index.js migrate deploy
  Invoke-Tool node node_modules\tsx\dist\cli.mjs prisma\seed.ts

  Write-Host "Khởi động dịch vụ AI và web..."
  $env:MODELS_DIR = "$Root\ai\.models"
  $env:AUTO_DOWNLOAD = Get-Setting AI_AUTO_DOWNLOAD "true"
  $env:PYTHONDONTWRITEBYTECODE = "1"
  $env:PYTHONUTF8 = "1"
  $env:OMP_NUM_THREADS = "4"
  Start-App ai $Py @("-m", "uvicorn", "app.main:app", "--app-dir", "`"$Root\ai`"", "--host", "127.0.0.1", "--port", $aiPort, "--workers", "1") "http://127.0.0.1:$aiPort/health"
  $env:NODE_ENV = "production"
  Start-App web "$Tools\node.exe" @("`"$Root\node_modules\next\dist\bin\next`"", "start", "-H", "127.0.0.1", "-p", $webPort) "http://127.0.0.1:$webPort/api/health"
  Show-Status
}

function Show-Status {
  if (Test-Path .env) { Import-EnvFile }
  foreach ($name in "web", "ai") {
    $id = Get-ServicePid $name
    Write-Host "${name}: $(if ($id) { "đang chạy (pid $id)" } else { "đã dừng" })"
  }
  $db = "đã dừng"
  if (Test-Path "$Tools\Library\bin\pg_ctl.exe") {
    & "$Tools\Library\bin\pg_ctl.exe" status -D $PgData | Out-Null
    if ($LASTEXITCODE -eq 0) { $db = "đang chạy" }
  }
  Write-Host "db: $db"
  if (Get-ServicePid web) { Write-Host "Mở: http://localhost:$(Get-Setting WEB_PORT '3100')" }
}

# Console mặc định không hiện đúng tiếng Việt.
[Console]::OutputEncoding = [Text.Encoding]::UTF8

switch ($Command) {
  "start" {
    # NODE_ENV=production làm npm ci bỏ devDependencies; giữ nguyên môi trường của cửa sổ gọi script.
    $saved = [Environment]::GetEnvironmentVariables()
    try { $env:NODE_ENV = $null; Start-All }
    finally {
      foreach ($name in @([Environment]::GetEnvironmentVariables().Keys)) {
        if (-not $saved.ContainsKey($name)) { [Environment]::SetEnvironmentVariable($name, $null) }
      }
      foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name, $saved[$name]) }
    }
  }
  "stop" {
    Stop-App web
    Stop-App ai
    if (Test-Path "$PgData\postmaster.pid") { & "$Tools\Library\bin\pg_ctl.exe" stop -D $PgData -m fast }
    Write-Host "Đã dừng, dữ liệu giữ nguyên."
  }
  "status" { Show-Status }
  "logs" { Get-Content "$Run\web.out.log", "$Run\web.log", "$Run\ai.log", "$Run\db.log" -Tail 40 -Encoding UTF8 }
}
