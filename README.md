# Révisions — modules CFPT

Site de révision **hors ligne** : il suffit d'ouvrir `index.html` dans un navigateur, sans internet ni serveur.

| Module | Contenu | Page |
|---|---|---|
| **319** — Concevoir et implémenter des applications | C# procédural en console : théorie, code à copier, testeur de code, analyseur d'erreurs, assistant | `modules/M319/index.html` |
| **CIE 187** — Mettre en service un poste de travail ICT | Matériel, UEFI, partitions, installation et configuration de l'OS, réseau, diagnostic, quiz de 200 questions | `modules/M187/index.html` |

Aucune IA dans le site : tous les outils (moteur C#, analyseur, assistant, quiz) sont des algorithmes écrits à l'avance et exécutés dans le navigateur.

## Structure

```
index.html            accueil : liste et recherche des modules
modules/<CODE>/       site généré de chaque module (un seul fichier HTML)
src/                  partagé (style.css, theme.css, app.js, build.js) + sources du M319
src-m187/             sources du module 187
```

## Reconstruire après une modification

Il faut [Node.js](https://nodejs.org).

```
node src/build.js          # tous les modules
node src/build.js M187     # un seul module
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

Le workflow `.github/workflows/release.yml` génère le site, compile l'installateur `.exe` et le `.zip` portable, puis crée un **brouillon** de release avec les deux fichiers. Il reste à le relire et à cliquer sur « Publish release ».

- Avec un tag : `git tag v1.0.1 && git push origin v1.0.1`
- À la main : onglet **Actions** → « Installateur et release (brouillon) » → **Run workflow** (saisir la version). Ce bouton n'apparaît qu'une fois le workflow présent sur la branche `main`.
