#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/local-sql-common.sh"

cd "$(repo_root)"
require_docker

echo "This will stop SQL Server and delete the local SQL data volume."
echo "Set CONFIRM_RESET=its-scan to continue."

if [ "${CONFIRM_RESET:-}" != "its-scan" ]; then
  echo "Reset cancelled."
  exit 1
fi

compose down -v
echo "Local SQL Server data volume removed."
