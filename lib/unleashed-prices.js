// Fills the Default Sell Price in Unleashed for parts we were given a list price for (data/list-prices.json) and that have
// none there yet. It never overwrites a price someone set in Unleashed: a part that already has one is only logged.
// Unleashed clears fields left out of an update, so the product goes back whole, as read, with only the price added.
// Runs inside the catalog cron; after the first pass every part has its price and each later run only reads.
const { ul } = require('./unleashed');
const LIST = require('../data/list-prices.json').prices || {};

async function applyListPrices(budgetMs) {
  const t0 = Date.now(), out = { set: [], kept: [], missing: [], failed: [] };
  for (const [code, price] of Object.entries(LIST)) {
    if (Date.now() - t0 > (budgetMs || 20000)) break;
    try {
      const q = 'productCode=' + encodeURIComponent(code);
      let d; try { d = await ul('Products', q, { timeoutMs: 15000, sign: decodeURIComponent(q) }); } catch (e) { d = await ul('Products', q, { timeoutMs: 15000 }); }
      const p = ((d && d.Items) || []).find((x) => x.ProductCode === code);
      if (!p) { out.missing.push(code); continue; }
      if (Number(p.DefaultSellPrice) > 0) { if (Number(p.DefaultSellPrice) !== Number(price)) out.kept.push(code + ' ' + p.DefaultSellPrice); continue; }
      const body = Object.assign({}, p, { DefaultSellPrice: Number(price) });
      await ul('Products/' + p.Guid, '', { method: 'POST', body, timeoutMs: 20000 });
      out.set.push(code + ' ' + price);
    } catch (e) { out.failed.push(code + ': ' + String(e.message).slice(0, 160)); }
  }
  if (out.set.length || out.kept.length || out.missing.length || out.failed.length) console.log('list prices', JSON.stringify(out));
  return out;
}
module.exports = { applyListPrices };
