import { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Disc,
  Loader2,
  Music,
  Plus,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DRUM_INSTRUMENTS,
  MELODIC_INSTRUMENT_GROUPS,
  TRACK_COLOR_STYLES,
  getInstrumentDef,
} from '../constants/instruments';
import type {
  DawClip,
  DawTrack,
  InstrumentId,
  InstrumentLoadStatus,
  TrackType,
} from '../types/daw';

interface TimelineArrangementProps {
  tracks: DawTrack[];
  totalBars: number;
  beatsPerBar: number;
  currentBeat: number;
  loopEnabled: boolean;
  loopRange: [number, number];
  selectedTrackId: string;
  selectedClipId: string | null;
  instrumentStatuses: Record<string, InstrumentLoadStatus>;
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (trackId: string, clipId: string) => void;
  onAddTrack: (type: TrackType) => void;
  onDuplicateTrack: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<DawTrack>) => void;
  onChangeInstrument: (trackId: string, instrumentId: InstrumentId) => void;
  onCreateClip: (trackId: string, startBeat: number) => void;
  onUpdateClip: (trackId: string, clipId: string, patch: Partial<DawClip>) => void;
  onMoveClip: (fromTrackId: string, toTrackId: string, clipId: string, startBeat: number) => void;
  onDuplicateClip: (trackId: string, clipId: string) => void;
  onSplitClip: (trackId: string, clipId: string) => void;
  onDeleteClip: (trackId: string, clipId: string) => void;
  onSeekBeat: (beat: number) => void;
  onUploadAudio: (file: File, targetTrackId?: string) => void;
  bpm: number;
}

const BEAT_PX = 36;
const TRACK_ROW_H = 76;

interface ClipLaneLayout {
  laneIndex: number;
  laneCount: number;
}

function computeClipLanes(clips: DawClip[]): Map<string, ClipLaneLayout> {
  const result = new Map<string, ClipLaneLayout>();
  if (clips.length === 0) return result;

  const sorted = [...clips].sort((a, b) =>
    a.startBeat !== b.startBeat ? a.startBeat - b.startBeat : a.id.localeCompare(b.id)
  );

  // Assign greedy sub-lanes for overlapping clips
  const laneEnds: number[] = [];
  const rawLane = new Map<string, number>();

  for (const clip of sorted) {
    let assigned = -1;
    for (let i = 0; i < laneEnds.length; i++) {
      if (laneEnds[i] <= clip.startBeat + 1e-6) {
        assigned = i;
        break;
      }
    }
    if (assigned === -1) {
      assigned = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[assigned] = clip.startBeat + clip.lengthBeats;
    rawLane.set(clip.id, assigned);
  }

  // Group into connected overlapping intervals so non-overlapping clips keep full row height
  let clusterStartIdx = 0;
  let clusterEndBeat = sorted[0].startBeat + sorted[0].lengthBeats;

  for (let i = 1; i <= sorted.length; i++) {
    const cur = sorted[i];
    if (!cur || cur.startBeat >= clusterEndBeat - 1e-6) {
      let maxLane = 0;
      for (let j = clusterStartIdx; j < i; j++) {
        maxLane = Math.max(maxLane, rawLane.get(sorted[j].id) ?? 0);
      }
      const laneCount = maxLane + 1;
      for (let j = clusterStartIdx; j < i; j++) {
        const c = sorted[j];
        result.set(c.id, { laneIndex: rawLane.get(c.id) ?? 0, laneCount });
      }
      if (cur) {
        clusterStartIdx = i;
        clusterEndBeat = cur.startBeat + cur.lengthBeats;
      }
    } else {
      clusterEndBeat = Math.max(clusterEndBeat, cur.startBeat + cur.lengthBeats);
    }
  }

  return result;
}

export function TimelineArrangement({
  tracks,
  totalBars,
  beatsPerBar,
  currentBeat,
  loopEnabled,
  loopRange,
  selectedTrackId,
  selectedClipId,
  instrumentStatuses,
  onSelectTrack,
  onSelectClip,
  onAddTrack,
  onDuplicateTrack,
  onDeleteTrack,
  onUpdateTrack,
  onChangeInstrument,
  onCreateClip,
  onUpdateClip,
  onMoveClip,
  onDuplicateClip,
  onSplitClip,
  onDeleteClip,
  onSeekBeat,
  onUploadAudio,
  bpm,
}: TimelineArrangementProps) {
  const totalBeats = totalBars * beatsPerBar;
  const timelineWidth = totalBeats * BEAT_PX;
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [timelineCollapsed, setTimelineCollapsed] = useState(false);
  const [isDragOverFile, setIsDragOverFile] = useState(false);

  const [dragState, setDragState] = useState<{
    mode: 'move' | 'resize';
    initialTrackId: string;
    initialTrackIndex: number;
    initialTrackType: TrackType;
    currentTrackId: string;
    clipId: string;
    originX: number;
    originY: number;
    initialStartBeat: number;
    initialLengthBeat: number;
  } | null>(null);

  const dragStateRef = useRef(dragState);
  dragStateRef.current = dragState;

  const dragPropsRef = useRef({
    tracks,
    totalBeats,
    onUpdateClip,
    onMoveClip,
  });
  dragPropsRef.current = {
    tracks,
    totalBeats,
    onUpdateClip,
    onMoveClip,
  };

  const isDraggingClip = dragState !== null;

  useEffect(() => {
    if (!isDraggingClip) return;

    const handleWindowPointerMove = (e: PointerEvent) => {
      const active = dragStateRef.current;
      const {
        tracks: curTracks,
        totalBeats: maxBeats,
        onUpdateClip: updateClip,
        onMoveClip: moveClip,
      } = dragPropsRef.current;
      if (!active) return;

      const snapStep = e.shiftKey ? 1 : 0.05;
      const dx = e.clientX - active.originX;
      const deltaBeats = Math.round(dx / (BEAT_PX * snapStep)) * snapStep;

      if (active.mode === 'move') {
        const nextStart = Math.max(
          0,
          Math.min(
            maxBeats - active.initialLengthBeat,
            Math.round((active.initialStartBeat + deltaBeats) * 100) / 100
          )
        );

        const dy = e.clientY - active.originY;
        const deltaRows = Math.round(dy / TRACK_ROW_H);
        const targetIndex = Math.max(
          0,
          Math.min(curTracks.length - 1, active.initialTrackIndex + deltaRows)
        );
        const candidateTrack = curTracks[targetIndex];
        const nextTrackId =
          candidateTrack && candidateTrack.type === active.initialTrackType
            ? candidateTrack.id
            : active.currentTrackId;

        const curTrackObj = curTracks.find((t) => t.id === active.currentTrackId);
        const curClip = curTrackObj?.clips.find((c) => c.id === active.clipId);
        if (
          curClip &&
          curClip.startBeat === nextStart &&
          active.currentTrackId === nextTrackId
        ) {
          return;
        }

        const fromTrackId = active.currentTrackId;
        active.currentTrackId = nextTrackId;
        moveClip(fromTrackId, nextTrackId, active.clipId, nextStart);
      } else {
        const nextLen = Math.max(
          snapStep,
          Math.min(
            maxBeats - active.initialStartBeat,
            Math.round((active.initialLengthBeat + deltaBeats) * 100) / 100
          )
        );
        const curTrackObj = curTracks.find((t) => t.id === active.currentTrackId);
        const curClip = curTrackObj?.clips.find((c) => c.id === active.clipId);
        if (curClip && curClip.lengthBeats === nextLen) return;
        updateClip(active.currentTrackId, active.clipId, { lengthBeats: nextLen });
      }
    };

    const handleWindowPointerUp = () => {
      setDragState(null);
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, [isDraggingClip]);

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    const rawBeat = x / BEAT_PX;
    const snapped = Math.max(0, Math.min(totalBeats - 0.25, Math.round(rawBeat * 4) / 4));
    onSeekBeat(snapped);
  };

  const handleClipPointerDown = (
    e: React.PointerEvent,
    mode: 'move' | 'resize',
    track: DawTrack,
    trackIndex: number,
    clip: DawClip
  ) => {
    e.stopPropagation();
    e.preventDefault();
    onSelectClip(track.id, clip.id);
    setDragState({
      mode,
      initialTrackId: track.id,
      initialTrackIndex: trackIndex,
      initialTrackType: track.type,
      currentTrackId: track.id,
      clipId: clip.id,
      originX: e.clientX,
      originY: e.clientY,
      initialStartBeat: clip.startBeat,
      initialLengthBeat: clip.lengthBeats,
    });
  };

  const selectedTrack = tracks.find((t) => t.id === selectedTrackId);
  const selectedClip = selectedTrack?.clips.find((c) => c.id === selectedClipId) ?? null;

  return (
    <section className="flex flex-col border-b border-slate-800/90 bg-[#0f172a] shrink-0">
      {/* Arrangement sub-header */}
      <div className="min-h-8 px-3 py-1.5 lg:py-1 bg-[#161f33] border-b border-slate-800/90 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTimelineCollapsed((c) => !c)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-200 hover:text-amber-300 tracking-wide cursor-pointer whitespace-nowrap"
          >
            {timelineCollapsed ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
            <span>멀티트랙 타임라인</span>
          </button>
          <span className="text-xs text-slate-500 hidden xl:inline">·</span>
          <span className="text-xs text-slate-400 hidden xl:inline">
            트랙 헤더에서 악기를 변경하거나 클립을 드래그해 배치하세요
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {selectedTrack && selectedClip && (
            <div className="flex flex-wrap items-center gap-1 mr-1 pr-2 border-r border-slate-700/70">
              <span className="text-[11px] text-slate-400 mr-0.5 hidden md:inline max-w-[110px] truncate">
                {selectedClip.name}
              </span>
              <div className="flex items-center gap-0.5 bg-[#0b1120] border border-slate-800 rounded px-1 py-0.5 mr-0.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedTrack.id, selectedClip.id, {
                      startBeat: Math.max(0, selectedClip.startBeat - 1),
                    })
                  }
                  title="클립을 왼쪽으로 1박 이동"
                  className="p-0.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <span className="text-[10px] font-mono tabular-nums text-amber-300 px-1">
                  {Math.floor(selectedClip.startBeat / beatsPerBar) + 1}마디{' '}
                  {Number(((selectedClip.startBeat % beatsPerBar) + 1).toFixed(2))}박
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedTrack.id, selectedClip.id, {
                      startBeat: Math.min(
                        totalBeats - selectedClip.lengthBeats,
                        selectedClip.startBeat + 1
                      ),
                    })
                  }
                  title="클립을 오른쪽으로 1박 이동"
                  className="p-0.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => onSplitClip(selectedTrack.id, selectedClip.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 transition-colors cursor-pointer"
                title="선택한 클립을 재생 헤드(또는 절반) 기준으로 분할"
              >
                <Scissors className="w-3 h-3" />
                <span>분할</span>
              </button>
              <button
                type="button"
                onClick={() => onDuplicateClip(selectedTrack.id, selectedClip.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 transition-colors cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>복제</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteClip(selectedTrack.id, selectedClip.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-red-950/70 hover:text-red-300 text-[11px] text-slate-300 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>삭제</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onAddTrack('instrument')}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3 h-3 text-amber-400" />
            <span>악기 트랙</span>
          </button>
          <button
            type="button"
            onClick={() => onAddTrack('drum')}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3 h-3 text-rose-400" />
            <span>드럼 트랙</span>
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onUploadAudio(file);
            }}
          />
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            title="MP3, WAV, OGG, M4A, FLAC 등 음원 파일을 새 오디오 트랙으로 업로드"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/40 text-[11px] font-medium text-teal-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3 h-3 text-teal-300" />
            <span>음원 업로드</span>
          </button>
        </div>
      </div>

      {/* Main split: Track headers (left) + Scrollable Arrangement Grid (right) */}
      {!timelineCollapsed && (
      <div className="flex max-h-[168px] xl:max-h-[212px] overflow-y-auto overflow-x-hidden">
        {/* Track Headers Column */}
        <div className="w-[175px] sm:w-[250px] lg:w-[285px] shrink-0 border-r border-slate-800/90 bg-[#111827] flex flex-col">
          {/* Ruler spacer */}
          <div className="h-6 px-3 border-b border-slate-800/90 flex items-center justify-between text-[11px] text-slate-400 bg-[#0f172a]">
            <span className="truncate">트랙 / 실제 악기</span>
            <span className="font-mono tabular-nums shrink-0">{tracks.length}트랙</span>
          </div>

          {tracks.map((track) => {
            const isSelected = track.id === selectedTrackId;
            const colorStyle = TRACK_COLOR_STYLES[track.color];
            const status = instrumentStatuses[track.id] ?? 'idle';
            const instDef = getInstrumentDef(track.instrumentId);

            return (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track.id)}
                className={`h-[76px] px-2.5 py-1 border-b border-slate-800/80 flex flex-col justify-between transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#1a243b]' : 'hover:bg-[#151e32]'
                }`}
              >
                {/* Row 1: Color indicator, Editable name, Status, Duplicate/Delete */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className={`w-2 h-2 rounded-sm shrink-0 ${colorStyle.dot}`} />
                    {track.type === 'drum' ? (
                      <Disc className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    ) : track.type === 'audio' ? (
                      <AudioWaveform className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                    ) : (
                      <Music className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <input
                      type="text"
                      value={track.name}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onUpdateTrack(track.id, { name: e.target.value })}
                      aria-label="트랙 이름"
                      className="bg-transparent text-xs font-semibold text-slate-100 outline-none focus:bg-slate-900/70 rounded px-1 py-0.5 min-w-0 flex-1 truncate"
                    />
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {status === 'loading' && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-amber-400 mr-1">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>로딩</span>
                      </span>
                    )}
                    {status === 'error' && (
                      <span className="text-[10px] text-red-400 mr-1">샘플 오류</span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateTrack(track.id);
                      }}
                      title="트랙 복제"
                      className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    {tracks.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTrack(track.id);
                        }}
                        title="트랙 삭제"
                        className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-slate-800 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Row 2: Instrument Selector or Audio Track Label */}
                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  {track.type === 'audio' ? (
                    <div className="flex-1 min-w-0 flex items-center justify-between gap-1 bg-[#0b1120] border border-teal-500/35 rounded px-2 py-0.5 text-[11px] font-medium text-teal-300">
                      <span className="truncate">오디오 음원 트랙</span>
                      <button
                        type="button"
                        onClick={() => uploadInputRef.current?.click()}
                        className="text-[10px] text-slate-400 hover:text-teal-200 shrink-0 cursor-pointer"
                        title="새 음원 파일 업로드"
                      >
                        추가
                      </button>
                    </div>
                  ) : (
                    <select
                      value={track.instrumentId}
                      onChange={(e) =>
                        onChangeInstrument(track.id, e.target.value as InstrumentId)
                      }
                      aria-label={`${track.name} 악기 선택`}
                      title={instDef.sourceLabel}
                      className="flex-1 min-w-0 bg-[#0b1120] border border-slate-700/80 hover:border-amber-500/60 focus:border-amber-500 rounded px-2 py-0.5 text-[11px] font-medium text-slate-200 outline-none cursor-pointer truncate"
                    >
                      {track.type === 'drum'
                        ? DRUM_INSTRUMENTS.map((opt) => (
                            <option key={opt.id} value={opt.id} className="bg-slate-900 text-slate-100">
                              {opt.name}
                            </option>
                          ))
                        : MELODIC_INSTRUMENT_GROUPS.map((group) => (
                            <optgroup
                              key={group.category}
                              label={group.category}
                              className="bg-slate-950 text-amber-300"
                            >
                              {group.items.map((opt) => (
                                <option
                                  key={opt.id}
                                  value={opt.id}
                                  className="bg-slate-900 text-slate-100"
                                >
                                  {opt.name}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                    </select>
                  )}
                </div>

                {/* Row 3: Mute, Solo, Volume Slider */}
                <div
                  className="flex items-center justify-between gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdateTrack(track.id, { muted: !track.muted })}
                      className={`w-6 h-5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                        track.muted
                          ? 'bg-red-600 text-white'
                          : 'bg-slate-800 text-slate-400 hover:text-slate-100'
                      }`}
                      title="음소거 (Mute)"
                    >
                      M
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateTrack(track.id, { soloed: !track.soloed })}
                      className={`w-6 h-5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                        track.soloed
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400 hover:text-slate-100'
                      }`}
                      title="솔로 (Solo)"
                    >
                      S
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-1">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={track.volume}
                      onChange={(e) => onUpdateTrack(track.id, { volume: Number(e.target.value) })}
                      aria-label={`${track.name} 볼륨`}
                      className="studio-slider flex-1"
                    />
                    <span className="font-mono tabular-nums text-[10px] text-slate-400 w-7 text-right">
                      {Math.round(track.volume * 100)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Scrollable Timeline Canvas */}
        <div
          ref={timelineScrollRef}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setIsDragOverFile(true);
            }
          }}
          onDragLeave={() => setIsDragOverFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOverFile(false);
            const file = e.dataTransfer.files?.[0];
            if (file) onUploadAudio(file);
          }}
          className={`flex-1 overflow-x-auto bg-[#0b1120] relative select-none transition-colors ${
            isDragOverFile ? 'ring-2 ring-inset ring-teal-400/70 bg-teal-950/20' : ''
          }`}
        >
          <div style={{ width: `${timelineWidth}px` }} className="relative min-w-full">
            {/* Bar Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="h-6 bg-[#0f172a] border-b border-slate-800/90 relative cursor-pointer"
            >
              {/* Loop Region Bar */}
              {loopEnabled && (
                <div
                  style={{
                    left: `${(loopRange[0] - 1) * beatsPerBar * BEAT_PX}px`,
                    width: `${(loopRange[1] - loopRange[0] + 1) * beatsPerBar * BEAT_PX}px`,
                  }}
                  className="absolute top-0 h-1.5 bg-amber-500/80 pointer-events-none"
                />
              )}

              {Array.from({ length: totalBars }).map((_, barIdx) => (
                <div
                  key={barIdx}
                  style={{
                    left: `${barIdx * beatsPerBar * BEAT_PX}px`,
                    width: `${beatsPerBar * BEAT_PX}px`,
                  }}
                  className="absolute top-0 bottom-0 border-l border-slate-700/80 pl-1.5 pt-0.5 text-[11px] font-mono tabular-nums text-slate-400 pointer-events-none"
                >
                  {barIdx + 1}
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            {tracks.map((track, trackIdx) => {
              const colorStyle = TRACK_COLOR_STYLES[track.color];
              const isSelectedTrack = track.id === selectedTrackId;
              const laneMap = computeClipLanes(track.clips);

              return (
                <div
                  key={track.id}
                  onDoubleClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = Math.max(0, e.clientX - rect.left);
                    const barIndex = Math.floor(x / (beatsPerBar * BEAT_PX));
                    onCreateClip(track.id, barIndex * beatsPerBar);
                  }}
                  className={`h-[76px] border-b border-slate-800/70 relative ${
                    isSelectedTrack ? 'bg-[#10192d]' : 'bg-[#0b1120]'
                  }`}
                >
                  {/* Vertical Bar & Beat Grid Lines */}
                  {Array.from({ length: totalBars }).map((_, barIdx) => (
                    <div
                      key={barIdx}
                      style={{
                        left: `${barIdx * beatsPerBar * BEAT_PX}px`,
                        width: `${beatsPerBar * BEAT_PX}px`,
                      }}
                      className="absolute top-0 bottom-0 border-l border-slate-800/90 pointer-events-none"
                    >
                      {Array.from({ length: beatsPerBar - 1 }).map((__, b) => (
                        <div
                          key={b}
                          style={{ left: `${(b + 1) * BEAT_PX}px` }}
                          className="absolute top-0 bottom-0 border-l border-slate-800/35"
                        />
                      ))}
                    </div>
                  ))}

                  {/* Empty track hint */}
                  {track.clips.length === 0 && (
                    <button
                      type="button"
                      onClick={() => onCreateClip(track.id, 0)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded border border-dashed border-slate-700 hover:border-amber-500/60 text-[11px] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                    >
                      + 1마디부터 새 클립 만들기 (또는 더블클릭)
                    </button>
                  )}

                  {/* Clips (supports overlapping clips stacked cleanly in sub-lanes) */}
                  {track.clips.map((clip) => {
                    const isClipSelected =
                      track.id === selectedTrackId && clip.id === selectedClipId;
                    const isDraggingThis = dragState?.clipId === clip.id;
                    const leftPx = clip.startBeat * BEAT_PX;
                    const widthPx = Math.max(BEAT_PX, clip.lengthBeats * BEAT_PX);
                    const lane = laneMap.get(clip.id) ?? { laneIndex: 0, laneCount: 1 };
                    const topPct = (lane.laneIndex / lane.laneCount) * 100;
                    const heightPct = (1 / lane.laneCount) * 100;

                    // Compute pitch bounds for miniature preview
                    const melodicPitches =
                      track.type === 'instrument'
                        ? clip.notes.map((n) => Number(n.pitch)).filter((p) => !Number.isNaN(p))
                        : [];
                    const minP = melodicPitches.length > 0 ? Math.min(...melodicPitches) : 48;
                    const maxP = melodicPitches.length > 0 ? Math.max(...melodicPitches) : 84;
                    const spanP = Math.max(12, maxP - minP);

                    return (
                      <div
                        key={clip.id}
                        style={{
                          left: `${leftPx}px`,
                          width: `${widthPx}px`,
                          top: `calc(${topPct}% + 3px)`,
                          height: `calc(${heightPct}% - 6px)`,
                        }}
                        onPointerDown={(e) => handleClipPointerDown(e, 'move', track, trackIdx, clip)}
                        className={`group absolute rounded-md border overflow-hidden cursor-grab active:cursor-grabbing touch-none select-none transition-colors ${
                          colorStyle.clipBg
                        } ${
                          isDraggingThis
                            ? 'border-amber-300 ring-2 ring-amber-400/50 z-30'
                            : isClipSelected
                              ? `${colorStyle.clipActiveBorder} ring-1 ring-amber-400/30 z-20`
                              : `${colorStyle.clipBorder} z-10`
                        }`}
                      >
                        {/* Clip Header Strip */}
                        <div className="h-4 px-2 bg-slate-950/60 border-b border-slate-800/60 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-medium text-slate-100 truncate">
                            {clip.name}
                          </span>
                          <span className="text-[9px] font-mono tabular-nums text-slate-400 shrink-0">
                            {isDraggingThis
                              ? `${Math.floor(clip.startBeat / beatsPerBar) + 1}:${
                                  Number(((clip.startBeat % beatsPerBar) + 1).toFixed(2))
                                }`
                              : track.type === 'audio'
                                ? `${((clip.lengthBeats * 60) / Math.max(1, bpm)).toFixed(1)}s`
                                : `${clip.notes.length}음`}
                          </span>
                        </div>

                        {/* Miniature Note Preview OR Audio Waveform Preview */}
                        {lane.laneCount <= 2 && (
                          track.type === 'audio' ? (
                            <div className="relative h-[calc(100%-16px)] w-full px-1 flex items-center gap-[1px] pointer-events-none">
                              {(() => {
                                const peaks = clip.waveformPeaks && clip.waveformPeaks.length > 0 ? clip.waveformPeaks : [0.2];
                                const secPerBeat = 60 / Math.max(1, bpm);
                                const rate = clip.playbackRate ?? 1;
                                const srcDur = Math.max(0.1, clip.audioDurationSec ?? clip.lengthBeats * secPerBeat);
                                const offSec = Math.max(0, clip.audioOffsetSec ?? 0);
                                const visSec = clip.lengthBeats * secPerBeat * rate;
                                const sIdx = Math.floor((offSec / srcDur) * peaks.length);
                                const eIdx = Math.max(sIdx + 1, Math.ceil(((offSec + visSec) / srcDur) * peaks.length));
                                const sliced = peaks.slice(sIdx, Math.min(peaks.length, eIdx));
                                const maxBars = Math.max(12, Math.min(96, Math.floor(widthPx / 4)));
                                const step = Math.max(1, sliced.length / maxBars);
                                const bars: number[] = [];
                                for (let i = 0; i < maxBars; i++) {
                                  const idx = Math.min(sliced.length - 1, Math.floor(i * step));
                                  bars.push(sliced[idx] ?? 0.1);
                                }
                                return bars.map((amp, i) => (
                                  <div
                                    key={i}
                                    style={{ height: `${Math.max(8, Math.min(92, amp * 88))}%` }}
                                    className={`flex-1 rounded-full ${colorStyle.noteBg} opacity-75`}
                                  />
                                ));
                              })()}
                            </div>
                          ) : (
                            <div className="relative h-[calc(100%-16px)] w-full pointer-events-none">
                              {clip.notes.map((note) => {
                                const noteLeft = (note.startBeat / clip.lengthBeats) * 100;
                                const noteWidth = Math.max(
                                  1.5,
                                  (note.durationBeats / clip.lengthBeats) * 100
                                );
                                if (noteLeft > 100) return null;

                                let topPctNote = 50;
                                if (track.type === 'drum') {
                                  const drumOrder = [
                                    'crash',
                                    'ohh',
                                    'chh',
                                    'rim',
                                    'tom',
                                    'clap',
                                    'snare',
                                    'kick',
                                  ];
                                  const idx = drumOrder.indexOf(String(note.pitch));
                                  topPctNote = ((idx >= 0 ? idx : 4) / 8) * 84 + 6;
                                } else {
                                  const norm = 1 - (Number(note.pitch) - minP) / spanP;
                                  topPctNote = Math.max(8, Math.min(86, norm * 78 + 8));
                                }

                                return (
                                  <div
                                    key={note.id}
                                    style={{
                                      left: `${noteLeft}%`,
                                      width: `${Math.min(100 - noteLeft, noteWidth)}%`,
                                      top: `${topPctNote}%`,
                                    }}
                                    className={`absolute h-[3px] rounded-xs ${colorStyle.noteBg} opacity-90`}
                                  />
                                );
                              })}
                            </div>
                          )
                        )}

                        {/* Right-edge Resize Handle */}
                        <div
                          onPointerDown={(e) =>
                            handleClipPointerDown(e, 'resize', track, trackIdx, clip)
                          }
                          title="드래그하여 클립 길이 조절 (Shift: 세밀 조절)"
                          className="absolute right-0 top-0 bottom-0 w-2.5 flex items-center justify-center cursor-ew-resize touch-none hover:bg-amber-400/50 transition-colors z-10"
                        >
                          <span className="w-[2px] h-3 rounded-full bg-white/30 group-hover:bg-white/75 pointer-events-none" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Playhead Indicator Line */}
            <div
              style={{ left: `${currentBeat * BEAT_PX}px` }}
              className="absolute top-0 bottom-0 w-[2px] bg-amber-400 pointer-events-none z-20"
            >
              <div className="w-2.5 h-2.5 -ml-[4px] bg-amber-400 rotate-45 -mt-1" />
            </div>
          </div>
        </div>
      </div>
      )}
    </section>
  );
}
