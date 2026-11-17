#!/bin/bash
# Application roles (ADR-0002).
# app_owner: migrations + platform-level operations (owns tables).
# app_user:  tenant runtime role, RLS-enforced (no table ownership, no BYPASSRLS).
set -e

create_role() {
  local name="$1" pass="$2" extra="$3"
  if ! psql -U postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='$name'" | grep -q 1; then
    psql -U postgres -c "CREATE ROLE $name LOGIN PASSWORD '$pass' $extra"
  else
    echo "role $name already exists"
  fi
}

create_role app_owner app_owner "CREATEDB"
create_role app_user app_user ""

# Make app_owner the owner of the application databases.
for db in ai_sales_platform ai_sales_test; do
  psql -U postgres -d "$db" -c "ALTER DATABASE $db OWNER TO app_owner"
done

echo "application roles ready"
