# -*- mode: python ; coding: utf-8 -*-
# build-store.ps1 copia este archivo y pyinstaller_entrypoint.py a la raíz del repo.
from PyInstaller.utils.hooks import collect_submodules, copy_metadata

block_cipher = None


def submodules(name):
    try:
        return collect_submodules(name)
    except Exception:
        return []


def metadata(name):
    try:
        return copy_metadata(name)
    except Exception:
        return []


hiddenimports = ['bcrypt', 'cffi', 'sqlalchemy.ext.baked',
                 'sentry_sdk.integrations.tornado',
                 'sentry_sdk.integrations.sqlalchemy']
for pkg in ('sqlalchemy.dialects.sqlite', 'alembic', 'mammoth', 'pypdf',
            'openpyxl', 'et_xmlfile', 'xlsxwriter', 'bleach', 'html5lib',
            'bs4', 'chardet', 'subtitle_parser', 'prometheus_client',
            'prometheus_async', 'redis', 'joaqda.ocr', 'joaqda.team', 'cryptography', 'PIL', 'numpy', 'pypdfium2', 'cv2', 'opentelemetry.context',
            'opentelemetry.trace', 'tornado'):
    hiddenimports += submodules(pkg)

# OpenTelemetry busca sus implementaciones en los entry points del paquete
# instalado: sin los metadatos, el import falla en el ejecutable congelado.
datas = [('src/joaqda/ui/static', 'joaqda/ui/static'),
         ('src/joaqda/ui/templates', 'joaqda/ui/templates'),
         ('src/joaqda/migrations', 'joaqda/migrations'),
         ('src/joaqda/l10n', 'joaqda/l10n')]
for dist in ('opentelemetry-api', 'importlib-metadata', 'importlib-resources'):
    datas += metadata(dist)

a = Analysis(['pyinstaller_entrypoint.py'],
             pathex=['src'],
             binaries=[],
             datas=datas,
             hiddenimports=hiddenimports,
             hookspath=[],
             runtime_hooks=[],
             excludes=['tkinter'],
             win_no_prefer_redirects=False,
             win_private_assemblies=False,
             cipher=block_cipher,
             noarchive=False)
pyz = PYZ(a.pure, a.zipped_data,
          cipher=block_cipher)
exe = EXE(pyz,
          a.scripts,
          [],
          exclude_binaries=True,
          name='joaqda',
          debug=False,
          bootloader_ignore_signals=False,
          strip=False,
          upx=False,
          console=True, icon='src\\joaqda\\ui\\static\\favicon.ico')
coll = COLLECT(exe,
               a.binaries,
               a.zipfiles,
               a.datas,
               strip=False,
               upx=False,
               name='joaqda')
