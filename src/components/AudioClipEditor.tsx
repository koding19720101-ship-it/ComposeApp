import { useRef, useState } from 'react';
import { AudioWaveform, RotateCcw, Scissors, Upload, Volume2 } from 'lucide-react';
import { TRACK_COLOR_STYLES } from '../constants/instruments';
import type { DawClip, DawTrack } from '../types/daw';

interface AudioClipEditorProps {
  track: DawTrack;
  clip: DawClip | null;
  bpm: number;
  currentBeat: number;
  onUploadAudio: (file: File, targetTrackId?: string, replaceClipId?: string) => void;
  onUpdateClip: (trackId: string, clipId: string, patch: Partial<DawClip>) => void;
  onSeekBeat: (beat: number) => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function AudioClipEditor({
  track,
  clip,
  bpm,
  currentBeat,
  onUploadAudio,
  onUpdateClip,
  onSeekBeat,
}: AudioClipEditorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const colorStyle = TRACK_COLOR_STYLES[track.color];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, replaceClipId?: string) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onUploadAudio(file, track.id, replaceClipId);
    }
  };

  const handleDrop = (e: React.DragEvent, replaceClipId?: string) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadAudio(file, track.id, replaceClipId);
    }
  };

  if (!clip || !clip.audioFileId) {
    return (
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => handleDrop(e, clip?.id)}
        className={`flex-1 min-h-0 flex flex-col items-center justify-center p-6 text-center transition-colors ${
          isDragOver ? 'bg-teal-950/30' : 'bg-[#0b1120]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
          className="hidden"
          onChange={(e) => handleFileChange(e, clip?.id)}
        />
        <div
          className={`w-full max-w-md rounded-xl border border-dashed p-8 flex flex-col items-center gap-3 transition-colors ${
            isDragOver ? 'border-teal-400 bg-teal-500/10' : 'border-slate-700 bg-[#111827]/70'
          }`}
        >
          <AudioWaveform className="w-8 h-8 text-teal-400" />
          <div>
            <p className="text-sm font-semibold text-slate-100">음원 파일 업로드</p>
            <p className="text-xs text-slate-400 mt-1">
              MP3, WAV, OGG, M4A, FLAC 파일을 여기에 끌어다 놓거나 버튼을 눌러 불러오세요.
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>내 기기에서 음원 선택</span>
          </button>
        </div>
      </section>
    );
  }

  const secPerBeat = 60 / Math.max(1, bpm);
  const playbackRate = clip.playbackRate ?? 1;
  const audioGain = clip.audioGain ?? 1;
  const sourceDuration = clip.audioDurationSec ?? clip.lengthBeats * secPerBeat;
  const offsetSec = Math.max(0, Math.min(sourceDuration - 0.1, clip.audioOffsetSec ?? 0));
  const peaks = clip.waveformPeaks && clip.waveformPeaks.length > 0 ? clip.waveformPeaks : [0.25];
  const visibleSourceSec = Math.max(0.1, clip.lengthBeats * secPerBeat * playbackRate);
  const localBeat = currentBeat - clip.startBeat;
  const showPlayhead = localBeat >= 0 && localBeat <= clip.lengthBeats;
  const playheadPct = (localBeat / Math.max(0.01, clip.lengthBeats)) * 100;

  const startRatio = offsetSec / Math.max(0.01, sourceDuration);
  const endRatio = Math.min(1, (offsetSec + visibleSourceSec) / Math.max(0.01, sourceDuration));
  const startIdx = Math.floor(startRatio * peaks.length);
  const endIdx = Math.max(startIdx + 1, Math.ceil(endRatio * peaks.length));
  const visiblePeaks = peaks.slice(startIdx, endIdx);

  const handleWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const nextBeat = clip.startBeat + frac * clip.lengthBeats;
    onSeekBeat(Math.round(nextBeat * 4) / 4);
  };

  const handleFitFullLength = () => {
    const remainingSec = Math.max(0.1, sourceDuration - offsetSec);
    const fullBeats = Math.max(0.5, Math.round((remainingSec / playbackRate / secPerBeat) * 100) / 100);
    onUpdateClip(track.id, clip.id, { lengthBeats: fullBeats });
  };

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => handleDrop(e, clip.id)}
      className="flex-1 min-h-0 flex flex-col bg-[#0b1120]"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
        className="hidden"
        onChange={(e) => handleFileChange(e, clip.id)}
      />

      {/* Editor Toolbar */}
      <div className="px-3 py-1.5 bg-[#161f33] border-b border-slate-800/90 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
          <span className={`w-2 h-2 rounded-sm shrink-0 ${colorStyle.dot}`} />
          <span className="font-semibold text-slate-100 whitespace-nowrap">오디오 클립</span>
          <span className="text-slate-500">·</span>
          <span className="text-teal-300 font-medium truncate max-w-[260px]">
            {clip.audioFileName || clip.name}
          </span>
          <span className="font-mono tabular-nums text-[11px] text-slate-400">
            ({formatDuration(sourceDuration)} 원본)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={handleFitFullLength}
            title="트리밍 시작 지점 이후 원본 전체 길이에 맞게 클립 길이 조정"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#0b1120] border border-slate-700 hover:border-teal-400/60 text-xs text-slate-200 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 text-teal-400" />
            <span>원본 길이 맞춤</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/50 text-xs font-medium text-teal-200 transition-colors cursor-pointer"
          >
            <Upload className="w-3 h-3" />
            <span>음원 교체</span>
          </button>
        </div>
      </div>

      {/* Interactive Waveform View */}
      <div className="flex-1 min-h-0 flex flex-col justify-center p-4 sm:p-6 gap-4 overflow-y-auto">
        <div
          onClick={handleWaveformClick}
          title="클릭하여 해당 위치로 재생 헤드 이동"
          className={`relative w-full h-40 sm:h-52 rounded-lg border bg-[#0f172a] overflow-hidden cursor-pointer select-none px-2 flex items-center gap-[2px] ${
            isDragOver ? 'border-teal-400 ring-2 ring-teal-400/30' : 'border-slate-800'
          }`}
        >
          {/* Center zero line */}
          <div className="absolute left-0 right-0 top-1/2 h-px bg-slate-800 pointer-events-none" />

          {visiblePeaks.map((amp, i) => {
            const pct = Math.max(4, Math.min(94, amp * 88));
            return (
              <div
                key={i}
                className="flex-1 flex items-center justify-center h-full pointer-events-none"
              >
                <div
                  style={{ height: `${pct}%` }}
                  className={`w-full max-w-[6px] rounded-full ${colorStyle.noteBg} opacity-80`}
                />
              </div>
            );
          })}

          {showPlayhead && (
            <div
              style={{ left: `${playheadPct}%` }}
              className="absolute top-0 bottom-0 w-[2px] bg-amber-400 pointer-events-none z-10"
            />
          )}

          <div className="absolute bottom-2 left-2.5 px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-800 text-[10px] font-mono tabular-nums text-slate-300 pointer-events-none">
            {formatDuration(offsetSec)}
          </div>
          <div className="absolute bottom-2 right-2.5 px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-800 text-[10px] font-mono tabular-nums text-slate-300 pointer-events-none">
            {formatDuration(Math.min(sourceDuration, offsetSec + visibleSourceSec))}
          </div>
        </div>

        {/* Audio Controls Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#111827] border border-slate-800/90 rounded-lg p-3.5">
          {/* Clip Volume */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium">
                <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                클립 볼륨
              </span>
              <span className="font-mono tabular-nums text-amber-300">
                {Math.round(audioGain * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={audioGain}
              onChange={(e) =>
                onUpdateClip(track.id, clip.id, { audioGain: Number(e.target.value) })
              }
              className="studio-slider w-full"
            />
          </div>

          {/* Start Offset Trim */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium">
                <Scissors className="w-3.5 h-3.5 text-teal-400" />
                시작 지점 자르기
              </span>
              <span className="font-mono tabular-nums text-teal-300">
                {formatDuration(offsetSec)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, sourceDuration - 0.25)}
              step={0.05}
              value={offsetSec}
              onChange={(e) =>
                onUpdateClip(track.id, clip.id, {
                  audioOffsetSec: Math.round(Number(e.target.value) * 100) / 100,
                })
              }
              className="studio-slider w-full"
            />
          </div>

          {/* Playback Speed */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">재생 속도 / 피치</span>
              <span className="font-mono tabular-nums text-sky-300">
                {playbackRate.toFixed(2)}×
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={playbackRate}
                onChange={(e) =>
                  onUpdateClip(track.id, clip.id, {
                    playbackRate: Math.round(Number(e.target.value) * 100) / 100,
                  })
                }
                className="studio-slider flex-1"
              />
              <button
                type="button"
                onClick={() => onUpdateClip(track.id, clip.id, { playbackRate: 1 })}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300 cursor-pointer"
              >
                1x
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Info */}
      <div className="min-h-8 px-3 py-1 bg-[#111827] border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 shrink-0">
        <span>
          타임라인에서 클립을 드래그해 위치를 옮기거나 오른쪽 끝을 끌어 길이를 조절할 수 있습니다.
        </span>
        <span className="font-mono tabular-nums text-slate-500">
          클립 {Number(clip.lengthBeats.toFixed(2))}박 · 표시 {formatDuration(visibleSourceSec / playbackRate)}
        </span>
      </div>
    </section>
  );
}
