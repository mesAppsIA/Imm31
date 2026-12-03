#!/usr/bin/env bash
# Démarre le PostgreSQL local utilisé par les tests de base de données.
set -euo pipefail
if command -v pg_ctlcluster >/dev/null 2>&1; then
  pg_ctlcluster 16 main start 2>/dev/null || true
  su postgres -c "psql -qc \"alter user postgres password 'postgres'\"" >/dev/null
fi
echo "PostgreSQL prêt : postgres://postgres:postgres@localhost:5432/postgres"
