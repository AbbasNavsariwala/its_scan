#!/usr/bin/env bash
set -euo pipefail

SQL_CONTAINER="${SQL_CONTAINER:-its-scan-sqlserver}"
SQL_DATABASE="${SQL_DATABASE:-its_scan}"
SQL_PASSWORD="${SQL_PASSWORD:-ItsScan_dev_2026!}"

repo_root() {
  cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd
}

require_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    echo "Docker CLI is not installed." >&2
    exit 1
  fi

  if ! docker info >/dev/null 2>&1; then
    echo "Docker Desktop is not running. Start Docker Desktop, then rerun this command." >&2
    exit 1
  fi
}

compose() {
  docker compose "$@"
}

exec_sql() {
  SQL_PASSWORD="$SQL_PASSWORD" node api/scripts/sql-exec.mjs "$@"
}

wait_for_sql() {
  echo "Waiting for SQL Server to accept connections..."
  for attempt in $(seq 1 60); do
    if exec_sql master "SELECT 1" >/dev/null 2>&1; then
      echo "SQL Server is ready."
      return 0
    fi
    sleep 2
    if [ "$attempt" = "60" ]; then
      echo "SQL Server did not become ready in time." >&2
      exit 1
    fi
  done
}
