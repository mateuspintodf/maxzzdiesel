// Admin handlers of Marketing > Social media: the pieces of the publishing agenda, to approve, ask for changes and edit.
// The pieces live in agenda/index.html (the same list the /agenda page shows) and the decisions in the same private
// storage that page uses, so both places always agree.
const fs = require('fs');
const path = require('path');
const AG = require('../api/agenda');

let POSTS = null;
function posts() {
  if (POSTS) return POSTS;
  try { const s = fs.readFileSync(path.join(process.cwd(), 'agenda', 'index.html'), 'utf8'), m = s.match(/<script type="application\/json" id="posts-data">([\s\S]*?)<\/script>/); POSTS = m ? JSON.parse(m[1]) : []; }
  catch (e) { console.error('social posts', e.message); POSTS = []; }
  return POSTS;
}
const NETS = ['ig', 'fb', 'li'];
// where a piece goes: feed on Instagram, Facebook and LinkedIn, and the cover as an Instagram and Facebook Story
const DEFN = ['ig', 'fb', 'li', 'igs', 'fbs'];
const netsOf = (ed) => (ed && Array.isArray(ed.nets) ? ed.nets.filter((x) => DEFN.includes(x)) : DEFN.slice());

// ---- Zernio: an approved piece is scheduled on Instagram, Facebook and LinkedIn (feed) and as an Instagram and
// Facebook Story (the cover on a 9:16 frame). Cancelling, editing or asking for a change takes it off Zernio again.
const ZK = () => process.env.ZERNIO_API_KEY || '';
const ACC = () => ({ ig: process.env.ZERNIO_IG || '6b22bccef808642679fdc109', fb: process.env.ZERNIO_FB || '6b22bcaa9ab7849f56e44788', li: process.env.ZERNIO_LI || '' });
const STORIES = () => process.env.ZERNIO_STORIES !== '0';
async function zf(method, p, body, key) {
  const r = await fetch('https://zernio.com/api/v1' + p, { method, headers: Object.assign({ Authorization: 'Bearer ' + ZK(), 'Content-Type': 'application/json' }, key ? { 'Idempotency-Key': key } : {}), body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (e) {}
  return { status: r.status, j };
}
async function putPublic(name, buf) {
  const { put } = require('@vercel/blob');
  const r = await put(name, buf, { access: 'public', token: process.env.FOTOS_READ_WRITE_TOKEN, contentType: 'image/jpeg', addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 31536000 });
  return r.url;
}
// the agenda pictures sit behind a password: each one is copied once to the public photo store so Zernio can fetch it
async function pubImgs(p, ed) {
  const out = [];
  for (let i = 0; i < (p.imgs || []).length && i < 10; i++) {
    const o = ed && ed.imgs && ed.imgs[i];
    if (/^https:\/\//.test(o || '')) { out.push(o); continue; }
    const raw = String(p.imgs[i]), f = raw.replace(/^m\//, '').replace(/\?.*$/, ''), v = (raw.match(/\?v=(\w+)/) || [])[1] || '0';
    const buf = fs.readFileSync(path.join(process.cwd(), 'agenda', 'm', f));
    out.push(await putPublic('social/pub/' + f.replace(/\.jpg$/, '') + '_' + v + '.jpg', buf));
  }
  return out;
}
// the cover on a 1080x1920 Story frame: the picture whole in the middle, over a blurred, darkened copy of itself
async function storyImg(id, url) {
  const sharp = require('sharp'), src = Buffer.from(await (await fetch(url)).arrayBuffer());
  const bg = await sharp(src).resize(1080, 1920, { fit: 'cover' }).blur(40).modulate({ brightness: 0.45 }).toBuffer();
  const fg = await sharp(src).resize({ width: 1080 }).toBuffer();
  const out = await sharp(bg).composite([{ input: fg, gravity: 'center' }]).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  return putPublic('social/story/' + id + '_' + require('crypto').createHash('md5').update(url).digest('hex').slice(0, 10) + '.jpg', out);
}
function whenOf(p, ed) {
  const date = (ed && ed.date) || p.date, tm = String((ed && ed.time) || p.time || '12h00').match(/(\d{1,2})h(\d{2})/) || [0, '12', '00'];
  return date + 'T' + String(tm[1]).padStart(2, '0') + ':' + tm[2] + ':00';
}
// New York wall time to a Date, to refuse a time that has already passed
function nyDate(local) {
  const guess = new Date(local + 'Z'), ny = new Date(guess.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  return new Date(guess.getTime() + (guess.getTime() - ny.getTime()));
}
async function zSchedule(p, ed, now) {
  if (!ZK()) return { err: 'Zernio is not connected yet (ZERNIO_API_KEY).' };
  const at = whenOf(p, ed);
  if (!now && nyDate(at).getTime() < Date.now() + 5 * 60 * 1000) return { err: 'The date and time of this piece have passed. Change the date, then approve again.' };
  const cap = Object.assign({}, p.cap || {}, (ed && ed.cap) || {}), a = ACC(), imgs = await pubImgs(p, ed);
  const media = imgs.map((u) => ({ type: 'image', url: u }));
  const want = netsOf(ed), plat = [];
  if (want.includes('li') && !a.li) return { err: 'LinkedIn is not connected in Zernio yet (ZERNIO_LI). Untick LinkedIn in Edit, or connect the page first.' };
  if (want.includes('ig') && a.ig) plat.push({ platform: 'instagram', accountId: a.ig, customContent: cap.ig || '' });
  if (want.includes('fb') && a.fb) plat.push({ platform: 'facebook', accountId: a.fb, customContent: cap.fb || cap.ig || '' });
  if (want.includes('li') && a.li) plat.push({ platform: 'linkedin', accountId: a.li, customContent: cap.li || cap.fb || '' });
  if (STORIES() && imgs[0] && (want.includes('igs') || want.includes('fbs'))) {
    const st = await storyImg(p.id, imgs[0]), sm = [{ type: 'image', url: st }];
    if (want.includes('igs') && a.ig) plat.push({ platform: 'instagram', accountId: a.ig, customMedia: sm, platformSpecificData: { contentType: 'story' } });
    if (want.includes('fbs') && a.fb) plat.push({ platform: 'facebook', accountId: a.fb, customMedia: sm, platformSpecificData: { contentType: 'story' } });
  }
  if (!plat.length) return { err: 'No network is selected for this piece. Pick at least one in Edit.' };
  const key = 'maxzz-' + (now ? 'now-' : '') + p.id + '-' + require('crypto').createHash('md5').update(JSON.stringify([at, cap, imgs, plat.map((x) => x.platform + (x.platformSpecificData ? 's' : ''))])).digest('hex').slice(0, 16);
  const body = { content: cap.ig || cap.fb || cap.li || p.title, mediaItems: media, platforms: plat };
  if (now) body.publishNow = true; else Object.assign(body, { scheduledFor: at, timezone: 'America/New_York' });
  const r = await zf('POST', '/posts', body, key);
  const po = r.j && r.j.post, zid = po && po._id, nets = plat.map((x) => x.platform + (x.platformSpecificData ? ' story' : ''));
  if (r.status >= 200 && r.status < 300 && zid) {
    if (!now) return { zernio: zid, at, nets };
    const pl = po.platforms || [], bad = pl.filter((x) => x.status === 'failed');
    return { zernio: zid, at: new Date().toISOString(), nets, now: true, status: po.status || '', urls: pl.map((x) => x.platformPostUrl).filter(Boolean).slice(0, 8), err: bad.length ? bad.map((x) => x.platform + ': ' + String(x.errorMessage || 'failed').slice(0, 120)).join('; ') : '' };
  }
  return { err: 'Zernio did not accept the post' + (r.j && (r.j.error || r.j.message) ? ': ' + String(r.j.error || r.j.message).slice(0, 200) : ' (' + r.status + ')') };
}
async function zCancel(doc) {
  if (!doc || !doc.zernio || !ZK()) return;
  const r = await zf('DELETE', '/posts/' + doc.zernio);
  if (r.status >= 400 && r.status !== 404) throw new Error('Zernio did not cancel the post (' + r.status + ')');
}

// a scheduled piece whose time has passed is checked in Zernio once: published pieces move to the Published tab
async function zSync(fila, P) {
  if (!ZK() || !fila) return;
  const due = Object.keys(fila).filter((id) => { const d = fila[id]; return d && d.zernio && d.status === 'na fila' && d.at && nyDate(d.at).getTime() < Date.now() - 60 * 1000; }).slice(0, 6);
  await Promise.all(due.map(async (id) => {
    try {
      const r = await zf('GET', '/posts/' + fila[id].zernio); const po = r.j && (r.j.post || r.j); if (r.status !== 200 || !po) return;
      const st = String(po.status || ''), pl = po.platforms || [], bad = pl.filter((x) => x.status === 'failed').map((x) => x.platform + ': ' + String(x.errorMessage || 'failed').slice(0, 120)).join('; ');
      if (st !== 'published' && st !== 'partial' && st !== 'failed') return;
      const doc = Object.assign({}, fila[id], { status: st === 'failed' ? 'falhou' : 'publicado', pubAt: po.publishedAt || new Date().toISOString(), urls: pl.map((x) => x.platformPostUrl).filter(Boolean).slice(0, 8), err: bad });
      await AG.mutate('fila', id, 'set', doc); fila[id] = doc;
      if (doc.status === 'publicado') { const p = P.find((x) => x.id === id); await AG.mutate('historico', id, 'set', { title: p ? p.title : id, at: doc.pubAt, nets: doc.nets || [], urls: doc.urls, zernio: doc.zernio }); }
    } catch (e) { console.error('social zernio sync', id, e && e.message); }
  }));
}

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
    const [ap, ed, fila, lg] = await Promise.all(['aprovacoes', 'edicoes', 'fila', 'log'].map((c) => AG.readCol(c).then((r) => r.docs).catch((e) => { console.error('social read', c, e.message); return null; })));
    try { await zSync(fila, posts()); } catch (e) {}
    const hist = await AG.readCol('historico').then((r) => r.docs).catch(() => ({}));
    let plan = null, arch = [];
    try { plan = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'agenda', 'ciclo.json'), 'utf8')); } catch (e) {}
    try { arch = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'agenda', 'arquivo-2026-11.json'), 'utf8')).map((x) => ({ id: x.id, date: x.date, time: x.time, kind: x.kind, title: x.title, n: (x.imgs || []).length })); } catch (e) {}
    const zst = (d) => d && { id: d.zernio || '', at: d.at || '', err: d.err || '', nets: d.nets || [], status: d.status || '', pubAt: d.pubAt || '', urls: d.urls || [] };
    return res.json({ storage: !!ap, z: { on: !!ZK(), li: !!ACC().li, stories: STORIES() }, plan, arch, hist: Object.keys(hist || {}).map((k) => Object.assign({ id: k }, hist[k])).slice(0, 300), pieces: posts().map((p) => ({ id: p.id, v: (String((p.imgs || [])[0] || '').match(/\?v=(\w+)/) || [])[1] || '', date: p.date, time: p.time, pilar: p.pilar, kind: p.kind, title: p.title, cap: p.cap, note: p.note || '',
      imgs: (p.imgs || []).map((x, i) => { const o = ed && ed[p.id] && ed[p.id].imgs && ed[p.id].imgs[i]; return /^https:\/\//.test(o || '') ? o : String(x).replace(/^m\//, '').replace(/\?.*$/, ''); }), ap: (ap && ap[p.id]) || null, ed: (ed && ed[p.id]) || null, queued: !!(fila && fila[p.id] && ap && ap[p.id] && ap[p.id].status === 'aprovado'), z: (fila && zst(fila[p.id])) || null, nets: netsOf(ed && ed[p.id]), log: (lg && lg[p.id] && lg[p.id].items) || [] })) });
  };
  // every decision is kept as a line of the piece's log (shown as a conversation), and only approved pieces sit in the publishing queue
  const logAdd = (id, t, por, em, nota) => AG.mutateWith('log', id, (cur) => ({ items: ((cur && cur.items) || []).concat([{ t, por, em, nota: nota || '' }]).slice(-200) })).catch((e) => console.error('social log', e && e.message));
  const unqueue = async (id) => { try { const d = (await AG.readCol('fila')).docs[id]; await zCancel(d); } catch (e) { console.error('social zernio cancel', e && e.message); } return AG.mutateWith('fila', id, () => undefined).catch((e) => console.error('social queue', e && e.message)); };
  A['social-save'] = async (req, res) => {
    const w = await role(req, res, true); if (!w) return;
    const b = readBody(req), id = clean(b.id, 20), p = posts().find((x) => x.id === id);
    if (!p) return res.status(404).json({ error: 'This piece is not on the agenda.' });
    const por = 'n:' + String(w.email).split('@')[0], em = new Date().toISOString();
    try {
      const fl = (await AG.readCol('fila')).docs[id];
      if (fl && fl.status === 'publicado' && b.op !== 'comment') return res.status(409).json({ error: 'This piece is already published. Change it on the network itself.' });
      if (b.op === 'publish') {
        const ed = (await AG.readCol('edicoes')).docs[id] || null;
        if (fl && fl.zernio) { try { await zCancel(fl); } catch (e) { return res.status(503).json({ error: e.message }); } }
        let z; try { z = await zSchedule(p, ed, true); } catch (e) { console.error('social zernio now', e && e.message); z = { err: 'Could not reach Zernio. Try again in a moment.' }; }
        if (!z.zernio) { await logAdd(id, 'publish', por, em, 'Not published: ' + z.err); return res.json({ ok: true, warn: z.err, fail: true }); }
        const st = z.status === 'failed' ? 'falhou' : 'publicado';
        await AG.mutate('aprovacoes', id, 'set', { status: 'aprovado', nota: '', por, em });
        await AG.mutate('fila', id, 'set', { status: st, por, em, zernio: z.zernio, at: z.at, pubAt: z.at, nets: z.nets, urls: z.urls, err: z.err });
        if (st === 'publicado') await AG.mutate('historico', id, 'set', { title: p.title, at: z.at, nets: z.nets, urls: z.urls, zernio: z.zernio, por });
        await logAdd(id, 'publish', por, em, (st === 'publicado' ? 'Published now on ' + z.nets.join(', ') : 'Publishing failed') + (z.err ? '. Problems: ' + z.err : ''));
        await audit(w.email, 'social.publish', 'social', id, null, { status: z.status, err: (z.err || '').slice(0, 200) });
        return res.json({ ok: true, warn: st === 'falhou' ? 'Zernio could not publish: ' + z.err : (z.err ? 'Published, with problems: ' + z.err : ''), fail: st === 'falhou' });
      }
      if (b.op === 'approve' || b.op === 'schedule') {
        const ed = (await AG.readCol('edicoes')).docs[id] || null, old = (await AG.readCol('fila')).docs[id];
        if (b.op === 'schedule' && !(((await AG.readCol('aprovacoes')).docs[id] || {}).status === 'aprovado')) return res.status(400).json({ error: 'Approve the piece first.' });
        if (old && old.zernio) { try { await zCancel(old); } catch (e) { return res.status(503).json({ error: e.message }); } }
        let z; try { z = await zSchedule(p, ed); } catch (e) { console.error('social zernio', e && e.message); z = { err: 'Could not reach Zernio. Try again in a moment.' }; }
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
        NETS.forEach((n) => { if (e.cap && typeof e.cap[n] === 'string') o.cap[n] = e.cap[n].slice(0, n === 'li' ? 3000 : 2200); });
        if (Array.isArray(e.nets)) { o.nets = DEFN.filter((x) => e.nets.includes(x)); if (!o.nets.length) return res.status(400).json({ error: 'Pick at least one network.' }); }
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
    const b = readBody(req), id = clean(b.id, 20), p = posts().find((x) => x.id === id), i = parseInt(b.i, 10);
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
};
