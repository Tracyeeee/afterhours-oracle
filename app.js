"use strict";

const byId = (id) => document.getElementById(id);
const calendar = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" });
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const settings = {
  daily: { deck: dailyDeck, limit: 7, label: "今日运势", action: "可以试试" },
  moment: { deck: dailyDeck, limit: 30, label: "此刻抽牌", action: "现在可以试试" },
  weekly: { deck: weeklyDeck, limit: 4, label: "本周贵人", action: "可以这样开口" }
};
const memory = { daily: [], moment: [], weekly: [] };
const volatileStorage = new Set();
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

function periodDate(kind, now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (kind === "weekly") date.setDate(date.getDate() - (date.getDay() + 6) % 7);
  const pad = (value) => String(value).padStart(2, "0");
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
}

function storageKey(kind) {
  return "afterhours-oracle:v1:" + kind;
}

function records(kind) {
  if (volatileStorage.has(kind)) return memory[kind];
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey(kind)) || "[]");
    if (Array.isArray(entries)) return entries;
  } catch {
    // An unavailable storage area still allows draws until the tab closes.
  }
  return memory[kind];
}

function saveRecord(record) {
  const { kind } = record;
  const entries = [record, ...records(kind).filter((entry) =>
    kind === "moment" ? entry.id !== record.id : entry.period !== record.period)]
    .slice(0, settings[kind].limit);
  memory[kind] = entries;
  try {
    localStorage.setItem(storageKey(kind), JSON.stringify(entries));
  } catch {
    // Preserve the result in memory when the browser blocks persistence.
    volatileStorage.add(kind);
  }
}

function findCurrent(kind, period = periodDate(kind)) {
  if (kind === "moment") return undefined;
  return records(kind).find((record) => record.period === period);
}

function getOrDraw(kind, selectedMood) {
  const now = new Date();
  const period = periodDate(kind, now);
  const existing = findCurrent(kind, period);
  if (existing) return existing;
  const deck = settings[kind].deck;
  const card = deck[Math.floor(Math.random() * deck.length)];
  const [reading, action] = kind === "weekly" ? [card.reading, card.action] : card.messages[selectedMood];
  const { title, symbol, color, verse } = card;
  const id = kind === "moment" ? crypto.randomUUID() : period;
  const result = { id, kind, period, drawnAt: now.toISOString(), title, symbol, color, verse, reading, action, revealed: false };
  saveRecord(result);
  return result;
}

function clearMood() {
  mood = "default";
  for (const button of moodButtons) button.setAttribute("aria-pressed", "false");
}

function paintCard(record) {
  deckElement.classList.remove("shuffling", "dealt");
  displayCard.classList.remove("flipping", "revealing");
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
      ? "带着现在的心情来，每次都可以重新抽。"
      : "每天一张，今天随时回来，都能看到这张牌。";
  byId("mode-picker").hidden = weekly;
  for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === kind));
  byId("weekly-back").hidden = !weekly;
  byId("weekly-panel").hidden = weekly;
  byId("draw-view").hidden = false;
  byId("result-view").hidden = true;
  byId("draw-button").disabled = false;
  for (const button of moodButtons) button.disabled = false;
  document.querySelector(".hero").setAttribute("aria-labelledby", "main-title");
  updateLabels();
  paintCard();
  if (focus) focusTitle("main-title");
}

function showResult(record, animate = false) {
  if (record.revealed === false) {
    record = { ...record, revealed: true };
    saveRecord(record);
  }
  revision += 1;
  view = "result";
  currentResult = record;
  byId("draw-view").hidden = true;
  byId("result-view").hidden = false;
  byId("mode-picker").hidden = record.kind === "weekly";
  for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === record.kind));
  byId("draw-again-button").hidden = record.kind !== "moment";
  byId("result-back").textContent = record.kind === "moment" ? "← 返回此刻抽牌" : "← 返回首页";
  byId("weekly-panel").hidden = record.kind === "weekly";
  document.querySelector(".hero").setAttribute("aria-labelledby", "result-title");
  byId("result-kind").textContent = settings[record.kind].label;
  byId("result-title").textContent = record.title;
  byId("result-reading").textContent = record.reading;
  byId("action-label").textContent = settings[record.kind].action;
  byId("result-action").textContent = record.action;
  byId("save-status").hidden = true;
  updateLabels();
  paintCard(record);
  if (animate) displayCard.classList.add("revealing");
  focusTitle("result-title");
}

function showSealed(record, animate = false) {
  showDraw(record.kind, false);
  view = "sealed";
  currentResult = record;
  byId("mood-picker").hidden = true;
  byId("intro").textContent = "牌已经为你抽好。点一下，看看它想对你说什么。";
  byId("draw-button").disabled = false;
  byId("draw-label").textContent = "点开这张牌";
  byId("stage-hint").textContent = "点一下，翻开你的牌";
  displayCard.disabled = false;
  displayCard.setAttribute("aria-label", "点开这张牌");
  if (animate) deckElement.classList.add("dealt");
  byId("card-stage").scrollIntoView({ block: "center", behavior: "instant" });
  displayCard.focus({ preventScroll: true });
}

function revealCard() {
  if (view !== "sealed" || displayCard.disabled) return;
  const record = currentResult;
  const revealRevision = revision;
  displayCard.disabled = true;
  byId("draw-button").disabled = true;
  byId("stage-hint").textContent = "正在翻开";
  if (reducedMotion.matches) {
    showResult(record);
    return;
  }
  displayCard.classList.add("flipping");
  window.setTimeout(() => {
    if (revision === revealRevision) showResult(record, true);
  }, 280);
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
  byId("detail-reading").textContent = record.reading;
  byId("detail-action-label").textContent = settings[record.kind].action;
  byId("detail-action").textContent = record.action;
  byId("detail-card").style.setProperty("--face-color", record.color);
  cardDialog.showModal();
}

async function draw() {
  if (byId("draw-button").disabled) return;
  if (view === "sealed") {
    revealCard();
    return;
  }
  const existing = findCurrent(view);
  if (existing) {
    if (existing.revealed === false) showSealed(existing);
    else showResult(existing);
    return;
  }
  const kind = view;
  const selectedMood = mood;
  const drawRevision = revision;
  view = "shuffling";
  byId("draw-button").disabled = true;
  for (const button of moodButtons) button.disabled = true;
  const choose = () => revision === drawRevision ? getOrDraw(kind, selectedMood) : null;
  let result;
  try {
    result = navigator.locks ? await navigator.locks.request(storageKey(kind), choose) : choose();
  } catch {
    result = choose();
  }
  if (revision !== drawRevision || !result) return;
  if (reducedMotion.matches) {
    showSealed(result);
    return;
  }
  byId("draw-label").textContent = "正在洗牌";
  byId("stage-hint").textContent = "洗一洗，摇一摇……";
  byId("mood-picker").hidden = true;
  deckElement.classList.add("shuffling");
  byId("card-stage").scrollIntoView({ block: "center", behavior: "instant" });
  window.setTimeout(() => {
    if (revision === drawRevision) showSealed(result, true);
  }, 2800);
}

function openHistory() {
  const entries = [...records("daily"), ...records("moment"), ...records("weekly")]
    .sort((first, second) => second.drawnAt.localeCompare(first.drawnAt));
  const list = byId("history-list");
  list.replaceChildren();
  byId("history-empty").hidden = entries.length > 0;
  for (const record of entries) {
    const item = document.createElement("button");
    const symbol = document.createElement("span");
    const body = document.createElement("span");
    const context = document.createElement("small");
    const arrow = document.createElement("span");
    item.type = "button";
    item.className = "history-item";
    symbol.className = "symbol";
    symbol.setAttribute("aria-hidden", "true");
    symbol.textContent = record.symbol;
    const timestamp = record.kind === "moment"
      ? new Date(record.drawnAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })
      : record.period;
    context.textContent = timestamp + " · " + settings[record.kind].label;
    body.append(record.title, context);
    arrow.textContent = "→";
    arrow.setAttribute("aria-hidden", "true");
    item.append(symbol, body, arrow);
    item.addEventListener("click", () => {
      historyDialog.close();
      if (record.revealed === false) showSealed(record);
      else showResult(record);
    });
    list.append(item);
  }
  historyDialog.showModal();
}

function shareImage(record) {
  const canvas = document.createElement("canvas");
  canvas.width = 840;
  canvas.height = 1100;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("Canvas unavailable");

  const backdrop = pen.createRadialGradient(420, 470, 15, 420, 520, 650);
  backdrop.addColorStop(0, record.color);
  backdrop.addColorStop(.58, "#302449");
  backdrop.addColorStop(1, "#191630");
  pen.fillStyle = backdrop;
  pen.fillRect(0, 0, 840, 1100);
  pen.strokeStyle = "#e5c487";
  pen.lineWidth = 3;
  pen.strokeRect(28, 28, 784, 1044);
  pen.globalAlpha = .45;
  pen.lineWidth = 1;
  pen.strokeRect(44, 44, 752, 1012);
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
  pen.font = '41px "Microsoft YaHei", "PingFang SC", sans-serif';
  pen.fillText(record.verse, 420, 845, 680);
  pen.fillStyle = "#d5c5e3";
  pen.font = '28px "Microsoft YaHei", "PingFang SC", sans-serif';
  pen.fillText("娱乐抽牌", 420, 980);
  return canvas.toDataURL("image/png");
}

function showShare() {
  if (!currentResult) return;
  try {
    const url = shareImage(currentResult);
    byId("share-image").src = url;
    byId("share-image").alt = currentResult.title + " · " + currentResult.verse;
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
  });
}
for (const button of modeButtons) {
  button.addEventListener("click", () => showDraw(button.dataset.mode));
}
byId("draw-again-button").addEventListener("click", () => showDraw("moment"));
byId("draw-button").addEventListener("click", draw);
displayCard.addEventListener("click", openCard);
byId("weekly-button").addEventListener("click", () => {
  const record = findCurrent("weekly");
  showDraw("weekly");
  if (record?.revealed === false) showSealed(record);
  else if (record) showResult(record);
});
for (const id of ["home-button", "weekly-back"]) {
  byId(id).addEventListener("click", () => showDraw("daily"));
}
byId("result-back").addEventListener("click", () => showDraw(currentResult?.kind === "moment" ? "moment" : "daily"));
byId("history-button").addEventListener("click", openHistory);
byId("save-button").addEventListener("click", showShare);
window.addEventListener("focus", updateLabels);
window.addEventListener("storage", updateLabels);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateLabels();
});
window.setInterval(updateLabels, 30_000);
showDraw("daily", false);
