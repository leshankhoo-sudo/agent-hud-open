#!/usr/bin/env python3
"""Kyoto City Bus routes, stops, lines, fares and service days from the operator's timetable file (ODPT GTFS-JP)
-> public/data/bus/index.json, bus/variants/<id>.json, bus/fares.json. README 7zg.

The operator's data decides: which routes exist, every way each route runs (one "variant" per distinct stop
sequence), the stop order, stop names in Japanese and English, where each stop pole is, the line each bus follows,
the fares and which days each route runs. The atlas's earlier bus package (data/raw/bus_package: the city's route
index pages and fare guide, OpenStreetMap lines) is kept only for what the timetable does not have: the link to the
city's page for each route, the route description (via), the child fares and the links from stops to the map's
stop points. What changed against the earlier data is written to data/audit/bus_odpt_changes.json.

Licence (Public Transportation Open Data Basic License, art. 8.4): nothing is copied as it is. Stops are merged from
poles to stops, lines are simplified, fares are given per pair of atlas stops, and the timetable itself (the times)
is not in any of these files.

Usage: python scripts/prepare_bus_odpt.py [data/odpt/Kyoto_City_Bus_GTFS_YYYYMMDD.zip]
"""
import collections
import datetime as dt
import difflib
import json
import math
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from odpt_bus import Feed, newest_zip, nfkc, ROOT  # noqa: E402

RAW = os.path.join(ROOT, 'data', 'raw', 'bus_package')
OUT = os.path.join(ROOT, 'public', 'data', 'bus')
AUDIT = os.path.join(ROOT, 'data', 'audit', 'bus_odpt_changes.json')
AUDIT_MD = os.path.join(ROOT, 'data', 'audit', 'bus_odpt_changes.md')     # the same, for people (Chinese, like the README)
DATASET = 'https://ckan.odpt.org/dataset/kyoto_municipal_transportation_kyoto_city_bus_gtfs'
FARE_GUIDE = 'https://www2.city.kyoto.lg.jp/kotsu/webguide/en/fare/fare_bus.html'
# "The child fare is half of the adult fare (Round Up to 10 Yen)." (Kyoto City Bus fare guide, read 2026-12-12)
child_of = lambda adult: -(-adult // 20) * 10
OFFSET_REVIEW_M = 60      # a stop this far from its line is flagged for review
SIMPLIFY_M = 4            # line points closer than this to the straight line between their neighbours are dropped
J = lambda n: json.load(open(os.path.join(RAW, n), encoding='utf-8'))
# the atlas's bus data before this script (city route index + OpenStreetMap, commit 51bb643): what is kept from it
# (route keys, descriptions, links, map stop points) and what the change list compares with, so a rerun gives the same
BEFORE = '51bb643'


def before_index():
    """the earlier bus data from git, and where it came from. Without that commit (a shallow checkout, as in the weekly
    GitHub job) the bus data now in the atlas is used, and the change list says what a new timetable file changed
    (data/audit/bus_odpt_update.*), leaving the list against the earlier data as it is."""
    global AUDIT, AUDIT_MD
    r = subprocess.run(['git', 'show', f'{BEFORE}:./public/data/bus/index.json'], cwd=ROOT, capture_output=True)
    if not r.returncode:
        return json.loads(r.stdout.decode('utf-8')), f'以前的资料（市交通局路线一览 + OpenStreetMap，提交 {BEFORE}）'
    AUDIT, AUDIT_MD = AUDIT.replace('_changes', '_update'), AUDIT_MD.replace('_changes', '_update')
    cur = json.load(open(os.path.join(OUT, 'index.json'), encoding='utf-8'))
    return cur, f"上一次的资料（{cur['sources'].get('version', '')}，{cur['generated'][:10]} 生成）"


def metres(a, b):
    kx = 111320 * math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 110574)


def simplify(pts, tol):
    """Douglas-Peucker in metres; keeps the first and last point"""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        a, b = pts[i], pts[j]
        best, idx = 0, None
        for k in range(i + 1, j):
            d = seg_dist(pts[k], a, b)[0]
            if d > best:
                best, idx = d, k
        if idx is not None and best > tol:
            keep[idx] = True
            stack += [(i, idx), (idx, j)]
    return [p for p, k in zip(pts, keep) if k]


def seg_dist(p, a, b):
    """distance in metres from p to segment ab, and the fraction t along it"""
    kx = 111320 * math.cos(math.radians(p[1]))
    ax, ay, bx, by, px, py = a[0] * kx, a[1] * 110574, b[0] * kx, b[1] * 110574, p[0] * kx, p[1] * 110574
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t


def place_on_line(line, pts):
    """progress (0..1) and offset in metres of each stop along the line, moving forward only (a loop passes the same
    place twice: each stop is placed after the one before it)"""
    cum = [0]
    for a, b in zip(line, line[1:]):
        cum.append(cum[-1] + metres(a, b))
    total = cum[-1] or 1
    out, start = [], 0
    for p in pts:
        best = None
        for i in range(start, len(line) - 1):
            d, t = seg_dist(p, line[i], line[i + 1])
            pos = cum[i] + t * (cum[i + 1] - cum[i])
            if best is None or d < best[0] - 1e-9:
                best = (d, pos, i)
            if best[0] < 15 and d > best[0] + 400:      # past the closest pass: stop looking further along
                break
        if best is None:
            best = (metres(p, line[-1]), cum[-1], len(line) - 2)
        out.append((round(best[1] / total, 6), round(best[0], 1)))
        start = best[2]
    return out, round(total)


def main(path):
    feed = Feed(path)
    info = feed.info
    obtained = dt.datetime.fromtimestamp(os.path.getmtime(path), dt.timezone(dt.timedelta(hours=9))).isoformat(timespec='minutes')   # Japan time
    ymd = lambda d: f'{d[:4]}-{d[4:6]}-{d[6:]}'
    old, old_label = before_index()
    pkg_routes, pkg_fares, cross = J('bus_routes.json'), J('bus_fares.json'), J('bus_stop_crosswalk.json')

    # ---- stops: poles merged to stops by stop number (first three digits), names and English from the operator
    poles = {s['stop_id']: s for s in feed.rows('stops.txt') if s['location_type'] in ('', '0')}
    en_by_pole = {}
    for t in feed.rows('translations.txt'):
        if t['table_name'] == 'stops' and t['field_name'] == 'stop_name' and t['language'] == 'en' and t['record_id']:
            en_by_pole[t['record_id']] = t['translation'].strip()
    stop_ja, stop_en = {}, {}
    for sid, s in poles.items():
        k = 'bs' + sid[:3]
        stop_ja.setdefault(k, collections.Counter())[s['stop_name']] += 1
        if sid in en_by_pole:
            stop_en.setdefault(k, collections.Counter())[en_by_pole[sid]] += 1
    xy = {sid: [round(float(s['stop_lon']), 6), round(float(s['stop_lat']), 6)] for sid, s in poles.items()}

    # ---- trips: stop sequence (poles), shape, route number, days
    svc = feed.service_dates()
    all_days = feed.dates()
    sample = feed.sample_days()
    holidays = feed.holidays()
    trips = {t['trip_id']: t for t in feed.rows('trips.txt')}
    patterns = collections.OrderedDict()      # (number, stop keys) -> info
    # one run = one bus on one route from end to end: one timetable trip, or two that the same bus runs on without
    # a change (odpt_bus.Feed.runs: route 3 from 松尾橋 on through 京都外大前 to 上終町)
    for number, tids, cs in feed.runs():
        t = trips[tids[0]]
        keys = tuple('bs' + c[0][:3] for c in cs)
        p = patterns.setdefault((number, keys), {'number': number, 'keys': keys, 'trips': 0, 'route_ids': collections.Counter(), 'shapes': collections.Counter(),
                                                 'poles': collections.Counter(), 'days': set(), 'heads': collections.Counter(), 'sample': collections.Counter(),
                                                 'on': [0] * len(keys), 'off': [0] * len(keys)})
        p['trips'] += 1
        for i, c in enumerate(cs):                     # pickup_type / drop_off_type 1: no boarding / no getting off here
            p['on'][i] += c[3]
            p['off'][i] += c[4]
        for tid in tids:
            p['route_ids'][trips[tid]['route_id']] += 1
        p['shapes'][tuple(trips[tid]['shape_id'] for tid in tids)] += 1
        p['poles'][tuple(c[0] for c in cs)] += 1
        p['heads'][t['trip_headsign']] += 1
        days = svc.get(t['service_id'], set())
        p['days'] |= days
        for kind, d in sample.items():
            if d in days:
                p['sample'][kind] += 1

    shapes = collections.defaultdict(list)
    for r in feed.rows('shapes.txt'):
        shapes[r['shape_id']].append((int(r['shape_pt_sequence']), float(r['shape_pt_lon']), float(r['shape_pt_lat'])))
    for k in shapes:
        shapes[k] = [[x, y] for _, x, y in sorted(shapes[k])]

    # ---- routes: the atlas's catalogue entry for each number, or a new entry from the timetable
    old_by_number = {r['number']: r for r in old['routes']}
    pkg_by_key = pkg_routes
    numbers = []
    for p in patterns.values():
        if p['number'] not in numbers:
            numbers.append(p['number'])

    wk = lambda d: dt.datetime.strptime(d, '%Y%m%d').weekday()
    weekdays = {d for d in all_days if wk(d) < 5 and d not in holidays}
    weekend = set(all_days) - weekdays
    MON = ' Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
    fmt = lambda d: f'{int(d[6:])} {MON[int(d[4:6])]}'

    def listing(ds):
        """dates as '25 Dec, 29 Dec–3 Jan': runs of days in a row are joined"""
        ds, runs = sorted(ds), []
        for d in ds:
            if runs and (dt.datetime.strptime(d, '%Y%m%d') - dt.datetime.strptime(runs[-1][-1], '%Y%m%d')).days == 1:
                runs[-1].append(d)
            else:
                runs.append([d])
        return ', '.join(fmt(r[0]) if len(r) == 1 else f'{fmt(r[0])}–{fmt(r[-1])}' for r in runs)

    def days_text(days):
        """which days, in words, from the dates in this timetable's period it runs on"""
        if not days:
            return 'on no day of this timetable'
        for base, label in ((set(all_days), 'every day'), (weekdays, 'on weekdays (not holidays)'), (weekend, 'on Saturdays, Sundays and holidays')):
            if days <= base and len(base - days) <= 8:
                return label + (f' except {listing(base - days)}' if base - days else '')
        if len(days) <= 8:
            return 'only on ' + listing(days)
        for base, label in ((weekdays, 'weekdays'), (weekend, 'Saturdays, Sundays and holidays')):
            if days <= base:
                return f'on {len(days)} of the {len(base)} {label} of this timetable ({fmt(min(days))} to {fmt(max(days))})'
        return f'on {len(days)} of the {len(all_days)} days of this timetable ({fmt(min(days))} to {fmt(max(days))})'

    fare_price = {f['fare_id']: int(f['price']) for f in feed.rows('fare_attributes.txt')}
    flat = collections.defaultdict(set)
    pair = collections.defaultdict(dict)       # route_id -> (origin pole, destination pole) -> price
    for f in feed.rows('fare_rules.txt'):
        if f['origin_id'] or f['destination_id']:
            pair[f['route_id']][(f['origin_id'], f['destination_id'])] = fare_price[f['fare_id']]
        else:
            flat[f['route_id']].add(fare_price[f['fare_id']])

    routes, variants_out, pair_fares, changes = [], {}, {}, {'removed_routes': [], 'added_routes': [], 'routes': {}, 'stops': {}, 'fares': {}}
    pole_zone = {sid: s['zone_id'] or sid for sid, s in poles.items()}
    for number in numbers:
        pats = [p for p in patterns.values() if p['number'] == number]
        pats.sort(key=lambda p: (-p['trips'], p['keys']))
        prev = old_by_number.get(number)
        route_ids = sorted({r for p in pats for r in p['route_ids']})
        main_rid = max(route_ids, key=lambda r: sum(p['route_ids'][r] for p in pats))
        rinfo = feed.route(main_rid)
        if prev:
            key = prev['key']
        else:
            key = 'odpt' + main_rid
            changes['added_routes'].append({'number': number, 'key': key, 'official_name': nfkc(rinfo['route_long_name']), 'trips': sum(p['trips'] for p in pats)})
        pk = pkg_by_key.get(key, {})
        # fares: flat when every rule gives one price, else per pair of stops
        prices = set()
        pairs = {}
        for rid in route_ids:
            prices |= flat[rid]
            for (o, d), pr in pair[rid].items():
                prices.add(pr)
                ko, kd = 'bs' + o[:3], 'bs' + d[:3]
                if ko != kd:
                    pairs.setdefault((ko, kd), set()).add(pr)
        pf = pkg_fares.get(key, {})
        if len(prices) == 1:
            adult = prices.pop()
            fare = {'type': 'sightseeing_express_flat' if number.startswith('EX') else 'standard_flat' if adult == 230 else 'flat', 'adult': adult, 'child': child_of(adult),
                    'checked_on': ymd(info['feed_start_date']), 'sources': [DATASET, FARE_GUIDE],
                    'chart_url': None, 'chart_page': None, 'planner_url': None}
        elif prices:
            # a stop pair with two prices (poles of one stop in different fare zones) keeps the higher one: the
            # most a rider can be asked; such pairs are counted in the audit file
            split = sum(1 for v in pairs.values() if len(v) > 1)
            pair_fares[key] = {f'{a}>{b}': max(v) for (a, b), v in sorted(pairs.items())}
            fare = {'type': 'stop_pair', 'adult': None, 'child': None, 'min': min(prices), 'max': max(prices), 'checked_on': ymd(info['feed_start_date']),
                    'sources': [DATASET, FARE_GUIDE], 'chart_url': pf.get('official_fare_chart_url'), 'chart_page': pf.get('official_fare_chart_page'),
                    'planner_url': pf.get('trip_fare_lookup_url')}
            if split:
                changes['fares'].setdefault(number, {})['stop_pairs_with_two_prices'] = split
        else:
            fare = prev['fare'] if prev else None
        if prev and prev.get('fare') and fare and (prev['fare'].get('type'), prev['fare'].get('adult')) != (fare['type'], fare['adult']):
            changes['fares'].setdefault(number, {})['was'] = {'type': prev['fare'].get('type'), 'adult': prev['fare'].get('adult')}
            changes['fares'][number]['now'] = {'type': fare['type'], 'adult': fare['adult']}

        vs = []
        for i, p in enumerate(pats, 1):
            vid = f'{key[3:] if key.startswith("kto") else main_rid}-{i}'
            pole_seq = p['poles'].most_common(1)[0][0]
            # one call per stop: a bus that waits at a terminal is listed twice at the same pole in the timetable
            # (get off only, then get on only); those two calls are one stop here, where you can do both
            merged = []
            for sid, k, on, off in zip(pole_seq, p['keys'], p['on'], p['off']):
                if merged and merged[-1][0] == sid:
                    merged[-1][2] |= bool(on); merged[-1][3] |= bool(off)
                else:
                    merged.append([sid, k, bool(on), bool(off)])
            pole_seq = [m[0] for m in merged]
            shape = [pt for sid in p['shapes'].most_common(1)[0][0] for pt in shapes.get(sid, [])]   # a joined run: its trips' shapes in turn
            line = simplify(shape, SIMPLIFY_M) if len(shape) >= 2 else [xy[s] for s in pole_seq]
            from_shape = len(shape) >= 2
            pts = [xy[s] for s in pole_seq]
            placed, length = place_on_line(line, pts)
            stops = []
            for seq, ((sid, k, on, alight), (prog, off)) in enumerate(zip(merged, placed), 1):
                stops.append({'seq': seq, 'key': k, 'ja': poles[sid]['stop_name'], 'en': en_by_pole.get(sid, ''), 'xy': xy[sid], 'p': prog, 'off': off,
                              'pole': poles[sid].get('platform_code') or '', 'review': off > OFFSET_REVIEW_M,
                              **({} if on else {'no_on': True}), **({} if alight else {'no_off': True})})
            flags = [f"stop far from the line: #{s['seq']} {s['ja']} {s['off']:.0f} m" for s in stops if s['review']]
            if not from_shape:
                flags.append('no line in the timetable file: drawn from stop to stop')
            xs = [c[0] for c in line] + [s['xy'][0] for s in stops]
            ys = [c[1] for c in line] + [s['xy'][1] for s in stops]
            o, t = stops[0], stops[-1]
            mid = stops[len(stops) // 3]
            days = days_text(p['days'])
            v = {'id': vid, 'route_key': key, 'route_number': number, 'origin_ja': o['ja'], 'terminal_ja': t['ja'],
                 'name_ja': f"{number} {o['ja']}→{t['ja']}", 'length_m': length, 'source': 'ODPT GTFS ' + info['feed_version'],
                 'official_stop_listing_url': pk.get('official_route_url') or (prev or {}).get('url') or nfkc(rinfo.get('route_url')) or None,
                 'official_order_checked': True, 'bbox': [min(xs), min(ys), max(xs), max(ys)], 'review': flags, 'line': [[round(x, 6), round(y, 6)] for x, y in line],
                 'stops': stops, 'days': days, 'headsign': p['heads'].most_common(1)[0][0]}
            variants_out[vid] = v
            vs.append({'id': vid, 'origin_ja': o['ja'], 'origin_en': o['en'], 'terminal_ja': t['ja'], 'terminal_en': t['en'], 'via_ja': mid['ja'], 'via_en': mid['en'],
                       'loop': o['key'] == t['key'], 'stops': len(stops), 'length_m': length, 'official_order_checked': True, 'review': len(flags),
                       'order': [s['key'] for s in stops], 'no_on': [i for i, s in enumerate(stops) if s.get('no_on')],
                       'no_off': [i for i, s in enumerate(stops) if s.get('no_off')], 'trips': {'wd': p['sample']['wd'], 'sa': p['sample']['sa'], 'su': p['sample']['su']}, 'days': days,
                       'headsign': v['headsign']})
        route_days = set().union(*(p['days'] for p in pats))
        via = (prev or {}).get('via_ja') or pk.get('main_via_ja') or '～'.join(dict.fromkeys([pats[0]['keys'] and stop_ja['bs' + pats[0]['keys'][0][2:]].most_common(1)[0][0]] + [s for s in pats[0]['heads'].most_common(1)[0][0].split('・') if s]))
        routes.append({'key': key, 'number': number, 'official_name': nfkc(rinfo['route_long_name']), 'odpt_routes': route_ids,
                       'via_ja': via, 'fare_class_ja': (prev or {}).get('fare_class_ja') or '', 'url': (prev or {}).get('url') or pk.get('official_route_url') or nfkc(rinfo.get('route_url')) or None,
                       'stop_keys': sorted({k for p in pats for k in p['keys']}), 'fare': fare, 'days': days_text(route_days),
                       'variants': sorted(vs, key=lambda v: (-(v['trips']['wd'] + v['trips']['sa'] + v['trips']['su']), v['origin_ja'], v['terminal_ja']))})
        if prev:
            changes['routes'][number] = {'variants_before': len(prev['variants']), 'variants_now': len(vs),
                                         'stops_added': sorted({k for p in pats for k in p['keys']} - set(prev.get('stop_keys') or []) - {k for v in prev['variants'] for k in v['order']}),
                                         'stops_removed': sorted((set(prev.get('stop_keys') or []) | {k for v in prev['variants'] for k in v['order']}) - {k for p in pats for k in p['keys']})}
    for r in old['routes']:
        if r['number'] not in numbers:
            changes['removed_routes'].append({'number': r['number'], 'key': r['key'], 'why': 'no bus with this route number in the operator\'s timetable ' + info['feed_version']})

    def numkey(r):
        n = r['number']
        d = ''.join(ch for ch in n if ch.isdigit())
        return (0 if n.isdigit() else 1 if d else 2, int(d) if d else 0, n)
    routes.sort(key=numkey)

    # ---- stops: every stop a bus calls at; English from the operator's translations; links to the map's stop points kept
    used = {k for r in routes for k in r['stop_keys']}
    stop_routes = collections.defaultdict(list)
    for r in routes:
        for k in r['stop_keys']:
            stop_routes[k].append(r['key'])
    stops = {}
    for k in sorted(used):
        prev = old['stops'].get(k, {})
        ja = stop_ja[k].most_common(1)[0][0]
        en = stop_en.get(k, collections.Counter()).most_common(1)[0][0] if k in stop_en else prev.get('en', '')
        ps = [xy[sid] for sid in poles if sid[:3] == k[2:]]
        mid = [round(sum(p[0] for p in ps) / len(ps), 5), round(sum(p[1] for p in ps) / len(ps), 5)]
        stops[k] = {'ja': ja, 'en': en, 'xy': mid, 'points': prev.get('points', []), 'match': prev.get('match'), 'routes': stop_routes[k]}
        if not prev:
            changes['stops'].setdefault('added', []).append({'key': k, 'ja': ja, 'en': en})
        else:
            if nfkc(prev['ja']) != nfkc(ja):
                changes['stops'].setdefault('renamed', []).append({'key': k, 'was': prev['ja'], 'now': ja})
            if prev.get('en') != en:
                changes['stops'].setdefault('english', []).append({'key': k, 'ja': ja, 'was': prev.get('en'), 'now': en})
    for k, s in old['stops'].items():
        if k not in used:
            changes['stops'].setdefault('removed', []).append({'key': k, 'ja': s['ja'], 'why': 'no bus calls here in the operator\'s timetable'})
    point_stops = collections.defaultdict(list)
    for k, s in stops.items():
        for pid in s['points']:
            point_stops[pid].append(k)

    f = lambda d: f'{d[:4]}-{d[4:6]}-{d[6:]}'
    index = {
        'generated': time.strftime('%Y-%m-%dT%H:%M:%S%z'),
        'operator': 'Kyoto Municipal Transportation Bureau (Kyoto City Bus) only',
        'sources': {
            'timetable': f"Routes, stop order, stops, stop positions, lines, fares and service days: Kyoto City Bus timetable file (GTFS-JP) {info['feed_version']}, "
                         f"valid {f(info['feed_start_date'])} to {f(info['feed_end_date'])}, from the Public Transportation Open Data Center (ODPT), obtained {obtained[:10]}.",
            'catalogue': 'Route descriptions and links to the route pages: Kyoto City Bus official route index, checked 2026-11-12.',
            'fares': "Fares: the timetable file's fare rules (adult). Child fare: half the adult fare rounded up to 10 yen, as the Kyoto City Bus fare guide states.",
            'dataset_url': DATASET, 'version': info['feed_version'], 'valid_from': info['feed_start_date'], 'valid_to': info['feed_end_date'], 'obtained': obtained,
        },
        'days': {'holidays': holidays, 'note': 'On these weekdays the Sunday and holiday timetable runs.', 'period': [info['feed_start_date'], info['feed_end_date']]},
        'coverage': {'routes': len(routes), 'routes_with_animation': sum(1 for r in routes if r['variants']), 'variants': sum(len(r['variants']) for r in routes),
                     'stop_occurrences': sum(len(v['stops']) for v in variants_out.values()), 'route_numbers_without_animation': [],
                     'official_order_checked': [r['number'] for r in routes], 'stop_pair_fare_routes': sorted(pair_fares)},
        'review': [{'variant_id': v['id'], 'route_number': v['route_number'], 'direction': f"{v['origin_ja']} → {v['terminal_ja']}", 'issue': fl}
                   for v in variants_out.values() for fl in v['review']],
        'routes': routes, 'stops': stops, 'point_stops': dict(point_stops),
    }
    vdir = os.path.join(OUT, 'variants')
    for fn in os.listdir(vdir):
        os.remove(os.path.join(vdir, fn))
    _variants_cache[:] = variants_out.values()
    for vid, v in variants_out.items():
        json.dump(v, open(os.path.join(vdir, f'{vid}.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'source': index['sources']['timetable'], 'note': 'Adult fare per pair of stops (board>alight) for the routes whose fare depends on the stops. '
               'Where the poles of one stop are in different fare zones the higher fare is given.', 'routes': pair_fares},
              open(os.path.join(OUT, 'fares.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    changes['order'] = compare_order(old, routes, stops)
    os.makedirs(os.path.dirname(AUDIT), exist_ok=True)
    json.dump(changes, open(AUDIT, 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    write_change_list(changes, old, index, info, holidays, old_label)
    size = lambda p: os.path.getsize(p) / 1e3
    print(f"{len(routes)} routes ({len(changes['added_routes'])} added, {len(changes['removed_routes'])} removed), {index['coverage']['variants']} variants, "
          f"{len(stops)} stops ({len(changes['stops'].get('added', []))} added, {len(changes['stops'].get('removed', []))} removed, "
          f"{len(changes['stops'].get('english', []))} English changed); {len(pair_fares)} stop-pair fare routes; review flags {len(index['review'])}")
    print(f"index {size(os.path.join(OUT, 'index.json')):.0f} kB, variants {sum(size(os.path.join(vdir, x)) for x in os.listdir(vdir)) / 1e3:.2f} MB, "
          f"fares {size(os.path.join(OUT, 'fares.json')):.0f} kB; holidays {', '.join(holidays)}")


def compare_order(old, routes, stops):
    """each direction the atlas had before, against the most similar way the same route runs now"""
    now = {r['number']: r for r in routes}
    name = lambda k: (stops.get(k) or old['stops'].get(k) or {}).get('ja', k)
    out = []
    for r in old['routes']:
        for v in r['variants']:
            o = v['order']
            row = {'route': r['number'], 'was': f"{v['origin_ja']} → {v['terminal_ja']}", 'stops_before': len(o)}
            if r['number'] not in now:
                out.append({**row, 'result': 'route removed'})
                continue
            # the stretch of a way it runs now from the old first stop to the old last stop (the old direction can be
            # part of a longer way, such as one half of a loop), the most similar one
            best = None
            for nv in now[r['number']]['variants']:
                n = nv['order']
                wins = [n[i:j + 1] for i in range(len(n)) if n[i] == o[0] for j in range(i + 1, len(n)) if n[j] == o[-1]] or [n]
                for w in wins:
                    sc = difflib.SequenceMatcher(None, o, w, autojunk=False).ratio()
                    if best is None or sc > best[0]:
                        best = (sc, nv, w)
            _, nv, w = best
            row.update({'now': f"{nv['origin_ja']} → {nv['terminal_ja']}", 'stops_now': len(nv['order'])})
            if o == w:
                out.append({**row, 'result': 'same' if o == nv['order'] else 'same, within a longer way'})
                continue
            dedupe = lambda xs: [x for i, x in enumerate(xs) if i == 0 or xs[i - 1] != x]
            if dedupe([name(k) for k in o]) == dedupe([name(k) for k in w]):
                # the same stops in the same order by name: one stop called at two of its poles in a row, or a stop name
                # with two stop numbers (地下鉄九条駅前（大石橋）) where the bus uses the other one
                out.append({**row, 'result': 'same, poles'})
                continue
            added = [name(k) for k in w if k not in o]
            dropped = [name(k) for k in o if k not in w]
            twin = sorted(set(added) & set(dropped))          # one name, two stop numbers: the other pole group
            added = [x for x in added if x not in twin]
            dropped = [x for x in dropped if x not in twin]
            i = next(i for i in range(min(len(o), len(w)) + 1) if i == min(len(o), len(w)) or o[i] != w[i])
            j = next(j for j in range(min(len(o), len(w)) + 1) if j == min(len(o), len(w)) - i or o[-1 - j] != w[-1 - j])
            stretch = lambda x: [name(k) for k in x[max(0, i - 1):len(x) - max(0, j - 1)]]
            out.append({**row, 'result': 'stops differ' if added or dropped else 'order differs', 'added': added, 'removed': dropped, 'other_pole': twin,
                        'before': stretch(o), 'after': stretch(w)})
    return out


MON_ZH = {m: i for i, m in enumerate(' Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')) if m}


def days_zh(t):
    """the English day labels in Chinese, for the change list"""
    import re
    for a, b in (('every day except ', '每天，除了 '), ('every day', '每天'), ('on weekdays (not holidays)', '平日（假日除外）'),
                 ('on Saturdays, Sundays and holidays', '星期六、日和假日'), ('only on ', '只在 '), (' except ', '，除了 ')):
        t = t.replace(a, b)
    t = re.sub(r'on (\d+) of the (\d+) days of this timetable', r'这个时刻表 \2 天中的 \1 天', t)
    t = re.sub(r'on (\d+) of the (\d+) weekdays of this timetable', r'这个时刻表 \2 个平日中的 \1 天', t)
    t = re.sub(r'on (\d+) of the (\d+) Saturdays, Sundays and holidays of this timetable', r'这个时刻表 \2 个周末和假日中的 \1 天', t)
    return re.sub(r'(\d+) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)', lambda m: f'{MON_ZH[m.group(2)]}月{m.group(1)}日', t).replace(' to ', ' 到 ')


def write_change_list(c, old, index, info, holidays, old_label):
    """data/audit/bus_odpt_changes.md: what changed in the atlas's Kyoto City Bus data, for people"""
    f = lambda d: f'{d[:4]}-{d[4:6]}-{d[6:]}'
    ov = sum(len(r['variants']) for r in old['routes'])
    L = ['# 京都市巴士资料：改了什么、删了什么、补了什么',
         '',
         f"对照：{old_label} → 现在的资料（交通局自己的时刻表文件 GTFS-JP {info['feed_version']}，"
         f"有效期 {f(info['feed_start_date'])} 到 {f(info['feed_end_date'])}，从 ODPT 公共交通开放数据中心取得）。由 scripts/prepare_bus_odpt.py 生成，重跑结果相同。",
         '',
         '## 总数',
         '',
         f"- 路线：{len(old['routes'])} → {len(index['routes'])}（新增 {len(c['added_routes'])}，删除 {len(c['removed_routes'])}）",
         f"- 走法（方向和不同的停站顺序）：{ov} → {index['coverage']['variants']}；以前有 {len(old['coverage']['route_numbers_without_animation'])} 条路线没有路线图，现在每条都有",
         f"- 车站：{len(old['stops'])} → {len(index['stops'])}（新增 {len(c['stops'].get('added', []))}，删除 {len(c['stops'].get('removed', []))}）",
         f"- 按上下车站算票价的路线：{len(index['coverage']['stop_pair_fare_routes'])} 条，每一对车站都有票价（以前只给官方票价表的链接）",
         '',
         '## 新增的路线',
         '']
    for a in c['added_routes']:
        r = next(x for x in index['routes'] if x['key'] == a['key'])
        L.append(f"- **{a['number']}**（{a['official_name']}）：{r['via_ja']}；{len(r['variants'])} 种走法；运行日：{days_zh(r['days'])}")
    L += ['', '## 删除的路线', '']
    for a in c['removed_routes']:
        L.append(f"- **{a['number']}**：时刻表里没有这个号码的车（市交通局路线一览里它是几条线的合并列表，车本身在快速202・立命館、快速205・立命館、立命館ダイレクト 里）")
    L += ['', '## 每个方向的停站顺序（以前的方向 → 现在最接近的走法）', '']
    same = [o for o in c['order'] if o['result'] == 'same']
    within = [o for o in c['order'] if o['result'] == 'same, within a longer way']
    L.append(f"- 完全一样：{len(same)} 个方向")
    L.append(f"- 站和顺序一样，但现在是更长的一趟车的一段（例如环线的一半）：{len(within)} 个方向（{'、'.join(sorted({o['route'] for o in within}, key=lambda x: (len(x), x)))}）")
    poles = [o for o in c['order'] if o['result'] == 'same, poles']
    L.append(f"- 站名和顺序一样，只是在同一个站停两个站牌（例如京都駅前），或用同名的另一个站号（地下鉄九条駅前（大石橋））：{len(poles)} 个方向（{'、'.join(sorted({o['route'] for o in poles}, key=lambda x: (len(x), x)))}）")
    for o in c['order']:
        if o['result'].startswith('same'):
            continue
        if o['result'] == 'route removed':
            L.append(f"- {o['route']}　{o['was']}：路线已删除")
            continue
        parts = []
        if o.get('other_pole'):
            parts.append('改停同名的另一个站号 ' + '、'.join(o['other_pole']))
        if o['added']:
            parts.append('补上 ' + '、'.join(o['added']))
        if o['removed']:
            parts.append('删掉 ' + '、'.join(o['removed']) + '（车不停这里）')
        if not o['added'] and not o['removed']:
            b, a = o['before'], o['after']
            short = lambda x: ' → '.join(x if len(x) <= 9 else x[:4] + ['…'] + x[-4:])
            parts.append(f"顺序改了：以前 {short(b)}；现在 {short(a)}")
        L.append(f"- {o['route']}　{o['was']}（{o['stops_before']} 站）→ {o['now']}（{o['stops_now']} 站）：{'；'.join(parts)}")
    L += ['', '## 车站', '']
    for a in c['stops'].get('added', []):
        L.append(f"- 新增 {a['ja']}（{a['en']}）")
    for a in c['stops'].get('removed', []):
        L.append(f"- 删除 {a['ja']}：{a['why']}")
    for a in c['stops'].get('renamed', []):
        L.append(f"- 改名 {a['was']} → {a['now']}")
    L.append(f"- 所有车站的位置改用交通局的站牌位置；路线图改用交通局的路线形状（简化到 4 m），每个站离路线最多 {max(s['off'] for v in _variants_cache for s in v['stops']):.0f} m")
    L += ['', '## 英文站名（改用交通局的英文）', '']
    for a in c['stops'].get('english', []):
        L.append(f"- {a['ja']}：{a['was']} → {a['now']}")
    L += ['', '## 票价', '']
    for n, x in c['fares'].items():
        if 'was' in x:
            L.append(f"- {n}：以前写“按站计价”，时刻表的票价规则里每一对站都是 ¥{x['now']['adult']}，所以现在写一票价 ¥{x['now']['adult']}")
    L.append('- 小孩票价：官方票价说明写“大人的一半，十円以下进位”，按这个算（¥230→¥120，¥500→¥250，¥190→¥100）')
    L.append('- 按站计价的路线：“Where to?” 和行程规划会显示那两个站之间的票价')
    L += ['', '## 特别日子', '',
          f"- 这些平日按星期日・假日的班表开：{', '.join(f(d) for d in holidays)}",
          '- 每种走法都写上运行日（例如“只在 1月1日–3日”“每天，1月1日–3日除外”“只在平日”），只在某些日子开的走法收在“Less frequent ways”里',
          '', '## 没有改的', '',
          '- 路线说明（经由）、市交通局的路线页面链接：以前有的照旧；新路线用时刻表的行先（目的地）显示，市交通局没有它们的页面，所以没有链接',
          '- 地图上的车站点和巴士站的连结（按站名）照旧；新车站没有地图上的点，用站牌的位置来找']
    open(AUDIT_MD, 'w', encoding='utf-8', newline='\n').write('\n'.join(L) + '\n')


_variants_cache = []


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else newest_zip())
