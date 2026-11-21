class SoundEffects {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playDiceRoll() {
    const freqs = [240, 320, 280, 360, 410];
    freqs.forEach((f, idx) => {
      this.playTone(f, 0.05, 'triangle', 0.06, idx * 0.055);
    });
  }

  playStepHop(stepIdx = 0) {
    this.playTone(380 + stepIdx * 24, 0.07, 'sine', 0.06);
  }

  playCorrect() {
    this.playTone(523.25, 0.14, 'sine', 0.09, 0);
    this.playTone(659.25, 0.18, 'sine', 0.09, 0.09);
    this.playTone(783.99, 0.25, 'sine', 0.09, 0.18);
  }

  playWrong() {
    this.playTone(260, 0.16, 'triangle', 0.08, 0);
    this.playTone(196, 0.24, 'triangle', 0.08, 0.12);
  }

  playLadderClimb() {
    const notes = [440, 523.25, 659.25, 783.99, 880];
    notes.forEach((n, i) => {
      this.playTone(n, 0.14, 'sine', 0.08, i * 0.07);
    });
  }

  playSnakeSlide() {
    const notes = [520, 440, 360, 290, 220];
    notes.forEach((n, i) => {
      this.playTone(n, 0.14, 'sawtooth', 0.045, i * 0.075);
    });
  }

  playBombHit() {
    this.playTone(180, 0.18, 'sawtooth', 0.08, 0);
    this.playTone(125, 0.25, 'sawtooth', 0.08, 0.11);
    this.playTone(85, 0.32, 'triangle', 0.1, 0.22);
  }

  playVictory() {
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((n, i) => {
      this.playTone(n, 0.3, 'triangle', 0.1, i * 0.12);
    });
  }
}

export const soundFX = new SoundEffects();
