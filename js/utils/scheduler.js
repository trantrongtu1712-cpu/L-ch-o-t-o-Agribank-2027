// ============================================================================
// AUDIENCE GROUP COLORS, MULTI-LANE STACKING, DUAL CONFLICT ENGINE (VENUE +
// AUDIENCE), DIFF TRACKER & KPI CALCULATOR
// ============================================================================

import {
  dateToDayIndex,
  dayIndexToISO,
  diffDaysInclusive,
  formatShortRange,
  getMonthFromISO,
  getOverlappingHoliday,
  hasSundayInRange,
} from './dateUtils.js';

export function isHybridClass(cls) {
  return String(cls?.mode || '').toLowerCase().includes('kết hợp');
}

export function isSchoolFacultyClass(cls) {
  const pc = String(cls?.programCode || '').toUpperCase();
  const code = String(cls?.code || '').toUpperCase();
  return pc.includes('BHCS') || code.includes('BHCS') || pc.includes('HNAG') || code.includes('HNAG');
}

/**
 * Automatically renumbers class sequence codes (01, 02, 03, ...) in strict chronological order
 * within each program / module group (e.g., GS-PCRT/27-01, GS-PCRT/27-02; QH-PĐV/27-01-HP1..06-HP1).
 * Preserves `cls.id` so all learner allocations stay 100% bound to the exact class!
 */
export function renumberClassesChronologically(classes, { syncBaselineCodes = false } = {}) {
  if (!Array.isArray(classes) || classes.length === 0) return classes;

  const groups = new Map(); // `${prefix}||${suffix}` -> [{ idx, cls, prefix, oldNum, suffix }]
  classes.forEach((cls, idx) => {
    const rawCode = String(cls?.code || '').trim();
    const m = rawCode.match(/^(.+\/\d{2})-(\d+)(.*)$/);
    if (!m) return;
    const prefix = m[1];
    const oldNum = parseInt(m[2], 10) || 0;
    const rawSuffix = m[3] || '';
    const suffix = rawSuffix === '-COPY' ? '' : rawSuffix;
    const key = `${prefix}||${suffix}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ idx, cls, prefix, oldNum, suffix });
  });

  const codeUpdates = new Map(); // idx -> newCode
  for (const items of groups.values()) {
    items.sort((a, b) => {
      if (a.cls.startDate !== b.cls.startDate) {
        return a.cls.startDate < b.cls.startDate ? -1 : 1;
      }
      if (a.cls.endDate !== b.cls.endDate) {
        return a.cls.endDate < b.cls.endDate ? -1 : 1;
      }
      if (a.oldNum !== b.oldNum) return a.oldNum - b.oldNum;
      return String(a.cls.id || '').localeCompare(String(b.cls.id || ''));
    });

    items.forEach((item, seqIdx) => {
      const seqStr = String(seqIdx + 1).padStart(2, '0');
      const newCode = `${item.prefix}-${seqStr}${item.suffix}`;
      if (newCode !== item.cls.code) {
        codeUpdates.set(item.idx, newCode);
      }
    });
  }

  if (codeUpdates.size === 0) return classes;

  return classes.map((cls, idx) => {
    const newCode = codeUpdates.get(idx);
    if (!newCode) return cls;
    const updated = { ...cls, code: newCode };
    if (syncBaselineCodes && cls.original) {
      const sameSchedule =
        cls.location === cls.original.location &&
        cls.startDate === cls.original.startDate &&
        cls.endDate === cls.original.endDate;
      if (sameSchedule) {
        updated.original = { ...cls.original, code: newCode };
      }
    }
    return updated;
  });
}

// 15 Nhóm đối tượng / Lĩnh vực nghiệp vụ theo Kế hoạch Đào tạo Agribank 2027
export const AUDIENCE_SECTIONS = {
  I: {
    key: 'I',
    short: 'LĐ Cấp cao',
    label: 'I. Lãnh đạo cấp cao Agribank',
    category: 'Lãnh đạo',
    bg: '#881337',
    border: '#6B0F2B',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  II: {
    key: 'II',
    short: 'LĐ Đơn vị',
    label: 'II. Lãnh đạo đơn vị',
    category: 'Lãnh đạo',
    bg: '#C81E46',
    border: '#9E1436',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  III: {
    key: 'III',
    short: 'LĐ CN loại II',
    label: 'III. Lãnh đạo Chi nhánh loại II',
    category: 'Lãnh đạo',
    bg: '#EA580C',
    border: '#C2410C',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  IV: {
    key: 'IV',
    short: 'LĐ Cấp phòng',
    label: 'IV. Lãnh đạo cấp phòng',
    category: 'Lãnh đạo',
    bg: '#D97706',
    border: '#B45309',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  V: {
    key: 'V',
    short: 'Nhân viên',
    label: 'V. Nhân viên (Hội nhập / Mới)',
    category: 'Chung',
    bg: '#65A30D',
    border: '#4D7C0F',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  VI: {
    key: 'VI',
    short: 'Chung NLĐ',
    label: 'VI. Đào tạo chung Người lao động',
    category: 'Chung',
    bg: '#059669',
    border: '#047857',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  VII: {
    key: 'VII',
    short: 'Tín dụng',
    label: 'VII. Nghiệp vụ Tín dụng',
    category: 'Nghiệp vụ',
    bg: '#1D4ED8',
    border: '#1E40AF',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  VIII: {
    key: 'VIII',
    short: 'Kế toán',
    label: 'VIII. Nghiệp vụ Kế toán',
    category: 'Nghiệp vụ',
    bg: '#0284C7',
    border: '#0369A1',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  IX: {
    key: 'IX',
    short: 'KTGSNB & Pháp chế',
    label: 'IX. KTGS nội bộ & Pháp chế',
    category: 'Nghiệp vụ',
    bg: '#4F46E5',
    border: '#3730A3',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  X: {
    key: 'X',
    short: 'KH & QLRR',
    label: 'X. Kế hoạch & Quản lý rủi ro',
    category: 'Nghiệp vụ',
    bg: '#7C3AED',
    border: '#5B21B6',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  XI: {
    key: 'XI',
    short: 'TTQT & TTTM',
    label: 'XI. Thanh toán QT & Tài trợ TM',
    category: 'Nghiệp vụ',
    bg: '#0D9488',
    border: '#0F766E',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  XII: {
    key: 'XII',
    short: 'Nhân sự & TH',
    label: 'XII. Nhân sự, Tổng hợp, CNTT...',
    category: 'Nghiệp vụ',
    bg: '#334155',
    border: '#1E293B',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  XIII: {
    key: 'XIII',
    short: 'MKT & CSKH',
    label: 'XIII. Marketing, Truyền thông, CSKH',
    category: 'Nghiệp vụ',
    bg: '#DB2777',
    border: '#BE185D',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  XIV: {
    key: 'XIV',
    short: 'Đặc thù / CG',
    label: 'XIV. Nghiệp vụ đặc thù, chuyên gia',
    category: 'Chuyên sâu',
    bg: '#92400E',
    border: '#78350F',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  XV: {
    key: 'XV',
    short: 'NLĐ & Khách hàng',
    label: 'XV. NLĐ Agribank & Khách hàng',
    category: 'Mở rộng',
    bg: '#007A33',
    border: '#005F27',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  XVI: {
    key: 'XVI',
    short: 'TT Tự chọn',
    label: 'XVI. Chương trình trực tuyến tự chọn',
    category: 'Trực tuyến',
    bg: '#9333EA',
    border: '#7E22CE',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
  XVII: {
    key: 'XVII',
    short: 'Chuyển giao ĐV',
    label: 'XVII. Chuyển giao đơn vị tự đào tạo',
    category: 'Chuyển giao',
    bg: '#475569',
    border: '#334155',
    text: '#FFFFFF',
    defaultCheckConflict: true,
  },
};

export const AUDIENCE_SECTION_LIST = Object.values(AUDIENCE_SECTIONS);

export function getAudienceStyle(sectionKey) {
  return (
    AUDIENCE_SECTIONS[sectionKey] || {
      key: sectionKey || 'KHAC',
      short: sectionKey || 'Khác',
      label: sectionKey ? `Mục ${sectionKey}` : 'Nhóm khác / Phát sinh',
      category: 'Khác',
      bg: '#64748B',
      border: '#475569',
      text: '#FFFFFF',
      defaultCheckConflict: true,
    }
  );
}

// Keep Phân nhóm A/B/C/D metadata for secondary filter & modal
export const GROUP_META = {
  A: { key: 'A', label: 'Nhóm A', desc: 'Chương trình trọng tâm / Bắt buộc', bg: '#AE1C3F', border: '#8E1432', text: '#FFFFFF' },
  B: { key: 'B', label: 'Nhóm B', desc: 'Bồi dưỡng nâng cao / Lãnh đạo', bg: '#1D4ED8', border: '#1E40AF', text: '#FFFFFF' },
  C: { key: 'C', label: 'Nhóm C', desc: 'Chuyên sâu nghiệp vụ / Chuyển đổi số', bg: '#007A33', border: '#005F27', text: '#FFFFFF' },
  D: { key: 'D', label: 'Nhóm D', desc: 'Chuyên đề đặc thù / Khách hàng', bg: '#D97706', border: '#B45309', text: '#FFFFFF' },
  'Tổng hợp': { key: 'Tổng hợp', label: 'Tổng hợp', desc: 'Chương trình tổng hợp / Tự chọn', bg: '#6D28D9', border: '#5B21B6', text: '#FFFFFF' },
};

export function getGroupStyle(group) {
  return GROUP_META[group] || GROUP_META.A;
}

/**
 * Checks whether a class has been modified relative to its original state (or newly added).
 */
export function isClassModified(cls) {
  if (cls.isAdded) return true;
  if (!cls.original) return false;
  return (
    cls.location !== cls.original.location ||
    cls.startDate !== cls.original.startDate ||
    cls.endDate !== cls.original.endDate ||
    cls.code !== cls.original.code
  );
}

/**
 * Produces a concise Vietnamese change note comparing current vs original state.
 */
export function getClassDiffNote(cls) {
  if (cls.isAdded) return 'Thêm lớp mới';
  if (!cls.original) return '';
  const parts = [];
  if (cls.location !== cls.original.location) {
    parts.push(`Đổi địa điểm: ${cls.original.location} → ${cls.location}`);
  }
  if (cls.startDate !== cls.original.startDate || cls.endDate !== cls.original.endDate) {
    parts.push(
      `Dời lịch: ${formatShortRange(cls.original.startDate, cls.original.endDate)} → ${formatShortRange(cls.startDate, cls.endDate)}`
    );
  }
  const origDur = diffDaysInclusive(cls.original.startDate, cls.original.endDate);
  const curDur = diffDaysInclusive(cls.startDate, cls.endDate);
  if (origDur !== curDur) {
    parts.push(`Thời lượng: ${origDur} → ${curDur} ngày`);
  }
  if (cls.code !== cls.original.code) {
    parts.push(`Đổi mã: ${cls.original.code} → ${cls.code}`);
  }
  return parts.join('; ');
}

/**
 * Multi-lane stacking (interval graph coloring):
 * Guarantees NO two event bars at the same location overlap visually.
 */
export function assignLanes(locClasses, minVisualDays = 1) {
  if (!locClasses || locClasses.length === 0) {
    return { items: [], laneCount: 1 };
  }
  const sorted = [...locClasses].sort((a, b) => {
    if (a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
    if (a.endDate !== b.endDate) return a.endDate > b.endDate ? -1 : 1;
    return a.code.localeCompare(b.code);
  });

  const laneEndIdx = [];
  const positioned = [];

  for (const cls of sorted) {
    const sIdx = dateToDayIndex(cls.startDate);
    const eIdx = dateToDayIndex(cls.endDate);
    const visualEndIdx = Math.max(eIdx, sIdx + Math.max(1, minVisualDays) - 1);
    let assigned = -1;
    for (let l = 0; l < laneEndIdx.length; l++) {
      if (sIdx > laneEndIdx[l]) {
        assigned = l;
        laneEndIdx[l] = visualEndIdx;
        break;
      }
    }
    if (assigned === -1) {
      assigned = laneEndIdx.length;
      laneEndIdx.push(visualEndIdx);
    }
    positioned.push({
      ...cls,
      lane: assigned,
      startIdx: sIdx,
      endIdx: eIdx,
      spanDays: Math.max(1, eIdx - sIdx + 1),
    });
  }

  return {
    items: positioned,
    laneCount: Math.max(1, laneEndIdx.length),
  };
}

/**
 * DUAL CONFLICT DETECTION ENGINE (5-RULE AGRIBANK 2027 COMPLIANCE)
 * 1. Venue Conflicts:
 *    - Hà Nội: default threshold >= 4 (allows up to 3 overlapping classes)
 *    - Other physical venues: threshold >= 2 (max 1 class at a time) + 2-day turnaround gap check (next.start - prev.end >= 3)
 * 2. Audience Conflicts (Trùng nhóm đối tượng học):
 *    - Allows up to 2 overlapping classes of the same audience ONLY IF they are in 2 DIFFERENT regions (Bắc / Trung / Nam) AND neither is Hybrid (Kết hợp toàn quốc).
 *    - Flags conflict if >= 2 same-audience classes overlap in the SAME region, OR >= 3 overlap nationwide, OR a Hybrid class overlaps another same-audience class!
 */
export function detectConflicts(
  classes,
  locations,
  {
    defaultThreshold = 2,
    locationThresholds = { 'Hà Nội': 4 },
    includeOnlineConflicts = false,
    audienceThreshold = 2,
    includeOnlineInAudience = false,
    disabledAudienceSections = {},
    enforceTwoDayGap = true,
  } = {}
) {
  const locMap = new Map(locations.map((l) => [l.id, l]));

  // ---- 1. VENUE CONFLICTS (OVERLAP + 2-DAY TURNAROUND GAP FOR NON-HN) ----
  const byLoc = new Map();
  for (const cls of classes) {
    const locMeta = locMap.get(cls.location);
    if (locMeta && locMeta.isOnline && !includeOnlineConflicts) continue;
    if (!byLoc.has(cls.location)) byLoc.set(cls.location, []);
    byLoc.get(cls.location).push(cls);
  }

  const venueClusters = [];
  const venueConflictClassIds = new Set();
  const conflictCountByLocation = new Map();
  let venueSeq = 1;

  for (const loc of locations) {
    const locClasses = byLoc.get(loc.id);
    if (!locClasses || locClasses.length < 2) continue;

    const threshold = Math.max(2, Number(locationThresholds[loc.id] || defaultThreshold));
    const dayMap = new Map();
    for (const cls of locClasses) {
      const s = dateToDayIndex(cls.startDate);
      const e = dateToDayIndex(cls.endDate);
      for (let d = s; d <= e; d++) {
        if (!dayMap.has(d)) dayMap.set(d, []);
        dayMap.get(d).push(cls);
      }
    }

    const hotDays = Array.from(dayMap.entries())
      .filter(([, list]) => list.length >= threshold)
      .sort((a, b) => a[0] - b[0]);

    let cur = null;
    const finalizeVenue = (c) => {
      const involved = Array.from(c.classMap.values()).sort((a, b) => a.startDate.localeCompare(b.startDate));
      for (const item of involved) venueConflictClassIds.add(item.id);
      conflictCountByLocation.set(c.location, (conflictCountByLocation.get(c.location) || 0) + 1);
      return {
        id: c.id,
        type: 'venue',
        reason: 'overlap',
        location: c.location,
        region: c.region,
        threshold: c.threshold,
        startDate: dayIndexToISO(c.startIdx),
        endDate: dayIndexToISO(c.endIdx),
        startIdx: c.startIdx,
        endIdx: c.endIdx,
        maxOverlap: c.maxOverlap,
        classIds: involved.map((x) => x.id),
        classes: involved,
      };
    };

    for (const [dayIdx, list] of hotDays) {
      if (!cur || dayIdx > cur.endIdx + 1) {
        if (cur) venueClusters.push(finalizeVenue(cur));
        cur = {
          id: `VCONF-${venueSeq++}`,
          location: loc.id,
          region: loc.region,
          threshold,
          startIdx: dayIdx,
          endIdx: dayIdx,
          maxOverlap: list.length,
          classMap: new Map(list.map((c) => [c.id, c])),
        };
      } else {
        cur.endIdx = dayIdx;
        cur.maxOverlap = Math.max(cur.maxOverlap, list.length);
        for (const c of list) cur.classMap.set(c.id, c);
      }
    }
    if (cur) venueClusters.push(finalizeVenue(cur));

    // Check 2-day turnaround gap for single-class venues (threshold === 2, i.e., non-Hà Nội)
    if (enforceTwoDayGap && threshold === 2 && !loc.isOnline) {
      const sortedLoc = [...locClasses].sort((a, b) => a.startDate.localeCompare(b.startDate));
      for (let i = 0; i < sortedLoc.length - 1; i++) {
        const a = sortedLoc[i];
        const b = sortedLoc[i + 1];
        const aEnd = dateToDayIndex(a.endDate);
        const bStart = dateToDayIndex(b.startDate);
        const gapEmptyDays = bStart - aEnd - 1;
        // Overlapping pairs (gapEmptyDays < 0) are already caught above; catch 0 or 1 empty day here!
        if (gapEmptyDays >= 0 && gapEmptyDays < 2) {
          venueConflictClassIds.add(a.id);
          venueConflictClassIds.add(b.id);
          conflictCountByLocation.set(loc.id, (conflictCountByLocation.get(loc.id) || 0) + 1);
          venueClusters.push({
            id: `VCONF-${venueSeq++}`,
            type: 'venue',
            reason: 'gap',
            gapEmptyDays,
            location: loc.id,
            region: loc.region,
            threshold,
            startDate: a.endDate,
            endDate: b.startDate,
            startIdx: aEnd,
            endIdx: bStart,
            maxOverlap: 2,
            classIds: [a.id, b.id],
            classes: [a, b],
          });
        }
      }
    }
  }

  venueClusters.sort((a, b) => (a.startIdx !== b.startIdx ? a.startIdx - b.startIdx : b.maxOverlap - a.maxOverlap));

  // ---- 2. AUDIENCE CONFLICTS (RULE 4 & 5: CROSS-REGION ALLOWANCE & HYBRID NATIONWIDE) ----
  const bySec = new Map();
  for (const cls of classes) {
    const sec = cls.section || '';
    if (!sec || disabledAudienceSections[sec]) continue;
    const locMeta = locMap.get(cls.location);
    if (locMeta && locMeta.isOnline && !includeOnlineInAudience) continue;
    if (!bySec.has(sec)) bySec.set(sec, []);
    bySec.get(sec).push(cls);
  }

  const audienceClusters = [];
  const audienceConflictClassIds = new Set();
  const conflictCountBySection = new Map();
  let audSeq = 1;
  // Max allowed simultaneous classes of same audience across different regions (default 2)
  const maxCrossRegionAllowed = Math.max(1, Number(audienceThreshold || 2));

  for (const [secKey, secClasses] of bySec.entries()) {
    if (secClasses.length < 2) continue;
    const secMeta = getAudienceStyle(secKey);

    const dayMap = new Map();
    for (const cls of secClasses) {
      const s = dateToDayIndex(cls.startDate);
      const e = dateToDayIndex(cls.endDate);
      for (let d = s; d <= e; d++) {
        if (!dayMap.has(d)) dayMap.set(d, []);
        dayMap.get(d).push(cls);
      }
    }

    const hotDays = [];
    for (const [dayIdx, list] of dayMap.entries()) {
      if (list.length < 2) continue;
      // Check Rule 4 & 5:
      const regions = list.map((c) => locMap.get(c.location)?.region || 'Khác');
      const hasSameRegionDup = new Set(regions).size < regions.length;
      const exceedsMaxCrossRegion = list.length > maxCrossRegionAllowed;
      const hasHybridConflict = list.some((c) => isHybridClass(c));
      if (hasSameRegionDup || exceedsMaxCrossRegion || hasHybridConflict) {
        const reason = hasHybridConflict
          ? 'Trùng lớp Kết hợp toàn quốc'
          : hasSameRegionDup
          ? 'Trùng cùng Miền'
          : `Vượt quá ${maxCrossRegionAllowed} lớp/ngày`;
        hotDays.push([dayIdx, list, reason]);
      }
    }
    hotDays.sort((a, b) => a[0] - b[0]);

    if (hotDays.length === 0) continue;

    let cur = null;
    const finalizeAud = (c) => {
      const involved = Array.from(c.classMap.values()).sort((a, b) => a.startDate.localeCompare(b.startDate));
      for (const item of involved) audienceConflictClassIds.add(item.id);
      conflictCountBySection.set(c.section, (conflictCountBySection.get(c.section) || 0) + 1);
      const uniqueLocs = Array.from(new Set(involved.map((x) => x.location)));
      return {
        id: c.id,
        type: 'audience',
        reason: c.reason,
        section: c.section,
        sectionShort: secMeta.short,
        sectionLabel: secMeta.label,
        sectionColor: secMeta.bg,
        locationsInvolved: uniqueLocs,
        location: involved[0]?.location || 'Hà Nội',
        threshold: maxCrossRegionAllowed,
        startDate: dayIndexToISO(c.startIdx),
        endDate: dayIndexToISO(c.endIdx),
        startIdx: c.startIdx,
        endIdx: c.endIdx,
        maxOverlap: c.maxOverlap,
        classIds: involved.map((x) => x.id),
        classes: involved,
      };
    };

    for (const [dayIdx, list, reason] of hotDays) {
      if (!cur || dayIdx > cur.endIdx + 1) {
        if (cur) audienceClusters.push(finalizeAud(cur));
        cur = {
          id: `ACONF-${audSeq++}`,
          section: secKey,
          reason,
          startIdx: dayIdx,
          endIdx: dayIdx,
          maxOverlap: list.length,
          classMap: new Map(list.map((c) => [c.id, c])),
        };
      } else {
        cur.endIdx = dayIdx;
        cur.maxOverlap = Math.max(cur.maxOverlap, list.length);
        for (const c of list) cur.classMap.set(c.id, c);
      }
    }
    if (cur) audienceClusters.push(finalizeAud(cur));
  }

  // ---- 3. LIVE CHECK: TRƯỜNG ĐTCB FACULTY (SP-BHCS & NV-HNAG) ----
  const facClasses = classes
    .filter((c) => !locMap.get(c.location)?.isOnline && isSchoolFacultyClass(c))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (let i = 0; i < facClasses.length - 1; i++) {
    const a = facClasses[i];
    const b = facClasses[i + 1];
    const aEnd = dateToDayIndex(a.endDate);
    const bStart = dateToDayIndex(b.startDate);
    const regA = locMap.get(a.location)?.region || '';
    const regB = locMap.get(b.location)?.region || '';
    const sameReg = regA === regB;
    const reqEmptyDays = sameReg ? 1 : 2;
    const gapEmpty = bStart - aEnd - 1;
    if (gapEmpty < reqEmptyDays) {
      audienceConflictClassIds.add(a.id);
      audienceConflictClassIds.add(b.id);
      audienceClusters.push({
        id: `ACONF-${audSeq++}`,
        type: 'audience',
        reason: gapEmpty < 0
          ? 'Trùng lịch GV Trường ĐTCB (SP-BHCS / NV-HNAG)'
          : `GV Trường ĐTCB cần nghỉ ≥${reqEmptyDays} ngày (${sameReg ? 'cùng Miền' : 'khác Miền'})`,
        section: 'GV-TCB',
        sectionShort: 'GV Trường ĐTCB',
        sectionLabel: 'Giảng viên Trường ĐTCB (SP-BHCS & NV-HNAG)',
        sectionColor: '#AE1C3F',
        locationsInvolved: Array.from(new Set([a.location, b.location])),
        location: a.location,
        threshold: 1,
        startDate: a.startDate,
        endDate: b.endDate,
        startIdx: dateToDayIndex(a.startDate),
        endIdx: dateToDayIndex(b.endDate),
        maxOverlap: 2,
        classIds: [a.id, b.id],
        classes: [a, b],
      });
    }
  }

  // Also check Rule 14: Viện NCĐT (SP-BHCS + NV-HNAG) max 3 classes/month combined
  const facByMonth = new Map();
  for (const fc of facClasses) {
    const m = getMonthFromISO(fc.startDate);
    if (!facByMonth.has(m)) facByMonth.set(m, []);
    facByMonth.get(m).push(fc);
  }
  for (const [m, list] of facByMonth.entries()) {
    if (list.length > 3) {
      for (const item of list) audienceConflictClassIds.add(item.id);
      audienceClusters.push({
        id: `ACONF-${audSeq++}`,
        type: 'audience',
        reason: `Viện NCĐT vượt quá 3 lớp/tháng trong T${String(m).padStart(2, '0')} (${list.length} lớp SP-BHCS + NV-HNAG)`,
        section: 'GV-TCB',
        sectionShort: 'GV Viện NCĐT',
        sectionLabel: 'Giảng viên Viện NCĐT (SP-BHCS & NV-HNAG)',
        sectionColor: '#AE1C3F',
        locationsInvolved: Array.from(new Set(list.map((x) => x.location))),
        location: list[0].location,
        threshold: 3,
        startDate: list[0].startDate,
        endDate: list[list.length - 1].endDate,
        startIdx: dateToDayIndex(list[0].startDate),
        endIdx: dateToDayIndex(list[list.length - 1].endDate),
        maxOverlap: list.length,
        classIds: list.map((x) => x.id),
        classes: list,
      });
    }
  }

  // ---- 4. LIVE CHECK: HYBRID NATIONWIDE EXCLUSIVITY (MAX 1 HYBRID/DAY) ----
  const hybDayMap = new Map();
  for (const cls of classes) {
    if (locMap.get(cls.location)?.isOnline || !isHybridClass(cls)) continue;
    const s = dateToDayIndex(cls.startDate);
    const e = dateToDayIndex(cls.endDate);
    for (let d = s; d <= e; d++) {
      if (!hybDayMap.has(d)) hybDayMap.set(d, []);
      hybDayMap.get(d).push(cls);
    }
  }
  const hybHotDays = Array.from(hybDayMap.entries())
    .filter(([, list]) => list.length >= 2)
    .sort((a, b) => a[0] - b[0]);
  let hCur = null;
  const finalizeHyb = (c) => {
    const involved = Array.from(c.classMap.values()).sort((a, b) => a.startDate.localeCompare(b.startDate));
    for (const item of involved) audienceConflictClassIds.add(item.id);
    return {
      id: `ACONF-${audSeq++}`,
      type: 'audience',
      reason: 'Trùng 2+ lớp Kết hợp toàn quốc (nên chỉ 1 lớp/ngày)',
      section: 'HYBRID',
      sectionShort: '🌐 Lớp Kết hợp',
      sectionLabel: 'Lớp Kết hợp toàn quốc (Trực tiếp + Trực tuyến)',
      sectionColor: '#0891B2',
      locationsInvolved: Array.from(new Set(involved.map((x) => x.location))),
      location: involved[0]?.location || 'Hà Nội',
      threshold: 1,
      startDate: dayIndexToISO(c.startIdx),
      endDate: dayIndexToISO(c.endIdx),
      startIdx: c.startIdx,
      endIdx: c.endIdx,
      maxOverlap: c.maxOverlap,
      classIds: involved.map((x) => x.id),
      classes: involved,
    };
  };
  for (const [dayIdx, list] of hybHotDays) {
    if (!hCur || dayIdx > hCur.endIdx + 1) {
      if (hCur) audienceClusters.push(finalizeHyb(hCur));
      hCur = { startIdx: dayIdx, endIdx: dayIdx, maxOverlap: list.length, classMap: new Map(list.map((c) => [c.id, c])) };
    } else {
      hCur.endIdx = dayIdx;
      hCur.maxOverlap = Math.max(hCur.maxOverlap, list.length);
      for (const c of list) hCur.classMap.set(c.id, c);
    }
  }
  if (hCur) audienceClusters.push(finalizeHyb(hCur));

  audienceClusters.sort((a, b) => (a.startIdx !== b.startIdx ? a.startIdx - b.startIdx : b.maxOverlap - a.maxOverlap));

  const allConflictingClassIds = new Set([...venueConflictClassIds, ...audienceConflictClassIds]);

  return {
    clusters: venueClusters,
    venueClusters,
    audienceClusters,
    conflictingClassIds: venueConflictClassIds,
    venueConflictClassIds,
    audienceConflictClassIds,
    allConflictingClassIds,
    conflictCountByLocation,
    conflictCountBySection,
  };
}

/**
 * Computes real-time KPI summary metrics.
 */
export function computeKpis(classes, locations, conflictReport, holidays) {
  const monthCounts = new Array(13).fill(0);
  const activeLocs = new Set();
  let modifiedCount = 0;
  let holidayWarningCount = 0;
  let sundayWarningCount = 0;
  let physicalCount = 0;
  let hybridCount = 0;
  let onlineCount = 0;
  const onlineIds = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));

  for (const cls of classes) {
    const m = getMonthFromISO(cls.startDate);
    if (m >= 1 && m <= 12) monthCounts[m]++;
    activeLocs.add(cls.location);
    if (isClassModified(cls)) modifiedCount++;
    if (onlineIds.has(cls.location)) {
      onlineCount++;
    } else {
      physicalCount++;
      if (isHybridClass(cls)) hybridCount++;
      if (getOverlappingHoliday(cls.startDate, cls.endDate, holidays, 2)) holidayWarningCount++;
      if (hasSundayInRange(cls.startDate, cls.endDate)) sundayWarningCount++;
    }
  }

  let peakMonth = 1;
  let peakMonthCount = 0;
  for (let m = 1; m <= 12; m++) {
    if (monthCounts[m] > peakMonthCount) {
      peakMonthCount = monthCounts[m];
      peakMonth = m;
    }
  }

  return {
    totalClasses: classes.length,
    physicalCount,
    hybridCount,
    onlineCount,
    activeLocationsCount: activeLocs.size,
    totalLocationsCount: locations.length,
    peakMonth,
    peakMonthCount,
    conflictCount: conflictReport.venueClusters.length,
    venueConflictCount: conflictReport.venueClusters.length,
    audienceConflictCount: conflictReport.audienceClusters.length,
    totalConflictCount: conflictReport.venueClusters.length + conflictReport.audienceClusters.length,
    conflictingClassesCount: conflictReport.venueConflictClassIds.size,
    audienceConflictingClassesCount: conflictReport.audienceConflictClassIds.size,
    modifiedCount,
    holidayWarningCount,
    sundayWarningCount,
    monthCounts,
  };
}
