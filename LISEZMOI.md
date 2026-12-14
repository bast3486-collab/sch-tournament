# SCH Tournament

## Lancer le site
1. Node.js 18 ou plus récent doit être installé (aucune autre dépendance).
2. Dans ce dossier : `node server.js`
3. Ouvrir http://localhost:3000

Au premier lancement, le serveur constitue le catalogue (environ 1 à 2 minutes), puis le garde en cache dans `data/catalog.json`.

## Fonctionnement
- **Catalogue** : discographie Deezer (artiste 162665) et Apple Music (artiste 252981331), recherche des featurings, croisement avec MusicBrainz. Les titres sont dédoublonnés selon un titre normalisé (sans « feat. », « Explicit », etc.).
- **Actualisation** : automatique si le cache date de plus de 7 jours (vérifiée toutes les 6 h). Pour forcer : `POST /api/refresh`.
- **Extraits** : `/api/preview/<id>` redirige vers l'extrait officiel Apple Music, ou vers un extrait Deezer re-signé à chaque lecture (les liens Deezer expirent). Seuls les morceaux qui ont un extrait participent au tournoi.
- **Playlist Deezer** : sur l'accueil, coller le lien d'une playlist publique (lien court `link.deezer.com` ou `deezer.com/playlist/…`) puis « Lancer sur cette playlist ». Les titres sans extrait sur Deezer sont cherchés sur Apple Music ; s'ils n'en ont nulle part, ils sont écartés.
- **Blind test** : après « Charger la playlist », choisir « Blind test ». L'extrait est joué sans titre ni pochette, il faut trouver le bon morceau parmi 4. Une bonne réponse vaut 100 points, plus un bonus de rapidité allant jusqu'à 50 points. Au bout de 30 s, la réponse est comptée comme fausse. La partie est sauvegardée et peut être reprise.
- **Sauvegarde** : dans le `localStorage` du navigateur (clé `sch-tournament-v1`).

## Fichiers
- `server.js` : backend, catalogue, cache, proxy des extraits
- `public/` : interface (index.html, style.css, app.js)
- `data/catalog.json` : catalogue mis en cache (créé automatiquement)
