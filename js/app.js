// ============================================================================
// AGRIBANK 2027 TRAINING SCHEDULE COORDINATOR — MAIN APPLICATION
// ============================================================================

import { Header } from './components/Header.js';
import { KpiBar } from './components/KpiBar.js';
import { FilterBar } from './components/FilterBar.js';
import { TimelineMatrix, ZOOM_PRESETS } from './components/TimelineMatrix.js';
import { ConflictPanel } from './components/ConflictPanel.js';
import { ClassModal } from './components/ClassModal.js';
import { AllocationMatrixView } from './components/AllocationMatrixView.js';
import { UnitLoadView } from './components/UnitLoadView.js';
import { OrgRestructureModal } from './components/OrgRestructureModal.js';
import { CloudSyncModal } from './components/CloudSyncModal.js';
import {
  clearCloudAuth,
  exportBackupJsonFile,
  fetchCloudCurrent,
  fetchCloudHistoryList,
  fetchCloudSnapshot,
  loadSavedCloudAuth,
  parseBackupJsonFile,
  saveCloudAuth,
  saveCloudState,
  subscribeCloudMeta,
} from './utils/cloudSync.js';
import {
  addDaysISO,
  buildCalendar2027,
  dateToDayIndex,
  formatShortRange,
  getMonthFromISO,
  getQuarterFromMonth,
} from './utils/dateUtils.js';
import {
  computeKpis,
  detectConflicts,
  getAudienceStyle,
  isClassModified,
  isHybridClass,
  renumberClassesChronologically,
} from './utils/scheduler.js';
import {
  applyOrgRestructure,
  autoAllocateAllPhysical,
  autoAllocateSingleClass,
  EXTERNAL_AREA,
  isHeadOnlyProgram,
  sortUnitsCanonical,
  stripNumericUnitPrefix,
} from './utils/allocationUtils.js';
import {
  exportClassRosterExcel,
  exportMasterAllocationExcel,
  exportMatrixScheduleExcel,
  exportPlanByProgramExcel,
  exportSingleClassAllocationExcel,
  exportSingleProgramAllocationExcel,
  exportUpdatedPlanExcel,
  parseUploadedExcel,
} from './utils/excelIO.js';

const { useState, useMemo, useRef, useEffect, useCallback } = window.React;
const html = window.htm.bind(window.React.createElement);

const STORAGE_KEY = 'agribank_kh2027_schedule_alloc_v10';

const DEFAULT_LOCATION_THRESHOLDS = { 'Hà Nội': 4 };

const DEFAULT_FILTERS = {
  search: '',
  period: 'ALL',
  location: 'ALL',
  section: 'ALL',
  team: 'ALL',
  group: 'ALL',
  mode: 'ALL',
  onlyConflictLocations: false,
  onlyAudienceConflicts: false,
  onlyHybrid: false,
  onlyNew2027: false,
  onlyModified: false,
  showOnline: true,
};

function cloneClasses(list) {
  return list.map((c) => ({ ...c, original: c.original ? { ...c.original } : null }));
}

function cloneDeepObj(obj) {
  return JSON.parse(JSON.stringify(obj || {}));
}

function canonicalizeUnitRecord(u) {
  if (!u || typeof u !== 'object') return u;
  const copy = { ...u };
  const rawName = String(copy.name || '').trim();
  const rawOrig = String(copy.originalName || rawName).trim();
  const wasUserRenamed = rawOrig !== rawName;
  let clean = stripNumericUnitPrefix(rawName);
  let cl = clean.toLowerCase();

  // Apply canonical Agribank 2027 unit renames & area placements
  if (copy.id === 'U-003' || copy.code === '1040' || cl === 'tđtcb') {
    clean = 'Viện NCĐT';
    copy.area = 'Hà Nội';
    copy.region = 'Miền Bắc';
    copy.isTSC = true;
  } else if (copy.id === 'U-157' || cl === 'qlle3' || cl === 'ban quản lý dađtxd tsc') {
    clean = 'Ban QLDA E3';
    copy.area = 'Hà Nội';
    copy.region = 'Miền Bắc';
    copy.isTSC = true;
  } else if (copy.id === 'U-119' || copy.code === '7700' || cl === 'kien giang') {
    clean = 'Kiên Giang';
    copy.area = 'Đông Tây Nam Bộ';
    copy.region = 'Miền Nam';
    copy.isTSC = false;
  } else if (copy.id === 'U-145' || cl === 'ban kiểm soát') {
    clean = 'KTNB và TKTH (Ban Kiểm soát)';
    copy.area = 'Hà Nội';
    copy.region = 'Miền Bắc';
    copy.isTSC = true;
  } else if (cl === 'uỷ ban đầu tư' || cl === 'ủy ban đầu tư') {
    clean = 'Ủy ban đầu tư';
    copy.area = 'Hà Nội';
    copy.region = 'Miền Bắc';
    copy.isTSC = true;
  } else if (cl === 'amc') {
    clean = 'AMC';
    copy.area = EXTERNAL_AREA;
    copy.region = 'Khác';
    copy.isTSC = false;
  } else if (cl.includes('hoàng mai')) {
    copy.area = 'Hà Nội';
    copy.region = 'Miền Bắc';
  } else if (cl === 'sơn la ii') {
    copy.isTSC = false;
  }

  copy.name = clean;
  copy.shortName = clean;
  copy.originalName = wasUserRenamed ? stripNumericUnitPrefix(rawOrig) : clean;
  return copy;
}

function hydrateFullUnitsWithMergeMap(savedUnits, baseUnits) {
  const baseList = Array.isArray(baseUnits) ? baseUnits : [];
  if (!Array.isArray(savedUnits) || savedUnits.length === 0) {
    return { units: sortUnitsCanonical(cloneDeepObj(baseList)), mergeMap: {} };
  }

  const mergeMap = {};
  const kept = [];
  const byId = new Map();
  const byNormName = new Map();

  // Pass 1: canonicalize existing saved units and merge duplicate records (Ban Quản lý DAĐTXD TSC -> U-157, duplicate Kiên Giang -> U-119)
  for (const raw of savedUnits) {
    if (!raw) continue;
    const cu = canonicalizeUnitRecord(raw);
    const nk = String(cu.name || '').trim().toLowerCase();

    if (nk === 'ban qlda e3' && cu.id !== 'U-157') {
      mergeMap[cu.id] = 'U-157';
      continue;
    }
    if (nk === 'kiên giang' && cu.id !== 'U-119') {
      mergeMap[cu.id] = 'U-119';
      continue;
    }
    if (byNormName.has(nk) && cu.status === 'active') {
      mergeMap[cu.id] = byNormName.get(nk);
      continue;
    }
    kept.push(cu);
    byId.set(cu.id, cu);
    if (nk) byNormName.set(nk, cu.id);
  }

  // Pass 2: append any missing units from baseList (matching by id OR canonical name)
  for (const bu of baseList) {
    if (!bu) continue;
    const cbu = canonicalizeUnitRecord(cloneDeepObj(bu));
    const nk = String(cbu.name || '').trim().toLowerCase();
    if (byId.has(cbu.id) || (nk && byNormName.has(nk))) continue;
    kept.push(cbu);
    byId.set(cbu.id, cbu);
    if (nk) byNormName.set(nk, cbu.id);
  }

  return { units: sortUnitsCanonical(kept), mergeMap };
}

function mergeAllocationMapsByUnitMap(allocObj, mergeMap) {
  const keys = Object.keys(mergeMap || {});
  if (!allocObj || keys.length === 0) return allocObj;
  const next = cloneDeepObj(allocObj);
  for (const am of Object.values(next)) {
    if (!am || typeof am !== 'object') continue;
    for (const [oldId, tgtId] of Object.entries(mergeMap)) {
      if (am[oldId]) {
        am[tgtId] = (Number(am[tgtId]) || 0) + (Number(am[oldId]) || 0);
        delete am[oldId];
      }
    }
  }
  return next;
}

const GS_PLTD_OLD_NAME = 'Pháp luật về hoạt động tín dụng, bảo đảm và giải quyết tranh chấp, khởi kiện và thi hành án';
const GS_PLTD_NEW_NAME = 'Pháp luật về hợp đồng tín dụng, bảo đảm và giải quyết tranh chấp, khởi kiện và thi hành án';

function applyCanonicalClassPatches(classList) {
  if (!Array.isArray(classList)) return [];
  return classList.map((c) => {
    if (!c || c.programCode !== 'GS-PLTD') return c;
    let next = c;
    if (c.programName === GS_PLTD_OLD_NAME) {
      next = { ...next, programName: GS_PLTD_NEW_NAME };
    }
    if (c.assignedTeam === 'Tổ 02') {
      next = { ...next, assignedTeam: 'Tổ 03' };
    }
    return next;
  });
}

function hydrateProgramDemands(savedDemands, baseDemands, mergeMap = {}) {
  const base = baseDemands || {};
  if (!savedDemands || Object.keys(savedDemands).length === 0) {
    return cloneDeepObj(base);
  }
  const next = cloneDeepObj(savedDemands);
  const hasMerges = Object.keys(mergeMap).length > 0;
  for (const [pc, bm] of Object.entries(base)) {
    if (!next[pc]) {
      next[pc] = cloneDeepObj(bm);
    } else {
      if (bm.maxPerUnit != null && next[pc].maxPerUnit == null) next[pc].maxPerUnit = bm.maxPerUnit;
      if (bm.audience && !next[pc].audience) next[pc].audience = bm.audience;
      if (bm.mode && !next[pc].mode) next[pc].mode = bm.mode;
      if (bm.assignedTeam && !next[pc].assignedTeam) next[pc].assignedTeam = bm.assignedTeam;
    }
  }
  // Canonical patch for legacy GS-PLTD saved snapshots
  if (next['GS-PLTD']) {
    if (next['GS-PLTD'].programName === GS_PLTD_OLD_NAME) {
      next['GS-PLTD'].programName = GS_PLTD_NEW_NAME;
    }
    if (next['GS-PLTD'].assignedTeam === 'Tổ 02') {
      next['GS-PLTD'].assignedTeam = 'Tổ 03';
    }
  }
  if (hasMerges) {
    for (const pm of Object.values(next)) {
      if (!pm || !pm.demands) continue;
      for (const [oldId, tgtId] of Object.entries(mergeMap)) {
        if (pm.demands[oldId]) {
          pm.demands[tgtId] = (Number(pm.demands[tgtId]) || 0) + (Number(pm.demands[oldId]) || 0);
          delete pm.demands[oldId];
        }
      }
    }
  }
  return next;
}

function App() {
  const initialData = window.AGRIBANK_INITIAL_DATA_2027;
  const initialAllocData = window.AGRIBANK_ALLOCATION_DATA_2027 || {
    units: [],
    programDemands: {},
    initialAllocations: {},
    initialOnlineAllocations: {},
  };
  const calendar = useMemo(() => buildCalendar2027(initialData.holidays), [initialData.holidays]);

  // Upgrade older saved payloads (before dual Direct/Online Hybrid columns) WITHOUT losing any direct-class edits (like GS-PCRT)!
  const hydrateDualAllocations = useCallback(
    (savedDirect, savedOnline, classList) => {
      if (savedOnline && Object.keys(savedOnline).length > 0) {
        return {
          allocations: savedDirect || cloneDeepObj(initialAllocData.initialAllocations),
          onlineAllocations: savedOnline,
        };
      }
      const nextDirect = cloneDeepObj(savedDirect || initialAllocData.initialAllocations);
      const nextOnline = cloneDeepObj(initialAllocData.initialOnlineAllocations || {});
      // For Hybrid classes & head-only (<=1/ĐV) classes in legacy saves, adopt the clean updated baseline without touching user's other edits (like GS-PCRT)
      const list = classList || initialData.classes;
      const upgradeIds = new Set(
        list
          .filter((c) => isHybridClass(c) || isHeadOnlyProgram(initialAllocData.programDemands?.[c.programCode], c))
          .map((c) => c.id)
      );
      for (const cid of upgradeIds) {
        if (initialAllocData.initialAllocations && initialAllocData.initialAllocations[cid]) {
          nextDirect[cid] = cloneDeepObj(initialAllocData.initialAllocations[cid]);
        }
      }
      return { allocations: nextDirect, onlineAllocations: nextOnline };
    },
    [initialAllocData, initialData.classes]
  );

  const loadInitialState = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.classes) && parsed.classes.length > 0) {
          const teamById = new Map(initialData.classes.map((c) => [c.id, c.assignedTeam]));
          const teamByProg = new Map(initialData.classes.map((c) => [c.programCode, c.assignedTeam]));
          const hydratedClasses = applyCanonicalClassPatches(
            parsed.classes.map((c) => ({
              ...c,
              assignedTeam:
                c.assignedTeam || teamById.get(c.id) || teamByProg.get(c.programCode) || '100% Giảng viên Agribank',
            }))
          );
          const { units: hydratedUnits, mergeMap } = hydrateFullUnitsWithMergeMap(parsed.units, initialAllocData.units);
          const dual = hydrateDualAllocations(parsed.allocations, parsed.onlineAllocations, hydratedClasses);
          return {
            classes: renumberClassesChronologically(hydratedClasses, { syncBaselineCodes: true }),
            locations: parsed.locations || initialData.locations,
            units: hydratedUnits,
            programDemands: hydrateProgramDemands(parsed.programDemands, initialAllocData.programDemands, mergeMap),
            allocations: mergeAllocationMapsByUnitMap(dual.allocations, mergeMap),
            onlineAllocations: mergeAllocationMapsByUnitMap(dual.onlineAllocations, mergeMap),
            orgLog: Array.isArray(parsed.orgLog) ? parsed.orgLog : [],
            defaultThreshold: parsed.defaultThreshold || 2,
            locationThresholds: parsed.locationThresholds || { ...DEFAULT_LOCATION_THRESHOLDS },
            audienceThreshold: parsed.audienceThreshold || 2,
            includeOnlineInAudience: Boolean(parsed.includeOnlineInAudience),
            disabledAudienceSections: parsed.disabledAudienceSections || {},
            savedAt: parsed.savedAt || null,
          };
        }
      }
    } catch (err) {
      console.warn('Cannot read draft from localStorage:', err);
    }
    return {
      classes: renumberClassesChronologically(cloneClasses(initialData.classes), { syncBaselineCodes: true }),
      locations: initialData.locations,
      units: cloneDeepObj(initialAllocData.units),
      programDemands: cloneDeepObj(initialAllocData.programDemands),
      allocations: cloneDeepObj(initialAllocData.initialAllocations),
      onlineAllocations: cloneDeepObj(initialAllocData.initialOnlineAllocations || {}),
      orgLog: [],
      defaultThreshold: 2,
      locationThresholds: { ...DEFAULT_LOCATION_THRESHOLDS },
      audienceThreshold: 2,
      includeOnlineInAudience: false,
      disabledAudienceSections: {},
      savedAt: null,
    };
  };

  const boot = useMemo(loadInitialState, []);

  const [classes, setClasses] = useState(boot.classes);
  const [locations, setLocations] = useState(boot.locations);
  const [holidays] = useState(initialData.holidays);
  const [programCodes] = useState(initialData.programCodes);

  // Learner Allocation & Organizational Restructuring State
  const [units, setUnits] = useState(boot.units);
  const [programDemands, setProgramDemands] = useState(boot.programDemands);
  const [allocations, setAllocations] = useState(boot.allocations);
  const [onlineAllocations, setOnlineAllocations] = useState(boot.onlineAllocations);
  const [orgLog, setOrgLog] = useState(boot.orgLog);
  const [activeView, setActiveView] = useState('gantt'); // 'gantt' | 'allocation' | 'unitload'
  const [isOrgModalOpen, setIsOrgModalOpen] = useState(false);

  // Firebase Real-time Cloud Sync & Auth State
  const [cloudAuth, setCloudAuth] = useState(() => loadSavedCloudAuth());
  const [cloudStatus, setCloudStatus] = useState('connecting');
  const [cloudMeta, setCloudMeta] = useState(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [remoteNewerMeta, setRemoteNewerMeta] = useState(null);
  const [isSavingCloud, setIsSavingCloud] = useState(false);
  const [cloudModalState, setCloudModalState] = useState({ isOpen: false, tab: 'sync' });
  const [historyList, setHistoryList] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const appliedCloudVersionRef = useRef(0);
  const hasUnsavedRef = useRef(false);
  hasUnsavedRef.current = hasUnsavedChanges;

  const activeUnitsCount = useMemo(
    () => units.filter((u) => u.status === 'active').length,
    [units]
  );

  // Undo / Redo history
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [lastSavedAt, setLastSavedAt] = useState(boot.savedAt);

  // UI & Filter States
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [defaultThreshold, setDefaultThreshold] = useState(boot.defaultThreshold);
  const [locationThresholds, setLocationThresholds] = useState(boot.locationThresholds);
  const [audienceThreshold, setAudienceThreshold] = useState(boot.audienceThreshold);
  const [includeOnlineInAudience, setIncludeOnlineInAudience] = useState(boot.includeOnlineInAudience);
  const [disabledAudienceSections, setDisabledAudienceSections] = useState(boot.disabledAudienceSections);

  const [zoomKey, setZoomKey] = useState('standard');
  const [isConflictPanelOpen, setIsConflictPanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [conflictPanelTab, setConflictPanelTab] = useState('venue'); // 'venue' | 'audience' | 'settings'
  const [highlightedClassIds, setHighlightedClassIds] = useState(() => new Set());
  const [editingState, setEditingState] = useState(null);
  const [toast, setToast] = useState(null);

  const scrollContainerRef = useRef(null);
  const highlightTimerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone, id: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const classesRef = useRef(classes);
  classesRef.current = classes;

  const commitClasses = useCallback((updater, toastMsg) => {
    const prev = classesRef.current;
    const rawNext = typeof updater === 'function' ? updater(prev) : updater;
    const next = renumberClassesChronologically(rawNext);
    classesRef.current = next;
    setClasses(next);
    setUndoStack((u) => [...u.slice(-59), prev]);
    setRedoStack([]);
    setHasUnsavedChanges(true);
    if (toastMsg) showToast(toastMsg, 'success');
  }, [showToast]);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      const cur = classesRef.current;
      classesRef.current = previous;
      setClasses(previous);
      setRedoStack((r) => [...r, cur]);
      showToast('Đã hoàn tác thao tác gần nhất.', 'info');
      return u.slice(0, -1);
    });
  }, [showToast]);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      const cur = classesRef.current;
      classesRef.current = next;
      setClasses(next);
      setUndoStack((u) => [...u, cur]);
      showToast('Đã khôi phục thao tác vừa hoàn tác.', 'info');
      return r.slice(0, -1);
    });
  }, [showToast]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (cloudModalState.isOpen) {
          setCloudModalState((s) => ({ ...s, isOpen: false }));
          return;
        }
        if (isOrgModalOpen) {
          setIsOrgModalOpen(false);
          return;
        }
        if (editingState) {
          setEditingState(null);
          return;
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingState, isOrgModalOpen, cloudModalState.isOpen, handleUndo, handleRedo]);

  // Apply a full state payload (from Cloud or JSON backup) cleanly into React + localStorage
  const applyFullStatePayload = useCallback(
    (payload, metaObj = null) => {
      if (!payload || !Array.isArray(payload.classes) || payload.classes.length === 0) return;
      const renumbered = renumberClassesChronologically(applyCanonicalClassPatches(payload.classes), {
        syncBaselineCodes: true,
      });
      classesRef.current = renumbered;
      setClasses(renumbered);
      if (Array.isArray(payload.locations) && payload.locations.length > 0) setLocations(payload.locations);
      let mergeMap = {};
      if (Array.isArray(payload.units) && payload.units.length > 0) {
        const resU = hydrateFullUnitsWithMergeMap(payload.units, initialAllocData.units);
        mergeMap = resU.mergeMap;
        setUnits(resU.units);
      }
      if (payload.programDemands) {
        setProgramDemands(hydrateProgramDemands(payload.programDemands, initialAllocData.programDemands, mergeMap));
      }
      if (payload.allocations || payload.onlineAllocations) {
        const dual = hydrateDualAllocations(payload.allocations, payload.onlineAllocations, renumbered);
        setAllocations(mergeAllocationMapsByUnitMap(dual.allocations, mergeMap));
        setOnlineAllocations(mergeAllocationMapsByUnitMap(dual.onlineAllocations, mergeMap));
      }
      if (Array.isArray(payload.orgLog)) setOrgLog(payload.orgLog);
      if (payload.defaultThreshold) setDefaultThreshold(payload.defaultThreshold);
      if (payload.locationThresholds) setLocationThresholds(payload.locationThresholds);
      if (payload.audienceThreshold) setAudienceThreshold(payload.audienceThreshold);
      if (typeof payload.includeOnlineInAudience === 'boolean') {
        setIncludeOnlineInAudience(payload.includeOnlineInAudience);
      }
      if (payload.disabledAudienceSections) setDisabledAudienceSections(payload.disabledAudienceSections);

      setUndoStack([]);
      setRedoStack([]);
      setHasUnsavedChanges(false);
      setRemoteNewerMeta(null);

      if (metaObj && metaObj.version) {
        appliedCloudVersionRef.current = metaObj.version;
        setCloudMeta(metaObj);
        setLastSavedAt(metaObj.savedAt || null);
      }

      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ ...payload, savedAt: metaObj?.savedAt || null })
        );
      } catch (_) {}
    },
    []
  );

  // Pull latest shared state from Firebase Cloud
  const handlePullLatestFromCloud = useCallback(
    async ({ silent = false } = {}) => {
      try {
        const { meta, data } = await fetchCloudCurrent();
        if (meta) setCloudMeta(meta);
        if (data && Array.isArray(data.classes) && data.classes.length > 0) {
          applyFullStatePayload(data, meta);
          if (!silent) {
            showToast(
              `☁️ Đã tải bản mới nhất trên Cloud (${meta?.savedBy || 'Nhóm'} • ${meta?.savedAt || ''}).`,
              'success'
            );
          }
        } else if (!silent) {
          showToast('Cloud chưa có bản lưu chung nào (đang hiển thị dữ liệu chuẩn 2027).', 'info');
        }
      } catch (err) {
        if (!silent) showToast('Không thể tải từ Cloud: ' + err.message, 'error');
      }
    },
    [applyFullStatePayload, showToast]
  );

  // Initial Cloud load + Live Real-time SSE listener
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { meta, data } = await fetchCloudCurrent();
        if (!active) return;
        setCloudStatus('connected');
        if (meta && data && Array.isArray(data.classes) && data.classes.length > 0) {
          applyFullStatePayload(data, meta);
        }
      } catch (err) {
        if (active) setCloudStatus('offline');
        console.warn('Initial cloud load skipped:', err);
      }
    })();

    const unsub = subscribeCloudMeta(
      async (newMeta) => {
        if (!active || !newMeta || !newMeta.version) return;
        if (newMeta.version <= appliedCloudVersionRef.current) return;
        if (!hasUnsavedRef.current) {
          // Viewer or idle editor -> auto-pull seamlessly!
          try {
            const { meta, data } = await fetchCloudCurrent();
            if (!active || !data) return;
            applyFullStatePayload(data, meta || newMeta);
            showToast(
              `☁️ Đã tự động cập nhật bản mới từ ${newMeta.savedBy} (${newMeta.savedAt})!`,
              'info'
            );
          } catch (_) {}
        } else {
          // User has unsaved local edits -> alert politely without clobbering their work!
          setRemoteNewerMeta(newMeta);
          showToast(
            `🔔 ${newMeta.savedBy} vừa lưu bản mới (${newMeta.savedAt}). Bấm thanh vàng để tải bản mới.`,
            'info'
          );
        }
      },
      (st) => active && setCloudStatus(st)
    );

    return () => {
      active = false;
      unsub();
    };
  }, [applyFullStatePayload, showToast]);

  // Real-time Dual Conflict Detection (Venue + Audience)
  const conflictReport = useMemo(
    () =>
      detectConflicts(classes, locations, {
        defaultThreshold,
        locationThresholds,
        includeOnlineConflicts: false,
        audienceThreshold,
        includeOnlineInAudience,
        disabledAudienceSections,
      }),
    [classes, locations, defaultThreshold, locationThresholds, audienceThreshold, includeOnlineInAudience, disabledAudienceSections]
  );

  // Real-time KPIs
  const kpis = useMemo(
    () => computeKpis(classes, locations, conflictReport, holidays),
    [classes, locations, conflictReport, holidays]
  );

  // Filtered classes & visible locations
  const { visibleClasses, visibleLocations } = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const onlineSet = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));

    const filtered = classes.filter((cls) => {
      if (!filters.showOnline && onlineSet.has(cls.location)) return false;
      if (filters.location !== 'ALL' && cls.location !== filters.location) return false;
      if (filters.section !== 'ALL' && cls.section !== filters.section) return false;
      if (filters.team !== 'ALL' && (cls.assignedTeam || '100% Giảng viên Agribank') !== filters.team) return false;
      if (filters.group !== 'ALL' && cls.group !== filters.group) return false;
      if (filters.mode !== 'ALL' && !cls.mode.toLowerCase().includes(filters.mode.toLowerCase())) return false;
      if (filters.onlyModified && !isClassModified(cls)) return false;
      if (filters.onlyHybrid && !isHybridClass(cls)) return false;
      if (filters.onlyNew2027 && !cls.isNew2027) return false;
      if (filters.onlyAudienceConflicts && !conflictReport.audienceConflictClassIds.has(cls.id)) return false;

      if (filters.period !== 'ALL') {
        const m = getMonthFromISO(cls.startDate);
        if (filters.period.startsWith('M') && m !== Number(filters.period.slice(1))) return false;
        if (filters.period.startsWith('Q') && getQuarterFromMonth(m) !== Number(filters.period.slice(1))) return false;
      }

      if (q) {
        const hay = `${cls.code} ${cls.programName} ${cls.location} ${cls.assignedTeam || ''} ${cls.lecturer} ${cls.hp} ${cls.sectionTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    let locs = locations.filter((l) => {
      if (!filters.showOnline && l.isOnline) return false;
      if (filters.location !== 'ALL' && l.id !== filters.location) return false;
      if (filters.onlyConflictLocations && !(conflictReport.conflictCountByLocation.get(l.id) > 0)) return false;
      return true;
    });

    // When filtering by search, section, team, hybrid, new2027, audience conflicts, or modified only -> hide empty rows for clarity
    if (q || filters.onlyModified || filters.onlyHybrid || filters.onlyNew2027 || filters.onlyAudienceConflicts || filters.section !== 'ALL' || filters.team !== 'ALL') {
      const present = new Set(filtered.map((c) => c.location));
      locs = locs.filter((l) => present.has(l.id));
    }

    const allowedLocIds = new Set(locs.map((l) => l.id));
    return {
      visibleClasses: filtered.filter((c) => allowedLocIds.has(c.location)),
      visibleLocations: locs,
    };
  }, [classes, locations, filters, conflictReport]);

  // Preserve visual date center when zooming in/out between Weekly and Daily views!
  const handleChangeZoom = useCallback(
    (nextZoomKey) => {
      const container = scrollContainerRef.current;
      const oldDw = (ZOOM_PRESETS[zoomKey] || ZOOM_PRESETS.standard).dayWidth;
      const newDw = (ZOOM_PRESETS[nextZoomKey] || ZOOM_PRESETS.standard).dayWidth;
      let centerDay = 90;
      if (container) {
        centerDay = (container.scrollLeft + container.clientWidth * 0.35) / oldDw;
      }
      setZoomKey(nextZoomKey);
      requestAnimationFrame(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollLeft = Math.max(
            0,
            centerDay * newDw - scrollContainerRef.current.clientWidth * 0.35
          );
        }
      });
    },
    [zoomKey]
  );

  const scrollToMonth = useCallback(
    (monthNum) => {
      const m = calendar.months[monthNum - 1];
      if (!m || !scrollContainerRef.current) return;
      const dw = (ZOOM_PRESETS[zoomKey] || ZOOM_PRESETS.standard).dayWidth;
      scrollContainerRef.current.scrollTo({
        left: Math.max(0, m.startDayIdx * dw - 24),
        behavior: 'smooth',
      });
    },
    [calendar, zoomKey]
  );

  const handleJumpToConflict = useCallback(
    (cluster) => {
      if (filters.location !== 'ALL' && cluster.type === 'venue' && filters.location !== cluster.location) {
        setFilters((f) => ({ ...f, location: 'ALL' }));
      }
      if (filters.section !== 'ALL' && cluster.type === 'audience' && filters.section !== cluster.section) {
        setFilters((f) => ({ ...f, section: 'ALL' }));
      }
      if (filters.period !== 'ALL') {
        setFilters((f) => ({ ...f, period: 'ALL' }));
      }

      setHighlightedClassIds(new Set(cluster.classIds));
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => setHighlightedClassIds(new Set()), 3800);

      requestAnimationFrame(() => {
        const container = scrollContainerRef.current;
        if (!container) return;
        const dw = (ZOOM_PRESETS[zoomKey] || ZOOM_PRESETS.standard).dayWidth;
        const targetX = Math.max(0, cluster.startIdx * dw - container.clientWidth * 0.28);

        const targetLoc = cluster.location || (cluster.classes && cluster.classes[0]?.location);
        const rowEl = targetLoc
          ? container.querySelector(`[data-location-row="${CSS.escape(targetLoc)}"]`)
          : null;
        let targetY = container.scrollTop;
        if (rowEl) {
          targetY = Math.max(0, rowEl.offsetTop - 95);
        }

        container.scrollTo({ left: targetX, top: targetY, behavior: 'smooth' });
      });

      // On mobile/tablet overlay, close the conflict drawer after jumping so the highlighted bar is visible immediately
      if (window.innerWidth < 1024) {
        setIsConflictPanelOpen(false);
      }
    },
    [filters, zoomKey]
  );

  // Initial scroll to late March / April so peak months + Giỗ Tổ holiday are immediately visible
  useEffect(() => {
    const t = setTimeout(() => {
      if (scrollContainerRef.current) {
        const m4 = calendar.months[3]; // April
        const dw = ZOOM_PRESETS.standard.dayWidth;
        scrollContainerRef.current.scrollLeft = Math.max(0, m4.startDayIdx * dw - 180);
      }
    }, 80);
    return () => clearTimeout(t);
  }, [calendar]);

  const handleClassMoveOrResize = useCallback(
    (classId, patch) => {
      const target = classesRef.current.find((c) => c.id === classId);
      const oldCode = target?.code || '';
      commitClasses((prev) =>
        prev.map((c) =>
          c.id === classId
            ? { ...c, ...patch, plannedMonth: getMonthFromISO(patch.startDate) }
            : c
        )
      );
      const afterTarget = classesRef.current.find((c) => c.id === classId);
      const newCode = afterTarget?.code || oldCode;
      const renumNote = oldCode && newCode && oldCode !== newCode ? ` (đổi mã ${oldCode} → ${newCode})` : '';
      showToast(
        afterTarget
          ? `Đã cập nhật ${newCode}: ${patch.location} (${formatShortRange(patch.startDate, patch.endDate)})${renumNote}`
          : 'Đã cập nhật lịch học.',
        'success'
      );
    },
    [commitClasses, showToast]
  );

  const handleModalSave = useCallback(
    (updatedCls) => {
      const onlineSet = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));
      const secStyle = getAudienceStyle(updatedCls.section);
      const nextSectionTitle = secStyle ? secStyle.label : updatedCls.sectionTitle || '';

      if (editingState?.isNew) {
        const newItem = {
          ...updatedCls,
          sectionTitle: nextSectionTitle,
          id: `NEW-${Date.now()}`,
          isAdded: true,
          original: null,
        };
        commitClasses((prev) => [...prev, newItem], `Đã thêm lớp mới ${newItem.code} tại ${newItem.location}.`);
        if (isHybridClass(newItem) && !onlineSet.has(newItem.location)) {
          setOnlineAllocations((prev) => ({ ...prev, [newItem.id]: prev[newItem.id] || {} }));
        }
        setEditingState(null);
        return;
      }

      const prevClasses = classesRef.current;
      const prevCls = prevClasses.find((c) => c.id === updatedCls.id) || null;
      const progCode = updatedCls.programCode || prevCls?.programCode || '';
      const wasHybrid = prevCls ? isHybridClass(prevCls) : false;
      const nowHybrid = isHybridClass(updatedCls);

      // Propagate program-level metadata to ALL sibling classes of the same program,
      // EXCEPT 'mode' (Hình thức), location, dates, learners, code, and note which stay per-class!
      let siblingCount = 0;
      const patchedList = prevClasses.map((c) => {
        if (c.id === updatedCls.id) {
          return {
            ...updatedCls,
            sectionTitle: updatedCls.section !== prevCls?.section ? nextSectionTitle : c.sectionTitle || nextSectionTitle,
          };
        }
        if (progCode && c.programCode === progCode) {
          siblingCount++;
          return {
            ...c,
            programName: updatedCls.programName,
            assignedTeam: updatedCls.assignedTeam,
            section: updatedCls.section,
            sectionTitle: updatedCls.section !== prevCls?.section ? nextSectionTitle : c.sectionTitle || nextSectionTitle,
            group: updatedCls.group,
            lecturer: updatedCls.lecturer,
            audience: updatedCls.audience,
          };
        }
        return c;
      });

      // Synchronize programDemands immediately so Tab 2 (Phân bổ Tổng thể), Tooltips & Excel exports reflect edits
      if (progCode) {
        const progAllocClasses = patchedList.filter(
          (c) => c.programCode === progCode && !onlineSet.has(c.location)
        );
        const anyHyb = progAllocClasses.some((c) => isHybridClass(c));
        const anyDir = progAllocClasses.some((c) => !isHybridClass(c));
        const nextProgMode =
          anyHyb && anyDir
            ? 'Kết hợp & Trực tiếp'
            : anyHyb
            ? 'Kết hợp'
            : progAllocClasses.length > 0
            ? 'Trực tiếp'
            : updatedCls.mode;
        const learnersChanged = prevCls && Number(prevCls.learners) !== Number(updatedCls.learners);
        const nextTargetTotal = progAllocClasses.reduce((s, c) => s + (Number(c.learners) || 0), 0);

        setProgramDemands((prevDem) => {
          const curPm = prevDem[progCode];
          if (!curPm && progAllocClasses.length === 0) return prevDem;
          return {
            ...prevDem,
            [progCode]: {
              ...(curPm || {
                programCode: progCode,
                hasMau04: false,
                rawTotal: 0,
                demands: {},
              }),
              programName: updatedCls.programName,
              assignedTeam: updatedCls.assignedTeam,
              section: updatedCls.section,
              audience: updatedCls.audience,
              mode: nextProgMode,
              ...(learnersChanged && nextTargetTotal > 0 ? { targetTotal: nextTargetTotal } : {}),
            },
          };
        });
      }

      // Synchronize Online allocation column when this class switches between Kết hợp <-> Trực tiếp
      let modeNote = '';
      if (wasHybrid && !nowHybrid) {
        setOnlineAllocations((prev) => {
          if (!prev || !(updatedCls.id in prev)) return prev;
          const next = { ...prev };
          delete next[updatedCls.id];
          return next;
        });
        modeNote = ' • Đã ẩn cột Trực tuyến bên Phân bổ';
      } else if (!wasHybrid && nowHybrid && !onlineSet.has(updatedCls.location)) {
        setOnlineAllocations((prev) => ({
          ...prev,
          [updatedCls.id]: (prev && prev[updatedCls.id]) || {},
        }));
        modeNote = ' • Đã tự động thêm cột Trực tuyến bên Phân bổ';
      }

      const syncNote =
        siblingCount > 0 ? ` (đồng bộ thông tin CT sang cả ${siblingCount + 1} lớp ${progCode})` : '';
      commitClasses(patchedList, `Đã lưu ${updatedCls.code}${syncNote}${modeNote}.`);
      setEditingState(null);
    },
    [editingState, locations, commitClasses]
  );

  const handleModalDelete = useCallback(
    (classId) => {
      const target = classesRef.current.find((c) => c.id === classId);
      commitClasses((prev) => prev.filter((c) => c.id !== classId), `Đã xóa lớp ${target?.code || ''}.`);
      setEditingState(null);
    },
    [commitClasses]
  );

  const handleModalDuplicate = useCallback(
    (cls) => {
      const shiftedStart = addDaysISO(cls.startDate, 7);
      const shiftedEnd = addDaysISO(cls.endDate, 7);
      const copy = {
        ...cls,
        id: `DUP-${Date.now()}`,
        code: `${cls.code}-COPY`,
        startDate: shiftedStart <= '2027-12-31' ? shiftedStart : cls.startDate,
        endDate: shiftedEnd <= '2027-12-31' ? shiftedEnd : cls.endDate,
        isAdded: true,
        original: null,
      };
      commitClasses((prev) => [...prev, copy], `Đã nhân bản lớp ${copy.code} (+7 ngày).`);
      setEditingState(null);
    },
    [commitClasses]
  );

  const handleJumpToClassOnGantt = useCallback(
    (cls) => {
      setActiveView('gantt');
      setFilters((f) => ({
        ...f,
        location: f.location !== 'ALL' && f.location !== cls.location ? 'ALL' : f.location,
        period: 'ALL',
      }));
      setHighlightedClassIds(new Set([cls.id]));
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => setHighlightedClassIds(new Set()), 3800);

      setTimeout(() => {
        const container = scrollContainerRef.current;
        if (!container) return;
        const dw = (ZOOM_PRESETS[zoomKey] || ZOOM_PRESETS.standard).dayWidth;
        const targetX = Math.max(0, dateToDayIndex(cls.startDate) * dw - container.clientWidth * 0.28);
        const rowEl = container.querySelector(`[data-location-row="${CSS.escape(cls.location)}"]`);
        const targetY = rowEl ? Math.max(0, rowEl.offsetTop - 95) : container.scrollTop;
        container.scrollTo({ left: targetX, top: targetY, behavior: 'smooth' });
      }, 90);
    },
    [zoomKey]
  );

  // Allocation Handlers (Direct + Online for Hybrid classes)
  const handleUpdateAllocationCell = useCallback((classId, unitId, qty) => {
    const n = Math.max(0, parseInt(qty, 10) || 0);
    setAllocations((prev) => {
      const curMap = { ...(prev[classId] || {}) };
      if (n > 0) curMap[unitId] = n;
      else delete curMap[unitId];
      return { ...prev, [classId]: curMap };
    });
    setHasUnsavedChanges(true);
  }, []);

  const handleUpdateOnlineAllocationCell = useCallback((classId, unitId, qty) => {
    const n = Math.max(0, parseInt(qty, 10) || 0);
    setOnlineAllocations((prev) => {
      const curMap = { ...(prev[classId] || {}) };
      if (n > 0) curMap[unitId] = n;
      else delete curMap[unitId];
      return { ...prev, [classId]: curMap };
    });
    setHasUnsavedChanges(true);
  }, []);

  const handleUpdateClassAllocations = useCallback((classId, nextUnitMap) => {
    setAllocations((prev) => ({ ...prev, [classId]: { ...nextUnitMap } }));
    setHasUnsavedChanges(true);
  }, []);

  const handleUpdateClassOnlineAllocations = useCallback((classId, nextUnitMap) => {
    setOnlineAllocations((prev) => ({ ...prev, [classId]: { ...nextUnitMap } }));
    setHasUnsavedChanges(true);
  }, []);

  const handleAutoAllocateSingleClass = useCallback(
    (cls) => {
      const suggested = autoAllocateSingleClass(
        cls,
        classesRef.current,
        locations,
        units,
        programDemands,
        allocations,
        onlineAllocations
      );
      setAllocations((prev) => ({ ...prev, [cls.id]: suggested.direct || {} }));
      if (isHybridClass(cls)) {
        setOnlineAllocations((prev) => ({ ...prev, [cls.id]: suggested.online || {} }));
      }
      setHasUnsavedChanges(true);
      const dTot = Object.values(suggested.direct || {}).reduce((a, b) => a + b, 0);
      const oTot = Object.values(suggested.online || {}).reduce((a, b) => a + b, 0);
      showToast(
        isHybridClass(cls)
          ? `Đã tự động gợi ý phân bổ lớp ${cls.code}: ${dTot} HV Trực tiếp (≤5/ĐV) + ${oTot} HV Trực tuyến (≤20/ĐV).`
          : `Đã tự động gợi ý phân bổ ${dTot} HV cho lớp ${cls.code}.`,
        'success'
      );
    },
    [locations, units, programDemands, allocations, onlineAllocations, showToast]
  );

  const handleAutoAllocateAll = useCallback(
    (trimPct = 100) => {
      const res = autoAllocateAllPhysical(
        classesRef.current,
        locations,
        units,
        programDemands,
        trimPct
      );
      setAllocations(res.allocations);
      setOnlineAllocations(res.onlineAllocations);
      setHasUnsavedChanges(true);
      let dSeats = 0;
      let oSeats = 0;
      for (const am of Object.values(res.allocations || {})) {
        for (const v of Object.values(am)) dSeats += v;
      }
      for (const am of Object.values(res.onlineAllocations || {})) {
        for (const v of Object.values(am)) oSeats += v;
      }
      showToast(
        `Đã tự động phân bổ 256 lớp (mức ${trimPct}%): ${(dSeats + oSeats).toLocaleString('vi-VN')} lượt HV (Trực tiếp: ${dSeats.toLocaleString('vi-VN')} • Trực tuyến: ${oSeats.toLocaleString('vi-VN')}).`,
        'success'
      );
    },
    [locations, units, programDemands, showToast]
  );

  const handleApplyOrgAction = useCallback(
    (action) => {
      try {
        const res = applyOrgRestructure({ units, programDemands, allocations, onlineAllocations }, action);
        setUnits(res.units);
        setProgramDemands(res.programDemands);
        setAllocations(res.allocations);
        setOnlineAllocations(res.onlineAllocations);
        setOrgLog((prev) => [res.logEntry, ...prev]);
        setHasUnsavedChanges(true);
        showToast(res.logEntry.summary, 'success');
      } catch (err) {
        showToast(err.message || 'Lỗi cập nhật biến động đơn vị.', 'error');
      }
    },
    [units, programDemands, allocations, onlineAllocations, showToast]
  );

  // Build snapshot payload & summary stats for Cloud / LocalStorage / JSON
  const buildCurrentPayload = useCallback(
    () => ({
      classes,
      locations,
      units,
      programDemands,
      allocations,
      onlineAllocations,
      orgLog,
      defaultThreshold,
      locationThresholds,
      audienceThreshold,
      includeOnlineInAudience,
      disabledAudienceSections,
    }),
    [
      classes,
      locations,
      units,
      programDemands,
      allocations,
      onlineAllocations,
      orgLog,
      defaultThreshold,
      locationThresholds,
      audienceThreshold,
      includeOnlineInAudience,
      disabledAudienceSections,
    ]
  );

  const buildCurrentStats = useCallback(() => {
    let allocated = 0;
    for (const am of Object.values(allocations || {})) {
      for (const v of Object.values(am || {})) allocated += Number(v) || 0;
    }
    for (const am of Object.values(onlineAllocations || {})) {
      for (const v of Object.values(am || {})) allocated += Number(v) || 0;
    }
    return {
      classes: classes.length,
      modified: kpis.modifiedCount,
      allocated,
      units: activeUnitsCount,
    };
  }, [classes.length, kpis.modifiedCount, allocations, onlineAllocations, activeUnitsCount]);

  // Cloud Auth & Save & 15-Version History Handlers
  const handleUnlockEditor = useCallback(
    (userName) => {
      saveCloudAuth(userName);
      setCloudAuth({ unlocked: true, userName });
      showToast(`🔓 Đã mở khóa quyền Điều phối (${userName}). Bạn có thể Lưu bản chung lên Cloud!`, 'success');
    },
    [showToast]
  );

  const handleLockEditor = useCallback(() => {
    clearCloudAuth();
    setCloudAuth({ unlocked: false, userName: '' });
    showToast('🔒 Đã khóa về Chế độ Xem (Read-only).', 'info');
  }, [showToast]);

  const handleRefreshHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const list = await fetchCloudHistoryList();
      setHistoryList(list);
    } catch (err) {
      showToast('Không thể tải lịch sử phiên bản: ' + err.message, 'error');
    } finally {
      setIsLoadingHistory(false);
    }
  }, [showToast]);

  const handleSaveToCloud = useCallback(
    async ({ note = '', force = false } = {}) => {
      if (!cloudAuth?.unlocked) {
        setCloudModalState({ isOpen: true, tab: 'sync' });
        return { ok: false };
      }
      setIsSavingCloud(true);
      try {
        const payload = buildCurrentPayload();
        const savedMeta = await saveCloudState(payload, {
          savedBy: cloudAuth.userName,
          note,
          stats: buildCurrentStats(),
          expectedVersion: appliedCloudVersionRef.current || null,
          force,
        });
        appliedCloudVersionRef.current = savedMeta.version;
        setCloudMeta(savedMeta);
        setLastSavedAt(savedMeta.savedAt);
        setHasUnsavedChanges(false);
        setRemoteNewerMeta(null);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...payload, savedAt: savedMeta.savedAt }));
        } catch (_) {}
        showToast(
          `☁️ Đã lưu bản chung lên Cloud (${savedMeta.savedAt}) — Cả nhóm sẽ tự động thấy ngay!`,
          'success'
        );
        handleRefreshHistory();
        setCloudModalState((s) => ({ ...s, isOpen: false }));
        return { ok: true, meta: savedMeta };
      } catch (err) {
        if (err.code === 'VERSION_CONFLICT' && err.latestMeta) {
          return { ok: false, conflictMeta: err.latestMeta };
        }
        showToast('Lỗi lưu lên Cloud: ' + err.message, 'error');
        return { ok: false };
      } finally {
        setIsSavingCloud(false);
      }
    },
    [cloudAuth, buildCurrentPayload, buildCurrentStats, showToast, handleRefreshHistory]
  );

  const handleRestoreSnapshot = useCallback(
    async (snap) => {
      if (!cloudAuth?.unlocked) return;
      try {
        // Auto-backup current unsaved work before rolling back so nothing is ever lost
        if (hasUnsavedRef.current) {
          await saveCloudState(buildCurrentPayload(), {
            savedBy: cloudAuth.userName,
            note: `Tự động sao lưu trước khi khôi phục bản ${snap.savedAt}`,
            stats: buildCurrentStats(),
            force: true,
          });
        }
        const fullSnap = await fetchCloudSnapshot(snap.id);
        const restoredMeta = await saveCloudState(fullSnap.data, {
          savedBy: cloudAuth.userName,
          note: `Khôi phục từ bản lúc ${snap.savedAt} (${snap.savedBy || ''})`,
          stats: snap.stats || buildCurrentStats(),
          force: true,
        });
        applyFullStatePayload(fullSnap.data, restoredMeta);
        await handleRefreshHistory();
        showToast(
          `↩️ Đã khôi phục thành công phiên bản lúc ${snap.savedAt} và đồng bộ cho cả nhóm!`,
          'success'
        );
      } catch (err) {
        showToast('Lỗi khôi phục phiên bản: ' + err.message, 'error');
      }
    },
    [cloudAuth, buildCurrentPayload, buildCurrentStats, applyFullStatePayload, handleRefreshHistory, showToast]
  );

  const handleExportBackupJSON = useCallback(() => {
    try {
      exportBackupJsonFile(buildCurrentPayload(), {
        savedBy: cloudAuth?.userName || 'Người dùng',
        cloudVersion: appliedCloudVersionRef.current || null,
        stats: buildCurrentStats(),
      });
      showToast('Đã tải về file phương án dự phòng (.json)!', 'success');
    } catch (err) {
      showToast('Lỗi xuất file JSON: ' + err.message, 'error');
    }
  }, [buildCurrentPayload, buildCurrentStats, cloudAuth, showToast]);

  const handleImportBackupJSON = useCallback(
    async (file) => {
      try {
        const { data } = await parseBackupJsonFile(file);
        applyFullStatePayload(data, null);
        setHasUnsavedChanges(true);
        setCloudModalState({ isOpen: true, tab: 'sync' });
        showToast(
          `Đã nạp phương án từ "${file.name}". Bấm "Lưu bản chung" nếu muốn cập nhật lên Cloud cho cả nhóm.`,
          'success'
        );
      } catch (err) {
        showToast(err.message || 'Lỗi đọc file JSON.', 'error');
      }
    },
    [applyFullStatePayload, showToast]
  );

  const handleSaveDraft = useCallback(() => {
    try {
      const savedAt = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          classes,
          locations,
          units,
          programDemands,
          allocations,
          onlineAllocations,
          orgLog,
          defaultThreshold,
          locationThresholds,
          audienceThreshold,
          includeOnlineInAudience,
          disabledAudienceSections,
          savedAt,
        })
      );
      setLastSavedAt(savedAt);
      showToast(`Đã lưu nháp lịch & phân bổ vào trình duyệt (${savedAt}).`, 'success');
    } catch (err) {
      showToast('Không thể lưu vào trình duyệt: ' + err.message, 'error');
    }
  }, [classes, locations, units, programDemands, allocations, orgLog, defaultThreshold, locationThresholds, audienceThreshold, includeOnlineInAudience, disabledAudienceSections, showToast]);

  const handleReset = useCallback(() => {
    if (!window.confirm(`Khôi phục toàn bộ ${initialData.classes.length} lớp và bảng phân bổ về bản gốc ban đầu?`)) return;
    localStorage.removeItem(STORAGE_KEY);
    setLastSavedAt(null);
    setLocations(initialData.locations);
    setUnits(cloneDeepObj(initialAllocData.units));
    setProgramDemands(cloneDeepObj(initialAllocData.programDemands));
    setAllocations(cloneDeepObj(initialAllocData.initialAllocations));
    setOnlineAllocations(cloneDeepObj(initialAllocData.initialOnlineAllocations || {}));
    setOrgLog([]);
    commitClasses(cloneClasses(initialData.classes), 'Đã khôi phục toàn bộ lịch & phân bổ về bản gốc.');
  }, [initialData, initialAllocData, commitClasses]);

  const handleUploadExcel = useCallback(
    async (file) => {
      try {
        showToast(`Đang đọc file "${file.name}"...`, 'info');
        const res = await parseUploadedExcel(file, locations, programCodes);
        setLocations(res.locations);
        commitClasses(
          res.classes,
          `Đã nạp thành công ${res.classes.length} lớp từ "${file.name}" (sheet: ${res.sheetName}).`
        );
      } catch (err) {
        showToast(err.message || 'Lỗi đọc file Excel.', 'error');
      }
    },
    [locations, programCodes, commitClasses, showToast]
  );

  const handleExportPlan = useCallback(() => {
    try {
      exportUpdatedPlanExcel(classes, conflictReport);
      showToast('Đã xuất File Kế hoạch Cập nhật theo Thời gian (.xlsx) kèm sheet Trùng địa điểm & Trùng đối tượng!', 'success');
    } catch (err) {
      showToast('Lỗi xuất Excel: ' + err.message, 'error');
    }
  }, [classes, conflictReport, showToast]);

  const handleExportPlanByProgram = useCallback(() => {
    try {
      exportPlanByProgramExcel(classes, conflictReport);
      showToast('Đã xuất File Kế hoạch Cập nhật theo Chương trình (Thứ tự Phụ lục I, gộp ô tên CT & Tổ phụ trách)!', 'success');
    } catch (err) {
      showToast('Lỗi xuất Excel theo Chương trình: ' + err.message, 'error');
    }
  }, [classes, conflictReport, showToast]);

  const handleExportMatrix = useCallback(() => {
    try {
      exportMatrixScheduleExcel(classes, locations, holidays, programCodes, conflictReport);
      showToast('Đã xuất File Ma trận Lịch Tuần/Địa điểm (.xlsx) theo mẫu Agribank!', 'success');
    } catch (err) {
      showToast('Lỗi xuất Ma trận Excel: ' + err.message, 'error');
    }
  }, [classes, locations, holidays, programCodes, conflictReport, showToast]);

  const handleExportMasterAlloc = useCallback(() => {
    try {
      exportMasterAllocationExcel(units, classes, locations, programDemands, allocations, orgLog, onlineAllocations);
      showToast('Đã xuất File Phân bổ 2027 chung (.xlsx) kèm 2 cột Trực tiếp / Trực tuyến cho lớp Kết hợp!', 'success');
    } catch (err) {
      showToast('Lỗi xuất Phân bổ chung: ' + err.message, 'error');
    }
  }, [units, classes, locations, programDemands, allocations, orgLog, onlineAllocations, showToast]);

  const handleExportClassRoster = useCallback(() => {
    try {
      exportClassRosterExcel(units, classes, locations, allocations, onlineAllocations);
      showToast('Đã xuất Phiếu phân bổ chi tiết theo từng Lớp (.xlsx)!', 'success');
    } catch (err) {
      showToast('Lỗi xuất Phiếu phân bổ theo lớp: ' + err.message, 'error');
    }
  }, [units, classes, locations, allocations, onlineAllocations, showToast]);

  const handleExportSingleClass = useCallback(
    (cls, progMeta) => {
      try {
        exportSingleClassAllocationExcel(
          cls,
          units,
          allocations,
          progMeta || programDemands[cls.programCode] || null,
          onlineAllocations
        );
        showToast(`Đã xuất file Excel phân bổ riêng cho lớp ${cls.code}!`, 'success');
      } catch (err) {
        showToast('Lỗi xuất Excel lớp: ' + err.message, 'error');
      }
    },
    [units, allocations, onlineAllocations, programDemands, showToast]
  );

  const handleExportSingleProgram = useCallback(
    (prog) => {
      try {
        exportSingleProgramAllocationExcel(prog, units, allocations, onlineAllocations);
        showToast(`Đã xuất file Excel phân bổ chương trình ${prog.programCode} (Tổng hợp + từng lớp)!`, 'success');
      } catch (err) {
        showToast('Lỗi xuất Excel chương trình: ' + err.message, 'error');
      }
    },
    [units, allocations, onlineAllocations, showToast]
  );

  return html`
    <div className="min-h-[100dvh] lg:h-screen w-full flex flex-col bg-[#F8FAFC] lg:overflow-hidden print-expand">
      <!-- Print-only Header Banner -->
      <div className="print-only px-4 py-2 border-b-2 border-[#AE1C3F] mb-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-bold text-[#AE1C3F] text-base">
              AGRIBANK — LỊCH TRIỂN KHAI KẾ HOẠCH ĐÀO TẠO NĂM 2027
            </div>
            <div className="text-xs text-slate-600">
              Tổng số lớp: ${kpis.totalClasses} • Địa điểm: ${kpis.activeLocationsCount} • Trùng địa điểm: ${kpis.venueConflictCount} • Trùng đối tượng: ${kpis.audienceConflictCount} • Đã điều chỉnh: ${kpis.modifiedCount}
            </div>
          </div>
          <div className="text-xs text-slate-500">Ngày in: ${new Date().toLocaleDateString('vi-VN')}</div>
        </div>
      </div>

      <!-- Branded Top Header + 3-View Switcher -->
      <${Header}
        activeView=${activeView}
        onChangeView=${setActiveView}
        canUndo=${undoStack.length > 0}
        canRedo=${redoStack.length > 0}
        undoCount=${undoStack.length}
        redoCount=${redoStack.length}
        modifiedCount=${kpis.modifiedCount}
        venueConflictCount=${kpis.venueConflictCount}
        audienceConflictCount=${kpis.audienceConflictCount}
        activeUnitsCount=${activeUnitsCount}
        orgLogCount=${orgLog.length}
        lastSavedAt=${lastSavedAt}
        cloudAuth=${cloudAuth}
        cloudStatus=${cloudStatus}
        cloudMeta=${cloudMeta}
        hasUnsavedChanges=${hasUnsavedChanges}
        remoteNewerMeta=${remoteNewerMeta}
        isConflictPanelOpen=${isConflictPanelOpen}
        onToggleConflictPanel=${() => setIsConflictPanelOpen((v) => !v)}
        onOpenOrgModal=${() => setIsOrgModalOpen(true)}
        onOpenCloudModal=${(tab = 'sync') => setCloudModalState({ isOpen: true, tab })}
        onPullLatestFromCloud=${() => handlePullLatestFromCloud({ silent: false })}
        onUndo=${handleUndo}
        onRedo=${handleRedo}
        onReset=${handleReset}
        onSaveDraft=${handleSaveDraft}
        onUploadExcel=${handleUploadExcel}
        onExportPlan=${handleExportPlan}
        onExportPlanByProgram=${handleExportPlanByProgram}
        onExportMatrix=${handleExportMatrix}
        onExportMasterAlloc=${handleExportMasterAlloc}
        onExportClassRoster=${handleExportClassRoster}
        onPrint=${() => window.print()}
        onAddNewClass=${() =>
          setEditingState({
            isNew: true,
            initialTab: 'info',
            cls: {
              id: 'NEW',
              code: 'PS-CT/27-01',
              programCode: 'PS-CT',
              programName: '',
              section: 'II',
              group: 'A',
              mode: 'Trực tiếp',
              location: 'Hà Nội',
              startDate: '2027-04-05',
              endDate: '2027-04-06',
              durationDays: 2,
              learners: 50,
              assignedTeam: '100% Giảng viên Agribank',
              lecturer: '',
              note: '',
            },
          })}
      />

      ${activeView === 'gantt' &&
        html`
          <!-- KPI Dashboard & Interactive 15-Section Audience Legend -->
          <${KpiBar}
            kpis=${kpis}
            visibleCount=${visibleClasses.length}
            selectedSection=${filters.section}
            onSelectSection=${(sec) => setFilters((f) => ({ ...f, section: sec }))}
            onOpenConflicts=${(tabName) => {
              if (tabName) setConflictPanelTab(tabName);
              setIsConflictPanelOpen(true);
            }}
            onFilterModified=${() => setFilters((f) => ({ ...f, onlyModified: !f.onlyModified }))}
            onJumpPeakMonth=${scrollToMonth}
          />

          <!-- Filter Bar & Zoom Controls -->
          <${FilterBar}
            filters=${filters}
            onChangeFilters=${setFilters}
            onClearFilters=${() => setFilters({ ...DEFAULT_FILTERS, showOnline: filters.showOnline })}
            locations=${locations}
            defaultThreshold=${defaultThreshold}
            onChangeDefaultThreshold=${setDefaultThreshold}
            zoomKey=${zoomKey}
            onChangeZoom=${handleChangeZoom}
            onScrollToMonth=${scrollToMonth}
          />

          <!-- Main Workspace: Interactive Gantt Matrix + 3-Tab Conflict Panel -->
          <main className="flex-1 lg:min-h-0 px-3 sm:px-4 pb-3 flex gap-3 lg:overflow-hidden print-expand">
            <${TimelineMatrix}
              classes=${visibleClasses}
              allClasses=${classes}
              locations=${visibleLocations}
              holidays=${holidays}
              conflictReport=${conflictReport}
              allocations=${allocations}
              onlineAllocations=${onlineAllocations}
              zoomKey=${zoomKey}
              highlightedClassIds=${highlightedClassIds}
              scrollContainerRef=${scrollContainerRef}
              onClassMoveOrResize=${handleClassMoveOrResize}
              onClassClick=${(cls) => setEditingState({ cls, isNew: false, initialTab: 'info' })}
              locationThresholds=${locationThresholds}
              defaultThreshold=${defaultThreshold}
            />

            <${ConflictPanel}
              isOpen=${isConflictPanelOpen}
              activeTab=${conflictPanelTab}
              onChangeTab=${setConflictPanelTab}
              onClose=${() => setIsConflictPanelOpen(false)}
              conflictReport=${conflictReport}
              locations=${locations}
              defaultThreshold=${defaultThreshold}
              locationThresholds=${locationThresholds}
              onChangeLocationThreshold=${(locId, val) =>
                setLocationThresholds((prev) => ({ ...prev, [locId]: val }))}
              onResetLocationThresholds=${() => setLocationThresholds({ ...DEFAULT_LOCATION_THRESHOLDS })}
              audienceThreshold=${audienceThreshold}
              onChangeAudienceThreshold=${setAudienceThreshold}
              includeOnlineInAudience=${includeOnlineInAudience}
              onToggleIncludeOnlineInAudience=${setIncludeOnlineInAudience}
              disabledAudienceSections=${disabledAudienceSections}
              onToggleAudienceSection=${(secKey) =>
                setDisabledAudienceSections((prev) => ({ ...prev, [secKey]: !prev[secKey] }))}
              onJumpToConflict=${handleJumpToConflict}
              onEditClass=${(cls) => setEditingState({ cls, isNew: false, initialTab: 'info' })}
            />
          </main>
        `}

      ${activeView === 'allocation' &&
        html`
          <${AllocationMatrixView}
            units=${units}
            classes=${classes}
            locations=${locations}
            programDemands=${programDemands}
            allocations=${allocations}
            onlineAllocations=${onlineAllocations}
            orgLog=${orgLog}
            onUpdateCell=${handleUpdateAllocationCell}
            onUpdateOnlineCell=${handleUpdateOnlineAllocationCell}
            onOpenClassAllocation=${(cls) =>
              setEditingState({ cls, isNew: false, initialTab: 'allocation' })}
            onOpenOrgModal=${() => setIsOrgModalOpen(true)}
            onAutoAllocateAll=${handleAutoAllocateAll}
            onExportMasterAlloc=${handleExportMasterAlloc}
            onExportClassRoster=${handleExportClassRoster}
            onExportSingleClass=${handleExportSingleClass}
            onExportSingleProgram=${handleExportSingleProgram}
          />
        `}

      ${activeView === 'unitload' &&
        html`
          <${UnitLoadView}
            units=${units}
            classes=${classes}
            locations=${locations}
            allocations=${allocations}
            onlineAllocations=${onlineAllocations}
            onOpenClassAllocation=${(cls) =>
              setEditingState({ cls, isNew: false, initialTab: 'allocation' })}
            onJumpToClassOnGantt=${handleJumpToClassOnGantt}
          />
        `}

      <!-- Detail / Precision Edit + Per-Class Allocation Modal -->
      <${ClassModal}
        cls=${editingState ? editingState.cls : null}
        isNew=${Boolean(editingState && editingState.isNew)}
        initialTab=${editingState?.initialTab || 'info'}
        allClasses=${classes}
        locations=${locations}
        holidays=${holidays}
        units=${units}
        programDemands=${programDemands}
        allocations=${allocations}
        onlineAllocations=${onlineAllocations}
        onClose=${() => setEditingState(null)}
        onSave=${handleModalSave}
        onDelete=${handleModalDelete}
        onDuplicate=${handleModalDuplicate}
        onUpdateClassAllocations=${handleUpdateClassAllocations}
        onUpdateClassOnlineAllocations=${handleUpdateClassOnlineAllocations}
        onAutoAllocateClass=${handleAutoAllocateSingleClass}
        onExportSingleClass=${handleExportSingleClass}
      />

      <!-- Organizational Restructuring Modal (Sáp nhập / Đổi tên / Giải thể) -->
      <${OrgRestructureModal}
        isOpen=${isOrgModalOpen}
        units=${units}
        programDemands=${programDemands}
        allocations=${allocations}
        orgLog=${orgLog}
        onClose=${() => setIsOrgModalOpen(false)}
        onApplyAction=${handleApplyOrgAction}
      />

      <!-- Firebase Cloud Sync, Editor Passcode, 15-Version History & JSON Backup Modal -->
      <${CloudSyncModal}
        isOpen=${cloudModalState.isOpen}
        initialTab=${cloudModalState.tab}
        cloudAuth=${cloudAuth}
        cloudStatus=${cloudStatus}
        cloudMeta=${cloudMeta}
        hasUnsavedChanges=${hasUnsavedChanges}
        remoteNewerMeta=${remoteNewerMeta}
        isSavingCloud=${isSavingCloud}
        historyList=${historyList}
        isLoadingHistory=${isLoadingHistory}
        onClose=${() => setCloudModalState((s) => ({ ...s, isOpen: false }))}
        onUnlockEditor=${handleUnlockEditor}
        onLockEditor=${handleLockEditor}
        onSaveToCloud=${handleSaveToCloud}
        onPullLatestFromCloud=${() => handlePullLatestFromCloud({ silent: false })}
        onRefreshHistory=${handleRefreshHistory}
        onRestoreSnapshot=${handleRestoreSnapshot}
        onExportBackupJSON=${handleExportBackupJSON}
        onImportBackupJSON=${handleImportBackupJSON}
      />

      <!-- Toast Notification -->
      ${toast &&
        html`
          <div
            key=${toast.id}
            className=${`no-print toast-enter fixed bottom-5 left-1/2 -translate-x-1/2 z-[200] px-4 py-2.5 rounded-xl shadow-xl border text-xs font-semibold flex items-center gap-2 ${
              toast.tone === 'error'
                ? 'bg-red-700 text-white border-red-400'
                : toast.tone === 'success'
                ? 'bg-[#007A33] text-white border-emerald-400/50'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            <span>${toast.tone === 'error' ? '❌' : toast.tone === 'success' ? '✅' : 'ℹ️'}</span>
            <span>${toast.message}</span>
          </div>
        `}
    </div>
  `;
}

const rootEl = document.getElementById('root');
window.ReactDOM.createRoot(rootEl).render(html`<${App} />`);
