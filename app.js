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
function driveFileId(link) {
  const m = String(link || "").match(/\/file\/d\/([A-Za-z0-9_-]+)/) ||
    String(link || "").match(/[?&]id=([A-Za-z0-9_-]+)/);
  return m ? m[1] : "";
}
function drivePreview(link) {
  const id = driveFileId(link);
  if (id) return "https://drive.google.com/file/d/" + id + "/preview?rm=minimal";
  return link || "";
}
function driveThumb(link) {
  const id = driveFileId(link);
  return id ? "https://drive.google.com/thumbnail?id=" + id + "&sz=w1200" : "";
}
/* Linkify aman: escape dulu, baru URL https dijadikan tautan. */
function linkify(s) {
  return esc(s).replace(/https:\/\/[^\s<]+/g, (url) => {
    const clean = url.replace(/[),.;]+$/, "");
    const tail = url.slice(clean.length);
    return '<a href="' + clean + '" target="_blank" rel="noopener">' + clean + "</a>" + tail;
  });
}
function parseGateLinks(stage, notes) {
  const links = { contactSheet: "", storyboard: "", pembanding: "" };
  const sources = [stage && stage.detail, stage && stage.link]
    .concat((notes || []).map((n) => n.isi)).filter(Boolean).join("\n");
  const grab = (label) => {
    const m = sources.match(new RegExp(label + "\\s*:\\s*(https:\\/\\/[^\\s|]+)", "i"));
    return m ? m[1].replace(/[),.;]+$/, "") : "";
  };
  links.contactSheet = grab("Contact sheet") || (stage && stage.link) || "";
  links.storyboard = grab("Storyboard");
  links.pembanding = grab("Pembanding(?: Ep01)?");
  return links;
}
function productionStage(detail, tahap) {
  return ((detail && (detail.production || detail.stages)) || [])
    .find((p) => String(p.tahap).toLowerCase() === tahap.toLowerCase()) || null;
}
function sortedVersions(versions) {
  return (versions || []).slice().sort((a, b) =>
    String(b.waktu || "").localeCompare(String(a.waktu || "")) ||
    String(b.versi || "").localeCompare(String(a.versi || ""), undefined, { numeric: true }));
}
function storyboardGate(detail) {
  const stage = productionStage(detail, "Storyboard");
  if (!stage) return null;
  const status = String(stage.status || "").toLowerCase();
  const links = parseGateLinks(stage, detail.notes || []);
  const isGate = ["menunggu persetujuan", "disetujui", "perlu revisi"].includes(status) ||
    !!links.contactSheet;
  return isGate ? { stage: stage, status: status, links: links } : null;
}
/* Satu sumber kebenaran UI untuk "yang nunggu lo": dihitung dari detail
   episode, bukan dari needsYou backend lama yang tidak mengenal gerbang
   storyboard dan menganggap request Muse sebagai tindakan user. */
function effectiveNeeds(detail) {
  const ep = (detail && detail.episode) || detail || {};
  const episode = ep.episode || "";
  const needs = [];
  const gate = storyboardGate(detail);
  const scripts = detail.scripts || [];
  const versions = sortedVersions(detail.versions || []);
  const suggestions = detail.suggestions || [];
  if (gate && gate.status === "menunggu persetujuan") {
    needs.push({ episode: episode, text: "Storyboard/contact sheet menunggu persetujuan", href: "#/episode/" + episode });
    return needs; // gerbang ini menahan review/render berikutnya
  }
  const script = scripts.find((v) => ["draft", "direview"].includes(String(v.status).toLowerCase()));
  if (script) needs.push({ episode: episode, text: "Naskah " + script.versi + " menunggu approve", href: "#/naskah/" + episode });
  const dipilih = versions.find((v) => String(v.status).toLowerCase() === "dipilih");
  if (dipilih) {
    needs.push({ episode: episode, text: "Lock " + dipilih.versi + " sebagai final", href: "#/review/" + episode });
  } else {
    versions.filter((v) => ["menunggu verdict", "perbandingan"].includes(String(v.status).toLowerCase()))
      .forEach((v) => needs.push({ episode: episode, text: "Verdict " + v.versi + " menunggu", href: "#/review/" + episode }));
  }
  const saran = suggestions.filter((s) => String(s.status).toLowerCase() === "menunggu").length;
  if (saran) needs.push({ episode: episode, text: saran + " saran vidIQ menunggu approve/tolak", href: "#/posting/" + episode });
  if (String(ep.postingStatus || "").toLowerCase() === "siap posting" && !ep.youtubeLink) {
    needs.push({ episode: episode, text: "Paket posting menunggu ditayangkan", href: "#/posting/" + episode });
  }
  return needs;
}
function effectiveStatus(detail) {
  const ep = (detail && detail.episode) || detail || {};
  if (String(ep.status || "").toLowerCase().includes("locked")) return "LOCKED";
  const gate = storyboardGate(detail);
  if (gate && gate.status === "menunggu persetujuan") return "Storyboard Menunggu Persetujuan";
  if (gate && gate.status === "perlu revisi") return "Storyboard Perlu Revisi";
  if (gate && gate.status === "disetujui") return "Storyboard Disetujui";
  const versions = detail.versions || [];
  if (versions.some((v) => ["menunggu verdict", "perbandingan", "dipilih"].includes(String(v.status).toLowerCase()))) return "Review Video";
  const prod = detail.production || [];
  if (prod.some((p) => ["dikerjakan", "selesai"].includes(String(p.status).toLowerCase()))) return "Produksi";
  if ((detail.scripts || []).some((v) => String(v.status).toLowerCase() === "disetujui")) return "Naskah Disetujui";
  if ((detail.scripts || []).length) return "Naskah";
  return ep.status || "Ide Dipilih";
}
function chipFor(status) {
  const s = String(status || "").toLowerCase();
  let cls = "chip-grey";
  if (s.includes("locked") || s === "tayang" || s === "siap posting" || s === "disetujui" || s === "dipilih" || s === "selesai" || s === "diterapkan") cls = "chip-green";
  else if (s.includes("menunggu") || s.includes("revisi") || s.includes("direview") || s.includes("draft") || s.includes("dikerjakan") || s === "terbuka") cls = "chip-amber";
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
    if (["token_kadaluarsa", "token_tidak_valid", "belum_login", "tidak_login"].includes(json.error)) {
      setToken("");
      authed = false;
      showAuth();
      throw new Error("Sesi habis. Silakan login lagi.");
    }
    const messages = {
      pin_salah: "PIN salah. Coba lagi.",
      pin_tidak_valid: "PIN harus 4–6 angka.",
      kode_salah: "Kode salah atau sudah kedaluwarsa.",
      topik_kosong: "Topik tidak boleh kosong.",
      posting_tidak_ditemukan: "Paket posting belum dibuat untuk episode ini.",
      episode_tidak_ditemukan: "Episode tidak ditemukan.",
      aksi_tidak_dikenal: "Fitur ini belum tersedia di backend yang sedang live."
    };
    throw new Error(messages[json.error] || json.error || "Terjadi kesalahan di server.");
  }
  setOffline(false);
  return json.data;
}

/* ---------- auth ---------- */
async function checkAuth() {
  try {
    const d = await api("authStatus", { token: getToken() }, { noAuth: true });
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
  const [eps, stats, ideasData, requestsData] = await Promise.all([
    api("getEpisodes", {}),
    api("getStats", {}).catch(() => null),
    api("listIdeas", {}).catch(() => ({ ideas: [] })),
    api("listRequests", {}).catch(() => ({ requests: [] }))
  ]);
  const episodes = eps.episodes || [];
  // Detail tiap episode dipakai untuk status/needs yang sebenarnya
  // (gerbang storyboard, versi Dipilih, saran per episode).
  const details = await Promise.all(episodes.map((ep) =>
    api("getEpisode", { episode: ep.episode }).catch(() => ({ episode: ep, scripts: [], production: [], versions: [], notes: [], suggestions: [], requests: [] }))
  ));
  const detailByEp = {};
  details.forEach((d, i) => { detailByEp[episodes[i].episode] = d; });
  let needs = [];
  details.forEach((d) => { needs = needs.concat(effectiveNeeds(d)); });
  const openIdeas = (ideasData.ideas || []).filter((i) => String(i.status).toLowerCase() === "diusulkan");
  if (openIdeas.length) {
    needs.push({ episode: "", text: openIdeas.length + " kandidat ide menunggu dipilih", href: "#/ide" });
  }
  const openRequests = (requestsData.requests || []).filter((r) => String(r.status).toLowerCase() !== "selesai");

  let html = "";
  html += '<section><h2>Yang nunggu lo ' +
    (needs.length ? '<span class="badge-count">' + needs.length + "</span>" : "") + "</h2>";
  if (!needs.length) {
    html += '<div class="empty">✅ Semua beres — tidak ada yang menunggu keputusan lo.</div>';
  } else {
    needs.forEach((n) => {
      const ep = episodes.find((e) => e.episode === n.episode);
      html += '<a class="needs-item" href="' + esc(n.href || ("#/episode/" + n.episode)) + '">' +
        '<span class="dot"></span><div class="txt">' + esc(n.text) +
        (ep ? '<div class="sub">' + esc(ep.episode) + " — " + esc(ep.judul) + "</div>" : "") +
        "</div><span>›</span></a>";
    });
  }
  if (openRequests.length) {
    html += '<h3 style="margin-top:16px">Muse lagi kerja</h3>';
    openRequests.forEach((r) => {
      html += '<div class="needs-item" style="background:var(--teal-soft);border-color:#99d5cf;cursor:default">' +
        '<span class="dot" style="background:var(--teal)"></span><div class="txt">' +
        esc(r.jenisRequest || "Request") + '<div class="sub">' + esc(r.episodeTopik || "") + " · " + esc(r.status || "") + "</div></div></div>";
    });
  }
  html += "</section>";

  if (stats) {
    html += '<section><div class="stat-grid">' +
      '<div class="card"><span class="big-number">' + esc(stats.locked || 0) + '</span><div class="lbl">Video LOCKED</div></div>' +
      '<div class="card"><span class="big-number">' + esc(stats.siapPosting || 0) + '</span><div class="lbl">Siap posting</div></div>' +
      '<div class="card"><span class="big-number">' + esc(stats.tayang || 0) + '</span><div class="lbl">Sudah tayang</div></div>' +
      '<div class="card"><span class="big-number">' + needs.length + '</span><div class="lbl">Butuh tindakan</div></div>' +
      "</div></section>";
  }

  html += '<section><h2>Video UTABT</h2>';
  if (!episodes.length) html += '<div class="empty">Belum ada episode. Minta ide baru di bawah.</div>';
  episodes.forEach((ep) => {
    const detail = detailByEp[ep.episode] || { episode: ep };
    const epNeeds = effectiveNeeds(detail);
    html += '<a class="card clickable ep-card" href="#/episode/' + esc(ep.episode) + '">' +
      '<div class="ep-row"><div class="ep-num">' + esc(ep.episode) + '</div>' +
      '<div class="ep-body"><div class="ep-title">' + esc(ep.judul) + "</div>" +
      '<div class="ep-meta">' + esc(fmtDurasi(ep.durasi)) +
      (ep.tayang ? " · Sudah tayang" : (ep.postingStatus ? " · " + esc(ep.postingStatus) : "")) + "</div></div>" +
      '<div style="text-align:right">' + chipFor(effectiveStatus(detail)) +
      (epNeeds.length ? '<div style="margin-top:6px"><span class="badge-count">' + epNeeds.length + "</span></div>" : "") +
      '</div><span class="ep-arrow">›</span></div></a>';
  });
  html += "</section>";
  html += '<a class="btn btn-coral" href="#/ide">💡 Minta Ide Baru</a>';
  html += '<p class="muted small" style="text-align:center;margin-top:16px">Hashtag resmi: ' + HASHTAG + "</p>";
  app.innerHTML = html;
}

/* ---------- Detail episode ---------- */
function stageStatus(detail, stage) {
  const ep = (detail && detail.episode) || detail || {};
  const locked = String(ep.status || "").toLowerCase().includes("locked");
  const posting = String(ep.postingStatus || "").toLowerCase();
  const scripts = detail.scripts || [];
  const versions = sortedVersions(detail.versions || []);
  const gate = storyboardGate(detail);
  const vo = productionStage(detail, "VO");
  const render = productionStage(detail, "Render");
  switch (stage) {
    case "Ide":
      return { cls: "done", text: "Ide dipilih: " + (ep.judul || "—") };
    case "Naskah": {
      const approved = scripts.find((v) => String(v.status).toLowerCase() === "disetujui");
      if (approved) return { cls: "done", text: "Naskah " + approved.versi + " disetujui" };
      if (locked) return { cls: "done", text: "Naskah final (episode lama)" };
      const latest = scripts[0];
      if (latest) {
        const lst = String(latest.status).toLowerCase();
        if (lst === "dikerjakan") return { cls: "now", text: "Naskah " + latest.versi + " sedang ditulis Muse…" };
        if (lst === "perlu revisi") return { cls: "now", text: "Naskah " + latest.versi + " direvisi Muse…" };
        return { cls: "now", text: "Naskah " + latest.versi + " menunggu keputusan (" + latest.status + ")" };
      }
      return { cls: "todo", text: "Naskah belum ditulis" };
    }
    case "Storyboard": {
      if (gate) {
        if (gate.status === "menunggu persetujuan") return { cls: "now", text: "Contact sheet menunggu persetujuan lo" };
        if (gate.status === "perlu revisi") return { cls: "now", text: "Storyboard direvisi Muse…" };
        if (gate.status === "disetujui") return { cls: "done", text: "Storyboard disetujui" };
      }
      const sb = productionStage(detail, "Storyboard");
      if (sb && String(sb.status).toLowerCase() === "selesai") return { cls: "done", text: "Storyboard selesai" };
      if (sb && String(sb.status).toLowerCase() === "dikerjakan") return { cls: "now", text: "Storyboard/contact sheet sedang dibuat Muse…" };
      if (locked) return { cls: "done", text: "Storyboard final (episode lama)" };
      return { cls: "todo", text: "Belum ada storyboard/contact sheet" };
    }
    case "Produksi": {
      const stages = [vo, render].filter(Boolean);
      const done = stages.filter((x) => String(x.status).toLowerCase() === "selesai").length;
      if (gate && gate.status === "menunggu persetujuan") return { cls: "todo", text: "Menunggu persetujuan storyboard" };
      if (done === 2) return { cls: "done", text: "VO + Render selesai" };
      const cur = stages.find((x) => ["dikerjakan", "gagal"].includes(String(x.status).toLowerCase()));
      if (cur) return { cls: "now", text: cur.tahap + ": " + cur.status };
      if (locked) return { cls: "done", text: "Produksi final (episode lama)" };
      return { cls: "todo", text: done + "/2 tahap VO/Render selesai" };
    }
    case "Review & Lock": {
      if (locked) return { cls: "done", text: "LOCKED — versi final" };
      if (gate && gate.status === "menunggu persetujuan") return { cls: "todo", text: "Menunggu storyboard, belum review video" };
      const dipilih = versions.find((v) => String(v.status).toLowerCase() === "dipilih");
      if (dipilih) return { cls: "now", text: dipilih.versi + " dipilih — tinggal Lock" };
      const pending = versions.filter((v) => ["menunggu verdict", "perbandingan"].includes(String(v.status).toLowerCase()));
      if (pending.length) return { cls: "now", text: pending.map((v) => v.versi).join(", ") + " menunggu verdict" };
      return { cls: "todo", text: "Belum ada video untuk direview" };
    }
    case "Paket Posting":
      if (posting === "siap posting") return { cls: "done", text: "Siap posting" };
      if (posting === "tayang") return { cls: "done", text: "Sudah tayang" };
      if (!locked) return { cls: "todo", text: "Setelah video LOCKED" };
      return { cls: "now", text: posting ? ("Status: " + ep.postingStatus) : "Paket posting belum disusun" };
    case "Tayang":
      if (posting === "tayang" || ep.tayang) return { cls: "done", text: "Tayang di YouTube" };
      return { cls: "todo", text: "Belum tayang — posting manual via YouTube Studio" };
  }
  return { cls: "todo", text: "" };
}

function storyboardGateHtml(detail) {
  const gate = storyboardGate(detail);
  if (!gate) return "";
  const links = gate.links;
  let html = '<h2 style="margin-top:24px">Storyboard / Contact Sheet</h2><div class="card gate-card">';
  html += '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px">' +
    "<b>Gerbang storyboard</b> " + chipFor(gate.stage.status) +
    (gate.stage.waktu ? '<span class="muted small">' + esc(gate.stage.waktu) + "</span>" : "") + "</div>";
  if (links.contactSheet) {
    html += '<a class="contact-sheet" href="' + esc(links.contactSheet) + '" target="_blank" rel="noopener">' +
      '<img src="' + esc(driveThumb(links.contactSheet)) + '" alt="Contact sheet storyboard" loading="lazy">' +
      '<span>Ketuk gambar untuk membuka ukuran penuh ↗</span></a>';
  } else {
    html += '<div class="empty">Link contact sheet belum tercatat.</div>';
  }
  html += '<div class="btn-row" style="margin-top:12px">';
  if (links.contactSheet) html += '<a class="btn btn-outline" href="' + esc(links.contactSheet) + '" target="_blank" rel="noopener">Contact Sheet ↗</a>';
  if (links.storyboard) html += '<a class="btn btn-outline" href="' + esc(links.storyboard) + '" target="_blank" rel="noopener">Storyboard ↗</a>';
  if (links.pembanding) html += '<a class="btn btn-outline" href="' + esc(links.pembanding) + '" target="_blank" rel="noopener">Pembanding Ep01 ↗</a>';
  html += "</div>";
  if (gate.status === "menunggu persetujuan") {
    html += '<p class="muted" style="margin-top:12px">Nilai contact sheet ini dulu. Approve berarti Muse boleh lanjut VO/render final; revisi berarti Muse memperbaiki storyboard/ilustrasi dan kembali ke gerbang ini.</p>' +
      '<div class="field"><label for="gate-note">Catatan storyboard</label>' +
      '<textarea id="gate-note" placeholder="Opsional untuk approve; wajib untuk revisi — tulis per shot/aktor yang perlu diubah…"></textarea></div>' +
      '<div class="btn-row"><button class="btn btn-teal" id="btn-approve-storyboard">✓ Approve Storyboard</button>' +
      '<button class="btn btn-coral" id="btn-revise-storyboard">Minta Revisi</button></div>';
  } else if (gate.status === "disetujui") {
    html += '<p class="muted" style="margin-top:12px">✅ Storyboard disetujui. Muse lanjut VO/render final; video masuk Review setelah selesai.</p>';
  } else if (gate.status === "perlu revisi") {
    html += '<p class="muted" style="margin-top:12px">Revisi storyboard sudah diminta. Muse memperbaiki contact sheet dan mengembalikannya ke gerbang ini.</p>';
  }
  html += "</div>";
  return html;
}

async function renderEpisode(epId) {
  loading("Memuat detail " + epId + "…");
  const d = await api("getEpisode", { episode: epId });
  const ep = d.episode || d || {};
  const notes = d.notes || [];
  const stages = ["Ide", "Naskah", "Storyboard", "Produksi", "Review & Lock", "Paket Posting", "Tayang"];
  let html = '<p><a href="#/">← Beranda</a></p>';
  html += "<h1>" + esc(epId) + " — " + esc(ep.judul || "") + "</h1>";
  html += '<p>' + chipFor(effectiveStatus(d)) + " " + (ep.postingStatus ? chipFor(ep.postingStatus) : "") + "</p>";
  html += '<div class="card"><div class="kv"><span>Durasi</span><b>' + esc(fmtDurasi(ep.durasi)) + "</b></div>" +
    (ep.tanggal ? '<div class="kv"><span>Tanggal</span><b>' + esc(ep.tanggal) + "</b></div>" : "") +
    (ep.driveLink ? '<div class="kv"><span>File video</span><b><a href="' + esc(ep.driveLink) + '" target="_blank" rel="noopener">Buka di Drive ↗</a></b></div>' : "") +
    (ep.naskahLink ? '<div class="kv"><span>Naskah</span><b><a href="' + esc(ep.naskahLink) + '" target="_blank" rel="noopener">Buka ↗</a></b></div>' : "") +
    (ep.youtubeLink ? '<div class="kv"><span>YouTube</span><b><a href="' + esc(ep.youtubeLink) + '" target="_blank" rel="noopener">Tonton ↗</a></b></div>' : "") +
    "</div>";

  const needs = effectiveNeeds(d);
  if (needs.length) {
    html += "<h2>Yang nunggu lo</h2>";
    needs.forEach((n) => {
      html += '<a class="needs-item" href="' + esc(n.href) + '"><span class="dot"></span><div class="txt">' + esc(n.text) + "</div><span>›</span></a>";
    });
  }

  html += "<h2>Alur</h2><ol class=\"timeline\">";
  stages.forEach((st, i) => {
    const s = stageStatus(d, st);
    html += '<li class="tl-' + s.cls + '"><div class="tl-dot">' + (s.cls === "done" ? "✓" : (i + 1)) + '</div>' +
      '<div class="tl-body"><div class="tl-title">' + st + '</div><div class="tl-status">' + esc(s.text) + "</div></div></li>";
  });
  html += "</ol>";

  html += storyboardGateHtml(d);

  html += '<div class="btn-row" style="margin-top:16px">' +
    '<a class="btn btn-teal" href="#/naskah/' + esc(epId) + '">Naskah</a>' +
    '<a class="btn btn-teal" href="#/review/' + esc(epId) + '">Review Video</a>' +
    '<a class="btn btn-teal" href="#/posting/' + esc(epId) + '">Posting</a></div>';

  const prod = (d.production || []).filter((p) =>
    String(p.status).toLowerCase() !== "belum" || p.detail || p.link);
  if (prod.length) {
    html += '<h2 style="margin-top:24px">Produksi</h2><div class="card">';
    prod.forEach((p) => {
      html += '<div class="kv"><span>' + esc(p.tahap) + "</span><b>" + chipFor(p.status) + "</b></div>";
      if (p.detail) html += '<p class="muted small">' + linkify(p.detail) + "</p>";
      if (p.link) html += '<p><a class="btn btn-sm btn-outline" href="' + esc(p.link) + '" target="_blank" rel="noopener">Buka link ' + esc(p.tahap) + ' ↗</a></p>';
      if (p.waktu) html += '<p class="muted small">' + esc(p.waktu) + "</p>";
    });
    html += "</div>";
    const failed = prod.find((p) => String(p.status).toLowerCase() === "gagal");
    if (failed) html += '<button class="btn btn-outline" id="btn-retry-prod">Minta Muse Coba Lagi (' + esc(failed.tahap) + ")</button>";
  }

  const openRequests = (d.requests || []).filter((r) => String(r.status).toLowerCase() !== "selesai");
  if (openRequests.length) {
    html += '<h2 style="margin-top:24px">Request ke Muse</h2><div class="card">';
    openRequests.forEach((r) => {
      html += '<div class="kv"><span>' + esc(r.jenisRequest) + "</span><b>" + chipFor(r.status) + "</b></div>";
      if (r.detail) html += '<p class="muted small">' + linkify(r.detail) + "</p>";
    });
    html += "</div>";
  }

  html += '<h2 style="margin-top:24px">Catatan</h2><div class="card" id="notes-box">';
  if (!notes.length) html += '<p class="muted">Belum ada catatan untuk episode ini.</p>';
  notes.forEach((n) => { html += noteHtml(n); });
  html += "</div>";
  html += '<form id="f-note"><div class="field"><label for="note-isi">Tulis catatan</label>' +
    '<textarea id="note-isi" placeholder="Catatan untuk Muse / pengingat…"></textarea></div>' +
    '<button class="btn btn-teal" type="submit">Kirim Catatan</button></form>';

  app.innerHTML = html;

  const gate = storyboardGate(d);
  const approveGate = document.getElementById("btn-approve-storyboard");
  const reviseGate = document.getElementById("btn-revise-storyboard");
  async function decideStoryboard(status, prefix) {
    const note = document.getElementById("gate-note").value.trim();
    if (status === "Perlu Revisi" && !note) return toast("Tulis dulu catatan revisi storyboard-nya.", true);
    approveGate.disabled = true; reviseGate.disabled = true;
    try {
      // Endpoint live yang ada: updateProduction mengubah state gerbang,
      // addNote user adalah sinyal yang membangunkan hook Muse.
      await api("updateProduction", { episode: epId, tahap: "Storyboard", status: status });
      await api("addNote", {
        episode: epId, penulis: "user", terkait: "video",
        isi: prefix + " storyboard/contact sheet " + epId + (note ? ": " + note : ".")
      });
      toast(status === "Disetujui" ? "Storyboard disetujui. Muse lanjut render final." : "Revisi storyboard diminta.");
      route();
    } catch (e) {
      toast(e.message, true);
      approveGate.disabled = false; reviseGate.disabled = false;
    }
  }
  if (approveGate && gate) approveGate.addEventListener("click", () => decideStoryboard("Disetujui", "Approve"));
  if (reviseGate && gate) reviseGate.addEventListener("click", () => decideStoryboard("Perlu Revisi", "Revisi"));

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
    (n.terkait ? '<span class="chip chip-grey">' + esc(n.terkait) + "</span>" : "") +
    (n.status ? chipFor(n.status) : "") + "</div>" +
    '<div class="note-body">' + linkify(n.isi) + "</div></div>";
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
      await api("requestIdea", { topic: topic || "Topik bebas — Muse usulkan" });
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
    if (["draft", "direview"].includes(st)) {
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
  const versions = sortedVersions(d.versions || d.comparisonVersions || []);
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
      const canLock = !!(main.driveLink || main.linkDrive);
      html += '<div class="btn-row"><button class="btn btn-teal" id="btn-lock"' + (canLock ? "" : " disabled") + '>🔒 Lock sebagai Final</button>' +
        '<button class="btn btn-outline" id="btn-rev-video">Minta Revisi</button></div>';
      if (!canLock) html += '<p class="hint">Lock belum bisa: link Drive versi ini kosong.</p>';
      if (st === "menunggu verdict" || st === "perbandingan") {
        html += '<div class="btn-row" style="margin-top:10px">' +
          '<button class="btn btn-outline" data-verdict="Dipilih" data-id="' + esc(main.id) + '">Dipilih</button>' +
          '<button class="btn btn-danger" data-verdict="Ditolak" data-id="' + esc(main.id) + '">Ditolak</button></div>';
      }
      html += '<div class="field" id="rev-video-wrap" hidden style="margin-top:12px">' +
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
  const [d, detail] = await Promise.all([
    api("getPosting", { episode: epId }).catch((e) => {
      if (/belum dibuat|posting_tidak_ditemukan/.test(e.message)) return { posting: null, suggestions: [] };
      throw e;
    }),
    api("getEpisode", { episode: epId }).catch(() => ({ episode: {} }))
  ]);
  const p = d.posting || {};
  const hasPosting = !!d.posting;
  const locked = String((detail.episode || {}).status || "").toLowerCase().includes("locked");
  const suggestions = d.suggestions || [];
  let html = '<p><a href="#/episode/' + esc(epId) + '">← ' + esc(epId) + "</a></p>";
  html += "<h1>Paket Posting " + esc(epId) + "</h1>";
  html += "<p>" + chipFor(hasPosting ? (p.statusPosting || p.status) : "Belum dibuat") + "</p>";
  if (!locked) html += '<div class="empty" style="margin-bottom:12px">Paket posting bisa disiapkan sebagai draft, tapi approve dan tandai tayang menunggu video LOCKED.</div>';

  html += '<form id="f-posting"><div class="card">' +
    '<div class="field"><label for="post-judul">Judul posting</label>' +
    '<input type="text" id="post-judul" value="' + esc(p.judulPosting || p.judul || "") + '"></div>' +
    '<div class="field"><label for="post-deskripsi">Deskripsi</label>' +
    '<textarea id="post-deskripsi">' + esc(p.deskripsi || "") + "</textarea></div>" +
    '<div class="field"><label for="post-hashtag">Hashtag</label>' +
    '<input type="text" id="post-hashtag" value="' + esc(p.hashtag || HASHTAG) + '">' +
    '<p class="hint">Hashtag resmi: ' + HASHTAG + " — jangan pakai #UTABT.</p></div>" +
    "</div>" +
    '<div class="btn-row"><button class="btn btn-outline" type="submit" name="mode" value="draft">Simpan Draft</button>' +
    '<button class="btn btn-teal" type="submit" name="mode" value="approve"' + (locked ? "" : " disabled") + '>✓ Approve Paket Posting</button></div></form>';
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
    '<button class="btn btn-coral" type="submit"' + (locked ? "" : " disabled") + '>📺 Tandai Tayang</button></form></div>';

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
      const mode = (e.submitter && e.submitter.value) || "draft";
      await api("submitPosting", { episode: epId, judul: judul, deskripsi: deskripsi, hashtag: hashtag });
      if (mode === "approve") {
        await api("approvePosting", { episode: epId });
        toast("Paket posting disetujui — Siap posting.");
      } else {
        toast("Draft paket posting disimpan.");
      }
      route();
    } catch (err) { toast(err.message, true); }
  });
  document.getElementById("f-tayang").addEventListener("submit", async (e) => {
    e.preventDefault();
    const link = document.getElementById("yt-link").value.trim();
    if (!/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(link)) return toast("Link harus URL YouTube yang valid.", true);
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
    // Jangan hapus sesi sebelum reset benar-benar berhasil.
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
