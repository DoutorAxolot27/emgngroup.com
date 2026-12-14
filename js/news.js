// Notícias de /news/posts.json (as mesmas do GotaNewZ do Dotohoz). Texto sempre com textContent.
(async () => {
  const box = document.getElementById("news-list");
  const posts = await fetch("/news/posts.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const both = (el, pt, en) => {
    for (const [l, v] of [["pt", pt], ["en", en || pt]]) {
      const s = document.createElement("span");
      s.dataset.l = l;
      s.textContent = v ?? "";
      el.append(s);
    }
    return el;
  };
  const day = (d, lang) => new Date(`${d}T12:00:00`).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" });
  if (!posts.length) return both(box, "Nenhuma notícia ainda.", "No news yet.");
  for (const p of posts) {
    const art = document.createElement("article");
    art.className = "news-item";
    const meta = both(document.createElement("small"), `${p.brand || "GotaNewZ"} · ${day(p.date, "pt-BR")}`, `${p.brand || "GotaNewZ"} · ${day(p.date, "en-US")}`);
    meta.className = "muted";
    const h = both(document.createElement("h2"), p.title?.pt, p.title?.en);
    const txt = both(document.createElement("p"), p.text?.pt, p.text?.en);
    art.append(meta, h, txt);
    if (p.link && /^(https:\/\/|\/)/.test(p.link)) {
      const a = both(document.createElement("a"), "Saber mais ›", "Read more ›");
      a.href = p.link;
      art.append(a);
    }
    box.append(art);
  }
})();
