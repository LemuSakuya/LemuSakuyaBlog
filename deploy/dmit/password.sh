#!/bin/bash
# Rotate only the DMIT production editor credential. Never put it on a command line.
set -euo pipefail
umask 077
dir="$HOME/.config/lemusakuya-blog"
file="$dir/dmit-production-password.txt"
args=(-T -o StrictHostKeyChecking=yes -o ForwardAgent=no -o ClearAllForwardings=yes)
if [[ -n "${DMIT_CONTROL_PATH:-}" ]]; then args+=(-o "ControlPath=$DMIT_CONTROL_PATH"); fi
host=DMIT_America
if [[ ${1:-} == --check ]]; then
    { printf 'DIARY_ADMIN_PASSWORD='; cat "$file"; } |
        ssh "${args[@]}" "$host" 'cmp -s - /etc/lemublog/editor.env'
    echo "本机密码与 DMIT 正式站配置一致。"
    exit 0
fi
if [[ $# != 0 ]]; then echo "Usage: $0 [--check]" >&2; exit 2; fi
mkdir -p "$dir"
IFS= read -r -s -p '新站主密码（24 至 128 位，限字母、数字、下划线及短横线）: ' first
echo
IFS= read -r -s -p '再次输入: ' second
echo
if [[ ! "$first" =~ ^[a-zA-Z0-9_-]{24,128}$ || "$first" != "$second" ]]; then
    echo '密码不符合要求或两次输入不一致，未修改。' >&2
    exit 1
fi
pending=$(mktemp "$dir/dmit-production-password.pending.XXXXXXXX")
printf '%s\n' "$first" > "$pending"
unset first second
remote=$(cat <<'REMOTE'
set -eu
umask 077
exec 9>/run/lemublog-publish.lock
flock -w 90 9
cd /etc/lemublog
test "$(wc -l <editor.env)" -eq 1
grep -q '^DIARY_ADMIN_PASSWORD=' editor.env
IFS= read -r password
printf '%s\n' "$password" | grep -Eq '^[a-zA-Z0-9_-]{24,128}$'
work=$(mktemp -d .rotate.XXXXXXXX)
trap 'rm -r -- "$work"' EXIT
cp -p editor.env "$work/old"
printf 'DIARY_ADMIN_PASSWORD=%s\n' "$password" > "$work/new"
unset password
mv "$work/new" editor.env
if ! systemctl restart lemublog.service ||
   ! curl -fsS --retry-connrefused --retry 5 --retry-delay 1 --max-time 6 \
       -o /dev/null 'http://127.0.0.1:18581/api/diary?action=session'; then
    mv "$work/old" editor.env
    systemctl restart lemublog.service
    exit 1
fi
REMOTE
)
if ! ssh "${args[@]}" "$host" "$remote" <"$pending"; then
    echo "未能确认更新，旧文件已保留。请核对服务器配置。候选文件为 $pending" >&2
    exit 1
fi
mv "$pending" "$file"
echo "已更新正式站站主密码并重启博客 API。新密码保存在 $file"
