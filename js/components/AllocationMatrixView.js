// ============================================================================
// TAB 2: MASTER ALLOCATION MATRIX (PHÂN BỔ 2027 CHUNG — 172 ĐƠN VỊ × CHƯƠNG TRÌNH)
// Replaces "Phân bổ 2026 chung.xlsx" with inline per-class expansion & auto-totals
// ============================================================================

import { Icon } from './Icons.js';
import { formatShortRange } from '../utils/dateUtils.js';
import { AUDIENCE_SECTION_LIST, getAudienceStyle, isHybridClass } from '../utils/scheduler.js';
import {
  AREA_LIST,
  classIncludesSaturday,
  getClassAllocatedTotal,
  isClassAllocatable,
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
  orgLog,
  onUpdateCell,
  onOpenClassAllocation,
  onOpenOrgModal,
  onAutoAllocateAll,
  onExportMasterAlloc,
  onExportClassRoster,
}) {
  const [unitSearch, setUnitSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [progSearch, setProgSearch] = useState('');
  const [onlyMau04, setOnlyMau04] = useState(false);
  const [expandedProgs, setExpandedProgs] = useState(() => new Set());
  const [page, setPage] = useState(0);
  const [trimPct, setTrimPct] = useState(100);
  const [progTooltip, setProgTooltip] = useState(null); // { prog, x, y }
  const PROGS_PER_PAGE = 8;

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
        const totalAllocated = sortedCls.reduce((s, c) => s + getClassAllocatedTotal(allocations, c.id), 0);
        const audienceDetail = pm.audience || sortedCls[0].audience || '';
        const locationsList = Array.from(new Set(sortedCls.map((c) => c.location)));
        return {
          ...pm,
          audience: audienceDetail,
          mode: pm.mode || sortedCls[0].mode || '',
          assignedTeam: pm.assignedTeam || sortedCls[0].assignedTeam || '100% Giảng viên Agribank',
          durationLabel: pm.durationLabel || sortedCls[0].durationLabel || '',
          locationsList,
          hasHN: locationsList.includes('Hà Nội'),
          hasHCM: locationsList.includes('HCM'),
          classes: sortedCls,
          totalAllocated,
          isHybrid: sortedCls.some((c) => isHybridClass(c)),
        };
      })
      .sort((a, b) => (a.section !== b.section ? a.section.localeCompare(b.section) : a.programCode.localeCompare(b.programCode)));
  }, [classes, onlineSet, programDemands, allocations]);

  // Filter programs
  const filteredPrograms = useMemo(() => {
    const q = progSearch.trim().toLowerCase();
    return allPrograms.filter((p) => {
      if (sectionFilter !== 'ALL' && p.section !== sectionFilter) return false;
      if (onlyMau04 && !p.hasMau04) return false;
      if (q && !`${p.programCode} ${p.programName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allPrograms, sectionFilter, onlyMau04, progSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredPrograms.length / PROGS_PER_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const pagePrograms = filteredPrograms.slice(safePage * PROGS_PER_PAGE, (safePage + 1) * PROGS_PER_PAGE);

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
    const totalAlloc = allPrograms.reduce((s, p) => s + p.totalAllocated, 0);
    return { activeCount, totalRaw, totalTarget, totalAlloc };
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

      <!-- Filter & Program Pagination Bar -->
      <div className="bg-white rounded-xl border border-slate-200/90 px-3 py-1.5 shadow-2xs flex flex-wrap items-center gap-2 shrink-0">
        <input
          type="text"
          value=${unitSearch}
          onInput=${(e) => setUnitSearch(e.target.value)}
          placeholder="Tìm tên / mã đơn vị..."
          className="w-44 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
        />
        <select
          value=${areaFilter}
          onChange=${(e) => setAreaFilter(e.target.value)}
          className="px-2 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg"
        >
          <option value="ALL">Tất cả 5 Khu vực (${units.filter((u) => u.status === 'active').length} ĐV)</option>
          ${AREA_LIST.map((a) => html`<option key=${a} value=${a}>${a}</option>`)}
        </select>

        <div className="h-4 w-px bg-slate-200 hidden sm:block"></div>

        <input
          type="text"
          value=${progSearch}
          onInput=${(e) => {
            setProgSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Tìm mã / tên chương trình..."
          className="w-48 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
        />
        <select
          value=${sectionFilter}
          onChange=${(e) => {
            setSectionFilter(e.target.value);
            setPage(0);
          }}
          className="px-2 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg max-w-[190px]"
        >
          <option value="ALL">Mọi đối tượng (${allPrograms.length} CT)</option>
          ${AUDIENCE_SECTION_LIST.filter((s) => !['XVI', 'XVII'].includes(s.key)).map(
            (s) => html`<option key=${s.key} value=${s.key}>${s.label}</option>`
          )}
        </select>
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

        <!-- Program Pagination -->
        <div className="ml-auto flex items-center gap-1.5 text-xs">
          <span className="text-slate-500 tabular-nums">
            Hiển thị CT ${safePage * PROGS_PER_PAGE + 1}–${Math.min(filteredPrograms.length, (safePage + 1) * PROGS_PER_PAGE)} / ${filteredPrograms.length}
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
      </div>

      <!-- Master Matrix Table (Sticky Left Unit Col + Sticky Top Program Headers & Totals Row) -->
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col">
        <div className="timeline-scroll flex-1 overflow-auto">
          <table className="border-collapse text-xs w-max min-w-full">
            <thead className="sticky top-0 z-30 bg-white sticky-top-shadow">
              <!-- Tier 1: Program Headers -->
              <tr className="border-b border-slate-300">
                <th
                  rowSpan=${2}
                  className="sticky left-0 z-40 bg-slate-50 border-r border-slate-300 sticky-left-shadow px-3 py-2 text-left min-w-[240px] max-w-[260px]"
                >
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#AE1C3F]">
                    Đơn vị (${activeUnits.length})
                  </div>
                  <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                    Bấm <strong>[+]</strong> trên từng CT để nhập số từng lớp
                  </div>
                </th>

                ${pagePrograms.map((prog) => {
                  const isExp = expandedProgs.has(prog.programCode);
                  const colSpan = isExp ? 3 + prog.classes.length : 3;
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
                            ${prog.isHybrid &&
                              html`<span className="px-1 py-0.2 rounded bg-cyan-200 text-cyan-950 text-[9px] font-extrabold">🌐KH</span>`}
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
                        <button
                          onClick=${() => toggleExpand(prog.programCode)}
                          title=${isExp ? 'Thu gọn các lớp' : 'Bung chi tiết từng lớp để nhập số'}
                          className=${`shrink-0 px-1.5 py-0.5 rounded text-[10.5px] font-extrabold border transition ${
                            isExp
                              ? 'bg-[#AE1C3F] text-white border-[#AE1C3F]'
                              : 'bg-white text-[#AE1C3F] border-[#AE1C3F]/40 hover:bg-rose-50'
                          }`}
                        >
                          ${isExp ? '− Thu gọn' : `+ ${prog.classes.length} lớp`}
                        </button>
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
                    <th key=${`${prog.programCode}-dem`} className="border-r border-slate-200 px-2 py-1.5 text-right min-w-[66px]">
                      Nhu cầu
                    </th>
                    ${isExp &&
                      prog.classes.map((cls) => {
                        const hasSat = classIncludesSaturday(cls);
                        return html`
                          <th
                            key=${cls.id}
                            onClick=${() => onOpenClassAllocation(cls)}
                            title=${`Bấm mở phân bổ chi tiết lớp ${cls.code} (${cls.location}, ${formatShortRange(cls.startDate, cls.endDate)})`}
                            className="border-r border-slate-200 px-1.5 py-1 text-center min-w-[78px] bg-rose-50/70 hover:bg-rose-100 cursor-pointer transition"
                          >
                            <div className="text-[10px] font-extrabold text-[#AE1C3F] truncate">${cls.code.split('/').pop()}</div>
                            <div className="text-[9px] font-medium text-slate-600 truncate">${cls.location}</div>
                            <div className="text-[8.5px] text-slate-500 tabular-nums">
                              ${formatShortRange(cls.startDate, cls.endDate)}${hasSat ? ' ·T7' : ''}
                            </div>
                          </th>
                        `;
                      })}
                    <th key=${`${prog.programCode}-sum`} className="border-r border-slate-200 px-2 py-1.5 text-right min-w-[66px] bg-emerald-50/70 text-[#007A33]">
                      Đã PB
                    </th>
                    <th key=${`${prog.programCode}-rem`} className="border-r-2 border-slate-300 px-2 py-1.5 text-right min-w-[66px] bg-amber-50/60 text-amber-900">
                      Còn lại
                    </th>
                  `;
                })}
              </tr>

              <!-- Tier 3: Sticky TỔNG CỘNG Row -->
              <tr className="border-b-2 border-slate-300 bg-rose-50/90 font-extrabold text-[11px] tabular-nums">
                <td className="sticky left-0 z-40 bg-rose-100/95 border-r border-slate-300 sticky-left-shadow px-3 py-1.5 text-[#8E1432]">
                  TỔNG CỘNG (${activeUnits.length} đơn vị)
                </td>
                ${pagePrograms.map((prog) => {
                  const isExp = expandedProgs.has(prog.programCode);
                  const totDem = activeUnits.reduce((s, u) => s + (prog.demands?.[u.id] || 0), 0);
                  const totPB = prog.classes.reduce(
                    (s, cl) => s + activeUnits.reduce((a, u) => a + (allocations[cl.id]?.[u.id] || 0), 0),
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
                        const cSum = activeUnits.reduce((a, u) => a + (allocations[cls.id]?.[u.id] || 0), 0);
                        const over = cSum > (cls.learners || 0) * 1.15;
                        return html`
                          <td
                            key=${`tot-${cls.id}`}
                            className=${`border-r border-slate-200 px-1.5 py-1.5 text-center ${
                              over ? 'text-red-700 bg-red-100/70' : 'text-[#AE1C3F]'
                            }`}
                            title=${`Chỉ tiêu lớp: ${cls.learners || 0} HV`}
                          >
                            ${cSum}/${cls.learners || 0}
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
                return html`
                  <tr key=${`area-${area}`} className="bg-slate-200/75 border-y border-slate-300">
                    <td
                      colSpan=${1 + pagePrograms.reduce((s, p) => s + 3 + (expandedProgs.has(p.programCode) ? p.classes.length : 0), 0)}
                      className="sticky left-0 z-20 px-3 py-1 font-extrabold text-[11px] uppercase tracking-wide text-slate-700"
                    >
                      📍 Khu vực ${area} (${areaUnits.length} đơn vị)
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
                        const pb = prog.classes.reduce((s, cl) => s + (allocations[cl.id]?.[u.id] || 0), 0);
                        const rem = dem - pb;
                        return html`
                          <td key=${`${u.id}-${prog.programCode}-d`} className="border-r border-slate-100 px-2 py-1 text-right tabular-nums text-slate-600">
                            ${dem || '—'}
                          </td>
                          ${isExp &&
                            prog.classes.map((cls) => {
                              const val = allocations[cls.id]?.[u.id] || 0;
                              const allowed = isUnitAllowedAtLocation(u, cls.location);
                              if (!allowed && val === 0) {
                                const reason =
                                  cls.location === 'Hà Nội'
                                    ? 'Lớp tại Hà Nội chỉ phân bổ Trụ sở chính & Chi nhánh địa bàn Hà Nội'
                                    : 'Lớp tại TPHCM chỉ phân bổ CN TPHCM, VPĐD khu vực miền Nam & TT PDTD tại TPHCM';
                                return html`
                                  <td
                                    key=${`${u.id}-${cls.id}`}
                                    title=${reason}
                                    className="border-r border-slate-100 px-1 py-0.5 text-center bg-slate-50/70 text-slate-300 select-none"
                                  >
                                    —
                                  </td>
                                `;
                              }
                              return html`
                                <td key=${`${u.id}-${cls.id}`} className="border-r border-slate-100 px-1 py-0.5 text-center">
                                  <input
                                    type="number"
                                    min="0"
                                    value=${val === 0 ? '' : val}
                                    placeholder="0"
                                    onChange=${(e) => onUpdateCell(cls.id, u.id, Math.max(0, Number(e.target.value) || 0))}
                                    className=${`w-14 px-1 py-0.5 text-center text-xs font-bold rounded border tabular-nums focus:outline-none focus:border-[#AE1C3F] ${
                                      val > 0
                                        ? 'bg-emerald-50 border-emerald-300 text-[#007A33]'
                                        : 'bg-white border-slate-200 text-slate-400'
                                    }`}
                                  />
                                </td>
                              `;
                            })}
                          <td
                            key=${`${u.id}-${prog.programCode}-p`}
                            className=${`border-r border-slate-100 px-2 py-1 text-right tabular-nums font-bold ${
                              pb > 0 ? 'text-[#007A33] bg-emerald-50/35' : 'text-slate-300'
                            }`}
                          >
                            ${pb || '—'}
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
        </div>
      </div>

      <!-- Rich Floating Program Audience Tooltip (30.11 Phụ lục I chốt) -->
      ${progTooltip && html`<${ProgramAudienceTooltip} tooltip=${progTooltip} />`}
    </div>
  `;
}

function ProgramAudienceTooltip({ tooltip }) {
  const { prog, x, y } = tooltip;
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
          <div className="font-extrabold text-[12.5px] tracking-tight">${prog.programCode}</div>
          <div className="text-[10px] text-white/90 truncate">${audStyle.label}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          ${prog.isHybrid &&
            html`<span className="px-1.5 py-0.5 rounded bg-cyan-300 text-slate-950 text-[9.5px] font-extrabold">🌐 Kết hợp</span>`}
          <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-bold tabular-nums">
            ${prog.classes.length} lớp • CT ${prog.targetTotal}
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
