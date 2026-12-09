var DEFAULT_URL = "http://100.88.159.32:8787";
var EMBEDDED_API_KEY = "vlna5nzN5gbrzqOcIkRgZpFta33ymfxi";
var STORAGE_URL = "titan_panel_url";
var STORAGE_KEY = "titan_panel_api_key";

var currentTab = "panel";
var currentQueue = "yola";
var currentOrderStatus = "";
var currentReportPeriod = "bugun";
var dashboardCache = null;
var recognition = null;
var isListening = false;
var appInitialized = false;
var activeUtterance = null;

function $(id) {
  return document.getElementById(id);
}

function showFatalError(txt) {
  try {
    var box = document.getElementById("titanErrBanner");
    if (!box) {
      box = document.createElement("div");
      box.id = "titanErrBanner";
      box.style.cssText =
        "position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#7f1d1d;color:#fff;padding:8px 10px;font-size:11px;font-weight:700;border-bottom:2px solid #f87171;";
      (document.body || document.documentElement).appendChild(box);
    }
    box.textContent = "JS HATA: " + txt;
  } catch (_) {}
}

window.onerror = function (msg, url, line) {
  showFatalError((msg || "hata") + " @" + (line || "?"));
};

window.addEventListener("unhandledrejection", function (ev) {
  var reason = ev && ev.reason ? (ev.reason.message || String(ev.reason)) : "promise hatası";
  writeLog("Promise uyarısı: " + reason);
});

function writeLog(msg) {
  var el = $("logBox");
  if (!el) return;
  var t = new Date().toLocaleTimeString("tr-TR");
  el.textContent = "[" + t + "] " + msg + "\n" + el.textContent;
}

function setOnline(ok) {
  var b = $("statusBadge");
  var dot = $("vdsDot");
  if (b) {
    b.textContent = ok ? "BAĞLANTI VAR" : "BAĞLANTI YOK";
    b.className = "status-tag " + (ok ? "online" : "offline");
  }
  if (dot) {
    dot.className = ok ? "dot online" : "dot";
  }
}

function getCleanUrl() {
  var inp = $("baseUrlInput");
  var raw = inp && inp.value ? inp.value : localStorage.getItem(STORAGE_URL) || DEFAULT_URL;
  return String(raw).trim().replace(/\/+$/, "");
}

function getCleanKey() {
  var inp = $("apiKeyInput");
  var raw =
    inp && inp.value
      ? inp.value
      : localStorage.getItem(STORAGE_KEY) || EMBEDDED_API_KEY || "";
  return String(raw).replace(/[^\x20-\x7E]/g, "").trim();
}

function apiReq(path, method, body) {
  if (!method) method = "GET";
  var headers = { "Content-Type": "application/json" };
  var key = getCleanKey();
  if (key) headers["X-API-Key"] = key;

  var opts = { method: method, headers: headers };
  if (body) opts.body = JSON.stringify(body);

  return fetch(getCleanUrl() + path, opts).then(function (res) {
    return res.text().then(function (txt) {
      var parsed = txt;
      try {
        parsed = JSON.parse(txt);
      } catch (_) {}
      if (!res.ok) {
        throw new Error(
          "HTTP " + res.status + ": " + (typeof parsed === "string" ? parsed : JSON.stringify(parsed))
        );
      }
      return parsed;
    });
  });
}

function fmtMoney(n) {
  return Number(n || 0).toFixed(2) + " ₺";
}

function switchTab(tabName) {
  if (!tabName) return;
  currentTab = tabName;

  var views = document.querySelectorAll(".tab-view");
  for (var i = 0; i < views.length; i++) {
    views[i].classList.remove("active");
    views[i].style.display = "none";
  }

  var navs = document.querySelectorAll(".nav-item");
  for (var j = 0; j < navs.length; j++) {
    navs[j].classList.remove("active");
  }

  var targetView = $("tab-" + tabName);
  var targetNav = document.querySelector('.nav-item[data-tab="' + tabName + '"]');
  if (targetView) {
    targetView.classList.add("active");
    targetView.style.display = "block";
  }
  if (targetNav) targetNav.classList.add("active");

  try {
    window.scrollTo(0, 0);
  } catch (_) {}

  if (tabName === "panel") loadDashboard();
  else if (tabName === "queues") {
    syncQueueChipState();
    loadQueue();
  } else if (tabName === "orders") loadOrders();
  else if (tabName === "reports") loadReport();
  else if (tabName === "settings") {
    if ($("baseUrlInput") && !$("baseUrlInput").value) {
      $("baseUrlInput").value = localStorage.getItem(STORAGE_URL) || DEFAULT_URL;
    }
    if ($("apiKeyInput") && !$("apiKeyInput").value) {
      $("apiKeyInput").value = localStorage.getItem(STORAGE_KEY) || EMBEDDED_API_KEY || "";
    }
    loadHealth();
  }
}

function syncQueueChipState() {
  var chips = document.querySelectorAll("#queueChips .filter-chip");
  for (var i = 0; i < chips.length; i++) {
    var q = chips[i].getAttribute("data-q");
    if (q === currentQueue) chips[i].classList.add("active");
    else chips[i].classList.remove("active");
  }
}

function updateSparkChart(seri) {
  var last7 = (seri || []).slice(-7);
  var sparkChars = "▁▂▃▄▅▆▇█";
  var maxV = 0;
  var sum7 = 0;
  for (var i = 0; i < last7.length; i++) {
    var v = Number(last7[i].siparis || 0);
    sum7 += v;
    if (v > maxV) maxV = v;
  }

  var miniStr = "";
  var pts = [];
  for (var j = 0; j < 7; j++) {
    var val = last7[j] ? Number(last7[j].siparis || 0) : 0;
    var ratio = maxV > 0 ? val / maxV : 0.25;
    miniStr += sparkChars.charAt(Math.min(7, Math.round(ratio * 7)));
    var x = 6 + j * 17.5;
    var y = 36 - Math.round(ratio * 26);
    pts.push(x.toFixed(1) + "," + y.toFixed(1));
  }

  if ($("dashSpark")) $("dashSpark").textContent = miniStr;
  if ($("dashHaftaTop")) $("dashHaftaTop").textContent = String(sum7);

  var poly = $("sparkLine");
  var area = $("sparkArea");
  if (poly && pts.length) poly.setAttribute("points", pts.join(" "));
  if (area && pts.length) {
    area.setAttribute(
      "d",
      "M " +
        pts[0] +
        " L " +
        pts.join(" L ") +
        " L " +
        pts[pts.length - 1].split(",")[0] +
        " 42 L " +
        pts[0].split(",")[0] +
        " 42 Z"
    );
  }
}

function loadDashboard() {
  apiReq("/api/dashboard")
    .then(function (d) {
      dashboardCache = d;
      setOnline(true);

      var running = !!(d.saglik && d.saglik.tarama_calisiyor);
      var chip = $("scanChip");
      if ($("engineStateText")) $("engineStateText").textContent = running ? "AKTİF" : "BOŞTA";
      if (chip) chip.className = running ? "engine-pill running" : "engine-pill";

      if ($("dashBugunSiparis")) {
        $("dashBugunSiparis").textContent = d.bugun && d.bugun.sayac ? d.bugun.sayac.toplam : 0;
      }
      var kar = Number(d.bugun && d.bugun.net_kar ? d.bugun.net_kar : 0);
      if ($("dashBugunKar")) {
        $("dashBugunKar").textContent = fmtMoney(kar);
        $("dashBugunKar").style.color = kar >= 0 ? "#34d399" : "#f87171";
      }

      updateSparkChart(d.seri || []);

      if ($("dashHedefTarih")) $("dashHedefTarih").textContent = d.hedef_tarih || "02.09.2026";
      var s = d.sayilar || {};
      if ($("stToplam")) $("stToplam").textContent = s.toplam != null ? s.toplam : 0;
      if ($("stTeslim")) $("stTeslim").textContent = s.teslim != null ? s.teslim : 0;
      if ($("stIptal")) $("stIptal").textContent = s.iptal != null ? s.iptal : 0;
      if ($("stIade")) $("stIade").textContent = s.iade != null ? s.iade : 0;

      var q = d.kuyruk || {};
      if ($("qYola")) $("qYola").textContent = q.yola != null ? q.yola : 0;
      if ($("qSorunlu")) $("qSorunlu").textContent = q.sorunlu != null ? q.sorunlu : 0;
      if ($("qKoy")) $("qKoy").textContent = q.koy != null ? q.koy : 0;
      if ($("qRisk")) $("qRisk").textContent = q.iade_risk != null ? q.iade_risk : 0;

      if ($("dashLastScan")) {
        $("dashLastScan").textContent =
          "▶ Son tarama: " + (d.saglik && d.saglik.son_basarili_tarama ? d.saglik.son_basarili_tarama : "-");
      }

      apiReq("/api/settings")
        .then(function (st) {
          var gunler = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
          if ($("dashSchedule")) {
            $("dashSchedule").textContent =
              "▶ Sabah: " +
              (st.sabah_saat || "-") +
              " | Excel: " +
              gunler[(st.excel_gun != null ? st.excel_gun : 6) % 7] +
              " " +
              (st.excel_saat || "") +
              " | Yedek: " +
              (d.saglik && d.saglik.yedek_son_zaman ? d.saglik.yedek_son_zaman : "-");
          }
        })
        .catch(function () {});
    })
    .catch(function (err) {
      setOnline(false);
      writeLog("Panel hatası: " + err.message);
    });
}

function setWaveActive(active) {
  var w = $("waveVisual");
  if (!w) return;
  if (active) w.classList.add("active");
  else w.classList.remove("active");
}

function setVoiceStatus(label, message) {
  if ($("voiceReplyBox")) {
    $("voiceReplyBox").innerHTML =
      '<span id="voiceStatusText" class="voice-state">' +
      escapeHtml(label) +
      "</span> " +
      escapeHtml(message);
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pickTurkishVoice() {
  try {
    if (!("speechSynthesis" in window) || !window.speechSynthesis.getVoices) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    for (var i = 0; i < voices.length; i++) {
      var lang = String(voices[i].lang || "").toLowerCase();
      if (lang.indexOf("tr") === 0 || lang.indexOf("tr_") === 0) {
        return voices[i];
      }
    }
    return voices.length ? voices[0] : null;
  } catch (_) {
    return null;
  }
}

function speakText(text) {
  if (!text) return;
  var msg = String(text);

  if (window.TitanNativeTTS && typeof window.TitanNativeTTS.speak === "function") {
    try {
      setWaveActive(true);
      if ($("voiceStatusText")) $("voiceStatusText").textContent = "KONUŞUYOR";
      window.TitanNativeTTS.speak(msg);
      writeLog("Native Android TTS ile okundu.");
      setTimeout(function () {
        setWaveActive(isListening);
        if ($("voiceStatusText") && $("voiceStatusText").textContent === "KONUŞUYOR") {
          $("voiceStatusText").textContent = isListening ? "DİNLİYOR" : "HAZIR";
        }
      }, Math.min(12000, Math.max(2500, msg.length * 75)));
      return;
    } catch (err) {
      writeLog("Native TTS hatası: " + err.message);
    }
  }

  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    setVoiceStatus("SES YOK", "Ses motoru bulunamadı. Metin yanıtı gösteriliyor: " + msg);
    writeLog("SpeechSynthesis desteklenmiyor.");
    return;
  }

  try {
    var synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }

    var utter = new SpeechSynthesisUtterance(msg);
    activeUtterance = utter;
    utter.lang = "tr-TR";
    utter.rate = 1.0;
    utter.pitch = 1.0;
    utter.volume = 1.0;

    var trVoice = pickTurkishVoice();
    if (trVoice) {
      utter.voice = trVoice;
      if (trVoice.lang) utter.lang = trVoice.lang;
    }

    utter.onstart = function () {
      setWaveActive(true);
      if ($("voiceStatusText")) $("voiceStatusText").textContent = "KONUŞUYOR";
    };
    utter.onend = function () {
      activeUtterance = null;
      setWaveActive(isListening);
      if ($("voiceStatusText")) $("voiceStatusText").textContent = isListening ? "DİNLİYOR" : "HAZIR";
    };
    utter.onerror = function (e) {
      activeUtterance = null;
      setWaveActive(false);
      var errType = (e && e.error) || "bilinmeyen";
      writeLog("TTS hata (" + errType + ").");
    };

    if (synth.paused && typeof synth.resume === "function") {
      synth.resume();
    }
    synth.speak(utter);
  } catch (err) {
    setWaveActive(false);
    writeLog("Sesli okuma istisnası: " + err.message);
  }
}

function stopSpeaking() {
  try {
    if (window.TitanNativeTTS && typeof window.TitanNativeTTS.stop === "function") {
      window.TitanNativeTTS.stop();
    }
  } catch (_) {}
  try {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  } catch (_) {}
  activeUtterance = null;
  if (isListening && recognition) {
    try {
      recognition.stop();
    } catch (_) {}
  }
  isListening = false;
  setWaveActive(false);
  if ($("btnVoiceListen")) {
    $("btnVoiceListen").textContent = "🎙️ DİNLE";
    $("btnVoiceListen").classList.remove("listening");
  }
  if ($("voiceStatusText")) $("voiceStatusText").textContent = "HAZIR";
}

function buildSummarySpeech() {
  var d = dashboardCache;
  if (!d) {
    return "Henüz canlı panel verisi çekilmedi kral. Sunucu bağlantısını veya API anahtarını kontrol et.";
  }
  var siparis = d.bugun && d.bugun.sayac ? d.bugun.sayac.toplam : 0;
  var kar = Number(d.bugun && d.bugun.net_kar ? d.bugun.net_kar : 0).toFixed(0);
  var sorunlu = d.kuyruk && d.kuyruk.sorunlu != null ? d.kuyruk.sorunlu : 0;
  var yola = d.kuyruk && d.kuyruk.yola != null ? d.kuyruk.yola : 0;
  var risk = d.kuyruk && d.kuyruk.iade_risk != null ? d.kuyruk.iade_risk : 0;
  return (
    "Bugün " +
    siparis +
    " sipariş var, net kâr " +
    kar +
    " lira. Yola çıkan " +
    yola +
    ", sorunlu " +
    sorunlu +
    ", iade riski " +
    risk +
    " kayıt bekliyor."
  );
}

function handleVoiceCommand(rawCmd) {
  var text = String(rawCmd || "").trim();
  if (!text) return;
  var low = text.toLocaleLowerCase("tr-TR");
  setVoiceStatus("İŞLENİYOR", 'Sen: "' + text + '"');
  writeLog("Asistan komut: " + text);

  apiReq("/api/ai/voice", "POST", { komut: text })
    .then(function (aiRes) {
      var reply = aiRes && (aiRes.cevap || aiRes.reply || aiRes.mesaj);
      if (reply) {
        setVoiceStatus("YANIT", reply);
        speakText(reply);
        if (aiRes.refresh) loadDashboard();
        return;
      }
      throw new Error("no_ai_reply");
    })
    .catch(function () {
      var reply = "";
      var p = Promise.resolve();

      if (low.indexOf("tara") !== -1 && (low.indexOf("başlat") !== -1 || low.indexOf("çalıştır") !== -1)) {
        p = apiReq("/api/scan/start", "POST", {}).then(function (r) {
          reply = (r && r.mesaj) || "Tarama başlatıldı kral.";
          setTimeout(loadDashboard, 1200);
        });
      } else if (low.indexOf("durdur") !== -1 || low.indexOf("beklet") !== -1 || low.indexOf("sustur") !== -1) {
        if (low.indexOf("sustur") !== -1) {
          stopSpeaking();
          reply = "Ses susturuldu.";
        } else {
          p = apiReq("/api/scan/stop", "POST", {}).then(function (r) {
            reply = (r && r.mesaj) || "Tarama durduruldu kral.";
            setTimeout(loadDashboard, 1000);
          });
        }
      } else if (low.indexOf("yenile") !== -1 || low.indexOf("güncelle") !== -1) {
        loadDashboard();
        reply = "Panel verileri güncellendi.";
      } else if (low.indexOf("yedek") !== -1) {
        p = apiReq("/api/backup", "POST", {}).then(function () {
          reply = "Veritabanı yedeği alındı kral.";
        });
      } else if (low.indexOf("sorunlu") !== -1) {
        currentQueue = "sorunlu";
        switchTab("queues");
        reply = "Sorunlu siparişler kuyruğu açıldı.";
      } else if (low.indexOf("yola") !== -1) {
        currentQueue = "yola";
        switchTab("queues");
        reply = "Yola çıkan siparişler açıldı.";
      } else if (low.indexOf("risk") !== -1) {
        currentQueue = "iade_risk";
        switchTab("queues");
        reply = "İade riski kuyruğu açıldı.";
      } else if (low.indexOf("köy") !== -1 || low.indexOf("taşra") !== -1) {
        currentQueue = "koy";
        switchTab("queues");
        reply = "Köy ve taşra kuyruğu açıldı.";
      } else if (low.indexOf("rapor") !== -1) {
        switchTab("reports");
        reply = "Raporlar sekmesi açıldı.";
      } else if (low.indexOf("ayar") !== -1) {
        switchTab("settings");
        reply = "Ayarlar sekmesi açıldı.";
      } else if (low.indexOf("sipariş") !== -1 && (low.indexOf("ara") !== -1 || low.indexOf("aç") !== -1 || low.indexOf("liste") !== -1)) {
        switchTab("orders");
        reply = "Siparişler ekranı açıldı.";
      } else {
        reply = buildSummarySpeech();
      }

      p.catch(function (err) {
        reply = "Sunucu veya yetki hatası oluştu kral; bağlantı ayarlarını kontrol et.";
        writeLog("Komut hatası: " + err.message);
      }).then(function () {
        setVoiceStatus("YANIT", reply);
        speakText(reply);
      });
    });
}

function startVoiceRecognition() {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    var msg = "Bu WebView ses tanımayı desteklemiyor; alttaki kutudan komut yazabilir veya hazır komutlara basabilirsin.";
    setVoiceStatus("METİN MODU", msg);
    writeLog(msg);
    return;
  }

  if (isListening && recognition) {
    try {
      recognition.stop();
    } catch (_) {}
    return;
  }

  try {
    recognition = new SR();
    recognition.lang = "tr-TR";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = function () {
      isListening = true;
      setWaveActive(true);
      if ($("btnVoiceListen")) {
        $("btnVoiceListen").textContent = "⏹ BİTİR";
        $("btnVoiceListen").classList.add("listening");
      }
      setVoiceStatus("DİNLİYOR", "Komutunu söyle kral...");
    };

    recognition.onresult = function (event) {
      var transcript =
        event && event.results && event.results[0] && event.results[0][0]
          ? event.results[0][0].transcript
          : "";
      if ($("voiceCmdInput")) $("voiceCmdInput").value = transcript;
      handleVoiceCommand(transcript);
    };

    recognition.onerror = function (e) {
      var errCode = (e && e.error) || "bilinmeyen";
      writeLog("Mikrofon hatası: " + errCode);
      setVoiceStatus(
        "MİKROFON UYARI",
        "Mikrofon izni veya ses algılanamadı (" + errCode + "). Alttan komut yazabilirsin."
      );
    };

    recognition.onend = function () {
      isListening = false;
      setWaveActive(false);
      if ($("btnVoiceListen")) {
        $("btnVoiceListen").textContent = "🎙️ DİNLE";
        $("btnVoiceListen").classList.remove("listening");
      }
      if ($("voiceStatusText") && $("voiceStatusText").textContent === "DİNLİYOR") {
        $("voiceStatusText").textContent = "HAZIR";
      }
    };

    recognition.start();
  } catch (err) {
    writeLog("SpeechRecognition başlatılamadı: " + err.message);
    setVoiceStatus("HATA", "Ses motoru başlatılamadı; komut kutusunu kullanabilirsin.");
  }
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      function () { writeLog("Hazır mesaj panoya kopyalandı."); },
      function () { fallbackCopy(text); }
    );
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  var ta = document.createElement("textarea");
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
  } catch (_) {}
  document.body.removeChild(ta);
  writeLog("Hazır mesaj kopyalandı.");
}

function loadQueue() {
  var showDone = $("showDoneToggle") ? $("showDoneToggle").checked : false;
  if ($("queueSummary")) $("queueSummary").textContent = "Yükleniyor...";
  if ($("queueList")) $("queueList").innerHTML = "";
  apiReq("/api/queue/" + currentQueue)
    .then(function (data) {
      setOnline(true);
      var rawList = data.liste || [];
      var items = [];
      for (var i = 0; i < rawList.length; i++) {
        if (showDone || !rawList[i].yapildi) items.push(rawList[i]);
      }
      if ($("queueSummary")) {
        $("queueSummary").textContent =
          "Bekleyen: " + data.bekleyen + " / Toplam: " + data.toplam + " (Gösterilen: " + items.length + ")";
      }
      if (!items.length) {
        if ($("queueList")) {
          $("queueList").innerHTML =
            '<div class="hud-card"><div class="muted-sm">Bu kategoride gösterilecek kayıt yok.</div></div>';
        }
        return;
      }
      var html = "";
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        var canMark = currentQueue === "yola" || currentQueue === "sorunlu" || currentQueue === "teslim";
        var markBtn = canMark
          ? it.yapildi
            ? '<button type="button" class="act-btn" onclick="queueAction(\'' +
              currentQueue +
              "','" +
              it.siparis_no +
              "','undo')\">↩ Geri Al</button>"
            : '<button type="button" class="act-btn" onclick="queueAction(\'' +
              currentQueue +
              "','" +
              it.siparis_no +
              "','mark')\">✓ İşaretle</button>"
          : "";
        var waBtn = it.whatsapp_url
          ? '<a class="act-btn" href="' + it.whatsapp_url + '" target="_blank" rel="noopener">WhatsApp</a>'
          : "";
        html +=
          '<div class="item-card ' +
          (it.yapildi ? "done" : "") +
          '">' +
          '<div class="item-head" onclick="openOrderModal(\'' +
          it.siparis_no +
          "')\">" +
          '<div><div class="item-title">#' +
          it.siparis_no +
          " · " +
          escapeHtml(it.alici || "") +
          "</div>" +
          '<div class="item-sub">' +
          escapeHtml(it.telefon || "-") +
          " · KP: " +
          escapeHtml(it.takip || "Yok") +
          " · " +
          (it.bekleme_gun || 0) +
          "g</div></div>" +
          '<span class="status-tag online">' +
          escapeHtml(it.durum || "") +
          "</span></div>" +
          '<div class="msg-preview">' +
          escapeHtml(it.mesaj || "") +
          "</div>" +
          '<div class="row-actions"><button type="button" class="act-btn" onclick="copyText(' +
          JSON.stringify(it.mesaj || "") +
          ')">Kopyala</button>' +
          waBtn +
          markBtn +
          "</div></div>";
      }
      if ($("queueList")) $("queueList").innerHTML = html;
    })
    .catch(function (err) {
      setOnline(false);
      if ($("queueSummary")) $("queueSummary").textContent = "Hata oluştu";
      writeLog("Kuyruk hatası: " + err.message);
    });
}

function queueAction(tip, no, islem) {
  apiReq("/api/queue/" + tip + "/" + no + "/" + islem, "POST")
    .then(function () {
      writeLog("#" + no + " (" + tip + ") -> " + islem);
      loadQueue();
      loadDashboard();
    })
    .catch(function (err) {
      writeLog("İşlem hatası: " + err.message);
    });
}

function loadOrders() {
  var q = encodeURIComponent($("orderSearchInput") ? $("orderSearchInput").value.trim() : "");
  var durum = encodeURIComponent(currentOrderStatus);
  if ($("ordersList")) {
    $("ordersList").innerHTML = '<div class="hud-card"><div class="muted-sm">Siparişler yükleniyor...</div></div>';
  }
  apiReq("/api/orders?q=" + q + "&durum=" + durum + "&limit=50")
    .then(function (data) {
      setOnline(true);
      var list = data.liste || [];
      if (!list.length) {
        if ($("ordersList")) {
          $("ordersList").innerHTML = '<div class="hud-card"><div class="muted-sm">Kayıt bulunamadı.</div></div>';
        }
        return;
      }
      var html = "";
      for (var i = 0; i < list.length; i++) {
        var o = list[i];
        html +=
          '<div class="item-card" onclick="openOrderModal(\'' +
          o.siparis_no +
          "')\">" +
          '<div class="item-head"><div><div class="item-title">#' +
          o.siparis_no +
          " · " +
          escapeHtml(o.alici || "") +
          "</div>" +
          '<div class="item-sub">' +
          escapeHtml(o.tarih || "-") +
          " · " +
          escapeHtml(o.telefon || "-") +
          " · KP: " +
          escapeHtml(o.takip || "Yok") +
          "</div></div>" +
          '<span class="status-tag online">' +
          escapeHtml(o.durum || "") +
          "</span></div>" +
          '<div class="item-sub">Ödeme: ' +
          fmtMoney(o.odeme) +
          " | Kâr: " +
          fmtMoney(o.kar) +
          "</div></div>";
      }
      if ($("ordersList")) $("ordersList").innerHTML = html;
    })
    .catch(function (err) {
      setOnline(false);
      writeLog("Sipariş listesi hatası: " + err.message);
    });
}

function openOrderModal(no) {
  if ($("modalTitle")) $("modalTitle").textContent = "Sipariş #" + no;
  if ($("modalBody")) $("modalBody").innerHTML = '<div class="muted-sm">Detay yükleniyor...</div>';
  if ($("orderModal")) $("orderModal").classList.remove("hidden");

  apiReq("/api/orders/" + no)
    .then(function (d) {
      var riskTxt = d.risk && d.risk.length ? "🚨 Risk: " + d.risk.join(", ") : "✅ Geçmiş temiz";
      var gecmisArr = [];
      for (var i = 0; i < (d.gecmis || []).length; i++) {
        var g = d.gecmis[i];
        gecmisArr.push("• " + g.degisiklik_tarihi + ": " + g.onceki_durum + " → " + g.yeni_durum);
      }
      var gecmisTxt = gecmisArr.length ? gecmisArr.join("\n") : "Kayıt yok";
      if ($("modalBody")) {
        $("modalBody").innerHTML =
          "<div><strong>Alıcı:</strong> " + escapeHtml(d.alici || "") + " (" + escapeHtml(d.telefon || "-") + ")</div>" +
          "<div><strong>Ürün:</strong> " + escapeHtml(d.urun || "-") + "</div>" +
          "<div><strong>Durum:</strong> " + escapeHtml(d.durum || "") + " (" + escapeHtml(d.guncel_durum || "") + " / " + escapeHtml(d.kargo_durumu || "") + ")</div>" +
          "<div><strong>Takip No:</strong> " + escapeHtml(d.takip || "-") + "</div>" +
          "<div><strong>Ödeme / Kâr:</strong> " + fmtMoney(d.odeme) + " / " + fmtMoney(d.kar) + "</div>" +
          "<div><strong>Risk:</strong> " + escapeHtml(riskTxt) + "</div>" +
          '<div class="msg-preview">' + escapeHtml(gecmisTxt) + "</div>";
      }
    })
    .catch(function (err) {
      if ($("modalBody")) $("modalBody").innerHTML = '<div class="muted-sm">Detay alınamadı: ' + escapeHtml(err.message) + "</div>";
    });
}

function closeOrderModal() {
  if ($("orderModal")) $("orderModal").classList.add("hidden");
}

function loadReport() {
  if ($("reportCard")) $("reportCard").innerHTML = '<div class="muted-sm">Rapor yükleniyor...</div>';
  apiReq("/api/reports?donem=" + encodeURIComponent(currentReportPeriod))
    .then(function (r) {
      setOnline(true);
      var c = r.sayac || {};
      if ($("reportCard")) {
        $("reportCard").innerHTML =
          '<div class="item-title mb-8">Dönem: ' +
          escapeHtml((r.donem || currentReportPeriod).toUpperCase()) +
          "</div>" +
          '<div class="item-sub">Toplam Sipariş: <strong>' + (c.toplam || 0) + "</strong> · Teslim: <strong>" + (c.teslim || 0) + "</strong> · İptal: <strong>" + (c.iptal || 0) + "</strong> · İade: <strong>" + (c.iade || 0) + "</strong></div>" +
          '<div class="item-sub mt-10">Brüt Ciro: <strong>' + fmtMoney(r.ciro) + "</strong> · Net Kâr: <strong>" + fmtMoney(r.net_kar) + "</strong></div>";
      }

      var seri = r.seri || [];
      var maxVal = 1;
      for (var i = 0; i < seri.length; i++) {
        var v = Number(seri[i].siparis || 0);
        if (v > maxVal) maxVal = v;
      }

      var barsHtml = "";
      for (var j = 0; j < seri.length; j++) {
        var item = seri[j];
        var val = Number(item.siparis || 0);
        var pct = Math.max(8, Math.round((val / maxVal) * 85));
        barsHtml +=
          '<div class="bar-col">' +
          '<div class="bar-fill" style="height:' + pct + '%" title="' + val + ' sipariş"></div>' +
          '<span class="bar-lbl">' + escapeHtml(item.etiket || item.tarih || "") + "</span>" +
          "</div>";
      }
      if ($("chartBars")) {
        $("chartBars").innerHTML = barsHtml || '<div class="muted-sm">Seri verisi yok.</div>';
      }
    })
    .catch(function (err) {
      setOnline(false);
      if ($("reportCard")) $("reportCard").innerHTML = '<div class="muted-sm">Rapor alınamadı.</div>';
      writeLog("Rapor hatası: " + err.message);
    });
}

function loadHealth() {
  if ($("healthBox")) $("healthBox").textContent = "Kontrol ediliyor...";
  apiReq("/api/health")
    .then(function (h) {
      setOnline(true);
      if ($("healthBox")) $("healthBox").textContent = JSON.stringify(h, null, 2);
    })
    .catch(function (err) {
      setOnline(false);
      if ($("healthBox")) $("healthBox").textContent = "Bağlantı hatası: " + err.message;
      writeLog("Sağlık kontrolü hatası: " + err.message);
    });
}

function bindEvents() {
  if (appInitialized) return;
  appInitialized = true;

  var navItems = document.querySelectorAll("#bottomNav .nav-item");
  for (var i = 0; i < navItems.length; i++) {
    navItems[i].addEventListener("click", function () {
      switchTab(this.getAttribute("data-tab"));
    });
  }

  if ($("btnYenileTop")) {
    $("btnYenileTop").addEventListener("click", function () {
      switchTab(currentTab);
    });
  }
  if ($("btnYenile")) {
    $("btnYenile").addEventListener("click", function () {
      loadDashboard();
      writeLog("Panel manuel yenilendi.");
    });
  }
  if ($("btnTara")) {
    $("btnTara").addEventListener("click", function () {
      writeLog("Tarama başlatma isteği gönderiliyor...");
      apiReq("/api/scan/start", "POST", {})
        .then(function (r) {
          writeLog((r && r.mesaj) || "Tarama başlatıldı.");
          setTimeout(loadDashboard, 1000);
        })
        .catch(function (err) {
          writeLog("Tarama başlatılamadı: " + err.message);
        });
    });
  }
  if ($("btnDurdur")) {
    $("btnDurdur").addEventListener("click", function () {
      writeLog("Tarama durdurma isteği gönderiliyor...");
      apiReq("/api/scan/stop", "POST", {})
        .then(function (r) {
          writeLog((r && r.mesaj) || "Tarama durduruldu.");
          setTimeout(loadDashboard, 1000);
        })
        .catch(function (err) {
          writeLog("Tarama durdurulamadı: " + err.message);
        });
    });
  }

  var qCards = document.querySelectorAll(".q-card[data-open-queue]");
  for (var q = 0; q < qCards.length; q++) {
    qCards[q].addEventListener("click", function () {
      currentQueue = this.getAttribute("data-open-queue") || "yola";
      switchTab("queues");
    });
  }

  if ($("btnQuickOrders")) {
    $("btnQuickOrders").addEventListener("click", function () {
      switchTab("orders");
    });
  }
  if ($("btnQuickReports")) {
    $("btnQuickReports").addEventListener("click", function () {
      switchTab("reports");
    });
  }
  if ($("btnExcelDownload")) {
    $("btnExcelDownload").addEventListener("click", function () {
      var url = getCleanUrl() + "/api/export/excel";
      writeLog("Excel indirme bağlantısı açılıyor: " + url);
      window.open(url, "_blank");
    });
  }

  if ($("btnVoiceListen")) {
    $("btnVoiceListen").addEventListener("click", startVoiceRecognition);
  }
  if ($("btnVoiceSpeak")) {
    $("btnVoiceSpeak").addEventListener("click", function () {
      var summary = buildSummarySpeech();
      setVoiceStatus("ÖZET OKUNUYOR", summary);
      speakText(summary);
    });
  }
  if ($("btnVoiceStop")) {
    $("btnVoiceStop").addEventListener("click", function () {
      stopSpeaking();
      setVoiceStatus("HAZIR", "Sesli yanıt durduruldu.");
    });
  }
  if ($("btnVoiceSend")) {
    $("btnVoiceSend").addEventListener("click", function () {
      var val = $("voiceCmdInput") ? $("voiceCmdInput").value : "";
      if (val && val.trim()) {
        handleVoiceCommand(val.trim());
        $("voiceCmdInput").value = "";
      }
    });
  }
  if ($("voiceCmdInput")) {
    $("voiceCmdInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        if (this.value && this.value.trim()) {
          handleVoiceCommand(this.value.trim());
          this.value = "";
        }
      }
    });
  }

  var vChips = document.querySelectorAll("#voiceQuickChips .filter-chip");
  for (var vc = 0; vc < vChips.length; vc++) {
    vChips[vc].addEventListener("click", function () {
      var cmd = this.getAttribute("data-vcmd");
      if (cmd) handleVoiceCommand(cmd);
    });
  }

  var qChips = document.querySelectorAll("#queueChips .filter-chip");
  for (var k = 0; k < qChips.length; k++) {
    qChips[k].addEventListener("click", function () {
      currentQueue = this.getAttribute("data-q") || "yola";
      syncQueueChipState();
      loadQueue();
    });
  }
  if ($("showDoneToggle")) {
    $("showDoneToggle").addEventListener("change", loadQueue);
  }

  if ($("orderSearchBtn")) {
    $("orderSearchBtn").addEventListener("click", loadOrders);
  }
  if ($("orderSearchInput")) {
    $("orderSearchInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        loadOrders();
      }
    });
  }
  var stChips = document.querySelectorAll("#orderStatusChips .filter-chip");
  for (var s = 0; s < stChips.length; s++) {
    stChips[s].addEventListener("click", function () {
      for (var x = 0; x < stChips.length; x++) stChips[x].classList.remove("active");
      this.classList.add("active");
      currentOrderStatus = this.getAttribute("data-durum") || "";
      loadOrders();
    });
  }

  var rSegs = document.querySelectorAll("#reportSegs .seg-btn");
  for (var r = 0; r < rSegs.length; r++) {
    rSegs[r].addEventListener("click", function () {
      for (var y = 0; y < rSegs.length; y++) rSegs[y].classList.remove("active");
      this.classList.add("active");
      currentReportPeriod = this.getAttribute("data-donem") || "bugun";
      loadReport();
    });
  }

  if ($("toggleKeyBtn")) {
    $("toggleKeyBtn").addEventListener("click", function () {
      var inp = $("apiKeyInput");
      if (!inp) return;
      if (inp.type === "password") {
        inp.type = "text";
        this.textContent = "Gizle";
      } else {
        inp.type = "password";
        this.textContent = "Göster";
      }
    });
  }
  if ($("saveBtn")) {
    $("saveBtn").addEventListener("click", function () {
      var u = getCleanUrl();
      var k = getCleanKey();
      localStorage.setItem(STORAGE_URL, u);
      localStorage.setItem(STORAGE_KEY, k);
      writeLog("Ayarlar kaydedildi -> " + u);
      loadDashboard();
    });
  }
  if ($("pingBtn")) {
    $("pingBtn").addEventListener("click", function () {
      writeLog("Ping gönderiliyor...");
      loadHealth();
    });
  }
  if ($("btnBackup")) {
    $("btnBackup").addEventListener("click", function () {
      writeLog("Yedek alınıyor...");
      apiReq("/api/backup", "POST", {})
        .then(function (res) {
          writeLog("Yedek tamamlandı: " + ((res && res.mesaj) || "OK"));
        })
        .catch(function (err) {
          writeLog("Yedek hatası: " + err.message);
        });
    });
  }
  if ($("btnHealth")) {
    $("btnHealth").addEventListener("click", loadHealth);
  }
  if ($("clearLogBtn")) {
    $("clearLogBtn").addEventListener("click", function () {
      if ($("logBox")) $("logBox").textContent = "";
    });
  }

  if ($("closeModalBtn")) {
    $("closeModalBtn").addEventListener("click", closeOrderModal);
  }
  if ($("orderModal")) {
    $("orderModal").addEventListener("click", function (e) {
      if (e.target === $("orderModal")) closeOrderModal();
    });
  }
}

document.addEventListener("DOMContentLoaded", function () {
  if ($("baseUrlInput")) {
    $("baseUrlInput").value = localStorage.getItem(STORAGE_URL) || DEFAULT_URL;
  }
  if ($("apiKeyInput")) {
    $("apiKeyInput").value = localStorage.getItem(STORAGE_KEY) || EMBEDDED_API_KEY || "";
  }
  bindEvents();
  switchTab("panel");
  setVoiceStatus("JS AKTİF", "Asistan ve buton motoru bağlandı. Komut verebilirsin.");
  writeLog("Titan HUD & Sesli Asistan hazır.");
});
