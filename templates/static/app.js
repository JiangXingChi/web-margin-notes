/* draft-review 前端：原生 JS，无构建 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = {
  doc: null,
  notes: [],
  filter: "open",
  tags: [],
  draft: null,
  mode: "all",     // all | focus
  cur: 1,          // 逐段模式的当前段
  read: new Set(), // 已读段落号（本机）
  review: {},      // 段落审核状态（服务端 review.json）：{para: {state:"done"|"stale", at}}
  changes: [],     // 没有批注托着的改动（服务端 changes.json），页面上按 after 标出
  showCtx: false,
};
const TAGS = ["数字", "术语", "结构", "文字", "越界", "删"];
const docEl = $("#doc");
const pillEl = $("#pill");

/* ------------------------------------------------------------ 已读 / 地图 */
function readKey() {
  // 按文稿路径记，改稿后 hash 变了也不丢"已读"进度
  return `wmn:read:${state.doc?.path || "x"}`;
}
function loadRead() {
  try {
    state.read = new Set(JSON.parse(localStorage.getItem(readKey()) || "[]"));
  } catch {
    state.read = new Set();
  }
}
function saveRead() {
  localStorage.setItem(readKey(), JSON.stringify([...state.read]));
}
function markRead(i, val = true) {
  if (!i) return;
  if (val) state.read.add(i);
  else state.read.delete(i);
  saveRead();
  renderMap();
}

function isReviewed(i) { return state.review[i]?.state === "done"; }
/* 批注不再有「已处理」状态：代理回过 reply 就算改过，卡片只留编辑/删除 */
function isFixed(n) { return !!(n.reply && n.reply.trim()); }

/* 轮次分层（v7.25）：最新一轮的改动醒目（橙红），更早的轮次淡化（灰线），
   作者一眼就能看出「这次改了什么」，不用逐段翻改稿记录。 */
function roundNo(r) {                 // 旧数据里 round 可能是字符串，统一成数字
  const v = Number(r);
  return Number.isFinite(v) ? v : 0;
}
let _maxRound = null;            // 缓存：reload() 时清空（state.notes/changes 只在 reload 里整体替换）
function maxRound() {
  if (_maxRound !== null) return _maxRound;
  let m = 0;
  for (const n of state.notes || []) m = Math.max(m, roundNo(n.round));
  for (const c of state.changes || []) m = Math.max(m, roundNo(c.round));
  return (_maxRound = m);
}
function isLatestRound(r) {
  const m = maxRound();
  return !!m && roundNo(r) >= m;
}
function roundClass(r) {
  const m = maxRound();
  if (!m || !roundNo(r)) return "";
  return roundNo(r) >= m ? " new" : " old";
}
/* 上次停在哪一段：记在 localStorage（按文稿路径区分），刷新后回到原处，
   不让作者每次都从头翻。仅用于「翻到哪」，不承担「这段看过没有」的判定。 */
function curKey() {
  const id = (state.doc && state.doc.path) || location.pathname;
  return "wmn:cur:" + id;
}
function saveCur(i) {
  if (i > 0) localStorage.setItem(curKey(), String(i));
}
function savedCur() {
  const v = parseInt(localStorage.getItem(curKey()), 10);
  return v > 0 ? v : 0;
}
function newestNotePara() {
  const list = (state.notes || [])
    .filter((n) => n.para_anchor && n.anchor !== "orphan")
    .sort((a, b) => String(b.updatedAt || b.createdAt || "")
      .localeCompare(String(a.updatedAt || a.createdAt || "")));
  return list.length ? list[0].para_anchor : 0;
}
function hashPara() {                    // 支持直接开 http://…/#p12
  const m = location.hash.match(/^#p(\d+)$/i);
  return m ? parseInt(m[1], 10) : 0;
}
/* 起跳段：URL 锚点 > 上次停留 > 最新批注所在段 > 第一个未审段 > 首段 */
function startPara(list) {
  const want = hashPara() || savedCur() || newestNotePara();
  if (want && list.some((p) => p.i === want)) return want;
  const first = firstUnreviewed(list);
  return first ? first.i : (list[0] ? list[0].i : 1);
}
function firstUnreviewed(list) { return list.find((p) => !isReviewed(p.i)); }
function isStale(i) { return state.review[i]?.state === "stale"; }

async function toggleReview(i) {
  if (!i) return;
  const done = !isReviewed(i);
  try {
    await api(`/api/review/${i}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done }),
    });
  } catch (err) {
    return toast("标记失败：" + err.message, 4000);   // 失败不改本地状态，按钮保持原样
  }
  if (done) state.review[i] = { state: "done", at: new Date().toISOString() };
  else delete state.review[i];
  renderMap();
  const el = $(`.para[data-i="${i}"]`, docEl);
  if (el) {
    el.classList.toggle("rev", done);
    el.classList.toggle("revstale", !done && isStale(i));
    // 标了审阅就不该再挂「已回复未审」的橙边；撤销时按本段批注重新判定
    el.classList.toggle("revised",
      !done && state.notes.some((n) => n.para_anchor === i && isFixed(n)));
  }
  syncRevBtns(i);
  syncDoneBtn();
  toast(done ? `P${i} 已审阅` : `P${i} 取消已审阅`);
}

/* 全文模式没有"当前段"：取第一个还露在视口里的段（顶部对齐阅读位置） */
function paraAtViewport() {
  const items = $$(".para", docEl).map((el) => {
    const r = el.getBoundingClientRect();
    return { el, top: r.top, bottom: r.bottom };
  });
  if (!items.length) return 0;
  const pick = items.find((x) => x.bottom > 90) || items[items.length - 1];
  return +pick.el.dataset.i || 0;
}

function currentPara() {
  return state.mode === "focus" ? state.cur : paraAtViewport();
}


function syncDoneBtn() {
  const b = $("#f-done");
  if (!b) return;
  const i = currentPara();
  const on = i ? isReviewed(i) : false;
  const stale = i ? isStale(i) : false;
  b.classList.toggle("on", on);
  b.classList.toggle("stale", stale);
  b.textContent = on ? "☑ 已审阅" : stale ? "↻ 本节改过，重标已审阅" : "☐ 已审阅";
  b.title = on ? "再点一次撤销（m）" : "把这一段标为已审阅（m）";
}

/* 每段右上角的「已审阅」按钮：作者自己标这段看过（存服务端 review.json） */
function revBtn(i) {
  const b = document.createElement("button");
  b.className = "revbtn";
  b.dataset.rev = String(i);
  paintRevBtn(b, i);
  b.onclick = (e) => { e.stopPropagation(); toggleReview(i); };
  return b;
}
function paintRevBtn(b, i) {
  const on = isReviewed(i), stale = isStale(i);
  b.classList.toggle("on", on);
  b.classList.toggle("stale", !on && stale);
  b.textContent = on ? "☑ 已审阅" : stale ? "↻ 重标审阅" : "☐ 已审阅";
  b.title = on ? "再点一次撤销已审阅" : stale ? "正文改过，重新确认后标为已审阅" : "标记这一段已看过";
}
function syncRevBtns(i) {
  $$(`.revbtn[data-rev="${i}"]`, docEl).forEach((b) => paintRevBtn(b, i));
}

function noteCount(i) {
  return state.notes.filter((n) => n.para_anchor === i).length;
}

function renderMap() {
  const map = $("#map");
  const mapinfo = $("#mapinfo");
  map.innerHTML = "";
  const cntBy = new Map(), fixedBy = new Set(), newBy = new Set();
  const mr = maxRound();
  for (const n of state.notes) {
    cntBy.set(n.para_anchor, (cntBy.get(n.para_anchor) || 0) + 1);
    if (isFixed(n)) fixedBy.add(n.para_anchor);
    if (mr && isFixed(n) && roundNo(n.round) >= mr) newBy.add(n.para_anchor);
  }
  for (const c of state.changes || []) if (mr && roundNo(c.round) >= mr) newBy.add(c.para);
  for (const p of state.doc.paras) {
    const b = document.createElement("button");
    b.className = "cell";
    b.textContent = p.i;
    const cnt = cntBy.get(p.i) || 0;
    b.title = `P${p.i}　${p.text.slice(0, 24)}…` + (cnt ? `（${cnt} 条批注）` : "")
      + (isReviewed(p.i) ? "　已审阅" : isStale(p.i) ? "　需重审" : "");
    if (cnt) b.classList.add("has");
    if (fixedBy.has(p.i)) b.classList.add("fixed");
    if (newBy.has(p.i)) { b.classList.add("newr"); b.title += "　最新一轮改过"; }
    if (state.read.has(p.i)) b.classList.add("read");
    b.classList.toggle("todo", fixedBy.has(p.i) && !isReviewed(p.i));
    if (isReviewed(p.i)) b.classList.add("rev");
    else if (isStale(p.i)) b.classList.add("revstale");
    if (state.mode === "focus" && p.i === state.cur) b.classList.add("cur");
    b.onclick = () => gotoPara(p.i);
    map.appendChild(b);
  }
  const total = state.doc.paras.length;
  const read = state.doc.paras.filter((p) => state.read.has(p.i)).length;   // 段删掉后不虚增
  const fixed = state.notes.filter((n) => isFixed(n)).length;
  const open = state.notes.filter((n) => !isFixed(n) && n.anchor !== "orphan").length;
  const orphan = state.notes.filter((n) => n.anchor === "orphan").length;
  const rev = state.doc.paras.filter((p) => isReviewed(p.i)).length;
  const stale = state.doc.paras.filter((p) => isStale(p.i)).length;
  // 统计行：两段进度与批注计数用竖线隔开，数字加粗，全宽一行放在地图下
  mapinfo.innerHTML =
    `<span>已读 <b>${read}/${total}</b></span>`
    + `<span>已审阅 <b>${rev}/${total}</b>${stale ? `<span class="stale">（过期 ${stale}）</span>` : ""}</span>`
    + `<span class="sep"></span>`
    + `<span>未回复 <b>${open}</b></span>`
    + `<span>已回复 <b>${fixed}</b></span>`
    + (orphan ? `<span>失效 <b>${orphan}</b></span>` : "")
    // 轮次图例：橙＝最新一轮改动，灰线＝更早的改动
    + (maxRound() ? `<span class="legend">第 ${maxRound()} 轮：<i class="lg-new">最新改动</i>`
        + `<i class="lg-old">更早改动</i></span>` : "");
}

/* 顶栏会换行，高度随窗口变；地图栏的 sticky 位置要跟着顶栏实际高度走 */
function syncStickyTop() {
  const tb = document.querySelector(".topbar");
  if (tb) document.documentElement.style.setProperty("--toph", tb.offsetHeight + "px");
}

function gotoPara(i, opts = {}) {
  const total = state.doc.paras.length;
  i = Math.min(total, Math.max(1, i));
  if (state.mode === "focus" && opts.markRead !== false && state.cur !== i) markRead(state.cur);
  state.cur = i;
  saveCur(i);                            // 刷新后回到这一段
  if (state.mode !== "focus") {
    const el = $(`.para[data-i="${i}"]`, docEl);
    if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
    markRead(i);
    renderMap();
    return;
  }
  renderDoc();
  renderCards();
  renderMap();
  $("#f-pos").textContent = `P${i} / ${total}`;
  syncDoneBtn();
  markRead(i);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function applyModeChrome() {
  const focus = state.mode === "focus";
  document.body.classList.toggle("focus-mode", focus);
  docEl.classList.toggle("focus", focus);
  $("#focusbar").hidden = !focus;
  $("#btn-mode").textContent = focus ? "全文" : "逐段";
  $("#f-pos").textContent = `P${state.cur} / ${state.doc.paras.length}`;
  syncDoneBtn();
}

function setMode(mode) {
  state.mode = mode;
  localStorage.setItem("wmn:mode", mode);
  if (mode === "focus") {
    const exists = state.doc.paras.some((p) => p.i === state.cur);
    if (!exists) {
      // 优先落到第一个未标审阅的段，其次才是未读段
      const first = firstUnreviewed(state.doc.paras)
        || state.doc.paras.find((p) => !state.read.has(p.i));
      state.cur = first ? first.i : 1;
    }
  }
  applyModeChrome();
  renderDoc();
  renderCards();
  renderMap();
}

/* ------------------------------------------------------------ 工具 */
async function api(url, opt) {
  const r = await fetch(url, opt);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r.json();
}
function toast(msg, ms = 2200) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(t._t);
  t._t = setTimeout(() => (t.hidden = true), ms);
}
/* 引文是整段公式时别把 TeX 原样塞进卡片 */
function quoteLabel(q) {
  const t = (q || "").trim();
  if (/^\$\$[\s\S]*\$\$$/.test(t)) return "［公式］";
  let s = t.length > 90 ? t.slice(0, 90) + "…" : t;
  if (((s.match(/\$/g) || []).length) % 2) s = s.slice(0, s.lastIndexOf("$")) + "…";  // 别把 $…$ 截断
  return s;
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* markdown 表格转 <table>；纯展示，选区偏移按原 text 反查 */
function tableEl(text) {
  const rows = text.split("\n").filter((l) => l.trim().startsWith("|"));
  const cells = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const t = document.createElement("table");
  t.className = "mdtable";
  rows.forEach((line) => {
    if (/^[\s:|-]+$/.test(line.trim().replace(/^\|/, "").replace(/\|$/, ""))) return;
    const tr = document.createElement("tr");
    for (const c of cells(line)) {
      const td = document.createElement(t.querySelector("tr") ? "td" : "th");
      td.textContent = c;
      tr.appendChild(td);
    }
    t.appendChild(tr);
  });
  return t;
}

/* ------------------------------------------------------------ 行内批注 */
/* 批注卡片紧跟在「被批注那句」的下一行，不再放到右侧边注列 */
function sentenceEnd(text, pos) {
  const re = /[。！？；\n]/g;
  re.lastIndex = Math.max(0, pos - 1);
  const r = re.exec(text);
  return r ? r.index + 1 : text.length;
}

/* 卡片插哪：优先贴着最近的逗号/顿号/分号（离被批注的词最近），
   整句内没有分隔符时才退到句末。 */
function cutPoint(text, pos) {
  const end = sentenceEnd(text, pos);
  const re = /[，、；：]/g;
  re.lastIndex = Math.max(0, pos);
  const m = re.exec(text);
  return m && m.index < end ? m.index + 1 : end;
}

function renderSeg(text, bold, marks, from, to) {
  const seg = text.slice(from, to);
  const bs = bold
    .map(([a, b]) => [Math.max(0, a - from), Math.min(seg.length, b - from)])
    .filter(([a, b]) => b > a);
  const ms = marks
    .filter((m) => m.e > from && m.s < to)      // 只留与本切片真正重叠的，别把前半段的标记拽到段首
    .map((m) => ({ ...m, s: Math.max(0, m.s - from), e: Math.min(seg.length, m.e - from) }))
    .filter((m) => m.e > m.s);
  return renderRich(seg, bs, ms);
}

function inlineCard(n) {
  const c = cardEl(n);
  c.classList.add("inline");
  return c;
}

/* 整段只有行间公式（$$…$$）时，交给 KaTeX 画；原文放进隐藏的 .ptext，
   锚点仍按原字符偏移计算，只是这一段不能划词（用段号提整段意见）。 */
function isDisplayMath(text) {
  if (!/\$\$[\s\S]+?\$\$/.test(text)) return false;
  return text.replace(/\$\$[\s\S]+?\$\$/g, "").trim() === "";   // 去掉公式后没有别的字
}

/* 行内 $…$ 就地渲染；只画成 HTML，避免 MathML 副本把选区文本翻倍 */
function renderMathIn(el) {
  if (!window.renderMathInElement || !el.textContent.includes("$")) return;
  try {
    window.renderMathInElement(el, {
      delimiters: [{ left: "$$", right: "$$", display: true },
                   { left: "$", right: "$", display: false }],
      throwOnError: false,
      output: "html",
    });
  } catch (e) { /* 保留原文 */ }
}

function mathBox(text) {
  const box = document.createElement("div");
  box.className = "mathbox";
  box.textContent = text;
  const paint = () => {
    if (window.renderMathInElement) {
      try {
        window.renderMathInElement(box, {
          delimiters: [{ left: "$$", right: "$$", display: true },
                       { left: "$", right: "$", display: false }],
          throwOnError: false,
        });
      } catch (e) { /* 渲染失败就保留原文 */ }
    }
  };
  paint();
  return box;
}

/* 图片放大看（v7.26）：页面里图片是缩略的，8k 图看不清细节；
   灯箱全屏显示，点图切换「适应窗口／原始大小」，Esc 关闭。 */
function openLightbox(src, alt, paraNo) {
  const lb = $("#lb");
  if (!lb) return;
  const img = $("#lb-img");
  img.src = src;
  img.alt = alt || "";
  img.className = "fit";
  img.title = paraNo ? `P${paraNo}　点击切换大小` : "点击切换大小";
  lb.hidden = false;
  document.body.classList.add("lb-open");
}
function closeLightbox() {
  const lb = $("#lb");
  if (lb) lb.hidden = true;
  const img = $("#lb-img");
  if (img) img.removeAttribute("src");
  document.body.classList.remove("lb-open");
}
function initLightbox() {
  const lb = $("#lb");
  if (!lb) return;
  lb.addEventListener("click", (e) => {
    if (e.target.id !== "lb-img") return closeLightbox();   // 点背景关
    e.target.classList.toggle("fit");                        // 点图切大小
    e.target.classList.toggle("full");
  });
}

/* ------------------------------------------------------------ 渲染正文 */
function renderRich(text, bold, marks) {
  const cuts = new Set([0, text.length]);
  for (const [s, e] of bold) { cuts.add(s); cuts.add(e); }
  for (const m of marks) { cuts.add(m.s); cuts.add(m.e); }
  const pts = [...cuts].sort((a, b) => a - b);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < pts.length - 1; i++) {
    const s = pts[i], e = pts[i + 1];
    if (e <= s) continue;
    let node = document.createTextNode(text.slice(s, e));
    // 允许区间重叠：外层先包（范围大的在外），内层后包，两条批注都能点
    // 嵌套时最内层画在最上面：小范围先包（成为子元素），大范围后包（成为父元素）。
    // 同范围时 open 优先，保证新加的黄批注不会被旧的绿批注盖住。
    const covering = marks
      .filter((m) => s >= m.s && e <= m.e)
      .sort((a, b) =>
        (a.e - a.s) - (b.e - b.s) ||
        ((a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0)));
    for (const mk of covering) {
      const el = document.createElement("mark");
      el.className = "hl" + (mk.anchor === "fuzzy" ? " fuzzy" : "")
        + (mk.status === "done" ? " done" : "") + (mk.status === "chg" ? " chg" : "")
        // 轮次分层只加在「已经改过」的标记上；未回复的批注保持暖黄，不被淡化
        + (mk.status === "done" || mk.status === "chg" ? roundClass(mk.round) : "");
      el.dataset.id = mk.id;
      el.title = mk.text || "";
      el.appendChild(node);
      node = el;
    }
    if (bold.some(([a, b]) => s >= a && e <= b)) {
      const st = document.createElement("strong");
      st.appendChild(node);
      node = st;
    }
    frag.appendChild(node);
  }
  return frag;
}

/* 高亮用的批注集合：当前筛选内的 + 「已回复但这段还没标审阅」的。
   后者不看筛选、也不看轮次（v7.25：旧轮淡灰显示，作者要比对前后两轮），
   保证作者总能顺着颜色找到改过的句子。 */
function markNotes(p) {
  return state.notes.filter((n) => {
    if (n.para_anchor !== p.i || !n.quote_anchor || n.anchor === "orphan") return false;
    if (visible(n)) return true;
    return isFixed(n) && !isReviewed(p.i);
  });
}

/* 没有批注托着的改动（统一用词、去口头语等）：按 after 在段内标出，
   段落下方再列一行「改前 → 改后」，作者既能看到改在哪，也能核对改成什么。 */
function changeMarks(p) {
  const out = [];
  for (const c of state.changes || []) {
    if (c.para !== p.i || !c.after) continue;
    const i = p.text.indexOf(c.after);
    if (i < 0) continue;
    out.push({
      id: c.id, s: i, e: i + c.after.length, anchor: "exact", status: "chg",
      text: `第${c.round || "?"}轮改前：${c.before || "—"}`,
      before: c.before, after: c.after, round: c.round, why: c.why,
    });
  }
  return out;
}

function changeLine(p) {
  const list = (state.changes || []).filter((c) => c.para === p.i && c.after)
    .slice().sort((a, b) => roundNo(b.round) - roundNo(a.round));   // 最新的排最上面
  if (!list.length) return null;
  const box = document.createElement("div");
  box.className = "chgline";
  for (const c of list) {
    const row = document.createElement("div");
    const isNew = isLatestRound(c.round);
    row.className = "chgrow" + (isNew ? " new" : " old");
    row.innerHTML = `<span class="chgwho">第 ${c.round || "?"} 轮</span>`
      + (isNew ? `<span class="chgnew">最新</span>` : "")
      + `<s>${esc(c.before || "—")}</s><span class="arrow">→</span><b>${esc(c.after)}</b>`
      + (c.why ? `<span class="chgwhy">（${esc(c.why)}）</span>` : "");
    box.appendChild(row);
  }
  return box;
}

function highlightFragment(text, paraNo, bold) {
  const p = state.doc.paras[paraNo - 1] || { i: paraNo, text };
  const marks = markNotes(p)
    .map((n) => ({ n, s: n.offset, e: n.offset + n.quote_anchor.length }))
    .filter((x) => x.s >= 0 && x.e <= text.length && x.e > x.s)
    .sort((a, b) => a.s - b.s);
  const noteMarks = marks.map((m) => ({
    ...m, id: m.n.id, anchor: m.n.anchor, status: m.n.status, text: m.n.text,
    round: m.n.round,
  }));
  return renderRich(text, bold || [], noteMarks.concat(changeMarks(p)));
}

/* 图注按「整段偏移 − 该行在图注里的起始偏移」换算后再画高亮，
   否则图注里的批注颜色永远不出现（作者以为没生效） */
function highlightCaption(capText, paraNo, base) {
  const p = state.doc.paras[paraNo - 1] || { i: paraNo, text: "" };
  const raw = markNotes(p)
    .filter((n) => n.offset >= base - 1 && n.offset < base + capText.length)
    .map((n) => ({ n, s: n.offset - base, e: n.offset - base + n.quote_anchor.length }))
    .filter((x) => x.s >= 0 && x.e <= capText.length && x.e > x.s)
    .sort((a, b) => a.s - b.s)
    .map((x) => ({ ...x, id: x.n.id, anchor: x.n.anchor, status: x.n.status, text: x.n.text,
                   round: x.n.round }));
  return renderRich(capText, [], raw);
}

function renderDoc() {
  docEl.innerHTML = "";
  const list = state.mode === "focus"
    ? state.doc.paras.filter((p) => p.i === state.cur ||
        (state.showCtx && Math.abs(p.i - state.cur) === 1))
    : state.doc.paras;
  let shownNotes = 0;
  for (const p of list) {
    const isCur = state.mode !== "focus" || p.i === state.cur;
    const el = document.createElement("div");     // div：内部要插行内卡片
    el.className = "para" + (state.mode === "focus" ? (isCur ? " cur" : " ctx") : "")
      + (p.center ? " centerline" : "");
    el.dataset.i = p.i;
    const no = document.createElement("span");
    no.className = "pno";
    no.innerHTML = `<b>P${p.i}</b>`;
    no.title = "点此加段落意见";
    no.onclick = () => (state.mode === "focus" && !isCur
      ? gotoPara(p.i)
      : openComposer({ para: p.i, quote: "", prefix: "", suffix: "", offset: 0 }));
    el.append(no);
    el.append(revBtn(p.i));

    if (isReviewed(p.i)) el.classList.add("rev");
    else if (isStale(p.i)) el.classList.add("revstale");
    // 已按批注改过、但作者还没标「已审阅」的段：黄底提示待复核
    if (!isReviewed(p.i) && state.notes.some((n) => n.para_anchor === p.i && isFixed(n))) {
      el.classList.add("revised");
    }

    const mine = state.notes.filter((n) => visible(n) && n.para_anchor === p.i);
    const rendered = new Set();
    const inline = mine.filter((n) => n.quote_anchor && n.anchor !== "orphan");
    const whole = mine.filter((n) => !n.quote_anchor || n.anchor === "orphan");

    if (p.media && p.media.length) {
      const tx = document.createElement("span");
      tx.className = "ptext";
      const box = document.createElement("div");
      box.className = "figbox";
      for (const m of p.media) {
        const img = document.createElement("img");
        img.className = "fig";
        img.src = m.external ? m.src : "/media/" + m.src.split("/").map(encodeURIComponent).join("/");
        img.alt = m.alt || "";
        img.loading = "lazy";
        img.onclick = (e) => { e.stopPropagation(); openComposer({ para: p.i, quote: "", prefix: "", suffix: "", offset: 0 }); };
        box.appendChild(img);
      }
      const cnt = noteCount(p.i);
      const btn = document.createElement("button");
      btn.className = "figbtn";
      btn.textContent = cnt ? `图意见 ${cnt} 条｜再加` : "＋ 图意见";
      btn.onclick = (e) => { e.stopPropagation(); openComposer({ para: p.i, quote: "", prefix: "", suffix: "", offset: 0 }); };
      const figrow = document.createElement("div");
      figrow.className = "figrow";
      figrow.appendChild(btn);
      box.appendChild(figrow);
      if (p.media[0]) {                     // 放大看（v7.26）：不影响「点图提意见」
        const zb = document.createElement("button");
        zb.className = "figbtn zoom";
        zb.textContent = "⤢ 放大看";
        zb.title = "全屏查看这张图（Esc 关闭）";
        zb.onclick = (e) => {
          e.stopPropagation();
          const m = p.media[0];
          openLightbox(m.external ? m.src
            : "/media/" + m.src.split("/").map(encodeURIComponent).join("/"), m.alt, p.i);
        };
        figrow.appendChild(zb);
      }
      if (!isCur) box.onclick = () => gotoPara(p.i);
      tx.appendChild(box);
      el.append(tx);
      // 隐藏的原文行：图片 markdown 行，用于把图注选区换算回 p.text 上的偏移
      const lines = (p.text || "").split("\n");
      const nMedia = p.media.length;
      const src = document.createElement("span");
      src.className = "ptext mediasrc";
      src.textContent = lines.slice(0, nMedia).join("\n") + "\n";
      el.append(src);
      // 图题 / 图注：parser 已把 <center> 去掉，逐行居中显示，第一行（Fig. N）加粗
      const caps = p.caps || [];
      let capBase = lines.slice(0, nMedia).join("\n").length + 1;
      caps.forEach((cap, k) => {
        const d = document.createElement("div");
        d.className = "figcap" + (/^Fig[.\s]/.test(cap) ? " figtitle" : "");
        const sp = document.createElement("span");   // 能做划词批注的锚点
        sp.className = "ptext";
        const shown = cap + (k < caps.length - 1 ? "\n" : "");
        if (isCur) sp.append(highlightCaption(shown, p.i, capBase));
        else sp.textContent = shown;
        d.append(sp);
        el.append(d);
        capBase += cap.length + 1;
      });
      for (const n of inline) { el.append(inlineCard(n)); rendered.add(n.id); shownNotes++; }
    } else if (p.head || p.table) {
      const tx = document.createElement("span");
      tx.className = "ptext";
      if (p.head) tx.classList.add("hd" + p.head);
      if (p.table) tx.appendChild(isCur ? tableEl(p.text) : document.createTextNode(p.text));
      else tx.appendChild(isCur ? highlightFragment(p.text, p.i, p.bold) : document.createTextNode(p.text));
      el.append(tx);
      // 表格/标题不能按句切开，卡片统一放在整块之后（否则这些段落里的批注会整条丢失）
      for (const n of inline) { el.append(inlineCard(n)); rendered.add(n.id); shownNotes++; }
    } else if (!isCur) {
      const tx = document.createElement("span");
      tx.className = "ptext";
      tx.textContent = p.text;
      el.append(tx);
    } else if (isDisplayMath(p.text)) {
      const src = document.createElement("span");     // 原文留作锚点基准，不显示
      src.className = "ptext mathsrc";
      src.textContent = p.text;
      el.append(src);
      el.append(mathBox(p.text));
      for (const n of inline) { el.append(inlineCard(n)); rendered.add(n.id); shownNotes++; }
    } else {
      // 按「被批注句」的句末切段，卡片插在切点之后
      // 高亮取「全部未失效批注」：已改的句子即使不在当前筛选里也要画出来，
      // 作者才能顺着颜色回去复核；卡片仍只放当前筛选可见的条目。
      const marks = markNotes(p).map((n) => ({
        n, s: n.offset, e: n.offset + (n.quote_anchor || "").length,
        id: n.id, anchor: n.anchor, status: isFixed(n) ? "done" : "open", text: n.text,
        round: n.round,          // 段落内联卡片这条路径也要带上轮次，否则标回蓝色
      })).map((m) => ({ ...m, e: Math.min(m.e, p.text.length) }))
        .filter((m) => m.e > m.s && m.s >= 0)
        .concat(changeMarks(p));
      const groups = new Map();
      for (const m of inline.map((n) => marks.find((x) => x.id === n.id)).filter(Boolean)) {
        const cut = cutPoint(p.text, m.e);
        if (!groups.has(cut)) groups.set(cut, []);
        groups.get(cut).push(m.n);
      }
      const cuts = [...groups.keys()].sort((a, b) => a - b);
      let cursor = 0;
      for (const cut of cuts) {
        const sp = document.createElement("span");
        sp.className = "ptext";
        sp.appendChild(renderSeg(p.text, p.bold || [], marks, cursor, cut));
        el.append(sp);
        for (const n of groups.get(cut)) { el.append(inlineCard(n)); rendered.add(n.id); shownNotes++; }
        cursor = cut;
      }
      if (cursor < p.text.length || !cuts.length) {
        const sp = document.createElement("span");
        sp.className = "ptext";
        sp.appendChild(cursor ? renderSeg(p.text, p.bold || [], marks, cursor, p.text.length)
                              : highlightFragment(p.text, p.i, p.bold));
        el.append(sp);
      }
    }

    // 兜底：偏移不可信、又没落进上面任何分支的批注，仍要显示出来
    for (const n of mine) {
      if (rendered.has(n.id) || whole.includes(n)) continue;
      el.append(inlineCard(n)); rendered.add(n.id); shownNotes++;
    }
    for (const n of whole) { el.append(inlineCard(n)); rendered.add(n.id); shownNotes++; }

    const cl = isCur ? changeLine(p) : null;
    if (cl) el.append(cl);

    // 行内公式：只处理正文片段，卡片与隐藏的公式原文不碰
    if (isCur && !p.figure) {
      el.querySelectorAll(".ptext").forEach((sp) => {
        if (!sp.classList.contains("mathsrc")) renderMathIn(sp);
      });
    }
    docEl.appendChild(el);
  }

  // 全文意见：放在正文最末
  const generals = state.notes.filter((n) => visible(n) && !(n.para_anchor > 0));
  for (const n of generals) { docEl.appendChild(inlineCard(n)); shownNotes++; }

  // 兜底：段号已经不存在（文稿删段后）的批注也要露出来，不能静默消失
  const paraSet = new Set(state.doc.paras.map((p) => p.i));
  for (const n of state.notes.filter((x) => visible(x) && x.para_anchor > 0 && !paraSet.has(x.para_anchor))) {
    docEl.appendChild(inlineCard(n));
    shownNotes++;
  }

  if (state.mode === "focus" && !shownNotes) {
    const empty = document.createElement("div");
    empty.className = "card empty inline";
    const why = state.filter === "open" ? "本段还没有未回复的批注"
      : state.filter === "done" ? "本段没有已回复的批注"
      : state.filter === "orphan" ? "本段没有失效的批注" : "本段还没有批注";
    empty.innerHTML = `<div class="body" style="color:var(--dim)">${why}。划词后按 <kbd>Ctrl+K</kbd> 或点「＋批注」。</div>`;
    docEl.appendChild(empty);
  }

  if (state.mode !== "focus" && (state.doc.refs || []).length) {
    const d = document.createElement("details");
    d.className = "refs";
    d.innerHTML = `<summary>参考文献（${state.doc.refs.length} 条）</summary>` +
      state.doc.refs.map((r) => `<p>${esc(r)}</p>`).join("");
    docEl.appendChild(d);
  }
  $$(".hl", docEl).forEach((m) => {
    m.onclick = (e) => {
      e.stopPropagation();
      focusCard(m.dataset.id);
    };
  });
}

/* ------------------------------------------------------------ 渲染边注 */
function visible(n) {
  if (state.filter === "all") return true;
  if (state.filter === "orphan") return n.anchor === "orphan";
  if (state.filter === "done") return isFixed(n);
  return !isFixed(n) && n.anchor !== "orphan";
}

function cardEl(n) {
  const c = document.createElement("div");
  const isNew = isLatestRound(n.round);
  c.className = "card" + (isFixed(n) ? " done" : "") + (n.anchor === "orphan" ? " orphan" : "")
    + (isNew && isFixed(n) ? " rndnew" : "");
  c.dataset.id = n.id;
  c.tabIndex = 0;
  const quote = n.quote_anchor || "";
  const head = n.para_anchor ? `P${n.para_anchor}` : "全文";
  c.innerHTML = `
    <div class="head">
      <span class="who">${head}</span>
      ${quote ? `<span>· 引文</span>` : `<span>· ${n.para_anchor ? "整段" : "全文"}</span>`}
      ${n.round ? `<span class="rnd${isNew ? " new" : ""}">${isNew ? "最新 " : ""}第${n.round}轮</span>` : ""}
      <span class="acts">
        <button class="icon" data-a="edit" title="编辑" aria-label="编辑">✎</button>
        <button class="icon" data-a="del" title="删除" aria-label="删除">×</button>
      </span>
    </div>
    ${quote ? `<div class="quote">「<em>${esc(quoteLabel(quote))}</em>」</div>` : ""}
    ${n.anchor === "orphan" ? `<div class="orphan-note">⚠ 定位可能失效，请确认原文已改</div>` : ""}
    <div class="body">${esc(n.text)}</div>
    ${isFixed(n) ? `<div class="reply"><b>改：</b>${esc(n.reply)}</div>` : ""}
    ${(n.tags || []).length ? `<div class="tags">${n.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}`;
  const qem = $(".quote em", c);
  if (qem) renderMathIn(qem);          // 引文里的 $…$ 也照常显示

  c.addEventListener("click", (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (a === "edit")
      return openComposer(
        { para: n.para_anchor, quote: n.quote_anchor || "", prefix: n.prefix || "",
          suffix: n.suffix || "", offset: n.offset || 0 },
        n.id
      );
    if (a === "del") return del(n);
    scrollToAnchor(n);
    focusCard(n.id);
  });
  return c;
}

function renderCards() { /* 行内批注：卡片随 renderDoc 一起生成 */ }

function layoutCards() { /* 行内批注：不再需要像素级对齐 */ }

/* ------------------------------------------------------------ 交互 */
function scrollToAnchor(n) {
  const t = (n.quote_anchor && n.anchor !== "orphan")
    ? $(`mark[data-id="${n.id}"]`, docEl)
    : $(`.para[data-i="${n.para_anchor}"]`, docEl);
  if (t) t.scrollIntoView({ block: "center", behavior: "smooth" });
}
function focusCard(id) {
  $$(".hl", docEl).forEach((m) => m.classList.toggle("on", m.dataset.id === id));
  $$(".card", docEl).forEach((c) => c.classList.toggle("on", c.dataset.id === id));
}

async function del(n) {
  if (!confirm("删除这条批注？")) return;
  try {
    await api(`/api/notes/${n.id}`, { method: "DELETE" });
    await reload();
  } catch (err) { toast("删除失败：" + err.message, 4000); }
}

/* 选区 → 批注 */
function selectionInfo() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  const startEl = range.startContainer.nodeType === 1
    ? range.startContainer
    : range.startContainer.parentElement;
  const ptext = startEl?.closest(".ptext");
  if (!ptext || ptext.classList.contains("mathsrc")) {
    // 行间公式是 KaTeX 渲染出来的，查不回原文偏移；退成「本段意见」，至少能让作者开口
    const paraEl = startEl?.closest(".para");
    if (!paraEl || !startEl.closest(".mathbox")) return null;
    return {
      para: +paraEl.dataset.i,
      quote: "",
      prefix: "",
      suffix: "",
      offset: 0,
      rect: range.getBoundingClientRect(),
      math: true,
    };
  }
  const paraEl = ptext.closest(".para");
  if (!paraEl) return null;
  const paraNo = +paraEl.dataset.i;
  // 段落被行内卡片切成多个 .ptext，偏移必须按「整段」累加，不能只看当前片段
  const segs = Array.from(paraEl.querySelectorAll(".ptext")).filter((s) => s.isConnected);
  const full = segs.map((s) => s.textContent).join("");
  const offsetIn = (node, off) => {
    let acc = 0;
    for (const s of segs) {
      if (s.contains(node)) {
        const r = document.createRange();
        r.selectNodeContents(s);
        r.setEnd(node, off);
        return acc + r.toString().length;
      }
      acc += s.textContent.length;
    }
    return acc;
  };
  let startOff = offsetIn(range.startContainer, range.startOffset);
  // 选区若跨段，只取本段内那部分（否则引文在段内找不到，锚点必然降级）
  let endOff = full.length;
  if (paraEl.contains(range.endContainer)) {
    endOff = offsetIn(range.endContainer, range.endOffset);
  }
  let text = full.slice(Math.min(startOff, endOff), Math.max(startOff, endOff));
  if (!text.trim()) return null;
  let off = Math.min(startOff, endOff);
  // 表格渲染后 DOM 文本与原文不同（少了竖线），偏移会偏：
  // 从记录下的偏移附近往后找，别从段首找，否则同词在前文时锚点会跳句。
  const paraObj = state.doc.paras.find((x) => x.i === paraNo);
  const raw = paraObj ? paraObj.text : full;
  if (raw.slice(off, off + text.length) !== text) {
    const near = raw.indexOf(text, Math.max(0, off - 30));
    const k = near >= 0 ? near : raw.indexOf(text);
    if (k >= 0) off = k;
  }
  return {
    para: paraNo,
    quote: text,
    prefix: raw.slice(Math.max(0, off - 20), off),
    suffix: raw.slice(off + text.length, off + text.length + 20),
    offset: off,
    rect: range.getBoundingClientRect(),
  };
}

document.addEventListener("mouseup", () => {
  setTimeout(() => {
    const info = selectionInfo();
    if (!info) return (pillEl.hidden = true);
    state.draft = info;
    pillEl.textContent = info.math ? "＋ 本段意见" : "＋ 批注";
    pillEl.hidden = false;
    pillEl.style.top = window.scrollY + info.rect.top - 34 + "px";
    pillEl.style.left = window.scrollX + Math.max(12, info.rect.left) + "px";
  }, 10);
});
document.addEventListener("mousedown", (e) => {
  if (!pillEl.contains(e.target)) pillEl.hidden = true;
});
pillEl.onclick = () => {
  pillEl.hidden = true;
  const d = state.draft;
  if (d) openComposer({ ...d });
};

/* 编辑器 */
function openComposer(anchor, editId = null) {
  $("#composer")?.remove();
  const n = editId ? state.notes.find((x) => x.id === editId) : null;
  const c = document.createElement("div");
  c.className = "card composer";
  c.id = "composer";
  c.innerHTML = `
    <div class="head"><span class="who">${anchor.para ? "P" + anchor.para : "全文"}</span>
      <span>${anchor.quote ? "· 引文"
        : `· ${anchor.math ? "公式（整段）" : anchor.para ? "整段" : "全文"}`}</span></div>
    ${anchor.quote ? `<div class="quote">「<em>${esc(quoteLabel(anchor.quote))}</em>」</div>` : ""}
    <div class="editor">
      <textarea placeholder="写意见…（Ctrl+Enter 保存，Esc 取消）"></textarea>
      <div class="row">
        ${TAGS.map((t) => `<button class="tagbtn" data-t="${t}">${t}</button>`).join("")}
        <span class="hint">Ctrl+↵</span>
      </div>
    </div>`;
  document.body.appendChild(c);
  const qem = $(".quote em", c);
  if (qem) renderMathIn(qem);
  const ta = $("textarea", c);
  ta.value = n ? n.text : "";
  state.tags = n ? [...(n.tags || [])] : [];
  $$(".tagbtn", c).forEach((b) => {
    if (state.tags.includes(b.dataset.t)) b.classList.add("on");
    b.onclick = () => {
      b.classList.toggle("on");
      const t = b.dataset.t;
      state.tags = b.classList.contains("on")
        ? [...new Set([...state.tags, t])]
        : state.tags.filter((x) => x !== t);
    };
  });
  // 定位：贴着被批注的那一行浮出（fixed，不占正文流）
  let rect = anchor.rect || null;
  if (!rect && editId) {
    const m = $(`mark[data-id="${editId}"]`, docEl);
    if (m) rect = m.getBoundingClientRect();
  }
  if (!rect && anchor.para) {
    const p = $(`.para[data-i="${anchor.para}"]`, docEl);
    if (p) rect = p.getBoundingClientRect();
  }
  const W = 380, H = 200;
  const top = rect ? Math.min(window.innerHeight - 40, rect.bottom + 6)
                   : window.innerHeight / 2 - H / 2;
  const left = rect ? Math.max(12, Math.min(rect.left, window.innerWidth - W - 12))
                    : window.innerWidth / 2 - W / 2;
  c.style.position = "fixed";
  c.style.width = W + "px";
  c.style.left = left + "px";
  c.style.top = Math.max(64, Math.min(top, window.innerHeight - H)) + "px";
  c.style.zIndex = 90;
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  ta.onkeydown = async (e) => {
    if (e.key === "Escape") return c.remove();
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) return;
      try {
        await api("/api/notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          para: anchor.para, quote: anchor.quote || '',
          prefix: anchor.prefix || '', suffix: anchor.suffix || '',
          offset: anchor.offset || 0, text, tags: state.tags, id: editId,
        }),
        });
      } catch (err) {
        return toast("保存失败：" + err.message, 4000);   // 不关编辑器，草稿还在
      }
      c.remove();
      window.getSelection()?.removeAllRanges();
      await reload();
      toast(editId ? "已更新" : "已保存");
    }
  };
  c.onkeydown = (e) => {
    if (e.key === "Escape") c.remove();
  };
}

/* 视图与逐段导航 */
$("#btn-mode").onclick = () => setMode(state.mode === "focus" ? "all" : "focus");
$("#f-prev").onclick = () => gotoPara(state.cur - 1);
$("#f-next").onclick = () => gotoPara(state.cur + 1);
$("#f-ctx").onchange = (e) => { state.showCtx = e.target.checked; renderDoc(); layoutCards(); };
$("#f-done").onclick = () => toggleReview(currentPara());

/* 字号：正文与批注卡同比放缩（--fs），记在 localStorage */
const FS_KEY = "wmn:fs";
let fsValue = 1;
function applyFs(v) {
  fsValue = Math.min(1.5, Math.max(0.8, Math.round(v * 100) / 100));
  document.documentElement.style.setProperty("--fs", fsValue);
  localStorage.setItem(FS_KEY, String(fsValue));
  return fsValue;
}
const savedFs = parseFloat(localStorage.getItem(FS_KEY));
applyFs(Number.isFinite(savedFs) ? savedFs : 1);
$("#fs-minus").onclick = () => applyFs(fsValue - 0.05);
$("#fs-plus").onclick = () => applyFs(fsValue + 0.05);
function jumpNextUnreviewed() {
  const list = state.doc.paras;
  const start = currentPara();
  const next = list.find((p) => p.i > start && !isReviewed(p.i))
    || list.find((p) => !isReviewed(p.i));
  if (!next) return toast("全部段落都已审阅");
  if (state.mode !== "focus") setMode("focus");
  gotoPara(next.i);
}
function jumpNextNote(dir = 1) {
  const withNote = [...new Set(state.notes
    .filter((n) => n.para_anchor > 0 && visible(n))
    .map((n) => n.para_anchor))].sort((a, b) => a - b);
  if (!withNote.length) return toast("没有批注");
  const next = dir > 0
    ? withNote.find((i) => i > state.cur) ?? withNote[0]
    : [...withNote].reverse().find((i) => i < state.cur) ?? withNote[withNote.length - 1];
  if (state.mode === "focus") gotoPara(next);
  else { gotoPara(next); focusCard(state.notes.find((n) => n.para_anchor === next)?.id); }
}

/* 全文意见 */
$("#btn-general").onclick = () => openComposer({ para: 0, quote: "", prefix: "", suffix: "", offset: 0 });

/* 顶栏 */
$("#filters").onclick = (e) => {
  const b = e.target.closest(".chip");
  if (!b) return;
  $$(".chip").forEach((x) => x.classList.toggle("on", x === b));
  state.filter = b.dataset.f;
  renderDoc();          // v7 起卡片和正文一起渲染，筛完必须重画
  renderMap();
};

$("#btn-export").onclick = async () => {
  try {
    const r = await api("/api/export", { method: "POST" });
    toast(`已写入 ${r.path}（${r.count} 条）`, 3200);
  } catch (err) { toast("导出失败：" + err.message, 4000); }
};

$("#btn-copy").onclick = async () => {
  const lines = [`# ${state.doc.app_title}（${state.doc.title}）`, ""];
  let cur = null;
  for (const n of state.notes) {
    const k = n.para_anchor;
    if (k !== cur) {
      lines.push(`## ${k ? `P${k} ${n.para_head}…` : "全文"}`, "");
      cur = k;
    }
    lines.push(`- [${(n.tags || []).join("·") || "—"}]${isFixed(n) ? "（已回复）" : ""}`);
    if (n.quote_anchor) lines.push(`  > 「${n.quote_anchor.replace(/\n/g, " ")}」`);
    if (n.anchor === "orphan") lines.push("  > ⚠ 定位可能失效");
    lines.push(`  ${n.text}`, "");
  }
  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    toast(`已复制 ${state.notes.length} 条意见`);
  } catch {
    toast("复制失败：浏览器不允许访问剪贴板", 4000);
  }
};

/* 键盘 */
document.addEventListener("keydown", (e) => {
  const inInput = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
  if (inInput) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    const info = selectionInfo();
    openComposer(info || { para: 0, quote: "", prefix: "", suffix: "", offset: 0 });
    return;
  }
  if (e.key === "Escape") {
    $("#composer")?.remove();
    pillEl.hidden = true;
    return;
  }
  if (e.key === "f") { setMode(state.mode === "focus" ? "all" : "focus"); return; }
  if (e.key === "m") { toggleReview(currentPara()); return; }
  if (e.key === "u") { jumpNextUnreviewed(); return; }
  if (e.key === "n") { jumpNextNote(1); return; }
  if (e.key === "p") { jumpNextNote(-1); return; }
  if (e.key === "j" || e.key === "k" || e.key === "ArrowDown" || e.key === "ArrowUp") {
    const down = e.key === "j" || e.key === "ArrowDown";
    if (state.mode === "focus") {
      e.preventDefault();
      gotoPara(state.cur + (down ? 1 : -1));
      return;
    }
    const cards = $$(".card.inline", docEl).filter((c) => c.offsetParent);
    if (!cards.length) return;
    const i = cards.findIndex((c) => c.classList.contains("on"));
    const next = cards[Math.min(cards.length - 1, Math.max(0, down ? i + 1 : i - 1))];
    if (next) {
      next.focus({ preventScroll: false });
      const n = state.notes.find((x) => x.id === next.dataset.id);
      if (n) { focusCard(n.id); scrollToAnchor(n); }
    }
  }
});

/* ------------------------------------------------------------ 启动 */
async function reload() {
  const firstLoad = !state.doc;
  const d = await api("/api/doc");
  state.doc = d;
  _maxRound = null;              // 轮次缓存作废（v7.25）
  state.notes = d.notes;
  state.review = d.review || {};
  state.changes = d.changes || [];
  document.title = `${d.app_title} · ${d.title}`;
  $("#doc-title").textContent = `${d.app_title} · ${d.title}`;
  $("#doc-meta").textContent = `${d.totals.chars} 字 · ${d.totals.paras} 段 · ${d.hash} · ${d.mtime}`;
  // 计数用服务端 totals（v7.24 起后端也按「有没有 reply」算，单一真源）
  $("#c-open").textContent = d.totals.open;
  $("#c-all").textContent = d.notes.length;
  $("#c-done").textContent = d.totals.done;
  $("#c-orphan").textContent = d.totals.orphan;
  loadRead();
  state.mode = localStorage.getItem("wmn:mode") === "all" ? "all" : "focus";
  if (state.mode === "focus" && firstLoad) {
    // 打开页面自动跳过已标审阅的段，落在第一个未审阅段
    state.cur = startPara(d.paras);
    const skipped = d.paras.filter((p) => isReviewed(p.i)).length;
    if (skipped) {
      const at = state.cur;
      setTimeout(() => toast(`已跳过 ${skipped} 段已审阅，从 P${at} 继续`), 400);
    }
  }
  if (!d.paras.length) {
    docEl.innerHTML = '<p class="para empty-doc">文稿里还没有可批注的段落。</p>';
    $("#focusbar").hidden = true;
    $("#mapinfo").innerHTML = '<span>0 段</span>';
    return;
  }
  state.cur = Math.min(Math.max(1, state.cur || 1), d.paras.length);
  applyModeChrome();
  renderDoc();
  renderCards();
  renderMap();
}

window.addEventListener("resize", () => { syncStickyTop(); layoutCards(); });
document.fonts?.ready.then(() => layoutCards());
syncStickyTop();
new ResizeObserver(syncStickyTop).observe(document.querySelector(".topbar"));
reload().catch((e) => toast("加载失败：" + e.message, 6000));

/* Esc 关闭灯箱（v7.26） */
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#lb")?.hidden) { e.preventDefault(); closeLightbox(); }
});
initLightbox();
