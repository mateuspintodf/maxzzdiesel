// Social media publishing through Zernio, shared by the admin (Marketing > Social media) and the scheduled check.
// The pieces live in agenda/index.html (the same list the /agenda page shows); copies made for a later cycle live in the
// private 'copias' collection. Decisions, queue and history are in the same private storage the /agenda page uses.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AG = require('../api/agenda');

let POSTS = null;
function posts() {
  if (POSTS) return POSTS;
  try { const s = fs.readFileSync(path.join(process.cwd(), 'agenda', 'index.html'), 'utf8'), m = s.match(/<script type="application\/json" id="posts-data">([\s\S]*?)<\/script>/); POSTS = m ? JSON.parse(m[1]) : []; }
  catch (e) { console.error('social posts', e.message); POSTS = []; }
  return POSTS;
}
// the agenda plus the copies: a copy is the original piece (same pictures and captions) with its own id, date and time
async function allPosts() {
  const P = posts();
  let C = {}; try { C = (await AG.readCol('copias')).docs || {}; } catch (e) { console.error('social copies', e && e.message); }
  const out = P.slice();
  Object.keys(C).forEach((id) => { const c = C[id], o = c && P.find((x) => x.id === c.from); if (!o) return; out.push(Object.assign({}, o, { id, date: c.date, time: c.time, title: c.title || o.title, note: 'Copy of ' + o.id + (o.note ? '. ' + o.note : ''), copyOf: o.id })); });
  return out;
}

const NETS = ['ig', 'fb', 'li'];
const DEFN = ['ig', 'fb', 'li', 'igs', 'fbs'];
const netsOf = (ed) => (ed && Array.isArray(ed.nets) ? ed.nets.filter((x) => DEFN.includes(x)) : DEFN.slice());

const ZK = () => process.env.ZERNIO_API_KEY || '';
const ACC = () => ({ ig: process.env.ZERNIO_IG || '6b22bccef808642679fdc109', fb: process.env.ZERNIO_FB || '6b22bcaa9ab7849f56e44788', li: process.env.ZERNIO_LI || '' });
const STORIES = () => process.env.ZERNIO_STORIES !== '0';
async function zf(method, p, body, key) {
  const r = await fetch('https://zernio.com/api/v1' + p, { method, headers: Object.assign({ Authorization: 'Bearer ' + ZK(), 'Content-Type': 'application/json' }, key ? { 'Idempotency-Key': key } : {}), body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000) });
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
  return putPublic('social/story/' + id + '_' + crypto.createHash('md5').update(url).digest('hex').slice(0, 10) + '.jpg', out);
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
// alt text of each screen: what the team wrote, or the title and the screen number
function altOf(p, ed, i, n) { const a = ed && ed.alt && ed.alt[i]; return String(a || ((ed && ed.title) || p.title) + (n > 1 ? ', screen ' + (i + 1) + ' of ' + n : '')).slice(0, 1000); }

async function zSchedule(p, ed, now) {
  if (!ZK()) return { err: 'Zernio is not connected yet (ZERNIO_API_KEY).' };
  // "publish now" goes out one minute from now: Zernio answers at once with the post's id (publishing in the request can take
  // longer than this function may wait), and the check in social-list and in the cron marks it published
  const at = now ? new Date(Date.now() + 60 * 1000).toLocaleString('sv-SE', { timeZone: 'America/New_York' }).replace(' ', 'T').slice(0, 19) : whenOf(p, ed);
  if (!now && nyDate(at).getTime() < Date.now() + 5 * 60 * 1000) return { err: 'The date and time of this piece have passed. Change the date, then approve again.' };
  const cap = Object.assign({}, p.cap || {}, (ed && ed.cap) || {}), a = ACC(), imgs = await pubImgs(p, ed);
  const media = imgs.map((u, i) => ({ type: 'image', url: u, altText: altOf(p, ed, i, imgs.length) }));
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
  const key = 'maxzz-' + (now ? 'now-' : '') + p.id + '-' + crypto.createHash('md5').update(JSON.stringify([at, cap, media, plat.map((x) => x.platform + (x.platformSpecificData ? 's' : ''))])).digest('hex').slice(0, 16);
  const body = { content: cap.ig || cap.fb || cap.li || p.title, mediaItems: media, platforms: plat };
  Object.assign(body, { scheduledFor: at, timezone: 'America/New_York' });
  const r = await zf('POST', '/posts', body, key);
  const po = r.j && r.j.post, zid = po && po._id, nets = plat.map((x) => x.platform + (x.platformSpecificData ? ' story' : ''));
  // what the link page needs to show this piece as a highlight once it is out: the cover, the title and the site link of the caption
  const lm = String([cap.li, cap.fb, cap.ig].join(' ')).match(/(?:https?:\/\/)?(?:www\.)?(maxzzdiesel\.com(\/[\w\-./]*)?|dieseltechacademy\.com(\/[\w\-./]*)?)/i);
  const extra = { cover: imgs[0] || '', title: (ed && ed.title) || p.title, link: lm ? (/^maxzz/i.test(lm[1]) ? (lm[2] || '/').replace(/\.+$/, '') : 'https://www.' + lm[1].replace(/\.+$/, '')) : '' };
  if (r.status >= 200 && r.status < 300 && zid) {
    return Object.assign({ zernio: zid, at, nets, now: !!now }, extra);
    const pl = po.platforms || [], bad = pl.filter((x) => x.status === 'failed');
    return { ...extra, zernio: zid, at: new Date().toISOString(), nets, now: true, status: po.status || '', urls: pl.map((x) => x.platformPostUrl).filter(Boolean).slice(0, 8), err: bad.length ? bad.map((x) => x.platform + ': ' + String(x.errorMessage || 'failed').slice(0, 120)).join('; ') : '' };
  }
  return { err: 'Zernio did not accept the post' + (r.j && (r.j.error || r.j.message) ? ': ' + String(r.j.error || r.j.message).slice(0, 200) : ' (' + r.status + ')') };
}
async function zCancel(doc) {
  if (!doc || !doc.zernio || !ZK()) return;
  const r = await zf('DELETE', '/posts/' + doc.zernio);
  if (r.status >= 400 && r.status !== 404) throw new Error('Zernio did not cancel the post (' + r.status + ')');
}
// one link per network: feed posts come before stories, so the second entry of a platform is its Story
function linksOf(pl) {
  const seen = {};
  return (pl || []).map((x) => { const story = (x.platformSpecificData && x.platformSpecificData.contentType === 'story') || x.contentType === 'story' || !!seen[x.platform]; seen[x.platform] = 1; return { n: x.platform + (story ? ' story' : ''), u: x.platformPostUrl || '' }; }).filter((l) => l.u);
}
// a scheduled piece whose time has passed is checked in Zernio once: published pieces move to Published, failures are kept
// with their reason. Returns the pieces that changed, for the alert e-mail.
async function zSync(fila, P, max) {
  const changed = [];
  if (!ZK() || !fila) return changed;
  const due = Object.keys(fila).filter((id) => { const d = fila[id]; return d && d.zernio && d.status === 'na fila' && d.at && nyDate(d.at).getTime() < Date.now() - 30 * 1000; }).slice(0, max || 6);
  await Promise.all(due.map(async (id) => {
    try {
      let r = await zf('GET', '/posts/' + fila[id].zernio), po = r.j && (r.j.post || r.j);
      if (r.status === 404) {
        // the post was replaced outside this flow (published again, or from Zernio itself): take the published post of this piece's title
        const p0 = (P || []).find((x) => x.id === id), t = String((p0 && p0.title) || '').trim();
        if (!t) return;
        const L = await zf('GET', '/posts?status=published&limit=20&search=' + encodeURIComponent(t));
        const hit = ((L.j && (L.j.posts || L.j.data)) || []).find((x) => String(x.content || '').trim().startsWith(t));
        if (!hit) return;
        r = await zf('GET', '/posts/' + hit._id); po = r.j && (r.j.post || r.j); fila[id].zernio = hit._id;
      }
      if (r.status !== 200 || !po) return;
      const st = String(po.status || ''), pl = po.platforms || [], bad = pl.filter((x) => x.status === 'failed').map((x) => x.platform + ': ' + String(x.errorMessage || 'failed').slice(0, 120)).join('; ');
      if (st !== 'published' && st !== 'partial' && st !== 'failed') return;
      const doc = Object.assign({}, fila[id], { status: st === 'failed' ? 'falhou' : 'publicado', pubAt: po.publishedAt || new Date().toISOString(), urls: pl.map((x) => x.platformPostUrl).filter(Boolean).slice(0, 8), links: linksOf(pl), err: bad });
      await AG.mutate('fila', id, 'set', doc); fila[id] = doc;
      const p = (P || []).find((x) => x.id === id);
      if (doc.status === 'publicado') await AG.mutate('historico', id, 'set', { title: p ? p.title : id, at: doc.pubAt, nets: doc.nets || [], urls: doc.urls, links: doc.links, zernio: doc.zernio });
      changed.push({ id, title: p ? p.title : id, status: doc.status, err: doc.err, urls: doc.urls });
    } catch (e) { console.error('social zernio sync', id, e && e.message); }
  }));
  return changed;
}

module.exports = { posts, allPosts, NETS, DEFN, netsOf, ZK, ACC, STORIES, zf, zSchedule, zCancel, zSync, nyDate, AG };
