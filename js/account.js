// Conta APSO no site: entrar, criar conta, senha, minha conta e amigos.
// Mesma conta e mesmas regras do Peppa Client (tabelas profiles, friend_requests, presence no Supabase).
// A chave abaixo é a pública (publishable): ela foi feita para ficar no site; quem protege os dados são as
// regras RLS do banco. NUNCA coloque aqui a chave secret/service_role nem a senha do banco.

// A biblioteca do Supabase é carregada lá no fim (import dinâmico), depois de a tela já mostrar o perfil guardado.
// Versão fixa: o navegador guarda em cache por muito tempo (com "@2" o CDN redireciona a cada visita).
const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";

const SUPABASE_URL = "https://nqcxmgevgdkaeoafnboz.supabase.co";
const SUPABASE_KEY = "sb_publishable_IUKAKJsodc8ncssyP-wRtA_uju34MKx";

let sb = null; // criado no fim do arquivo

// Qual página: "account" (Conta EMGN) | "profile" (Perfil APSO) | "confirmed" | "new-password"
const page = document.body.dataset.page;

/* S06: a página "nova senha" só troca a senha de quem chegou pelo link do e-mail.
   A marca fica nesta aba (sessionStorage) para sobreviver a um recarregar e some ao trocar a senha ou sair. */
const RECOVERY_KEY = "emgn-recovery";
const markRecovery = () => {
  try {
    sessionStorage.setItem(RECOVERY_KEY, "1");
  } catch {}
};
const isRecovery = () => {
  try {
    return sessionStorage.getItem(RECOVERY_KEY) === "1";
  } catch {
    return false;
  }
};
const clearRecovery = () => {
  try {
    sessionStorage.removeItem(RECOVERY_KEY);
  } catch {}
};
// o link do e-mail chega com #...type=recovery (a biblioteca apaga isso da barra de endereço logo depois)
if (page === "new-password" && /(^|[#&])type=recovery(&|$)/.test(location.hash)) markRecovery();

const APP = "apso-site";
const ONLINE_MS = 150 * 1000; // igual ao launcher
const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const MC_RE = /^[A-Za-z0-9_]{1,16}$/;
const APP_NAMES = {
  "peppa-client": "Peppa Client",
  "apso-connect": "APSO Connect",
  concord: "Concord",
  "apso-site": "Site",
};

// Endereço base do site (funciona em emgngroup.com, no github.io e no localhost).
const BASE = new URL("../", import.meta.url).href; // .../js/account.js → raiz do site
const url = (path) => new URL(path, BASE).href;

/* ------------------------------------------------------------------ ajudantes */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** Texto nos dois idiomas (o CSS mostra só o escolhido). */
const t = (pt, en) => `<span data-l="pt">${pt}</span><span data-l="en">${en}</span>`;

function show(id) {
  document.querySelectorAll("[data-view]").forEach((el) => (el.hidden = el.dataset.view !== id));
}
function msg(el, html, kind = "error") {
  if (!el) return;
  el.classList.remove("error", "ok", "info"); // só troca o tipo: as outras classes (form-msg) ficam
  el.classList.add("msg", kind);
  el.innerHTML = html;
  el.hidden = !html;
}
function busy(form, on) {
  form.querySelectorAll("button, input").forEach((el) => (el.disabled = on));
}

/** Regra da senha nova: 8 ou mais caracteres, com letra e número (igual à opção "Letters and digits" do Supabase). */
const goodPassword = (p) => p.length >= 8 && /[a-z]/i.test(p) && /[0-9]/.test(p);
const weakPassword = () =>
  t("A senha precisa ter pelo menos 8 caracteres, com letras e números.", "The password needs at least 8 characters, with letters and numbers.");

/** Erros do Supabase em português/inglês simples. */
function explain(err) {
  const m = String(err?.message || err || "").toLowerCase();
  if (m.includes("invalid login")) return t("E-mail ou senha errados.", "Wrong email or password.");
  if (m.includes("email not confirmed"))
    return t("Confirme o seu e-mail primeiro (veja a caixa de entrada e o spam).", "Confirm your email first (check your inbox and spam).");
  if (m.includes("already registered") || m.includes("already been registered"))
    return t("Já existe uma conta com esse e-mail.", "There is already an account with this email.");
  if (m.includes("rate limit") || m.includes("too many"))
    return t("Muitas tentativas. Espere um pouco e tente de novo.", "Too many attempts. Wait a bit and try again.");
  if (err?.code === "weak_password" || (m.includes("password") && m.includes("should"))) return weakPassword();
  if (m.includes("same password") || m.includes("different from the old"))
    return t("A senha nova precisa ser diferente da antiga.", "The new password must be different from the old one.");
  if (m.includes("failed to fetch") || m.includes("network"))
    return t("Sem conexão com o servidor. Confira a internet.", "Can't reach the server. Check your connection.");
  if (m.includes("expired") || m.includes("invalid") && m.includes("link"))
    return t("Esse link expirou. Peça um novo.", "This link has expired. Request a new one.");
  // S05: o texto do servidor não vai para a tela (pode ter detalhe interno); fica só no console.
  console.warn("[conta]", err);
  return t("Algo deu errado. Tente de novo daqui a pouco.", "Something went wrong. Try again in a moment.");
}

/* ------------------------------------------------------------------ abas (entrar / criar / esqueci) */
document.querySelectorAll("[data-go]").forEach((b) =>
  b.addEventListener("click", (e) => {
    e.preventDefault();
    show(b.dataset.go);
    document.querySelectorAll(".msg").forEach((m) => (m.hidden = true));
  })
);

/* ------------------------------------------------------------------ anti-robô (Cloudflare Turnstile) */
// Chave PÚBLICA do Turnstile (site key). Vazia = anti-robô desligado.
// ATENÇÃO: quando ligar o CAPTCHA no Supabase, ele passa a ser exigido em TODO login, inclusive no
// Peppa Client. Só ligue lá depois que o launcher também mandar o token.
const TURNSTILE_SITE_KEY = "";
const captchaTokens = new Map(); // formulário → token
function setupCaptcha() {
  if (!TURNSTILE_SITE_KEY || !document.querySelector("[data-captcha]")) return;
  window.onTurnstileLoad = () =>
    document.querySelectorAll("[data-captcha]").forEach((box) => {
      const form = box.closest("form");
      window.turnstile.render(box, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
        callback: (tok) => captchaTokens.set(form, tok),
        "expired-callback": () => captchaTokens.delete(form),
        "error-callback": () => captchaTokens.delete(form),
      });
    });
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit";
  s.async = true;
  document.head.append(s);
}
/** Token do anti-robô do formulário. undefined = desligado; null = falta a pessoa confirmar. */
function captchaFor(form) {
  if (!TURNSTILE_SITE_KEY) return undefined;
  return captchaTokens.get(form) || null;
}
function resetCaptcha(form) {
  captchaTokens.delete(form);
  try {
    window.turnstile?.reset($("[data-captcha]", form));
  } catch {}
}
const needCaptcha = () => t("Confirme que você não é um robô.", "Please confirm you're not a robot.");

/* ------------------------------------------------------------------ limite de tentativas */
// 5 senhas erradas neste navegador = espera de 15 min, ou 30 se os 5 erros vieram em menos de 2 min.
// Isto freia quem usa o site. Quem chama o servidor direto só encontra o limite por IP do Supabase
// (travar por conta exige o hook "Password Verification Attempt", do plano Team).
const MIN = 60_000;
const MAX_TRIES = 5;
const TRIES_KEY = "emgn-login-tries"; // { fails: [horários], until } — sem e-mail e sem senha
function readTries() {
  try {
    const s = JSON.parse(localStorage.getItem(TRIES_KEY)) || {};
    const now = Date.now();
    const until = Number(s.until) || 0;
    return {
      fails: (Array.isArray(s.fails) ? s.fails : []).filter((x) => x <= now && now - x < 30 * MIN),
      until: until > now && until <= now + 30 * MIN ? until : 0,
    };
  } catch {
    return { fails: [], until: 0 };
  }
}
function saveTries(s) {
  try {
    if (s) localStorage.setItem(TRIES_KEY, JSON.stringify(s));
    else localStorage.removeItem(TRIES_KEY);
  } catch {}
}
/** Conta uma senha errada. Devolve quantas tentativas restam (0 = começou a espera). */
function countFail() {
  const now = Date.now();
  const fails = [...readTries().fails, now];
  if (fails.length < MAX_TRIES) {
    saveTries({ fails, until: 0 });
    return MAX_TRIES - fails.length;
  }
  const fast = now - fails[fails.length - MAX_TRIES] < 2 * MIN;
  saveTries({ fails: [], until: now + (fast ? 30 : 15) * MIN });
  return 0;
}
let lockTimer = 0;
/** Se estiver na espera, mostra o tempo que falta e devolve true. */
function showLock(f) {
  clearInterval(lockTimer);
  const out = $(".msg", f);
  const draw = () => {
    const left = readTries().until - Date.now();
    if (left <= 0) {
      clearInterval(lockTimer);
      msg(out, "");
      return false;
    }
    const s = Math.ceil(left / 1000);
    const time = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    msg(
      out,
      t(
        `Muitas senhas erradas. Tente de novo em ${time}, ou use “Esqueci a senha”.`,
        `Too many wrong passwords. Try again in ${time}, or use “Forgot password”.`
      )
    );
    return true;
  };
  if (!draw()) return false;
  lockTimer = setInterval(draw, 1000);
  return true;
}
if ($("#form-login") && readTries().until) showLock($("#form-login"));

/* ------------------------------------------------------------------ entrar */
$("#form-login")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  if (showLock(f)) return;
  const captchaToken = captchaFor(f);
  if (captchaToken === null) return msg(out, needCaptcha());
  busy(f, true);
  const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value, options: { captchaToken } });
  busy(f, false);
  resetCaptcha(f);
  if (error) {
    const wrong = error.code === "invalid_credentials" || /invalid login/i.test(error.message || "");
    if (!wrong) return msg(out, explain(error));
    const left = countFail();
    if (!left) return showLock(f);
    const warn = left === 1 ? t(" Resta 1 tentativa.", " 1 attempt left.") : t(` Restam ${left} tentativas.`, ` ${left} attempts left.`);
    return msg(out, explain(error) + warn);
  }
  saveTries(null);
  f.reset();
  // onAuthStateChange abre "Minha conta" (ou pede o código, se tiver verificação em duas etapas)
});

/* ------------------------------------------------------------------ verificação em duas etapas */
// Login com senha → se a conta tiver o app de código, o render() mostra a tela "Digite o código".
$("#form-mfa-login")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  busy(f, true);
  const { data: fac, error: e1 } = await sb.auth.mfa.listFactors();
  const factor = fac?.totp?.[0];
  if (e1 || !factor) {
    busy(f, false);
    return msg(out, explain(e1 || "no factor"));
  }
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: f.code.value.trim() });
  busy(f, false);
  if (error) return msg(out, t("Código errado ou vencido. Tente o código novo do app.", "Wrong or expired code. Try the new code in the app."));
  f.reset();
  // onAuthStateChange (MFA_CHALLENGE_VERIFIED) abre a conta
});
$("#mfa-cancel-login")?.addEventListener("click", (e) => {
  e.preventDefault();
  signOutNow();
});

let pendingFactor = null; // fator criado ao clicar em "Ativar", esperando o primeiro código
async function paintMfa() {
  const state = $("#mfa-state");
  if (!state || !sb) return;
  const { data } = await sb.auth.mfa.listFactors();
  const on = data?.totp?.find((x) => x.status === "verified");
  state.innerHTML = on
    ? `<span class="verified">✓</span> ` + t("Ativada", "On")
    : t("Desativada", "Off");
  $("#btn-mfa-on").hidden = !!on || !$("#form-mfa-setup").hidden;
  $("#btn-mfa-off").hidden = !on;
  $("#btn-mfa-off").dataset.factor = on?.id || "";
}
$("#btn-mfa-on")?.addEventListener("click", async () => {
  const out = $("#mfa-msg");
  msg(out, "");
  // limpa tentativas antigas que ficaram pela metade
  const { data: fac } = await sb.auth.mfa.listFactors();
  for (const x of fac?.all || []) if (x.status !== "verified") await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "EMGN " + new Date().toISOString().slice(0, 16) });
  if (error) return msg(out, explain(error));
  pendingFactor = data.id;
  $("#mfa-qr").src = data.totp.qr_code;
  $("#mfa-secret").textContent = data.totp.secret;
  $("#form-mfa-setup").hidden = false;
  $("#btn-mfa-on").hidden = true;
  $("#form-mfa-setup").code.focus();
});
$("#form-mfa-setup")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $("#mfa-msg");
  busy(f, true);
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: pendingFactor, code: f.code.value.trim() });
  busy(f, false);
  if (error) return msg(out, t("Código errado ou vencido. Tente o código novo do app.", "Wrong or expired code. Try the new code in the app."));
  pendingFactor = null;
  f.reset();
  f.hidden = true;
  msg(
    out,
    t("✓ Pronto! Agora o site vai pedir o código do app quando você entrar.", "✓ Done! The site will now ask for the app code when you sign in."),
    "ok"
  );
  paintMfa();
});
$("#btn-mfa-cancel")?.addEventListener("click", async () => {
  if (pendingFactor) await sb.auth.mfa.unenroll({ factorId: pendingFactor });
  pendingFactor = null;
  $("#form-mfa-setup").reset();
  $("#form-mfa-setup").hidden = true;
  paintMfa();
});
$("#btn-mfa-off")?.addEventListener("click", async (e) => {
  const out = $("#mfa-msg");
  if (!confirm("Desativar a verificação em duas etapas? / Turn off two-step verification?")) return;
  const { error } = await sb.auth.mfa.unenroll({ factorId: e.currentTarget.dataset.factor });
  if (error) return msg(out, explain(error));
  await sb.auth.refreshSession(); // a sessão volta a ser de uma etapa só
  msg(out, t("Verificação em duas etapas desativada.", "Two-step verification turned off."), "info");
  paintMfa();
});

/* ------------------------------------------------------------------ criar conta */
// A Conta EMGN pede só nome, sobrenome, e-mail e senha. O @ do Perfil APSO é criado sozinho pelo banco
// (supabase/005_auto_username.sql) e a pessoa escolhe o dela no Perfil APSO, sem gastar troca.
const cleanName = (s) => String(s || "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
/** Telefone: só números (e um + no começo). Vazio é ok. false = inválido. */
function cleanPhone(s) {
  const v = onlyPhone(s);
  if (!v) return "";
  const digits = v.replace(/\D/g, "").length;
  return digits >= 8 && digits <= 15 ? v : false;
}
const onlyPhone = (s) => String(s || "").replace(/(?!^\+)[^\d]/g, "").slice(0, 16);
const badPhone = () => t("Telefone incompleto. Coloque o DDD (ex.: +5511912345678).", "Incomplete phone. Include the area code (e.g. +15551234567).");

/* Campos que só aceitam número: o que não for número nem entra enquanto a pessoa digita ou cola. */
function digitsOnly(input, clean) {
  input.addEventListener("input", () => {
    const v = clean(input.value);
    if (v !== input.value) input.value = v;
  });
}
document.querySelectorAll('input[name="code"]').forEach((i) => digitsOnly(i, (s) => s.replace(/\D/g, "").slice(0, 6)));
document.querySelectorAll('input[name="phone"]').forEach((i) => digitsOnly(i, onlyPhone));

$("#form-register")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg.form-msg", f);
  const first_name = cleanName(f.first.value);
  const last_name = cleanName(f.last.value);
  const phone = cleanPhone(f.phone.value);
  const email = f.email.value.trim();
  const password = f.password.value;

  if (!first_name) return msg(out, t("Escreva o seu nome.", "Type your first name."));
  if (phone === false) return msg(out, badPhone());
  if (!goodPassword(password)) return msg(out, weakPassword());
  if (password !== f.password2.value) return msg(out, t("As senhas não são iguais.", "The passwords don't match."));
  const captchaToken = captchaFor(f);
  if (captchaToken === null) return msg(out, needCaptcha());

  busy(f, true);
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: { data: { first_name, last_name, phone }, emailRedirectTo: url("account/confirmed/"), captchaToken },
  });
  busy(f, false);
  resetCaptcha(f);
  if (error) return msg(out, explain(error));
  // Com confirmação de e-mail ligada, não vem sessão: a pessoa precisa clicar no link.
  if (!data.session) {
    f.reset();
    $("#sent-email").textContent = email;
    show("sent");
  }
});

/* ------------------------------------------------------------------ esqueci a senha */
$("#form-forgot")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  const captchaToken = captchaFor(f);
  if (captchaToken === null) return msg(out, needCaptcha());
  busy(f, true);
  const { error } = await sb.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: url("account/new-password/"), captchaToken });
  busy(f, false);
  resetCaptcha(f);
  if (error) return msg(out, explain(error));
  msg(
    out,
    t(
      "Se existir uma conta com esse e-mail, mandamos um link para trocar a senha. Veja também o spam.",
      "If an account exists for this email, we sent a link to change the password. Check your spam too."
    ),
    "ok"
  );
});

/* ------------------------------------------------------------------ nova senha (página do link do e-mail) */
$("#form-newpass")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  if (!goodPassword(f.password.value)) return msg(out, weakPassword());
  if (f.password.value !== f.password2.value) return msg(out, t("As senhas não são iguais.", "The passwords don't match."));
  if (!isRecovery()) return show("newpass-expired");
  busy(f, true);
  const { error } = await sb.auth.updateUser({ password: f.password.value });
  busy(f, false);
  if (error) return msg(out, explain(error));
  clearRecovery();
  f.reset();
  show("newpass-done");
});

/* ------------------------------------------------------------------ colunas que o banco já tem */
// As colunas novas (vínculo com o Minecraft e foto) só existem depois de rodar o SQL delas.
// Enquanto não existirem, o site continua funcionando sem essas partes.
const EXTRA = {
  mc: "mc_uuid,mc_verified,renamed_from", // 002_minecraft_link.sql (repositório do Peppa Client)
  avatar: "avatar_path", // supabase/003_avatars.sql (este repositório)
  names: "display_name", // supabase/004_names.sql (este repositório)
  auto: "username_auto", // supabase/005_auto_username.sql (este repositório)
};
// Rápido: o banco já tem todas as colunas, então vai tudo numa consulta só.
// Só se essa consulta der erro é que testa coluna por coluna (probeCols).
const ALL_COLS = { have: { mc: true, avatar: true, names: true, auto: true }, list: ["id,username,mc_name", ...Object.values(EXTRA)].join(",") };
let colsPromise = null;
let colsProbed = false;
function profileCols() {
  colsPromise ??= Promise.resolve(ALL_COLS);
  return colsPromise;
}
function probeCols() {
  colsProbed = true;
  colsPromise = (async () => {
    const have = {};
    for (const [k, cols] of Object.entries(EXTRA)) {
      const { error } = await sb.from("profiles").select(cols).limit(1);
      have[k] = !error;
    }
    const list = ["id", "username", "mc_name"];
    if (have.mc) list.push(EXTRA.mc);
    if (have.avatar) list.push(EXTRA.avatar);
    if (have.names) list.push(EXTRA.names);
    if (have.auto) list.push(EXTRA.auto);
    return { have, list: list.join(",") };
  })();
  return colsPromise;
}

/* ------------------------------------------------------------------ fotos */
const AVATAR_BASE = `${SUPABASE_URL}/storage/v1/object/public/avatars/`;

/** Foto da pessoa: a enviada, senão a cabeça da skin do Minecraft, senão nada (mostra a inicial). */
function avatarSrc(p, size = 64) {
  if (p.avatar_path) return AVATAR_BASE + p.avatar_path.split("/").map(encodeURIComponent).join("/");
  if (p.mc_uuid) return `https://mc-heads.net/avatar/${encodeURIComponent(p.mc_uuid)}/${size}`;
  if (p.mc_name) return `https://mc-heads.net/avatar/${encodeURIComponent(p.mc_name)}/${size}`;
  return null;
}
function avatarHtml(p, extra = "") {
  const src = avatarSrc(p, extra.includes("big") ? 128 : 64);
  const pixel = p.avatar_path ? "" : " pixel";
  return src
    ? `<img class="avatar${pixel} ${extra}" src="${esc(src)}" alt="" loading="lazy" />`
    : `<span class="avatar letter ${extra}">${esc(p.username.slice(0, 1).toUpperCase())}</span>`;
}
/** Nome que aparece para as pessoas: o de exibição, senão o de usuário. */
const shownName = (p) => (p.display_name && p.display_name.trim()) || p.username;
/** Nome da Conta EMGN (nome e sobrenome do cadastro). Sem nome cadastrado, usa o do Perfil APSO. */
const accountName = (p) => [p.meta?.first_name, p.meta?.last_name].filter(Boolean).join(" ").trim() || shownName(p);
const verifiedBadge = (p) =>
  p.mc_verified
    ? ` <span class="verified" title="Minecraft verificado / Verified Minecraft account">✓</span>`
    : "";

/* ------------------------------------------------------------------ minha conta */
let me = null; // { id, email, username, mc_name, mc_uuid?, mc_verified?, renamed_from?, avatar_path? }
let beat = null;
let meFromCache = false; // true enquanto a tela mostra o perfil guardado no navegador (antes do banco responder)
let authEvent = null; // último evento do login (SIGNED_IN = acabou de entrar)

async function loadMe(session) {
  let cols = await profileCols();
  let { data, error } = await sb.from("profiles").select(cols.list).eq("id", session.user.id).single();
  if (error && !colsProbed) {
    cols = await probeCols();
    ({ data, error } = await sb.from("profiles").select(cols.list).eq("id", session.user.id).single());
  }
  if (error) throw error;
  meFromCache = false;
  try {
    localStorage.setItem("apso-profile", JSON.stringify(data));
  } catch {}
  me = { ...data, email: session.user.email, created_at: session.user.created_at, meta: session.user.user_metadata || {} };
  paintMe(cols.have);
  syncLang();
}

/* Abre na hora: se já entrou antes neste navegador, mostra o perfil guardado
   enquanto a biblioteca e o banco carregam. Depois troca pelos dados de verdade. */
function paintFromCache() {
  if (page !== "account" && page !== "profile") return;
  try {
    const login = JSON.parse(localStorage.getItem("apso-conta") || "null");
    const cached = JSON.parse(localStorage.getItem("apso-profile") || "null");
    if (!login?.user?.id || cached?.id !== login.user.id) return;
    // conta com verificação em duas etapas e login ainda sem o código: não mostra nada guardado
    const aal = JSON.parse(atob(login.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal;
    if (login.user.factors?.some((x) => x.status === "verified") && aal !== "aal2") return;
    if (page === "account" && new URLSearchParams(location.search).has("logout")) return;
    me = { ...cached, email: login.user.email, created_at: login.user.created_at, meta: login.user.user_metadata || {} };
    meFromCache = true;
    paintMe(ALL_COLS.have);
    show("account");
  } catch {}
}

function paintMe(have = {}) {
  rememberMe();
  if (me.created_at) {
    const d = (lang) => new Date(me.created_at).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" });
    $("#me-since").innerHTML = t(`Membro desde ${d("pt-BR")}`, `Member since ${d("en-US")}`);
  }
  $("#me-avatar").innerHTML = avatarHtml(me);

  // Conta EMGN (/account/): nome da pessoa, dados pessoais e o atalho para o Perfil APSO
  if (page === "account") {
    $("#me-username").textContent = accountName(me);
    $("#me-fullname").textContent = accountName(me);
    $("#me-mail-short").textContent = maskEmail(me.email);
    $("#me-avatar-big").innerHTML = avatarHtml(me, "big");
    const fn = $("#form-names");
    if (!fn.contains(document.activeElement)) {
      fn.first.value = me.meta?.first_name || "";
      fn.last.value = me.meta?.last_name || "";
      fn.phone.value = me.meta?.phone || "";
    }
    paintEmail();
    if (sb) paintMfa();
    $("#apso-avatar").innerHTML = avatarHtml(me);
    $("#apso-handle").innerHTML = "@" + esc(me.username) + verifiedBadge(me);
    return;
  }

  // Perfil APSO (/apso/profile/): @, nome, foto, Minecraft (os amigos vêm em loadFriends)
  $("#me-username").innerHTML = esc(shownName(me)) + verifiedBadge(me);
  $("#me-handle").textContent = "@" + me.username;
  $("#look-avatar").innerHTML = avatarHtml(me, "big");
  $("#pick-username").hidden = !me.username_auto;

  // nomes: só aparece quando o banco já tem o 004_names.sql
  $("#names").hidden = !have.names;
  if (have.names) {
    const fd = $("#form-display");
    if (document.activeElement !== fd.display) fd.display.value = me.display_name || "";
    fd.display.placeholder = me.username;
    const fu = $("#form-username");
    if (document.activeElement !== fu.username) fu.username.value = me.username;
    if (sb) paintUsernameRule(); // no cache (antes da biblioteca), a regra vem quando o banco responder
  }

  // foto: só aparece quando o banco já tem o sistema de fotos
  $("#photo-tools").hidden = !have.avatar;
  $("#btn-photo-remove").hidden = !me.avatar_path;

  // nick do Minecraft: travado quando vinculado (✓) pelo Peppa Client
  const f = $("#form-mc");
  f.mc.value = me.mc_name || "";
  f.mc.readOnly = !!me.mc_verified;
  $("button", f).hidden = !!me.mc_verified;
  $("#mc-linked").hidden = !me.mc_verified;
  $("#mc-unlinked").hidden = !!me.mc_verified || !have.mc;

  // apelido trocado porque o dono verificado do nick vinculou a conta
  msg(
    $("#renamed-msg"),
    me.renamed_from
      ? t(
          `Seu apelido era <strong>${esc(me.renamed_from)}</strong>. Ele mudou porque o dono verificado desse nick do Minecraft vinculou a conta dele.`,
          `Your username was <strong>${esc(me.renamed_from)}</strong>. It changed because the verified owner of that Minecraft name linked their account.`
        )
      : "",
    "info"
  );
}

/* ---------- idioma salvo na Conta EMGN ----------
   Quem acabou de entrar recebe o idioma da conta. Se a pessoa trocou o idioma depois (neste
   navegador, em qualquer página), o mais novo vence e vai para a conta. */
function localLang() {
  try {
    return JSON.parse(localStorage.getItem("emgn") || "{}");
  } catch {
    return {};
  }
}
async function saveLang(lang, at) {
  if (!sb || !me) return;
  const { data, error } = await sb.auth.updateUser({ data: { lang, lang_at: at } });
  if (!error) me.meta = data.user?.user_metadata || { ...me.meta, lang, lang_at: at };
}
function syncLang() {
  const meta = me?.meta || {};
  const local = localLang();
  const metaAt = Number(meta.lang_at) || 0;
  const localAt = Number(local.langAt) || 0;
  const accountWins = meta.lang && (authEvent === "SIGNED_IN" || metaAt >= localAt);
  if (accountWins) {
    if (meta.lang !== document.documentElement.dataset.lang || localAt !== metaAt) window.setSiteLang?.(meta.lang, metaAt, true);
  } else if (local.lang && (local.lang !== meta.lang || localAt !== metaAt)) {
    saveLang(local.lang, localAt || Date.now());
  }
  const sel = $("#lang-select");
  if (sel) sel.value = document.documentElement.dataset.lang;
}
// trocou pelo botão PT/EN ou pela lista: salva na conta
addEventListener("emgn-lang", (e) => {
  const sel = $("#lang-select");
  if (sel) sel.value = e.detail.lang;
  saveLang(e.detail.lang, e.detail.at);
});
$("#lang-select")?.addEventListener("change", (e) => window.setSiteLang?.(e.target.value));
if ($("#lang-select")) $("#lang-select").value = document.documentElement.dataset.lang;

/* nome e foto guardados no navegador, para o topo de todas as páginas mostrar quem entrou (js/main.js) */
function rememberMe() {
  try {
    // e-mail vai escondido pela metade (igual à página da conta), por causa de prints
    // name/email = Conta EMGN; apsoName/handle = Perfil APSO (as páginas da APSO mostram só o perfil)
    localStorage.setItem(
      "apso-me",
      JSON.stringify({ name: accountName(me), avatar: avatarSrc(me, 128), email: maskEmail(me.email), apsoName: shownName(me), handle: me.username || "" })
    );
  } catch {}
  window.paintHeaderAccount?.();
}
function forgetMe() {
  clearRecovery();
  try {
    localStorage.removeItem("apso-me");
    localStorage.removeItem("apso-profile");
  } catch {}
  window.paintHeaderAccount?.();
}

/* nome de usuário: regra de troca (1 hora para mudar de ideia, até 3 trocas; depois 30 dias) */
let usernameState = null;
async function paintUsernameRule() {
  const fu = $("#form-username");
  const rule = $("#username-rule");
  const btn = $("button", fu);
  if (me.mc_verified) {
    fu.username.readOnly = true;
    btn.hidden = true;
    rule.innerHTML = t(
      "Seu nome de usuário é o seu nick verificado do Minecraft, então ele não troca por aqui.",
      "Your username is your verified Minecraft name, so it can't be changed here."
    );
    return;
  }
  let st = null;
  try {
    const { data, error } = await sb.rpc("username_status");
    if (!error) st = Array.isArray(data) ? data[0] : data;
  } catch {}
  usernameState = st;
  const can = !st || st.can_change;
  fu.username.readOnly = !can;
  btn.hidden = !can;
  const day = (lang) =>
    new Date(st.next_change_at).toLocaleString(lang, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  if (st?.reason === "auto")
    rule.innerHTML = t(
      "Este @ foi criado automaticamente. Escolha o seu: esta primeira troca não conta no limite.",
      "This @ was created automatically. Pick yours: this first change doesn't count toward the limit."
    );
  else if (!st || st.reason === "ok")
    rule.innerHTML = t(
      "É o seu @ único, usado para adicionar amigos. Depois de trocar, você tem 1 hora para mudar de ideia (até 3 trocas). Depois disso, só 30 dias depois.",
      "Your unique @, used to add friends. After changing it, you have 1 hour to change your mind (up to 3 changes). After that, only 30 days later."
    );
  else if (st.reason === "grace")
    rule.innerHTML = t(
      `Mudou de ideia? Você ainda pode trocar <strong>${st.changes_left}</strong> vez(es) até ${day("pt-BR")}.`,
      `Changed your mind? You can still change it <strong>${st.changes_left}</strong> more time(s) until ${day("en-US")}.`
    );
  else
    rule.innerHTML = t(
      `Você poderá trocar de novo em ${day("pt-BR")}.`,
      `You can change it again on ${day("en-US")}.`
    );
}

$("#form-display")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  const v = f.display.value.replace(/\s+/g, " ").trim();
  if (v.length > 32) return msg(out, t("Até 32 caracteres.", "Up to 32 characters."));
  busy(f, true);
  const { error } = await sb.from("profiles").update({ display_name: v || null }).eq("id", me.id);
  busy(f, false);
  if (error) return msg(out, explain(error));
  me.display_name = v || null;
  paintMe((await profileCols()).have);
  msg(out, t("✓ Salvo", "✓ Saved"), "ok");
  setTimeout(() => (out.hidden = true), 2500);
});

$("#form-username")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  const v = f.username.value.trim();
  if (v === me.username) return msg(out, t("Esse já é o seu nome de usuário.", "That's already your username."));
  if (!USERNAME_RE.test(v))
    return msg(out, t("Use 3 a 16 caracteres: letras, números e _", "Use 3 to 16 characters: letters, numbers and _"));
  const lastOne = usernameState?.reason === "grace" && usernameState.changes_left === 1;
  const ask = lastOne
    ? "Esta é a última troca. Depois, só daqui a 30 dias. Continuar?\nThis is your last change. After it, only in 30 days. Continue?"
    : "Trocar o nome de usuário para @" + v + "?\nChange your username to @" + v + "?";
  if (!confirm(ask)) return;
  busy(f, true);
  const { error } = await sb.rpc("change_username", { new_name: v });
  busy(f, false);
  if (error) {
    const m = String(error.message || "");
    if (m.includes("username_taken")) return msg(out, t("Esse nome de usuário já está em uso.", "This username is taken."));
    if (m.includes("username_wait")) {
      await paintUsernameRule();
      return msg(out, t("Você precisa esperar para trocar de novo.", "You need to wait to change it again."));
    }
    if (m.includes("username_verified"))
      return msg(out, t("Contas com ✓ usam o nick do Minecraft.", "Accounts with ✓ use the Minecraft name."));
    if (m.includes("invalid_username"))
      return msg(out, t("Use 3 a 16 caracteres: letras, números e _", "Use 3 to 16 characters: letters, numbers and _"));
    return msg(out, explain(error));
  }
  me.username = v;
  me.renamed_from = null;
  me.username_auto = false;
  paintMe((await profileCols()).have);
  msg(out, t(`✓ Agora você é @${esc(v)}`, `✓ You're now @${esc(v)}`), "ok");
});

/* nome e sobrenome da Conta EMGN (ficam nos dados do login; só a pessoa vê) */
$("#form-names")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  const first_name = cleanName(f.first.value);
  const last_name = cleanName(f.last.value);
  const phone = cleanPhone(f.phone.value);
  if (!first_name) return msg(out, t("Escreva o seu nome.", "Type your first name."));
  if (phone === false) return msg(out, badPhone());
  busy(f, true);
  const { data, error } = await sb.auth.updateUser({ data: { first_name, last_name, phone } });
  busy(f, false);
  if (error) return msg(out, explain(error));
  me.meta = data.user?.user_metadata || { ...me.meta, first_name, last_name, phone };
  paintMe((await profileCols()).have);
  msg(out, t("✓ Salvo", "✓ Saved"), "ok");
});

/* menu do lado esquerdo: troca de aba sem sair da página (o endereço guarda a aba: #security, #friends…) */
const tabs = [...document.querySelectorAll(".dash-nav [data-tab]")];
function openTab(name) {
  if (!tabs.length) return;
  if (!tabs.some((a) => a.dataset.tab === name)) name = tabs[0].dataset.tab;
  tabs.forEach((a) => a.setAttribute("aria-current", a.dataset.tab === name ? "page" : "false"));
  document.querySelectorAll("[data-tab-panel]").forEach((p) => (p.hidden = p.dataset.tabPanel !== name));
}
tabs.forEach((a) =>
  a.addEventListener("click", (e) => {
    e.preventDefault();
    history.replaceState(null, "", "#" + a.dataset.tab);
    openTab(a.dataset.tab);
    scrollTo({ top: 0 });
  })
);
openTab(location.hash.slice(1));

/* e-mail escondido (botão de olho), para não aparecer em prints */
let emailShown = false;
function maskEmail(email) {
  const [user, domain = ""] = String(email).split("@");
  return `${user.slice(0, 2)}${"•".repeat(Math.max(3, Math.min(8, user.length - 2)))}@${domain}`;
}
function paintEmail() {
  const el = $("#me-email");
  const eye = $("#btn-email-eye");
  if (!el || !me) return;
  el.textContent = emailShown ? me.email : maskEmail(me.email);
  el.dataset.hidden = String(!emailShown);
  eye.setAttribute("aria-pressed", String(emailShown));
  eye.title = emailShown ? "Hide / Esconder" : "Show / Mostrar";
}
$("#btn-email-eye")?.addEventListener("click", () => {
  emailShown = !emailShown;
  paintEmail();
});

/* enviar / remover foto */
/* ---------- editor da foto: zoom, arrastar e "caber inteira" (com aviso) ----------
   Mostra a foto num quadrado. "Preencher" = a foto cobre o quadrado todo (padrão).
   Afastando além disso, a foto inteira cabe e as sobras ganham um fundo desfocado da própria foto. */
function editPhoto(file) {
  return new Promise(async (resolve) => {
    const dlg = $("#photo-editor");
    const cv = $("#pe-canvas");
    const range = $("#pe-range");
    const warn = $("#pe-warn");
    const g = cv.getContext("2d");
    const V = cv.width; // tamanho da prévia (o arquivo final sai com 256 × 256)
    let img;
    try {
      img = await createImageBitmap(file);
    } catch {
      return resolve(false); // não é uma imagem que o navegador abre
    }
    const W = img.width;
    const H = img.height;
    const fit = V / Math.max(W, H); // foto inteira dentro do quadrado
    const cover = V / Math.min(W, H); // foto cobrindo o quadrado
    const max = cover * 5;
    let s = cover;
    let ox = (V - W * s) / 2;
    let oy = (V - H * s) / 2;

    // a barra vai de "caber inteira" até 5× (escala em log, para o zoom parecer uniforme)
    const toRange = (sc) => Math.round((Math.log(sc / fit) / Math.log(max / fit)) * 1000);
    const fromRange = (v) => fit * Math.pow(max / fit, v / 1000);

    function clamp() {
      const w = W * s;
      const h = H * s;
      // maior que o quadrado: não deixa aparecer borda; menor: fica dentro do quadrado
      ox = w >= V ? Math.min(0, Math.max(V - w, ox)) : Math.max(0, Math.min(V - w, ox));
      oy = h >= V ? Math.min(0, Math.max(V - h, oy)) : Math.max(0, Math.min(V - h, oy));
    }
    function paint(ctx, size) {
      const k = size / V;
      ctx.clearRect(0, 0, size, size);
      const covers = W * s >= V - 0.5 && H * s >= V - 0.5;
      if (!covers) {
        // fundo: a própria foto ampliada e desfocada
        ctx.save();
        ctx.filter = `blur(${Math.round(18 * k)}px) brightness(0.8)`;
        const cw = W * cover * k;
        const ch = H * cover * k;
        ctx.drawImage(img, (size - cw) / 2, (size - ch) / 2, cw, ch);
        ctx.restore();
      }
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, ox * k, oy * k, W * s * k, H * s * k);
    }
    function draw() {
      clamp();
      paint(g, V);
      range.value = toRange(s);
      const notes = [];
      if (s < cover - 1e-6)
        notes.push(
          t(
            "A foto inteira não preenche o quadrado: as sobras ficam com um fundo desfocado e ela fica menor. <strong>Pode ficar ruim.</strong>",
            "The whole photo doesn't fill the square: the gaps get a blurred background and the photo gets smaller. <strong>It may look bad.</strong>"
          )
        );
      // pouca resolução para o tamanho final (256 px)
      if ((256 / V) * s > 1.6)
        notes.push(t("Com esse zoom a foto pode ficar borrada.", "At this zoom the photo may look blurry."));
      warn.innerHTML = notes.join("<br>");
      warn.hidden = !notes.length;
    }
    function zoomTo(ns, cx = V / 2, cy = V / 2) {
      ns = Math.min(max, Math.max(fit, ns));
      // mantém o ponto (cx, cy) no mesmo lugar
      ox = cx - ((cx - ox) * ns) / s;
      oy = cy - ((cy - oy) * ns) / s;
      s = ns;
      draw();
    }
    const toCanvas = (e) => {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - r.left) * V) / r.width, ((e.clientY - r.top) * V) / r.height];
    };

    // arrastar (mouse e dedo)
    let drag = null;
    const down = (e) => {
      drag = { p: toCanvas(e), ox, oy };
      cv.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      if (!drag) return;
      const [x, y] = toCanvas(e);
      ox = drag.ox + x - drag.p[0];
      oy = drag.oy + y - drag.p[1];
      draw();
    };
    const up = () => (drag = null);
    const wheel = (e) => {
      e.preventDefault();
      const [x, y] = toCanvas(e);
      zoomTo(s * Math.exp(-e.deltaY * 0.0015), x, y);
    };
    const onRange = () => zoomTo(fromRange(+range.value));
    const onFit = () => zoomTo(fit);
    const onFill = () => zoomTo(cover);

    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", wheel, { passive: false });
    range.addEventListener("input", onRange);
    $("#pe-fit").addEventListener("click", onFit);
    $("#pe-fill").addEventListener("click", onFill);

    dlg.addEventListener(
      "close",
      async () => {
        cv.removeEventListener("pointerdown", down);
        cv.removeEventListener("pointermove", move);
        cv.removeEventListener("pointerup", up);
        cv.removeEventListener("pointercancel", up);
        cv.removeEventListener("wheel", wheel);
        range.removeEventListener("input", onRange);
        $("#pe-fit").removeEventListener("click", onFit);
        $("#pe-fill").removeEventListener("click", onFill);
        if (dlg.returnValue !== "save") {
          img.close?.();
          return resolve(null);
        }
        // arquivo final: 256 × 256 em WebP (ou PNG se o navegador não fizer WebP)
        const out = document.createElement("canvas");
        out.width = out.height = 256;
        paint(out.getContext("2d"), 256);
        img.close?.();
        const webp = await new Promise((ok) => out.toBlob(ok, "image/webp", 0.9));
        if (webp && webp.type === "image/webp") return resolve({ blob: webp, ext: "webp", type: "image/webp" });
        resolve({ blob: await new Promise((ok) => out.toBlob(ok, "image/png")), ext: "png", type: "image/png" });
      },
      { once: true }
    );

    dlg.returnValue = "";
    draw();
    dlg.showModal();
  });
}

function photoError(err) {
  const m = String(err?.message || err || "").toLowerCase();
  if (m.includes("bucket not found"))
    return t("O sistema de fotos ainda não foi ligado no servidor.", "The photo system isn't set up on the server yet.");
  if (m.includes("too large") || m.includes("size"))
    return t("Imagem grande demais (máximo 1 MB).", "Image too large (max 1 MB).");
  return explain(err);
}

$("#photo-input")?.addEventListener("change", async (e) => {
  const input = e.currentTarget;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const out = $("#photo-msg");
  if (!file.type.startsWith("image/")) return msg(out, t("Escolha uma imagem.", "Pick an image."));
  if (file.size > 15 * 1024 * 1024) return msg(out, t("Imagem grande demais.", "Image too large."));
  out.hidden = true;
  const edited = await editPhoto(file);
  if (edited === false) return msg(out, t("Não consegui abrir essa imagem.", "Couldn't open this image."));
  if (!edited) return; // cancelou
  msg(out, t("Enviando…", "Uploading…"), "info");
  try {
    const { blob, ext, type } = edited;
    if (blob.size > 1024 * 1024) throw new Error("too large");
    const path = `${me.id}/${Date.now()}.${ext}`;
    const up = await sb.storage.from("avatars").upload(path, blob, { contentType: type, cacheControl: "31536000" });
    if (up.error) throw up.error;
    const old = me.avatar_path;
    const { error } = await sb.from("profiles").update({ avatar_path: path }).eq("id", me.id);
    if (error) {
      await sb.storage.from("avatars").remove([path]);
      throw error;
    }
    if (old) await sb.storage.from("avatars").remove([old]);
    me.avatar_path = path;
    paintMe((await profileCols()).have);
    msg(out, t("✓ Foto trocada", "✓ Photo updated"), "ok");
    setTimeout(() => (out.hidden = true), 2500);
  } catch (err) {
    msg(out, photoError(err));
  }
});

$("#btn-photo-remove")?.addEventListener("click", async () => {
  const out = $("#photo-msg");
  const old = me.avatar_path;
  const { error } = await sb.from("profiles").update({ avatar_path: null }).eq("id", me.id);
  if (error) return msg(out, photoError(error));
  if (old) await sb.storage.from("avatars").remove([old]);
  me.avatar_path = null;
  paintMe((await profileCols()).have);
  msg(out, t("Foto removida. Agora aparece a cabeça da sua skin.", "Photo removed. Your skin head shows now."), "ok");
});

$("#form-mc")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  if (me.mc_verified) return;
  const v = f.mc.value.trim();
  if (v && !MC_RE.test(v)) return msg(out, t("Nick inválido: até 16 caracteres, letras, números e _", "Invalid name: up to 16 characters, letters, numbers and _"));
  busy(f, true);
  const { error } = await sb.from("profiles").update({ mc_name: v || null }).eq("id", me.id);
  busy(f, false);
  if (error) return msg(out, explain(error));
  me.mc_name = v || null;
  paintMe((await profileCols()).have);
  msg(out, t("✓ Salvo", "✓ Saved"), "ok");
  setTimeout(() => (out.hidden = true), 2500);
});

async function signOutNow() {
  stopBeat();
  await heartbeat("offline");
  const { error } = await sb.auth.signOut();
  // Se o servidor não responder, sai pelo menos neste navegador.
  if (error) await sb.auth.signOut({ scope: "local" });
  me = null;
  forgetMe();
  emailShown = false;
  show("login");
}
$("#btn-logout")?.addEventListener("click", async (e) => {
  const b = e.currentTarget; // (depois de um await, e.currentTarget vira null)
  if (window.confirmSignOut && !(await window.confirmSignOut())) return;
  b.disabled = true;
  await signOutNow();
  b.disabled = false;
});

$("#btn-changepass")?.addEventListener("click", async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  const { error } = await sb.auth.resetPasswordForEmail(me.email, { redirectTo: url("account/new-password/") });
  b.disabled = false;
  msg(
    $("#changepass-msg"),
    error ? explain(error) : t("Mandamos um link para o seu e-mail para trocar a senha.", "We sent a link to your email to change the password."),
    error ? "error" : "ok"
  );
});

/* ------------------------------------------------------------------ amigos */
const peerCols = async () => `${(await profileCols()).list},presence(app,status,last_seen)`;

function presenceOf(peer) {
  const now = Date.now();
  const on = (peer.presence || []).filter((p) => p.status !== "offline" && now - new Date(p.last_seen).getTime() < ONLINE_MS);
  if (!on.length) return null;
  // prefere um app de verdade a "Site"
  on.sort((a, b) => (a.app === APP) - (b.app === APP));
  return on[0];
}

function row(fr, peer, kind) {
  const p = presenceOf(peer);
  const status = p
    ? `<span class="dot on"></span>${esc(APP_NAMES[p.app] || p.app)}${p.status ? " · " + esc(p.status) : ""}`
    : `<span class="dot"></span>${t("Offline", "Offline")}`;
  const sub =
    kind === "friend" ? status : kind === "in" ? t("Quer ser seu amigo", "Wants to be your friend") : t("Pedido enviado", "Request sent");
  const actions =
    kind === "in"
      ? `<button class="btn small primary" data-accept="${esc(fr.id)}">${t("Aceitar", "Accept")}</button>
         <button class="btn small" data-remove="${esc(fr.id)}">${t("Recusar", "Decline")}</button>`
      : kind === "out"
        ? `<button class="btn small" data-remove="${esc(fr.id)}">${t("Cancelar", "Cancel")}</button>`
        : `<button class="btn small ghost" data-remove="${esc(fr.id)}" data-confirm="${esc(peer.username)}" title="Desfazer amizade / Unfriend">✕</button>`;
  return `<li class="friend">
    ${avatarHtml(peer)}
    <div class="who"><strong>${esc(shownName(peer))}</strong>${verifiedBadge(peer)}${shownName(peer) !== peer.username ? ` <span class="muted">@${esc(peer.username)}</span>` : ""}${peer.mc_name && peer.mc_name.toLowerCase() !== peer.username.toLowerCase() ? ` <span class="muted">(${esc(peer.mc_name)})</span>` : ""}<small>${sub}</small></div>
    <div class="acts">${actions}</div>
  </li>`;
}

async function loadFriends() {
  const PEER = await peerCols();
  const { data, error } = await sb
    .from("friend_requests")
    .select(
      `id,from_id,to_id,status,sender:profiles!friend_requests_from_id_fkey(${PEER}),receiver:profiles!friend_requests_to_id_fkey(${PEER})`
    )
    .order("created_at", { ascending: false });
  if (error) {
    msg($("#friends-msg"), explain(error));
    return [];
  }
  const friends = [], incoming = [], outgoing = [];
  for (const fr of data) {
    const isIn = fr.to_id === me.id;
    const peer = isIn ? fr.sender : fr.receiver;
    if (!peer) continue;
    if (fr.status === "accepted") friends.push({ fr, peer });
    else (isIn ? incoming : outgoing).push({ fr, peer });
  }
  // online primeiro, depois por nome
  friends.sort((a, b) => !!presenceOf(b.peer) - !!presenceOf(a.peer) || a.peer.username.localeCompare(b.peer.username));

  $("#list-incoming").innerHTML = incoming.map((x) => row(x.fr, x.peer, "in")).join("");
  $("#box-incoming").hidden = !incoming.length;
  $("#count-incoming").textContent = incoming.length;
  $("#count-incoming-side").textContent = incoming.length || "";

  $("#list-friends").innerHTML = friends.length
    ? friends.map((x) => row(x.fr, x.peer, "friend")).join("")
    : `<li class="empty muted">${t("Você ainda não tem amigos aqui. Adicione alguém pelo apelido!", "No friends here yet. Add someone by username!")}</li>`;
  $("#count-friends").textContent = `${friends.filter((x) => presenceOf(x.peer)).length}/${friends.length}`;

  $("#list-outgoing").innerHTML = outgoing.map((x) => row(x.fr, x.peer, "out")).join("");
  $("#box-outgoing").hidden = !outgoing.length;
  return data;
}

// Aceitar / recusar / cancelar / desfazer
$("#friends")?.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-accept], button[data-remove]");
  if (!b) return;
  if (b.dataset.confirm) {
    const pt = document.documentElement.dataset.lang !== "en";
    const q = pt ? `Desfazer a amizade com ${b.dataset.confirm}?` : `Unfriend ${b.dataset.confirm}?`;
    if (!confirm(q)) return;
  }
  b.disabled = true;
  const id = Number(b.dataset.accept || b.dataset.remove);
  const { error } = b.dataset.accept
    ? await sb.from("friend_requests").update({ status: "accepted" }).eq("id", id)
    : await sb.from("friend_requests").delete().eq("id", id);
  if (error) msg($("#friends-msg"), explain(error));
  await loadFriends();
});

// Adicionar pelo apelido (igual ao launcher: se a pessoa já tinha me mandado pedido, aceita o dela)
$("#form-add")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  const name = f.username.value.trim();
  if (!USERNAME_RE.test(name)) return msg(out, t("Apelido inválido.", "Invalid username."));
  if (name.toLowerCase() === me.username.toLowerCase()) return msg(out, t("Esse é você 🙂", "That's you 🙂"));
  busy(f, true);
  try {
    const { data: found, error } = await sb.from("profiles").select("id,username").ilike("username", name.replace(/_/g, "\\_"));
    if (error) throw error;
    const target = found.find((p) => p.username.toLowerCase() === name.toLowerCase());
    if (!target) return msg(out, t(`Ninguém com o apelido ${esc(name)}.`, `Nobody with the username ${esc(name)}.`));

    const all = await loadFriends();
    const existing = all.find((fr) => fr.from_id === target.id || fr.to_id === target.id);
    if (existing?.status === "accepted") return msg(out, t(`Vocês já são amigos.`, `You're already friends.`), "info");
    if (existing && existing.to_id === me.id) {
      const r = await sb.from("friend_requests").update({ status: "accepted" }).eq("id", existing.id);
      if (r.error) throw r.error;
      msg(out, t(`✓ ${esc(target.username)} já tinha te chamado. Agora vocês são amigos!`, `✓ ${esc(target.username)} had already asked. You're friends now!`), "ok");
    } else if (existing) {
      return msg(out, t("Você já mandou um pedido para essa pessoa.", "You already sent this person a request."), "info");
    } else {
      const r = await sb.from("friend_requests").insert({ from_id: me.id, to_id: target.id });
      if (r.error) throw r.error;
      msg(out, t(`✓ Pedido enviado para ${esc(target.username)}.`, `✓ Request sent to ${esc(target.username)}.`), "ok");
    }
    f.reset();
    await loadFriends();
  } catch (err) {
    msg(out, explain(err));
  } finally {
    busy(f, false);
  }
});

/* ------------------------------------------------------------------ online no site */
async function heartbeat(status) {
  if (!me) return;
  // (a consulta do Supabase só roda com await e não tem .catch: por isso o try)
  try {
    await sb.rpc("heartbeat", { app_name: APP, new_status: status });
  } catch {
    /* sem internet: o status some sozinho em 150 s */
  }
}
function startBeat() {
  stopBeat();
  heartbeat("No site");
  beat = setInterval(() => {
    if (document.visibilityState === "visible") heartbeat("No site");
    if (page === "profile") loadFriends();
  }, 60 * 1000);
}
function stopBeat() {
  clearInterval(beat);
  beat = null;
}

/* ------------------------------------------------------------------ estado da página */

async function render(event, session) {
  if (page === "new-password") {
    // O link do e-mail chega com type=recovery e cria uma sessão temporária para trocar a senha.
    if (event === "PASSWORD_RECOVERY") markRecovery();
    // S06: sessão comum (só estar logado) não basta para trocar a senha por aqui
    if (session && isRecovery()) return $("[data-view='newpass-done']:not([hidden])") || show("newpass");
    return show("newpass-expired");
  }
  if (page === "confirmed") return show(session ? "confirmed" : "confirmed-nosession");

  // "Sair" do cartão da conta no topo (qualquer página) chega aqui como /account/?logout=1
  if (page === "account" && new URLSearchParams(location.search).has("logout")) {
    history.replaceState(null, "", location.pathname);
    if (session) return signOutNow();
  }

  // páginas /account/ (Conta EMGN) e /apso/profile/ (Perfil APSO)
  if (!session) {
    stopBeat();
    me = null;
    forgetMe();
    emailShown = false;
    if (page === "profile") return show("signin");
    if (!document.querySelector("[data-view]:not([hidden])") || $("[data-view='account']:not([hidden])") || $("[data-view='mfa']:not([hidden])") || $("[data-view='loading']:not([hidden])"))
      show("login");
    return;
  }
  // tem verificação em duas etapas e ainda não digitou o código: pede o código antes de abrir a conta
  const { data: aal, error: aalError } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  // S01: se não deu para saber o nível do login, não abre a conta (falha segura)
  if (aalError || !aal) {
    stopBeat();
    me = null;
    forgetMe();
    if (page === "profile") return show("signin");
    show("login");
    return msg($("#form-login .msg"), explain(aalError || "aal"));
  }
  if (aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    stopBeat();
    me = null;
    forgetMe();
    if (page !== "account") return location.assign(url("account/"));
    return show("mfa");
  }
  try {
    await loadMe(session);
    show("account");
    if (page === "profile") await loadFriends();
    startBeat();
  } catch (err) {
    if (page === "profile") return show("signin");
    show("login");
    msg($("#form-login .msg"), explain(err));
  }
}

// Erro vindo no link do e-mail (ex.: link expirado): #error=...&error_description=...
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get("error")) {
  const box = $("#link-error");
  if (box) msg(box, t("Esse link não funciona mais (pode ter expirado). Peça um novo.", "This link no longer works (it may have expired). Request a new one."));
}

// Primeiro mostra o que está guardado; só então baixa a biblioteca e fala com o banco.
paintFromCache();
if (page === "account") setupCaptcha();
const { createClient } = await import(SUPABASE_JS);
sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "apso-conta" },
});

sb.auth.onAuthStateChange((event, session) => {
  authEvent = event;
  // A renovação automática do login não muda nada na tela.
  if (event === "TOKEN_REFRESHED") return;
  // Já está mostrando a conta desta pessoa (dados do banco, não do cache): não recarrega tudo de novo.
  if ((page === "account" || page === "profile") && session && me?.id === session.user.id && !meFromCache && event !== "USER_UPDATED") return;
  // O Supabase pede para não fazer outras chamadas dentro deste callback.
  setTimeout(() => render(event, session), 0);
});

// Melhor esforço: marca offline ao fechar a aba (o status também some sozinho em 150 s).
addEventListener("pagehide", () => heartbeat("offline"));
