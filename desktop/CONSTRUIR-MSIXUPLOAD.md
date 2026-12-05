# Generar el .msixupload (todo incluido, el usuario final no instala nada)

Un solo zip: la primera vez, `build-store.ps1` descarga Tesseract solo (necesita internet, ~250 MB) con `packaging\windows\fetch_ocr.py`.

Dentro del paquete final viajan: Python y todas las librerías (PyInstaller), Tesseract con español/inglés
(`packaging\windows\ocr`), lectura de PDF (pdfium), el runtime de Visual C++ y la ventana WinUI 3.
Windows App SDK lo trae la propia Store como dependencia. WebView2 viene con Windows 11 y con Windows 10 actualizado.

Solo quien construye el paquete (tú, una vez por versión) necesita en su PC: Python 3.13, .NET 8 SDK y
Visual Studio 2022 con "Desarrollo de escritorio con .NET" y "Desarrollo de la Plataforma universal de Windows".

```powershell
cd C:\Users\joaqu\Downloads\joaqda-v20\joaqda
.\desktop\build-store.ps1 -IdentityName "<Package/Identity/Name>" -Publisher "<Package/Identity/Publisher>" -PublisherDisplayName "<PublisherDisplayName>" -Version 1.0.0.0
```

Los tres valores salen de Partner Center > Gestión de productos > Identidad del producto.
Resultado: `dist-store\...\*.msixupload` (súbelo en Envío > Paquetes). Cada versión nueva sube el tercer número (1.0.1.0).
El script ejecuta `joaqda.exe --self-test`, que ahora también comprueba que Tesseract incluido arranca y lee un texto.
