// Admin handlers of the e-mail campaigns (Marketing > E-mails). Mounted into api/admin.js with the same helpers the
// other handlers use: who (session), can (role), originOk, readBody, clean, audit.
const db = require('./db');
const E = require('./email-engine');
const { EMAIL } = require('./validate');

const TYPES = ['heading', 'text', 'button', 'image', 'banner', 'products', 'divider', 'spacer'];
const uuid = (x) => /^[0-9a-f-]{36}$/i.test(String(x || ''));

const ENG = require('./mail-engage'), markBots = ENG.markBots;
const UL = require('./unleashed');
module.exports = function mount(A, H) {
  const { who, can, originOk, readBody, clean, audit, base, names } = H;
  const role = async (req, res, post) => {
    if (post && (req.method !== 'POST' || !originOk(req))) { res.status(405).json({ error: 'method' }); return null; }
    const w = await who(req, res); if (!w) return null;
    if (!can(w, 'marketing')) { res.status(403).json({ error: 'role' }); return null; }
    return w;
  };
  // only known block types and fields are kept, each with a size limit
  const cleanBlocks = (list) => (Array.isArray(list) ? list : []).slice(0, 60).map((b) => {
    if (!b || TYPES.indexOf(b.type) < 0) return null;
    const o = { type: b.type };
    if (b.type === 'heading') { o.text = clean(b.text, 200); o.size = b.size === 'l' ? 'l' : 'm'; }
    if (b.type === 'text') o.text = String(b.text || '').replace(/\r/g, '').slice(0, 6000);
    if (b.type === 'button') { o.label = clean(b.label, 60); o.url = clean(b.url, 600); }
    if (b.type === 'image') { o.src = clean(b.src, 600); o.alt = clean(b.alt, 160); o.url = clean(b.url, 600); }
    if (b.type === 'banner') { o.text = clean(b.text, 160); o.sub = clean(b.sub, 300); o.bg = ['red', 'dark', 'orange', 'soft'].includes(b.bg) ? b.bg : 'red'; o.label = clean(b.label, 60); o.url = clean(b.url, 600); }
    if (b.type === 'products') { o.codes = [...new Set((Array.isArray(b.codes) ? b.codes : String(b.codes || '').split(/[\s,;]+/)).map((c) => clean(c, 60)).filter(Boolean))].slice(0, 24); o.layout = ['list', 'grid2', 'grid3', 'hero'].includes(b.layout) ? b.layout : 'list'; o.price = b.price === 'tier' ? 'tier' : 'none'; o.cta = clean(b.cta, 40) || 'View part'; o.look = E.parseLook(b.look); o.over = E.parseOver(b.over); o.hide = [...new Set((Array.isArray(b.hide) ? b.hide : String(b.hide || '').split(',')).filter((x) => E.HIDE.includes(x)))]; }
    if (b.type === 'spacer') o.h = Math.max(4, Math.min(80, parseInt(b.h, 10) || 20));
    return o;
  }).filter(Boolean);
  // free design: the HTML is kept without anything that could run (scripts, event attributes, frames, forms)
  const safeHtml = (h) => String(h || '').slice(0, 400000).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<\/?(script|iframe|object|embed|form|input|link|meta|base)[^>]*>/gi, '').replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/(href|src)\s*=\s*(["'])\s*(javascript|data|vbscript):[^"']*\2/gi, '$1="#"');
  const cleanContent = (c) => { c = c || {}; const o = { blocks: cleanBlocks(c.blocks) }; if (c.noHeader) o.noHeader = true; if (c.page && typeof c.page === 'object') o.page = E.cleanPage(c.page); if (c.mode === 'free') { o.mode = 'free'; o.html = safeHtml(c.html); const pj = c.project && typeof c.project === 'object' ? c.project : null; if (pj && JSON.stringify(pj).length < 1500000) o.project = pj; } return o; };
  const cleanAudience = (a) => { a = a || {}; return { maxPerWeek: Math.max(0, Math.min(14, parseInt(a.maxPerWeek, 10) || 0)), segments: (Array.isArray(a.segments) ? a.segments : []).filter(uuid).slice(0, 40), exclude: (Array.isArray(a.exclude) ? a.exclude : []).filter(uuid).slice(0, 40), customers: !!a.customers,
    tiers: (Array.isArray(a.tiers) ? a.tiers : []).map((t) => clean(t, 40)).filter(Boolean).slice(0, 20), salespeople: (Array.isArray(a.salespeople) ? a.salespeople : []).map((t) => clean(t, 80)).filter(Boolean).slice(0, 40), profiles: (Array.isArray(a.profiles) ? a.profiles : []).filter((x) => E.PROFILES.includes(x)), skip: E.cleanSkip(a.skip).slice(0, 500), consent: a.consent === 'customers' ? 'customers' : 'optin' }; };
  const draftOf = (b) => ({ name: clean(b.name, 120) || 'Untitled e-mail', subject: clean(b.subject, 200), preheader: clean(b.preheader, 200), lang: ['en', 'es', 'pt'].includes(b.lang) ? b.lang : 'en', content: cleanContent(b.content), audience: cleanAudience(b.audience) });
  const getC = async (id) => (uuid(id) ? (await db.select('email_campaigns', 'select=*&id=eq.' + id + '&limit=1'))[0] : null);

  A['mail-list'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const rows = await db.select('email_campaigns', 'select=id,name,subject,status,is_template,scheduled_at,started_at,sent_at,created_by,updated_at,audience&status=neq.archived&order=updated_at.desc&limit=300');
    const live = rows.filter((c) => ['sending', 'sent', 'cancelled'].includes(c.status)).slice(0, 40), st = {};
    if (live.length) { const all = await db.selectAll('email_sends', 'select=campaign_id,status,delivered_at,opened_at,clicked_at,unsubscribed_at&campaign_id=in.(' + live.map((c) => c.id).join(',') + ')', 60000); const by = {}; all.forEach((s) => { (by[s.campaign_id] = by[s.campaign_id] || []).push(s); }); live.forEach((c) => { st[c.id] = E.statsOf(by[c.id] || []); }); }
    const ML = require('./mail'), ov = await db.select('email_templates', 'select=*').catch(() => []), om = {}; ov.forEach((x) => { om[x.key] = x; });
    return res.json({ templates: ML.TEMPLATES.map((t) => ({ key: t[0], name: t[1], subject: t[2], title: t[3], saved: om[t[0]] || null })), canSend: w.role === 'superadmin', campaigns: rows.map((c) => Object.assign({}, c, { stats: st[c.id] || null })), from: E.FROM(), mailOn: E.allowed('someone@example.org'), key: !!process.env.RESEND_API_KEY });
  };
  A['mail-get'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const c = await getC(req.query.id); if (req.query.id && !c) return res.status(404).json({ error: 'not found' });
    const [segs, links, f] = await Promise.all([db.select('segments', 'select=id,name&order=name'), db.selectAll('company_segments', 'select=segment_id'), E.facets()]);
    const n = {}; links.forEach((l) => { n[l.segment_id] = (n[l.segment_id] || 0) + 1; });
    return res.json({ canSend: w.role === 'superadmin', campaign: c || null, segments: segs.map((s) => ({ id: s.id, name: s.name, n: n[s.id] || 0 })), facets: f, from: E.FROM(), me: w.email });
  };
  A['mail-save'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b = readBody(req), d = draftOf(b), now = new Date().toISOString();
    if (b.id) { const c = await getC(b.id); if (!c) return res.status(404).json({ error: 'not found' });
      if (c.status !== 'draft') return res.status(409).json({ error: 'This e-mail is ' + c.status + '. Cancel the sending or duplicate it to edit.' });
      const up = await db.update('email_campaigns', 'id=eq.' + c.id, Object.assign(d, { is_template: !!b.is_template, updated_by: w.email, updated_at: now }));
      // a template that an automatic follow-up sends: changing it switches the follow-up off until a superadmin looks again
      if (c.is_template) await db.update('email_followups', 'template_id=eq.' + c.id + '&active=eq.true', { active: false, approved_by: null, approved_at: null, updated_by: w.email, updated_at: now }).catch(() => {});
      return res.json({ ok: true, campaign: up[0] }); }
    const ins = await db.insert('email_campaigns', [Object.assign(d, { is_template: !!b.is_template, created_by: w.email, updated_by: w.email })]);
    await audit(w.email, 'mail.create', 'email', ins[0].id, null, { name: d.name });
    return res.json({ ok: true, campaign: ins[0] });
  };
  A['mail-copy'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b = readBody(req), c = await getC(b.id); if (!c) return res.status(404).json({ error: 'not found' });
    const ins = await db.insert('email_campaigns', [{ name: (b.as_template ? '' : 'Copy of ') + c.name, subject: c.subject, preheader: c.preheader, lang: c.lang, content: c.content, audience: b.as_template ? {} : c.audience, is_template: !!b.as_template, created_by: w.email, updated_by: w.email }]);
    return res.json({ ok: true, campaign: ins[0] });
  };
  A['mail-archive'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const c = await getC(readBody(req).id); if (!c) return res.status(404).json({ error: 'not found' });
    if (c.status === 'sending' || c.status === 'scheduled') return res.status(409).json({ error: 'Cancel the sending first.' });
    await db.update('email_campaigns', 'id=eq.' + c.id, { status: 'archived', updated_by: w.email, updated_at: new Date().toISOString() });
    await audit(w.email, 'mail.archive', 'email', c.id, null, { name: c.name });
    return res.json({ ok: true });
  };
  // what one person would see: the first of the audience, or a sample contact
  A['mail-preview'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b0 = readBody(req), saved = b0.id && !b0.content ? await getC(b0.id) : null; if (b0.id && !b0.content && !saved) return res.status(404).json({ error: 'not found' });
    const d = saved || draftOf(b0), C = await E.loadCatalog(); if (b0.layout) C.layout = E.cleanLayout(b0.layout);
    let r = { email: w.email, name: 'Alex Sample', company: 'Sample Diesel Service', tier: null, sp: 'Michael', priced: true };
    const missing = []; ((d.content && d.content.blocks) || []).forEach((b) => { if (b.type === 'products') b.codes.forEach((c) => { if (!C.map[c]) missing.push(c); }); });
    const m = E.render(d, r, C, { base: base(req) });
    return res.json({ html: m.html, subject: m.subject, missing: [...new Set(missing)].slice(0, 20) });
  };
  // the visual designer: the starting HTML of a block e-mail, and how a product block looks with real parts
  A['mail-seed'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const d = draftOf(readBody(req)); return res.json({ html: E.seedHtml(await E.loadCatalog(), d) });
  };
  A['mail-products'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b = cleanBlocks([Object.assign({}, readBody(req), { type: 'products' })])[0], C = await E.loadCatalog();
    const missing = b.codes.filter((c) => !C.map[c]);
    return res.json({ html: E.productsHtml(C, b, { priced: true, tier: null }, base(req)), missing });
  };
  // the standard header and footer: what the designer shows around the e-mail, and saving a new version
  A['mail-layout'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const C = await E.loadCatalog(), ch = E.chrome(C.layout, (u) => u, '#', base(req));
    return res.json({ layout: C.layout, header: ch.header, footer: ch.footer });
  };
  // standing exception list: e-mails, domains or customer codes that never receive a campaign
  A['mail-exceptions-save'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const items = E.cleanSkip(readBody(req).items);
    await db.insert('email_settings', [{ key: 'exceptions', value: { items }, updated_by: w.email, updated_at: new Date().toISOString() }], { onConflict: 'key' });
    await audit(w.email, 'mail.exceptions', 'email', 'exceptions', null, { count: items.length });
    return res.json({ ok: true, items });
  };
  A['mail-layout-save'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const L = E.cleanLayout(readBody(req).layout);
    await db.insert('email_settings', [{ key: 'layout', value: L, updated_by: w.email, updated_at: new Date().toISOString() }], { onConflict: 'key' });
    await audit(w.email, 'mail.layout', 'email', 'layout', null, L);
    return res.json({ ok: true, layout: L });
  };
  // a picture for an e-mail (a campaign banner, a photo): made lighter and kept in the public photo store
  A['mail-upload'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    if (!process.env.FOTOS_READ_WRITE_TOKEN) return res.status(500).json({ error: 'The photo store is not set up.' });
    const buf = Buffer.from(String(readBody(req).data || '').replace(/^data:[^,]*,/, ''), 'base64');
    if (!buf.length || buf.length > 3.2 * 1024 * 1024) return res.status(400).json({ error: 'The image must be 3 MB or less.' });
    try {
      const sharp = require('sharp'), img = sharp(buf, { failOn: 'none' }).rotate(), meta = await img.metadata();
      if (!['jpeg', 'png', 'webp', 'gif'].includes(meta.format)) return res.status(400).json({ error: 'Use a JPG, PNG, WebP or GIF image.' });
      // already sized for e-mail (up to 1440 px wide, no rotation to apply): keep the file as it came, byte for byte, so a picture the team
      // already compressed (TinyPNG and the like) is not compressed again
      const keep = (meta.width || 0) > 0 && meta.width <= 1440 && (!meta.orientation || meta.orientation === 1) && ['jpeg', 'png', 'webp'].includes(meta.format);
      const png = keep ? meta.format === 'png' : meta.hasAlpha, ext = keep ? (meta.format === 'jpeg' ? 'jpg' : meta.format) : (png ? 'png' : 'jpg'), mime = keep ? 'image/' + meta.format : (png ? 'image/png' : 'image/jpeg');
      const out = keep ? buf : await (png ? img.resize({ width: 1440, withoutEnlargement: true }).png({ compressionLevel: 9 }) : img.resize({ width: 1440, withoutEnlargement: true, kernel: 'lanczos3' }).jpeg({ quality: 92, mozjpeg: true, chromaSubsampling: '4:4:4' })).toBuffer();
      const { put } = require('@vercel/blob'), name = 'email/' + require('crypto').randomBytes(8).toString('hex') + '.' + ext;
      const r = await put(name, out, { access: 'public', token: process.env.FOTOS_READ_WRITE_TOKEN, contentType: mime, addRandomSuffix: false, cacheControlMaxAge: 31536000 });
      await audit(w.email, 'mail.upload', 'email', '', null, { url: r.url, bytes: out.length });
      // kept in the gallery under the name of the file, so it can be found and used again
      const om = await sharp(out).metadata().catch(() => ({})), nm = clean(String(readBody(req).name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' '), 80);
      await db.insert('email_images', [{ url: r.url, name: nm || null, width: om.width || null, height: om.height || null, bytes: out.length, uploaded_by: w.email }], { onConflict: 'url', ignoreDuplicates: true }).catch((e) => console.error('mail gallery', e.message));
      return res.json({ ok: true, url: r.url, width: Math.min(meta.width || 1440, 1440) });
    } catch (e) { console.error('mail upload', e.message); return res.status(502).json({ error: 'Could not save the image. Try another file.' }); }
  };
  // the gallery: every picture sent to the designer, newest first. Pictures sent before the gallery existed are brought in from the photo store.
  A['mail-images'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    let rows = await db.select('email_images', 'select=url,name,width,height,bytes,hidden,uploaded_by,created_at&order=created_at.desc&limit=1000').catch(() => null);
    if (rows === null) return res.json({ images: [], note: 'The gallery table is not in the database yet.' });
    if (process.env.FOTOS_READ_WRITE_TOKEN && (req.query.sync || !rows.length)) {
      try { const { list } = require('@vercel/blob'), have = new Set(rows.map((x) => x.url)), add = []; let cursor;
        for (let i = 0; i < 5; i++) { const l = await list({ prefix: 'email/', limit: 1000, cursor, token: process.env.FOTOS_READ_WRITE_TOKEN }); (l.blobs || []).forEach((b) => { if (!have.has(b.url)) add.push({ url: b.url, bytes: b.size || null, created_at: b.uploadedAt ? new Date(b.uploadedAt).toISOString() : new Date().toISOString() }); }); cursor = l.cursor; if (!l.hasMore) break; }
        if (add.length) { await db.insert('email_images', add, { onConflict: 'url', ignoreDuplicates: true }); rows = await db.select('email_images', 'select=url,name,width,height,bytes,hidden,uploaded_by,created_at&order=created_at.desc&limit=1000'); }
      } catch (e) { console.error('mail gallery sync', e.message); }
    }
    return res.json({ images: rows.filter((x) => !x.hidden).map((x) => ({ url: x.url, name: x.name || '', w: x.width, h: x.height, kb: x.bytes ? Math.round(x.bytes / 1024) : null, by: (names && names[x.uploaded_by]) || String(x.uploaded_by || '').split('@')[0], at: x.created_at })) });
  };
  // rename a picture of the gallery or take it out of the gallery (the file stays, e-mails already sent keep working)
  A['mail-image-save'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b = readBody(req), url = String(b.url || ''); if (!/^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\/email\//i.test(url)) return res.status(400).json({ error: 'url' });
    const patch = {}; if (b.name != null) patch.name = clean(b.name, 80) || null; if (b.hidden != null) patch.hidden = !!b.hidden;
    if (!Object.keys(patch).length) return res.status(400).json({ error: 'nothing to change' });
    await db.update('email_images', 'url=eq.' + encodeURIComponent(url), patch);
    await audit(w.email, patch.hidden ? 'mail.image.hide' : 'mail.image.rename', 'email', '', null, { url, name: patch.name });
    return res.json({ ok: true });
  };
  A['mail-audience'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const a = await E.audience(cleanAudience(readBody(req).audience));
    return res.json({ info: Object.assign({}, a.info, { deliverable: a.list.filter((p) => E.allowed(p.email)).length }), sample: a.list.slice(0, 8).map((p) => ({ email: p.email, name: p.name, company: p.company, tier: p.tier })) });
  };
  A['mail-test'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b = readBody(req), d = draftOf(b);
    const emails = [...new Set(String(b.emails || '').toLowerCase().split(/[\s,;]+/).filter((e) => EMAIL.test(e)))].slice(0, 5);
    if (!emails.length) return res.status(400).json({ error: 'Type at least one e-mail address.' });
    if (!d.subject) return res.status(400).json({ error: 'Write the subject first.' });
    const r = await E.sendTest(d, emails, base(req));
    await audit(w.email, 'mail.test', 'email', b.id || '', null, { to: emails, sent: r.sent });
    return res.json(Object.assign({ ok: !r.error }, r));
  };
  A['mail-send'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    if (w.role !== 'superadmin') return res.status(403).json({ error: 'Only a superadmin can send or schedule a campaign. Ask one to review and send it.' });
    const b = readBody(req), c = await getC(b.id); if (!c) return res.status(404).json({ error: 'not found' });
    if (c.status !== 'draft') return res.status(409).json({ error: 'This e-mail is already ' + c.status + '.' });
    if (c.is_template) return res.status(400).json({ error: 'This is a template. Create an e-mail from it first.' });
    if (!c.subject) return res.status(400).json({ error: 'Write the subject first.' });
    if (!((c.content && c.content.blocks) || []).length && !(c.content && c.content.mode === 'free' && c.content.html)) return res.status(400).json({ error: 'The e-mail is empty.' });
    const a = await E.audience(c.audience); if (!a.list.length) return res.status(400).json({ error: 'Nobody would receive it. Check the lists and the consent rule.' });
    let when = b.when ? new Date(b.when) : null; if (when && (isNaN(when) || when.getTime() < Date.now() - 60000)) return res.status(400).json({ error: 'Pick a time in the future.' });
    await audit(w.email, when ? 'mail.schedule' : 'mail.send', 'email', c.id, null, { name: c.name, recipients: a.list.length, when: when ? when.toISOString() : 'now' });
    if (when) { await db.update('email_campaigns', 'id=eq.' + c.id, { status: 'scheduled', scheduled_at: when.toISOString(), updated_by: w.email, updated_at: new Date().toISOString() }); return res.json({ ok: true, scheduled: when.toISOString(), recipients: a.list.length }); }
    const n = await E.queue(c);
    // the screen drives the sending in short steps (mail-continue) and shows the progress; the cron finishes it if the screen is closed
    if (b.start) return res.json({ ok: true, recipients: n, started: true });
    const r = await E.processCampaign(Object.assign({}, c, { status: 'sending' }), 40000, base(req));
    return res.json(Object.assign({ ok: true, recipients: n }, r));
  };
  // where a sending stands: counts by status, the last people it reached and the errors, for the progress screen
  A['mail-progress'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const c = await getC(req.query.id); if (!c) return res.status(404).json({ error: 'not found' });
    const rows = await db.selectAll('email_sends', 'select=email,company,status,sent_at,error&campaign_id=eq.' + c.id, 60000);
    const s = { total: rows.length, queued: 0, sent: 0, held: 0, failed: 0 }, errs = {};
    rows.forEach((x) => { if (x.status === 'queued' || x.status === 'sending') s.queued++; else if (x.status === 'held') s.held++; else if (x.status === 'failed') s.failed++; else s.sent++; if (x.error && x.status !== 'sent') errs[x.error] = (errs[x.error] || 0) + 1; });
    const recent = rows.filter((x) => x.sent_at).sort((a, b2) => (a.sent_at < b2.sent_at ? 1 : -1)).slice(0, 8).map((x) => ({ email: x.email, company: x.company, at: x.sent_at }));
    return res.json({ campaign: { id: c.id, name: c.name, subject: c.subject, status: c.status, started_at: c.started_at, sent_at: c.sent_at }, stats: s, recent, errors: Object.keys(errs).map((k) => ({ error: k, n: errs[k] })).sort((a, b2) => b2.n - a.n).slice(0, 4), now: new Date().toISOString() });
  };
  A['mail-cancel'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const c = await getC(readBody(req).id); if (!c) return res.status(404).json({ error: 'not found' });
    if (c.status === 'scheduled') { await db.update('email_campaigns', 'id=eq.' + c.id, { status: 'draft', scheduled_at: null }); }
    else if (c.status === 'sending') { await db.update('email_campaigns', 'id=eq.' + c.id, { status: 'cancelled' }); await db.update('email_sends', 'campaign_id=eq.' + c.id + '&status=eq.queued', { status: 'held', error: 'Cancelled' }); }
    else return res.status(409).json({ error: 'Nothing to cancel.' });
    await audit(w.email, 'mail.cancel', 'email', c.id, null, { name: c.name });
    return res.json({ ok: true });
  };
  // keeps a sending going from the screen (the cron does the same every 5 minutes in production)
  A['mail-continue'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    if (w.role !== 'superadmin') return res.status(403).json({ error: 'Only a superadmin can send.' });
    const c = await getC(readBody(req).id); if (!c || c.status !== 'sending') return res.json({ ok: true, done: true });
    return res.json(Object.assign({ ok: true }, await E.processCampaign(c, Math.min(40000, Math.max(8000, parseInt(readBody(req).budget, 10) || 40000)), base(req))));
  };
  // wording of the portal e-mails: subject, title, a note on top and the button text; an empty save goes back to the built-in text
  A['mail-tx-save'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const ML = require('./mail'), b = readBody(req), key = clean(b.key, 40), t = ML.TEMPLATES.find((x) => x[0] === key); if (!t) return res.status(404).json({ error: 'not found' });
    const row = { subject: clean(b.subject, 200) || null, title: clean(b.title, 120) || null, note: String(b.note || '').replace(/\r/g, '').trim().slice(0, 1200) || null, cta_label: clean(b.cta_label, 60) || null };
    if (b.reset || (!row.subject && !row.title && !row.note && !row.cta_label)) await db.remove('email_templates', 'key=eq.' + key);
    else await db.insert('email_templates', [Object.assign({ key, updated_by: w.email, updated_at: new Date().toISOString() }, row)], { onConflict: 'key' });
    ML.resetTemplates(); await audit(w.email, 'mail.template', 'email', key, null, b.reset ? { reset: true } : row);
    return res.json({ ok: true });
  };
  A['mail-tx-preview'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const ML = require('./mail'), b = readBody(req), t = ML.TEMPLATES.find((x) => x[0] === clean(b.key, 40)); if (!t) return res.status(404).json({ error: 'not found' });
    const v = { number: 'SO-00008579', label: 'Quote', label_lower: 'quote' }, fill = (s) => String(s || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, k) => v[k.toLowerCase()] || '');
    const note = String(b.note || '').trim(), body = (note ? '<p style="margin:0 0 14px">' + ML.esc(fill(note)).replace(/\n/g, '<br>') + '</p>' : '') + '<p style="margin:0;padding:18px;border:1px dashed #c9ced3;border-radius:12px;color:#8a9097;text-align:center">The details of this e-mail (order lines, links, amounts) appear here and are written by the system.</p>';
    return res.json({ subject: fill(clean(b.subject, 200) || t[2]), html: ML.layout(fill(clean(b.title, 120) || t[3]), body, { url: base(req) + '/portal', label: clean(b.cta_label, 60) || 'Open the portal' }, { name: 'Alex Sample', greet: true }) });
  };
  // every campaign of a period side by side, plus who engages, what gets clicked and when: the base for the next e-mail
  A['mail-insights'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const days = [30, 90, 180, 365].includes(+req.query.days) ? +req.query.days : 90, since = new Date(Date.now() - days * 864e5).toISOString();
    const camps = (await db.select('email_campaigns', 'select=id,name,subject,status,started_at,sent_at&is_template=eq.false&status=in.(sent,sending,cancelled)&order=sent_at.desc.nullslast&limit=200')).filter((c) => (c.started_at || c.sent_at || '') >= since).slice(0, 80);
    const empty = { days, campaigns: [], totals: E.statsOf([]), parts: [], links: [], people: [], cold: [], coldCount: 0, tiers: [], hours: [], weekdays: [], groups: { hot: 0, warm: 0, cold: 0, fresh: 0 } };
    if (!camps.length) return res.json(empty);
    const ids = camps.map((c) => c.id).join(',');
    const [sends, clicks, N] = await Promise.all([db.selectAll('email_sends', 'select=id,campaign_id,customer_code,email,company,name,tier,status,sent_at,delivered_at,opened_at,open_count,clicked_at,click_count,unsubscribed_at&campaign_id=in.(' + ids + ')', 120000),
      db.selectAll('email_clicks', 'select=campaign_id,send_id,url,code,at&campaign_id=in.(' + ids + ')', 120000), names ? names().catch(() => ({})) : {}]);
    const reached = (x) => ['sent', 'bounced', 'complained'].includes(x.status), byC = {}, sid = {};
    sends.forEach((x) => { (byC[x.campaign_id] = byC[x.campaign_id] || []).push(x); sid[x.id] = x; });
    // robots out: clicks by mail scanners do not count, and each person's activity after the e-mail is gathered
    const cks = {}; clicks.forEach((k) => { (cks[k.send_id] = cks[k.send_id] || []).push(k); }); Object.keys(cks).forEach((id) => markBots(cks[id], sid[id] && sid[id].sent_at));
    const realC = {}; clicks.forEach((k) => { if (!k.bot) realC[k.send_id] = (realC[k.send_id] || 0) + 1; });
    const act = await ENG.activity(sends.filter((x) => x.clicked_at), { days: 30 }).catch((e) => { console.error('mail insights act', e.message); return {}; });
    const campaigns = camps.map((c) => { const st = E.statsOf(byC[c.id] || []); st.clicked = (byC[c.id] || []).filter((x) => realC[x.id]).length; return { id: c.id, name: c.name, subject: c.subject, status: c.status, at: c.started_at || c.sent_at, reached: st.reached, delivered: st.delivered, opened: st.opened, clicked: st.clicked, unsubscribed: st.unsubscribed, bounced: st.bounced, complained: st.complained }; });
    // parts and links
    const pm = {}, lm = {};
    clicks.forEach((k) => { if (k.bot) return; const s = sid[k.send_id], who = s ? (s.customer_code || s.email) : k.send_id;
      if (k.code) { const x = pm[k.code] || (pm[k.code] = { code: k.code, t: (N[k.code] && N[k.code].t) || '', clicks: 0, people: new Set(), camps: new Set() }); x.clicks++; x.people.add(who); x.camps.add(k.campaign_id); }
      else { const key = String(k.url || '').replace(/[?&]utm_[a-z]+=[^&#]*/g, '').replace(/\?$/, '').replace(/^https?:\/\/(www\.)?/, '').slice(0, 90); const x = lm[key] || (lm[key] = { key, clicks: 0, people: new Set() }); x.clicks++; x.people.add(who); } });
    // people: one line per customer (or per address when it is not a customer yet)
    const pp = {}, now = Date.now();
    sends.filter(reached).forEach((x) => { const key = x.customer_code || x.email, p = pp[key] || (pp[key] = { code: x.customer_code || null, company: x.company || '', email: x.email, tier: x.tier || '', received: 0, opened: 0, clicked: 0, clicks: 0, lastOpen: null, lastClick: null, lastSent: null, unsub: false });
      p.received++; if (x.opened_at) { p.opened++; if (!p.lastOpen || x.opened_at > p.lastOpen) p.lastOpen = x.opened_at; }
      const a = act[x.id]; p.score = (p.score || 0) + ENG.points(x, a); p.parts = p.parts || new Set(); p.lists = p.lists || 0; p.quotes = p.quotes || 0; p.orders = p.orders || 0;
      if (a && a.real) { p.clicked++; p.clicks += a.real; if (!p.lastClick || (a.last || x.clicked_at) > p.lastClick) p.lastClick = a.last || x.clicked_at; }
      if (a) { a.parts.forEach((c) => p.parts.add(c)); p.lists += a.lists.length; if ((a.real || a.parts.length) && a.quote) p.quotes++; if ((a.real || a.parts.length) && a.order) p.orders++; }
      if (x.sent_at && (!p.lastSent || x.sent_at > p.lastSent)) p.lastSent = x.sent_at; if (x.unsubscribed_at) p.unsub = true; if (!p.company && x.company) p.company = x.company; });
    const P = Object.values(pp), groups = { hot: 0, warm: 0, cool: 0, cold: 0, fresh: 0 };
    P.forEach((p) => { p.score = Math.max(0, Math.round((p.score || 0) * 10) / 10); p.group = ENG.level(p.score, p.received, p.opened); groups[p.group]++; p.partsN = p.parts ? p.parts.size : 0; p.topParts = p.parts ? [...p.parts].slice(0, 4) : []; delete p.parts; });
    const people = P.filter((p) => p.score > 0 && !p.unsub).sort((a, z) => z.score - a.score || z.clicks - a.clicks || (String(z.lastClick) > String(a.lastClick) ? 1 : -1)).slice(0, 100);
    const coldAll = P.filter((p) => p.group === 'cold' && !p.unsub).sort((a, z) => z.received - a.received);
    // by price tier
    const tm = {}; sends.filter(reached).forEach((x) => { const t = tm[x.tier || 'No tier'] || (tm[x.tier || 'No tier'] = { tier: x.tier || 'No tier', reached: 0, opened: 0, clicked: 0 }); t.reached++; if (x.opened_at) t.opened++; if (realC[x.id]) t.clicked++; });
    // when people click (Eastern time)
    const hours = Array.from({ length: 24 }, () => 0), wd = Array.from({ length: 7 }, () => 0), fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false, weekday: 'short' }), WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    clicks.forEach((k) => { if (k.bot) return; try { const o = {}; fmt.formatToParts(new Date(k.at)).forEach((x) => { o[x.type] = x.value; }); hours[(+o.hour) % 24]++; wd[WD[o.weekday]]++; } catch (e) { /* bad date */ } });
    const all = sends.filter(reached);
    return res.json({ days, campaigns, totals: E.statsOf(sends), unique: { people: P.length, opened: P.filter((p) => p.opened).length, clicked: P.filter((p) => p.clicked).length }, groups,
      parts: Object.values(pm).map((x) => ({ code: x.code, t: x.t, clicks: x.clicks, people: x.people.size, camps: x.camps.size })).sort((a, z) => z.people - a.people || z.clicks - a.clicks).slice(0, 40),
      links: Object.values(lm).map((x) => ({ key: x.key, clicks: x.clicks, people: x.people.size })).sort((a, z) => z.people - a.people).slice(0, 25),
      people, cold: coldAll.slice(0, 60), coldCount: coldAll.length, tiers: Object.values(tm).sort((a, z) => z.reached - a.reached), hours, weekdays: wd, clicksTotal: clicks.filter((k) => !k.bot).length, sentTotal: all.length });
  };
  // ---- automatic follow-ups: marketing writes the rules, a superadmin switches them on -------------------------------------
  const FU = require('./mail-followup');
  const fuClean = (b) => ({ name: clean(b.name, 120), source_id: uuid(b.source_id) ? b.source_id : null, wait_days: Math.max(1, Math.min(21, parseInt(b.wait_days, 10) || 3)), rule: FU.RULES[b.rule] ? b.rule : 'viewed_no_quote', template_id: uuid(b.template_id) ? b.template_id : null, max_parts: Math.max(1, Math.min(12, parseInt(b.max_parts, 10) || 6)) });
  A['mail-fu-list'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const [rules, tpls, camps, kids] = await Promise.all([db.select('email_followups', 'select=*&order=created_at.desc').catch(() => []),
      db.select('email_campaigns', 'select=id,name,subject&is_template=eq.true&status=neq.archived&order=updated_at.desc&limit=100'),
      db.select('email_campaigns', 'select=id,name,started_at&is_template=eq.false&followup_id=is.null&status=in.(sent,sending)&order=started_at.desc&limit=40'),
      db.select('email_campaigns', 'select=id,followup_id,source_id,status&followup_id=not.is.null&limit=500').catch(() => [])]);
    const kidIds = kids.map((k) => k.id), st = {};
    if (kidIds.length) { const all = await db.selectAll('email_sends', 'select=campaign_id,status,opened_at,clicked_at&campaign_id=in.(' + kidIds.join(',') + ')', 60000); const of = {}; kids.forEach((k) => { of[k.id] = k.followup_id; }); all.forEach((x) => { const f = of[x.campaign_id], t = st[f] || (st[f] = { sent: 0, queued: 0, opened: 0, clicked: 0, campaigns: [] }); if (x.status === 'sent') t.sent++; if (x.status === 'queued') t.queued++; if (x.opened_at) t.opened++; if (x.clicked_at) t.clicked++; }); kids.forEach((k) => { const t = st[k.followup_id] || (st[k.followup_id] = { sent: 0, queued: 0, opened: 0, clicked: 0, campaigns: [] }); t.campaigns.push(k.id); }); }
    return res.json({ rules: rules.map((r) => Object.assign(r, { stats: st[r.id] || null })), rulesInfo: Object.keys(FU.RULES).map((k) => ({ key: k, name: FU.RULES[k].name })), templates: tpls, campaigns: camps, canApprove: w.role === 'superadmin' });
  };
  A['mail-fu-save'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b = readBody(req), d = fuClean(b), now = new Date().toISOString(); if (!d.name) return res.status(400).json({ error: 'Give the follow-up a name.' });
    // any change switches the rule off: a superadmin looks at it again before it sends
    Object.assign(d, { updated_by: w.email, updated_at: now, active: false, approved_by: null, approved_at: null });
    let row; if (uuid(b.id)) row = (await db.update('email_followups', 'id=eq.' + b.id, d))[0]; else row = (await db.insert('email_followups', [Object.assign(d, { created_by: w.email })]))[0];
    await audit(w.email, 'mail.followup_save', 'email', row && row.id, null, d);
    return res.json({ ok: true, rule: row });
  };
  A['mail-fu-toggle'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    if (w.role !== 'superadmin') return res.status(403).json({ error: 'Only a superadmin can switch a follow-up on or off.' });
    const b = readBody(req); if (!uuid(b.id)) return res.status(400).json({ error: 'bad id' });
    const r = (await db.select('email_followups', 'select=*&id=eq.' + b.id + '&limit=1'))[0]; if (!r) return res.status(404).json({ error: 'not found' });
    if (b.on) { const t = r.template_id && (await db.select('email_campaigns', 'select=subject,content&id=eq.' + r.template_id + '&limit=1'))[0];
      if (!t || !t.subject) return res.status(400).json({ error: 'Pick a template with a subject first.' }); }
    const up = b.on ? { active: true, approved_by: w.email, approved_at: new Date().toISOString() } : { active: false };
    await db.update('email_followups', 'id=eq.' + r.id, up); await audit(w.email, b.on ? 'mail.followup_on' : 'mail.followup_off', 'email', r.id, null, { name: r.name });
    return res.json({ ok: true });
  };
  A['mail-fu-preview'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const r = uuid(req.query.id) ? (await db.select('email_followups', 'select=*&id=eq.' + req.query.id + '&limit=1'))[0] : null; if (!r) return res.status(404).json({ error: 'not found' });
    const list = await FU.candidates(Object.assign({}, r, { approved_at: r.approved_at || new Date(Date.now() - 30 * 864e5).toISOString() }), { dry: true });
    const N = names ? await names().catch(() => ({})) : {};
    return res.json({ people: list.slice(0, 200).map((x) => ({ email: x.s.email, company: x.s.company, campaign: x.src.name, sent_at: x.s.sent_at, waiting: x.waiting, parts: x.parts.map((c) => ({ code: c, t: (N[c] && N[c].t) || '' })) })), total: list.length });
  };
  A['mail-fu-template'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const T = FU.STANDARD, ins = await db.insert('email_campaigns', [{ name: T.name, subject: T.subject, preheader: T.preheader, lang: 'en', content: T.content, audience: {}, is_template: true, created_by: w.email, updated_by: w.email }]);
    return res.json({ ok: true, campaign: ins[0] });
  };
  // one recipient, step by step: the e-mail, opens, clicks (robots flagged), what they did on the site and portal, quotes and orders afterwards
  A['mail-person'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const sid = E.untok(req.query.k); if (!sid) return res.status(400).json({ error: 'bad link' });
    const s = (await db.select('email_sends', 'select=id,campaign_id,email,name,company,customer_code,status,sent_at,delivered_at,opened_at,open_count,clicked_at,click_count,unsubscribed_at&id=eq.' + sid + '&limit=1'))[0];
    if (!s) return res.status(404).json({ error: 'not found' });
    const t0 = s.sent_at || s.created_at, t1 = new Date(Date.parse(t0 || Date.now()) + 30 * 864e5).toISOString(), em = String(s.email || '').toLowerCase();
    const comps = s.customer_code ? await db.select('companies', 'select=id&unleashed_code=eq.' + encodeURIComponent(s.customer_code) + '&limit=5').catch(() => []) : [];
    const cids = comps.map((x) => x.id), win = '&at=gte.' + t0 + '&at=lte.' + t1;
    const or = ['send_id.eq.' + sid, 'who.eq.' + encodeURIComponent('"' + em.replace(/["\\,()]/g, '') + '"')].concat(cids.length ? ['company_id.in.(' + cids.join(',') + ')'] : []).join(',');
    const [clicks, evs, quotes, props, orders] = await Promise.all([
      db.select('email_clicks', 'select=url,code,at&send_id=eq.' + sid + '&order=at&limit=500'),
      t0 ? db.select('events', 'select=at,type,path,code,qty,query,props,device,city,region,country,visitor_id,send_id&or=(' + or + ')' + win + '&order=at&limit=400').catch(() => []) : [],
      t0 ? db.select('quotes', 'select=number,status,created_at,contact_email,unleashed_number&created_at=gte.' + t0 + '&created_at=lte.' + t1 + '&or=(contact_email.eq.' + encodeURIComponent('"' + em.replace(/["\\,()]/g, '') + '"') + (cids.length ? ',company_id.in.(' + cids.join(',') + ')' : '') + ')&limit=20').catch(() => []) : [],
      t0 ? db.select('proposals', 'select=number,doc_type,status,created_at,sent_at,accepted_at&contact_email=eq.' + encodeURIComponent(em) + '&created_at=gte.' + t0 + '&limit=20').catch(() => []) : [],
      t0 && s.customer_code ? db.select('sales_orders', 'select=number,order_date,subtotal&is_return=eq.false&customer_code=eq.' + encodeURIComponent(s.customer_code) + '&order_date=gte.' + String(t0).slice(0, 10) + '&order_date=lte.' + t1.slice(0, 10) + '&order=order_date&limit=50').catch(() => []) : []]);
    markBots(clicks, s.sent_at);
    // a visit counts as a robot's when it happened inside the robot clicks' burst
    const bw = clicks.filter((k) => k.bot).map((k) => Date.parse(k.at)), botT = (t) => bw.some((b) => Math.abs(b - t) < 20000) || (s.sent_at && t - Date.parse(s.sent_at) < 120000);
    const bv = new Set(); evs.forEach((e) => { if (e.type === 'campaign_click' && botT(Date.parse(e.at))) bv.add(e.visitor_id); });
    const out = evs.map((e) => ({ at: e.at, type: e.type, path: e.path, code: e.code, qty: e.qty, query: e.query, list: e.props && e.props.list, items: e.props && (e.props.items || e.props.qty), device: e.device, place: [e.city, e.region, e.country].filter(Boolean).join(', '), via: e.send_id ? 'email' : 'account', bot: bv.has(e.visitor_id) || undefined, v: String(e.visitor_id || '').slice(0, 4) }));
    s.code = s.customer_code || null; delete s.id; delete s.customer_code; delete s.campaign_id;
    return res.json({ send: s, clicks: clicks.map((k) => ({ at: k.at, code: k.code, url: k.url.replace(/[?&]utm_[a-z]+=[^&#]*/g, '').replace(/\?$/, ''), bot: k.bot || undefined })), events: out,
      quotes, proposals: props, orders: orders.map((o) => ({ number: o.number, date: o.order_date, total: Math.round(Number(o.subtotal) || 0) })), tracked: evs.some((e) => e.send_id) });
  };
  A['mail-report'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const c = await getC(req.query.id); if (!c) return res.status(404).json({ error: 'not found' });
    if (req.query.sync) await E.syncDelivery(c.id, 30).catch((e) => console.error('delivery sync', e.message));
    const [sends, clicks] = await Promise.all([db.selectAll('email_sends', 'select=id,customer_code,email,name,company,status,error,sent_at,delivered_at,opened_at,open_count,clicked_at,click_count,unsubscribed_at&campaign_id=eq.' + c.id + '&order=clicked_at.desc.nullslast,opened_at.desc.nullslast', 20000), db.selectAll('email_clicks', 'select=url,code,send_id,at&campaign_id=eq.' + c.id, 50000)]);
    // security scanners (Microsoft, Mimecast, Barracuda...) open every link of an e-mail seconds after it arrives: those clicks are flagged as robots
    const sentOf = {}; sends.forEach((s) => { sentOf[s.id] = s.sent_at; }); const cs = {}; clicks.forEach((k) => { (cs[k.send_id] = cs[k.send_id] || []).push(k); });
    Object.keys(cs).forEach((id) => markBots(cs[id], sentOf[id]));
    const hum = {}; clicks.forEach((k) => { if (!k.bot) hum[k.send_id] = (hum[k.send_id] || 0) + 1; });
    const by = {}; clicks.forEach((k) => { const key = k.code || k.url.replace(/[?&]utm_[a-z]+=[^&#]*/g, '').replace(/\?$/, ''); const x = by[key] || (by[key] = { key, code: k.code || null, n: 0, people: new Set(), hn: 0, hpeople: new Set() }); x.n++; x.people.add(k.send_id); if (!k.bot) { x.hn++; x.hpeople.add(k.send_id); } });
    // what the customers who received it ordered afterwards (invoiced orders in Unleashed): a hint of the effect, not proof
    let sales = null; const t0 = c.started_at || c.sent_at;
    if (t0) { try { const day = String(t0).slice(0, 10), codes = [...new Set(sends.filter((s) => s.customer_code && ['sent', 'bounced', 'complained'].includes(s.status)).map((s) => s.customer_code))], clk = new Set(sends.filter((s) => s.clicked_at && s.customer_code).map((s) => s.customer_code)), ord = [];
      for (let i = 0; i < codes.length; i += 120) ord.push(...(await db.select('sales_orders', 'select=customer_code,order_date,subtotal&is_return=eq.false&order_date=gte.' + day + '&customer_code=in.(' + codes.slice(i, i + 120).map((x) => encodeURIComponent('"' + String(x).replace(/["\\]/g, '') + '"')).join(',') + ')&limit=5000')));
      const within = (o, d) => (Date.parse(o.order_date) - Date.parse(day)) / 864e5 <= d, sum = (l) => ({ orders: l.length, revenue: Math.round(l.reduce((t, o) => t + (Number(o.subtotal) || 0), 0)), customers: new Set(l.map((o) => o.customer_code)).size });
      sales = { since: day, customers: codes.length, clickers: clk.size, all7: sum(ord.filter((o) => within(o, 7))), all30: sum(ord.filter((o) => within(o, 30))), click7: sum(ord.filter((o) => clk.has(o.customer_code) && within(o, 7))), click30: sum(ord.filter((o) => clk.has(o.customer_code) && within(o, 30))) }; } catch (e) { console.error('mail sales', e.message); } }
    // one pass over what each person did after the e-mail (real clicks, parts, lists, quotes, invoiced orders), for the funnel and the call list
    let act = {};
    try { act = await ENG.activity(sends.filter((s) => s.clicked_at), { days: 30 }); } catch (e) { console.error('mail activity', e.message); }
    const N = names ? await names().catch(() => ({})) : {};
    // the funnel follows only the people who clicked this e-mail for real (robots left out), and only what they did in the 30 days after it:
    // looked at a part or built a list, asked for a quote (site, portal, proposal, or a Parked order in Unleashed), ordered (Unleashed).
    let funnel = null;
    if (t0) { try {
      const day = String(t0).slice(0, 10), feat = new Set();
      String(((c.content || {}).html) || '').replace(/data-mx-products=\\?"([^"\\]+)/g, (m, l) => { l.split(',').forEach((x) => x.trim() && feat.add(x.trim())); return m; });
      const clk = sends.filter((s) => act[s.id] && act[s.id].real > 0), codes = new Set(clk.map((s) => s.customer_code).filter(Boolean)), live = {};
      let readUL = true;
      if (UL.configured() && codes.size) {
        try { for (let page = 1; page <= 10; page++) {
          const d = await UL.ul('SalesOrders/' + page, 'orderStatus=Parked,Placed,Backordered,Completed&startDate=' + day + '&pageSize=200', { timeoutMs: 15000 });
          (d.Items || []).forEach((o) => { const cc = o.Customer && o.Customer.CustomerCode; if (!cc || !codes.has(cc)) return; const od = String(o.OrderDate || '').replace(/\/Date\((\d+).*/, (m, n) => new Date(+n).toISOString());
            (live[cc] = live[cc] || []).push({ n: o.OrderNumber, st: o.OrderStatus, at: od, total: Math.round(Number(o.SubTotal) || 0), feat: (o.SalesOrderLines || []).some((l) => l.Product && feat.has(l.Product.ProductCode)) }); });
          if (!d.Pagination || page >= (d.Pagination.NumberOfPages || 1)) break;
        } } catch (e) { readUL = false; console.error('mail funnel orders', e.message); }
      } else if (codes.size) readUL = false;
      // an Unleashed order counts for a person when it is from their company, after their send and within 30 days of it
      const mine = (s) => (live[s.customer_code] || []).filter((o) => !o.at || (o.at >= String(s.sent_at).slice(0, 10) && Date.parse(o.at) - Date.parse(s.sent_at) <= 30 * 864e5));
      const person = (s, extra) => Object.assign({ k: E.tok(s.id), email: s.email, name: s.name || '', company: s.company || '', code: s.customer_code || null }, extra);
      const looked = [], quoted = [], ordered = [], seen = new Set(); let value = 0, featured = 0, nOrders = 0;
      clk.forEach((s) => { const a = act[s.id], os = mine(s), parked = os.filter((o) => o.st === 'Parked'), real = os.filter((o) => o.st !== 'Parked');
        if (a.parts.length || a.lists.length) looked.push(person(s, { parts: a.parts.slice(0, 6).map((x) => ({ code: x, t: (N[x] && N[x].t) || '', list: a.lists.includes(x) })) }));
        if (a.quote || parked.length) quoted.push(person(s, { at: a.quote || (parked[0] && parked[0].at) || null, parked: parked.map((o) => o.n) }));
        if (real.length || a.order) { ordered.push(person(s, { orders: real.map((o) => ({ n: o.n, st: o.st, total: o.total, feat: o.feat })), invoiced: a.order ? a.orderTotal : 0 }));
          real.forEach((o) => { if (seen.has(o.n)) return; seen.add(o.n); nOrders++; value += o.total; if (o.feat) featured++; }); } });
      funnel = { since: day, clicked: clk.length, looked: looked.length, quoted: quoted.length, ordered: ordered.length, orders: readUL ? nOrders : null, ordersValue: readUL ? value : null, featured: readUL ? featured : null,
        who: { clicked: clk.map((s) => person(s, { clicks: act[s.id].real, last: act[s.id].last })), looked, quoted, ordered } };
    } catch (e) { console.error('mail funnel', e.message); } }
    // the call list: real clicks on parts or lists built, and no quote or order yet
    let hot = [];
    try {
      const hs = sends.filter((s) => ENG.isHot(act[s.id]));
      const codes = [...new Set(hs.map((s) => s.customer_code).filter(Boolean))], ul = {};
      for (let i = 0; i < codes.length; i += 100) (await db.select('ul_customers', 'select=code,salesperson,phone,contact_name&code=in.(' + codes.slice(i, i + 100).map((x) => encodeURIComponent('"' + String(x).replace(/["\\,()]/g, '') + '"')).join(',') + ')').catch(() => [])).forEach((u) => { ul[u.code] = u; });
      hot = hs.map((s) => { const a = act[s.id], u = ul[s.customer_code] || {}; return { k: E.tok(s.id), email: s.email, name: s.name || u.contact_name || '', company: s.company || '', code: s.customer_code || null, salesperson: u.salesperson || '', phone: u.phone || '',
        parts: a.parts.slice(0, 8).map((c) => ({ code: c, t: (N[c] && N[c].t) || '' })), lists: a.lists.slice(0, 8), real: a.real, last: a.last, score: Math.round(ENG.points(s, a) * 10) / 10 }; })
        .sort((x, z) => (z.lists.length ? 1 : 0) - (x.lists.length ? 1 : 0) || z.score - x.score || String(z.last).localeCompare(String(x.last)));
    } catch (e) { console.error('mail hot', e.message); }
    sends.forEach((s) => { s.code = s.customer_code || null; s.k = E.tok(s.id); s.hc = hum[s.id] || 0; s.bc = (s.click_count || 0) && cs[s.id] ? cs[s.id].filter((k) => k.bot).length : 0; delete s.id; delete s.customer_code; });
    const st = E.statsOf(sends); st.humanClicked = sends.filter((s) => s.hc > 0).length;
    return res.json({ sales, funnel, campaign: { id: c.id, name: c.name, subject: c.subject, status: c.status, scheduled_at: c.scheduled_at, started_at: c.started_at, sent_at: c.sent_at }, stats: st, hot,
      links: Object.values(by).map((x) => ({ key: x.key, code: x.code, clicks: x.n, people: x.people.size, hclicks: x.hn, hpeople: x.hpeople.size })).sort((a, z) => z.hpeople - a.hpeople || z.people - a.people).slice(0, 60), sends: sends.slice(0, 1500), hook: !!process.env.RESEND_WEBHOOK_SECRET });
  };
};
