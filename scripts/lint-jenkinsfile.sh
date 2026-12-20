#!/usr/bin/env bash
# Validates the Jenkinsfile with a Jenkins instance's declarative-pipeline linter.
#
#   JENKINS_URL=http://<pi>:8080 [JENKINS_USER=me JENKINS_TOKEN=<api token>] scripts/lint-jenkinsfile.sh
set -euo pipefail

: "${JENKINS_URL:?set JENKINS_URL, e.g. http://raspberrypi.local:8080}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

auth=()
if [ -n "${JENKINS_USER:-}" ]; then
  auth=(--user "$JENKINS_USER:${JENKINS_TOKEN:?set JENKINS_TOKEN (an API token) with JENKINS_USER}")
fi

# ${auth[@]+…} keeps bash 3.2 (macOS) happy with an empty array under `set -u`.
result="$(curl -fsS ${auth[@]+"${auth[@]}"} -X POST \
  -F "jenkinsfile=<$ROOT/Jenkinsfile" \
  "${JENKINS_URL%/}/pipeline-model-converter/validate")"
echo "$result"
case "$result" in
  *"successfully validated"*) exit 0 ;;
  *) exit 1 ;;
esac
