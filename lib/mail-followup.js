// Automatic follow-ups (Marketing > Email campaigns > Follow-ups).
// A rule picks, a few days after a campaign, the recipients who did something with it and sent no quote, and sends them a
// template where {{viewed}} in a products block becomes the parts that person clicked or looked at.
// Marketing writes the rules; only a superadmin switches one on, and any change switches it off again.
// The e-mails go through a child campaign (one per rule and source campaign), so the normal sending, limits, robot filter and
// report apply, and the pair child campaign + e-mail being unique means nobody gets the same follow-up twice.
const db = require('./db');
const ENG = require('./mail-engage');

const RULES = {
  viewed_no_quote: { name: 'Clicked and looked at parts, no quote yet', test: (s, a) => ENG.isHot(a) },
  clicked_no_quote: { name: 'Clicked, no quote yet', test: (s, a) => !!(a && a.real && !a.quote && !a.order) },
  opened_no_click: { name: 'Opened, did not click', test: (s, a) => !!(s.opened_at && !(a && a.real) && !(a && a.quote)) },
};
const LATE_DAYS = 7; // a follow-up older than the wait + 7 days is not sent any more

// the campaigns a rule follows: the one it names, or every campaign sent after it was switched on
async function sources(rule) {
  if (rule.source_id) return db.select('email_campaigns', 'select=id,name,started_at,sent_at,status,followup_id&id=eq.' + rule.source_id + '&limit=1');
  const since = rule.approved_at || rule.created_at;
  return db.select('email_campaigns', 'select=id,name,started_at,sent_at,status,followup_id&is_template=eq.false&followup_id=is.null&status=in.(sent,sending)&started_at=gte.' + since + '&order=started_at.desc&limit=30');
}

// who would get it now, per source campaign. dry: also lists people still inside the waiting days (for the preview)
async function candidates(rule, opts = {}) {
  const def = RULES[rule.rule]; if (!def) return [];
  const now = Date.now(), wait = rule.wait_days * 864e5, out = [];
  const supp = new Set((await db.selectAll('email_suppressions', 'select=email', 50000).catch(() => [])).map((x) => String(x.email).toLowerCase()));
  for (const src of await sources(rule)) {
    if (src.followup_id) continue;
    const sends = await db.selectAll('email_sends', 'select=id,email,name,company,customer_code,tier,status,sent_at,opened_at,clicked_at,unsubscribed_at&campaign_id=eq.' + src.id + '&status=eq.sent', 20000);
    const due = sends.filter((s) => { const age = now - Date.parse(s.sent_at); return s.sent_at && !s.unsubscribed_at && !supp.has(String(s.email).toLowerCase()) && (opts.dry ? age < wait + LATE_DAYS * 864e5 : age >= wait && age < wait + LATE_DAYS * 864e5); });
    if (!due.length) continue;
    const need = rule.rule === 'opened_no_click' ? due : due.filter((s) => s.clicked_at);
    const act = await ENG.activity(need, { days: rule.wait_days + LATE_DAYS });
    due.forEach((s) => { const a = act[s.id]; if (def.test(s, a)) out.push({ src, s, parts: a ? a.parts.slice(0, rule.max_parts) : [], waiting: now - Date.parse(s.sent_at) < wait }); });
  }
  return out;
}

async function childFor(rule, src, tpl) {
  const got = (await db.select('email_campaigns', 'select=*&followup_id=eq.' + rule.id + '&source_id=eq.' + src.id + '&limit=1'))[0];
  if (got) return got;
  const ins = await db.insert('email_campaigns', [{ name: ('Follow-up · ' + rule.name + ' · ' + src.name).slice(0, 200), subject: tpl.subject, preheader: tpl.preheader, lang: tpl.lang, content: tpl.content, audience: {}, status: 'sent', is_template: false, followup_id: rule.id, source_id: src.id, created_by: 'follow-up', updated_by: 'follow-up' }]).catch(() => []); // a second run racing this one hits the unique index and reads the row below
  return ins[0] || (await db.select('email_campaigns', 'select=*&followup_id=eq.' + rule.id + '&source_id=eq.' + src.id + '&limit=1'))[0];
}

// called by the e-mail cron: puts the due follow-ups on the send list of their child campaign (sent by processCampaign)
async function run(budgetMs) {
  const t0 = Date.now(), out = [];
  const rules = await db.select('email_followups', 'select=*&active=eq.true&approved_by=not.is.null&order=created_at').catch(() => []);
  for (const rule of rules) {
    if (Date.now() - t0 > budgetMs) break;
    if (rule.last_run_at && Date.now() - Date.parse(rule.last_run_at) < 30 * 60 * 1000) continue;
    await db.update('email_followups', 'id=eq.' + rule.id, { last_run_at: new Date().toISOString() });
    const tpl = rule.template_id && (await db.select('email_campaigns', 'select=subject,preheader,lang,content&id=eq.' + rule.template_id + '&limit=1'))[0];
    if (!tpl || !tpl.subject) continue;
    const list = await candidates(rule).catch((e) => { console.error('followup', rule.id, e.message); return []; });
    const bySrc = {}; list.forEach((x) => { (bySrc[x.src.id] = bySrc[x.src.id] || { src: x.src, l: [] }).l.push(x); });
    for (const k of Object.keys(bySrc)) {
      const child = await childFor(rule, bySrc[k].src, tpl); if (!child) continue;
      const rows = bySrc[k].l.map((x) => ({ campaign_id: child.id, email: x.s.email, name: x.s.name, company: x.s.company, customer_code: x.s.customer_code, tier: x.s.tier, parts: x.parts }));
      const ins = await db.insert('email_sends', rows, { onConflict: 'campaign_id,email', ignoreDuplicates: true }).catch(() => []);
      const queued = await db.select('email_sends', 'select=id&campaign_id=eq.' + child.id + '&status=eq.queued&limit=1');
      if (queued.length) await db.update('email_campaigns', 'id=eq.' + child.id, { status: 'sending', started_at: child.started_at || new Date().toISOString() });
      out.push({ rule: rule.id, source: k, added: Array.isArray(ins) ? ins.length : 0 });
    }
  }
  return out;
}

// the standard follow-up e-mail, as a template marketing can change in the designer
const STANDARD = {
  name: 'Follow-up: the parts you looked at', subject: 'The parts you looked at, with your price', preheader: 'The parts you checked in our last e-mail, with your price.',
  content: { blocks: [
    { type: 'heading', text: 'Still looking at these parts?', size: 'l' },
    { type: 'text', text: 'Hi {{first_name}}, you checked these parts in our last e-mail. They are in stock in Florida and ready to ship. Send a quote with one click, or reply to this e-mail and {{salesperson}} gets back to you today.' },
    { type: 'products', codes: ['{{viewed}}'], layout: 'list', price: 'tier', cta: 'View part', hide: [] },
    { type: 'button', label: 'Ask for a quote', url: 'https://www.maxzzdiesel.com/portal' },
  ] },
};

module.exports = { RULES, candidates, run, STANDARD };
