import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// "How to use": a button in the top bar and the guided tour of this dashboard as a video. The player grows out of
// the button and shrinks back into it (transform and opacity only). 2x speed and close sit on the frame; play,
// seek, sound and full screen are the browser's own controls. The video is fetched only when it is opened.
const BASE = import.meta.env.BASE_URL;
const SRC = `${BASE}media/how-to-use.mp4`, POSTER = `${BASE}media/how-to-use.webp`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function HowTo() {
  const [open, setOpen] = useState(false);
  const btn = useRef(null);
  return (
    <>
      <button ref={btn} className="btn ghost howto-btn" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} aria-label="How to use (video)" title="Watch how to use this dashboard">
        <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><circle cx="10" cy="10" r="7.6" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8.3 6.9v6.2l5-3.1z" fill="currentColor" /></svg>
        <span className="full">How to use</span><span className="short" aria-hidden="true">How to</span>
      </button>
      {open && createPortal(<Player from={btn} onClose={() => { setOpen(false); btn.current?.focus({ preventScroll: true }); }} />, document.body)}
    </>
  );
}

function Player({ from, onClose }) {
  const back = useRef(null), frame = useRef(null), video = useRef(null), leaving = useRef(false);
  const [fast, setFast] = useState(false), [failed, setFailed] = useState(false);
  // the frame's place and size when it is still the button
  const small = () => {
    const a = from.current?.getBoundingClientRect(), b = frame.current.getBoundingClientRect();
    if (!a || !a.width) return 'translateY(24px) scale(.94)';
    return `translate(${a.left + a.width / 2 - (b.left + b.width / 2)}px, ${a.top + a.height / 2 - (b.top + b.height / 2)}px) scale(${Math.max(0.06, a.width / b.width)})`;
  };
  useEffect(() => {
    const v = video.current;
    window.dispatchEvent(new CustomEvent('kyoto:hush', { detail: true }));   // the background music waits meanwhile
    if (!calm()) {
      back.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out', fill: 'backwards' });
      frame.current.animate([{ transform: small(), opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 620, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
    }
    v.focus({ preventScroll: true });
    v.play().catch(() => { /* the poster and the play button stay */ });
    return () => window.dispatchEvent(new CustomEvent('kyoto:hush', { detail: false }));
  }, []);
  const close = () => {
    if (leaving.current) return;
    leaving.current = true;
    video.current.pause();
    if (calm() || document.fullscreenElement) { onClose(); return; }
    const to = small();
    back.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
    const a = frame.current.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.55 }, { transform: to, opacity: 0 }], { duration: 340, easing: 'cubic-bezier(.5, 0, .75, .3)', fill: 'forwards' });
    a.onfinish = onClose; a.oncancel = onClose;
  };
  const speed = () => { const f = !fast; setFast(f); video.current.playbackRate = f ? 2 : 1; };
  const onKey = (e) => {
    if (e.key === 'Escape' && !document.fullscreenElement) { e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...frame.current.querySelectorAll('button, video')], i = f.indexOf(document.activeElement);
    if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }   // the keyboard stays in the player
  };
  return (
    <div className="howto" role="dialog" aria-modal="true" aria-label="How to use this dashboard" onKeyDown={onKey}>
      <div className="howto-back" ref={back} onClick={close} />
      <div className="howto-frame" ref={frame}>
        <video ref={video} src={SRC} poster={POSTER} controls playsInline preload="metadata" tabIndex={0} aria-label="Guided tour of the dashboard, with sound"
          onRateChange={(e) => setFast(e.currentTarget.playbackRate >= 1.9)} onError={() => setFailed(true)} />
        {failed && <p className="howto-err" role="alert">The video could not be loaded. Check the connection, close this and try again.</p>}
        <div className="howto-bar">
          <button type="button" className={'howto-x2' + (fast ? ' on' : '')} onClick={speed} aria-pressed={fast} aria-label="Play at double speed" title={fast ? 'Back to normal speed' : 'Play at double speed'}>2×</button>
          <button type="button" className="howto-x" onClick={close} aria-label="Close the video" title="Close (Esc)">
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </div>
      </div>
    </div>
  );
}
