// Hotmart webhook (v2). Every sale event (approved, complete, refunded, chargeback, cancelled) is kept in the table
// hotmart_sales for the DTA block of the admin. An approved DTA course sale also becomes a HubSpot contact with a note
// about the purchase. It does not open a deal or a task: the kit offer list lives in the admin (DTA > students who are not customers).
// Set HOTMART_HOTTOK in Vercel to the token shown in Hotmart > Tools > Webhook.
const { upsertContact, addNote, esc } = require('../lib/hubspot');
const { EMAIL, clean, readBody } = require('../lib/validate');
const dbm = require('../lib/db');
const HM = require('../lib/hotmart');

// Robiel kit that matches each course family (first match wins).
const KITS = [
  [/piezo/i, '323.50.091', 'Robiel kit for Bosch Piezo injectors'],
  [/denso/i, '323.50.083', 'Robiel kit for Denso and Continental injectors'],
  [/continental|siemens/i, '323.50.083', 'Robiel kit for Denso and Continental injectors'],
  [/isx|cummins|xpi/i, '323.50.38', 'Robiel kit for Cummins XPI injectors'],
  [/cat|caterpillar|c15|c7|c9|eui/i, '323.50.212', 'Robiel kit for Caterpillar injectors'],
  [/bosch|crin/i, '323.50.102', 'Robiel kit for Bosch CRIN injectors']
];
const APPROVED = /PURCHASE_APPROVED|PURCHASE_COMPLETE/;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const token = req.headers['x-hotmart-hottok'];
  const b = readBody(req);
  if (!process.env.HOTMART_HOTTOK || (token || b.hottok) !== process.env.HOTMART_HOTTOK) return res.status(401).json({ error: 'token' });
  const event = clean(b.event, 60);
  // the sale goes to the database first, so the DTA numbers do not depend on HubSpot being up
  let stored = false;
  try { const row = HM.fromWebhook(b); if (row && dbm.configured()) { await HM.save([row]); stored = true; }
    const cart = HM.cartFromWebhook(b); if (cart && dbm.configured()) { await HM.saveCart(cart); stored = true; }
    const club = HM.clubFromWebhook(b); if (club && dbm.configured()) { await HM.saveClub(club); stored = true; } } catch (e) { console.error('hotmart store', e.message); }
  if (!APPROVED.test(event)) return res.status(200).json({ ok: true, stored, skipped: event });
  if (!process.env.HUBSPOT_TOKEN) return res.status(stored ? 200 : 503).json(stored ? { ok: true, stored, crm: 'not configured' } : { error: 'crm not configured' });
  const d = b.data || {};
  const buyer = d.buyer || {};
  const product = d.product || {};
  const purchase = d.purchase || {};
  const email = clean(buyer.email, 160).toLowerCase();
  if (!EMAIL.test(email)) return res.status(200).json({ ok: true, skipped: 'no email' });
  const course = clean(product.name, 160) || 'DTA course';
  const tx = clean(purchase.transaction, 60);
  const kit = (KITS.find(([re]) => re.test(course)) || [null, '', 'Course kit']);
  // a retry of the same sale must not create a second deal: the transaction is claimed first (database), released if HubSpot fails
  const claim = tx && dbm.configured() ? 'hotmart:' + tx : '';
  if (claim) {
    try { const r = await dbm.insert('webhook_events', [{ key: claim, source: 'hotmart' }], { onConflict: 'key', ignoreDuplicates: true }); if (!r || !r.length) return res.status(200).json({ ok: true, duplicate: true }); }
    catch (e) { console.error('hotmart claim', e.message); }
  }
  try {
    const contactId = await upsertContact({ name: clean(buyer.name, 120), email, phone: clean(buyer.checkout_phone || buyer.phone, 40), source: 'Hotmart DTA' });
    // the purchase stays on the contact as a note; no deal and no task are opened in HubSpot for a course sale
    await addNote(`<p><strong>Diesel Tech Academy purchase</strong> on Hotmart.</p><p>Course: ${esc(course)}${tx ? ' · Transaction ' + esc(tx) : ''}</p><p>Suggested kit: ${esc(kit[1])} ${esc(kit[2])}</p>`, [{ id: contactId, type: 202 }]);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    if (claim) await dbm.remove('webhook_events', 'key=eq.' + encodeURIComponent(claim)).catch(() => {});
    return res.status(502).json({ error: 'crm error' });
  }
};
