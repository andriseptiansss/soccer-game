// Every tuning number, colour and name in one place. The pitch is a fixed 1280x720
// logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. All distances are in logical pixels, all times in seconds.

export const FIELD = { width: 1280, height: 720 };

/** The green pitch itself, inside the stands. */
export const PITCH = { x: 96, y: 96, width: 1088, height: 528 };
export const GOAL = { mouth: 150, depth: 26, post: 6 };

/** The simulation's fixed step: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match, in seconds of play. */
export const MATCH_SECONDS = 120;

export const BALL = {
  radius: 9,
  /** Ball speed below which a player can take control of it. */
  controlSpeed: 430,
  /** How fast the ball slows on the grass (per second, exponential). */
  friction: 1.55,
  /** A shot or pass faster than this only the goalkeeper can stop. */
  fastSpeed: 560,
  /** Ball height above which it flies over the bar instead of scoring. */
  barHeight: 0.55,
};

export const PLAYER = {
  radius: 14,
  /** Top speed of a fresh player, logical px per second. */
  speed: 245,
  /** Sprint multiplies top speed by this while stamina lasts. */
  sprintMultiplier: 1.38,
  /** Stamina drained per second of sprinting, and regained per second. */
  staminaDrain: 30,
  staminaRegen: 17,
  /** Below this stamina a player cannot sprint. */
  sprintFloor: 18,
  /** A carrier dribbles slightly slower than a free runner. */
  carryMultiplier: 0.92,
  /** How close the ball must be for a player to take it. */
  controlRadius: 27,
  /** How close a defender must be to poke the ball loose. */
  tackleRadius: 24,
  tackleCooldown: 1.1,
  /** Chance a tackle wins the ball (the rest: the carrier rides it). */
  tackleChance: 0.32,
};

export const SHOOT = {
  /** Seconds of holding Space to reach full power. */
  chargeTime: 0.9,
  minSpeed: 560,
  maxSpeed: 1010,
  /** How high a full-power shot rises (visual arc, and over the bar if too high). */
  rise: 3.1,
  /** A shot from farther than this rarely troubles the keeper. */
  longRange: 430,
};

export const PASS = { speed: 560, lead: 0.32 };

export const TEAMS = [
  {
    name: 'Ember FC',
    short: 'EMB',
    shirt: '#e23b3b',
    shirtDark: '#a81f1f',
    shorts: '#ffffff',
    socks: '#e23b3b',
    keeper: '#f2c94c',
    attack: 1, // attacks the right-hand goal
  },
  {
    name: 'Azure Rovers',
    short: 'AZR',
    shirt: '#2f6fe0',
    shirtDark: '#1d4a9e',
    shorts: '#ffffff',
    socks: '#2f6fe0',
    keeper: '#37c978',
    attack: -1, // attacks the left-hand goal
  },
];

/** Formation spots, as fractions of the pitch, for the team attacking right. */
export const FORMATION = [
  { role: 'GK', x: 0.045, y: 0.5 },
  { role: 'DF', x: 0.26, y: 0.26 },
  { role: 'DF', x: 0.26, y: 0.74 },
  { role: 'FW', x: 0.52, y: 0.32 },
  { role: 'FW', x: 0.52, y: 0.68 },
];

export const PALETTE = {
  backdrop: '#101a12',
  stand: '#1d2b1f',
  standSeat: '#31452f',
  grassA: '#3f9e4d',
  grassB: '#379245',
  line: 'rgba(255,255,255,0.92)',
  lineSoft: 'rgba(255,255,255,0.55)',
  net: 'rgba(255,255,255,0.75)',
  ball: '#f7f5ef',
  ballPatch: '#20242a',
  text: '#f4f6f2',
  muted: '#b9c4b8',
  panel: 'rgba(12,20,13,0.88)',
  gold: '#f2c94c',
  banner: '#ffd94d',
  shadow: 'rgba(0,0,0,0.28)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'kickoff-kings.best';
