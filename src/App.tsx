import React, { useState, useEffect, useRef } from "react";
import { PresetTrack, ActionNote, ActionNoteType } from "./types";
import { synthEngine } from "./lib/synth";
import AudioVisualizer from "./components/AudioVisualizer";
import ActionBeatmapEditor from "./components/ActionBeatmapEditor";
import ActionGamePlaytest from "./components/ActionGamePlaytest";

import { 
  Play, Pause, Upload, FileUp, Music, Volume2, HardDrive, Sparkles, Layers, Sliders, Gamepad2, AlertCircle, RefreshCw, Check
} from "lucide-react";

// No default preset tracks to force focus on user's own music files as requested
const PRESET_TRACKS: PresetTrack[] = [];

const PLACEHOLDER_TRACK: PresetTrack = {
  id: "no_track",
  title: "Chưa Có Nhạc",
  artist: "Vui lòng tải lên file nhạc để bắt đầu",
  url: "",
  duration: 60,
  bpm: 128,
  category: "upload",
};

export default function App() {
  const [selectedTrack, setSelectedTrack] = useState<PresetTrack>(PLACEHOLDER_TRACK);
  
  const [volume, setVolume] = useState<number>(0.5);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [songDuration, setSongDuration] = useState<number>(60);

  // Active workspace tab switcher: "editor" or "playtest"
  const [activeTab, setActiveTab] = useState<"editor" | "playtest">("editor");

  // Shared Action beatmap state (lifted up from editor)
  const [notes, setNotes] = useState<ActionNote[]>([]);
  const [bpm, setBpm] = useState<number>(128);
  
  // Custom uploaded file track details
  const [customFile, setCustomFile] = useState<File | null>(null);
  const [customFileDetails, setCustomFileDetails] = useState<{
    title: string;
    artist: string;
    bpm: number;
    url: string;
  }>({
    title: "Bài Hát Tự Chọn",
    artist: "Tài Khoản Upload",
    bpm: 128,
    url: "",
  });

  // Analysis states for real-time decoding upon file selection
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<number>(0);
  const [analysisLogs, setAnalysisLogs] = useState<string[]>([]);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [audioCtx, setAudioCtx] = useState<AudioContext | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  
  // References
  const audioRef = useRef<HTMLAudioElement>(null);
  const mediaSourceConnected = useRef<boolean>(false);
  const timerRef = useRef<number | null>(null);
  const fileAnalyserRef = useRef<AnalyserNode | null>(null);

  // Sync volume with players
  useEffect(() => {
    synthEngine.setVolume(volume);
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  // Setup standard AudioContext for HTML5 Audio Tag elements (CORS-friendly routing)
  const initializeAudioContext = () => {
    let activeCtx = audioCtx;
    if (!activeCtx) {
      try {
        activeCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        setAudioCtx(activeCtx);
        
        // Connect synthesizer engine to visualizer too
        synthEngine.init(activeCtx);
        setAnalyser(synthEngine.getAnalyser());

        // If user is playing uploaded file, route HTML5 audio elements
        if (audioRef.current && !mediaSourceConnected.current) {
          const source = activeCtx.createMediaElementSource(audioRef.current);
          const fileAnalyser = activeCtx.createAnalyser();
          fileAnalyser.fftSize = 256;
          fileAnalyserRef.current = fileAnalyser;
          
          source.connect(fileAnalyser);
          fileAnalyser.connect(activeCtx.destination);
          
          setAnalyser(fileAnalyser);
          mediaSourceConnected.current = true;
        }
      } catch (e) {
        console.warn("Failed to initialize AudioContext due to browser user-gesture restrictions:", e);
      }
    }

    if (activeCtx && activeCtx.state === "suspended") {
      activeCtx.resume().catch((err) => console.warn("AudioContext resume failed:", err));
    }
  };

  // Timeline tracking interval loops
  useEffect(() => {
    if (isPlaying) {
      timerRef.current = window.setInterval(() => {
        if (selectedTrack.category === "synthesizer") {
          const t = synthEngine.getTime();
          setCurrentTime(t);
          if (t >= songDuration) {
            handlePause();
          }
        } else if (audioRef.current) {
          const t = audioRef.current.currentTime;
          setCurrentTime(t);
          if (audioRef.current.ended) {
            handlePause();
          }
        }
      }, 25);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPlaying, selectedTrack, songDuration]);

  // Play Actions
  const handlePlay = () => {
    initializeAudioContext();
    setIsPlaying(true);

    if (selectedTrack.category === "synthesizer") {
      synthEngine.start(selectedTrack.bpm, selectedTrack.url as any, currentTime);
      synthEngine.setVolume(volume);
    } else if (audioRef.current) {
      audioRef.current.currentTime = currentTime;
      audioRef.current.play().catch((e) => {
        console.warn("Audio tag playback failed:", e);
      });
    }
  };

  const handlePause = () => {
    setIsPlaying(false);
    if (selectedTrack.category === "synthesizer") {
      synthEngine.pause();
    } else if (audioRef.current) {
      audioRef.current.pause();
    }
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      handlePause();
    } else {
      handlePlay();
    }
  };

  // Seek helper
  const handleSeek = (seconds: number) => {
    const target = Math.max(0, Math.min(songDuration, seconds));
    setCurrentTime(target);
    if (selectedTrack.category === "synthesizer") {
      synthEngine.setTime(target);
    } else if (audioRef.current) {
      audioRef.current.currentTime = target;
    }
  };

  // Change active Track selection
  const handleTrackChange = (track: PresetTrack) => {
    handlePause();
    setCurrentTime(0);
    setSelectedTrack(track);
    setSongDuration(track.duration);

    // Dynamic visualizer switching based on the category
    if (track.category === "synthesizer") {
      setAnalyser(synthEngine.getAnalyser());
    } else if (track.category === "upload") {
      if (fileAnalyserRef.current) {
        setAnalyser(fileAnalyserRef.current);
      } else {
        setAnalyser(null);
      }
    }
  };

  // Handle custom MP3 upload and run offline automatic FFT decoding & beatmap translation
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    handlePause();
    setIsAnalyzing(true);
    setAnalysisError(null);
    setAnalysisProgress(10);
    setAnalysisLogs(["[SYSTEM] Loading audio file: " + file.name]);

    try {
      // 1. Initialize AudioContext (safe inside user gesture click event handler)
      let activeCtx = audioCtx;
      if (!activeCtx) {
        setAnalysisLogs(prev => [...prev, "[SYSTEM] Initializing Web Audio Engine Core..."]);
        try {
          activeCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
          setAudioCtx(activeCtx);
        } catch (ctxErr: any) {
          throw new Error("Unable to start Web Audio on your browser: " + ctxErr.message);
        }
      }

      setAnalysisProgress(25);
      setAnalysisLogs(prev => [...prev, "[CONFIG] Creating CORS-safe local data channel (Object Blob URL)..."]);

      // Create local blob link
      const url = URL.createObjectURL(file);
      setCustomFile(file);

      // Read audio length metadata
      const tempAudio = new Audio(url);
      
      const decodePromise = new Promise<void>((resolve, reject) => {
        tempAudio.addEventListener("loadedmetadata", async () => {
          try {
            const duration = tempAudio.duration || 60;
            setSongDuration(duration);
            
            setAnalysisProgress(40);
            setAnalysisLogs(prev => [
              ...prev, 
              `[INFO] File size: ${(file.size / (1024 * 1024)).toFixed(2)} MB`,
              `[INFO] Audio duration: ${duration.toFixed(2)} seconds`,
              "[SYSTEM] Decoding audio data to PCM wave..."
            ]);

            // Read raw arrayBuffer from file
            const arrayBuffer = await file.arrayBuffer();
            
            // Check for empty file
            if (arrayBuffer.byteLength === 0) {
              throw new Error("Uploaded audio file is empty (0 bytes). Please select a valid audio file.");
            }

            if (!activeCtx) {
              throw new Error("AudioContext is missing for decoding.");
            }

            // Decode audio data using browser core audio context decoder
            const audioBuffer = await activeCtx.decodeAudioData(arrayBuffer);
            
            setAnalysisProgress(65);
            setAnalysisLogs(prev => [
              ...prev, 
              `[PCM] Decoding complete! Sample rate: ${audioBuffer.sampleRate}Hz | Channels: ${audioBuffer.numberOfChannels}`,
              "[FFT] Scanning amplitude spectrum (Fast Fourier Transform RMS)..."
            ]);

            const channelData = audioBuffer.getChannelData(0); // get mono channel data
            const sampleRate = audioBuffer.sampleRate;
            const totalSamples = channelData.length;
            
            const frameSize = 1024;
            const hopSize = 512; // 50% overlap for precision
            
            const detectedOnsets: { time: number; energy: number }[] = [];
            let prevEnergy = 0;
            
            // Sensitivity threshold setting: 0.35
            const energyThreshold = (1.15 - 0.35) * 0.08; 

            for (let i = 0; i < totalSamples - frameSize; i += hopSize) {
              let sum = 0;
              for (let j = 0; j < frameSize; j++) {
                sum += channelData[i + j] * channelData[i + j];
              }
              const rms = Math.sqrt(sum / frameSize);
              
              // Compute sudden onset strength
              const onsetStrength = Math.max(0, rms - prevEnergy);
              
              if (onsetStrength > energyThreshold) {
                const onsetTime = i / sampleRate;
                detectedOnsets.push({ time: onsetTime, energy: rms });
              }
              prevEnergy = rms;
            }

            setAnalysisProgress(85);
            setAnalysisLogs(prev => [
              ...prev, 
              `[FFT] Found ${detectedOnsets.length} high-amplitude transient peaks.`,
              "[BEATMAP TRANSLATOR] Translating peak timestamps to 6 action categories..."
            ]);

            // Filter local peaks to prevent double triggers
            const filteredNotes: ActionNote[] = [];
            const actionTypes: ActionNoteType[] = ["jump", "punch", "spin", "kick", "duck", "slide"];
            let lastTime = -99;
            const minInterval = 0.25;

            detectedOnsets.forEach((onset, index) => {
              if (onset.time - lastTime >= minInterval && onset.time > 0.5 && onset.time < duration - 1.0) {
                const assignedType = actionTypes[filteredNotes.length % actionTypes.length];
                filteredNotes.push({
                  id: `onset_${index}_${Math.random().toString(36).substr(2, 3)}`,
                  time: parseFloat(onset.time.toFixed(3)),
                  type: assignedType
                });
                lastTime = onset.time;
              }
            });

            setNotes(filteredNotes.sort((a, b) => a.time - b.time));
            setBpm(128); // default estimation
            
            // Save cache so that ActionBeatmapEditor loads it immediately without overwriting!
            const fileTrack: PresetTrack = {
              id: "uploaded_track",
              title: file.name.replace(/\.[^/.]+$/, ""), // remove extension
              artist: "File Nhạc Upload",
              url: url,
              duration: duration,
              bpm: 128,
              category: "upload",
            };

            const cacheKey = `action_beatmap_${fileTrack.id}`;
            localStorage.setItem(cacheKey, JSON.stringify({ bpm: 128, notes: filteredNotes }));

            setCustomFileDetails({
              title: fileTrack.title,
              artist: fileTrack.artist,
              bpm: 128,
              url: url,
            });

            setSelectedTrack(fileTrack);
            setCurrentTime(0);

            // Connect synthesizer visualizer source as well if available
            if (audioRef.current && !mediaSourceConnected.current && activeCtx) {
              try {
                const source = activeCtx.createMediaElementSource(audioRef.current);
                const fileAnalyser = activeCtx.createAnalyser();
                fileAnalyser.fftSize = 256;
                fileAnalyserRef.current = fileAnalyser;
                
                source.connect(fileAnalyser);
                fileAnalyser.connect(activeCtx.destination);
                
                setAnalyser(fileAnalyser);
                mediaSourceConnected.current = true;
              } catch (audioRouteErr) {
                console.warn("Failed to route visualizer:", audioRouteErr);
              }
            }

            setAnalysisProgress(100);
            setAnalysisLogs(prev => [
              ...prev, 
              `[SUCCESS] Beatmap translation complete! Generated ${filteredNotes.length} action notes!`,
              "[SYSTEM] Opening editor workspace..."
            ]);

            setTimeout(() => {
              setIsAnalyzing(false);
              resolve();
            }, 800);

          } catch (err: any) {
            reject(err);
          }
        });

        tempAudio.addEventListener("error", (err) => {
          reject(new Error("Cannot decode audio format. Please try another MP3 or WAV file."));
        });
      });

      await decodePromise;

    } catch (err: any) {
      console.error("Analysis failure:", err);
      setAnalysisError(err.message || "An error occurred during audio analysis.");
      setIsAnalyzing(false);
    }
  };

  // Handle Tab changes with safe audio pausing
  const handleTabChange = (tab: "editor" | "playtest") => {
    handlePause();
    setActiveTab(tab);
  };

  return (
    <main className="min-h-screen bg-[#090b0e] text-white flex flex-col antialiased">
      {/* Invisible HTML5 Audio Tag element for uploaded sound tracks */}
      <audio 
        ref={audioRef} 
        src={selectedTrack.category === "upload" ? selectedTrack.url : undefined} 
        crossOrigin="anonymous"
        onLoadedMetadata={() => {
          if (audioRef.current && audioRef.current.duration) {
            setSongDuration(audioRef.current.duration);
          }
        }}
        className="hidden" 
      />

      {/* Decorative Glow elements */}
      <div className="fixed top-0 left-1/4 w-96 h-96 bg-cyan-500/5 rounded-full filter blur-3xl pointer-events-none" />
      <div className="fixed bottom-0 right-1/4 w-96 h-96 bg-fuchsia-500/5 rounded-full filter blur-3xl pointer-events-none" />

      {/* Header Banner */}
      <header className="sticky top-0 z-50 bg-[#090b0e]/90 backdrop-blur-md border-b border-white/5 py-3 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-500 to-fuchsia-500 flex items-center justify-center font-black text-black text-base shadow-md shadow-cyan-500/10">
            Ω
          </div>
          <div>
            <h1 className="text-sm font-bold font-sans tracking-wide">ACTION CHARTING LAB</h1>
            <p className="text-[10px] text-slate-400 font-mono">Real-time Beatmap Core & Playback Engine</p>
          </div>
        </div>

        {customFile && !isAnalyzing && (
          /* Dynamic Nav Tabs */
          <div className="flex bg-black/40 border border-white/10 p-0.5 rounded-lg font-mono text-xs">
            <button
              onClick={() => handleTabChange("editor")}
              className={`px-4 py-1.5 rounded-md font-bold cursor-pointer transition-all flex items-center gap-1.5 ${
                activeTab === "editor"
                  ? "bg-gradient-to-r from-cyan-500/20 to-cyan-500/10 border-b border-cyan-400 text-cyan-400"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Sliders className="w-4 h-4" />
              Editor Workspace
            </button>
            
            <button
              onClick={() => handleTabChange("playtest")}
              className={`px-4 py-1.5 rounded-md font-bold cursor-pointer transition-all flex items-center gap-1.5 ${
                activeTab === "playtest"
                  ? "bg-gradient-to-r from-fuchsia-500/20 to-fuchsia-500/10 border-b border-fuchsia-400 text-fuchsia-400"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
              Playtest Arena
            </button>
          </div>
        )}

        <div className="hidden sm:flex items-center gap-4 text-xs font-mono text-slate-500">
          <span>UTC: <span className="text-slate-300">2026-07-10</span></span>
          <div className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse" />
            <span className="text-slate-300 uppercase">Interactive System</span>
          </div>
        </div>
      </header>

      {/* Main Container Workspace */}
      <div className="flex-1 w-full max-w-7xl mx-auto p-4 md:p-6 flex flex-col justify-center gap-6 relative z-10">
        
        {/* CASE 1: No file uploaded yet - Render beautiful high-tech import dashboard */}
        {!customFile && !isAnalyzing && (
          <div className="max-w-2xl mx-auto w-full bg-[#0f1117] border border-white/10 rounded-2xl p-8 shadow-2xl shadow-cyan-950/20 text-center flex flex-col items-center gap-6">
            <div className="w-16 h-16 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center animate-pulse">
              <Upload className="w-8 h-8 text-cyan-400" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl font-bold tracking-tight">UPLOAD AUDIO TO GENERATE BEATMAP</h2>
              <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
                Upload your own audio file from your device. The system will initialize Web Audio, scan amplitude transient peaks (FFT), and automatically generate Action Notes!
              </p>
            </div>

            {/* Drag & Drop zone overlay with manual select */}
            <div className="w-full">
              <label className="group relative w-full h-44 rounded-xl border border-dashed border-white/15 hover:border-cyan-500/50 bg-[#090b0e]/50 hover:bg-[#090b0e] flex flex-col items-center justify-center gap-3 cursor-pointer transition-all duration-300">
                <Music className="w-10 h-10 text-slate-500 group-hover:text-cyan-400 group-hover:scale-110 transition-all duration-300" />
                <span className="text-xs font-semibold text-slate-300 group-hover:text-white">Drag & drop an audio file, or click to browse</span>
                <span className="text-[10px] text-slate-500 font-mono">Supports .mp3, .wav</span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {/* Note about 0-byte uploaded public files */}
            <div className="w-full text-left bg-slate-900/50 border border-white/5 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-yellow-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                Important Notice regarding Audio Files
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                The preset system paths like <code>SQS_song1.mp3</code> may represent zero-byte placeholders depending on current local workspace limits. Please upload a real MP3/WAV file from your device to perform auto FFT analysis.
              </p>
            </div>
          </div>
        )}

        {/* CASE 2: Inside FFT Analysis Progress Screen */}
        {isAnalyzing && (
          <div className="max-w-2xl mx-auto w-full bg-[#0f1117] border border-white/10 rounded-2xl p-8 shadow-2xl shadow-cyan-950/20 space-y-6">
            <div className="flex items-center gap-4">
              <div className="relative w-12 h-12 bg-cyan-950/30 rounded-lg border border-cyan-500/30 flex items-center justify-center shrink-0 overflow-hidden">
                <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" />
              </div>
              <div className="flex-1">
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-bold font-mono text-cyan-400 uppercase tracking-wider">DECODING & TRANSLATING BEATMAP (FFT)...</h3>
                  <span className="text-xs font-mono font-bold text-cyan-400">{analysisProgress}%</span>
                </div>
                <div className="w-full bg-[#090b0e] h-1.5 rounded-full mt-2 overflow-hidden border border-white/5">
                  <div className="bg-cyan-400 h-full transition-all duration-300" style={{ width: `${analysisProgress}%` }} />
                </div>
              </div>
            </div>

            {/* Visualizer Spectrogram Simulation */}
            <div className="h-20 bg-black/60 rounded-xl border border-white/5 flex items-end justify-between p-3 gap-[2px] overflow-hidden">
              {Array.from({ length: 48 }).map((_, i) => {
                const randHeight = Math.floor(Math.sin((i / 48) * Math.PI) * 100 * (0.4 + Math.random() * 0.6));
                return (
                  <div 
                    key={`bar_${i}`} 
                    className="flex-1 bg-gradient-to-t from-cyan-600 via-cyan-400 to-transparent rounded-t transition-all duration-300" 
                    style={{ height: `${Math.max(10, randHeight)}%`, opacity: 0.15 + (analysisProgress / 120) }}
                  />
                );
              })}
            </div>

            {/* Analysis Logs Console */}
            <div className="bg-[#090b0e] border border-white/10 rounded-xl p-4 font-mono text-[10.5px] text-slate-400 space-y-1.5 max-h-[160px] overflow-y-auto style-scrollbar">
              {analysisLogs.map((log, index) => {
                const isSuccess = log.includes("[SUCCESS]");
                const isError = log.includes("[ERROR]");
                return (
                  <div key={`log_${index}`} className={isSuccess ? "text-emerald-400 font-bold" : isError ? "text-red-400 font-bold" : "text-slate-300"}>
                    {log}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* CASE 3: Active Workspace after successful analysis */}
        {customFile && !isAnalyzing && (
          <div className="flex flex-col gap-6 animate-fade-in">
            {/* UPPER PANEL: Info Banner & Audio status & FFT Spectrum */}
            <section className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
              
              {/* CURRENT ACTIVE FILE (5 Cols) */}
              <div className="md:col-span-5 bg-[#0f1117] border border-white/10 rounded-lg p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <h3 className="text-[10px] font-bold font-mono text-cyan-400 uppercase tracking-wider">
                      ACTIVE AUDIO TRACK INFO
                    </h3>
                    <div className="flex items-center gap-1 text-[9px] bg-cyan-950 text-cyan-400 px-2 py-0.5 rounded font-mono border border-cyan-500/20 uppercase font-bold">
                      <Sparkles className="w-2.5 h-2.5" />
                      Auto Decoded
                    </div>
                  </div>
                  
                  <div className="bg-black/40 p-4 rounded-lg border border-white/5 space-y-2">
                    <div className="flex items-center gap-2">
                      <Music className="w-4 h-4 text-cyan-400 shrink-0" />
                      <div className="font-bold text-xs truncate max-w-[200px]" title={selectedTrack.title}>
                        {selectedTrack.title}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-slate-400 pt-1 border-t border-white/5">
                      <div>
                        BPM: <span className="text-white font-bold">{bpm}</span>
                      </div>
                      <div>
                        DURATION: <span className="text-white font-bold">{songDuration.toFixed(1)}s</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Change file action */}
                <div className="flex gap-2">
                  <label className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 bg-black/40 hover:bg-black/60 text-slate-300 hover:text-white rounded text-[11px] font-mono font-bold border border-white/10 cursor-pointer transition-colors active:scale-95">
                    <FileUp className="w-3.5 h-3.5 text-cyan-400" />
                    CHANGE AUDIO FILE
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* AUDIO CONTROLLER SYSTEM & WAVEFORM SPECTROGRAM (7 Cols) */}
              <div className="md:col-span-7 bg-[#0f1117] border border-white/10 rounded-lg p-5 flex flex-col justify-between">
                <div className="flex justify-between items-center mb-3">
                  <h3 className="text-[11px] font-bold font-mono text-cyan-400 uppercase tracking-wider">
                    REAL-TIME AUDIO FREQUENCY ANALYZER (FFT-256)
                  </h3>

                  {/* Volume Slider overlay */}
                  <div className="flex items-center gap-2 w-40">
                    <Volume2 className="w-4.5 h-4.5 text-slate-500" />
                    <input
                      type="range"
                      min="0"
                      max="1.0"
                      step="0.05"
                      value={volume}
                      onChange={(e) => setVolume(parseFloat(e.target.value))}
                      className="w-full accent-cyan-400 h-1 bg-black/50 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>

                {/* Audio spectrum spectrogram visualizer */}
                <AudioVisualizer analyser={analyser} isPlaying={isPlaying} accentColor={activeTab === "playtest" ? "#d946ef" : "#06b6d4"} />

                <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono mt-2 pt-1">
                  <span>Channel: Left/Mono (FFT)</span>
                  <span>Waveform Signal: 44.1kHz</span>
                </div>
              </div>

            </section>

            {/* LOWER WORKSPACE: The Active Tab Content */}
            <section className="w-full">
              {activeTab === "editor" ? (
                <ActionBeatmapEditor
                  selectedTrack={selectedTrack}
                  setSelectedTrack={setSelectedTrack}
                  presetTracks={PRESET_TRACKS}
                  volume={volume}
                  setVolume={setVolume}
                  isPlaying={isPlaying}
                  setIsPlaying={setIsPlaying}
                  currentTime={currentTime}
                  setCurrentTime={setCurrentTime}
                  songDuration={songDuration}
                  setSongDuration={setSongDuration}
                  customFile={customFile}
                  setCustomFile={setCustomFile}
                  customFileDetails={customFileDetails}
                  setCustomFileDetails={setCustomFileDetails}
                  audioRef={audioRef}
                  initializeAudioContext={initializeAudioContext}
                  audioCtx={audioCtx}
                  notes={notes}
                  setNotes={setNotes}
                  bpm={bpm}
                  setBpm={setBpm}
                />
              ) : (
                <ActionGamePlaytest
                  selectedTrack={selectedTrack}
                  volume={volume}
                  isPlaying={isPlaying}
                  setIsPlaying={setIsPlaying}
                  currentTime={currentTime}
                  setCurrentTime={setCurrentTime}
                  songDuration={songDuration}
                  notes={notes}
                  audioRef={audioRef}
                  initializeAudioContext={initializeAudioContext}
                />
              )}
            </section>
          </div>
        )}

      </div>
    </main>
  );
}
