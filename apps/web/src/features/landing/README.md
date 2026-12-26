# Houston hospital trip

The landing page offers a short comparison and an optional journey from Earth to Houston. The map, paths, closures and travel times for the comparison ship with the site. No simulator or WebGL context is needed to view them.

| Link | What opens |
| --- | --- |
| [Home](http://127.0.0.1:5173/) | Route preview and access to all five areas |
| [Dry](http://127.0.0.1:5173/#/hospital) | Museum District to Red Duke Trauma Institute |
| [Flooded](http://127.0.0.1:5173/#/hospital/flooded) | Detour, closed segments and change in time |
| [Clear drains](http://127.0.0.1:5173/#/hospital/clear-drains) | The same storm with full drainage capacity |
| [Customize storm](http://127.0.0.1:5173/#/hospital/storm) | Storm controls with the example’s settings |
| [Edit trip](http://127.0.0.1:5173/#/hospital/impact) | Trip endpoints and vehicle |
| [Relief priorities](http://127.0.0.1:5173/#/hospital/relief) | Modeled exposure and vulnerability in the study area |

The last three links use the [integrated simulator](../simulator/README.md). When you select **Clear drains**, these tools carry the zero-blockage setting into the editor. [Try the editor with clear drains](http://127.0.0.1:5173/#/hospital/clear-drains/storm). **Saved trip** returns to the original comparison.

## Present the example

On the homepage, move a mouse across the flood map to see the same streets
on dry roads. Select **Dry roads** to reverse the comparison. The two time
buttons switch the whole map with a click, tap, Enter or Space. Reduced
motion disables the lens and ripples while keeping both buttons available.
Both routes and times come from the saved example. The first comparison
loads the alternate map locally without calling the simulation API.

1. Open the [saved trip](http://127.0.0.1:5173/#/hospital). In the saved example the ambulance takes 1 min 51 s on dry roads.
2. Choose **Flooded**. After four hours of rain at 75 mm/h with 45% drain capacity lost, the model closes four segments of the dry route. The detour takes 6 min 45 s.
3. Choose **Clear drains**. The model changes only drain blockage. The new trip takes 3 min 43 s and three segments stay closed.
4. Open **How many buildings lose access?** to compare the buildings that lose every modeled ambulance route to the selected hospital. This is a count of buildings in the study area. It does not measure people in need or the hospital’s operating status.
5. In the integrated build, choose **Customize storm** and **Restore 45% blockage**. Move **Duration** from four to five hours. The model can no longer find a route for this ambulance between the same endpoints.

For a portable backup, install the web dependencies and run `pnpm --filter web demo:offline` from the repository root. Open `output/Flud-judge-demo.html` directly in a browser. The single file contains the three saved views, images, fonts, attribution and area comparison. It works with JavaScript and network access disabled. Editing a storm requires the integrated simulator.

## Rebuild the example

With the [simulator environment](../../../../../simulator/README.md) installed and the `medical-center-brays` dataset prepared, run this command from the repository root on macOS or Linux.

```sh
PYTHONPATH=simulator/backend simulator/.venv/bin/python apps/web/scripts/render-hospital-map.py
```

The script runs AquaGrid’s illustrative extreme rainfall preset (`taxday`) twice for the same ambulance, replacing only `clog` with zero on the second run. It writes `hospital.json`, a shared transparent street and building layer, and three ground layers. Each layer has a desktop and phone version. Update the eight WebP files and the JSON together. `npm --prefix simulator/qa run verify:trip` checks the saved values against the running model.

The diagram uses a local projection for the map and SVG paths. Road centerlines, buildings, water, and impervious surface come from the processed simulator region. Flood shading uses predicted grid depths for the saved storm. A dry road segment can overlap the detour. Coral marks the closed segments on the original road path.

The route follows an undirected network with modeled vehicle thresholds. It excludes live traffic, dispatch time, and field conditions. The saved storm is a hypothetical stress test. These results are unsuitable for emergency navigation.

## Other entry points

**Try the simulator** scrolls to **Open flŭd** at the end of the page, which opens the area chooser. **Explore Houston** stops at the globe. Scrolling moves the camera from orbit to Houston along one fixed path. `landingGlobe.ts` draws it in WebGL2 without Cesium.

The globe starts loading 0.6 seconds after the page opens, or on the first scroll when the browser asks to save data. Two bundled images under 200 KB each cover the whole trip. NASA Blue Marble tiles from the USGS service and the full Houston photos then fade in over them. Scrolling never waits for a download. If USGS is unreachable the bundled images stay in view. If WebGL2 is unavailable the page shows a still Earth and the Houston photo.

**How it works** includes the interactive inputs diagram. `#/simulate` opens the chooser, `#/zone/<id>` opens a region, and the legacy `#/atlas` and `#/earth` links still resolve.
