export type SynthStyle = "synthwave" | "chiptune" | "techno" | "ambient";

export class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private isPlaying = false;
  private startTime = 0;
  private pausedTime = 0;
  private scheduleAheadTime = 0.1; // seconds
  private nextNoteTime = 0.0;
  private currentStep = 0;
  private timerId: number | null = null;
  
  private bpm = 120;
  private style: SynthStyle = "synthwave";
  
  public onStepTrigger: ((time: number, step: number) => void) | null = null;

  constructor() {
    // Lazy initialize to comply with constraints and user actions
  }

  public init(customCtx?: AudioContext) {
    if (this.ctx) return;
    this.ctx = customCtx || new (window.AudioContext || (window as any).webkitAudioContext)();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.5, this.ctx.currentTime);
    
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    
    this.masterGain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  public setVolume(volume: number) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.linearRampToValueAtTime(
        Math.max(0, Math.min(1, volume)),
        this.ctx.currentTime + 0.05
      );
    }
  }

  public start(bpm: number, style: SynthStyle, startOffset = 0) {
    this.init();
    if (this.isPlaying) this.stop();

    if (!this.ctx) return;
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }

    this.bpm = bpm;
    this.style = style;
    this.isPlaying = true;
    this.currentStep = Math.floor((startOffset * (bpm / 60) * 4)); // 16th notes
    this.startTime = this.ctx.currentTime - startOffset;
    this.nextNoteTime = this.ctx.currentTime;
    
    this.scheduler();
  }

  public pause() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.ctx) {
      this.pausedTime = this.ctx.currentTime - this.startTime;
    }
  }

  public resume() {
    if (this.isPlaying) return;
    this.start(this.bpm, this.style, this.pausedTime);
  }

  public stop() {
    this.isPlaying = false;
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.pausedTime = 0;
    this.currentStep = 0;
  }

  public getTime(): number {
    if (!this.isPlaying) return this.pausedTime;
    if (!this.ctx) return 0;
    return this.ctx.currentTime - this.startTime;
  }

  public setTime(seconds: number) {
    const wasPlaying = this.isPlaying;
    this.stop();
    this.pausedTime = Math.max(0, seconds);
    if (wasPlaying) {
      this.start(this.bpm, this.style, this.pausedTime);
    }
  }

  private scheduler() {
    if (!this.isPlaying || !this.ctx) return;

    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadTime) {
      this.scheduleNote(this.currentStep, this.nextNoteTime);
      this.advanceNote();
    }

    this.timerId = window.setTimeout(() => this.scheduler(), 25);
  }

  private advanceNote() {
    if (!this.ctx) return;
    const secondsPerBeat = 60.0 / this.bpm;
    const secondsPerStep = 0.25 * secondsPerBeat; // 16th note step
    this.nextNoteTime += secondsPerStep;
    this.currentStep++;
  }

  // Synthesis engine for different styles
  private scheduleNote(step: number, time: number) {
    if (!this.ctx || !this.masterGain) return;

    // Fire callback
    if (this.onStepTrigger) {
      this.onStepTrigger(time, step);
    }

    const isBeat = step % 4 === 0;
    const isOffBeat = step % 4 === 2;
    const isSemiBeat = step % 2 === 0;

    switch (this.style) {
      case "synthwave":
        // 128 BPM Neon drive
        // 4/4 Kick drum
        if (isBeat) {
          this.playKick(time, 140, 40, 0.15);
        }
        // Snare on beat 2 and 4 (steps 4, 12, etc)
        if (step % 8 === 4) {
          this.playSnare(time, 180, 0.18, 0.4);
        }
        // Hihat on off-beats
        if (isOffBeat || (step % 2 === 1 && Math.random() > 0.4)) {
          this.playHihat(time, 0.05, 0.15);
        }
        // Synth bass line (arpeggiated)
        this.playSynthwaveBass(step, time);
        // Synth lead notes occasionally
        this.playSynthwaveLead(step, time);
        break;

      case "chiptune":
        // 140 BPM fast retro gaming
        if (isBeat) {
          this.playKick(time, 150, 50, 0.1);
        }
        if (step % 8 === 4) {
          this.playNoiseDrum(time, 0.12, 0.3);
        }
        if (step % 2 === 1) {
          this.playHihat(time, 0.03, 0.2);
        }
        this.playChiptuneArp(step, time);
        break;

      case "techno":
        // 135 BPM driving club techno
        if (isBeat) {
          this.playKick(time, 180, 35, 0.22, 1.2); // fat kick
        }
        if (step % 8 === 4) {
          this.playNoiseDrum(time, 0.15, 0.5); // industrial clap
        }
        // Open hihat on steps 2, 6, 10, 14
        if (step % 4 === 2) {
          this.playHihat(time, 0.18, 0.3, true);
        } else if (step % 2 === 1) {
          this.playHihat(time, 0.04, 0.12);
        }
        this.playTechnoBass(step, time);
        break;

      case "ambient":
        // 90 BPM relaxing soundscape
        if (step % 8 === 0) {
          this.playKick(time, 80, 30, 0.25, 0.5); // extremely soft deep kick
        }
        if (step % 16 === 8) {
          this.playHihat(time, 0.12, 0.05, true); // very soft sweep
        }
        this.playAmbientPads(step, time);
        break;
    }
  }

  // --- Core Instruments ---

  // Kick Drum (pitch sweep sine wave)
  private playKick(time: number, startFreq: number, endFreq: number, duration: number, volMultiplier = 1.0) {
    if (!this.ctx || !this.masterGain) return;
    
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + duration);
    
    gain.gain.setValueAtTime(0.8 * volMultiplier, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    
    osc.start(time);
    osc.stop(time + duration);
  }

  // Snare Drum (triangle wave mixed with bandpass noise)
  private playSnare(time: number, freq: number, duration: number, volume = 0.5) {
    if (!this.ctx || !this.masterGain) return;

    // Tone part
    const osc = this.ctx.createOscillator();
    const gainOsc = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(80, time + 0.08);
    osc.connect(gainOsc);
    gainOsc.connect(this.masterGain);
    gainOsc.gain.setValueAtTime(volume * 0.4, time);
    gainOsc.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    osc.start(time);
    osc.stop(time + 0.08);

    // Noise part (snare snap)
    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.setValueAtTime(1000, time);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(volume * 0.8, time);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.masterGain);

    noise.start(time);
    noise.stop(time + duration);
  }

  // White noise crash / retro drum clap
  private playNoiseDrum(time: number, duration: number, volume = 0.3) {
    if (!this.ctx || !this.masterGain) return;

    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(600, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    noise.start(time);
    noise.stop(time + duration);
  }

  // Hihat (highpass noise with rapid decay)
  private playHihat(time: number, duration: number, volume = 0.2, isOpen = false) {
    if (!this.ctx || !this.masterGain) return;

    const bufferSize = this.ctx.sampleRate * (isOpen ? 0.25 : 0.05);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(isOpen ? 8000 : 10000, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    noise.start(time);
    noise.stop(time + duration);
  }

  // --- Melodic Synthesizer Logic ---

  // Synthwave bassline: pulsing driving 16ths
  private playSynthwaveBass(step: number, time: number) {
    if (!this.ctx || !this.masterGain) return;

    // Minor chord progression in A minor: A, G, F, E (each chord for 32 steps = 2 bars)
    const prog = [55, 49, 43, 41]; // Midi notes: A1(55Hz), G1(49Hz), F1(43Hz), E1(41Hz) -> actually A1=33, let's use slightly higher bass: A2(110Hz)=110Hz, etc.
    // Let's use direct frequencies for stability
    // A2 = 110Hz, G2 = 98Hz, F2 = 87Hz, E2 = 82Hz
    const rootFreqs = [110.0, 98.0, 87.3, 82.4];
    const chordIdx = Math.floor((step % 128) / 32);
    const baseFreq = rootFreqs[chordIdx];

    // Pulsing bass rhythm: plays on steps 0, 1, 2, 3, etc (straight 8ths or 16ths)
    // Let's play pulsing 8th notes (step % 2 === 0)
    if (step % 2 === 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      
      osc.type = "sawtooth";
      
      // Add octave jump on off-beats for synthwave bounce!
      const octaveMultiplier = (step % 4 === 2) ? 2.0 : 1.0;
      osc.frequency.setValueAtTime(baseFreq * octaveMultiplier, time);
      
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(300, time);
      filter.Q.setValueAtTime(1, time);
      
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      
      gain.gain.setValueAtTime(0.25, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.15);
      
      osc.start(time);
      osc.stop(time + 0.15);
    }
  }

  // Synthwave lead melody on steps
  private playSynthwaveLead(step: number, time: number) {
    if (!this.ctx || !this.masterGain) return;

    // Simple lead notes that fit the A-minor chord progression
    // Let's define lead melody notes for each chord
    // A-minor lead chord notes: A4 (440), B4 (494), C5 (523), E5 (659), G5 (784)
    const melodyA = [440.0, 523.25, 659.25, 523.25, 783.99, 659.25, 523.25, 493.88];
    const melodyG = [392.0, 493.88, 587.33, 493.88, 783.99, 587.33, 493.88, 440.0];
    const melodyF = [349.23, 440.0, 523.25, 440.0, 659.25, 523.25, 440.0, 392.0];
    const melodyE = [329.63, 415.30, 493.88, 415.30, 659.25, 493.88, 415.30, 349.23];

    const chordIdx = Math.floor((step % 128) / 32);
    let noteFreq = 0;
    
    // Play on steps 0, 3, 6, 8, 11, 14, 16, 19, 22, 24, 27, 30 of each 32-step section
    const leadSteps = [0, 4, 8, 12, 16, 20, 24, 28];
    const stepInChord = step % 32;
    const leadIdx = leadSteps.indexOf(stepInChord);

    if (leadIdx !== -1) {
      if (chordIdx === 0) noteFreq = melodyA[leadIdx];
      else if (chordIdx === 1) noteFreq = melodyG[leadIdx];
      else if (chordIdx === 2) noteFreq = melodyF[leadIdx];
      else noteFreq = melodyE[leadIdx];

      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator(); // fat supersaw
      const gain = this.ctx.createGain();

      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(noteFreq, time);
      
      osc2.type = "sawtooth";
      osc2.frequency.setValueAtTime(noteFreq * 1.005, time); // detuned

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1200, time);

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      gain.gain.setValueAtTime(0.12, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.35);

      osc.start(time);
      osc.stop(time + 0.35);
      osc2.start(time);
      osc2.stop(time + 0.35);
    }
  }

  // Chiptune bleep arpeggios
  private playChiptuneArp(step: number, time: number) {
    if (!this.ctx || !this.masterGain) return;

    // Fast chiptune arpeggio on square wave
    // Chord progression: Am, C, G, Em (16 steps each)
    const chords = [
      [220.00, 261.63, 329.63, 440.00], // Am: A3, C4, E4, A4
      [261.63, 329.63, 392.00, 523.25], // C:  C4, E4, G4, C5
      [196.00, 246.94, 293.66, 392.00], // G:  G3, B3, D4, G4
      [164.81, 196.00, 246.94, 329.63], // Em: E3, G3, B3, E4
    ];

    const chordIdx = Math.floor((step % 64) / 16);
    const chordNotes = chords[chordIdx];
    
    // Rapid arpeggio: step % 2 === 0 or 1.
    // Let's trigger a retro bleep sound on every 4th step, but it sweeps rapidly
    if (step % 2 === 0) {
      const noteIdx = (step % 8) % chordNotes.length;
      const baseFreq = chordNotes[noteIdx];

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = "square";
      osc.frequency.setValueAtTime(baseFreq, time);
      // Fast arpeggiated sweep effect (16th note arpeggio emulator)
      osc.frequency.setValueAtTime(baseFreq * 1.5, time + 0.03);
      osc.frequency.setValueAtTime(baseFreq * 2.0, time + 0.06);

      osc.connect(gain);
      gain.connect(this.masterGain);

      gain.gain.setValueAtTime(0.1, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);

      osc.start(time);
      osc.stop(time + 0.12);
    }
  }

  // Driving sub and acid bass for Techno
  private playTechnoBass(step: number, time: number) {
    if (!this.ctx || !this.masterGain) return;

    // Driving sub bass on offbeats (step % 4 === 1 or 2 or 3)
    // 135 BPM driving techno in D minor (Frequencies: D1 = 36.7Hz, F1 = 43.7Hz)
    const rootFreqs = [73.42, 65.41, 58.27, 49.00]; // D2, C2, Bb2, G2
    const chordIdx = Math.floor((step % 64) / 16);
    const baseFreq = rootFreqs[chordIdx];

    const isBassStep = step % 4 !== 0; // Off-beat bass (driving techno rumble)

    if (isBassStep && step % 2 === 1) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(baseFreq, time);

      osc.connect(gain);
      gain.connect(this.masterGain);

      gain.gain.setValueAtTime(0.35, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.1);

      osc.start(time);
      osc.stop(time + 0.1);
    }

    // Acid synth sweep occasionally (every 16 steps, dynamic bass filter)
    if (step % 16 >= 8 && step % 2 === 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = "sawtooth";
      // play 1 octave higher
      osc.frequency.setValueAtTime(baseFreq * 2.0, time);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(100, time);
      // Sweeping frequency envelope
      filter.frequency.exponentialRampToValueAtTime(1500, time + 0.08);
      filter.Q.setValueAtTime(8, time); // resonant acid sound

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      gain.gain.setValueAtTime(0.08, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);

      osc.start(time);
      osc.stop(time + 0.12);
    }
  }

  // Soft lush pad chords for Ambient mode
  private playAmbientPads(step: number, time: number) {
    if (!this.ctx || !this.masterGain) return;

    // Trigger slow lush pad chords every 16 steps (once every 4 beats)
    if (step % 16 === 0) {
      // Lush Chord progression in F maj7 -> G6 -> Em7 -> Am9
      const chordF = [174.61, 220.00, 261.63, 329.63, 349.23]; // F3, A3, C4, E4, F4
      const chordG = [196.00, 246.94, 293.66, 392.00, 440.00]; // G3, B3, D4, G4, A4
      const chordE = [164.81, 196.00, 246.94, 329.63, 392.00]; // E3, G3, B3, E4, G4
      const chordA = [220.00, 261.63, 329.63, 440.00, 523.25]; // A3, C4, E4, A4, C5

      const progressions = [chordF, chordG, chordE, chordA];
      const progressionIdx = Math.floor((step % 64) / 16);
      const activeChord = progressions[progressionIdx];

      // Play 3 voice oscillators with soft attack and slow decay
      activeChord.forEach((freq, idx) => {
        if (!this.ctx || !this.masterGain) return;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = "sine"; // smooth sine
        osc.frequency.setValueAtTime(freq, time);

        // Add slow volume attack
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.06, time + 0.5); // 500ms attack
        gain.gain.exponentialRampToValueAtTime(0.001, time + 3.2); // 3s decay

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(time);
        osc.stop(time + 3.2);
      });
    }

    // Occasional tiny high bell-like sparkle in Ambient mode
    if (step % 8 === 4 && Math.random() > 0.5) {
      const bellFreqs = [880.0, 987.77, 1046.5, 1318.51, 1567.98]; // high bell notes
      const f = bellFreqs[Math.floor(Math.random() * bellFreqs.length)];

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(f, time);

      gain.gain.setValueAtTime(0.04, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.8);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(time);
      osc.stop(time + 0.8);
    }
  }
}
export const synthEngine = new SynthAudioEngine();
export default synthEngine;
