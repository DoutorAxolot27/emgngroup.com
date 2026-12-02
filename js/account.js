// Conta APSO no site: entrar, criar conta, senha, minha conta e amigos.
// Mesma conta e mesmas regras do Peppa Client (tabelas profiles, friend_requests, presence no Supabase).
// A chave abaixo é a pública (publishable): ela foi feita para ficar no site; quem protege os dados são as
// regras RLS do banco. NUNCA coloque aqui a chave secret/service_role nem a senha do banco.

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://nqcxmgevgdkaeoafnboz.supabase.co";
const SUPABASE_KEY = "sb_publishable_IUKAKJsodc8ncssyP-wRtA_uju34MKx";

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "apso-conta" },
});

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
  el.className = `msg ${kind}`;
  el.innerHTML = html;
  el.hidden = !html;
}
function busy(form, on) {
  form.querySelectorAll("button, input").forEach((el) => (el.disabled = on));
}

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
  if (m.includes("password") && m.includes("6"))
    return t("A senha precisa ter pelo menos 8 caracteres.", "The password needs at least 8 characters.");
  if (m.includes("same password") || m.includes("different from the old"))
    return t("A senha nova precisa ser diferente da antiga.", "The new password must be different from the old one.");
  if (m.includes("failed to fetch") || m.includes("network"))
    return t("Sem conexão com o servidor. Confira a internet.", "Can't reach the server. Check your connection.");
  if (m.includes("expired") || m.includes("invalid") && m.includes("link"))
    return t("Esse link expirou. Peça um novo.", "This link has expired. Request a new one.");
  return t("Algo deu errado: ", "Something went wrong: ") + esc(err?.message || err);
}

/* ------------------------------------------------------------------ abas (entrar / criar / esqueci) */
document.querySelectorAll("[data-go]").forEach((b) =>
  b.addEventListener("click", (e) => {
    e.preventDefault();
    show(b.dataset.go);
    document.querySelectorAll(".msg").forEach((m) => (m.hidden = true));
  })
);

/* ------------------------------------------------------------------ entrar */
$("#form-login")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  busy(f, true);
  const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
  busy(f, false);
  if (error) return msg(out, explain(error));
  f.reset();
  // onAuthStateChange abre "Minha conta"
});

/* ------------------------------------------------------------------ criar conta */
const regUser = $("#reg-username");
let checkTimer;
regUser?.addEventListener("input", () => {
  clearTimeout(checkTimer);
  const hint = $("#reg-username-hint");
  const name = regUser.value.trim();
  if (!name) return msg(hint, "", "info");
  if (!USERNAME_RE.test(name))
    return msg(hint, t("3 a 16 caracteres: letras, números e _", "3 to 16 characters: letters, numbers and _"), "error");
  checkTimer = setTimeout(async () => {
    const { data, error } = await sb.rpc("username_available", { name });
    if (regUser.value.trim() !== name) return;
    if (error) return msg(hint, "", "info");
    msg(hint, data ? t("✓ Apelido livre", "✓ Username available") : t("Esse apelido já está em uso.", "This username is taken."), data ? "ok" : "error");
  }, 400);
});

$("#form-register")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg.form-msg", f);
  const username = f.username.value.trim();
  const email = f.email.value.trim();
  const password = f.password.value;

  if (!USERNAME_RE.test(username))
    return msg(out, t("O apelido precisa ter 3 a 16 caracteres: letras, números e _", "The username needs 3 to 16 characters: letters, numbers and _"));
  if (password.length < 8) return msg(out, t("A senha precisa ter pelo menos 8 caracteres.", "The password needs at least 8 characters."));
  if (password !== f.password2.value) return msg(out, t("As senhas não são iguais.", "The passwords don't match."));

  busy(f, true);
  const free = await sb.rpc("username_available", { name: username });
  if (free.error || !free.data) {
    busy(f, false);
    return msg(out, free.error ? explain(free.error) : t("Esse apelido já está em uso.", "This username is taken."));
  }
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: { data: { username }, emailRedirectTo: url("account/confirmed/") },
  });
  busy(f, false);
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
  busy(f, true);
  const { error } = await sb.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: url("account/new-password/") });
  busy(f, false);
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
  if (f.password.value.length < 8) return msg(out, t("A senha precisa ter pelo menos 8 caracteres.", "The password needs at least 8 characters."));
  if (f.password.value !== f.password2.value) return msg(out, t("As senhas não são iguais.", "The passwords don't match."));
  busy(f, true);
  const { error } = await sb.auth.updateUser({ password: f.password.value });
  busy(f, false);
  if (error) return msg(out, explain(error));
  f.reset();
  show("newpass-done");
});

/* ------------------------------------------------------------------ minha conta */
let me = null; // { id, email, username, mc_name }
let beat = null;

async function loadMe(session) {
  const { data, error } = await sb.from("profiles").select("id,username,mc_name").eq("id", session.user.id).single();
  if (error) throw error;
  me = { ...data, email: session.user.email };
  $("#me-username").textContent = me.username;
  $("#me-email").textContent = me.email;
  $("#me-initial").textContent = me.username.slice(0, 1).toUpperCase();
  const mc = $("#form-mc");
  if (mc) mc.mc.value = me.mc_name || "";
}

$("#form-mc")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const out = $(".msg", f);
  const v = f.mc.value.trim();
  if (v && !MC_RE.test(v)) return msg(out, t("Nick inválido: até 16 caracteres, letras, números e _", "Invalid name: up to 16 characters, letters, numbers and _"));
  busy(f, true);
  const { error } = await sb.from("profiles").update({ mc_name: v || null }).eq("id", me.id);
  busy(f, false);
  if (error) return msg(out, explain(error));
  me.mc_name = v || null;
  msg(out, t("✓ Salvo", "✓ Saved"), "ok");
  setTimeout(() => (out.hidden = true), 2500);
});

$("#btn-logout")?.addEventListener("click", async () => {
  await heartbeat("offline");
  await sb.auth.signOut();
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
const PEER = "id,username,mc_name,presence(app,status,last_seen)";

function presenceOf(peer) {
  const now = Date.now();
  const on = (peer.presence || []).filter((p) => p.status !== "offline" && now - new Date(p.last_seen).getTime() < ONLINE_MS);
  if (!on.length) return null;
  // prefere um app de verdade a "Site"
  on.sort((a, b) => (a.app === APP) - (b.app === APP));
  return on[0];
}

function avatar(peer) {
  // Cabeça da skin do Minecraft (se tiver nick), senão a inicial.
  if (peer.mc_name)
    return `<img class="avatar" src="https://mc-heads.net/avatar/${encodeURIComponent(peer.mc_name)}/64" alt="" loading="lazy" />`;
  return `<span class="avatar letter">${esc(peer.username.slice(0, 1).toUpperCase())}</span>`;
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
      ? `<button class="btn small primary" data-accept="${fr.id}">${t("Aceitar", "Accept")}</button>
         <button class="btn small" data-remove="${fr.id}">${t("Recusar", "Decline")}</button>`
      : kind === "out"
        ? `<button class="btn small" data-remove="${fr.id}">${t("Cancelar", "Cancel")}</button>`
        : `<button class="btn small ghost" data-remove="${fr.id}" data-confirm="${esc(peer.username)}" title="Desfazer amizade / Unfriend">✕</button>`;
  return `<li class="friend">
    ${avatar(peer)}
    <div class="who"><strong>${esc(peer.username)}</strong>${peer.mc_name && peer.mc_name.toLowerCase() !== peer.username.toLowerCase() ? ` <span class="muted">(${esc(peer.mc_name)})</span>` : ""}<small>${sub}</small></div>
    <div class="acts">${actions}</div>
  </li>`;
}

async function loadFriends() {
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
  await sb.rpc("heartbeat", { app_name: APP, new_status: status }).catch(() => {});
}
function startBeat() {
  stopBeat();
  heartbeat("No site");
  beat = setInterval(() => {
    if (document.visibilityState === "visible") heartbeat("No site");
    loadFriends();
  }, 60 * 1000);
}
function stopBeat() {
  clearInterval(beat);
  beat = null;
}

/* ------------------------------------------------------------------ estado da página */
const page = document.body.dataset.page; // "account" | "confirmed" | "new-password"

async function render(event, session) {
  if (page === "new-password") {
    // O link do e-mail chega com type=recovery e cria uma sessão temporária para trocar a senha.
    if (event === "PASSWORD_RECOVERY" || session) return $("[data-view='newpass-done']:not([hidden])") || show("newpass");
    return show("newpass-expired");
  }
  if (page === "confirmed") return show(session ? "confirmed" : "confirmed-nosession");

  // página /account/
  if (!session) {
    stopBeat();
    me = null;
    if (!document.querySelector("[data-view]:not([hidden])") || $("[data-view='account']:not([hidden])") || $("[data-view='loading']:not([hidden])"))
      show("login");
    return;
  }
  try {
    await loadMe(session);
    show("account");
    await loadFriends();
    startBeat();
  } catch (err) {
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

sb.auth.onAuthStateChange((event, session) => {
  // A renovação automática do login não muda nada na tela.
  if (event === "TOKEN_REFRESHED") return;
  // Já está mostrando a conta desta pessoa: não recarrega tudo de novo.
  if (page === "account" && session && me?.id === session.user.id && event !== "USER_UPDATED") return;
  // O Supabase pede para não fazer outras chamadas dentro deste callback.
  setTimeout(() => render(event, session), 0);
});

// Melhor esforço: marca offline ao fechar a aba (o status também some sozinho em 150 s).
addEventListener("pagehide", () => heartbeat("offline"));
