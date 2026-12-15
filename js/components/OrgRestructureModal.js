// ============================================================================
// ORGANIZATIONAL RESTRUCTURING MODAL
// Supports: Sáp nhập (Merge + sum quotas) | Đổi tên (Rename) | Giải thể (Dissolve / Reassign)
// ============================================================================

import { Icon } from './Icons.js';
import { AREA_LIST } from '../utils/allocationUtils.js';

const { useState, useMemo } = window.React;
const html = window.htm.bind(window.React.createElement);

export function OrgRestructureModal({
  isOpen,
  units,
  programDemands,
  allocations,
  orgLog,
  onClose,
  onApplyAction,
}) {
  const [actionType, setActionType] = useState('merge'); // 'merge' | 'rename' | 'dissolve'
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [dissolveMode, setDissolveMode] = useState('drop'); // 'drop' | 'transfer'
  const [newName, setNewName] = useState('');
  const [newArea, setNewArea] = useState('');
  const [note, setNote] = useState('');
  const [searchFilter, setSearchFilter] = useState('');

  const activeUnits = useMemo(
    () => units.filter((u) => u.status === 'active').sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    [units]
  );

  const filteredActive = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return activeUnits;
    return activeUnits.filter((u) => `${u.name} ${u.code} ${u.area}`.toLowerCase().includes(q));
  }, [activeUnits, searchFilter]);

  const selectedSource = useMemo(() => activeUnits.find((u) => u.id === sourceId) || null, [activeUnits, sourceId]);

  // Live impact preview for selected source unit
  const impact = useMemo(() => {
    if (!sourceId) return { demandSum: 0, allocSum: 0, progCount: 0, classCount: 0 };
    let demandSum = 0;
    let progCount = 0;
    for (const pm of Object.values(programDemands)) {
      const v = pm.demands?.[sourceId] || 0;
      if (v > 0) {
        demandSum += v;
        progCount++;
      }
    }
    let allocSum = 0;
    let classCount = 0;
    for (const am of Object.values(allocations)) {
      const v = am?.[sourceId] || 0;
      if (v > 0) {
        allocSum += v;
        classCount++;
      }
    }
    return { demandSum, allocSum, progCount, classCount };
  }, [sourceId, programDemands, allocations]);

  if (!isOpen) return null;

  const handleSourceChange = (id) => {
    setSourceId(id);
    const found = activeUnits.find((u) => u.id === id);
    if (found) {
      setNewName(found.name);
      setNewArea(found.area);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!sourceId) return;
    if (actionType === 'merge' && !targetId) return;
    if (actionType === 'dissolve' && dissolveMode === 'transfer' && !targetId) return;
    if (actionType === 'rename' && !newName.trim()) return;

    onApplyAction({
      type: actionType,
      sourceId,
      targetId: actionType === 'merge' || (actionType === 'dissolve' && dissolveMode === 'transfer') ? targetId : null,
      newName: actionType === 'rename' ? newName.trim() : undefined,
      newArea: actionType === 'rename' ? newArea : undefined,
      note: note.trim(),
    });
    setSourceId('');
    setTargetId('');
    setNewName('');
    setNote('');
  };

  return html`
    <div
      onClick=${onClose}
      className="no-print fixed inset-0 z-[140] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick=${(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        <!-- Header -->
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#8E1432] to-[#AE1C3F] text-white flex items-center justify-between gap-3">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-amber-200">
              Quản trị Danh mục Đơn vị Agribank 2027
            </div>
            <h3 className="font-display font-bold text-[15px] mt-0.5">
              🏢 Sáp nhập, Đổi tên hoặc Giải thể Chi nhánh / Đơn vị
            </h3>
          </div>
          <button onClick=${onClose} className="p-1.5 rounded-lg hover:bg-white/15 transition">
            <${Icon.X} className="w-5 h-5" />
          </button>
        </div>

        <!-- Action Type Tabs -->
        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 text-xs font-bold">
          <button
            type="button"
            onClick=${() => setActionType('merge')}
            className=${`py-2.5 border-b-2 transition ${
              actionType === 'merge' ? 'border-[#AE1C3F] text-[#AE1C3F] bg-white' : 'border-transparent text-slate-500'
            }`}
          >
            🔀 Sáp nhập đơn vị
          </button>
          <button
            type="button"
            onClick=${() => setActionType('rename')}
            className=${`py-2.5 border-b-2 transition ${
              actionType === 'rename' ? 'border-sky-600 text-sky-700 bg-white' : 'border-transparent text-slate-500'
            }`}
          >
            ✏️ Đổi tên / Khu vực
          </button>
          <button
            type="button"
            onClick=${() => setActionType('dissolve')}
            className=${`py-2.5 border-b-2 transition ${
              actionType === 'dissolve' ? 'border-red-600 text-red-700 bg-white' : 'border-transparent text-slate-500'
            }`}
          >
            🗑️ Giải thể / Bỏ đơn vị
          </button>
        </div>

        <div className="thin-scroll flex-1 overflow-y-auto p-5 space-y-4">
          <form onSubmit=${handleSubmit} className="space-y-4">
            <!-- Quick filter inside modal -->
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                1. Chọn đơn vị cần thao tác (lọc nhanh trong ${activeUnits.length} đơn vị hiện hành)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value=${searchFilter}
                  onInput=${(e) => setSearchFilter(e.target.value)}
                  placeholder="Gõ tên/mã chi nhánh để lọc..."
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
                />
                <select
                  value=${sourceId}
                  onChange=${(e) => handleSourceChange(e.target.value)}
                  required
                  className="sm:col-span-2 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
                >
                  <option value="">-- Chọn đơn vị --</option>
                  ${filteredActive.map((u) => html`<option key=${u.id} value=${u.id}>${u.name} (${u.area})</option>`)}
                </select>
              </div>
            </div>

            ${selectedSource &&
              html`
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>${selectedSource.name}</strong> (${selectedSource.area}) hiện có:
                  </div>
                  <div className="flex items-center gap-3 tabular-nums font-bold">
                    <span>📋 Nhu cầu ĐK: ${impact.demandSum} HV (${impact.progCount} CT)</span>
                    <span>👥 Đã phân bổ: ${impact.allocSum} HV (${impact.classCount} lớp)</span>
                  </div>
                </div>
              `}

            <!-- MERGE FORM -->
            ${actionType === 'merge' &&
              html`
                <div className="p-3.5 rounded-xl bg-rose-50/50 border border-rose-200 space-y-2.5">
                  <div className="text-xs font-bold text-[#AE1C3F]">
                    2. Chọn đơn vị NHẬN sáp nhập (toàn bộ Nhu cầu & Chỉ tiêu đã phân bổ sẽ được cộng dồn vào đơn vị này)
                  </div>
                  <select
                    value=${targetId}
                    onChange=${(e) => setTargetId(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
                  >
                    <option value="">-- Chọn đơn vị nhận sáp nhập --</option>
                    ${activeUnits
                      .filter((u) => u.id !== sourceId)
                      .map((u) => html`<option key=${u.id} value=${u.id}>${u.name} (${u.area})</option>`)}
                  </select>
                </div>
              `}

            <!-- RENAME FORM -->
            ${actionType === 'rename' &&
              html`
                <div className="p-3.5 rounded-xl bg-sky-50/50 border border-sky-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-sky-900 mb-1">2. Tên đơn vị mới</label>
                    <input
                      type="text"
                      value=${newName}
                      onInput=${(e) => setNewName(e.target.value)}
                      required
                      placeholder="VD: 1200-Sở Giao dịch (Tên mới)"
                      className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-sky-900 mb-1">Khu vực</label>
                    <select
                      value=${newArea}
                      onChange=${(e) => setNewArea(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                    >
                      ${AREA_LIST.map((a) => html`<option key=${a} value=${a}>${a}</option>`)}
                    </select>
                  </div>
                </div>
              `}

            <!-- DISSOLVE FORM -->
            ${actionType === 'dissolve' &&
              html`
                <div className="p-3.5 rounded-xl bg-red-50/50 border border-red-200 space-y-2.5 text-xs">
                  <div className="font-bold text-red-800">2. Xử lý chỉ tiêu của đơn vị giải thể / chấm dứt hoạt động:</div>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                      <input
                        type="radio"
                        name="dissolveMode"
                        checked=${dissolveMode === 'drop'}
                        onChange=${() => setDissolveMode('drop')}
                        className="accent-red-600"
                      />
                      <span>Bỏ hẳn tên và xóa toàn bộ chỉ tiêu</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                      <input
                        type="radio"
                        name="dissolveMode"
                        checked=${dissolveMode === 'transfer'}
                        onChange=${() => setDissolveMode('transfer')}
                        className="accent-red-600"
                      />
                      <span>Áp / chuyển chỉ tiêu sang đơn vị khác hiện hành</span>
                    </label>
                  </div>
                  ${dissolveMode === 'transfer' &&
                    html`
                      <select
                        value=${targetId}
                        onChange=${(e) => setTargetId(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
                      >
                        <option value="">-- Chọn đơn vị tiếp nhận chỉ tiêu --</option>
                        ${activeUnits
                          .filter((u) => u.id !== sourceId)
                          .map((u) => html`<option key=${u.id} value=${u.id}>${u.name} (${u.area})</option>`)}
                      </select>
                    `}
                </div>
              `}

            <!-- Optional Note + Submit -->
            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Ghi chú văn bản / Quyết định (không bắt buộc)</label>
                <input
                  type="text"
                  value=${note}
                  onInput=${(e) => setNote(e.target.value)}
                  placeholder="VD: Theo QĐ số .../QĐ-HĐTV về việc sáp nhập chi nhánh..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg text-xs font-extrabold text-white bg-[#AE1C3F] hover:bg-[#8E1432] shadow-sm transition whitespace-nowrap"
              >
                ${actionType === 'merge' ? 'Xác nhận Sáp nhập' : actionType === 'rename' ? 'Lưu Tên mới' : 'Xác nhận Giải thể'}
              </button>
            </div>
          </form>

          <!-- Audit Log of Organizational Changes -->
          <div className="pt-3 border-t border-slate-200">
            <div className="text-xs font-extrabold text-slate-700 mb-2">
              📜 Nhật ký biến động đơn vị đã thực hiện (${orgLog.length})
            </div>
            ${orgLog.length === 0
              ? html`<div className="text-xs text-slate-400 italic">Chưa có thao tác sáp nhập, đổi tên hay giải thể nào.</div>`
              : html`
                  <div className="space-y-1.5 max-h-40 overflow-y-auto thin-scroll">
                    ${orgLog.map((entry) => html`
                      <div key=${entry.id} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-800">${entry.summary}</span>
                          <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">${entry.time}</span>
                        </div>
                        ${entry.note && html`<div className="text-[11px] text-slate-500 mt-0.5">Ghi chú: ${entry.note}</div>`}
                      </div>
                    `)}
                  </div>
                `}
          </div>
        </div>
      </div>
    </div>
  `;
}
