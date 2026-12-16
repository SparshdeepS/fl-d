# Flŭd hospital access demo

This update was tested on `codex/flud-hospital-demo` against the `66cbf5e` baseline.

## A one-minute demo

Open [the local site](http://127.0.0.1:5173/) and select **Compare the routes**.

| Time | Show | Explain |
| --- | --- | --- |
| 0–10 s | Dry roads | A simulated ambulance journey from Houston’s Museum District to Red Duke Trauma Institute takes 1 minute 51 seconds. |
| 10–20 s | Flooded | After four hours of heavy rain with 45% drain capacity lost, four road sections close. Water slows the detour to 6 minutes 45 seconds. |
| 20–30 s | Clear drains | Keep the rain and endpoints fixed. Restoring full drain capacity reduces the modeled trip by 3 minutes 2 seconds. |
| 30–38 s | How many buildings lose access? | Of 31,424 buildings, 22,415 lose all modeled ambulance routes to this hospital in the first storm. With clear drains that drops to 11,328. |
| 38–53 s | Customize storm → Restore 45% blockage → Duration 5 h | The integrated 3D model first reproduces the 6 minute 45 second trip. With an additional hour of rain, it finds no route for this ambulance. |
| 53–60 s | Saved trip | These are exploratory scenarios with no live traffic, dispatch time, or field conditions. The results cannot establish that a road is safe. |

For the first four steps, `pnpm --filter web demo:offline` creates one portable HTML file in `output/Flud-judge-demo.html`. The [rebuild instructions](../../apps/web/src/features/landing/README.md) explain how to regenerate the model outputs.

## What changed

- The landing page and methods article introduce the ambulance example. The three time bars select a scenario. The map shares a transparent road and building layer across all three water conditions. The screen can show area-level access on demand.
- The integrated editor accepts `drains=clear` on a validated trip, keeps all other catalog inputs, and can restore the previous blockage. On compact screens the travel time remains visible in the storm panel. Returning from a failed map download preserves the saved condition.
- The simulator keeps three recent interactive results in memory. Keys include the region and the full request. Repeated selections use the existing result. Only the latest queued edit runs. Cancelled requests cannot publish a result. Animation uses the live service, bypassing the cache.
- Tract assignments, building counts and building centers are prepared on demand and reused for the region. Changing the storm still recalculates impact.

## Measurements

A local Chromium run compared the same desktop viewport and warm simulator services with the baseline. File sizes count encoded map images only. They exclude scripts, fonts and the optional 3D renderer.

| Measurement | Baseline | Updated |
| --- | ---: | ---: |
| Desktop home map, bytes | 852,622 | 473,430 |
| Phone home map, bytes | 300,176 | 203,196 |
| Desktop map after visiting every saved condition, bytes | 852,622 | 542,390 |
| Model requests for initial extreme rain plus six alternating Clear Skies and Extreme rainfall selections | 7 | 2 |

The phone variant applies at widths up to 600 CSS pixels. The optional 3D view still downloads the region geometry and initializes WebGL shaders. Load time depends on the device, network and backend.

## Dependencies and verification

The saved data comes from AquaGrid’s prepared `medical-center-brays` region, the `taxday` preset and a second run with `clog=0`. The UI changes require no backend schema changes or new npm packages. The complete stack uses the existing Vite hosts and local APIs. For a combined production build, set `VITE_SIMULATOR_URL=/simulator/` when building the site and serve the simulator at that path with its existing API proxy.

| Check | Result |
| --- | --- |
| `pnpm typecheck`, `npm --prefix simulator/frontend run typecheck` | Passed |
| `pnpm test` | 130 web and 161 Python tests passed. Three optional outage ML test modules skipped in the standard app environment. |
| `npm --prefix simulator/frontend test` | 43 passed |
| `../.venv/bin/python -m unittest discover -s tests` in `simulator/backend` | 29 passed |
| `pnpm contracts:check`, `pnpm openapi:check`, `.venv/bin/python scripts/validate_kit.py` | Passed |
| `pnpm build` with and without the simulator URL, `npm --prefix simulator/frontend run build -- --base /simulator/` | Passed. The optional globe and 3D map have large lazy-loaded bundles. |
| `npm --prefix simulator/qa run verify:trip` | Passed on desktop and emulated touch. Includes a failed road download, saved versus live results, cached restoration and slider input. |
| `node simulator/qa/verify-offline-trip.mjs` | Passed at 1440×900, 390×844 and 320×640 with networking and JavaScript disabled |
| `npm --prefix simulator/qa run verify` | All five regions passed on desktop and emulated touch |
| `node simulator/qa/verify-storm-tracks.mjs` | Five regions passed |
| `node simulator/qa/verify-track-gestures.mjs` and `node simulator/qa/verify-storm-planning.mjs` | Desktop and emulated touch passed |

The browser checks use Chromium and prepared regional data. These are software checks. Independent flood validation, physical phone testing and emergency operations remain outside their scope.
