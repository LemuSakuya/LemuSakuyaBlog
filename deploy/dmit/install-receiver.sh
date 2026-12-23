#!/bin/bash
# On DMIT, run as root with one dedicated public key file. No sshd configuration changes.
set -euo pipefail
cd "$(dirname "$0")"
user=lemublog-deploy
home=/var/lib/lemublog-deploy
[[ $EUID == 0 && $# == 1 ]]
key=$(awk 'NF && $1=="ssh-ed25519" {print $1, $2}' "$1")
[[ "$key" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+$ ]]
ssh-keygen -lf "$1" >/dev/null
if ! id "$user" >/dev/null 2>&1; then
    useradd --system --user-group --home-dir "$home" --no-create-home --shell /bin/sh "$user"
fi
[[ "$(getent passwd "$user" | cut -d: -f6)" == "$home" ]]
install -d -m 0755 -o root -g root "$home" "$home/.ssh"
install -m 0755 -o root -g root receive.sh /opt/lemublog/receive.sh
install -m 0644 -o root -g root unpack.py /opt/lemublog/unpack.py
umask 077
rule=$(mktemp)
trap 'unlink "$rule"' EXIT
printf '%s ALL=(root) NOPASSWD: /opt/lemublog/receive.sh ""\n' "$user" > "$rule"
visudo -cf "$rule"
install -m 0440 "$rule" /etc/sudoers.d/lemublog-deploy
printf 'restrict,command="/usr/bin/sudo -n /opt/lemublog/receive.sh" %s\n' "$key" > "$rule"
install -m 0644 "$rule" "$home/.ssh/authorized_keys"
