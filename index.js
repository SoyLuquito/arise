// Arise — acesso (login/cadastro). A base do Firebase vive em firebase.js.
import { auth, googleProvider, friendlyAuthError } from "./firebase.js";
import {
  onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signInWithPopup,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const $ = (id) => document.getElementById(id);
const form = $("authForm");
const loginTab = $("loginTab");
const registerTab = $("registerTab");
const tabs = document.querySelector(".auth-tabs");
const confirmGroup = $("confirmGroup");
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
  confirmGroup.classList.toggle("visible", registering);
  confirmInput.required = registering;
  passwordInput.autocomplete = registering ? "new-password" : "current-password";
  $("panelKicker").textContent = registering ? "Novo caçador" : "Sistema";
  $("formTitle").innerHTML = registering ? 'Crie seu <span>caçador.</span>' : 'Entre no <span>portal.</span>';
  $("formSubtitle").textContent = registering
    ? "Depois você cria seu caçador."
    : "Continue de onde parou.";
  submitLabel.textContent = registering ? "Criar conta" : "Entrar no Sistema";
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
  $("toast").style.fontSize = message.length > 42 ? "10px" : message.length > 32 ? "11px" : "";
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
    button.innerHTML = revealing
      ? '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6.1 0 9.5 6 9.5 6a17.6 17.6 0 0 1-3 3.7M6.6 7.2A16.9 16.9 0 0 0 2.5 12s3.4 6 9.5 6c1.5 0 2.9-.3 4.1-.9M9.9 9.9a2.5 2.5 0 0 0 3.5 3.5"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>';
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
    if (password.length < 6) { formError.textContent = "A senha precisa ter pelo menos 6 caracteres."; passwordInput.focus(); return; }
    if (password !== confirmInput.value) { formError.textContent = "As senhas não coincidem."; confirmInput.focus(); return; }
  }

  setLoading(true);
  try {
    if (mode === "register") {
      // O nickname é escolhido na criação do caçador, logo após o cadastro.
      await createUserWithEmailAndPassword(auth, email, password);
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
    showToast(`Bem-vindo de volta, ${user.displayName || "caçador"}.`);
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

