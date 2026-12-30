// Arise — dados base do jogo (classes, atributos e caçador inicial).
// Combate 100% por turnos: PvE é o jogador contra uma horda de 1 a 6
// criaturas, e cada arma terá suas próprias skills de ataque.
// Atributos iguais aos da versão Roblox: Força, Vitalidade, Intelecto,
// Agilidade e Percepção, todos começando em 1, com bônus da classe.

export const ATTRIBUTES = [
  { key: "forca", label: "Força", short: "FOR" },
  { key: "vitalidade", label: "Vitalidade", short: "VIT" },
  { key: "intelecto", label: "Intelecto", short: "INT" },
  { key: "agilidade", label: "Agilidade", short: "AGI" },
  { key: "percepcao", label: "Percepção", short: "PER" }
];

// Classes — fácil renomear/rebalancear aqui sem tocar nas telas.
// Os ids antigos (vanguardista/curandeiro) ficam por compatibilidade
// com fichas já salvas; o nome exibido é Tanque/Suporte.
// bonus: pontos extras sobre a base 1 de cada atributo.
export const APTITUDES = [
  {
    id: "lutador",
    icon: "assets/icons/lutador.svg",
    name: "Combatente",
    title: "A ponta da lança",
    description: "A vanguarda equilibrada, que transforma força física e domínio de armas em pressão constante no corpo a corpo.",
    starter: [
      { id: "espada-de-ferro", name: "Espada de Ferro", type: "arma", slot: "arma1", category: "armas", weaponCategory: "Espada", image: "assets/items/espada-de-ferro.svg", rank: "E", damage: "5–9", skills: [{ name: "Corte", damage: "5–9", scaling: "forca", mpCost: 0, cooldown: 0, effect: "Realiza um corte simples em um alvo da fileira da frente." }] }
    ],
    color: "#fb923c",
    bonus: { forca: 2, vitalidade: 1 }
  },
  {
    id: "vanguardista",
    icon: "assets/icons/tanque.svg",
    name: "Tanque",
    title: "A Muralha Inquebrável",
    description: "Uma muralha inabalável na linha de frente, criado para absorver impactos massivos e ser o último a cair no campo de batalha.",
    starter: [
      { id: "espada-de-ferro", name: "Espada de Ferro", type: "arma", slot: "arma1", category: "armas", weaponCategory: "Espada", image: "assets/items/espada-de-ferro.svg", rank: "E", damage: "5–9", skills: [{ name: "Corte", damage: "5–9", scaling: "forca", mpCost: 0, cooldown: 0, effect: "Realiza um corte simples em um alvo da fileira da frente." }] },
      { id: "broquel-de-madeira", image: "assets/items/broquel-de-madeira.svg", name: "Broquel de Madeira", type: "escudo", slot: "arma2", category: "armaduras", weaponCategory: "Escudo", rank: "E", defense: 3, skills: [] }
    ],
    color: "#60a5fa",
    bonus: { vitalidade: 2, forca: 1 }
  },
  {
    id: "assassino",
    icon: "assets/icons/assassino.svg",
    name: "Assassino",
    title: "A lâmina que ninguém vê",
    description: "Velocidade, crítico e o primeiro golpe. Termina a luta antes que ela comece.",
    starter: [
      { id: "faca-de-ferro", name: "Faca de Ferro", type: "arma", slot: "arma1", category: "armas", weaponCategory: "Faca", image: "assets/items/faca-de-ferro.svg", rank: "E", damage: "3–6", skills: [{ name: "Apunhalar", damage: "3–6", scaling: "forca", mpCost: 0, cooldown: 0, effect: "Apunhala um alvo da fileira da frente. 10% de chance de causar Sangramento." }] }
    ],
    color: "#a78bfa",
    bonus: { agilidade: 2, percepcao: 1 }
  },
  {
    id: "mago",
    icon: "assets/icons/mago.svg",
    name: "Mago",
    title: "O artilheiro arcano",
    starter: [
      { id: "cajado-de-madeira", image: "assets/items/cajado-de-madeira.svg", name: "Cajado de Madeira", type: "arma", slot: "arma1", category: "armas", weaponCategory: "Cajado", rank: "E", damage: "5–11", skills: [{ name: "Dardo de Mana", damage: "5–11", scaling: "intelecto", mpCost: 2, cooldown: 0, effect: "Dispara um dardo de mana em um alvo de qualquer fileira." }, { name: "Cajadada", damage: "1–3", scaling: "forca", mpCost: 0, cooldown: 0, effect: "Dá uma cajadada em um alvo da fileira da frente." }] }
    ],
    description: "Mana profunda e dano em área. Frágil de perto, devastador de longe.",
    color: "#e879f9",
    bonus: { intelecto: 2, percepcao: 1 }
  },
  {
    id: "atirador",
    icon: "assets/icons/atirador.svg",
    name: "Atirador",
    title: "O predador de longa distância",
    starter: [
      { id: "arco-de-madeira", image: "assets/items/arco-de-madeira.svg", name: "Arco de Madeira", type: "arma", slot: "arma1", category: "armas", weaponCategory: "Arco", rank: "E", damage: "3–11", skills: [{ name: "Disparo", damage: "3–11", scaling: "percepcao", mpCost: 0, cooldown: 0, effect: "Dispara uma flecha em um alvo de qualquer fileira." }] }
    ],
    description: "Precisão cirúrgica à distância. Enxerga o ponto fraco antes de todo mundo.",
    color: "#4ade80",
    bonus: { percepcao: 2, agilidade: 1 }
  },
  {
    id: "curandeiro",
    icon: "assets/icons/suporte.svg",
    name: "Suporte",
    title: "O protetor invisível",
    description: "O pilar de sustentação, canalizando magia restauradora para fechar feridas fatais, purificar maldições e fortalecer aliados (e a si mesmo).",
    starter: [
      { id: "porrete-de-ferro", name: "Porrete de Ferro", type: "arma", slot: "arma1", category: "armas", weaponCategory: "Porrete", image: "assets/items/porrete-de-ferro.svg", rank: "E", damage: "4–8", skills: [{ name: "Porrada", damage: "4–8", scaling: "forca", mpCost: 0, cooldown: 0, effect: "Dá uma porrada em um alvo da fileira da frente." }] }
    ],
    color: "#facc15",
    bonus: { intelecto: 1, vitalidade: 1, percepcao: 1 }
  }
];


// Ranks do jogo, do mais fraco ao mais forte. Regra visual: colchetes
// só aparecem em tag de Rank, e cada Rank tem sua cor oficial.
export const RANKS = [
  { id: "E", color: "#ffffff", label: "Branco" },
  { id: "D", color: "#fde68a", label: "Amarelo claro" },
  { id: "C", color: "#fdba74", label: "Laranja claro" },
  { id: "B", color: "#d08a4e", label: "Bronze" },
  { id: "A", color: "#d7dde8", label: "Prateado" },
  { id: "S", color: "#ffd700", label: "Dourado" },
  { id: "N", color: "#22e6d6", label: "Turquesa brilhante" },
  { id: "M", color: "#c084fc", label: "Roxo brilhante" }
];
export function rankColor(rank) {
  return (RANKS.find((r) => r.id === rank) || RANKS[0]).color;
}

// Slots de equipamento do boneco do inventário.
export const EQUIP_SLOTS = [
  { id: "cabeca", label: "Cabeça" },
  { id: "peitoral", label: "Peitoral" },
  { id: "braco-esquerdo", label: "Braço E" },
  { id: "braco-direito", label: "Braço D" },
  { id: "calca", label: "Calça" },
  { id: "pes", label: "Pés" },
  { id: "arma1", label: "Arma 1" },
  { id: "arma2", label: "Arma 2" },
  { id: "acessorio1", label: "Acessório" },
  { id: "acessorio2", label: "Acessório" },
  { id: "acessorio3", label: "Acessório" }
];

// Categorias do grid do inventário (filtros).
export const ITEM_CATEGORIES = [
  { id: "todos", label: "Todos" },
  { id: "armas", label: "Armas" },
  { id: "armaduras", label: "Armaduras" },
  { id: "consumiveis", label: "Consumíveis" },
  { id: "eventos", label: "Eventos" },
  { id: "missoes", label: "Missões" }
];


// Catálogo dos itens iniciais: fichas antigas recebem imagem, skills e
// categoria daqui na leitura. Skills de arma não gastam MP (salvo as que
// dizem o custo) e têm cooldown próprio; usar a arma sobe a maestria e
// libera novas skills. Sangramento: dano mínimo da arma que causou, pelos
// próximos 2 turnos do alvo.
export const ITEM_CATALOG = Object.fromEntries(
  APTITUDES.flatMap((a) => a.starter || []).map((item) => [item.id, item])
);


// Maestria por tipo de arma: os usos ACUMULAM — cada número é o total
// necessário para alcançar aquele nível (chegar ao 1 com 10 usos, ao 2
// com 100 no total, ou seja, só mais 90). Começa no 0, o 10 é o máximo:
// 100.000 usos no total, um pináculo para poucos.
export const MASTERY_THRESHOLDS = [10, 100, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
export const MASTERY_MAX = MASTERY_THRESHOLDS.length;
export function masteryLevel(uses) {
  return MASTERY_THRESHOLDS.filter((total) => (uses || 0) >= total).length;
}
export function masteryProgress(uses) {
  const total = uses || 0;
  const level = masteryLevel(total);
  if (level >= MASTERY_MAX) return { level, current: total, needed: null, pct: 100 };
  const needed = MASTERY_THRESHOLDS[level];
  const previous = level === 0 ? 0 : MASTERY_THRESHOLDS[level - 1];
  return {
    level, current: total, needed,
    pct: Math.min(100, ((total - previous) / (needed - previous)) * 100)
  };
}


// Bônus de dano por atributo (Luca, 28/12/2026): +0,2% por ponto do
// atributo do tipo de dano — físico corpo-a-corpo (Força), mágico
// (Intelecto) e físico à distância (Percepção). Não muda a margem da
// arma: aplica sobre o dano sorteado, arredondando para baixo.
export function damageBonusPct(attributeValue) {
  return (attributeValue || 0) * 0.2;
}
export function skillDps(skill, attributes) {
  const [min, max] = String(skill.damage).split("–").map(Number);
  const average = (min + max) / 2;
  const pct = skill.scaling ? damageBonusPct(attributes?.[skill.scaling]) : 0;
  const raw = average * (1 + pct / 100);
  return { min, max, average, pct, raw, dps: Math.floor(raw) };
}
// Combate: sorteia o dano na margem da skill e aplica o bônus % do
// atributo, arredondando para baixo.
export function rollSkillDamage(skill, attributes, random = Math.random) {
  const [min, max] = String(skill.damage).split("–").map(Number);
  const rolled = min + Math.floor(random() * (max - min + 1));
  const pct = skill.scaling ? damageBonusPct(attributes?.[skill.scaling]) : 0;
  return Math.floor(rolled * (1 + pct / 100));
}

export function aptitudeById(id) {
  return APTITUDES.find((a) => a.id === id) || APTITUDES[0];
}

export function baseAttributes(aptitudeId) {
  const attrs = Object.fromEntries(ATTRIBUTES.map((a) => [a.key, 1]));
  const bonus = aptitudeById(aptitudeId).bonus;
  for (const [key, value] of Object.entries(bonus)) attrs[key] += value;
  return attrs;
}

// Derivados: HP/mana partem de 100 (igual ao Roblox) e ganham +10 por
// ponto de Vitalidade/Intelecto acima de 1.
export function derivedStats(hunter) {
  const attrs = hunter?.attributes || hunter || {};
  return {
    hpMax: 100 + Math.max(0, (attrs.vitalidade || 1) - 1) * 10,
    manaMax: 100 + Math.max(0, (attrs.intelecto || 1) - 1) * 10,
    energyMax: 100
  };
}


// Conceitos de atributo (definidos por Luca em 28/12/2026):
// regeneração passiva de HP/MP: 5 a cada 3 min, +1 por ponto acima de 1;
// esquiva: 3% base + 0,1% por ponto de Agilidade;
// crítico: 5% base + 0,05% por ponto de Percepção.
export function regenPerTick(attributeValue) {
  return 5 + Math.max(0, (attributeValue || 1) - 1);
}
export function dodgeChance(agility) {
  return 3 + (agility || 1) * 0.1;
}
export function critChance(perception) {
  return 5 + (perception || 1) * 0.05;
}

// Curva lenta de XP aprovada por Luca em 28/12/2026 (conversa de
// balanceamento): começo rápido, endgame bem mais lento.
// XP para o próximo nível = 100 + 50x + 2x² + 0,04x³, x = nível − 1,
// arredondado para a dezena mais próxima.
export function xpForNextLevel(level) {
  const x = Math.max(0, level - 1);
  return Math.round((100 + 50 * x + 2 * x * x + 0.04 * x ** 3) / 10) * 10;
}

export function newHunter({ uid, nickname, aptitudeId }) {
  const attributes = baseAttributes(aptitudeId);
  const draft = { attributes };
  const { hpMax, manaMax, energyMax } = derivedStats(draft);
  return {
    uid,
    nickname,
    nicknameLower: nickname.trim().toLowerCase(),
    aptitude: aptitudeId,
    rank: "E",
    level: 1,
    xp: 0,
    gold: 100,
    crystals: 0,
    hp: hpMax,
    mana: manaMax,
    energy: energyMax,
    attributes,
    inventory: [
      ...(aptitudeById(aptitudeId).starter || []).map((item) => ({ ...item, equipped: true })),
      { id: "pocao-hp-pequena", name: "Poção de HP (P)", type: "consumivel",
        category: "consumiveis", rank: "E", heal: 50, image: "assets/items/pocao-hp-pequena.svg", equipped: false,
        description: "Recupera 50 de HP ao usar." }
    ],
    mastery: {},
    unspentPoints: 0, // por tipo de arma: { Espada: { level, uses } }
    guildId: null
  };
}

export function validateNickname(nickname) {
  const name = (nickname || "").trim();
  if (name.length < 3 || name.length > 20) return "Seu nickname deve ter entre 3 e 20 caracteres.";
  if (!/^[\p{L}\p{N}_ -]+$/u.test(name)) return "Use apenas letras, números, espaços, hífen ou underline no nickname.";
  return null;
}

// Núcleo de progressão: ganha XP, sobe de nível (+1 em todos os atributos
// e +3 pontos para distribuir por nível). Retorna quantos níveis subiu.
// XP de criatura (fora de recompensas fixas de missão):
// base = 10 + 4×nível + 0,1×nível²; Elite ×3, Chefe ×10;
// diferença de nível: ±2% por nível, limitado a ±20%.
export function creatureBaseXp(creatureLevel) {
  return Math.round(10 + 4 * creatureLevel + 0.1 * creatureLevel ** 2);
}
export function creatureXp(creatureLevel, playerLevel, type = "comum") {
  const multiplier = { comum: 1, elite: 3, chefe: 10 }[type] ?? 1;
  const diffPct = Math.max(-20, Math.min(20, (creatureLevel - playerLevel) * 2));
  return Math.max(1, Math.round(creatureBaseXp(creatureLevel) * multiplier * (1 + diffPct / 100)));
}

export function gainXp(hunter, amount) {
  hunter.xp = (hunter.xp || 0) + amount;
  let levels = 0;
  while (hunter.xp >= xpForNextLevel(hunter.level)) {
    hunter.xp -= xpForNextLevel(hunter.level);
    hunter.level += 1;
    levels += 1;
    for (const attr of ATTRIBUTES) {
      hunter.attributes[attr.key] = (hunter.attributes[attr.key] ?? 1) + 1;
    }
    hunter.unspentPoints = (hunter.unspentPoints || 0) + 3;
  }
  return levels;
}

// Naturezas do despertar: os 8 caminhos na estrela, jogador escolhe 1. Efeitos fixos.
export const NATURES = [
  { id: "fogo", name: "Fogo", color: "#f97316",
    intro: "As chamas queimam dentro de você, buscando um caminho para fora. Queime: para atacar, para curar ou para transformar em cinzas o que está no seu caminho.",
    effect: "Ao reforçar um golpe, 20% de chance de aplicar Queimando no alvo: ele sofre 3 de dano no início de cada um dos próximos 2 turnos dele. Não acumula.",
    paths: [
      { name: "Ídolo Solar", color: "#fde047", principle: "Maior dano e duração por queimadura." },
      { name: "Plasma", color: "#ef4444", principle: "Dano em área elevado." },
      { name: "A Fênix", color: "#f59e0b", principle: "Efeitos curativos." }
    ] },
  { id: "gelo", name: "Gelo", color: "#38bdf8",
    intro: "Seu toque é frio e agora é assim que o mundo responde à você. Que o mundo desacelere pois agora tudo seguirá o seu tempo.",
    effect: "Ao reforçar um golpe, 25% de chance de aplicar Resfriado por 2 rodadas, reduzindo a Agilidade do alvo pela metade. Aplicar Resfriado em quem já está resfriado congela o alvo, que perde 1 rodada.",
    paths: [
      { name: "Zero Absoluto", color: "#e0f7ff", principle: "Maior chance e duração de congelamento." },
      { name: "Gelo Negro", color: "#2563eb", principle: "Dano por congelamento." },
      { name: "Nevasca Eterna", color: "#7dd3fc", principle: "Controle em área: desacelera todos os inimigos." }
    ] },
  { id: "raio", name: "Raio", color: "#facc15",
    intro: "Há uma tempestade presa sob a sua pele, esperando o menor sinal para escapar. Não espere o trovão: seja o relâmpago que chega primeiro e salta de um inimigo ao outro.",
    effect: "Ao reforçar um golpe, 10% de chance de deixar o alvo Paralisado, que perde 1 rodada. Além disso, 20% de chance de o bônus mágico saltar para um inimigo adjacente, com 15% de saltar uma segunda vez e 10% uma terceira.",
    paths: [
      { name: "Para-raios", color: "#fb923c", principle: "Dano por ricochete elevado." },
      { name: "Relâmpago Amarelo", color: "#fde047", principle: "Foco em atacar mais de uma vez na mesma rodada." },
      { name: "Coração da Tempestade", color: "#c084fc", principle: "Iniciativa e dano crítico elevados." }
    ] },
  { id: "terra", name: "Terra", color: "#a16207",
    intro: "Seus pés conhecem o peso do mundo e nada mais consegue tirar você do lugar. Seja a montanha no caminho deles: quem quiser passar, terá que quebrar você primeiro.",
    effect: "Ao reforçar um golpe, 15% de chance de deixar o alvo Atordoado, que perde 1 rodada sem agir.",
    paths: [
      { name: "Montanha Viva", color: "#b45309", principle: "Defesa e escudos elevados." },
      { name: "Terremoto", color: "#9a3412", principle: "Dano em área e atordoamento." },
      { name: "Raiz Ancestral", color: "#65a30d", principle: "Regeneração e sustentação em lutas longas." }
    ] },
  { id: "vento", name: "Vento", color: "#34d399",
    intro: "O ar se move ao seu redor como se reconhecesse um velho amigo. Ninguém prende o vento: esteja em todos os lugares, ataque de onde menos esperam e desapareça antes da resposta.",
    effect: "Ao reforçar um golpe, 15% de chance de ficar Impulsionado: um segundo corte de vento causa 1–3 de dano mágico no alvo e você ganha +10% de esquiva até a sua próxima rodada.",
    paths: [
      { name: "Lâmina do Vendaval", color: "#5eead4", principle: "Cortes de vento extras e dano elevado." },
      { name: "Dança do Céu", color: "#bbf7d0", principle: "Esquiva e mobilidade elevadas." },
      { name: "Olho do Furacão", color: "#10b981", principle: "Controle em área: empurra e desorganiza os inimigos." }
    ] },
  { id: "luz", name: "Luz", color: "#fde68a",
    intro: "Onde você passa, a escuridão aprende a recuar. Cure os feridos, revele o que se esconde e faça as sombras queimarem só por ousarem se aproximar.",
    effect: "Ao reforçar um golpe, 20% de chance de Benção: você se cura em metade do bônus mágico causado e remove 1 efeito negativo seu.",
    paths: [
      { name: "Aurora", color: "#fb7185", principle: "Cura elevada para você e aliados." },
      { name: "Julgamento", color: "#eab308", principle: "Dano sagrado elevado contra as sombras." },
      { name: "Farol", color: "#fcd34d", principle: "Fortalecimento e purificação de efeitos negativos." }
    ] },
  { id: "sombras", name: "Sombras", color: "#8b5cf6",
    intro: "A escuridão não teme você, ela reconhece você. Faça o medo lutar ao seu lado, tome a força dos caídos e suma antes que saibam que você esteve ali.",
    effect: "Ao reforçar um golpe, 20% de chance de Dreno: você se cura no mesmo valor do bônus mágico causado ao alvo.",
    paths: [
      { name: "Senhor dos Caídos", color: "#7c3aed", principle: "Invoca sombras dos inimigos derrotados." },
      { name: "Véu da Noite", color: "#4338ca", principle: "Furtividade e dano crítico elevados." },
      { name: "Fome do Abismo", color: "#c026d3", principle: "Dreno de vida elevado a cada golpe." }
    ] },
  { id: "reforco", name: "Marcial", color: "#f472b6",
    intro: "Seu corpo é a sua arma, a sua armadura e o seu limite, até você decidir quebrá-lo. Cada golpe recebido é só um convite para voltar mais forte.",
    effect: "Ao reforçar um golpe, 20% de chance de ficar Posturado: você ganha um escudo no mesmo valor do bônus mágico causado, que absorve dano até a sua próxima rodada.",
    paths: [
      { name: "Punho de Ferro", color: "#be123c", principle: "Dano corpo a corpo elevado." },
      { name: "Corpo Imortal", color: "#f9a8d4", principle: "Vida e escudos elevados." },
      { name: "Fluxo Perfeito", color: "#e879f9", principle: "Contra-ataques e combos em sequência." }
    ] }
];

// Mitigação: defesa vira % de redução com retorno decrescente.
// redução = defesa / (defesa + 30). Teto de mitigação a definir depois.
export function mitigation(defense) {
  if (!defense || defense <= 0) return 0;
  return defense / (defense + 30);
}
export function applyDefense(damage, defense) {
  return Math.max(1, Math.floor(damage * (1 - mitigation(defense))));
}
