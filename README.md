# 🏆 BadgeQuest Offline

Petite application web **100 % hors ligne** (HTML, CSS et JavaScript pur, sans dépendance) pour planifier, chronométrer et suivre ses contributions GitHub, avec un esprit « jeu » : quêtes, XP, niveaux et série de jours.

Elle marche sur **PC et téléphone**, et peut s'installer comme une application (PWA).

## ✨ Fonctionnalités

- **Quêtes de badges GitHub** : Quickdraw, Pull Shark, YOLO, Pair Extraordinaire, Galaxy Brain, Starstruck, Public Sponsor, avec le « comment faire » de chacune et le pourcentage de complétion.
- **Chrono** : sprints de 5 min (Quickdraw) et 3 min, pause, alerte à 1 minute, bip sonore, vibration sur téléphone et notification à la fin. Le chrono reste juste même si l'onglet passe en arrière-plan ou si la page est rechargée.
- **XP, niveaux et série** : Novice → Apprenti → Contributeur → Collaborateur → Merger confirmé → Maître du Merge.
- **Générateur de commandes Git** : identité, premier push, branche + PR, commit co-écrit (`Co-authored-by`), nettoyage après merge, vérification de l'e-mail. Ton pseudo et ton dépôt sont insérés automatiquement.
- **Copie en un clic**, avec un repli si le presse-papiers est bloqué (ouverture en `file://`).
- **Journal de bord** horodaté.
- **Export / import JSON** de la progression (pour la sauvegarder ou passer du PC au téléphone).
- **Aucune donnée envoyée** : tout reste dans le `localStorage` du navigateur.

## 🚀 Utilisation

**Le plus simple :** double-clique sur `index.html`.

**Pour avoir le mode hors ligne complet et l'installation (PWA)**, il faut servir les fichiers en HTTP :

```bash
# dans le dossier du projet
python -m http.server 8000
# puis ouvre http://localhost:8000
```

Ou publie-le gratuitement avec **GitHub Pages** (Settings > Pages > Branch `main` / root).

## 📁 Structure

```
index.html          interface
style.css           thème sombre responsive (1 colonne sur mobile, 2 sur PC)
app.js              logique (quêtes, chrono, XP, Git, sauvegarde)
manifest.json       description de l'application installable
sw.js               service worker (cache hors ligne)
icons/              icônes de l'application
BADGES.md           guide pas à pas des badges + dépannage
ANDROID.md          transformer l'appli en application Android
```

## 📚 Guides

- [BADGES.md](BADGES.md) : premier push, Quickdraw, Pull Shark, YOLO, Pair Extraordinaire, et que faire si un badge ne s'affiche pas.
- [ANDROID.md](ANDROID.md) : installer sur Android (PWA) ou générer un vrai fichier APK (Capacitor).

## 📝 Licence

MIT

## Installer sur téléphone
Ouvrez l'appli dans Chrome (Android) ou Safari (iPhone), puis « Ajouter à l'écran d'accueil ». Elle fonctionne ensuite hors ligne.
Guide complet : voir ANDROID.md.
