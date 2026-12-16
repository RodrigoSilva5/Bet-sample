class XmasAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.08,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(gainVal, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch {
      // Ignore audio failures
    }
  }

  public playSpinStart(): void {
    // Crisp sleigh-bell chime sweep
    this.tone(783.99, 0.09, 'sine', 0.06, 0);
    this.tone(987.77, 0.09, 'sine', 0.06, 0.05);
    this.tone(1174.66, 0.14, 'triangle', 0.07, 0.1);
  }

  public playReelStop(reelIdx: number): void {
    this.tone(180 + reelIdx * 32, 0.07, 'sine', 0.05, 0);
  }

  public playCascadeWin(stepIndex: number): void {
    const baseFreq = 523.25 * Math.pow(1.08, Math.min(6, stepIndex));
    this.tone(baseFreq, 0.14, 'triangle', 0.09, 0);
    this.tone(baseFreq * 1.25, 0.16, 'sine', 0.09, 0.07);
    this.tone(baseFreq * 1.5, 0.22, 'sine', 0.08, 0.14);
  }

  public playScatterTrigger(isSuper: boolean): void {
    const notes = isSuper
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, 0.24, 'triangle', 0.1, idx * 0.09);
    });
  }

  public playBigWin(): void {
    [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((n, idx) => {
      this.tone(n, 0.28, 'sine', 0.1, idx * 0.07);
    });
  }
}

export const xmasAudio = new XmasAudioEngine();
