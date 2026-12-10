// Dotohoz: monta os cartões dos mods. O download do site vem de downloads/mods.json,
// que o atualizar-mods.ps1 escreve com a versão mais nova de cada mod.
const MODS = [
  { id: "core", name: "APSO Core", logo: "logo-core.png", mr: "apsocore", cf: "apsocore",
    pt: "A base dos meus mods: o que todos eles usam.", en: "The base of my mods: what they all use." },
  { id: "tumcase", name: "APSO TumCase", logo: "logo-tumcase.png", mr: "apsotumcase", cf: "apsotumcase",
    pt: "Meu segundo mod: biomas, mobs, armas e muito mais.", en: "My second mod: biomes, mobs, weapons and more." },
  { id: "aicarino", name: "APSO AIcarino", logo: "logo-aicarino.png", mr: "apso-aicarino", cf: "apso-aicarino",
    pt: "Carros, caminhões, trens, oficinas e carretinhas.", en: "Cars, trucks, trains, workshops and trailers." },
  { id: "zoom", name: "APSO Zoom", logo: "logo-zoom.png", mr: "apso-zoom", cf: "apso-zoom",
    pt: "Aproxima a visão e regula o zoom.", en: "Zoom in and adjust how strong it is." },
  { id: "customskins", name: "APSO Custom Skins", logo: "logo-apso.png",
    pt: "Vista roupas por cima da skin, crie e troque com os amigos.", en: "Wear clothes over your skin, create them and trade with friends." },
  { id: "simplemachines", name: "APSO Simple Machines", logo: "logo-apso.png",
    pt: "Geradores e cabos de energia para ligar máquinas de outros mods.", en: "Generators and power cables to run machines from other mods." },
  { id: "eleti", name: "APSO Eleti", logo: "logo-eleti.png",
    pt: "Mod meme em que cabe qualquer coisa. Existe porque sim kk.", en: "A meme mod where anything goes. It exists just because lol." },
  { id: "shaders", name: "APSO Shaders", logo: "logo-apso.png",
    pt: "Meu shader (arquivo .zip, vai na pasta shaderpacks).", en: "My shader (.zip file, goes in the shaderpacks folder)." },
];

const box = document.getElementById("mod-list");
const span = (lang, text) => `<span data-l="${lang}">${text}</span>`;

function paint(files) {
  box.innerHTML = MODS.map((m) => {
    const f = files[m.id];
    const site = f
      ? `<a class="pill" href="downloads/${f.file}" download>${span("pt", "Baixar")}${span("en", "Download")} ${f.version}</a>`
      : "";
    const mr = m.mr ? `<a class="pill mr" href="https://modrinth.com/mod/${m.mr}" rel="noopener" target="_blank">Modrinth</a>` : "";
    const cf = m.cf ? `<a class="pill cf" href="https://www.curseforge.com/minecraft/mc-mods/${m.cf}" rel="noopener" target="_blank">CurseForge</a>` : "";
    return `<article class="mod">
      <img class="${m.logo === "logo-apso.png" ? "plain" : ""}" src="img/${m.logo}" alt="" loading="lazy" width="256" height="256" />
      <h3>${m.name}</h3>
      <p>${span("pt", m.pt)}${span("en", m.en)}</p>
      <div class="btns">${site}${mr}${cf}</div>
      ${f ? `<small>${f.mb >= 0.1 ? f.mb + " MB" : "&lt; 0.1 MB"}</small>` : ""}
    </article>`;
  }).join("");
}

paint({});
fetch("downloads/mods.json", { cache: "no-cache" })
  .then((r) => (r.ok ? r.json() : {}))
  .then(paint)
  .catch(() => {});

/* ---------- Sobre: minhas skins em 3D (skinview3d, versão fixa) ---------- */
const SKINS = ["img/skin-1.png", "img/skin-2.png", "img/skin-3.png", "img/skin-4.png"];
const skinCanvas = document.getElementById("skin-3d");
if (skinCanvas) {
  let i = 0;
  let viewer = null;
  const num = document.getElementById("skin-num");
  const show = () => {
    num.textContent = `${i + 1} / ${SKINS.length}`;
    viewer?.loadSkin(SKINS[i]);
  };
  document.getElementById("skin-prev").addEventListener("click", () => { i = (i + SKINS.length - 1) % SKINS.length; show(); });
  document.getElementById("skin-next").addEventListener("click", () => { i = (i + 1) % SKINS.length; show(); });

  // só carrega a biblioteca quando o Sobre chega perto da tela
  new IntersectionObserver((entries, obs) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    obs.disconnect();
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/skinview3d@3.4.2/bundles/skinview3d.bundle.js";
    s.onload = () => {
      viewer = new skinview3d.SkinViewer({ canvas: skinCanvas, width: 260, height: 340, skin: SKINS[i] });
      viewer.background = null;
      viewer.zoom = 0.8;
      viewer.autoRotate = true;
      viewer.autoRotateSpeed = 0.6;
      viewer.animation = new skinview3d.WaveAnimation();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        viewer.autoRotate = false;
        viewer.animation = null;
      }
    };
    document.head.append(s);
  }, { rootMargin: "300px" }).observe(skinCanvas);
}
