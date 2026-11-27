# Demande utilisateur (verbatim, résumée)

Créer un visualiseur 3D « live airports » en Three.js (stack simple) :
- aéroports réels montrant des données satellites, le relief LiDAR, les bâtiments OSM,
  les pistes, des avions en direct (données réelles),
- une caméra cinématique de type « réalisateur » observant les atterrissages / décollages,
- rendu AAA.

Réutiliser le projet `../black-hole-gpu` (Bun + WebGPU) dont le mode « airport view »
contient déjà la logique aéroport / satellite-relief / routes / détails / avions 3D et
les assets.

Règles :
- Ne PAS modifier `black-hole-gpu` (lecture seule).
- Travail uniquement dans ce projet (`live-airports-three`).
- Workflow : (1) noter la demande dans un md ; (2) analyser black-hole-gpu ; (3) lister
  ressources / logique / assets / besoins dans un md ressources ; (4) commit git à chaque
  étape ; (5) après l'analyse, créer un plan md pour tout le travail.
