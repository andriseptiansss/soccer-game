// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Canvas shapes and text for the pitch, the crowd,
// the players, the ball, the HUD and the panels.
import { BALL, FIELD, GOAL, MATCH_SECONDS, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const GOAL_CY = PITCH.y + PITCH.height / 2;
const GOAL_TOP = GOAL_CY - GOAL.mouth / 2;
const GOAL_BOTTOM = GOAL_CY + GOAL.mouth / 2;

/** Crowd dots in the stands, placed once at boot (seeded, so they never jump around). */
function makeCrowd() {
  let seed = 20261207;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const colours = ['#e8e4d8', '#d94f4f', '#4f7ed9', '#f2c94c', '#7ec97e', '#c9c9c9', '#e08a3c'];
  const dots = [];
  const bands = [
    { x0: 8, y0: 8, x1: FIELD.width - 8, y1: PITCH.y - 14 },
    { x0: 8, y0: PITCH.y + PITCH.height + 14, x1: FIELD.width - 8, y1: FIELD.height - 8 },
    { x0: 8, y0: PITCH.y - 10, x1: PITCH.x - 14, y1: PITCH.y + PITCH.height + 10 },
    { x0: PITCH.x + PITCH.width + 14, y0: PITCH.y - 10, x1: FIELD.width - 8, y1: PITCH.y + PITCH.height + 10 },
  ];
  for (const band of bands) {
    const area = (band.x1 - band.x0) * (band.y1 - band.y0);
    const count = Math.floor(area / 260);
    for (let i = 0; i < count; i += 1) {
      dots.push({
        x: band.x0 + rnd() * (band.x1 - band.x0),
        y: band.y0 + rnd() * (band.y1 - band.y0),
        r: 2.2 + rnd() * 2.4,
        colour: colours[Math.floor(rnd() * colours.length)],
        phase: rnd() * Math.PI * 2,
      });
    }
  }
  return dots;
}

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const crowd = makeCrowd();
  const fonts = new Map();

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

  function text(value, x, y, size, color, align, weight = 400) {
    const key = `${weight}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${'system-ui, -apple-system, "Segoe UI", sans-serif'}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawStands(state) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Seat rows: faint horizontal bands behind the crowd.
    context.fillStyle = PALETTE.standSeat;
    for (let y = 10; y < PITCH.y - 12; y += 12) context.fillRect(10, y, FIELD.width - 20, 5);
    for (let y = PITCH.y + PITCH.height + 16; y < FIELD.height - 10; y += 12) context.fillRect(10, y, FIELD.width - 20, 5);
    // The crowd: dots that jump when the excitement is up.
    for (let i = 0; i < crowd.length; i += 1) {
      const d = crowd[i];
      const jump = state.excitement > 0
        ? -Math.abs(Math.sin(state.time * 9 + d.phase)) * state.excitement * 9
        : 0;
      context.fillStyle = d.colour;
      context.beginPath();
      context.arc(d.x, d.y + jump, d.r, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    // Mowing stripes.
    const stripes = 12;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    // Boundary.
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, GOAL_CY, 78, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, GOAL_CY, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, six-yard boxes, spots and arcs, both ends.
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      context.strokeStyle = PALETTE.line;
      context.lineWidth = 3;
      context.strokeRect(Math.min(gx, gx + dir * 150), GOAL_CY - 165, 150, 330);
      context.strokeRect(Math.min(gx, gx + dir * 62), GOAL_CY - 92, 62, 184);
      context.beginPath();
      context.arc(gx + dir * 108, GOAL_CY, 4, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(gx + dir * 108, GOAL_CY, 62, side === 0 ? -Math.PI / 3 : Math.PI - Math.PI / 3, side === 0 ? Math.PI / 3 : Math.PI + Math.PI / 3);
      context.stroke();
    }
  }

  function drawGoals() {
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? -1 : 1;
      // Net.
      context.fillStyle = 'rgba(255,255,255,0.10)';
      context.fillRect(Math.min(gx, gx + dir * GOAL.depth), GOAL_TOP, GOAL.depth, GOAL.mouth);
      context.strokeStyle = PALETTE.net;
      context.lineWidth = 1;
      for (let y = GOAL_TOP + 10; y < GOAL_BOTTOM; y += 14) {
        context.beginPath();
        context.moveTo(Math.min(gx, gx + dir * GOAL.depth), y);
        context.lineTo(Math.max(gx, gx + dir * GOAL.depth), y);
        context.stroke();
      }
      for (let x = 0; x <= GOAL.depth; x += 9) {
        context.beginPath();
        context.moveTo(gx + dir * x, GOAL_TOP);
        context.lineTo(gx + dir * x, GOAL_BOTTOM);
        context.stroke();
      }
      // Posts and crossbar.
      context.fillStyle = '#ffffff';
      context.fillRect(gx - 3, GOAL_TOP - 3, 6, 6);
      context.fillRect(gx - 3, GOAL_BOTTOM - 3, 6, 6);
      context.fillRect(gx - 3, GOAL_TOP - 3, 6, GOAL.mouth + 6);
    }
  }

  function drawBall(state) {
    const b = state.ball;
    const lift = b.z * 34;
    const scale = 1 + b.z * 0.32;
    // Shadow stays on the grass and fades as the ball rises.
    context.fillStyle = `rgba(0,0,0,${0.3 - Math.min(0.2, b.z * 0.25)})`;
    context.beginPath();
    context.ellipse(b.x, b.y + 4, BALL.radius * 1.1, BALL.radius * 0.45, 0, 0, Math.PI * 2);
    context.fill();
    // The ball itself, with a pentagon that spins as it rolls.
    context.save();
    context.translate(b.x, b.y - lift);
    context.scale(scale, scale);
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(0, 0, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(0,0,0,0.35)';
    context.lineWidth = 1;
    context.stroke();
    context.fillStyle = PALETTE.ballPatch;
    context.save();
    context.rotate(b.spin);
    context.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * 4.2;
      const py = Math.sin(a) * 4.2;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
    context.restore();
    context.restore();
  }

  function drawPlayers(state) {
    for (const p of state.players) {
      const team = TEAMS[p.team];
      const shirt = p.role === 'GK' ? team.keeper : team.shirt;
      // Shadow.
      context.fillStyle = PALETTE.shadow;
      context.beginPath();
      context.ellipse(p.x, p.y + PLAYER.radius * 0.75, PLAYER.radius, PLAYER.radius * 0.4, 0, 0, Math.PI * 2);
      context.fill();
      // Body.
      context.fillStyle = shirt;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(0,0,0,0.4)';
      context.lineWidth = 2;
      context.stroke();
      // Facing tick.
      context.strokeStyle = 'rgba(255,255,255,0.85)';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(p.x, p.y);
      context.lineTo(p.x + p.dirX * (PLAYER.radius + 5), p.y + p.dirY * (PLAYER.radius + 5));
      context.stroke();
      // Number.
      text(String(p.num), p.x, p.y + 5, 15, '#ffffff', 'center', 700);
      // Controlled player: ring, arrow above, stamina bar below.
      if (p.controlled) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(p.x, p.y, PLAYER.radius + 6, 0, Math.PI * 2);
        context.stroke();
        const bob = Math.sin(state.time * 6) * 3;
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.moveTo(p.x, p.y - PLAYER.radius - 16 + bob);
        context.lineTo(p.x - 7, p.y - PLAYER.radius - 26 + bob);
        context.lineTo(p.x + 7, p.y - PLAYER.radius - 26 + bob);
        context.closePath();
        context.fill();
        // Stamina bar.
        const w = 40;
        context.fillStyle = 'rgba(0,0,0,0.55)';
        context.fillRect(p.x - w / 2, p.y + PLAYER.radius + 8, w, 6);
        context.fillStyle = p.stamina > 40 ? '#4ade80' : p.stamina > 18 ? '#f2c94c' : '#e23b3b';
        context.fillRect(p.x - w / 2, p.y + PLAYER.radius + 8, w * (p.stamina / 100), 6);
      }
    }
    // Shot charge meter above the carrier while Space is held.
    if (state.charge > 0.01 && state.possession >= 0) {
      const c = state.players[state.possession];
      const w = 54;
      const x = c.x - w / 2;
      const y = c.y - PLAYER.radius - 34;
      context.fillStyle = 'rgba(0,0,0,0.6)';
      roundRect(context, x - 2, y - 2, w + 4, 12, 4);
      context.fill();
      context.fillStyle = state.charge > 0.66 ? '#e23b3b' : state.charge > 0.33 ? '#f2c94c' : '#4ade80';
      roundRect(context, x, y, w * state.charge, 8, 3);
      context.fill();
    }
  }

  function drawConfetti(state) {
    for (const c of state.confetti) {
      context.globalAlpha = Math.max(0, 1 - c.t / c.life);
      context.fillStyle = c.colour;
      context.fillRect(c.x - c.size / 2, c.y - c.size / 2, c.size, c.size * 0.7);
    }
    context.globalAlpha = 1;
  }

  function drawHud(state) {
    const w = 420;
    const h = 64;
    const x = (FIELD.width - w) / 2;
    const y = 8;
    context.fillStyle = 'rgba(10,16,11,0.85)';
    roundRect(context, x, y, w, h, 10);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1.5;
    roundRect(context, x, y, w, h, 10);
    context.stroke();
    text(TEAMS[0].short, x + 26, y + 30, 24, TEAMS[0].shirt, 'left', 800);
    text(TEAMS[1].short, x + w - 26, y + 30, 24, TEAMS[1].shirt, 'right', 800);
    text(`${state.score[0]} : ${state.score[1]}`, FIELD.width / 2, y + 32, 30, PALETTE.text, 'center', 800);
    text(formatClock(state.clock), FIELD.width / 2, y + 56, 16, PALETTE.muted, 'center', 600);
    // Controls hint, bottom left; match facts, bottom right.
    text('WASD / arrows move · Shift sprint · X pass · Space shoot (hold to charge) · Click to shoot · P pause', 16, FIELD.height - 14, 15, PALETTE.muted, 'left');
    const s = state.stats;
    text(`Shots ${s.shots[0]}–${s.shots[1]}   Passes ${s.passes[0]}–${s.passes[1]}   Saves ${s.saves[0]}–${s.saves[1]}`, FIELD.width - 16, FIELD.height - 14, 15, PALETTE.muted, 'right');
  }

  function drawBanner(state) {
    const b = state.banner;
    if (b === null) return;
    const fade = b.t < 0.15 ? b.t / 0.15 : b.t > b.dur - 0.3 ? Math.max(0, (b.dur - b.t) / 0.3) : 1;
    const pop = 1 + Math.max(0, 0.25 - b.t) * 1.2;
    context.save();
    context.globalAlpha = fade;
    context.translate(FIELD.width / 2, 210);
    context.scale(pop, pop);
    context.fillStyle = 'rgba(10,16,11,0.72)';
    const w = 560;
    roundRect(context, -w / 2, -58, w, b.sub ? 118 : 96, 14);
    context.fill();
    text(b.text, 0, 6, 64, PALETTE.banner, 'center', 900);
    if (b.sub) text(b.sub, 0, 44, 22, PALETTE.text, 'center', 600);
    context.restore();
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const height = 150 + lines.length * 36;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(context, x, y, width, height, 16);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.2)';
    context.lineWidth = 1.5;
    roundRect(context, x, y, width, height, 16);
    context.stroke();
    text(title, FIELD.width / 2, y + 72, 52, accent ?? PALETTE.text, 'center', 900);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 122 + i * 36, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 22, PALETTE.gold, 'center', 700);
  }

  /** Paint one frame: the stands, the pitch, the players and ball, then the HUD or a panel. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state);
    drawPitch();
    drawGoals();
    drawPlayers(state);
    drawBall(state);
    drawConfetti(state);
    if (screen === SCREEN_TITLE) {
      drawHud(state);
      drawPanel('KICKOFF KINGS', [
        'Five-a-side arcade soccer. Two minutes, one winner.',
        'Move with WASD or the arrow keys. Shift to sprint, X to pass,',
        'hold Space to charge a shot — or click the goal to shoot at it.',
        best !== null && best !== undefined ? best : '',
      ].filter((l) => l !== ''), 'Press Space or click to kick off', PALETTE.gold);
      return;
    }
    drawHud(state);
    drawBanner(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The match waits for you.'], 'Press P or Space to resume');
    } else if (screen === SCREEN_OVER) {
      const [a, b] = state.score;
      const result = a > b ? `${TEAMS[0].name} win!` : b > a ? `${TEAMS[1].name} win!` : 'A draw — honours even.';
      const s = state.stats;
      drawPanel('FULL TIME', [
        result,
        `${TEAMS[0].short} ${a} : ${b} ${TEAMS[1].short}`,
        `Shots ${s.shots[0]}–${s.shots[1]} · Passes ${s.passes[0]}–${s.passes[1]} · Saves ${s.saves[0]}–${s.saves[1]}`,
        best !== null && best !== undefined ? best : '',
      ].filter((l) => l !== ''), 'Press Space or click to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    formatClock,
    /** Canvas CSS pixels (as the pointer gives them) into logical pitch pixels. */
    toLogical(cssX, cssY) {
      const ratio = window.devicePixelRatio || 1;
      return {
        x: (cssX * ratio - view.x) / view.scale,
        y: (cssY * ratio - view.y) / view.scale,
      };
    },
  };
}

// Re-exported for the shots module's clock display.
export { MATCH_SECONDS };
