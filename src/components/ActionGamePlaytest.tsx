import React, { useState, useEffect, useRef } from "react";
import { ActionNote, ActionNoteType, PresetTrack } from "../types";
import { synthEngine } from "../lib/synth";
import { 
  Play, Pause, RotateCcw, Award, Zap, Shield, Sparkles, Check, 
  HelpCircle, ChevronRight, Activity, Flame, Trophy, Percent, Keyboard
} from "lucide-react";

interface ActionGamePlaytestProps {
  selectedTrack: PresetTrack;
  volume: number;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  currentTime: number;
  setCurrentTime: (time: number) => void;
  songDuration: number;
  notes: ActionNote[];
  audioRef: React.RefObject<HTMLAudioElement>;
  initializeAudioContext: () => void;
}

// Visual configurations matched to editor
const ACTION_THEMES: Record<ActionNoteType, { border: string, bg: string, text: string, color: string, keyLabel: string, actionLabel: string }> = {
  jump: { border: "border-pink-500", bg: "bg-pink-500", text: "text-pink-400", color: "#ec4899", keyLabel: "1 / W", actionLabel: "JUMP" },
  punch: { border: "border-purple-500", bg: "bg-purple-500", text: "text-purple-400", color: "#a855f7", keyLabel: "2 / D", actionLabel: "PUNCH" },
  spin: { border: "border-cyan-500", bg: "bg-cyan-500", text: "text-cyan-400", color: "#06b6d4", keyLabel: "3 / A", actionLabel: "SPIN" },
  kick: { border: "border-yellow-500", bg: "bg-yellow-500", text: "text-yellow-400", color: "#eab308", keyLabel: "4 / S", actionLabel: "KICK" },
  duck: { border: "border-emerald-500", bg: "bg-emerald-500", text: "text-emerald-400", color: "#10b981", keyLabel: "5 / F", actionLabel: "DUCK" },
  slide: { border: "border-orange-500", bg: "bg-orange-500", text: "text-orange-400", color: "#f97316", keyLabel: "6 / Space", actionLabel: "SLIDE" }
};

interface VisualHitEffect {
  id: string;
  text: string;
  colorClass: string;
  x: number;
  y: number;
}

export default function ActionGamePlaytest({
  selectedTrack,
  volume,
  isPlaying,
  setIsPlaying,
  currentTime,
  setCurrentTime,
  songDuration,
  notes,
  audioRef,
  initializeAudioContext
}: ActionGamePlaytestProps) {
  // Gameplay states
  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(0);
  const [hitRating, setHitRating] = useState<string>("");
  const [hitRatingColor, setHitRatingColor] = useState<string>("text-cyan-400");
  
  // Game metrics counter
  const [perfects, setPerfects] = useState<number>(0);
  const [greats, setGreats] = useState<number>(0);
  const [goods, setGoods] = useState<number>(0);
  const [misses, setMisses] = useState<number>(0);

  // Set of note IDs that have been processed (hit or missed)
  const processedNotesRef = useRef<Set<string>>(new Set());
  
  // Animation state of the avatar player
  const [playerActionState, setPlayerActionState] = useState<"idle" | ActionNoteType>("idle");
  const actionTimerRef = useRef<number | null>(null);

  // Floating hit popups on screen
  const [floatingEffects, setFloatingEffects] = useState<VisualHitEffect[]>([]);

  // Key-mapping style selector (1-6 keys or ergonomic WASD + Space)
  const [controlScheme, setControlScheme] = useState<"numbers" | "letters">("letters");

  // Track lanes horizontal scroll parameters
  const trackContainerRef = useRef<HTMLDivElement>(null);
  const notesContainerRef = useRef<HTMLDivElement>(null);
  const preciseTimeRef = useRef<number>(0);
  
  // Speed multiplier: pixels per second of scrolling notes
  const speedScale = 250; 
  // Strike target X position (pixels from left margin)
  const strikeX = 140; 

  // High precision real-time scrolling notes loop
  useEffect(() => {
    let active = true;
    let animationFrameId: number;

    const getPreciseTime = () => {
      if (selectedTrack.category === "synthesizer") {
        return synthEngine.getTime();
      } else if (audioRef.current) {
        return audioRef.current.currentTime;
      }
      return currentTime;
    };

    const updateSmoothPosition = () => {
      if (!active) return;

      const preciseTime = getPreciseTime();
      preciseTimeRef.current = preciseTime;

      if (notesContainerRef.current) {
        const translateX = -preciseTime * speedScale;
        notesContainerRef.current.style.transform = `translateX(${translateX}px)`;
      }

      if (isPlaying) {
        animationFrameId = requestAnimationFrame(updateSmoothPosition);
      }
    };

    if (isPlaying) {
      animationFrameId = requestAnimationFrame(updateSmoothPosition);
    } else {
      preciseTimeRef.current = currentTime;
      if (notesContainerRef.current) {
        const translateX = -currentTime * speedScale;
        notesContainerRef.current.style.transform = `translateX(${translateX}px)`;
      }
    }

    return () => {
      active = false;
      cancelAnimationFrame(animationFrameId);
    };
  }, [isPlaying, currentTime, selectedTrack, speedScale]);

  // Reset gameplay stats
  const handleResetGame = () => {
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setHitRating("");
    setPerfects(0);
    setGreats(0);
    setGoods(0);
    setMisses(0);
    processedNotesRef.current.clear();
    setFloatingEffects([]);
    setPlayerActionState("idle");
    setCurrentTime(0);
    
    if (selectedTrack.category === "synthesizer") {
      synthEngine.pause();
      synthEngine.setTime(0);
    } else if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
  };

  // Trigger local synth tick sound on action click
  const playHitFeedbackSound = (isHit: boolean) => {
    try {
      if (!synthEngine.getAnalyser()) return; // check init
      // Play a quick synth sound for user interaction feedback
      const ctx = synthEngine.getAnalyser()?.context;
      if (!ctx) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (isHit) {
        // High pitched rewarding beep
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(110, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.15 * volume, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.1);
        osc.start();
        osc.stop(ctx.currentTime + 0.1);
      } else {
        // Woodblock style click
        osc.frequency.setValueAtTime(330, ctx.currentTime);
        gain.gain.setValueAtTime(0.08 * volume, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.05);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      }
    } catch (e) {
      // Audio context may not be ready
    }
  };

  // Run real-time checks for auto-misses (if note slides past target zone)
  useEffect(() => {
    const checkMissesInterval = setInterval(() => {
      if (!isPlaying) return;
      
      const tolerance = 0.45; // seconds past strike line before registered as hard MISS
      const currentPreciseTime = preciseTimeRef.current;
      notes.forEach(note => {
        if (processedNotesRef.current.has(note.id)) return;

        const timeDiff = currentPreciseTime - note.time;
        if (timeDiff > tolerance) {
          // Hard Miss registered!
          processedNotesRef.current.add(note.id);
          setMisses(prev => prev + 1);
          setCombo(0);
          setHitRating("MISS!");
          setHitRatingColor("text-red-500 animate-pulse");
          
          // Calculate exact lane index to spawn "MISS" text at the exact lane level
          const laneIndex = ["jump", "punch", "spin", "kick", "duck", "slide"].indexOf(note.type);
          const targetY = 22 + laneIndex * 38;
          addFloatingText("MISS", "text-red-500 font-extrabold tracking-widest", strikeX, targetY);
        }
      });
    }, 100);

    return () => clearInterval(checkMissesInterval);
  }, [isPlaying, notes]);

  // Floating text popups factory
  const addFloatingText = (text: string, colorClass: string, x: number, y: number) => {
    const id = `float_${Date.now()}_${Math.random()}`;
    const newEffect: VisualHitEffect = { id, text, colorClass, x, y };
    setFloatingEffects(prev => [...prev, newEffect]);
    
    // Auto clear after animation
    setTimeout(() => {
      setFloatingEffects(prev => prev.filter(e => e.id !== id));
    }, 800);
  };

  // PROCESS ACTION TRIGGER - CORE TIMING COMPARATOR ENGINE
  const triggerAction = (type: ActionNoteType) => {
    initializeAudioContext();
    
    // Set character posture animation
    setPlayerActionState(type);
    if (actionTimerRef.current) clearTimeout(actionTimerRef.current);
    actionTimerRef.current = window.setTimeout(() => {
      setPlayerActionState("idle");
    }, 250);

    // Filter incoming notes of this action type that are close to current playback time
    const currentPreciseTime = preciseTimeRef.current;
    const eligibleNotes = notes.filter(n => n.type === type && !processedNotesRef.current.has(n.id));
    
    if (eligibleNotes.length === 0) {
      // Empty tap
      playHitFeedbackSound(false);
      return;
    }

    // Find the closest note
    const closestNote = eligibleNotes.reduce((closest, note) => {
      const diffCurrent = Math.abs(currentPreciseTime - note.time);
      const diffClosest = Math.abs(currentPreciseTime - closest.time);
      return diffCurrent < diffClosest ? note : closest;
    }, eligibleNotes[0]);

    const timeDiff = Math.abs(currentPreciseTime - closestNote.time);

    // Hit evaluation metrics thresholds
    // PERFECT: <= 0.12s
    // GREAT: <= 0.25s
    // GOOD: <= 0.40s
    // MISS: > 0.40s (or other directions)
    
    if (timeDiff <= 0.40) {
      // Valid Hit!
      processedNotesRef.current.add(closestNote.id);
      playHitFeedbackSound(true);

      let rating = "GOOD";
      let colorClass = "text-yellow-400";
      let points = 400;

      if (timeDiff <= 0.12) {
        rating = "PERFECT!";
        colorClass = "text-cyan-400 shadow-[0_0_10px_#22d3ee]";
        points = 1000;
        setPerfects(prev => prev + 1);
      } else if (timeDiff <= 0.25) {
        rating = "GREAT!";
        colorClass = "text-purple-400";
        points = 700;
        setGreats(prev => prev + 1);
      } else {
        setGoods(prev => prev + 1);
      }

      // Update scoring and combo
      const newCombo = combo + 1;
      setCombo(newCombo);
      if (newCombo > maxCombo) {
        setMaxCombo(newCombo);
      }

      const comboMultiplier = Math.floor(newCombo / 5) + 1;
      setScore(prev => prev + points * comboMultiplier);
      
      setHitRating(rating);
      setHitRatingColor(colorClass);

      // Add cool floating visual effects on correct trigger lanes
      const laneIndex = ["jump", "punch", "spin", "kick", "duck", "slide"].indexOf(type);
      const targetY = 32 + laneIndex * 40;
      addFloatingText(`+${points * comboMultiplier} ${rating}`, colorClass, strikeX + 20, targetY);

    } else {
      // Tap too early or missed
      playHitFeedbackSound(false);
    }
  };

  // Keyboard controls listener (handles BOTH numbers and letters simultaneously for maximum playability)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") {
        return;
      }

      const key = e.key.toLowerCase();
      
      // Support both layouts at all times so standard keys and ergonomic mappings are active simultaneously
      if (key === "1" || key === "w") { 
        e.preventDefault(); 
        triggerAction("jump"); 
      } else if (key === "2" || key === "d") { 
        e.preventDefault(); 
        triggerAction("punch"); 
      } else if (key === "3" || key === "a") { 
        e.preventDefault(); 
        triggerAction("spin"); 
      } else if (key === "4" || key === "s") { 
        e.preventDefault(); 
        triggerAction("kick"); 
      } else if (key === "5" || key === "f") { 
        e.preventDefault(); 
        triggerAction("duck"); 
      } else if (key === "6" || e.key === " " || key === "spacebar") { 
        e.preventDefault(); 
        triggerAction("slide"); 
      }

      // Standard pause toggle
      if (key === "p") {
        e.preventDefault();
        setIsPlaying(!isPlaying);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [notes, isPlaying, combo, score, volume, controlScheme, currentTime]);

  // Calculate Precision rate
  const totalProcessed = perfects + greats + goods + misses;
  const precisionRate = totalProcessed > 0 
    ? Math.round(((perfects * 100 + greats * 70 + goods * 40) / (totalProcessed * 100)) * 100)
    : 100;

  // Color mappings for character poses in game
  const getGameCharacterPoseStyle = () => {
    switch (playerActionState) {
      case "jump":
        return "translate-y-[-40px] rotate-[360deg] bg-pink-500 scale-105 shadow-[0_0_20px_#ec4899]";
      case "punch":
        return "translate-x-[15px] scale-y-95 bg-purple-500 shadow-[0_0_20px_#a855f7]";
      case "spin":
        return "rotate-[720deg] scale-110 bg-cyan-400 shadow-[0_0_20px_#06b6d4]";
      case "kick":
        return "rotate-[35deg] translate-x-[10px] bg-yellow-400 shadow-[0_0_20px_#eab308]";
      case "duck":
        return "scale-y-[0.35] translate-y-[20px] bg-emerald-500 shadow-[0_0_15px_#10b981]";
      case "slide":
        return "translate-y-[15px] scale-x-[1.4] scale-y-[0.4] bg-orange-500 shadow-[0_0_25px_#f97316] rounded-full";
      default:
        return "translate-y-[0px] bg-slate-200 animate-bounce-slow";
    }
  };

  const laneList: ActionNoteType[] = ["jump", "punch", "spin", "kick", "duck", "slide"];

  return (
    <div className="flex flex-col gap-5 w-full">
      
      {/* 1. HUD SUMMARY STATUS CARDS */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
        
        {/* Score indicator */}
        <div className="bg-[#0f1117] border border-white/10 rounded-lg p-4 flex items-center justify-between">
          <div>
            <span className="text-[9px] font-mono text-slate-500 uppercase font-bold tracking-wider">TOTAL SCORE</span>
            <h4 className="text-xl font-black text-white tracking-tight mt-1 font-mono">{score.toLocaleString()}</h4>
          </div>
          <Trophy className="w-8 h-8 text-yellow-400 opacity-60" />
        </div>

        {/* Combo indicator */}
        <div className="bg-[#0f1117] border border-white/10 rounded-lg p-4 flex items-center justify-between">
          <div>
            <span className="text-[9px] font-mono text-slate-500 uppercase font-bold tracking-wider">ACTIVE COMBO</span>
            <h4 className="text-xl font-black text-cyan-400 tracking-tight mt-1 font-mono flex items-center gap-1">
              <Flame className="w-5 h-5 text-orange-500 fill-current animate-pulse" />
              {combo}
              <span className="text-xs text-slate-500 font-normal">/ Max {maxCombo}</span>
            </h4>
          </div>
          <Zap className="w-8 h-8 text-cyan-400 opacity-60 animate-pulse" />
        </div>

        {/* Precision Rate */}
        <div className="bg-[#0f1117] border border-white/10 rounded-lg p-4 flex items-center justify-between">
          <div>
            <span className="text-[9px] font-mono text-slate-500 uppercase font-bold tracking-wider">ACCURACY (ACC)</span>
            <h4 className="text-xl font-black text-emerald-400 tracking-tight mt-1 font-mono">{precisionRate}%</h4>
          </div>
          <Percent className="w-8 h-8 text-emerald-400 opacity-60" />
        </div>

        {/* Real-time hit evaluation state */}
        <div className="bg-[#0f1117] border border-white/10 rounded-lg p-4 flex flex-col justify-center text-center">
          <span className="text-[9px] font-mono text-slate-500 uppercase font-bold tracking-wider">LAST HIT EVAL</span>
          <div className={`text-base font-black tracking-widest mt-1.5 uppercase font-mono ${hitRatingColor}`}>
            {hitRating || "READY"}
          </div>
        </div>

        {/* Hit counters overview list */}
        <div className="col-span-2 md:col-span-4 lg:col-span-1 bg-[#0f1117] border border-white/10 rounded-lg p-3 grid grid-cols-4 lg:grid-cols-2 gap-2 text-center text-[10px] font-mono">
          <div className="bg-black/30 p-1 rounded">
            <span className="text-cyan-400 font-bold block">PFC: {perfects}</span>
          </div>
          <div className="bg-black/30 p-1 rounded">
            <span className="text-purple-400 font-bold block">GRT: {greats}</span>
          </div>
          <div className="bg-black/30 p-1 rounded">
            <span className="text-yellow-400 font-bold block">GOD: {goods}</span>
          </div>
          <div className="bg-black/30 p-1 rounded">
            <span className="text-red-400 font-bold block">MSS: {misses}</span>
          </div>
        </div>

      </div>

      {/* 2. THE MULTI-LANE SCROLLING RUNNER PLAYGROUND */}
      <div className="relative bg-[#090b0e] border border-white/15 rounded-xl overflow-hidden shadow-2xl p-4">
        
        {/* Floating popups sandbox overlays */}
        {floatingEffects.map(eff => (
          <div
            key={eff.id}
            className={`absolute z-50 pointer-events-none font-mono font-black text-xs uppercase select-none animate-float-fade ${eff.colorClass}`}
            style={{ left: `${eff.x}px`, top: `${eff.y}px` }}
          >
            {eff.text}
          </div>
        ))}

        {/* STRIKE TARGET LINE (VERTICAL NEON COLUMN AT strikeX) */}
        <div 
          className="absolute top-0 bottom-0 z-30 border-l border-dashed border-cyan-400/40 pointer-events-none flex flex-col justify-between"
          style={{ left: `${strikeX}px` }}
        >
          <div className="bg-cyan-500/10 h-full w-[2px] shadow-[0_0_12px_rgba(34,211,238,0.3)]" />
          <span className="absolute bottom-2 left-2 text-[8px] font-mono text-cyan-400/60 font-black tracking-widest uppercase">
            STRIKE ZONE
          </span>
        </div>

        {/* THE SIX LANES */}
        <div 
          ref={trackContainerRef}
          className="relative h-[255px] bg-[#0c0e14] rounded-lg border border-white/5 overflow-hidden"
        >
          {/* Cyberpunk grid background lines */}
          <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.01)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.01)_1px,transparent_1px)] bg-[size:20px_20px] pointer-events-none" />

          {laneList.map((lane, index) => {
            const laneColor = ACTION_THEMES[lane];
            
            return (
              <div
                key={`game_lane_${lane}`}
                className="absolute left-0 right-0 h-10 border-b border-white/5 flex items-center"
                style={{ top: `${15 + index * 38}px` }}
              >
                {/* Lane Descriptor Tag Pinned Left - Clickable to trigger the action! */}
                <button
                  onClick={() => triggerAction(lane)}
                  className="sticky left-0 z-40 bg-[#0c0e14]/95 border-r border-white/10 px-3 py-1 h-full flex flex-col justify-center w-28 text-left hover:bg-white/5 active:bg-white/10 transition-colors cursor-pointer select-none"
                >
                  <span className={`text-[9px] font-black font-mono tracking-wider ${laneColor.text}`}>
                    {laneColor.actionLabel}
                  </span>
                  <span className="text-[8px] text-slate-500 font-mono">
                    {laneColor.keyLabel}
                  </span>
                </button>

                {/* Target Circle marker in this lane - now clickable as well! */}
                <button 
                  onClick={() => triggerAction(lane)}
                  className={`absolute z-30 w-7 h-7 rounded-full border border-dashed flex items-center justify-center bg-black/25 active:scale-90 transition-transform cursor-pointer ${laneColor.border}`}
                  style={{ left: `${strikeX}px`, transform: "translateX(-50%)" }}
                >
                  <div className={`w-2 h-2 rounded-full opacity-60 ${laneColor.bg}`} />
                </button>
              </div>
            );
          })}

          {/* THE SMOOTH SCROLLING NOTES CONTAINER WRAPPER */}
          <div
            ref={notesContainerRef}
            className="absolute top-0 bottom-0 left-0 right-0 z-20 pointer-events-none will-change-transform"
          >
            {notes.map(note => {
              const laneIndex = laneList.indexOf(note.type);
              if (laneIndex === -1) return null;
              
              const laneColor = ACTION_THEMES[note.type];
              const isProcessed = processedNotesRef.current.has(note.id);
              if (isProcessed) return null;

              // Absolute vertical positioning centered in the lane (lane top is 15 + laneIndex * 38, lane is h-10, note is h-6)
              const topPos = 15 + laneIndex * 38 + 8;
              // Static horizontal position inside the scrollable container
              const x = strikeX + note.time * speedScale;
              const isPassed = currentTime > note.time;

              // Do not render notes if they are far off-screen to conserve performance
              const screenX = x - currentTime * speedScale;
              if (screenX < -200 || screenX > 1500) return null;

              return (
                <div
                  key={`node_visual_${note.id}`}
                  className={`absolute h-6 px-2.5 rounded border flex items-center justify-center font-mono font-bold text-[8.5px] uppercase transition-opacity shadow-[0_0_10px_rgba(0,0,0,0.5)] ${
                    isPassed ? "opacity-35" : "opacity-100"
                  } ${laneColor.bg} border-white text-black`}
                  style={{ 
                    left: `${x}px`, 
                    top: `${topPos}px`,
                    transform: "translateX(-50%)" 
                  }}
                >
                  {note.type}
                </div>
              );
            })}
          </div>

          {/* THE CHARACTER HERO PUPPET ON THE TARGET LINE */}
          <div 
            className="absolute z-40 top-3 flex flex-col items-center pointer-events-none"
            style={{ left: `${strikeX - 55}px` }}
          >
            {/* The Puppet Box */}
            <div 
              className={`w-10 h-10 rounded-lg flex items-center justify-center text-[9px] font-mono font-extrabold uppercase text-black transition-all duration-100 ${getGameCharacterPoseStyle()}`}
            >
              {playerActionState === "idle" ? (
                <span className="text-xl">🏃</span>
              ) : (
                <span className="text-[10px] font-mono font-extrabold tracking-wider">{playerActionState}</span>
              )}
            </div>
            
            {/* Soft Shadow indicator */}
            <div 
              className="w-8 h-1 bg-black/60 rounded-full mt-3 transition-all duration-100"
              style={{
                transform: `scaleX(${playerActionState === "jump" ? 0.3 : playerActionState === "duck" ? 1.4 : 1.0})`,
                opacity: playerActionState === "jump" ? 0.2 : 0.8
              }}
            />
          </div>
        </div>

        {/* COMPACT BEAUTIFUL NEON "READY TO RUN" STATUS BADGE */}
        {!isPlaying && notes.length > 0 && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 bg-[#0e121a]/95 border border-cyan-500/30 rounded-xl px-5 py-2.5 shadow-[0_0_20px_rgba(34,211,238,0.25)] flex items-center gap-2.5 animate-bounce-slow border-t-2 border-t-cyan-400">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
            <span className="text-[11px] font-black font-mono text-cyan-400 tracking-wider">
              READY - PRESS SPACE OR PLAY TO RUN
            </span>
          </div>
        )}

        {/* Empty state disclaimer if map has no notes yet */}
        {notes.length === 0 && (
          <div className="absolute inset-0 z-40 bg-black/80 flex flex-col items-center justify-center text-slate-400 text-center p-4">
            <Flame className="w-8 h-8 mb-2 text-cyan-400" />
            <span className="font-bold font-mono text-sm">BEATMAP IS EMPTY!</span>
            <p className="text-xs text-slate-500 max-w-sm mt-1">
              Please go back to the **Editor** tab to run the auto-onset analysis or place notes manually before playtesting.
            </p>
          </div>
        )}
      </div>

      {/* 3. GAMEPLAY INTERACTIVE FOOTER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0f1117] border border-white/10 rounded-lg p-4">
        
        {/* Playback Control elements */}
        <div className="flex items-center gap-3">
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
                  audioRef.current.play().catch(e => console.warn("Audio play fail:", e));
                }
              }
            }}
            className={`px-4 py-2 font-mono font-bold text-xs rounded uppercase cursor-pointer flex items-center gap-1.5 transition-all ${
              isPlaying 
                ? "bg-fuchsia-600 text-white hover:bg-fuchsia-500" 
                : "bg-cyan-500 text-black hover:bg-cyan-400"
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {isPlaying ? "PAUSE" : "START PLAYTEST"}
          </button>

          <button
            onClick={handleResetGame}
            className="p-2 bg-white/5 hover:bg-white/10 text-slate-300 rounded border border-white/10 transition-colors"
            title="Restart"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <div className="font-mono text-xs text-slate-400">
            Time: <span className="text-white font-bold">{currentTime.toFixed(2)}s</span> / {songDuration.toFixed(1)}s
          </div>
        </div>

        {/* Keyboard layout configuration toggle */}
        <div className="flex items-center gap-3">
          <span className="text-[10px] text-slate-500 font-mono uppercase flex items-center gap-1">
            <Keyboard className="w-3.5 h-3.5" />
            Control Scheme:
          </span>
          <div className="flex rounded p-0.5 bg-black/40 border border-white/5 text-[10px] font-mono">
            <button
              onClick={() => setControlScheme("letters")}
              className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                controlScheme === "letters" ? "bg-cyan-500 text-black" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Letters (W, A, S, D, F, Space)
            </button>
            <button
              onClick={() => setControlScheme("numbers")}
              className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                controlScheme === "numbers" ? "bg-cyan-500 text-black" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Numbers (Keys 1 - 6)
            </button>
          </div>
        </div>

        {/* Play trigger pads for mobile/mouse clickers */}
        <div className="flex flex-wrap gap-1.5 justify-end">
          {laneList.map((lane, idx) => {
            const laneColor = ACTION_THEMES[lane];
            return (
              <button
                key={`trigger_pad_${lane}`}
                onClick={() => triggerAction(lane)}
                className={`px-3 py-1.5 text-[10px] font-bold font-mono rounded border cursor-pointer active:scale-95 transition-all ${laneColor.bg} border-white/20 text-black shadow-md flex items-center gap-1.5`}
              >
                <span className="bg-black/35 px-1.5 py-0.5 rounded text-[8px] font-black text-white">{idx + 1}</span>
                {laneColor.actionLabel}
              </button>
            );
          })}
        </div>

      </div>

      {/* 4. KEYBOARD LEGEND GUIDE INFO */}
      <div className="bg-[#0f1117] border border-white/10 rounded-lg p-4 font-mono text-[11px] text-slate-400 leading-relaxed">
        <h5 className="font-bold text-white text-xs mb-1.5 flex items-center gap-1.5">
          <HelpCircle className="w-4 h-4 text-cyan-400" />
          KEYBOARD CONTROLS GUIDE
        </h5>
        {controlScheme === "letters" ? (
          <p>
            Press <kbd className="bg-white/10 px-1 rounded text-white font-bold">W</kbd> for <span className="text-pink-400 font-bold">JUMP</span> | 
            Press <kbd className="bg-white/10 px-1 rounded text-white font-bold">D</kbd> for <span className="text-purple-400 font-bold">PUNCH</span> | 
            Press <kbd className="bg-white/10 px-1 rounded text-white font-bold">A</kbd> for <span className="text-cyan-400 font-bold">SPIN</span> | 
            Press <kbd className="bg-white/10 px-1 rounded text-white font-bold">S</kbd> for <span className="text-yellow-400 font-bold">KICK</span> | 
            Press <kbd className="bg-white/10 px-1 rounded text-white font-bold">F</kbd> for <span className="text-emerald-400 font-bold">DUCK</span> | 
            Press <kbd className="bg-white/10 px-1.5 rounded text-white font-bold">Space</kbd> for <span className="text-orange-400 font-bold">SLIDE</span>.
          </p>
        ) : (
          <p>
            Press keys <kbd className="bg-white/10 px-1 rounded text-white font-bold">1</kbd> to <kbd className="bg-white/10 px-1 rounded text-white font-bold">6</kbd> corresponding to the action lanes from top to bottom.
          </p>
        )}
        <p className="mt-1 text-slate-500 text-[10px]">
          * Press <kbd className="bg-white/10 px-1 rounded text-slate-400 font-bold">P</kbd> to play/pause the playback at any time.
        </p>
      </div>

    </div>
  );
}
