// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real rules
// forward from a fresh world for a fixed stretch, steered by a simple autopilot (chase the
// ball, dribble at the goal, shoot in range), so the frame is what a real match looks like
// and the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { EVENT_GOAL, PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const OPP_GOAL_X = FIELD.right;
const OPP_GOAL_Y = (FIELD.goalTop + FIELD.goalBottom) / 2;

/** The autopilot's input for the human striker this step. Exported for headless tests. */
export function autopilot(state, rnd) {
  const human = state.human;
  const ball = state.ball;
  const out = { move: { x: 0, y: 0 }, sprint: false, shoot: false, pass: false, aim: null };
  const seek = (tx, ty, sprint) => {
    const dx = tx - human.x;
    const dy = ty - human.y;
    const len = Math.hypot(dx, dy);
    if (len < 8) return;
    out.move = { x: dx / len, y: dy / len };
    out.sprint = !!sprint;
  };
  if (ball.owner === human) {
    const dGoal = Math.hypot(ball.x - OPP_GOAL_X, ball.y - OPP_GOAL_Y);
    // Take a beat before pulling the trigger, like the AI does.
    if (dGoal < 340 && rnd() < STEP * 4) {
      out.shoot = true;
      out.aim = { x: OPP_GOAL_X, y: OPP_GOAL_Y + (rnd() - 0.5) * 140 };
      return out;
    }
    // Crowded: lay it off instead of running into the tackle.
    let nearest = null;
    let nearestD = Infinity;
    for (const p of state.players) {
      if (p.team === 'home') continue;
      const d = Math.hypot(p.x - human.x, p.y - human.y);
      if (d < nearestD) {
        nearestD = d;
        nearest = p;
      }
    }
    if (nearest && nearestD < 60 && rnd() < STEP * 2) {
      out.pass = true;
      out.aim = { x: OPP_GOAL_X, y: OPP_GOAL_Y };
      return out;
    }
    let tx = OPP_GOAL_X;
    let ty = OPP_GOAL_Y;
    if (nearest && nearestD < 110) {
      const ax = human.x - nearest.x;
      const ay = human.y - nearest.y;
      const al = Math.hypot(ax, ay) || 1;
      tx += (ax / al) * 90;
      ty += (ay / al) * 90;
    }
    seek(tx, ty, dGoal > 220);
    return out;
  }
  if (ball.owner && ball.owner.team === 'home') {
    // Support run ahead of the carrier.
    seek(ball.x + 170, ball.y + (human.homeY - ball.y) * 0.3, false);
    return out;
  }
  // Chase the ball.
  seek(ball.x, ball.y, Math.hypot(ball.x - human.x, ball.y - human.y) > 160);
  return out;
}

function runSteps(world, seconds, rnd, until) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = world.step(STEP, autopilot(world.state, rnd));
    if (until && until(world.state, events)) return events;
  }
  return 0;
}

/**
 * Set `world` to the named scene and return the screen to draw over it, the best result to
 * show, and goal details for the celebration confetti (null unless the scene is a goal).
 */
export function stageShot(name, world) {
  const rnd = createRandom(7);
  world.reset();
  const state = world.state;
  if (name === 'play') {
    // Mid-match action: at least 14 s in, the ball in the attacking third.
    runSteps(world, 60, rnd, (s) => s.phase === PHASE_PLAY && s.elapsed > 14 && s.ball.x > FIELD.right - 420 && s.ball.owner !== null);
    return { screen: SCREEN_PLAY, best: 0, goal: null };
  }
  if (name === 'goal') {
    // Play until the EMBER FOXES score (cap 4 minutes of sim); the frame freezes in
    // the celebration, ball in the net, banner up. An away goal just restarts play.
    let scored = false;
    for (let s = 0; s < 240; s += 5) {
      const events = runSteps(world, 5, rnd, (st, ev) => (ev & EVENT_GOAL) !== 0);
      if ((events & EVENT_GOAL) !== 0 && world.state.goalTeam === 'home') {
        scored = true;
        break;
      }
      if (world.state.phase === PHASE_FULLTIME) break;
    }
    if (!scored) {
      // Force the moment the hard way: a real state of the game's own code, a home goal
      // with the ball in the net and the banner up.
      state.scoreHome = 2;
      state.scoreAway = 1;
      state.goalTeam = 'home';
      state.phase = PHASE_GOAL;
      state.phaseTimer = 2.4;
      state.ball.x = FIELD.right - 12;
      state.ball.y = OPP_GOAL_Y + 20;
      state.ball.vx = 0;
      state.ball.vy = 0;
      state.ball.z = 0;
      state.ball.owner = null;
      state.human.x = FIELD.right - 130;
      state.human.y = OPP_GOAL_Y - 40;
    }
    const goalX = state.goalTeam === 'home' ? FIELD.right - 40 : FIELD.left + 40;
    return { screen: SCREEN_PLAY, best: 0, goal: { x: goalX, y: OPP_GOAL_Y, color: state.goalTeam === 'home' ? '#e8492f' : '#2f7fe8' } };
  }
  if (name === 'end') {
    // A whole match, fast-forwarded, ending on the full-time panel.
    for (let s = 0; s < 400 && world.state.phase !== PHASE_FULLTIME; s += 5) {
      runSteps(world, 5, rnd);
    }
    const margin = state.scoreHome - state.scoreAway;
    return { screen: SCREEN_OVER, best: Math.max(0, margin), goal: null };
  }
  // start: title over a live pitch, a few seconds of play behind the panel.
  runSteps(world, 6, rnd);
  return { screen: SCREEN_TITLE, best: 0, goal: null };
}
