// ============================================================================
// DATE & 2027 CALENDAR TIMELINE UTILITIES (UTC-safe YYYY-MM-DD math)
// ============================================================================

export const YEAR = 2027;
export const YEAR_START = '2027-01-01';
export const YEAR_END = '2027-12-31';
export const TOTAL_DAYS_2027 = 365; // 2027 is not a leap year

export function parseISO(iso) {
  if (!iso || typeof iso !== 'string') return new Date(Date.UTC(2027, 0, 1));
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y || 2027, (m || 1) - 1, d || 1));
}

export function toISO(dt) {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dateToDayIndex(iso) {
  const start = parseISO(YEAR_START);
  const cur = parseISO(iso);
  return Math.round((cur - start) / 86400000);
}

export function dayIndexToISO(idx) {
  const clamped = Math.max(0, Math.min(TOTAL_DAYS_2027 - 1, Math.round(idx)));
  const dt = new Date(Date.UTC(YEAR, 0, 1 + clamped));
  return toISO(dt);
}

export function addDaysISO(iso, delta) {
  const dt = parseISO(iso);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return toISO(dt);
}

export function clampDate2027(iso) {
  if (iso < YEAR_START) return YEAR_START;
  if (iso > YEAR_END) return YEAR_END;
  return iso;
}

export function diffDaysInclusive(startISO, endISO) {
  const s = parseISO(startISO);
  const e = parseISO(endISO);
  return Math.max(1, Math.round((e - s) / 86400000) + 1);
}

export function getMonthFromISO(iso) {
  return Number((iso || '2027-01-01').slice(5, 7));
}

export function getQuarterFromMonth(m) {
  return Math.ceil(m / 3);
}

export function formatVNDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatShortDate(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

export function formatShortRange(startISO, endISO) {
  if (!startISO) return '';
  if (!endISO || startISO === endISO) return formatShortDate(startISO);
  const [, sm, sd] = startISO.split('-');
  const [, em, ed] = endISO.split('-');
  if (sm === em) return `${sd}-${ed}/${sm}`;
  return `${sd}/${sm}-${ed}/${em}`;
}

export function getDayOfWeekVN(iso) {
  const dow = parseISO(iso).getUTCDay();
  return ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][dow];
}

export function isWeekendDayIndex(dayIdx) {
  const dt = new Date(Date.UTC(YEAR, 0, 1 + dayIdx));
  const dow = dt.getUTCDay();
  return dow === 0 || dow === 6;
}

/**
 * Builds the 2-tier 2027 calendar structure:
 * - 12 Months (Tháng 01/2027 .. Tháng 12/2027) with exact startDayIdx and dayCount
 * - Weekly columns inside each month (T1..T5, Monday-anchored or clipped cleanly at month boundaries
 *   so month headers and week columns align 100% pixel-perfect!)
 */
export function buildCalendar2027(holidays = []) {
  const months = [];
  const weeks = [];
  const days = [];
  let cursor = 0;

  // Build holiday day lookup
  const holidayByDayISO = new Map();
  for (const h of holidays || []) {
    let cur = h.start;
    while (cur <= h.end) {
      holidayByDayISO.set(cur, h);
      cur = addDaysISO(cur, 1);
    }
  }

  const dowNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

  for (let m = 1; m <= 12; m++) {
    const daysInMonth = new Date(Date.UTC(YEAR, m, 0)).getUTCDate();
    const monthStartIdx = cursor;
    const monthWeeks = [];

    for (let dd = 1; dd <= daysInMonth; dd++) {
      const dt = new Date(Date.UTC(YEAR, m - 1, dd));
      const iso = toISO(dt);
      const dow = dt.getUTCDay();
      days.push({
        dayIdx: monthStartIdx + (dd - 1),
        iso,
        month: m,
        day: dd,
        dow,
        dowLabel: dowNames[dow],
        isWeekend: dow === 0 || dow === 6,
        isMonthStart: dd === 1,
        isMonthEnd: dd === daysInMonth,
        holiday: holidayByDayISO.get(iso) || null,
      });
    }

    // Split month into calendar weeks (Mon..Sun blocks clipped to month, matching Agribank timeline style)
    let d = 1;
    let wkNum = 1;
    while (d <= daysInMonth) {
      const startDt = new Date(Date.UTC(YEAR, m - 1, d));
      const dow = startDt.getUTCDay(); // 0=Sun, 1=Mon ... 6=Sat
      const daysUntilSun = dow === 0 ? 0 : 7 - dow;
      const endD = Math.min(daysInMonth, d + daysUntilSun);
      const span = endD - d + 1;

      const startISO = toISO(startDt);
      const endISO = toISO(new Date(Date.UTC(YEAR, m - 1, endD)));
      const wkObj = {
        id: `M${m}-T${wkNum}`,
        month: m,
        weekInMonth: wkNum,
        label: `T${wkNum}`,
        rangeLabel: d === endD ? `${d}/${m}` : `${d}-${endD}`,
        fullRangeLabel: `${String(d).padStart(2, '0')}-${String(endD).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
        startDayIdx: monthStartIdx + (d - 1),
        dayCount: span,
        startISO,
        endISO,
      };
      monthWeeks.push(wkObj);
      weeks.push(wkObj);
      d = endD + 1;
      wkNum++;
    }

    months.push({
      month: m,
      quarter: Math.ceil(m / 3),
      label: `Tháng ${String(m).padStart(2, '0')}/2027`,
      shortLabel: `T${m}/2027`,
      startDayIdx: monthStartIdx,
      dayCount: daysInMonth,
      weeks: monthWeeks,
    });

    cursor += daysInMonth;
  }

  return { months, weeks, days, totalDays: TOTAL_DAYS_2027 };
}

/**
 * Checks if a date range intersects any 2027 Vietnamese public holiday (or optional ±bufferDays around it).
 */
export function getOverlappingHoliday(startISO, endISO, holidays = [], bufferDays = 0) {
  for (const h of holidays) {
    const hStart = bufferDays > 0 ? addDaysISO(h.start, -bufferDays) : h.start;
    const hEnd = bufferDays > 0 ? addDaysISO(h.end, bufferDays) : h.end;
    if (startISO <= hEnd && endISO >= hStart) {
      const isDirect = startISO <= h.end && endISO >= h.start;
      return { ...h, isDirect, isBufferOnly: !isDirect };
    }
  }
  return null;
}

/**
 * Checks whether a date range includes a Sunday (Chủ nhật nghỉ).
 */
export function hasSundayInRange(startISO, endISO) {
  let cur = startISO;
  while (cur <= endISO) {
    if (parseISO(cur).getUTCDay() === 0) return true;
    cur = addDaysISO(cur, 1);
  }
  return false;
}
