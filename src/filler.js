// Inject vào trang (mọi frame). Expose window.__dvcFill(values, mapping).
// Không có dependency, chạy được cả trong test page thường.
(() => {
  if (window.__dvcFill) return;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // So sánh chuỗi tiếng Việt: bỏ dấu, lowercase, gộp khoảng trắng.
  const norm = (s) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[:*]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  // Bỏ tiền tố hành chính để "TP. Hồ Chí Minh" khớp "Thành phố Hồ Chí Minh".
  const stripAdminPrefix = (s) =>
    norm(s).replace(/^(thanh pho|tp\.?|tinh|phuong|xa|dac khu|thi tran)\s+/, '');

  async function waitFor(fn, timeout = 5000, interval = 150) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(interval);
    }
    return null;
  }

  const isVisible = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));

  // ---------- Tìm ô ----------
  const FIELD_SEL = 'input:not([type=hidden]), select, textarea';

  function findByLabel(text) {
    const target = norm(text);
    const candidates = document.querySelectorAll('label, .control-label, .form-label, span, div, td, th');
    for (const el of candidates) {
      // chỉ xét node có text "của chính nó" ngắn, tránh div bọc cả form
      const own = norm(el.textContent);
      if (!own || own.length > target.length + 15) continue;
      if (own !== target && !own.startsWith(target)) continue;
      if (el.htmlFor) {
        const f = document.getElementById(el.htmlFor);
        if (f) return f;
      }
      const inside = el.querySelector(FIELD_SEL);
      if (inside) return inside;
      // đi lên tối đa 4 cấp, tìm ô gần nhất phía sau label
      let p = el.parentElement;
      for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
        const fields = [...p.querySelectorAll(FIELD_SEL)].filter(isVisible);
        const after = fields.find((f) => el.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING);
        if (after) return after;
      }
    }
    return null;
  }

  function findField(find = {}) {
    if (find.selector) return document.querySelector(find.selector);
    if (find.id) return document.getElementById(find.id);
    if (find.name) return document.querySelector(`[name="${CSS.escape(find.name)}"]`);
    if (find.formcontrolname)
      return document.querySelector(`[formcontrolname="${CSS.escape(find.formcontrolname)}"]`);
    if (find.label) return findByLabel(find.label);
    return null;
  }

  // ---------- Set giá trị kiểu framework-friendly ----------
  function setNativeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, value);
  }

  function fire(el, ...types) {
    for (const t of types) el.dispatchEvent(new Event(t, { bubbles: true }));
  }

  function fillText(el, value) {
    el.focus();
    setNativeValue(el, value);
    fire(el, 'input', 'change');
    el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    el.blur();
    fire(el, 'blur');
    return true;
  }

  async function fillSelect(el, value, field) {
    const want = stripAdminPrefix(value);
    const pick = () =>
      [...el.options].find((o) => stripAdminPrefix(o.text) === want || norm(o.value) === norm(value)) ||
      (field.fuzzy !== false && [...el.options].find((o) => o.value && stripAdminPrefix(o.text).includes(want)));
    // danh sách có thể đang load (tỉnh → xã)
    const opt = await waitFor(pick, field.timeout ?? 5000);
    if (!opt) return false;
    el.focus();
    setNativeValue(el, opt.value);
    fire(el, 'input', 'change');
    el.blur();
    return true;
  }

  function fillRadio(name, value) {
    const want = norm(value);
    const radios = [...document.querySelectorAll(`input[type=radio][name="${CSS.escape(name)}"]`)];
    const hit = radios.find((r) => {
      const lbl = (r.id && document.querySelector(`label[for="${CSS.escape(r.id)}"]`)) || r.closest('label');
      return norm(r.value) === want || (lbl && norm(lbl.textContent) === want);
    });
    if (!hit) return false;
    hit.click();
    return true;
  }

  function fillCheckbox(el, value) {
    const on = ['x', '1', 'co', 'true', 'yes', 'v'].includes(norm(value));
    if (el.checked !== on) el.click();
    return true;
  }

  // Dropdown tự dựng (ng-select, select2, antd...): click mở, gõ tìm, click option.
  async function fillCombobox(el, value, field) {
    const c = field.combobox || {};
    const trigger = (c.trigger && el.closest(c.container || '*')?.querySelector(c.trigger)) || el;
    trigger.click();
    trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await sleep(200);
    const search = c.search ? await waitFor(() => document.querySelector(c.search), 2000) : null;
    if (search) fillText(search, value);
    const want = stripAdminPrefix(value);
    const optionSel = c.option || '[role=option], .select2-results__option, .ng-option, li';
    const opt = await waitFor(
      () => [...document.querySelectorAll(optionSel)].filter(isVisible).find((o) => stripAdminPrefix(o.textContent) === want),
      field.timeout ?? 5000
    );
    if (!opt) return false;
    opt.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    opt.click();
    return true;
  }

  function mark(el, ok) {
    if (!el) return;
    el.style.outline = ok ? '2px solid #16a34a' : '2px solid #dc2626';
    el.style.outlineOffset = '1px';
  }

  // ---------- Main ----------
  // values: mảng giá trị theo thứ tự cột Excel
  // mapping.fields[i] ứng với cột thứ i (cố định thứ tự)
  window.__dvcFill = async function (values, mapping) {
    const report = [];
    const fields = mapping.fields || [];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      const col = f.col || `Cột ${i + 1}`;
      const value = (values[i] ?? '').trim();
      if (f.type === 'skip') continue;
      if (!value) { report.push({ col, status: 'empty' }); continue; }

      try {
        if (f.type === 'radio') {
          const ok = fillRadio(f.find?.name, value);
          report.push({ col, status: ok ? 'ok' : 'notfound' });
          continue;
        }
        const el = f.waitField
          ? await waitFor(() => findField(f.find), f.timeout ?? 5000)
          : findField(f.find);
        if (!el) { report.push({ col, status: 'notfound' }); continue; }

        let ok = false;
        switch (f.type || 'text') {
          case 'select': ok = await fillSelect(el, value, f); break;
          case 'checkbox': ok = fillCheckbox(el, value); break;
          case 'combobox': ok = await fillCombobox(el, value, f); break;
          default: ok = fillText(el, value); // text, date, number, textarea
        }
        mark(el, ok);
        report.push({ col, status: ok ? 'ok' : 'novalue', value });
        if (f.delayAfter) await sleep(f.delayAfter);
      } catch (e) {
        report.push({ col, status: 'error', error: String(e) });
      }
    }
    return report;
  };

  // export cho test
  window.__dvcUtils = { norm, stripAdminPrefix, findField };
})();
