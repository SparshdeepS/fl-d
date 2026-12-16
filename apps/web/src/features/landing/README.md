# Houston hospital trip

The landing page offers a short comparison and an optional journey from Earth to Houston. The map, paths, closures and travel times for the comparison ship with the site. No simulator or WebGL context is needed to view them.

| Link | What opens |
| --- | --- |
| [Home](http://127.0.0.1:5173/) | Route preview and access to all five areas |
| [Dry](http://127.0.0.1:5173/#/hospital) | Museum District to Red Duke Trauma Institute |
| [Flooded](http://127.0.0.1:5173/#/hospital/flooded) | Detour, closed segments and change in time |
| [Customize storm](http://127.0.0.1:5173/#/hospital/storm) | Storm controls with the example’s settings |
| [Edit trip](http://127.0.0.1:5173/#/hospital/impact) | Trip endpoints and vehicle |
| [Relief priorities](http://127.0.0.1:5173/#/hospital/relief) | Modeled exposure and vulnerability in the study area |

The last three links use the [integrated simulator](../simulator/README.md). The quick comparison remains fixed when you change its interactive counterpart. **Saved trip** returns to the original example.

## Rebuild the example

With the [simulator environment](../../../../../simulator/README.md) installed and the `medical-center-brays` dataset prepared, run this command from the repository root on macOS or Linux.

```sh
PYTHONPATH=simulator/backend simulator/.venv/bin/python apps/web/scripts/render-hospital-map.py
```

The script runs AquaGrid’s illustrative extreme rainfall preset (`taxday`) for an ambulance, renders the dry and wet street maps at two resolutions and writes `hospital.json`. Update all four WebP files and the JSON together. `npm --prefix simulator/qa run verify:trip` checks the saved values against the running model.

The diagram uses a local projection for the map and SVG paths. Road centerlines, buildings, water, and impervious surface come from the processed simulator region. Flood shading uses predicted grid depths for the saved storm. A dry road segment can overlap the detour. Coral marks the closed segments on the original road path.

The route follows an undirected network with modeled vehicle thresholds. It excludes live traffic, dispatch time, and field conditions. The saved storm is a hypothetical stress test. These results are unsuitable for emergency navigation.

## Other entry points

**Explore Houston** loads Cesium on demand. The globe uses the bundled Natural Earth overview and attributed imagery when available. If rendering fails, the Houston archive image and area chooser remain available. **How it works** includes the interactive inputs diagram. `#/simulate` opens the chooser, `#/zone/<id>` opens a region, and the legacy `#/atlas` and `#/earth` links still resolve.
