// ============================================================================
// DETAIL VIEW & PRECISION EDIT / ADD CLASS MODAL
// ============================================================================

import { Icon } from './Icons.js';
import {
  addDaysISO,
  clampDate2027,
  diffDaysInclusive,
  formatShortRange,
  formatVNDate,
  getOverlappingHoliday,
  hasSundayInRange,
} from '../utils/dateUtils.js';
import {
  AUDIENCE_SECTION_LIST,
  getAudienceStyle,
  getClassDiffNote,
  GROUP_META,
  isClassModified,
  isHybridClass,
} from '../utils/scheduler.js';
import {
  AREA_LIST,
  classIncludesSaturday,
  computeUnitWeeklyLoad,
  EXCLUDED_ALLOCATION_PROGRAMS,
  getClassAllocatedTotal,
  getClassVenueInfo,
  getISOWeekKey,
  getProgramAllocatedMap,
  isHeadOnlyProgram,
  isUnitAllowedAtLocation,
  LOC_TO_AREAS,
  STRICT_LOC_AREAS,
} from '../utils/allocationUtils.js';

const { useState, useEffect, useMemo } = window.React;
const html = window.htm.bind(window.React.createElement);

export function ClassModal({
  cls,
  isNew,
  initialTab = 'info',
  allClasses,
  locations,
  holidays,
  units = [],
  programDemands = {},
  allocations = {},
  onlineAllocations = {},
  onClose,
  onSave,
  onDelete,
  onDuplicate,
  onUpdateClassAllocations,
  onUpdateClassOnlineAllocations,
  onAutoAllocateClass,
  onExportSingleClass,
}) {
  const [form, setForm] = useState(null);
  const [activeTab, setActiveTab] = useState('info');
  const [unitSearch, setUnitSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [onlyRelevantUnits, setOnlyRelevantUnits] = useState(true);

  useEffect(() => {
    if (!cls) {
      setForm(null);
      return;
    }
    const locObj = locations.find((l) => l.id === cls.location);
    const isExcluded = EXCLUDED_ALLOCATION_PROGRAMS.has(cls.programCode);
    const canAlloc = !isNew && !(locObj && locObj.isOnline) && !isExcluded;
    setActiveTab(canAlloc && initialTab === 'allocation' ? 'allocation' : 'info');
    setUnitSearch('');
    setAreaFilter(isHybridClass(cls) ? 'ALL' : STRICT_LOC_AREAS[cls.location]?.[0] || 'ALL');
    setOnlyRelevantUnits(true);
    setForm({
      code: cls.code || '',
      programCode: cls.programCode || '',
      programName: cls.programName || '',
      section: cls.section || 'II',
      hp: cls.hp || '',
      group: cls.group || 'A',
      mode: cls.mode || 'Trực tiếp',
      location: cls.location || 'Hà Nội',
      startDate: cls.startDate || '2027-03-01',
      endDate: cls.endDate || '2027-03-02',
      learners: cls.learners || 0,
      assignedTeam: cls.assignedTeam || '100% Giảng viên Agribank',
      lecturer: cls.lecturer || '',
      audience: cls.audience || '',
      note: cls.note || '',
    });
  }, [cls, isNew, initialTab, locations]);

  // Live check for potential Venue overlaps AND Audience overlaps
  const overlappingPeers = useMemo(() => {
    if (!form || !cls) return [];
    const locObj = locations.find((l) => l.id === form.location);
    if (locObj && locObj.isOnline) return [];
    return allClasses.filter(
      (other) =>
        other.id !== cls.id &&
        other.location === form.location &&
        form.startDate <= other.endDate &&
        form.endDate >= other.startDate
    );
  }, [form, cls, allClasses, locations]);

  const audienceOverlapPeers = useMemo(() => {
    if (!form || !cls || !form.section) return [];
    const onlineIds = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));
    if (onlineIds.has(form.location)) return [];
    return allClasses.filter(
      (other) =>
        other.id !== cls.id &&
        other.section === form.section &&
        !onlineIds.has(other.location) &&
        form.startDate <= other.endDate &&
        form.endDate >= other.startDate
    );
  }, [form, cls, allClasses, locations]);

  const holidayHit = useMemo(() => {
    if (!form) return null;
    return getOverlappingHoliday(form.startDate, form.endDate, holidays, 2);
  }, [form, holidays]);

  const sundayHit = useMemo(() => {
    if (!form) return false;
    const locObj = locations.find((l) => l.id === form.location);
    if (locObj && locObj.isOnline) return false;
    return hasSundayInRange(form.startDate, form.endDate);
  }, [form, locations]);

  // Allocation computations for Direct & Hybrid classes
  const isOnlineLoc = useMemo(() => {
    if (!form) return false;
    return Boolean(locations.find((l) => l.id === form.location)?.isOnline);
  }, [form, locations]);

  const isExcludedProgram = Boolean(form && EXCLUDED_ALLOCATION_PROGRAMS.has(form.programCode));
  const canAllocate = !isNew && !isOnlineLoc && !isExcludedProgram;
  const strictAreasForLoc = form ? STRICT_LOC_AREAS[form.location] || null : null;
  const isHybrid = form ? isHybridClass(form) : false;
  const wasHybridOrig = cls ? isHybridClass(cls) : false;
  const siblingCount = useMemo(() => {
    if (isNew || !cls || !form?.programCode) return 0;
    return allClasses.filter((c) => c.id !== cls.id && c.programCode === form.programCode).length;
  }, [isNew, cls, form, allClasses]);
  const classAllocMap = (cls && allocations[cls.id]) || {};
  const classOnlineMap = (cls && isHybrid && onlineAllocations[cls.id]) || {};
  const directTotal = cls ? getClassAllocatedTotal(allocations, cls.id) : 0;
  const onlineTotal = cls && isHybrid ? getClassAllocatedTotal(onlineAllocations, cls.id) : 0;
  const allocatedTotal = directTotal + onlineTotal;
  const targetLearners = Number(form?.learners) || 0;
  const hasSat = form ? classIncludesSaturday(form) : false;
  const progMeta = (form && programDemands[form.programCode]) || null;
  const maxPerUnit = progMeta?.maxPerUnit || (isHeadOnlyProgram(progMeta, form) ? 1 : null);
  const venueInfo = form ? getClassVenueInfo({ ...cls, ...form }) : null;
  const isOverVenueCap = Boolean(venueInfo && directTotal > venueInfo.maxDirect);

  const usedOtherMap = useMemo(() => {
    if (!cls || !form || !canAllocate) return {};
    return getProgramAllocatedMap(allClasses, allocations, form.programCode, cls.id, onlineAllocations);
  }, [cls, form, canAllocate, allClasses, allocations, onlineAllocations]);

  const weekLoadMap = useMemo(() => {
    if (!cls || !form || !canAllocate) return new Map();
    const wk = getISOWeekKey(form.startDate);
    const report = computeUnitWeeklyLoad(allClasses, locations, units, allocations, {}, onlineAllocations);
    const m = new Map();
    for (const u of units) {
      if (u.status !== 'active') continue;
      const cell = report.cellMap.get(`${u.id}|${wk}`);
      if (cell) m.set(u.id, cell);
    }
    return m;
  }, [cls, form, canAllocate, allClasses, locations, units, allocations, onlineAllocations]);

  const prefAreas = useMemo(() => {
    if (!form) return AREA_LIST;
    return LOC_TO_AREAS[form.location] || AREA_LIST;
  }, [form]);

  const filteredUnitsForAlloc = useMemo(() => {
    if (!canAllocate) return [];
    const q = unitSearch.trim().toLowerCase();
    const demands = progMeta?.demands || {};
    const list = units.filter((u) => {
      if (u.status !== 'active') return false;
      if (areaFilter !== 'ALL' && u.area !== areaFilter) return false;
      if (q && !`${u.name} ${u.code} ${u.area}`.toLowerCase().includes(q)) return false;
      if (onlyRelevantUnits) {
        const dem = demands[u.id] || 0;
        const cur = (classAllocMap[u.id] || 0) + (classOnlineMap[u.id] || 0);
        if (dem === 0 && cur === 0) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      const ca = (classAllocMap[a.id] || 0) + (classOnlineMap[a.id] || 0);
      const cb = (classAllocMap[b.id] || 0) + (classOnlineMap[b.id] || 0);
      if ((cb > 0) !== (ca > 0)) return cb > 0 ? 1 : -1;
      const pa = prefAreas.includes(a.area) ? 0 : 1;
      const pb = prefAreas.includes(b.area) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      const da = demands[a.id] || 0;
      const db = demands[b.id] || 0;
      if (db !== da) return db - da;
      return a.name.localeCompare(b.name, 'vi');
    });
  }, [canAllocate, units, areaFilter, unitSearch, onlyRelevantUnits, progMeta, classAllocMap, classOnlineMap, prefAreas]);

  if (!cls || !form) return null;

  const handleUnitQtyChange = (unitId, rawVal) => {
    if (!onUpdateClassAllocations) return;
    const qty = Math.max(0, parseInt(rawVal, 10) || 0);
    const nextMap = { ...classAllocMap };
    if (qty > 0) nextMap[unitId] = qty;
    else delete nextMap[unitId];
    onUpdateClassAllocations(cls.id, nextMap);
  };

  const handleUnitOnlineQtyChange = (unitId, rawVal) => {
    if (!onUpdateClassOnlineAllocations) return;
    const qty = Math.max(0, parseInt(rawVal, 10) || 0);
    const nextMap = { ...classOnlineMap };
    if (qty > 0) nextMap[unitId] = qty;
    else delete nextMap[unitId];
    onUpdateClassOnlineAllocations(cls.id, nextMap);
  };

  const handleClearClassAlloc = () => {
    if (!onUpdateClassAllocations) return;
    if (allocatedTotal === 0) return;
    if (!window.confirm(`Xóa toàn bộ phân bổ (${allocatedTotal} HV) của lớp ${form.code}?`)) return;
    onUpdateClassAllocations(cls.id, {});
    if (isHybrid && onUpdateClassOnlineAllocations) onUpdateClassOnlineAllocations(cls.id, {});
  };

  const durationDays = diffDaysInclusive(form.startDate, form.endDate);
  const modified = !isNew && isClassModified(cls);
  const diffNote = !isNew ? getClassDiffNote(cls) : '';

  const updateField = (key, val) => {
    if ((key === 'startDate' || key === 'endDate') && !val) return;
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      if (key === 'startDate') {
        // Preserve duration automatically when user shifts Start Date
        const curDur = diffDaysInclusive(prev.startDate, prev.endDate);
        next.endDate = clampDate2027(addDaysISO(val, curDur - 1));
      } else if (key === 'endDate' && val < prev.startDate) {
        next.startDate = val;
      }
      return next;
    });
  };

  const handleDurationChange = (newDays) => {
    const d = Math.max(1, Math.min(30, Number(newDays) || 1));
    const newEnd = clampDate2027(addDaysISO(form.startDate, d - 1));
    setForm((prev) => ({ ...prev, endDate: newEnd }));
  };

  const handleRestoreOriginal = () => {
    if (!cls.original) return;
    setForm((prev) => ({
      ...prev,
      location: cls.original.location,
      startDate: cls.original.startDate,
      endDate: cls.original.endDate,
      code: cls.original.code,
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.programName.trim() || !form.code.trim()) return;
    onSave({
      ...cls,
      ...form,
      durationDays,
      durationLabel: isNew ? `${durationDays} ngày` : cls.durationLabel || `${durationDays} ngày`,
      plannedMonth: Number(form.startDate.slice(5, 7)),
    });
  };

  return html`
    <div
      onClick=${onClose}
      className="no-print fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick=${(e) => e.stopPropagation()}
        className=${`bg-white rounded-2xl shadow-2xl border border-slate-200 w-full ${
          activeTab === 'allocation' ? 'max-w-4xl' : 'max-w-2xl'
        } max-h-[92vh] flex flex-col overflow-hidden transition-all`}
      >
        <!-- Modal Header -->
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#8E1432] to-[#AE1C3F] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white/15 border border-white/25">
                ${isNew ? 'Thêm lớp mới 2027' : 'Chi tiết & Điều phối lớp học'}
              </span>
              ${isHybrid &&
                html`<span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-cyan-300/90 text-slate-950">🌐 Kết hợp toàn quốc</span>`}
              ${hasSat &&
                !isOnlineLoc &&
                html`<span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-indigo-300/90 text-indigo-950">📅 Học Thứ 7</span>`}
              ${modified &&
                html`<span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-sky-400/30 border border-sky-200/50">Đã điều chỉnh</span>`}
            </div>
            <h3 className="font-display font-bold text-[15px] mt-1 truncate">
              ${form.code || 'Mã lớp mới'} — ${form.programName || 'Nhập tên chương trình'}
            </h3>
          </div>
          <button
            onClick=${onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 transition shrink-0"
          >
            <${Icon.X} className="w-5 h-5" />
          </button>
        </div>

        <!-- 2-Tab Bar (For Direct & Hybrid Classes) -->
        ${!isNew &&
          html`
            <div className="px-5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 pt-1.5">
                <button
                  type="button"
                  onClick=${() => setActiveTab('info')}
                  className=${`px-3.5 py-2 text-xs font-bold rounded-t-lg border-b-2 transition ${
                    activeTab === 'info'
                      ? 'bg-white text-[#AE1C3F] border-[#AE1C3F]'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  📋 Thông tin & Lịch học
                </button>
                ${canAllocate
                  ? html`
                      <button
                        type="button"
                        onClick=${() => setActiveTab('allocation')}
                        className=${`px-3.5 py-2 text-xs font-bold rounded-t-lg border-b-2 transition flex items-center gap-1.5 ${
                          activeTab === 'allocation'
                            ? 'bg-white text-[#007A33] border-[#007A33]'
                            : 'text-slate-600 border-transparent hover:text-slate-900'
                        }`}
                      >
                        <span>👥 Phân bổ học viên</span>
                        <span
                          className=${`px-1.5 py-0.2 rounded-full text-[10.5px] tabular-nums ${
                            targetLearners > 0 && Math.abs(allocatedTotal - targetLearners) <= Math.max(2, targetLearners * 0.05)
                              ? 'bg-emerald-100 text-[#007A33]'
                              : allocatedTotal > targetLearners && targetLearners > 0
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          ${allocatedTotal}/${targetLearners} HV
                        </span>
                      </button>
                    `
                  : html`
                      <span className="px-3 py-2 text-[11px] text-slate-400 italic">
                        ${isExcludedProgram
                          ? '(Chương trình LĐ cấp cao 1:1 theo lịch cá nhân — không phân bổ đơn vị)'
                          : '(Lớp Trực tuyến không cần phân bổ đơn vị)'}
                      </span>
                    `}
              </div>
              <div className="hidden sm:block text-[11px] text-slate-500 font-medium tabular-nums">
                📍 ${form.location} • ${formatShortRange(form.startDate, form.endDate)}
              </div>
            </div>
          `}

        ${activeTab === 'allocation' && canAllocate
          ? html`
              <!-- TAB 2: PER-CLASS LEARNER ALLOCATION EDITOR -->
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <!-- Allocation KPI & Quick Actions Strip -->
                <div className="px-5 py-3 bg-emerald-50/50 border-b border-emerald-200/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200">
                      <span className="text-slate-500">Chỉ tiêu lớp: </span>
                      <strong className="text-slate-900 tabular-nums">${targetLearners} HV</strong>
                    </div>
                    ${isHybrid
                      ? html`
                          <div
                            className=${`px-2.5 py-1.5 rounded-lg border ${
                              isOverVenueCap ? 'bg-red-50 border-red-300' : 'bg-white border-rose-200'
                            }`}
                            title=${venueInfo ? `${venueInfo.venue} — ${venueInfo.detail}` : ''}
                          >
                            <span className="text-slate-500">Trực tiếp: </span>
                            <strong className=${`tabular-nums ${isOverVenueCap ? 'text-red-700' : 'text-[#AE1C3F]'}`}>
                              ${isOverVenueCap ? '⚠️ ' : ''}${directTotal}/${venueInfo?.maxDirect || 100} HV
                            </strong>
                          </div>
                          <div className="px-2.5 py-1.5 rounded-lg bg-white border border-cyan-300">
                            <span className="text-slate-500">Trực tuyến: </span>
                            <strong className="text-cyan-900 tabular-nums">${onlineTotal} HV</strong>
                          </div>
                        `
                      : venueInfo
                      ? html`
                          <div
                            className=${`px-2.5 py-1.5 rounded-lg border ${
                              isOverVenueCap ? 'bg-red-50 border-red-300 text-red-700 font-bold' : 'bg-sky-50/70 border-sky-200 text-sky-900'
                            }`}
                            title=${venueInfo.detail}
                          >
                            🏛️ Sức chứa: <strong className="tabular-nums">${venueInfo.maxDirect} HV</strong>
                          </div>
                        `
                      : null}
                    <div className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200">
                      <span className="text-slate-500">Tổng đã PB: </span>
                      <strong className="text-[#007A33] tabular-nums">${allocatedTotal} HV</strong>
                    </div>
                    ${maxPerUnit === 1 &&
                      html`
                        <div
                          title="Đối tượng chỉ gồm Trưởng đơn vị — mỗi đơn vị chỉ cử tối đa 1 người"
                          className="px-2.5 py-1.5 rounded-lg bg-purple-50 border border-purple-300 text-purple-900 font-bold"
                        >
                          👤 Trưởng ĐV: tối đa 1/ĐV
                        </div>
                      `}
                    <div
                      className=${`px-2.5 py-1.5 rounded-lg border font-bold tabular-nums ${
                        allocatedTotal === targetLearners
                          ? 'bg-emerald-100/80 border-emerald-300 text-[#007A33]'
                          : allocatedTotal > targetLearners
                          ? 'bg-red-50 border-red-200 text-red-700'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      ${allocatedTotal === targetLearners
                        ? '✓ Đủ chỉ tiêu'
                        : allocatedTotal > targetLearners
                        ? `Vượt +${allocatedTotal - targetLearners} HV`
                        : `Còn thiếu ${targetLearners - allocatedTotal} HV`}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick=${() => onExportSingleClass && onExportSingleClass({ ...cls, ...form }, progMeta)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white shadow-xs flex items-center gap-1 transition"
                    >
                      <${Icon.Download} className="w-3.5 h-3.5" />
                      <span>Xuất Excel lớp này</span>
                    </button>
                    <button
                      type="button"
                      onClick=${() => onAutoAllocateClass && onAutoAllocateClass({ ...cls, ...form })}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#007A33] hover:bg-[#006329] text-white shadow-xs transition"
                    >
                      ✨ Tự động gợi ý phân bổ
                    </button>
                    <button
                      type="button"
                      onClick=${handleClearClassAlloc}
                      disabled=${allocatedTotal === 0}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-40 transition"
                    >
                      Xóa hết PB
                    </button>
                  </div>
                </div>

                <!-- Contextual Rule Note + Unit Filters -->
                <div className="px-5 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value=${unitSearch}
                      onInput=${(e) => setUnitSearch(e.target.value)}
                      placeholder="Tìm chi nhánh / mã đơn vị..."
                      className="w-52 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
                    />
                    <select
                      value=${areaFilter}
                      onChange=${(e) => setAreaFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="ALL">Tất cả 6 Khu vực/Nhóm (mọi đơn vị)</option>
                      ${AREA_LIST.map(
                        (a) =>
                          html`<option key=${a} value=${a}>
                            ${strictAreasForLoc && strictAreasForLoc.includes(a) ? `★ ${a} (Khuyến nghị)` : a}
                          </option>`
                      )}
                    </select>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none px-2 py-1 rounded-lg bg-slate-50 border border-slate-200">
                      <input
                        type="checkbox"
                        checked=${onlyRelevantUnits}
                        onChange=${(e) => setOnlyRelevantUnits(e.target.checked)}
                        className="accent-[#007A33]"
                      />
                      <span className="font-semibold text-slate-700">Chỉ hiện ĐV có nhu cầu / đã PB</span>
                    </label>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    ${venueInfo
                      ? html`<span title=${venueInfo.detail}>🏛️ <strong>${venueInfo.venue}</strong> (${venueInfo.detail})</span>`
                      : strictAreasForLoc
                      ? form.location === 'Hà Nội'
                        ? '🔒 Quy tắc HN: Chỉ phân bổ TSC & Chi nhánh địa bàn Hà Nội'
                        : '🔒 Quy tắc TPHCM: Chỉ phân bổ CN TPHCM, VPĐD khu vực miền Nam & TT PDTD tại TPHCM'
                      : ''}
                  </div>
                </div>

                <!-- Unit Allocation Table -->
                <div className="thin-scroll flex-1 overflow-y-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-300 text-[11px] text-slate-600">
                      <tr>
                        <th className="text-left px-3 py-2 font-bold">Đơn vị / Chi nhánh</th>
                        <th className="text-left px-2 py-2 font-bold">Khu vực</th>
                        <th className="text-right px-2 py-2 font-bold tabular-nums">Nhu cầu ĐK</th>
                        <th className="text-right px-2 py-2 font-bold tabular-nums">Đã PB lớp khác</th>
                        <th className="text-right px-2 py-2 font-bold tabular-nums">Còn lại</th>
                        <th className="text-center px-2 py-2 font-bold text-[#007A33]">
                          ${isHybrid ? 'Trực tiếp (≤5)' : 'PB lớp này'}
                        </th>
                        ${isHybrid &&
                          html`<th className="text-center px-2 py-2 font-bold text-cyan-900 bg-cyan-50/70">Trực tuyến (≤20)</th>`}
                        <th className="text-center px-2 py-2 font-bold">Tải tuần này</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      ${filteredUnitsForAlloc.map((u) => {
                        const dem = progMeta?.demands?.[u.id] || 0;
                        const other = usedOtherMap[u.id] || 0;
                        const curD = classAllocMap[u.id] || 0;
                        const curO = isHybrid ? classOnlineMap[u.id] || 0 : 0;
                        const cur = curD + curO;
                        const rem = dem - other - cur;
                        const wkCell = weekLoadMap.get(u.id);
                        const wkDirect = wkCell ? wkCell.directWeekday : 0;
                        const wkTotal = wkCell ? wkCell.total : 0;
                        const isOverload = wkDirect >= 6 || wkTotal >= 15;
                        const inPref = prefAreas.includes(u.area);

                        return html`
                          <tr
                            key=${u.id}
                            className=${`hover:bg-slate-50/90 ${cur > 0 ? 'bg-emerald-50/35' : ''}`}
                          >
                            <td className="px-3 py-1.5 font-semibold text-slate-800">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate">${u.name}</span>
                                ${inPref &&
                                  html`<span className="text-[9.5px] px-1 rounded bg-sky-50 text-sky-700 border border-sky-200 shrink-0">Địa bàn</span>`}
                              </div>
                            </td>
                            <td className="px-2 py-1.5 text-[11px] text-slate-500 whitespace-nowrap">${u.area}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-slate-700 font-medium">${dem || '—'}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">${other || '—'}</td>
                            <td
                              className=${`px-2 py-1.5 text-right tabular-nums font-bold ${
                                rem < 0 ? 'text-red-600' : rem > 0 ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              ${dem > 0 ? rem : '—'}
                            </td>
                            <td className="px-2 py-1 text-center">
                              <input
                                type="number"
                                min="0"
                                max="500"
                                value=${curD || ''}
                                placeholder="0"
                                onInput=${(e) => handleUnitQtyChange(u.id, e.target.value)}
                                title=${maxPerUnit === 1 && cur + other > 1 ? '⚠️ Vượt định mức Trưởng đơn vị (tối đa 1 HV/đơn vị)' : ''}
                                className=${`w-16 px-2 py-1 text-center text-xs font-bold rounded-md border tabular-nums focus:outline-none focus:border-[#007A33] ${
                                  (maxPerUnit === 1 && cur + other > 1) || (isHybrid && curD > 5)
                                    ? 'bg-amber-50 border-amber-400 text-amber-900'
                                    : curD > 0
                                    ? 'bg-emerald-50 border-emerald-400 text-[#007A33]'
                                    : 'bg-white border-slate-300 text-slate-700'
                                }`}
                              />
                            </td>
                            ${isHybrid &&
                              html`
                                <td className="px-2 py-1 text-center bg-cyan-50/25">
                                  <input
                                    type="number"
                                    min="0"
                                    max="500"
                                    value=${curO || ''}
                                    placeholder="0"
                                    onInput=${(e) => handleUnitOnlineQtyChange(u.id, e.target.value)}
                                    title=${maxPerUnit === 1 && cur + other > 1 ? '⚠️ Vượt định mức Trưởng đơn vị (tối đa 1 HV/đơn vị)' : ''}
                                    className=${`w-16 px-2 py-1 text-center text-xs font-bold rounded-md border tabular-nums focus:outline-none focus:border-cyan-700 ${
                                      (maxPerUnit === 1 && cur + other > 1) || curO > 20
                                        ? 'bg-amber-50 border-amber-400 text-amber-900'
                                        : curO > 0
                                        ? 'bg-cyan-50 border-cyan-400 text-cyan-900'
                                        : 'bg-white border-slate-300 text-slate-700'
                                    }`}
                                  />
                                </td>
                              `}
                            <td className="px-2 py-1.5 text-center whitespace-nowrap">
                              ${wkTotal > 0
                                ? html`
                                    <span
                                      title=${`Trực tiếp T2–T6: ${wkDirect} HV | Kết hợp/T7/Trực tuyến: ${wkTotal - wkDirect} HV`}
                                      className=${`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold tabular-nums ${
                                        isOverload
                                          ? 'bg-red-100 text-red-700 border border-red-300'
                                          : 'bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      ${isOverload ? '⚠️' : ''}${wkDirect} TT / ${wkTotal} tổng
                                    </span>
                                  `
                                : html`<span className="text-slate-300">0</span>`}
                            </td>
                          </tr>
                        `;
                      })}
                      ${filteredUnitsForAlloc.length === 0 &&
                        html`
                          <tr>
                            <td colSpan=${isHybrid ? 8 : 7} className="px-4 py-8 text-center text-slate-500">
                              Không có đơn vị nào phù hợp. Hãy bỏ chọn <strong>"Chỉ hiện ĐV có nhu cầu / đã PB"</strong> để chọn từ toàn bộ ${units.filter((u) => u.status === 'active').length} đơn vị.
                            </td>
                          </tr>
                        `}
                    </tbody>
                  </table>
                </div>

                <!-- Footer for Allocation Tab -->
                <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                  <div className="text-[11px] text-slate-500">
                    Thay đổi số phân bổ được cập nhật trực tiếp vào Ma trận tổng thể & Biểu đồ Tải tuần.
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick=${() => setActiveTab('info')}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition"
                    >
                      ← Về Thông tin lớp
                    </button>
                    <button
                      type="button"
                      onClick=${onClose}
                      className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-[#007A33] hover:bg-[#006329] shadow-sm transition"
                    >
                      Hoàn tất
                    </button>
                  </div>
                </div>
              </div>
            `
          : html`
              <!-- TAB 1: SCHEDULE & METADATA FORM -->
              <form onSubmit=${handleSubmit} className="thin-scroll flex-1 overflow-y-auto p-5 space-y-4">
          <!-- Live Conflict / Holiday Warnings -->
          ${overlappingPeers.length > 0 &&
            html`
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                <div className="font-bold flex items-center gap-1.5">
                  <span>⚠️</span>
                  <span>Trùng địa điểm với ${overlappingPeers.length} lớp khác tại ${form.location}:</span>
                </div>
                <ul className="mt-1.5 space-y-0.5 pl-5 list-disc">
                  ${overlappingPeers.slice(0, 5).map(
                    (p) => html`
                      <li key=${p.id}>
                        <strong>${p.code}</strong> (${formatShortRange(p.startDate, p.endDate)}) — ${p.programName}
                      </li>
                    `
                  )}
                </ul>
              </div>
            `}

          ${audienceOverlapPeers.length > 0 &&
            html`
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950">
                <div className="font-bold flex items-center gap-1.5">
                  <span>👥</span>
                  <span>Trùng nhóm đối tượng (${getAudienceStyle(form.section).short}) với ${audienceOverlapPeers.length} lớp khác:</span>
                </div>
                <ul className="mt-1.5 space-y-0.5 pl-5 list-disc">
                  ${audienceOverlapPeers.slice(0, 5).map(
                    (p) => html`
                      <li key=${p.id}>
                        <strong>${p.code}</strong> (${p.location}, ${formatShortRange(p.startDate, p.endDate)}) — ${p.programName}
                      </li>
                    `
                  )}
                </ul>
              </div>
            `}

          ${holidayHit &&
            html`
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
                🗓️ ${holidayHit.isBufferOnly ? 'Vi phạm vùng đệm 2 ngày trước/sau lễ:' : 'Chạm trực tiếp kỳ nghỉ lễ:'} <strong>${holidayHit.name}</strong> (${formatVNDate(holidayHit.start)} – ${formatVNDate(holidayHit.end)}).
              </div>
            `}

          ${sundayHit &&
            html`
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                ⚠️ Khoảng ngày học đang rơi vào <strong>Chủ nhật</strong> (quy tắc: học từ Thứ 2 – Thứ 7, Chủ nhật nghỉ).
              </div>
            `}

          ${diffNote &&
            html`
              <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold">Thay đổi so với bản gốc:</span> ${diffNote}
                </div>
                <button
                  type="button"
                  onClick=${handleRestoreOriginal}
                  className="shrink-0 px-2.5 py-1 rounded-md bg-white border border-sky-300 text-sky-800 hover:bg-sky-100 font-bold text-[11px] transition"
                >
                  Khôi phục gốc
                </button>
              </div>
            `}

          <!-- Primary Schedule Controls (Highlighted Box) -->
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#AE1C3F]">
              Thời gian & Địa điểm triển khai
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Địa điểm tổ chức</label>
                <select
                  value=${form.location}
                  onChange=${(e) => updateField('location', e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F] focus:ring-2 focus:ring-[#AE1C3F]/15"
                >
                  ${locations.map((l) => html`<option key=${l.id} value=${l.id}>${l.id} (${l.region})</option>`)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày bắt đầu</label>
                <input
                  type="date"
                  min="2027-01-01"
                  max="2027-12-31"
                  value=${form.startDate}
                  onInput=${(e) => updateField('startDate', e.target.value)}
                  onChange=${(e) => updateField('startDate', e.target.value)}
                  required
                  className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#AE1C3F]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày kết thúc</label>
                <input
                  type="date"
                  min="2027-01-01"
                  max="2027-12-31"
                  value=${form.endDate}
                  onInput=${(e) => updateField('endDate', e.target.value)}
                  onChange=${(e) => updateField('endDate', e.target.value)}
                  required
                  className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#AE1C3F]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-600 font-medium">Thời lượng (số ngày):</span>
                <input
                  type="number"
                  min="1"
                  max="30"
                  value=${durationDays}
                  onChange=${(e) => handleDurationChange(e.target.value)}
                  className="w-16 px-2 py-1 text-xs font-bold text-center bg-white border border-slate-300 rounded-md tabular-nums"
                />
                <span className="text-slate-400">ngày (Gốc: ${cls.durationLabel || `${durationDays} ngày`})</span>
              </div>
              ${cls.original &&
                html`
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    Lịch gốc: <strong>${cls.original.location}</strong> • ${formatShortRange(cls.original.startDate, cls.original.endDate)}
                  </span>
                `}
            </div>
          </div>

          <!-- Class Metadata -->
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nhóm đối tượng học (Quy định màu thanh lịch)</label>
              <select
                value=${form.section}
                onChange=${(e) => updateField('section', e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              >
                ${AUDIENCE_SECTION_LIST.map((sec) => html`<option key=${sec.key} value=${sec.key}>${sec.label}</option>`)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mã lớp (Nhãn trên thanh)</label>
              <input
                type="text"
                value=${form.code}
                onInput=${(e) => updateField('code', e.target.value)}
                required
                placeholder="VD: LĐ-QTCL/27-01"
                className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phân nhóm kế hoạch (A/B/C/D)</label>
              <select
                value=${form.group}
                onChange=${(e) => updateField('group', e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              >
                ${Object.values(GROUP_META).map((g) => html`<option key=${g.key} value=${g.key}>${g.label} — ${g.desc}</option>`)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Hình thức đào tạo</label>
              <select
                value=${form.mode}
                onChange=${(e) => updateField('mode', e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              >
                <option value="Trực tiếp">Trực tiếp</option>
                <option value="Kết hợp">Kết hợp</option>
                <option value="Trực tuyến">Trực tuyến</option>
                <option value="Kết hợp (Hội thảo chuyên đề)">Kết hợp (Hội thảo chuyên đề)</option>
                <option value="Trực tiếp (Hội nghị chuyên đề)">Trực tiếp (Hội nghị chuyên đề)</option>
              </select>
              ${!isNew &&
                !isOnlineLoc &&
                isHybrid !== wasHybridOrig &&
                html`
                  <div
                    className=${`mt-1 text-[10.5px] font-semibold px-2 py-1 rounded-md border ${
                      isHybrid
                        ? 'bg-cyan-50 border-cyan-200 text-cyan-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    ${isHybrid
                      ? '🌐 Khi lưu: tự động thêm cột học Trực tuyến cho riêng lớp này bên Phân bổ.'
                      : '🏫 Khi lưu: ẩn cột học Trực tuyến của riêng lớp này bên Phân bổ (các lớp khác giữ nguyên).'}
                  </div>
                `}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tên chương trình / Lớp đào tạo</label>
            <input
              type="text"
              value=${form.programName}
              onInput=${(e) => updateField('programName', e.target.value)}
              required
              placeholder="Nhập tên chương trình đào tạo..."
              className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tổ được giao nhiệm vụ</label>
              <select
                value=${form.assignedTeam}
                onChange=${(e) => updateField('assignedTeam', e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-lg text-[#AE1C3F] focus:outline-none focus:border-[#AE1C3F]"
              >
                <option value="Tổ 01">Tổ 01</option>
                <option value="Tổ 02">Tổ 02</option>
                <option value="Tổ 03">Tổ 03</option>
                <option value="Tổ 04">Tổ 04</option>
                <option value="Tổ 05">Tổ 05</option>
                <option value="Tổ 06">Tổ 06</option>
                <option value="Tổ 07">Tổ 07</option>
                <option value="100% Giảng viên Agribank">100% Giảng viên Agribank</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Số học viên dự kiến</label>
              <input
                type="number"
                min="0"
                value=${form.learners}
                onInput=${(e) => updateField('learners', Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#AE1C3F]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Giảng viên / Đơn vị phối hợp</label>
              <input
                type="text"
                value=${form.lecturer}
                onInput=${(e) => updateField('lecturer', e.target.value)}
                placeholder="VD: Mời ngoài / Agribank..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Đối tượng tham gia</label>
            <textarea
              rows="2"
              value=${form.audience}
              onInput=${(e) => updateField('audience', e.target.value)}
              placeholder="Đối tượng tham gia theo Phụ lục I..."
              className="w-full px-3 py-2 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#AE1C3F] rounded-lg text-slate-700 focus:outline-none"
            ></textarea>
          </div>

          ${!isNew &&
            siblingCount > 0 &&
            html`
              <div className="px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 text-[11px] text-sky-900 leading-snug">
                🔄 <strong>Đồng bộ chương trình (${siblingCount + 1} lớp ${form.programCode}):</strong> Khi lưu, thay đổi về <strong>Tên chương trình, Tổ phụ trách, Nhóm đối tượng, Phân nhóm, Giảng viên & Đối tượng</strong> sẽ tự động cập nhật cho tất cả các lớp cùng mã và bảng Phân bổ. Riêng <strong>Hình thức, Địa điểm, Thời gian & Số HV</strong> chỉ áp dụng cho lớp <strong>${form.code}</strong>.
              </div>
            `}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú kế hoạch / Điều phối</label>
            <textarea
              rows="2"
              value=${form.note}
              onInput=${(e) => updateField('note', e.target.value)}
              placeholder="Nhập ghi chú thêm..."
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
            ></textarea>
          </div>

          <!-- Modal Footer Buttons -->
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              ${!isNew &&
                html`
                  <button
                    type="button"
                    onClick=${() => onDuplicate(cls)}
                    className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 flex items-center gap-1.5 transition"
                  >
                    <${Icon.Copy} className="w-3.5 h-3.5" />
                    <span>Nhân bản</span>
                  </button>
                  <button
                    type="button"
                    onClick=${() => onDelete(cls.id)}
                    className="px-3 py-2 rounded-lg text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 flex items-center gap-1.5 transition"
                  >
                    <${Icon.Trash} className="w-3.5 h-3.5" />
                    <span>Xóa lớp</span>
                  </button>
                `}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick=${onClose}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-[#AE1C3F] hover:bg-[#8E1432] shadow-sm transition"
              >
                ${isNew ? 'Thêm vào lịch 2027' : 'Lưu thay đổi'}
              </button>
            </div>
          </div>
        </form>
            `}
      </div>
    </div>
  `;
}
