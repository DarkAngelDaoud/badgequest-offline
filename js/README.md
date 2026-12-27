# Le code de l'appli (js/)

L'ancien `app.js` (2 800 lignes) est découpé en petits fichiers, chargés **dans cet ordre** par `index.html`
(`fete.js` et `boot.js` dans `<head>`, puis les 15 autres après `i18n.js` et `badges.js`). Ce sont des scripts classiques : ce qu'un fichier déclare est visible des suivants.

| Fichier | Contenu |
| --- | --- |
| `fete.js` | détection du décor de fête (chargé dans `<head>`) |
| `boot.js` | pré-réglage du thème et masquage atomique à l'ouverture (chargé dans `<head>`) |
| `donnees.js` | constantes, missions du jour, quêtes (règles des badges) |
| `etat.js` | état par défaut, nettoyage d'une sauvegarde, outils communs (`lettreApp`, `nomApp` : suffixe `-O`/`-M` iPad compris) |
| `stockage.js` | lecture et écriture sur l'appareil, contenu abîmé téléchargé (`-O`/`-M`) |
| `alertes.js` | son, vibration, écran allumé, notifications |
| `quetes.js` | progression, rendu de l'accueil et des cartes, célébrations |
| `chrono.js` | chrono de quête |
| `git.js` | générateur de commandes Git |
| `sauvegarde.js` | export JSON (`-O`/`-M`) / import (sans dépendre du nom), sauvegarde auto hebdomadaire, journal |
| `reglages.js` | installation (PWA), notifications, rappel, thèmes |
| `synchro.js` | synchro GitHub, historique, alerte nouveau badge, hors ligne, prévision |
| `ajuster.js` | « Ajuster avec mon profil GitHub », origine de chaque badge (vérifié, calculé, estimé, noté) |
| `graphiques.js` | graphique par semaine, calendrier, série de contributions |
| `partage.js` | partage et téléchargement en image PNG (`-O`/`-M`), accueil, langue |
| `social.js` | profil public, amis suivis, raccourcis de l'icône |
| `demarrage.js` | lecture de la sauvegarde, démarrage, API du mode test |

Règles :

- Au chargement, un fichier ne fait que **déclarer** (fonctions, constantes). Tout ce qui s'exécute
  (lecture de la sauvegarde, `init()`) est dans `demarrage.js`, chargé en dernier.
- Un nouveau fichier doit être ajouté à `index.html` **et** à la liste de `sw.js` (le test « Hors ligne » le vérifie).
- Chaque fichier reste sous 700 lignes (vérifié par les tests).
