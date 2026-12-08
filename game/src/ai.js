// The brains of the nine players the human does not control: pressing,
// marking, support runs, goalkeeping, and what an AI ball carrier does with it.
// Pure functions of the world state: no drawing, no browser in here.
import { PITCH, PLAYER, SHOOT, TEAMS } from './config.js';

const GOAL_CY = PITCH.y + PITCH.height / 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}
function norm(dx, dy) {
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/** Own goal line x for a team (the goal it defends). */
function ownGoalX(team) {
  return TEAMS[team].attack === 1 ? PITCH.x : PITCH.x + PITCH.width;
}
/** Opponent goal line x for a team (the goal it attacks). */
function attackGoalX(team) {
  return TEAMS[team].attack === 1 ? PITCH.x + PITCH.width : PITCH.x;
}

function nearestFoe(state, p) {
  let best = null;
  let bestD = Infinity;
  for (const foe of state.players) {
    if (foe.team === p.team) continue;
    const d = dist(p.x, p.y, foe.x, foe.y);
    if (d < bestD) {
      bestD = d;
      best = foe;
    }
  }
  return { foe: best, d: bestD };
}

/**
 * Where this player wants to run, and whether to sprint. `autopilot` is the
 * title screen's demo game, where everyone plays for themselves.
 */
export function decideMove(state, p, random, autopilot) {
  const ball = state.ball;
  const carrier = state.possession >= 0 ? state.players[state.possession] : null;
  const myGoalX = ownGoalX(p.team);
  const attackX = attackGoalX(p.team);
  const home = { x: p.homeX, y: p.homeY };
  let target = home;
  let sprint = false;

  if (p.role === 'GK') {
    // Stand on the line from the ball to the centre of my goal, a step out.
    const gx = myGoalX + (TEAMS[p.team].attack === 1 ? 30 : -30);
    let gy = GOAL_CY + (ball.y - GOAL_CY) * 0.32;
    // A fast ball coming at my goal: track it fully and dive across.
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const comingAtMe = TEAMS[p.team].attack === 1 ? ball.vx < -300 : ball.vx > 300;
    if (ballSpeed > 480 && comingAtMe) gy = ball.y;
    target = { x: gx, y: clamp(gy, GOAL_CY - 95, GOAL_CY + 95) };
    if (carrier === p) {
      // I caught it: get rid of it upfield, fast.
      target = { x: p.x + TEAMS[p.team].attack * 120, y: p.y };
    } else if (carrier !== null && carrier.team !== p.team) {
      // An enemy carrier closing on my goal: rush out and meet them, so they
      // cannot simply walk the ball over the line.
      const goalDist = Math.hypot(myGoalX - ball.x, GOAL_CY - ball.y);
      if (goalDist < 230) {
        target = { x: ball.x, y: ball.y };
        sprint = true;
      }
    }
  } else if (carrier === p) {
    // I have the ball: drive at the goal, steering around the nearest defender.
    // The dodge is a sideways nudge, not a U-turn: the goal stays the target.
    const { foe, d } = nearestFoe(state, p);
    let mx = attackX - p.x;
    let my = (GOAL_CY + (p.y - GOAL_CY) * 0.35) - p.y;
    if (foe !== null && d < 120) {
      const away = norm(p.x - foe.x, p.y - foe.y);
      // Keep only the sideways part of the dodge so I never run from the goal.
      const drive = norm(mx, my);
      const side = away.x * -drive.y + away.y * drive.x;
      const strength = (1 - d / 120) * 200;
      mx += -drive.y * side * strength;
      my += drive.x * side * strength;
    }
    const dir = norm(mx, my);
    target = { x: p.x + dir.x * 200, y: clamp(p.y + dir.y * 200, PITCH.y + 20, PITCH.y + PITCH.height - 20) };
    sprint = d > 90;
  } else if (carrier !== null && carrier.team === p.team) {
    // My team has it: forwards make runs in behind, ahead of the ball, so the
    // carrier always has a forward pass; defenders drop behind for the recycle.
    const attack = TEAMS[p.team].attack;
    const myIndex = state.players.indexOf(p) % 5;
    if (p.role === 'FW') {
      const lane = myIndex === 3 ? -1 : 1;
      target = {
        x: clamp(ball.x + attack * 175, PITCH.x + 40, PITCH.x + PITCH.width - 40),
        y: clamp(GOAL_CY + lane * 135 + (ball.y - GOAL_CY) * 0.2, PITCH.y + 30, PITCH.y + PITCH.height - 30),
      };
    } else if (p.role === 'DF') {
      target = {
        x: clamp(ball.x - attack * 130, PITCH.x + 30, PITCH.x + PITCH.width - 30),
        y: clamp(p.homeY + (ball.y - p.homeY) * 0.2, PITCH.y + 30, PITCH.y + PITCH.height - 30),
      };
    } else {
      target = home;
    }
  } else if (carrier !== null) {
    // They have it: the nearest outfielder presses, the next one covers
    // goalside; the rest hold their shape.
    const rank = state.players
      .filter((q) => q.team === p.team && q.role !== 'GK')
      .map((q) => ({ q, d: dist(q.x, q.y, ball.x, ball.y) }))
      .sort((a, b) => a.d - b.d);
    const pressing = rank.length > 0 && rank[0].q === p;
    const covering = rank.length > 1 && rank[1].q === p;
    if (pressing) {
      target = { x: ball.x + ball.vx * 0.12, y: ball.y + ball.vy * 0.12 };
      sprint = dist(p.x, p.y, ball.x, ball.y) > 130;
    } else if (covering) {
      // Cover: between the ball and my goal, ready for the second ball.
      // Tighter when the ball is near my goal.
      const nearGoal = Math.abs(ball.x - myGoalX) < 300;
      const t = nearGoal ? 0.7 : 0.5;
      target = {
        x: ball.x + (myGoalX - ball.x) * t,
        y: ball.y + (GOAL_CY - ball.y) * 0.25,
      };
    } else {
      // Goalside: between the ball and my goal, near my home spot.
      const t = 0.45;
      target = {
        x: home.x + (ball.x - home.x) * t * 0.5,
        y: home.y + (ball.y - home.y) * t,
      };
      // Shuffle toward the goal line when the ball is close to it.
      const danger = 1 - clamp(Math.abs(ball.x - myGoalX) / (PITCH.width / 2), 0, 1);
      target.x = target.x + (myGoalX - target.x) * danger * 0.35;
    }
  } else {
    // Loose ball: the nearest two of my team chase it, the rest hold shape.
    const rank = state.players
      .filter((q) => q.team === p.team && q.role !== 'GK')
      .map((q) => ({ q, d: dist(q.x, q.y, ball.x, ball.y) }))
      .sort((a, b) => a.d - b.d);
    const chasing = rank.slice(0, 2).some((r) => r.q === p);
    if (chasing) {
      target = { x: ball.x + ball.vx * 0.18, y: ball.y + ball.vy * 0.18 };
      sprint = dist(p.x, p.y, ball.x, ball.y) > 160;
    } else {
      target = {
        x: home.x + (ball.x - home.x) * 0.25,
        y: home.y + (ball.y - home.y) * 0.25,
      };
    }
  }

  // Separation: never stand on a teammate's toes.
  for (const mate of state.players) {
    if (mate === p || mate.team !== p.team) continue;
    const d = dist(p.x, p.y, mate.x, mate.y);
    if (d > 0.01 && d < PLAYER.radius * 2 + 6) {
      const away = norm(p.x - mate.x, p.y - mate.y);
      target = { x: target.x + away.x * 40, y: target.y + away.y * 40 };
    }
  }

  const dir = norm(target.x - p.x, target.y - p.y);
  const d = dist(p.x, p.y, target.x, target.y);
  if (d < 6) return { x: 0, y: 0, sprint: false };
  void autopilot;
  return { x: dir.x, y: dir.y, sprint };
}

/**
 * What an AI ball carrier does with it: shoot when close, pass when pressed,
 * otherwise keep dribbling. Returns {pass} or {shoot:{power, aimY}} or null.
 * `dt` scales the per-second chances so the rate does not depend on step size.
 */
export function decideAction(state, p, random, dt, autopilot) {
  const ball = state.ball;
  const attackX = attackGoalX(p.team);
  const goalDist = Math.hypot(attackX - ball.x, GOAL_CY - ball.y);
  const { foe, d } = nearestFoe(state, p);

  if (p.role === 'GK') {
    if (random() < dt * 2.5) return { pass: true };
    return null;
  }
  // Shoot: in range, roughly in front of goal, and not too crowded. Closer
  // in, shoot sooner — dribbling into the goalmouth is the keeper's ball.
  const inRange = goalDist < 320;
  const angleOk = Math.abs(ball.y - GOAL_CY) < 230;
  const shootP = (inRange && angleOk ? (goalDist < 260 ? 0.9 : 0.4) : 0) * (autopilot ? 1.4 : 1);
  if (shootP > 0 && random() < shootP * dt) {
    const power = clamp(goalDist / 420, 0.4, 1);
    return { shoot: { power, aimY: GOAL_CY + (random() - 0.5) * 100 } };
  }
  // Pass: a defender is breathing down my neck.
  if (foe !== null && d < 62 && random() < 0.5 * dt) return { pass: true };
  // Or a teammate is wide open upfield and I am going nowhere.
  if (goalDist > 320 && random() < 0.05 * dt) return { pass: true };
  return null;
}
