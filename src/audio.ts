import { AgeNumber } from './types';

// Pure WebAudio API era-shifting synthesizer + cataclysm SFX
const AGE_CHORDS: Record<AgeNumber, number[]> = {
  1: [146.83, 220.0, 293.66, 369.99],   // D major / pastoral open fifths
  2: [130.81, 196.0, 246.94, 369.99],   // C Lydian mystic shimmer
  3: [110.0, 164.81, 220.0, 261.63],    // A minor industrial brass/aether
  4: [98.0, 138.59, 185.0, 233.08],     // G tritone / tense fracture drone
  5: [130.81, 196.0, 293.66, 329.63],   // Cadd9 haunting hopeful swell
};

export class EraSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private padOscs: OscillatorNode[] = [];
  private padFilter: BiquadFilterNode | null = null;
  private enabled = false;
  private currentAge: AgeNumber = 1;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    if (this.enabled) {
      this.disable();
    } else {
      this.enable();
    }
    return this.enabled;
  }

  public enable(): void {
    if (this.enabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.001;
        this.masterGain.connect(this.ctx.destination);

        this.padFilter = this.ctx.createBiquadFilter();
        this.padFilter.type = 'lowpass';
        this.padFilter.frequency.value = 650;
        this.padFilter.connect(this.masterGain);

        const freqs = AGE_CHORDS[this.currentAge];
        this.padOscs = freqs.map((f, idx) => {
          const osc = this.ctx!.createOscillator();
          osc.type = idx === 0 ? 'triangle' : idx === 3 ? 'sine' : 'sawtooth';
          osc.frequency.value = f;
          const g = this.ctx!.createGain();
          g.gain.value = idx === 0 ? 0.22 : 0.08;
          osc.connect(g);
          g.connect(this.padFilter!);
          osc.start();
          return osc;
        });
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.24, now, 0.35);
      }
      this.enabled = true;
    } catch {
      this.enabled = false;
    }
  }

  public disable(): void {
    this.enabled = false;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.18);
    }
  }

  public setAge(age: AgeNumber): void {
    this.currentAge = age;
    if (!this.ctx || !this.padOscs.length || !this.padFilter) return;
    const now = this.ctx.currentTime;
    const freqs = AGE_CHORDS[age];
    this.padOscs.forEach((osc, i) => {
      osc.frequency.setTargetAtTime(freqs[i], now, 0.55);
    });
    const cutoff = age === 4 ? 420 : age === 3 ? 780 : age === 2 ? 960 : 680;
    this.padFilter.frequency.setTargetAtTime(cutoff, now, 0.5);
  }

  public playBuildChime(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.16);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playScrubTick(age: AgeNumber): void {
    this.setAge(age);
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260 + age * 65, now);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playCataclysm(kind: 'dam_breach' | 'arcane_sundering' | 'empire_collapse'): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Sub-bass shockwave
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(kind === 'arcane_sundering' ? 140 : 88, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 1.8);
    subGain.gain.setValueAtTime(0.45, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 2.15);

    // Filtered noise roar (water torrent or arcane thunder)
    const length = Math.floor(this.ctx.sampleRate * 2.2);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.95));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = kind === 'dam_breach' ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(kind === 'dam_breach' ? 420 : 900, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 2.0);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.38, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 2.15);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
  }
}
