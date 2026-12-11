/* Max Control chart kit: the Acolhe chart rules (shadcn style) rebuilt without React, on the ECharts the admin already loads.
   Rules that hold for every chart:
   - Colour says the subject, never the position: the same subject keeps the same colour on every screen. Six tokens, --g0 to --g5:
     1 orange, the main number; 0 light peach, the period before or others; 2 red, result (quote, order); 3 blue, positive (hit, active);
     4 yellow, goal or waiting; 5 graphite, loss or late.
   - One series, one colour. A gradient only fills an area (30% at the top to almost 0), the line stays solid.
   - The number is always written (card, legend or balloon), never only drawn. en-US numbers, whole percentages.
   - No borders on bars or slices: 2 px gaps. Bars 7 px rounded on top. Only horizontal grid lines; axes without lines or ticks, 12 px grey.
   - Balloon: name in bold, then one line per series (colour tick, grey name, number on the right), a short note under it when it helps.
   - Card: title says what you see, a grey line under it explains the sum. No data: an empty state, never a chart of zeros.
   - Motion: 700 ms ease-out on entry, none for people who asked for less motion.
   Used through window.MXK; the charts go through MXA.ec, so they mount and resize like every other chart of the admin. */
(function () {
  var C = { 0: '#f2bd94', 1: '#fc771d', 2: '#d32a37', 3: '#1e1e87', 4: '#fab336', 5: '#3a4048' };
  var MUT = '#67676e', LINE = '#ececee', INK = '#1d2126';
  var css = ':root{--g0:#f2bd94;--g1:#fc771d;--g2:#d32a37;--g3:#1e1e87;--g4:#fab336;--g5:#3a4048}' +
    '@keyframes kup{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}@keyframes kfill{from{transform:scaleX(0)}to{transform:none}}@keyframes kfade{from{opacity:0}to{opacity:1}}' +
    '.mkc{background:var(--card);border-radius:24px;padding:24px;margin:0 0 18px;min-width:0;display:flex;flex-direction:column;gap:20px;animation:kup .35s ease-out backwards}' +
    '.mkc>header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}.mkc h2{margin:0;font-size:16px;font-weight:600;line-height:22px;letter-spacing:-.01em}.mkc header p{margin:2px 0 0;font-size:13px;line-height:18px;color:var(--muted)}.mkc>.mkn{margin:0;font-size:12px;line-height:17px;color:var(--muted)}' +
    '.mkb{display:flex;flex-direction:column;gap:4px;min-width:132px;background:#fff;border-radius:12px;padding:10px 12px;font-size:12.5px;line-height:18px;color:' + INK + ';box-shadow:0 0 0 1px rgba(29,33,38,.08),0 10px 28px rgba(29,33,38,.2);text-align:left;white-space:nowrap}.mkb b{font-weight:600}' +
    '.mkb .mkr{display:flex;align-items:center;gap:8px}.mkb .mkr i{width:4px;height:12px;border-radius:2px;flex:none}.mkb .mkr span{color:var(--muted)}.mkb .mkr b{margin-left:auto;padding-left:12px;font-variant-numeric:tabular-nums}.mkb .mknote{color:var(--muted)}' +
    '.mkh{position:relative}.mkh>.mks{pointer-events:none;position:absolute;left:50%;bottom:calc(100% + 2px);z-index:20;transform:translate(-50%,4px);opacity:0;transition:opacity .15s,transform .15s}.mkh:hover>.mks,.mkh:focus-visible>.mks{opacity:1;transform:translate(-50%,0)}' +
    '.mkbars{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px;font-size:13px;line-height:18px}.mkbars li{display:flex;flex-direction:column;gap:6px;border-radius:6px;outline:none}.mkbars .mkl{display:flex;justify-content:space-between;align-items:baseline;gap:12px}.mkbars .mkl span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mkbars .mkl b{flex:none;font-weight:600;font-variant-numeric:tabular-nums}' +
    '.mktr{display:block;height:8px;border-radius:99px;overflow:hidden}.mktr>i{display:block;height:100%;border-radius:99px;transform-origin:left;animation:kfill .7s cubic-bezier(.2,.8,.2,1) backwards;transition:filter .3s}.mkbars li:hover .mktr>i{filter:brightness(1.12)}' +
    '.mkempty{min-height:150px;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;font-size:13px;color:var(--muted)}.mkempty i{width:44px;height:44px;border-radius:50%;background:var(--soft);display:grid;place-items:center}' +
    '.mkleg{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;font-size:13px}.mkleg li{display:flex;align-items:center;gap:10px}.mkleg i{width:10px;height:10px;border-radius:3px;flex:none}.mkleg span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mkleg b{margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums}.mkleg em{font-style:normal;width:40px;text-align:right;color:var(--muted);font-variant-numeric:tabular-nums}' +
    '.mkkey{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:13px;line-height:18px;color:var(--muted)}.mkkey span{display:inline-flex;align-items:center;gap:8px}.mkkey i{width:10px;height:10px;border-radius:3px}' +
    '.mktab{width:100%;border-collapse:collapse;font-size:13px}.mktab tr{border-bottom:1px solid var(--line)}.mktab tr:last-child{border-bottom:0}.mktab tr:hover{background:var(--soft)}.mktab td{padding:10px 8px}.mktab td.n{width:72px;text-align:right;font-weight:600;font-variant-numeric:tabular-nums}.mktab td.p{width:150px}.mktab .pp{display:flex;align-items:center;gap:10px}.mktab .pp .mktr{flex:1;height:6px}.mktab .pp em{font-style:normal;width:36px;text-align:right;color:var(--muted);font-variant-numeric:tabular-nums}' +
    '.mkfun{position:relative;margin:0 -24px}.card:has(>.mkfun),.mkc:has(.mkfun){overflow:hidden}.mkfun ol{list-style:none;margin:0;padding:0;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}.mkfun li{display:flex;flex-direction:column;height:272px;}.mkfun.see li{height:300px}.mkfun li{min-width:0;padding-left:24px}.mkfun li+li{border-left:1px solid var(--line);padding-left:12px}' +
    '.mkfun li>span{font-size:12.5px;line-height:18px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mkfun li>b{font-size:24px;font-weight:600;line-height:32px;letter-spacing:-.03em}.mkfun li>div{margin-top:auto;font-size:12.5px;line-height:17px}.mkfun li>div b{display:block;font-weight:600}.mkfun li>div span{display:block;min-height:17px;color:var(--muted)}.mkfun li>div a{display:inline-block;margin-top:6px;color:var(--blue);cursor:pointer;text-decoration:none;font-weight:500}.mkfun li>div a:hover{text-decoration:underline}' +
    '.mkfun svg{position:absolute;left:0;right:0;top:66px;width:100%;height:156px;pointer-events:none}.mkfun .mkcols{position:absolute;left:0;right:0;top:66px;height:156px;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}.mkfun .mkcols>div{position:relative}.mkfun .mkcols .mks{bottom:auto;top:40%}' +
    '.mkafter{display:flex;flex-direction:column;gap:12px}.mkafter>b{font-size:13px;font-weight:600}.mkafter ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}.mkafter li{display:flex;flex-direction:column;background:var(--soft);border-radius:16px;padding:14px 16px}.mkafter li span{font-size:13px;color:var(--muted)}.mkafter li b{font-size:20px;font-weight:600;line-height:28px;letter-spacing:-.02em}.mkafter li em{font-style:normal;font-size:12.5px;line-height:17px;color:var(--muted)}' +
    /* older pieces of the admin brought onto the same colours: sold = 1, goal = 5, last year and others = 0, hit = 3 */
    '.pbar{background:rgba(252,119,29,.14)}.pbar i{background:var(--g1)}.race1 .ym{background:rgba(252,119,29,.14)}.race1 .ym i{background:var(--g1)}.race1 .ym i.hit{background:var(--g3)}.mbact{background:var(--g5)}.lg.b{background:var(--g5)}.lg.a{background:var(--g1)}.mgoal{border-top-color:var(--g1)}.mlast{border-top-color:var(--g3)}.lg.c{border-top-color:var(--g3)}' +
    '.hb{gap:2px}.hb i.active{background:var(--g3)}.hb i.due{background:var(--g4)}.hb i.overdue{background:var(--g2)}.hb i.new{background:var(--g1)}.hb i.one_time{background:var(--g0)}.hb i.lost{background:var(--g5)}' +
    '@media (max-width:760px){.mkfun{overflow-x:auto}.mkfun>div{min-width:720px;position:relative}}' +
    '@media (prefers-reduced-motion:reduce){.mkc,.mktr>i,.mkfun svg path{animation:none!important;transition:none!important}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (x) { return Number(x || 0).toLocaleString('en-US', { maximumFractionDigits: 0 }); };
  var money = function (x) { return '$' + num(Math.round(x || 0)); };
  var pct = function (a, b) { if (!b) return null; var p = a / b * 100; return a > 0 && p < 1 ? '<1' : String(Math.round(p)); };
  var still = function () { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  var A = function () { return window.MXA; };
  var color = function (c) { return C[c] != null ? C[c] : C[1]; };
  var rgba = function (hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; };

  // round axis marks: steps of 1, 2 or 5 times a power of ten
  function marks(max) { var raw = Math.max(1, max / 4), ten = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(function (x) { return x * ten; }).filter(function (x) { return x >= raw; })[0]; return { max: Math.ceil(Math.max(1, max) / step) * step, step: step }; }

  // the balloon of every chart
  function tip(title, rows, note) { return '<span class="mkb"><b>' + esc(title) + '</b>' + (rows || []).map(function (r) { return '<span class="mkr"><i style="background:' + color(r[2]) + '"></i><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></span>'; }).join('') + (note ? '<span class="mknote">' + esc(note) + '</span>' : '') + '</span>'; }
  function hover(inner, t) { return inner + '<span class="mks" aria-hidden="true">' + t + '</span>'; }
  // ECharts tooltip that shows the balloon as it is
  function ecTip(fmt, trigger) { return { trigger: trigger || 'axis', confine: true, transitionDuration: 0.16, backgroundColor: 'transparent', borderWidth: 0, padding: 0, extraCssText: 'box-shadow:none', axisPointer: { type: 'line', lineStyle: { color: MUT, opacity: 0.5, width: 1 } }, formatter: fmt }; }
  var AX = { axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: MUT, fontSize: 12 } };
  function base(o) { o.animation = !still(); o.animationDuration = 700; o.animationEasing = 'cubicOut'; o.animationDurationUpdate = 400; return o; }

  function empty(msg) { return '<div class="mkempty"><i aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 20V10M12 20V4M6 20v-6"></path></svg></i>' + esc(msg || 'No numbers for this period yet.') + '</div>'; }

  /** Card: title that says what you see, a grey line that explains the sum, the chart, a short note. o: {title, sub, act, note, body, cls, style} */
  function card(o) { return '<section class="mkc ' + (o.cls || '') + '"' + (o.style ? ' style="' + o.style + '"' : '') + '><header><span style="min-width:0"><h2>' + o.title + '</h2>' + (o.sub ? '<p>' + o.sub + '</p>' : '') + '</span>' + (o.act || '') + '</header><div style="min-width:0;display:flex;flex-direction:column">' + o.body + '</div>' + (o.note ? '<p class="mkn">' + o.note + '</p>' : '') + '</section>'; }
  function key(items) { return '<span class="mkkey">' + items.map(function (x) { return '<span><i style="background:' + color(x[1]) + '"></i>' + esc(x[0]) + '</span>'; }).join('') + '</span>'; }

  /** Time line inside a number card: [[label, value]], one colour. */
  function mini(items, c, name, fmt) {
    if (!items || items.length < 2) return ''; fmt = fmt || num; var col = color(c);
    return A().ec(50, base({ grid: { left: 0, right: 0, top: 6, bottom: 0 }, xAxis: { type: 'category', show: false, boundaryGap: false, data: items.map(function (x) { return x[0]; }) }, yAxis: { type: 'value', show: false, min: 0 },
      tooltip: ecTip(function (p) { return tip(items[p[0].dataIndex][0], [[name, fmt(items[p[0].dataIndex][1]), c]]); }, 'axis'),
      series: [{ type: 'line', smooth: 0.35, smoothMonotone: 'x', connectNulls: true, data: items.map(function (x) { return x[1]; }), symbol: 'circle', symbolSize: 0, showSymbol: false, lineStyle: { width: 2, color: col }, itemStyle: { color: col, borderColor: '#fff', borderWidth: 2 }, emphasis: { scale: false, itemStyle: { borderWidth: 2 } },
        areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: rgba(col, 0.28) }, { offset: 1, color: rgba(col, 0) }] } } }] }), 'kmini');
  }

  /** Series over time, same axis, area with a gradient. labels: x labels; series: [{name, data, c}]; fmt: number format; o: {h, zoom, onZoom} */
  function over(labels, series, fmt, o) {
    o = o || {}; fmt = fmt || num;
    var mx = 0; series.forEach(function (s) { s.data.forEach(function (v) { mx = Math.max(mx, +v || 0); }); });
    if (!mx) return empty(o.empty);
    var m = marks(mx), many = labels.length > 40, ax = Object.assign({}, AX, { axisLabel: { color: MUT, fontSize: 12, formatter: function (v) { return fmt(v, true); } } });
    var opt = base({ grid: { left: o.left || 56, right: 36, top: 14, bottom: o.zoom ? 62 : 26 }, xAxis: Object.assign({ type: 'category', boundaryGap: false, data: labels }, AX, { axisLabel: { color: MUT, fontSize: 12, hideOverlap: true } }),
      yAxis: Object.assign({ type: 'value', min: 0, max: m.max, interval: m.step, splitLine: { lineStyle: { color: LINE } } }, ax),
      tooltip: ecTip(function (p) { var i = p[0].dataIndex; return tip(labels[i], series.map(function (s) { return [s.name, fmt(s.data[i]), s.c]; }), o.note ? o.note(i) : null); }),
      series: series.map(function (s) { var col = color(s.c); return { type: 'line', name: s.name, smooth: 0.35, smoothMonotone: 'x', connectNulls: true, data: s.data, symbol: 'circle', symbolSize: many ? 0 : 8, showSymbol: !many, lineStyle: { width: 2.5, color: col, cap: 'round' }, itemStyle: { color: col, borderColor: '#fff', borderWidth: 2 }, emphasis: { scale: 1.5 },
        areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: rgba(col, 0.3) }, { offset: 1, color: rgba(col, 0.02) }] } } }; }) });
    if (o.zoom) { opt.dataZoom = [{ type: 'inside', startValue: o.zoom[0], endValue: o.zoom[1] }, { type: 'slider', height: 22, bottom: 8, startValue: o.zoom[0], endValue: o.zoom[1], borderColor: 'transparent', backgroundColor: '#f4f4f5', fillerColor: 'rgba(252,119,29,.14)', handleStyle: { color: '#fff', borderColor: '#c9ccd1' }, moveHandleSize: 0, showDetail: false, dataBackground: { lineStyle: { color: '#c9ccd1' }, areaStyle: { color: '#e9eaec' } }, selectedDataBackground: { lineStyle: { color: C[1] }, areaStyle: { color: rgba(C[1], 0.15) } } }]; opt.onZoom = o.onZoom; }
    return A().ec(o.h || 264, opt);
  }

  /** Standing columns, one colour, the number on top (left out when there are too many to read). items: [[label, value]]; o: {h, name, fmt, hi: index drawn in colour 2, note(i)} */
  function cols(items, c, o) {
    o = o || {}; var fmt = o.fmt || num, name = o.name || 'Total', total = 0; if (!items || !items.length || !items.some(function (x) { return +x[1]; })) return empty(o.empty);
    items.forEach(function (x) { total += +x[1] || 0; });
    var labels = items.length <= 16 && o.labels !== false, col = color(c);
    return A().ec(o.h || 236, base({ grid: { left: o.axis ? 48 : 4, right: 4, top: 24, bottom: 26 }, xAxis: Object.assign({ type: 'category', data: items.map(function (x) { return x[0]; }) }, AX, { axisLabel: { color: MUT, fontSize: 12, interval: items.length > 16 ? 'auto' : 0, hideOverlap: true, overflow: 'truncate', width: 70 } }),
      yAxis: Object.assign({ type: 'value', show: !!o.axis, splitNumber: 4, splitLine: { lineStyle: { color: LINE } } }, AX, { axisLabel: { color: MUT, fontSize: 12, formatter: function (v) { return fmt(v, true); } } }),
      tooltip: Object.assign(ecTip(function (p) { var i = p[0].dataIndex; return tip(items[i][0], [[name, fmt(items[i][1]), i === o.hi ? 2 : c]], o.note ? o.note(i) : (o.share !== false && total ? pct(+items[i][1] || 0, total) + '% of the total' : null)); }), { axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(29,33,38,.05)' } } }),
      series: [{ type: 'bar', barMaxWidth: 34, data: items.map(function (x, i) { return { value: +x[1] || 0, itemStyle: { color: i === o.hi ? C[2] : col, borderRadius: [7, 7, 0, 0] } }; }),
        label: { show: labels, position: 'top', distance: 7, color: INK, fontSize: 12, fontWeight: 600, formatter: function (p) { return p.value ? fmt(p.value, true) : ''; } } }] }));
  }

  /** Lying bars in HTML, one colour: the length is the amount. items: [[label, value, extra?]]; o: {name, fmt, share, onclick(i)} */
  function bars(items, c, o) {
    o = o || {}; var fmt = o.fmt || num, name = o.name || 'Total'; if (!items || !items.length) return empty(o.empty);
    var mx = Math.max.apply(null, items.map(function (x) { return +x[1] || 0; }).concat([1])), total = items.reduce(function (s, x) { return s + (+x[1] || 0); }, 0), col = color(c);
    return '<ul class="mkbars">' + items.map(function (x, i) { var v = +x[1] || 0, w = v / mx * 100;
      return '<li class="mkh" tabindex="0"' + (x[2] ? ' ' + x[2] : '') + '><span class="mkl"><span>' + esc(x[0]) + '</span><b>' + fmt(v) + '</b></span><span class="mktr" style="background:' + rgba(col, 0.14) + '"><i style="width:' + w + '%;min-width:' + (v > 0 ? 6 : 0) + 'px;background:' + col + ';animation-delay:' + i * 45 + 'ms"></i></span>' +
        '<span class="mks" aria-hidden="true">' + tip(x[0], [[name, fmt(v), c]], o.share !== false && total ? pct(v, total) + '% of the total' : null) + '</span></li>'; }).join('') + '</ul>';
  }

  /** Table with the share of the total as a small bar. items: [[label, value]] */
  function table(items, c, o) {
    o = o || {}; var fmt = o.fmt || num; if (!items || !items.length) return empty(o.empty); var total = items.reduce(function (s, x) { return s + (+x[1] || 0); }, 0), col = color(c);
    return '<div style="max-height:' + (o.max || 344) + 'px;overflow:auto"><table class="mktab"><thead style="position:absolute;left:-9999px"><tr><th>Name</th><th>Amount</th><th>Share</th></tr></thead><tbody>' + items.map(function (x) { var p = total ? Math.round((+x[1] || 0) / total * 100) : 0;
      return '<tr><td>' + esc(x[0]) + '</td><td class="n">' + fmt(+x[1] || 0) + '</td><td class="p"><span class="pp"><span class="mktr" style="background:' + rgba(col, 0.14) + '"><i style="width:' + p + '%;background:' + col + '"></i></span><em>' + p + '%</em></span></td></tr>'; }).join('') + '</tbody></table></div>';
  }

  /** Legend as a list: colour, name, number, share. items: [{name, v, c}] */
  function legend(items, fmt) { fmt = fmt || num; var total = items.reduce(function (s, x) { return s + (+x.v || 0); }, 0);
    return '<ul class="mkleg">' + items.map(function (x) { return '<li><i style="background:' + color(x.c) + '"></i><span>' + esc(x.name) + '</span><b>' + fmt(x.v) + '</b><em>' + (total ? Math.round(x.v / total * 100) : 0) + '%</em></li>'; }).join('') + '</ul>'; }

  /** Donut: a total split into up to 5 parts, the total in the middle. items: [{name, v, c}]; text: what the total counts */
  function donut(items, text, fmt) {
    fmt = fmt || num; var total = items.reduce(function (s, x) { return s + (+x.v || 0); }, 0); if (!total) return empty();
    return '<div style="position:relative;width:196px;margin:0 auto"><span aria-hidden="true" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none"><b style="font-size:28px;font-weight:600;letter-spacing:-.035em;line-height:34px">' + fmt(total, true) + '</b><span style="font-size:12.5px;color:var(--muted)">' + esc(text) + '</span></span>' +
      A().ec(196, base({ tooltip: ecTip(function (p) { var x = items[p.dataIndex]; return tip(x.name, [[text.charAt(0).toUpperCase() + text.slice(1), fmt(x.v), x.c]], pct(x.v, total) + '% of the total'); }, 'item'),
        series: [{ type: 'pie', radius: [68, 94], startAngle: 90, padAngle: items.length > 1 ? 2 : 0, itemStyle: { borderRadius: 5 }, label: { show: false }, emphasis: { scale: false }, data: items.map(function (x) { return { name: x.name, value: +x.v || 0, itemStyle: { color: color(x.c) } }; }) }] })) + '</div>';
  }

  /** Half moon: two parts of a total, the first one's share in the middle. a, b: {name, v, c} */
  function half(a, b, text, title) {
    var total = (+a.v || 0) + (+b.v || 0); if (!total) return empty();
    return '<div style="position:relative;width:240px;margin:0 auto"><span aria-hidden="true" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding-bottom:6px;pointer-events:none"><b style="font-size:28px;font-weight:600;letter-spacing:-.035em;line-height:34px">' + pct(a.v, total) + '%</b><span style="font-size:12.5px;color:var(--muted)">' + esc(text) + '</span></span>' +
      A().ec(134, base({ tooltip: ecTip(function () { return tip(title || text, [[a.name, num(a.v), a.c], [b.name, num(b.v), b.c]]); }, 'item'),
        series: [{ type: 'pie', center: ['50%', '100%'], radius: [82, 112], startAngle: 180, endAngle: 0, padAngle: 2, itemStyle: { borderRadius: 6 }, label: { show: false }, emphasis: { scale: false }, data: [{ value: +a.v || 0, name: a.name, itemStyle: { color: color(a.c) } }, { value: +b.v || 0, name: b.name, itemStyle: { color: color(b.c) } }] }] })) + '</div>';
  }

  /** Funnel: one column per step (name, number, share of the total and of the step before), one band across them that narrows with the
   *  numbers, from colour 1 to colour 2. steps: [{name, n, see?: attrs of a "See who" link, unit?}]; o: {unit, sqrt: band by square root
   *  when the drop is too steep to read, skip: step indexes without "of previous"} */
  function funnel(steps, o) {
    o = o || {}; var n = steps.length, first = +steps[0].n || 0, mx = Math.max.apply(null, steps.map(function (s) { return +s.n || 0; }).concat([1]));
    var last = +steps[n - 1].n || 0, sq = o.sqrt != null ? o.sqrt : last / mx < 0.05; // a drop too steep to read in a straight line follows the square root
    var H = 156, cy = H / 2, W = 1000, cw = W / n, sc = function (v) { v = Math.max(0, +v || 0); var r = sq ? Math.sqrt(v / mx) : v / mx; return Math.max(v > 0 ? 5 : 2, (H - 4) * r) / 2; };
    var d = 'M0 ' + (cy - sc(steps[0].n)), b = '';
    steps.forEach(function (s, i) { var h0 = sc(s.n), h1 = i < n - 1 ? sc(steps[i + 1].n) : h0, xf = i * cw + cw * 0.7, x1 = (i + 1) * cw + cw * 0.2, mx2 = (xf + x1) / 2;
      if (i === n - 1) { d += ' H' + W; b = ' V' + (cy + h0) + b; return; }
      d += ' H' + xf + ' C' + mx2 + ' ' + (cy - h0) + ' ' + mx2 + ' ' + (cy - h1) + ' ' + x1 + ' ' + (cy - h1);
      b = ' L' + x1 + ' ' + (cy + h1) + ' C' + mx2 + ' ' + (cy + h1) + ' ' + mx2 + ' ' + (cy + h0) + ' ' + xf + ' ' + (cy + h0) + b; });
    d += b + ' H0 Z';
    var id = 'kf' + Math.random().toString(36).slice(2, 8), skip = o.skip || [], anySee = steps.some(function (s) { return s.see; });
    var li = steps.map(function (s, i) { var prev = i ? steps[i - 1].n : null, pt = i ? pct(s.n, first) : '100', pp = i && skip.indexOf(i) < 0 ? pct(s.n, prev) : null;
      return '<li><span title="' + esc(s.name) + '">' + esc(s.name) + '</span><b>' + (s.n == null ? '–' : num(s.n)) + '</b><div>' + (s.n != null && pt != null ? '<b>' + pt + '% of the total</b>' : '') + '<span>' + (pp != null ? pp + '% of previous' : '') + '</span>' + (s.see ? '<a ' + s.see + '>See who →</a>' : anySee ? '<a aria-hidden="true" style="visibility:hidden">See who →</a>' : '') + '</div></li>'; }).join('');
    var tips = steps.map(function (s, i) { var prev = i ? steps[i - 1].n : null, pp = i && skip.indexOf(i) < 0 ? pct(s.n, prev) : null;
      return '<div class="mkh">' + (s.n == null ? '' : '<span class="mks" aria-hidden="true">' + tip(s.name, [[s.unit || o.unit || 'People', num(s.n), i < n / 2 ? 3 : 1]], [pp != null ? pp + '% of the step before' : '', s.note || ''].filter(Boolean).join(' · ') || null) + '</span>') + '</div>'; }).join('');
    return '<div class="mkfun' + (steps.some(function (s) { return s.see; }) ? ' see' : '') + '"><div style="position:relative"><ol>' + li + '</ol><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(steps.map(function (s) { return s.name + ' ' + num(s.n); }).join(', ')) + '"><defs><linearGradient id="' + id + '" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="' + C[3] + '"></stop><stop offset=".42" stop-color="' + C[2] + '"></stop><stop offset=".75" stop-color="' + C[1] + '"></stop><stop offset="1" stop-color="' + C[4] + '"></stop></linearGradient></defs><path d="' + d + '" fill="url(#' + id + ')" fill-opacity=".92" style="animation:kfade .7s ease-out backwards"></path></svg><div class="mkcols">' + tips + '</div></div></div>';
  }

  /** Steps after the funnel, number only. title; steps: [{name, n, note}] */
  function after(title, steps) { return '<div class="mkafter"><b>' + esc(title) + '</b><ul>' + steps.map(function (s) { return '<li><span>' + esc(s.name) + '</span><b>' + esc(s.v != null ? s.v : num(s.n)) + '</b>' + (s.note ? '<em>' + esc(s.note) + '</em>' : '') + '</li>'; }).join('') + '</ul></div>'; }

  /** Number card: label, big value, change against the period before, a small line under it. */
  function kpi(o) { var ch = o.change; return '<div class="kpi">' + '<small>' + o.label + '</small><b>' + o.value + '</b><div class="ks">' + (typeof ch === 'number' && isFinite(ch) ? '<strong style="font-weight:600;color:var(--ink)">' + (ch > 0 ? '↑ ' : ch < 0 ? '↓ ' : '') + Math.abs(Math.round(ch)) + '%</strong> ' : '') + (o.sub || '') + '</div>' + (o.line || '') + '</div>'; }

  window.MXK = { C: C, color: color, rgba: rgba, num: num, money: money, pct: pct, marks: marks, tip: tip, hover: hover, ecTip: ecTip, AX: AX, base: base, empty: empty, card: card, key: key, mini: mini, over: over, cols: cols, bars: bars, table: table, legend: legend, donut: donut, half: half, funnel: funnel, after: after, kpi: kpi };
})();
