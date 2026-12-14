// ============================================================================
// QUICK FILTER TOOLBAR, THRESHOLD CONTROL & PROGRESSIVE WEEKLY->DAILY ZOOM
// ============================================================================

import { Icon } from './Icons.js';
import { AUDIENCE_SECTION_LIST, GROUP_META } from '../utils/scheduler.js';
import { ZOOM_PRESETS } from './TimelineMatrix.js';

const { useState } = window.React;
const html = window.htm.bind(window.React.createElement);

export function FilterBar({
  filters,
  onChangeFilters,
  onClearFilters,
  locations,
  defaultThreshold,
  onChangeDefaultThreshold,
  zoomKey,
  onChangeZoom,
  onScrollToMonth,
}) {
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const activeFilterCount = [
    filters.period !== 'ALL',
    filters.location !== 'ALL',
    filters.section !== 'ALL',
    filters.team !== 'ALL',
    filters.group !== 'ALL',
    filters.mode !== 'ALL',
    filters.onlyConflictLocations,
    filters.onlyAudienceConflicts,
    filters.onlyHybrid,
    filters.onlyNew2027,
    filters.onlyModified,
  ].filter(Boolean).length;

  const hasActiveFilter = Boolean(filters.search) || activeFilterCount > 0;

  const setF = (patch) => onChangeFilters({ ...filters, ...patch });

  return html`
    <section className="no-print px-3 sm:px-4 pb-2 shrink-0">
      <div className="bg-white rounded-xl border border-slate-200/90 px-2.5 sm:px-3 py-1.5 shadow-2xs flex flex-wrap items-center gap-1.5">
        <!-- Search box -->
        <div className="relative flex-1 min-w-[140px] sm:min-w-[180px] sm:max-w-[240px]">
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
            <${Icon.Search} className="w-3.5 h-3.5" />
          </span>
          <input
            type="text"
            value=${filters.search}
            onInput=${(e) => setF({ search: e.target.value })}
            placeholder="Tìm mã lớp, tên..."
            className="w-full pl-8 pr-6 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#AE1C3F] focus:ring-2 focus:ring-[#AE1C3F]/15 transition"
          />
          ${filters.search &&
            html`
              <button
                onClick=${() => setF({ search: '' })}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <${Icon.X} className="w-3.5 h-3.5" />
              </button>
            `}
        </div>

        <!-- Mobile Filter Expand Button -->
        <button
          onClick=${() => setMobileFiltersOpen((v) => !v)}
          className=${`md:hidden px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 transition ${
            mobileFiltersOpen || activeFilterCount > 0
              ? 'bg-rose-50 text-[#AE1C3F] border-[#AE1C3F]/40'
              : 'bg-slate-50 text-slate-700 border-slate-200'
          }`}
        >
          <${Icon.Sliders} className="w-3.5 h-3.5" />
          <span>Lọc${activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>

        <!-- Collapsible Filters Container on Mobile, Always Inline on Desktop -->
        <div className=${`${mobileFiltersOpen ? 'flex' : 'hidden'} md:flex flex-wrap items-center gap-1.5 w-full md:w-auto`}>

        <!-- Month / Quarter Filter -->
        <select
          value=${filters.period}
          onChange=${(e) => {
            const v = e.target.value;
            setF({ period: v });
            if (v.startsWith('M')) onScrollToMonth(Number(v.slice(1)));
            else if (v.startsWith('Q')) onScrollToMonth((Number(v.slice(1)) - 1) * 3 + 1);
          }}
          className="px-2 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
        >
          <option value="ALL">Cả năm 2027</option>
          <optgroup label="Theo Quý">
            <option value="Q1">Quý I (T1 – T3)</option>
            <option value="Q2">Quý II (T4 – T6)</option>
            <option value="Q3">Quý III (T7 – T9)</option>
            <option value="Q4">Quý IV (T10 – T12)</option>
          </optgroup>
          <optgroup label="Theo Tháng">
            ${Array.from({ length: 12 }, (_, i) => i + 1).map(
              (m) => html`<option key=${m} value=${`M${m}`}>Tháng ${String(m).padStart(2, '0')}/2027</option>`
            )}
          </optgroup>
        </select>

        <!-- Location Filter -->
        <select
          value=${filters.location}
          onChange=${(e) => setF({ location: e.target.value })}
          className="px-2 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
        >
          <option value="ALL">Tất cả địa điểm (${locations.length})</option>
          ${locations.map((loc) => html`<option key=${loc.id} value=${loc.id}>${loc.id}</option>`)}
        </select>

        <!-- Audience Section Filter (I..XV) -->
        <select
          value=${filters.section}
          onChange=${(e) => setF({ section: e.target.value })}
          className="px-2 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F] max-w-[185px]"
        >
          <option value="ALL">Mọi đối tượng (I–XVII)</option>
          ${AUDIENCE_SECTION_LIST.map((sec) => html`<option key=${sec.key} value=${sec.key}>${sec.label}</option>`)}
        </select>

        <!-- Assigned Team Filter (Tổ 01–07 / 100% GV Agribank) -->
        <select
          value=${filters.team}
          onChange=${(e) => setF({ team: e.target.value })}
          className="px-2 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
        >
          <option value="ALL">Mọi Tổ phụ trách</option>
          <option value="Tổ 01">Tổ 01</option>
          <option value="Tổ 02">Tổ 02</option>
          <option value="Tổ 03">Tổ 03</option>
          <option value="Tổ 04">Tổ 04</option>
          <option value="Tổ 05">Tổ 05</option>
          <option value="Tổ 06">Tổ 06</option>
          <option value="Tổ 07">Tổ 07</option>
          <option value="100% Giảng viên Agribank">100% GV Agribank</option>
        </select>

        <!-- Group A/B/C/D Filter -->
        <select
          value=${filters.group}
          onChange=${(e) => setF({ group: e.target.value })}
          className="px-2 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
        >
          <option value="ALL">Nhóm A/B/C/D</option>
          ${Object.values(GROUP_META).map((g) => html`<option key=${g.key} value=${g.key}>${g.label}</option>`)}
        </select>

        <!-- Toggle Switches -->
        <label
          className=${`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer border transition select-none ${
            filters.onlyConflictLocations
              ? 'bg-red-50 text-red-700 border-red-300'
              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <input
            type="checkbox"
            checked=${filters.onlyConflictLocations}
            onChange=${(e) => setF({ onlyConflictLocations: e.target.checked })}
            className="accent-red-600 rounded"
          />
          <span>⚠️ Trùng điểm</span>
        </label>

        <label
          className=${`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer border transition select-none ${
            filters.onlyAudienceConflicts
              ? 'bg-amber-50 text-amber-900 border-amber-400'
              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <input
            type="checkbox"
            checked=${filters.onlyAudienceConflicts}
            onChange=${(e) => setF({ onlyAudienceConflicts: e.target.checked })}
            className="accent-amber-600 rounded"
          />
          <span>👥 Trùng đối tượng</span>
        </label>

        <label
          className=${`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer border transition select-none ${
            filters.onlyHybrid
              ? 'bg-cyan-50 text-cyan-900 border-cyan-400'
              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
          title="Chỉ hiển thị các lớp hình thức Kết hợp (Trực tiếp + Trực tuyến toàn quốc)"
        >
          <input
            type="checkbox"
            checked=${filters.onlyHybrid}
            onChange=${(e) => setF({ onlyHybrid: e.target.checked })}
            className="accent-cyan-600 rounded"
          />
          <span>🌐 Kết hợp</span>
        </label>

        <label
          className=${`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer border transition select-none ${
            filters.onlyNew2027
              ? 'bg-violet-50 text-violet-800 border-violet-300'
              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
          title="Chỉ hiển thị các Chương trình mới hoàn toàn năm 2027"
        >
          <input
            type="checkbox"
            checked=${filters.onlyNew2027}
            onChange=${(e) => setF({ onlyNew2027: e.target.checked })}
            className="accent-violet-600 rounded"
          />
          <span>✨ Mới 2027</span>
        </label>

        <label
          className=${`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer border transition select-none ${
            filters.onlyModified
              ? 'bg-sky-50 text-sky-700 border-sky-300'
              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <input
            type="checkbox"
            checked=${filters.onlyModified}
            onChange=${(e) => setF({ onlyModified: e.target.checked })}
            className="accent-sky-600 rounded"
          />
          <span>Đã sửa</span>
        </label>

        <label
          className=${`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer border transition select-none ${
            filters.showOnline
              ? 'bg-emerald-50 text-[#007A33] border-emerald-300'
              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
          }`}
          title="Bật/tắt hàng lớp Trực tuyến / E-learning"
        >
          <input
            type="checkbox"
            checked=${filters.showOnline}
            onChange=${(e) => setF({ showOnline: e.target.checked })}
            className="accent-[#007A33] rounded"
          />
          <span>Trực tuyến</span>
        </label>

        ${hasActiveFilter &&
          html`
            <button
              onClick=${onClearFilters}
              className="px-2 py-1.5 text-xs font-bold text-[#AE1C3F] hover:bg-rose-50 rounded-lg transition"
            >
              Xóa lọc
            </button>
          `}
        </div>

        <!-- Right side: Zoom Presets (Weekly -> Daily!) -->
        <div className="ml-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
          <div
            className="shrink-0 flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11.5px] whitespace-nowrap"
            title="Ngưỡng mặc định số lớp cùng ngày tại 1 địa điểm"
          >
            <span className="text-slate-500 font-medium">Ngưỡng:</span>
            <select
              value=${defaultThreshold}
              onChange=${(e) => onChangeDefaultThreshold(Number(e.target.value))}
              className="bg-transparent font-bold text-[#AE1C3F] focus:outline-none cursor-pointer whitespace-nowrap"
            >
              <option value=${2}>≥ 2 lớp</option>
              <option value=${3}>≥ 3 lớp</option>
              <option value=${4}>≥ 4 lớp</option>
            </select>
          </div>

          <div
            className="shrink-0 flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200"
            title="Phóng to sang 'Theo ngày' hoặc 'Chi tiết ngày' để xem lịch từng ngày cụ thể"
          >
            ${Object.values(ZOOM_PRESETS).map(
              (zp) => html`
                <button
                  key=${zp.key}
                  onClick=${() => onChangeZoom(zp.key)}
                  className=${`px-2 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap ${
                    zoomKey === zp.key
                      ? 'bg-[#AE1C3F] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ${zp.label}
                </button>
              `
            )}
          </div>
        </div>
      </div>
    </section>
  `;
}
