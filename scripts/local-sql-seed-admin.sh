#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/local-sql-common.sh"

if [ "$#" -ne 2 ]; then
  echo "Usage: npm run sql:seed -- your@gmail.com \"TemporaryPassword123\"" >&2
  exit 1
fi

ADMIN_GMAIL="$1"
TEMP_PASSWORD="$2"

cd "$(repo_root)"
require_docker
wait_for_sql

if ! [[ "$ADMIN_GMAIL" =~ @gmail\.com$ ]]; then
  echo "Admin email must be a Gmail address." >&2
  exit 1
fi

if [ "${#TEMP_PASSWORD}" -lt 8 ]; then
  echo "Temporary password must be at least 8 characters." >&2
  exit 1
fi

HASH="$(node api/scripts/hash-password.mjs "$TEMP_PASSWORD")"
SEED_FILE="$(mktemp)"
trap 'rm -f "$SEED_FILE"' EXIT

escaped_gmail="${ADMIN_GMAIL//\'/\'\'}"
escaped_hash="${HASH//\'/\'\'}"

cat > "$SEED_FILE" <<SQL
DECLARE @gmail_id NVARCHAR(255) = '${escaped_gmail}';
DECLARE @display_name NVARCHAR(255) = 'First Admin';
DECLARE @temp_password_hash NVARCHAR(255) = '${escaped_hash}';

IF NOT EXISTS (SELECT 1 FROM dbo.app_users WHERE gmail_id = @gmail_id)
BEGIN
  INSERT INTO dbo.app_users (gmail_id, display_name, role, temp_password_hash, active)
  VALUES (@gmail_id, @display_name, 'admin', @temp_password_hash, 1);
END
ELSE
BEGIN
  UPDATE dbo.app_users
  SET display_name = @display_name,
      role = 'admin',
      temp_password_hash = @temp_password_hash,
      active = 1,
      updated_at = SYSUTCDATETIME()
  WHERE gmail_id = @gmail_id;
END;
SQL

exec_sql "$SQL_DATABASE" < "$SEED_FILE"

echo "Seeded admin user: ${ADMIN_GMAIL}"
