# Règles de Développement & Mémoire Persistante (Projet Bun + Three.js)

## 1. Règle d'Or : Zéro Travail Perdu (Anti-Compactage)
- **Ta réflexion interne (`thinking`) est éphémère** et sera effacée lors du compactage du contexte (64k).
- **N'écris JAMAIS de longs blocs de code ou d'analyses uniquement dans ta réflexion.**
- **Persiste immédiatement sur disque** : dès que tu explores une API (`three`, `bun`, etc.) ou prends une décision technique, écris le résultat dans `PROGRESS.md` ou directement dans un fichier source/prototype.
- **Règle d'action :** Maximum 2 à 3 lectures/recherches de fichiers avant d'effectuer une **écriture concrète** (`edit` ou `write`) sur le disque.

## 2. Journal d'Avancement (`PROGRESS.md`)
Avant de démarrer une tâche complexe et après chaque étape terminée, mets à jour `PROGRESS.md` à la racine avec :
- **État actuel** : ce qui fonctionne et ce qui est cassé.
- **Trouvailles techniques** : signatures exactes d'API vérifiées (Three.js, Bun), pièges évités, choix d'architecture.
- **Prochaine micro-étape** : 1 seule action atomique à réaliser ensuite.

## 3. Méthode Incrémentale (Petits Pas)
- Découpe chaque fonctionnalité en **micro-étapes testables** (ex: 1. scène minimale qui tourne -> 2. un objet/contrôle -> 3. interaction -> 4. polish).
- Écris un premier squelette fonctionnel tôt, puis améliore-le par itérations successives plutôt que de chercher la solution parfaite avant de coder.
- Vérifie chaque étape avec `bun test` ou un lancement rapide (`bun <fichier>`).

## 4. Stack & Conventions Bun (Strict)
- Utilise exclusivement **Bun** : `bun <file>`, `bun test`, `bun install`, `bun run <script>`, `bunx <pkg>`.
- Serveur & Frontend : `Bun.serve()` avec imports HTML natifs (`bun --hot ./index.ts`). Pas de `node`, `express`, `vite`, `webpack` ni `dotenv`.
- APIs natives : `bun:sqlite`, `Bun.file`, `WebSocket` natif, `Bun.$` pour le shell.
EOF


cat << 'EOF' > PROGRESS.md
# Journal de Progression & Trouvailles

## État actuel
- Initialisation du projet.

## Trouvailles techniques (Three.js / Bun)
- *(À compléter dès la première exploration d'API pour ne pas re-chercher)*

## Prochaine micro-étape
- [ ] Créer la scène minimale fonctionnelle et vérifier le rendu.