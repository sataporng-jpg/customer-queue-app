const STORAGE_KEY = "customerQueuePwaState";
const SETTINGS_KEY = "customerQueuePwaSettings";

const todayKey = () => new Date().toISOString().slice(0, 10);
const nowText = () => new Date().toLocaleString("th-TH");

const defaultState = () => ({
  activeDate: todayKey(),
  nextQueueNo: 1,
  active: [],
  history: []
});

let state = loadState();
let settings = loadSettings();

const els = {
  tabs: document.querySelectorAll(".tab"),
  views: {
    queue: document.getElementById("queueView"),
    history: document.getElementById("historyView"),
    settings: document.getElementById("settingsView")
  },
  form: document.getElementById("customerForm"),
  queueList: document.getElementById("queueList"),
  historyList: document.getElementById("historyList"),
  nextQueueLabel: document.getElementById("nextQueueLabel"),
  queueCount: document.getElementById("queueCount"),
  todayLabel: document.getElementById("todayLabel"),
  newDayBtn: document.getElementById("newDayBtn"),
  syncAllBtn: document.getElementById("syncAllBtn"),
  settingsForm: document.getElementById("settingsForm"),
  sheetUrl: document.getElementById("sheetUrl"),
  syncStatus: document.getElementById("syncStatus"),
  testSyncBtn: document.getElementById("testSyncBtn"),
  template: document.getElementById("queueCardTemplate")
};

init();

function init() {
  resetIfNewDay();
  els.sheetUrl.value = settings.sheetUrl || "";
  bindEvents();
  render();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("service-worker.js").catch(() => {});
  }
}

function bindEvents() {
  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  els.form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(els.form).entries());
    const item = {
      id: crypto.randomUUID(),
      date: state.activeDate,
      queueNo: state.nextQueueNo,
      name: data.name.trim() || "ไม่ระบุชื่อ",
      gender: data.gender || "ไม่ระบุ",
      description: data.description.trim(),
      woodCount: Number(data.woodCount || 0),
      price: Number(data.price || 0),
      status: data.status || "รอดำเนินการ",
      note: data.note.trim(),
      createdAt: nowText(),
      sortTime: Date.now(),
      finishedAt: "",
      synced: false
    };

    state.active.push(item);
    state.nextQueueNo += 1;
    saveState();
    els.form.reset();
    render();
    await syncItem(item, "upsert");
  });

  els.newDayBtn.addEventListener("click", () => {
    if (!confirm("เริ่มวันใหม่และล้างคิวที่ยังค้างอยู่ใช่ไหม")) return;
    startNewDay();
  });

  els.settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    settings.sheetUrl = els.sheetUrl.value.trim();
    saveSettings();
    setSyncStatus(settings.sheetUrl ? "บันทึก URL แล้ว" : "ยังไม่ได้ตั้งค่า Google Sheet");
  });

  els.testSyncBtn.addEventListener("click", async () => {
    await postToSheet({ action: "ping", payload: { testedAt: nowText() } });
  });

  els.syncAllBtn.addEventListener("click", syncAll);
}

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || defaultState();
  } catch {
    return defaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function resetIfNewDay() {
  if (state.activeDate !== todayKey()) {
    state.activeDate = todayKey();
    state.nextQueueNo = 1;
    state.active = [];
    saveState();
  }
}

function startNewDay() {
  state.activeDate = todayKey();
  state.nextQueueNo = 1;
  state.active = [];
  saveState();
  render();
}

function switchTab(tabName) {
  els.tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === tabName));
  Object.entries(els.views).forEach(([key, view]) => {
    view.classList.toggle("active", key === tabName);
  });
}

function render() {
  els.todayLabel.textContent = new Date().toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
  els.queueCount.textContent = `${state.active.length} คิว`;
  els.nextQueueLabel.textContent = `คิวถัดไป #${state.nextQueueNo}`;
  renderList(els.queueList, state.active, true);
  renderList(els.historyList, state.history, false);
}

function renderList(target, items, isActive) {
  target.innerHTML = "";
  if (!items.length) {
    target.innerHTML = `<div class="empty">${isActive ? "ยังไม่มีคิววันนี้" : "ยังไม่มีรายการที่เสร็จแล้ว"}</div>`;
    return;
  }

  items
    .slice()
    .sort((a, b) => (isActive ? a.queueNo - b.queueNo : (b.finishedSort || 0) - (a.finishedSort || 0)))
    .forEach((item) => target.appendChild(createCard(item, isActive)));
}

function createCard(item, isActive) {
  const card = els.template.content.firstElementChild.cloneNode(true);
  card.querySelector(".queue-no").textContent = `คิว #${item.queueNo}`;
  card.querySelector(".customer-name").textContent = item.name;

  const pill = card.querySelector(".status-pill");
  pill.textContent = item.status;
  pill.classList.toggle("status-paid", item.status === "ชำระเงินแล้ว");
  pill.classList.toggle("status-unpaid-done", item.status === "เสร็จแล้วยังไม่ชำระเงิน");
  pill.classList.toggle("status-finished", item.status === "ทำรายการเสร็จแล้ว");

  const details = card.querySelector(".details");
  [
    ["เพศ", item.gender],
    ["ลักษณะ", item.description || "-"],
    ["จำนวนไม้", item.woodCount.toLocaleString("th-TH")],
    ["ราคา", formatMoney(item.price)],
    ["สร้างเมื่อ", item.createdAt],
    ["หมายเหตุ", item.note || "-"]
  ].forEach(([label, value]) => {
    const wrap = document.createElement("div");
    wrap.innerHTML = `<dt>${label}</dt><dd>${value}</dd>`;
    details.appendChild(wrap);
  });

  const actions = card.querySelector(".card-actions");
  if (isActive) {
    actions.append(
      actionButton("ชำระเงินแล้ว", () => updateStatus(item.id, "ชำระเงินแล้ว")),
      actionButton("เสร็จแล้วยังไม่ชำระเงิน", () => updateStatus(item.id, "เสร็จแล้วยังไม่ชำระเงิน")),
      actionButton("ทำรายการเสร็จแล้ว", () => finishItem(item.id), "danger")
    );
  } else {
    actions.append(actionButton(item.synced ? "ซิงก์แล้ว" : "ซิงก์อีกครั้ง", () => syncItem(item, "upsert")));
  }
  return card;
}

function actionButton(label, onClick, extraClass = "") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `small-action ${extraClass}`.trim();
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

async function updateStatus(id, status) {
  const item = state.active.find((entry) => entry.id === id);
  if (!item) return;
  item.status = status;
  item.synced = false;
  saveState();
  render();
  await syncItem(item, "upsert");
}

async function finishItem(id) {
  const index = state.active.findIndex((entry) => entry.id === id);
  if (index < 0) return;
  const [item] = state.active.splice(index, 1);
  item.status = "ทำรายการเสร็จแล้ว";
  item.finishedAt = nowText();
  item.finishedSort = Date.now();
  item.synced = false;
  state.history.unshift(item);
  saveState();
  render();
  await syncItem(item, "upsert");
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString("th-TH", {
    style: "currency",
    currency: "THB",
    maximumFractionDigits: 0
  });
}

async function syncItem(item, action) {
  if (!settings.sheetUrl) {
    setSyncStatus("บันทึกในเครื่องแล้ว ยังไม่ได้ตั้งค่า Google Sheet");
    return;
  }

  try {
    await postToSheet({ action, payload: item });
    item.synced = true;
    saveState();
    render();
  } catch {
    item.synced = false;
    saveState();
    setSyncStatus("ซิงก์ไม่สำเร็จ ตรวจสอบ Web App URL หรือสิทธิ์ของ Apps Script");
  }
}

async function syncAll() {
  const allItems = [...state.active, ...state.history];
  if (!allItems.length) {
    setSyncStatus("ไม่มีข้อมูลให้ซิงก์");
    return;
  }

  try {
    await postToSheet({ action: "bulkUpsert", payload: allItems });
    allItems.forEach((item) => {
      item.synced = true;
    });
    saveState();
    render();
    setSyncStatus("ซิงก์ข้อมูลทั้งหมดแล้ว");
  } catch {
    setSyncStatus("ซิงก์ไม่สำเร็จ ตรวจสอบ Web App URL หรือสิทธิ์ของ Apps Script");
  }
}

async function postToSheet(body) {
  if (!settings.sheetUrl) {
    setSyncStatus("กรุณาวาง Web App URL ก่อน");
    return;
  }

  setSyncStatus("กำลังซิงก์...");
  const response = await fetch(settings.sheetUrl, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body)
  });
  setSyncStatus(response ? "ส่งข้อมูลไป Google Sheet แล้ว" : "ส่งข้อมูลแล้ว");
}

function setSyncStatus(message) {
  els.syncStatus.textContent = message;
}
