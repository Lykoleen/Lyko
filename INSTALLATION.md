# Installer Lyko sur un autre PC

Lyko fonctionne sur Windows 10 et 11. Deux façons de l'installer :

- **A. Avec l'installateur** : le plus simple, rien à compiler. À choisir pour un proche.
- **B. Depuis le code source** : pour modifier l'app. Demande d'installer des outils de développement.

Dans les deux cas, chaque personne utilise **sa propre clé API Steam et son propre SteamID**. La clé n'est pas contenue dans l'installateur : elle est lue au lancement dans un fichier `.env`. Ne partage jamais ton fichier `.env`.

## Avant tout : ce qu'il faut côté Steam

1. **Le client Steam installé** et connecté sur le PC. Lyko lance les jeux à travers lui.
2. **Un profil Steam public.** Dans Steam : ton pseudo > Profil > Modifier le profil > Paramètres de confidentialité, puis passer « Mon profil » et « Détails des jeux » sur Public.
3. **Ton SteamID64** : un nombre de 17 chiffres qui commence par 7656. Dans Steam : ton pseudo en haut à droite > Détails du compte. Il est affiché sous le nom du compte.
4. **Une clé API Steam** : va sur https://steamcommunity.com/dev/apikey, mets `localhost` comme nom de domaine et valide. Steam ne donne une clé qu'aux comptes ayant dépensé au moins 5 $ sur le store.

Sans clé, Lyko démarre quand même, mais n'affiche que les jeux installés sur le PC.

## A. Avec l'installateur

### Créer l'installateur (à faire une fois, sur le PC qui a déjà le projet)

```
npm run tauri build
```

L'installateur est créé dans `src-tauri\target\release\bundle\nsis\`, sous le nom `Lyko_0.1.0_x64-setup.exe`. C'est ce fichier qu'il faut envoyer.

### Installer sur le nouveau PC

1. Lancer `Lyko_0.1.0_x64-setup.exe`. Windows peut afficher « Windows a protégé votre ordinateur », car l'app n'est pas signée : cliquer « Informations complémentaires » puis « Exécuter quand même ».
2. Si l'installateur propose d'installer **WebView2**, accepter. Il est déjà présent sur Windows 11.
3. Ouvrir le dossier d'installation : clic droit sur le raccourci Lyko > « Ouvrir l'emplacement du fichier ». Par défaut c'est `%LOCALAPPDATA%\Lyko`.
4. Dans ce dossier, à côté de `Lyko.exe`, créer un fichier nommé `.env` (avec le Bloc-notes, en choisissant « Tous les fichiers » à l'enregistrement pour éviter `.env.txt`) contenant :

   ```
   STEAM_API_KEY=ta_cle
   STEAM_ID=ton_steamid64
   ```

5. Lancer Lyko.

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
copy .env.example .env
notepad .env
```

Renseigner `STEAM_API_KEY` et `STEAM_ID`, puis enregistrer.

### 3. Lancer

```
npm install
npm run tauri dev
```

La première compilation prend 5 à 10 minutes. Les suivantes sont rapides.

## En cas de problème

| Symptôme | Cause probable |
| --- | --- |
| « STEAM_API_KEY manquant dans le fichier .env » | Le fichier `.env` est absent, mal placé ou s'appelle `.env.txt`. |
| « Clé API refusée (403) » | Clé mal recopiée ou révoquée. |
| « Bibliothèque vide » | « Détails des jeux » n'est pas en Public sur le profil Steam. |
| « Profil introuvable » | Le `STEAM_ID` n'est pas le SteamID64 à 17 chiffres. |
| Le bouton Jouer ne fait rien | Le client Steam n'est pas installé ou pas lancé. |
| `cargo` ou `npm` non reconnu | PowerShell n'a pas été rouvert après l'installation des outils. |
| Erreur `link.exe not found` à la compilation | Les Build Tools C++ ne sont pas installés (étape B.1). |
