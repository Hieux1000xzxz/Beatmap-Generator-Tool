export type ActionNoteType = "jump" | "punch" | "spin" | "kick" | "duck" | "slide";

export interface ActionNote {
  id: string;
  time: number; // in seconds
  type: ActionNoteType;
}

export interface ActionBeatmap {
  bpm: number;
  notes: ActionNote[];
}

export interface PresetTrack {
  id: string;
  title: string;
  artist: string;
  url: string; // empty for uploaded, or synthesizer style
  duration: number; // in seconds
  bpm: number;
  category: "preset" | "synthesizer" | "upload";
}
