import { parseExcelRow, countRows } from './tsv.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function loadJSON(path) {
  const res = await fetch(chrome.runtime.getURL(path));
  return res.json();
}

// mappings/index.json: [{ file, match }] — match là regex so với URL tab
async function pickMapping(url) {
  const index = await loadJSON('mappings/index.json');
  for (const m of index) {
    if (new RegExp(m.match).test(url)) return loadJSON(`mappings/${m.file}`);
  }
  return null;
}

async function main() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const mapping = tab?.url ? await pickMapping(tab.url) : null;
  if (!mapping) {
    $('mapping').innerHTML = '<span class="err">Không có mapping cho trang này.</span> Thêm vào mappings/index.json.';
    return;
  }
  $('mapping').textContent = `Thủ tục: ${mapping.name}`;

  let text = '';
  try {
    text = await navigator.clipboard.readText();
  } catch (e) {
    $('clip').innerHTML = `<p class="err">Không đọc được clipboard: ${esc(e.message)}</p>`;
    return;
  }
  const values = parseExcelRow(text);
  if (!text.trim()) {
    $('clip').innerHTML = '<p class="warn">Clipboard trống. Chọn 1 dòng trong Excel rồi Ctrl+C.</p>';
    return;
  }

  const fields = mapping.fields;
  const notes = [];
  if (countRows(text) > 1) notes.push('Clipboard có nhiều dòng — chỉ dùng dòng đầu.');
  if (values.length !== fields.length)
    notes.push(`Số cột copy (${values.length}) khác mapping (${fields.length}). Kiểm tra lại có copy đủ/đúng cột.`);

  $('clip').innerHTML =
    notes.map((n) => `<p class="warn">⚠️ ${esc(n)}</p>`).join('') +
    '<table>' +
    fields
      .map((f, i) => (f.type === 'skip' ? '' : `<tr><td>${esc(f.col)}</td><td>${esc(values[i] ?? '')}</td></tr>`))
      .join('') +
    '</table>';

  const btn = $('fill');
  btn.disabled = false;
  btn.onclick = async () => {
    btn.disabled = true;
    btn.textContent = 'Đang fill...';
    try {
      const target = { tabId: tab.id, allFrames: true };
      await chrome.scripting.executeScript({ target, files: ['src/filler.js'] });
      const results = await chrome.scripting.executeScript({
        target,
        func: (v, m) => window.__dvcFill(v, m),
        args: [values, mapping],
      });
      // chọn frame fill được nhiều ô nhất (form có thể nằm trong iframe)
      const best = results
        .map((r) => r.result || [])
        .sort((a, b) => b.filter((x) => x.status === 'ok').length - a.filter((x) => x.status === 'ok').length)[0] || [];
      renderReport(best);
    } catch (e) {
      $('result').innerHTML = `<p class="err">Lỗi: ${esc(e.message)}</p>`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Fill lại';
    }
  };
}

const LABEL = { ok: '✅', empty: '— trống', notfound: '❌ không thấy ô', novalue: '❌ không có lựa chọn khớp', error: '❌ lỗi' };

function renderReport(report) {
  const ok = report.filter((r) => r.status === 'ok').length;
  const bad = report.filter((r) => !['ok', 'empty'].includes(r.status));
  $('result').innerHTML =
    `<p><b>${ok}</b> ô đã fill${bad.length ? `, <span class="err">${bad.length} lỗi</span>` : ''}.</p>` +
    (bad.length
      ? '<table>' + bad.map((r) => `<tr><td>${esc(r.col)}</td><td class="s-${r.status}">${LABEL[r.status]}${r.error ? ' ' + esc(r.error) : ''}</td></tr>`).join('') + '</table>'
      : '');
}

main();
