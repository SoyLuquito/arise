// Arise — criação do caçador (primeiro acesso) e tela principal.
// O caçador vive em hunters/{uid} no Firestore, com o nickname reservado
// em nicknames/{nicknameLower} na mesma transação (unicidade de verdade).
// Se o Firestore ainda não estiver ativo, o jogador pode testar em modo
// local e sincronizar depois — sem perder o personagem criado.
import { auth, db, friendlyFirestoreError } from "./firebase.js";
import {
  APTITUDES, ATTRIBUTES, EQUIP_SLOTS, ITEM_CATALOG, ITEM_CATEGORIES, aptitudeById,
  baseAttributes, critChance, damageBonusPct, derivedStats, dodgeChance, masteryLevel, masteryProgress,
  gainXp, newHunter, regenPerTick, rollSkillDamage, applyDefense, skillDps,
  rankColor, validateNickname,
  xpForNextLevel, NATURES, creatureXp
} from "./game-data.js";
import { onAuthStateChanged, signOut, updateProfile }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, runTransaction, serverTimestamp, updateDoc }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
if (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone) {
  document.body.classList.add("standalone");
}
let currentUser = null;
let currentHunter = null;
let selectedAptitude = "lutador";
let toastTimer;

function showToast(message) {
  $("toastMessage").textContent = message;
  $("toast").style.fontSize = message.length > 42 ? "10px" : message.length > 32 ? "11px" : "";
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3600);
}
function showScreen(id) {
  ["loadingScreen", "creationScreen", "dashboardScreen"].forEach((screen) =>
    $(screen).classList.toggle("hidden", screen !== id));
  window.scrollTo({ top: 0 });
}
function localKey(uid) { return `arise_hunter_${uid}`; }
function loadLocalHunter(uid) {
  try { return JSON.parse(localStorage.getItem(localKey(uid))); } catch { return null; }
}
function saveLocalHunter(hunter) {
  localStorage.setItem(localKey(hunter.uid),
    JSON.stringify({ ...hunter, savedAtLocal: Date.now() }));
}
// Firestore não criado faz o SDK tentar para sempre; o timeout destrava a tela.
function withTimeout(promise, ms = 7000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => {
      const error = new Error("Firestore demorou demais para responder.");
      error.code = "arise/firestore-timeout";
      reject(error);
    }, ms))
  ]);
}


// Tag de Rank: único lugar onde colchetes aparecem, sempre na cor do Rank.
function rankTag(rank) {
  const id = rank === "F" ? "E" : (rank || "E");
  return `<span class="rank-tag" style="color:${rankColor(id)}">${id}</span>`;
}
// Fichas criadas antes da mudança de Rank/slots são corrigidas na leitura.
function normalizeHunter(hunter) {
  if (hunter.attributes) gainXp(hunter, 0); // XP acima do limiar vira nível
  if (!hunter) return hunter;
  const slotMap = { "mao-principal": "arma1", "mao-secundaria": "arma2" };
  hunter.inventory = (hunter.inventory || []).map((item) => {
    const base = ITEM_CATALOG[item.id] || {};
    return {
      ...base, ...item,
      image: item.image || base.image || null,
      skills: base.skills || item.skills || [],
      defense: base.defense ?? item.defense,
      weaponCategory: item.weaponCategory || base.weaponCategory || null,
      damage: base.damage || item.damage,
      rank: item.rank === "F" ? "E" : (item.rank || "E"),
      slot: slotMap[item.slot] || item.slot || null,
      category: item.category || base.category ||
        (item.type === "escudo" ? "armaduras" : "armas")
    };
  });
  // Maestria é do caçador, por tipo de arma: trocar de espada mantém.
  hunter.mastery = hunter.mastery || {};
  return hunter;
}
function masteryOf(item) {
  if (!item.weaponCategory) return null;
  const entry = currentHunter.mastery?.[item.weaponCategory] || { uses: 0 };
  return { uses: entry.uses || 0, ...masteryProgress(entry.uses || 0) };
}
// Cada habilidade de arma usada conta 1 uso na maestria daquele tipo.
async function registerWeaponUse(item) {
  if (!item?.weaponCategory) return;
  currentHunter.mastery = currentHunter.mastery || {};
  const entry = currentHunter.mastery[item.weaponCategory] || { uses: 0 };
  const before = masteryLevel(entry.uses || 0);
  entry.uses = (entry.uses || 0) + 1;
  entry.level = masteryLevel(entry.uses);
  currentHunter.mastery[item.weaponCategory] = entry;
  const leveledUp = entry.level > before;
  if (currentHunter.localOnly) { saveLocalHunter(currentHunter); return; }
  try {
    await updateDoc(doc(db, "hunters", currentHunter.uid), stripUndefined({
      mastery: currentHunter.mastery, inventory: currentHunter.inventory, nature: currentHunter.nature || null, tutorialPotionGiven: !!currentHunter.tutorialPotionGiven, updatedAt: serverTimestamp()
    }));
  } catch { /* o uso fica na memória e salva na próxima escrita */ }
  return { level: entry.level, uses: entry.uses, leveledUp };
}
async function persistInventory() {
  if (currentHunter.localOnly) { saveLocalHunter(currentHunter); return; }
  try {
    await updateDoc(doc(db, "hunters", currentHunter.uid), stripUndefined({
      inventory: currentHunter.inventory, updatedAt: serverTimestamp()
    }));
  } catch { showToast("Não foi possível salvar agora."); }
}

/* ---------- Criação do caçador ---------- */
function selectedClassIndex() {
  return Math.max(0, APTITUDES.findIndex((a) => a.id === selectedAptitude));
}
function isMobileCarousel() {
  return window.matchMedia("(max-width: 820px)").matches;
}
function renderAptitudeGrid() {
  $("aptitudeGrid").innerHTML = APTITUDES.map((aptitude) => `
    <button type="button" class="aptitude-card ${aptitude.id === selectedAptitude ? "selected" : ""}"
      style="--card-accent:${aptitude.color}" data-aptitude="${aptitude.id}"
      role="radio" aria-checked="${aptitude.id === selectedAptitude}">
      <span class="aptitude-head">
        <img class="aptitude-icon" src="${aptitude.icon}" alt="" aria-hidden="true">
        <strong>${aptitude.name}</strong>
      </span>
      <p>${aptitude.description}</p>
      <span class="aptitude-bonus">${Object.entries(aptitude.bonus).map(([key, value]) => {
        const attr = ATTRIBUTES.find((a) => a.key === key);
        return `<span>+${value} ${attr.short}</span>`;
      }).join("")}</span>
      <span class="aptitude-gear">${(aptitude.starter || []).map((item) =>
        `${item.name} ${rankTag(item.rank)}`).join(" · ")}</span>
    </button>`).join("");
  document.querySelectorAll(".aptitude-card").forEach((card) =>
    card.addEventListener("click", () => selectClass(card.dataset.aptitude)));
  $("classDots").innerHTML = APTITUDES.map((aptitude) =>
    `<span class="${aptitude.id === selectedAptitude ? "active" : ""}" style="--card-accent:${aptitude.color}"></span>`).join("");
  // Um card por vez, deslizando para a classe escolhida.
  $("aptitudeGrid").style.transform = `translateX(-${selectedClassIndex() * 100}%)`;
}
function selectClass(id) {
  if (id === selectedAptitude) { renderAptitudeGrid(); return; }
  selectedAptitude = id;
  renderAptitudeGrid();
  renderCreationPreview();
}
function stepClass(delta) {
  const next = (selectedClassIndex() + delta + APTITUDES.length) % APTITUDES.length;
  selectClass(APTITUDES[next].id);
}

function renderCreationPreview() {
  const aptitude = aptitudeById(selectedAptitude);
  const nickname = $("hunterNickname").value.trim();
  $("creationPreview").style.setProperty("--accent", aptitude.color);
  $("previewName").textContent = nickname || "Seu nome";
  $("previewTitle").textContent = aptitude.name;
  $("previewClassIcon").src = aptitude.icon;
  const attrs = baseAttributes(selectedAptitude);
  $("previewStats").innerHTML = ATTRIBUTES.map((attr) => `
    <span class="preview-stat ${aptitude.bonus[attr.key] ? "boosted" : ""}">
      ${attr.short}<strong>${attrs[attr.key]}</strong>
    </span>`).join("");
}

async function saveHunterToCloud(hunter) {
  const hunterRef = doc(db, "hunters", hunter.uid);
  const nicknameRef = doc(db, "nicknames", hunter.nicknameLower);
  await runTransaction(db, async (transaction) => {
    const [existingHunter, existingNickname] = await Promise.all([
      transaction.get(hunterRef),
      transaction.get(nicknameRef)
    ]);
    if (existingHunter.exists()) throw { code: "arise/hunter-exists" };
    if (existingNickname.exists() && existingNickname.data().uid !== hunter.uid) {
      throw { code: "arise/nickname-taken" };
    }
    transaction.set(nicknameRef, { uid: hunter.uid, nickname: hunter.nickname });
    transaction.set(hunterRef, {
      ...hunter,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });
}

function creationErrorMessage(error) {
  if (error?.code === "arise/nickname-taken") {
    return "Esse nickname já pertence a outro caçador. Escolha outro nome.";
  }
  if (error?.code === "arise/hunter-exists") {
    return "Sua conta já tem um caçador. Recarregue a página para entrar.";
  }
  return friendlyFirestoreError(error);
}

async function handleCreateHunter(localOnly = false) {
  const nickname = $("hunterNickname").value.trim();
  const errorBox = $("creationError");
  errorBox.textContent = "";
  const nicknameError = validateNickname(nickname);
  if (nicknameError) { errorBox.textContent = nicknameError; $("hunterNickname").focus(); return; }

  const hunter = newHunter({ uid: currentUser.uid, nickname, aptitudeId: selectedAptitude });
  const button = $("createHunterButton");
  button.disabled = true;
  $("createHunterLabel").textContent = "Criando...";

  try {
    if (!localOnly) await withTimeout(saveHunterToCloud(hunter), 9000);
    hunter.localOnly = localOnly;
    if (localOnly) saveLocalHunter(hunter);
    await updateProfile(currentUser, { displayName: nickname }).catch(() => {});
    currentHunter = hunter;
    renderDashboard();
    showScreen("dashboardScreen");
    startTutorialBattle(true, 1, false, false);
    showToast(localOnly
      ? `Bem-vindo, ${nickname} (modo local).`
      : `Bem-vindo ao Sistema, ${nickname}.`);
  } catch (error) {
    errorBox.textContent = creationErrorMessage(error);
    // Sem Firestore ativo, ninguém fica travado na tela de criação.
    if (!localOnly && error?.code !== "arise/nickname-taken") {
      $("localModeButton").classList.remove("hidden");
    }
  } finally {
    button.disabled = false;
    $("createHunterLabel").textContent = "Criar";
  }
}

/* ---------- Tela principal ---------- */
const REGEN_MS = 3 * 60 * 1000;
let regenTimer = null;
function applyRegen() {
  const hunter = currentHunter;
  if (!hunter) return;
  const stats = derivedStats(hunter.attributes);
  const now = Date.now();
  // Âncora absoluta salva na ficha: o próximo tick tem hora marcada,
  // então sair e voltar (ou recarregar) não reinicia a contagem.
  if (!hunter.nextRegenAt) {
    hunter.nextRegenAt = now + REGEN_MS;
    persistHunter();
    return;
  }
  if (now < hunter.nextRegenAt) return;
  const ticks = Math.floor((now - hunter.nextRegenAt) / REGEN_MS) + 1;
  hunter.nextRegenAt += ticks * REGEN_MS;
  hunter.hp = Math.min(stats.hpMax, hunter.hp + ticks * regenPerTick(hunter.attributes.vitalidade));
  hunter.mana = Math.min(stats.manaMax, hunter.mana + ticks * regenPerTick(hunter.attributes.intelecto));
  persistHunter();
}
function regenTooltip(kind) {
  const hunter = currentHunter;
  const stats = derivedStats(hunter.attributes);
  const isHp = kind === "hp";
  const attr = isHp ? hunter.attributes.vitalidade : hunter.attributes.intelecto;
  const per = regenPerTick(attr);
  const full = isHp ? hunter.hp >= stats.hpMax : hunter.mana >= stats.manaMax;
  const remain = Math.max(0, (hunter.nextRegenAt || Date.now()) - Date.now());
  const mm = Math.floor(remain / 60000), ss = String(Math.floor(remain % 60000 / 1000)).padStart(2, "0");
  return full ? `${isHp ? "HP" : "MP"} cheio` : `+${per} ${isHp ? "HP" : "MP"} em ${mm}:${ss}`;
}
function setupRegen() {
  applyRegen();
  clearInterval(regenTimer);
  regenTimer = setInterval(() => {
    if (!currentHunter || $("dashboardScreen").classList.contains("hidden")) return;
    const before = `${currentHunter.hp}/${currentHunter.mana}`;
    applyRegen();
    if (`${currentHunter.hp}/${currentHunter.mana}` !== before) renderDashboard();
    document.querySelectorAll("[data-regen-tip]").forEach((tip) => {
      tip.textContent = regenTooltip(tip.dataset.regenTip);
    });
  }, 1000);
  document.querySelectorAll(".regen-vital").forEach((el) => {
    let tip = el.querySelector(".regen-tip");
    if (!tip) {
      tip = document.createElement("span");
      tip.className = "regen-tip hidden";
      tip.dataset.regenTip = el.dataset.regen;
      el.append(tip);
    }
    const show = () => { tip.textContent = regenTooltip(el.dataset.regen); tip.classList.remove("hidden"); };
    const hide = () => tip.classList.add("hidden");
    el.onmouseenter = show;
    el.onmouseleave = hide;
    el.onclick = () => tip.classList.contains("hidden") ? show() : hide();
  });
}
let mailCache = [];
async function loadMail() {
  const list = $("mailList");
  if (!list || !currentHunter || currentHunter.localOnly) return;
  try {
    const snap = await getDocs(query(
      collection(db, "hunters", currentHunter.uid, "mail"), orderBy("createdAt", "desc")));
    mailCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!mailCache.length) {
      await addDoc(collection(db, "hunters", currentHunter.uid, "mail"), {
        from: "Sistema", subject: "Bem-vindo ao Arise, caçador",
        body: `Olá, ${currentHunter.nickname}.\n\n` +
          "Você despertou. Este é o seu correio: é por aqui que o Sistema, " +
          "outros caçadores e a sua guilda vão falar com você.\n\n" +
          "Um aviso importante: o Arise está em alpha, em fase de testes. " +
          "Sistemas ainda estão sendo construídos, valores podem mudar e " +
          "alguma coisa pode quebrar pelo caminho. Se acontecer, não é o fim " +
          "do mundo — é o jogo nascendo.\n\n" +
          "Complete a missão do metrô, escolha seu despertar e comece a subir " +
          "de Rank. Boa caçada.\n\n— Sistema",
        read: false, createdAt: serverTimestamp()
      });
      return loadMail();
    }
    renderMail();
  } catch (error) {
    console.error("loadMail", error);
    list.innerHTML = `<p class="card-text">Não foi possível carregar o correio (${error?.code || "erro"}).</p>`;
  }
}
function renderMail() {
  renderMailBadgeOnly();
  const unread = mailCache.filter((m) => !m.read);
  $("mailList").innerHTML = unread.length ? unread.map((m) => `
    <a class="mail-item unread" href="correio.html?msg=${m.id}">
      <div class="mail-head"><strong>${m.subject}</strong>
      <span class="mail-tag">Não lido</span></div>
      <small>De: ${m.from}</small>
    </a>`).join("")
    : `<p class="card-text">Nenhuma nova mensagem.</p>`;
}
function renderMailBadgeOnly() {
  const unread = mailCache.filter((m) => !m.read).length;
  const badge = $("mailBadge");
  badge.textContent = unread ? `${unread} não lida${unread > 1 ? "s" : ""}` : "";
  badge.classList.toggle("hidden", !unread);
}
function renderDashboard() {
  const hashSection = location.hash.replace("#", "");
  if (hashSection && hashSection !== "inicio") {
    history.replaceState(null, "", location.pathname);
    setTimeout(() => document.querySelector(`[data-section="${hashSection}"]`)?.click(), 50);
  }
  const navEl = document.querySelector(".bottomnav");
  if (navEl && navEl.parentElement !== document.body) document.body.append(navEl);
  loadMail();
  setupRegen();
  const hunter = currentHunter;
  const aptitude = aptitudeById(hunter.aptitude);
  const { hpMax, manaMax } = derivedStats(hunter);
  const xpNext = xpForNextLevel(hunter.level);
  const pct = (value, max) => `${Math.max(0, Math.min(100, (value / max) * 100))}%`;

  document.documentElement.style.setProperty("--accent", aptitude.color);
  $("characterCard").style.setProperty("--accent", aptitude.color);
  $("rankBadge").innerHTML = rankTag(hunter.rank);
  $("hunterName").textContent = hunter.nickname;
  $("hunterTitle").textContent = aptitude.name;
  $("hunterClassIcon").src = aptitude.icon;
  const natureIcon = $("hunterNatureIcon");
  if (currentHunter.nature) { natureIcon.src = `assets/natures/icon-${currentHunter.nature}.svg`; natureIcon.classList.remove("hidden"); }
  else natureIcon.classList.add("hidden");
  $("levelChip").textContent = `Nv. ${hunter.level}`;
  $("xpFill").style.width = pct(hunter.xp, xpNext);
  $("xpText").textContent = `${hunter.xp} / ${xpNext} XP`;
  const xpTip = `Falta ${xpNext - hunter.xp} pontos de XP para o nível ${hunter.level + 1}`;
  document.querySelector(".level-bar").title = xpTip;
  $("xpText").title = xpTip;
  $("hpFill").style.width = pct(hunter.hp, hpMax);
  $("hpText").textContent = `${hunter.hp}/${hpMax}`;
  $("manaFill").style.width = pct(hunter.mana, manaMax);
  $("manaText").textContent = `${hunter.mana}/${manaMax}`;
  $("goldValue").textContent = hunter.gold;
  $("crystalValue").textContent = hunter.crystals;
  $("localBanner").classList.toggle("hidden", !hunter.localOnly);

  renderAttributes();
  let pinnedAttr = null;
  document.querySelectorAll("[data-attr]").forEach((tile) => {
    tile.addEventListener("mouseenter", () => showAttributeDetail(tile.dataset.attr));
    tile.addEventListener("mouseleave", () => {
      if (pinnedAttr) showAttributeDetail(pinnedAttr);
      else $("attributeDetail").classList.add("hidden");
    });
    tile.addEventListener("click", () => {
      pinnedAttr = pinnedAttr === tile.dataset.attr ? null : tile.dataset.attr;
      document.querySelectorAll("[data-attr]").forEach((t) =>
        t.classList.toggle("selected", t.dataset.attr === pinnedAttr));
      if (pinnedAttr) showAttributeDetail(pinnedAttr);
      else $("attributeDetail").classList.add("hidden");
    });
  });


  const quests = [
    { label: "Entrar no Sistema", progress: "1/1", done: true },
    { label: "Despertar como caçador", progress: "1/1", done: true },
    { label: "Completar o primeiro portal", progress: "0/1", done: false }
  ];
  $("questList").innerHTML = quests.map((quest) => `
    <li class="quest-item ${quest.done ? "done" : ""}">
      <span class="quest-check">${quest.done ? "✓" : ""}</span>
      <span>${quest.label}</span>
      <span class="quest-progress">${quest.progress}</span>
    </li>`).join("");
}


let pendingAlloc = null;
function renderAttributes() {
  const hunter = currentHunter;
  const points = hunter.unspentPoints || 0;
  const badge = $("pointsBadge");
  badge.textContent = points ? `+${points} pontos` : "";
  badge.classList.toggle("hidden", !points);
  badge.title = points ? "Toque para distribuir" : "";
  badge.onclick = points ? () => { pendingAlloc = {}; renderAttributes(); } : null;
  $("attributeGrid").innerHTML = ATTRIBUTES.map((attr) => {
    const base = hunter.attributes[attr.key] ?? 1;
    const extra = pendingAlloc?.[attr.key] || 0;
    return `
    <div class="attribute-tile ${extra ? "boosted" : ""}" data-attr="${attr.key}" title="${attr.label}">
      <small>${attr.short}</small>
      <strong>${base + extra}${extra ? `<em>+${extra}</em>` : ""}</strong>
      ${pendingAlloc ? `<span class="alloc-controls">
        <button type="button" data-alloc="-1" data-key="${attr.key}" ${extra ? "" : "disabled"}>−</button>
        <button type="button" data-alloc="1" data-key="${attr.key}"
          ${points - Object.values(pendingAlloc).reduce((a, b) => a + b, 0) > 0 ? "" : "disabled"}>+</button>
      </span>` : ""}
    </div>`;
  }).join("");
  const panel = $("pointsPanel");
  if (pendingAlloc) {
    const used = Object.values(pendingAlloc).reduce((a, b) => a + b, 0);
    panel.classList.remove("hidden");
    panel.innerHTML = `<span>Pontos restantes: <strong>${points - used}</strong></span>
      <span class="points-actions">
        <button type="button" class="btn-ghost" id="allocCancel">Cancelar</button>
        <button type="button" class="btn-primary" id="allocSave" ${used ? "" : "disabled"}>Salvar</button>
      </span>`;
    $("allocCancel").addEventListener("click", () => { pendingAlloc = null; renderAttributes(); });
    $("allocSave").addEventListener("click", async () => {
      const before = { ...hunter.attributes };
      for (const [key, extra] of Object.entries(pendingAlloc))
        hunter.attributes[key] = (hunter.attributes[key] ?? 1) + extra;
      hunter.unspentPoints = points - used;
      const saved = await persistHunter();
      if (!saved) {
        hunter.attributes = before;
        hunter.unspentPoints = points;
        renderAttributes();
        return;
      }
      pendingAlloc = null;
      renderDashboard();
      showToast("Atributos salvos no Firestore.");
    });
    document.querySelectorAll("[data-alloc]").forEach((btn) =>
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        const key = btn.dataset.key;
        pendingAlloc[key] = Math.max(0, (pendingAlloc[key] || 0) + Number(btn.dataset.alloc));
        renderAttributes();
      }));
  } else {
    panel.classList.toggle("hidden", !points);
    panel.innerHTML = points
      ? `<button type="button" class="btn-primary" id="allocOpen">Distribuir ${points} pontos</button>` : "";
    $("allocOpen")?.addEventListener("click", () => { pendingAlloc = {}; renderAttributes(); });
  }
}
function attributeSummary(key) {
  const a = currentHunter.attributes;
  const stats = derivedStats(a);
  const v = a[key] ?? 1;
  const pct = (n) => n.toFixed(1).replace(".", ",");
  const summaries = {
    forca: ["Aumenta o dano físico das suas armas corpo a corpo.",
      [`Bônus de dano físico corpo-a-corpo: +${pct(damageBonusPct(v))}% (+0,2% por ponto).`]],
    vitalidade: ["Aumenta seu HP máximo e sua regeneração passiva.",
      [`HP atual: ${stats.hpMax} (100 base + ${(v - 1) * 10} de Vitalidade).`,
       `Regeneração de HP: ${regenPerTick(v)} HP a cada 3 minutos (5 base + ${v - 1} de Vitalidade).`]],
    intelecto: ["Aumenta seu MP máximo, sua regeneração passiva e seu dano mágico.",
      [`MP atual: ${stats.manaMax} (100 base + ${(v - 1) * 10} de Intelecto).`,
       `Regeneração de MP: ${regenPerTick(v)} MP a cada 3 minutos (5 base + ${v - 1} de Intelecto).`,
       `Bônus de dano mágico: +${pct(damageBonusPct(v))}% (+0,2% por ponto).`]],
    agilidade: ["Define sua iniciativa nos turnos e sua chance de esquiva.",
      [`Esquiva atual: ${pct(dodgeChance(v))}% (3% base + ${pct(v * 0.1)}% de bônus). +0,1% por ponto.`]],
    percepcao: ["Aumenta o dano de armas de longa distância e sua chance de crítico.",
      [`Bônus de dano físico à distância: +${pct(damageBonusPct(v))}% (+0,2% por ponto).`,
       `Chance de crítico atual: ${pct(critChance(v))}% (5% base + ${pct(v * 0.05)}% de bônus). +0,05% por ponto.`]]
  };
  return summaries[key];
}
function showAttributeDetail(key) {
  const attr = ATTRIBUTES.find((x) => x.key === key);
  const [what, bonuses] = attributeSummary(key);
  const box = $("attributeDetail");
  box.innerHTML = `<strong>${attr.label}</strong><span>${what}</span>` +
    bonuses.map((line) => `<span class="attr-bonus">${line}</span>`).join("");
  box.classList.remove("hidden");
}

async function handleSync() {
  const button = $("syncButton");
  button.disabled = true;
  button.textContent = "Sincronizando...";
  try {
    const { localOnly, ...hunter } = currentHunter;
    await withTimeout(saveHunterToCloud(hunter), 9000);
    currentHunter.localOnly = false;
    localStorage.removeItem(localKey(currentHunter.uid));
    renderDashboard();
    showToast("Sincronizado com a nuvem.");
  } catch (error) {
    showToast(creationErrorMessage(error));
  } finally {
    button.disabled = false;
    button.textContent = "Tentar sincronizar";
  }
}


/* ---------- Inventário ---------- */
let inventoryFilter = "todos";
let selectedItemIndex = null;

const CATEGORY_ICONS = {
  armas: '<path d="M4 20 15.5 8.5M14 4l6 6-8.5 2L9 9.5 14 4Zm-8.5 12.5L4 20l3.5-1.5"/>',
  armaduras: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z"/>',
  consumiveis: '<path d="M10 3h4M11 3v5l-4.5 8A3.5 3.5 0 0 0 9.5 21h5a3.5 3.5 0 0 0 3-5L13 8V3"/>',
  eventos: '<path d="M12 3l2.2 5.3L20 9l-4.2 3.8L17 18.5 12 15.7 7 18.5l1.2-5.7L4 9l5.8-.7L12 3Z"/>',
  missoes: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-3-2.2L13 21l-3-2.2L7 21l-3-2.2V4a1 1 0 0 1 1-1h1Zm3 5h6M9 12h6"/>'
};
function itemIcon(item) {
  if (item.image) return `<img class="item-img" src="${item.image}" alt="" aria-hidden="true">`;
  const path = CATEGORY_ICONS[item.category] || CATEGORY_ICONS.armas;
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}
function equippedInSlot(slotId) {
  return (currentHunter.inventory || []).findIndex(
    (item) => item.equipped && item.slot === slotId);
}
const isDesktop = () => window.matchMedia("(min-width: 821px)").matches;

// Card flutuante do item: no desktop aparece ao passar o mouse e fixa ao
// clicar; no mobile abre ao tocar, como janela que pode ser fechada.
let popoverPinned = false;
let confirmingDiscard = false;

function itemCardHTML(item, { actions }) {
  const color = rankColor(item.rank === "F" ? "E" : item.rank);
  const slotLabel = EQUIP_SLOTS.find((s) => s.id === item.slot)?.label;
  const meta = [
    item.weaponCategory,
    slotLabel ? `Slot ${slotLabel}` : null,
    item.equipped ? "Equipado" : null
  ].filter(Boolean).join(" · ");
  const stats = [
    item.defense ? `<span>Defesa <strong>+${item.defense}</strong></span>` : "",
    masteryOf(item) ? `<span>Maestria em ${item.weaponCategory} <strong>Nv. ${masteryOf(item).level}</strong></span>` : ""
  ].join("");
  const skills = (item.skills || []).map((skill) => {
    const dps = skillDps(skill, currentHunter.attributes);
    const attrLabel = ATTRIBUTES.find((a) => a.key === skill.scaling)?.label;
    const pctText = dps.pct.toFixed(1).replace(".", ",");
    const rawText = dps.raw.toFixed(3).replace(".", ",").replace(/0+$/, "").replace(/,$/, "");
    const breakdown = `Dano base ${skill.damage} + ${pctText}% de ${attrLabel} = ${rawText} de média`;
    return `
    <div class="skill-row">
      <button type="button" class="skill-head" aria-expanded="false">
        <strong>${skill.name}</strong>
        <span class="skill-damage" data-tip="${breakdown}">Dano ${dps.dps}${skill.mpCost ? ` · ${skill.mpCost} MP` : ""}${skill.cooldown ? ` · recarga ${skill.cooldown}` : ""}</span>
        <span class="skill-chevron">›</span>
      </button>
      <div class="skill-body"><p>${skill.effect}</p></div>
    </div>`;
  }).join("");
  const canDiscard = item.category !== "missoes" && item.category !== "eventos";
  return `
    <div class="item-card" style="--rank-color:${color}">
      <button class="item-card-close" id="popoverClose" type="button" aria-label="Fechar">×</button>
      <div class="item-card-head">
        <button type="button" class="inv-icon big item-card-image" id="itemCardImage" title="Ver imagem ampliada">${itemIcon(item)}</button>
        <div>
          <strong class="item-card-name">${item.name}</strong>
          <small>${meta}</small>
        </div>
        <span class="item-card-rank">${rankTag(item.rank)}</span>
      </div>
      ${stats ? `<div class="item-card-stats">${stats}</div>` : ""}
      ${item.description ? `<p class="item-card-desc">${item.description}</p>` : ""}
      ${skills ? `<div class="item-card-skills">${skills}</div>` : ""}
      ${actions ? `<div class="item-card-actions">
        ${item.slot ? `<button class="btn-primary btn-small-primary" id="equipToggle" type="button">
          ${item.equipped ? "Desequipar" : "Equipar"}</button>` : ""}
        ${canDiscard ? (confirmingDiscard
          ? `<div class="discard-confirm">
               <span>Descartar ${item.name} de vez?</span>
               <div class="discard-buttons">
                 <button class="btn-danger" id="discardConfirm" type="button">Confirmar</button>
                 <button class="btn-ghost btn-small" id="discardCancel" type="button">Cancelar</button>
               </div>
             </div>`
          : `<button class="btn-ghost btn-small btn-discard" id="discardButton" type="button">Descartar</button>`)
          : ""}
      </div>` : ""}
    </div>`;
}

function positionPopover(anchor) {
  const pop = $("itemPopover");
  if (!isDesktop() || !anchor) { pop.style.left = ""; pop.style.top = ""; return; }
  const rect = anchor.getBoundingClientRect();
  const width = 320;
  let left = rect.right + 14;
  if (left + width > window.innerWidth - 12) left = rect.left - width - 14;
  pop.style.left = `${Math.max(12, left)}px`;
  pop.style.top = `${Math.min(Math.max(12, rect.top), window.innerHeight - pop.offsetHeight - 12)}px`;
}

function showItemPopover(index, anchor, pinned) {
  const item = (currentHunter.inventory || [])[index];
  if (!item) return;
  selectedItemIndex = index;
  popoverPinned = pinned;
  const pop = $("itemPopover");
  pop.innerHTML = itemCardHTML(item, { actions: pinned });
  pop.classList.remove("hidden");
  pop.classList.toggle("pinned", pinned);
  $("popoverBackdrop").classList.toggle("hidden", !(pinned && !isDesktop()));
  positionPopover(anchor);
  $("popoverClose").addEventListener("click", hideItemPopover);
  if (pinned && item.image) {
    $("itemCardImage").addEventListener("click", () => openLightbox(item));
  }
  pop.querySelectorAll(".skill-head").forEach((head) =>
    head.addEventListener("click", (event) => {
      if (event.target.closest(".skill-damage")) return;
      const row = head.closest(".skill-row");
      const open = row.classList.toggle("open");
      head.setAttribute("aria-expanded", String(open));
      positionPopover(anchor);
    }));
  pop.querySelectorAll(".skill-damage").forEach((el) => {
    el.addEventListener("click", () => el.classList.toggle("show-tip"));
    let timer;
    el.addEventListener("touchstart", () => {
      timer = setTimeout(() => el.classList.add("show-tip"), 450);
    }, { passive: true });
    ["touchend", "touchcancel"].forEach((ev) =>
      el.addEventListener(ev, () => {
        clearTimeout(timer);
        setTimeout(() => el.classList.remove("show-tip"), 1600);
      }));
  });
  $("equipToggle")?.addEventListener("click", toggleEquip);
  $("discardButton")?.addEventListener("click", () => {
    confirmingDiscard = true;
    showItemPopover(selectedItemIndex, anchor, true);
  });
  $("discardCancel")?.addEventListener("click", () => {
    confirmingDiscard = false;
    showItemPopover(selectedItemIndex, anchor, true);
  });
  $("discardConfirm")?.addEventListener("click", discardItem);
  document.querySelectorAll(".inv-cell, .doll-slot").forEach((el) =>
    el.classList.toggle("selected",
      Number(el.dataset.item ?? el.dataset.slotIndex) === index));
}
function hideItemPopover() {
  popoverPinned = false;
  confirmingDiscard = false;
  selectedItemIndex = null;
  $("itemPopover").classList.add("hidden");
  $("popoverBackdrop").classList.add("hidden");
  document.querySelectorAll(".inv-cell.selected, .doll-slot.selected")
    .forEach((el) => el.classList.remove("selected"));
}
$("popoverBackdrop").addEventListener("click", hideItemPopover);
function openLightbox(item) {
  $("lightboxImage").src = item.image;
  $("lightboxName").innerHTML = `${item.name} ${rankTag(item.rank)}`;
  $("itemLightbox").classList.remove("hidden");
}
function closeLightbox() { $("itemLightbox").classList.add("hidden"); }
$("itemLightbox").addEventListener("click", closeLightbox);
$("lightboxClose").addEventListener("click", closeLightbox);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") { closeLightbox(); hideItemPopover(); }
});

// Liga hover (desktop) e clique/toque (fixa ou abre) num elemento de item.
function bindItemElement(element, index) {
  element.addEventListener("mouseenter", () => {
    if (isDesktop() && !popoverPinned) showItemPopover(index, element, false);
  });
  element.addEventListener("mouseleave", () => {
    if (isDesktop() && !popoverPinned) hideItemPopover();
  });
  element.addEventListener("click", () => {
    if (popoverPinned && selectedItemIndex === index) { hideItemPopover(); return; }
    confirmingDiscard = false;
    showItemPopover(index, element, true);
  });
}

function renderInventory() {
  const items = currentHunter.inventory || [];
  $("inventoryCount").textContent =
    `${items.length} ${items.length === 1 ? "item" : "itens"}`;

  // Boneco: silhueta ao centro, slots nos lugares do corpo.
  $("doll").querySelectorAll(".doll-slot").forEach((el) => el.remove());
  for (const slot of EQUIP_SLOTS) {
    const index = equippedInSlot(slot.id);
    const item = index >= 0 ? items[index] : null;
    const button = document.createElement("button");
    button.type = "button";
    button.className = `doll-slot slot-${slot.id} ${item ? "filled" : ""}`;
    button.title = item ? `${slot.label}: ${item.name}` : slot.label;
    button.innerHTML = item
      ? `${itemIcon(item)}<small>${slot.label}</small>`
      : `<span class="slot-plus">+</span><small>${slot.label}</small>`;
    if (item) {
      button.dataset.slotIndex = index;
      bindItemElement(button, index);
    }
    $("doll").appendChild(button);
  }

  // Filtros
  $("inventoryFilters").innerHTML = ITEM_CATEGORIES.map((cat) => `
    <button type="button" class="filter-chip ${inventoryFilter === cat.id ? "active" : ""}"
      data-filter="${cat.id}">${cat.label}</button>`).join("");
  document.querySelectorAll("[data-filter]").forEach((chip) =>
    chip.addEventListener("click", () => {
      inventoryFilter = chip.dataset.filter;
      hideItemPopover();
      renderInventory();
    }));

  // Grid
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => inventoryFilter === "todos" || item.category === inventoryFilter);
  $("inventoryGrid").innerHTML = visible.map(({ item, index }) => `
    <button type="button" class="inv-cell ${item.equipped ? "equipped" : ""}"
      data-item="${index}" title="${item.name}">
      <span class="inv-rank">${rankTag(item.rank)}</span>
      <span class="inv-art">${itemIcon(item)}</span>
      <span class="inv-name">${item.name}</span>
      ${item.qty > 1 || item.equipped ? `<span class="inv-meta">${item.qty > 1 ? `<small>×${item.qty}</small>` : ""}${item.equipped ? "<small>equipado</small>" : ""}</span>` : ""}
    </button>`).join("");
  $("inventoryEmpty").classList.toggle("hidden", visible.length > 0);
  document.querySelectorAll("[data-item]").forEach((cell) =>
    bindItemElement(cell, Number(cell.dataset.item)));
}

async function toggleEquip() {
  const items = currentHunter.inventory;
  const item = items[selectedItemIndex];
  if (!item?.slot) return;
  if (item.equipped) {
    item.equipped = false;
  } else {
    // Um item por slot: o que estava equipado volta pra mochila.
    items.forEach((other) => {
      if (other !== item && other.equipped && other.slot === item.slot) {
        other.equipped = false;
      }
    });
    item.equipped = true;
  }
  hideItemPopover();
  renderInventory();
  renderDashboard();
  await persistInventory();
}

async function discardItem() {
  const item = currentHunter.inventory[selectedItemIndex];
  if (!item) return;
  currentHunter.inventory.splice(selectedItemIndex, 1);
  hideItemPopover();
  renderInventory();
  renderDashboard();
  showToast(`${item.name} descartado.`);
  await persistInventory();
}

/* ---------- Fluxo ---------- */
async function loadHunter(user) {
  $("loadingText").textContent = "Lendo sua ficha de caçador...";
  try {
    const snapshot = await withTimeout(getDoc(doc(db, "hunters", user.uid)));
    if (snapshot.exists()) {
      currentHunter = normalizeHunter(snapshot.data());
      localStorage.removeItem(localKey(user.uid));
      renderDashboard();
      showScreen("dashboardScreen");
      return;
    }
  } catch (error) {
    // Firestore indisponível: se já existe um caçador local, entra com ele.
    const local = loadLocalHunter(user.uid);
    if (local) {
      currentHunter = normalizeHunter({ ...local, localOnly: true });
      renderDashboard();
      showScreen("dashboardScreen");
      showToast(friendlyFirestoreError(error));
      return;
    }
    // Sem ficha local, segue para a criação sem aviso: o erro só importa
    // na hora de salvar, e lá ele aparece com a opção de modo local.
  }

  const local = loadLocalHunter(user.uid);
  if (local) {
    currentHunter = normalizeHunter({ ...local, localOnly: true });
    renderDashboard();
    showScreen("dashboardScreen");
    return;
  }

  // Primeiro acesso: criação do caçador.
  if (user.displayName) $("hunterNickname").value = user.displayName;
  renderAptitudeGrid();
  renderCreationPreview();
  showScreen("creationScreen");
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.replace("index.html");
    return;
  }
  currentUser = user;
  loadHunter(user);
});

$("hunterNickname").addEventListener("input", renderCreationPreview);
// Arrastar para trocar de classe (dedo no mobile, mouse no desktop):
// o trilho acompanha o arrasto e encaixa na classe vizinha ao soltar.
{
  const viewport = document.querySelector(".carousel-viewport");
  const track = $("aptitudeGrid");
  let dragStartX = null;
  let dragDelta = 0;
  viewport.addEventListener("pointerdown", (event) => {
    dragStartX = event.clientX;
    dragDelta = 0;
    track.style.transition = "none";
  });
  viewport.addEventListener("pointermove", (event) => {
    if (dragStartX === null) return;
    dragDelta = event.clientX - dragStartX;
    track.style.transform =
      `translateX(calc(${-selectedClassIndex() * 100}% + ${dragDelta}px))`;
  });
  const endDrag = () => {
    if (dragStartX === null) return;
    track.style.transition = "";
    const threshold = Math.min(90, viewport.clientWidth * 0.18);
    if (dragDelta <= -threshold) stepClass(1);
    else if (dragDelta >= threshold) stepClass(-1);
    else renderAptitudeGrid();
    dragStartX = null;
    dragDelta = 0;
  };
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);
  viewport.addEventListener("dragstart", (event) => event.preventDefault());
}
$("classPrev").addEventListener("click", () => stepClass(-1));
$("classNext").addEventListener("click", () => stepClass(1));
window.addEventListener("resize", renderAptitudeGrid);
$("createHunterButton").addEventListener("click", () => handleCreateHunter(false));
$("localModeButton").addEventListener("click", () => handleCreateHunter(true));
$("syncButton").addEventListener("click", handleSync);

async function handleLogout() {
  await signOut(auth).catch(() => {});
  window.location.replace("index.html");
}
$("logoutButton").addEventListener("click", handleLogout);
$("creationLogout").addEventListener("click", handleLogout);

// Menu da conta no topo (Perfil / Sair): abre e fecha no botão,
// fecha clicando fora ou com Esc.
const accountToggle = $("accountToggle");
const accountMenu = $("accountMenu");
function closeAccountMenu() {
  accountMenu?.classList.add("hidden");
  accountToggle?.setAttribute("aria-expanded", "false");
}
accountToggle?.addEventListener("click", (event) => {
  event.stopPropagation();
  const open = accountMenu.classList.toggle("hidden") === false;
  accountToggle.setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".account-menu-wrap")) closeAccountMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeAccountMenu();
});

function showDashboardView(view) {
  document.querySelector(".dashboard-grid").classList.toggle("hidden", view !== "inicio");
  $("inventoryView").classList.toggle("hidden", view !== "inventario");
  document.querySelectorAll("[data-section]").forEach((b) =>
    b.classList.toggle("active", b.dataset.section === view));
  if (view === "inventario") renderInventory();
  window.scrollTo({ top: 0 });
}
document.querySelectorAll("[data-section]").forEach((button) =>
  button.addEventListener("click", () => {
    const section = button.dataset.section;
    if (section === "inicio" || section === "inventario") {
      $("battleView").classList.add("hidden");
      showDashboardView(section);
      return;
    }
    if (section === "portais") {
      $("perfilMenu")?.classList.add("hidden");
      startTutorialBattle(true);
      return;
    }
    if (section === "correio") { window.location.href = "correio.html"; return; }
    const names = { habilidades: "Habilidades", portais: "Portais", mercado: "Mercado", arena: "Arena", guilda: "Guilda" };
    showToast(`${names[section]} em construção.`);
    $("perfilMenu")?.classList.add("hidden");
  }));
$("replayTutorialButton")?.addEventListener("click", () => startTutorialBattle(true));
$("socialToggle")?.addEventListener("click", (event) => {
  event.stopPropagation();
  const menu = $("socialMenu");
  const open = menu.classList.toggle("hidden") === false;
  $("socialToggle").setAttribute("aria-expanded", String(open));
  $("perfilMenu")?.classList.add("hidden");
});
$("perfilToggle")?.addEventListener("click", (event) => {
  event.stopPropagation();
  const menu = $("perfilMenu");
  const open = menu.classList.toggle("hidden") === false;
  $("perfilToggle").setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".bottomnav-group")) {
    $("perfilMenu")?.classList.add("hidden");
    $("socialMenu")?.classList.add("hidden");
  }
});
document.querySelectorAll("[data-soon]").forEach((button) =>
  button.addEventListener("click", () =>
    showToast(`${button.dataset.soon} em construção.`)));

/* ---------- Missão tutorial: o metrô ---------- */
const PRESA = {
  name: "Presa de Aço", rank: "E", level: 2, hpMax: 25,
  attributes: { forca: 4, vitalidade: 3, intelecto: 1, agilidade: 6, percepcao: 5 },
  xp: 25, gold: 15, dodgeBonus: 5
};
let battle = null;
const pctBar = (value, max) => `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const roll = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const chance = (pct) => Math.random() * 100 < pct;

function equippedItem(slot) {
  return currentHunter.inventory.find((item) => item.equipped && item.slot === slot);
}
function stripUndefined(value) {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (value && typeof value === "object" && value.constructor === Object)
    return Object.fromEntries(Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, stripUndefined(v)]));
  return value;
}
async function persistHunter() {
  const fields = {
    level: currentHunter.level, xp: currentHunter.xp, gold: currentHunter.gold,
    hp: currentHunter.hp, mana: currentHunter.mana,
    attributes: currentHunter.attributes, unspentPoints: currentHunter.unspentPoints || 0,
    mastery: currentHunter.mastery, inventory: currentHunter.inventory,
    nature: currentHunter.nature || null,
    tutorialPotionGiven: !!currentHunter.tutorialPotionGiven,
    nextRegenAt: currentHunter.nextRegenAt || Date.now() + REGEN_MS,
    updatedAt: serverTimestamp()
  };
  const cleanFields = stripUndefined(fields);
  try {
    if (currentHunter.localOnly) {
      const { localOnly, savedAtLocal, ...hunter } = currentHunter;
      try { await withTimeout(saveHunterToCloud(hunter), 9000); }
      catch (error) {
        if (error?.code !== "arise/hunter-exists") throw error;
        await updateDoc(doc(db, "hunters", currentHunter.uid), cleanFields);
      }
      currentHunter.localOnly = false;
      localStorage.removeItem(localKey(currentHunter.uid));
      renderDashboard();
      return true;
    }
    await updateDoc(doc(db, "hunters", currentHunter.uid), cleanFields);
    return true;
  } catch (error) {
    console.error("persistHunter", error);
    showToast(`Não salvou no Firestore (${error?.code || "erro"}).`);
    return false;
  }
}

function battleGrid(gridId, combatantHtml, side) {
  // 2 colunas (trás e frente) x 3 linhas; combatente na frente, linha do meio.
  const cols = side === "enemy" ? ["front", "back"] : ["back", "front"];
  const cells = [];
  for (let row = 0; row < 3; row += 1) {
    for (const col of cols) {
      const content = col === "front"
        ? (typeof combatantHtml === "object" ? combatantHtml[row] || "" : row === 1 ? combatantHtml : "")
        : "";
      cells.push(`<div class="battle-cell ${col}">${content}</div>`);
    }
  }
  $(gridId).innerHTML = cells.join("");
}

function makeWolf(id, sprite, row) {
  return { id, sprite, row, col: "front", name: PRESA.name, hp: PRESA.hpMax, bleed: null, pattern: 0, dead: false };
}
function startTutorialBattle(withIntro, phase = 1, keepVitals = false, repeat = battle?.repeat ?? true) {
  const stats = derivedStats(currentHunter.attributes);
  if (!keepVitals) {
    currentHunter.hp = stats.hpMax;
    currentHunter.mana = stats.manaMax;
  }
  for (const item of currentHunter.inventory) {
    if (item.id === "pocao-hp-pequena") {
      item.heal = 50; item.image = "assets/items/pocao-hp-pequena.svg";
      item.name = "Poção de HP (P)"; item.description = "Recupera 50 de HP ao usar.";
    }
  }
  if (!currentHunter.inventory.some((item) => item.id === "pocao-hp-pequena")
      && !currentHunter.tutorialPotionGiven) {
    currentHunter.inventory.push({ id: "pocao-hp-pequena", name: "Poção de HP (P)",
      type: "consumivel", category: "consumiveis", rank: "E", heal: 50, image: "assets/items/pocao-hp-pequena.svg", equipped: false,
      description: "Recupera 50 de HP ao usar." });
    currentHunter.tutorialPotionGiven = true;
  }
  const wolves = phase === 1
    ? [makeWolf("wolf1", "assets/presa-2.svg", 1)]
    : phase === 2
      ? [makeWolf("wolf2", "assets/presa-3.svg", 0),
         makeWolf("wolf3", "assets/presa-4.svg", 2)]
      : [{ ...makeWolf("wolfElite", "assets/presa-de-aco.svg", 1),
           elite: true, level: 5, hp: 48, hpMax: 48, agi: 7, dmgBonus: 2 }];
  battle = {
    phase, round: 1, acts: 0, turn: null, selectedSkill: null,
    menu: battle?.menu || null, tutorial: true, over: false, repeat,
    enemies: wolves, playerBleed: null, cooldowns: {}, lockPotion: false, natureOn: false, shield: 0, dodgeBuff: 0,
    queue: [
      ...wolves.map((w) => ({ id: w.id, name: w.elite ? "Presa de Aço Elite" : PRESA.name,
        agi: w.agi || PRESA.attributes.agilidade })),
      { id: "hero", name: currentHunter.nickname, agi: currentHunter.attributes.agilidade ?? 1 }
    ].sort((a, b) => b.agi - a.agi)
  };
  preloadBattleAnimations();
  document.body.classList.add("battle-active");
  if (window.matchMedia("(max-width: 820px)").matches && !document.fullscreenElement) {
    document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
  }
  document.querySelector(".dashboard-grid").classList.add("hidden");
  $("inventoryView").classList.add("hidden");
  $("battleView").classList.remove("hidden");
  window.scrollTo({ top: 0 });
  const enemyCells = {};
  for (const wolf of wolves) {
    enemyCells[wolf.row] = `
    <div class="combatant wolf ${wolf.elite ? "elite" : ""}" id="${wolf.id}Sprite" data-enemy="${wolf.id}">
      <div class="nameplate">
        <div class="enemy-effects" id="${wolf.id}Effects"></div>
        <strong>${wolf.elite ? "Presa de Aço Elite" : PRESA.name} ${rankTag(PRESA.rank)}</strong>
        <div class="bar bar-hp"><i id="${wolf.id}HpFill"></i></div></div>
      <img src="${wolf.sprite}" alt="${PRESA.name}">
    </div>`;
  }
  $("battleScene").classList.toggle("scene-b1", phase === 3);
  const bgImg = document.querySelector(".battle-bg");
  if (bgImg) bgImg.src = phase === 3
    ? (window.matchMedia("(max-width: 820px)").matches ? "assets/metro-b1-mobile.svg" : "assets/metro-b1.svg")
    : (window.matchMedia("(max-width: 820px)").matches ? "assets/metro-mobile.svg" : "assets/metro.svg");
  battleGrid("enemyGrid", enemyCells, "enemy");
  battleGrid("playerGrid", `
    <div class="combatant hero" id="heroSprite">
      <div class="hero-effects" id="heroEffects"></div>
      <div class="bar bar-hp hero-hpbar"><i id="heroHpFill"></i></div>
      <img src="assets/hunter-neutral.svg" alt="">
    </div>`, "player");
  document.querySelectorAll("[data-enemy]").forEach((el) =>
    el.addEventListener("click", () => {
      if (battle?.turn === "hero" && battle.selectedSkill !== null && !battle.lockPotion) {
        playerAttack(el.dataset.enemy);
      }
    }));
  if (phase === 1) $("battleLog").innerHTML = "";
  $("battleDust").innerHTML = Array.from({ length: 30 }, () => {
    const size = 2 + Math.random() * 3.5;
    return `<i style="left:${Math.random() * 100}%;top:${15 + Math.random() * 80}%;
      width:${size}px;height:${size}px;animation-duration:${7 + Math.random() * 9}s;
      animation-delay:${-Math.random() * 10}s"></i>`;
  }).join("");
  renderBattle();
  if (withIntro) showBattleIntro();
  else beginRound();
}

function weaponArticle(name) {
  const feminine = ["espada", "faca", "lança", "maça", "adaga", "machadinha"];
  return feminine.includes(name.split(" ")[0].toLowerCase()) ? "uma" : "um";
}
function showBattleIntro() {
  const weapon = equippedItem("arma1");
  $("battleModalKicker").textContent = "Missão tutorial";
  $("battleModalTitle").textContent = "O metrô abandonado";
  $("battleModalText").innerHTML = `
    <p>Há dias você sente algo se mexendo por dentro, como uma porta prestes a se abrir. Hoje, finalmente, você decidiu atravessá-la — e se pôr à prova.</p>
    <p>Com <strong>${weapon ? `${weaponArticle(weapon.name)} ${weapon.name}` : "sua arma"}</strong> na mão, você desce as escadas de uma estação onde aconteceu uma quebra de dungeon. O ar está pesado. Algo se move entre os vagões.</p>
    <p>Um <strong>Presa de Aço</strong> surge das sombras: um lobo vermelho enorme, com próteses metálicas, capaz de acabar com a sua vida.</p>`;
  $("battleModalActions").innerHTML =
    `<button class="btn-primary" id="battleStart" type="button">Enfrentar o Presa de Aço</button>`;
  $("battleModal").classList.remove("hidden");
  $("battleStart").addEventListener("click", () => {
    $("battleModal").classList.add("hidden");
    beginRound();
  });
}

let battleLogOpen = false;
document.addEventListener("click", (event) => {
  if (event.target.id === "battleLogToggle") {
    battleLogOpen = !battleLogOpen;
    $("battleLog").classList.toggle("open", battleLogOpen);
    event.target.textContent = battleLogOpen ? "▴" : "▾";
  }
});
function battleLog(text) {
  const log = $("battleLog");
  const line = document.createElement("div");
  line.textContent = text;
  log.append(line);
  while (log.children.length > 4) log.firstChild.remove();
}
function battleHint(text) {
  if (battle?.levelUpPending && text) { battle.pendingHint = text; return; }
  const hint = $("battleHint");
  if (!text) { hint.classList.add("hidden"); return; }
  hint.textContent = text;
  hint.classList.remove("hidden");
}
function awardKillXp(wolf) {
  if (!wolf || wolf.xpAwarded) return;
  wolf.xpAwarded = true;
  const xp = battle.phase === 1 ? 34 : battle.phase === 2 ? 33
    : wolf.elite ? creatureXp(5, currentHunter.level, "elite")
    : creatureXp(2, currentHunter.level);
  battle.xpEarned = (battle.xpEarned || 0) + xp;
  const levels = gainXp(currentHunter, xp);
  battleLog(`+${xp} XP`);
  floatText("heroSprite", `+${xp} XP`, "xp-gain");
  persistHunter();
  if (levels > 0) {
    const stats = derivedStats(currentHunter.attributes);
    currentHunter.hp = stats.hpMax;
    currentHunter.mana = stats.manaMax;
    battleLog(`Você subiu para o nível ${currentHunter.level} e recuperou todo o HP e MP.`);
    battle.levelUpPending = true;
    battle.levelUpWait = new Promise((resolve) => {
      setTimeout(() => {
      $("battleModalKicker").textContent = "Sistema";
      $("battleModalTitle").textContent = `Você subiu para o nível ${currentHunter.level}!`;
      $("battleModalText").innerHTML =
        `<p>HP e MP restaurados. +1 em todos os atributos e 3 pontos para distribuir no menu.</p>`;
      $("battleModalActions").innerHTML =
        `<button class="btn-primary" id="levelUpOk" type="button">OK</button>`;
      $("battleModal").classList.remove("hidden");
      $("levelUpOk").addEventListener("click", () => {
        $("battleModal").classList.add("hidden");
        battle.levelUpPending = false;
        if (battle.pendingHint) { const h = battle.pendingHint; battle.pendingHint = null; battleHint(h); }
        resolve();
      }, { once: true });
      }, 1750);
    });
  }
  renderBattle();
}
function floatText(targetId, text, cls = "") {
  // Dano espera a animação do golpe chegar no alvo.
  if (/^-\d|Crítico/.test(String(text)) && !cls.includes("now")) {
    setTimeout(() => floatText(targetId, text, `${cls} now`), 450);
    return;
  }
  cls = cls.replace(" now", "");
  const scene = $("battleScene").getBoundingClientRect();
  const target = $(targetId).getBoundingClientRect();
  const el = document.createElement("span");
  el.className = `float-dmg ${cls}`;
  el.innerHTML = text;
  el.style.left = `${target.left - scene.left + target.width / 2}px`;
  el.style.top = `${target.top - scene.top + 10}px`;
  $("battleFloats").append(el);
  setTimeout(() => el.remove(), /heal|item/.test(cls) ? 2300 : 1200);
}

function effectDrop(turns, color = "#ef4444") {
  return `<span class="effect-drop" title="Sangramento: ${turns} rodada(s)">
    <svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12 1C12 1 3 12.5 3 18a9 9 0 0 0 18 0C21 12.5 12 1 12 1Z" fill="${color}"/></svg>
    <b>${turns}</b></span>`;
}
function effectIcon(symbol, turns, color, title) {
  return `<span class="effect-icon" style="--fx:${color}" title="${title}">
    <b>${symbol}</b>${turns ? `<i>${turns}</i>` : ""}</span>`;
}
function enemyEffectIcons(wolf) {
  const icons = [];
  if (wolf.bleed) icons.push(effectIcon("🩸", wolf.bleed.turns, "#ef4444", "Sangramento"));
  if (wolf.burn) icons.push(effectIcon("🔥", wolf.burn.turns, "#f97316", "Queimando"));
  if (wolf.chilled) icons.push(effectIcon("❄", wolf.chilled, "#38bdf8", "Resfriado"));
  if (wolf.frozen) icons.push(effectIcon("🧊", 1, "#7dd3fc", "Congelado"));
  if (wolf.paralyzed) icons.push(effectIcon("⚡", 1, "#facc15", "Paralisado"));
  if (wolf.stunned) icons.push(effectIcon("💫", 1, "#d6b25e", "Atordoado"));
  if (wolf.channeling) icons.push(`<span class="channel-icon" title="Chamado da Matilha"><svg viewBox="0 0 24 24" width="15" height="15" fill="#fbbf24" aria-hidden="true"><path d="M4 3l3 4c2-1 5-1 7 1l6 2-5 2c0 3-2 5-5 6l-1 3h-2l-1-3c-2 0-4-1-5-3L3 9l2-2L4 3Zm3.5 6.5A1.3 1.3 0 1 0 7.5 12a1.3 1.3 0 0 0 0-2.5Z"/></svg></span>`);
  return icons.join("");
}
function resortQueue() {
  if (!battle?.queue?.length) return;
  const [current, ...rest] = battle.queue;
  rest.sort((a, b) => effectiveAgi(b) - effectiveAgi(a));
  battle.queue = [current, ...rest];
}
function effectiveAgi(entry) {
  const wolf = battle.enemies.find((w) => w.id === entry.id);
  return wolf?.chilled ? Math.floor(entry.agi / 2) : entry.agi;
}
function shortEnemyName(wolf) {
  const base = (wolf.name || PRESA.name).split(" ")[0];
  const same = battle.enemies.filter((w) => (w.name || PRESA.name) === (wolf.name || PRESA.name));
  if (same.length < 2) return base;
  const order = (w) => (w.col === "back" ? 5 - w.row : w.row);
  const sorted = [...same].sort((a, b) => order(a) - order(b));
  return `${base} ${sorted.indexOf(wolf) + 1}`;
}
function renderBattle() {
  const stats = derivedStats(currentHunter.attributes);
  const camEnemy = battle.camTarget ? battle.camTarget === "enemy"
    : battle.targeting || (battle.turn && battle.turn !== "hero" && battle.turn !== "resolving");
  $("battleView").classList.toggle("cam-enemy", !!camEnemy);
  $("battleView").classList.toggle("targeting", !!battle.targeting);
  $("battleView").classList.toggle("attack-selected", battle.selectedSkill !== null && battle.selectedSkill !== undefined);
  document.querySelectorAll(".battle-cell.acting").forEach((el) => el.classList.remove("acting"));
  const actingId = battle.queue?.[0]?.id;
  if (actingId && battle.turn) {
    document.getElementById(actingId === "hero" ? "heroSprite" : `${actingId}Sprite`)
      ?.closest(".battle-cell")?.classList.add("acting");
  }
  $("battleRound").textContent = `Rodada ${battle.round}`;
  const bar = $("initiativeBar");
  const before = {};
  bar.querySelectorAll("[data-init]").forEach((chip) => {
    before[chip.dataset.init] = chip.getBoundingClientRect().left;
  });
  bar.onmouseover = (event) => {
    const chip = event.target.closest("[data-init]");
    document.querySelectorAll(".combatant.init-highlight")
      .forEach((el) => el.classList.remove("init-highlight"));
    if (chip && chip.dataset.init !== "hero")
      $(`${chip.dataset.init}Sprite`)?.classList.add("init-highlight");
  };
  bar.onmouseleave = () => document.querySelectorAll(".combatant.init-highlight")
    .forEach((el) => el.classList.remove("init-highlight"));
  const visible = battle.queue.slice(0, window.matchMedia("(max-width: 820px)").matches ? 2 : 4);
  bar.innerHTML = visible.map((entry, index) => `
    <span class="init-chip ${index === 0 && battle.turn ? "current" : ""}" data-init="${entry.id}">
      <span class="init-state">${index === 0 ? "Jogando" : index === 1 ? "Próximo" : index}</span>
      ${entry.id === "hero" ? "Você" : shortEnemyName(battle.enemies.find((w) => w.id === entry.id) || entry)}</span>`).join("")
    + (battle.queue.length > visible.length && !window.matchMedia("(max-width: 820px)").matches
        ? `<span class="init-chip init-more">+</span>` : "");
  bar.querySelectorAll("[data-init]").forEach((chip) => {
    const oldLeft = before[chip.dataset.init];
    if (oldLeft === undefined) return;
    const dx = oldLeft - chip.getBoundingClientRect().left;
    if (!dx) return;
    chip.animate(
      [{ transform: `translateX(${dx}px)` }, { transform: "translateX(0)" }],
      { duration: 550, easing: "cubic-bezier(.22,.9,.3,1)" });
  });
  for (const wolf of battle.enemies) {
    const fill = $(`${wolf.id}HpFill`);
    if (fill) fill.style.width = pctBar(Math.max(0, wolf.hp), wolf.hpMax || PRESA.hpMax);
    const channel = $(`${wolf.id}Channel`);
    if (channel) channel.innerHTML = wolf.channeling
      ? `<span class="channel-icon" title="Chamado da Matilha"><svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M4 3l3 4c2-1 5-1 7 1l6 2-5 2c0 3-2 5-5 6l-1 3h-2l-1-3c-2 0-4-1-5-3L3 9l2-2L4 3Zm3.5 6.5A1.3 1.3 0 1 0 7.5 12a1.3 1.3 0 0 0 0-2.5Z"/></svg></span>` : "";
    const badge = $(`${wolf.id}Effects`);
    if (badge) badge.innerHTML = enemyEffectIcons(wolf);
    const sprite = $(`${wolf.id}Sprite`);
    if (sprite) {
      sprite.classList.toggle("dead", wolf.dead);
      sprite.classList.toggle("targetable",
        battle.turn === "hero" && battle.selectedSkill !== null && !wolf.dead && !battle.lockPotion);
    }
  }
  $("battlePlayerName").textContent =
    `${currentHunter.nickname} · Nv. ${currentHunter.level}`;
  $("battleHpFill").style.width = pctBar(Math.max(0, currentHunter.hp), stats.hpMax);
  const heroFill = $("heroHpFill");
  if (heroFill) heroFill.style.width = pctBar(Math.max(0, currentHunter.hp), stats.hpMax);
  $("battleHpText").textContent = `${Math.max(0, currentHunter.hp)}/${stats.hpMax}` +
    (battle.shield > 0 ? ` +${battle.shield}` : "");
  const shieldFill = $("battleShieldFill");
  if (shieldFill) {
    const hpPct = Math.max(0, currentHunter.hp) / stats.hpMax * 100;
    shieldFill.style.left = `${hpPct}%`;
    shieldFill.style.width = `${Math.min(100 - hpPct, battle.shield / stats.hpMax * 100)}%`;
  }
  $("battleMpFill").style.width = pctBar(currentHunter.mana, stats.manaMax);
  $("battleMpText").textContent = `${currentHunter.mana}/${stats.manaMax}`;
  const xpNeed = xpForNextLevel(currentHunter.level);
  $("battleXpFill").style.width = pctBar(currentHunter.xp, xpNeed);
  $("battleXpText").textContent = `${currentHunter.xp}/${xpNeed}`;
  const heroEffects = $("heroEffects");
  if (heroEffects) {
    heroEffects.innerHTML = battle.playerBleed ? effectDrop(battle.playerBleed.turns || 1) : "";
  }
  renderBattleActions();
}

function renderBattleActions() {
  const heroTurn = battle.turn === "hero" && !battle.over;
  const weapon = equippedItem("arma1");
  let panel = "";
  if (heroTurn && battle.menu === "arma") {
    panel = `<div class="action-panel"><div class="action-scroll">${(weapon?.skills || []).map((skill, index) => {
      const cd = battle.cooldowns[skill.name] || 0;
      const noMp = skill.mpCost && currentHunter.mana < skill.mpCost;
      return `<div class="skill-row"><button type="button" class="skill-button ${battle.selectedSkill === index ? "selected" : ""}"
        data-skill="${index}" ${!heroTurn || cd > 0 || noMp ? "disabled" : ""}>
        <strong>${skill.name}</strong>
        <small>Dano ${skillDps(skill, currentHunter.attributes).dps}${skill.mpCost ? ` · ${skill.mpCost} MP` : ""}${cd > 0 ? ` · recarga ${cd}` : ""} · ${skill.effect.includes("qualquer fileira") ? "qualquer fileira" : "fileira da frente"}</small>
      </button></div>`;
    }).join("")}</div></div>`;
  } else if (heroTurn && battle.menu === "habilidades") {
    panel = `<div class="action-panel"><div class="action-empty">Nenhuma habilidade registrada ainda.</div></div>`;
  } else if (heroTurn && battle.menu === "itens") {
    const consumables = currentHunter.inventory.filter((item) => item.category === "consumiveis");
    panel = `<div class="action-panel"><div class="action-scroll">${consumables.length
      ? consumables.map((item) => `<button type="button" class="skill-button ${battle.lockPotion ? "tutorial-glow" : ""}"
          data-use-item="${item.id}" ${heroTurn ? "" : "disabled"}>
          <span class="item-button-row">${item.image ? `<img src="${item.image}" alt="">` : ""}
          <span><strong>${item.name}</strong><small>Recupera ${item.heal || 0} de HP</small></span></span></button>`).join("")
      : `<div class="action-empty">Nenhum item consumível.</div>`}</div></div>`;
  }
  const nature = NATURES.find((n) => n.id === currentHunter.nature);
  if (battle.targeting && window.matchMedia("(max-width: 820px)").matches) {
    $("battleActions").innerHTML =
      `<button type="button" class="btn-primary cancel-target" id="cancelTarget">Cancelar</button>`;
    $("cancelTarget").addEventListener("click", () => {
      battle.targeting = false;
      battle.selectedSkill = null;
      battle.menu = "arma";
      battleHint("Escolha o golpe e clique no alvo.");
      renderBattle();
    });
    return;
  }
  $("battleActions").innerHTML = `
    ${nature ? `<button type="button" class="nature-square ${battle.natureOn ? "on" : ""}"
      style="--nature:${nature.color}" data-nature-toggle data-tooltip="${nature.name}: +2–6 de dano mágico por 10 MP. ${nature.effect}"
      ${!heroTurn || currentHunter.mana < 10 ? "disabled" : ""} aria-label="Ativar ${nature.name}">
      <img class="nature-symbol" src="assets/natures/icon${battle.natureOn ? "-c" : ""}-${nature.id}.svg" alt=""></button>` : ""}
    <div class="action-menu">
      <button type="button" class="action-button ${battle.menu === "arma" ? "selected" : ""}
        ${battle.tutorial && heroTurn && !battle.menu && !battle.lockPotion ? "tutorial-glow" : ""}"
        data-menu="arma" ${heroTurn && !battle.lockPotion ? "" : "disabled"}><span class="action-icon"><svg viewBox="0 0 24 24"><path d="M5 19 17 7l2-2-1 5L8 20l-3-1Z"/><path d="m4 15 5 5"/></svg></span><span class="action-label">Arma</span></button>
      <button type="button" class="action-button ${battle.menu === "habilidades" ? "selected" : ""}"
        data-menu="habilidades" ${heroTurn && !battle.lockPotion ? "" : "disabled"}><span class="action-icon"><svg viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/></svg></span><span class="action-label">Habilidades</span></button>
      <button type="button" class="action-button ${battle.menu === "itens" ? "selected" : ""}"
        data-menu="itens" ${heroTurn ? "" : "disabled"}
        ${""}><span class="action-icon"><svg viewBox="0 0 24 24"><path d="M10 3h4M11 3v5l-3.5 6a4.5 4.5 0 1 0 9 0L13 8V3"/><path d="M8 15h8"/></svg></span><span class="action-label">Itens</span></button>
      <button type="button" class="action-button" data-flee ${battle.repeat && heroTurn ? "" : "disabled"} title="${battle.repeat ? "Fugir da batalha" : "Impossível fugir desta missão"}"><span class="action-icon"><svg viewBox="0 0 24 24"><path d="M4 16c4 0 6-1 8-4l2-3 2 2-1 3h5v4H9l-1-2H4v-4Z"/></svg></span><span class="action-label">Fugir</span></button>
    </div>${panel}`;
  document.querySelectorAll("[data-menu]").forEach((button) =>
    button.addEventListener("click", () => {
      battle.menu = battle.menu === button.dataset.menu ? null : button.dataset.menu;
      if (battle.menu !== "arma") { battle.selectedSkill = null; battle.targeting = false; }
      if (battle.tutorial && battle.menu === "arma") {
        battleHint("Escolha o golpe da sua arma.");
      }
      renderBattle();
    }));
  document.querySelectorAll("[data-skill]").forEach((button) =>
    button.addEventListener("click", () => selectSkill(Number(button.dataset.skill))));
  document.querySelectorAll("[data-nature-toggle]").forEach((button) => {
    let pressTimer = null;
    button.addEventListener("pointerdown", () => {
      pressTimer = setTimeout(() => button.classList.add("show-tip"), 550);
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) =>
      button.addEventListener(ev, () => {
        clearTimeout(pressTimer);
        button.classList.remove("show-tip");
      }));
  });
  document.querySelectorAll("[data-nature-toggle]").forEach((button) =>
    button.addEventListener("click", () => {
      battle.natureOn = !battle.natureOn;
      const nature = NATURES.find((n) => n.id === currentHunter.nature);
      battleHint(null);
      renderBattle();
    }));
  document.querySelector("[data-flee]")?.addEventListener("click", () => { if (battle.repeat) exitBattle(); });
  document.querySelectorAll("[data-use-item]").forEach((button) =>
    button.addEventListener("click", () => useBattleItem(button.dataset.useItem)));
}

async function useBattleItem(itemId) {
  const index = currentHunter.inventory.findIndex((item) => item.id === itemId);
  if (index < 0 || battle.turn !== "hero") return;
  const item = currentHunter.inventory[index];
  battle.turn = "resolving";
  battle.camTarget = "hero";
  battleHint(null);
  currentHunter.inventory.splice(index, 1);
  persistInventory();
  const stats = derivedStats(currentHunter.attributes);
  const healed = Math.min(item.heal || 0, stats.hpMax - currentHunter.hp);
  currentHunter.hp += healed;
  battle.lockPotion = false;
  floatSkillName(item.name, "heroSprite", true);
  floatText("heroSprite", `+${healed}`, "heal");
  battleLog(`Você usou ${item.name} e recuperou ${healed} de HP.`);
  renderBattle();
  await sleep(850);
  battle.turn = null;
  renderBattle();
  continueAfterHero();
}

function selectSkill(index) {
  battle.selectedSkill = index;
  battle.targeting = true;
  if (battle.tutorial) battleHint("Agora clique no Presa de Aço para atacar.");
  renderBattle();
}

async function beginRound() {
  while (!battle.over) {
    if (battle.levelUpWait) { await battle.levelUpWait; battle.levelUpWait = null; }
    const entry = battle.queue[0];
    battle.turn = entry.id;
    battle.round = Math.floor(battle.acts / battle.queue.length) + 1;
    renderBattle();
    if (entry.id === "hero") await heroTurnStart();
    else {
      const wolf = battle.enemies.find((w) => w.id === entry.id);
      if (wolf && !wolf.dead) await wolfTurn(wolf);
    }
    if (battle.over) return;
    // Quem jogou vai para o final da fila; o próximo sobe.
    const acted = battle.queue.shift();
    const actedWolf = battle.enemies.find((w) => w.id === acted.id);
    if (!actedWolf || !actedWolf.dead) battle.queue.push(acted);
    battle.acts += 1;
    if (battle.acts % battle.queue.length === 0) {
      for (const name of Object.keys(battle.cooldowns)) {
        if (battle.cooldowns[name] > 0) battle.cooldowns[name] -= 1;
      }
    }
    battle.turn = null;
    renderBattle();
    await sleep(250);
  }
}

async function heroTurnStart() {
  battle.camTarget = null;
  if (battle.playerBleed) {
    currentHunter.hp -= battle.playerBleed.dmg;
    floatText("heroSprite", `-${battle.playerBleed.dmg}`, "bleed");
    battleLog(`Sangramento: você perde ${battle.playerBleed.dmg} de HP.`);
    battle.playerBleed = null;
    renderBattle();
    if (currentHunter.hp <= 0) return battleDefeat();
    await sleep(650);
  }
  battle.selectedSkill = null;
  battle.dodgeBuff = 0;
  battle.shield = 0;
  const stats = derivedStats(currentHunter.attributes);
  const hasPotion = currentHunter.inventory.some((item) => item.id === "pocao-hp-pequena");
  battle.lockPotion = hasPotion && currentHunter.hp <= Math.ceil(stats.hpMax * 0.35);
  if (battle.lockPotion) {
    battle.menu = "itens";
    battleHint("Seu HP está baixo. Use a Poção de HP (P) em Itens para continuar.");
    renderBattle();
    return;
  }
  if (battle.tutorial) {
    battleHint(battle.menu === "arma"
      ? "Sua vez. Escolha o golpe e clique no alvo."
      : battle.round === 1
        ? "Sua vez. Clique em Arma para ver os golpes da sua arma."
        : "Sua vez de novo. Arma, golpe e clique no lobo.");
  }
  renderBattle();
}

function applyNatureEffect(nature, wolf, bonus) {
  const stats = derivedStats(currentHunter.attributes);
  const heal = (amount) => {
    const healed = Math.min(amount, stats.hpMax - currentHunter.hp);
    if (healed > 0) {
      currentHunter.hp += healed;
      floatText("heroSprite", `+${healed}`, "heal");
    }
    return healed;
  };
  if (nature.id === "fogo" && chance(20)) {
    wolf.burn = { dmg: 3, turns: 2 };
    battleLog("Queimando: o Presa de Aço pegou fogo."); floatText(`${wolf.id}Sprite`, "Queimando!", "fx-proc burn");
  } else if (nature.id === "gelo" && chance(25)) {
    if (wolf.chilled) {
      wolf.chilled = 0; wolf.frozen = true;
      battleLog("Congelado: o Presa de Aço virou uma estátua de gelo."); floatText(`${wolf.id}Sprite`, "Congelado!", "fx-proc frozen"); resortQueue();
    } else {
      wolf.chilled = 2;
      battleLog("Resfriado: a Agilidade do Presa de Aço caiu pela metade."); floatText(`${wolf.id}Sprite`, "Lento!", "fx-proc chilled"); resortQueue();
    }
  } else if (nature.id === "raio") {
    if (chance(10)) {
      wolf.paralyzed = true;
      battleLog("Paralisado: o Presa de Aço não consegue se mover."); floatText(`${wolf.id}Sprite`, "Paralisado!", "fx-proc paralyzed");
    }
    let jumps = 0;
    const jumpChances = [20, 15, 10];
    let from = wolf;
    while (jumps < 3 && chance(jumpChances[jumps])) {
      const adjacent = battle.enemies.filter((w) => !w.dead && w !== from);
      if (!adjacent.length) break;
      const target = adjacent[0];
      target.hp -= bonus;
      floatText(`${target.id}Sprite`, `-${bonus}`, "crit");
      battleLog(`O raio saltou e causou ${bonus} de dano mágico em outro Presa.`);
      if (target.hp <= 0 && !target.dead) { target.dead = true; awardKillXp(target); }
      from = target;
      jumps += 1;
    }
  } else if (nature.id === "terra" && chance(15)) {
    wolf.stunned = true;
    battleLog("Atordoado: o Presa de Aço cambaleia."); floatText(`${wolf.id}Sprite`, "Atordoado!", "fx-proc stunned");
  } else if (nature.id === "vento" && chance(15)) {
    const cut = roll(1, 3);
    wolf.hp -= cut;
    floatText(`${wolf.id}Sprite`, `-${cut}`);
    battle.dodgeBuff = 10;
    battleLog(`Impulsionado: corte de vento de ${cut} e +10% de esquiva até sua próxima rodada.`); floatText("heroSprite", "Impulsionado!", "fx-proc wind");
  } else if (nature.id === "luz" && chance(20)) {
    heal(Math.ceil(bonus / 2));
    if (battle.playerBleed) {
      battle.playerBleed = null;
      battleLog("Benção: você se curou e o Sangramento foi removido.");
    } else battleLog("Benção: a luz fechou suas feridas.");
    floatText("heroSprite", "Benção!", "fx-proc light");
  } else if (nature.id === "sombras" && chance(20)) {
    heal(bonus);
    battleLog("Dreno: as sombras roubaram vida para você."); floatText("heroSprite", "Dreno!", "fx-proc shadow");
  } else if (nature.id === "reforco" && chance(20)) {
    battle.shield = bonus;
    battleLog(`Posturado: escudo de ${bonus} até a próxima rodada.`); floatText("heroSprite", "Posturado!", "fx-proc posture");
  }
}

async function playerAttack(targetId) {
  const wolf = battle.enemies.find((w) => w.id === targetId && !w.dead);
  if (!wolf) return;
  const spriteId = `${wolf.id}Sprite`;
  const weapon = equippedItem("arma1");
  const skill = weapon.skills[battle.selectedSkill];
  battle.lastSkill = battle.selectedSkill;
  battle.targeting = false;
  battle.turn = "resolving";
  battle.camTarget = "hero";
  battleHint(null);
  if (skill.mpCost) currentHunter.mana -= skill.mpCost;
  const nature = battle.natureOn ? NATURES.find((n) => n.id === currentHunter.nature) : null;
  if (nature) currentHunter.mana = Math.max(0, currentHunter.mana - 10);
  if (skill.cooldown) battle.cooldowns[skill.name] = skill.cooldown;
  registerWeaponUse(weapon);
  floatSkillName(skill.name);
  renderBattle();
  if (window.matchMedia("(max-width: 820px)").matches) {
    await sleep(750);
    battle.camTarget = "enemy";
    renderBattle();
    await sleep(750);
  } else await sleep(420);
  const wolfDodge = dodgeChance(PRESA.attributes.agilidade) + PRESA.dodgeBonus;
  const dodged = chance(wolfDodge);
  $("heroSprite").classList.add("attacking");
  if (!dodged) skillEffect(skill.name, spriteId);
  setTimeout(() => $("heroSprite")?.classList.remove("attacking"), 550);
  if (dodged) {
    floatText(spriteId, "Esquivou");
    battleLog(`O Presa de Aço desviou do seu ${skill.name}.`);
  } else {
    let dmg = rollSkillDamage(skill, currentHunter.attributes);
    const crit = chance(critChance(currentHunter.attributes.percepcao ?? 1));
    if (crit) dmg = dmg * 2;
    let natureBonus = 0;
    if (nature) natureBonus = Math.floor(roll(2, 6) * (1 + damageBonusPct(currentHunter.attributes.intelecto) / 100));
    wolf.hp -= dmg + natureBonus;
    $(spriteId).classList.add("hit");
    floatText(spriteId, `${crit ? "Crítico! " : ""}-${dmg}${natureBonus ? `<span class="bonus-dmg">-${natureBonus}</span>` : ""}`, crit ? "crit" : "");
    battleLog(`Você usou ${skill.name} e causou ${dmg} de dano${crit ? " crítico" : ""}${natureBonus ? ` + ${natureBonus} mágico` : ""}.`);
    if (skill.name === "Apunhalar" && chance(10) && wolf.hp > 0) {
      wolf.bleed = { dmg: 3, turns: 2 }; floatText(spriteId, "Sangrando!", "fx-proc bleed");
      battleLog("O Presa de Aço está sangrando.");
    }
    if (nature && wolf.hp > 0) applyNatureEffect(nature, wolf, natureBonus);
    setTimeout(() => $(spriteId)?.classList.remove("hit"), 400);
  }
  if (wolf.hp <= 0 && !wolf.dead) {
    wolf.dead = true;
    awardKillXp(wolf);
    battleLog("Um Presa de Aço caiu.");
  }
  battle.natureOn = false;
  battle.tutorial = battle.phase === 1 ? false : battle.tutorial;
  renderBattle();
  await sleep(800);
  if (battle.enemies.every((w) => w.dead)) return battleVictory();
  battle.turn = null;
  renderBattle();
  continueAfterHero();
}

let heroResolve = null;
function continueAfterHero() { heroResolve?.(); }
// A vez do herói espera o clique do jogador.
const originalHeroTurnStart = heroTurnStart;
heroTurnStart = async function () {
  await originalHeroTurnStart();
  if (!battle.over) await new Promise((resolve) => { heroResolve = resolve; });
};

async function wolfTurn(wolf) {
  battle.camTarget = "enemy";
  renderBattle();
  const spriteId = `${wolf.id}Sprite`;
  if (wolf.burn) {
    wolf.hp -= wolf.burn.dmg;
    floatText(spriteId, `-${wolf.burn.dmg}`, "bleed");
    battleLog(`Queimando: o Presa de Aço perde ${wolf.burn.dmg} de HP.`);
    wolf.burn.turns -= 1;
    if (wolf.burn.turns <= 0) wolf.burn = null;
    renderBattle();
    await sleep(600);
    if (wolf.hp <= 0) {
      wolf.dead = true;
      awardKillXp(wolf);
      if (battle.enemies.every((w) => w.dead)) battleVictory();
      return;
    }
  }
  const skip = wolf.frozen ? "Congelado" : wolf.paralyzed ? "Paralisado" : wolf.stunned ? "Atordoado" : null;
  if (skip) {
    wolf.frozen = wolf.paralyzed = wolf.stunned = false;
    if (wolf.chilled) wolf.chilled -= 1;
    battleLog(`${skip}: o Presa de Aço perdeu a rodada.`);
    floatText(spriteId, skip);
    renderBattle();
    await sleep(800);
    return;
  }
  if (wolf.bleed) {
    wolf.hp -= wolf.bleed.dmg;
    floatText(spriteId, `-${wolf.bleed.dmg}`, "bleed");
    battleLog(`Sangramento: o Presa de Aço perde ${wolf.bleed.dmg} de HP.`);
    wolf.bleed.turns -= 1;
    if (wolf.bleed.turns <= 0) wolf.bleed = null;
    if (wolf.hp <= 0) {
      wolf.dead = true;
      awardKillXp(wolf);
      battleLog("Um Presa de Aço caiu.");
      renderBattle();
      await sleep(650);
      if (battle.enemies.every((w) => w.dead)) battleVictory();
      return;
    }
    renderBattle();
    await sleep(650);
  }
  if (battle.tutorial && battle.phase === 1 && battle.round === 1) {
    battleHint("O Presa de Aço é mais rápido que você e ataca primeiro.");
    await sleep(1100);
  }
  if (wolf.elite && battle.round >= 3 && !battle.summoned && !wolf.channeling) {
    wolf.channeling = 2;
    floatSkillName("Chamado da Matilha", spriteId);
    battleLog("O Elite ergue a cabeça e uiva: Chamado da Matilha! Ele fica vulnerável enquanto chama.");
    battleHint("Chamado da Matilha: o Elite vai passar 2 rodadas uivando sem atacar — aproveite! Na terceira, outro Presa chega.");
    renderBattle();
    await sleep(1000);
    return;
  }
  if (wolf.channeling) {
    wolf.channeling -= 1;
    if (wolf.channeling > 0) {
      battleLog("O uivo ecoa pelo B1... algo se aproxima.");
      await sleep(800);
      return;
    }
    battle.summoned = true;
    const pup = makeWolf("wolfPup", "assets/presa-3.svg", 0);
    battle.enemies.push(pup);
    battle.queue.push({ id: pup.id, name: PRESA.name, agi: PRESA.attributes.agilidade });
    const cells = {};
    for (const w of battle.enemies) {
      cells[w.row] = `
      <div class="combatant wolf ${w.elite ? "elite" : ""} ${w.dead ? "dead" : ""}"
        id="${w.id}Sprite" data-enemy="${w.id}">
        <div class="nameplate">
          <div class="enemy-effects" id="${w.id}Effects"></div>
          <strong>${w.elite ? "Presa de Aço Elite" : PRESA.name} ${rankTag(PRESA.rank)}</strong>
          <div class="bar bar-hp"><i id="${w.id}HpFill"></i></div></div>
        <img src="${w.sprite}" alt="${PRESA.name}">
      </div>`;
    }
    battleGrid("enemyGrid", cells, "enemy");
    const pupEl = $("wolfPupSprite");
    pupEl?.classList.add("summoning");
    setTimeout(() => pupEl?.classList.remove("summoning"), 1050);
    document.querySelectorAll("[data-enemy]").forEach((el) =>
      el.addEventListener("click", () => {
        if (battle?.turn === "hero" && battle.selectedSkill !== null && !battle.lockPotion) {
          playerAttack(el.dataset.enemy);
        }
      }));
    battleLog("Um Presa de Aço respondeu ao chamado!");
    battleHint("O reforço chegou. Termine os dois para fechar o tutorial.");
    renderBattle();
    await sleep(900);
    return;
  }
  const pattern = ["Mordida", "Arranhão", "Arranhão"];
  const attack = pattern[wolf.pattern % pattern.length];
  wolf.pattern += 1;
  floatSkillName(attack, spriteId);
  if (window.matchMedia("(max-width: 820px)").matches) {
    await sleep(750);
    battle.camTarget = "hero";
    renderBattle();
    await sleep(750);
  } else await sleep(420);
  const playerDodge = dodgeChance(currentHunter.attributes.agilidade ?? 1) + (battle.dodgeBuff || 0);
  const dodged = chance(playerDodge);
  $(spriteId).classList.add("attacking");
  if (!dodged) skillEffect(attack, "heroSprite");
  setTimeout(() => $(spriteId)?.classList.remove("attacking"), 550);
  if (dodged) {
    floatText("heroSprite", "Esquivou");
    battleLog(`Você desviou do ${attack} do Presa de Aço.`);
  } else {
    let dmg = (attack === "Mordida" ? roll(4, 8) : roll(2, 5)) + (wolf.dmgBonus || 0);
    if (attack === "Mordida" && battle.playerBleed) dmg += 2;
    if (attack === "Arranhão" && wolf.hp < 8) dmg += 1; // Frenesi
    const defense = equippedItem("arma2")?.defense || 0;
    dmg = applyDefense(dmg, defense);
    if (battle.shield > 0) {
      const absorbed = Math.min(battle.shield, dmg);
      battle.shield -= absorbed;
      dmg -= absorbed;
      if (absorbed) battleLog(`Seu escudo absorveu ${absorbed} de dano.`);
    }
    const hasPotion = currentHunter.inventory.some((item) => item.id === "pocao-hp-pequena");
    if (hasPotion && battle.phase < 3) dmg = Math.min(dmg, Math.max(0, currentHunter.hp - 1));
    currentHunter.hp -= dmg;
    $("heroSprite").classList.add("hit");
    floatText("heroSprite", `-${dmg}`);
    battleLog(`O Presa de Aço usou ${attack} e causou ${dmg} de dano.`);
    if (attack === "Arranhão" && chance(20) && !battle.playerBleed) {
      battle.playerBleed = { dmg: 2, turns: 1 }; floatText("heroSprite", "Sangrando!", "fx-proc bleed");
      battleLog("Você está sangrando.");
    }
    setTimeout(() => $("heroSprite")?.classList.remove("hit"), 400);
  }
  if (wolf.chilled) wolf.chilled -= 1;
  renderBattle();
  await sleep(850);
  if (currentHunter.hp <= 0) battleDefeat();
}

function floatSkillName(name, targetId = "heroSprite", slow = false) {
  const el = document.createElement("span");
  el.className = `float-skill anchored ${slow ? "slow" : ""}`;
  el.textContent = name;
  $(targetId).append(el);
  setTimeout(() => el.remove(), slow ? 2500 : 2000);
}
function preloadBattleAnimations() {
  const urls = ["assets/arrow-hit.svg", "assets/bite.svg",
    "assets/staff-hit.svg", "assets/club-hit.svg", "assets/scratch.svg", "assets/sword-cut.svg"];
  for (const url of urls) { const img = new Image(); img.src = url; gifSrc(img, url); }
}
const gifCache = {};
async function gifSrc(img, file) {
  if (!gifCache[file]) {
    const text = await (await fetch(file)).text();
    gifCache[file] = text.match(/data:image\/gif;base64,[A-Za-z0-9+/=]+/)?.[0] || file;
  }
  img.src = gifCache[file];
}
function skillEffect(skillName, targetId = "wolf1Sprite") {
  if (skillName === "Dardo de Mana") {
    const scene = $("battleScene").getBoundingClientRect();
    const from = $("heroSprite").getBoundingClientRect();
    const to = $(targetId).getBoundingClientRect();
    const orb = document.createElement("div");
    orb.className = "mana-orb";
    orb.style.left = `${from.left - scene.left + from.width / 2}px`;
    orb.style.top = `${from.top - scene.top + from.height / 3}px`;
    $("battleFloats").append(orb);
    requestAnimationFrame(() => {
      orb.style.left = `${to.left - scene.left + to.width / 2}px`;
      orb.style.top = `${to.top - scene.top + to.height / 2}px`;
    });
    setTimeout(() => { orb.classList.add("burst"); setTimeout(() => orb.remove(), 380); }, 460);
    return;
  }
  if (skillName === "Cajadada" || skillName === "Porrada") {
    const scene = $("battleScene").getBoundingClientRect();
    const target = $(targetId).getBoundingClientRect();
    const img = document.createElement("img");
    gifSrc(img, skillName === "Cajadada" ? "assets/staff-hit.svg" : "assets/club-hit.svg");
    img.className = skillName === "Cajadada" ? "hit-gif-effect small" : "hit-gif-effect";
    img.style.left = `${target.left - scene.left + target.width / 2}px`;
    img.style.top = `${target.top - scene.top + target.height / 2}px`;
    $("battleFloats").append(img);
    setTimeout(() => img.remove(), skillName === "Cajadada" ? 420 : 460);
    return;
  }
  if (skillName === "Disparo") {
    const scene = $("battleScene").getBoundingClientRect();
    const target = $(targetId).getBoundingClientRect();
    const img = document.createElement("img");
    // Gif original, pré-carregado; o parâmetro único reinicia a animação
    // do primeiro quadro e ela é removida antes de poder repetir.
    gifSrc(img, "assets/arrow-hit.svg");
    img.className = "arrow-hit-effect";
    img.style.left = `${target.left - scene.left + target.width / 2}px`;
    img.style.top = `${target.top - scene.top + target.height / 2}px`;
    $("battleFloats").append(img);
    setTimeout(() => img.remove(), 940);
    return;
  }
  if (skillName === "Corte") {
    const scene = $("battleScene").getBoundingClientRect();
    const target = $(targetId).getBoundingClientRect();
    const img = document.createElement("img");
    gifSrc(img, "assets/sword-cut.svg");
    img.className = "sword-cut-effect";
    img.style.left = `${target.left - scene.left + target.width / 2}px`;
    img.style.top = `${target.top - scene.top + target.height / 2}px`;
    $("battleFloats").append(img);
    setTimeout(() => img.remove(), 740);
    return;
  }
  if (skillName === "Arranhão") {
    const scene = $("battleScene").getBoundingClientRect();
    const target = $(targetId).getBoundingClientRect();
    const img = document.createElement("img");
    gifSrc(img, "assets/scratch.svg");
    img.className = "scratch-effect";
    img.style.left = `${target.left - scene.left + target.width / 2}px`;
    img.style.top = `${target.top - scene.top + target.height / 2}px`;
    $("battleFloats").append(img);
    setTimeout(() => img.remove(), 780);
    return;
  }
  if (skillName === "Mordida") {
    const scene = $("battleScene").getBoundingClientRect();
    const target = $(targetId).getBoundingClientRect();
    const img = document.createElement("img");
    gifSrc(img, "assets/bite.svg");
    img.className = "bite-effect";
    img.style.left = `${target.left - scene.left + target.width / 2}px`;
    img.style.top = `${target.top - scene.top + target.height / 2}px`;
    $("battleFloats").append(img);
    setTimeout(() => img.remove(), 850);
    return;
  }
  const fx = { Corte: "fx-slash", Apunhalar: "fx-stab", Arranhão: "fx-slash",
    Mordida: "fx-impact", Cajadada: "fx-impact", "Porrada": "fx-impact",
    "Dardo de Mana": "fx-magic", "Disparo": "fx-arrow" }[skillName] || "fx-impact";
  const scene = $("battleScene").getBoundingClientRect();
  const target = $(targetId).getBoundingClientRect();
  const el = document.createElement("span");
  el.className = `skill-effect ${fx}`;
  el.style.left = `${target.left - scene.left + target.width / 2}px`;
  el.style.top = `${target.top - scene.top + target.height / 2}px`;
  $("battleFloats").append(el);
  setTimeout(() => el.remove(), 650);
}

async function battleVictory() {
  battle.over = true;
  battle.turn = null;
  battleHint(null);
  renderBattle();
  const wolves = battle.enemies.length;
  const xp = battle.xpEarned || 0;
  const gold = battle.phase === 3 ? 55 + (battle.summoned ? 15 : 0) : PRESA.gold * wolves;
  const levels = 0;
  currentHunter.gold += gold;
  await persistHunter();
  if (battle.levelUpWait) { await battle.levelUpWait; battle.levelUpWait = null; }
  await sleep(800);
  const rewards = `<p><strong>Recompensas:</strong> XP ${xp} · Ouro ${gold}</p>${
    levels ? `<p><strong>Você subiu para o nível ${currentHunter.level} e recuperou todo o HP e MP.</strong></p>` : ""}`;
  if (battle.phase === 1) {
    $("battleModalKicker").textContent = "Missão tutorial";
    $("battleModalTitle").textContent = "Presa de Aço derrotado";
    $("battleModalText").innerHTML = `${rewards}
      <p>O lobo desaba sobre os trilhos e o silêncio volta à estação por um instante.
      Mas lá na frente, no escuro do túnel, você ouve garras no concreto e rosnados se
      aproximando: <strong>dois lobos de uma vez</strong>. E não há para onde correr.</p>`;
    $("battleModalActions").innerHTML =
      `<button class="btn-primary" id="battleProceed" type="button">Prosseguir</button>`;
    $("battleModal").classList.remove("hidden");
    $("battleProceed").addEventListener("click", () => {
      $("battleModal").classList.add("hidden");
      startTutorialBattle(false, 2, true);
      battleHint("Dois Presas de Aço de uma vez. Escolha um alvo de cada vez.");
    });
    return;
  }
  if (battle.phase === 2) {
    $("battleModalKicker").textContent = "Despertar";
    $("battleModalTitle").textContent = "Algo mudou em você";
    $("battleModalText").innerHTML = `${rewards}
      <p>Você sente a energia do Sistema fluindo pelo seu corpo, como se cada veia
      tivesse virado um rio de luz. Lá em cima, os deuses observam em silêncio,
      decidindo qual será o seu destino.</p>`;
    $("battleModalActions").innerHTML =
      `<button class="btn-primary" id="battleDestiny" type="button">Decidir meu destino</button>`;
    $("battleModal").classList.remove("hidden");
    $("battleDestiny").addEventListener("click", showAwakeningIntro);
    return;
  }
  $("battleModalKicker").textContent = "Missão tutorial concluída";
  $("battleModalTitle").textContent = "O Elite caiu";
  $("battleModalText").innerHTML = `${rewards}
    <p>O Presa de Aço Elite desaba e o andar fica em silêncio. Você sabe que algo
    grande te espera lá embaixo, mas sente também que ainda não está pronto para
    enfrentar. É hora de voltar para casa e colocar em prática tudo que aprendeu.</p>`;
  $("battleModalActions").innerHTML = `
    <button class="btn-primary" id="battleNextFloor" type="button">Voltar para casa</button>`;
  $("battleModal").classList.remove("hidden");
  $("battleNextFloor").addEventListener("click", exitBattle);
}

function showAwakeningIntro() {
  $("battleModalKicker").textContent = "Despertar";
  $("battleModalTitle").textContent = "Oito caminhos diante de você";
  $("battleModalText").innerHTML = `
    <p>O Sistema apresenta os <strong>oito despertares</strong>. Toque em cada
    símbolo para conhecer seu caminho e escolha livremente <strong>um para si</strong>.</p>
    <p>O despertar representa as habilidades que o Sistema concede a você —
    diferente da sua classe, que é o seu jeito de lutar. Com ele, você terá
    acesso a diversas habilidades que seguem por rotas diferentes, e caberá
    a você traçar o seu próprio caminho.</p>
    <p>Independente do despertar, o caminho quem cria é o próprio jogador.
    Você pode escolher o Fogo e usá-lo para dano em área, queimadura, cura,
    buff em ataques — a natureza é o começo, não o limite.</p>`;
  $("battleModalActions").innerHTML =
    `<button class="btn-primary" id="battleDraw" type="button">Ver os oito caminhos</button>`;
  $("battleModal").classList.remove("hidden");
  $("battleDraw").addEventListener("click", showNatureStar);
}

function showNatureStar() {
  const order = ["fogo", "raio", "luz", "terra", "vento", "gelo", "sombras", "reforco"];
  const natures = order.map((id) => NATURES.find((n) => n.id === id));
  $("battleModalKicker").textContent = "Despertar";
  $("battleModalTitle").textContent = "Escolha seu caminho";
  const lines = natures.map((nature, i) => {
    const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const x = 50 + Math.cos(angle) * 34.5;
    const y = 50 + Math.sin(angle) * 34.5;
    return `<line x1="50" y1="50" x2="${x}" y2="${y}" stroke="${nature.color}" />`;
  }).join("");
  const nodes = natures.map((nature, i) => {
    const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const x = 50 + Math.cos(angle) * 38;
    const y = 50 + Math.sin(angle) * 38;
    return `<button type="button" class="nature-star-node" data-star="${nature.id}"
      style="--nature:${nature.color};left:${x}%;top:${y}%" title="${nature.name}"
      aria-label="Ver ${nature.name}">
      <img src="assets/natures/icon-c-${nature.id}.svg" alt="">
      <span>${nature.name}</span></button>`;
  }).join("");
  const renderStar = () => {
    $("battleModalText").innerHTML = `
      <div class="nature-star">
        <svg class="nature-star-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
        <span class="nature-star-core" aria-hidden="true"></span>
        ${nodes}
      </div>
      <p class="nature-note">Toque em um símbolo para conhecer seu caminho.</p>`;
    $("battleModalActions").innerHTML = "";
    document.querySelectorAll("[data-star]").forEach((node) =>
      node.addEventListener("click", () =>
        openDetail(natures.find((n) => n.id === node.dataset.star))));
  };
  const openDetail = (nature) => {
    $("battleModalText").innerHTML = `
      <div class="nature-card open" style="--nature:${nature.color}">
        <div class="nature-card-head">
          <img class="nature-symbol" src="assets/natures/icon-c-${nature.id}.svg" alt="">
          <strong>${nature.name}</strong>
        </div>
        <div class="nature-pages" id="naturePages">
          <div class="nature-page">
            <span>${nature.intro}</span>
            <small class="nature-effect">${nature.effect}</small>
            <small class="nature-swipe-hint">Deslize para ver os caminhos →</small>
          </div>
          <div class="nature-page">
            <strong class="nature-paths-title">Caminhos de ${nature.name}</strong>
            ${(nature.paths || []).map((path) => `
              <div class="nature-path" style="--path:${path.color || nature.color}">
                <strong>${path.name}</strong>
                <small>${path.principle}</small>
              </div>`).join("")}
          </div>
        </div>
        <div class="nature-pages-nav">
          <button type="button" class="nature-page-arrow" id="naturePagePrev" aria-label="Página anterior">‹</button>
          <span class="nature-dot active"></span><span class="nature-dot"></span>
          <button type="button" class="nature-page-arrow" id="naturePageNext" aria-label="Ver caminhos">›</button>
        </div>
      </div>`;
    $("battleModalActions").innerHTML = `
      <button type="button" class="btn-ghost" id="natureBack">Ver todos</button>
      <button type="button" class="btn-primary" id="natureChoose">
        Tomar ${nature.name} para mim</button>`;
    $("natureBack").addEventListener("click", renderStar);
    const pages = $("naturePages");
    const dots = document.querySelectorAll(".nature-dot");
    const goPage = (i) => pages.scrollTo({ left: i * pages.clientWidth, behavior: "smooth" });
    $("naturePagePrev").addEventListener("click", (e) => { e.stopPropagation(); goPage(0); });
    $("naturePageNext").addEventListener("click", (e) => { e.stopPropagation(); goPage(1); });
    pages.addEventListener("scroll", () => {
      const i = Math.round(pages.scrollLeft / pages.clientWidth);
      dots.forEach((d, j) => d.classList.toggle("active", i === j));
    }, { passive: true });
    document.querySelector(".nature-card-head").addEventListener("click", renderStar);
    $("natureChoose").addEventListener("click", async (event) => {
      event.stopPropagation();
      currentHunter.nature = nature.id;
      await persistHunter();
      $("battleModal").classList.add("hidden");
      startTutorialBattle(false, 3, true);
      battleHint(`Presa de Aço Elite! O botão quadrado ao lado da caixa de ações ativa ${nature.name}: +2–6 de dano mágico no golpe por 10 MP. ${nature.effect}`);
    });
  };
  renderStar();
  $("battleModal").classList.remove("hidden");
  battleHint(null);
}

function battleDefeat() {
  battle.over = true;
  battle.turn = null;
  battleHint(null);
  renderBattle();
  $("battleModalKicker").textContent = "Missão tutorial";
  $("battleModalTitle").textContent = "Você caiu";
  $("battleModalText").innerHTML =
    `<p>O Presa de Aço foi mais forte desta vez. O Sistema não aceita esse fim — levante e tente de novo.</p>`;
  $("battleModalActions").innerHTML = `
    <button class="btn-primary" id="battleRetry" type="button">Tentar de novo</button>
    <button class="btn-ghost" id="battleBack" type="button">Voltar ao painel</button>`;
  $("battleModal").classList.remove("hidden");
  $("battleRetry").addEventListener("click", () => {
    $("battleModal").classList.add("hidden");
    startTutorialBattle(false);
  });
  $("battleBack").addEventListener("click", exitBattle);
}

function exitBattle() {
  const nav = document.querySelector(".bottomnav");
  if (nav && nav.parentElement !== document.body) document.body.append(nav);
  document.body.classList.remove("battle-active");
  $("battleModal").classList.add("hidden");
  $("battleView").classList.add("hidden");
  battle = null;
  renderDashboard();
  showDashboardView("inicio");
  document.body.classList.remove("battle-active");
  document.querySelectorAll(".bottomnav, .topnav").forEach((el) => el.style.removeProperty("display"));
}
