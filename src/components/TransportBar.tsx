import { Circle, Pause, Play, Repeat, RotateCcw, Square, Volume2 } from 'lucide-react';
import type { SnapGridValue } from '../types/daw';

interface TransportBarProps {
  projectName: string;
  isPlaying: boolean;
  isRecording: boolean;
  currentBeat: number;
  bpm: number;
  beatsPerBar: number;
  totalBars: number;
  loopEnabled: boolean;
  loopRange: [number, number];
  metronomeEnabled: boolean;
  snapGrid: SnapGridValue;
  masterVolume: number;
  onRenameProject: (name: string) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onRewind: () => void;
  onToggleRecord: () => void;
  onChangeBpm: (bpm: number) => void;
  onToggleLoop: () => void;
  onChangeLoopRange: (range: [number, number]) => void;
  onToggleMetronome: () => void;
  onChangeSnapGrid: (snap: SnapGridValue) => void;
  onChangeTotalBars: (bars: number) => void;
  onChangeMasterVolume: (vol: number) => void;
}

export function TransportBar({
  projectName,
  isPlaying,
  isRecording,
  currentBeat,
  bpm,
  beatsPerBar,
  totalBars,
  loopEnabled,
  loopRange,
  metronomeEnabled,
  snapGrid,
  masterVolume,
  onRenameProject,
  onTogglePlay,
  onStop,
  onRewind,
  onToggleRecord,
  onChangeBpm,
  onToggleLoop,
  onChangeLoopRange,
  onToggleMetronome,
  onChangeSnapGrid,
  onChangeTotalBars,
  onChangeMasterVolume,
}: TransportBarProps) {
  const bar = Math.floor(currentBeat / beatsPerBar) + 1;
  const beatInBar = Math.floor(currentBeat % beatsPerBar) + 1;
  const sixteenth = Math.floor((currentBeat % 1) * 4) + 1;

  return (
    <div className="bg-[#111827] border-b border-slate-800/90 px-3 py-1.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2 shrink-0">
      {/* Left: Project title + Transport controls */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0">
        <input
          type="text"
          value={projectName}
          onChange={(e) => onRenameProject(e.target.value)}
          aria-label="프로젝트 이름"
          className="w-28 xl:w-40 bg-[#0b1120] border border-slate-800 focus:border-amber-500/70 rounded-md px-2 py-1 text-xs font-medium text-slate-100 outline-none truncate"
        />

        <div className="flex items-center gap-0.5 bg-[#0b1120] border border-slate-800 rounded-md p-0.5 shrink-0">
          <button
            type="button"
            onClick={onRewind}
            title="처음으로 이동"
            className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onStop}
            title="정지 (Stop)"
            className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            title="재생 / 일시정지 (Space)"
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isPlaying
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? '정지' : '재생'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleRecord}
            title="노트 녹음 대기 (REC: 건반/화음을 누르면 그리드에 바로 찍힙니다)"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isRecording
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'text-slate-400 hover:text-red-400 hover:bg-slate-800'
            }`}
          >
            <Circle className={`w-2.5 h-2.5 ${isRecording ? 'fill-white' : 'fill-red-500/80 text-red-500/80'}`} />
            <span>REC</span>
          </button>
        </div>

        {/* Time readout */}
        <div
          className="bg-[#0b1120] border border-slate-800 rounded-md px-2.5 py-1 flex items-center gap-1.5 font-mono tabular-nums text-xs shrink-0"
          title="현재 마디 : 박 : 16분음표 스텝"
        >
          <span className="text-slate-400 hidden sm:inline">POS</span>
          <span className="text-amber-400 font-semibold">
            {String(bar).padStart(2, '0')}:{beatInBar}:{sixteenth}
          </span>
        </div>
      </div>

      {/* Center: Tempo, Loop, Snap, Bars */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
        {/* BPM */}
        <div className="flex items-center gap-1 bg-[#0b1120] border border-slate-800 rounded-md px-2 py-1">
          <span className="text-[11px] font-medium text-slate-400">BPM</span>
          <button
            type="button"
            onClick={() => onChangeBpm(Math.max(40, bpm - 1))}
            className="w-4 h-5 flex items-center justify-center rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            -
          </button>
          <input
            type="number"
            min={40}
            max={220}
            value={bpm}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (!Number.isNaN(val)) onChangeBpm(Math.max(40, Math.min(220, val)));
            }}
            aria-label="BPM"
            className="w-9 bg-transparent text-center font-mono tabular-nums text-xs font-semibold text-slate-100 outline-none"
          />
          <button
            type="button"
            onClick={() => onChangeBpm(Math.min(220, bpm + 1))}
            className="w-4 h-5 flex items-center justify-center rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            +
          </button>
        </div>

        {/* Loop toggle & bar range */}
        <div className="flex items-center gap-1 bg-[#0b1120] border border-slate-800 rounded-md px-1.5 py-1">
          <button
            type="button"
            onClick={onToggleLoop}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              loopEnabled
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Repeat className="w-3 h-3" />
            <span>반복</span>
          </button>
          <input
            type="number"
            min={1}
            max={loopRange[1]}
            value={loopRange[0]}
            onChange={(e) => {
              const start = Math.max(1, Math.min(loopRange[1], Number(e.target.value) || 1));
              onChangeLoopRange([start, loopRange[1]]);
            }}
            aria-label="반복 시작 마디"
            className="w-7 bg-slate-900 border border-slate-800 rounded text-center font-mono tabular-nums text-[11px] text-slate-200 py-0.5 outline-none"
          />
          <span className="text-slate-500 text-[11px]">~</span>
          <input
            type="number"
            min={loopRange[0]}
            max={totalBars}
            value={loopRange[1]}
            onChange={(e) => {
              const end = Math.max(loopRange[0], Math.min(totalBars, Number(e.target.value) || loopRange[0]));
              onChangeLoopRange([loopRange[0], end]);
            }}
            aria-label="반복 끝 마디"
            className="w-7 bg-slate-900 border border-slate-800 rounded text-center font-mono tabular-nums text-[11px] text-slate-200 py-0.5 outline-none"
          />
        </div>

        {/* Metronome */}
        <button
          type="button"
          onClick={onToggleMetronome}
          className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
            metronomeEnabled
              ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
              : 'bg-[#0b1120] border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          메트로놈
        </button>

        {/* Snap Grid */}
        <div className="flex items-center gap-0.5 bg-[#0b1120] border border-slate-800 rounded-md p-0.5">
          <span className="px-1.5 text-[11px] text-slate-400">스냅</span>
          {(
            [
              { val: 1 as SnapGridValue, label: '1/4' },
              { val: 0.5 as SnapGridValue, label: '1/8' },
              { val: 0.25 as SnapGridValue, label: '1/16' },
            ] as const
          ).map((item) => (
            <button
              key={item.val}
              type="button"
              onClick={() => onChangeSnapGrid(item.val)}
              className={`px-1.5 py-0.5 rounded text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                snapGrid === item.val
                  ? 'bg-slate-700 text-slate-100 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Total Bars */}
        <div className="flex items-center gap-1 bg-[#0b1120] border border-slate-800 rounded-md px-2 py-1">
          <select
            value={totalBars}
            onChange={(e) => onChangeTotalBars(Number(e.target.value))}
            aria-label="전체 마디 길이"
            className="bg-transparent text-[11px] font-mono tabular-nums text-slate-200 outline-none cursor-pointer"
          >
            <option value={8} className="bg-slate-900">
              8마디
            </option>
            <option value={12} className="bg-slate-900">
              12마디
            </option>
            <option value={16} className="bg-slate-900">
              16마디
            </option>
            <option value={24} className="bg-slate-900">
              24마디
            </option>
            <option value={32} className="bg-slate-900">
              32마디
            </option>
          </select>
        </div>
      </div>

      {/* Right: Master Volume */}
      <div className="flex items-center gap-1.5 bg-[#0b1120] border border-slate-800 rounded-md px-2 py-1 shrink-0">
        <Volume2 className="w-3.5 h-3.5 text-slate-400" />
        <input
          type="range"
          min={0}
          max={1.1}
          step={0.01}
          value={masterVolume}
          onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
          aria-label="마스터 볼륨"
          className="studio-slider w-16"
        />
        <span className="font-mono tabular-nums text-[11px] text-slate-400 w-7 text-right">
          {Math.round(masterVolume * 100)}%
        </span>
      </div>
    </div>
  );
}
