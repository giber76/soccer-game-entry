// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_SAVE, EVENT_TACKLE, EVENT_WHISTLE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  if (scene.goal) renderer.spawnConfetti(scene.goal.x, scene.goal.y, scene.goal.color);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and goals.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    sound.unlock();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Ember Foxes versus Azure Wolves, three minutes.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const margin = world.state.scoreHome - world.state.scoreAway;
    if (margin > best) {
      best = margin;
      saveBest(best);
    }
    announce(
      `Full time. Ember Foxes ${world.state.scoreHome}, Azure Wolves ${world.state.scoreAway}. ` +
        (margin > 0 ? 'Ember Foxes win.' : margin < 0 ? 'Azure Wolves win.' : 'A draw.'),
    );
  }

  function react(events) {
    const state = world.state;
    if (events & EVENT_GOAL) {
      const team = state.goalTeam === 'home' ? 'Ember Foxes' : 'Azure Wolves';
      sound.goal();
      renderer.spawnConfetti(
        state.goalTeam === 'home' ? FIELD.right - 40 : FIELD.left + 40,
        (FIELD.goalTop + FIELD.goalBottom) / 2,
        state.goalTeam === 'home' ? '#e8492f' : '#2f7fe8',
      );
      announce(`Goal! ${team} score. ${state.scoreHome} - ${state.scoreAway}.`);
    }
    if (events & EVENT_KICK) {
      sound.kick();
      renderer.spawnDust(state.ball.x, state.ball.y);
    }
    if (events & EVENT_TACKLE) sound.tackle();
    if (events & EVENT_SAVE) sound.tackle();
    if (events & EVENT_WHISTLE) sound.whistle(state.phase === 'fulltime');
    if (events & EVENT_FULLTIME) endGame();
  }

  function handleActions(actions) {
    if (actions & ACTION_MUTE) {
      const muted = sound.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(actions, clicked, first) {
    const mouse = input.mouse();
    const aim = mouse.inside ? renderer.toField(mouse.x, mouse.y) : null;
    if (screen === SCREEN_TITLE) {
      // Attract mode: the match plays itself behind the title panel. When it ends,
      // quietly start another one.
      world.step(STEP, null);
      if (world.state.phase === 'fulltime') world.reset();
      return;
    }
    // A click aims the shot at the click point; Space shoots at the goal. The elapsed
    // guard stops the Space that started the match from shooting at the kickoff.
    const shoot = first && world.state.elapsed > 0.5 && (Boolean(actions & ACTION_SHOOT) || clicked);
    const humanInput = {
      move: input.move(),
      sprint: input.sprint(),
      shoot,
      pass: first && Boolean(actions & ACTION_PASS),
      aim: clicked && aim ? aim : null,
    };
    const events = world.step(STEP, humanInput);
    react(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    const clicked = input.takeClick();
    handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      let first = true;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions, clicked, first);
        first = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Street Strikers. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
