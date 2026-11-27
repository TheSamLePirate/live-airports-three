# Ressources récupérées dans `black-hole-gpu` (lecture seule)

## Assets (disque)
- `assets/runways/raw/airports.csv` (86 259 lignes) : FAA — id, ident, type, name, lat/lon, elevation_ft, continent, iso_country, iso_region, municipality, scheduled_service, icao/iata/gps/local code, wikipedia…
- `assets/runways/raw/runways.csv` (48 346 lignes) : FAA — id, airport_ref, length/width ft, surface, lighted, closed, LE/HE ident/lat/lon/elevation/heading/displaced threshold.
- `assets/runways/v1/` (29 MB, 1011 tuiles `t-<i>_<j>.json` + `index.json`, `idents.json`, `names.json`) : format compact world — `[ident, icao, iata, name, type, lat, lon, elevM, municipality, scheduled, [[le_x, le_y, he_x, he_y, lengthM, widthM, heading, elev, lighted, closed, surface, displaced]], [runway titles]]`. Positions en coordonnées Lambert/mercator locales (x/y en dm ?). Chargé par `src/world/runways.ts`.
- `assets/traffic/` (19 MB) : `.bin` binaires des véhicules/bâtiments (a320, crj900, cargo, gu-* tours, tanks, tugs…) + `.jpg` — meshes/textures utilitaires (not aircraft 3D themselves).
- `assets/dem/` (2,1 GB) : DEM global (relief) — voir `src/world/terrain.ts`.
- `assets/earth/` (124 MB) : globe Terre (textures/couches).
- `assets/earth-surface/` (31 MB) : Sentinel-2 / WorldCover (CC BY 4.0) + `regions.json` + `manifest.json`.
- `assets/detail/` (1,6 MB) : KTX2 — asphalt, grass, gravel, rock, soil (détail de surface aéroport).

## Logique réutilisable (src/)
- `src/cine/airport.ts` (~373 lignes) : `AirportShot`, `AIRPORT_SHOTS`, `AirportMode`, `AIRPORT_MODES` — cinéma/planificateur de shots (tower, threshold, touchdown, rotation, climbout, lineup, wing, chase, cockpit, drone). Fonctions pures : eye/aim/up/field out depuis runway + aircraft. Base de la caméra « réalisateur ».
- `src/controller/airportview.ts` (~534 lignes) : mode vue aéroport — cinématique, liée à `cine/airport.ts` + traffic.
- `src/traffic/` : `landing.ts`, `runway-phase.ts`, `airport-activity.ts`, `feed.ts` (ADS-B/OpenSky relay via `server/traffic.ts`), `focus.ts`, `timeline.ts`, `livery.ts`, `boeing.ts`, `atc.ts`, `profile.ts`, `ground-path.ts`, `attachments.ts`, `attitude.ts` — cycle atterrissage/décollage, fil en direct.
- `src/system/national.ts` : pipeline Terre de Kerr — footprint, orthophoto URL (Web Mercator), heights par tuile, credit. Voir `docs/DATA-SOURCES-MONDE.md` (23/10/2026) : Mapterhorn remplace Terrarium partout ; vérif CORS/licence ; exceptions à +N EGM2008 (ArcticDEM, REMA, HMA 8 m déjà ellipsoïdales — ne pas ajouter N).
- `src/world/runways.ts`, `src/world/terrain.ts` : chargement tuiles aéroports/relief.
- Docs à suivre : `docs/PLAN-AEROPORT-AAA.md` (V6–V11 done ; V12 e2e mini pending), `docs/PLAN-BATIMENTS-AAA.md` (B1–B3 pending), `docs/PLAN-AEROPORTS.md`, `docs/PLAN-MONDE.md`, `docs/AAA-PROGRESS.md`, `docs/DATA-SOURCES-MONDE.md`, `docs/ANALYSE-IGN-LIDAR.md`.

## Serveur / données directes
- `server/traffic.ts` : relay ADS-B/OpenSky (planes + ships), attribution conservée.
- `src/traffic/feed.ts` : asks périodiques 15 s / 10 s (air 120 km, sea 60 km), focus-jump 10 s, historique 15 min.

## Besoins pour live-airports/three (Three.js, WebGL)
- Three.js (WebGL 2) + Bun.serve avec HTML natif.
- Réutiliser assets `runways` (fichier par tuile) + `earth-surface` + `detail` ; copier/symlink `black-hole-gpu/assets`.
- Réécrire la logique cinéma/traffic en Three.js (pas de WebGPU ici — Three.js WebGL 2).
- Données live : même relay `stream.samlepirate.org` (ou localhost), par `src/traffic/feed.ts`.
- LiDAR/relief : tuiles DEM (copier `assets/dem`) ; orthophotos Mapterhorn (remplacer Terrarium).
- Bâtiments OSM (BD TOPO France / OpenFreeMap OSM) — B1–B3 à faire.
- Avions 3D : meshes `assets/traffic/*.bin` + `a320.jpg` (textures) + logique landing/runway-phase/atc.
