#!/bin/sh
set -eu
host=${1:-DMIT_America}
set -- -T -o StrictHostKeyChecking=yes -o ForwardAgent=no -o ClearAllForwardings=yes
if [ -n "${DMIT_CONTROL_PATH:-}" ]; then set -- "$@" -o "ControlPath=$DMIT_CONTROL_PATH"; fi
ssh "$@" "$host" 'id=$(systemctl show -p InvocationID --value lemublog-test-tunnel); journalctl "_SYSTEMD_INVOCATION_ID=$id" -o cat --no-pager | grep -Eo "https://[a-z0-9-]+\.trycloudflare\.com" | tail -1'
