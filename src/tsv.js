// Parse 1 dòng copy từ Excel (TSV). Excel bọc ô có xuống dòng/tab/ngoặc kép trong "..." và nhân đôi ".
export function parseExcelRow(text) {
  const s = String(text ?? '').replace(/^﻿/, '');
  const cells = [];
  let cur = '';
  let i = 0;
  let inQuote = false;
  while (i < s.length) {
    const ch = s[i];
    if (inQuote) {
      if (ch === '"' && s[i + 1] === '"') { cur += '"'; i += 2; continue; }
      if (ch === '"') { inQuote = false; i++; continue; }
      cur += ch; i++; continue;
    }
    if (ch === '"' && cur === '') { inQuote = true; i++; continue; }
    if (ch === '\t') { cells.push(cur); cur = ''; i++; continue; }
    if (ch === '\r' || ch === '\n') break; // chỉ lấy dòng đầu tiên
    cur += ch; i++;
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

export function countRows(text) {
  return String(text ?? '').split(/\r?\n/).filter((l) => l.trim()).length;
}
