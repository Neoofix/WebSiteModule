# Format des fichiers de chapitre (src/chapitres/*.html)

Chaque fichier contient un ou plusieurs `<article>` (un article = un chapitre dans le menu).
Les fichiers sont assemblés dans l'ordre alphabétique par `node src/build.js` → `index.html`.

```html
<article class="chapter" id="variables" data-group="Les bases" data-title="Variables et types" data-icon="📦">
  <p class="lead">Une phrase d'introduction du chapitre.</p>

  <section class="topic" id="variables-declarer" data-tags="mots-clés synonymes pour la recherche déclarer créer">
    <h2>Déclarer une variable</h2>
    <p>Explication simple. Code dans le texte : <code>int age = 16;</code></p>
<pre><code class="cs">
int age = 16;              // un nombre entier
string prenom = "Arthur";  // du texte
Console.WriteLine($"{prenom} a {age} ans");
</code></pre>
<pre class="console"><code>
Arthur a 16 ans
</code></pre>
    <div class="box tip">Astuce…</div>
    <div class="box info">Info…</div>
    <div class="box warn">Piège / erreur fréquente…</div>
    <div class="box exam">Important pour le test…</div>
  </section>
</article>
```

## Règles

- **Code BRUT dans `<code>`** : écris le C# tel quel (`i < 10`, `List<int>`, `&&`). NE PAS écrire `&lt;` ;
  le script d'assemblage échappe tout seul. Jamais de balise HTML à l'intérieur d'un `<code>`.
- Blocs : `<pre><code class="cs">` = code C# (coloré + bouton Copier). `<pre class="console"><code>` = ce qui s'affiche dans la console.
  Variantes : `<pre class="bad"><code class="cs">` (mauvais code, bord rouge), `<pre class="good"><code class="cs">` (bon code, bord vert).
- Les `id` doivent être UNIQUES dans tout le site → préfixe-les avec le nom de ton chapitre (ex. `boucles-for`).
- Chaque `<section class="topic">` a un `<h2>` (titre affiché dans le menu, le sommaire et la recherche). Sous-titres : `<h3>`, `<h4>`.
- `data-tags` : mots-clés en plus pour la recherche (synonymes, fautes de frappe courantes, termes anglais).
- Liens internes : `<a href="#id-existant">` (uniquement vers des id qui existent).
- Autres éléments permis : `<table>`, `<ul>`, `<ol>`, `<ul class="checklist">`, `<details><summary>Voir la solution</summary>…</details>`, `<strong>`, `<em>`, `<kbd>`.
- Pas de CSS ni de JS dans les chapitres. Pas d'images externes. Tout doit marcher hors-ligne.

## Style du C# (OBLIGATOIRE)

- **Instructions de niveau supérieur** (top-level statements) comme dans un `Program.cs` moderne :
  le code est écrit directement, les fonctions sont des **fonctions locales** (`int DemanderEntier(string question) { ... }`).
- **INTERDIT** : `class`, `static`, `namespace`, `public`, `private`, `struct`, `enum`, records, LINQ (`.Where`, `.Select`, `.OrderBy`…), lambdas, `async`. On reste en **procédural** de base.
- Autorisé : `int double string char bool`, `const`, `var` (à expliquer mais préférer le type explicite), `if/else/switch`, `while/do while/for/foreach`, tableaux `int[]`, `string[]`, tableaux 2D `char[,]`, `List<T>`, fonctions avec `return`, `void`, paramètres, `out` (via TryParse), tuples simples `(string, int)`, `Console.*`, `Math.*`, `Random`, `Random.Shared.Next`, `Thread.Sleep`, méthodes de `string`/`char`.
- Noms en français ou anglais clairs, camelCase pour variables, PascalCase pour fonctions. Code indenté de 4 espaces. Commentaires en français.
- Le code doit compiler en .NET 8 (C# 12) avec les usings implicites (pas besoin de `using System;`).
- Ton : explications en **français simple**, pour un débutant (apprenti 1ère année). Expliquer le « pourquoi ».
