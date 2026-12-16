# Simulator hand-off

EarthLab includes the [AquaGrid flood simulator](../../../../../simulator/README.md).
After setup, `pnpm dev:integrated` runs it alongside the atlas and connects the
selected Houston zone. Zones live in `../earth/zones.ts`.

## Plug a simulator in

1. Run the simulator somewhere this browser can reach.
2. Add its URL to the repository-root `.env`:

   ```bash
   VITE_SIMULATOR_URL=http://localhost:8080/
   ```

3. Restart the web dev server. Choosing a zone opens the simulator
   full-screen at `/#/zone/<zone-id>`.

Without `VITE_SIMULATOR_URL`, the [saved example](../landing/README.md) works
with local assets. Individual zone links provide an offline example link, the
zone’s dimensions and coordinates, and connection details.

A trip tool URL opens the Medical Center dataset and adds `preset`, `vehicle`,
`hospital`, `dest` (the neighborhood of origin) and `panel` to the usual query.
The map checks each ID against the selected dataset. Invalid links show normal
regional controls. Region navigation and the versioned zone message are unchanged.

The connected host provides **Saved trip** for the example and **Home** for
regular area links. Each zone gets a fresh iframe and readiness state.
If the simulator reports an error or takes over 12 seconds, the host offers
**Offline example** and **Retry connection** while continuing to listen.
A ready message resends the zone once, covering simulators
whose message listener starts after the iframe load event. The background is
inert while the connected dialog is open; keyboard focus stays within its controls.
Zone changes and unmounting clear connection/copy timers. Only the configured
origin and the current iframe can send accepted messages.

## What the simulator receives

**Query parameters** on its URL (any existing parameters are kept):

| Parameter | Example | Meaning |
|---|---|---|
| `zone` | `downtown-buffalo-bayou` | Stable zone id |
| `name` | `Downtown & Buffalo Bayou` | Display name |
| `bbox` | `-95.43,29.735,-95.335,29.79` | west,south,east,north (WGS84 degrees) |
| `center` | `-95.3825,29.7625` | lon,lat |
| `v` | `1` | Contract version |

**A message** posted to the iframe after it loads, with `targetOrigin` set to the simulator's origin:

```json
{ "source": "earthlab", "type": "zone", "version": 1,
  "zone": { "id": "downtown-buffalo-bayou", "name": "Downtown & Buffalo Bayou",
            "bbox": [-95.43, 29.735, -95.335, 29.79], "center": [-95.3825, 29.7625] } }
```

## What the simulator can send back

Use `window.parent.postMessage(message, "*")` or the EarthLab origin. EarthLab only accepts these
messages, and only from the simulator's own origin and iframe:

| Message | Effect |
|---|---|
| `{ "source": "simulator", "type": "ready" }` | Hides the "Connecting…" notice |
| `{ "source": "simulator", "type": "status", "message": "Loading terrain…" }` | Shows a short status line (max 200 chars) |
| `{ "source": "simulator", "type": "exit" }` | Closes the simulator and returns to the zones |

The iframe is sandboxed with `allow-scripts allow-same-origin allow-forms allow-popups allow-pointer-lock allow-downloads`.
If the simulator sends `X-Frame-Options: DENY` or a restrictive `frame-ancestors` CSP, it cannot be
embedded; use the "Open in new tab" link, which carries the same query parameters.

## Labelling

Per `docs/01-PRODUCT.md`, the simulator must label its output as hypothetical or exploratory
unless it is validated. EarthLab's globe imagery is a display layer only.

## Audit verification

The simulator audit passed frontend type checking, all 62 frontend tests, and the
production build. Temporary Playwright checks passed nine groups: disconnected
editor navigation, tablet layout, current-zone handshake, modal focus containment,
fresh per-zone status/frame, delayed readiness and retry, rejected message sources,
exit cleanup, and absence of runtime errors. Desktop and tablet captures were
inspected twice; the selected-bounds diagram was refined to preserve the area's
approximate aspect ratio. Live simulation physics and third-party output remain
outside this host's validation.
