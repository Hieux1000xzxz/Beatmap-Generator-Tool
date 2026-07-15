import { useEffect, useRef } from "react";

interface AudioVisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  accentColor?: string;
  className?: string;
}

export default function AudioVisualizer({
  analyser,
  isPlaying,
  accentColor = "#06b6d4", // cyan-500
  className = "",
}: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Handle resizing
    const resizeCanvas = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      canvas.width = (rect?.width || 800) * window.devicePixelRatio;
      canvas.height = (rect?.height || 120) * window.devicePixelRatio;
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    };
    
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    // Set up arrays for analyser
    const bufferLength = analyser ? analyser.frequencyBinCount : 128;
    const dataArray = new Uint8Array(bufferLength);

    // Noise wave generator for idle state
    let idlePhase = 0;

    const draw = () => {
      const width = canvas.width / window.devicePixelRatio;
      const height = canvas.height / window.devicePixelRatio;

      // Clear with elegant dark transparent background matching (#090b0e / #0f1117)
      ctx.fillStyle = "rgba(9, 11, 23, 0.25)"; 
      ctx.fillRect(0, 0, width, height);

      if (analyser && isPlaying) {
        // Fetch real frequency data
        analyser.getByteFrequencyData(dataArray);

        const barWidth = (width / bufferLength) * 2.2;
        let x = 0;

        // Visual enhancement: Draw glowing ambient behind the bars
        ctx.shadowBlur = 12;
        ctx.shadowColor = accentColor;

        // Draw frequency bars
        for (let i = 0; i < bufferLength; i++) {
          const value = dataArray[i];
          const percent = value / 255;
          const barHeight = percent * height * 0.85 + 2;

          // Multi-color gradient matching Geometric Balance (Cyan to Fuchsia)
          const gradient = ctx.createLinearGradient(0, height, 0, height - barHeight);
          gradient.addColorStop(0, "rgba(6, 182, 212, 0.1)"); // cyan-500 transparent
          gradient.addColorStop(0.5, accentColor);
          gradient.addColorStop(1, "#d946ef"); // fuchsia-500

          ctx.fillStyle = gradient;
          ctx.fillRect(x, height - barHeight, barWidth - 1, barHeight);

          x += barWidth;
        }
        
        ctx.shadowBlur = 0; // reset
      } else {
        // Draw elegant, smooth ambient wave while idle or loaded without audio analyser active
        ctx.beginPath();
        ctx.lineWidth = 2;
        ctx.strokeStyle = isPlaying ? accentColor : "rgba(6, 182, 212, 0.4)";
        
        // Glow effect
        ctx.shadowBlur = isPlaying ? 10 : 0;
        ctx.shadowColor = accentColor;

        const points = 40;
        const spacing = width / (points - 1);
        idlePhase += isPlaying ? 0.15 : 0.02;

        for (let i = 0; i < points; i++) {
          const x = i * spacing;
          // Composite mathematical sine wave for organic ambient motion
          const amplitude = isPlaying ? height * 0.35 : height * 0.12;
          const y1 = Math.sin(i * 0.2 + idlePhase) * amplitude;
          const y2 = Math.cos(i * 0.15 - idlePhase * 0.5) * (amplitude * 0.5);
          const y = height / 2 + y1 + y2;

          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        
        // Draw secondary softer backwave using fuchsia
        ctx.beginPath();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(217, 70, 239, 0.35)"; // softer fuchsia wave
        ctx.shadowBlur = 0;
        for (let i = 0; i < points; i++) {
          const x = i * spacing;
          const amplitude = isPlaying ? height * 0.25 : height * 0.08;
          const y1 = Math.cos(i * 0.25 + idlePhase * 1.2) * amplitude;
          const y = height / 2 + y1;

          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      }

      animationRef.current = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [analyser, isPlaying, accentColor]);

  return (
    <div id="visualizer-container" className={`relative bg-[#090b0e] border border-white/10 rounded overflow-hidden h-28 ${className}`}>
      <canvas ref={canvasRef} className="block w-full h-full" />
      <div className="absolute top-2 left-3 flex items-center gap-1.5 pointer-events-none">
        <span className={`w-2 h-2 rounded-full ${isPlaying ? "bg-cyan-400 animate-pulse" : "bg-slate-600"}`} />
        <span className="text-[10px] font-mono text-slate-400 uppercase tracking-widest font-bold">
          {isPlaying ? "Live Signal" : "Engine Idle"}
        </span>
      </div>
    </div>
  );
}
