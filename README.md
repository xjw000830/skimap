# Ski Prep page

A local web page for 5 Colorado resorts (Eldora, Winter Park, Copper, A-Basin, Steamboat):

- **Weather** tab (first tab): one graph per resort, all on one time line and one scale, for the whole weather.gov
  forecast (about 7 days). Parameters overlap in the graph: snow = blue bars, temperature = orange line with dots
  (day highs, night lows), wind = purple band (lower edge steady wind, upper edge gusts; number = day's top gust from
  25 mph), clouds = grey area (higher = more cloud). Buttons at the top switch each one on or off (remembered).
  Night hours are shaded in the time header. Snow: weather.gov gives 6-hour blocks; each number is the TOTAL for its
  block, not per hour. Hover = all values for one hour; click = weather.gov text for that day or night.
- After a change in `server.py` or `sources.py`, restart the server; the page shows a warning if weather data are from old code.
- **3D map** (Eldora, Winter Park, Copper): a map drawn from data (see "Drawn 3D map" below). Open runs are
  colored by difficulty, closed runs and lifts are thin grey. Hover a run for its status; click it (or a list row)
  to select it. Drag to move, scroll to zoom, Cmd + drag (or right-drag) to turn and tilt, Q / E to turn.
- **Topo** map (A-Basin and Steamboat, until they get 3D data): OpenStreetMap run/lift lines on a relief map.
  Open = colored by difficulty; closed = thin grey. Map style can be changed (relief, USGS topo, satellite).
- **Search** box (key `/`): type a run or lift name; press Enter or click a row to highlight it on the map.
  `Esc` clears it. "Open now / All" filters the list.
- **Right column**: the `›` handle on the map's right edge (or key `L`) hides it, so the map gets the full width;
  `‹ Runs & lifts` shows it again. The page remembers the choice. Key `/` also shows it.
- **Side bar** weather: one line (now, wind, snow next 7 days) and a button to the Weather tab.
- **Refresh** button (or key `R`) fetches new data now. Otherwise data are cached for 10 minutes.

## Start

Double-click `Start Ski Prep.command`, or run:

    python3 server.py

Then open http://localhost:8765. Only Python 3 is needed (no extra packages). The programs in `tools/` also need numpy, scipy, Pillow and shapely.

## Public page

https://xjw000830.github.io/skimap/ is the same page as plain files. A GitHub job (`.github/workflows/publish.yml`)
runs `build_site.py` every 15 minutes by day and every hour at night, then publishes the result with GitHub Pages.
It also runs after each push to `main`. GitHub may start a timed job late, so look at the "Updated" time. The page
warns when its data are more than 3 hours old. Here the Refresh button loads the newest published data.
GitHub switches timed jobs off when the repository has no activity for 60 days; switch them on again under "Actions".

## On a phone

- Put it on the home screen: in Safari, Share › Add to Home Screen. Open it from there, then tap "Save all maps on this
  phone" under the run list (the home-screen app and Safari keep separate copies; Safari may delete its copy after
  7 days without a visit).
- One finger moves the 3D map; two fingers zoom, turn (twist) and tilt (both up or down). Tap a run for its status.
- Arrow button: blue dot = you, light circle = accuracy, small pointer = the direction you face (iPhone compass, else
  the direction you move). The box at the top names the nearest run or lift, its status and the ground height. Tap once
  more to turn it off. Dragging the map stops the centring; tap the button to centre again. Grey dot = no news for 30 s.
- The position is used only inside the page and is sent nowhere. The page cannot follow you while the phone is locked.
- In a test with made-up positions on Copper's runs (8 m GPS error), the named run was right 94% of the time; the
  others were mostly near crossings or between runs side by side.
- Without signal: `web/sw.js` serves the saved page, maps and last status (the page shows the age). The background of
  the topo maps (A-Basin, Steamboat) is not saved; their runs and lifts are.
- `sw.js` runs only on the public page, not on port 8765, so edits show at once there. `build_site.py` writes the
  versions into it; phones then load only what changed.

## Data sources

| Data | Source |
|---|---|
| Lift/run status, Winter Park, Steamboat, A-Basin | `mtnpowder.com/feed?resortId=…` (the resorts' own report feed) |
| Lift/run status, Eldora, Copper | `api.eldora.com` / `api.coppercolorado.com` (`/api/v1/dor/drupal/lifts`, `/trails`, `/snow-reports`) |
| Run/lift shapes | OpenStreetMap via Overpass API, saved in `data/osm_*.json` |
| Weather | `api.weather.gov` points → forecast (day/night text), hourly (short text), grid data (hourly temperature, feels-like, wind, gusts, sky cover, snowfall blocks) |

## Files

- `server.py` – local web server and cache
- `build_site.py` – writes the public page as plain files (same answers as `server.py`)
- `sources.py` – reads the resort feeds and weather.gov
- `matcher.py` – matches resort names to OSM names (exact → aliases → variants → close spelling)
- `aliases.json` – hand-made name links for names that differ a lot. Add one here if a run is "not on map".
- `resorts.py` – resort list, map area, weather point
- `fetch_osm.py` – re-download run shapes (once per season): `python3 fetch_osm.py`
- `tools/` – builds the 3D map data (see "Drawn 3D map"); `tools/terrain.py` holds the shared ground helpers
- `trailmaps/<resort>/<map>/source.*` (only on the owner's computer; copyrighted, so not in the repository) – the resorts' own painted maps (PDF or image), only to look at when a run is
  placed by hand. The program does not read them.
- `web/app.js` – the page: tabs, weather graphs, list, topo map (Leaflet; leaflet-rotate for the rotation)
- `web/map3d.js` – the 3D map (three.js); loaded only when a resort with 3D data is opened
- `web/sw.js` – keeps the page and maps on the phone for use without signal
- `web/places.json` – peaks, bases and area names on the 3D map

## Trail map sources

| Resort | Map(s) | Source |
|---|---|---|
| Copper | main, Copper Bowl, Spaulding | PDFs from the user (resort website) |
| Eldora | mountain | PDF from the user |
| Winter Park | mountain | PDF from the user |
| A-Basin | Frontside & Beavers, Zuma Bowl | arapahoebasin.com/trail-maps (PDF, two parts cut by `clip`) |
| Steamboat | mountain | steamboat.com mountain report (2400 px image, 2026-27) |

## Notes

- About 95% of resort items match an OSM shape. The rest (mostly learning carpets and small
  park features) show a "not on map" tag in the list.
- Weather is for one weather.gov grid point per resort (about 2.5 km cell). Its elevation is shown on the page.

## Drawn 3D map (web/map3d.js)

An original map drawn from data instead of the resort's painting, so every run is exact:
terrain from elevation tiles (AWS Terrain Tiles, Terrarium format), runs and lifts from OpenStreetMap,
status live from the resort. The page draws it in WebGL (three.js): flat snow shading with the sun at the
viewer's front-left, faint contour lines, ridge lines, forests from OpenStreetMap forest areas (thinner in
glades; trees appear when zoomed in), run lines with a white edge, names with the resort's difficulty sign
placed in the straightest free stretch of each line, and red blocks for lifts. Only runs and lifts on the
resort's own list are drawn.

Add a resort (its bbox and bearing must be in `resorts.py`):

1. `python3 tools/fetch_dem.py <resort>`: downloads the elevation tiles to `data/dem/<resort>/`.
2. `python3 tools/fetch_base.py <resort>`: ski area boundary, buildings, parking lots and roads from
   OpenStreetMap, to `data/base_<resort>.json`.
3. `python3 tools/gen_3d.py <resort>`: builds `web/gen/<resort>_3d/` (forest areas are cached in `data/wood_<resort>.json`).
4. Optional, when OpenStreetMap differs from the resort's map (needs step 3 once, for the terrain):
   - `data/edits.json`: OSM pieces to drop, to show without status, or to draw as a zone;
   - `data/trace_spec.json` + `python3 tools/trace_runs.py <resort>`: runs that OSM lacks, placed from the
     painted map ("along a lift", "between two runs", "down the fall line", "around learning lifts");
   - `python3 tools/edit_geo.py <resort>`: writes `data/geo_<resort>.json` (OSM + edits + traced runs, and
     Upper/Lower runs cut in two). The server and gen_3d use this file when it exists. Then run step 3 again.
5. `python3 tools/gen_base.py <resort>`: puts the base areas on the terrain (`web/gen/<resort>_3d/base.json`).
6. Restart the server. The page uses the 3D map for every resort that has this folder.
7. Optional: add its peaks, bases and area names to `web/places.json` (see the comment in that file).

Notes:
- Forest: a hole in an OpenStreetMap forest is a clearing, except a hole over 0.5 km2 holding 5 or more runs.
  That is a mapper cutting the whole ski area out of the forest (Eldora), so the forest stays and only the run
  corridors are cleared.
- Glades are lines or zones as the resort's painted map draws them. A zone is a dashed outline (run color,
  grey when closed) over the trees, with the name along its fall line; the forest inside is thinner.
- Upper/Lower: when the resort lists "X (U)" and "X (L)" with their own status but OSM has one run X, the run is
  cut where another run or lift crosses it, nearest to half way (tools/edit_geo.py prints each cut).
- Traced runs are hand placed, so they are about right, not exact. Not on the painted maps, so not drawn:
  Copper's Bucksaw, Kid's Arena, Tubing Hill, Easy Road Traverse; Eldora's Caribou Crossing.
- Night lift status: after the lifts stop, Winter Park's feed says "Closed" for every lift. Its StatusId still
  tells them apart (0 = runs today, stopped for the night; 1 = closed all day, as the green and red dots on the
  resort's site). Stopped-for-the-night lifts count as open, with a note under the counts.
- Labels: each label belongs to a ground point and keeps its size. While the map moves, every label follows its point
  and turns with its run in each frame (no stretching). The places are checked a few times a second during the move: a
  label that still fits stays; only labels that no longer fit fade out, and new ones fade in.
- Parking lots: grey with a dark edge and white rows of cars; a blue "P" sign with the OSM name when zoomed in.
- Copper's Upper/Lower Enchanted Forest follow the painted map (one above the other between Hallelujah Ridge and
  Wheeler Creek), not OSM: the "region" placement in data/trace_spec.json.
- Base areas: buildings are drawn 1.5x their real height (painted maps also enlarge them); the boundary is the
  OSM `landuse=winter_sports` outline.
- `aliases.json` may name OpenStreetMap ids ("way/123") when the resort splits one long OSM run into parts
  (Winter Park's Village Way: Bowl, Switchyard, Switchyard to Mountain Road, Mountain Road, Tunnel to Parkway,
  Parkway Bypass; split at the Switchyard run, High Lonesome Express, the tunnel and Upper Parkway).

Map data © OpenStreetMap contributors (Open Database License). Elevation: AWS Terrain Tiles. Forecast: National Weather Service.
This is a personal project. It is not made or checked by the resorts: always follow the signs and ropes on the mountain.
