#!/bin/bash
# Update only the pre-provisioned production services. No DNS, tunnel or Xray changes.
set -euo pipefail
output=${1:?Pass the production directory printed by build.sh}
host=${2:-DMIT_America}
args=(-o StrictHostKeyChecking=yes -o ForwardAgent=no -o ClearAllForwardings=yes)
if [[ -n "${DMIT_CONTROL_PATH:-}" ]]; then args+=(-o "ControlPath=$DMIT_CONTROL_PATH"); fi
cd "$output"
test -s site.tar.gz
test -s server.mjs
test -s REVISION
upload=$(ssh "${args[@]}" "$host" 'set -e; test -f /etc/lemublog/editor.env; mktemp -d /srv/lemublog/release.XXXXXXXX')
[[ "$upload" =~ ^/srv/lemublog/release\.[a-zA-Z0-9]+$ ]]
shasum -a 256 site.tar.gz server.mjs REVISION > checksums
scp -l 24576 "${args[@]}" site.tar.gz server.mjs REVISION checksums "$host:$upload/"
ssh -T "${args[@]}" "$host" "cd $upload && sh -se" <<'REMOTE'
sha256sum --check checksums
mkdir public
nice -n 15 tar -xzf site.tar.gz -C public --no-same-owner
for page in index.html diary/edit/index.html anime/index.html robots.txt; do test -s "public/$page"; done
grep -Fq 'https://lemusakuya.com/' public/index.html
/opt/lemublog/node --check server.mjs
chmod 0755 .
chmod -R a+rX public
chmod 0644 server.mjs
root=/srv/lemublog
old=$(readlink "$root/current" || true)
switch_release() {
    ln -s "$1" next
    mv -Tf next "$root/current"
}
switch_release "$PWD"
if ! systemctl restart lemublog.service ||
   ! systemctl start lemublog-web.service ||
   ! curl -fsS --retry-connrefused --retry 6 --retry-delay 1 -o /dev/null 'http://127.0.0.1:18581/api/diary?action=feed' ||
   ! curl -fsS -H 'Host: lemusakuya.com' -o /dev/null 'http://127.0.0.1:18580/api/diary?action=announcement' ||
   ! curl -fsS -H 'Host: lemusakuya.com' -o /dev/null 'http://127.0.0.1:18580/'; then
    if [ -n "$old" ]; then
        switch_release "$old"
        systemctl restart lemublog.service
    fi
    echo "Release check failed" >&2
    exit 1
fi
rm site.tar.gz
printf 'Serving %s at %s\n' "$(cat REVISION)" "$PWD"
REMOTE
