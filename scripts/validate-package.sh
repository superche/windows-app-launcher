#!/bin/sh
set -eu

SCRIPT="/Users/bytedance/.codex/plugins/cache/tutti-agent-skills/tutti/0.2.22/skills/tutti-workspace-app-factory/scripts/validate_tutti_app_package.py"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

python3 "$SCRIPT" "$ROOT/package"
