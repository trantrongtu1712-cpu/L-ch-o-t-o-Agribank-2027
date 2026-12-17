// ============================================================================
// TAB 3: WEEKLY UNIT LOAD HEATMAP & OVERLOAD INSPECTOR
// Ensures NO branch/unit is overloaded in the same week (separating Weekday Direct
// from Hybrid online-bridge & Saturday classes!)
// ============================================================================

import { Icon } from './Icons.js';
import { formatShortRange } from '../utils/dateUtils.js';
import { AREA_LIST, computeUnitWeeklyLoad } from '../utils/allocationUtils.js';

const { useState, useMemo } = window.React;
const html = window.htm.bind(window.React.createElement);

export function UnitLoadView({
  units,
  classes,
  locations,
  allocations,
  onlineAllocations = {},
  onOpenClassAllocation,
  onJumpToClassOnGantt,
}) {
  const [directLimit, setDirectLimit] = useState(6);
  const [totalLimit, setTotalLimit] = useState(15);
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [unitSearch, setUnitSearch] = useState('');
  const [onlyOverloadedUnits, setOnlyOverloadedUnits] = useState(false);
  const [selectedCell, setSelectedCell] = useState(null);

  const report = useMemo(
    () =>
      computeUnitWeeklyLoad(
        classes,
        locations,
        units,
        allocations,
        { directLimit, totalLimit },
        onlineAllocations
      ),
    [classes, locations, units, allocations, onlineAllocations, directLimit, totalLimit]
  );

  const overloadedUnitIds = useMemo(
    () => new Set(report.overloads.map((o) => o.unitId)),
    [report]
  );

  const visibleUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return units
      .filter((u) => {
        if (u.status !== 'active') return false;
        if (areaFilter !== 'ALL' && u.area !== areaFilter) return false;
        if (onlyOverloadedUnits && !overloadedUnitIds.has(u.id)) return false;
        if (q && !`${u.name} ${u.code} ${u.area}`.toLowerCase().includes(q)) return false;
        return (report.unitTotalYear.get(u.id) || 0) > 0;
      })
      .sort((a, b) => (report.unitMaxDirect.get(b.id) || 0) - (report.unitMaxDirect.get(a.id) || 0));
  }, [units, areaFilter, onlyOverloadedUnits, overloadedUnitIds, unitSearch, report]);

  return html`
    <div className="flex-1 min-h-0 flex flex-col px-3 sm:px-4 pt-2 pb-3 gap-2 overflow-hidden">
      <!-- Controls & Overload Summary -->
      <div className="bg-white rounded-xl border border-slate-200/90 px-3 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value=${unitSearch}
            onInput=${(e) => setUnitSearch(e.target.value)}
            placeholder="Tìm đơn vị..."
            className="w-44 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
          />
          <select
            value=${areaFilter}
            onChange=${(e) => setAreaFilter(e.target.value)}
            className="px-2 py-1.5 font-medium bg-slate-50 border border-slate-200 rounded-lg"
          >
            <option value="ALL">Tất cả 6 Khu vực/Nhóm</option>
            ${AREA_LIST.map((a) => html`<option key=${a} value=${a}>${a}</option>`)}
          </select>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-800 font-bold cursor-pointer select-none">
            <input
              type="checkbox"
              checked=${onlyOverloadedUnits}
              onChange=${(e) => setOnlyOverloadedUnits(e.target.checked)}
              className="accent-red-600"
            />
            <span>Chỉ đơn vị vượt ngưỡng (${overloadedUnitIds.size})</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
            <span className="text-slate-600 font-medium">Ngưỡng Trực tiếp T2–T6:</span>
            <select
              value=${directLimit}
              onChange=${(e) => setDirectLimit(Number(e.target.value))}
              className="bg-transparent font-extrabold text-[#AE1C3F] focus:outline-none"
            >
              <option value=${4}>≥ 4 HV/tuần</option>
              <option value=${6}>≥ 6 HV/tuần</option>
              <option value=${8}>≥ 8 HV/tuần</option>
              <option value=${10}>≥ 10 HV/tuần</option>
            </select>
          </div>
          <div className="flex items-center gap-1 bg-cyan-50 border border-cyan-200 rounded-lg px-2 py-1">
            <span className="text-slate-600 font-medium">Ngưỡng Tổng (gồm 🌐KH & T7):</span>
            <select
              value=${totalLimit}
              onChange=${(e) => setTotalLimit(Number(e.target.value))}
              className="bg-transparent font-extrabold text-cyan-900 focus:outline-none"
            >
              <option value=${10}>≥ 10 HV/tuần</option>
              <option value=${15}>≥ 15 HV/tuần</option>
              <option value=${20}>≥ 20 HV/tuần</option>
              <option value=${30}>≥ 30 HV/tuần</option>
            </select>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-slate-700 tabular-nums">
            ${report.overloads.length} ô vượt ngưỡng
          </span>
        </div>
      </div>

      <!-- Main Split: Heatmap Table + Inspector Drawer -->
      <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
        <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col">
          <div className="timeline-scroll flex-1 overflow-auto">
            <table className="border-collapse text-xs w-max min-w-full">
              <thead className="sticky top-0 z-30 bg-slate-50 border-b border-slate-300 sticky-top-shadow">
                <tr>
                  <th className="sticky left-0 z-40 bg-slate-50 border-r border-slate-300 sticky-left-shadow px-3 py-2 text-left min-w-[230px]">
                    <div className="text-[11px] font-extrabold uppercase text-[#AE1C3F]">
                      Đơn vị (${visibleUnits.length})
                    </div>
                    <div className="text-[10px] text-slate-500 font-normal">Sắp xếp theo đỉnh tải T2–T6 cao nhất</div>
                  </th>
                  <th className="border-r border-slate-300 px-2 py-2 text-center min-w-[68px] text-[10.5px] font-bold text-slate-600">
                    Đỉnh tuần
                  </th>
                  <th className="border-r-2 border-slate-300 px-2 py-2 text-center min-w-[68px] text-[10.5px] font-bold text-slate-600">
                    Cả năm
                  </th>
                  ${report.weeks.map((wk) => html`
                    <th key=${wk.key} className="border-r border-slate-200 px-1.5 py-1.5 text-center min-w-[66px]">
                      <div className="text-[10px] font-extrabold text-slate-700">${wk.key.slice(5)}</div>
                      <div className="text-[9px] text-slate-500 font-normal tabular-nums">${wk.label}</div>
                    </th>
                  `)}
                </tr>
              </thead>
              <tbody>
                ${visibleUnits.map((u, idx) => {
                  const maxD = report.unitMaxDirect.get(u.id) || 0;
                  const totY = report.unitTotalYear.get(u.id) || 0;
                  return html`
                    <tr key=${u.id} className=${`border-b border-slate-100 ${idx % 2 === 1 ? 'bg-slate-50/35' : 'bg-white'}`}>
                      <td className="sticky left-0 z-20 bg-inherit border-r border-slate-300 sticky-left-shadow px-3 py-1.5">
                        <div className="font-bold text-slate-800 truncate max-w-[220px]" title=${u.name}>${u.name}</div>
                        <div className="text-[10px] text-slate-500">${u.area}</div>
                      </td>
                      <td className=${`border-r border-slate-200 px-2 py-1 text-center font-extrabold tabular-nums ${maxD >= directLimit ? 'text-red-700 bg-red-50' : 'text-slate-700'}`}>
                        ${maxD}
                      </td>
                      <td className="border-r-2 border-slate-300 px-2 py-1 text-center font-bold text-slate-600 tabular-nums">
                        ${totY}
                      </td>
                      ${report.weeks.map((wk) => {
                        const cell = report.cellMap.get(`${u.id}|${wk.key}`);
                        if (!cell) {
                          return html`<td key=${wk.key} className="border-r border-slate-100 text-center text-slate-200">·</td>`;
                        }
                        const isOverD = cell.directWeekday >= directLimit;
                        const isOverT = cell.total >= totalLimit;
                        const isSel = selectedCell && selectedCell.unitId === u.id && selectedCell.weekKey === wk.key;
                        const cellStyle = isOverD
                          ? 'bg-red-600 text-white font-extrabold'
                          : isOverT
                          ? 'bg-amber-400 text-amber-950 font-extrabold'
                          : cell.directWeekday >= Math.max(2, directLimit - 2)
                          ? 'bg-amber-100 text-amber-900 font-bold'
                          : cell.hybridOrSat > 0 && cell.directWeekday === 0
                          ? 'bg-cyan-100 text-cyan-900 font-bold'
                          : 'bg-emerald-50 text-[#007A33] font-semibold';
                        return html`
                          <td
                            key=${wk.key}
                            onClick=${() => setSelectedCell({ ...cell, unit: u, week: wk })}
                            title=${`${u.name} (${wk.label}): ${cell.directWeekday} trực tiếp T2-T6 + ${cell.hybridOrSat} Kết hợp/T7`}
                            className=${`border-r border-slate-100 px-1 py-1 text-center cursor-pointer tabular-nums transition hover:brightness-95 ${cellStyle} ${
                              isSel ? 'ring-2 ring-inset ring-slate-900' : ''
                            }`}
                          >
                            <div>${cell.total}</div>
                            ${cell.hybridOrSat > 0 &&
                              html`<div className="text-[8.5px] opacity-85 leading-none">${cell.directWeekday}+${cell.hybridOrSat}🌐</div>`}
                          </td>
                        `;
                      })}
                    </tr>
                  `;
                })}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Right Detail Inspector -->
        <aside className="hidden lg:flex w-[340px] shrink-0 bg-white rounded-xl border border-slate-200/90 shadow-sm flex-col overflow-hidden">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
            <h3 className="font-display font-bold text-xs text-slate-900">
              ${selectedCell ? `📍 ${selectedCell.unit.name}` : 'Chi tiết tải đơn vị theo tuần'}
            </h3>
            <div className="text-[11px] text-slate-500 mt-0.5">
              ${selectedCell
                ? `Tuần ${selectedCell.week.label} • ${selectedCell.total} HV (${selectedCell.directWeekday} trực tiếp T2–T6, ${selectedCell.hybridOrSat} Kết hợp/T7)`
                : 'Bấm vào bất kỳ ô số nào bên trái để xem danh sách lớp cử đi học trong tuần đó'}
            </div>
          </div>

          <div className="thin-scroll flex-1 overflow-y-auto p-3 space-y-2">
            ${selectedCell
              ? selectedCell.items.map(({ cls, qty, directQty, onlineQty, isHybrid, hasSat }) => html`
                  <div key=${cls.id} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[#AE1C3F]">${cls.code}</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#007A33] font-extrabold tabular-nums">
                        ${isHybrid && (onlineQty || 0) > 0
                          ? `${directQty || 0} TT + ${onlineQty || 0} OL`
                          : `${qty} HV`}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-800 leading-snug">${cls.programName}</div>
                    <div className="text-[11px] text-slate-600 flex items-center justify-between">
                      <span>📍 ${cls.location} • ${formatShortRange(cls.startDate, cls.endDate)}</span>
                      <span className="font-bold text-cyan-800">
                        ${isHybrid ? '🌐 Kết hợp' : hasSat ? '📅 Có T7' : 'Trực tiếp'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        onClick=${() => onOpenClassAllocation(cls)}
                        className="flex-1 py-1 rounded-md bg-white border border-slate-300 hover:border-[#AE1C3F] text-slate-700 hover:text-[#AE1C3F] font-bold text-[11px] transition"
                      >
                        Sửa phân bổ lớp
                      </button>
                      <button
                        onClick=${() => onJumpToClassOnGantt(cls)}
                        className="flex-1 py-1 rounded-md bg-[#AE1C3F]/10 hover:bg-[#AE1C3F]/20 text-[#AE1C3F] font-bold text-[11px] transition"
                      >
                        Xem trên Gantt →
                      </button>
                    </div>
                  </div>
                `)
              : report.overloads.slice(0, 12).map((ov, i) => html`
                  <div
                    key=${`${ov.unitId}-${ov.weekKey}`}
                    onClick=${() => setSelectedCell(ov)}
                    className="cursor-pointer p-2.5 rounded-xl border border-red-200 bg-red-50/40 hover:bg-red-50 transition text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 truncate">#${i + 1} ${ov.unit.name}</span>
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-extrabold tabular-nums">
                        ${ov.total} HV
                      </span>
                    </div>
                    <div className="text-[11px] text-red-700 font-semibold mt-0.5 tabular-nums">
                      Tuần ${ov.week.label} • ${ov.directWeekday} trực tiếp T2–T6, ${ov.hybridOrSat} 🌐/T7 (${ov.items.length} lớp)
                    </div>
                  </div>
                `)}
          </div>
        </aside>
      </div>
    </div>
  `;
}
