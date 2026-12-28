#!/usr/bin/env python3
"""Build public/seed_foods.json from the USDA FoodData Central downloads.

Get these from https://fdc.nal.usda.gov/download-datasets (public domain, CC0 1.0):
  Foundation Foods, JSON      -> --foundation path/to/file.json
  FNDDS (Survey foods), JSON  -> --fndds path/to/file.json
  SR Legacy, CSV (unzipped)   -> --sr path/to/folder

  python3 scripts/build_seed.py --foundation f.json --fndds s.json --sr sr_dir

All nutrients are stored per 100 g, which is how USDA publishes them.
Raise SEED_VERSION in this file whenever the output changes, so installed apps reload it.
"""
import argparse, csv, json, os, re, sys

SEED_VERSION = 4
HERE = os.path.dirname(os.path.abspath(__file__))
# USDA nutrient ids -> our order. 2048/2047 are the Atwater energies Foundation Foods uses.
P, F, C, KCAL, FIBER, SODIUM = 1003, 1004, 1005, 1008, 1079, 1093
SUGARS = (2000, 1063)
WANTED = {P, F, C, KCAL, FIBER, SODIUM, 2047, 2048, *SUGARS}
MASS_UNITS = {'oz', 'lb', 'g', 'gram', 'grams', 'kg', 'ounce', 'pound'}

# Food groups drive ranking: m meat/fish/egg, g grain/legume, v fruit/veg, b drink, x infant, o other
SR_GROUP = {'1': 'o', '3': 'x', '5': 'm', '7': 'm', '9': 'v', '10': 'm', '11': 'v', '13': 'm',
            '14': 'b', '15': 'm', '16': 'g', '17': 'm', '20': 'g'}


def fndds_group(cat, name):
    c, n = cat.lower(), name.lower()
    if re.search(r'baby|infant|formula|human milk', c) or 'milk, human' in n:
        return 'x'
    if re.search(r'soft drink|juice|coffee|tea$|\btea\b|beer|wine|liquor|cocktail|water|drinks|smoothie|^milk|flavored milk|milk substitute|beverage', c):
        return 'b'
    if re.search(r'chicken|beef|pork|lamb|turkey|fish|shellfish|egg|bacon|sausage|cold cut|ham|liver|poultry|meat', c):
        return 'm'
    if re.search(r'rice|pasta|bean|pea|legume|grain|oatmeal|cereal|grits', c):
        return 'g'
    if re.search(r'apple|banana|grape|melon|berr|citrus|fruit|potato|vegetable|lettuce|tomato|carrot|broccoli|spinach|onion|corn|cabbage|string', c):
        return 'v'
    return 'o'


def num(x):
    x = round(x, 1)
    return int(x) if x == int(x) else x


def macros(n):
    p, f, c = (max(0.0, n.get(k, 0.0)) for k in (P, F, C))
    kcal = next((n[k] for k in (KCAL, 2048, 2047) if n.get(k) is not None), None)
    if kcal is None:
        if not any(k in n for k in (P, F, C)):
            return None
        kcal = 4 * p + 4 * c + 9 * f
    if not any(k in n for k in (P, F, C)):
        return None
    sugar = next((n[k] for k in SUGARS if k in n), 0)
    return [round(kcal), num(p), num(c), num(f), num(n.get(FIBER, 0)), num(sugar), round(n.get(SODIUM, 0))]


def clean_portions(raw):
    """raw: [(label for ONE unit, grams)] -> tidy, deduplicated, no plain weight units."""
    out, seen = [], set()
    for label, g in raw:
        label = re.sub(r'\s+', ' ', label.strip().lower()).strip(' ,')
        if not label or g <= 0 or label.split(',')[0].split(' ')[0] in MASS_UNITS:
            continue
        if re.search(r'guideline|cubic|with ice|not specified|undetermined|racc|dry, |dripping|orig ', label):
            continue
        label = re.sub(r'\s*\((no ice|nfs)\)|,? yields?\b.*$|\s*\(yield after cooking\)', '', label).strip(' ,')
        label = {'tbsp': 'tablespoon', 'tsp': 'teaspoon'}.get(label, label)
        if label == 'string':  # one peeled strand of string cheese, not the stick
            continue
        if label in seen:
            continue
        seen.add(label)
        out.append([label[:44], num(g)])
    return out[:14]


def split_count(desc):
    h = re.match(r'^\s*(\d)/(\d)\s+([a-z].*)$', desc, re.I)
    if h:  # "1/2 pepper with filling" -> one pepper
        return int(h[1]) / int(h[2]), h[3]
    m = re.match(r'^\s*(\d+(?:\.\d+)?)\s+(?!%|calorie)(.*)$', desc)
    return (float(m[1]), m[2]) if m and float(m[1]) else (1.0, desc)


def load_fndds(path):
    for x in json.load(open(path, encoding='utf-8'))['SurveyFoods']:
        n = {}
        for fn in x['foodNutrients']:
            i = fn['nutrient']['id']
            if i in WANTED and fn.get('amount') is not None:
                n[i] = fn['amount']
        m = macros(n)
        if not m:
            continue
        default, raw = 0, []
        for q in sorted(x.get('foodPortions', []), key=lambda q: q.get('sequenceNumber', 0)):
            d, g = q.get('portionDescription', ''), q.get('gramWeight') or 0
            if 'not specified' in d.lower():
                default = g
                continue
            k, label = split_count(d)
            raw.append((label, g / k))
        ps = clean_portions(raw)
        cat = (x.get('wweiaFoodCategory') or {}).get('wweiaFoodCategoryDescription', '')
        yield [x['fdcId'], 2, x['description'].strip(), fndds_group(cat, x['description']), m,
               num(default or (ps[0][1] if ps else 100)), ps]


def load_foundation(path):
    for x in json.load(open(path, encoding='utf-8'))['FoundationFoods']:
        n = {fn['nutrient']['id']: fn['amount'] for fn in x['foodNutrients']
             if fn['nutrient']['id'] in WANTED and fn.get('amount') is not None}
        m = macros(n)
        if not m or P not in n and F not in n:
            continue
        raw, default = [], 0
        for q in sorted(x.get('foodPortions', []), key=lambda q: q.get('sequenceNumber', 0)):
            a, g = q.get('amount') or 1, q.get('gramWeight') or 0
            u = q.get('measureUnit', {}).get('name', '')
            label = f"{'' if u == 'undetermined' else u} {q.get('modifier') or ''}"
            default = default or g
            raw.append((label, g / a))
        cat = (x.get('foodCategory') or {}).get('description', '')
        grp = ('v' if re.search('Fruit|Vegetable', cat) else 'm' if re.search('Beef|Pork|Poultry|Fish|Sausage|Lamb', cat)
               else 'g' if re.search('Legume|Cereal', cat) else 'b' if 'Beverage' in cat else 'o')
        yield [x['fdcId'], 0, x['description'].strip(), grp, m, num(default or 100), clean_portions(raw)]


def load_sr(folder):
    rd = lambda f: csv.DictReader(open(os.path.join(folder, f), encoding='utf-8'))
    units = {r['id']: r['name'] for r in rd('measure_unit.csv')}
    nut, por = {}, {}
    for r in rd('food_nutrient.csv'):
        i = int(r['nutrient_id'])
        if i in WANTED and r['amount']:
            nut.setdefault(r['fdc_id'], {})[i] = float(r['amount'])
    for r in rd('food_portion.csv'):
        por.setdefault(r['fdc_id'], []).append(r)
    for r in rd('food.csv'):
        m = macros(nut.get(r['fdc_id'], {}))
        if not m:
            continue
        raw, default = [], 0
        for q in sorted(por.get(r['fdc_id'], []), key=lambda q: int(q['seq_num'] or 0)):
            g, a = float(q['gram_weight'] or 0), float(q['amount'] or 1) or 1
            u = units.get(q['measure_unit_id'], '')
            u = '' if u == 'undetermined' or q['measure_unit_id'] == '9999' else u
            if not default and g <= 450:
                default = g
            raw.append((f"{u} {q['modifier'] or q['portion_description'] or ''}", g / a))
        yield [int(r['fdc_id']), 1, r['description'].strip(), SR_GROUP.get(r['food_category_id'], 'o'), m,
               num(default or 100), clean_portions(raw)]


def main():
    ap = argparse.ArgumentParser()
    for a in ('foundation', 'fndds', 'sr'):
        ap.add_argument('--' + a, required=True)
    ap.add_argument('--out', default=os.path.join(HERE, '..', 'public', 'seed_foods.json'))
    a = ap.parse_args()
    label = [[f['id'], 3, f['name'], f['group'], f['per100'], f['serving'], f['portions']]
             for f in json.load(open(os.path.join(HERE, 'label_foods.json'), encoding='utf-8'))]
    foods = [*load_foundation(a.foundation), *load_fndds(a.fndds), *load_sr(a.sr), *label]
    by_name = {}
    for f in foods:  # FNDDS wins when names collide: it has the best household portions
        k = f[2].lower()
        if k not in by_name or f[1] == 2:
            by_name[k] = f[0]
    aliases, missing = [], []
    for line in open(os.path.join(HERE, 'aliases.txt'), encoding='utf-8'):
        line = line.split('#')[0].strip()
        if not line:
            continue
        keys, target = (s.strip() for s in line.split('=', 1))
        cooked, _, raw = (s.strip() for s in target.partition('|'))
        ids = [by_name.get(t.lower(), 0) if t else 0 for t in (cooked, raw)]
        if not ids[0] or (raw and not ids[1]):
            missing.append(line)
            continue
        aliases += [[k.strip(), *ids] for k in keys.split(';')]
    out = {'version': SEED_VERSION, 'foods': foods, 'aliases': aliases}
    with open(a.out, 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(',', ':'))
    print(len(foods), 'foods,', len(aliases), 'aliases,', os.path.getsize(a.out) // 1024, 'KB')
    if missing:
        sys.exit('Alias targets not found in the data:\n  ' + '\n  '.join(missing))


if __name__ == '__main__':
    main()
