"""Reading the Kyoto City Bus timetable file from the Public Transportation Open Data Center (ODPT, GTFS-JP) and
matching it to the atlas's route numbers and stop keys. Used by prepare_bus_odpt.py (routes, stops, lines, fares,
days) and prepare_bus_timetable.py (ride minutes, frequency). README 7zf / 7zg.

The file stays in data/odpt/ (not in git): the licence (art. 8.4) forbids republishing it, or anything from which
the whole or most of it can be restored, in a reusable form.
"""
import collections
import csv
import datetime as dt
import glob
import io
import os
import unicodedata
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
nfkc = lambda s: unicodedata.normalize('NFKC', s or '')

# Timetable routes whose short name is not the atlas's route number. Each line gives the operator's own name for
# it (route_long_name, 系統名) and why it goes where it does; nothing here is guessed from the stops alone.
ROUTE_NUMBER = {
    '00302': '3',        # 上終町3号系統: route 3 buses that end at 上終町 (signed 3)
    '00403': '特4',      # 特4号系統 (short name 松ヶ崎4)
    '00404': 'かわらまち・よるバス',   # 臨4号系統, the late-evening Kawaramachi bus
    '00503': '特5',      # 特5号系統 (short name 五条通5)
    '01804': '臨18',     # 臨18号系統 (short name 竹田駅18)
    '02001': '20', '02002': '20',      # 20甲 / 20乙号系統
    '02041': '20', '02042': '20',      # 20甲B入 / 20乙B入号系統: route 20 buses going in to the Fushimi depot
    '0229E': '22',       # 伏見港22号系統(復路): route 22 buses to Fushimi-ko
    '04603': '特46',     # 特46号系統 (short name 三条京阪46)
    '05303': '特53',     # 特53号系統 (short name 白梅町53)
    '071A0': '71',       # 71号系統 to Kyoto Station Hachijo-guchi
    '071A3': '特71',     # 特71号系統 to Kyoto Station Hachijo-guchi
    '0819B': '81',       # 伏見港81号系統(復路)
    '08603': 'ぎおん・よるバス',       # 86号系統(ぎおんよるバス), the late-evening Gion bus
    '10000': 'EX100', '10100': 'EX101',   # 観光特急EX100 / EX101号系統
    '20285': '快速202・立命館', '20295': '快速202・立命館',   # 快速202号系統 (往路 signed 快速立命館)
    '20585': '快速205・立命館', '20595': '快速205・立命館',   # 快速202・快速205号系統(往路) from Kyoto Station; 快速205(復路)
    'J058A': '快速205・立命館', 'J059A': '快速205・立命館',   # run with West JR Bus: 快速立命館 / 快速205 (通年・通学)
    '202A2': '特202',    # 特202号系統(復路) (short name 八条口202)
    '207A2': '特207',    # 特207号系統 (short name 八条口207)
    'S038A': '南3',      # 伏見港南3号系統(往路)
    'S0883': '特南8',    # 特南8号系統(往路) (short name 伏見港南8)
    # through runs (one bus, two routes in a row) keep the operator's own short name, so 西2's stops stay 西2's:
    # 西2D復路・西2B入→西4D往路号系統 is signed 西2(→西4); their short names are already right, so no entry here
    '05045': '臨時快速50',              # 臨時快速50号系統, special days only
}
# 臨(特出・特入・3特出) (route_id AAAAA) mixes depot runs: those between 四条烏丸 and みぶ操車場 are the atlas's route
# 四条烏丸→みぶ; the 3特出 runs from 松尾橋 are route 3. Decided per stop sequence (see number_for).
DEPOT_RUNS = 'AAAAA'


def newest_zip():
    files = sorted(glob.glob(os.path.join(ROOT, 'data', 'odpt', 'Kyoto_City_Bus_GTFS_*.zip')))
    if not files:
        raise SystemExit('no timetable file in data/odpt/ (python scripts/prepare_bus_timetable.py --download)')
    return files[-1]


class Feed:
    def __init__(self, path):
        self.path = path
        self.z = zipfile.ZipFile(path)
        self._c = {}

    def rows(self, name):
        if name not in self._c:
            self._c[name] = list(csv.DictReader(io.TextIOWrapper(self.z.open(name), encoding='utf-8-sig')))
        return self._c[name]

    @property
    def info(self):
        return self.rows('feed_info.txt')[0]

    def short(self, route_id):
        r = self.route(route_id)
        return nfkc(r['route_short_name']).replace('市バス', '').strip()

    def route(self, route_id):
        if '_routes' not in self._c:
            self._c['_routes'] = {r['route_id']: r for r in self.rows('routes.txt')}
        return self._c['_routes'][route_id]

    def number_for(self, route_id, stop_numbers=()):
        """the atlas route number for a timetable route (and, for the mixed depot runs, its stop sequence)"""
        if route_id == DEPOT_RUNS:
            names = {self.stop_name(n) for n in stop_numbers}
            return '3' if '松尾橋' in names else '四条烏丸→みぶ'
        if route_id in ROUTE_NUMBER:
            return ROUTE_NUMBER[route_id]
        return self.short(route_id)

    def stop_name(self, number):
        if '_stopname' not in self._c:
            m = {}
            for s in self.rows('stops.txt'):
                m.setdefault(s['stop_id'][:3], s['stop_name'])
            self._c['_stopname'] = m
        return self._c['_stopname'].get(number)

    # ---- days
    def dates(self):
        a = dt.datetime.strptime(self.info['feed_start_date'], '%Y%m%d').date()
        b = dt.datetime.strptime(self.info['feed_end_date'], '%Y%m%d').date()
        return [(a + dt.timedelta(days=i)).strftime('%Y%m%d') for i in range((b - a).days + 1)]

    def service_dates(self):
        """service_id -> set of dates (YYYYMMDD) it runs on, from calendar plus calendar_dates"""
        if '_svc' in self._c:
            return self._c['_svc']
        WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
        out = collections.defaultdict(set)
        for c in self.rows('calendar.txt'):
            for d in self.dates():
                if c['start_date'] <= d <= c['end_date'] and c[WEEK[dt.datetime.strptime(d, '%Y%m%d').weekday()]] == '1':
                    out[c['service_id']].add(d)
        for e in self.rows('calendar_dates.txt'):
            (out[e['service_id']].add if e['exception_type'] == '1' else out[e['service_id']].discard)(e['date'])
        self._c['_svc'] = out
        return out

    def holidays(self):
        """weekdays on which the ordinary weekday service (01001) does not run and the Sunday one (02001) does"""
        s = self.service_dates()
        return sorted(d for d in self.dates() if dt.datetime.strptime(d, '%Y%m%d').weekday() < 5 and d not in s['01001'] and d in s['02001'])

    def sample_days(self):
        """the first Wednesday, Saturday and Sunday with no calendar_dates entry at all (no special service)"""
        exc = {e['date'] for e in self.rows('calendar_dates.txt')}
        out = {}
        for d in self.dates():
            kind = {2: 'wd', 5: 'sa', 6: 'su'}.get(dt.datetime.strptime(d, '%Y%m%d').weekday())
            if kind and kind not in out and d not in exc:
                out[kind] = d
        return out

    # ---- trips and runs
    def calls(self):
        """trip_id -> its calls in order: (stop_id, arrival minute, departure minute, can board, can get off).
        Minutes from midnight; past midnight stays above 1440, as in the timetable."""
        if '_calls' in self._c:
            return self._c['_calls']
        mins = lambda s: int(s[:2]) * 60 + int(s[3:5]) + int(s[6:8]) / 60 if s else None
        raw = collections.defaultdict(list)
        for st in self.rows('stop_times.txt'):
            a, d = mins(st['arrival_time']), mins(st['departure_time'])
            raw[st['trip_id']].append((int(st['stop_sequence']), st['stop_id'], a if a is not None else d, d if d is not None else a,
                                       st['pickup_type'] != '1', st['drop_off_type'] != '1'))
        self._c['_calls'] = {t: [c[1:] for c in sorted(v)] for t, v in raw.items()}
        return self._c['_calls']

    def runs(self, max_wait=10):
        """One bus often runs a route as two timetable trips: route 3 from 松尾橋 to 京都外大前, then 4 minutes later
        on from 京都外大前 to 上終町 (the same block_id, the same bus). Riders stay on, so here the two are one run.
        Trips of one block and service are joined when the next one starts at the stop number where the last one
        ended, within max_wait minutes, under the same route number, without turning back (its second stop is not
        the stop before) and calling again at no more than a few stops of the run (closing a loop at its first stop
        does not count); a closed loop is not extended. Returns [(route number, [trip ids], calls)], the junction stop called once
        (arrive with the first trip, leave with the next: board as the next trip allows, get off as the first)."""
        trips = {t['trip_id']: t for t in self.rows('trips.txt')}
        calls = self.calls()
        number = {tid: self.number_for(t['route_id'], [c[0][:3] for c in calls.get(tid, [])]) for tid, t in trips.items()}
        blocks = collections.defaultdict(list)
        for tid, t in trips.items():
            if len(calls.get(tid, [])) >= 2:
                blocks[(t['block_id'] or tid, t['service_id'])].append(tid)
        out = []
        for tids in blocks.values():
            tids.sort(key=lambda t: calls[t][0][2])
            run = None
            for tid in tids:
                c = calls[tid]
                if run and self._joins(run, tid, c, number, max_wait):
                    a = run[2][-1]
                    run[2][-1] = (c[0][0], a[1], c[0][2], c[0][3], a[4])
                    run[2].extend(c[1:])
                    run[1].append(tid)
                else:
                    run = (number[tid], [tid], list(c))
                    out.append(run)
        return out

    @staticmethod
    def _joins(run, tid, c, number, max_wait):
        n, tids, cs = run
        if number[tid] != n or cs[-1][0][:3] != c[0][0][:3] or not 0 <= c[0][2] - cs[-1][1] <= max_wait:
            return False
        if cs[-2][0][:3] == c[1][0][:3]:                    # turns back
            return False
        first = cs[0][0][:3]
        if cs[-1][0][:3] == first:                          # already a closed loop
            return False
        # a few stops called again is a route that crosses itself (71 passes 九条車庫前 twice); more is a way back
        seen = {x[0][:3] for x in cs}
        again = sum(1 for i, x in enumerate(c[1:], 1) if x[0][:3] in seen and not (i == len(c) - 1 and x[0][:3] == first))
        return again <= max(2, len(c) // 5)
