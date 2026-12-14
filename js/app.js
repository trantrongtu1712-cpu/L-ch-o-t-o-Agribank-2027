// ============================================================================
// AGRIBANK 2027 TRAINING SCHEDULE COORDINATOR — MAIN APPLICATION
// ============================================================================

import { Header } from './components/Header.js';
import { KpiBar } from './components/KpiBar.js';
import { FilterBar } from './components/FilterBar.js';
import { TimelineMatrix, ZOOM_PRESETS } from './components/TimelineMatrix.js';
import { ConflictPanel } from './components/ConflictPanel.js';
import { ClassModal } from './components/ClassModal.js';
import {
  addDaysISO,
  buildCalendar2027,
  formatShortRange,
  getMonthFromISO,
  getQuarterFromMonth,
} from './utils/dateUtils.js';
import {
  computeKpis,
  detectConflicts,
  isClassModified,
  isHybridClass,
} from './utils/scheduler.js';
import {
  exportMatrixScheduleExcel,
  exportUpdatedPlanExcel,
  parseUploadedExcel,
} from './utils/excelIO.js';

const { useState, useMemo, useRef, useEffect, useCallback } = window.React;
const html = window.htm.bind(window.React.createElement);

const STORAGE_KEY = 'agribank_kh2027_schedule_draft_30_11_14rules_v8';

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

function App() {
  const initialData = window.AGRIBANK_INITIAL_DATA_2027;
  const calendar = useMemo(() => buildCalendar2027(initialData.holidays), [initialData.holidays]);

  const loadInitialState = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.classes) && parsed.classes.length > 0) {
          // Backfill assignedTeam from latest initialData if restoring an older draft
          const teamById = new Map(initialData.classes.map((c) => [c.id, c.assignedTeam]));
          const teamByProg = new Map(initialData.classes.map((c) => [c.programCode, c.assignedTeam]));
          const hydratedClasses = parsed.classes.map((c) => ({
            ...c,
            assignedTeam:
              c.assignedTeam || teamById.get(c.id) || teamByProg.get(c.programCode) || '100% Giảng viên Agribank',
          }));
          return {
            classes: hydratedClasses,
            locations: parsed.locations || initialData.locations,
            defaultThreshold: parsed.defaultThreshold || 2,
            locationThresholds: parsed.locationThresholds || {},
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
      classes: cloneClasses(initialData.classes),
      locations: initialData.locations,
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
    const next = typeof updater === 'function' ? updater(prev) : updater;
    classesRef.current = next;
    setClasses(next);
    setUndoStack((u) => [...u.slice(-59), prev]);
    setRedoStack([]);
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
      if (e.key === 'Escape' && editingState) {
        setEditingState(null);
        return;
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
  }, [editingState, handleUndo, handleRedo]);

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
      commitClasses(
        (prev) =>
          prev.map((c) =>
            c.id === classId
              ? { ...c, ...patch, plannedMonth: getMonthFromISO(patch.startDate) }
              : c
          ),
        target
          ? `Đã cập nhật ${target.code}: ${patch.location} (${formatShortRange(patch.startDate, patch.endDate)})`
          : 'Đã cập nhật lịch học.'
      );
    },
    [commitClasses]
  );

  const handleModalSave = useCallback(
    (updatedCls) => {
      if (editingState?.isNew) {
        const newItem = {
          ...updatedCls,
          id: `NEW-${Date.now()}`,
          isAdded: true,
          original: null,
        };
        commitClasses((prev) => [...prev, newItem], `Đã thêm lớp mới ${newItem.code} tại ${newItem.location}.`);
      } else {
        commitClasses(
          (prev) => prev.map((c) => (c.id === updatedCls.id ? updatedCls : c)),
          `Đã lưu thay đổi cho lớp ${updatedCls.code}.`
        );
      }
      setEditingState(null);
    },
    [editingState, commitClasses]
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

  const handleSaveDraft = useCallback(() => {
    try {
      const savedAt = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          classes,
          locations,
          defaultThreshold,
          locationThresholds,
          audienceThreshold,
          includeOnlineInAudience,
          disabledAudienceSections,
          savedAt,
        })
      );
      setLastSavedAt(savedAt);
      showToast(`Đã lưu nháp phương án điều phối vào trình duyệt (${savedAt}).`, 'success');
    } catch (err) {
      showToast('Không thể lưu vào trình duyệt: ' + err.message, 'error');
    }
  }, [classes, locations, defaultThreshold, locationThresholds, audienceThreshold, includeOnlineInAudience, disabledAudienceSections, showToast]);

  const handleReset = useCallback(() => {
    if (!window.confirm(`Khôi phục toàn bộ ${initialData.classes.length} lớp về lịch gốc (bản 30.11)?`)) return;
    localStorage.removeItem(STORAGE_KEY);
    setLastSavedAt(null);
    setLocations(initialData.locations);
    commitClasses(cloneClasses(initialData.classes), 'Đã khôi phục toàn bộ lịch về bản gốc ban đầu.');
  }, [initialData, commitClasses]);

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
      showToast('Đã xuất File Kế hoạch Cập nhật (.xlsx) kèm sheet Trùng địa điểm & Trùng đối tượng!', 'success');
    } catch (err) {
      showToast('Lỗi xuất Excel: ' + err.message, 'error');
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

      <!-- Branded Top Header -->
      <${Header}
        canUndo=${undoStack.length > 0}
        canRedo=${redoStack.length > 0}
        undoCount=${undoStack.length}
        redoCount=${redoStack.length}
        modifiedCount=${kpis.modifiedCount}
        venueConflictCount=${kpis.venueConflictCount}
        audienceConflictCount=${kpis.audienceConflictCount}
        lastSavedAt=${lastSavedAt}
        isConflictPanelOpen=${isConflictPanelOpen}
        onToggleConflictPanel=${() => setIsConflictPanelOpen((v) => !v)}
        onUndo=${handleUndo}
        onRedo=${handleRedo}
        onReset=${handleReset}
        onSaveDraft=${handleSaveDraft}
        onUploadExcel=${handleUploadExcel}
        onExportPlan=${handleExportPlan}
        onExportMatrix=${handleExportMatrix}
        onPrint=${() => window.print()}
        onAddNewClass=${() =>
          setEditingState({
            isNew: true,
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
          zoomKey=${zoomKey}
          highlightedClassIds=${highlightedClassIds}
          scrollContainerRef=${scrollContainerRef}
          onClassMoveOrResize=${handleClassMoveOrResize}
          onClassClick=${(cls) => setEditingState({ cls, isNew: false })}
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
          onEditClass=${(cls) => setEditingState({ cls, isNew: false })}
        />
      </main>

      <!-- Detail / Precision Edit Modal -->
      <${ClassModal}
        cls=${editingState ? editingState.cls : null}
        isNew=${Boolean(editingState && editingState.isNew)}
        allClasses=${classes}
        locations=${locations}
        holidays=${holidays}
        onClose=${() => setEditingState(null)}
        onSave=${handleModalSave}
        onDelete=${handleModalDelete}
        onDuplicate=${handleModalDuplicate}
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
