// EMGN — slides do destaque da página inicial (troca sozinho a cada 7 s, com pausa).

const box = document.querySelector(".slides");
if (box) {
  const slides = [...box.querySelectorAll("[data-slide]")];
  const lines = [...box.querySelectorAll(".dot-line")];
  const pauseBtn = box.querySelector("[data-pause]");
  let i = 0;
  let timer = null;

  const show = (n) => {
    i = (n + slides.length) % slides.length;
    slides.forEach((s, k) => {
      s.hidden = k !== i;
      s.classList.toggle("is-on", k === i);
    });
    lines.forEach((l, k) => l.classList.toggle("is-on", k === i));
  };
  const play = () => {
    stop();
    timer = setInterval(() => show(i + 1), 7000);
    pauseBtn.classList.remove("paused");
  };
  const stop = () => {
    clearInterval(timer);
    timer = null;
  };

  box.querySelector("[data-prev]").addEventListener("click", () => show(i - 1));
  box.querySelector("[data-next]").addEventListener("click", () => show(i + 1));
  pauseBtn.addEventListener("click", () => {
    if (timer) {
      stop();
      pauseBtn.classList.add("paused");
    } else play();
  });

  // Quem pede menos movimento no aparelho não vê troca automática.
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) pauseBtn.classList.add("paused");
  else play();
}
