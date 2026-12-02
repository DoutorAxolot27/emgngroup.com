// Roda no <head>, antes de desenhar a página, para não piscar o tema/idioma errado.
(function () {
  var root = document.documentElement;
  var saved = null;
  try {
    saved = JSON.parse(localStorage.getItem("emgn") || "{}");
  } catch (e) {
    saved = {};
  }
  var theme =
    saved.theme ||
    (window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  var lang = saved.lang || "en"; // começa em inglês (site internacional); o botão PT troca
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-lang", lang);
  root.setAttribute("lang", lang === "en" ? "en" : "pt-BR");
})();
