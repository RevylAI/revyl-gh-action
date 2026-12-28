#!/usr/bin/env bash
# Prints the repository-root action.yml that GitHub Marketplace lists, built
# from run-test/action.yml. The sync workflow writes it into the standalone
# repository; edit run-test/action.yml instead of the output.
set -euo pipefail

SOURCE="${1:?usage: build-marketplace-action.sh <run-test/action.yml>}"

MARKETPLACE_NAME="Revyl CI"
MARKETPLACE_DESCRIPTION="Post proof and screenshots of your iOS or Android app on pull requests, upload builds, and run tests and workflows."

GENERATED="$(
  printf '# Generated from run-test/action.yml by scripts/build-marketplace-action.sh.\n'
  sed \
    -e "s|^name: .*\$|name: '${MARKETPLACE_NAME}'|" \
    -e "s|^description: .*\$|description: '${MARKETPLACE_DESCRIPTION}'|" \
    -e 's|\${{ github.action_path }}/\.\./scripts/|${{ github.action_path }}/scripts/|' \
    "${SOURCE}"
)"

require_output() {
  local expected_count="$1"
  local fixed_string="$2"
  local found_count
  found_count="$(grep -cF -- "${fixed_string}" <<< "${GENERATED}" || true)"
  if [ "${found_count}" != "${expected_count}" ]; then
    echo "${SOURCE}: generated action.yml has ${found_count} line(s) containing '${fixed_string}', expected ${expected_count}" >&2
    exit 1
  fi
}

require_output 1 "name: '${MARKETPLACE_NAME}'"
require_output 1 "description: '${MARKETPLACE_DESCRIPTION}'"
require_output 1 '${{ github.action_path }}'
require_output 1 '${{ github.action_path }}/scripts/download-cli.sh'
if ! grep -qxF -- "name: '${MARKETPLACE_NAME}'" <<< "${GENERATED}" \
  || ! grep -qxF -- "description: '${MARKETPLACE_DESCRIPTION}'" <<< "${GENERATED}"; then
  echo "${SOURCE}: generated action.yml lacks the exact Marketplace name or description line" >&2
  exit 1
fi

printf '%s\n' "${GENERATED}"
