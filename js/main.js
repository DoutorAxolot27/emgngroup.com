// EMGN — tema, idioma, download do Peppa Client e pixels de fundo.

const root = document.documentElement;

function load() {
  try {
    return JSON.parse(localStorage.getItem("emgn") || "{}");
  } catch {
    return {};
  }
}
function save(patch) {
  const data = { ...load(), ...patch };
  try {
    localStorage.setItem("emgn", JSON.stringify(data));
  } catch {
    /* modo privado: só não grava */
  }
}

/* ---------- tema ---------- */
const themeBtn = document.getElementById("theme-btn");
function paintThemeBtn() {
  if (!themeBtn) return;
  const dark = root.dataset.theme === "dark";
  themeBtn.textContent = dark ? "☀" : "☾";
  themeBtn.title = dark ? "Tema claro / Light theme" : "Tema escuro / Dark theme";
  themeBtn.setAttribute("aria-label", themeBtn.title);
}
themeBtn?.addEventListener("click", () => {
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  save({ theme: next });
  paintThemeBtn();
});
// Se a pessoa nunca escolheu, acompanha o aparelho em tempo real.
matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", (e) => {
  if (load().theme) return;
  root.dataset.theme = e.matches ? "light" : "dark";
  paintThemeBtn();
});
paintThemeBtn();

/* ---------- idioma ---------- */
const langBtn = document.getElementById("lang-btn");
function paintLangBtn() {
  if (!langBtn) return;
  const pt = root.dataset.lang === "pt";
  langBtn.textContent = pt ? "EN" : "PT";
  langBtn.setAttribute("aria-label", pt ? "Switch to English" : "Mudar para português");
}
langBtn?.addEventListener("click", () => {
  const next = root.dataset.lang === "pt" ? "en" : "pt";
  root.dataset.lang = next;
  root.lang = next === "en" ? "en" : "pt-BR";
  save({ lang: next });
  paintLangBtn();
});
paintLangBtn();

/* ---------- ano no rodapé ---------- */
document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));

/* ---------- download do Peppa Client (versão mais nova) ---------- */
const dlBtn = document.getElementById("peppa-download");
if (dlBtn) {
  const RELEASES = "https://github.com/DoutorAxolot27/PeppaClient/releases/latest";
  const info = document.getElementById("peppa-version");
  fetch("https://api.github.com/repos/DoutorAxolot27/PeppaClient/releases/latest", {
    headers: { Accept: "application/vnd.github+json" },
  })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((rel) => {
      const asset = (rel.assets || []).find((a) => a.name.toLowerCase().endsWith("-windows.zip"));
      if (!asset) return; // fica o link da página de releases
      dlBtn.href = asset.browser_download_url;
      if (info) {
        const mb = (asset.size / 1048576).toFixed(1);
        info.innerHTML =
          `<span data-l="pt">Versão ${rel.tag_name} · ${mb} MB · Windows</span>` +
          `<span data-l="en">Version ${rel.tag_name} · ${mb} MB · Windows</span>`;
      }
    })
    .catch(() => {
      /* API fora do ar ou limite atingido: o botão já aponta para os releases */
    })
    .finally(() => dlBtn.removeAttribute("aria-disabled"));
  dlBtn.href = RELEASES;
}

/* ---------- pixels coloridos subindo (só na área APSO) ---------- */
const canvas = document.getElementById("pixels");
if (canvas && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const ctx = canvas.getContext("2d");
  const colors = ["#ff1654", "#7f47ff", "#3a46ff", "#9466ff"];
  let w, h, dots;
  const make = (anyY) => ({
    x: Math.random() * w,
    y: anyY ? Math.random() * h : h + 10,
    s: 3 + Math.floor(Math.random() * 4),
    v: 0.15 + Math.random() * 0.35,
    c: colors[Math.floor(Math.random() * colors.length)],
    a: 0.15 + Math.random() * 0.25,
  });
  function resize() {
    w = canvas.width = innerWidth;
    h = canvas.height = innerHeight;
    dots = Array.from({ length: Math.round((w * h) / 28000) }, () => make(true));
  }
  function tick() {
    ctx.clearRect(0, 0, w, h);
    for (const d of dots) {
      d.y -= d.v;
      if (d.y < -10) Object.assign(d, make(false));
      ctx.globalAlpha = d.a;
      ctx.fillStyle = d.c;
      ctx.fillRect(Math.round(d.x), Math.round(d.y), d.s, d.s);
    }
    requestAnimationFrame(tick);
  }
  addEventListener("resize", resize);
  resize();
  tick();
}
