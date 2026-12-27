// Arise — acesso (login/cadastro). A base do Firebase vive em firebase.js.
import { auth, googleProvider, friendlyAuthError } from "./firebase.js";
import { validateNickname } from "./game-data.js";
import {
  onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signInWithPopup,
  updateProfile, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const $ = (id) => document.getElementById(id);
const form = $("authForm");
const loginTab = $("loginTab");
const registerTab = $("registerTab");
const tabs = document.querySelector(".auth-tabs");
const nicknameGroup = $("nicknameGroup");
const confirmGroup = $("confirmGroup");
const nicknameInput = $("nickname");
const emailInput = $("email");
const passwordInput = $("password");
const confirmInput = $("confirmPassword");
const submitButton = $("submitButton");
const submitLabel = $("submitLabel");
const formError = $("formError");
let mode = "login";
let toastTimer;
let modalResolver = null;
let entering = false;

function goToGame() {
  if (entering) return;
  entering = true;
  submitLabel.textContent = "Abrindo o portal...";
  window.location.replace("menu.html");
}

function setMode(nextMode) {
  mode = nextMode;
  const registering = mode === "register";
  loginTab.classList.toggle("active", !registering);
  registerTab.classList.toggle("active", registering);
  loginTab.setAttribute("aria-selected", String(!registering));
  registerTab.setAttribute("aria-selected", String(registering));
  tabs.classList.toggle("register", registering);
  nicknameGroup.classList.toggle("visible", registering);
  confirmGroup.classList.toggle("visible", registering);
  nicknameInput.required = registering;
  confirmInput.required = registering;
  passwordInput.autocomplete = registering ? "new-password" : "current-password";
  $("panelKicker").textContent = registering ? "[ Novo despertar detectado ]" : "[ Acesso ao Sistema ]";
  $("formTitle").innerHTML = registering ? 'Crie seu <span>caçador.</span>' : 'Entre no <span>portal.</span>';
  $("formSubtitle").textContent = registering
    ? "Seu nome será lembrado pelo Sistema."
    : "Retome sua jornada, caçador.";
  submitLabel.textContent = registering ? "Criar personagem" : "Entrar no Sistema";
  formError.textContent = "";
}

function showModal(title, message, okText = "Entendi") {
  $("modalTitle").textContent = title;
  $("modalMessage").textContent = message;
  $("modalOk").textContent = okText;
  $("modalBackdrop").classList.add("open");
  $("modalBackdrop").setAttribute("aria-hidden", "false");
  $("modalOk").focus();
  return new Promise((resolve) => { modalResolver = resolve; });
}
function closeModal() {
  $("modalBackdrop").classList.remove("open");
  $("modalBackdrop").setAttribute("aria-hidden", "true");
  if (modalResolver) { modalResolver(); modalResolver = null; }
}
function showToast(message) {
  $("toastMessage").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3400);
}
function setLoading(loading) {
  submitButton.disabled = loading;
  $("googleButton").disabled = loading;
  if (!entering) {
    submitLabel.textContent = loading
      ? "Conectando..."
      : (mode === "register" ? "Criar personagem" : "Entrar no Sistema");
  }
}

loginTab.addEventListener("click", () => setMode("login"));
registerTab.addEventListener("click", () => setMode("register"));

document.querySelectorAll(".password-toggle").forEach((button) => {
  button.addEventListener("click", () => {
    const input = $(button.dataset.target);
    const revealing = input.type === "password";
    input.type = revealing ? "text" : "password";
    button.setAttribute("aria-label", revealing ? "Esconder senha" : "Mostrar senha");
  });
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  formError.textContent = "";
  const email = emailInput.value.trim();
  const password = passwordInput.value;
  if (!email || !password) { formError.textContent = "Preencha seu e-mail e sua senha."; return; }

  if (mode === "register") {
    const nicknameError = validateNickname(nicknameInput.value);
    if (nicknameError) { formError.textContent = nicknameError; nicknameInput.focus(); return; }
    if (password.length < 6) { formError.textContent = "A senha precisa ter pelo menos 6 caracteres."; passwordInput.focus(); return; }
    if (password !== confirmInput.value) { formError.textContent = "As senhas não coincidem."; confirmInput.focus(); return; }
  }

  setLoading(true);
  try {
    if (mode === "register") {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      // O nickname definitivo (único) é confirmado na criação do caçador;
      // aqui ele só pré-preenche aquela tela.
      await updateProfile(credential.user, { displayName: nicknameInput.value.trim() }).catch(() => {});
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
    goToGame();
  } catch (error) {
    formError.textContent = friendlyAuthError(error);
    setLoading(false);
  }
});

$("googleButton").addEventListener("click", async () => {
  formError.textContent = "";
  setLoading(true);
  try {
    await signInWithPopup(auth, googleProvider);
    goToGame();
  } catch (error) {
    formError.textContent = friendlyAuthError(error);
    setLoading(false);
  }
});

$("forgotPassword").addEventListener("click", async () => {
  const email = emailInput.value.trim();
  if (!email) {
    await showModal("Recuperar acesso", "Informe seu e-mail no campo acima. Enviaremos um link de redefinição se houver uma conta associada.");
    emailInput.focus();
    return;
  }
  try {
    await sendPasswordResetEmail(auth, email);
    await showModal("Verifique seu e-mail", "Se existir uma conta associada a esse endereço, você receberá um link para redefinir sua senha.");
  } catch (error) {
    await showModal("Não foi possível enviar", friendlyAuthError(error));
  }
});

$("modalClose").addEventListener("click", closeModal);
$("modalOk").addEventListener("click", closeModal);
$("modalBackdrop").addEventListener("click", (event) => { if (event.target === $("modalBackdrop")) closeModal(); });
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && $("modalBackdrop").classList.contains("open")) closeModal();
});
["termsLink", "privacyLink"].forEach((id) => $(id).addEventListener("click", (event) => {
  event.preventDefault();
  showModal(
    id === "termsLink" ? "Termos de Uso" : "Política de Privacidade",
    "Este conteúdo ainda será publicado. Antes do lançamento, adicionaremos aqui os documentos oficiais do Arise."
  );
}));

// Sessão ativa entra direto no jogo. Para trocar de conta, o jogador
// usa "Sair" na tela principal.
onAuthStateChanged(auth, (user) => {
  if (user) {
    showToast(`Sessão detectada. Bem-vindo de volta, ${user.displayName || "caçador"}.`);
    goToGame();
  }
});

function createEmbers() {
  const field = $("emberField");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const count = window.innerWidth < 600 ? 20 : 36;
  for (let i = 0; i < count; i++) {
    const ember = document.createElement("i");
    ember.className = "ember";
    ember.style.left = `${Math.random() * 100}%`;
    ember.style.setProperty("--duration", `${9 + Math.random() * 12}s`);
    ember.style.setProperty("--delay", `${-Math.random() * 20}s`);
    ember.style.setProperty("--drift", `${-50 + Math.random() * 100}px`);
    ember.style.width = ember.style.height = `${1 + Math.random() * 2}px`;
    field.appendChild(ember);
  }
}
createEmbers();
