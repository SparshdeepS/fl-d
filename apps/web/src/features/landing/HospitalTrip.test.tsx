import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Landing from './Landing';
import { HospitalTrip } from './HospitalTrip';
import example from './hospital.json';

afterEach(() => vi.unstubAllEnvs());

describe('hospital comparison', () => {
  it('keeps the home screen free of the globe, aerial imagery and simulator until requested', () => {
    const html = renderToStaticMarkup(<Landing />);
    expect(html).toContain('Compare the routes');
    expect(html).toContain('Explore Houston');
    expect(html).toContain('Choose an area');
    expect(html).toContain('hospital-flooded.webp');
    expect(html).not.toMatch(/<iframe|<canvas|earth-reveal|houston-usgs/);
  });

  it('offers a complete offline example without an iframe or an API', () => {
    vi.stubEnv('VITE_SIMULATOR_URL', '');
    const dry = renderToStaticMarkup(<HospitalTrip view="dry" />);
    const wet = renderToStaticMarkup(<HospitalTrip view="flooded" />);
    for (const html of [dry, wet]) {
      expect(html).toContain('Offline example');
      expect(html).toContain(example.origin);
      expect(html).toContain(example.destination);
      expect(html).toContain('hospital-dry-small.webp');
      expect(html).toContain('hospital-flooded-small.webp');
      expect(html).not.toMatch(/<iframe|<canvas|Customize storm/);
    }
    expect(dry).toContain('href="#/hospital" aria-current="page"');
    expect(dry).not.toContain('trip-closed');
    expect(wet).toContain('href="#/hospital/flooded" aria-current="page"');
    expect(wet.match(/class="trip-closed"/g)).toHaveLength(example.blocked.length);
    expect(wet).toContain('4 min 54 s longer');
  });

  it('uses the same endpoints for both conditions and offers the interactive tools when configured', () => {
    vi.stubEnv('VITE_SIMULATOR_URL', '/simulator/');
    expect(example.dry.points[0]).toEqual(example.flooded.points[0]);
    expect(example.dry.points.at(-1)).toEqual(example.flooded.points.at(-1));
    const html = renderToStaticMarkup(<HospitalTrip view="flooded" />);
    for (const tool of ['storm', 'impact', 'relief']) expect(html).toContain(`href="#/hospital/${tool}"`);
  });
});
