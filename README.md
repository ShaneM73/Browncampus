# December 13 at Brown

**[Launch the app](https://shanem73.github.io/Browncampus/)**

An interactive 3D documentary about the mass shooting at Brown University on December 13, 2025: the place, the night that followed, the investigation and the year since.

No violence is shown and no person is depicted. The gunman is not named in the app, and the lecture hall interior is an illustration, not a floor plan.

## Run it

The page loads its data with `fetch`, so open it through a web server, not by double-clicking the file:

```sh
python3 -m http.server 8000
```

Then visit <http://localhost:8000>. There is no build step. It needs an internet connection for three.js and the fonts, and a browser with WebGL 2.

## Files

| File | What it is |
| --- | --- |
| `index.html` | Page, story text, chapters, camera positions and route data |
| `world.js` | 3D world: terrain, buildings, streets, lecture hall, lighting, route |
| `campus.json` | Terrain heights, building outlines, streets and trees |
| `ground.png` | Mask of campus paths, parking lots and lawns |

## What is real and what is not

- **Measured:** terrain, about 2,000 building outlines, campus building heights, streets, campus paths, lawns and trees.
- **Estimated:** facades, roofs, window patterns and many house heights.
- **Inferred:** the lines between reported camera sightings on the route, and the exact spot where the rental car was parked.
- **Invented:** the other cars, emergency vehicle positions, the building entrance and sign, and everything inside the lecture hall.

News sources are linked in the app's chapters and its "Sources and limits" chapter.

## Data credits and licenses

The MIT license in this repository covers the code. It does not cover the map data:

- Building outlines, streets and trees in `campus.json` are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). If you share a changed version of that data, the ODbL applies to it.
- Terrain comes from the USGS 3D Elevation Program.
- Campus paths, parking lots and lawns in `ground.png` come from Brown University's public GIS layers.
- These layers and the lidar building heights were collected by [brown3d](https://github.com/noahfinkelstein/brown3d), which had no license file when the data was taken. Check with its author before reusing them more widely.
- State outlines come from the US Census Bureau, through [us-atlas](https://github.com/topojson/us-atlas).

This is an independent project, not affiliated with Brown University.
