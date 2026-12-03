import "./styles.css";
import { AudioEngine, type SourceKind } from "./audio/engine";
import { chantById, type ChantId } from "./audio/vowels";
import { registerById, toneById, type RegisterId, type ToneId } from "./audio/voices";
import { Lab } from "./render/lab";
import {
  MAX_INDEX,
  PLATE_HZ,
  blendForPeaks,
  buildModeTable,
  degeneratePairs,
  type Mode,
} from "./math/modes";
import { BlendTracker, type Displayed } from "./ui/blend";

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`missing element #${id}`);
  return node as T;
}

const table = buildModeTable();

function printModeTable(): void {
  console.info(
    `[cymatics] mode table — f(m,n) = ${PLATE_HZ} Hz · (m² + n²), m < n ≤ ${MAX_INDEX}, ` +
      `${table.length} entries. Approximation: simply supported plate.`,
  );
  console.table(
    table.map((mode, index) => ({
      "#": index,
      "(m, n)": `(${mode.m}, ${mode.n})`,
      "m²+n²": mode.s,
      Hz: Number(mode.hz.toFixed(1)),
      collides: degeneratePairs(mode.s).length > 1 ? "yes" : "",
    })),
  );
}

class App {
  private readonly audio = new AudioEngine();
  private lab: Lab | null = null;
  private readonly tracker = new BlendTracker();
  private shown: Displayed | null = null;
  private locked = false;
  private playing = true;
  private reducedMotion = false;
  private autoStep = true;
  private lastUiAt = 0;
  private lastModeIndex = -1;
  private fps = 0;
  private lastDominantHz = 0;
  private sweepAt: number | null = null;

  private readonly modeValue = el<HTMLParagraphElement>("modeValue");
  private readonly modeMeta = el<HTMLParagraphElement>("modeMeta");
  private readonly dominant = el<HTMLSpanElement>("dominant");
  private readonly meterFill = el<HTMLSpanElement>("meterFill");
  private readonly stageMode = el<HTMLSpanElement>("stageMode");
  private readonly stageHz = el<HTMLSpanElement>("stageHz");
  private readonly perf = el<HTMLParagraphElement>("perf");
  private readonly stageError = el<HTMLParagraphElement>("stageError");
  private readonly freq = el<HTMLInputElement>("freq");
  private readonly freqOut = el<HTMLOutputElement>("freqOut");
  private readonly seedInput = el<HTMLInputElement>("seed");
  private readonly particles = el<HTMLInputElement>("particles");
  private readonly particlesOut = el<HTMLOutputElement>("particlesOut");
  private readonly lockBox = el<HTMLInputElement>("lock");
  private readonly linesBox = el<HTMLInputElement>("lines");
  private readonly reducedBox = el<HTMLInputElement>("reduced");
  private readonly muteBox = el<HTMLInputElement>("mute");
  private readonly playButton = el<HTMLButtonElement>("play");
  private readonly fileInput = el<HTMLInputElement>("fileInput");
  private readonly chantRow = el<HTMLDivElement>("chantRow");
  private readonly driveLabel = el<HTMLLabelElement>("driveLabel");
  private readonly sourceTag = el<HTMLSpanElement>("sourceTag");
  private readonly modeChip = el<HTMLSpanElement>("modeChip");
  private readonly plateFrame = el<HTMLDivElement>("plateFrame");
  private readonly hint = el<HTMLParagraphElement>("sourceHint");
  private readonly exportHint = el<HTMLParagraphElement>("exportHint");
  private readonly tableBody = el<HTMLTableSectionElement>("tableBody");
  private readonly tableRows = new Map<number, HTMLTableRowElement>();

  private registerId: RegisterId = "mid";
  private toneId: ToneId = "warm";

  private readonly params = new URLSearchParams(location.search);

  start(): void {
    printModeTable();
    this.buildTable();
    this.bindControls();

    const seed = Number(this.params.get("seed") ?? this.seedInput.value) || 42;
    this.seedInput.value = String(seed);
    const wanted = Number(this.params.get("particles") ?? this.particles.value) || 60_000;
    this.particles.value = String(Math.min(65_536, Math.max(10_000, wanted)));

    this.reducedMotion =
      this.params.get("reduced") === "1" ||
      this.reducedBox.checked ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.reducedBox.checked = this.reducedMotion;

    const deterministic = this.params.get("deterministic") === "1";

    try {
      const canvas = el<HTMLCanvasElement>("plate");
      this.lab = new Lab(canvas, seed, {
        onQualityChange: (count) => this.setParticleCount(count, false),
      });
      this.lab.deterministic = deterministic;
      this.lab.showNodalLines = this.linesBox.checked;
      this.lab.jitter = this.reducedMotion ? 0 : 0.0006;
      this.lab.particles = Number(this.particles.value);
      this.autoStep = !deterministic;
    } catch (error) {
      this.stageError.hidden = false;
      this.stageError.textContent =
        `This tool needs WebGL2 with float render targets. ` +
        `The browser reported: ${error instanceof Error ? error.message : String(error)}`;
      return;
    }

    const startHz = Number(this.params.get("freq") ?? this.freq.value) || 440;
    this.freq.value = String(startHz);
    this.freqOut.value = `${startHz} Hz`;
    this.audio.setOscillatorHz(startHz);

    this.fitCanvas();
    const slot = document.querySelector(".plate-slot");
    if (slot !== null) new ResizeObserver(() => this.fitCanvas()).observe(slot);

    this.audio.setVoice(this.registerId, this.toneId);
    this.audio.setMuted(this.muteBox.checked);
    this.installDebugApi();
    requestAnimationFrame((t) => this.tick(t));
    requestAnimationFrame(() => document.getElementById("app")?.classList.add("ready"));
  }

  /** The plate is square; letterbox it inside the stage instead of stretching it. */
  private fitCanvas(): void {
    const slot = document.querySelector(".plate-slot");
    if (slot === null) return;
    const size = Math.max(240, Math.floor(Math.min(slot.clientWidth, slot.clientHeight)));
    this.plateFrame.style.width = `${size}px`;
    this.plateFrame.style.height = `${size}px`;
  }

  private buildTable(): void {
    el<HTMLSpanElement>("tableCount").textContent = String(table.length);
    const fragment = document.createDocumentFragment();
    table.forEach((mode, index) => {
      const row = document.createElement("tr");
      const cells = [String(index), `(${mode.m}, ${mode.n})`, String(mode.s), mode.hz.toFixed(1)];
      for (const value of cells) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      this.tableRows.set(index, row);
      fragment.append(row);
    });
    this.tableBody.append(fragment);
  }

  private bindControls(): void {
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-source]")) {
      button.addEventListener("click", () => {
        const kind = button.dataset.source as SourceKind;
        void this.setSource(kind);
      });
    }

    this.freq.addEventListener("input", () => {
      this.stopSweep();
      const hz = Number(this.freq.value);
      this.audio.setOscillatorHz(hz);
      this.freqOut.value = `${hz} Hz`;
    });

    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-chant]")) {
      button.addEventListener("click", () => {
        void this.chooseChant(button.dataset.chant as ChantId);
      });
    }

    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-register]")) {
      button.addEventListener("click", () => this.chooseRegister(button.dataset.register as RegisterId));
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-tone]")) {
      button.addEventListener("click", () => this.chooseTone(button.dataset.tone as ToneId));
    }

    el<HTMLButtonElement>("sweep").addEventListener("click", () => this.startSweep());
    this.playButton.addEventListener("click", () => void this.togglePlay());
    this.fileInput.addEventListener("change", () => {
      const file = this.fileInput.files?.[0];
      if (file !== undefined) void this.loadFile(file);
    });

    this.seedInput.addEventListener("change", () => {
      const seed = Math.max(0, Math.floor(Number(this.seedInput.value) || 0));
      this.seedInput.value = String(seed);
      this.lab?.reset(seed);
    });

    el<HTMLButtonElement>("reseed").addEventListener("click", () => {
      const seed = Math.floor(Math.random() * 1_000_000);
      this.seedInput.value = String(seed);
      this.lab?.reset(seed);
    });

    this.particles.addEventListener("input", () => {
      this.setParticleCount(Number(this.particles.value), false);
    });

    this.lockBox.addEventListener("change", () => this.setLocked(this.lockBox.checked));

    this.linesBox.addEventListener("change", () => {
      if (this.lab !== null) this.lab.showNodalLines = this.linesBox.checked;
    });

    this.muteBox.addEventListener("change", () => {
      this.audio.setMuted(this.muteBox.checked);
    });

    this.reducedBox.addEventListener("change", () => {
      this.reducedMotion = this.reducedBox.checked;
      if (this.lab !== null) this.lab.jitter = this.reducedMotion ? 0 : 0.0006;
    });

    el<HTMLButtonElement>("png").addEventListener("click", () => void this.exportPng());
    el<HTMLButtonElement>("webm").addEventListener("click", () => void this.exportWebm());

    window.addEventListener("keydown", (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        void this.togglePlay();
      } else if (event.key.toLowerCase() === "l") {
        this.setLocked(!this.locked);
      } else if (event.key.toLowerCase() === "m") {
        this.muteBox.checked = !this.muteBox.checked;
        this.audio.setMuted(this.muteBox.checked);
      } else if (event.key.toLowerCase() === "e") {
        event.preventDefault();
        void this.exportPng();
      }
    });

    // iOS: the context must be unlocked by a gesture.
    document.addEventListener(
      "pointerdown",
      () => {
        void this.audio.unlock().then(() => this.audio.play());
      },
      { once: true },
    );
  }

  private async setSource(kind: SourceKind): Promise<void> {
    this.stopSweep();
    await this.audio.setSource(kind);
    const before = this.audio.oscillatorHz;
    this.chantRow.hidden = kind !== "chant";
    this.driveLabel.textContent = kind === "chant" ? "Pitch" : "Drive";
    this.freq.max = kind === "chant" ? "400" : "2000";
    this.freq.min = kind === "chant" ? "60" : "60";
    if (kind === "chant" && before > 400) {
      this.setFrequency(this.chantById(this.audio.chant).hz);
    }
    el<HTMLButtonElement>("sweep").hidden = kind === "chant";
    const buttons = document.querySelectorAll<HTMLButtonElement>("[data-source]");
    for (const button of buttons) {
      const active = button.dataset.source === this.audio.kind;
      button.classList.toggle("on", active);
      button.setAttribute("aria-pressed", String(active));
    }
    this.sourceTag.textContent = kind === "osc" ? "Tone" : kind === "chant" ? "Chant" : kind === "file" ? "File" : "Mic";
    this.hint.textContent =
      kind === "mic"
        ? "Live. Analysed in this tab only — nothing is recorded or uploaded."
        : kind === "file"
          ? "Audio stays in this tab. Pick a file to loop it."
          : kind === "chant"
            ? "Synthesized vowels — a pulse through five formants, not a recording."
            : "A pure tone is the clearest test of the mapping.";
    if (kind === "file" && !this.audio.hasFile) this.fileInput.click();
    this.tracker.reset();
    // A vowel moves continuously; the figure should follow it, not snap.
    this.tracker.setAlpha(kind === "chant" ? 0.18 : 0.4);
    await this.audio.play();
    this.setPlaying(true);
  }

  private chantById(id: ChantId): { hz: number; label: string } {
    return chantById(id);
  }

  private async chooseChant(id: ChantId): Promise<void> {
    if (this.audio.kind !== "chant") await this.setSource("chant");
    this.audio.setChant(id);
    const preset = this.chantById(id);
    this.setFrequency(preset.hz);
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-chant]")) {
      const active = button.dataset.chant === id;
      button.classList.toggle("on", active);
      button.setAttribute("aria-pressed", String(active));
    }
    this.hint.textContent = `Synthesized ${preset.label} — a pulse through five formants, not a recording.`;
    await this.audio.play();
    this.setPlaying(true);
  }

  private setFrequency(hz: number): void {
    this.audio.setOscillatorHz(hz);
    this.freq.value = String(hz);
    this.freqOut.value = `${hz} Hz`;
  }

  private chooseRegister(id: RegisterId): void {
    this.registerId = id;
    this.audio.setVoice(id, this.toneId);
    this.setFrequency(registerById(id).hz);
    this.markChoice("[data-register]", "register", id);
    this.hint.textContent = `${registerById(id).label} register — the formants are scaled with the pitch, as a shorter or longer tract would.`;
  }

  private chooseTone(id: ToneId): void {
    this.toneId = id;
    this.audio.setVoice(this.registerId, id);
    this.markChoice("[data-tone]", "tone", id);
    this.hint.textContent = `${toneById(id).label} tone — gain ${toneById(id).gain.toFixed(2)}, breath ${toneById(id).breath.toFixed(2)}.`;
  }

  private markChoice(selector: string, key: string, value: string): void {
    for (const button of document.querySelectorAll<HTMLButtonElement>(selector)) {
      const active = button.dataset[key] === value;
      button.classList.toggle("on", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  private async loadFile(file: File): Promise<void> {
    await this.audio.loadFile(file);
    this.tracker.reset();
    this.setPlaying(true);
  }

  private async togglePlay(): Promise<void> {
    if (this.playing) {
      await this.audio.pause();
      this.setPlaying(false);
    } else {
      await this.audio.play();
      this.setPlaying(true);
    }
  }

  private setPlaying(playing: boolean): void {
    this.playing = playing;
    this.playButton.textContent = playing ? "Pause" : "Play";
    if (this.lab !== null) this.lab.paused = !playing;
  }

  private setLocked(locked: boolean): void {
    this.locked = locked;
    this.lockBox.checked = locked;
    if (locked) this.tracker.lock(table);
    else this.tracker.unlock();
  }

  private setParticleCount(count: number, fromSlider: boolean): void {
    const clamped = Math.min(65_536, Math.max(10_000, Math.round(count)));
    if (fromSlider) this.particles.value = String(clamped);
    this.particlesOut.value = clamped.toLocaleString("en-US");
    if (this.lab !== null) this.lab.particles = clamped;
  }

  private startSweep(): void {
    this.stopSweep();
    void this.setSource("osc");
    const begin = performance.now();
    const duration = 9000;
    const step = (): void => {
      const k = Math.min(1, (performance.now() - begin) / duration);
      const hz = Math.round(200 + 800 * k);
      this.freq.value = String(hz);
      this.freqOut.value = `${hz} Hz`;
      this.audio.setOscillatorHz(hz);
      if (k < 1) this.sweepAt = requestAnimationFrame(step);
      else this.sweepAt = null;
    };
    this.sweepAt = requestAnimationFrame(step);
  }

  private stopSweep(): void {
    if (this.sweepAt !== null) cancelAnimationFrame(this.sweepAt);
    this.sweepAt = null;
  }

  private tick(now: number): void {
    requestAnimationFrame((t) => this.tick(t));
    const lab = this.lab;
    if (lab === null) return;

    const spectrum = this.audio.read();
    // The table stops at its top entry; a peak above it has no mode to land on,
    // so it is dropped rather than clamped onto (11,12).
    const topHz = table[table.length - 1]?.hz ?? Number.POSITIVE_INFINITY;
    const bottomHz = table[0]?.hz ?? 0;
    const usable = spectrum.peaks.filter((peak) => peak.hz >= bottomHz && peak.hz <= topHz);
    const blend = blendForPeaks(usable.length > 0 ? usable : spectrum.peaks, table);
    const mappedHz = usable[0]?.hz ?? spectrum.dominantHz;
    const shown = this.tracker.update(blend, table, this.locked);
    if (shown !== null) {
      this.shown = shown;
      const modes = shown.indices.map((index) => table[index]).filter((m): m is Mode => m !== undefined);
      lab.setModes(modes, shown.weights);
    }
    if (spectrum.onset) lab.onsetBoost = 1;

    if (this.autoStep) {
      const stats = lab.frame(spectrum.level);
      this.fps = this.fps === 0 ? 1000 / stats.ms : this.fps * 0.92 + (1000 / stats.ms) * 0.08;
    } else {
      lab.draw();
      this.fps = 0;
    }

    if (now - this.lastUiAt > 90) {
      this.lastUiAt = now;
      this.paintUi(mappedHz, spectrum.level);
    }
  }

  private paintUi(dominantHz: number, level: number): void {
    const shown = this.shown;
    const mode = shown?.dominant ?? null;
    if (mode !== null) {
      const label = `(${mode.m},${mode.n})`;
      this.modeValue.textContent = `(${mode.m}, ${mode.n})`;
      this.modeChip.textContent = `s = ${mode.s}`;
      this.stageMode.textContent = label;
      this.stageHz.textContent = mode.hz.toFixed(1);
      const detune = dominantHz > 0 ? dominantHz - mode.hz : 0;
      this.modeMeta.textContent =
        `s = ${mode.s} · ${mode.hz.toFixed(1)} Hz nominal` +
        (Math.abs(detune) > 0.5 ? ` · detune ${detune > 0 ? "+" : ""}${detune.toFixed(1)} Hz` : "");
      const index = table.indexOf(mode);
      if (index !== this.lastModeIndex) {
        this.tableRows.get(this.lastModeIndex)?.classList.remove("current");
        this.tableRows.get(index)?.classList.add("current");
        this.lastModeIndex = index;
      }
    }
    this.lastDominantHz = dominantHz;
    this.dominant.textContent = dominantHz > 0 ? `${dominantHz.toFixed(1)} Hz` : "—";
    this.meterFill.style.width = `${Math.round(level * 100)}%`;
    const lab = this.lab;
    if (lab !== null) {
      this.perf.textContent =
        `${lab.particles.toLocaleString("en-US")} particles · ` +
        (this.fps > 0 ? `${Math.round(this.fps)} fps` : "stepped manually");
    }
  }

  private async exportPng(): Promise<void> {
    const canvas = el<HTMLCanvasElement>("plate");
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (blob === null) {
      this.exportHint.textContent = "The canvas could not be exported.";
      return;
    }
    const mode = this.shown?.dominant;
    const name = `cymatics-${mode?.m ?? 0}-${mode?.n ?? 0}-${Date.now()}.png`;
    this.download(blob, name);
    this.exportHint.textContent = `Saved ${name}.`;
    el<HTMLButtonElement>("png").blur();
  }

  private async exportWebm(): Promise<void> {
    const canvas = el<HTMLCanvasElement>("plate");
    const button = el<HTMLButtonElement>("webm");
    if (typeof MediaRecorder === "undefined") {
      this.exportHint.textContent = "This browser cannot record WebM.";
      return;
    }
    const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((type) =>
      MediaRecorder.isTypeSupported(type),
    );
    if (mime === undefined) {
      this.exportHint.textContent = "No supported WebM codec.";
      return;
    }
    const stream = canvas.captureStream(60);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    const finished = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    recorder.start();
    button.disabled = true;
    let left = 5;
    this.exportHint.textContent = `Recording ${left}s…`;
    const countdown = window.setInterval(() => {
      left -= 1;
      this.exportHint.textContent = left > 0 ? `Recording ${left}s…` : "Finishing…";
    }, 1000);
    await new Promise((resolve) => setTimeout(resolve, 5000));
    recorder.stop();
    await finished;
    window.clearInterval(countdown);
    for (const track of stream.getTracks()) track.stop();
    const blob = new Blob(chunks, { type: mime });
    const name = `cymatics-${this.shown?.dominant.m ?? 0}-${this.shown?.dominant.n ?? 0}-${Date.now()}.webm`;
    this.download(blob, name);
    button.disabled = false;
    this.exportHint.textContent = `Saved ${name} (${(blob.size / 1e6).toFixed(1)} MB).`;
  }

  private download(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  private installDebugApi(): void {
    const lab = this.lab;
    if (lab === null) return;
    const api = {
      table: table.map((mode) => ({ ...mode })),
      state: () => ({
        source: this.audio.kind,
        chant: this.audio.chant,
        register: this.audio.register,
        tone: this.audio.tone,
        chantHz: this.audio.chantHz,
        formantHz: this.audio.formantHz,
        mode: this.shown?.dominant ?? null,
        modeIndex: this.shown !== null ? table.indexOf(this.shown.dominant) : -1,
        blend: this.shown?.indices ?? [],
        frequencies: this.shown?.indices.map((index) => table[index]?.hz ?? 0) ?? [],
        particles: lab.particles,
        seed: lab.currentSeed,
        locked: this.locked,
        playing: this.playing,
        fps: this.fps,
        dominantHz: this.lastDominantHz,
        deterministic: lab.deterministic,
        reducedMotion: this.reducedMotion,
        muted: this.audio.isMuted,
      }),
      hash: () => lab.hash(),
      diagnostics: () => {
        const shown = this.shown;
        const positions = lab.positions();
        let sum = 0;
        let near = 0;
        let spread = 0;
        const count = positions.length / 2;
        for (let i = 0; i < count; i++) {
          const x = positions[i * 2] as number;
          const y = positions[i * 2 + 1] as number;
          let w = 0;
          if (shown !== null) {
            for (let k = 0; k < shown.indices.length; k++) {
              const mode = table[shown.indices[k] as number];
              if (mode !== undefined) {
                w += (shown.weights[k] ?? 0) * Math.abs(
                  Math.cos(mode.n * Math.PI * x) * Math.cos(mode.m * Math.PI * y) -
                    Math.cos(mode.m * Math.PI * x) * Math.cos(mode.n * Math.PI * y),
                );
              }
            }
          }
          sum += w;
          if (w < 0.02) near += 1;
          spread += Math.abs(x - 0.5) + Math.abs(y - 0.5);
        }
        return {
          count,
          meanAbsW: sum / Math.max(1, count),
          fractionOnLines: near / Math.max(1, count),
          meanOffset: spread / Math.max(1, count),
          sample: [...positions.slice(0, 8)],
        };
      },
      step: (count: number) => lab.stepMany(count),
      setFrequency: (hz: number) => {
        this.stopSweep();
        this.setFrequency(hz);
      },
      setChant: (id: ChantId) => this.chooseChant(id),
      setRegister: (id: RegisterId) => this.chooseRegister(id),
      setTone: (id: ToneId) => this.chooseTone(id),
      setSource: (kind: SourceKind) => this.setSource(kind),
      setParticles: (count: number) => this.setParticleCount(count, true),
      setLocked: (locked: boolean) => this.setLocked(locked),
      forceMode: (m: number, n: number) => {
        const mode = table.find((entry) => entry.m === m && entry.n === n);
        if (mode === undefined) throw new Error(`no mode (${m}, ${n})`);
        this.tracker.reset();
        lab.setModes([mode], [1]);
        this.shown = { indices: [table.indexOf(mode)], weights: [1], dominant: mode };
      },
      reset: (seed: number) => {
        lab.reset(seed);
        return lab.currentSeed;
      },
    };
    (window as unknown as { __lab: typeof api }).__lab = api;
  }
}

new App().start();
