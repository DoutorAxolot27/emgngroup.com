// Dotohoz: tudo que as páginas montam sozinhas (mods, contadores, notícias, skins).
// Cada página diz quem é em <body data-page="home|mods|mod|gotanewz|sobre"> (e data-mod="core" na página de um mod).
const page = document.body.dataset.page;
const T = (pt, en) => `<span data-l="pt">${pt}</span><span data-l="en">${en}</span>`;
const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const $ = (s) => document.querySelector(s);
const fmt = (n) => new Intl.NumberFormat(document.documentElement.dataset.lang === "pt" ? "pt-BR" : "en-US").format(n);

/* ---------- os mods ---------- */
const MODS = [
  { id: "core", name: "APSO Core", logo: "logo-core.png", mr: "apsocore", cf: "apsocore",
    pt: "A base dos meus mods: o que todos eles usam.", en: "The base of my mods: what they all use." },
  { id: "tumcase", name: "APSO TumCase", logo: "logo-tumcase.png", mr: "apsotumcase", cf: "apsotumcase",
    pt: "Meu segundo mod: biomas, mobs, armas e muito mais.", en: "My second mod: biomes, mobs, weapons and more." },
  { id: "aicarino", name: "APSO AIcarino", logo: "logo-aicarino.png", mr: "apso-aicarino", cf: "apso-aicarino",
    pt: "Carros, caminhões, trens, foguetes, oficinas e carretinhas.", en: "Cars, trucks, trains, rockets, workshops and trailers." },
  { id: "zoom", name: "APSO Zoom", logo: "logo-zoom.png", mr: "apso-zoom", cf: "apso-zoom",
    pt: "Zoom simples com nível ajustável. Só no cliente.", en: "Simple zoom with an adjustable level. Client-side only." },
  { id: "customskins", name: "APSO Custom Skins", logo: "logo-apso.png",
    pt: "Troque de roupa mantendo a sua skin: roupas por cima da skin, criadas e trocadas com os amigos.", en: "Change clothes and keep your skin: outfits over your skin, made and traded with friends." },
  { id: "simplemachines", name: "APSO Simple Machines", logo: "logo-apso.png",
    pt: "Geradores e cabos de energia (Forge Energy) para ligar máquinas de outros mods.", en: "Generators and power cables (Forge Energy) to run machines from other mods." },
  { id: "eleti", name: "APSO Eleti", logo: "logo-eleti.png",
    pt: "Mod meme em que cabe qualquer coisa. Existe porque sim kk.", en: "A meme mod where anything goes. It exists just because lol." },
  { id: "shaders", name: "APSO Shaders", logo: "logo-apso.png", shader: true,
    pt: "Meu shader: luz, sombra e água mais bonitas.", en: "My shader: nicer light, shadows and water." },
];
const byId = Object.fromEntries(MODS.map((m) => [m.id, m]));

/* ---------- contadores ---------- */
// Supabase: chave pública (publishable), a mesma do site. Os números ficam em site_counters (supabase/006_counters.sql).
const SB = "https://nqcxmgevgdkaeoafnboz.supabase.co";
const SB_KEY = "sb_publishable_IUKAKJsodc8ncssyP-wRtA_uju34MKx";
const sbHeaders = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" };

const getJson = (url, opts) => fetch(url, opts).then((r) => (r.ok ? r.json() : null)).catch(() => null);
let filesPromise = null;
const files = () => (filesPromise ??= getJson("/dotohoz/downloads/mods.json", { cache: "no-cache" }).then((j) => j || {}));
let sitePromise = null;
const siteCounts = () =>
  (sitePromise ??= getJson(`${SB}/rest/v1/site_counters?select=key,count`, { headers: sbHeaders }).then((rows) =>
    Object.fromEntries((rows || []).map((r) => [r.key, Number(r.count) || 0]))
  ));

/** downloads de um mod: { mr, cf, site, total, mc[] } (cada fonte pode faltar) */
async function modCounts(m) {
  const [mr, cf, site] = await Promise.all([
    m.mr ? getJson(`https://api.modrinth.com/v2/project/${m.mr}`) : null,
    m.cf ? getJson(`https://api.cfwidget.com/minecraft/mc-mods/${m.cf}`) : null,
    siteCounts(),
  ]);
  const out = {
    mr: mr ? Number(mr.downloads) || 0 : null,
    cf: cf?.downloads ? Number(cf.downloads.total) || 0 : null,
    site: site[`dl:${m.id}`] ?? 0,
    mc: [...new Set([...(mr?.game_versions || []), ...Object.keys(cf?.versions || {})])].filter((v) => /^\d/.test(v)),
  };
  out.total = (out.mr || 0) + (out.cf || 0) + out.site;
  return out;
}

/** +1 no contador (um por navegador por dia, para não contar o mesmo clique várias vezes) */
function bump(key) {
  const mark = `dth:${key}:${new Date().toISOString().slice(0, 10)}`;
  try {
    if (localStorage.getItem(mark)) return Promise.resolve(null);
    localStorage.setItem(mark, "1");
  } catch {}
  return fetch(`${SB}/rest/v1/rpc/bump_counter`, { method: "POST", headers: sbHeaders, body: JSON.stringify({ p_key: key }), keepalive: true })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
}

/* ---------- pedaços que aparecem em várias páginas ---------- */
function modCard(m, f) {
  const plain = m.logo === "logo-apso.png" ? "plain" : "";
  return `<article class="mod">
    <a class="mod-pic" href="/dotohoz/mods/${m.id}/"><img class="${plain}" src="/dotohoz/img/${m.logo}" alt="" loading="lazy" width="256" height="256" /></a>
    <h3><a href="/dotohoz/mods/${m.id}/">${m.name}</a></h3>
    <p>${T(m.pt, m.en)}</p>
    <p class="mod-dl" data-count="${m.id}">…</p>
    <div class="btns">
      ${f ? `<a class="pill" href="/dotohoz/downloads/${f.file}" download data-dl="${m.id}">${T("Baixar", "Download")} ${escH(f.version)}</a>` : ""}
      <a class="pill pill-white" href="/dotohoz/mods/${m.id}/">${T("Ver mais", "See more")}</a>
    </div>
  </article>`;
}

// conta o download feito pelo site (qualquer link com data-dl)
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-dl]");
  if (a) bump(`dl:${a.dataset.dl}`);
});

async function paintCount(el, m) {
  const c = await modCounts(m);
  el.innerHTML = `⬇ <strong>${fmt(c.total)}</strong> ${T("downloads", "downloads")}`;
  return c;
}

async function paintTotal(el) {
  if (!el) return;
  const all = await Promise.all(MODS.map(modCounts));
  el.textContent = fmt(all.reduce((s, c) => s + c.total, 0));
}

/* ---------- notícias (GotaNewZ) ---------- */
// As notícias ficam em /news/posts.json (as mesmas da página GotaNewZ da EMGN).
async function paintNews(el, limit = 20) {
  if (!el) return;
  const posts = (await getJson("/news/posts.json", { cache: "no-cache" })) || [];
  posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!posts.length) {
    el.innerHTML = `<p class="empty">${T("Nenhuma notícia ainda. Logo logo sai a primeira!", "No news yet. The first one is coming soon!")}</p>`;
    return;
  }
  const day = (d, lang) => new Date(`${d}T12:00:00`).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" });
  el.innerHTML = posts
    .slice(0, limit)
    .map(
      (p) => `<article class="news-card">
      <small class="news-meta">${escH(p.brand || "GotaNewZ")} · ${T(day(p.date, "pt-BR"), day(p.date, "en-US"))}</small>
      <h3>${T(escH(p.title?.pt), escH(p.title?.en || p.title?.pt))}</h3>
      <p>${T(escH(p.text?.pt), escH(p.text?.en || p.text?.pt))}</p>
      ${p.link ? `<a class="pill pill-white" href="${escH(p.link)}" rel="noopener">${T("Saber mais", "Read more")}</a>` : ""}
    </article>`
    )
    .join("");
}

/* ---------- botão "Curti" ---------- */
async function setupLike() {
  const btn = $("#like-btn");
  if (!btn) return;
  const num = $("#like-num");
  const liked = () => {
    try {
      return localStorage.getItem("dth:liked") === "1";
    } catch {
      return false;
    }
  };
  const counts = await siteCounts();
  let n = counts["like:dotohoz"] ?? 0;
  num.textContent = fmt(n);
  if (liked()) btn.classList.add("on");
  btn.addEventListener("click", async () => {
    if (liked()) return;
    try {
      localStorage.setItem("dth:liked", "1");
    } catch {}
    btn.classList.add("on", "pop");
    num.textContent = fmt(++n);
    const real = await bump("like:dotohoz");
    if (real) num.textContent = fmt(real);
  });
}

/* ---------- cada página ---------- */
async function home() {
  paintTotal($("#total-dl"));
  setupLike();
  paintNews($("#news-list"), 2);
}

async function mods() {
  paintTotal($("#total-dl"));
  const f = await files();
  $("#mod-list").innerHTML = MODS.map((m) => modCard(m, f[m.id])).join("");
  document.querySelectorAll("[data-count]").forEach((el) => paintCount(el, byId[el.dataset.count]));
}

async function mod() {
  const m = byId[document.body.dataset.mod];
  if (!m) return;
  $("#mod-desc").innerHTML = T(m.pt, m.en);
  const f = (await files())[m.id];
  const c = await modCounts(m);

  // downloads por lugar
  const src = [
    c.mr != null && [`https://modrinth.com/mod/${m.mr}`, "Modrinth", c.mr, "mr"],
    c.cf != null && [`https://www.curseforge.com/minecraft/mc-mods/${m.cf}`, "CurseForge", c.cf, "cf"],
  ].filter(Boolean);
  $("#mod-total").textContent = fmt(c.total);
  $("#mod-sources").innerHTML =
    src.map(([href, name, n, cls]) => `<li><a class="pill ${cls}" href="${href}" rel="noopener" target="_blank">${name}</a> <span>${fmt(n)}</span></li>`).join("") +
    (f ? `<li><a class="pill" href="/dotohoz/downloads/${f.file}" download data-dl="${m.id}">${T("Baixar daqui", "Download here")} ${escH(f.version)}</a> <span>${fmt(c.site)}</span></li>` : "");

  // ficha
  const mc = c.mc.length ? c.mc : f?.mc ? [f.mc] : [];
  const rows = [];
  if (m.shader) {
    rows.push([T("Precisa de", "Needs"), "Iris, OptiFine " + T("ou", "or") + " Oculus"]);
    rows.push([T("Onde colocar", "Where it goes"), T("pasta <code>shaderpacks</code>", "the <code>shaderpacks</code> folder")]);
  } else {
    rows.push(["Minecraft", escH(mc.join(", ") || "1.20.1")]);
    rows.push(["Loader", "Forge"]);
    if (f?.modid) rows.push([T("ID do mod", "Mod ID"), `<code>${escH(f.modid)}</code>`]);
    if (f?.core) rows.push([T("Precisa de", "Needs"), `<a href="/dotohoz/mods/core/">APSO Core</a>`]);
  }
  if (f) rows.push([T("Versão mais nova", "Newest version"), `${escH(f.version)} · ${f.mb >= 0.1 ? f.mb + " MB" : "&lt; 0.1 MB"}`]);
  $("#mod-info").innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");

  // todas as versões
  if (f?.versions?.length) {
    $("#mod-versions").innerHTML = `<summary>${T("Todas as versões", "All versions")} (${f.versions.length})</summary><p>${f.versions.map(escH).join(" · ")}</p>`;
    $("#mod-versions").hidden = false;
  }
}

async function gotanewz() {
  paintNews($("#news-list"));
}

/* ---------- Sobre: minhas skins em 3D (skinview3d, versão fixa) ---------- */
function sobre() {
  const SKINS = ["/dotohoz/img/skin-1.png", "/dotohoz/img/skin-2.png", "/dotohoz/img/skin-3.png", "/dotohoz/img/skin-4.png"];
  const skinCanvas = $("#skin-3d");
  if (!skinCanvas) return;
  let i = 0;
  let viewer = null;
  const show = () => {
    $("#skin-num").textContent = `${i + 1} / ${SKINS.length}`;
    viewer?.loadSkin(SKINS[i]);
  };
  $("#skin-prev").addEventListener("click", () => { i = (i + SKINS.length - 1) % SKINS.length; show(); });
  $("#skin-next").addEventListener("click", () => { i = (i + 1) % SKINS.length; show(); });

  // só carrega a biblioteca quando o boneco chega perto da tela
  new IntersectionObserver((entries, obs) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    obs.disconnect();
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/skinview3d@3.4.2/bundles/skinview3d.bundle.js";
    s.onload = () => {
      viewer = new skinview3d.SkinViewer({ canvas: skinCanvas, width: 260, height: 340, skin: SKINS[i] });
      viewer.background = null;
      viewer.zoom = 0.85;
      viewer.autoRotate = true;
      viewer.autoRotateSpeed = 0.6;
      // acena no PC e no celular (antes não acenava no PC com "efeitos de animação" do Windows desligados)
      viewer.animation = new skinview3d.WaveAnimation();
      // a rodinha do mouse rola a página (não dá zoom no boneco)
      viewer.controls.enableZoom = false;
      viewer.controls.enablePan = false;
      // no celular, arrastar o dedo rola a página; o boneco gira sozinho (antes travava a rolagem)
      if (matchMedia("(pointer: coarse)").matches) viewer.controls.enableRotate = false;
    };
    document.head.append(s);
  }, { rootMargin: "300px" }).observe(skinCanvas);
}

/* ---------- menu: marca a página atual ---------- */
document.querySelectorAll(".top-nav a").forEach((a) => {
  const nav = a.dataset.nav;
  if (nav === page || (nav === "mods" && page === "mod")) a.setAttribute("aria-current", "page");
});

({ home, mods, mod, gotanewz, sobre })[page]?.();

// trocou o idioma: refaz os números no formato certo
addEventListener("emgn-lang", () => {
  if (page === "home" || page === "mods") paintTotal($("#total-dl"));
});
