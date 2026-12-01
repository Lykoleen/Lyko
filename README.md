# Lyko

Client Steam perso, épuré. Tauri 2 + React + TypeScript.

Pour installer Lyko sur un autre PC, voir [INSTALLATION.md](INSTALLATION.md).

## Prérequis (Windows)

- Node.js 20+
- Rust : https://rustup.rs
- « Desktop development with C++ » des Visual Studio Build Tools
- Le client Steam installé (Lyko lance les jeux à travers lui)

## Configuration

Au premier lancement, un assistant relie l'app au compte Steam (compte détecté, clé API, confidentialité du profil). En développement, un fichier `.env` copié de `.env.example` est accepté à la place.

## Lancer

```
npm install
npm run tauri dev
```

Créer le .exe : `npm run tauri build` (résultat dans `src-tauri/target/release/`).

## Raccourcis

- `Ctrl+K` : recherche. `Entrée` lance le jeu, `Maj+Entrée` ouvre sa page.
