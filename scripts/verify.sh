#!/usr/bin/env bash
# Local gate. CI runs the same commands, so green here means green there.
#
#   bash scripts/verify.sh --fast
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

case "${1:-}" in
	"" | --fast) ;;
	*)
		echo "usage: scripts/verify.sh [--fast]" >&2
		exit 2
		;;
esac

npm run typecheck
node scripts/verify.mjs
