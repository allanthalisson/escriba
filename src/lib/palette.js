// Cores dos grupos: tons "tecido de encadernação", todos com contraste suficiente para texto claro/escuro.

export const GROUP_COLORS = [
  'oklch(47% 0.14 25)', // oxblood
  'oklch(44% 0.08 155)', // floresta
  'oklch(42% 0.1 255)', // marinho
  'oklch(66% 0.12 80)', // ocre
  'oklch(43% 0.11 330)', // ameixa
  'oklch(52% 0.08 195)', // verde-azulado
  'oklch(57% 0.13 45)', // terracota
  'oklch(52% 0.09 120)', // oliva
  'oklch(54% 0.09 280)', // azul-acinzentado
  'oklch(60% 0.12 8)', // rosa antigo
  'oklch(38% 0.06 215)', // petróleo
  'oklch(73% 0.12 95)', // mostarda
  'oklch(54% 0.07 350)', // malva
  'oklch(40% 0.07 135)', // musgo
];

const LIGHT = new Set([3, 11]);

export const groupColor = (ci = 0) => GROUP_COLORS[((ci % GROUP_COLORS.length) + GROUP_COLORS.length) % GROUP_COLORS.length];

/** Texto legível sobre a cor do grupo. */
export const groupFg = (ci = 0) =>
  LIGHT.has(((ci % GROUP_COLORS.length) + GROUP_COLORS.length) % GROUP_COLORS.length)
    ? 'oklch(22% 0.03 80)'
    : 'oklch(97% 0.012 85)';

// Capas geradas (quando não há imagem): tons de papel/tecido
export const COVER_TONES = [
  ['oklch(36% 0.07 160)', 'oklch(88% 0.05 85)'],
  ['oklch(40% 0.12 25)', 'oklch(92% 0.04 85)'],
  ['oklch(34% 0.08 255)', 'oklch(90% 0.04 85)'],
  ['oklch(82% 0.07 85)', 'oklch(30% 0.06 40)'],
  ['oklch(38% 0.1 330)', 'oklch(92% 0.03 85)'],
  ['oklch(62% 0.11 55)', 'oklch(97% 0.02 85)'],
  ['oklch(30% 0.02 160)', 'oklch(86% 0.08 85)'],
  ['oklch(55% 0.08 195)', 'oklch(97% 0.02 85)'],
];

export const EMOJIS = ['📚', '📖', '🧠', '🔬', '🚀', '🏛️', '🎭', '💼', '🍳', '🎨', '🌍', '💡', '🧭', '⚔️', '🕵️', '🌱', '🧘', '💻', '📜', '🎵', '🏃', '❤️', '🧸', '🔮'];
