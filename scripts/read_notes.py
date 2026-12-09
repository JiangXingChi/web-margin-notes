#!/usr/bin/env python
"""把批注读成改稿清单。

用法：
  python3 read_notes.py <notes.json> [--all] [--json]

默认只输出「还没回复」的条目（v7.24 起按 reply 是否为空判断，不再看 status），
按段落号排序；--all 含已回复；--json 原样输出。

每条带轮次「第N轮」（v7.25：页面按轮次分两档上色，最新一轮醒目、旧轮淡化），
有 changed 的会列出「改前 → 改后」，方便核对页面标的是哪一处。
"""
import json
import os
import sys

def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 1
    path = argv[1]
    only_open = "--all" not in argv
    raw = "--json" in argv

    data = json.load(open(path, encoding="utf-8"))
    def unreplied(n):
        return not (n.get("reply") or "").strip()

    notes = [n for n in data.get("notes", []) if not only_open or unreplied(n)]
    notes.sort(key=lambda n: (n.get("para") or 0, n.get("offset") or 0))

    if raw:
        json.dump(notes, sys.stdout, ensure_ascii=False, indent=1)
        return 0

    def num(v):                   # round 可能是字符串，比大小前统一成数字
        try:
            return float(v)
        except (TypeError, ValueError):
            return None
    rounds = [num(n.get("round")) for n in data.get("notes", [])]
    rounds = [r for r in rounds if r is not None]
    # 最新轮次要和页面同口径：无批注的改动（changes.json）也算一轮，否则会误报
    chg_path = os.path.join(os.path.dirname(os.path.abspath(path)), "changes.json")
    if os.path.exists(chg_path):
        try:
            rounds += [r for r in (num(c.get("round")) for c in
                                   json.load(open(chg_path, encoding="utf-8")).get("changes", []))
                       if r is not None]
        except (OSError, ValueError):
            pass
    latest = max(rounds) if rounds else None
    head = f"# 改稿清单（{len(notes)} 条，{data.get('doc', '?')}）"
    if latest is not None:
        head += f"\n\n最新轮次：第 {latest:g} 轮（页面里这一轮的改动最醒目）"
    print(head + "\n")
    cur = None
    for n in notes:
        para = n.get("para") or 0
        if para != cur:
            print(f"## {'全文' if para == 0 else 'P%d' % para}\n")
            cur = para
        tags = "·".join(n.get("tags") or []) or "—"
        flag = "（已回复）" if (n.get("reply") or "").strip() else ""
        try:
            rnd = f"（第{float(n['round']):g}轮）" if n.get("round") not in (None, "") else ""
        except (TypeError, ValueError):
            rnd = ""
        print(f"- **{n.get('id')}** ［{tags}］{rnd}{flag}")
        if n.get("quote"):
            print(f"  > 「{n['quote']}」")
        print(f"  {n.get('text', '').strip()}")
        if (n.get("reply") or "").strip():
            print(f"  改：{n['reply'].strip()}")
        if (n.get("changed") or "").strip():
            print(f"  页面定位：{n.get('quote', '')} → {n['changed'].strip()}")
        print()
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv))
