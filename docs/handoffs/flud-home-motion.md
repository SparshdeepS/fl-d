# Flûd homepage motion

The local branch `codex/flud-area-storm-ui` adds this interaction on top of `1bb7fdb`. Start with `pnpm dev` and open [Home](http://127.0.0.1:5173/).

## Try it

Move across the headline, then across the yellow detour near the Museum District. The circle shows the matching dry streets and route. Select **Dry roads** to reverse the lens. **Compare the routes** opens the original three scenarios. Enter, Space and touch operate the time buttons even with reduced motion enabled.

## Integration

- `HomeIntro.tsx` and `home-motion.css` handle the waterline, ripples and inspection lens. The intro stops responding while a dialog is open. `Landing.tsx` still controls the optional globe journey.
- `HospitalTrip.tsx` and `hospital-trip.css` share the map geometry and saved route artwork. `HospitalTrip.test.tsx` checks deferred loading and both paths. The landing README documents the controls.
- No new dependencies or API calls. Both travel times and paths use the existing saved Houston simulation. No changes to the model or operational claims.

## Verification

- `pnpm typecheck`, `pnpm test` and `VITE_SIMULATOR_URL=/simulator/ pnpm build` passed. 131 web and 161 Python tests passed. Three optional ML modules skipped for missing NumPy in the app environment. The existing lazy globe bundle still triggers a size warning.
- `pnpm --filter web demo:offline`, `node simulator/qa/verify-offline-trip.mjs` and `node simulator/qa/verify-hospital-trip.mjs` passed with the corresponding local environments.
- Local Chromium exercised keyboard controls, both lens directions, dialogs, scrolling, route navigation and reduced motion. Emulated touch passed at widths of 320, 390 and 768 pixels. Automated geometry checks covered 270 viewport combinations. Physical devices and other browser engines remain unverified.
- A 160-move Chromium sweep after initial hover measured a median 16.7 ms between frames, zero layout recalculations and no additional requests. Hardware and browser conditions affect results.
