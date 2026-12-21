// ============================================================================
// TAB 2: MASTER ALLOCATION MATRIX (PHÂN BỔ 2027 CHUNG — 172 ĐƠN VỊ × CHƯƠNG TRÌNH)
// Replaces "Phân bổ 2026 chung.xlsx" with inline per-class expansion & auto-totals
// ============================================================================

import { Icon } from './Icons.js';
import { formatShortRange, getMonthFromISO, getQuarterFromMonth } from '../utils/dateUtils.js';
import { AUDIENCE_SECTION_LIST, getAudienceStyle, isHybridClass } from '../utils/scheduler.js';
import {
  AREA_LIST,
  classIncludesSaturday,
  EXTERNAL_AREA,
  getClassAllocatedTotal,
  getClassDirectCapacity,
  getClassVenueInfo,
  getISOWeekKey,
  isClassAllocatable,
  isHeadOnlyProgram,
  isUnitAllowedAtLocation,
  STRICT_LOC_AREAS,
} from '../utils/allocationUtils.js';

const { useState, useMemo } = window.React;
const html = window.htm.bind(window.React.createElement);

export function AllocationMatrixView({
  units,
  classes,
  locations,
  programDemands,
  allocations,
  onlineAllocations = {},
  orgLog,
  onUpdateCell,
  onUpdateOnlineCell,
  onOpenClassAllocation,
  onOpenOrgModal,
  onAutoAllocateAll,
  onExportMasterAlloc,
  onExportClassRoster,
  onExportSingleClass,
  onExportSingleProgram,
}) {
  const [viewMode, setViewMode] = useState('program'); // 'program' | 'chronological'
  const [unitSearch, setUnitSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL'); // 'ALL' | 'direct' | 'hybrid'
  const [progSearch, setProgSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState('ALL'); // 'ALL' | 'M2'..'M11' | 'Q1'..'Q4'
  const [onlyMau04, setOnlyMau04] = useState(false);
  const [expandedProgs, setExpandedProgs] = useState(() => new Set());
  const [page, setPage] = useState(0);
  const [chronoPage, setChronoPage] = useState(0);
  const [trimPct, setTrimPct] = useState(100);
  const [progTooltip, setProgTooltip] = useState(null); // { prog, cls?, x, y }
  const PROGS_PER_PAGE = 8;
  const CLASSES_PER_PAGE = 16;

  const onlineSet = useMemo(
    () => new Set(locations.filter((l) => l.isOnline).map((l) => l.id)),
    [locations]
  );

  // Build allocatable physical program list (automatically excludes Online & LĐ-AI11)
  const allPrograms = useMemo(() => {
    const byProg = new Map();
    for (const c of classes) {
      if (!isClassAllocatable(c, onlineSet)) continue;
      if (!byProg.has(c.programCode)) byProg.set(c.programCode, []);
      byProg.get(c.programCode).push(c);
    }
    return Array.from(byProg.entries())
      .map(([pc, clsList]) => {
        const sortedCls = [...clsList].sort((a, b) => a.startDate.localeCompare(b.startDate));
        const pm = programDemands[pc] || {
          programCode: pc,
          programName: sortedCls[0].programName,
          section: sortedCls[0].section,
          targetTotal: sortedCls.reduce((s, c) => s + (c.learners || 60), 0),
          hasMau04: false,
          rawTotal: 0,
          demands: {},
        };
        const totalDirect = sortedCls.reduce((s, c) => s + getClassAllocatedTotal(allocations, c.id), 0);
        const totalOnline = sortedCls.reduce(
          (s, c) => s + (isHybridClass(c) ? getClassAllocatedTotal(onlineAllocations, c.id) : 0),
          0
        );
        const totalAllocated = totalDirect + totalOnline;
        const liveName = sortedCls[0].programName || pm.programName || pc;
        const liveSection = sortedCls[0].section || pm.section;
        const liveTeam = sortedCls[0].assignedTeam || pm.assignedTeam || '100% Giảng viên Agribank';
        const audienceDetail = sortedCls[0].audience || pm.audience || '';
        const hasHybrid = sortedCls.some((c) => isHybridClass(c));
        const hasDirect = sortedCls.some((c) => !isHybridClass(c));
        const liveMode =
          hasHybrid && hasDirect
            ? 'Kết hợp & Trực tiếp'
            : hasHybrid
            ? 'Kết hợp'
            : 'Trực tiếp';
        const locationsList = Array.from(new Set(sortedCls.map((c) => c.location)));
        return {
          ...pm,
          programName: liveName,
          section: liveSection,
          audience: audienceDetail,
          mode: liveMode,
          assignedTeam: liveTeam,
          durationLabel: sortedCls[0].durationLabel || pm.durationLabel || '',
          locationsList,
          hasHN: locationsList.includes('Hà Nội'),
          hasHCM: locationsList.includes('HCM'),
          classes: sortedCls,
          totalDirect,
          totalOnline,
          totalAllocated,
          hasHybrid,
          hasDirect,
          isHybrid: hasHybrid,
          isMixedMode: hasHybrid && hasDirect,
          maxPerUnit: pm.maxPerUnit || (isHeadOnlyProgram({ ...pm, audience: audienceDetail }, sortedCls[0]) ? 1 : null),
        };
      })
      .sort((a, b) => (a.section !== b.section ? a.section.localeCompare(b.section) : a.programCode.localeCompare(b.programCode)));
  }, [classes, onlineSet, programDemands, allocations, onlineAllocations]);

  const modeCounts = useMemo(() => {
    let directProgs = 0;
    let hybridProgs = 0;
    let directClasses = 0;
    let hybridClasses = 0;
    for (const p of allPrograms) {
      if (p.hasHybrid) hybridProgs++;
      if (p.hasDirect) directProgs++;
      for (const c of p.classes) {
        if (isHybridClass(c)) hybridClasses++;
        else directClasses++;
      }
    }
    return { directProgs, hybridProgs, directClasses, hybridClasses };
  }, [allPrograms]);

  // Filter programs
  const filteredPrograms = useMemo(() => {
    const q = progSearch.trim().toLowerCase();
    return allPrograms.filter((p) => {
      if (sectionFilter !== 'ALL' && p.section !== sectionFilter) return false;
      if (modeFilter === 'hybrid' && !p.hasHybrid) return false;
      if (modeFilter === 'direct' && !p.hasDirect) return false;
      if (onlyMau04 && !p.hasMau04) return false;
      if (q && !`${p.programCode} ${p.programName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allPrograms, sectionFilter, modeFilter, onlyMau04, progSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredPrograms.length / PROGS_PER_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const pagePrograms = filteredPrograms.slice(safePage * PROGS_PER_PAGE, (safePage + 1) * PROGS_PER_PAGE);

  const progByCodeMap = useMemo(() => {
    const m = new Map();
    for (const p of allPrograms) m.set(p.programCode, p);
    return m;
  }, [allPrograms]);

  // Chronological flat class list (all allocatable classes across programs sorted strictly by startDate)
  const filteredChronoClasses = useMemo(() => {
    const q = progSearch.trim().toLowerCase();
    return classes
      .filter((c) => {
        if (!isClassAllocatable(c, onlineSet)) return false;
        if (sectionFilter !== 'ALL' && c.section !== sectionFilter) return false;
        if (modeFilter === 'hybrid' && !isHybridClass(c)) return false;
        if (modeFilter === 'direct' && isHybridClass(c)) return false;
        const pm = progByCodeMap.get(c.programCode);
        if (onlyMau04 && !(pm && pm.hasMau04)) return false;
        if (periodFilter !== 'ALL') {
          const m = getMonthFromISO(c.startDate);
          if (periodFilter.startsWith('M') && m !== Number(periodFilter.slice(1))) return false;
          if (periodFilter.startsWith('Q') && getQuarterFromMonth(m) !== Number(periodFilter.slice(1))) return false;
        }
        if (q && !`${c.code} ${c.programCode} ${c.programName} ${c.location}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          a.startDate.localeCompare(b.startDate) ||
          a.endDate.localeCompare(b.endDate) ||
          a.code.localeCompare(b.code)
      );
  }, [classes, onlineSet, sectionFilter, modeFilter, onlyMau04, periodFilter, progSearch, progByCodeMap]);

  const totalChronoPages = Math.max(1, Math.ceil(filteredChronoClasses.length / CLASSES_PER_PAGE));
  const safeChronoPage = Math.min(chronoPage, totalChronoPages - 1);
  const pageChronoClasses = filteredChronoClasses.slice(
    safeChronoPage * CLASSES_PER_PAGE,
    (safeChronoPage + 1) * CLASSES_PER_PAGE
  );

  // Group pageChronoClasses into contiguous Month spans for Tier-1 Header (accounting for 2 cols per Hybrid class)
  const chronoMonthGroups = useMemo(() => {
    const groups = [];
    for (const cls of pageChronoClasses) {
      const m = getMonthFromISO(cls.startDate);
      const colW = isHybridClass(cls) ? 2 : 1;
      if (groups.length === 0 || groups[groups.length - 1].month !== m) {
        groups.push({ month: m, label: `Tháng ${String(m).padStart(2, '0')}/2027`, count: 1, colSpan: colW });
      } else {
        groups[groups.length - 1].count++;
        groups[groups.length - 1].colSpan += colW;
      }
    }
    return groups;
  }, [pageChronoClasses]);

  const anyChronoHybrid = useMemo(
    () => pageChronoClasses.some((c) => isHybridClass(c)),
    [pageChronoClasses]
  );

  const anyExpandedHybrid = useMemo(
    () => pagePrograms.some((p) => expandedProgs.has(p.programCode) && p.isHybrid),
    [pagePrograms, expandedProgs]
  );

  const chronoTotalCols = useMemo(
    () => pageChronoClasses.reduce((s, c) => s + (isHybridClass(c) ? 2 : 1), 0),
    [pageChronoClasses]
  );

  // Filter active units
  const activeUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return units.filter((u) => {
      if (u.status !== 'active') return false;
      if (areaFilter !== 'ALL' && u.area !== areaFilter) return false;
      if (q && !`${u.name} ${u.code} ${u.area}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [units, areaFilter, unitSearch]);

  // Global summary KPIs
  const summary = useMemo(() => {
    const activeCount = units.filter((u) => u.status === 'active').length;
    const totalRaw = allPrograms.reduce((s, p) => s + (p.rawTotal || 0), 0);
    const totalTarget = allPrograms.reduce((s, p) => s + (p.targetTotal || 0), 0);
    const totalDirect = allPrograms.reduce((s, p) => s + (p.totalDirect || 0), 0);
    const totalOnline = allPrograms.reduce((s, p) => s + (p.totalOnline || 0), 0);
    const totalAlloc = totalDirect + totalOnline;
    return { activeCount, totalRaw, totalTarget, totalDirect, totalOnline, totalAlloc };
  }, [units, allPrograms]);

  const toggleExpand = (pc) => {
    setExpandedProgs((prev) => {
      const next = new Set(prev);
      if (next.has(pc)) next.delete(pc);
      else next.add(pc);
      return next;
    });
  };

  return html`
    <div className="flex-1 min-h-0 flex flex-col px-3 sm:px-4 pt-2 pb-3 gap-2 overflow-hidden">
      <!-- Top Summary & Actions Strip -->
      <div className="bg-white rounded-xl border border-slate-200/90 px-3 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div>
            <span className="text-slate-500 font-medium">Đơn vị hiện hành:</span>
            <strong className="ml-1 text-slate-900 tabular-nums">${summary.activeCount}</strong>
            ${orgLog.length > 0 &&
              html`<span className="ml-1 text-[10.5px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 font-bold">${orgLog.length} biến động</span>`}
          </div>
          <div className="h-4 w-px bg-slate-200 hidden sm:block"></div>
          <div>
            <span className="text-slate-500 font-medium">Nhu cầu Mẫu 04:</span>
            <strong className="ml-1 text-slate-900 tabular-nums">${summary.totalRaw.toLocaleString('vi-VN')}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Chỉ tiêu PL I:</span>
            <strong className="ml-1 text-[#AE1C3F] tabular-nums">${summary.totalTarget.toLocaleString('vi-VN')}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Đã phân bổ:</span>
            <strong className="ml-1 text-[#007A33] tabular-nums">
              ${summary.totalAlloc.toLocaleString('vi-VN')} (${Math.round((100 * summary.totalAlloc) / Math.max(1, summary.totalTarget))}%)
            </strong>
            <span className="ml-1.5 text-[10.5px] text-slate-500 tabular-nums hidden xl:inline">
              (TT: ${summary.totalDirect.toLocaleString('vi-VN')} • Trực tuyến: <strong className="text-cyan-800">${summary.totalOnline.toLocaleString('vi-VN')}</strong>)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <!-- Org Restructuring Button -->
          <button
            onClick=${onOpenOrgModal}
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1.5 transition"
          >
            <span>🏢</span>
            <span>Sáp nhập / Đổi tên / Giải thể</span>
          </button>

          <!-- Re-run Smart Auto-Allocation with Trim % -->
          <div className="flex items-center bg-slate-50 border border-slate-200 rounded-lg p-0.5">
            <select
              value=${trimPct}
              onChange=${(e) => setTrimPct(Number(e.target.value))}
              title="Tỷ lệ phân bổ so với chỉ tiêu Phụ lục I (tự cắt đơn vị đăng ký quá đông)"
              className="text-xs font-bold text-slate-700 bg-transparent px-1.5 py-1 focus:outline-none"
            >
              <option value=${100}>100% PL I</option>
              <option value=${80}>80% (Cắt giảm)</option>
              <option value=${70}>70% (Cắt giảm)</option>
            </select>
            <button
              onClick=${() => onAutoAllocateAll(trimPct)}
              className="px-2.5 py-1 rounded-md text-xs font-bold bg-[#AE1C3F] hover:bg-[#8E1432] text-white flex items-center gap-1 transition"
            >
              <${Icon.Sparkles} className="w-3.5 h-3.5" />
              <span>Tự động PB</span>
            </button>
          </div>

          <!-- Export Allocation Excels -->
          <button
            onClick=${onExportMasterAlloc}
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#007A33] hover:bg-[#006329] text-white flex items-center gap-1 transition"
          >
            <${Icon.Download} className="w-3.5 h-3.5" />
            <span>Xuất Phân bổ chung</span>
          </button>
          <button
            onClick=${onExportClassRoster}
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 flex items-center gap-1 transition"
          >
            <${Icon.Download} className="w-3.5 h-3.5" />
            <span>Xuất Phiếu từng lớp</span>
          </button>
        </div>
      </div>

      <!-- Filter, View-Mode Switcher & Pagination Bar -->
      <div className="bg-white rounded-xl border border-slate-200/90 px-3 py-1.5 shadow-2xs flex flex-wrap items-center gap-2 shrink-0">
        <!-- View Mode Toggle: Theo Chương trình vs Theo Thời gian -->
        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 shrink-0">
          <button
            onClick=${() => setViewMode('program')}
            className=${`px-2.5 py-1 rounded-md text-xs font-bold transition whitespace-nowrap ${
              viewMode === 'program'
                ? 'bg-white text-[#AE1C3F] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            📋 Theo Chương trình
          </button>
          <button
            onClick=${() => setViewMode('chronological')}
            className=${`px-2.5 py-1 rounded-md text-xs font-bold transition whitespace-nowrap ${
              viewMode === 'chronological'
                ? 'bg-white text-[#007A33] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ⏱️ Theo Thời gian (Trình tự lớp)
          </button>
        </div>

        <input
          type="text"
          value=${unitSearch}
          onInput=${(e) => setUnitSearch(e.target.value)}
          placeholder="Tìm tên / mã đơn vị..."
          className="w-40 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
        />
        <select
          value=${areaFilter}
          onChange=${(e) => setAreaFilter(e.target.value)}
          className="px-2 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg"
        >
          <option value="ALL">Tất cả 6 Khu vực/Nhóm (${units.filter((u) => u.status === 'active').length} ĐV)</option>
          ${AREA_LIST.map((a) => html`<option key=${a} value=${a}>${a}</option>`)}
        </select>

        <div className="h-4 w-px bg-slate-200 hidden sm:block"></div>

        ${viewMode === 'chronological' &&
          html`
            <select
              value=${periodFilter}
              onChange=${(e) => {
                setPeriodFilter(e.target.value);
                setChronoPage(0);
              }}
              className="px-2 py-1.5 text-xs font-bold bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg"
            >
              <option value="ALL">Cả năm 2027</option>
              <optgroup label="Theo Quý">
                <option value="Q1">Quý I/2027</option>
                <option value="Q2">Quý II/2027</option>
                <option value="Q3">Quý III/2027</option>
                <option value="Q4">Quý IV/2027</option>
              </optgroup>
              <optgroup label="Theo Tháng">
                ${[2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(
                  (m) => html`<option key=${m} value=${`M${m}`}>Tháng ${String(m).padStart(2, '0')}/2027</option>`
                )}
              </optgroup>
            </select>
          `}

        <input
          type="text"
          value=${progSearch}
          onInput=${(e) => {
            setProgSearch(e.target.value);
            setPage(0);
            setChronoPage(0);
          }}
          placeholder=${viewMode === 'chronological' ? 'Tìm mã lớp / CT / địa điểm...' : 'Tìm mã / tên chương trình...'}
          className="w-44 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
        />
        <select
          value=${sectionFilter}
          onChange=${(e) => {
            setSectionFilter(e.target.value);
            setPage(0);
            setChronoPage(0);
          }}
          className="px-2 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg max-w-[175px]"
        >
          <option value="ALL">Mọi đối tượng (${allPrograms.length} CT)</option>
          ${AUDIENCE_SECTION_LIST.filter((s) => !['XVI', 'XVII'].includes(s.key)).map(
            (s) => html`<option key=${s.key} value=${s.key}>${s.label}</option>`
          )}
        </select>
        <select
          value=${modeFilter}
          onChange=${(e) => {
            setModeFilter(e.target.value);
            setPage(0);
            setChronoPage(0);
          }}
          title="Lọc theo hình thức đào tạo (Trực tiếp hoặc Kết hợp)"
          className=${`px-2 py-1.5 text-xs font-semibold rounded-lg border transition ${
            modeFilter === 'hybrid'
              ? 'bg-cyan-50 border-cyan-400 text-cyan-950'
              : modeFilter === 'direct'
              ? 'bg-rose-50 border-rose-300 text-[#AE1C3F]'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <option value="ALL">Mọi hình thức</option>
          <option value="direct">
            🏫 Trực tiếp (${viewMode === 'chronological' ? `${modeCounts.directClasses} lớp` : `${modeCounts.directProgs} CT`})
          </option>
          <option value="hybrid">
            🌐 Kết hợp (${viewMode === 'chronological' ? `${modeCounts.hybridClasses} lớp` : `${modeCounts.hybridProgs} CT`})
          </option>
        </select>
        ${viewMode === 'program' &&
          html`
            <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked=${onlyMau04}
                onChange=${(e) => {
                  setOnlyMau04(e.target.checked);
                  setPage(0);
                }}
                className="accent-[#AE1C3F]"
              />
              <span>Chỉ CT có Mẫu 04</span>
            </label>
          `}

        <!-- Pagination (Program mode OR Chronological mode) -->
        ${viewMode === 'program'
          ? html`
              <div className="ml-auto flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 tabular-nums">
                  CT ${filteredPrograms.length === 0 ? 0 : safePage * PROGS_PER_PAGE + 1}–${Math.min(filteredPrograms.length, (safePage + 1) * PROGS_PER_PAGE)} / ${filteredPrograms.length}
                </span>
                <button
                  onClick=${() => setPage((p) => Math.max(0, p - 1))}
                  disabled=${safePage === 0}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-bold"
                >
                  ◀
                </button>
                <span className="font-bold text-[#AE1C3F] tabular-nums">${safePage + 1}/${totalPages}</span>
                <button
                  onClick=${() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled=${safePage >= totalPages - 1}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-bold"
                >
                  ▶
                </button>
              </div>
            `
          : html`
              <div className="ml-auto flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 tabular-nums">
                  Lớp ${filteredChronoClasses.length === 0 ? 0 : safeChronoPage * CLASSES_PER_PAGE + 1}–${Math.min(filteredChronoClasses.length, (safeChronoPage + 1) * CLASSES_PER_PAGE)} / ${filteredChronoClasses.length}
                </span>
                <button
                  onClick=${() => setChronoPage((p) => Math.max(0, p - 1))}
                  disabled=${safeChronoPage === 0}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-bold"
                >
                  ◀
                </button>
                <span className="font-bold text-[#007A33] tabular-nums">${safeChronoPage + 1}/${totalChronoPages}</span>
                <button
                  onClick=${() => setChronoPage((p) => Math.min(totalChronoPages - 1, p + 1))}
                  disabled=${safeChronoPage >= totalChronoPages - 1}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 font-bold"
                >
                  ▶
                </button>
              </div>
            `}
      </div>

      <!-- Master Matrix Table (Mode A: Theo Chương trình | Mode B: Theo Thời gian) -->
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col">
        <div className="timeline-scroll flex-1 overflow-auto">
          ${viewMode === 'chronological'
            ? html`
                <!-- ============================================================
                     MODE B: CHRONOLOGICAL TIMELINE ALLOCATION MATRIX (THEO THỜI GIAN)
                     ============================================================ -->
                <table className="border-collapse text-xs w-max min-w-full">
                  <thead className="sticky top-0 z-30 bg-white sticky-top-shadow">
                    <!-- Tier 1: Month Grouping Header -->
                    <tr className="border-b border-slate-300">
                      <th
                        rowSpan=${anyChronoHybrid ? 3 : 2}
                        style=${{ width: '230px', minWidth: '230px', maxWidth: '230px' }}
                        className="sticky left-0 z-40 bg-slate-50 border-r border-slate-300 px-3 py-2 text-left"
                      >
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#007A33]">
                          Đơn vị (${activeUnits.length})
                        </div>
                        <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                          Quét ngang theo ngày khai giảng • Lớp Kết hợp gồm 2 cột TT & Trực tuyến
                        </div>
                      </th>
                      <th
                        rowSpan=${anyChronoHybrid ? 3 : 2}
                        style=${{ left: '230px' }}
                        title="Tổng học viên (Trực tiếp + Trực tuyến) của đơn vị trên trang đang hiển thị"
                        className="sticky z-40 bg-emerald-50/95 border-r-2 border-slate-300 sticky-left-shadow px-2 py-2 text-center min-w-[64px]"
                      >
                        <div className="text-[10px] font-extrabold text-[#007A33] uppercase">Tổng</div>
                        <div className="text-[9px] font-medium text-slate-500">trang này</div>
                      </th>
                      ${chronoMonthGroups.map((mg, idx) => html`
                        <th
                          key=${`${mg.month}-${idx}`}
                          colSpan=${mg.colSpan}
                          className=${`border-r-2 border-slate-300 px-2.5 py-1.5 text-left font-extrabold text-[11px] ${
                            idx % 2 === 0 ? 'bg-slate-100/90 text-slate-800' : 'bg-emerald-50/70 text-[#007A33]'
                          }`}
                        >
                          <span>📅 ${mg.label}</span>
                          <span className="ml-1.5 text-[10px] font-semibold text-slate-500">(${mg.count} lớp)</span>
                        </th>
                      `)}
                    </tr>

                    <!-- Tier 2: Individual Classes in Strict Chronological Order -->
                    <tr className="border-b border-slate-300 bg-white text-[10.5px]">
                      ${pageChronoClasses.map((cls) => {
                        const audStyle = getAudienceStyle(cls.section);
                        const hyb = isHybridClass(cls);
                        const hasSat = classIncludesSaturday(cls);
                        const pm = progByCodeMap.get(cls.programCode);
                        return html`
                          <th
                            key=${cls.id}
                            colSpan=${hyb ? 2 : 1}
                            rowSpan=${!hyb && anyChronoHybrid ? 2 : 1}
                            onMouseEnter=${(e) =>
                              pm && setProgTooltip({ prog: pm, cls, x: e.clientX, y: e.clientY })}
                            onMouseMove=${(e) =>
                              setProgTooltip((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null))}
                            onMouseLeave=${() => setProgTooltip(null)}
                            className=${`border-r border-slate-300 px-1.5 py-1.5 text-center align-top ${
                              hyb ? 'min-w-[138px] bg-cyan-50/35' : 'min-w-[116px]'
                            } hover:bg-rose-50/50 transition`}
                          >
                            <div
                              onClick=${() => onOpenClassAllocation(cls)}
                              className="cursor-pointer space-y-0.5"
                            >
                              <div className="flex items-center justify-center gap-1">
                                <span
                                  style=${{ backgroundColor: audStyle.bg }}
                                  className="px-1.5 py-0.2 rounded text-[9.5px] font-bold text-white whitespace-nowrap"
                                >
                                  ${cls.code}
                                </span>
                                ${hyb &&
                                  html`<span className="px-1 rounded bg-cyan-200 text-cyan-950 text-[8.5px] font-extrabold shrink-0">KH</span>`}
                                ${pm?.maxPerUnit === 1 &&
                                  html`<span className="px-1 rounded bg-purple-100 text-purple-900 border border-purple-300 text-[8.5px] font-extrabold shrink-0" title="Chỉ gồm Trưởng đơn vị — tối đa 1 HV/đơn vị">≤1/ĐV</span>`}
                              </div>
                              <div className="text-[10px] font-bold text-slate-800 tabular-nums">
                                ${formatShortRange(cls.startDate, cls.endDate)}${hasSat ? ' ·T7' : ''}
                              </div>
                              <div className="text-[9.5px] font-medium text-slate-500 truncate" title=${cls.location}>
                                📍 ${cls.location}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick=${(e) => {
                                e.stopPropagation();
                                onExportSingleClass && onExportSingleClass(cls, pm || null);
                              }}
                              title=${`Xuất file Excel phiếu phân bổ riêng cho lớp ${cls.code}`}
                              className="mt-1 inline-flex items-center justify-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-[#007A33] text-[#007A33] hover:text-white border border-emerald-300 text-[9.5px] font-bold transition"
                            >
                              <${Icon.Download} className="w-2.5 h-2.5" />
                              <span>Excel</span>
                            </button>
                          </th>
                        `;
                      })}
                    </tr>

                    <!-- Tier 2b (only when Hybrid classes exist on page): TT | Tr.tuyến sub-headers -->
                    ${anyChronoHybrid &&
                      html`
                        <tr className="border-b border-slate-300 text-[9.5px] font-extrabold">
                          ${pageChronoClasses.map((cls) => {
                            if (!isHybridClass(cls)) return null;
                            return html`
                              <th
                                key=${`ch-d-${cls.id}`}
                                title="Trực tiếp tại hội trường (tối đa 5 HV/đơn vị địa bàn)"
                                className="border-r border-slate-200 px-1 py-1 text-center bg-rose-50/80 text-[#AE1C3F] min-w-[66px]"
                              >
                                TT ≤5
                              </th>
                              <th
                                key=${`ch-o-${cls.id}`}
                                title="Trực tuyến tại điểm cầu (tối đa 20 HV/đơn vị/lớp)"
                                className="border-r border-slate-300 px-1 py-1 text-center bg-cyan-100/75 text-cyan-900 min-w-[68px]"
                              >
                                Tr.tuyến
                              </th>
                            `;
                          })}
                        </tr>
                      `}

                    <!-- Tier 3: Sticky TỔNG CỘNG Row -->
                    <tr className="border-b-2 border-slate-300 bg-rose-50/90 font-extrabold text-[11px] tabular-nums">
                      <td className="sticky left-0 z-40 bg-rose-100/95 border-r border-slate-300 px-3 py-1.5 text-[#8E1432]">
                        TỔNG CỘNG (${activeUnits.length} đơn vị)
                      </td>
                      <td
                        style=${{ left: '230px' }}
                        className="sticky z-40 bg-emerald-100/95 border-r-2 border-slate-300 sticky-left-shadow px-2 py-1.5 text-center text-[#007A33]"
                      >
                        ${pageChronoClasses.reduce(
                          (s, cl) =>
                            s +
                            activeUnits.reduce(
                              (a, u) =>
                                a +
                                (allocations[cl.id]?.[u.id] || 0) +
                                (isHybridClass(cl) ? onlineAllocations[cl.id]?.[u.id] || 0 : 0),
                              0
                            ),
                          0
                        )}
                      </td>
                      ${pageChronoClasses.map((cls) => {
                        const hyb = isHybridClass(cls);
                        const dSum = activeUnits.reduce((a, u) => a + (allocations[cls.id]?.[u.id] || 0), 0);
                        const oSum = hyb
                          ? activeUnits.reduce((a, u) => a + (onlineAllocations[cls.id]?.[u.id] || 0), 0)
                          : 0;
                        const cSum = dSum + oSum;
                        const venueInfo = getClassVenueInfo(cls);
                        const overVenue = dSum > venueInfo.maxDirect;
                        const over = cSum > (cls.learners || 0) * 1.15;
                        if (hyb) {
                          return html`
                            <td
                              key=${`ctot-d-${cls.id}`}
                              title=${`Trực tiếp: ${dSum}/${venueInfo.maxDirect} (Sức chứa ${venueInfo.venue}: ${venueInfo.detail}) | Tổng lớp: ${cSum}/${cls.learners || 0} HV`}
                              className=${`border-r border-slate-200 px-1 py-1.5 text-center ${
                                overVenue ? 'text-red-700 bg-red-100/90 font-extrabold' : 'text-[#AE1C3F]'
                              }`}
                            >
                              ${overVenue ? `⚠️${dSum}/${venueInfo.maxDirect}` : `${dSum}/${venueInfo.maxDirect}`}
                            </td>
                            <td
                              key=${`ctot-o-${cls.id}`}
                              title=${`Trực tuyến: ${oSum} HV | Tổng lớp: ${cSum}/${cls.learners || 0} HV`}
                              className=${`border-r border-slate-300 px-1 py-1.5 text-center ${
                                over ? 'text-red-700 bg-red-100/70' : 'text-cyan-900 bg-cyan-50/70'
                              }`}
                            >
                              ${oSum}
                            </td>
                          `;
                        }
                        return html`
                          <td
                            key=${`ctot-${cls.id}`}
                            className=${`border-r border-slate-300 px-1.5 py-1.5 text-center ${
                              overVenue || over ? 'text-red-700 bg-red-100/80' : 'text-[#AE1C3F]'
                            }`}
                            title=${`Đã phân bổ ${cSum} / Chỉ tiêu ${cls.learners || 0} HV • Sức chứa ${venueInfo.venue}: tối đa ${venueInfo.maxDirect} HV (${venueInfo.detail})`}
                          >
                            ${overVenue ? `⚠️${cSum}/${venueInfo.maxDirect}` : `${cSum}/${cls.learners || 0}`}
                          </td>
                        `;
                      })}
                    </tr>
                  </thead>

                  <tbody>
                    ${AREA_LIST.map((area) => {
                      const areaUnits = activeUnits.filter((u) => u.area === area);
                      if (areaUnits.length === 0) return null;
                      return html`
                        <tr key=${`c-area-${area}`} className="bg-slate-200/75 border-y border-slate-300">
                          <td
                            colSpan=${2 + chronoTotalCols}
                            className="sticky left-0 z-20 px-3 py-1 font-extrabold text-[11px] uppercase tracking-wide text-slate-700"
                          >
                            ${area === EXTERNAL_AREA ? `🌐 ${area}` : `📍 Khu vực ${area}`} (${areaUnits.length} đơn vị)
                          </td>
                        </tr>
                        ${areaUnits.map((u, uIdx) => {
                          const wkCount = new Map();
                          let rowSum = 0;
                          for (const cls of pageChronoClasses) {
                            const vd = allocations[cls.id]?.[u.id] || 0;
                            const vo = isHybridClass(cls) ? onlineAllocations[cls.id]?.[u.id] || 0 : 0;
                            const v = vd + vo;
                            if (v > 0) {
                              rowSum += v;
                              const wk = getISOWeekKey(cls.startDate);
                              wkCount.set(wk, (wkCount.get(wk) || 0) + 1);
                            }
                          }
                          return html`
                            <tr
                              key=${`cu-${u.id}`}
                              className=${`border-b border-slate-100 hover:bg-rose-50/35 ${uIdx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'}`}
                            >
                              <td
                                className="sticky left-0 z-20 bg-inherit border-r border-slate-300 px-3 py-1 font-semibold text-slate-800 truncate max-w-[230px]"
                                title=${`${u.name} (${u.area})`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate">${u.name}</span>
                                  ${u.originalName !== u.name &&
                                    html`<span className="text-[9px] px-1 rounded bg-sky-100 text-sky-700 font-bold shrink-0">Đổi tên</span>`}
                                </div>
                              </td>
                              <td
                                style=${{ left: '230px' }}
                                className=${`sticky z-20 border-r-2 border-slate-300 sticky-left-shadow px-2 py-1 text-center tabular-nums font-extrabold ${
                                  rowSum >= 25
                                    ? 'bg-amber-50 text-amber-900'
                                    : rowSum > 0
                                    ? 'bg-emerald-50/80 text-[#007A33]'
                                    : 'bg-inherit text-slate-300'
                                }`}
                              >
                                ${rowSum || '—'}
                              </td>
                              ${pageChronoClasses.map((cls) => {
                                const hyb = isHybridClass(cls);
                                const pm = progByCodeMap.get(cls.programCode);
                                const headOnly = pm?.maxPerUnit === 1;
                                const valD = allocations[cls.id]?.[u.id] || 0;
                                const valO = hyb ? onlineAllocations[cls.id]?.[u.id] || 0 : 0;
                                const overHead = headOnly && valD + valO > 1;
                                const allowed = isUnitAllowedAtLocation(u, cls.location);
                                const sameWkCnt = valD + valO > 0 ? wkCount.get(getISOWeekKey(cls.startDate)) || 0 : 0;
                                const outAreaHint = !allowed
                                  ? cls.location === 'Hà Nội'
                                    ? 'Ngoài địa bàn HN (vẫn cho phép điền thủ công)'
                                    : 'Ngoài địa bàn TPHCM (vẫn cho phép điền thủ công)'
                                  : '';
                                const dTitle =
                                  sameWkCnt >= 2
                                    ? `⚠️ Đơn vị có ${sameWkCnt} lớp cùng tuần (${formatShortRange(cls.startDate, cls.endDate)})${outAreaHint ? ' • ' + outAreaHint : ''}`
                                    : `${cls.code} — Trực tiếp (${cls.location})${outAreaHint ? ' • ' + outAreaHint : ''}`;

                                if (hyb) {
                                  return html`
                                    <td
                                      key=${`ccd-${u.id}-${cls.id}`}
                                      title=${dTitle}
                                      className=${`border-r border-slate-100 px-0.5 py-0.5 text-center ${
                                        sameWkCnt >= 2 ? 'bg-amber-50/80' : !allowed ? 'bg-slate-50/50' : ''
                                      }`}
                                    >
                                      <input
                                        type="number"
                                        min="0"
                                        value=${valD === 0 ? '' : valD}
                                        placeholder="0"
                                        onChange=${(e) => onUpdateCell(cls.id, u.id, Math.max(0, Number(e.target.value) || 0))}
                                        className=${`w-12 px-1 py-0.5 text-center text-xs font-bold rounded border tabular-nums focus:outline-none focus:border-[#AE1C3F] ${
                                          overHead || valD > 5 || (valD > 0 && !allowed)
                                            ? 'bg-amber-50 border-amber-400 text-amber-900'
                                            : valD > 0
                                            ? 'bg-emerald-50 border-emerald-300 text-[#007A33]'
                                            : 'bg-white border-slate-200 text-slate-400'
                                        }`}
                                      />
                                    </td>
                                    <td
                                      key=${`cco-${u.id}-${cls.id}`}
                                      title=${`${cls.code} — Trực tuyến tại điểm cầu (tối đa 20 HV/ĐV/lớp)`}
                                      className="border-r border-slate-200 px-0.5 py-0.5 text-center bg-cyan-50/30"
                                    >
                                      <input
                                        type="number"
                                        min="0"
                                        value=${valO === 0 ? '' : valO}
                                        placeholder="0"
                                        onChange=${(e) =>
                                          onUpdateOnlineCell &&
                                          onUpdateOnlineCell(cls.id, u.id, Math.max(0, Number(e.target.value) || 0))}
                                        className=${`w-12 px-1 py-0.5 text-center text-xs font-bold rounded border tabular-nums focus:outline-none focus:border-cyan-700 ${
                                          overHead || valO > 20
                                            ? 'bg-amber-50 border-amber-400 text-amber-900'
                                            : valO > 0
                                            ? 'bg-cyan-50 border-cyan-400 text-cyan-900'
                                            : 'bg-white border-slate-200 text-slate-400'
                                        }`}
                                      />
                                    </td>
                                  `;
                                }

                                return html`
                                  <td
                                    key=${`cc-${u.id}-${cls.id}`}
                                    title=${dTitle}
                                    className=${`border-r border-slate-200 px-1 py-0.5 text-center ${
                                      sameWkCnt >= 2 ? 'bg-amber-50/80' : !allowed ? 'bg-slate-50/50' : ''
                                    }`}
                                  >
                                    <input
                                      type="number"
                                      min="0"
                                      value=${valD === 0 ? '' : valD}
                                      placeholder="0"
                                      onChange=${(e) => onUpdateCell(cls.id, u.id, Math.max(0, Number(e.target.value) || 0))}
                                      className=${`w-14 px-1 py-0.5 text-center text-xs font-bold rounded border tabular-nums focus:outline-none focus:border-[#AE1C3F] ${
                                        overHead || sameWkCnt >= 2
                                          ? 'bg-amber-100/90 border-amber-400 text-amber-950'
                                          : valD > 0 && !allowed
                                          ? 'bg-amber-50 border-amber-400 text-amber-900'
                                          : valD > 0
                                          ? 'bg-emerald-50 border-emerald-300 text-[#007A33]'
                                          : 'bg-white border-slate-200 text-slate-400'
                                      }`}
                                    />
                                  </td>
                                `;
                              })}
                            </tr>
                          `;
                        })}
                      `;
                    })}
                  </tbody>
                </table>
              `
            : html`
                <!-- ============================================================
                     MODE A: PROGRAM-GROUPED ALLOCATION MATRIX (THEO CHƯƠNG TRÌNH)
                     ============================================================ -->
                <table className="border-collapse text-xs w-max min-w-full">
            <thead className="sticky top-0 z-30 bg-white sticky-top-shadow">
              <!-- Tier 1: Program Headers -->
              <tr className="border-b border-slate-300">
                <th
                  rowSpan=${anyExpandedHybrid ? 3 : 2}
                  className="sticky left-0 z-40 bg-slate-50 border-r border-slate-300 sticky-left-shadow px-3 py-2 text-left min-w-[240px] max-w-[260px]"
                >
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#AE1C3F]">
                    Đơn vị (${activeUnits.length})
                  </div>
                  <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                    Bấm <strong>[+]</strong> từng CT để nhập số • CT Kết hợp có 2 cột <strong>TT</strong> & <strong>Tr.tuyến</strong>
                  </div>
                </th>

                ${pagePrograms.map((prog) => {
                  const isExp = expandedProgs.has(prog.programCode);
                  const clsColsCount = prog.classes.reduce((s, c) => s + (isHybridClass(c) ? 2 : 1), 0);
                  const colSpan = isExp ? 3 + clsColsCount : 3;
                  const audStyle = getAudienceStyle(prog.section);
                  return html`
                    <th
                      key=${prog.programCode}
                      colSpan=${colSpan}
                      className="border-r-2 border-slate-300 px-2 py-1.5 text-left align-top bg-slate-50/90"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span
                              style=${{ backgroundColor: audStyle.bg }}
                              className="px-1.5 py-0.2 rounded text-[10px] font-bold text-white"
                            >
                              ${prog.programCode}
                            </span>
                            ${prog.isMixedMode
                              ? html`<span className="px-1 py-0.2 rounded bg-cyan-100 text-cyan-950 border border-cyan-400 text-[9px] font-extrabold" title="Chương trình có cả lớp Kết hợp và lớp Trực tiếp">🌐KH+TT</span>`
                              : prog.isHybrid
                              ? html`<span className="px-1 py-0.2 rounded bg-cyan-200 text-cyan-950 text-[9px] font-extrabold">🌐KH</span>`
                              : null}
                            ${prog.maxPerUnit === 1 &&
                              html`<span className="px-1 py-0.2 rounded bg-purple-100 text-purple-900 border border-purple-300 text-[9px] font-extrabold" title="Đối tượng chỉ gồm Trưởng đơn vị — mỗi đơn vị tối đa 1 học viên">👤 ≤1/ĐV</span>`}
                            ${!prog.hasMau04 &&
                              html`<span className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-bold" title="Không có đăng ký Mẫu 04 — tự phân theo đối tượng/vùng">Tự PB</span>`}
                            <span className="text-[10px] text-slate-500 font-semibold">
                              (${prog.classes.length} lớp • CT: ${prog.targetTotal})
                            </span>
                          </div>
                          <div
                            onMouseEnter=${(e) => setProgTooltip({ prog, x: e.clientX, y: e.clientY })}
                            onMouseMove=${(e) => setProgTooltip((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null))}
                            onMouseLeave=${() => setProgTooltip(null)}
                            className="text-[11px] font-bold text-slate-800 hover:text-[#AE1C3F] truncate max-w-[250px] mt-0.5 cursor-help underline decoration-dotted decoration-slate-400 underline-offset-2 transition-colors"
                          >
                            ${prog.programName}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick=${() => onExportSingleProgram && onExportSingleProgram(prog)}
                            title=${`Xuất Excel phân bổ riêng cho chương trình ${prog.programCode} (Tổng hợp + từng lớp)`}
                            className="px-1.5 py-0.5 rounded text-[10.5px] font-bold bg-emerald-50 hover:bg-[#007A33] text-[#007A33] hover:text-white border border-emerald-300 flex items-center gap-0.5 transition"
                          >
                            <${Icon.Download} className="w-3 h-3" />
                            <span>Excel</span>
                          </button>
                          <button
                            onClick=${() => toggleExpand(prog.programCode)}
                            title=${isExp ? 'Thu gọn các lớp' : 'Bung chi tiết từng lớp để nhập số & xuất từng lớp'}
                            className=${`px-1.5 py-0.5 rounded text-[10.5px] font-extrabold border transition ${
                              isExp
                                ? 'bg-[#AE1C3F] text-white border-[#AE1C3F]'
                                : 'bg-white text-[#AE1C3F] border-[#AE1C3F]/40 hover:bg-rose-50'
                            }`}
                          >
                            ${isExp ? '− Thu gọn' : `+ ${prog.classes.length} lớp`}
                          </button>
                        </div>
                      </div>
                    </th>
                  `;
                })}
              </tr>

              <!-- Tier 2: Sub-columns (Nhu cầu | Lớp 1..k | Tổng PB | Còn lại) -->
              <tr className="border-b border-slate-300 bg-slate-100/90 text-[10.5px] font-bold text-slate-700">
                ${pagePrograms.map((prog) => {
                  const isExp = expandedProgs.has(prog.programCode);
                  return html`
                    <th
                      key=${`${prog.programCode}-dem`}
                      rowSpan=${anyExpandedHybrid ? 2 : 1}
                      className="border-r border-slate-200 px-2 py-1.5 text-right min-w-[66px]"
                    >
                      Nhu cầu
                    </th>
                    ${isExp &&
                      prog.classes.map((cls) => {
                        const hyb = isHybridClass(cls);
                        const hasSat = classIncludesSaturday(cls);
                        return html`
                          <th
                            key=${cls.id}
                            colSpan=${hyb ? 2 : 1}
                            rowSpan=${!hyb && anyExpandedHybrid ? 2 : 1}
                            onClick=${() => onOpenClassAllocation(cls)}
                            title=${`Bấm mở phân bổ chi tiết lớp ${cls.code} (${cls.location}, ${formatShortRange(cls.startDate, cls.endDate)})`}
                            className=${`border-r border-slate-300 px-1.5 py-1 text-center ${
                              hyb ? 'min-w-[136px] bg-cyan-50/45 hover:bg-cyan-100/60' : 'min-w-[78px] bg-rose-50/70 hover:bg-rose-100'
                            } cursor-pointer transition`}
                          >
                            <div className="text-[10px] font-extrabold text-[#AE1C3F] truncate">${cls.code.split('/').pop()}</div>
                            <div className="text-[9px] font-medium text-slate-600 truncate">${cls.location}</div>
                            <div className="text-[8.5px] text-slate-500 tabular-nums">
                              ${formatShortRange(cls.startDate, cls.endDate)}${hasSat ? ' ·T7' : ''}
                            </div>
                            <button
                              type="button"
                              onClick=${(e) => {
                                e.stopPropagation();
                                onExportSingleClass && onExportSingleClass(cls, prog);
                              }}
                              title=${`Xuất Excel phiếu phân bổ riêng lớp ${cls.code}`}
                              className="mt-1 inline-flex items-center justify-center gap-0.5 px-1.5 py-0.2 rounded bg-white hover:bg-[#007A33] text-[#007A33] hover:text-white border border-emerald-300 text-[9px] font-bold transition"
                            >
                              <${Icon.Download} className="w-2.5 h-2.5" />
                              <span>Excel</span>
                            </button>
                          </th>
                        `;
                      })}
                    <th
                      key=${`${prog.programCode}-sum`}
                      rowSpan=${anyExpandedHybrid ? 2 : 1}
                      className="border-r border-slate-200 px-2 py-1.5 text-right min-w-[66px] bg-emerald-50/70 text-[#007A33]"
                    >
                      Đã PB
                    </th>
                    <th
                      key=${`${prog.programCode}-rem`}
                      rowSpan=${anyExpandedHybrid ? 2 : 1}
                      className="border-r-2 border-slate-300 px-2 py-1.5 text-right min-w-[66px] bg-amber-50/60 text-amber-900"
                    >
                      Còn lại
                    </th>
                  `;
                })}
              </tr>

              <!-- Tier 2b (only when an expanded Hybrid program is on screen): TT | Tr.tuyến -->
              ${anyExpandedHybrid &&
                html`
                  <tr className="border-b border-slate-300 text-[9.5px] font-extrabold">
                    ${pagePrograms.map((prog) => {
                      if (!expandedProgs.has(prog.programCode)) return null;
                      return prog.classes.map((cls) => {
                        if (!isHybridClass(cls)) return null;
                        return html`
                          <th
                            key=${`ph-d-${cls.id}`}
                            title="Trực tiếp tại hội trường (tối đa 5 HV/đơn vị địa bàn)"
                            className="border-r border-slate-200 px-1 py-1 text-center bg-rose-50/80 text-[#AE1C3F] min-w-[66px]"
                          >
                            Trực tiếp
                          </th>
                          <th
                            key=${`ph-o-${cls.id}`}
                            title="Trực tuyến tại điểm cầu (tối đa 20 HV/đơn vị/lớp)"
                            className="border-r border-slate-300 px-1 py-1 text-center bg-cyan-100/75 text-cyan-900 min-w-[68px]"
                          >
                            Trực tuyến
                          </th>
                        `;
                      });
                    })}
                  </tr>
                `}

              <!-- Tier 3: Sticky TỔNG CỘNG Row -->
              <tr className="border-b-2 border-slate-300 bg-rose-50/90 font-extrabold text-[11px] tabular-nums">
                <td className="sticky left-0 z-40 bg-rose-100/95 border-r border-slate-300 sticky-left-shadow px-3 py-1.5 text-[#8E1432]">
                  TỔNG CỘNG (${activeUnits.length} đơn vị)
                </td>
                ${pagePrograms.map((prog) => {
                  const isExp = expandedProgs.has(prog.programCode);
                  const totDem = activeUnits.reduce((s, u) => s + (prog.demands?.[u.id] || 0), 0);
                  const totPB = prog.classes.reduce(
                    (s, cl) =>
                      s +
                      activeUnits.reduce(
                        (a, u) =>
                          a +
                          (allocations[cl.id]?.[u.id] || 0) +
                          (isHybridClass(cl) ? onlineAllocations[cl.id]?.[u.id] || 0 : 0),
                        0
                      ),
                    0
                  );
                  const refTotal = prog.hasMau04 ? totDem : prog.targetTotal || 0;
                  const totRem = refTotal - totPB;
                  return html`
                    <td
                      key=${`${prog.programCode}-td`}
                      title=${prog.hasMau04 ? 'Tổng nhu cầu đăng ký Mẫu 04' : 'Chương trình không có Mẫu 04 — lấy Chỉ tiêu Phụ lục I làm gốc'}
                      className="border-r border-slate-200 px-2 py-1.5 text-right text-slate-800"
                    >
                      ${prog.hasMau04
                        ? totDem
                        : html`<span className="text-[10px] font-bold text-amber-800">CT ${prog.targetTotal || 0}</span>`}
                    </td>
                    ${isExp &&
                      prog.classes.map((cls) => {
                        const hyb = isHybridClass(cls);
                        const dSum = activeUnits.reduce((a, u) => a + (allocations[cls.id]?.[u.id] || 0), 0);
                        const oSum = hyb
                          ? activeUnits.reduce((a, u) => a + (onlineAllocations[cls.id]?.[u.id] || 0), 0)
                          : 0;
                        const cSum = dSum + oSum;
                        const venueInfo = getClassVenueInfo(cls);
                        const overVenue = dSum > venueInfo.maxDirect;
                        const over = cSum > (cls.learners || 0) * 1.15;
                        if (hyb) {
                          return html`
                            <td
                              key=${`tot-d-${cls.id}`}
                              title=${`Trực tiếp: ${dSum}/${venueInfo.maxDirect} (${venueInfo.venue}: ${venueInfo.detail}) | Tổng lớp (TT+OL): ${cSum}/${cls.learners || 0} HV`}
                              className=${`border-r border-slate-200 px-1 py-1.5 text-center ${
                                overVenue ? 'text-red-700 bg-red-100/90 font-extrabold' : 'text-[#AE1C3F]'
                              }`}
                            >
                              ${overVenue ? `⚠️${dSum}/${venueInfo.maxDirect}` : `${dSum}/${venueInfo.maxDirect}`}
                            </td>
                            <td
                              key=${`tot-o-${cls.id}`}
                              title=${`Trực tuyến: ${oSum} HV | Tổng lớp (TT+OL): ${cSum}/${cls.learners || 0} HV`}
                              className=${`border-r border-slate-300 px-1 py-1.5 text-center ${
                                over ? 'text-red-700 bg-red-100/70' : 'text-cyan-900 bg-cyan-50/70'
                              }`}
                            >
                              ${oSum}
                            </td>
                          `;
                        }
                        return html`
                          <td
                            key=${`tot-${cls.id}`}
                            className=${`border-r border-slate-300 px-1.5 py-1.5 text-center ${
                              overVenue || over ? 'text-red-700 bg-red-100/80' : 'text-[#AE1C3F]'
                            }`}
                            title=${`Chỉ tiêu lớp: ${cls.learners || 0} HV • Sức chứa ${venueInfo.venue}: tối đa ${venueInfo.maxDirect} HV (${venueInfo.detail})`}
                          >
                            ${overVenue ? `⚠️${cSum}/${venueInfo.maxDirect}` : `${cSum}/${cls.learners || 0}`}
                          </td>
                        `;
                      })}
                    <td key=${`${prog.programCode}-ts`} className="border-r border-slate-200 px-2 py-1.5 text-right text-[#007A33]">
                      ${totPB}
                    </td>
                    <td
                      key=${`${prog.programCode}-tr`}
                      className=${`border-r-2 border-slate-300 px-2 py-1.5 text-right ${
                        totRem < 0 ? 'text-red-700' : totRem === 0 ? 'text-[#007A33]' : 'text-amber-900'
                      }`}
                    >
                      ${totRem}
                    </td>
                  `;
                })}
              </tr>
            </thead>

            <tbody>
              ${AREA_LIST.map((area) => {
                const areaUnits = activeUnits.filter((u) => u.area === area);
                if (areaUnits.length === 0) return null;
                const progAreaColSpan =
                  1 +
                  pagePrograms.reduce(
                    (s, p) =>
                      s +
                      3 +
                      (expandedProgs.has(p.programCode)
                        ? p.classes.reduce((cAcc, c) => cAcc + (isHybridClass(c) ? 2 : 1), 0)
                        : 0),
                    0
                  );
                return html`
                  <tr key=${`area-${area}`} className="bg-slate-200/75 border-y border-slate-300">
                    <td
                      colSpan=${progAreaColSpan}
                      className="sticky left-0 z-20 px-3 py-1 font-extrabold text-[11px] uppercase tracking-wide text-slate-700"
                    >
                      ${area === EXTERNAL_AREA ? `🌐 ${area}` : `📍 Khu vực ${area}`} (${areaUnits.length} đơn vị)
                    </td>
                  </tr>
                  ${areaUnits.map((u, uIdx) => html`
                    <tr
                      key=${u.id}
                      className=${`border-b border-slate-100 hover:bg-rose-50/35 ${uIdx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'}`}
                    >
                      <td className="sticky left-0 z-20 bg-inherit border-r border-slate-300 sticky-left-shadow px-3 py-1 font-semibold text-slate-800 truncate max-w-[260px]" title=${`${u.name} (${u.area})`}>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate">${u.name}</span>
                          ${u.originalName !== u.name &&
                            html`<span className="text-[9px] px-1 rounded bg-sky-100 text-sky-700 font-bold shrink-0">Đổi tên</span>`}
                        </div>
                      </td>

                      ${pagePrograms.map((prog) => {
                        const isExp = expandedProgs.has(prog.programCode);
                        const dem = prog.demands?.[u.id] || 0;
                        const pb = prog.classes.reduce(
                          (s, cl) =>
                            s +
                            (allocations[cl.id]?.[u.id] || 0) +
                            (isHybridClass(cl) ? onlineAllocations[cl.id]?.[u.id] || 0 : 0),
                          0
                        );
                        const rem = dem - pb;
                        return html`
                          <td key=${`${u.id}-${prog.programCode}-d`} className="border-r border-slate-100 px-2 py-1 text-right tabular-nums text-slate-600">
                            ${dem || '—'}
                          </td>
                          ${isExp &&
                            prog.classes.map((cls) => {
                              const hyb = isHybridClass(cls);
                              const valD = allocations[cls.id]?.[u.id] || 0;
                              const valO = hyb ? onlineAllocations[cls.id]?.[u.id] || 0 : 0;
                              const allowed = isUnitAllowedAtLocation(u, cls.location);
                              const tipD = !allowed
                                ? cls.location === 'Hà Nội'
                                  ? 'Đơn vị ngoài địa bàn Hà Nội (vẫn có thể điền số để điều chuyển thủ công)'
                                  : 'Đơn vị ngoài địa bàn TPHCM (vẫn có thể điền số để điều chuyển thủ công)'
                                : hyb
                                ? `${cls.code} — Trực tiếp tại ${cls.location} (tối đa 5 HV/ĐV)`
                                : `${cls.code} (${cls.location})`;
                              if (hyb) {
                                return html`
                                  <td
                                    key=${`${u.id}-${cls.id}-d`}
                                    title=${tipD}
                                    className=${`border-r border-slate-100 px-0.5 py-0.5 text-center ${!allowed ? 'bg-slate-50/50' : ''}`}
                                  >
                                    <input
                                      type="number"
                                      min="0"
                                      value=${valD === 0 ? '' : valD}
                                      placeholder="0"
                                      onChange=${(e) => onUpdateCell(cls.id, u.id, Math.max(0, Number(e.target.value) || 0))}
                                      className=${`w-12 px-1 py-0.5 text-center text-xs font-bold rounded border tabular-nums focus:outline-none focus:border-[#AE1C3F] ${
                                        (prog.maxPerUnit === 1 && pb > 1) || valD > 5 || (valD > 0 && !allowed)
                                          ? 'bg-amber-50 border-amber-400 text-amber-900'
                                          : valD > 0
                                          ? 'bg-emerald-50 border-emerald-300 text-[#007A33]'
                                          : 'bg-white border-slate-200 text-slate-400'
                                      }`}
                                    />
                                  </td>
                                  <td
                                    key=${`${u.id}-${cls.id}-o`}
                                    title=${`${cls.code} — Trực tuyến tại điểm cầu (tối đa 20 HV/ĐV/lớp)`}
                                    className="border-r border-slate-200 px-0.5 py-0.5 text-center bg-cyan-50/30"
                                  >
                                    <input
                                      type="number"
                                      min="0"
                                      value=${valO === 0 ? '' : valO}
                                      placeholder="0"
                                      onChange=${(e) =>
                                        onUpdateOnlineCell &&
                                        onUpdateOnlineCell(cls.id, u.id, Math.max(0, Number(e.target.value) || 0))}
                                      className=${`w-12 px-1 py-0.5 text-center text-xs font-bold rounded border tabular-nums focus:outline-none focus:border-cyan-700 ${
                                        (prog.maxPerUnit === 1 && pb > 1) || valO > 20
                                          ? 'bg-amber-50 border-amber-400 text-amber-900'
                                          : valO > 0
                                          ? 'bg-cyan-50 border-cyan-400 text-cyan-900'
                                          : 'bg-white border-slate-200 text-slate-400'
                                      }`}
                                    />
                                  </td>
                                `;
                              }
                              return html`
                                <td
                                  key=${`${u.id}-${cls.id}`}
                                  title=${tipD}
                                  className=${`border-r border-slate-200 px-1 py-0.5 text-center ${!allowed ? 'bg-slate-50/50' : ''}`}
                                >
                                  <input
                                    type="number"
                                    min="0"
                                    value=${valD === 0 ? '' : valD}
                                    placeholder="0"
                                    onChange=${(e) => onUpdateCell(cls.id, u.id, Math.max(0, Number(e.target.value) || 0))}
                                    className=${`w-14 px-1 py-0.5 text-center text-xs font-bold rounded border tabular-nums focus:outline-none focus:border-[#AE1C3F] ${
                                      (prog.maxPerUnit === 1 && pb > 1) || (valD > 0 && !allowed)
                                        ? 'bg-amber-50 border-amber-400 text-amber-900'
                                        : valD > 0
                                        ? 'bg-emerald-50 border-emerald-300 text-[#007A33]'
                                        : 'bg-white border-slate-200 text-slate-400'
                                    }`}
                                  />
                                </td>
                              `;
                            })}
                          <td
                            key=${`${u.id}-${prog.programCode}-p`}
                            title=${prog.maxPerUnit === 1 && pb > 1 ? '⚠️ Vượt định mức Trưởng đơn vị (tối đa 1 HV/đơn vị)' : ''}
                            className=${`border-r border-slate-100 px-2 py-1 text-right tabular-nums font-bold ${
                              prog.maxPerUnit === 1 && pb > 1
                                ? 'text-amber-900 bg-amber-100/90'
                                : pb > 0
                                ? 'text-[#007A33] bg-emerald-50/35'
                                : 'text-slate-300'
                            }`}
                          >
                            ${prog.maxPerUnit === 1 && pb > 1 ? `⚠️${pb}` : pb || '—'}
                          </td>
                          <td
                            key=${`${u.id}-${prog.programCode}-r`}
                            className=${`border-r-2 border-slate-300 px-2 py-1 text-right tabular-nums font-semibold ${
                              !prog.hasMau04
                                ? 'text-slate-300'
                                : dem > 0 && rem === 0
                                ? 'text-[#007A33] bg-emerald-50/60'
                                : rem < 0
                                ? 'text-red-700 bg-red-50 font-extrabold'
                                : rem > 0
                                ? 'text-amber-800'
                                : 'text-slate-300'
                            }`}
                          >
                            ${!prog.hasMau04 ? '—' : dem > 0 || pb > 0 ? rem : '—'}
                          </td>
                        `;
                      })}
                    </tr>
                  `)}
                `;
              })}
            </tbody>
          </table>
              `}
        </div>
      </div>

      <!-- Rich Floating Program Audience Tooltip (30.11 Phụ lục I chốt) -->
      ${progTooltip && html`<${ProgramAudienceTooltip} tooltip=${progTooltip} />`}
    </div>
  `;
}

function ProgramAudienceTooltip({ tooltip }) {
  const { prog, cls, x, y } = tooltip;
  const audStyle = getAudienceStyle(prog.section);
  const tipW = 390;
  const tipH = 260;
  const left = x + 16 + tipW > window.innerWidth ? Math.max(12, x - tipW - 14) : x + 16;
  const top = y + 14 + tipH > window.innerHeight ? Math.max(12, y - tipH - 12) : y + 14;

  return html`
    <div
      style=${{ left: `${left}px`, top: `${top}px`, width: `${tipW}px` }}
      className="fixed z-[160] pointer-events-none bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden text-xs"
    >
      <div
        style=${{ backgroundColor: audStyle.bg }}
        className="px-3.5 py-2 text-white flex items-center justify-between gap-2"
      >
        <div className="min-w-0">
          <div className="font-extrabold text-[12.5px] tracking-tight">${cls ? cls.code : prog.programCode}</div>
          <div className="text-[10px] text-white/90 truncate">${audStyle.label}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          ${prog.isHybrid &&
            html`<span className="px-1.5 py-0.5 rounded bg-cyan-300 text-slate-950 text-[9.5px] font-extrabold">🌐 Kết hợp</span>`}
          <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-bold tabular-nums">
            ${cls ? `${cls.location} • ${formatShortRange(cls.startDate, cls.endDate)}` : `${prog.classes.length} lớp • CT ${prog.targetTotal}`}
          </span>
        </div>
      </div>

      <div className="p-3.5 space-y-2.5">
        <div className="font-bold text-slate-900 text-[12.5px] leading-snug">
          ${prog.programName}
        </div>

        <!-- Detailed Audience from 30.11 Phụ lục I (chốt) -->
        <div className="p-2.5 rounded-lg bg-rose-50/75 border border-rose-200/90">
          <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#AE1C3F] mb-1">
            🎯 Đối tượng chi tiết (theo Phụ lục I chốt)
          </div>
          <div className="text-[11.5px] text-slate-800 leading-relaxed whitespace-pre-line">
            ${prog.audience || 'Theo Kế hoạch đào tạo năm 2027'}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-100">
          <div>
            <span className="text-slate-400">Hình thức / Tổ:</span>
            <div className="font-semibold text-slate-800 truncate">${prog.mode} • ${prog.assignedTeam}</div>
          </div>
          <div>
            <span className="text-slate-400">Địa điểm tổ chức:</span>
            <div className="font-semibold text-slate-800 truncate">${(prog.locationsList || []).join(', ')}</div>
          </div>
        </div>

        ${prog.maxPerUnit === 1 &&
          html`
            <div className="px-2.5 py-1.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-900 text-[10.5px] leading-snug">
              👤 <strong>Quy tắc Trưởng đơn vị:</strong> Chỉ phân bổ tối đa <strong>1 học viên / đơn vị</strong> cho toàn chương trình.
            </div>
          `}

        ${(prog.hasHN || prog.hasHCM) &&
          html`
            <div className="px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-[10.5px] leading-snug space-y-0.5">
              ${prog.hasHN &&
                html`<div>🔒 <strong>Lớp Hà Nội:</strong> Chỉ phân bổ đơn vị TSC & Chi nhánh địa bàn Hà Nội.</div>`}
              ${prog.hasHCM &&
                html`<div>🔒 <strong>Lớp TPHCM:</strong> Chỉ phân bổ CN địa bàn TPHCM, VPĐD khu vực miền Nam & TT PDTD tại TPHCM.</div>`}
            </div>
          `}
      </div>
    </div>
  `;
}
