#!/bin/bash

if [ "$#" != 1 ]; then
    echo "Usage: new_db_revision.sh \"message\"" >&2
    exit 2
fi

cd "$(dirname "$0")/../.."

alembic -x db=sqlite:///$HOME/.local/share/joaqda/joaqda.sqlite3 revision --autogenerate -m "${1}"
