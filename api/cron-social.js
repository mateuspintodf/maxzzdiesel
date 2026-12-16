// Scheduled (Vercel Cron, every 15 minutes): checks in Zernio the social pieces whose time has passed. Published pieces move
// to Published in the admin; a failure is kept with its reason and the team gets an e-mail right away (once per failure).
const SZ = require('../lib/social-zernio');
const { send, esc } = require('../lib/mail');

const TO = () => (process.env.SOCIAL_ALERT_TO || 'marketing@maxzzdiesel.com').split(/[,\s;]+/).filter((e) => /@maxzzdiesel\.com$/i.test(e));
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'unauthorized' });
  if (!SZ.ZK()) return res.status(200).json({ skipped: 'zernio not connected' });
  try {
    const fila = (await SZ.AG.readCol('fila')).docs || {}, P = await SZ.allPosts();
    const ch = await SZ.zSync(fila, P, 20), bad = ch.filter((x) => x.status === 'falhou' || x.err);
    let sent = false;
    if (bad.length && TO().length) {
      const base = process.env.SITE_URL || 'https://www.maxzzdiesel.com';
      const html = '<p>Zernio could not publish ' + (bad.length === 1 ? 'this piece' : 'these pieces') + ' on every network:</p><ul>' + bad.map((x) => '<li><b>' + esc(x.title) + '</b> (' + esc(x.id) + ')<br>' + esc(x.err || 'failed') + '</li>').join('') + '</ul><p>Open Marketing &gt; Social media to schedule it again or publish it now.</p>';
      const r = await send(TO(), 'Social media: ' + bad.length + (bad.length === 1 ? ' post failed' : ' posts failed'), 'A post did not go out', html, { url: base + '/admin', label: 'Open the admin' }, { internal: true, team: true });
      sent = !!(r && r.sent);
    }
    console.log('cron-social', JSON.stringify({ checked: ch.length, failed: bad.length, sent }));
    return res.status(200).json({ ok: true, changed: ch.length, failed: bad.length, sent });
  } catch (e) { console.error('cron-social', e && e.message); return res.status(500).json({ error: 'social check failed' }); }
};
