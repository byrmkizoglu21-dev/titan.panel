const state = {
  host: localStorage.getItem("titan_api_host") || "http://100.64.0.1:5000",
  token: localStorage.getItem("titan_api_token") || "titan1234",
  orders: []
};

const serverDot = document.getElementById("serverDot");
const serverStatusText = document.getElementById("serverStatusText");
const settingsPanel = document.getElementById("settingsPanel");
const apiHostInput = document.getElementById("apiHost");
const apiTokenInput = document.getElementById("apiToken");
const terminalOutput = document.getElementById("terminalOutput");
const ordersList = document.getElementById("ordersList");
const searchOrder = document.getElementById("searchOrder");

apiHostInput.value = state.host;
apiTokenInput.value = state.token;

function cleanAscii(val) {
  return String(val || "").replace(/[^\x20-\x7E]/g, "").trim();
}

function addLog(msg, type = "info") {
  const time = new Date().toLocaleTimeString("tr-TR");
  const div = document.createElement("div");
  div.className = `log-line ${type}`;
  div.textContent = `[${time}] ${msg}`;
  terminalOutput.appendChild(div);
  terminalOutput.scrollTop = terminalOutput.scrollHeight;
}

async function apiRequest(endpoint, method = "GET", body = null) {
  const host = cleanAscii(state.host).replace(/\/+$/, "");
  const token = cleanAscii(state.token) || "titan1234";
  const url = `${host}${endpoint}`;
  const options = {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-API-Token": token
    }
  };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return await response.json();
}

async function checkServerStatus() {
  try {
    const data = await apiRequest("/api/status");
    serverDot.classList.add("online");
    serverStatusText.textContent = `VDS Aktif • ${data.bot_state || "Hazır"}`;
    addLog("VDS sunucu bağlantısı doğrulandı.", "success");
    return true;
  } catch (err) {
    serverDot.classList.remove("online");
    serverStatusText.textContent = "VDS Bağlantısı Yok (Tailscale Kontrol Et)";
    addLog(`Bağlantı hatası: ${err.message}`, "error");
    return false;
  }
}

async function loadDashboardData() {
  addLog("Sipariş ve kargo verileri çekiliyor...");
  try {
    const data = await apiRequest("/api/orders");
    state.orders = data.orders || [];

    document.getElementById("statTotal").textContent = data.stats?.total ?? state.orders.length;
    document.getElementById("statShipping").textContent = data.stats?.shipping ?? 0;
    document.getElementById("statDelivered").textContent = data.stats?.delivered ?? 0;
    document.getElementById("statReturned").textContent = data.stats?.returned ?? 0;

    renderOrders(state.orders);
    addLog(`${state.orders.length} kayıt güncellendi.`, "success");
  } catch (err) {
    addLog(`Veri çekme hatası: ${err.message}`, "error");
  }
}

function renderOrders(list) {
  if (!list.length) {
    ordersList.innerHTML = `<div class="empty-state">Görüntülenecek sipariş bulunamadı.</div>`;
    return;
  }

  ordersList.innerHTML = list.map(o => {
    const cleanPhone = (o.phone || "").replace(/\D/g, "");
    const waPhone = cleanPhone.startsWith("90") ? cleanPhone : `90${cleanPhone.replace(/^0/, "")}`;
    const waText = encodeURIComponent(`Merhaba ${o.customer}, Titan Kılıf siparişiniz (${o.kp_code || "Kargo"}) hakkında bilgilendirme: ${o.status}`);

    return `
      <div class="order-card">
        <div class="order-top">
          <span class="customer-name">${o.customer || "İsimsiz Müşteri"}</span>
          <span class="badge">${o.status || "Beklemede"}</span>
        </div>
        <div style="font-size:0.82rem; color:#cbd5e1;">${o.product || "Özel Tasarım Kılıf"}</div>
        <div class="order-meta">
          <span>KP: <strong>${o.kp_code || "-"}</strong></span>
          ${cleanPhone ? `<a class="wa-link" href="https://wa.me/${waPhone}?text=${waText}" target="_blank">WhatsApp Mesaj ↗</a>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

document.getElementById("btnSettings").addEventListener("click", () => {
  settingsPanel.classList.toggle("hidden");
});

document.getElementById("btnCloseSettings").addEventListener("click", () => {
  settingsPanel.classList.add("hidden");
});

document.getElementById("btnSaveSettings").addEventListener("click", async () => {
  state.host = cleanAscii(apiHostInput.value);
  state.token = cleanAscii(apiTokenInput.value) || "titan1234";
  localStorage.setItem("titan_api_host", state.host);
  localStorage.setItem("titan_api_token", state.token);
  settingsPanel.classList.add("hidden");
  addLog("Yeni VDS ayarları kaydedildi.");
  if (await checkServerStatus()) {
    loadDashboardData();
  }
});

document.getElementById("btnRunBot").addEventListener("click", async () => {
  addLog("VDS üzerinde bot.py tetikleniyor...");
  try {
    const res = await apiRequest("/api/run-bot", "POST");
    addLog(res.message || "Bot çalışmaya başladı.", "success");
  } catch (err) {
    addLog(`Bot başlatılamadı: ${err.message}`, "error");
  }
});

document.getElementById("btnRefreshData").addEventListener("click", async () => {
  if (await checkServerStatus()) {
    await loadDashboardData();
  }
});

document.getElementById("btnExportExcel").addEventListener("click", async () => {
  addLog("Excel özeti oluşturulup Telegram'a gönderiliyor...");
  try {
    const res = await apiRequest("/api/send-excel", "POST");
    addLog(res.message || "Excel Telegram'a iletildi.", "success");
  } catch (err) {
    addLog(`Excel gönderim hatası: ${err.message}`, "error");
  }
});

document.getElementById("btnStopBot").addEventListener("click", async () => {
  addLog("Çalışan bot işlemi durduruluyor...", "error");
  try {
    const res = await apiRequest("/api/stop-bot", "POST");
    addLog(res.message || "İşlem durduruldu.", "info");
  } catch (err) {
    addLog(`Durdurma hatası: ${err.message}`, "error");
  }
});

document.getElementById("btnClearLog").addEventListener("click", () => {
  terminalOutput.innerHTML = "";
});

searchOrder.addEventListener("input", (e) => {
  const q = e.target.value.toLowerCase();
  const filtered = state.orders.filter(o =>
    (o.customer || "").toLowerCase().includes(q) ||
    (o.kp_code || "").toLowerCase().includes(q)
  );
  renderOrders(filtered);
});

(async () => {
  if (await checkServerStatus()) {
    await loadDashboardData();
  }
})();
