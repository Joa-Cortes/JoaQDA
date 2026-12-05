#!/usr/bin/env python3
"""Descarga Tesseract (win-64) de conda-forge y lo deja listo en packaging/windows/ocr/tesseract.

Lo llama build-store.ps1 cuando la carpeta ocr\\tesseract no existe. Solo hace falta internet al CONSTRUIR el paquete;
el usuario final recibe todo dentro del MSIX. Deja: tesseract.exe + solo las DLL que de verdad necesita (se calculan leyendo
las importaciones del .exe) + tessdata (spa, eng, osd) + los textos de licencia.

Uso:  python packaging/windows/fetch_ocr.py            (Windows; descarga micromamba solo)
      JOAQDA_MICROMAMBA=/ruta/micromamba python packaging/windows/fetch_ocr.py   (otro sistema: usa ese micromamba)
"""
import io
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'ocr', 'tesseract')
LIC = os.path.join(HERE, 'extra-licenses', 'tesseract-bundle')
CHANNEL = 'https://conda.anaconda.org/conda-forge'
LANGS = ('eng', 'spa', 'osd')


def log(*a):
    print('[fetch_ocr]', *a, flush=True)


def get(url, timeout=300):
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return r.read()


def micromamba(tmp):
    exe = os.environ.get('JOAQDA_MICROMAMBA')
    if exe:
        return exe
    sub = 'win-64'
    repo = json.loads(get('%s/%s/current_repodata.json' % (CHANNEL, sub), 600))
    names = sorted(n for n, v in repo.get('packages', {}).items() if v['name'] == 'micromamba')
    if not names:
        raise SystemExit('No encuentro micromamba para win-64 en conda-forge.')
    log('descargando', names[-1])
    with tarfile.open(fileobj=io.BytesIO(get('%s/%s/%s' % (CHANNEL, sub, names[-1]))), mode='r:bz2') as t:
        t.extractall(tmp)
    for root, _, files in os.walk(tmp):
        if 'micromamba.exe' in files:
            return os.path.join(root, 'micromamba.exe')
    raise SystemExit('El paquete de micromamba no trae micromamba.exe.')


def needed_dlls(env_bin, exe_name='tesseract.exe'):
    import pefile
    have = {f.lower(): f for f in os.listdir(env_bin) if f.lower().endswith('.dll')}
    need, todo = set(), [exe_name]
    while todo:
        n = todo.pop()
        pe = pefile.PE(os.path.join(env_bin, n), fast_load=True)
        pe.parse_data_directories([pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_IMPORT'],
                                   pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_DELAY_IMPORT']])
        for d in getattr(pe, 'DIRECTORY_ENTRY_IMPORT', []) + getattr(pe, 'DIRECTORY_ENTRY_DELAY_IMPORT', []):
            dn = d.dll.decode().lower()
            if dn in have and have[dn] not in need and not dn.startswith('api-ms-'):
                need.add(have[dn]); todo.append(have[dn])
    return sorted(need)


def main():
    if os.path.isfile(os.path.join(OUT, 'tesseract.exe')) and '--force' not in sys.argv:
        log('ya existe', OUT); return 0
    try:
        import pefile  # noqa: F401
    except ImportError:
        subprocess.check_call([sys.executable, '-m', 'pip', 'install', '--quiet', 'pefile'])
    tmp = tempfile.mkdtemp(prefix='joaqda-ocr-')
    try:
        mm = micromamba(tmp)
        env = os.path.join(tmp, 'env')
        e = dict(os.environ, MAMBA_ROOT_PREFIX=os.path.join(tmp, 'root'), CONDA_SUBDIR='win-64')
        log('descargando Tesseract y sus dependencias (unos 250 MB, solo al construir)...')
        subprocess.check_call([mm, 'create', '-y', '-q', '-p', env, '--platform', 'win-64', '-c', 'conda-forge', 'tesseract'], env=e)
        lib_bin = os.path.join(env, 'Library', 'bin')
        data = os.path.join(env, 'share', 'tessdata')
        if os.path.isdir(OUT):
            shutil.rmtree(OUT)
        os.makedirs(os.path.join(OUT, 'tessdata', 'configs'))
        shutil.copy2(os.path.join(lib_bin, 'tesseract.exe'), OUT)
        dlls = needed_dlls(lib_bin)
        for d in dlls:
            shutil.copy2(os.path.join(lib_bin, d), OUT)
        for lang in LANGS:
            shutil.copy2(os.path.join(data, lang + '.traineddata'), os.path.join(OUT, 'tessdata'))
        for cfg in ('tsv', 'txt', 'hocr', 'quiet', 'api_config'):
            shutil.copy2(os.path.join(data, 'configs', cfg), os.path.join(OUT, 'tessdata', 'configs'))
        # Licencias de los componentes
        os.makedirs(LIC, exist_ok=True)
        with open(os.path.join(LIC, 'COMPONENTES.txt'), 'w', encoding='utf-8') as o:
            o.write('Componentes de terceros dentro de server\\ocr\\tesseract (conda-forge, win-64)\n\n')
            for f in sorted(os.listdir(os.path.join(env, 'conda-meta'))):
                if f.endswith('.json'):
                    d = json.load(open(os.path.join(env, 'conda-meta', f), encoding='utf-8'))
                    o.write('%-24s %-14s %s\n' % (d['name'], d['version'], d.get('license', '?')))
        pk = os.path.join(tmp, 'root', 'pkgs')
        for root, dirs, _ in os.walk(pk):
            if root.endswith(os.path.join('info', 'licenses')):
                name = os.path.basename(os.path.dirname(os.path.dirname(root)))
                name = name.rsplit('-', 2)[0] if name.count('-') >= 2 else name
                if name in ('ucrt', 'vcomp14', 'lzo'):
                    continue
                shutil.copytree(root, os.path.join(LIC, name), dirs_exist_ok=True)
        log('listo: %d DLL + tesseract.exe + %s en %s' % (len(dlls), '/'.join(LANGS), OUT))
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())
