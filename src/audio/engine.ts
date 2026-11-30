import type { Peak } from "../math/modes";
import { chantById, formantsAt, type ChantId } from "./vowels";

export type SourceKind = "osc" | "chant" | "file" | "mic";

export interface Spectrum {
  /** Smoothed spectral peaks, strongest first. */
  readonly peaks: Peak[];
  /** Smoothed frequency of the strongest peak, 0 when silent. */
  readonly dominantHz: number;
  /** Time-domain RMS, 0..1. */
  readonly level: number;
  /** True on the frame a spectral-flux onset is detected. */
  readonly onset: boolean;
}

interface SmoothedPeak {
  hz: number;
  amp: number;
}

const EMPTY: Spectrum = { peaks: [], dominantHz: 0, level: 0, onset: false };

const PEAK_FLOOR_DB = -88;
const PEAK_RANGE_DB = 36;
const MAX_PEAKS = 3;
const SMOOTH_ALPHA = 0.6;
const DECAY = 0.86;

/**
 * Wraps a Web Audio graph: one source at a time into a shared AnalyserNode.
 *
 * Nothing is ever recorded or uploaded. The microphone path connects the
 * stream to the analyser only — not to the speakers — so there is no feedback
 * and no copy of the signal anywhere.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData = new Float32Array(0);
  private timeData = new Float32Array(0);
  private magnitudes = new Float32Array(0);
  private previous = new Float32Array(0);
  private smoothed: SmoothedPeak[] = [];
  private fluxAverage = 0;

  private sourceKind: SourceKind = "osc";
  private oscillator: OscillatorNode | null = null;
  private oscGain: GainNode | null = null;
  private fileNode: AudioBufferSourceNode | null = null;
  private fileBuffer: AudioBuffer | null = null;
  private micStream: MediaStream | null = null;
  private micNode: MediaStreamAudioSourceNode | null = null;

  private chantId: ChantId = "om";
  private chantOsc: OscillatorNode | null = null;
  private chantGain: GainNode | null = null;
  private chantVoice: GainNode | null = null;
  private chantFormants: BiquadFilterNode[] = [];
  private chantLfos: OscillatorNode[] = [];
  private chantStartedAt = 0;
  private chantTimer: number | null = null;

  private targetHz = 440;
  private running = false;

  get kind(): SourceKind {
    return this.sourceKind;
  }

  get sampleRate(): number {
    return this.ctx?.sampleRate ?? 48_000;
  }

  get isRunning(): boolean {
    return this.running && this.ctx?.state === "running";
  }

  get binHz(): number {
    return this.sampleRate / (this.analyser?.fftSize ?? 2048);
  }

  /** Create or resume the context. Must be called from a user gesture on iOS. */
  async unlock(): Promise<AudioContext> {
    if (this.ctx === null) {
      const ctx = new AudioContext({ latencyHint: "interactive" });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;
      // Keep the analyser pulled by the graph without adding its output to the
      // speakers. The microphone path has no other route to the destination,
      // and a silent sink is what makes it render.
      const sink = ctx.createGain();
      sink.gain.value = 0;
      analyser.connect(sink);
      sink.connect(ctx.destination);
      this.ctx = ctx;
      this.analyser = analyser;
      this.freqData = new Float32Array(analyser.frequencyBinCount);
      this.timeData = new Float32Array(analyser.fftSize);
      this.magnitudes = new Float32Array(analyser.frequencyBinCount);
      this.previous = new Float32Array(analyser.frequencyBinCount);
    }
    if (this.ctx.state === "suspended") await this.ctx.resume();
    return this.ctx;
  }

  async setSource(kind: SourceKind): Promise<void> {
    const already = kind === this.sourceKind;
    const live =
      (kind === "osc" && this.oscillator !== null) ||
      (kind === "chant" && this.chantOsc !== null) ||
      (kind === "file" && this.fileNode !== null) ||
      (kind === "mic" && this.micNode !== null);
    if (already && live) return;
    await this.unlock();
    this.stopSources();
    this.sourceKind = kind;
    this.smoothed = [];
    if (kind === "osc") this.startOscillator();
    if (kind === "chant") this.startChant();
    if (kind === "mic") await this.startMic();
    if (kind === "file" && this.fileBuffer !== null) this.startFile();
    this.running = true;
  }

  /** The chant preset currently selected. */
  get chant(): ChantId {
    return this.chantId;
  }

  /** Diagnostics: the oscillator and filter frequencies actually in the graph. */
  get chantHz(): number {
    return this.chantOsc?.frequency.value ?? 0;
  }

  get formantHz(): number[] {
    return this.chantFormants.map((filter) => filter.frequency.value);
  }

  /** Choose a chant. The next scheduled formant step picks it up. */
  setChant(id: ChantId): void {
    this.chantId = id;
    if (this.chantOsc !== null) this.updateFormants();
  }

  /** True once a user has chosen an audio file. */
  get hasFile(): boolean {
    return this.fileBuffer !== null;
  }

  async loadFile(file: File): Promise<void> {
    await this.unlock();
    const buffer = await file.arrayBuffer();
    const ctx = this.ctx;
    if (ctx === null) throw new Error("audio context missing");
    this.fileBuffer = await ctx.decodeAudioData(buffer);
    this.stopSources();
    this.sourceKind = "file";
    this.startFile();
    this.running = true;
  }

  setOscillatorHz(hz: number): void {
    this.targetHz = Math.min(3000, Math.max(40, hz));
    const ctx = this.ctx;
    if (ctx === null) return;
    this.oscillator?.frequency.setTargetAtTime(this.targetHz, ctx.currentTime, 0.008);
    this.chantOsc?.frequency.setTargetAtTime(this.targetHz, ctx.currentTime, 0.03);
  }

  get oscillatorHz(): number {
    return this.targetHz;
  }

  async play(): Promise<void> {
    await this.unlock();
    if (this.sourceKind === "osc" && this.oscillator === null) this.startOscillator();
    if (this.sourceKind === "chant" && this.chantOsc === null) this.startChant();
    if (this.sourceKind === "file" && this.fileNode === null && this.fileBuffer !== null) {
      this.startFile();
    }
    await this.ctx?.resume();
    this.running = true;
  }

  async pause(): Promise<void> {
    this.running = false;
    await this.ctx?.suspend();
  }

  /** Read the analyser and return smoothed peaks + level + onset. */
  read(): Spectrum {
    const analyser = this.analyser;
    const ctx = this.ctx;
    if (analyser === null || ctx === null || !this.running) return EMPTY;

    analyser.getFloatFrequencyData(this.freqData);
    analyser.getFloatTimeDomainData(this.timeData);

    const binHz = this.binHz;
    let maxDb = -Infinity;
    for (let i = 1; i < this.freqData.length; i++) {
      const db = this.freqData[i] as number;
      if (db > maxDb) maxDb = db;
      const mag = db > -200 ? 10 ** (db / 20) : 0;
      this.magnitudes[i] = mag;
    }

    let rms = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = this.timeData[i] as number;
      rms += v * v;
    }
    rms = Math.sqrt(rms / Math.max(1, this.timeData.length));
    const level = Math.min(1, rms * 3.2);

    // Spectral flux: positive energy change only.
    let flux = 0;
    for (let i = 1; i < this.magnitudes.length; i++) {
      const mag = this.magnitudes[i] as number;
      const prev = this.previous[i] as number;
      if (mag > prev) flux += mag - prev;
      this.previous[i] = mag;
    }
    this.fluxAverage = this.fluxAverage * 0.92 + flux * 0.08;
    const onset = flux > this.fluxAverage * 1.8 + 1e-5 && level > 0.02;

    const raw = this.pickPeaks(maxDb, binHz);
    const peaks = this.smoothPeaks(raw);
    const dominantHz = peaks.length > 0 ? (peaks[0] as Peak).hz : 0;
    return { peaks, dominantHz, level, onset };
  }

  private pickPeaks(maxDb: number, binHz: number): Peak[] {
    if (!Number.isFinite(maxDb) || maxDb < PEAK_FLOOR_DB) return [];
    const floor = Math.max(PEAK_FLOOR_DB, maxDb - PEAK_RANGE_DB);
    const found: Peak[] = [];
    const data = this.freqData;
    for (let i = 2; i < data.length - 2; i++) {
      const db = data[i] as number;
      if (db < floor) continue;
      if (db <= (data[i - 1] as number) || db < (data[i + 1] as number)) continue;
      // Parabolic interpolation in bin units.
      const left = data[i - 1] as number;
      const right = data[i + 1] as number;
      const denom = left - 2 * db + right;
      const offset = denom === 0 ? 0 : (0.5 * (left - right)) / denom;
      const hz = (i + Math.max(-0.5, Math.min(0.5, offset))) * binHz;
      if (hz < 35) continue;
      const amp = 10 ** (db / 20);
      found.push({ hz, amp });
    }
    found.sort((a, b) => b.amp - a.amp);
    return found.slice(0, MAX_PEAKS * 2);
  }

  private smoothPeaks(raw: readonly Peak[]): Peak[] {
    const next: SmoothedPeak[] = [];
    for (const peak of raw) {
      const match = this.smoothed.find(
        (s) => Math.abs(s.hz - peak.hz) / Math.max(1, peak.hz) < 0.06 && !next.includes(s),
      );
      if (match !== undefined) {
        match.hz = match.hz + (peak.hz - match.hz) * SMOOTH_ALPHA;
        match.amp = match.amp + (peak.amp - match.amp) * SMOOTH_ALPHA;
        next.push(match);
      } else {
        next.push({ hz: peak.hz, amp: peak.amp });
      }
    }
    for (const stale of this.smoothed) {
      if (next.includes(stale)) continue;
      stale.amp *= DECAY;
      if (stale.amp > 0.02) next.push(stale);
    }
    next.sort((a, b) => b.amp - a.amp);
    this.smoothed = next.slice(0, MAX_PEAKS);
    return this.smoothed.map((s) => ({ hz: s.hz, amp: s.amp }));
  }

  private startOscillator(): void {
    const ctx = this.ctx;
    if (ctx === null) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = this.targetHz;
    gain.gain.value = 0.18;
    osc.connect(gain);
    gain.connect(this.analyser as AnalyserNode);
    gain.connect(ctx.destination);
    osc.start();
    this.oscillator = osc;
    this.oscGain = gain;
  }

  private startMic(): void {
    void this.startMicAsync();
  }

  private async startMicAsync(): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const ctx = this.ctx;
      if (ctx === null || this.analyser === null) return;
      const node = ctx.createMediaStreamSource(stream);
      node.connect(this.analyser);
      this.micStream = stream;
      this.micNode = node;
    } catch {
      // Permission denied or no device: fall back silently to the oscillator.
      this.sourceKind = "osc";
      this.smoothed = [];
      this.startOscillator();
    }
  }

  /**
   * A sawtooth at the fundamental through three formant bandpasses, with a slow
   * vibrato and a breath envelope. No recording, no sample: the vowel is the
   * filter, and the movement between vowels is a ramp of filter frequencies.
   */
  private startChant(): void {
    const ctx = this.ctx;
    const analyser = this.analyser;
    if (ctx === null || analyser === null) return;

    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = Math.min(400, Math.max(60, this.targetHz));

    // Two gains in series so that no AudioParam carries both automation and a
    // connected signal: Chrome ignores scheduled ramps on a param that has an
    // audio-rate input, which left the chant stuck on its starting pitch.
    const voice = ctx.createGain();
    voice.gain.value = 1;
    const gain = ctx.createGain();
    gain.gain.value = 0.26;

    const formants = [730, 1090, 2440].map((frequency, index) => {
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = frequency;
      filter.Q.value = [9, 11, 13][index] ?? 10;
      filter.connect(voice);
      osc.connect(filter);
      return filter;
    });

    voice.connect(gain);
    gain.connect(analyser);
    gain.connect(ctx.destination);

    // Vibrato rides `detune` (cents), not `frequency`, so the pitch automation
    // stays clean.
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 5.2;
    const vibratoDepth = ctx.createGain();
    vibratoDepth.gain.value = 9;
    vibrato.connect(vibratoDepth);
    vibratoDepth.connect(osc.detune);

    const breath = ctx.createOscillator();
    breath.frequency.value = 0.17;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 0.12;
    breath.connect(breathDepth);
    breathDepth.connect(voice.gain);

    osc.start();
    vibrato.start();
    breath.start();

    this.chantOsc = osc;
    this.chantGain = gain;
    this.chantVoice = voice;
    this.chantFormants = formants;
    this.chantLfos = [vibrato, breath];
    this.chantStartedAt = ctx.currentTime;
    this.chantTimer = window.setInterval(() => this.updateFormants(), 150);
    this.updateFormants();
  }

  private updateFormants(): void {
    const ctx = this.ctx;
    if (ctx === null || this.chantFormants.length !== 3) return;
    const chant = chantById(this.chantId);
    const phase = (ctx.currentTime - this.chantStartedAt) / chant.cycle;
    const { f1, f2, f3, amp } = formantsAt(chant, phase);
    const now = ctx.currentTime;
    const targets = [f1, f2, f3];
    this.chantFormants.forEach((filter, index) => {
      filter.frequency.setTargetAtTime(targets[index] ?? 1000, now, 0.05);
    });
    this.chantGain?.gain.setTargetAtTime(0.26 * amp, now, 0.08);
  }

  private startFile(): void {
    const ctx = this.ctx;
    const buffer = this.fileBuffer;
    if (ctx === null || buffer === null) return;
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.connect(this.analyser as AnalyserNode);
    node.connect(ctx.destination);
    node.start();
    this.fileNode = node;
  }

  private stopSources(): void {
    if (this.chantTimer !== null) window.clearInterval(this.chantTimer);
    this.chantTimer = null;
    this.chantOsc?.stop();
    this.chantOsc?.disconnect();
    this.chantGain?.disconnect();
    this.chantVoice?.disconnect();
    for (const filter of this.chantFormants) filter.disconnect();
    for (const lfo of this.chantLfos) {
      lfo.stop();
      lfo.disconnect();
    }
    this.chantOsc = null;
    this.chantGain = null;
    this.chantVoice = null;
    this.chantFormants = [];
    this.chantLfos = [];

    this.oscillator?.stop();
    this.oscillator?.disconnect();
    this.oscGain?.disconnect();
    this.oscillator = null;
    this.oscGain = null;
    this.fileNode?.stop();
    this.fileNode?.disconnect();
    this.fileNode = null;
    this.micNode?.disconnect();
    this.micNode = null;
    this.micStream?.getTracks().forEach((track) => track.stop());
    this.micStream = null;
    this.previous.fill(0);
    this.fluxAverage = 0;
  }
}
