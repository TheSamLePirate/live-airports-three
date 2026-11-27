# Journal de Progression & Trouvailles

## État actuel
- Scaffold + aéroports réels (micro-étapes 1–2) : `bun index.ts` → http://localhost:3000 (200).
- Micro-étape 3 (relief) : `src/relief.ts` — Mapterhorn terrarium z15, décodé façon black-hole-gpu
  (h = r*256+g+b/256-32768), mesh à sommets colorés (vert bas → brun haut), aplati sur le plan
  de piste (smoothstep flatR→blendR), terrain relatif à l'altitude de l'aéroport. Remplace le
  disque plat une fois chargé; repli sur le disque si échec.
- Satellite/imagerie : NON prêt — Mapterhorn ne donne que le relief; pas d'imagerie atmosphérique
  sans clé (Esri = pas libre; OSM raster = CORS * mais x-blocked côté serveur). Image Copernicus
  Sentinel-2 locale existe mais limitée à Le Bourget. → reste à trancher.

## Trouvailles techniques (Three.js / Bun)
- `bun add` sans package.json installe dans $HOME → package.json d'abord.
- Bun.serve + `import index from "./index.html"` : ok. Serveur black-hole-gpu lu en direct
  (`/runways/*` → `../black-hole-gpu/assets/runways/`), jamais copié.
- Terrarium z15 ~1.2 km/tuile; 512 px; decode = r*256+g+b/256-32768 (porté de usa-ground.ts).

## Prochaine micro-étape
- [ ] Avions 3D sur piste (planes animating along runways) — ou trancher l'imagerie satellite.
