import {
  BGM_THEME_URL,
  BGM_VOLUME_STORAGE_KEY,
  SFX_VOLUME_STORAGE_KEY,
  SOUND_MUTED_STORAGE_KEY,
} from './config';
import { WinTier } from './types';

export type SfxChannel = 'ui' | 'spin' | 'anticipation' | 'feature' | 'win';

const BGM_LOOP_START_SEC = 0.575;
const DEFAULT_BGM_VOLUME = 0.42;
const DEFAULT_SFX_VOLUME = 0.85;

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

function readStoredVolume(key: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return clamp01(parsed);
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private sfxMasterBus: GainNode | null = null;
  private sfxBuses: Record<SfxChannel, GainNode> | null = null;

  private muted: boolean;
  private bgmVolume: number;
  private sfxVolume: number;
  private unlocked = false;
  private destroyed = false;

  // BGM playback state (Web Audio gapless AudioBuffer primary + HTMLAudioElement fallback)
  private bgmBuffer: AudioBuffer | null = null;
  private bgmLoadPromise: Promise<AudioBuffer | null> | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmIsPlaying = false;
  private bgmFallbackEl: HTMLAudioElement | null = null;
  private bgmDuckFactor = 1;
  private bgmDuckTimerId: number | null = null;

  // Spin loop tick state
  private spinLoopTimerId: number | null = null;
  private spinLoopTickCount = 0;
  private spinLoopTurbo = false;

  // Gesture & visibility listeners
  private gestureBound = false;
  private visibilityBound = false;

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

    this.bgmVolume = readStoredVolume(BGM_VOLUME_STORAGE_KEY, DEFAULT_BGM_VOLUME);
    this.sfxVolume = readStoredVolume(SFX_VOLUME_STORAGE_KEY, DEFAULT_SFX_VOLUME);

    this.bindWindowListeners();
  }

  private bindWindowListeners(): void {
    if (typeof window === 'undefined' || this.destroyed) return;
    if (!this.gestureBound) {
      this.gestureBound = true;
      window.addEventListener('pointerdown', this.handleFirstUserGesture, { capture: true, passive: true });
      window.addEventListener('touchstart', this.handleFirstUserGesture, { capture: true, passive: true });
      window.addEventListener('click', this.handleFirstUserGesture, { capture: true, passive: true });
      window.addEventListener('keydown', this.handleFirstUserGesture, { capture: true, passive: true });
    }
    if (!this.visibilityBound && typeof document !== 'undefined') {
      this.visibilityBound = true;
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private unbindGestureListeners(): void {
    if (typeof window === 'undefined' || !this.gestureBound) return;
    this.gestureBound = false;
    window.removeEventListener('pointerdown', this.handleFirstUserGesture, true);
    window.removeEventListener('touchstart', this.handleFirstUserGesture, true);
    window.removeEventListener('click', this.handleFirstUserGesture, true);
    window.removeEventListener('keydown', this.handleFirstUserGesture, true);
  }

  private handleFirstUserGesture = (): void => {
    this.unlockFromGesture();
  };

  private handleVisibilityChange = (): void => {
    if (this.destroyed || typeof document === 'undefined') return;
    if (document.hidden) {
      this.stopSpinLoop();
      this.pauseBgmInternal();
    } else if (this.unlocked && !this.muted && this.bgmVolume > 0) {
      this.resumeContextAndBgm();
    }
  };

  public startBgmOnLaunch(): void {
    if (this.destroyed || this.muted || this.bgmVolume <= 0.001 || typeof window === 'undefined') {
      return;
    }

    const ctx = this.ensureGraph(true);
    if (ctx) {
      // Preload & decode theme track immediately so playback begins with zero delay
      void this.loadBgmBuffer(ctx);
      if (ctx.state === 'running') {
        this.unlocked = true;
        this.unbindGestureListeners();
        void this.ensureBgmPlaying();
        return;
      }

      ctx.resume()
        .then(() => {
          if (this.destroyed || this.muted || this.bgmVolume <= 0.001) return;
          if (ctx.state === 'running') {
            this.unlocked = true;
            this.unbindGestureListeners();
            void this.ensureBgmPlaying();
          } else {
            this.startBgmFallbackAudio();
          }
        })
        .catch(() => {
          if (!this.destroyed && !this.muted && this.bgmVolume > 0.001) {
            this.startBgmFallbackAudio();
          }
        });
      return;
    }

    this.startBgmFallbackAudio();
  }

  public unlockFromGesture(): void {
    if (this.destroyed || typeof window === 'undefined') return;
    this.unlocked = true;
    this.unbindGestureListeners();

    const ctx = this.ensureGraph(true);
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (!this.destroyed && !this.muted && this.bgmVolume > 0) {
          void this.ensureBgmPlaying();
        }
      }).catch(() => {});
    } else if (!this.muted && this.bgmVolume > 0) {
      void this.ensureBgmPlaying();
    }
  }

  private resumeContextAndBgm(): void {
    const ctx = this.ensureGraph(false);
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (!this.destroyed && !this.muted && this.bgmVolume > 0) {
          void this.ensureBgmPlaying();
        }
      }).catch(() => {});
    } else if (!this.muted && this.bgmVolume > 0) {
      void this.ensureBgmPlaying();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getBgmVolume(): number {
    return this.bgmVolume;
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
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

    if (muted) {
      this.stopSpinLoop();
      this.pauseBgmInternal();
    } else if (this.unlocked && this.bgmVolume > 0) {
      this.resumeContextAndBgm();
    }
    this.applyBusGains();
  }

  public toggleMute(): boolean {
    const next = !this.muted;
    this.unlocked = true;
    this.unbindGestureListeners();
    this.setMuted(next, true);
    if (!next) {
      this.playToggle(true);
    }
    return next;
  }

  public setBgmVolume(volume: number, persist = true): void {
    this.bgmVolume = clamp01(volume);
    if (persist && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(BGM_VOLUME_STORAGE_KEY, this.bgmVolume.toFixed(2));
      } catch {
        // Ignore storage errors
      }
    }
    if (this.bgmVolume <= 0.001) {
      this.pauseBgmInternal();
    } else if (this.unlocked && !this.muted && !this.bgmIsPlaying) {
      void this.ensureBgmPlaying();
    }
    this.applyBusGains();
  }

  public setSfxVolume(volume: number, persist = true): void {
    this.sfxVolume = clamp01(volume);
    if (persist && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(SFX_VOLUME_STORAGE_KEY, this.sfxVolume.toFixed(2));
      } catch {
        // Ignore storage errors
      }
    }
    this.applyBusGains();
  }

  private ensureGraph(createIfMissing: boolean): AudioContext | null {
    if (this.destroyed || typeof window === 'undefined') return null;

    if (!this.ctx && createIfMissing) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }

    if (!this.ctx) return null;

    if (!this.masterGain) {
      const ctx = this.ctx;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, ctx.currentTime);
      compressor.knee.setValueAtTime(12, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.16, ctx.currentTime);

      const masterGain = ctx.createGain();
      const bgmBus = ctx.createGain();
      const sfxMasterBus = ctx.createGain();

      const sfxBuses: Record<SfxChannel, GainNode> = {
        ui: ctx.createGain(),
        spin: ctx.createGain(),
        anticipation: ctx.createGain(),
        feature: ctx.createGain(),
        win: ctx.createGain(),
      };

      // Balanced channel trim so festive BGM and every SFX channel sit clearly without clipping
      sfxBuses.ui.gain.setValueAtTime(0.9, ctx.currentTime);
      sfxBuses.spin.gain.setValueAtTime(0.95, ctx.currentTime);
      sfxBuses.anticipation.gain.setValueAtTime(1.0, ctx.currentTime);
      sfxBuses.feature.gain.setValueAtTime(1.05, ctx.currentTime);
      sfxBuses.win.gain.setValueAtTime(1.05, ctx.currentTime);

      for (const bus of Object.values(sfxBuses)) {
        bus.connect(sfxMasterBus);
      }

      bgmBus.connect(masterGain);
      sfxMasterBus.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      this.compressor = compressor;
      this.masterGain = masterGain;
      this.bgmBus = bgmBus;
      this.sfxMasterBus = sfxMasterBus;
      this.sfxBuses = sfxBuses;

      this.applyBusGains();
    }

    return this.ctx;
  }

  private applyBusGains(): void {
    const effectiveMaster = this.muted ? 0 : 1;
    const effectiveBgm = this.muted ? 0 : this.bgmVolume * this.bgmDuckFactor;
    const effectiveSfx = this.muted ? 0 : this.sfxVolume;

    if (this.ctx && this.masterGain && this.bgmBus && this.sfxMasterBus) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(effectiveMaster, now, 0.02);
      this.bgmBus.gain.setTargetAtTime(effectiveBgm, now, 0.06);
      this.sfxMasterBus.gain.setTargetAtTime(effectiveSfx, now, 0.02);
    }

    if (this.bgmFallbackEl) {
      this.bgmFallbackEl.volume = clamp01(effectiveBgm);
      this.bgmFallbackEl.muted = this.muted;
    }
  }

  private duckBgm(factor: number, holdMs: number): void {
    if (this.muted || this.bgmVolume <= 0) return;
    this.bgmDuckFactor = clamp01(factor);
    this.applyBusGains();

    if (this.bgmDuckTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.bgmDuckTimerId);
    }
    if (typeof window !== 'undefined') {
      this.bgmDuckTimerId = window.setTimeout(() => {
        this.bgmDuckTimerId = null;
        if (this.destroyed) return;
        this.bgmDuckFactor = 1;
        this.applyBusGains();
      }, holdMs);
    }
  }

  private async loadBgmBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.bgmBuffer) return this.bgmBuffer;
    if (this.bgmLoadPromise) return this.bgmLoadPromise;

    this.bgmLoadPromise = fetch(BGM_THEME_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`BGM HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
      .then((decoded) => {
        if (this.destroyed) return null;
        this.bgmBuffer = decoded;
        return decoded;
      })
      .catch(() => null);

    return this.bgmLoadPromise;
  }

  private stopBgmFallbackEl(): void {
    if (this.bgmFallbackEl) {
      try {
        this.bgmFallbackEl.pause();
      } catch {
        // Ignore
      }
    }
  }

  private async ensureBgmPlaying(): Promise<void> {
    if (this.destroyed || this.muted || this.bgmVolume <= 0.001 || !this.unlocked) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.bgmSource) return;

    const ctx = this.ensureGraph(true);
    if (!ctx || !this.bgmBus) return;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }

    if (this.destroyed || this.muted || this.bgmVolume <= 0.001 || this.bgmSource) return;

    const buffer = await this.loadBgmBuffer(ctx);
    if (this.destroyed || this.muted || this.bgmVolume <= 0.001 || this.bgmSource) return;

    if (buffer) {
      try {
        // Carry over playback offset if HTMLAudio fallback had already started, then stop fallback cleanly
        const fallbackTime =
          this.bgmFallbackEl && !this.bgmFallbackEl.paused
            ? this.bgmFallbackEl.currentTime
            : 0;
        this.stopBgmFallbackEl();

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const loopStart = Math.min(BGM_LOOP_START_SEC, Math.max(0, buffer.duration - 2));
        const loopEnd = Math.max(loopStart + 1, buffer.duration - 0.02);
        src.loopStart = loopStart;
        src.loopEnd = loopEnd;
        src.connect(this.bgmBus);

        const startOffset =
          fallbackTime > 0 && fallbackTime < loopEnd
            ? fallbackTime
            : 0;

        // Smooth fade-in from zero starting from the beginning of the track
        this.bgmBus.gain.cancelScheduledValues(ctx.currentTime);
        this.bgmBus.gain.setValueAtTime(
          startOffset > 0 ? Math.max(0.0001, this.bgmVolume * this.bgmDuckFactor) : 0.0001,
          ctx.currentTime
        );
        this.bgmBus.gain.linearRampToValueAtTime(
          this.bgmVolume * this.bgmDuckFactor,
          ctx.currentTime + (startOffset > 0 ? 0.08 : 0.45)
        );

        src.start(0, startOffset);
        src.onended = () => {
          if (this.bgmSource === src) {
            this.bgmSource = null;
            this.bgmIsPlaying = false;
          }
        };
        this.bgmSource = src;
        this.bgmIsPlaying = true;
        return;
      } catch {
        // Fall through to HTMLAudioElement fallback
      }
    }

    if (!this.bgmIsPlaying) {
      this.startBgmFallbackAudio();
    }
  }

  private startBgmFallbackAudio(): void {
    if (
      this.destroyed ||
      this.muted ||
      this.bgmVolume <= 0.001 ||
      this.bgmSource ||
      this.bgmIsPlaying ||
      typeof Audio === 'undefined'
    ) {
      return;
    }
    try {
      if (!this.bgmFallbackEl) {
        const audio = new Audio(BGM_THEME_URL);
        audio.loop = true;
        audio.preload = 'auto';
        this.bgmFallbackEl = audio;
      }
      const el = this.bgmFallbackEl;
      el.volume = clamp01(this.bgmVolume * this.bgmDuckFactor);
      el.muted = this.muted;
      el.play()
        .then(() => {
          if (this.destroyed || this.muted || this.bgmSource) {
            this.stopBgmFallbackEl();
            return;
          }
          this.unlocked = true;
          this.unbindGestureListeners();
          this.bgmIsPlaying = true;
        })
        .catch(() => {
          if (!this.bgmSource) {
            this.bgmIsPlaying = false;
          }
        });
    } catch {
      // Ignore fallback audio errors
    }
  }

  private pauseBgmInternal(): void {
    this.bgmIsPlaying = false;
    if (this.bgmSource) {
      try {
        this.bgmSource.onended = null;
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch {
        // Ignore
      }
      this.bgmSource = null;
    }
    if (this.bgmFallbackEl) {
      try {
        this.bgmFallbackEl.pause();
      } catch {
        // Ignore
      }
    }
  }

  private getSfxBus(channel: SfxChannel): { ctx: AudioContext; dest: AudioNode } | null {
    if (this.muted || this.sfxVolume <= 0.001 || this.destroyed || typeof window === 'undefined') {
      return null;
    }
    const ctx = this.ensureGraph(true);
    if (!ctx || !this.sfxBuses) return null;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    return { ctx, dest: this.sfxBuses[channel] };
  }

  private playTone(
    channel: SfxChannel,
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delaySec = 0,
    endFreq?: number,
    attackSec = 0.008
  ): void {
    const bus = this.getSfxBus(channel);
    if (!bus) return;

    const { ctx, dest } = bus;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(32, freq), now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(32, endFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(attackSec, durationSec * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(dest);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  // ---------------------------------------------------------------------------
  // 1. UI Channel (Button clicks & toggles)
  // ---------------------------------------------------------------------------
  public playClick(): void {
    this.unlockFromGesture();
    this.playTone('ui', 740, 0.048, 'triangle', 0.07, 0, 440, 0.004);
    this.playTone('ui', 1180, 0.026, 'sine', 0.032, 0.004, 720, 0.003);
  }

  public playToggle(active = true): void {
    this.unlockFromGesture();
    if (active) {
      this.playTone('ui', 523.25, 0.075, 'sine', 0.07, 0, 783.99);
      this.playTone('ui', 783.99, 0.09, 'triangle', 0.045, 0.035, 1046.5);
    } else {
      this.playTone('ui', 659.25, 0.075, 'sine', 0.06, 0, 392.0);
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Spin Start + Continuous Spin Loop / Tick + Individual Reel Stops
  // ---------------------------------------------------------------------------
  public playSpinStart(): void {
    this.unlockFromGesture();
    // Crisp mechanical release + upward silk sweep + warm taiko punch
    this.playTone('spin', 155, 0.14, 'triangle', 0.11, 0, 62, 0.005);
    this.playTone('spin', 260, 0.15, 'sine', 0.075, 0.01, 580, 0.008);
    this.playTone('spin', 680, 0.055, 'triangle', 0.05, 0.025, 1020, 0.004);
  }

  public startSpinLoop(turbo = false): void {
    if (this.destroyed || this.muted || this.sfxVolume <= 0.001 || typeof window === 'undefined') {
      return;
    }
    this.stopSpinLoop();
    this.spinLoopTurbo = turbo;
    this.spinLoopTickCount = 0;

    const intervalMs = turbo ? 46 : 74;
    this.playSpinTickStep();
    this.spinLoopTimerId = window.setInterval(() => {
      if (this.destroyed || this.muted) {
        this.stopSpinLoop();
        return;
      }
      this.playSpinTickStep();
    }, intervalMs);
  }

  private playSpinTickStep(): void {
    const step = this.spinLoopTickCount++;
    // Clean, quiet mechanical rotor ticks cycling pitch slightly per reel beat
    const triad = [520, 585, 640];
    const baseFreq = triad[step % 3];
    const dur = this.spinLoopTurbo ? 0.022 : 0.03;
    this.playTone('spin', baseFreq, dur, 'triangle', 0.032, 0, baseFreq * 0.72, 0.003);
    if (step % 3 === 0) {
      this.playTone('spin', 210, 0.028, 'sine', 0.022, 0, 140, 0.003);
    }
  }

  public stopSpinLoop(): void {
    if (this.spinLoopTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.spinLoopTimerId);
      this.spinLoopTimerId = null;
    }
  }

  public playReelStop(colIndex: number): void {
    // Heavy temple-drum thud + crisp metallic latch pitched cleanly across columns 0, 1, 2
    const thudStart = 132 + colIndex * 22;
    this.playTone('spin', thudStart, 0.115, 'sine', 0.16, 0, 52, 0.004);
    this.playTone('spin', 98 + colIndex * 10, 0.09, 'triangle', 0.09, 0, 46, 0.004);
    this.playTone('spin', 580 + colIndex * 85, 0.045, 'triangle', 0.055, 0.01, 340, 0.003);
  }

  // ---------------------------------------------------------------------------
  // 3. Anticipation / "Quase Lá!" Channel
  // ---------------------------------------------------------------------------
  public playSuspensePulse(step = 0): void {
    const baseFreq = Math.min(1240, 440 + step * 58);
    // Heartbeat thump + rising eastern bell tension pulse
    this.playTone('anticipation', 120, 0.09, 'sine', 0.11, 0, 62, 0.005);
    this.playTone('anticipation', baseFreq, 0.105, 'triangle', 0.075, 0.015, baseFreq * 1.14);
    this.playTone('anticipation', baseFreq * 1.5, 0.075, 'sine', 0.038, 0.02);
  }

  // ---------------------------------------------------------------------------
  // 4. Card / Multiplier Reveal & Respin Activation Channel
  // ---------------------------------------------------------------------------
  public playFeatureTrigger(): void {
    this.duckBgm(0.32, 1800);
    // Resonant temple gong + ascending golden pentatonic arpeggio
    this.playTone('feature', 130.81, 0.65, 'sawtooth', 0.065, 0, 82, 0.012);
    this.playTone('feature', 196.0, 0.55, 'triangle', 0.095, 0.01, 130.81, 0.01);
    const pentatonic = [392.0, 523.25, 587.33, 783.99, 1046.5, 1318.51];
    pentatonic.forEach((freq, idx) => {
      this.playTone('feature', freq, 0.32, 'triangle', 0.095, 0.07 + idx * 0.068);
    });
  }

  public playRespinStart(): void {
    // Focused energetic re-launch chord for each automatic Tigre da Sorte respin
    this.playTone('feature', 293.66, 0.14, 'triangle', 0.09, 0, 587.33);
    this.playTone('feature', 587.33, 0.16, 'sine', 0.075, 0.03, 880.0);
  }

  public playStickyLock(lockCount = 1): void {
    const scale = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];
    const freq = scale[Math.min(Math.max(0, lockCount - 1), scale.length - 1)];
    this.playTone('feature', freq, 0.14, 'sine', 0.095, 0, freq * 1.18);
    this.playTone('feature', freq * 1.5, 0.1, 'triangle', 0.05, 0.02);
  }

  public playWildOrbImpact(orbIndex = 0): void {
    const pentatonic = [783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];
    const freq = pentatonic[orbIndex % pentatonic.length];
    this.playTone('feature', freq, 0.13, 'sine', 0.075, 0, freq * 1.15);
    this.playTone('feature', freq * 2, 0.09, 'triangle', 0.038, 0.015);
  }

  public playMysteryReveal(isMultiplier10x = false): void {
    this.duckBgm(isMultiplier10x ? 0.28 : 0.45, isMultiplier10x ? 1800 : 1100);
    // Magical shimmering flip + golden reveal chord
    this.playTone('feature', 392.0, 0.18, 'sine', 0.09, 0, 587.33);
    this.playTone('feature', 587.33, 0.22, 'triangle', 0.095, 0.08, 880.0);
    this.playTone('feature', 1046.5, 0.36, 'sine', 0.11, 0.16);
    if (isMultiplier10x) {
      this.playTone('feature', 1318.51, 0.38, 'triangle', 0.1, 0.22);
      this.playTone('feature', 1567.98, 0.44, 'sine', 0.11, 0.28);
      this.playTone('feature', 2093.0, 0.52, 'sine', 0.1, 0.35);
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Win Count-Up & BIG WIN Celebration Channel
  // ---------------------------------------------------------------------------
  public playRollupTick(progress = 0): void {
    const clamped = clamp01(progress);
    const freq = 820 + clamped * 440;
    this.playTone('win', freq, 0.032, 'triangle', 0.048, 0, freq * 1.07, 0.003);
    this.playTone('win', freq * 1.5, 0.022, 'sine', 0.022, 0.004, freq * 1.6, 0.003);
  }

  public playTierUp(tierLevel: number): void {
    const base = 523.25 + tierLevel * 130;
    this.playTone('win', base, 0.2, 'triangle', 0.1, 0);
    this.playTone('win', base * 1.25, 0.22, 'triangle', 0.1, 0.055);
    this.playTone('win', base * 1.5, 0.32, 'sine', 0.11, 0.11);
  }

  public playLdwWin(): void {
    // Cheerful crisp pentatonic chime for small/normal hits
    const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone('win', n, 0.15, 'triangle', 0.085, idx * 0.05, n * 1.02);
    });
  }

  public playWinFanfare(tier: WinTier): void {
    if (tier === 'NONE') return;

    if (tier === 'LDW') {
      this.playLdwWin();
      return;
    }

    if (tier === 'NORMAL') {
      const normalNotes = [523.25, 659.25, 783.99, 1046.5];
      normalNotes.forEach((n, idx) => {
        this.playTone('win', n, 0.22, 'triangle', 0.09, idx * 0.065);
      });
      return;
    }

    // BIG WIN / MEGA WIN / FULL SCREEN 10X celebration fanfare
    const holdMs = tier === 'FULL_SCREEN' ? 2800 : tier === 'MEGA_WIN' ? 2400 : 1900;
    this.duckBgm(0.24, holdMs);

    // Warm celebratory drum & gong foundation
    this.playTone('win', 130.81, 0.55, 'triangle', 0.13, 0, 78, 0.006);
    this.playTone('win', 261.63, 0.48, 'sine', 0.1, 0.02);

    // Festive oriental pentatonic brass/bell fanfare
    const melody =
      tier === 'FULL_SCREEN'
        ? [523.25, 659.25, 783.99, 1046.5, 1174.66, 1318.51, 1567.98, 2093.0]
        : [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];

    melody.forEach((n, idx) => {
      const delay = 0.04 + idx * 0.078;
      this.playTone('win', n, 0.34, 'triangle', 0.115, delay);
      if (idx >= 3) {
        this.playTone('win', n * 0.5, 0.28, 'sine', 0.055, delay);
      }
    });
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.stopSpinLoop();
    this.pauseBgmInternal();
    this.unbindGestureListeners();

    if (this.visibilityBound && typeof document !== 'undefined') {
      this.visibilityBound = false;
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }

    if (this.bgmDuckTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.bgmDuckTimerId);
      this.bgmDuckTimerId = null;
    }

    this.bgmBuffer = null;
    this.bgmLoadPromise = null;
    this.bgmFallbackEl = null;
    this.sfxBuses = null;
    this.sfxMasterBus = null;
    this.bgmBus = null;
    this.masterGain = null;
    this.compressor = null;

    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
