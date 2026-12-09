---
name: "web-margin-notes"
description: "生成可复用的「Word 式边注」批注网页（Flask + 原生 JS，无 npm），指向任意 markdown 文稿：作者划词写意见，代理人读 notes.json 逐条改稿并回写回复；批注卡片只有编辑/删除（无「已处理」状态），段落右上角可自己标「已审阅」。触发语：做一个批注/标注工具、让作者在稿子上划词提意见、Word 里那种边注、批注后按意见改稿、标已审阅、下次别再让我看这些段、annotate a markdown draft with margin comments、mark paragraphs as reviewed、read annotation feedback and revise。"
version: 7.27
license: MIT
created: "2026-11-02"
updated: "2026-12-09"
---
## When to Use

作者需要在长篇 markdown（专著章节、论文、方案、PLAN）上逐句提修改意见，而代理人要能直接读到这些意见并按条改稿时使用。

典型信号：

- "我要对着稿子提意见"／"能不能划词批注"／"像 Word 一样在右边写修改意见"
- "批注完你来改"／"按我的批注改稿"
- annotate a markdown draft with margin comments, then revise from the feedback

不适用：需要在线协同编辑正文（用 docx/Google Docs）、需要 track changes 双栏对照、需要多人账号体系。

## Procedure

1. 确认文稿路径与端口：一份 markdown，一个未被占用的本地端口（默认 5178，多实例依次 5179/5180）。
2. 生成实例：`bash scripts/scaffold.sh <目标目录> <文稿.md> [端口]`。脚本复制 `templates/`、写好 `data/config.json` 与空的 `data/notes.json`，不覆盖已存在目录。**已有实例先用 `bash scripts/upgrade.sh <实例目录> --check` 看是否落后**（见「版本与升级」），落后就升级再开新一轮。
3. 起服务：`cd <目标目录> && bash start.sh`（或 `setsid python app.py > tmp.log 2>&1 &`）。只监听 127.0.0.1。
4. 自测：`python3 scripts/verify.py http://127.0.0.1:<端口>`，应输出「全部通过」（段落数、字数、锚点状态、`totals` 与 `reply` 同口径、行内卡片不高于锚点、每段一个「已审阅」按钮、无残留 `**`、无 JS 报错；有 `round` 时还要有「最新 N 处 / 旧 M 处」与轮次图例——v7.25）。
5. 交付给作者，说明操作：划词 →「＋批注」→ `Ctrl+Enter`；点段号提段落意见；顶栏「＋ 全文意见」提整篇意见；**打开页面会自动跳到第一个没审阅的段**；**「☐ 已审阅」有两个入口（v7.24）：每段右上角一个（全篇/逐段都看得见，hover 时加深，点一下变绿 `☑ 已审阅`）、底栏中间一个（快捷键 `m`）；正文改过则显示 `↻ 重标审阅`**，段落地图变绿、地图下方统计行显示「已审 n/总数」。底栏只有 `◀ P1/24 ▶` 翻段（42×32 的三角键，好点）、`☐ 已审阅`、`A− A＋` 字号（5% 一档，正文与批注卡同比放缩，记 localStorage，范围 0.8—1.5）和「带上下段」勾选；键盘 `n`/`p`（下/上一条批注）、`m`（已审阅）、`u`（跳到第一个未审阅段）。**批注卡片只有 ✎ 编辑与 × 删除，没有「标记已处理」**（v7.24 撤掉，状态改由「有没有 `reply`」推断）：作者提的意见一直留到他自己删。**图可直接批**：`![](path)` 段落渲染为图片，点图或「＋ 图意见」建段落级意见（`quote=""`）；**图旁另有「⤢ 放大看」**（v7.26）：全屏灯箱看细节，点图切「适应窗口／原始大小」，`Esc` 或点背景关闭——高清图（如 600 dpi 的三面板概念图）在页面里只有几百像素宽，作者不放大根本看不清；`|` 表格渲染为三线表，单元格内仍可划词。**默认就是逐段模式**：打开只显示当前这一段和它自己的批注（默认不带上下段，可用底栏勾选临时带上下文），`j`/`k`/`↑↓` 翻段，`n`/`p` 跳到下/上一条批注，顶栏「全文」/`f` 切回全篇（选择记在 localStorage）；顶栏下的一排格子是段落地图（橙=有批注、灰=已读、深绿=已审阅、青=已回复），点格跳段。正文高亮：**未回复＝暖黄底＋下缘橙条**，**已回复＝浅蓝底＋下缘蓝条**；**轮次分层（v7.25）**：最新一轮（`max(round)`）的改动＝**实心橙底＋橙红粗下划线＋加粗**，更早轮次＝**灰细下划线、无底色**——作者一眼看出「这次改了什么」，不再一片同色；统计行右侧跟着显示「第 N 轮：最新改动／更早改动」图例，段落地图里最新一轮改过的段格 title 会多一句「最新一轮改过」（鼠标悬停可见，不占视觉），批注卡头部有「第 N 轮」小徽章（最新轮为橙底并取消卡片的淡化）；**段落已审阅＝左侧绿边**；**已回复但作者还没标审阅的段（v7.14 起）＝淡米底＋左侧橙边，地图同色**，标审阅后转绿。段落地图：橙＝有批注、青＝已回复、橙黄框＝已回复未审、深绿＝已审阅。**批注卡片就地插在「被批注那一句」的下一行**（v7 起不再有右侧边注列），编辑器也在划词处浮出。
   - 起跳段：`http://127.0.0.1:<端口>/#p12` 可直接落在第 12 段；不加锚点时按「上次停留 → 最新批注所在段 → 第一个未审阅段」选，浏览器记 `wmn:cur:<文稿路径>`（只是"翻到哪"，不代替作者的「已审阅」）。
6. 读批注：`python3 scripts/read_notes.py <实例>/data/notes.json`（默认只出**还没回复**的条目——v7.24 起按 `reply` 是否为空判断，不再看 `status`；`--all` 含已回复，`--json` 原样输出）。
7. 改稿：只改文稿源文件；改完跑该项目自己的构建（如 docx/pdf 重建），再把处理过的条目 `status` 置 `done`（**页面上已经没有这个按钮了，`done` 现在只是代理侧的「已回复」记号**，前端一律用「有没有 `reply`」判断），写 `reply` 一句话说明"改成了什么"，并**把改后的新句子原样放进 `changed`，并带上轮次号 `round`**——`POST /api/notes/<id>/status {"status":"done","reply":"…","changed":"改后的整句","round":12}`。原引文在改写后必然找不到，`changed` 让页面在新文本里重新定位（v7.18）；`round` 决定正文怎么标色（v7.25）：**最大轮次＝橙底＋橙红粗线＋加粗**，更早轮次＝**灰细线不填色**——作者一眼看出「这次改了什么」，又不至于看不到前几轮改过的地方（旧版只标最新一轮，作者反而分不清哪次改的）。页面用绿框显示 `reply`。**没有批注可挂的改动**（全文统一用词、为对齐批注而连带改的邻段）不要只改文件，要 `POST /api/changes` 登记 `para`／`before`／`after`／`round`／`why`，否则作者定位不到。
8. 回环：作者 `F5` 刷新，批注按 `quote + prefix + suffix` 自动重定位；`orphan` 条目必须人工确认，不许静默丢弃。

## 版本与升级（v7.27）

- 实例是模板的**静态快照**：`scaffold.sh` 把 `templates/` 一次性拷进实例目录。之后 skill 升级（「已审阅」按钮 v7.4、轮次标色 v7.25 等）**不会自动进入已建实例**——这是有意的：批注进行到一半换前端，作者正在看的稿子会突然变样；代价是旧实例永远停在旧版，要新功能得手动升级。
- 判版本：`bash scripts/upgrade.sh <实例目录> --check`（比对 `app.py`+`start.sh`+`static/` 的指纹；落后时退出码 2，已最新时 0）。开新一轮批注前先跑一次。
- 升级：`bash scripts/upgrade.sh <实例目录>`——只替换 `app.py`、`start.sh`、`static/`，`data/`（notes/config/review/changes）与 `export/` 原样保留；升级前自动把 data/ 备份到实例根 `_data_backup_<时间戳>/`，并先校验 notes.json 可解析、每条有 quote。
- 重启：按提示只杀该实例**端口**上的进程（`ss -ltnp "sport = :<port>"`），别用 `pkill -f app.py`，会误杀同机其他实例。重启后跑 `verify.py`，应「全部通过」。
- 报告体系：升级后在回复里写明模板指纹（如 `b585cf0c6122`），下次 `--check` 一眼看出是否又落后。

## 段落已审阅（v7.4，v7.24 加段内按钮）

`data/review.json` 存作者手动标的"这段看过了"，与批注无关、与 localStorage 的「已读」也无关：

```json
{"doc": "…/稿子.md", "paras": {"12": {"hash": "ab12cd34", "at": "2026-11-12T15:13:51"}}}
```

- 写入：`POST /api/review/<para>`，body `{"done": true|false}`；`/api/doc` 回 `review` 与 `totals.reviewed`。
- 每个段落在解析时算 `phash`（正文 sha1 前 8 位）。存的 hash 与当前不一致 → 该段标 `stale`（正文改过，需重看），地图上画虚线橙框。
- 前端（v7.24）：**每段右上角**一个 `.revbtn`（`☐ 已审阅` → `☑ 已审阅`，正文改过显示 `↻ 重标审阅`，hover 才加深、平时半透明），底栏同名按钮仍在，两处共用 `toggleReview(i)`；`m` 切换当前段，`u` 跳下一个未审段，地图 `.cell.rev` 实心绿。按钮用 `float:right` 而非绝对定位——绝对定位会压住首行文字。
- 用途：作者不必每次从头翻。**这枚标记只能作者自己点**——代理人改完稿不要替他标「已审阅」，否则作者以为那段已经看过；代理人只写 `reply`/`changed`，段落状态由作者决定。
- **筛选必须重画正文**：v7 起批注卡片随 `renderDoc()` 生成，`renderCards()` 是空函数；改 `state.filter` 后要 `renderDoc()`，否则点了「失效/已回复」什么都不变。
- **进入即跳过**：`reload()` 首次加载时按 `firstUnreviewed()` 选起跳段（全标完则退到未读段/首段），底部提示「已跳过 n 段已审阅，从 P# 继续」。注意只在首次加载做，保存批注后的 `reload()` 不能跳走。

## 公式渲染（v7.9）

KaTeX 随模板自带（`templates/static/vendor/katex/`，约 0.6 MB，离线可用）：

- 行内 `$…$` 在当前段就地渲染；选区偏移按 `indexOf` 回退到原文，普通句子仍能精确锚定，跨公式的选区会降级成 orphan（有提示）；
- 整段 `$$…$$` 渲染成公式，`\tag{12-1a}` 编号照常显示；原文放隐藏的 `.ptext.mathsrc`。公式是 KaTeX 渲染出来的，查不回原文偏移，所以**选公式只给整段意见**（v7.20 起划公式也弹按钮，标签写「＋ 本段意见」，编辑器头标 `P# · 公式（整段）`；此前选公式静默无按钮，作者以为坏了）；
- 批注卡片引文里的 `$…$` 也渲染，不再露出 TeX。

## 图题/图注（v7.23）

图片段落里紧跟的 `<center>…</center>` 行（`Fig. 3　标题` + 说明文字）会被解析成 `caps` 数组，
在页面里逐行居中显示、第一行加粗，**每一行都是一个独立的划词锚点**：

- `app.py`：`<center>…</center>` 逐块去标签（`<b>`→`**` 交给 `strip_bold`），图片段后的剩余行进 `caps`；
  整段只有居中行时 `center=true`（Abstract 这类标签整段居中）。
- `app.js`：图段先放一个隐藏的 `.ptext.mediasrc`（图片 markdown 行 + `\n`），每个图注行再包一层
  `<span class="ptext">`。各 `.ptext` 依序拼接必须**等于** `p.text`，否则图注里的批注偏移会整体错位。
- 行尾那个 `\n` 只用于偏移对齐，靠 `.figcap .ptext{white-space:normal}` 抵消 `pre-wrap` 的假换行。
- 图注里的批注用 `highlightCaption(text, paraNo, base)` 画：`base` 是该行在 `p.text` 里的起始偏移。

**自测**：`chromium --headless=new --dump-dom <url>` 看 `figcap`/`mediasrc` 是否都在，
再把某条图注批注 POST 上去、确认 `<mark class="hl">` 落在图注句子里、`anchor=exact`。

## Pitfalls

- **图片路径相对 `media_root`**：`![](figures/x.png)` 由 `/media/<path>` 供给，根目录取 `config.json` 的 `media_root`（默认是文稿所在目录）。文稿若是从 `sections/` 合并到另一个目录的快照，`media_root` 必须指回源项目目录，否则图片 404。外部 http(s) 链接直接引用，不走本路由。
- **表格对齐语法在批注网页里不生效**：md 的 `:--:`／`:--`／`--:` 列对齐标记 `tableEl()` 不解析，模板 CSS 又写死 `.mdtable th,td{text-align:left}`，网页预览恒为左对齐——作者提「居中/对齐」类批注后，在网页上永远看不出效果，只会以为改稿没生效。处理：① 向作者说明网页预览与正式渲染（打印/Typora）的差异；② 作者若要在网页上确认，给该实例 `static/style.css` 的 `.mdtable th,td` 打补丁（如 `text-align:center`）；不要改全局模板的默认对齐——对齐风格是文稿的事，工具不预设。
- **图片/表格段不改 `text`**：只用 `figure`／`table` 标记交给前端渲染，段落文本保持原 markdown。若把 `![](a.png)` 删成空串，段号与偏移全乱，已有批注集体降级。
- **表格渲染后必须反查偏移**：DOM 里没有 `|`，`ptext.textContent` 与原文不同。`selectionInfo()` 发现 `text` 在原 markdown 的该偏移处对不上时，用 `indexOf` 反查一次再算 prefix/suffix，否则引文写入即错位。
- **orphan 批注不许画高亮**：`relocate()` 定位失败时 `offset` 常回落到 0，前端若照画，十几条失效批注会在段首叠成一大片绿，把新加的黄批注整片盖住，作者只会说「黄色看不见」。`highlightFragment()` 必须过滤 `anchor === "orphan"`，`scrollToAnchor()` 同时回退到段落。
- **轮次只能有一个算法**（v7.25）：「最新一轮」必须同时看 `notes.json` 与 `changes.json`——若只按批注算，最新一轮只有「无批注改动」时（统一用词这种最常见）就会把上一轮当最新，正文一橙一灰全标错。后端 `latest_round(data, changes)` 统算（`changes` 必须显式传入——`load_notes()` 里没有 changes 字段，漏了就等于退回只看批注）、前端 `maxRound()` 只做展示，两边都带 `round` 数值化（可能是字符串，别直接 `max()`）。
- **status 与 reply 不能两套口径**（v7.24）：页面只看 `reply` 判「已回复」，后端 `decorate()` 的 `hl`、`totals.open/done`、`api_export()` 也必须走同一个 `is_fixed(n)`，否则会出现「页面说已回复、导出清单说未回复」「回复了却不标蓝」这类鬼现象。写新逻辑一律调 `is_fixed()`，别再直接比 `n["status"] == "done"`。
- **两种状态不要共用背景色**：未回复若也用底色，会和已回复的绿底在同一段里互相遮盖，作者分不清哪条还没回。约定：未回复＝`color:var(--accent)` ＋加粗，已回复＝`background:var(--hl-done)`；`.hl.on` 只做加深，不换通道。
- **嵌套 `<mark>` 的层次别排反**：`renderRich()` 逐个包裹，最后包的在最外层（父元素），父元素的背景画在子元素下面。想「范围小的批注颜色压在上面」，就得按范围**升序**包；同范围时让 `open` 先包，新批注才不会被旧的 `done` 盖住。
- **小标题要在解析期就去 `#`**：`## 摘要` 若原样进段落，页面会把 `##` 当正文显示，选区和偏移也会带上井号。`parse_doc()` 先剥 `^#{1,6}\s+` 再算 `text`，级别放 `head` 字段给前端做字号。
- **Markdown 粗体必须先去标记**：`**词**` 原样渲染会露星号，且 DOM 偏移与引文对不上。`app.py` 的 `strip_bold()` 返回纯文本 + `bold` 区间，前后端统一用去标记文本算偏移。
- **别用 `data-top=1e9` 表示"排到最底"**（历史：v7 前边注列还在时）：浏览器会钳制成 33554432px，页面高度爆炸。`layoutCards()` 按 `(是否全文意见, top)` 两级排序。
- **编辑批注时传 `para_anchor`/`quote_anchor`**，不能传 `para`/`quote`——后者是原始字段，传错会把句级批注写成全文批注。
- **图题/图注必须各自是一个 `.ptext` 锚点**：若把 `p.caps` 用 `div.figcap` + `textContent` 直接画（实例里加过的图注渲染就是这样），选中图注时 `selectionInfo()` 找不到 `.ptext` → 不弹「＋批注」，作者以为坏了。做法：① 每行图注包一层 `<span class="ptext">`；② 图片 markdown 那几行放进隐藏的 `.ptext.mediasrc`（`display:none`，内容含分隔用的 `\n`），这样各 `.ptext` 的 textContent 依序拼起来才等于 `p.text`，偏移才对得上；③ 图注 span 用 `.doc .para .figcap .ptext{white-space:normal}` 抵消 `pre-wrap` 带来的假换行；④ 高亮要按「整段偏移 − 该行在图注里的起始偏移」换算，写完用无头 chromium `--dump-dom` 核对「各 ptext 拼接 == /api/doc 的 text」。
- **反引号里的 `**` 会被当成粗体吃掉**：图注写 `` `**` `` 渲染出来只剩空串，星号含义全丢。锚点算法与 `strip_bold` 都以解析后的 `text` 为准，改解析会作废全部已有批注——别改解析，改写文案（如「图中星号依次表示 P < 0.05、< 0.01 与 < 0.001」）。
- **改完服务代码必须重启**：`fuser -k <端口>/tcp` 后再起，否则测到的还是旧逻辑；静态文件走缓存时 `Ctrl+Shift+R`。
- **行内公式别改 DOM 文本结构**：KaTeX 会把 `$…$` 换成自己的 span，正文偏移只能靠 `indexOf` 兜底；`highlightFragment` 仍按原文算，别拿渲染后的 `textContent` 做锚点。
- **公式段别删原文**：`.mathbox` 只是渲染层，隐藏的 `.mathsrc` 必须保留原 TeX，否则 `offset` 全乱；KaTeX 只对「整段是 $$…$$」生效，别对行内 `$…$` 用，否则选区偏移算不准。
- **`start.sh` 不要写死解释器**：用 `${PYTHON:-python3}`，别把某台机器的 conda 路径带进模板。
- **起跳位置不能靠 localStorage**：`已读` 是浏览器本地的浏览痕迹，不等于"改完了"；进入页面要按服务端 `review.json` 选段，否则换机器就又把已改段翻一遍。
- **「已审阅」不能存 localStorage**：已读进度是按浏览器的，换机器/换浏览器就丢；标「看过了」必须落 `data/review.json`，作者才敢关页面。
- **审阅标记要带段落哈希**：只存段号，正文一改就对不上；存 `phash` 并回 `stale`，否则作者以为看过、其实那段已经变了。
- **字数口径要说明**：`/api/doc` 的 `chars` 不含标题行，构建脚本打印的含标题，差值等于标题字数，属正常。
- **重叠批注要嵌套渲染**：同段两条批注的区间可能相交，`renderRich()` 先按边界切段、每条覆盖该段的批注由外到内嵌套 `<mark>`，否则后一条没有高亮、用户找不到锚点。
- **同一个词一段里出现多次时，`relocate()` 不能只用 `text.find(quote)`**：那样所有「候选」都被吸到第一次出现的位置，前端算得再对也没用。必须「存下的 offset → 前后文 prefix/suffix → find() 兜底」三级消歧（`_find_quote()`）。
- **段落被行内卡片切段后，选区偏移要按整段累加**：`selectionInfo()` 若用 `ptext.textContent` 取长度，偏移只是当前片段的，写进库就整体错位，卡片自然跑到别的句子下面。要遍历该段所有 `.ptext` 依次累加。
- **改锚点不能走 `/api/notes` 的编辑分支**：带 `id` 的 POST 只更新 `text`/`tags`，`offset`/`prefix`/`suffix` 一律忽略。要挪锚点只能直接改 `data/notes.json`。
- **表格段与标题段不能按句切**：`p.table`／`p.head` 走整块渲染分支，若只画文本不补卡片，作者在这些段落里划的词就会「点了保存却什么都没出现」。整块渲染完必须把该段所有 inline 批注依次 append 上去。
- **偏移越界的高亮要夹紧不能丢**：`offset + quote.length > 段长` 时若直接 `filter` 掉，卡片会连高亮一起消失。先 `e = min(e, 段长)` 再判断，并在段末加一道「未渲染兜底」，保证任何可见批注至少以卡片形式出现一次。
- **切点取「最近的分隔符」而不是「句末」**：只按句号切，标句中一个词时卡片会落到两三行之外，作者会说「不在对应句子下面」。现用 `cutPoint()`：在引文之后找第一个 `，、；：`，比句末近就用它，整句没有分隔符才退到 `sentenceEnd()`。代价是卡片插进句子中间、后文另起一段，这是为了贴近被批注的词。
- **遗留的 `!important` 会压过内联样式**：老版响应式规则里的 `.card{position:static!important}` 会让 `element.style.position="fixed"` 失效（`cssText` 看着对，`getComputedStyle` 仍是 static），表现是编辑器跑到页面最底部。改版式时先清掉旧媒体查询里的 `!important`。
- **别把"下移"判成错位**：两条批注靠得近时后一条必然被推下去，判据应是"卡片不得高于锚点"。
- **grid 拉伸会让高度自锁**（历史：v7 前两列 grid 时代）：边注列 `min-height` 撑高后正文列被 stretch 同高，再拿 `docEl.offsetHeight` 回填 `min-height` 会逐轮放大（实测 970 → 4413px）。现在 `.layout` 是单栏 block、`#margin{display:none}`，别把边注列加回来。
- **默认视图要是逐段**：作者面对长稿打开就看见 24 段会直接放弃；`state.mode` 默认 `focus`，末次选择写 `localStorage`。
- **本地工具必须禁缓存**：`after_request` 给 `/` 与 `/s/*` 加 `Cache-Control: no-store`，否则改了前端作者刷新看不到。
- **不要写回稿件目录**：工具只读 markdown，所有写入限制在实例的 `data/` 与 `export/`。

### 代理人协作纪律（2026-11 复盘）

- **作者说「图／这段啰嗦」先确认再动手**：回一句「删掉、重画，还是换种讲法；这张图只讲哪一句话」能省掉几轮返工。正文已把话说尽的图，直接建议删，不要连画多版。
- **改口要重发 status**：作者先要改、后改口要删时，重发 `POST /api/notes/<id>/status` 把 `reply` 换成最终做法，否则批注上挂着上一版说明。
- **跨半章／动编号先列影响清单**：删一张图会牵动其余图号、别人的半章、生成脚本与待回填的分节稿；先贴清单等一句「可以」再执行。
- **多处重编号用占位符三步替换**：`A→@T`、`B→A`、`@T→B`，改前备份、改后 `grep -c` 校验；顺序 replace 会互相吞号。
- **批注模式只跑小循环**：一条批注→一处改动→回帖→一行进度；探索性渲染放 `tmp/`，连续 10 分钟无回报必报一句。
- **改 SKILL.md 用 git 兜底**：`skill_manage` 的 `patch` 是**整节替换**，不是追加；改前确认工作区干净（或先 `git stash`），改后 `git diff` 复核原有条目仍在。

## Verification

- `scripts/verify.py <base_url>` 退出码 0 且打印「全部通过」。
- 图片可见：`curl -s -o /dev/null -w '%{http_code}' <base>/media/<fig>` 得 200；`<base>/media/../app.py` 得 404。
- 全文模式段落数与 `/api/doc` 一致；逐段模式只渲染 1 段（勾"带上下段"时 ≤3）；正文无 `**` 残留；参考文献区可折叠（逐段模式不显示）。
- 建一条批注 → `F5` 仍在；杀进程重启 → 仍在（`data/notes.json` 持久）。
- 图段：`/api/doc` 的 `figure`／`table` 段数与文稿里的 `![](...)`／`|` 表一致；点图建的意见能落盘（POST 带 `quote:""`、`para`=图段号 → `anchor=exact`）。
- 手工改动文稿约 10% 文字后刷新：未受影响批注仍精确对齐；轻微改动标 `fuzzy`；删掉/乱改标 `orphan`；不静默丢失。
- 行内卡片不得高于其锚点；相邻卡片不重叠（1280/1512/1920 三档）。**因避让前一条而下移是正常的**，`verify.py` 单列"避让下移"计数，别当错位。
- 逐段模式（默认）：**只渲染当前段**（勾选"带上下段"才显示 ±1 段淡显），`j`/`k` 翻段，`n`/`p` 跳批注，底栏显示 `P# / N`；页面不滚动（scrollHeight ≈ 视口高）；段落地图与已读计数同步。
- `export/意见清单.md` 与 `notes.json` 的条数、顺序、引文一致。
- 已读进度按**文稿路径**记（`wmn:read:<path>`）；"未回复"计数不含 `orphan`，失效条目单列。
- 打开页面（逐段模式）：底部显示 `P#`，该段不是第一个未审阅段（前面有已审阅段则自动跳过并在 toast 里报告跳过数）；全篇都标完时落回首段。
- 公式选区（v7.20）：划行间公式（KaTeX `.mathbox`）也弹「＋ 本段意见」，落到该段整段意见（`quote=""`）；此前 `selectionInfo()` 遇到 `.mathsrc` 直接返回 null，作者选公式看不到按钮。
- 地图栏 sticky（v7.21）：顶栏会换行、高度随窗口变（窄屏 121px，宽屏 93px），写死 `top:44px` 会让地图栏钻到顶栏底下重叠；改为 `top:var(--toph)`，JS 读顶栏实际高度并挂 `ResizeObserver` + `resize`。统计行改到地图下方整行（`flex:1 1 100%`），数字加粗、进度与批注计数用竖线分隔——原来是 `white-space:nowrap` 挤在地图右侧最后一行的位置，看着像浮字。
- 段落审阅（v7.4）：`POST /api/review/<para>` 标 `done` 后，`/api/doc` 的 `review` 出现该段、`totals.reviewed` 加一；再 POST `{"done": false}` 撤销。改这段正文后刷新，状态变 `stale`（`reviewed_stale` 加一），地图画虚线橙框；每段右上角的 `.revbtn` 与底栏按钮同步变 `☑ 已审阅`。
- `reply` 有值就显示（v7.24 起不再看 `status`）；后端撤回 done 时才会清掉 `reply`/`doneAt`，页面已无此入口。
- 批注卡片只有 ✎ 编辑 / × 删除两个按钮（v7.24）：`data-a="done"` 那枚「✓ 标记已处理」已删，`setStatus()` 函数一并移除；顶栏筛选改成 `未回复／全部／已回复／失效`，计数取 `/api/doc` 的 `totals.open/done`（后端 `is_fixed()` 同口径），前端不再自己算。
- 计数口径（v7.24）：给某条批注 POST `status=done` + `reply` 后，`/api/doc` 的 `totals.done` 加一、`totals.open` 减一，且 `export/意见清单.md` 里该条标「（已回复）」；直接改 `notes.json` 只加 `reply` 不动 `status` 时，两者也必须一致（都走 `is_fixed()`）。
- 无批注改动（v7.22）：登记后 `/api/doc` 的 `changes` 有该条，全篇模式下该段出现 `mark.hl.chg`（配色按轮次，v7.25：最新橙、旧灰线）与 `.chgline`（第 N 轮：改前 → 改后）；`after` 在段内找不到时不标块、只留改动行，不报错。
- 轮次分层（v7.25）：`/api/doc` 的每条批注带 `is_latest`，且与 `max(round of notes + changes)` 一致；页面最新轮改动是 `mark.hl.new`（橙底粗线）、旧轮是 `mark.hl.old`（灰细线），统计行有「第 N 轮」图例；地图 `.cell.newr` 数 = 最新一轮动过的段数（只有 title 提示，不画点）；段末 `.chgrow.new` 带「最新」徽章。
- 无状态批注 + 段内审阅（v7.24）：`grep -c 'data-a="done"' templates/static/app.js` 为 0（卡片只剩编辑/删除）；页面每段恰好一个 `.revbtn`，`--dump-dom` 能看到 `☐ 已审阅`；`POST /api/review/3 {"done":true}` 后刷新变为 `☑ 已审阅` 且 `class="revbtn on"`；筛选 chips 文案为 `未回复／全部／已回复／失效`，计数直接取 `/api/doc` 的 `totals.open/done`（后端已按 `reply` 算，前端不重复计算）。

## 模板与脚本

本 skill（web-margin-notes）自带可运行代码，不依赖任何外部仓库：

```
web-margin-notes/
├── templates/
│   ├── app.py              Flask：文稿解析 + 批注 CRUD + 四级锚点重定位 + 导出
│   ├── static/             index.html / app.js / style.css（原生 JS，无构建）
│   ├── start.sh            一条命令起服务
│   └── data/config.json    manuscript / port / app_title / ref_head
└── scripts/
    ├── scaffold.sh         新建实例：scaffold.sh <目录> <md> [端口]
    ├── read_notes.py       把 notes.json 读成改稿清单（--all / --json）
    └── verify.py           验收：API + 锚点 + totals 口径 + 段内审阅按钮 + 无残留 **
```

## 数据契约

`data/notes.json` 是批注的唯一真源，`data/review.json` 是段落审核状态，代理人和页面共用：

```json
{"doc": "…/稿子.md", "version": 1,
 "notes": [{"id":"n_0656","para":1,"quote":"人类对河流的改造","prefix":"","suffix":"",
            "offset":0,"tags":["文字"],"text":"开头这句可以更具体","status":"open",
            "docHash":"272347ec9618","createdAt":"…","updatedAt":"…"}]}
```

- `para`：段落号（1 起）；`0` = 全文意见。图意见也是段落级（`quote` 为空，`para` 指向图片所在段）。
- `/api/doc` 的每段另有 `media`（图引用，含 `src`／`alt`／`external`）、`figure`（纯图片段）、`table`（markdown 表格）三字段，供前端渲染，不参与锚点计算。
- `quote`：选中的原文，空串表示整段/全文意见。
- `prefix`/`suffix`：前后各 20 字。
- `status`（v7.24 起页面不再显示、也不再有切换按钮）：`open` / `done`；代理人回帖时顺带置 `done`，**前端一律用「有没有 `reply`」判断已回复**。`reply`：代理人写的改法；`doneAt`：完成时间。
- `data/changes.json`（v7.22）：**没有批注托着的改动**。代理人顺手做的统一用词、连带改句没处挂 `changed`，就 `POST /api/changes {"para":75,"before":"模型家族的差异","after":"各类模型的差异","round":81,"why":"清「家族」用词"}` 登记一条；页面把这些 `after` 在段内标出（v7.25：同样按轮次分两档，最新一轮橙、旧轮灰线），并在段末列一行「第 N 轮：改前 → 改后（理由）」，最新的一行排最上面并带「最新」徽章。不登记的话，作者只看到段落「↻ 本节改过」，却找不到改在哪——这是他提过的原话。
- 读接口返回的是重定位后的副本：`para_anchor`、`quote_anchor`、`offset`、`anchor`（`exact`/`relocated`/`fuzzy`/`orphan`），以及轮次判定 `is_latest`（是否最新一轮，v7.25）与兼容字段 `hl`（同 `is_latest`；全稿无 `round` 时对已回复批注恒真）。最新轮次由后端 `latest_round()` 统算：**批注与 `changes.json` 都参与**，否则「最新一轮只有无批注改动」时会误判。

## 锚点四级回退

1. 段内精确命中 → `exact`（`docHash` 未变）或 `relocated`（文稿已改但原文还在）
2. 全文精确命中 → `relocated`（段落可能已换）
3. 去标点后最长公共块 ≥5 字且占比 ≥0.7 → `fuzzy`（数字被改、加了空格等）
4. 都不中 → `orphan`：卡片标红「⚠ 定位可能失效」，必须人工确认

## 定制点

- 换文稿：改 `data/config.json` 的 `manuscript`，刷新即可（无需重启）。
- 换文献标记：改 `ref_head`（默认 `## 参考文献`），该行之后的内容折叠显示、不参与批注。
- 换端口/标题：`port`、`app_title`。
- 想加字段（紧急度、回复）：改 `app.py` 的 POST 分支与 `static/app.js` 的 `cardEl`；不要动锚点算法。

## 同类与差异
拉过 GitHub 上同期同类（2026-11 检索），按"能不能被代理人直接读"分两类：

**已有 SKILL.md 的**

- `metavert-io/markupmarkdown` — Google Docs 式批注，代理可读/回复/resolve 并触发改写。最接近，但依赖其托管或自建服务。
- `backnotprop/plannotator`（`plannotator-annotate`）— 打开批注 UI，回传 JSON 决策；偏"批准/否决"。
- `FuzzyTG/doc-review-skill` — 部署到 Cloudflare Pages + D1，W3C TextQuoteSelector，带密码。适合给别人看，不适合本地单机。
- `itssan14/md-review`、`buminduyasith/la-peace`、`tdimino/claude-code-minoan` 的 `mdpreview` — 单文件或轻前端，靠"Done & Copy"把意见复制出去。

**纯应用**

- `Seiraiyu/md-review-plus`、`jacquardlabs/viva`、`dru89/margin`（桌面编辑器）。

**本 skill 的差异点**（选型时用）

1. **零构建**：Flask + 原生 JS，没有 npm/bun/vite，也没有云端依赖。
2. **单一真源**：一个 `notes.json`，人和代理读同一份，代理可直接改 `status` 完成闭环（不用剪贴板）。
3. **改稿后仍能定位**：`quote + prefix + suffix + 段号` 四级回退，文稿被改 10% 仍能对上；同类多数按行号或内容哈希，改一次就全失效。
4. **三粒度**：选区／整段／全文，卡片就地插在被批注那句下面、与高亮同屏对齐。

**没做的**：回复线程、多人协作、track changes、导出 docx、MCP。