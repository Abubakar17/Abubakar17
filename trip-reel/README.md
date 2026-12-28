# Trip reel

Turn the places you went this year into a vertical map video: pick cities and how you travelled between them, add photos and music, preview, then save an MP4 (1080 × 1920).

It is a static page with no accounts or server. Trips, photos and songs are kept in the browser on your device and are never uploaded; a content security policy blocks the page from sending data to any other site. Serve the folder from any web host, or locally with `python3 -m http.server`.

- `js/geo.js` map data, town search · `js/routes.js` road and rail routing · `js/map.js` globe drawing · `js/film.js` timeline and scenes · `js/music.js` soundtracks · `js/export.js` MP4 encoding · `js/app.js` the page
- `tools/build-data.js` rebuilds `data/`

Plane distances are great-circle. Train, car and bus distances follow a simplified world road and rail map, so they are estimates. Boats are drawn as a direct line.

**Credits:** towns from [GeoNames](https://www.geonames.org) (CC BY 4.0) via `all-the-cities`; coastlines, roads, railways and lakes from [Natural Earth](https://www.naturalearthdata.com) (public domain); [Mediabunny](https://mediabunny.dev) and its AAC encoder (MPL-2.0) in `vendor/`; Sofia Sans typefaces (OFL).
