// Synthesised sound effects, made with the Web Audio API — no audio files, no network.
// Everything here is original: a kick thump, a referee's whistle, a goal cheer arpeggio
// and a soft tackle tick. Created on the first user gesture; M toggles mute.

export function createSound() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, dur, type, gain, when, slideTo) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.15, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, gain, when, lowpass) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + (when || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain || 0.12, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass || 900;
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t0);
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    kick() {
      if (!ensure()) return;
      noise(0.09, 0.25, 0, 500);
      tone(140, 0.1, 'sine', 0.22, 0, 60);
    },
    tackle() {
      if (!ensure()) return;
      noise(0.06, 0.12, 0, 1200);
    },
    whistle(long) {
      if (!ensure()) return;
      // A pea whistle: two close tones beating against each other.
      tone(2350, long ? 0.7 : 0.28, 'square', 0.05, 0);
      tone(2480, long ? 0.7 : 0.28, 'square', 0.05, 0);
      if (long) {
        tone(2350, 0.5, 'square', 0.05, 0.8);
        tone(2480, 0.5, 'square', 0.05, 0.8);
      }
    },
    goal() {
      if (!ensure()) return;
      // Crowd swell + a rising three-note cheer.
      noise(0.9, 0.1, 0, 2400);
      tone(523, 0.16, 'triangle', 0.16, 0);
      tone(659, 0.16, 'triangle', 0.16, 0.14);
      tone(784, 0.34, 'triangle', 0.18, 0.28);
    },
  };
}
