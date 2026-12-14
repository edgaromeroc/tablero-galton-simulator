// ═══════════════════════════════════════════════════════════════════════════
// SUBTLE CRYSTALLINE ACOUSTIC SYNTHESIZER (WEB AUDIO API)
// Produces delicate glass-on-titanium micro-clicks pitched across the board
// ═══════════════════════════════════════════════════════════════════════════

class GaltonAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.lastHitTime = 0;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.enabled && !this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.enabled && this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  playPinClick(normX = 0) {
    if (!this.enabled || !this.ctx || this.ctx.state !== "running") return;

    const now = this.ctx.currentTime;
    // Rate-limit polyphony so fast simulations sound crystalline, never harsh
    if (now - this.lastHitTime < 0.028) return;
    this.lastHitTime = now;

    // Gentle pentatonic harmonic shimmer centered around 1.4 kHz – 2.8 kHz
    const baseFreq = 1650 + Math.max(-1, Math.min(1, normX)) * 520 + (Math.random() - 0.5) * 90;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.018);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.018, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + 0.036);
  }
}

export const galtonAudio = new GaltonAudioEngine();
