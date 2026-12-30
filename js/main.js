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
/** Troca o idioma do site. at = quando foi escolhido (para saber se vale o do navegador ou o da Conta EMGN).
 *  fromAccount = veio da Conta EMGN (não avisa de volta, para não ficar indo e voltando). */
window.setSiteLang = (lang, at = Date.now(), fromAccount = false) => {
  if (lang !== "pt" && lang !== "en") return;
  root.dataset.lang = lang;
  root.lang = lang === "en" ? "en" : "pt-BR";
  save({ lang, langAt: at });
  paintLangBtn();
  if (!fromAccount) dispatchEvent(new CustomEvent("emgn-lang", { detail: { lang, at } }));
};
langBtn?.addEventListener("click", () => window.setSiteLang(root.dataset.lang === "pt" ? "en" : "pt"));
paintLangBtn();

/* ---------- topo: nome e foto de quem entrou na Conta APSO ---------- */
// A página da conta (js/account.js) guarda { name, avatar } em "apso-me". Sem login, mostra "Conta APSO".
const accLink = document.querySelector(".hd-account");
// nas páginas da APSO o topo mostra só o Perfil APSO (não a Conta EMGN)
const isApso = document.body.classList.contains("apso");
// raiz do site, lida antes de trocar o link (o link da conta é ".../account/")
const siteRoot = accLink ? new URL("../", accLink.href).href : "";
if (accLink && isApso) {
  accLink.href = new URL("../apso/profile/", accLink.href).href;
  accLink.innerHTML = accLink.innerHTML.replace("Conta EMGN", "Perfil APSO").replace("EMGN Account", "APSO Profile");
}
const accDefault = accLink?.innerHTML;
/** nome que aparece: nas páginas da APSO, o nome de exibição do perfil */
const headName = (who) => {
  if (!isApso || !who?.name) return who?.name;
  if (!who.apsoName) {
    // guardado antes desta versão: pega do perfil salvo
    try {
      const p = JSON.parse(localStorage.getItem("apso-profile") || "null");
      if (p) Object.assign(who, { apsoName: (p.display_name || "").trim() || p.username, handle: p.username });
    } catch {}
  }
  return who.apsoName || who.handle || who.name;
};
/** S11: a foto guardada no navegador só vale se for do armazenamento da conta ou da cabeça da skin */
const safePic = (u) =>
  typeof u === "string" &&
  /^https:\/\/(nqcxmgevgdkaeoafnboz\.supabase\.co\/storage\/v1\/object\/public\/avatars\/|mc-heads\.net\/avatar\/)/.test(u)
    ? u
    : "";
window.paintHeaderAccount = () => {
  if (!accLink) return;
  let who = null;
  try {
    if (localStorage.getItem("apso-conta")) who = JSON.parse(localStorage.getItem("apso-me") || "null");
  } catch {}
  if (!headName(who)) {
    accLink.innerHTML = accDefault;
    accLink.classList.remove("signed-in");
    return;
  }
  accLink.classList.add("signed-in");
  accLink.textContent = "";
  if (safePic(who.avatar)) {
    const img = document.createElement("img");
    img.src = safePic(who.avatar);
    img.alt = "";
    accLink.append(img);
  } else {
    const letter = document.createElement("span");
    letter.className = "hd-letter";
    letter.textContent = headName(who).slice(0, 1).toUpperCase();
    accLink.append(letter);
  }
  const name = document.createElement("span");
  name.className = "hd-name";
  name.textContent = headName(who);
  accLink.append(name);
};
window.paintHeaderAccount();

/* confirmação antes de sair da conta (por precaução). Devolve uma Promise: true = sair. */
window.confirmSignOut = () =>
  new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "confirm-box";
    dlg.innerHTML = `
      <form method="dialog">
        <h2><span data-l="pt">Sair da conta?</span><span data-l="en">Sign out?</span></h2>
        <p class="muted">
          <span data-l="pt">Você vai precisar do e-mail e da senha para entrar de novo neste navegador.</span>
          <span data-l="en">You'll need your email and password to sign in again on this browser.</span>
        </p>
        <div class="confirm-actions">
          <button class="btn" value="no" type="submit" autofocus><span data-l="pt">Cancelar</span><span data-l="en">Cancel</span></button>
          <button class="btn primary" value="yes" type="submit"><span data-l="pt">Sair</span><span data-l="en">Sign out</span></button>
        </div>
      </form>`;
    document.body.append(dlg);
    dlg.addEventListener("click", (e) => e.target === dlg && dlg.close("no")); // clicar fora cancela
    dlg.addEventListener("close", () => {
      resolve(dlg.returnValue === "yes");
      dlg.remove();
    });
    dlg.showModal();
  });

/* cartão da conta (igual ao da Microsoft): clicar no nome abre, clicar fora ou Esc fecha */
if (accLink) {
  // endereço da raiz do site a partir do link da conta (".../account/")
  const root = siteRoot;
  const card = document.createElement("div");
  card.className = "acc-card";
  card.hidden = true;
  accLink.after(card);

  const close = () => {
    card.hidden = true;
    accLink.setAttribute("aria-expanded", "false");
  };
  accLink.addEventListener("click", (e) => {
    if (!accLink.classList.contains("signed-in")) return; // sem login: vai para a página de entrar
    e.preventDefault();
    if (!card.hidden) return close();
    let who = {};
    try {
      who = JSON.parse(localStorage.getItem("apso-me") || "{}");
    } catch {}
    const pic = safePic(who.avatar)
      ? Object.assign(document.createElement("img"), { src: safePic(who.avatar), alt: "" })
      : Object.assign(document.createElement("span"), { className: "hd-letter", textContent: (headName(who) || "?").slice(0, 1).toUpperCase() });
    const brand = isApso
      ? `<img src="${root}assets/apso/peppa.png" alt="" width="20" height="20" style="image-rendering: pixelated" />APSO`
      : `<img src="${root}assets/emgn/emgn-logo-cinza.png" alt="" width="20" height="20" />EMGN`;
    const links = isApso
      ? `<a href="${root}apso/profile/"><span data-l="pt">Ver perfil</span><span data-l="en">View profile</span></a>`
      : `<a href="${root}account/"><span data-l="pt">Ver conta</span><span data-l="en">View account</span></a>
          <a href="${root}apso/profile/"><span data-l="pt">Perfil APSO</span><span data-l="en">APSO Profile</span></a>`;
    card.innerHTML = `
      <div class="acc-top">
        <span class="acc-brand">${brand}</span>
        <a href="${root}account/?logout=1"><span data-l="pt">Sair</span><span data-l="en">Sign out</span></a>
      </div>
      <div class="acc-body">
        <span class="acc-pic"></span>
        <div class="acc-info">
          <strong class="acc-name"></strong>
          <span class="acc-mail"></span>
          ${links}
        </div>
      </div>`;
    card.querySelector(".acc-pic").append(pic);
    // "Sair" pede confirmação antes
    card.querySelector(".acc-top a").addEventListener("click", async (ev) => {
      ev.preventDefault();
      const href = ev.currentTarget.href;
      close();
      if (await window.confirmSignOut()) location.href = href;
    });
    card.querySelector(".acc-name").textContent = headName(who) || "";
    card.querySelector(".acc-mail").textContent = isApso ? (who.handle ? "@" + who.handle : "") : who.email || "";
    card.hidden = false;
    accLink.setAttribute("aria-expanded", "true");
  });
  document.addEventListener("click", (e) => {
    if (!card.hidden && !card.contains(e.target) && !accLink.contains(e.target)) close();
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && close());
}

// entrou ou saiu em outra aba
addEventListener("storage", (e) => (e.key === "apso-me" || e.key === "apso-conta") && window.paintHeaderAccount());

/* ---------- ano no rodapé ---------- */
document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));

/* ---------- download do Peppa Client (versão mais nova) ---------- */
const dlBtn = document.getElementById("peppa-download");
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const PEPPA_REL = "https://github.com/DoutorAxolot27/PeppaClient/releases/";
const PEPPA_DL = PEPPA_REL + "download/";

if (dlBtn) {
  // Uma chamada só à API (o limite sem login é 60 por hora): pega as últimas versões,
  // usa a mais nova para o botão e mostra a lista em "Novidades".
  const info = document.getElementById("peppa-version");
  const list = document.getElementById("peppa-releases");
  fetch("https://api.github.com/repos/DoutorAxolot27/PeppaClient/releases?per_page=6", {
    headers: { Accept: "application/vnd.github+json" },
  })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((all) => {
      const releases = all.filter((r) => !r.draft && !r.prerelease);
      const rel = releases[0];
      if (!rel) return;
      // S12: só aceita arquivo do repositório oficial, por https (nada de link trocado na resposta)
      const asset = (rel.assets || []).find(
        (a) => String(a.name).toLowerCase().endsWith("-windows.zip") && String(a.browser_download_url).startsWith(PEPPA_DL)
      );
      if (asset) {
        dlBtn.href = asset.browser_download_url;
        if (info) {
          const mb = (Number(asset.size) / 1048576 || 0).toFixed(1);
          info.innerHTML =
            `<span data-l="pt">Versão ${esc(rel.tag_name)} · ${mb} MB · Windows</span>` +
            `<span data-l="en">Version ${esc(rel.tag_name)} · ${mb} MB · Windows</span>`;
        }
      }
      if (list) {
        const day = (iso, lang) =>
          new Date(iso).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" });
        list.innerHTML = releases
          .slice(0, 5)
          .map(
            (r, i) => `
            <li>
              <span class="rel-tag">${esc(r.tag_name)}</span>
              ${i === 0 ? '<span class="tag live rel-new"><span data-l="pt">Mais nova</span><span data-l="en">Latest</span></span>' : ""}
              <span class="rel-date">
                <span data-l="pt">${day(r.published_at, "pt-BR")}</span><span data-l="en">${day(r.published_at, "en-US")}</span>
              </span>
              <a href="${esc(String(r.html_url).startsWith(PEPPA_REL) ? r.html_url : PEPPA_REL)}" rel="noopener">
                <span data-l="pt">O que mudou →</span><span data-l="en">What changed →</span>
              </a>
            </li>`
          )
          .join("");
      }
    })
    .catch(() => {
      /* API fora do ar ou limite atingido: o botão e a lista ficam com o link dos releases */
    });
}

/* ---------- download do Newz Creator: o botão liga sozinho quando sai uma versão no GitHub ---------- */
document.querySelectorAll("[data-download]").forEach((btn) => {
  const repo = btn.dataset.download;
  const base = `https://github.com/DoutorAxolot27/${repo}/releases/download/`;
  fetch(`https://api.github.com/repos/DoutorAxolot27/${repo}/releases?per_page=5`, {
    headers: { Accept: "application/vnd.github+json" },
  })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((all) => {
      // só aceita arquivo do repositório oficial, por https
      const isFile = (a) =>
        /(\.exe|\.msi|-windows\.zip)$/i.test(String(a.name)) && String(a.browser_download_url).startsWith(base);
      const rel = all.find((r) => !r.draft && (r.assets || []).some(isFile));
      if (!rel) return;
      const asset = rel.assets.find(isFile);
      btn.href = asset.browser_download_url;
      btn.classList.remove("is-off");
      btn.removeAttribute("aria-disabled");
      btn.removeAttribute("role");
      btn.innerHTML = '<span data-l="pt">⬇ Baixar para Windows</span><span data-l="en">⬇ Download for Windows</span>';
      const info = document.querySelector(`[data-download-info="${repo}"]`);
      const mb = (Number(asset.size) / 1048576 || 0).toFixed(1);
      if (info)
        info.innerHTML =
          `<span data-l="pt">Versão ${esc(rel.tag_name)} · ${mb} MB · Windows</span>` +
          `<span data-l="en">Version ${esc(rel.tag_name)} · ${mb} MB · Windows</span>`;
    })
    .catch(() => {
      /* sem resposta do GitHub: o botão continua como "em breve" */
    });
});

/* ---------- galeria de prints com zoom ---------- */
const gallery = document.querySelector("[data-gallery]");
const lb = document.getElementById("lightbox");
if (gallery && lb && lb.showModal) {
  // só os prints do idioma em uso (os do outro idioma ficam escondidos)
  const all = [...gallery.querySelectorAll("a")];
  let shots = all;
  const img = lb.querySelector("img");
  const cap = lb.querySelector(".lb-caption");
  let i = 0;
  const open = (n) => {
    i = (n + shots.length) % shots.length;
    img.src = shots[i].href;
    img.alt = shots[i].querySelector("img").alt;
    cap.innerHTML = shots[i].querySelector("span").innerHTML;
    if (!lb.open) lb.showModal();
  };
  all.forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      shots = all.filter((x) => x.offsetParent);
      open(shots.indexOf(a));
    })
  );
  lb.querySelector(".lb-prev").addEventListener("click", () => open(i - 1));
  lb.querySelector(".lb-next").addEventListener("click", () => open(i + 1));
  lb.querySelector(".lb-close").addEventListener("click", () => lb.close());
  lb.addEventListener("click", (e) => e.target === lb && lb.close()); // clicar fora fecha
  lb.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") open(i - 1);
    if (e.key === "ArrowRight") open(i + 1);
  });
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
