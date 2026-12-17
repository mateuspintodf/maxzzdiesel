// Transactional e-mail for the portal through Resend (RESEND_API_KEY). Without a key, nothing is sent and the
// event is only logged (no links or personal data in the log).
const { esc } = require('./hubspot');
const FROM = () => process.env.PORTAL_MAIL_FROM || 'Maxzz Diesel <portal@maxzzdiesel.com>';

const SITE = 'https://www.maxzzdiesel.com';
const IMG = SITE + '/assets/email/';
const F = 'Helvetica,Arial,sans-serif';
const first = (n) => String(n || '').trim().split(/\s+/)[0].slice(0, 30);
const icon = (href, name, alt) => `<a href="${href}" style="display:inline-block;margin:0 8px 0 0;text-decoration:none"><img src="${IMG}${name}.png" width="32" height="32" alt="${alt}" style="display:block;border:0;width:32px;height:32px"></a>`;

// opts: { name } greets the person by first name; { greet: true } greets without a name; { internal: true } is a
// notification for the Maxzz team (no greeting or sign-off). The footer is the same for every e-mail.
function layout(title, bodyHtml, cta, opts) {
  const o = opts || {};
  // o.hero: the body brings its own headline, greeting and button (the launch invite), so the plain ones are left out
  const hi = o.internal || o.hero ? '' : (o.name ? `<p style="margin:0 0 14px">Hi ${esc(first(o.name))},</p>` : (o.greet ? '<p style="margin:0 0 14px">Hello,</p>' : ''));
  // o.sign: a person signs instead of the team ({ name, role })
  const bye = o.internal ? '' : o.sign && o.sign.name ? `<p style="margin:24px 0 0">Best regards,<br><b style="color:#1d2126">${esc(o.sign.name)}</b>${o.sign.role ? `<br><span style="color:#5f6670;font-size:14px">${esc(o.sign.role)}</span>` : ''}</p>` : '<p style="margin:24px 0 0">Best regards,<br><b style="color:#1d2126">Maxzz Diesel team</b></p>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f2f3f5;font-family:${F};color:#1d2126;-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f3f5"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="680" cellpadding="0" cellspacing="0" style="width:100%;max-width:680px;background:#ffffff;border-radius:20px;overflow:hidden">
<tr><td bgcolor="#1d2126" style="background:#1d2126;padding:${typeof o.hero === 'string' ? '26px 28px 34px' : '24px 28px'}">
<a href="${SITE}" style="text-decoration:none"><img src="${IMG}logo-negative.png" width="136" height="30" alt="Maxzz Diesel" style="display:block;border:0;width:136px;height:auto"></a>${typeof o.hero === 'string' ? o.hero : ''}
</td></tr>
<tr><td style="padding:30px 28px 28px;font-family:${F}">
${o.hero ? '' : `<h1 style="margin:0 0 18px;font-size:22px;line-height:1.25;color:#1d2126">${esc(title)}</h1>`}
<div style="font-size:15px;line-height:1.6;color:#3a4048">${hi}${bodyHtml}</div>
${cta && !o.hero ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 0"><tr><td bgcolor="#d32a37" style="background:#d32a37;border-radius:50px"><a href="${esc(cta.url)}" style="display:inline-block;padding:14px 26px;background:#d32a37;border-radius:50px;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;font-family:${F}">${esc(cta.label)}</a></td></tr></table>` : ''}
<div style="font-size:15px;line-height:1.6;color:#3a4048">${bye}</div>
</td></tr>
<tr><td style="background:#f7f8f9;border-top:1px solid #eceef0;padding:24px 28px;font-family:${F};font-size:13px;line-height:1.6;color:#5f6670">
<p style="margin:0 0 10px;color:#1d2126;font-weight:700">Maxzz Diesel <span style="color:#d32a37">·</span> <span style="font-weight:400;color:#5f6670">Diesel is all we do. Since 1992.</span></p>
<p style="margin:0">Phone <a href="tel:+19545864158" style="color:#1d2126;text-decoration:none;white-space:nowrap">+1 (954) 586-4158</a><br>
WhatsApp <a href="https://wa.me/19543716996" style="color:#1d2126;text-decoration:none;white-space:nowrap">+1 (954) 371-6996</a> (US) · <a href="https://wa.me/17862412167" style="color:#1d2126;text-decoration:none;white-space:nowrap">+1 (786) 241-2167</a> (Latin America)<br>
<a href="mailto:sales@maxzzdiesel.com" style="color:#1d2126;text-decoration:none">sales@maxzzdiesel.com</a> · <a href="${SITE}" style="color:#1d2126;text-decoration:none">maxzzdiesel.com</a><br>
<a href="https://maps.google.com/?q=6601+Lyons+Road+Ste+H-6+Coconut+Creek+FL+33073" style="color:#5f6670;text-decoration:none">6601 Lyons Road, Ste H-6, Coconut Creek, FL 33073</a></p>
<p style="margin:16px 0 0">${icon('https://www.linkedin.com/company/maxzzdiesel/', 'linkedin', 'LinkedIn')}${icon('https://www.instagram.com/maxzzdiesel.us/', 'instagram', 'Instagram')}${icon('https://www.facebook.com/maxzzdiesel', 'facebook', 'Facebook')}${icon('https://wa.me/19543716996', 'whatsapp', 'WhatsApp')}</p>
</td></tr>
</table>
<p style="margin:16px 0 0;font-family:${F};font-size:11px;line-height:1.5;color:#8a9097;max-width:680px">You received this e-mail because of an action on the Maxzz Diesel website or B2B portal.</p>${o.pixel ? `<img src="${esc(o.pixel)}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">` : ''}
</td></tr></table></body></html>`;
}

// Safety switch: e-mail to customers is OFF unless CUSTOMER_MAIL=on is set in Vercel (all environments, since preview and
// production share the same database and customers). While off, only the Maxzz team gets e-mail: @maxzzdiesel.com
// addresses and the ones in PORTAL_ADMINS. Everything else is dropped and only counted in the log.
const customerMailOn = () => String(process.env.CUSTOMER_MAIL || '').toLowerCase() === 'on';
// pilot: CUSTOMER_MAIL=pilot lets through only the addresses listed in CUSTOMER_MAIL_PILOT (comma separated)
const pilotTo = (e) => String(process.env.CUSTOMER_MAIL || '').toLowerCase() === 'pilot' && String(process.env.CUSTOMER_MAIL_PILOT || '').toLowerCase().split(/[,\s;]+/).includes(String(e || '').trim().toLowerCase());
// team domains: Maxzz and TW Diesel (TEAM_DOMAINS in Vercel can replace the list, comma separated)
const teamDomains = () => String(process.env.TEAM_DOMAINS || 'maxzzdiesel.com,twdiesel.com.br').toLowerCase().split(/[,\s;]+/).filter(Boolean);
const internalTo = (e) => { e = String(e || '').trim().toLowerCase(); return teamDomains().some((d) => e.endsWith('@' + d)) || String(process.env.PORTAL_ADMINS || '').toLowerCase().split(/[,\s]+/).includes(e); };
// The portal e-mails whose wording can be changed in the admin (Marketing > Email campaigns > Portal e-mails).
// Each is recognised by its built-in title; the details (order lines, links) always come from the code.
const TEMPLATES = [
  ['signin', 'Sign-in link', 'Your Maxzz Diesel sign-in link', 'Sign in to the Maxzz B2B portal', /^Sign in to the Maxzz B2B portal$/],
  ['request_received', 'Access request received', 'We received your Maxzz B2B portal request', 'Request received', /^Request received$/],
  ['access_ready', 'Access approved', 'Your Maxzz B2B portal access is ready', 'Welcome to the Maxzz B2B portal', /^Welcome to the Maxzz B2B portal$/],
  ['request_about', 'About an access request', 'About your Maxzz B2B portal request', 'About your request', /^About your request$/],
  ['order_received', 'Order received', 'Order received {{number}}', 'We received your order', /^We received your order$/],
  ['proposal', 'Quote or proposal sent', '{{label}} {{number}} from Maxzz Diesel', 'Your {{label_lower}} is ready', /^Your (quote|proposal|pro forma|order confirmation|invoice|[a-z ]+) is ready$/],
  ['proposal_accepted', 'Proposal accepted', 'We received your acceptance of {{number}}', 'Thank you', /^Thank you$/],
  ['lead_time', 'Lead time of one part', 'Order {{number}}: please confirm the lead time of one part', 'One part needs your answer', /^One part needs your answer$/],
];
let tplMemo = { at: 0, map: {} };
async function overrides() {
  if (Date.now() - tplMemo.at < 60000) return tplMemo.map;
  const db = require('./db'), map = {};
  if (db.configured()) { try { (await db.select('email_templates', 'select=*')).forEach((r) => { map[r.key] = r; }); } catch (e) { console.error('mail templates', e.message); return tplMemo.map; } }
  tplMemo = { at: Date.now(), map }; return map;
}
const fill = (t, v) => String(t || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, k) => (v[k.toLowerCase()] != null ? v[k.toLowerCase()] : ''));
// changes the subject, the title, the button text and adds a note on top, when the admin saved a version of this e-mail
async function applyTemplate(subject, title, bodyHtml, cta) {
  const t = TEMPLATES.find((x) => x[4].test(String(title || ''))); if (!t) return { subject, title, bodyHtml, cta };
  const ov = (await overrides())[t[0]]; if (!ov) return { subject, title, bodyHtml, cta, key: t[0] };
  const num = (String(subject).match(/\b([A-Z]{2,4}-\d{3,}[A-Z0-9-]*)\b/) || [])[1] || '', lab = (String(title).match(/^Your (.+) is ready$/) || [])[1] || '';
  const v = { number: num, label: lab ? lab.charAt(0).toUpperCase() + lab.slice(1) : '', label_lower: lab };
  const clean1 = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  return { key: t[0], subject: clean1(fill(ov.subject, v)) || subject, title: clean1(fill(ov.title, v)) || title,
    bodyHtml: (ov.note ? '<p style="margin:0 0 14px">' + esc(fill(ov.note, v)).replace(/\n/g, '<br>') + '</p>' : '') + bodyHtml, cta: cta && ov.cta_label ? Object.assign({}, cta, { label: clean1(ov.cta_label).slice(0, 60) }) : cta };
}
async function send(to, subject, title, bodyHtml, cta, opts) {
  if (!(opts && opts.internal)) { const a = await applyTemplate(subject, title, bodyHtml, cta); subject = a.subject; title = a.title; bodyHtml = a.bodyHtml; cta = a.cta; }
  let list = (Array.isArray(to) ? to : [to]).filter(Boolean);
  // opts.team: the caller already checked the address belongs to the team (admin sign-in links)
  if (!customerMailOn() && !(opts && opts.team)) {
    const kept = list.filter((e) => internalTo(e) || pilotTo(e));
    if (kept.length < list.length) console.log('mail blocked (CUSTOMER_MAIL is off):', list.length - kept.length, 'recipient(s) ·', subject.replace(/\S+@\S+/g, '<email>').slice(0, 80));
    if (!kept.length) return { sent: false, blocked: true };
    list = kept;
  }
  to = list;
  // replies from customers go to the sales inbox, not to the no-reply portal sender
  const replyTo = (opts && opts.replyTo) || (list.some((e) => !internalTo(e)) ? (process.env.PORTAL_REPLY_TO || 'sales@maxzzdiesel.com') : null);
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.log('mail (not sent, no RESEND_API_KEY):', subject); return { sent: false }; }
  const post = (from) => fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ from, to: Array.isArray(to) ? to : [to], subject, html: layout(title, bodyHtml, cta, opts) }, replyTo ? { reply_to: replyTo } : {}))
  });
  let r = await post(FROM());
  // while maxzzdiesel.com is not verified in Resend, its test sender still delivers to the Resend account owner
  // only for team addresses: a customer must never get mail from a resend.dev sender
  if (r.status === 403 && list.every(internalTo)) r = await post('Maxzz Diesel <onboarding@resend.dev>');
  if (!r.ok) { let why = ''; try { const j = await r.json(); why = String(j.name || '') + ' ' + String(j.message || '').replace(/\S+@\S+/g, '<email>').slice(0, 200); } catch (e) {} console.error('mail failed', r.status, why); return { sent: false }; }
  let pid = null; try { pid = (await r.json()).id || null; } catch (e) { /* the id only feeds the delivery tracking */ }
  return { sent: true, id: pid };
}

module.exports = { send, esc, layout, customerMailOn, internalTo, pilotTo, TEMPLATES, resetTemplates: () => { tplMemo.at = 0; } };
