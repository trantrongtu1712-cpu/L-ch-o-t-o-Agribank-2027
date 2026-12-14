// ============================================================================
// DUAL CONFLICT ALERT PANEL (VENUE CONFLICTS + AUDIENCE CONFLICTS + SETTINGS)
// ============================================================================

import { Icon } from './Icons.js';
import { formatShortRange, formatVNDate } from '../utils/dateUtils.js';
import { AUDIENCE_SECTION_LIST, getAudienceStyle } from '../utils/scheduler.js';

const { useState } = window.React;
const html = window.htm.bind(window.React.createElement);

export function ConflictPanel({
  isOpen,
  activeTab,
  onChangeTab,
  onClose,
  conflictReport,
  locations,
  defaultThreshold,
  locationThresholds,
  onChangeLocationThreshold,
  onResetLocationThresholds,
  audienceThreshold,
  onChangeAudienceThreshold,
  includeOnlineInAudience,
  onToggleIncludeOnlineInAudience,
  disabledAudienceSections,
  onToggleAudienceSection,
  onJumpToConflict,
  onEditClass,
}) {
  const [locFilter, setLocFilter] = useState('ALL');
  const [secFilter, setSecFilter] = useState('ALL');

  if (!isOpen) return null;

  const venueClusters = conflictReport.venueClusters || [];
  const audienceClusters = conflictReport.audienceClusters || [];
  const totalConflicts = venueClusters.length + audienceClusters.length;

  const filteredVenue =
    locFilter === 'ALL' ? venueClusters : venueClusters.filter((c) => c.location === locFilter);
  const filteredAudience =
    secFilter === 'ALL' ? audienceClusters : audienceClusters.filter((c) => c.section === secFilter);

  const conflictLocs = Array.from(new Set(venueClusters.map((c) => c.location)));
  const conflictSecs = Array.from(new Set(audienceClusters.map((c) => c.section)));
  const physicalLocations = locations.filter((l) => !l.isOnline);

  return html`
    <div className="no-print fixed inset-0 z-[115] bg-slate-900/45 backdrop-blur-[1px] flex justify-end lg:static lg:inset-auto lg:z-auto lg:bg-transparent lg:backdrop-blur-none">
      <!-- Tap backdrop to close on mobile -->
      <div onClick=${onClose} className="flex-1 lg:hidden"></div>
      <aside className="w-[min(360px,90vw)] lg:w-[320px] xl:w-[355px] h-full shrink-0 bg-white border-l lg:border border-slate-200/90 lg:rounded-xl shadow-2xl lg:shadow-sm flex flex-col overflow-hidden">
      <!-- Header -->
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-red-50 via-amber-50/40 to-white border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className=${`w-7 h-7 rounded-lg flex items-center justify-center text-sm shrink-0 ${
              totalConflicts > 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-[#007A33]'
            }`}
          >
            ${totalConflicts > 0 ? '⚠️' : '✅'}
          </span>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-[13px] text-slate-900 truncate">
              Cảnh báo xung đột (${totalConflicts})
            </h2>
            <div className="text-[10.5px] text-slate-500 truncate">
              Bấm thẻ để cuộn mượt tới các lớp bị trùng
            </div>
          </div>
        </div>
        <button
          onClick=${onClose}
          title="Đóng bảng cảnh báo"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
        >
          <${Icon.X} className="w-4 h-4" />
        </button>
      </div>

      <!-- 3 Tabs: Venue | Audience | Settings -->
      <div className="flex border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold">
        <button
          onClick=${() => onChangeTab('venue')}
          className=${`flex-1 py-2 px-1.5 transition border-b-2 whitespace-nowrap ${
            activeTab === 'venue'
              ? 'border-[#AE1C3F] text-[#AE1C3F] bg-white'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          ⚠️ Địa điểm (${venueClusters.length})
        </button>
        <button
          onClick=${() => onChangeTab('audience')}
          className=${`flex-1 py-2 px-1.5 transition border-b-2 whitespace-nowrap ${
            activeTab === 'audience'
              ? 'border-amber-600 text-amber-800 bg-white'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          👥 Đối tượng (${audienceClusters.length})
        </button>
        <button
          onClick=${() => onChangeTab('settings')}
          className=${`py-2 px-2.5 transition border-b-2 flex items-center justify-center gap-1 whitespace-nowrap ${
            activeTab === 'settings'
              ? 'border-[#AE1C3F] text-[#AE1C3F] bg-white'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
          title="Cấu hình ngưỡng cảnh báo địa điểm & đối tượng"
        >
          <${Icon.Sliders} className="w-3.5 h-3.5" />
        </button>
      </div>

      <!-- TAB 1: VENUE CONFLICTS -->
      ${activeTab === 'venue' &&
        html`
          ${conflictLocs.length > 1 &&
            html`
              <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/40 flex items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-500 shrink-0">Lọc điểm:</span>
                <select
                  value=${locFilter}
                  onChange=${(e) => setLocFilter(e.target.value)}
                  className="flex-1 text-xs bg-white border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:border-[#AE1C3F]"
                >
                  <option value="ALL">Tất cả địa điểm trùng (${venueClusters.length})</option>
                  ${conflictLocs.map((loc) => {
                    const cnt = venueClusters.filter((c) => c.location === loc).length;
                    return html`<option key=${loc} value=${loc}>${loc} (${cnt} xung đột)</option>`;
                  })}
                </select>
              </div>
            `}

          <div className="thin-scroll flex-1 overflow-y-auto p-2.5 space-y-2">
            ${filteredVenue.length === 0
              ? html`
                  <div className="py-12 px-4 text-center">
                    <div className="w-12 h-12 rounded-full bg-emerald-50 text-[#007A33] flex items-center justify-center mx-auto text-2xl">
                      ✅
                    </div>
                    <div className="font-bold text-slate-800 text-sm mt-3">Không còn trùng địa điểm!</div>
                    <div className="text-xs text-slate-500 mt-1">
                      Tất cả địa điểm đều đáp ứng ngưỡng phòng học hiện tại.
                    </div>
                  </div>
                `
              : filteredVenue.map((cl, idx) => html`
                  <div
                    key=${cl.id}
                    onClick=${() => onJumpToConflict(cl)}
                    className="group cursor-pointer rounded-xl border border-red-200/90 bg-white hover:bg-red-50/40 hover:border-red-400 p-2.5 transition shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-slate-400 tabular-nums">#${idx + 1}</span>
                          <span className="font-bold text-[12.5px] text-slate-900 truncate">📍 ${cl.location}</span>
                        </div>
                        <div className="text-[11px] font-semibold text-red-700 mt-0.5 tabular-nums">
                          📅 ${formatVNDate(cl.startDate)}${cl.startDate !== cl.endDate ? ` – ${formatVNDate(cl.endDate)}` : ''}
                        </div>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-red-100 text-red-700 border border-red-200 tabular-nums">
                        ${cl.reason === 'gap' ? `Cách ${cl.gapEmptyDays} ngày (<2)` : `${cl.maxOverlap} lớp`}
                      </span>
                    </div>

                    <div className="mt-2 space-y-1">
                      ${cl.classes.map((cls) => {
                        const aud = getAudienceStyle(cls.section);
                        return html`
                          <div
                            key=${cls.id}
                            onClick=${(e) => {
                              e.stopPropagation();
                              onEditClass(cls);
                            }}
                            title=${`Bấm để sửa trực tiếp: ${cls.programName} (${aud.label})`}
                            className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-md bg-slate-50 hover:bg-white border border-slate-200/80 text-[11px] transition"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span style=${{ backgroundColor: aud.bg }} className="w-2.5 h-2.5 rounded-xs shrink-0"></span>
                              <span className="font-bold text-slate-800 shrink-0">${cls.code}</span>
                              <span className="text-slate-500 truncate">${cls.programName}</span>
                            </div>
                            <span className="text-[10px] font-semibold text-slate-500 tabular-nums shrink-0">
                              ${formatShortRange(cls.startDate, cls.endDate)}
                            </span>
                          </div>
                        `;
                      })}
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 group-hover:text-[#AE1C3F] font-medium">
                      <span>Ngưỡng: ≥ ${cl.threshold} lớp</span>
                      <span>Cuộn tới vị trí →</span>
                    </div>
                  </div>
                `)}
          </div>
        `}

      <!-- TAB 2: AUDIENCE CONFLICTS (TRÙNG NHÓM ĐỐI TƯỢNG HỌC) -->
      ${activeTab === 'audience' &&
        html`
          ${conflictSecs.length > 1 &&
            html`
              <div className="px-3 py-2 border-b border-slate-100 bg-amber-50/40 flex items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-600 shrink-0">Nhóm ĐT:</span>
                <select
                  value=${secFilter}
                  onChange=${(e) => setSecFilter(e.target.value)}
                  className="flex-1 text-xs bg-white border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:border-amber-600"
                >
                  <option value="ALL">Tất cả nhóm đối tượng trùng (${audienceClusters.length})</option>
                  ${conflictSecs.map((sec) => {
                    const st = getAudienceStyle(sec);
                    const cnt = audienceClusters.filter((c) => c.section === sec).length;
                    return html`<option key=${sec} value=${sec}>${sec}. ${st.short} (${cnt})</option>`;
                  })}
                </select>
              </div>
            `}

          <div className="thin-scroll flex-1 overflow-y-auto p-2.5 space-y-2">
            ${filteredAudience.length === 0
              ? html`
                  <div className="py-12 px-4 text-center">
                    <div className="w-12 h-12 rounded-full bg-emerald-50 text-[#007A33] flex items-center justify-center mx-auto text-2xl">
                      ✅
                    </div>
                    <div className="font-bold text-slate-800 text-sm mt-3">Không có trùng đối tượng học!</div>
                    <div className="text-xs text-slate-500 mt-1">
                      Các lớp cùng nhóm đối tượng không bị chồng chéo thời gian.
                    </div>
                  </div>
                `
              : filteredAudience.map((cl, idx) => html`
                  <div
                    key=${cl.id}
                    onClick=${() => onJumpToConflict(cl)}
                    className="group cursor-pointer rounded-xl border border-amber-300/90 bg-white hover:bg-amber-50/50 hover:border-amber-500 p-2.5 transition shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-slate-400 tabular-nums">#${idx + 1}</span>
                          <span
                            style=${{ backgroundColor: cl.sectionColor }}
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white truncate max-w-[180px]"
                          >
                            ${cl.section}. ${cl.sectionShort}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-amber-900 mt-1 tabular-nums">
                          📅 ${formatVNDate(cl.startDate)}${cl.startDate !== cl.endDate ? ` – ${formatVNDate(cl.endDate)}` : ''}
                        </div>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-100 text-amber-900 border border-amber-300 tabular-nums">
                        👥 ${cl.maxOverlap} lớp
                      </span>
                    </div>

                    <div className="mt-2 space-y-1">
                      ${cl.classes.map((cls) => html`
                        <div
                          key=${cls.id}
                          onClick=${(e) => {
                            e.stopPropagation();
                            onEditClass(cls);
                          }}
                          title=${`Bấm để sửa trực tiếp: ${cls.programName}`}
                          className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-md bg-slate-50 hover:bg-white border border-slate-200/80 text-[11px] transition"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-800 shrink-0">${cls.code}</span>
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200/80 text-slate-700 font-semibold shrink-0">
                                ${cls.location}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-slate-500 truncate mt-0.5">${cls.programName}</div>
                          </div>
                          <span className="text-[10px] font-semibold text-slate-500 tabular-nums shrink-0">
                            ${formatShortRange(cls.startDate, cls.endDate)}
                          </span>
                        </div>
                      `)}
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 group-hover:text-amber-800 font-medium">
                      <span>${cl.reason || `Tại ${cl.locationsInvolved.length} địa điểm`}</span>
                      <span>Cuộn & nổi bật các lớp →</span>
                    </div>
                  </div>
                `)}
          </div>
        `}

      <!-- TAB 3: THRESHOLD & AUDIENCE RULES SETTINGS -->
      ${activeTab === 'settings' &&
        html`
          <div className="thin-scroll flex-1 overflow-y-auto p-3 space-y-4">
            <!-- Audience Conflict Rules -->
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                1. Quy tắc cảnh báo Trùng đối tượng (👥)
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2 text-xs">
                <div className="text-[11px] text-amber-900 leading-snug">
                  <strong>Quy tắc 2 Miền:</strong> Cùng nhóm đối tượng chỉ được phép tối đa <strong>2 lớp gối/trùng nhau ở 2 Miền khác nhau</strong> (Bắc/Trung/Nam). Trùng cùng Miền hoặc trùng lớp Kết hợp toàn quốc sẽ báo cảnh báo.
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-950">Tối đa khác Miền:</span>
                  <select
                    value=${audienceThreshold}
                    onChange=${(e) => onChangeAudienceThreshold(Number(e.target.value))}
                    className="bg-white border border-amber-300 rounded-md px-2 py-1 font-bold text-amber-900 text-xs"
                  >
                    <option value=${1}>Không cho phép trùng (tối đa 1)</option>
                    <option value=${2}>Tối đa 2 lớp (2 Miền khác nhau)</option>
                    <option value=${3}>Tối đa 3 lớp (3 Miền)</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 cursor-pointer select-none text-[11.5px] text-amber-900">
                  <input
                    type="checkbox"
                    checked=${includeOnlineInAudience}
                    onChange=${(e) => onToggleIncludeOnlineInAudience(e.target.checked)}
                    className="accent-amber-600"
                  />
                  <span>Tính cả lớp Trực tuyến / E-learning khi xét trùng đối tượng</span>
                </label>
              </div>

              <div className="space-y-1 max-h-48 overflow-y-auto thin-scroll pr-1">
                ${AUDIENCE_SECTION_LIST.map((sec) => {
                  const enabled = !disabledAudienceSections[sec.key];
                  const cnt = conflictReport.conflictCountBySection.get(sec.key) || 0;
                  return html`
                    <label
                      key=${sec.key}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked=${enabled}
                          onChange=${() => onToggleAudienceSection(sec.key)}
                          className="accent-[#AE1C3F]"
                        />
                        <span style=${{ backgroundColor: sec.bg }} className="w-2.5 h-2.5 rounded-xs shrink-0"></span>
                        <span className="font-semibold text-slate-700 truncate">${sec.key}. ${sec.short}</span>
                      </div>
                      ${cnt > 0 &&
                        html`<span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 font-bold tabular-nums">${cnt}</span>`}
                    </label>
                  `;
                })}
              </div>
            </div>

            <!-- Venue Room Thresholds -->
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#AE1C3F]">
                2. Ngưỡng phòng học theo Địa điểm (⚠️)
              </div>
              <div className="space-y-1.5">
                ${physicalLocations.map((loc) => {
                  const val = locationThresholds[loc.id] || defaultThreshold;
                  const isCustom = Boolean(locationThresholds[loc.id]);
                  const cCount = conflictReport.conflictCountByLocation.get(loc.id) || 0;
                  return html`
                    <div
                      key=${loc.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                    >
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-800 truncate">${loc.id}</span>
                        ${cCount > 0 &&
                          html`<span className="text-[10px] px-1.5 py-0.2 rounded-full bg-red-100 text-red-700 font-bold tabular-nums">${cCount}</span>`}
                      </div>
                      <select
                        value=${val}
                        onChange=${(e) => onChangeLocationThreshold(loc.id, Number(e.target.value))}
                        className=${`text-xs font-bold px-2 py-0.5 rounded-md border focus:outline-none ${
                          isCustom
                            ? 'bg-rose-50 border-[#AE1C3F]/40 text-[#AE1C3F]'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <option value=${2}>≥ 2 lớp</option>
                        <option value=${3}>≥ 3 lớp</option>
                        <option value=${4}>≥ 4 lớp</option>
                        <option value=${5}>≥ 5 lớp</option>
                      </select>
                    </div>
                  `;
                })}
              </div>

              <button
                onClick=${onResetLocationThresholds}
                className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-[#AE1C3F] bg-slate-100 hover:bg-rose-50 rounded-lg transition"
              >
                Đặt lại địa điểm về ngưỡng mặc định (≥ ${defaultThreshold} lớp)
              </button>
            </div>
          </div>
        `}
      </aside>
    </div>
  `;
}
