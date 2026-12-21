// ============================================================================
// SHEETJS EXCEL I/O — DYNAMIC IMPORT (FLAT & KH2027 FORMAT) + 2-MODE EXPORT
// ============================================================================

import {
  buildCalendar2027,
  dateToDayIndex,
  diffDaysInclusive,
  formatShortRange,
  formatVNDate,
  getMonthFromISO,
  toISO,
} from './dateUtils.js';
import { getAudienceStyle, getClassDiffNote, isClassModified, isHybridClass } from './scheduler.js';
import { AREA_LIST, EXTERNAL_AREA, getClassAllocatedTotal, isClassAllocatable } from './allocationUtils.js';

function getXLSX() {
  if (!window.XLSX) {
    throw new Error('Thư viện SheetJS (XLSX) chưa sẵn sàng. Vui lòng kiểm tra kết nối mạng.');
  }
  return window.XLSX;
}

function downloadWorkbook(wb, filename) {
  const XLSX = getXLSX();
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

// ============================================================================
// MODE 1 EXPORT: DỮ LIỆU KẾ HOẠCH CẬP NHẬT (.xlsx) — ĐỦ CỘT GỐC + DIFF
// ============================================================================
export function exportUpdatedPlanExcel(classes, conflictReport) {
  const XLSX = getXLSX();
  const wb = XLSX.utils.book_new();

  // Sheet 1: Danh sách đầy đủ toàn bộ lớp đã cập nhật
  const mainHeaders = [
    'TT',
    'Mục',
    'Nhóm đối tượng học',
    'Mã lớp',
    'Mã CT',
    'Tên chương trình / Lớp đào tạo',
    'Học phần',
    'Phân nhóm',
    'Đối tượng',
    'Thời lượng gốc',
    'Số ngày học',
    'Hình thức',
    'Địa điểm tổ chức',
    'Ngày bắt đầu',
    'Ngày kết thúc',
    'Tháng triển khai',
    'Số học viên (dự kiến/lớp)',
    'Tổ được giao nhiệm vụ',
    'Tính chất (Mới 2027 / Kế thừa)',
    'Giảng viên / Đơn vị phối hợp',
    'Cảnh báo trùng địa điểm',
    'Cảnh báo trùng đối tượng',
    'Trạng thái điều chỉnh',
    'Ghi chú điều chỉnh (So với bản gốc)',
    'Địa điểm gốc',
    'Ngày bắt đầu gốc',
    'Ngày kết thúc gốc',
    'Ghi chú kế hoạch',
  ];

  const sorted = [...classes].sort((a, b) => {
    if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
    return a.location.localeCompare(b.location, 'vi');
  });

  const mainRows = sorted.map((cls, idx) => {
    const modified = isClassModified(cls);
    const diffNote = getClassDiffNote(cls);
    const isVenueConf = conflictReport.venueConflictClassIds.has(cls.id);
    const isAudConf = conflictReport.audienceConflictClassIds.has(cls.id);
    const audLabel = getAudienceStyle(cls.section).label;
    return [
      idx + 1,
      cls.section || '',
      audLabel,
      cls.code,
      cls.programCode || '',
      cls.programName,
      cls.hp || '',
      cls.group || 'A',
      cls.audience || '',
      cls.durationLabel || `${cls.durationDays} ngày`,
      diffDaysInclusive(cls.startDate, cls.endDate),
      cls.mode || 'Trực tiếp',
      cls.location,
      formatVNDate(cls.startDate),
      formatVNDate(cls.endDate),
      `Tháng ${String(getMonthFromISO(cls.startDate)).padStart(2, '0')}/2027`,
      cls.learners || 0,
      cls.assignedTeam || '100% Giảng viên Agribank',
      cls.programStatus || '',
      cls.lecturer || '',
      isVenueConf ? 'TRÙNG ĐỊA ĐIỂM' : 'Hợp lệ',
      isAudConf ? 'TRÙNG ĐỐI TƯỢNG' : 'Hợp lệ',
      cls.isAdded ? 'Thêm mới' : modified ? 'Đã điều chỉnh' : 'Giữ nguyên',
      diffNote,
      cls.original ? cls.original.location : '',
      cls.original ? formatVNDate(cls.original.startDate) : '',
      cls.original ? formatVNDate(cls.original.endDate) : '',
      cls.note || '',
    ];
  });

  const wsMain = XLSX.utils.aoa_to_sheet([mainHeaders, ...mainRows]);
  wsMain['!cols'] = [
    { wch: 5 },
    { wch: 6 },
    { wch: 30 },
    { wch: 18 },
    { wch: 12 },
    { wch: 46 },
    { wch: 9 },
    { wch: 10 },
    { wch: 30 },
    { wch: 13 },
    { wch: 11 },
    { wch: 18 },
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 14 },
    { wch: 24 },
    { wch: 24 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 42 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 34 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMain, 'KH2027 Cap Nhat');

  // Sheet 2: Nhật ký các lớp đã điều chỉnh (trình ký nhanh)
  const changed = sorted.filter((c) => isClassModified(c));
  const diffHeaders = [
    'TT',
    'Mã lớp',
    'Tên chương trình',
    'Địa điểm gốc',
    'Địa điểm mới',
    'Thời gian gốc',
    'Thời gian mới',
    'Chi tiết thay đổi',
  ];
  const diffRows = changed.map((c, idx) => [
    idx + 1,
    c.code,
    c.programName,
    c.original ? c.original.location : '(Mới)',
    c.location,
    c.original ? `${formatVNDate(c.original.startDate)} - ${formatVNDate(c.original.endDate)}` : '(Mới)',
    `${formatVNDate(c.startDate)} - ${formatVNDate(c.endDate)}`,
    getClassDiffNote(c),
  ]);
  const wsDiff = XLSX.utils.aoa_to_sheet([
    ['BẢNG TỔNG HỢP CÁC LỚP ĐÃ ĐIỀU CHỈNH — KẾ HOẠCH ĐÀO TẠO AGRIBANK 2027'],
    [`Ngày xuất: ${new Date().toLocaleString('vi-VN')} | Tổng số lớp điều chỉnh: ${changed.length}/${classes.length}`],
    [],
    diffHeaders,
    ...diffRows,
  ]);
  wsDiff['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
  ];
  wsDiff['!cols'] = [
    { wch: 5 },
    { wch: 18 },
    { wch: 46 },
    { wch: 18 },
    { wch: 18 },
    { wch: 24 },
    { wch: 24 },
    { wch: 45 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDiff, 'Nhat Ky Dieu Chinh');

  // Sheet 3: Cảnh báo trùng địa điểm
  const confHeaders = ['TT', 'Địa điểm', 'Từ ngày', 'Đến ngày', 'Số lớp trùng', 'Danh sách mã lớp trùng'];
  const confRows = (conflictReport.venueClusters || []).map((cl, i) => [
    i + 1,
    cl.location,
    formatVNDate(cl.startDate),
    formatVNDate(cl.endDate),
    cl.maxOverlap,
    cl.classes.map((x) => `${x.code} (${formatShortRange(x.startDate, x.endDate)})`).join(' ; '),
  ]);
  const wsConf = XLSX.utils.aoa_to_sheet([confHeaders, ...confRows]);
  wsConf['!cols'] = [{ wch: 5 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 65 }];
  XLSX.utils.book_append_sheet(wb, wsConf, 'Trung Dia Diem');

  // Sheet 4: Cảnh báo trùng nhóm đối tượng học
  const audHeaders = ['TT', 'Nhóm đối tượng học', 'Từ ngày', 'Đến ngày', 'Số lớp trùng', 'Danh sách mã lớp & địa điểm'];
  const audRows = (conflictReport.audienceClusters || []).map((cl, i) => [
    i + 1,
    cl.sectionLabel,
    formatVNDate(cl.startDate),
    formatVNDate(cl.endDate),
    cl.maxOverlap,
    cl.classes.map((x) => `${x.code} [${x.location}] (${formatShortRange(x.startDate, x.endDate)})`).join(' ; '),
  ]);
  const wsAud = XLSX.utils.aoa_to_sheet([audHeaders, ...audRows]);
  wsAud['!cols'] = [{ wch: 5 }, { wch: 36 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, wsAud, 'Trung Doi Tuong');

  const stamp = new Date().toISOString().slice(0, 10);
  downloadWorkbook(wb, `Agribank_KeHoachDaoTao_2027_CapNhat_${stamp}.xlsx`);
}

// ============================================================================
// EXACT ORDER FROM '30.11. Phụ lục I (chốt)' -> sheet 'Bản IN' (132 programs)
// ============================================================================
const PHU_LUC_I_SECTION_ORDER = [
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII',
];

const PHU_LUC_I_SECTION_TITLES = {
  I: 'Chương trình dành cho Lãnh đạo cấp cao Agribank',
  II: 'Chương trình dành cho Lãnh đạo và Quy hoạch Lãnh đạo đơn vị',
  III: 'Chương trình dành cho Lãnh đạo Chi nhánh loại II',
  IV: 'Chương trình dành cho Lãnh đạo cấp phòng',
  V: 'Chương trình đào tạo dành cho Nhân viên',
  VI: 'Chương trình đào tạo chung dành cho Người lao động',
  VII: 'Chương trình đào tạo dành cho người lao động làm nghiệp vụ liên quan đến lĩnh vực tín dụng',
  VIII: 'Chương trình đào tạo dành cho người lao động làm nghiệp vụ liên quan đến lĩnh vực kế toán',
  IX: 'Chương trình đào tạo dành cho người lao động làm nghiệp vụ liên quan đến lĩnh vực Kiểm tra giám sát nội bộ, Pháp chế',
  X: 'Chương trình đào tạo dành cho người lao động làm nghiệp vụ liên quan đến lĩnh vực Kế hoạch, quản lý rủi ro',
  XI: 'Chương trình đào tạo dành cho người lao động làm nghiệp vụ liên quan đến lĩnh vực Thanh toán quốc tế, Tài trợ thương mại',
  XII: 'Chương trình đào tạo dành cho người lao động làm nghiệp vụ liên quan đến lĩnh vực nhân sự, tổng hợp, công nghệ thông tin…',
  XIII: 'Chương trình dành cho người lao động làm nghiệp vụ liên quan đến lĩnh vực marketing, truyền thông, chăm sóc khách hàng',
  XIV: 'Chương trình đào tạo dành cho người lao động làm các nghiệp vụ đặc thù, chuyên sâu, chuyên gia',
  XV: 'Chương trình dành cho Người lao động của Agribank và Khách hàng',
  XVI: 'CHUYỂN GIAO ĐƠN VỊ TỰ ĐÀO TẠO',
  XVII: 'NHÓM CHƯƠNG TRÌNH TRỰC TUYẾN TỰ CHỌN',
};

const PHU_LUC_I_PROGRAM_ORDER = {
  'LĐ-AI11': 1, 'LĐ-ENG': 2,
  'LĐ-QTCL': 3, 'LĐ-KNQT': 4, 'QH-TĐV': 5, 'QH-PĐV': 6, 'GS-PCRT': 7, 'LĐ-RRTY': 8, 'LĐ-ĐHHH': 9, 'LĐ-AIA': 10, 'LĐ-OECD': 11, 'LĐ-TTCL': 12, 'LĐ-PBAI': 13, 'LĐ-ĐMST': 14,
  'LĐII-QLCN': 15, 'LĐII-AIAG': 16, 'LĐII-DL': 17,
  'LĐP-KH': 18, 'LĐP-AI': 19, 'TD-PTCS': 20, 'LĐP-TPTC': 21, 'LĐP-GD': 22,
  'NV-HNAG': 23, 'NV-LĐM': 24, 'NV-PHTC': 25,
  'CN-PTDL': 26, 'RR-AML': 27, 'BT-NQ79': 28, 'CN-AGNT': 29, 'CN-AGTH': 30, 'CN-GENAI': 31, 'BT-UDEMY': 32,
  'TD-TĐCS': 33, 'TD-TĐ': 34, 'TD-PL': 35, 'TD-PTDN': 36, 'TD-KHCN': 37, 'TD-KHDN': 38, 'TD-QCQĐ': 39, 'TD-XLN': 40, 'TD-DNDL': 41, 'TD-ESG': 42, 'TD-PNL': 43, 'TD-LCN': 44, 'TD-ĐBSCL': 45,
  'KT-THUE': 46, 'KT-QLTC': 47, 'KT-RRKQ': 48, 'KT-TTG': 49, 'KT-TTS': 50, 'KT-QCQĐ': 51, 'KT-KQ': 52, 'KT-ATM': 53,
  'GS-KNGS': 54, 'GS-AI': 55, 'GS-VPNH': 56, 'GS-PLTD': 57, 'GS-HSTT': 58, 'GS-PLNH': 59, 'GS-KTNB': 60, 'GS-TVPL': 61, 'GS-KSNB': 62, 'GS-TTNN': 63, 'GS-FINT': 64, 'KN-KHKD': 65, 'KN-KHNC': 66, 'GS-GLTC': 67,
  'RR-TY': 68, 'RR-TD': 69, 'RR-TDCS': 70, 'RR-PTD': 71, 'RR-CAP': 72, 'RR-HĐ': 73, 'RR-QCHĐ': 74, 'RR-DL': 75, 'RR-PS': 76, 'CN-ML': 77, 'TD-CBS': 78, 'RR-TK': 79,
  'QT-SWIFT': 80, 'QT-TTQT': 81, 'QT-PLQT': 82, 'QT-TMCS': 83,
  'TH-TCSK': 84, 'TH-VTLT': 85, 'TH-CSLĐ': 86, 'TH-QLDA': 87, 'TH-ĐGXD': 88, 'CN-ANM': 89, 'CN-ATBM': 90, 'CN-RRIT': 91, 'TH-DTH': 92, 'TH-NSTL': 93, 'TH-TĐKT': 94, 'TH-HRAI': 95, 'CN-QTDL': 96, 'CN-DAIT': 97, 'KN-SP': 98,
  'TT-PRTT': 99, 'TT-VHDN': 100, 'TT-CLTH': 101, 'TT-PBTH': 102, 'TT-TTNB': 103, 'SP-DMKT': 104, 'SP-BHCS': 105, 'SP-BHVM': 106, 'SP-KHUT': 107, 'SP-PTKH': 108,
  'KT-TT2': 109, 'RR-MHTK': 110, 'TD-MRV': 111, 'CN-VIBE': 112, 'GS-RRCV': 113, 'GS-RRTC': 114, 'GS-RRBC': 115, 'GS-RRKT': 116, 'GS-RRDA': 117, 'GS-CIACB': 118, 'GS-CIATH': 119, 'GS-KTRR': 120, 'GS-KTMH': 121, 'RR-STEST': 122, 'RR-RAS': 123, 'RR-MRM': 124,
  'KH-RRTC': 125, 'KH-CNSPS': 126, 'KH-DLSME': 127, 'KH-AISME': 128,
  'CG-ELEARN': 130,
  'TC-LĐAG': 166, 'TC-GTT': 167, 'TC-KING': 168,
};

function getCanonicalPhuLucSection(programCode, fallbackSection) {
  if (programCode === 'CG-ELEARN') return 'XVI';
  if (programCode === 'TC-LĐAG' || programCode === 'TC-GTT' || programCode === 'TC-KING') return 'XVII';
  return fallbackSection || 'XVII';
}

// ============================================================================
// MODE 1B EXPORT: KẾ HOẠCH CẬP NHẬT THEO CHƯƠNG TRÌNH (THỨ TỰ PHỤ LỤC I, MERGE Ô)
// ============================================================================
export function exportPlanByProgramExcel(classes, conflictReport) {
  const XLSX = getXLSX();
  const wb = XLSX.utils.book_new();

  // Group all classes by programCode
  const byProg = new Map();
  for (const c of classes) {
    const key = c.programCode || c.programName || c.id;
    if (!byProg.has(key)) byProg.set(key, []);
    byProg.get(key).push(c);
  }

  // Sort programs strictly in '30.11. Phụ lục I (chốt)' order
  const progEntries = Array.from(byProg.entries()).map(([pc, clsList]) => {
    const sortedCls = [...clsList].sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        a.endDate.localeCompare(b.endDate) ||
        String(a.code || '').localeCompare(String(b.code || ''))
    );
    const rep = sortedCls[0];
    const plSec = getCanonicalPhuLucSection(pc, rep.section);
    const secIdx = PHU_LUC_I_SECTION_ORDER.indexOf(plSec);
    const plOrd = Object.prototype.hasOwnProperty.call(PHU_LUC_I_PROGRAM_ORDER, pc)
      ? PHU_LUC_I_PROGRAM_ORDER[pc]
      : (secIdx >= 0 ? (secIdx + 1) * 1000 : 99000) + 500;
    return { pc, plSec, secIdx: secIdx >= 0 ? secIdx : 99, plOrd, rep, classes: sortedCls };
  });

  progEntries.sort(
    (a, b) =>
      a.secIdx - b.secIdx ||
      a.plOrd - b.plOrd ||
      String(a.rep.programName || '').localeCompare(String(b.rep.programName || ''), 'vi')
  );

  const headers = [
    'STT',
    'Tên chương trình đào tạo',
    'Đối tượng tham gia',
    'Nội dung đào tạo',
    'Mã CT',
    'Tổ phụ trách',
    'Phân nhóm',
    'Tổng số lớp',
    'Mã lớp',
    'Hình thức',
    'Địa điểm tổ chức',
    'Ngày bắt đầu',
    'Ngày kết thúc',
    'Số ngày học',
    'Tháng triển khai',
    'Số HV dự kiến/lớp',
    'Giảng viên / Đơn vị phối hợp',
    'Tính chất (Mới 2027 / Kế thừa)',
    'Trạng thái điều chỉnh',
    'Ghi chú điều chỉnh (So với gốc)',
    'Ghi chú kế hoạch',
  ];

  const totalCols = headers.length;
  const rows = [
    ['LỊCH TRIỂN KHAI KẾ HOẠCH ĐÀO TẠO NĂM 2027 — AGRIBANK (SẮP XẾP THEO CHƯƠNG TRÌNH, THỨ TỰ PHỤ LỤC I CHỐT)'],
    [
      `Ngày xuất: ${new Date().toLocaleString('vi-VN')} | Tổng cộng: ${progEntries.length} chương trình • ${classes.length} lớp đào tạo`,
    ],
    [],
    headers,
  ];
  const merges = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: totalCols - 1 } },
  ];

  // Program-level columns merged vertically when a program has >= 2 classes:
  // STT(0), Tên CT(1), Đối tượng(2), Nội dung(3), Mã CT(4), Tổ phụ trách(5), Phân nhóm(6), Tổng số lớp(7), Tính chất(17)
  const MERGED_PROG_COLS = [0, 1, 2, 3, 4, 5, 6, 7, 17];
  const baseContents = window.AGRIBANK_INITIAL_DATA_2027?.programContents || {};
  const baseAudiences = window.AGRIBANK_INITIAL_DATA_2027?.programAudiences || {};

  let curSec = null;
  let secSeq = 0;

  for (const entry of progEntries) {
    if (entry.plSec !== curSec) {
      curSec = entry.plSec;
      secSeq = 0;
      const secTitle = PHU_LUC_I_SECTION_TITLES[curSec] || entry.rep.sectionTitle || getAudienceStyle(curSec).label;
      const secRowIdx = rows.length;
      const secRow = new Array(totalCols).fill('');
      secRow[0] = curSec;
      secRow[1] = secTitle;
      rows.push(secRow);
      merges.push({ s: { r: secRowIdx, c: 1 }, e: { r: secRowIdx, c: totalCols - 1 } });
    }

    secSeq += 1;
    const startR = rows.length;
    const teamText =
      entry.rep.assignedTeam && String(entry.rep.assignedTeam).trim()
        ? String(entry.rep.assignedTeam).trim()
        : '100% Giảng viên Agribank';
    const audienceText = entry.rep.audience || baseAudiences[entry.pc] || '';
    const contentText = entry.rep.content || baseContents[entry.pc] || '';

    entry.classes.forEach((cls, idx) => {
      const isFirst = idx === 0;
      const modified = isClassModified(cls);
      const diffNote = getClassDiffNote(cls);
      rows.push([
        isFirst ? secSeq : '',
        isFirst ? entry.rep.programName || '' : '',
        isFirst ? audienceText : '',
        isFirst ? contentText : '',
        isFirst ? entry.pc : '',
        isFirst ? teamText : '',
        isFirst ? entry.rep.group || 'A' : '',
        isFirst ? entry.classes.length : '',
        cls.code || '',
        cls.mode || 'Trực tiếp',
        cls.location || '',
        formatVNDate(cls.startDate),
        formatVNDate(cls.endDate),
        diffDaysInclusive(cls.startDate, cls.endDate),
        `Tháng ${String(getMonthFromISO(cls.startDate)).padStart(2, '0')}/2027`,
        cls.learners || 0,
        cls.lecturer || '',
        isFirst ? entry.rep.programStatus || '' : '',
        cls.isAdded ? 'Thêm mới' : modified ? 'Đã điều chỉnh' : 'Giữ nguyên',
        diffNote,
        cls.note || '',
      ]);
    });

    const endR = rows.length - 1;
    if (endR > startR) {
      for (const c of MERGED_PROG_COLS) {
        merges.push({ s: { r: startR, c }, e: { r: endR, c } });
      }
    }
  }

  const wsProg = XLSX.utils.aoa_to_sheet(rows);
  wsProg['!merges'] = merges;
  wsProg['!cols'] = [
    { wch: 6 },  // STT
    { wch: 46 }, // Tên chương trình
    { wch: 42 }, // Đối tượng tham gia
    { wch: 52 }, // Nội dung đào tạo (Phụ lục I)
    { wch: 13 }, // Mã CT
    { wch: 24 }, // Tổ phụ trách
    { wch: 10 }, // Phân nhóm
    { wch: 11 }, // Tổng số lớp
    { wch: 18 }, // Mã lớp
    { wch: 18 }, // Hình thức
    { wch: 22 }, // Địa điểm
    { wch: 13 }, // Ngày BĐ
    { wch: 13 }, // Ngày KT
    { wch: 11 }, // Số ngày
    { wch: 15 }, // Tháng
    { wch: 15 }, // Số HV
    { wch: 24 }, // Giảng viên
    { wch: 22 }, // Tính chất
    { wch: 15 }, // Trạng thái
    { wch: 38 }, // Ghi chú điều chỉnh
    { wch: 28 }, // Ghi chú KH
  ];
  XLSX.utils.book_append_sheet(wb, wsProg, 'KH2027 Theo Chuong Trinh');

  // Sheet 2: Nhật ký các lớp đã điều chỉnh (trình ký nhanh)
  const changed = classes
    .filter((c) => isClassModified(c))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.code.localeCompare(b.code));
  const diffHeaders = [
    'TT',
    'Mã lớp',
    'Tên chương trình',
    'Tổ phụ trách',
    'Địa điểm gốc',
    'Địa điểm mới',
    'Thời gian gốc',
    'Thời gian mới',
    'Chi tiết thay đổi',
  ];
  const diffRows = changed.map((c, idx) => [
    idx + 1,
    c.code,
    c.programName,
    c.assignedTeam || '100% Giảng viên Agribank',
    c.original ? c.original.location : '(Mới)',
    c.location,
    c.original ? `${formatVNDate(c.original.startDate)} - ${formatVNDate(c.original.endDate)}` : '(Mới)',
    `${formatVNDate(c.startDate)} - ${formatVNDate(c.endDate)}`,
    getClassDiffNote(c),
  ]);
  const wsDiff = XLSX.utils.aoa_to_sheet([
    ['BẢNG TỔNG HỢP CÁC LỚP ĐÃ ĐIỀU CHỈNH — KẾ HOẠCH ĐÀO TẠO AGRIBANK 2027'],
    [`Ngày xuất: ${new Date().toLocaleString('vi-VN')} | Tổng số lớp điều chỉnh: ${changed.length}/${classes.length}`],
    [],
    diffHeaders,
    ...diffRows,
  ]);
  wsDiff['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 8 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 8 } },
  ];
  wsDiff['!cols'] = [
    { wch: 5 }, { wch: 18 }, { wch: 46 }, { wch: 22 }, { wch: 18 }, { wch: 18 }, { wch: 24 }, { wch: 24 }, { wch: 42 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDiff, 'Nhat Ky Dieu Chinh');

  const stamp = new Date().toISOString().slice(0, 10);
  downloadWorkbook(wb, `Agribank_KeHoach2027_TheoChuongTrinh_${stamp}.xlsx`);
}

// ============================================================================
// MODE 2 EXPORT: MA TRẬN LỊCH TUẦN / ĐỊA ĐIỂM (KẾ THỪA MẪU NĂM 2026)
// ============================================================================
export function exportMatrixScheduleExcel(classes, locations, holidays, programCodes, conflictReport) {
  const XLSX = getXLSX();
  const wb = XLSX.utils.book_new();
  const cal = buildCalendar2027();

  // Build 2-tier headers: Row 0 = Title, Row 1 = Months, Row 2 = Weeks
  const totalCols = 2 + cal.weeks.length;
  const row0 = ['LỊCH TRIỂN KHAI KẾ HOẠCH ĐÀO TẠO NĂM 2027 — AGRIBANK (MA TRẬN TUẦN / ĐỊA ĐIỂM)'];
  const row1 = ['TT', 'Địa điểm'];
  const row2 = ['', ''];
  const merges = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 1, c: 1 }, e: { r: 2, c: 1 } },
  ];

  let colIdx = 2;
  for (const m of cal.months) {
    const startCol = colIdx;
    for (let i = 0; i < m.weeks.length; i++) {
      row1.push(i === 0 ? `Tháng ${m.month}` : '');
      row2.push(`${m.weeks[i].label}\n(${m.weeks[i].rangeLabel})`);
      colIdx++;
    }
    if (m.weeks.length > 1) {
      merges.push({ s: { r: 1, c: startCol }, e: { r: 1, c: colIdx - 1 } });
    }
  }

  const sheetData = [row0, row1, row2];
  let curRow = 3;

  // Map each class to the week column where it starts (or spans)
  const findWeekCol = (iso) => {
    const dIdx = dateToDayIndex(iso);
    for (let i = 0; i < cal.weeks.length; i++) {
      const w = cal.weeks[i];
      if (dIdx >= w.startDayIdx && dIdx < w.startDayIdx + w.dayCount) return i;
    }
    return cal.weeks.length - 1;
  };

  locations.forEach((loc, locIdx) => {
    const locClasses = classes
      .filter((c) => c.location === loc.id)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    // Bucket classes into week columns; stack into sub-rows
    const buckets = cal.weeks.map(() => []);
    for (const cls of locClasses) {
      const wkIdx = findWeekCol(cls.startDate);
      const isConf = conflictReport.venueConflictClassIds?.has(cls.id);
      const isAudConf = conflictReport.audienceConflictClassIds?.has(cls.id);
      const isHyb = isHybridClass(cls);
      const isMod = isClassModified(cls);
      const prefix = `${isHyb ? '[KH] ' : ''}${isConf ? '⚠ ' : ''}${isAudConf ? '👥 ' : ''}${isMod ? '*' : ''}`;
      buckets[wkIdx].push(`${prefix}${cls.code} (${formatShortRange(cls.startDate, cls.endDate)})`);
    }

    const maxStack = Math.max(1, ...buckets.map((b) => b.length));
    const startRow = curRow;
    for (let sr = 0; sr < maxStack; sr++) {
      const row = [sr === 0 ? locIdx + 1 : '', sr === 0 ? loc.id : ''];
      for (let w = 0; w < cal.weeks.length; w++) {
        row.push(buckets[w][sr] || '');
      }
      sheetData.push(row);
      curRow++;
    }
    if (maxStack > 1) {
      merges.push({ s: { r: startRow, c: 0 }, e: { r: curRow - 1, c: 0 } });
      merges.push({ s: { r: startRow, c: 1 }, e: { r: curRow - 1, c: 1 } });
    }
  });

  // Footer: Holidays 2027 (matching 2026 template)
  sheetData.push([]);
  sheetData.push(['', 'LỊCH NGHỈ LỄ NĂM 2027', 'Ghi chú: [KH] = Lớp Kết hợp (Trực tiếp + Trực tuyến toàn quốc); * = Đã điều chỉnh; ⚠ = Trùng địa điểm; 👥 = Trùng đối tượng']);
  holidays.forEach((h, i) => {
    sheetData.push(['', `${i + 1}. ${h.name}`, `${formatVNDate(h.start)} – ${formatVNDate(h.end)}`]);
  });

  const wsMatrix = XLSX.utils.aoa_to_sheet(sheetData);
  wsMatrix['!merges'] = merges;
  wsMatrix['!cols'] = [{ wch: 5 }, { wch: 22 }, ...cal.weeks.map(() => ({ wch: 22 }))];
  wsMatrix['!freeze'] = { xSplit: 2, ySplit: 3 };
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'THOI GIAN 2027 (MA TRAN)');

  // Sheet 2: Bảng chú giải Mã chương trình 2027
  const codeHeaders = ['TT', 'Mục', 'Mã CT', 'Ví dụ Mã lớp', 'Tên chương trình đào tạo', 'Ghi chú'];
  const codeRows = (programCodes || []).map((pc, i) => [
    i + 1,
    pc.sec || '',
    pc.code,
    pc.example || `${pc.code}/27-01`,
    pc.name,
    pc.note || '',
  ]);
  const wsCodes = XLSX.utils.aoa_to_sheet([codeHeaders, ...codeRows]);
  wsCodes['!cols'] = [{ wch: 5 }, { wch: 6 }, { wch: 14 }, { wch: 18 }, { wch: 55 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, wsCodes, 'Bang Ma Chuong Trinh');

  const stamp = new Date().toISOString().slice(0, 10);
  downloadWorkbook(wb, `Agribank_MaTranLich_2027_${stamp}.xlsx`);
}

// ============================================================================
// MODE 3 EXPORT: PHÂN BỔ 2027 CHUNG (.xlsx) — GIỐNG CẤU TRÚC PHÂN BỔ 2026 CHUNG
// ============================================================================
export function exportMasterAllocationExcel(
  units,
  classes,
  locations,
  programDemands,
  allocations,
  orgLog = [],
  onlineAllocations = {}
) {
  const XLSX = getXLSX();
  const wb = XLSX.utils.book_new();
  const onlineSet = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));
  const phys = classes.filter((c) => isClassAllocatable(c, onlineSet));
  const activeUnits = units.filter((u) => u.status === 'active');

  const byProg = new Map();
  for (const c of phys) {
    if (!byProg.has(c.programCode)) byProg.set(c.programCode, []);
    byProg.get(c.programCode).push(c);
  }
  const progCodes = Array.from(byProg.keys()).sort((a, b) => {
    const sa = byProg.get(a)[0].section || '';
    const sb = byProg.get(b)[0].section || '';
    return sa !== sb ? sa.localeCompare(sb) : a.localeCompare(b);
  });

  // Row 0: Program names | Row 1: Column sub-headers (Nhu cầu | Lớp... | Tổng PB | Còn lại)
  const r0 = ['TT', 'Khu vực', 'Đơn vị'];
  const r1 = ['', '', ''];
  const merges = [
    { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
    { s: { r: 0, c: 2 }, e: { r: 1, c: 2 } },
  ];

  const colDefs = []; // { type: 'dem'|'cls'|'sum'|'rem', pc, cls? }
  let cIdx = 3;
  for (const pc of progCodes) {
    const pm = programDemands[pc];
    const clsList = [...byProg.get(pc)].sort((a, b) => a.startDate.localeCompare(b.startDate));
    const startC = cIdx;
    const title = `${pc} - ${(clsList[0].programName || pm?.programName || pc).slice(0, 42)}`;

    r0.push(title);
    r1.push('Nhu cầu ĐK');
    colDefs.push({ type: 'dem', pc });
    cIdx++;

    for (const cls of clsList) {
      const hyb = isHybridClass(cls);
      const locDate = `${cls.location} ${formatShortRange(cls.startDate, cls.endDate)}`;
      if (hyb) {
        r0.push('');
        r1.push(`${cls.code} - Trực tiếp\n(${locDate})`);
        colDefs.push({ type: 'cls_direct', pc, cls });
        cIdx++;
        r0.push('');
        r1.push(`${cls.code} - Trực tuyến\n(${locDate})`);
        colDefs.push({ type: 'cls_online', pc, cls });
        cIdx++;
      } else {
        r0.push('');
        r1.push(`${cls.code}\n(${locDate})`);
        colDefs.push({ type: 'cls_direct', pc, cls });
        cIdx++;
      }
    }

    r0.push('');
    r1.push('Tổng Đã PB');
    colDefs.push({ type: 'sum', pc, clsList });
    cIdx++;

    r0.push('');
    r1.push('Còn lại');
    colDefs.push({ type: 'rem', pc, clsList });
    cIdx++;

    merges.push({ s: { r: 0, c: startC }, e: { r: 0, c: cIdx - 1 } });
  }

  // Row 2: TỔNG CỘNG
  const rTotal = ['', 'TỔNG CỘNG', `${activeUnits.length} đơn vị`];
  for (const cd of colDefs) {
    if (cd.type === 'dem') {
      const demMap = programDemands[cd.pc]?.demands || {};
      rTotal.push(activeUnits.reduce((s, u) => s + (demMap[u.id] || 0), 0));
    } else if (cd.type === 'cls_direct') {
      rTotal.push(getClassAllocatedTotal(allocations, cd.cls.id));
    } else if (cd.type === 'cls_online') {
      rTotal.push(getClassAllocatedTotal(onlineAllocations, cd.cls.id));
    } else if (cd.type === 'sum') {
      rTotal.push(
        cd.clsList.reduce((s, cl) => s + getClassAllocatedTotal(allocations, cl.id, onlineAllocations), 0)
      );
    } else {
      const demMap = programDemands[cd.pc]?.demands || {};
      const totD = activeUnits.reduce((s, u) => s + (demMap[u.id] || 0), 0);
      const totA = cd.clsList.reduce(
        (s, cl) => s + getClassAllocatedTotal(allocations, cl.id, onlineAllocations),
        0
      );
      rTotal.push(totD - totA);
    }
  }

  const rows = [r0, r1, rTotal];
  let seq = 1;
  for (const area of AREA_LIST) {
    const areaUnits = activeUnits.filter((u) => u.area === area);
    if (areaUnits.length === 0) continue;
    rows.push([
      '',
      area.toUpperCase(),
      area === EXTERNAL_AREA ? `${area.toUpperCase()} (${areaUnits.length} đơn vị)` : `KHU VỰC ${area.toUpperCase()} (${areaUnits.length} đơn vị)`,
    ]);
    for (const u of areaUnits) {
      const row = [seq++, u.area, u.name];
      for (const cd of colDefs) {
        if (cd.type === 'dem') {
          row.push(programDemands[cd.pc]?.demands?.[u.id] || 0);
        } else if (cd.type === 'cls_direct') {
          row.push(allocations[cd.cls.id]?.[u.id] || 0);
        } else if (cd.type === 'cls_online') {
          row.push(onlineAllocations[cd.cls.id]?.[u.id] || 0);
        } else if (cd.type === 'sum') {
          row.push(
            cd.clsList.reduce(
              (s, cl) =>
                s +
                (allocations[cl.id]?.[u.id] || 0) +
                (isHybridClass(cl) ? onlineAllocations[cl.id]?.[u.id] || 0 : 0),
              0
            )
          );
        } else {
          const dem = programDemands[cd.pc]?.demands?.[u.id] || 0;
          const pb = cd.clsList.reduce(
            (s, cl) =>
              s +
              (allocations[cl.id]?.[u.id] || 0) +
              (isHybridClass(cl) ? onlineAllocations[cl.id]?.[u.id] || 0 : 0),
            0
          );
          row.push(dem - pb);
        }
      }
      rows.push(row);
    }
  }

  const wsMaster = XLSX.utils.aoa_to_sheet(rows);
  wsMaster['!merges'] = merges;
  wsMaster['!cols'] = [{ wch: 5 }, { wch: 16 }, { wch: 30 }, ...colDefs.map(() => ({ wch: 13 }))];
  XLSX.utils.book_append_sheet(wb, wsMaster, 'PHAN BO 2027 CHUNG');

  // Sheet 2: Nhật ký Biến động đơn vị (Sáp nhập / Đổi tên / Giải thể)
  const logRows = [
    ['TT', 'Thời điểm', 'Loại biến động', 'Chi tiết thực hiện', 'Ghi chú'],
    ...orgLog.map((item, i) => [
      i + 1,
      item.time,
      item.type === 'merge' ? 'Sáp nhập' : item.type === 'rename' ? 'Đổi tên' : 'Giải thể',
      item.summary,
      item.note || '',
    ]),
  ];
  const wsLog = XLSX.utils.aoa_to_sheet(logRows);
  wsLog['!cols'] = [{ wch: 5 }, { wch: 20 }, { wch: 14 }, { wch: 70 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsLog, 'Bien Dong Don Vi');

  const stamp = new Date().toISOString().slice(0, 10);
  downloadWorkbook(wb, `Agribank_PhanBo_2027_Chung_${stamp}.xlsx`);
}

// ============================================================================
// MODE 4 EXPORT: PHIẾU PHÂN BỔ CHI TIẾT THEO TỪNG LỚP (.xlsx) — TRIỆU TẬP
// ============================================================================
export function exportClassRosterExcel(units, classes, locations, allocations, onlineAllocations = {}) {
  const XLSX = getXLSX();
  const wb = XLSX.utils.book_new();
  const onlineSet = new Set(locations.filter((l) => l.isOnline).map((l) => l.id));
  const unitMap = new Map(units.map((u) => [u.id, u]));
  const phys = classes
    .filter((c) => isClassAllocatable(c, onlineSet))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.code.localeCompare(b.code));

  const detailHeaders = [
    'TT',
    'Mã lớp',
    'Tên chương trình',
    'Hình thức',
    'Địa điểm',
    'Ngày bắt đầu',
    'Ngày kết thúc',
    'Tổ phụ trách',
    'Khu vực ĐV',
    'Mã đơn vị',
    'Tên đơn vị được phân bổ',
    'SL Trực tiếp',
    'SL Trực tuyến',
    'Tổng SL HV',
  ];
  const detailRows = [detailHeaders];
  const summaryRows = [
    [
      'TT',
      'Mã lớp',
      'Tên chương trình',
      'Hình thức',
      'Địa điểm',
      'Thời gian',
      'Chỉ tiêu HV',
      'PB Trực tiếp',
      'PB Trực tuyến',
      'Tổng Đã PB',
      'Chênh lệch',
      'Số ĐV tham gia',
    ],
  ];

  let dSeq = 1;
  phys.forEach((cls, idx) => {
    const hyb = isHybridClass(cls);
    const dm = allocations[cls.id] || {};
    const om = hyb ? onlineAllocations[cls.id] || {} : {};
    const uids = new Set([...Object.keys(dm), ...Object.keys(om)]);
    const entries = Array.from(uids)
      .map((uid) => ({
        u: unitMap.get(uid),
        dq: Number(dm[uid]) || 0,
        oq: Number(om[uid]) || 0,
      }))
      .filter((x) => x.u && x.dq + x.oq > 0)
      .sort(
        (a, b) =>
          AREA_LIST.indexOf(a.u.area) - AREA_LIST.indexOf(b.u.area) ||
          a.u.name.localeCompare(b.u.name, 'vi')
      );

    const sumD = entries.reduce((s, x) => s + x.dq, 0);
    const sumO = entries.reduce((s, x) => s + x.oq, 0);
    const sumQ = sumD + sumO;
    summaryRows.push([
      idx + 1,
      cls.code,
      cls.programName,
      cls.mode,
      cls.location,
      `${formatVNDate(cls.startDate)} - ${formatVNDate(cls.endDate)}`,
      cls.learners || 0,
      sumD,
      hyb ? sumO : 0,
      sumQ,
      sumQ - (cls.learners || 0),
      entries.length,
    ]);

    for (const { u, dq, oq } of entries) {
      detailRows.push([
        dSeq++,
        cls.code,
        cls.programName,
        cls.mode,
        cls.location,
        formatVNDate(cls.startDate),
        formatVNDate(cls.endDate),
        cls.assignedTeam || '100% Giảng viên Agribank',
        u.area,
        u.code,
        u.name,
        dq || '',
        hyb ? oq || '' : '',
        dq + oq,
      ]);
    }
  });

  const wsDet = XLSX.utils.aoa_to_sheet(detailRows);
  wsDet['!cols'] = [
    { wch: 6 }, { wch: 16 }, { wch: 42 }, { wch: 14 }, { wch: 16 },
    { wch: 13 }, { wch: 13 }, { wch: 22 }, { wch: 16 }, { wch: 10 }, { wch: 30 },
    { wch: 12 }, { wch: 13 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDet, 'Chi Tiet Trieu Tap');

  const wsSum = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSum['!cols'] = [
    { wch: 5 }, { wch: 16 }, { wch: 44 }, { wch: 14 }, { wch: 16 },
    { wch: 24 }, { wch: 12 }, { wch: 12 }, { wch: 13 }, { wch: 12 }, { wch: 12 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSum, 'Tong Hop Theo Lop');

  const stamp = new Date().toISOString().slice(0, 10);
  downloadWorkbook(wb, `Agribank_PhieuPhanBo_TheoLop_2027_${stamp}.xlsx`);
}

function safeFileToken(str) {
  return String(str || '')
    .replace(/[/\\:*?"<>|\s]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

function safeSheetName(str, fallback = 'Sheet') {
  const cleaned = String(str || fallback)
    .replace(/[:\\/?*[\]]/g, '-')
    .trim();
  return (cleaned || fallback).slice(0, 31);
}

// ============================================================================
// MODE 5 EXPORT: PHIẾU PHÂN BỔ RIÊNG CHO 1 LỚP CỤ THỂ (.xlsx)
// ============================================================================
export function exportSingleClassAllocationExcel(
  cls,
  units,
  allocations,
  programMeta = null,
  onlineAllocations = {}
) {
  const XLSX = getXLSX();
  const wb = XLSX.utils.book_new();
  const unitMap = new Map(units.map((u) => [u.id, u]));
  const hyb = isHybridClass(cls);
  const dm = allocations[cls.id] || {};
  const om = hyb ? onlineAllocations[cls.id] || {} : {};
  const demands = programMeta?.demands || {};

  const uids = new Set([...Object.keys(dm), ...Object.keys(om)]);
  const entries = Array.from(uids)
    .map((uid) => ({
      u: unitMap.get(uid),
      dq: Number(dm[uid]) || 0,
      oq: Number(om[uid]) || 0,
    }))
    .filter((x) => x.u && x.dq + x.oq > 0)
    .sort(
      (a, b) =>
        AREA_LIST.indexOf(a.u.area) - AREA_LIST.indexOf(b.u.area) ||
        a.u.name.localeCompare(b.u.name, 'vi')
    );

  const totalDirect = entries.reduce((s, x) => s + x.dq, 0);
  const totalOnline = entries.reduce((s, x) => s + x.oq, 0);
  const totalPB = totalDirect + totalOnline;
  const audienceTxt = programMeta?.audience || cls.audience || '';

  const headerRow = hyb
    ? ['TT', 'Khu vực', 'Mã đơn vị', 'Tên đơn vị được phân bổ', 'Nhu cầu ĐK (Mẫu 04)', 'SL Trực tiếp', 'SL Trực tuyến', 'Tổng HV', 'Ghi chú']
    : ['TT', 'Khu vực', 'Mã đơn vị', 'Tên đơn vị được phân bổ', 'Nhu cầu ĐK (Mẫu 04)', 'Số lượng HV phân bổ', 'Ghi chú'];

  const summaryLabel = hyb
    ? `${totalPB} / ${cls.learners || 0} HV (Trực tiếp: ${totalDirect} • Trực tuyến: ${totalOnline} • ${entries.length} ĐV)`
    : `${totalPB} / ${cls.learners || 0} HV (${entries.length} đơn vị)`;

  const rows = [
    ['NGÂN HÀNG NÔNG NGHIỆP VÀ PHÁT TRIỂN NÔNG THÔN VIỆT NAM (AGRIBANK)'],
    [`PHIẾU PHÂN BỔ HỌC VIÊN LỚP ${cls.code}`],
    [],
    ['Mã lớp:', cls.code, 'Địa điểm tổ chức:', cls.location],
    ['Tên chương trình:', cls.programName, 'Thời gian học:', `${formatVNDate(cls.startDate)} – ${formatVNDate(cls.endDate)} (${diffDaysInclusive(cls.startDate, cls.endDate)} ngày)`],
    ['Hình thức đào tạo:', cls.mode, 'Đơn vị / Tổ phụ trách:', cls.assignedTeam || '100% Giảng viên Agribank'],
    ['Đối tượng (Phụ lục I):', audienceTxt, 'Chỉ tiêu / Đã phân bổ:', summaryLabel],
    [],
    headerRow,
  ];

  entries.forEach(({ u, dq, oq }, idx) => {
    const dem = demands[u.id] || '';
    if (hyb) {
      rows.push([idx + 1, u.area, u.code || '', u.name, dem, dq || '', oq || '', dq + oq, '']);
    } else {
      rows.push([idx + 1, u.area, u.code || '', u.name, dem, dq, '']);
    }
  });

  if (hyb) {
    rows.push(['', '', '', `TỔNG CỘNG (${entries.length} đơn vị)`, '', totalDirect, totalOnline, totalPB, '']);
  } else {
    rows.push(['', '', '', `TỔNG CỘNG (${entries.length} đơn vị)`, '', totalPB, '']);
  }

  const lastCol = hyb ? 8 : 6;
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
  ];
  ws['!cols'] = hyb
    ? [{ wch: 6 }, { wch: 18 }, { wch: 12 }, { wch: 36 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 20 }]
    : [{ wch: 6 }, { wch: 18 }, { wch: 12 }, { wch: 36 }, { wch: 18 }, { wch: 20 }, { wch: 22 }];

  XLSX.utils.book_append_sheet(wb, ws, safeSheetName(cls.code, 'PhanBoLop'));
  const stamp = new Date().toISOString().slice(0, 10);
  downloadWorkbook(wb, `Agribank_PhanBo_Lop_${safeFileToken(cls.code)}_${stamp}.xlsx`);
}

// ============================================================================
// MODE 6 EXPORT: BẢNG PHÂN BỔ RIÊNG CHO 1 CHƯƠNG TRÌNH (TỔNG HỢP + TỪNG LỚP)
// ============================================================================
export function exportSingleProgramAllocationExcel(prog, units, allocations, onlineAllocations = {}) {
  const XLSX = getXLSX();
  const wb = XLSX.utils.book_new();
  const activeUnits = units.filter((u) => u.status === 'active');
  const clsList = [...(prog.classes || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const demands = prog.demands || {};

  // Build dynamic class columns (2 cols for Hybrid classes, 1 col for Direct classes)
  const clsCols = [];
  for (const c of clsList) {
    const locDate = `${c.location} ${formatShortRange(c.startDate, c.endDate)}`;
    if (isHybridClass(c)) {
      clsCols.push({ cls: c, kind: 'direct', label: `${c.code} - Trực tiếp\n(${locDate})` });
      clsCols.push({ cls: c, kind: 'online', label: `${c.code} - Trực tuyến\n(${locDate})` });
    } else {
      clsCols.push({ cls: c, kind: 'direct', label: `${c.code}\n(${locDate})` });
    }
  }

  const rHeader = [
    'TT',
    'Khu vực',
    'Mã đơn vị',
    'Tên đơn vị',
    'Nhu cầu ĐK',
    ...clsCols.map((cc) => cc.label),
    'Tổng Đã PB',
    'Còn lại',
  ];

  const rows = [
    [`BẢNG PHÂN BỔ HỌC VIÊN CHƯƠNG TRÌNH: ${prog.programCode} — ${prog.programName}`],
    [`Đối tượng (Phụ lục I): ${prog.audience || ''}`],
    [`Hình thức: ${prog.mode || ''} | Tổ phụ trách: ${prog.assignedTeam || ''} | Số lớp: ${clsList.length} | Chỉ tiêu PL I: ${prog.targetTotal || 0} HV`],
    [],
    rHeader,
  ];

  let seq = 1;
  const colTotals = clsCols.map(() => 0);
  let totDem = 0;
  let totPB = 0;

  for (const u of activeUnits) {
    const dem = demands[u.id] || 0;
    const perCols = clsCols.map((cc) =>
      cc.kind === 'online'
        ? Number(onlineAllocations[cc.cls.id]?.[u.id]) || 0
        : Number(allocations[cc.cls.id]?.[u.id]) || 0
    );
    const sumPB = perCols.reduce((a, b) => a + b, 0);
    if (dem === 0 && sumPB === 0) continue;
    totDem += dem;
    totPB += sumPB;
    perCols.forEach((v, idx) => (colTotals[idx] += v));
    rows.push([
      seq++,
      u.area,
      u.code || '',
      u.name,
      dem || '',
      ...perCols.map((v) => v || ''),
      sumPB || '',
      prog.hasMau04 ? dem - sumPB : '',
    ]);
  }

  rows.push([
    '',
    '',
    '',
    `TỔNG CỘNG (${seq - 1} đơn vị)`,
    prog.hasMau04 ? totDem : `CT ${prog.targetTotal || 0}`,
    ...colTotals,
    totPB,
    prog.hasMau04 ? totDem - totPB : (prog.targetTotal || 0) - totPB,
  ]);

  const wsSum = XLSX.utils.aoa_to_sheet(rows);
  wsSum['!cols'] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 11 },
    { wch: 34 },
    { wch: 12 },
    ...clsCols.map(() => ({ wch: 15 })),
    { wch: 12 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSum, 'Tong Hop CT');

  // Additional sheets: 1 sheet per class for direct summoning
  const usedSheetNames = new Set(['Tong Hop CT']);
  const unitMap = new Map(units.map((u) => [u.id, u]));
  clsList.forEach((cls, idx) => {
    const hyb = isHybridClass(cls);
    const dm = allocations[cls.id] || {};
    const om = hyb ? onlineAllocations[cls.id] || {} : {};
    const uids = new Set([...Object.keys(dm), ...Object.keys(om)]);
    const entries = Array.from(uids)
      .map((uid) => ({ u: unitMap.get(uid), dq: Number(dm[uid]) || 0, oq: Number(om[uid]) || 0 }))
      .filter((x) => x.u && x.dq + x.oq > 0)
      .sort(
        (a, b) =>
          AREA_LIST.indexOf(a.u.area) - AREA_LIST.indexOf(b.u.area) ||
          a.u.name.localeCompare(b.u.name, 'vi')
      );
    const sumD = entries.reduce((s, x) => s + x.dq, 0);
    const sumO = entries.reduce((s, x) => s + x.oq, 0);
    const sumQ = sumD + sumO;
    const cRows = hyb
      ? [
          [`PHIẾU PHÂN BỔ LỚP ${cls.code} — ${cls.programName}`],
          [`Địa điểm: ${cls.location} | Thời gian: ${formatVNDate(cls.startDate)} – ${formatVNDate(cls.endDate)} | Hình thức: ${cls.mode} | TT: ${sumD} • Trực tuyến: ${sumO} • Tổng: ${sumQ}/${cls.learners || 0} HV`],
          [],
          ['TT', 'Khu vực', 'Mã đơn vị', 'Tên đơn vị được phân bổ', 'SL Trực tiếp', 'SL Trực tuyến', 'Tổng HV'],
          ...entries.map((x, i) => [i + 1, x.u.area, x.u.code || '', x.u.name, x.dq || '', x.oq || '', x.dq + x.oq]),
          ['', '', '', `TỔNG CỘNG (${entries.length} đơn vị)`, sumD, sumO, sumQ],
        ]
      : [
          [`PHIẾU PHÂN BỔ LỚP ${cls.code} — ${cls.programName}`],
          [`Địa điểm: ${cls.location} | Thời gian: ${formatVNDate(cls.startDate)} – ${formatVNDate(cls.endDate)} | Hình thức: ${cls.mode} | Đã PB: ${sumQ}/${cls.learners || 0} HV`],
          [],
          ['TT', 'Khu vực', 'Mã đơn vị', 'Tên đơn vị được phân bổ', 'Số lượng HV'],
          ...entries.map((x, i) => [i + 1, x.u.area, x.u.code || '', x.u.name, x.dq]),
          ['', '', '', `TỔNG CỘNG (${entries.length} đơn vị)`, sumQ],
        ];
    const wsC = XLSX.utils.aoa_to_sheet(cRows);
    wsC['!cols'] = hyb
      ? [{ wch: 6 }, { wch: 18 }, { wch: 12 }, { wch: 36 }, { wch: 13 }, { wch: 13 }, { wch: 12 }]
      : [{ wch: 6 }, { wch: 18 }, { wch: 12 }, { wch: 36 }, { wch: 14 }];
    let sName = safeSheetName(cls.code, `Lop_${idx + 1}`);
    if (usedSheetNames.has(sName)) sName = safeSheetName(`${sName.slice(0, 27)}_${idx + 1}`);
    usedSheetNames.add(sName);
    XLSX.utils.book_append_sheet(wb, wsC, sName);
  });

  const stamp = new Date().toISOString().slice(0, 10);
  downloadWorkbook(wb, `Agribank_PhanBo_CT_${safeFileToken(prog.programCode)}_${stamp}.xlsx`);
}

// ============================================================================
// DYNAMIC EXCEL UPLOAD PARSER (SUPPORTS BOTH EXPORTED/FLAT & KH2027 FORMAT)
// ============================================================================

function parseExcelDateCell(val) {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val)) {
    return toISO(new Date(Date.UTC(val.getFullYear(), val.getMonth(), val.getDate())));
  }
  if (typeof val === 'number' && val > 30000 && val < 60000) {
    // Excel serial date
    const dt = new Date(Date.UTC(1899, 11, 30 + Math.floor(val)));
    return toISO(dt);
  }
  const s = String(val).trim();
  // YYYY-MM-DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  // DD/MM/YYYY or DD-MM-YYYY
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yr}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

function normText(s) {
  return String(s || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function matchCodeFromDict(name, programCodes) {
  const nk = normText(name);
  for (const pc of programCodes || []) {
    const pk = normText(pc.name);
    if (pk === nk || (pk.length > 10 && nk.includes(pk)) || (nk.length > 10 && pk.includes(nk))) {
      return pc.code;
    }
  }
  const letters = nk
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase())
    .slice(0, 4)
    .join('');
  return `CT-${letters || 'NEW'}`;
}

export async function parseUploadedExcel(file, existingLocations, programCodes) {
  const XLSX = getXLSX();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });

  // Try Format A: Flat schedule sheet (contains Ngày bắt đầu + Địa điểm + Tên chương trình)
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    if (rows.length < 2) continue;

    // Scan first 6 rows to locate header row
    let headerIdx = -1;
    let colMap = {};
    for (let r = 0; r < Math.min(6, rows.length); r++) {
      const cells = rows[r].map((c) => normText(c));
      const idxStart = cells.findIndex((c) => c.includes('ngày bắt đầu') || c === 'start' || c === 'startdate');
      const idxName = cells.findIndex((c) => c.includes('tên chương trình') || c.includes('tên lớp') || c === 'chương trình');
      if (idxStart >= 0 && idxName >= 0) {
        headerIdx = r;
        colMap = {
          name: idxName,
          code: cells.findIndex((c) => c.includes('mã lớp')),
          progCode: cells.findIndex((c) => c === 'mã ct' || c.includes('mã chương trình')),
          group: cells.findIndex((c) => c.includes('phân nhóm') || c.includes('nhóm')),
          loc: cells.findIndex((c) => c.includes('địa điểm')),
          start: idxStart,
          end: cells.findIndex((c) => c.includes('ngày kết thúc') || c === 'end' || c === 'enddate'),
          dur: cells.findIndex((c) => c.includes('thời lượng') || c.includes('số ngày')),
          mode: cells.findIndex((c) => c.includes('hình thức')),
          learners: cells.findIndex((c) => c.includes('học viên') || c.includes('số lượng')),
          team: cells.findIndex((c) => c.includes('tổ được giao') || c === 'tổ' || c.includes('tổ phụ trách')),
          lecturer: cells.findIndex((c) => c.includes('giảng viên') || c.includes('phối hợp')),
          audience: cells.findIndex((c) => c.includes('đối tượng')),
          section: cells.findIndex((c) => c === 'mục'),
          hp: cells.findIndex((c) => c.includes('học phần')),
          note: cells.findIndex((c) => c === 'ghi chú kế hoạch' || c === 'ghi chú'),
        };
        break;
      }
    }

    if (headerIdx >= 0) {
      const parsedClasses = [];
      const locSet = new Set(existingLocations.map((l) => l.id));
      const newLocations = [...existingLocations];
      const seqCounter = {};

      for (let r = headerIdx + 1; r < rows.length; r++) {
        const row = rows[r];
        const name = String(row[colMap.name] || '').trim();
        if (!name || normText(name).startsWith('tổng')) continue;
        const startISO = parseExcelDateCell(row[colMap.start]);
        if (!startISO) continue;
        let endISO = colMap.end >= 0 ? parseExcelDateCell(row[colMap.end]) : null;
        if (!endISO || endISO < startISO) endISO = startISO;

        let loc = colMap.loc >= 0 ? String(row[colMap.loc] || '').trim() : 'Hà Nội';
        if (!loc) loc = 'Trực tuyến / E-learning';
        if (!locSet.has(loc)) {
          locSet.add(loc);
          newLocations.push({
            id: loc,
            short: loc.slice(0, 4).toUpperCase(),
            region: loc.toLowerCase().includes('trực tuyến') ? 'Trực tuyến' : 'Bổ sung',
            isOnline: loc.toLowerCase().includes('trực tuyến'),
          });
        }

        const progCode =
          colMap.progCode >= 0 && row[colMap.progCode]
            ? String(row[colMap.progCode]).trim()
            : matchCodeFromDict(name, programCodes);
        seqCounter[progCode] = (seqCounter[progCode] || 0) + 1;
        const code =
          colMap.code >= 0 && row[colMap.code]
            ? String(row[colMap.code]).trim()
            : `${progCode}/27-${String(seqCounter[progCode]).padStart(2, '0')}`;

        const rawGroup = colMap.group >= 0 ? String(row[colMap.group] || '').trim() : 'A';
        const group = ['A', 'B', 'C', 'D', 'Tổng hợp'].includes(rawGroup) ? rawGroup : 'A';
        const dDays = diffDaysInclusive(startISO, endISO);

        parsedClasses.push({
          id: `UP-${Date.now()}-${parsedClasses.length + 1}`,
          code,
          programCode: progCode,
          programName: name,
          section: colMap.section >= 0 ? String(row[colMap.section] || '').trim() : '',
          sectionTitle: '',
          hp: colMap.hp >= 0 ? String(row[colMap.hp] || '').trim() : '',
          group,
          audience: colMap.audience >= 0 ? String(row[colMap.audience] || '').trim() : '',
          content: '',
          durationLabel: colMap.dur >= 0 && row[colMap.dur] ? String(row[colMap.dur]).trim() : `${dDays} ngày`,
          durationDays: dDays,
          mode: colMap.mode >= 0 && row[colMap.mode] ? String(row[colMap.mode]).trim() : 'Trực tiếp',
          learners: colMap.learners >= 0 ? Number(row[colMap.learners]) || 0 : 0,
          assignedTeam:
            colMap.team >= 0 && row[colMap.team]
              ? String(row[colMap.team]).trim()
              : '100% Giảng viên Agribank',
          location: loc,
          startDate: startISO,
          endDate: endISO,
          plannedMonth: getMonthFromISO(startISO),
          lecturer: colMap.lecturer >= 0 ? String(row[colMap.lecturer] || '').trim() : '',
          note: colMap.note >= 0 ? String(row[colMap.note] || '').trim() : '',
          original: {
            location: loc,
            startDate: startISO,
            endDate: endISO,
            durationDays: dDays,
            code,
          },
        });
      }

      if (parsedClasses.length > 0) {
        return {
          format: 'flat-schedule',
          sheetName,
          classes: parsedClasses,
          locations: newLocations,
        };
      }
    }
  }

  // Format B: Multi-sheet KH2027 workbook (Địa điểm + TG mới / BẢNG THOI GIAN)
  const tgSheetName = wb.SheetNames.find((n) => normText(n).includes('tg mới') || normText(n).includes('thoi gian'));
  const ddSheetName = wb.SheetNames.find((n) => normText(n).includes('10.11') || normText(n).includes('địa điểm'));
  if (tgSheetName) {
    const wsTg = wb.Sheets[tgSheetName];
    const tgRows = XLSX.utils.sheet_to_json(wsTg, { header: 1, defval: '' });
    const parsedClasses = [];
    const seqMap = {};
    // Find row with T1..T10
    let monthHeaderRow = tgRows.findIndex((r) => r.some((c) => String(c).trim() === 'T1') && r.some((c) => String(c).trim() === 'T6'));
    if (monthHeaderRow < 0) monthHeaderRow = 1;
    const t1Col = tgRows[monthHeaderRow].findIndex((c) => String(c).trim() === 'T1');
    const nameCol = 1;

    // Optional location lookup from ddSheetName
    const locLookup = new Map();
    if (ddSheetName) {
      const ddRows = XLSX.utils.sheet_to_json(wb.Sheets[ddSheetName], { header: 1, defval: '' });
      const hdrIdx = ddRows.findIndex((r) => r.some((c) => normText(c).includes('tên chương trình')));
      if (hdrIdx >= 0) {
        const hdr = ddRows[hdrIdx].map((c) => String(c || '').trim());
        const cName = hdr.findIndex((c) => normText(c).includes('tên chương trình'));
        const cGrp = hdr.findIndex((c) => normText(c).includes('phân nhóm'));
        const cDur = hdr.findIndex((c) => normText(c).includes('thời lượng'));
        const cMode = hdr.findIndex((c) => normText(c).includes('hình thức'));
        const locColIdxs = [];
        hdr.forEach((h, i) => {
          const matchedLoc = existingLocations.find((l) => !l.isOnline && normText(l.id) === normText(h));
          if (matchedLoc && i >= 12) locColIdxs.push({ idx: i, loc: matchedLoc.id });
        });
        for (let r = hdrIdx + 1; r < ddRows.length; r++) {
          const nm = String(ddRows[r][cName] || '').trim();
          if (!nm) continue;
          const slots = [];
          for (const lc of locColIdxs) {
            const cnt = Number(ddRows[r][lc.idx]) || 0;
            for (let k = 0; k < cnt; k++) slots.push(lc.loc);
          }
          const key = normText(nm);
          const prev = locLookup.get(key) || { slots: [], group: 'A', dur: '2 ngày', mode: 'Trực tiếp' };
          prev.slots.push(...slots);
          if (cGrp >= 0 && ddRows[r][cGrp]) prev.group = String(ddRows[r][cGrp]).trim();
          if (cDur >= 0 && ddRows[r][cDur]) prev.dur = String(ddRows[r][cDur]).trim();
          if (cMode >= 0 && ddRows[r][cMode]) prev.mode = String(ddRows[r][cMode]).trim();
          locLookup.set(key, prev);
        }
      }
    }

    for (let r = monthHeaderRow + 1; r < tgRows.length; r++) {
      const row = tgRows[r];
      const name = String(row[nameCol] || '').trim();
      if (!name || normText(name).startsWith('tổng') || /^[IVX]+$/.test(String(row[0] || '').trim())) continue;
      const months = [];
      for (let m = 1; m <= 12; m++) {
        const v = Number(row[t1Col + m - 1]) || 0;
        for (let k = 0; k < v; k++) months.push(m);
      }
      if (months.length === 0) continue;

      const meta = locLookup.get(normText(name)) || { slots: [], group: 'A', dur: '2 ngày', mode: 'Trực tiếp' };
      const progCode = matchCodeFromDict(name, programCodes);
      const durMatch = String(meta.dur).match(/(\d+)/);
      const dDays = Math.max(1, Math.min(5, durMatch ? Number(durMatch[1]) : 2));

      months.forEach((m, idx) => {
        seqMap[progCode] = (seqMap[progCode] || 0) + 1;
        const code = `${progCode}/27-${String(seqMap[progCode]).padStart(2, '0')}`;
        const loc = meta.slots[idx] || (meta.slots.length > 0 ? meta.slots[meta.slots.length - 1] : 'Trực tuyến / E-learning');
        const startDay = Math.min(25, 3 + (idx % 4) * 6);
        const startISO = `2027-${String(m).padStart(2, '0')}-${String(startDay).padStart(2, '0')}`;
        const endDateObj = new Date(Date.UTC(2027, m - 1, startDay + dDays - 1));
        const endISO = toISO(endDateObj);
        parsedClasses.push({
          id: `KH-${Date.now()}-${parsedClasses.length + 1}`,
          code,
          programCode: progCode,
          programName: name,
          section: '',
          sectionTitle: '',
          hp: '',
          group: ['A', 'B', 'C', 'D', 'Tổng hợp'].includes(meta.group) ? meta.group : 'A',
          audience: '',
          content: '',
          durationLabel: meta.dur,
          durationDays: dDays,
          mode: meta.mode,
          learners: 0,
          location: loc,
          startDate: startISO,
          endDate: endISO,
          plannedMonth: m,
          lecturer: '',
          note: '',
          original: { location: loc, startDate: startISO, endDate: endISO, durationDays: dDays, code },
        });
      });
    }

    if (parsedClasses.length > 0) {
      return {
        format: 'kh2027-matrix',
        sheetName: tgSheetName,
        classes: parsedClasses,
        locations: existingLocations,
      };
    }
  }

  throw new Error(
    'Không nhận diện được cấu trúc file Excel. Vui lòng chọn file có cột "Tên chương trình" + "Ngày bắt đầu" (hoặc file xuất từ hệ thống / file KH2027).'
  );
}
