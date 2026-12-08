// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a
// simple autopilot for the human's player (chase the ball, dribble at goal,
// shoot in range, pass when pressed), so the frame is what a real match looks
// like and the same seed always gives the same frame.
import { PITCH, STEP } from './config.js';
import {
  EVENT_FULLTIME, EVENT_GOAL, PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY,
} from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const GOAL_CY = PITCH.y + PITCH.height / 2;
const START_SECONDS = 4;
const PLAY_LIMIT_SECONDS = 75;
const END_LIMIT_SECONDS = 400;

/** The autopilot's input for one step: chase, dribble, shoot, or pass. */
function autopilotHuman(state, random) {
  const ball = state.ball;
  const human = state.players.find((p) => p.controlled);
  const carrier = state.possession >= 0 ? state.players[state.possession] : null;
  const input = {
    move: { x: 0, y: 0 }, sprint: false,
    passPressed: false, shootHeld: false, shootReleased: false, aim: null,
  };
  if (human === undefined) return input;
  const dx = ball.x - human.x;
  const dy = ball.y - human.y;
  const d = Math.hypot(dx, dy) || 1;
  if (carrier === human) {
    // I have it: run at the goal they attack, shoot once I am close.
    const attackRight = human.team === 0;
    const goalX = attackRight ? PITCH.x + PITCH.width : PITCH.x;
    const gx = goalX - human.x;
    const gy = GOAL_CY - human.y;
    const gl = Math.hypot(gx, gy) || 1;
    const nearFoe = state.players.some((f) => f.team !== human.team &&
      Math.hypot(f.x - human.x, f.y - human.y) < 55);
    if (nearFoe && random() < 0.005) {
      input.passPressed = true;
      input.move = { x: gx / gl, y: gy / gl };
      return input;
    }
    input.move = { x: gx / gl, y: gy / gl };
    input.sprint = gl > 200;
    const goalDist = Math.hypot(goalX - ball.x, GOAL_CY - ball.y);
    if (goalDist < 300) {
      input.shootHeld = true;
      if (state.charge > 0.55) input.shootReleased = true;
    }
    return input;
  }
  // Chase the ball; sprint when it is far away.
  input.move = { x: dx / d, y: dy / d };
  input.sprint = d > 180;
  return input;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start)
 * and return the screen to draw over it and the best-result line to show.
 */
export function stageShot(name, world, random) {
  const state = world.state;
  if (name === 'play') {
    world.startMatch();
    let goalAt = -1;
    for (let index = 0; index < PLAY_LIMIT_SECONDS / STEP; index += 1) {
      const events = world.step(STEP, autopilotHuman(state, random));
      if (events & EVENT_GOAL) {
        goalAt = index;
        break;
      }
    }
    if (goalAt >= 0) {
      // Let the celebration run half a second: banner, confetti, jumping crowd.
      for (let index = 0; index < 0.5 / STEP; index += 1) world.step(STEP, autopilotHuman(state, random));
      return { screen: SCREEN_PLAY, best: null };
    }
    return { screen: SCREEN_PLAY, best: null };
  }
  if (name === 'end') {
    world.startMatch();
    for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
      const events = world.step(STEP, autopilotHuman(state, random));
      if ((events & EVENT_FULLTIME) || state.phase === PHASE_FULLTIME) break;
    }
    const [a, b] = state.score;
    const best = a > b ? `Best result: Ember FC ${a} : ${b} Azure Rovers` : null;
    return { screen: SCREEN_OVER, best };
  }
  // Start: the title screen over a few seconds of the demo match.
  world.reset();
  for (let index = 0; index < START_SECONDS / STEP; index += 1) {
    world.step(STEP, autopilotHuman(state, random));
  }
  return { screen: SCREEN_TITLE, best: null };
}

export { PHASE_GOAL, PHASE_PLAY };
