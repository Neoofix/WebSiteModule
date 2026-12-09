# Format des chapitres du module CIE 187 (src-m187/chapitres/*.html)

Même moteur que le module 319 (voir aussi src/GUIDE-FORMAT.md). Build : `node src/build.js M187` → `modules/M187/index.html`.

Chaque fichier contient un ou plusieurs `<article>` (un article = un chapitre dans le menu), assemblés par ordre alphabétique du nom de fichier.

```html
<article class="chapter" id="materiel" data-group="Jour 1 — Matériel et démarrage" data-title="Architecture matérielle">
  <p class="lead">Une phrase d'introduction.</p>
  <section class="topic" id="materiel-carte-mere" data-tags="mots clés synonymes anglais motherboard">
    <h2>La carte mère</h2>
    <p>Explication…</p>
    <div class="box tip">…</div>  <div class="box info">…</div>  <div class="box warn">…</div>  <div class="box exam">…</div>
    <table>…</table>
<pre class="console"><code>
C:\> ipconfig /all
</code></pre>
  </section>
</article>
```

## Les 3 parties (onglets)
- `data-part` absent → **Cours** (théorie, exercices corrigés, préparation au test).
- `data-part="code"` → **Fiches** (fiches de révision courtes : tableaux, commandes, procédures, check-lists).
- `data-part="outils"` → **Entraînement** (quiz).

## Règles
- Pas d'émoji dans `data-title`, ni d'attribut `data-icon` (nouvelle direction artistique sobre). Pas d'émoji dans les titres `<h2>`.
- Texte BRUT dans `<code>` (le build échappe `<`, `>`, `&`). Jamais de balise HTML dans `<code>`.
- Commandes et sorties de terminal : `<pre class="console"><code>…</code></pre>` (PAS `class="cs"`, réservé au C#).
- `id` uniques dans tout le module, préfixés par l'id du chapitre. Liens internes `<a href="#id">` seulement vers des id existants.
- Chaque `<section class="topic">` a un `<h2>`. `data-tags` riches (synonymes, abréviations, anglais) pour la recherche.
- Pas de CSS ni de JS dans les chapitres (sauf les modules d'outils dans `src-m187/tools/`). Rien d'externe : le site marche sans internet.
- Français simple pour un apprenti informaticien de 1ère année ; expliquer le « pourquoi », définir chaque sigle à sa première apparition (UEFI = …).
- NE PAS recopier mot pour mot le support du formateur : reformuler, expliquer, structurer, compléter avec des exemples concrets.
