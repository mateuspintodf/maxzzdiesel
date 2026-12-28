#!/usr/bin/env python3
"""Adds Microsoft Clarity (project 100awlwrd7p) right after the Google Tag Manager block of every public page. Idempotent.
Left out on purpose: the B2B portal (customer prices and accounts) and the admin, which never carry GTM either."""
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
ID = '100awlwrd7p'
SKIP = {'portal.html'}
TAG = ('<!-- Microsoft Clarity -->\n<script type="text/javascript">(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};'
       't=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);'
       '})(window,document,"clarity","script","' + ID + '");</script>\n<!-- End Microsoft Clarity -->\n')
MARK = '<!-- End Google Tag Manager -->\n'
n = 0
for p in sorted(ROOT.rglob('*.html')):
    rel = p.relative_to(ROOT).as_posix()
    if rel in SKIP or rel.startswith(('node_modules/', 'admin', 'agenda/')): continue
    s = p.read_text(encoding='utf-8')
    if MARK not in s or ID in s: continue
    p.write_text(s.replace(MARK, MARK + TAG, 1), encoding='utf-8'); n += 1; print('added', rel)
print(n, 'pages')
