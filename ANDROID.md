# 📱 Transformer BadgeQuest en application Android

Deux options. Commence par la **A** : elle prend 5 minutes et ne demande rien à installer.

| | A. PWA (recommandée) | B. Capacitor (vrai APK) |
|---|---|---|
| Difficulté | Facile | Moyenne |
| À installer | Rien | Node.js, Android Studio |
| Résultat | Icône sur l'écran d'accueil, plein écran, hors ligne | Fichier `.apk` installable, publiable sur le Play Store |
| Durée | ~5 min | ~45 min la première fois |

---

## Option A · Installer en PWA

L'appli contient déjà ce qu'il faut (`manifest.json`, `sw.js`, icônes). Il lui faut juste une adresse **HTTPS** : GitHub Pages la fournit gratuitement.

1. **Publier sur GitHub Pages**
   - Sur ton dépôt : **Settings > Pages**.
   - *Source* : **Deploy from a branch**, branche **main**, dossier **/ (root)**, puis **Save**.
   - Attends 1 à 2 minutes. L'adresse sera : `https://TonPseudo.github.io/badgequest-offline/`.
2. **Installer sur le téléphone**
   - Ouvre cette adresse dans **Chrome** sur Android.
   - Appuie sur le bouton **📲 Installer l'application** dans l'appli, ou sur le menu **⋮ > Installer l'application** (ou « Ajouter à l'écran d'accueil »).
3. **Tester le hors ligne** : passe en mode avion et ouvre l'icône. L'appli doit se lancer.

🔔 **Alerte :** ta progression est stockée **par appareil**. Pour transférer ta progression du PC au téléphone, utilise **Exporter (JSON)** sur le PC puis **Importer (JSON)** sur le téléphone.

Bonus : le lien GitHub Pages sert aussi de démo dans le README (utile pour Starstruck).

---

## Option B · Générer un APK avec Capacitor

### Prérequis

- **Node.js** (version LTS récente) : <https://nodejs.org>
- **Android Studio** : <https://developer.android.com/studio> (il installe le SDK Android et Java)

### 1. Préparer le projet

Dans le dossier `badgequest-offline` :

```bash
npm init -y
npm install @capacitor/core @capacitor/cli @capacitor/android
```

Capacitor lit l'appli dans un sous-dossier : copie les fichiers web dans `www/`.

**Windows (PowerShell)** :
```powershell
mkdir www
Copy-Item index.html,style.css,i18n.js,badges.js,manifest.json,sw.js www/
Copy-Item js,icons www/ -Recurse
```

**macOS / Linux** :
```bash
mkdir -p www
cp index.html style.css i18n.js badges.js manifest.json sw.js www/
cp -r js icons www/
```

### 2. Initialiser Capacitor

```bash
npx cap init "BadgeQuest" com.tonpseudo.badgequest --web-dir www
npx cap add android
npx cap sync android
```

### 3. Construire l'APK

```bash
npx cap open android
```

Android Studio s'ouvre. Attends la fin de la synchronisation Gradle (barre en bas), puis :

- **Build > Build App Bundle(s) / APK(s) > Build APK(s)**
- Clique sur **locate** dans la notification : le fichier est `android/app/build/outputs/apk/debug/app-debug.apk`.

### 4. Installer sur le téléphone

- Copie l'APK sur le téléphone (câble, Drive…) et ouvre-le.
- Autorise « Installer des applis inconnues » pour l'application qui l'ouvre.
- Ou, téléphone branché en mode développeur : bouton ▶️ **Run** dans Android Studio.

### 5. Après chaque modification de l'appli

Recopie les fichiers dans `www/` (étape 1), puis :

```bash
npx cap sync android
```

et reconstruis l'APK.

🔔 **Alertes :**
- N'ajoute pas `node_modules/`, `android/` ni les `.apk` au dépôt : le `.gitignore` fourni les exclut déjà.
- Un APK *debug* suffit pour toi. Pour le Play Store, il faut un APK/AAB **signé** (Build > Generate Signed Bundle / APK) et un compte développeur Google (payant, une seule fois).
- Dans l'APK, les notifications système du navigateur ne s'affichent pas toujours ; le bip, la vibration et l'alerte visuelle fonctionnent.
