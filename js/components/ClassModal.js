// ============================================================================
// DETAIL VIEW & PRECISION EDIT / ADD CLASS MODAL
// ============================================================================

import { Icon } from './Icons.js';
import {
  addDaysISO,
  clampDate2027,
  diffDaysInclusive,
  formatShortRange,
  formatVNDate,
  getOverlappingHoliday,
  hasSundayInRange,
} from '../utils/dateUtils.js';
import {
  AUDIENCE_SECTION_LIST,
  getAudienceStyle,
  getClassDiffNote,
  GROUP_META,
  isClassModified,
} from '../utils/scheduler.js';

const { useState, useEffect, useMemo } = window.React;
const html = window.htm.bind(window.React.createElement);

export function ClassModal({
  cls,
  isNew,
  allClasses,
  locations,
  holidays,
  onClose,
  onSave,
  onDelete,
  onDuplicate,
}) {
  const [form, setForm] = useState(null);

  useEffect(() => {
    if (!cls) {
      setForm(null);
      return;
    }
    setForm({
      code: cls.code || '',
      programCode: cls.programCode || '',
      programName: cls.programName || '',
      section: cls.section || 'II',
      hp: cls.hp || '',
      group: cls.group || 'A',
      mode: cls.mode || 'Trực tiếp',
      location: cls.location || 'Hà Nội',
      startDate: cls.startDate || '2027-03-01',
      endDate: cls.endDate || '2027-03-02',
      learners: cls.learners || 0,
      assignedTeam: cls.assignedTeam || '100% Giảng viên Agribank',
      lecturer: cls.lecturer || '',
      audience: cls.audience || '',
      note: cls.note || '',
    });
  }, [cls]);

  // Live check for potential Venue overlaps AND Audience overlaps
  const overlappingPeers = useMemo(() => {
    if (!form || !cls) return [];
    const locObj = locations.find((l) => l.id === form.location);
    if (locObj && locObj.isOnline) return [];
    return allClasses.filter(
      (other) =>
        other.id !== cls.id &&
        other.location === form.location &&
        form.startDate <= other.endDate &&
        form.endDate >= other.startDate
    );
  }, [form, cls, allClasses, locations]);

  const audienceOverlapPeers = useMemo(() => {
    if (!form || !cls || !form.section) return [];
    const onlineIds = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));
    if (onlineIds.has(form.location)) return [];
    return allClasses.filter(
      (other) =>
        other.id !== cls.id &&
        other.section === form.section &&
        !onlineIds.has(other.location) &&
        form.startDate <= other.endDate &&
        form.endDate >= other.startDate
    );
  }, [form, cls, allClasses, locations]);

  const holidayHit = useMemo(() => {
    if (!form) return null;
    return getOverlappingHoliday(form.startDate, form.endDate, holidays, 2);
  }, [form, holidays]);

  const sundayHit = useMemo(() => {
    if (!form) return false;
    const locObj = locations.find((l) => l.id === form.location);
    if (locObj && locObj.isOnline) return false;
    return hasSundayInRange(form.startDate, form.endDate);
  }, [form, locations]);

  if (!cls || !form) return null;

  const durationDays = diffDaysInclusive(form.startDate, form.endDate);
  const modified = !isNew && isClassModified(cls);
  const diffNote = !isNew ? getClassDiffNote(cls) : '';

  const updateField = (key, val) => {
    if ((key === 'startDate' || key === 'endDate') && !val) return;
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      if (key === 'startDate') {
        // Preserve duration automatically when user shifts Start Date
        const curDur = diffDaysInclusive(prev.startDate, prev.endDate);
        next.endDate = clampDate2027(addDaysISO(val, curDur - 1));
      } else if (key === 'endDate' && val < prev.startDate) {
        next.startDate = val;
      }
      return next;
    });
  };

  const handleDurationChange = (newDays) => {
    const d = Math.max(1, Math.min(30, Number(newDays) || 1));
    const newEnd = clampDate2027(addDaysISO(form.startDate, d - 1));
    setForm((prev) => ({ ...prev, endDate: newEnd }));
  };

  const handleRestoreOriginal = () => {
    if (!cls.original) return;
    setForm((prev) => ({
      ...prev,
      location: cls.original.location,
      startDate: cls.original.startDate,
      endDate: cls.original.endDate,
      code: cls.original.code,
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.programName.trim() || !form.code.trim()) return;
    onSave({
      ...cls,
      ...form,
      durationDays,
      durationLabel: isNew ? `${durationDays} ngày` : cls.durationLabel || `${durationDays} ngày`,
      plannedMonth: Number(form.startDate.slice(5, 7)),
    });
  };

  return html`
    <div
      onClick=${onClose}
      className="no-print fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick=${(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        <!-- Modal Header -->
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#8E1432] to-[#AE1C3F] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white/15 border border-white/25">
                ${isNew ? 'Thêm lớp mới 2027' : 'Chi tiết & Điều chỉnh lớp học'}
              </span>
              ${modified &&
                html`<span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-sky-400/30 border border-sky-200/50">Đã điều chỉnh</span>`}
            </div>
            <h3 className="font-display font-bold text-[15px] mt-1 truncate">
              ${form.code || 'Mã lớp mới'} — ${form.programName || 'Nhập tên chương trình'}
            </h3>
          </div>
          <button
            onClick=${onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 transition shrink-0"
          >
            <${Icon.X} className="w-5 h-5" />
          </button>
        </div>

        <!-- Modal Body Form -->
        <form onSubmit=${handleSubmit} className="thin-scroll flex-1 overflow-y-auto p-5 space-y-4">
          <!-- Live Conflict / Holiday Warnings -->
          ${overlappingPeers.length > 0 &&
            html`
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                <div className="font-bold flex items-center gap-1.5">
                  <span>⚠️</span>
                  <span>Trùng địa điểm với ${overlappingPeers.length} lớp khác tại ${form.location}:</span>
                </div>
                <ul className="mt-1.5 space-y-0.5 pl-5 list-disc">
                  ${overlappingPeers.slice(0, 5).map(
                    (p) => html`
                      <li key=${p.id}>
                        <strong>${p.code}</strong> (${formatShortRange(p.startDate, p.endDate)}) — ${p.programName}
                      </li>
                    `
                  )}
                </ul>
              </div>
            `}

          ${audienceOverlapPeers.length > 0 &&
            html`
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950">
                <div className="font-bold flex items-center gap-1.5">
                  <span>👥</span>
                  <span>Trùng nhóm đối tượng (${getAudienceStyle(form.section).short}) với ${audienceOverlapPeers.length} lớp khác:</span>
                </div>
                <ul className="mt-1.5 space-y-0.5 pl-5 list-disc">
                  ${audienceOverlapPeers.slice(0, 5).map(
                    (p) => html`
                      <li key=${p.id}>
                        <strong>${p.code}</strong> (${p.location}, ${formatShortRange(p.startDate, p.endDate)}) — ${p.programName}
                      </li>
                    `
                  )}
                </ul>
              </div>
            `}

          ${holidayHit &&
            html`
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
                🗓️ ${holidayHit.isBufferOnly ? 'Vi phạm vùng đệm 2 ngày trước/sau lễ:' : 'Chạm trực tiếp kỳ nghỉ lễ:'} <strong>${holidayHit.name}</strong> (${formatVNDate(holidayHit.start)} – ${formatVNDate(holidayHit.end)}).
              </div>
            `}

          ${sundayHit &&
            html`
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                ⚠️ Khoảng ngày học đang rơi vào <strong>Chủ nhật</strong> (quy tắc: học từ Thứ 2 – Thứ 7, Chủ nhật nghỉ).
              </div>
            `}

          ${diffNote &&
            html`
              <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold">Thay đổi so với bản gốc:</span> ${diffNote}
                </div>
                <button
                  type="button"
                  onClick=${handleRestoreOriginal}
                  className="shrink-0 px-2.5 py-1 rounded-md bg-white border border-sky-300 text-sky-800 hover:bg-sky-100 font-bold text-[11px] transition"
                >
                  Khôi phục gốc
                </button>
              </div>
            `}

          <!-- Primary Schedule Controls (Highlighted Box) -->
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#AE1C3F]">
              Thời gian & Địa điểm triển khai
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Địa điểm tổ chức</label>
                <select
                  value=${form.location}
                  onChange=${(e) => updateField('location', e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F] focus:ring-2 focus:ring-[#AE1C3F]/15"
                >
                  ${locations.map((l) => html`<option key=${l.id} value=${l.id}>${l.id} (${l.region})</option>`)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày bắt đầu</label>
                <input
                  type="date"
                  min="2027-01-01"
                  max="2027-12-31"
                  value=${form.startDate}
                  onInput=${(e) => updateField('startDate', e.target.value)}
                  onChange=${(e) => updateField('startDate', e.target.value)}
                  required
                  className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#AE1C3F]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày kết thúc</label>
                <input
                  type="date"
                  min="2027-01-01"
                  max="2027-12-31"
                  value=${form.endDate}
                  onInput=${(e) => updateField('endDate', e.target.value)}
                  onChange=${(e) => updateField('endDate', e.target.value)}
                  required
                  className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#AE1C3F]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-600 font-medium">Thời lượng (số ngày):</span>
                <input
                  type="number"
                  min="1"
                  max="30"
                  value=${durationDays}
                  onChange=${(e) => handleDurationChange(e.target.value)}
                  className="w-16 px-2 py-1 text-xs font-bold text-center bg-white border border-slate-300 rounded-md tabular-nums"
                />
                <span className="text-slate-400">ngày (Gốc: ${cls.durationLabel || `${durationDays} ngày`})</span>
              </div>
              ${cls.original &&
                html`
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    Lịch gốc: <strong>${cls.original.location}</strong> • ${formatShortRange(cls.original.startDate, cls.original.endDate)}
                  </span>
                `}
            </div>
          </div>

          <!-- Class Metadata -->
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nhóm đối tượng học (Quy định màu thanh lịch)</label>
              <select
                value=${form.section}
                onChange=${(e) => updateField('section', e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              >
                ${AUDIENCE_SECTION_LIST.map((sec) => html`<option key=${sec.key} value=${sec.key}>${sec.label}</option>`)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mã lớp (Nhãn trên thanh)</label>
              <input
                type="text"
                value=${form.code}
                onInput=${(e) => updateField('code', e.target.value)}
                required
                placeholder="VD: LĐ-QTCL/27-01"
                className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phân nhóm kế hoạch (A/B/C/D)</label>
              <select
                value=${form.group}
                onChange=${(e) => updateField('group', e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              >
                ${Object.values(GROUP_META).map((g) => html`<option key=${g.key} value=${g.key}>${g.label} — ${g.desc}</option>`)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Hình thức đào tạo</label>
              <select
                value=${form.mode}
                onChange=${(e) => updateField('mode', e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              >
                <option value="Trực tiếp">Trực tiếp</option>
                <option value="Kết hợp">Kết hợp</option>
                <option value="Trực tuyến">Trực tuyến</option>
                <option value="Kết hợp (Hội thảo chuyên đề)">Kết hợp (Hội thảo chuyên đề)</option>
                <option value="Trực tiếp (Hội nghị chuyên đề)">Trực tiếp (Hội nghị chuyên đề)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tên chương trình / Lớp đào tạo</label>
            <input
              type="text"
              value=${form.programName}
              onInput=${(e) => updateField('programName', e.target.value)}
              required
              placeholder="Nhập tên chương trình đào tạo..."
              className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tổ được giao nhiệm vụ</label>
              <select
                value=${form.assignedTeam}
                onChange=${(e) => updateField('assignedTeam', e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-lg text-[#AE1C3F] focus:outline-none focus:border-[#AE1C3F]"
              >
                <option value="Tổ 01">Tổ 01</option>
                <option value="Tổ 02">Tổ 02</option>
                <option value="Tổ 03">Tổ 03</option>
                <option value="Tổ 04">Tổ 04</option>
                <option value="Tổ 05">Tổ 05</option>
                <option value="Tổ 06">Tổ 06</option>
                <option value="Tổ 07">Tổ 07</option>
                <option value="100% Giảng viên Agribank">100% Giảng viên Agribank</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Số học viên dự kiến</label>
              <input
                type="number"
                min="0"
                value=${form.learners}
                onInput=${(e) => updateField('learners', Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-[#AE1C3F]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Giảng viên / Đơn vị phối hợp</label>
              <input
                type="text"
                value=${form.lecturer}
                onInput=${(e) => updateField('lecturer', e.target.value)}
                placeholder="VD: Mời ngoài / Agribank..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
              />
            </div>
          </div>

          ${form.audience &&
            html`
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Đối tượng tham gia</label>
                <div className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-600 max-h-20 overflow-y-auto">
                  ${form.audience}
                </div>
              </div>
            `}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú kế hoạch / Điều phối</label>
            <textarea
              rows="2"
              value=${form.note}
              onInput=${(e) => updateField('note', e.target.value)}
              placeholder="Nhập ghi chú thêm..."
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
            ></textarea>
          </div>

          <!-- Modal Footer Buttons -->
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              ${!isNew &&
                html`
                  <button
                    type="button"
                    onClick=${() => onDuplicate(cls)}
                    className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 flex items-center gap-1.5 transition"
                  >
                    <${Icon.Copy} className="w-3.5 h-3.5" />
                    <span>Nhân bản</span>
                  </button>
                  <button
                    type="button"
                    onClick=${() => onDelete(cls.id)}
                    className="px-3 py-2 rounded-lg text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 flex items-center gap-1.5 transition"
                  >
                    <${Icon.Trash} className="w-3.5 h-3.5" />
                    <span>Xóa lớp</span>
                  </button>
                `}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick=${onClose}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-[#AE1C3F] hover:bg-[#8E1432] shadow-sm transition"
              >
                ${isNew ? 'Thêm vào lịch 2027' : 'Lưu thay đổi'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
}
