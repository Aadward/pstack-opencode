#!/usr/bin/env bash
# Validate the PR metadata that gates a merge.
#
#   bash scripts/check-pr.sh --body-file pr.md --branch feat/12-category-crud
#
# In CI the values come from the pull_request event:
#   PR_BODY, HEAD_REF, PR_LABELS
set -euo pipefail

BODY_FILE=""
BRANCH="${HEAD_REF:-}"
LABELS="${PR_LABELS:-}"

usage() {
	echo "usage: $0 [--body-file PATH] [--branch NAME] [--labels a,b]" >&2
	exit 2
}

while [ "$#" -gt 0 ]; do
	case "$1" in
		--body-file)
			BODY_FILE="${2:-}"
			shift 2
			;;
		--branch)
			BRANCH="${2:-}"
			shift 2
			;;
		--labels)
			LABELS="${2:-}"
			shift 2
			;;
		-h | --help)
			usage
			;;
		*)
			usage
			;;
	esac
done

if [ -n "$BODY_FILE" ]; then
	[ -f "$BODY_FILE" ] || {
		echo "check-pr: body file not found: $BODY_FILE" >&2
		exit 1
	}
	BODY="$(cat "$BODY_FILE")"
else
	BODY="${PR_BODY:-}"
fi

fail=0

if ! printf '%s' "$BRANCH" | grep -Eq '^(feat|fix|chore|docs|test)/[0-9]+-[a-z0-9][a-z0-9-]*$'; then
	echo "check-pr: branch must match <type>/<issue>-<slug>, got '$BRANCH'" >&2
	fail=1
fi

if printf '%s' "$LABELS" | grep -Eq '(^|,)trivial(,|$)'; then
	echo "check-pr: trivial PR, issue link not required"
elif ! printf '%s' "$BODY" | grep -Eq 'Closes[[:space:]]+#[0-9]+'; then
	echo "check-pr: PR body must contain 'Closes #<issue>'" >&2
	fail=1
fi

if ! printf '%s' "$BODY" | grep -Eq '^## Acceptance'; then
	echo "check-pr: PR body must keep the '## Acceptance' section" >&2
	fail=1
fi

if [ "$fail" -ne 0 ]; then
	exit 1
fi

echo "check-pr: ok"
