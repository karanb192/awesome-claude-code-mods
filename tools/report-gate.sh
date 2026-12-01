#!/usr/bin/env bash
set -euo pipefail

# Reports the required ci-gate check on a commit a workflow pushed for its own pull request. Pull requests
# opened with the workflow token start no workflows, so the run that built and checked the commit reports
# the check itself. Call it only after that run's tests, render and lint passed for this commit.
: "${GITHUB_REPOSITORY:?}"
: "${GITHUB_RUN_ID:?}"
sha=${1:?usage: report-gate.sh <commit sha>}
state=success
description='Tests, render and lint passed in the run that produced this commit'
if [ "$#" -gt 1 ]; then
  [[ "$#" = 3 && "$2" = --scan-review && -f "$3" ]] || { echo 'Expected --scan-review and a decision file' >&2; exit 1; }
  if [ -s "$3" ]; then
    state=failure
    description='Catalogue changes need a decision. See the scan PR for the affected entries.'
  else
    description='Inventory and published page checks passed. No new identity decisions.'
  fi
fi

gh api --method POST "repos/$GITHUB_REPOSITORY/statuses/$sha" \
  -f state="$state" \
  -f context=ci-gate \
  -f description="$description" \
  -f target_url="${GITHUB_SERVER_URL:-https://github.com}/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" > /dev/null
