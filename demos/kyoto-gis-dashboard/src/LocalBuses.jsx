// Local buses outside Kyoto City (public/data/bus/regional.json): who runs the buses in a place's city or town,
// their official route maps and timetable search, and the routes confirmed in those official sources. Written
// from the operators' and cities' own pages (README 7z); nothing here is drawn on the map, and it never says a
// particular stop is served by a particular route, only what runs in the city or town.
const fmtDate = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function Group({ g, rb, open }) {
  const op = g.op ? rb.operators[g.op] : null;
  const name = op || g.city || g.company;
  const kind = g.city ? 'city' : 'company';
  const map = g.url || op?.url;
  return (
    <li className={'lb-g ' + kind}>
      <div className="lb-h">
        <b>{name.en}</b> <small lang="ja">{name.ja}</small>
        <span className="lb-links">
          {map && <a href={map} target="_blank" rel="noreferrer">{g.city ? 'Official page' : 'Route map'}</a>}
          {op?.search && <a href={op.search} target="_blank" rel="noreferrer">Timetables</a>}
        </span>
      </div>
      {g.lines.length > 0 && (
        <details className="lb-lines" open={open}>
          <summary>{g.lines.length === 1 ? '1 route' : `${g.lines.length} routes`}</summary>
          <ul>
            {g.lines.map((l, i) => (
              <li key={i}>
                {l.no && <span className="lb-no">{l.no}</span>}
                <span className="lb-t">{l.ja && <span lang="ja">{l.ja}</span>}<small>{l.en}</small></span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {g.notes?.map((n, i) => <small key={i} className="lb-note">{n}</small>)}
    </li>
  );
}

function AreaBuses({ area, rb, open = false }) {
  return <ul className="lb">{area.groups.map((g, i) => <Group key={i} g={g} rb={rb} open={open && i === 0} />)}</ul>;
}

// in a place's overview: the buses in its city or town
export function LocalBuses({ rb, code }) {
  const area = code && rb?.areas?.[code];
  if (!area) return null;
  return (
    <div className="lb-row">
      <dt>Local buses</dt>
      <dd>
        <AreaBuses area={area} rb={rb} />
        <small className="muted lb-src">In {area.en}: from the operators' and city's official pages, checked {fmtDate(rb.checked_on)}. Main routes only; check the timetable before you go.</small>
      </dd>
    </div>
  );
}

// in the Route card, under the note that bus and rail routing is not done: who runs local buses in this place's
// city or town, each name linked to its official route map or page; the routes themselves are in the overview
export function LocalBusesHint({ rb, code }) {
  const area = code && rb?.areas?.[code];
  if (!area) return null;
  return (
    <p className="xs lb-hint">
      Local buses in {area.en}:{' '}
      {area.groups.map((g, i) => {
        const op = g.op ? rb.operators[g.op] : null;
        const name = (op || g.city || g.company).en;
        const url = g.url || op?.url;
        return <span key={i}>{i > 0 && ', '}{url ? <a href={url} target="_blank" rel="noreferrer">{name}</a> : name}</span>;
      })}. Routes are listed in More about this place.
    </p>
  );
}

// in Journeys & Fares: every city and town covered
export function LocalBusesSheet({ rb }) {
  if (!rb?.areas) return null;
  const areas = Object.entries(rb.areas).sort((a, b) => a[1].en.localeCompare(b[1].en));
  return (
    <section className="lb-sheet" aria-label="Local buses outside Kyoto City">
      <h3 className="sub-h">Local buses outside Kyoto City ({areas.length} cities and towns)</h3>
      <p className="xs muted">Who runs the buses in each city or town, with their official route maps and timetables and the routes confirmed there. From the operators' and cities' own pages and route maps, checked {fmtDate(rb.checked_on)}. Main routes only, not drawn on the map.</p>
      <div className="lb-areas">
        {areas.map(([code, a]) => (
          <details key={code} className="lb-area">
            <summary><b>{a.en}</b> <small lang="ja">{a.ja}</small> <small className="muted">{a.groups.length} {a.groups.length === 1 ? 'service' : 'services'}</small></summary>
            <AreaBuses area={a} rb={rb} open />
          </details>
        ))}
      </div>
    </section>
  );
}
