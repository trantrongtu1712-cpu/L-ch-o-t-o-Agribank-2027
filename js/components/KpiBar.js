// ============================================================================
// KPI SUMMARY CARDS & INTERACTIVE 15-SECTION AUDIENCE COLOR LEGEND
// ============================================================================

import { AUDIENCE_SECTION_LIST } from '../utils/scheduler.js';

const html = window.htm.bind(window.React.createElement);

export function KpiBar({
  kpis,
  visibleCount,
  selectedSection,
  onSelectSection,
  onOpenConflicts,
  onFilterModified,
  onJumpPeakMonth,
}) {
  return html`
    <section className="no-print px-3 sm:px-4 pt-2 pb-1.5 shrink-0">
      <div className="flex lg:grid lg:grid-cols-5 gap-2 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
        <!-- KPI 1: Tổng số lớp -->
        <div className="min-w-[185px] lg:min-w-0 shrink-0 bg-white rounded-xl border border-slate-200/90 px-3 py-2 shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate">
              Tổng số lớp 2027
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5 whitespace-nowrap">
              <span className="text-lg font-extrabold text-slate-900 tabular-nums">${kpis.totalClasses}</span>
              <span className="text-[10.5px] text-slate-500 tabular-nums">(${visibleCount} hiển thị)</span>
            </div>
          </div>
          <div className="text-right text-[10px] leading-tight text-slate-500 tabular-nums shrink-0">
            <div><strong className="text-[#AE1C3F]">${kpis.physicalCount}</strong> trực tiếp/KH <span className="text-cyan-700 font-bold">(${kpis.hybridCount} 🌐)</span></div>
            <div><strong className="text-sky-600">${kpis.onlineCount}</strong> trực tuyến</div>
          </div>
        </div>

        <!-- KPI 2: Địa điểm tổ chức -->
        <div className="min-w-[155px] lg:min-w-0 shrink-0 bg-white rounded-xl border border-slate-200/90 px-3 py-2 shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate">
              Địa điểm tổ chức
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5 whitespace-nowrap">
              <span className="text-lg font-extrabold text-slate-900 tabular-nums">${kpis.activeLocationsCount}</span>
              <span className="text-[10.5px] text-slate-500">/ ${kpis.totalLocationsCount} điểm</span>
            </div>
          </div>
          <div className="w-7 h-7 rounded-lg bg-rose-50 text-[#AE1C3F] flex items-center justify-center text-xs shrink-0">
            📍
          </div>
        </div>

        <!-- KPI 3: Tháng cao điểm -->
        <button
          onClick=${() => onJumpPeakMonth(kpis.peakMonth)}
          title="Bấm để cuộn tới tháng cao điểm nhất"
          className="min-w-[175px] lg:min-w-0 shrink-0 text-left bg-white hover:bg-amber-50/40 rounded-xl border border-slate-200/90 px-3 py-2 shadow-2xs flex items-center justify-between gap-2 transition"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate">
              Tháng cao điểm
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5 whitespace-nowrap">
              <span className="text-lg font-extrabold text-[#AE1C3F] tabular-nums">
                T${String(kpis.peakMonth).padStart(2, '0')}/2027
              </span>
              <span className="text-[10.5px] font-semibold text-slate-600 tabular-nums">
                (${kpis.peakMonthCount} lớp)
              </span>
            </div>
          </div>
          <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center text-xs shrink-0">
            📈
          </div>
        </button>

        <!-- KPI 4: Dual Conflict Card (Địa điểm + Đối tượng) -->
        <div
          className=${`min-w-[215px] lg:min-w-0 shrink-0 rounded-xl border px-3 py-2 shadow-2xs flex items-center justify-between gap-2 ${
            kpis.totalConflictCount > 0
              ? 'bg-red-50/75 border-red-200'
              : 'bg-emerald-50/80 border-emerald-200'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div
              className=${`text-[10px] font-bold uppercase tracking-wider truncate ${
                kpis.totalConflictCount > 0 ? 'text-red-700' : 'text-[#007A33]'
              }`}
            >
              Cảnh báo xung đột
            </div>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <button
                onClick=${() => onOpenConflicts('venue')}
                title="Xem danh sách trùng thời gian & địa điểm"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-red-100 hover:bg-red-200/80 text-red-800 text-[11px] font-extrabold tabular-nums transition"
              >
                <span>⚠️</span>
                <span>${kpis.venueConflictCount} địa điểm</span>
              </button>
              <button
                onClick=${() => onOpenConflicts('audience')}
                title="Xem danh sách trùng thời gian & nhóm đối tượng học"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200/80 text-amber-900 text-[11px] font-extrabold tabular-nums transition"
              >
                <span>👥</span>
                <span>${kpis.audienceConflictCount} đối tượng</span>
              </button>
            </div>
          </div>
        </div>

        <!-- KPI 5: Số lớp đã điều chỉnh -->
        <button
          onClick=${onFilterModified}
          title="Bấm để bật/tắt lọc các lớp đã điều chỉnh"
          className="min-w-[155px] lg:min-w-0 shrink-0 text-left bg-white hover:bg-sky-50/40 rounded-xl border border-slate-200/90 px-3 py-2 shadow-2xs flex items-center justify-between gap-2 transition"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate">
              Đã điều chỉnh
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5 whitespace-nowrap">
              <span className="text-lg font-extrabold text-sky-700 tabular-nums">${kpis.modifiedCount}</span>
              <span className="text-[10.5px] text-slate-500">
                ${kpis.holidayWarningCount > 0 ? `• ${kpis.holidayWarningCount} chạm lễ` : 'so với gốc'}
              </span>
            </div>
          </div>
          <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center text-xs shrink-0">
            ✏️
          </div>
        </button>
      </div>

      <!-- Interactive Audience Group Color Legend (Single-row swipeable on mobile, wrapped on desktop) -->
      <div className="mt-1.5 flex items-center justify-between gap-2 bg-white/80 border border-slate-200/70 rounded-lg px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 flex-nowrap lg:flex-wrap overflow-x-auto no-scrollbar flex-1 min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-0.5 shrink-0">
            Màu đối tượng:
          </span>
          ${AUDIENCE_SECTION_LIST.map((sec) => {
            const active = selectedSection === sec.key;
            return html`
              <button
                key=${sec.key}
                onClick=${() => onSelectSection(active ? 'ALL' : sec.key)}
                title=${`${sec.label} (Bấm để lọc nhanh nhóm này)`}
                className=${`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold transition border ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : selectedSection !== 'ALL'
                    ? 'bg-white text-slate-400 border-slate-200/70 opacity-60 hover:opacity-100'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                <span
                  style=${{ backgroundColor: sec.bg }}
                  className="w-2.5 h-2.5 rounded-xs shrink-0 inline-block"
                ></span>
                <span className="whitespace-nowrap">${sec.key}. ${sec.short}</span>
              </button>
            `;
          })}
        </div>

        <div className="hidden xl:flex items-center gap-2.5 text-[10.5px] text-slate-600 shrink-0 pl-2 border-l border-slate-200">
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-bold text-cyan-800" title="Lớp Kết hợp: Trực tiếp + Trực tuyến toàn quốc">
            <span className="px-1 py-0.2 rounded bg-cyan-300 text-slate-950 text-[8.5px] font-extrabold">🌐KH</span>
            <span>Kết hợp (toàn quốc)</span>
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-xs holiday-band border border-amber-400 inline-block"></span>
            <span>Nghỉ lễ</span>
          </span>
          <span className="inline-flex items-center gap-0.5 text-red-700 font-bold whitespace-nowrap">
            <span>⚠️</span><span>Trùng điểm</span>
          </span>
          <span className="inline-flex items-center gap-0.5 text-amber-800 font-bold whitespace-nowrap">
            <span>👥</span><span>Trùng ĐT</span>
          </span>
        </div>
      </div>
    </section>
  `;
}
