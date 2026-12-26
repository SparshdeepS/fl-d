import { describe, expect, it } from 'vitest';
import { cameraAt, tileBlock } from './landingGlobe';

const HOUSTON = { lon: -95.37, lat: 29.76 };
const EARTH_KM = 6371;

describe('landing descent', () => {
  it('runs from orbit to Houston and always moves closer', () => {
    expect(cameraAt(0).height * EARTH_KM).toBeCloseTo(20_000, 0);
    expect(cameraAt(1).height * EARTH_KM).toBeCloseTo(60, 3);
    expect(cameraAt(1).lat * 180 / Math.PI).toBeCloseTo(HOUSTON.lat, 6);
    const heights = Array.from({ length: 101 }, (_, step) => cameraAt(step / 100).height);
    heights.slice(1).forEach((height, step) => expect(height).toBeLessThan(heights[step]));
  });

  it('keeps Houston in view all the way down', () => {
    for (let step = 0; step <= 100; step++) {
      const { lat, height } = cameraAt(step / 100);
      const offset = Math.abs(HOUSTON.lat * Math.PI / 180 - lat);
      // A 16:10 window sees about 0.36 of the camera height either side of center.
      expect(offset).toBeLessThan(0.36 * height);
    }
  });

  it('centers every tile level on Houston', () => {
    for (const level of [3, 4, 5, 6, 7, 8]) {
      const { bounds: [west, south, east, north] } = tileBlock(level);
      expect(east - west).toBeCloseTo(4 * 360 / 2 ** level, 6);
      expect((HOUSTON.lon - west) / (east - west)).toBeGreaterThan(0.37);
      expect((HOUSTON.lon - west) / (east - west)).toBeLessThan(0.63);
      expect(HOUSTON.lat).toBeGreaterThan(south);
      expect(HOUSTON.lat).toBeLessThan(north);
    }
  });
});
