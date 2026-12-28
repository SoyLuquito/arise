// Arise — base compartilhada do Firebase.
// Todas as páginas (index, menu e as próximas) importam daqui,
// para a configuração existir em um único lugar.
//
// A configuração web do Firebase é pública por definição; o que protege
// os dados do jogo são as Security Rules (ver firestore.rules) e, no
// lançamento, o App Check.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-analytics.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDbgKRhBUxM9Jf74t9WJxJawRpg2pigRDA",
  authDomain: "arise-855ae.firebaseapp.com",
  projectId: "arise-855ae",
  storageBucket: "arise-855ae.firebasestorage.app",
  messagingSenderId: "835666707342",
  appId: "1:835666707342:web:047cf4dc6eccd4e9275adf",
  measurementId: "G-5W75W2D9PP"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

isSupported()
  .then((supported) => { if (supported) getAnalytics(app); })
  .catch(() => {});

// Mensagens de erro amigáveis, no tom do Sistema.
export function friendlyAuthError(error) {
  const messages = {
    "auth/invalid-email": "O e-mail informado não parece válido.",
    "auth/user-disabled": "Esta conta está desativada. Entre em contato com o suporte.",
    "auth/user-not-found": "Não encontramos uma conta com esse e-mail.",
    "auth/wrong-password": "Senha incorreta. Confira os dados e tente novamente.",
    "auth/invalid-credential": "E-mail ou senha incorretos. Confira seus dados.",
    "auth/email-already-in-use": "Este e-mail já possui uma conta. Tente entrar.",
    "auth/weak-password": "Sua senha precisa ter pelo menos 6 caracteres.",
    "auth/popup-closed-by-user": "A janela de autenticação foi fechada antes da conclusão.",
    "auth/popup-blocked": "O navegador bloqueou a janela de acesso. Permita pop-ups para este site e tente novamente.",
    "auth/account-exists-with-different-credential": "Este e-mail já está associado a outro método de acesso.",
    "auth/network-request-failed": "Falha de conexão. Verifique sua internet e tente novamente.",
    "auth/too-many-requests": "Muitas tentativas em sequência. Aguarde um pouco e tente novamente.",
    "auth/operation-not-allowed": "Este método de autenticação ainda não está habilitado no Firebase (Authentication → Sign-in method)."
  };
  return messages[error?.code] || "Não foi possível concluir a operação. Tente novamente em instantes.";
}

export function friendlyFirestoreError(error) {
  const messages = {
    "permission-denied": "O Firestore recusou o acesso. Confira se o banco foi criado e se as regras de firestore.rules foram publicadas.",
    "unavailable": "Sem conexão com o Firestore agora. Verifique sua internet e tente novamente.",
    "failed-precondition": "O Firestore ainda não está pronto neste projeto. Crie o banco no console do Firebase (Firestore Database → Criar banco de dados).",
    "arise/firestore-timeout": "O Firestore não respondeu. Confira se o banco foi criado no console do Firebase (Firestore Database → Criar banco de dados) e se as regras foram publicadas.",
    "not-found": "O Firestore ainda não foi criado neste projeto. Crie o banco no console do Firebase (Firestore Database → Criar banco de dados)."
  };
  return messages[error?.code] || "Não foi possível falar com o banco de dados do jogo. Tente novamente em instantes.";
}
