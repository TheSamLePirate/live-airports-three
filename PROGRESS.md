# Journal de Progression & Trouvailles

## État actuel
- Project init (git, Bun 1.3.14, three 0.187.0).
- Scaffold ok : `index.ts` (Bun.serve + `index.html` import), `src/main.ts` — scène aéroport
  minimale (piste, taxiway, apron, terminal, tour, avion statique, caméra orbite lente).
- Serveur HTTP 200 vérifié via `curl http://localhost:3000/`.

## Trouvailles techniques (Three.js / Bun)
- `bun add three` échoue silencieusement sans `package.json` (s'installe dans $HOME) →
  créer `package.json` AVANT `bun add`.
- `Bun.serve` + `import index from "./index.html"` + `routes: { "/": index }` : ok (trois 0.187.0).
- `renderer.shadowMap.enabled` + `PCFSoftShadowMap` : ok. `ACESFilmicToneMapping` : ok.
- Pas de `timeout` binaire disponible (shell zsh) → lancer serveur en background + `kill`.

## Prochaine micro-étape
- [ ] Charger les vrais aéroports (`assets/runways/v1/*.json` depuis black-hole-gpu) — vue aéroport.
