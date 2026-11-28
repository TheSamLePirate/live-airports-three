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
- [ ] Vérifier le rendu satellites en vrai navigateur (pas headless) ; sinon affiner
      le fallback relief.
- [ ] Continuer PLAN.md : live traffic (feed.ts relay), polish (HUD états offline).
