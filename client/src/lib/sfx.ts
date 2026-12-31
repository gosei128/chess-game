import blunderHuhUrl from '../assets/audio/blunder-huh.wav';
import brilliantMoveUrl from '../assets/audio/brilliant-move.wav';
import checkmateUrl from '../assets/audio/checkmate.wav';
import laughUrl from '../assets/audio/laugh-knight.wav';
import { ARCADE_EMOTES } from './arcadeState';
import { kingVoices, type KingVoice } from './kingReactions';
import { loadKingSheet, setKingSpeech } from './kingSpeech';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private voices = new Map<string, Promise<AudioBuffer | null>>();
  private activeLaugh: AudioBufferSourceNode | null = null;
  private activeMoveCallout: AudioBufferSourceNode | null = null;
  private moveCalloutSequence = 0;
  private emoteSequence = 0;
  private kingSequence = 0;
  private kingSource: AudioBufferSourceNode | null = null;
  private volume = 0.75;

  setVolume(level: number): void {
    this.volume = Math.max(0, Math.min(1, level));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    }
  }

  private getOutput(): { ctx: AudioContext; out: AudioNode } | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      // Decode each short voice clip once, starting on the first game sound.
      void this.loadVoice(this.ctx, checkmateUrl);
      void this.loadVoice(this.ctx, laughUrl);
      void this.loadVoice(this.ctx, brilliantMoveUrl);
      void this.loadVoice(this.ctx, blunderHuhUrl);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return { ctx: this.ctx, out: this.masterGain ?? this.ctx.destination };
  }

  private getContext(): AudioContext | null {
    return this.getOutput()?.ctx ?? null;
  }

  private dest(): AudioNode {
    return this.masterGain ?? this.ctx!.destination;
  }

  private loadVoice(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
    const cached = this.voices.get(url);
    if (cached) return cached;
    const pending = fetch(url)
      .then(response => {
        if (!response.ok) throw new Error('Voice clip unavailable');
        return response.arrayBuffer();
      })
      .then(data => ctx.decodeAudioData(data))
      .catch(() => {
        this.voices.delete(url);
        return null;
      });
    this.voices.set(url, pending);
    return pending;
  }

  private stopLaugh(): void {
    this.emoteSequence++;
    this.activeLaugh?.stop();
    this.activeLaugh = null;
  }

  private playMoveCalloutClip(enabled: boolean, url: string, gainLevel: number): void {
    if (!enabled || !this.volume || (typeof document !== 'undefined' && document.hidden)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.moveCalloutSequence++;
    const seq = this.moveCalloutSequence;
    try {
      this.activeMoveCallout?.stop();
    } catch {
      // Ignore already stopped source
    }
    this.activeMoveCallout = null;
    void this.loadVoice(ctx, url).then((buffer) => {
      if (!buffer || seq !== this.moveCalloutSequence) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = gainLevel;
      source.connect(gain);
      gain.connect(this.dest());
      this.activeMoveCallout = source;
      source.onended = () => {
        if (this.activeMoveCallout === source) this.activeMoveCallout = null;
      };
      source.start(ctx.currentTime + 0.01);
    });
  }

  playBrilliant(enabled: boolean): void {
    this.playMoveCalloutClip(enabled, brilliantMoveUrl, 0.95);
  }

  playBlunder(enabled: boolean): void {
    this.playMoveCalloutClip(enabled, blunderHuhUrl, 0.95);
  }

  preloadKing(): void {
    const ctx = this.getContext();
    if (ctx) for (const name of kingVoices) void this.loadVoice(ctx, `/king/voice/${name}.mp3`);
  }

  stopKing(): void {
    setKingSpeech(null);
    this.kingSequence++;
    this.kingSource?.stop();
    this.kingSource = null;
  }

  playKing(name: KingVoice, delay = 0): void {
    const ctx = this.getContext();
    if (!ctx || !this.volume || document.hidden) return;
    this.stopKing();
    this.stopLaugh();
    const sequence = this.kingSequence;
    const when = ctx.currentTime + delay;
    void Promise.all([this.loadVoice(ctx, `/king/voice/${name}.mp3`), loadKingSheet(name)]).then(([buffer, sheet]) => {
      if (!buffer || sequence !== this.kingSequence || document.hidden ||
          ctx.state !== 'running' || ctx.currentTime > when + 1.2) return;
      const voice = ctx.createBufferSource();
      voice.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = name === 'streak' || name === 'crown' || name === 'queen' ? 0.72 : 0.95;
      voice.connect(gain);
      gain.connect(this.dest());
      this.kingSource = voice;
      voice.onended = () => {
        if (this.kingSource === voice) this.kingSource = null;
      };
      const start = Math.max(when, ctx.currentTime + 0.025);
      if (sheet) setKingSpeech({ name, sheet, elapsed: () => ctx.currentTime - start });
      voice.start(start);
    });
  }

  private announceCheckmate(ctx: AudioContext, when: number, kingSpeaking: boolean): void {
    if (kingSpeaking) return;
    this.stopKing();
    this.stopLaugh();
    void this.loadVoice(ctx, checkmateUrl).then(buffer => {
      if (!buffer || ctx.currentTime > when + 0.4) return;
      const voice = ctx.createBufferSource();
      voice.buffer = buffer;
      voice.connect(this.dest());
      voice.start(when);
    });
  }

  playMove(enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.065);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    gain.connect(this.dest());
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playCapture(enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Punchy arcade thump + bright chime
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = 'sawtooth';
    punch.frequency.setValueAtTime(195, now);
    punch.frequency.exponentialRampToValueAtTime(52, now + 0.13);
    punchGain.gain.setValueAtTime(0.18, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    punch.connect(punchGain);
    punchGain.connect(this.dest());
    punch.start(now);
    punch.stop(now + 0.15);

    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(660, now + 0.02);
    chime.frequency.exponentialRampToValueAtTime(990, now + 0.14);
    chimeGain.gain.setValueAtTime(0.1, now + 0.02);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    chime.connect(chimeGain);
    chimeGain.connect(this.dest());
    chime.start(now + 0.02);
    chime.stop(now + 0.17);
  }

  playCheck(enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [520, 680].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.08, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.12);
    });
  }

  playEmote(enabled: boolean, index: number): void {
    this.stopLaugh();
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const laughing = ARCADE_EMOTES[index]?.id === 'laugh-knight';
    if (laughing) {
      const sequence = this.emoteSequence;
      void this.loadVoice(ctx, laughUrl).then(buffer => {
        // A newer preview or a checkmate can supersede a pending laugh.
        if (!buffer || sequence !== this.emoteSequence || ctx.currentTime > now + 0.4) return;
        const voice = ctx.createBufferSource();
        voice.buffer = buffer;
        voice.connect(this.dest());
        this.activeLaugh = voice;
        voice.start();
      });
    }
    const baseFreqs = [420, 560, 210, 380, 620, 480];
    const base = baseFreqs[index % baseFreqs.length] ?? 440;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = index === 2 ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 1.15, now + 0.18);

    gain.gain.setValueAtTime(laughing ? 0.04 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.dest());
    osc.start(now);
    osc.stop(now + 0.21);
  }

  playVictory(enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  playCheckmate(enabled: boolean, kingSpeaking = false): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    this.announceCheckmate(ctx, now + 0.18, kingSpeaking);
    // Heavy impact slam
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(150, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.28);
    subGain.gain.setValueAtTime(0.22, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    sub.connect(subGain);
    subGain.connect(this.dest());
    sub.start(now);
    sub.stop(now + 0.32);

    // Heroic arcade fanfare chord
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    fanfare.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i >= 3 ? 'sine' : 'triangle';
      const t = now + 0.08 + i * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.dest());
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  playFinisherWhoosh(
    enabled: boolean,
    kind: 'stomp' | 'strike' | 'leap' | 'beam' | 'uppercut',
  ): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'beam' ? 'sine' : 'triangle';
    const startFreq = kind === 'beam' ? 420 : kind === 'stomp' ? 210 : 260;
    const endFreq = kind === 'stomp' ? 920 : kind === 'beam' ? 1080 : 780;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.22);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    osc.connect(gain);
    gain.connect(this.dest());
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playFinisherImpact(
    enabled: boolean,
    kind: 'stomp' | 'strike' | 'leap' | 'beam' | 'uppercut',
  ): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Sub punch tailored to piece finisher
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = kind === 'beam' ? 'sawtooth' : kind === 'strike' ? 'triangle' : 'sine';
    const startHz =
      kind === 'stomp' ? 145 : kind === 'beam' ? 320 : kind === 'uppercut' ? 235 : 195;
    sub.frequency.setValueAtTime(startHz, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.3);
    subGain.gain.setValueAtTime(0.24, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    sub.connect(subGain);
    subGain.connect(this.dest());
    sub.start(now);
    sub.stop(now + 0.34);

    // Filtered noise crack / slash transient
    const bufSize = Math.floor(ctx.sampleRate * 0.22);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.24));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = kind === 'strike' ? 'highpass' : 'bandpass';
    filter.frequency.value = kind === 'strike' ? 1400 : kind === 'beam' ? 980 : 520;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.18, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.dest());
    noise.start(now);
  }

  playFinisherBanner(enabled: boolean, kingSpeaking = false): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    this.announceCheckmate(ctx, now, kingSpeaking);
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    fanfare.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i >= 3 ? 'sine' : 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.dest());
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  playLowTimeTick(enabled: boolean, urgent = false): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const beats = urgent ? [0, 0.14] : [0];
    beats.forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const base = urgent ? (i === 0 ? 115 : 92) : 105;
      osc.frequency.setValueAtTime(base, now + offset);
      osc.frequency.exponentialRampToValueAtTime(48, now + offset + 0.075);
      gain.gain.setValueAtTime(urgent ? 0.14 : 0.09, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.085);
      osc.connect(gain);
      gain.connect(this.dest());
      osc.start(now + offset);
      osc.stop(now + offset + 0.09);
    });
  }

  playUiClick(enabled: boolean): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.035);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  playDiamondReward(enabled: boolean): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;
    [987.77, 1318.51].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  playMatchFound(enabled: boolean): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;
    [392.0, 523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  playMatchClash(enabled: boolean): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;

    // Deep impact thud when both slash plates collide
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sawtooth';
    thud.frequency.setValueAtTime(160, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    thudGain.gain.setValueAtTime(0.19, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    thud.connect(thudGain);
    thudGain.connect(out);
    thud.start(now);
    thud.stop(now + 0.25);

    // Bright heroic arcade horn chord
    [440, 659.25, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 2 ? 'sine' : 'triangle';
      const t = now + 0.03 + i * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  playPromotion(enabled: boolean): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.05;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  playDraw(enabled: boolean): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;
    [440, 392].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.12;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  playDefeat(enabled: boolean): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;
    [392, 349.23, 293.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.13;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.32);
    });
  }

  playRewardPop(enabled: boolean, kind: 'diamonds' | 'xp'): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'diamonds' ? 'triangle' : 'sine';
    const base = kind === 'diamonds' ? 660 : 350;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.085);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.115);
  }

  playRewardTick(
    enabled: boolean,
    kind: 'diamonds' | 'xp',
    stepIndex: number,
    totalSteps: number,
  ): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;
    const progress = totalSteps > 1 ? stepIndex / (totalSteps - 1) : 1;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'diamonds') {
      osc.type = 'sine';
      const freq = 980 + progress * 620;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.32, now + 0.085);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.125);
    } else {
      osc.type = 'sine';
      const freq = 520 + progress * 440;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.14, now + 0.065);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.095);
    }
  }

  playLevelUp(enabled: boolean): void {
    if (!enabled) return;
    const bundle = this.getOutput();
    if (!bundle) return;
    const { ctx, out } = bundle;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }
}

export const soundEngine = new SoundEngine();
