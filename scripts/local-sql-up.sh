#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/local-sql-common.sh"

cd "$(repo_root)"
require_docker
compose up -d --force-recreate sqlserver
wait_for_sql

echo "Local SQL Server is running on localhost:1433."
echo "Database password: ${SQL_PASSWORD}"
