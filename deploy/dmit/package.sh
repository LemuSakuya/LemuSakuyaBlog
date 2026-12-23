#!/bin/bash
# Bundle the same Node entry point for local releases and GitHub Actions.
set -euo pipefail
out=${1:?Pass a directory outside the source tree}
test -s dist/index.html
grep -Fq 'https://lemusakuya.com/' dist/index.html
if grep -q 'trycloudflare.com\|DMIT 測試站' dist/index.html dist/diary/edit/index.html; then
    echo "Refusing test-site build" >&2
    exit 1
fi
node --input-type=module - "$out/server.mjs" <<'JS'
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const astro = createRequire(createRequire(import.meta.url).resolve("astro"));
const { build } = createRequire(astro.resolve("vite"))("esbuild");
const articles = JSON.parse(readFileSync("cache/article-source.json", "utf8"));
if (!articles.length || articles.some(p => p.locked && p.content)) throw Error("Invalid article seed");
const posts = JSON.parse(readFileSync("dist/api/allPostMeta.json", "utf8"));
if (!posts.length || posts.some(p => !p.id)) throw Error("Missing post IDs");
await build({
    entryPoints: ["deploy/dmit/server.mjs"], outfile: process.argv[2], bundle: true,
    define: { __ARTICLE_SEED__: JSON.stringify(articles), __PUBLISHED_POST_IDS__: JSON.stringify(posts.map(p => p.id)) },
    platform: "node", format: "esm", target: "node22",
    banner: { js: 'import { createRequire } from "node:module"; const require=createRequire(import.meta.url);' },
});
JS
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$out/site.tar.gz" -C dist .
