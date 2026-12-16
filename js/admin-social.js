/* Marketing > Social media: the publishing agenda week by week. Click a piece to see it as it will look on the feed,
   approve it or ask for a change. Every decision stays in the piece's log; approved pieces go to the publishing queue.
   Lives beside admin.html and uses its helpers through window.MXA (state, api, draw, small HTML helpers). */
(function () {
  var A = window.MXA; if (!A) return;
  var S = A.S, esc = A.esc, n0 = A.n0, app = document.getElementById('app'), SPN = '<i class="spn"></i>';
  var NET = { ig: 'Instagram', fb: 'Facebook', li: 'LinkedIn' }, ST = { aguardando: ['Waiting for approval', 'wait'], aprovado: ['Approved', 'ok'], ajuste: ['Change requested', 'adj'] };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var LOGT = { approve: 'Approved the piece', adjust: 'Asked for a change', reset: 'Sent it back to waiting', edit: 'Edited the text or the date', upload: 'Replaced a picture', comment: '' };
  function M() { if (!S.soc) S.soc = { list: null, open: null, net: 'ig', f: 'todo', tab: 'agenda', mode: null, note: '', msg: '', ed: null, busy: false, i: 0, more: false, qs: 'date', qd: 1 }; return S.soc; }
  function ico(d, s) { return '<svg viewBox="0 0 24 24" width="' + (s || 24) + '" height="' + (s || 24) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; }
  var IC = { heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.600-7 10-7 10z', chat: 'M20 11.500a8 8 0 0 1-11.800 7L4 20l1.400-4A8 8 0 1 1 20 11.500z', send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z', mark: 'M6 3h12v18l-6-4-6 4z', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', x: 'M6 6l12 12M18 6L6 18' };
  var css = document.createElement('style');
  css.textContent = '.so-wk{margin:0 0 18px}.so-wh{display:flex;align-items:baseline;gap:10px;padding:14px 16px 0}.so-wh b{font-size:15px}.so-wh span{font-size:12.5px;color:#6b7178}' +
    '.so-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px;padding:12px 16px 16px;align-items:stretch}.so-c{display:flex;flex-direction:column;background:#fff;border:1px solid #e3e6ea;border-radius:16px;overflow:hidden;cursor:pointer;text-align:left;padding:0;font:inherit;color:inherit;transition:box-shadow .2s,transform .2s}.so-c:hover{box-shadow:0 10px 26px rgba(29,33,38,.12);transform:translateY(-2px)}' +
    '.so-ph{position:relative;aspect-ratio:3/4;background:#eef0f2}.so-ph img{display:block;width:100%;height:100%;object-fit:cover}.so-n{position:absolute;right:8px;top:8px;background:rgba(29,33,38,.78);color:#fff;border-radius:999px;font-size:11px;font-weight:600;padding:2px 8px}.so-dy{position:absolute;left:8px;bottom:8px;box-shadow:0 2px 8px rgba(0,0,0,.25);background:#fff;color:#16191d;border-radius:10px;font-size:11px;font-weight:700;padding:4px 8px;line-height:1.15;text-align:center}.so-dy b{display:block;font-size:16px}' +
    '.so-b{padding:12px 14px 14px;display:flex;flex-direction:column;gap:6px}.so-d{font-size:12px;color:#6b7178}.so-d b{color:#16191d;font-weight:600}.so-s{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:#9a4b00}.so-s i{width:8px;height:8px;border-radius:50%;background:#fc771d;flex:none}.so-s.so-kok{color:#136c33}.so-s.so-kok i{background:#1f9d4d}.so-s.so-kadj{color:#b71f2b}.so-s.so-kadj i{background:#d32a37}.so-t{font-weight:600;font-size:14px;line-height:1.3;min-height:2.6em;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.so-c{height:100%}.so-b{flex:1}.so-b .so-pl{margin-top:auto}' +
    '.so-st{display:inline-block;align-self:flex-start;font-size:12px;font-weight:600;border-radius:999px;padding:3px 10px;background:#fff4e5;color:#9a4b00}.so-st.ok{background:#eaf6ee;color:#136c33}.so-st.adj{background:#fdecee;color:#b71f2b}.so-st.q{background:#e8e8f6;color:#1e1e87}.so-pl{display:flex;gap:6px;flex-wrap:wrap}' +
    '.so-ov{position:fixed;inset:0;z-index:900;background:rgba(18,20,23,.62);display:flex;align-items:flex-start;justify-content:center;padding:28px 16px;overflow:auto;animation:sofade .16s ease-out}@keyframes sofade{from{opacity:0}to{opacity:1}}' +
    '.so-md{position:relative;width:min(1240px,100%);background:#f4f5f7;border-radius:22px;display:grid;grid-template-columns:minmax(0,546px) minmax(0,1fr);gap:20px;padding:20px;box-shadow:0 30px 80px rgba(0,0,0,.35)}@media(max-width:900px){.so-md{grid-template-columns:1fr}}' +
    '.so-x{position:absolute;right:14px;top:14px;width:36px;height:36px;border-radius:50%;border:0;background:#fff;color:#16191d;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2}.so-x:hover{background:#e9ebee}' +
    '.so-ig{background:#fff;border:1px solid #dbdde1;border-radius:14px;overflow:hidden;color:#16191d}.so-igh{display:flex;align-items:center;gap:10px;padding:10px 12px}.so-av{width:34px;height:34px;border-radius:50%;background:#d32a37;color:#fff;font-weight:800;font-size:15px;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px #fff,0 0 0 3.5px #fc771d}.so-igh b{display:block;font-size:13.5px;line-height:1.2}.so-igh small{display:block;font-size:11.5px;color:#6b7178}' +
    '.so-im{position:relative;aspect-ratio:3/4;background:#16191d;overflow:hidden}.so-tr{display:flex;height:100%;transition:transform .4s cubic-bezier(.22,.8,.24,1)}.so-tr img{display:block;flex:none;width:100%;height:100%;object-fit:cover}.so-ar{position:absolute;top:50%;margin-top:-17px;width:34px;height:34px;border-radius:50%;border:0;background:rgba(255,255,255,.92);color:#16191d;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.25)}.so-ar.l{left:10px}.so-ar.r{right:10px}.so-ct{position:absolute;right:10px;top:10px;background:rgba(18,20,23,.7);color:#fff;font-size:12px;font-weight:600;border-radius:999px;padding:3px 9px}' +
    '.so-ac{display:flex;align-items:center;gap:14px;padding:10px 12px 4px}.so-ac .sp{flex:1}.so-dots{display:flex;gap:4px;justify-content:center;flex:1}.so-dots i{width:6px;height:6px;border-radius:50%;background:#c9ced3}.so-dots i.on{background:#3897f0}' +
    '.so-cp{padding:4px 12px 14px;font-size:13.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word}.so-cp b{font-weight:700}.so-cp .h{color:#00376b}.so-cp button{border:0;background:none;color:#6b7178;font:inherit;cursor:pointer;padding:0}.so-cp time{display:block;margin-top:8px;font-size:11px;color:#8a9097;text-transform:uppercase;letter-spacing:.02em}' +
    '.so-pic{display:flex;gap:8px;align-items:center;justify-content:space-between;margin:10px 2px 0;font-size:12.5px;color:#6b7178}' +
    '.so-sd{display:flex;flex-direction:column;gap:14px;min-width:0;padding-right:4px}.so-sd h3{margin:0;font-size:19px;line-height:1.25;padding-right:44px}.so-pn{background:#fff;border-radius:16px;padding:16px}.so-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}' +
    '.so-ta{width:100%;box-sizing:border-box;border:1px solid #c9ced3;border-radius:12px;padding:10px 12px;font:inherit;font-size:14px;line-height:1.5;resize:vertical;background:#fff}.so-f{display:flex;flex-direction:column;gap:5px;margin:0 0 12px}.so-f>span{font-size:12.5px;font-weight:600;color:#3e444b}.so-f input{border:1px solid #c9ced3;border-radius:10px;padding:9px 12px;font:inherit}.so-note{font-size:13px;line-height:1.5;color:#6b7178;margin:8px 0 0}.so-box{padding:12px 14px;border-radius:12px;background:#fdecee;color:#7a1620;font-size:13.5px;line-height:1.5}' +
    '.so-lg{display:flex;flex-direction:column;gap:10px;max-height:300px;overflow:auto;margin:0 0 12px}.so-m{align-self:flex-start;max-width:88%;background:#f1f2f4;border-radius:14px 14px 14px 4px;padding:8px 12px;font-size:13.5px;line-height:1.45}.so-m.me{align-self:flex-end;background:#16191d;color:#fff;border-radius:14px 14px 4px 14px}.so-m.ok{background:#eaf6ee;color:#0f5a2a}.so-m.adj{background:#fdecee;color:#7a1620}.so-m small{display:block;font-size:11px;opacity:.7;margin-bottom:2px}.so-m p{margin:0;white-space:pre-wrap}.so-em{font-size:13px;color:#8a9097;margin:0 0 12px}' +
    '.so-plan{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px;padding:16px}.so-pn2{background:#f6f7f8;border-radius:16px;padding:16px}.so-pn2.w{grid-column:1/-1}.so-pn2>b{display:block;font-size:15px;margin:0 0 8px}.so-ln{display:grid;grid-template-columns:120px 1fr;gap:12px;padding:9px 0;border-top:1px solid #e3e6ea;font-size:13.5px;line-height:1.45}.so-ln span{font-weight:600;color:#3e444b}.so-ln.l{grid-template-columns:220px 1fr}@media(max-width:700px){.so-ln,.so-ln.l{grid-template-columns:1fr;gap:2px}}.so-ln p{margin:0}.so-br{display:grid;grid-template-columns:150px 1fr 28px;gap:10px;align-items:center;font-size:13px;padding:5px 0}.so-br i{height:8px;border-radius:999px;background:#e3e6ea;display:block;overflow:hidden}.so-br u{display:block;height:100%;background:#16191d;border-radius:999px}.so-br em{font-style:normal;font-weight:600;text-align:right}.so-q{width:100%;border-collapse:collapse}.so-q th{font-size:12px;text-align:left;color:#6b7178;font-weight:600;padding:10px 12px;border-bottom:1px solid #e3e6ea;cursor:pointer;user-select:none;white-space:nowrap}.so-q th:hover{color:#16191d}.so-q td{padding:10px 12px;border-bottom:1px solid #eef0f2;font-size:13.5px;vertical-align:middle}.so-q tr.r{cursor:pointer}.so-q tr.r:hover td{background:#fafbfc}.so-q img{width:42px;height:56px;object-fit:cover;border-radius:8px;display:block;background:#eef0f2}';
  document.head.appendChild(css);

  function load() { A.api('social-list').then(function (r) { if (r._status === 200) { M().list = r; S.tabErr = null; VER = {}; (r.pieces || []).forEach(function (p) { (p.imgs || []).forEach(function (f) { VER[f] = p.v || ''; }); }); } else { S.tabErr = r.error || 'Could not load the pieces.'; } A.draw(); }); }
  // the version of the render goes in the address, so a re-rendered piece is never served from the browser's day-long cache
  var VER = {};
  function img(f) { return /^https:\/\//.test(f) ? f : '/api/admin?a=social-img&f=' + encodeURIComponent(f) + (VER[f] ? '&v=' + VER[f] : ''); }
  function isNew(f) { return /^https:\/\//.test(f); }
  function cur(p) { var e = p.ed || {}, c = e.cap || {}; return { title: e.title || p.title, date: e.date || p.date, time: e.time || p.time, cap: { ig: c.ig != null ? c.ig : p.cap.ig, fb: c.fb != null ? c.fb : p.cap.fb, li: c.li != null ? c.li : p.cap.li } }; }
  function stOf(p) { var s = (p.ap && p.ap.status) || 'aguardando'; return ST[s] ? s : 'aguardando'; }
  function dt(d) { return new Date(d + 'T12:00:00'); }
  function when(c) { var d = dt(c.date); return WD[d.getDay()] + ', ' + MON[d.getMonth()] + ' ' + d.getDate() + ' · ' + String(c.time || '').replace('h', ':') + ' ET'; }
  function who(x) { return x && x.por ? String(x.por).replace(/^n:/, '') : ''; }
  function pill(p) { var s = stOf(p); return '<span class="so-s so-k' + ST[s][1] + '"><i></i>' + (s === 'aprovado' ? (p.z && p.z.id ? 'Approved and scheduled' : 'Approved, not scheduled') : ST[s][0]) + '</span>'; }
  function mine() { return S.me && S.me.email ? String(S.me.email).split('@')[0] : ''; }
  // Monday of the week a day belongs to, as yyyy-mm-dd
  function weekOf(d) { var x = dt(d), k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2); }
  function weekLabel(w) { var a = dt(w), b = dt(w); b.setDate(b.getDate() + 6); return MON[a.getMonth()] + ' ' + a.getDate() + ' to ' + (a.getMonth() !== b.getMonth() ? MON[b.getMonth()] + ' ' : '') + b.getDate(); }
  function capHtml(t, short) { var s = String(t || ''), cut = short && s.length > 150; if (cut) s = s.slice(0, 150).replace(/\s+\S*$/, ''); return esc(s).replace(/(^|\s)(#[A-Za-z0-9_]+)/g, '$1<span class="h">$2</span>') + (cut ? '… <button type="button" data-so="more">more</button>' : ''); }

  function card(p, today) { var c = cur(p), d = dt(c.date);
    return '<button type="button" class="so-c" data-so="open" data-id="' + esc(p.id) + '"><span class="so-ph">' + (p.imgs[0] ? '<img loading="lazy" src="' + img(p.imgs[0]) + '" alt="">' : '') + (p.imgs.length > 1 ? '<span class="so-n">' + p.imgs.length + ' screens</span>' : '') + '</span><span class="so-b"><span class="so-d"><b>' + WD[d.getDay()] + ', ' + MON[d.getMonth()] + ' ' + d.getDate() + '</b> · ' + esc(String(c.time || '').replace('h', ':')) + ' ET · ' + esc(p.kind) + (c.date < today ? ' · past date' : '') + '</span><span class="so-t">' + esc(c.title) + '</span><span class="so-pl">' + pill(p) + '</span></span></button>'; }

  function viewAgenda(P, m, today) {
    var rows = P.filter(function (p) { return m.f === 'todo' || stOf(p) === m.f; }).slice().sort(function (a, b) { var x = cur(a), y = cur(b); return (x.date + x.time) < (y.date + y.time) ? -1 : 1; });
    if (!rows.length) return '<p class="so-note" style="padding:22px 16px;margin:0">No piece here.</p>';
    var wk = {}, ord = []; rows.forEach(function (p) { var w = weekOf(cur(p).date); if (!wk[w]) { wk[w] = []; ord.push(w); } wk[w].push(p); });
    var tw = weekOf(today);
    return ord.map(function (w) { var L = wk[w], ok = L.filter(function (p) { return stOf(p) === 'aprovado'; }).length;
      return '<div class="so-wk"><div class="so-wh"><b>' + (w === tw ? 'This week · ' : '') + esc(weekLabel(w)) + '</b><span>' + L.length + (L.length === 1 ? ' piece' : ' pieces') + ' · ' + ok + ' approved</span></div><div class="so-g stg">' + L.map(function (p) { return card(p, today); }).join('') + '</div></div>'; }).join('');
  }
  function viewQueue(P, m) {
    var Q = P.filter(function (p) { return p.queued && stOf(p) === 'aprovado'; }), k = m.qs, d = m.qd;
    var val = { date: function (p) { var c = cur(p); return c.date + c.time; }, title: function (p) { return cur(p).title.toLowerCase(); }, kind: function (p) { return p.kind; }, by: function (p) { return who(p.ap); }, on: function (p) { return (p.ap && p.ap.em) || ''; } }[k];
    Q.sort(function (a, b) { var x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * d; });
    if (!Q.length) return '<p class="so-note" style="padding:22px 16px;margin:0">Nothing in the queue yet. A piece comes here the moment it is approved.</p>';
    function th(key, lab) { return '<th data-so="qsort" data-v="' + key + '">' + lab + (k === key ? (d > 0 ? ' ↑' : ' ↓') : '') + '</th>'; }
    return '<p class="so-note" style="padding:14px 16px 4px;margin:0">Approved pieces wait here for their day and time. Publishing is still by hand: the Instagram connection comes next.</p><div style="overflow:auto"><table class="so-q"><thead><tr><th></th>' + th('date', 'Goes out') + th('title', 'Piece') + th('kind', 'Format') + th('by', 'Approved by') + th('on', 'Approved on') + '</tr></thead><tbody>' +
      Q.map(function (p) { var c = cur(p); return '<tr class="r" data-so="open" data-id="' + esc(p.id) + '"><td>' + (p.imgs[0] ? '<img loading="lazy" src="' + img(p.imgs[0]) + '" alt="">' : '') + '</td><td>' + esc(when(c)) + '</td><td><b>' + esc(c.title) + '</b></td><td>' + esc(p.kind) + ' · ' + p.imgs.length + '</td><td>' + esc(who(p.ap)) + '</td><td>' + esc(p.ap && p.ap.em ? A.fmtAt(p.ap.em) : '') + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  // count by kind or pillar: lying bars of the chart kit
  function bars(title, map) { var ks = Object.keys(map).sort(function (a, b) { return map[b] - map[a]; });
    return '<div class="so-pn2"><b>' + title + '</b><div style="margin-top:12px">' + MXK.bars(ks.map(function (k) { return [k, map[k]]; }), 1, { name: 'Pieces' }) + '</div></div>'; }
  function viewPlan(P, L) { var pl = L.plan || {}, kind = {}, pil = {}, scr = 0; P.forEach(function (p) { kind[p.kind] = (kind[p.kind] || 0) + 1; pil[p.pilar || 'Other'] = (pil[p.pilar || 'Other'] || 0) + 1; scr += p.imgs.length; });
    return '<div class="so-plan"><div class="so-pn2 w"><b>' + esc(pl.name || 'This cycle') + '</b><p class="so-note" style="margin:2px 0 12px">' + esc(pl.period || '') + ' · ' + P.length + ' pieces · ' + scr + ' screens · Miami time (ET)</p>' + (pl.lines || []).map(function (x) { return '<div class="so-ln"><span>' + esc(x[0]) + '</span><p>' + esc(x[1]) + '</p></div>'; }).join('') + '</div>' + bars('Formats', kind) + bars('Editorial lines in this cycle', pil) +
      '<div class="so-pn2"><b>Dates to watch</b>' + (pl.dates || []).map(function (x) { return '<div class="so-ln"><span>' + esc(x[0]) + '</span><p>' + esc(x[1]) + '</p></div>'; }).join('') + '</div>' + (pl.sections || []).map(function (sc) { return '<div class="so-pn2 w"><b>' + esc(sc.title) + '</b><p class="so-note" style="margin:2px 0 12px">' + esc(sc.lead || '') + '</p>' + (sc.rows || []).map(function (x) { return '<div class="so-ln l"><span>' + esc(x[0]) + '</span><p>' + esc(x[1]) + '</p></div>'; }).join('') + '</div>'; }).join('') + '</div>'; }
  function viewHist(L, m) { var H = (L.hist || []).slice(), R = (L.arch || []).slice(), k = m.hs || 'date', d = m.hd || 1;
    R.sort(function (a, b) { var x = String(a[k] || '').toLowerCase(), y = String(b[k] || '').toLowerCase(); return (x < y ? -1 : x > y ? 1 : 0) * d; });
    function th(key, lab) { return '<th data-so="hsort" data-v="' + key + '">' + lab + (k === key ? (d > 0 ? ' ↑' : ' ↓') : '') + '</th>'; }
    var h = '<p class="so-note" style="padding:14px 16px 4px;margin:0"><b>Published.</b> ' + (H.length ? H.length + ' posts on record.' : 'Nothing on record yet. Posts show up here with their numbers once the Instagram connection is on.') + '</p>';
    if (H.length) h += '<div style="overflow:auto"><table class="so-q"><tbody>' + H.map(function (x) { return '<tr><td>' + esc(x.date || x.data || '') + '</td><td><b>' + esc(x.title || x.titulo || x.id) + '</b></td><td>' + esc(x.rede || x.net || '') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    h += '<p class="so-note" style="padding:18px 16px 4px;margin:0"><b>Previous cycle, November 2026.</b> ' + R.length + ' pieces of the Black Friday series, kept for reference. They were not published.</p><div style="overflow:auto"><table class="so-q"><thead><tr>' + th('date', 'Planned for') + th('title', 'Piece') + th('kind', 'Format') + th('n', 'Screens') + '</tr></thead><tbody>' +
      R.map(function (x) { var c = { date: x.date, time: x.time }; return '<tr><td>' + esc(when(c)) + '</td><td><b>' + esc(x.title) + '</b></td><td>' + esc(x.kind) + '</td><td>' + x.n + '</td></tr>'; }).join('') + '</tbody></table></div>';
    return h; }
  function viewList() {
    var m = M(), L = m.list; if (!L) return A.ld();
    var P = L.pieces, cnt = { todo: 0, aguardando: 0, aprovado: 0, ajuste: 0 }; P.forEach(function (p) { cnt.todo++; cnt[stOf(p)]++; });
    var today = new Date().toISOString().slice(0, 10), nq = P.filter(function (p) { return p.queued && stOf(p) === 'aprovado'; }).length;
    var next = P.filter(function (p) { return cur(p).date >= today && stOf(p) !== 'aprovado'; }).length, h = '';
    if (!L.storage) h += '<div class="so-box" style="margin:0 0 14px"><b>The approvals could not be read.</b> The pieces are shown, but approving or asking for a change may fail in this environment.</div>';
    h += '<div class="kpis">' + A.tile('Pieces on the agenda', n0(cnt.todo), 'Instagram, Facebook and LinkedIn', '', 'dark') + A.tile('Waiting for approval', n0(cnt.aguardando), n0(next) + ' still to go out and not approved', '', cnt.aguardando ? 'acc' : '') + A.tile('Approved and scheduled', n0(nq), 'waiting for the day and time') + A.tile('Change requested', n0(cnt.ajuste), 'back with the team') + '</div>';
    h += '<section class="card flush"><div class="fbar"><div class="seg" style="background:var(--soft)"><button data-so="tab" data-v="agenda" class="' + (m.tab === 'agenda' ? 'on' : '') + '">Agenda by week</button><button data-so="tab" data-v="queue" class="' + (m.tab === 'queue' ? 'on' : '') + '">Scheduled ' + nq + '</button><button data-so="tab" data-v="plan" class="' + (m.tab === 'plan' ? 'on' : '') + '">Strategy and plan</button><button data-so="tab" data-v="hist" class="' + (m.tab === 'hist' ? 'on' : '') + '">History</button></div>';
    if (m.tab === 'agenda') h += '<div class="seg" style="background:var(--soft)">' + [['todo', 'All'], ['aguardando', 'Waiting'], ['aprovado', 'Approved'], ['ajuste', 'Change requested']].map(function (t) { return '<button data-so="f" data-v="' + t[0] + '" class="' + (m.f === t[0] ? 'on' : '') + '">' + t[1] + ' ' + cnt[t[0]] + '</button>'; }).join('') + '</div>';
    h += '<span class="sp"></span><button class="btn ghost sm" data-so="reload">Refresh</button></div>' + (m.tab === 'queue' ? viewQueue(P, m) : m.tab === 'plan' ? viewPlan(P, L) : m.tab === 'hist' ? viewHist(L, m) : viewAgenda(P, m, today)) + '</section>';
    return h;
  }

  function logHtml(p) {
    var L = (p.log || []).slice(), me = mine();
    if (!L.length) return '<p class="so-em">No activity yet. Approvals, change requests and messages show up here.</p>';
    return '<div class="so-lg" id="so-lg">' + L.map(function (x) { var w = who(x), cls = x.t === 'approve' ? ' ok' : x.t === 'adjust' ? ' adj' : (w === me ? ' me' : '');
      return '<div class="so-m' + cls + '"><small>' + esc(w || 'team') + ' · ' + esc(x.em ? A.fmtAt(x.em) : '') + '</small><p>' + (LOGT[x.t] ? '<b>' + LOGT[x.t] + (x.nota ? ':' : '.') + '</b> ' : '') + esc(x.nota || '') + '</p></div>'; }).join('') + '</div>';
  }
  function modal(p) {
    var m = M(), c = cur(p), s = stOf(p), dis = m.busy ? ' disabled' : '', n = p.imgs.length, i = Math.min(m.i, n - 1), d = dt(c.date);
    var h = '<div class="so-ov" data-so="ov"><div class="so-md" role="dialog" aria-modal="true" aria-label="' + esc(c.title) + '"><button type="button" class="so-x" data-so="close" aria-label="Close">' + ico(IC.x, 18) + '</button>';
    // how it will look on the feed
    h += '<div><div class="seg" style="background:#fff;margin:0 0 10px">' + ['ig', 'fb', 'li'].map(function (k) { return '<button data-so="net" data-v="' + k + '" class="' + (m.net === k ? 'on' : '') + '">' + NET[k] + '</button>'; }).join('') + '</div>';
    h += '<div class="so-ig"><div class="so-igh"><span class="so-av">M</span><span><b>' + (m.net === 'ig' ? 'maxzzdiesel' : 'Maxzz Diesel') + '</b><small>' + (m.net === 'li' ? 'Diesel injection parts · Coconut Creek, Florida' : 'Coconut Creek, Florida') + '</small></span></div>';
    h += '<div class="so-im"><div class="so-tr" style="transform:translateX(-' + (i * 100) + '%)">' + p.imgs.map(function (f, k) { return '<img src="' + img(f) + '" alt="Screen ' + (k + 1) + '" loading="' + (Math.abs(k - i) < 2 ? 'eager' : 'lazy') + '">'; }).join('') + '</div>' + (n > 1 ? '<span class="so-ct">' + (i + 1) + '/' + n + '</span>' + (i > 0 ? '<button type="button" class="so-ar l" data-so="prev" aria-label="Previous screen">' + ico(IC.left, 18) + '</button>' : '') + (i < n - 1 ? '<button type="button" class="so-ar r" data-so="next" aria-label="Next screen">' + ico(IC.right, 18) + '</button>' : '') : '') + '</div>';
    h += '<div class="so-ac">' + ico(IC.heart) + ico(IC.chat) + ico(IC.send) + '<span class="so-dots">' + (n > 1 ? p.imgs.map(function (_, k) { return '<i class="' + (k === i ? 'on' : '') + '"></i>'; }).join('') : '') + '</span>' + ico(IC.mark) + '</div>';
    h += '<div class="so-cp"><b>' + (m.net === 'ig' ? 'maxzzdiesel' : 'Maxzz Diesel') + '</b> ' + capHtml(c.cap[m.net], !m.more) + '<time>' + MON[d.getMonth()] + ' ' + d.getDate() + ' · ' + esc(String(c.time || '').replace('h', ':')) + ' ET</time></div></div>';
    h += '<div class="so-pic"><span>Screen ' + (i + 1) + ' of ' + n + (isNew(p.imgs[i]) ? ' · <b>new picture</b>' : '') + ' · ' + n0((c.cap[m.net] || '').length) + ' characters</span><span class="so-row">' + (isNew(p.imgs[i]) ? '<button class="btn ghost sm" data-so="pic-back" data-i="' + i + '"' + dis + '>Original</button>' : '') + '<button class="btn ghost sm" data-so="pic" data-i="' + i + '"' + dis + '>' + (m.busy && m.up === i ? SPN + 'Sending' : 'Replace picture') + '</button></span></div></div>';
    // decision and log
    h += '<div class="so-sd"><div><h3>' + esc(c.title) + '</h3><p class="so-note" style="margin:6px 0 10px">' + esc(when(c)) + ' · ' + esc(p.kind) + ' · ' + esc(p.pilar || '') + '</p><div class="so-pl">' + pill(p) + '</div></div>';
    if (m.mode === 'edit') { var E = m.ed;
      h += '<div class="so-pn rvl"><label class="so-f"><span>Title (internal)</span><input type="text" data-sf="title" maxlength="140" value="' + esc(E.title) + '"></label><div class="so-row" style="align-items:flex-start"><label class="so-f" style="flex:1"><span>Day</span><input type="date" data-sf="date" value="' + esc(E.date) + '"></label><label class="so-f" style="flex:1"><span>Time, Miami (ET)</span><input type="time" data-sf="time" value="' + esc(String(E.time).replace('h', ':')) + '"></label></div>' +
        ['ig', 'fb', 'li'].map(function (k) { return '<label class="so-f"><span>Caption for ' + NET[k] + '</span><textarea class="so-ta" rows="6" data-sf="cap.' + k + '" maxlength="' + (k === 'li' ? 3000 : 2200) + '">' + esc(E.cap[k] || '') + '</textarea></label>'; }).join('') +
        '<div class="so-row"><button class="btn acc" data-so="ed-save"' + dis + '>' + (m.busy ? SPN + 'Saving' : 'Save the changes') + '</button><button class="btn ghost" data-so="cancel">Cancel</button></div><p class="so-note">Saving sends the piece back to waiting for approval and takes it out of the queue.</p></div>';
    } else {
      h += '<div class="so-pn">';
      if (s === 'ajuste') h += '<div class="so-box" style="margin:0 0 12px"><b>Change requested' + (who(p.ap) ? ' by ' + esc(who(p.ap)) : '') + ':</b><br>' + esc(p.ap.nota || '') + '</div>';
      if (s === 'aprovado') h += '<p class="so-note" style="margin:0 0 12px">Approved' + (who(p.ap) ? ' by ' + esc(who(p.ap)) : '') + (p.ap.em ? ' on ' + esc(A.fmtAt(p.ap.em)) : '') + '. ' + (p.z && p.z.id ? 'Scheduled in Zernio for ' + esc(when(c)) + (p.z.nets && p.z.nets.length ? ' on ' + esc(p.z.nets.join(', ')) : '') + '.' : 'Not scheduled yet' + (p.z && p.z.err ? ': ' + esc(p.z.err) : '.')) + '</p>';
      if (m.mode === 'adjust') h += '<div class="rvl"><label class="so-f"><span>What should change?</span><textarea class="so-ta" rows="4" data-sf="note" maxlength="2000" placeholder="e.g. Screen 2: swap the photo for the CP4 pump. Caption: mention same-day shipping.">' + esc(m.note) + '</textarea></label><div class="so-row"><button class="btn acc" data-so="adj-send"' + dis + '>' + (m.busy ? SPN + 'Sending' : 'Send the request') + '</button><button class="btn ghost" data-so="cancel">Cancel</button></div></div>';
      else h += '<div class="so-row">' + (s !== 'aprovado' ? '<button class="btn acc" data-so="approve"' + dis + '>' + (m.busy ? SPN : '') + 'Approve and schedule</button>' : (p.z && p.z.id ? '' : '<button class="btn acc" data-so="schedule"' + dis + '>' + (m.busy ? SPN : '') + 'Schedule now</button>') + '<button class="btn ghost" data-so="reset"' + dis + '>Cancel approval and schedule</button>') + '<button class="btn" data-so="adjust"' + dis + '>Ask for a change</button><button class="btn ghost" data-so="edit"' + dis + '>Edit text and date</button></div>';
      h += '</div><div class="so-pn"><b style="display:block;margin:0 0 10px;font-size:14px">Activity</b>' + logHtml(p) + '<div class="so-row" style="align-items:flex-end;flex-wrap:nowrap"><textarea class="so-ta" rows="1" data-sf="msg" maxlength="2000" placeholder="Write a message to the team" style="flex:1;min-height:42px">' + esc(m.msg) + '</textarea><button class="btn" data-so="msg-send"' + dis + '>Send</button></div></div>';
    }
    return h + '</div></div></div>';
  }
  function view() { var m = M(); if (S.tabErr) return '<section class="card"><p class="so-note" style="margin:0">' + esc(S.tabErr) + '</p></section>';
    var p = m.list && m.open && m.list.pieces.filter(function (x) { return x.id === m.open; })[0]; if (m.open && m.list && !p) m.open = null;
    return viewList() + (p ? modal(p) : ''); }

  function send(body, okMsg) { var m = M(); m.busy = true; A.draw(); A.api('social-save', body).then(function (r) { m.busy = false; if (r._status === 200) { m.mode = null; m.note = ''; m.ed = null; if (body.op === 'comment') m.msg = ''; if (r.warn) A.toast('Approved, but not scheduled: ' + r.warn); else A.toast(okMsg, true); load(); } else { A.toast(r.error || 'Could not save.'); A.draw(); } }); }
  function close() { var m = M(); if (m.mode === 'edit' && !confirm('Leave without saving the changes?')) return; m.open = null; m.mode = null; document.body.style.overflow = ''; A.draw(); }
  function step(k) { var m = M(), p = m.list && m.list.pieces.filter(function (x) { return x.id === m.open; })[0]; if (!p) return; m.i = Math.max(0, Math.min(p.imgs.length - 1, m.i + k)); A.draw(); }
  app.addEventListener('click', function (e) {
    if (S.tab !== 'social') return; var t = e.target.closest && e.target.closest('[data-so]'); if (!t) return; var m = M(), act = t.dataset.so, p = m.list && m.list.pieces.filter(function (x) { return x.id === m.open; })[0];
    if (act === 'ov') { if (e.target === t) close(); return; }
    if (act === 'f') { m.f = t.dataset.v; return A.draw(); }
    if (act === 'tab') { m.tab = t.dataset.v; return A.draw(); }
    if (act === 'hsort') { if ((m.hs || 'date') === t.dataset.v) m.hd = -(m.hd || 1); else { m.hs = t.dataset.v; m.hd = 1; } return A.draw(); }
    if (act === 'qsort') { if (m.qs === t.dataset.v) m.qd = -m.qd; else { m.qs = t.dataset.v; m.qd = 1; } return A.draw(); }
    if (act === 'reload') { m.list = null; A.draw(); return load(); }
    if (act === 'open') { m.open = t.dataset.id; m.mode = null; m.note = ''; m.msg = ''; m.i = 0; m.more = false; document.body.style.overflow = 'hidden'; return A.draw(); }
    if (act === 'close') return close();
    if (act === 'net') { m.net = t.dataset.v; m.more = false; return A.draw(); }
    if (act === 'more') { m.more = true; return A.draw(); }
    if (act === 'prev') return step(-1);
    if (act === 'next') return step(1);
    if (act === 'cancel') { m.mode = null; return A.draw(); }
    if (!p) return;
    if (act === 'pic') { var ix = +t.dataset.i, inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/jpeg,image/png,image/webp';
      inp.onchange = function () { var file = inp.files && inp.files[0]; if (!file) return; var rd = new FileReader(); rd.onload = function () { var im = new Image(); im.onerror = function () { A.toast('This file is not a picture.'); };
        im.onload = function () { var k = Math.min(1, 1440 / im.width), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
          m.busy = true; m.up = ix; A.draw(); A.api('social-upload', { id: p.id, i: ix, data: cv.toDataURL('image/jpeg', 0.92) }).then(function (r) { m.busy = false; m.up = null; if (r._status === 200) { A.toast('Picture replaced. The piece is waiting for approval again.', true); load(); } else { A.toast(r.error || 'Could not send the picture.'); A.draw(); } }); }; im.src = rd.result; }; rd.readAsDataURL(file); };
      return inp.click(); }
    if (act === 'pic-back') { if (!confirm('Go back to the original picture of this screen?')) return; return send({ id: p.id, op: 'img-restore', i: +t.dataset.i }, 'Original picture is back.'); }
    if (act === 'adjust') { m.mode = 'adjust'; return A.draw(); }
    if (act === 'edit') { var c = cur(p); m.ed = { title: c.title, date: c.date, time: c.time, cap: { ig: c.cap.ig, fb: c.cap.fb, li: c.cap.li } }; m.mode = 'edit'; return A.draw(); }
    if (act === 'approve') return send({ id: p.id, op: 'approve' }, 'Approved and scheduled for its day and time.');
    if (act === 'schedule') return send({ id: p.id, op: 'schedule' }, 'Scheduled in Zernio for its day and time.');
    if (act === 'reset') return send({ id: p.id, op: 'reset' }, 'Approval cancelled. The piece is waiting again.');
    if (act === 'adj-send') { if (!String(m.note).trim()) return A.toast('Write what should change.'); return send({ id: p.id, op: 'adjust', note: m.note }, 'Request sent.'); }
    if (act === 'msg-send') { if (!String(m.msg).trim()) return A.toast('Write the message first.'); return send({ id: p.id, op: 'comment', note: m.msg }, 'Message sent.'); }
    if (act === 'ed-save') return send({ id: p.id, op: 'edit', edit: m.ed }, 'Changes saved. The piece is waiting for approval again.');
  });
  app.addEventListener('input', function (e) {
    if (S.tab !== 'social') return; var k = e.target.dataset && e.target.dataset.sf; if (!k) return; var m = M();
    if (k === 'note') { m.note = e.target.value; return; } if (k === 'msg') { m.msg = e.target.value; return; } if (!m.ed) return;
    if (k.indexOf('cap.') === 0) m.ed.cap[k.slice(4)] = e.target.value; else m.ed[k] = e.target.value;
  });
  document.addEventListener('keydown', function (e) {
    if (S.tab !== 'social' || !S.soc || !S.soc.open) return; var tg = e.target && e.target.tagName; if (tg === 'TEXTAREA' || tg === 'INPUT') { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1);
  });
  window.MXSocial = { view: view, load: function () { var m = M(); m.open = null; m.mode = null; document.body.style.overflow = ''; load(); } };
})();
