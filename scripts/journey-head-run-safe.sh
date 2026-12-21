#!/usr/bin/env bash
# Branch-neutral journey command wrapper.
# Does not checkout branches, build, start/stop a preview, kill processes, or delete files.
# Usage: BASE=http://127.0.0.1:PORT JOURNEY_LOG=/optional/log \
#   journey-head-run-safe-v2.sh /path/to/repo [command ...]
# Default command: node scripts/run-journeys.mjs
# The current runner reads BASE (scripts/ports.mjs), not BASE_URL.
set -u

if [[ $# -eq 0 ]]; then
  echo "usage: $0 REPO [COMMAND ...]" >&2
  exit 2
fi

repo=$1
shift
if [[ ! -d "$repo" ]]; then
  echo "repository not found: $repo" >&2
  exit 2
fi
cd "$repo" || exit 1

# Prevent the documented BASE_URL-only mistake from silently selecting the
# default preview when the default journey runner is about to be invoked.
if [[ $# -eq 0 && -n "${BASE_URL:-}" && -z "${BASE:-}" ]]; then
  echo "BASE_URL is not used by run-journeys.mjs; set BASE=http://127.0.0.1:PORT" >&2
  exit 2
fi

if [[ $# -eq 0 ]]; then
  set -- node scripts/run-journeys.mjs
fi

if [[ -n "${JOURNEY_LOG:-}" ]]; then
  "$@" >>"$JOURNEY_LOG" 2>&1
else
  "$@"
fi
rc=$?
printf 'journey command rc=%s\n' "$rc"
exit "$rc"
