export type TrackType = 'instrument' | 'drum';

export type InstrumentId =
  | 'grand-piano'
  | 'bright-piano'
  | 'honkytonk-piano'
  | 'electric-piano-wurlitzer'
  | 'electric-piano-cp80'
  | 'electric-piano-rhodes'
  | 'clavinet'
  | 'harpsichord'
  | 'celesta'
  | 'drawbar-organ'
  | 'church-organ'
  | 'accordion'
  | 'violin'
  | 'viola'
  | 'cello'
  | 'contrabass'
  | 'pizzicato-strings'
  | 'string-ensemble'
  | 'orchestral-harp'
  | 'marimba'
  | 'kalimba'
  | 'vibraphone'
  | 'xylophone'
  | 'glockenspiel'
  | 'music-box'
  | 'tubular-bells'
  | 'steel-drums'
  | 'timpani'
  | 'acoustic-guitar-nylon'
  | 'acoustic-guitar-steel'
  | 'electric-guitar-clean'
  | 'electric-guitar-jazz'
  | 'overdriven-guitar'
  | 'distortion-guitar'
  | 'banjo'
  | 'electric-bass-finger'
  | 'electric-bass-pick'
  | 'fretless-bass'
  | 'slap-bass'
  | 'acoustic-bass'
  | 'flute'
  | 'pan-flute'
  | 'clarinet'
  | 'oboe'
  | 'recorder'
  | 'alto-sax'
  | 'tenor-sax'
  | 'trumpet'
  | 'trombone'
  | 'french-horn'
  | 'harmonica'
  | 'koto'
  | 'shamisen'
  | 'sitar'
  | 'choir-aahs'
  | 'drum-tr808'
  | 'drum-lm2'
  | 'drum-casio-rz1'
  | 'drum-mfb512'
  | 'drum-cr8000';

export type DrumVoiceKey =
  | 'kick'
  | 'snare'
  | 'clap'
  | 'chh'
  | 'ohh'
  | 'tom'
  | 'rim'
  | 'crash';

export interface DawNote {
  id: string;
  /** MIDI note (21-108) for instrument tracks, or DrumVoiceKey for drum tracks */
  pitch: number | DrumVoiceKey;
  /** Start beat offset relative to the beginning of the clip (0 = start of clip) */
  startBeat: number;
  /** Duration in beats */
  durationBeats: number;
  /** Velocity 1..127 */
  velocity: number;
}

export interface DawClip {
  id: string;
  name: string;
  /** Global start position on the project timeline in beats (0 = Bar 1 Beat 1) */
  startBeat: number;
  /** Length of the clip in beats (e.g. 4, 8, 16) */
  lengthBeats: number;
  notes: DawNote[];
}

export type TrackColorKey = 'amber' | 'sky' | 'emerald' | 'indigo' | 'rose' | 'teal';

export interface DawTrack {
  id: string;
  name: string;
  type: TrackType;
  instrumentId: InstrumentId;
  color: TrackColorKey;
  /** 0.0 to 1.0 */
  volume: number;
  /** -1.0 (left) to +1.0 (right) */
  pan: number;
  /** 0.0 to 1.0 reverb send */
  reverbSend: number;
  muted: boolean;
  soloed: boolean;
  clips: DawClip[];
}

export interface DawProject {
  id: string;
  name: string;
  bpm: number;
  beatsPerBar: number;
  totalBars: number;
  loopEnabled: boolean;
  /** [startBar (1-indexed), endBar (1-indexed inclusive)] */
  loopRange: [number, number];
  tracks: DawTrack[];
  updatedAt: number;
}

export type SnapGridValue = 1 | 0.5 | 0.25;

export type EditorToolMode = 'pencil' | 'erase';

export type InstrumentLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export type ChordQuality = 'maj' | 'min' | '7' | 'maj7' | 'm7' | 'sus4' | 'add9' | 'dim';
