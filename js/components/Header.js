// ============================================================================
// AGRIBANK BRANDED TOP HEADER WITH ACTION CONTROLS
// ============================================================================

import { AgribankLogo, Icon } from './Icons.js';

const { useState, useRef, useEffect } = window.React;
const html = window.htm.bind(window.React.createElement);

export function Header({
  activeView = 'gantt',
  onChangeView,
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  modifiedCount,
  venueConflictCount,
  audienceConflictCount,
  activeUnitsCount = 207,
  orgLogCount = 0,
  lastSavedAt,
  cloudAuth,
  cloudStatus = 'connecting',
  cloudMeta = null,
  hasUnsavedChanges = false,
  remoteNewerMeta = null,
  isConflictPanelOpen,
  onToggleConflictPanel,
  onOpenOrgModal,
  onOpenCloudModal,
  onPullLatestFromCloud,
  onUndo,
  onRedo,
  onReset,
  onSaveDraft,
  onUploadExcel,
  onExportPlan,
  onExportPlanByProgram,
  onExportMatrix,
  onExportMasterAlloc,
  onExportClassRoster,
  onPrint,
  onAddNewClass,
}) {
  const [exportMenuPos, setExportMenuPos] = useState(null);
  const fileInputRef = useRef(null);
  const exportBtnRef = useRef(null);
  const exportMenuRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target) &&
        exportBtnRef.current &&
        !exportBtnRef.current.contains(e.target)
      ) {
        setExportMenuPos(null);
      }
    };
    const onResize = () => setExportMenuPos(null);
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const toggleExportMenu = () => {
    if (exportMenuPos) {
      setExportMenuPos(null);
      return;
    }
    if (exportBtnRef.current) {
      const rect = exportBtnRef.current.getBoundingClientRect();
      const menuW = Math.min(360, window.innerWidth - 20);
      const left = Math.max(10, Math.min(rect.right - menuW, window.innerWidth - menuW - 10));
      const top = rect.bottom + 8;
      setExportMenuPos({ left, top, width: menuW });
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      onUploadExcel(file);
      e.target.value = '';
    }
  };

  return html`
    <header className="no-print bg-gradient-to-r from-[#8E1432] via-[#AE1C3F] to-[#9E1B34] text-white shadow-md border-b-2 border-[#D4AF37]/80 shrink-0 z-40">
      <div className="px-3 sm:px-4 py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <!-- Brand & Title -->
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <${AgribankLogo} />
          <div className="hidden lg:block h-8 w-px bg-white/20"></div>
          <div className="min-w-0 hidden sm:block">
            <h1 className="font-display font-extrabold text-[13px] lg:text-[14px] xl:text-[15px] tracking-tight text-white leading-tight truncate">
              HỆ THỐNG ĐIỀU PHỐI LỊCH TRIỂN KHAI KẾ HOẠCH ĐÀO TẠO NĂM 2027
            </h1>
            <div className="flex items-center gap-2 text-[11px] text-rose-100/90 mt-0.5">
              <span className="truncate">Bảng lịch tương tác Gantt Matrix • Kéo-thả điều phối & Cảnh báo xung đột</span>
              ${lastSavedAt &&
                html`
                  <span className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#007A33]/70 text-emerald-100 text-[10px] font-semibold border border-emerald-400/30 shrink-0">
                    <${Icon.CheckCircle} className="w-3 h-3" />
                    Đã lưu nháp lúc ${lastSavedAt}
                  </span>
                `}
            </div>
          </div>
        </div>

        <!-- Mobile compact subtitle -->
        <div className="w-full sm:hidden text-[11.5px] font-bold text-rose-50 leading-snug -mt-1">
          ĐIỀU PHỐI LỊCH KẾ HOẠCH ĐÀO TẠO NĂM 2027
        </div>

        <!-- Action Controls (horizontally scrollable on narrow iPhones, visible overflow on desktop) -->
        <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto sm:overflow-visible no-scrollbar pb-0.5 sm:pb-0">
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
              <span className="hidden 2xl:inline">Bản gốc</span>
            </button>
          </div>

          <!-- Cloud Shared Save / Unlock Editor Mode -->
          <button
            onClick=${() => onOpenCloudModal && onOpenCloudModal('sync')}
            title=${cloudAuth?.unlocked
              ? `Đang điều phối (${cloudAuth.userName}) — Bấm để Lưu bản chung lên Cloud cho cả nhóm`
              : 'Đang ở Chế độ Xem — Bấm để nhập mật khẩu nhóm & Lưu bản chung'}
            className=${`relative shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-bold shadow-sm flex items-center gap-1.5 transition whitespace-nowrap border ${
              cloudAuth?.unlocked
                ? 'bg-[#007A33] hover:bg-[#006329] text-white border-emerald-300/60'
                : 'bg-sky-600 hover:bg-sky-500 text-white border-sky-300/50'
            }`}
          >
            <span>${cloudAuth?.unlocked ? '☁️' : '🔒'}</span>
            <span>${cloudAuth?.unlocked ? 'Lưu chung' : 'Mở khóa sửa'}</span>
            ${cloudAuth?.unlocked &&
              hasUnsavedChanges &&
              html`<span className="w-2 h-2 rounded-full bg-amber-300 ring-2 ring-emerald-900/40" title="Có thay đổi chưa lưu lên Cloud"></span>`}
          </button>

          <!-- Organizational Restructuring Button (Sáp nhập / Đổi tên / Giải thể) -->
          <button
            onClick=${onOpenOrgModal}
            title="Cập nhật biến động tổ chức: Sáp nhập, Đổi tên hoặc Giải thể Chi nhánh/Đơn vị"
            className="shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-400/20 hover:bg-amber-400/35 text-amber-100 border border-amber-300/45 flex items-center gap-1 transition whitespace-nowrap"
          >
            <span>🏢</span>
            <span className="hidden lg:inline">Biến động ĐV</span>
            ${orgLogCount > 0 &&
              html`<span className="px-1 rounded bg-amber-300 text-amber-950 text-[10px] font-extrabold tabular-nums">${orgLogCount}</span>`}
          </button>

          <!-- Add New Class -->
          <button
            onClick=${onAddNewClass}
            title="Thêm lớp đào tạo mới / phát sinh ngoài kế hoạch"
            className="shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center gap-1 transition whitespace-nowrap"
          >
            <${Icon.Plus} className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Thêm lớp</span>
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
            className="shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <${Icon.Upload} className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">Tải lên Excel</span>
            <span className="hidden sm:inline 2xl:hidden">Nạp Excel</span>
          </button>

          <!-- Export Excel Dropdown (2 Modes — fixed portal positioning so NEVER clipped!) -->
          <div className="relative shrink-0">
            <button
              ref=${exportBtnRef}
              onClick=${toggleExportMenu}
              className="px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-[#AE1C3F] hover:bg-rose-50 shadow-sm flex items-center gap-1 transition whitespace-nowrap"
            >
              <${Icon.Download} className="w-3.5 h-3.5" />
              <span>Xuất</span>
              <span className="hidden sm:inline">Excel</span>
              <${Icon.ChevronDown} className="w-3.5 h-3.5" />
            </button>

            ${exportMenuPos &&
              html`
                <div
                  ref=${exportMenuRef}
                  style=${{
                    left: `${exportMenuPos.left}px`,
                    top: `${exportMenuPos.top}px`,
                    width: `${exportMenuPos.width}px`,
                  }}
                  className="fixed bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-[220]"
                >
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Chọn chế độ xuất Excel (.xlsx)
                  </div>
                  <button
                    onClick=${() => {
                      setExportMenuPos(null);
                      onExportPlan();
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-rose-50/70 transition border-b border-slate-100"
                  >
                    <div className="font-bold text-xs text-[#AE1C3F] flex items-center justify-between gap-1">
                      <span>1a. Kế hoạch Cập nhật — Theo Thời gian (.xlsx)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-[#AE1C3F] shrink-0">Trình tự ngày</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Danh sách phẳng theo ngày khai giảng + Tổ phụ trách + Nhật ký điều chỉnh & Cảnh báo.
                    </div>
                  </button>
                  <button
                    onClick=${() => {
                      setExportMenuPos(null);
                      onExportPlanByProgram && onExportPlanByProgram();
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-amber-50/70 transition border-b border-slate-100"
                  >
                    <div className="font-bold text-xs text-[#8E1432] flex items-center justify-between gap-1">
                      <span>1b. Kế hoạch Cập nhật — Theo Chương trình (.xlsx)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">Phụ lục I</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Thứ tự 30.11 Phụ lục I (chốt), gộp ô Tên CT & Tổ phụ trách, tách từng lớp thành dòng riêng.
                    </div>
                  </button>
                  <button
                    onClick=${() => {
                      setExportMenuPos(null);
                      onExportMatrix();
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/70 transition border-b border-slate-100"
                  >
                    <div className="font-bold text-xs text-[#007A33] flex items-center justify-between">
                      <span>2. Ma trận Lịch Tuần / Địa điểm (.xlsx)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-[#007A33]">Mẫu 2026</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Lưới 12 tháng × Tuần × 16 địa điểm kèm Lịch nghỉ lễ & Bảng chú giải Mã CTĐT.
                    </div>
                  </button>
                  <button
                    onClick=${() => {
                      setExportMenuPos(null);
                      onExportMasterAlloc && onExportMasterAlloc();
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-sky-50/70 transition border-b border-slate-100"
                  >
                    <div className="font-bold text-xs text-sky-800 flex items-center justify-between">
                      <span>3. Phân bổ 2027 chung (.xlsx)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">${activeUnitsCount} ĐV</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Bảng tổng hợp Nhu cầu | Các lớp | Tổng đã PB | Còn lại & Nhật ký biến động ĐV.
                    </div>
                  </button>
                  <button
                    onClick=${() => {
                      setExportMenuPos(null);
                      onExportClassRoster && onExportClassRoster();
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-indigo-50/70 transition border-b border-slate-100"
                  >
                    <div className="font-bold text-xs text-indigo-800 flex items-center justify-between">
                      <span>4. Phiếu phân bổ theo từng Lớp (.xlsx)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">Triệu tập</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Danh sách chi tiết từng đơn vị được phân bổ theo từng lớp Trực tiếp & Kết hợp.
                    </div>
                  </button>
                  <button
                    onClick=${() => {
                      setExportMenuPos(null);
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

          <!-- Conflict Panel Toggle Button (only relevant in Gantt view) -->
          ${activeView === 'gantt' &&
            html`
              <button
                onClick=${onToggleConflictPanel}
                className=${`shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition border shadow-sm whitespace-nowrap ${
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
                    ? `${venueConflictCount} điểm • ${audienceConflictCount} ĐT`
                    : 'Hợp lệ'}
                </span>
              </button>
            `}
        </div>
      </div>

      <!-- 3-View Primary Navigation Sub-bar -->
      <div className="px-3 sm:px-4 bg-[#6E0E26]/90 border-t border-white/10 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 py-1">
          <button
            onClick=${() => onChangeView && onChangeView('gantt')}
            className=${`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
              activeView === 'gantt'
                ? 'bg-white text-[#AE1C3F] shadow-sm'
                : 'text-rose-100 hover:bg-white/10'
            }`}
          >
            <span>📅</span>
            <span>Lịch triển khai (Gantt)</span>
          </button>
          <button
            onClick=${() => onChangeView && onChangeView('allocation')}
            className=${`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
              activeView === 'allocation'
                ? 'bg-white text-[#007A33] shadow-sm'
                : 'text-rose-100 hover:bg-white/10'
            }`}
          >
            <span>👥</span>
            <span>Phân bổ Tổng thể (${activeUnitsCount} ĐV)</span>
          </button>
          <button
            onClick=${() => onChangeView && onChangeView('unitload')}
            className=${`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
              activeView === 'unitload'
                ? 'bg-white text-indigo-800 shadow-sm'
                : 'text-rose-100 hover:bg-white/10'
            }`}
          >
            <span>📊</span>
            <span>Tải Đơn vị theo Tuần</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 py-1 shrink-0">
          ${remoteNewerMeta &&
            html`
              <button
                onClick=${onPullLatestFromCloud}
                className="px-2.5 py-1 rounded-lg bg-amber-300 hover:bg-amber-200 text-amber-950 text-[11px] font-extrabold shadow-xs transition whitespace-nowrap animate-pulse"
              >
                🔔 ${remoteNewerMeta.savedBy} vừa lưu bản mới — Bấm tải ngay
              </button>
            `}

          <!-- Live Cloud Status & Author Indicator -->
          <button
            onClick=${() => onOpenCloudModal && onOpenCloudModal('sync')}
            title="Xem trạng thái đồng bộ Cloud & đổi người thao tác"
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-rose-50 text-[11px] font-semibold transition whitespace-nowrap"
          >
            <span
              className=${`w-2 h-2 rounded-full ${
                cloudStatus === 'connected'
                  ? 'bg-emerald-400'
                  : cloudStatus === 'polling'
                  ? 'bg-amber-300'
                  : 'bg-slate-400'
              }`}
            ></span>
            <span>
              ${cloudMeta
                ? `Cloud: ${cloudMeta.savedBy} • ${cloudMeta.savedAt}`
                : 'Cloud sẵn sàng (chưa lưu bản chung)'}
            </span>
          </button>

          <!-- 15-Version History & JSON Backup Shortcut -->
          <button
            onClick=${() => onOpenCloudModal && onOpenCloudModal('history')}
            title="Xem & khôi phục 15 phiên bản gần nhất hoặc sao lưu file .json"
            className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/20 text-[11px] font-bold flex items-center gap-1 transition whitespace-nowrap"
          >
            <span>🕒</span>
            <span>Lịch sử & Backup</span>
          </button>
        </div>
      </div>
    </header>
  `;
}
