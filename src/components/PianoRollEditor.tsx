import { useEffect, useRef, useState } from 'react';
import { Eraser, Layers, Pencil, Sparkles, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import {
  CHORD_PROGRESSION_PRESETS,
  CHORD_QUALITY_LABELS,
  NOTE_NAMES,
  buildChordFromRootMidi,
  isBlackKey,
  midiToNoteName,
} from '../constants/chords';
import { createId } from '../constants/demoProjects';
import { MELODIC_INSTRUMENT_GROUPS, TRACK_COLOR_STYLES, getInstrumentDef } from '../constants/instruments';
import type {
  ChordQuality,
  DawClip,
  DawNote,
  DawTrack,
  EditorToolMode,
  InstrumentId,
  SnapGridValue,
} from '../types/daw';

interface PianoRollEditorProps {
  track: DawTrack;
  clip: DawClip | null;
  bpm: number;
  snapGrid: SnapGridValue;
  currentBeat: number;
  isRecording: boolean;
  onCreateClip: (trackId: string, startBeat: number) => void;
  onChangeInstrument: (trackId: string, instrumentId: InstrumentId) => void;
  onUpdateClipNotes: (trackId: string, clipId: string, notes: DawNote[]) => void;
  onPreviewNote: (trackId: string, pitch: number, velocity?: number) => void;
  onPreviewChord: (trackId: string, pitches: number[], velocity?: number) => void;
}

const MIN_MIDI = 36; // C2
const MAX_MIDI = 84; // C6
const ROW_H = 18;
const DEFAULT_BEAT_W = 84;
const MIN_BEAT_W = 36;
const MAX_BEAT_W = 240;
const MIN_DURATION = 0.02;
const MAX_DURATION = 64;

function clampDuration(val: number): number {
  return Math.max(MIN_DURATION, Math.min(MAX_DURATION, Math.round(val * 100) / 100));
}

export function PianoRollEditor({
  track,
  clip,
  bpm,
  snapGrid,
  currentBeat,
  isRecording,
  onCreateClip,
  onChangeInstrument,
  onUpdateClipNotes,
  onPreviewNote,
  onPreviewChord,
}: PianoRollEditorProps) {
  const [toolMode, setToolMode] = useState<EditorToolMode>('pencil');
  const [chordMode, setChordMode] = useState(false);
  const [chordQuality, setChordQuality] = useState<ChordQuality>('maj7');
  const [chordInversion, setChordInversion] = useState(0);
  const [defaultDuration, setDefaultDuration] = useState<number>(1);
  const [freeLength, setFreeLength] = useState(true);
  const [beatWidth, setBeatWidth] = useState<number>(DEFAULT_BEAT_W);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [selectedProgressionId, setSelectedProgressionId] = useState<string>(
    CHORD_PROGRESSION_PRESETS[0].id
  );

  // Local draft string for smooth manual duration input
  const [durationDraft, setDurationDraft] = useState('');
  const isEditingDurationInputRef = useRef(false);

  const gridScrollRef = useRef<HTMLDivElement>(null);

  const [noteDrag, setNoteDrag] = useState<{
    mode: 'move' | 'resize' | 'draw';
    noteId: string;
    noteIds: string[];
    originX: number;
    originY: number;
    gridLeft: number;
    initialStartBeat: number;
    initialPitch: number;
    initialDuration: number;
    initialSnapshots: Record<string, { startBeat: number; pitch: number; durationBeats: number }>;
    lastPreviewPitch: number;
    hasMoved: boolean;
  } | null>(null);

  const noteDragRef = useRef(noteDrag);
  noteDragRef.current = noteDrag;

  // Keep latest props in refs for window-level drag listeners
  const dragContextRef = useRef({
    clip,
    trackId: track.id,
    snapGrid,
    freeLength,
    beatWidth,
    selectedNoteIds,
    onUpdateClipNotes,
    onPreviewNote,
  });
  dragContextRef.current = {
    clip,
    trackId: track.id,
    snapGrid,
    freeLength,
    beatWidth,
    selectedNoteIds,
    onUpdateClipNotes,
    onPreviewNote,
  };

  // Prune missing note IDs when clip changes
  useEffect(() => {
    if (!clip) {
      setSelectedNoteIds([]);
      return;
    }
    const existing = new Set(clip.notes.map((n) => n.id));
    setSelectedNoteIds((prev) => {
      const next = prev.filter((id) => existing.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [clip]);

  const primarySelectedId = selectedNoteIds[selectedNoteIds.length - 1] ?? null;
  const primarySelectedNote =
    clip?.notes.find((n) => n.id === primarySelectedId) ?? null;

  useEffect(() => {
    if (isEditingDurationInputRef.current) return;
    if (primarySelectedNote) {
      setDurationDraft(String(Number(primarySelectedNote.durationBeats.toFixed(2))));
    } else {
      setDurationDraft('');
    }
  }, [primarySelectedNote]);

  const isDraggingNote = noteDrag !== null;

  useEffect(() => {
    if (!isDraggingNote) return;

    const handleWindowPointerMove = (e: PointerEvent) => {
      const activeDrag = noteDragRef.current;
      const {
        clip: curClip,
        trackId,
        snapGrid: grid,
        freeLength: isFree,
        beatWidth: pxPerBeat,
        onUpdateClipNotes: updateNotes,
        onPreviewNote: preview,
      } = dragContextRef.current;
      if (!activeDrag || !curClip) return;

      const dx = e.clientX - activeDrag.originX;
      const dy = e.clientY - activeDrag.originY;

      if (!activeDrag.hasMoved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        activeDrag.hasMoved = true;
      }

      if (activeDrag.mode === 'move') {
        // Free position ON by default when freeLength (자유 배치) is ON; Shift temporarily snaps to grid
        const freeMove = isFree ? !e.shiftKey : e.shiftKey || e.altKey;
        const step = freeMove ? 0.01 : grid;
        const deltaBeats = freeMove
          ? dx / pxPerBeat
          : Math.round(dx / (pxPerBeat * step)) * step;
        const deltaPitch = -Math.round(dy / ROW_H);

        const targetSet = new Set(activeDrag.noteIds);
        const rawPrimaryStart = activeDrag.initialStartBeat + deltaBeats;
        const snappedPrimaryStart = freeMove
          ? Math.round(rawPrimaryStart * 100) / 100
          : Math.round(rawPrimaryStart / step) * step;
        const clampedPrimaryStart = Math.max(
          0,
          Math.min(curClip.lengthBeats - 0.02, Math.round(snappedPrimaryStart * 100) / 100)
        );
        const appliedDeltaBeat = clampedPrimaryStart - activeDrag.initialStartBeat;

        const nextPrimaryPitch = Math.max(
          MIN_MIDI,
          Math.min(MAX_MIDI, activeDrag.initialPitch + deltaPitch)
        );
        const appliedDeltaPitch = nextPrimaryPitch - activeDrag.initialPitch;

        if (nextPrimaryPitch !== activeDrag.lastPreviewPitch) {
          preview(trackId, nextPrimaryPitch, 92);
          activeDrag.lastPreviewPitch = nextPrimaryPitch;
        }

        let changed = false;
        const nextNotes = curClip.notes.map((n) => {
          if (!targetSet.has(n.id)) return n;
          const snap = activeDrag.initialSnapshots[n.id];
          if (!snap) return n;
          const nextStart = Math.max(
            0,
            Math.min(
              curClip.lengthBeats - 0.02,
              Math.round((snap.startBeat + appliedDeltaBeat) * 100) / 100
            )
          );
          const nextPitch = Math.max(
            MIN_MIDI,
            Math.min(MAX_MIDI, snap.pitch + appliedDeltaPitch)
          );
          if (n.startBeat !== nextStart || Number(n.pitch) !== nextPitch) {
            changed = true;
            return { ...n, startBeat: nextStart, pitch: nextPitch };
          }
          return n;
        });

        if (changed) {
          updateNotes(trackId, curClip.id, nextNotes);
        }
      } else if (activeDrag.mode === 'draw') {
        if (!activeDrag.hasMoved && Math.abs(dx) < 5) return;
        // Free length ON by default: smooth 0.01-beat continuous unless Shift snaps to grid
        const useFree = isFree ? !e.shiftKey : e.shiftKey || e.altKey;
        const pointerBeat = (e.clientX - activeDrag.gridLeft) / pxPerBeat;
        const rawSpan = Math.max(MIN_DURATION, pointerBeat - activeDrag.initialStartBeat);
        const nextDur = useFree
          ? clampDuration(rawSpan)
          : clampDuration(Math.max(grid, Math.round(rawSpan / grid) * grid));

        const targetSet = new Set(activeDrag.noteIds);
        const firstNote = curClip.notes.find((n) => n.id === activeDrag.noteId);
        if (!firstNote || firstNote.durationBeats === nextDur) return;

        updateNotes(
          trackId,
          curClip.id,
          curClip.notes.map((n) => (targetSet.has(n.id) ? { ...n, durationBeats: nextDur } : n))
        );
      } else {
        // Resize mode: smooth 0.01-beat continuous when freeLength ON (Shift temporarily snaps)
        const useFree = isFree ? !e.shiftKey : e.shiftKey || e.altKey;
        const rawDur = useFree
          ? activeDrag.initialDuration + dx / pxPerBeat
          : activeDrag.initialDuration + Math.round(dx / (pxPerBeat * grid)) * grid;
        const nextPrimaryDur = useFree
          ? clampDuration(rawDur)
          : clampDuration(Math.max(Math.min(0.125, grid), rawDur));
        const deltaDur = nextPrimaryDur - activeDrag.initialDuration;

        const targetSet = new Set(activeDrag.noteIds);
        let changed = false;
        const nextNotes = curClip.notes.map((n) => {
          if (!targetSet.has(n.id)) return n;
          const snap = activeDrag.initialSnapshots[n.id];
          const baseDur = snap ? snap.durationBeats : activeDrag.initialDuration;
          const computed = clampDuration(baseDur + deltaDur);
          if (n.durationBeats !== computed) {
            changed = true;
            return { ...n, durationBeats: computed };
          }
          return n;
        });

        if (changed) {
          updateNotes(trackId, curClip.id, nextNotes);
        }
      }
    };

    const handleWindowPointerUp = () => {
      setNoteDrag(null);
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, [isDraggingNote]);

  // Delete selected notes with Delete / Backspace & Select All with Ctrl+A
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      const {
        clip: curClip,
        trackId,
        selectedNoteIds: selIds,
        onUpdateClipNotes: updateNotes,
      } = dragContextRef.current;
      if (!curClip) return;

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') {
        if (curClip.notes.length === 0) return;
        e.preventDefault();
        setSelectedNoteIds(curClip.notes.map((n) => n.id));
        return;
      }

      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (selIds.length === 0) return;
      const delSet = new Set(selIds);
      if (!curClip.notes.some((n) => delSet.has(n.id))) return;
      e.preventDefault();
      updateNotes(
        trackId,
        curClip.id,
        curClip.notes.filter((n) => !delSet.has(n.id))
      );
      setSelectedNoteIds([]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Center scroll around C4 (MIDI 60) when opening
  useEffect(() => {
    const el = gridScrollRef.current;
    if (!el) return;
    const c4Index = MAX_MIDI - 60;
    el.scrollTop = Math.max(0, c4Index * ROW_H - el.clientHeight / 2);
  }, [track.id]);

  const pitchesDesc: number[] = [];
  for (let m = MAX_MIDI; m >= MIN_MIDI; m--) {
    pitchesDesc.push(m);
  }

  const instDef = getInstrumentDef(track.instrumentId);
  const colorStyle = TRACK_COLOR_STYLES[track.color];

  if (!clip) {
    return (
      <div className="flex-1 bg-[#0f172a] flex flex-col items-center justify-center p-8 text-center">
        <p className="text-sm font-medium text-slate-200 mb-1">
          선택된 클립이 없습니다 ({track.name})
        </p>
        <p className="text-xs text-slate-400 mb-4">
          타임라인에서 클립을 클릭하거나 새 클립을 만들어 피아노 노트를 찍어보세요.
        </p>
        <button
          type="button"
          onClick={() => onCreateClip(track.id, 0)}
          className="px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
        >
          1마디부터 새 클립 만들기
        </button>
      </div>
    );
  }

  const maxNoteEndBeat = clip.notes.reduce(
    (maxEnd, n) => Math.max(maxEnd, n.startBeat + n.durationBeats),
    clip.lengthBeats
  );
  const displayBeats = Math.max(clip.lengthBeats, Math.ceil(maxNoteEndBeat));
  const totalSteps = Math.max(1, Math.round(displayBeats / snapGrid));
  const gridWidth = displayBeats * beatWidth;
  const localPlayheadBeat = currentBeat - clip.startBeat;
  const showPlayhead = localPlayheadBeat >= 0 && localPlayheadBeat <= displayBeats;

  const selectedSet = new Set(selectedNoteIds);
  const selectedNotes = clip.notes.filter((n) => selectedSet.has(n.id));
  const sameBeatChordIds = primarySelectedNote
    ? clip.notes
        .filter((n) => Math.abs(n.startBeat - primarySelectedNote.startBeat) < 0.02)
        .map((n) => n.id)
    : [];

  const handleUpdateSelectedDurations = (nextDuration: number, targetIds?: string[]) => {
    const idsToUpdate = new Set(targetIds ?? selectedNoteIds);
    if (idsToUpdate.size === 0) return;
    const clamped = clampDuration(nextDuration);
    onUpdateClipNotes(
      track.id,
      clip.id,
      clip.notes.map((n) => (idsToUpdate.has(n.id) ? { ...n, durationBeats: clamped } : n))
    );
  };

  const handleShiftSelectedStartBeats = (deltaBeat: number) => {
    if (selectedNoteIds.length === 0) return;
    const idsToUpdate = new Set(selectedNoteIds);
    onUpdateClipNotes(
      track.id,
      clip.id,
      clip.notes.map((n) => {
        if (!idsToUpdate.has(n.id)) return n;
        const nextStart = Math.max(
          0,
          Math.min(clip.lengthBeats - 0.02, Math.round((n.startBeat + deltaBeat) * 100) / 100)
        );
        return { ...n, startBeat: nextStart };
      })
    );
  };

  const handleScaleSelectedDurations = (factor: number) => {
    if (selectedNoteIds.length === 0) return;
    const idsToUpdate = new Set(selectedNoteIds);
    onUpdateClipNotes(
      track.id,
      clip.id,
      clip.notes.map((n) =>
        idsToUpdate.has(n.id) ? { ...n, durationBeats: clampDuration(n.durationBeats * factor) } : n
      )
    );
  };

  const handleGridPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || toolMode === 'erase') return;
    e.preventDefault();

    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    const y = Math.max(0, e.clientY - rect.top);

    const rowIdx = Math.min(pitchesDesc.length - 1, Math.floor(y / ROW_H));
    const pitch = pitchesDesc[rowIdx];
    const rawBeat = x / beatWidth;
    const freePlace = e.shiftKey || e.altKey;
    const step = freePlace ? 0.01 : snapGrid;
    const startBeat = Math.max(
      0,
      Math.min(
        clip.lengthBeats - 0.05,
        freePlace
          ? Math.round(rawBeat * 100) / 100
          : Math.round((Math.floor(rawBeat / step) * step) * 100) / 100
      )
    );

    if (chordMode) {
      const chordPitches = buildChordFromRootMidi(pitch, chordQuality, chordInversion).filter(
        (p) => p >= MIN_MIDI && p <= MAX_MIDI
      );
      const dur = clampDuration(defaultDuration);
      const added: DawNote[] = chordPitches.map((p) => ({
        id: createId('n'),
        pitch: p,
        startBeat,
        durationBeats: dur,
        velocity: 92,
      }));
      onUpdateClipNotes(track.id, clip.id, [...clip.notes, ...added]);
      if (added[0]) {
        const snapshots: Record<string, { startBeat: number; pitch: number; durationBeats: number }> = {};
        added.forEach((n) => {
          snapshots[n.id] = { startBeat: n.startBeat, pitch: Number(n.pitch), durationBeats: n.durationBeats };
        });
        setSelectedNoteIds(added.map((n) => n.id));
        setNoteDrag({
          mode: 'draw',
          noteId: added[0].id,
          noteIds: added.map((n) => n.id),
          originX: e.clientX,
          originY: e.clientY,
          gridLeft: rect.left,
          initialStartBeat: startBeat,
          initialPitch: pitch,
          initialDuration: added[0].durationBeats,
          initialSnapshots: snapshots,
          lastPreviewPitch: pitch,
          hasMoved: false,
        });
      }
      onPreviewChord(track.id, chordPitches, 92);
    } else {
      const dur = clampDuration(defaultDuration);
      const newNote: DawNote = {
        id: createId('n'),
        pitch,
        startBeat,
        durationBeats: dur,
        velocity: 96,
      };
      onUpdateClipNotes(track.id, clip.id, [...clip.notes, newNote]);
      setSelectedNoteIds([newNote.id]);
      setNoteDrag({
        mode: 'draw',
        noteId: newNote.id,
        noteIds: [newNote.id],
        originX: e.clientX,
        originY: e.clientY,
        gridLeft: rect.left,
        initialStartBeat: startBeat,
        initialPitch: pitch,
        initialDuration: newNote.durationBeats,
        initialSnapshots: {
          [newNote.id]: { startBeat: newNote.startBeat, pitch, durationBeats: newNote.durationBeats },
        },
        lastPreviewPitch: pitch,
        hasMoved: false,
      });
      onPreviewNote(track.id, pitch, 96);
    }
  };

  const handleNotePointerDown = (
    e: React.PointerEvent,
    mode: 'move' | 'resize',
    note: DawNote
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (toolMode === 'erase' || e.button === 2 || e.altKey) {
      onUpdateClipNotes(
        track.id,
        clip.id,
        clip.notes.filter((n) => n.id !== note.id)
      );
      setSelectedNoteIds((prev) => prev.filter((id) => id !== note.id));
      return;
    }

    let nextSelectedIds: string[];
    if (e.shiftKey && mode === 'move') {
      nextSelectedIds = selectedSet.has(note.id)
        ? selectedNoteIds.filter((id) => id !== note.id)
        : [...selectedNoteIds, note.id];
      setSelectedNoteIds(nextSelectedIds);
      if (!nextSelectedIds.includes(note.id)) {
        return;
      }
    } else if (selectedSet.has(note.id) && selectedNoteIds.length > 1) {
      nextSelectedIds = selectedNoteIds;
    } else {
      nextSelectedIds = [note.id];
      setSelectedNoteIds(nextSelectedIds);
    }

    const activeIds = nextSelectedIds.length > 0 ? nextSelectedIds : [note.id];
    const activeIdSet = new Set(activeIds);
    const snapshots: Record<string, { startBeat: number; pitch: number; durationBeats: number }> = {};
    for (const n of clip.notes) {
      if (activeIdSet.has(n.id)) {
        snapshots[n.id] = {
          startBeat: n.startBeat,
          pitch: Number(n.pitch),
          durationBeats: n.durationBeats,
        };
      }
    }

    setNoteDrag({
      mode,
      noteId: note.id,
      noteIds: activeIds,
      originX: e.clientX,
      originY: e.clientY,
      gridLeft: 0,
      initialStartBeat: note.startBeat,
      initialPitch: Number(note.pitch),
      initialDuration: note.durationBeats,
      initialSnapshots: snapshots,
      lastPreviewPitch: Number(note.pitch),
      hasMoved: false,
    });
  };

  const handleApplyProgression = () => {
    const preset =
      CHORD_PROGRESSION_PRESETS.find((p) => p.id === selectedProgressionId) ??
      CHORD_PROGRESSION_PRESETS[0];

    const notes: DawNote[] = [];
    const beatsPerChord = Math.max(2, Math.min(4, clip.lengthBeats / preset.steps.length));
    const totalFillBars = Math.ceil(clip.lengthBeats / (beatsPerChord * preset.steps.length));

    for (let rep = 0; rep < totalFillBars; rep++) {
      preset.steps.forEach((step, idx) => {
        const startBeat = (rep * preset.steps.length + idx) * beatsPerChord;
        if (startBeat >= clip.lengthBeats) return;
        const rootMidi = 48 + step.rootOffset; // C3..B3 range for rich chords
        const chordPitches = buildChordFromRootMidi(rootMidi, step.quality, 0);
        const dur = Math.min(beatsPerChord - 0.15, clip.lengthBeats - startBeat);
        chordPitches.forEach((p) => {
          notes.push({
            id: createId('cn'),
            pitch: p,
            startBeat,
            durationBeats: Math.max(0.5, dur),
            velocity: 86,
          });
        });
      });
    }

    onUpdateClipNotes(track.id, clip.id, notes);
    const firstRoot = 48 + preset.steps[0].rootOffset;
    onPreviewChord(track.id, buildChordFromRootMidi(firstRoot, preset.steps[0].quality, 0), 88);
  };

  const handleStampSingleChord = (rootIdx: number) => {
    const rootMidi = 48 + rootIdx; // C3..B3
    const chordPitches = buildChordFromRootMidi(rootMidi, chordQuality, chordInversion);
    onPreviewChord(track.id, chordPitches, 92);

    // Also stamp at local playhead if inside clip (or if REC is armed)
    if (isRecording || showPlayhead) {
      const targetBeat = showPlayhead
        ? Math.floor(localPlayheadBeat / snapGrid) * snapGrid
        : 0;
      const dur = clampDuration(defaultDuration);
      const added: DawNote[] = chordPitches.map((p) => ({
        id: createId('cn'),
        pitch: p,
        startBeat: Math.max(0, Math.min(clip.lengthBeats - 0.05, targetBeat)),
        durationBeats: dur,
        velocity: 92,
      }));
      onUpdateClipNotes(track.id, clip.id, [...clip.notes, ...added]);
    }
  };

  const formatMs = (beats: number) => {
    const ms = Math.round((beats * 60000) / Math.max(1, bpm));
    return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`;
  };

  return (
    <section className="flex-1 min-h-0 flex flex-col bg-[#0b1120]">
      {/* Editor Toolbar */}
      <div className="px-3 py-1.5 bg-[#161f33] border-b border-slate-800/90 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-xs">
            <span className={`w-2 h-2 rounded-sm ${colorStyle.dot}`} />
            <span className="font-semibold text-slate-100">피아노 롤</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300">{track.name}</span>
            <span className="text-slate-500 hidden xl:inline">·</span>
            <span className="text-[11px] text-slate-400 hidden xl:inline">{instDef.sourceLabel}</span>
          </div>

          {/* Direct Track Instrument Switcher inside Editor */}
          <div className="flex items-center gap-1.5 pl-2.5 border-l border-slate-700/80">
            <span className="text-[11px] text-slate-400 hidden md:inline">트랙 악기</span>
            <select
              value={track.instrumentId}
              onChange={(e) => onChangeInstrument(track.id, e.target.value as InstrumentId)}
              aria-label="편집기 내 트랙 악기 변경"
              className="bg-[#0b1120] border border-amber-500/40 focus:border-amber-400 rounded px-2 py-0.5 text-xs font-medium text-amber-200 outline-none cursor-pointer"
            >
              {MELODIC_INSTRUMENT_GROUPS.map((group) => (
                <optgroup key={group.category} label={group.category} className="bg-slate-950 text-amber-300">
                  {group.items.map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-slate-900 text-slate-100">
                      {opt.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>

        {/* Right Controls: Tool, Duration, Free Mode, Zoom, Chord, Clear */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {/* Pencil / Erase */}
          <div className="flex items-center bg-[#0b1120] border border-slate-800 rounded-md p-0.5">
            <button
              type="button"
              onClick={() => setToolMode('pencil')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                toolMode === 'pencil'
                  ? 'bg-slate-700 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Pencil className="w-3 h-3" />
              <span>찍기</span>
            </button>
            <button
              type="button"
              onClick={() => setToolMode('erase')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                toolMode === 'erase'
                  ? 'bg-red-600/80 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Eraser className="w-3 h-3" />
              <span>지우기</span>
            </button>
          </div>

          {/* New note default length */}
          <div className="flex items-center gap-1 bg-[#0b1120] border border-slate-800 rounded-md px-2 py-0.5">
            <span className="text-[11px] text-slate-400">새 음 길이</span>
            <select
              value={defaultDuration}
              onChange={(e) => setDefaultDuration(Number(e.target.value))}
              aria-label="새 음표 기본 길이"
              className="bg-transparent text-xs font-mono tabular-nums text-slate-200 outline-none cursor-pointer"
            >
              <option value={0.0625} className="bg-slate-900">
                1/64박 (0.06)
              </option>
              <option value={0.125} className="bg-slate-900">
                1/32박 (0.13)
              </option>
              <option value={0.25} className="bg-slate-900">
                1/16박 (0.25)
              </option>
              <option value={0.5} className="bg-slate-900">
                1/8박 (0.5)
              </option>
              <option value={0.75} className="bg-slate-900">
                점1/8박 (0.75)
              </option>
              <option value={1} className="bg-slate-900">
                1박 (4분)
              </option>
              <option value={1.5} className="bg-slate-900">
                1.5박 (점4분)
              </option>
              <option value={2} className="bg-slate-900">
                2박 (2분)
              </option>
              <option value={3} className="bg-slate-900">
                3박 (점2분)
              </option>
              <option value={4} className="bg-slate-900">
                4박 (1마디)
              </option>
              <option value={8} className="bg-slate-900">
                8박 (2마디)
              </option>
              <option value={16} className="bg-slate-900">
                16박 (4마디)
              </option>
            </select>
          </div>

          {/* Free Position & Length (Continuous Snap-Free) Toggle */}
          <button
            type="button"
            onClick={() => setFreeLength((v) => !v)}
            title={
              freeLength
                ? '자유 배치 켜짐: 스냅 없이 0.01박 단위로 노트 위치와 길이를 자유롭게 움직입니다 (Shift 드래그 시 스냅)'
                : '자유 배치 꺼짐: 스냅 격자에 맞춰 노트 위치와 길이를 조절합니다 (Shift 드래그 시 자유 배치)'
            }
            className={`px-2 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
              freeLength
                ? 'bg-sky-500/20 border-sky-400/70 text-sky-300'
                : 'bg-[#0b1120] border-slate-700 text-slate-300 hover:border-sky-500/50'
            }`}
          >
            자유 배치 {freeLength ? 'ON' : 'OFF'}
          </button>

          {/* Horizontal Zoom */}
          <div className="flex items-center gap-0.5 bg-[#0b1120] border border-slate-800 rounded-md px-1 py-0.5">
            <button
              type="button"
              onClick={() => setBeatWidth((w) => Math.max(MIN_BEAT_W, w - 24))}
              title="가로 축소 (긴 음 보기)"
              className="p-0.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setBeatWidth(DEFAULT_BEAT_W)}
              title="기본 배율(100%)로 복원"
              className="px-1 text-[10px] font-mono tabular-nums text-slate-300 hover:text-amber-300 cursor-pointer"
            >
              {Math.round((beatWidth / DEFAULT_BEAT_W) * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setBeatWidth((w) => Math.min(MAX_BEAT_W, w + 24))}
              title="가로 확대 (짧은 음 정밀 조절)"
              className="p-0.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Chord Stamp Toggle */}
          <button
            type="button"
            onClick={() => setChordMode((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
              chordMode
                ? 'bg-amber-500 border-amber-400 text-slate-950'
                : 'bg-[#0b1120] border-slate-700 text-slate-300 hover:border-amber-500/60'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>화음 찍기</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onUpdateClipNotes(track.id, clip.id, []);
              setSelectedNoteIds([]);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#0b1120] border border-slate-800 hover:border-red-500/50 text-xs text-slate-300 hover:text-red-300 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>비우기</span>
          </button>
        </div>
      </div>

      {/* Piano Chord Palette & Progression Bar */}
      <div className="px-3 py-1.5 lg:py-1 bg-[#111827] border-b border-slate-800/80 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold text-amber-400">화음 팔레트</span>
          <select
            value={chordQuality}
            onChange={(e) => setChordQuality(e.target.value as ChordQuality)}
            aria-label="화음 종류"
            className="bg-[#0b1120] border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200 outline-none cursor-pointer"
          >
            {(Object.keys(CHORD_QUALITY_LABELS) as ChordQuality[]).map((q) => (
              <option key={q} value={q} className="bg-slate-900">
                {CHORD_QUALITY_LABELS[q]}
              </option>
            ))}
          </select>

          <select
            value={chordInversion}
            onChange={(e) => setChordInversion(Number(e.target.value))}
            aria-label="화음 전위"
            className="bg-[#0b1120] border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200 outline-none cursor-pointer"
          >
            <option value={0} className="bg-slate-900">
              기본 위치
            </option>
            <option value={1} className="bg-slate-900">
              1전위
            </option>
            <option value={2} className="bg-slate-900">
              2전위
            </option>
          </select>

          <div className="flex flex-wrap items-center gap-0.5 ml-0.5 sm:ml-1">
            {NOTE_NAMES.map((rootName, idx) => (
              <button
                key={rootName}
                type="button"
                onClick={() => handleStampSingleChord(idx)}
                title={`${rootName} ${CHORD_QUALITY_LABELS[chordQuality]} 미리듣기 (재생 위치에 찍기)`}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-mono text-slate-200 transition-colors cursor-pointer"
              >
                {rootName}
              </button>
            ))}
          </div>
        </div>

        {/* One-Click Chord Progression Fill */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <select
            value={selectedProgressionId}
            onChange={(e) => setSelectedProgressionId(e.target.value)}
            aria-label="코드 진행 프리셋"
            className="bg-[#0b1120] border border-slate-700 rounded px-2 py-0.5 text-[11px] text-slate-200 outline-none cursor-pointer"
          >
            {CHORD_PROGRESSION_PRESETS.map((p) => (
              <option key={p.id} value={p.id} className="bg-slate-900">
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleApplyProgression}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-medium text-amber-300 border border-amber-500/30 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            <span>화음 진행 채우기</span>
          </button>
        </div>
      </div>

      {/* Piano Roll Scrollable Grid */}
      <div ref={gridScrollRef} className="flex-1 min-h-0 overflow-auto flex relative select-none">
        {/* Left Piano Keys */}
        <div className="w-20 shrink-0 sticky left-0 z-20 bg-[#111827] border-r border-slate-800">
          {pitchesDesc.map((midi) => {
            const black = isBlackKey(midi);
            const isC = midi % 12 === 0;
            return (
              <button
                key={midi}
                type="button"
                style={{ height: `${ROW_H}px` }}
                onClick={() => onPreviewNote(track.id, midi, 98)}
                className={`w-full px-2 flex items-center justify-between text-[10px] font-mono border-b border-slate-800/70 cursor-pointer transition-colors ${
                  black
                    ? 'bg-[#0b1120] text-slate-400 hover:bg-slate-800'
                    : 'bg-[#1a2438] text-slate-200 hover:bg-slate-700'
                } ${isC ? 'font-bold text-amber-300' : ''}`}
              >
                <span className={`w-2.5 h-2 rounded-xs ${black ? 'bg-slate-700' : 'bg-slate-300/80'}`} />
                <span>{midiToNoteName(midi)}</span>
              </button>
            );
          })}
        </div>

        {/* Grid Canvas */}
        <div
          onPointerDown={handleGridPointerDown}
          onContextMenu={(e) => e.preventDefault()}
          style={{ width: `${gridWidth}px`, height: `${pitchesDesc.length * ROW_H}px` }}
          className="relative shrink-0 cursor-crosshair touch-none"
        >
          {/* Horizontal Pitch Rows */}
          {pitchesDesc.map((midi, rowIdx) => {
            const black = isBlackKey(midi);
            const isC = midi % 12 === 0;
            return (
              <div
                key={midi}
                style={{ top: `${rowIdx * ROW_H}px`, height: `${ROW_H}px` }}
                className={`absolute left-0 right-0 border-b ${
                  isC ? 'border-slate-700/80' : 'border-slate-800/50'
                } ${black ? 'bg-[#090e1a]' : 'bg-[#0e1628]'} pointer-events-none`}
              />
            );
          })}

          {/* Subtle shading beyond nominal clip end when overhanging notes exist */}
          {displayBeats > clip.lengthBeats && (
            <div
              style={{ left: `${clip.lengthBeats * beatWidth}px`, right: 0 }}
              className="absolute top-0 bottom-0 bg-slate-950/35 border-l border-dashed border-amber-500/40 pointer-events-none"
            />
          )}

          {/* Vertical Step Lines */}
          {Array.from({ length: totalSteps }).map((_, stepIdx) => {
            const beatPos = stepIdx * snapGrid;
            const isBarLine = beatPos % 4 === 0;
            const isBeatLine = beatPos % 1 === 0;
            return (
              <div
                key={stepIdx}
                style={{ left: `${beatPos * beatWidth}px` }}
                className={`absolute top-0 bottom-0 border-l pointer-events-none ${
                  isBarLine
                    ? 'border-slate-600/90'
                    : isBeatLine
                      ? 'border-slate-700/60'
                      : 'border-slate-800/45'
                }`}
              />
            );
          })}

          {/* Rendered Notes */}
          {clip.notes.map((note) => {
            const pitchNum = Number(note.pitch);
            if (pitchNum < MIN_MIDI || pitchNum > MAX_MIDI) return null;
            const rowIdx = MAX_MIDI - pitchNum;
            const left = note.startBeat * beatWidth;
            const rawWidth = note.durationBeats * beatWidth - 1;
            const width = Math.max(12, rawWidth);
            const isSelected = selectedSet.has(note.id);
            const isResizing =
              (noteDrag?.mode === 'resize' || noteDrag?.mode === 'draw') &&
              noteDrag.noteIds.includes(note.id);

            return (
              <div
                key={note.id}
                style={{
                  top: `${rowIdx * ROW_H + 1}px`,
                  height: `${ROW_H - 2}px`,
                  left: `${left}px`,
                  width: `${width}px`,
                }}
                onPointerDown={(e) => handleNotePointerDown(e, 'move', note)}
                className={`group absolute rounded-[3px] border flex items-center pl-1.5 pr-2 text-[10px] font-mono text-slate-950 font-semibold cursor-grab active:cursor-grabbing touch-none select-none ${
                  colorStyle.noteBg
                } ${
                  isResizing
                    ? 'border-amber-200 ring-2 ring-amber-300 z-20'
                    : isSelected
                      ? 'border-white ring-1 ring-white z-10'
                      : 'border-slate-950/60'
                }`}
              >
                <span className="truncate pointer-events-none">
                  {width > 28 ? midiToNoteName(pitchNum) : ''}
                </span>

                {/* Live badge while moving, resizing, or drawing */}
                {isResizing && note.id === noteDrag?.noteId && (
                  <span className="pointer-events-none absolute left-full ml-2 px-1.5 py-0.5 rounded bg-slate-950/95 border border-amber-400/70 text-[10px] font-mono tabular-nums text-amber-300 whitespace-nowrap shadow-md z-30">
                    {note.durationBeats.toFixed(2)}박 ({formatMs(note.durationBeats)})
                  </span>
                )}
                {noteDrag?.mode === 'move' && noteDrag.hasMoved && note.id === noteDrag.noteId && (
                  <span className="pointer-events-none absolute bottom-full mb-1 left-0 px-1.5 py-0.5 rounded bg-slate-950/95 border border-sky-400/70 text-[10px] font-mono tabular-nums text-sky-300 whitespace-nowrap shadow-md z-30">
                    {midiToNoteName(pitchNum)} · {note.startBeat.toFixed(2)}박
                  </span>
                )}

                {/* Resize Handle (slightly overhangs right edge for easy grabbing on tiny notes) */}
                <div
                  onPointerDown={(e) => handleNotePointerDown(e, 'resize', note)}
                  title="오른쪽 끝을 드래그하여 음 길이 자유 조절"
                  className={`absolute -right-1 top-0 bottom-0 ${
                    width >= 24 ? 'w-3.5' : 'w-2.5'
                  } flex items-center justify-center cursor-ew-resize touch-none hover:bg-white/45 rounded-r-[3px] z-10`}
                >
                  <span className="w-[2px] h-2.5 rounded-full bg-slate-950/45 group-hover:bg-slate-950/90 pointer-events-none" />
                </div>
              </div>
            );
          })}

          {/* Local Playhead */}
          {showPlayhead && (
            <div
              style={{ left: `${localPlayheadBeat * beatWidth}px` }}
              className="absolute top-0 bottom-0 w-[2px] bg-amber-400 pointer-events-none z-10"
            />
          )}
        </div>
      </div>

      {/* Selected Note Inspector Footer */}
      <div className="min-h-9 px-3 py-1.5 lg:py-1 bg-[#111827] border-t border-slate-800/90 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-3 text-[11px] text-slate-400 shrink-0">
        {primarySelectedNote ? (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-slate-200 font-medium">
              선택:{' '}
              {selectedNotes.length > 1 ? (
                <span className="font-mono text-amber-300">{selectedNotes.length}개 노트</span>
              ) : (
                <span className="font-mono text-amber-300">
                  {midiToNoteName(Number(primarySelectedNote.pitch))}
                </span>
              )}
            </span>

            {/* Start Beat Position Nudger */}
            <div className="flex items-center gap-1 pl-2 border-l border-slate-800">
              <span className="text-slate-300 font-medium">위치</span>
              <button
                type="button"
                onClick={() => handleShiftSelectedStartBeats(-(freeLength ? 0.05 : snapGrid))}
                title={`-${freeLength ? 0.05 : snapGrid}박 왼쪽으로 이동`}
                className="w-5 h-5 flex items-center justify-center rounded bg-[#0b1120] border border-slate-700 hover:border-sky-400/60 text-slate-200 cursor-pointer"
              >
                -
              </button>
              <span className="font-mono tabular-nums text-sky-300 w-11 text-center">
                {primarySelectedNote.startBeat.toFixed(2)}박
              </span>
              <button
                type="button"
                onClick={() => handleShiftSelectedStartBeats(freeLength ? 0.05 : snapGrid)}
                title={`+${freeLength ? 0.05 : snapGrid}박 오른쪽으로 이동`}
                className="w-5 h-5 flex items-center justify-center rounded bg-[#0b1120] border border-slate-700 hover:border-sky-400/60 text-slate-200 cursor-pointer"
              >
                +
              </button>
            </div>

            {/* Direct Free Duration Controls */}
            <div className="flex flex-wrap items-center gap-1 pl-2 border-l border-slate-800">
              <span className="text-slate-300 font-medium">음 길이</span>
              <button
                type="button"
                onClick={() =>
                  handleUpdateSelectedDurations(
                    primarySelectedNote.durationBeats - (freeLength ? 0.05 : snapGrid)
                  )
                }
                title={`-${freeLength ? 0.05 : snapGrid}박 줄이기`}
                className="w-5 h-5 flex items-center justify-center rounded bg-[#0b1120] border border-slate-700 hover:border-amber-500/60 text-slate-200 cursor-pointer"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => handleScaleSelectedDurations(0.5)}
                title="선택 노트 길이 절반 (÷2)"
                className="px-1.5 h-5 flex items-center justify-center rounded bg-[#0b1120] border border-slate-700 hover:border-amber-500/60 font-mono text-[10px] text-slate-300 cursor-pointer"
              >
                ÷2
              </button>
              <input
                type="range"
                min={MIN_DURATION}
                max={Math.max(8, Math.ceil(primarySelectedNote.durationBeats * 1.5))}
                step={0.01}
                value={primarySelectedNote.durationBeats}
                onChange={(e) => handleUpdateSelectedDurations(Number(e.target.value))}
                aria-label="선택 노트 길이 슬라이더"
                className="studio-slider w-24"
              />
              <input
                type="number"
                min={MIN_DURATION}
                max={MAX_DURATION}
                step={0.01}
                value={durationDraft}
                onFocus={() => {
                  isEditingDurationInputRef.current = true;
                }}
                onChange={(e) => {
                  const txt = e.target.value;
                  setDurationDraft(txt);
                  const v = Number(txt);
                  if (txt.trim() !== '' && !Number.isNaN(v) && v >= MIN_DURATION) {
                    handleUpdateSelectedDurations(v);
                  }
                }}
                onBlur={() => {
                  isEditingDurationInputRef.current = false;
                  const v = Number(durationDraft);
                  if (durationDraft.trim() === '' || Number.isNaN(v) || v < MIN_DURATION) {
                    setDurationDraft(
                      String(Number(primarySelectedNote.durationBeats.toFixed(2)))
                    );
                  } else {
                    const clamped = clampDuration(v);
                    handleUpdateSelectedDurations(clamped);
                    setDurationDraft(String(clamped));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                aria-label="선택 노트 길이 직접 입력"
                className="w-14 bg-[#0b1120] border border-slate-700 focus:border-amber-400 rounded px-1 py-0.5 text-center font-mono tabular-nums text-amber-300 outline-none"
              />
              <span className="text-[10px] text-slate-400 font-mono tabular-nums">
                박 ({formatMs(primarySelectedNote.durationBeats)})
              </span>
              <button
                type="button"
                onClick={() => handleScaleSelectedDurations(2)}
                title="선택 노트 길이 2배 (×2)"
                className="px-1.5 h-5 flex items-center justify-center rounded bg-[#0b1120] border border-slate-700 hover:border-amber-500/60 font-mono text-[10px] text-slate-300 cursor-pointer"
              >
                ×2
              </button>
              <button
                type="button"
                onClick={() =>
                  handleUpdateSelectedDurations(
                    primarySelectedNote.durationBeats + (freeLength ? 0.05 : snapGrid)
                  )
                }
                title={`+${freeLength ? 0.05 : snapGrid}박 늘리기`}
                className="w-5 h-5 flex items-center justify-center rounded bg-[#0b1120] border border-slate-700 hover:border-amber-500/60 text-slate-200 cursor-pointer"
              >
                +
              </button>

              <div className="flex flex-wrap items-center gap-0.5 ml-0.5">
                {[
                  { val: 0.06, label: '1/64' },
                  { val: 0.13, label: '1/32' },
                  { val: 0.25, label: '1/16' },
                  { val: 0.5, label: '1/8' },
                  { val: 0.75, label: '점1/8' },
                  { val: 1, label: '1박' },
                  { val: 1.5, label: '1.5' },
                  { val: 2, label: '2박' },
                  { val: 3, label: '3박' },
                  { val: 4, label: '4박' },
                  { val: 8, label: '8박' },
                ].map((preset) => {
                  const active = Math.abs(primarySelectedNote.durationBeats - preset.val) < 0.015;
                  return (
                    <button
                      key={preset.val}
                      type="button"
                      onClick={() => handleUpdateSelectedDurations(preset.val)}
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] border transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500 border-amber-400 text-slate-950 font-semibold'
                          : 'bg-[#0b1120] border-slate-700 text-slate-300 hover:border-amber-500/60'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {sameBeatChordIds.length > 1 && selectedNotes.length === 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedNoteIds(sameBeatChordIds);
                    handleUpdateSelectedDurations(
                      primarySelectedNote.durationBeats,
                      sameBeatChordIds
                    );
                  }}
                  title="같은 위치 화음 노트를 모두 선택하고 이 길이를 함께 적용"
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-500 hover:text-slate-950 border border-slate-700 text-[10px] text-amber-300 transition-colors cursor-pointer"
                >
                  화음 함께 조절 ({sameBeatChordIds.length})
                </button>
              )}
            </div>

            {/* Velocity */}
            <div className="flex items-center gap-1.5 pl-2 border-l border-slate-800">
              <span>세기</span>
              <input
                type="range"
                min={20}
                max={127}
                value={primarySelectedNote.velocity}
                onChange={(e) => {
                  const velocity = Number(e.target.value);
                  onUpdateClipNotes(
                    track.id,
                    clip.id,
                    clip.notes.map((n) => (selectedSet.has(n.id) ? { ...n, velocity } : n))
                  );
                }}
                aria-label="선택 노트 벨로시티"
                className="studio-slider w-14"
              />
              <span className="font-mono tabular-nums w-6 text-slate-200">
                {primarySelectedNote.velocity}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                onUpdateClipNotes(
                  track.id,
                  clip.id,
                  clip.notes.filter((n) => !selectedSet.has(n.id))
                );
                setSelectedNoteIds([]);
              }}
              className="px-2 py-0.5 rounded bg-[#0b1120] border border-slate-700 hover:border-red-500/60 text-slate-300 hover:text-red-300 transition-colors cursor-pointer"
            >
              삭제
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span>
              그리드를 드래그하면 원하는 길이(0.02~64박)로 바로 그려집니다. Shift+클릭 또는 Ctrl+A로 여러 음의 길이를 한꺼번에 조절할 수 있습니다.
            </span>
            {clip.notes.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedNoteIds(clip.notes.map((n) => n.id))}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] cursor-pointer"
              >
                전체 선택 ({clip.notes.length})
              </button>
            )}
          </div>
        )}
        <span className="font-mono tabular-nums text-slate-500 shrink-0">
          클립 {clip.lengthBeats}박 ({clip.notes.length}음)
        </span>
      </div>
    </section>
  );
}
