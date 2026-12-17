// Admin handlers of Marketing > Social media: the agenda (approve, ask for changes, edit, schedule or publish through
// Zernio, copy to a later cycle), the dashboard of the networks and the inbox of comments and messages.
const fs = require('fs');
const path = require('path');
const SZ = require('./social-zernio');
const AG = SZ.AG;

const DASH = { at: 0, v: null };
const SOCIAL_RE = { ig: /instagram|(^|\W)ig(\W|$)/i, fb: /facebook|(^|\W)fb(\W|$)|fb\.me|m\.me/i, li: /linkedin|lnkd\.in/i };
function netOfVisit(ref, utm) { const s = String(ref || '') + ' ' + String((utm && (utm.source || '')) || ''); for (const k of ['ig', 'fb', 'li']) if (SOCIAL_RE[k].test(s)) return k; return ''; }

module.exports = function mount(A, H) {
  const { who, can, originOk, readBody, clean, audit } = H;
  const role = async (req, res, post) => {
    if (post && (req.method !== 'POST' || !originOk(req))) { res.status(405).json({ error: 'method' }); return null; }
    const w = await who(req, res); if (!w) return null;
    if (!can(w, 'marketing')) { res.status(403).json({ error: 'role' }); return null; }
    return w;
  };

  A['social-list'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const P = await SZ.allPosts();
    const [ap, ed, fila, lg] = await Promise.all(['aprovacoes', 'edicoes', 'fila', 'log'].map((c) => AG.readCol(c).then((r) => r.docs).catch((e) => { console.error('social read', c, e.message); return null; })));
    try { await SZ.zSync(fila, P); } catch (e) {}
    const hist = await AG.readCol('historico').then((r) => r.docs).catch(() => ({}));
    let plan = null, arch = [];
    try { plan = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'agenda', 'ciclo.json'), 'utf8')); } catch (e) {}
    try { arch = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'agenda', 'arquivo-2026-11.json'), 'utf8')).map((x) => ({ id: x.id, date: x.date, time: x.time, kind: x.kind, title: x.title, n: (x.imgs || []).length })); } catch (e) {}
    // links per network; older records kept only the URLs, in the same order as the networks
    const zst = (d) => d && { id: d.zernio || '', at: d.at || '', err: d.err || '', nets: d.nets || [], status: d.status || '', pubAt: d.pubAt || '', urls: d.urls || [],
      links: d.links || ((d.urls || []).length === (d.nets || []).length ? (d.nets || []).map((n, i) => ({ n, u: d.urls[i] })) : (d.urls || []).map((u) => ({ n: 'link', u }))) };
    return res.json({ storage: !!ap, canPublish: w.role === 'superadmin', z: { on: !!SZ.ZK(), li: !!SZ.ACC().li, stories: SZ.STORIES() }, plan, arch, hist: Object.keys(hist || {}).map((k) => Object.assign({ id: k }, hist[k])).slice(0, 300),
      pieces: P.map((p) => ({ id: p.id, copyOf: p.copyOf || '', v: (String((p.imgs || [])[0] || '').match(/\?v=(\w+)/) || [])[1] || '', date: p.date, time: p.time, pilar: p.pilar, kind: p.kind, title: p.title, cap: p.cap, note: p.note || '',
        imgs: (p.imgs || []).map((x, i) => { const o = ed && ed[p.id] && ed[p.id].imgs && ed[p.id].imgs[i]; return /^https:\/\//.test(o || '') ? o : String(x).replace(/^m\//, '').replace(/\?.*$/, ''); }),
        ap: (ap && ap[p.id]) || null, ed: (ed && ed[p.id]) || null, queued: !!(fila && fila[p.id] && ap && ap[p.id] && ap[p.id].status === 'aprovado'), z: (fila && zst(fila[p.id])) || null, nets: SZ.netsOf(ed && ed[p.id]), log: (lg && lg[p.id] && lg[p.id].items) || [] })) });
  };
  // every decision is kept as a line of the piece's log (shown as a conversation), and only approved pieces sit in the publishing queue
  const logAdd = (id, t, por, em, nota) => AG.mutateWith('log', id, (cur) => ({ items: ((cur && cur.items) || []).concat([{ t, por, em, nota: nota || '' }]).slice(-200) })).catch((e) => console.error('social log', e && e.message));
  const unqueue = async (id) => { try { const d = (await AG.readCol('fila')).docs[id]; await SZ.zCancel(d); } catch (e) { console.error('social zernio cancel', e && e.message); } return AG.mutateWith('fila', id, () => undefined).catch((e) => console.error('social queue', e && e.message)); };

  A['social-save'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b = readBody(req), id = clean(b.id, 24), P = await SZ.allPosts(), p = P.find((x) => x.id === id);
    if (!p) return res.status(404).json({ error: 'This piece is not on the agenda.' });
    const por = 'n:' + String(w.email).split('@')[0], em = new Date().toISOString();
    try {
      const fl = (await AG.readCol('fila')).docs[id];
      if (b.op === 'duplicate') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) return res.status(400).json({ error: 'Pick the day of the copy.' });
        const tm = String(b.time || '').match(/^(\d{1,2})[:h](\d{2})$/), time = tm ? String(tm[1]).padStart(2, '0') + 'h' + tm[2] : p.time;
        const base = p.copyOf || p.id, C = (await AG.readCol('copias')).docs || {}; let n = 1; while (C[base + 'r' + n] || P.find((x) => x.id === base + 'r' + n)) n++;
        const nid = base + 'r' + n, src = (await AG.readCol('edicoes')).docs[id] || null;
        await AG.mutate('copias', nid, 'set', { from: base, date: b.date, time, title: (src && src.title) || p.title, por, em });
        // the copy keeps the texts, networks, alt text and new pictures of the piece it came from, and starts as a draft
        if (src) { const c = Object.assign({}, src, { por, em }); delete c.date; delete c.time; await AG.mutate('edicoes', nid, 'set', c); }
        await logAdd(nid, 'duplicate', por, em, 'Copy of ' + id + ' (' + p.title + ')');
        await audit(w.email, 'social.duplicate', 'social', id, null, { copy: nid, date: b.date });
        return res.json({ ok: true, id: nid });
      }
      if (fl && fl.status === 'publicado' && b.op !== 'comment') return res.status(409).json({ error: 'This piece is already published. Change it on the network itself.' });
      if (b.op === 'publish') {
        if (w.role !== 'superadmin') return res.status(403).json({ error: 'Only a superadmin can publish right away. Approve and schedule it, or ask a superadmin.' });
        const ed = (await AG.readCol('edicoes')).docs[id] || null;
        if (fl && fl.zernio) { try { await SZ.zCancel(fl); } catch (e) { return res.status(503).json({ error: e.message }); } }
        let z; try { z = await SZ.zSchedule(p, ed, true); } catch (e) { console.error('social zernio now', e && e.message); z = { err: 'Could not reach Zernio. Try again in a moment.' }; }
        if (!z.zernio) { await logAdd(id, 'publish', por, em, 'Not published: ' + z.err); return res.json({ ok: true, warn: z.err, fail: true }); }
        await AG.mutate('aprovacoes', id, 'set', { status: 'aprovado', nota: '', por, em });
        await AG.mutate('fila', id, 'set', Object.assign({ status: 'na fila', por, em }, z));
        await logAdd(id, 'publish', por, em, 'Publishing now on ' + z.nets.join(', ') + ' (goes out within a minute)');
        await audit(w.email, 'social.publish', 'social', id, null, { zernio: z.zernio });
        return res.json({ ok: true, now: true });
      }
      if (b.op === 'approve' || b.op === 'schedule') {
        const ed = (await AG.readCol('edicoes')).docs[id] || null;
        if (b.op === 'schedule' && !(((await AG.readCol('aprovacoes')).docs[id] || {}).status === 'aprovado')) return res.status(400).json({ error: 'Approve the piece first.' });
        if (fl && fl.zernio) { try { await SZ.zCancel(fl); } catch (e) { return res.status(503).json({ error: e.message }); } }
        let z; try { z = await SZ.zSchedule(p, ed); } catch (e) { console.error('social zernio', e && e.message); z = { err: 'Could not reach Zernio. Try again in a moment.' }; }
        if (b.op === 'approve') await AG.mutate('aprovacoes', id, 'set', { status: 'aprovado', nota: '', por, em });
        await AG.mutate('fila', id, 'set', Object.assign({ status: 'na fila', por, em }, z));
        await logAdd(id, b.op, por, em, z.err ? 'Not scheduled: ' + z.err : 'Scheduled for ' + z.at.replace('T', ' ').slice(0, 16) + ' ET on ' + z.nets.join(', '));
        if (z.err) { await audit(w.email, 'social.' + b.op, 'social', id, null, { err: z.err.slice(0, 200) }); return res.json({ ok: true, warn: z.err }); }
      }
      else if (b.op === 'comment') { const nota = String(b.note || '').trim().slice(0, 2000); if (!nota) return res.status(400).json({ error: 'Write the message first.' }); await logAdd(id, 'comment', por, em, nota); }
      else if (b.op === 'adjust') { const nota = String(b.note || '').trim().slice(0, 2000); if (!nota) return res.status(400).json({ error: 'Write what should change.' }); await AG.mutate('aprovacoes', id, 'set', { status: 'ajuste', nota, por, em }); await unqueue(id); await logAdd(id, 'adjust', por, em, nota); }
      else if (b.op === 'reset') { await AG.mutate('aprovacoes', id, 'set', { status: 'aguardando', nota: '', por, em }); await unqueue(id); await logAdd(id, 'reset', por, em); }
      else if (b.op === 'edit') {
        const e = b.edit || {}, o = { por, em, cap: {} };
        if (/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) o.date = e.date;
        const tm = String(e.time || '').match(/^(\d{1,2})[:h](\d{2})$/); if (tm && +tm[1] < 24 && +tm[2] < 60) o.time = String(tm[1]).padStart(2, '0') + 'h' + tm[2];
        if (typeof e.title === 'string' && e.title.trim()) o.title = e.title.trim().slice(0, 140);
        SZ.NETS.forEach((n) => { if (e.cap && typeof e.cap[n] === 'string') o.cap[n] = e.cap[n].slice(0, n === 'li' ? 3000 : 2200); });
        if (Array.isArray(e.nets)) { o.nets = SZ.DEFN.filter((x) => e.nets.includes(x)); if (!o.nets.length) return res.status(400).json({ error: 'Pick at least one network.' }); }
        if (e.alt && typeof e.alt === 'object') { o.alt = {}; (p.imgs || []).forEach((_, i) => { const t = String(e.alt[i] || '').trim(); if (t) o.alt[i] = t.slice(0, 1000); }); }
        await AG.mutate('edicoes', id, 'update', o);
        // an edited piece goes back to waiting: what was approved is no longer what is on the page
        await AG.mutate('aprovacoes', id, 'set', { status: 'aguardando', nota: '', por, em }); await unqueue(id); await logAdd(id, 'edit', por, em);
      } else if (b.op === 'img-restore') {
        const i = parseInt(b.i, 10), cur = ((await AG.readCol('edicoes')).docs[id] || {}).imgs || {}; delete cur[i];
        await AG.mutate('edicoes', id, 'update', { imgs: cur, por, em });
      } else return res.status(400).json({ error: 'op' });
    } catch (e) { console.error('social save', e && e.message); return res.status(503).json({ error: 'Could not save. Try again in a moment.' }); }
    await audit(w.email, 'social.' + b.op, 'social', id, null, b.op === 'adjust' ? { note: String(b.note || '').slice(0, 300) } : null);
    return res.json({ ok: true });
  };

  // a new picture for one screen of a piece (made in the design canvas or anywhere else): kept beside the original
  A['social-upload'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    if (!process.env.FOTOS_READ_WRITE_TOKEN) return res.status(500).json({ error: 'The photo store is not set up.' });
    const b = readBody(req), id = clean(b.id, 24), p = (await SZ.allPosts()).find((x) => x.id === id), i = parseInt(b.i, 10);
    if (!p || !(i >= 0 && i < (p.imgs || []).length)) return res.status(404).json({ error: 'This screen is not on the agenda.' });
    const buf = Buffer.from(String(b.data || '').replace(/^data:[^,]*,/, ''), 'base64');
    if (!buf.length || buf.length > 3.2 * 1024 * 1024) return res.status(400).json({ error: 'The image must be 3 MB or less.' });
    try {
      const sharp = require('sharp'), img = sharp(buf, { failOn: 'none' }).rotate(), meta = await img.metadata();
      if (!['jpeg', 'png', 'webp'].includes(meta.format)) return res.status(400).json({ error: 'Use a JPG, PNG or WebP image.' });
      const out = await img.resize({ width: 1440, withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
      const { put } = require('@vercel/blob'), name = 'social/' + id + '_' + String(i + 1).padStart(2, '0') + '_' + require('crypto').randomBytes(6).toString('hex') + '.jpg';
      const r = await put(name, out, { access: 'public', token: process.env.FOTOS_READ_WRITE_TOKEN, contentType: 'image/jpeg', addRandomSuffix: false, cacheControlMaxAge: 31536000 });
      const por = 'n:' + String(w.email).split('@')[0], em = new Date().toISOString(), cur = ((await AG.readCol('edicoes')).docs[id] || {}).imgs || {}; cur[i] = r.url;
      await AG.mutate('edicoes', id, 'update', { imgs: cur, por, em });
      await AG.mutate('aprovacoes', id, 'set', { status: 'aguardando', nota: '', por, em });
      await unqueue(id); await logAdd(id, 'upload', por, em, 'Screen ' + (i + 1)); await audit(w.email, 'social.upload', 'social', id, null, { screen: i + 1, url: r.url });
      return res.json({ ok: true, url: r.url });
    } catch (e) { console.error('social upload', e && e.message); return res.status(503).json({ error: 'Could not save the picture. Try again in a moment.' }); }
  };

  // the pictures of the pieces sit behind the agenda password; here they are served to a signed-in admin
  A['social-img'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const f = String(req.query.f || ''); if (!/^m\d{2}_\d{2}\.jpg$/.test(f)) return res.status(400).end();
    try { const buf = fs.readFileSync(path.join(process.cwd(), 'agenda', 'm', f)); res.setHeader('Content-Type', 'image/jpeg'); res.setHeader('Cache-Control', 'private, max-age=86400'); return res.status(200).send(buf); }
    catch (e) { return res.status(404).end(); }
  };

  // ---- Dashboard: followers and post results from Zernio (posts made anywhere, not only through Zernio), visits and
  // leads from the networks from the site's own tracking. Kept for 10 minutes.
  A['social-dash'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    // the period: from and to as YYYY-MM-DD (at most 366 days, Zernio's limit), the last 30 days by default
    const D = /^\d{4}-\d{2}-\d{2}$/, today = new Date().toISOString().slice(0, 10);
    let to = D.test(req.query.to || '') ? req.query.to : today, from = D.test(req.query.from || '') ? req.query.from : new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
    if (to > today) to = today; if (from > to) from = to;
    if ((Date.parse(to) - Date.parse(from)) / 864e5 > 365) from = new Date(Date.parse(to) - 365 * 864e5).toISOString().slice(0, 10);
    const key = from + '_' + to;
    if (DASH.v && DASH.key === key && Date.now() - DASH.at < 10 * 60 * 1000 && !req.query.fresh) return res.json(DASH.v);
    const since = new Date(from + 'T00:00:00Z'), until = new Date(Date.parse(to + 'T00:00:00Z') + 864e5), days = Math.round((until - since) / 864e5), a = SZ.ACC(), accs = ['ig', 'fb', 'li'].filter((k) => a[k]);
    const out = { days, from, to, z: !!SZ.ZK(), followers: [], posts: [], err: '', site: null };
    if (SZ.ZK()) {
      try {
        const f = await SZ.zf('GET', '/accounts/follower-stats?accountIds=' + accs.map((k) => a[k]).join(',') + '&fromDate=' + from + '&toDate=' + to + '&granularity=' + (days > 120 ? 'monthly' : days > 31 ? 'weekly' : 'daily'));
        if (f.status === 402 || f.status === 403) out.err = 'The Zernio plan does not include analytics yet.';
        else if (f.j && f.j.accounts) out.followers = f.j.accounts.map((x) => ({ net: x.platform, name: x.displayName || x.username, now: x.currentFollowers || 0, growth: x.growth || 0, pct: x.growthPercentage || 0, series: ((f.j.stats || {})[x._id] || []).map((s) => [s.date || s.period || '', s.followers != null ? s.followers : s.count]).filter((s) => s[0]) }));
        if (!out.err) {
          const fila = (await AG.readCol('fila')).docs || {}, byZ = {}, P = await SZ.allPosts();
          Object.keys(fila).forEach((id) => { if (fila[id] && fila[id].zernio) byZ[fila[id].zernio] = id; });
          for (const k of accs) {
            for (let pg = 1; pg <= 3; pg++) {
              const r = await SZ.zf('GET', '/analytics?accountId=' + a[k] + '&fromDate=' + from + '&toDate=' + to + '&limit=40&page=' + pg);
              if (r.status === 402) { out.err = 'The Zernio plan does not include analytics yet.'; break; }
              const L = (r.j && r.j.posts) || [];
              L.forEach((x) => { const an = x.analytics || {}, pid = byZ[x._id] || byZ[x.latePostId] || '', pc = pid && P.find((y) => y.id === pid);
                out.posts.push({ id: x._id, net: x.platform || k, story: /STORY/i.test(x.mediaProductType || '') || /story/i.test(x.mediaType || ''), at: x.publishedAt || '', url: x.platformPostUrl || '', thumb: x.thumbnailUrl || '', text: String(x.content || '').split('\n')[0].slice(0, 120), type: x.mediaProductType || x.mediaType || '', piece: pid, pilar: (pc && pc.pilar) || '', kind: (pc && pc.kind) || '',
                  imp: an.impressions || 0, reach: an.reach || 0, likes: an.likes || 0, com: an.comments || 0, shares: an.shares || 0, saves: an.saves || 0, clicks: (an.clicks || 0) + (an.websiteClicks || 0), er: an.engagementRate || 0 }); });
              if (!r.j || !r.j.pagination || pg >= (r.j.pagination.pages || 1)) break;
            }
          }
        }
      } catch (e) { console.error('social dash zernio', e && e.message); out.err = out.err || 'Could not reach Zernio right now.'; }
    }
    // site visits from the networks (referrer or utm source) and the leads whose first or last touch came from one
    try {
      const db = require('./db');
      if (db.configured()) {
        const ev = await db.select('events', 'select=at,session_id,type,referrer,utm&at=gte.' + since.toISOString() + '&at=lt.' + until.toISOString() + '&or=(referrer.ilike.*instagram*,referrer.ilike.*facebook*,referrer.ilike.*linkedin*,referrer.ilike.*lnkd*,utm->>source.ilike.*instagram*,utm->>source.ilike.*facebook*,utm->>source.ilike.*linkedin*)&order=at.asc&limit=5000');
        const S = {}; (ev || []).forEach((e) => { const n = netOfVisit(e.referrer, e.utm); if (!n || !e.session_id) return; if (!S[e.session_id]) S[e.session_id] = { n, at: e.at }; });
        const ids = Object.keys(S).slice(0, 300), act = {};
        if (ids.length) { const ev2 = await db.select('events', 'select=session_id,type&session_id=in.(' + ids.map((x) => '"' + x.replace(/"/g, '') + '"').join(',') + ')&type=in.(product,cart_add,quote)&limit=5000'); (ev2 || []).forEach((e) => { act[e.session_id] = act[e.session_id] || {}; act[e.session_id][e.type] = 1; }); }
        const site = { ig: { s: 0, prod: 0, cart: 0, quote: 0 }, fb: { s: 0, prod: 0, cart: 0, quote: 0 }, li: { s: 0, prod: 0, cart: 0, quote: 0 } };
        Object.keys(S).forEach((id) => { const x = site[S[id].n], g = act[id] || {}; x.s++; if (g.product) x.prod++; if (g.cart_add) x.cart++; if (g.quote) x.quote++; });
        const la = await db.select('lead_attribution', 'select=kind,first,last,created_at&created_at=gte.' + since.toISOString() + '&created_at=lt.' + until.toISOString() + '&limit=2000');
        const leads = { ig: 0, fb: 0, li: 0 }; (la || []).forEach((l) => { const n = netOfVisit([l.first && l.first.ref, l.last && l.last.ref].join(' '), { source: [l.first && l.first.source, l.last && l.last.source].join(' ') }); if (n) leads[n]++; });
        out.site = { nets: site, leads };
      }
    } catch (e) { console.error('social dash site', e && e.message); }
    DASH.at = Date.now(); DASH.v = out; DASH.key = key;
    return res.json(out);
  };

  // ---- Inbox: comments on the posts and direct messages of the Maxzz accounts, answered from here
  const ownAcc = (id) => { const a = SZ.ACC(); return ['ig', 'fb', 'li'].some((k) => a[k] && a[k] === id); };
  const inboxErr = (r) => (r.status === 402 || r.status === 403 ? 'The Zernio plan does not include the inbox yet.' : 'Zernio did not answer (' + r.status + ').');
  A['social-inbox'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    if (!SZ.ZK()) return res.json({ z: false, comments: [], convs: [] });
    const a = SZ.ACC(), out = { z: true, comments: [], convs: [], err: '' };
    try {
      await Promise.all(['ig', 'fb', 'li'].filter((k) => a[k]).map(async (k) => {
        const r = await SZ.zf('GET', '/inbox/comments?accountId=' + a[k] + '&minComments=1&limit=30&sortBy=date&sortOrder=desc');
        if (r.status !== 200) { out.err = inboxErr(r); return; }
        ((r.j && r.j.data) || []).forEach((x) => out.comments.push({ id: x.id, acc: x.accountId, net: x.platform, at: x.createdTime, url: x.permalink, n: x.commentCount || 0, text: String(x.content || '').split('\n')[0].slice(0, 140) }));
      }));
      await Promise.all(['ig', 'fb'].filter((k) => a[k]).map(async (k) => {
        const r = await SZ.zf('GET', '/inbox/conversations?accountId=' + a[k] + '&limit=40');
        if (r.status !== 200) { out.err = out.err || inboxErr(r); return; }
        ((r.j && r.j.data) || []).forEach((x) => out.convs.push({ id: x.id, acc: x.accountId, net: x.platform, at: x.updatedTime || x.updatedAt, name: x.participantName || '', last: String(x.lastMessage || '').slice(0, 140), unread: x.unreadCount || 0 }));
      }));
    } catch (e) { console.error('social inbox', e && e.message); out.err = 'Could not reach Zernio right now.'; }
    out.comments.sort((x, y) => (y.at || '') < (x.at || '') ? -1 : 1); out.convs.sort((x, y) => (y.at || '') < (x.at || '') ? -1 : 1);
    return res.json(out);
  };
  A['social-thread'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const kind = req.query.k === 'm' ? 'm' : 'c', id = String(req.query.id || '').slice(0, 200), acc = String(req.query.acc || '');
    if (!id || !ownAcc(acc)) return res.status(400).json({ error: 'bad' });
    const r = kind === 'c' ? await SZ.zf('GET', '/inbox/comments/' + encodeURIComponent(id) + '?accountId=' + acc + '&limit=50&view=full') : await SZ.zf('GET', '/inbox/conversations/' + encodeURIComponent(id) + '/messages?accountId=' + acc + '&limit=50&sortOrder=desc');
    if (r.status !== 200) return res.status(502).json({ error: inboxErr(r) });
    if (kind === 'c') {
      const one = (c) => ({ id: c.id, who: (c.from && (c.from.name || c.from.username)) || '', own: !!(c.from && c.from.isOwner), at: c.createdTime || '', text: c.message || '', canReply: c.canReply !== false, replies: (c.replies || []).map(one) });
      return res.json({ items: ((r.j && r.j.comments) || []).map(one), post: r.j && r.j.post ? { text: String(r.j.post.text || '').slice(0, 400), url: r.j.post.permalink || '', thumb: r.j.post.thumbnailUrl || '' } : null });
    }
    return res.json({ items: ((r.j && r.j.messages) || []).reverse().map((m) => ({ id: m.id, who: m.senderName || '', own: m.direction === 'outgoing', at: m.createdAt || '', text: m.message || (m.attachments && m.attachments.length ? '[attachment]' : '') })) });
  };
  A['social-reply'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b = readBody(req), kind = b.k === 'm' ? 'm' : 'c', id = String(b.id || '').slice(0, 200), acc = String(b.acc || ''), msg = String(b.text || '').trim().slice(0, 2000);
    if (!id || !ownAcc(acc)) return res.status(400).json({ error: 'bad' });
    if (!msg) return res.status(400).json({ error: 'Write the reply first.' });
    const body = { accountId: acc, message: msg }; if (kind === 'c' && b.cid) body.commentId = String(b.cid).slice(0, 200);
    const r = kind === 'c' ? await SZ.zf('POST', '/inbox/comments/' + encodeURIComponent(id), body) : await SZ.zf('POST', '/inbox/conversations/' + encodeURIComponent(id) + '/messages', body);
    await audit(w.email, 'social.reply', 'social', id, null, { kind, net: acc, status: r.status, text: msg.slice(0, 300) });
    if (r.status >= 300) return res.status(502).json({ error: 'Zernio did not send the reply' + (r.j && (r.j.error || r.j.message) ? ': ' + String(r.j.error || r.j.message).slice(0, 200) : ' (' + r.status + ')') });
    return res.json({ ok: true });
  };
};

// ---- Link page (/links): highlights and links the team edits here
module.exports.mountLinks = function (A, H) {
  const { who, can, originOk, readBody, audit } = H;
  const LP = require('./linkpage');
  const role = async (req, res, post) => {
    if (post && (req.method !== 'POST' || !originOk(req))) { res.status(405).json({ error: 'method' }); return null; }
    const w = await who(req, res); if (!w) return null;
    if (!can(w, 'marketing')) { res.status(403).json({ error: 'role' }); return null; }
    return w;
  };
  A['links-get'] = async (req, res) => {
    const w = await role(req, res); if (!w) return;
    const c = await LP.read(), auto = await LP.autoSlides(2);
    return res.json({ cfg: { auto: c.auto, slides: c.slides, links: c.links }, auto, icons: LP.ICONS, upd: c.upd || '', por: c.por || '' });
  };
  A['links-save'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const c = LP.clean(readBody(req).cfg || {});
    try { await SZ.AG.mutate('linkpage', 'main', 'set', Object.assign(c, { upd: new Date().toISOString(), por: String(w.email).split('@')[0] })); }
    catch (e) { console.error('links save', e && e.message); return res.status(503).json({ error: 'Could not save. Try again in a moment.' }); }
    await audit(w.email, 'links.save', 'social', 'linkpage', null, { slides: c.slides.length, links: c.links.length });
    return res.json({ ok: true });
  };
  // a picture for a highlight: 3:4, kept in the public photo store
  A['links-img'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    if (!process.env.FOTOS_READ_WRITE_TOKEN) return res.status(500).json({ error: 'The photo store is not set up.' });
    const buf = Buffer.from(String(readBody(req).data || '').replace(/^data:[^,]*,/, ''), 'base64');
    if (!buf.length || buf.length > 3.2 * 1024 * 1024) return res.status(400).json({ error: 'The image must be 3 MB or less.' });
    try {
      const sharp = require('sharp'), out = await sharp(buf, { failOn: 'none' }).rotate().resize(720, 960, { fit: 'cover' }).webp({ quality: 82 }).toBuffer();
      const { put } = require('@vercel/blob'), r = await put('links/' + require('crypto').randomBytes(8).toString('hex') + '.webp', out, { access: 'public', token: process.env.FOTOS_READ_WRITE_TOKEN, contentType: 'image/webp', addRandomSuffix: false, cacheControlMaxAge: 31536000 });
      await audit(w.email, 'links.img', 'social', 'linkpage', null, { url: r.url });
      return res.json({ ok: true, url: r.url });
    } catch (e) { console.error('links img', e && e.message); return res.status(503).json({ error: 'Could not save the picture.' }); }
  };
};
