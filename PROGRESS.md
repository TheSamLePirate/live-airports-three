# Journal de Progression & Trouvailles

## État actuel
- Projet live-airports-three : scène 3D « aéroports en direct » (Three.js + Bun).
- Validé dans le navigateur (Playwright headless shell) : caméra cinéma (directeur),
  avions animés, buildings Overture (33 bâtiments, 462 triangles), relief Mapterhorn,
  **post-traitement AAA** : EffectComposer (RenderPass → UnrealBloomPass → OutputPass,
  HalfFloat, ACES) + sun-glow sprite HDR + PCFShadowMap (0.187),
  **sky dome** (gradient shader navy→horizon + glow sun), **HUD live** (shot courant +
  nb d'avions + avertissements offline relief/satellite/buildings).
- **Satellite : KTX2 charge côté JS mais échoue à l'upload GPU en headless (SwiftShader)** —
  le quad reste noir en headless ; en vrai navigateur avec GPU, le pipeline (copié de
  black-hole-gpu) devrait fonctionner. Fallback : tout échec de page → relief complet.

## Trouvailles techniques (bâtiments AAA, 2026-11)
- B1–B3 (PLAN-BATIMENTS-AAA) adaptés à la stack three.js :
  - façades vitrées : fenêtres par travées (3.2 m) et étages (3.1 m), matériaux séparés (glass : rough 0.16 / metal 0.78),
    variation de luminosité par hachage déterministe, seulement à moins de 2.5 km du centre (~32k triangles).
  - acrotères (parapets) sur les toits plats + corniche sous les toits ;
  - toits découpés par type de couverture (tile/metal/flat) avec roughness/metalness adaptées ;
  - dégradé d'AO au pied des murs (vertex color).
- BUG latent corrigé : `mergeGeometries` exigeait les mêmes attributs/index — les toits plats (BoxGeometry indexée)
  mélangeaient avec les formes non-indexées → tout échouait silencieusement ("buildings unavailable").
  Tout est désormais converti en non-indexé (`nr()`), les mansard avec `toNonIndexed()`.
- Résultat : 500 bâtiments, 4 meshes (murs+parapets / tile / metal / windows), ~47.6k triangles, 143k verts, aucun NaN.

## Trouvailles techniques (avions 3D, 2026-11)
- `src/trfc.ts` : parseur TRFC (magic "TRFC", version 1, nv/ni u32, bounds 6×f32, vertices
  10×f32 (pos, normal, material, ao, uv), indices u32). Gzippé (1f8b) pour les .bin Boeing
  et CRJ-FG → décompression via DecompressionStream("gzip").
- Meshes réels (frames ship : x gauche, y haut, z nez, mètres) :
  - a320.bin (non zippé) : 10422 verts, bounds x±17.1, y-3.2..8.4, z-21.1..16.5
  - crj-fg/crj900.bin (gzipé) : 51924 verts, x±12.0, y-3.8..3.3, z-18.2..18.2
  - boeing/b738.bin (gzipé) : 39368 verts, x±17.8, y-3.0..9.9, z-19.6..19.8
  - boeing/b744.bin (gzipé) : 32290 verts, x±32.7, y-5.6..14.4, z-41.1..29.8
  - boeing/b772.bin (gzipé) : 29948 verts, x±30.4, y-5.8..12.4, z-39.1..25.4
  - boeing/b77w.bin (gzipé) : 38937 verts, x±32.4, y-5.8..12.4, z-43.8..30.6
  - Matériaux : 40 fuselage peint, 42 lentilles, 55-58 gear (A320) ; UVs réelles (0..1) →
    1 matériau standard par avion avec map .jpg (sRGB). Boeing : 737-800.jpg / 777.jpg /
    747-400.jpg. CRJ-FG : crj-fg/crj900.jpg. A320 : a320.jpg.
- `src/aircraft.ts` : loadAircraftAssets() (fetch + parse + THREE.TextureLoader, textures en
  sRGB) ; `makeFallbackAsset()` (procedural, secours si charge échoue).
- `src/planes.ts` : createPlanes(runways, assets) — 1 avion par piste (max 3), pool de meshes
  réels cyclés, y = hauteur roues au sol (groundLift = -bounds.lo.y × scale), échelle 1.6.
- index.ts : route `/traffic/*` (black-hole-gpu en lecture seule, comme /earth-surface et
  /runways).
- Headless (SwiftShader) ne crée pas de contexte WebGL → validation = parse TRFC via bun +
  routes HTTP ; rendu réel à vérifier en vrai navigateur.

## Trouvailles techniques
- Overture Maps z14 : `https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-11-18.0/PMTiles/`
  - release list : `?list-type=2&prefix=tiles/&delimiter=/`
  - LFPG tile = `8303 5628` (45 KB) ; 140 features, 0 `roof_shape`, 0 `roof_height`,
    46 `height`, 0 `num_floors`/`roof_material`/`facade_material`/`roof_color` →
    tous les fallbacks (toit 2.4 m, gabled/hipped par ratio hu/hv).
- `src/pmtiles.ts` = copie verbatim de black-hole-gpu (PMTiles v3, direct fetch, sans Worker).
- `src/buildings.ts` : OBB best-area fit (long = u1-u0 >= v1-v0), scène (x=est, z=-nord),
  heading = atan2(uy, ux), y = -north pour les sommets ; `overtureShape` (flat/gabled/hipped/
  mansard/shed/arched), `overtureRoofMaterial`/`overtureWallMaterial` (couleurs).
- Buildings mergeés en 2 meshes (walls + roofs), couleurs vertex par vertex ; hauteur
  mesurée sinon floors*3.2+1 sinon 6 ; toit 2.4 m sinon mesuré (rh < top-1) ;
  filtré > 900 m du centre (empreinte de l'aéroport), plafonné à 500.
- `__setCam` pose fov=50 + updateProjectionMatrix (sinon la fov du director interpolée
  (8.6°) rend la caméra quasi longue-focale). `__holdCam` bypass le director.
- Playwright 1.63 dans ../black-hole-gpu (chromium headless shell 153) ; scripts de
  capture copiés en `.cjs` dans black-hole-gpu (son package.json est "type": "module").

## Prochaine micro-étape
- [ ] Vérifier le rendu des avions (meshes réels) + post-traitement en vrai navigateur
      (SwiftShader headless ne crée pas de contexte WebGL).
- [ ] Continuer PLAN.md : live traffic (feed.ts relay), polish (HUD états offline).
