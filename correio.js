import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { collection, deleteDoc, doc, getDocs, orderBy, query, updateDoc }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const openId = new URLSearchParams(location.search).get("msg");
let uid = null;
let mails = [];
let selectedId = null;
let filter = "todas";
let search = "";
let confirmingDelete = false;

if (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone) {
  document.body.classList.add("standalone");
}

const esc = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function mailDate(mail) {
  const raw = mail.createdAt;
  if (!raw) return null;
  if (typeof raw.toDate === "function") return raw.toDate();
  const date = new Date(raw.seconds ? raw.seconds * 1000 : raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(mail, full = false) {
  const date = mailDate(mail);
  if (!date) return "";
  const now = new Date();
  const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86400000);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (full) {
    const day = days === 0 ? "Hoje" : days === 1 ? "Ontem"
      : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
    return `${day} às ${time}`;
  }
  if (days === 0) return time;
  if (days === 1) return "Ontem";
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
  }
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

function visibleMails() {
  const term = search.trim().toLowerCase();
  return mails.filter((m) => {
    if (filter === "nao-lidas" && m.read) return false;
    if (!term) return true;
    return [m.from, m.subject, m.body].some((field) =>
      String(field ?? "").toLowerCase().includes(term));
  });
}

function renderBadge() {
  const unread = mails.filter((m) => !m.read).length;
  const badge = $("unreadBadge");
  badge.textContent = unread;
  badge.classList.toggle("zero", unread === 0);
}

const envelopeSvg = `<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg>`;

function renderList() {
  const list = visibleMails();
  if (!mails.length) {
    $("mailList").innerHTML = `<div class="mail-state">${envelopeSvg}
      <p>Nenhuma mensagem por aqui ainda.<br>Quando o Sistema, outros caçadores ou sua guilda escreverem, aparece aqui.</p></div>`;
    return;
  }
  if (!list.length) {
    $("mailList").innerHTML = `<div class="mail-state">${envelopeSvg}
      <p>${filter === "nao-lidas" && !search
        ? "Nenhuma mensagem não lida. Caixa em dia, caçador."
        : "Nenhuma mensagem encontrada para essa busca."}</p></div>`;
    return;
  }
  $("mailList").innerHTML = list.map((m) => `
    <button type="button" class="mail-item ${m.read ? "" : "unread"} ${m.id === selectedId ? "selected" : ""}" data-mail="${esc(m.id)}">
      <span class="row">
        <span class="mail-from">${esc(m.from || "Sistema")}</span>
        ${m.read ? "" : `<span class="mail-tag">Não lido</span>`}
        <span class="mail-date">${esc(formatDate(m))}</span>
      </span>
      <span class="mail-subject">${esc(m.subject || "Sem assunto")}</span>
      <span class="mail-preview">${esc(String(m.body ?? "").replace(/\s+/g, " ").trim())}</span>
    </button>`).join("");
  document.querySelectorAll("[data-mail]").forEach((el) =>
    el.addEventListener("click", () => openMail(el.dataset.mail)));
}

function renderReader() {
  const mail = mails.find((m) => m.id === selectedId);
  if (!mail) {
    $("mailReader").innerHTML = `<div class="reader-empty">${envelopeSvg}
      <p>Selecione uma mensagem para ler.</p></div>`;
    return;
  }
  const initial = esc(String(mail.from || "S").trim().charAt(0).toUpperCase() || "S");
  $("mailReader").innerHTML = `
    <button type="button" class="btn-ghost back-btn reader-back" id="readerBack">
      <svg viewBox="0 0 24 24"><path d="m14 6-6 6 6 6"/></svg> Mensagens
    </button>
    <div class="reader-head">
      <span class="reader-avatar">${initial}</span>
      <div class="reader-meta">
        <h2 class="reader-subject">${esc(mail.subject || "Sem assunto")}</h2>
        <div class="reader-from">De <strong>${esc(mail.from || "Sistema")}</strong> · ${esc(formatDate(mail, true))}</div>
      </div>
    </div>
    <div class="reader-body">${esc(mail.body ?? "")}</div>
    <div class="reader-actions" id="readerActions">
      ${confirmingDelete ? `
        <div class="confirm-bar" style="flex:1">
          <span>Apagar esta mensagem de vez?</span>
          <span class="spacer"></span>
          <div class="confirm-buttons">
            <button type="button" class="btn-ghost" id="deleteCancel">Cancelar</button>
            <button type="button" class="btn-danger" id="deleteConfirm">Apagar</button>
          </div>
        </div>` : `
        <button type="button" class="btn-danger" id="deleteStart">
          <svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 7"/></svg>
          Apagar mensagem
        </button>`}
    </div>`;
  $("readerBack")?.addEventListener("click", closeReader);
  $("deleteStart")?.addEventListener("click", () => { confirmingDelete = true; renderReader(); });
  $("deleteCancel")?.addEventListener("click", () => { confirmingDelete = false; renderReader(); });
  $("deleteConfirm")?.addEventListener("click", deleteSelected);
}

function render() {
  renderBadge();
  renderList();
  renderReader();
}

async function openMail(id) {
  selectedId = id;
  confirmingDelete = false;
  document.body.classList.add("reading");
  const mail = mails.find((m) => m.id === id);
  render();
  if (mail && !mail.read) {
    mail.read = true;
    render();
    await updateDoc(doc(db, "hunters", uid, "mail", mail.id), { read: true }).catch(() => {});
  }
}

function closeReader() {
  document.body.classList.remove("reading");
}

async function deleteSelected() {
  const mail = mails.find((m) => m.id === selectedId);
  if (!mail) return;
  await deleteDoc(doc(db, "hunters", uid, "mail", mail.id)).catch(() => {});
  mails = mails.filter((m) => m.id !== mail.id);
  selectedId = null;
  confirmingDelete = false;
  closeReader();
  render();
}

$("mailSearch").addEventListener("input", (event) => {
  search = event.target.value;
  renderList();
});
document.querySelectorAll("[data-filter]").forEach((tab) =>
  tab.addEventListener("click", () => {
    filter = tab.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((t) =>
      t.classList.toggle("active", t === tab));
    renderList();
  }));

onAuthStateChanged(auth, async (user) => {
  if (!user) { location.replace("index.html"); return; }
  uid = user.uid;
  try {
    const snap = await getDocs(query(collection(db, "hunters", uid, "mail"), orderBy("createdAt", "desc")));
    mails = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    $("mailList").innerHTML = `<div class="mail-state">${envelopeSvg}
      <p>Não foi possível carregar o correio agora. Recarregue a página para tentar de novo.</p></div>`;
    return;
  }
  render();
  if (openId && mails.some((m) => m.id === openId)) openMail(openId);
});

document.querySelectorAll("[data-go]").forEach((b) =>
  b.addEventListener("click", () => {
    const sec = b.dataset.go;
    if (sec === "correio") return;
    location.href = `menu.html#${sec}`;
  }));
for (const [toggle, menuId] of [["perfilToggle","perfilMenu"],["socialToggle","socialMenu"]]) {
  document.getElementById(toggle)?.addEventListener("click", (e) => {
    e.stopPropagation();
    document.getElementById(menuId)?.classList.toggle("hidden");
  });
}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".bottomnav-group"))
    document.querySelectorAll(".perfil-menu").forEach((m) => m.classList.add("hidden"));
});
