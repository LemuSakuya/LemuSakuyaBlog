#!/bin/bash
# Install static files and the bundled API into an already provisioned test site.
set -euo pipefail
output=${1:?Pass the preview directory printed by build.sh}
host=${2:-DMIT_America}
args=(-o StrictHostKeyChecking=yes -o ForwardAgent=no -o ClearAllForwardings=yes)
if [[ -n "${DMIT_CONTROL_PATH:-}" ]]; then args+=(-o "ControlPath=$DMIT_CONTROL_PATH"); fi
cd "$output"
test -s site.tar.gz
test -s server.mjs
upload=$(ssh "${args[@]}" "$host" 'set -e; test -f /etc/lemublog-test/editor.env; mktemp -d /srv/lemublog-test/release.XXXXXXXX')
[[ "$upload" =~ ^/srv/lemublog-test/release\.[a-zA-Z0-9]+$ ]]
shasum -a 256 site.tar.gz server.mjs > checksums
scp -l 24576 "${args[@]}" site.tar.gz server.mjs checksums "$host:$upload/"
ssh -T "${args[@]}" "$host" "cd $upload && sh -se" <<'REMOTE'
sha256sum --check checksums
mkdir public
nice -n 15 tar -xzf site.tar.gz -C public --no-same-owner
test -s public/index.html
test -s public/diary/edit/index.html
test -s public/anime/index.html
/opt/lemublog-test/node --check server.mjs
chmod 0755 .
chmod -R a+rX public
install -m0644 server.mjs /opt/lemublog-test/server.next
mv /opt/lemublog-test/server.next /opt/lemublog-test/server.mjs
systemctl restart lemublog-test.service
curl -fsS --retry-connrefused --retry 4 --retry-delay 1 http://127.0.0.1:18481/api/diary?action=session
ln -s "$PWD/public" next
mv -Tf next /srv/lemublog-test/current
curl -fsS -o /dev/null -w 'Test site HTTP %{http_code}\n' http://127.0.0.1:18480/
rm site.tar.gz
REMOTE
