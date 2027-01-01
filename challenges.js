export const CHALLENGE_PACKS = {
  easy: [
    { id: 'e-mug', prompt: 'A coffee mug or teacup', hint: 'Check the kitchen counter or desk.', difficulty: 'easy', points: 100, category: 'Kitchen' },
    { id: 'e-spoon', prompt: 'A metal spoon', hint: 'Usually hanging out in a kitchen drawer.', difficulty: 'easy', points: 100, category: 'Kitchen' },
    { id: 'e-book', prompt: 'A book or notebook', hint: 'Anything with pages and a cover.', difficulty: 'easy', points: 100, category: 'Study' },
    { id: 'e-shoe', prompt: 'A single shoe or slipper', hint: 'Look near the front door.', difficulty: 'easy', points: 100, category: 'Entryway' },
    { id: 'e-pillow', prompt: 'A pillow or cushion', hint: 'Couch or bedroom.', difficulty: 'easy', points: 100, category: 'Living Room' },
    { id: 'e-bottle', prompt: 'A water bottle', hint: 'Keep hydrated — grab yours!', difficulty: 'easy', points: 100, category: 'Everyday' },
    { id: 'e-remote', prompt: 'A TV or AC remote control', hint: 'Lost between the sofa cushions?', difficulty: 'easy', points: 100, category: 'Living Room' },
    { id: 'e-pen', prompt: 'A pen or pencil', hint: 'Desk, bag, or kitchen junk drawer.', difficulty: 'easy', points: 100, category: 'Study' },
    { id: 'e-keys', prompt: 'A set of keys', hint: 'Check pockets, table, or key hook.', difficulty: 'easy', points: 100, category: 'Entryway' },
    { id: 'e-toothbrush', prompt: 'A toothbrush', hint: 'Quick dash to the bathroom!', difficulty: 'easy', points: 100, category: 'Bathroom' },
  ],
  medium: [
    { id: 'm-red-round', prompt: 'Something that is both RED and ROUND', hint: 'Apple, lid, cap, coaster, or ball.', difficulty: 'medium', points: 200, category: 'Combo' },
    { id: 'm-charger', prompt: 'A tangled or coiled charging cable', hint: 'Phone or laptop charger works.', difficulty: 'medium', points: 200, category: 'Tech' },
    { id: 'm-plant', prompt: 'A real houseplant or leaf', hint: 'Balcony, windowsill, or kitchen herbs.', difficulty: 'medium', points: 200, category: 'Nature' },
    { id: 'm-printed-date', prompt: 'Any food package showing an expiry or manufacturing date', hint: 'Zoom in slightly so the date is readable.', difficulty: 'medium', points: 200, category: 'Detective' },
    { id: 'm-scissors', prompt: 'A pair of scissors', hint: 'Stationery drawer or kitchen.', difficulty: 'medium', points: 200, category: 'Utility' },
    { id: 'm-striped', prompt: 'Something with stripes', hint: 'Towel, shirt, notebook, or mug.', difficulty: 'medium', points: 200, category: 'Pattern' },
    { id: 'm-shiny', prompt: 'A shiny metallic object reflecting light', hint: 'Steel container, ladle, watch, or mirror frame.', difficulty: 'medium', points: 200, category: 'Texture' },
    { id: 'm-glasses', prompt: 'A pair of glasses or sunglasses', hint: 'On someone’s face or desk counts!', difficulty: 'medium', points: 200, category: 'Everyday' },
  ],
  hard: [
    { id: 'h-triangle', prompt: 'A triangular object found naturally in your home', hint: 'Hanger, folded napkin, snack chip, or corner bracket.', difficulty: 'hard', points: 350, category: 'Geometry' },
    { id: 'h-three-colors', prompt: 'One single item displaying at least 3 distinct colors', hint: 'Book cover, spice jar, toy, or patterned fabric.', difficulty: 'hard', points: 350, category: 'Combo' },
    { id: 'h-old-tech', prompt: 'Something with physical buttons that is NOT a phone or remote', hint: 'Calculator, microwave panel, keyboard, or watch.', difficulty: 'hard', points: 350, category: 'Tech' },
    { id: 'h-balance', prompt: 'Two different household objects carefully balanced on top of each other', hint: 'Show both objects clearly in frame.', difficulty: 'hard', points: 350, category: 'Creative' },
    { id: 'h-shadow', prompt: 'A crisp shadow cast by an everyday object', hint: 'Move closer to a lamp or sunny window.', difficulty: 'hard', points: 350, category: 'Light' },
    { id: 'h-word-love', prompt: 'Any printed object showing a number larger than 100', hint: 'Book page number, nutritional label, or currency note.', difficulty: 'hard', points: 350, category: 'Detective' },
    { id: 'h-wood-metal', prompt: 'Something made of BOTH wood and metal', hint: 'Cooking spatula, furniture handle, knife, or brush.', difficulty: 'hard', points: 350, category: 'Material' },
  ],
  desi: [
    { id: 'd-steel-glass', prompt: 'A classic stainless steel glass or katori', hint: 'Kitchen shelf classic!', difficulty: 'easy', points: 120, category: 'Desi Ghar' },
    { id: 'd-masala', prompt: 'Any spice container or masala box (dabba)', hint: 'Haldi, mirch, jeera, or the full box.', difficulty: 'medium', points: 200, category: 'Desi Ghar' },
    { id: 'd-belan', prompt: 'A rolling pin (belan) or chai strainer (chhalni)', hint: 'Straight from the kitchen!', difficulty: 'medium', points: 220, category: 'Desi Ghar' },
    { id: 'd-slipper', prompt: 'A bathroom chappal / flip-flop', hint: 'Every Indian home has at least 4 pairs.', difficulty: 'easy', points: 100, category: 'Desi Ghar' },
    { id: 'd-tiffin', prompt: 'A steel lunchbox (tiffin) or insulated bottle', hint: 'Kitchen or office bag.', difficulty: 'medium', points: 200, category: 'Desi Ghar' },
    { id: 'd-coin', prompt: 'A coin resting next to a pen', hint: 'Both must be clearly visible together.', difficulty: 'hard', points: 320, category: 'Desi Ghar' },
  ],
};

export function pickChallenges({ difficulty = 'mixed', theme = 'classic', totalRounds = 5 }) {
  const count = Math.max(3, Math.min(10, Number(totalRounds) || 5));
  let pool = [];

  if (theme === 'desi') {
    pool = [...CHALLENGE_PACKS.desi, ...CHALLENGE_PACKS.easy, ...CHALLENGE_PACKS.medium];
  } else if (difficulty === 'easy') {
    pool = [...CHALLENGE_PACKS.easy];
  } else if (difficulty === 'medium') {
    pool = [...CHALLENGE_PACKS.medium, ...CHALLENGE_PACKS.easy.slice(0, 3)];
  } else if (difficulty === 'hard') {
    pool = [...CHALLENGE_PACKS.hard, ...CHALLENGE_PACKS.medium.slice(0, 3)];
  } else {
    pool = [
      ...CHALLENGE_PACKS.easy.slice(0, 3),
      ...CHALLENGE_PACKS.medium.slice(0, 4),
      ...CHALLENGE_PACKS.hard.slice(0, 3),
    ];
  }

  // Shuffle with Fisher-Yates
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, count);
}

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function computeScore({ basePoints, matched, timeTakenSec, roundSeconds, attemptNumber, streak }) {
  if (!matched) return 0;
  const clampedTime = Math.max(0, Math.min(roundSeconds, Number(timeTakenSec) || roundSeconds));
  const speedRatio = 1 - clampedTime / Math.max(1, roundSeconds);
  const speedBonus = Math.round(basePoints * 0.4 * speedRatio);
  const retryMultiplier = attemptNumber === 1 ? 1 : attemptNumber === 2 ? 0.75 : 0.55;
  const streakBonus = Math.min(3, streak) * 25;
  return Math.max(25, Math.round((basePoints + speedBonus) * retryMultiplier) + streakBonus);
}
