import { useEffect, useRef } from 'react';
import { Icon } from '../../app/Icon';
import example from './hospital.json';
import './hospital-trip.css';

type Conditions = 'dry' | 'flooded';
const start = example.dry.points[0];
const end = example.dry.points.at(-1)!;
const time = (seconds: number) => {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)} min ${rounded % 60} s`;
};
const distance = (meters: number) => `${(meters / 1000).toFixed(2)}\u00a0km`;
const position = ([x, y]: number[]) => ({ left: `${x / 10}%`, top: `${y / 10}%` });
const line = (points: number[][]) => points.map(point => point.join(',')).join(' ');

export function TripMap({ view = 'flooded', preview = false }: { view?: Conditions; preview?: boolean }) {
  const flooded = view === 'flooded';
  const path = line(example[view].points);
  return <figure className="trip-map" data-view={view} aria-label={`Modeled ${view} route from ${example.origin} to ${example.destination}`}>
    <div className="trip-plot">
      {(['flooded', 'dry'] as const).map(mode => {
        const src = `${import.meta.env.BASE_URL}map/hospital-${mode}`;
        return <picture key={mode} className={`trip-${mode}`}>
          <source media="(max-width: 600px)" srcSet={`${src}-small.webp`} />
          <img width={1800} height={1800} src={`${src}.webp`} alt="" fetchPriority={mode === view ? 'high' : 'low'} />
        </picture>;
      })}
      <svg aria-hidden="true" viewBox="0 0 1000 1000">
        {flooded && !preview && <polyline className="trip-usual" points={line(example.dry.points)} />}
        <polyline className="trip-casing" points={path} />
        <polyline className="trip-line" points={path} pathLength={1} key={view} />
        {flooded && !preview && example.blocked.map((points, index) =>
          <polyline key={index} className="trip-closed" points={line(points)} />)}
      </svg>
      <span className="trip-point trip-origin" style={position(start)}>
        <span>{example.origin}</span>
      </span>
      <span className="trip-point trip-destination" style={position(end)}>
        <span>{example.destination}</span>
      </span>
    </div>
    <figcaption>
      {preview ? <span className="trip-key-current">Modeled ambulance route</span> : <>
        <span className="trip-key-current">{flooded ? 'Detour' : 'Dry route'}</span>
        {flooded && <><span className="trip-key-dry">Dry route</span><span className="trip-key-closed">Closed</span></>}
      </>}
    </figcaption>
  </figure>;
}

export function HospitalTrip({ view }: { view: Conditions }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const flooded = view === 'flooded';
  const { dry, flooded: detour } = example;
  return <section className="hospital-trip">
    <TripMap view={view} />
    <div className="trip-details">
      <h1 ref={title} tabIndex={-1}>An ambulance ride</h1>
      <p className="trip-ends">{example.origin} <Icon name="arrow" size={16} /> {example.destination}</p>
      <nav className="trip-modes" aria-label="Road conditions">
        {(['dry', 'flooded'] as const).map(mode => <a key={mode}
          href={mode === 'dry' ? '#/hospital' : '#/hospital/flooded'}
          aria-current={mode === view ? 'page' : undefined}>
          <span>{mode === 'dry' ? 'Dry' : 'Flooded'}</span>
          <strong>{time(example[mode].seconds)}</strong>
        </a>)}
      </nav>
      <div className="trip-outcome" role="status" aria-atomic="true">
        <h2>{flooded ? `${time(detour.seconds - dry.seconds)} longer` : `${distance(dry.meters)} on dry roads`}</h2>
        <p>{flooded
          ? `After ${example.duration} hours at ${example.rain} mm/h, the model closes ${example.blocked.length} road segments. The detour covers ${distance(detour.meters)}.`
          : 'Select Flooded to see how heavy rain changes the route and travel time to the hospital.'}</p>
      </div>
      {import.meta.env.VITE_SIMULATOR_URL && <div className="trip-tools">
        <a className="landing-primary" href="#/hospital/storm">Customize storm <Icon name="arrow" size={16} /></a>
        <a href="#/hospital/impact">Edit trip</a>
        <a href="#/hospital/relief">Relief priorities</a>
      </div>}
      <p className="trip-source">{import.meta.env.VITE_SIMULATOR_URL ? 'Saved simulation' : 'Offline example'} · Excludes live traffic. For planning only.</p>
    </div>
  </section>;
}
