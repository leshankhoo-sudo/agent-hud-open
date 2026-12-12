#!/usr/bin/env python3
"""Kyoto City Bus timetable (ODPT GTFS-JP) -> public/data/bus/timetable.json: summary figures only.

Source: Public Transportation Open Data Center (ODPT), dataset "京都市営バス / Kyoto City Bus", provided by the
Kyoto Municipal Transportation Bureau under the Public Transportation Open Data Basic License. The licence
(art. 8.4) forbids republishing the timetable itself or anything from which most of it can be restored, so the
GTFS file stays in data/odpt/ (not in git) and only these figures leave this script:

  per route pattern  the stops in order, the median minutes from the first stop to each (weekday trips, or the
                     weekend's for weekend-only routes), and how many trips run it on a weekday, Saturday, Sunday
  per stop, route    weekday / Saturday / Sunday trip counts, the first and last weekday departure, and the
  and next stop      median minutes between weekday departures from 10:00 to 16:00 (key 'route|next stop': the
                     next stop says which way the bus goes)
  Counted on one ordinary Wednesday, Saturday and Sunday (no calendar_dates entry), named in source.sample_days.

No departure time other than the first and last is kept, so the timetable cannot be rebuilt from them.

Matching to the atlas's bus data (public/data/bus/index.json, README 6a):
  stops   GTFS stop_id is a 3-digit stop number plus a pole number: '034210' is stop 034 = atlas key 'bs034'
          (all 707 atlas stops match by name; checked here, the script stops if a name differs)
  routes  by route number: GTFS route_short_name without "市バス", in NFKC ('市バス１' -> '1'). Named variants that
          are a different run of the same number ('上終町3', '八条口71') are kept apart, not added to the plain number.

Usage
  python scripts/prepare_bus_timetable.py data/odpt/Kyoto_City_Bus_GTFS_YYYYMMDD.zip [--obtained ISO-time]
  python scripts/prepare_bus_timetable.py --download     needs ODPT_CONSUMER_KEY (never printed or written out);
                                                         fetches the newest file listed in the ODPT catalogue, and
                                                         does nothing when the atlas already has that file
                                                         (the weekly GitHub job runs this)
"""
import collections
import csv
import datetime as dt
import io
import json
import os
import re
import statistics
import sys
import unicodedata
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'data', 'bus', 'timetable.json')
CACHE = os.path.join(ROOT, 'data', 'odpt')
DATASET = 'https://ckan.odpt.org/dataset/kyoto_municipal_transportation_kyoto_city_bus_gtfs'
FILE = 'https://api.odpt.org/api/v4/files/odpt/KyotoMunicipalTransportation/Kyoto_City_Bus_GTFS.zip?date={date}'
UA = 'kyoto-atlas-route-check/1.0'
JST = dt.timezone(dt.timedelta(hours=9))
# atlas route numbers that the operator's GTFS names differently (same buses, different label)
ALIAS = {'観光特急EX100': 'EX100', '観光特急EX101': 'EX101', '20(菱川→淀)': '20', '20(南横大路→淀)': '20'}


def newest_date():
    """the date of the newest Kyoto City Bus file in the ODPT catalogue (its resource names end in -YYYYMMDD)"""
    req = urllib.request.Request(DATASET, headers={'User-Agent': UA})
    html = urllib.request.urlopen(req, timeout=60).read().decode('utf-8', 'replace')
    dates = re.findall(r'Kyoto_City_Bus_GTFS\.zip\?date=(\d{8})', html) or re.findall(r'京都市営バス-(\d{8})', html)
    if not dates:
        raise SystemExit('no file date found on the ODPT catalogue page')
    return max(dates)


def download(date):
    key = os.environ.get('ODPT_CONSUMER_KEY')
    if not key:
        raise SystemExit('ODPT_CONSUMER_KEY is not set')
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, f'Kyoto_City_Bus_GTFS_{date}.zip')
    req = urllib.request.Request(FILE.format(date=date) + '&acl:consumerKey=' + key, headers={'User-Agent': UA})
    try:
        body = urllib.request.urlopen(req, timeout=180).read()
    except urllib.error.HTTPError as e:      # the message never contains the key: only the status is shown
        raise SystemExit(f'ODPT refused the download: HTTP {e.code}') from None
    open(path, 'wb').write(body)
    return path


def mins(t):
    h, m, s = (int(x) for x in t.split(':'))
    return h * 60 + m + s / 60


def hhmm(m):
    m = round(m)
    return f'{m // 60:02d}:{m % 60:02d}'          # past midnight stays 24:xx, as in the timetable


def build(path, obtained):
    z = zipfile.ZipFile(path)
    rows = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), encoding='utf-8-sig'))
    atlas = json.load(open(os.path.join(ROOT, 'public', 'data', 'bus', 'index.json'), encoding='utf-8'))
    feed = next(rows('feed_info.txt'))
    norm = lambda s: unicodedata.normalize('NFKC', s or '').replace(' ', '').replace('　', '')

    # stops: GTFS pole -> atlas stop key, with the names checked
    stop_key, unmatched = {}, []
    for s in rows('stops.txt'):
        k = 'bs' + s['stop_id'][:3]
        a = atlas['stops'].get(k)
        if not a:
            unmatched.append(s['stop_name'])
            continue
        if norm(a['ja']) != norm(s['stop_name']):
            raise SystemExit(f'stop {s["stop_id"]} is {s["stop_name"]} in the timetable but {a["ja"]} in the atlas')
        stop_key[s['stop_id']] = k

    # routes: by number
    by_number = {r['number']: r['key'] for r in atlas['routes']}
    route_key, extra = {}, collections.Counter()
    for r in rows('routes.txt'):
        n = unicodedata.normalize('NFKC', r['route_short_name']).replace('市バス', '').strip()
        n = ALIAS.get(n, n)
        if n in by_number:
            route_key[r['route_id']] = by_number[n]
        else:
            extra[n or r['route_id']] += 1

    # One ordinary day of each kind: the first Wednesday, Saturday and Sunday in the feed's dates with no entry in
    # calendar_dates (no holiday, no school-term or special service change). A trip counts on a day when its service
    # runs that day. Several services run on the same days (different depots), so trips are never merged by service.
    cal = list(rows('calendar.txt'))
    exc = collections.defaultdict(dict)
    for r in rows('calendar_dates.txt'):
        exc[r['date']][r['service_id']] = r['exception_type']
    ymd = lambda s: dt.datetime.strptime(s, '%Y%m%d').date()
    sample, d = {}, ymd(feed['feed_start_date'])
    while d <= ymd(feed['feed_end_date']) and len(sample) < 3:
        kind = {2: 'wd', 5: 'sa', 6: 'su'}.get(d.weekday())
        if kind and kind not in sample and d.strftime('%Y%m%d') not in exc:
            sample[kind] = d.strftime('%Y%m%d')
        d += dt.timedelta(days=1)
    WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

    def running(s):
        col = WEEK[ymd(s).weekday()]
        on = {c['service_id'] for c in cal if c[col] == '1' and c['start_date'] <= s <= c['end_date']}
        for sid, e in exc.get(s, {}).items():
            (on.add if e == '1' else on.discard)(sid)
        return on
    runs = {k: running(s) for k, s in sample.items()}

    trips = {}
    for t in rows('trips.txt'):
        kinds = [k for k, on in runs.items() if t['service_id'] in on]
        if t['route_id'] in route_key and kinds:
            trips[t['trip_id']] = (route_key[t['route_id']], kinds)
    calls = collections.defaultdict(list)
    for st in rows('stop_times.txt'):
        if st['trip_id'] in trips:
            calls[st['trip_id']].append((int(st['stop_sequence']), st['stop_id'], mins(st['departure_time'] or st['arrival_time']),
                                         mins(st['arrival_time'] or st['departure_time']), st['pickup_type'] != '1'))

    # (route, stop keys in order) -> minutes from the first stop, per trip and day kind
    patterns = collections.defaultdict(lambda: {'wd': [], 'sa': [], 'su': []})
    # (stop, route, next stop) -> weekday departure times and Saturday / Sunday counts. The next stop says which way the
    # bus goes: a loop route's two directions end at the same stop, so the terminal alone would mix them.
    at_stop = collections.defaultdict(lambda: {'wd': [], 'sa': 0, 'su': 0})
    for tid, cs in calls.items():
        route, kinds = trips[tid]
        cs.sort()
        cs = [(stop_key.get(sid), dep, arr, up) for _, sid, dep, arr, up in cs]
        cs = [c for c in cs if c[0]]
        if len(cs) < 2:
            continue
        for i, (k, dep, arr, up) in enumerate(cs[:-1]):
            if not up:
                continue
            a = at_stop[(k, route, cs[i + 1][0])]
            for kd in kinds:
                if kd == 'wd':
                    a['wd'].append(dep)
                else:
                    a[kd] += 1
        t0 = cs[0][1]
        offs = [round((c[2] if i else c[1]) - t0, 2) for i, c in enumerate(cs)]
        for kd in kinds:
            patterns[(route, tuple(c[0] for c in cs))][kd].append(offs)

    out_routes = collections.defaultdict(list)
    for (route, keys), by in patterns.items():
        offs = by['wd'] or by['sa'] or by['su']          # ride minutes from weekday trips, else the weekend's
        med = [round(statistics.median(col)) for col in zip(*offs)]
        out_routes[route].append({'wd': len(by['wd']), 'sa': len(by['sa']), 'su': len(by['su']), 'stops': list(keys), 'min': med})
    for v in out_routes.values():
        v.sort(key=lambda p: -(p['wd'] or p['sa'] or p['su']))

    out_stops = collections.defaultdict(dict)
    for (k, route, nxt), a in at_stop.items():
        wd = sorted(a['wd'])
        mid = [t for t in wd if 600 <= t <= 960]
        gaps = [b - x for x, b in zip(mid, mid[1:])]
        out_stops[k][f'{route}|{nxt}'] = {
            'wd': len(wd), 'sa': a['sa'], 'su': a['su'],
            'first': hhmm(wd[0]) if wd else None, 'last': hhmm(wd[-1]) if wd else None,
            'every': round(statistics.median(gaps)) if len(gaps) >= 2 else None,
        }

    return {
        'source': {
            'name': 'Public Transportation Open Data Center (ODPT)',
            'dataset': '京都市営バス / Kyoto City Bus (GTFS-JP)', 'dataset_url': DATASET,
            'provider': feed['feed_publisher_name'] + ' (Kyoto Municipal Transportation Bureau)',
            'licence': 'Public Transportation Open Data Basic License', 'licence_url': 'https://developer.odpt.org/terms/data_basic_license.html',
            'version': feed['feed_version'], 'valid_from': feed['feed_start_date'], 'valid_to': feed['feed_end_date'],
            'obtained': obtained,
            'sample_days': sample,
            'note': 'Summary figures only (median ride minutes, trips per day, first and last weekday departure, the typical gap '
                    'between 10:00 and 16:00), counted on one ordinary Wednesday, Saturday and Sunday of the timetable '
                    '(sample_days). Holidays and special days differ. Accuracy and completeness are not guaranteed.',
        },
        'unmatched': {'stops': sorted(set(unmatched)), 'routes': dict(sorted(extra.items()))},
        'routes': dict(sorted(out_routes.items())),
        'stops': dict(sorted(out_stops.items())),
    }


if __name__ == '__main__':
    args = sys.argv[1:]
    obtained = None
    if '--obtained' in args:
        i = args.index('--obtained'); obtained = args[i + 1]; del args[i:i + 2]
    if '--download' in args:
        date = newest_date()
        old = json.load(open(OUT, encoding='utf-8'))['source'] if os.path.exists(OUT) else {}
        print(f'newest ODPT file: {date}; in the atlas: {old.get("file_date")} ({old.get("version")})')
        if old.get('file_date') == date and '--force' not in args:
            print('no new version: nothing to do')
            sys.exit(0)
        path = download(date)
        obtained = dt.datetime.now(JST).isoformat(timespec='minutes')
    else:
        path = args[0]
        obtained = obtained or dt.datetime.fromtimestamp(os.path.getmtime(path), JST).isoformat(timespec='minutes')
    res = build(path, obtained)
    m = re.search(r'(\d{8})\.zip$', path)
    res['source']['file_date'] = m and m.group(1)          # the catalogue date of the file, to see when a newer one is out
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(res, f, ensure_ascii=False, separators=(',', ':'))
    s = res['source']
    print(f"{os.path.relpath(OUT, ROOT)}: {os.path.getsize(OUT) / 1e3:.0f} kB, version {s['version']} ({s['valid_from']}-{s['valid_to']}), "
          f"obtained {s['obtained']}; {len(res['routes'])} routes, {sum(len(v) for v in res['routes'].values())} patterns, "
          f"{len(res['stops'])} stops; not matched: {len(res['unmatched']['stops'])} stops, {len(res['unmatched']['routes'])} route names")
