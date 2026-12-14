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
  // Idioma: o que a pessoa escolheu (ou o da Conta EMGN). Na primeira visita, segue o idioma do
  // navegador/aparelho: português para quem usa pt (Brasil, Portugal...), inglês para o resto.
  var lang = saved.lang;
  if (lang !== "pt" && lang !== "en") {
    var first = (navigator.languages && navigator.languages[0]) || navigator.language || "en";
    lang = /^pt\b/i.test(first) ? "pt" : "en";
    try {
      saved.lang = lang;
      localStorage.setItem("emgn", JSON.stringify(saved));
    } catch (e) {}
  }
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-lang", lang);
  root.setAttribute("lang", lang === "en" ? "en" : "pt-BR");
})();
