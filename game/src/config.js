// Velvet Shadow — tuning constants. One place for every gameplay number,
// so balance changes never hide inside logic files.
export const TILE = 34;
export const COLS = 28;
export const ROWS = 18;
export const VIEW_W = COLS * TILE; // 952
export const VIEW_H = ROWS * TILE; // 612

export const PLAYER = {
  radius: 11,
  walkSpeed: 150,      // px/s, quiet-ish
  sneakSpeed: 82,      // crouched: silent, harder to spot
  runSpeed: 235,       // loud: guards hear the footsteps
  walkNoise: 46,       // hearing radius while walking
  runNoise: 118,       // hearing radius while running
  takedownRange: 30,
  pebbleRange: 230,
  pebbles: 6,
};

export const GUARD = {
  radius: 12,
  patrolSpeed: 62,
  investigateSpeed: 96,
  chaseSpeed: 168,
  viewRange: 215,
  viewHalfAngle: 0.62, // radians, ~71 degree cone
  peripheralRange: 52, // close-range awareness behind the guard
  detectRate: 1.55,    // meter per second at point blank in full light
  decayRate: 0.34,     // meter per second lost when unseen
  catchRange: 24,
  pauseAtWaypoint: 1.15,
  searchTime: 4.2,
};

export const CAMERA = {
  viewRange: 235,
  viewHalfAngle: 0.42,
  sweepSpeed: 0.55,    // radians per second
  detectRate: 0.95,
};

export const LIGHT = {
  shadowDetectScale: 0.32, // standing in shadow: detection crawls
  sneakDetectScale: 0.55,  // crouched profile
  runDetectScale: 1.35,    // moving fast draws the eye
};

export const SCORE = {
  gem: 500,
  loot: 150,
  takedown: 120,
  ghostBonus: 600,     // never fully spotted
  unseenBonus: 300,    // detection never passed half
  timeBonusPerSecond: 2,
  parSeconds: 150,
};
