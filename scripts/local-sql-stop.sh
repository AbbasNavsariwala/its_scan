#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/local-sql-common.sh"

cd "$(repo_root)"
require_docker
compose stop sqlserver
echo "Local SQL Server stopped. Data volume was preserved."
