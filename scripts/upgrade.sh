#!/usr/bin/env bash
# 检查/升级一个已存在的批注实例到当前模板（v7.26+）
#
#   bash upgrade.sh <实例目录>            # 升级（默认先备份 data/）
#   bash upgrade.sh <实例目录> --check    # 只检查是否落后，不改任何文件
#
# 为什么需要它：scaffold.sh 是把 templates/ 一次性拷进实例目录，实例是静态快照，
# 不会随 skill 升级而变。想拿新功能（如「已审阅」按钮、轮次标色）就跑这个脚本：
# 它只替换 app.py / static/ / start.sh，data/（notes.json、config.json、review.json）
# 与 export/ 原样保留，并先把 data/ 备份一份。
set -euo pipefail

if [ $# -lt 1 ]; then
  sed -n '2,8p' "$0"
  exit 1
fi

here="$(cd "$(dirname "$0")" && pwd)"
tpl="$here/../templates"
dst="$(realpath "$1")"
mode="${2:-upgrade}"

[ -d "$dst" ] || { echo "实例目录不存在：$dst" >&2; exit 1; }
[ -f "$dst/app.py" ] || { echo "不像批注实例（缺 app.py）：$dst" >&2; exit 1; }

fingerprint() {  # $1 = 目录；输出 app.py+start.sh+static 的内容指纹
  { cat "$1/app.py" 2>/dev/null; cat "$1/start.sh" 2>/dev/null;
    find "$1/static" -type f -print0 2>/dev/null | sort -z | xargs -0 -r cat; } |
    sha256sum | cut -c1-12
}

tfp="$(fingerprint "$tpl")"
ifp="$(fingerprint "$dst")"

if [ "$tfp" = "$ifp" ]; then
  echo "实例已是最新模板（指纹 $tfp）：$dst"
  exit 0
fi

echo "模板指纹 $tfp ／ 实例指纹 $ifp —— 实例落后于当前模板"

if [ "$mode" = "--check" ]; then
  echo "只检查，未改动。升级请去掉 --check 重跑。"
  exit 2
fi

# 版本闸门：v6 的 notes.json 字段与新模板兼容（quote/prefix/suffix/para/reply/status），
# 但 v7 会额外写 review.json / changes.json — 缺这两个文件是正常的，会新建。
py="${PYTHON:-$HOME/.conda/envs/test/bin/python}"
[ -x "$py" ] || py=python3
"$py" - "$dst/data/notes.json" <<'PY'
import json, sys
p = sys.argv[1]
try:
    d = json.load(open(p, encoding="utf-8"))
except FileNotFoundError:
    sys.exit(0)
except Exception as e:
    sys.exit("data/notes.json 解析失败，先修复再升级：%s" % e)
bad = [n.get("id", "?") for n in d.get("notes", []) if "quote" not in n]
if bad:
    sys.exit("notes.json 有 %d 条缺 quote 字段：%s" % (len(bad), bad[:5]))
print("notes.json 可迁移：%d 条批注" % len(d.get("notes", [])))
PY

stamp="$(date +%Y%m%d_%H%M%S)"
bak="$dst/_data_backup_$stamp"
mkdir -p "$bak"
cp -a "$dst/data/." "$bak/"
echo "已备份 data/ → $bak"

cp -a "$tpl/app.py" "$tpl/start.sh" "$dst/"
chmod +x "$dst/start.sh"
rm -rf "$dst/static.new"
cp -a "$tpl/static" "$dst/static.new"
rm -rf "$dst/static"
mv "$dst/static.new" "$dst/static"

echo "$tfp" > "$dst/.template_version"
echo "已升级到模板 $tfp（data/ 与 export/ 未动）"

port="$(python3 - "$dst/data/config.json" <<'PY'
import json, sys
try:
    print(json.load(open(sys.argv[1], encoding="utf-8")).get("port", "?"))
except Exception:
    print("?")
PY
)"
cat <<EOF

实例目录：$dst   端口：$port
重启服务让新模板生效（只杀本实例端口上的进程，别用 pkill -f app.py，会误杀其他实例）：
  pid=$(ss -ltnp "sport = :$port" | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2)
  [ -n "${pid:-}" ] && kill "$pid"
  cd "$dst" && setsid bash start.sh > tmp.log 2>&1 &
自测（应输出「全部通过」）：
  python3 $here/verify.py http://127.0.0.1:$port
EOF
