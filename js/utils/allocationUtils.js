// ============================================================================
// LEARNER ALLOCATION ENGINE, WEEKLY UNIT LOAD MONITOR & ORG RESTRUCTURING
// Supports:
//  - Progressive Water-Filling Trim (cuts huge-demand units fairly to 70-80% targets)
//  - Relaxed caps for Hybrid (Kết hợp toàn quốc) & Saturday classes
//  - Weekly Unit Load Heatmap (separating Weekday Direct vs Hybrid/Saturday)
//  - Unit Rename / Merge (Sáp nhập cộng dồn chỉ tiêu) / Dissolve (Giải thể & chuyển chỉ tiêu)
// ============================================================================

import { addDaysISO, parseISO } from './dateUtils.js';
import { isHybridClass } from './scheduler.js';

export const EXTERNAL_AREA = 'Đơn vị ngoài hệ thống, công ty, CN nước ngoài';
export const INTERNAL_AREAS = ['Hà Nội', 'Miền Bắc', 'Miền Trung', 'TPHCM', 'Đông Tây Nam Bộ'];
export const AREA_LIST = [...INTERNAL_AREAS, EXTERNAL_AREA];

const AREA_INDEX_MAP = new Map(AREA_LIST.map((a, i) => [a, i]));
const HN_TOP_PRIORITY = {
  ubns: 1,
  ubqlrr: 2,
  'ủy ban chính sách': 3,
  'uỷ ban chính sách': 3,
  'ủy ban đầu tư': 4,
  'uỷ ban đầu tư': 4,
  'ktnb và tkth (ban kiểm soát)': 5,
  'ban kiểm soát': 5,
};
const EXTERNAL_PRIORITY = {
  amc: 1,
  abic: 2,
  'ngân hàng nhà nước': 3,
  'cn campuchia': 4,
};

export function stripNumericUnitPrefix(name) {
  return String(name || '')
    .replace(/^\d{3,4}\s*[-–]\s*/, '')
    .trim();
}

export function sortUnitsCanonical(list) {
  return [...(list || [])].sort((a, b) => {
    const ao = AREA_INDEX_MAP.has(a.area) ? AREA_INDEX_MAP.get(a.area) : 99;
    const bo = AREA_INDEX_MAP.has(b.area) ? AREA_INDEX_MAP.get(b.area) : 99;
    if (ao !== bo) return ao - bo;
    const na = String(a.name || '').trim().toLowerCase();
    const nb = String(b.name || '').trim().toLowerCase();
    if (a.area === 'Hà Nội') {
      const pa = HN_TOP_PRIORITY[na] || 0;
      const pb = HN_TOP_PRIORITY[nb] || 0;
      if (pa || pb) {
        if (pa && pb) return pa - pb;
        return pa ? -1 : 1;
      }
      const ta = a.isTSC ? 0 : 1;
      const tb = b.isTSC ? 0 : 1;
      if (ta !== tb) return ta - tb;
      return String(a.name || '').localeCompare(String(b.name || ''), 'vi');
    }
    if (a.area === EXTERNAL_AREA) {
      const pa = EXTERNAL_PRIORITY[na] || 99;
      const pb = EXTERNAL_PRIORITY[nb] || 99;
      if (pa !== pb) return pa - pb;
      return String(a.name || '').localeCompare(String(b.name || ''), 'vi');
    }
    const ta = a.isTSC ? 0 : 1;
    const tb = b.isTSC ? 0 : 1;
    if (ta !== tb) return ta - tb;
    return String(a.name || '').localeCompare(String(b.name || ''), 'vi');
  });
}

export const EXCLUDED_ALLOCATION_PROGRAMS = new Set(['LĐ-AI11']);
export const HEAD_ONLY_PROGRAMS = new Set(['LĐ-AIA', 'LĐ-OECD']);
export const HYBRID_MAX_DIRECT_PER_UNIT = 5;
export const HYBRID_MAX_ONLINE_PER_UNIT_CLASS = 20;

export function isHeadOnlyProgram(progMeta, cls = null) {
  if (progMeta?.maxPerUnit === 1) return true;
  const code = progMeta?.programCode || cls?.programCode || '';
  if (HEAD_ONLY_PROGRAMS.has(code)) return true;
  const aud = String(progMeta?.audience || cls?.audience || '').toLowerCase();
  if (!aud) return false;
  const hasHead = aud.includes('trưởng đơn vị');
  const hasOther =
    /quy hoạch|phó|cấp phòng|cán bộ|nhân viên|người lao động|lãnh đạo đơn vị|lãnh đạo chi nhánh|chuyên viên|kiểm soát/.test(
      aud
    );
  return hasHead && !hasOther;
}

// Official Agribank Venue Direct Capacity from 'sức chứa.docx'
export const LOCATION_CAPACITY_META = {
  'Lào Cai': {
    maxDirect: 100,
    venue: 'CSĐT CN Yên Bái (ngõ 31 Lê Văn Tám)',
    detail: 'Hội trường 150 • Ăn 100 • Nghỉ 100',
  },
  'Hải Phòng': {
    maxDirect: 110,
    venue: 'Nhà nghỉ Đồ Sơn (8 Lý Thánh Tông)',
    detail: 'Hội trường 170 • Ăn 120 • Nghỉ 100 (tối đa 110)',
  },
  'Phú Thọ (Tam Đảo)': {
    maxDirect: 70,
    venue: 'Nhà nghỉ Agribank Tam Đảo - Vĩnh Phúc II',
    detail: 'Hội trường 80 • Ăn 100 • Nghỉ 70',
  },
  'Ninh Bình': {
    maxDirect: 110,
    venue: '45 Bạch Đằng (CN Nam Định)',
    detail: 'Hội trường 200 • Ăn 250 • Nghỉ 110',
  },
  'Thanh Hoá': {
    maxDirect: 110,
    venue: 'KS Hương Biển (37 Hồ Xuân Hương, Sầm Sơn)',
    detail: 'Hội trường 350/100 • Ăn 300 • Nghỉ 200 (1 lớp 100–110)',
  },
  'Nghệ An': {
    maxDirect: 110,
    venue: 'Nhà nghỉ Điều dưỡng Cửa Lò (184 Bình Minh)',
    detail: 'Hội trường 200/120 • Ăn 200 • Nghỉ 100 (tối đa 110)',
  },
  'Hà Tĩnh': {
    maxDirect: 100,
    venue: '05 Xô Viết Nghệ Tĩnh & KS Sailing',
    detail: 'Hội trường 100 • Ăn 100 • Nghỉ 54 + thuê ngoài (tối đa 100)',
  },
  'Lâm Đồng': {
    maxDirect: 110,
    venue: 'KS Ngân hàng Dâu tằm tơ (Seri, Bảo Lộc)',
    detail: 'Hội trường 500/200/80 • Ăn 450 • Nghỉ 110',
  },
  'Long Hải': {
    maxDirect: 100,
    venue: 'CSĐT Long Hải (516 Võ Thị Sáu)',
    detail: 'Hội trường 100 • Ăn 150 • Nghỉ 100 (thuê thêm ngoài → 100)',
  },
  'Hà Nội': {
    maxDirect: 100,
    venue: '18 Trần Hữu Dực (525/70) & 36 Đại Từ - Viện NCĐT (66)',
    detail: 'Tòa nhà 18 Trần Hữu Dực & 36 Đại Từ (66 HV) • C3 Phương Liệt không khai thác 2027',
  },
  HCM: {
    maxDirect: 100,
    venue: 'VPĐD MN 2A Phó Đức Chính (200) & 20 Hoàng Diệu (60)',
    detail: 'Hội trường 200 / 60 • Ăn 200 / 60',
  },
  'Đà Nẵng': {
    maxDirect: 100,
    venue: 'VPĐD MT 228 đường 2/9 & KS Minh Toàn Athena',
    detail: 'Hội trường 100 • KS Minh Toàn Athena',
  },
  'Cần Thơ': {
    maxDirect: 100,
    venue: 'KS Ninh Kiều Riverside (02 Hai Bà Trưng)',
    detail: 'Hội trường 100',
  },
  'Bắc Ninh': {
    maxDirect: 100,
    venue: 'Cơ sở đào tạo / Hội trường địa phương',
    detail: 'Sức chứa tiêu chuẩn 100',
  },
  'Nước ngoài (Dự kiến)': {
    maxDirect: 100,
    venue: 'Đào tạo tại nước ngoài',
    detail: 'Theo kế hoạch',
  },
};

export function getClassDirectCapacity(cls) {
  if (!cls) return 100;
  if (cls.location === 'Hà Nội' && (cls.programCode === 'SP-BHCS' || cls.programCode === 'NV-HNAG')) {
    return 66;
  }
  return LOCATION_CAPACITY_META[cls.location]?.maxDirect || 100;
}

export function getClassVenueInfo(cls) {
  const base = LOCATION_CAPACITY_META[cls?.location] || {
    maxDirect: 100,
    venue: cls?.location || '',
    detail: 'Sức chứa tiêu chuẩn 100',
  };
  const maxDirect = getClassDirectCapacity(cls);
  if (cls?.location === 'Hà Nội' && maxDirect === 66) {
    return {
      maxDirect: 66,
      venue: 'Trường Đào tạo cán bộ (Viện NCĐT) — 36 Đại Từ',
      detail: 'Hội trường 66 • Phòng ăn 80',
    };
  }
  return { ...base, maxDirect };
}

export const STRICT_LOC_AREAS = {
  'Hà Nội': ['Hà Nội'],
  HCM: ['TPHCM'],
};

export function isClassAllocatable(cls, onlineSet) {
  if (!cls) return false;
  if (onlineSet && onlineSet.has(cls.location)) return false;
  if (EXCLUDED_ALLOCATION_PROGRAMS.has(cls.programCode)) return false;
  return true;
}

export function isUnitAllowedAtLocation(unit, locName) {
  if (!unit) return false;
  const strict = STRICT_LOC_AREAS[locName];
  if (strict) return strict.includes(unit.area);
  return true;
}

export const LOC_TO_AREAS = {
  'Hà Nội': ['Hà Nội'],
  'Bắc Ninh': ['Miền Bắc', 'Hà Nội'],
  'Lào Cai': ['Miền Bắc', 'Hà Nội'],
  'Ninh Bình': ['Miền Bắc', 'Hà Nội'],
  'Phú Thọ (Tam Đảo)': ['Miền Bắc', 'Hà Nội'],
  'Hải Phòng': ['Miền Bắc', 'Hà Nội'],
  'Thanh Hoá': ['Miền Trung', 'Miền Bắc'],
  'Nghệ An': ['Miền Trung', 'Miền Bắc'],
  'Hà Tĩnh': ['Miền Trung'],
  'Đà Nẵng': ['Miền Trung'],
  'Lâm Đồng': ['Miền Trung', 'Đông Tây Nam Bộ', 'TPHCM'],
  HCM: ['TPHCM'],
  'Long Hải': ['Đông Tây Nam Bộ', 'TPHCM'],
  'Cần Thơ': ['Đông Tây Nam Bộ', 'TPHCM'],
  'Nước ngoài (Dự kiến)': AREA_LIST,
};

export function classIncludesSaturday(cls) {
  if (!cls || !cls.startDate || !cls.endDate) return false;
  let cur = cls.startDate;
  while (cur <= cls.endDate) {
    if (parseISO(cur).getUTCDay() === 6) return true;
    cur = addDaysISO(cur, 1);
  }
  return false;
}

export function getISOWeekKey(iso) {
  const d = parseISO(iso);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getWeekLabelVN(iso) {
  const d = parseISO(iso);
  const dow = d.getUTCDay() || 7;
  const mon = new Date(d.getTime());
  mon.setUTCDate(d.getUTCDate() - (dow - 1));
  const sun = new Date(mon.getTime());
  sun.setUTCDate(mon.getUTCDate() + 6);
  const fmt = (dt) => `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
  return `${fmt(mon)}–${fmt(sun)}`;
}

export function getClassAllocatedTotal(allocations, classId, onlineAllocations = null) {
  let sum = 0;
  const dm = allocations && allocations[classId];
  if (dm) {
    for (const v of Object.values(dm)) sum += Number(v) || 0;
  }
  const om = onlineAllocations && onlineAllocations[classId];
  if (om) {
    for (const v of Object.values(om)) sum += Number(v) || 0;
  }
  return sum;
}

export function getClassAllocatedBreakdown(allocations, onlineAllocations, classId) {
  let direct = 0;
  let online = 0;
  const unitSet = new Set();
  const dm = allocations && allocations[classId];
  if (dm) {
    for (const [uid, v] of Object.entries(dm)) {
      const n = Number(v) || 0;
      if (n > 0) {
        direct += n;
        unitSet.add(uid);
      }
    }
  }
  const om = onlineAllocations && onlineAllocations[classId];
  if (om) {
    for (const [uid, v] of Object.entries(om)) {
      const n = Number(v) || 0;
      if (n > 0) {
        online += n;
        unitSet.add(uid);
      }
    }
  }
  return { direct, online, total: direct + online, unitCount: unitSet.size };
}

export function getProgramAllocatedMap(
  classes,
  allocations,
  programCode,
  excludeClassId = null,
  onlineAllocations = null
) {
  const totals = {};
  for (const cls of classes) {
    if (cls.programCode !== programCode || cls.id === excludeClassId) continue;
    const dm = allocations && allocations[cls.id];
    if (dm) {
      for (const [uid, qty] of Object.entries(dm)) {
        const n = Number(qty) || 0;
        if (n > 0) totals[uid] = (totals[uid] || 0) + n;
      }
    }
    const om = onlineAllocations && onlineAllocations[cls.id];
    if (om) {
      for (const [uid, qty] of Object.entries(om)) {
        const n = Number(qty) || 0;
        if (n > 0) totals[uid] = (totals[uid] || 0) + n;
      }
    }
  }
  return totals;
}

/**
 * Water-filling progressive trim:
 * Cuts oversized unit demands (dozens/hundreds) fairly while protecting small units (1-5 registrants).
 */
export function progressiveTrimMap(demandMap, targetTotal) {
  const entries = Object.entries(demandMap).filter(([, v]) => v > 0);
  const totalRaw = entries.reduce((s, [, v]) => s + v, 0);
  if (totalRaw <= 0 || targetTotal <= 0) return {};
  if (totalRaw <= targetTotal) {
    return Object.fromEntries(entries);
  }

  let lo = 0;
  let hi = Math.max(...entries.map(([, v]) => v));
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) / 2;
    const s = entries.reduce((acc, [, v]) => acc + Math.min(v, mid), 0);
    if (s < targetTotal) lo = mid;
    else hi = mid;
  }
  const cap = (lo + hi) / 2;

  const res = {};
  const remScores = [];
  for (const [uid, v] of entries) {
    const capped = Math.min(v, cap);
    let fl = Math.floor(capped);
    if (fl === 0 && v > 0 && targetTotal >= entries.length) fl = 1;
    res[uid] = fl;
    remScores.push({ uid, frac: capped - fl, left: v - fl });
  }

  let diff = targetTotal - Object.values(res).reduce((a, b) => a + b, 0);
  if (diff > 0) {
    remScores.sort((a, b) => b.frac - a.frac || b.left - a.left);
    for (const item of remScores) {
      if (diff <= 0) break;
      if (res[item.uid] < demandMap[item.uid]) {
        res[item.uid]++;
        diff--;
      }
    }
  } else if (diff < 0) {
    const desc = Object.keys(res).sort((a, b) => res[b] - res[a]);
    let idx = 0;
    while (diff < 0 && desc.length > 0 && idx < desc.length * 10) {
      const uid = desc[idx % desc.length];
      if (res[uid] > 1) {
        res[uid]--;
        diff++;
      }
      idx++;
    }
  }

  const out = {};
  for (const [u, v] of Object.entries(res)) {
    if (v > 0) out[u] = v;
  }
  return out;
}

/**
 * Computes weekly learner load across all active units for all Direct & Hybrid classes.
 */
export function computeUnitWeeklyLoad(
  classes,
  locations,
  units,
  allocations,
  { directLimit = 6, totalLimit = 15 } = {},
  onlineAllocations = {}
) {
  const onlineSet = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));
  const activeUnitMap = new Map(units.filter((u) => u.status === 'active').map((u) => [u.id, u]));

  const weekMeta = new Map();
  const cellMap = new Map();
  const unitMaxDirect = new Map();
  const unitTotalYear = new Map();

  for (const cls of classes) {
    if (!isClassAllocatable(cls, onlineSet)) continue;
    const isHyb = isHybridClass(cls);
    const dMap = (allocations && allocations[cls.id]) || {};
    const oMap = isHyb && onlineAllocations ? onlineAllocations[cls.id] || {} : {};
    const uids = new Set([...Object.keys(dMap), ...Object.keys(oMap)]);
    if (uids.size === 0) continue;

    const wkKey = getISOWeekKey(cls.startDate);
    if (!weekMeta.has(wkKey)) {
      weekMeta.set(wkKey, { key: wkKey, label: getWeekLabelVN(cls.startDate), firstISO: cls.startDate });
    }
    const hasSat = classIncludesSaturday(cls);

    for (const uid of uids) {
      if (!activeUnitMap.has(uid)) continue;
      const directQty = Number(dMap[uid]) || 0;
      const onlineQty = Number(oMap[uid]) || 0;
      const qty = directQty + onlineQty;
      if (qty <= 0) continue;

      const ck = `${uid}|${wkKey}`;
      let cell = cellMap.get(ck);
      if (!cell) {
        cell = { unitId: uid, weekKey: wkKey, directWeekday: 0, hybridOrSat: 0, total: 0, items: [] };
        cellMap.set(ck, cell);
      }
      // Direct attendees on Mon-Fri count toward weekday direct load; Saturday direct + Online count toward relaxed load
      if (directQty > 0) {
        if (hasSat) cell.hybridOrSat += directQty;
        else cell.directWeekday += directQty;
      }
      if (onlineQty > 0) {
        cell.hybridOrSat += onlineQty;
      }
      cell.total += qty;
      cell.items.push({ cls, qty, directQty, onlineQty, isHybrid: isHyb, hasSat });
      unitTotalYear.set(uid, (unitTotalYear.get(uid) || 0) + qty);
      unitMaxDirect.set(uid, Math.max(unitMaxDirect.get(uid) || 0, cell.directWeekday));
    }
  }

  const weeks = Array.from(weekMeta.values()).sort((a, b) => a.key.localeCompare(b.key));
  const overloads = [];
  for (const cell of cellMap.values()) {
    const isOverDirect = cell.directWeekday >= directLimit;
    const isOverTotal = cell.total >= totalLimit;
    if (isOverDirect || isOverTotal) {
      overloads.push({
        ...cell,
        unit: activeUnitMap.get(cell.unitId),
        week: weekMeta.get(cell.weekKey),
        isOverDirect,
        isOverTotal,
      });
    }
  }
  overloads.sort((a, b) => b.directWeekday - a.directWeekday || b.total - a.total);

  return {
    weeks,
    cellMap,
    overloads,
    unitMaxDirect,
    unitTotalYear,
  };
}

/**
 * Smart Single-Class Auto-Allocator (returns { direct, online })
 * For Hybrid classes: Direct <= 5 for local venue units; Online <= 20/class divided evenly across K classes.
 */
export function autoAllocateSingleClass(
  cls,
  allClasses,
  locations,
  units,
  programDemands,
  currentAllocations,
  currentOnlineAllocations = {}
) {
  if (EXCLUDED_ALLOCATION_PROGRAMS.has(cls.programCode)) return { direct: {}, online: {} };
  const activeUnits = units.filter((u) => u.status === 'active');
  const progMeta = programDemands[cls.programCode];
  const targetSeats = Math.max(10, Number(cls.learners) || 60);
  const prefAreas = LOC_TO_AREAS[cls.location] || AREA_LIST;
  const isStrictLoc = Boolean(STRICT_LOC_AREAS[cls.location]);
  const isHyb = isHybridClass(cls);
  const hasSat = classIncludesSaturday(cls);
  const headOnly = isHeadOnlyProgram(progMeta, cls);

  const usedOther = getProgramAllocatedMap(
    allClasses,
    currentAllocations,
    cls.programCode,
    cls.id,
    currentOnlineAllocations
  );

  if (isHyb) {
    const onlineSet = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));
    const peerHybrid = allClasses.filter(
      (c) => c.programCode === cls.programCode && !onlineSet.has(c.location) && isHybridClass(c)
    );
    const K = Math.max(1, peerHybrid.length);
    const directOut = {};
    const onlineOut = {};

    const hasM04 = Boolean(progMeta && progMeta.hasMau04 && Object.keys(progMeta.demands || {}).length > 0);
    const unitQuota = {};
    if (hasM04) {
      for (const u of activeUnits) {
        if (headOnly && (usedOther[u.id] || 0) >= 1) continue;
        const rawRem = Math.max(0, (progMeta.demands[u.id] || 0) - (usedOther[u.id] || 0));
        const rem = headOnly ? Math.min(1, rawRem) : rawRem;
        if (rem > 0) unitQuota[u.id] = rem;
      }
    } else {
      const perU = headOnly ? 1 : Math.max(1, Math.ceil(targetSeats / Math.max(1, activeUnits.length)));
      for (const u of activeUnits) {
        if (headOnly && (usedOther[u.id] || 0) >= 1) continue;
        unitQuota[u.id] = perU;
      }
    }

    const trimmed = progressiveTrimMap(unitQuota, targetSeats);
    const localWant = {};
    for (const u of activeUnits) {
      const q = trimmed[u.id] || 0;
      if (q <= 0) continue;
      const isLocalDirect = isStrictLoc
        ? STRICT_LOC_AREAS[cls.location].includes(u.area)
        : u.area === prefAreas[0];
      if (isLocalDirect) {
        localWant[u.id] = Math.min(q, headOnly ? 1 : HYBRID_MAX_DIRECT_PER_UNIT);
      }
    }
    const maxDirCap = Math.min(getClassDirectCapacity(cls), targetSeats);
    const trimmedDirect = progressiveTrimMap(localWant, maxDirCap);
    for (const [uid, dq] of Object.entries(trimmedDirect)) {
      if (dq > 0) directOut[uid] = dq;
    }

    for (const u of activeUnits) {
      const q = trimmed[u.id] || 0;
      if (q <= 0) continue;
      const dTake = directOut[u.id] || 0;
      const remOl = q - dTake;
      if (remOl > 0) {
        const perClsOl = headOnly
          ? 1
          : Math.min(HYBRID_MAX_ONLINE_PER_UNIT_CLASS, Math.max(1, Math.round(remOl / K)));
        if (perClsOl > 0) onlineOut[u.id] = perClsOl;
      }
    }
    return { direct: directOut, online: onlineOut };
  }

  // Pure Direct class (respect venue direct capacity!)
  const venueCap = getClassDirectCapacity(cls);
  const effTargetSeats = Math.min(targetSeats, venueCap);
  const allowedUnits = activeUnits.filter((u) => isUnitAllowedAtLocation(u, cls.location));
  const wkLoadReport = computeUnitWeeklyLoad(
    allClasses,
    locations,
    units,
    { ...currentAllocations, [cls.id]: {} },
    {},
    currentOnlineAllocations
  );
  const thisWeek = getISOWeekKey(cls.startDate);

  const candidates = {};
  if (progMeta && progMeta.hasMau04 && Object.keys(progMeta.demands || {}).length > 0) {
    for (const u of allowedUnits) {
      if (headOnly && (usedOther[u.id] || 0) >= 1) continue;
      const raw = progMeta.demands[u.id] || 0;
      const rem = headOnly ? Math.min(1, Math.max(0, raw - (usedOther[u.id] || 0))) : Math.max(0, raw - (usedOther[u.id] || 0));
      if (rem <= 0) continue;
      const inPref = isStrictLoc ? true : prefAreas.includes(u.area);
      const curWk = wkLoadReport.cellMap.get(`${u.id}|${thisWeek}`)?.directWeekday || 0;
      if (!inPref) continue;
      const effRem = !hasSat && curWk >= 6 ? Math.max(1, Math.floor(rem * 0.5)) : rem;
      candidates[u.id] = headOnly ? Math.min(1, effRem) : effRem;
    }
    if (!isStrictLoc && Object.values(candidates).reduce((a, b) => a + b, 0) < effTargetSeats * 0.7) {
      for (const u of allowedUnits) {
        if (candidates[u.id]) continue;
        if (headOnly && (usedOther[u.id] || 0) >= 1) continue;
        const raw = progMeta.demands[u.id] || 0;
        const rem = headOnly ? Math.min(1, Math.max(0, raw - (usedOther[u.id] || 0))) : Math.max(0, raw - (usedOther[u.id] || 0));
        if (rem > 0) candidates[u.id] = rem;
      }
    }
  } else {
    const eligible = allowedUnits.filter(
      (u) => (!headOnly || (usedOther[u.id] || 0) < 1) && (isStrictLoc ? true : prefAreas.includes(u.area))
    );
    const pool = eligible.length > 0 ? eligible : allowedUnits.filter((u) => !headOnly || (usedOther[u.id] || 0) < 1);
    const perU = headOnly ? 1 : Math.max(1, Math.ceil(effTargetSeats / Math.max(1, pool.length)));
    for (const u of pool) candidates[u.id] = perU;
  }

  return { direct: progressiveTrimMap(candidates, effTargetSeats), online: {} };
}

/**
 * Global Auto-Allocator for all Direct & Hybrid classes
 * Returns { allocations, onlineAllocations }
 */
export function autoAllocateAllPhysical(classes, locations, units, programDemands, trimPercent = 100) {
  const onlineSet = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));
  const phys = classes.filter((c) => isClassAllocatable(c, onlineSet));
  const activeUnits = units.filter((u) => u.status === 'active');
  const unitById = new Map(activeUnits.map((u) => [u.id, u]));
  const locMeta = new Map(locations.map((l) => [l.id, l]));

  const byProg = new Map();
  for (const c of phys) {
    if (!byProg.has(c.programCode)) byProg.set(c.programCode, []);
    byProg.get(c.programCode).push(c);
  }

  const nextAllocations = {};
  const nextOnlineAllocations = {};
  const wkLoad = new Map();

  for (const [pc, clsList] of byProg.entries()) {
    const sortedCls = [...clsList].sort((a, b) => a.startDate.localeCompare(b.startDate));
    const pm = programDemands[pc];
    const progIsHybrid = sortedCls.some((c) => isHybridClass(c));
    const headOnly = isHeadOnlyProgram(pm, sortedCls[0]);
    const baseTarget = pm ? pm.targetTotal : sortedCls.reduce((s, c) => s + (c.learners || 60), 0);
    const scaledTarget = Math.max(sortedCls.length, Math.round((baseTarget * trimPercent) / 100));

    const allStrict = !progIsHybrid && sortedCls.every((c) => Boolean(STRICT_LOC_AREAS[c.location]));
    const strictAreaSet = new Set();
    if (allStrict) {
      sortedCls.forEach((c) => (STRICT_LOC_AREAS[c.location] || []).forEach((a) => strictAreaSet.add(a)));
    }

    let pool = {};
    if (pm && pm.hasMau04 && Object.keys(pm.demands || {}).length > 0) {
      const activeDem = {};
      for (const [uid, v] of Object.entries(pm.demands)) {
        const u = unitById.get(uid);
        if (!u || v <= 0) continue;
        if (allStrict && !strictAreaSet.has(u.area)) continue;
        activeDem[uid] = headOnly ? Math.min(1, v) : v;
      }
      pool = progressiveTrimMap(activeDem, scaledTarget);
    } else {
      const areas = new Set();
      if (progIsHybrid) {
        INTERNAL_AREAS.forEach((a) => areas.add(a));
      } else if (allStrict) {
        strictAreaSet.forEach((a) => areas.add(a));
      } else {
        sortedCls.forEach((c) => (LOC_TO_AREAS[c.location] || INTERNAL_AREAS).forEach((a) => areas.add(a)));
      }
      const elig = activeUnits.filter((u) => areas.has(u.area));
      const use = elig.length ? elig : activeUnits;
      if (headOnly) {
        const limit = Math.min(scaledTarget, use.length);
        for (let i = 0; i < limit; i++) pool[use[i].id] = 1;
      } else {
        const base = Math.floor(scaledTarget / Math.max(1, use.length));
        const rem = scaledTarget % Math.max(1, use.length);
        use.forEach((u, i) => {
          const q = base + (i < rem ? 1 : 0);
          if (q > 0) pool[u.id] = q;
        });
      }
    }

    const perCap = {};
    const directCap = {};
    const used = {};
    sortedCls.forEach((c) => {
      directCap[c.id] = getClassDirectCapacity(c);
      used[c.id] = 0;
      nextAllocations[c.id] = {};
      if (isHybridClass(c)) nextOnlineAllocations[c.id] = {};
    });

    if (progIsHybrid) {
      const bCap = Math.max(1, Math.floor(scaledTarget / sortedCls.length));
      const rCap = scaledTarget - bCap * sortedCls.length;
      sortedCls.forEach((c, i) => {
        perCap[c.id] = bCap + (i < rCap ? 1 : 0);
      });

      const hybridCls = sortedCls.filter((c) => isHybridClass(c));
      const K = Math.max(1, hybridCls.length);

      // Phase 1: Collect local direct requests (<=5/unit), then water-fill trim each class <= venue directCap!
      const localWantByCls = {};
      sortedCls.forEach((c) => (localWantByCls[c.id] = {}));
      for (const [uid, qty] of Object.entries(pool).sort((a, b) => b[1] - a[1])) {
        const u = unitById.get(uid);
        if (!u) continue;
        const localCands = sortedCls.filter((c) => {
          if (STRICT_LOC_AREAS[c.location]) return STRICT_LOC_AREAS[c.location].includes(u.area);
          const pref = LOC_TO_AREAS[c.location] || AREA_LIST;
          return u.area === pref[0];
        });
        if (localCands.length > 0) {
          localCands.sort(
            (a, b) =>
              Object.keys(localWantByCls[a.id]).length - Object.keys(localWantByCls[b.id]).length ||
              (wkLoad.get(`${uid}|${getISOWeekKey(a.startDate)}`) || 0) -
                (wkLoad.get(`${uid}|${getISOWeekKey(b.startDate)}`) || 0)
          );
          const bestLocal = localCands[0];
          const wantD = Math.min(qty, headOnly ? 1 : HYBRID_MAX_DIRECT_PER_UNIT);
          if (wantD > 0) localWantByCls[bestLocal.id][uid] = wantD;
        }
      }

      const directAssignedUnit = {};
      for (const c of sortedCls) {
        const wantMap = localWantByCls[c.id];
        if (!wantMap || Object.keys(wantMap).length === 0) continue;
        const maxDir = Math.min(directCap[c.id], perCap[c.id]);
        const trimmedDir = progressiveTrimMap(wantMap, maxDir);
        for (const [uid, dq] of Object.entries(trimmedDir)) {
          if (dq > 0) {
            nextAllocations[c.id][uid] = dq;
            directAssignedUnit[uid] = (directAssignedUnit[uid] || 0) + dq;
            used[c.id] += dq;
            const wk = getISOWeekKey(c.startDate);
            wkLoad.set(`${uid}|${wk}`, (wkLoad.get(`${uid}|${wk}`) || 0) + dq);
          }
        }
      }

      // Phase 2: Remaining demand -> Online (<=20/unit/class), distributed EVENLY across K classes
      for (const [uid, qty] of Object.entries(pool).sort((a, b) => b[1] - a[1])) {
        const remOl = qty - (directAssignedUnit[uid] || 0);
        if (remOl > 0) {
          const totOl = Math.min(remOl, HYBRID_MAX_ONLINE_PER_UNIT_CLASS * K);
          const baseOl = Math.floor(totOl / K);
          const extraOl = totOl % K;
          const orderedOl = [...hybridCls].sort(
            (a, b) => used[a.id] - used[b.id] || a.startDate.localeCompare(b.startDate)
          );
          orderedOl.forEach((c, idx) => {
            const qOl = baseOl + (idx < extraOl ? 1 : 0);
            if (qOl > 0) {
              nextOnlineAllocations[c.id][uid] = (nextOnlineAllocations[c.id][uid] || 0) + qOl;
              used[c.id] += qOl;
              const wk = getISOWeekKey(c.startDate);
              wkLoad.set(`${uid}|${wk}`, (wkLoad.get(`${uid}|${wk}`) || 0) + Math.max(1, Math.floor(qOl / 3)));
            }
          });
        }
      }
    } else {
      // Pure Direct: cap each class strictly by its venue direct capacity!
      const totalVenueCap = sortedCls.reduce((s, c) => s + directCap[c.id], 0);
      const effTarget = Math.min(scaledTarget, totalVenueCap);
      if (scaledTarget > totalVenueCap) {
        pool = progressiveTrimMap(pool, effTarget);
      }
      sortedCls.forEach((c) => (perCap[c.id] = 0));
      let remT = effTarget;
      while (remT > 0) {
        let progressed = false;
        for (const c of sortedCls) {
          if (remT <= 0) break;
          if (perCap[c.id] < directCap[c.id]) {
            perCap[c.id]++;
            remT--;
            progressed = true;
          }
        }
        if (!progressed) break;
      }
      for (const [uid, qty] of Object.entries(pool).sort((a, b) => b[1] - a[1])) {
        const u = unitById.get(uid);
        if (!u) continue;
        let left = qty;
        while (left > 0) {
          let bestC = null;
          let bestScore = Infinity;
          for (const c of sortedCls) {
            const remC = perCap[c.id] - used[c.id];
            if (remC <= 0) continue;
            if (!isUnitAllowedAtLocation(u, c.location)) continue;
            const pref = LOC_TO_AREAS[c.location] || AREA_LIST;
            const geo =
              u.area === pref[0]
                ? 0
                : pref.includes(u.area)
                ? 30
                : u.region === locMeta.get(c.location)?.region
                ? 60
                : 220;
            const wk = getISOWeekKey(c.startDate);
            const wl = wkLoad.get(`${uid}|${wk}`) || 0;
            const wWeight = classIncludesSaturday(c) ? 12 : 45;
            const sc = geo + wl * wWeight - remC * 0.2;
            if (sc < bestScore) {
              bestScore = sc;
              bestC = c;
            }
          }
          if (!bestC) break;
          const remC = perCap[bestC.id] - used[bestC.id];
          const take = Math.min(left, remC);
          nextAllocations[bestC.id][uid] = (nextAllocations[bestC.id][uid] || 0) + take;
          used[bestC.id] += take;
          const wk = getISOWeekKey(bestC.startDate);
          wkLoad.set(`${uid}|${wk}`, (wkLoad.get(`${uid}|${wk}`) || 0) + take);
          left -= take;
        }
      }
    }
  }

  return { allocations: nextAllocations, onlineAllocations: nextOnlineAllocations };
}

/**
 * ORGANIZATIONAL RESTRUCTURING ENGINE (SÁP NHẬP / ĐỔI TÊN / GIẢI THỂ)
 * Migrates BOTH direct allocations AND hybrid onlineAllocations cleanly!
 */
export function applyOrgRestructure({ units, programDemands, allocations, onlineAllocations = {} }, action) {
  const nowStr = new Date().toLocaleString('vi-VN');
  const nextUnits = units.map((u) => ({ ...u }));
  const nextDemands = {};
  for (const [pc, pm] of Object.entries(programDemands)) {
    nextDemands[pc] = { ...pm, demands: { ...(pm.demands || {}) } };
  }
  const nextAllocs = {};
  for (const [cid, am] of Object.entries(allocations || {})) {
    nextAllocs[cid] = { ...(am || {}) };
  }
  const nextOnlineAllocs = {};
  for (const [cid, am] of Object.entries(onlineAllocations || {})) {
    nextOnlineAllocs[cid] = { ...(am || {}) };
  }

  const src = nextUnits.find((u) => u.id === action.sourceId);
  if (!src) throw new Error('Không tìm thấy đơn vị nguồn.');

  if (action.type === 'rename') {
    const newName = String(action.newName || '').trim();
    if (!newName) throw new Error('Vui lòng nhập tên mới cho đơn vị.');
    const oldName = src.name;
    src.name = newName;
    src.shortName = stripNumericUnitPrefix(newName);
    if (action.newArea && AREA_LIST.includes(action.newArea)) {
      src.area = action.newArea;
      src.region =
        action.newArea === EXTERNAL_AREA
          ? 'Khác'
          : action.newArea === 'Hà Nội' || action.newArea === 'Miền Bắc'
          ? 'Miền Bắc'
          : action.newArea === 'Miền Trung'
          ? 'Miền Trung'
          : 'Miền Nam';
    }
    return {
      units: nextUnits,
      programDemands: nextDemands,
      allocations: nextAllocs,
      onlineAllocations: nextOnlineAllocs,
      logEntry: {
        id: `ORG-${Date.now()}`,
        time: nowStr,
        type: 'rename',
        summary: `Đổi tên: "${oldName}" → "${newName}"`,
        note: action.note || '',
      },
    };
  }

  if (action.type === 'merge' || action.type === 'dissolve') {
    const targetId = action.targetId || null;
    const tgt = targetId ? nextUnits.find((u) => u.id === targetId && u.status === 'active') : null;
    if (action.type === 'merge' && !tgt) {
      throw new Error('Vui lòng chọn đơn vị nhận sáp nhập.');
    }
    if (tgt && tgt.id === src.id) {
      throw new Error('Đơn vị nguồn và đơn vị nhận không được trùng nhau.');
    }

    let movedDemandTotal = 0;
    let movedAllocTotal = 0;

    for (const pm of Object.values(nextDemands)) {
      const val = pm.demands[src.id] || 0;
      if (val > 0) {
        movedDemandTotal += val;
        if (tgt) pm.demands[tgt.id] = (pm.demands[tgt.id] || 0) + val;
        delete pm.demands[src.id];
        pm.rawTotal = Object.values(pm.demands).reduce((a, b) => a + b, 0);
      }
    }

    for (const am of Object.values(nextAllocs)) {
      const val = am[src.id] || 0;
      if (val > 0) {
        movedAllocTotal += val;
        if (tgt) am[tgt.id] = (am[tgt.id] || 0) + val;
        delete am[src.id];
      }
    }

    for (const am of Object.values(nextOnlineAllocs)) {
      const val = am[src.id] || 0;
      if (val > 0) {
        movedAllocTotal += val;
        if (tgt) am[tgt.id] = (am[tgt.id] || 0) + val;
        delete am[src.id];
      }
    }

    src.status = action.type === 'merge' ? 'merged' : 'dissolved';
    src.mergedIntoId = tgt ? tgt.id : null;
    src.mergedIntoName = tgt ? tgt.name : null;

    const verb = action.type === 'merge' ? 'Sáp nhập' : 'Giải thể';
    const detail = tgt
      ? `${verb} "${src.name}" → chuyển ${movedDemandTotal} nhu cầu & ${movedAllocTotal} chỉ tiêu PB sang "${tgt.name}"`
      : `${verb} "${src.name}" — xóa hẳn đơn vị (${movedDemandTotal} nhu cầu & ${movedAllocTotal} chỉ tiêu PB)`;

    return {
      units: nextUnits,
      programDemands: nextDemands,
      allocations: nextAllocs,
      onlineAllocations: nextOnlineAllocs,
      logEntry: {
        id: `ORG-${Date.now()}`,
        time: nowStr,
        type: action.type,
        summary: detail,
        note: action.note || '',
      },
    };
  }

  throw new Error('Loại biến động đơn vị không hợp lệ.');
}
