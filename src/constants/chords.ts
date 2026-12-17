import type { ChordQuality } from '../types/daw';

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export const CHORD_INTERVALS: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  sus4: [0, 5, 7],
  add9: [0, 4, 7, 14],
  dim: [0, 3, 6],
};

export const CHORD_QUALITY_LABELS: Record<ChordQuality, string> = {
  maj: 'Major',
  min: 'Minor',
  '7': 'Dom 7',
  maj7: 'Maj 7',
  m7: 'Min 7',
  sus4: 'Sus 4',
  add9: 'Add 9',
  dim: 'Dim',
};

export function midiToNoteName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  return `${note}${octave}`;
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function buildChordFromRootMidi(rootMidi: number, quality: ChordQuality, inversion = 0): number[] {
  const intervals = CHORD_INTERVALS[quality];
  const notes = intervals.map((interval) => rootMidi + interval);
  for (let i = 0; i < inversion && i < notes.length; i++) {
    notes[i] += 12;
  }
  return notes.sort((a, b) => a - b);
}

export interface ChordProgressionStep {
  label: string;
  rootOffset: number; // semitones from C (0=C, 2=D, 4=E, 5=F, 7=G, 9=A, 11=B)
  quality: ChordQuality;
}

export interface ChordProgressionPreset {
  id: string;
  name: string;
  subtitle: string;
  steps: ChordProgressionStep[];
}

export const CHORD_PROGRESSION_PRESETS: ChordProgressionPreset[] = [
  {
    id: 'pop-1564',
    name: '팝 발라드 (I - V - vi - IV)',
    subtitle: 'C · G · Am · F',
    steps: [
      { label: 'C', rootOffset: 0, quality: 'maj' },
      { label: 'G', rootOffset: 7, quality: 'maj' },
      { label: 'Am', rootOffset: 9, quality: 'min' },
      { label: 'F', rootOffset: 5, quality: 'maj' },
    ],
  },
  {
    id: 'lofi-6415',
    name: '로파이 감성 (vi7 - IVmaj7 - I - V)',
    subtitle: 'Am7 · Fmaj7 · Cmaj7 · G',
    steps: [
      { label: 'Am7', rootOffset: 9, quality: 'm7' },
      { label: 'Fmaj7', rootOffset: 5, quality: 'maj7' },
      { label: 'Cmaj7', rootOffset: 0, quality: 'maj7' },
      { label: 'G', rootOffset: 7, quality: 'maj' },
    ],
  },
  {
    id: 'jazz-251',
    name: '재즈 투-파이브-원 (ii7 - V7 - Imaj7)',
    subtitle: 'Dm7 · G7 · Cmaj7 · Am7',
    steps: [
      { label: 'Dm7', rootOffset: 2, quality: 'm7' },
      { label: 'G7', rootOffset: 7, quality: '7' },
      { label: 'Cmaj7', rootOffset: 0, quality: 'maj7' },
      { label: 'Am7', rootOffset: 9, quality: 'm7' },
    ],
  },
  {
    id: 'emotional-4536',
    name: '감성 알앤비 (IVmaj7 - V7 - iii7 - vi7)',
    subtitle: 'Fmaj7 · G7 · Em7 · Am7',
    steps: [
      { label: 'Fmaj7', rootOffset: 5, quality: 'maj7' },
      { label: 'G7', rootOffset: 7, quality: '7' },
      { label: 'Em7', rootOffset: 4, quality: 'm7' },
      { label: 'Am7', rootOffset: 9, quality: 'm7' },
    ],
  },
];
