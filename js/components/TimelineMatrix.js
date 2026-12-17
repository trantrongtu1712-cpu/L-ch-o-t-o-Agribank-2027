// ============================================================================
// INTERACTIVE HORIZONTAL RESOURCE TIMELINE / GANTT MATRIX
// Upgraded with:
//   - Color coding by Nhóm đối tượng học (15 audience/domain sections I–XV)
//   - Dual conflict visual badges: ⚠️ (Venue) + 👥 (Audience)
//   - Progressive Zoom: Weekly view -> Daily 3-tier view (Tháng / Tuần / Ngày)
//   - Always-visible Holiday occasion callout labels on header & holiday columns
//   - Smooth pointer Drag & Drop (horizontal move, vertical venue transfer, L/R resize)
// ============================================================================

import {
  addDaysISO,
  buildCalendar2027,
  clampDate2027,
  dateToDayIndex,
  diffDaysInclusive,
  formatShortRange,
  formatVNDate,
  getDayOfWeekVN,
  getOverlappingHoliday,
  hasSundayInRange,
  TOTAL_DAYS_2027,
} from '../utils/dateUtils.js';
import {
  assignLanes,
  getAudienceStyle,
  getClassDiffNote,
  isClassModified,
  isHybridClass,
} from '../utils/scheduler.js';
import { EXCLUDED_ALLOCATION_PROGRAMS, getClassAllocatedBreakdown } from '../utils/allocationUtils.js';

const { useState, useMemo, useRef, useEffect, useCallback } = window.React;
const html = window.htm.bind(window.React.createElement);

const DESKTOP_LEFT_COL_WIDTH = 186;
const MOBILE_LEFT_COL_WIDTH = 114;
const LANE_HEIGHT = 28;
const LANE_GAP = 4;
const ROW_PAD_Y = 6;

export const ZOOM_PRESETS = {
  compact: { key: 'compact', label: 'Toàn năm', dayWidth: 14, minBarPx: 98, showDays: false },
  standard: { key: 'standard', label: 'Theo tuần', dayWidth: 26, minBarPx: 128, showDays: false },
  daily: { key: 'daily', label: 'Theo ngày', dayWidth: 46, minBarPx: 136, showDays: true },
  detailed: { key: 'detailed', label: 'Chi tiết ngày', dayWidth: 68, minBarPx: 146, showDays: true },
};

const HOLIDAY_ICON_MAP = {
  'Tết Dương lịch': '🎉',
  'Tết Nguyên Đán Đinh Mùi': '🏮',
  'Giỗ Tổ Hùng Vương': '🇻🇳',
  'Nghỉ lễ 30/4 & 01/5': '🇻🇳',
  'Quốc khánh 02/9': '🇻🇳',
};

function getHolidayShortLabel(h) {
  const icon = HOLIDAY_ICON_MAP[h.name] || '🗓️';
  return `${icon} ${h.name}`;
}

export function TimelineMatrix({
  classes,
  allClasses,
  locations,
  holidays,
  conflictReport,
  allocations = {},
  onlineAllocations = {},
  zoomKey,
  highlightedClassIds,
  scrollContainerRef,
  onClassMoveOrResize,
  onClassClick,
  locationThresholds,
  defaultThreshold,
}) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const LEFT_COL_WIDTH = isMobile ? MOBILE_LEFT_COL_WIDTH : DESKTOP_LEFT_COL_WIDTH;

  const calendar = useMemo(() => buildCalendar2027(holidays), [holidays]);
  const zoomPreset = ZOOM_PRESETS[zoomKey] || ZOOM_PRESETS.standard;
  const dayWidth = zoomPreset.dayWidth;
  const minBarPx = zoomPreset.minBarPx;
  const showDays = zoomPreset.showDays;
  const minVisualDays = Math.ceil(minBarPx / dayWidth);
  const timelineWidth = TOTAL_DAYS_2027 * dayWidth;

  // Compute multi-lane rows per visible location
  const { locationRows, totalBodyHeight } = useMemo(() => {
    const byLoc = new Map();
    for (const c of classes) {
      if (!byLoc.has(c.location)) byLoc.set(c.location, []);
      byLoc.get(c.location).push(c);
    }
    const totalByLoc = new Map();
    for (const c of allClasses) {
      totalByLoc.set(c.location, (totalByLoc.get(c.location) || 0) + 1);
    }

    let yOffset = 0;
    const rows = locations.map((loc, idx) => {
      const list = byLoc.get(loc.id) || [];
      const { items, laneCount } = assignLanes(list, minVisualDays);
      const height = Math.max(48, laneCount * LANE_HEIGHT + (laneCount - 1) * LANE_GAP + ROW_PAD_Y * 2);
      const row = {
        index: idx + 1,
        location: loc,
        items,
        laneCount,
        height,
        top: yOffset,
        bottom: yOffset + height,
        visibleCount: list.length,
        totalCount: totalByLoc.get(loc.id) || 0,
        conflictCount: conflictReport.conflictCountByLocation.get(loc.id) || 0,
        threshold: locationThresholds[loc.id] || defaultThreshold,
      };
      yOffset += height;
      return row;
    });
    return { locationRows: rows, totalBodyHeight: yOffset };
  }, [classes, allClasses, locations, conflictReport, locationThresholds, defaultThreshold, minVisualDays]);

  // Monthly class counts for Tier-1 header badges
  const monthBadgeCounts = useMemo(() => {
    const counts = new Array(13).fill(0);
    for (const c of classes) {
      const m = Number(c.startDate.slice(5, 7));
      if (m >= 1 && m <= 12) counts[m]++;
    }
    return counts;
  }, [classes]);

  // Holiday bands precomputed in px
  const holidayBands = useMemo(() => {
    return (holidays || []).map((h) => {
      const s = dateToDayIndex(h.start);
      const e = dateToDayIndex(h.end);
      return {
        ...h,
        left: s * dayWidth,
        width: (e - s + 1) * dayWidth,
        shortLabel: getHolidayShortLabel(h),
        dateRange: formatShortRange(h.start, h.end),
      };
    });
  }, [holidays, dayWidth]);

  // Hover tooltip state
  const [tooltip, setTooltip] = useState(null);

  // Drag / Resize state
  const [dragState, setDragState] = useState(null);
  const dragRef = useRef(null);
  const bodyRowsRef = useRef(null);

  const startInteraction = useCallback((e, cls, mode) => {
    // On touchscreens (iPhone/iPad), let native finger swipes scroll smoothly; tap opens Edit Modal via onClick
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    e.stopPropagation();
    setTooltip(null);

    const state = {
      cls,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      curClientX: e.clientX,
      curClientY: e.clientY,
      origStart: cls.startDate,
      origEnd: cls.endDate,
      origLocation: cls.location,
      previewStart: cls.startDate,
      previewEnd: cls.endDate,
      previewLocation: cls.location,
      moved: false,
    };
    dragRef.current = state;
    setDragState(state);
  }, []);

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e) => {
      const st = dragRef.current;
      if (!st) return;

      const dx = e.clientX - st.startClientX;
      const dy = e.clientY - st.startClientY;
      const moved = st.moved || Math.hypot(dx, dy) >= 5;
      if (!moved) return;

      const deltaDays = Math.round(dx / dayWidth);
      let newStart = st.origStart;
      let newEnd = st.origEnd;
      let newLoc = st.origLocation;

      if (st.mode === 'move') {
        const dur = diffDaysInclusive(st.origStart, st.origEnd);
        const origSIdx = dateToDayIndex(st.origStart);
        const clampedSIdx = Math.max(0, Math.min(TOTAL_DAYS_2027 - dur, origSIdx + deltaDays));
        const actualDelta = clampedSIdx - origSIdx;
        newStart = addDaysISO(st.origStart, actualDelta);
        newEnd = addDaysISO(st.origEnd, actualDelta);

        if (bodyRowsRef.current) {
          const rect = bodyRowsRef.current.getBoundingClientRect();
          const relY = e.clientY - rect.top;
          const hitRow = locationRows.find((r) => relY >= r.top && relY < r.bottom);
          if (hitRow) {
            newLoc = hitRow.location.id;
          }
        }
      } else if (st.mode === 'resize-right') {
        const candidateEnd = clampDate2027(addDaysISO(st.origEnd, deltaDays));
        newEnd = candidateEnd < st.origStart ? st.origStart : candidateEnd;
      } else if (st.mode === 'resize-left') {
        const candidateStart = clampDate2027(addDaysISO(st.origStart, deltaDays));
        newStart = candidateStart > st.origEnd ? st.origEnd : candidateStart;
      }

      const updated = {
        ...st,
        moved: true,
        curClientX: e.clientX,
        curClientY: e.clientY,
        previewStart: newStart,
        previewEnd: newEnd,
        previewLocation: newLoc,
      };
      dragRef.current = updated;
      setDragState(updated);
    };

    const handlePointerUp = () => {
      const st = dragRef.current;
      dragRef.current = null;
      setDragState(null);
      if (!st) return;

      if (!st.moved) {
        onClassClick(st.cls);
        return;
      }

      const changed =
        st.previewStart !== st.origStart ||
        st.previewEnd !== st.origEnd ||
        st.previewLocation !== st.origLocation;

      if (changed) {
        onClassMoveOrResize(st.cls.id, {
          startDate: st.previewStart,
          endDate: st.previewEnd,
          location: st.previewLocation,
          durationDays: diffDaysInclusive(st.previewStart, st.previewEnd),
        });
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [Boolean(dragState), dayWidth, locationRows, onClassClick, onClassMoveOrResize]);

  const scrollToMonth = (monthNum) => {
    const m = calendar.months[monthNum - 1];
    if (!m || !scrollContainerRef.current) return;
    scrollContainerRef.current.scrollTo({
      left: Math.max(0, m.startDayIdx * dayWidth - 16),
      behavior: 'smooth',
    });
  };

  const dragHoliday =
    dragState && dragState.moved
      ? getOverlappingHoliday(dragState.previewStart, dragState.previewEnd, holidays, 2)
      : null;
  const dragHasSunday =
    dragState && dragState.moved
      ? hasSundayInRange(dragState.previewStart, dragState.previewEnd)
      : false;

  return html`
    <div className="relative h-[68dvh] min-h-[420px] lg:h-auto lg:flex-1 lg:min-h-0 bg-white border border-slate-200/90 rounded-xl shadow-sm overflow-hidden flex flex-col">
      <!-- Scrollable Gantt Viewport -->
      <div
        ref=${scrollContainerRef}
        className="timeline-scroll flex-1 overflow-auto relative select-none"
      >
        <div style=${{ width: `${LEFT_COL_WIDTH + timelineWidth}px`, minHeight: '100%' }}>
          <!-- ============================================================
               STICKY 2-TIER (WEEKLY) OR 3-TIER (DAILY) TIME HEADER + HOLIDAY CALLOUTS
               ============================================================ -->
          <div className="sticky top-0 z-30 flex bg-white border-b border-slate-300 sticky-top-shadow">
            <!-- Top-left corner sticky cell -->
            <div
              style=${{ width: `${LEFT_COL_WIDTH}px`, minWidth: `${LEFT_COL_WIDTH}px` }}
              className="sticky left-0 z-40 bg-slate-50 border-r border-slate-300 sticky-left-shadow px-2 sm:px-3 py-1.5 sm:py-2 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#AE1C3F] truncate">
                  ${isMobile ? 'Địa điểm' : 'Địa điểm tổ chức'}
                </span>
                <span className="hidden sm:inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 tabular-nums">
                  ${locations.length} điểm
                </span>
              </div>
              <div className="text-[9.5px] sm:text-[10px] text-slate-500 flex items-center justify-between mt-1">
                <span className="truncate">${showDays ? 'Theo ngày' : 'Theo tuần'}</span>
                <span className="text-[#007A33] font-bold tabular-nums shrink-0">${classes.length}</span>
              </div>
            </div>

            <!-- Multi-Tier Time Axis -->
            <div style=${{ width: `${timelineWidth}px` }} className="relative flex flex-col">
              <!-- Tier 1: 12 Months -->
              <div className="flex h-7 border-b border-slate-200">
                ${calendar.months.map((m, idx) => {
                  const w = m.dayCount * dayWidth;
                  const cnt = monthBadgeCounts[m.month];
                  const isEven = idx % 2 === 1;
                  return html`
                    <div
                      key=${m.month}
                      onClick=${() => scrollToMonth(m.month)}
                      title=${`Cuộn tới ${m.label} (${cnt} lớp)`}
                      style=${{ width: `${w}px` }}
                      className=${`shrink-0 border-r border-slate-300/90 px-2 flex items-center justify-between cursor-pointer transition-colors hover:bg-rose-50/70 ${
                        isEven ? 'bg-slate-50/90' : 'bg-white'
                      }`}
                    >
                      <span className="text-[12px] font-bold text-slate-800 truncate">
                        ${m.label}
                      </span>
                      <span
                        className=${`text-[10px] font-semibold px-1.5 py-0.2 rounded-full tabular-nums shrink-0 ${
                          cnt >= 60
                            ? 'bg-[#AE1C3F]/15 text-[#AE1C3F]'
                            : cnt > 0
                            ? 'bg-slate-200/80 text-slate-700'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        ${cnt} lớp
                      </span>
                    </div>
                  `;
                })}
              </div>

              <!-- Tier 2: Weeks inside each month -->
              <div className="flex h-7 bg-slate-50/70 border-b border-slate-200 relative">
                ${calendar.weeks.map((wk) => {
                  const w = wk.dayCount * dayWidth;
                  const isMonthEnd =
                    wk.endISO.slice(8, 10) ===
                    String(new Date(Date.UTC(2027, wk.month, 0)).getUTCDate()).padStart(2, '0');
                  return html`
                    <div
                      key=${wk.id}
                      style=${{ width: `${w}px` }}
                      title=${`Tháng ${wk.month} - ${wk.label} (${wk.fullRangeLabel}/2027)`}
                      className=${`shrink-0 flex items-center justify-center gap-1 leading-tight overflow-hidden ${
                        isMonthEnd ? 'border-r border-slate-300/90' : 'border-r border-slate-200/80'
                      }`}
                    >
                      <span className="text-[10.5px] font-bold text-slate-700 tabular-nums">${wk.label}</span>
                      ${w >= 44 &&
                        html`<span className="text-[9.5px] text-slate-500 tabular-nums truncate">(${wk.rangeLabel})</span>`}
                    </div>
                  `;
                })}
              </div>

              <!-- Tier 3 (ONLY when zoomed into Daily / Detailed Daily view): Individual Days -->
              ${showDays &&
                html`
                  <div className="flex h-7 bg-white border-b border-slate-200">
                    ${calendar.days.map((d) => html`
                      <div
                        key=${d.iso}
                        style=${{ width: `${dayWidth}px` }}
                        title=${`${d.dowLabel}, ${formatVNDate(d.iso)}${d.holiday ? ` — Nghỉ lễ: ${d.holiday.name}` : ''}`}
                        className=${`shrink-0 flex flex-col items-center justify-center leading-none border-r tabular-nums ${
                          d.isMonthEnd ? 'border-slate-300' : 'border-slate-200/70'
                        } ${
                          d.holiday
                            ? 'bg-amber-100/90 text-amber-900 font-bold'
                            : d.isWeekend
                            ? 'bg-slate-100/90 text-slate-400'
                            : 'bg-white text-slate-700'
                        }`}
                      >
                        <span className="text-[9px] font-semibold">${d.dowLabel}</span>
                        <span className="text-[10.5px] font-bold mt-0.5">
                          ${dayWidth >= 60 ? `${String(d.day).padStart(2, '0')}/${String(d.month).padStart(2, '0')}` : String(d.day).padStart(2, '0')}
                        </span>
                      </div>
                    `)}
                  </div>
                `}

              <!-- Dedicated Holiday Callout Strip (Always clearly names which holiday!) -->
              <div className="relative h-5 bg-amber-50/30 overflow-visible">
                ${holidayBands.map((h) => html`
                  <div
                    key=${h.name}
                    style=${{ left: `${h.left}px`, minWidth: `${h.width}px` }}
                    title=${`Kỳ nghỉ lễ: ${h.name} (${formatVNDate(h.start)} – ${formatVNDate(h.end)})`}
                    className="absolute top-0 bottom-0 z-10 px-1.5 flex items-center gap-1 bg-gradient-to-r from-amber-200 via-amber-100 to-amber-200/90 border-x border-amber-400 text-amber-950 text-[10px] font-bold whitespace-nowrap shadow-2xs"
                  >
                    <span>${h.shortLabel}</span>
                    <span className="text-[9.5px] font-semibold text-amber-800 tabular-nums">(${h.dateRange})</span>
                  </div>
                `)}
              </div>
            </div>
          </div>

          <!-- ============================================================
               LOCATION ROWS + MULTI-LANE EVENT BARS
               ============================================================ -->
          <div ref=${bodyRowsRef} className="relative">
            <!-- Full-height Holiday Column Overlays with Vertical Occasion Labels -->
            <div
              style=${{ left: `${LEFT_COL_WIDTH}px`, width: `${timelineWidth}px`, height: `${totalBodyHeight}px` }}
              className="absolute top-0 pointer-events-none z-[4] overflow-hidden"
            >
              ${holidayBands.map((h) => html`
                <div
                  key=${h.name}
                  style=${{ left: `${h.left}px`, width: `${h.width}px` }}
                  className="absolute top-0 bottom-0 holiday-band flex flex-col items-center pt-5 gap-36 overflow-hidden"
                >
                  ${Array.from({ length: Math.max(1, Math.ceil(totalBodyHeight / 260)) }).map(
                    (_, repIdx) => html`
                      <div
                        key=${repIdx}
                        className="holiday-vertical-label text-[10px] font-extrabold tracking-wide text-amber-900/75 bg-amber-100/80 border border-amber-300/70 rounded px-0.5 py-2 whitespace-nowrap shadow-2xs"
                      >
                        ${h.shortLabel} (${h.dateRange})
                      </div>
                    `
                  )}
                </div>
              `)}
            </div>

            ${locationRows.map((row) => {
              const loc = row.location;
              const isDropTarget =
                dragState && dragState.moved && dragState.mode === 'move' && dragState.previewLocation === loc.id;
              const hasConflict = row.conflictCount > 0;

              return html`
                <div
                  key=${loc.id}
                  data-location-row=${loc.id}
                  style=${{ height: `${row.height}px` }}
                  className=${`flex border-b border-slate-200 transition-colors ${
                    isDropTarget
                      ? 'drop-target-row'
                      : loc.isOnline
                      ? 'bg-sky-50/25'
                      : row.index % 2 === 0
                      ? 'bg-slate-50/35'
                      : 'bg-white'
                  }`}
                >
                  <!-- Sticky Left Location Cell -->
                  <div
                    style=${{ width: `${LEFT_COL_WIDTH}px`, minWidth: `${LEFT_COL_WIDTH}px` }}
                    className=${`sticky left-0 z-20 border-r border-slate-300 sticky-left-shadow px-2 sm:px-3 py-1.5 flex flex-col justify-center ${
                      hasConflict
                        ? 'conflict-location-cell'
                        : loc.isOnline
                        ? 'bg-sky-50/95 border-l-[3px] border-l-sky-500'
                        : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="hidden sm:inline text-[10px] font-bold text-slate-400 tabular-nums w-4 shrink-0">
                          ${String(row.index).padStart(2, '0')}
                        </span>
                        <span
                          className=${`text-[11px] sm:text-[12px] font-bold truncate ${
                            hasConflict ? 'text-red-800' : loc.isOnline ? 'text-sky-900' : 'text-slate-800'
                          }`}
                          title=${loc.id}
                        >
                          ${loc.id}
                        </span>
                      </div>
                      <span className="text-[9.5px] sm:text-[10px] font-bold px-1 sm:px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 tabular-nums shrink-0 border border-slate-200/80">
                        ${row.visibleCount}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1 mt-0.5 sm:pl-5">
                      <span className="text-[9.5px] sm:text-[10px] font-medium text-slate-500 truncate">
                        ${loc.region}
                        ${!loc.isOnline && row.threshold !== defaultThreshold
                          ? ` • ≥${row.threshold}`
                          : ''}
                      </span>
                      ${hasConflict &&
                        html`
                          <span className="inline-flex items-center gap-0.5 text-[9.5px] sm:text-[10px] font-bold px-1 sm:px-1.5 py-0.2 rounded-full bg-red-100 text-red-700 border border-red-200 tabular-nums shrink-0">
                            ⚠️${row.conflictCount}
                          </span>
                        `}
                    </div>
                  </div>

                  <!-- Timeline Grid Lane Canvas -->
                  <div style=${{ width: `${timelineWidth}px` }} className="relative shrink-0">
                    <!-- Vertical Gridlines: Daily (when zoomed in) OR Weekly -->
                    ${showDays
                      ? calendar.days.map((d) => html`
                          <div
                            key=${d.iso}
                            style=${{ left: `${d.dayIdx * dayWidth}px`, width: `${dayWidth}px` }}
                            className=${`absolute top-0 bottom-0 pointer-events-none border-r ${
                              d.isMonthEnd
                                ? 'border-slate-300/90'
                                : d.dow === 0
                                ? 'border-slate-200'
                                : 'border-slate-100'
                            } ${d.isWeekend && !d.holiday ? 'weekend-tint' : ''}`}
                          ></div>
                        `)
                      : calendar.weeks.map((wk) => {
                          const left = wk.startDayIdx * dayWidth;
                          const w = wk.dayCount * dayWidth;
                          const isMonthEnd =
                            wk.endISO.slice(8, 10) ===
                            String(new Date(Date.UTC(2027, wk.month, 0)).getUTCDate()).padStart(2, '0');
                          return html`
                            <div
                              key=${wk.id}
                              style=${{ left: `${left}px`, width: `${w}px` }}
                              className=${`absolute top-0 bottom-0 pointer-events-none ${
                                isMonthEnd ? 'border-r border-slate-300/80' : 'border-r border-slate-100'
                              }`}
                            ></div>
                          `;
                        })}

                    <!-- Subtle horizontal lane dividers when stacked > 1 -->
                    ${row.laneCount > 1 &&
                      Array.from({ length: row.laneCount - 1 }).map((_, li) => html`
                        <div
                          key=${li}
                          style=${{ top: `${ROW_PAD_Y + (li + 1) * LANE_HEIGHT + li * LANE_GAP + 2}px` }}
                          className="absolute left-0 right-0 border-t border-dashed border-slate-200/70 pointer-events-none"
                        ></div>
                      `)}

                    <!-- Event Bars -->
                    ${row.items.map((cls) => {
                      const isBeingDragged = dragState && dragState.moved && dragState.cls.id === cls.id;
                      const displayStart = isBeingDragged ? dragState.previewStart : cls.startDate;
                      const displayEnd = isBeingDragged ? dragState.previewEnd : cls.endDate;

                      const sIdx = dateToDayIndex(displayStart);
                      const eIdx = dateToDayIndex(displayEnd);
                      const spanDays = Math.max(1, eIdx - sIdx + 1);
                      const rawWidth = spanDays * dayWidth;
                      const barWidth = Math.max(rawWidth - 2, minBarPx - 2);
                      const barLeft = sIdx * dayWidth + 1;
                      const barTop = ROW_PAD_Y + cls.lane * (LANE_HEIGHT + LANE_GAP);

                      const translateY =
                        isBeingDragged && dragState.mode === 'move'
                          ? dragState.curClientY - dragState.startClientY
                          : 0;

                      // Color by Nhóm đối tượng học (Section I..XVII)
                      const audStyle = getAudienceStyle(cls.section);
                      const isVenueConf = conflictReport.venueConflictClassIds.has(cls.id);
                      const isAudConf = conflictReport.audienceConflictClassIds.has(cls.id);
                      const isHybrid = isHybridClass(cls);
                      const isMod = isClassModified(cls);
                      const isHilite = highlightedClassIds.has(cls.id);
                      const hasHoliday = Boolean(getOverlappingHoliday(displayStart, displayEnd, holidays, 2));
                      const hasSun = !loc.isOnline && hasSundayInRange(displayStart, displayEnd);

                      const conflictClass =
                        isVenueConf && isAudConf
                          ? 'is-both-conflict'
                          : isVenueConf
                          ? 'is-conflict'
                          : isAudConf
                          ? 'is-audience-conflict'
                          : '';

                      return html`
                        <div
                          key=${cls.id}
                          data-class-id=${cls.id}
                          onPointerDown=${(e) => startInteraction(e, cls, 'move')}
                          onClick=${(e) => {
                            // Touch devices open the Detail/Edit modal on clean tap
                            if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
                              e.stopPropagation();
                              onClassClick(cls);
                            }
                          }}
                          onMouseEnter=${(e) => {
                            if (dragRef.current) return;
                            setTooltip({ cls, x: e.clientX, y: e.clientY });
                          }}
                          onMouseMove=${(e) => {
                            if (dragRef.current) return;
                            setTooltip((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
                          }}
                          onMouseLeave=${() => setTooltip(null)}
                          style=${{
                            left: `${barLeft}px`,
                            top: `${barTop}px`,
                            width: `${barWidth}px`,
                            height: `${LANE_HEIGHT}px`,
                            backgroundColor: audStyle.bg,
                            borderColor: isVenueConf ? '#DC2626' : isAudConf ? '#F59E0B' : audStyle.border,
                            color: audStyle.text,
                            transform: translateY ? `translateY(${translateY}px)` : undefined,
                          }}
                          className=${`event-bar absolute z-[10] rounded-md border px-1.5 flex items-center gap-1 cursor-grab shadow-xs ${
                            isBeingDragged ? 'is-dragging' : ''
                          } ${isHybrid ? 'is-hybrid' : ''} ${conflictClass} ${isHilite ? 'is-highlighted' : ''}`}
                        >
                          <!-- Left Resize Handle -->
                          <div
                            className="resize-handle resize-handle-left"
                            title="Kéo mép trái để đổi ngày bắt đầu"
                            onPointerDown=${(e) => startInteraction(e, cls, 'resize-left')}
                          ></div>

                          <!-- Hybrid (Kết hợp toàn quốc) Distinctive Pill -->
                          ${isHybrid &&
                            html`
                              <span
                                className="px-1 py-0.2 rounded bg-cyan-300/95 text-slate-950 text-[8.5px] font-extrabold leading-tight shrink-0 shadow-2xs"
                                title="Hình thức Kết hợp: Trực tiếp + Trực tuyến toàn quốc"
                              >
                                🌐KH
                              </span>
                            `}

                          <!-- Venue Conflict Warning -->
                          ${isVenueConf &&
                            html`<span className="text-[10.5px] leading-none shrink-0" title="Trùng địa điểm hoặc thiếu 2 ngày nghỉ chuyển tiếp">⚠️</span>`}

                          <!-- Audience Conflict Warning -->
                          ${isAudConf &&
                            html`<span className="text-[10.5px] leading-none shrink-0" title="Trùng đối tượng cùng Miền / vượt quá 2 lớp">👥</span>`}

                          <!-- Modified Blue Dot -->
                          ${isMod &&
                            html`<span
                              className="w-2 h-2 rounded-full bg-sky-300 ring-2 ring-white/80 shrink-0"
                              title="Đã điều chỉnh so với bản gốc"
                            ></span>`}

                          <!-- Class Code Label -->
                          <span className="text-[10.5px] font-bold tracking-tight truncate leading-none">
                            ${cls.code}
                          </span>

                          <!-- Compact date range when bar is wide enough -->
                          ${barWidth >= 175 &&
                            html`
                              <span className="text-[9.5px] font-medium text-white/85 tabular-nums shrink-0 ml-auto">
                                ${formatShortRange(displayStart, displayEnd)}
                              </span>
                            `}

                          <!-- Holiday ±2d or Sunday indicator dot -->
                          ${(hasHoliday || hasSun) &&
                            html`<span
                              className="w-2 h-2 rounded-full bg-[#FDE047] ring-1 ring-amber-800 shrink-0"
                              title=${hasHoliday ? 'Chạm kỳ nghỉ lễ hoặc vùng đệm 2 ngày' : 'Rơi vào ngày Chủ nhật'}
                            ></span>`}

                          <!-- Right Resize Handle -->
                          <div
                            className="resize-handle resize-handle-right"
                            title="Kéo mép phải để kéo dài / rút ngắn thời lượng"
                            onPointerDown=${(e) => startInteraction(e, cls, 'resize-right')}
                          ></div>
                        </div>
                      `;
                    })}
                  </div>
                </div>
              `;
            })}

            ${locationRows.length === 0 &&
              html`
                <div className="p-12 text-center text-slate-500">
                  <div className="text-base font-semibold text-slate-700">
                    Không có lớp hoặc địa điểm nào khớp với bộ lọc hiện tại
                  </div>
                  <div className="text-sm mt-1">
                    Hãy thử nới lỏng điều kiện lọc hoặc tắt chế độ chỉ hiện xung đột.
                  </div>
                </div>
              `}
          </div>
        </div>
      </div>

      <!-- ============================================================
           LIVE FLOATING DRAG PREVIEW HUD
           ============================================================ -->
      ${dragState &&
        dragState.moved &&
        html`
          <div
            style=${{
              left: `${Math.min(window.innerWidth - 310, dragState.curClientX + 16)}px`,
              top: `${Math.max(12, dragState.curClientY - 68)}px`,
            }}
            className="fixed z-[100] pointer-events-none bg-slate-900/95 text-white px-3 py-2 rounded-lg shadow-xl border border-[#D4AF37]/60 text-xs max-w-[300px]"
          >
            <div className="font-bold text-[#FDE68A] flex items-center justify-between gap-2">
              <span>${dragState.cls.code}</span>
              <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-white/10 text-white">
                ${dragState.mode === 'move' ? 'Dời lịch / Điểm' : 'Đổi thời lượng'}
              </span>
            </div>
            <div className="mt-1 text-slate-100 font-medium tabular-nums">
              📅 ${getDayOfWeekVN(dragState.previewStart)} ${formatVNDate(dragState.previewStart)} → ${getDayOfWeekVN(dragState.previewEnd)} ${formatVNDate(dragState.previewEnd)}
              <span className="text-emerald-300 font-bold ml-1">
                (${diffDaysInclusive(dragState.previewStart, dragState.previewEnd)} ngày)
              </span>
            </div>
            <div className="mt-0.5 text-slate-300">
              📍 Địa điểm: <strong className="text-white">${dragState.previewLocation}</strong>
              ${dragState.previewLocation !== dragState.origLocation &&
                html`<span className="text-sky-300 ml-1">(từ ${dragState.origLocation})</span>`}
            </div>
            ${dragHoliday &&
              html`
                <div className="mt-1 text-amber-300 font-semibold">
                  ⚠️ ${dragHoliday.isBufferOnly ? 'Cách lễ dưới 2 ngày:' : 'Chạm kỳ nghỉ:'} ${dragHoliday.name}
                </div>
              `}
            ${dragHasSunday &&
              html`
                <div className="mt-0.5 text-rose-300 font-semibold">
                  ⚠️ Rơi vào ngày Chủ nhật (Chủ nhật nghỉ)
                </div>
              `}
          </div>
        `}

      <!-- ============================================================
           RICH HOVER TOOLTIP
           ============================================================ -->
      ${tooltip &&
        !dragState &&
        html`<${ClassTooltip}
          tooltip=${tooltip}
          conflictReport=${conflictReport}
          holidays=${holidays}
          locations=${locations}
          allocations=${allocations}
          onlineAllocations=${onlineAllocations}
        />`}
    </div>
  `;
}

function ClassTooltip({ tooltip, conflictReport, holidays, locations, allocations, onlineAllocations }) {
  const { cls, x, y } = tooltip;
  const aud = getAudienceStyle(cls.section);
  const isVenueConf = conflictReport.venueConflictClassIds.has(cls.id);
  const isAudConf = conflictReport.audienceConflictClassIds.has(cls.id);
  const isMod = isClassModified(cls);
  const diffNote = getClassDiffNote(cls);
  const dur = diffDaysInclusive(cls.startDate, cls.endDate);
  const hol = getOverlappingHoliday(cls.startDate, cls.endDate, holidays, 2);
  const isHybrid = isHybridClass(cls);
  const hasSun = hasSundayInRange(cls.startDate, cls.endDate);
  const isOnlineLoc = Boolean(locations.find((l) => l.id === cls.location)?.isOnline);
  const isAllocatable = !isOnlineLoc && !EXCLUDED_ALLOCATION_PROGRAMS.has(cls.programCode);
  const allocBreakdown = isAllocatable
    ? getClassAllocatedBreakdown(allocations, isHybrid ? onlineAllocations : null, cls.id)
    : { direct: 0, online: 0, total: 0, unitCount: 0 };

  // Find specific peer audience classes if audience conflict exists
  const audPeers = isAudConf
    ? conflictReport.audienceClusters
        .filter((cl) => cl.classIds.includes(cls.id))
        .flatMap((cl) => cl.classes)
        .filter((other) => other.id !== cls.id)
        .slice(0, 3)
    : [];

  const tipW = 360;
  const tipH = 270;
  const left = x + 16 + tipW > window.innerWidth ? Math.max(12, x - tipW - 14) : x + 16;
  const top = y + 14 + tipH > window.innerHeight ? Math.max(12, y - tipH - 10) : y + 14;

  return html`
    <div
      style=${{ left: `${left}px`, top: `${top}px`, width: `${tipW}px` }}
      className="fixed z-[90] pointer-events-none bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden text-xs"
    >
      <div
        style=${{ backgroundColor: aud.bg }}
        className="px-3 py-2 text-white flex items-center justify-between gap-2"
      >
        <div className="min-w-0">
          <div className="font-bold tracking-tight text-[13px] truncate">${cls.code}</div>
          <div className="text-[10px] text-white/90 truncate">${aud.label}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          ${isMod &&
            html`<span className="px-1.5 py-0.5 rounded bg-sky-400/35 border border-sky-200/60 text-[10px] font-bold">Đã sửa</span>`}
          <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-bold">Nhóm ${cls.group}</span>
        </div>
      </div>

      <div className="p-3 space-y-2">
        <div className="font-bold text-slate-900 text-[12.5px] leading-snug">
          ${cls.programName}
          ${cls.hp && html`<span className="ml-1 text-[#AE1C3F]">(${cls.hp})</span>`}
        </div>

        ${isHybrid &&
          html`
            <div className="px-2.5 py-1.5 rounded-lg bg-cyan-50 border border-cyan-300 text-cyan-950 font-bold text-[11px] flex items-center gap-1.5">
              <span>🌐</span>
              <span>Hình thức Kết hợp (Trực tiếp + Trực tuyến toàn quốc)</span>
            </div>
          `}

        <!-- Tổ được giao nhiệm vụ & Trạng thái Mới 2027 / Kế thừa 2026 -->
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/90">
            <span className="text-[11px] font-semibold text-slate-500 shrink-0">Đơn vị / Tổ phụ trách:</span>
            ${(cls.assignedTeam || '100% Giảng viên Agribank').startsWith('Tổ')
              ? html`
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#AE1C3F]/10 text-[#AE1C3F] border border-[#AE1C3F]/30 font-extrabold text-[11px]">
                    <span>🏷️</span>
                    <span>${cls.assignedTeam}</span>
                  </span>
                `
              : html`
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-[#007A33] border border-emerald-300 font-extrabold text-[11px]">
                    <span>🏦</span>
                    <span>${cls.assignedTeam || '100% Giảng viên Agribank'}</span>
                  </span>
                `}
          </div>
          ${cls.programStatus &&
            html`
              <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-slate-50/70 border border-slate-200/70 text-[10.5px]">
                <span className="text-slate-500 font-medium shrink-0">Tính chất CT:</span>
                ${cls.isNew2027
                  ? html`<span className="font-bold text-violet-700 bg-violet-50 border border-violet-200 px-1.5 py-0.2 rounded">✨ Chương trình mới 2027</span>`
                  : html`<span className="font-semibold text-slate-700 truncate">${cls.programStatus}</span>`}
              </div>
            `}
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11.5px] text-slate-600 pt-1 border-t border-slate-100">
          <div>
            <span className="text-slate-400">Thời gian:</span>
            <div className="font-semibold text-slate-800 tabular-nums">
              ${getDayOfWeekVN(cls.startDate)} ${formatVNDate(cls.startDate)} – ${formatVNDate(cls.endDate)}
            </div>
          </div>
          <div>
            <span className="text-slate-400">Thời lượng:</span>
            <div className="font-semibold text-slate-800 tabular-nums">
              ${dur} ngày <span className="text-slate-400 font-normal">(${cls.durationLabel})</span>
            </div>
          </div>
          <div>
            <span className="text-slate-400">Địa điểm:</span>
            <div className="font-semibold text-slate-800">${cls.location}</div>
          </div>
          <div>
            <span className="text-slate-400">Học viên / Hình thức:</span>
            <div className="font-semibold text-slate-800 tabular-nums">
              ${cls.learners ? `${cls.learners} HV` : '—'} • ${cls.mode}
            </div>
          </div>
        </div>

        ${isAllocatable &&
          html`
            <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200/90 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-emerald-900">👥 Phân bổ học viên:</span>
              <span className="font-extrabold tabular-nums text-[#007A33]">
                ${allocBreakdown.total.toLocaleString('vi-VN')} / ${(cls.learners || 0).toLocaleString('vi-VN')} HV
                ${isHybrid
                  ? html`<span className="font-semibold text-cyan-800 ml-1">(TT: ${allocBreakdown.direct} • OL: ${allocBreakdown.online})</span>`
                  : html`<span className="font-normal text-slate-500 ml-1">(${allocBreakdown.unitCount} ĐV)</span>`}
              </span>
            </div>
          `}

        ${isVenueConf &&
          html`
            <div className="px-2 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold text-[11px]">
              ⚠️ Trùng địa điểm: Có lớp khác học cùng ngày tại <strong>${cls.location}</strong>.
            </div>
          `}

        ${isAudConf &&
          html`
            <div className="px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px]">
              <div className="font-bold">👥 Trùng nhóm đối tượng (${aud.short}):</div>
              ${audPeers.length > 0 &&
                html`
                  <div className="mt-0.5 text-[10.5px] text-amber-800">
                    Cùng thời gian với: ${audPeers.map((p) => `${p.code} (${p.location})`).join(', ')}
                  </div>
                `}
            </div>
          `}

        ${hol &&
          html`
            <div className="px-2 py-1 rounded-lg bg-amber-50/70 border border-amber-200 text-amber-900 font-medium text-[11px]">
              ${hol.isBufferOnly ? '⚠️ Cách kỳ nghỉ dưới 2 ngày: ' : ''}${getHolidayShortLabel(hol)} (${formatShortRange(hol.start, hol.end)})
            </div>
          `}

        ${hasSun &&
          html`
            <div className="px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium text-[11px]">
              ⚠️ Lịch học có ngày Chủ nhật (quy tắc: học T2–T7, Chủ nhật nghỉ)
            </div>
          `}

        ${diffNote &&
          html`
            <div className="px-2 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-[11px]">
              ✏️ ${diffNote}
            </div>
          `}
      </div>
    </div>
  `;
}
