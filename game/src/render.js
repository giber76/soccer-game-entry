// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. Canvas shapes and text only — every pixel is drawn by this file, no images.

import { FIELD, FONT, PALETTE, PLAYER, BALL, TEAMS } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_KICKOFF } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };

// Crowd dots in the stands, placed once so they never flicker.
const CROWD = [];
{
  let seed = 20261207;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const cols = ['#ffd166', '#f4f7f2', '#e8492f', '#2f7fe8', '#c8d4c9', '#ff8fa3', '#9fd8ff'];
  for (let i = 0; i < 900; i += 1) {
    const edge = rnd();
    let x;
    let y;
    if (edge < 0.4) { x = FIELD.left + rnd() * (FIELD.right - FIELD.left); y = rnd() * (FIELD.top - 14) + 6; }
    else if (edge < 0.8) { x = FIELD.left + rnd() * (FIELD.right - FIELD.left); y = FIELD.bottom + 14 + rnd() * (FIELD.height - FIELD.bottom - 20); }
    else if (edge < 0.9) { x = 6 + rnd() * (FIELD.left - 18); y = rnd() * FIELD.height; }
    else { x = FIELD.right + 12 + rnd() * (FIELD.width - FIELD.right - 18); y = rnd() * FIELD.height; }
    CROWD.push({ x, y, c: cols[Math.floor(rnd() * cols.length)], r: 1.6 + rnd() * 1.8 });
  }
}

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const particles = [];
  let ballAngle = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  /** Field coords of a point given in canvas CSS pixels (for mouse aiming). */
  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const px = (clientX - rect.left) * ratio;
    const py = (clientY - rect.top) * ratio;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  function drawStands() {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const dot of CROWD) {
      context.fillStyle = dot.c;
      context.globalAlpha = 0.75;
      context.beginPath();
      context.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // Advertising boards around the pitch.
    context.fillStyle = '#0a1f12';
    context.fillRect(FIELD.left - 10, FIELD.top - 12, FIELD.right - FIELD.left + 20, 8);
    context.fillRect(FIELD.left - 10, FIELD.bottom + 4, FIELD.right - FIELD.left + 20, 8);
    context.fillStyle = PALETTE.gold;
    context.font = `700 11px ${FONT}`;
    context.textAlign = 'center';
    context.fillText('S T R E E T   S T R I K E R S   •   5 - A - S I D E   •   MAKE.FUN', FIELD.width / 2, FIELD.top - 14 + 8);
  }

  function drawPitch() {
    // Mowing stripes.
    const stripeW = (FIELD.right - FIELD.left) / 12;
    for (let i = 0; i < 12; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(FIELD.left + i * stripeW, FIELD.top, stripeW + 1, FIELD.bottom - FIELD.top);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top);
    // Halfway line and centre circle.
    const cx = (FIELD.left + FIELD.right) / 2;
    const cy = (FIELD.top + FIELD.bottom) / 2;
    context.beginPath();
    context.moveTo(cx, FIELD.top);
    context.lineTo(cx, FIELD.bottom);
    context.stroke();
    context.beginPath();
    context.arc(cx, cy, 86, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(cx, cy, 5, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes and arcs, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? FIELD.left : FIELD.right;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(x0, FIELD.top + 110, dir * 150, FIELD.bottom - FIELD.top - 220);
      context.strokeRect(x0, FIELD.goalTop - 52, dir * 62, FIELD.goalBottom - FIELD.goalTop + 104);
      context.beginPath();
      context.arc(x0 + dir * 150, cy, 66, side === 0 ? -Math.PI / 3 : Math.PI - Math.PI / 3, side === 0 ? Math.PI / 3 : Math.PI + Math.PI / 3);
      context.stroke();
      context.beginPath();
      context.arc(x0 + dir * 104, cy, 4, 0, Math.PI * 2);
      context.fill();
      // Corner arcs (quarter circles inside the pitch).
      const corners = [
        { x: FIELD.left, y: FIELD.top, a0: 0, a1: Math.PI / 2 },
        { x: FIELD.left, y: FIELD.bottom, a0: -Math.PI / 2, a1: 0 },
        { x: FIELD.right, y: FIELD.top, a0: Math.PI / 2, a1: Math.PI },
        { x: FIELD.right, y: FIELD.bottom, a0: Math.PI, a1: Math.PI * 1.5 },
      ];
      for (const c of corners) {
        context.beginPath();
        context.arc(c.x, c.y, 16, c.a0, c.a1);
        context.stroke();
      }
    }
  }

  function drawGoals() {
    // Nets behind each goal line.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? FIELD.left : FIELD.right;
      const dir = side === 0 ? -1 : 1;
      const nx = x0 + dir * FIELD.goalDepth;
      context.fillStyle = 'rgba(255,255,255,0.10)';
      context.fillRect(Math.min(x0, nx), FIELD.goalTop, FIELD.goalDepth, FIELD.goalBottom - FIELD.goalTop);
      context.strokeStyle = PALETTE.net;
      context.lineWidth = 1;
      for (let gx = 0; gx <= FIELD.goalDepth; gx += 6) {
        context.beginPath();
        context.moveTo(x0 + dir * gx, FIELD.goalTop);
        context.lineTo(x0 + dir * gx, FIELD.goalBottom);
        context.stroke();
      }
      for (let gy = FIELD.goalTop; gy <= FIELD.goalBottom; gy += 8) {
        context.beginPath();
        context.moveTo(x0, gy);
        context.lineTo(nx, gy);
        context.stroke();
      }
      // Posts and crossbar.
      context.strokeStyle = '#ffffff';
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(x0, FIELD.goalTop);
      context.lineTo(x0, FIELD.goalBottom);
      context.stroke();
      context.beginPath();
      context.arc(x0, FIELD.goalTop, 5, 0, Math.PI * 2);
      context.fillStyle = '#ffffff';
      context.fill();
      context.beginPath();
      context.arc(x0, FIELD.goalBottom, 5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlayer(p, isHuman) {
    const team = TEAMS[p.team];
    // Shadow.
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(p.x + 3, p.y + PLAYER.radius * 0.75, PLAYER.radius * 0.95, PLAYER.radius * 0.4, 0, 0, Math.PI * 2);
    context.fill();
    // Human marker ring.
    if (isHuman) {
      context.strokeStyle = PALETTE.gold;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius + 7, 0, Math.PI * 2);
      context.stroke();
    }
    // Body.
    context.fillStyle = team.color;
    context.beginPath();
    context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = team.dark;
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    context.stroke();
    // Shirt stripe and number.
    context.strokeStyle = team.trim;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(p.x - PLAYER.radius + 4, p.y - 4);
    context.lineTo(p.x + PLAYER.radius - 4, p.y - 4);
    context.stroke();
    text(String(p.number), p.x, p.y + 5, 13, '#ffffff', 'center', '700');
    // Facing tick.
    context.strokeStyle = 'rgba(255,255,255,0.85)';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(p.x + p.fx * (PLAYER.radius - 2), p.y + p.fy * (PLAYER.radius - 2));
    context.lineTo(p.x + p.fx * (PLAYER.radius + 7), p.y + p.fy * (PLAYER.radius + 7));
    context.stroke();
    if (isHuman) {
      text('YOU', p.x, p.y - PLAYER.radius - 12, 12, PALETTE.gold, 'center', '700');
    }
  }

  function drawBall(ball) {
    const speed = Math.hypot(ball.vx, ball.vy);
    ballAngle += speed * 0.016 * 0.06;
    const lift = ball.z || 0;
    const scale = 1 + lift / 260;
    // Shadow stays on the ground.
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(ball.x + 2, ball.y + BALL.radius * 0.7, BALL.radius * 0.9, BALL.radius * 0.4, 0, 0, Math.PI * 2);
    context.fill();
    const by = ball.y - lift;
    context.fillStyle = '#f8f8f4';
    context.beginPath();
    context.arc(ball.x, by, BALL.radius * scale, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#222';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius * scale, 0, Math.PI * 2);
    context.stroke();
    // Pentagon patches, rotating with the roll.
    context.fillStyle = '#222';
    for (let i = 0; i < 3; i += 1) {
      const a = ballAngle + (i * Math.PI * 2) / 3;
      const px = ball.x + Math.cos(a) * BALL.radius * 0.55 * scale;
      const py = by + Math.sin(a) * BALL.radius * 0.55 * scale;
      context.beginPath();
      context.arc(px, py, 2.6 * scale, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      pt.rot += pt.vr * dt;
      context.save();
      context.translate(pt.x, pt.y);
      context.rotate(pt.rot);
      context.globalAlpha = Math.min(1, pt.life * 2);
      context.fillStyle = pt.color;
      context.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size * 0.6);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function drawHud(state) {
    const cx = FIELD.width / 2;
    const barW = 470;
    const barH = 46;
    const x = cx - barW / 2;
    const y = 8;
    context.fillStyle = 'rgba(8, 20, 12, 0.88)';
    context.beginPath();
    context.roundRect(x, y, barW, barH, 10);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(x, y, barW, barH, 10);
    context.stroke();
    context.textBaseline = 'middle';
    text('EMB', x + 16, y + barH / 2 + 1, 22, TEAMS.home.color, 'left', '800');
    text(String(state.scoreHome), x + 104, y + barH / 2 + 1, 26, PALETTE.text, 'center', '800');
    text(formatClock(state.clock), cx, y + barH / 2 + 1, 24, PALETTE.gold, 'center', '800');
    text(String(state.scoreAway), x + barW - 104, y + barH / 2 + 1, 26, PALETTE.text, 'center', '800');
    text('AZU', x + barW - 16, y + barH / 2 + 1, 22, TEAMS.away.color, 'right', '800');
    text(formatClock(state.clock), cx, y + barH / 2 + 1, 24, PALETTE.gold, 'center', '800');
    context.textBaseline = 'alphabetic';
  }

  function drawGoalBanner(state) {
    const team = TEAMS[state.goalTeam];
    const cx = FIELD.width / 2;
    const cy = 300;
    const pulse = 1 + Math.sin(state.phaseTimer * 9) * 0.04;
    context.save();
    context.translate(cx, cy);
    context.scale(pulse, pulse);
    context.fillStyle = 'rgba(8, 20, 12, 0.85)';
    context.beginPath();
    context.roundRect(-260, -58, 520, 116, 18);
    context.fill();
    context.strokeStyle = team.color;
    context.lineWidth = 4;
    context.beginPath();
    context.roundRect(-260, -58, 520, 116, 18);
    context.stroke();
    context.textBaseline = 'middle';
    text('GOAL!', 0, -8, 64, team.color, 'center', '900');
    text(`${team.name}  •  ${state.scoreHome} — ${state.scoreAway}`, 0, 36, 22, PALETTE.text, 'center', '700');
    context.restore();
    context.textBaseline = 'alphabetic';
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, PANEL.width, height, 16);
    context.fill();
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 3;
    context.beginPath();
    context.roundRect(x, y, PANEL.width, height, 16);
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, PALETTE.text, 'center', '900');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.gold, 'center', '700');
  }

  const TITLE_LINES = [
    '5-a-side arcade soccer. You are Ember Foxes #10.',
    'Outscore the Azure Wolves before the clock runs out.',
    'Move  WASD / Arrows      Shoot  Space or Click (aim with mouse)',
    'Pass  X      Sprint  Shift      Pause  P      Mute  M',
    '',
  ];

  /** Paint one frame: stands, pitch, players, ball, HUD, then the screen's overlay. */
  function draw(state, screen, best) {
    const dt = 1 / 60;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands();
    drawPitch();
    drawGoals();
    // Players sorted so lower ones draw over higher ones.
    const sorted = [...state.players].sort((a, b) => a.y - b.y);
    for (const p of sorted) drawPlayer(p, p.controlled);
    drawBall(state.ball);
    drawParticles(dt);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = best > 0 ? `Best result: won by ${best} — can you beat it?` : 'First to the final whistle wins. No draws in the street.';
      drawPanel('STREET STRIKERS', TITLE_LINES, 'Press Space or click to kick off');
      return;
    }
    drawHud(state);
    if (state.phase === PHASE_GOAL) drawGoalBanner(state);
    else if (state.phase === PHASE_KICKOFF && screen === SCREEN_PLAY) {
      context.textBaseline = 'middle';
      text('KICK OFF', FIELD.width / 2, 190, 40, PALETTE.text, 'center', '900');
      context.textBaseline = 'alphabetic';
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The clock is stopped. The crowd waits.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const home = state.scoreHome;
      const away = state.scoreAway;
      const result = home > away ? 'EMBER FOXES WIN!' : away > home ? 'AZURE WOLVES WIN' : 'A DEAD HEAT — DRAW';
      const accent = home > away ? TEAMS.home.color : away > home ? TEAMS.away.color : PALETTE.gold;
      drawPanel('FULL TIME', [
        result,
        `${TEAMS.home.name}  ${home} — ${away}  ${TEAMS.away.name}`,
        `Shots  ${state.shotsHome} : ${state.shotsAway}`,
        best > 0 ? `Best winning margin: ${best}` : '',
      ], 'Press Space or click to play again', accent);
    }
  }

  function spawnConfetti(x, y, color) {
    const colors = [color, '#ffd166', '#f4f7f2', '#2f7fe8', '#e8492f'];
    for (let i = 0; i < 90; i += 1) {
      particles.push({
        x: x + (Math.random() - 0.5) * 260,
        y: y + (Math.random() - 0.5) * 60,
        vx: (Math.random() - 0.5) * 320,
        vy: -80 - Math.random() * 260,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 12,
        size: 6 + Math.random() * 8,
        color: colors[i % colors.length],
        life: 1.6 + Math.random() * 1.2,
      });
    }
  }

  function spawnDust(x, y) {
    for (let i = 0; i < 6; i += 1) {
      particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 60,
        vy: -20 - Math.random() * 40,
        rot: 0,
        vr: 0,
        size: 4 + Math.random() * 4,
        color: '#cfe8c0',
        life: 0.4 + Math.random() * 0.3,
      });
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField, spawnConfetti, spawnDust };
}
