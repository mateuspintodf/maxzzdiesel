// Wholesale account form (footer of every page) → sends the lead and goes on to the registration page (/portal#/request)
(function () {
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  function mask(el) {
    var raw = el.value, d = raw.replace(/\D/g, '');
    if (raw.trim().charAt(0) === '+') { el.value = '+' + d.slice(0, 15); return; }
    d = d.slice(0, 10);
    el.value = d.length > 6 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : d.length > 3 ? '(' + d.slice(0, 3) + ') ' + d.slice(3) : d;
  }
  function init(form) {
    var inputs = form.querySelectorAll('input'), sel = form.querySelector('select'), btn = form.querySelector('button');
    var name = inputs[0], phone = inputs[1], email = inputs[2];
    var hp = document.createElement('input');
    hp.type = 'text'; hp.name = 'company_site'; hp.tabIndex = -1; hp.autocomplete = 'off';
    hp.setAttribute('aria-hidden', 'true'); hp.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0';
    form.appendChild(hp);
    var msg = document.createElement('p');
    msg.setAttribute('role', 'status');
    msg.style.cssText = 'flex-basis:100%;margin:0;font-size:14px;line-height:21px;color:#fc9a55;display:none';
    form.parentNode.appendChild(msg);
    function say(t, ok) { msg.textContent = t; msg.style.color = ok ? '#ffffff' : '#fc9a55'; msg.style.display = t ? 'block' : 'none'; }
    phone.addEventListener('input', function () { mask(phone); });
    [name, phone, email].forEach(function (el) { el.required = true; el.addEventListener('input', function () { var l = el.closest('label') || el; l.classList.remove('m-bad', 'm-bad-f'); }); });
    function mark(el, bad) { var l = el.closest('label') || el; l.classList.remove('m-bad', 'm-bad-f'); if (bad) { void l.offsetWidth; l.classList.add('m-bad', 'm-bad-f'); } return bad; }
    async function submit(ev) {
      if (ev) ev.preventDefault();
      if (btn.disabled) return;
      var bad = [mark(name, !name.value.trim()), mark(phone, phone.value.replace(/\D/g, '').length < 7), mark(email, !EMAIL.test(email.value.trim()))];
      if (bad.some(Boolean)) { say('Preencha seu nome, telefone e um e-mail válido.'); return; }
      // one ordering channel: the request goes on in the registration page of the wholesale store, with what was typed here.
      // The lead is still sent to the team, so nothing is lost if the person stops there.
      try { sessionStorage.setItem('mx_rq', JSON.stringify({ name: name.value.trim(), phone: phone.value.trim(), email: email.value.trim(), type: sel ? sel.value : '' })); } catch (e) {}
      try { fetch('/api/account', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.value, phone: phone.value, email: email.value, type: sel ? sel.value : '', hp: hp.value, attribution: window.mzAttr ? window.mzAttr() : null }) }); } catch (e) {}
      if (window.mxIdentify) window.mxIdentify(email.value.trim(), name.value);
      try { (window.dataLayer = window.dataLayer || []).push({ event: 'generate_lead', form: 'account', business_type: sel ? sel.value : '' }); } catch (e) {}
      location.href = '/portal#/request'; return;
      var label = btn.textContent; btn.disabled = true; btn.textContent = 'Enviando…'; say('');
      try {
        var r = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.value, phone: phone.value, email: email.value, type: sel ? sel.value : '', hp: hp.value, attribution: window.mzAttr ? window.mzAttr() : null }) });
        if (!r.ok) throw new Error(r.status);
        if (window.mxIdentify) window.mxIdentify(email.value.trim(), name.value);
        try { (window.dataLayer = window.dataLayer || []).push({ event: 'generate_lead', form: 'account', business_type: sel ? sel.value : '' }); } catch (e) {}
        form.reset(); btn.textContent = '✓ ' + 'Solicitação enviada'; btn.classList.add('m-sent', 'm-pop');
        say('Obrigado. Nossa equipe vai falar com você em até um dia útil.', true);
        setTimeout(function () { btn.textContent = label; btn.disabled = false; btn.classList.remove('m-sent', 'm-pop'); }, 6000);
      } catch (e) {
        btn.textContent = label; btn.disabled = false;
        say('Não conseguimos enviar sua solicitação. Tente de novo ou ligue +1 (954) 586-4158.');
      }
    }
    form.addEventListener('submit', submit);
    btn.addEventListener('click', submit);
  }
  // Live chat links: open the HubSpot chat when it is loaded, otherwise follow the WhatsApp link
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-chat]');
    if (!a) return;
    var hc = window.HubSpotConversations;
    if (!(hc && hc.widget && hc.widget.status)) return;
    e.preventDefault();
    var m = a.closest('details'); if (m) m.open = false;
    if (hc.widget.status().loaded) { hc.widget.open(); return; }
    // chat deferred on this page (mobile quote): load it on demand, then open
    try { hc.on('widgetLoaded', function () { hc.widget.open(); }); } catch (x) {}
    hc.widget.load();
  });
  // Tie this browser to the contact in HubSpot so chats and visits show on the record
  window.mxIdentify = function (email, name) {
    try { var q = window._hsq = window._hsq || []; var p = String(name || '').trim().split(/\s+/); q.push(['identify', { email: email, firstname: p.shift() || '', lastname: p.join(' ') }]); q.push(['trackPageView']); } catch (e) {}
  };
  function boot() { document.querySelectorAll('.acct-form').forEach(init); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
