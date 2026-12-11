const THEMES = ["theme-cyan", "theme-gold", "theme-emerald"];

const defaultManifest = {
  pack_name: "Titan-Holo-Voice-v2",
  lang: "tr-TR",
  cues: {
    online: "VDS komuta bağlantısı aktif.",
    offline: "Uyarı: VDS bağlantısı kesildi.",
    scan: "Sipariş ve kargo radarı tarama modunda.",
    bot_start: "Bot motoru sahada tetiklendi.",
    excel_sent: "Excel raporu Telegram hattına gönderildi."
  }
};

const state = {
  host: localStorage.getItem("titan_api_host") || "http://100.88.159.32:5000",
  token: localStorage.getItem("titan_api_token") || "titan1234",
  themeIndex: Number(localStorage.getItem("titan_theme_idx") || 0),
  soundEnabled: localStorage.getItem("titan_sound_enabled") !== "false",
  voiceProfile: localStorage.getItem("titan_voice_profile") || "tactical",
  voiceRate: Number(localStorage.getItem("titan_voice_rate") || 1.0),
  manifest: JSON.parse(localStorage.getItem("titan_voice_manifest") || "null") || defaultManifest,
  simOffline: false,
  scanning: false,
  orders: []
};

const serverDot = document.getElementById("serverDot");
const serverStatusText = document.getElementById("serverStatusText");
const staleBanner = document.getElementById("staleBanner");
const settingsPanel = document.getElementById("settingsPanel");
const apiHostInput = document.getElementById("apiHost");
const apiTokenInput = document.getElementById("apiToken");
const voiceProfileSelect = document.getElementById("voiceProfile");
const voiceRateInput = document.getElementById("voiceRate");
const voiceRateVal = document.getElementById("voiceRateVal");
const btnSoundToggle = document.getElementById("btnSoundToggle");
const btnLinkToggle = document.getElementById("btnLinkToggle");
const manifestBox = document.getElementById("manifestBox");
const manifestPreview = document.getElementById("manifestPreview");
const holoReactor = document.getElementById("holoReactor");
const reactorModeLabel = document.getElementById("reactorModeLabel");
const reactorSubLabel = document.getElementById("reactorSubLabel");
const terminalOutput = document.getElementById("terminalOutput");
const ordersList = document.getElementById("ordersList");
const searchOrder = document.getElementById("searchOrder");

function cleanAscii(val) {
  return String(val || "").replace(/[^\x20-\x7E]/g, "").trim();
}

function applyTheme(idx) {
  state.themeIndex = ((idx % THEMES.length) + THEMES.length) % THEMES.length;
  document.body.classList.remove(...THEMES);
  document.body.classList.add(THEMES[state.themeIndex]);
  localStorage.setItem("titan_theme_idx", String(state.themeIndex));
}

function speakCue(text) {
  if (!state.soundEnabled || !("speechSynthesis" in window) || !text) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = state.manifest.lang || "tr-TR";
    utter.rate = state.voiceRate;
    if (state.voiceProfile === "cyber") {
      utter.pitch = 1.18;
      utter.rate = Math.min(1.4, state.voiceRate + 0.15);
    } else if (state.voiceProfile === "calm") {
      utter.pitch = 0.85;
      utter.rate = Math.max(0.7, state.voiceRate - 0.1);
    } else {
      utter.pitch = 1.0;
    }
    window.speechSynthesis.speak(utter);
  } catch (_) {}
}

function playBeep(freq = 660, duration = 0.08) {
  if (!state.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.value = 0.05;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (_) {}
}

function addLog(msg, type = "info") {
  const time = new Date().toLocaleTimeString("tr-TR");
  const div = document.createElement("div");
  div.className = `log-line ${type}`;
  div.textContent = `[${time}] ${msg}`;
  terminalOutput.appendChild(div);
  terminalOutput.scrollTop = terminalOutput.scrollHeight;
}

function syncSimLinkUI() {
  if (state.simOffline) {
    btnLinkToggle.textContent = "KESİK (SİM)";
    btnLinkToggle.classList.remove("active-link");
    btnLinkToggle.classList.add("sim-offline");
    staleBanner.classList.remove("hidden");
  } else {
    btnLinkToggle.textContent = "BAĞLI";
    btnLinkToggle.classList.add("active-link");
    btnLinkToggle.classList.remove("sim-offline");
    staleBanner.classList.add("hidden");
  }
}

function syncSoundUI() {
  btnSoundToggle.textContent = state.soundEnabled ? "🔊 Ses Motoru: AÇIK" : "🔇 Ses Motoru: KAPALI";
  voiceRateVal.textContent = `${state.voiceRate.toFixed(1)}x`;
  manifestPreview.textContent = JSON.stringify(state.manifest, null, 2);
}

async function apiRequest(endpoint, method = "GET", body = null) {
  if (state.simOffline) {
    throw new Error("Bağlantı simülasyonu KESİK modunda");
  }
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

async function checkServerStatus(announce = false) {
  try {
    const data = await apiRequest("/api/status");
    serverDot.classList.add("online");
    serverStatusText.textContent = `VDS Aktif • ${data.bot_state || "Hazır"}`;
    staleBanner.classList.add("hidden");
    reactorModeLabel.textContent = state.scanning ? "RADAR TARAMA" : "VDS AKTİF";
    reactorSubLabel.textContent = data.bot_state || "KOMUTA HAZIR";
    addLog("VDS sunucu bağlantısı doğrulandı.", "success");
    if (announce) speakCue(state.manifest.cues?.online);
    return true;
  } catch (err) {
    serverDot.classList.remove("online");
    serverStatusText.textContent = "VDS Bağlantısı Yok (Tailscale Kontrol Et)";
    staleBanner.classList.remove("hidden");
    reactorModeLabel.textContent = "KESİNTİ";
    reactorSubLabel.textContent = "BAĞLANTI BEKLENİYOR";
    addLog(`Bağlantı hatası: ${err.message}`, "error");
    if (announce) speakCue(state.manifest.cues?.offline);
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

/* Arka Plan Parçacık Motoru */
(function initParticles() {
  const canvas = document.getElementById("particleCanvas");
  const ctx = canvas.getContext("2d");
  let w, h, pts;

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
    pts = Array.from({ length: 36 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45,
      r: Math.random() * 2 + 1
    }));
  }

  function step() {
    ctx.clearRect(0, 0, w, h);
    const color = getComputedStyle(document.body).getPropertyValue("--primary").trim() || "#00f0ff";
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.45;
    for (const p of pts) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0) p.x = w;
      if (p.x > w) p.x = 0;
      if (p.y < 0) p.y = h;
      if (p.y > h) p.y = 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(step);
  }

  window.addEventListener("resize", resize);
  resize();
  step();
})();

/* Olay Dinleyicileri */
apiHostInput.value = state.host;
apiTokenInput.value = state.token;
voiceProfileSelect.value = state.voiceProfile;
voiceRateInput.value = String(state.voiceRate);
applyTheme(state.themeIndex);
syncSimLinkUI();
syncSoundUI();

document.getElementById("btnThemeCycle").addEventListener("click", () => {
  playBeep(780, 0.07);
  applyTheme(state.themeIndex + 1);
  addLog(`Tema değiştirildi: ${THEMES[state.themeIndex]}`, "info");
});

btnLinkToggle.addEventListener("click", async () => {
  state.simOffline = !state.simOffline;
  syncSimLinkUI();
  playBeep(state.simOffline ? 340 : 820, 0.09);
  addLog(state.simOffline ? "Bağlantı kesinti simülasyonu aktif." : "Bağlantı simülasyonu BAĞLI moda alındı.", "info");
  await checkServerStatus(true);
});

document.getElementById("btnSettings").addEventListener("click", () => {
  playBeep(620, 0.06);
  settingsPanel.classList.toggle("hidden");
});

document.getElementById("btnCloseSettings").addEventListener("click", () => {
  settingsPanel.classList.add("hidden");
});

btnSoundToggle.addEventListener("click", () => {
  state.soundEnabled = !state.soundEnabled;
  localStorage.setItem("titan_sound_enabled", String(state.soundEnabled));
  syncSoundUI();
  if (state.soundEnabled) speakCue("Ses motoru aktif.");
});

voiceProfileSelect.addEventListener("change", () => {
  state.voiceProfile = voiceProfileSelect.value;
  localStorage.setItem("titan_voice_profile", state.voiceProfile);
});

voiceRateInput.addEventListener("input", () => {
  state.voiceRate = Number(voiceRateInput.value);
  localStorage.setItem("titan_voice_rate", String(state.voiceRate));
  syncSoundUI();
});

document.getElementById("btnTestVoice").addEventListener("click", () => {
  state.soundEnabled = true;
  localStorage.setItem("titan_sound_enabled", "true");
  syncSoundUI();
  speakCue("Titan Panel 2.0 ses motoru test başarılı.");
  addLog("Ses motoru test sinyali gönderildi.", "success");
});

document.getElementById("btnOpenManifest").addEventListener("click", () => {
  manifestBox.classList.toggle("hidden");
  syncSoundUI();
});

document.getElementById("manifestFileInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    state.manifest = { ...defaultManifest, ...parsed, cues: { ...defaultManifest.cues, ...(parsed.cues || {}) } };
    localStorage.setItem("titan_voice_manifest", JSON.stringify(state.manifest));
    syncSoundUI();
    addLog(`Ses paketi yüklendi: ${state.manifest.pack_name || file.name}`, "success");
    speakCue(state.manifest.cues?.online);
  } catch (err) {
    addLog(`Geçersiz manifest.json: ${err.message}`, "error");
  }
});

document.getElementById("btnSaveSettings").addEventListener("click", async () => {
  state.host = cleanAscii(apiHostInput.value);
  state.token = cleanAscii(apiTokenInput.value) || "titan1234";
  localStorage.setItem("titan_api_host", state.host);
  localStorage.setItem("titan_api_token", state.token);
  settingsPanel.classList.add("hidden");
  addLog("Yeni VDS ayarları kaydedildi.");
  if (await checkServerStatus(true)) {
    loadDashboardData();
  }
});

document.getElementById("btnRadarScan").addEventListener("click", async () => {
  state.scanning = !state.scanning;
  holoReactor.classList.toggle("scanning", state.scanning);
  reactorModeLabel.textContent = state.scanning ? "TARAMA (TÜMÜ)" : "BEKLEME";
  reactorSubLabel.textContent = state.scanning ? "RADAR AKTİF" : "TAILSCALE HAZIR";
  playBeep(state.scanning ? 920 : 520, 0.08);
  addLog(state.scanning ? "Radar tarama (TÜMÜ) modu başlatıldı." : "Radar tarama modu durduruldu.", "info");
  if (state.scanning) {
    speakCue(state.manifest.cues?.scan);
    if (await checkServerStatus(false)) {
      await loadDashboardData();
    }
  }
});

document.getElementById("btnVoiceBrief").addEventListener("click", () => {
  const total = document.getElementById("statTotal").textContent;
  const ship = document.getElementById("statShipping").textContent;
  const deliv = document.getElementById("statDelivered").textContent;
  speakCue(`Toplam ${total} sipariş, ${ship} kargoda, ${deliv} teslim edildi.`);
  addLog("Sesli özet okundu.", "info");
});

document.getElementById("btnRunBot").addEventListener("click", async () => {
  addLog("VDS üzerinde bot.py tetikleniyor...");
  speakCue(state.manifest.cues?.bot_start);
  try {
    const res = await apiRequest("/api/run-bot", "POST");
    addLog(res.message || "Bot çalışmaya başladı.", "success");
  } catch (err) {
    addLog(`Bot başlatılamadı: ${err.message}`, "error");
  }
});

document.getElementById("btnRefreshData").addEventListener("click", async () => {
  if (await checkServerStatus(false)) {
    await loadDashboardData();
  }
});

document.getElementById("btnExportExcel").addEventListener("click", async () => {
  addLog("Excel özeti oluşturulup Telegram'a gönderiliyor...");
  try {
    const res = await apiRequest("/api/send-excel", "POST");
    addLog(res.message || "Excel Telegram'a iletildi.", "success");
    speakCue(state.manifest.cues?.excel_sent);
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
  if (await checkServerStatus(false)) {
    await loadDashboardData();
  }
})();
