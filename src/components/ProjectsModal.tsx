import { Download, FolderOpen, Trash2, Upload, X } from 'lucide-react';
import { useRef } from 'react';
import type { DawProject } from '../types/daw';

interface ProjectsModalProps {
  projects: DawProject[];
  activeProjectId: string;
  onSelectProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onExportJson: (project: DawProject) => void;
  onImportJson: (project: DawProject) => void;
  onClose: () => void;
}

export function ProjectsModal({
  projects,
  activeProjectId,
  onSelectProject,
  onDeleteProject,
  onExportJson,
  onImportJson,
  onClose,
}: ProjectsModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as DawProject;
      if (parsed && Array.isArray(parsed.tracks) && typeof parsed.bpm === 'number') {
        onImportJson({
          ...parsed,
          id: `imp_${Date.now().toString(36)}`,
          updatedAt: Date.now(),
        });
        onClose();
      }
    } catch {
      // ignore invalid JSON
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-6">
      <div className="w-full max-w-2xl bg-[#111827] border border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-5 py-3.5 bg-[#161f33] border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3
              className="text-base font-semibold text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              저장된 프로젝트
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              작업 내용은 브라우저에 자동 저장되며 JSON 파일로 백업하거나 불러올 수 있습니다.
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

        <div className="p-5 overflow-y-auto flex flex-col gap-2.5">
          {projects.map((proj) => {
            const isCurrent = proj.id === activeProjectId;
            return (
              <div
                key={proj.id}
                className={`p-3.5 rounded-lg border flex items-center justify-between gap-4 ${
                  isCurrent
                    ? 'bg-[#1a243b] border-amber-500/50'
                    : 'bg-[#0b1120] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-100 truncate">
                      {proj.name}
                    </span>
                    {isCurrent && (
                      <span className="text-[11px] font-medium text-amber-400">· 현재 열림</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                    {proj.bpm} BPM · {proj.tracks.length} 트랙 · {proj.totalBars} 마디
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(proj.id);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>열기</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onExportJson(proj)}
                    title="JSON 프로젝트 백업"
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  {projects.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProject(proj.id)}
                      title="프로젝트 삭제"
                      className="p-1.5 rounded bg-slate-800 hover:bg-red-950/70 text-slate-400 hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 bg-[#161f33] border-t border-slate-800 flex items-center justify-between">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>JSON 프로젝트 불러오기</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
