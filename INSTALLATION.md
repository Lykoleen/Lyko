# Installer Lyko sur un autre PC

Lyko fonctionne sur Windows 10 et 11. Deux façons de l'installer :

- **A. Avec l'installateur** : le plus simple, rien à compiler. À choisir pour un proche.
- **B. Depuis le code source** : pour modifier l'app. Demande d'installer des outils de développement.

Dans les deux cas, chaque personne utilise **son propre compte Steam et sa propre clé Steam**. Rien de personnel n'est contenu dans l'installateur.

## Ce qu'il faut avant de commencer

- **Le client Steam installé** et connecté sur le PC. Lyko lance les jeux à travers lui.
- Un compte Steam ayant dépensé au moins 5 $ sur le store : Steam ne donne une clé qu'à ces comptes. Sans clé, Lyko fonctionne quand même, mais n'affiche que les jeux installés sur le PC.

## Au premier lancement : l'assistant

Lyko ouvre un assistant en trois étapes, avec un bouton qui ouvre la bonne page Steam à chaque fois :

1. **Ton compte** : Lyko détecte le compte connecté dans Steam sur ce PC. Il suffit de confirmer.
2. **Ta clé Steam** : l'assistant ouvre la page des clés. Tu écris `localhost` comme nom de domaine, tu valides, puis tu colles la clé dans Lyko.
3. **Tes jeux visibles** : Lyko vérifie que ton profil laisse voir tes jeux. Si ce n'est pas le cas, il ouvre tes paramètres de confidentialité Steam : passe « Mon profil » et « Détails des jeux » sur Public, puis clique sur « Vérifier à nouveau ».

La clé est enregistrée uniquement sur ce PC, dans `%APPDATA%\com.tony.lyko\config.json`. Pour relancer l'assistant plus tard, clique sur ton avatar en haut à droite.

## A. Avec l'installateur

### Récupérer l'installateur

Sur la page **Releases** du dépôt (https://github.com/Lykoleen/Lyko/releases), télécharger le fichier qui se termine par `-setup.exe` dans la version la plus récente. La publication des versions est décrite dans [PUBLIER.md](PUBLIER.md).

### Installer sur le nouveau PC

1. Lancer le fichier téléchargé. Windows peut afficher « Windows a protégé votre ordinateur », car l'app n'est pas signée : cliquer « Informations complémentaires » puis « Exécuter quand même ».
2. Si l'installateur propose d'installer **WebView2**, accepter. Il est déjà présent sur Windows 11.
3. Lancer Lyko et suivre l'assistant.

Ensuite, Lyko signale lui-même les nouvelles versions par un bandeau au démarrage.

## B. Depuis le code source

Le dépôt est privé : il faut d'abord être invité dessus (GitHub > Settings > Collaborators).

### 1. Installer les outils

Ouvrir PowerShell et lancer ces deux commandes :

```
winget install Git.Git OpenJS.NodeJS.LTS Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

La seconde installe les outils de compilation C++ dont Rust a besoin sur Windows. Elle télécharge plusieurs Go et peut prendre un quart d'heure.

**Fermer puis rouvrir PowerShell** ensuite, pour que les nouvelles commandes soient reconnues. Vérifier :

```
git --version
node --version
cargo --version
```

### 2. Récupérer et configurer le projet

```
git clone https://github.com/Lykoleen/Lyko.git
cd Lyko
```

Aucun fichier à remplir : l'assistant s'ouvre au premier lancement. Pour le développement, un fichier `.env` (copie de `.env.example`) reste accepté à la place.

### 3. Lancer

```
npm install
npm run tauri dev
```

La première compilation prend 5 à 10 minutes. Les suivantes sont rapides.

## En cas de problème

| Symptôme | Cause probable |
| --- | --- |
| « Steam refuse cette clé » | Clé mal recopiée ou révoquée. Relancer l'assistant en cliquant sur l'avatar. |
| « Bibliothèque vide » | « Détails des jeux » n'est pas en Public sur le profil Steam. |
| « Aucun compte Steam ne correspond à ce SteamID » | L'identifiant saisi n'est pas l'ID Steam à 17 chiffres. |
| Le bouton Jouer ne fait rien | Le client Steam n'est pas installé ou pas lancé. |
| `cargo` ou `npm` non reconnu | PowerShell n'a pas été rouvert après l'installation des outils. |
| Erreur `link.exe not found` à la compilation | Les Build Tools C++ ne sont pas installés (étape B.1). |
