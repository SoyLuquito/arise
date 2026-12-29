import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { collection, deleteDoc, doc, getDocs, orderBy, query, updateDoc }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const openId = new URLSearchParams(location.search).get("msg");
let uid = null;
let mails = [];

function render() {
  $("mailList").innerHTML = mails.length ? mails.map((m) => `
    <div class="mail-item ${m.read ? "" : "unread"}" data-mail="${m.id}">
      <div class="mail-head"><strong>${m.subject}</strong>
      ${m.read ? "" : `<span class="mail-tag">Não lido</span>`}</div>
      <small>De: ${m.from}</small>
      <div class="mail-body ${m.id === openId ? "" : "hidden"}">${(m.body || "").replace(/\n/g, "<br>")}
        <div class="mail-actions">
          <button type="button" class="btn-ghost" data-mail-delete="${m.id}">Apagar</button>
        </div>
      </div>
    </div>`).join("")
    : `<p class="card-text">Nenhuma mensagem.</p>`;
  document.querySelectorAll("[data-mail]").forEach((el) =>
    el.addEventListener("click", async (event) => {
      if (event.target.closest("[data-mail-delete]")) return;
      const mail = mails.find((m) => m.id === el.dataset.mail);
      el.querySelector(".mail-body").classList.toggle("hidden");
      if (mail && !mail.read) {
        mail.read = true;
        el.classList.remove("unread");
        el.querySelector(".mail-tag")?.remove();
        await updateDoc(doc(db, "hunters", uid, "mail", mail.id), { read: true }).catch(() => {});
      }
    }));
  document.querySelectorAll("[data-mail-delete]").forEach((btn) =>
    btn.addEventListener("click", async (event) => {
      event.stopPropagation();
      await deleteDoc(doc(db, "hunters", uid, "mail", btn.dataset.mailDelete)).catch(() => {});
      mails = mails.filter((m) => m.id !== btn.dataset.mailDelete);
      render();
    }));
}

onAuthStateChanged(auth, async (user) => {
  if (!user) { location.replace("index.html"); return; }
  uid = user.uid;
  const snap = await getDocs(query(collection(db, "hunters", uid, "mail"), orderBy("createdAt", "desc")));
  mails = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  render();
  const opened = mails.find((m) => m.id === openId);
  if (opened && !opened.read) {
    opened.read = true;
    await updateDoc(doc(db, "hunters", uid, "mail", opened.id), { read: true }).catch(() => {});
    render();
  }
});
