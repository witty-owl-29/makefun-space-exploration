// Ship sounds, all synthesized with WebAudio — no audio files, no network.
// A soft engine bed follows thrust; the scanner pings; a discovery lands
// as a small brass chime. Everything starts on the first user gesture.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineGain = null;
  let muted = false;

  function ensureContext() {
    if (ctx) return true;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    const engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 54;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();
    return true;
  }

  function tone(freq, seconds, type, volume, slideTo) {
    if (!ensureContext() || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  }

  return {
    unlock() {
      if (ensureContext() && ctx.state === 'suspended') ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    setEngine(thrusting) {
      if (!ctx || !engineGain) return;
      const target = thrusting && !muted ? 0.12 : 0.015;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
    },
    scanPing() { tone(880, 0.35, 'sine', 0.16, 1420); },
    discovery() {
      tone(523, 0.5, 'triangle', 0.2);
      setTimeout(() => tone(784, 0.6, 'triangle', 0.2), 90);
      setTimeout(() => tone(1046, 0.8, 'triangle', 0.16), 190);
    },
    dock() { tone(196, 0.4, 'sine', 0.22, 147); },
    harvest() { tone(660, 0.25, 'square', 0.07, 990); },
    land() { tone(110, 0.5, 'sine', 0.3, 55); },
    liftoff() { tone(220, 0.7, 'sawtooth', 0.08, 440); },
    alarm() { tone(740, 0.18, 'square', 0.1, 740); },
    shoot() { tone(920, 0.14, 'sawtooth', 0.1, 320); },
    enemyShoot() { tone(340, 0.16, 'sawtooth', 0.07, 180); },
    hit() { tone(180, 0.12, 'square', 0.14, 90); },
    crash() { tone(90, 0.4, 'sawtooth', 0.26, 40); },
    explosion() {
      tone(140, 0.5, 'sawtooth', 0.22, 36);
      setTimeout(() => tone(70, 0.6, 'sine', 0.24, 30), 60);
    },
    trade() {
      tone(880, 0.12, 'triangle', 0.14);
      setTimeout(() => tone(1174, 0.18, 'triangle', 0.12), 70);
    },
    upgrade() {
      [440, 554, 659, 880].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.16), i * 80));
    },
    contract() {
      tone(587, 0.25, 'triangle', 0.16);
      setTimeout(() => tone(880, 0.35, 'triangle', 0.16), 110);
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.7, 'triangle', 0.2), i * 130));
    },
    lose() { tone(330, 1.1, 'sawtooth', 0.12, 82); },
  };
}
