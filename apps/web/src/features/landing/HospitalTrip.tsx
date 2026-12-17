import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../app/Icon';
import type { TripView } from '../../app/route';
import example from './hospital.json';
import './hospital-trip.css';

const modes = ['dry', 'flooded', 'clear-drains'] as const;
const labels = { dry: 'Dry roads', flooded: 'Flooded', 'clear-drains': 'Clear drains' };
const { dry, flooded, 'clear-drains': cleared } = example;
const longest = Math.max(...modes.map(mode => example[mode].seconds));
const start = dry.points[0];
const end = dry.points.at(-1)!;
const time = (seconds: number) => {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)} min ${rounded % 60} s`;
};
const distance = (meters: number) => `${(meters / 1000).toFixed(2)}\u00a0km`;
const position = ([x, y]: number[]) => ({ left: `${x / 10}%`, top: `${y / 10}%` });
const line = (points: number[][]) => points.map(point => point.join(',')).join(' ');
const number = (n: number) => n.toLocaleString('en-US');

function MapLayer({ name, active }: { name: TripView | 'streets'; active: boolean }) {
  // The single-file export shares each embedded image across all three views.
  if (import.meta.env.MODE === 'standalone') return active ? <span data-layer={name} /> : null;
  const src = `${import.meta.env.BASE_URL}map/hospital-${name}`;
  const size = name === 'streets' ? 1800 : 900;
  return <picture hidden={!active}>
    <source media="(max-width: 600px)" srcSet={`${src}-small.webp`} />
    <img width={size} height={size} src={`${src}.webp`} alt="" fetchPriority={active ? 'high' : 'low'} />
  </picture>;
}

function RouteArtwork({ view, preview = false }: { view: TripView; preview?: boolean }) {
  const path = line(example[view].points);
  const showClosures = view !== 'dry' && !preview;
  return <>
    <div className="trip-terrain">
      {modes.map(mode => (!preview || mode === view) &&
        <MapLayer key={mode} name={mode} active={mode === view} />)}
      <MapLayer name="streets" active />
    </div>
    <svg aria-hidden="true" viewBox="0 0 1000 1000">
      {showClosures && <polyline className="trip-usual" points={line(dry.points)} />}
      <polyline className="trip-casing" points={path} />
      <polyline className="trip-line" points={path} />
      <polyline className="trip-trace" points={path} pathLength={1} key={view} />
      {showClosures && example[view].blocked.map((points, index) =>
        <polyline key={index} className="trip-closed" points={line(points)} />)}
    </svg>
  </>;
}

function Endpoints() {
  return <>
    <span className="trip-point trip-origin" style={position(start)}>
      <span>{example.origin}</span>
    </span>
    <span className="trip-point trip-destination" style={position(end)}>
      <span>{example.destination}</span>
    </span>
  </>;
}

const routeLabel = `Modeled ambulance route from ${example.origin} to ${example.destination}`;
const conditions = { dry: 'Dry roads', flooded: 'Flood detour' } as const;
type Condition = keyof typeof conditions;

export function RoutePreview({ inspected }: { inspected: boolean }) {
  const [view, setView] = useState<Condition>('flooded');
  const alternate = view === 'dry' ? 'flooded' : 'dry';
  return <figure className="trip-map route-preview" data-view={view} aria-label={routeLabel}>
    <div className="preview-surface">
      <div className="trip-plot">
        <RouteArtwork view={view} preview />
        <div className="route-lens" aria-hidden="true">
          <div className="lens-window">
            <div className="lens-layer">
              {inspected && <RouteArtwork view={alternate} preview />}
            </div>
          </div>
          <div className="lens-rim"><span>{conditions[alternate]}</span></div>
        </div>
        <Endpoints />
      </div>
    </div>
    <figcaption>
      <div className="preview-modes" role="group" aria-label="Map conditions">
        {(['dry', 'flooded'] as const).map(condition =>
          <button key={condition} type="button" aria-pressed={view === condition}
            data-mode={condition} onClick={() => setView(condition)}>
            {conditions[condition]} <strong>{time(example[condition].seconds)}</strong>
          </button>)}
      </div>
    </figcaption>
  </figure>;
}

function TripMap({ view }: { view: TripView }) {
  const detour = view !== 'dry';
  return <figure className="trip-map" data-view={view} aria-label={`${labels[view]}. ${routeLabel}`}>
    <div className="trip-plot">
      <RouteArtwork view={view} />
      <Endpoints />
    </div>
    <figcaption>
      <span className="trip-key-current">{detour ? 'Detour' : 'Dry route'} · {distance(example[view].meters)}</span>
      {detour && <><span className="trip-key-dry">Dry route</span><span className="trip-key-closed">Closed</span></>}
    </figcaption>
  </figure>;
}

function Outcome({ view }: { view: TripView }) {
  if (view === 'dry') return <>
    <h2>{distance(dry.meters)} on dry roads</h2>
    <p>Choose <strong>Flooded</strong> to add {example.duration} hours of heavy rain. Then try <strong>Clear drains</strong> to see how much time the ambulance gains back.</p>
  </>;
  if (view === 'flooded') return <>
    <h2>{time(flooded.seconds - dry.seconds)} longer</h2>
    <p>After {example.duration} hours at {example.rain} mm/h with {Math.round(example.clog * 100)}% of drain capacity lost, {flooded.blocked.length} sections of the usual route close. Water also slows the detour.</p>
  </>;
  return <>
    <h2>{time(flooded.seconds - cleared.seconds)} faster</h2>
    <p>With the same rain and full drain capacity, the detour shrinks from {distance(flooded.meters)} to {distance(cleared.meters)}. Still, {cleared.blocked.length} sections of the usual route stay closed.</p>
  </>;
}

function AreaAccess() {
  return <details className="trip-access">
    <summary>How many buildings lose access? <Icon name="down" size={16} /></summary>
    <p>In this flood, <strong>{number(flooded.newlyCutOff)}</strong> of the {number(example.buildings)} buildings in the study area lose all ambulance routes to this hospital.
      With clear drains, that drops to <strong>{number(cleared.newlyCutOff)}</strong>. That’s <strong>{number(flooded.newlyCutOff - cleared.newlyCutOff)} fewer buildings</strong>.</p>
  </details>;
}

export function HospitalTrip({ view }: { view: TripView }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const tools = view === 'clear-drains' ? '#/hospital/clear-drains' : '#/hospital';
  return <section className="hospital-trip">
    <TripMap view={view} />
    <div className="trip-details">
      <h1 ref={title} tabIndex={-1}>An ambulance ride</h1>
      <p className="trip-ends">{example.origin} <Icon name="arrow" size={16} /> {example.destination}</p>
      <nav className="trip-modes" aria-label="Compare travel times">
        {modes.map(mode => <a key={mode} data-mode={mode}
          href={mode === 'dry' ? '#/hospital' : `#/hospital/${mode}`}
          aria-current={mode === view ? 'page' : undefined}>
          <span>{labels[mode]}</span>
          <span aria-hidden="true" className="trip-bar"><i style={{ width: `${example[mode].seconds / longest * 100}%` }} /></span>
          <strong>{time(example[mode].seconds)}</strong>
        </a>)}
      </nav>
      <div className="trip-outcome" role="status" aria-atomic="true">
        <Outcome view={view} />
      </div>
      <AreaAccess />
      {import.meta.env.VITE_SIMULATOR_URL && <div className="trip-tools">
        <a className="landing-primary" href={`${tools}/storm`}>Customize storm <Icon name="arrow" size={16} /></a>
        <a href={`${tools}/impact`}>Edit trip</a>
        <a href={`${tools}/relief`}>Relief priorities</a>
      </div>}
      <p className="trip-source">{import.meta.env.VITE_SIMULATOR_URL ? 'Saved simulation' : 'Offline example'} · Excludes live traffic. For planning only.</p>
    </div>
  </section>;
}
