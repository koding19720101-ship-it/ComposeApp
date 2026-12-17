import { useState } from 'react';
import { Copy, Sparkles, Trash2 } from 'lucide-react';
import {
  DRUM_PATTERN_PRESETS,
  createDrumPatternNotes,
  createId,
  type DrumPresetId,
} from '../constants/demoProjects';
import {
  DRUM_INSTRUMENTS,
  DRUM_VOICE_LANES,
  TRACK_COLOR_STYLES,
  getInstrumentDef,
} from '../constants/instruments';
import type { DawClip, DawNote, DawTrack, DrumVoiceKey, InstrumentId } from '../types/daw';

interface DrumMachineEditorProps {
  track: DawTrack;
  clip: DawClip | null;
  beatsPerBar: number;
  currentBeat: number;
  isPlaying: boolean;
  onCreateClip: (trackId: string, startBeat: number) => void;
  onChangeInstrument: (trackId: string, instrumentId: InstrumentId) => void;
  onUpdateClipNotes: (trackId: string, clipId: string, notes: DawNote[]) => void;
  onPreviewDrum: (trackId: string, voice: DrumVoiceKey, velocity?: number) => void;
}

export function DrumMachineEditor({
  track,
  clip,
  beatsPerBar,
  currentBeat,
  isPlaying,
  onCreateClip,
  onChangeInstrument,
  onUpdateClipNotes,
  onPreviewDrum,
}: DrumMachineEditorProps) {
  const [activeBarIndex, setActiveBarIndex] = useState(0);
  const [selectedPreset, setSelectedPreset] = useState<DrumPresetId>('lofi');

  const instDef = getInstrumentDef(track.instrumentId);
  const colorStyle = TRACK_COLOR_STYLES[track.color];

  if (!clip) {
    return (
      <div className="flex-1 bg-[#0f172a] flex flex-col items-center justify-center p-8 text-center">
        <p className="text-sm font-medium text-slate-200 mb-1">
          선택된 드럼 클립이 없습니다 ({track.name})
        </p>
        <p className="text-xs text-slate-400 mb-4">
          타임라인에서 드럼 클립을 선택하거나 새로 만들어 16스텝 비트를 찍어보세요.
        </p>
        <button
          type="button"
          onClick={() => onCreateClip(track.id, 0)}
          className="px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          새 드럼 비트 클립 만들기
        </button>
      </div>
    );
  }

  const barsInClip = Math.max(1, Math.ceil(clip.lengthBeats / beatsPerBar));
  const safeBarIndex = Math.min(activeBarIndex, barsInClip - 1);
  const barStartBeat = safeBarIndex * beatsPerBar;

  // Determine active step inside current bar during playback
  const localBeat = currentBeat - clip.startBeat;
  const isInsideThisBar =
    isPlaying && localBeat >= barStartBeat && localBeat < barStartBeat + beatsPerBar;
  const activeStep = isInsideThisBar ? Math.floor((localBeat - barStartBeat) * 4) : -1;

  const findStepNote = (voice: DrumVoiceKey, stepIdx: number): DawNote | undefined => {
    const targetBeat = barStartBeat + stepIdx * 0.25;
    return clip.notes.find(
      (n) => n.pitch === voice && Math.abs(n.startBeat - targetBeat) < 0.05
    );
  };

  const handleToggleStep = (voice: DrumVoiceKey, stepIdx: number, forceRemove = false) => {
    const targetBeat = barStartBeat + stepIdx * 0.25;
    if (targetBeat >= clip.lengthBeats) return;

    const existing = findStepNote(voice, stepIdx);
    if (forceRemove) {
      if (!existing) return;
      onUpdateClipNotes(
        track.id,
        clip.id,
        clip.notes.filter((n) => n.id !== existing.id)
      );
      return;
    }

    if (!existing) {
      const nextNote: DawNote = {
        id: createId('dn'),
        pitch: voice,
        startBeat: targetBeat,
        durationBeats: 0.25,
        velocity: 94,
      };
      onUpdateClipNotes(track.id, clip.id, [...clip.notes, nextNote]);
      onPreviewDrum(track.id, voice, 94);
    } else if (existing.velocity < 115) {
      // Promote to accent hit
      onUpdateClipNotes(
        track.id,
        clip.id,
        clip.notes.map((n) => (n.id === existing.id ? { ...n, velocity: 124 } : n))
      );
      onPreviewDrum(track.id, voice, 124);
    } else {
      // Turn off
      onUpdateClipNotes(
        track.id,
        clip.id,
        clip.notes.filter((n) => n.id !== existing.id)
      );
    }
  };

  const handleApplyPreset = () => {
    const generated = createDrumPatternNotes(selectedPreset, barsInClip);
    onUpdateClipNotes(track.id, clip.id, generated);
    onPreviewDrum(track.id, 'kick', 110);
  };

  const handleCopyBarToAll = () => {
    const barNotes = clip.notes.filter(
      (n) => n.startBeat >= barStartBeat && n.startBeat < barStartBeat + beatsPerBar
    );
    const nextNotes: DawNote[] = [];
    for (let b = 0; b < barsInClip; b++) {
      const offset = b * beatsPerBar;
      for (const n of barNotes) {
        const rel = n.startBeat - barStartBeat;
        if (offset + rel < clip.lengthBeats) {
          nextNotes.push({
            ...n,
            id: createId('dn'),
            startBeat: offset + rel,
          });
        }
      }
    }
    onUpdateClipNotes(track.id, clip.id, nextNotes);
  };

  return (
    <section className="flex-1 min-h-0 flex flex-col bg-[#0b1120]">
      {/* Header Toolbar */}
      <div className="px-3 py-1.5 bg-[#161f33] border-b border-slate-800/90 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-xs">
            <span className={`w-2 h-2 rounded-sm ${colorStyle.dot}`} />
            <span className="font-semibold text-slate-100">드럼 머신</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300">{track.name}</span>
            <span className="text-slate-500 hidden xl:inline">·</span>
            <span className="text-[11px] text-slate-400 hidden xl:inline">{instDef.sourceLabel}</span>
          </div>

          <div className="flex items-center gap-1.5 pl-2.5 border-l border-slate-700/80">
            <span className="text-[11px] text-slate-400 hidden md:inline">드럼 키트</span>
            <select
              value={track.instrumentId}
              onChange={(e) => onChangeInstrument(track.id, e.target.value as InstrumentId)}
              aria-label="드럼 키트 선택"
              className="bg-[#0b1120] border border-rose-500/40 focus:border-rose-400 rounded px-2 py-0.5 text-xs font-medium text-rose-200 outline-none cursor-pointer"
            >
              {DRUM_INSTRUMENTS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-slate-900 text-slate-100">
                  {opt.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {/* Bar Selector Tabs */}
          {barsInClip > 1 && (
            <div className="flex items-center gap-0.5 bg-[#0b1120] border border-slate-800 rounded-md p-0.5">
              {Array.from({ length: barsInClip }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveBarIndex(idx)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                    safeBarIndex === idx
                      ? 'bg-slate-700 text-slate-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {idx + 1}마디
                </button>
              ))}
            </div>
          )}

          {barsInClip > 1 && (
            <button
              type="button"
              onClick={handleCopyBarToAll}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0b1120] border border-slate-800 hover:border-slate-600 text-[11px] text-slate-300 transition-colors cursor-pointer"
              title="현재 마디의 드럼 패턴을 이 클립의 모든 마디에 복제"
            >
              <Copy className="w-3 h-3" />
              <span>전 마디 복제</span>
            </button>
          )}

          {/* Preset beat generator */}
          <div className="flex items-center gap-1">
            <select
              value={selectedPreset}
              onChange={(e) => setSelectedPreset(e.target.value as DrumPresetId)}
              aria-label="드럼 비트 프리셋"
              className="bg-[#0b1120] border border-slate-700 rounded px-2 py-0.5 text-[11px] text-slate-200 outline-none cursor-pointer"
            >
              {DRUM_PATTERN_PRESETS.map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-900">
                  {p.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleApplyPreset}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-rose-600 hover:text-white text-[11px] font-medium text-rose-300 border border-rose-500/30 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>비트 채우기</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onUpdateClipNotes(track.id, clip.id, [])}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0b1120] border border-slate-800 hover:border-red-500/50 text-[11px] text-slate-300 hover:text-red-300 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>비우기</span>
          </button>
        </div>
      </div>

      {/* 16-Step Drum Matrix */}
      <div className="flex-1 min-h-0 overflow-auto p-3">
        <div className="max-w-5xl min-w-[660px] mx-auto flex flex-col gap-1">
          {/* Step Numbers Header */}
          <div className="flex items-center gap-2 pl-30 sm:pl-38 pr-1 pb-0.5">
            <div className="grid grid-cols-16 gap-1 flex-1">
              {Array.from({ length: 16 }).map((_, stepIdx) => {
                const isBeatHead = stepIdx % 4 === 0;
                const isActive = activeStep === stepIdx;
                return (
                  <div
                    key={stepIdx}
                    className={`text-center font-mono tabular-nums text-[10px] py-0.5 rounded ${
                      isActive
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : isBeatHead
                          ? 'text-slate-200 font-semibold'
                          : 'text-slate-500'
                    }`}
                  >
                    {stepIdx + 1}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 8 Drum Rows */}
          {DRUM_VOICE_LANES.map((lane) => (
            <div
              key={lane.key}
              className="flex items-center gap-2 bg-[#111827] border border-slate-800/80 rounded-md p-1"
            >
              <button
                type="button"
                onClick={() => onPreviewDrum(track.id, lane.key, 108)}
                className="w-28 sm:w-36 shrink-0 px-2 py-1 rounded bg-[#0b1120] hover:bg-slate-800 border border-slate-800 flex items-center justify-between text-[11px] text-slate-200 transition-colors cursor-pointer"
                title="소리 미리듣기 (REC 대기 시 현재 위치에 찍힘)"
              >
                <span className="font-medium truncate">{lane.label}</span>
                <span className="font-mono text-[10px] text-slate-400 shrink-0 ml-1">{lane.shortLabel}</span>
              </button>

              <div className="grid grid-cols-16 gap-1 flex-1">
                {Array.from({ length: 16 }).map((_, stepIdx) => {
                  const note = findStepNote(lane.key, stepIdx);
                  const isAccent = note && note.velocity >= 115;
                  const isBeatGroupEven = Math.floor(stepIdx / 4) % 2 === 0;
                  const isPlayStep = activeStep === stepIdx;

                  return (
                    <button
                      key={stepIdx}
                      type="button"
                      onClick={() => handleToggleStep(lane.key, stepIdx)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        handleToggleStep(lane.key, stepIdx, true);
                      }}
                      title={`${lane.label} · 스텝 ${stepIdx + 1} (클릭: 켜기/강세/끄기, 우클릭: 끄기)`}
                      className={`h-7 rounded transition-all cursor-pointer border ${
                        note
                          ? isAccent
                            ? 'bg-amber-400 border-amber-300 shadow-sm'
                            : 'bg-rose-500 border-rose-400'
                          : isBeatGroupEven
                            ? 'bg-[#1a2438] border-slate-700/70 hover:border-slate-500'
                            : 'bg-[#131b2c] border-slate-800 hover:border-slate-600'
                      } ${isPlayStep ? 'ring-2 ring-amber-300/90' : ''}`}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <p className="max-w-5xl min-w-[660px] mx-auto mt-2 text-[11px] text-slate-400">
          패드를 한 번 클릭하면 일반 타격(분홍), 두 번 클릭하면 강세 액센트(호박색), 세 번 클릭하면 꺼집니다. 우클릭으로 바로 끌 수 있습니다.
        </p>
      </div>
    </section>
  );
}
