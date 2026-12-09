// What people did with our marketing e-mails, beyond opens: real clicks (mail-scanner robots left out), parts they looked at,
// lists they built, quotes and orders that came after. Used by the campaign report (hot list), the results page (interest score)
// and the automatic follow-ups.
const db = require('./db');

const ROBOT_FIRST_MS = 120000, BURST_MS = 15000, BURST_LINKS = 3;

// Clicks by mail security scanners (Microsoft, Mimecast, Barracuda...): inside 2 minutes of sending, or 3+ different links
// within 15 seconds. Marks k.bot in place.
function markBots(list, sentAt) {
  const t0 = sentAt ? Date.parse(sentAt) : 0;
  const ks = list.map((k) => ({ k, t: Date.parse(k.at), l: k.code || k.url })).sort((a, z) => a.t - z.t);
  ks.forEach((x) => {
    if (t0 && x.t - t0 < ROBOT_FIRST_MS) x.k.bot = true;
    const near = new Set(ks.filter((y) => Math.abs(y.t - x.t) <= BURST_MS).map((y) => y.l));
    if (near.size >= BURST_LINKS) x.k.bot = true;
  });
  return list;
}

const q = (v) => encodeURIComponent('"' + String(v).replace(/["\\,()]/g, '') + '"');
const chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

// sends: rows of email_sends with id, email, customer_code, sent_at. Returns { [send id]: activity }.
// activity = { real, bots, parts: [codes clicked or viewed], lists: [codes added to a list], pages, quote, order, orderTotal, last }
async function activity(sends, opts = {}) {
  const out = {}, days = opts.days || 30;
  const live = sends.filter((s) => s.sent_at);
  if (!live.length) return out;
  live.forEach((s) => { out[s.id] = { real: 0, bots: 0, parts: [], lists: [], pages: 0, quote: null, order: null, orderTotal: 0, last: null }; });
  const t0 = live.reduce((m, s) => (s.sent_at < m ? s.sent_at : m), live[0].sent_at);
  const ids = live.map((s) => s.id), byId = {}, byEmail = {}, byCode = {};
  live.forEach((s) => { byId[s.id] = s; const e = String(s.email || '').toLowerCase(); (byEmail[e] = byEmail[e] || []).push(s); if (s.customer_code) (byCode[s.customer_code] = byCode[s.customer_code] || []).push(s); });
  const within = (s, at) => at >= s.sent_at && Date.parse(at) - Date.parse(s.sent_at) <= days * 864e5;
  const touch = (a, at) => { if (!a.last || at > a.last) a.last = at; };
  const addU = (arr, v) => { if (v && !arr.includes(v)) arr.push(v); };

  // clicks
  const clicks = [];
  for (const c of chunks(ids, 150)) clicks.push(...await db.selectAll('email_clicks', 'select=send_id,url,code,at&send_id=in.(' + c.join(',') + ')', 50000).catch(() => []));
  const cs = {}; clicks.forEach((k) => { (cs[k.send_id] = cs[k.send_id] || []).push(k); });
  Object.keys(cs).forEach((id) => { markBots(cs[id], byId[id] && byId[id].sent_at); cs[id].forEach((k) => { const a = out[id]; if (!a) return; if (k.bot) { a.bots++; return; } a.real++; touch(a, k.at); if (k.code) addU(a.parts, k.code); }); });

  // site and portal events: tied by the e-mail mark, by the address, or by the customer's company when signed in
  const comps = {}, codes = Object.keys(byCode);
  for (const c of chunks(codes, 100)) (await db.select('companies', 'select=id,unleashed_code&unleashed_code=in.(' + c.map(q).join(',') + ')').catch(() => [])).forEach((x) => { comps[x.id] = x.unleashed_code; });
  const evs = [], since = '&at=gte.' + t0, sel = 'select=at,type,code,qty,props,send_id,who,company_id';
  for (const c of chunks(ids, 150)) evs.push(...await db.selectAll('events', sel + '&send_id=in.(' + c.join(',') + ')' + since, 50000).catch(() => []));
  for (const c of chunks(Object.keys(byEmail), 80)) evs.push(...await db.selectAll('events', sel + '&send_id=is.null&who=in.(' + c.map(q).join(',') + ')' + since, 50000).catch(() => []));
  const cids = Object.keys(comps);
  for (const c of chunks(cids, 100)) evs.push(...await db.selectAll('events', sel + '&send_id=is.null&who=is.null&company_id=in.(' + c.join(',') + ')' + since, 50000).catch(() => []));
  const owners = (e) => (e.send_id && byId[e.send_id] ? [byId[e.send_id]] : e.who ? byEmail[String(e.who).toLowerCase()] || [] : e.company_id && comps[e.company_id] ? byCode[comps[e.company_id]] || [] : []);
  evs.forEach((e) => {
    owners(e).forEach((s) => {
      const a = out[s.id]; if (!a || !within(s, e.at)) return;
      // robot visits happen right after sending, with the robot clicks
      if (Date.parse(e.at) - Date.parse(s.sent_at) < ROBOT_FIRST_MS) return;
      if (e.type === 'product') { addU(a.parts, e.code); a.pages++; touch(a, e.at); }
      else if (e.type === 'page') { a.pages++; touch(a, e.at); }
      else if (e.type === 'cart_add') { addU(a.lists, e.code); addU(a.parts, e.code); touch(a, e.at); }
      else if (e.type === 'quote' || e.type === 'order') { if (!a.quote || e.at < a.quote) a.quote = e.at; touch(a, e.at); }
    });
  });

  // quotes and proposals after the e-mail
  for (const c of chunks(Object.keys(byEmail), 80)) {
    (await db.select('quotes', 'select=created_at,contact_email&created_at=gte.' + t0 + '&contact_email=in.(' + c.map(q).join(',') + ')&limit=2000').catch(() => [])).forEach((x) => (byEmail[String(x.contact_email).toLowerCase()] || []).forEach((s) => { const a = out[s.id]; if (a && within(s, x.created_at) && (!a.quote || x.created_at < a.quote)) a.quote = x.created_at; }));
    (await db.select('proposals', 'select=created_at,contact_email&created_at=gte.' + t0 + '&contact_email=in.(' + c.map(q).join(',') + ')&limit=2000').catch(() => [])).forEach((x) => (byEmail[String(x.contact_email).toLowerCase()] || []).forEach((s) => { const a = out[s.id]; if (a && within(s, x.created_at) && (!a.quote || x.created_at < a.quote)) a.quote = x.created_at; }));
  }
  for (const c of chunks(cids, 100)) (await db.select('quotes', 'select=created_at,company_id&created_at=gte.' + t0 + '&company_id=in.(' + c.join(',') + ')&limit=2000').catch(() => [])).forEach((x) => (byCode[comps[x.company_id]] || []).forEach((s) => { const a = out[s.id]; if (a && within(s, x.created_at) && (!a.quote || x.created_at < a.quote)) a.quote = x.created_at; }));
  // invoiced orders in Unleashed (by day)
  for (const c of chunks(codes, 100)) (await db.select('sales_orders', 'select=customer_code,order_date,subtotal&is_return=eq.false&order_date=gte.' + t0.slice(0, 10) + '&customer_code=in.(' + c.map(q).join(',') + ')&limit=5000').catch(() => [])).forEach((o) => (byCode[o.customer_code] || []).forEach((s) => {
    const a = out[s.id], d = String(o.order_date).slice(0, 10); if (!a || d < String(s.sent_at).slice(0, 10) || Date.parse(d) - Date.parse(String(s.sent_at).slice(0, 10)) > days * 864e5) return;
    if (!a.order || d < a.order) a.order = d; a.orderTotal += Math.round(Number(o.subtotal) || 0);
  }));
  return out;
}

// Interest points for one e-mail received. Older campaigns count half after 60 days.
function points(s, a) {
  let p = 0;
  if (s.opened_at) p += 1;
  if (a && a.real) p += 4;
  if (a) p += Math.min(5, a.parts.length);
  if (a && a.lists.length) p += 5;
  // a quote or an order counts for the e-mail only when the person engaged with it first
  if (a && (a.real || a.parts.length) && a.quote) p += 8;
  if (a && (a.real || a.parts.length) && a.order) p += 10;
  if (s.unsubscribed_at) p -= 5;
  const age = s.sent_at ? (Date.now() - Date.parse(s.sent_at)) / 864e5 : 0;
  return age > 60 ? p / 2 : p;
}
const level = (score, received, opened) => (score >= 12 ? 'hot' : score >= 5 ? 'warm' : opened || score > 0 ? 'cool' : received >= 3 ? 'cold' : 'fresh');

// a person worth a phone call: clicked for real and looked at parts or built a list, but sent no quote and placed no order
const isHot = (a) => !!(a && a.real && (a.parts.length || a.lists.length) && !a.quote && !a.order);

module.exports = { markBots, activity, points, level, isHot };
