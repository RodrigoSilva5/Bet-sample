import { SOUND_MUTED_STORAGE_KEY } from './config';
import { WinTier } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor(initialSoundEnabled?: boolean) {
    let persistedMuted: boolean | null = null;
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(SOUND_MUTED_STORAGE_KEY);
        if (raw === 'true') persistedMuted = true;
        else if (raw === 'false') persistedMuted = false;
      } catch {
        // Ignore storage errors
      }
    }

    if (persistedMuted !== null) {
      this.muted = persistedMuted;
    } else {
      this.muted = initialSoundEnabled === false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean, persist = true): void {
    this.muted = muted;
    if (persist && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(SOUND_MUTED_STORAGE_KEY, String(muted));
      } catch {
        // Ignore storage errors
      }
    }
  }

  public toggleMute(): boolean {
    const next = !this.muted;
    this.setMuted(next, true);
    if (!next) {
      this.playToggle(true);
    }
    return next;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delaySec = 0,
    endFreq?: number
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.025);
  }

  public playClick(): void {
    this.playTone(640, 0.055, 'triangle', 0.055, 0, 420);
  }

  public playToggle(active = true): void {
    if (active) {
      this.playTone(520, 0.07, 'sine', 0.06, 0, 780);
    } else {
      this.playTone(640, 0.07, 'sine', 0.05, 0, 390);
    }
  }

  public playSpinStart(): void {
    this.playTone(210, 0.14, 'triangle', 0.085, 0, 490);
    this.playTone(340, 0.12, 'sine', 0.055, 0.045, 680);
  }

  public playReelStop(colIndex: number): void {
    // Heavy mechanical bass thud + crisp metallic latch
    const thudStart = 128 + colIndex * 18;
    this.playTone(thudStart, 0.11, 'sine', 0.14, 0, 54);
    this.playTone(95, 0.09, 'triangle', 0.08, 0, 46);
    this.playTone(560 + colIndex * 55, 0.04, 'triangle', 0.045, 0.012, 320);
  }

  public playSuspensePulse(step = 0): void {
    const baseFreq = Math.min(1180, 420 + step * 52);
    this.playTone(baseFreq, 0.095, 'triangle', 0.065, 0, baseFreq * 1.12);
    this.playTone(baseFreq * 0.5, 0.08, 'sine', 0.045, 0);
  }

  public playFeatureTrigger(): void {
    // Temple gong chord + shimmering golden arpeggio
    this.playTone(130.81, 0.55, 'sawtooth', 0.08, 0, 82);
    this.playTone(261.63, 0.45, 'triangle', 0.09, 0.02);
    this.playTone(392.0, 0.35, 'sine', 0.08, 0.08);
    this.playTone(523.25, 0.28, 'triangle', 0.09, 0.15);
    this.playTone(659.25, 0.28, 'triangle', 0.09, 0.23);
    this.playTone(783.99, 0.32, 'triangle', 0.1, 0.31);
    this.playTone(1046.5, 0.48, 'sine', 0.11, 0.4);
  }

  public playStickyLock(lockCount = 1): void {
    const pitchFactor = Math.min(lockCount, 9) * 65;
    const freq = 660 + pitchFactor;
    this.playTone(freq, 0.12, 'sine', 0.085, 0, freq * 1.28);
    this.playTone(freq * 1.5, 0.08, 'triangle', 0.045, 0.025);
  }

  public playRollupTick(progress = 0): void {
    const freq = 760 + Math.min(1, Math.max(0, progress)) * 380;
    this.playTone(freq, 0.032, 'triangle', 0.04, 0, freq * 1.06);
  }

  public playTierUp(tierLevel: number): void {
    const base = 523.25 + tierLevel * 130;
    this.playTone(base, 0.18, 'triangle', 0.09, 0);
    this.playTone(base * 1.25, 0.2, 'triangle', 0.09, 0.06);
    this.playTone(base * 1.5, 0.28, 'sine', 0.1, 0.12);
  }

  public playLdwWin(): void {
    // Mecânica B (LDW / LOW_WIN): arpejo ascendente envolvente para hits abaixo da aposta
    const notes = [440.0, 554.37, 659.25, 880.0];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.14, 'triangle', 0.085, idx * 0.055, n * 1.03);
    });
  }

  public playMysteryReveal(): void {
    // Efeito sonoro cintilante ao abrir a Carta Misteriosa
    this.playTone(392.0, 0.18, 'sine', 0.08, 0, 587.33);
    this.playTone(587.33, 0.2, 'triangle', 0.09, 0.09, 880.0);
    this.playTone(1046.5, 0.34, 'sine', 0.1, 0.18);
  }

  public playWinFanfare(tier: WinTier): void {
    if (tier === 'LDW') {
      this.playLdwWin();
      return;
    }

    const bigNotes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
    const normalNotes = [523.25, 659.25, 783.99, 1046.5];
    const notes =
      tier === 'BIG_WIN' || tier === 'MEGA_WIN' || tier === 'FULL_SCREEN'
        ? bigNotes
        : normalNotes;

    notes.forEach((n, idx) => {
      this.playTone(
        n,
        tier === 'FULL_SCREEN' ? 0.34 : 0.22,
        'triangle',
        tier === 'NORMAL' ? 0.08 : 0.105,
        idx * 0.072
      );
    });
  }

  public destroy(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
