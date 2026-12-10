// B2B portal API: /api/portal?a=<action> (rewritten from /api/portal/<action>).
// Unleashed stays the source of truth for customers, prices, stock and orders. This function only:
//  - signs people in with an e-mailed link (no passwords),
//  - keeps the portal's own list of users and access requests (private blob portal/db.json),
//  - shows each approved customer the prices of their own Unleashed sell price tier and available stock,
//  - turns a cart into a Sales Order in Unleashed (status Parked, for the sales team to review).
// Costs never leave the server; nothing here reads cost fields.
const crypto = require('crypto');
const { readJson, writeJson, cached, nextNumber } = require('../lib/store');
const { ul, configured } = require('../lib/unleashed');
const { loginToken, verify, setSession, clearSession } = require('../lib/session');
const { authenticate } = require('../lib/auth');
const PS = require('../lib/portal-store');
const SDB = require('../lib/sessions-db');
const sdb = require('../lib/db');
const PROP = require('../lib/proposal');
const dbm = require('../lib/db');
const { hiddenSet } = require('../lib/hidden');
const vouchers = require('../lib/vouchers');
const { send, esc } = require('../lib/mail');
const { upsertContact } = require('../lib/hubspot');
const { notifyTeam, hubContact } = require('../lib/notify');
const { EMAIL, clean, readBody } = require('../lib/validate');

const ALLOWED = [/^https:\/\/(www\.)?maxzzdiesel\.com$/, /^https:\/\/maxzzdiesel(-[a-z0-9-]+)?\.vercel\.app$/];
const DB = 'portal/db.json';
const USED = 'portal/used-links.json';
const hits = new Map();

// PORTAL_ADMINS plus the team superadmins (Leise, Michael, marketing@), who see the portal as admins
const admins = () => (String(process.env.PORTAL_ADMINS || '') + ',' + String(process.env.TEAM_SUPERADMINS || 'admin@maxzzdiesel.com,michael@maxzzdiesel.com,marketing@maxzzdiesel.com')).toLowerCase().split(/[,\s]+/).filter(Boolean);
const isAdmin = (email) => !!email && admins().includes(email);
const liveOrders = () => process.env.PORTAL_ORDERS_LIVE === '1';
const base = (req) => process.env.SITE_URL || (process.env.VERCEL_ENV === 'production' ? 'https://www.maxzzdiesel.com' : 'https://' + (req.headers['x-forwarded-host'] || req.headers.host));

async function limited(req, key, max, windowMs) {
  if (PS.on()) { try { return await SDB.limited(req, key, max, windowMs); } catch (e) { console.error('rate limit db', e.message); } }
  const k = key + '|' + String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(), now = Date.now();
  const list = (hits.get(k) || []).filter((x) => now - x < windowMs);
  if (list.length >= max) return true;
  list.push(now); hits.set(k, list);
  if (hits.size > 5000) for (const [kk, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(kk);
  return false;
}
function originOk(req) { const o = req.headers.origin || ''; return !o || ALLOWED.some((re) => re.test(o)); }
async function loadDb() { if (PS.on()) return PS.loadDb(); return (await readJson(DB)) || { users: {}, accounts: {} }; }
// signs the person in: database session when PORTAL_DB=1, the signed cookie otherwise
async function startSession(req, res, email, user) { if (PS.on()) return SDB.create(req, res, 'customer', email, user && user.id); setSession(res, email); }
const money = (n) => Math.round(n * 100) / 100;
const id = () => crypto.randomBytes(8).toString('hex');

const whoami = (req) => authenticate(req);

const CAMP = require('../lib/campaigns');
const LISTP = require('../data/list-prices.json').prices || {};
// prices for one account: its Unleashed tier, or the default sell price (lowered by a live campaign: [price, stock, img, unit, normal price, campaign])
async function priceBook(account, admin) {
  const hid = admin ? new Set() : await hiddenSet();
  const camps = await CAMP.live().catch(() => []);
  const prod = await cached('portal/products.json', 10 * 60 * 1000);
  const stock = await cached('portal/stock.json', 10 * 60 * 1000);
  if (!prod) return null;
  const idx = account && account.tier ? (prod.tiers || []).findIndex((t) => String(t).toLowerCase() === String(account.tier).toLowerCase()) : -1;
  const out = {};
  for (const [code, p] of Object.entries(prod.items || {})) {
    if (hid.has(code)) continue;
    let price = idx >= 0 ? p.t[idx] : null;
    if (!(price > 0)) price = p.d;
    if (!(price > 0)) price = null; // zero or missing price shows "Ask us" and cannot be ordered
    const deal = camps.length && price != null ? CAMP.bestFor(camps, code, money(price)) : null;
    out[code] = [deal ? deal.price : price == null ? null : money(price), stock && stock.qty ? (stock.qty[code] ?? 0) : null, p.img || null, p.u || null, deal ? money(price) : null, deal ? deal.slug : null, deal ? (deal.stack ? 1 : 0) : 1];
  }
  return { tier: idx >= 0 ? prod.tiers[idx] : 'Default', at: prod.at, stockAt: stock && stock.at, items: out };
}

function orderMail(o, team) {
  return `<p>Order <b>${esc(o.number)}</b>${o.po ? ` · PO ${esc(o.po)}` : ''}</p>
<table width="100%" cellpadding="6" style="border-collapse:collapse;font-size:14px">${o.lines.map((l) =>
    `<tr style="border-bottom:1px solid #eef0f2"><td>${esc(l.code)}${team && l.backorder ? ' <b style="color:#c26a0a">BACKORDER (' + (l.stock || 0) + ' on hand)</b>' : ''}${team && l.price == null ? ' <b style="color:#c26a0a">PRICE TO CONFIRM</b>' : ''}<br><span style="color:#8a9097">${esc(l.name)}</span></td><td align="right" style="padding-left:16px;white-space:nowrap;vertical-align:top">${l.qty} × ${l.price == null ? 'price confirmed by sales' : '$' + l.price.toFixed(2)}</td></tr>`).join('')}
<tr><td><b>Total</b></td><td align="right"><b>$${o.total.toFixed(2)}</b></td></tr></table>`;
}

const A = {};

// someone from the Maxzz team: signed in to the admin (both steps) and still active there
async function teamMember(req) {
  try { const s = await SDB.lookup(req, 'admin'); if (!s || !s.mfaAt) return false;
    const r = await sdb.select('admins', 'select=active&email=eq.' + encodeURIComponent(s.email) + '&limit=1');
    return r[0] ? !!r[0].active : admins().includes(String(s.email).toLowerCase());
  } catch (e) { return false; }
}
// preview of a campaign that is not public yet (draft or waiting for approval), only for the team: /portal?preview=<slug>.
// It carries the campaign prices on the Default list price, so the team sees the page as a customer on that price would.
// categories whose list price is public (catalog category keys); PUBLIC_PRICE_CATS=off turns it off, or lists other keys
function publicPriceCats() { const v = String(process.env.PUBLIC_PRICE_CATS || 'tool,fluids').toLowerCase(); return new Set(v === 'off' ? [] : v.split(',').map((x) => x.trim()).filter(Boolean)); }
async function campaignPreview(req, out) {
  const slug = String(req.query.preview || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
  if (!slug) return null;
  const c = (await sdb.select('campaigns', 'select=*&slug=eq.' + encodeURIComponent(slug) + '&limit=1'))[0];
  // open with the team sign-in, or with the secret share link (?k=) a superadmin turned on for this campaign
  const k = String(req.query.k || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
  let shared = false;
  if (c && c.share_token && k && k.length === String(c.share_token).length) { try { shared = crypto.timingSafeEqual(Buffer.from(k), Buffer.from(String(c.share_token))); } catch (e) {} }
  if (!shared && !(await teamMember(req))) return { denied: true };
  if (!c) return { missing: true };
  c.items = await sdb.selectAll('campaign_products', 'select=code,value&campaign_id=eq.' + c.id);
  const hid = await hiddenSet(), prod = await cached('portal/products.json', 10 * 60 * 1000), items = (prod && prod.items) || {};
  const pub = { slug: c.slug, name: c.name, badge: c.badge || c.name, description: c.description || '', color: c.color || '#d32a37', banner: c.banner_url || '', starts_at: c.starts_at, ends_at: c.ends_at,
    pct: CAMP.topPct(c), upto: CAMP.mixed(c), open: CAMP.openPrice(c), vouchers: !!c.stack_vouchers, all: !!c.show_all, codes: c.items.map((i) => i.code).filter((x) => !hid.has(x)), preview: true, shared: shared, status: c.status };
  out.campaigns = out.campaigns.filter((x) => x.slug !== c.slug).concat([pub]);
  for (const code of pub.codes) { const p = items[code]; if (!p || !(p.d > 0)) continue; const deal = CAMP.bestFor([c], code, money(p.d)); if (deal) out.prices[code] = [deal.price, money(p.d)]; }
  return { ok: true, hidden: c.items.length - pub.codes.length };
}
// public: live campaigns (name, badge, which parts) and the price of the parts in the public-price categories
A.campaigns = async (req, res) => {
  res.setHeader('Cache-Control', req.query.preview ? 'private, no-store' : 'public, s-maxage=60, stale-while-revalidate=300');
  const out = { campaigns: await CAMP.publicList(await hiddenSet()).catch(() => []), prices: {} };
  try {
    // Public price: only the categories in PUBLIC_PRICE_CATS (tool sets and fluids). Every other part keeps its price for
    // identified customers. What goes out is the Default list price, with the live campaign price over it when there is one.
    const pubCats = publicPriceCats();
    if (pubCats.size) {
      const hid = await hiddenSet(), prod = await cached('portal/products.json', 10 * 60 * 1000), items = (prod && prod.items) || {}, camps = await CAMP.live().catch(() => []);
      const cat = (await require('../lib/catalog-live').rows()).rows || [];
      for (const r of cat) {
        const code = r[0]; if (!pubCats.has(String(r[2] || '').toLowerCase()) || hid.has(code)) continue;
        const p = items[code]; if (!p || !(p.d > 0)) continue;
        const d = money(p.d), deal = CAMP.bestFor(camps, code, d);
        out.prices[code] = deal ? [deal.price, d] : [d, null];
      }
    }
    // a campaign marked public_price shows the price of its parts to everyone (Default list price, campaign price over it)
    const openCamps = (await CAMP.live().catch(() => [])).filter(CAMP.openPrice);
    if (openCamps.length) {
      const hid = await hiddenSet(), prod = await cached('portal/products.json', 10 * 60 * 1000), items = (prod && prod.items) || {}, camps = await CAMP.live().catch(() => []);
      for (const c of openCamps) for (const i of c.items) {
        const code = i.code; if (out.prices[code] || hid.has(code)) continue;
        const p = items[code] || {};
        // list price = Default Sell Price; without one, the highest tier price (never below a tier); without any price in
        // Unleashed yet, the list price we were given for the part (data/list-prices.json)
        const list = p.d > 0 ? p.d : Math.max(0, ...(p.t || []).filter((v) => v > 0)) || Number(LISTP[code]) || 0;
        if (!(list > 0)) continue;
        const d = money(list), deal = CAMP.bestFor(camps, code, d);
        out.prices[code] = deal ? [deal.price, d] : [d, null];
      }
    }
  } catch (e) { console.error('public prices', e.message); }
  if (req.query.preview) { try { out.preview = await campaignPreview(req, out); } catch (e) { console.error('campaign preview', e.message); out.preview = { missing: true }; } }
  return res.json(out);
};
// public: product image URLs only (no prices), for the open storefront
A.images = async (req, res) => {
  const prod = await cached('portal/products.json', 30 * 60 * 1000);
  const out = {};
  const hid = await hiddenSet();
  for (const [code, p] of Object.entries((prod && prod.items) || {})) if (!hid.has(code) && p.img && /^https:\/\//.test(p.img)) out[code] = p.img;
  res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
  return res.json(out);
};

// read-only, admins only: the Unleashed product groups (names only) and the portal category each one maps to
A.groups = async (req, res) => {
  const w = await authenticate(req);
  if (!w || !w.admin) return res.status(401).json({ error: 'admins only' });
  const { category } = require('../lib/catalog-map');
  const d = await ul('ProductGroups', '', { timeoutMs: 20000 });
  const items = ((d && d.Items) || []).map((g) => { const c = category(g.GroupName); return { name: g.GroupName, parent: (g.ParentGroup && g.ParentGroup.GroupName) || null, modified: g.LastModifiedOn || null, portal: c ? c[1] : 'hidden' }; });
  return res.json({ count: items.length, items });
};

// configuration check without revealing any value
// "Bought together" map built daily from Unleashed sales history (product codes only).
A.related = async (req, res) => {
  const r = await cached('portal/related.json', 60 * 60 * 1000);
  const rel = Object.assign({}, (r && r.rel) || {});
  // parts linked by hand in the admin come first; the automatic ones fill what is left
  const man = {}, ex = {};
  try { if (dbm.configured()) { const by = man; (await dbm.selectAll('product_links', 'select=code,related_code,pos,excluded&order=pos')).forEach((x) => { const t = x.excluded ? ex : by; (t[x.code] = t[x.code] || []).push(x.related_code); });
    Object.keys(ex).forEach((c) => { if (Array.isArray(rel[c])) rel[c] = rel[c].filter((a) => ex[c].indexOf(Array.isArray(a) ? a[0] : a) < 0); }); Object.keys(by).forEach((c) => { const auto = Array.isArray(rel[c]) ? rel[c] : []; rel[c] = by[c].concat(auto.filter((a) => by[c].indexOf(Array.isArray(a) ? a[0] : a) < 0)).slice(0, 12); }); } } catch (e) { console.error('related links', e.message); }
  res.setHeader('Cache-Control', 'public, max-age=600');
  return res.json({ rel, man, ex });
};
A.health = async (req, res) => {
  let db = 'ok';
  try { if (PS.on()) await dbm.select('sequences', 'select=name&limit=1'); else await readJson(DB); } catch (e) { db = 'error: ' + String(e && (e.name + ' ' + e.message)).slice(0, 160); }
  return res.json({ ok: db === 'ok' }); // no detail on a public endpoint
};

// ---- sign in -------------------------------------------------------------
A.login = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  if (await limited(req, 'login', 6, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const email = clean(readBody(req).email, 160).toLowerCase();
  if (!EMAIL.test(email)) return res.status(400).json({ error: 'email' });
  const u = PS.on() ? (await PS.loadOne(email)).user : (await loadDb()).users[email];
  const ok = isAdmin(email) || (u && u.status === 'approved');
  // Preview only, and only when PORTAL_PREVIEW_LOGIN=1 is set on purpose: sign in without the e-mail step.
  // Off by default because preview URLs are public unless Vercel Deployment Protection is on. Production always e-mails.
  if (ok && process.env.VERCEL_ENV === 'preview' && process.env.PORTAL_PREVIEW_LOGIN === '1') {
    await startSession(req, res, email, u);
    return res.json({ ok: true, direct: true });
  }
  if (ok) {
    const link = base(req) + '/api/portal/verify?t=' + encodeURIComponent(PS.on() ? await SDB.newLink(email) : loginToken(email));
    await send(email, 'Your Maxzz Diesel sign-in link', 'Sign in to the Maxzz B2B portal',
      '<p>Use the button below to sign in. The link works once and expires in 20 minutes.</p><p style="color:#8a9097;font-size:13px">If you did not ask for it, you can ignore this e-mail.</p>',
      { url: link, label: 'Sign in' }, { name: u && u.name, greet: true });
  }
  // same answer either way, so the form does not reveal who has an account
  return res.json({ ok: true, pending: !!(u && u.status === 'pending') });
};

const usedLinks = new Map();
A.verify = async (req, res) => {
  const t = String(req.query.t || '');
  if (PS.on()) {
    // opening the link only checks it; the sign-in itself needs a click (POST), so mail scanners cannot burn it
    const ok = await SDB.peekLink(t).catch(() => null);
    res.statusCode = 302; res.setHeader('Location', ok ? '/portal?lt=' + encodeURIComponent(t) : '/portal?e=link'); return res.end();
  }
  const p = verify(t);
  if (!p || p.k !== 'login' || !p.n || usedLinks.has(p.n)) { res.statusCode = 302; res.setHeader('Location', '/portal?e=link'); return res.end(); }
  // single use across every server instance: the link's nonce is recorded in the private store on first use
  try {
    const used = (await readJson(USED)) || {}, now = Date.now();
    if (used[p.n]) { usedLinks.set(p.n, now); res.statusCode = 302; res.setHeader('Location', '/portal?e=link'); return res.end(); }
    for (const k of Object.keys(used)) if (used[k] < now) delete used[k];
    used[p.n] = p.exp; await writeJson(USED, used);
  } catch (e) { console.error('used-links store', e && e.message); }
  usedLinks.set(p.n, Date.now()); if (usedLinks.size > 2000) usedLinks.clear();
  const db = await loadDb();
  const u = db.users[p.e];
  if (!isAdmin(p.e) && !(u && u.status === 'approved')) { res.statusCode = 302; res.setHeader('Location', '/portal?e=access'); return res.end(); }
  setSession(res, p.e);
  res.statusCode = 302; res.setHeader('Location', '/portal'); return res.end();
};

A.confirm = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req) || !PS.on()) return res.status(405).json({ error: 'method' });
  if (await limited(req, 'confirm', 20, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const link = await SDB.useLink(clean(readBody(req).t, 100));
  if (!link || link.kind !== 'customer') return res.status(400).json({ error: 'link' });
  const { user, account } = await PS.loadOne(link.email);
  if (!isAdmin(link.email) && !(user && user.status === 'approved' && account && account.status === 'approved')) return res.status(403).json({ error: 'access' });
  await startSession(req, res, link.email, user);
  return res.json({ ok: true });
};
// ---- invitation: the link opens a welcome page; acceptance of the published terms creates the session
A['invite-info'] = async (req, res) => {
  if (!PS.on()) return res.status(404).json({ error: 'off' });
  const l = await SDB.peekLink(clean(req.query.t, 100));
  if (!l || l.kind !== 'invite') return res.status(400).json({ error: 'link' });
  const { user, account } = await PS.loadOne(l.email);
  const t = (await dbm.select('terms_versions', 'select=version,body&status=eq.published&limit=1'))[0];
  if (!user || !account || !t) return res.status(400).json({ error: 'link' });
  return res.json({ company: account.company, name: user.name || '', email: l.email, terms: t });
};
A.accept = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req) || !PS.on()) return res.status(405).json({ error: 'method' });
  if (await limited(req, 'accept', 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const b = readBody(req);
  if (b.agree !== true) return res.status(400).json({ error: 'Please accept the terms to continue.' });
  const tok = clean(b.t, 100), l = await SDB.peekLink(tok);
  if (!l || l.kind !== 'invite') return res.status(400).json({ error: 'link' });
  const t = (await dbm.select('terms_versions', 'select=version&status=eq.published&limit=1'))[0];
  const { user, account } = await PS.loadOne(l.email);
  if (!t || !user || !account) return res.status(400).json({ error: 'link' });
  if (!(await SDB.useLink(tok))) return res.status(400).json({ error: 'link' });
  const now = new Date().toISOString();
  await dbm.update('users', 'id=eq.' + user.id, { status: 'approved', terms_version: t.version, terms_accepted_at: now, name: clean(b.name, 120) || user.name || null });
  await dbm.update('companies', 'id=eq.' + account.id, { status: 'active', approved_by: 'invite', approved_at: now });
  await PS.audit(l.email, 'invite.accept', 'company', account.id, null, { terms: t.version });
  await SDB.create(req, res, 'customer', l.email, user.id);
  return res.json({ ok: true });
};
A.logout = async (req, res) => { if (req.method !== 'POST') return res.status(405).json({ error: 'method' }); if (PS.on()) await SDB.end(req, res, 'customer'); else clearSession(res); return res.json({ ok: true }); };

A.me = async (req, res) => {
  const w = await whoami(req);
  if (!w) return res.status(401).json({ error: 'login' });
  const acc = w.account;
  return res.json({
    email: w.email, admin: w.admin, name: w.user ? w.user.name : '', phone: w.user ? (w.user.phone || '') : '', role: w.user ? w.user.role : 'admin',
    account: acc ? { company: acc.company, customer: acc.customerName || '', code: acc.customerCode || '', status: acc.status, ship: acc.ship || null } : null,
    ordersLive: liveOrders()
  });
};


// A new access request also opens a prospect customer in Unleashed, so approval links to it instead of retyping the company.
// On by default in production; on previews only with ACCESS_TO_UNLEASHED=1 (keeps tests out of the real Unleashed). ACCESS_TO_UNLEASHED=0 turns it off.
const prospectOn = () => configured() && process.env.ACCESS_TO_UNLEASHED !== '0' && (process.env.ACCESS_TO_UNLEASHED === '1' || process.env.VERCEL_ENV === 'production');
const { findCustomerByEmail } = require('../lib/unleashed');
async function createProspect(f) {
  const t = new Date(), code = 'WEB' + String(t.getFullYear()).slice(2) + ('0' + (t.getMonth() + 1)).slice(-2) + ('0' + t.getDate()).slice(-2) + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
  const guid = crypto.randomUUID(), parts = f.name.split(/\s+/);
  const where = [f.city, f.state, f.zip, f.country].filter(Boolean).join(', ');
  const body = { Guid: guid, CustomerCode: code, CustomerName: f.company.slice(0, 100), ContactFirstName: parts[0] || '', ContactLastName: parts.slice(1).join(' '),
    Email: f.email, PhoneNumber: f.phone, Notes: ['Website B2B access request, pending approval.', f.type, where, f.notes].filter(Boolean).join(' | ').slice(0, 500) };
  await ul('Customers/' + guid, '', { method: 'POST', body, timeoutMs: 15000 });
  return { code, guid };
}

// ---- access request ------------------------------------------------------
A.request = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  const b = readBody(req);
  if (b.hp) return res.json({ ok: true });
  if (await limited(req, 'request', 4, 60 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const f = { name: clean(b.name, 120), company: clean(b.company, 160), email: clean(b.email, 160).toLowerCase(), phone: clean(b.phone, 40),
    country: clean(b.country, 60), state: clean(b.state, 60), city: clean(b.city, 80), zip: clean(b.zip, 12), type: clean(b.type, 80), customerNumber: clean(b.customerNumber, 40), notes: clean(b.notes, 800) };
  if (!f.name || !f.company || !EMAIL.test(f.email) || f.phone.replace(/\D/g, '').length < 7) return res.status(400).json({ error: 'missing fields' });
  const prior = PS.on() ? (await PS.loadOne(f.email)).user : (await loadDb()).users[f.email];
  // asked to receive promotions and news: kept with where the consent came from
  if (b.optin === true && dbm.configured()) await dbm.insert('email_optins', [{ email: f.email, source: 'access request' }], { onConflict: 'email', ignoreDuplicates: true }).catch((e) => console.error('optin', e.message));
  if (prior && prior.status !== 'rejected') return res.json({ ok: true, already: prior.status });
  let prospect = null;
  if (prospectOn() && !f.customerNumber) {
    try {
      try { prospect = await findCustomerByEmail(f.email); } catch (e) { console.error('unleashed email lookup failed', e.message); }
      if (!prospect) prospect = await createProspect(f);
      f.customerNumber = prospect.code;
      f.notes = [(prospect.existing ? 'Existing Unleashed customer found by email: ' + prospect.code + ' (' + prospect.name + ')' : 'Unleashed prospect created by the website: ' + prospect.code), f.notes].filter(Boolean).join(' | ');
    }
    catch (e) { console.error('unleashed prospect', e.message); }
  }
  await require('../lib/visitors').tagVisitor(clean(b.visitor, 40), f.email);
  if (PS.on()) await PS.createRequest(f);
  else {
  const db = await loadDb();
  const accId = id();
  db.accounts[accId] = { id: accId, company: f.company, country: f.country, state: f.state, city: f.city, type: f.type, customerNumber: f.customerNumber, notes: f.notes, status: 'pending', created: Date.now() };
  db.users[f.email] = { email: f.email, name: f.name, phone: f.phone, role: 'owner', account: accId, status: 'pending', created: Date.now() };
  await writeJson(DB, db);
  }
  // Max Control is the CRM (the request is a deal there); HubSpot only receives the contact, best effort
  try { await upsertContact({ email: f.email, name: f.name, phone: f.phone, company: f.company }); } catch (e) { console.error('hubspot contact', e.message); }
  await send(f.email, 'We received your Maxzz B2B portal request', 'Request received',
    `<p>Thanks for asking for access to the Maxzz Diesel B2B portal.</p><p>Our team reviews every account to connect it to your price list. You will get an e-mail as soon as it is approved, usually within one business day.</p>`, null, { name: f.name });
  await notifyTeam('New B2B access request: ' + f.company, 'New B2B access request from the website',
    [['Company', f.company], ['Contact', f.name], ['Email', f.email], ['Phone', f.phone], ['Location', [f.type, f.city, f.state, f.country].filter(Boolean).join(' · ')],
      ['Unleashed', f.customerNumber ? (prospect ? (prospect.existing ? 'Existing customer ' : 'Prospect created ') : 'Says customer ') + f.customerNumber : 'Not created'], ['Notes', f.notes]],
    [{ label: 'Review in Max Control', url: base(req) + '/admin?tab=clients' }]);
  return res.json({ ok: true });
};

// ---- prices, stock, orders -----------------------------------------------
A.prices = async (req, res) => {
  const w = await whoami(req);
  if (!w) return res.status(401).json({ error: 'login' });
  if (!w.admin && !(w.account && w.account.status === 'approved')) return res.status(403).json({ error: 'pending' });
  const book = await priceBook(w.account, w.admin);
  if (!book) return res.status(503).json({ error: 'catalog syncing' });
  res.setHeader('Cache-Control', 'private, no-store');
  // stock is internal: only the team gets quantities
  if (!w.admin) { const items = {}; for (const [c, p] of Object.entries(book.items)) { const q = p.slice(); q[1] = null; items[c] = q; } return res.json({ tier: book.tier, at: book.at, items }); }
  return res.json(book);
};

// the customer's usual parts from their Unleashed invoices (last 2 years), only parts they can see and buy, and their rep
A.usual = async (req, res) => {
  const w = await whoami(req);
  if (!w) return res.status(401).json({ error: 'login' });
  if (!(w.account && w.account.status === 'approved' && w.account.customerCode)) return res.json({ parts: [], rep: null });
  const [rows, book, ulc] = await Promise.all([dbm.rpc('portal_usual', { p_code: w.account.customerCode }).catch(() => []), priceBook(w.account, false), dbm.select('ul_customers', 'select=salesperson&code=eq.' + encodeURIComponent(w.account.customerCode) + '&limit=1').catch(() => [])]);
  const items = (book && book.items) || {};
  const parts = (rows || []).filter((r) => r && r.code && !/CORE$/i.test(r.code) && items[r.code]).slice(0, 12).map((r) => ({ code: r.code, n: r.n, q: Math.max(1, Math.min(999, Number(r.q) || 1)), last: r.last }));
  res.setHeader('Cache-Control', 'private, no-store');
  return res.json({ parts, rep: (ulc[0] && ulc[0].salesperson) || null });
};

// price a cart the way the order will, then check a voucher against it (the browser only says which code and which parts)
async function cartSubtotal(w, rawLines) {
  const book = await priceBook(w.account, w.admin); let sub = 0, ok = 0;
  if (!book) return null;
  for (const l of (Array.isArray(rawLines) ? rawLines : []).slice(0, 200)) {
    const p = l && book.items[clean(l.code, 60)]; if (!p || p[0] == null) continue;
    const v = p[0] * Math.min(9999, Math.max(1, parseInt(l.qty, 10) || 0));
    sub += v; if (p[6] !== 0) ok += v;
  }
  return { sub: money(sub), eligible: money(ok) };
}
// a campaign that does not take vouchers keeps its parts out of the voucher base
const NO_STACK = 'Vouchers do not apply to campaign prices.';
// Max Rewards: balance, level, history and the reward list. Real numbers for approved customers once the program is on; admins always see them.
A.rewards = async (req, res) => {
  if (!PS.on()) return res.json({ enabled: false, preview: true });
  const w = await whoami(req);
  if (!w) return res.status(401).json({ error: 'login' });
  const rw = require('../lib/rewards');
  const cid = w.account && w.account.status === 'approved' ? w.account.id : null;
  const s = await rw.summary(cid);
  if (!s.enabled && !w.admin) return res.json({ enabled: false, preview: true, catalog: s.catalog });
  return res.json(Object.assign(s, { preview: !s.enabled, company: !!cid }));
};
A['rewards-redeem'] = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req) || !PS.on()) return res.status(405).json({ error: 'method' });
  const w = await whoami(req);
  if (!w || !w.account || w.account.status !== 'approved') return res.status(w ? 403 : 401).json({ error: 'login' });
  if (await limited(req, 'redeem', 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const r = await require('../lib/rewards').redeem(w.account.id, clean(readBody(req).id, 20), w.email);
  return res.status(r.error ? 400 : 200).json(r);
};
A['voucher-check'] = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req) || !PS.on()) return res.status(405).json({ error: 'method' });
  const w = await whoami(req);
  if (!w || !w.account || w.account.status !== 'approved') return res.status(w ? 403 : 401).json({ error: 'login' });
  if (await limited(req, 'voucher', 30, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const b = readBody(req), cs = await cartSubtotal(w, b.lines);
  if (cs == null) return res.status(503).json({ error: 'catalog syncing' });
  const sub = cs.sub;
  if (!(cs.eligible > 0) && sub > 0) return res.status(200).json({ ok: false, error: NO_STACK });
  const r = await vouchers.evaluate(clean(b.code, 40), w.account.id, cs.eligible);
  if (!r.ok) return res.status(200).json({ ok: false, error: r.error });
  return res.json({ ok: true, code: r.voucher.code, discount: r.discount, subtotal: sub, total: money(sub - r.discount), description: (r.voucher.description || '') + (cs.eligible < sub ? (r.voucher.description ? '. ' : '') + 'Campaign parts are not included.' : '') });
};
A.orders = async (req, res) => {
  const w = await whoami(req);
  if (!w || !w.account) return res.status(w ? 403 : 401).json({ error: 'login' });
  const list = PS.on() ? await PS.listOrders(w.account.id) : ((await readJson('portal/orders/' + w.account.id + '.json')) || []);
  // refresh status of recent live orders from Unleashed
  if (configured()) {
    let changed = false;
    const todo = list.slice(0, 10).filter((o) => o.guid && !['Completed', 'Deleted'].includes(o.status) && Date.now() - (o.checked || 0) >= 5 * 60 * 1000);
    const budget = new Promise((r) => setTimeout(r, 8000));
    await Promise.race([budget, Promise.all(todo.map(async (o) => {
      try {
        const so = await ul('SalesOrders/' + o.guid, '', { timeoutMs: 8000 });
        const st = so && (so.OrderStatus || (so.Items && so.Items[0] && so.Items[0].OrderStatus));
        if (st && st !== o.status) { o.history = (o.history || []).concat([{ s: st, at: Date.now() }]); o.status = st; }
        if (so && so.OrderNumber) o.unleashedNumber = so.OrderNumber;
        o.checked = Date.now(); changed = true;
        if (PS.on()) await PS.updateOrderStatus(o.id, o.status, o.unleashedNumber).catch((e2) => console.error('order status save', e2.message));
      } catch (e) { console.error('order status', e.message); }
    }))]);
    if (changed && !PS.on()) await writeJson('portal/orders/' + w.account.id + '.json', list).catch(() => {});
  }
  res.setHeader('Cache-Control', 'private, no-store');
  return res.json({ orders: list });
};

A.quotes = async (req, res) => {
  const w = await whoami(req);
  if (!w) return res.status(401).json({ error: 'login' });
  const key = 'portal/quotes/' + crypto.createHash('sha256').update(w.email).digest('hex').slice(0, 24) + '.json';
  const list = PS.on() ? (await PS.listQuotes(w.user ? w.user.id : null, w.email)) : ((await readJson(key)) || []);
  // refresh status of recent quotes that also went to Unleashed
  if (configured()) {
    let changed = false;
    const todo = list.slice(0, 10).filter((q) => q.ulGuid && !['Completed', 'Deleted'].includes(q.ulStatus) && Date.now() - (q.checked || 0) >= 5 * 60 * 1000);
    const budget = new Promise((r) => setTimeout(r, 8000));
    await Promise.race([budget, Promise.all(todo.map(async (q) => {
      try {
        // the request lives in Unleashed as a Parked sales order; older ones may be real quotes
        let sq = null; try { sq = await ul('SalesOrders/' + q.ulGuid, '', { timeoutMs: 8000 }); } catch (e0) { sq = null; }
        if (!sq || !sq.OrderStatus) sq = await ul('SalesQuotes/' + q.ulGuid, '', { timeoutMs: 8000 });
        const st = sq && (sq.OrderStatus || sq.QuoteStatus);
        if (st && st !== q.ulStatus) { q.history = (q.history || []).concat([{ s: st, at: Date.now() }]); q.ulStatus = st; }
        if (sq && sq.QuoteExpiryDate) q.expires = sq.QuoteExpiryDate;
        q.checked = Date.now(); changed = true;
        if (PS.on()) await PS.updateQuoteStatus(q.id, q.ulStatus || 'Sent').catch((e2) => console.error('quote status save', e2.message));
      } catch (e) {
        // gone from Unleashed as both order and quote (deleted there): close it here so it is not asked again on every visit
        if (/\b404\b/.test(e.message)) { q.ulStatus = 'Deleted'; q.history = (q.history || []).concat([{ s: 'Deleted', at: Date.now() }]); q.checked = Date.now(); changed = true; if (PS.on()) await PS.updateQuoteStatus(q.id, 'Deleted').catch(() => {}); }
        else console.error('quote status', e.message);
      }
    }))]);
    if (changed && !PS.on()) await writeJson(key, list).catch(() => {});
  }
  try { // a proposal the team sent for this request decides what the customer sees
    const ids = list.map((q) => q.id).filter((x) => /^[A-Za-z0-9-]+$/.test(String(x || '')));
    if (ids.length && PS.on()) {
      const ps = await sdb.select('proposals', 'select=*&ref=in.(' + ids.join(',') + ')'), by = {}; ps.forEach((p) => { by[p.ref] = p; });
      list.forEach((q) => { const p = by[q.id]; if (p && p.status !== 'draft') q.prop = { status: p.status === 'sent' && p.valid_until && Date.parse(p.valid_until) < Date.now() ? 'expired' : p.status, token: p.token, doc: p.doc_type, detail: PROP.view(p) }; });
    }
    // no proposal: a manual move of the CRM deal still moves what the customer sees (Unleashed status stays the floor, nothing is written there)
    const open = list.filter((q) => !q.prop && /^[A-Za-z0-9-]+$/.test(String(q.id || '')) && /^(Parked|Draft)$/.test(String(q.ulStatus || ''))).map((q) => q.id);
    if (open.length && PS.on()) {
      const ds = await sdb.select('crm_deals', 'select=ref,stage&ref=in.(' + open.join(',') + ')'), st = {}; ds.forEach((d) => { st[d.ref] = d.stage; });
      list.forEach((q) => { const g = st[q.id]; if (q.prop || !g) return; if (g === 'quote' || g === 'negotiation') q.prop = { status: 'sent' }; else if (g === 'won') q.prop = { status: 'accepted' }; else if (g === 'lost') q.prop = { status: 'closed' }; });
    }
  } catch (e) { console.error('quote proposals', e.message); }
  const acc = w.account || {}, usr = w.user || {};
  list.forEach((q) => { q.who = { name: usr.name || '', email: w.email, phone: usr.phone || acc.phone || '', company: acc.company || acc.name || '', code: acc.customerCode || '' }; });
  res.setHeader('Cache-Control', 'private, no-store');
  return res.json({ quotes: list });
};

// ---- proposals: the customer opens the link from the e-mail (a long random token is the key), reviews, confirms delivery and accepts
const tokenOk = (t) => /^[A-Za-z0-9_-]{20,64}$/.test(String(t || ''));
A.proposal = async (req, res) => {
  const t = String(req.query.t || ''); if (!tokenOk(t)) return res.status(404).json({ error: 'not found' });
  if (await limited(req, 'proposal', 60, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const row = (await sdb.select('proposals', 'select=*&token=eq.' + encodeURIComponent(t) + '&limit=1'))[0];
  if (!row || row.status === 'draft') return res.status(404).json({ error: 'not found' });
  res.setHeader('Cache-Control', 'private, no-store');
  // what we already know about this customer, so the page opens with their data filled in for them to confirm or edit
  const pre = { contact: { name: row.contact_name || '', email: row.contact_email || '', phone: row.contact_phone || '' }, ship: row.ship || null, bill: null, billSame: true };
  try {
    if (PS.on() && row.contact_email) {
      const u = (await sdb.select('users', 'select=company_id,name,phone&email=eq.' + encodeURIComponent(String(row.contact_email).toLowerCase()) + '&limit=1'))[0];
      if (u) { if (!pre.contact.name) pre.contact.name = u.name || ''; if (!pre.contact.phone) pre.contact.phone = u.phone || ''; const ad = await addrOf(u.company_id); if (!pre.ship && ad.ship) pre.ship = adrRow(ad.ship); if (ad.bill) { pre.bill = adrRow(ad.bill); pre.billSame = adrKey(pre.bill) === adrKey(adrRow(ad.ship)); } }
    }
  } catch (e) { console.error('proposal prefill', e.message); }
  const acc = row.accepted || null;
  return res.json({ proposal: PROP.view(row), prefill: pre, acceptedAt: row.accepted_at || null, acceptedShip: acc && acc.ship || null });
};
A['proposal-pdf'] = async (req, res) => {
  const t = String(req.query.t || ''); if (!tokenOk(t)) return res.status(404).json({ error: 'not found' });
  if (await limited(req, 'proposal-pdf', 30, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const row = (await sdb.select('proposals', 'select=*&token=eq.' + encodeURIComponent(t) + '&limit=1'))[0];
  if (!row || row.status === 'draft') return res.status(404).json({ error: 'not found' });
  const buf = await require('../lib/proposal-pdf').build(PROP.view(row));
  res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', 'attachment; filename="' + String(row.number).replace(/[^A-Za-z0-9._-]/g, '') + '.pdf"'); res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).end(buf);
};
A['proposal-accept'] = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  const b = readBody(req), t = String(b.t || ''); if (!tokenOk(t)) return res.status(404).json({ error: 'not found' });
  if (await limited(req, 'proposal-accept', 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const row = (await sdb.select('proposals', 'select=*&token=eq.' + encodeURIComponent(t) + '&limit=1'))[0];
  if (!row || row.status === 'draft') return res.status(404).json({ error: 'not found' });
  if (row.status === 'accepted') return res.json({ ok: true, already: true });
  if (row.status !== 'sent' || (row.valid_until && Date.parse(row.valid_until) < Date.now())) return res.status(410).json({ error: 'This proposal is no longer open. Contact us and we will send an updated one.' });
  const s = b.ship || {}, ship = { name: clean(s.name, 120) || row.customer_name || '', street: clean(s.street, 160), city: clean(s.city, 80), state: clean(s.state, 60), zip: clean(s.zip, 20), country: clean(s.country, 60) || 'United States', method: clean(s.method, 60) };
  const pickup = /will call|pick/i.test(ship.method);
  if (!pickup && (!ship.street || !ship.city)) return res.status(400).json({ error: 'Please fill in the street address and city.' });
  if (!b.agree) return res.status(400).json({ error: 'Please confirm that you accept the proposal.' });
  const ct = b.contact || {}, contact = { name: clean(ct.name, 120), phone: clean(ct.phone, 40), email: row.contact_email || '' };
  if (!contact.name) return res.status(400).json({ error: 'Please enter your name.' });
  const bill = b.billSame === false ? ADR(b.bill) : null;
  if (b.billSame === false && (!bill.street || !bill.city)) return res.status(400).json({ error: 'Billing address needs a street and a city.' });
  const now = new Date().toISOString(), acc = { at: now, ship, bill, contact, po: clean(b.po, 60), note: clean(b.note, 600) };
  await sdb.update('proposals', 'id=eq.' + row.id, { status: 'accepted', accepted: acc, accepted_at: now, ship, updated_at: now });
  const view = PROP.view(Object.assign({}, row, { ship }));
  let un = null; try { un = await PROP.placeInUnleashed(row, ship); } catch (e) { console.error('proposal unleashed', e.message); un = { error: e.message }; }
  try {
    const d = row.deal_id && (await sdb.select('crm_deals', 'select=id,owner&id=eq.' + row.deal_id + '&limit=1'))[0];
    if (d) {
      await sdb.update('crm_deals', 'id=eq.' + d.id, { stage: 'won', stage_at: now, updated_at: now, closed_at: now, value: view.total });
      await sdb.insert('crm_activities', [{ deal_id: d.id, kind: 'stage', body: 'Customer accepted ' + row.number + ' online. ' + (un && un.placed ? 'Unleashed order is now Placed.' : 'Unleashed was NOT updated (' + ((un && (un.reason || un.error)) || 'unknown') + '): place the order in Unleashed by hand.'), created_by: 'customer' }]).catch(() => {});
    }
  } catch (e) { console.error('proposal deal', e.message); }
  try { if (PS.on()) await PS.updateQuoteStatus(row.number, 'Accepted'); } catch (e) {}
  const where = [ship.street, ship.city, ship.state, ship.zip, ship.country].filter(Boolean).join(', ');
  send('sales@maxzzdiesel.com', 'Proposal ' + row.number + ' accepted', 'Proposal accepted', PROP.emailTable(view) + '<p>Contact: ' + esc(contact.name) + (contact.phone ? ' · ' + esc(contact.phone) : '') + (contact.email ? ' · ' + esc(contact.email) : '') + (acc.po ? '<br>PO: ' + esc(acc.po) : '') + '<br>Ship to: ' + esc(where || 'will call') + (ship.method ? ' · ' + esc(ship.method) : '') + (bill ? '<br>Bill to: ' + esc([bill.name, bill.street, bill.city, bill.state, bill.zip, bill.country].filter(Boolean).join(', ')) : '<br>Bill to: same as delivery') + '</p>' + (acc.note ? '<p>Customer note: ' + esc(acc.note) + '</p>' : '') + '<p><b>Unleashed:</b> ' + (un && un.placed ? 'order placed.' : 'not updated, place the order by hand.') + '</p>', null, { internal: true }).catch(() => {});
  if (row.contact_email) send(row.contact_email, 'We received your acceptance of ' + row.number, 'Thank you', PROP.emailTable(view) + '<p>We are preparing your order and will confirm the ship date.</p>', null, { name: row.contact_name }).catch(() => {});
  return res.json({ ok: true, placed: !!(un && un.placed) });
};

// ---- My account: the customer sees and edits their own contact, delivery and billing address.
// Company name, customer number, price list and sign-in e-mail stay with the team (a change request goes to them).
// Nothing is written to Unleashed from here: the team gets an e-mail when an address changes and updates the customer there.
const ADR = (a) => ({ name: clean(a && a.name, 120), street: clean(a && a.street, 160), city: clean(a && a.city, 80), state: clean(a && a.state, 60), zip: clean(a && a.zip, 20), country: clean(a && a.country, 60) });
const adrKey = (a) => [a.name, a.street, a.city, a.state, a.zip, a.country].map((x) => String(x || '').trim().toLowerCase()).join('|');
const adrRow = (a) => (a ? { name: a.name || '', street: a.street || '', city: a.city || '', state: a.state || '', zip: a.zip || '', country: a.country || '' } : { name: '', street: '', city: '', state: '', zip: '', country: '' });
async function addrOf(companyId) {
  const rows = await sdb.select('addresses', 'select=*&company_id=eq.' + companyId + '&is_default=eq.true&order=updated_at.desc');
  return { ship: rows.find((r) => r.kind === 'shipping') || null, bill: rows.find((r) => r.kind === 'billing') || null };
}
A.account = async (req, res) => {
  const w = await whoami(req); if (!w) return res.status(401).json({ error: 'login' });
  const acc = w.account;
  if (!acc || !w.user || !PS.on()) return res.json({ editable: false, profile: { name: (w.user && w.user.name) || '', email: w.email, phone: (w.user && w.user.phone) || '' } });
  const ad = await addrOf(acc.id);
  const ship = adrRow(ad.ship), bill = adrRow(ad.bill);
  return res.json({ editable: true, profile: { name: w.user.name || '', email: w.email, phone: w.user.phone || '', since: w.user.created || 0 },
    company: { name: acc.company, code: acc.customerCode || '', status: acc.status, tier: acc.tier || '', terms: acc.terms || '', since: acc.created || 0 },
    ship, bill, billSame: !ad.bill || adrKey(ship) === adrKey(bill) });
};
A['account-save'] = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  const w = await whoami(req); if (!w) return res.status(401).json({ error: 'login' });
  if (!w.account || !w.user || !PS.on()) return res.status(400).json({ error: 'This account is managed by the team.' });
  if (await limited(req, 'account-save', 30, 15 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const b = readBody(req), name = clean(b.name, 120), phone = clean(b.phone, 40);
  if (!name) return res.status(400).json({ error: 'Please enter your name.' });
  const ship = ADR(b.ship); if (!ship.street || !ship.city) return res.status(400).json({ error: 'Delivery address needs a street and a city.' });
  const bill = b.billSame ? ship : ADR(b.bill); if (!b.billSame && (!bill.street || !bill.city)) return res.status(400).json({ error: 'Billing address needs a street and a city.' });
  const acc = w.account, before = await addrOf(acc.id), now = new Date().toISOString();
  const put = async (kind, a, old) => {
    if (old) return sdb.update('addresses', 'id=eq.' + old.id, Object.assign({}, a, { updated_at: now, confirmed_at: now }));
    return sdb.insert('addresses', [Object.assign({ company_id: acc.id, kind, is_default: true, origin: 'portal', confirmed_at: now }, a)]);
  };
  await sdb.update('users', 'id=eq.' + w.user.id, { name, phone: phone || null, updated_at: now });
  await put('shipping', ship, before.ship); await put('billing', bill, before.bill);
  const shipChanged = adrKey(adrRow(before.ship)) !== adrKey(ship), billChanged = adrKey(adrRow(before.bill)) !== adrKey(bill);
  await PS.audit(w.email, 'customer.account.save', 'company', acc.id, { name: w.user.name, phone: w.user.phone, ship: adrRow(before.ship), bill: adrRow(before.bill) }, { name, phone, ship, bill });
  if (shipChanged || billChanged) {
    const line = (a) => [a.name, a.street, a.city, [a.state, a.zip].filter(Boolean).join(' '), a.country].filter(Boolean).join(', ');
    notifyTeam('Customer updated an address · ' + acc.company, 'Address updated in the portal',
      [['Company', acc.company], ['Customer', acc.customerCode || ''], ['By', name + ' · ' + w.email], shipChanged ? ['New delivery address', line(ship)] : null, billChanged ? ['New billing address', line(bill)] : null,
        ['Next step', 'Update the customer in Unleashed.']], []).catch(() => {});
  }
  return res.json({ ok: true, profile: { name, phone } });
};
A['account-request'] = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  const w = await whoami(req); if (!w) return res.status(401).json({ error: 'login' });
  if (await limited(req, 'account-request', 6, 60 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const text = clean(readBody(req).text, 1200); if (text.length < 5) return res.status(400).json({ error: 'Tell us what to change.' });
  await notifyTeam('Account change request · ' + ((w.account && w.account.company) || w.email), 'Change request from the customer area',
    [['Company', (w.account && w.account.company) || ''], ['Customer', (w.account && w.account.customerCode) || ''], ['From', ((w.user && w.user.name) || '') + ' · ' + w.email], ['Request', text]], []);
  return res.json({ ok: true });
};

A.order = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  const w = await whoami(req);
  if (!w || !w.account || w.account.status !== 'approved') return res.status(w ? 403 : 401).json({ error: 'login' });
  if (await limited(req, 'order', 10, 60 * 60 * 1000)) return res.status(429).json({ error: 'too many requests' });
  const b = readBody(req);
  const book = await priceBook(w.account, w.admin);
  const prod = await cached('portal/products.json', 10 * 60 * 1000);
  const names = {}; const cat = await cached('catalog/live.json', 30 * 60 * 1000);
  (cat || []).forEach((r) => { names[r[0]] = r[1]; });
  const lines = [];
  const key = 'portal/orders/' + w.account.id + '.json';
  const idem = clean(b.idem, 60) || (PS.on() ? crypto.randomUUID() : '');
  if (idem) { const prev = PS.on() ? await PS.findOrderByIdem(w.account.id, idem) : ((await readJson(key)) || []).find((x) => x.idem === idem); if (prev) return res.json({ ok: true, order: prev }); }
  for (const l of (Array.isArray(b.lines) ? b.lines : []).slice(0, 200)) {
    if (!l || typeof l !== 'object') continue;
    const code = clean(l.code, 60), qty = Math.min(9999, Math.max(1, parseInt(l.qty, 10) || 0));
    const p = book && book.items[code];
    if (!p) return res.status(400).json({ error: 'Part ' + code + ' is not available online. Remove it from the cart and ask our sales team.', code });
    // nothing is blocked by stock: lines above what is on hand go through as backorder and are flagged for the sales team
    const onHand = p[1];
    lines.push({ code, name: names[code] || code, qty, price: p[0], total: p[0] == null ? 0 : money(p[0] * qty), tbd: p[0] == null, backorder: onHand != null && qty > onHand, stock: onHand, vch: p[6] !== 0 && p[0] != null, camp: p[5] || null });
  }
  if (!lines.length) return res.status(400).json({ error: 'empty' });
  const s = b.ship || {};
  const ship = { name: clean(s.name, 120) || w.account.company, street: clean(s.street, 160), city: clean(s.city, 80), state: clean(s.state, 60), zip: clean(s.zip, 20), country: clean(s.country, 60) || 'United States', method: clean(s.method, 40), fwd: clean(s.fwd, 160) };
  const pickup = /will call/i.test(ship.method);
  if (!pickup && (!ship.street || !ship.city)) return res.status(400).json({ error: 'Please fill in the street address and city.' });
  if (!pickup && /United States|Puerto Rico|Canada/.test(ship.country) && (!ship.state || !ship.zip)) return res.status(400).json({ error: 'Please fill in the state and ZIP code.' });
  let subtotal = money(lines.reduce((a, l) => a + l.total, 0));
  const gross = subtotal;
  let vch = null, discount = 0;
  if (PS.on() && clean(b.voucher, 40)) {
    const base = money(lines.filter((l) => l.vch).reduce((a, l) => a + l.total, 0));
    if (!(base > 0)) return res.status(400).json({ error: NO_STACK, voucher: true });
    const r = await vouchers.evaluate(clean(b.voucher, 40), w.account.id, base);
    if (!r.ok) return res.status(400).json({ error: r.error, voucher: true });
    vch = r.voucher; discount = r.discount; subtotal = money(gross - discount);
  }
  const t = new Date();
  // database mode: the order id is derived from (company, idempotency key) and is also the Unleashed Sales Order Guid,
  // so a retry after a timeout reuses the same Guid and can never create a second order
  const oid = PS.on() ? PS.orderIdFor(w.account.id, idem) : id();
  const o = { id: oid, number: PS.on() ? await PS.nextNumber('order') : await nextNumber('order'),
    idem, created: Date.now(), by: w.email, po: clean(b.po, 40), notes: clean(b.notes, 800), ship, lines, subtotal, total: subtotal, status: 'Received', live: false, history: [{ s: 'Received', at: Date.now() }] };
  if (vch) { o.voucher = vch.code; o.discount = discount; o.gross = gross; }

  // database mode: the order is on record before Unleashed is called
  if (PS.on()) {
    try { await PS.saveOrder(w.account.id, w.user && w.user.id, o, { tier: w.account.tier, stopCredit: w.account.stopCredit });
      if (vch && !(await vouchers.redeem(vch, w.account.id, o.id, discount))) { await PS.dropOrder(o.id).catch(() => {}); return res.status(400).json({ error: 'This voucher has reached its limit.', voucher: true }); } }
    catch (e) { if (e.status === 409) { const prev = await PS.findOrderByIdem(w.account.id, idem); if (prev) return res.json({ ok: true, order: prev }); } console.error('order save', e.message); return res.status(503).json({ error: 'We could not place the order right now. Please try again in a moment.' }); }
  }
  if (liveOrders() && configured() && w.account.customerCode) {
    const guid = PS.on() ? o.id : crypto.randomUUID();
    const body = {
      Guid: guid, OrderStatus: 'Parked', OrderDate: t.toISOString(), Customer: { CustomerCode: w.account.customerCode },
      CustomerRef: o.po || o.number, Comments: ['Portal B2B ' + o.number, vch ? 'VOUCHER ' + vch.code + ' (-$' + discount.toFixed(2) + ')' : '', lines.some((l) => l.camp) ? 'CAMPAIGN PRICE (' + [...new Set(lines.filter((l) => l.camp).map((l) => l.camp))].join(', ') + '): ' + lines.filter((l) => l.camp).map((l) => l.code).join(', ') : '', lines.some((l) => l.tbd) ? 'PRICE TO CONFIRM: ' + lines.filter((l) => l.tbd).map((l) => l.code).join(', ') : '', lines.some((l) => l.backorder) ? 'BACKORDER: ' + lines.filter((l) => l.backorder).map((l) => l.code + ' (' + l.qty + ' asked, ' + (l.stock || 0) + ' on hand)').join(', ') : '', w.account.stopCredit ? 'CREDIT HOLD: check before releasing' : '', 'By ' + w.email, ship.fwd && ('Forwarder: ' + ship.fwd), o.notes].filter(Boolean).join(' · '),
      DeliveryName: ship.name, DeliveryStreetAddress: ship.street, DeliveryCity: ship.city, DeliveryRegion: ship.state, DeliveryPostCode: ship.zip, DeliveryCountry: ship.country,
      DeliveryMethod: ship.method || undefined, Currency: { CurrencyCode: 'USD' }, ExchangeRate: 1,
      SalesOrderLines: (function () {
        // the voucher only discounts the lines it applies to (not campaign lines that exclude vouchers); rounding goes on the last one
        const elig = lines.filter((l) => !vch || l.vch !== false), base = elig.reduce((a, l) => a + l.total, 0), rate = vch && base > 0 ? discount / base : 0, lastI = lines.lastIndexOf(elig[elig.length - 1]);
        let left = vch ? discount : 0;
        return lines.map((l, i) => { let lt = l.total; if (rate && elig.indexOf(l) >= 0) { const d = i === lastI ? money(left) : money(l.total * rate); left = money(left - d); lt = money(l.total - d); }
          return { LineNumber: i + 1, Product: { ProductCode: l.code, Guid: prod && prod.items[l.code] ? prod.items[l.code].g : undefined }, OrderQuantity: l.qty, UnitPrice: l.price == null ? 0 : l.price, DiscountRate: rate && elig.indexOf(l) >= 0 ? money(rate * 1e4) / 1e4 : undefined, LineTotal: lt, LineTax: 0 }; });
      })(),
      SubTotal: subtotal, TaxRate: 0, TaxTotal: 0, Total: subtotal
    };
    try {
      const so = await ul('SalesOrders/' + guid, '', { method: 'POST', body, timeoutMs: 45000 });
      o.guid = guid; o.live = true; o.unleashedNumber = so && so.OrderNumber; o.status = 'Parked';
      if (o.unleashedNumber) { o.storeNumber = o.number; o.number = o.unleashedNumber; } // the Unleashed number becomes the locator
      if (PS.on()) await PS.orderLive(o.id, o.unleashedNumber, 'Parked').catch((e2) => console.error('order live save', e2.message));
    } catch (e) {
      console.error('sales order failed', e.message);
      if (admins().length) send(admins(), 'ALERT: portal order failed ' + o.number + ' · ' + w.account.company, 'Order could not reach Unleashed', `<p><b>${esc(w.account.company)}</b> · ${esc(w.email)} · total $${o.total.toFixed(2)}</p><p>Unleashed said: ${esc(String(e.message).slice(0, 200))}</p><p>The customer was told to try again. Nothing was created in Unleashed unless it answered after the timeout; a retry reuses the same order id.</p>`, null, { internal: true }).catch(() => {});
      if (PS.on()) await PS.dropOrder(o.id).catch(() => {}); // not sent: the retry uses the same Guid
      return res.status(502).json({ error: 'We could not place the order right now. Your cart is saved; please try again or call us.' });
    }
  }
  // once Unleashed has the order, the customer must get a success answer even if saving or e-mail fails
  if (!PS.on()) try { const list = (await readJson(key)) || []; list.unshift(o); await writeJson(key, list.slice(0, 500)); } catch (e) { console.error('order save', e.message); }
  try {
  await send(w.email, 'Order received ' + o.number, 'We received your order',
    `<p>Thanks. Our sales team reviews every order and you will get an e-mail when it is approved, with confirmed quantities and ship date.</p>${orderMail(o)}`,
    { url: base(req) + '/portal#orders', label: 'Track your order' }, { name: w.user && w.user.name, greet: true });
  const orderTo = Array.from(new Set((process.env.VERCEL_ENV === 'production' ? String(process.env.TEAM_NOTIFY || 'admin@maxzzdiesel.com,michael@maxzzdiesel.com').toLowerCase().split(/[,\s]+/).filter(Boolean) : []).concat(admins())));
  if (orderTo.length) await send(orderTo, 'Portal order ' + o.number + ' · ' + w.account.company, 'New portal order',
    `<p><b>${esc(w.account.company)}</b> (${esc(w.account.customerCode || 'no Unleashed code')}) · ${esc(w.email)}</p>${w.account.stopCredit ? '<p><b>Credit hold:</b> this customer is on stop credit in Unleashed. Check payment before releasing.</p>' : ''}${o.live ? '<p>Created in Unleashed as Parked.</p>' : '<p><b>Test mode:</b> not sent to Unleashed (PORTAL_ORDERS_LIVE is off).</p>'}${o.lines.some((l) => l.backorder || l.tbd) ? '<p><b>Needs your answer:</b> some lines are above stock or have no online price. Open the deal in the CRM and write the lead time or price on each one; the customer accepts it or takes the line out, and the rest of the order ships now.</p>' : ''}${orderMail(o, true)}`, null, { internal: true });
  } catch (e) { console.error('order mail', e.message); }
  // the answer to the customer carries no stock information
  return res.json({ ok: true, order: Object.assign({}, o, { lines: o.lines.map((l, i) => ({ no: i + 1, code: l.code, name: l.name, qty: l.qty, price: l.price, total: l.total })) }) });
};

// the customer answers a lead time written by the sales team: accept it, or take that line out of the order
A['order-line'] = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  const w = await whoami(req);
  if (!w || !w.account || w.account.status !== 'approved') return res.status(w ? 403 : 401).json({ error: 'login' });
  if (!PS.on()) return res.status(400).json({ error: 'not available' });
  const b = readBody(req), act = b.action === 'remove' ? 'removed' : b.action === 'accept' ? 'accepted' : '', no = parseInt(b.no, 10);
  if (!act || !(no > 0) || !PS.isUuid(clean(b.order, 40))) return res.status(400).json({ error: 'bad request' });
  const o = (await PS.listOrders(w.account.id)).find((x) => x.id === b.order);
  const line = o && o.lines.find((l) => l.no === no);
  if (!line || line.state !== 'needs_answer') return res.status(409).json({ error: 'This line was already answered.' });
  await PS.answerLine(o.id, no, act);
  await PS.audit(w.email, 'order_line_' + act, 'order', o.number, { code: line.code, lead: line.lead }).catch(() => {});
  try { await notifyTeam('Order ' + o.number + ' · ' + w.account.company + ': line ' + (act === 'accepted' ? 'accepted' : 'removed'), act === 'accepted' ? 'The customer accepted the lead time' : 'The customer took a line out of the order',
    [['Company', w.account.company], ['Order', o.number], ['Part', line.code + ' × ' + line.qty], ['Lead time sent', line.lead || ''], ['Answer', act === 'accepted' ? 'Accepted: keep the line and ship it when it arrives' : 'Removed: take this line out of the order in Unleashed'], ['By', w.email]], []); } catch (e) { console.error('order line mail', e.message); }
  return res.json({ ok: true, order: (await PS.listOrders(w.account.id)).find((x) => x.id === o.id) });
};

// ---- admin (Michael, Leise) ----------------------------------------------
async function adminOnly(req, res) {
  const w = await whoami(req);
  if (!w || !w.admin) { res.status(w ? 403 : 401).json({ error: 'admin' }); return null; }
  if (!w.db) w.db = await loadDb();
  return w;
}
A['admin-list'] = async (req, res) => {
  const w = await adminOnly(req, res); if (!w) return;
  const users = Object.values(w.db.users);
  const accounts = Object.values(w.db.accounts).map((a) => Object.assign({}, a, { users: users.filter((u) => u.account === a.id).map((u) => ({ email: u.email, name: u.name, phone: u.phone, role: u.role, status: u.status })) }));
  accounts.sort((a, b) => (a.status === 'pending' ? -1 : 0) - (b.status === 'pending' ? -1 : 0) || b.created - a.created);
  res.setHeader('Cache-Control', 'private, no-store');
  const prod = await cached('portal/products.json', 10 * 60 * 1000);
  const stock = await cached('portal/stock.json', 10 * 60 * 1000);
  return res.json({ accounts, sync: { tiers: prod ? prod.tiers : null, products: prod ? Object.keys(prod.items || {}).length : 0, pricesAt: prod && prod.at, stockAt: stock && stock.at, ordersLive: liveOrders(), mail: !!process.env.RESEND_API_KEY } });
};
A['admin-lookup'] = async (req, res) => {
  const w = await adminOnly(req, res); if (!w) return;
  if (!configured()) return res.status(503).json({ error: 'Unleashed not configured' });
  const code = clean(req.query.code, 40);
  if (!code) return res.status(400).json({ error: 'code' });
  const q = /^[A-Za-z0-9._ -]+$/.test(code) ? 'customerCode=' + encodeURIComponent(code) : 'customer=' + encodeURIComponent(code);
  const qq = q + '&pageSize=10'; let data;
  try { data = await ul('Customers', qq, { timeoutMs: 30000, sign: decodeURIComponent(qq) }); } catch (e) { data = await ul('Customers', qq, { timeoutMs: 30000 }); }
  return res.json({ customers: (data.Items || []).slice(0, 10).map((c) => ({ code: c.CustomerCode, name: c.CustomerName, tier: c.SellPriceTier || '', guid: c.Guid, stopCredit: !!c.StopCredit, terms: c.PaymentTerm || '' })) });
};
A['admin-approve'] = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  const w = await adminOnly(req, res); if (!w) return;
  const b = readBody(req);
  const acc = w.db.accounts[clean(b.account, 40)];
  if (!acc) return res.status(404).json({ error: 'account' });
  const c = b.customer || {};
  if (!c.code || !c.guid) return res.status(400).json({ error: 'pick the Unleashed customer first' });
  // read the customer from Unleashed itself; the browser only says which one
  let cust = null;
  if (configured()) {
    const guid = clean(c.guid, 60);
    if (!/^[0-9a-f-]{36}$/i.test(guid)) return res.status(400).json({ error: 'customer' });
    const data = await ul('Customers/' + guid, '', { timeoutMs: 30000 });
    cust = data && (data.Items ? data.Items[0] : data);
    if (!cust || !cust.CustomerCode) return res.status(404).json({ error: 'Unleashed customer not found' });
  }
  const code = cust ? cust.CustomerCode : clean(c.code, 40);
  const other = Object.values(w.db.accounts).find((a) => a.id !== acc.id && a.status === 'approved' && a.customerCode === code);
  if (other && !b.force) return res.status(409).json({ error: 'Customer ' + code + ' is already linked to ' + other.company + '. Check before linking it again.' });
  Object.assign(acc, { status: 'approved', customerCode: code, customerGuid: cust ? cust.Guid : clean(c.guid, 60), customerName: cust ? cust.CustomerName : clean(c.name, 160), tier: cust ? (cust.SellPriceTier || '') : clean(c.tier, 60),
    terms: cust ? (cust.PaymentTerm || '') : '', stopCredit: cust ? !!cust.StopCredit : false, approvedBy: w.email, approvedAt: Date.now() });
  const people = Object.values(w.db.users).filter((u) => u.account === acc.id);
  people.forEach((u) => { if (u.status === 'pending' || u.status === 'rejected') u.status = 'approved'; });
  if (PS.on()) {
    try { await PS.saveAccount(acc); await PS.setUsersStatus(acc.id, ['pending', 'rejected'], 'approved'); }
    catch (e) { console.error('approve save', e.message); return res.status(409).json({ error: 'Could not save: customer ' + code + ' may already be linked to another company.' }); }
    await PS.audit(w.email, 'company.approve', 'company', acc.id, null, { code, tier: acc.tier });
  } else await writeJson(DB, w.db);
  for (const u of people) await send(u.email, 'Your Maxzz B2B portal access is ready', 'Welcome to the Maxzz B2B portal',
    `<p>Your account for <b>${esc(acc.company)}</b> is approved. You can now see your prices and stock, place orders and track them.</p>`,
    { url: base(req) + '/portal', label: 'Open the portal' }, { name: u.name, greet: true });
  return res.json({ ok: true });
};
// Admin: ends every open session of one person (or all people of a company) at once; they sign in again by e-mail link.
A['admin-revoke'] = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  const w = await adminOnly(req, res); if (!w) return;
  const b = readBody(req);
  const email = clean(b.email, 160).toLowerCase(), now = Date.now();
  if (PS.on()) { await SDB.revokeEmail(email, w.email); await PS.audit(w.email, 'session.revoke', 'user', email); return res.json({ ok: true }); }
  const u = w.db.users[email];
  if (u) u.revokedBefore = now;
  else { w.db.revokedBefore = w.db.revokedBefore || {}; w.db.revokedBefore[email] = now; }
  await writeJson(DB, w.db);
  return res.json({ ok: true });
};
A['admin-reject'] = async (req, res) => {
  if (req.method !== 'POST' || !originOk(req)) return res.status(405).json({ error: 'method' });
  const w = await adminOnly(req, res); if (!w) return;
  const b = readBody(req);
  const acc = w.db.accounts[clean(b.account, 40)];
  if (!acc) return res.status(404).json({ error: 'account' });
  acc.status = 'rejected'; acc.rejectedBy = w.email; acc.reason = clean(b.reason, 400);
  const people = Object.values(w.db.users).filter((u) => u.account === acc.id);
  people.forEach((u) => { u.status = 'rejected'; u.revokedBefore = Date.now(); });
  if (PS.on()) {
    await PS.saveAccount(acc); await PS.setUsersStatus(acc.id, null, 'rejected');
    for (const u of people) await SDB.revokeEmail(u.email, w.email).catch(() => {});
    await PS.audit(w.email, 'company.reject', 'company', acc.id, null, { reason: acc.reason });
  } else await writeJson(DB, w.db);
  if (b.notify) for (const u of people) await send(u.email, 'About your Maxzz B2B portal request', 'About your request',
    `<p>We could not open a portal account for ${esc(acc.company)} at this time.${acc.reason ? ' ' + esc(acc.reason) : ''}</p><p>You can still request quotes at maxzzdiesel.com/portal or reply to this e-mail.</p>`, null, { name: u.name, greet: true });
  return res.json({ ok: true });
};

// Admin: makes sure the generic "Website quotes" customer exists in Unleashed (website quotes are filed under it
// as Draft sales quotes). POST only; creates it once, never edits or deletes anything.
A['admin-web-customer'] = async (req, res) => {
  const w = await adminOnly(req, res); if (!w) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!configured()) return res.status(503).json({ error: 'unleashed not configured' });
  const code = 'WEBQUOTE';
  const found = await ul('Customers', 'customerCode=' + code);
  const hit = found && (found.Items || []).find((c) => String(c.CustomerCode).toUpperCase() === code);
  if (hit) return res.json({ ok: true, existed: true, code: hit.CustomerCode, name: hit.CustomerName });
  const guid = crypto.randomUUID();
  const r = await ul('Customers/' + guid, '', { method: 'POST', body: { Guid: guid, CustomerCode: code, CustomerName: 'Website quotes', Currency: { CurrencyCode: 'USD' }, Notes: 'Generic customer for quote requests sent from maxzzdiesel.com. Move each quote to the real customer before converting it to an order.' } });
  return res.json({ ok: true, created: true, code: (r && r.CustomerCode) || code });
};
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  const fn = A[String(req.query.a || '')];
  if (!fn) return res.status(404).json({ error: 'not found' });
  try { return await fn(req, res); }
  catch (e) { console.error('portal', req.query.a, e.message); return res.status(500).json({ error: 'server' }); }
};
