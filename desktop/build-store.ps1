<#
.SYNOPSIS
  Genera el .msixupload de JoaQDA para Partner Center, con comprobaciones previas.
.EXAMPLE
  .\desktop\build-store.ps1 -IdentityName "12345Autor.JoaQDA" -Publisher "CN=XXXXXXXX-XXXX-..." -PublisherDisplayName "Tu nombre"
#>
param(
    [Parameter(Mandatory = $true)] [string]$IdentityName,
    [Parameter(Mandatory = $true)] [string]$Publisher,
    [Parameter(Mandatory = $true)] [string]$PublisherDisplayName,
    [string]$Version = '1.0.0.0',
    [switch]$SkipServer,
    [switch]$SkipSmokeTest,
    [switch]$SkipAntivirus
)
$ErrorActionPreference = 'Stop'
$desktop = $PSScriptRoot
$repo    = Split-Path -Parent $desktop
$shell   = Join-Path $desktop 'JoaQDA.Shell'
$server  = Join-Path $shell 'server'
$csproj  = Join-Path $shell 'JoaQDA.Shell.csproj'
$outDir  = Join-Path $repo 'dist-store'

# ---------- 0. Validación de los datos de identidad ----------
if ($Version -notmatch '^\d+\.\d+\.\d+\.0$') { throw "Version '$Version' no sirve: la Store exige cuatro números con el último en 0 (p. ej. 1.0.1.0)." }
if ($Publisher -notmatch '^CN=') { throw "Publisher debe empezar por 'CN=' (cópialo tal cual de Partner Center)." }
if ("$IdentityName|$Publisher|$PublisherDisplayName" -match 'REEMPLAZAR|[<>]') { throw 'Los valores de identidad son de ejemplo. Cópialos de Partner Center > Gestión de productos > Identidad del producto.' }
if ($IdentityName -notmatch '^[A-Za-z0-9][A-Za-z0-9.\-]{2,49}$') { throw "IdentityName '$IdentityName' no es válido (3-50 caracteres: letras, números, punto o guion)." }

function Get-FreePort {
    $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    $l.Start(); $p = $l.LocalEndpoint.Port; $l.Stop(); return $p
}

function Test-ServerSmoke([string]$exe) {
    $port = Get-FreePort
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('joaqda-smoke-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force $tmp | Out-Null
    $out = Join-Path $tmp 'out.log'
    $err = Join-Path $tmp 'err.log'
    $db  = Join-Path $tmp 'smoke.sqlite3'
    $srvArgs = @('--no-browser', '--bind', '127.0.0.1', '--port', "$port", '--database', ('"' + $db + '"'))
    $env:PYTHONIOENCODING = 'utf-8'
    $proc = Start-Process -FilePath $exe -ArgumentList $srvArgs -WindowStyle Hidden `
            -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
    try {
        $url = $null
        for ($i = 0; $i -lt 120 -and -not $url; $i++) {
            if ($proc.HasExited) { break }
            Start-Sleep -Milliseconds 500
            if (Test-Path $out) {
                $m = [regex]::Match("$(Get-Content $out -Raw)", 'http://(?:127\.0\.0\.1|localhost):\d+/\S*')
                if ($m.Success) { $url = $m.Value }
            }
        }
        if (-not $url) {
            $log = if (Test-Path $err) { Get-Content $err -Raw } else { '' }
            throw "El servidor empaquetado no arrancó en 60 s. Error:`n$log"
        }
        $url = $url -replace '^http://localhost', 'http://127.0.0.1'
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 30
        if ($r.StatusCode -ne 200 -or $r.Content -notmatch 'JoaQDA') { throw "La página principal respondió $($r.StatusCode) sin el contenido esperado." }
        $base = ([Uri]$url).GetLeftPart([UriPartial]::Authority)
        try {
            $css = Invoke-WebRequest -Uri "$base/static/css/joaqda-base.css" -UseBasicParsing -TimeoutSec 30
            if ($css.StatusCode -ne 200) { Write-Warning "Los estáticos respondieron $($css.StatusCode)." }
        } catch { Write-Warning "No se pudo pedir un archivo estático: $($_.Exception.Message)" }
    }
    finally {
        if (-not $proc.HasExited) { & taskkill /PID $proc.Id /T /F | Out-Null }
        Start-Sleep -Seconds 1
        Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
}

if (-not $SkipServer) {
    # ---------- 1. Entorno de Python y dependencias ----------
    $venv = Join-Path $repo '.venv'
    $py = Join-Path $venv 'Scripts\python.exe'
    if (-not (Test-Path $py)) {
        Write-Host '[1/6] Creando .venv ...'
        & python -m venv $venv
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el .venv (¿está Python 3.10+ en el PATH?).' }
    }
    New-Item -ItemType Directory -Force $outDir | Out-Null
    Write-Host '[1/6] Instalando dependencias (packaging\windows\requirements-store.txt) ...'
    & $py -m pip install --quiet --disable-pip-version-check -r (Join-Path $repo 'packaging\windows\requirements-store.txt')
    if ($LASTEXITCODE -ne 0) { throw 'pip no pudo instalar las dependencias (ver el error de arriba).' }
    & $py -m pip freeze | Out-File -Encoding utf8 (Join-Path $outDir 'build-requirements.freeze.txt')

    Push-Location $repo
    try {
        $env:PYTHONPATH = Join-Path $repo 'src'
        & $py -c "import joaqda.main"
        if ($LASTEXITCODE -ne 0) { throw 'joaqda.main no se puede importar (ver el error de arriba).' }

        # ---------- 2. PyInstaller + pruebas del ejecutable ----------
        Write-Host '[2/6] Compilando joaqda.exe con PyInstaller ...'
        Copy-Item packaging\pyinstaller_entrypoint.py . -Force
        Copy-Item packaging\windows\joaqda.spec . -Force
        & $py -m PyInstaller --noconfirm --clean joaqda.spec
        if ($LASTEXITCODE -ne 0) { throw 'PyInstaller falló.' }

        $exe = Join-Path $repo 'dist\joaqda\joaqda.exe'
        if (-not (Test-Path $exe)) { throw "No se generó $exe" }

        # OCR incluido: Tesseract (exe + DLL + tessdata spa/eng/osd) viaja dentro del paquete, el usuario no instala nada
        $ocrSrc = Join-Path $repo 'packaging\windows\ocr'
        if (-not (Test-Path (Join-Path $ocrSrc 'tesseract\tesseract.exe'))) {
            Write-Host '[2/6] Descargando Tesseract (solo la primera vez, unos 250 MB) ...'
            & $py (Join-Path $repo 'packaging\windows\fetch_ocr.py')
            if ($LASTEXITCODE -ne 0) { throw 'No se pudo descargar Tesseract (¿hay internet?). Alternativa: descomprime ocr-incluido.zip sobre esta carpeta.' }
        }
        if (-not (Test-Path (Join-Path $ocrSrc 'tesseract\tesseract.exe'))) { throw "Falta $ocrSrc\tesseract\tesseract.exe" }
        if (-not (Test-Path (Join-Path $ocrSrc 'tesseract\tessdata\spa.traineddata'))) { throw "Falta spa.traineddata en $ocrSrc\tesseract\tessdata." }
        $ocrDst = Join-Path $repo 'dist\joaqda\ocr'
        if (Test-Path $ocrDst) { Remove-Item $ocrDst -Recurse -Force }
        Copy-Item $ocrSrc $ocrDst -Recurse

        if (-not $SkipSmokeTest) {
            Write-Host '[2/6] Autocomprobación del ejecutable (joaqda.exe --self-test) ...'
            $exeBlocked = $false
            try { & $exe --self-test; $stCode = $LASTEXITCODE }
            catch {
                # Smart App Control / WDAC bloquea los .exe sin firmar al probarlos en este PC (en la Store el paquete va firmado).
                $exeBlocked = $true
                Write-Warning "Windows no deja ejecutar joaqda.exe aquí ($($_.Exception.Message.Split([char]10)[0].Trim())). Es normal con Smart App Control: se prueba el mismo código con Python."
            }
            if ($exeBlocked) {
                $env:JOAQDA_OCR_DIR = $ocrDst
                $env:JOAQDA_SELFTEST_LENIENT_OCR = '1'
                & $py -m joaqda.main --self-test
                $stCode = $LASTEXITCODE
                Remove-Item Env:JOAQDA_OCR_DIR, Env:JOAQDA_SELFTEST_LENIENT_OCR -ErrorAction SilentlyContinue
                Write-Warning 'El OCR incluido NO se pudo probar aquí si arriba dice OMITIDO: pruébalo con el paquete instalado (ver CONSTRUIR-MSIXUPLOAD.md).'
            }
            if ($stCode -ne 0) { throw 'La autocomprobación falló: falta algún módulo o dato en joaqda.spec (ver las líneas FALLA).' }

            if (-not $exeBlocked) {
                Write-Host '[2/6] Prueba de arranque del servidor y de la página principal ...'
                Test-ServerSmoke $exe
            }
            else { Write-Warning 'Se omite la prueba de arranque del .exe (bloqueado en este PC). Instala el .msix firmado por la Store/Visual Studio y pruébalo antes de enviar.' }
        }

        # ---------- 3. Copia a server\, avisos de licencias, rutas largas, antivirus ----------
        Write-Host '[3/6] Copiando el servidor y los avisos de licencias ...'
        if (Test-Path $server) { Remove-Item $server -Recurse -Force }
        Copy-Item (Join-Path $repo 'dist\joaqda') $server -Recurse
        Copy-Item (Join-Path $repo 'LICENSE.txt') $server -Force
        Copy-Item (Join-Path $repo 'NOTICE.md') $server -Force
        & $py (Join-Path $repo 'packaging\collect_licenses.py') $server
        # Textos de licencia que el paquete de PyPI no trae (ver packaging\windows\extra-licenses\)
        $extra = Join-Path $repo 'packaging\windows\extra-licenses'
        if (Test-Path $extra) { Copy-Item (Join-Path $extra '*') (Join-Path $server 'licenses') -Recurse -Force }
        if ($LASTEXITCODE -ne 0) { Write-Warning 'Hay paquetes sin texto de licencia (ver arriba): añádelos a mano en server\licenses antes de publicar.' }

        $longest = Get-ChildItem $server -Recurse -File |
                   ForEach-Object { [pscustomobject]@{ Len = $_.FullName.Length - $server.Length + 6; Path = $_.FullName } } |
                   Sort-Object Len -Descending | Select-Object -First 1
        Write-Host ("      Ruta más larga dentro del paquete: {0} caracteres" -f $longest.Len)
        if ($longest.Len -gt 200) { Write-Warning "Ruta muy larga ($($longest.Len)): $($longest.Path). Windows instala el paquete bajo una ruta de unos 100 caracteres y el límite es 260." }

        if (-not $SkipAntivirus) {
            $mp = Join-Path $env:ProgramFiles 'Windows Defender\MpCmdRun.exe'
            if (Test-Path $mp) {
                Write-Host '[3/6] Analizando server\ con Microsoft Defender ...'
                & $mp -Scan -ScanType 3 -File $server -DisableRemediation | Out-Null
                if ($LASTEXITCODE -eq 2) { throw 'Defender marcó algún archivo de server\ como amenaza. Revisa Seguridad de Windows > Historial de protección.' }
                elseif ($LASTEXITCODE -ne 0) { Write-Warning "Defender terminó con código $LASTEXITCODE; revisa el análisis a mano." }
            }
            else { Write-Warning 'No encuentro Microsoft Defender; analiza server\ con tu antivirus antes de subirlo.' }
        }
    }
    finally { Pop-Location }
}
elseif (-not (Test-Path (Join-Path $server 'joaqda.exe'))) {
    throw "Con -SkipServer tiene que existir $server\joaqda.exe"
}

# ---------- 4. Identidad en el manifiesto ----------
Write-Host '[4/6] Escribiendo la identidad en Package.appxmanifest ...'
$manifest = Join-Path $shell 'Package.appxmanifest'
[xml]$xml = Get-Content $manifest -Raw -Encoding UTF8
$xml.Package.Identity.Name = $IdentityName
$xml.Package.Identity.Publisher = $Publisher
$xml.Package.Identity.Version = $Version
$xml.Package.Properties.PublisherDisplayName = $PublisherDisplayName
$xml.Save($manifest)

# ---------- 5. MSBuild ----------
Write-Host '[5/6] Buscando MSBuild ...'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$msbuild = $null
if (Test-Path $vswhere) {
    $msbuild = & $vswhere -latest -products * -requires Microsoft.Component.MSBuild -find 'MSBuild\**\Bin\MSBuild.exe' | Select-Object -First 1
}
if (-not $msbuild) {
    throw "No encuentro MSBuild. Instala Visual Studio 2022 Community (carga '.NET desktop development'): winget install Microsoft.VisualStudio.2022.Community"
}
Write-Host "      $msbuild"

# Se conservan build-requirements.freeze.txt; el resto de dist-store se limpia
Get-ChildItem $outDir -Recurse -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -ne 'build-requirements.freeze.txt' } |
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

Write-Host '[5/6] Compilando y empaquetando (x64, Release) ...'
& $msbuild $csproj /restore /nologo /verbosity:minimal `
    /p:Configuration=Release /p:Platform=x64 `
    /p:GenerateAppxPackageOnBuild=true /p:UapAppxPackageBuildMode=StoreUpload /p:AppxBundle=Never `
    /p:AppxPackageSigningEnabled=false /p:AppxSymbolPackageEnabled=false /p:AppxPackageDir="$outDir\"
if ($LASTEXITCODE -ne 0) { throw 'MSBuild falló. Copia el error de arriba.' }

$pkg = Get-ChildItem $outDir -Recurse -Include *.msixupload, *.msix -ErrorAction SilentlyContinue |
       Sort-Object { $_.Extension -ne '.msixupload' } | Select-Object -First 1
if (-not $pkg) { throw "MSBuild terminó sin errores pero no hay .msixupload/.msix en $outDir" }

$lock = Join-Path $shell 'packages.lock.json'
if (Test-Path $lock) { Write-Host "      Versiones de NuGet fijadas en $lock (súbelo a Git)." }

Write-Host ''
Write-Host '[6/6] Listo para subir a Partner Center:' -ForegroundColor Green
Write-Host "      $($pkg.FullName)" -ForegroundColor Green
Write-Host ''
Write-Host 'Antes de subirlo: instala el .msix en tu equipo y prueba la app (ver STORE_SUBMISSION.md).'
