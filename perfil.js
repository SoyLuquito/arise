// Arise — perfil da conta: dados do caçador, senha, nickname e exclusão.
// O caçador vive em hunters/{uid}; o nickname único fica reservado em
// nicknames/{nicknameLower}. Trocar de nickname move a reserva na mesma
// transação e libera o nome antigo.
import { auth, db, googleProvider, friendlyAuthError, friendlyFirestoreError } from "./firebase.js";
import { aptitudeById, rankColor, validateNickname, NATURES } from "./game-data.js";
import {
  onAuthStateChanged, EmailAuthProvider, reauthenticateWithCredential,
  reauthenticateWithPopup, updatePassword, updateProfile, deleteUser
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  collection, deleteDoc, doc, getDoc, getDocs, runTransaction,
  serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
if (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone) {
  document.body.classList.add("standalone");
}

let currentUser = null;
let hunter = null;
let pendingNickname = null;
let toastTimer;

const esc = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function showToast(message) {
  $("toastMessage").textContent = message;
  $("toast").style.fontSize = message.length > 42 ? "10px" : message.length > 32 ? "11px" : "";
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3200);
}

function feedback(id, message, type = "error") {
  const el = $(id);
  el.textContent = message || "";
  el.className = `form-feedback ${message ? type : ""}`;
}

function setBusy(button, busy, busyLabel) {
  if (!button) return;
  if (busy) {
    button.dataset.label = button.innerHTML;
    button.innerHTML = esc(busyLabel);
    button.disabled = true;
  } else {
    if (button.dataset.label) button.innerHTML = button.dataset.label;
    button.disabled = false;
  }
}

const hasPassword = () =>
  (currentUser?.providerData || []).some((p) => p.providerId === "password");
const hasGoogle = () =>
  (currentUser?.providerData || []).some((p) => p.providerId === "google.com");

function formatCreated() {
  const raw = hunter?.createdAt;
  let date = null;
  if (raw && typeof raw.toDate === "function") date = raw.toDate();
  else if (raw?.seconds) date = new Date(raw.seconds * 1000);
  else if (currentUser?.metadata?.creationTime) date = new Date(currentUser.metadata.creationTime);
  if (!date || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

function renderProfile() {
  const nickname = hunter?.nickname || currentUser.displayName || "Caçador";
  $("hunterAvatar").textContent = nickname.trim().charAt(0).toUpperCase() || "?";
  $("hunterNickname").textContent = nickname;

  if (hunter) {
    const aptitude = aptitudeById(hunter.aptitude);
    $("hunterClass").textContent = aptitude.name;
    const icon = $("hunterClassIcon");
    icon.src = aptitude.icon;
    icon.classList.remove("hidden");
    const rank = hunter.rank || "E";
    $("hunterRank").textContent = rank;
    $("hunterRank").style.color = rankColor(rank);
    $("dataLevel").textContent = `Nv. ${hunter.level || 1}`;
    const nature = NATURES.find((n) => n.id === hunter.nature);
    if (nature) {
      $("dataNature").textContent = nature.name;
      $("dataNature").style.color = nature.color;
      $("dataNatureRow").classList.remove("hidden");
    }
    $("newNickname").value = hunter.nickname;
  } else {
    $("hunterClass").textContent = "Sem caçador ainda";
    $("hunterRank").textContent = "—";
    $("dataLevel").textContent = "—";
    $("noHunterNote").classList.remove("hidden");
    $("newNickname").disabled = true;
    $("nicknameCheck").disabled = true;
    $("deleteConfirmLabel").textContent = "Digite seu e-mail para confirmar";
    $("deleteConfirmName").placeholder = "Seu e-mail exato";
  }

  $("dataEmail").textContent = currentUser.email || "—";
  $("dataProvider").textContent = hasPassword() && hasGoogle()
    ? "E-mail e senha + Google"
    : hasGoogle() ? "Conta do Google" : "E-mail e senha";
  $("dataCreated").textContent = formatCreated();

  // Senha: quem entra só com Google não tem senha do Arise.
  if (!hasPassword()) {
    $("passwordForm").classList.add("hidden");
    $("googlePasswordNote").classList.remove("hidden");
    $("deletePasswordGroup").classList.add("hidden");
    $("googleDeleteNote").classList.remove("hidden");
  }

  $("profileLoading").classList.add("hidden");
  $("profileLayout").classList.remove("hidden");
}

// ---------- Mudar nickname ----------

let nicknameCheckTimer;
$("newNickname").addEventListener("input", () => {
  pendingNickname = null;
  $("nicknameConfirm").classList.add("hidden");
  feedback("nicknameFeedback", "");
  const hint = $("nicknameHint");
  const name = $("newNickname").value.trim();
  clearTimeout(nicknameCheckTimer);
  if (!hunter || !name || name.toLowerCase() === hunter.nicknameLower) {
    hint.textContent = name && hunter && name.toLowerCase() === hunter.nicknameLower
      ? "Esse já é o seu nickname."
      : "De 3 a 20 caracteres: letras, números, espaços, hífen ou underline.";
    hint.className = "field-hint";
    return;
  }
  const error = validateNickname(name);
  if (error) {
    hint.textContent = error;
    hint.className = "field-hint taken";
    return;
  }
  hint.textContent = "Conferindo disponibilidade...";
  hint.className = "field-hint";
  nicknameCheckTimer = setTimeout(async () => {
    try {
      const snap = await getDoc(doc(db, "nicknames", name.toLowerCase()));
      if ($("newNickname").value.trim() !== name) return;
      if (snap.exists() && snap.data().uid !== currentUser.uid) {
        hint.textContent = "Esse nickname já pertence a outro caçador.";
        hint.className = "field-hint taken";
      } else {
        hint.textContent = "Nickname livre. Pode trocar.";
        hint.className = "field-hint ok";
      }
    } catch {
      hint.textContent = "Não deu para conferir agora; a troca confirma na hora de aplicar.";
      hint.className = "field-hint";
    }
  }, 450);
});

$("nicknameCheck").addEventListener("click", async () => {
  feedback("nicknameFeedback", "");
  if (!hunter) return;
  const name = $("newNickname").value.trim();
  const error = validateNickname(name);
  if (error) { feedback("nicknameFeedback", error); $("newNickname").focus(); return; }
  if (name === hunter.nickname) {
    feedback("nicknameFeedback", "Esse já é o seu nickname. Escreva um nome diferente para trocar.");
    return;
  }
  const button = $("nicknameCheck");
  setBusy(button, true, "Conferindo...");
  try {
    // Só maiúsculas/minúsculas mudam: a reserva é a mesma, não precisa conferir.
    if (name.toLowerCase() !== hunter.nicknameLower) {
      const snap = await getDoc(doc(db, "nicknames", name.toLowerCase()));
      if (snap.exists() && snap.data().uid !== currentUser.uid) {
        feedback("nicknameFeedback", "Esse nickname já pertence a outro caçador. Escolha outro nome.");
        return;
      }
    }
    pendingNickname = name;
    $("nicknameConfirmText").innerHTML =
      `Você tem certeza?<br>Trocar <strong>${esc(hunter.nickname)}</strong> por <strong>${esc(name)}</strong>?` +
      (name.toLowerCase() !== hunter.nicknameLower
        ? `<br>O nickname antigo fica livre para outro caçador usar.`
        : "");
    $("nicknameConfirm").classList.remove("hidden");
    $("nicknameConfirm").scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (err) {
    feedback("nicknameFeedback", friendlyFirestoreError(err));
  } finally {
    setBusy(button, false);
  }
});

$("nicknameCancel").addEventListener("click", () => {
  pendingNickname = null;
  $("nicknameConfirm").classList.add("hidden");
});

$("nicknameApply").addEventListener("click", async () => {
  if (!hunter || !pendingNickname) return;
  const name = pendingNickname;
  const newLower = name.toLowerCase();
  const oldLower = hunter.nicknameLower;
  const button = $("nicknameApply");
  setBusy(button, true, "Trocando...");
  feedback("nicknameFeedback", "");
  try {
    const hunterRef = doc(db, "hunters", currentUser.uid);
    const newRef = doc(db, "nicknames", newLower);
    const oldRef = doc(db, "nicknames", oldLower);
    await runTransaction(db, async (transaction) => {
      const [newSnap, oldSnap] = await Promise.all([
        transaction.get(newRef),
        newLower === oldLower ? Promise.resolve(null) : transaction.get(oldRef)
      ]);
      if (newSnap.exists() && newSnap.data().uid !== currentUser.uid) {
        throw { code: "arise/nickname-taken" };
      }
      transaction.set(newRef, { uid: currentUser.uid, nickname: name });
      transaction.update(hunterRef, {
        nickname: name, nicknameLower: newLower, updatedAt: serverTimestamp()
      });
      if (oldSnap && oldSnap.exists() && oldSnap.data().uid === currentUser.uid) {
        transaction.delete(oldRef);
      }
    });
    hunter.nickname = name;
    hunter.nicknameLower = newLower;
    pendingNickname = null;
    $("nicknameConfirm").classList.add("hidden");
    $("nicknameHint").textContent = "De 3 a 20 caracteres: letras, números, espaços, hífen ou underline.";
    $("nicknameHint").className = "field-hint";
    renderProfile();
    feedback("nicknameFeedback", `Pronto: agora você é ${name}.`, "success");
    showToast(`Nickname trocado para ${name}.`);
    updateProfile(currentUser, { displayName: name }).catch(() => {});
  } catch (err) {
    feedback("nicknameFeedback", err?.code === "arise/nickname-taken"
      ? "Esse nickname acabou de ser pego por outro caçador. Escolha outro nome."
      : friendlyFirestoreError(err));
  } finally {
    setBusy(button, false);
  }
});

// ---------- Alterar senha ----------

document.querySelectorAll("[data-eye]").forEach((button) =>
  button.addEventListener("click", () => {
    const input = $(button.dataset.eye);
    input.type = input.type === "password" ? "text" : "password";
    input.focus();
  }));

$("passwordForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  feedback("passwordFeedback", "");
  const current = $("currentPassword").value;
  const next = $("newPassword").value;
  const confirm = $("confirmPassword").value;
  if (!current) { feedback("passwordFeedback", "Digite sua senha atual."); $("currentPassword").focus(); return; }
  if (next.length < 6) { feedback("passwordFeedback", "A nova senha precisa ter pelo menos 6 caracteres."); $("newPassword").focus(); return; }
  if (next !== confirm) { feedback("passwordFeedback", "A confirmação não bate com a nova senha."); $("confirmPassword").focus(); return; }
  if (next === current) { feedback("passwordFeedback", "A nova senha é igual à atual. Escolha outra."); $("newPassword").focus(); return; }

  const button = $("passwordSubmit");
  setBusy(button, true, "Alterando...");
  try {
    const credential = EmailAuthProvider.credential(currentUser.email, current);
    await reauthenticateWithCredential(currentUser, credential);
    await updatePassword(currentUser, next);
    $("currentPassword").value = "";
    $("newPassword").value = "";
    $("confirmPassword").value = "";
    feedback("passwordFeedback", "Senha alterada. Use a nova senha no próximo acesso.", "success");
    showToast("Senha alterada.");
  } catch (err) {
    feedback("passwordFeedback", friendlyAuthError(err));
  } finally {
    setBusy(button, false);
  }
});

// ---------- Excluir conta ----------

async function reauthenticateForDelete() {
  if (hasPassword()) {
    const password = $("deletePassword").value;
    if (!password) throw { code: "arise/password-required" };
    const credential = EmailAuthProvider.credential(currentUser.email, password);
    await reauthenticateWithCredential(currentUser, credential);
  } else {
    await reauthenticateWithPopup(currentUser, googleProvider);
  }
}

$("deleteAccountButton").addEventListener("click", async () => {
  feedback("deleteFeedback", "");
  const typed = $("deleteConfirmName").value.trim();
  const expected = hunter ? hunter.nickname : currentUser.email;
  if (!typed || typed.toLowerCase() !== String(expected).toLowerCase()) {
    feedback("deleteFeedback", hunter
      ? "Digite seu nickname exato para confirmar a exclusão."
      : "Digite seu e-mail exato para confirmar a exclusão.");
    $("deleteConfirmName").focus();
    return;
  }

  const button = $("deleteAccountButton");
  setBusy(button, true, "Excluindo...");
  try {
    await reauthenticateForDelete();

    // Apaga os dados enquanto a conta ainda existe (as regras pedem o dono
    // logado); a conta do Auth é a última a sair.
    const mailSnap = await getDocs(collection(db, "hunters", currentUser.uid, "mail"));
    for (let i = 0; i < mailSnap.docs.length; i += 400) {
      const batch = writeBatch(db);
      mailSnap.docs.slice(i, i + 400).forEach((mailDoc) => batch.delete(mailDoc.ref));
      await batch.commit();
    }
    if (hunter?.nicknameLower) {
      await deleteDoc(doc(db, "nicknames", hunter.nicknameLower)).catch(() => {});
    }
    if (hunter) {
      await deleteDoc(doc(db, "hunters", currentUser.uid));
    }
    localStorage.removeItem(`arise_hunter_${currentUser.uid}`);
    await deleteUser(currentUser);
    window.location.replace("index.html");
  } catch (err) {
    setBusy(button, false);
    if (err?.code === "arise/password-required") {
      feedback("deleteFeedback", "Digite sua senha para confirmar a exclusão.");
      $("deletePassword").focus();
    } else if (String(err?.code || "").startsWith("auth/")) {
      feedback("deleteFeedback", friendlyAuthError(err));
    } else {
      feedback("deleteFeedback", friendlyFirestoreError(err));
    }
  }
});

// ---------- Menu rápido (mesmo padrão do correio) ----------

document.querySelectorAll("[data-go]").forEach((b) =>
  b.addEventListener("click", () => {
    const sec = b.dataset.go;
    if (sec === "correio") { location.href = "correio.html"; return; }
    location.href = `menu.html#${sec}`;
  }));
for (const [toggle, menuId] of [["perfilToggle", "perfilMenu"], ["socialToggle", "socialMenu"]]) {
  document.getElementById(toggle)?.addEventListener("click", (e) => {
    e.stopPropagation();
    const menu = document.getElementById(menuId);
    const open = menu.classList.toggle("hidden") === false;
    document.getElementById(toggle).setAttribute("aria-expanded", String(open));
    document.querySelectorAll(".perfil-menu").forEach((m) => {
      if (m !== menu) m.classList.add("hidden");
    });
  });
}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".bottomnav-group"))
    document.querySelectorAll(".perfil-menu").forEach((m) => m.classList.add("hidden"));
});

// ---------- Carregamento ----------

onAuthStateChanged(auth, async (user) => {
  if (!user) { location.replace("index.html"); return; }
  currentUser = user;
  try {
    const snap = await getDoc(doc(db, "hunters", user.uid));
    hunter = snap.exists() ? snap.data() : null;
    if (hunter && !hunter.nicknameLower && hunter.nickname) {
      hunter.nicknameLower = hunter.nickname.trim().toLowerCase();
    }
  } catch {
    hunter = null;
    $("profileLoading").innerHTML =
      `<p>Não foi possível ler sua ficha agora. Recarregue a página para tentar de novo.</p>`;
    return;
  }
  renderProfile();
});
