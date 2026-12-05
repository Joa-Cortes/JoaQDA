param(
    [int]$Port = 0,
    [string]$Database = '',
    [switch]$Preview,
    [switch]$Tab
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot

$py = Join-Path $repo '.venv\Scripts\python.exe'
if (-not (Test-Path $py)) { $py = 'python' }

$candidates = @(
    "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe",
    "${env:ProgramFiles(x86)}\BraveSoftware\Brave-Browser\Application\brave.exe",
    "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\Application\brave.exe"
)
$brave = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $brave) {
    $reg = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\brave.exe' -ErrorAction SilentlyContinue
    if ($reg) { $brave = $reg.'(default)' }
}
if (-not $brave) { throw 'No encuentro Brave. Instálalo o edita $candidates en desktop\run-brave.ps1.' }

if ($Port -eq 0) {
    $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    $l.Start(); $Port = $l.LocalEndpoint.Port; $l.Stop()
}

$out = Join-Path $env:TEMP "joaqda-server-$PID.out.log"
$err = Join-Path $env:TEMP "joaqda-server-$PID.err.log"
$srvArgs = @('-u', '-m', 'joaqda.main', '--no-browser', '--bind', '127.0.0.1', '--port', "$Port")
if ($Database) { $srvArgs += @('--database', ('"' + $Database + '"')) }
$env:PYTHONIOENCODING = 'utf-8'
# El paquete vive en src\joaqda: así funciona sin instalarlo con pip/poetry
$env:PYTHONPATH = Join-Path $repo 'src'
Write-Host "Arrancando el servidor de JoaQDA en el puerto $Port ..."
$proc = Start-Process -FilePath $py -ArgumentList $srvArgs -WorkingDirectory $repo -WindowStyle Hidden `
        -RedirectStandardOutput $out -RedirectStandardError $err -PassThru

try {
    $url = $null
    for ($i = 0; $i -lt 300 -and -not $url; $i++) {
        Start-Sleep -Milliseconds 200
        if ($proc.HasExited) {
            Write-Host "El servidor se cerró. Últimas líneas del registro:" -ForegroundColor Red
            if (Test-Path $err) { Get-Content $err -Tail 25 }
            throw "El servidor de JoaQDA no arrancó (código $($proc.ExitCode))."
        }
        if (Test-Path $out) {
            $txt = Get-Content $out -Raw -ErrorAction SilentlyContinue
            if ($txt) {
                $m = [regex]::Match($txt, 'http://(?:localhost|127\.0\.0\.1):\d+/\S*')
                if ($m.Success) { $url = $m.Value }
            }
        }
    }
    if (-not $url) { throw 'El servidor no mostró su dirección en 60 s.' }

    $url = $url -replace '^http://localhost', 'http://127.0.0.1'
    if ($Preview) { $url += $(if ($url.Contains('?')) { '&' } else { '?' }) + 'jqshell=preview' }

    Write-Host "Abriendo $url en Brave"
    if ($Tab) { Start-Process $brave -ArgumentList $url } else { Start-Process $brave -ArgumentList "--app=$url" }

    Write-Host ''
    Write-Host 'JoaQDA está en marcha. Deja esta ventana abierta mientras pruebas.' -ForegroundColor Green
    Read-Host 'Pulsa Enter aquí para cerrar el servidor'
}
finally {
    if ($proc -and -not $proc.HasExited) { & taskkill /PID $proc.Id /T /F | Out-Null }
    Remove-Item $out, $err -ErrorAction SilentlyContinue
}
