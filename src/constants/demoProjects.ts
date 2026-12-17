import type { DawNote, DawProject, DrumVoiceKey } from '../types/daw';

const STORAGE_KEY = 'studionote_daw_projects_v1';
const ACTIVE_ID_KEY = 'studionote_daw_active_id_v1';

let idCounter = 1;
export function createId(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

function makeChordNotes(
  chords: Array<{ startBeat: number; durationBeats: number; pitches: number[]; velocity?: number }>
): DawNote[] {
  const out: DawNote[] = [];
  for (const chord of chords) {
    for (const pitch of chord.pitches) {
      out.push({
        id: createId('n'),
        pitch,
        startBeat: chord.startBeat,
        durationBeats: chord.durationBeats,
        velocity: chord.velocity ?? 88,
      });
    }
  }
  return out;
}

export function createDemoProject(): DawProject {
  return {
    id: 'demo_lofi_night_walk',
    name: '밤의 산책 (Lo-Fi Piano & Groove)',
    bpm: 92,
    beatsPerBar: 4,
    totalBars: 8,
    loopEnabled: true,
    loopRange: [1, 4],
    updatedAt: Date.now(),
    tracks: [
      {
        id: 'track_chords',
        name: '피아노 화음 (Chords)',
        type: 'instrument',
        instrumentId: 'grand-piano',
        color: 'amber',
        volume: 0.78,
        pan: -0.1,
        reverbSend: 0.28,
        muted: false,
        soloed: false,
        clips: [
          {
            id: 'clip_chords_1',
            name: 'Am7 · Fmaj7 · Cmaj7 · G',
            startBeat: 0,
            lengthBeats: 16,
            notes: makeChordNotes([
              // Bar 1: Am7
              { startBeat: 0, durationBeats: 3.5, pitches: [57, 60, 64, 67], velocity: 82 },
              // Bar 2: Fmaj7
              { startBeat: 4, durationBeats: 3.5, pitches: [53, 57, 60, 64], velocity: 80 },
              // Bar 3: Cmaj7
              { startBeat: 8, durationBeats: 3.5, pitches: [60, 64, 67, 71], velocity: 84 },
              // Bar 4: G6/G7
              { startBeat: 12, durationBeats: 3.5, pitches: [55, 59, 62, 65], velocity: 80 },
            ]),
          },
        ],
      },
      {
        id: 'track_melody',
        name: '피아노 멜로디 (Lead)',
        type: 'instrument',
        instrumentId: 'grand-piano',
        color: 'sky',
        volume: 0.85,
        pan: 0.15,
        reverbSend: 0.32,
        muted: false,
        soloed: false,
        clips: [
          {
            id: 'clip_melody_1',
            name: '메인 테마 A',
            startBeat: 0,
            lengthBeats: 16,
            notes: [
              { id: createId('n'), pitch: 72, startBeat: 0, durationBeats: 0.75, velocity: 96 },
              { id: createId('n'), pitch: 76, startBeat: 0.75, durationBeats: 0.75, velocity: 92 },
              { id: createId('n'), pitch: 79, startBeat: 1.5, durationBeats: 1.5, velocity: 100 },
              { id: createId('n'), pitch: 76, startBeat: 3, durationBeats: 0.75, velocity: 86 },

              { id: createId('n'), pitch: 77, startBeat: 4, durationBeats: 1, velocity: 94 },
              { id: createId('n'), pitch: 76, startBeat: 5, durationBeats: 1, velocity: 88 },
              { id: createId('n'), pitch: 72, startBeat: 6, durationBeats: 1.5, velocity: 90 },

              { id: createId('n'), pitch: 71, startBeat: 8, durationBeats: 0.75, velocity: 94 },
              { id: createId('n'), pitch: 72, startBeat: 8.75, durationBeats: 0.75, velocity: 90 },
              { id: createId('n'), pitch: 76, startBeat: 9.5, durationBeats: 1.5, velocity: 98 },
              { id: createId('n'), pitch: 79, startBeat: 11, durationBeats: 0.75, velocity: 92 },

              { id: createId('n'), pitch: 74, startBeat: 12, durationBeats: 1.5, velocity: 92 },
              { id: createId('n'), pitch: 72, startBeat: 13.5, durationBeats: 0.75, velocity: 86 },
              { id: createId('n'), pitch: 71, startBeat: 14.5, durationBeats: 1, velocity: 84 },
            ],
          },
        ],
      },
      {
        id: 'track_bass',
        name: '일렉 베이스',
        type: 'instrument',
        instrumentId: 'electric-bass-finger',
        color: 'emerald',
        volume: 0.82,
        pan: 0,
        reverbSend: 0.05,
        muted: false,
        soloed: false,
        clips: [
          {
            id: 'clip_bass_1',
            name: '그루브 베이스',
            startBeat: 0,
            lengthBeats: 16,
            notes: [
              { id: createId('n'), pitch: 45, startBeat: 0, durationBeats: 1.5, velocity: 102 },
              { id: createId('n'), pitch: 45, startBeat: 2.5, durationBeats: 1, velocity: 90 },
              { id: createId('n'), pitch: 41, startBeat: 4, durationBeats: 1.5, velocity: 100 },
              { id: createId('n'), pitch: 41, startBeat: 6.5, durationBeats: 1, velocity: 88 },
              { id: createId('n'), pitch: 48, startBeat: 8, durationBeats: 1.5, velocity: 102 },
              { id: createId('n'), pitch: 48, startBeat: 10.5, durationBeats: 1, velocity: 90 },
              { id: createId('n'), pitch: 43, startBeat: 12, durationBeats: 1.5, velocity: 100 },
              { id: createId('n'), pitch: 43, startBeat: 14.5, durationBeats: 1, velocity: 92 },
            ],
          },
        ],
      },
      {
        id: 'track_drums',
        name: '드럼 머신',
        type: 'drum',
        instrumentId: 'drum-tr808',
        color: 'rose',
        volume: 0.86,
        pan: 0,
        reverbSend: 0.14,
        muted: false,
        soloed: false,
        clips: [
          {
            id: 'clip_drums_1',
            name: '808 로파이 비트',
            startBeat: 0,
            lengthBeats: 16,
            notes: createDrumPatternNotes('lofi', 4),
          },
        ],
      },
    ],
  };
}

export function createBlankProject(): DawProject {
  return {
    id: createId('proj'),
    name: '새 프로젝트',
    bpm: 105,
    beatsPerBar: 4,
    totalBars: 8,
    loopEnabled: true,
    loopRange: [1, 4],
    updatedAt: Date.now(),
    tracks: [
      {
        id: createId('trk'),
        name: '피아노 멜로디',
        type: 'instrument',
        instrumentId: 'grand-piano',
        color: 'sky',
        volume: 0.85,
        pan: 0,
        reverbSend: 0.25,
        muted: false,
        soloed: false,
        clips: [
          {
            id: createId('clip'),
            name: '패턴 1',
            startBeat: 0,
            lengthBeats: 16,
            notes: [],
          },
        ],
      },
      {
        id: createId('trk'),
        name: '피아노 화음',
        type: 'instrument',
        instrumentId: 'grand-piano',
        color: 'amber',
        volume: 0.78,
        pan: -0.08,
        reverbSend: 0.28,
        muted: false,
        soloed: false,
        clips: [
          {
            id: createId('clip'),
            name: '코드 진행',
            startBeat: 0,
            lengthBeats: 16,
            notes: [],
          },
        ],
      },
      {
        id: createId('trk'),
        name: '드럼 머신',
        type: 'drum',
        instrumentId: 'drum-tr808',
        color: 'rose',
        volume: 0.85,
        pan: 0,
        reverbSend: 0.12,
        muted: false,
        soloed: false,
        clips: [
          {
            id: createId('clip'),
            name: '드럼 비트',
            startBeat: 0,
            lengthBeats: 16,
            notes: [],
          },
        ],
      },
    ],
  };
}

export type DrumPresetId = 'lofi' | 'house' | 'pop' | 'trap';

export const DRUM_PATTERN_PRESETS: Array<{ id: DrumPresetId; label: string }> = [
  { id: 'lofi', label: '로파이 그루브' },
  { id: 'house', label: '포온더플로어 하우스' },
  { id: 'pop', label: '팝 록 비트' },
  { id: 'trap', label: '트랩 하프타임' },
];

export function createDrumPatternNotes(preset: DrumPresetId, bars = 1): DawNote[] {
  const stepPatterns: Record<DrumPresetId, Partial<Record<DrumVoiceKey, number[]>>> = {
    lofi: {
      kick: [0, 3, 7, 10],
      snare: [4, 12],
      chh: [0, 2, 4, 6, 8, 10, 12, 14],
      ohh: [14],
      rim: [7, 15],
    },
    house: {
      kick: [0, 4, 8, 12],
      clap: [4, 12],
      chh: [2, 6, 10, 14],
      ohh: [6, 14],
      rim: [3, 11],
    },
    pop: {
      kick: [0, 6, 8, 10],
      snare: [4, 12],
      chh: [0, 2, 4, 6, 8, 10, 12, 14],
      crash: [0],
    },
    trap: {
      kick: [0, 6, 10, 13],
      snare: [8],
      clap: [8],
      chh: [0, 2, 4, 5, 6, 8, 10, 11, 12, 14, 15],
      ohh: [14],
    },
  };

  const pattern = stepPatterns[preset];
  const notes: DawNote[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const barOffset = bar * 4;
    for (const [voice, steps] of Object.entries(pattern) as Array<[DrumVoiceKey, number[]]>) {
      for (const step of steps) {
        if (voice === 'crash' && bar > 0) continue;
        notes.push({
          id: createId('dn'),
          pitch: voice,
          startBeat: barOffset + step * 0.25,
          durationBeats: 0.25,
          velocity: step % 4 === 0 ? 112 : 88,
        });
      }
    }
  }
  return notes;
}

export function loadSavedProjects(): DawProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [createDemoProject()];
    const parsed = JSON.parse(raw) as DawProject[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [createDemoProject()];
    return parsed;
  } catch {
    return [createDemoProject()];
  }
}

export function saveProjectsList(projects: DawProject[], activeId: string) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    localStorage.setItem(ACTIVE_ID_KEY, activeId);
  } catch {
    // ignore storage quota errors
  }
}

export function loadActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}
