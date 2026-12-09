// =====================================================================
//  Moteur C# du site — détecteur de pièges (lint)
//  CS.lint(ast, code, diagnostics) → LintItem[]
//  Trouve les ERREURS DE LOGIQUE et MAUVAISES PRATIQUES que le compilateur
//  laisse passer (=+, <= Length, Next(1, 6), ToUpper() ignoré, boucle infinie…).
//  JavaScript pur (ES2017), aucun accès au DOM, 100 % hors-ligne.
//  LintItem = { severity: 'warning'|'info', code: 'L001'…, message, line, col, endLine, endCol,
//               explication (html), correction (html), exemple: {faux, juste}|null, lien: '#id'|null, params }
//  Principe : mieux vaut rater un cas que d'accuser à tort.
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};

  // ------------------------------------------------------------------
  //  Petits outils
  // ------------------------------------------------------------------
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function c(s) { return '<code>' + esc(s) + '</code>'; }
  function shorten(s, n) { s = String(s); n = n || 70; return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function isObj(x) { return x && typeof x === 'object'; }
  function strip(e) { while (e && e.kind === 'Paren') e = e.expr; return e; }
  function before(a, b) { return a.line < b.line || (a.line === b.line && a.col < b.col); }
  function inside(n, outer) {
    if (!n || !outer) return false;
    var s = n.line > outer.line || (n.line === outer.line && n.col >= outer.col);
    var e = n.line < outer.endLine || (n.line === outer.endLine && n.col < outer.endCol);
    return s && e;
  }
  var INT_T = { 'int': 1, 'long': 1, 'short': 1, 'byte': 1, 'sbyte': 1, 'uint': 1, 'ulong': 1, 'ushort': 1 };
  var REAL_T = { 'double': 1, 'float': 1, 'decimal': 1 };
  function isInt(t) { return !!INT_T[t]; }
  function isReal(t) { return !!REAL_T[t]; }
  function isLoop(n) { return n && (n.kind === 'While' || n.kind === 'DoWhile' || n.kind === 'For' || n.kind === 'Foreach'); }
  function plur(n, a, b) { return n + ' ' + (n > 1 ? b : a); }
  function listLines(arr) {
    var u = [];
    arr.forEach(function (l) { if (u.indexOf(l) < 0) u.push(l); });
    u.sort(function (a, b) { return a - b; });
    if (u.length > 6) return u.slice(0, 6).join(', ') + '…';
    return u.join(', ');
  }

  // nom « builtin » ou fonction d'un appel
  function callName(e) {
    e = strip(e);
    if (!e || e.kind !== 'Call' || !e.target) return null;
    if (e.target.kind === 'builtin') return e.target.name;
    if (e.target.kind === 'function') return 'fn:' + (e.target.name || (e.target.decl && e.target.decl.name));
    return null;
  }
  function calleeObject(e) { e = strip(e); return e && e.kind === 'Call' && e.callee && e.callee.kind === 'Member' ? e.callee.object : null; }
  function symOf(e) { e = strip(e); return e && e.kind === 'Name' && e.sym && e.sym.kind !== 'function' ? e.sym : null; }
  // variable « de base » d'une cible : x, x[i], x.y, x[i][j]
  function baseSym(e) {
    e = strip(e);
    while (e && (e.kind === 'Index' || e.kind === 'Member')) e = strip(e.object);
    return symOf(e);
  }
  function constOf(e) {
    e = strip(e);
    if (!e) return undefined;
    if (e.constValue !== undefined) return e.constValue;
    if (e.kind === 'Literal') return e.value;
    if (e.kind === 'Unary' && e.op === '-') { var v = constOf(e.operand); return typeof v === 'number' ? -v : undefined; }
    return undefined;
  }
  function isNumLit(e) { var v = constOf(e); return typeof v === 'number'; }
  function isReadLine(e) {
    e = strip(e);
    if (!e) return false;
    if (callName(e) === 'Console.ReadLine') return true;
    if (e.kind === 'Binary' && e.op === '??') return isReadLine(e.left);
    if (e.kind === 'Postfix' && e.op === '!') return isReadLine(e.operand);
    if (e.kind === 'Call' && /^string\.(Trim|TrimStart|TrimEnd)$/.test(callName(e) || '')) return isReadLine(calleeObject(e));
    return false;
  }
  function isCaseNormalized(e) {
    e = strip(e);
    if (!e) return false;
    if (e.kind === 'Call' && /^string\.(ToLower|ToUpper|ToLowerInvariant|ToUpperInvariant)$/.test(callName(e) || '')) return true;
    if (e.kind === 'Call' && /^string\.(Trim|TrimStart|TrimEnd)$/.test(callName(e) || '')) return isCaseNormalized(calleeObject(e));
    if (e.kind === 'Binary' && e.op === '??') return isCaseNormalized(e.left);
    return false;
  }

  // ------------------------------------------------------------------
  //  Parcours générique de l'AST
  // ------------------------------------------------------------------
  // ref / target / member / decl pointent vers d'autres nœuds (déclarations) : on ne les suit pas
  var SKIP_KEYS = { parent: 1, functions: 1, comments: 1, typeRef: 1, returnType: 1, elemType: 1, usings: 1, ref: 1, target: 1, member: 1, decl: 1, sym: 1 };
  function children(n) {
    var out = [];
    for (var k in n) {
      if (SKIP_KEYS[k]) continue;
      var v = n[k];
      if (!isObj(v)) continue;
      if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) if (isObj(v[i])) out.push(v[i]); }
      else out.push(v);
    }
    return out;
  }
  // visite (n, parent) ; si cb renvoie false, on ne descend pas
  function walk(n, cb, parent) {
    if (!isObj(n)) return;
    if (cb(n, parent) === false) return;
    var ch = children(n);
    for (var i = 0; i < ch.length; i++) walk(ch[i], cb, n);
  }
  function find(n, pred, skipFn) {
    var res = [];
    walk(n, function (x) {
      if (skipFn && x !== n && x.kind === 'LocalFunction') return false;
      if (pred(x)) res.push(x);
    });
    return res;
  }
  function some(n, pred, skipFn) {
    var found = false;
    walk(n, function (x) {
      if (found) return false;
      if (skipFn && x !== n && x.kind === 'LocalFunction') return false;
      if (pred(x)) { found = true; return false; }
    });
    return found;
  }

  // ------------------------------------------------------------------
  //  Contexte : parents, lectures/écritures des variables, fonctions
  // ------------------------------------------------------------------
  function buildCtx(ast, code, diags) {
    var ctx = {
      ast: ast, code: code, lines: code.split('\n'), diags: diags, items: [],
      parent: new Map(), names: [], writes: new Map(), reads: new Map(), fnInfo: new Map(), fns: [], flagged: new Set()
    };
    // parents + noms
    walk(ast, function (n, p) {
      if (p) ctx.parent.set(n, p);
      if (n.kind === 'LocalFunction') ctx.fns.push(n);
    });
    ctx.lineStarts = [0];
    for (var i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) ctx.lineStarts.push(i + 1);

    function addW(sym, w) { if (!sym) return; if (!ctx.writes.has(sym)) ctx.writes.set(sym, []); ctx.writes.get(sym).push(w); }
    function addR(sym, r) { if (!sym) return; if (!ctx.reads.has(sym)) ctx.reads.set(sym, []); ctx.reads.get(sym).push(r); }
    var targetNames = new Map(); // Name → 'assign'|'compound'|'incdec'|'out'|'ref'
    walk(ast, function (n) {
      if (n.kind === 'VarDecl') {
        n.declarators.forEach(function (d) { if (d.sym) addW(d.sym, { kind: 'init', value: d.init || null, node: d, decl: n }); });
      } else if (n.kind === 'Assign') {
        var t = strip(n.target);
        var tg = t && t.kind === 'Tuple' ? t.elements : [t];
        tg.forEach(function (x, idx) {
          x = strip(x);
          var s = symOf(x);
          var val = (t.kind === 'Tuple') ? (strip(n.value) && strip(n.value).kind === 'Tuple' ? strip(n.value).elements[idx] : null) : n.value;
          if (s) { addW(s, { kind: n.op === '=' ? 'assign' : 'compound', value: val, node: n, op: n.op }); targetNames.set(x, n.op === '=' ? 'assign' : 'compound'); }
          else { var b = baseSym(x); if (b) addW(b, { kind: 'element', value: val, node: n }); }
        });
      } else if (n.kind === 'Postfix' || (n.kind === 'Unary' && (n.op === '++' || n.op === '--'))) {
        var s2 = symOf(n.operand);
        if (s2) { addW(s2, { kind: 'incdec', node: n, op: n.op }); targetNames.set(strip(n.operand), 'incdec'); }
        else { var b2 = baseSym(n.operand); if (b2) addW(b2, { kind: 'element', node: n }); }
      } else if (n.kind === 'Call') {
        n.args.forEach(function (a) {
          if (a.outDecl && a.outDecl.sym) addW(a.outDecl.sym, { kind: 'out', node: n, call: n });
          else if (a.modifier === 'out' || a.modifier === 'ref') {
            var s3 = symOf(a.expr);
            if (s3) { addW(s3, { kind: a.modifier, node: n, call: n }); targetNames.set(strip(a.expr), a.modifier); }
            else { var b3 = baseSym(a.expr); if (b3) addW(b3, { kind: 'element', node: n }); }
          }
        });
      } else if (n.kind === 'Deconstruct') {
        n.targets.forEach(function (tg2) {
          if (tg2.sym) addW(tg2.sym, { kind: 'decon', node: n });
          else if (tg2.expr) { var s4 = symOf(tg2.expr); if (s4) { addW(s4, { kind: 'decon', node: n }); targetNames.set(strip(tg2.expr), 'decon'); } else { var b4 = baseSym(tg2.expr); if (b4) addW(b4, { kind: 'element', node: n }); } }
        });
      } else if (n.kind === 'Foreach' && n.sym) {
        addW(n.sym, { kind: 'foreach', node: n });
      }
    });
    walk(ast, function (n) {
      if (n.kind === 'Name' && n.sym && n.sym.kind !== 'function') {
        var tk = targetNames.get(n);
        if (tk === 'assign' || tk === 'out' || tk === 'decon') return;
        addR(n.sym, { node: n, compound: tk === 'compound' || tk === 'incdec' || tk === 'ref' });
      }
    });
    ctx.targetKind = targetNames;

    // fonctions locales : variables extérieures modifiées, sortie (Environment.Exit), appels
    ctx.fns.forEach(function (f) {
      var info = { writes: new Set(), calls: new Set(), exit: false, readsInput: false };
      walk(f.body || f.exprBody, function (n) {
        if (n.kind === 'LocalFunction') return false;
        var cn = callName(n);
        if (cn === 'Environment.Exit') info.exit = true;
        if (cn === 'Console.ReadLine' || cn === 'Console.ReadKey') info.readsInput = true;
        if (n.kind === 'Call' && n.target && n.target.kind === 'function' && n.target.decl) info.calls.add(n.target.decl);
      });
      ctx.fnInfo.set(f, info);
    });
    // écritures directes (variables non déclarées dans la fonction)
    ctx.writes.forEach(function (list, sym) {
      list.forEach(function (w) {
        var f = enclosingFn(ctx, w.node);
        while (f) {
          if (sym.fn !== f.ctx && !inside({ line: sym.line, col: sym.col }, f)) { var inf = ctx.fnInfo.get(f); if (inf) inf.writes.add(sym); }
          f = enclosingFn(ctx, f);
        }
      });
    });
    // fermeture transitive
    var changed = true, guard = 0;
    while (changed && guard++ < 50) {
      changed = false;
      ctx.fns.forEach(function (f) {
        var inf = ctx.fnInfo.get(f);
        inf.calls.forEach(function (g) {
          var gi = ctx.fnInfo.get(g);
          if (!gi) return;
          if (gi.exit && !inf.exit) { inf.exit = true; changed = true; }
          if (gi.readsInput && !inf.readsInput) { inf.readsInput = true; changed = true; }
          gi.writes.forEach(function (s) { if (!inf.writes.has(s)) { inf.writes.add(s); changed = true; } });
        });
      });
    }
    return ctx;
  }
  function enclosingFn(ctx, n) {
    var p = ctx.parent.get(n);
    while (p) { if (p.kind === 'LocalFunction') return p; p = ctx.parent.get(p); }
    return null;
  }
  function ancestors(ctx, n) { var out = [], p = ctx.parent.get(n); while (p) { out.push(p); p = ctx.parent.get(p); } return out; }
  function enclosingLoop(ctx, n) {
    var p = ctx.parent.get(n);
    while (p) { if (p.kind === 'LocalFunction') return null; if (isLoop(p)) return p; p = ctx.parent.get(p); }
    return null;
  }
  function inTry(ctx, n) {
    var p = ctx.parent.get(n), prev = n;
    while (p) { if (p.kind === 'LocalFunction') return false; if (p.kind === 'Try' && p.block === prev) return true; prev = p; p = ctx.parent.get(p); }
    return false;
  }

  // variables (locales/paramètres) lues par une expression
  function readsIn(e) {
    var s = new Set();
    walk(e, function (n) {
      if (n.kind === 'LocalFunction') return false;
      if (n.kind === 'Name' && n.sym && (n.sym.kind === 'local' || n.sym.kind === 'param')) s.add(n.sym);
    });
    return s;
  }
  // variables possiblement modifiées par un morceau de code (y compris via les fonctions appelées)
  function writesIn(ctx, node) {
    var s = new Set();
    var arr = Array.isArray(node) ? node : [node];
    arr.forEach(function (root) {
      walk(root, function (n) {
        if (n.kind === 'LocalFunction') return false;
        if (n.kind === 'VarDecl') n.declarators.forEach(function (d) { if (d.sym) s.add(d.sym); });
        if (n.kind === 'Assign') {
          var t = strip(n.target);
          (t && t.kind === 'Tuple' ? t.elements : [t]).forEach(function (x) { var b = baseSym(x); if (b) s.add(b); });
        }
        if (n.kind === 'Postfix' || (n.kind === 'Unary' && (n.op === '++' || n.op === '--'))) { var b2 = baseSym(n.operand); if (b2) s.add(b2); }
        if (n.kind === 'Deconstruct') n.targets.forEach(function (tg) { if (tg.sym) s.add(tg.sym); if (tg.expr) { var b5 = baseSym(tg.expr); if (b5) s.add(b5); } });
        if (n.kind === 'Foreach' && n.sym) s.add(n.sym);
        if (n.kind === 'Call') {
          n.args.forEach(function (a) {
            if (a.outDecl && a.outDecl.sym) s.add(a.outDecl.sym);
            var b3 = baseSym(a.expr);
            if (b3 && (a.modifier || /\[|^List</.test(b3.type || '') || (n.target && n.target.kind === 'function'))) s.add(b3);
          });
          // méthode appelée sur une variable (liste.Add, tab.SetValue…) : peut la modifier (sauf string, immuable)
          var obj = calleeObject(n);
          var b4 = baseSym(obj);
          if (b4 && b4.type !== 'string') s.add(b4);
          if (n.target && n.target.kind === 'function' && n.target.decl) {
            var inf = ctx.fnInfo.get(n.target.decl);
            if (inf) inf.writes.forEach(function (x) { s.add(x); });
          }
        }
      });
    });
    return s;
  }
  // le code peut-il sortir de la boucle qui le contient ? (break, return, throw, Environment.Exit)
  function canExit(ctx, body) {
    var found = false;
    (function rec(n, loopDepth, swDepth) {
      if (found || !isObj(n)) return;
      if (n.kind === 'LocalFunction') return;
      if (n.kind === 'Return' || n.kind === 'Throw' || n.kind === 'Goto') { found = true; return; }
      if (n.kind === 'Break' && loopDepth === 0 && swDepth === 0) { found = true; return; }
      if (n.kind === 'Call') {
        var cn = callName(n);
        if (cn === 'Environment.Exit') { found = true; return; }
        if (n.target && n.target.kind === 'function' && n.target.decl) { var inf = ctx.fnInfo.get(n.target.decl); if (inf && inf.exit) { found = true; return; } }
      }
      var ld = loopDepth + (isLoop(n) && n !== body ? 1 : 0);
      var sd = swDepth + (n.kind === 'Switch' ? 1 : 0);
      children(n).forEach(function (ch) { rec(ch, ld, sd); });
    })(body, 0, 0);
    return found;
  }
  function hasCall(e) { return some(e, function (n) { return n.kind === 'Call' || n.kind === 'New'; }); }
  function intersects(a, b) { var r = false; a.forEach(function (x) { if (b.has(x)) r = true; }); return r; }

  // texte source d'un nœud
  function off(ctx, line, col) { return (ctx.lineStarts[line - 1] || 0) + col - 1; }
  function src(ctx, n) {
    if (!n || !n.line) return '';
    return ctx.code.slice(off(ctx, n.line, n.col), off(ctx, n.endLine, n.endCol));
  }
  function lineText(ctx, l) { return (ctx.lines[l - 1] || ''); }
  // remplace [col, endCol[ (même ligne) par rep et renvoie la ligne corrigée (sans indentation)
  function fixLine(ctx, line, col, endCol, rep) {
    var t = lineText(ctx, line);
    return (t.slice(0, col - 1) + rep + t.slice(endCol - 1)).trim();
  }
  function srcLine(ctx, l) { return lineText(ctx, l).trim(); }

  // valeur d'une variable : vient-elle de la saisie ?
  function writesOf(ctx, sym) { return ctx.writes.get(sym) || []; }
  function readsOf(ctx, sym) { return ctx.reads.get(sym) || []; }
  // string lu au clavier, sans ToLower/ToUpper
  function rawInputString(ctx, sym) {
    if (!sym || sym.type !== 'string') return false;
    var ws = writesOf(ctx, sym), any = false, ok = true;
    ws.forEach(function (w) {
      if ((w.kind === 'init' || w.kind === 'assign') && w.value) {
        if (isReadLine(w.value)) any = true;
        else ok = false;
      } else if (w.kind === 'init' && !w.value) { /* déclaration sans valeur */ }
      else ok = false;
    });
    return any && ok;
  }
  function anyInputString(ctx, sym) {
    if (!sym || sym.type !== 'string') return false;
    return writesOf(ctx, sym).some(function (w) { return w.value && (isReadLine(w.value) || isCaseNormalized(w.value) && hasReadLineInside(w.value)); });
  }
  function hasReadLineInside(e) { return some(e, function (n) { return callName(n) === 'Console.ReadLine'; }); }
  // nombre saisi par l'utilisateur (Parse/Convert/TryParse), sans passer par une fonction
  var PARSE_RE = /^(int|long|short|byte|double|float|decimal)\.Parse$|^Convert\.To(Int16|Int32|Int64|Double|Decimal|Single|Byte)$/;
  function inputNumber(ctx, sym) {
    if (!sym || !isInt(sym.type)) return false;
    var ws = writesOf(ctx, sym);
    if (!ws.length) return false;
    var any = false;
    ws.forEach(function (w) {
      if (w.kind === 'out' && /\.TryParse$/.test(callName(w.call) || '')) any = true;
      else if ((w.kind === 'init' || w.kind === 'assign') && w.value) {
        var v = strip(w.value);
        if (PARSE_RE.test(callName(v) || '') && v.args[0] && (isReadLine(v.args[0].expr) || anyInputString(ctx, symOf(v.args[0].expr)))) any = true;
      }
    });
    return any;
  }

  // ------------------------------------------------------------------
  //  Fabrication des items
  // ------------------------------------------------------------------
  function theorie(lien) { return lien ? ' <a href="' + lien + '">📖 Voir la théorie</a>' : ''; }
  function add(ctx, it) {
    var n = it.at || {};
    var line = it.line || n.line || 1, col = it.col || n.col || 1;
    var endLine = it.endLine || n.endLine || line, endCol = it.endCol || n.endCol || col + 1;
    if (endLine < line || (endLine === line && endCol <= col)) { endLine = line; endCol = col + 1; }
    ctx.items.push({
      severity: it.severity || 'warning',
      code: it.code,
      message: it.message,
      line: line, col: col, endLine: endLine, endCol: endCol,
      explication: it.explication || '',
      correction: (it.correction || '') + theorie(it.lien),
      exemple: it.exemple || null,
      lien: it.lien || null,
      params: it.params || {}
    });
  }
  function hasDiag(ctx, codes, line, line2) {
    line2 = line2 || line;
    return ctx.diags.some(function (d) { return codes.indexOf(d.code) >= 0 && d.line >= line && d.line <= line2; });
  }

  // ==================================================================
  //  LES RÈGLES
  // ==================================================================
  var RULES = [];
  function rule(fn) { RULES.push(fn); }

  // ---------- L001 : x =+ 1 au lieu de x += 1 ----------
  rule(function L001(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Assign' || n.op !== '=') return;
      var v = n.value;
      if (!v || v.kind !== 'Unary' || (v.op !== '+' && v.op !== '-')) return;
      var tEnd = off(ctx, n.target.endLine, n.target.endCol), vStart = off(ctx, v.line, v.col);
      var between = ctx.code.slice(tEnd, vStart);
      if (!/=$/.test(between)) return; // le signe doit coller au =
      var operand = v.operand;
      var spaceAfter = operand && (operand.line !== v.line || operand.col > v.col + 1);
      if (v.op === '-' && !spaceAfter) return; // x =-1 : peut-être vraiment « moins 1 »
      var eqCol = v.col - 1;
      var tname = src(ctx, n.target);
      var good = v.op + '=';
      var fixed = n.line === v.line ? fixLine(ctx, n.line, eqCol, v.col + 1, good) : tname + ' ' + good + ' ' + src(ctx, operand) + ';';
      add(ctx, {
        code: 'L001', severity: 'warning', at: { line: n.line, col: eqCol, endLine: v.line, endCol: v.col + 1 },
        message: '« ' + '=' + v.op + ' » au lieu de « ' + good + ' » : ' + tname + ' reçoit ' + v.op + src(ctx, operand).trim() + ', il n\'est pas ' + (v.op === '+' ? 'augmenté' : 'diminué'),
        explication: c(tname + ' =' + v.op + ' ' + src(ctx, operand).trim()) + ' se lit « ' + esc(tname) + ' = ' + esc(v.op + src(ctx, operand).trim()) + ' » : on <strong>remplace</strong> la valeur au lieu d\'' + (v.op === '+' ? 'ajouter' : 'enlever') + '. Le compilateur accepte (c\'est un signe ' + esc(v.op) + ' devant le nombre), mais le compteur reste bloqué à la même valeur.',
        correction: 'Inverse les deux signes : ' + c(fixed) + (v.op === '+' && constOf(operand) === 1 ? ' (ou ' + c(tname + '++;') + ').' : '.'),
        exemple: { faux: 'correspondances =+ 1;   // vaut toujours 1', juste: 'correspondances += 1;   // ajoute 1\ncorrespondances++;      // pareil' },
        lien: '#operateurs-piege-egal-plus'
      });
    });
  });

  // ---------- L002 : ; juste après if / while / for / foreach / else ----------
  rule(function L002(ctx) {
    walk(ctx.ast, function (n) {
      var cases = [];
      if (n.kind === 'If') { cases.push(['if', n.then]); if (n['else']) cases.push(['else', n['else']]); }
      else if (n.kind === 'While' || n.kind === 'For' || n.kind === 'Foreach') cases.push([n.kind === 'While' ? 'while' : n.kind === 'For' ? 'for' : 'foreach', n.body]);
      cases.forEach(function (cs) {
        var b = cs[1];
        if (!b || b.kind !== 'Empty') return;
        if (hasDiag(ctx, ['CS0642'], b.line)) return;
        if (cs[0] === 'while' && hasCall(n.cond)) return; // while (!int.TryParse(Console.ReadLine(), out n)); : volontaire
        var isLoopK = cs[0] !== 'if' && cs[0] !== 'else';
        add(ctx, {
          code: 'L002', severity: 'warning', at: b,
          message: 'Point-virgule juste après ' + cs[0] + ' : ' + (isLoopK ? 'la boucle ne répète RIEN' : 'il ne contrôle rien'),
          explication: 'Le ' + c(';') + ' est une instruction vide : c\'est <strong>elle</strong> qui devient le corps du ' + c(cs[0]) + '. ' +
            (isLoopK ? 'La boucle tourne « à vide » (ou à l\'infini si la condition ne change pas) et le bloc qui suit ne s\'exécute qu\'une fois, après.' : 'Le bloc qui suit s\'exécute donc TOUJOURS, que la condition soit vraie ou fausse.'),
          correction: 'Supprime le ' + c(';') + ' après la parenthèse : ' + c(fixLine(ctx, b.line, b.col, b.endCol, '')) + '.',
          exemple: isLoopK ? { faux: 'for (int i = 0; i < 5; i++);\n{\n    Console.WriteLine(i);\n}', juste: 'for (int i = 0; i < 5; i++)\n{\n    Console.WriteLine(i);\n}' }
            : { faux: 'if (age >= 18);\n{\n    Console.WriteLine("Majeur");   // toujours affiché\n}', juste: 'if (age >= 18)\n{\n    Console.WriteLine("Majeur");\n}' },
          lien: isLoopK ? '#boucles-for-autres-pieges' : '#conditions-pieges'
        });
      });
    });
  });

  // ---------- L003 : i <= tab.Length (une case de trop) ----------
  function lengthOf(e) { // tab.Length / liste.Count / mot.Length → { sym, prop }
    e = strip(e);
    if (e && e.kind === 'Member' && (e.name === 'Length' || e.name === 'Count')) {
      var s = symOf(e.object);
      if (s) return { sym: s, prop: e.name, node: e };
    }
    return null;
  }
  function indexesWith(body, arrSym, idxSym) {
    return find(body, function (n) {
      if (n.kind !== 'Index' || n.indices.length !== 1) return false;
      return symOf(n.object) === arrSym && symOf(n.indices[0]) === idxSym;
    }, true);
  }
  rule(function L003(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'For' && n.kind !== 'While' && n.kind !== 'DoWhile') return;
      var cond = strip(n.cond);
      if (!cond) return;
      var conds = [];
      (function flat(e) { e = strip(e); if (e && e.kind === 'Binary' && e.op === '&&') { flat(e.left); flat(e.right); } else if (e) conds.push(e); })(cond);
      conds.forEach(function (b) {
        if (b.kind !== 'Binary') return;
        var idx, len, plusOne = false, mirrored = false;
        if (b.op === '<=' || b.op === '<') { idx = symOf(b.left); len = b.right; }
        else if (b.op === '>=' || b.op === '>') { idx = symOf(b.right); len = b.left; mirrored = true; }
        else return;
        if (!idx) return;
        var L = lengthOf(len);
        var strict = (b.op === '<' || b.op === '>');
        if (strict) {
          var r = strip(len);
          if (r && r.kind === 'Binary' && r.op === '+' && constOf(r.right) === 1) { L = lengthOf(r.left); plusOne = true; }
          else return;
        }
        if (!L) return;
        var hits = indexesWith(n.body, L.sym, idx);
        if (!hits.length) return;
        var name = L.sym.name, iN = idx.name;
        var good = mirrored ? name + '.' + L.prop + ' > ' + iN : iN + ' < ' + name + '.' + L.prop;
        add(ctx, {
          code: 'L003', severity: 'warning', at: b,
          message: c2(src(ctx, b)) + ' va une case trop loin : ' + name + '[' + name + '.' + L.prop + '] n\'existe pas',
          explication: 'Les cases de ' + c(name) + ' vont de ' + c('0') + ' à ' + c(name + '.' + L.prop + ' - 1') + '. Avec ' + c(src(ctx, b)) + ', le dernier tour utilise ' + c(name + '[' + name + '.' + L.prop + ']') + ' (ligne ' + hits[0].line + ') → le programme plante avec <strong>' + (L.prop === 'Count' ? 'ArgumentOutOfRangeException' : 'IndexOutOfRangeException') + '</strong>.',
          correction: 'Utilise ' + c('<') + ' (strictement plus petit) : ' + c(fixLine(ctx, b.line, b.col, b.endCol, good)) + '.',
          exemple: { faux: 'for (int i = 0; i <= notes.Length; i++)\n{\n    Console.WriteLine(notes[i]);   // plante au dernier tour\n}', juste: 'for (int i = 0; i < notes.Length; i++)\n{\n    Console.WriteLine(notes[i]);\n}' },
          lien: '#boucles-for-piege-length', params: { plusOne: plusOne }
        });
      });
    });
  });
  // type des opérandes d'une comparaison (le vérificateur ne le note pas toujours)
  function opType(b) {
    if (b.operandType) return b.operandType;
    var l = b.left && b.left.type, r = b.right && b.right.type;
    if (l === r) return l;
    if (l === 'string' || r === 'string') return (l === 'null' || r === 'null') ? 'string' : null;
    if (isReal(l) && (isReal(r) || isInt(r) || r === 'char')) return l;
    if (isReal(r) && (isInt(l) || l === 'char')) return r;
    return null;
  }
  function c2(s) { return '« ' + String(s).replace(/\s+/g, ' ').trim() + ' »'; }

  // ---------- L004 : tab[tab.Length] ou départ à tab.Length en décomptant ----------
  rule(function L004(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind === 'Index' && n.indices.length === 1) {
        var L = lengthOf(n.indices[0]);
        if (L && symOf(n.object) === L.sym) {
          add(ctx, {
            code: 'L004', severity: 'warning', at: n,
            message: c2(src(ctx, n)) + ' est toujours en dehors : la dernière case est ' + L.sym.name + '[' + L.sym.name + '.' + L.prop + ' - 1]',
            explication: 'Les index commencent à 0 : un tableau de 5 cases a les index 0 à 4. ' + c(src(ctx, n)) + ' demande la case n° ' + c(L.sym.name + '.' + L.prop) + ', qui n\'existe jamais → <strong>' + (L.prop === 'Count' ? 'ArgumentOutOfRangeException' : 'IndexOutOfRangeException') + '</strong>.',
            correction: 'Pour la dernière case : ' + c(L.sym.name + '[' + L.sym.name + '.' + L.prop + ' - 1]') + (L.prop === 'Length' ? ' (ou ' + c(L.sym.name + '[^1]') + ').' : '.'),
            exemple: { faux: 'int dernier = notes[notes.Length];', juste: 'int dernier = notes[notes.Length - 1];' },
            lien: '#tableaux-index-out-of-range'
          });
        }
      }
      if (n.kind === 'For' && n.init.length === 1 && n.init[0].kind === 'VarDecl' && n.init[0].declarators.length === 1) {
        var d = n.init[0].declarators[0];
        var L2 = lengthOf(d.init);
        if (!L2 || !d.sym) return;
        var dec = n.update.some(function (u) { u = strip(u); return (u.kind === 'Postfix' || u.kind === 'Unary') && u.op === '--' && symOf(u.operand) === d.sym; });
        if (!dec) return;
        var hits = indexesWith(n.body, L2.sym, d.sym);
        if (!hits.length) return;
        add(ctx, {
          code: 'L004', severity: 'warning', at: d.init,
          message: 'Le premier tour utilise ' + L2.sym.name + '[' + L2.sym.name + '.' + L2.prop + '], qui n\'existe pas',
          explication: 'En comptant à rebours, on part de la <strong>dernière</strong> case, dont l\'index est ' + c(L2.sym.name + '.' + L2.prop + ' - 1') + '. Avec ' + c(d.name + ' = ' + src(ctx, d.init)) + ', le tout premier ' + c(L2.sym.name + '[' + d.name + ']') + ' plante.',
          correction: 'Écris ' + c(fixLine(ctx, d.init.line, d.init.col, d.init.endCol, src(ctx, d.init) + ' - 1')) + ' (et garde ' + c(d.name + ' >= 0') + ').',
          exemple: { faux: 'for (int i = mot.Length; i >= 0; i--)\n{\n    Console.Write(mot[i]);\n}', juste: 'for (int i = mot.Length - 1; i >= 0; i--)\n{\n    Console.Write(mot[i]);\n}' },
          lien: '#boucles-for-rebours'
        });
      }
    });
  });

  // ---------- L005 : boucle infinie (la condition ne change jamais) ----------
  rule(function L005(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'While' && n.kind !== 'DoWhile' && n.kind !== 'For') return;
      var cond = n.cond;
      var kw = n.kind === 'While' ? 'while' : n.kind === 'DoWhile' ? 'do … while' : 'for';
      if (!cond) {
        if (n.kind === 'For' && !canExit(ctx, n.body)) addInf(ctx, n, n, kw, null, true);
        return;
      }
      if (constOf(cond) === true) {
        if (!canExit(ctx, n.body)) addInf(ctx, n, cond, kw, null, true);
        return;
      }
      if (hasCall(cond)) return;
      var R = readsIn(cond);
      if (!R.size) return;
      var W = writesIn(ctx, n.kind === 'For' ? [n.body].concat(n.update) : n.body);
      if (intersects(R, W)) return;
      if (canExit(ctx, n.body)) return;
      if (n.kind === 'For' && n.update.length) return; // traité par L006
      addInf(ctx, n, cond, kw, R, false);
    });
  });
  function firstOf(set) { var f = null; if (set) set.forEach(function (x) { if (!f) f = x; }); return f || {}; }
  function addInf(ctx, loop, at, kw, R, always) {
    var names = [];
    if (R) R.forEach(function (s) { names.push(s.name); });
    var nm = names.join(', ');
    if (always) {
      add(ctx, {
        code: 'L005', severity: 'warning', at: at,
        message: 'Boucle infinie : la condition est toujours vraie et rien ne permet d\'en sortir',
        explication: 'La condition ne devient jamais fausse et le corps ne contient ni ' + c('break') + ', ni ' + c('return') + '. Le programme tourne en rond pour toujours (il faut l\'arrêter de force).',
        correction: 'Utilise une variable ' + c('bool') + ' (ex. ' + c('continuer') + ') que tu passes à ' + c('false') + ' quand il faut s\'arrêter, ou ajoute un ' + c('break;') + ' au bon endroit.',
        exemple: { faux: 'while (true)\n{\n    Console.WriteLine("Rejouer ? (o/n)");\n    string r = Console.ReadLine();\n}', juste: 'bool continuer = true;\nwhile (continuer)\n{\n    Console.WriteLine("Rejouer ? (o/n)");\n    continuer = Console.ReadLine() == "o";\n}' },
        lien: '#boucles-while-piege-infinie'
      });
      return;
    }
    add(ctx, {
      code: 'L005', severity: 'warning', at: at,
      message: 'Boucle infinie probable : ' + nm + ' ne ' + (names.length > 1 ? 'changent' : 'change') + ' jamais dans la boucle',
      explication: 'La condition ' + c(src(ctx, at)) + ' dépend de ' + c(nm) + ', mais aucune instruction du ' + c(kw) + ' ne ' + (names.length > 1 ? 'les' : 'la') + ' modifie (pas de ' + c('break') + ' non plus). Si la condition est vraie au départ, elle le reste pour toujours : la boucle ne s\'arrête jamais' + (kw === 'do … while' ? ' (si elle est fausse, le corps ne tourne qu\'une fois)' : '') + '.',
      correction: 'Dans le corps de la boucle, mets à jour ' + c(names[0]) + ' (ex. ' + (firstOf(R).type === 'bool' ? c(names[0] + ' = false;') + ' quand il faut s\'arrêter' : isInt(firstOf(R).type) ? c(names[0] + '++;') + ' ou une nouvelle saisie' : 'une nouvelle saisie ' + c(names[0] + ' = …;')) + ').',
      exemple: { faux: 'int compteur = 0;\nwhile (compteur < 5)\n{\n    Console.WriteLine(compteur);\n}', juste: 'int compteur = 0;\nwhile (compteur < 5)\n{\n    Console.WriteLine(compteur);\n    compteur++;\n}' },
      lien: '#boucles-while-piege-infinie'
    });
  }

  // ---------- L006 : for dont la mise à jour ne touche pas la variable de la condition ----------
  rule(function L006(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'For' || !n.cond || !n.update.length) return;
      if (hasCall(n.cond)) return;
      var R = readsIn(n.cond);
      if (!R.size) return;
      var U = writesIn(ctx, n.update), W = writesIn(ctx, n.body);
      if (intersects(R, U) || intersects(R, W)) return;
      if (canExit(ctx, n.body)) return;
      var rn = [], un = [];
      R.forEach(function (s) { rn.push(s.name); });
      U.forEach(function (s) { un.push(s.name); });
      add(ctx, {
        code: 'L006', severity: 'warning', at: n.cond,
        message: 'La condition teste ' + rn.join(', ') + ' mais la boucle fait avancer ' + (un.join(', ') || '… rien') + ' : boucle infinie',
        explication: 'Dans ' + c('for (début; condition; avance)') + ', la partie « avance » doit modifier la variable testée dans la condition. Ici ' + c(src(ctx, n.cond)) + ' ne change jamais → la boucle ne s\'arrête pas. Erreur classique avec deux boucles imbriquées (' + c('i') + ' / ' + c('j') + ').',
        correction: un.length && rn.length === 1 ? 'Teste la bonne variable : ' + c(fixLine(ctx, n.cond.line, n.cond.col, n.cond.endCol, src(ctx, n.cond).replace(new RegExp('\\b' + rn[0] + '\\b', 'g'), un[0]))) + ' (ou fais avancer ' + c(rn[0]) + ').' : 'Fais avancer la variable de la condition dans la 3e partie du ' + c('for') + '.',
        exemple: { faux: 'for (int i = 0; i < 3; i++)\n{\n    for (int j = 0; i < 3; j++)   // teste i au lieu de j\n    {\n        Console.Write("*");\n    }\n}', juste: 'for (int i = 0; i < 3; i++)\n{\n    for (int j = 0; j < 3; j++)\n    {\n        Console.Write("*");\n    }\n}' },
        lien: '#boucles-for-autres-pieges'
      });
    });
  });

  // ---------- L007 : for qui recule alors que la condition attend qu'on avance (ou l'inverse) ----------
  rule(function L007(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'For' || !n.cond || n.update.length !== 1) return;
      var b = strip(n.cond);
      if (!b || b.kind !== 'Binary') return;
      var s, dir; // dir = +1 : la condition veut qu'on monte jusqu'à la borne
      if (symOf(b.left) && (b.op === '<' || b.op === '<=')) { s = symOf(b.left); dir = 1; }
      else if (symOf(b.left) && (b.op === '>' || b.op === '>=')) { s = symOf(b.left); dir = -1; }
      else if (symOf(b.right) && (b.op === '>' || b.op === '>=')) { s = symOf(b.right); dir = 1; }
      else if (symOf(b.right) && (b.op === '<' || b.op === '<=')) { s = symOf(b.right); dir = -1; }
      else return;
      if (readsIn(symOf(b.left) === s ? b.right : b.left).has(s)) return;
      var u = strip(n.update[0]), step = 0;
      if ((u.kind === 'Postfix' || u.kind === 'Unary') && symOf(u.operand) === s) step = u.op === '++' ? 1 : u.op === '--' ? -1 : 0;
      else if (u.kind === 'Assign' && symOf(u.target) === s && isNumLit(u.value)) {
        var v = constOf(u.value);
        if (u.op === '+=') step = v > 0 ? 1 : v < 0 ? -1 : 0;
        else if (u.op === '-=') step = v > 0 ? -1 : v < 0 ? 1 : 0;
      }
      if (!step || step === dir) return;
      if (writesIn(ctx, n.body).has(s)) return;
      var good = step === -1 ? s.name + '++' : s.name + '--';
      add(ctx, {
        code: 'L007', severity: 'warning', at: u,
        message: (step === -1 ? s.name + ' diminue' : s.name + ' augmente') + ' alors que la condition ' + c2(src(ctx, b)) + ' attend qu\'il ' + (dir === 1 ? 'augmente' : 'diminue'),
        explication: 'La condition ' + c(src(ctx, b)) + ' reste vraie tant que ' + c(s.name) + ' ' + (dir === 1 ? 'est petit' : 'est grand') + ', mais ' + c(src(ctx, u)) + ' l\'éloigne de la borne : la boucle ne s\'arrête jamais (ou s\'arrête seulement quand l\'int « déborde »), ou ne tourne pas du tout.',
        correction: step === -1 && dir === 1 ? 'Pour avancer : ' + c(good) + '. Pour compter à rebours : ' + c('for (int ' + s.name + ' = max; ' + s.name + ' >= 0; ' + s.name + '--)') + '.' : 'Pour compter à rebours, utilise ' + c(s.name + '--') + ' ; pour avancer, la condition doit être ' + c(s.name + ' < …') + '.',
        exemple: { faux: 'for (int i = 10; i > 0; i++)   // i s\'éloigne de 0\n{\n    Console.WriteLine(i);\n}', juste: 'for (int i = 10; i > 0; i--)\n{\n    Console.WriteLine(i);\n}' },
        lien: '#boucles-for-rebours'
      });
    });
  });

  // ---------- L008 / L009 / L010 / L034 : Random.Next et sa borne max EXCLUE ----------
  function arraySize(ctx, sym) {
    if (!sym || !/\[\]$/.test(sym.type || '')) return null;
    var ws = writesOf(ctx, sym).filter(function (w) { return w.kind !== 'element'; });
    if (ws.length !== 1 || !ws[0].value) return null;
    var v = strip(ws[0].value);
    if (v.kind === 'ArrayInit' || v.kind === 'Collection') return v.elements.length;
    if (v.kind === 'NewArray') {
      if (v.init) return v.init.elements.length;
      if (v.sizes && v.sizes[0] && typeof constOf(v.sizes[0]) === 'number') return constOf(v.sizes[0]);
    }
    return null;
  }
  function allStringsText(ctx) {
    if (ctx._strs) return ctx._strs;
    var t = [];
    walk(ctx.ast, function (n) {
      if (n.kind === 'Literal' && n.valueKind === 'string') t.push(String(n.value));
      if (n.kind === 'Interpolated') n.parts.forEach(function (p) { if (p.text != null) t.push(p.text); });
    });
    ctx._strs = t.join('\n');
    return ctx._strs;
  }
  rule(function L008(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Call' || callName(n) !== 'Random.Next' || !n.args.length || n.args.length > 2) return;
      var two = n.args.length === 2;
      var minE = two ? n.args[0].expr : null, maxE = n.args[two ? 1 : 0].expr;
      var min = two ? constOf(minE) : 0, max = constOf(maxE);
      var callTxt = src(ctx, n);
      // L034 : bornes égales / inversées
      if (two && typeof min === 'number' && typeof max === 'number' && max <= min) {
        add(ctx, {
          code: 'L034', severity: 'warning', at: n,
          message: max === min ? callTxt + ' donne toujours ' + min : callTxt + ' plante : le min est plus grand que le max',
          explication: c('Next(min, max)') + ' tire un nombre de ' + c('min') + ' à ' + c('max - 1') + '. ' + (max === min ? 'Avec deux bornes égales, il n\'y a qu\'une seule valeur possible.' : 'Si ' + c('min > max') + ', .NET lance une <strong>ArgumentOutOfRangeException</strong>.'),
          correction: 'Pour un nombre de A à B (inclus), écris ' + c('Next(A, B + 1)') + '.',
          exemple: { faux: 'int de = Random.Shared.Next(6, 1);', juste: 'int de = Random.Shared.Next(1, 7);   // 1 à 6' },
          lien: '#nombres-random'
        });
        return;
      }
      // L009 : Next(tab.Length - 1)
      var mx = strip(maxE);
      if (mx && mx.kind === 'Binary' && mx.op === '-' && constOf(mx.right) === 1) {
        var L = lengthOf(mx.left);
        if (L) {
          var fixedArg = L.sym.name + '.' + L.prop;
          add(ctx, {
            code: 'L009', severity: 'warning', at: maxE,
            message: 'Le dernier élément de ' + L.sym.name + ' ne sera jamais tiré (max exclu)',
            explication: 'La borne max de ' + c('Next') + ' est <strong>exclue</strong> : ' + c(callTxt) + ' donne au plus ' + c(fixedArg + ' - 2') + '. Les index vont de 0 à ' + c(fixedArg + ' - 1') + ', donc la dernière case n\'est jamais choisie.',
            correction: 'Donne directement la taille : ' + c(fixLine(ctx, maxE.line, maxE.col, maxE.endCol, fixedArg)) + '.',
            exemple: { faux: 'string lieu = lieux[Random.Shared.Next(0, lieux.Length - 1)];', juste: 'string lieu = lieux[Random.Shared.Next(lieux.Length)];' },
            lien: '#nombres-element-hasard'
          });
          return;
        }
      }
      if (typeof max !== 'number') return;
      // L010 : Next(0, 7) pour un tableau de 8 cases
      var arrSyms = [];
      var p = ctx.parent.get(n), argP = n;
      while (p && p.kind === 'Paren') { argP = p; p = ctx.parent.get(p); }
      if (p && p.kind === 'Index' && p.indices[0] === argP) { var s0 = symOf(p.object); if (s0) arrSyms.push({ sym: s0, at: p }); }
      else {
        var holder = null;
        if (p && p.kind === 'VarDecl') { p.declarators.forEach(function (d) { if (d.init === argP) holder = d.sym; }); }
        else if (p && !p.kind && p.init === argP && p.sym) holder = p.sym; // déclarateur de VarDecl
        else if (p && p.kind === 'Assign' && p.op === '=' && p.value === argP) holder = symOf(p.target);
        if (holder && writesOf(ctx, holder).length === 1) {
          readsOf(ctx, holder).forEach(function (r) {
            var pp = ctx.parent.get(r.node);
            if (pp && pp.kind === 'Index' && pp.indices[0] === r.node) { var s1 = symOf(pp.object); if (s1) arrSyms.push({ sym: s1, at: pp }); }
          });
        }
      }
      var done = false;
      arrSyms.forEach(function (a) {
        if (done) return;
        var size = arraySize(ctx, a.sym);
        if (size == null || min !== 0 && min !== 1) return;
        if (max === size - 1) {
          done = true;
          var lastTxt = '';
          var w = writesOf(ctx, a.sym)[0], v = w && strip(w.value);
          var els = v && (v.elements || (v.init && v.init.elements));
          if (els && els[size - 1] && els[size - 1].kind === 'Literal') lastTxt = ' (' + JSON.stringify(els[size - 1].value) + ')';
          add(ctx, {
            code: 'L010', severity: 'warning', at: maxE,
            message: a.sym.name + ' a ' + size + ' cases mais ' + callTxt + ' donne ' + min + ' à ' + (max - 1) + ' : la case ' + (size - 1) + lastTxt + ' n\'est jamais tirée',
            explication: 'La borne max de ' + c('Next') + ' est <strong>exclue</strong>. ' + c(a.sym.name) + ' a ' + size + ' cases (index 0 à ' + (size - 1) + '), mais ' + c(callTxt) + ' ne peut donner que ' + min + ' à ' + (max - 1) + '. Le dernier élément' + esc(lastTxt) + ' n\'apparaîtra jamais.' + (min === 1 ? ' Et la case 0 non plus !' : ''),
            correction: 'Utilise la taille du tableau, ça marche même si tu ajoutes des cases : ' + c('Random.Shared.Next(' + a.sym.name + '.Length)') + '.',
            exemple: { faux: 'string[] lieux = ["Terrier", "Prairie", "Forêt", "Lac"];\nstring lieu = lieux[rdm.Next(0, 3)];   // "Lac" jamais tiré', juste: 'string[] lieux = ["Terrier", "Prairie", "Forêt", "Lac"];\nstring lieu = lieux[Random.Shared.Next(lieux.Length)];' },
            lien: '#nombres-element-hasard'
          });
        } else if (max > size) {
          done = true;
          add(ctx, {
            code: 'L010', severity: 'warning', at: maxE,
            message: callTxt + ' peut donner ' + (max - 1) + ', mais ' + a.sym.name + ' n\'a que ' + size + ' cases → plantage possible',
            explication: c(a.sym.name) + ' a ' + size + ' cases (index 0 à ' + (size - 1) + '). ' + c(callTxt) + ' peut tirer jusqu\'à ' + (max - 1) + ' : de temps en temps, le programme plantera avec <strong>IndexOutOfRangeException</strong>.',
            correction: 'Utilise la taille du tableau : ' + c('Random.Shared.Next(' + a.sym.name + '.Length)') + '.',
            exemple: { faux: 'string[] couleurs = ["rouge", "vert", "bleu"];\nstring c = couleurs[Random.Shared.Next(0, 4)];', juste: 'string[] couleurs = ["rouge", "vert", "bleu"];\nstring c = couleurs[Random.Shared.Next(couleurs.Length)];' },
            lien: '#nombres-element-hasard'
          });
        }
      });
      if (done || !two || typeof min !== 'number') return;
      // L008 : Next(1, 6) pour un dé, Next(1, 100) avec « entre 1 et 100 » affiché
      // plages annoncées dans les textes affichés : « entre 1 et 100 », « de 1 à 6 », « 1-50 »
      var txt = allStringsText(ctx), says = null, saysExcl = false, mR, reR = /(\d+)\s*(?:et|à|a|-|–|jusqu'?à)\s*(\d+)/gi;
      while ((mR = reR.exec(txt))) {
        var A = Number(mR[1]), B = Number(mR[2]);
        if (B === max - 1 && (A === min || A === min + 1)) saysExcl = true;
        if (B === max && (A === min || A === min + 1) && max - min > 2) says = { a: A, b: B };
      }
      var dice = min === 1 && max === 6;
      if ((dice || says) && !saysExcl) {
        var fixedMax = fixLine(ctx, maxE.line, maxE.col, maxE.endCol, String(max + 1));
        var shift = says && says.a === min + 1;
        add(ctx, {
          code: 'L008', severity: 'warning', at: shift ? n : maxE,
          message: callTxt + ' donne ' + min + ' à ' + (max - 1) + ' : ' + max + ' ne sort jamais (max exclu)' + (shift ? ' et ' + min + ' peut sortir' : ''),
          explication: 'Dans ' + c('Next(min, max)') + ', <strong>min est inclus mais max est exclu</strong>. ' + (!says ? 'Pour un dé de 1 à 6, ' + c(callTxt) + ' ne donne jamais 6.' : 'Ton programme annonce « ' + esc(says.a + ' à ' + says.b) + ' », mais ' + c(callTxt) + ' ne tire jamais ' + max + (shift ? ' et peut tirer ' + min : '') + '.'),
          correction: shift ? 'Pour tirer de ' + says.a + ' à ' + says.b + ' (inclus) : ' + c(fixLine(ctx, n.line, n.col, n.endCol, callTxt.replace(/\(\s*[^,]+,\s*[^)]+\)$/, '(' + says.a + ', ' + (says.b + 1) + ')'))) + '.' : 'Ajoute 1 à la borne max : ' + c(fixedMax) + '.',
          exemple: { faux: 'int de = Random.Shared.Next(1, 6);   // 1 à 5', juste: 'int de = Random.Shared.Next(1, 7);   // 1 à 6' },
          lien: '#nombres-random-piege'
        });
      }
    });
  });

  // ---------- L011 : new Random() dans une boucle ----------
  rule(function L011(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'New' || !n.typeRef || n.typeRef.name !== 'Random') return;
      var loop = enclosingLoop(ctx, n);
      if (!loop) return;
      add(ctx, {
        code: 'L011', severity: 'info', at: n,
        message: 'new Random() est recréé à chaque tour de boucle',
        explication: 'Créer un nouveau générateur à chaque tour est inutile (et, dans l\'ancien .NET, donnait plusieurs fois le même nombre). Un seul générateur suffit pour tout le programme.',
        correction: 'Crée-le une seule fois <strong>avant</strong> la boucle (' + c('Random rdm = new Random();') + ') ou utilise directement ' + c('Random.Shared.Next(…)') + '.',
        exemple: { faux: 'for (int i = 0; i < 5; i++)\n{\n    Random rdm = new Random();\n    Console.Write(rdm.Next(1, 7));\n}', juste: 'for (int i = 0; i < 5; i++)\n{\n    Console.Write(Random.Shared.Next(1, 7));\n}' },
        lien: '#nombres-random-piege'
      });
    });
  });

  // ---------- L012 / L013 / L014 / L015 : résultat ignoré ----------
  var STR_PURE = /^string\.(ToUpper|ToLower|ToUpperInvariant|ToLowerInvariant|Trim|TrimStart|TrimEnd|Replace|Substring|Insert|Remove|PadLeft|PadRight|Split|ToCharArray|Contains|StartsWith|EndsWith|IndexOf|LastIndexOf|Equals|CompareTo|ToString|Join|Format|Concat|IsNullOrEmpty|IsNullOrWhiteSpace|Compare)$/;
  var OTHER_PURE = /^(Math\.\w+|char\.\w+|Convert\.\w+|(int|double|long|decimal|float|bool|char)\.Parse|List\.(Contains|IndexOf|ToArray)|Array\.(IndexOf|Exists)|\w+\.ToString)$/;
  rule(function L012(ctx) {
    walk(ctx.ast, function (st) {
      if (st.kind !== 'ExprStmt') return;
      var e = strip(st.expr);
      if (!e || e.kind !== 'Call' || !e.target) return;
      var cn = callName(e);
      if (e.target.kind === 'function') {
        var f = e.target.decl;
        var rt = f && (f.retType || (f.returnType && f.returnType.text));
        if (!rt || rt === 'void' || rt === '#error') return;
        var fname = f.name;
        var isBool = rt === 'bool';
        // nom de variable proposé : une variable bool de boucle existante si possible
        var loop = enclosingLoop(ctx, st), target = null;
        if (isBool && loop && loop.cond) { var cs = symOf(loop.cond) || (strip(loop.cond).kind === 'Unary' && symOf(strip(loop.cond).operand)); if (cs && cs.type === 'bool') target = cs.name; }
        var stTxt = src(ctx, e);
        add(ctx, {
          code: 'L012', severity: 'warning', at: e,
          message: 'La valeur renvoyée par ' + fname + '() (' + rt + ') est perdue',
          explication: c(fname) + ' renvoie un ' + c(rt) + ' avec ' + c('return') + ', mais ici l\'appel est seul sur sa ligne : la réponse n\'est rangée nulle part, c\'est comme si on ne l\'avait jamais demandée.' + (target ? ' La boucle teste ' + c(target) + ', qui ne change donc pas.' : ''),
          correction: 'Range le résultat dans une variable : ' + c((target ? target : (isBool ? 'bool reponse' : rt + ' resultat')) + ' = ' + stTxt + ';') + '.',
          exemple: { faux: 'bool continuer = true;\ndo\n{\n    // ...\n    DemanderOuiNon("Recommencer ? (o/n)");   // réponse perdue\n} while (continuer);', juste: 'bool continuer = true;\ndo\n{\n    // ...\n    continuer = DemanderOuiNon("Recommencer ? (o/n)");\n} while (continuer);' },
          lien: '#fonctions-retour'
        });
        return;
      }
      if (!cn) return;
      if (/\.TryParse$/.test(cn)) {
        var outA = e.args.filter(function (a) { return a.modifier === 'out'; })[0];
        var vn = outA ? (outA.outDecl ? outA.outDecl.name : src(ctx, outA.expr)) : 'x';
        var outSym = outA ? (outA.outDecl ? outA.outDecl.sym : symOf(outA.expr)) : null;
        // dans une boucle qui teste ensuite la valeur (devinette, « 0 pour terminer ») : 0 est un cas prévu → simple conseil
        var lp = enclosingLoop(ctx, st);
        var soft = !!(lp && outSym && some(lp, function (x) { return x.kind === 'Binary' && /^(==|!=|<|>|<=|>=)$/.test(x.op) && (symOf(x.left) === outSym || symOf(x.right) === outSym); }));
        add(ctx, {
          code: 'L014', severity: soft ? 'info' : 'warning', at: e,
          message: 'Le résultat de ' + cn + ' (réussi ou raté) est ignoré' + (soft ? ' : une saisie invalide compte comme 0' : ''),
          explication: c('TryParse') + ' renvoie ' + c('true') + ' si la conversion a marché, ' + c('false') + ' sinon. Si l\'utilisateur tape « abc », ' + c(vn) + ' vaut 0 et le programme continue comme si de rien n\'était.',
          correction: 'Redemande tant que ce n\'est pas un nombre : ' + c('while (!' + src(ctx, e) + ') { … }') + '.',
          exemple: { faux: 'int.TryParse(Console.ReadLine(), out int age);', juste: 'int age;\nwhile (!int.TryParse(Console.ReadLine(), out age))\n{\n    Console.WriteLine("Ce n\'est pas un nombre, recommence :");\n}' },
          lien: '#conversions-tryparse-while'
        });
        return;
      }
      if (cn === 'Console.ReadLine') {
        // seulement si la ligne d'avant pose une question
        var prev = prevStmt(ctx, st);
        var q = prev && questionText(prev);
        if (!q) return;
        add(ctx, {
          code: 'L015', severity: 'info', at: e,
          message: 'La réponse tapée n\'est rangée dans aucune variable',
          explication: 'Juste avant, le programme pose une question (' + c(shorten(q, 50)) + '), mais ' + c('Console.ReadLine();') + ' seul jette ce que l\'utilisateur tape. C\'est correct seulement pour une pause « Appuyez sur Entrée ».',
          correction: 'Range la saisie : ' + c('string reponse = Console.ReadLine();') + '.',
          exemple: { faux: 'Console.WriteLine("Quel est ton prénom ?");\nConsole.ReadLine();', juste: 'Console.WriteLine("Quel est ton prénom ?");\nstring prenom = Console.ReadLine();' },
          lien: '#console-readline'
        });
        return;
      }
      if (STR_PURE.test(cn)) {
        var obj = calleeObject(e), on = obj ? src(ctx, obj) : null, m = cn.split('.')[1];
        var assignable = obj && (symOf(obj) || strip(obj).kind === 'Index' || strip(obj).kind === 'Member');
        add(ctx, {
          code: 'L013', severity: 'warning', at: e,
          message: m + '() ne modifie pas ' + (on || 'la chaîne') + ' : le résultat est jeté',
          explication: 'Un ' + c('string') + ' ne peut jamais être modifié (il est <strong>immuable</strong>). ' + c(m + '()') + ' fabrique une <strong>nouvelle</strong> chaîne et la renvoie ; si on ne la récupère pas, elle est perdue et ' + (on ? c(on) : 'la chaîne') + ' reste inchangé.',
          correction: assignable ? 'Récupère le résultat : ' + c(on + ' = ' + src(ctx, e) + ';') + '.' : 'Range le résultat dans une variable : ' + c('string resultat = ' + src(ctx, e) + ';') + '.',
          exemple: { faux: 'reponse.ToUpper();\nConsole.WriteLine(reponse);   // toujours en minuscules', juste: 'reponse = reponse.ToUpper();\nConsole.WriteLine(reponse);' },
          lien: '#string-methodes-immuable'
        });
        return;
      }
      if (OTHER_PURE.test(cn) && e.type && e.type !== 'void') {
        add(ctx, {
          code: 'L013', severity: 'warning', at: e,
          message: 'Le résultat de ' + cn + '(…) n\'est utilisé nulle part',
          explication: c(cn) + ' <strong>calcule et renvoie</strong> une valeur, mais ne modifie rien. Seul sur sa ligne, l\'appel ne sert à rien.',
          correction: 'Range le résultat : ' + c((e.type || 'var') + ' resultat = ' + src(ctx, e) + ';') + ' (ou affiche-le).',
          exemple: { faux: 'Math.Round(prix, 2);\nConsole.WriteLine(prix);', juste: 'prix = Math.Round(prix, 2);\nConsole.WriteLine(prix);' },
          lien: '#fonctions-retour'
        });
      }
    });
  });
  function blockOf(ctx, st) {
    var p = ctx.parent.get(st);
    if (!p) return null;
    if (p.kind === 'Block' || p.kind === 'Program') return p.body;
    if (p.kind === 'Switch') { for (var i = 0; i < p.sections.length; i++) if (p.sections[i].body.indexOf(st) >= 0) return p.sections[i].body; }
    if (p.body && Array.isArray(p.body)) return p.body;
    return null;
  }
  function prevStmt(ctx, st) {
    var list = blockOf(ctx, st);
    if (!list) return null;
    var i = list.indexOf(st);
    return i > 0 ? list[i - 1] : null;
  }
  // texte affiché par Console.Write(Line)("...?") ou par une fonction appelée avec un texte
  function questionText(st) {
    if (!st || st.kind !== 'ExprStmt') return null;
    var e = strip(st.expr);
    if (!e || e.kind !== 'Call' || !e.args.length) return null;
    var a = strip(e.args[0].expr);
    var t = a && a.kind === 'Literal' && a.valueKind === 'string' ? String(a.value) : a && a.kind === 'Interpolated' ? a.parts.map(function (p) { return p.text || '…'; }).join('') : null;
    if (!t) return null;
    if (/entr[ée]e|touche|continuer|quitter|pause/i.test(t)) return null;
    return /[?:]\s*$/.test(t.trim()) || /\?/.test(t) ? t : null;
  }

  // ---------- L016 : int.Parse(Console.ReadLine()) ----------
  rule(function L016(ctx) {
    var seen = 0;
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Call') return;
      var cn = callName(n);
      if (!PARSE_RE.test(cn || '') || !n.args.length) return;
      var a = n.args[0].expr;
      var direct = isReadLine(a);
      var viaVar = !direct && rawInputString(ctx, symOf(a));
      if (!direct && !viaVar) return;
      if (inTry(ctx, n)) return;
      if (ctx.authorKnowsParse) return; // un commentaire montre que l'auteur connaît le risque (« plante si "abc" »)
      if (seen++ >= 4) return;
      var T = cn.indexOf('Convert.') === 0 ? ({ ToInt32: 'int', ToInt16: 'short', ToInt64: 'long', ToDouble: 'double', ToDecimal: 'decimal', ToSingle: 'float', ToByte: 'byte' })[cn.split('.')[1]] : cn.split('.')[0];
      var p = ctx.parent.get(n), vname = 'nombre';
      if (p && p.kind === 'VarDecl') p.declarators.forEach(function (d) { if (d.init === n) vname = d.name; });
      else if (p && !p.kind && p.init === n && p.name) vname = p.name;
      else if (p && p.kind === 'Assign' && p.value === n && symOf(p.target)) vname = symOf(p.target).name;
      add(ctx, {
        code: 'L016', severity: 'warning', at: n,
        message: cn + '(…) plante si l\'utilisateur tape autre chose qu\'un nombre',
        explication: 'Si l\'utilisateur tape « abc », « 12,5 » pour un int, ou appuie juste sur Entrée, ' + c(cn) + ' lance une <strong>FormatException</strong> et le programme s\'arrête. Au test, une saisie qui fait planter coûte des points : il faut la valider.',
        correction: 'Utilise ' + c(T + '.TryParse') + ' dans une boucle qui redemande : ' + c('while (!' + T + '.TryParse(Console.ReadLine(), out ' + vname + ')) { … }') + ' (avec ' + c(T + ' ' + vname + ';') + ' déclaré avant).',
        exemple: { faux: 'int age = int.Parse(Console.ReadLine());', juste: 'int age;\nwhile (!int.TryParse(Console.ReadLine(), out age))\n{\n    Console.WriteLine("Entre un nombre entier :");\n}' },
        lien: '#conversions-tryparse-while'
      });
    });
  });

  // ---------- L017 / L018 : division entière ----------
  function findIntDiv(e) {
    e = strip(e);
    if (!e) return null;
    if (e.kind === 'Binary') {
      if (e.op === '/' && isInt(e.left.type) && isInt(e.right.type)) {
        var a = constOf(e.left), b = constOf(e.right);
        if (typeof a === 'number' && typeof b === 'number' && b !== 0 && a % b === 0) return null;
        if (constOf(e.right) === 1) return null;
        return e;
      }
      if (e.op === '+' || e.op === '-' || e.op === '*' || e.op === '/') return findIntDiv(e.left) || findIntDiv(e.right);
    }
    if (e.kind === 'Unary' && e.op === '-') return findIntDiv(e.operand);
    return null;
  }
  function addIntDiv(ctx, d, targetTxt, how) {
    if (ctx.flagged.has(d)) return;
    ctx.flagged.add(d);
    var l = src(ctx, d.left), r = src(ctx, d.right);
    var fixed = fixLine(ctx, d.line, d.col, d.endCol, '(double)' + (strip(d.left).kind === 'Name' || strip(d.left).kind === 'Literal' || strip(d.left).kind === 'Paren' ? l : '(' + l + ')') + ' / ' + r);
    if (strip(d.right).kind === 'Literal' && strip(d.right).valueKind === 'int') fixed = fixLine(ctx, d.line, d.col, d.endCol, l + ' / ' + strip(d.right).raw + '.0');
    add(ctx, {
      code: 'L017', severity: 'warning', at: d,
      message: 'Division entière : ' + c2(src(ctx, d)) + ' perd la virgule avant d\'arriver dans ' + targetTxt,
      explication: 'Entre deux ' + c('int') + ', ' + c('/') + ' coupe les décimales (' + c('7 / 2') + ' vaut ' + c('3') + ', ' + c('1 / 3') + ' vaut ' + c('0') + '). Le résultat est calculé <strong>avant</strong> d\'être ' + how + ' : la virgule est déjà perdue.',
      correction: 'Transforme un des deux nombres en double avant de diviser : ' + c(fixed) + '.',
      exemple: { faux: 'int somme = 15, nombre = 4;\ndouble moyenne = somme / nombre;   // 3', juste: 'int somme = 15, nombre = 4;\ndouble moyenne = (double)somme / nombre;   // 3,75' },
      lien: '#operateurs-division-entiere'
    });
  }
  rule(function L017(ctx) {
    walk(ctx.ast, function (n) {
      var d;
      if (n.kind === 'VarDecl' && isReal(n.varType)) {
        n.declarators.forEach(function (dc) { if (dc.init && (d = findIntDiv(dc.init))) addIntDiv(ctx, d, c(dc.name) + ' (' + n.varType + ')', 'rangé dans le ' + n.varType); });
      } else if (n.kind === 'Assign' && isReal(n.target.type) && (n.op === '=' || n.op === '+=' || n.op === '-=' || n.op === '*=')) {
        if ((d = findIntDiv(n.value))) addIntDiv(ctx, d, c(src(ctx, n.target)) + ' (' + n.target.type + ')', 'rangé dans le ' + n.target.type);
      } else if (n.kind === 'Return' && n.expr) {
        var f = enclosingFn(ctx, n);
        if (f && isReal(f.retType) && (d = findIntDiv(n.expr))) addIntDiv(ctx, d, 'le return (' + f.retType + ')', 'renvoyé comme ' + f.retType);
      } else if (n.kind === 'Call' && n.target) {
        n.args.forEach(function (a) { if (a.expr && isReal(a.convType) && (d = findIntDiv(a.expr))) addIntDiv(ctx, d, 'le paramètre ' + a.convType + ' de ' + (callName(n) || '').replace(/^fn:/, ''), 'passé comme ' + a.convType); });
      } else if (n.kind === 'Cast' && n.typeRef && isReal(n.typeRef.name)) {
        var inner = strip(n.expr);
        if (inner && inner.kind === 'Binary' && (d = findIntDiv(inner))) addIntDiv(ctx, d, 'le (' + n.typeRef.name + ')', 'converti (le cast arrive trop tard)');
      }
    });
  });
  // L018 : a / b * 100 entre int
  rule(function L018(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Binary' || n.op !== '*') return;
      var div = strip(n.left), hundred = n.right;
      if (constOf(hundred) !== 100) { div = strip(n.right); hundred = n.left; }
      if (constOf(hundred) !== 100 || !div || div.kind !== 'Binary' || div.op !== '/') return;
      if (!isInt(div.left.type) || !isInt(div.right.type)) return;
      if (isNumLit(div.left) || isNumLit(div.right)) return;
      if (ctx.flagged.has(div)) return;
      ctx.flagged.add(div);
      add(ctx, {
        code: 'L018', severity: 'warning', at: n,
        message: 'Pourcentage en int : ' + c2(src(ctx, n)) + ' vaut presque toujours 0 (ou 100)',
        explication: c(src(ctx, div)) + ' est une division entière : si ' + c(src(ctx, div.left)) + ' est plus petit que ' + c(src(ctx, div.right)) + ', elle vaut 0, et ' + c('0 * 100') + ' = 0.',
        correction: 'Multiplie d\'abord, ou passe en double : ' + c(src(ctx, div.left) + ' * 100.0 / ' + src(ctx, div.right)) + '.',
        exemple: { faux: 'int pourcent = bonnes / total * 100;   // 0', juste: 'double pourcent = bonnes * 100.0 / total;   // 75' },
        lien: '#nombres-pourcentage'
      });
    });
  });

  // ---------- L019 : comparer une saisie sans ToLower ----------
  rule(function L019(ctx) {
    var done = new Set();
    walk(ctx.ast, function (n) {
      var sym = null, lit = null, at = n;
      if (n.kind === 'Binary' && (n.op === '==' || n.op === '!=') && opType(n) === 'string') {
        var l = strip(n.left), r = strip(n.right);
        if (r && r.kind === 'Literal' && r.valueKind === 'string') { lit = r; sym = l; }
        else if (l && l.kind === 'Literal' && l.valueKind === 'string') { lit = l; sym = r; }
      } else if (n.kind === 'Switch') {
        var lits = [];
        n.sections.forEach(function (s) { s.labels.forEach(function (lb) { if (lb.kind === 'Case' && lb.value && lb.value.kind === 'Literal' && lb.value.valueKind === 'string') lits.push(lb.value); }); });
        if (lits.length) { lit = lits.filter(function (x) { return /[a-zA-ZÀ-ÿ]/.test(x.value); })[0]; sym = strip(n.expr); at = n.expr; }
      }
      if (!lit || !sym || !/[a-zA-ZÀ-ÿ]/.test(String(lit.value))) return;
      // une seule lettre testée dans les deux casses ("o" || "O") : c'est complet
      var lv = String(lit.value), sw = symOf(sym);
      if (lv.length === 1 && sw && some(ctx.ast, function (x) {
        if (x.kind !== 'Binary' || (x.op !== '==' && x.op !== '!=')) return false;
        var o = constOf(x.left) !== undefined ? x.left : x.right, vv = constOf(o);
        return typeof vv === 'string' && vv !== lv && vv.toLowerCase() === lv.toLowerCase() && (symOf(x.left) === sw || symOf(x.right) === sw);
      })) return;
      var direct = isReadLine(sym), s = symOf(sym);
      if (!direct && !rawInputString(ctx, s)) return;
      var key = s || sym;
      if (done.has(key)) return;
      done.add(key);
      var name = s ? s.name : src(ctx, sym);
      var low = String(lit.value).toLowerCase();
      add(ctx, {
        code: 'L019', severity: 'info', at: at,
        message: 'La comparaison avec "' + lit.value + '" est sensible aux majuscules : « ' + capital(lit.value) + ' » ne marchera pas',
        explication: 'Pour C#, ' + c('"oui"') + ', ' + c('"Oui"') + ' et ' + c('"OUI"') + ' sont trois textes différents (et ' + c('" oui"') + ' avec un espace aussi). Si l\'utilisateur tape avec une majuscule, la condition est fausse.',
        correction: s ? 'Normalise la saisie une fois : ' + c(name + ' = ' + name + '.Trim().ToLower();') + ' puis compare avec ' + c('"' + low + '"') + '.' : 'Écris ' + c('Console.ReadLine().Trim().ToLower()') + ' et compare avec ' + c('"' + low + '"') + '.',
        exemple: { faux: 'string reponse = Console.ReadLine();\nif (reponse == "oui" || reponse == "OUI")', juste: 'string reponse = Console.ReadLine().Trim().ToLower();\nif (reponse == "oui")' },
        lien: '#strings-comparer'
      });
    });
  });
  function capital(s) { s = String(s); var u = s.charAt(0).toUpperCase() + s.slice(1); return u === s ? s.toLowerCase() : u; }

  // ---------- L020 : == true / == false ----------
  rule(function L020(ctx) {
    var count = 0;
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Binary' || (n.op !== '==' && n.op !== '!=')) return;
      var l = strip(n.left), r = strip(n.right), lit = null, other = null;
      if (r && r.kind === 'Literal' && r.valueKind === 'bool') { lit = r; other = l; }
      else if (l && l.kind === 'Literal' && l.valueKind === 'bool') { lit = l; other = r; }
      if (!lit || !other || other.type !== 'bool') return;
      if (count++ >= 3) return;
      var positive = (lit.value === true) === (n.op === '==');
      var o = src(ctx, other);
      var simple = /^[\w.\[\]]+$/.test(o) ? o : '(' + o + ')';
      var good = positive ? o : '!' + simple;
      add(ctx, {
        code: 'L020', severity: 'info', at: n,
        message: 'Inutile d\'écrire ' + src(ctx, n).replace(/\s+/g, ' ') + ' : ' + good + ' suffit',
        explication: 'Une variable ' + c('bool') + ' est déjà vraie ou fausse : ' + c(o + ' == true') + ' vaut exactement ' + c(o) + '. C\'est plus court, plus lisible, et ça évite le piège ' + c(o + ' = true') + ' (un seul =) qui est toujours vrai.',
        correction: 'Écris ' + c(good) + '.',
        exemple: { faux: 'if (trouve == true)\nwhile (fini == false)', juste: 'if (trouve)\nwhile (!fini)' },
        lien: '#conditions-bool'
      });
    });
  });

  // ---------- L021 : compteur / accumulateur remis à zéro à chaque tour ----------
  rule(function L021(ctx) {
    walk(ctx.ast, function (loop) {
      if (!isLoop(loop) || !loop.body || loop.body.kind !== 'Block') return;
      loop.body.body.forEach(function (st) {
        if (st.kind !== 'VarDecl' || st.isConst) return;
        st.declarators.forEach(function (d) {
          if (!d.sym || !d.init) return;
          var v = constOf(d.init);
          if (v !== 0 && v !== '' && v !== 1) return;
          // mises à jour (+=, ++) au même niveau de boucle (pas dans une boucle imbriquée)
          var ups = writesOf(ctx, d.sym).filter(function (w) {
            if (w.kind !== 'compound' && w.kind !== 'incdec' && !(w.kind === 'assign' && w.value && readsIn(w.value).has(d.sym))) return false;
            return enclosingLoop(ctx, w.node) === loop;
          });
          if (!ups.length) return;
          var first = ups[0].node;
          var realAfter = readsOf(ctx, d.sym).filter(function (r) {
            if (r.compound) return false;
            if (ups.some(function (u) { return inside(r.node, u.node); })) return false;
            return before(first, r.node);
          });
          if (realAfter.length) return;
          var line0 = src(ctx, st).trim();
          add(ctx, {
            code: 'L021', severity: 'warning', at: d,
            message: d.name + ' est remis à ' + JSON.stringify(v) + ' à chaque tour : le total est perdu',
            explication: c(line0) + ' est <strong>dans</strong> la boucle : la variable est recréée à ' + esc(JSON.stringify(v)) + ' à chaque tour, et ce qu\'on lui ajoute (ligne ' + first.line + ') n\'est jamais utilisé. Un compteur ou un total doit exister <strong>avant</strong> la boucle.',
            correction: 'Déplace ' + c(line0) + ' juste <strong>avant</strong> la boucle, et utilise ' + c(d.name) + ' après la boucle.',
            exemple: { faux: 'for (int i = 0; i < 5; i++)\n{\n    int somme = 0;   // recréée à 0 à chaque tour\n    somme += i;\n}', juste: 'int somme = 0;\nfor (int i = 0; i < 5; i++)\n{\n    somme += i;\n}\nConsole.WriteLine(somme);   // 10' },
            lien: '#algos-classiques-accumulateur'
          });
        });
      });
    });
  });

  // ---------- L022 : choix saisi utilisé comme index sans vérifier ----------
  rule(function L022(ctx) {
    var done = new Set();
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Index' || n.indices.length !== 1) return;
      var arr = symOf(n.object);
      if (!arr || !/\[\]$|^List</.test(arr.type || '')) return;
      var ie = strip(n.indices[0]);
      var s = symOf(ie);
      if (!s && ie && ie.kind === 'Binary' && (ie.op === '-' || ie.op === '+') && isNumLit(ie.right)) s = symOf(ie.left);
      if (!s || done.has(s) || !inputNumber(ctx, s)) return;
      // garde : comparaison <, >, <=, >= ou switch sur s quelque part
      var guarded = some(ctx.ast, function (x) {
        if (x.kind === 'Binary' && /^(<|>|<=|>=)$/.test(x.op)) return readsIn(x.left).has(s) || readsIn(x.right).has(s);
        if (x.kind === 'Switch') return readsIn(x.expr).has(s);
        if (x.kind === 'Call' && /^Math\.(Clamp|Min|Max)$/.test(callName(x) || '')) return readsIn(x).has(s);
        return false;
      });
      if (guarded) return;
      done.add(s);
      var L = arr.type.indexOf('List') === 0 ? 'Count' : 'Length';
      add(ctx, {
        code: 'L022', severity: 'warning', at: n,
        message: 'Le nombre tapé (' + s.name + ') sert d\'index sans vérification : ' + src(ctx, n) + ' peut planter',
        explication: c(s.name) + ' vient directement de l\'utilisateur. S\'il tape 0, -3 ou 99, ' + c(src(ctx, n)) + ' sort du tableau → <strong>' + (L === 'Count' ? 'ArgumentOutOfRangeException' : 'IndexOutOfRangeException') + '</strong>. Un TryParse vérifie que c\'est un nombre, pas qu\'il est dans la bonne plage.',
        correction: 'Redemande tant que le choix n\'est pas valable : ' + c('while (' + s.name + ' < 1 || ' + s.name + ' > ' + arr.name + '.' + L + ') { … }') + ' (adapte les bornes à ton menu).',
        exemple: { faux: 'int.TryParse(Console.ReadLine(), out int choix);\nConsole.WriteLine(plats[choix - 1]);', juste: 'int choix;\nwhile (!int.TryParse(Console.ReadLine(), out choix) || choix < 1 || choix > plats.Length)\n{\n    Console.WriteLine($"Entre un nombre de 1 à {plats.Length} :");\n}\nConsole.WriteLine(plats[choix - 1]);' },
        lien: '#conversions-tryparse-bornes'
      });
    });
  });

  // ---------- L023 / L024 : switch sans default / else if sans else sur une saisie ----------
  function isInputExpr(ctx, e) {
    e = strip(e);
    if (!e) return null;
    if (isReadLine(e)) return 'Console.ReadLine()';
    if (e.kind === 'Member' && (e.name === 'KeyChar' || e.name === 'Key') && callName(e.object) === 'Console.ReadKey') return src(ctx, e);
    var s = symOf(e);
    if (s && (anyInputString(ctx, s) || inputNumber(ctx, s))) return s.name;
    if (s && s.type === 'char' && writesOf(ctx, s).some(function (w) { var v = strip(w.value); return v && v.kind === 'Member' && v.name === 'KeyChar'; })) return s.name;
    return null;
  }
  function inLoopCond(ctx, s) {
    return some(ctx.ast, function (x) { return (x.kind === 'While' || x.kind === 'DoWhile' || x.kind === 'For') && x.cond && readsIn(x.cond).has(s); });
  }
  rule(function L023(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Switch') return;
      var hasDefault = n.sections.some(function (s) { return s.labels.some(function (l) { return l.kind === 'Default'; }); });
      if (hasDefault) return;
      var who = isInputExpr(ctx, n.expr);
      if (!who) return;
      var s = symOf(n.expr);
      if (s && inLoopCond(ctx, s)) return;
      add(ctx, {
        code: 'L023', severity: 'info', at: n.expr,
        message: 'switch sur une saisie sans default : une réponse inattendue ne fait rien',
        explication: 'Si l\'utilisateur tape autre chose que les ' + c('case') + ' prévus, aucun bloc ne s\'exécute et il ne reçoit aucun message. Au test, on attend qu\'une saisie invalide soit signalée.',
        correction: 'Ajoute à la fin : ' + c('default: Console.WriteLine("Choix invalide"); break;') + '.',
        exemple: { faux: 'switch (choix)\n{\n    case 1: Jouer(); break;\n    case 2: Quitter(); break;\n}', juste: 'switch (choix)\n{\n    case 1: Jouer(); break;\n    case 2: Quitter(); break;\n    default: Console.WriteLine("Choix invalide"); break;\n}' },
        lien: '#switch-break-default'
      });
    });
  });
  rule(function L024(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'If') return;
      var p = ctx.parent.get(n);
      if (p && p.kind === 'If' && p['else'] === n) return; // pas la tête de la chaîne
      var chain = [n], cur = n;
      while (cur['else'] && cur['else'].kind === 'If') { cur = cur['else']; chain.push(cur); }
      if (chain.length < 2 || cur['else']) return;
      // toutes les conditions comparent la même saisie avec ==
      var who = null, ok = chain.every(function (iff) {
        var atoms = [];
        (function flat(e) { e = strip(e); if (e && e.kind === 'Binary' && e.op === '||') { flat(e.left); flat(e.right); } else atoms.push(e); })(iff.cond);
        return atoms.every(function (a) {
          if (!a || a.kind !== 'Binary' || a.op !== '==') return false;
          var side = isNumLit(a.right) || (strip(a.right).kind === 'Literal') ? a.left : a.right;
          var w = isInputExpr(ctx, side);
          if (!w) return false;
          if (who && who !== w) return false;
          who = w; return true;
        });
      });
      if (!ok || !who) return;
      var s = null;
      walk(n.cond, function (x) { if (!s && symOf(x)) s = symOf(x); });
      if (s && inLoopCond(ctx, s)) return;
      add(ctx, {
        code: 'L024', severity: 'info', at: { line: cur.line, col: cur.col, endLine: cur.cond.endLine, endCol: cur.cond.endCol + 1 },
        message: 'if / else if sur ' + who + ' sans else final : une saisie inattendue est ignorée',
        explication: 'La chaîne de ' + c('if / else if') + ' traite les réponses prévues, mais si l\'utilisateur tape autre chose, rien ne se passe et il ne sait pas pourquoi.',
        correction: 'Termine la chaîne par ' + c('else { Console.WriteLine("Choix invalide"); }') + ' (ou redemande la saisie).',
        exemple: { faux: 'if (choix == 1) { … }\nelse if (choix == 2) { … }', juste: 'if (choix == 1) { … }\nelse if (choix == 2) { … }\nelse\n{\n    Console.WriteLine("Choix invalide");\n}' },
        lien: '#conditions-saisie-invalide'
      });
    });
  });

  // ---------- L025 : double comparé avec == ----------
  rule(function L025(ctx) {
    var count = 0;
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Binary' || (n.op !== '==' && n.op !== '!=') || (opType(n) !== 'double' && opType(n) !== 'float')) return;
      var l = strip(n.left), r = strip(n.right);
      if (!l || !r || l.type === 'int' && r.type === 'int') return;
      if (constOf(l) === 0 || constOf(r) === 0) return;
      var arith = function (e) { return e.kind === 'Binary' && /^[-+*\/%]$/.test(e.op); };
      var fracLit = function (e) { var v = constOf(e); return typeof v === 'number' && Math.floor(v) !== v; };
      if (!(arith(l) || arith(r) || fracLit(l) || fracLit(r))) return;
      if (count++ >= 2) return;
      add(ctx, {
        code: 'L025', severity: 'info', at: n,
        message: 'Comparer des double avec ' + n.op + ' est risqué (erreurs d\'arrondi)',
        explication: 'Les ' + c('double') + ' sont stockés avec de minuscules erreurs : ' + c('0.1 + 0.2 == 0.3') + ' est <strong>faux</strong> en C#. Un calcul qui « devrait » tomber juste peut donner 2,9999999999999996.',
        correction: 'Compare avec une petite marge : ' + c('Math.Abs(' + src(ctx, n.left) + ' - ' + src(ctx, n.right) + ') < 0.0001') + ', ou utilise ' + c('<') + ' / ' + c('>=') + '.',
        exemple: { faux: 'if (0.1 + 0.2 == 0.3)   // faux !', juste: 'if (Math.Abs((0.1 + 0.2) - 0.3) < 0.0001)' },
        lien: '#conditions-pieges'
      });
    });
  });

  // ---------- L026 : bool de boucle jamais remis à false ----------
  rule(function L026(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'While' && n.kind !== 'DoWhile') return;
      var cond = strip(n.cond), neg = false;
      if (cond && cond.kind === 'Unary' && cond.op === '!') { neg = true; cond = strip(cond.operand); }
      var s = symOf(cond);
      if (!s || s.type !== 'bool') return;
      var keepVal = !neg; // valeur qui fait continuer la boucle
      var ws = writesOf(ctx, s).filter(function (w) { return inside(w.node, n.body); });
      if (!ws.length) return; // pas d'écriture : L005
      var allKeep = ws.every(function (w) { return w.kind === 'assign' && constOf(w.value) === keepVal; });
      if (!allKeep) return;
      // aucune fonction appelée dans la boucle ne modifie s, pas de sortie
      var viaFn = some(n.body, function (x) { if (x.kind === 'Call' && x.target && x.target.kind === 'function') { var inf = ctx.fnInfo.get(x.target.decl); return inf && inf.writes.has(s); } return false; });
      if (viaFn || canExit(ctx, n.body)) return;
      var w0 = ws[0].node;
      var stopVal = !keepVal;
      add(ctx, {
        code: 'L026', severity: 'warning', at: w0,
        message: s.name + ' n\'est jamais remis à ' + stopVal + ' dans la boucle : une fois ' + keepVal + ', elle ne s\'arrête plus',
        explication: 'La boucle continue tant que ' + c(src(ctx, n.cond)) + '. Dans le corps, ' + c(s.name) + ' reçoit seulement ' + c(String(keepVal)) + ' : dès que l\'utilisateur a choisi de recommencer une fois, il ne peut plus jamais quitter (même en répondant « non »).',
        correction: 'Donne à ' + c(s.name) + ' la réponse de l\'utilisateur à chaque tour : ' + c(s.name + ' = reponse == "o";') + ', ou ajoute ' + c(s.name + ' = ' + stopVal + ';') + ' dans le ' + c('else') + '.',
        exemple: { faux: 'bool restart = false;\ndo\n{\n    // ...\n    if (Console.ReadLine() == "y")\n    {\n        restart = true;\n    }\n} while (restart);', juste: 'bool restart;\ndo\n{\n    // ...\n    restart = Console.ReadLine() == "y";\n} while (restart);' },
        lien: '#boucles-while-rejouer'
      });
    });
  });

  // ---------- L027 : code après return / break (si le compilateur ne l'a pas signalé) ----------
  rule(function L027(ctx) {
    walk(ctx.ast, function (n) {
      var lists = [];
      if (n.kind === 'Block' || n.kind === 'Program') lists.push(n.body);
      if (n.kind === 'Switch') n.sections.forEach(function (s) { lists.push(s.body); });
      lists.forEach(function (list) {
        for (var i = 0; i < list.length - 1; i++) {
          var s = list[i];
          if (!s || !/^(Return|Break|Continue|Throw)$/.test(s.kind)) continue;
          var nx = null;
          for (var j = i + 1; j < list.length; j++) if (list[j].kind !== 'LocalFunction' && list[j].kind !== 'Empty') { nx = list[j]; break; }
          if (!nx) break;
          if (hasDiag(ctx, ['CS0162'], nx.line, nx.endLine)) break;
          var kw = s.kind.toLowerCase();
          add(ctx, {
            code: 'L027', severity: 'warning', at: { line: nx.line, col: nx.col, endLine: nx.line, endCol: nx.line === nx.endLine ? nx.endCol : nx.col + 1 },
            message: 'Ce code ne sera jamais exécuté : il est juste après ' + kw,
            explication: c(kw) + ' quitte ' + (kw === 'return' ? 'la fonction' : kw === 'continue' ? 'le tour de boucle' : kw === 'throw' ? 'le bloc' : 'la boucle (ou le switch)') + ' immédiatement : les instructions écrites après, dans le même bloc, ne sont jamais atteintes.',
            correction: 'Place ces instructions <strong>avant</strong> le ' + c(kw) + ', ou supprime-les.',
            exemple: { faux: 'return total;\nConsole.WriteLine("Fini");   // jamais affiché', juste: 'Console.WriteLine("Fini");\nreturn total;' },
            lien: '#fonctions-retour'
          });
          break;
        }
      });
    });
  });

  // ---------- L028 / L037 : conditions toujours vraies / fausses, else if inaccessibles ----------
  // atome = (sym, intervalle d'entiers) ; ne gère que les int
  function atomOf(e) {
    e = strip(e);
    if (!e || e.kind !== 'Binary') return null;
    var op = e.op, s = symOf(e.left), v = constOf(e.right);
    if (!s || typeof v !== 'number') {
      s = symOf(e.right); v = constOf(e.left);
      if (!s || typeof v !== 'number') return null;
      op = ({ '<': '>', '>': '<', '<=': '>=', '>=': '<=', '==': '==', '!=': '!=' })[op];
    }
    if (!op || !(isInt(s.type) || s.type === 'char') || Math.floor(v) !== v) return null;
    var I = -Infinity, S = Infinity;
    switch (op) {
      case '<': S = v - 1; break; case '<=': S = v; break;
      case '>': I = v + 1; break; case '>=': I = v; break;
      case '==': I = S = v; break;
      case '!=': return { sym: s, neq: v, node: e };
      default: return null;
    }
    return { sym: s, lo: I, hi: S, node: e };
  }
  function covers(a, b) { // a ∪ b = tout
    if (a.neq != null && b.neq != null) return a.neq !== b.neq;
    if (a.neq != null) return b.lo <= a.neq && a.neq <= b.hi;
    if (b.neq != null) return a.lo <= b.neq && b.neq <= a.hi;
    var lo = a.lo <= b.lo ? a : b, hi = lo === a ? b : a;
    return lo.lo === -Infinity && hi.hi === Infinity && hi.lo <= lo.hi + 1;
  }
  function disjoint(a, b) {
    if (a.neq != null || b.neq != null) return false;
    return Math.max(a.lo, b.lo) > Math.min(a.hi, b.hi);
  }
  function subset(a, b) { // a ⊆ b
    if (a.neq != null) return b.neq != null && b.neq === a.neq;
    if (b.neq != null) return a.hi < b.neq || a.lo > b.neq;
    return a.lo >= b.lo && a.hi <= b.hi;
  }
  rule(function L028(ctx) {
    var seen = new Set();
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Binary') return;
      if (seen.has(n)) return;
      // x == x, x < x…
      if (/^(==|!=|<|>|<=|>=)$/.test(n.op) && symOf(n.left) && symOf(n.left) === symOf(n.right)) {
        var t = n.op === '==' || n.op === '<=' || n.op === '>=';
        addAlways(ctx, n, t, 'Les deux côtés sont la même variable : ' + c(src(ctx, n)) + ' est toujours ' + (t ? 'vrai' : 'faux') + '.', null);
        return;
      }
      if (n.op !== '&&' && n.op !== '||') return;
      var atoms = [];
      (function flat(e) { e = strip(e); if (e && e.kind === 'Binary' && e.op === n.op) { seen.add(e); flat(e.left); flat(e.right); } else atoms.push(e); })(n);
      var A = atoms.map(atomOf);
      for (var i = 0; i < A.length; i++) for (var j = i + 1; j < A.length; j++) {
        var a = A[i], b = A[j];
        if (!a || !b || a.sym !== b.sym) continue;
        if (n.op === '&&' && disjoint(a, b)) {
          addAlways(ctx, n, false, c(src(ctx, a.node)) + ' et ' + c(src(ctx, b.node)) + ' ne peuvent pas être vrais en même temps : avec ' + c('&&') + ', la condition est <strong>toujours fausse</strong>.', 'Vérifie les bornes. Pour « entre 3 et 5 » : ' + c(a.sym.name + ' >= 3 && ' + a.sym.name + ' <= 5') + '. Pour « en dehors » : utilise ' + c('||') + '.');
          return;
        }
        if (n.op === '||' && covers(a, b)) {
          var neqs = a.neq != null && b.neq != null;
          addAlways(ctx, n, true, neqs ? c(a.sym.name) + ' ne peut pas valoir ' + a.neq + ' ET ' + b.neq + ' à la fois, donc l\'un des deux ' + c('!=') + ' est toujours vrai : avec ' + c('||') + ', la condition est <strong>toujours vraie</strong>.'
            : 'Tout nombre vérifie ' + c(src(ctx, a.node)) + ' ou ' + c(src(ctx, b.node)) + ' : avec ' + c('||') + ', la condition est <strong>toujours vraie</strong>.',
            neqs ? '« Ni ' + a.neq + ' ni ' + b.neq + ' » s\'écrit avec ' + c('&&') + ' : ' + c(fixLine(ctx, n.line, n.col, n.endCol, src(ctx, n).replace(/\|\|/g, '&&'))) + '.' : 'Vérifie les bornes, ou utilise ' + c('&&') + ' pour « entre les deux ».');
          return;
        }
      }
    });
  });
  function addAlways(ctx, n, val, expl, corr) {
    add(ctx, {
      code: 'L028', severity: 'warning', at: n,
      message: 'Condition toujours ' + (val ? 'vraie' : 'fausse') + ' : ' + src(ctx, n).replace(/\s+/g, ' '),
      explication: expl + (val ? ' Le bloc s\'exécute donc à chaque fois, quelle que soit la saisie.' : ' Le bloc ne s\'exécute donc jamais.'),
      correction: corr || 'Vérifie la condition : tu as sûrement voulu comparer avec autre chose.',
      exemple: { faux: 'if (choix != 1 || choix != 2)   // toujours vrai', juste: 'if (choix != 1 && choix != 2)   // ni 1, ni 2' },
      lien: '#conditions-pieges'
    });
  }
  rule(function L037(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'If') return;
      var p = ctx.parent.get(n);
      if (p && p.kind === 'If' && p['else'] === n) return;
      var prev = [], cur = n;
      while (cur && cur.kind === 'If') {
        var a = atomOf(cur.cond);
        if (a) {
          for (var i = 0; i < prev.length; i++) {
            if (prev[i].sym === a.sym && subset(a, prev[i])) {
              add(ctx, {
                code: 'L037', severity: 'warning', at: cur.cond,
                message: 'Ce else if n\'est jamais atteint : ' + src(ctx, a.node) + ' est déjà couvert par ' + src(ctx, prev[i].node),
                explication: 'Dans une chaîne ' + c('if / else if') + ', C# s\'arrête à la <strong>première</strong> condition vraie. Toute valeur qui vérifie ' + c(src(ctx, a.node)) + ' vérifie déjà ' + c(src(ctx, prev[i].node)) + ' (ligne ' + prev[i].node.line + ') : ce bloc ne s\'exécute jamais.',
                correction: 'Mets les conditions les plus strictes en premier (ex. du plus grand au plus petit : ' + c('>= 6') + ', puis ' + c('>= 5') + ', puis ' + c('>= 4') + ').',
                exemple: { faux: 'if (note >= 4) { … }\nelse if (note >= 5) { … }   // jamais atteint', juste: 'if (note >= 5) { … }\nelse if (note >= 4) { … }' },
                lien: '#conditions-pieges'
              });
              break;
            }
          }
          prev.push(a);
        }
        cur = cur['else'];
      }
    });
  });

  // ---------- L029 : Thread.Sleep en secondes / énorme ----------
  rule(function L029(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Call' || callName(n) !== 'Thread.Sleep' || n.args.length !== 1) return;
      var v = constOf(n.args[0].expr);
      if (typeof v !== 'number') return;
      var a = n.args[0].expr;
      if (v > 0 && v <= 10) {
        add(ctx, {
          code: 'L029', severity: 'info', at: a,
          message: 'Thread.Sleep(' + v + ') attend ' + v + ' millisecondes, pas ' + v + ' secondes',
          explication: 'La valeur de ' + c('Thread.Sleep') + ' est en <strong>millisecondes</strong> (1000 ms = 1 s). ' + c('Thread.Sleep(' + v + ')') + ' est imperceptible.',
          correction: 'Pour ' + v + ' seconde' + (v > 1 ? 's' : '') + ' : ' + c(fixLine(ctx, a.line, a.col, a.endCol, String(v * 1000))) + '.',
          exemple: { faux: 'Thread.Sleep(2);      // 2 ms', juste: 'Thread.Sleep(2000);   // 2 secondes' },
          lien: '#console-sleep'
        });
      } else if (v > 60000) {
        add(ctx, {
          code: 'L029', severity: 'info', at: a,
          message: 'Thread.Sleep(' + v + ') bloque le programme ' + Math.round(v / 1000) + ' secondes',
          explication: 'La valeur est en millisecondes : ' + c(String(v)) + ' ms, c\'est plus d\'une minute d\'attente. L\'utilisateur (ou le prof) croira que le programme est planté.',
          correction: 'Quelques centaines de millisecondes suffisent pour un effet (ex. ' + c('Thread.Sleep(500)') + ').',
          exemple: null,
          lien: '#console-sleep'
        });
      }
    });
  });

  // ---------- L030 : texte construit avec += dans une grosse boucle ----------
  rule(function L030(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'For' || !n.cond) return;
      var b = strip(n.cond);
      if (!b || b.kind !== 'Binary' || !/^(<|<=)$/.test(b.op)) return;
      var v = constOf(b.right);
      if (typeof v !== 'number' || v < 1000) return;
      var hit = find(n.body, function (x) { return x.kind === 'Assign' && x.op === '+=' && x.target.type === 'string'; }, true)[0];
      if (!hit) return;
      add(ctx, {
        code: 'L030', severity: 'info', at: hit,
        message: 'Texte allongé avec += dans une boucle de ' + v + ' tours (lent)',
        explication: 'Un string est immuable : chaque ' + c('+=') + ' recopie tout le texte dans une nouvelle chaîne. Sur des milliers de tours, ça devient très lent.',
        correction: 'Pour un gros texte, utilise ' + c('StringBuilder') + ' (' + c('sb.Append(…)') + '), ou affiche directement avec ' + c('Console.Write') + '.',
        exemple: null,
        lien: '#string-methodes-construire'
      });
    });
  });

  // ---------- L031 / L032 : texte[0] ou Substring sur une saisie sans vérifier la longueur ----------
  function lengthGuarded(ctx, s, scope) {
    return some(scope, function (x) {
      if (x.kind === 'Member' && x.name === 'Length' && symOf(x.object) === s) return true;
      if (x.kind === 'Call' && /^string\.(IsNullOrEmpty|IsNullOrWhiteSpace)$/.test(callName(x) || '') && x.args[0] && symOf(x.args[0].expr) === s) return true;
      if (x.kind === 'Binary' && (x.op === '==' || x.op === '!=') && (symOf(x.left) === s || symOf(x.right) === s) && (constOf(x.left) === '' || constOf(x.right) === '' || src(ctx, x).indexOf('string.Empty') >= 0)) return true;
      if (x.kind === 'Call' && /^(string|List|Array)\.\w+$/.test(callName(x) || '') === false && false) return true;
      return false;
    });
  }
  rule(function L031(ctx) {
    var done = new Set();
    walk(ctx.ast, function (n) {
      var objE = null, kind = null;
      if (n.kind === 'Index' && n.indices.length === 1 && n.object.type === 'string') { objE = n.object; kind = 'index'; }
      else if (n.kind === 'Call' && callName(n) === 'string.Substring') { objE = calleeObject(n); kind = 'substring'; }
      if (!objE) return;
      var direct = isReadLine(objE);
      var s = symOf(objE);
      if (!direct && !(s && anyInputString(ctx, s))) return;
      if (s) {
        if (done.has(s)) return;
        var scope = enclosingFn(ctx, n) || ctx.ast;
        if (lengthGuarded(ctx, s, scope)) return;
        // index variable (boucle sur la longueur) : pas concerné
        if (kind === 'index' && !isNumLit(n.indices[0])) return;
        done.add(s);
      }
      var name = s ? s.name : 'Console.ReadLine()';
      if (kind === 'index') {
        var idx = constOf(n.indices[0]);
        add(ctx, {
          code: 'L031', severity: 'warning', at: n,
          message: src(ctx, n) + ' plante si l\'utilisateur appuie juste sur Entrée',
          explication: 'Si la saisie est vide (' + c('""') + '), ' + c(name + '[' + (idx == null ? 'i' : idx) + ']') + ' n\'existe pas → <strong>IndexOutOfRangeException</strong>. Il suffit que l\'utilisateur appuie sur Entrée sans rien taper.',
          correction: 'Redemande tant que la saisie est vide : ' + c('while (' + name + '.Length == 0) { ' + name + ' = Console.ReadLine(); }') + ' (ou teste ' + c('string.IsNullOrEmpty(' + name + ')') + ').',
          exemple: { faux: 'string saisie = Console.ReadLine();\nchar lettre = saisie[0];   // plante si vide', juste: 'string saisie;\ndo\n{\n    saisie = (Console.ReadLine() ?? "").Trim();\n} while (saisie.Length == 0);\nchar lettre = saisie[0];' },
          lien: '#string-methodes-index'
        });
      } else {
        add(ctx, {
          code: 'L032', severity: 'info', at: n,
          message: 'Substring sur une saisie sans vérifier sa longueur',
          explication: c('Substring') + ' plante (<strong>ArgumentOutOfRangeException</strong>) si le texte est plus court que demandé. Une saisie de l\'utilisateur peut avoir n\'importe quelle longueur, même 0.',
          correction: 'Vérifie d\'abord : ' + c('if (' + name + '.Length >= …)') + ' avant d\'appeler ' + c(src(ctx, n)) + '.',
          exemple: { faux: 'string code = Console.ReadLine();\nstring debut = code.Substring(0, 3);', juste: 'string code = Console.ReadLine();\nif (code.Length >= 3)\n{\n    string debut = code.Substring(0, 3);\n}' },
          lien: '#string-methodes-substring'
        });
      }
    });
  });

  // ---------- L033 : valeur d'un TryParse jamais utilisée ----------
  rule(function L033(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Call' || !/\.TryParse$/.test(callName(n) || '')) return;
      n.args.forEach(function (a) {
        var s = a.outDecl ? a.outDecl.sym : null;
        if (!s || s.name === '_') return;
        var pr = ctx.parent.get(n);
        while (pr && (pr.kind === 'Paren' || (pr.kind === 'Unary' && pr.op === '!') || (pr.kind === 'Binary' && (pr.op === '&&' || pr.op === '||')))) pr = ctx.parent.get(pr);
        // seulement dans une condition (if / while) : return TryParse(…) ou WriteLine(TryParse(…)) = simple test
        if (!pr || !/^(If|While|DoWhile|For)$/.test(pr.kind)) return;
        if (readsOf(ctx, s).length) return;
        if (hasDiag(ctx, ['CS0168', 'CS0219'], s.line)) return;
        var at = a.outDecl;
        add(ctx, {
          code: 'L033', severity: 'warning', at: { line: at.line, col: at.col, endLine: at.line, endCol: at.col + s.name.length },
          message: 'Le nombre converti (' + s.name + ') n\'est jamais utilisé',
          explication: c(callName(n)) + ' range le nombre tapé dans ' + c(s.name) + ', mais ' + c(s.name) + ' n\'est lu nulle part : le programme vérifie la saisie… puis l\'oublie et continue avec une autre valeur.',
          correction: 'Utilise vraiment ' + c(s.name) + ' dans la suite (ex. ' + c('taux = ' + s.name + ';') + '), sinon la saisie ne sert à rien.',
          exemple: { faux: 'double tva = 8.1;\nif (double.TryParse(Console.ReadLine(), out double tauxSaisi))\n{\n    Console.WriteLine("OK");\n}\n// ... le calcul utilise toujours tva', juste: 'double tva = 8.1;\nif (double.TryParse(Console.ReadLine(), out double tauxSaisi))\n{\n    tva = tauxSaisi;   // on garde la valeur tapée\n}' },
          lien: '#conversions-tryparse-if'
        });
      });
    });
  });

  // ---------- L035 : paramètre écrasé avant d'être lu ----------
  rule(function L035(ctx) {
    ctx.fns.forEach(function (f) {
      if (!f.body) return;
      f.params.forEach(function (p) {
        if (p.modifier || !p.sym) return;
        var events = [];
        readsOf(ctx, p.sym).forEach(function (r) { events.push({ node: r.node, w: false }); });
        writesOf(ctx, p.sym).forEach(function (w) { if (w.kind === 'assign') events.push({ node: w.node, w: true, val: w.value }); });
        if (!events.length) return;
        events.sort(function (a, b) { return a.node.line - b.node.line || a.node.col - b.node.col; });
        var e0 = events[0];
        if (!e0.w || (e0.val && readsIn(e0.val).has(p.sym))) return;
        // l'écriture doit être au premier niveau du corps (pas dans un if)
        var st = ctx.parent.get(e0.node);
        if (!st || st.kind !== 'ExprStmt' || f.body.body.indexOf(st) < 0) return;
        add(ctx, {
          code: 'L035', severity: 'warning', at: e0.node.target,
          message: 'Le paramètre ' + p.name + ' est écrasé avant d\'être lu : la valeur passée par l\'appelant ne sert à rien',
          explication: 'Quand on appelle ' + c(f.name + '(…)') + ', la valeur donnée arrive dans ' + c(p.name) + '. Ici, la première chose que fait la fonction est de la remplacer (' + c(src(ctx, e0.node)) + ') : le paramètre est inutile et trompeur.',
          correction: 'Enlève le paramètre et déclare une variable locale à la place : ' + c((p.typeRef ? p.typeRef.text : 'var') + ' ' + p.name + ' = ' + src(ctx, e0.node.value) + ';') + '.',
          exemple: { faux: 'bool Recommencer(char reponse)\n{\n    reponse = DemanderCaractere("Recommencer ?");\n    return reponse == \'o\';\n}', juste: 'bool Recommencer()\n{\n    char reponse = DemanderCaractere("Recommencer ?");\n    return reponse == \'o\';\n}' },
          lien: '#fonctions-parametres'
        });
      });
    });
  });

  // ---------- L036 : x = x; ----------
  rule(function L036(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Assign' || n.op !== '=') return;
      var a = src(ctx, n.target).replace(/\s+/g, ''), b = src(ctx, n.value).replace(/\s+/g, '');
      if (!a || a !== b || !/^[\w.\[\]]+$/.test(a)) return;
      add(ctx, {
        code: 'L036', severity: 'warning', at: n,
        message: 'La variable est assignée à elle-même : ' + src(ctx, n) + ' ne fait rien',
        explication: c(src(ctx, n)) + ' remet dans ' + c(a) + ' la valeur qu\'il contient déjà. C\'est souvent une faute de frappe (une autre variable était prévue à droite).',
        correction: 'Vérifie le nom à droite du ' + c('=') + ', ou supprime la ligne.',
        exemple: { faux: 'meilleur = meilleur;', juste: 'meilleur = score;' },
        lien: '#variables-reassigner'
      });
    });
  });

  // ---------- L038 : afficher un tableau / une liste directement ----------
  rule(function L038(ctx) {
    var done = new Set();
    walk(ctx.ast, function (n) {
      var e = null;
      if (n.kind === 'Call' && /^Console\.(Write|WriteLine)$/.test(callName(n) || '') && n.args.length === 1) e = n.args[0].expr;
      else if (n.kind === 'Interpolated') { n.parts.forEach(function (p) { if (p.expr && isColl(p.expr.type)) e = p.expr; }); }
      else if (n.kind === 'Binary' && n.op === '+' && n.type === 'string') { if (isColl(n.left.type)) e = n.left; else if (isColl(n.right.type)) e = n.right; }
      e = strip(e);
      if (!e || !isColl(e.type) || done.has(e)) return;
      done.add(e);
      var t = e.type, name = src(ctx, e);
      var shown = /^List</.test(t) ? 'System.Collections.Generic.List`1[…]' : 'System.' + ({ 'int': 'Int32', 'double': 'Double', 'string': 'String', 'bool': 'Boolean', 'long': 'Int64', 'decimal': 'Decimal' }[t.replace(/\[.*$/, '')] || '…') + '[]';
      add(ctx, {
        code: 'L038', severity: 'warning', at: e,
        message: 'Afficher ' + name + ' directement affiche « ' + shown + ' », pas son contenu',
        explication: c('Console.WriteLine') + ' ne sait pas afficher le contenu d\'un ' + (/^List</.test(t) ? 'List' : 'tableau') + ' : il affiche seulement le <strong>nom du type</strong>.',
        correction: 'Affiche les éléments : ' + c('Console.WriteLine(string.Join(", ", ' + name + '));') + ' ou une boucle ' + c('foreach') + '.',
        exemple: { faux: 'int[] notes = { 5, 4, 6 };\nConsole.WriteLine(notes);   // System.Int32[]', juste: 'int[] notes = { 5, 4, 6 };\nConsole.WriteLine(string.Join(", ", notes));   // 5, 4, 6' },
        lien: '#tableaux-afficher'
      });
    });
  });
  function isColl(t) { return !!t && (/\[\]$/.test(t) && t !== 'char[]' || /^List</.test(t)); }

  // ---------- L039 : 'a' + 'b' (deux char additionnés) ----------
  rule(function L039(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Binary' || n.op !== '+' || n.left.type !== 'char' || n.right.type !== 'char') return;
      // parent « réel » : on saute les parenthèses, les arguments et les morceaux d'interpolation
      var p = ctx.parent.get(n);
      while (p && (p.kind === 'Paren' || !p.kind)) p = ctx.parent.get(p);
      var display = p && ((p.kind === 'Call' && /^Console\.(Write|WriteLine)$/.test(callName(p) || '')) || p.kind === 'Interpolated' || (p.kind === 'Binary' && p.type === 'string'));
      if (!display) return;
      add(ctx, {
        code: 'L039', severity: 'warning', at: n,
        message: c2(src(ctx, n)) + ' additionne les codes des caractères : ça affiche un nombre',
        explication: 'Un ' + c('char') + ' est un petit nombre (son code). ' + c('char + char') + ' fait une <strong>addition</strong> : ' + c("'a' + ' '") + ' vaut 129, pas « a ».',
        correction: 'Mets au moins un des deux en string : ' + c('$"{' + src(ctx, n.left) + '}{' + src(ctx, n.right) + '}"') + ' ou ' + c('"" + ' + src(ctx, n.left) + ' + ' + src(ctx, n.right)) + '.',
        exemple: { faux: "Console.WriteLine(lettre + ' ');   // affiche un nombre", juste: 'Console.WriteLine($"{lettre} ");' },
        lien: '#conversions-char-int'
      });
    });
  });

  // ---------- L040 : Environment.Exit dans une boucle / une fonction ----------
  rule(function L040(ctx) {
    var n0 = null;
    walk(ctx.ast, function (n) { if (!n0 && n.kind === 'Call' && callName(n) === 'Environment.Exit' && (enclosingLoop(ctx, n) || enclosingFn(ctx, n))) n0 = n; });
    if (!n0) return;
    add(ctx, {
      code: 'L040', severity: 'info', at: n0,
      message: 'Environment.Exit coupe tout le programme brutalement',
      explication: c('Environment.Exit') + ' arrête immédiatement le programme, n\'importe où. Ça cache la logique (on ne voit plus comment la boucle se termine) et c\'est mal vu au test.',
      correction: 'Sors proprement : mets une variable ' + c('bool continuer') + ' à ' + c('false') + ' (ou ' + c('break;') + ' / ' + c('return;') + ') et laisse le programme arriver à la fin.',
      exemple: { faux: 'if (reponse == "n")\n{\n    Environment.Exit(0);\n}', juste: 'if (reponse == "n")\n{\n    continuer = false;\n}' },
      lien: '#bonnes-pratiques-procedural'
    });
  });

  // ---------- L041 : TryParse raté dans un if, sans redemander ----------
  rule(function L041(ctx) {
    walk(ctx.ast, function (n) {
      if (n.kind !== 'If') return;
      var cnd = strip(n.cond);
      if (!cnd || cnd.kind !== 'Unary' || cnd.op !== '!') return;
      var call = strip(cnd.operand);
      if (!call || !/\.TryParse$/.test(callName(call) || '')) return;
      var outA = call.args.filter(function (a) { return a.modifier === 'out'; })[0];
      if (!outA) return;
      var s = outA.outDecl ? outA.outDecl.sym : symOf(outA.expr);
      if (!s) return;
      if (writesIn(ctx, n.then).has(s) || canExitAny(ctx, n.then)) return;
      if (enclosingLoop(ctx, n) && some(enclosingLoop(ctx, n), function (x) { return x.kind === 'Continue'; })) return;
      var used = readsOf(ctx, s).some(function (r) { return !inside(r.node, n) && before(n, r.node); });
      if (!used) return;
      add(ctx, {
        code: 'L041', severity: 'info', at: n.cond,
        message: 'Saisie invalide signalée mais pas redemandée : ' + s.name + ' vaut 0 ensuite',
        explication: 'Si la conversion rate, le programme affiche un message… puis continue avec ' + c(s.name + ' = 0') + ' : le calcul qui suit sera faux. Un ' + c('if') + ' ne repose pas la question, une boucle oui.',
        correction: 'Remplace le ' + c('if') + ' par un ' + c('while') + ' qui redemande : ' + c('while (!' + src(ctx, call) + ') { … }') + '.',
        exemple: { faux: 'if (!int.TryParse(Console.ReadLine(), out int age))\n{\n    Console.WriteLine("Pas un nombre !");\n}\nConsole.WriteLine(age * 12);   // 0', juste: 'int age;\nwhile (!int.TryParse(Console.ReadLine(), out age))\n{\n    Console.WriteLine("Pas un nombre, recommence :");\n}' },
        lien: '#conversions-tryparse-while'
      });
    });
  });
  function canExitAny(ctx, body) {
    return some(body, function (x) { return x.kind === 'Return' || x.kind === 'Throw' || x.kind === 'Break' || x.kind === 'Continue' || callName(x) === 'Environment.Exit'; }, true);
  }

  // ==================================================================
  //  BONNES PRATIQUES (info)
  // ==================================================================
  // ---------- L050 / L051 : noms ----------
  var VAGUE = /^(truc|trucs|machin|bidule|chose|toto|titi|tata|test|tests|var|variable|abc|aaa|xxx|data|valeur|nombre|nb|str|chaine|texte|txt)\d*$|^(var|variable|test|truc|a|b|c|v|x|y|z|n|val|num)\d+$/i;
  function codeLineCount(ctx) {
    if (ctx._cl == null) ctx._cl = ctx.lines.filter(function (l) { return l.trim() && !/^\s*(\/\/|\/\*|\*)/.test(l) && !/^\s*[{}]\s*$/.test(l); }).length;
    return ctx._cl;
  }
  rule(function L050(ctx) {
    var small = codeLineCount(ctx) < 8; // petit extrait : on ne juge pas les noms courts
    var bad = [], badCase = [], badFn = [], shortFns = [];
    var declSyms = [];
    walk(ctx.ast, function (n) {
      if (n.kind === 'VarDecl') {
        var p = ctx.parent.get(n);
        var loopVar = p && p.kind === 'For' && p.init.indexOf(n) >= 0;
        n.declarators.forEach(function (d) { declSyms.push({ name: d.name, at: d, loopVar: loopVar, isConst: n.isConst, sym: d.sym }); });
      } else if (n.kind === 'LocalFunction') {
        if (/^[a-z]/.test(n.name)) badFn.push(n);
        if (n.name.length <= 3 && !/^(Max|Min|Sum|Abs|Imc|Ttc|Tva|Pgcd)$/i.test(n.name)) shortFns.push(n);
      }
    });
    declSyms.forEach(function (v) {
      if (v.isConst) return;
      var nm = v.name;
      if (nm === '_' || v.loopVar) return;
      // i, j, k entiers : noms d'index acceptés partout ; double j (un prix) : non
      var vague = nm.length === 1 ? !(/^[ijk]$/.test(nm) && isInt(v.sym && v.sym.type)) : (VAGUE.test(nm) && !/^(nombre|texte|valeur|nb|chaine)$/i.test(nm));
      if (vague) { if (!small) bad.push(v); }
      else if (/^[A-Z]/.test(nm) && !/^[A-Z0-9_]+$/.test(nm)) badCase.push(v);
    });
    if (bad.length) {
      var v0 = bad[0];
      var names = bad.map(function (b) { return b.name; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
      add(ctx, {
        code: 'L050', severity: 'info', at: v0.at,
        message: 'Nom' + (names.length > 1 ? 's' : '') + ' peu parlant' + (names.length > 1 ? 's' : '') + ' : ' + names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : ''),
        explication: 'Au test, la lisibilité compte : un nom doit dire <strong>ce que contient</strong> la variable. ' + c(v0.name) + ' oblige à relire tout le code pour comprendre. Les seules exceptions admises sont ' + c('i') + ', ' + c('j') + ', ' + c('k') + ' comme compteurs de boucle.',
        correction: 'Renomme avec un nom en camelCase qui explique le rôle : ' + c('age') + ', ' + c('prixTotal') + ', ' + c('nombreEssais') + ', ' + c('reponseUtilisateur') + '…',
        exemple: { faux: 'double a = 8.1;\nint x = int.Parse(s);', juste: 'double tauxTva = 8.1;\nint age = int.Parse(saisie);' },
        lien: '#bonnes-pratiques-nommage', params: { names: names }
      });
    }
    if (shortFns.length) {
      var s0 = shortFns[0], sn = shortFns.map(function (f) { return f.name; });
      add(ctx, {
        code: 'L050', severity: 'info', at: { line: s0.nameLine, col: s0.nameCol, endLine: s0.nameLine, endCol: s0.nameCol + s0.name.length },
        message: 'Nom' + (sn.length > 1 ? 's' : '') + ' de fonction trop court' + (sn.length > 1 ? 's' : '') + ' : ' + sn.slice(0, 6).join(', '),
        explication: 'Une abréviation comme ' + c(s0.name) + ' fait gagner 2 secondes à l\'écriture et en fait perdre 2 minutes à la lecture. Le nom d\'une fonction est un verbe qui dit ce qu\'elle fait.',
        correction: 'Renomme en PascalCase avec un verbe : ' + c('Ecrire') + ', ' + c('EcrireEnRouge') + ', ' + c('RemettreCouleur') + '…',
        exemple: { faux: 'void WL(string t) { Console.WriteLine(t); }', juste: 'void Ecrire(string texte) { Console.WriteLine(texte); }' },
        lien: '#fonctions-nommage'
      });
    }
    if (badCase.length) {
      var w0 = badCase[0];
      var nms = badCase.map(function (b) { return b.name; });
      add(ctx, {
        code: 'L051', severity: 'info', at: w0.at,
        message: 'Variable' + (nms.length > 1 ? 's' : '') + ' en PascalCase : ' + nms.slice(0, 5).join(', ') + ' (convention : camelCase)',
        explication: 'Convention du cours (et de C#) : les <strong>variables</strong> en camelCase (' + c('prixTotal') + '), les <strong>fonctions</strong> en PascalCase (' + c('CalculerTotal') + '). Une majuscule au début fait croire à une fonction ou un type.',
        correction: 'Renomme ' + c(w0.name) + ' en ' + c(w0.name.charAt(0).toLowerCase() + w0.name.slice(1)) + ' (clic droit → Renommer dans Visual Studio pour changer partout).',
        exemple: { faux: 'int Corespendance = 0;\ndouble Resultat = a + b;', juste: 'int correspondances = 0;\ndouble resultat = a + b;' },
        lien: '#variables-nommage'
      });
    }
    if (badFn.length) {
      var f0 = badFn[0];
      var fn = badFn.map(function (f) { return f.name; });
      add(ctx, {
        code: 'L051', severity: 'info', at: { line: f0.nameLine, col: f0.nameCol, endLine: f0.nameLine, endCol: f0.nameCol + f0.name.length },
        message: 'Fonction' + (fn.length > 1 ? 's' : '') + ' en camelCase : ' + fn.slice(0, 5).join(', ') + ' (convention : PascalCase)',
        explication: 'En C#, les noms de <strong>fonctions</strong> commencent par une majuscule (' + c('AfficherMenu') + ', ' + c('DemanderNombre') + '), les variables par une minuscule. Un verbe à l\'infinitif dit ce que fait la fonction.',
        correction: 'Renomme ' + c(f0.name) + ' en ' + c(f0.name.charAt(0).toUpperCase() + f0.name.slice(1)) + '.',
        exemple: { faux: 'bool recommencee(char r) { … }', juste: 'bool VeutRecommencer() { … }' },
        lien: '#fonctions-nommage'
      });
    }
  });

  // ---------- L052 : nombres magiques répétés ----------
  rule(function L052(ctx) {
    var groups = {};
    function visit(n) {
      if (!isObj(n)) return;
      if (n.kind === 'VarDecl' && n.isConst) return;
      if (n.kind === 'ArrayInit' || n.kind === 'Collection' || n.kind === 'Index' || n.kind === 'Interpolated' || n.kind === 'SwitchExpr') return;
      if (n.kind === 'Switch') { visit(n.expr); n.sections.forEach(function (s) { s.body.forEach(visit); }); return; }
      if (n.kind === 'Call') {
        var cn = callName(n) || '';
        if (/^(Thread\.Sleep|Console\.\w+|Math\.Round|string\.\w+|\w+\.ToString|\w+\.Substring|\w+\.PadLeft|\w+\.PadRight)$/.test(cn)) return;
      }
      if (n.kind === 'Literal' && (n.valueKind === 'int' || n.valueKind === 'double' || n.valueKind === 'decimal') && typeof n.value === 'number') {
        var v = n.value;
        if (v >= -1 && v <= 2 || v === 10 || v === 100 || v === 1000 || v === 0.5) return;
        var key = String(v);
        (groups[key] = groups[key] || []).push(n);
        return;
      }
      children(n).forEach(visit);
    }
    visit(ctx.ast);
    var keys = Object.keys(groups).filter(function (k) { return groups[k].length >= 2; });
    keys.sort(function (a, b) { return groups[b].length - groups[a].length; });
    var shown = 0;
    keys.forEach(function (k) {
      var g = groups[k];
      var frac = Math.floor(Number(k)) !== Number(k);
      if (!frac && g.length < 4) return;
      if (shown++ >= 2) return;
      add(ctx, {
        code: 'L052', severity: 'info', at: g[0],
        message: 'Le nombre ' + k + ' est écrit ' + g.length + ' fois (lignes ' + listLines(g.map(function (x) { return x.line; })) + ') : fais-en une constante',
        explication: 'Un « nombre magique » répété est difficile à comprendre (que veut dire ' + c(k) + ' ?) et à modifier : si la valeur change, il faut la corriger partout sans en oublier.',
        correction: 'Déclare une constante en haut du programme, avec un nom clair : ' + c('const ' + (frac ? 'double' : 'int') + ' ' + (frac ? 'TAUX_TVA' : 'NB_ESSAIS_MAX') + ' = ' + k + ';') + ', puis utilise ce nom partout.',
        exemple: { faux: 'double ttc = prix + prix * 8.1 / 100;\nConsole.WriteLine($"TVA 8.1 % : {prix * 8.1 / 100}");', juste: 'const double TAUX_TVA = 8.1;\ndouble ttc = prix + prix * TAUX_TVA / 100;' },
        lien: '#bonnes-pratiques-constantes'
      });
    });
  });

  // ---------- L053 : code dupliqué (nb1, nb2, nb3…) ----------
  function normStmt(ctx, st) {
    var t = src(ctx, st);
    var idDigits = [];
    t = t.replace(/\$?@?"(?:[^"\\\n]|\\.)*"/g, 'S').replace(/'(?:[^'\\\n]|\\.)'/g, 'C');
    t = t.replace(/\/\/[^\n]*/g, '');
    t = t.replace(/\b([A-Za-z_À-ÿ][\wÀ-ÿ]*?)(\d+)\b/g, function (m, a, d) { idDigits.push(a + d); return a + '#'; });
    t = t.replace(/\b\d+(\.\d+)?\b/g, 'N').replace(/\s+/g, ' ').trim();
    return { norm: t, ids: idDigits.join(',') };
  }
  rule(function L053(ctx) {
    var hits = 0;
    walk(ctx.ast, function (n) {
      var lists = [];
      if (n.kind === 'Block' || n.kind === 'Program') lists.push(n.body);
      lists.forEach(function (list) {
        var i = 0;
        while (i < list.length) {
          var a = list[i];
          if (!a || a.kind === 'LocalFunction' || a.kind === 'Empty') { i++; continue; }
          var na = normStmt(ctx, a), j = i + 1, idsSet = [na.ids];
          while (j < list.length && list[j].kind !== 'LocalFunction') {
            var nb = normStmt(ctx, list[j]);
            if (nb.norm !== na.norm) break;
            idsSet.push(nb.ids); j++;
          }
          var run = j - i;
          var distinctIds = idsSet.filter(function (x, k, arr) { return x && arr.indexOf(x) === k; }).length;
          if (run >= 3 && distinctIds >= run && hits < 3) {
            hits++;
            var last = list[j - 1];
            add(ctx, {
              code: 'L053', severity: 'info', at: { line: a.line, col: a.col, endLine: a.line, endCol: a.line === a.endLine ? a.endCol : a.col + 1 },
              message: plur(run, 'instruction', 'instructions') + ' presque identiques à la suite (lignes ' + a.line + ' à ' + last.endLine + ') : utilise un tableau et une boucle',
              explication: 'Les lignes ne diffèrent que par un numéro (' + c(idsSet.slice(0, 3).join(' / ').replace(/,/g, ', ')) + '…). Copier-coller du code le rend long, et une correction doit être faite ' + run + ' fois (on en oublie toujours une).',
              correction: 'Range les valeurs dans un tableau et fais une boucle ' + c('for') + ' : ' + c('int[] nombres = new int[' + run + '];') + ' puis ' + c('for (int i = 0; i < nombres.Length; i++) { nombres[i] = …; }') + '.',
              exemple: { faux: 'int nb1 = DemanderNombre("1er nombre");\nint nb2 = DemanderNombre("2e nombre");\nint nb3 = DemanderNombre("3e nombre");', juste: 'int[] nombres = new int[3];\nfor (int i = 0; i < nombres.Length; i++)\n{\n    nombres[i] = DemanderNombre($"Nombre {i + 1}");\n}' },
              lien: '#boucles-avance-euromillions'
            });
          }
          i = Math.max(j, i + 1);
        }
      });
    });
  });

  // ---------- L054 : fonction trop longue / pas de fonction ----------
  rule(function L054(ctx) {
    ctx.fns.forEach(function (f) {
      var len = f.endLine - f.line + 1;
      if (len <= 40) return;
      add(ctx, {
        code: 'L054', severity: 'info', at: { line: f.nameLine, col: f.nameCol, endLine: f.nameLine, endCol: f.nameCol + f.name.length },
        message: 'La fonction ' + f.name + ' fait ' + len + ' lignes : découpe-la',
        explication: 'Une fonction devrait faire <strong>une seule chose</strong> et tenir sur un écran (≈ 20-30 lignes). Au-delà, elle est difficile à lire, à tester et à corriger.',
        correction: 'Repère les étapes (saisie, calcul, affichage…) et fais-en des fonctions séparées appelées par ' + c(f.name) + '.',
        exemple: null,
        lien: '#fonctions-decouper'
      });
    });
    if (ctx.fns.length) return;
    var nonEmpty = ctx.lines.filter(function (l) { return l.trim() && !/^\s*\/\//.test(l); }).length;
    var loops = find(ctx.ast, function (n) { return n.kind === 'While' && /\.TryParse$/.test(callName(strip(n.cond).kind === 'Unary' ? strip(n.cond).operand : n.cond) || ''); });
    if (nonEmpty < 40 || loops.length < 2) return;
    add(ctx, {
      code: 'L054', severity: 'info', at: loops[1].cond,
      message: 'La même saisie validée est écrite ' + loops.length + ' fois : fais-en une fonction',
      explication: 'La boucle ' + c('while (!…TryParse(…))') + ' est copiée ' + loops.length + ' fois (lignes ' + listLines(loops.map(function (l) { return l.line; })) + '). Au test, on attend un programme découpé en fonctions (procédural).',
      correction: 'Écris une fonction ' + c('int DemanderEntier(string question)') + ' qui pose la question, valide avec TryParse et ' + c('return') + ' le nombre, puis appelle-la.',
      exemple: { faux: 'Console.WriteLine("Âge ?");\nwhile (!int.TryParse(Console.ReadLine(), out age)) { … }\nConsole.WriteLine("Taille ?");\nwhile (!int.TryParse(Console.ReadLine(), out taille)) { … }', juste: 'int age = DemanderEntier("Âge ?");\nint taille = DemanderEntier("Taille ?");' },
      lien: '#lib-get-int'
    });
  });

  // ---------- L055 : commentaires ----------
  rule(function L055(ctx) {
    var codeLines = ctx.lines.filter(function (l) { return l.trim() && !/^\s*(\/\/|\/\*|\*)/.test(l) && !/^\s*[{}]\s*$/.test(l); }).length;
    var comments = ctx.ast.comments || [];
    if (codeLines > 20 && !comments.length) {
      add(ctx, {
        code: 'L055', severity: 'info', line: 1, col: 1, endLine: 1, endCol: 2,
        message: 'Aucun commentaire dans un programme de ' + codeLines + ' lignes',
        explication: 'Au test, les commentaires font partie de l\'évaluation : un commentaire court avant chaque étape (saisie, calcul, affichage) et avant chaque fonction aide le lecteur à suivre.',
        correction: 'Ajoute un ' + c('// …') + ' qui dit <strong>pourquoi</strong> / quelle étape, pas ce que fait chaque ligne (ex. ' + c('// Saisie des 3 notes') + ').',
        exemple: { faux: 'int total = 0;\nfor (int i = 0; i < notes.Length; i++)', juste: '// Calcul de la moyenne des notes\nint total = 0;\nfor (int i = 0; i < notes.Length; i++)' },
        lien: '#bonnes-pratiques-commentaires'
      });
      return;
    }
    if (codeLines <= 30 || ctx.fns.length < 3) return;
    var cl = {};
    comments.forEach(function (cm) { cl[cm.line] = 1; if (cm.block) for (var k = cm.line; k <= (cm.endLine || cm.line); k++) cl[k] = 1; });
    var missing = ctx.fns.filter(function (f) {
      for (var l = f.line - 1; l >= Math.max(1, f.line - 3); l--) { if (cl[l]) return false; if (lineText(ctx, l).trim() && !cl[l]) return true; }
      return !cl[f.line];
    });
    if (missing.length < ctx.fns.length) return; // seulement si AUCUNE fonction n'est commentée
    var f0 = missing[0];
    add(ctx, {
      code: 'L055', severity: 'info', at: { line: f0.nameLine, col: f0.nameCol, endLine: f0.nameLine, endCol: f0.nameCol + f0.name.length },
      message: plur(missing.length, 'fonction', 'fonctions') + ' sans commentaire d\'en-tête : ' + missing.slice(0, 4).map(function (f) { return f.name; }).join(', ') + (missing.length > 4 ? '…' : ''),
      explication: 'Une ligne au-dessus de chaque fonction qui dit ce qu\'elle fait (et ce qu\'elle renvoie) rend le programme beaucoup plus clair pour le correcteur.',
      correction: 'Ajoute par ex. ' + c('// Demande un nombre entier et redemande tant que la saisie est invalide') + ' au-dessus de ' + c(f0.name) + '.',
      exemple: null,
      lien: '#bonnes-pratiques-commentaires'
    });
  });

  // ---------- L056 : indentation incohérente ----------
  function vcol(line, col) { var v = 0; for (var i = 0; i < col - 1 && i < line.length; i++) v = line[i] === '\t' ? (Math.floor(v / 4) + 1) * 4 : v + 1; return v; }
  function indentOf(ctx, l) { var t = lineText(ctx, l); var m = /^[ \t]*/.exec(t)[0]; return vcol(t, m.length + 1); }
  function firstOnLine(ctx, n) { var t = lineText(ctx, n.line); return /^\s*$/.test(t.slice(0, n.col - 1)); }
  rule(function L056(ctx) {
    var bad = [];
    walk(ctx.ast, function (n) {
      var lists = [], parentIndent = null;
      if (n.kind === 'Program') lists.push(n.body);
      else if (n.kind === 'Block') {
        lists.push(n.body);
        var owner = ctx.parent.get(n);
        var ownerLine = owner && owner.kind !== 'Block' && owner.kind !== 'Program' ? owner.line : n.line;
        if (owner && owner.kind === 'If' && owner['else'] === n) ownerLine = n.line; // else { : ligne de l'accolade
        if (owner && owner.kind === 'Try') ownerLine = n.line;
        parentIndent = Math.min(indentOf(ctx, ownerLine), indentOf(ctx, n.line));
        if (n.line === n.endLine) return; // bloc sur une ligne
      } else if (n.kind === 'Switch') { n.sections.forEach(function (s) { lists.push(s.body); }); parentIndent = indentOf(ctx, n.line); }
      lists.forEach(function (list) {
        var sts = list.filter(function (s) { return s && s.kind !== 'Empty' && firstOnLine(ctx, s); });
        if (sts.length < 1) return;
        var counts = {};
        sts.forEach(function (s) { var v = vcol(lineText(ctx, s.line), s.col); counts[v] = (counts[v] || 0) + 1; });
        var mode = null;
        Object.keys(counts).forEach(function (k) { if (mode === null || counts[k] > counts[mode]) mode = k; });
        mode = Number(mode);
        sts.forEach(function (s) {
          var v = vcol(lineText(ctx, s.line), s.col);
          if (v !== mode || (parentIndent !== null && v <= parentIndent)) bad.push(s.line);
        });
      });
    });
    if (!bad.length) return;
    bad.sort(function (a, b) { return a - b; });
    var l0 = bad[0];
    add(ctx, {
      code: 'L056', severity: 'info', line: l0, col: 1, endLine: l0, endCol: Math.max(2, lineText(ctx, l0).length + 1),
      message: 'Indentation incohérente (ligne' + (bad.length > 1 ? 's ' : ' ') + listLines(bad) + ')',
      explication: 'Chaque bloc ' + c('{ }') + ' doit décaler son contenu de 4 espaces, et les instructions d\'un même bloc doivent être alignées. Une mauvaise indentation fait croire qu\'une ligne est dans un ' + c('if') + ' ou une boucle alors qu\'elle n\'y est pas.',
      correction: 'Dans Visual Studio : ' + c('Ctrl+K') + ' puis ' + c('Ctrl+D') + ' remet toute l\'indentation en ordre automatiquement.',
      exemple: { faux: 'if (age >= 18)\n{\nConsole.WriteLine("Majeur");\n    Console.WriteLine("Bienvenue");\n}', juste: 'if (age >= 18)\n{\n    Console.WriteLine("Majeur");\n    Console.WriteLine("Bienvenue");\n}' },
      lien: '#bonnes-pratiques-indentation'
    });
  });

  // ---------- L057 : plusieurs instructions sur une ligne ----------
  rule(function L057(ctx) {
    var bad = [];
    walk(ctx.ast, function (n) {
      if (n.kind !== 'Block' && n.kind !== 'Program') return;
      if (n.kind === 'Block' && n.line === n.endLine) return; // { a; b; } compact : toléré
      var list = n.body;
      for (var i = 1; i < list.length; i++) {
        var a = list[i - 1], b = list[i];
        if (!a || !b || a.kind === 'Empty' || b.kind === 'Empty' || a.kind === 'LocalFunction' || b.kind === 'LocalFunction') continue;
        if (b.line === a.endLine) bad.push(b.line);
      }
    });
    if (!bad.length) return;
    add(ctx, {
      code: 'L057', severity: 'info', line: bad[0], col: 1, endLine: bad[0], endCol: Math.max(2, lineText(ctx, bad[0]).length + 1),
      message: 'Plusieurs instructions sur la même ligne (ligne' + (bad.length > 1 ? 's ' : ' ') + listLines(bad) + ')',
      explication: 'Une instruction par ligne rend le code plus lisible et facilite le débogage (le pas à pas et les messages d\'erreur indiquent une ligne).',
      correction: 'Passe à la ligne après chaque ' + c(';') + '.',
      exemple: { faux: 'int a = 5; int b = 3; Console.WriteLine(a + b);', juste: 'int a = 5;\nint b = 3;\nConsole.WriteLine(a + b);' },
      lien: '#structure-instruction-point-virgule'
    });
  });

  // ---------- L058 : orthographe des messages ----------
  var SPELL = [
    [/\bvoullez\b/i, 'voulez'], [/\bvoullez-vous\b/i, 'voulez-vous'], [/\bvennez\b/i, 'venez'], [/\bécriver\b/i, 'écrivez'],
    [/\bdonner[- ]nous\b/i, 'donnez-nous'], [/(?:^|[.!?:\n]\s*)donné (?:le|la|les|un|une|votre|vos)\b/i, 'donnez …'],
    [/\bveillez[- ](?:nous|me|entrer|saisir|donner|taper|choisir)\b/i, 'veuillez …'],
    [/(?:^|[.!?\n]\s*)vous (?!pouvez|devez|allez|avez|êtes|etes|voulez|venez|faites|dites|prenez)[a-zé]{3,}er\b/i, 'vous …ez'],
    [/\bvous arriver\b/i, 'vous arrivez'],
    [/\btu a\b/i, 'tu as'],
    [/\b(?:est|été|sont|êtes) (?!premier|dernier|entier|cher|fier|amer|hier|léger|leger|super|ouvrier|régulier|singulier)[a-zé]{3,}er\b/i, '… é (participe passé)'],
    [/\bmist[eè]re\b/i, 'mystère'], [/\bcoresp[ae]n?dance/i, 'correspondance'], [/\bcorespondance/i, 'correspondance'],
    [/\b(?:le|un|du|au|ce|votre|ton|mon) calcule\b/i, 'calcul'], [/\bcalcule a\b/i, 'calcul à'],
    [/\b(?:avez|ai|as|a) choisis\b/i, 'choisi'],
    [/\b(?:arriv\w*|aller|allez|vais|va|rentre\w*|retour\w*) a (?:l'|la |le |votre |ton |ta |l’)/i, 'à'],
    [/\btres\b/i, 'très'], [/\bprograme\b/i, 'programme'], [/\bmerci de avoir\b/i, 'merci d\'avoir'],
    [/\b(?:deux|trois|quatr|cinqu|six|sept|huit|neuv|dix)ieme\b/i, '…ième'], [/\bfatiguer\b/i, 'fatigué']
  ];
  rule(function L058(ctx) {
    var found = [];
    walk(ctx.ast, function (n) {
      var t = null;
      if (n.kind === 'Literal' && n.valueKind === 'string') t = String(n.value);
      else if (n.kind === 'Interpolated') t = n.parts.map(function (p) { return p.text != null ? p.text : ' … '; }).join('');
      if (!t || !/[a-zA-Zé]{3}/.test(t)) return;
      var sugg = [];
      SPELL.forEach(function (sp) {
        var m = sp[0].exec(t);
        if (!m) return;
        var w = m[0].replace(/^[.!?:\n\s]+/, ''), wl = w.toLowerCase();
        if (sugg.some(function (x) { var xl = x[0].toLowerCase(); return xl.indexOf(wl) >= 0 || wl.indexOf(xl) >= 0; })) return;
        sugg.push([w, sp[1]]);
      });
      if (sugg.length) found.push({ n: n, sugg: sugg });
      if (n.kind === 'Interpolated') return false;
    });
    found.slice(0, 5).forEach(function (f) {
      add(ctx, {
        code: 'L058', severity: 'info', at: f.n,
        message: 'Vérifie l\'orthographe : ' + f.sugg.map(function (s) { return '« ' + s[0] + ' » → « ' + s[1] + ' » ?'; }).join(' ; '),
        explication: 'Les messages affichés sont lus par l\'utilisateur (et par le correcteur). Le détecteur repère quelques fautes fréquentes ; il peut se tromper, relis la phrase.',
        correction: 'Astuce conjugaison : remplace par « prendre / pris ». « Vous arriver » → « vous prenez » → donc « vous arrivez » ; « il est fatiguer » → « il est pris » → « fatigué ».',
        exemple: { faux: 'Console.WriteLine("Vous arriver a l\'heure");', juste: 'Console.WriteLine("Vous arrivez à l\'heure");' },
        lien: '#erreurs-eleve'
      });
    });
  });

  // ---------- L059 : valeur calculée jamais utilisée ----------
  rule(function L059(ctx) {
    if (codeLineCount(ctx) < 12) return; // petit extrait de démonstration
    var count = 0;
    var syms = (ctx.ast.checker && ctx.ast.checker.allSyms) || [];
    syms.forEach(function (s) {
      if (s.kind !== 'local' || s.isForeach || s.isCatch || s.isOutDecl || s.isPattern || s.name === '_') return;
      if (readsOf(ctx, s).length || (s.reads && s.reads > 0)) return;
      var ws = writesOf(ctx, s);
      if (!ws.length || ws.every(function (w) { return w.kind === 'init' && !w.value; })) return;
      if (hasDiag(ctx, ['CS0168', 'CS0219'], s.line)) return;
      if (ws.some(function (w) { return w.kind === 'element' || w.kind === 'decon'; })) return;
      if (count++ >= 3) return;
      add(ctx, {
        code: 'L059', severity: 'info', line: s.line, col: s.col, endLine: s.line, endCol: s.col + s.name.length,
        message: 'La valeur de ' + s.name + ' est calculée mais jamais utilisée',
        explication: c(s.name) + ' reçoit une valeur, mais n\'est jamais lue ensuite (ni affichée, ni utilisée dans un calcul ou une condition). Soit elle est inutile, soit tu as oublié de l\'afficher / de l\'utiliser.',
        correction: 'Utilise ' + c(s.name) + ' (ex. ' + c('Console.WriteLine(' + s.name + ');') + ') ou supprime la variable.',
        exemple: { faux: 'double moyenne = total / 3.0;\nConsole.WriteLine("Fini");', juste: 'double moyenne = total / 3.0;\nConsole.WriteLine($"Moyenne : {moyenne:F2}");' },
        lien: '#erreurs-logique-2'
      });
    });
  });

  // ==================================================================
  //  Point d'entrée
  // ==================================================================
  CS.lint = function (ast, code, diagnostics) {
    var out = [];
    if (!ast || typeof ast !== 'object' || !Array.isArray(ast.body)) return out;
    code = String(code == null ? (ast.source || '') : code).replace(/\r\n?/g, '\n');
    var ctx;
    try { ctx = buildCtx(ast, code, Array.isArray(diagnostics) ? diagnostics : []); } catch (e) { return out; }
    ctx.authorKnowsParse = (ast.comments || []).some(function (cm) { return /plante|crash|FormatException/i.test(cm.text || ''); });
    RULES.forEach(function (r) {
      var before = ctx.items.length;
      try { r(ctx); } catch (e) { ctx.items.length = before; /* une règle qui plante ne casse pas les autres */ }
    });
    // pas de doublon avec le compilateur : on ignore les lignes qui ont une erreur
    var errLines = {};
    ctx.diags.forEach(function (d) { if (d && d.severity === 'error') for (var l = d.line; l <= (d.endLine || d.line); l++) errLines[l] = 1; });
    var seen = {};
    ctx.items.forEach(function (it) {
      if (errLines[it.line]) return;
      var k = it.code + '|' + it.line + '|' + it.col;
      if (seen[k]) return;
      seen[k] = 1;
      out.push(it);
    });
    out.sort(function (a, b) { return a.line - b.line || a.col - b.col; });
    return out;
  };
  CS.lint.rules = RULES.length;
})();
