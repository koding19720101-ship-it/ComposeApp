import { Download, FileText, FolderOpen, HelpCircle, Loader2, Plus, Redo2, Sliders, Undo2 } from 'lucide-react';

interface TopBarProps {
  projectName: string;
  showMixer: boolean;
  isExporting: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onNewProject: () => void;
  onLoadDemo: () => void;
  onOpenProjectsModal: () => void;
  onToggleMixer: () => void;
  onOpenShortcuts: () => void;
  onExportWav: () => void;
  onExportPdf: () => void;
}

export function TopBar({
  showMixer,
  isExporting,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onNewProject,
  onLoadDemo,
  onOpenProjectsModal,
  onToggleMixer,
  onOpenShortcuts,
  onExportWav,
  onExportPdf,
}: TopBarProps) {
  return (
    <header className="min-h-12 lg:h-12 px-3 sm:px-4 py-1.5 lg:py-0 bg-[#0f172a] border-b border-slate-800/90 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5 lg:gap-8 shrink-0">
      {/* Zone 1: Single text element wordmark */}
      <span
        className="order-1 text-base sm:text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        StudioNote
      </span>

      {/* Zone 2: Clean navigation & workspace actions (wraps onto row 2 on mobile so nothing is hidden) */}
      <nav className="order-3 lg:order-2 w-full lg:w-auto min-w-0 flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5 sm:gap-4 lg:gap-5 pt-1.5 lg:pt-0 border-t border-slate-800/70 lg:border-t-0 text-xs sm:text-sm font-medium text-slate-400 lg:overflow-x-auto">
        <div className="flex items-center gap-1 pr-2.5 sm:pr-3 border-r border-slate-800 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="되돌리기 (Ctrl+Z)"
            aria-label="되돌리기"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors whitespace-nowrap shrink-0 enabled:hover:text-slate-100 enabled:hover:bg-slate-800 enabled:cursor-pointer disabled:text-slate-600 disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">되돌리기</span>
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="다시 실행 (Ctrl+X)"
            aria-label="다시 실행"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors whitespace-nowrap shrink-0 enabled:hover:text-slate-100 enabled:hover:bg-slate-800 enabled:cursor-pointer disabled:text-slate-600 disabled:cursor-not-allowed"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">다시 실행</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onNewProject}
          className="inline-flex items-center gap-1.5 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>새 프로젝트</span>
        </button>
        <button
          type="button"
          onClick={onLoadDemo}
          className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          데모 곡
        </button>
        <button
          type="button"
          onClick={onOpenProjectsModal}
          className="inline-flex items-center gap-1.5 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span>프로젝트</span>
        </button>
        <button
          type="button"
          onClick={onToggleMixer}
          className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showMixer ? 'text-amber-400' : 'hover:text-slate-100'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>믹서</span>
        </button>
        <button
          type="button"
          onClick={onOpenShortcuts}
          className="inline-flex items-center gap-1.5 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>사용법</span>
        </button>
      </nav>

      {/* Zone 3: Primary CTAs (PDF Score & WAV Export) */}
      <div className="order-2 lg:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onExportPdf}
          title="현재 프로젝트 악보를 PDF 파일로 다운로드"
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5 text-amber-400" />
          <span>악보 PDF</span>
        </button>
        <button
          type="button"
          disabled={isExporting}
          onClick={onExportWav}
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>렌더링 중...</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>WAV 내보내기</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
