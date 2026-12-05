#!/bin/sh

set -eu

cd "$(dirname "$0")/../.."
find locales -name 'main_*.po' | while read fin; do
    loc=$(echo $fin | sed 's/^locales\/main_//' | sed 's/\.po$//')
    dir=src/joaqda/l10n/$loc/LC_MESSAGES
    mkdir -p $dir
    pybabel compile -i $fin -o $dir/joaqda_main.mo
done
find locales -name 'javascript_*.po' | while read fin; do
    loc=$(echo $fin | sed 's/^locales\/javascript_//' | sed 's/\.po$//')
    dir=src/joaqda/l10n/$loc/LC_MESSAGES
    mkdir -p $dir
    pybabel compile -i $fin -o $dir/joaqda_javascript.mo
done
