// The game's rules and state, with no drawing and no browser in it: the pitch,
// the ball's physics, possession, passing, shooting, tackles, set pieces,
// goals, the clock and the match's phases. step() advances one fixed step and
// returns what happened as bit flags, so the caller can react (sounds, banners)
// without the world knowing about screens or sound. Nothing here allocates
// after createWorld returns, except the confetti burst on a goal.
import {
  BALL, FIELD, FORMATION, GOAL, MATCH_SECONDS, PASS, PITCH, PLAYER, SHOOT, TEAMS,
} from './config.js';
import { decideAction, decideMove } from './ai.js';

export const PHASE_TITLE = 'title';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_SETPIECE = 'setpiece';
export const PHASE_KICKOFF = 'kickoff';
export const PHASE_FULLTIME = 'fulltime';

export const EVENT_GOAL = 1;
export const EVENT_SAVE = 2;
export const EVENT_FULLTIME = 4;
export const EVENT_KICK = 8;
export const EVENT_PASS = 16;
export const EVENT_OVER_BAR = 32;
export const EVENT_WHISTLE = 64;
export const EVENT_TACKLE = 128;

const GOAL_CY = PITCH.y + PITCH.height / 2;
const GOAL_TOP = GOAL_CY - GOAL.mouth / 2;
const GOAL_BOTTOM = GOAL_CY + GOAL.mouth / 2;
const CENTRE = { x: PITCH.x + PITCH.width / 2, y: GOAL_CY };

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Formation spot for a team, in logical pixels (team 1's spots are mirrored). */
function spot(team, index) {
  const f = FORMATION[index];
  const fx = TEAMS[team].attack === 1 ? f.x : 1 - f.x;
  return { x: PITCH.x + fx * PITCH.width, y: PITCH.y + f.y * PITCH.height };
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let i = 0; i < 5; i += 1) {
      const s = spot(team, i);
      players.push({
        team, role: FORMATION[i].role, num: i === 0 ? 1 : i + 1,
        x: s.x, y: s.y, vx: 0, vy: 0, dirX: TEAMS[team].attack, dirY: 0,
        stamina: 100, sprinting: false, tackleCd: 0,
        homeX: s.x, homeY: s.y, controlled: false,
      });
    }
  }
  const ball = { x: CENTRE.x, y: CENTRE.y, vx: 0, vy: 0, z: 0, vz: 0, passTarget: -1, spin: 0 };
  const confetti = [];
  const state = {
    players, ball, confetti,
    phase: PHASE_TITLE,
    clock: MATCH_SECONDS,
    score: [0, 0],
    stats: { shots: [0, 0], passes: [0, 0], saves: [0, 0] },
    possession: -1,
    lastTouch: 0,
    /** Seconds a new carrier cannot be tackled (lets a pass settle). */
    controlGrace: 0,
    charge: 0,
    goalTimer: 0,
    kickoffTimer: 0,
    setpieceTimer: 0,
    banner: null,
    excitement: 0,
    time: 0,
    switchTimer: 0,
    lastGoalTeam: -1,
  };

  function showBanner(text, sub, dur) {
    state.banner = { text, sub, t: 0, dur };
  }

  function resetPositions(kickoffTeam) {
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      const s = spot(p.team, i % 5);
      p.x = s.x;
      p.y = s.y;
      p.vx = 0;
      p.vy = 0;
      p.dirX = TEAMS[p.team].attack;
      p.dirY = 0;
      p.stamina = 100;
      p.tackleCd = 0;
      p.controlled = false;
    }
    // The kickoff taker stands at the centre spot with the ball.
    const taker = players[kickoffTeam * 5 + 3];
    taker.x = CENTRE.x - TEAMS[kickoffTeam].attack * 26;
    taker.y = CENTRE.y + 14;
    ball.x = CENTRE.x;
    ball.y = CENTRE.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.z = 0;
    ball.vz = 0;
    ball.passTarget = -1;
    state.possession = kickoffTeam * 5 + 3;
    state.lastTouch = kickoffTeam;
    state.charge = 0;
    state.controlGrace = 0.4;
    refreshControl();
  }

  function reset() {
    state.phase = PHASE_TITLE;
    state.clock = MATCH_SECONDS;
    state.score = [0, 0];
    state.stats = { shots: [0, 0], passes: [0, 0], saves: [0, 0] };
    state.possession = -1;
    state.lastTouch = 0;
    state.excitement = 0;
    state.banner = null;
    state.time = 0;
    confetti.length = 0;
    resetPositions(0);
    state.possession = -1;
  }

  function startMatch() {
    state.phase = PHASE_KICKOFF;
    state.clock = MATCH_SECONDS;
    state.score = [0, 0];
    state.stats = { shots: [0, 0], passes: [0, 0], saves: [0, 0] };
    state.excitement = 0;
    confetti.length = 0;
    resetPositions(0);
    state.kickoffTimer = 1.2;
    showBanner('KICK OFF', `${TEAMS[0].name} vs ${TEAMS[1].name}`, 1.2);
  }

  function nearestPlayer(team, x, y, outfieldOnly) {
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      if (team !== -1 && p.team !== team) continue;
      if (outfieldOnly && p.role === 'GK') continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** The human plays for team 0: control follows the red outfielder nearest the ball. */
  function refreshControl() {
    for (const p of players) p.controlled = false;
    if (state.possession >= 0 && players[state.possession].team === 0) {
      players[state.possession].controlled = true;
      return;
    }
    const p = nearestPlayer(0, ball.x, ball.y, true);
    if (p !== null) p.controlled = true;
  }

  function carrier() {
    return state.possession >= 0 ? players[state.possession] : null;
  }

  /** Give the ball to a player: possession, a short tackle grace, control. */
  function gainPossession(index) {
    state.possession = index;
    state.lastTouch = players[index].team;
    state.controlGrace = 0.4;
    ball.passTarget = -1;
    refreshControl();
  }

  function spawnConfetti(x, y) {
    const colours = ['#ffd94d', '#e23b3b', '#2f6fe0', '#ffffff', '#37c978'];
    for (let i = 0; i < 90; i += 1) {
      confetti.push({
        x, y,
        vx: (random() - 0.5) * 520,
        vy: -random() * 420 - 60,
        life: 1.4 + random() * 0.9,
        t: 0,
        colour: colours[i % colours.length],
        size: 3 + random() * 4,
      });
    }
  }

  function awardGoal(scoringTeam) {
    state.score[scoringTeam] += 1;
    state.lastGoalTeam = scoringTeam;
    state.phase = PHASE_GOAL;
    state.goalTimer = 2.4;
    state.excitement = 1;
    state.possession = -1;
    spawnConfetti(scoringTeam === 0 ? PITCH.x + PITCH.width - 60 : PITCH.x + 60, GOAL_CY);
    showBanner('GOAL!', `${TEAMS[scoringTeam].name} score — ${state.score[0]} : ${state.score[1]}`, 2.4);
  }

  /** Dead ball: place it, hand it to the nearest player of `team`, brief pause. */
  function setPiece(kind, x, y, team) {
    ball.x = clamp(x, PITCH.x + 30, PITCH.x + PITCH.width - 30);
    ball.y = clamp(y, PITCH.y + 30, PITCH.y + PITCH.height - 30);
    ball.vx = 0;
    ball.vy = 0;
    ball.z = 0;
    ball.vz = 0;
    ball.passTarget = -1;
    const taker = nearestPlayer(team, ball.x, ball.y, false);
    if (taker !== null) {
      taker.x = ball.x - TEAMS[team].attack * 26;
      taker.y = ball.y;
      taker.vx = 0;
      taker.vy = 0;
      state.possession = players.indexOf(taker);
      state.lastTouch = team;
      state.controlGrace = 0.4;
    }
    state.phase = PHASE_SETPIECE;
    state.setpieceTimer = 0.9;
    showBanner(kind, TEAMS[team].name, 0.9);
  }

  function doShoot(p, power, aimX, aimY) {
    const goalX = TEAMS[p.team].attack === 1 ? PITCH.x + PITCH.width : PITCH.x;
    const tx = aimX !== null && aimX !== undefined ? aimX : goalX;
    const ty = aimY !== null && aimY !== undefined ? aimY : GOAL_CY;
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    const speed = SHOOT.minSpeed + (SHOOT.maxSpeed - SHOOT.minSpeed) * power;
    ball.vx = (dx / len) * speed;
    ball.vy = (dy / len) * speed;
    ball.vz = 0.6 + SHOOT.rise * power;
    ball.passTarget = -1;
    state.possession = -1;
    state.lastTouch = p.team;
    state.stats.shots[p.team] += 1;
    state.charge = 0;
  }

  function doPass(p, dirX, dirY) {
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== p.team || mate === p) continue;
      const dx = mate.x - p.x;
      const dy = mate.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const align = (dx * dirX + dy * dirY) / d;
      const forward = TEAMS[p.team].attack * dx / (PITCH.width / 2);
      let nearestFoe = Infinity;
      for (const foe of players) {
        if (foe.team === p.team) continue;
        nearestFoe = Math.min(nearestFoe, dist(mate.x, mate.y, foe.x, foe.y));
      }
      const score = align * 2 + forward * 1.2 + Math.min(nearestFoe, 220) / 220 - d / 900;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    if (best === null) return;
    const leadX = best.x + best.vx * PASS.lead;
    const leadY = best.y + best.vy * PASS.lead;
    const dx = leadX - ball.x;
    const dy = leadY - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / len) * PASS.speed;
    ball.vy = (dy / len) * PASS.speed;
    ball.vz = 0;
    ball.passTarget = players.indexOf(best);
    state.possession = -1;
    state.lastTouch = p.team;
    state.stats.passes[p.team] += 1;
  }

  function movePlayer(p, mx, my, sprint, dt) {
    const len = Math.hypot(mx, my);
    let speed = PLAYER.speed;
    const carrying = state.possession >= 0 && players[state.possession] === p;
    if (carrying) speed *= PLAYER.carryMultiplier;
    p.sprinting = false;
    if (sprint && p.stamina > PLAYER.sprintFloor && len > 0.1) {
      speed *= PLAYER.sprintMultiplier;
      p.sprinting = true;
      p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
    } else {
      p.stamina = Math.min(100, p.stamina + PLAYER.staminaRegen * dt);
    }
    if (len > 0.01) {
      p.vx = (mx / len) * speed;
      p.vy = (my / len) * speed;
      p.dirX = mx / len;
      p.dirY = my / len;
    } else {
      p.vx = 0;
      p.vy = 0;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = clamp(p.x, PITCH.x - GOAL.depth, PITCH.x + PITCH.width + GOAL.depth);
    p.y = clamp(p.y, PITCH.y - 8, PITCH.y + PITCH.height + 8);
    if (p.tackleCd > 0) p.tackleCd -= dt;
  }

  function updateBall(dt) {
    const c = carrier();
    if (c !== null) {
      ball.x = c.x + c.dirX * 24;
      ball.y = c.y + c.dirY * 24;
      ball.vx = c.vx;
      ball.vy = c.vy;
      ball.z = 0;
      ball.vz = 0;
      ball.spin += Math.hypot(c.vx, c.vy) * dt * 0.02;
      return;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const damp = Math.exp(-BALL.friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    if (ball.z > 0 || ball.vz !== 0) {
      ball.vz -= 7.5 * dt;
      ball.z += ball.vz * dt;
      if (ball.z <= 0) {
        ball.z = 0;
        ball.vz = 0;
      }
    }
    ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.02;
    // A loose ball is picked up by the nearest player it rolls into — nearest
    // first, so no team wins a 50/50 ball just by standing earlier in the list.
    const speed = Math.hypot(ball.vx, ball.vy);
    if (ball.passTarget >= 0 && ball.z <= 0.3) {
      const target = players[ball.passTarget];
      if (target !== undefined && dist(target.x, target.y, ball.x, ball.y) < 34 && speed < 780) {
        gainPossession(ball.passTarget);
        return;
      }
    }
    if (ball.z <= 0.3 && speed < BALL.controlSpeed) {
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < players.length; i += 1) {
        const d = dist(players[i].x, players[i].y, ball.x, ball.y);
        if (d < PLAYER.controlRadius && d < bestD) {
          bestD = d;
          best = i;
        }
      }
      if (best >= 0) {
        gainPossession(best);
        return;
      }
    }
    // A fast ball bounces softly off outfielders; only the keeper can stop one.
    if (speed >= BALL.controlSpeed && ball.z < 0.3) {
      for (const p of players) {
        if (p.role === 'GK') continue;
        const d = dist(p.x, p.y, ball.x, ball.y);
        if (d < PLAYER.radius + BALL.radius + 2) {
          const nx = (ball.x - p.x) / (d || 1);
          const ny = (ball.y - p.y) / (d || 1);
          const dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            ball.vx = (ball.vx - 1.6 * dot * nx) * 0.55;
            ball.vy = (ball.vy - 1.6 * dot * ny) * 0.55;
            ball.x = p.x + nx * (PLAYER.radius + BALL.radius + 3);
            ball.y = p.y + ny * (PLAYER.radius + BALL.radius + 3);
          }
        }
      }
    }
  }

  /** Goalkeeper save: a fast ball on target is caught slow, parried fast. Returns true if saved. */
  function keeperSave(dt) {
    void dt;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed < BALL.fastSpeed || ball.z > 0.4) return false;
    for (let t = 0; t < 2; t += 1) {
      const gk = players[t * 5];
      const goalX = TEAMS[t].attack === 1 ? PITCH.x : PITCH.x + PITCH.width;
      const headingToGoal = TEAMS[t].attack === 1 ? ball.vx < 0 : ball.vx > 0;
      if (!headingToGoal) continue;
      const d = dist(gk.x, gk.y, ball.x, ball.y);
      if (d > 56) continue;
      // The closer the keeper is to the ball's line, the better the save.
      const lineDist = Math.abs(ball.y - gk.y);
      if (lineDist > 64) continue;
      if (speed < 680 || random() < 0.65) {
        gainPossession(t * 5);
        ball.vx = 0;
        ball.vy = 0;
        ball.z = 0;
        ball.vz = 0;
        state.stats.saves[t] += 1;
        return true;
      }
      // Parried away from goal.
      ball.vx = -ball.vx * 0.45;
      ball.vy = (random() - 0.5) * 420;
      ball.vz = 0.8;
      state.stats.saves[t] += 1;
      return true;
    }
    return false;
  }

  /** Returns an event flag when the ball leaves the pitch or scores. */
  function checkBallOut() {
    const b = ball;
    const inMouth = b.y > GOAL_TOP && b.y < GOAL_BOTTOM;
    if (b.x < PITCH.x) {
      if (inMouth && b.z < BALL.barHeight) {
        awardGoal(1);
        return EVENT_GOAL;
      }
      if (b.x < PITCH.x - GOAL.depth) {
        if (inMouth && b.z >= BALL.barHeight) return overBar(1);
        setPiece('GOAL KICK', PITCH.x + 130, clamp(b.y, PITCH.y + 120, PITCH.y + PITCH.height - 120), 0);
        return EVENT_WHISTLE;
      }
      return 0;
    }
    if (b.x > PITCH.x + PITCH.width) {
      if (inMouth && b.z < BALL.barHeight) {
        awardGoal(0);
        return EVENT_GOAL;
      }
      if (b.x > PITCH.x + PITCH.width + GOAL.depth) {
        if (inMouth && b.z >= BALL.barHeight) return overBar(0);
        setPiece('GOAL KICK', PITCH.x + PITCH.width - 130, clamp(b.y, PITCH.y + 120, PITCH.y + PITCH.height - 120), 1);
        return EVENT_WHISTLE;
      }
      return 0;
    }
    if (b.z < 0.3 && b.y < PITCH.y) {
      setPiece('THROW-IN', b.x, PITCH.y, state.lastTouch === 0 ? 1 : 0);
      return EVENT_WHISTLE;
    }
    if (b.z < 0.3 && b.y > PITCH.y + PITCH.height) {
      setPiece('THROW-IN', b.x, PITCH.y + PITCH.height, state.lastTouch === 0 ? 1 : 0);
      return EVENT_WHISTLE;
    }
    return 0;
  }

  function overBar(defendingTeam) {
    // A shot that rose over the bar: groan, then a goal kick to the defence.
    setPiece('GOAL KICK', PITCH.x + (defendingTeam === 0 ? 130 : PITCH.width - 130),
      clamp(ball.y, PITCH.y + 120, PITCH.y + PITCH.height - 120), defendingTeam);
    return EVENT_OVER_BAR;
  }

  function updateConfetti(dt) {
    for (let i = confetti.length - 1; i >= 0; i -= 1) {
      const c = confetti[i];
      c.t += dt;
      c.vy += 520 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (c.t >= c.life || c.y > FIELD.height + 20) confetti.splice(i, 1);
    }
    if (state.excitement > 0) state.excitement = Math.max(0, state.excitement - 0.22 * dt);
  }

  /**
   * One fixed step. `human` is the controlled player's input
   * ({move{x,y}, sprint, passPressed, shootHeld, shootReleased, aim{x,y}|null}).
   * In the title phase the ball is loose and both teams play themselves.
   */
  function step(dt, human) {
    let events = 0;
    state.time += dt;
    if (state.banner !== null) {
      state.banner.t += dt;
      if (state.banner.t >= state.banner.dur) state.banner = null;
    }
    updateConfetti(dt);

    if (state.phase === PHASE_FULLTIME) return events;
    if (state.phase === PHASE_GOAL) {
      state.goalTimer -= dt;
      // Players jog back while the crowd celebrates.
      for (const p of players) {
        const s = spot(p.team, players.indexOf(p) % 5);
        movePlayer(p, s.x - p.x, s.y - p.y, false, dt * 0.4);
      }
      updateBall(dt);
      if (state.goalTimer <= 0) {
        resetPositions(state.lastGoalTeam === 0 ? 1 : 0);
        state.phase = PHASE_KICKOFF;
        state.kickoffTimer = 1.2;
        showBanner('KICK OFF', '', 1.2);
      }
      return events;
    }
    if (state.phase === PHASE_KICKOFF) {
      state.kickoffTimer -= dt;
      updateBall(dt);
      if (state.kickoffTimer <= 0) state.phase = PHASE_PLAY;
      return events;
    }
    if (state.phase === PHASE_SETPIECE) {
      state.setpieceTimer -= dt;
      updateBall(dt);
      if (state.setpieceTimer <= 0) state.phase = PHASE_PLAY;
      return events;
    }

    // PHASE_TITLE or PHASE_PLAY from here.
    if (state.phase === PHASE_PLAY) {
      state.clock -= dt;
      if (state.clock <= 0) {
        state.clock = 0;
        state.phase = PHASE_FULLTIME;
        state.possession = -1;
        showBanner('FULL TIME', `${TEAMS[0].short} ${state.score[0]} : ${state.score[1]} ${TEAMS[1].short}`, 999);
        return EVENT_FULLTIME | EVENT_WHISTLE;
      }
    }

    const c = carrier();
    // Human input: only when the human's team has the ball, or the ball is loose.
    const humanPlayer = players.find((p) => p.controlled);
    if (human !== null && humanPlayer !== undefined) {
      const isCarrier = c === humanPlayer;
      if (state.phase === PHASE_PLAY) {
        if (human.passPressed && isCarrier) {
          doPass(humanPlayer, human.move.x || humanPlayer.dirX, human.move.y || humanPlayer.dirY);
          events |= EVENT_PASS;
        } else if (human.shootReleased && isCarrier) {
          if (human.forceCharge !== undefined && human.forceCharge !== null) state.charge = human.forceCharge;
          const aim = human.aim;
          const goalX = PITCH.x + (TEAMS[0].attack === 1 ? PITCH.width : 0);
          const aimY = aim !== null ? clamp(aim.y, GOAL_TOP + 12, GOAL_BOTTOM - 12)
            : GOAL_CY + human.move.y * 55;
          const aimX = aim !== null ? clamp(aim.x, goalX - 40, goalX + 40) : goalX;
          doShoot(humanPlayer, Math.max(0.25, state.charge), aimX, aimY);
          events |= EVENT_KICK;
        } else if (human.shootHeld && isCarrier) {
          state.charge = Math.min(1, state.charge + dt / SHOOT.chargeTime);
        } else {
          state.charge = 0;
        }
      }
    }

    // An AI carrier decides what to do with the ball: shoot, pass, or dribble.
    // A controlled carrier is the human's (or the autopilot's) job — unless no
    // human input is coming at all, in which case the AI plays both sides.
    const aiCarrier = carrier();
    if ((state.phase === PHASE_PLAY || state.phase === PHASE_TITLE) && aiCarrier !== null && (!aiCarrier.controlled || human === null)) {
      const act = decideAction(state, aiCarrier, random, dt, state.phase === PHASE_TITLE);
      if (act !== null && act.pass) {
        doPass(aiCarrier, TEAMS[aiCarrier.team].attack, 0);
        events |= EVENT_PASS;
      } else if (act !== null && act.shoot) {
        doShoot(aiCarrier, act.shoot.power, undefined, act.shoot.aimY);
        events |= EVENT_KICK;
      }
    }

    // Move every player: the human's by input, the rest by the AI.
    for (const p of players) {
      if (state.phase === PHASE_TITLE) {
        const mv = decideMove(state, p, random, true);
        movePlayer(p, mv.x, mv.y, mv.sprint, dt);
        continue;
      }
      if (p.controlled && human !== null) {
        movePlayer(p, human.move.x, human.move.y, human.sprint, dt);
      } else {
        const mv = decideMove(state, p, random, false);
        movePlayer(p, mv.x, mv.y, mv.sprint, dt);
      }
    }

    // Tackles: a defender closing on the carrier can poke the ball loose.
    // A fresh carrier gets a moment's grace so a pass can settle.
    if (state.controlGrace > 0) state.controlGrace -= dt;
    const car = carrier();
    if (car !== null && ball.z < 0.3 && state.phase === PHASE_PLAY && state.controlGrace <= 0) {
      for (const p of players) {
        if (p.team === car.team || p.tackleCd > 0) continue;
        if (dist(p.x, p.y, ball.x, ball.y) < PLAYER.tackleRadius) {
          p.tackleCd = PLAYER.tackleCooldown;
          if (random() < PLAYER.tackleChance) {
            const dx = ball.x - p.x;
            const dy = ball.y - p.y;
            const len = Math.hypot(dx, dy) || 1;
            ball.vx = (dx / len) * 300 + (random() - 0.5) * 160;
            ball.vy = (dy / len) * 300 + (random() - 0.5) * 160;
            ball.passTarget = -1;
            state.possession = -1;
            state.lastTouch = p.team;
            events |= EVENT_TACKLE;
            refreshControl();
          }
          break;
        }
      }
    }

    updateBall(dt);
    if (state.phase === PHASE_PLAY) {
      if (keeperSave(dt)) events |= EVENT_SAVE;
      events |= checkBallOut();
    } else {
      // Title demo: the ball stays in play and bounces off the lines, so the
      // attract match never scores, never stops, and never leaves the title.
      const b = state.ball;
      if (b.x < PITCH.x) { b.x = PITCH.x; b.vx = Math.abs(b.vx); }
      if (b.x > PITCH.x + PITCH.width) { b.x = PITCH.x + PITCH.width; b.vx = -Math.abs(b.vx); }
      if (b.y < PITCH.y) { b.y = PITCH.y; b.vy = Math.abs(b.vy); }
      if (b.y > PITCH.y + PITCH.height) { b.y = PITCH.y + PITCH.height; b.vy = -Math.abs(b.vy); }
    }

    // Control follows the ball when it is loose.
    state.switchTimer -= dt;
    if (state.possession < 0 && state.switchTimer <= 0) {
      state.switchTimer = 0.4;
      refreshControl();
    }
    return events;
  }

  reset();
  return { state, reset, startMatch, step, refreshControl };
}
