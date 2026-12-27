// Arise — dados base do jogo (aptidões, atributos e caçador inicial).
// Atributos iguais aos da versão Roblox: Força, Vitalidade, Intelecto,
// Agilidade e Percepção, todos começando em 1, com bônus da aptidão.

export const ATTRIBUTES = [
  { key: "forca", label: "Força", short: "FOR" },
  { key: "vitalidade", label: "Vitalidade", short: "VIT" },
  { key: "intelecto", label: "Intelecto", short: "INT" },
  { key: "agilidade", label: "Agilidade", short: "AGI" },
  { key: "percepcao", label: "Percepção", short: "PER" }
];

// Aptidões provisórias — fácil renomear/rebalancear aqui sem tocar nas telas.
// bonus: pontos extras sobre a base 1 de cada atributo.
export const APTITUDES = [
  {
    id: "vanguardista",
    name: "Vanguardista",
    title: "A muralha da linha de frente",
    description: "Aguenta o impacto dos portais para que o resto da equipe sobreviva. Defesa e vida acima da média.",
    color: "#60a5fa",
    bonus: { vitalidade: 2, forca: 1 }
  },
  {
    id: "lutador",
    name: "Lutador",
    title: "Punhos que quebram masmorras",
    description: "Dano físico direto e presença constante no combate. Simples, brutal e confiável.",
    color: "#fb923c",
    bonus: { forca: 2, vitalidade: 1 }
  },
  {
    id: "assassino",
    name: "Assassino",
    title: "A lâmina que ninguém vê",
    description: "Velocidade, crítico e o primeiro golpe. Termina a luta antes que ela comece.",
    color: "#a78bfa",
    bonus: { agilidade: 2, percepcao: 1 }
  },
  {
    id: "mago",
    name: "Mago",
    title: "O portal responde a você",
    description: "Mana profunda e dano em área. Frágil de perto, devastador de longe.",
    color: "#e879f9",
    bonus: { intelecto: 2, percepcao: 1 }
  },
  {
    id: "atirador",
    name: "Atirador",
    title: "Um tiro, um núcleo",
    description: "Precisão cirúrgica à distância. Enxerga o ponto fraco antes de todo mundo.",
    color: "#4ade80",
    bonus: { percepcao: 2, agilidade: 1 }
  },
  {
    id: "curandeiro",
    name: "Curandeiro",
    title: "Nenhum caçador fica para trás",
    description: "Sustenta a equipe dentro do portal e transforma derrota certa em volta para casa.",
    color: "#facc15",
    bonus: { intelecto: 1, vitalidade: 1, percepcao: 1 }
  }
];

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
  const attrs = hunter.attributes || {};
  return {
    hpMax: 100 + Math.max(0, (attrs.vitalidade || 1) - 1) * 10,
    manaMax: 100 + Math.max(0, (attrs.intelecto || 1) - 1) * 10,
    energyMax: 100
  };
}

export function xpForNextLevel(level) {
  return 100 + (level - 1) * 50;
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
      {
        id: "faca-de-ferro",
        name: "Faca de Ferro",
        type: "arma",
        rank: "F",
        damage: "1–3",
        equipped: false
      }
    ],
    guildId: null
  };
}

export function validateNickname(nickname) {
  const name = (nickname || "").trim();
  if (name.length < 3 || name.length > 20) return "Seu nickname deve ter entre 3 e 20 caracteres.";
  if (!/^[\p{L}\p{N}_ -]+$/u.test(name)) return "Use apenas letras, números, espaços, hífen ou underline no nickname.";
  return null;
}
