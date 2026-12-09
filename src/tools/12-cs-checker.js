// =====================================================================
//  Moteur C# du site — 3/4 : vérificateur (portées, types, diagnostics)
//  CS.analyze(code) → { ast, diagnostics }
//  Enrichit l'AST : .type sur chaque expression, Name.ref, Member.member,
//  Call.target, VarDecl.varType, Foreach.varType, constValue (expressions constantes).
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};
  var NB = ' ';

  function hide(o, k, v) { Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: false }); return v; }

  // ---------- distance de Levenshtein (suggestions) ----------
  function lev(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
      var c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  function suggest(name, candidates) {
    var best = null, bestD = 1e9, low = name.toLowerCase();
    candidates.forEach(function (c) {
      if (c === name || !c) return;
      var d = c.toLowerCase() === low ? 0.5 : lev(name, c);
      if (d < bestD) { bestD = d; best = c; }
    });
    var max = name.length <= 3 ? 1 : name.length <= 6 ? 2 : 3;
    return bestD <= max ? best : null;
  }
  CS.levenshtein = lev;
  CS.suggestName = suggest;

  function Checker(ast, diags, code) {
    this.ast = ast;
    this.diags = diags;
    this.code = code;
    this.T = CS.types;
    this.symId = 0;
    this.allSyms = [];
    this.allFns = [];
  }
  var C = Checker.prototype;

  // ---------- diagnostics ----------
  C.err = function (code, msg, node, params, endNode) {
    var e = endNode || node;
    this.diags.push({ severity: 'error', code: code, message: msg, line: node.line, col: node.col, endLine: e.endLine, endCol: e.endCol, params: params || {} });
  };
  C.warn = function (code, msg, node, params, endNode) {
    var e = endNode || node;
    this.diags.push({ severity: 'warning', code: code, message: msg, line: node.line, col: node.col, endLine: e.endLine, endCol: e.endCol, params: params || {} });
  };
  function at(line, col, endLine, endCol) { return { line: line, col: col, endLine: endLine, endCol: endCol }; }
  C.nameSpan = function (fn) { return at(fn.nameLine, fn.nameCol, fn.nameLine, fn.nameEndCol || (fn.nameCol + fn.name.length)); };
  C.disp = function (t, q) { return this.T.display(t, q); };

  // ---------- portées ----------
  function Scope(parent, fn, kind) {
    this.parent = parent; this.fn = fn; this.kind = kind || 'block';
    this.vars = Object.create(null); this.list = [];
    this.loop = parent && kind !== 'function' ? parent.loop : 0;
    this.sw = parent && kind !== 'function' ? parent.sw : 0;
  }
  C.newSym = function (o) {
    o.id = ++this.symId; o.reads = 0; o.writes = []; o.jsName = 'v' + o.id + '_' + String(o.name).replace(/[^A-Za-z0-9_]/g, '_');
    this.allSyms.push(o);
    return o;
  };
  C.declare = function (scope, sym, node) {
    // CS0128 : même portée ; CS0136 : portée englobante (jusqu'à la fonction)
    if (scope.vars[sym.name]) {
      this.err('CS0128', 'Une variable ou une fonction locale nommée \'' + sym.name + '\' est déjà définie dans cette portée', node, { name: sym.name });
      sym.duplicate = true;
      scope.list.push(sym);
      return sym;
    }
    var s = scope.parent;
    if (scope.kind !== 'function') {
      while (s) {
        if (s.vars[sym.name] && s.vars[sym.name].kind !== 'function') {
          this.err('CS0136', 'Impossible de déclarer une variable locale ou un paramètre nommé \'' + sym.name + '\' dans cette portée, car ce nom est utilisé dans une portée locale englobante pour définir une variable locale ou un paramètre', node, { name: sym.name });
          break;
        }
        if (s.kind === 'function') break;
        s = s.parent;
      }
    }
    scope.vars[sym.name] = sym;
    scope.list.push(sym);
    sym.scope = scope;
    return sym;
  };
  // pré-déclaration des variables et fonctions d'un bloc (portée = tout le bloc en C#)
  C.predeclare = function (stmts, scope) {
    var self = this;
    stmts.forEach(function (st) {
      if (!st) return;
      if (st.kind === 'VarDecl') {
        st.declarators.forEach(function (d) {
          var sym = self.newSym({ name: d.name, kind: st.isConst ? 'const' : 'local', type: null, decl: st, declarator: d, line: d.line, col: d.col, fn: scope.fn });
          hide(d, 'sym', sym);
          self.declare(scope, sym, at(d.line, d.col, d.line, d.col + d.name.length));
        });
      } else if (st.kind === 'Deconstruct' && (st.isVar || st.targets.some(function (t) { return t.typeRef; }))) {
        st.targets.forEach(function (tg) {
          if (!tg.name || tg.name === '_') return;
          if (!st.isVar && !tg.typeRef) return;
          var sym = self.newSym({ name: tg.name, kind: 'local', type: null, decl: st, declarator: tg, line: tg.line, col: tg.col, fn: scope.fn });
          hide(tg, 'sym', sym);
          self.declare(scope, sym, at(tg.line, tg.col, tg.line, tg.col + tg.name.length));
        });
      } else if (st.kind === 'LocalFunction') {
        var fsym = self.newSym({ name: st.name, kind: 'function', type: '#method', decl: st, line: st.nameLine, col: st.nameCol, fn: scope.fn });
        hide(st, 'sym', fsym);
        self.declare(scope, fsym, self.nameSpan(st));
        self.resolveSignature(st, scope);
      }
    });
  };
  C.lookup = function (name, scope) {
    var s = scope;
    while (s) { if (s.vars[name]) return s.vars[name]; s = s.parent; }
    return null;
  };
  C.visibleNames = function (scope) {
    var out = [], s = scope;
    while (s) { for (var k in s.vars) out.push(k); s = s.parent; }
    return out;
  };
  function before(a, b) { return a.line < b.line || (a.line === b.line && a.col < b.col); }

  // ---------- types écrits ----------
  C.resolveTypeRef = function (tr, allowVar) {
    var T = this.T;
    if (!tr) return '#error';
    if (tr.name === '#error') return '#error';
    var base;
    if (tr.tuple) {
      var self = this;
      var parts = tr.tuple.map(function (e) { return { type: self.resolveTypeRef(e.type), name: e.name }; });
      if (parts.some(function (p) { return p.type === '#error'; })) base = '#error';
      else base = T.tupleType(parts);
    } else if (tr.name === 'var' && allowVar && !tr.args.length && !tr.rank.length) {
      return 'var';
    } else {
      var args = [], self2 = this, bad = false;
      tr.args.forEach(function (a) { var r = self2.resolveTypeRef(a); if (r === '#error') bad = true; args.push(r); });
      if (bad) return '#error';
      base = T.fromName(tr.name, args);
      if (!base) {
        var simple = tr.name.replace(/^System\.(Collections\.Generic\.|Text\.|IO\.|Threading\.)?/, '');
        if (T.UNSUPPORTED_TYPES.hasOwnProperty(simple) && T.UNSUPPORTED_TYPES[simple]) {
          this.err('NS001', CS.NSmsg('le type ' + T.UNSUPPORTED_TYPES[simple], false), tr, { what: simple });
        } else if (tr.name === 'void') {
          base = 'void';
        } else {
          var shown = tr.name + (tr.args.length ? '<' + new Array(tr.args.length).join(',') + '>' : '');
          var sug = suggest(tr.name, ['int', 'string', 'double', 'char', 'bool', 'long', 'float', 'decimal', 'List', 'Random', 'ConsoleKeyInfo', 'ConsoleColor', 'ConsoleKey', 'DateTime', 'TimeSpan', 'Stopwatch', 'Exception', 'var', 'object']);
          this.err('CS0246', 'Le nom de type ou d\'espace de noms \'' + shown + '\' est introuvable (vous manque-t-il une directive using ou une référence d\'assembly' + NB + '?)', at(tr.line, tr.col, tr.line, tr.col + tr.name.length), { name: tr.name, suggestion: sug });
        }
        if (!base) return '#error';
      }
    }
    if (base === '#error') return base;
    if (tr.nullable && T.isValueType(base)) base = base + '?';
    for (var i = tr.rank.length - 1; i >= 0; i--) base = T.arrayOf(base, tr.rank[i]);
    return base;
  };

  // ---------- fonctions locales ----------
  C.resolveSignature = function (fn) {
    if (fn._sigDone) return;
    hide(fn, '_sigDone', true);
    var self = this;
    hide(fn, 'retType', fn.returnType ? this.resolveTypeRef(fn.returnType) : '#error');
    if (fn.returnType && fn.returnType.name === 'var' && !fn.returnType.args.length) {
      this.err('CS0825', 'Le mot clé contextuel \'var\' peut uniquement apparaître dans une déclaration de variable locale ou dans le code de script', fn.returnType);
      fn.retType = '#error';
    }
    fn.params.forEach(function (p) { hide(p, 'ptype', self.resolveTypeRef(p.typeRef)); });
    hide(fn, 'display', fn.name + '(' + fn.params.map(function (p) { return (p.modifier && p.modifier !== 'params' ? p.modifier + ' ' : '') + (p.modifier === 'params' ? 'params ' : '') + self.disp(p.ptype); }).join(', ') + ')');
  };

  // ======================================================================
  //  Programme
  // ======================================================================
  C.check = function () {
    var ast = this.ast;
    var main = { name: 'Programme', decl: null, retType: 'int?main', isMain: true, captures: [], parent: null, isStatic: false };
    this.mainFn = main;
    this.allFns.push(main);
    var scope = new Scope(null, main, 'function');
    hide(ast, 'scope', scope);
    var argsSym = this.newSym({ name: 'args', kind: 'param', type: 'string[]', decl: null, line: 0, col: 0, fn: main, declared: true, isArgs: true });
    scope.vars.args = argsSym;
    this.argsSym = argsSym;
    this.predeclare(ast.body, scope);
    var self = this;
    ast.body.forEach(function (st) { self.stmt(st, scope); });
    hide(ast, 'decls', scope.list.filter(function (s) { return s.kind !== 'function'; }));
    // analyse de flux (affectation définie, chemins de retour, code inaccessible)
    new Flow(this).run();
    this.unusedWarnings();
  };

  C.unusedWarnings = function () {
    var self = this;
    this.allSyms.forEach(function (s) {
      if (s.kind === 'function') {
        if (!s.used && s.decl) self.warn('CS8321', 'La fonction locale \'' + s.name + '\' est déclarée, mais jamais utilisée', self.nameSpan(s.decl), { name: s.name });
        return;
      }
      if (s.kind === 'const' && s.reads === 0 && s.writes.length) { self.warn('CS0219', 'La variable \'' + s.name + '\' est assignée, mais sa valeur n\'est jamais utilisée', at(s.line, s.col, s.line, s.col + s.name.length), { name: s.name }); return; }
      if (s.kind !== 'local' || s.isForeach || s.isCatch || s.isOutDecl || s.isPattern) return;
      if (s.reads > 0) return;
      if (s.type === '#error') s.writes = s.writes.map(function () { return false; });
      var span = at(s.line, s.col, s.line, s.col + s.name.length);
      if (s.writes.length === 0) self.warn('CS0168', 'La variable \'' + s.name + '\' est déclarée, mais jamais utilisée', span, { name: s.name });
      else if (s.writes.every(function (w) { return w; })) self.warn('CS0219', 'La variable \'' + s.name + '\' est assignée, mais sa valeur n\'est jamais utilisée', span, { name: s.name });
    });
  };

  // ======================================================================
  //  Instructions
  // ======================================================================
  C.stmt = function (st, scope) {
    if (!st) return;
    var m = this['s_' + st.kind];
    if (m) m.call(this, st, scope);
  };
  C.block = function (st, scope) {
    var sc = new Scope(scope, scope.fn);
    hide(st, 'scope', sc);
    this.predeclare(st.body, sc);
    var self = this;
    st.body.forEach(function (s) { self.stmt(s, sc); });
    hide(st, 'decls', sc.list.filter(function (s) { return s.kind !== 'function'; }));
    return sc;
  };
  // instruction imbriquée (corps de if/while…) : si ce n'est pas un bloc, elle a sa propre portée
  C.embedded = function (st, scope) {
    if (st.kind === 'Block') return this.block(st, scope);
    var sc = new Scope(scope, scope.fn);
    hide(st, 'scope', sc);
    if (st.kind === 'VarDecl') {
      this.err('CS1023', 'L\'instruction incorporée ne peut pas être une déclaration ni une instruction étiquetée', st);
    }
    this.predeclare([st], sc);
    this.stmt(st, sc);
    hide(st, 'edecls', sc.list.filter(function (s) { return s.kind !== 'function'; }));
    return sc;
  };
  C.s_Block = function (st, scope) { this.block(st, scope); };
  C.s_Empty = function () { };
  C.s_Unsupported = function () { };

  C.s_VarDecl = function (st, scope) {
    var T = this.T, self = this;
    var t = this.resolveTypeRef(st.typeRef, !st.isConst);
    if (st.isConst && st.typeRef && st.typeRef.name === 'var') {
      this.err('CS0822', 'Les variables implicitement typées ne peuvent pas être constantes', st.typeRef);
      t = '#error';
    }
    st.varType = t === 'var' ? null : t;
    st.declarators.forEach(function (d) {
      var sym = d.sym || self.newSym({ name: d.name, kind: 'local', type: null, decl: st, line: d.line, col: d.col, fn: scope.fn });
      var dspan = at(d.line, d.col, d.line, d.col + d.name.length);
      var vt = t;
      if (t === 'var') {
        if (!d.init) {
          self.err('CS0818', 'Les variables implicitement typées doivent être initialisées', dspan);
          vt = '#error';
        } else if (d.init.kind === 'ArrayInit') {
          self.err('CS0820', 'Impossible d\'assigner un initialiseur de tableau à une variable implicitement typée', dspan);
          self.expr(d.init, scope, '#error');
          vt = '#error';
        } else {
          var it = self.expr(d.init, scope);
          if (it === 'null') { self.err('CS0815', 'Impossible d\'assigner <Null> à une variable implicitement typée', at(d.line, d.col, d.init.endLine, d.init.endCol)); vt = '#error'; }
          else if (it === 'void') { self.err('CS0815', 'Impossible d\'assigner void à une variable implicitement typée', at(d.line, d.col, d.init.endLine, d.init.endCol)); vt = '#error'; }
          else if (it === '#method') { self.err('CS8917', 'Impossible de déduire le type délégué.', d.init); vt = '#error'; }
          else if (it && it.slice(0, 6) === '#type:') { vt = '#error'; }
          else vt = it || '#error';
          if (vt === 'Collection#') vt = '#error';
        }
        if (!st.varType) st.varType = vt;

      } else if (d.init) {
        self.expr(d.init, scope, vt);
        self.convert(d.init, vt, 'assign');
      }
      sym.type = vt;
      sym.declared = true;
      if (d.init) {
        var cst = self.isConstantish(d.init) && !d.syntaxError && !T.isError(vt) && T.classify(d.init.type, vt, d.init.constValue) !== 'none';
        sym.writes.push(cst);
      }
      if (st.isConst) {
        sym.kind = 'const';
        if (d.init) {
          if (d.init.constValue === undefined && !T.isError(d.init.type)) {
            self.err('CS0133', 'L\'expression assignée à \'' + d.name + '\' doit être constante', d.init, { name: d.name });
          } else if (d.init.constValue !== undefined) {
            sym.constValue = self.convertConst(d.init.constValue, d.init.type, vt);
          }
        } else {
          self.err('CS0145', 'Un champ const requiert une valeur', dspan);
        }
      }
      hide(d, 'sym', sym);
      d.varType = vt;
    });
  };
  // valeur « constante » pour l'avertissement CS0219 (littéraux, null, default, constantes)
  C.isConstantish = function (e) {
    if (!e) return false;
    if (e.constValue !== undefined) return true;
    if (e.kind === 'Literal' && e.valueKind === 'null') return true;
    if (e.kind === 'Default') return true;
    if (e.kind === 'Paren') return this.isConstantish(e.expr);
    if (e.kind === 'Cast') return this.isConstantish(e.expr);
    return false;
  };

  C.s_Deconstruct = function (st, scope) {
    var T = this.T, self = this;
    var vt = this.expr(st.value, scope);
    var elems = T.isTuple(vt) ? T.tupleElems(vt) : null;
    if (!elems && !T.isError(vt)) {
      this.err('CS8129', 'Aucune instance ou méthode d\'extension \'Deconstruct\' appropriée n\'a été trouvée pour le type \'' + this.disp(vt) + '\', avec 2 paramètres de sortie et un type de retour void.', st.value);
    } else if (elems && elems.length !== st.targets.length) {
      this.err('CS8132', 'Impossible de déconstruire un tuple de \'' + elems.length + '\' éléments en \'' + st.targets.length + '\' variables.', st);
      elems = null;
    }
    st.targets.forEach(function (tg, i) {
      var et = elems ? elems[i].type : '#error';
      if (tg.sym) {
        var declT = tg.typeRef ? self.resolveTypeRef(tg.typeRef, true) : 'var';
        if (declT === 'var') declT = et;
        else if (elems && !T.isImplicit(et, declT)) self.convErr(et, declT, st.value, 'assign');
        tg.sym.type = declT; tg.sym.declared = true; tg.sym.writes.push(false);
        tg.varType = declT;
      } else if (tg.expr) {
        var tt = self.lvalue(tg.expr, scope);
        if (elems && !T.isImplicit(et, tt)) self.convErr(et, tt, st.value, 'assign');
        self.markWrite(tg.expr, false);
      } else if (tg.name && tg.name !== '_') {
        // nom à résoudre
        var nm = { kind: 'Name', name: tg.name, line: tg.line, col: tg.col, endLine: tg.line, endCol: tg.col + tg.name.length };
        tg.expr = nm;
        self.lvalue(nm, scope);
        self.markWrite(nm, false);
      }
    });
  };

  C.s_ExprStmt = function (st, scope) {
    var e = st.expr;
    this.expr(e, scope, null, { stmt: true });
    var k = e.kind;
    var ok = k === 'Assign' || k === 'Call' || k === 'Postfix' || (k === 'Unary' && (e.op === '++' || e.op === '--')) || k === 'New' || k === 'Missing' || k === 'Unsupported';
    if (k === 'Unary' && e.op !== '++' && e.op !== '--' && e.operand && e.operand.kind === 'Missing') ok = true;
    if (!ok) {
      if (e.kind === 'Binary' && (e.right.kind === 'Missing' || e.left.kind === 'Missing')) return;
      this.err('CS0201', 'Seuls une assignation, un appel, un incrément, un décrément et des expressions d\'objet await et new peuvent être utilisés comme instruction', e);
    }
  };

  C.cond = function (e, scope) {
    this.expr(e, scope, 'bool');
    this.convert(e, 'bool', 'assign');
    if (e.kind === 'Assign' && e.op === '=' && e.value.constValue !== undefined && e.type === 'bool') {
      this.warn('CS0665', 'L\'assignation dans une expression conditionnelle est toujours constante' + NB + '; voulez-vous utiliser == au lieu de = ?', e);
    }
  };
  C.emptyWarn = function (body, always) {
    if (body && body.kind === 'Empty' && body.embeddedEmpty && (always || body.nextIsBrace)) {
      this.warn('CS0642', 'Possibilité d\'instruction vide erronée', body);
    }
  };
  C.s_If = function (st, scope) {
    this.cond(st.cond, scope);
    this.emptyWarn(st.then, true);
    this.embedded(st.then, scope);
    if (st['else']) { this.emptyWarn(st['else'], true); this.embedded(st['else'], scope); }
  };
  C.loopScope = function (scope) { var sc = new Scope(scope, scope.fn); sc.loop = (scope.loop || 0) + 1; return sc; };
  C.s_While = function (st, scope) {
    var sc = this.loopScope(scope); hide(st, 'scope', sc);
    this.cond(st.cond, sc);
    this.emptyWarn(st.body, false);
    this.embedded(st.body, sc);
    hide(st, 'decls', sc.list.slice());
  };
  C.s_DoWhile = function (st, scope) {
    var sc = this.loopScope(scope); hide(st, 'scope', sc);
    this.embedded(st.body, sc);
    this.cond(st.cond, sc);
    hide(st, 'decls', sc.list.slice());
  };
  C.s_For = function (st, scope) {
    var sc = this.loopScope(scope); hide(st, 'scope', sc);
    var self = this;
    this.predeclare(st.init.filter(function (s) { return s.kind === 'VarDecl'; }), sc);
    st.init.forEach(function (s) {
      if (s.kind === 'ExprStmt') self.s_ExprStmt(s, sc); else self.stmt(s, sc);
    });
    if (st.cond) this.cond(st.cond, sc);
    st.update.forEach(function (u) {
      self.expr(u, sc, null, { stmt: true });
      var k = u.kind;
      if (!(k === 'Assign' || k === 'Call' || k === 'Postfix' || (k === 'Unary' && (u.op === '++' || u.op === '--')) || k === 'New' || k === 'Missing'))
        self.err('CS0201', 'Seuls une assignation, un appel, un incrément, un décrément et des expressions d\'objet await et new peuvent être utilisés comme instruction', u);
    });
    this.emptyWarn(st.body, false);
    this.embedded(st.body, sc);
    hide(st, 'decls', sc.list.slice());
  };
  C.s_Foreach = function (st, scope) {
    var T = this.T;
    var it = this.expr(st.iterable, scope);
    var elem = '#error';
    if (it === 'string') elem = 'char';
    else if (T.isArray(it)) elem = T.elemOf(it);
    else if (T.isList(it) || T.isSeq(it)) elem = T.genArg(it);
    else if (!T.isError(it)) {
      this.err('CS1579', 'L\'instruction foreach ne peut pas fonctionner sur des variables de type \'' + this.disp(it) + '\', car \'' + this.disp(it) + '\' ne contient pas de définition d\'extension ou d\'instance publique pour \'GetEnumerator\'', st.iterable);
    }
    var declT = this.resolveTypeRef(st.typeRef, true);
    if (declT === 'var') declT = elem;
    else if (!T.isError(elem) && !T.isError(declT)) {
      var c = T.classify(elem, declT);
      if (c === 'none') this.err('CS0030', 'Impossible de convertir le type \'' + this.disp(elem, true) + '\' en \'' + this.disp(declT, true) + '\'', at(st.line, st.col, st.line, st.col + 7), { from: elem, to: declT });
    }
    st.varType = declT;
    st.elemType = elem;
    var sc = this.loopScope(scope); hide(st, 'scope', sc);
    var sym = this.newSym({ name: st.name, kind: 'local', isForeach: true, type: declT, decl: st, line: st.nameLine, col: st.nameCol, fn: scope.fn, declared: true });
    sym.writes.push(false);
    hide(st, 'sym', sym);
    if (st.name !== '#error') this.declare(sc, sym, at(st.nameLine, st.nameCol, st.nameLine, st.nameCol + st.name.length));
    this.emptyWarn(st.body, false);
    this.embedded(st.body, sc);
  };
  C.s_Switch = function (st, scope) {
    var T = this.T, self = this;
    var gt = this.expr(st.expr, scope);
    var sc = new Scope(scope, scope.fn); sc.sw = (scope.sw || 0) + 1; hide(st, 'scope', sc);
    var all = [];
    st.sections.forEach(function (sec) { all = all.concat(sec.body); });
    this.predeclare(all, sc);
    var seen = {};
    st.sections.forEach(function (sec) {
      sec.labels.forEach(function (lab) {
        if (lab.kind === 'Default') {
          if (seen['#default']) self.err('CS0152', 'L\'instruction switch contient plusieurs cas avec la valeur d\'étiquette \'default\'', lab, {});
          seen['#default'] = true;
          return;
        }
        self.pattern(lab.value, gt, sc, true);
        if (lab.when) self.cond(lab.when, sc);
        var v = lab.value;
        if (v && v.constValue !== undefined && !lab.when) {
          var key = String(v.constValue) + ':' + typeof v.constValue;
          if (seen[key]) {
            var shown = typeof v.constValue === 'string' ? (v.type === 'char' ? '' + v.constValue : '"' + v.constValue + '"') : self.constText(v.constValue, v.type);
            self.err('CS0152', 'L\'instruction switch contient plusieurs cas avec la valeur d\'étiquette \'' + shown + '\'', lab, {});
          }
          seen[key] = true;
        }
      });
      sec.body.forEach(function (s) { self.stmt(s, sc); });
    });
    hide(st, 'decls', sc.list.filter(function (s) { return s.kind !== 'function'; }));
  };
  C.constText = function (v, t) {
    if (t === 'char') return String.fromCharCode(v);
    if (t === 'bool') return v ? 'True' : 'False';
    return String(v);
  };
  C.s_Break = function (st, scope) {
    if (!scope.loop && !scope.sw) this.err('CS0139', 'Absence de boucle englobant \'break\' ou \'continue\'', st);
  };
  C.s_Continue = function (st, scope) {
    if (!scope.loop) this.err('CS0139', 'Absence de boucle englobant \'break\' ou \'continue\'', st);
  };
  C.s_Return = function (st, scope) {
    var fn = scope.fn;
    var kw = at(st.line, st.col, st.line, st.col + 6);
    if (fn.isMain) {
      if (st.expr) { this.expr(st.expr, scope, 'int'); this.convert(st.expr, 'int', 'assign'); fn.returnsValue = true; }
      return;
    }
    var rt = fn.decl.retType;
    if (rt === 'void') {
      if (st.expr) {
        this.expr(st.expr, scope);
        this.err('CS0127', 'Comme \'' + fn.decl.display + '\' retourne void, un mot clé return ne doit pas être suivi d\'une expression d\'objet', kw, { name: fn.name });
      }
    } else if (!st.expr) {
      if (!this.T.isError(rt)) this.err('CS0126', 'Un objet d\'un type convertible en \'' + this.disp(rt) + '\' est requis', kw, { type: rt });
    } else {
      this.expr(st.expr, scope, rt);
      this.convert(st.expr, rt, 'assign');
    }
  };
  C.s_Throw = function (st, scope) {
    if (st.expr) {
      var t = this.expr(st.expr, scope);
      if (!this.T.isError(t) && !this.T.isException(t) && t !== 'null') this.err('CS0155', 'Le type interceptable ou levé doit être dérivé de System.Exception', st.expr);
    } else if (!scope.inCatch) {
      this.err('CS0156', 'Une instruction throw sans argument n\'est pas autorisée en dehors d\'une clause catch', st);
    }
  };
  C.s_Try = function (st, scope) {
    var self = this, T = this.T;
    this.block(st.block, scope);
    st.catches.forEach(function (c) {
      var sc = new Scope(scope, scope.fn); sc.inCatch = true;
      var ct = c.typeRef ? self.resolveTypeRef(c.typeRef) : 'Exception';
      if (!T.isError(ct) && !T.isException(ct)) { self.err('CS0155', 'Le type interceptable ou levé doit être dérivé de System.Exception', c.typeRef); ct = '#error'; }
      c.catchType = ct;
      if (c.name) {
        var sym = self.newSym({ name: c.name, kind: 'local', isCatch: true, type: ct, decl: c, line: c.nameLine, col: c.nameCol, fn: scope.fn, declared: true });
        sym.writes.push(false);
        hide(c, 'sym', sym);
        self.declare(sc, sym, at(c.nameLine, c.nameCol, c.nameLine, c.nameCol + c.name.length));
      }
      if (c.when) self.cond(c.when, sc);
      hide(c, 'scope', sc);
      var inner = self.block(c.block, sc);
      inner.inCatch = true;
    });
    if (st['finally']) this.block(st['finally'], scope);
  };
  // propage inCatch aux portées filles
  var _oldScope = Scope;
  void _oldScope;

  C.s_LocalFunction = function (fn, scope) {
    var self = this;
    this.resolveSignature(fn);
    var ctx = { name: fn.name, decl: fn, retType: fn.retType, isMain: false, captures: [], parent: scope.fn, isStatic: !!fn.isStatic };
    hide(fn, 'ctx', ctx);
    this.allFns.push(ctx);
    var ps = new Scope(scope, ctx, 'function');
    hide(fn, 'scope', ps);
    fn.params.forEach(function (p) {
      var sym = self.newSym({ name: p.name, kind: 'param', type: p.ptype, decl: p, line: p.line, col: p.col, fn: ctx, modifier: p.modifier, declared: true });
      hide(p, 'sym', sym);
      self.declare(ps, sym, at(p.line, p.col, p.line, p.col + p.name.length));
      if (p.defaultValue) {
        self.expr(p.defaultValue, scope, p.ptype);
        self.convert(p.defaultValue, p.ptype, 'assign');
        if (p.defaultValue.constValue === undefined && p.defaultValue.kind !== 'Default' && !(p.defaultValue.kind === 'Literal' && p.defaultValue.valueKind === 'null') && !self.T.isError(p.defaultValue.type))
          self.err('CS1736', 'La valeur de paramètre par défaut pour \'' + p.name + '\' doit être une constante au moment de la compilation', p.defaultValue);
      }
    });
    if (fn.body) {
      this.block(fn.body, ps);
    } else if (fn.exprBody) {
      if (fn.retType === 'void') {
        this.expr(fn.exprBody, ps, null, { stmt: true });
      } else {
        this.expr(fn.exprBody, ps, fn.retType);
        this.convert(fn.exprBody, fn.retType, 'assign');
      }
    }
  };

  // ======================================================================
  //  Expressions
  // ======================================================================
  C.expr = function (e, scope, target, opts) {
    if (!e) return '#error';
    var m = this['e_' + e.kind];
    var t = m ? m.call(this, e, scope, target, opts || {}) : '#error';
    if (t === undefined) t = '#error';
    e.type = t;
    return t;
  };
  C.setConst = function (e, v) { e.constValue = v; return v; };

  C.e_Missing = function () { return '#error'; };
  C.e_Unsupported = function (e, scope, target) {
    if (e.isLambda) {
      // « x => 5 » à la place de « x >= 5 » dans une condition
      if (target === 'bool') this.err('CS1660', 'Impossible de convertir expression lambda en type \'bool\', car il ne s\'agit pas d\'un type délégué', at(e.arrowLine, e.arrowCol, e.arrowLine, e.arrowCol + 2), { suggestion: '>=' });
      else this.err('NS001', CS.NSmsg('les expressions lambda (x => …)', false), e, { what: 'lambda' });
      return '#error';
    }
    if (e.operand) this.expr(e.operand, scope);
    if (e.expr) this.expr(e.expr, scope);
    return '#error';
  };
  C.e_Literal = function (e) {
    if (e.bad) return '#error';
    switch (e.valueKind) {
      case 'int': this.setConst(e, e.value); return 'int';
      case 'uint': this.setConst(e, e.value); return 'uint';
      case 'long': this.setConst(e, e.value); return 'long';
      case 'ulong': this.setConst(e, e.value); return 'ulong';
      case 'double': this.setConst(e, e.value); return 'double';
      case 'float': this.setConst(e, e.value); return 'float';
      case 'decimal': this.setConst(e, e.value); return 'decimal';
      case 'string': this.setConst(e, e.value); return 'string';
      case 'char': this.setConst(e, e.value.charCodeAt(0) || 0); return 'char';
      case 'bool': this.setConst(e, e.value); return 'bool';
      case 'null': return 'null';
    }
    return '#error';
  };
  C.e_Default = function (e, scope, target) {
    var t = e.typeRef ? this.resolveTypeRef(e.typeRef) : target;
    if (!t) { this.err('CS8716', 'Il n\'existe aucun type cible pour le littéral par défaut.', e); return '#error'; }
    var T = this.T;
    if (T.NUMERIC[t]) this.setConst(e, 0);
    else if (t === 'bool') this.setConst(e, false);
    return t;
  };
  C.e_Interpolated = function (e, scope) {
    var self = this;
    e.parts.forEach(function (p) {
      if (p.expr) {
        var t = self.expr(p.expr, scope);
        if (t === 'void') self.err('CS0029', 'Impossible de convertir implicitement le type \'void\' en \'object\'', p.expr);
        if (p.align) self.expr(p.align, scope, 'int');
      }
    });
    return 'string';
  };
  C.e_Paren = function (e, scope, target) {
    var t = this.expr(e.expr, scope, target);
    if (e.expr.constValue !== undefined) this.setConst(e, e.expr.constValue);
    return t;
  };

  // ----- noms -----
  C.e_Name = function (e, scope, target, opts) {
    var T = this.T;
    if (e.predefined) { e.ref = { kind: 'type', decl: null }; return '#type:' + e.name; }
    var sym = this.lookup(e.name, scope);
    if (sym) {
      e.ref = { kind: sym.kind === 'local' ? 'local' : sym.kind, decl: sym.decl };
      if (sym.kind !== 'function' && before(e, sym) && sym.scope && sym.fn === sym.scope.fn && !sym.isArgs) {
        this.err('CS0841', 'Impossible d\'utiliser la variable locale \'' + e.name + '\' tant qu\'elle n\'est pas déclarée', e, { name: e.name });
        sym.reads++;
        return '#error';
      }
      hide(e, 'sym', sym);
      // capture par une fonction locale
      if (sym.fn !== scope.fn && sym.kind !== 'function' && sym.kind !== 'const') {
        var f = scope.fn;
        while (f && f !== sym.fn) {
          if (f.isStatic) { this.err('CS8421', 'Une fonction locale statique ne peut pas contenir de référence à \'' + e.name + '\'.', e, { name: e.name }); break; }
          if (f.captures.indexOf(sym) < 0) f.captures.push(sym);
          f = f.parent;
        }
      }
      if (sym.kind === 'function') {
        if (!opts.callee) { sym.used = true; }
        return '#method';
      }
      if (!opts.write) sym.reads++;
      if (sym.kind === 'const' && sym.constValue !== undefined) this.setConst(e, sym.constValue);
      return sym.type || '#error';
    }
    // types / classes statiques / espaces de noms
    var tn = T.ALIASES[e.name] || e.name;
    if (T.STATIC[tn] || T.STATIC_CLASSES[tn] || T.fromName(tn, [])) { e.ref = { kind: 'type', decl: null }; return '#type:' + tn; }
    if (T.NAMESPACES[e.name]) { e.ref = { kind: 'namespace', decl: null }; return '#ns:' + e.name; }
    if (T.UNSUPPORTED_TYPES[e.name]) {
      this.err('NS001', CS.NSmsg('le type ' + T.UNSUPPORTED_TYPES[e.name], false), e, { what: e.name });
      return '#error';
    }
    if (e.name === '_' && opts.write) return '#discard';
    var cands = this.visibleNames(scope).concat(['Console', 'Math', 'Convert', 'Random', 'Thread', 'Environment', 'Array', 'DateTime', 'ConsoleColor', 'ConsoleKey', 'List']);
    var sug = suggest(e.name, cands);
    this.err('CS0103', 'Le nom \'' + e.name + '\' n\'existe pas dans le contexte actuel', e, { name: e.name, suggestion: sug });
    return '#error';
  };

  // ----- membres -----
  C.findMember = function (ownerType, name, isStatic) {
    var T = this.T;
    if (isStatic) {
      var st = T.STATIC[ownerType];
      return st && Object.prototype.hasOwnProperty.call(st, name) ? { m: st[name], owner: ownerType, elem: null, isStatic: true } : null;
    }
    if (T.isTuple(ownerType)) {
      var el = T.tupleElems(ownerType);
      for (var i = 0; i < el.length; i++) {
        if (el[i].name === name || 'Item' + (i + 1) === name) return { m: { kind: 'prop', type: el[i].type, set: true, tupleIndex: i }, owner: 'tuple', elem: null };
      }
      var cm = T.INSTANCE.object[name];
      return cm ? { m: cm, owner: 'object', elem: null } : null;
    }
    var cat = T.instanceCategory(ownerType);
    var tbl = T.INSTANCE[cat.cat];
    if (tbl && Object.prototype.hasOwnProperty.call(tbl, name)) return { m: tbl[name], owner: cat.owner, elem: cat.elem, cat: cat.cat };
    return null;
  };
  C.memberNames = function (ownerType, isStatic) {
    var T = this.T;
    if (isStatic) return Object.keys(T.STATIC[ownerType] || {});
    if (T.isTuple(ownerType)) return T.tupleElems(ownerType).map(function (e, i) { return e.name || 'Item' + (i + 1); });
    return Object.keys(T.INSTANCE[T.instanceCategory(ownerType).cat] || {});
  };
  C.e_Member = function (e, scope, target, opts) {
    var T = this.T;
    var ot = this.expr(e.object, scope, null, { memberOf: true });
    var nameSpan = at(e.nameLine, e.nameCol, e.nameLine, e.nameEndCol || (e.nameCol + e.name.length));
    if (T.isError(ot) || e.name === '#error') return '#error';
    if (ot.slice(0, 4) === '#ns:') {
      var full = ot.slice(4) + '.' + e.name;
      if (T.NAMESPACES[full]) { e.ref = { kind: 'namespace' }; return '#ns:' + full; }
      var tn = T.ALIASES[e.name] || e.name;
      if (T.STATIC[tn] || T.STATIC_CLASSES[tn] || T.fromName(tn, [])) return '#type:' + tn;
      if (T.UNSUPPORTED_TYPES[e.name]) { this.err('NS001', CS.NSmsg('le type ' + T.UNSUPPORTED_TYPES[e.name], false), nameSpan, { what: e.name }); return '#error'; }
      this.err('CS0234', 'Le nom de type ou d\'espace de noms \'' + e.name + '\' n\'existe pas dans l\'espace de noms \'' + ot.slice(4) + '\' (vous manque-t-il une référence d\'assembly' + NB + '?)', nameSpan, { name: e.name });
      return '#error';
    }
    var isStatic = ot.slice(0, 6) === '#type:';
    var owner = isStatic ? ot.slice(6) : ot;
    if (ot === 'void') { this.err('CS0023', 'Impossible d\'appliquer l\'opérateur \'.\' à un opérande de type \'void\'', e.object); return '#error'; }
    if (ot === 'null') { this.err('CS0023', 'Impossible d\'appliquer l\'opérateur \'.\' à un opérande de type \'<null>\'', e.object); return '#error'; }
    if (ot === '#method') { this.err('CS0119', '\'' + (e.object.name || 'méthode') + '\' est un méthode, qui n\'est pas valide dans le contexte donné', e.object); return '#error'; }
    if (ot === '#discard') return '#error';
    var f = this.findMember(owner, e.name, isStatic);
    if (!f && isStatic && owner === 'string') f = null;
    if (!f) {
      var sug = suggest(e.name, this.memberNames(owner, isStatic));
      if (isStatic) {
        this.err('CS0117', '\'' + this.disp(owner) + '\' ne contient pas de définition pour \'' + e.name + '\'', nameSpan, { member: e.name, type: owner, suggestion: sug });
      } else {
        var d = this.disp(owner);
        this.err('CS1061', '\'' + d + '\' ne contient pas de définition pour \'' + e.name + '\' et aucune méthode d\'extension accessible \'' + e.name + '\' acceptant un premier argument de type \'' + d + '\' n\'a été trouvée (une directive using ou une référence d\'assembly est-elle manquante' + NB + '?)', nameSpan, { member: e.name, type: owner, suggestion: sug });
      }
      return '#error';
    }
    if (f.m.kind === 'prop' && opts.callee && !isStatic && T.INSTANCE.IEnumerable[e.name] && (f.cat === 'List' || f.cat === 'Array' || f.cat === 'string')) {
      f = { m: T.INSTANCE.IEnumerable[e.name], owner: 'IEnumerable', elem: f.elem, cat: 'IEnumerable' };
    }
    var id = (f.owner === 'tuple' ? 'tuple' : f.owner) + '.' + e.name;
    e.member = { builtin: id, isStatic: !!isStatic };
    if (f.m.kind === 'prop') {
      hide(e, 'prop', f.m);
      if (f.m.tupleIndex !== undefined) e.member.tupleIndex = f.m.tupleIndex;
      if (f.m.constValue !== undefined) {
        var cv = f.m.constValue;
        if (typeof cv === 'string' && (f.m.type === 'long' || f.m.type === 'ulong' || f.m.type === 'decimal')) { hide(e, 'bigConst', cv); cv = Number(cv); }
        this.setConst(e, cv);
      }
      return T.subst(f.m.type, f.elem);
    }
    hide(e, 'group', { name: e.name, sigs: f.m.sigs, elem: f.elem, owner: f.owner, ownerType: owner, isStatic: !!isStatic, id: id });
    return '#method';
  };

  // ----- appels -----
  C.e_Call = function (e, scope, target, opts) {
    var T = this.T, self = this;
    var callee = e.callee;
    var ct = this.expr(callee, scope, null, { callee: true });
    var nameNode = callee.kind === 'Member' ? at(callee.nameLine, callee.nameCol, callee.nameLine, callee.nameEndCol || callee.nameCol + callee.name.length) : callee;
    var candidates = null, display = null, isLocal = false, fnDecl = null;
    if (ct === '#method' && callee.sym && callee.sym.kind === 'function') {
      fnDecl = callee.sym.decl;
      if (scope.fn.decl !== fnDecl || true) {
        // usage (hors appel récursif direct)
        var inside = false, f = scope.fn;
        while (f) { if (f.decl === fnDecl) { inside = true; break; } f = f.parent; }
        if (!inside) callee.sym.used = true;
      }
      this.resolveSignature(fnDecl);
      isLocal = true;
      candidates = [{ ret: fnDecl.retType, params: fnDecl.params.map(function (p) { return { type: p.ptype, name: p.name, mod: p.modifier === 'params' ? 'params' : p.modifier, opt: !!p.defaultValue }; }), text: fnDecl.display, local: true }];
      display = fnDecl.name;
    } else if (ct === '#method' && callee.group) {
      var g = callee.group;
      candidates = g.sigs.map(function (s) {
        return { ret: T.subst(s.ret, g.elem), params: s.params.map(function (p) { return { type: T.subst(p.type, g.elem), name: p.name, mod: p.mod, opt: p.opt, def: p.def }; }), text: s.text, sig: s };
      });
      display = g.name;
    } else {
      // pas une méthode
      this.args(e.args, scope);
      if (T.isError(ct)) return '#error';
      if (callee.kind === 'Member' && callee.prop) {
        var pid = callee.member.builtin.replace(/^Array\./, 'Array.').replace(/^List\./, 'List<' + this.disp(T.instanceCategory(callee.object.type).elem || 'T') + '>.');
        if (callee.member.builtin.indexOf('string.') === 0 || callee.member.builtin.indexOf('Array.') === 0) pid = callee.member.builtin;
        this.err('CS1955', 'Impossible d\'utiliser un membre \'' + pid + '\' ne pouvant pas être appelé comme une méthode.', nameNode, { member: callee.name });
      } else if (callee.kind === 'Name' && callee.sym) {
        this.err('CS0149', 'Nom de méthode attendu', callee);
      } else if (ct.slice(0, 6) === '#type:') {
        this.err('CS1955', 'Impossible d\'utiliser un membre \'' + ct.slice(6) + '\' ne pouvant pas être appelé comme une méthode.', callee);
      } else {
        this.err('CS0149', 'Nom de méthode attendu', callee);
      }
      return '#error';
    }
    // typage des arguments (sans cible d'abord)
    var argTypes = this.args(e.args, scope, candidates);
    var res = this.resolve(candidates, e.args, argTypes, nameNode, display, isLocal ? fnDecl.display : null, callee, scope);
    if (!res) return '#error';
    var sig = res.sig;
    if (isLocal) e.target = { kind: 'function', decl: fnDecl, name: fnDecl.name };
    else e.target = { kind: 'builtin', name: callee.group.id, isStatic: callee.group.isStatic };
    hide(e, 'sig', sig);
    hide(e, 'expanded', res.expanded);
    // conversions + déclarations out
    this.finishArgs(e.args, sig, res.expanded, scope);
    var rt = sig.ret;
    // inférence de T pour les méthodes génériques (Array.Sort<T>…)
    if (res.tbind) rt = T.subst(rt, res.tbind);
    if (!isLocal && callee.group && callee.group.id === 'Math.Round' && false) rt = sig.ret;
    hide(e, 'retType', rt);
    // constantes : Math.Max(1, 2) n'est pas constant en C#
    return rt;
  };
  C.args = function (args, scope, candidates) {
    var self = this;
    return args.map(function (a, i) {
      if (a.outDecl) {
        a.outDecl.declType = self.resolveTypeRef(a.outDecl.typeRef, true);
        return a.outDecl.declType === 'var' ? '#outvar' : a.outDecl.declType;
      }
      if (!a.expr) return '#error';
      if (a.modifier === 'out' || a.modifier === 'ref') {
        if (a.expr.kind === 'Name' && a.expr.name === '_' && !self.lookup('_', scope)) { a.expr.type = '#discard'; a.discard = true; return '#discard'; }
        var t = self.expr(a.expr, scope, null, { write: a.modifier === 'out' });
        return t;
      }
      // cible commune si tous les candidats ont le même type à cette position
      var tgt = null;
      if (candidates && needsTarget(a.expr)) {
        var ts = candidates.map(function (c) { var p = c.params[i] || (c.params.length && c.params[c.params.length - 1].mod === 'params' ? c.params[c.params.length - 1] : null); return p ? (p.mod === 'params' && !c.params[i] ? self.T.elemOf(p.type) : p.type) : null; }).filter(function (x) { return x; });
        if (ts.length && ts.every(function (x) { return x === ts[0]; })) tgt = ts[0];
      }
      return self.expr(a.expr, scope, tgt);
    });
  };
  function needsTarget(e) {
    return e && (e.kind === 'New' && !e.typeRef || e.kind === 'Collection' || e.kind === 'ArrayInit' || e.kind === 'Default' && !e.typeRef || e.kind === 'Conditional' || e.kind === 'SwitchExpr' || e.kind === 'Literal' && e.valueKind === 'null');
  }

  // résolution de surcharge
  C.resolve = function (cands, args, argTypes, nameNode, display, localDisplay, callee, scope) {
    var T = this.T, self = this;
    var anyErr = argTypes.some(function (t) { return T.isError(t); });
    var named = args.some(function (a) { return a.name; });
    function bindT(c) {
      // T générique (Array.*, string.Join<T>) : déduit du premier argument tableau / liste
      var tb = null;
      c.params.forEach(function (p, i) {
        if (tb || !argTypes[i] || p.type.indexOf('T') < 0) return;
        var at0 = argTypes[i];
        if (p.type === 'T[]' && T.isArray(at0)) tb = T.elemOf(at0);
        else if (p.type === 'IEnumerable<T>') { if (T.isArray(at0)) tb = T.elemOf(at0); else if (T.isList(at0) || T.isSeq(at0)) tb = T.genArg(at0); else if (at0 === 'string') tb = 'char'; }
      });
      return tb;
    }
    function tryCand(c, expanded) {
      var params = c.params;
      var map = [];  // index param pour chaque argument
      var n = params.length;
      var tb = bindT(c);
      var P = params.map(function (p) { return { type: tb ? T.subst(p.type, tb) : p.type, name: p.name, mod: p.mod, opt: p.opt }; });
      if (!tb && P.some(function (p) { return /\bT\b/.test(p.type); }) && !c.local) {
        // T non déduit : accepte si un argument tableau générique
        return null;
      }
      var used = [];
      for (var i = 0; i < args.length; i++) {
        var a = args[i], pi;
        if (a.name) {
          pi = -1;
          for (var k = 0; k < n; k++) if (P[k].name === a.name) pi = k;
          if (pi < 0) return { fail: 'named', arg: i };
        } else {
          pi = i;
          if (pi >= n) { if (expanded && n && P[n - 1].mod === 'params') pi = n - 1; else return null; }
        }
        if (used[pi] && !(expanded && pi === n - 1)) return null;
        used[pi] = true;
        map.push(pi);
      }
      for (var j = 0; j < n; j++) {
        if (!used[j] && !P[j].opt && !(P[j].mod === 'params')) return { fail: 'missing', param: j };
      }
      // conversions
      var bad = [];
      var conv = [];
      for (var i2 = 0; i2 < args.length; i2++) {
        var p = P[map[i2]];
        var pt = p.type, pmod = p.mod === 'params' ? null : p.mod;
        if (p.mod === 'params' && expanded) pt = T.elemOf(pt);
        var am = args[i2].modifier;
        if ((am || null) !== (pmod || null) && !(am === 'in' && !pmod)) { bad.push({ arg: i2, kind: 'mod', want: pmod, got: am }); conv.push(pt); continue; }
        var at1 = argTypes[i2];
        if (am === 'out' || am === 'ref') {
          if (at1 === '#outvar' || at1 === '#discard' || T.isError(at1) || T.same(at1, pt)) { conv.push(pt); continue; }
          bad.push({ arg: i2, kind: 'conv', from: at1, to: pt }); conv.push(pt); continue;
        }
        var ex = args[i2].expr;
        if (T.isError(at1) || at1 === 'Collection#' || (needsTarget(ex) && self.targetOk(ex, pt))) { conv.push(pt); continue; }
        if (!T.isImplicit(at1, pt, ex ? ex.constValue : undefined)) {
          if (at1 === '#method') { bad.push({ arg: i2, kind: 'conv', from: '#method', to: pt }); conv.push(pt); continue; }
          bad.push({ arg: i2, kind: 'conv', from: at1, to: pt }); conv.push(pt); continue;
        }
        conv.push(pt);
      }
      return { cand: c, P: P, map: map, conv: conv, bad: bad, expanded: expanded, tbind: tb };
    }
    var results = [];
    cands.forEach(function (c) {
      var r = tryCand(c, false);
      if (r) results.push(r);
      if (c.params.length && c.params[c.params.length - 1].mod === 'params') {
        var r2 = tryCand(c, true);
        if (r2) results.push(r2);
      }
    });
    var ok = results.filter(function (r) { return !r.fail && r.bad.length === 0; });
    if (ok.length) {
      var best = ok[0];
      if (ok.length > 1) {
        // meilleure surcharge
        var winners = ok.filter(function (r) {
          return ok.every(function (o) { return o === r || better(r, o) || (sameSig(r, o) && !r.expanded); });
        });
        if (winners.length >= 1) best = winners[0];
        else if (!anyErr) {
          var sorted = ok.slice(0, 2);
          var own = callee && callee.group ? (callee.group.isStatic ? 'System.' + (T.ALIASES[callee.group.owner] ? callee.group.owner : callee.group.owner) : callee.group.owner) : '';
          var dn = function (r) { return own + '.' + display + '(' + r.P.map(function (p) { return (p.mod === 'params' ? 'params ' : '') + self.disp(p.type); }).join(', ') + ')'; };
          this.err('CS0121', 'L\'appel est ambigu entre les méthodes ou propriétés suivantes : \'' + dn(sorted[0]) + '\' et \'' + dn(sorted[1]) + '\'', nameNode);
          return null;
        }
      }
      return { sig: { ret: best.cand.ret, params: best.P, conv: best.conv, map: best.map, text: best.cand.text, index: cands.indexOf(best.cand) }, expanded: best.expanded, tbind: best.tbind };
    }
    if (anyErr) return null;
    // erreurs
    var arity = results.filter(function (r) { return !r.fail; });
    if (!arity.length) {
      var namedFail = results.filter(function (r) { return r.fail === 'named'; });
      if (namedFail.length && cands.length === 1) {
        var a = args[namedFail[0].arg];
        this.err('CS1739', 'La meilleure surcharge pour \'' + display + '\' n\'a pas de paramètre nommé \'' + a.name + '\'', at(a.line, a.col, a.line, a.col + a.name.length), { name: a.name });
        return null;
      }
      var missing = results.filter(function (r) { return r.fail === 'missing'; });
      if (cands.length === 1 && missing.length) {
        var c0 = cands[0], pm = c0.params[missing[0].param];
        var disp = localDisplay || (this.ownerDisplay(callee) + '.' + display + '(' + c0.params.map(function (p) { return (p.mod && p.mod !== 'params' ? p.mod + ' ' : '') + self.disp(p.type); }).join(', ') + ')');
        this.err('CS7036', 'Parmi les arguments spécifiés, aucun ne correspond au paramètre obligatoire \'' + pm.name + '\' de \'' + disp + '\'', nameNode, { name: pm.name });
        return null;
      }
      this.err('CS1501', 'Aucune surcharge pour la méthode \'' + display + '\' n\'accepte les arguments ' + args.length, nameNode, { name: display, count: args.length });
      return null;
    }
    // la « meilleure » candidate en échec : celle qui a le moins d'erreurs (première en cas d'égalité)
    arity.sort(function (x, y) { return x.bad.length - y.bad.length; });
    var r0 = arity[0];
    r0.bad.forEach(function (b) {
      var a = args[b.arg], node = a.expr || a.outDecl || a;
      if (b.kind === 'mod') {
        if (b.want) this.err('CS1620', 'L\'argument ' + (b.arg + 1) + ' doit être passé avec le mot clé \'' + b.want + '\'', node, { index: b.arg + 1, modifier: b.want });
        else this.err('CS1615', 'L\'argument ' + (b.arg + 1) + ' ne peut pas être passé avec le mot clé \'' + b.got + '\'', node, { index: b.arg + 1, modifier: b.got });
      } else if (b.from === '#method') {
        this.err('CS1503', 'Argument ' + (b.arg + 1) + NB + ': conversion impossible de \'groupe de méthodes\' en \'' + this.disp(b.to, true) + '\'', node, { index: b.arg + 1, from: 'groupe de méthodes', to: b.to });
      } else {
        this.err('CS1503', 'Argument ' + (b.arg + 1) + NB + ': conversion impossible de \'' + this.disp(b.from, true) + '\' en \'' + (b.to === 'object' && !r0.cand.local ? 'object?' : this.disp(b.to, true)) + '\'', node, { index: b.arg + 1, from: b.from, to: b.to });
      }
    }, this);
    return null;

    function sameSig(a, b) { return a.P.length === b.P.length && a.conv.every(function (t, i) { return t === b.conv[i]; }); }
    function better(r, o) {
      var anyBetter = false;
      for (var i = 0; i < args.length; i++) {
        var b = T.betterTarget(argTypes[i], r.conv[i], o.conv[i]);
        if (argTypes[i] === '#outvar') b = 0;
        if (b < 0) return false;
        if (b > 0) anyBetter = true;
      }
      if (!anyBetter) {
        // forme normale préférée à la forme étendue ; moins de paramètres optionnels
        if (!r.expanded && o.expanded) return true;
        if (r.P.length < o.P.length && r.map.length === args.length) return true;
      }
      return anyBetter;
    }
  };
  C.ownerDisplay = function (callee) {
    if (!callee || !callee.group) return '';
    var g = callee.group;
    if (g.isStatic) return g.owner;
    return this.disp(g.ownerType);
  };
  C.targetOk = function (e, pt) {
    var T = this.T;
    if (e.kind === 'Literal' && e.valueKind === 'null') return T.isRefType(pt) || T.isNullable(pt) || pt === 'object';
    if (e.kind === 'Collection' || e.kind === 'ArrayInit') return T.isArray(pt) || T.isList(pt) || T.isSeq(pt);
    if (e.kind === 'New' && !e.typeRef) return true;
    return false;
  };
  C.finishArgs = function (args, sig, expanded, scope) {
    var T = this.T, self = this;
    args.forEach(function (a, i) {
      var pt = sig.conv[i];
      if (a.outDecl) {
        var dt = a.outDecl.declType === 'var' ? pt : a.outDecl.declType;
        var sym = self.newSym({ name: a.outDecl.name, kind: 'local', isOutDecl: true, type: dt, decl: a.outDecl, line: a.outDecl.line, col: a.outDecl.col, fn: scope.fn, declared: true });
        hide(a.outDecl, 'sym', sym);
        a.outDecl.varType = dt;
        if (a.outDecl.name !== '_') self.declare(scope.declScope || scope, sym, a.outDecl);
        sym.writes.push(false);
        return;
      }
      if (!a.expr || a.discard) return;
      if (a.modifier === 'out' || a.modifier === 'ref') {
        self.lvalue(a.expr, scope, true);
        self.markWrite(a.expr, false);
        if (a.modifier === 'ref' && a.expr.sym) a.expr.sym.reads++;
        return;
      }
      if (needsTarget(a.expr) && pt) { self.expr(a.expr, scope, pt); }
      a.convType = pt;
      if (pt && !T.isError(a.expr.type) && !T.isImplicit(a.expr.type, pt, a.expr.constValue) && !self.targetOk(a.expr, pt)) self.convErr(a.expr.type, pt, a.expr, 'arg', i);
    });
  };

  // ----- conversions -----
  C.convErr = function (from, to, node, ctx, argIndex) {
    var T = this.T;
    if (T.isError(from) || T.isError(to)) return;
    if (from === '#method') {
      var nm = node.kind === 'Member' ? node.name : node.name || '';
      if (node.kind === 'Member') node = at(node.nameLine, node.nameCol, node.nameLine, node.nameEndCol || node.nameCol + node.name.length);
      this.err('CS0428', 'Impossible de convertir le groupe de méthodes \'' + nm + '\' en type non-délégué \'' + this.disp(to, true) + '\'. Souhaitiez-vous appeler la méthode' + NB + '?', node, { name: nm, to: to });
      return;
    }
    if (from.slice(0, 6) === '#type:') {
      this.err('CS0119', '\'' + from.slice(6) + '\' est un type, qui n\'est pas valide dans le contexte donné', node, { name: from.slice(6) });
      return;
    }
    if (from.slice(0, 4) === '#ns:') {
      this.err('CS0118', '\'' + from.slice(4) + '\' est un espace de noms mais est utilisé comme une variable', node);
      return;
    }
    if (ctx === 'arg') {
      this.err('CS1503', 'Argument ' + (argIndex + 1) + NB + ': conversion impossible de \'' + this.disp(from, true) + '\' en \'' + this.disp(to, true) + '\'', node, { index: argIndex + 1, from: from, to: to });
      return;
    }
    var c = T.classify(from, to, node.constValue);
    var lit = node;
    while (lit.kind === 'Paren') lit = lit.expr;
    if (c === 'explicit' && from === 'double' && (to === 'float' || to === 'decimal') && (lit.kind === 'Literal' || (lit.kind === 'Unary' && lit.operand.kind === 'Literal'))) {
      this.err('CS0664', 'Impossible de convertir implicitement un littéral de type double en type \'' + to + '\' ; utilisez un suffixe \'' + (to === 'float' ? 'F' : 'M') + '\' pour créer un littéral de ce type', node, { from: from, to: to });
      return;
    }
    if (c === 'explicit' && node.constValue !== undefined && from === 'int' && T.INTEGRAL[to] && to !== 'char') {
      this.err('CS0031', 'Impossible de convertir la valeur de constante \'' + node.constValue + '\' en \'' + to + '\'', node, { value: node.constValue, to: to });
      return;
    }
    if (c === 'explicit') {
      this.err('CS0266', 'Impossible de convertir implicitement le type \'' + this.disp(from, true) + '\' en \'' + this.disp(to, true) + '\'. Une conversion explicite existe (un cast est-il manquant' + NB + '?)', node, { from: from, to: to });
      return;
    }
    this.err('CS0029', 'Impossible de convertir implicitement le type \'' + this.disp(from, true) + '\' en \'' + this.disp(to, true) + '\'', node, { from: from, to: to });
  };
  C.convert = function (e, to, ctx) {
    var T = this.T;
    if (!e || !to || T.isError(to) || T.isError(e.type)) return;
    if (e.type === 'Collection#') return;
    if (this.targetOk(e, to) && (e.kind !== 'Literal')) return;
    var inner = e; while (inner.kind === 'Paren') inner = inner.expr;
    if (inner.kind === 'Tuple' && T.isTuple(to) && T.tupleElems(to).length === inner.elements.length && !T.isImplicit(e.type, to)) {
      var tels = T.tupleElems(to), self = this;
      inner.elements.forEach(function (x, i) { self.convert(x, tels[i].type, ctx); });
      return;
    }
    if (!T.isImplicit(e.type, to, e.constValue)) this.convErr(e.type, to, e, ctx);
    else if (e.constValue !== undefined && T.NUMERIC[to] && T.NUMERIC[e.type] && e.type !== to) {
      // conversion de constante
      e.convertedConst = this.convertConst(e.constValue, e.type, to);
    }
  };
  C.convertConst = function (v, from, to) {
    var T = this.T;
    if (typeof v !== 'number') return v;
    if (to === 'float') return Math.fround(v);
    if (to === 'double' || to === 'decimal') return v;
    if (T.INTEGRAL[to] && !T.INTEGRAL[from]) return Math.trunc(v);
    return v;
  };

  // ----- lvalues -----
  // vérifie qu'une expression est assignable ; retourne son type
  C.err131 = function (e, incdec) {
    if (incdec) this.err('CS1059', 'L\'opérande d\'un opérateur d\'incrémentation ou de décrémentation doit être une variable, une propriété ou un indexeur', e);
    else this.err('CS0131', 'La partie gauche d\'une assignation doit être une variable, une propriété ou un indexeur', e);
  };
  C.lvalue = function (e, scope, isRefArg, isIncDec) {
    var T = this.T;
    var t;
    if (e.kind === 'Name') {
      t = e.type !== undefined ? e.type : this.expr(e, scope, null, { write: true });
      if (T.isError(t)) return '#error';
      if (t === '#discard') return '#error';
      var sym = e.sym;
      if (!sym) {
        if (isRefArg) this.err('CS1510', 'Une valeur ref ou out doit être une variable qui peut être assignée', e);
        else this.err131(e, isIncDec);
        return '#error';
      }
      if (sym.kind === 'const' || sym.kind === 'function') {
        sym.reads++;
        if (isRefArg) this.err('CS1510', 'Une valeur ref ou out doit être une variable qui peut être assignée', e);
        else this.err131(e, isIncDec);
        return '#error';
      }
      if (sym.isForeach) {
        this.err(isRefArg ? 'CS1657' : 'CS1656', isRefArg ? 'Impossible d\'utiliser \'' + e.name + '\' comme valeur ref ou out, car il s\'agit d\'un \'variable d\'itération foreach\'' : 'Impossible d\'assigner à \'' + e.name + '\', car il s\'agit d\'un \'variable d\'itération foreach\'', e, { name: e.name });
        return '#error';
      }
      return t;
    }
    if (e.kind === 'Paren') return this.lvalue(e.expr, scope, isRefArg, isIncDec);
    t = e.type !== undefined ? e.type : this.expr(e, scope);
    if (T.isError(t)) return '#error';
    if (e.kind === 'Index') {
      var ot = e.object.type;
      if (ot === 'string') {
        this.err('CS0200', 'Impossible d\'assigner la propriété ou l\'indexeur \'string.this[int]\' -- il est en lecture seule', e);
        return '#error';
      }
      if (isRefArg && T.isList(ot)) { this.err('CS0206', 'Une propriété ou un indexeur non ref ne peut pas être utilisé comme paramètre out ou ref', e); return '#error'; }
      return t;
    }
    if (e.kind === 'Member' && e.prop) {
      if (e.prop.set) {
        if (e.member && e.member.tupleIndex !== undefined) {
          var base = e.object; while (base.kind === 'Paren') base = base.expr;
          if (base.kind === 'Name' && base.sym && base.sym.isForeach) {
            this.err('CS1654', 'Impossible de modifier les membres de \'' + base.name + '\', car il s\'agit d\'un \'variable d\'itération foreach\'', e); return '#error';
          }
        }
        if (isRefArg) { this.err('CS0206', 'Une propriété ou un indexeur non ref ne peut pas être utilisé comme paramètre out ou ref', e); return '#error'; }
        return t;
      }
      if (e.constValue !== undefined || (e.object.type && e.object.type.slice(0, 6) === '#type:' && (T.ENUM_VALUES[e.object.type.slice(6)]))) {
        this.err131(e, isIncDec);
        return '#error';
      }
      var owner = e.member.builtin.split('.')[0];
      var shown = owner === 'List' ? this.disp(e.object.type) : owner;
      if (owner === 'Array') shown = 'Array';
      this.err('CS0200', 'Impossible d\'assigner la propriété ou l\'indexeur \'' + shown + '.' + e.name + '\' -- il est en lecture seule', e);
      return '#error';
    }
    if (isRefArg) this.err('CS1510', 'Une valeur ref ou out doit être une variable qui peut être assignée', e);
    else this.err131(e, isIncDec);
    return '#error';
  };
  C.markWrite = function (e, isConst) {
    while (e && e.kind === 'Paren') e = e.expr;
    if (e && e.kind === 'Name' && e.sym && e.sym.kind !== 'function') e.sym.writes.push(!!isConst);
  };

  C.e_Assign = function (e, scope, target, opts) {
    var T = this.T;
    var tgt = e.target;
    var tt;
    if (tgt.kind === 'Name') tt = this.expr(tgt, scope, null, { write: e.op === '=' });
    else tt = this.expr(tgt, scope);
    if (tt === '#discard' && e.op === '=') { this.expr(e.value, scope); return e.value.type; }
    var lt = this.lvalue(tgt, scope);
    if (e.op === '=') {
      var vt = this.expr(e.value, scope, T.isError(lt) ? null : lt);
      if (!T.isError(lt)) this.convert(e.value, lt, 'assign');
      this.markWrite(tgt, this.isConstantish(e.value) && !T.isError(lt) && T.classify(e.value.type, lt, e.value.constValue) !== 'none');
      return T.isError(lt) ? '#error' : lt;
    }
    // affectation composée
    var vt2 = this.expr(e.value, scope);
    if (tgt.kind === 'Name' && tgt.sym) { this.markWrite(tgt, false); }
    if (T.isError(lt) || T.isError(vt2)) return T.isError(lt) ? '#error' : lt;
    var op = e.op.slice(0, -1);
    if (op === '??') {
      if (!T.isRefType(lt) && !T.isNullable(lt)) { this.err('CS0019', 'Impossible d\'appliquer l\'opérateur \'??=\' aux opérandes de type \'' + this.disp(lt) + '\' et \'' + this.disp(vt2) + '\'', e); return lt; }
      this.convert(e.value, T.underlying(lt), 'assign');
      return lt;
    }
    var rt = this.binaryType(op, lt, vt2, tgt, e.value);
    if (!rt) {
      this.err('CS0019', 'Impossible d\'appliquer l\'opérateur \'' + e.op + '\' aux opérandes de type \'' + this.disp(lt) + '\' et \'' + this.disp(vt2) + '\'', e, { op: e.op, left: lt, right: vt2 });
      return lt;
    }
    e.opType = rt;
    if (!T.isImplicit(rt, lt)) {
      var c = T.classify(rt, lt);
      if (c === 'explicit' && (T.isImplicit(vt2, lt, e.value.constValue) || op === '<<' || op === '>>')) return lt;
      this.convErr(rt, lt, e, 'assign');
    }
    return lt;
  };

  // ----- opérateurs -----
  C.binaryType = function (op, a, b, le, re) {
    var T = this.T;
    var ua = T.underlying(a), ub = T.underlying(b);
    var lifted = T.isNullable(a) || T.isNullable(b);
    var r = this.binaryType0(op, ua, ub, le, re);
    if (r && lifted && r !== 'bool' && T.isValueType(r)) return r + '?';
    return r;
  };
  C.binaryType0 = function (op, a, b, le, re) {
    var T = this.T;
    switch (op) {
      case '+':
        if (a === 'string' || b === 'string') {
          if (a === 'void' || b === 'void' || a === '#method' || b === '#method') return null;
          return 'string';
        }
        if (a === 'null' && b === 'null') return null;
        // fall through
      case '-': case '*': case '/': case '%':
        if (T.isEnum(a) && T.NUMERIC[b] && (op === '+' || op === '-')) return a;
        if (op === '-' && a === 'DateTime' && b === 'DateTime') return 'TimeSpan';
        if (op === '+' && a === 'DateTime' && b === 'TimeSpan') return 'DateTime';
        if ((op === '+' || op === '-') && a === 'TimeSpan' && b === 'TimeSpan') return 'TimeSpan';
        return this.numPromote(a, b, le, re);
      case '<': case '>': case '<=': case '>=':
        if (T.isEnum(a) && a === b) return 'bool';
        if (a === 'DateTime' && b === 'DateTime' || a === 'TimeSpan' && b === 'TimeSpan') return 'bool';
        return this.numPromote(a, b, le, re) ? 'bool' : null;
      case '==': case '!=':
        if (this.numPromote(a, b, le, re)) return 'bool';
        if (a === 'bool' && b === 'bool') return 'bool';
        if (a === 'string' && b === 'string') return 'bool';
        if (T.isEnum(a) && a === b) return 'bool';
        if (a === 'null' && (T.isRefType(b) || T.isNullable(b) || b === 'object' || b === 'null')) return 'bool';
        if (b === 'null' && (T.isRefType(a) || T.isNullable(a) || a === 'object')) return 'bool';
        if (a === 'object' && T.isRefType(b) || b === 'object' && T.isRefType(a)) return 'bool';
        if (T.isTuple(a) && T.isTuple(b) && T.tupleElems(a).length === T.tupleElems(b).length) return 'bool';
        if ((a === 'DateTime' || a === 'TimeSpan' || a === 'ConsoleKeyInfo') && a === b) return a === 'ConsoleKeyInfo' ? null : 'bool';
        if (T.same(a, b) && T.isRefType(a)) return 'bool';
        if (T.isEnum(a) && b === 'int' && re && re.constValue === 0 || T.isEnum(b) && a === 'int' && le && le.constValue === 0) return 'bool';
        return null;
      case '&&': case '||':
        return a === 'bool' && b === 'bool' ? 'bool' : null;
      case '&': case '|': case '^':
        if (a === 'bool' && b === 'bool') return 'bool';
        if (T.isEnum(a) && a === b) return a;
        var p = this.numPromote(a, b, le, re);
        return p && T.INTEGRAL[p] ? p : null;
      case '<<': case '>>':
        var pa = T.unaryPromote(a);
        if (!pa || !T.INTEGRAL[pa] || !T.isImplicit(b, 'int', re ? re.constValue : undefined)) return null;
        return pa;
    }
    return null;
  };
  C.numPromote = function (a, b, le, re) {
    var T = this.T;
    // constantes int converties vers uint/ulong si positives
    if ((a === 'uint' || a === 'ulong') && b === 'int' && re && re.constValue >= 0) b = a;
    if ((b === 'uint' || b === 'ulong') && a === 'int' && le && le.constValue >= 0) a = b;
    return T.promote(a, b);
  };

  C.e_Binary = function (e, scope, target) {
    var T = this.T;
    var a = this.expr(e.left, scope);
    var b = this.expr(e.right, scope);
    if (e.op === '??') {
      if (T.isError(a) || T.isError(b)) return T.isError(a) ? b : a;
      if (!T.isRefType(a) && !T.isNullable(a) && a !== 'null') {
        this.err('CS0019', 'Impossible d\'appliquer l\'opérateur \'??\' aux opérandes de type \'' + this.disp(a) + '\' et \'' + this.disp(b) + '\'', e, { op: '??', left: a, right: b });
        return '#error';
      }
      var ua = T.underlying(a);
      if (T.isImplicit(b, ua, e.right.constValue)) return T.isNullable(b) ? a : ua;
      if (T.isImplicit(ua, b)) return b;
      this.err('CS0019', 'Impossible d\'appliquer l\'opérateur \'??\' aux opérandes de type \'' + this.disp(a) + '\' et \'' + this.disp(b) + '\'', e, { op: '??', left: a, right: b });
      return '#error';
    }
    if (T.isError(a) || T.isError(b)) return e.op.match(/^(==|!=|<|>|<=|>=|&&|\|\|)$/) ? 'bool' : '#error';
    var rt = this.binaryType(e.op, a, b, e.left, e.right);
    if (!rt) {
      this.err('CS0019', 'Impossible d\'appliquer l\'opérateur \'' + e.op + '\' aux opérandes de type \'' + this.dispOperand(a, e.left) + '\' et \'' + this.dispOperand(b, e.right) + '\'', e, { op: e.op, left: a, right: b });
      return '#error';
    }
    // type des opérandes après promotion (utile à l'interpréteur)
    if (/^(\+|-|\*|\/|%|<|>|<=|>=|==|!=|&|\||\^)$/.test(e.op)) {
      var p = this.numPromote(T.underlying(a), T.underlying(b), e.left, e.right);
      if (p && !(e.op === '+' && (a === 'string' || b === 'string'))) e.operandType = p;
    }
    this.foldBinary(e, rt);
    return rt;
  };
  C.dispOperand = function (t, node) {
    if (t === '#method') return 'groupe de méthodes';
    if (t === 'null') return '<null>';
    return this.disp(t);
  };
  C.foldBinary = function (e, rt) {
    var T = this.T;
    var l = e.left.constValue, r = e.right.constValue;
    if (l === undefined || r === undefined) return;
    var ot = e.operandType;
    var op = e.op, v;
    if (rt === 'string') {
      if (e.left.type === 'string' && e.right.type === 'string') this.setConst(e, String(l) + String(r));
      return;
    }
    if (rt === 'bool' && (e.left.type === 'bool')) {
      switch (op) { case '&&': case '&': v = l && r; break; case '||': case '|': v = l || r; break; case '^': v = l !== r; break; case '==': v = l === r; break; case '!=': v = l !== r; break; }
      if (v !== undefined) this.setConst(e, v);
      return;
    }
    if (typeof l !== 'number' || typeof r !== 'number') { if (typeof l === 'string' && typeof r === 'string' && (op === '==' || op === '!=')) this.setConst(e, op === '==' ? l === r : l !== r); return; }
    var isInt = ot && T.INTEGRAL[ot];
    if (isInt && (op === '/' || op === '%') && r === 0) {
      this.err('CS0020', 'Division par zéro constant', e);
      return;
    }
    switch (op) {
      case '+': v = l + r; break; case '-': v = l - r; break; case '*': v = l * r; break;
      case '/': v = isInt ? Math.trunc(l / r) : l / r; break;
      case '%': v = l % r; break;
      case '<': v = l < r; break; case '>': v = l > r; break; case '<=': v = l <= r; break; case '>=': v = l >= r; break;
      case '==': v = l === r; break; case '!=': v = l !== r; break;
      case '&': v = isInt ? (ot === 'int' ? (l & r) : Number(BigInt(l) & BigInt(r))) : undefined; break;
      case '|': v = isInt ? (ot === 'int' ? (l | r) : Number(BigInt(l) | BigInt(r))) : undefined; break;
      case '^': v = isInt ? (ot === 'int' ? (l ^ r) : Number(BigInt(l) ^ BigInt(r))) : undefined; break;
      case '<<': v = rt === 'int' ? (l << (r & 31)) : undefined; break;
      case '>>': v = rt === 'int' ? (l >> (r & 31)) : undefined; break;
    }
    if (v === undefined) return;
    if (typeof v === 'number' && isInt && rt !== 'bool') {
      var rg = T.RANGES[rt];
      if (rg && (v < rg[0] || v > rg[1]) && (rt === 'int' || rt === 'uint' || (Math.abs(v) < 9e15))) {
        this.err('CS0220', 'L\'opération engendre un dépassement de capacité au moment de la compilation dans le mode checked', e);
        return;
      }
    }
    if (rt === 'float') v = Math.fround(v);
    this.setConst(e, v);
  };

  C.e_Unary = function (e, scope) {
    var T = this.T;
    var op = e.op;
    if (op === '++' || op === '--') {
      var t0 = this.expr(e.operand, scope);
      if (T.isError(t0)) return '#error';
      var lt = this.lvalue(e.operand, scope, false, true);
      if (e.operand.sym) e.operand.sym.reads++;
      this.markWrite(e.operand, false);
      if (T.isError(lt)) return '#error';
      if (!T.NUMERIC[T.underlying(lt)] && !T.isEnum(lt)) { this.err('CS0023', 'Impossible d\'appliquer l\'opérateur \'' + op + '\' à un opérande de type \'' + this.disp(lt) + '\'', e); return '#error'; }
      return lt;
    }
    if (op === '^') { this.expr(e.operand, scope); this.err('NS001', CS.NSmsg('l\'index depuis la fin (^1)', false), e); return '#error'; }
    var t = this.expr(e.operand, scope);
    if (T.isError(t)) return '#error';
    var u = T.underlying(t), r = null;
    if (op === '!') r = u === 'bool' ? 'bool' : null;
    else if (op === '-') { r = T.unaryPromote(u); if (r === 'ulong') r = null; if (r === 'uint') r = 'long'; }
    else if (op === '+') r = T.unaryPromote(u);
    else if (op === '~') { r = T.unaryPromote(u); if (r && !T.INTEGRAL[r]) r = null; if (T.isEnum(u)) r = u; }
    if (!r) {
      this.err('CS0023', 'Impossible d\'appliquer l\'opérateur \'' + op + '\' à un opérande de type \'' + this.dispOperand(t) + '\'', e, { op: op, type: t });
      return '#error';
    }
    var c = e.operand.constValue;
    if (c !== undefined) {
      if (op === '!') this.setConst(e, !c);
      else if (op === '-') this.setConst(e, -c === 0 && r !== 'double' && r !== 'float' ? 0 : -c);
      else if (op === '+') this.setConst(e, c);
      else if (op === '~' && r === 'int') this.setConst(e, ~c);
    }
    if (T.isNullable(t) && r !== 'bool') r = r + '?';
    return r;
  };
  C.e_Postfix = function (e, scope) {
    var T = this.T;
    var t0 = this.expr(e.operand, scope);
    if (T.isError(t0)) return '#error';
    var lt = this.lvalue(e.operand, scope, false, true);
    if (e.operand.sym) e.operand.sym.reads++;
    this.markWrite(e.operand, false);
    if (T.isError(lt)) return '#error';
    if (!T.NUMERIC[T.underlying(lt)] && !T.isEnum(lt)) { this.err('CS0023', 'Impossible d\'appliquer l\'opérateur \'' + e.op + '\' à un opérande de type \'' + this.disp(lt) + '\'', e); return '#error'; }
    return lt;
  };

  C.e_Conditional = function (e, scope, target) {
    var T = this.T;
    this.cond(e.cond, scope);
    var a = this.expr(e.then, scope, target);
    var b = this.expr(e['else'], scope, target);
    if (T.isError(a) || T.isError(b)) return T.isError(a) ? (T.isError(b) ? '#error' : b) : a;
    var t = null;
    if (T.same(a, b)) t = a;
    else if (a === 'null' && (T.isRefType(b) || T.isNullable(b))) t = b;
    else if (b === 'null' && (T.isRefType(a) || T.isNullable(a))) t = a;
    else {
      var ab = T.isImplicit(a, b, e.then.constValue), ba = T.isImplicit(b, a, e['else'].constValue);
      if (ab && !ba) t = b; else if (ba && !ab) t = a;
      else if (ab && ba) t = T.isImplicit(a, b) ? b : a;
    }
    if (!t) {
      if (target && !T.isError(target)) {
        // expression conditionnelle typée par la cible (C# 9)
        this.convert(e.then, target, 'assign');
        this.convert(e['else'], target, 'assign');
        e.targetTyped = true;
        return target;
      }
      this.err('CS0173', 'Impossible de déterminer le type d\'expression conditionnelle, car il n\'existe pas de conversion implicite entre \'' + this.dispOperand(a) + '\' et \'' + this.dispOperand(b) + '\'', e, { left: a, right: b });
      return '#error';
    }
    if (e.cond.constValue !== undefined && e.then.constValue !== undefined && e['else'].constValue !== undefined) this.setConst(e, e.cond.constValue ? e.then.constValue : e['else'].constValue);
    return t;
  };

  C.e_Cast = function (e, scope) {
    var T = this.T;
    var tt = this.resolveTypeRef(e.typeRef);
    var st = this.expr(e.expr, scope, T.isError(tt) ? null : tt);
    if (T.isError(tt)) return '#error';
    if (T.isError(st)) return tt;
    var c = T.classify(st, tt, e.expr.constValue);
    if (c === 'none' && !(this.targetOk(e.expr, tt))) {
      if (st === '#method') this.err('CS0030', 'Impossible de convertir le type \'groupe de méthodes\' en \'' + this.disp(tt) + '\'', e);
      else this.err('CS0030', 'Impossible de convertir le type \'' + this.disp(st, true) + '\' en \'' + this.disp(tt, true) + '\'', e, { from: st, to: tt });
      return tt;
    }
    var v = e.expr.constValue;
    if (v !== undefined && (T.NUMERIC[tt] || tt === 'bool' || tt === 'string')) {
      if (typeof v === 'number' && T.NUMERIC[tt]) {
        var r = v;
        if (T.INTEGRAL[tt] && !T.INTEGRAL[st]) r = Math.trunc(v);
        if (tt === 'int') r = r | 0; else if (tt === 'char' || tt === 'ushort') r = r & 0xFFFF; else if (tt === 'byte') r = r & 0xFF;
        else if (tt === 'short') r = (r << 16) >> 16; else if (tt === 'sbyte') r = (r << 24) >> 24; else if (tt === 'uint') r = r >>> 0;
        else if (tt === 'float') r = Math.fround(r);
        this.setConst(e, r);
      } else if (st === tt) this.setConst(e, v);
    }
    if (T.isEnum(tt) && typeof v === 'number') this.setConst(e, v);
    return tt;
  };

  C.e_Index = function (e, scope) {
    var T = this.T, self = this;
    var ot = this.expr(e.object, scope);
    var its = e.indices.map(function (x) { return x ? self.expr(x, scope, 'int') : '#error'; });
    if (T.isError(ot)) return '#error';
    var idxType = 'int', rt, rank = 1;
    if (ot === 'string') rt = 'char';
    else if (T.isArray(ot)) { rt = T.elemOf(ot); rank = T.rankOf(ot); }
    else if (T.isList(ot)) rt = T.genArg(ot);
    else {
      this.err('CS0021', 'Impossible d\'appliquer l\'indexation à l\'aide de [] à une expression de type \'' + this.dispOperand(ot) + '\'', e, { type: ot });
      return '#error';
    }
    if (e.indices.length !== rank) {
      this.err('CS0022', 'Nombre d\'index incorrect dans []' + NB + '; ' + rank + ' attendu', e, { expected: rank });
      return rt;
    }
    e.indices.forEach(function (x) {
      if (!x) return;
      if (T.isArray(ot) && (x.type === 'long' || x.type === 'uint' || x.type === 'ulong')) return;
      self.convert(x, idxType, 'assign');
    });
    void its;
    return rt;
  };

  C.e_New = function (e, scope, target) {
    var T = this.T, self = this;
    var t;
    if (!e.typeRef) {
      if (!target || T.isError(target)) {
        if (!target) this.err('CS8754', 'Il n\'existe aucun type cible pour \'new()\'', e);
        this.args(e.args, scope);
        return '#error';
      }
      t = target;
      e.impliedType = t;
    } else {
      t = this.resolveTypeRef(e.typeRef);
      if (T.isError(t)) { this.args(e.args, scope); return '#error'; }
    }
    var argTypes = this.args(e.args, scope);
    var sigs = null;
    if (T.isList(t)) sigs = ['void()', 'void(int capacity)', 'void(IEnumerable<T> collection)'].map(function (s) { var p = T.parseSig(s); p.params.forEach(function (q) { q.type = T.subst(q.type, T.genArg(t)); }); return p; });
    else if (t === 'Random') sigs = [T.parseSig('void()'), T.parseSig('void(int Seed)')];
    else if (t === 'string') sigs = [T.parseSig('void(char c, int count)'), T.parseSig('void(char[] value)'), T.parseSig('void(char[] value, int startIndex, int length)')];
    else if (t === 'Stopwatch') sigs = [T.parseSig('void()')];
    else if (T.isException(t)) sigs = [T.parseSig('void()'), T.parseSig('void(string message)'), T.parseSig('void(string message, Exception innerException)')];
    else if (t === 'DateTime') sigs = [T.parseSig('void()'), T.parseSig('void(int year, int month, int day)'), T.parseSig('void(int year, int month, int day, int hour, int minute, int second)')];
    else if (t === 'TimeSpan') sigs = [T.parseSig('void()'), T.parseSig('void(int hours, int minutes, int seconds)'), T.parseSig('void(int days, int hours, int minutes, int seconds)')];
    else if (t === 'CultureInfo') sigs = [T.parseSig('void(string name)')];
    else if (t === 'ConsoleKeyInfo') sigs = [T.parseSig('void()'), T.parseSig('void(char keyChar, ConsoleKey key, bool shift, bool alt, bool control)')];
    else if (T.NUMERIC[t] || t === 'bool' || T.isTuple(t) || T.isEnum(t)) sigs = [T.parseSig('void()')];
    else if (T.isArray(t)) { this.err('CS1586', 'La création de tableau doit posséder une taille de tableau ou un initialiseur de tableau', e); return t; }
    else if (t === 'object') sigs = [T.parseSig('void()')];
    else {
      var st = t.slice(0, 1) === '#' ? t : t;
      this.err('CS0144', 'Impossible de créer une instance de la classe abstraite ou de l\'interface \'' + this.disp(st) + '\'', e);
      return '#error';
    }
    var cands = sigs.map(function (s) { return { ret: t, params: s.params, text: s.text }; });
    var nameNode = e.typeRef || e;
    var res = this.resolve(cands, e.args, argTypes, nameNode, T.isList(t) ? 'List' : this.disp(t), null, null, scope);
    if (res) {
      hide(e, 'sig', res.sig);
      e.ctorIndex = res.sig.index;
      this.finishArgs(e.args, res.sig, res.expanded, scope);
    }
    if (e.init) {
      if (T.isList(t)) {
        var el = T.genArg(t);
        e.init.forEach(function (x) { self.expr(x, scope, el); self.convertCollectionElem(x, el, t); });
      } else {
        this.err('NS001', CS.NSmsg('les initialiseurs d\'objet { … } sur ce type', false), e);
      }
    }
    return t;
  };
  C.convertCollectionElem = function (x, el, listType) {
    var T = this.T;
    if (T.isError(x.type) || T.isError(el)) return;
    if (!T.isImplicit(x.type, el, x.constValue) && !this.targetOk(x, el)) {
      this.err('CS1950', 'La meilleure méthode Add surchargée \'' + this.disp(listType) + '.Add(' + this.disp(el) + ')\' pour l\'initialiseur de collection comporte des arguments non valides', x);
      this.convErr(x.type, el, x, 'arg', 0);
    }
  };

  C.e_NewArray = function (e, scope, target) {
    var T = this.T, self = this;
    var et;
    if (!e.elemType) {
      // new[] { … } : type commun des éléments
      if (!e.init) return '#error';
      var types = [];
      this.walkInit(e.init, function (x) { types.push(self.expr(x, scope)); }, 1);
      var best = this.bestCommon(types);
      if (!best) { this.err('CS0826', 'Aucun type correspondant n\'a été trouvé pour le tableau implicitement typé', e); return '#error'; }
      et = best;
      var at0 = T.arrayOf(et, e.rank);
      this.checkInit(e.init, at0, scope, true);
      return at0;
    }
    et = this.resolveTypeRef(e.elemType);
    e.sizes.forEach(function (s) { if (s) { self.expr(s, scope, 'int'); if (!T.isError(s.type) && !T.isImplicit(s.type, 'long')) self.convert(s, 'int', 'assign'); } });
    if (T.isError(et)) { if (e.init) this.walkInit(e.init, function (x) { self.expr(x, scope); }, 99); return '#error'; }
    var arrT = T.arrayOf(et, e.rank);
    if (!e.init && e.sizes.every(function (s) { return !s; })) {
      this.err('CS1586', 'La création de tableau doit posséder une taille de tableau ou un initialiseur de tableau', at(e.sizeLine || e.line, e.sizeCol || e.col, e.sizeLine || e.line, (e.sizeCol || e.col) + 1 + e.rank));
      return arrT;
    }
    if (e.init) {
      this.checkInit(e.init, arrT, scope, true);
      // tailles constantes = longueur de l'initialiseur
      var lvl = e.init;
      for (var d = 0; d < e.sizes.length; d++) {
        var s = e.sizes[d];
        if (s && lvl && lvl.kind === 'ArrayInit') {
          if (s.constValue === undefined) { this.err('CS0150', 'Une valeur de constante est attendue', s); break; }
          if (s.constValue !== lvl.elements.length) { this.err('CS0847', 'Un initialiseur de tableau de longueur \'' + s.constValue + '\' est attendu', lvl, { expected: s.constValue }); break; }
        }
        lvl = lvl && lvl.elements && lvl.elements[0];
      }
    }
    return arrT;
  };
  function atf(line, col, endLine, endCol) { return { line: line, col: col, endLine: endLine, endCol: endCol }; }
  var at = atf;
  C.walkInit = function (init, f, depth) {
    var self = this;
    init.elements.forEach(function (x) { if (x.kind === 'ArrayInit' && depth > 1) self.walkInit(x, f, depth - 1); else f(x); });
  };
  C.bestCommon = function (types) {
    var T = this.T;
    var cands = types.filter(function (t) { return !T.isError(t) && t !== 'null'; });
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (types.every(function (t) { return T.isError(t) || T.isImplicit(t, c); })) return c;
    }
    return null;
  };
  // vérifie un initialiseur { … } pour un tableau de type at
  C.checkInit = function (init, at0, scope, top) {
    var T = this.T, self = this;
    init.type = at0;
    var rank = T.rankOf(at0), et = T.elemOf(at0);
    function rec(node, depth) {
      node.type = depth === rank ? at0 : '#init';
      node.elements.forEach(function (x) {
        if (depth > 1) {
          if (x.kind !== 'ArrayInit') { self.err('CS0846', 'Un initialiseur de tableau imbriqué est attendu', x); self.expr(x, scope); return; }
          rec(x, depth - 1);
        } else {
          if (x.kind === 'ArrayInit') {
            if (T.isArray(et)) { self.checkInit(x, et, scope); return; }
            self.err('CS0623', 'Les initialiseurs de tableau ne peuvent être utilisés que dans un initialiseur de variable ou de champ. Essayez plutôt d\'utiliser une expression new.', x);
            return;
          }
          self.expr(x, scope, et);
          self.convert(x, et, 'assign');
        }
      });
      // longueurs régulières pour les tableaux multidimensionnels
      if (depth > 1) {
        var lens = node.elements.map(function (x) { return x.elements ? x.elements.length : -1; });
        if (lens.some(function (l) { return l !== lens[0]; })) self.err('CS0847', 'Un initialiseur de tableau de longueur \'' + lens[0] + '\' est attendu', node.elements[lens.findIndex(function (l) { return l !== lens[0]; })]);
      }
    }
    rec(init, rank);
  };
  C.e_ArrayInit = function (e, scope, target) {
    var T = this.T;
    if (target && T.isArray(target)) { this.checkInit(e, target, scope, true); return target; }
    if (target && (T.isList(target))) {
      this.err('CS0622', 'Un initialiseur de tableau peut seulement être utilisé dans un initialiseur de variable ou de champ. Essayez plutôt d\'utiliser une expression new.', e);
      return '#error';
    }
    var self = this;
    if (!target || !T.isError(target)) {
      this.err('CS0622', 'Un initialiseur de tableau peut seulement être utilisé dans un initialiseur de variable ou de champ. Essayez plutôt d\'utiliser une expression new.', e);
    }
    e.elements.forEach(function (x) { if (x.kind !== 'ArrayInit') self.expr(x, scope); });
    return '#error';
  };
  C.e_Collection = function (e, scope, target) {
    var T = this.T, self = this;
    if (!target) {
      e.elements.forEach(function (x) { self.expr(x, scope); });
      this.err('CS9176', 'Il n\'existe aucun type cible pour l\'expression de collection.', e);
      return '#error';
    }
    if (T.isError(target)) { e.elements.forEach(function (x) { self.expr(x, scope); }); return '#error'; }
    var el = null;
    if (T.isArray(target) && T.rankOf(target) === 1) el = T.elemOf(target);
    else if (T.isList(target) || T.isSeq(target)) el = T.genArg(target);
    if (!el) {
      e.elements.forEach(function (x) { self.expr(x, scope); });
      this.err('CS9174', 'Impossible d\'initialiser le type \'' + this.disp(target) + '\' avec un littéral de collection, car le type n\'est pas constructible.', e);
      return '#error';
    }
    e.elements.forEach(function (x) { self.expr(x, scope, el); self.convert(x, el, 'assign'); });
    return T.isSeq(target) ? 'List<' + el + '>' : target;
  };
  C.e_Tuple = function (e, scope, target) {
    var T = this.T, self = this;
    var tels = target && T.isTuple(target) ? T.tupleElems(target) : null;
    if (tels && tels.length !== e.elements.length) tels = null;
    var parts = e.elements.map(function (x, i) {
      if (x.kind === 'DeclExpr') { x.type = '#error'; return { type: '#error', name: null }; }
      var t = self.expr(x, scope, tels ? tels[i].type : null);
      if (t === 'null' && tels) t = tels[i].type;
      return { type: t, name: x.tupleName || (x.kind === 'Name' && !target ? null : null) };
    });
    if (parts.some(function (p) { return T.isError(p.type); })) return '#error';
    if (parts.some(function (p) { return p.type === 'void' || p.type === 'null' || p.type === '#method'; })) {
      var bad = e.elements[parts.findIndex(function (p) { return p.type === 'void' || p.type === 'null' || p.type === '#method'; })];
      this.err('CS8210', 'Un littéral de tuple ne peut pas avoir de valeur sans type ou de type void', bad);
      return '#error';
    }
    var cv = true;
    return T.tupleType(parts);
  };
  C.e_DeclExpr = function (e) { return '#error'; };

  C.e_SwitchExpr = function (e, scope, target) {
    var T = this.T, self = this;
    var gt = this.expr(e.expr, scope);
    var sc = new Scope(scope, scope.fn);
    hide(e, 'scope', sc);
    var types = [];
    var hasDiscard = false;
    e.arms.forEach(function (arm) {
      if (arm.pattern) self.pattern(arm.pattern, gt, sc, false); else hasDiscard = true;
      if (arm.when) self.cond(arm.when, sc);
      if (arm.result) types.push(self.expr(arm.result, sc, target));
    });
    var best = this.bestCommon(types);
    if (!best && types.every(function (t) { return t === 'null'; })) best = null;
    if (!best) {
      if (target && !T.isError(target)) { best = target; e.targetTyped = true; }
      else if (!types.some(function (t) { return T.isError(t); })) { this.err('CS8506', 'Aucun type optimal n\'a été trouvé pour l\'expression switch.', at(e.line, e.col, e.line, e.col)); return '#error'; }
      else return '#error';
    }
    e.arms.forEach(function (arm) { if (arm.result) self.convert(arm.result, best, 'assign'); });
    if (!hasDiscard && !T.isError(gt) && !this.exhaustive(e, gt)) {
      var kw = this.switchKeyword(e);
      this.warn('CS8509', 'L\'expression switch ne prend pas en charge toutes les entrées possibles (elle n\'est pas exhaustive). Par exemple, le modèle \'' + this.unhandledExample(e, gt) + '\' n\'est pas couvert.', kw);
    }
    return best;
  };
  C.switchKeyword = function (e) {
    // position du mot-clé switch : juste après l'expression testée
    var src = this.code, lines = src.split('\n');
    var l = e.expr.endLine, c = e.expr.endCol;
    var line = lines[l - 1] || '';
    var idx = line.indexOf('switch', c - 1);
    if (idx >= 0) return at(l, idx + 1, l, idx + 7);
    for (var i = l; i < lines.length; i++) { var k = lines[i].indexOf('switch'); if (k >= 0) return at(i + 1, k + 1, i + 1, k + 7); }
    return e;
  };
  C.exhaustive = function (e, gt) {
    if (gt === 'bool') {
      var vals = {};
      e.arms.forEach(function (a) { if (a.pattern && a.pattern.constValue !== undefined && !a.when) vals[a.pattern.constValue] = 1; });
      return vals['true'] && vals['false'];
    }
    return false;
  };
  C.unhandledExample = function (e, gt) {
    var T = this.T;
    if (gt === 'int' || gt === 'long' || gt === 'short' || gt === 'sbyte') {
      // cherche une valeur non couverte : 0, puis les bornes
      var arms = e.arms.filter(function (a) { return a.pattern && !a.when; });
      var covered = function (v) { return arms.some(function (a) { return patMatch(a.pattern, v); }); };
      if (!covered(0)) return '0';
      var rels = [];
      arms.forEach(function (a) { collectNums(a.pattern, rels); });
      var cands = [];
      rels.forEach(function (v) { cands.push(v - 1, v + 1, v); });
      cands.sort(function (a, b) { return a - b; });
      for (var i = 0; i < cands.length; i++) if (!covered(cands[i])) return String(cands[i]);
      return gt + '.MinValue';
    }
    if (gt === 'double' || gt === 'float' || gt === 'decimal') {
      var arms2 = e.arms.filter(function (a) { return a.pattern && !a.when; });
      if (gt === 'double' || gt === 'float') {
        if (!arms2.some(function (a) { return patMatch(a.pattern, NaN); })) return 'double.NaN'.replace('double', gt);
      }
      return '0';
    }
    if (gt === 'string') return 'null';
    if (gt === 'char') {
      var arms3 = e.arms.filter(function (a) { return a.pattern && !a.when; });
      for (var c = 0; c < 128; c++) if (!arms3.some(function (a) { return patMatch(a.pattern, c); })) return c < 32 ? '\'\\u' + ('000' + c.toString(16)).slice(-4) + '\'' : '\'' + String.fromCharCode(c) + '\'';
      return '_';
    }
    if (T.isEnum(gt)) {
      var names = T.ENUM_NAMES[gt], used = {};
      e.arms.forEach(function (a) { if (a.pattern && a.pattern.constValue !== undefined) used[a.pattern.constValue] = 1; });
      for (var k in names) if (!used[k]) return gt + '.' + names[k];
      return '_';
    }
    return '_';
    function collectNums(p, out) {
      if (!p) return;
      if (p.kind === 'PatRel' && typeof p.value.constValue === 'number') out.push(p.value.constValue);
      else if (p.kind === 'PatBinary') { collectNums(p.left, out); collectNums(p.right, out); }
      else if (p.kind === 'PatNot') collectNums(p.operand, out);
      else if (typeof p.constValue === 'number') out.push(p.constValue);
    }
    function patMatch(p, v) {
      if (!p) return true;
      switch (p.kind) {
        case 'PatRel': var r = p.value.constValue; if (typeof r !== 'number') return false;
          return p.op === '<' ? v < r : p.op === '>' ? v > r : p.op === '<=' ? v <= r : v >= r;
        case 'PatBinary': return p.op === 'and' ? patMatch(p.left, v) && patMatch(p.right, v) : patMatch(p.left, v) || patMatch(p.right, v);
        case 'PatNot': return !patMatch(p.operand, v);
        case 'PatDiscard': return true;
        case 'PatType': return true;
      }
      return p.constValue === v;
    }
  };

  // motifs (case, switch expression, is)
  C.pattern = function (p, gt, scope, isCase) {
    var T = this.T, self = this;
    if (!p) return;
    switch (p.kind) {
      case 'PatRel':
        this.expr(p.value, scope, T.underlying(gt));
        if (!T.isError(gt) && !T.isError(p.value.type)) {
          if (!T.NUMERIC[T.underlying(gt)] && !T.isEnum(gt)) this.err('CS8781', 'Les modèles relationnels ne peuvent pas être utilisés pour une valeur de type \'' + this.disp(gt) + '\'.', p);
          else this.convert(p.value, T.underlying(gt), 'assign');
          if (p.value.constValue === undefined) this.err('CS0150', 'Une valeur de constante est attendue', p.value);
        }
        return;
      case 'PatBinary': this.pattern(p.left, gt, scope, isCase); this.pattern(p.right, gt, scope, isCase); return;
      case 'PatNot': this.pattern(p.operand, gt, scope, isCase); return;
      case 'PatDiscard': return;
      case 'PatType':
        var tt = this.resolveTypeRef(p.typeRef);
        p.patType = tt;
        if (p.name) {
          var sym = this.newSym({ name: p.name, kind: 'local', isPattern: true, type: tt, decl: p, line: p.nameLine, col: p.nameCol, fn: scope.fn, declared: true });
          sym.writes.push(false);
          hide(p, 'sym', sym);
          this.declare(scope, sym, at(p.nameLine, p.nameCol, p.nameLine, p.nameCol + p.name.length));
        }
        return;
    }
    // motif constant : expression
    var t = this.expr(p, scope, T.isError(gt) ? null : T.underlying(gt));
    if (T.isError(gt) || T.isError(t)) return;
    if (t === 'null') { if (!T.isRefType(gt) && !T.isNullable(gt)) this.err('CS0037', 'Impossible de convertir null en \'' + this.disp(gt) + '\', car il s\'agit d\'un type valeur qui n\'autorise pas les valeurs null', p); return; }
    if (!T.isImplicit(t, T.underlying(gt), p.constValue)) {
      this.convErr(t, T.underlying(gt), p, 'assign');
      return;
    }
    if (p.constValue === undefined) {
      this.err('CS9135', 'Une valeur constante de type \'' + this.disp(gt) + '\' est attendue', p);
    } else if (T.NUMERIC[gt] && T.NUMERIC[t] && t !== gt) {
      p.constValue = this.convertConst(p.constValue, t, gt);
    }
  };
  C.e_Is = function (e, scope) {
    var T = this.T;
    var t = this.expr(e.expr, scope);
    if (e.typeRef && !e.pattern) {
      e.isType = this.resolveTypeRef(e.typeRef);
    } else if (e.pattern) {
      this.pattern(e.pattern, t, scope.declScope || scope, false);
    }
    return 'bool';
  };
  C.e_PatRel = function () { return '#error'; };

  // ======================================================================
  //  Analyse de flux : affectation définie, chemins de retour, inaccessible
  // ======================================================================
  function Flow(ch) { this.ch = ch; this.n = ch.symId + 1; }
  var F = Flow.prototype;
  F.run = function () {
    var ch = this.ch, self = this;
    // 1) fonctions locales : besoins (variables capturées lues avant affectation)
    var fns = ch.ast.functions;
    fns.forEach(function (f) { f._needs = []; hide(f, '_needs', []); hide(f, '_provides', []); });
    for (var iter = 0; iter < 3; iter++) {
      fns.forEach(function (f) { if (f.ctx) self.analyzeFunction(f, false); });
    }
    // 2) programme principal
    var st = this.newState();
    this.report = true;
    this.fnStack = [{ decl: null }];
    var out = this.stmts(ch.ast.body, st);
    void out;
    // 3) fonctions locales avec rapport d'erreurs
    fns.forEach(function (f) { if (f.ctx) self.analyzeFunction(f, true); });
  };
  F.newState = function () { return { reach: true, a: new Uint8Array(this.n) }; };
  F.copy = function (s) { return { reach: s.reach, a: s.a.slice() }; };
  F.unreach = function () { var s = this.newState(); s.reach = false; s.a.fill(1); return s; };
  F.join = function (x, y) {
    if (!x.reach) return this.copy(y);
    if (!y.reach) return this.copy(x);
    var r = this.newState();
    for (var i = 0; i < this.n; i++) r.a[i] = x.a[i] & y.a[i];
    return r;
  };
  F.analyzeFunction = function (f, report) {
    var self = this;
    var prevReport = this.report, prevFn = this.curFn;
    this.report = report;
    this.curFn = f;
    var st = this.newState();
    // les variables capturées de l'extérieur sont « inconnues » : on les marque affectées
    // mais on note celles qui sont lues avant d'être affectées dans la fonction
    var outer = {};
    this.ch.allSyms.forEach(function (s) { if (s.fn !== f.ctx && s.kind !== 'function') { st.a[s.id] = 1; outer[s.id] = s; } });
    // on retire les variables capturées pour détecter les lectures non affectées
    var needs = [];
    f.ctx.captures.forEach(function (s) { st.a[s.id] = 0; });
    this.captureMode = { fn: f, needs: needs };
    // paramètres : affectés sauf out
    f.params.forEach(function (p) { if (p.sym) st.a[p.sym.id] = p.modifier === 'out' ? 0 : 1; });
    var end;
    if (f.body) end = this.stmts(f.body.body, st);
    else { end = this.expr(f.exprBody, st); }
    if (f.body && end.reach && f.retType !== 'void' && !this.ch.T.isError(f.retType) && report) {
      this.ch.err('CS0161', '\'' + f.display + '\'' + NB + ': les chemins du code ne retournent pas tous une valeur', this.ch.nameSpan(f), { name: f.name });
    }
    if (report && end.reach) this.checkOutParams(f, end, this.ch.nameSpan(f));
    if (!report) {
      f._needs = needs;
      // variables capturées affectées à la fin
      var prov = [];
      if (end.reach) f.ctx.captures.forEach(function (s) { if (end.a[s.id]) prov.push(s); });
      f._provides = prov;
    }
    this.captureMode = null;
    this.report = prevReport;
    this.curFn = prevFn;
  };
  F.checkOutParams = function (f, st, span) {
    var self = this;
    f.params.forEach(function (p) {
      if (p.modifier === 'out' && p.sym && st.reach && !st.a[p.sym.id]) {
        self.ch.err('CS0177', 'Le paramètre out \'' + p.name + '\' doit être assigné avant que le contrôle quitte la méthode actuelle', span, { name: p.name });
        st.a[p.sym.id] = 1;
      }
    });
  };
  F.stmts = function (list, st) {
    var warned = false;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!st.reach && !warned && s && s.kind !== 'LocalFunction' && s.kind !== 'Empty' && this.report && !(s.kind === 'Block' && s.body.length === 0)) {
        if (s.kind !== 'Block' || this.firstStmt(s)) {
          var target = s.kind === 'Block' ? this.firstStmt(s) : s;
          var tok = this.firstToken(target);
          this.ch.warn('CS0162', 'Code inaccessible détecté', tok);
          warned = true;
        }
      }
      if (s && s.kind === 'LocalFunction') continue;
      st = this.stmt(s, st);
    }
    return st;
  };
  F.firstStmt = function (b) {
    for (var i = 0; i < b.body.length; i++) {
      var s = b.body[i];
      if (s.kind === 'LocalFunction' || s.kind === 'Empty') continue;
      if (s.kind === 'Block') { var f = this.firstStmt(s); if (f) return f; continue; }
      return s;
    }
    return null;
  };
  F.firstToken = function (s) {
    // span du premier jeton de l'instruction (approximation : jusqu'à la fin du premier mot)
    var line = (this.ch.code.split('\n')[s.line - 1] || '');
    var rest = line.slice(s.col - 1);
    var m = /^([A-Za-z_À-￿][A-Za-z0-9_À-￿]*|\S)/.exec(rest);
    var len = m ? m[0].length : 1;
    return at(s.line, s.col, s.line, s.col + len);
  };
  F.stmt = function (s, st) {
    if (!s) return st;
    var m = this['s_' + s.kind];
    return m ? m.call(this, s, st) : st;
  };
  F.s_Block = function (s, st) { return this.stmts(s.body, st); };
  F.s_Empty = function (s, st) { return st; };
  F.s_Unsupported = function (s, st) { return st; };
  F.s_VarDecl = function (s, st) {
    var self = this;
    s.declarators.forEach(function (d) {
      if (d.init) { st = self.expr(d.init, st); if (d.sym) st.a[d.sym.id] = 1; }
    });
    return st;
  };
  F.s_Deconstruct = function (s, st) {
    st = this.expr(s.value, st);
    s.targets.forEach(function (t) {
      if (t.sym) st.a[t.sym.id] = 1;
      else if (t.expr && t.expr.sym) st.a[t.expr.sym.id] = 1;
    });
    return st;
  };
  F.s_ExprStmt = function (s, st) { return this.expr(s.expr, st); };
  F.s_If = function (s, st) {
    var c = this.cond(s.cond, st);
    var cv = s.cond.constValue;
    var t = cv === false ? this.unreachFrom(c.T) : c.T;
    var f = cv === true ? this.unreachFrom(c.F) : c.F;
    var a = this.stmt(s.then, t);
    var b = s['else'] ? this.stmt(s['else'], f) : f;
    return this.join(a, b);
  };
  F.unreachFrom = function (s) { var r = this.copy(s); r.reach = false; r.a.fill(1); return r; };
  F.loop = function (s, st, bodyFn) {
    this.loops = this.loops || [];
    var ctx = { breaks: [], conts: [] };
    this.loops.push(ctx);
    var r = bodyFn(ctx);
    this.loops.pop();
    return r;
  };
  F.s_While = function (s, st) {
    var self = this;
    return this.loop(s, st, function (ctx) {
      var c = self.cond(s.cond, st);
      var cv = s.cond.constValue;
      var bodyIn = cv === false ? self.unreachFrom(c.T) : c.T;
      self.stmt(s.body, bodyIn);
      var out = cv === true ? self.unreach() : c.F;
      ctx.breaks.forEach(function (b) { out = self.join(out, b); });
      return out;
    });
  };
  F.s_DoWhile = function (s, st) {
    var self = this;
    return this.loop(s, st, function (ctx) {
      var end = self.stmt(s.body, st);
      ctx.conts.forEach(function (b) { end = self.join(end, b); });
      var c = self.cond(s.cond, end);
      var out = s.cond.constValue === true ? self.unreach() : c.F;
      ctx.breaks.forEach(function (b) { out = self.join(out, b); });
      return out;
    });
  };
  F.s_For = function (s, st) {
    var self = this;
    s.init.forEach(function (i) { st = self.stmt(i, st); });
    return this.loop(s, st, function (ctx) {
      var c = s.cond ? self.cond(s.cond, st) : { T: st, F: self.unreach() };
      var cv = s.cond ? s.cond.constValue : true;
      var bodyIn = cv === false ? self.unreachFrom(c.T) : c.T;
      var end = self.stmt(s.body, bodyIn);
      ctx.conts.forEach(function (b) { end = self.join(end, b); });
      s.update.forEach(function (u) { end = self.expr(u, end); });
      var out = cv === true ? self.unreach() : c.F;
      ctx.breaks.forEach(function (b) { out = self.join(out, b); });
      return out;
    });
  };
  F.s_Foreach = function (s, st) {
    var self = this;
    st = this.expr(s.iterable, st);
    return this.loop(s, st, function (ctx) {
      var bin = self.copy(st);
      if (s.sym) bin.a[s.sym.id] = 1;
      self.stmt(s.body, bin);
      var out = st;
      ctx.breaks.forEach(function (b) { out = self.join(out, b); });
      return out;
    });
  };
  F.s_Switch = function (s, st) {
    var self = this;
    st = this.expr(s.expr, st);
    this.switches = this.switches || [];
    var ctx = { breaks: [], isSwitch: true };
    this.loops = this.loops || [];
    this.loops.push(ctx);
    var hasDefault = false;
    s.sections.forEach(function (sec, i) {
      var sin = self.copy(st);
      sec.labels.forEach(function (l) {
        if (l.kind === 'Default') hasDefault = true;
        else { if (l.value) sin = self.patternFlow(l.value, sin); if (l.when) sin = self.cond(l.when, sin).T; }
      });
      var end = self.stmts(sec.body, sin);
      if (end.reach && self.report) {
        var last = sec.labels[sec.labels.length - 1];
        var txt = self.labelText(last);
        if (i < s.sections.length - 1) self.ch.err('CS0163', 'Le contrôle ne peut pas passer d\'une étiquette case (\'' + txt + '\') à une autre', last, { label: txt });
        else self.ch.err('CS8070', 'Le contrôle ne peut pas sortir du commutateur à partir de l\'étiquette case finale (\'' + txt + '\')', last, { label: txt });
      }
    });
    this.loops.pop();
    var out = hasDefault ? this.unreach() : st;
    ctx.breaks.forEach(function (b) { out = self.join(out, b); });
    return out;
  };
  F.labelText = function (l) {
    var lines = this.ch.code.split('\n');
    if (l.line === l.endLine) return (lines[l.line - 1] || '').slice(l.col - 1, l.endCol - 1);
    return l.kind === 'Default' ? 'default:' : 'case';
  };
  F.patternFlow = function (p, st) {
    if (!p) return st;
    if (p.kind === 'PatType') { if (p.sym) { st = this.copy(st); st.a[p.sym.id] = 1; } return st; }
    if (p.kind === 'PatBinary') return this.patternFlow(p.right, this.patternFlow(p.left, st));
    if (p.kind === 'PatNot') return this.patternFlow(p.operand, st);
    if (p.kind === 'PatRel') return this.expr(p.value, st);
    if (p.kind === 'PatDiscard') return st;
    return this.expr(p, st);
  };
  F.s_Break = function (s, st) {
    var l = this.loops && this.loops[this.loops.length - 1];
    if (l) l.breaks.push(this.copy(st));
    return this.unreach();
  };
  F.s_Continue = function (s, st) {
    var ls = this.loops || [];
    for (var i = ls.length - 1; i >= 0; i--) if (!ls[i].isSwitch) { ls[i].conts.push(this.copy(st)); return this.unreach(); }
    return st;  // continue hors boucle (erreur CS0139) : n'interrompt pas le flux
  };
  F.s_Return = function (s, st) {
    if (s.expr) st = this.expr(s.expr, st);
    if (this.curFn && this.report) this.checkOutParams(this.curFn, st, at(s.line, s.col, s.endLine, s.endCol));
    return this.unreach();
  };
  F.s_Throw = function (s, st) {
    if (s.expr) this.expr(s.expr, st);
    return this.unreach();
  };
  F.s_Try = function (s, st) {
    var self = this;
    var before = this.copy(st);
    var end = this.stmt(s.block, this.copy(st));
    s.catches.forEach(function (c) {
      var cin = self.copy(before);
      if (c.sym) cin.a[c.sym.id] = 1;
      var ce = self.stmt(c.block, cin);
      end = self.join(end, ce);
    });
    if (s['finally']) {
      var fe = this.stmt(s['finally'], this.copy(before));
      if (!fe.reach) return fe;
      // les affectations du finally s'ajoutent
      if (end.reach) for (var i = 0; i < this.n; i++) end.a[i] = end.a[i] | fe.a[i];
    }
    return end;
  };
  F.s_LocalFunction = function (s, st) { return st; };

  // condition : retourne { T: état si vrai, F: état si faux }
  F.cond = function (e, st) {
    if (!e) return { T: st, F: st };
    while (e.kind === 'Paren') e = e.expr;
    if (e.kind === 'Unary' && e.op === '!') { var c = this.cond(e.operand, st); return { T: c.F, F: c.T }; }
    if (e.kind === 'Binary' && e.op === '&&') {
      var l = this.cond(e.left, st);
      var r = this.cond(e.right, this.copy(l.T));
      return { T: r.T, F: this.join(l.F, r.F) };
    }
    if (e.kind === 'Binary' && e.op === '||') {
      var l2 = this.cond(e.left, st);
      var r2 = this.cond(e.right, this.copy(l2.F));
      return { T: this.join(l2.T, r2.T), F: r2.F };
    }
    if (e.constValue === true) { var s1 = this.expr(e, st); return { T: s1, F: this.unreachFrom(s1) }; }
    if (e.constValue === false) { var s2 = this.expr(e, st); return { T: this.unreachFrom(s2), F: s2 }; }
    var s3 = this.expr(e, st);
    return { T: s3, F: this.copy(s3) };
  };
  F.read = function (e, st) {
    var s = e.sym;
    if (!s || s.kind === 'function' || s.kind === 'const') return;
    if (!st.reach) return;
    if (st.a[s.id]) return;
    if (this.captureMode && s.fn !== this.captureMode.fn.ctx) {
      if (this.captureMode.needs.indexOf(s) < 0) this.captureMode.needs.push(s);
      st.a[s.id] = 1;
      return;
    }
    if (s.kind === 'param' && s.modifier !== 'out') return;
    if (s.reported165) { st.a[s.id] = 1; return; }
    s.reported165 = true;
    if (this.report) this.ch.err('CS0165', 'Utilisation d\'une variable locale non assignée \'' + s.name + '\'', e, { name: s.name });
    st.a[s.id] = 1;
  };
  F.write = function (e, st) {
    while (e && e.kind === 'Paren') e = e.expr;
    if (e && e.kind === 'Name' && e.sym) st.a[e.sym.id] = 1;
  };
  F.callLocal = function (decl, node, st) {
    if (!decl || !st.reach) return;
    var self = this;
    (decl._needs || []).forEach(function (s) {
      if (!st.a[s.id]) {
        if (self.captureMode && s.fn !== self.captureMode.fn.ctx) { if (self.captureMode.needs.indexOf(s) < 0) self.captureMode.needs.push(s); st.a[s.id] = 1; return; }
        if (self.report) self.ch.err('CS0165', 'Utilisation d\'une variable locale non assignée \'' + s.name + '\'', node, { name: s.name });
        st.a[s.id] = 1;
      }
    });
    (decl._provides || []).forEach(function (s) { st.a[s.id] = 1; });
  };
  F.expr = function (e, st) {
    if (!e) return st;
    var self = this;
    switch (e.kind) {
      case 'Name':
        if (e.sym && e.sym.kind === 'function') this.callLocal(e.sym.decl, e, st);
        else this.read(e, st);
        return st;
      case 'Literal': case 'Missing': case 'Default': return st;
      case 'Paren': return this.expr(e.expr, st);
      case 'Interpolated':
        e.parts.forEach(function (p) { if (p.expr) st = self.expr(p.expr, st); if (p.align) st = self.expr(p.align, st); });
        return st;
      case 'Member': return this.expr(e.object, st);
      case 'Call':
        if (e.callee.kind === 'Member') st = this.expr(e.callee.object, st);
        e.args.forEach(function (a) {
          if (a.outDecl) return;
          if (a.modifier === 'out') return;
          if (a.expr) st = self.expr(a.expr, st);
        });
        e.args.forEach(function (a) {
          if (a.outDecl && a.outDecl.sym) st.a[a.outDecl.sym.id] = 1;
          else if (a.modifier === 'out' && a.expr) { if (a.expr.kind !== 'Name') st = self.expr(a.expr, st); self.write(a.expr, st); }
        });
        if (e.target && e.target.kind === 'function') this.callLocal(e.target.decl, e, st);
        return st;
      case 'Index':
        st = this.expr(e.object, st);
        e.indices.forEach(function (x) { st = self.expr(x, st); });
        return st;
      case 'Unary':
        if (e.op === '!') { var c = this.cond(e.operand, st); return this.join(c.T, c.F); }
        return this.expr(e.operand, st);
      case 'Postfix': return this.expr(e.operand, st);
      case 'Binary':
        if (e.op === '&&' || e.op === '||') { var c2 = this.cond(e, st); return this.join(c2.T, c2.F); }
        if (e.op === '??') { st = this.expr(e.left, st); var r = this.expr(e.right, this.copy(st)); return this.join(st, r); }
        st = this.expr(e.left, st);
        return this.expr(e.right, st);
      case 'Assign':
        if (e.op === '=') {
          var tg = e.target; while (tg.kind === 'Paren') tg = tg.expr;
          if (tg.kind !== 'Name') {
            if (tg.kind === 'Member') st = this.expr(tg.object, st);
            else if (tg.kind === 'Index') { st = this.expr(tg.object, st); tg.indices.forEach(function (x) { st = self.expr(x, st); }); }
            else if (tg.kind === 'Tuple') { /* déconstruction */ }
          }
          st = this.expr(e.value, st);
          if (tg.kind === 'Name') this.write(tg, st);
          return st;
        }
        st = this.expr(e.target, st);
        st = this.expr(e.value, st);
        this.write(e.target, st);
        return st;
      case 'Conditional':
        var cc = this.cond(e.cond, st);
        var a = this.expr(e.then, cc.T), b = this.expr(e['else'], cc.F);
        return this.join(a, b);
      case 'Cast': return this.expr(e.expr, st);
      case 'New':
        e.args.forEach(function (x) { if (x.expr) st = self.expr(x.expr, st); });
        (e.init || []).forEach(function (x) { st = self.expr(x, st); });
        return st;
      case 'NewArray':
        e.sizes.forEach(function (x) { if (x) st = self.expr(x, st); });
        if (e.init) st = this.expr(e.init, st);
        return st;
      case 'ArrayInit': case 'Collection': case 'Tuple':
        e.elements.forEach(function (x) { st = self.expr(x, st); });
        return st;
      case 'SwitchExpr':
        st = this.expr(e.expr, st);
        var out = null;
        e.arms.forEach(function (arm) {
          var s2 = self.patternFlow(arm.pattern, self.copy(st));
          if (arm.when) s2 = self.cond(arm.when, s2).T;
          s2 = self.expr(arm.result, s2);
          out = out ? self.join(out, s2) : s2;
        });
        return out || st;
      case 'Is':
        st = this.expr(e.expr, st);
        if (e.pattern) st = this.patternFlow(e.pattern, st);
        return st;
      case 'Unsupported':
        if (e.operand) st = this.expr(e.operand, st);
        return st;
    }
    return st;
  };

  // ======================================================================
  //  Point d'entrée
  // ======================================================================
  CS.Checker = Checker;
  CS.analyze = function (code) {
    code = String(code == null ? '' : code).replace(/\r\n?/g, '\n');
    var parsed;
    try {
      parsed = CS.parse(code);
    } catch (ex) {
      return { ast: null, diagnostics: [{ severity: 'error', code: 'NS000', message: 'Erreur interne de l\'analyseur : ' + ex.message, line: 1, col: 1, endLine: 1, endCol: 2, params: {} }] };
    }
    var diags = parsed.diagnostics;
    var nSyntax = diags.length;
    diags.forEach(function (d) { d._syn = true; });
    for (var li = 0; li < parsed.lexCount; li++) diags[li]._lex = 1;
    var ast = parsed.ast;
    markBraces(ast, parsed.tokens);
    try {
      var ch = new Checker(ast, diags, code);
      ch.check();
      hide(ast, 'checker', ch);
    } catch (ex2) {
      diags.push({ severity: 'error', code: 'NS000', message: 'Erreur interne du vérificateur : ' + ex2.message, line: 1, col: 1, endLine: 1, endCol: 2, params: { stack: String(ex2.stack) } });
    }
    hide(ast, 'source', code);
    diags = applyPragmas(diags, parsed.directives || []);
    // tri par position + suppression des doublons exacts
    var seen = {};
    diags = diags.filter(function (d) { if (d._syn) return true; var k = d.code + '|' + d.line + '|' + d.col + '|' + d.message; if (seen[k]) return false; seen[k] = 1; return true; });
    void nSyntax;
    diags.forEach(function (d, i) { d._i = i; });
    diags.sort(function (a, b) { return a.line - b.line || a.col - b.col || (a._lex || 0) - (b._lex || 0) || a._i - b._i; });
    diags.forEach(function (d) { delete d._i; delete d._syn; delete d._lex; if (d.endLine < d.line || (d.endLine === d.line && d.endCol <= d.col)) { d.endLine = d.line; d.endCol = d.col + 1; } });
    return { ast: ast, diagnostics: diags };
  };
  // #pragma warning disable / restore
  function applyPragmas(diags, dirs) {
    var ev = [];
    dirs.forEach(function (d) {
      var m = /^#\s*pragma\s+warning\s+(disable|restore)\b(.*)$/.exec(d.text);
      if (!m) return;
      var codes = m[2].replace(/\/\/.*$/, '').split(',').map(function (c) { c = c.trim(); return /^\d+$/.test(c) ? 'CS' + ('0000' + c).slice(-4) : c; }).filter(function (c) { return c; });
      ev.push({ line: d.line, on: m[1] === 'disable', codes: codes });
    });
    if (!ev.length) return diags;
    return diags.filter(function (d) {
      if (d.severity !== 'warning') return true;
      var off = false;
      ev.forEach(function (e) { if (e.line < d.line && (!e.codes.length || e.codes.indexOf(d.code) >= 0)) off = e.on; });
      return !off;
    });
  }
  // pour CS0642 : l'instruction vide est-elle suivie d'une accolade ouvrante ?
  function markBraces(ast, tokens) {
    var byPos = {};
    for (var i = 0; i < tokens.length - 1; i++) byPos[tokens[i].line + ':' + tokens[i].col] = tokens[i + 1];
    (function walk(n) {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (n.kind === 'Empty' && n.embeddedEmpty) {
        var nx = byPos[n.line + ':' + n.col];
        n.nextIsBrace = !!(nx && nx.k === 'op' && nx.v === '{');
      }
      for (var k in n) if (k !== 'parent' && n[k] && typeof n[k] === 'object') walk(n[k]);
    })(ast.body);
  }
})();
