import { ChevronDown, ChevronUp, Circle } from 'lucide-react';
import { useState } from 'react';
import { isBlackKey, midiToNoteName } from '../constants/chords';
import { DRUM_VOICE_LANES } from '../constants/instruments';
import type { DawTrack, DrumVoiceKey } from '../types/daw';

interface VirtualKeyboardBarProps {
  track: DawTrack;
  isRecording: boolean;
  isPlaying: boolean;
  octave: number;
  activeNotes: Set<number>;
  onChangeOctave: (oct: number) => void;
  onTriggerPitch: (pitch: number) => void;
  onTriggerDrum: (voice: DrumVoiceKey) => void;
}

const KEY_SHORTCUTS: Record<number, string> = {
  0: 'A',
  1: 'W',
  2: 'S',
  3: 'E',
  4: 'D',
  5: 'F',
  6: 'T',
  7: 'G',
  8: 'Y',
  9: 'H',
  10: 'U',
  11: 'J',
  12: 'K',
  14: 'L',
};

export function VirtualKeyboardBar({
  track,
  isRecording,
  isPlaying,
  octave,
  activeNotes,
  onChangeOctave,
  onTriggerPitch,
  onTriggerDrum,
}: VirtualKeyboardBarProps) {
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerHeight < 860
  );
  const startMidi = (octave + 1) * 12; // e.g., octave 4 -> C4 = 60
  const keys = Array.from({ length: 25 }, (_, i) => startMidi + i); // 2 octaves + top C
  const whiteKeys = keys.filter((m) => !isBlackKey(m));

  return (
    <div className="bg-[#111827] border-t border-slate-800/90 shrink-0">
      {/* Header Strip */}
      <div className="h-7 px-3 flex items-center justify-between gap-3 border-b border-slate-800/70">
        <div className="flex items-center gap-2 text-xs min-w-0 truncate">
          <span className="font-semibold text-slate-200 whitespace-nowrap">
            {track.type === 'drum' ? '드럼 패드 & 스텝 녹음' : '가상 건반 & 노트 녹음'}
          </span>
          <span className="text-slate-500 hidden sm:inline">·</span>
          {isRecording ? (
            <span className="inline-flex items-center gap-1.5 text-red-400 font-medium truncate">
              <Circle className="w-2.5 h-2.5 fill-red-500 text-red-500 shrink-0" />
              <span className="truncate">
                {isPlaying
                  ? '실시간 녹음 중: 건반을 누르면 재생 헤드 위치에 찍힙니다'
                  : '스텝 녹음 대기: 건반을 누르면 노트가 찍히고 다음 스텝으로 이동합니다'}
              </span>
            </span>
          ) : (
            <span className="text-slate-400 hidden sm:inline truncate">
              {track.type === 'drum'
                ? '숫자 키(1~8) 또는 패드를 눌러 소리를 미리듣거나 REC로 녹음하세요'
                : 'PC 키보드(A·W·S·E·D·F...)로 연주하거나 REC 버튼을 켜고 노트를 찍어 넣으세요'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {track.type === 'instrument' && !collapsed && (
            <div className="flex items-center gap-1 text-xs">
              <span className="text-slate-400 hidden sm:inline">옥타브</span>
              <button
                type="button"
                onClick={() => onChangeOctave(Math.max(1, octave - 1))}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[11px] cursor-pointer"
              >
                Z -
              </button>
              <span className="font-mono tabular-nums text-amber-300 w-6 text-center text-[11px]">
                C{octave}
              </span>
              <button
                type="button"
                onClick={() => onChangeOctave(Math.min(6, octave + 1))}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[11px] cursor-pointer"
              >
                X +
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-amber-300 cursor-pointer whitespace-nowrap"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{collapsed ? '건반 열기' : '접기'}</span>
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="px-3 py-1.5 bg-[#0b1120]">
          {track.type === 'drum' ? (
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 max-w-5xl mx-auto">
              {DRUM_VOICE_LANES.map((lane) => (
                <button
                  key={lane.key}
                  type="button"
                  onPointerDown={() => onTriggerDrum(lane.key)}
                  className="h-11 rounded-md bg-[#161f33] hover:bg-rose-600/30 active:bg-rose-600 border border-slate-700/80 hover:border-rose-400 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer"
                >
                  <span className="text-xs font-semibold text-slate-100">{lane.shortLabel}</span>
                  <span className="text-[10px] text-slate-400 truncate max-w-full px-1">
                    {lane.label.split(' ')[0]} · [{lane.shortcut}]
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="relative h-14 max-w-5xl mx-auto select-none flex">
              {/* White Keys */}
              {whiteKeys.map((midi) => {
                const offset = midi - startMidi;
                const shortcut = KEY_SHORTCUTS[offset];
                const isPressed = activeNotes.has(midi);
                return (
                  <button
                    key={midi}
                    type="button"
                    onPointerDown={() => onTriggerPitch(midi)}
                    className={`flex-1 h-full border border-slate-700/90 rounded-b-md flex flex-col justify-end items-center pb-1.5 transition-colors cursor-pointer ${
                      isPressed
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-100 hover:bg-amber-100 text-slate-700'
                    }`}
                  >
                    {shortcut && (
                      <span className="text-[9px] font-mono font-bold text-slate-500">
                        {shortcut}
                      </span>
                    )}
                    <span className="text-[9px] font-mono font-medium">
                      {midi % 12 === 0 ? midiToNoteName(midi) : ''}
                    </span>
                  </button>
                );
              })}

              {/* Black Keys Overlay */}
              <div className="absolute inset-0 pointer-events-none flex">
                {whiteKeys.map((midi, whiteIdx) => {
                  const nextMidi = midi + 1;
                  const hasSharp = isBlackKey(nextMidi) && whiteIdx < whiteKeys.length - 1;
                  const offset = nextMidi - startMidi;
                  const shortcut = KEY_SHORTCUTS[offset];
                  const isPressed = activeNotes.has(nextMidi);

                  return (
                    <div key={midi} className="flex-1 relative">
                      {hasSharp && (
                        <button
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            onTriggerPitch(nextMidi);
                          }}
                          className={`pointer-events-auto absolute top-0 -right-[30%] w-[60%] h-[62%] z-10 rounded-b-sm border border-slate-950 flex flex-col justify-end items-center pb-1 transition-colors cursor-pointer ${
                            isPressed
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-[#0f172a] hover:bg-slate-800 text-slate-300'
                          }`}
                        >
                          {shortcut && (
                            <span className="text-[9px] font-mono text-slate-400">{shortcut}</span>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
