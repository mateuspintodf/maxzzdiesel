/* Maxzz date picker: replaces the browser's own calendar on every <input type="date"> and <input type="datetime-local">.
   The field stays a real date input (same value, same input/change events), only the pop-up is ours. */
(function () {
  'use strict';
  var MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  var pop = null, cur = null, view = null;
  var css = 'input[type=date]::-webkit-calendar-picker-indicator,input[type=datetime-local]::-webkit-calendar-picker-indicator{display:none!important}' +
    'input[type=date],input[type=datetime-local]{cursor:pointer;padding-right:36px!important;background-repeat:no-repeat!important;background-position:right 12px center!important;background-size:16px 16px!important;' +
    'background-image:url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%236b7280\' stroke-width=\'1.8\' stroke-linecap=\'round\' stroke-linejoin=\'round\'><rect x=\'3\' y=\'4\' width=\'18\' height=\'18\' rx=\'3\'/><path d=\'M16 2v4M8 2v4M3 10h18\'/></svg>")!important}' +
    '.mxdp{position:fixed;z-index:10000;width:292px;background:#fff;border-radius:20px;box-shadow:0 18px 50px rgba(22,25,29,.22),0 0 0 1px rgba(22,25,29,.06);padding:16px;font:inherit;color:#16191d;animation:mxdp .14s ease-out}' +
    '@keyframes mxdp{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}' +
    '.mxdp-h{display:flex;align-items:center;gap:4px;margin-bottom:10px}.mxdp-h b{flex:1;font-size:15px;font-weight:600;letter-spacing:-.01em;padding-left:6px}' +
    '.mxdp-n{width:32px;height:32px;border:0;border-radius:50%;background:transparent;color:#16191d;cursor:pointer;display:flex;align-items:center;justify-content:center}.mxdp-n:hover{background:#f1f2f4}' +
    '.mxdp-g{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}.mxdp-w{font-size:11.5px;font-weight:500;color:#9aa1ab;text-align:center;padding:4px 0 6px}' +
    '.mxdp-d{width:36px;height:36px;justify-self:center;padding:0;border:0;border-radius:50%;background:transparent;font:inherit;font-size:13.5px;color:#16191d;cursor:pointer}.mxdp-d:hover{background:#f1f2f4}' +
    '.mxdp-d.o{color:#c3c8cf}.mxdp-d.t{box-shadow:inset 0 0 0 1.5px #f08a24;font-weight:600}.mxdp-d.s,.mxdp-d.s:hover{background:#16191d;color:#fff;font-weight:600;box-shadow:none}' +
    '.mxdp-d:disabled{color:#dfe2e6;cursor:default;background:transparent}.mxdp-d:focus-visible,.mxdp-n:focus-visible,.mxdp-f button:focus-visible{outline:2px solid #f08a24;outline-offset:1px}' +
    '.mxdp-t{display:flex;align-items:center;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid #eef0f2;font-size:13px;color:#6b7280}.mxdp-t span{flex:1}.mxdp-t select{font:inherit;font-size:13.5px;color:#16191d;border:1px solid #dfe2e6;border-radius:999px;padding:6px 10px;background:#fff;cursor:pointer}' +
    '.mxdp-f button.go{background:#16191d;color:#fff}.mxdp-f button.go:hover{background:#000;color:#fff}.mxdp-f i{flex:1}' +
    '.mxdp-f{display:flex;justify-content:space-between;margin-top:10px;padding-top:10px;border-top:1px solid #eef0f2}' +
    '.mxdp-f button{border:0;background:transparent;font:inherit;font-size:13px;font-weight:500;color:#6b7280;cursor:pointer;padding:6px 10px;border-radius:999px}.mxdp-f button:hover{background:#f1f2f4;color:#16191d}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function parse(v) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function chev(l) { return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (l ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6') + '"/></svg>'; }

  function close() { if (pop) { pop.remove(); pop = null; } cur = null; }
  function place() {
    if (!pop || !cur || !document.body.contains(cur)) return close();
    var r = cur.getBoundingClientRect(), w = 292, h = pop.offsetHeight || 360, x = Math.min(Math.max(8, r.left), window.innerWidth - w - 8), y = r.bottom + 8;
    if (y + h > window.innerHeight - 8 && r.top - h - 8 > 8) y = r.top - h - 8;
    pop.style.left = x + 'px'; pop.style.top = Math.max(8, y) + 'px';
  }
  function render() {
    var dt = cur.type === 'datetime-local', sel = String(cur.value || '').slice(0, 10), tm = /T(\d{2}):(\d{2})/.exec(cur.value || '') || [0, '09', '00'], today = iso(new Date()), y = view.getFullYear(), m = view.getMonth(), first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay()), mn = cur.min || '', mx = cur.max || '', h, i, d, k;
    h = '<div class="mxdp-h"><b>' + MN[m] + ' ' + y + '</b><button type="button" class="mxdp-n" data-dp="-1" aria-label="Previous month">' + chev(1) + '</button><button type="button" class="mxdp-n" data-dp="1" aria-label="Next month">' + chev(0) + '</button></div><div class="mxdp-g">';
    for (i = 0; i < 7; i++) h += '<span class="mxdp-w">' + WD[i] + '</span>';
    for (i = 0; i < 42; i++) { d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i); k = iso(d);
      h += '<button type="button" class="mxdp-d' + (d.getMonth() !== m ? ' o' : '') + (k === today ? ' t' : '') + (k === sel ? ' s' : '') + '" data-day="' + k + '"' + ((mn && k < mn) || (mx && k > mx) ? ' disabled' : '') + '>' + d.getDate() + '</button>'; }
    h += '</div>';
    if (dt) { h += '<div class="mxdp-t"><span>Time</span><select data-tp="h" aria-label="Hour">'; for (i = 0; i < 24; i++) h += '<option value="' + ('0' + i).slice(-2) + '"' + (+tm[1] === i ? ' selected' : '') + '>' + (i % 12 || 12) + ' ' + (i < 12 ? 'AM' : 'PM') + '</option>';
      h += '</select><select data-tp="m" aria-label="Minute">'; for (i = 0; i < 60; i++) if (i % 5 === 0 || i === +tm[2]) h += '<option value="' + ('0' + i).slice(-2) + '"' + (+tm[2] === i ? ' selected' : '') + '>:' + ('0' + i).slice(-2) + '</option>'; h += '</select></div>'; }
    h += '<div class="mxdp-f"><button type="button" data-dp="clear">Clear</button>' + (dt ? '<i></i><button type="button" class="go" data-dp="done">Done</button>' : '<button type="button" data-dp="today">Today</button>') + '</div>';
    pop.innerHTML = h; place();
  }
  function tval() { var a = pop && pop.querySelector('[data-tp=h]'), b = pop && pop.querySelector('[data-tp=m]'); return a && b ? a.value + ':' + b.value : '09:00'; }
  function set(v, keep) {
    var el = cur; if (!keep) close(); if (!el || el.value === v) return;
    var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    if (keep && pop) { if (document.body.contains(el)) { cur = el; render(); } else close(); }
  }
  function open(el) {
    if (el.disabled || el.readOnly) return; if (cur === el && pop) return;
    close(); cur = el; var d = parse(String(el.value || '').slice(0, 10)) || new Date(); view = new Date(d.getFullYear(), d.getMonth(), 1);
    pop = document.createElement('div'); pop.className = 'mxdp'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Choose a date');
    pop.addEventListener('mousedown', function (e) { if (e.target.tagName !== 'SELECT' && e.target.tagName !== 'OPTION') e.preventDefault(); });
    pop.addEventListener('change', function (e) { if (e.target.dataset && e.target.dataset.tp) { e.stopPropagation(); var d0 = String(cur.value || '').slice(0, 10) || iso(new Date()); set(d0 + 'T' + tval(), true); } });
    pop.addEventListener('click', function (e) { var t = e.target.closest('button'); if (!t || t.disabled) return; e.stopPropagation();
      if (t.dataset.dp === 'done') return close();
      if (t.dataset.day) return cur.type === 'datetime-local' ? set(t.dataset.day + 'T' + tval(), true) : set(t.dataset.day);
      if (t.dataset.dp === 'clear') return set('');
      if (t.dataset.dp === 'today') return set(iso(new Date()));
      view = new Date(view.getFullYear(), view.getMonth() + (+t.dataset.dp), 1); render(); });
    document.body.appendChild(pop); render();
  }
  function isDate(t) { return t && t.tagName === 'INPUT' && (t.type === 'date' || t.type === 'datetime-local'); }
  // click opens ours and keeps the browser's own calendar shut (Safari and Firefox open theirs on click)
  document.addEventListener('click', function (e) { if (isDate(e.target)) { e.preventDefault(); open(e.target); } else if (pop && !pop.contains(e.target)) close(); }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && pop) { e.stopPropagation(); close(); return; }
    if (isDate(e.target) && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')) { if (e.key !== 'Enter' || !pop) { e.preventDefault(); open(e.target); } }
    if (e.key === 'Tab' && pop) close();
  }, true);
  window.addEventListener('resize', close);
  document.addEventListener('scroll', function (e) { if (pop && !(e.target && e.target.nodeType === 1 && pop.contains(e.target))) place(); }, true);
})();
