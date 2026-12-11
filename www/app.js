const initialOrders = [
  { customer: "Mert Kaya", product: "iPhone 15 Silikon Kılıf", kp_code: "KP019283741", phone: "05320000001", category: "prep", status: "Hazırlanıyor" },
  { customer: "Elif Demir", product: "iPhone 15 Pro Kılıf", kp_code: "KP019283742", phone: "05320000002", category: "ship", status: "PTT Kargoda" },
  { customer: "Can Yılmaz", product: "Xiaomi 13T Pro Kılıf", kp_code: "KP019283743", phone: "05320000003", category: "done", status: "Teslim Edildi" },
  { customer: "Zeynep Arslan", product: "iPhone 14 Kılıf", kp_code: "KP019283744", phone: "05320000004", category: "ret", status: "İade Sürecinde" },
  { customer: "Burak Şahin", product: "Galaxy S24 Kılıf", kp_code: "KP019283745", phone: "05320000005", category: "prob", status: "Sorunlu / Eksik Adres" }
];

const qState = {
  host: localStorage.getItem("titan_api_host") || "http://100.88.159.32:5000",
  token: localStorage.getItem("titan_api_token") || "titan1234",
  voiceEnabled: true,
  filter: "all",
  orders: initialOrders
};

let qAudioCtx = null;
let currentTtsAudio = null;

function cleanAscii(val) {
  return String(val || "").replace(/[^\x20-\x7E]/g, "").trim();
}

function logTelemetry(text) {
  const box = document.getElementById("qTelemetryStream");
  if (!box) return;
  const line = document.createElement("div");
  line.textContent = `[${new Date().toLocaleTimeString("tr-TR")}] ${text}`;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
}

function clearTelemetry() {
  const box = document.getElementById("qTelemetryStream");
  if (box) box.innerHTML = "";
}

function playQuantumPulse(notes = [523.25, 659.25, 783.99]) {
  if (!qState.voiceEnabled) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!qAudioCtx) qAudioCtx = new Ctx();
    if (qAudioCtx.state === "suspended") qAudioCtx.resume();
    notes.forEach((freq, i) => {
      const osc = qAudioCtx.createOscillator();
      const gain = qAudioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t0 = qAudioCtx.currentTime + i * 0.08;
      gain.gain.setValueAtTime(0.07, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
      osc.connect(gain);
      gain.connect(qAudioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.19);
    });
  } catch (_) {}
}

function stopCurrentVoice() {
  try {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  } catch (_) {}
  try {
    if (currentTtsAudio) {
      currentTtsAudio.pause();
      currentTtsAudio = null;
    }
  } catch (_) {}
}

function playCloudTtsFallback(text) {
  try {
    const chunks = text.match(/.{1,160}(\s|$)/g) || [text];
    let idx = 0;
    const playNext = () => {
      if (!qState.voiceEnabled || idx >= chunks.length) return;
      const part = encodeURIComponent(chunks[idx++].trim());
      if (!part) return playNext();
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=tr&client=tw-ob&q=${part}`;
      const audio = new Audio(url);
      currentTtsAudio = audio;
      audio.onended = playNext;
      audio.onerror = () => {};
      audio.play().catch(() => {});
    };
    playNext();
  } catch (_) {}
}

function speakQuantum(text) {
  const wrap = document.getElementById("singularityWrap");
  const stateEl = document.getElementById("aiStateLabel");
  const subEl = document.getElementById("aiSubLabel");
  const transcript = document.getElementById("aiTranscript");

  if (transcript) transcript.textContent = text;
  if (!qState.voiceEnabled) return;

  stopCurrentVoice();
  playQuantumPulse([587.33, 880]);

  if (wrap) wrap.classList.add("speaking");
  if (stateEl) stateEl.textContent = "SESLİ YANIT";
  if (subEl) subEl.textContent = "YAYINDA";

  let finished = false;
  const finishAnim = () => {
    if (finished) return;
    finished = true;
    if (wrap) wrap.classList.remove("speaking");
    if (stateEl) stateEl.textContent = "ÇEKİRDEK HAZIR";
    if (subEl) subEl.textContent = "DOKUN VE DİNLE";
  };

  let usedSpeechSynthesis = false;
  if ("speechSynthesis" in window) {
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      const trVoice = voices.find(v => (v.lang || "").toLowerCase().startsWith("tr"));
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "tr-TR";
      if (trVoice) utter.voice = trVoice;
      utter.onend = finishAnim;
      utter.onerror = finishAnim;
      window.speechSynthesis.speak(utter);
      usedSpeechSynthesis = true;
    } catch (_) {
      usedSpeechSynthesis = false;
    }
  }

  if (!usedSpeechSynthesis) {
    playCloudTtsFallback(text);
  }

  setTimeout(finishAnim, Math.max(2400, text.length * 75));
}

function computePodStats() {
  const counts = { prep: 0, ship: 0, done: 0, ret: 0, prob: 0 };
  qState.orders.forEach(o => {
    const cat = o.category || "prep";
    if (counts[cat] !== undefined) counts[cat]++;
  });
  document.getElementById("qCntPrep").textContent = counts.prep;
  document.getElementById("qCntShip").textContent = counts.ship;
  document.getElementById("qCntDone").textContent = counts.done;
  document.getElementById("qCntRet").textContent = counts.ret;
  document.getElementById("qCntProb").textContent = counts.prob;
  return counts;
}

function speakCategory(cat) {
  const c = computePodStats();
  const phrases = {
    all: `Kuantum özet: Hazırlanan ${c.prep}, kargoda ${c.ship}, teslim edilen ${c.done}, iade ${c.ret}, sorunlu ${c.prob} kayıt var.`,
    prep: `Hazırlanan sipariş sayısı ${c.prep}.`,
    ship: `Kargoda bulunan sipariş sayısı ${c.ship}.`,
    done: `Teslim edilen sipariş sayısı ${c.done}.`,
    ret: `İade kaydı sayısı ${c.ret}.`,
    prob: `Sorunlu kayıt sayısı ${c.prob}.`
  };
  const msg = phrases[cat] || phrases.all;
  logTelemetry("Sesli asistan: " + msg);
  speakQuantum(msg);
}

function switchView(viewId, btn) {
  document.querySelectorAll(".q-view").forEach(v => v.classList.remove("active"));
  const target = document.getElementById(viewId);
  if (target) target.classList.add("active");
  document.querySelectorAll(".q-nav-item").forEach(n => n.classList.remove("active"));
  if (btn) btn.classList.add("active");
  playQuantumPulse([659.25]);
}

function jumpToCategory(cat) {
  qState.filter = cat;
  const navBtn = document.querySelector('.q-nav-item[data-view="view-pods"]');
  switchView("view-pods", navBtn);
  document.querySelectorAll(".q-chip").forEach(ch => {
    ch.classList.toggle("active", ch.dataset.filter === cat);
  });
  renderPodList();
}

function selectFilter(cat, el) {
  qState.filter = cat;
  document.querySelectorAll(".q-chip").forEach(ch => ch.classList.remove("active"));
  if (el) el.classList.add("active");
  renderPodList();
}

function renderPodList() {
  const q = (document.getElementById("qSearchInput").value || "").toLowerCase();
  const list = qState.orders.filter(o => {
    const okCat = qState.filter === "all" || o.category === qState.filter;
    const okText = !q || (o.customer || "").toLowerCase().includes(q) || (o.kp_code || "").toLowerCase().includes(q);
    return okCat && okText;
  });

  const container = document.getElementById("qPodList");
  if (!list.length) {
    container.innerHTML = `<div style="text-align:center; color:#94a3b8; padding:20px; font-size:0.78rem;">Bu bölmede kayıt bulunamadı.</div>`;
    return;
  }

  container.innerHTML = list.map(o => {
    const phoneDigits = (o.phone || "").replace(/\D/g, "");
    const waNum = phoneDigits.startsWith("90") ? phoneDigits : `90${phoneDigits.replace(/^0/, "")}`;
    return `
      <div class="q-order-card">
        <div class="q-order-top">
          <strong>${o.customer || "İsimsiz"}</strong>
          <span class="q-badge">${o.status || "Kayıt"}</span>
        </div>
        <div style="font-size:0.76rem; color:#e2e8f0;">${o.product || "Özel Tasarım Kılıf"}</div>
        <div class="q-order-meta">
          <span>KP: <strong>${o.kp_code || "-"}</strong></span>
          ${phoneDigits ? `<a class="q-wa" href="https://wa.me/${waNum}" target="_blank">WhatsApp ↗</a>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

async function runVdsCommand(action) {
  const host = cleanAscii(qState.host).replace(/\/+$/, "");
  const token = cleanAscii(qState.token) || "titan1234";
  const map = {
    run: { path: "/api/run-bot", method: "POST", speak: "Bot motoru tetiklendi." },
    refresh: { path: "/api/orders", method: "GET", speak: "Veriler senkronize ediliyor." },
    excel: { path: "/api/send-excel", method: "POST", speak: "Excel raporu gönderiliyor." },
    stop: { path: "/api/stop-bot", method: "POST", speak: "İşlem durduruluyor." }
  };
  const cfg = map[action];
  if (!cfg) return;

  logTelemetry(`Komut iletiliyor: ${action}`);
  speakQuantum(cfg.speak);

  try {
    const res = await fetch(`${host}${cfg.path}`, {
      method: cfg.method,
      headers: { "Content-Type": "application/json", "X-API-Token": token }
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (Array.isArray(data.orders) && data.orders.length) {
      qState.orders = data.orders;
    }
    computePodStats();
    renderPodList();
    document.getElementById("linkPulse").classList.remove("offline");
    logTelemetry("VDS komutu tamamlandı.");
  } catch (err) {
    document.getElementById("linkPulse").classList.add("offline");
    logTelemetry(`VDS bağlantı uyarısı: ${err.message}`);
  }
}

function saveBridgeConfig() {
  qState.host = cleanAscii(document.getElementById("qHostInput").value) || "http://100.88.159.32:5000";
  qState.token = cleanAscii(document.getElementById("qTokenInput").value) || "titan1234";
  localStorage.setItem("titan_api_host", qState.host);
  localStorage.setItem("titan_api_token", qState.token);
  document.getElementById("linkSub").textContent = "VDS KÖPRÜSÜ • " + qState.host.replace(/^https?:\/\//, "");
  logTelemetry("VDS köprü ayarları kaydedildi.");
  speakQuantum("VDS köprü ayarları kaydedildi.");
}

/* Uzay Yıldız Alanı & Çekirdek Parçacıkları */
(function initSpaceCanvases() {
  const starCanvas = document.getElementById("starfieldCanvas");
  const coreCanvas = document.getElementById("coreCanvas");
  if (!starCanvas || !coreCanvas) return;
  const sCtx = starCanvas.getContext("2d");
  const cCtx = coreCanvas.getContext("2d");
  let w, h, stars, arcs;

  function resize() {
    w = starCanvas.width = coreCanvas.width = window.innerWidth;
    h = starCanvas.height = coreCanvas.height = window.innerHeight;
    stars = Array.from({ length: 70 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      z: Math.random() * 1.4 + 0.4,
      a: Math.random() * 0.7 + 0.2
    }));
    arcs = Array.from({ length: 18 }, (_, i) => ({
      angle: (i / 18) * Math.PI * 2,
      radius: 74 + (i % 3) * 14,
      speed: (i % 2 === 0 ? 1 : -1) * (0.012 + (i % 4) * 0.004)
    }));
  }

  function frame() {
    sCtx.clearRect(0, 0, w, h);
    for (const st of stars) {
      st.y += st.z * 0.35;
      if (st.y > h) { st.y = 0; st.x = Math.random() * w; }
      sCtx.fillStyle = `rgba(186, 230, 253, ${st.a})`;
      sCtx.beginPath();
      sCtx.arc(st.x, st.y, st.z, 0, Math.PI * 2);
      sCtx.fill();
    }

    cCtx.clearRect(0, 0, w, h);
    const wrap = document.getElementById("singularityWrap");
    if (wrap && document.getElementById("view-core").classList.contains("active")) {
      const rect = wrap.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const boost = wrap.classList.contains("speaking") ? 2.2 : 1;
      for (const ar of arcs) {
        ar.angle += ar.speed * boost;
        const px = cx + Math.cos(ar.angle) * ar.radius;
        const py = cy + Math.sin(ar.angle) * ar.radius;
        cCtx.fillStyle = "rgba(103, 232, 249, 0.72)";
        cCtx.beginPath();
        cCtx.arc(px, py, 2.1, 0, Math.PI * 2);
        cCtx.fill();
      }
    }

    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resize);
  resize();
  frame();
})();

document.getElementById("btnVoiceMaster").addEventListener("click", function () {
  qState.voiceEnabled = !qState.voiceEnabled;
  this.textContent = qState.voiceEnabled ? "🔊 SESLİ AI" : "🔇 SESSİZ";
  this.classList.toggle("active-pill", qState.voiceEnabled);
  if (!qState.voiceEnabled) stopCurrentVoice();
  else playQuantumPulse([659.25, 880]);
});

document.getElementById("btnQuickBrief").addEventListener("click", () => {
  speakCategory("all");
});

document.getElementById("singularityWrap").addEventListener("click", () => {
  speakCategory("all");
});

if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
}

document.getElementById("qHostInput").value = qState.host;
document.getElementById("qTokenInput").value = qState.token;
document.getElementById("linkSub").textContent = "VDS KÖPRÜSÜ • " + qState.host.replace(/^https?:\/\//, "");
computePodStats();
renderPodList();
logTelemetry("TITAN QUANTUM OS 2076 çekirdeği hazır.");
