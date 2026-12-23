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
node --input-type=module <<'JS'
import { createRequire } from "node:module";
const astro = createRequire(createRequire(import.meta.url).resolve("astro"));
const { build } = createRequire(astro.resolve("vite"))("esbuild");
await build({
    entryPoints: ["deploy/dmit/server.mjs"], outfile: "../server.mjs", bundle: true,
    platform: "node", format: "esm", target: "node22",
    banner: { js: 'import { createRequire } from "node:module"; const require=createRequire(import.meta.url);' },
});
JS
CI=true ENABLE_CONTENT_SYNC=false pnpm build
grep -Fq 'https://lemusakuya.com/' dist/index.html
if grep -q 'trycloudflare.com\|DMIT 測試站' dist/index.html dist/diary/edit/index.html; then
    echo "Refusing test-site build" >&2
    exit 1
fi
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$output/site.tar.gz" -C dist .
printf 'Production directory: %s\n' "$output"
