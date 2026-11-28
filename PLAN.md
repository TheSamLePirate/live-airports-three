# Plan — live-airports/three (Three.js, Bun)

## Objectif
Visualiseur 3D « live airports » AAA : aéroports réels (satellites + relief LiDAR +
bâtiments OSM + pistes), avions en direct (ADS-B/OpenSky), caméra « réalisateur » qui
observe atterrissages/décollages.

## Principes
- Bun.serve + HTML natif (pas de Vite/webpack). Three.js (WebGL 2).
- black-hole-gpu = source de vérité (assets + logique), lecture seule.
- Données altitudes : max(H, 0) + N (EGM2008) — sauf ArcticDEM/REMA/HMA 8 m (déjà ellipsoïdales).
- Réutiliser runways v1 (tuiles 29 MB), traffic (.bin/.jpg), earth-surface, detail (KTX2), DEM.

## Micro-étapes (incrémentales)
1. Scaffold : Bun + Three.js, serveur `index.ts`, scène minimale (globe + skybox + liseré).
2. Pistes : loader tuiles `assets/runways/v1/*.json` → meshes pistes/taches ; choix aéroport au hasard ou via `?ident=`.
3. Satellite + relief : calque orthophoto (Mapterhorn, remplace Terrarium) + DEM/relief ; orthophoto Web Mercator + per-tile heights.
4. Bâtiments OSM : BD TOPO France / OpenFreeMap OSM — B1 (silhouette toiture), B2 (matériaux/façades), B3 (ombres exactes).
5. Avions 3D : meshes `assets/traffic/*.bin` + `a320.jpg` ; logique landing/runway-phase/atc/feed → atterrissages + décollages animés. **[partiel]** — meshes réels chargés (A320, CRJ-900, Boeing 737-800/747-400/777/777W) + textures .jpg via `src/aircraft.ts` (parseur `src/trfc.ts`, route `/traffic/*`) ; `src/planes.ts` remplacé par la boucle takeoff/landing sur les meshes réels ; `makeFallbackAsset()` en secours ; logique landing/runway-phase/atc/feed encore à porter.
6. Caméra cinématique : port `src/cine/airport.ts` (`AIRPORT_SHOTS`, pures) → eye/aim/up/field out par shot ; séquence réalisateur (tower/threshold/touchdown/rotation/climbout/lineup/wing/chase/cockpit/drone).
7. Live traffic : relay `stream.samlepirate.org` (ou localhost) via `feed.ts` ; mise à jour 15 s air / 10 s sea.
8. Polish AAA : post-traitement (bloom, tone mapping ACES), ombres PCF, atmosphère, UI aéroport/shot, états offline.
9. Tests : `bun test` (unit — logique pure), smoke e2e via `?ident=` headless.

## Livrables
- `index.ts` + `src/**` Three.js, `README.md`, `PROGRESS.md`, `REQUEST.md`, `RESOURCES.md`, `PLAN.md`.
