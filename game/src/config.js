// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
//
// STREET STRIKERS: a 5-a-side arcade soccer match. Ember Foxes (you, red/orange) attack
// the right-hand goal; Azure Wolves (blue) attack the left. First to the final whistle wins.

export const FIELD = {
  width: 1280,
  height: 720,
  // The pitch rect (the surround outside it is the stands).
  left: 56,
  right: 1224,
  top: 76,
  bottom: 644,
  goalTop: 300,
  goalBottom: 420,
  goalDepth: 30,
};

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match lasts 3 minutes of play. */
export const MATCH_SECONDS = 180;

export const BALL = {
  radius: 9,
  friction: 0.55, // exponential damping per second
  maxSpeed: 980,
  dribbleSpeed: 340,
  shootPower: 600,
  passPower: 430,
  controlRadius: 30, // how close a player must be to own the ball
  kickCooldown: 0.35,
};

export const PLAYER = {
  radius: 15,
  speed: 265,
  sprintSpeed: 330,
  accel: 2600,
  gkAccel: 4600,
  aiSpeed: 258,
  gkSpeed: 345,
  friction: 6.5,
};

export const TEAMS = {
  home: { key: 'home', name: 'Ember Foxes', short: 'EMB', color: '#e8492f', dark: '#a92c16', trim: '#ffd166', number: 10 },
  away: { key: 'away', name: 'Azure Wolves', short: 'AZU', color: '#2f7fe8', dark: '#174d9e', trim: '#bfe3ff', number: 7 },
};

/** Formation home spots, as fractions of the pitch (x from own goal, y across). */
export const FORMATION = [
  { role: 'gk', x: 0.045, y: 0.5 },
  { role: 'df', x: 0.22, y: 0.22 },
  { role: 'df', x: 0.22, y: 0.78 },
  { role: 'mf', x: 0.45, y: 0.5 },
  { role: 'fw', x: 0.68, y: 0.5 },
];

export const PALETTE = {
  backdrop: '#0c1f14',
  stand: '#123324',
  grassA: '#2f9e4f',
  grassB: '#2a8f47',
  line: 'rgba(255,255,255,0.92)',
  lineSoft: 'rgba(255,255,255,0.55)',
  net: 'rgba(255,255,255,0.85)',
  text: '#f4f7f2',
  muted: '#c8d4c9',
  gold: '#ffd166',
  panel: 'rgba(10, 26, 16, 0.92)',
  panelEdge: '#ffd166',
  shadow: 'rgba(0,0,0,0.28)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'street-strikers.best';
