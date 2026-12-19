/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupportedAudioFile, saveUploadedAudioFile } from './audio/audioFileStore';
import { dawAudioEngine } from './audio/dawAudioEngine';
import { AudioClipEditor } from './components/AudioClipEditor';
import { DrumMachineEditor } from './components/DrumMachineEditor';
import { MixerDrawer } from './components/MixerDrawer';
import { PianoRollEditor } from './components/PianoRollEditor';
import { ProjectsModal } from './components/ProjectsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { TimelineArrangement } from './components/TimelineArrangement';
import { TopBar } from './components/TopBar';
import { TransportBar } from './components/TransportBar';
import { VirtualKeyboardBar } from './components/VirtualKeyboardBar';
import {
  createBlankProject,
  createDemoProject,
  createId,
  loadActiveProjectId,
  loadSavedProjects,
  saveProjectsList,
} from './constants/demoProjects';
import { DRUM_VOICE_LANES, getInstrumentDef } from './constants/instruments';
import type {
  DawClip,
  DawNote,
  DawProject,
  DawTrack,
  DrumVoiceKey,
  InstrumentId,
  InstrumentLoadStatus,
  SnapGridValue,
  TrackColorKey,
  TrackType,
} from './types/daw';

const TRACK_COLORS: TrackColorKey[] = ['amber', 'sky', 'emerald', 'indigo', 'rose', 'teal'];

const KEYBOARD_SEMITONE_MAP: Record<string, number> = {
  a: 0,
  w: 1,
  s: 2,
  e: 3,
  d: 4,
  f: 5,
  t: 6,
  g: 7,
  y: 8,
  h: 9,
  u: 10,
  j: 11,
  k: 12,
  l: 14,
};

const MAX_HISTORY_STEPS = 80;

interface ProjectHistory {
  past: DawProject[];
  future: DawProject[];
}

export default function App() {
  const [workspace, setWorkspace] = useState<{
    projects: DawProject[];
    activeProjectId: string;
    history: Record<string, ProjectHistory>;
  }>(() => {
    const saved = loadSavedProjects();
    const lastId = loadActiveProjectId();
    const activeId = lastId && saved.some((p) => p.id === lastId) ? lastId : saved[0].id;
    return {
      projects: saved,
      activeProjectId: activeId,
      history: {},
    };
  });

  const { projects, activeProjectId, history } = workspace;
  const project = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const activeHistory = history[project.id] ?? { past: [], future: [] };
  const canUndo = activeHistory.past.length > 0;
  const canRedo = activeHistory.future.length > 0;

  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    () => project.tracks[0]?.id ?? ''
  );
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    () => project.tracks[0]?.clips[0]?.id ?? null
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [snapGrid, setSnapGrid] = useState<SnapGridValue>(0.25);
  const [masterVolume, setMasterVolume] = useState(0.9);
  const [octave, setOctave] = useState(4);
  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set());

  const [instrumentStatuses, setInstrumentStatuses] = useState<Record<string, InstrumentLoadStatus>>(
    {}
  );
  const [showMixer, setShowMixer] = useState(false);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Audio scheduler refs
  const audioUnlockedRef = useRef(false);
  const projectRef = useRef(project);
  const isPlayingRef = useRef(isPlaying);
  const metronomeRef = useRef(metronomeEnabled);
  const playBeatRef = useRef(currentBeat);
  const lastFrameTimeRef = useRef(0);
  const nextScheduleBeatRef = useRef(0);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    metronomeRef.current = metronomeEnabled;
  }, [metronomeEnabled]);

  // Persist projects to localStorage
  useEffect(() => {
    saveProjectsList(projects, activeProjectId);
  }, [projects, activeProjectId]);

  // Subscribe to real sample loading status
  useEffect(() => {
    return dawAudioEngine.onStatusChange((trackId, status) => {
      setInstrumentStatuses((prev) => ({ ...prev, [trackId]: status }));
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Unlock AudioContext on first user interaction and sync tracks
  const unlockAndSyncAudio = useCallback(() => {
    dawAudioEngine.ensureContext();
    dawAudioEngine.setMasterVolume(masterVolume);
    dawAudioEngine.syncTracks(projectRef.current.tracks);
    audioUnlockedRef.current = true;
  }, [masterVolume]);

  useEffect(() => {
    const onFirstGesture = () => {
      if (!audioUnlockedRef.current) {
        unlockAndSyncAudio();
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, [unlockAndSyncAudio]);

  // Sync tracks whenever project tracks change after audio is unlocked
  useEffect(() => {
    if (audioUnlockedRef.current) {
      dawAudioEngine.syncTracks(project.tracks);
    }
  }, [project.tracks]);

  // Keep playing audio clips aligned if BPM, loop bounds, or audio clip properties change
  const audioClipsSignature = project.tracks
    .filter((t) => t.type === 'audio')
    .map((t) =>
      t.clips
        .map(
          (c) =>
            `${c.id}:${c.startBeat}:${c.lengthBeats}:${c.audioOffsetSec ?? 0}:${c.audioGain ?? 1}:${c.playbackRate ?? 1}:${c.audioFileId ?? ''}`
        )
        .join('|')
    )
    .join(';');

  useEffect(() => {
    if (!isPlayingRef.current || !audioClipsSignature) return;
    const timer = window.setTimeout(() => {
      if (isPlayingRef.current) {
        dawAudioEngine.syncAudioClipsForPlayhead(projectRef.current, playBeatRef.current);
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [audioClipsSignature, project.bpm, project.loopEnabled, project.loopRange]);

  useEffect(() => {
    if (audioUnlockedRef.current) {
      dawAudioEngine.setMasterVolume(masterVolume);
    }
  }, [masterVolume]);

  // Track active pointer gestures so drags/sliders push a single undo step
  const isPointerDownRef = useRef(false);
  const dragSnapshotRecordedRef = useRef(false);
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    const onPointerDown = () => {
      isPointerDownRef.current = true;
      dragSnapshotRecordedRef.current = false;
    };
    const onPointerUp = () => {
      isPointerDownRef.current = false;
      dragSnapshotRecordedRef.current = false;
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerUp, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerUp, true);
    };
  }, []);

  // Project updater helper with undo history & drag/typing coalescing
  const updateProject = useCallback(
    (updater: (prev: DawProject) => DawProject, coalesceKey?: string) => {
      const now = Date.now();
      let shouldPushHistory = !isPointerDownRef.current || !dragSnapshotRecordedRef.current;

      if (isPointerDownRef.current) {
        dragSnapshotRecordedRef.current = true;
      } else if (coalesceKey) {
        if (
          lastCoalesceRef.current &&
          lastCoalesceRef.current.key === coalesceKey &&
          now - lastCoalesceRef.current.at < 700
        ) {
          shouldPushHistory = false;
        }
        lastCoalesceRef.current = { key: coalesceKey, at: now };
      } else {
        lastCoalesceRef.current = null;
      }

      setWorkspace((ws) => {
        const current = ws.projects.find((p) => p.id === ws.activeProjectId) ?? ws.projects[0];
        if (!current) return ws;
        const nextRaw = updater(current);
        if (nextRaw === current) return ws;
        const next: DawProject = { ...nextRaw, updatedAt: now };
        const nextProjects = ws.projects.map((p) => (p.id === current.id ? next : p));

        if (!shouldPushHistory) {
          return { ...ws, projects: nextProjects };
        }

        const prevHist = ws.history[current.id] ?? { past: [], future: [] };
        const nextPast = [...prevHist.past, current].slice(-MAX_HISTORY_STEPS);
        return {
          ...ws,
          projects: nextProjects,
          history: {
            ...ws.history,
            [current.id]: {
              past: nextPast,
              future: [],
            },
          },
        };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    lastCoalesceRef.current = null;
    setWorkspace((ws) => {
      const current = ws.projects.find((p) => p.id === ws.activeProjectId) ?? ws.projects[0];
      if (!current) return ws;
      const hist = ws.history[current.id];
      if (!hist || hist.past.length === 0) return ws;

      const previous = hist.past[hist.past.length - 1];
      const nextPast = hist.past.slice(0, -1);
      const nextFuture = [current, ...hist.future].slice(0, MAX_HISTORY_STEPS);

      return {
        ...ws,
        projects: ws.projects.map((p) => (p.id === current.id ? previous : p)),
        history: {
          ...ws.history,
          [current.id]: {
            past: nextPast,
            future: nextFuture,
          },
        },
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    lastCoalesceRef.current = null;
    setWorkspace((ws) => {
      const current = ws.projects.find((p) => p.id === ws.activeProjectId) ?? ws.projects[0];
      if (!current) return ws;
      const hist = ws.history[current.id];
      if (!hist || hist.future.length === 0) return ws;

      const next = hist.future[0];
      const nextFuture = hist.future.slice(1);
      const nextPast = [...hist.past, current].slice(-MAX_HISTORY_STEPS);

      return {
        ...ws,
        projects: ws.projects.map((p) => (p.id === current.id ? next : p)),
        history: {
          ...ws.history,
          [current.id]: {
            past: nextPast,
            future: nextFuture,
          },
        },
      };
    });
  }, []);

  // Keep valid track/clip selection when switching projects or deleting tracks
  const selectedTrack =
    project.tracks.find((t) => t.id === selectedTrackId) ?? project.tracks[0];
  const selectedClip =
    selectedTrack?.clips.find((c) => c.id === selectedClipId) ??
    selectedTrack?.clips[0] ??
    null;

  useEffect(() => {
    if (selectedTrack && selectedTrack.id !== selectedTrackId) {
      setSelectedTrackId(selectedTrack.id);
      setSelectedClipId(selectedTrack.clips[0]?.id ?? null);
    }
  }, [selectedTrack, selectedTrackId]);

  // Lookahead Audio Scheduler Loop
  useEffect(() => {
    if (!isPlaying) return;

    const ctx = dawAudioEngine.ensureContext();
    dawAudioEngine.syncTracks(projectRef.current.tracks);
    audioUnlockedRef.current = true;
    dawAudioEngine.syncAudioClipsForPlayhead(projectRef.current, playBeatRef.current);

    lastFrameTimeRef.current = performance.now();
    nextScheduleBeatRef.current = playBeatRef.current;

    let rafId = 0;
    const LOOKAHEAD_SEC = 0.11;

    const scheduleBeatRange = (
      fromBeat: number,
      toBeat: number,
      ctxNow: number,
      currentPlayBeat: number,
      proj: DawProject
    ) => {
      const secPerBeat = 60 / proj.bpm;
      const anySolo = proj.tracks.some((t) => t.soloed);

      // Metronome clicks on integer beats
      if (metronomeRef.current) {
        const firstBeat = Math.ceil(fromBeat - 1e-6);
        for (let b = firstBeat; b < toBeat - 1e-6; b += 1) {
          const time = ctxNow + (b - currentPlayBeat) * secPerBeat;
          if (time >= ctxNow - 0.02) {
            const isDownbeat = b % proj.beatsPerBar === 0;
            dawAudioEngine.triggerMetronome(isDownbeat, Math.max(ctxNow, time));
          }
        }
      }

      // Schedule notes from every audible track
      for (const track of proj.tracks) {
        if (track.muted || (anySolo && !track.soloed)) continue;
        for (const clip of track.clips) {
          for (const note of clip.notes) {
            if (note.startBeat >= clip.lengthBeats) continue;
            const absBeat = clip.startBeat + note.startBeat;
            if (absBeat >= fromBeat - 1e-6 && absBeat < toBeat - 1e-6) {
              const offsetSec = (absBeat - currentPlayBeat) * secPerBeat;
              const eventTime = Math.max(ctxNow, ctxNow + offsetSec);
              const durSec = Math.max(0.02, note.durationBeats * secPerBeat);

              dawAudioEngine.triggerNote(
                track.id,
                note.pitch,
                note.velocity,
                durSec,
                eventTime
              );
            }
          }
        }
      }
    };

    const tick = (nowMs: number) => {
      if (!isPlayingRef.current) return;

      const proj = projectRef.current;
      const dtSec = Math.min(0.1, (nowMs - lastFrameTimeRef.current) / 1000);
      lastFrameTimeRef.current = nowMs;

      const secPerBeat = 60 / proj.bpm;
      const totalBeats = proj.totalBars * proj.beatsPerBar;
      const loopStartBeat = (proj.loopRange[0] - 1) * proj.beatsPerBar;
      const loopEndBeat = Math.min(totalBeats, proj.loopRange[1] * proj.beatsPerBar);

      let nextPlayBeat = playBeatRef.current + dtSec / secPerBeat;

      if (proj.loopEnabled && loopEndBeat > loopStartBeat) {
        if (nextPlayBeat >= loopEndBeat) {
          nextPlayBeat = loopStartBeat + ((nextPlayBeat - loopStartBeat) % (loopEndBeat - loopStartBeat));
          dawAudioEngine.syncAudioClipsForPlayhead(proj, nextPlayBeat);
        }
      } else if (nextPlayBeat >= totalBeats) {
        playBeatRef.current = 0;
        setCurrentBeat(0);
        setIsPlaying(false);
        dawAudioEngine.stopAllVoices();
        return;
      }

      playBeatRef.current = nextPlayBeat;
      setCurrentBeat(nextPlayBeat);

      const lookaheadBeats = LOOKAHEAD_SEC / secPerBeat;
      const windowEnd = nextPlayBeat + lookaheadBeats;
      const ctxNow = ctx.currentTime;

      let schedFrom = nextScheduleBeatRef.current;
      // Handle loop wrap or jump backwards
      if (schedFrom > nextPlayBeat + lookaheadBeats || schedFrom < nextPlayBeat - 1) {
        schedFrom = nextPlayBeat;
      }

      if (proj.loopEnabled && loopEndBeat > loopStartBeat && windowEnd >= loopEndBeat) {
        if (schedFrom < loopEndBeat) {
          scheduleBeatRange(schedFrom, loopEndBeat, ctxNow, nextPlayBeat, proj);
        }
        const overflow = windowEnd - loopEndBeat;
        const wrappedEnd = loopStartBeat + overflow;
        // Schedule wrapped portion relative to virtual timeline
        const virtualOffset = loopEndBeat - nextPlayBeat;
        scheduleBeatRange(
          loopStartBeat,
          wrappedEnd,
          ctxNow + virtualOffset * secPerBeat,
          loopStartBeat,
          proj
        );
        nextScheduleBeatRef.current = wrappedEnd;
      } else {
        const endCap = proj.loopEnabled ? loopEndBeat : totalBeats;
        const clampedTo = Math.min(endCap, windowEnd);
        if (clampedTo > schedFrom) {
          scheduleBeatRange(schedFrom, clampedTo, ctxNow, nextPlayBeat, proj);
          nextScheduleBeatRef.current = clampedTo;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      dawAudioEngine.stopAudioSources();
    };
  }, [isPlaying]);

  const handleSeekBeat = useCallback((beat: number) => {
    playBeatRef.current = beat;
    nextScheduleBeatRef.current = beat;
    setCurrentBeat(beat);
    if (isPlayingRef.current) {
      dawAudioEngine.syncAudioClipsForPlayhead(projectRef.current, beat);
    }
  }, []);

  const handleTogglePlay = useCallback(() => {
    unlockAndSyncAudio();
    setIsPlaying((prev) => {
      if (prev) {
        dawAudioEngine.stopAllVoices();
      } else {
        nextScheduleBeatRef.current = playBeatRef.current;
      }
      return !prev;
    });
  }, [unlockAndSyncAudio]);

  const handleStop = useCallback(() => {
    setIsPlaying(false);
    setIsRecording(false);
    dawAudioEngine.stopAllVoices();
    playBeatRef.current = 0;
    nextScheduleBeatRef.current = 0;
    setCurrentBeat(0);
  }, []);

  const handleRewind = useCallback(() => {
    handleSeekBeat(0);
  }, [handleSeekBeat]);

  // Track CRUD
  const handleSelectTrack = useCallback(
    (trackId: string) => {
      setSelectedTrackId(trackId);
      const t = projectRef.current.tracks.find((tr) => tr.id === trackId);
      setSelectedClipId(t?.clips[0]?.id ?? null);
    },
    []
  );

  const handleSelectClip = useCallback((trackId: string, clipId: string) => {
    setSelectedTrackId(trackId);
    setSelectedClipId(clipId);
  }, []);

  const handleAddTrack = useCallback(
    (type: TrackType) => {
      unlockAndSyncAudio();
      const color = TRACK_COLORS[projectRef.current.tracks.length % TRACK_COLORS.length];
      const newTrackId = createId('trk');
      const newClipId = createId('clip');
      const newTrack: DawTrack = {
        id: newTrackId,
        name:
          type === 'drum'
            ? `드럼 머신 ${projectRef.current.tracks.filter((t) => t.type === 'drum').length + 1}`
            : `악기 트랙 ${projectRef.current.tracks.filter((t) => t.type === 'instrument').length + 1}`,
        type,
        instrumentId: type === 'drum' ? 'drum-tr808' : 'kalimba',
        color,
        volume: 0.82,
        pan: 0,
        reverbSend: type === 'drum' ? 0.12 : 0.24,
        muted: false,
        soloed: false,
        clips: [
          {
            id: newClipId,
            name: type === 'drum' ? '드럼 패턴' : '멜로디 패턴',
            startBeat: 0,
            lengthBeats: 16,
            notes: [],
          },
        ],
      };

      updateProject((prev) => ({
        ...prev,
        tracks: [...prev.tracks, newTrack],
      }));
      setSelectedTrackId(newTrackId);
      setSelectedClipId(newClipId);
    },
    [unlockAndSyncAudio, updateProject]
  );

  const handleUploadAudio = useCallback(
    async (file: File, targetTrackId?: string, replaceClipId?: string) => {
      if (!isSupportedAudioFile(file)) {
        showToast('지원하지 않는 파일 형식입니다. MP3, WAV, OGG, M4A, FLAC 파일을 선택해 주세요.');
        return;
      }
      unlockAndSyncAudio();
      const ctx = dawAudioEngine.ensureContext();
      showToast(`'${file.name}' 음원을 불러오는 중...`);

      try {
        const uploaded = await saveUploadedAudioFile(file, ctx);
        const curProj = projectRef.current;
        const secPerBeat = 60 / Math.max(1, curProj.bpm);
        const clipLengthBeats = Math.max(
          1,
          Math.round((uploaded.audioDurationSec / secPerBeat) * 100) / 100
        );
        const cleanTitle = uploaded.audioFileName.replace(/\.[^.]+$/, '') || '업로드 음원';
        const newClipId = replaceClipId ?? createId('aclip');

        const buildAudioClip = (startBeat = 0): DawClip => ({
          id: newClipId,
          name: cleanTitle,
          startBeat,
          lengthBeats: clipLengthBeats,
          notes: [],
          audioFileId: uploaded.audioFileId,
          audioFileName: uploaded.audioFileName,
          audioDurationSec: uploaded.audioDurationSec,
          audioOffsetSec: 0,
          waveformPeaks: uploaded.waveformPeaks,
          audioGain: 1,
          playbackRate: 1,
        });

        let selectedTid = targetTrackId ?? '';

        updateProject((prev) => {
          const existingTarget = targetTrackId
            ? prev.tracks.find((t) => t.id === targetTrackId && t.type === 'audio')
            : undefined;

          if (existingTarget) {
            selectedTid = existingTarget.id;
            const hasClipToReplace = replaceClipId
              ? existingTarget.clips.some((c) => c.id === replaceClipId)
              : false;
            const prevClip = hasClipToReplace
              ? existingTarget.clips.find((c) => c.id === replaceClipId)
              : undefined;
            const nextClip = buildAudioClip(prevClip?.startBeat ?? 0);
            const nextClips = hasClipToReplace
              ? existingTarget.clips.map((c) => (c.id === replaceClipId ? nextClip : c))
              : [...existingTarget.clips, nextClip];

            const requiredEndBeat = nextClip.startBeat + nextClip.lengthBeats;
            const neededBars = Math.min(256, Math.ceil(requiredEndBeat / prev.beatsPerBar));
            return {
              ...prev,
              totalBars: Math.max(prev.totalBars, neededBars),
              tracks: prev.tracks.map((t) =>
                t.id === existingTarget.id ? { ...t, clips: nextClips } : t
              ),
            };
          }

          const newTrackId = createId('atrk');
          selectedTid = newTrackId;
          const nextClip = buildAudioClip(0);
          const audioCount = prev.tracks.filter((t) => t.type === 'audio').length + 1;
          const newTrack: DawTrack = {
            id: newTrackId,
            name: uploaded.audioFileName.replace(/\.[^.]+$/, '') || `음원 트랙 ${audioCount}`,
            type: 'audio',
            instrumentId: 'audio-file',
            color: 'teal',
            volume: 0.85,
            pan: 0,
            reverbSend: 0.08,
            muted: false,
            soloed: false,
            clips: [nextClip],
          };
          const neededBars = Math.min(256, Math.ceil(nextClip.lengthBeats / prev.beatsPerBar));
          return {
            ...prev,
            totalBars: Math.max(prev.totalBars, neededBars),
            tracks: [...prev.tracks, newTrack],
          };
        });

        if (selectedTid) {
          setSelectedTrackId(selectedTid);
          setSelectedClipId(newClipId);
        }
        if (isPlayingRef.current) {
          window.setTimeout(() => {
            dawAudioEngine.syncAudioClipsForPlayhead(projectRef.current, playBeatRef.current);
          }, 0);
        }
        showToast(`'${uploaded.audioFileName}' 음원이 업로드되었습니다 (${uploaded.audioDurationSec.toFixed(1)}초).`);
      } catch {
        showToast('음원 파일을 읽을 수 없습니다. 다른 MP3/WAV/OGG 파일을 시도해 주세요.');
      }
    },
    [showToast, unlockAndSyncAudio, updateProject]
  );

  const handleDuplicateTrack = useCallback(
    (trackId: string) => {
      const source = projectRef.current.tracks.find((t) => t.id === trackId);
      if (!source) return;
      const newId = createId('trk');
      const cloned: DawTrack = {
        ...source,
        id: newId,
        name: `${source.name} (복사)`,
        clips: source.clips.map((c) => ({
          ...c,
          id: createId('clip'),
          notes: c.notes.map((n) => ({ ...n, id: createId('n') })),
        })),
      };
      updateProject((prev) => ({
        ...prev,
        tracks: [...prev.tracks, cloned],
      }));
      setSelectedTrackId(newId);
      setSelectedClipId(cloned.clips[0]?.id ?? null);
    },
    [updateProject]
  );

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      updateProject((prev) => {
        if (prev.tracks.length <= 1) return prev;
        return {
          ...prev,
          tracks: prev.tracks.filter((t) => t.id !== trackId),
        };
      });
    },
    [updateProject]
  );

  const handleUpdateTrack = useCallback(
    (trackId: string, patch: Partial<DawTrack>) => {
      updateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
      }));
    },
    [updateProject]
  );

  const handleChangeInstrument = useCallback(
    (trackId: string, instrumentId: InstrumentId) => {
      unlockAndSyncAudio();
      const def = getInstrumentDef(instrumentId);
      updateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, instrumentId } : t)),
      }));
      showToast(`악기가 '${def.name}'(으)로 변경되었습니다. 실제 샘플을 불러옵니다.`);
    },
    [showToast, unlockAndSyncAudio, updateProject]
  );

  // Clip CRUD
  const handleCreateClip = useCallback(
    (trackId: string, startBeat: number) => {
      const newClipId = createId('clip');
      const defaultLen = Math.min(
        16,
        Math.max(4, projectRef.current.totalBars * projectRef.current.beatsPerBar - startBeat)
      );
      const newClip: DawClip = {
        id: newClipId,
        name: `클립 ${Math.floor(startBeat / projectRef.current.beatsPerBar) + 1}마디`,
        startBeat,
        lengthBeats: defaultLen,
        notes: [],
      };
      updateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === trackId ? { ...t, clips: [...t.clips, newClip] } : t
        ),
      }));
      setSelectedTrackId(trackId);
      setSelectedClipId(newClipId);
    },
    [updateProject]
  );

  const handleUpdateClip = useCallback(
    (trackId: string, clipId: string, patch: Partial<DawClip>) => {
      updateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                clips: t.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              }
            : t
        ),
      }));
    },
    [updateProject]
  );

  const handleMoveClip = useCallback(
    (fromTrackId: string, toTrackId: string, clipId: string, startBeat: number) => {
      updateProject((prev) => {
        const sourceTrack = prev.tracks.find((t) => t.id === fromTrackId);
        const targetTrack = prev.tracks.find((t) => t.id === toTrackId);
        const clip = sourceTrack?.clips.find((c) => c.id === clipId);
        if (!sourceTrack || !targetTrack || !clip) return prev;
        if (sourceTrack.type !== targetTrack.type) return prev;

        if (fromTrackId === toTrackId) {
          if (clip.startBeat === startBeat) return prev;
          return {
            ...prev,
            tracks: prev.tracks.map((t) =>
              t.id === fromTrackId
                ? {
                    ...t,
                    clips: t.clips.map((c) => (c.id === clipId ? { ...c, startBeat } : c)),
                  }
                : t
            ),
          };
        }

        const movedClip: DawClip = { ...clip, startBeat };
        return {
          ...prev,
          tracks: prev.tracks.map((t) => {
            if (t.id === fromTrackId) {
              return { ...t, clips: t.clips.filter((c) => c.id !== clipId) };
            }
            if (t.id === toTrackId) {
              return { ...t, clips: [...t.clips, movedClip] };
            }
            return t;
          }),
        };
      });
      setSelectedTrackId(toTrackId);
      setSelectedClipId(clipId);
    },
    [updateProject]
  );

  const handleDuplicateClip = useCallback(
    (trackId: string, clipId: string) => {
      const track = projectRef.current.tracks.find((t) => t.id === trackId);
      const clip = track?.clips.find((c) => c.id === clipId);
      if (!clip) return;

      const totalBeats = projectRef.current.totalBars * projectRef.current.beatsPerBar;
      const nextStart = Math.min(totalBeats - clip.lengthBeats, clip.startBeat + clip.lengthBeats);
      const newClipId = createId('clip');
      const copy: DawClip = {
        ...clip,
        id: newClipId,
        name: `${clip.name} (복사)`,
        startBeat: Math.max(0, nextStart),
        notes: clip.notes.map((n) => ({ ...n, id: createId('n') })),
      };
      updateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === trackId ? { ...t, clips: [...t.clips, copy] } : t
        ),
      }));
      setSelectedClipId(newClipId);
    },
    [updateProject]
  );

  const handleSplitClip = useCallback(
    (trackId: string, clipId: string) => {
      const track = projectRef.current.tracks.find((t) => t.id === trackId);
      const clip = track?.clips.find((c) => c.id === clipId);
      if (!clip || clip.lengthBeats <= 1) return;

      const localPlayhead = playBeatRef.current - clip.startBeat;
      const splitOffset =
        localPlayhead > 0.5 && localPlayhead < clip.lengthBeats - 0.5
          ? Math.round(localPlayhead)
          : Math.floor(clip.lengthBeats / 2);

      if (splitOffset <= 0 || splitOffset >= clip.lengthBeats) return;

      const leftNotes = clip.notes.filter((n) => n.startBeat < splitOffset);
      const rightNotes = clip.notes
        .filter((n) => n.startBeat >= splitOffset)
        .map((n) => ({
          ...n,
          id: createId('n'),
          startBeat: n.startBeat - splitOffset,
        }));

      const leftClip: DawClip = {
        ...clip,
        lengthBeats: splitOffset,
        notes: leftNotes,
      };
      const rightClipId = createId('clip');
      const isAudio = track?.type === 'audio' && !!clip.audioFileId;
      const rightOffsetSec = isAudio
        ? (clip.audioOffsetSec ?? 0) +
          splitOffset * (60 / Math.max(1, projectRef.current.bpm)) * (clip.playbackRate ?? 1)
        : undefined;
      const rightClip: DawClip = {
        ...clip,
        id: rightClipId,
        name: `${clip.name} B`,
        startBeat: clip.startBeat + splitOffset,
        lengthBeats: clip.lengthBeats - splitOffset,
        notes: rightNotes,
        ...(isAudio ? { audioOffsetSec: Math.round((rightOffsetSec ?? 0) * 100) / 100 } : {}),
      };

      updateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                clips: t.clips.flatMap((c) => (c.id === clipId ? [leftClip, rightClip] : [c])),
              }
            : t
        ),
      }));
      setSelectedClipId(rightClipId);
    },
    [updateProject]
  );

  const handleDeleteClip = useCallback(
    (trackId: string, clipId: string) => {
      updateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === trackId ? { ...t, clips: t.clips.filter((c) => c.id !== clipId) } : t
        ),
      }));
      setSelectedClipId(null);
    },
    [updateProject]
  );

  const handleUpdateClipNotes = useCallback(
    (trackId: string, clipId: string, notes: DawNote[]) => {
      updateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                clips: t.clips.map((c) => (c.id === clipId ? { ...c, notes } : c)),
              }
            : t
        ),
      }));
    },
    [updateProject]
  );

  // Note Preview & Recording Handler (Step Record when stopped, Live Quantized Record when playing)
  const recordNoteIntoSelectedClip = useCallback(
    (pitch: number | DrumVoiceKey, velocity = 100) => {
      if (!selectedTrack || selectedTrack.type === 'audio') return;
      let targetClip = selectedClip;

      // Ensure a clip exists if user records onto an empty track
      if (!targetClip) {
        const newClipId = createId('clip');
        targetClip = {
          id: newClipId,
          name: '녹음 클립',
          startBeat: 0,
          lengthBeats: 16,
          notes: [],
        };
        updateProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === selectedTrack.id ? { ...t, clips: [...t.clips, targetClip!] } : t
          ),
        }));
        setSelectedClipId(newClipId);
      }

      const relBeat = Math.max(0, playBeatRef.current - targetClip.startBeat);
      const snappedBeat = Math.min(
        targetClip.lengthBeats - snapGrid,
        Math.floor(relBeat / snapGrid) * snapGrid
      );

      const newNote: DawNote = {
        id: createId('rec'),
        pitch,
        startBeat: Math.max(0, snappedBeat),
        durationBeats: selectedTrack.type === 'drum' ? 0.25 : Math.max(snapGrid, 0.5),
        velocity,
      };

      const filtered = targetClip.notes.filter(
        (n) => !(n.pitch === pitch && Math.abs(n.startBeat - newNote.startBeat) < 0.05)
      );

      handleUpdateClipNotes(selectedTrack.id, targetClip.id, [...filtered, newNote]);

      // Advance playhead by 1 step if stopped (Step-input recording!)
      if (!isPlayingRef.current) {
        const nextBeat = playBeatRef.current + snapGrid;
        const maxClipEnd = targetClip.startBeat + targetClip.lengthBeats;
        const wrapped = nextBeat >= maxClipEnd ? targetClip.startBeat : nextBeat;
        handleSeekBeat(wrapped);
      }
    },
    [
      handleSeekBeat,
      handleUpdateClipNotes,
      selectedClip,
      selectedTrack,
      snapGrid,
      updateProject,
    ]
  );

  const handlePreviewNote = useCallback(
    (trackId: string, pitch: number, velocity = 98) => {
      unlockAndSyncAudio();
      dawAudioEngine.triggerNote(trackId, pitch, velocity, 0.55);
      setActiveNotes((prev) => new Set(prev).add(pitch));
      window.setTimeout(() => {
        setActiveNotes((prev) => {
          const next = new Set(prev);
          next.delete(pitch);
          return next;
        });
      }, 200);

      if (isRecording && selectedTrack?.id === trackId) {
        recordNoteIntoSelectedClip(pitch, velocity);
      }
    },
    [isRecording, recordNoteIntoSelectedClip, selectedTrack?.id, unlockAndSyncAudio]
  );

  const handlePreviewChord = useCallback(
    (trackId: string, pitches: number[], velocity = 92) => {
      unlockAndSyncAudio();
      dawAudioEngine.triggerChord(trackId, pitches, velocity, 0.8);
    },
    [unlockAndSyncAudio]
  );

  const handlePreviewDrum = useCallback(
    (trackId: string, voice: DrumVoiceKey, velocity = 104) => {
      unlockAndSyncAudio();
      dawAudioEngine.triggerNote(trackId, voice, velocity, 0.3);
      if (isRecording && selectedTrack?.id === trackId) {
        recordNoteIntoSelectedClip(voice, velocity);
      }
    },
    [isRecording, recordNoteIntoSelectedClip, selectedTrack?.id, unlockAndSyncAudio]
  );

  // Global Keyboard Shortcuts & Musical Typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextField =
        target &&
        (target.tagName === 'TEXTAREA' ||
          (target.tagName === 'INPUT' &&
            (target as HTMLInputElement).type !== 'range' &&
            (target as HTMLInputElement).type !== 'button' &&
            (target as HTMLInputElement).type !== 'checkbox'));

      const isMod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const isZ = e.code === 'KeyZ' || key === 'z';
      const isX = e.code === 'KeyX' || key === 'x';
      const isY = e.code === 'KeyY' || key === 'y';

      // Undo (Ctrl+Z) & Redo (Ctrl+X / Ctrl+Shift+Z / Ctrl+Y)
      if (isMod && !e.altKey && !isTextField) {
        if (isZ && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if ((isX && !e.shiftKey) || (isZ && e.shiftKey) || (isY && !e.shiftKey)) {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (isMod) return;

      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.repeat) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
        return;
      }

      if (key === 'r') {
        e.preventDefault();
        setIsRecording((v) => !v);
        return;
      }
      if (key === 'z') {
        setOctave((o) => Math.max(1, o - 1));
        return;
      }
      if (key === 'x') {
        setOctave((o) => Math.min(6, o + 1));
        return;
      }

      if (!selectedTrack || selectedTrack.type === 'audio') return;

      if (selectedTrack.type === 'drum') {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < DRUM_VOICE_LANES.length) {
          e.preventDefault();
          handlePreviewDrum(selectedTrack.id, DRUM_VOICE_LANES[idx].key, 108);
        }
        return;
      }

      const semitone = KEYBOARD_SEMITONE_MAP[key];
      if (semitone !== undefined) {
        e.preventDefault();
        const midi = (octave + 1) * 12 + semitone;
        handlePreviewNote(selectedTrack.id, midi, 98);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePreviewDrum, handlePreviewNote, handleRedo, handleTogglePlay, handleUndo, octave, selectedTrack]);

  // Project Management Actions
  const handleNewProject = () => {
    handleStop();
    const blank = createBlankProject();
    setWorkspace((ws) => ({
      ...ws,
      projects: [blank, ...ws.projects],
      activeProjectId: blank.id,
    }));
    setSelectedTrackId(blank.tracks[0].id);
    setSelectedClipId(blank.tracks[0].clips[0].id);
    showToast('새 빈 프로젝트가 생성되었습니다.');
  };

  const handleLoadDemo = () => {
    handleStop();
    const demo = createDemoProject();
    demo.id = createId('demo');
    setWorkspace((ws) => ({
      ...ws,
      projects: [demo, ...ws.projects],
      activeProjectId: demo.id,
    }));
    setSelectedTrackId(demo.tracks[0].id);
    setSelectedClipId(demo.tracks[0].clips[0].id);
    showToast('데모 곡을 불러왔습니다. 재생 버튼을 눌러 들어보세요.');
  };

  const handleExportJson = (proj: DawProject) => {
    const blob = new Blob([JSON.stringify(proj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.name.replace(/[^\w가-힣\-_ ]+/g, '').trim() || 'studionote'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportWav = async () => {
    unlockAndSyncAudio();
    setIsExporting(true);
    try {
      await dawAudioEngine.exportProjectToWav(project);
      showToast('고음질 스테레오 WAV 파일 내보내기가 완료되었습니다.');
    } catch {
      showToast('WAV 렌더링 중 오류가 발생했습니다. 네트워크 상태를 확인해 주세요.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPdf = async () => {
    try {
      const { exportProjectToPdf } = await import('./utils/exportPdf');
      await exportProjectToPdf(project);
      showToast('악보 PDF 파일 다운로드가 완료되었습니다.');
    } catch {
      showToast('PDF 악보 생성 중 오류가 발생했습니다.');
    }
  };

  return (
    <div className="min-h-dvh lg:h-dvh w-full overflow-x-hidden lg:overflow-hidden flex flex-col bg-[#0b1120] text-slate-100">
      <TopBar
        projectName={project.name}
        showMixer={showMixer}
        isExporting={isExporting}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onNewProject={handleNewProject}
        onLoadDemo={handleLoadDemo}
        onOpenProjectsModal={() => setShowProjectsModal(true)}
        onToggleMixer={() => setShowMixer((v) => !v)}
        onOpenShortcuts={() => setShowShortcuts(true)}
        onExportWav={handleExportWav}
        onExportPdf={handleExportPdf}
      />

      <TransportBar
        projectName={project.name}
        isPlaying={isPlaying}
        isRecording={isRecording}
        currentBeat={currentBeat}
        bpm={project.bpm}
        beatsPerBar={project.beatsPerBar}
        totalBars={project.totalBars}
        loopEnabled={project.loopEnabled}
        loopRange={project.loopRange}
        metronomeEnabled={metronomeEnabled}
        snapGrid={snapGrid}
        masterVolume={masterVolume}
        onRenameProject={(name) => updateProject((prev) => ({ ...prev, name }), 'rename')}
        onTogglePlay={handleTogglePlay}
        onStop={handleStop}
        onRewind={handleRewind}
        onToggleRecord={() => setIsRecording((v) => !v)}
        onChangeBpm={(bpm) => updateProject((prev) => ({ ...prev, bpm }))}
        onToggleLoop={() =>
          updateProject((prev) => ({ ...prev, loopEnabled: !prev.loopEnabled }))
        }
        onChangeLoopRange={(loopRange) => updateProject((prev) => ({ ...prev, loopRange }))}
        onToggleMetronome={() => setMetronomeEnabled((v) => !v)}
        onChangeSnapGrid={setSnapGrid}
        onChangeTotalBars={(totalBars) =>
          updateProject((prev) => ({
            ...prev,
            totalBars,
            loopRange: [prev.loopRange[0], Math.min(totalBars, prev.loopRange[1])],
          }))
        }
        onChangeMasterVolume={setMasterVolume}
      />

      <TimelineArrangement
        tracks={project.tracks}
        totalBars={project.totalBars}
        beatsPerBar={project.beatsPerBar}
        currentBeat={currentBeat}
        loopEnabled={project.loopEnabled}
        loopRange={project.loopRange}
        selectedTrackId={selectedTrack?.id ?? ''}
        selectedClipId={selectedClip?.id ?? null}
        instrumentStatuses={instrumentStatuses}
        onSelectTrack={handleSelectTrack}
        onSelectClip={handleSelectClip}
        onAddTrack={handleAddTrack}
        onDuplicateTrack={handleDuplicateTrack}
        onDeleteTrack={handleDeleteTrack}
        onUpdateTrack={handleUpdateTrack}
        onChangeInstrument={handleChangeInstrument}
        onCreateClip={handleCreateClip}
        onUpdateClip={handleUpdateClip}
        onMoveClip={handleMoveClip}
        onDuplicateClip={handleDuplicateClip}
        onSplitClip={handleSplitClip}
        onDeleteClip={handleDeleteClip}
        onSeekBeat={handleSeekBeat}
        onUploadAudio={handleUploadAudio}
        bpm={project.bpm}
      />

      {/* Contextual Editor: Piano Roll, Drum Machine, or Audio Waveform Editor */}
      <main className="flex-1 min-h-[340px] lg:min-h-[260px] flex flex-col">
        {selectedTrack?.type === 'audio' ? (
          <AudioClipEditor
            track={selectedTrack}
            clip={selectedClip}
            bpm={project.bpm}
            currentBeat={currentBeat}
            onUploadAudio={handleUploadAudio}
            onUpdateClip={handleUpdateClip}
            onSeekBeat={handleSeekBeat}
          />
        ) : selectedTrack?.type === 'drum' ? (
          <DrumMachineEditor
            track={selectedTrack}
            clip={selectedClip}
            beatsPerBar={project.beatsPerBar}
            currentBeat={currentBeat}
            isPlaying={isPlaying}
            onCreateClip={handleCreateClip}
            onChangeInstrument={handleChangeInstrument}
            onUpdateClipNotes={handleUpdateClipNotes}
            onPreviewDrum={handlePreviewDrum}
          />
        ) : selectedTrack ? (
          <PianoRollEditor
            track={selectedTrack}
            clip={selectedClip}
            bpm={project.bpm}
            snapGrid={snapGrid}
            currentBeat={currentBeat}
            isRecording={isRecording}
            onCreateClip={handleCreateClip}
            onChangeInstrument={handleChangeInstrument}
            onUpdateClipNotes={handleUpdateClipNotes}
            onPreviewNote={handlePreviewNote}
            onPreviewChord={handlePreviewChord}
          />
        ) : null}
      </main>

      {selectedTrack && selectedTrack.type !== 'audio' && (
        <VirtualKeyboardBar
          track={selectedTrack}
          isRecording={isRecording}
          isPlaying={isPlaying}
          octave={octave}
          activeNotes={activeNotes}
          onChangeOctave={setOctave}
          onTriggerPitch={(pitch) => handlePreviewNote(selectedTrack.id, pitch, 100)}
          onTriggerDrum={(voice) => handlePreviewDrum(selectedTrack.id, voice, 108)}
        />
      )}

      {showMixer && (
        <MixerDrawer
          tracks={project.tracks}
          masterVolume={masterVolume}
          onClose={() => setShowMixer(false)}
          onUpdateTrack={handleUpdateTrack}
          onChangeInstrument={handleChangeInstrument}
          onChangeMasterVolume={setMasterVolume}
        />
      )}

      {showProjectsModal && (
        <ProjectsModal
          projects={projects}
          activeProjectId={activeProjectId}
          onSelectProject={(id) => {
            handleStop();
            const found = projects.find((p) => p.id === id);
            setWorkspace((ws) => ({ ...ws, activeProjectId: id }));
            if (found) {
              setSelectedTrackId(found.tracks[0]?.id ?? '');
              setSelectedClipId(found.tracks[0]?.clips[0]?.id ?? null);
            }
          }}
          onDeleteProject={(id) => {
            setWorkspace((ws) => {
              const next = ws.projects.filter((p) => p.id !== id);
              const nextHistory = { ...ws.history };
              delete nextHistory[id];
              return {
                ...ws,
                projects: next,
                activeProjectId:
                  id === ws.activeProjectId && next[0] ? next[0].id : ws.activeProjectId,
                history: nextHistory,
              };
            });
          }}
          onExportJson={handleExportJson}
          onImportJson={(imported) => {
            handleStop();
            setWorkspace((ws) => ({
              ...ws,
              projects: [imported, ...ws.projects],
              activeProjectId: imported.id,
            }));
            setSelectedTrackId(imported.tracks[0]?.id ?? '');
            setSelectedClipId(imported.tracks[0]?.clips[0]?.id ?? null);
            showToast(`'${imported.name}' 프로젝트를 불러왔습니다.`);
          }}
          onClose={() => setShowProjectsModal(false)}
        />
      )}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}

      {/* Subtle status toast */}
      {notice && (
        <div className="fixed bottom-28 right-5 z-50 bg-[#161f33] border border-amber-500/40 text-slate-100 text-xs px-4 py-2.5 rounded-lg shadow-xl">
          {notice}
        </div>
      )}
    </div>
  );
}
