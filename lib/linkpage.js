// The link page (maxzzdiesel.com/links): the "link in bio" of the Maxzz profiles. Highlights (a slider), useful links and
// contacts. The team edits highlights and links in Max Control > Social media > Link page; the last published social pieces
// that carry a site link can show up as highlights by themselves.
const AG = require('../api/agenda');

const DEFAULTS = {
  auto: true,
  slides: [
    { id: 's1', on: true, img: '/assets/links/m31.webp', eyebrow: 'New', title: 'The wholesale store is open', cta: 'Open the store', url: '/portal' },
    { id: 's2', on: true, img: '/assets/links/m08.webp', eyebrow: 'Maxzz Fluid Series', title: 'Three fluids for the injection lab', cta: 'See the fluids', url: '/fluids' },
    { id: 's3', on: true, img: '/assets/links/m19.webp', eyebrow: 'Diesel Tech Academy', title: 'Training from the people who supply the parts', cta: 'See the courses', url: 'https://www.dieseltechacademy.com/' },
    { id: 's4', on: true, img: '/assets/links/m01.webp', eyebrow: 'Since 1992', title: 'Diesel is all we do', cta: 'Our story', url: '/about' }
  ],
  links: [
    { id: 'l1', on: true, main: true, icon: 'cart', label: 'Wholesale store', sub: 'Search by part number and order online, 24/7', url: '/portal' },
    { id: 'l2', on: true, icon: 'injector', label: 'Injection parts', sub: 'Injectors, pumps and repair parts', url: '/injection-parts' },
    { id: 'l3', on: true, icon: 'gauge', label: 'Aftertreatment', sub: 'DEF, NOx and SCR diagnostics', url: '/aftertreatment' },
    { id: 'l4', on: true, icon: 'drop', label: 'Fluids', sub: 'Calibration, ultrasonic and solvent', url: '/fluids' },
    { id: 'l5', on: true, icon: 'wrench', label: 'Tool sets', sub: 'Robiel tools for every injector family', url: '/tool-sets' },
    { id: 'l6', on: true, icon: 'shield', label: 'Contamination kits', sub: 'Replace the whole system once', url: '/contamination-kits' },
    { id: 'l7', on: true, icon: 'cap', label: 'Diesel Tech Academy', sub: 'Injector courses, online and in Florida', url: 'https://www.dieseltechacademy.com/' },
    { id: 'l8', on: true, icon: 'book', label: 'Technical guides', sub: 'Symptoms, part numbers and repair notes', url: '/resources' }
  ]
};
const ICONS = ['cart', 'injector', 'gauge', 'drop', 'wrench', 'shield', 'cap', 'book', 'tag', 'truck', 'star', 'play', 'link'];
const URL_OK = (u) => /^(\/[\w\-./?=&%#]*|https:\/\/[\w\-.]+(\/[\w\-./?=&%#:+]*)?)$/.test(String(u || ''));

async function read() {
  let doc = null; try { doc = (await AG.readCol('linkpage')).docs.main || null; } catch (e) { console.error('linkpage read', e && e.message); }
  return Object.assign({}, DEFAULTS, doc || {});
}
// highlights made from the last published pieces that link to the site
async function autoSlides(max) {
  try {
    const F = (await AG.readCol('fila')).docs || {};
    return Object.keys(F).map((id) => Object.assign({ id }, F[id])).filter((d) => d.status === 'publicado' && d.cover && d.link)
      .sort((a, b) => (b.pubAt || '') < (a.pubAt || '') ? -1 : 1).slice(0, max || 2)
      .map((d) => ({ id: 'p-' + d.id, on: true, auto: true, img: d.cover, eyebrow: 'Just posted', title: d.title || '', cta: 'Learn more', url: d.link }));
  } catch (e) { return []; }
}
function clean(c) {
  const s = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const slides = (Array.isArray(c.slides) ? c.slides : []).slice(0, 12).map((x, i) => ({ id: s(x.id, 20) || 's' + (i + 1), on: x.on !== false, img: URL_OK(x.img) ? s(x.img, 400) : '', eyebrow: s(x.eyebrow, 40), title: s(x.title, 90), cta: s(x.cta, 30), url: URL_OK(x.url) ? s(x.url, 400) : '' })).filter((x) => x.img && x.url);
  const links = (Array.isArray(c.links) ? c.links : []).slice(0, 20).map((x, i) => ({ id: s(x.id, 20) || 'l' + (i + 1), on: x.on !== false, main: !!x.main, icon: ICONS.includes(x.icon) ? x.icon : 'link', label: s(x.label, 50), sub: s(x.sub, 80), url: URL_OK(x.url) ? s(x.url, 400) : '' })).filter((x) => x.label && x.url);
  return { auto: c.auto !== false, slides, links };
}
module.exports = { DEFAULTS, ICONS, read, autoSlides, clean, URL_OK };
