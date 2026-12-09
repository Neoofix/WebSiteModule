// =====================================================================
//  Moteur C# du site — « Comprendre mon code »
//  CS.explain(ast, code) → { resume, etapes, variables, fonctions, notions }
//  Tout est déduit de l'AST annoté par le vérificateur (aucune IA, hors-ligne).
//  Pas de DOM : testable dans Node.
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};

  function oops(e) { if (CS._explainDebug) CS._explainDebug.push(e); }
  var X = null; // contexte de l'explication en cours (une seule à la fois)

  /* =========================================================
     Utilitaires de texte
     ========================================================= */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function trunc(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1).replace(/\s+$/, '') + '…' : s;
  }
  function C(s) { s = String(s == null ? '' : s); return s.trim() ? '<code>' + esc(trunc(s, 70)) + '</code>' : '<code>…</code> (valeur manquante)'; }
  function B(s) { return '<strong>' + s + '</strong>'; }
  // Majuscule au début d'une phrase (jamais à l'intérieur d'un <code>)
  function cap(s) {
    s = String(s || '');
    var m = /^((?:<(?!code)[a-z]+[^>]*>)*)([a-zàâäéèêëîïôöùûüç])/.exec(s);
    if (!m) return s;
    return m[1] + m[2].toUpperCase() + s.slice(m[0].length);
  }
  function sentence(s) {
    s = cap(String(s || '').replace(/\s+$/, ''));
    if (!s) return s;
    return /[.!?:…]$/.test(s.replace(/<[^>]*>/g, '')) ? s : s + '.';
  }
  function joinList(arr, last) {
    arr = arr.filter(function (x) { return x; });
    if (arr.length <= 1) return arr[0] || '';
    return arr.slice(0, -1).join(', ') + ' ' + (last || 'et') + ' ' + arr[arr.length - 1];
  }
  function plural(n, s, p) { return n + ' ' + (n > 1 || n === 0 ? (p || s + 's') : s); }
  function linesTxt(a, b) {
    if (!a) return 'rien (bloc vide)';
    if (!b || b <= a) return 'la ligne ' + a;
    return 'les lignes ' + a + ' à ' + b;
  }
  function q(text) { // texte affiché « … »
    var t = String(text == null ? '' : text);
    var nl = /^\s*\n|\n\s*$/.test(t);
    t = t.replace(/^[\s\n]+|[\s\n]+$/g, '').replace(/\r/g, '').replace(/\n/g, ' ⏎ ').replace(/\t/g, ' ').replace(/ {2,}/g, ' ');
    if (!t) return nl ? 'un saut de ligne' : 'un texte vide';
    return '« ' + esc(trunc(t, 80)) + ' »' + (nl ? ' (avec des sauts de ligne)' : '');
  }
  function numFr(n) {
    if (typeof n !== 'number' || !isFinite(n)) return String(n);
    return String(n).replace('.', ',');
  }
  // « de » + nom : d'entiers, du résultat, des cases…
  function deN(s) {
    s = String(s || '');
    var plain = s.replace(/^<[^>]+>/, '');
    if (/^<code>/.test(s)) return 'de ' + s;
    if (/^le /.test(s)) return 'du ' + s.slice(3);
    if (/^les /.test(s)) return 'des ' + s.slice(4);
    if (/^[aeiouyéèêâîôûh]/i.test(plain) && !/^<(strong|em)>/.test(s)) return 'd\'' + s;
    return 'de ' + s;
  }
  // « à » + nom : au, aux
  function aN(s) {
    s = String(s || '');
    if (/^le /.test(s)) return 'au ' + s.slice(3);
    if (/^les /.test(s)) return 'aux ' + s.slice(4);
    return 'à ' + s;
  }
  function isDecor(t) { return !/[A-Za-z0-9À-ÿ]/.test(String(t || '').replace(/\{[^}]*\}/g, '')); }

  /* =========================================================
     Accès à l'AST
     ========================================================= */
  var SKIP = { ref: 1, member: 1, decl: 1, typeRef: 1, elemType: 1, returnType: 1, comments: 1, functions: 1, group: 1, usings: 1 };
  function visit(n, cb) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (var i = 0; i < n.length; i++) visit(n[i], cb); return; }
    if (n.kind && cb(n) === false) return;
    for (var k in n) {
      if (!Object.prototype.hasOwnProperty.call(n, k) || SKIP[k] || (k === 'target' && n.kind !== 'Assign')) continue;
      var v = n[k];
      if (v && typeof v === 'object') visit(v, cb);
    }
  }
  function find(n, pred) {
    var r = null;
    visit(n, function (m) { if (r) return false; if (pred(m)) { r = m; return false; } });
    return r;
  }
  function findAll(n, pred) {
    var r = [];
    visit(n, function (m) { if (pred(m)) r.push(m); });
    return r;
  }
  function srcOf(n) {
    if (!n || !n.line) return n && n.name ? n.name : '';
    var L = X.lines, out;
    var el = n.endLine || n.line, ec = n.endCol || ((n.col || 1) + 1);
    if (el === n.line) out = (L[n.line - 1] || '').slice((n.col || 1) - 1, ec - 1);
    else {
      out = (L[n.line - 1] || '').slice((n.col || 1) - 1);
      for (var i = n.line + 1; i < el; i++) out += '\n' + (L[i - 1] || '');
      out += '\n' + (L[el - 1] || '').slice(0, ec - 1);
    }
    out = out.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
    return out;
  }
  function unparen(e) { while (e && e.kind === 'Paren') e = e.expr; return e; }
  function cval(e) { // valeur constante connue
    e = unparen(e);
    if (!e) return undefined;
    if (e.constValue !== undefined && e.constValue !== null && typeof e.constValue !== 'object') return e.constValue;
    if (e.kind === 'Literal' && e.valueKind !== 'null') return e.value;
    return undefined;
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function bid(e) { // identifiant d'un membre/appel intégré : 'Console.WriteLine', 'string.Length'…
    if (!e) return '';
    if (e.kind === 'Call') {
      if (e.target && e.target.kind === 'builtin' && e.target.name) return e.target.name;
      return bid(e.callee);
    }
    if (e.kind === 'Member') {
      if (e.member && e.member.builtin) return e.member.builtin;
      var o = e.object;
      if (o && o.kind === 'Name' && o.ref && o.ref.kind === 'type') return o.name + '.' + e.name;
      var t = o && o.type || '';
      if (t === 'string') return 'string.' + e.name;
      if (/\[/.test(t)) return 'Array.' + e.name;
      if (/^List</.test(t)) return 'List.' + e.name;
      return '';
    }
    return '';
  }
  function calleeName(e) { // nom simple de la méthode appelée
    if (!e || e.kind !== 'Call') return '';
    var c = e.callee;
    if (c && c.kind === 'Name') return c.name;
    if (c && c.kind === 'Member') return c.name;
    return '';
  }
  function userFn(e) { // LocalFunction appelée, ou null
    if (!e || e.kind !== 'Call') return null;
    if (e.target && e.target.kind === 'function') return e.target.decl || X.fnByName[e.target.name] || null;
    if (e.callee && e.callee.kind === 'Name' && X.fnByName[e.callee.name] && !(e.target && e.target.kind === 'builtin')) return X.fnByName[e.callee.name];
    return null;
  }
  function typeOf(e) { return (e && e.type && e.type.charAt(0) !== '#') ? e.type : ''; }
  function isStr(e) { return typeOf(e) === 'string'; }
  function nameOf(e) { e = unparen(e); return e && e.kind === 'Name' ? e.name : ''; }
  function sameSrc(a, b) { return a && b && srcOf(unparen(a)).replace(/\s/g, '') === srcOf(unparen(b)).replace(/\s/g, ''); }
  function blockBody(s) { return !s ? [] : s.kind === 'Block' ? (s.body || []) : [s]; }
  function bodyRange(s) {
    if (!s) return [0, 0];
    if (s.kind === 'Block') {
      var b = s.body || [];
      if (!b.length) return [0, 0];
      return [b[0].line, b[b.length - 1].endLine || b[b.length - 1].line];
    }
    return [s.line, s.endLine || s.line];
  }
  function isLoop(s) { return s && (s.kind === 'While' || s.kind === 'DoWhile' || s.kind === 'For' || s.kind === 'Foreach'); }
  function loopWord(s) {
    return s.kind === 'While' ? 'while' : s.kind === 'DoWhile' ? 'do … while' : s.kind === 'For' ? 'for' : 'foreach';
  }
  function hasInput(n) {
    return !!find(n, function (m) {
      if (m.kind !== 'Call') return false;
      var id = bid(m);
      if (id === 'Console.ReadLine' || id === 'Console.ReadKey') return true;
      var f = userFn(m);
      return !!(f && X.fnInfo.get(f) && X.fnInfo.get(f).input);
    });
  }
  function isReadLine(e) { e = unparen(e); return e && e.kind === 'Call' && bid(e) === 'Console.ReadLine'; }
  function isRandomCall(e) {
    e = unparen(e);
    if (!e || e.kind !== 'Call') return false;
    var id = bid(e);
    return id === 'Random.Next' || id === 'Random.NextDouble';
  }
  function containsRandom(n) { return !!find(n, function (m) { return isRandomCall(m); }); }

  /* =========================================================
     Types en français
     ========================================================= */
  var TN = {
    'int': ['entier', 'entiers', 'entière'], 'long': ['grand entier', 'grands entiers', 'entière (long)'], 'short': ['petit entier', 'petits entiers', 'entière (short)'],
    'byte': ['octet', 'octets', 'octet (byte)'], 'uint': ['entier positif', 'entiers positifs', 'entière positive'],
    'double': ['nombre à virgule', 'nombres à virgule', 'à virgule'], 'float': ['nombre à virgule', 'nombres à virgule', 'à virgule (float)'],
    'decimal': ['nombre décimal', 'nombres décimaux', 'décimale'], 'string': ['texte', 'textes', 'texte'], 'char': ['caractère', 'caractères', 'caractère'],
    'bool': ['booléen (vrai/faux)', 'booléens (vrai/faux)', 'booléenne (vrai/faux)'], 'object': ['objet', 'objets', 'objet'],
    'Random': ['générateur de hasard', 'générateurs de hasard', 'Random'], 'ConsoleKeyInfo': ['touche', 'touches', 'touche (ConsoleKeyInfo)'],
    'ConsoleColor': ['couleur', 'couleurs', 'couleur'], 'ConsoleKey': ['touche', 'touches', 'touche (ConsoleKey)'], 'DateTime': ['date', 'dates', 'date (DateTime)']
  };
  function parseArr(t) { // 'int[]' → {elem:'int', dims:1}
    var m = /^(.*?)((?:\[,*\])+)$/.exec(t || '');
    if (!m) return null;
    var last = /\[(,*)\]$/.exec(m[2]);
    return { elem: t.slice(0, t.length - last[0].length), dims: last[1].length + 1 };
  }
  function listElem(t) { var m = /^List<(.*)>$/.exec(t || ''); return m ? m[1] : null; }
  function tNoun(t, pl) {
    if (!t) return pl ? 'valeurs' : 'valeur';
    var a = parseArr(t);
    if (a) return (pl ? 'tableaux' : 'tableau') + (a.dims > 1 ? ' à ' + a.dims + ' dimensions' : '') + ' ' + deN(tNoun(a.elem, true));
    var l = listElem(t);
    if (l) return (pl ? 'listes' : 'liste') + ' ' + deN(tNoun(l, true));
    if (/^\(/.test(t)) return pl ? 'tuples' : 'tuple ' + t;
    if (/\?$/.test(t)) return tNoun(t.slice(0, -1), pl) + ' (ou null)';
    var e = TN[t];
    return e ? (pl ? e[1] : e[0]) : (pl ? 'valeurs ' : 'valeur ') + t;
  }
  function tAdj(t) { // « une variable … »
    var e = TN[t];
    return e ? e[2] : '';
  }
  function defaultOf(t) { // « , toutes à 0 au départ »
    if (/^(int|long|short|byte|uint|double|float|decimal)$/.test(t)) return ', toutes à 0 au départ';
    if (t === 'bool') return ', toutes à <code>false</code> au départ';
    if (t === 'char') return ', toutes vides au départ (caractère <code>\'\\0\'</code>)';
    if (t === 'string') return ', toutes vides au départ (<code>null</code> : aucun texte)';
    return '';
  }
  // « une nouvelle variable entière x » / « un nouveau tableau x »
  function newDest(t, name) {
    if (parseArr(t)) return 'un nouveau tableau ' + C(name);
    if (listElem(t)) return 'une nouvelle liste ' + C(name);
    var adj = tAdj(t);
    return 'une nouvelle variable ' + (adj ? adj + ' ' : '') + C(name);
  }

  /* =========================================================
     Notions (liens vers la théorie)
     ========================================================= */
  var NOTIONS = [
    ['variables', 'Variables', '#variables'], ['const', 'Constantes', '#variables-const'], ['operateurs', 'Opérateurs', '#operateurs'],
    ['increment', 'Incrémenter (++, +=)', '#operateurs-increment'], ['modulo', 'Modulo %', '#operateurs-modulo'], ['divEnt', 'Division entière', '#operateurs-division-entiere'],
    ['logiques', 'Opérateurs logiques && ||', '#operateurs-logiques'],
    ['conversions', 'Conversions (Parse, Convert)', '#conversions'], ['tryparse', 'TryParse', '#conversions-tryparse'], ['tryparseWhile', 'TryParse dans un while', '#conversions-tryparse-while'],
    ['cast', 'Cast (int)', '#conversions-cast'], ['console', 'Console (Write, ReadLine)', '#console'], ['readkey', 'ReadKey', '#console-readkey'],
    ['clear', 'Console.Clear', '#console-clear'], ['sleep', 'Thread.Sleep', '#console-sleep'], ['couleurs', 'Couleurs', '#console-couleurs'],
    ['interpolation', 'Interpolation $"…"', '#strings-interpolation'], ['formats', 'Formats {x:F2}', '#strings-formats'], ['strings', 'Textes (string)', '#strings'],
    ['stringMeth', 'Méthodes des strings', '#string-methodes'], ['parcourirString', 'Parcourir un texte', '#string-methodes-parcourir'], ['charMeth', 'Méthodes de char', '#string-methodes-char-methodes'],
    ['conditions', 'Conditions if / else', '#conditions'], ['ternaire', 'Opérateur ternaire ? :', '#conditions-ternaire'], ['switch', 'switch', '#switch'],
    ['switchExpr', 'Expression switch', '#switch-expression'], ['while', 'Boucles while', '#boucles-while'], ['doWhile', 'do … while', '#boucles-while-do-while'],
    ['for', 'Boucles for', '#boucles-for'], ['foreach', 'foreach', '#boucles-avance-foreach'], ['break', 'break / continue', '#boucles-avance-break'],
    ['imbriquees', 'Boucles imbriquées', '#boucles-avance-imbriquees'], ['algos', 'Algorithmes classiques', '#algos-classiques'],
    ['compteur', 'Compteur', '#algos-classiques-compteur'], ['accumulateur', 'Accumulateur (somme)', '#algos-classiques-accumulateur'],
    ['maxmin', 'Maximum / minimum', '#algos-classiques-max-min'], ['recherche', 'Recherche', '#algos-classiques-recherche'],
    ['occurrences', 'Compter des occurrences', '#algos-classiques-occurrences'], ['menu', 'Menu en boucle', '#algos-classiques-menu'],
    ['mystere', 'Nombre mystère', '#algos-classiques-nombre-mystere'], ['rejouer', 'Rejouer ?', '#algos-classiques-rejouer'], ['score', 'Score', '#algos-classiques-score'],
    ['swap', 'Échanger deux variables', '#variables-swap'],
    ['tableaux', 'Tableaux', '#tableaux'], ['tab2d', 'Tableaux à 2 dimensions', '#tableaux-2d'], ['listes', 'Listes (List)', '#listes'],
    ['fonctions', 'Fonctions', '#fonctions'], ['fonctionsRetour', 'Valeur de retour (return)', '#fonctions-retour'], ['out', 'Paramètres out', '#fonctions-out'],
    ['tuple', 'Tuples', '#fonctions-tuple'], ['saisieFn', 'Fonction de saisie validée', '#conversions-tryparse-fonction'],
    ['math', 'Math (Round, Pow…)', '#nombres-math'], ['random', 'Nombres au hasard', '#nombres-random'], ['randomShared', 'Random.Shared', '#nombres-random-shared'],
    ['elementHasard', 'Élément au hasard', '#nombres-element-hasard'], ['erreursExec', 'Exceptions (try / catch)', '#structure-erreurs-execution']
  ];
  var NOTION_IDX = {};
  NOTIONS.forEach(function (n, i) { NOTION_IDX[n[0]] = i; });
  function notion(id) { if (X && NOTION_IDX[id] !== undefined) X.notions[id] = true; }

  /* =========================================================
     Phrases pour les appels intégrés
     ========================================================= */
  var COLORS = {
    Black: 'noir', DarkBlue: 'bleu foncé', DarkGreen: 'vert foncé', DarkCyan: 'cyan foncé', DarkRed: 'rouge foncé', DarkMagenta: 'violet foncé',
    DarkYellow: 'jaune foncé', Gray: 'gris', DarkGray: 'gris foncé', Blue: 'bleu', Green: 'vert', Cyan: 'cyan (bleu clair)', Red: 'rouge',
    Magenta: 'magenta (violet)', Yellow: 'jaune', White: 'blanc'
  };
  function colorFr(e) {
    e = unparen(e);
    if (e && e.kind === 'Member' && e.object && e.object.kind === 'Name' && e.object.name === 'ConsoleColor') return COLORS[e.name] ? B(COLORS[e.name]) : C(e.name);
    return 'la couleur ' + val(e);
  }
  function colorIn(e) {
    var u = unparen(e);
    if (u && u.kind === 'Member' && u.object && u.object.kind === 'Name' && u.object.name === 'ConsoleColor') return 'en ' + colorFr(u);
    return 'dans la couleur ' + val(e);
  }
  // phrase courte d'une fonction (« affiche `t` en couleur ») avec les vrais arguments de l'appel
  function fnShort(f, call) {
    var fi = X.fnInfo.get(f);
    var s = fi && fi.short || '';
    if (!s || !call) return s;
    (f.params || []).forEach(function (p, i) {
      var a = (call.args || [])[i];
      if (!a || !a.expr || a.name) return;
      var x = unparen(a.expr), rep = null;
      if (x.kind === 'Literal' && x.valueKind === 'string') rep = isDecor(x.value) ? 'une ligne de séparation' : q(trunc(String(x.value).trim(), 40));
      else if (isSimple(x) && srcOf(x).length <= 25) rep = C(srcOf(x));
      else if (x.kind === 'Interpolated' || (x.kind === 'Binary' && x.op === '+' && isStr(x))) rep = shortDisplay(x);
      if (rep) s = s.split('<code>' + esc(p.name) + '</code>').join(rep);
    });
    return s;
  }
  var PARSE_T = { 'int': 'un nombre entier', 'long': 'un nombre entier', 'short': 'un nombre entier', 'byte': 'un nombre entier (0 à 255)', 'double': 'un nombre (à virgule ou non)', 'float': 'un nombre (à virgule ou non)', 'decimal': 'un nombre décimal', 'char': 'un seul caractère', 'bool': '<code>true</code> ou <code>false</code>' };
  function parseOwner(id) { return id.split('.')[0]; }
  var CHAIN_ADJ = { 'string.Trim': 'sans les espaces autour', 'string.TrimStart': 'sans les espaces au début', 'string.TrimEnd': 'sans les espaces à la fin', 'string.ToLower': 'mis en minuscules', 'string.ToUpper': 'mis en majuscules' };
  var CHAIN_VERB = { 'string.Trim': 'enlève les espaces au début et à la fin', 'string.TrimStart': 'enlève les espaces au début', 'string.TrimEnd': 'enlève les espaces à la fin', 'string.ToLower': 'le met en minuscules', 'string.ToUpper': 'le met en majuscules' };
  function stripCoal(e) { // Console.ReadLine() ?? ""  →  Console.ReadLine()
    var u = unparen(e);
    if (u && u.kind === 'Binary' && u.op === '??' && isReadLine(u.left)) return unparen(u.left);
    return u;
  }
  function chainOf(e) { // s.Trim().ToLower() → { base: s, steps: ['string.Trim', 'string.ToLower'] }
    var steps = [], u = unparen(e);
    while (u && u.kind === 'Call' && CHAIN_ADJ[bid(u)] && u.callee && u.callee.kind === 'Member') { steps.unshift(bid(u)); u = unparen(u.callee.object); }
    return steps.length ? { base: stripCoal(u), steps: steps } : null;
  }
  function srcPhrase(e) { // « ce que tape l'utilisateur » ou la valeur
    e = stripCoal(e);
    if (isReadLine(e)) return 'ce que tape l\'utilisateur';
    var ch = chainOf(e);
    if (ch && isReadLine(ch.base)) return 'ce que tape l\'utilisateur, ' + joinList(ch.steps.map(function (s) { return CHAIN_ADJ[s]; }));
    return val(e);
  }
  function argE(e, i) { return e && e.args && e.args[i] ? e.args[i].expr : null; }
  function outTarget(a) {
    if (!a) return '';
    if (a.outDecl) return C(a.outDecl.name);
    return a.expr ? C(srcOf(a.expr)) : '';
  }
  // Random.Next(...) → « un nombre au hasard entre 1 et 3 (4 est exclu) »
  function randomNoun(e) {
    notion('random');
    if (e.callee && e.callee.object && /Random\.Shared/.test(bid(e.callee.object) || srcOf(e.callee.object))) notion('randomShared');
    if (bid(e) === 'Random.NextDouble') return 'un nombre à virgule au hasard entre 0 et 1 (1 exclu)';
    var n = (e.args || []).length, a = argE(e, 0), b = argE(e, 1);
    if (n === 0) return 'un grand nombre entier positif au hasard';
    if (n === 1) {
      var ua = unparen(a), va = cval(a);
      if (ua && ua.kind === 'Member' && /^(Length|Count)$/.test(ua.name)) {
        notion('elementHasard');
        return 'un numéro de case au hasard de ' + C(srcOf(ua.object)) + ' (entre 0 et ' + C(srcOf(ua) + ' - 1') + ')';
      }
      if (isNum(va)) return 'un nombre au hasard entre 0 et ' + numFr(va - 1) + ' (' + numFr(va) + ' est exclu)';
      return 'un nombre au hasard entre 0 et ' + C(srcOf(a) + ' - 1') + ' (' + C(srcOf(a)) + ' est exclu)';
    }
    var vA = cval(a), vB = cval(b);
    var lo = isNum(vA) ? numFr(vA) : C(srcOf(a));
    var hi, excl;
    var ub = unparen(b);
    if (isNum(vB)) { hi = numFr(vB - 1); excl = numFr(vB); }
    else if (ub && ub.kind === 'Binary' && ub.op === '+' && cval(ub.right) === 1) { hi = C(srcOf(ub.left)); excl = C(srcOf(ub)); }
    else if (ub && ub.kind === 'Member' && /^(Length|Count)$/.test(ub.name)) { notion('elementHasard'); hi = C(srcOf(ub) + ' - 1'); excl = C(srcOf(ub)); }
    else { hi = C(srcOf(b) + ' - 1'); excl = C(srcOf(b)); }
    return 'un nombre au hasard entre ' + lo + ' et ' + hi + ' (' + excl + ' est exclu)';
  }
  var FMT = function (f) {
    if (!f) return '';
    var m;
    if ((m = /^[Ff](\d*)$/.exec(f))) return m[1] === '0' ? 'arrondi sans décimale' : 'avec ' + (m[1] || '2') + ' décimale' + ((m[1] || '2') === '1' ? '' : 's');
    if ((m = /^[Nn](\d*)$/.exec(f))) return 'avec séparateur de milliers' + (m[1] === '0' ? '' : ' et ' + (m[1] || '2') + ' décimales');
    if ((m = /^[Cc](\d*)$/.exec(f))) return 'au format monétaire';
    if ((m = /^[Pp](\d*)$/.exec(f))) return 'en pourcentage';
    if ((m = /^[Dd](\d+)$/.exec(f))) return 'sur ' + m[1] + ' chiffres (complété avec des 0 devant)';
    if ((m = /^[Ee]\d*$/.exec(f))) return 'en notation scientifique';
    if ((m = /^0(?:\.(0+))?$/.exec(f))) return m[1] ? 'avec ' + m[1].length + ' décimales' : 'arrondi sans décimale';
    if (/^#/.test(f)) return 'avec le format ' + C(f);
    if (/[Hhm]/.test(f)) return 'au format heure ' + C(f);
    return 'avec le format ' + C(f);
  };
  function alignFr(al) {
    var v = cval(al);
    if (!isNum(v)) return 'aligné sur ' + C(srcOf(al)) + ' caractères';
    return v < 0 ? 'aligné à gauche sur ' + (-v) + ' caractères' : 'aligné à droite sur ' + v + ' caractères';
  }
  function holeNote(p) {
    var notes = [];
    if (p.format) { notes.push(FMT(p.format)); notion('formats'); }
    if (p.align) { notes.push(alignFr(p.align)); notion('formats'); }
    return notes.join(', ');
  }

  // phrase nominale d'un appel intégré (ou null)
  function builtinNoun(e) {
    var id = bid(e), cal = e.callee, o = cal && cal.kind === 'Member' ? cal.object : null;
    var a0 = argE(e, 0), a1 = argE(e, 1), n = (e.args || []).length;
    var os = o ? srcPhrase(o) : '';
    var m;
    var ch = chainOf(e);
    if (ch && (ch.steps.length > 1 || isReadLine(ch.base))) { notion('stringMeth'); return srcPhrase(ch.base) + ', ' + joinList(ch.steps.map(function (s) { return CHAIN_ADJ[s]; })); }
    switch (id) {
      case 'Console.ReadLine': notion('console'); return 'ce que tape l\'utilisateur (au clavier, jusqu\'à Entrée)';
      case 'Console.ReadKey': notion('readkey'); return 'la touche sur laquelle l\'utilisateur appuie' + (a0 && cval(a0) === true ? ' (sans l\'afficher)' : '');
      case 'Random.Next': case 'Random.NextDouble': return randomNoun(e);
      case 'Math.Round': notion('math'); return n > 1 ? val(a0) + ' arrondi à ' + val(a1) + ' décimale' + (cval(a1) === 1 ? '' : 's') : val(a0) + ' arrondi à l\'entier le plus proche';
      case 'Math.Floor': notion('math'); return val(a0) + ' arrondi vers le bas';
      case 'Math.Ceiling': notion('math'); return val(a0) + ' arrondi vers le haut';
      case 'Math.Truncate': notion('math'); return val(a0) + ' sans sa partie décimale';
      case 'Math.Pow': notion('math'); return val(a0) + ' puissance ' + val(a1) + (cval(a1) === 2 ? ' (au carré)' : cval(a1) === 3 ? ' (au cube)' : '');
      case 'Math.Sqrt': notion('math'); return 'la racine carrée de ' + val(a0);
      case 'Math.Abs': notion('math'); return 'la valeur absolue de ' + val(a0) + ' (le nombre sans son signe -)';
      case 'Math.Max': notion('math'); return 'le plus grand des deux nombres ' + val(a0) + ' et ' + val(a1);
      case 'Math.Min': notion('math'); return 'le plus petit des deux nombres ' + val(a0) + ' et ' + val(a1);
      case 'Math.Clamp': notion('math'); return val(a0) + ' ramené entre ' + val(a1) + ' et ' + val(argE(e, 2));
      case 'Math.Sign': notion('math'); return 'le signe de ' + val(a0) + ' (-1, 0 ou 1)';
      case 'string.ToUpper': notion('stringMeth'); return os + ' en majuscules';
      case 'string.ToLower': notion('stringMeth'); return os + ' en minuscules';
      case 'string.Trim': notion('stringMeth'); return os + ' sans les espaces au début et à la fin';
      case 'string.TrimStart': notion('stringMeth'); return os + ' sans les espaces au début';
      case 'string.TrimEnd': notion('stringMeth'); return os + ' sans les espaces à la fin';
      case 'string.Substring':
        notion('stringMeth');
        if (n === 1) return 'la fin de ' + os + ' à partir de la position ' + val(a0);
        var d = cval(a0), l = cval(a1);
        if (d === 0 && isNum(l)) return 'les ' + l + ' premiers caractères de ' + os + ' (positions 0 à ' + (l - 1) + ')';
        if (isNum(d) && l === 1) return 'le caractère n° ' + d + ' de ' + os + ', sous forme de texte';
        return 'le morceau de ' + os + ' qui commence à la position ' + val(a0) + ' et fait ' + val(a1) + ' caractère(s)' + (isNum(d) && isNum(l) ? ' (positions ' + d + ' à ' + (d + l - 1) + ')' : '');
      case 'string.Replace': notion('stringMeth'); return os + ' dans lequel chaque ' + val(a0) + ' est remplacé par ' + val(a1);
      case 'string.Split': notion('stringMeth'); return 'les morceaux de ' + os + ' découpés à chaque ' + (a0 ? val(a0) : 'espace') + ' (un tableau de textes)';
      case 'string.Contains': notion('stringMeth'); return '<code>true</code> si ' + os + ' contient ' + val(a0) + ', sinon <code>false</code>';
      case 'string.StartsWith': notion('stringMeth'); return '<code>true</code> si ' + os + ' commence par ' + val(a0);
      case 'string.EndsWith': notion('stringMeth'); return '<code>true</code> si ' + os + ' finit par ' + val(a0);
      case 'string.IndexOf': notion('stringMeth'); return 'la position de ' + val(a0) + ' dans ' + os + ' (-1 s\'il n\'y est pas)';
      case 'string.LastIndexOf': notion('stringMeth'); return 'la position de la dernière apparition de ' + val(a0) + ' dans ' + os + ' (-1 si absent)';
      case 'string.Insert': notion('stringMeth'); return os + ' avec ' + val(a1) + ' inséré à la position ' + val(a0);
      case 'string.Remove': notion('stringMeth'); return n > 1 ? os + ' sans les ' + val(a1) + ' caractère(s) à partir de la position ' + val(a0) : os + ' coupé à partir de la position ' + val(a0);
      case 'string.PadLeft': notion('stringMeth'); return os + ' complété avec des espaces à gauche pour faire ' + val(a0) + ' caractères (aligné à droite)';
      case 'string.PadRight': notion('stringMeth'); return os + ' complété avec des espaces à droite pour faire ' + val(a0) + ' caractères (aligné à gauche)';
      case 'string.ToCharArray': notion('stringMeth'); return 'les lettres de ' + os + ' rangées dans un tableau de caractères';
      case 'string.Equals': notion('stringMeth'); return '<code>true</code> si ' + (o && o.kind === 'Name' && o.ref && o.ref.kind === 'type' ? val(a0) + ' est égal à ' + val(a1) : os + ' est égal à ' + val(a0));
      case 'string.CompareTo': notion('stringMeth'); return 'la comparaison alphabétique de ' + os + ' avec ' + val(a0) + ' (négatif, 0 ou positif)';
      case 'string.Join': notion('stringMeth'); return 'les éléments de ' + val(a1) + ' mis bout à bout, séparés par ' + val(a0);
      case 'string.IsNullOrEmpty': notion('stringMeth'); return '<code>true</code> si ' + val(a0) + ' est vide';
      case 'string.IsNullOrWhiteSpace': notion('stringMeth'); return '<code>true</code> si ' + val(a0) + ' est vide ou ne contient que des espaces';
      case 'string.Format': notion('strings'); return 'le texte ' + q(cval(a0)) + ' où {0}, {1}… sont remplacés par les valeurs suivantes';
      case 'string.Concat': notion('strings'); return 'les textes ' + (e.args || []).map(function (a) { return val(a.expr); }).join(', ') + ' collés bout à bout';
      case 'char.ToUpper': notion('charMeth'); return val(a0) + ' en majuscule';
      case 'char.ToLower': notion('charMeth'); return val(a0) + ' en minuscule';
      case 'char.GetNumericValue': notion('charMeth'); return 'la valeur du chiffre ' + val(a0);
      case 'List.Contains': notion('listes'); return '<code>true</code> si la liste ' + os + ' contient ' + val(a0);
      case 'List.IndexOf': notion('listes'); return 'la position de ' + val(a0) + ' dans la liste ' + os + ' (-1 si absent)';
      case 'List.ToArray': notion('listes'); return 'les éléments de ' + os + ' copiés dans un tableau';
      case 'List.Last': notion('listes'); return 'le dernier élément de ' + os;
      case 'List.First': notion('listes'); return 'le premier élément de ' + os;
      case 'Array.GetLength': notion('tab2d'); return cval(a0) === 0 ? 'le nombre de lignes de ' + os : cval(a0) === 1 ? 'le nombre de colonnes de ' + os : 'la taille de ' + os + ' dans la dimension ' + val(a0);
      case 'Array.IndexOf': notion('tableaux'); return 'la position de ' + val(a1) + ' dans le tableau ' + val(a0) + ' (-1 si absent)';
      case 'Array.Clone': notion('tableaux'); return 'une copie du tableau ' + os;
      case 'Array.Contains': notion('tableaux'); return '<code>true</code> si le tableau ' + os + ' contient ' + val(a0);
      case 'Convert.ToInt32': case 'Convert.ToInt64': notion('conversions'); return srcPhrase(a0) + ', converti en nombre entier' + (cval(a0) === undefined && /double|decimal|float/.test(typeOf(a0)) ? ' (arrondi au plus proche)' : '');
      case 'Convert.ToDouble': case 'Convert.ToDecimal': notion('conversions'); return srcPhrase(a0) + ', converti en nombre à virgule';
      case 'Convert.ToString': notion('conversions'); return val(a0) + ' converti en texte';
      case 'Convert.ToChar': notion('conversions'); return val(a0) + ' converti en caractère';
      case 'Convert.ToBoolean': notion('conversions'); return val(a0) + ' converti en booléen';
      case 'Environment.Exit': return 'l\'arrêt du programme';
    }
    if ((m = /^(int|long|short|byte|double|float|decimal|char|bool)\.Parse$/.exec(id))) {
      notion('conversions');
      return srcPhrase(a0) + ', converti en ' + PARSE_T[m[1]].replace(/^un |^une /, '') + ' (<code>' + m[1] + '.Parse</code> plante si ce n\'est pas possible)';
    }
    if ((m = /^(int|long|short|byte|double|float|decimal|char|bool)\.TryParse$/.exec(id))) {
      notion('tryparse');
      return '<code>true</code> si ' + srcPhrase(a0) + ' est ' + PARSE_T[m[1]] + ' valide (rangé alors dans ' + outTarget(e.args[1]) + '), sinon <code>false</code>';
    }
    if ((m = /^(char)\.(Is\w+)$/.exec(id))) { notion('charMeth'); return '<code>true</code> si ' + condCall(e, false); }
    if (/\.ToString$/.test(id) || calleeName(e) === 'ToString') {
      notion('conversions');
      if (a0 && isStr(a0)) { var f = FMT(cval(a0)); if (f) notion('formats'); return os + ' écrit en texte ' + (f || ''); }
      return os + ' converti en texte';
    }
    return null;
  }

  /* =========================================================
     Expressions → phrases nominales (« la valeur de … »)
     ========================================================= */
  function isSimple(e) {
    e = unparen(e);
    if (!e) return true;
    switch (e.kind) {
      case 'Name': case 'Literal': return true;
      case 'Member':
        if (e.member && /^ConsoleColor\./.test(e.member.builtin || '')) return false;
        return isSimple(e.object) && e.object.kind !== 'Call';
      case 'Index': return isSimple(e.object) && (e.indices || []).every(isSimple) && srcOf(e).length <= 30;
      case 'Unary': return (e.op === '-' || e.op === '+') && isSimple(e.operand);
      case 'Postfix': return isSimple(e.operand);
      case 'Binary': return /^[-+*\/%]$/.test(e.op) && !isStr(e) && isSimple(e.left) && isSimple(e.right) && srcOf(e).length <= 30;
      case 'Cast': return false;
    }
    return false;
  }
  function litPhrase(e) {
    switch (e.valueKind) {
      case 'string': return e.value === '' ? 'un texte vide (<code>""</code>)' : C(e.raw || JSON.stringify(e.value));
      case 'char': return C(e.raw || ("'" + e.value + "'"));
      case 'bool': return C(String(e.value)) + (e.value ? ' (vrai)' : ' (faux)');
      case 'null': return '<code>null</code> (rien)';
      default: return C(e.raw != null ? e.raw : String(e.value));
    }
  }
  function val(e) {
    try { return val0(e); } catch (err) { oops(err); return e ? C(srcOf(e)) : 'une valeur'; }
  }
  function val0(e) {
    if (!e) return 'une valeur';
    var u = unparen(e);
    if (u.kind === 'Literal') return litPhrase(u);
    if (u.kind === 'Member' && u.object && u.object.kind === 'Name' && u.object.name === 'ConsoleColor') return 'la couleur ' + colorFr(u);
    if (u.kind === 'Binary' && /^[-+*\/%]$/.test(u.op)) markOps(u);
    if (isSimple(u)) return C(srcOf(e));
    switch (u.kind) {
      case 'Call': return callNoun(u);
      case 'Member': return memberNoun(u);
      case 'Index': return indexNoun(u);
      case 'Interpolated': notion('interpolation'); return 'le texte ' + textDesc(u, true);
      case 'Binary': return binaryNoun(u);
      case 'Unary':
        if (u.op === '!') { notion('logiques'); return '<code>true</code> si ' + cond(u.operand, true) + ', sinon <code>false</code>'; }
        return C(srcOf(u));
      case 'Conditional': notion('ternaire');
        return val(u.then) + ' si ' + cond(u.cond) + ', sinon ' + val(u['else']);
      case 'Cast': return castNoun(u);
      case 'New': return newNoun(u);
      case 'NewArray': return newArrayNoun(u);
      case 'ArrayInit': case 'Collection': return 'les valeurs ' + elemsList(u.elements);
      case 'Tuple': notion('tuple'); return 'le groupe de valeurs (' + (u.elements || []).map(function (x) { return val(x); }).join(', ') + ')';
      case 'SwitchExpr': notion('switchExpr'); return switchExprNoun(u);
      case 'Assign': return C(srcOf(u));
    }
    return C(srcOf(e));
  }
  function markOps(u) {
    if (u.op === '%') notion('modulo');
    else if (u.op === '/' && /^(int|long|short|byte)$/.test(typeOf(u))) notion('divEnt');
    notion('operateurs');
  }
  function elemsList(els) {
    els = els || [];
    if (!els.length) return '(aucune)';
    var parts = els.slice(0, 6).map(function (x) { return x && x.kind === 'ArrayInit' ? '{…}' : C(srcOf(x)); });
    return joinList(parts) + (els.length > 6 ? ' … (' + els.length + ' valeurs en tout)' : '');
  }
  function callNoun(e) {
    var f = userFn(e);
    if (f) return 'le résultat de la fonction ' + fnRef(f) + argsDesc(e, f);
    var b = builtinNoun(e);
    if (b) return b;
    return 'le résultat de ' + C(srcOf(e));
  }
  function memberNoun(e) {
    var id = bid(e), o = e.object;
    if (id === 'Array.Length') { notion('tableaux'); return 'le nombre de cases de ' + val(o); }
    if (id === 'string.Length') { notion('stringMeth'); return 'le nombre de caractères de ' + srcPhrase(o); }
    if (id === 'List.Count') { notion('listes'); return 'le nombre d\'éléments de la liste ' + val(o); }
    if (id === 'ConsoleKeyInfo.KeyChar') { notion('readkey'); return 'le caractère de ' + (o && o.kind === 'Call' ? 'la touche appuyée' : val(o)); }
    if (id === 'ConsoleKeyInfo.Key') { notion('readkey'); return 'le nom de ' + (o && o.kind === 'Call' ? 'la touche appuyée' : 'la touche ' + val(o)); }
    if (id === 'DateTime.Now') return 'la date et l\'heure actuelles';
    if (/\.MaxValue$/.test(id)) return 'la plus grande valeur possible d\'un ' + C(id.split('.')[0]);
    if (/\.MinValue$/.test(id)) return 'la plus petite valeur possible d\'un ' + C(id.split('.')[0]);
    if (id === 'Math.PI') return 'le nombre π (3,14159…)';
    return C(srcOf(e));
  }
  function indexNoun(e) {
    var idx = e.indices || [];
    var r = unparen(idx[0]);
    if (idx.length === 1 && r && isRandomCall(r)) {
      notion('elementHasard'); addMotif('tirageTableau', 'Tirage au hasard dans un tableau', e.line);
      return 'une case au hasard de ' + val(e.object);
    }
    if (/^string$/.test(typeOf(e.object))) return 'le caractère n° ' + val(idx[0]) + ' de ' + val(e.object);
    if (idx.length === 2) return 'la case [' + val(idx[0]) + ', ' + val(idx[1]) + '] de ' + val(e.object);
    return 'la case ' + val(idx[0]) + ' de ' + val(e.object);
  }
  function binaryNoun(e) {
    if (/^(==|!=|<|>|<=|>=|&&|\|\||!)$/.test(e.op)) return '<code>true</code> si ' + cond(e) + ', sinon <code>false</code>';
    if (e.op === '+' && isStr(e)) { notion('strings'); return 'le texte ' + textDesc(e, true); }
    if (e.op === '??') return val(e.left) + ' (ou ' + val(e.right) + ' s\'il est <code>null</code>)';
    markOps(e);
    var s = srcOf(e);
    var note = '';
    if (e.op === '%') note = ' (le reste de la division de ' + val(e.left) + ' par ' + val(e.right) + ')';
    else if (e.op === '/' && /^(int|long|short|byte)$/.test(typeOf(e))) note = ' (division entière : la partie après la virgule est perdue)';
    return 'le résultat du calcul ' + C(s) + note;
  }
  function castNoun(e) {
    notion('cast');
    var t = e.typeRef && e.typeRef.text || typeOf(e), from = typeOf(e.expr);
    if (t === 'char') return 'le caractère dont le code est ' + val(e.expr);
    if (/^(int|long)$/.test(t) && /double|float|decimal/.test(from)) return val(e.expr) + ' converti en entier (la partie après la virgule est coupée)';
    if (/^(int|long)$/.test(t) && from === 'char') return 'le code numérique du caractère ' + val(e.expr);
    if (/^(double|float|decimal)$/.test(t)) return val(e.expr) + ' converti en nombre à virgule (pour garder les décimales)';
    return val(e.expr) + ' converti en ' + C(t);
  }
  function newNoun(e) {
    var t = e.typeRef ? e.typeRef.text : typeOf(e);
    var ty = typeOf(e) || t;
    if (/^Random/.test(ty)) { notion('random'); return 'un nouveau générateur de nombres au hasard'; }
    var le = listElem(ty);
    if (le) {
      notion('listes');
      var init = e.init || (e.args && e.args.length && e.args[0].expr && /\[|List/.test(typeOf(e.args[0].expr)) ? null : null);
      if (init && init.length) return 'une liste ' + deN(tNoun(le, true)) + ' contenant ' + elemsList(init);
      if (e.args && e.args.length && e.args[0].expr && /\[|List/.test(typeOf(e.args[0].expr))) return 'une liste ' + deN(tNoun(le, true)) + ' contenant une copie de ' + val(e.args[0].expr);
      return 'une liste vide ' + deN(tNoun(le, true));
    }
    if (ty === 'string' && e.args && e.args.length === 2) return 'un texte formé de ' + val(e.args[1].expr) + ' fois le caractère ' + val(e.args[0].expr);
    if (ty === 'string' && e.args && e.args.length === 1) return 'un texte formé des caractères de ' + val(e.args[0].expr);
    return 'un nouvel objet ' + C(t || 'new()');
  }
  function newArrayNoun(e) {
    notion('tableaux');
    var et = e.elemType ? e.elemType.text : (parseArr(typeOf(e)) || {}).elem;
    var sizes = e.sizes || [];
    if (e.init && e.init.elements) return 'un tableau ' + deN(tNoun(et, true)) + ' contenant ' + elemsList(e.init.elements);
    if (sizes.length >= 2) { notion('tab2d'); return 'un tableau à 2 dimensions de ' + val(sizes[0]) + ' lignes × ' + val(sizes[1]) + ' colonnes ' + deN(tNoun(et, true)); }
    var s = sizes[0], v = cval(s);
    if (isNum(v)) return 'un tableau de ' + v + ' ' + tNoun(et, v > 1) + ' (cases 0 à ' + (v - 1) + ')';
    return 'un tableau de ' + val(s) + ' ' + tNoun(et, true) + ' (cases 0 à ' + C(srcOf(s) + ' - 1') + ')';
  }
  function switchExprNoun(e) {
    var arms = (e.arms || []).slice(0, 5).map(function (a) {
      if (!a.pattern) return val(a.result) + ' dans les autres cas';
      var p = a.pattern;
      var ps = p.kind === 'PatRel' ? (REL_FR[p.op] || p.op).replace(/^est /, '') + ' ' + val(p.value) : val(p);
      return val(a.result) + ' si ' + ps;
    });
    return 'selon la valeur de ' + val(e.expr) + ' : ' + arms.join(' ; ') + ((e.arms || []).length > 5 ? ' ; …' : '');
  }

  // Description d'un texte affiché (littéral, interpolation, concaténation)
  function textParts(e, out) {
    out = out || [];
    var u = unparen(e);
    if (!u) return out;
    if (u.kind === 'Literal' && u.valueKind === 'string') out.push({ text: String(u.value) });
    else if (u.kind === 'Interpolated') {
      notion('interpolation');
      (u.parts || []).forEach(function (p) { if (p.expr) out.push({ expr: p.expr, align: p.align, format: p.format }); else out.push({ text: p.text || '' }); });
    } else if (u.kind === 'Binary' && u.op === '+' && isStr(u)) { notion('strings'); textParts(u.left, out); textParts(u.right, out); }
    else out.push({ expr: u });
    return out;
  }
  function holeVal(p) {
    var e = p.expr, n = holeNote(p);
    var u = unparen(e);
    var base;
    if (u.kind === 'Call' && userFn(u) && srcOf(u).length <= 40) base = 'le résultat de ' + C(srcOf(u));
    else if (u.kind === 'Literal' && u.valueKind === 'char' && /^\s$/.test(String(u.value))) base = 'un espace';
    else if (!isSimple(u) && (u.kind === 'Call' || u.kind === 'Conditional' || u.kind === 'Member' || u.kind === 'Cast') && (function () { var t = val(u); base = t; return t.replace(/<[^>]*>/g, '').length < 110 && !/^le résultat de /.test(t); })()) { /* base = description */ }
    else if (isSimple(u) || srcOf(u).length <= 28) base = 'la valeur de ' + C(srcOf(u));
    else base = val(u);
    return base + (n ? ' ' + n : '');
  }
  function textDesc(e, asNoun) {
    var parts = textParts(e);
    var nExpr = parts.filter(function (p) { return p.expr; }).length;
    if (!nExpr) return q(parts.map(function (p) { return p.text; }).join(''));
    var items = parts.filter(function (p, i) { return p.expr || /\S/.test(p.text) || (i > 0 && i < parts.length - 1) || parts.length <= 2; });
    if (nExpr <= 2 && items.length <= 4) {
      var out = '';
      items.forEach(function (p, i) {
        var s = p.expr ? holeVal(p) : /\S/.test(p.text) ? q(p.text) : (p.text === ' ' ? 'un espace' : p.text.indexOf('\n') >= 0 ? 'un saut de ligne' : 'des espaces');
        out += i === 0 ? s : i === 1 ? ' suivi ' + deN(s) : ', puis ' + s;
      });
      return out;
    }
    return tplDesc(e, true);
  }
  // modèle : « Essai n°{x} … » (chaque {…} remplacé par sa valeur)
  function tplDesc(e, withNote) {
    var parts = textParts(e);
    if (!parts.some(function (p) { return p.expr; })) return q(parts.map(function (p) { return p.text; }).join(''));
    var tpl = '', notes = [], len = 0;
    parts.forEach(function (p) {
      if (len > 110) return;
      if (p.expr) { var s = srcOf(p.expr); tpl += '<code>{' + esc(trunc(s, 30)) + '}</code>'; len += s.length + 2; var n = holeNote(p); if (n) notes.push(C(trunc(s, 30)) + ' ' + n); }
      else { var t = String(p.text).replace(/\r/g, '').replace(/\n/g, ' ⏎ ').replace(/\t/g, ' '); tpl += esc(trunc(t, 110 - len + 1)); len += t.length; }
    });
    tpl = tpl.replace(/^\s+|\s+$/g, '').replace(/ {2,}/g, ' ');
    if (!withNote) return '« ' + tpl + ' »';
    return '« ' + tpl + ' » (chaque <code>{…}</code> est remplacé par sa valeur' + (notes.length ? ' ; ' + notes.slice(0, 4).join(', ') : '') + ')';
  }
  function partsDesc(parts) {
    var items = parts.filter(function (p) { return p.expr || p.text; });
    if (!items.length) return 'rien';
    return items.map(function (p) { return p.expr ? holeVal(p) : /\S/.test(p.text) ? q(p.text) : (p.text === ' ' ? 'un espace' : 'des espaces'); }).join(' puis ');
  }
  function displayDesc(e) {
    var u = unparen(e);
    if (!u) return 'rien';
    if (u.kind === 'Literal' && u.valueKind === 'string') return q(u.value);
    if (u.kind === 'Interpolated' || (u.kind === 'Binary' && u.op === '+' && isStr(u))) return textDesc(u);
    if (u.kind === 'Literal') return 'la valeur ' + litPhrase(u);
    if (typeOf(u) === 'bool' && !isSimple(u) && (u.kind === 'Binary' || u.kind === 'Unary' || (u.kind === 'Call' && !userFn(u)))) { var bc = u.kind === 'Call' ? builtinNoun(u) : null; var cc = bc && /^<code>true<\/code> si /.test(bc) ? bc.replace(/^<code>true<\/code> si /, '').replace(/, sinon <code>false<\/code>$/, '') : cond(u); return '<code>True</code> si ' + cc + ', sinon <code>False</code> (C# écrit les booléens avec une majuscule)'; }
    if (isSimple(u)) {
      var t = typeOf(u);
      if (parseArr(t)) return C(srcOf(u)) + ' — attention : afficher un tableau directement écrit son type (<code>System.Int32[]</code>…), pas son contenu';
      return 'la valeur de ' + C(srcOf(u));
    }
    return val(u);
  }

  /* =========================================================
     Conditions → propositions (« nb est plus grand que 0 »)
     ========================================================= */
  var REL_FR = { '==': 'est égal à', '!=': 'est différent de', '<': 'est plus petit que', '<=': 'est inférieur ou égal à', '>': 'est plus grand que', '>=': 'est supérieur ou égal à' };
  var REL_NEG = { '==': '!=', '!=': '==', '<': '>=', '<=': '>', '>': '<=', '>=': '<' };
  var REL_FLIP = { '<': '>', '>': '<', '<=': '>=', '>=': '<=', '==': '==', '!=': '!=' };
  function opnd(e) {
    var u = unparen(e);
    if (!u) return 'la valeur';
    if (isReadLine(u)) return 'ce que tape l\'utilisateur';
    if (isSimple(u)) return C(srcOf(u));
    if (srcOf(u).length <= 30 && (u.kind === 'Member' || u.kind === 'Index')) return C(srcOf(u));
    return val(u);
  }
  function cond(e, neg) {
    try { return cond0(e, !!neg); } catch (err) { oops(err); return (neg ? 'la condition ' + C(srcOf(e)) + ' est fausse' : 'la condition ' + C(srcOf(e)) + ' est vraie'); }
  }
  function boolWord(v) { return v ? 'vrai (<code>true</code>)' : 'faux (<code>false</code>)'; }
  function relPhrase(op, l, r, subj) {
    // l, r : expressions ; subj : false → ne pas répéter le sujet
    var ul = unparen(l), ur = unparen(r);
    var isS = isStr(ul) || isStr(ur) || typeOf(ul) === 'char' || typeOf(ur) === 'char';
    var s = subj === false ? '' : opnd(l) + ' ';
    // littéraux booléens
    var bv = cval(ur);
    if (typeof bv === 'boolean' && (op === '==' || op === '!=')) return s + 'est ' + boolWord(op === '==' ? bv : !bv);
    // x % 2 == 0
    if (ul && ul.kind === 'Binary' && ul.op === '%' && isNum(cval(ur)) && (op === '==' || op === '!=')) {
      notion('modulo');
      var d = cval(ul.right), rv = cval(ur), eq = op === '==';
      if (d === 2 && (rv === 0 || rv === 1)) return opnd(ul.left) + ' est ' + ((rv === 0) === eq ? 'pair' : 'impair');
      if (rv === 0) return opnd(ul.left) + (eq ? ' est' : ' n\'est pas') + ' divisible par ' + opnd(ul.right) + ' (reste de la division = 0)';
    }
    if (isStr(ul) && ur && ur.kind === 'Literal' && ur.value === '' && (op === '==' || op === '!=')) return s + (op === '==' ? 'est vide' : 'n\'est pas vide');
    // longueur : mot.Length == 1
    if (ul && ul.kind === 'Member' && /^(Length|Count)$/.test(ul.name) && isNum(cval(ur)) && (op === '==' || op === '!=') && subj !== false) {
      var nb = cval(ur), unit = isStr(ul.object) ? 'caractère' : /^List/.test(typeOf(ul.object)) ? 'élément' : 'case';
      return opnd(ul.object) + (op === '==' ? ' contient exactement ' : ' ne contient pas exactement ') + plural(nb, unit);
    }
    if (isS && op === '==') return s + 'vaut ' + opnd(r);
    if (isS && op === '!=') return s + 'ne vaut pas ' + opnd(r);
    var rel = REL_FR[op];
    if (subj === false) rel = rel.replace(/^est /, '');
    return s + rel + ' ' + opnd(r);
  }
  // plusieurs comparaisons sur le même sujet : « x vaut "o" ou "O" », « x ne vaut ni "o" ni "n »
  function relGroup(items, and) {
    var subj = opnd(items[0].l);
    var ops = items.map(function (it) { return it.op; });
    var allS = items.every(function (it) { return isStr(unparen(it.l)) || typeOf(unparen(it.l)) === 'char'; });
    var same = ops.every(function (o) { return o === ops[0]; });
    if (same && ops[0] === '==' && !and) return subj + (allS ? ' vaut ' : ' est égal à ') + joinList(items.map(function (it) { return opnd(it.r); }), 'ou');
    if (same && ops[0] === '!=' && and) return subj + (allS ? ' ne vaut ni ' : ' n\'est égal ni à ') + items.map(function (it) { return opnd(it.r); }).join(allS ? ' ni ' : ' ni à ');
    // intervalle
    if (items.length === 2) {
      var o1 = ops[0], o2 = ops[1], L = items[0], R = items[1];
      if (and && ((o1 === '>=' && o2 === '<=') || (o1 === '<=' && o2 === '>='))) {
        var lo = o1 === '>=' ? L.r : R.r, hi = o1 === '>=' ? R.r : L.r;
        return subj + ' est compris entre ' + opnd(lo) + ' et ' + opnd(hi) + ' (bornes incluses)';
      }
      if (!and && ((o1 === '<' && o2 === '>') || (o1 === '>' && o2 === '<'))) {
        var lo2 = o1 === '<' ? L.r : R.r, hi2 = o1 === '<' ? R.r : L.r;
        return subj + ' n\'est pas compris entre ' + opnd(lo2) + ' et ' + opnd(hi2) + ' (trop petit ou trop grand)';
      }
    }
    return items.map(function (it, i) { return relPhrase(it.op, it.l, it.r, i === 0 ? undefined : false); }).join(and ? ' et ' : ' ou ');
  }
  function flatLogic(e, op, out) {
    var u = unparen(e);
    if (u && u.kind === 'Binary' && u.op === op) { flatLogic(u.left, op, out); flatLogic(u.right, op, out); }
    else out.push(e);
    return out;
  }
  function cmpParts(e) { // comparaison normalisée {op, l, r}
    var u = unparen(e);
    if (!u || u.kind !== 'Binary' || !REL_FR[u.op]) return null;
    return { op: u.op, l: u.left, r: u.right };
  }
  function cond0(e, neg) {
    var u = unparen(e);
    if (!u) return 'la condition';
    if (u.kind === 'Unary' && u.op === '!') { notion('logiques'); return cond0(u.operand, !neg); }
    if (u.kind === 'Literal' && u.valueKind === 'bool') return (u.value !== neg) ? 'toujours (<code>true</code>)' : 'jamais (<code>false</code>)';
    if (u.kind === 'Binary' && (u.op === '&&' || u.op === '||')) {
      notion('logiques');
      var and = (u.op === '&&') !== neg; // après De Morgan
      var terms = flatLogic(u, u.op, []);
      var cps = terms.map(cmpParts);
      if (terms.length >= 3 && cps.every(function (p) { return p && p.op === cps[0].op && (p.op === '==' || p.op === '!=') && sameSrc(p.r, cps[0].r); }) && ((u.op === '&&') !== neg)) {
        var eqAll = (cps[0].op === '==') !== neg;
        return joinList(cps.map(function (p) { return opnd(p.l); })) + (eqAll ? ' valent tous ' : ' sont tous différents de ') + opnd(cps[0].r);
      }
      var parts = [], i = 0;
      while (i < terms.length) {
        var c0 = cmpParts(terms[i]);
        if (c0 && cval(c0.l) === undefined && cval(c0.r) !== undefined || c0 && cval(c0.l) === undefined) {
          // regroupe les comparaisons consécutives sur le même sujet
          var grp = [{ op: neg ? REL_NEG[c0.op] : c0.op, l: c0.l, r: c0.r }], j = i + 1;
          while (j < terms.length) {
            var cj = cmpParts(terms[j]);
            if (!cj || !sameSrc(cj.l, c0.l)) break;
            grp.push({ op: neg ? REL_NEG[cj.op] : cj.op, l: cj.l, r: cj.r });
            j++;
          }
          if (grp.length > 1) { parts.push(relGroup(grp, and)); i = j; continue; }
        }
        var t = cond0(terms[i], neg), ut = unparen(terms[i]);
        if (ut && ut.kind === 'Binary' && (ut.op === '&&' || ut.op === '||')) t = '(' + t + ')';
        parts.push(t);
        i++;
      }
      return parts.join(and ? ' et ' : ' ou ');
    }
    var c = cmpParts(u);
    if (c) {
      notion('operateurs');
      var op = neg ? REL_NEG[c.op] : c.op;
      // constante à gauche : 0 < x → x > 0
      if (cval(c.l) !== undefined && cval(c.r) === undefined) return relPhrase(REL_FLIP[op], c.r, c.l);
      return relPhrase(op, c.l, c.r);
    }
    if (u.kind === 'Call') return condCall(u, neg);
    if (u.kind === 'Is') return C(srcOf(u)) + (neg ? ' est faux' : ' est vrai');
    if (typeOf(u) === 'bool' || u.kind === 'Name' || u.kind === 'Member' || u.kind === 'Index') return opnd(u) + ' est ' + boolWord(!neg);
    return 'la condition ' + C(srcOf(u)) + (neg ? ' est fausse' : ' est vraie');
  }
  function condCall(e, neg) {
    var id = bid(e), m, a0 = argE(e, 0), cal = e.callee, o = cal && cal.kind === 'Member' ? cal.object : null;
    var no = neg ? ' ne ' : ' ', pas = neg ? ' pas' : '';
    if ((m = /^(int|long|short|byte|double|float|decimal|char|bool)\.TryParse$/.exec(id))) {
      notion('tryparse');
      return srcPhrase(a0) + (neg ? ' n\'est pas ' : ' est ') + PARSE_T[m[1]] + ' valide (s\'il l\'est, il est rangé dans ' + outTarget(e.args[1]) + ')';
    }
    var who = o ? srcPhrase(o) : '';
    switch (id) {
      case 'string.Contains': notion('stringMeth'); return who + (neg ? ' ne contient pas ' : ' contient ') + val(a0);
      case 'List.Contains': notion('listes'); return 'la liste ' + who + (neg ? ' ne contient pas ' : ' contient ') + val(a0);
      case 'Array.Contains': return 'le tableau ' + who + (neg ? ' ne contient pas ' : ' contient ') + val(a0);
      case 'string.StartsWith': notion('stringMeth'); return who + (neg ? ' ne commence pas par ' : ' commence par ') + val(a0);
      case 'string.EndsWith': notion('stringMeth'); return who + (neg ? ' ne finit pas par ' : ' finit par ') + val(a0);
      case 'string.Equals': notion('stringMeth'); return (o && o.kind === 'Name' && o.ref && o.ref.kind === 'type' ? val(a0) + (neg ? ' n\'est pas égal à ' : ' est égal à ') + val(argE(e, 1)) : who + (neg ? ' n\'est pas égal à ' : ' est égal à ') + val(a0));
      case 'string.IsNullOrEmpty': notion('stringMeth'); return srcPhrase(a0) + (neg ? ' n\'est pas vide' : ' est vide');
      case 'string.IsNullOrWhiteSpace': notion('stringMeth'); return srcPhrase(a0) + (neg ? ' contient autre chose que des espaces' : ' est vide (ou ne contient que des espaces)');
      case 'Console.KeyAvailable': return neg ? 'aucune touche n\'a été appuyée' : 'une touche a été appuyée';
    }
    if ((m = /^char\.(Is\w+)$/.exec(id))) {
      notion('charMeth');
      var w = { IsDigit: 'un chiffre', IsLetter: 'une lettre', IsLetterOrDigit: 'une lettre ou un chiffre', IsUpper: 'une majuscule', IsLower: 'une minuscule', IsWhiteSpace: 'un espace', IsPunctuation: 'un signe de ponctuation' }[m[1]] || C(m[1]);
      return val(a0) + (neg ? ' n\'est pas ' : ' est ') + w;
    }
    var f = userFn(e);
    if (f) return 'la fonction ' + C(srcOf(e)) + ' renvoie ' + boolWord(!neg);
    return C(srcOf(e)) + ' est ' + boolWord(!neg);
  }

  /* =========================================================
     Fonctions de l'élève
     ========================================================= */
  function fnRef(f) { return C(f.name) + ' (définie ligne ' + (f.nameLine || f.line) + ')'; }
  function argsDesc(e, f) {
    var args = e.args || [], ps = (f && f.params) || [];
    if (!args.length) return ps.length ? ' (avec les valeurs par défaut de ses paramètres)' : '';
    var items = args.map(function (a, i) {
      var p = ps[i];
      if (a.name) p = ps.filter(function (x) { return x.name === a.name; })[0] || p;
      var v;
      if (a.modifier === 'out') { notion('out'); v = C('out ' + (a.outDecl ? a.outDecl.name : srcOf(a.expr))) + ' (la fonction y range un résultat)'; }
      else if (a.modifier === 'ref') v = C('ref ' + srcOf(a.expr)) + ' (la fonction peut modifier cette variable)';
      else {
        var x = unparen(a.expr);
        if (x && x.kind === 'Literal' && x.valueKind === 'string') v = q(x.value);
        else if (x && (x.kind === 'Interpolated' || (x.kind === 'Binary' && x.op === '+' && isStr(x)))) v = tplDesc(x);
        else if (x && x.kind === 'Member' && x.object && x.object.kind === 'Name' && x.object.name === 'ConsoleColor') v = colorFr(x);
        else v = isSimple(x) ? C(srcOf(x)) : val(x);
        if (p && x && x.kind === 'Name' && x.name === p.name) return v;
      }
      return p ? C(p.name) + ' = ' + v : v;
    });
    return ' avec ' + joinList(items);
  }
  function fnSignature(f) {
    var rt = f.returnType ? f.returnType.text : 'void';
    var ps = (f.params || []).map(function (p) {
      return (p.modifier ? p.modifier + ' ' : '') + (p.typeRef ? p.typeRef.text : '?') + ' ' + p.name + (p.defaultValue ? ' = ' + srcOf(p.defaultValue) : '');
    });
    return rt + ' ' + f.name + '(' + ps.join(', ') + ')';
  }

  /* =========================================================
     Pré-analyse : variables, appels, motifs
     ========================================================= */
  function vKey(decl, name) {
    var m = X.varMap.get(decl);
    return m ? m[name] : null;
  }
  function regVar(decl, name, info) {
    var m = X.varMap.get(decl);
    if (!m) { m = {}; X.varMap.set(decl, m); }
    info.name = name; info.incs = []; info.plusEq = []; info.assigns = []; info.mods = []; info.uses = 0; info.loopConds = []; info.motifs = [];
    m[name] = info;
    X.varList.push(info);
    return info;
  }
  function varOf(e) {
    e = unparen(e);
    if (!e || e.kind !== 'Name' || !e.ref || !e.ref.decl) return null;
    return vKey(e.ref.decl, e.name);
  }
  function addMotif(id, label, line, extra) {
    if (!X) return;
    var key = id + '@' + (X.curFnName || '');
    if (!X.motifKeys[key]) { X.motifKeys[key] = true; X.motifs.push({ id: id, label: label, line: line, fn: X.curFnName || null, extra: extra || null }); }
    var nm = { tirageTableau: 'elementHasard', validation: 'tryparseWhile', compteur: 'compteur', accumulateur: 'accumulateur', moyenne: 'accumulateur', max: 'maxmin', min: 'maxmin', recherche: 'recherche', occurrences: 'occurrences', menu: 'menu', rejouer: 'rejouer', mystere: 'mystere', swap: 'swap', score: 'score', doubleBoucle: 'imbriquees', parcoursTexte: 'parcourirString', motCache: 'parcourirString', saisieFn: 'saisieFn' }[id];
    if (nm) notion(nm);
    if (nm && nm !== 'tryparseWhile' && nm !== 'swap' && nm !== 'parcourirString' && nm !== 'saisieFn' && nm !== 'imbriquees' && nm !== 'elementHasard') notion('algos');
  }
  function note(stmt, html) {
    if (!stmt) return;
    var a = X.notes.get(stmt);
    if (!a) { a = []; X.notes.set(stmt, a); }
    if (a.indexOf(html) < 0) a.push(html);
  }
  function motifHtml(label, text) { return '🧩 ' + B('Motif « ' + label + ' »') + (text ? ' : ' + text : ''); }

  // parcours des instructions avec le contexte (fonction, boucles, if)
  function scanStmts(list, ctx) { (list || []).forEach(function (s, i) { if (i > 0 && s) { X.prevOf.set(s, list[i - 1]); X.nextOf.set(list[i - 1], s); } scanStmt(s, ctx); }); }
  function sub(ctx, k, v) {
    var c = { fn: ctx.fn, loops: ctx.loops, ifs: ctx.ifs, depthIf: ctx.depthIf };
    c[k] = ctx[k].concat([v]);
    return c;
  }
  function scanStmt(s, ctx) {
    if (!s || typeof s !== 'object') return;
    switch (s.kind) {
      case 'VarDecl':
        (s.declarators || []).forEach(function (d) {
          regVar(s, d.name, { kind: s.isConst ? 'const' : 'local', type: d.varType || s.varType || (s.typeRef && s.typeRef.text), line: d.line || s.line, init: d.init, stmt: s, fn: ctx.fn, loops: ctx.loops, ifs: ctx.ifs });
          if (d.init) scanExpr(d.init, s, ctx);
        });
        if (s.isConst) notion('const'); else notion('variables');
        break;
      case 'Deconstruct':
        (s.targets || []).forEach(function (t) { if (t.typeRef || s.isVar) regVar(s, t.name, { kind: 'local', type: t.varType, line: t.line || s.line, init: null, deconstruct: s, stmt: s, fn: ctx.fn, loops: ctx.loops, ifs: ctx.ifs }); });
        notion('tuple'); scanExpr(s.value, s, ctx);
        break;
      case 'ExprStmt': scanExpr(s.expr, s, ctx); break;
      case 'Block': scanStmts(s.body, ctx); break;
      case 'If':
        notion('conditions'); scanExpr(s.cond, s, ctx);
        scanStmt(s.then, sub(ctx, 'ifs', s));
        if (s['else']) scanStmt(s['else'], sub(ctx, 'ifs', { kind: 'If', synthetic: true, line: s.line, endLine: s.endLine, cond: { kind: 'Unary', op: '!', operand: s.cond, type: 'bool' } }));
        break;
      case 'While': case 'DoWhile':
        notion(s.kind === 'While' ? 'while' : 'doWhile'); if (s.kind === 'DoWhile') notion('while');
        if (ctx.loops.length) notion('imbriquees');
        loopCondVars(s.cond, s); scanExpr(s.cond, s, ctx);
        scanStmt(s.body, sub(ctx, 'loops', s));
        break;
      case 'For':
        notion('for'); if (ctx.loops.length) notion('imbriquees');
        var c2 = sub(ctx, 'loops', s);
        (s.init || []).forEach(function (x) {
          scanStmt(x, c2);
          if (x.kind === 'VarDecl') (x.declarators || []).forEach(function (d) { var v = vKey(x, d.name); if (v) v.forIndex = s; });
        });
        loopCondVars(s.cond, s); scanExpr(s.cond, s, c2);
        (s.update || []).forEach(function (u) { scanExpr(u, s, c2, true); });
        scanStmt(s.body, c2);
        break;
      case 'Foreach':
        notion('foreach'); if (ctx.loops.length) notion('imbriquees');
        regVar(s, s.name, { kind: 'foreach', type: s.varType || (s.typeRef && s.typeRef.text), line: s.nameLine || s.line, init: null, stmt: s, fn: ctx.fn, loops: ctx.loops.concat([s]), ifs: ctx.ifs });
        scanExpr(s.iterable, s, ctx);
        scanStmt(s.body, sub(ctx, 'loops', s));
        break;
      case 'Switch':
        notion('switch'); scanExpr(s.expr, s, ctx);
        (s.sections || []).forEach(function (sec) { scanStmts(sec.body, sub(ctx, 'ifs', s)); });
        break;
      case 'Break': case 'Continue':
        if (ctx.loops.length) notion('break');
        break;
      case 'Return': if (s.expr) scanExpr(s.expr, s, ctx); if (ctx.fn && s.expr) notion('fonctionsRetour'); break;
      case 'Throw': if (s.expr) scanExpr(s.expr, s, ctx); break;
      case 'Try':
        notion('erreursExec'); scanStmt(s.block, ctx);
        (s.catches || []).forEach(function (c) { scanStmt(c.block, ctx); });
        scanStmt(s['finally'], ctx);
        break;
      case 'LocalFunction':
        notion('fonctions');
        var fctx = { fn: s, loops: [], ifs: [], depthIf: [] };
        (s.params || []).forEach(function (p) {
          regVar(p, p.name, { kind: 'param', type: p.typeRef && p.typeRef.text, line: p.line || s.line, init: null, param: p, fn: s, loops: [], ifs: [] });
          if (p.modifier === 'out') notion('out');
        });
        if (s.body) scanStmt(s.body, fctx);
        if (s.exprBody) scanExpr(s.exprBody, s, fctx);
        break;
    }
  }
  function loopCondVars(c, loop) {
    visit(c, function (m) {
      if (m.kind === 'Name') { var v = varOf(m); if (v) v.loopConds.push(loop); }
    });
  }
  function scanExpr(e, stmt, ctx, isUpdate) {
    if (!e) return;
    visit(e, function (m) {
      switch (m.kind) {
        case 'Name': var v = varOf(m); if (v) v.uses++; break;
        case 'Postfix': case 'Unary':
          if (m.op === '++' || m.op === '--') {
            notion('increment');
            var vi = varOf(m.operand);
            if (vi && !isUpdate) vi.incs.push({ stmt: stmt, op: m.op, loops: ctx.loops, ifs: ctx.ifs, fn: ctx.fn });
          }
          break;
        case 'Assign':
          var t = varOf(m.target), rec = { stmt: stmt, node: m, value: m.value, loops: ctx.loops, ifs: ctx.ifs, fn: ctx.fn };
          if (m.op !== '=') notion('increment');
          if (t) {
            if (m.op === '=') t.assigns.push(rec);
            else if ((m.op === '+=' || m.op === '-=') && cval(m.value) === 1 && !isStr(m.target)) t.incs.push({ stmt: stmt, op: m.op === '+=' ? '++' : '--', loops: ctx.loops, ifs: ctx.ifs, fn: ctx.fn });
            else if (m.op === '+=') t.plusEq.push(rec);
            else t.mods.push(rec);
          }
          var ut = unparen(m.target);
          if (ut && ut.kind === 'Member' && /^Console\.(Foreground|Background)Color$/.test(bid(ut))) notion('couleurs');
          break;
        case 'Call':
          var id = bid(m);
          if (/^Console\./.test(id)) {
            notion('console');
            if (id === 'Console.Clear') notion('clear');
            if (id === 'Console.ReadKey') notion('readkey');
            if (id === 'Console.ResetColor') notion('couleurs');
          }
          if (id === 'Thread.Sleep') notion('sleep');
          if (/\.TryParse$/.test(id)) { notion('tryparse'); if (ctx.loops.length && ctx.loops.some(function (l) { return l === stmt; })) notion('tryparseWhile'); }
          if (/\.Parse$|^Convert\./.test(id)) notion('conversions');
          if (/^Math\./.test(id)) notion('math');
          if (/^Random\./.test(id)) notion('random');
          if (/^string\./.test(id)) notion('stringMeth');
          if (/^char\./.test(id)) notion('charMeth');
          if (/^List\./.test(id)) notion('listes');
          (m.args || []).forEach(function (a) {
            if (a.outDecl) regVar(a.outDecl, a.outDecl.name, { kind: 'out', type: a.outDecl.varType || a.outDecl.declType, line: a.outDecl.line || m.line, init: null, outCall: m, stmt: stmt, fn: ctx.fn, loops: ctx.loops, ifs: ctx.ifs });
            if (a.modifier === 'out') { if (userFn(m)) notion('out'); var vo = a.outDecl ? vKey(a.outDecl, a.outDecl.name) : varOf(a.expr); if (vo) vo.assigns.push({ stmt: stmt, node: m, value: m, out: true, loops: ctx.loops, ifs: ctx.ifs, fn: ctx.fn }); }
          });
          var f = userFn(m);
          if (f) { (X.calls[f.name] = X.calls[f.name] || []).push(m.line); if (ctx.fn === f) X.recursive[f.name] = true; }
          break;
        case 'Interpolated': notion('interpolation'); (m.parts || []).forEach(function (p) { if (p.format || p.align) notion('formats'); }); break;
        case 'Cast': notion('cast'); break;
        case 'Conditional': notion('ternaire'); break;
        case 'SwitchExpr': notion('switchExpr'); break;
        case 'NewArray': notion('tableaux'); if ((m.sizes || []).length > 1) notion('tab2d'); break;
        case 'Binary': if (/^[-+*\/%]$/.test(m.op)) markOps(m); if (m.op === '&&' || m.op === '||') notion('logiques'); break;
        case 'Tuple': notion('tuple'); break;
        case 'Member': if (/^ConsoleColor\./.test(bid(m))) notion('couleurs'); break;
      }
    });
  }

  /* ---------- types de variables et rôles ---------- */
  function isNumT(t) { return /^(int|long|short|byte|uint|double|float|decimal)$/.test(t || ''); }
  function initIsZero(v) {
    var c = cval(v.init);
    if (c === 0 || c === 0.0) return true;
    if (!v.init) return v.assigns.some(function (a) { return cval(a.value) === 0 && !a.loops.length; });
    return false;
  }
  function inputKind(e) { // 'saisie' si la valeur vient du clavier
    var u = unparen(e);
    if (!u) return null;
    if (u.kind === 'Call') {
      var id = bid(u);
      if (id === 'Console.ReadLine' || /\.TryParse$/.test(id)) return 'saisie';
      if (id === 'Console.ReadKey') return 'touche';
      if (/\.Parse$|^Convert\.To/.test(id) && hasInput(u)) return 'saisie';
      if (/^string\.(Trim|ToLower|ToUpper)$/.test(id) && u.callee && hasInput(u.callee.object)) return 'saisie';
      var f = userFn(u);
      if (f && X.fnInfo.get(f) && X.fnInfo.get(f).input) return 'saisie';
      if (!f && u.callee && u.callee.kind === 'Name' && !X.fnByName[u.callee.name] && /^(Get\w*FromUser|Demander|Saisir|Lire|Ask)/i.test(u.callee.name)) return 'saisie';
    }
    if (u.kind === 'Member' && /^ConsoleKeyInfo\./.test(bid(u)) && hasInput(u)) return 'touche';
    if (u.kind === 'Binary' && u.op === '??') return inputKind(u.left);
    return null;
  }

  /* ---------- analyse des fonctions (avant les motifs) ---------- */
  function analyzeFn(f) {
    var info = { decl: f, input: false, output: false, random: false, validation: false, returns: [] };
    var body = f.body || f.exprBody;
    info.input = !!find(body, function (m) { var id = bid(m); return m.kind === 'Call' && (id === 'Console.ReadLine' || id === 'Console.ReadKey'); });
    info.output = !!find(body, function (m) { return m.kind === 'Call' && /^Console\.Write/.test(bid(m)); });
    info.random = containsRandom(body);
    info.validation = !!find(body, function (m) { return (m.kind === 'While' || m.kind === 'DoWhile') && (find(m.cond, function (k) { return k.kind === 'Call' && /\.TryParse$/.test(bid(k)); }) || hasInput(m.body)); });
    info.returns = findAll(body, function (m) { return m.kind === 'Return' && m.expr; }).map(function (r) { return r.expr; });
    if (f.exprBody) info.returns = [f.exprBody];
    return info;
  }

  /* ---------- motifs sur les boucles ---------- */
  var YES_RE = /^(o|oui|y|yes|O|OUI|Oui|Y)$/;
  function isYesCompare(e) {
    var hit = false;
    visit(e, function (m) {
      if (m.kind === 'Binary' && (m.op === '==' || m.op === '!=')) {
        var a = cval(m.right), b = cval(m.left);
        if ((typeof a === 'string' && YES_RE.test(a)) || (typeof b === 'string' && YES_RE.test(b))) hit = true;
      }
      if (m.kind === 'Call') {
        var f = userFn(m);
        if (f && /rejouer|recommenc|continuer|yes|ouinon|oui|encore|replay/i.test(f.name)) hit = true;
        if (/^(string\.Equals|string\.StartsWith)$/.test(bid(m)) && (m.args || []).some(function (a) { var v = cval(a.expr); return typeof v === 'string' && YES_RE.test(v); })) hit = true;
      }
    });
    return hit;
  }
  function condVarNames(c) {
    var r = {};
    visit(c, function (m) { if (m.kind === 'Name' && m.ref && (m.ref.kind === 'local' || m.ref.kind === 'param')) r[m.name] = m; });
    return r;
  }
  // corps de boucle qui ne fait que : afficher, lire une saisie, calculer un booléen de validité
  function pureInputBody(body) {
    if (!hasInput(body)) return false;
    if (find(body, function (m) { return isLoop(m) || m.kind === 'Switch' || m.kind === 'Return' || m.kind === 'Break'; })) return false;
    var st = blockBody(body);
    if (st.length > 7) return false;
    return st.every(function okS(x) {
      if (x.kind === 'ExprStmt') {
        var e = x.expr;
        if (e.kind === 'Assign') return true;
        if (e.kind === 'Call') {
          var id = bid(e), f = userFn(e);
          if (/^Console\./.test(id) || id === 'Thread.Sleep') return true;
          if (f) { var fi = X.fnInfo.get(f); return !!(fi && (fi.input || (fi.output && !fi.returns.length))); }
        }
        return false;
      }
      if (x.kind === 'VarDecl') return true;
      if (x.kind === 'Block') return blockBody(x).every(okS);
      if (x.kind === 'If') return blockBody(x.then).every(okS) && blockBody(x['else']).every(okS);
      return false;
    });
  }
  function assignedIn(body, name) {
    return !!find(body, function (m) {
      if (m.kind === 'Assign' && nameOf(m.target) === name) return true;
      if (m.kind === 'Call') return (m.args || []).some(function (a) { return a.modifier === 'out' && (nameOf(a.expr) === name || (a.outDecl && a.outDecl.name === name)); });
      return false;
    });
  }
  function detectLoop(s, fnDecl) {
    var res = [];
    var c = s.cond || null;
    var body = s.body;
    var cn = c ? condVarNames(c) : {};
    // 1) nombre mystère
    var myst = null;
    if ((s.kind === 'While' || s.kind === 'DoWhile') && c) {
      visit(c, function (m) {
        if (myst || m.kind !== 'Binary' || (m.op !== '!=' && m.op !== '==')) return;
        var a = varOf(m.left), b = varOf(m.right);
        [[a, b], [b, a]].forEach(function (p) {
          if (myst || !p[0] || !p[1]) return;
          if (isRandomVar(p[0]) && !isRandomVar(p[1])) myst = { secret: p[0], guess: p[1] };
        });
      });
      if (!myst && hasInput(body)) {
        visit(body, function (m) {
          if (m !== body && isLoop(m)) return false; // pas dans les boucles internes
          if (myst || m.kind !== 'If') return;
          visit(m.cond, function (k) {
            if (myst || k.kind !== 'Binary' || !/^[<>]=?$/.test(k.op)) return;
            var a = varOf(k.left), b = varOf(k.right);
            if (a && b && isRandomVar(a) && !isRandomVar(b)) myst = { secret: a, guess: b };
            else if (a && b && isRandomVar(b) && !isRandomVar(a)) myst = { secret: b, guess: a };
          });
        });
      }
      if (myst && !find(body, function (m) { return m.kind === 'If' && find(m.cond, function (k) { return k.kind === 'Binary' && /^[<>]=?$/.test(k.op) && ((varOf(k.left) === myst.secret && varOf(k.right) === myst.guess) || (varOf(k.right) === myst.secret && varOf(k.left) === myst.guess)); }); })) myst = null;
    }
    if (myst) {
      myst.secret.role = myst.secret.role || 'nombre secret tiré au hasard (à deviner)';
      myst.guess.role = myst.guess.role || 'proposition de l\'utilisateur (comparée au nombre secret)';
      res.push({ id: 'mystere', label: 'Jeu du nombre mystère', text: 'à chaque tour, on demande un nombre (' + C(myst.guess.name) + '), on le compare au nombre secret ' + C(myst.secret.name) + ' et on dit s\'il est trop grand ou trop petit', info: myst });
    }
    // 2) validation de saisie
    var tryp = c && find(c, function (m) { return m.kind === 'Call' && /\.TryParse$/.test(bid(m)); });
    if (!myst && c && (s.kind === 'While' || s.kind === 'DoWhile')) {
      if (tryp) {
        var tgt = tryp.args && tryp.args[1] ? (tryp.args[1].outDecl ? tryp.args[1].outDecl.name : srcOf(tryp.args[1].expr)) : '';
        var bounds = boundsOf(c, tgt);
        res.push({ id: 'validation', label: 'Boucle de validation de saisie', text: 'on redemande tant que la saisie n\'est pas ' + (PARSE_T[parseOwner(bid(tryp))] || 'valide') + ' valide' + (bounds ? ' ' + bounds : '') + ' : le programme ne peut pas planter sur une mauvaise saisie' });
      } else if (pureInputBody(body) && Object.keys(cn).length && Object.keys(cn).every(function (n) { return assignedIn(body, n); })) {
        res.push({ id: 'validation', label: 'Boucle de validation de saisie', text: 'on redemande la saisie tant qu\'elle n\'est pas acceptable (tant que ' + cond(c) + ')' });
        Object.keys(cn).forEach(function (n) { X.validated[n + '@' + (X.curFnName || '')] = true; });
      }
      if (tryp) {
        var tv = tryp.args && tryp.args[1] ? (tryp.args[1].outDecl ? tryp.args[1].outDecl.name : srcOf(tryp.args[1].expr)) : '';
        X.validated[tv + '@' + (X.curFnName || '')] = true;
      }
    }
    // 3) re-tirage au hasard (do { x = hasard } while (x == y))
    if (!myst && s.kind === 'DoWhile' && c && !res.length && containsRandom(body) && blockBody(body).length <= 3 && !hasInput(body)) {
      res.push({ id: 'retirage', label: 'Nouveau tirage tant que ce n\'est pas bon', text: 'on tire au hasard, et on recommence tant que ' + cond(c) });
    }
    // 4) menu en boucle
    if (s.kind === 'DoWhile' || s.kind === 'While') {
      var sw = blockBody(body).filter(function (x) { return x.kind === 'Switch'; })[0];
      var chainVar = null;
      if (!sw) {
        var ifs = blockBody(body).filter(function (x) { return x.kind === 'If'; });
        ifs.forEach(function (x) { var n = 0, cur = x, vn = null; while (cur && cur.kind === 'If') { var cp = cmpParts(cur.cond); if (cp && cp.op === '==' && cval(cp.r) !== undefined) { var nm = nameOf(cp.l); if (nm && (!vn || vn === nm)) { vn = nm; n++; } } cur = cur['else']; } if (n >= 3 && !chainVar) chainVar = vn; });
      }
      var mv = sw ? nameOf(sw.expr) : chainVar;
      if ((sw || chainVar) && hasInput(body) && (mv && cn[mv] || (c && cval(c) === true) || Object.keys(cn).length)) {
        var quit = null;
        if (mv && c) {
          var qp = cmpParts(c);
          if (qp && nameOf(qp.l) === mv && (qp.op === '!=' || qp.op === '<' || qp.op === '<=')) quit = srcOf(qp.r);
        }
        res.push({ id: 'menu', label: 'Menu en boucle', text: 'on affiche les choix, on lit le choix de l\'utilisateur' + (mv ? ' (' + C(mv) + ')' : '') + ', on exécute l\'action correspondante, puis on recommence' + (quit ? ' jusqu\'à ce qu\'il choisisse ' + C(quit) + ' pour quitter' : ' jusqu\'à ce qu\'il choisisse de quitter'), quit: quit, mv: mv });
      }
    }
    // 5) rejouer ?
    if ((s.kind === 'DoWhile' || s.kind === 'While') && c && !res.some(function (r) { return r.id === 'menu' || r.id === 'validation'; })) {
      var rej = isYesCompare(c);
      if (!rej) {
        Object.keys(cn).forEach(function (n) {
          var v = varOf(cn[n]);
          if (v && v.type === 'bool' && (v.assigns.some(function (a) { return isYesCompare(a.value); }) || (v.init && isYesCompare(v.init)))) rej = true;
          if (v && /rejouer|recommenc|continuer|encore|replay/i.test(v.name) && (v.assigns.length || v.init)) rej = rej || hasInput(body);
        });
      }
      if (rej) Object.keys(cn).forEach(function (n) { var v = varOf(cn[n]); if (v && v.type === 'bool' && (!v.role || /contrôle la boucle/.test(v.role))) v.role = 'réponse à « rejouer ? » (true = on recommence)'; });
      if (rej && (blockBody(body).length > 2 || s.kind === 'DoWhile')) res.push({ id: 'rejouer', label: 'Rejouer ?', text: 'à la fin de chaque partie, on demande à l\'utilisateur s\'il veut recommencer ; la boucle repart tant qu\'il répond oui' });
    }
    // 6) parcours d'un texte / mot caché / affichage / remplissage d'un tableau / double boucle
    var it = iterInfo(s);
    if (it && it.kind === 'string') {
      var built = findAll(body, function (m) { return m.kind === 'Assign' && m.op === '+=' && isStr(m.target); });
      var under = find(body, function (m) { return m.kind === 'Literal' && (m.valueKind === 'string' || m.valueKind === 'char') && /^_ ?$|^ ?_ ?$|^\*$/.test(String(m.value)); });
      if (built.length && under) res.push({ id: 'motCache', label: 'Construction du mot caché (pendu)', text: 'on parcourt le mot lettre par lettre : une lettre déjà trouvée est recopiée, sinon on met ' + C(String(under.value).trim() || '_') + ' à la place' });
      else res.push({ id: 'parcoursTexte', label: 'Parcours d\'un texte lettre par lettre', text: 'à chaque tour, on regarde un caractère de ' + C(it.coll) });
    }
    if (it && (it.kind === 'array' || it.kind === 'list')) {
      var stmts = blockBody(body);
      var onlyWrite = stmts.length && stmts.every(function (x) { return x.kind === 'ExprStmt' && x.expr.kind === 'Call' && /^Console\.(Write|WriteLine|ForegroundColor|ResetColor)$/.test(bid(x.expr)) || (x.kind === 'If' && !hasInput(x) && !find(x, function (k) { return k.kind === 'Assign'; })); });
      if (onlyWrite && find(body, function (m) { return m.kind === 'Call' && /^Console\.Write/.test(bid(m)); })) res.push({ id: 'affichageTableau', label: it.kind === 'list' ? 'Affichage d\'une liste' : 'Affichage d\'un tableau', text: 'on affiche chaque ' + (it.kind === 'list' ? 'élément' : 'case') + ' de ' + C(it.coll) + ', l\'une après l\'autre' });
    }
    // remplissage : tab[i] = … avec i = variable de la boucle for
    if (s.kind === 'For') {
      var fv = forVar(s);
      var fill = blockBody(body).filter(function (x) {
        if (x.kind !== 'ExprStmt' || x.expr.kind !== 'Assign' || x.expr.op !== '=') return false;
        var tg = unparen(x.expr.target);
        return tg && tg.kind === 'Index' && (tg.indices || []).length === 1 && nameOf(tg.indices[0]) === fv;
      })[0];
      if (fill && fv) {
        var fvv = unparen(fill.expr.value), how;
        if (containsRandom(fvv)) how = 'avec un nombre tiré au hasard';
        else if (inputKind(fvv) || hasInput(fvv)) how = 'avec une saisie de l\'utilisateur';
        else if (fvv && (fvv.kind === 'Literal' || fvv.kind === 'Name')) how = 'avec ' + C(srcOf(fvv));
        else how = 'avec le calcul ' + C(srcOf(fvv));
        var tgo = unparen(fill.expr.target).object;
        res.push({ id: 'remplissage', label: 'Remplissage d\'un tableau', text: 'chaque case de ' + C(srcOf(tgo)) + ' est remplie ' + how, how: how, coll: srcOf(tgo) });
      }
    }
    if (s.kind === 'For' || s.kind === 'Foreach') {
      var inner = blockBody(body).filter(function (x) { return x.kind === 'For' || x.kind === 'Foreach'; })[0];
      if (inner) {
        var oi = s.kind === 'For' ? forVar(s) : s.name, ii = inner.kind === 'For' ? forVar(inner) : inner.name;
        var cmp = find(inner.body, function (m) {
          if (m.kind !== 'Binary' || (m.op !== '==' && m.op !== '!=')) return false;
          var l = srcOf(m.left), r = srcOf(m.right);
          var re1 = new RegExp('\\b' + oi + '\\b'), re2 = new RegExp('\\b' + ii + '\\b');
          return oi && ii && ((re1.test(l) && re2.test(r)) || (re2.test(l) && re1.test(r)));
        });
        if (cmp) {
          var u1 = unparen(cmp.left), u2 = unparen(cmp.right);
          var sameArr = u1 && u2 && u1.kind === 'Index' && u2.kind === 'Index' && sameSrc(u1.object, u2.object);
          if (sameArr) res.push({ id: 'doublons', label: 'Recherche de doublons', text: 'on compare chaque case de ' + C(srcOf(u1.object)) + ' avec les autres cases pour repérer les valeurs en double' });
          else res.push({ id: 'doubleBoucle', label: 'Double boucle de comparaison', text: 'on compare chaque élément ' + (u1 && u1.kind === 'Index' ? 'de ' + C(srcOf(u1.object)) : '') + ' avec chaque élément ' + (u2 && u2.kind === 'Index' ? 'de ' + C(srcOf(u2.object)) : '') + ' (toutes les paires possibles)' });
        } else {
          var d2 = find(inner.body, function (m) { return m.kind === 'Index' && (m.indices || []).length === 2; });
          if (d2) res.push({ id: 'parcours2d', label: 'Parcours d\'un tableau à 2 dimensions', text: 'la boucle extérieure passe sur chaque ligne, la boucle intérieure sur chaque colonne de cette ligne' });
          else res.push({ id: 'imbriquees', label: 'Boucles imbriquées', text: 'pour chaque tour de la boucle extérieure, la boucle intérieure fait tous ses tours' });
        }
      }
    }
    return res;
  }
  function isRandomVar(v) {
    if (!v) return false;
    if (v.init && containsRandom(v.init) && !hasInput(v.init)) return true;
    return v.assigns.some(function (a) { return containsRandom(a.value) && !hasInput(a.value); });
  }
  function boundsOf(c, tgt) {
    var lo = null, hi = null;
    visit(c, function (m) {
      var p = cmpParts(m);
      if (!p || srcOf(unparen(p.l)) !== tgt) return;
      if (p.op === '<') lo = { v: p.r, incl: true }; // nombre < min → invalide, donc ≥ min
      else if (p.op === '<=') lo = { v: p.r, incl: false };
      else if (p.op === '>') hi = { v: p.r, incl: true };
      else if (p.op === '>=') hi = { v: p.r, incl: false };
    });
    if (lo && hi && lo.incl && hi.incl) return 'entre ' + opnd(lo.v) + ' et ' + opnd(hi.v);
    var out = [];
    if (lo) out.push((lo.incl ? 'au moins ' : 'plus grand que ') + opnd(lo.v));
    if (hi) out.push((hi.incl ? 'au plus ' : 'plus petit que ') + opnd(hi.v));
    return out.length ? '(' + out.join(' et ') + ')' : '';
  }
  function forVar(f) {
    var i0 = (f.init || [])[0];
    if (i0 && i0.kind === 'VarDecl' && i0.declarators && i0.declarators[0]) return i0.declarators[0].name;
    if (i0 && i0.kind === 'ExprStmt' && i0.expr.kind === 'Assign') return nameOf(i0.expr.target);
    return '';
  }
  // à quoi sert la boucle : parcours d'un tableau / liste / texte
  function iterInfo(s) {
    if (s.kind === 'Foreach') {
      var t = typeOf(s.iterable);
      var k = t === 'string' ? 'string' : parseArr(t) ? 'array' : listElem(t) ? 'list' : null;
      return k ? { kind: k, coll: srcOf(s.iterable), collNode: s.iterable } : null;
    }
    if (s.kind === 'For') {
      var fi = forInfo(s);
      if (!fi || !fi.coll) return null;
      return { kind: fi.collKind, coll: srcOf(fi.coll), collNode: fi.coll };
    }
    return null;
  }

  // Analyse d'un for classique
  function forInfo(f) {
    var v = forVar(f), i0 = (f.init || [])[0], start = null;
    if (!v) return null;
    if (i0.kind === 'VarDecl') start = i0.declarators[0].init; else start = i0.expr.value;
    if ((f.init || []).length !== 1 || (i0.kind === 'VarDecl' && i0.declarators.length !== 1)) return null;
    var c = cmpParts(f.cond);
    if (!c) return null;
    var op = c.op, lim = c.r;
    if (nameOf(c.l) !== v) { if (nameOf(c.r) === v) { op = REL_FLIP[op]; lim = c.l; } else return null; }
    var up = (f.update || []);
    if (up.length !== 1) return null;
    var u = up[0], step = null;
    if ((u.kind === 'Postfix' || u.kind === 'Unary') && nameOf(u.operand) === v) step = u.op === '++' ? 1 : u.op === '--' ? -1 : null;
    else if (u.kind === 'Assign' && nameOf(u.target) === v && isNum(cval(u.value))) step = u.op === '+=' ? cval(u.value) : u.op === '-=' ? -cval(u.value) : null;
    if (!step) return null;
    var ul = unparen(lim), coll = null, collKind = null;
    if (ul && ul.kind === 'Member' && /^(Length|Count)$/.test(ul.name)) {
      coll = ul.object;
      var t = typeOf(coll);
      collKind = t === 'string' ? 'string' : listElem(t) ? 'list' : 'array';
    } else if (ul && ul.kind === 'Call' && bid(ul) === 'Array.GetLength') { coll = ul.callee.object; collKind = 'array2d'; }
    return { v: v, start: start, op: op, lim: lim, step: step, coll: step > 0 && cval(start) === 0 && op === '<' ? coll : null, collAny: coll, collKind: collKind, limNode: ul };
  }

  /* ---------- motifs sur les variables ---------- */
  function classifyVars() {
    X.varList.forEach(function (v) {
      try { classifyVar(v); } catch (e) { oops(e); /* on ignore */ }
    });
  }
  function nameHint(n) {
    n = (n || '').toLowerCase();
    if (/essai|tentative|coup/.test(n)) return 'compteur d\'essais';
    if (/victoire|gagn|win/.test(n)) return 'score : nombre de victoires';
    if (/defaite|défaite|perd|loss|lose/.test(n)) return 'score : nombre de défaites';
    if (/nul|egalit|égalit/.test(n)) return 'score : nombre de matchs nuls';
    if (/score|point/.test(n)) return 'score';
    if (/manche|round|tour|partie/.test(n)) return 'compteur de manches';
    return null;
  }
  function classifyVar(v) {
    var withX = function (fn) { var save = X.curFnName; X.curFnName = v.fn ? v.fn.name : null; try { fn(); } finally { X.curFnName = save; } };
    // compteur
    if (isNumT(v.type) && v.incs.length && !v.plusEq.length && v.kind !== 'param' && !v.forIndex) {
      var inLoop = v.incs.some(function (i) { return i.loops.length > v.loops.length || (i.fn && i.fn !== v.fn); });
      var inIf = v.incs.filter(function (i) { return i.ifs.length > (v.ifs || []).length; });
      var hint = nameHint(v.name);
      var down = v.incs.every(function (i) { return i.op === '--'; });
      if ((inLoop || inIf.length) && down) {
        v.role = 'compte à rebours' + (/essai|vie|restant|chance/i.test(v.name) ? ' (ce qu\'il reste, diminue de 1)' : ' (diminue de 1)');
        withX(function () { addMotif('compteur', 'Compteur', v.line); });
        v.incs.forEach(function (i) {
          var ifn = i.ifs.length > (v.ifs || []).length ? i.ifs[i.ifs.length - 1] : null;
          note(i.stmt, motifHtml('compte à rebours', C(v.name) + ' diminue de 1' + (ifn && ifn.kind === 'If' ? ' chaque fois que ' + cond(ifn.cond) : ' à chaque tour')));
        });
        return;
      }
      if (inLoop || inIf.length) {
        if (hint && /score/.test(hint)) {
          v.role = hint; withX(function () { addMotif('score', 'Score victoires / défaites', v.line); });
          var what = hint === 'score' ? 'les points' : 'les ' + hint.replace(/^score : nombre de /, '');
          v.incs.forEach(function (i) { note(i.stmt, motifHtml('score', C(v.name) + ' compte ' + what)); });
        } else if (inIf.length && inLoop && inIf.some(function (i) { return elemCompare(i.ifs[i.ifs.length - 1]); })) {
          var ifn = inIf[0].ifs[inIf[0].ifs.length - 1];
          v.role = 'compteur d\'occurrences';
          withX(function () { addMotif('occurrences', 'Comptage d\'occurrences', v.line); });
          v.incs.forEach(function (i) { note(i.stmt, motifHtml('comptage d\'occurrences', C(v.name) + ' compte combien de fois ' + (ifn.kind === 'If' ? cond(ifn.cond) : 'le cas se produit'))); });
        } else {
          v.role = hint || (inIf.length ? 'compteur (augmente quand la condition est vraie)' : 'compteur');
          withX(function () { addMotif('compteur', 'Compteur', v.line); });
          v.incs.forEach(function (i) {
            var ifn = i.ifs.length > (v.ifs || []).length ? i.ifs[i.ifs.length - 1] : null;
            note(i.stmt, motifHtml('compteur', C(v.name) + (ifn && ifn.kind === 'If' ? ' compte combien de fois ' + cond(ifn.cond) : hint === 'compteur d\'essais' ? ' compte les essais (+1 à chaque tour)' : hint ? ' augmente de 1 à chaque tour (' + hint + ')' : ' augmente de 1 à chaque passage : il compte les tours')));
          });
        }
        return;
      }
    }
    // accumulateur
    if (isNumT(v.type) && v.plusEq.length && v.kind !== 'param' && v.plusEq.some(function (a) { return a.loops.length > v.loops.length; })) {
      v.role = 'accumulateur (somme)';
      withX(function () { addMotif('accumulateur', 'Accumulateur (somme)', v.line); });
      v.plusEq.forEach(function (a) { note(a.stmt, motifHtml('accumulateur', 'à chaque tour, on ajoute ' + val(a.value) + ' à ' + C(v.name) + ' : à la fin de la boucle, ' + C(v.name) + ' contient la somme')); });
      return;
    }
    // texte construit petit à petit
    if (v.type === 'string' && v.plusEq.length) { v.role = 'texte construit petit à petit (avec +=)'; return; }
    // maximum / minimum
    var mm = null;
    v.assigns.forEach(function (a) {
      if (mm) return;
      var ifn = a.ifs.length ? a.ifs[a.ifs.length - 1] : null;
      var val0 = unparen(a.value);
      if (val0 && val0.kind === 'Call' && /^Math\.(Max|Min)$/.test(bid(val0)) && (val0.args || []).some(function (x) { return nameOf(x.expr) === v.name; })) { mm = { kind: bid(val0) === 'Math.Max' ? 'max' : 'min', stmt: a.stmt, ifn: null }; return; }
      if (!ifn || ifn.kind !== 'If') return;
      var p = cmpParts(ifn.cond);
      if (!p || !/^[<>]=?$/.test(p.op)) return;
      var op = p.op, other = null;
      if (nameOf(p.r) === v.name) { other = p.l; } else if (nameOf(p.l) === v.name) { other = p.r; op = REL_FLIP[op]; } else return;
      if (!sameSrc(other, a.value) && !(nameOf(a.value) && find(ifn.cond, function (k) { return k.kind === 'Name' && k.name === nameOf(a.value); }))) return;
      mm = { kind: op.charAt(0) === '>' ? 'max' : 'min', stmt: ifn, ifn: ifn };
    });
    if (mm && (mm.stmt && X.loopOf(mm.stmt) || v.loops.length || true)) {
      var isMax = mm.kind === 'max';
      v.role = isMax ? 'plus grande valeur trouvée (maximum)' : 'plus petite valeur trouvée (minimum)';
      withX(function () { addMotif(mm.kind, isMax ? 'Recherche du maximum' : 'Recherche du minimum', v.line); });
      note(mm.stmt, motifHtml(isMax ? 'recherche du maximum' : 'recherche du minimum', 'si l\'élément regardé est ' + (isMax ? 'plus grand' : 'plus petit') + ' que ' + C(v.name) + ' (le ' + (isMax ? 'meilleur' : 'plus petit') + ' trouvé jusqu\'ici), il devient le nouveau ' + (isMax ? 'maximum' : 'minimum')));
      return;
    }
    // drapeau « trouvé »
    if (v.type === 'bool') {
      var setTrue = v.assigns.filter(function (a) { return cval(a.value) === true && a.loops.length && a.ifs.length; });
      var startFalse = cval(v.init) === false || v.assigns.some(function (a) { return cval(a.value) === false; });
      if (setTrue.length && startFalse && !v.loopConds.some(function (l) { return setTrue[0].loops.indexOf(l) >= 0 && l.kind !== 'For'; }) ) {
        v.role = 'drapeau de recherche : devient true quand on a trouvé';
        withX(function () { addMotif('recherche', 'Recherche d\'un élément', v.line); });
        setTrue.forEach(function (a) {
          var ifn = a.ifs[a.ifs.length - 1];
          note(a.stmt, motifHtml('recherche', C(v.name) + ' passe à <code>true</code> dès qu\'on trouve' + (ifn && ifn.kind === 'If' ? ' (quand ' + cond(ifn.cond) + ')' : '') + ' ; il ne repasse jamais à <code>false</code> dans la boucle'));
        });
        return;
      }
      if (v.loopConds.length && setTrue.length) { v.role = 'drapeau : passe à true quand c\'est trouvé, ce qui arrête la boucle'; return; }
      if (v.loopConds.length) { v.role = 'drapeau (booléen) qui contrôle la boucle'; return; }
    }
  }
  function elemCompare(ifn) { // le if compare un élément (tab[i], foreach, mot[i])
    if (!ifn || ifn.kind !== 'If') return false;
    return !!find(ifn.cond, function (m) {
      if (m.kind === 'Index') return true;
      if (m.kind === 'Name') { var v = varOf(m); return v && v.kind === 'foreach'; }
      return false;
    });
  }
  function roleOf(v) {
    if (v.role) return v.role;
    var t = v.type || '';
    if (v.kind === 'const') return 'constante (valeur fixe qui ne change jamais)';
    if (v.kind === 'param') {
      var f = v.fn ? C(v.fn.name) : '';
      var p = v.param || {};
      if (p.modifier === 'out') return 'paramètre out de ' + (v.fn ? v.fn.name : 'la fonction') + ' : la fonction y range un résultat';
      if (p.modifier === 'ref') return 'paramètre ref de ' + (v.fn ? v.fn.name : 'la fonction') + ' : la fonction peut modifier la variable de l\'appelant';
      return 'paramètre de ' + (v.fn ? v.fn.name : 'la fonction') + ' (valeur reçue lors de l\'appel)' + (p.defaultValue ? ', vaut ' + srcOf(p.defaultValue) + ' par défaut' : '');
    }
    if (v.kind === 'foreach') return 'élément courant du foreach (prend tour à tour chaque valeur de ' + srcOf(v.stmt.iterable) + ')';
    if (v.forIndex) {
      var fi = forInfo(v.forIndex);
      var used = !!find(v.forIndex.body, function (m) { return m.kind === 'Index' && find({ kind: 'Wrap', x: m.indices }, function (k) { return k.kind === 'Name' && k.name === v.name; }); });
      return 'index de la boucle for' + (used ? ' (numéro de la case regardée)' : ' (compte les tours)');
    }
    if (t === 'Random') return 'générateur de nombres au hasard';
    var all = [v.init].concat(v.assigns.map(function (a) { return a.value; })).filter(function (x) { return x; });
    var a = parseArr(t), le = listElem(t);
    if (a || le) {
      var base = a ? (a.dims > 1 ? 'tableau à 2 dimensions ' + deN(tNoun(a.elem, true)) : 'tableau ' + deN(tNoun(a.elem, true))) : 'liste ' + deN(tNoun(le, true)) + ' (sa taille peut changer)';
      var ini = unparen(v.init);
      if (a && ini && ini.kind === 'NewArray' && ini.sizes && ini.sizes.length === 1 && isNum(cval(ini.sizes[0]))) base = 'tableau de ' + cval(ini.sizes[0]) + ' ' + tNoun(a.elem, cval(ini.sizes[0]) > 1);
      else if (a && ini && (ini.kind === 'ArrayInit' || ini.kind === 'Collection' || (ini.kind === 'NewArray' && ini.init))) { var els = ini.elements || (ini.init && ini.init.elements) || []; base = 'tableau de ' + els.length + ' ' + tNoun(a.elem, els.length > 1) + ' (valeurs données au départ)'; }
      if (all.some(function (x) { return userFn(unparen(x)); })) { var fu = userFn(unparen(all.filter(function (x) { return userFn(unparen(x)); })[0])); base += ', rempli par la fonction ' + fu.name; }
      return base;
    }
    var ik = null;
    all.forEach(function (x) { ik = ik || inputKind(x); });
    if (v.kind === 'out' && v.outCall && /\.TryParse$/.test(bid(v.outCall)) && hasInput(v.outCall)) ik = 'saisie';
    if (!ik && v.assigns.some(function (as) { return as.out && /\.TryParse$/.test(bid(as.value)) && hasInput(as.value); })) ik = 'saisie';
    if (ik === 'touche') return 'touche appuyée par l\'utilisateur';
    if (ik) {
      var fn = all.map(function (x) { return userFn(unparen(x)); }).filter(function (x) { return x; })[0];
      return 'saisie de l\'utilisateur' + (fn ? ' (lue par la fonction ' + fn.name + ')' : '') + (X.validated[v.name + '@' + (v.fn ? v.fn.name : '')] ? ', redemandée tant qu\'elle n\'est pas valide' : '');
    }
    var rx = all.filter(function (x) { return containsRandom(x); })[0];
    if (rx) { var ri = unparen(rx); if (ri && ri.kind === 'Index') return 'élément choisi au hasard dans ' + srcOf(ri.object); var rc = find(rx, isRandomCall); var ra = rc && argE(rc, (rc.args || []).length - 1); return (ra && /.(Length|Count)$/.test(srcOf(ra)) ? 'numéro de case tiré au hasard' : 'nombre tiré au hasard') + (rc && bid(rc) === 'Random.Next' && (rc.args || []).length === 2 && isNum(cval(argE(rc, 0))) && isNum(cval(argE(rc, 1))) ? ' (entre ' + cval(argE(rc, 0)) + ' et ' + (cval(argE(rc, 1)) - 1) + ')' : ''); }
    if (t === 'bool') return 'résultat d\'un test (vrai ou faux)';
    var fcall = all.map(function (x) { return userFn(unparen(x)); }).filter(function (x) { return x; })[0];
    if (fcall) return 'résultat de la fonction ' + fcall.name;
    var calc = all.some(function (x) { var u = unparen(x); return u && (u.kind === 'Binary' || (u.kind === 'Call' && /^Math\./.test(bid(u))) || u.kind === 'Cast'); });
    if (calc) {
      if (all.some(function (x) { return find(x, function (m) { return m.kind === 'Binary' && m.op === '/'; }) && /moy|avg|average/i.test(v.name); })) return 'moyenne (résultat d\'un calcul)';
      return 'résultat d\'un calcul';
    }
    if (t === 'string' && all.some(function (x) { var u = unparen(x); return u && u.kind === 'Interpolated'; })) return 'texte préparé pour l\'affichage';
    if (v.assigns.length === 0 && v.init && cval(v.init) !== undefined) return 'valeur de départ ' + (typeof cval(v.init) === 'string' ? '"' + trunc(cval(v.init), 20) + '"' : String(cval(v.init))) + ' (jamais modifiée ensuite)';
    if (v.assigns.some(function (a) { return a.loops.length > (v.loops || []).length; })) return tNoun(t) + ' mis à jour à chaque tour de boucle';
    if (v.assigns.length) return tNoun(t) + ' qui change pendant le programme';
    return tNoun(t);
  }

  // Échange de deux variables (tmp = a; a = b; b = tmp;)
  function detectSwaps(list) {
    for (var i = 0; i + 2 < list.length; i++) {
      var s1 = list[i], s2 = list[i + 1], s3 = list[i + 2];
      var t = null, a = null;
      if (s1.kind === 'VarDecl' && s1.declarators && s1.declarators.length === 1 && s1.declarators[0].init) { t = s1.declarators[0].name; a = s1.declarators[0].init; }
      else if (s1.kind === 'ExprStmt' && s1.expr.kind === 'Assign' && s1.expr.op === '=') { t = srcOf(s1.expr.target); a = s1.expr.value; }
      if (!t || !a) continue;
      var e2 = s2.kind === 'ExprStmt' && s2.expr.kind === 'Assign' && s2.expr.op === '=' ? s2.expr : null;
      var e3 = s3.kind === 'ExprStmt' && s3.expr.kind === 'Assign' && s3.expr.op === '=' ? s3.expr : null;
      if (!e2 || !e3) continue;
      if (sameSrc(e2.target, a) && sameSrc(e3.target, e2.value) && srcOf(unparen(e3.value)) === t) {
        addMotif('swap', 'Échange de deux variables', s1.line);
        note(s1, motifHtml('échange de deux variables', 'les lignes ' + s1.line + ' à ' + s3.endLine + ' échangent les valeurs de ' + C(srcOf(a)) + ' et ' + C(srcOf(e2.value)) + ' grâce à la variable temporaire ' + C(t) + ' (sinon une des deux valeurs serait perdue)'));
        var v = s1.kind === 'VarDecl' ? vKey(s1, t) : null;
        if (v) v.role = 'variable temporaire pour l\'échange';
      }
    }
  }

  /* =========================================================
     Étapes : instructions simples → phrase
     ========================================================= */
  function sleepPhrase(a) {
    var v = cval(a);
    if (isNum(v)) {
      var s = v / 1000;
      var t = v === 500 ? 'une demi-seconde' : s < 2 ? numFr(s) + ' seconde' : numFr(s) + ' secondes';
      return 'met le programme en pause : il attend ' + t + ' (' + v + ' ms)';
    }
    return 'met le programme en pause pendant ' + val(a) + ' millisecondes (1000 ms = 1 seconde)';
  }
  function callAction(e) { // phrase verbale pour un appel utilisé comme instruction
    var f = userFn(e);
    if (f) {
      var sh = fnShort(f, e), d = sh ? ' : elle ' + sh : '';
      return 'appelle la fonction ' + fnRef(f) + argsDesc(e, f) + d;
    }
    var id = bid(e), cal = e.callee, o = cal && cal.kind === 'Member' ? cal.object : null, a0 = argE(e, 0), a1 = argE(e, 1), n = (e.args || []).length;
    switch (id) {
      case 'Console.WriteLine':
        notion('console');
        if (!n) return 'saute une ligne (affiche une ligne vide)';
        if (n > 1 && isStr(a0)) return 'affiche le texte ' + q(cval(a0)) + ' où ' + (e.args.slice(1).map(function (a, i) { return '{' + i + '} est remplacé par ' + val(a.expr); }).join(', ')) + ', puis passe à la ligne';
        return 'affiche ' + displayDesc(a0) + ', puis passe à la ligne';
      case 'Console.Write':
        notion('console');
        if (n > 1 && isStr(a0)) return 'affiche le texte ' + q(cval(a0)) + ' où ' + (e.args.slice(1).map(function (a, i) { return '{' + i + '} est remplacé par ' + val(a.expr); }).join(', ')) + ' (sans passer à la ligne)';
        return 'affiche ' + displayDesc(a0) + ' sans passer à la ligne' + (X.nextReads ? ' (la réponse sera tapée juste à côté)' : '');
      case 'Console.ReadLine': return 'attend que l\'utilisateur appuie sur Entrée (ce qu\'il tape n\'est pas gardé)';
      case 'Console.ReadKey': return 'attend que l\'utilisateur appuie sur une touche' + (a0 && cval(a0) === true ? ' (la touche n\'est pas affichée)' : '');
      case 'Console.Clear': return 'efface tout l\'écran de la console';
      case 'Console.ResetColor': return 'remet les couleurs par défaut de la console';
      case 'Console.Beep': return 'fait un bip sonore';
      case 'Console.SetCursorPosition': return 'place le curseur à la colonne ' + val(a0) + ' et à la ligne ' + val(a1) + ' (le prochain texte s\'écrira là)';
      case 'Thread.Sleep': return sleepPhrase(a0);
      case 'Environment.Exit': return 'arrête immédiatement le programme';
      case 'List.Add': return 'ajoute ' + val(a0) + ' à la fin de la liste ' + val(o);
      case 'List.AddRange': return 'ajoute tous les éléments de ' + val(a0) + ' à la fin de la liste ' + val(o);
      case 'List.Insert': return 'insère ' + val(a1) + ' à la position ' + val(a0) + ' de la liste ' + val(o) + ' (les suivants sont décalés)';
      case 'List.Remove': return 'retire de la liste ' + val(o) + ' le premier élément égal à ' + val(a0);
      case 'List.RemoveAt': return 'retire l\'élément n° ' + val(a0) + ' de la liste ' + val(o) + ' (les suivants reculent d\'une place)';
      case 'List.Clear': return 'vide complètement la liste ' + val(o);
      case 'List.Sort': return 'trie la liste ' + val(o) + ' dans l\'ordre croissant';
      case 'List.Reverse': return 'inverse l\'ordre des éléments de la liste ' + val(o);
      case 'Array.Sort': return 'trie le tableau ' + val(a0) + ' dans l\'ordre croissant';
      case 'Array.Reverse': return 'inverse l\'ordre des cases du tableau ' + val(a0);
      case 'Array.Fill': return 'remplit toutes les cases de ' + val(a0) + ' avec ' + val(a1);
      case 'Array.Clear': return 'remet à zéro toutes les cases de ' + val(a0);
      case 'Array.Resize': return 'change la taille du tableau ' + C(srcOf(a0)) + ' : il aura ' + val(a1) + ' cases (C# crée un nouveau tableau et recopie les valeurs)';
      case 'Array.Copy': return 'copie des cases de ' + val(a0) + ' dans ' + val(a1);
    }
    var tm = /^(int|long|short|byte|double|float|decimal|char|bool)\.TryParse$/.exec(id);
    if (tm) { notion('tryparse'); return 'essaie de convertir ' + srcPhrase(a0) + ' en ' + PARSE_T[tm[1]].replace(/^un |^une /, '') + ' : si ça marche, le résultat est rangé dans ' + outTarget(e.args[1]) + ' (sinon il vaut 0) ; le <code>true</code>/<code>false</code> renvoyé n\'est pas utilisé'; }
    var b = builtinNoun(e);
    if (b) return 'calcule ' + b + ' (mais le résultat n\'est rangé nulle part)';
    var cn = calleeName(e);
    if (e.callee && e.callee.kind === 'Name' && !X.fnByName[cn]) return 'appelle la fonction ' + C(cn) + ' (elle n\'est pas définie dans ce code)' + (e.args && e.args.length ? ' avec ' + joinList(e.args.map(function (a) { return a.expr ? C(srcOf(a.expr)) : ''; })) : '');
    if (!e.target) return 'appelle ' + C(srcOf(e)) + ' (le compilateur ne reconnaît pas cette méthode : vérifie l\'orthographe et les majuscules, ou utilise « Trouver les fautes »)';
    return 'exécute ' + C(srcOf(e));
  }
  function memberAssign(t, v) {
    var id = bid(t);
    switch (id) {
      case 'Console.ForegroundColor': notion('couleurs'); return 'le texte affiché ensuite s\'écrira ' + colorIn(v);
      case 'Console.BackgroundColor': notion('couleurs'); return 'le texte affiché ensuite aura un fond ' + colorIn(v);
      case 'Console.Title': return 'change le titre de la fenêtre de la console en ' + (isStr(v) && cval(v) !== undefined ? q(cval(v)) : val(v));
      case 'Console.CursorVisible': return cval(v) === false ? 'cache le curseur clignotant' : 'affiche le curseur clignotant';
      case 'Console.OutputEncoding': case 'Console.InputEncoding': return 'règle l\'encodage de la console (pour afficher correctement les accents et les symboles)';
    }
    return null;
  }
  // « range … dans x » pour une valeur produite par un appel
  function produce(v, dest) {
    var u = stripCoal(v);
    var f = userFn(u);
    if (f) return 'appelle la fonction ' + fnRef(f) + argsDesc(u, f) + ' et range le résultat dans ' + dest;
    if (u && u.kind === 'Call' && u.callee && u.callee.kind === 'Name' && !X.fnByName[u.callee.name]) return 'appelle la fonction ' + C(u.callee.name) + ' (définie ailleurs, pas dans ce code)' + ((u.args || []).length ? ' avec ' + joinList(u.args.map(function (a) { return a.expr ? C(srcOf(a.expr)) : ''; })) : '') + ' et range le résultat dans ' + dest;
    var ch = chainOf(u);
    if (ch && isReadLine(ch.base)) return 'lit ce que tape l\'utilisateur, ' + joinList(ch.steps.map(function (s) { return CHAIN_VERB[s]; })) + ', puis range le résultat dans ' + dest;
    if (u && u.kind === 'Call') {
      var id = bid(u);
      if (id === 'Console.ReadLine') return 'lit ce que tape l\'utilisateur (jusqu\'à Entrée) et le range dans ' + dest;
      if (id === 'Random.Next' || id === 'Random.NextDouble') return 'tire ' + randomNoun(u) + ' et le range dans ' + dest;
      if (/\.Parse$|^Convert\.To(Int|Double|Decimal)/.test(id) && hasInput(u)) {
        var ty = /^Convert\.ToInt/.test(id) ? 'int' : /^Convert/.test(id) ? 'double' : parseOwner(id);
        return 'lit ce que tape l\'utilisateur, le convertit en ' + (PARSE_T[ty] || 'nombre').replace(/^un |^une /, '') + ' et le range dans ' + dest + ' (attention : <code>' + esc(id) + '</code> plante si la saisie n\'est pas valide)';
      }
      if (id === 'Console.ReadKey') return 'attend que l\'utilisateur appuie sur une touche et la range dans ' + dest;
    }
    if (u && u.kind === 'Member' && /^ConsoleKeyInfo\./.test(bid(u)) && u.object && u.object.kind === 'Call') return 'attend que l\'utilisateur appuie sur une touche et range ' + (u.name === 'KeyChar' ? 'son caractère' : 'son nom') + ' dans ' + dest;
    return null;
  }
  function assignPhrase(a) {
    var t = unparen(a.target), v = a.value, op = a.op;
    var tname = C(srcOf(t));
    if (t && t.kind === 'Member') { var m = memberAssign(t, v); if (m) return m; }
    var dest = tname;
    if (t && t.kind === 'Index') {
      var idx = t.indices || [];
      var isList = !!listElem(typeOf(t.object));
      dest = idx.length === 2 ? 'la case [' + C(srcOf(idx[0])) + ', ' + C(srcOf(idx[1])) + '] du tableau ' + C(srcOf(t.object)) : (isList ? 'l\'élément n° ' : 'la case ') + C(srcOf(idx[0])) + (isList ? ' de la liste ' : ' du tableau ') + C(srcOf(t.object));
    }
    if (op === '=') {
      var uv = unparen(v);
      var p = produce(v, dest);
      if (p) return p;
      // x = x + 1, x = x * 2…
      if (uv && uv.kind === 'Binary' && sameSrc(uv.left, t) && /^[-+*\/%]$/.test(uv.op)) {
        var r = uv.right;
        if (uv.op === '+') return (isStr(uv) ? 'ajoute ' + val(r) + ' à la fin du texte ' : 'ajoute ' + val(r) + ' à ') + dest;
        if (uv.op === '-') return 'enlève ' + val(r) + ' à ' + dest;
        if (uv.op === '*') return 'multiplie ' + dest + ' par ' + val(r);
        if (uv.op === '/') return 'divise ' + dest + ' par ' + val(r);
      }
      if (uv && uv.kind === 'Call' && uv.callee && uv.callee.kind === 'Member' && sameSrc(uv.callee.object, t) && isStr(t)) {
        return 'remplace ' + dest + ' par ' + val(uv) + ' (une méthode de string ne modifie pas le texte : il faut ranger le résultat)';
      }
      if (uv && uv.kind !== 'Literal' && uv.kind !== 'Name' && uv.kind !== 'Call' && typeOf(uv) === 'bool') return dest + ' devient <code>true</code> si ' + cond(uv) + ', sinon <code>false</code>';
      if (uv && uv.kind === 'Literal') return 'met ' + dest + ' à ' + litPhrase(uv);
      if (uv && uv.kind === 'Name') return 'copie la valeur de ' + C(uv.name) + ' dans ' + dest;
      if (uv && (uv.kind === 'Index' || uv.kind === 'Member') && isSimple(uv)) return 'copie la valeur de ' + C(srcOf(uv)) + ' dans ' + dest;
      if (uv && uv.kind === 'Unary' && uv.op === '+') return 'met ' + dest + ' à ' + C(srcOf(uv)) + ' — attention : <code>=+</code> n\'est pas <code>+=</code>, la valeur est remplacée au lieu d\'être augmentée';
      if (uv && isStr(uv) && uv.kind === 'Binary' && uv.op === '+') { var tp = textParts(uv); if (tp[0] && tp[0].expr && sameSrc(tp[0].expr, t)) return 'ajoute ' + partsDesc(tp.slice(1)) + ' à la fin du texte ' + dest; }
      if (uv && isSimple(uv) && uv.kind === 'Binary') { markOps(uv); return 'calcule ' + C(srcOf(uv)) + ' et range le résultat dans ' + dest + divNote(uv); }
      return dest + ' reçoit ' + val(v);
    }
    if (op === '+=') {
      if (isStr(t)) return 'ajoute ' + (isStr(v) || typeOf(v) === 'char' ? displayDesc(v) : val(v)) + ' à la fin du texte ' + dest;
      return 'ajoute ' + val(v) + ' à ' + dest;
    }
    if (op === '-=') return 'enlève ' + val(v) + ' à ' + dest;
    if (op === '*=') return 'multiplie ' + dest + ' par ' + val(v);
    if (op === '/=') return 'divise ' + dest + ' par ' + val(v);
    if (op === '%=') return 'remplace ' + dest + ' par le reste de sa division par ' + val(v);
    if (op === '??=') return 'donne la valeur ' + val(v) + ' à ' + dest + ' seulement s\'il est <code>null</code>';
    return 'modifie ' + dest + ' (' + C(srcOf(a)) + ')';
  }
  function divNote(e) {
    var d = find(e, function (m) { return m.kind === 'Binary' && m.op === '/' && /^(int|long|short|byte)$/.test(typeOf(m)); });
    return d ? ' — attention, ' + C(srcOf(d)) + ' est une division entière (la partie après la virgule est perdue)' : '';
  }
  function exprPhrase(e) {
    var u = unparen(e);
    if (!u) return 'ne fait rien';
    switch (u.kind) {
      case 'Call': return callAction(u);
      case 'Assign': return assignPhrase(u);
      case 'Postfix': case 'Unary':
        if (u.op === '++') return 'ajoute 1 à ' + C(srcOf(u.operand));
        if (u.op === '--') return 'enlève 1 à ' + C(srcOf(u.operand));
        break;
    }
    return 'calcule ' + C(srcOf(u));
  }
  function declPhrase(s) {
    var ds = s.declarators || [];
    var t = s.varType || (ds[0] && ds[0].varType) || (s.typeRef && s.typeRef.text) || '';
    var isVar = s.typeRef && s.typeRef.name === 'var';
    var varNote = isVar ? ' (<code>var</code> : C# devine le type ' + C(t) + ')' : '';
    if (s.isConst) {
      return ds.map(function (d) { return 'crée la constante ' + C(d.name) + ' = ' + val(d.init) + ' (une valeur fixe : elle ne pourra plus changer)'; }).join(' ; ');
    }
    if (ds.every(function (d) { return !d.init; })) {
      var names = joinList(ds.map(function (d) { return C(d.name); }));
      var arrT = parseArr(t), le = listElem(t);
      var kind = arrT || le ? (ds.length > 1 ? 'les variables ' : 'la variable ') + names + ' (' + tNoun(t) + ')' : (ds.length > 1 ? 'les variables ' + (tAdj(t) ? tAdj(t).replace(/^(\S+)/, function (w) { return w === 'texte' || w === 'caractère' ? w : w + 's'; }) + ' ' : '') : 'une variable ' + (tAdj(t) ? tAdj(t) + ' ' : '')) + names;
      if (!(arrT || le) && !tAdj(t)) kind += ' de type ' + C(t);
      return 'déclare ' + kind + ', sans lui donner de valeur pour l\'instant' + varNote;
    }
    if (ds.length > 1 && ds.every(function (d) { return d.init && cval(d.init) !== undefined && isSimple(d.init); }) && tAdj(t)) {
      return 'crée les variables ' + tAdj(t).replace(/^(\S+)/, function (w) { return w === 'texte' || w === 'caractère' ? w : w + 's'; }) + ' ' + joinList(ds.map(function (d) { return C(d.name) + ' = ' + C(srcOf(d.init)); })) + varNote;
    }
    return ds.map(function (d) { return declOne(d, t, s) + varNote; }).join(' ; ');
  }
  function declOne(d, t, s) {
    var n = C(d.name), adj = tAdj(t), init = d.init;
    var u = unparen(init);
    var arrT = parseArr(t), le = listElem(t);
    var nv = arrT ? 'le tableau ' + n : le ? 'la liste ' + n : 'une nouvelle variable ' + (adj ? adj + ' ' : '') + n;
    if (!init) return 'crée ' + nv + ' (sans valeur pour l\'instant)';
    if (arrT && u) {
      if (u.kind === 'NewArray') {
        var dflt = defaultOf(arrT.elem);
        if (u.init && u.init.elements) return 'crée le tableau ' + n + ' de ' + u.init.elements.length + ' ' + tNoun(arrT.elem, u.init.elements.length > 1) + ' : ' + elemsList(u.init.elements) + ' (cases 0 à ' + (u.init.elements.length - 1) + ')';
        var sz = u.sizes || [];
        if (sz.length >= 2) return 'crée le tableau à 2 dimensions ' + n + ' : ' + val(sz[0]) + ' lignes × ' + val(sz[1]) + ' colonnes ' + deN(tNoun(arrT.elem, true)) + dflt;
        var c0 = cval(sz[0]);
        return 'crée le tableau ' + n + ' de ' + (isNum(c0) ? c0 + ' ' + tNoun(arrT.elem, c0 > 1) + ' (cases 0 à ' + (c0 - 1) + ')' : val(sz[0]) + ' ' + tNoun(arrT.elem, true) + ' (cases 0 à ' + C(srcOf(sz[0]) + ' - 1') + ')') + dflt;
      }
      if (u.kind === 'ArrayInit' || u.kind === 'Collection') {
        var els = u.elements || [];
        if (!els.length) return 'crée le tableau ' + n + ', vide (0 case)';
        if (arrT.dims > 1 || els[0] && els[0].kind === 'ArrayInit') return 'crée le tableau à 2 dimensions ' + n + ' de ' + els.length + ' lignes, avec des valeurs données au départ';
        return 'crée le tableau ' + n + ' de ' + els.length + ' ' + tNoun(arrT.elem, els.length > 1) + ' : ' + elemsList(els) + ' (cases 0 à ' + (els.length - 1) + ')';
      }
    }
    if (le && u) {
      if (u.kind === 'New') return 'crée la liste ' + n + ' : ' + newNoun(u) + (!(u.init && u.init.length) && !(u.args && u.args.length) ? ' (elle grandira avec <code>Add</code>)' : '');
      if (u.kind === 'Collection') return (u.elements || []).length ? 'crée la liste ' + n + ' ' + deN(tNoun(le, true)) + ' contenant ' + elemsList(u.elements) : 'crée la liste ' + n + ' ' + deN(tNoun(le, true)) + ', vide au départ (elle grandira avec <code>Add</code>)';
    }
    if (u && u.kind === 'New' && /^Random/.test(typeOf(u) || '')) return 'crée ' + n + ', un générateur de nombres au hasard';
    var p = produce(init, newDest(t, d.name));
    if (p) return p;
    if (u && u.kind === 'Literal') return 'crée ' + nv + ' qui vaut ' + litPhrase(u);
    if (u && u.kind === 'Name') return 'crée ' + nv + ' qui reçoit une copie de la valeur de ' + C(u.name);
    if (u && u.kind === 'Binary' && /^[-+*\/%]$/.test(u.op) && !isStr(u)) { markOps(u); return 'crée ' + nv + ' qui vaut le résultat du calcul ' + C(srcOf(u)) + divNote(u) + modNote(u) + castNote(u); }
    return 'crée ' + nv + ((arrT || le) ? ' qui contient ' : u && u.kind === 'SwitchExpr' ? ' qui vaut, ' : ' qui vaut ') + val(init);
  }
  function castNote(u) {
    var c = find(u, function (k) { return k.kind === 'Cast' && /^(double|float|decimal)$/.test(k.typeRef && k.typeRef.text); });
    return c && find(u, function (k) { return k.kind === 'Binary' && k.op === '/'; }) ? ' (le cast ' + C('(' + c.typeRef.text + ')') + ' transforme en nombre à virgule avant la division, pour ne pas perdre les décimales)' : '';
  }
  function modNote(u) {
    var m = find(u, function (k) { return k.kind === 'Binary' && k.op === '%'; });
    return m ? ' (' + C(srcOf(m)) + ' = le reste de la division de ' + C(srcOf(m.left)) + ' par ' + C(srcOf(m.right)) + ')' : '';
  }
  function returnPhrase(s) {
    var f = X.curFn;
    if (!f) return s.expr ? 'renvoie ' + val(s.expr) + ' et arrête le programme' : 'arrête le programme ici (<code>return</code> en dehors d\'une fonction)';
    if (!s.expr) return 'quitte la fonction ' + C(f.name) + ' tout de suite (sans renvoyer de valeur)';
    var e = unparen(s.expr);
    var what;
    if (typeOf(e) === 'bool' && e.kind !== 'Literal' && e.kind !== 'Name') what = '<code>true</code> si ' + cond(e) + ', sinon <code>false</code>';
    else if (e.kind === 'Name') what = 'la valeur de ' + C(e.name);
    else what = val(e);
    return 'renvoie ' + what + ' : la fonction ' + C(f.name) + ' s\'arrête ici et donne ce résultat à l\'endroit où elle a été appelée';
  }
  function simplePhrase(s) {
    switch (s.kind) {
      case 'ExprStmt': return exprPhrase(s.expr);
      case 'VarDecl': return declPhrase(s);
      case 'Return': return returnPhrase(s);
      case 'Break': {
        var c = X.ctl[X.ctl.length - 1];
        if (!c) return '<code>break</code> : sort du bloc';
        if (c.kind === 'Switch') return '<code>break</code> : fin de ce cas, on sort du <code>switch</code>';
        return '<code>break</code> : sort immédiatement de la boucle ' + loopWord(c) + ' (ligne ' + c.line + ') ; le programme continue après elle';
      }
      case 'Continue': {
        var l = null;
        for (var i = X.ctl.length - 1; i >= 0; i--) if (isLoop(X.ctl[i])) { l = X.ctl[i]; break; }
        return '<code>continue</code> : saute la fin de ce tour et passe directement au tour suivant de la boucle' + (l ? ' (ligne ' + l.line + ')' : '');
      }
      case 'Throw': return 'déclenche volontairement une erreur (exception)' + (s.expr ? ' : ' + C(srcOf(s.expr)) : '') + ' ; le programme s\'arrête sauf si un <code>catch</code> l\'attrape';
      case 'Empty': return 'instruction vide (un <code>;</code> seul) : elle ne fait rien';
      case 'Deconstruct': {
        var v = unparen(s.value);
        var names = (s.targets || []).map(function (t) { return t.name; });
        if (v && v.kind === 'Tuple' && names.length === 2 && v.elements.length === 2 && nameOf(v.elements[0]) === names[1] && nameOf(v.elements[1]) === names[0]) {
          addMotif('swap', 'Échange de deux variables', s.line);
          return 'échange les valeurs de ' + C(names[0]) + ' et ' + C(names[1]) + ' en une seule ligne (avec un tuple)';
        }
        var f = userFn(v);
        return (f ? 'appelle la fonction ' + fnRef(f) + argsDesc(v, f) + ', qui renvoie plusieurs valeurs, et les range' : 'range les valeurs ' + deN(val(v))) + ' dans ' + joinList(names.map(C)) + (s.isVar || (s.targets || []).some(function (t) { return t.typeRef; }) ? ' (nouvelles variables)' : '');
      }
      case 'Unsupported': return 'cette partie (' + esc(s.what || 'construction') + ') n\'est pas prise en charge par l\'explication';
    }
    return null;
  }

  /* =========================================================
     Étapes : parcours des instructions
     ========================================================= */
  function push(line, endLine, depth, html) {
    if (!line || !html) return;
    X.etapes.push({ line: line, endLine: Math.max(line, endLine || line), depth: depth, html: html });
  }
  function notesOf(s) {
    var a = X.notes.get(s);
    return a && a.length ? '<br>' + a.join('<br>') : '';
  }
  function genStmts(list, depth) {
    list = list || [];
    for (var i = 0; i < list.length; i++) {
      X.nextReads = !!(list[i + 1] && hasInput(list[i + 1]) && !isLoop(list[i + 1]));
      if (list[i].kind === 'ExprStmt' && list[i + 1] && list[i + 1].kind === 'While' && find(list[i + 1].cond, function (m) { return isReadLine(m); })) X.nextReads = true;
      genStmt(list[i], depth);
    }
  }
  function genStmt(s, depth) {
    if (!s || typeof s !== 'object') return;
    try { genStmt0(s, depth); } catch (err) { oops(err);
      push(s.line, s.endLine, depth, 'Cette instruction : ' + C(srcOf(s)) + '.');
    }
  }
  function loopMotifHtml(s, motifs) {
    return motifs.map(function (m) { addMotif(m.id, m.label, s.line, m); return motifHtml(m.label.toLowerCase().replace(/^jeu du/, 'jeu du'), m.text); }).join('<br>');
  }
  function genStmt0(s, depth) {
    var sp, r, motifs, mh;
    switch (s.kind) {
      case 'Block':
        genStmts(s.body, depth);
        return;
      case 'LocalFunction': return genFunction(s, depth);
      case 'If': return genIf(s, depth, false);
      case 'While': case 'DoWhile': case 'For': case 'Foreach':
        return genLoop(s, depth);
      case 'Switch': return genSwitch(s, depth);
      case 'Try':
        r = bodyRange(s.block);
        push(s.line, s.endLine, depth, B('try') + ' : le programme essaie d\'exécuter ' + linesTxt(r[0], r[1]) + ' ; si une erreur (exception) se produit, il ne plante pas mais saute dans le <code>catch</code>.');
        genStmt(s.block, depth + 1);
        (s.catches || []).forEach(function (c) {
          var cl = c.block ? findKwLine('catch', (s.block && s.block.endLine) || s.line, c.block.line) : s.line;
          var cr = bodyRange(c.block);
          push(cl, c.block ? c.block.endLine : cl, depth, B('catch' + (c.typeRef ? ' (' + esc(c.typeRef.text) + ')' : '')) + ' : exécuté seulement si une erreur' + (c.typeRef ? ' de type ' + C(c.typeRef.text) : '') + ' s\'est produite dans le <code>try</code>' + (cr[0] ? ' : ' + linesTxt(cr[0], cr[1]) : '') + '.');
          genStmt(c.block, depth + 1);
        });
        if (s['finally']) {
          var fl = findKwLine('finally', s.line, s['finally'].line);
          push(fl, s['finally'].endLine, depth, B('finally') + ' : ces lignes sont toujours exécutées, qu\'il y ait eu une erreur ou non.');
          genStmt(s['finally'], depth + 1);
        }
        return;
    }
    sp = simplePhrase(s);
    if (sp) {
      if (s.kind === 'Break' || s.kind === 'Continue') notion('break');
      push(s.line, s.endLine, depth, sentence(sp) + notesOf(s));
      return;
    }
    push(s.line, s.endLine, depth, 'Cette instruction : ' + C(srcOf(s)) + '.');
  }
  function findKwLine(kw, from, to) {
    var re = new RegExp('\\b' + kw + '\\b');
    for (var l = Math.max(1, from); l <= to; l++) if (re.test((X.lines[l - 1] || '').replace(/\/\/.*$/, ''))) return l;
    return to;
  }
  function genIf(s, depth, isElseIf, elseLine) {
    var thenS = s.then, r = bodyRange(thenS);
    var oneLine = thenS && thenS.kind !== 'Block' && thenS.line === s.line && simplePhrase(thenS);
    var line = isElseIf ? elseLine : s.line;
    var head = isElseIf ? B('Sinon, si') + ' ' : B('Condition') + ' : si ';
    if (oneLine) {
      push(line, s.then.endLine, depth, head + cond(s.cond) + ', ' + simplePhrase(thenS).replace(/\.$/, '') + '.' + notesOf(s) + notesOf(thenS));
    } else {
      var html = head + cond(s.cond) + ', le programme exécute ' + linesTxt(r[0], r[1]) + (s['else'] ? '' : ' ; sinon, il passe directement à la suite') + '.';
      if (!isElseIf && s['else'] && s['else'].kind === 'If') html += ' Plusieurs cas sont testés dans l\'ordre : seul le premier cas vrai est exécuté.';
      push(line, isElseIf ? s.then.endLine : s.endLine, depth, html + notesOf(s));
      if (thenS) { X.ctl.push(s); genStmt(thenS, depth + 1); X.ctl.pop(); }
    }
    var el = s['else'];
    if (!el) return;
    var eLine = findKwLine('else', s.then.endLine || s.line, el.line);
    if (el.kind === 'If') return genIf(el, depth, true, eLine);
    var er = bodyRange(el);
    var elseOne = el.kind !== 'Block' && el.line === eLine && simplePhrase(el);
    if (elseOne) { push(eLine, el.endLine, depth, B('Sinon') + ' (aucune des conditions précédentes n\'est vraie), ' + simplePhrase(el).replace(/\.$/, '') + '.' + notesOf(el)); return; }
    push(eLine, el.endLine, depth, B('Sinon') + ' (' + (isElseIf || (s.then && s['else']) ? (isElseIf ? 'aucune des conditions précédentes n\'est vraie' : cond(s.cond, true)) : '') + ') : le programme exécute ' + linesTxt(er[0], er[1]) + '.');
    genStmt(el, depth + 1);
  }
  function genLoop(s, depth) {
    var r = bodyRange(s.body), html = '', motifs = [];
    var save = X.curFnName;
    try { motifs = detectLoop(s); } catch (e) { oops(e); motifs = []; }
    var lines = linesTxt(r[0], r[1]);
    var outer = null;
    for (var i = X.ctl.length - 1; i >= 0; i--) if (isLoop(X.ctl[i])) { outer = X.ctl[i]; break; }
    if (s.kind === 'While') {
      if (cval(s.cond) === true) html = B('Boucle infinie volontaire') + ' (<code>while (true)</code>) : le programme répète ' + lines + ' sans fin ; on n\'en sort qu\'avec un <code>break</code> ou un <code>return</code>.';
      else html = B('Boucle while') + ' : tant que ' + cond(s.cond) + ', le programme répète ' + lines + '. La condition est vérifiée avant chaque tour (si elle est fausse dès le départ, la boucle ne s\'exécute jamais).';
    } else if (s.kind === 'DoWhile') {
      html = B('Boucle do … while') + ' : le programme exécute ' + lines + ' une première fois, puis recommence tant que ' + cond(s.cond) + ' (condition vérifiée à la fin, ligne ' + (s.cond ? s.cond.line : s.endLine) + ').';
    } else if (s.kind === 'For') {
      html = forPhrase(s, lines);
    } else {
      var t = typeOf(s.iterable), coll = C(srcOf(s.iterable));
      var what = t === 'string' ? 'chaque caractère ' + C(s.name) + ' du texte ' + coll + ' (lettre par lettre)' : listElem(t) ? 'chaque élément ' + C(s.name) + ' de la liste ' + coll : parseArr(t) ? 'chaque ' + tNoun(s.varType || parseArr(t).elem) + ' ' + C(s.name) + ' du tableau ' + coll : 'chaque élément ' + C(s.name) + ' de ' + coll;
      html = B('Boucle foreach') + ' : pour ' + what + ', du premier au dernier, le programme exécute ' + lines + '. À chaque tour, ' + C(s.name) + ' contient l\'élément suivant (on ne peut pas le modifier).';
    }
    if (outer) html += ' C\'est une boucle imbriquée : elle fait tous ses tours à chaque tour de la boucle de la ligne ' + outer.line + '.';
    mh = loopMotifHtml(s, motifs);
    push(s.line, s.endLine, depth, html + (mh ? '<br>' + mh : '') + notesOf(s));
    X.ctl.push(s);
    genStmt(s.body, depth + 1);
    X.ctl.pop();
    if (s.kind === 'DoWhile' && s.cond && s.cond.line > (r[1] || s.line)) {
      push(s.cond.line, s.cond.endLine, depth, 'Fin du <code>do … while</code> : si ' + cond(s.cond) + ', on remonte à la ligne ' + s.line + ' pour un nouveau tour ; sinon on continue après la boucle.');
    }
    var mh;
  }
  function forPhrase(s, lines) {
    var fi = forInfo(s);
    if (!fi) {
      var init = (s.init || []).map(function (x) { return simplePhrase(x) || C(srcOf(x)); }).join(' ; ');
      var upd = (s.update || []).map(function (u) { return exprPhrase(u); }).join(', ');
      return B('Boucle for') + ' : au départ, ' + (init || 'rien à préparer') + ' ; puis le programme répète ' + lines + (s.cond ? ' tant que ' + cond(s.cond) : ' sans condition d\'arrêt (il faut un <code>break</code>)') + (upd ? ' ; après chaque tour, il ' + upd : '') + '.';
    }
    var v = C(fi.v), a = fi.start, va = cval(a), vl = cval(fi.lim);
    var from = isNum(va) ? numFr(va) : val(a);
    var to, count = '';
    var step = fi.step, up = step > 0;
    var ul = fi.limNode;
    function minus1(e) { var c = cval(e); return isNum(c) ? numFr(c - 1) : C(srcOf(e) + ' - 1'); }
    function plus1(e) { var c = cval(e); return isNum(c) ? numFr(c + 1) : C(srcOf(e) + ' + 1'); }
    if (fi.op === '<') to = minus1(fi.lim);
    else if (fi.op === '<=') to = isNum(vl) ? numFr(vl) : C(srcOf(fi.lim));
    else if (fi.op === '>') to = plus1(fi.lim);
    else if (fi.op === '>=') to = isNum(vl) ? numFr(vl) : C(srcOf(fi.lim));
    else to = null;
    if (isNum(va) && isNum(vl) && to !== null) {
      var end = fi.op === '<' ? vl - 1 : fi.op === '>' ? vl + 1 : vl;
      var n = Math.floor((end - va) / step) + 1;
      if (n > 0) count = ' (soit ' + plural(n, 'tour') + ')';
      else count = ' (aucun tour : la condition est fausse dès le départ)';
    }
    var stepTxt = Math.abs(step) === 1 ? (up ? '' : ' en descendant (à rebours)') : ' de ' + Math.abs(step) + ' en ' + Math.abs(step) + (up ? '' : ' en descendant');
    var html = B('Boucle for') + ' : le programme répète ' + lines + ' pour ' + v + ' allant de ' + from + ' à ' + (to || C(srcOf(fi.lim))) + stepTxt + count;
    if (fi.coll) {
      var cs = C(srcOf(fi.coll));
      html += fi.collKind === 'string' ? ', donc une fois par caractère du texte ' + cs : fi.collKind === 'list' ? ', donc une fois par élément de la liste ' + cs : ', donc une fois par case du tableau ' + cs;
    } else if (fi.collKind === 'array2d' && ul) {
      var dim = cval(argE(ul, 0));
      html += dim === 0 ? ', donc une fois par ligne de ' + C(srcOf(fi.collAny)) : dim === 1 ? ', donc une fois par colonne de ' + C(srcOf(fi.collAny)) : '';
    }
    if (fi.op === '<=' && ul && ul.kind === 'Member' && /^(Length|Count)$/.test(ul.name) && up) html += ' — attention : avec <code>&lt;=</code>, le dernier tour utilise ' + C(srcOf(ul)) + ', qui n\'est pas une case valide';
    return html + '.';
  }
  function genSwitch(s, depth) {
    var subj = C(srcOf(s.expr));
    var cases = (s.sections || []).map(function (sec) {
      var lab = (sec.labels || []).map(function (l) { return l.kind === 'Default' ? null : val(l.value); }).filter(function (x) { return x; });
      var isDef = (sec.labels || []).some(function (l) { return l.kind === 'Default'; });
      var body = (sec.body || []).filter(function (b) { return b.kind !== 'Break'; });
      var what = shortStmts(body);
      var lt = body.length ? linesTxt(body[0].line, body[body.length - 1].endLine) : 'rien';
      return (isDef ? 'sinon' : 'si ' + joinList(lab, 'ou')) + ' → ' + (what || lt);
    });
    push(s.line, s.endLine, depth, B('Switch') + ' : selon la valeur de ' + subj + ' : ' + cases.join(' ; ') + '.' + notesOf(s));
    X.ctl.push(s);
    (s.sections || []).forEach(function (sec) {
      var lab = (sec.labels || []).map(function (l) { return l.kind === 'Default' ? null : val(l.value); }).filter(function (x) { return x; });
      var isDef = (sec.labels || []).some(function (l) { return l.kind === 'Default'; });
      var last = (sec.body || [])[(sec.body || []).length - 1];
      var html = isDef ? B('default') + ' : si ' + subj + ' ne correspond à aucun des cas précédents' : B('case ' + lab.map(function (x) { return x.replace(/<[^>]*>/g, ''); }).join(', ')) + ' : si ' + subj + ' vaut ' + joinList(lab, 'ou');
      var one = (sec.body || []).length && sec.body[0].line === sec.line && (sec.body || []).every(function (b) { return b.line === sec.line; });
      if (one) {
        var ph = (sec.body || []).map(function (b) { return simplePhrase(b) || C(srcOf(b)); });
        push(sec.line, last ? last.endLine : sec.line, depth + 1, html + ', ' + ph.join(', puis ') + '.');
      } else {
        push(sec.line, last ? last.endLine : sec.line, depth + 1, html + ' :');
        genStmts(sec.body, depth + 2);
      }
    });
    X.ctl.pop();
  }
  function genFunction(f, depth) {
    var save = X.curFn, saveN = X.curFnName, saveCtl = X.ctl;
    X.curFn = f; X.curFnName = f.name; X.ctl = [];
    var fi = X.fnInfo.get(f) || {};
    var calls = X.calls[f.name] || [];
    var r = f.body ? bodyRange(f.body) : [f.line, f.endLine];
    var html = B('Définition de la fonction') + ' ' + C(f.name) + ' : ' + (fi.descText || '') +
      ' Ces lignes ne s\'exécutent pas ici : elles s\'exécutent seulement quand la fonction est appelée' +
      (calls.length ? ' (' + (calls.length === 1 ? 'ligne ' : 'lignes ') + uniq(calls).join(', ') + ').' : ' — et elle n\'est appelée nulle part dans ce code.');
    push(f.line, f.endLine, depth, html);
    if (f.body) genStmt(f.body, depth + 1);
    else if (f.exprBody) push(f.exprBody.line, f.exprBody.endLine, depth + 1, sentence((f.returnType && f.returnType.text === 'void' ? exprPhrase(f.exprBody) : 'renvoie directement ' + val(f.exprBody))));
    X.curFn = save; X.curFnName = saveN; X.ctl = saveCtl;
  }
  function uniq(a) { var o = [], s = {}; a.forEach(function (x) { if (!s[x]) { s[x] = 1; o.push(x); } }); return o; }

  /* =========================================================
     Résumés courts (pour le switch, les fonctions et le résumé global)
     ========================================================= */
  function shortStmts(list) {
    list = (list || []).filter(function (b) { return b.kind !== 'Break'; });
    if (!list.length) return '';
    if (list.length === 1) {
      var s = list[0];
      if (s.kind === 'ExprStmt' && s.expr.kind === 'Call') {
        var f = userFn(s.expr);
        if (f) { var sh = fnShort(f, s.expr); return /^affiche /.test(sh) && sh.replace(/<[^>]*>/g, '').length < 90 ? sh : 'appelle ' + C(f.name); }
        var id = bid(s.expr);
        if (/^Console\.Write/.test(id) && argE(s.expr, 0)) return 'affiche ' + (shortDisplay(argE(s.expr, 0)) || 'une ligne');
        if (id === 'Environment.Exit') return 'quitte le programme';
      }
      if (s.kind === 'Return') return s.expr ? 'renvoie ' + (isSimple(s.expr) ? C(srcOf(s.expr)) : 'un résultat') : 'quitte la fonction';
      if (s.kind === 'ExprStmt' && s.expr.kind === 'Assign') { var p = produce(s.expr.value, C(srcOf(s.expr.target))); if (p && p.length < 90) return p; return 'modifie ' + C(srcOf(s.expr.target)); }
      if (s.kind === 'ExprStmt' && (s.expr.kind === 'Postfix' || s.expr.kind === 'Unary')) return exprPhrase(s.expr);
      if (s.kind === 'VarDecl' && s.declarators.length === 1) return 'calcule ' + C(s.declarators[0].name);
    }
    var calls = [];
    list.forEach(function (s) { visit(s, function (m) { var f = userFn(m); if (f && calls.indexOf(f.name) < 0) calls.push(f.name); }); });
    var disp = list.filter(function (s) { return s.kind === 'ExprStmt' && /^Console\.(Write|ForegroundColor|ResetColor)/.test(bid(s.expr) || bid(unparen(s.expr.target))); });
    if (calls.length === 1 && list.length <= 3) return 'appelle ' + C(calls[0]) + (disp.length ? ' et affiche le résultat' : '');
    if (disp.length === list.length) {
      var ds = list.map(function (s) { return s.expr.kind === 'Call' && argE(s.expr, 0) ? shortDisplay(argE(s.expr, 0)) : null; }).filter(function (x) { return x; });
      return 'affiche ' + (ds[0] || 'du texte') + (ds.length > 1 ? '…' : '');
    }
    return '';
  }
  function shortDisplay(e) { // null pour une ligne décorative (=====)
    var u = unparen(e);
    if (!u) return 'une ligne vide';
    if (u.kind === 'Literal' && u.valueKind === 'string') return isDecor(u.value) ? null : q(trunc(String(u.value).trim(), 50));
    var parts = textParts(u).map(function (p) { var x = p.expr && unparen(p.expr); return x && x.kind === 'Literal' && x.valueKind === 'string' ? { text: String(x.value) + (p.align ? ' ' : '') } : p; });
    var txt = parts.map(function (p) { return p.expr ? '{' + srcOf(p.expr) + '}' : p.text; }).join('');
    var holes = parts.filter(function (p) { return p.expr; });
    var letters = parts.filter(function (p) { return !p.expr; }).map(function (p) { return p.text; }).join('').replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (holes.length >= 3 && letters.length < 12) return 'une ligne avec ' + joinList(holes.slice(0, 3).map(function (p) { return C(srcOf(p.expr)); })) + (holes.length > 3 ? '…' : '');
    if (parts.some(function (p) { return !p.expr && /[A-Za-zÀ-ÿ0-9]/.test(p.text); })) return q(trunc(txt.trim(), 50));
    if (holes.length === 1) return 'le texte ' + C(srcOf(holes[0].expr)) + ' mis en forme';
    if (parts.length > 1) return 'les valeurs de ' + joinList(parts.filter(function (p) { return p.expr; }).slice(0, 3).map(function (p) { return C(srcOf(p.expr)); }));
    return 'la valeur de ' + C(srcOf(u));
  }

  // Résumé d'une fonction : description + phrase courte (« elle … »)
  function describeFn(f) {
    var fi = X.fnInfo.get(f);
    var rt = f.returnType ? f.returnType.text : 'void';
    var body = f.body || f.exprBody;
    var ps = f.params || [];
    var save = X.curFnName; X.curFnName = f.name;
    var desc = '', short = '';
    var rets = fi.returns || [];
    var myMotifs = X.motifs.filter(function (m) { return m.fn === f.name; });
    var qParam = ps.filter(function (p) { return p.typeRef && p.typeRef.text === 'string' && /question|message|texte|prompt|invite|msg|label|libelle|^q$/i.test(p.name); })[0];
    var minP = ps.filter(function (p) { return /^(min|bas|borne(min|inf)?)/i.test(p.name); })[0], maxP = ps.filter(function (p) { return /^(max|haut|bornemax|bornesup)/i.test(p.name); })[0];
    var retWhat = { 'int': 'un nombre entier', 'long': 'un nombre entier', 'double': 'un nombre (à virgule)', 'decimal': 'un nombre décimal', 'float': 'un nombre à virgule', 'string': 'un texte', 'char': 'un caractère', 'bool': '<code>true</code> ou <code>false</code>' }[rt] || ('un ' + tNoun(rt));
    var stmts = f.body ? blockBody(f.body) : [];
    var others = stmts.filter(function (s) { return s.kind !== 'Return'; });
    function summaryOf(list, max) { var t = topSummary(list, false).slice(0, max || 4); return t.length ? (t.length === 1 ? t[0] : t.slice(0, -1).join(', ') + ' et ' + t[t.length - 1]) : ''; }
    if (fi.input && rt !== 'void') {
      var yes = isYesCompare(body);
      var what = rt === 'bool' && yes ? 'une réponse oui / non' : rt === 'char' ? 'une lettre (un caractère)' : retWhat;
      desc = 'Demande ' + what + ' à l\'utilisateur' + (qParam ? ' (en affichant la question ' + C(qParam.name) + ')' : '');
      if (fi.validation) desc += ', et recommence tant que la saisie n\'est pas valide' + (minP && maxP ? ' (elle doit être entre ' + C(minP.name) + ' et ' + C(maxP.name) + ')' : '');
      desc += ' ; renvoie ' + (rt === 'bool' && yes ? '<code>true</code> si la réponse est oui, <code>false</code> sinon' : 'la valeur saisie') + '.';
      short = fi.validation ? 'lit ' + what + ' de façon sûre (redemande tant que la saisie n\'est pas valide)' : 'demande ' + what + ' à l\'utilisateur et ' + (/^une /.test(what) ? 'la' : 'le') + ' renvoie';
      if (fi.validation) addMotif('saisieFn', 'Fonction de saisie validée réutilisable', f.line);
    } else if (rt === 'void') {
      var arrP = ps.filter(function (p) { return p.typeRef && ((p.typeRef.rank || []).length || /^List$/.test(p.typeRef.name)); })[0];
      var colorP = find(body, function (m) { return m.kind === 'Assign' && /^Console\.ForegroundColor$/.test(bid(unparen(m.target))); });
      var lp = find(body, function (m) { return isLoop(m); });
      var writes = findAll(body, function (m) { return m.kind === 'Call' && /^Console\.Write/.test(bid(m)); });
      var onlyOut = !lp && !fi.input && stmts.every(function (s) { return s.kind === 'ExprStmt' && (s.expr.kind === 'Call' || (s.expr.kind === 'Assign' && unparen(s.expr.target).kind === 'Member')); });
      if (fi.input && !lp && stmts.length <= 3) { desc = 'Ne renvoie rien (<code>void</code>) : ' + (writes.length ? 'affiche un message puis ' : '') + 'attend que l\'utilisateur appuie sur une touche (ou Entrée).'; short = 'attend que l\'utilisateur appuie sur une touche'; }
      else if (arrP && lp && writes.length && !fi.input && stmts.length <= 4) { desc = 'Ne renvoie rien (<code>void</code>) : affiche chaque élément de ' + C(arrP.name) + ' grâce à une boucle.'; short = 'affiche les éléments de ' + C(arrP.name); }
      else if (colorP && writes.length && stmts.length <= 4 && !lp) {
        var tp = ps.filter(function (p) { return p.typeRef && p.typeRef.text === 'string'; })[0];
        desc = 'Ne renvoie rien (<code>void</code>) : affiche ' + (tp ? 'le texte ' + C(tp.name) : 'du texte') + ' en couleur, puis remet la couleur normale.';
        short = 'affiche ' + (tp ? C(tp.name) : 'un texte') + ' en couleur';
      } else {
        var sm = summaryOf(stmts, 4);
        desc = 'Ne renvoie rien (<code>void</code>)' + (sm ? ' : elle ' + sm + '.' : '.');
        var sm2 = summaryOf(stmts, 2), sm1 = summaryOf(stmts, 1);
        if (sm2 && sm2.replace(/<[^>]*>/g, '').length < 110) short = sm2;
        else if (sm1 && sm1.replace(/<[^>]*>/g, '').length < 110) short = sm1;
        if (onlyOut && writes.length + findAll(body, function (m) { return userFn(m); }).length > 0 && !short) short = 'affiche du texte';
      }
      var mods = ps.filter(function (p) { return p.modifier === 'out' || p.modifier === 'ref'; });
      if (mods.length) desc += ' Elle donne ses résultats par ' + joinList(mods.map(function (p) { return C(p.modifier + ' ' + p.name); })) + '.';
    } else {
      var single = rets.length === 1 ? unparen(rets[0]) : null;
      var retVar = single && single.kind === 'Name' ? varOf(single) : null;
      var role = retVar && retVar.role || '';
      var fill = myMotifs.filter(function (m) { return m.id === 'remplissage'; })[0];
      if (/accumul/.test(role)) { desc = 'Additionne les valeurs une par une (accumulateur ' + C(retVar.name) + ') et renvoie la somme.'; short = 'calcule une somme'; }
      else if (/maximum/.test(role)) { desc = 'Parcourt les valeurs et renvoie la plus grande (recherche du maximum).'; short = 'trouve la plus grande valeur'; }
      else if (/minimum/.test(role)) { desc = 'Parcourt les valeurs et renvoie la plus petite (recherche du minimum).'; short = 'trouve la plus petite valeur'; }
      else if (/occurrence/.test(role)) { desc = 'Compte combien de fois une condition est vraie (compteur ' + C(retVar.name) + ') et renvoie ce nombre.'; short = 'compte et renvoie un nombre'; }
      else if (/compteur|score|rebours/.test(role)) { desc = 'Compte (avec ' + C(retVar.name) + ') et renvoie ce nombre.'; short = 'compte et renvoie un nombre'; }
      else if (/drapeau de recherche/.test(role)) {
        var lpv = find(body, function (m) { return isLoop(m); });
        desc = (lpv ? 'Parcourt les éléments (boucle ligne ' + lpv.line + ') et ' : '') + 'renvoie <code>true</code> si elle a trouvé ce qu\'elle cherche au moins une fois (drapeau ' + C(retVar.name) + '), sinon <code>false</code>.';
        short = 'cherche et renvoie true si trouvé';
      }
      else if (rt === 'bool' && single && single.kind !== 'Literal' && !(retVar && retVar.assigns.length)) { desc = 'Renvoie <code>true</code> si ' + cond(single) + ', sinon <code>false</code>.'; short = 'vérifie si ' + cond(single); }
      else if (rt === 'bool' && rets.length <= 6 && returnCases(f)) { desc = returnCases(f); byCases = true; short = 'répond <code>true</code> ou <code>false</code> selon les cas'; }
      else if (rt === 'bool' && rets.some(function (r) { return cval(r) === true; }) && rets.some(function (r) { return cval(r) === false; })) {
        var lp2 = find(body, function (m) { return isLoop(m); });
        desc = 'Renvoie <code>true</code> ou <code>false</code>' + (lp2 ? ' : elle parcourt les éléments et s\'arrête dès qu\'elle a sa réponse (le premier <code>return</code> atteint termine la fonction)' : ' selon les tests faits dans la fonction') + '.';
        short = lp2 ? 'parcourt les éléments et répond true ou false' : 'répond true ou false';
        if (lp2) addMotif('recherche', 'Recherche d\'un élément', f.line);
      }
      else if (single && single.kind === 'Index' && (containsRandom(single) || (single.indices || []).some(function (ix) { return isRandomVar(varOf(ix)); }))) { desc = 'Choisit au hasard une case de ' + C(srcOf(single.object)) + ' et renvoie son contenu.'; short = 'choisit un élément au hasard dans ' + C(srcOf(single.object)); }
      else if (parseArr(rt)) {
        var how = fill ? ' ' + fill.extra.how.replace(/^avec un nombre tiré au hasard$/, 'avec des nombres tirés au hasard').replace(/^avec une saisie de l'utilisateur$/, 'avec des saisies de l\'utilisateur') : '';
        desc = 'Crée et renvoie un ' + tNoun(rt) + (how ? ', rempli' + how : find(body, function (m) { return isLoop(m); }) ? ', rempli avec une boucle' : '') + '.';
        short = 'renvoie un ' + tNoun(rt) + (how ? ' rempli' + how : '');
      }
      else if (fi.random && (single && containsRandom(single) || retVar && isRandomVar(retVar))) { desc = 'Tire au hasard ' + (single && isRandomCall(single) ? randomNoun(single) : retWhat) + ' et le renvoie.'; short = 'tire au hasard ' + retWhat + ' et le renvoie'; }
      else if (single && stmts.length <= 2) { desc = 'Calcule et renvoie ' + (single.kind === 'Name' ? 'la valeur de ' + C(single.name) : val(single)) + '.'; short = 'calcule ' + (isSimple(single) && srcOf(single).length < 40 ? C(srcOf(single)) : 'un résultat') + ' et le renvoie'; }
      else if (rets.length > 1 && rets.length <= 6 && returnCases(f)) {
        desc = returnCases(f); var byCases = true;
        short = 'renvoie ' + retWhat + ' selon les cas';
      }
      else if (rets.length > 1) {
        var simpleR = rets.every(function (r) { return isSimple(r); });
        var vals = uniq(rets.map(function (r) { return C(srcOf(r)); }));
        desc = 'Renvoie ' + (simpleR && vals.length <= 5 ? joinList(vals, 'ou') : retWhat) + ' selon les cas (il y a ' + rets.length + ' <code>return</code> : le premier atteint termine la fonction).';
        short = 'renvoie ' + (simpleR && vals.length <= 3 ? joinList(vals, 'ou') : retWhat) + ' selon les cas';
      }
      else if (single) { desc = 'Renvoie ' + (single.kind === 'Name' ? 'la valeur de ' + C(single.name) : val(single)) + '.'; short = 'renvoie ' + retWhat; }
      else desc = 'Renvoie ' + retWhat + '.';
      if (others.length >= 2 && !byCases && !/accumul|maximum|minimum|occurrence|drapeau de recherche/.test(role) && !parseArr(rt)) {
        var pre = summaryOf(others, 3);
        if (pre) desc = 'Elle ' + pre + '. ' + desc;
      }
    }
    // tableau reçu en paramètre et modifié
    ps.forEach(function (p) {
      if (!p.typeRef || !(p.typeRef.rank || []).length) return;
      if (find(body, function (m) { return m.kind === 'Assign' && unparen(m.target).kind === 'Index' && nameOf(unparen(m.target).object) === p.name; })) desc += ' Attention : elle modifie directement le tableau ' + C(p.name) + ' reçu en paramètre (le changement se voit aussi après l\'appel).';
    });
    if (ps.length) desc += ' Paramètres : ' + joinList(ps.map(function (p) { return C(p.name) + ' (' + tNoun(p.typeRef && p.typeRef.text) + (p.defaultValue ? ', ' + esc(srcOf(p.defaultValue)) + ' par défaut' : '') + ')'; })) + '.';
    if (X.recursive[f.name]) desc += ' C\'est une fonction <strong>récursive</strong> : elle s\'appelle elle-même.';
    fi.descText = desc; fi.short = short;
    X.curFnName = save;
  }

  /* ---------- résumé global ---------- */
  function topSummary(list, withInner) {
    var out = [];
    (list || []).forEach(function (s) {
      var p = null;
      try { p = summ(s, withInner); } catch (e) { oops(e); p = null; }
      if (!p) return;
      var prev = out[out.length - 1];
      if (prev && prev.k === p.k && (p.k === 'display' || p.k === 'input' || p.k === 'calc' || p.k === 'prep' || p.k === 'clear')) { prev.items = (prev.items || []).concat(p.items || []); prev.n++; return; }
      p.n = 1; out.push(p);
    });
    return out.map(function (p) {
      var it = uniq(p.items || []);
      if (p.k === 'display' && it.length > 1) { var nd = it.filter(function (x) { return !/^une ligne de séparation/.test(x); }); if (nd.length) it = nd; }
      if (p.k === 'display') return 'affiche ' + (it.length ? joinList(it.slice(0, 2)) + (it.length > 2 ? '…' : '') : 'du texte');
      if (p.k === 'input') return 'demande ' + joinList(it.slice(0, 3)) + (it.length > 3 ? '…' : '') + ' à l\'utilisateur';
      if (p.k === 'calc') return 'calcule ' + joinList(it.slice(0, 3)) + (it.length > 3 ? '…' : '');
      if (p.k === 'prep') return 'prépare ' + joinList(it.slice(0, 3)) + (it.length > 3 ? '…' : '');
      return p.h;
    }).filter(function (x) { return x; });
  }
  function promptOf(s) { // texte affiché juste avant (Console.Write) ou question passée à la fonction
    var call = find(s, function (m) { return m.kind === 'Call' && userFn(m); });
    if (call) {
      var a = (call.args || []).filter(function (x) { return x.expr && isStr(x.expr) && cval(x.expr) !== undefined; })[0];
      if (a && String(cval(a.expr)).trim()) return String(cval(a.expr));
    }
    var prev = X.prevOf.get(s);
    if (prev && prev.kind === 'ExprStmt' && prev.expr.kind === 'Call' && /^Console\.Write/.test(bid(prev.expr))) {
      var v = cval(argE(prev.expr, 0));
      if (typeof v === 'string' && v.trim()) return v;
    }
    return null;
  }
  function inputLabel(s, dest) {
    var p = promptOf(s);
    return C(dest) + (p ? ' (' + q(trunc(p.trim().replace(/\s*[:?]?\s*$/, '').replace(/^\s*[⏎\n]+/, ''), 40)) + ')' : '');
  }
  function condShort(c, neg) {
    var t = cond(c, neg);
    return t.replace(/<[^>]*>/g, '').length <= 140 ? t : (neg ? 'la condition ' + C(trunc(srcOf(c), 40)) + ' est fausse' : 'la condition ' + C(trunc(srcOf(c), 40)) + ' est vraie');
  }
  function callSumm(e, dest, compact) {
    var f = userFn(e), sh = fnShort(f, e);
    if (compact && !/^affiche |^efface/.test(sh)) sh = '';
    if (/^affiche /.test(sh) && !dest && !/\bet (répète|demande|attend|efface|appelle|calcule|tire|parcourt|teste|joue|remplit)/.test(sh)) return { k: 'display', items: [sh.replace(/^affiche /, '')] };
    if (/^efface/.test(sh) && !dest) return { k: 'clear', h: sh };
    return { k: 'call', h: 'appelle ' + C(f.name) + (sh ? ' (qui ' + sh + ')' : '') + (dest ? ' et range le résultat dans ' + C(dest) : '') };
  }
  function isTrivialValue(u) {
    u = unparen(u);
    return !u || u.kind === 'Literal' || u.kind === 'Name' || u.kind === 'Member' || (u.kind === 'Index' && !containsRandom(u)) || u.kind === 'Interpolated';
  }
  function summ(s, withInner) {
    switch (s.kind) {
      case 'LocalFunction': case 'Empty': case 'Break': case 'Continue': return null;
      case 'ExprStmt': {
        var e = s.expr, id = bid(e);
        if (e.kind === 'Call') {
          if (/^Console\.Write/.test(id)) { var a = argE(e, 0); if (!a) return null; var nx = X.nextOf.get(s); if (id === 'Console.Write' && nx && !isLoop(nx) && inputKind(nx.kind === 'VarDecl' ? (nx.declarators[0] || {}).init : nx.expr && nx.expr.value)) return null; var sd = shortDisplay(a); return sd ? { k: 'display', items: [sd] } : null; }
          if (id === 'Console.Clear') return { k: 'clear', h: 'efface l\'écran' };
          if (/^Console\.(ResetColor|Beep|SetCursorPosition)$|^Thread\.Sleep$/.test(id)) return null;
          if (id === 'Console.ReadKey' || id === 'Console.ReadLine') return { k: 'wait', h: 'attend que l\'utilisateur appuie sur une touche' };
          if (id === 'Environment.Exit') return { k: 'stop', h: 'arrête le programme' };
          if (userFn(e)) return callSumm(e, null, withInner === false);
          if (/^(List|Array)\./.test(id)) return { k: 'list', h: exprPhrase(e) };
          return null;
        }
        if (e.kind === 'Assign') {
          if (unparen(e.target).kind === 'Member') return null;
          var dn = srcOf(e.target);
          if (inputKind(e.value)) return { k: 'input', items: [inputLabel(s, dn)] };
          if (containsRandom(e.value)) return { k: 'rand', h: 'tire au hasard ' + C(dn) };
          if (userFn(unparen(e.value))) return callSumm(unparen(e.value), dn, withInner === false);
          if (e.op === '=' && isTrivialValue(e.value)) return null;
          return { k: 'calc', items: [C(dn)] };
        }
        if (e.kind === 'Postfix' || e.kind === 'Unary') return null;
        return null;
      }
      case 'VarDecl': {
        var d = (s.declarators || []).filter(function (x) { return x.init; });
        if (!d.length) return null;
        var d0 = d[0], u = unparen(d0.init), t = s.varType || d0.varType || '';
        if (inputKind(d0.init)) return { k: 'input', items: d.map(function (x) { return inputLabel(s, x.name); }) };
        if (userFn(u)) return callSumm(u, d0.name, withInner === false);
        if (/^Random/.test(t)) return null;
        if (containsRandom(d0.init)) {
          var rc = find(d0.init, function (m) { return isRandomCall(m); });
          var ix = u && u.kind === 'Index' ? 'choisit au hasard une case de ' + C(srcOf(u.object)) + ' (rangée dans ' + C(d0.name) + ')' : 'tire ' + randomNoun(rc).replace(/ \([^()]*est exclu\)$/, '') + ' (rangé dans ' + C(d0.name) + ')';
          return { k: 'rand', h: ix };
        }
        if (parseArr(t) || listElem(t)) return { k: 'prep', items: [(listElem(t) ? 'la liste ' : 'le tableau ') + C(d0.name)] };
        if (s.isConst) return null;
        if (isTrivialValue(u)) return null;
        return { k: 'calc', items: d.map(function (x) { return C(x.name); }) };
      }
      case 'If': {
        var th = blockBody(s.then), el = s['else'] ? blockBody(s['else']) : null;
        var st = shortStmts(th), se = el ? shortStmts(el) : '';
        var c = condShort(s.cond);
        if (/^affiche /.test(st) && /^affiche /.test(se)) return { k: 'if', h: st + ' si ' + c + ', sinon ' + se.replace(/^affiche /, '') };
        if (withInner === false) return { k: 'if', h: 'teste si ' + c };
        var tt = st || joinList(topSummary(th, false).slice(0, 3));
        var ee = el ? (s['else'].kind === 'If' ? 'teste d\'autres cas' : se || joinList(topSummary(el, false).slice(0, 2))) : '';
        if (!tt && !ee) return null;
        return { k: 'if', h: 'teste si ' + c + ' : si oui, il ' + (tt || 'passe à la suite') + (ee ? ' ; sinon, il ' + ee : '') };
      }
      case 'Switch': return { k: 'switch', h: 'agit selon la valeur de ' + C(srcOf(s.expr)) + ' (' + plural((s.sections || []).length, 'cas') + ')' };
      case 'While': case 'DoWhile': case 'For': case 'Foreach': return { k: 'loop', h: loopSummary(s, withInner) };
      case 'Return': return X.curFn ? null : { k: 'stop', h: 's\'arrête' };
      case 'Try': return { k: 'try', h: 'essaie des instructions en interceptant les erreurs (try / catch)' };
      case 'Block': var inner = topSummary(s.body || [], withInner); return inner.length ? { k: 'block', h: joinList(inner) } : null;
    }
    return null;
  }
  function menuOptions(s, mm) {
    var sw = find(s.body, function (m) { return m.kind === 'Switch'; });
    if (!sw) return '';
    var opts = (sw.sections || []).map(function (sec) {
      var lab = (sec.labels || []).filter(function (l) { return l.kind !== 'Default'; }).map(function (l) { return srcOf(l.value); });
      if (!lab.length) return null;
      var w = shortStmts(sec.body);
      if (mm.quit && lab.indexOf(mm.quit) >= 0 && !w) w = 'quitter';
      return C(lab.join(', ')) + ' → ' + (w || 'lignes ' + sec.line + '…');
    }).filter(function (x) { return x; });
    if (mm.quit && !(sw.sections || []).some(function (sec) { return (sec.labels || []).some(function (l) { return l.value && srcOf(l.value) === mm.quit; }); })) opts.push(C(mm.quit) + ' → quitter');
    return opts.length && opts.length <= 6 ? ' (' + opts.join(' ; ') + ')' : '';
  }
  function loopSummary(s, withInner) {
    var ms = [];
    try { ms = detectLoop(s); } catch (e) { oops(e); ms = []; }
    var ids = ms.map(function (m) { return m.id; });
    function M(id) { return ms.filter(function (m) { return m.id === id; })[0]; }
    var innerL = withInner === false ? [] : topSummary(blockBody(s.body), false).slice(0, 4);
    var inner = innerL.length ? ' (à chaque tour, il ' + joinList(innerL) + ')' : '';
    var grid = gridSummary(s);
    if (grid) return grid;
    if (M('mystere')) {
      var my = M('mystere').info;
      var cnt = X.varList.filter(function (v) { return v.incs.length && /compteur/.test(v.role || '') && v.incs.some(function (i) { return i.loops.indexOf(s) >= 0; }); })[0];
      var lim = null;
      if (s.cond && cnt) visit(s.cond, function (m) { var p = cmpParts(m); if (p && nameOf(p.l) === cnt.name && /^<=?$/.test(p.op)) lim = p.r; });
      return 'demande des nombres à l\'utilisateur jusqu\'à ce qu\'il trouve le nombre secret ' + C(my.secret.name) + (lim ? ' (avec au plus ' + C(srcOf(lim)) + ' essais)' : '') + ', en indiquant à chaque fois s\'il est trop grand ou trop petit' + (cnt ? ', et compte les essais (' + C(cnt.name) + ')' : '');
    }
    if (M('menu')) { var mm = M('menu'); return 'affiche un menu en boucle : à chaque tour, l\'utilisateur choisit une action' + menuOptions(s, mm) + (mm.quit ? ', jusqu\'à ce qu\'il choisisse ' + C(mm.quit) + ' pour quitter' : ', jusqu\'à ce qu\'il choisisse de quitter'); }
    if (M('rejouer')) {
      var pl = withInner === false ? [] : topSummary(blockBody(s.body), false).slice(0, 4);
      return 'joue une partie et propose de rejouer à la fin, tant que l\'utilisateur répond oui' + (pl.length ? ' (une partie : il ' + joinList(pl) + ')' : '');
    }
    if (M('validation')) return 'redemande la saisie tant qu\'elle n\'est pas valide';
    if (M('retirage')) return 'tire au hasard jusqu\'à obtenir une valeur acceptable';
    if (M('remplissage')) { var rm = M('remplissage'); return 'remplit chaque case de ' + C(rm.extra ? rm.extra.coll : rm.coll) + ' ' + (rm.extra ? rm.extra.how : rm.how); }
    if (M('affichageTableau')) return 'affiche ' + M('affichageTableau').text.replace(/^on affiche /, '');
    if (M('motCache')) return 'construit le mot caché (les lettres pas encore trouvées sont remplacées par des tirets)';
    if (M('doubleBoucle')) return 'compare chaque élément d\'un tableau avec chaque élément de l\'autre (double boucle)' + (findAll(s, function (m) { return m.kind === 'Postfix' && m.op === '++'; }).length > 1 ? ' en comptant les correspondances' : '');
    if (M('doublons')) return 'vérifie qu\'il n\'y a pas de doublons (double boucle)';
    var PURPOSE = { 'recherche du maximum': 'trouver la plus grande valeur', 'recherche du minimum': 'trouver la plus petite valeur', 'accumulateur': 'additionner les valeurs (somme)', 'comptage d\'occurrences': 'compter les occurrences', 'recherche': 'chercher un élément' };
    var purp = [];
    visit(s.body, function (m) {
      var nn = X.notes.get(m);
      if (nn) nn.forEach(function (h) { var mt = /Motif « ([^»]+) »/.exec(h); var pp = mt && PURPOSE[mt[1]]; if (pp && purp.indexOf(pp) < 0) purp.push(pp); });
    });
    if (purp.length) inner = ' pour ' + joinList(purp);
    if (s.kind === 'For') {
      var fi = forInfo(s);
      if (fi && fi.coll) return 'parcourt ' + (fi.collKind === 'string' ? 'le texte ' : fi.collKind === 'list' ? 'la liste ' : 'le tableau ') + C(srcOf(fi.coll)) + inner;
      if (fi && fi.collAny && fi.step > 0 && fi.collKind !== 'array2d') return 'parcourt ' + (fi.collKind === 'string' ? 'le texte ' : fi.collKind === 'list' ? 'la liste ' : 'le tableau ') + C(srcOf(fi.collAny)) + (isNum(cval(fi.start)) && cval(fi.start) > 0 ? ' à partir de la case ' + cval(fi.start) : '') + inner;
      if (fi && isNum(cval(fi.start)) && isNum(cval(fi.lim))) {
        var end = fi.op === '<' ? cval(fi.lim) - 1 : fi.op === '>' ? cval(fi.lim) + 1 : cval(fi.lim);
        var n = Math.floor((end - cval(fi.start)) / fi.step) + 1;
        if (n > 0) return 'répète ' + n + ' fois' + inner;
      }
      if (fi && fi.step === 1 && ((cval(fi.start) === 0 && fi.op === '<') || (cval(fi.start) === 1 && fi.op === '<='))) return 'répète ' + C(srcOf(fi.lim)) + ' fois' + inner;
      return 'répète une boucle <code>for</code>' + inner;
    }
    if (s.kind === 'Foreach') return 'parcourt chaque élément de ' + C(srcOf(s.iterable)) + inner;
    if (cval(s.cond) === true) return 'répète en boucle (jusqu\'à un <code>break</code>)' + inner;
    return 'répète tant que ' + condShort(s.cond) + inner;
  }
  // « renvoie false si … ; renvoie true sinon » pour une fonction à plusieurs return
  function returnCases(f) {
    var cases = [], bad = false;
    function walk(list, conds, loop) {
      (list || []).forEach(function (s) {
        if (!s || bad) return;
        switch (s.kind) {
          case 'Return':
            if (!s.expr || !(isSimple(s.expr) && srcOf(s.expr).length <= 30)) { bad = true; return; }
            cases.push({ e: s.expr, conds: conds, loop: loop });
            return;
          case 'Block': walk(s.body, conds, loop); return;
          case 'If':
            walk(blockBody(s.then), conds.concat([{ c: s.cond }]), loop);
            if (s['else']) walk(blockBody(s['else']), conds.concat([{ c: s.cond, neg: true }]), loop);
            return;
          case 'While': case 'DoWhile': case 'For': case 'Foreach': walk(blockBody(s.body), conds, loop || s); return;
          case 'Switch':
            (s.sections || []).forEach(function (sec) {
              var labs = (sec.labels || []).filter(function (l) { return l.kind !== 'Default'; }).map(function (l) { return C(srcOf(l.value)); });
              walk(sec.body, conds.concat([{ txt: labs.length ? C(srcOf(s.expr)) + ' vaut ' + joinList(labs, 'ou') : null }]), loop);
            });
            return;
          case 'Try': walk(blockBody(s.block), conds, loop); return;
        }
      });
    }
    walk(blockBody(f.body), [], null);
    if (bad || cases.length < 2 || cases.length > 6) return null;
    var out = cases.map(function (k, i) {
      var cs = k.conds.filter(function (c) { return c.c || c.txt; });
      var last = cs[cs.length - 1];
      var r = 'renvoie ' + C(srcOf(k.e));
      if (!last) return (i === cases.length - 1 ? 'sinon, elle ' : 'elle ') + r + (i === cases.length - 1 && cases.some(function (x) { return x.loop; }) ? ' (si la boucle s\'est terminée sans <code>return</code>)' : '');
      var ct = last.txt ? last.txt : condShort(last.c, last.neg);
      return r + (k.loop ? ' dès que ' : ' si ') + ct + (k.loop ? ' (dans la boucle ligne ' + k.loop.line + ', ce qui arrête tout)' : '');
    });
    return cap(out.join(' ; ')) + '.';
  }
  // deux boucles for imbriquées qui affichent : une grille / un triangle
  function gridSummary(s) {
    if (s.kind !== 'For') return null;
    var st = blockBody(s.body);
    var inner = st.filter(function (x) { return x.kind === 'For'; });
    if (inner.length !== 1) return null;
    var isOut = function (x) { return x.kind === 'ExprStmt' && x.expr.kind === 'Call' && /^Console\.(Write|WriteLine|ResetColor)$/.test(bid(x.expr)) || (x.kind === 'ExprStmt' && x.expr.kind === 'Assign' && unparen(x.expr.target).kind === 'Member'); };
    if (!st.every(function (x) { return x === inner[0] || isOut(x); })) return null;
    var ib = blockBody(inner[0].body);
    if (!ib.length || !ib.every(function (x) { return isOut(x) || (x.kind === 'If' && !hasInput(x) && !find(x, function (k) { return k.kind === 'Assign' && unparen(k.target).kind !== 'Member'; })); })) return null;
    function count(f) {
      var fi = forInfo(f);
      if (!fi) return null;
      var a = cval(fi.start), b = cval(fi.lim);
      if (isNum(a) && isNum(b)) { var end = fi.op === '<' ? b - 1 : fi.op === '>' ? b + 1 : b; var n = Math.floor((end - a) / fi.step) + 1; return n > 0 ? String(n) : null; }
      if (fi.step === 1 && ((a === 0 && fi.op === '<') || (a === 1 && fi.op === '<='))) return C(srcOf(fi.lim));
      return null;
    }
    var ov = forVar(s), il = forInfo(inner[0]);
    var dep = ov && il && new RegExp('\\b' + ov + '\\b').test(srcOf(il.lim) + ' ' + srcOf(il.start));
    var n1 = count(s) || 'plusieurs', n2 = count(inner[0]) || 'plusieurs';
    if (dep) return 'affiche un motif en triangle de ' + n1 + ' lignes (boucles imbriquées : le nombre de colonnes dépend de ' + C(ov) + ')';
    return 'affiche une grille de ' + n1 + ' lignes × ' + n2 + ' colonnes (deux boucles imbriquées)';
  }
  function programKind() {
    var strs = [];
    visit(X.ast, function (m) { if (m.kind === 'Literal' && m.valueKind === 'string') strs.push(String(m.value)); });
    var all = (strs.join(' ') + ' ' + X.fnNames.join(' ') + ' ' + X.varList.map(function (v) { return v.name; }).join(' ')).toLowerCase();
    var ids = X.motifs.map(function (m) { return m.id; });
    if (ids.indexOf('mystere') >= 0) return 'un jeu du nombre mystère';
    if (/pierre/.test(all) && /ciseau/.test(all) && /feuille|papier/.test(all)) return 'un jeu de pierre-feuille-ciseaux (shifumi)';
    if (ids.indexOf('motCache') >= 0 || /pendu/.test(all)) return 'un jeu du pendu';
    if (/euromillion|euro million|loto/.test(all)) return 'un tirage de type Euromillions';
    if (/ticket|migros|caisse/.test(all) && ids.indexOf('accumulateur') >= 0) return 'un ticket de caisse';
    if (/grobert|lapin/.test(all)) return 'la promenade du lapin Grobert';
    return null;
  }
  function buildResume(top, fns) {
    var stmts = top.filter(function (s) { return s.kind !== 'LocalFunction'; });
    var named = fns.map(function (f) { return C(f.name); });
    var sents = [];
    if (!stmts.length) {
      if (!fns.length) return 'Ce code est vide : il n\'y a rien à exécuter.';
      sents.push('Ce code ne contient que ' + (fns.length > 1 ? 'des définitions de fonctions (' + joinList(named) + ')' : 'la définition de la fonction ' + named[0]) + ' : c\'est une petite <strong>bibliothèque de fonctions</strong>. Rien ne s\'exécute tant qu\'on ne les appelle pas depuis le programme.');
      fns.slice(0, 5).forEach(function (f) { var fi = X.fnInfo.get(f); sents.push(C(f.name) + ' : ' + (fi.descText || '').replace(/ Paramètres : .*$/, '').replace(/^(.)/, function (c) { return c.toLowerCase(); })); });
      if (fns.length > 5) sents.push('… et ' + plural(fns.length - 5, 'autre fonction', 'autres fonctions') + '.');
      return sents.map(sentence).join(' ');
    }
    var kind = programKind();
    var ph = topSummary(stmts, true);
    if (kind) sents.push('Ce programme est ' + B(kind) + '.');
    if (ph.length) {
      if (ph.length > 7) {
        var mid = ph.slice(2, -2).filter(function (p) { return /répète|parcourt|menu|redemande|demande|joue|tire|appelle|remplit|compare/.test(p); }).slice(0, 3);
        ph = ph.slice(0, 2).concat(mid).concat(ph.slice(-2));
      }
      var groups = [];
      for (var i = 0; i < ph.length; i += 3) groups.push(ph.slice(i, i + 3));
      groups.forEach(function (g, gi) {
        var last = gi === groups.length - 1;
        var start = gi === 0 ? (kind ? 'Il ' : 'Ce programme ') : last && groups.length > 1 ? 'Enfin, il ' : 'Ensuite, il ';
        sents.push(start + (g.length === 1 ? g[0] : g.slice(0, -1).join(', ') + ', puis ' + g[g.length - 1]));
      });
    } else if (!kind) sents.push('Ce programme ne contient aucune instruction qui affiche, demande ou répète quelque chose' + (find(X.ast, function (m) { return m.kind === 'Unsupported'; }) ? ' (certaines parties ne sont pas prises en charge : en M319, on reste en procédural, sans classes).' : ' : il prépare seulement quelques valeurs.'));
    var mots = uniq(X.motifs.filter(function (m) { return !/^(tirageTableau|remplissage|affichageTableau|imbriquees|parcours2d|parcoursTexte|retirage)$/.test(m.id); }).map(function (m) { return m.label.toLowerCase(); }));
    if (mots.length) sents.push('Motifs classiques utilisés : ' + mots.slice(0, 6).join(', ') + (mots.length > 6 ? '…' : '') + '.');
    if (fns.length) {
      var called = fns.filter(function (f) { return (X.calls[f.name] || []).length; });
      var list = fns.slice(0, 4).map(function (f) { var fi = X.fnInfo.get(f); var sh = fi.short && fi.short.replace(/<[^>]*>/g, '').length < 100 ? fi.short : ''; return C(f.name) + (sh ? ' (' + sh + ')' : ''); });
      sents.push('Il utilise ' + plural(fns.length, 'fonction') + ' : ' + joinList(list) + (fns.length > 4 ? '…' : '') + (called.length < fns.length ? ' — ' + plural(fns.length - called.length, 'fonction n\'est', 'fonctions ne sont') + ' jamais appelée' + (fns.length - called.length > 1 ? 's' : '') : '') + '.');
    }
    return sents.map(sentence).join(' ');
  }
  function joinSeq(ph, isLast) {
    if (ph.length === 1) return ph[0];
    var out = ph[0];
    for (var i = 1; i < ph.length; i++) {
      var w = i === ph.length - 1 && isLast ? ', et enfin ' : i === 1 ? ', puis ' : ', ensuite ';
      out += w + ph[i];
    }
    return out;
  }

  /* =========================================================
     Point d'entrée
     ========================================================= */
  CS.explain = function (ast, code) {
    var res = { resume: '', etapes: [], variables: [], fonctions: [], notions: [] };
    if (!ast) { res.resume = 'Le code n\'a pas pu être lu : corrige d\'abord les erreurs de syntaxe.'; return res; }
    var prev = X;
    X = {
      ast: ast, code: String(code || ''), lines: String(code || '').replace(/\r/g, '').split('\n'),
      etapes: [], notions: {}, motifs: [], motifKeys: {}, notes: new Map(), prevOf: new Map(), nextOf: new Map(), varMap: new Map(), varList: [],
      fnByName: {}, fnNames: [], fnInfo: new Map(), calls: {}, recursive: {}, validated: {}, ctl: [], curFn: null, curFnName: null, nextReads: false
    };
    X.loopOf = function () { return true; };
    try {
      var body = ast.body || [];
      var fns = [];
      visit(ast.body, function (m) { if (m.kind === 'LocalFunction') { fns.push(m); X.fnByName[m.name] = m; X.fnNames.push(m.name); } });
      // 1) pré-analyse
      fns.forEach(function (f) { try { X.fnInfo.set(f, analyzeFn(f)); } catch (e) { oops(e); X.fnInfo.set(f, { returns: [] }); } });
      try { scanStmts(body, { fn: null, loops: [], ifs: [], depthIf: [] }); } catch (e) { oops(e); /* ignore */ }
      // les fonctions de saisie appelées dans d'autres fonctions : 2e passe pour `input`
      fns.forEach(function (f) { var fi = X.fnInfo.get(f); if (fi && !fi.input) fi.input = !!find(f.body || f.exprBody, function (m) { var g = userFn(m); return g && g !== f && X.fnInfo.get(g) && X.fnInfo.get(g).input && /^(Get|Demander|Saisir|Lire|Ask)/i.test(g.name) && /^(Get|Demander|Saisir|Lire|Ask)/i.test(f.name); }); });
      classifyVars();
      visit(ast.body, function (m) {
        if (m.kind === 'Block' || m.kind === 'Program') { try { X.curFnName = null; detectSwaps(m.body || []); } catch (e) { oops(e); /* ignore */ } }
        if (m.kind === 'Switch') (m.sections || []).forEach(function (sec) { try { detectSwaps(sec.body || []); } catch (e) { oops(e); /* ignore */ } });
      });
      try { detectSwaps(body); } catch (e) { oops(e); /* ignore */ }
      // moyenne : division d'un accumulateur
      visit(ast.body, function (m) {
        if (m.kind === 'Binary' && m.op === '/') {
          var l = unparen(m.left);
          if (l && l.kind === 'Cast') l = unparen(l.expr);
          var v = varOf(l);
          if (v && /accumulateur/.test(v.role || '')) addMotif('moyenne', 'Calcul d\'une moyenne', m.line);
        }
      });
      // motifs de boucles (pour le résumé des fonctions et des variables)
      visit(ast.body, function (m) { if (isLoop(m)) { try { detectLoop(m).forEach(function (mt) { var fnn = null; fns.forEach(function (f) { if (f.line <= m.line && f.endLine >= m.endLine) fnn = f.name; }); var s0 = X.curFnName; X.curFnName = fnn; addMotif(mt.id, mt.label, m.line, mt); X.curFnName = s0; }); } catch (e) { oops(e); /* ignore */ } } });
      fns.forEach(function (f) { try { describeFn(f); } catch (e) { oops(e); var fi = X.fnInfo.get(f) || {}; fi.descText = fi.descText || 'Fonction ' + C(f.name) + '.'; X.fnInfo.set(f, fi); } });
      // 2) étapes
      X.curFnName = null;
      genStmts(body, 0);
      res.etapes = X.etapes.filter(function (e) { return e && e.html; });
      // 3) variables
      res.variables = X.varList.map(function (v) {
        var role = '';
        try { role = roleOf(v); } catch (e) { oops(e); role = tNoun(v.type); }
        if (v.fn && v.kind !== 'param') role += ' — dans la fonction ' + v.fn.name;
        return { name: v.name, type: v.type || '?', line: v.line || 0, role: role };
      }).sort(function (a, b) { return a.line - b.line; });
      // 4) fonctions
      res.fonctions = fns.map(function (f) {
        var fi = X.fnInfo.get(f) || {};
        var calls = uniq(X.calls[f.name] || []);
        var d = fi.descText || '';
        d += calls.length ? ' <em>Appelée ' + (calls.length === 1 ? 'ligne ' : 'lignes ') + calls.join(', ') + '.</em>' : ' <em>Elle n\'est appelée nulle part dans ce code.</em>';
        return { name: f.name, signature: fnSignature(f), line: f.nameLine || f.line, description: d, appels: calls };
      });
      // 5) résumé
      try { res.resume = buildResume(body, fns); } catch (e) { oops(e); res.resume = 'Ce programme contient ' + plural(body.length, 'instruction') + ' principale(s).'; }
      // 6) notions (dans l'ordre du site)
      res.notions = Object.keys(X.notions).sort(function (a, b) { return NOTION_IDX[a] - NOTION_IDX[b]; }).map(function (k) { var n = NOTIONS[NOTION_IDX[k]]; return { titre: n[1], lien: n[2] }; });
    } catch (err) { oops(err);
      if (!res.resume) res.resume = 'L\'explication automatique n\'a pas pu analyser tout le code.';
      res.etapes = (X.etapes || []).slice();
    } finally {
      X = prev;
    }
    return res;
  };
})();
