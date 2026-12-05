#!/bin/sh

set -eu

cd "$(dirname "$0")/../.."
pybabel extract -F locales/babel.cfg -k _f -c TRANSLATORS: -s -o locales/main.pot $(find src/joaqda -name '*.py' -o -name '*.html')
pybabel extract -F locales/babel.cfg -c TRANSLATORS: -s -o locales/javascript.pot $(find src/joaqda -name '*.js')
