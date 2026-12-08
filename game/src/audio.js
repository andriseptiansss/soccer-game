// Sound effects, synthesised with WebAudio: no audio files, nothing fetched.
// Everything is a no-op until the first user gesture unlocks the context, and
// a browser with no WebAudio simply stays silent.

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (context !== null) return context;
    try {
      const Ctor = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    } catch {
      context = null;
    }
    return context;
  }

  /** Call from a user gesture so the context is allowed to start. */
  function unlock() {
    const ctx = ensure();
    if (ctx !== null && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(freq, dur, type, vol, when = 0, slideTo = null) {
    const ctx = ensure();
    if (ctx === null || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, vol, filterFreq, when = 0, sweepTo = null) {
    const ctx = ensure();
    if (ctx === null || muted) return;
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    if (sweepTo !== null) filter.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  return {
    unlock,
    toggleMute() {
      muted = !muted;
      return muted;
    },
    /** A boot kicked: low thump plus a touch of grass noise. */
    kick(power = 0.5) {
      tone(150 + power * 60, 0.1, 'sine', 0.5 + power * 0.4, 0, 55);
      noise(0.06, 0.12 + power * 0.15, 900);
    },
    /** A short pass: softer, higher knock. */
    pass() {
      tone(210, 0.07, 'triangle', 0.28, 0, 120);
    },
    /** The referee's whistle: two peeps, or one long blast for full time. */
    whistle(long = false) {
      const peeps = long ? [[0, 0.9]] : [[0, 0.16], [0.24, 0.16]];
      for (const [when, dur] of peeps) {
        tone(2350, dur, 'square', 0.1, when);
        tone(2480, dur, 'square', 0.06, when);
      }
    },
    /** The crowd erupts: a swell of filtered noise, then a happy tail. */
    cheer() {
      noise(1.6, 0.5, 700, 0, 1600);
      noise(1.2, 0.22, 1400, 0.15);
    },
    /** A groan for a shot that sails over the bar. */
    groan() {
      noise(0.7, 0.18, 420, 0, 240);
    },
    /** The keeper gets a glove to it. */
    save() {
      tone(320, 0.09, 'sine', 0.35, 0, 140);
      noise(0.08, 0.2, 1400);
    },
    click() {
      tone(660, 0.05, 'triangle', 0.2);
    },
  };
}
