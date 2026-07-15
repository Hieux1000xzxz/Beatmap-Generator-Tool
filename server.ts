import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const app = express();
const PORT = 3000;

// Middleware
app.use(express.json({ limit: "50mb" }));

// Initialize Gemini API
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

if (apiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
} else {
  console.warn("WARNING: GEMINI_API_KEY is not defined. AI Beatmap generation will be unavailable.");
}

// API Endpoint to generate a beatmap via Gemini
app.post("/api/generate-beatmap", async (req, res) => {
  try {
    if (!ai) {
      return res.status(500).json({
        error: "Google Gen AI is not initialized. Please configure GEMINI_API_KEY in secrets.",
      });
    }

    const { title, artist, bpm, duration, difficulty, style, songMood, density } = req.body;

    const parsedBpm = parseFloat(bpm) || 120;
    const parsedDuration = parseFloat(duration) || 60; // default 60 seconds
    const targetDifficulty = difficulty || "Medium";
    const mappingStyle = style || "Balanced";
    const mood = songMood || "Energetic";
    
    // Determine note density (number of beats per second roughly)
    // Easy: ~0.5 - 1 notes/sec
    // Medium: ~1.5 - 2.5 notes/sec
    // Hard: ~3 - 4.5 notes/sec
    // Expert: ~5 - 7 notes/sec
    let minInterval = 0.5; // in seconds
    let maxBeats = 100;
    if (targetDifficulty === "Easy") {
      minInterval = 1.0;
      maxBeats = Math.floor(parsedDuration * 1.0);
    } else if (targetDifficulty === "Medium") {
      minInterval = 0.4;
      maxBeats = Math.floor(parsedDuration * 2.0);
    } else if (targetDifficulty === "Hard") {
      minInterval = 0.22;
      maxBeats = Math.floor(parsedDuration * 3.5);
    } else if (targetDifficulty === "Expert") {
      minInterval = 0.12;
      maxBeats = Math.floor(parsedDuration * 5.5);
    }

    // Limit maximum beat objects to keep response reasonable
    maxBeats = Math.min(maxBeats, 400);

    const systemInstruction = `You are an expert rhythm game developer (for games like osu!, StepMania, DDR, Muse Dash).
Your job is to generate a highly-synchronized list of beat points (hit objects) for a song.
You must output a structured JSON containing:
1. title, artist, bpm, difficulty
2. 'beats' - a sorted array of objects. Each object represents a gameplay note and MUST contain:
   - time: number (precise timestamp in SECONDS from 0 to ${parsedDuration}, rounded to 3 decimal places)
   - lane: integer (0 to 3, representing a 4-lane layout: Left, Down, Up, Right)
   - type: string (one of: 'single', 'hold', 'slider')
   - duration: number (for 'hold' or 'slider' types: length of the hold/slider in seconds, or 0 for 'single')
   - x: number (percentage 0 to 100 representing horizontal screen placement for tap-style play)
   - y: number (percentage 0 to 100 representing vertical screen placement for tap-style play)

Design principles for beat spacing:
- The song BPM is ${parsedBpm}. The interval between quarter beats is ${60 / parsedBpm} seconds.
- Align most note timestamps (time) precisely with musical grid points: whole beats, half beats, or quarter beats (e.g., multiples of ${60 / parsedBpm}, ${30 / parsedBpm}, or ${15 / parsedBpm}).
- For difficulty ${targetDifficulty}, the minimum spacing between notes should be around ${minInterval} seconds.
- Create rhythmic patterns: Use repetitive sequences, symmetrical patterns, sliders for sustained vocals/instruments, and bursts during high-intensity sections matching the theme "${mood}" and style "${mappingStyle}".
- Be creative but make it completely playable! Timestamp order is strictly ASCENDING. Ensure there are no overlapping timings on the exact same lane.
- Generate at least ${Math.floor(maxBeats * 0.7)} and at most ${maxBeats} beats, covering the range from 1.0s to ${parsedDuration - 1.0}s.`;

    const userPrompt = `Please generate a ${targetDifficulty} difficulty beatmap for the song:
Title: "${title}"
Artist: "${artist}"
Duration: ${parsedDuration} seconds
BPM: ${parsedBpm}
Style constraints: "${mappingStyle}" style, "${mood}" mood, with a target density of ${density || "normal"}.
Ensure the generated notes follow the music grid lines. Return JSON conforming to the schema.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: userPrompt,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["title", "artist", "bpm", "difficulty", "beats"],
          properties: {
            title: { type: Type.STRING },
            artist: { type: Type.STRING },
            bpm: { type: Type.NUMBER },
            difficulty: { type: Type.STRING },
            beats: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ["time", "lane", "type", "x", "y"],
                properties: {
                  time: { type: Type.NUMBER, description: "Seconds from starting point, e.g., 4.250" },
                  lane: { type: Type.INTEGER, description: "Lane index (0 to 3)" },
                  type: { type: Type.STRING, description: "single, hold, or slider" },
                  duration: { type: Type.NUMBER, description: "For hold/slider, length in seconds. Default is 0." },
                  x: { type: Type.NUMBER, description: "Horizontal percent (0-100)" },
                  y: { type: Type.NUMBER, description: "Vertical percent (0-100)" },
                },
              },
            },
          },
        },
      },
    });

    const contentText = response.text;
    if (!contentText) {
      throw new Error("No response text returned from Gemini API.");
    }

    const beatmapData = JSON.parse(contentText);
    
    // Sort beats by time to ensure playability
    if (beatmapData && Array.isArray(beatmapData.beats)) {
      beatmapData.beats.sort((a: any, b: any) => a.time - b.time);
    }

    return res.json(beatmapData);
  } catch (error: any) {
    console.error("Beatmap generation error:", error);
    return res.status(500).json({
      error: "Failed to generate beatmap: " + error.message,
    });
  }
});

// Proxy endpoint to fetch remote audio files and bypass CORS restrictions
app.get("/api/proxy-audio", async (req, res) => {
  const audioUrl = req.query.url as string;
  if (!audioUrl) {
    return res.status(400).send("Missing url parameter");
  }

  try {
    const response = await fetch(audioUrl);
    if (!response.ok) {
      return res.status(response.status).send(`Failed to fetch audio: ${response.statusText}`);
    }

    // Set CORS headers so the browser allows Web Audio API decoding
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Content-Type", response.headers.get("Content-Type") || "audio/mpeg");

    // Convert response arrayBuffer into a buffer and send
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    res.send(buffer);
  } catch (error: any) {
    console.error("Audio proxy failure:", error);
    res.status(500).send(`Internal audio proxy error: ${error.message}`);
  }
});

// Serve frontend with Vite middleware in development or static in production
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
