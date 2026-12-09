# Spécification — Moteur C# du site (testeur + analyseur)

Objectif : dans le site (hors-ligne, un seul `index.html`), permettre à l'élève :
1. **Testeur** : écrire un programme C# (style M319 : top-level statements + fonctions locales) et l'exécuter dans une console simulée.
2. **Analyseur** : mode « Comprendre » (explique ce que fait le code) et mode « Fautes » (erreurs de compilation + pièges de logique, avec la ligne, l'explication et la correction).

Tout est en JavaScript pur (ES2017, pas de dépendance, pas de module ES, pas de fetch).
Chaque fichier `src/tools/NN-*.js` est concaténé par `src/build.js` (ordre alphabétique) APRÈS `src/app.js`, dans un `<script>` inline.
Chaque fichier doit :
- être enveloppé dans une IIFE ;
- s'attacher à l'objet global partagé : `var CS = (typeof window !== 'undefined' ? window : globalThis).CS = (typeof window !== 'undefined' ? window : globalThis).CS || {};`
- les fichiers « moteur » (10-19, 20, 30, 40) ne doivent PAS toucher au DOM → testables dans Node (`node -e "require('./src/tools/10-cs-engine.js'); ..."`) ;
- les fichiers CSS `src/tools/*.css` sont ajoutés après `style.css`.

Ordre des fichiers :
| Fichier | Rôle | Responsable |
|---|---|---|
| `10-cs-lexer.js`, `11-cs-parser.js`, `12-cs-checker.js`, `13-cs-runtime.js` (le découpage interne est libre, préfixe 1x) | moteur | agent moteur |
| `20-cs-messages.js` | catalogue pédagogique des erreurs du compilateur | agent messages |
| `30-cs-lint.js` | détecteur de pièges / erreurs de logique | agent lint |
| `40-cs-explain.js` | explication en français du code | agent explication |
| `90-cs-ui.js`, `90-cs-ui.css` + `src/chapitres/80-outils.html` | interface (éditeur, console, pages) | agent UI |

---------------------------------------------------------------------------
## 1. API publique (contrat entre les fichiers)

```js
// --- moteur ---
CS.analyze(code) → {
  ast: Program | null,          // null seulement si le parseur n'a rien pu construire
  diagnostics: Diagnostic[]     // erreurs de syntaxe + erreurs sémantiques (types, noms…) + avertissements
}

Diagnostic = {
  severity: 'error' | 'warning' | 'info',
  code: 'CS1002' | 'CS0103' | … | 'NS001',   // vrais codes du compilateur C# quand ça existe
  message: string,       // message en FRANÇAIS, formulé comme Visual Studio (ex: "; attendu", "Le nom 'x' n'existe pas dans le contexte actuel")
  line, col,             // 1-based, position du début du problème
  endLine, endCol,       // fin (exclusive) — au minimum endCol = col + 1
  params: {}             // données utiles : { name:'x' }, { from:'string', to:'int' }, { expected:';' }, { member:'Writeline', type:'Console', suggestion:'WriteLine' } …
}

CS.run(code, io, options) → RunHandle
  // Analyse le code ; s'il y a des diagnostics 'error', n'exécute pas et termine avec status 'compile-error'.
  io = {
    write(text, fg, bg),           // affiche du texte (SANS retour ligne implicite ; WriteLine envoie text + '\n'). fg/bg = nom ConsoleColor ('Red'…) ou null = couleur par défaut
    clear(),                       // Console.Clear()
    readLine() → Promise<string|null>,
    readKey(intercept) → Promise<{ keyChar: string /*1 caractère, '' si aucune*/, key: string /*nom ConsoleKey : 'Enter','A','D1','Escape','Spacebar','UpArrow'…*/ }>,
    beep(), setTitle(text)        // optionnels
  }
  options = {
    culture: 'fr-CH' | 'invariant',   // défaut 'fr-CH' : 3.5 s'affiche "3,5" ; double.Parse accepte "3,5" (et refuse "3.5", comme sur le PC de l'élève)
    onStep: async function (info) {}  // optionnel, mode pas à pas : appelé AVANT chaque instruction ;
                                      // info = { line, col, endLine, endCol, depth, callStack:[nomFonction…],
                                      //          vars: [{ name, type, value /*texte lisible : 5, "abc", 'c', [1, 2, 3], true*/, scope /*'Programme' ou nom de fonction*/ }] }
                                      // le runtime ATTEND la promesse avant de continuer.
    sleepScale: 1                     // multiplicateur pour Thread.Sleep (0 = pas d'attente)
  }

RunHandle = {
  done: Promise<RunResult>,
  stop()                       // arrête proprement (status 'stopped'), même pendant un ReadLine en attente ou une boucle infinie
}
RunResult = {
  status: 'ok' | 'compile-error' | 'exception' | 'stopped' | 'exit',
  diagnostics: Diagnostic[],                  // ceux de l'analyse
  exception: { type: 'System.FormatException', message: string /*message .NET (anglais, comme dans la vraie console)*/,
               line, col, functionName } | null,
  steps: number, durationMs: number
}

// --- autres modules ---
CS.explainDiagnostic(diag, code) → { titre, explication /*html*/, correction /*html*/, exemple: { faux: string, juste: string } | null }   // 20-cs-messages.js
CS.lint(ast, code, diagnostics) → LintItem[]     // 30-cs-lint.js
  LintItem = Diagnostic + { explication /*html*/, correction /*html*/, exemple?: {faux, juste} }   (code 'L001'…, severity 'warning' | 'info')
CS.explain(ast, code) → {                       // 40-cs-explain.js
  resume: html,                                  // 2-6 phrases : ce que fait le programme dans son ensemble
  etapes: [{ line, endLine, depth, html }],      // une explication par instruction/bloc, dans l'ordre du code
  variables: [{ name, type, line, role /*texte : "compteur d'essais", "saisie de l'utilisateur"…*/ }],
  fonctions: [{ name, signature, line, description /*html*/ }],
  notions: [{ titre, lien /*'#id-de-chapitre-du-site'*/ }]   // notions utilisées → liens vers la théorie
}
CS.highlight(code) → html     // fourni par app.js (coloration syntaxique déjà existante)
```

---------------------------------------------------------------------------
## 2. Le langage supporté (sous-ensemble du C# vu en cours)

Tout ce qui apparaît dans le site doit fonctionner (les programmes de `src/chapitres/*.html` sont le corpus de test).
- Top-level statements ; `using X;` (ignoré) ; commentaires `//` `/* */` `///`.
- Fonctions locales n'importe où dans le fichier (utilisables avant leur déclaration), récursion, paramètres avec valeur par défaut, `out`, `ref`, retour `void`/valeur/tableau/List/tuple `(string, int)`, corps `=> expr`.
- Types : `int long short byte float double decimal char bool string var object`, `const`, tableaux `T[]`, `T[,]`, `T[][]`, `List<T>`, tuples `(int, string)` et `(int a, string b)`, `Random`, `ConsoleKeyInfo`, `ConsoleColor`, `ConsoleKey`, `string?` (nullable ignoré), `int?` (basique).
- Instructions : déclarations (plusieurs déclarateurs), `if/else`, `switch` (case multiples, `default`, `break`, `return`, `goto case` non requis ; pas de fall-through → CS0163), `while`, `do…while`, `for` (init/update multiples), `foreach`, `break`, `continue`, `return`, blocs, `;` vide, `try/catch/finally`, `throw` (basique).
- Expressions : tous les opérateurs arithmétiques/logiques/bit à bit/comparaison, `++ --` pré/post, affectations composées, ternaire, `??`, `is` (basique non requis), cast `(int)`, `new`, `new()`, initialiseurs `{…}`, expressions de collection `[1, 2, 3]`, chaînes interpolées `$"…{x}…{y:F2}…{z,-10}…"`, verbatim `@"…"`, `$@"…"`, caractères `'a' '\n' '\''`, tuples et déconstruction `(a, b) = F();` `var (a, b) = F();`, expression switch `x switch { 1 => "a", _ => "b" }`.
- Sémantique C# exacte sur ce qui compte pour l'élève :
  - int sur 32 bits (débordement qui boucle, sans exception), division entière tronquée, `%` avec signe C#, `DivideByZeroException` en int, double : `Infinity`/`NaN` (affichés `∞` / `NaN` comme .NET : en fr-CH `∞`, `-∞`, `NaN`).
  - `char + int` → int, `char` affiché comme caractère, `(char)65`, `'a' < 'b'`.
  - `string + x` = concaténation (avec le formatage de x : bool → `True`/`False`, double selon la culture).
  - Affichage des double comme .NET (aller-retour le plus court : `0.1+0.2` → `0,30000000000000004` en fr-CH), formats `F2 F0 N0 N2 0.00 #.## P C D3 E` raisonnablement, alignement `{x,-10}` `{x,8}`, `ToString("F2")`.
  - `Console.WriteLine(tableau)` affiche `System.Int32[]` ; une List → `System.Collections.Generic.List`1[System.Int32]`.
  - Exceptions avec les messages .NET : `FormatException` ("The input string 'abc' was not in a correct format."), `IndexOutOfRangeException` ("Index was outside the bounds of the array."), `ArgumentOutOfRangeException` (Substring, List[i]…), `DivideByZeroException` ("Attempted to divide by zero."), `NullReferenceException`, `InvalidOperationException`, `OverflowException` (Convert, checked non requis).
- Bibliothèque : `Console.Write/WriteLine` (toutes les surcharges utiles, `WriteLine()` vide, avec format `"{0} {1}"`), `ReadLine`, `ReadKey()`/`ReadKey(true)` → `.KeyChar` `.Key`, `Clear`, `ForegroundColor`, `BackgroundColor`, `ResetColor`, `Beep`, `Title`, `CursorVisible`, `OutputEncoding`/`InputEncoding` (ignorés), `SetCursorPosition` (peut être approximatif ou ignoré), `Console.KeyAvailable` (false) ;
  `Math.*` (Round(x), Round(x, n) — arrondi bancaire comme .NET —, Floor, Ceiling, Pow, Sqrt, Abs, Max, Min, Clamp, PI, E, Truncate, Sign) ; `Random` (`new Random()`, `new Random(seed)` peut ignorer la graine, `Next()`, `Next(max)`, `Next(min, max)` max EXCLU, `NextDouble()`), `Random.Shared` ;
  `Thread.Sleep(ms)`, `Task.Delay(ms).Wait()` (bonus), `Environment.NewLine`, `Environment.Exit(code)` (status 'exit') ;
  `int/long/double/decimal/float/bool/char` : `.Parse`, `.TryParse(s, out x)`, `.MaxValue`, `.MinValue`, `int.Parse` sur null → ArgumentNullException ; `char.IsDigit/IsLetter/IsLetterOrDigit/IsUpper/IsLower/IsWhiteSpace/IsPunctuation/ToUpper/ToLower/GetNumericValue` ; `Convert.ToInt32/ToDouble/ToString/ToChar/ToBoolean` ;
  `string` : `Length`, `[i]`, `ToUpper/ToLower/Trim/TrimStart/TrimEnd/Contains/StartsWith/EndsWith/IndexOf/LastIndexOf/Substring/Replace/Split/Insert/Remove/PadLeft/PadRight/ToCharArray/Equals/CompareTo/ToString`, `string.Join/IsNullOrEmpty/IsNullOrWhiteSpace/Format/Concat/Empty/Compare`, `new string(c, n)`, `new string(char[])`, `StringComparison.OrdinalIgnoreCase` (bonus) ;
  tableaux : `Length`, `GetLength(d)`, `Array.Sort/Reverse/IndexOf/Copy/Fill/Resize/Clear/Exists`(sans lambda : non requis), `.Clone()` ; `List<T>` : `Add, AddRange, Insert, Remove, RemoveAt, Clear, Count, Contains, IndexOf, Sort, Reverse, ToArray, [i]` ; `DateTime.Now` (+ `.Hour`, `.ToString("HH:mm")` basique) ; `Stopwatch` (bonus).
- NON supporté → diagnostic `NS001` (severity 'error', message « Cette fonctionnalité n'est pas prise en charge par le testeur du site : … ») : classes/struct/enum/interface/record, `static`, `namespace`, LINQ, lambdas, `async/await`, génériques personnalisés, attributs, pointeurs. Pour `class`/`static`/`namespace` le message doit rappeler qu'au test on reste en procédural.

---------------------------------------------------------------------------
## 3. AST (produit par le parseur, enrichi par le vérificateur)

Tous les nœuds : `{ kind, line, col, endLine, endCol }` (1-based, fin exclusive).
Après vérification (checker), chaque **expression** a `.type` (chaîne C# canonique, voir §4) et les nœuds suivants ont des infos de résolution.

### Programme
- `Program { usings: string[], body: Stmt[], functions: LocalFunction[] /*toutes les fonctions, aussi présentes dans body à leur place*/, comments: [{line, col, text, block:bool}] }`

### Types écrits dans le code
- `TypeRef { name /*'int','string','List','Random','var',…*/, args: TypeRef[] /*List<int>*/, rank: number[] /*[] = pas un tableau ; [1] = T[] ; [2] = T[,] ; [1,1] = T[][]*/, tuple: [{ type: TypeRef, name: string|null }] | null, nullable: bool, text: string /*texte source exact*/ }`

### Instructions (Stmt)
- `VarDecl { typeRef, isConst, declarators: [{ name, line, col, init: Expr|null }] }` → checker : `.varType` (type résolu, ex. 'int' même si `var`)
- `Deconstruct { targets: [{ typeRef|null, name, line, col }], isVar: bool, value: Expr }`  — `var (a, b) = F();` et `(a, b) = (b, a);`
- `ExprStmt { expr }`
- `Block { body: Stmt[] }`
- `If { cond, then: Stmt, else: Stmt|null }`
- `While { cond, body }`, `DoWhile { body, cond }`
- `For { init: Stmt[] /*VarDecl ou ExprStmt*/, cond: Expr|null, update: Expr[], body }`
- `Foreach { typeRef, name, nameLine, nameCol, iterable: Expr, body }` → checker : `.varType`
- `Switch { expr, sections: [{ labels: [ { kind:'Case', value: Expr } | { kind:'Default' } ], body: Stmt[] , line, col }] }`
- `Break {}`, `Continue {}`, `Return { expr: Expr|null }`, `Empty {}`, `Throw { expr|null }`
- `Try { block, catches: [{ typeRef|null, name|null, block }], finally: Block|null }`
- `LocalFunction { name, nameLine, nameCol, returnType: TypeRef, params: [{ name, typeRef, modifier: null|'out'|'ref'|'params', defaultValue: Expr|null, line, col }], body: Block|null, exprBody: Expr|null }`
- `Unsupported { what: string }` (le parseur continue après une construction non supportée)

### Expressions (Expr)
- `Literal { valueKind: 'int'|'long'|'double'|'float'|'decimal'|'string'|'char'|'bool'|'null', value, raw }`
- `Interpolated { verbatim: bool, parts: [ { text: string } | { expr: Expr, align: Expr|null, format: string|null } ] }`
- `Name { name }` → checker : `.ref = { kind: 'local'|'param'|'const'|'function'|'type'|'namespace', decl /*nœud de déclaration ou null*/ }`
- `Member { object: Expr, name, nameLine, nameCol }` (ex. `Console.WriteLine` = Member(Name 'Console', 'WriteLine')) → checker : `.member = { builtin: 'Console.WriteLine' | 'string.Length' | 'List.Add' … }`
- `Call { callee: Expr, args: [{ expr: Expr|null, modifier: null|'out'|'ref', outDecl: { typeRef, name, line, col } | null /*out int x*/, name: string|null /*argument nommé*/ }] }` → checker : `.target = { kind: 'builtin', name: 'Console.WriteLine' } | { kind: 'function', decl: LocalFunction }`
- `Index { object, indices: Expr[] }`
- `Unary { op: '-'|'+'|'!'|'~'|'++'|'--', operand }` (préfixe)
- `Postfix { op: '++'|'--', operand }`
- `Binary { op: '+'|'-'|'*'|'/'|'%'|'=='|'!='|'<'|'>'|'<='|'>='|'&&'|'||'|'&'|'|'|'^'|'<<'|'>>'|'??', left, right }`
- `Assign { op: '='|'+='|'-='|'*='|'/='|'%='|'&='|'|='|'^='|'??=', target, value }`
- `Conditional { cond, then, else }`
- `Cast { typeRef, expr }`
- `New { typeRef /*null pour new()*/, args: [...comme Call], init: Expr[]|null }`
- `NewArray { elemType: TypeRef, rank: number, sizes: (Expr|null)[], init: ArrayInit|null }`
- `ArrayInit { elements: (Expr|ArrayInit)[] }`   (`{1, 2, 3}` après `=` ou dans new int[] { … })
- `Collection { elements: Expr[] }`    (`[1, 2, 3]` C# 12)
- `Tuple { elements: Expr[] }`
- `Paren { expr }`   (on garde les parenthèses : utile pour l'explication)
- `SwitchExpr { expr, arms: [{ pattern: Expr|null /*null = _*/, result: Expr }] }`
- `Is { expr, typeRef|null, pattern: Expr|null }` (basique, optionnel)

---------------------------------------------------------------------------
## 4. Types (chaînes canoniques, annotation `.type`)
`'int' 'long' 'short' 'byte' 'float' 'double' 'decimal' 'char' 'bool' 'string' 'object' 'void' 'null'`,
tableaux `'int[]' 'string[]' 'char[,]' 'int[][]'`, listes `'List<int>'`, tuples `'(string, int)'`,
`'Random' 'ConsoleKeyInfo' 'ConsoleColor' 'ConsoleKey' 'DateTime' 'TimeSpan' 'Stopwatch'`, nullable `'int?'`,
types spéciaux : `'#type:Console'` (le nom d'un type utilisé comme objet statique), `'#method'` (groupe de méthodes), `'#error'` (après une erreur, pour ne pas cascader).

## 5. Diagnostics attendus du vérificateur (au minimum)
Syntaxe : CS1002 `; attendu`, CS1003 `Erreur de syntaxe, 'X' attendu`, CS1513 `} attendu`, CS1514 `{ attendu`, CS1026 `) attendu`, CS1525 `Terme d'expression 'X' non valide`, CS1010 `Saut de ligne dans la constante`, CS1012 `Trop de caractères dans le littéral de caractère`, CS1011 `Littéral de caractère vide`, CS1001 `Identificateur attendu`, CS1022…
Sémantique : CS0103 nom inexistant (params.suggestion si un nom proche existe : `Console.Writeline` → CS0117/CS1061 avec suggestion 'WriteLine', `lenght` → 'Length'), CS0117 / CS1061 membre inexistant, CS0246 type introuvable, CS0029 conversion implicite impossible (`string` → `int`…), CS0266 conversion implicite `double` → `int` (cast nécessaire), CS0019 opérateur non applicable, CS0023, CS1503 argument de mauvais type, CS1501 mauvais nombre d'arguments, CS7036 argument obligatoire manquant, CS0165 variable locale non assignée (analyse simple d'affectation définie : suffit pour les cas courants), CS0128 variable déjà définie, CS0136 conflit de portée, CS0841 utilisation avant déclaration, CS0161 tous les chemins de code ne retournent pas de valeur, CS0127 / CS0126 / CS8030 return incorrect, CS0201 seules les affectations, appels… peuvent être des instructions (`x == 5;`, `x + 1;`), CS0163 fall-through dans switch, CS0152 case en double, CS0029 sur `if (x = 5)` (int → bool), CS0131 côté gauche d'affectation, CS0200 propriété en lecture seule (`texte.Length = 3`), CS0200/CS0191 `mot[0] = 'C'` sur string (CS0200), CS0815 `var x = null;`, CS0818 `var x;`, CS0236/CS0133 const non constante, CS0219 avertissement variable assignée jamais utilisée, CS0168 avertissement variable déclarée jamais utilisée, CS8600/CS8604 (avertissements nullable : NE PAS les émettre, trop bruyants), CS0162 code inaccessible (avertissement), CS0665 avertissement `if (b = true)`.
Les messages doivent reprendre le texte français réel de Visual Studio (l'agent moteur peut le vérifier avec `dotnet build` : le SDK .NET 10 est installé et affiche les messages en français).
Après une erreur de syntaxe, le parseur se resynchronise (sur `;` ou `}`) et continue pour signaler plusieurs erreurs ; éviter les cascades (une erreur par instruction).
