#!/usr/bin/env bash
set -euo pipefail
DATA_DIR="${1:-./data}"
OUT_DIR="${2:-./backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
tar -czf "$OUT_DIR/sonarix-state-$STAMP.tar.gz" -C "$DATA_DIR" .
echo "Saved backup: $OUT_DIR/sonarix-state-$STAMP.tar.gz"
