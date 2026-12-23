#!/bin/bash
# Only committed public sources are built. The production database stays on DMIT.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
output=$(mktemp -d "${TMPDIR:-/tmp}/lemublog-production.XXXXXX")
echo "Production directory: $output"
mkdir "$output/source"
git archive HEAD | tar -xf - -C "$output/source"
ln -s "$PWD/node_modules" "$output/source/node_modules"
git rev-parse HEAD > "$output/REVISION"
cd "$output/source"
CI=true ENABLE_CONTENT_SYNC=false pnpm build
deploy/dmit/package.sh "$output"
printf 'Production directory: %s\n' "$output"
