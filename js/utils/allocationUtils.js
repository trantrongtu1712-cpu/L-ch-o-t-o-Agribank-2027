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

export const AREA_LIST = ['Hà Nội', 'Miền Bắc', 'Miền Trung', 'TPHCM', 'Đông Tây Nam Bộ'];

export const EXCLUDED_ALLOCATION_PROGRAMS = new Set(['LĐ-AI11']);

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

export function getClassAllocatedTotal(allocations, classId) {
  const m = allocations && allocations[classId];
  if (!m) return 0;
  let sum = 0;
  for (const v of Object.values(m)) sum += Number(v) || 0;
  return sum;
}

export function getProgramAllocatedMap(classes, allocations, programCode, excludeClassId = null) {
  const totals = {};
  for (const cls of classes) {
    if (cls.programCode !== programCode || cls.id === excludeClassId) continue;
    const m = allocations[cls.id];
    if (!m) continue;
    for (const [uid, qty] of Object.entries(m)) {
      const n = Number(qty) || 0;
      if (n > 0) totals[uid] = (totals[uid] || 0) + n;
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
export function computeUnitWeeklyLoad(classes, locations, units, allocations, { directLimit = 6, totalLimit = 15 } = {}) {
  const onlineSet = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));
  const activeUnitMap = new Map(units.filter((u) => u.status === 'active').map((u) => [u.id, u]));

  const weekMeta = new Map(); // weekKey -> { key, label, firstISO }
  const cellMap = new Map(); // `${uid}|${weekKey}` -> { unitId, weekKey, directWeekday, hybridOrSat, total, items }
  const unitMaxDirect = new Map();
  const unitTotalYear = new Map();

  for (const cls of classes) {
    if (!isClassAllocatable(cls, onlineSet)) continue;
    const alloc = allocations[cls.id];
    if (!alloc) continue;

    const wkKey = getISOWeekKey(cls.startDate);
    if (!weekMeta.has(wkKey)) {
      weekMeta.set(wkKey, { key: wkKey, label: getWeekLabelVN(cls.startDate), firstISO: cls.startDate });
    }
    const isHyb = isHybridClass(cls);
    const hasSat = classIncludesSaturday(cls);
    const isRelaxed = isHyb || hasSat;

    for (const [uid, rawQty] of Object.entries(alloc)) {
      const qty = Number(rawQty) || 0;
      if (qty <= 0 || !activeUnitMap.has(uid)) continue;
      const ck = `${uid}|${wkKey}`;
      let cell = cellMap.get(ck);
      if (!cell) {
        cell = { unitId: uid, weekKey: wkKey, directWeekday: 0, hybridOrSat: 0, total: 0, items: [] };
        cellMap.set(ck, cell);
      }
      if (isRelaxed) cell.hybridOrSat += qty;
      else cell.directWeekday += qty;
      cell.total += qty;
      cell.items.push({ cls, qty, isHybrid: isHyb, hasSat });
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
 * Smart Single-Class Auto-Allocator (triggered from ClassModal "✨ Tự động gợi ý phân bổ")
 */
export function autoAllocateSingleClass(cls, allClasses, locations, units, programDemands, currentAllocations) {
  if (EXCLUDED_ALLOCATION_PROGRAMS.has(cls.programCode)) return {};
  const activeUnits = units.filter((u) => u.status === 'active' && isUnitAllowedAtLocation(u, cls.location));
  const progMeta = programDemands[cls.programCode];
  const targetSeats = Math.max(10, Number(cls.learners) || 60);
  const prefAreas = LOC_TO_AREAS[cls.location] || AREA_LIST;
  const isStrictLoc = Boolean(STRICT_LOC_AREAS[cls.location]);
  const isHyb = isHybridClass(cls);
  const hasSat = classIncludesSaturday(cls);

  // Remaining demand per unit (excluding this class)
  const usedOther = getProgramAllocatedMap(allClasses, currentAllocations, cls.programCode, cls.id);
  const wkLoadReport = computeUnitWeeklyLoad(allClasses, locations, units, { ...currentAllocations, [cls.id]: {} });
  const thisWeek = getISOWeekKey(cls.startDate);

  const candidates = {};
  if (progMeta && progMeta.hasMau04 && Object.keys(progMeta.demands || {}).length > 0) {
    for (const u of activeUnits) {
      const raw = progMeta.demands[u.id] || 0;
      const rem = Math.max(0, raw - (usedOther[u.id] || 0));
      if (rem <= 0) continue;
      const inPref = isStrictLoc ? true : isHyb || prefAreas.includes(u.area);
      const curWk = wkLoadReport.cellMap.get(`${u.id}|${thisWeek}`)?.directWeekday || 0;
      if (!inPref && !isHyb) continue;
      const effRem = !isHyb && !hasSat && curWk >= 6 ? Math.max(1, Math.floor(rem * 0.5)) : rem;
      candidates[u.id] = effRem;
    }
    if (!isStrictLoc && Object.values(candidates).reduce((a, b) => a + b, 0) < targetSeats * 0.7) {
      for (const u of activeUnits) {
        if (candidates[u.id]) continue;
        const raw = progMeta.demands[u.id] || 0;
        const rem = Math.max(0, raw - (usedOther[u.id] || 0));
        if (rem > 0) candidates[u.id] = rem;
      }
    }
  } else {
    const eligible = activeUnits.filter((u) => (isStrictLoc ? true : isHyb ? true : prefAreas.includes(u.area)));
    const pool = eligible.length > 0 ? eligible : activeUnits;
    const perU = Math.max(1, Math.ceil(targetSeats / Math.max(1, pool.length)));
    for (const u of pool) candidates[u.id] = perU;
  }

  return progressiveTrimMap(candidates, targetSeats);
}

/**
 * Global Auto-Allocator for all Direct & Hybrid classes (excludes LĐ-AI11, strict HN/HCM areas)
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
  const wkLoad = new Map();

  for (const [pc, clsList] of byProg.entries()) {
    const sortedCls = [...clsList].sort((a, b) => a.startDate.localeCompare(b.startDate));
    const pm = programDemands[pc];
    const baseTarget = pm ? pm.targetTotal : sortedCls.reduce((s, c) => s + (c.learners || 60), 0);
    const scaledTarget = Math.max(sortedCls.length, Math.round((baseTarget * trimPercent) / 100));

    const allStrict = sortedCls.every((c) => Boolean(STRICT_LOC_AREAS[c.location]));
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
        activeDem[uid] = v;
      }
      pool = progressiveTrimMap(activeDem, scaledTarget);
    } else {
      const areas = new Set();
      if (allStrict) {
        strictAreaSet.forEach((a) => areas.add(a));
      } else {
        sortedCls.forEach((c) => (LOC_TO_AREAS[c.location] || AREA_LIST).forEach((a) => areas.add(a)));
      }
      const elig = activeUnits.filter((u) => areas.has(u.area));
      const use = elig.length ? elig : activeUnits;
      const base = Math.floor(scaledTarget / Math.max(1, use.length));
      const rem = scaledTarget % Math.max(1, use.length);
      use.forEach((u, i) => {
        const q = base + (i < rem ? 1 : 0);
        if (q > 0) pool[u.id] = q;
      });
    }

    const perCap = {};
    const used = {};
    const bCap = Math.max(1, Math.floor(scaledTarget / sortedCls.length));
    const rCap = scaledTarget - bCap * sortedCls.length;
    sortedCls.forEach((c, i) => {
      perCap[c.id] = bCap + (i < rCap ? 1 : 0);
      used[c.id] = 0;
      nextAllocations[c.id] = {};
    });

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
          const hyb = isHybridClass(c);
          const geo = u.area === pref[0] ? 0 : pref.includes(u.area) ? 30 : u.region === locMeta.get(c.location)?.region ? 60 : hyb ? 40 : 220;
          const wk = getISOWeekKey(c.startDate);
          const wl = wkLoad.get(`${uid}|${wk}`) || 0;
          const wWeight = hyb || classIncludesSaturday(c) ? 12 : 45;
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

  return nextAllocations;
}

/**
 * ORGANIZATIONAL RESTRUCTURING ENGINE (SÁP NHẬP / ĐỔI TÊN / GIẢI THỂ)
 * Returns { units, programDemands, allocations, logEntry }
 */
export function applyOrgRestructure({ units, programDemands, allocations }, action) {
  const nowStr = new Date().toLocaleString('vi-VN');
  const nextUnits = units.map((u) => ({ ...u }));
  const nextDemands = {};
  for (const [pc, pm] of Object.entries(programDemands)) {
    nextDemands[pc] = { ...pm, demands: { ...(pm.demands || {}) } };
  }
  const nextAllocs = {};
  for (const [cid, am] of Object.entries(allocations)) {
    nextAllocs[cid] = { ...(am || {}) };
  }

  const src = nextUnits.find((u) => u.id === action.sourceId);
  if (!src) throw new Error('Không tìm thấy đơn vị nguồn.');

  if (action.type === 'rename') {
    const newName = String(action.newName || '').trim();
    if (!newName) throw new Error('Vui lòng nhập tên mới cho đơn vị.');
    const oldName = src.name;
    src.name = newName;
    src.shortName = newName.replace(/^\d{4}\s*-\s*/, '').trim();
    if (action.newArea && AREA_LIST.includes(action.newArea)) {
      src.area = action.newArea;
      src.region =
        action.newArea === 'Hà Nội' || action.newArea === 'Miền Bắc'
          ? 'Miền Bắc'
          : action.newArea === 'Miền Trung'
          ? 'Miền Trung'
          : 'Miền Nam';
    }
    return {
      units: nextUnits,
      programDemands: nextDemands,
      allocations: nextAllocs,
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

    // Migrate or remove demands across all programs
    for (const pm of Object.values(nextDemands)) {
      const val = pm.demands[src.id] || 0;
      if (val > 0) {
        movedDemandTotal += val;
        if (tgt) {
          pm.demands[tgt.id] = (pm.demands[tgt.id] || 0) + val;
        }
        delete pm.demands[src.id];
        pm.rawTotal = Object.values(pm.demands).reduce((a, b) => a + b, 0);
      }
    }

    // Migrate or remove class allocations across all classes
    for (const am of Object.values(nextAllocs)) {
      const val = am[src.id] || 0;
      if (val > 0) {
        movedAllocTotal += val;
        if (tgt) {
          am[tgt.id] = (am[tgt.id] || 0) + val;
        }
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
