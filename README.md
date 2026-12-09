# Révisions — modules CFPT

Site de révision **hors ligne** : il suffit d'ouvrir `index.html` dans un navigateur, sans internet ni serveur.

| Module | Contenu | Page |
|---|---|---|
| **319** — Concevoir et implémenter des applications | C# procédural en console : théorie, code à copier, testeur de code, analyseur d'erreurs, assistant | `modules/M319/index.html` |
| **117** — Mettre en place l'infrastructure informatique et réseau d'une petite entreprise | Réseaux, composants, services, topologies, OSI, câbles, plans, planification, adressage IP, sous-réseaux, quiz de 140 questions, calculateur IP | `modules/M117/index.html` |
| **CIE 187** — Mettre en service un poste de travail ICT | Matériel, UEFI, partitions, installation et configuration de l'OS, réseau, diagnostic, quiz de 200 questions | `modules/M187/index.html` |

Aucune IA dans le site : tous les outils (moteur C#, analyseur, assistant, quiz) sont des algorithmes écrits à l'avance et exécutés dans le navigateur.

## Structure

```
index.html            accueil : liste et recherche des modules
modules/<CODE>/       site généré de chaque module (un seul fichier HTML)
src/                  partagé (style.css, theme.css, app.js, build.js) + sources du M319
src-m117/             sources du module 117
src-m187/             sources du module 187
```

## Reconstruire après une modification

Il faut [Node.js](https://nodejs.org).

```
node src/build.js          # tous les modules
node src/build.js M117     # un seul module
```

## Ajouter un module

1. Créer un dossier source `src-<module>/` avec `layout.html` et `chapitres/*.html` (copier `src-m187/` comme modèle).
2. Ajouter le module dans la liste `MODULES` de `src/build.js`.
3. Ajouter un bloc dans la liste `MODULES` de `index.html` (titre, description, mots-clés pour la recherche, lien).

## Installateur Windows

Pour éviter les liens cassés (ouvrir `index.html` directement dans le `.zip` sans le décompresser), un installateur Windows est disponible. Il copie le site dans `%LOCALAPPDATA%\Revisions-CFPT` et crée un raccourci sur le Bureau et dans le menu Démarrer. Il n'a pas besoin des droits administrateur, et on le désinstalle depuis « Applications installées ».

Le compiler (il faut [NSIS](https://nsis.sourceforge.io)) :

```
node src/build.js
makensis installer/installer.nsi     # produit dist/Revisions-CFPT-Installateur-v1.0.0.exe
```

## Release automatique (GitHub Actions)

Le workflow `.github/workflows/release.yml` génère le site, compile l'installateur `.exe` et le `.zip` portable, puis crée un **brouillon** de release avec les deux fichiers. Il reste à le relire et à cliquer sur « Publish release » (c'est à ce moment que GitHub crée le tag).

Il se lance tout seul **à chaque push sur `main`** (sauf si seuls des `.md` changent). La version vient du fichier `VERSION` :
- tant que la version n'est pas publiée, chaque push met à jour le même brouillon ;
- une fois publiée, augmenter le numéro dans `VERSION` (ex. `1.0.1`) pour qu'un nouveau brouillon soit créé.

Autres façons de le lancer : pousser un tag `v1.2.3`, ou onglet **Actions** → « Installateur et release (brouillon) » → **Run workflow**.

Si l'étape de release échoue avec « Resource not accessible by integration » : Settings → Actions → General → Workflow permissions → « Read and write permissions ».
