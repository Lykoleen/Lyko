# Publier une nouvelle version de Lyko

Chaque version publiée est compilée automatiquement par GitHub, puis proposée aux personnes qui ont déjà installé Lyko : au démarrage, un bandeau « La version X est disponible » leur permet de l'installer en un clic.

## À faire une seule fois

### 1. Créer la clé de signature

Les mises à jour sont signées, pour que Lyko n'installe que des fichiers venant de toi. Dans le dossier du projet :

```
npm run tauri signer generate -- -w "%USERPROFILE%\.tauri\lyko.key"
```

Choisis un mot de passe. La commande crée deux fichiers dans `%USERPROFILE%\.tauri\` :

- `lyko.key` : la clé **privée**. Ne la mets jamais dans le dépôt et ne l'envoie à personne. Garde-en une copie en lieu sûr : si tu la perds, les installations existantes ne pourront plus se mettre à jour.
- `lyko.key.pub` : la clé **publique**. Son contenu va dans `src-tauri/tauri.conf.json`, à la place de `CLE_PUBLIQUE_A_REMPLACER`.

### 2. Donner la clé privée à GitHub

Sur GitHub : dépôt Lyko > Settings > Secrets and variables > Actions > New repository secret. Crée deux secrets :

- `TAURI_SIGNING_PRIVATE_KEY` : tout le contenu du fichier `lyko.key`.
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` : le mot de passe choisi.

### 3. Rendre les téléchargements accessibles

Lyko télécharge ses mises à jour depuis la page Releases du dépôt. Elle doit être lisible sans compte GitHub, donc le dépôt doit être public.

## À chaque nouvelle version

1. Augmente le numéro dans `src-tauri/tauri.conf.json`, ligne `"version"` (par exemple `0.1.0` devient `0.2.0`). Un numéro déjà publié ne déclenche pas de mise à jour.
2. Enregistre et envoie :

   ```
   git commit -am "Version 0.2.0"
   git tag v0.2.0
   git push
   git push --tags
   ```

3. Suis la compilation dans l'onglet **Actions** du dépôt. Elle dure 10 à 15 minutes.
4. La version apparaît dans **Releases**, avec l'installateur `Lyko_0.2.0_x64-setup.exe`. C'est ce fichier qu'il faut donner à une personne qui installe Lyko pour la première fois.

Les personnes déjà équipées verront le bandeau de mise à jour à leur prochain lancement.

## Compiler l'installateur sur son PC

`npm run tauri build` demande maintenant la clé privée. Avant de lancer la commande, dans PowerShell :

```
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$env:USERPROFILE\.tauri\lyko.key" -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "ton mot de passe"
```

`npm run tauri dev` n'en a pas besoin.
