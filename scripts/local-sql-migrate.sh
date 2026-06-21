#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/local-sql-common.sh"

cd "$(repo_root)"
require_docker
wait_for_sql

echo "Creating database ${SQL_DATABASE} if needed..."
exec_sql master "IF DB_ID(N'${SQL_DATABASE}') IS NULL CREATE DATABASE [${SQL_DATABASE}];"

echo "Running table migration..."
exec_sql "$SQL_DATABASE" < sql/001_create_tables.sql

echo "Running index migration..."
exec_sql "$SQL_DATABASE" < sql/002_create_indexes.sql

echo "Running late cutoff migration..."
exec_sql "$SQL_DATABASE" < sql/004_late_cutoff.sql

echo "Running OCR scanner setting migration..."
exec_sql "$SQL_DATABASE" < sql/008_ocr_scanner_setting.sql

echo "Migrations complete."
