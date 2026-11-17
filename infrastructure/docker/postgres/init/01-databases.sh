#!/bin/bash
# Creates application databases. Runs once on first container start.
set -e

create_db() {
  local db="$1"
  if psql -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1; then
    echo "database $db already exists"
  else
    psql -U postgres -c "CREATE DATABASE $db"
  fi
}

create_db ai_sales_platform
create_db ai_sales_test

# Extension used for UUID primary keys (PG16 has it built in, but ensure enabled).
psql -U postgres -d ai_sales_platform -c "CREATE EXTENSION IF NOT EXISTS pgcrypto"
psql -U postgres -d ai_sales_test -c "CREATE EXTENSION IF NOT EXISTS pgcrypto"

echo "databases ready"
