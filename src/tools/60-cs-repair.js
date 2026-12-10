/* =====================================================================
   60-cs-repair.js — « Réparer mon code » (M319)
   On lui donne un programme : il trouve
     1) les erreurs de COMPILATION (CSxxxx), les explique et applique la
        correction quand elle est sûre ;
     2) les plantages « OUT OF RANGE » (IndexOutOfRangeException,
        ArgumentOutOfRangeException) en EXÉCUTANT le programme avec des
        saisies d'exemple : ligne, valeur de l'index, taille du tableau ;
        il explique pourquoi, propose une correction, la ré-exécute pour
        vérifier qu'elle marche, et rend le code complet corrigé.
   Pas d'IA : l'analyseur (12), le catalogue d'erreurs (20), le moteur
   d'exécution (13/16) et le détecteur de pièges (30) du site.
   Moteur PUR (aucun accès au DOM) : testable dans Node.
   API :
     CS.repair(code, { inputs: ['3', 'n'] | null }) → Promise<Rapport>
     Rapport = { original, final, change, ok, compile: bool, etapes: [Etape],
                 restants: [Probleme], risques: [Probleme], scenarios: [...] }
   ===================================================================== */
(function () {
  'use strict';
  var G = typeof window !== 'undefined' ? window : globalThis;
  var CS = G.CS = G.CS || {};

  /* ---------------- petits outils ---------------- */
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function c(s) { return '<code>' + esc(String(s).replace(/\s+/g, ' ').trim()) + '</code>'; }
  function cases(n) { return n + ' case' + (n > 1 ? 's' : ''); }
  function plage(n) { return n > 0 ? 'index ' + c('0') + ' à ' + c(String(n - 1)) : 'aucun index valide : il est <strong>vide</strong>'; }

  // (ligne, colonne) 1-based → position dans le texte
  function offsets(code) {
    var starts = [0];
    for (var i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) starts.push(i + 1);
    return starts;
  }
  function pos(starts, line, col) { return (starts[line - 1] || 0) + col - 1; }
  function slice(code, n) {
    var st = offsets(code);
    return code.slice(pos(st, n.line, n.col), pos(st, n.endLine, n.endCol));
  }
  // edits = [{ line, col, endLine, endCol, text }] ; appliqués de la fin vers le début
  function applyEdits(code, edits) {
    var st = offsets(code);
    var list = edits.map(function (e) { return { a: pos(st, e.line, e.col), b: pos(st, e.endLine, e.endCol), t: e.text }; });
    list.sort(function (x, y) { return y.a - x.a; });
    for (var i = 1; i < list.length; i++) if (list[i].b > list[i - 1].a) return null; // chevauchement
    list.forEach(function (e) { code = code.slice(0, e.a) + e.t + code.slice(e.b); });
    return code;
  }
  function at(n, text) { return { line: n.line, col: n.col, endLine: n.endLine, endCol: n.endCol, text: text }; }
  function lineOf(code, l) { return code.split('\n')[l - 1] || ''; }

  /* ---------------- parcours de l'arbre ---------------- */
  var SKIP = { sym: 1, ref: 1, member: 1, typeRef: 1, scope: 1, decl: 1, fn: 1, type: 1, varType: 1, operandType: 1, parent: 1, constValue: 1 };
  function walk(root, fn) {
    var seen = typeof WeakSet !== 'undefined' ? new WeakSet() : null, stack = [];
    (function go(x) {
      if (!x || typeof x !== 'object') return;
      if (seen) { if (seen.has(x)) return; seen.add(x); }
      if (Array.isArray(x)) { x.forEach(go); return; }
      var isNode = typeof x.kind === 'string' && typeof x.line === 'number';
      if (isNode) fn(x, stack);
      if (isNode) stack.push(x);
      for (var k in x) if (!SKIP[k] && Object.prototype.hasOwnProperty.call(x, k)) { var v = x[k]; if (v && typeof v === 'object') go(v); }
      if (isNode) stack.pop();
    })(root);
  }
  function strip(e) { while (e && e.kind === 'Paren') e = e.expr; return e; }
  function nameOf(e) { e = strip(e); return e && e.kind === 'Name' ? e.name : null; }
  function constOf(e) {
    e = strip(e);
    if (!e) return null;
    if (e.kind === 'Literal' && typeof e.value === 'number') return e.value;
    if (e.kind === 'Unary' && e.op === '-' && strip(e.operand) && strip(e.operand).kind === 'Literal') return -strip(e.operand).value;
    return null;
  }
  function lenOf(e) { // tab.Length / liste.Count → nom de l'objet
    e = strip(e);
    if (e && e.kind === 'Member' && (e.name === 'Length' || e.name === 'Count')) return { obj: e.object, name: nameOf(e.object), prop: e.name };
    return null;
  }
  function isLoop(n) { return n && (n.kind === 'For' || n.kind === 'While' || n.kind === 'DoWhile'); }
  function conds(e) { var out = []; (function f(x) { x = strip(x); if (!x) return; if (x.kind === 'Binary' && x.op === '&&') { f(x.left); f(x.right); } else out.push(x); })(e); return out; }
  // la comparaison de la boucle qui limite la variable v : { b, op, bound, mirrored }
  function boundOf(loop, v) {
    var cs = conds(loop.cond);
    for (var i = 0; i < cs.length; i++) {
      var b = cs[i];
      if (b.kind !== 'Binary') continue;
      if ((b.op === '<' || b.op === '<=') && nameOf(b.left) === v) return { b: b, op: b.op, bound: b.right, mirrored: false };
      if ((b.op === '>' || b.op === '>=') && nameOf(b.right) === v) return { b: b, op: b.op === '>' ? '<' : '<=', bound: b.left, mirrored: true };
      if ((b.op === '>' || b.op === '>=') && nameOf(b.left) === v) return { b: b, op: b.op, bound: b.right, mirrored: false, down: true };
    }
    return null;
  }
  function forVar(loop) {
    if (loop.kind !== 'For' || !loop.init || loop.init.length !== 1) return null;
    var d = loop.init[0];
    if (d.kind === 'VarDecl' && d.declarators.length === 1) return { name: d.declarators[0].name, init: d.declarators[0].init };
    var a = strip(d);
    if (a && a.kind === 'Assign' && nameOf(a.target || a.left)) return { name: nameOf(a.target || a.left), init: a.value || a.right };
    return null;
  }
  function stepOf(loop, v) {
    var ups = loop.kind === 'For' ? loop.update || [] : [];
    for (var i = 0; i < ups.length; i++) {
      var u = strip(ups[i]);
      if ((u.kind === 'Postfix' || u.kind === 'Unary' || u.kind === 'Prefix') && nameOf(u.operand) === v) return { node: u, dir: u.op === '++' ? 1 : -1 };
    }
    return null;
  }
  // la boucle la plus proche (parmi les ancêtres) qui fait varier v
  function loopFor(anc, v) {
    for (var i = anc.length - 1; i >= 0; i--) {
      var L = anc[i];
      if (!isLoop(L)) continue;
      var fv = forVar(L);
      if ((fv && fv.name === v) || boundOf(L, v)) return L;
    }
    return null;
  }

  /* ---------------- exécution ---------------- */
  var AUTO = [
    { nom: 'valeurs normales', entrees: ['3', '5', '2', '4', '1', 'n', 'non', 'q', '0'] },
    { nom: 'zéros et réponses vides', entrees: ['0', '0', '0', '', 'n', 'non', 'q'] },
    { nom: 'valeurs limites', entrees: ['10', '-1', '99', 'n', 'non', 'q', '0'] }
  ];
  function runOnce(code, inputs, timeoutMs) {
    return new Promise(function (resolve) {
      var out = '', q = inputs.slice(), h = null, ended = false, starved = false, timer = null;
      function end(r) {
        if (ended) return; ended = true; if (timer) clearTimeout(timer);
        resolve({ status: r.status, exception: r.exception || null, out: out, starved: starved, timeout: r.status === 'stopped' && !starved });
      }
      function next() {
        if (!q.length) { starved = true; if (h) h.stop(); return new Promise(function () { }); }
        return Promise.resolve(q.shift());
      }
      var io = {
        write: function (t) { out += String(t); if (out.length > 20000 && h) h.stop(); },
        readLine: next,
        readKey: function () { return next().then(function (v) { v = String(v || ' '); return { keyChar: v.charAt(0), key: /[a-z]/i.test(v.charAt(0)) ? v.charAt(0).toUpperCase() : 'Enter' }; }); },
        clear: function () { }, beep: function () { }, setTitle: function () { }, setCursorPosition: function () { }
      };
      try { h = CS.run(code, io, { culture: 'fr-CH', seed: 319, sleepScale: 0 }); } catch (e) { return end({ status: 'internal' }); }
      timer = setTimeout(function () { if (h) h.stop(); }, timeoutMs || 2500);
      h.done.then(end, function () { end({ status: 'internal' }); });
    });
  }
  function isOOR(ex) { return ex && /IndexOutOfRangeException|ArgumentOutOfRangeException/.test(ex.type); }

  /* ---------------- trouver l'accès fautif ---------------- */
  function typeKind(t) {
    t = String(t || '');
    if (/\[,/.test(t)) return 'array2d';
    if (/\[\]$/.test(t)) return 'array';
    if (t === 'string') return 'string';
    if (/^List</.test(t)) return 'list';
    return null;
  }
  function knownLength(ast, name) {
    var n = null;
    walk(ast, function (x) {
      if (n != null || x.kind !== 'VarDecl') return;
      x.declarators.forEach(function (d) {
        if (d.name !== name || !d.init) return;
        var i = strip(d.init);
        if (i.kind === 'ArrayInit' && i.elements) n = i.elements.length;
        else if (i.kind === 'NewArray' && i.init && i.init.elements) n = i.init.elements.length;
        else if (i.kind === 'NewArray' && i.sizes && i.sizes.length === 1 && constOf(i.sizes[0]) != null) n = constOf(i.sizes[0]);
      });
    });
    return n;
  }
  function candidates(ast, ex) {
    var o = ex.oor, stmt = null, list = [];
    walk(ast, function (n, anc) { if (n.line === ex.line && n.col === ex.col && !stmt && /Decl|Expr|Statement|Return|If|For|While|Do|Switch|Assign|Call/.test(n.kind)) stmt = n; });
    var lo = ex.line, hi = stmt ? (isLoop(stmt) || stmt.kind === 'If' ? ex.line : stmt.endLine) : ex.line;
    walk(ast, function (n, anc) {
      if (n.line < lo || n.line > hi) return;
      if (o.method) {
        if (n.kind === 'Call' && n.callee && n.callee.kind === 'Member' && n.callee.name === o.method) list.push({ node: n, anc: anc.slice(), call: true });
        return;
      }
      if (n.kind !== 'Index') return;
      var k = typeKind(n.object && n.object.type);
      if (k && k !== o.kind) return;
      list.push({ node: n, anc: anc.slice() });
    });
    list.forEach(function (cd) {
      var s = 0, idx = cd.call ? (cd.node.args[0] && cd.node.args[0].expr) : cd.node.indices[o.dim || 0];
      cd.idx = idx;
      if (!idx) return;
      var over = o.index >= o.length, under = o.index < 0, e = strip(idx);
      if (constOf(e) === o.index) s += 6;
      if (over && lenOf(e)) s += 6;
      if (over && e.kind === 'Binary' && e.op === '+') s += 3;
      if (under && e.kind === 'Binary' && e.op === '-') s += 4;
      if (e.kind === 'Name') s += 1;
      var on = nameOf(cd.call ? cd.node.callee.object : cd.node.object), kl = on && o.kind === 'array' ? knownLength(ast, on) : null;
      if (kl != null) s += kl === o.length ? 4 : -20;   // la taille ne correspond pas : ce n'est pas ce tableau-là
      cd.score = s;
    });
    list.sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
    return { list: list, stmt: stmt };
  }

  /* ---------------- les règles de correction ----------------
     Chaque règle reçoit le contexte et renvoie null, ou
     { titre, pourquoi (html), comment (html), edits: [...] }       */
  var RULES = [];
  function rule(f) { RULES.push(f); }

  function lenTxt(X) { var k = X.o.kind; return X.arr + (k === 'list' ? '.Count' : k === 'array2d' ? '.GetLength(' + (X.o.dim || 0) + ')' : '.Length'); }

  // 1. i <= tab.Length → i < tab.Length (et départ à 1 au lieu de 0)
  rule(function egal(X) {
    var v = nameOf(X.idx); if (!v || X.o.index < X.o.length) return null;
    var L = loopFor(X.anc, v); if (!L) return null;
    var bd = boundOf(L, v); if (!bd || bd.op !== '<=' || bd.down) return null;
    var b = bd.b, edits = [{ line: b.opLine, col: b.opCol, endLine: b.opLine, endCol: b.opCol + 2, text: bd.mirrored ? '>' : '<' }];
    var fv = forVar(L), un = fv && constOf(fv.init) === 1 && lenOf(bd.bound);
    if (un) edits.push(at(strip(fv.init), '0'));
    return {
      titre: 'La boucle fait un tour de trop (' + c('<=') + ' au lieu de ' + c('<') + ')',
      pourquoi: 'Au dernier tour, ' + c(v) + ' vaut ' + c(X.o.index) + '. Or ' + c(X.arr) + ' a ' + cases(X.o.length) + ' : ' + plage(X.o.length) + '. Avec ' + c(slice(X.code, b)) + ', la boucle va jusqu\'à ' + c(slice(X.code, bd.bound)) + ' inclus, donc une case trop loin.' +
        (un ? ' En plus, elle commence à ' + c('1') + ' : la première case (' + c(X.arr + '[0]') + ') était oubliée.' : ''),
      comment: 'Remplacer ' + c('<=') + ' par ' + c('<') + (un ? ' et commencer à ' + c('0') : '') + ' : les index vont de ' + c('0') + ' à ' + c(slice(X.code, bd.bound) + ' - 1') + '.',
      lien: '#boucles-for-piege-length', edits: edits
    };
  });
  // 2. tab[i + 1] dans une boucle jusqu'à tab.Length
  rule(function plusK(X) {
    var e = strip(X.idx); if (!e || e.kind !== 'Binary' || e.op !== '+' || X.o.index < X.o.length) return null;
    var v = nameOf(e.left), k = constOf(e.right);
    if (!v) { v = nameOf(e.right); k = constOf(e.left); }
    if (!v || !(k > 0)) return null;
    var L = loopFor(X.anc, v); if (!L) return null;
    var bd = boundOf(L, v); if (!bd || bd.down || bd.mirrored) return null;
    var bt = slice(X.code, bd.bound);
    return {
      titre: c(slice(X.code, X.idx)) + ' dépasse au dernier tour',
      pourquoi: 'Au dernier tour, ' + c(v) + ' vaut ' + c(X.o.index - k) + ', donc ' + c(slice(X.code, X.idx)) + ' = ' + c(X.o.index) + '. Mais ' + c(X.arr) + ' a ' + cases(X.o.length) + ' (' + plage(X.o.length) + ') : la case ' + c(X.arr + '[' + X.o.index + ']') + ' n\'existe pas.',
      comment: 'Quand on regarde la case « d\'après », la boucle doit s\'arrêter ' + k + ' tour' + (k > 1 ? 's' : '') + ' plus tôt : ' + c(v + ' ' + bd.op + ' ' + bt + ' - ' + k) + '.',
      lien: '#tableaux-index-out-of-range', edits: [at(bd.bound, bt + ' - ' + k)]
    };
  });
  // 3. tab[i - 1] dans une boucle qui commence à 0
  rule(function moinsK(X) {
    var e = strip(X.idx); if (!e || e.kind !== 'Binary' || e.op !== '-' || X.o.index >= 0) return null;
    var v = nameOf(e.left), k = constOf(e.right); if (!v || !(k > 0)) return null;
    var L = loopFor(X.anc, v); if (!L) return null;
    var fv = forVar(L), st = stepOf(L, v);
    if (!fv || fv.name !== v || !st || st.dir !== 1 || constOf(fv.init) == null || constOf(fv.init) >= k) return null;
    return {
      titre: c(slice(X.code, X.idx)) + ' vaut ' + c(X.o.index) + ' au premier tour',
      pourquoi: 'Au premier tour, ' + c(v) + ' vaut ' + c(constOf(fv.init)) + ', donc ' + c(slice(X.code, X.idx)) + ' = ' + c(X.o.index) + '. Un index négatif n\'existe jamais : la première case est ' + c(X.arr + '[0]') + '.',
      comment: 'Quand on regarde la case « d\'avant », il faut commencer à ' + c(k) + ' : ' + c('int ' + v + ' = ' + k) + '.',
      lien: '#tableaux-index-out-of-range', edits: [at(strip(fv.init), String(k))]
    };
  });
  // 4. for (int i = tab.Length; …; i--)
  rule(function rebours(X) {
    var v = nameOf(X.idx); if (!v || X.o.index < X.o.length) return null;
    var L = loopFor(X.anc, v); if (!L) return null;
    var fv = forVar(L), st = stepOf(L, v);
    if (!fv || fv.name !== v || !st || st.dir !== -1 || !lenOf(fv.init)) return null;
    var it = slice(X.code, fv.init);
    return {
      titre: 'Le compte à rebours commence une case trop loin',
      pourquoi: 'Au premier tour, ' + c(v) + ' = ' + c(it) + ' = ' + c(X.o.index) + ', mais la dernière case de ' + c(X.arr) + ' est la n° ' + c(X.o.length - 1) + ' (' + plage(X.o.length) + ').',
      comment: 'Commencer à la dernière case : ' + c('int ' + v + ' = ' + it + ' - 1') + '.',
      lien: '#boucles-for-rebours', edits: [at(fv.init, it + ' - 1')]
    };
  });
  // 5. tab[tab.Length]
  rule(function indexLength(X) {
    var l = lenOf(X.idx); if (!l || X.o.index !== X.o.length) return null;
    var t = slice(X.code, X.idx);
    return {
      titre: c(X.arr + '[' + t + ']') + ' n\'existe jamais',
      pourquoi: c(t) + ' vaut ' + c(X.o.length) + ' : c\'est le <strong>nombre</strong> de cases. Comme on compte à partir de 0, les cases vont de ' + c('0') + ' à ' + c(X.o.length - 1) + '.',
      comment: 'La dernière case est ' + c(X.arr + '[' + t + ' - 1]') + '.',
      lien: '#tableaux-index-out-of-range', edits: [at(X.idx, t + ' - 1')]
    };
  });
  // 6. deux tableaux de tailles différentes dans la même boucle
  rule(function deuxTableaux(X) {
    var v = nameOf(X.idx); if (!v || X.o.index < X.o.length) return null;
    var L = loopFor(X.anc, v); if (!L) return null;
    var bd = boundOf(L, v); if (!bd || bd.op !== '<' || bd.down) return null;
    var l = lenOf(bd.bound); if (!l || !l.name || l.name === X.arr) return null;
    var other = l.name + '.' + l.prop, mine = lenTxt(X);
    return {
      titre: 'La boucle suit ' + c(l.name) + ' mais lit aussi ' + c(X.arr),
      pourquoi: 'La boucle va jusqu\'à ' + c(other) + ', mais ' + c(X.arr) + ' est plus petit : il a ' + cases(X.o.length) + ' (' + plage(X.o.length) + '). Quand ' + c(v) + ' arrive à ' + c(X.o.index) + ', ' + c(X.arr + '[' + v + ']') + ' n\'existe pas.',
      comment: 'S\'arrêter à la taille du <strong>plus petit</strong> des deux : ' + c(v + ' < Math.Min(' + other + ', ' + mine + ')') + '. (Ou vérifier que les deux tableaux ont la même taille.)',
      lien: '#tableaux-index-out-of-range', edits: [at(bd.bound, 'Math.Min(' + other + ', ' + mine + ')')]
    };
  });
  // 7. tableau 2D : GetLength(0) et GetLength(1) inversés
  rule(function getLength(X) {
    if (X.o.kind !== 'array2d' || X.call) return null;
    var edits = [], expl = [];
    X.node.indices.forEach(function (ix, d) {
      var v = nameOf(ix); if (!v) return;
      var L = loopFor(X.anc, v); if (!L) return;
      var bd = boundOf(L, v); if (!bd) return;
      var b = strip(bd.bound);
      if (!b || b.kind !== 'Call' || !b.callee || b.callee.name !== 'GetLength' || !b.args[0]) return;
      var k = constOf(b.args[0].expr);
      if (k == null || k === d) return;
      edits.push(at(strip(b.args[0].expr), String(d)));
      expl.push(c(v) + ' est utilisé en position ' + (d + 1) + ' (' + (d === 0 ? 'lignes' : 'colonnes') + ') : sa boucle doit aller jusqu\'à ' + c(X.arr + '.GetLength(' + d + ')') + ', pas ' + c('GetLength(' + k + ')'));
    });
    if (!edits.length) return null;
    return {
      titre: c('GetLength(0)') + ' et ' + c('GetLength(1)') + ' sont inversés',
      pourquoi: 'Pour un ' + c('[lignes, colonnes]') + ', ' + c('GetLength(0)') + ' = nombre de lignes et ' + c('GetLength(1)') + ' = nombre de colonnes. La dimension ' + ((X.o.dim || 0) + 1) + ' de ' + c(X.arr) + ' n\'a que ' + cases(X.o.length) + ', mais l\'index est arrivé à ' + c(X.o.index) + '.',
      comment: expl.join(' ; ') + '.',
      lien: '#tableaux-2d-getlength', edits: edits
    };
  });
  // 8. index constant trop grand : tab[5] sur 5 cases
  rule(function constant(X) {
    var k = constOf(X.idx); if (k == null || k < X.o.length || X.o.length === 0) return null;
    if (k === X.o.length) return {
      titre: c(X.arr + '[' + k + ']') + ' : la case n° ' + k + ' n\'existe pas',
      pourquoi: c(X.arr) + ' a ' + cases(X.o.length) + ' : ' + plage(X.o.length) + '. On compte à partir de 0, donc la ' + k + '<sup>e</sup> case est ' + c(X.arr + '[' + (k - 1) + ']') + '.',
      comment: 'Pour la dernière case (la ' + k + '<sup>e</sup>) : ' + c(X.arr + '[' + (k - 1) + ']') + '. Si tu as vraiment besoin d\'une case de plus, crée un tableau plus grand.',
      lien: '#tableaux-index', edits: [at(strip(X.idx), String(k - 1))]
    };
    return null;
  });
  // 9. RemoveAt dans une boucle qui avance
  rule(function removeAt(X) {
    if (X.o.method !== 'RemoveAt') return null;
    var v = nameOf(X.idx); if (!v) return null;
    var L = loopFor(X.anc, v); if (!L) return null;
    var fv = forVar(L), st = stepOf(L, v), bd = boundOf(L, v);
    if (!fv || fv.name !== v || !st || st.dir !== 1 || !bd || bd.down || bd.mirrored) return null;
    var debut = slice(X.code, fv.init), fin = slice(X.code, bd.bound), kb = constOf(bd.bound), last = bd.op === '<' ? (kb != null ? String(kb - 1) : fin + ' - 1') : fin;
    return {
      titre: c('RemoveAt') + ' dans une boucle qui avance',
      pourquoi: 'Chaque ' + c('RemoveAt') + ' <strong>décale</strong> les éléments suivants d\'une place et la liste rétrécit. Au tour où ' + c(v) + ' vaut ' + c(X.o.index) + ', ' + c(X.arr) + ' n\'a plus que ' + cases(X.o.length) + ' (' + plage(X.o.length) + ').',
      comment: 'Supprimer en partant de la <strong>fin</strong> : les éléments pas encore traités ne bougent plus.',
      lien: '#listes-remove',
      edits: [at(fv.init, last), at(bd.b, v + ' >= ' + debut), at(st.node, v + '--')]
    };
  });
  // 10. Substring trop long
  rule(function substring(X) {
    if (X.o.method !== 'Substring' || !X.call) return null;
    var a = X.node.args, s = slice(X.code, X.node.callee.object), st = slice(X.code, a[0].expr);
    if (a.length === 2 && X.o.index >= 0 && X.o.index <= X.o.length && X.o.count > 0) {
      var ln = slice(X.code, a[1].expr);
      return {
        titre: c(s + '.Substring(' + st + ', ' + ln + ')') + ' sort du texte',
        pourquoi: 'Le texte ' + c(s) + ' ne fait que ' + X.o.length + ' caractère' + (X.o.length > 1 ? 's' : '') + ' : à partir de la position ' + X.o.index + ', il en reste ' + (X.o.length - X.o.index) + ', mais on en demande ' + X.o.count + '.',
        comment: 'Ne jamais prendre plus que ce qui reste : ' + c('Math.Min(' + ln + ', ' + s + '.Length - ' + st + ')') + '.',
        lien: '#string-methodes-substring', edits: [at(a[1].expr, 'Math.Min(' + ln + ', ' + s + '.Length - ' + st + ')')]
      };
    }
    return null;
  });
  // 11. dernier recours : entourer l'instruction d'un if qui vérifie l'index
  rule(function garde(X) {
    if (X.call || !X.stmt || X.o.kind === 'array2d') return null;
    var st = X.stmt;
    if (/Decl/.test(st.kind) || isLoop(st) || st.kind === 'If' || st.kind === 'Return') return null;
    var ix = slice(X.code, X.idx), cond, sinon;
    if (X.o.length === 0 && constOf(X.idx) === 0) { cond = lenTxt(X) + ' > 0'; sinon = X.o.kind === 'list' ? 'La liste est vide.' : 'Le tableau est vide.'; }
    else if (nameOf(X.idx) && !loopFor(X.anc, nameOf(X.idx))) { cond = ix + ' >= 0 && ' + ix + ' < ' + lenTxt(X); sinon = 'Numéro invalide.'; }
    else return null;
    var lines = X.code.split('\n'), first = lines[st.line - 1], indent = /^\s*/.exec(first)[0];
    var body = X.code.split('\n').slice(st.line - 1, st.endLine).map(function (l) { return '    ' + l; }).join('\n');
    var txt = indent + 'if (' + cond + ')\n' + indent + '{\n' + body + '\n' + indent + '}\n' + indent + 'else\n' + indent + '{\n' + indent + '    Console.WriteLine("' + sinon + '");\n' + indent + '}';
    return {
      titre: X.o.length === 0 ? c(X.arr) + ' est vide' : 'L\'index ' + c(ix) + ' n\'est jamais vérifié',
      pourquoi: X.o.length === 0 ? c(X.arr) + ' ne contient <strong>aucun</strong> élément quand on lit ' + c(X.arr + '[' + ix + ']') + ' : même la case 0 n\'existe pas.'
        : c(ix) + ' valait ' + c(X.o.index) + ' (par exemple un nombre tapé par l\'utilisateur), mais ' + c(X.arr) + ' a ' + cases(X.o.length) + ' (' + plage(X.o.length) + '). Vérifier que c\'est un nombre (TryParse) ne suffit pas : il faut aussi vérifier qu\'il est dans la bonne plage.',
      comment: 'Vérifier avant d\'utiliser l\'index : ' + c('if (' + cond + ')') + '.',
      lien: '#tableaux-index-out-of-range',
      edits: [{ line: st.line, col: 1, endLine: st.endLine, endCol: (lines[st.endLine - 1] || '').length + 1, text: txt }]
    };
  });

  // explication quand aucune règle ne sait corriger
  function generic(X) {
    var o = X.o, ix = X.idx ? slice(X.code, X.idx) : '?';
    var quoi = o.method ? c(o.method) : c(X.arr + '[' + ix + ']');
    return 'Ligne ' + X.ex.line + ' : ' + quoi + ' avec l\'index ' + c(o.index) + ', alors que ' + c(X.arr || 'la collection') + ' a ' + cases(o.length) + ' (' + plage(o.length) + '). ' +
      (o.index < 0 ? 'Un index n\'est jamais négatif.' : 'Le plus grand index possible est ' + c(o.length - 1) + '.') +
      ' Cherche d\'où vient la valeur ' + c(o.index) + ' (boucle, calcul, saisie) et ajoute la vérification qui manque.';
  }

  /* ---------------- autres plantages (explication seulement) ---------------- */
  var AUTRES = {
    FormatException: ['La conversion d\'un texte en nombre a échoué', 'L\'utilisateur a tapé autre chose qu\'un nombre (ou rien) et ' + c('int.Parse') + ' / ' + c('Convert.ToInt32') + ' plante.', 'Utilise ' + c('int.TryParse') + ' dans un ' + c('while') + ' pour redemander.', '#conversions-tryparse-while'],
    DivideByZeroException: ['Division par zéro', 'Une division entière par 0 est impossible.', 'Vérifie le diviseur avant : ' + c('if (diviseur != 0)') + '.', '#operateurs-division-entiere'],
    NullReferenceException: ['Variable vide (null)', 'On utilise une variable qui ne contient rien (' + c('null') + ').', 'Initialise-la, ou utilise ' + c('Console.ReadLine() ?? ""') + '.', '#erreurs'],
    InvalidOperationException: ['Opération impossible', 'Souvent : modifier une liste pendant un ' + c('foreach') + ', ou ' + c('Max()') + ' sur une liste vide.', 'Utilise une boucle ' + c('for') + ' (en partant de la fin pour supprimer).', '#boucles-avance-foreach-limites'],
    OverflowException: ['Nombre trop grand', 'Le nombre dépasse ce que le type peut contenir.', 'Utilise ' + c('long') + ' ou vérifie la saisie.', '#operateurs-debordement'],
    StackOverflowException: ['Fonction qui s\'appelle sans fin', 'Une fonction s\'appelle elle-même sans condition d\'arrêt.', 'Ajoute un cas où elle ne se rappelle pas.', '#fonctions-erreurs']
  };

  /* ---------------- risques signalés par le détecteur de pièges ---------------- */
  var OOR_LINT = { L003: 1, L004: 1, L010: 1, L022: 1, L031: 1, L032: 1, L034: 1 };
  function risques(code) {
    try {
      var a = CS.analyze(code);
      if (!a.ast || a.diagnostics.some(function (d) { return d.severity === 'error'; })) return [];
      return (CS.lint(a.ast, code, a.diagnostics) || []).filter(function (x) { return x && OOR_LINT[x.code]; }).map(function (x) {
        return { code: x.code, ligne: x.line, titre: x.message, explication: x.explication, correction: x.correction, exemple: x.exemple || null, lien: x.lien || null };
      });
    } catch (e) { return []; }
  }

  // retire « Ta ligne N : … Corrigée : … » (déjà montré dans le bloc Avant / Après)
  function sansLignes(h) {
    return String(h).replace(/<p>\s*Ta ligne[^<]*<\/p>\s*<pre class="mini">[\s\S]*?<\/pre>/g, '').replace(/<p>\s*Corrigée[^<]*<\/p>\s*<pre class="mini">[\s\S]*?<\/pre>/g, '').replace(/\s*:\s*<\/p>\s*$/, '.</p>').trim();
  }
  /* ---------------- phase 1 : compilation ---------------- */
  function errorsOf(code) { var a = CS.analyze(code); return { a: a, errs: a.diagnostics.filter(function (d) { return d.severity === 'error'; }) }; }
  function compilePhase(code, etapes) {
    for (var k = 0; k < 25; k++) {
      var r = errorsOf(code);
      if (!r.errs.length) return { code: code, restants: [] };
      var done = false;
      for (var i = 0; i < r.errs.length && !done; i++) {
        var d = r.errs[i], e = null;
        try { e = CS.explainDiagnostic(d, code); } catch (x) { e = null; }
        var f = e && e.correctionAuto;
        if (!f) continue;
        var ls = code.split('\n');
        if (ls[f.line - 1] !== f.avant) continue;
        ls[f.line - 1] = f.apres;
        var nc = ls.join('\n'), r2 = errorsOf(nc);
        if (r2.errs.length >= r.errs.length && !(r2.errs[0] && (r2.errs[0].line !== d.line || r2.errs[0].code !== d.code))) continue;
        etapes.push({ phase: 'compilation', code: d.code, ligne: f.line, titre: e.titre, message: d.message, pourquoi: e.explication || '', comment: sansLignes(e.correction || ''), lien: e.lien || null, avant: f.avant, apres: f.apres, verifie: true });
        code = nc; done = true;
      }
      if (!done) {
        return {
          code: code, restants: r.errs.slice(0, 6).map(function (d) {
            var e = null; try { e = CS.explainDiagnostic(d, code); } catch (x) { e = null; }
            return { phase: 'compilation', code: d.code, ligne: d.line, titre: (e && e.titre) || d.message, message: d.message, explication: (e && e.explication) || '', correction: (e && e.correction) || '', exemple: (e && e.exemple) || null, lien: (e && e.lien) || null, texte: lineOf(code, d.line) };
          })
        };
      }
    }
    return { code: code, restants: [{ phase: 'compilation', titre: 'Trop d\'erreurs', explication: 'Corrige d\'abord les premières erreurs, puis relance.', ligne: 1 }] };
  }

  /* ---------------- phase 2 : exécution ---------------- */
  function diagnose(code, ex) {
    var a = CS.analyze(code);
    if (!a.ast || !ex.oor) return null;
    var cd = candidates(a.ast, ex), first = null;
    for (var j = 0; j < cd.list.length; j++) {
      var best = cd.list[j];
      if (!best.idx || (best.score || 0) < -5) continue;
      var X = { code: code, ex: ex, o: ex.oor, stmt: cd.stmt, node: best.node, idx: best.idx, anc: best.anc, call: best.call, arr: slice(code, best.call ? best.node.callee.object : best.node.object) };
      if (!first) first = X;
      for (var i = 0; i < RULES.length; i++) {
        var f = null;
        try { f = RULES[i](X); } catch (e) { f = null; }
        if (f) { f.regle = RULES[i].name; return { X: X, fix: f }; }
      }
    }
    return { X: first || { code: code, ex: ex, o: ex.oor, arr: '', anc: [] }, fix: null };
  }
  function sameCrash(a, b) { return a && b && a.type === b.type && a.line === b.line && JSON.stringify(a.oor) === JSON.stringify(b.oor); }
  function changedLines(a, b) {
    var A = a.split('\n'), B = b.split('\n'), out = [];
    B.forEach(function (l, i) { if (A.indexOf(l) < 0) out.push(i + 1); });
    return out;
  }

  CS.repair = function (code, options) {
    options = options || {};
    var original = String(code || '').replace(/\r\n?/g, '\n'), etapes = [], restants = [];
    var scen = options.inputs && options.inputs.length ? [{ nom: 'tes saisies', entrees: options.inputs.slice() }] : AUTO;
    var tmo = options.timeoutMs || 2500;
    var cp = compilePhase(original, etapes);
    var cur = cp.code;
    if (cp.restants.length) {
      return Promise.resolve({ original: original, final: cur, change: cur !== original, lignesModifiees: changedLines(original, cur), compile: false, ok: false, etapes: etapes, restants: cp.restants, risques: [], scenarios: [] });
    }
    var scenarios = [];
    function runAll(i) {
      if (i >= scen.length) return Promise.resolve(null);
      return runOnce(cur, scen[i].entrees, tmo).then(function (r) {
        scenarios[i] = { nom: scen[i].nom, entrees: scen[i].entrees, statut: r.status, plantage: r.exception, sortie: r.out.slice(0, 3000) };
        if (r.status === 'exception') return { r: r, s: scen[i] };
        return runAll(i + 1);
      });
    }
    var tours = 0;
    function loop() {
      scenarios = [];
      return runAll(0).then(function (crash) {
        if (!crash) return null;
        var ex = crash.r.exception;
        if (!isOOR(ex)) {
          var k = ex.type.replace(/^.*\./, ''), A = AUTRES[k];
          restants.push({ phase: 'execution', code: k, ligne: ex.line, titre: A ? A[0] : k, explication: (A ? A[1] : ex.message) + ' (avec les saisies « ' + crash.s.nom + ' »)', correction: A ? A[2] : '', lien: A ? A[3] : null, texte: lineOf(cur, ex.line), horsSujet: true });
          return null;
        }
        var dg = diagnose(cur, ex);
        var valeurs = 'Index : ' + c(ex.oor.index) + (ex.oor.method === 'Substring' ? ', longueur demandée : ' + c(ex.oor.count) : '') + ' — taille : ' + c(ex.oor.length) + (dg && dg.X.arr ? ' (' + c(dg.X.arr) + ')' : '');
        if (!dg || !dg.fix || ++tours > 8) {
          restants.push({ phase: 'execution', code: ex.type.replace(/^.*\./, ''), ligne: ex.line, titre: 'Plantage « out of range » ligne ' + ex.line, explication: dg ? generic(dg.X) : 'Le programme sort d\'un tableau, d\'une liste ou d\'un texte.', valeurs: valeurs, correction: '', lien: '#tableaux-index-out-of-range', texte: lineOf(cur, ex.line) });
          return null;
        }
        var nc = applyEdits(cur, dg.fix.edits);
        if (!nc || errorsOf(nc).errs.length) {
          restants.push({ phase: 'execution', code: ex.type.replace(/^.*\./, ''), ligne: ex.line, titre: dg.fix.titre, explication: dg.fix.pourquoi, valeurs: valeurs, correction: dg.fix.comment, lien: dg.fix.lien, texte: lineOf(cur, ex.line) });
          return null;
        }
        return runOnce(nc, crash.s.entrees, tmo).then(function (r2) {
          var again = r2.status === 'exception' && sameCrash(r2.exception, ex);
          if (again) {
            restants.push({ phase: 'execution', code: ex.type.replace(/^.*\./, ''), ligne: ex.line, titre: dg.fix.titre, explication: dg.fix.pourquoi, valeurs: valeurs, correction: dg.fix.comment, lien: dg.fix.lien, texte: lineOf(cur, ex.line) });
            return null;
          }
          var av = cur.split('\n'), ap = nc.split('\n'), l0 = ex.line;
          var s = Math.min.apply(null, dg.fix.edits.map(function (e) { return e.line; })), e2 = Math.max.apply(null, dg.fix.edits.map(function (e) { return e.endLine; }));
          var delta = ap.length - av.length, lignes = [];
          for (var n = s; n <= e2 + delta; n++) lignes.push(n);
          etapes.push({
            phase: 'execution', code: ex.type.replace(/^.*\./, ''), ligne: l0, titre: dg.fix.titre, message: ex.message, valeurs: valeurs, scenario: crash.s.nom,
            pourquoi: dg.fix.pourquoi, comment: dg.fix.comment, lien: dg.fix.lien, regle: dg.fix.regle,
            avant: av.slice(s - 1, e2).join('\n'), apres: ap.slice(s - 1, e2 + delta).join('\n'), debut: s,
            lignes: lignes, verifie: true
          });
          cur = nc;
          return loop();
        });
      });
    }
    return loop().then(function () {
      var ok = !restants.length;
      return { original: original, final: cur, change: cur !== original, lignesModifiees: changedLines(original, cur), compile: true, ok: ok, etapes: etapes, restants: restants, risques: risques(cur), scenarios: scenarios };
    });
  };
  CS.repairRules = RULES.map(function (f) { return f.name; });
})();
