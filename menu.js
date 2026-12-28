// Arise — criação do caçador (primeiro acesso) e tela principal.
// O caçador vive em hunters/{uid} no Firestore, com o nickname reservado
// em nicknames/{nicknameLower} na mesma transação (unicidade de verdade).
// Se o Firestore ainda não estiver ativo, o jogador pode testar em modo
// local e sincronizar depois — sem perder o personagem criado.
import { auth, db, friendlyFirestoreError } from "./firebase.js";
import {
  APTITUDES, ATTRIBUTES, EQUIP_SLOTS, ITEM_CATALOG, ITEM_CATEGORIES, aptitudeById,
  baseAttributes, critChance, damageBonusPct, derivedStats, dodgeChance, masteryLevel, masteryProgress,
  newHunter, regenPerTick, skillDps,
  rankColor, validateNickname,
  xpForNextLevel
} from "./game-data.js";
import { onAuthStateChanged, signOut, updateProfile }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc, runTransaction, serverTimestamp, updateDoc }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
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
  localStorage.setItem(localKey(hunter.uid), JSON.stringify(hunter));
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
    await updateDoc(doc(db, "hunters", currentHunter.uid), {
      mastery: currentHunter.mastery, updatedAt: serverTimestamp()
    });
  } catch { /* o uso fica na memória e salva na próxima escrita */ }
  return { level: entry.level, uses: entry.uses, leveledUp };
}
async function persistInventory() {
  if (currentHunter.localOnly) { saveLocalHunter(currentHunter); return; }
  try {
    await updateDoc(doc(db, "hunters", currentHunter.uid), {
      inventory: currentHunter.inventory, updatedAt: serverTimestamp()
    });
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
  $("createHunterLabel").textContent = "Despertando...";

  try {
    if (!localOnly) await withTimeout(saveHunterToCloud(hunter), 9000);
    hunter.localOnly = localOnly;
    if (localOnly) saveLocalHunter(hunter);
    await updateProfile(currentUser, { displayName: nickname }).catch(() => {});
    currentHunter = hunter;
    renderDashboard();
    showScreen("dashboardScreen");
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
    $("createHunterLabel").textContent = "Despertar";
  }
}

/* ---------- Tela principal ---------- */
function renderDashboard() {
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
  $("levelChip").textContent = `Nv. ${hunter.level}`;
  $("xpFill").style.width = pct(hunter.xp, xpNext);
  $("xpText").textContent = `${hunter.xp} / ${xpNext} XP`;
  $("hpFill").style.width = pct(hunter.hp, hpMax);
  $("hpText").textContent = `${hunter.hp}/${hpMax}`;
  $("manaFill").style.width = pct(hunter.mana, manaMax);
  $("manaText").textContent = `${hunter.mana}/${manaMax}`;
  $("goldValue").textContent = hunter.gold;
  $("crystalValue").textContent = hunter.crystals;
  $("localBanner").classList.toggle("hidden", !hunter.localOnly);

  $("attributeGrid").innerHTML = ATTRIBUTES.map((attr) => `
    <button type="button" class="attribute-tile" data-attr="${attr.key}" title="${attr.label}">
      <small>${attr.short}</small>
      <strong>${hunter.attributes[attr.key] ?? 1}</strong>
    </button>`).join("");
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
       `Crítico atual: ${pct(critChance(v))}% (5% base + ${pct(v * 0.1)}% de bônus). +0,1% por ponto.`]]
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
        <span class="skill-damage" data-tip="${breakdown}">DPS ${dps.dps}${skill.mpCost ? ` · ${skill.mpCost} MP` : ""}${skill.cooldown ? ` · recarga ${skill.cooldown}` : ""}</span>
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
      showDashboardView(section);
      return;
    }
    const names = { habilidades: "Habilidades", portais: "Portais", mercado: "Mercado", arena: "Arena", guilda: "Guilda" };
    showToast(`${names[section]} em construção.`);
    $("perfilMenu")?.classList.add("hidden");
  }));
$("perfilToggle")?.addEventListener("click", (event) => {
  event.stopPropagation();
  const menu = $("perfilMenu");
  const open = menu.classList.toggle("hidden") === false;
  $("perfilToggle").setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".bottomnav-group")) $("perfilMenu")?.classList.add("hidden");
});
document.querySelectorAll("[data-soon]").forEach((button) =>
  button.addEventListener("click", () =>
    showToast(`${button.dataset.soon} em construção.`)));
