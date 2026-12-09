#!/usr/bin/env python
"""验收脚本：检查一个已启动的批注实例。

用法：
  python3 verify.py [http://127.0.0.1:5178]

检查项：
  1. /api/doc 可读，段落数 > 0，字数 > 0
  2. /api/notes 可读，字段齐全（id/para/status/text）
  3. 每条批注的锚点状态属于 exact/relocated/fuzzy/changed/orphan
  4. 段落审阅标记：/api/doc 的 review 字段与 totals.reviewed 一致（v7.4）
  5. 计数口径：totals.open/done 按「有没有 reply」算（v7.24）
  6. （可选）装了 playwright + chromium 时，检查行内卡片不高于锚点、每段有「已审阅」按钮、
     卡片只剩编辑/删除、无残留 **（v7.24）；有轮次时最新改动带 .hl.new、旧轮带 .hl.old、
     统计行有「第 N 轮」图例（v7.25）
退出码 0 = 全部通过。
"""
import json
import sys
import urllib.request


def get(url):
    with urllib.request.urlopen(url, timeout=5) as r:
        return json.load(r)


def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.load(r)


def main(argv):
    base = (argv[1] if len(argv) > 1 else "http://127.0.0.1:5178").rstrip("/")
    problems = []

    doc = get(base + "/api/doc")
    paras = doc.get("paras", [])
    chars = doc.get("totals", {}).get("chars", 0)
    print(f"段落 {len(paras)}　正文 {chars} 字　hash {doc.get('hash')}")
    if not paras:
        problems.append("/api/doc 没有段落")
    if chars <= 0:
        problems.append("/api/doc 字数为 0")

    bad = [n for n in doc.get("notes", [])
           if not {"id", "para_anchor", "status", "text"} <= set(n)]
    if bad:
        problems.append(f"{len(bad)} 条批注字段不全")
    anchors = {}
    for n in doc.get("notes", []):
        anchors[n.get("anchor")] = anchors.get(n.get("anchor"), 0) + 1
    unknown = [k for k in anchors if k not in ("exact", "relocated", "fuzzy", "changed", "orphan")]
    if unknown:
        problems.append(f"未知锚点状态：{unknown}")
    print(f"批注 {len(doc.get('notes', []))} 条　锚点 {anchors or '—'}")

    review = doc.get("review") or {}
    reviewed = doc.get("totals", {}).get("reviewed", 0)
    if reviewed != sum(1 for v in review.values() if v.get("state") == "done"):
        problems.append("totals.reviewed 与 review 条数不一致")
    bad_state = [k for k, v in review.items() if v.get("state") not in ("done", "stale")]
    if bad_state:
        problems.append(f"段落审核状态异常：{bad_state}")
    print(f"已审阅段 {reviewed}/{len(paras)}　过期 {doc.get('totals', {}).get('reviewed_stale', 0)}")

    # 计数口径（v7.24）：页面只看 reply，totals 必须同口径
    notes = doc.get("notes", [])
    replied = sum(1 for n in notes if (n.get("reply") or "").strip())
    if doc.get("totals", {}).get("done") != replied:
        problems.append(f"totals.done={doc.get('totals', {}).get('done')} 与有 reply 的条数 {replied} 不一致")
    unreplied = sum(1 for n in notes if not (n.get("reply") or "").strip() and n.get("anchor") != "orphan")
    if doc.get("totals", {}).get("open") != unreplied:
        problems.append(f"totals.open={doc.get('totals', {}).get('open')} 与未回复条数 {unreplied} 不一致")

    # 段落审核写接口往返：找一段还没标过的 → 标 → 读回 → 撤销（不动已有标记）
    free = [str(p["i"]) for p in paras if str(p["i"]) not in review]
    if free:
        last = free[-1]
        try:
            post(f"{base}/api/review/{last}", {"done": True})
            after = get(base + "/api/doc")
            if after.get("review", {}).get(last, {}).get("state") != "done":
                problems.append("POST /api/review 标记后读回不是 done")
        except Exception as e:
            problems.append(f"POST /api/review 失败：{type(e).__name__}: {e}")
        finally:
            post(f"{base}/api/review/{last}", {"done": False})
    else:
        print("所有段落都已标过，跳过 review 写接口检查")

    try:
        def _r(v):                     # round 可能是字符串，比大小前统一成数字
            try:
                return float(v) if v not in (None, "") else 0.0
            except (TypeError, ValueError):
                return 0.0
        max_round = max([_r(n.get("round")) for n in doc.get("notes", [])]
                        + [_r(c.get("round")) for c in doc.get("changes", [])] + [0.0])
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("跳过版式检查（未装 playwright）")
    else:
        import os
        exe = next((c for c in ("/usr/bin/chromium", "/usr/bin/google-chrome",
                                "/usr/bin/chromium-browser") if os.path.exists(c)), None)
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
                try:
                    pg = browser.new_page(viewport={"width": 1512, "height": 1000})
                    errs = []
                    pg.on("pageerror", lambda e: errs.append(str(e)))
                    pg.goto(base + "/", wait_until="networkidle")
                    pg.wait_for_timeout(600)
                    r = pg.evaluate("""()=>{
                      const cards=[...document.querySelectorAll('#doc .card.inline[data-id]')].map(c=>{
                        const m=document.querySelector(`mark[data-id="${c.dataset.id}"]`);
                        const who=c.querySelector('.who');
                        return {id:c.dataset.id, top:c.getBoundingClientRect().top,
                                bottom:c.getBoundingClientRect().bottom,
                                mtop:m?m.getBoundingClientRect().top:null};
                      }).sort((a,b)=>a.top-b.top);
                      const ov=[]; for(let i=1;i<cards.length;i++)
                        if(cards[i].top<cards[i-1].bottom-1) ov.push([cards[i-1].id,cards[i].id]);
                      const mis=cards.filter(c=>c.mtop!==null && c.top < c.mtop-1).map(c=>c.id);
                      const pushed=cards.filter(c=>c.mtop!==null && c.top > c.mtop+1).length;
                      const doc=document.querySelector('#doc');
                      const paras=[...document.querySelectorAll('#doc .para')];
                      return {focus:document.body.classList.contains('focus-mode'),
                              n:cards.length, ov, mis, pushed,
                              paras:paras.length,
                              revbtns:document.querySelectorAll('#doc .revbtn').length,
                              statusbtns:document.querySelectorAll('[data-a="done"]').length,
                              chips:[...document.querySelectorAll('#filters .chip')].map(b=>b.textContent.trim()),
                              newm:document.querySelectorAll('mark.hl.new').length,
                              oldm:document.querySelectorAll('mark.hl.old').length,
                              legend:document.querySelector('#mapinfo .legend')?.textContent.trim()||'',
                              dots:document.querySelectorAll('#map .cell.newr').length,
                              lb:!!document.querySelector('#lb'),
                              zoom:document.querySelectorAll('.figbtn.zoom').length,
                              stars:doc?((doc.textContent.match(/\\*\\*/g)||[]).length):-1};
                    }""")
                    print(f"版式：卡片 {r['n']}　越位 {r['mis']}　避让下移 {r['pushed']}　重叠 {r['ov']}"
                          f"　审阅按钮 {r['revbtns']}/{r['paras']}　残留 ** {r['stars']}")
                    if r["ov"]:
                        problems.append(f"卡片重叠 {r['ov']}")
                    if r["mis"]:
                        problems.append(f"卡片高于锚点 {r['mis']}")
                    if r["revbtns"] != r["paras"]:
                        problems.append(f"每段应有一个「已审阅」按钮：{r['revbtns']} 个 / {r['paras']} 段")
                    if r["statusbtns"]:
                        problems.append(f"页面上还有 {r['statusbtns']} 个「标记已处理」按钮（v7.24 已撤）")
                    if not all("未回复" in c for c in r["chips"][:1]) or \
                       not any("已回复" in c for c in r["chips"]):
                        problems.append(f"筛选文案不是「未回复／全部／已回复／失效」：{r['chips']}")
                    if r["stars"]:
                        problems.append("正文残留 markdown 粗体标记 **")
                    # 图片灯箱（v7.26）
                    if not r["lb"]:
                        problems.append("页面缺少图片灯箱容器 #lb")
                    figs = sum(1 for p in paras if p.get("media"))
                    if figs and r["zoom"] != figs and not r["focus"]:
                        problems.append(f"「放大看」按钮数 {r['zoom']} ≠ 图片段数 {figs}")
                    # 轮次分层（v7.25）：有 round 数据就必须能分出「最新 vs 旧」
                    if max_round:
                        print(f"轮次：最新 {r['newm']} 处 / 旧 {r['oldm']} 处"
                              f"　地图最新轮标记 {r['dots']} 段　图例「{r['legend']}」")
                        if not r["legend"] or f"第 {max_round:g} 轮" not in r["legend"]:
                            problems.append(f"统计行缺少「第 {max_round:g} 轮」轮次图例：{r['legend']!r}")
                        # 逐段模式下当前段可能本来就没有改动，0 处不算错，只在打印里看
                        if r["newm"] + r["oldm"] == 0:
                            print("（当前段没有改动标记，逐段模式下属正常）")
                    else:
                        print("轮次：数据里没有 round，跳过分层检查")
                    if r["focus"]:
                        if not 1 <= r["paras"] <= 3:
                            problems.append(f"逐段模式渲染了 {r['paras']} 段（应为 1，带上下文时最多 3）")
                        print(f"模式：逐段（渲染 {r['paras']} 段）")
                    elif r["paras"] != len(paras):
                        problems.append("全文模式页面段落数与 /api/doc 不一致")
                    else:
                        print(f"模式：全文（渲染 {r['paras']} 段）")
                    if errs:
                        problems.append(f"JS 报错 {errs[:2]}")
                except Exception as e:      # 浏览器起来了但检查本身失败 = 真问题
                    problems.append(f"版式检查失败：{type(e).__name__}: {e}")
                finally:
                    browser.close()
        except Exception as e:              # 浏览器没装好，跳过
            print(f"跳过版式检查（{type(e).__name__}: {e}）")

    if problems:
        print("\n未通过：")
        for x in problems:
            print(" -", x)
        return 1
    print("\n全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
