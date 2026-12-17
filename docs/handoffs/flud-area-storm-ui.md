# Houston area selection and storm controls

Local branch `codex/flud-area-storm-ui` starts at `6586ef4`. Publishing is outside this handoff.

## Demo

Run `pnpm dev` with the existing prepared AquaGrid regions. Open [Choose an area](http://127.0.0.1:5173/#/simulate). Hover or focus a map key or row, open Downtown, then choose Storm controls → Extreme. Compare the displayed hospital access count before and after Clear drains. On a phone, tap View map to inspect the results.

The model counts buildings that had a route to the selected hospital under dry conditions and lose it in the simulation. The other two totals use modeled depths above 15 cm. These are illustrative scenarios. No API, model, dependency or contract changes are required.

## Local verification

- Both frontend type checks and builds passed, including the integrated build with `VITE_SIMULATOR_URL=/simulator/` and simulator base `/simulator/`. The lazy 3D bundles still trigger size warnings.
- `pnpm test` passed 130 web and 161 Python tests. Three optional ML modules skipped because NumPy was unavailable in the app environment. `npm --prefix simulator/frontend test` passed 43 tests.
- `pnpm contracts:check` and `pnpm openapi:check` passed.
- Chromium passed the five scripts in `simulator/qa` covering area selection and rainfall controls, hospital trip, zones, track gestures and storm planning. Run `node simulator/qa/verify-area-storm.mjs` for the new regression check. All five regions passed on desktop and emulated touch.
- Reviewed the chooser and English and Spanish simulator layouts across 34 viewport sizes. Mobile results use emulation.
