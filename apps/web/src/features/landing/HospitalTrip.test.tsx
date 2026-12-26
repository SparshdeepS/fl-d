import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Landing from './Landing';
import { HospitalTrip, RoutePreview } from './HospitalTrip';
import example from './hospital.json';

afterEach(() => vi.unstubAllEnvs());

describe('hospital comparison', () => {
  it('keeps the home screen free of the globe, aerial imagery and simulator until requested', () => {
    const html = renderToStaticMarkup(<Landing />);
    expect(html).toMatch(/<button[^>]*>Try the simulator/);
    expect(html).toMatch(/<a[^>]*href="#\/simulate"[^>]*>Open flŭd/);
    expect(html).toContain('Explore Houston');
    expect(html).toContain('Choose an area');
    expect(html).toContain('hospital-flooded.webp');
    expect(html).toContain('hospital-streets.webp');
    expect(html).not.toMatch(/hospital-(dry|clear-drains)/);
    expect(html).not.toMatch(/<iframe|<canvas|earth-reveal|houston-usgs/);
  });

  it('offers both travel times before any mouse movement and loads the lens on demand', () => {
    const initial = renderToStaticMarkup(<RoutePreview inspected={false} />);
    expect(initial).toContain('aria-label="Map conditions"');
    expect(initial).toContain('aria-pressed="false" data-mode="dry"');
    expect(initial).toContain('aria-pressed="true" data-mode="flooded"');
    expect(initial).toContain('1 min 51 s');
    expect(initial).toContain('6 min 45 s');
    expect(initial).not.toContain('hospital-dry.webp');

    const inspected = renderToStaticMarkup(<RoutePreview inspected />);
    expect(inspected).toContain('hospital-dry.webp');
    expect(inspected).not.toContain('hospital-clear-drains.webp');
    for (const view of [example.dry, example.flooded]) {
      expect(inspected).toContain(view.points.map(point => point.join(',')).join(' '));
    }
    expect(inspected.match(/class="trip-point trip-origin"/g)).toHaveLength(1);
  });

  it('offers a complete offline example without an iframe or an API', () => {
    vi.stubEnv('VITE_SIMULATOR_URL', '');
    const dry = renderToStaticMarkup(<HospitalTrip view="dry" />);
    const wet = renderToStaticMarkup(<HospitalTrip view="flooded" />);
    const clear = renderToStaticMarkup(<HospitalTrip view="clear-drains" />);
    for (const html of [dry, wet, clear]) {
      expect(html).toContain('Offline example');
      expect(html).toContain(example.origin);
      expect(html).toContain(example.destination);
      expect(html).toContain('hospital-dry-small.webp');
      expect(html).toContain('hospital-flooded-small.webp');
      expect(html).toContain('hospital-clear-drains-small.webp');
      expect(html).toContain('hospital-streets-small.webp');
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).not.toMatch(/<iframe|<canvas|Customize storm/);
    }
    expect(dry).toContain('href="#/hospital" aria-current="page"');
    expect(dry).not.toContain('trip-closed');
    expect(wet).toContain('href="#/hospital/flooded" aria-current="page"');
    expect(wet.match(/class="trip-closed"/g)).toHaveLength(example.flooded.blocked.length);
    expect(wet).toContain('4 min 54 s longer');
    expect(clear).toContain('href="#/hospital/clear-drains" aria-current="page"');
    expect(clear.match(/class="trip-closed"/g)).toHaveLength(example['clear-drains'].blocked.length);
    expect(clear).toContain('3 min 2 s faster');
    expect(clear).toContain('11,087 fewer buildings');
  });

  it('uses the same endpoints in every condition and opens the corresponding tools', () => {
    vi.stubEnv('VITE_SIMULATOR_URL', '/simulator/');
    for (const view of ['flooded', 'clear-drains'] as const) {
      expect(example.dry.points[0]).toEqual(example[view].points[0]);
      expect(example.dry.points.at(-1)).toEqual(example[view].points.at(-1));
      const html = renderToStaticMarkup(<HospitalTrip view={view} />);
      const path = view === 'flooded' ? '#/hospital' : '#/hospital/clear-drains';
      for (const tool of ['storm', 'impact', 'relief']) expect(html).toContain(`href="${path}/${tool}"`);
    }
  });
});
