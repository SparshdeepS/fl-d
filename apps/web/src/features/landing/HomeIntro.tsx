import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../app/Icon';
import { RoutePreview } from './HospitalTrip';
import './home-motion.css';

type Props = { paused: boolean; onStart: () => void; onExplore: () => void };

export default function HomeIntro({ paused, onStart, onExplore }: Props) {
  const intro = useRef<HTMLElement>(null);
  const [inspected, setInspected] = useState(false);

  useEffect(() => {
    if (paused) return;
    const section = intro.current!;
    const wave = section.querySelector<HTMLElement>('.waterline')!;
    const ripples = section.querySelectorAll<HTMLElement>('.intro-ripples i');
    const map = section.querySelector<HTMLElement>('.preview-surface')!;
    const lens = section.querySelector<HTMLElement>('.route-lens')!;
    const layer = lens.querySelector<HTMLElement>('.lens-layer')!;
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (any-hover: hover)');
    const listeners = new AbortController();
    const { signal } = listeners;
    let frame = 0;
    let loaded = false;
    let nextRipple = 0;
    let last = { x: 0, y: 0, time: -Infinity };
    let cursor: PointerEvent | undefined;

    function stop() {
      if (!cursor) return;
      cursor = undefined;
      cancelAnimationFrame(frame);
      frame = 0;
      lens.removeAttribute('data-active');
      wave.style.removeProperty('--tide');
      ripples.forEach(ring => ring.getAnimations().forEach(animation => animation.cancel()));
    }

    function draw(now: number) {
      frame = 0;
      if (!cursor) return;
      const { clientX: x, clientY: y, target } = cursor;
      const overMap = target === map;
      const bounds = (overMap ? map : section).getBoundingClientRect();
      const below = overMap && y - bounds.top < lens.offsetHeight / 2 + 20;
      lens.toggleAttribute('data-active', overMap);
      const phase = x / window.innerWidth + y / window.innerHeight * 0.45;
      wave.style.setProperty('--tide', String(phase - 0.5));
      if (overMap) {
        // Only the first inspection loads the second saved map. Moving the
        // lens never fetches simulation data or sets React state.
        if (!loaded) {
          setInspected(true);
          loaded = true;
        }
        const dx = Math.min(bounds.width - 60, Math.max(60, x - bounds.left)) - bounds.width / 2;
        const dy = y - bounds.top - bounds.height / 2;
        lens.toggleAttribute('data-flip', below);
        lens.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        layer.style.transform = `translate3d(${-dx}px, ${-dy}px, 0)`;
        return;
      }
      // Reuse four rings and let them settle when the mouse stops.
      if (!(target instanceof Element) || target.closest('a, button, figure') ||
          now - last.time < 190 || Math.hypot(x - last.x, y - last.y) < 65) return;
      last = { x, y, time: now };
      const ring = ripples[nextRipple++ % ripples.length];
      ring.style.left = `${x - bounds.left}px`;
      ring.style.top = `${y - bounds.top}px`;
      ring.animate([
        { transform: 'scale(.1)', opacity: 0 },
        { opacity: .38, offset: .15 },
        { transform: 'scale(1)', opacity: 0 },
      ], { duration: 750, easing: 'ease-out' });
    }

    section.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || !motion.matches || event.buttons) return stop();
      cursor = event;
      if (!frame) frame = requestAnimationFrame(draw);
    }, { signal, passive: true });
    section.addEventListener('pointerleave', stop, { signal });
    section.addEventListener('pointercancel', stop, { signal });
    window.addEventListener('blur', stop, { signal });
    window.addEventListener('keydown', stop, { signal });
    window.addEventListener('scroll', stop, { signal, capture: true, passive: true });
    window.addEventListener('resize', stop, { signal });
    motion.addEventListener('change', () => { if (!motion.matches) stop(); }, { signal });
    return () => { listeners.abort(); stop(); };
  }, [paused]);

  return <section className="landing-chapter landing-intro" ref={intro}>
    <div className="intro-ripples" aria-hidden="true"><i /><i /><i /><i /></div>
    <div className="landing-copy">
      <h1>How long to the ER in a <span className="flood-word">flood?
        <span className="waterline" aria-hidden="true">
          <svg viewBox="-160 0 480 16" preserveAspectRatio="none">
            <path d="M-160 6q20 -8 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0" />
          </svg>
          <svg viewBox="-160 0 480 16" preserveAspectRatio="none">
            <path d="M-160 11q25 6 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0 50 0 50 0" />
          </svg>
        </span>
      </span></h1>
      <p>In this Houston simulation, a two‑minute ambulance trip takes nearly seven. See what changes when the drains are clear.</p>
      <div className="landing-actions">
        <button type="button" className="landing-primary" onClick={onStart}>Try the simulator <Icon name="down" size={18} /></button>
        <button type="button" className="landing-text-link" onClick={onExplore}>Explore Houston <Icon name="down" size={15} /></button>
      </div>
    </div>
    <RoutePreview inspected={inspected} />
  </section>;
}
