// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play,
// paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for
// a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_OVER_BAR, EVENT_PASS, EVENT_SAVE, EVENT_TACKLE, EVENT_WHISTLE } from './world.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT_RELEASE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed.for !== 'number' || typeof parsed.against !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(value));
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function bestLine(best) {
  if (best === null) return null;
  return `Best result: Ember FC ${best.for} : ${best.against} Azure Rovers`;
}

function runShot(name) {
  const scene = stageShot(name, world, createRandom(seed));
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
  // One-shot presses, read once per frame in handleActions and spent by the
  // next world step, so a press is never lost and never counted twice.
  let pending = { passPressed: false, shootReleased: false, aim: null, forceCharge: null };

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    audio.unlock();
    audio.click();
    world.startMatch();
    screen = SCREEN_PLAY;
    announce('Kick off. Ember FC versus Azure Rovers. Two minutes.');
  }

  function endMatch() {
    screen = SCREEN_OVER;
    audio.whistle(true);
    const [a, b] = world.state.score;
    if (best === null || a > best.for || (a === best.for && b < best.against)) {
      best = { for: a, against: b };
      saveBest(best);
    }
    const result = a > b ? 'Ember FC win!' : b > a ? 'Azure Rovers win.' : 'A draw.';
    announce(`Full time. Ember FC ${a}, Azure Rovers ${b}. ${result}`);
  }

  function react(events) {
    if (events & EVENT_GOAL) {
      audio.cheer();
      audio.whistle(false);
      const scorer = world.state.lastGoalTeam === 0 ? 'Ember FC' : 'Azure Rovers';
      announce(`Goal for ${scorer}. ${world.state.score[0]} ${world.state.score[1]}.`);
    }
    if (events & EVENT_SAVE) audio.save();
    if (events & EVENT_KICK) audio.kick(world.state.charge);
    if (events & EVENT_PASS) audio.pass();
    if (events & EVENT_TACKLE) audio.kick(0.2);
    if (events & EVENT_OVER_BAR) audio.groan();
    if (events & EVENT_WHISTLE) audio.whistle(false);
    if (events & EVENT_FULLTIME) endMatch();
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startMatch();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_PASS) pending.passPressed = true;
    if (actions & ACTION_SHOOT_RELEASE) pending.shootReleased = true;
    // A click on the pitch while playing shoots at that spot.
    if (click !== null) {
      const logical = renderer.toLogical(click.x, click.y);
      pending.aim = { x: logical.x, y: logical.y };
      pending.shootReleased = true;
      pending.forceCharge = 0.7;
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, null);
      return;
    }
    const human = {
      move: input.move(),
      sprint: input.sprint(),
      passPressed: pending.passPressed,
      shootHeld: input.shooting(),
      shootReleased: pending.shootReleased,
      aim: pending.aim,
      forceCharge: pending.forceCharge,
    };
    pending = { passPressed: false, shootReleased: false, aim: null, forceCharge: null };
    react(world.step(STEP, human));
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, bestLine(best));
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Kickoff Kings. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
