import { useEffect, useRef, useState } from 'react';
import { createLandingGlobe, type LandingGlobe } from './landingGlobe';
import { glideTo } from './glide';
import type { TripView } from '../../app/route';
import { RegionInset } from '../earth/RegionInset';
import { HOUSTON } from '../earth/zones';
import { Icon } from '../../app/Icon';
import '@fontsource-variable/source-sans-3';
import '@fontsource/baskervville/400.css';
import './landing.css';
import HowItWorks from './HowItWorks';
import { HospitalTrip } from './HospitalTrip';
import HomeIntro from './HomeIntro';

type LandingProps = {
  chooseArea?: boolean;
  onCloseChooser?: () => void;
  trip?: TripView;
};

export default function Landing({ chooseArea = false, onCloseChooser, trip }: LandingProps) {
  const [showHow, setShowHow] = useState(false);
  const comparing = Boolean(trip);
  const how = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (showHow && !how.current?.open) how.current?.showModal(); else if (!showHow && how.current?.open) how.current.close(); syncScene.current?.(); }, [showHow]);
  const chooser = useRef<HTMLDialogElement>(null);
  const syncScene = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (chooseArea && chooser.current && !chooser.current.open) {
      chooser.current.showModal();
      chooser.current.querySelector('h2')?.focus();
    } else if (!chooseArea && chooser.current?.open) chooser.current.close();
    syncScene.current?.();
  }, [chooseArea]);
  const scroller = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [showPoster, setShowPoster] = useState(false);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [comparing]);

  useEffect(() => {
    if (comparing) return;
    const root = scroller.current!, visual = stage.current!, mount = canvas.current!;
    let globe: LandingGlobe | undefined;
    let globeReady = false;
    let unavailable = false;
    const orbit = root.querySelector<HTMLElement>('#landing-earth')!;
    const houston = root.querySelector<HTMLElement>('#landing-houston')!;
    const clamp = (value: number) => Math.min(1, Math.max(0, value));

    const fail = () => {
      unavailable = true;
      globeReady = false;
      globe?.destroy();
      globe = undefined;
      setFailed(true);
      update();
    };
    const start = () => {
      if (globe || unavailable) return;
      try {
        globe = createLandingGlobe(mount, fail, () => { globeReady = true; update(); });
        update();
      } catch { fail(); }
    };
    const update = () => {
      const scroll = root.scrollTop;
      const orbitTop = Math.max(1, orbit.offsetTop);
      // The whole planet fades in first. The trip down spans the rest of its section.
      const descent = clamp((scroll - orbitTop) / Math.max(1, houston.offsetTop - orbitTop));
      const reveal = clamp((scroll / orbitTop - 0.15) / 0.65);
      const earthOpacity = reveal * reveal * (3 - 2 * reveal);
      const fallbackOpacity = unavailable ? earthOpacity * descent : 0;
      visual.style.setProperty('--earth-reveal', String(earthOpacity));
      visual.style.setProperty('--earth-opacity', String(globeReady ? earthOpacity : 0));
      visual.style.setProperty('--earth-poster-opacity', String(globeReady ? 0 : earthOpacity - fallbackOpacity));
      visual.style.setProperty('--earth-fallback-opacity', String(fallbackOpacity));

      const visible = reveal > 0 && !chooser.current?.open && !how.current?.open && !document.hidden;
      if (visible) {
        if (!globeReady) setShowPoster(true);
        start();
      }
      globe?.update(descent, visible);
    };
    // Load ahead of the first scroll, once the introduction has settled.
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    const preload = saveData ? undefined : setTimeout(start, 600);
    syncScene.current = update;
    root.addEventListener('scroll', update, { passive: true });
    document.addEventListener('visibilitychange', update);
    const observer = new ResizeObserver(update); observer.observe(root);
    update();
    return () => {
      clearTimeout(preload);
      syncScene.current = null;
      root.removeEventListener('scroll', update);
      document.removeEventListener('visibilitychange', update);
      observer.disconnect();
      globe?.destroy();
    };
  }, [comparing]);
  const stopSound = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    stopSound.current?.();
    stopSound.current = null;
  }, [comparing]);

  const beginJourney = (top: number) => {
    const root = scroller.current;
    if (!root) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reducedMotion && typeof AudioContext !== 'undefined' && !stopSound.current) {
      // Audio is optional, and only the globe journey needs a sound context.
      try { stopSound.current = startJourneySound(root); } catch { /* The platform may disable audio. */ }
    }
    glideTo(root, top);
  };
  const openLink = useRef<HTMLAnchorElement>(null);
  const goToOpen = () => {
    beginJourney(scroller.current!.scrollHeight);
    // Keyboard users land on the link instead of tabbing through the skipped sections.
    openLink.current?.focus({ preventScroll: true });
  };
  const goToEarth = () => beginJourney(document.getElementById('landing-earth')!.offsetTop);
  return <div className={comparing ? "landing comparing" : "landing"} ref={scroller}>
    <a className="landing-skip" href="#/simulate">Skip introduction and open flŭd</a>
    <header className="landing-header">
      <a href="#/" className={comparing ? 'landing-brand trip-back' : 'landing-brand'} aria-label="flŭd home"
        onClick={() => scroller.current?.scrollTo({ top: 0 })}>
        {comparing && <Icon name="arrow" size={17} />}
        <img className="flud-mark" src={`${import.meta.env.BASE_URL}flud-logo.png`} width={32} height={32} alt="" />
        flŭd<span>Houston flood simulator</span>
      </a>
      <button type="button" className="landing-how" onClick={() => setShowHow(true)}>How it works</button>
      <a href="#/simulate" className="landing-open">Choose an area <Icon name="arrow" size={16} /></a>
    </header>
    {trip ? <main><HospitalTrip view={trip} /></main> : <>
    <div className="landing-visual" ref={stage}>
      <div className="landing-stars" />
      {showPoster && <div className="landing-earth-poster" aria-hidden="true">
        <img src={`${import.meta.env.BASE_URL}map/earth-reveal.png`} alt="" fetchPriority="low" />
      </div>}
      <div className="landing-earth" ref={canvas} aria-hidden="true" />
      {failed && <div className="landing-fallback" />}
      <div className="landing-shade" />
      <span className="landing-credit">Natural Earth · NASA Blue Marble · USDA / USGS The National Map</span>
    </div>
    <main className="landing-story">
      <HomeIntro paused={chooseArea || showHow} onStart={goToOpen} onExplore={goToEarth} />
      <section id="landing-earth" className="landing-chapter landing-orbit"><div className="landing-copy"><h2>One planet.<br />Our corner of it.</h2><p>Start with Earth. Follow the Gulf Coast to the bayous, neighborhoods and streets of Houston.</p><button className="landing-text-link" onClick={() => glideTo(scroller.current!, scroller.current!.scrollHeight)}>Continue down to Houston <Icon name="down" size={15} /></button></div></section>
      <section id="landing-houston" className="landing-chapter landing-houston"><div className="landing-copy"><h2>Down to<br />street level.</h2><p>Change a storm. Compare its modeled impact. Trace a route through the scenario.</p><a className="landing-primary" href="#/simulate" ref={openLink}>Open flŭd <Icon name="arrow" size={18} /></a><small>Exploratory scenarios, not live emergency guidance.</small></div></section>
    </main>
    </>}
    <dialog className="area-chooser" ref={chooser} aria-labelledby="area-title" onCancel={onCloseChooser}>
      <header className="area-heading">
        <div className="area-location"><Icon name="pin" size={16} />Houston, Texas</div>
        <button type="button" onClick={onCloseChooser} aria-label="Close area selection"><Icon name="close" size={23} /></button>
        <h2 id="area-title" tabIndex={-1}>Choose an area</h2>
        <p>Pick a location to see how a storm affects roads and hospital access.</p>
      </header>
      {chooseArea && <AreaIndex />}
    </dialog>
    <dialog className="how-dialog" ref={how} aria-label="How flŭd works" onCancel={() => setShowHow(false)} onClose={() => setShowHow(false)}>{showHow && <HowItWorks onClose={() => setShowHow(false)} />}</dialog>
    <footer className="landing-footer"><span>Houston, Texas</span><span>Overture Maps · © OpenStreetMap contributors · USGS</span></footer>
  </div>;
}

// Previewing locations shouldn't rerender the landing map behind the dialog.
function AreaIndex() {
  const [preview, setPreview] = useState(HOUSTON.zones[0].id);
  return <>
    <nav aria-label="Houston simulation areas">
      {HOUSTON.zones.map((area, index) => <a key={area.id} href={`#/zone/${area.id}`}
        title={area.summary} data-preview={preview === area.id} onFocus={() => setPreview(area.id)} onMouseEnter={() => setPreview(area.id)}>
        <span className="area-key" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
        <span><strong>{area.name}</strong><small>{area.area}</small></span>
        <Icon name="arrow" size={18} />
      </a>)}
    </nav>
    <RegionInset region={HOUSTON} highlighted={preview} zoneHref={id => `#/zone/${id}`} onPreview={setPreview} />
  </>;
}

function startJourneySound(root: HTMLElement) {
  const journeySound = new AudioContext();
  if (journeySound.state === 'suspended') void journeySound.resume().catch(() => {});
  let lastPosition = root.scrollTop;
  let lastMove = performance.now();
  let idle: ReturnType<typeof setTimeout>;
  const tone = journeySound.createOscillator();
  tone.type = 'sine';
  tone.frequency.value = 160;
  const gain = journeySound.createGain();
  gain.gain.value = 0;
  tone.connect(gain).connect(journeySound.destination);
  tone.start();
  const fade = () => gain.gain.setTargetAtTime(0, journeySound.currentTime, 0.055);
  const onScroll = () => {
    const position = root.scrollTop;
    const distance = Math.abs(position - lastPosition);
    lastPosition = position;
    if (!distance || document.hidden || root.querySelector('dialog[open]')) return;
    if (journeySound.state !== 'running') return;
    const now = performance.now();
    const speed = Math.min(1, distance / Math.max(8, now - lastMove));
    lastMove = now;
    const progress = Math.max(0, Math.min(1, position / Math.max(1, root.scrollHeight - root.clientHeight)));
    const time = journeySound.currentTime;
    // Absolute scroll depth makes reversals glide back along the same pitch curve.
    tone.frequency.setTargetAtTime(160 + 16 * progress, time, 0.085);
    gain.gain.setTargetAtTime(0.012 + speed * 0.008, time, 0.065);
    clearTimeout(idle);
    idle = setTimeout(fade, 135);
  };
  root.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', fade);
  return () => {
    clearTimeout(idle);
    root.removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', fade);
    tone.stop();
    gain.disconnect();
    void journeySound.close().catch(() => {});
  };
}
