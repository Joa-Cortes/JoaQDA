@echo off
setlocal
cd /d "%~dp0\..\.."

echo [1/4] Installing dependencies...
poetry install || goto :error
poetry run pip install pyinstaller babel || goto :error

echo [2/4] Compiling translations...
for %%f in (locales\main_*.po) do (
  set "loc=%%~nf"
  call :compile_main "%%f" "%%~nf"
)
for %%f in (locales\javascript_*.po) do call :compile_js "%%f" "%%~nf"

echo [3/4] Building joaqda.exe with PyInstaller...
copy /y packaging\pyinstaller_entrypoint.py . >nul
copy /y packaging\windows\joaqda.spec . >nul
poetry run pyinstaller --noconfirm joaqda.spec || goto :error

if exist packaging\windows\ocr\tesseract (
  echo Copying OCR tools...
  xcopy /e /i /y packaging\windows\ocr dist\joaqda\ocr >nul
)

echo [4/4] Building installer (if Inno Setup is installed)...
set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if exist "%ISCC%" (
  "%ISCC%" packaging\windows\windows-installer.iss
  echo Installer: packaging\windows\Output\joaqda-setup.exe
) else (
  echo Inno Setup not found; portable build is in dist\joaqda\joaqda.exe
)
goto :eof

:compile_main
set "name=%~2"
set "loc=%name:main_=%"
mkdir src\joaqda\l10n\%loc%\LC_MESSAGES 2>nul
poetry run pybabel compile -i %~1 -o src\joaqda\l10n\%loc%\LC_MESSAGES\joaqda_main.mo
goto :eof

:compile_js
set "name=%~2"
set "loc=%name:javascript_=%"
mkdir src\joaqda\l10n\%loc%\LC_MESSAGES 2>nul
poetry run pybabel compile -i %~1 -o src\joaqda\l10n\%loc%\LC_MESSAGES\joaqda_javascript.mo
goto :eof

:error
echo Build failed.
exit /b 1
