"""Register studio photos for catalog products that had none (10 Dec 2026).
Inputs (scratch, not in the repo): mg-map.json (code -> slug of assets/parts/<slug>.webp),
hf2.txt (code + Higgsfield id), live.json (live catalog rows). Usage: python3 tools/photos_missing_batch.py <scratch dir>"""
import json, re, sys, os
S = sys.argv[1]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
live = {r[0]: r for r in json.load(open(os.path.join(S, 'inj/live.json')))}
mg = json.load(open(os.path.join(S, 'mg/mg-map.json')))
hf = {}
for ln in open(os.path.join(S, 'mg/hf2.txt')):
    ln = ln.rstrip('\n')
    if not ln.strip(): continue
    code, jid = ln.rsplit(' ', 1)
    hf[code] = jid
def slugify(t):
    t = re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')
    return t[:90].rstrip('-')
add = {}
missing = []
for code, slug in mg.items():
    if code not in live: missing.append(code); continue
    add[code] = (slug, 'https://www.maxzzdiesel.com/assets/parts/%s.webp' % slug, 'webp')
for code, jid in hf.items():
    if code not in live: missing.append(code); continue
    r = live[code]
    slug = slugify('%s %s' % (code.split('.', 1)[-1], r[1]))
    add[code] = (slug, 'https://d8j0ntlcm91z4.cloudfront.net/user_3H0oOAtHplz8jxDIim1TQJWBSuO/hf_20261210_%s.png' % jid, 'png')
pp = os.path.join(ROOT, 'data/photos.json')
photos = json.load(open(pp))
for code, (slug, url, ext) in add.items():
    assert slug not in photos or photos[slug]['code'] == code, slug
    photos[slug] = {'code': code, 'url': url, 'ext': ext}
json.dump(photos, open(pp, 'w'), indent=0, ensure_ascii=False)
jp = os.path.join(ROOT, 'js/portal-app.js')
js = open(jp).read()
MARK = '    // Products without a photo (10 Dec 2026): AI studio photos, illustrative (tools/photos_missing_batch.py)\n'
if MARK in js:
    js = re.sub(re.escape(MARK) + r"(    '.*\n)*", '', js)
anchor = "    // G2 reman injector offer (GD.*)"
i = js.index(anchor)
j = js.index('\n  };', i)
lines = ',\n'.join("    %s: '/img/p/%s.%s'" % (json.dumps(c).replace('"', "'"), s, e) for c, (s, u, e) in sorted(add.items()))
head = js[:j].rstrip()
if not head.endswith(','): head += ','
js = head + '\n' + MARK + lines + js[j:]
open(jp, 'w').write(js)
print('added', len(add), 'missing from live', missing)
