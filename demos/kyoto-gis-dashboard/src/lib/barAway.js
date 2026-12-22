// On phones the season button, the music control and the theme switch float over the page and would cover what is being
// read. Scrolling down sends them off the top edge, scrolling up a little brings them back (depth.css, data-bar).
// Over the dashboard they stay: its header keeps a place for them. No React state, nothing runs while nothing moves.
const TOP = 160, DOWN = 24, UP = 12;   // px: always shown this near the top; how far down or up it takes to change

export function installBarAway() {
  const root = document.documentElement, phone = matchMedia('(max-width: 760px)');
  let away = false, raf = 0, turn = scrollY;   // turn: the furthest point reached against the change being waited for
  const set = (v) => { if (v !== away) { away = v; if (v) root.dataset.bar = 'away'; else delete root.dataset.bar; } };
  // in use: the season list is open, the volume is being moved, or the keyboard is on one of them
  const inUse = () => !!document.querySelector('.season-badge[open], .music.drag, .theme-toggle:focus-visible, .season-badge :focus-visible, .music :focus-visible');
  const overMap = () => { const r = document.querySelector('#dashboard > .top')?.getBoundingClientRect(); return !!r && r.top < 70 && r.bottom > 8; };
  const look = () => {
    raf = 0;
    const y = Math.max(0, scrollY);
    if (!phone.matches || y <= TOP || overMap() || inUse()) { set(false); turn = y; return; }
    turn = away ? Math.max(turn, y) : Math.min(turn, y);
    if (!away && y - turn > DOWN) { set(true); turn = y; } else if (away && turn - y > UP) { set(false); turn = y; }
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(look); };
  addEventListener('scroll', ask, { passive: true });
  phone.addEventListener?.('change', ask);
  // the page can also move without any scrolling: something above the dashboard gets taller or shorter while it loads
  if (typeof ResizeObserver === 'function') new ResizeObserver(ask).observe(document.body);
}
