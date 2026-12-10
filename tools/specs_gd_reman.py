#!/usr/bin/env python3
"""Product sheets for the G2 reman injector offer (25 GD.* codes, Unleashed, 10 Dec 2026).

Source: the offer sheet MaxzzDiesel_Injector_Offering.xls (engine and cross references per injector), the Unleashed
record of each GD code, and the supplier catalog (g2dieselproducts.com) for the engine of each part number.
Vehicle or machine lines only where at least two sources agree; anything less stays out. All sheets "A revisar".
Photos: the studio photo of the same injector already in the catalog, or of the same injector family (BENCH map in
js/portal-app.js). No price, core or cost here: the portal shows each customer's tier price from Unleashed.
Run: python3 tools/specs_gd_reman.py   (rewrites only these 25 codes)"""
import json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = 'g2-offer-2026-12-10'

# code: (system, engines line, make, models/vehicles line or '', [OE / cross refs], photo slug, faq hint)
D = {
 'GD.A4710700387': ('Bosch CRIN 4.2 common rail', 'Detroit DD13 12.8L', 'Freightliner / Western Star',
    'Freightliner Cascadia, M2 112, 114SD, 122SD; Western Star 4700, 4800, 4900 with the DD13',
    ['Detroit A4710700387', 'EA4710700387', 'A4600700187', 'A4600700287', 'A4710700187', 'A4710700287', 'A4710701387', 'A4600700687', 'A4600701187',
     'Bosch 0 445 120 194', 'Bosch 0 445 120 195', 'Bosch reman 0 986 435 537', 'Bosch reman 0 986 435 642'], 'bosch-0986435642-fuel-injector-detroit-dd13'),
 'GD.0.445.120.270': ('Bosch CRIN 4.2 common rail', 'Detroit DD13 12.8L', 'Freightliner / Western Star', '',
    ['Bosch 0 445 120 270', 'Bosch 0 445 120 271', 'Bosch reman 0 986 435 598', 'Detroit A4710700487', 'A47107004870080', 'A4600700787', '4600700787'],
    'bosch-0986435598-fuel-injector-dd13-12-8l'),
 'GD.A4720700887': ('Bosch CRIN 4.2 common rail', 'Detroit DD15 14.8L; Detroit DD16 15.6L', 'Freightliner / Western Star',
    'Freightliner Cascadia with the DD15 or DD16',
    ['Detroit A4720700887', 'EA4720700887', 'A4720700087', 'A4720700387', 'A4720700587', 'A4720700787', 'A4600701087', 'A4600701287',
     'Bosch 0 445 120 104', 'Bosch 0 445 120 207', 'Bosch reman 0 986 435 539', 'Bosch reman 0 986 435 540'], 'bosch-0986435539-fuel-injector-dd15-dd16-detroit'),
 'GD.A4720701187': ('Bosch CRIN 4.2 common rail', 'Detroit DD15 14.8L; Detroit DD16 15.6L', 'Freightliner / Western Star', '',
    ['Detroit A4720701187', 'A4720701287', 'A4720701387', 'A4600701387', 'A4720701087', 'Bosch 0 445 120 302', 'Bosch 0 445 120 303',
     'Bosch reman 0 986 435 646', 'Bosch reman 0 986 435 649'], 'bosch-0445120302-fuel-injector-i-dd15-dd16'),
 'GD.1825900': ('Delphi F2P electronic unit injector', 'PACCAR MX-13 (EPA10); PACCAR MX-10', 'Kenworth / Peterbilt', '',
    ['PACCAR 1825900', '1825900PE', '1825900PEX', '1825900PRX', 'Delphi BEBJ1B00001'], '1825900-fuel-injector-paccar-mx13-mx10-2008-2013'),
 'GD.1925657': ('Delphi SMART F2P electronic unit injector', 'PACCAR MX-13 (EPA13); PACCAR MX-10', 'Kenworth / Peterbilt', '',
    ['PACCAR 1925657', '1952045', '1972591', '1972591PE', '1972591PEX', '1972591RM', 'Delphi BEBJ1D00001', '241-347-0011', 'P339984R'],
    'delphi-ex631145-fuel-injector-f2p-series-fuel-injector-for'),
 'GD.1993389': ('Delphi SMART F2P electronic unit injector', 'PACCAR MX-13 (2015 emissions)', 'Kenworth / Peterbilt', '',
    ['PACCAR 1993389', '1993389PEX', '2005596', '2005596PEX', 'Delphi BEBJ1D02001', 'Delphi reman EX631158'], 'delphi-ex631145-fuel-injector-f2p-series-fuel-injector-for'),
 'GD.2047600': ('Delphi SMART F2P electronic unit injector', 'PACCAR MX-13 (2017 and later engines)', 'Kenworth / Peterbilt', '',
    ['PACCAR 2047600', '2047600PEX', '2022949', '2022949PEX', '2311542', '2411620', 'Delphi BEBJ1D04001', 'Delphi reman EX631155'],
    'paccar-2047600-fuel-injector-paccar-mx13-mx10'),
 'GD.20833111': ('Delphi E3.3 electronic unit injector', 'Volvo D11F 11L; Mack MP7 11L', 'Volvo / Mack', '',
    ['Volvo 20833111', '20893021', '20965224', '21028628', '21106498', '21246331', '21457950', '21554442', '85000836', '85000910', '85003110', '85003711',
     '85003886', '85013144', '85013145', '85013146', '85013147', '85013148', '85144090', 'Delphi reman EX631028'], 'delphi-ex631028-fuel-injector-delphi-volvo-d11f-d13f-d16f-e3-3'),
 'GD.20582430': ('Delphi E3.3 electronic unit injector', 'Volvo D13F 13L; Mack MP8 13L', 'Volvo / Mack', '',
    ['Volvo 20582430', '20977565', '21106375', '21244717', '21451295', '21543203', '85000817', '85000914', '85003109', '85003656', '85003887', '85003924',
     '85013149', '85013150', '85013151', '85013152', '85013153', '85144092', '85144093', 'Delphi reman EX631029'], 'delphi-ex631029-fuel-injector-volvo-d11f-d13f-d16f-e3-3-eui'),
 'GD.21172430': ('Delphi E3.5 electronic unit injector', 'Volvo D11H 11L; Mack MP7 11L', 'Volvo / Mack', '',
    ['Volvo 21172430', '21307001', '21457952', '21599150', '22027807', '85003664', '85013143', '85013159', '85013718', '85013719', '85143381', '85143384',
     'Delphi reman EX631078'], 'delphi-ex631079-fuel-injector-volvo-e3-5-10-0-mm'),
 'GD.21092434': ('Delphi E3.5 electronic unit injector', 'Volvo D13H 13L; Mack MP8 13L', 'Volvo / Mack', '',
    ['Volvo 21092434', '21119665', '21458369', '21599153', '22027808', '85003658', '85013160', '85013611', '85013612', '85143382', '85143385',
     'Delphi reman EX631079'], 'volvo-85013611-fuel-injector-volvo-d13h-fuel-injector-2011'),
 'GD.1480740012': ('Delphi electronic unit injector', 'Volvo D13 12.8L; Mack MP8 13L', 'Volvo / Mack', '',
    ['Volvo 22012829', '22479124', '85020033', '85020429', '85144518', 'Delphi BEBE4L16001', 'Delphi reman EX631085', '1480740012'],
    'delphi-ex631079-fuel-injector-volvo-e3-5-10-0-mm'),
 'GD.22015763': ('Delphi electronic unit injector', 'Volvo D11 11L; Mack MP7 11L', 'Volvo / Mack', '',
    ['Volvo 22015763', '22479123', '85013778', '85020031', '85020426', '85020427', '85144516', 'Delphi BEBE4L09001', 'Delphi reman EX631084'],
    'delphi-ex631079-fuel-injector-volvo-e3-5-10-0-mm'),
 'GD.9022340652': ('Delphi electronic unit injector', 'Volvo D13 (Volvo Construction Equipment)', 'Volvo Construction Equipment', '',
    ['Volvo 9022340652', 'VOE22340652', '22340652', '22052765', 'VOE22052765', '9022052765', 'Delphi BEBE4L07001'], 'volvo-9022340652-fuel-injector-d13-bebe4l07001'),
 'GD.9022782870': ('Delphi electronic unit injector', 'Volvo D13 (Volvo Construction Equipment)', 'Volvo Construction Equipment', '',
    ['Volvo 9022782870', 'VOE22782870', '22782870', '22717955', 'VOE22717955', '9022717955'], 'volvo-9022340652-fuel-injector-d13-bebe4l07001'),
 'GD.9022340639': ('Delphi electronic unit injector', 'Volvo D13 (Volvo Construction Equipment)', 'Volvo Construction Equipment', '',
    ['Volvo 9022340639', 'VOE22340639', '22340639', '21467241', 'VOE21467241', '9021467241'], 'volvo-9022340652-fuel-injector-d13-bebe4l07001'),
 'GD.9022782871': ('Delphi electronic unit injector', 'Volvo D16 (Volvo Construction Equipment)', 'Volvo Construction Equipment', '',
    ['Volvo 9022782871', 'VOE22782871', '22782871', '22717956', 'VOE22717956', '9022717956'], 'volvo-9022340652-fuel-injector-d13-bebe4l07001'),
 'GD.9020929906': ('Delphi electronic unit injector', 'Volvo D16 (Volvo Construction Equipment)', 'Volvo Construction Equipment', '',
    ['Volvo 9020929906', 'VOE20929906', '20929906', 'Delphi BEBE4D14101'], 'volvo-9020929906-fuel-injector-volvo-d16-eui-fuel-injector'),
 'GD.9022172535': ('Delphi electronic unit injector', 'Volvo D12 (Volvo Construction Equipment)', 'Volvo Construction Equipment', '',
    ['Volvo 9022172535', 'VOE22172535', '22172535'], 'delphi-bebe4d3401-fuel-injector-eui-volvo-oe-reference-number'),
 'GD.9022222025': ('Delphi electronic unit injector', 'Volvo D11 (Volvo Construction Equipment)', 'Volvo Construction Equipment', '',
    ['Volvo 9022222025', 'VOE22222025', '22222025', 'Delphi BEBE4D47001'], 'volvo-9022340652-fuel-injector-d13-bebe4l07001'),
 'GD.9020798114': ('Bosch common rail', 'Volvo D7E (Volvo Construction Equipment, Deutz-built)', 'Volvo Construction Equipment / Deutz', '',
    ['Volvo 9020798114', 'VOE20798114', '20798114', 'Bosch 0 445 120 066', 'Deutz 04289311', 'Deutz 04290986'], 'bosch-0445120066-fuel-injector-deutz-volvo'),
 'GD.9020798683': ('Bosch common rail', 'Deutz TCD2013 4.8L (Volvo Construction Equipment)', 'Volvo Construction Equipment / Deutz', '',
    ['Volvo 9020798683', 'VOE20798683', '20798683', 'Bosch 0 445 120 067', 'Deutz 04290987'], 'bosch-0445120067-fuel-injector-deutz-renault-mwm-khd-volvo'),
 'GD.9021773130': ('Bosch common rail', 'Volvo Construction Equipment (Deutz-built engine)', 'Volvo Construction Equipment / Deutz', '',
    ['Volvo 9021773130', 'VOE21773130', '21773130', 'Bosch 0 445 120 246', 'Deutz 04504664'], 'bosch-0445120246-fuel-injector-deutz-tcd6-1l6'),
 'GD.9022706138': ('Bosch common rail', 'Volvo D4J; Volvo D6J (Stage IV / Tier 4 Final)', 'Volvo Construction Equipment', '',
    ['Volvo 9022706138', 'VOE22706138', '22706138', 'replaces 22341622', 'Bosch 0 445 120 424'], 'bosch-0445120246-fuel-injector-deutz-tcd6-1l6'),
}

TITLE = {'GD.A4710700387': 'Detroit A4710700387 Reman Fuel Injector for DD13 12.8L (Bosch CRIN 4.2)',
 'GD.0.445.120.270': 'Bosch 0445120270 Reman Fuel Injector for Detroit DD13 12.8L',
 'GD.A4720700887': 'Detroit A4720700887 Reman Fuel Injector for DD15 / DD16 (Bosch CRIN 4.2)',
 'GD.A4720701187': 'Detroit A4720701187 Reman Fuel Injector for DD15 / DD16 (Bosch CRIN 4.2)',
 'GD.1825900': 'PACCAR 1825900 Reman F2P Fuel Injector for MX-13 EPA10 / MX-10',
 'GD.1925657': 'PACCAR 1925657 Reman SMART F2P Fuel Injector for MX-13 EPA13 / MX-10',
 'GD.1993389': 'PACCAR 1993389 Reman SMART F2P Fuel Injector for MX-13 (2015)',
 'GD.2047600': 'PACCAR 2047600 Reman SMART F2P Fuel Injector for MX-13 (2017+)',
 'GD.20833111': 'Volvo 20833111 Reman E3.3 Fuel Injector for D11F / Mack MP7',
 'GD.20582430': 'Volvo 20582430 Reman E3.3 Fuel Injector for D13F / Mack MP8',
 'GD.21172430': 'Volvo 21172430 Reman E3.5 Fuel Injector for D11H / Mack MP7',
 'GD.21092434': 'Volvo 21092434 Reman E3.5 Fuel Injector for D13H / Mack MP8',
 'GD.1480740012': 'Volvo 22012829 Reman Fuel Injector for D13 12.8L / Mack MP8 (Delphi BEBE4L16001)',
 'GD.22015763': 'Volvo 22015763 Reman Fuel Injector for D11 / Mack MP7 (Delphi BEBE4L09001)',
 'GD.9022340652': 'Volvo 9022340652 Reman Fuel Injector for D13 Construction Equipment',
 'GD.9022782870': 'Volvo 9022782870 Reman Fuel Injector for D13 Construction Equipment',
 'GD.9022340639': 'Volvo 9022340639 Reman Fuel Injector for D13 Construction Equipment',
 'GD.9022782871': 'Volvo 9022782871 Reman Fuel Injector for D16 Construction Equipment',
 'GD.9020929906': 'Volvo 9020929906 Reman Fuel Injector for D16 Construction Equipment',
 'GD.9022172535': 'Volvo 9022172535 Reman Fuel Injector for D12 Construction Equipment',
 'GD.9022222025': 'Volvo 9022222025 Reman Fuel Injector for D11 Construction Equipment',
 'GD.9020798114': 'Volvo 9020798114 Reman Common Rail Injector for D7E (Bosch 0445120066)',
 'GD.9020798683': 'Volvo 9020798683 Reman Common Rail Injector for Deutz TCD2013 4.8L (Bosch 0445120067)',
 'GD.9021773130': 'Volvo 9021773130 Reman Common Rail Injector (Bosch 0445120246)',
 'GD.9022706138': 'Volvo 9022706138 Reman Common Rail Injector for D4J / D6J (Bosch 0445120424)'}

CF = 'https://d8j0ntlcm91z4.cloudfront.net/user_3H0oOAtHplz8jxDIim1TQJWBSuO/'
# one studio photo per code (10 Dec 2026): made from the supplier's own product photos (g2dieselproducts.com), or for Detroit from
# the studio photo of the same Bosch injector; the same injector family is shown at a different angle on each code
IMG = {
 "GD.A4710700387": "hf_20261210_194306_03d1cfdd-ff61-4874-ae24-d919c3948b0c.png",
 "GD.0.445.120.270": "hf_20261210_194303_a339f1ce-1f77-42bf-9174-952219a2f177.png",
 "GD.A4720700887": "hf_20261210_194308_71549304-cbd6-4820-921b-5fa9160d7974.png",
 "GD.A4720701187": "hf_20261210_194309_1b41499b-a360-49fc-a0a6-44517b3de34f.png",
 "GD.1925657": "hf_20261210_194306_14bc1cb0-61e9-4e64-b52b-e3242f8d2120.png",
 "GD.1993389": "hf_20261210_194304_8ccd6b72-655d-4394-8924-b4b6b1bf567e.png",
 "GD.20582430": "hf_20261210_194307_4723073e-bf03-4e1e-8e45-793b98bff8e9.png",
 "GD.21172430": "hf_20261210_194307_f030c34f-cab6-47c9-a72d-40d0d0d2c4eb.png",
 "GD.21092434": "hf_20261210_194304_effb734b-9167-44d3-82bf-403abba23d24.png",
 "GD.1480740012": "hf_20261210_194308_de45e233-eabb-4c08-afe9-bfb5a0603e12.png",
 "GD.22015763": "hf_20261210_194303_3ccb9975-2dba-430a-b554-210a83c88d25.png",
 "GD.9022782870": "hf_20261210_194305_ed39e668-193e-4309-83dc-1f474096a90b.png",
 "GD.9022340639": "hf_20261210_194317_b9a0ca06-14ca-4d6c-9074-b90fc9390c25.png",
 "GD.9022782871": "hf_20261210_194314_45a89b8e-c3c2-4c6d-8e95-5834b9351b21.png",
 "GD.9020929906": "hf_20261210_194313_0fe5ebf4-3c95-48cc-9a2b-26eb8657d3a5.png",
 "GD.9022172535": "hf_20261210_194325_25874ad4-406c-424d-bd2e-8ec9f74a3d2d.png",
 "GD.9022222025": "hf_20261210_194319_f8a63df2-cc91-43b8-9a20-4f387bf2fbfa.png",
 "GD.9020798683": "hf_20261210_194318_94998360-b707-4ca5-89de-d5b4398e9344.png",
 "GD.9022706138": "hf_20261210_194319_9edefdec-e5c3-4f6e-be67-9aa40665f779.png",
 "GD.1825900": "hf_20261210_193549_b1125028-9650-4c59-8000-ea75a40851d1.png",
 "GD.2047600": "hf_20261210_193552_47c30fa8-c30d-4d7a-a84f-cab48d4cdbcd.png",
 "GD.20833111": "hf_20261210_193550_d36480a1-5ed2-4aa7-b808-25af0794566c.png",
 "GD.9022340652": "hf_20261210_193550_9c124c6f-f10a-4df6-bf90-4b7028275811.png",
 "GD.9020798114": "hf_20261210_193725_a59c82e0-7061-4025-90e9-1954a6762e97.png",
 "GD.9021773130": "hf_20261210_193551_e8cfce87-74a8-47b9-af7f-e218601f70dd.png"
}

EXACT = {'GD.A4710700387', 'GD.0.445.120.270', 'GD.A4720700887', 'GD.A4720701187', 'GD.1825900', 'GD.2047600', 'GD.20833111', 'GD.20582430',
         'GD.21092434', 'GD.9022340652', 'GD.9020929906', 'GD.9022172535', 'GD.9020798114', 'GD.9020798683', 'GD.9021773130'}


def pn(code):
    return code.split('.', 1)[1].replace('.', ' ') if code.startswith('GD.0.') else code.split('.', 1)[1]


def sheet(code, v):
    sysname, eng, make, veh, refs, _ = v
    engines = [e.strip() for e in eng.split(';')]
    short = ' / '.join(engines)
    num = pn(code)
    title = TITLE[code]  # make and OE number first: what buyers type in search; the number becomes the page address
    fit = engines + ([veh] if veh else [])
    ul = lambda xs: '<ul>' + ''.join(f'<li>{x}</li>' for x in xs) + '</ul>'
    kind = 'common rail injector' if 'common rail' in sysname else 'electronic unit injector (EUI)'
    desc = (f'<p>Remanufactured {sysname} {"injector" if "common rail" in sysname else ""}'.replace('  ', ' ').replace(' </p>', '</p>').strip()
            + f' for the {short}, part number {num}. Replaces ' + ', '.join(refs[1:5]) + '. Tested before it ships.</p>'
            + '<h3>Signs the injectors need attention</h3>'
            + ul(['Hard starting or long crank time', 'Rough idle, misfire or a knock', 'Black or white smoke, loss of power, higher fuel use',
                  'Injector balance, trim or cylinder cut-out codes on the scan tool'])
            + '<h3>Before you install</h3>'
            + ul(['Match the part number on the injector you are replacing, or send us the engine serial number.',
                  'Find the root cause first: contaminated fuel or a worn pump will damage the new injector.',
                  'Use new seals, O-rings and copper washers.' + (' Program the injector trim or calibration code into the engine ECU.' if 'common rail' in sysname or 'SMART' in sysname or 'E3' in sysname else '')])
            + '<h3>Fits</h3>' + ul(fit)
            + '<h3>Part numbers</h3>' + ul(refs))
    faq = (f'Q: Which engines does {num} fit?\nA: {"; ".join(engines)}. Confirm with the part number on your current injector or the engine serial number.\n'
           f'Q: Is this injector new or remanufactured?\nA: Remanufactured and tested.\n'
           f'Q: Do I need to program the injector after installing it?\nA: '
           + ('Yes. Enter the trim or calibration code printed on the injector into the engine ECU with the OEM software.' if ('common rail' in sysname or 'SMART' in sysname or 'E3' in sysname)
              else 'Check the engine maker procedure: most electronic unit injectors need their calibration code entered in the ECU.'))
    return {'type': 'Fuel Injector', 'cond': 'Remanufactured', 'eng': short, 'make': make, 'models': veh, 'fit': '; '.join(fit), 'title': title,
            'desc': desc, 'faq': faq, 'rel': ', '.join(refs[:6]), 'ok': 'A revisar', 'src': SRC}


def main():
    p = ROOT / 'data/specs.json'
    specs = json.load(open(p, encoding='utf-8'))
    photos = json.load(open(ROOT / 'data/photos.json', encoding='utf-8'))
    for code in D:
        slug = re.sub(r'[^a-z0-9]+', '-', TITLE[code].lower()).strip('-')[:80].rstrip('-')
        photos[slug] = {'code': code, 'url': CF + IMG[code], 'ext': 'png'}
        D[code] = D[code][:5] + (slug,)
    for k in [k for k, v in photos.items() if k.startswith('g2-reman-')]: del photos[k]  # the first family photos, replaced by one per code
    json.dump(photos, open(ROOT / 'data/photos.json', 'w', encoding='utf-8'), indent=0)
    for code, v in D.items():
        specs[code] = sheet(code, v)
        assert v[5] in photos, v[5]
    json.dump(specs, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    # Shop by vehicle (portal): the engine node each injector belongs to; Volvo CE common rail (Deutz-built, D4J/D6J/D7E) has no node yet
    fp = ROOT / 'data/fitment.json'
    raw = fp.read_text(encoding='utf-8'); fit = json.loads(raw)
    for code, v in D.items():
        e = v[1]
        node = 'DD' if 'Detroit' in e else 'MX13' if 'PACCAR' in e else 'VOLVO' if re.search(r'Volvo D1[1236]|Volvo D13', e) else None
        if node: fit['items'][code] = [[node], 'Injectors', 0]
    ind = 1 if raw.startswith('{\n ') else None
    fp.write_text(json.dumps(fit, ensure_ascii=False, indent=ind, separators=None if ind else (',', ':')) + ('\n' if raw.endswith('\n') else ''), encoding='utf-8')
    # photos: one BENCH line per code, pointing at the existing studio photo
    js = ROOT / 'js/portal-app.js'
    s = js.read_text(encoding='utf-8')
    a = s.index('var BENCH = {'); b = s.index('\n  };', a)
    body = s[a:b]
    body = re.sub(r"\n    // G2 reman injector offer \(GD\.\*\).*?(?=\n    //|\Z)", '', body, flags=re.S)
    lines = '\n    // G2 reman injector offer (GD.*): one studio photo per code (tools/specs_gd_reman.py)\n' + '\n'.join(
        f"    '{c}': '/img/p/{v[5]}.{photos[v[5]]['ext']}'," for c, v in D.items())
    body = body.rstrip() + ('' if body.rstrip().endswith(',') else ',') + lines.rstrip(',')
    js.write_text(s[:a] + body + s[b:], encoding='utf-8')
    print(len(D), 'sheets, one photo each')


if __name__ == '__main__':
    main()
