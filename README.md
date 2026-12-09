# web-margin-notes

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Word-style margin comments for any Markdown draft — as a local web page an author can annotate, and a JSON file an AI agent can read and act on.

作者在网页上对着稿子划词写意见（像 Word 的边注）；代理人直接读同一份 `notes.json`，按条改稿、回写回复。Flask + 原生 JS，**无 npm、无构建、无云端依赖**。

![逐段模式](docs/screenshot-focus.png)

## Why

长稿（专著章节、论文、方案、PLAN）改起来最难的不是改，是**记住改到哪了**：

- 划词批注，卡片就地插在被批注的那一句下面（v7 起不再占右侧边注列）；
- 默认**逐段模式**：一屏只有当前段和它自己的批注，`j`/`k` 翻段；
- 段落地图：橙=有批注、灰=已读、深绿=已审阅、青=已回复，点格跳段；
- 高亮配色：暖黄=未回复，浅蓝=已回复（与段落地图一致，便于区分本轮新批注与上轮改动）；
- 行内 `$…$` 与整段 `$$…$$` 都用本地 KaTeX 渲染（带 `\tag` 编号），离线可用；
- 批注锚定用 `quote + prefix + suffix + 段号`，**改稿后仍能定位**（exact → relocated → fuzzy → orphan 四级回退）；
- 代理人改完写一句"改法"，页面绿框显示，回看即知改动落在哪。

## Quick start

```bash
git clone https://github.com/JiangXingChi/web-margin-notes.git
cd web-margin-notes

# 生成一个实例：目标目录、要批注的 md、端口
bash scripts/scaffold.sh ~/my-review ~/docs/chapter1.md 5178
cd ~/my-review && bash start.sh
# 打开 http://127.0.0.1:5178/
```

需要 Python 3 与 Flask（`pip install flask`）。`scaffold.sh` 只复制 `templates/`，不会覆盖已存在的目录。

**已有实例想拿新功能**（实例是模板的静态快照，不随 skill 升级自动更新）：

```bash
# 看是否落后（落后退出码 2）
bash scripts/upgrade.sh ~/my-review --check
# 升级：只换 app.py / static/ / start.sh，data/ 与 export/ 原样保留，并先备份 data/
bash scripts/upgrade.sh ~/my-review
# 之后按该实例端口重启服务，再跑 verify.py
```

## Use as an agent skill

`SKILL.md` 是给 AI 代理人看的操作手册（Pi / Claude Code 等支持 SKILL.md 的运行时可直接加载）。它写明：

- 怎么用一个命令起实例、怎么验收；
- 作者的操作与快捷键；
- `notes.json` 的数据契约；
- 代理人改稿的回环：读「还没回复」的批注 → 改 md → 重建产物 → 写 `reply`（页面据此显示已回复，`status` 只是兼容记号）。

不想用 skill 也行：`templates/` 就是完整可运行的项目，`cp -r` 出去即可。

## What the author does

| 操作 | 效果 |
|---|---|
| 划选正文 | 浮出「＋批注」→ 写意见 → `Ctrl+Enter` |
| 点段号 `P12` | 给整段提意见 |
| `Ctrl+K` | 给整篇提意见（有选区时给选区） |
| `j` / `k` / `↑↓` | 逐段模式翻段 |
| `n` / `p` | 下/上一条批注 |
| `f` | 切换 逐段 ↔ 全文 |
| 打开页面 | 自动跳到第一个未审阅的段（已审阅段不再翻） |
| 每段右上角「☐ 已审阅」/ `m` / 底栏同名按钮 | 点一下变绿 `☑ 已审阅`，记进服务端 `review.json`，下次打开可跳过（再点撤销）；正文改过显示 `↻ 重标审阅` |
| `u` | 跳到第一个未审阅的段（只留快捷键） |
| `✎` / `×` | 编辑 / 删除（v7.24 起没有「标记已处理」，改没改由代理的回复体现） |
| 「导出清单」 | 写 `export/意见清单.md` |
| 「复制全部」 | 全部意见复制到剪贴板 |
| `A−` / `A＋` | 底栏调字号，5% 一档，正文与批注卡同比放缩（记 localStorage） |
| 黄底段落 | 已按批注改过、还没标「已审阅」的段（地图 cell 同色）；标了审阅转绿 |
| 正文底色 | 未回复批注所指文字＝暖黄块＋橙下缘；已回复所指文字＝浅蓝块＋蓝下缘。未标审阅的段里蓝块始终显示，方便回看改过的句子 |
| 「⤢ 放大看」（v7.26） | 图旁按钮，全屏看原图；点图切换适应窗口／原始大小，Esc 关闭 |
| 轮次分层（v7.25） | 最新一轮的改动＝**橙底＋橙红粗下划线＋加粗**；更早轮次＝**灰细下划线、不填色**。统计行右侧有「第 N 轮：最新改动／更早改动」图例 |

## Data contract

`data/notes.json` 是批注的唯一真源，`data/review.json` 是段落审核状态：

`changed`（可选）是改后的新句子：改写会让旧引文找不到，页面靠它把蓝块落到新文本上。`round` 是轮次号，页面按它分两档上色：**最新一轮醒目（橙）、更早轮次淡化（灰细线）**，两档都能看到。

```json
{"doc": "…/chapter1.md", "version": 1,
 "notes": [{"id":"n_c49e2a","para":1,"quote":"渠化、截弯取直与硬质护岸",
            "prefix":"…","suffix":"…","offset":20,"tags":["文字"],
            "text":"这三个词并列太挤，拆成两个短句","status":"open",
            "docHash":"296247d42395","createdAt":"…","updatedAt":"…"}]}
```

- `para` 从 1 起，`0` = 全文意见；`quote` 为空串表示整段/全文意见。
- `status`：`open` / `done`（v7.24 起页面不再显示、也不再切换）；`reply`：代理人写的改法，**页面只看它**；`doneAt`：完成时间。
- 读接口返回重定位后的副本：`para_anchor` / `quote_anchor` / `offset` / `anchor`（`exact` / `relocated` / `fuzzy` / `orphan`），外加轮次判定 `is_latest`（v7.25，是否最新一轮）与兼容字段 `hl`（同 `is_latest`）。最新轮次由后端 `latest_round()` 统算，`notes.json` 与 `changes.json` 都参与——否则「最新一轮只有无批注改动」时会误判上一轮为最新。

段落审阅（v7.4）：作者手动标「这段已看过」，与批注、浏览器本地「已读」都无关：

```json
{"doc": "…/chapter1.md", "paras": {"12": {"hash": "ab12cd34", "at": "2026-11-12T15:13:51"}}}
```

`hash` 是该段正文的 sha1 前 8 位；正文改过 → 回 `stale`，前端画橙色虚线框提醒重看。

## API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/doc` | 段落（含粗体区间）、文献、hash、统计、重定位后的批注 |
| GET | `/api/notes` | 全部批注 |
| POST | `/api/notes` | 新建；带 `id` 则更新 |
| DELETE | `/api/notes/<id>` | 删除 |
| POST | `/api/notes/<id>/status` | 代理回帖：`{"status":"done","reply":"…","changed":"…","round":12}` |
| POST | `/api/review/<para>` | `{"done":true\|false}`，标记/撤销「这段已审阅」 |
| POST | `/api/export` | 写 `export/意见清单.md` |
| GET | `/api/health` | 探活 |

写入为"临时文件 + `os.replace`"，每次写前备份 `notes.json.bak`。只监听 `127.0.0.1`。

## Layout

```
templates/
├── app.py              Flask：切段、批注 CRUD、四级锚点回退、导出
├── static/             index.html / app.js / style.css（原生 JS）
├── start.sh            一条命令起服务
└── data/config.json    manuscript / port / app_title / ref_head
scripts/
├── scaffold.sh         新建实例
├── upgrade.sh          检查/升级已有实例（--check；只换前台，data/ 保留并备份）
├── read_notes.py       notes.json → 改稿清单（--all / --json）
└── verify.py           验收：API + 锚点 + totals 口径 + 段内审阅按钮 + 无残留 **
examples/demo.md        演示用文稿
```

## Differences

同类项目不少（`markupmarkdown`、`mdopen`、`md-review`、`plannotator`、`doc-review-skill`、`glossmd` 等），本项目的取舍是：

- **零构建**：没有 npm/bun/vite，也没有云端账号；
- **单一真源**：人和代理读同一个 JSON，代理写好 `reply` 闭环（页面按 reply 判断已回复），不靠剪贴板中转；
- **改稿后仍能定位**：四级锚点回退；多数同类按行号或内容哈希，改一次就全部失效；
- **三粒度**：选区／整段／全文；
- **段落级审阅标记**：作者标过的段落服务端记住，下次打开可跳过；正文改过自动转「过期」。

没做：回复线程、多人协作、track changes、导出 docx、MCP。

## Version notes

- **v7.27** — 实例可升级：新增 `scripts/upgrade.sh`（`--check` 比对 `app.py`+`start.sh`+`static/` 指纹，`--check` 落后退出码 2；升级只替换前台文件，`data/`（notes/config/review/changes）与 `export/` 保留，并先备份到实例根 `_data_backup_<时间戳>/`，升级前校验 notes.json 可解析且每条有 quote）。起因：`scaffold.sh` 是模板的**静态快照**，实例不会随 skill 升级而更新（「已审阅」按钮 v7.4、「轮次分层」v7.25 都不会进入旧实例），旧实例会静默停在旧版；`SKILL.md` 的 Procedure 步骤 2 与「版本与升级」章节已写入「已有实例先 `--check`」。
- **v7.26** — 图片可放大看：图片段新增「⤢ 放大看」，全屏灯箱显示原图，点图在「适应窗口／原始大小」之间切换，`Esc` 或点背景关闭；不改动「点图提意见」的原有交互。
- **v7.25** — 轮次分层：正文改动按 `round` 分两档上色，**最新一轮＝橙底＋橙红粗下划线＋加粗**，**更早轮次＝灰细下划线无底色**（v7.19 的「只标最新一轮」其实没做到，这次补齐）；`changeLine` 最新的改动行排在最上并加「最新」徽章；统计行加「第 N 轮」图例；段落地图给最新一轮改过的段加 title 提示；批注卡头部加「第 N 轮」徽章，最新轮卡片不淡化。口径与配套：`/api/doc` 每条批注带 `is_latest`，后端 `latest_round()` 把 `notes.json` 与 `changes.json` 一起算（旧版只算批注）；`round` 允许是字符串，前后端都先数值化；配色改用 CSS 变量，暗色模式可读；`read_notes.py` 与 `export/意见清单.md` 都标出「第 N 轮」；段落内联卡片这条渲染路径也带上 `round`（否则标回蓝色）；顺手修暗色下 `.para.revised` 用死白底、窄屏底栏「带上下段」与 `A＋` 竖排折行。
- **v7.24** — 批注去掉「已处理」状态：卡片只留 ✎ 编辑 / × 删除，页面按「有没有 `reply`」判断已回复（`totals.open/done`、高亮、导出同口径）；筛选改为 `未回复／全部／已回复／失效`；每段右上角新增「☐ 已审阅」（与底栏共用 `toggleReview`，float 定位不压字）。

- **v7.9** — 行内公式与卡片引文也走 KaTeX；选区偏移用 `indexOf` 回退。
- **v7.8** — 行间公式用 KaTeX 渲染（vendored，离线可用），公式段只支持整段意见。
- **v7.7** — 缺陷修复：筛选后重画正文、失效段批注兜底显示、已读计数按现存段统计、stale 标记可一键重审、空稿/缺文件/坏 `review.json` 容错、导出含未审段落、`start.sh` 去掉写死解释器路径。
- **v7.6** — 段落审完改成小方框（`☐`→`☑ 已审`），不再用「标为已改」字样。
- **v7.5** — 进入页面自动跳过已标「已改」的段，落在第一个待审段；保存批注后的刷新不跳走。
- **v7.4** — 段落审核标记：`data/review.json`、`POST /api/review/<para>`、快捷键 `m`/`u`、地图实心绿与「已审 n/总数」，`verify.py` 增加一致性检查。
- **v7.3** — 行内批注卡片、图片/表格/小标题渲染、锚点定位修正、逐段模式为默认。
- **v7** — 批注卡片就地插在句下，取消右侧边注列。

## License

[MIT](LICENSE) © 2026 JiangXingChi

可自由使用、修改、分发、商用；保留版权声明与许可证文本即可。
