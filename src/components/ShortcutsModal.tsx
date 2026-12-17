import { X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-6">
      <div className="w-full max-w-2xl bg-[#111827] border border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 bg-[#161f33] border-b border-slate-800 flex items-center justify-between">
          <h3
            className="text-base font-semibold text-slate-100"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            StudioNote DAW 사용 안내 & 단축키
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs text-slate-300 leading-relaxed">
          <div className="space-y-1.5">
            <h4 className="text-sm font-semibold text-amber-300">
              1. 실제 악기 소리로 트랙 악기 변경하기
            </h4>
            <p className="text-slate-400">
              StudioNote는 합성음(오실레이터)이 아닌 실제 녹음된 악기 멀티샘플(Steinway Grand Piano, MusyngKite Soundfont, Roland TR-808/LinnDrum 등)만 사용합니다. 타임라인 왼쪽 트랙 헤더 또는 하단 피아노 롤의{' '}
              <strong className="text-slate-200">트랙 악기 변경</strong> 드롭다운에서 그랜드 피아노를{' '}
              <strong className="text-slate-200">칼림바, 어쿠스틱 기타, 일렉 기타, 일렉 베이스, 마림바, 스트링</strong> 등으로 즉시 바꿀 수 있습니다.
            </p>
          </div>

          <div className="space-y-1.5">
            <h4 className="text-sm font-semibold text-amber-300">
              2. 노트 찍듯 녹음하기 (스텝 녹음 & 실시간 녹음)
            </h4>
            <p className="text-slate-400">
              상단 <strong className="text-slate-200">REC</strong> 버튼을 켠 상태에서 하단 가상 건반이나 PC 키보드, 또는 화음 팔레트 버튼을 누르면 노트가 찍힙니다.
            </p>
            <ul className="list-disc pl-5 text-slate-400 space-y-1">
              <li>
                <strong className="text-slate-200">정지 상태 + REC</strong>: 건반을 누를 때마다 현재 위치에 노트가 찍히고 자동으로 다음 스냅 간격만큼 커서가 이동합니다.
              </li>
              <li>
                <strong className="text-slate-200">재생 중 + REC</strong>: 음악에 맞춰 건반/드럼 패드를 누르면 재생 헤드 위치에 스냅되어 실시간 녹음됩니다.
              </li>
            </ul>
          </div>

          <div className="space-y-1.5">
            <h4 className="text-sm font-semibold text-amber-300">
              3. 원클릭 피아노 화음 & 드럼 머신
            </h4>
            <p className="text-slate-400">
              피아노 롤 상단의 <strong className="text-slate-200">화음(Chord) 찍기</strong>를 켜면 그리드 한 번 클릭으로 코드가 입력되며, <strong className="text-slate-200">화음 진행 채우기</strong>로 팝/로파이/재즈 코드 진행을 한 번에 배치할 수 있습니다. 드럼 트랙을 선택하면 16스텝 드럼 머신으로 전환됩니다.
            </p>
          </div>

          <div className="pt-2 border-t border-slate-800">
            <h4 className="text-sm font-semibold text-slate-100 mb-2">키보드 단축키</h4>
            <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
              <div className="bg-[#0b1120] border border-slate-800 rounded px-3 py-2 flex justify-between">
                <span className="text-slate-400">되돌리기 (Undo)</span>
                <span className="text-amber-300">Ctrl + Z</span>
              </div>
              <div className="bg-[#0b1120] border border-slate-800 rounded px-3 py-2 flex justify-between">
                <span className="text-slate-400">다시 실행 (Redo)</span>
                <span className="text-amber-300">Ctrl + X</span>
              </div>
              <div className="bg-[#0b1120] border border-slate-800 rounded px-3 py-2 flex justify-between">
                <span className="text-slate-400">재생 / 일시정지</span>
                <span className="text-amber-300">Space</span>
              </div>
              <div className="bg-[#0b1120] border border-slate-800 rounded px-3 py-2 flex justify-between">
                <span className="text-slate-400">녹음(REC) 토글</span>
                <span className="text-amber-300">R</span>
              </div>
              <div className="bg-[#0b1120] border border-slate-800 rounded px-3 py-2 flex justify-between">
                <span className="text-slate-400">건반 연주 (흰건반)</span>
                <span className="text-amber-300">A S D F G H J K L</span>
              </div>
              <div className="bg-[#0b1120] border border-slate-800 rounded px-3 py-2 flex justify-between">
                <span className="text-slate-400">건반 연주 (검은건반)</span>
                <span className="text-amber-300">W E / T Y U</span>
              </div>
              <div className="bg-[#0b1120] border border-slate-800 rounded px-3 py-2 flex justify-between">
                <span className="text-slate-400">옥타브 내리기 / 올리기</span>
                <span className="text-amber-300">Z / X</span>
              </div>
              <div className="bg-[#0b1120] border border-slate-800 rounded px-3 py-2 flex justify-between">
                <span className="text-slate-400">드럼 패드 타격</span>
                <span className="text-amber-300">1 ~ 8</span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 bg-[#161f33] border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
          >
            작업으로 돌아가기
          </button>
        </div>
      </div>
    </div>
  );
}
