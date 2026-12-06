/* UTABT PWA — frontend statis (GitHub Pages) + backend Apps Script.
   Semua data lewat API_URL; tidak ada data yang di-hardcode di sini. */
const API_URL = "https://script.google.com/macros/s/AKfycbw4_ZP2bOzZUHTx5xhp-yOJKpRlap_W4wP_uslK-yPUvCXfyAe0wF8XVWwMe9E1yAThGQ/exec";
const TOKEN_KEY = "utabt_token";
const HASHTAG = "#UdahTauApaBaruTau";

const app = document.getElementById("app");
const topbar = document.getElementById("topbar");
const bottomnav = document.getElementById("bottomnav");
const banner = document.getElementById("offline-banner");
const toastEl = document.getElementById("toast");

let authed = false;
let toastTimer = null;

/* ---------- util ---------- */
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function toast(msg, isErr) {
  toastEl.textContent = msg;
  toastEl.classList.toggle("err", !!isErr);
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3500);
}
function loading(msg) {
  app.innerHTML = '<div class="spinner"><div class="ring"></div>' + esc(msg || "Memuat…") + "</div>";
}
function fmtDurasi(detik) {
  const d = Number(detik);
  if (!d || isNaN(d)) return "—";
  if (d >= 60) {
    const m = Math.floor(d / 60);
    const s = Math.round((d - m * 60) * 10) / 10;
    return m + " mnt " + String(s).replace(".", ",") + " dtk";
  }
  return String(Math.round(d * 100) / 100).replace(".", ",") + " dtk";
}
/* Player review pakai iframe preview Drive dengan ?rm=minimal (mode minimal
   Drive: tanpa bar atas/nama file, jadi tampilannya bersih dan presisi 9:16).
   Catatan: tag <video> native dengan URL uc download TIDAK bisa dipakai —
   Drive mengembalikan file dengan header Content-Disposition: attachment,
   jadi Chrome di HP menolak memutarnya; dan file mp4 tidak bisa di-push ke
   GitHub lewat connector karena snapshot hanya menerima file teks UTF-8.) */
function drivePreview(link) {
  if (!link) return "";
  const m = String(link).match(/\/file\/d\/([A-Za-z0-9_-]+)/);
  if (m) return "https://drive.google.com/file/d/" + m[1] + "/preview?rm=minimal";
  const m2 = String(link).match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (m2) return "https://drive.google.com/file/d/" + m2[1] + "/preview?rm=minimal";
  return link;
}
function chipFor(status) {
  const s = String(status || "").toLowerCase();
  let cls = "chip-grey";
  if (s.includes("locked") || s === "tayang" || s === "siap posting" || s === "disetujui" || s === "dipilih" || s === "selesai") cls = "chip-green";
  else if (s.includes("menunggu") || s.includes("revisi") || s.includes("direview") || s.includes("draft") || s.includes("dikerjakan")) cls = "chip-amber";
  else if (s.includes("gagal") || s.includes("ditolak")) cls = "chip-coral";
  else if (s.includes("ide") || s.includes("naskah") || s.includes("produksi") || s.includes("perbandingan")) cls = "chip-teal";
  return '<span class="chip ' + cls + '">' + esc(status || "—") + "</span>";
}
function setOffline(on) { banner.classList.toggle("show", !!on); }
window.addEventListener("online", () => { setOffline(false); route(); });
window.addEventListener("offline", () => setOffline(true));
if (!navigator.onLine) setOffline(true);

/* ---------- API ---------- */
function getToken() { return localStorage.getItem(TOKEN_KEY) || ""; }
function setToken(t) { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); }

async function api(action, params, opts) {
  opts = opts || {};
  const body = Object.assign({ action: action }, params || {});
  if (!opts.noAuth) body.token = getToken();
  let res;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body)
    });
  } catch (e) {
    setOffline(true);
    throw new Error("Tidak bisa terhubung ke server. Periksa koneksi internet, lalu coba lagi.");
  }
  let json;
  try { json = await res.json(); }
  catch (e) { throw new Error("Server mengembalikan jawaban yang tidak bisa dibaca."); }
  if (!json.ok) {
    if (json.error === "token_kadaluarsa" || json.error === "token_tidak_valid" || json.error === "belum_login") {
      setToken("");
      authed = false;
      showAuth();
      throw new Error("Sesi habis. Silakan login lagi.");
    }
    throw new Error(json.error || "Terjadi kesalahan di server.");
  }
  setOffline(false);
  return json.data;
}

/* ---------- auth ---------- */
async function checkAuth() {
  try {
    const d = await api("authStatus", {}, { noAuth: true });
    return d; // {hasPin, authed}
  } catch (e) {
    return null;
  }
}
function showShell(show) {
  topbar.hidden = !show;
  bottomnav.hidden = !show;
}

function pinField(id, label, placeholder) {
  return '<div class="field"><label for="' + id + '">' + label + '</label>' +
    '<input type="password" id="' + id + '" inputmode="numeric" pattern="[0-9]{4,6}" ' +
    'maxlength="6" autocomplete="off" placeholder="' + (placeholder || "••••") + '"></div>';
}

function showAuth(mode) {
  // mode: "setup" | "login" | "reset" (lupa PIN)
  mode = mode || "login";
  showShell(false);
  const wrap = (inner) =>
    '<div class="auth-wrap"><img class="auth-logo" src="logo.png" alt="UTABT">' +
    '<h1>UTABT</h1><p class="tagline">Udah Tau Apa Baru Tau — kontrol video sains</p>' + inner + "</div>";

  if (mode === "setup") {
    app.innerHTML = wrap(
      '<h2>Buat PIN dulu</h2>' +
      '<p class="muted">PIN 4–6 angka. Dipakai untuk membuka PWA ini di HP mana pun. Jangan pakai tanggal lahir.</p>' +
      '<form id="f-setup">' +
      pinField("pin1", "PIN baru") +
      pinField("pin2", "Ulangi PIN baru") +
      '<button class="btn btn-teal" type="submit">Simpan PIN &amp; Masuk</button></form>' +
      '<p class="hint">PIN tersimpan terenkripsi di server. Kalau lupa, bisa reset lewat email.</p>');
    document.getElementById("f-setup").addEventListener("submit", async (e) => {
      e.preventDefault();
      const p1 = document.getElementById("pin1").value.trim();
      const p2 = document.getElementById("pin2").value.trim();
      if (!/^\d{4,6}$/.test(p1)) return toast("PIN harus 4–6 angka.", true);
      if (p1 !== p2) return toast("PIN tidak sama. Ulangi lagi.", true);
      try {
        const d = await api("setupPin", { pin: p1 }, { noAuth: true });
        setToken(d.token); authed = true;
        toast("PIN dibuat. Selamat datang!");
        route();
      } catch (err) { toast(err.message, true); }
    });
    return;
  }

  if (mode === "reset") {
    app.innerHTML = wrap(
      '<h2>Lupa PIN</h2>' +
      '<p class="muted">Kode reset 6 angka dikirim ke email pemilik (cek Gmail). Kode berlaku 15 menit.</p>' +
      '<form id="f-reset-req"><button class="btn btn-teal" type="submit" id="btn-kirim-kode">Kirim Kode Reset</button></form>' +
      '<p class="hint" id="reset-sentto"></p>' +
      '<form id="f-reset-confirm" hidden>' +
      '<div class="field"><label for="reset-code">Kode 6 angka</label>' +
      '<input type="text" id="reset-code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" placeholder="123456"></div>' +
      pinField("reset-pin", "PIN baru") +
      '<button class="btn btn-teal" type="submit">Reset PIN &amp; Masuk</button></form>' +
      '<button class="link-btn" id="back-login">← Kembali ke login</button>');
    document.getElementById("f-reset-req").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btn-kirim-kode");
      btn.disabled = true; btn.textContent = "Mengirim…";
      try {
        const d = await api("requestPinReset", {}, { noAuth: true });
        document.getElementById("reset-sentto").textContent = "Kode dikirim ke " + (d.sentTo || "email pemilik") + ".";
        document.getElementById("f-reset-confirm").hidden = false;
        toast("Kode reset terkirim.");
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false; btn.textContent = "Kirim Kode Reset";
      }
    });
    document.getElementById("f-reset-confirm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = document.getElementById("reset-code").value.trim();
      const pin = document.getElementById("reset-pin").value.trim();
      if (!/^\d{6}$/.test(code)) return toast("Kode harus 6 angka.", true);
      if (!/^\d{4,6}$/.test(pin)) return toast("PIN baru harus 4–6 angka.", true);
      try {
        const d = await api("confirmPinReset", { code: code, newPin: pin }, { noAuth: true });
        setToken(d.token); authed = true;
        toast("PIN berhasil direset.");
        route();
      } catch (err) { toast(err.message === "kode_salah" ? "Kode salah atau sudah kedaluwarsa." : err.message, true); }
    });
    document.getElementById("back-login").addEventListener("click", () => showAuth("login"));
    return;
  }

  // login
  app.innerHTML = wrap(
    '<h2>Masukkan PIN</h2>' +
    '<form id="f-login">' +
    pinField("login-pin", "PIN") +
    '<button class="btn btn-teal" type="submit">Masuk</button></form>' +
    '<button class="link-btn" id="lupa-pin">Lupa PIN?</button>');
  document.getElementById("f-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pin = document.getElementById("login-pin").value.trim();
    if (!/^\d{4,6}$/.test(pin)) return toast("PIN harus 4–6 angka.", true);
    try {
      const d = await api("login", { pin: pin }, { noAuth: true });
      setToken(d.token); authed = true;
      toast("Selamat datang kembali!");
      route();
    } catch (err) { toast(err.message === "pin_salah" ? "PIN salah. Coba lagi." : err.message, true); }
  });
  document.getElementById("lupa-pin").addEventListener("click", () => showAuth("reset"));
}

async function ensureAuth() {
  if (authed) return true;
  const st = await checkAuth();
  if (!st) { // server tidak terjangkau
    setOffline(true);
    app.innerHTML = '<div class="auth-wrap"><h2>Tidak bisa terhubung</h2>' +
      '<p class="muted">Server tidak bisa dihubungi. Periksa koneksi internet, lalu coba lagi.</p>' +
      '<button class="btn btn-teal" onclick="location.reload()">Coba Lagi</button></div>';
    return false;
  }
  if (st.authed && getToken()) { authed = true; return true; }
  if (!st.hasPin) showAuth("setup");
  else showAuth("login");
  return false;
}

/* ---------- router ---------- */
function parseHash() {
  const h = (location.hash || "#/").replace(/^#/, "");
  const parts = h.split("/").filter(Boolean);
  return parts; // [] = beranda
}
function navActive(route) {
  document.querySelectorAll("nav.bottom a").forEach((a) => {
    a.classList.toggle("active", a.dataset.route === route);
  });
}

async function route() {
  if (!(await ensureAuth())) return;
  showShell(true);
  const parts = parseHash();
  window.scrollTo(0, 0);
  try {
    if (parts.length === 0) { navActive("home"); await renderHome(); }
    else if (parts[0] === "episode" && parts[1]) { navActive("home"); await renderEpisode(parts[1]); }
    else if (parts[0] === "ide") { navActive("ide"); await renderIdeas(); }
    else if (parts[0] === "naskah" && parts[1]) { navActive("home"); await renderNaskah(parts[1]); }
    else if (parts[0] === "review" && parts[1]) { navActive("home"); await renderReview(parts[1]); }
    else if (parts[0] === "posting" && parts[1]) { navActive("home"); await renderPosting(parts[1]); }
    else if (parts[0] === "pengaturan") { navActive("pengaturan"); await renderPengaturan(); }
    else { navActive("home"); await renderHome(); }
  } catch (e) {
    app.innerHTML = '<div class="card"><h2>Terjadi kesalahan</h2><p>' + esc(e.message) + '</p>' +
      '<button class="btn btn-teal" onclick="location.reload()">Muat Ulang</button></div>';
  }
}
window.addEventListener("hashchange", route);
document.getElementById("btn-refresh").addEventListener("click", route);
document.getElementById("btn-settings").addEventListener("click", () => { location.hash = "#/pengaturan"; });

/* ---------- Beranda ---------- */
async function renderHome() {
  loading("Memuat episode…");
  const [eps, stats] = await Promise.all([
    api("getEpisodes", {}),
    api("getStats", {}).catch(() => null)
  ]);
  const episodes = eps.episodes || [];
  const needs = [];
  episodes.forEach((ep) => {
    (ep.needsYou || []).forEach((n) => needs.push({ episode: ep.episode, judul: ep.judul, text: n }));
  });
  const saranMenunggu = stats ? (stats.saranMenunggu || 0) : 0;

  let html = "";
  // Yang nunggu lo — PALING ATAS
  html += '<section><h2>Yang nunggu lo ' +
    (needs.length ? '<span class="badge-count">' + needs.length + "</span>" : "") + "</h2>";
  if (needs.length === 0 && !saranMenunggu) {
    html += '<div class="empty">✅ Semua beres — tidak ada yang menunggu keputusan lo.</div>';
  } else {
    needs.forEach((n) => {
      html += '<div class="needs-item" onclick="location.hash=\'#/episode/' + esc(n.episode) + '\'">' +
        '<span class="dot"></span><div class="txt">' + esc(n.text) +
        '<div class="sub">' + esc(n.episode) + " — " + esc(n.judul) + "</div></div><span>›</span></div>";
    });
    if (saranMenunggu) {
      html += '<div class="needs-item" onclick="location.hash=\'#/ide\'">' +
        '<span class="dot"></span><div class="txt">' + saranMenunggu + " saran vidIQ menunggu approve/tolak" +
        '<div class="sub">Cek di layar Posting tiap episode</div></div><span>›</span></div>';
    }
  }
  html += "</section>";

  // Ringkasan angka
  if (stats) {
    html += '<section><div class="stat-grid">' +
      '<div class="card"><span class="big-number">' + esc(stats.locked || 0) + '</span><div class="lbl">Video LOCKED</div></div>' +
      '<div class="card"><span class="big-number">' + esc(stats.siapPosting || 0) + '</span><div class="lbl">Siap posting</div></div>' +
      '<div class="card"><span class="big-number">' + esc(stats.tayang || 0) + '</span><div class="lbl">Sudah tayang</div></div>' +
      '<div class="card"><span class="big-number">' + esc(stats.butuhTindakan || 0) + '</span><div class="lbl">Butuh tindakan</div></div>' +
      "</div></section>";
  }

  // Daftar episode
  html += '<section><h2>Video UTABT</h2>';
  if (!episodes.length) {
    html += '<div class="empty">Belum ada episode. Minta ide baru di bawah.</div>';
  }
  episodes.forEach((ep) => {
    html += '<div class="card clickable" onclick="location.hash=\'#/episode/' + esc(ep.episode) + '\'">' +
      '<div class="ep-row"><div class="ep-num">' + esc(ep.episode) + '</div>' +
      '<div class="ep-body"><div class="ep-title">' + esc(ep.judul) + "</div>" +
      '<div class="ep-meta">' + esc(fmtDurasi(ep.durasi)) +
      (ep.tayang ? " · Sudah tayang" : (ep.postingStatus ? " · " + esc(ep.postingStatus) : "")) + "</div></div>" +
      '<div style="text-align:right">' + chipFor(ep.status) +
      ((ep.needsYou && ep.needsYou.length) ? '<div style="margin-top:6px"><span class="badge-count">' + ep.needsYou.length + "</span></div>" : "") +
      '</div><span class="ep-arrow">›</span></div></div>';
  });
  html += "</section>";

  html += '<a class="btn btn-coral" href="#/ide">💡 Minta Ide Baru</a>';
  html += '<p class="muted small" style="text-align:center;margin-top:16px">Hashtag resmi: ' + HASHTAG + "</p>";
  app.innerHTML = html;
}

/* ---------- Detail episode ---------- */
function stageStatus(detail, stage) {
  // Mengembalikan {cls: "done"|"now"|"todo", text}
  const ep = detail || {};
  const status = String(ep.status || "").toLowerCase();
  const posting = String(ep.postingStatus || "").toLowerCase();
  const versions = detail.scripts || detail.scriptVersions || detail.versions || [];
  const prod = detail.production || detail.stages || [];
  switch (stage) {
    case "Ide":
      return { cls: "done", text: "Ide dipilih: " + (ep.judul || "—") };
    case "Naskah": {
      const approved = versions.find((v) => String(v.status).toLowerCase() === "disetujui");
      if (approved) return { cls: "done", text: "Naskah " + approved.versi + " disetujui" };
      const latest = versions[0];
      if (latest) {
        const lst = String(latest.status).toLowerCase();
        if (lst === "dikerjakan") return { cls: "now", text: "Naskah " + latest.versi + " sedang ditulis Muse…" };
        return { cls: "now", text: "Naskah " + latest.versi + " menunggu keputusan (" + latest.status + ")" };
      }
      return { cls: "todo", text: "Naskah belum ditulis" };
    }
    case "Produksi": {
      if (!prod.length) return { cls: status.includes("locked") ? "done" : "todo", text: "Tidak ada data produksi" };
      const done = prod.filter((p) => String(p.status).toLowerCase() === "selesai").length;
      if (done === prod.length) return { cls: "done", text: done + "/" + prod.length + " tahap selesai" };
      const cur = prod.find((p) => ["dikerjakan", "gagal"].includes(String(p.status).toLowerCase()));
      return { cls: cur ? "now" : "todo", text: done + "/" + prod.length + " tahap selesai" + (cur ? " — " + cur.tahap + ": " + cur.status : "") };
    }
    case "Review & Lock":
      if (status.includes("locked")) return { cls: "done", text: "LOCKED — versi final" };
      return { cls: "now", text: "Video menunggu review & lock" };
    case "Paket Posting":
      if (posting === "siap posting") return { cls: "done", text: "Siap posting" };
      if (posting === "tayang") return { cls: "done", text: "Sudah tayang" };
      return { cls: "now", text: posting ? ("Status: " + ep.postingStatus) : "Paket posting belum disusun" };
    case "Tayang":
      if (posting === "tayang" || ep.tayang) return { cls: "done", text: "Tayang di YouTube" + (ep.youtubeLink ? "" : "") };
      return { cls: "todo", text: "Belum tayang — posting manual via YouTube Studio" };
  }
  return { cls: "todo", text: "" };
}

async function renderEpisode(epId) {
  loading("Memuat detail " + epId + "…");
  const d = await api("getEpisode", { episode: epId });
  const ep = d.episode || d || {};
  const notes = d.notes || [];
  const stages = ["Ide", "Naskah", "Produksi", "Review & Lock", "Paket Posting", "Tayang"];
  let html = '<p><a href="#/">← Beranda</a></p>';
  html += "<h1>" + esc(epId) + " — " + esc(ep.judul || "") + "</h1>";
  html += '<p>' + chipFor(ep.status) + " " + (ep.postingStatus ? chipFor(ep.postingStatus) : "") + "</p>";
  html += '<div class="card"><div class="kv"><span>Durasi</span><b>' + esc(fmtDurasi(ep.durasi)) + "</b></div>" +
    (ep.tanggal ? '<div class="kv"><span>Tanggal</span><b>' + esc(ep.tanggal) + "</b></div>" : "") +
    (ep.driveLink ? '<div class="kv"><span>File video</span><b><a href="' + esc(ep.driveLink) + '" target="_blank" rel="noopener">Buka di Drive ↗</a></b></div>' : "") +
    (ep.naskahLink ? '<div class="kv"><span>Naskah</span><b><a href="' + esc(ep.naskahLink) + '" target="_blank" rel="noopener">Buka ↗</a></b></div>' : "") +
    (ep.youtubeLink ? '<div class="kv"><span>YouTube</span><b><a href="' + esc(ep.youtubeLink) + '" target="_blank" rel="noopener">Tonton ↗</a></b></div>' : "") +
    "</div>";

  if (ep.needsYou && ep.needsYou.length) {
    html += "<h2>Yang nunggu lo</h2>";
    ep.needsYou.forEach((n) => {
      html += '<div class="needs-item"><span class="dot"></span><div class="txt">' + esc(n) + "</div></div>";
    });
  }

  html += "<h2>Alur</h2><ol class=\"timeline\">";
  stages.forEach((st, i) => {
    const s = stageStatus(Object.assign({}, ep, d), st);
    html += '<li class="tl-' + s.cls + '"><div class="tl-dot">' + (s.cls === "done" ? "✓" : (i + 1)) + '</div>' +
      '<div class="tl-body"><div class="tl-title">' + st + '</div><div class="tl-status">' + esc(s.text) + "</div></div></li>";
  });
  html += "</ol>";

  html += '<div class="btn-row">' +
    '<a class="btn btn-teal" href="#/naskah/' + esc(epId) + '">Naskah</a>' +
    '<a class="btn btn-teal" href="#/review/' + esc(epId) + '">Review Video</a>' +
    '<a class="btn btn-teal" href="#/posting/' + esc(epId) + '">Posting</a></div>';

  // Produksi (kalau ada datanya)
  const prod = d.production || d.stages || [];
  if (prod.length) {
    html += '<h2 style="margin-top:24px">Produksi</h2><div class="card">';
    prod.forEach((p) => {
      html += '<div class="kv"><span>' + esc(p.tahap) + "</span><b>" + esc(p.status) + "</b></div>";
      if (p.detail) html += '<p class="muted small">' + esc(p.detail) + "</p>";
    });
    html += "</div>";
    const failed = prod.find((p) => String(p.status).toLowerCase() === "gagal");
    if (failed) {
      html += '<button class="btn btn-outline" id="btn-retry-prod">Minta Muse Coba Lagi (' + esc(failed.tahap) + ")</button>";
    }
  }

  // Catatan
  html += '<h2 style="margin-top:24px">Catatan</h2><div class="card" id="notes-box">';
  if (!notes.length) html += '<p class="muted">Belum ada catatan untuk episode ini.</p>';
  notes.forEach((n) => { html += noteHtml(n); });
  html += "</div>";
  html += '<form id="f-note"><div class="field"><label for="note-isi">Tulis catatan</label>' +
    '<textarea id="note-isi" placeholder="Catatan untuk Muse / pengingat…"></textarea></div>' +
    '<button class="btn btn-teal" type="submit">Kirim Catatan</button></form>';

  app.innerHTML = html;

  const retryBtn = document.getElementById("btn-retry-prod");
  if (retryBtn) {
    retryBtn.addEventListener("click", async () => {
      const failed = prod.find((p) => String(p.status).toLowerCase() === "gagal");
      try {
        await api("requestProduction", { episode: epId, tahap: failed.tahap, note: "Render/produksi gagal, minta coba lagi." });
        toast("Request dikirim ke Muse.");
        route();
      } catch (e) { toast(e.message, true); }
    });
  }
  document.getElementById("f-note").addEventListener("submit", async (e) => {
    e.preventDefault();
    const isi = document.getElementById("note-isi").value.trim();
    if (!isi) return toast("Tulis dulu catatannya.", true);
    try {
      await api("addNote", { episode: epId, penulis: "user", isi: isi, terkait: "umum" });
      toast("Catatan terkirim.");
      route();
    } catch (err) { toast(err.message, true); }
  });
}

function noteHtml(n) {
  return '<div class="note"><div class="note-head"><span class="note-author ' +
    (n.penulis === "Muse" ? "muse" : "") + '">' + esc(n.penulis === "Muse" ? "Muse" : "Lo") + "</span>" +
    '<span class="note-time">' + esc(n.waktu || "") + "</span>" +
    (n.terkait ? '<span class="chip chip-grey">' + esc(n.terkait) + "</span>" : "") + "</div>" +
    '<div class="note-body">' + esc(n.isi) + "</div></div>";
}

/* ---------- Minta Ide ---------- */
async function renderIdeas() {
  loading("Memuat ide…");
  const d = await api("listIdeas", {});
  const ideas = d.ideas || [];
  let html = "<h1>Minta Ide Baru</h1>";
  html += '<p class="muted">Tulis topik bebas, atau kosongkan supaya Muse yang mengusulkan. Muse akan mengisi 3 kandidat ide — lo pilih 1.</p>';
  html += '<form id="f-idea"><div class="field"><label for="idea-topic">Topik (opsional)</label>' +
    '<input type="text" id="idea-topic" placeholder="cth: kenapa langit biru, kenapa kita menguap…"></div>' +
    '<button class="btn btn-coral" type="submit">💡 Minta Ide ke Muse</button></form>';
  html += '<h2 style="margin-top:24px">Kandidat Ide</h2>';
  const open = ideas.filter((i) => String(i.status).toLowerCase() === "diusulkan");
  const rest = ideas.filter((i) => String(i.status).toLowerCase() !== "diusulkan");
  if (!ideas.length) html += '<div class="empty">Belum ada kandidat ide. Minta ide di atas, lalu tunggu Muse mengisi.</div>';
  open.forEach((i) => { html += ideaCard(i, true); });
  if (rest.length) {
    html += '<h3 style="margin-top:16px">Sudah diputuskan</h3>';
    rest.forEach((i) => { html += ideaCard(i, false); });
  }
  app.innerHTML = html;

  document.getElementById("f-idea").addEventListener("submit", async (e) => {
    e.preventDefault();
    const topic = document.getElementById("idea-topic").value.trim();
    try {
      await api("requestIdea", { topic: topic });
      toast("Request ide terkirim. Muse akan mengisi kandidatnya.");
      route();
    } catch (err) { toast(err.message, true); }
  });
  document.querySelectorAll("[data-pick-idea]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.pickIdea;
      btn.disabled = true; btn.textContent = "Memilih…";
      try {
        const r = await api("pickIdea", { ideaId: id });
        toast("Ide dipilih — jadi " + (r.episode || "episode baru") + "!");
        location.hash = "#/episode/" + (r.episode || "");
      } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = "Pilih Ide Ini"; }
    });
  });
}
function ideaCard(i, pickable) {
  return '<div class="card"><div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">' +
    chipFor(i.status) +
    (i.sumber ? '<span class="chip chip-grey">dari ' + esc(i.sumber) + "</span>" : "") +
    (i.waktu ? '<span class="muted small">' + esc(i.waktu) + "</span>" : "") + "</div>" +
    "<h3>" + esc(i.judul) + "</h3>" +
    (i.topik ? '<p class="muted small">Topik: ' + esc(i.topik) + "</p>" : "") +
    (i.angle ? "<p><b>Angle:</b> " + esc(i.angle) + "</p>" : "") +
    (i.alasan ? "<p><b>Kenapa menarik:</b> " + esc(i.alasan) + "</p>" : "") +
    (i.dipilihUntuk ? '<p class="muted small">Dipilih untuk: ' + esc(i.dipilihUntuk) + "</p>" : "") +
    (pickable ? '<button class="btn btn-teal" data-pick-idea="' + esc(i.id) + '">Pilih Ide Ini</button>' : "") +
    "</div>";
}

/* ---------- Naskah ---------- */
async function renderNaskah(epId) {
  loading("Memuat naskah " + epId + "…");
  const d = await api("getScript", { episode: epId });
  const versions = d.versions || [];
  let html = '<p><a href="#/episode/' + esc(epId) + '">← ' + esc(epId) + "</a></p>";
  html += "<h1>Naskah " + esc(epId) + "</h1>";
  if (!versions.length) {
    html += '<div class="empty">Belum ada naskah untuk episode ini. Naskah ditulis Muse setelah ide dipilih.</div>';
  }
  versions.forEach((v, idx) => {
    html += '<div class="card"><div class="version-row"><div class="v-body">' +
      "<b>" + esc(v.versi) + "</b> " + chipFor(v.status) +
      (v.waktu ? '<div class="muted small">' + esc(v.waktu) + "</div>" : "") +
      (v.catatanRevisi ? '<div class="muted small">Catatan revisi: ' + esc(v.catatanRevisi) + "</div>" : "") +
      "</div>" +
      (v.driveLink ? '<a class="btn btn-sm btn-outline" href="' + esc(v.driveLink) + '" target="_blank" rel="noopener">Drive ↗</a>' : "") +
      "</div>";
    if (v.isi) html += '<div class="script-text">' + esc(v.isi) + "</div>";
    const st = String(v.status).toLowerCase();
    if (st !== "disetujui" && st !== "ditolak" && st !== "dikerjakan") {
      html += '<div class="btn-row" style="margin-top:12px">' +
        '<button class="btn btn-teal" data-approve-script="' + esc(v.versi) + '">✓ Approve</button>' +
        '<button class="btn btn-outline" data-revise-script="' + esc(v.versi) + '">Minta Revisi</button></div>' +
        '<div class="field" id="rev-wrap-' + idx + '" hidden style="margin-top:12px">' +
        '<label for="rev-note-' + idx + '">Catatan revisi</label>' +
        '<textarea id="rev-note-' + idx + '" placeholder="Tulis apa yang perlu diubah…"></textarea>' +
        '<button class="btn btn-coral" data-send-revision="' + esc(v.versi) + '" data-idx="' + idx + '">Kirim Revisi</button></div>';
    }
    html += "</div>";
  });
  app.innerHTML = html;

  document.querySelectorAll("[data-approve-script]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true; btn.textContent = "Menyetujui…";
      try {
        await api("approveScript", { episode: epId, versi: btn.dataset.approveScript });
        toast("Naskah disetujui. Lanjut ke produksi.");
        route();
      } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = "✓ Approve"; }
    });
  });
  document.querySelectorAll("[data-revise-script]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = btn.closest(".card").querySelector("[id^=rev-wrap-]").id.replace("rev-wrap-", "");
      document.getElementById("rev-wrap-" + idx).hidden = false;
      document.getElementById("rev-note-" + idx).focus();
    });
  });
  document.querySelectorAll("[data-send-revision]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = btn.dataset.idx;
      const note = document.getElementById("rev-note-" + idx).value.trim();
      if (!note) return toast("Tulis dulu catatan revisinya.", true);
      btn.disabled = true; btn.textContent = "Mengirim…";
      try {
        await api("requestScriptRevision", { episode: epId, versi: btn.dataset.sendRevision, note: note });
        toast("Revisi diminta. Muse akan menulis versi baru.");
        route();
      } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = "Kirim Revisi"; }
    });
  });
}

/* ---------- Review Video ---------- */
async function renderReview(epId) {
  loading("Memuat video " + epId + "…");
  const d = await api("getEpisode", { episode: epId });
  const ep = d.episode || d || {};
  const versions = d.versions || d.comparisonVersions || [];
  const locked = versions.find((v) => String(v.status).toLowerCase() === "locked") || null;
  const pending = versions.filter((v) => !["locked", "ditolak", "dipilih"].includes(String(v.status).toLowerCase()));
  const decided = versions.filter((v) => ["ditolak", "dipilih"].includes(String(v.status).toLowerCase()));

  let html = '<p><a href="#/episode/' + esc(epId) + '">← ' + esc(epId) + "</a></p>";
  html += "<h1>Review Video " + esc(epId) + "</h1>";

  // Versi utama = yang sudah Dipilih user; kalau belum ada pilihan,
  // yang menunggu verdict; kalau tidak ada keduanya, yang LOCKED.
  const dipilih = versions.find((v) => String(v.status).toLowerCase() === "dipilih") || null;
  const main = dipilih || pending[0] || locked;
  if (main) {
    html += '<div class="card"><div style="display:flex;gap:8px;align-items:center;margin-bottom:10px">' +
      "<b>" + esc(main.versi) + "</b> " + chipFor(main.status) +
      '<span class="muted small">' + esc(fmtDurasi(main.durasi)) + "</span></div>";
    const prev = drivePreview(main.driveLink || main.linkDrive || "");
    if (prev) {
      html += '<div class="video-wrap"><iframe src="' + esc(prev) + '" allow="autoplay; fullscreen" allowfullscreen title="Preview video ' + esc(main.versi) + '"></iframe></div>';
    } else {
      html += '<div class="empty">Link video belum tersedia.</div>';
    }
    if (main.driveLink) html += '<p><a href="' + esc(main.driveLink) + '" target="_blank" rel="noopener">Buka file di Drive ↗</a></p>';
    if (main.catatan) html += '<p class="muted">' + esc(main.catatan) + "</p>";
    const st = String(main.status).toLowerCase();
    if (st !== "locked") {
      html += '<div class="btn-row"><button class="btn btn-teal" id="btn-lock">🔒 Lock sebagai Final</button>' +
        '<button class="btn btn-outline" id="btn-rev-video">Minta Revisi</button></div>' +
        '<div class="field" id="rev-video-wrap" hidden style="margin-top:12px">' +
        '<label for="rev-video-note">Catatan revisi video</label>' +
        '<textarea id="rev-video-note" placeholder="Tulis apa yang perlu diubah di video ini…"></textarea>' +
        '<button class="btn btn-coral" id="btn-send-rev-video">Kirim Revisi</button></div>' +
        '<p class="hint">Lock = versi final, tidak bisa diubah. Versi banding dibuat sebagai file terpisah — lock tidak menolak versi lain.</p>';
    } else {
      html += '<p class="muted">✅ Versi ini sudah LOCKED sebagai final. Versi banding tetap bisa dibuat sebagai file terpisah.</p>';
    }
    html += "</div>";
  } else {
    html += '<div class="empty">Belum ada video untuk direview. Produksi masih berjalan.</div>';
  }

  // Versi perbandingan
  html += "<h2>Versi Perbandingan</h2>";
  const comps = versions.filter((v) => v !== main);
  if (!comps.length) html += '<div class="empty">Tidak ada versi perbandingan.</div>';
  comps.forEach((v) => {
    html += '<div class="card"><div class="version-row"><div class="v-body">' +
      "<b>" + esc(v.versi) + "</b> " + chipFor(v.status) +
      '<div class="muted small">' + esc(fmtDurasi(v.durasi)) + (v.waktu ? " · " + esc(v.waktu) : "") + "</div>" +
      (v.catatan ? '<div class="muted small">' + esc(v.catatan) + "</div>" : "") + "</div>" +
      (v.driveLink ? '<a class="btn btn-sm btn-outline" href="' + esc(v.driveLink) + '" target="_blank" rel="noopener">Drive ↗</a>' : "") +
      "</div>";
    const st = String(v.status).toLowerCase();
    if (st === "menunggu verdict" || st === "perbandingan") {
      html += '<div class="btn-row" style="margin-top:10px">' +
        '<button class="btn btn-teal" data-verdict="Dipilih" data-id="' + esc(v.id) + '">Dipilih</button>' +
        '<button class="btn btn-danger" data-verdict="Ditolak" data-id="' + esc(v.id) + '">Ditolak</button></div>' +
        '<p class="hint">Dipilih tidak otomatis lock — lock tetap tombol terpisah di atas.</p>';
    }
    html += "</div>";
  });
  app.innerHTML = html;

  const lockBtn = document.getElementById("btn-lock");
  if (lockBtn && main) {
    lockBtn.addEventListener("click", async () => {
      if (!confirm("Lock " + main.versi + " sebagai versi final " + epId + "? Setelah lock, versi ini tidak bisa diubah.")) return;
      lockBtn.disabled = true; lockBtn.textContent = "Mengunci…";
      try {
        await api("lockVideo", { episode: epId, versiId: main.id });
        toast("🔒 " + main.versi + " LOCKED sebagai final.");
        route();
      } catch (e) { toast(e.message, true); lockBtn.disabled = false; lockBtn.textContent = "🔒 Lock sebagai Final"; }
    });
  }
  const revBtn = document.getElementById("btn-rev-video");
  if (revBtn) {
    revBtn.addEventListener("click", () => {
      document.getElementById("rev-video-wrap").hidden = false;
      document.getElementById("rev-video-note").focus();
    });
    document.getElementById("btn-send-rev-video").addEventListener("click", async (e) => {
      const note = document.getElementById("rev-video-note").value.trim();
      if (!note) return toast("Tulis dulu catatan revisinya.", true);
      try {
        await api("addNote", { episode: epId, penulis: "user", isi: "Revisi video " + (main ? main.versi : "") + ": " + note, terkait: "video" });
        toast("Revisi video diminta. Muse akan membuat versi baru.");
        route();
      } catch (err) { toast(err.message, true); }
    });
  }
  document.querySelectorAll("[data-verdict]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const verdict = btn.dataset.verdict;
      btn.disabled = true;
      try {
        await api("verdictVersion", { versiId: btn.dataset.id, verdict: verdict, note: "" });
        toast("Verdict: " + verdict + ".");
        route();
      } catch (e) { toast(e.message, true); btn.disabled = false; }
    });
  });
}

/* ---------- Posting ---------- */
async function renderPosting(epId) {
  loading("Memuat paket posting " + epId + "…");
  const d = await api("getPosting", { episode: epId });
  const p = d.posting || d || {};
  const suggestions = d.suggestions || [];
  let html = '<p><a href="#/episode/' + esc(epId) + '">← ' + esc(epId) + "</a></p>";
  html += "<h1>Paket Posting " + esc(epId) + "</h1>";
  html += "<p>" + chipFor(p.statusPosting || p.status) + "</p>";

  html += '<form id="f-posting"><div class="card">' +
    '<div class="field"><label for="post-judul">Judul posting</label>' +
    '<input type="text" id="post-judul" value="' + esc(p.judulPosting || p.judul || "") + '"></div>' +
    '<div class="field"><label for="post-deskripsi">Deskripsi</label>' +
    '<textarea id="post-deskripsi">' + esc(p.deskripsi || "") + "</textarea></div>" +
    '<div class="field"><label for="post-hashtag">Hashtag</label>' +
    '<input type="text" id="post-hashtag" value="' + esc(p.hashtag || HASHTAG) + '">' +
    '<p class="hint">Hashtag resmi: ' + HASHTAG + " — jangan pakai #UTABT.</p></div>" +
    "</div>" +
    '<button class="btn btn-teal" type="submit">✓ Approve Paket Posting</button></form>';
  html += '<p class="hint">Approve di sini hanya mengubah status di Sheet menjadi “Siap posting”. Posting ke YouTube tetap manual via YouTube Studio.</p>';

  // Saran vidIQ
  const waiting = suggestions.filter((s) => String(s.status).toLowerCase() === "menunggu");
  const doneS = suggestions.filter((s) => String(s.status).toLowerCase() !== "menunggu");
  html += '<h2 style="margin-top:24px">Saran vidIQ ' + (waiting.length ? '<span class="badge-count">' + waiting.length + "</span>" : "") + "</h2>";
  if (!suggestions.length) html += '<div class="empty">Belum ada saran vidIQ untuk episode ini.</div>';
  waiting.forEach((s) => {
    html += '<div class="card"><div style="margin-bottom:6px">' + chipFor(s.jenis) + " " + chipFor(s.status) + "</div>" +
      "<p>" + esc(s.saran) + "</p>" +
      '<div class="btn-row"><button class="btn btn-teal" data-appr-saran="' + esc(s.id) + '">✓ Setuju &amp; Terapkan</button>' +
      '<button class="btn btn-danger" data-tolak-saran="' + esc(s.id) + '">Tolak</button></div>' +
      '<p class="hint">Menyetujui hanya mengubah teks di Sheet — tidak mengubah channel YouTube.</p></div>';
  });
  doneS.forEach((s) => {
    html += '<div class="card"><div style="margin-bottom:6px">' + chipFor(s.jenis) + " " + chipFor(s.status) + "</div>" +
      '<p class="muted">' + esc(s.saran) + "</p></div>";
  });

  // Tandai tayang + statistik
  const isTayang = String(p.statusPosting || p.status || "").toLowerCase() === "tayang" || !!p.youtubeLink;
  html += '<h2 style="margin-top:24px">Tayang</h2><div class="card">';
  if (isTayang && p.youtubeLink) {
    html += '<p>✅ Sudah tayang — <a href="' + esc(p.youtubeLink) + '" target="_blank" rel="noopener">Tonton di YouTube ↗</a></p>';
  } else {
    html += '<p class="muted">Belum tayang. Posting manual via YouTube Studio, lalu isi link di bawah dan tandai tayang.</p>';
  }
  html += '<form id="f-tayang"><div class="field"><label for="yt-link">Link YouTube</label>' +
    '<input type="url" id="yt-link" placeholder="https://www.youtube.com/watch?v=…" value="' + esc(p.youtubeLink || "") + '"></div>' +
    '<button class="btn btn-coral" type="submit">📺 Tandai Tayang</button></form></div>';

  html += '<h2 style="margin-top:24px">Statistik</h2><div class="card"><div class="stat-grid">' +
    '<div class="card" style="border:none;box-shadow:none"><span class="big-number">' + esc(p.views ?? 0) + '</span><div class="lbl">Views</div></div>' +
    '<div class="card" style="border:none;box-shadow:none"><span class="big-number">' + esc(p.likes ?? 0) + '</span><div class="lbl">Likes</div></div>' +
    '<div class="card" style="border:none;box-shadow:none"><span class="big-number">' + esc(p.komentar ?? p.comments ?? 0) + '</span><div class="lbl">Komentar</div></div>' +
    "</div>" +
    '<p class="muted small">Statistik diperbarui Muse secara berkala setelah video tayang.</p></div>';

  app.innerHTML = html;

  document.getElementById("f-posting").addEventListener("submit", async (e) => {
    e.preventDefault();
    const judul = document.getElementById("post-judul").value.trim();
    const deskripsi = document.getElementById("post-deskripsi").value.trim();
    const hashtag = document.getElementById("post-hashtag").value.trim();
    if (!judul) return toast("Judul posting tidak boleh kosong.", true);
    try {
      // Simpan edit (submitPosting) lalu approve — dua langkah sesuai kontrak.
      await api("submitPosting", { episode: epId, judul: judul, deskripsi: deskripsi, hashtag: hashtag });
      await api("approvePosting", { episode: epId });
      toast("Paket posting disetujui — Siap posting.");
      route();
    } catch (err) { toast(err.message, true); }
  });
  document.getElementById("f-tayang").addEventListener("submit", async (e) => {
    e.preventDefault();
    const link = document.getElementById("yt-link").value.trim();
    if (!link) return toast("Isi dulu link YouTube-nya.", true);
    try {
      await api("markPosted", { episode: epId, youtubeLink: link });
      toast("Ditandai tayang. 🎉");
      route();
    } catch (err) { toast(err.message, true); }
  });
  document.querySelectorAll("[data-appr-saran]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true; btn.textContent = "Menerapkan…";
      try {
        await api("approveSuggestion", { id: btn.dataset.apprSaran });
        toast("Saran diterapkan ke paket posting (Sheet saja).");
        route();
      } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = "✓ Setuju & Terapkan"; }
    });
  });
  document.querySelectorAll("[data-tolak-saran]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true; btn.textContent = "Menolak…";
      try {
        await api("rejectSuggestion", { id: btn.dataset.tolakSaran });
        toast("Saran ditolak.");
        route();
      } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = "Tolak"; }
    });
  });
}

/* ---------- Pengaturan ---------- */
async function renderPengaturan() {
  let html = "<h1>Pengaturan</h1>";

  html += '<h2>Ganti PIN</h2><div class="card"><form id="f-changepin">' +
    pinField("old-pin", "PIN lama") +
    pinField("new-pin", "PIN baru (4–6 angka)") +
    '<button class="btn btn-teal" type="submit">Ganti PIN</button></form></div>';

  html += '<h2>Lupa PIN</h2><div class="card"><p class="muted">Kode reset dikirim ke email pemilik (cek Gmail). Kode berlaku 15 menit.</p>' +
    '<button class="btn btn-outline" id="btn-lupa-pin">Minta Kode Reset</button></div>';

  html += '<h2>Status API</h2><div class="card" id="api-status"><p class="muted">Memeriksa…</p></div>';

  html += '<h2>Akun</h2><div class="card">' +
    '<p class="muted">Sesi berlaku 30 hari. Keluar akan menghapus token di HP ini.</p>' +
    '<button class="btn btn-danger" id="btn-logout">Keluar (Logout)</button></div>';

  html += '<div class="divider"></div><p class="muted small" style="text-align:center">UTABT PWA — frontend statis GitHub Pages.<br>Data di Google Sheet, backend Google Apps Script.<br>Hashtag: ' + HASHTAG + "</p>";
  app.innerHTML = html;

  document.getElementById("f-changepin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const oldPin = document.getElementById("old-pin").value.trim();
    const newPin = document.getElementById("new-pin").value.trim();
    if (!/^\d{4,6}$/.test(oldPin) || !/^\d{4,6}$/.test(newPin)) return toast("PIN harus 4–6 angka.", true);
    if (oldPin === newPin) return toast("PIN baru sama dengan PIN lama.", true);
    try {
      await api("changePin", { oldPin: oldPin, newPin: newPin });
      toast("PIN berhasil diganti. Sesi lain ikut keluar.");
      route();
    } catch (err) { toast(err.message, true); }
  });
  document.getElementById("btn-lupa-pin").addEventListener("click", () => {
    setToken(""); authed = false;
    showAuth("reset");
  });
  document.getElementById("btn-logout").addEventListener("click", async () => {
    try { await api("logout", {}); } catch (e) { /* tetap logout lokal */ }
    setToken(""); authed = false;
    toast("Sudah keluar.");
    showAuth("login");
  });

  // Status API
  try {
    const st = await api("getStats", {});
    document.getElementById("api-status").innerHTML =
      '<p>✅ Terhubung ke server.</p>' +
      '<div class="kv"><span>Total episode</span><b>' + esc(st.totalEpisode ?? "—") + "</b></div>" +
      '<div class="kv"><span>LOCKED</span><b>' + esc(st.locked ?? "—") + "</b></div>" +
      '<div class="kv"><span>Siap posting</span><b>' + esc(st.siapPosting ?? "—") + "</b></div>" +
      '<div class="kv"><span>Sudah tayang</span><b>' + esc(st.tayang ?? "—") + "</b></div>" +
      '<div class="kv"><span>Butuh tindakan</span><b>' + esc(st.butuhTindakan ?? "—") + "</b></div>";
  } catch (e) {
    document.getElementById("api-status").innerHTML = "<p>❌ Tidak bisa terhubung: " + esc(e.message) + "</p>";
  }
}

/* ---------- boot ---------- */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
route();
