// Public data of the link page (/links): highlights and links, as the team set them in Max Control. Cached at the edge for 5 minutes.
const LP = require('../lib/linkpage');
module.exports = async (req, res) => {
  try {
    const c = await LP.read(), auto = c.auto ? await LP.autoSlides(2) : [];
    const slides = auto.concat((c.slides || []).filter((x) => x.on)), links = (c.links || []).filter((x) => x.on);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    return res.status(200).json({ slides, links });
  } catch (e) { console.error('links', e && e.message); return res.status(200).json(LP.DEFAULTS); }
};
