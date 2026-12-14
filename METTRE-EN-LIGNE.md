# Mettre SCH Tournament en ligne gratuitement (Render) et l'installer comme une appli

Il faut compter environ 10 minutes. Tu as besoin de deux comptes gratuits : **GitHub**, qui stocke le code, et **Render**, qui fait tourner le site.

## 1. Mettre le code sur GitHub
1. Crée un compte sur https://github.com (gratuit).
2. En haut à droite, clique sur **+** puis **New repository**.
   - Nom du dépôt : `sch-tournament`
   - Choisis **Public** ou **Private**, les deux fonctionnent.
   - Clique sur **Create repository**.
3. Sur la page qui s'ouvre, clique sur le lien **« uploading an existing file »**.
4. Ouvre le dossier `sch-tournament` (décompressé depuis `sch-tournament.zip`). Sélectionne **tout ce qu'il contient** (`data`, `public`, `server.js`, `package.json`, `render.yaml`…) et glisse-le dans la page GitHub.
5. Attends que tous les fichiers soient listés, puis clique sur **Commit changes**.

## 2. Lancer le site sur Render
1. Crée un compte sur https://render.com avec **« Sign in with GitHub »** (c'est le plus simple).
2. Clique sur **New +** puis **Blueprint**.
3. Autorise Render à voir le dépôt `sch-tournament`, puis sélectionne-le.
4. Render lit le fichier `render.yaml` tout seul. Il suffit de cliquer sur **Apply** (ou **Deploy Blueprint**).
5. Après 2 à 3 minutes, l'adresse du site s'affiche, du type `https://sch-tournament-xxxx.onrender.com`.

> Si « Blueprint » n'apparaît pas, choisis **New + → Web Service**, sélectionne le dépôt et remplis :
> Runtime **Node** · Build Command `npm install` · Start Command `node server.js` · Instance type **Free**.

## 3. Installer l'appli
- **Android (Chrome)** : ouvre l'adresse, puis menu **⋮** et **Installer l'application** (ou « Ajouter à l'écran d'accueil »).
- **iPhone (Safari)** : ouvre l'adresse, touche **Partager ⬆️** puis **Sur l'écran d'accueil**.
- **PC (Chrome / Edge)** : clique sur le bouton **📲 Installer l'appli** en haut du site, ou sur l'icône d'installation dans la barre d'adresse.

## Bon à savoir
- **Offre gratuite** : le site s'endort après environ 15 minutes sans visite. Ensuite, la première ouverture prend environ 30 secondes, puis tout va vite.
- **Sauvegardes** : les parties (tournoi, blind test) sont gardées sur chaque téléphone ou ordinateur, séparément.
- **Mises à jour** : pour mettre à jour le site, renvoie les fichiers modifiés sur GitHub (**Add file → Upload files**). Render redéploie tout seul.
