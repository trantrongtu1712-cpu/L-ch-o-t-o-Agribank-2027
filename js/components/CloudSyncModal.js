// ============================================================================
// CLOUD SYNC, EDITOR AUTHENTICATION, 15-VERSION HISTORY & JSON BACKUP MODAL
// ============================================================================

import { Icon } from './Icons.js';
import { MAX_HISTORY_SNAPSHOTS, verifyEditorPasscode } from '../utils/cloudSync.js';

const { useState, useEffect, useRef } = window.React;
const html = window.htm.bind(window.React.createElement);

export function CloudSyncModal({
  isOpen,
  initialTab = 'sync',
  cloudAuth,
  cloudStatus,
  cloudMeta,
  hasUnsavedChanges,
  remoteNewerMeta,
  isSavingCloud,
  historyList,
  isLoadingHistory,
  onClose,
  onUnlockEditor,
  onLockEditor,
  onSaveToCloud,
  onPullLatestFromCloud,
  onRefreshHistory,
  onRestoreSnapshot,
  onExportBackupJSON,
  onImportBackupJSON,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [userName, setUserName] = useState(cloudAuth?.userName || '');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [saveNote, setSaveNote] = useState('');
  const [conflictMeta, setConflictMeta] = useState(null);
  const [restoringId, setRestoringId] = useState(null);
  const jsonInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab || 'sync');
      setAuthError('');
      setPasscode('');
      setConflictMeta(null);
      if (cloudAuth?.userName) setUserName(cloudAuth.userName);
      if (initialTab === 'history' && onRefreshHistory) {
        onRefreshHistory();
      }
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (isOpen && activeTab === 'history' && onRefreshHistory) {
      onRefreshHistory();
    }
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const handleUnlockSubmit = (e) => {
    e.preventDefault();
    const cleanName = userName.trim();
    if (!cleanName) {
      setAuthError('Vui lòng nhập họ tên hoặc đơn vị của bạn (để ghi nhận người cập nhật).');
      return;
    }
    if (!verifyEditorPasscode(passcode)) {
      setAuthError('Mật khẩu nhóm chưa đúng. Vui lòng kiểm tra lại (phân biệt chữ hoa/thường).');
      return;
    }
    setAuthError('');
    setPasscode('');
    onUnlockEditor(cleanName);
  };

  const handleSaveClick = async (force = false) => {
    setConflictMeta(null);
    const res = await onSaveToCloud({ note: saveNote.trim(), force });
    if (res && res.conflictMeta) {
      setConflictMeta(res.conflictMeta);
    } else if (res && res.ok) {
      setSaveNote('');
    }
  };

  const handleRestoreClick = async (snap) => {
    if (!cloudAuth?.unlocked) return;
    if (
      !window.confirm(
        `Khôi phục toàn bộ Lịch & Phân bổ về phiên bản lúc ${snap.savedAt} (do ${snap.savedBy} lưu)?\n\nHệ thống sẽ tự động lưu bản hiện tại vào Lịch sử trước khi khôi phục.`
      )
    ) {
      return;
    }
    setRestoringId(snap.id);
    try {
      await onRestoreSnapshot(snap);
    } finally {
      setRestoringId(null);
    }
  };

  const handleJsonFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file && onImportBackupJSON) {
      onImportBackupJSON(file);
      e.target.value = '';
    }
  };

  return html`
    <div
      onClick=${onClose}
      className="no-print fixed inset-0 z-[150] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick=${(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <!-- Header -->
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#8E1432] to-[#AE1C3F] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white/15 border border-white/25">
                ☁️ Đồng bộ Nhóm Real-time (Firebase)
              </span>
              <span
                className=${`text-[10.5px] font-bold px-2 py-0.5 rounded ${
                  cloudStatus === 'connected'
                    ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                    : cloudStatus === 'polling'
                    ? 'bg-amber-400/25 text-amber-100 border border-amber-300/40'
                    : 'bg-slate-900/35 text-slate-200'
                }`}
              >
                ${cloudStatus === 'connected'
                  ? '● Đang kết nối trực tuyến'
                  : cloudStatus === 'polling'
                  ? '● Đang đồng bộ định kỳ'
                  : '○ Ngoại tuyến'}
              </span>
            </div>
            <h3 className="font-display font-bold text-[15px] mt-1 truncate">
              Lưu chung, Phân quyền nhóm & Lịch sử ${MAX_HISTORY_SNAPSHOTS} phiên bản
            </h3>
          </div>
          <button
            onClick=${onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 transition shrink-0"
          >
            <${Icon.X} className="w-5 h-5" />
          </button>
        </div>

        <!-- Tab Navigation -->
        <div className="px-5 bg-slate-50 border-b border-slate-200 flex items-center gap-1 pt-1.5 shrink-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick=${() => setActiveTab('sync')}
            className=${`px-3.5 py-2 text-xs font-bold rounded-t-lg border-b-2 transition whitespace-nowrap ${
              activeTab === 'sync'
                ? 'bg-white text-[#AE1C3F] border-[#AE1C3F]'
                : 'text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            ☁️ Lưu bản chung & Quyền sửa
          </button>
          <button
            type="button"
            onClick=${() => setActiveTab('history')}
            className=${`px-3.5 py-2 text-xs font-bold rounded-t-lg border-b-2 transition whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'history'
                ? 'bg-white text-[#007A33] border-[#007A33]'
                : 'text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            <span>🕒 Lịch sử phiên bản</span>
            ${historyList.length > 0 &&
              html`<span className="px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-700 text-[10px] tabular-nums">${historyList.length}</span>`}
          </button>
          <button
            type="button"
            onClick=${() => setActiveTab('backup')}
            className=${`px-3.5 py-2 text-xs font-bold rounded-t-lg border-b-2 transition whitespace-nowrap ${
              activeTab === 'backup'
                ? 'bg-white text-sky-800 border-sky-700'
                : 'text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            💾 Sao lưu file (.json)
          </button>
        </div>

        <!-- Body -->
        <div className="thin-scroll flex-1 overflow-y-auto p-5 space-y-4">
          <!-- Remote Newer Version Alert -->
          ${remoteNewerMeta &&
            html`
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold">🔔 Có bản cập nhật mới hơn trên Cloud!</div>
                  <div className="text-[11px] mt-0.5">
                    <strong>${remoteNewerMeta.savedBy}</strong> vừa lưu lúc <strong>${remoteNewerMeta.savedAt}</strong>
                    ${remoteNewerMeta.note ? ` — "${remoteNewerMeta.note}"` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick=${onPullLatestFromCloud}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition shrink-0"
                >
                  ⬇️ Tải bản mới nhất
                </button>
              </div>
            `}

          ${activeTab === 'sync' &&
            html`
              <!-- Current Cloud Status Card -->
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-700">📌 Phiên bản đang lưu trên Cloud:</span>
                  <button
                    type="button"
                    onClick=${onPullLatestFromCloud}
                    className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold text-[11px] transition"
                  >
                    🔄 Tải lại từ Cloud
                  </button>
                </div>
                ${cloudMeta
                  ? html`
                      <div className="text-slate-600">
                        Cập nhật lúc <strong className="text-slate-900">${cloudMeta.savedAt}</strong> bởi{' '}
                        <strong className="text-[#AE1C3F]">${cloudMeta.savedBy}</strong>
                        ${cloudMeta.note && html` • Ghi chú: <span className="italic">"${cloudMeta.note}"</span>`}
                      </div>
                    `
                  : html`
                      <div className="text-slate-500 italic">
                        Chưa có bản lưu chung nào trên Cloud (mọi người đang xem bản dữ liệu gốc 2027). Hãy mở khóa và bấm "Lưu bản chung" để khởi tạo bản chung đầu tiên.
                      </div>
                    `}
              </div>

              ${!cloudAuth?.unlocked
                ? html`
                    <!-- UNLOCK EDITOR FORM -->
                    <form onSubmit=${handleUnlockSubmit} className="p-4 rounded-xl bg-rose-50/50 border border-rose-200 space-y-3">
                      <div>
                        <div className="text-xs font-extrabold text-[#AE1C3F] uppercase tracking-wider">
                          🔒 Bạn đang ở Chế độ Xem (Read-only)
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          Ai mở đường link cũng tự động nhìn thấy bản mới nhất của nhóm. Để <strong>Lưu thay đổi lên bản chung</strong> hoặc <strong>Khôi phục phiên bản cũ</strong>, vui lòng nhập tên và mật khẩu nhóm (trình duyệt sẽ tự ghi nhớ cho các lần sau):
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">Họ tên / Ký hiệu của bạn</label>
                          <input
                            type="text"
                            value=${userName}
                            onInput=${(e) => setUserName(e.target.value)}
                            placeholder="VD: Tú, Lan, Tổ 01..."
                            required
                            className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">Mật khẩu nhóm điều phối</label>
                          <input
                            type="password"
                            value=${passcode}
                            onInput=${(e) => setPasscode(e.target.value)}
                            placeholder="Nhập mật khẩu nhóm..."
                            required
                            className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#AE1C3F]"
                          />
                        </div>
                      </div>

                      ${authError &&
                        html`<div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">⚠️ ${authError}</div>`}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-lg text-xs font-bold bg-[#AE1C3F] hover:bg-[#8E1432] text-white shadow-sm transition"
                        >
                          🔓 Mở khóa quyền Điều phối
                        </button>
                      </div>
                    </form>
                  `
                : html`
                    <!-- UNLOCKED EDITOR CONTROLS & SAVE TO CLOUD -->
                    <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-[#007A33] font-extrabold border border-emerald-300">
                            🔓 Đã mở khóa quyền Điều phối
                          </span>
                          <span className="ml-2 text-slate-700">
                            Người thao tác: <strong className="text-slate-900">${cloudAuth.userName}</strong>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick=${onLockEditor}
                          className="text-[11px] font-semibold text-slate-500 hover:text-red-700 underline"
                        >
                          Khóa lại về Chế độ Xem
                        </button>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Ghi chú cho phiên bản này (hiển thị trong Lịch sử 15 bản)
                        </label>
                        <input
                          type="text"
                          value=${saveNote}
                          onInput=${(e) => setSaveNote(e.target.value)}
                          placeholder="VD: Chốt lại lịch tháng 4 và phân bổ khu vực TPHCM..."
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A33]"
                        />
                      </div>

                      ${conflictMeta &&
                        html`
                          <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-xs text-red-900 space-y-2">
                            <div className="font-bold">
                              ⚠️ Cảnh báo xung đột phiên bản: <strong>${conflictMeta.savedBy}</strong> vừa lưu bản mới lúc <strong>${conflictMeta.savedAt}</strong>!
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick=${() => {
                                  setConflictMeta(null);
                                  onPullLatestFromCloud();
                                }}
                                className="px-3 py-1.5 rounded-lg bg-white border border-red-300 text-red-800 hover:bg-red-100 font-bold text-xs"
                              >
                                ⬇️ Tải bản mới của ${conflictMeta.savedBy}
                              </button>
                              <button
                                type="button"
                                onClick=${() => handleSaveClick(true)}
                                disabled=${isSavingCloud}
                                className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-bold text-xs"
                              >
                                Vẫn lưu đè bản của tôi (bản cũ vẫn giữ trong Lịch sử)
                              </button>
                            </div>
                          </div>
                        `}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-slate-600">
                          ${hasUnsavedChanges
                            ? '🟠 Bạn đang có thay đổi mới chưa đẩy lên Cloud.'
                            : '✅ Dữ liệu đang khớp với bản chung.'}
                        </span>
                        <button
                          type="button"
                          disabled=${isSavingCloud}
                          onClick=${() => handleSaveClick(false)}
                          className="px-5 py-2.5 rounded-lg text-xs font-extrabold bg-[#007A33] hover:bg-[#006329] text-white shadow-sm disabled:opacity-50 transition flex items-center gap-1.5"
                        >
                          <span>☁️</span>
                          <span>${isSavingCloud ? 'Đang đồng bộ lên Cloud...' : 'Lưu bản chung cho cả nhóm'}</span>
                        </button>
                      </div>
                    </div>
                  `}
            `}

          ${activeTab === 'history' &&
            html`
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-600">
                    Hệ thống tự động giữ lại <strong>${MAX_HISTORY_SNAPSHOTS} phiên bản</strong> lưu chung gần nhất (gồm đủ Lịch Gantt, Phân bổ 173 ĐV và Biến động đơn vị).
                  </div>
                  <button
                    type="button"
                    onClick=${onRefreshHistory}
                    disabled=${isLoadingHistory}
                    className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition"
                  >
                    ${isLoadingHistory ? 'Đang tải...' : '🔄 Làm mới'}
                  </button>
                </div>

                ${!cloudAuth?.unlocked &&
                  html`
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11.5px] text-amber-900">
                      🔒 Bạn đang ở Chế độ Xem. Để bấm <strong>Khôi phục bản cũ</strong>, hãy sang tab <em>"Lưu bản chung & Quyền sửa"</em> để mở khóa bằng mật khẩu nhóm.
                    </div>
                  `}

                ${isLoadingHistory
                  ? html`<div className="py-10 text-center text-xs text-slate-500">Đang tải danh sách lịch sử từ Cloud...</div>`
                  : historyList.length === 0
                  ? html`
                      <div className="py-10 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                        Chưa có phiên bản nào được lưu trên Cloud. Hãy bấm <strong>"Lưu bản chung cho cả nhóm"</strong> để tạo bản mốc đầu tiên!
                      </div>
                    `
                  : html`
                      <div className="space-y-2">
                        ${historyList.map((snap, idx) => {
                          const isCurrent = cloudMeta && cloudMeta.version === snap.version;
                          return html`
                            <div
                              key=${snap.id}
                              className=${`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                                isCurrent
                                  ? 'bg-emerald-50/70 border-emerald-300'
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-extrabold text-slate-800 tabular-nums">
                                    #${historyList.length - idx} • ${snap.savedAt}
                                  </span>
                                  <span className="px-1.5 py-0.2 rounded bg-rose-100 text-[#AE1C3F] font-bold text-[10.5px]">
                                    ${snap.savedBy || 'Điều phối viên'}
                                  </span>
                                  ${isCurrent &&
                                    html`<span className="px-1.5 py-0.2 rounded bg-[#007A33] text-white font-bold text-[10px]">Đang hiện hành</span>`}
                                </div>
                                <div className="text-slate-700 mt-1 font-medium">
                                  ${snap.note || 'Cập nhật phương án'}
                                </div>
                                ${snap.stats &&
                                  html`
                                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                      ${snap.stats.classes || 0} lớp (${snap.stats.modified || 0} đã sửa) • ${(snap.stats.allocated || 0).toLocaleString('vi-VN')} lượt HV đã PB • ${snap.stats.units || 0} ĐV
                                    </div>
                                  `}
                              </div>
                              <button
                                type="button"
                                disabled=${!cloudAuth?.unlocked || isCurrent || restoringId === snap.id}
                                onClick=${() => handleRestoreClick(snap)}
                                className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold bg-white hover:bg-[#AE1C3F] text-[#AE1C3F] hover:text-white border border-[#AE1C3F]/40 disabled:opacity-40 disabled:cursor-not-allowed transition"
                              >
                                ${restoringId === snap.id
                                  ? 'Đang khôi phục...'
                                  : isCurrent
                                  ? 'Bản hiện tại'
                                  : '↩️ Khôi phục bản này'}
                              </button>
                            </div>
                          `;
                        })}
                      </div>
                    `}
              </div>
            `}

          ${activeTab === 'backup' &&
            html`
              <div className="space-y-3 text-xs">
                <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-200 space-y-2">
                  <div className="font-bold text-sky-900">📥 Tải về file Phương án dự phòng (.json)</div>
                  <p className="text-slate-600 leading-relaxed">
                    Xuất toàn bộ trạng thái hiện tại (Lịch 464 lớp + Ma trận phân bổ 173 đơn vị + Nhật ký Sáp nhập/Đổi tên/Giải thể) thành 1 file nhỏ ~280KB để cất trên máy tính hoặc gửi nội bộ qua Zalo/Teams.
                  </p>
                  <button
                    type="button"
                    onClick=${onExportBackupJSON}
                    className="px-4 py-2 rounded-lg font-bold bg-sky-700 hover:bg-sky-800 text-white transition"
                  >
                    📥 Tải file dự phòng (.json)
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-800">📂 Mở file Phương án từ máy tính (.json)</div>
                  <p className="text-slate-600 leading-relaxed">
                    Nạp lại một file phương án <strong>.json</strong> đã sao lưu trước đó vào màn hình làm việc (sau khi kiểm tra xong, bạn có thể bấm <strong>Lưu bản chung</strong> nếu muốn chia sẻ cho cả nhóm).
                  </p>
                  <input
                    ref=${jsonInputRef}
                    type="file"
                    accept=".json"
                    onChange=${handleJsonFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick=${() => jsonInputRef.current && jsonInputRef.current.click()}
                    className="px-4 py-2 rounded-lg font-bold bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 transition"
                  >
                    📂 Chọn file .json để mở
                  </button>
                </div>
              </div>
            `}
        </div>
      </div>
    </div>
  `;
}
