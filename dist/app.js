import { OracleClient } from "./data-client.js?v=20261203-sync";

"use strict";

const byId = (id) => document.getElementById(id);
const calendar = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" });
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const settings = {
  daily: { limit: 7, label: "今日运势", action: "可以试试" },
  moment: { limit: 30, label: "此刻抽牌", action: "现在可以试试" },
  weekly: { limit: 4, label: "本周贵人", action: "可以这样开口" }
};
const dataClient = new OracleClient();
dataClient.loadCached();
let retryAction = null;
const moodButtons = document.querySelectorAll(".mood-button");
const modeButtons = document.querySelectorAll(".mode-button");
const displayCard = byId("display-card");
const historyDialog = byId("history-dialog");
const shareDialog = byId("share-dialog");
const cardDialog = byId("card-dialog");
const deckElement = byId("deck");
let view = "daily";
let mood = "default";
let currentResult = null;
let revision = 0;
let animationTimers = [];


function stopAnimation() {
  for (const timer of animationTimers) window.clearTimeout(timer);
  animationTimers = [];
}

function setPhase(phase) {
  const hero = document.querySelector(".hero");
  hero.dataset.phase = phase;
  hero.setAttribute("aria-busy", String(phase === "shuffling" || phase === "opening"));
  byId("hero-heading").hidden = phase !== "ready";
  byId("intro").hidden = phase !== "ready";
  byId("draw-view").hidden = phase !== "ready";
  byId("ritual-view").hidden = phase === "ready" || phase === "result";
  byId("result-view").hidden = phase !== "result";
  hero.setAttribute("aria-labelledby",
    phase === "ready" ? "main-title" : phase === "result" ? "result-title" : "ritual-title");
}

function periodDate(kind, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = type => parts.find(item => item.type === type).value;
  const date = new Date(`${part("year")}-${part("month")}-${part("day")}T00:00:00Z`);
  if (kind === "weekly") date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

function findCurrent(kind, period = periodDate(kind)) {
  if (kind === "moment") return undefined;
  return dataClient.cached.find(record => record.kind === kind && record.period === period);
}

function notice(message, retry = null, reset = false) {
  byId("connection-note").hidden = !message;
  byId("connection-message").textContent = message;
  byId("connection-retry").hidden = !retry;
  byId("connection-reset").hidden = !reset;
  retryAction = retry;
}

async function syncRecords() {
  try {
    await dataClient.refresh();
    updateLabels();
    if (dataClient.drawing) return true;
    if (dataClient.pending) notice("上次抽牌还没确认，点重试取回原来的那张牌。", resumeDraw);
    else notice("");
    return true;
  } catch (error) {
    notice("暂时无法同步；已缓存的牌和旧版记录仍可查看。", syncRecords);
    return false;
  }
}

function resumeDraw() {
  if (dataClient.pending && !["daily", "moment", "weekly"].includes(view)) showDraw(dataClient.pending.kind);
  return draw();
}

async function showRecord(record) {
  const requestRevision = revision;
  try {
    const value = await dataClient.get(record);
    if (revision !== requestRevision) return;
    if (value.revealed === false) showSealed(value);
    else showResult(value);
    notice(value.offline ? "当前离线，正在查看已缓存的牌面。" : "");
  } catch (error) {
    if (revision === requestRevision) notice(error.message, () => showRecord(record), error.code === "SESSION_CHANGED");
  }
}

function clearMood() {
  mood = "default";
  for (const button of moodButtons) button.setAttribute("aria-pressed", "false");
  byId("mood-hint").textContent = "不选也可以，直接抽一张。";
}

function paintCard(record) {
  deckElement.classList.remove("shuffling", "shaking", "dealing");
  deckElement.classList.toggle("dealt", Boolean(record));
  displayCard.disabled = !record;
  displayCard.setAttribute("aria-label", record ? "放大查看" + record.title : "等待抽牌");
  byId("stage-hint").textContent = record ? "点牌放大查看" : "";
  displayCard.classList.toggle("face", Boolean(record));
  displayCard.style.setProperty("--face-color", record?.color || "#795276");
  byId("card-symbol").textContent = record?.symbol || (view === "weekly" ? "✧" : "☾");
  byId("card-caption").textContent = record?.title || "✦";
}

function updateLabels() {
  const now = new Date();
  byId("today").dateTime = periodDate("daily", now);
  byId("today").textContent = calendar.format(now);
  const daily = findCurrent("daily");
  const weekly = findCurrent("weekly");
  byId("weekly-label").textContent = weekly ? "回看本周贵人" : "抽张贵人牌";
  if (view === "daily") {
    byId("draw-label").textContent = daily ? "回看今日牌" : "抽张今日牌";
    byId("mood-picker").hidden = Boolean(daily);
  } else if (view === "moment") {
    byId("draw-label").textContent = "抽张此刻牌";
    byId("mood-picker").hidden = false;
  } else if (view === "weekly") {
    byId("draw-label").textContent = weekly ? "回看本周贵人" : "抽张贵人牌";
    byId("mood-picker").hidden = true;
  }
}

function focusTitle(id) {
  byId(id).focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function showDraw(kind, focus = true) {
  stopAnimation();
  revision += 1;
  view = kind;
  currentResult = null;
  clearMood();
  const weekly = kind === "weekly";
  const title = byId("main-title");
  const accent = document.createElement("span");
  const moment = kind === "moment";
  accent.textContent = weekly ? "遇见怎样的人？" : moment ? "抽张心情牌。" : "抽张运势牌。";
  title.replaceChildren(weekly ? "这一周，" : moment ? "这一刻，" : "今天，", document.createElement("br"), accent);
  byId("intro").textContent = weekly
    ? "翻开一张牌，看看这周可以留意哪一类人。"
    : moment
      ? "随时都能抽，带着此刻的心情来。"
      : "每天固定一张，今天随时都能回看。";
  byId("mode-picker").hidden = weekly;
  for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === kind));
  byId("weekly-back").hidden = !weekly;
  byId("weekly-panel").hidden = weekly;
  setPhase("ready");
  byId("draw-button").disabled = false;
  for (const button of moodButtons) button.disabled = false;
  updateLabels();
  paintCard();
  if (focus) focusTitle("main-title");
}

function showResult(record) {
  stopAnimation();
  revision += 1;
  view = "result";
  currentResult = record;
  setPhase("result");
  byId("mode-picker").hidden = record.kind === "weekly";
  for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === record.kind));
  byId("draw-again-button").hidden = record.kind !== "moment";
  byId("result-back").textContent = record.kind === "moment" ? "← 返回此刻抽牌" : "← 返回首页";
  byId("weekly-panel").hidden = record.kind === "weekly";
  byId("result-kind").textContent = settings[record.kind].label + (record.source === "legacy" ? " · 旧版存档（仅本机）" : "");
  byId("result-title").textContent = record.title;
  byId("result-verse").textContent = record.verse;
  byId("result-verse").hidden = record.contentVersion !== 3;
  byId("reading-label").hidden = record.contentVersion !== 3;
  byId("result-reading").textContent = record.reading;
  byId("action-label").textContent = record.contentVersion === 3 ? "留给自己的问题" : settings[record.kind].action;
  byId("result-action").textContent = record.action;
  byId("result-action").parentElement.hidden = !record.action;
  byId("save-status").hidden = true;
  updateLabels();
  paintCard(record);
  byId("result-title").focus({ preventScroll: true });
}

function showSealed(record) {
  stopAnimation();
  revision += 1;
  view = "sealed";
  currentResult = record;
  setPhase("sealed");
  byId("mode-picker").hidden = record.kind === "weekly";
  for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === record.kind));
  byId("weekly-panel").hidden = record.kind === "weekly";
  byId("ritual-kind").textContent = settings[record.kind].label;
  byId("ritual-title").textContent = "你的牌，准备好了";
  byId("ritual-intro").textContent = "点开它，看看这一刻的解读。";
  byId("reveal-button").hidden = false;
  byId("reveal-button").disabled = false;
  paintCard();
  deckElement.classList.add("dealt");
  byId("stage-hint").textContent = "点一下，翻开你的牌";
  displayCard.disabled = false;
  displayCard.setAttribute("aria-label", "点开这张牌");
  displayCard.focus({ preventScroll: true });
}

async function revealCard() {
  if (view !== "sealed" || displayCard.disabled) return;
  const original = currentResult;
  const revealRevision = revision;
  displayCard.disabled = true;
  byId("reveal-button").disabled = true;
  byId("stage-hint").textContent = "正在取回你的牌";
  try {
    const record = await dataClient.reveal(original);
    if (revision !== revealRevision) return;
    view = "opening";
    setPhase("opening");
    paintCard(record);
    displayCard.disabled = true;
    byId("ritual-title").textContent = "正在翻开";
    byId("stage-hint").textContent = "正在翻开";
    notice("");
    if (reducedMotion.matches) { showResult(record); return; }
    animationTimers.push(window.setTimeout(() => {
      if (revision === revealRevision) showResult(record);
    }, 700));
  } catch (error) {
    if (revision !== revealRevision) return;
    showSealed(original);
    notice(error.message + " 这张牌已保留，可以重试翻开。", () => { showSealed(original); return revealCard(); }, error.code === "SESSION_CHANGED");
  }
}

function openCard() {
  if (view === "sealed") {
    revealCard();
    return;
  }
  if (view !== "result" || !currentResult) return;
  const record = currentResult;
  byId("detail-kind").textContent = settings[record.kind].label;
  byId("detail-title").textContent = record.title;
  byId("detail-caption").textContent = record.title;
  byId("detail-symbol").textContent = record.symbol;
  byId("detail-verse").textContent = record.verse;
  byId("detail-verse").hidden = record.contentVersion !== 3 && !record.action;
  byId("detail-reading-label").hidden = record.contentVersion !== 3;
  byId("detail-reading").textContent = record.reading;
  byId("detail-action-label").textContent = record.contentVersion === 3 ? "留给自己的问题" : settings[record.kind].action;
  byId("detail-action").textContent = record.action;
  byId("detail-action").parentElement.hidden = !record.action;
  byId("detail-card").style.setProperty("--face-color", record.color);
  cardDialog.showModal();
}

async function draw() {
  if (byId("draw-button").disabled || !["daily", "moment", "weekly"].includes(view)) return;
  const existing = dataClient.pending ? null : findCurrent(view);
  if (existing) { await showRecord(existing); return; }
  const pending = dataClient.pending;
  const kind = pending?.kind || view;
  const selectedMood = pending?.mood || mood;
  const drawRevision = revision;
  const startedAt = Date.now();
  view = "shuffling";
  currentResult = null;
  byId("draw-button").disabled = true;
  for (const button of moodButtons) button.disabled = true;
  setPhase("shuffling");
  byId("ritual-kind").textContent = settings[kind].label;
  byId("ritual-title").textContent = pending ? "取回上次的牌" : "正在洗牌";
  byId("ritual-intro").textContent = "把这一刻留给自己。";
  byId("reveal-button").hidden = true;
  byId("stage-hint").textContent = "正在洗牌";
  notice("");
  if (!reducedMotion.matches) {
    deckElement.classList.add("shuffling");
    document.querySelector(".hero").scrollIntoView({ block: "start", behavior: "instant" });
    for (const [delay, state, title] of [[1200, "shaking", "轻轻摇一摇"], [2100, "dealing", "为你抽出一张"]]) {
      animationTimers.push(window.setTimeout(() => {
        if (revision !== drawRevision) return;
        deckElement.classList.remove("shuffling", "shaking", "dealing");
        deckElement.classList.add(state);
        byId("ritual-title").textContent = title;
        byId("stage-hint").textContent = title;
      }, delay));
    }
    animationTimers.push(window.setTimeout(() => {
      if (revision === drawRevision) byId("ritual-title").textContent = "正在确认这张牌";
    }, 3200));
  }
  try {
    const record = await dataClient.draw(kind, selectedMood);
    if (!reducedMotion.matches) await new Promise(resolve => window.setTimeout(resolve, Math.max(0, 3200 - (Date.now() - startedAt))));
    if (revision !== drawRevision) { updateLabels(); return; }
    if (record.revealed) showResult(record);
    else showSealed(record);
  } catch (error) {
    if (revision !== drawRevision) return;
    showDraw(kind, false);
    mood = selectedMood;
    const selected = [...moodButtons].find(button => button.dataset.mood === mood);
    if (selected) { selected.setAttribute("aria-pressed", "true"); byId("mood-hint").textContent = selected.dataset.hint; }
    notice(error.message, () => draw(), error.code === "SESSION_CHANGED" || error.code === "HTTP_410");
    if (dataClient.pending) byId("draw-label").textContent = "继续上次抽牌";
  }
}

function renderHistoryList(list, entries) {
  list.replaceChildren();
  for (const record of entries) {
    const item = document.createElement("button");
    const symbol = document.createElement("span");
    const body = document.createElement("span");
    const context = document.createElement("small");
    item.type = "button";
    item.className = "history-item";
    symbol.className = "symbol";
    symbol.setAttribute("aria-hidden", "true");
    symbol.textContent = record.revealed === false ? "✦" : record.symbol;
    const timestamp = new Date(record.drawnAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
    context.textContent = timestamp + " · " + settings[record.kind].label;
    body.append(record.revealed === false ? "有一张牌等你翻开" : record.title, context);
    item.append(symbol, body);
    item.addEventListener("click", () => { historyDialog.close(); void showRecord(record); });
    list.append(item);
  }
}

let historyLoading = false;
async function openHistory() {
  if (!historyDialog.open) historyDialog.showModal();
  renderHistoryList(byId("history-list"), dataClient.cached);
  const legacy = dataClient.legacyRecords();
  byId("legacy-history").hidden = legacy.length === 0;
  renderHistoryList(byId("legacy-list"), legacy);
  if (historyLoading) return;
  historyLoading = true;
  byId("history-status").textContent = "正在同步记录……";
  byId("history-retry").hidden = true;
  try {
    await dataClient.refresh();
    renderHistoryList(byId("history-list"), dataClient.cached);
    byId("history-status").textContent = "已同步当前浏览器会话的记录。";
    updateLabels();
  } catch {
    byId("history-status").textContent = "暂时无法连接，显示最近缓存的记录。旧版存档仍保留在本机。";
    byId("history-retry").hidden = false;
  } finally {
    historyLoading = false;
    byId("history-empty").hidden = dataClient.cached.length > 0;
  }
}

function shareImage(record) {
  const canvas = document.createElement("canvas");
  canvas.width = 840;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("Canvas unavailable");
  const wrap = (text, size) => {
    pen.font = `${size}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    const lines = [];
    for (const paragraph of text.split("\n")) {
      let line = "";
      for (const character of Array.from(paragraph)) {
        if (line && pen.measureText(line + character).width > 660) {
          lines.push(line); line = "";
        }
        line += character;
      }
      lines.push(line);
    }
    return lines;
  };
  let contentEnd = 850;
  const blocks = record.contentVersion === 3 ? [
    { text: record.verse, size: 38, height: 56, color: "#f2d493", align: "center", gap: 30 },
    { text: "解读", size: 25, height: 36, color: "#f2d493", align: "left", gap: 12 },
    { text: record.reading, size: 29, height: 45, color: "#eee5f5", align: "left", gap: 32 },
    { text: "留给自己的问题", size: 25, height: 36, color: "#f2d493", align: "left", gap: 12 },
    { text: record.action, size: 32, height: 48, color: "#fff5e4", align: "left", gap: 20 }
  ].map(block => {
    const lines = wrap(block.text, block.size), y = contentEnd;
    contentEnd += lines.length * block.height + block.gap;
    return { ...block, lines, y };
  }) : [];
  canvas.height = blocks.length ? Math.max(1300, contentEnd + 110) : 1100;

  const backdrop = pen.createRadialGradient(420, 470, 15, 420, 520, 650);
  backdrop.addColorStop(0, record.color);
  backdrop.addColorStop(.58, "#302449");
  backdrop.addColorStop(1, "#191630");
  pen.fillStyle = backdrop;
  pen.fillRect(0, 0, 840, canvas.height);
  pen.strokeStyle = "#e5c487";
  pen.lineWidth = 3;
  pen.strokeRect(28, 28, 784, canvas.height - 56);
  pen.globalAlpha = .45;
  pen.lineWidth = 1;
  pen.strokeRect(44, 44, 752, canvas.height - 88);
  for (const radius of [159, 179]) {
    pen.beginPath();
    pen.arc(420, 432, radius, 0, 2 * Math.PI);
    pen.stroke();
  }
  for (const [x, y] of [[108, 184], [180, 274], [698, 217], [647, 317], [188, 620], [680, 570]]) {
    pen.beginPath();
    pen.moveTo(x - 7, y);
    pen.lineTo(x + 7, y);
    pen.moveTo(x, y - 7);
    pen.lineTo(x, y + 7);
    pen.stroke();
  }
  pen.globalAlpha = 1;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = "#f2d493";
  pen.font = '42px "Microsoft YaHei", "PingFang SC", sans-serif';
  pen.fillText(settings[record.kind].label, 420, 150, 700);
  pen.font = '205px "Segoe UI Symbol", Georgia, serif';
  pen.fillText(record.symbol, 420, 436, 270);
  pen.fillStyle = "#fff5e4";
  pen.font = 'bold 76px "Microsoft YaHei", "PingFang SC", sans-serif';
  pen.fillText(record.title, 420, 750, 680);
  if (blocks.length) {
    for (const block of blocks) {
      pen.font = `${block.size}px "Microsoft YaHei", "PingFang SC", sans-serif`;
      pen.fillStyle = block.color; pen.textAlign = block.align;
      block.lines.forEach((text, index) => pen.fillText(text, block.align === "left" ? 90 : 420, block.y + index * block.height));
    }
  } else {
    const lines = wrap(record.action ? record.verse : record.reading, 34);
    lines.forEach((text, index) => pen.fillText(text, 420, 850 + (index - (lines.length - 1) / 2) * 48));
  }
  pen.textAlign = "center";
  pen.fillStyle = "#d5c5e3";
  pen.font = '28px "Microsoft YaHei", "PingFang SC", sans-serif';
  pen.fillText("娱乐抽牌", 420, canvas.height - 95);
  return canvas.toDataURL("image/png");
}

function showShare() {
  if (!currentResult) return;
  try {
    const url = shareImage(currentResult);
    byId("share-image").src = url;
    byId("share-image").alt = currentResult.title + " · " + (currentResult.action ? currentResult.verse : currentResult.reading);
    byId("download-link").href = url;
    byId("download-link").download = currentResult.title + ".png";
    shareDialog.showModal();
  } catch {
    byId("save-status").textContent = "图片暂时无法生成，可以截图保存牌面。";
    byId("save-status").hidden = false;
  }
}

for (const button of moodButtons) {
  button.addEventListener("click", () => {
    const next = button.dataset.mood === mood ? "default" : button.dataset.mood;
    clearMood();
    if (next === "default") return;
    mood = next;
    button.setAttribute("aria-pressed", "true");
    byId("mood-hint").textContent = button.dataset.hint;
  });
}
for (const button of modeButtons) {
  button.addEventListener("click", () => showDraw(button.dataset.mode));
}
byId("draw-again-button").addEventListener("click", () => showDraw("moment"));
byId("draw-button").addEventListener("click", draw);
byId("reveal-button").addEventListener("click", revealCard);
byId("ritual-back").addEventListener("click", () => showDraw(currentResult?.kind || dataClient.pending?.kind || "daily"));
displayCard.addEventListener("click", openCard);
byId("weekly-button").addEventListener("click", () => {
  const record = findCurrent("weekly");
  showDraw("weekly");
  if (record) void showRecord(record);
});
for (const id of ["home-button", "weekly-back"]) {
  byId(id).addEventListener("click", () => showDraw("daily"));
}
byId("result-back").addEventListener("click", () => showDraw(currentResult?.kind === "moment" ? "moment" : "daily"));
byId("history-button").addEventListener("click", openHistory);
byId("save-button").addEventListener("click", showShare);
for (const dialog of [historyDialog, shareDialog, cardDialog]) {
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom;
    if (outside) dialog.close();
  });
}
window.addEventListener("focus", updateLabels);
window.addEventListener("storage", updateLabels);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateLabels();
});
window.setInterval(updateLabels, 30_000);
showDraw("daily", false);

byId("connection-retry").addEventListener("click", () => { if (retryAction) void retryAction(); });
byId("connection-reset").addEventListener("click", () => {
  dataClient.discardPending();
  notice("已开始新的会话请求；原有缓存和旧版存档仍保留。", syncRecords);
  showDraw("daily");
});
byId("history-retry").addEventListener("click", openHistory);
window.addEventListener("online", () => { void syncRecords(); });
window.addEventListener("offline", () => notice("当前离线。已缓存的已翻牌面和旧版记录仍可查看，联网后可重试。", syncRecords));
void syncRecords();
