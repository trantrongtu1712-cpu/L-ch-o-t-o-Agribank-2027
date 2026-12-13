// ============================================================================
// AGRIBANK BRANDED TOP HEADER WITH ACTION CONTROLS
// ============================================================================

import { AgribankLogo, Icon } from './Icons.js';

const { useState, useRef, useEffect } = window.React;
const html = window.htm.bind(window.React.createElement);

export function Header({
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  modifiedCount,
  venueConflictCount,
  audienceConflictCount,
  lastSavedAt,
  isConflictPanelOpen,
  onToggleConflictPanel,
  onUndo,
  onRedo,
  onReset,
  onSaveDraft,
  onUploadExcel,
  onExportPlan,
  onExportMatrix,
  onPrint,
  onAddNewClass,
}) {
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const fileInputRef = useRef(null);
  const exportMenuRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      onUploadExcel(file);
      e.target.value = '';
    }
  };

  return html`
    <header className="no-print bg-gradient-to-r from-[#8E1432] via-[#AE1C3F] to-[#9E1B34] text-white shadow-md border-b-2 border-[#D4AF37]/80 shrink-0 z-40">
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <!-- Brand & Title -->
        <div className="flex items-center gap-4 min-w-0">
          <${AgribankLogo} />
          <div className="hidden lg:block h-8 w-px bg-white/20"></div>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-[15px] xl:text-[16.5px] tracking-tight text-white leading-tight truncate">
              HỆ THỐNG ĐIỀU PHỐI LỊCH TRIỂN KHAI KẾ HOẠCH ĐÀO TẠO NĂM 2027
            </h1>
            <div className="flex items-center gap-2 text-[11px] text-rose-100/90 mt-0.5">
              <span>Bảng lịch tương tác Gantt Matrix • Kéo-thả điều phối & Cảnh báo xung đột</span>
              ${lastSavedAt &&
                html`
                  <span className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#007A33]/70 text-emerald-100 text-[10px] font-semibold border border-emerald-400/30">
                    <${Icon.CheckCircle} className="w-3 h-3" />
                    Đã lưu nháp lúc ${lastSavedAt}
                  </span>
                `}
            </div>
          </div>
        </div>

        <!-- Action Controls -->
        <div className="flex items-center gap-1.5 flex-wrap">
          <!-- Undo / Redo / Reset -->
          <div className="flex items-center bg-black/20 rounded-lg p-0.5 border border-white/15">
            <button
              onClick=${onUndo}
              disabled=${!canUndo}
              title="Hoàn tác (Ctrl/Cmd + Z)"
              className="px-2 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <${Icon.Undo} className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Hoàn tác</span>
              ${undoCount > 0 && html`<span className="text-[10px] opacity-80 tabular-nums">(${undoCount})</span>`}
            </button>
            <button
              onClick=${onRedo}
              disabled=${!canRedo}
              title="Làm lại (Ctrl/Cmd + Shift + Z)"
              className="px-2 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <${Icon.Redo} className="w-3.5 h-3.5" />
              ${redoCount > 0 && html`<span className="text-[10px] opacity-80 tabular-nums">(${redoCount})</span>`}
            </button>
            <div className="w-px h-4 bg-white/15 mx-0.5"></div>
            <button
              onClick=${onReset}
              disabled=${modifiedCount === 0}
              title="Khôi phục toàn bộ lịch về bản gốc ban đầu"
              className="px-2 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <${Icon.RotateCcw} className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Bản gốc</span>
            </button>
          </div>

          <!-- Save Draft (LocalStorage) -->
          <button
            onClick=${onSaveDraft}
            title="Lưu nháp phương án sắp xếp vào trình duyệt (LocalStorage)"
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#007A33] hover:bg-[#006329] text-white border border-emerald-400/40 shadow-sm flex items-center gap-1.5 transition"
          >
            <${Icon.Save} className="w-3.5 h-3.5" />
            <span>Lưu nháp</span>
          </button>

          <!-- Add New Class -->
          <button
            onClick=${onAddNewClass}
            title="Thêm lớp đào tạo mới / phát sinh ngoài kế hoạch"
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center gap-1 transition"
          >
            <${Icon.Plus} className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Thêm lớp</span>
          </button>

          <!-- Upload New Excel -->
          <input
            ref=${fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange=${handleFileChange}
            className="hidden"
          />
          <button
            onClick=${() => fileInputRef.current && fileInputRef.current.click()}
            title="Tải lên file Excel kế hoạch mới (.xlsx, .xls)"
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center gap-1.5 transition"
          >
            <${Icon.Upload} className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tải lên Excel</span>
          </button>

          <!-- Export Excel Dropdown (2 Modes) -->
          <div ref=${exportMenuRef} className="relative">
            <button
              onClick=${() => setExportMenuOpen((v) => !v)}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-[#AE1C3F] hover:bg-rose-50 shadow-sm flex items-center gap-1.5 transition"
            >
              <${Icon.Download} className="w-3.5 h-3.5" />
              <span>Xuất Excel</span>
              <${Icon.ChevronDown} className="w-3.5 h-3.5" />
            </button>

            ${exportMenuOpen &&
              html`
                <div className="absolute right-0 mt-1.5 w-80 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Chọn chế độ xuất Excel (.xlsx)
                  </div>
                  <button
                    onClick=${() => {
                      setExportMenuOpen(false);
                      onExportPlan();
                    }}
                    className="w-full text-left px-3.5 py-3 hover:bg-rose-50/70 transition border-b border-slate-100"
                  >
                    <div className="font-bold text-xs text-[#AE1C3F] flex items-center justify-between">
                      <span>1. Dữ liệu Kế hoạch Cập nhật (.xlsx)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-[#AE1C3F]">Trình ký</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Đủ cột gốc + Ngày/Địa điểm mới + Sheet Nhật ký điều chỉnh & Cảnh báo trùng lịch.
                    </div>
                  </button>
                  <button
                    onClick=${() => {
                      setExportMenuOpen(false);
                      onExportMatrix();
                    }}
                    className="w-full text-left px-3.5 py-3 hover:bg-emerald-50/70 transition border-b border-slate-100"
                  >
                    <div className="font-bold text-xs text-[#007A33] flex items-center justify-between">
                      <span>2. Ma trận Lịch Tuần / Địa điểm (.xlsx)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-[#007A33]">Mẫu 2026</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Lưới 12 tháng × Tuần × 14 địa điểm kèm Lịch nghỉ lễ & Bảng chú giải Mã CTĐT.
                    </div>
                  </button>
                  <button
                    onClick=${() => {
                      setExportMenuOpen(false);
                      onPrint();
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition flex items-center gap-2 text-xs font-semibold text-slate-700"
                  >
                    <${Icon.Printer} className="w-4 h-4 text-slate-500" />
                    <span>In / Xuất PDF khổ ngang (A3/A4 Landscape)</span>
                  </button>
                </div>
              `}
          </div>

          <!-- Conflict Panel Toggle Button -->
          <button
            onClick=${onToggleConflictPanel}
            className=${`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition border shadow-sm ${
              venueConflictCount + audienceConflictCount > 0
                ? isConflictPanelOpen
                  ? 'bg-amber-300 text-red-950 border-amber-200'
                  : 'bg-red-600 hover:bg-red-500 text-white border-red-300/60'
                : 'bg-[#007A33]/90 text-white border-emerald-300/40'
            }`}
          >
            <${Icon.AlertTriangle} className="w-3.5 h-3.5" />
            <span className="tabular-nums">
              ${venueConflictCount + audienceConflictCount > 0
                ? `Xung đột (${venueConflictCount} điểm • ${audienceConflictCount} ĐT)`
                : 'Không xung đột'}
            </span>
          </button>
        </div>
      </div>
    </header>
  `;
}
