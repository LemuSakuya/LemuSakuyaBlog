#!/bin/bash
# Produce an isolated preview from the committed tree, never the local .env or .vercel files.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
url=${1:?Pass the current test HTTPS URL}
output=$(mktemp -d "${TMPDIR:-/tmp}/lemublog-test.XXXXXX")
echo "Preview directory: $output"
mkdir "$output/source"
git archive HEAD | tar -xf - -C "$output/source"
ln -s "$PWD/node_modules" "$output/source/node_modules"
cd "$output/source"
node --input-type=module - "$url" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const origin = process.argv[2];
if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin)) throw Error("Invalid test origin");
function replace(file, pattern, replacement) {
    const source = readFileSync(file, "utf8");
    const result = source.replace(pattern, replacement);
    if (result === source) throw Error("Expected preview substitution missing in " + file);
    writeFileSync(file, result);
}
replace("src/config.ts", 'siteURL: "https://lemusakuya.com/"', 'siteURL: "' + origin + '/"');
replace("src/config.ts", /(export const commentConfig: CommentConfig = \{\s*enable: )true/, "$1false");
replace("src/config.ts", "https://twikoo.vercel.app", "");
replace("src/layouts/Layout.astro", /<AnalyticsScripts\s[^>]*\/>/, '<meta name="robots" content="noindex,nofollow" />');
replace("src/layouts/Layout.astro", /<noscript\s[^]*?<\/noscript\s*>/, "");
replace("src/pages/diary/edit.astro", "<DiaryEditor client:load />",
    '<p class="mb-3 text-center text-sm text-75">DMIT 測試站 · 請使用獨立測試密碼，變更只會儲存在測試站。</p>\n\t<DiaryEditor client:load />');
// Use the esbuild version already locked by the project's Astro / Vite installation.
const astro = createRequire(createRequire(import.meta.url).resolve("astro"));
const { build } = createRequire(astro.resolve("vite"))("esbuild");
await build({
    entryPoints: ["deploy/dmit-test/server.mjs"], outfile: "../server.mjs", bundle: true,
    platform: "node", format: "esm", target: "node22",
    banner: { js: 'import { createRequire } from "node:module"; const require=createRequire(import.meta.url);' },
});
JS
CI=true ENABLE_CONTENT_SYNC=false pnpm build
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$output/site.tar.gz" -C dist .
printf 'Test files: %s/site.tar.gz and %s/server.mjs\n' "$output" "$output"
