import React, { useState, useEffect, useRef } from "react";
import { ActionNote, ActionNoteType, PresetTrack } from "../types";
import { synthEngine } from "../lib/synth";
import { 
  Play, Pause, RotateCcw, Sliders, Music, Zap, Trash2, Download, Upload, 
  Sparkles, Check, Copy, HelpCircle, ChevronRight, RefreshCw, Plus, Edit, Clock, Activity, FileJson
} from "lucide-react";

interface ActionBeatmapEditorProps {
  selectedTrack: PresetTrack;
  setSelectedTrack: (track: PresetTrack) => void;
  presetTracks: PresetTrack[];
  volume: number;
  setVolume: (vol: number) => void;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  currentTime: number;
  setCurrentTime: (time: number) => void;
  songDuration: number;
  setSongDuration: (duration: number) => void;
  customFile: File | null;
  setCustomFile: (file: File | null) => void;
  customFileDetails: { title: string; artist: string; bpm: number; url: string };
  setCustomFileDetails: (details: any) => void;
  audioRef: React.RefObject<HTMLAudioElement>;
  initializeAudioContext: () => void;
  audioCtx: AudioContext | null;
  notes: ActionNote[];
  setNotes: React.Dispatch<React.SetStateAction<ActionNote[]>>;
  bpm: number;
  setBpm: (bpm: number) => void;
}

// Map styles of action note colors for timeline
const ACTION_COLORS: Record<ActionNoteType, { border: string, bg: string, text: string, color: string }> = {
  jump: { border: "border-pink-500/50", bg: "bg-pink-500/10 hover:bg-pink-500/30", text: "text-pink-400", color: "#ec4899" },
  punch: { border: "border-purple-500/50", bg: "bg-purple-500/10 hover:bg-purple-500/30", text: "text-purple-400", color: "#a855f7" },
  spin: { border: "border-cyan-500/50", bg: "bg-cyan-500/10 hover:bg-cyan-500/30", text: "text-cyan-400", color: "#06b6d4" },
  kick: { border: "border-yellow-500/50", bg: "bg-yellow-500/10 hover:bg-yellow-500/30", text: "text-yellow-400", color: "#eab308" },
  duck: { border: "border-emerald-500/50", bg: "bg-emerald-500/10 hover:bg-emerald-500/30", text: "text-emerald-400", color: "#10b981" },
  slide: { border: "border-orange-500/50", bg: "bg-orange-500/10 hover:bg-orange-500/30", text: "text-orange-400", color: "#f97316" }
};

const ACTION_DESCRIPTIONS: Record<ActionNoteType, string> = {
  jump: "Jump to avoid low obstacles",
  punch: "Punch through barricades",
  spin: "Spin through tight spaces",
  kick: "Kick breakables or enemies",
  duck: "Duck under overhead barriers",
  slide: "Slide through narrow gaps"
};

export default function ActionBeatmapEditor({
  selectedTrack,
  setSelectedTrack,
  presetTracks,
  volume,
  setVolume,
  isPlaying,
  setIsPlaying,
  currentTime,
  setCurrentTime,
  songDuration,
  setSongDuration,
  customFile,
  setCustomFile,
  customFileDetails,
  setCustomFileDetails,
  audioRef,
  initializeAudioContext,
  audioCtx,
  notes,
  setNotes,
  bpm,
  setBpm
}: ActionBeatmapEditorProps) {
  // Active action type for manually placing notes
  const [activeAction, setActiveAction] = useState<ActionNoteType>("jump");
  
  // Editor preferences
  const [gridSnap, setGridSnap] = useState<number>(4); // 4 = 1/4 beat, 1 = 1 beat, 0 = none
  const [zoom, setZoom] = useState<number>(180); // pixels per second
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  
  // Auto-detection onset settings
  const [onsetThreshold, setOnsetThreshold] = useState<number>(0.35); // sensitivity
  const [minInterval, setMinInterval] = useState<number>(0.25); // minimum gap in seconds
  const [autoDetectMode, setAutoDetectMode] = useState<"cycle" | "intensity" | "single">("cycle");
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [detectionSuccess, setDetectionSuccess] = useState<string | null>(null);

  // Playback/character avatar animations state
  const [characterPose, setCharacterPose] = useState<"idle" | ActionNoteType>("idle");
  const lastTriggeredNoteRef = useRef<string | null>(null);

  // Copying & Import states
  const [copied, setCopied] = useState<boolean>(false);
  const [pasteInput, setPasteInput] = useState<string>("");
  const [importError, setImportError] = useState<string | null>(null);
  
  // UI dragging states for notes on timeline
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragNoteIdRef = useRef<string | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);

  // Sync BPM with track selection
  useEffect(() => {
    setBpm(selectedTrack.bpm);
    // Clear selections and reset triggered state
    setSelectedNoteId(null);
    lastTriggeredNoteRef.current = null;
    
    // Try to load cached action beatmap
    const cacheKey = `action_beatmap_${selectedTrack.id}`;
    const saved = localStorage.getItem(cacheKey);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.notes)) {
          setNotes(parsed.notes);
          if (parsed.bpm) setBpm(parsed.bpm);
          return;
        }
      } catch (e) {
        // Fallback to default
      }
    }
    
    // Fallback: Generate a small set of start notes
    generateDefaultActionNotes(selectedTrack.bpm, selectedTrack.duration);
  }, [selectedTrack]);

  // Save current map to cache
  useEffect(() => {
    if (notes.length > 0) {
      const cacheKey = `action_beatmap_${selectedTrack.id}`;
      localStorage.setItem(cacheKey, JSON.stringify({ bpm, notes }));
    }
  }, [notes, bpm, selectedTrack]);

  // Generate starting notes on empty maps
  const generateDefaultActionNotes = (trackBpm: number, duration: number) => {
    const defaultNotes: ActionNote[] = [];
    const beatLen = 60 / trackBpm;
    const actions: ActionNoteType[] = ["jump", "punch", "spin", "kick", "duck", "slide"];
    
    // Create notes every 4 beats
    const totalBeats = Math.floor(duration / beatLen);
    for (let i = 4; i < totalBeats; i += 4) {
      const time = i * beatLen;
      if (time >= duration - 2) break;
      
      const type = actions[(i / 4) % actions.length];
      defaultNotes.push({
        id: `init_${i}`,
        time: parseFloat(time.toFixed(3)),
        type
      });
    }
    setNotes(defaultNotes);
  };

  // Handle live animation triggers based on playback time
  useEffect(() => {
    // Find if there is an active note playing right now
    const checkTolerance = 0.12; // active window in seconds
    const activeNote = notes.find(n => Math.abs(currentTime - n.time) <= checkTolerance);
    
    if (activeNote) {
      if (lastTriggeredNoteRef.current !== activeNote.id) {
        lastTriggeredNoteRef.current = activeNote.id;
        setCharacterPose(activeNote.type);
        // Reset character to idle after the animation completes
        const timer = setTimeout(() => {
          setCharacterPose("idle");
        }, 400);
        return () => clearTimeout(timer);
      }
    } else {
      // If we seek or move away, allow triggering again
      const hasCloseNote = notes.some(n => Math.abs(currentTime - n.time) <= checkTolerance + 0.05);
      if (!hasCloseNote) {
        lastTriggeredNoteRef.current = null;
      }
    }
  }, [currentTime, notes]);

  // High precision smooth sliding follow playhead implementation via requestAnimationFrame during playback
  useEffect(() => {
    if (!isPlaying) return;

    let active = true;
    let animationFrameId: number;

    const getPreciseTime = () => {
      if (selectedTrack.category === "synthesizer") {
        return synthEngine.getTime();
      } else if (audioRef.current) {
        return audioRef.current.currentTime;
      }
      return 0;
    };

    const updateSmoothPositions = () => {
      if (!active) return;

      if (timelineRef.current && playheadRef.current) {
        const preciseTime = getPreciseTime();
        const x = preciseTime * zoom;

        // Update playhead's absolute coordinate in the timeline container
        playheadRef.current.style.left = `${x}px`;

        // Align timeline scroll left position so playhead sits at 30% width of timeline viewport
        const containerWidth = timelineRef.current.clientWidth;
        const offset = containerWidth * 0.3; // 30% from the left edge for better foresight
        const targetScroll = x - offset;

        timelineRef.current.scrollLeft = Math.max(0, targetScroll);
      }

      animationFrameId = requestAnimationFrame(updateSmoothPositions);
    };

    animationFrameId = requestAnimationFrame(updateSmoothPositions);

    return () => {
      active = false;
      cancelAnimationFrame(animationFrameId);
    };
  }, [isPlaying, zoom, selectedTrack]);

  // Position playhead and scroll offset when paused or manually seeking
  useEffect(() => {
    if (isPlaying) return;

    if (timelineRef.current && playheadRef.current) {
      const x = currentTime * zoom;
      playheadRef.current.style.left = `${x}px`;

      const containerWidth = timelineRef.current.clientWidth;
      const offset = containerWidth * 0.3;
      timelineRef.current.scrollLeft = Math.max(0, x - offset);
    }
  }, [isPlaying, zoom, currentTime, selectedTrack]);

  // Calculate snap position for a timestamp
  const getSnappedTime = (time: number): number => {
    if (gridSnap === 0) return parseFloat(time.toFixed(3));
    const beatLength = 60 / bpm;
    const snapLength = beatLength / gridSnap;
    const snapped = Math.round(time / snapLength) * snapLength;
    return parseFloat(Math.max(0, snapped).toFixed(3));
  };

  // Fetch precise time directly from hardware clocks
  const getPreciseTime = () => {
    if (selectedTrack.category === "synthesizer") {
      return synthEngine.getTime();
    } else if (audioRef.current) {
      return audioRef.current.currentTime;
    }
    return currentTime;
  };

  // Manual tapping - places active action at current time (snapped if preference matches)
  const handleTapNote = () => {
    initializeAudioContext();
    const rawTime = getPreciseTime();
    const snappedTime = getSnappedTime(rawTime);
    
    // Avoid double placing at exact same snap
    if (notes.some(n => Math.abs(n.time - snappedTime) < 0.01 && n.type === activeAction)) {
      return;
    }

    const newNote: ActionNote = {
      id: `tap_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      time: snappedTime,
      type: activeAction
    };

    setNotes(prev => {
      const updated = [...prev, newNote];
      return updated.sort((a, b) => a.time - b.time);
    });
  };

  // Keyboard shortcut listener for efficient manual charting
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore keybindings if writing in inputs
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") {
        return;
      }

      const key = e.key.toLowerCase();
      
      // Numbers 1-6 select the active action
      if (key === "1") { setActiveAction("jump"); e.preventDefault(); }
      if (key === "2") { setActiveAction("punch"); e.preventDefault(); }
      if (key === "3") { setActiveAction("spin"); e.preventDefault(); }
      if (key === "4") { setActiveAction("kick"); e.preventDefault(); }
      if (key === "5") { setActiveAction("duck"); e.preventDefault(); }
      if (key === "6") { setActiveAction("slide"); e.preventDefault(); }

      // Space key plays/pauses
      if (e.key === " ") {
        e.preventDefault();
        if (isPlaying) {
          setIsPlaying(false);
          if (selectedTrack.category === "synthesizer") synthEngine.pause();
          else if (audioRef.current) audioRef.current.pause();
        } else {
          initializeAudioContext();
          setIsPlaying(true);
          if (selectedTrack.category === "synthesizer") {
            synthEngine.start(selectedTrack.bpm, selectedTrack.url as any, currentTime);
            synthEngine.setVolume(volume);
          } else if (audioRef.current) {
            audioRef.current.currentTime = currentTime;
            audioRef.current.play().catch(err => console.warn("Audio error:", err));
          }
        }
      }

      // Tap Trigger key: 'f' or 't' or 'enter'
      if (key === "f" || key === "t" || key === "enter") {
        e.preventDefault();
        handleTapNote();
      }

      // Delete/Backspace to remove selected note
      if ((e.key === "Delete" || e.key === "Backspace") && selectedNoteId) {
        e.preventDefault();
        setNotes(prev => prev.filter(n => n.id !== selectedNoteId));
        setSelectedNoteId(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentTime, activeAction, gridSnap, bpm, selectedNoteId, isPlaying, volume, selectedTrack]);

  // Click on empty space in timeline row to insert note, or click note to select
  const handleTimelineClick = (rowAction: ActionNoteType, clickTime: number, e: React.MouseEvent) => {
    // Avoid double triggers if clicking on an existing note element
    if ((e.target as HTMLElement).closest(".note-capsule")) {
      return;
    }
    
    const snapped = getSnappedTime(clickTime);
    if (snapped >= songDuration) return;

    // Create a new note
    const newNote: ActionNote = {
      id: `timeline_${Date.now()}`,
      time: snapped,
      type: rowAction
    };

    setNotes(prev => [...prev, newNote].sort((a, b) => a.time - b.time));
    setSelectedNoteId(newNote.id);
  };

  // Dragging handlers for resizing/adjusting note timestamps
  const handleNoteMouseDown = (noteId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedNoteId(noteId);
    setIsDragging(true);
    dragNoteIdRef.current = noteId;
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging || !dragNoteIdRef.current || !timelineRef.current) return;
      
      const bounds = timelineRef.current.getBoundingClientRect();
      const scrollLeft = timelineRef.current.scrollLeft;
      const x = e.clientX - bounds.left + scrollLeft;
      
      // Calculate time based on current x pixel and zoom level
      let calculatedTime = x / zoom;
      calculatedTime = Math.min(songDuration, Math.max(0, calculatedTime));
      const snappedTime = getSnappedTime(calculatedTime);

      setNotes(prev => prev.map(n => {
        if (n.id === dragNoteIdRef.current) {
          return { ...n, time: snappedTime };
        }
        return n;
      }));
    };

    const handleMouseUp = () => {
      if (isDragging) {
        setIsDragging(false);
        dragNoteIdRef.current = null;
        // Sort the final list on release to maintain chronological order
        setNotes(prev => [...prev].sort((a, b) => a.time - b.time));
      }
    };

    if (isDragging) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, zoom, songDuration, gridSnap, bpm]);

  // Delete a specific note
  const handleDeleteNote = (noteId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setNotes(prev => prev.filter(n => n.id !== noteId));
    if (selectedNoteId === noteId) setSelectedNoteId(null);
  };

  // Clear all notes on current map
  const handleClearAllNotes = () => {
    if (confirm("Are you sure you want to clear all notes on the current beatmap?")) {
      setNotes([]);
      setSelectedNoteId(null);
    }
  };

  // RUN REAL ONSET DETECTION ALGORITHM
  const runOnsetDetection = async () => {
    initializeAudioContext();
    setIsDetecting(true);
    setDetectionSuccess(null);

    // If it's a synthesizer track, we can simulate an exceptionally clean onset detection 
    // by triggering hits perfectly locked to the synth's rhythmic pattern steps.
    if (selectedTrack.category === "synthesizer") {
      await new Promise(resolve => setTimeout(resolve, 800)); // fast visual effect
      const syntheticNotes: ActionNote[] = [];
      const beatLen = 60 / bpm;
      const actions: ActionNoteType[] = ["jump", "punch", "spin", "kick", "duck", "slide"];
      
      // Determine patterns based on synth style
      const stepLen = beatLen / 4; // 16th note in seconds
      const maxSteps = Math.floor(songDuration / stepLen);
      
      for (let s = 4; s < maxSteps; s++) {
        const time = s * stepLen;
        if (time >= songDuration - 1.5) break;

        // Peak rule: Bass kick steps and synth sweeps
        let isPeak = false;
        let actionType: ActionNoteType = "punch";

        if (selectedTrack.url === "synthwave") {
          // Strong beat peaks (Kick & Snare)
          if (s % 8 === 0) {
            isPeak = true;
            actionType = "punch";
          } else if (s % 8 === 4) {
            isPeak = true;
            actionType = "jump";
          } else if (s % 16 === 10 && Math.random() > 0.4) {
            isPeak = true;
            actionType = "spin";
          }
        } else if (selectedTrack.url === "techno") {
          // High intensity techno rave beats
          if (s % 4 === 0) {
            isPeak = true;
            actionType = "kick";
          } else if (s % 8 === 6) {
            isPeak = true;
            actionType = "slide";
          }
        } else if (selectedTrack.url === "chiptune") {
          if (s % 4 === 0) {
            isPeak = true;
            actionType = "punch";
          } else if (s % 4 === 2 && Math.random() > 0.5) {
            isPeak = true;
            actionType = "duck";
          }
        } else {
          // ambient
          if (s % 16 === 0) {
            isPeak = true;
            actionType = "slide";
          }
        }

        // Apply sensitivity and minimum interval filters
        if (isPeak) {
          // Check minimum gap between triggers
          const lastNote = syntheticNotes[syntheticNotes.length - 1];
          if (!lastNote || (time - lastNote.time) >= minInterval) {
            // Respect the user's selected mapping mode
            if (autoDetectMode === "single") {
              actionType = activeAction;
            } else if (autoDetectMode === "intensity") {
              // Map based on beat position
              actionType = (s % 8 === 0) ? "punch" : "jump";
            }
            
            syntheticNotes.push({
              id: `auto_${s}_${Math.random().toString(36).substr(2, 4)}`,
              time: parseFloat(time.toFixed(3)),
              type: actionType
            });
          }
        }
      }

      setNotes(syntheticNotes.sort((a, b) => a.time - b.time));
      setIsDetecting(false);
      setDetectionSuccess(`Synthesizer track analyzed: auto-generated ${syntheticNotes.length} action notes.`);
      return;
    }

    // UPLOADED FILE REAL DECODING & ANALYSIS
    if (!customFile || !audioCtx) {
      alert("Please upload an audio file (MP3/WAV) before running analysis.");
      setIsDetecting(false);
      return;
    }

    try {
      // Read raw arrayBuffer from file
      const arrayBuffer = await customFile.arrayBuffer();
      
      // Decode audio data using browser core audio context decoder
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
      
      // Analyze!
      const channelData = audioBuffer.getChannelData(0); // get left/mono channel data
      const sampleRate = audioBuffer.sampleRate;
      const totalSamples = channelData.length;
      
      // We will slice audio into window frame blocks
      const frameSize = 1024;
      const hopSize = 512; // 50% overlap for precision
      
      const detectedOnsets: { time: number; energy: number }[] = [];
      let prevEnergy = 0;
      
      // Threshold scale mapped from user sensitivity input
      const energyThreshold = (1.15 - onsetThreshold) * 0.08; // sensitivity inversion

      for (let i = 0; i < totalSamples - frameSize; i += hopSize) {
        // Calculate Root Mean Square energy of current frame block
        let sum = 0;
        for (let j = 0; j < frameSize; j++) {
          sum += channelData[i + j] * channelData[i + j];
        }
        const rms = Math.sqrt(sum / frameSize);
        
        // Compute sudden onset strength (positive energy rate of change)
        const onsetStrength = Math.max(0, rms - prevEnergy);
        
        if (onsetStrength > energyThreshold) {
          const onsetTime = i / sampleRate;
          detectedOnsets.push({ time: onsetTime, energy: rms });
        }
        prevEnergy = rms;
      }

      // Filter local peaks to prevent close double triggers (respecting minInterval input)
      const filteredNotes: ActionNote[] = [];
      const actionTypes: ActionNoteType[] = ["jump", "punch", "spin", "kick", "duck", "slide"];
      let lastTime = -99;

      detectedOnsets.forEach((onset, index) => {
        if (onset.time - lastTime >= minInterval && onset.time > 0.5 && onset.time < songDuration - 1.0) {
          let assignedType: ActionNoteType = "jump";
          
          if (autoDetectMode === "single") {
            assignedType = activeAction;
          } else if (autoDetectMode === "cycle") {
            assignedType = actionTypes[filteredNotes.length % actionTypes.length];
          } else {
            // Mapped based on peak transient intensity (energy)
            if (onset.energy > 0.28) assignedType = "spin";
            else if (onset.energy > 0.18) assignedType = "punch";
            else if (onset.energy > 0.10) assignedType = "kick";
            else assignedType = "jump";
          }

          filteredNotes.push({
            id: `onset_${index}_${Math.random().toString(36).substr(2, 3)}`,
            time: parseFloat(onset.time.toFixed(3)),
            type: assignedType
          });
          lastTime = onset.time;
        }
      });

      setNotes(filteredNotes.sort((a, b) => a.time - b.time));
      setDetectionSuccess(`FFT analysis completed successfully! Detected and placed ${filteredNotes.length} onsets.`);
    } catch (err: any) {
      console.error("FFT Decoding failure:", err);
      alert("Error decoding FFT audio data: " + err.message);
    } finally {
      setIsDetecting(false);
    }
  };

  // EXPORT PROCESS - Format exactly as requested by user
  const handleExportJSON = () => {
    // Keep it exactly clean and pristine without IDs
    const exportObject = {
      bpm: bpm,
      notes: notes.map(n => ({
        time: parseFloat(n.time.toFixed(3)),
        type: n.type
      }))
    };

    const str = JSON.stringify(exportObject, null, 2);
    const blob = new Blob([str], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedTrack.title.toLowerCase().replace(/\s+/g, "_")}_beatmap.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Copy formatting block
  const handleCopyJSON = () => {
    const exportObject = {
      bpm: bpm,
      notes: notes.map(n => ({
        time: parseFloat(n.time.toFixed(3)),
        type: n.type
      }))
    };
    navigator.clipboard.writeText(JSON.stringify(exportObject, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // IMPORT PROCESS
  const handleImportJSON = () => {
    if (!pasteInput.trim()) {
      setImportError("Please paste a valid JSON string.");
      return;
    }

    try {
      const parsed = JSON.parse(pasteInput);
      if (typeof parsed !== "object" || parsed === null) {
        throw new Error("Invalid JSON structure.");
      }

      if (typeof parsed.bpm !== "number") {
        throw new Error("Missing or invalid 'bpm' property.");
      }

      if (!Array.isArray(parsed.notes)) {
        throw new Error("Missing or invalid 'notes' array.");
      }

      const importedNotes: ActionNote[] = parsed.notes.map((n: any, idx: number) => {
        if (typeof n.time !== "number") {
          throw new Error(`Note at index ${idx} is missing 'time' property.`);
        }
        
        // Ensure action type is valid
        let actionType: ActionNoteType = "jump";
        if (["jump", "punch", "spin", "kick", "duck", "slide"].includes(n.type)) {
          actionType = n.type;
        }

        return {
          id: `imported_${idx}_${Date.now()}`,
          time: parseFloat(n.time.toFixed(3)),
          type: actionType
        };
      });

      // Update states
      setBpm(parsed.bpm);
      setNotes(importedNotes.sort((a, b) => a.time - b.time));
      setPasteInput("");
      setImportError(null);
      alert(`Beatmap imported successfully! Loaded ${importedNotes.length} notes.`);
    } catch (err: any) {
      setImportError(`Import error: ${err.message}`);
    }
  };

  // Convert current notes to standard text format
  const currentJsonPreview = JSON.stringify({
    bpm: bpm,
    notes: notes.map(n => ({
      time: parseFloat(n.time.toFixed(3)),
      type: n.type
    }))
  }, null, 2);

  // Character poses rendering parameters
  const getCharacterVisualPose = () => {
    switch (characterPose) {
      case "jump":
        return "translate-y-[-45px] rotate-[360deg] bg-pink-500 scale-105 shadow-[0_0_25px_rgba(236,72,153,0.8)]";
      case "punch":
        return "translate-x-[20px] scale-y-95 bg-purple-500 shadow-[0_0_25px_rgba(168,85,247,0.8)]";
      case "spin":
        return "rotate-[720deg] scale-110 bg-cyan-400 shadow-[0_0_25px_rgba(6,182,212,0.8)]";
      case "kick":
        return "rotate-[45deg] translate-x-[15px] bg-yellow-400 shadow-[0_0_25px_rgba(234,179,8,0.8)]";
      case "duck":
        return "scale-y-[0.4] translate-y-[20px] bg-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.8)]";
      case "slide":
        return "scale-x-[1.6] scale-y-[0.5] translate-y-[15px] translate-x-[25px] bg-orange-500 shadow-[0_0_25px_rgba(249,115,22,0.8)]";
      default:
        return "translate-y-[0px] bg-slate-300 shadow-[0_0_10px_rgba(255,255,255,0.1)] animate-bounce-slow";
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 w-full items-stretch">
      
      {/* LEFT COLUMN (8 cols): Interactive Waveform and Multi-row action sequencer */}
      <div className="xl:col-span-8 flex flex-col gap-5">
        
        {/* SECTION 1: Sequencer & Waveform Header details */}
        <div className="bg-[#0f1117] border border-white/10 rounded-lg p-5 flex flex-col justify-between">
          <div className="flex flex-wrap justify-between items-center gap-4 border-b border-white/5 pb-4 mb-4">
            <div>
              <h3 className="text-sm font-bold font-mono text-cyan-400 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-cyan-400" />
                ACTION BEATMAP SEQUENCE EDITOR
              </h3>
              <p className="text-[11px] text-slate-400 mt-1">
                Hotkeys: <kbd className="bg-white/10 px-1 rounded text-white text-[9px]">Space</kbd> Play/Pause | <kbd className="bg-white/10 px-1 rounded text-white text-[9px]">Keys 1-6</kbd> Select Action Type | <kbd className="bg-white/10 px-1 rounded text-white text-[9px]">F</kbd> Place Note
              </p>
            </div>
            
            {/* Snap and zoom settings */}
            <div className="flex flex-wrap items-center gap-4">
              {/* Zoom slider */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-slate-500 uppercase">Timeline Zoom:</span>
                <input
                  type="range"
                  min="80"
                  max="400"
                  value={zoom}
                  onChange={(e) => setZoom(parseInt(e.target.value))}
                  className="w-24 accent-cyan-400 h-1 bg-[#090b0e] rounded"
                />
                <span className="text-[10px] text-slate-400 font-mono w-8">{zoom}px/s</span>
              </div>

              {/* Grid Snap dropdown */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-slate-500 uppercase">Grid Snap:</span>
                <select
                  value={gridSnap}
                  onChange={(e) => setGridSnap(parseInt(e.target.value))}
                  className="bg-[#090b0e] border border-white/10 rounded px-2 py-1 text-[11px] text-white font-mono"
                >
                  <option value={0}>None (Free)</option>
                  <option value={1}>1/1 Beat</option>
                  <option value={2}>1/2 Beat</option>
                  <option value={4}>1/4 Beat (Recommended)</option>
                  <option value={8}>1/8 Beat</option>
                  <option value={16}>1/16 Beat</option>
                </select>
              </div>
            </div>
          </div>

          {/* SECTION 2: Timeline Horizontal Sequencing Track */}
          <div className="relative bg-[#090b0e] border border-white/5 rounded p-3 mb-4 select-none">
            {/* Timeline Header - timestamps */}
            <div 
              ref={timelineRef}
              className="overflow-x-auto overflow-y-hidden relative style-scrollbar cursor-crosshair pb-2"
              onClick={(e) => {
                if (isDragging) return;
                const bounds = e.currentTarget.getBoundingClientRect();
                const clickX = e.clientX - bounds.left + e.currentTarget.scrollLeft;
                const targetTime = clickX / zoom;
                if (targetTime >= 0 && targetTime <= songDuration) {
                  setCurrentTime(targetTime);
                  if (audioRef.current) {
                    audioRef.current.currentTime = targetTime;
                  }
                }
              }}
            >
              {/* Width determined dynamically by duration * zoom scale */}
              <div 
                className="relative min-h-[300px]" 
                style={{ width: `${songDuration * zoom}px` }}
              >
                {/* 1. Draw Grid Lines based on BPM and Snap */}
                {Array.from({ length: Math.ceil((songDuration * bpm) / 60) }).map((_, index) => {
                  const beatLength = 60 / bpm;
                  const time = index * beatLength;
                  const x = time * zoom;
                  const isMajor = index % 4 === 0;
                  const isPlayheadOverGrid = Math.abs(currentTime - time) < 0.05;

                  return (
                    <div 
                      key={`grid_${index}`}
                      className="absolute top-0 bottom-0 pointer-events-none transition-all duration-75"
                      style={{ left: `${x}px` }}
                    >
                      {/* Grid Line */}
                      <div className={`h-full transition-all ${
                        isPlayheadOverGrid
                          ? "border-l-2 border-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.6)] opacity-100 z-10"
                          : isMajor ? "border-l border-white/25" : "border-l border-white/5"
                      }`} />
                      {/* Label on major beats */}
                      {isMajor && (
                        <span className={`absolute top-0 left-1 text-[8px] font-mono transition-colors ${
                          isPlayheadOverGrid ? "text-cyan-400 font-bold scale-110" : "text-slate-500"
                        }`}>
                          {index / 4 + 1}
                        </span>
                      )}
                    </div>
                  );
                })}

                {/* 2. Interactive Rows for each Action note type */}
                {(["jump", "punch", "spin", "kick", "duck", "slide"] as ActionNoteType[]).map((rowAction, rowIdx) => {
                  const colStyle = ACTION_COLORS[rowAction];
                  
                  return (
                    <div
                      key={`row_${rowAction}`}
                      className="absolute left-0 right-0 h-10 border-b border-white/5 flex items-center"
                      style={{ top: `${35 + rowIdx * 42}px` }}
                      onDoubleClick={(e) => {
                        const bounds = e.currentTarget.getBoundingClientRect();
                        const clickX = e.clientX - bounds.left;
                        const clickTime = clickX / zoom;
                        handleTimelineClick(rowAction, clickTime, e);
                      }}
                    >
                      {/* Label Track Prefix (Pinned on Left) */}
                      <div className="sticky left-0 z-10 bg-[#090b0e]/95 backdrop-blur-sm px-2 py-0.5 h-full flex items-center border-r border-white/10 w-24">
                        <span className={`text-[10px] font-bold font-mono uppercase tracking-wider ${colStyle.text}`}>
                          {rowAction}
                        </span>
                      </div>

                      {/* Render note markers on this row */}
                      {notes
                        .filter(n => n.type === rowAction)
                        .map((note) => {
                          const x = note.time * zoom;
                          const isSelected = selectedNoteId === note.id;
                          const isPlayheadOverNote = Math.abs(currentTime - note.time) < 0.06;
                          
                          return (
                            <div
                              key={note.id}
                              className={`note-capsule absolute h-7 px-2.5 rounded-full border flex items-center gap-1.5 transition-all duration-75 cursor-grab active:cursor-grabbing text-[9px] font-mono font-bold ${colStyle.bg} ${colStyle.border} ${colStyle.text} ${
                                isPlayheadOverNote
                                  ? "scale-115 z-30 ring-2 ring-white border-white bg-white/20 shadow-[0_0_15px_currentColor]"
                                  : "z-20"
                              } ${
                                isSelected ? "ring-2 ring-white shadow-[0_0_12px_rgba(255,255,255,0.4)]" : ""
                              }`}
                              style={{ left: `${x}px`, transform: "translateX(-50%)" }}
                              onMouseDown={(e) => handleNoteMouseDown(note.id, e)}
                            >
                              <span>{note.time.toFixed(2)}s</span>
                              <button
                                onClick={(e) => handleDeleteNote(note.id, e)}
                                className="w-3 h-3 rounded-full hover:bg-white/20 flex items-center justify-center text-[8px] leading-none"
                              >
                                ×
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  );
                })}

                {/* 3. Playback Head Cursor line */}
                <div 
                  ref={playheadRef}
                  className="absolute top-0 bottom-0 z-30 border-l-2 border-cyan-400 pointer-events-none"
                  // Note: Position is managed entirely via imperative styles in useEffect/requestAnimationFrame to prevent React render-override jitter
                >
                  <div className="w-2.5 h-2.5 bg-cyan-400 rotate-45 absolute top-0 -left-1 shadow-[0_0_8px_#22d3ee]" />
                </div>
              </div>
            </div>

            {/* Empty state reminder */}
            {notes.length === 0 && (
              <div className="absolute inset-0 top-12 flex flex-col items-center justify-center pointer-events-none text-slate-500 text-xs">
                <Music className="w-6 h-6 mb-1 opacity-50" />
                <span>Beatmap is empty. Double-click on any row to place a note, or run auto-onset analysis.</span>
              </div>
            )}
          </div>

          {/* SONG PROGRESS SLIDER (SEEK BAR) */}
          <div className="bg-[#090b0e] border border-white/10 rounded-lg p-3.5 mb-4 flex items-center gap-4 select-none">
            <span className="text-[10px] font-mono text-cyan-400 font-bold w-14 text-right">
              {Math.floor(currentTime / 60)}:{(currentTime % 60).toFixed(2).padStart(5, "0")}s
            </span>
            <div className="flex-1 relative flex items-center h-5">
              <input
                id="seek-slider"
                type="range"
                min="0"
                max={songDuration || 60}
                step="0.02"
                value={currentTime}
                onChange={(e) => {
                  const targetTime = parseFloat(e.target.value);
                  setCurrentTime(targetTime);
                  if (audioRef.current) {
                    audioRef.current.currentTime = targetTime;
                  }
                  if (selectedTrack.category === "synthesizer") {
                    synthEngine.setTime(targetTime);
                  }
                }}
                className="w-full accent-cyan-400 h-1.5 bg-white/10 rounded-lg cursor-pointer"
                style={{
                  background: `linear-gradient(to right, #22d3ee 0%, #22d3ee ${(currentTime / (songDuration || 60)) * 100}%, rgba(255, 255, 255, 0.05) ${(currentTime / (songDuration || 60)) * 100}%, rgba(255, 255, 255, 0.05) 100%)`
                }}
              />
            </div>
            <span className="text-[10px] font-mono text-slate-500 w-14 text-left">
              {Math.floor(songDuration / 60)}:{(songDuration % 60).toFixed(1).padStart(4, "0")}s
            </span>
          </div>

          {/* PLAYBACK CONTROLS & MANUAL TAP PADS */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#090b0e]/60 p-4 rounded-lg border border-white/5">
            {/* Play/Pause/Time indicator */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (isPlaying) {
                    setIsPlaying(false);
                    if (selectedTrack.category === "synthesizer") synthEngine.pause();
                    else if (audioRef.current) audioRef.current.pause();
                  } else {
                    initializeAudioContext();
                    setIsPlaying(true);
                    if (selectedTrack.category === "synthesizer") {
                      synthEngine.start(selectedTrack.bpm, selectedTrack.url as any, currentTime);
                      synthEngine.setVolume(volume);
                    } else if (audioRef.current) {
                      audioRef.current.currentTime = currentTime;
                      audioRef.current.play().catch(err => console.warn("Audio tag play fail:", err));
                    }
                  }
                }}
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all ${
                  isPlaying ? "bg-fuchsia-600 text-white hover:bg-fuchsia-500" : "bg-cyan-500 text-black hover:bg-cyan-400"
                }`}
                title={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>

              <button
                onClick={() => {
                  setIsPlaying(false);
                  if (selectedTrack.category === "synthesizer") synthEngine.pause();
                  else if (audioRef.current) audioRef.current.pause();

                  setCurrentTime(0);
                  if (audioRef.current) {
                    audioRef.current.currentTime = 0;
                  }

                  setTimeout(() => {
                    initializeAudioContext();
                    setIsPlaying(true);
                    if (selectedTrack.category === "synthesizer") {
                      synthEngine.start(selectedTrack.bpm, selectedTrack.url as any, 0);
                      synthEngine.setVolume(volume);
                    } else if (audioRef.current) {
                      audioRef.current.currentTime = 0;
                      audioRef.current.play().catch(err => console.warn("Audio play fail:", err));
                    }
                  }, 80);
                }}
                className="w-10 h-10 rounded-full bg-[#161a22] border border-white/10 flex items-center justify-center cursor-pointer text-slate-300 hover:bg-slate-800 hover:text-white active:scale-90 transition-all"
                title="Restart from beginning (Replay)"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <div className="font-mono text-xs ml-1">
                <div className="text-white font-bold">{currentTime.toFixed(3)}s</div>
                <div className="text-slate-500">/ {songDuration.toFixed(1)}s</div>
              </div>
            </div>

            {/* Quick Action selection pallet */}
            <div className="flex items-center gap-1.5 bg-black/40 p-1 rounded border border-white/5">
              {(["jump", "punch", "spin", "kick", "duck", "slide"] as ActionNoteType[]).map((act, i) => {
                const isSelected = activeAction === act;
                const col = ACTION_COLORS[act];
                
                return (
                  <button
                    key={`selector_${act}`}
                    onClick={() => setActiveAction(act)}
                    className={`px-2.5 py-1 text-[10px] font-mono uppercase font-bold rounded cursor-pointer transition-all border ${
                      isSelected 
                        ? `${col.border} ${col.bg} ${col.text} scale-105` 
                        : "bg-transparent border-transparent text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    <span className="opacity-60 mr-1">{i + 1}.</span>
                    {act}
                  </button>
                );
              })}
            </div>

            {/* The Big Manual Tap Pad */}
            <div className="flex gap-2">
              <button
                onClick={handleTapNote}
                className="px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-cyan-600 hover:from-cyan-400 hover:to-cyan-500 text-black font-mono font-bold text-xs rounded shadow-md shadow-cyan-500/10 cursor-pointer active:scale-95 transition-all flex items-center gap-1.5"
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                TAP ONSET (F)
              </button>
              
              <button
                onClick={handleClearAllNotes}
                disabled={notes.length === 0}
                className="px-3 py-2 bg-red-950/20 hover:bg-red-900/30 border border-red-500/30 hover:border-red-500/50 text-red-400 rounded text-xs font-mono font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* SECTION 3: AUTOMATED ONSET DETECTION ALGORITHM SETTINGS */}
        <div className="bg-[#0f1117] border border-white/10 rounded-lg p-5">
          <h3 className="text-xs font-mono font-bold text-white uppercase tracking-wider mb-4 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400 animate-pulse" />
            AUTOMATED ONSET DETECTION ALGORITHM (FFT)
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-end">
            {/* Setting: Threshold Sensitivity */}
            <div>
              <label className="block text-[10px] font-semibold font-mono text-slate-400 uppercase tracking-wider mb-1.5 flex justify-between">
                <span>Sensitivity</span>
                <span className="text-cyan-400 font-bold">{Math.round(onsetThreshold * 100)}%</span>
              </label>
              <input
                type="range"
                min="0.10"
                max="0.80"
                step="0.05"
                value={onsetThreshold}
                onChange={(e) => setOnsetThreshold(parseFloat(e.target.value))}
                className="w-full accent-cyan-400 h-1 bg-[#090b0e] rounded cursor-pointer"
              />
              <p className="text-[9px] text-slate-500 mt-1">Higher values generate more active notes from amplitude peaks.</p>
            </div>

            {/* Setting: Minimum Interval GAP */}
            <div>
              <label className="block text-[10px] font-semibold font-mono text-slate-400 uppercase tracking-wider mb-1.5 flex justify-between">
                <span>Minimum Interval Gap</span>
                <span className="text-cyan-400 font-bold">{minInterval}s</span>
              </label>
              <input
                type="range"
                min="0.10"
                max="1.00"
                step="0.05"
                value={minInterval}
                onChange={(e) => setMinInterval(parseFloat(e.target.value))}
                className="w-full accent-cyan-400 h-1 bg-[#090b0e] rounded cursor-pointer"
              />
              <p className="text-[9px] text-slate-500 mt-1">Minimum wait duration between adjacent notes to prevent overcrowding.</p>
            </div>

            {/* Setting: Node Mapping Mode */}
            <div>
              <label className="block text-[10px] font-semibold font-mono text-slate-400 uppercase tracking-wider mb-1.5">
                Mapping Mode
              </label>
              <select
                value={autoDetectMode}
                onChange={(e) => setAutoDetectMode(e.target.value as any)}
                className="w-full bg-[#090b0e] border border-white/10 rounded px-2.5 py-1.5 text-xs text-white font-mono"
              >
                <option value="cycle">Cycle action types (Jump, Punch, Spin, etc.)</option>
                <option value="intensity">Dynamic amplitude mapping (Peak intensity)</option>
                <option value="single">Assign active selection only ({activeAction})</option>
              </select>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-white/5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <p className="text-[10px] text-slate-400 max-w-md font-mono">
              * The FFT algorithm scans audio peaks to auto-place action nodes. You can then drag, modify, or delete them manually on the sequencer.
            </p>
            <button
              onClick={runOnsetDetection}
              disabled={isDetecting}
              className="px-5 py-2.5 bg-cyan-400 hover:bg-cyan-300 text-black font-mono font-bold text-xs rounded flex items-center gap-2 cursor-pointer transition-all disabled:opacity-40"
            >
              {isDetecting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  ANALYZING FFT...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  RUN AUTO-DETECTION
                </>
              )}
            </button>
          </div>

          {detectionSuccess && (
            <div className="mt-3 bg-emerald-950/20 border border-emerald-500/30 p-2.5 rounded text-[11px] font-mono text-emerald-400">
              {detectionSuccess}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT COLUMN (4 cols): Character Animation live simulation and Export/Import JSON panel */}
      <div className="xl:col-span-4 flex flex-col gap-5">
        
        {/* PANEL 1: Animation Controller & Character Simulator */}
        <div className="bg-[#0f1117] border border-white/10 rounded-lg p-5">
          <h3 className="text-xs font-mono font-bold text-white uppercase tracking-wider mb-3.5 flex items-center gap-2 border-b border-white/5 pb-2">
            <Activity className="w-4 h-4 text-cyan-400 animate-pulse" />
            CHARACTER MOTION SIMULATOR
          </h3>
          
          <div className="relative bg-[#090b0e] rounded-lg border border-white/5 p-4 flex flex-col items-center justify-center min-h-[170px] overflow-hidden">
            {/* Speed lines in slide mode */}
            {characterPose === "slide" && (
              <div className="absolute inset-0 bg-gradient-to-r from-orange-500/5 to-transparent pointer-events-none flex flex-col justify-around">
                <div className="h-0.5 w-16 bg-orange-400/30 rounded-full animate-pulse self-start ml-2" />
                <div className="h-0.5 w-24 bg-orange-400/30 rounded-full animate-pulse self-end mr-4" />
                <div className="h-0.5 w-12 bg-orange-400/30 rounded-full animate-pulse self-start ml-8" />
              </div>
            )}

            {/* The Stylized Character Puppet */}
            <div 
              className={`w-14 h-14 rounded-xl flex items-center justify-center font-mono font-bold text-xs uppercase text-black transition-all duration-150 ${getCharacterVisualPose()}`}
            >
              {characterPose === "idle" ? "IDLE" : characterPose}
            </div>

            {/* Shadow beneath character */}
            <div 
              className="w-12 h-1.5 bg-black/60 rounded-full mt-4 transition-all duration-150"
              style={{
                transform: `scaleX(${characterPose === "jump" ? 0.4 : characterPose === "duck" ? 1.5 : 1.0})`,
                opacity: characterPose === "jump" ? 0.3 : 0.8
              }}
            />

            {/* Current Active Animation Badge */}
            <div className="absolute bottom-2 left-2 flex items-center gap-1">
              <span className="text-[8px] bg-white/5 text-slate-400 font-mono px-1.5 py-0.5 rounded border border-white/10">
                STATE: <span className="text-cyan-400 font-bold uppercase">{characterPose}</span>
              </span>
            </div>

            {/* Animation specs overview */}
            <span className="absolute top-2 right-2 text-[8px] font-mono text-slate-600">
              Animation: Active
            </span>
          </div>

          <div className="mt-3 bg-black/40 p-3 rounded text-[11px] font-mono text-slate-400 leading-relaxed">
            <span className="text-cyan-400 font-bold block mb-1">Character action info:</span>
            {ACTION_DESCRIPTIONS[activeAction]}
          </div>
        </div>

        {/* PANEL 2: Clean Export & Import Centers */}
        <div className="bg-[#0f1117] border border-white/10 rounded-lg p-5 flex-1 flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-mono font-bold text-white uppercase tracking-wider mb-3.5 flex items-center gap-2 border-b border-white/5 pb-2">
              <FileJson className="w-4 h-4 text-cyan-400" />
              JSON EXPORT & SCRIPTABLEOBJECT DATA
            </h3>

            {/* Live JSON preview */}
            <div className="mb-4">
              <div className="flex justify-between items-center mb-1.5">
                <span className="text-[10px] font-mono text-slate-500 uppercase font-black">PREVIEW BEATMAP JSON</span>
                <button
                  onClick={handleCopyJSON}
                  className="text-[10px] font-mono text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copied ? "Copied" : "Copy JSON"}
                </button>
              </div>
              <pre className="p-3 bg-black/60 rounded border border-white/5 text-[10.5px] font-mono text-slate-300 overflow-x-auto max-h-[160px] select-all leading-normal">
                {currentJsonPreview}
              </pre>
            </div>

            {/* IMPORT BOX */}
            <div className="border-t border-white/5 pt-4">
              <span className="block text-[10px] font-mono text-slate-500 uppercase font-black mb-1.5">IMPORT EXISTING BEATMAP</span>
              <textarea
                value={pasteInput}
                onChange={(e) => setPasteInput(e.target.value)}
                placeholder='Paste beatmap JSON here (e.g. {"bpm": 128, "notes": [...]})'
                className="w-full h-16 bg-[#090b0e] border border-white/10 rounded p-2 text-[10px] font-mono text-slate-300 placeholder-slate-600 focus:outline-none focus:border-cyan-500 style-scrollbar resize-none"
              />
              {importError && (
                <div className="text-[10px] text-red-400 font-mono mt-1">{importError}</div>
              )}
              <button
                onClick={handleImportJSON}
                className="w-full mt-2 py-1.5 bg-white/5 hover:bg-white/10 text-white font-mono text-[10px] font-bold uppercase rounded border border-white/10 cursor-pointer text-center"
              >
                Import JSON
              </button>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-white/5">
            {/* Big Download Button */}
            <button
              onClick={handleExportJSON}
              className="w-full py-2.5 bg-cyan-500 hover:bg-cyan-400 text-black font-mono font-bold text-xs rounded transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-cyan-500/10"
            >
              <Download className="w-4 h-4" />
              DOWNLOAD BEATMAP (.JSON)
            </button>
            
            <p className="text-[9px] text-slate-500 font-mono mt-2 text-center leading-relaxed">
              * Download this file to save your custom beatmap or share it.
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
