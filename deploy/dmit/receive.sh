#!/bin/bash
# This is the only sudo command allowed for the forced-command SSH key.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 022
[[ $# == 0 && $EUID == 0 ]]
root=/srv/lemublog
cd "$root"
exec 9>/run/lemublog-publish.lock
flock -w 150 9
stage=$(mktemp -d "$root/incoming.XXXXXXXX")
old=$(readlink -e current)
[[ "$old" == "$root"/release.* ]]
switched=false
cleanup() {
    if [[ "$switched" == true ]]; then
        echo "Restoring previous blog release" >&2
        ln -s "$old" "$stage/restore"
        mv -Tf "$stage/restore" "$root/current"
        systemctl restart lemublog.service
    fi
    rm -r -- "$stage"
}
trap cleanup EXIT
# Finish any interrupted release switch before returning control to systemd.
trap 'exit 1' INT TERM HUP
mkdir "$stage/bundle"
chown lemublog-deploy:lemublog-deploy "$stage/bundle"
chmod 0711 "$stage"
(
    cd "$stage/bundle"
    ulimit -c 0
    ulimit -v 1800000
    exec timeout 420 setpriv --reuid=lemublog-deploy --regid=lemublog-deploy \
        --clear-groups --no-new-privs env -i HOME=/var/lib/lemublog-deploy \
        PATH=/usr/bin:/bin GIT_TERMINAL_PROMPT=0 /usr/bin/python3 -I /opt/lemublog/unpack.py
)
chmod 0700 "$stage"
chown -hR root:root "$stage/bundle"
release="$root/release.${stage##*.}"
mv -T "$stage/bundle" "$release"
ln -s "$release" "$stage/next"
switched=true
mv -Tf "$stage/next" "$root/current"
if ! cmp -s "$old/server.mjs" "$release/server.mjs" || ! systemctl is-active --quiet lemublog.service; then
    systemctl restart lemublog.service
fi
for endpoint in '/api/diary?action=feed' '/api/diary?action=announcement' '/' '/diary/edit/'; do
    curl -fsS --retry 5 --retry-delay 1 --retry-connrefused --max-time 8 \
        -H 'Host: lemusakuya.com' -o /dev/null "http://127.0.0.1:18580$endpoint"
done
switched=false
echo "Deployed $(cat "$release/REVISION")"
# Prune only CI-created directories, keeping the current and previous releases.
for dir in "$root"/release.????????; do
    if [[ -f "$dir/.ci-release" && "$dir" != "$release" && "$dir" != "$old" ]]; then
        rm -r -- "$dir"
    fi
done
touch "$release/.ci-release"
