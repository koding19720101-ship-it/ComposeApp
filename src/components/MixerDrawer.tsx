import { X } from 'lucide-react';
import {
  DRUM_INSTRUMENTS,
  MELODIC_INSTRUMENT_GROUPS,
  TRACK_COLOR_STYLES,
} from '../constants/instruments';
import type { DawTrack, InstrumentId } from '../types/daw';

interface MixerDrawerProps {
  tracks: DawTrack[];
  masterVolume: number;
  onClose: () => void;
  onUpdateTrack: (trackId: string, patch: Partial<DawTrack>) => void;
  onChangeInstrument: (trackId: string, instrumentId: InstrumentId) => void;
  onChangeMasterVolume: (vol: number) => void;
}

export function MixerDrawer({
  tracks,
  masterVolume,
  onClose,
  onUpdateTrack,
  onChangeInstrument,
  onChangeMasterVolume,
}: MixerDrawerProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-6">
      <div className="w-full max-w-5xl bg-[#111827] border border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-5 py-3.5 bg-[#161f33] border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3
              className="text-base font-semibold text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              트랙 믹서 & 이펙트 콘솔
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              각 트랙의 볼륨, 좌우 팬(Pan), 리버브 공간감, 음소거/솔로 및 실제 악기를 미세 조정합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-x-auto flex gap-3 items-stretch">
          {tracks.map((track) => {
            const colorStyle = TRACK_COLOR_STYLES[track.color];

            return (
              <div
                key={track.id}
                className="w-48 shrink-0 bg-[#0b1120] border border-slate-800/90 rounded-lg p-3 flex flex-col justify-between gap-3"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-sm shrink-0 ${colorStyle.dot}`} />
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {track.name}
                    </span>
                  </div>

                  {track.type === 'audio' ? (
                    <div className="w-full bg-[#161f33] border border-teal-500/35 rounded px-2 py-1 text-[11px] font-medium text-teal-300">
                      업로드된 음원 (Audio)
                    </div>
                  ) : (
                    <select
                      value={track.instrumentId}
                      onChange={(e) => onChangeInstrument(track.id, e.target.value as InstrumentId)}
                      aria-label={`${track.name} 믹서 악기`}
                      className="w-full bg-[#161f33] border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 outline-none cursor-pointer"
                    >
                      {track.type === 'drum'
                        ? DRUM_INSTRUMENTS.map((opt) => (
                            <option key={opt.id} value={opt.id} className="bg-slate-900">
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
                                <option key={opt.id} value={opt.id} className="bg-slate-900 text-slate-100">
                                  {opt.name}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                    </select>
                  )}
                </div>

                {/* Pan & Reverb */}
                <div className="flex flex-col gap-2.5 py-2 border-y border-slate-800/80">
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>좌우 팬 (Pan)</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {track.pan === 0
                          ? 'C'
                          : track.pan < 0
                            ? `L${Math.round(Math.abs(track.pan) * 100)}`
                            : `R${Math.round(track.pan * 100)}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={track.pan}
                      onChange={(e) => onUpdateTrack(track.id, { pan: Number(e.target.value) })}
                      className="studio-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>리버브 (Reverb)</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {Math.round(track.reverbSend * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={track.reverbSend}
                      onChange={(e) =>
                        onUpdateTrack(track.id, { reverbSend: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>볼륨 (Gain)</span>
                      <span className="font-mono tabular-nums text-amber-300">
                        {Math.round(track.volume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={track.volume}
                      onChange={(e) => onUpdateTrack(track.id, { volume: Number(e.target.value) })}
                      className="studio-slider w-full"
                    />
                  </div>
                </div>

                {/* Mute / Solo */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateTrack(track.id, { muted: !track.muted })}
                    className={`py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                      track.muted
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    Mute
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateTrack(track.id, { soloed: !track.soloed })}
                    className={`py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                      track.soloed
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    Solo
                  </button>
                </div>
              </div>
            );
          })}

          {/* Master Channel */}
          <div className="w-48 shrink-0 bg-[#161f33] border border-amber-500/30 rounded-lg p-3 flex flex-col justify-between">
            <div>
              <span className="text-xs font-bold text-amber-400">MASTER BUS</span>
              <p className="text-[11px] text-slate-400 mt-1">
                다이나믹 컴프레서 + 스테레오 리버브 리턴
              </p>
            </div>

            <div className="my-4">
              <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                <span>마스터 출력</span>
                <span className="font-mono tabular-nums text-amber-300">
                  {Math.round(masterVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.1}
                step={0.01}
                value={masterVolume}
                onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </div>

            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
              44.1kHz Stereo WAV Ready
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
