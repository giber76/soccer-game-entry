// The game's rules and state, with no drawing and no browser in it: the pitch, the players,
// the ball, goals, the clock and the match phases. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react (sounds, announcements) without the
// world knowing about screens or sound. Nothing here allocates after createWorld returns.

import { BALL, FIELD, FORMATION, MATCH_SECONDS, PLAYER, STEP, TEAMS } from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_KICK = 2;
export const EVENT_WHISTLE = 4;
export const EVENT_FULLTIME = 8;
export const EVENT_SAVE = 16;
export const EVENT_TACKLE = 32;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';

const GOAL_MOUTH_TOP = FIELD.goalTop;
const GOAL_MOUTH_BOTTOM = FIELD.goalBottom;
const GOAL_CX = (FIELD.left + FIELD.right) / 2;
const GOAL_CY = (FIELD.top + FIELD.bottom) / 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a team's formation spot sits on the pitch (home defends the left goal). */
function homeSpot(team, index) {
  const f = FORMATION[index];
  const x = FIELD.left + f.x * (FIELD.right - FIELD.left);
  const y = FIELD.top + f.y * (FIELD.bottom - FIELD.top);
  if (team === 'home') return { x, y };
  // Away mirrors across the centre line.
  return { x: FIELD.right - (x - FIELD.left), y };
}

export function createWorld(random) {
  const players = [];
  for (const team of ['home', 'away']) {
    for (let i = 0; i < 5; i += 1) {
      const spot = homeSpot(team, i);
      players.push({
        team,
        index: i,
        role: FORMATION[i].role,
        number: team === 'home' ? [1, 4, 5, 9, 10][i] : [1, 2, 3, 8, 7][i],
        x: spot.x,
        y: spot.y,
        homeX: spot.x,
        homeY: spot.y,
        vx: 0,
        vy: 0,
        fx: team === 'home' ? 1 : -1,
        fy: 0,
        kickCooldown: 0,
        tackleCooldown: 0,
        controlled: team === 'home' && i === 4, // you are Ember's #10 striker
      });
    }
  }
  const human = players.find((p) => p.controlled);

  const ball = { x: GOAL_CX, y: GOAL_CY, vx: 0, vy: 0, z: 0, vz: 0, owner: null, lastTouch: 'home' };
  const state = {
    players,
    human,
    ball,
    scoreHome: 0,
    scoreAway: 0,
    clock: MATCH_SECONDS,
    phase: PHASE_KICKOFF,
    phaseTimer: 1.0,
    goalTeam: null,
    goalScorer: null,
    elapsed: 0,
    shotsHome: 0,
    shotsAway: 0,
  };

  function resetPositions(kickoffTeam) {
    for (const p of players) {
      p.x = p.homeX;
      p.y = p.homeY;
      p.vx = 0;
      p.vy = 0;
      p.fx = p.team === 'home' ? 1 : -1;
      p.fy = 0;
      p.kickCooldown = 0;
      p.tackleCooldown = 0;
    }
    // The kickoff team's striker starts on the ball.
    const kicker = players.find((p) => p.team === kickoffTeam && p.role === 'fw');
    ball.x = GOAL_CX;
    ball.y = GOAL_CY;
    ball.vx = 0;
    ball.vy = 0;
    ball.z = 0;
    ball.vz = 0;
    ball.owner = kicker;
    ball.lastTouch = kickoffTeam;
    if (kicker) {
      kicker.x = GOAL_CX - (kickoffTeam === 'home' ? 26 : -26);
      kicker.y = GOAL_CY;
    }
  }

  function reset() {
    state.scoreHome = 0;
    state.scoreAway = 0;
    state.clock = MATCH_SECONDS;
    state.phase = PHASE_KICKOFF;
    state.phaseTimer = 1.0;
    state.goalTeam = null;
    state.goalScorer = null;
    state.elapsed = 0;
    state.shotsHome = 0;
    state.shotsAway = 0;
    resetPositions('home');
  }

  function nearestTo(x, y, team, excludeGk) {
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      if (team && p.team !== team) continue;
      if (excludeGk && p.role === 'gk') continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function shoot(p, tx, ty, power) {
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / len) * power;
    ball.vy = (dy / len) * power;
    ball.vz = 150 + random() * 60;
    ball.owner = null;
    ball.lastTouch = p.team;
    p.kickCooldown = BALL.kickCooldown;
    // Goalkeeper clearances are not shots on goal.
    if (p.role !== 'gk') {
      if (p.team === 'home') state.shotsHome += 1;
      else state.shotsAway += 1;
    }
    return EVENT_KICK;
  }

  function pass(p, tx, ty) {
    // Pick the teammate best aligned with the wanted direction.
    const dx = tx - p.x;
    const dy = ty - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len;
    const ny = dy / len;
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== p.team || mate === p) continue;
      const mx = mate.x - p.x;
      const my = mate.y - p.y;
      const mLen = Math.hypot(mx, my) || 1;
      const align = (mx / mLen) * nx + (my / mLen) * ny;
      const score = align * 2 - mLen / 900;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    if (!best) return 0;
    // Lead the receiver slightly.
    const lead = 0.35;
    const tx2 = best.x + best.vx * lead;
    const ty2 = best.y + best.vy * lead;
    const ddx = tx2 - ball.x;
    const ddy = ty2 - ball.y;
    const dLen = Math.hypot(ddx, ddy) || 1;
    ball.vx = (ddx / dLen) * BALL.passPower;
    ball.vy = (ddy / dLen) * BALL.passPower;
    ball.vz = 60;
    ball.owner = null;
    ball.lastTouch = p.team;
    p.kickCooldown = BALL.kickCooldown;
    return EVENT_KICK;
  }

  /** Decide what an AI player does this step; returns its desired velocity and actions. */
  function aiControl(p, dt) {
    const out = { mx: 0, my: 0, sprint: false, shoot: false, pass: false, aimX: 0, aimY: 0 };
    const ownGoalX = p.team === 'home' ? FIELD.left : FIELD.right;
    const oppGoalX = p.team === 'home' ? FIELD.right : FIELD.left;
    const oppGoalY = (GOAL_MOUTH_TOP + GOAL_MOUTH_BOTTOM) / 2;
    const b = ball;
    const hasBall = b.owner === p;
    const myTeamHasBall = b.owner !== null && b.owner.team === p.team;
    const loose = b.owner === null;

    const seek = (tx, ty, sprint) => {
      const dx = tx - p.x;
      const dy = ty - p.y;
      const len = Math.hypot(dx, dy);
      if (len < 6) return;
      out.mx = dx / len;
      out.my = dy / len;
      out.sprint = !!sprint;
    };

    if (p.role === 'gk') {
      // Hold the line: track the ball, but shade toward the centre of the goal as it
      // comes close — most shots go for the middle, not for where the ball sits.
      const near = Math.abs(b.x - ownGoalX) < 400;
      const gy = near
        ? clamp(b.y * 0.35 + GOAL_CY * 0.65, GOAL_MOUTH_TOP + 14, GOAL_MOUTH_BOTTOM - 14)
        : clamp(b.y, GOAL_MOUTH_TOP + 14, GOAL_MOUTH_BOTTOM - 14);
      let tx = ownGoalX + (p.team === 'home' ? 30 : -30);
      let ty = gy;
      let sprint = false;
      // A shot flying at the goal: cut to where the ball will cross the line.
      const incoming = p.team === 'home' ? b.vx < -200 : b.vx > 200;
      if (incoming && Math.abs(b.x - ownGoalX) < 380 && b.vx !== 0) {
        const t = (ownGoalX - b.x) / b.vx;
        if (t > 0 && t < 1.2) {
          ty = clamp(b.y + b.vy * t, GOAL_MOUTH_TOP - 10, GOAL_MOUTH_BOTTOM + 10);
          tx = ownGoalX + (p.team === 'home' ? 22 : -22);
          sprint = true;
        }
      } else if (Math.abs(b.x - ownGoalX) < 320) {
        tx = ownGoalX + (p.team === 'home' ? 52 : -52);
      }
      // A slow ball at close range: rush out and smother it.
      if (Math.hypot(b.x - p.x, b.y - p.y) < 120 && Math.hypot(b.vx, b.vy) < 200 && b.owner !== p) {
        seek(b.x, b.y, true);
      } else {
        seek(tx, ty, sprint);
      }
      // A goalkeeper who owns the ball boots it upfield.
      if (hasBall) {
        out.shoot = true;
        out.aimX = oppGoalX;
        out.aimY = GOAL_CY + (random() - 0.5) * 260;
      }
      return out;
    }

    if (hasBall) {
      // Dribble at the goal; shoot in range, pass when crowded.
      const dGoal = dist(b.x, b.y, oppGoalX, oppGoalY);
      const nearestOpp = nearestTo(p.x, p.y, p.team === 'home' ? 'away' : 'home', false);
      const pressured = nearestOpp && dist(p.x, p.y, nearestOpp.x, nearestOpp.y) < 70;
      // Take a beat before pulling the trigger, and miss the corners sometimes.
      // Shooting early, from distance, is what the keeper can reach — dribbling
      // to the line first would make every chance a tap-in.
      if (dGoal < 340 && p.kickCooldown <= 0 && random() < dt * 5) {
        out.shoot = true;
        out.aimX = oppGoalX;
        out.aimY = oppGoalY + (random() - 0.5) * 150;
        return out;
      }
      if (pressured && p.kickCooldown <= 0 && random() < 0.5) {
        out.pass = true;
        out.aimX = oppGoalX;
        out.aimY = oppGoalY;
        return out;
      }
      // Steer toward goal, veering away from the nearest opponent.
      let tx = oppGoalX;
      let ty = oppGoalY;
      if (nearestOpp) {
        const push = 60;
        const awayX = p.x - nearestOpp.x;
        const awayY = p.y - nearestOpp.y;
        const aLen = Math.hypot(awayX, awayY) || 1;
        tx += (awayX / aLen) * push;
        ty += (awayY / aLen) * push;
      }
      seek(tx, ty, dGoal > 200);
      return out;
    }

    if (loose) {
      // The closest outfield player on each side chases the loose ball.
      const chaser = nearestTo(b.x, b.y, p.team, true);
      if (chaser === p) {
        seek(b.x, b.y, true);
        return out;
      }
    } else if (myTeamHasBall) {
      // Support: spread out ahead of the ball carrier.
      const owner = b.owner;
      const dir = p.team === 'home' ? 1 : -1;
      const tx = clamp(owner.x + dir * 150 + (p.homeX - GOAL_CX) * 0.4, FIELD.left + 40, FIELD.right - 40);
      const ty = clamp(p.homeY + (b.y - GOAL_CY) * 0.35, FIELD.top + 30, FIELD.bottom - 30);
      seek(tx, ty, false);
      return out;
    } else {
      // Defend: the two closest press, the rest drop to their spots, shifted goal-side.
      const pressers = players
        .filter((q) => q.team === p.team && q.role !== 'gk')
        .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y))
        .slice(0, 2);
      if (pressers.includes(p)) {
        // One presses the carrier, the other cuts the lane to goal.
        if (pressers[0] === p) seek(b.x, b.y, true);
        else seek((b.x + ownGoalX) / 2, (b.y + GOAL_CY) / 2, false);
        return out;
      }
      const shift = p.team === 'home' ? -70 : 70;
      seek(clamp(p.homeX + shift * 0.4, FIELD.left + 30, FIELD.right - 30), clamp(p.homeY + (b.y - GOAL_CY) * 0.3, FIELD.top + 30, FIELD.bottom - 30), false);
      return out;
    }

    // Fallback: hold formation.
    seek(p.homeX, p.homeY, false);
    return out;
  }

  function movePlayer(p, dt, mx, my, sprint) {
    const speed = p.role === 'gk' ? PLAYER.gkSpeed : sprint ? PLAYER.sprintSpeed : p.controlled ? PLAYER.speed : PLAYER.aiSpeed;
    const accel = p.role === 'gk' ? PLAYER.gkAccel : PLAYER.accel;
    const tx = mx * speed;
    const ty = my * speed;
    p.vx += (tx - p.vx) * Math.min(1, accel * dt / speed);
    p.vy += (ty - p.vy) * Math.min(1, accel * dt / speed);
    if (mx === 0 && my === 0) {
      const damp = Math.max(0, 1 - PLAYER.friction * dt);
      p.vx *= damp;
      p.vy *= damp;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my) || 1;
      p.fx = mx / len;
      p.fy = my / len;
    }
    // Stay on the pitch (goalkeepers may step a little into the goal mouth).
    const margin = p.role === 'gk' ? 26 : 0;
    p.x = clamp(p.x, FIELD.left - margin, FIELD.right + margin);
    p.y = clamp(p.y, FIELD.top, FIELD.bottom);
  }

  /** Give the ball to a player standing on it (only when it is low and slow enough). */
  function tryControl() {
    if (ball.owner !== null || ball.z > 26) return;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > BALL.dribbleSpeed) return;
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < BALL.controlRadius && d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) ball.owner = best;
  }

  function stepBall(dt) {
    let events = 0;
    if (ball.owner) {
      const o = ball.owner;
      // The ball rides just ahead of its owner's feet.
      const bx = o.x + o.fx * (PLAYER.radius + BALL.radius - 2);
      const by = o.y + o.fy * (PLAYER.radius + BALL.radius - 2);
      ball.x = bx;
      ball.y = by;
      ball.vx = o.vx;
      ball.vy = o.vy;
      ball.z = 0;
      ball.vz = 0;
      return events;
    }
    // Friction and flight.
    const damp = Math.exp(-BALL.friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.z > 0 || ball.vz !== 0) {
      ball.vz -= 900 * dt;
      ball.z += ball.vz * dt;
      if (ball.z <= 0) {
        ball.z = 0;
        ball.vz = Math.abs(ball.vz) > 90 ? -ball.vz * 0.4 : 0;
      }
    }
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > BALL.maxSpeed) {
      ball.vx = (ball.vx / speed) * BALL.maxSpeed;
      ball.vy = (ball.vy / speed) * BALL.maxSpeed;
    }
    // Top and bottom walls bounce.
    if (ball.y - BALL.radius < FIELD.top) {
      ball.y = FIELD.top + BALL.radius;
      ball.vy = Math.abs(ball.vy) * 0.55;
    } else if (ball.y + BALL.radius > FIELD.bottom) {
      ball.y = FIELD.bottom - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * 0.55;
    }
    // Goals: inside the mouth the ball flies in; the posts bounce it back. But a slow
    // ball on the line is collected by a player standing on it — that is a save, not a goal.
    const inMouth = ball.y > GOAL_MOUTH_TOP && ball.y < GOAL_MOUTH_BOTTOM;
    const nearLine = ball.x - BALL.radius < FIELD.left + 6 || ball.x + BALL.radius > FIELD.right - 6;
    if (nearLine && inMouth && ball.z < 26 && speed < BALL.dribbleSpeed) {
      for (const p of players) {
        if (dist(p.x, p.y, ball.x, ball.y) < BALL.controlRadius) {
          ball.owner = p;
          return events;
        }
      }
    }
    if (ball.x - BALL.radius < FIELD.left) {
      if (inMouth && ball.z < 40) {
        return goalScored('away');
      }
      ball.x = FIELD.left + BALL.radius;
      ball.vx = Math.abs(ball.vx) * 0.55;
    } else if (ball.x + BALL.radius > FIELD.right) {
      if (inMouth && ball.z < 40) {
        return goalScored('home');
      }
      ball.x = FIELD.right - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }
    // Fast balls deflect off players who are not the owner. A diving keeper reaches
    // further than an outfield player.
    if (speed > 140 && ball.z < 30) {
      for (const p of players) {
        const reach = p.role === 'gk' ? PLAYER.radius + BALL.radius + 9 : PLAYER.radius + BALL.radius;
        const d = dist(p.x, p.y, ball.x, ball.y);
        if (d < reach) {
          const nx = (ball.x - p.x) / (d || 1);
          const ny = (ball.y - p.y) / (d || 1);
          const dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            ball.vx -= 1.7 * dot * nx;
            ball.vy -= 1.7 * dot * ny;
            // A keeper's block kills the pace and drops for a rebound; an outfield
            // block keeps more of it.
            const damp = p.role === 'gk' ? 0.45 : 0.7;
            ball.vx *= damp;
            ball.vy *= damp;
            if (p.role === 'gk') events |= EVENT_SAVE;
          }
          ball.x = p.x + nx * (reach + 1);
          ball.y = p.y + ny * (reach + 1);
        }
      }
    }
    return events;
  }

  function goalScored(team) {
    if (team === 'home') state.scoreHome += 1;
    else state.scoreAway += 1;
    state.goalTeam = team;
    const scorer = ball.lastTouch === team
      ? nearestTo(ball.x, ball.y, team, false)
      : nearestTo(ball.x, ball.y, team, false);
    state.goalScorer = scorer;
    state.phase = PHASE_GOAL;
    state.phaseTimer = 2.8;
    ball.vx = 0;
    ball.vy = 0;
    return EVENT_GOAL;
  }

  /** One fixed step. `human` is { move:{x,y}, sprint, shoot, pass, aim:{x,y}|null }. */
  function step(dt, humanInput) {
    let events = 0;
    state.elapsed += dt;

    if (state.phase === PHASE_FULLTIME) return events;

    if (state.phase === PHASE_GOAL) {
      state.phaseTimer -= dt;
      // Players jog back; the ball rests in the net.
      for (const p of players) {
        const tx = p.homeX;
        const ty = p.homeY;
        const dx = tx - p.x;
        const dy = ty - p.y;
        const len = Math.hypot(dx, dy);
        if (len > 8) movePlayer(p, dt, dx / len, dy / len, false);
      }
      if (state.phaseTimer <= 0) {
        resetPositions(state.goalTeam === 'home' ? 'away' : 'home');
        state.phase = PHASE_KICKOFF;
        state.phaseTimer = 1.0;
        events |= EVENT_WHISTLE;
      }
      return events;
    }

    if (state.phase === PHASE_KICKOFF) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.phase = PHASE_PLAY;
        events |= EVENT_WHISTLE;
      }
      return events;
    }

    // PHASE_PLAY
    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = PHASE_FULLTIME;
      ball.owner = null;
      return events | EVENT_FULLTIME | EVENT_WHISTLE;
    }

    for (const p of players) {
      if (p.kickCooldown > 0) p.kickCooldown -= dt;
      if (p.tackleCooldown > 0) p.tackleCooldown -= dt;
    }

    // Human control.
    const h = state.human;
    if (humanInput) {
      movePlayer(h, dt, humanInput.move.x, humanInput.move.y, humanInput.sprint);
      if (ball.owner === h && h.kickCooldown <= 0) {
        if (humanInput.shoot) {
          const oppGoalX = FIELD.right;
          const oppGoalY = (GOAL_MOUTH_TOP + GOAL_MOUTH_BOTTOM) / 2;
          const aim = humanInput.aim || { x: oppGoalX, y: oppGoalY + (h.y - GOAL_CY) * 0.25 };
          events |= shoot(h, aim.x, aim.y, BALL.shootPower);
        } else if (humanInput.pass) {
          const aim = humanInput.aim || { x: FIELD.right, y: GOAL_CY };
          events |= pass(h, aim.x, aim.y);
        }
      }
    } else {
      movePlayer(h, dt, 0, 0, false);
    }

    // AI control.
    for (const p of players) {
      if (p.controlled) continue;
      const c = aiControl(p, dt);
      movePlayer(p, dt, c.mx, c.my, c.sprint);
      if (ball.owner === p && p.kickCooldown <= 0) {
        if (c.shoot) events |= shoot(p, c.aimX, c.aimY, BALL.shootPower * (p.role === 'gk' ? 0.8 : 1));
        else if (c.pass) events |= pass(p, c.aimX, c.aimY);
      }
    }

    // Tackles: an opponent crowding the carrier can poke the ball loose.
    if (ball.owner) {
      const owner = ball.owner;
      for (const p of players) {
        if (p.team === owner.team || p.tackleCooldown > 0) continue;
        if (dist(p.x, p.y, ball.x, ball.y) < PLAYER.radius + BALL.radius + 8) {
          if (random() < dt * 1.0) {
            ball.owner = null;
            ball.vx = (random() - 0.5) * 320 + (p.team === 'home' ? 120 : -120);
            ball.vy = (random() - 0.5) * 320;
            ball.vz = 50;
            p.tackleCooldown = 0.8;
            events |= EVENT_TACKLE;
          }
          break;
        }
      }
    }

    // Keep players from overlapping.
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i];
        const b = players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER.radius * 2 - 2;
        if (d > 0 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }

    events |= stepBall(dt);
    tryControl();
    return events;
  }

  reset();
  return { state, reset, step, PHASE_KICKOFF, PHASE_PLAY, PHASE_GOAL, PHASE_FULLTIME };
}
