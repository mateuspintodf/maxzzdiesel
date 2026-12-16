// The link page (maxzzdiesel.com/links): the "link in bio" of the Maxzz profiles. Highlights (a slider), useful links and
// contacts. The team edits highlights and links in Max Control > Social media > Link page; the last published social pieces
// that carry a site link can show up as highlights by themselves.
const AG = require('../api/agenda');

// the pages a "link in bio" can lead to, with the picture and title the link page shows for each
const PAGES = [
  { url: '/resources/cp4-pump-failure-ford-6-7-powerstroke-ram-cummins-solution', img: '/assets/mg/high-pressure-diesel-pump-rails-and-lines-800w.webp', kicker: 'Guide', title: 'CP4 pump failure: what to replace so the job is done once' },
  { url: '/resources/cummins-isx15-xpi-injector-failure-symptoms-repair-parts', img: '/assets/mg/diesel-injector-repair-bench-technician-800w.webp', kicker: 'Guide', title: 'Cummins ISX15 XPI: failure symptoms, bench checks and rebuild parts' },
  { url: '/resources/detroit-dd15-bosch-crin-4-2-rebuild-solenoid-guide', img: '/assets/mg/diesel-injectors-and-fuel-rails-test-bench-800w.webp', kicker: 'Guide', title: 'Bosch CRIN 4.2 (Detroit DD15): rebuild without breaking the solenoid pins' },
  { url: '/resources/bosch-piezo-injector-ultrasonic-cleaning-warning-0445115', img: '/assets/mg/diesel-injection-repair-parts-bench-800w.webp', kicker: 'Guide', title: 'Why Bosch piezo bodies never go in an ultrasonic cleaner' },
  { url: '/systems/duramax-l5p-denso-g4s', img: '/assets/mg/common-rail-diesel-injectors-bosch-delphi-denso-800w.webp', kicker: 'Engine', title: 'Duramax L5P: Denso G4S injectors and pump parts' },
  { url: '/systems/cummins-6-7-bosch-crin', img: '/assets/mg/cp3-cp4-high-pressure-diesel-fuel-pump-800w.webp', kicker: 'Engine', title: 'Ram 6.7L Cummins: injectors, CP3/CP4 pumps and kits' },
  { url: '/systems/ford-6-7-powerstroke-cp4', img: '/assets/mg/contamination-kit-essentials-diesel-fuel-system-repair-800w.webp', kicker: 'Engine', title: 'Ford 6.7L Power Stroke: contamination kit, CP4 and piezo injectors' },
  { url: '/aftertreatment', img: '/assets/mg/maxzz-nox-tester-box-nox-sensor-diagnostic-800w.webp', kicker: 'Diagnostics', title: 'Test the sensor before you replace it' },
  { url: '/tool-sets', img: '/assets/mg/robiel-injector-tool-sets-on-bench-800w.webp', kicker: 'Tools', title: 'Robiel tool sets for every injector family' },
  { url: '/fluids', img: '/assets/mg/iso-4113-calibration-fluid-diesel-degreasers-maxzz-800w.webp', kicker: 'Fluids', title: 'Calibration, ultrasonic and solvent fluids for the lab' },
  { url: '/about', img: '/assets/mg/bosch-service-team-brazil-maxzz-history-800w.webp', kicker: 'Our story', title: 'Diesel specialists since 1992' },
  { url: 'https://www.dieseltechacademy.com/', img: '/assets/mg/diesel-tech-academy-injector-repair-course-800w.webp', kicker: 'Training', title: 'Diesel Tech Academy: courses from the people who supply the parts' }
];
const page = (u) => PAGES.find((x) => x.url === String(u || '').replace(/[?#].*$/, '').replace(/\/$/, '') || x.url === u);
const art = (u, i) => { const x = page(u); return { id: 'a' + i, on: true, img: x.img, eyebrow: x.kicker, title: x.title, cta: 'Read', url: x.url }; };

const DEFAULTS = {
  auto: true,
  slides: [PAGES[0].url, PAGES[1].url, PAGES[2].url, PAGES[3].url, PAGES[4].url, PAGES[5].url].map(art),
  links: [
    { id: 'l2', on: true, icon: 'injector', img: '/assets/mg/common-rail-diesel-injectors-bosch-delphi-denso-480w.webp', label: 'Injection parts', sub: 'Injectors, pumps, repair parts', url: '/injection-parts' },
    { id: 'l3', on: true, icon: 'gauge', img: '/assets/mg/maxzz-nox-tester-box-nox-sensor-diagnostic-480w.webp', label: 'Aftertreatment', sub: 'DEF, NOx and SCR testers', url: '/aftertreatment' },
    { id: 'l4', on: true, icon: 'drop', img: '/assets/mg/iso-4113-calibration-fluid-diesel-degreasers-maxzz-480w.webp', label: 'Fluids', sub: 'For the test bench', url: '/fluids' },
    { id: 'l5', on: true, icon: 'wrench', img: '/assets/mg/robiel-injector-tool-sets-on-bench-480w.webp', label: 'Tool sets', sub: 'Robiel, every family', url: '/tool-sets' },
    { id: 'l6', on: true, icon: 'shield', img: '/assets/mg/contamination-kit-essentials-diesel-fuel-system-repair-480w.webp', label: 'Contamination kits', sub: 'After a pump failure', url: '/contamination-kits' },
    { id: 'l7', on: true, icon: 'cap', img: '/assets/mg/diesel-tech-academy-injector-repair-course-480w.webp', label: 'Diesel Tech Academy', sub: 'Injector courses', url: 'https://www.dieseltechacademy.com/' }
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
    return Object.keys(F).map((id) => Object.assign({ id }, F[id])).filter((d) => d.status === 'publicado' && d.link)
      .sort((a, b) => (b.pubAt || '') < (a.pubAt || '') ? -1 : 1).slice(0, 6)
      // the page the post sends people to, shown with that page's own picture and title (the store has its own card above)
      .map((d) => { const x = page(d.link), path = String(d.link).replace(/[?#].*$/, '');
        // a page we know shows with its own title; any other page shows with the title of the post, except the store and the home page (they are already on top)
        if (x) return { id: 'p-' + d.id, on: true, auto: true, img: x.img, eyebrow: 'From our latest post', title: x.title, cta: 'Read', url: x.url };
        if (path === '/' || path === '/portal' || !d.title) return null;
        return { id: 'p-' + d.id, on: true, auto: true, img: '', eyebrow: 'From our latest post', title: d.title, cta: 'Read', url: d.link }; }).filter(Boolean).filter((x, i, A) => A.findIndex((y) => y.url === x.url) === i).slice(0, max || 2);
  } catch (e) { return []; }
}
function clean(c) {
  const s = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const slides = (Array.isArray(c.slides) ? c.slides : []).slice(0, 12).map((x, i) => ({ id: s(x.id, 20) || 's' + (i + 1), on: x.on !== false, img: URL_OK(x.img) ? s(x.img, 400) : '', eyebrow: s(x.eyebrow, 40), title: s(x.title, 90), cta: s(x.cta, 30), url: URL_OK(x.url) ? s(x.url, 400) : '' })).filter((x) => x.url && x.title);
  const links = (Array.isArray(c.links) ? c.links : []).slice(0, 20).map((x, i) => ({ id: s(x.id, 20) || 'l' + (i + 1), on: x.on !== false, main: !!x.main, icon: ICONS.includes(x.icon) ? x.icon : 'link', img: URL_OK(x.img) ? s(x.img, 400) : '', label: s(x.label, 50), sub: s(x.sub, 80), url: URL_OK(x.url) ? s(x.url, 400) : '' })).filter((x) => x.label && x.url);
  return { auto: c.auto !== false, slides, links };
}
module.exports = { DEFAULTS, PAGES, page, ICONS, read, autoSlides, clean, URL_OK };
