# Journal de Progression & Trouvailles

## État actuel
- **Scaffold** (`cbffb66`) : scène Three.js + Bun.serve, HUD.
- **Aéroports réels** (`283028b`) : géométrie des pistes/taxiways/terminaux depuis `assets/runways/v1` (1011 tuiles).
- **Relief lidar** (`ed5a884`) : maillage Mapterhorn z15 + masque d'aplanissement (plan de piste).
- **Satellite** (`f872805`) : ground Sentinel-2 ktx2 (Le Bourget/Cévennes) via pipeline black-hole-gpu.
- **Avions 3D** (`ca4cf76`) : takeoff/landing loop par piste (jusqu'à 3).
- **Caméra cinéma** (`1cd18a8`) : porte du director de black-hole-gpu (rig + airport director), modes Cinema/Auto (défaut Cinema), cockpit cache l'avion filmé.

## Trouvailles techniques (Three.js / Bun)
- `Bun.serve({ port, routes: { "/": index }, fetch(req) {...} })` — index.html importé.
- `three@0.187.0` : KTX2Loader + basis transcoder wasm/js servis depuis `node_modules/three/examples/jsm/libs/basis/`.
- Relief : `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp` (512px, CC BY/CC0/OGL, CORS *). Terrarium decode = `r*256+g+b/256-32768`.
- `src/rig.ts` + `src/director.ts` : port exact de `black-hole-gpu/src/cine/{rig,airport}.ts` (purs, testables).
- `planes.ts` expose `{ group, update, planes: Plane[] }` ; `Plane.prev` = position précédente (pour la vitesse).
- Camera : `director.step(dt, way, place, L)` → `{ eye, aim, up, fov, cut, shot }`. Cut → snap ; sinon lerp exp.
- `?cam=cinema|auto` (défaut cinema) — `AirportDirector.mode`.
- `?ident=LFPG` (défaut) — aéroport affiché.

## Prochaine micro-étape
- [ ] Vérifier en navigateur réel : cinéma + satellite + 3D ; corriger le cockpit (la géométrie de l'avion peut rester mal cadrée).
- [ ] OSM buildings B1–B3 (`src/buildings.ts`).
- [ ] UI/HUD : nom piste, phase (approche/roulage/décollage), fps.
- [ ] `bun test` unit + e2e smoke.
