// =====================================================================
//  Moteur C# du site — 2/4 : analyseur syntaxique (parseur à descente récursive)
//  CS.parse(code) → { ast: Program, diagnostics, tokens }
//  Le format de l'AST est décrit dans src/tools/SPEC-MOTEUR.md §3.
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};

  var PREDEF = { 'int': 1, 'long': 1, 'short': 1, 'byte': 1, 'sbyte': 1, 'ushort': 1, 'uint': 1, 'ulong': 1, 'float': 1, 'double': 1, 'decimal': 1, 'char': 1, 'bool': 1, 'string': 1, 'object': 1, 'void': 1 };
  var ASSIGN_OPS = { '=': 1, '+=': 1, '-=': 1, '*=': 1, '/=': 1, '%=': 1, '&=': 1, '|=': 1, '^=': 1, '<<=': 1, '>>=': 1, '??=': 1 };
  var BIN_PREC = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
  var UNSUPPORTED_DECL = { 'class': 'les classes (class)', 'struct': 'les structures (struct)', 'enum': 'les énumérations (enum)', 'interface': 'les interfaces (interface)', 'namespace': 'les espaces de noms (namespace)', 'record': 'les records (record)', 'public': 'les modificateurs d\'accès (public)', 'private': 'les modificateurs d\'accès (private)', 'protected': 'les modificateurs d\'accès (protected)', 'internal': 'les modificateurs d\'accès (internal)', 'abstract': 'abstract', 'sealed': 'sealed', 'delegate': 'les délégués (delegate)', 'unsafe': 'le code unsafe', 'fixed': 'fixed', 'lock': 'lock', 'goto': 'goto', 'yield': 'yield', 'checked': 'checked', 'unchecked': 'unchecked', 'extern': 'extern', 'event': 'event', 'operator': 'operator' };
  var PROCEDURAL = ' Au test M319, on reste en procédural : écris le code directement dans Program.cs (instructions de niveau supérieur + fonctions locales), sans class, static void Main ni namespace.';

  function NSmsg(what, procedural) {
    return 'Cette fonctionnalité n\'est pas prise en charge par le testeur du site : ' + what + '.' + (procedural ? PROCEDURAL : '');
  }
  CS.NSmsg = NSmsg;

  function Parser(src, tokens, diags, lex) {
    this.src = src;
    this.toks = tokens;
    this.p = 0;
    this.diags = diags;
    this.lex = lex;
    this.functions = [];
    this.errCount = 0;
  }
  var P = Parser.prototype;

  // ---------- utilitaires ----------
  P.cur = function () { return this.toks[this.p]; };
  P.peek = function (n) { var i = this.p + (n || 0); return this.toks[i < this.toks.length ? i : this.toks.length - 1]; };
  P.prev = function () { return this.toks[this.p > 0 ? this.p - 1 : 0]; };
  P.next = function () { var t = this.toks[this.p]; if (t.k !== 'eof') this.p++; return t; };
  P.is = function (v, n) { var t = this.peek(n); return (t.k === 'op' || t.k === 'kw') && t.v === v; };
  P.isId = function (n) { return this.peek(n).k === 'id'; };
  P.isIdv = function (v, n) { var t = this.peek(n); return t.k === 'id' && t.v === v; };
  P.accept = function (v) { if (this.is(v)) { return this.next(); } return null; };
  P.text = function (t) { return t.k === 'eof' ? '' : this.src.slice(t.s, t.e); };

  P.error = function (code, msg, a, b, params) {
    this.errCount++;
    this.diags.push({ severity: 'error', code: code, message: msg, line: a.line, col: a.col, endLine: b.endLine, endCol: b.endCol, params: params || {} });
  };
  // Erreur « X attendu » placée comme Roslyn : sur le jeton courant s'il est sur la même ligne, sinon juste après le jeton précédent.
  P.errorMissing = function (code, msg, params) {
    var t = this.cur();
    if (t.k === 'eof' || t.nl) {
      var pv = this.prev();
      this.error(code, msg, { line: pv.endLine, col: pv.endCol }, { endLine: pv.endLine, endCol: pv.endCol }, params);
    } else {
      this.error(code, msg, t, t, params);
    }
  };
  P.expect = function (v) {
    if (this.is(v)) return this.next();
    var codes = { ';': ['CS1002', '; attendu'], ')': ['CS1026', ') attendue'], '}': ['CS1513', '} attendue'], '{': ['CS1514', '{ attendue'], ']': ['CS1003', 'Erreur de syntaxe, \']\' attendu'] };
    var c = codes[v] || ['CS1003', 'Erreur de syntaxe, \'' + v + '\' attendu'];
    this.errorMissing(c[0], c[1], { expected: v });
    return null;
  };
  P.node = function (kind, startTok, props) {
    var n = { kind: kind, line: startTok.line, col: startTok.col, endLine: startTok.endLine, endCol: startTok.endCol };
    if (props) for (var k in props) n[k] = props[k];
    return n;
  };
  P.fin = function (n) {
    var pv = this.prev();
    if (pv && (pv.endLine > n.line || (pv.endLine === n.line && pv.endCol >= n.col))) { n.endLine = pv.endLine; n.endCol = pv.endCol; }
    return n;
  };
  P.span = function (n, a, b) { n.line = a.line; n.col = a.col; n.endLine = b.endLine; n.endCol = b.endCol; return n; };

  P.canStartExpr = function (t) {
    t = t || this.cur();
    if (t.k === 'id' || t.k === 'num' || t.k === 'str' || t.k === 'char' || t.k === 'interp') return true;
    if (t.k === 'kw') return PREDEF[t.v] || /^(true|false|null|new|this|base|typeof|default|checked|unchecked|sizeof)$/.test(t.v);
    if (t.k === 'op') return /^(\(|!|~|\+\+|--|\+|-|\[|\^|&|\*)$/.test(t.v);
    return false;
  };

  // ---------- types ----------
  // Essaie de lire un type à la position courante ; retourne TypeRef ou null (et restaure la position).
  P.tryType = function (opts) {
    var save = this.p, n0 = this.diags.length;
    var t = this.typeCore(opts || {});
    if (!t) { this.p = save; this.diags.length = n0; }
    return t;
  };
  P.typeCore = function (opts) {
    var start = this.cur(), tr;
    if (this.is('(')) {
      // type tuple
      this.next();
      var elems = [];
      while (true) {
        var et = this.typeCore({});
        if (!et) return null;
        var nm = null;
        if (this.isId()) nm = this.next().v;
        elems.push({ type: et, name: nm });
        if (this.accept(',')) continue;
        if (this.is(')')) { this.next(); break; }
        return null;
      }
      if (elems.length < 2) return null;
      tr = { kind: 'TypeRef', name: 'tuple', args: [], rank: [], tuple: elems, nullable: false };
    } else if ((start.k === 'kw' && PREDEF[start.v]) || start.k === 'id') {
      this.next();
      var name = start.v;
      // nom qualifié : System.Random, System.Globalization.CultureInfo
      while (start.k === 'id' && this.is('.') && this.isId(1)) { this.next(); name += '.' + this.next().v; }
      var args = [];
      if (start.k === 'id' && this.is('<')) {
        var save = this.p;
        this.next();
        var ok = true;
        while (true) {
          var a = this.typeCore({});
          if (!a) { ok = false; break; }
          args.push(a);
          if (this.accept(',')) continue;
          if (this.is('>')) { this.next(); break; }
          ok = false; break;
        }
        if (!ok) { this.p = save; args = []; if (opts.needGeneric) return null; }
      }
      tr = { kind: 'TypeRef', name: name, args: args, rank: [], tuple: null, nullable: false };
    } else return null;
    // nullable
    if (this.is('?')) {
      var nx = this.peek(1);
      if (nx.k === 'id' || (nx.k === 'op' && /^(>|,|\)|\]|\[)$/.test(nx.v))) { this.next(); tr.nullable = true; }
    }
    // tableaux
    while (!opts.noArray && this.is('[') && (this.is(']', 1) || this.is(',', 1))) {
      this.next(); var r = 1;
      while (this.accept(',')) r++;
      if (!this.accept(']')) return null;
      tr.rank.push(r);
    }
    tr.line = start.line; tr.col = start.col;
    var pv = this.prev(); tr.endLine = pv.endLine; tr.endCol = pv.endCol;
    tr.text = this.src.slice(start.s, pv.e);
    return tr;
  };

  // ---------- programme ----------
  P.parseProgram = function () {
    var first = this.cur();
    var prog = { kind: 'Program', line: 1, col: 1, endLine: 1, endCol: 1, usings: [], body: [], functions: this.functions, comments: [] };
    // directives using
    while (this.is('using') && !this.is('(', 1) && !this.isIdv('var', 1)) {
      var u = this.next();
      var name = '';
      while (!this.is(';') && this.cur().k !== 'eof' && !this.cur().nl) name += this.text(this.next());
      if (this.is('=')) { /* alias */ }
      prog.usings.push(name);
      this.expect(';');
      void u;
    }
    while (this.cur().k !== 'eof') {
      if (this.is('}')) {
        var t = this.next();
        this.error('CS1022', 'Définition de type ou d\'espace de noms, ou fin de fichier attendue', t, t);
        continue;
      }
      var before = this.p;
      var st = this.parseStatement(true);
      if (st) prog.body.push(st);
      if (this.p === before) this.skipBad();
    }
    var last = this.toks.length > 1 ? this.toks[this.toks.length - 2] : first;
    prog.endLine = last.endLine; prog.endCol = last.endCol;
    return prog;
  };
  P.skipBad = function () {
    var t = this.next();
    if (t.k === 'eof') return;
    this.error('CS1525', 'Terme d\'expression \'' + this.text(t) + '\' non valide', t, t, { token: this.text(t) });
  };

  // saute une construction non supportée (jusqu'à la fin du bloc { } ou au ;)
  P.skipConstruct = function () {
    var depth = 0;
    while (this.cur().k !== 'eof') {
      var t = this.next();
      if (t.k === 'op' && t.v === '{') depth++;
      else if (t.k === 'op' && t.v === '}') { depth--; if (depth <= 0) return; }
      else if (t.k === 'op' && t.v === ';' && depth === 0) return;
    }
  };

  P.unsupportedStmt = function (what, procedural) {
    var t = this.cur();
    var n = this.node('Unsupported', t, { what: what });
    this.error('NS001', NSmsg(what, procedural), t, t, { what: what });
    this.skipConstruct();
    return this.fin(n);
  };

  // ---------- instructions ----------
  P.parseBlock = function () {
    var t = this.cur();
    var n = this.node('Block', t, { body: [] });
    if (!this.expect('{')) return n;
    this.parseStatementsUntilClose(n.body);
    this.expect('}');
    return this.fin(n);
  };
  P.parseStatementsUntilClose = function (list) {
    while (!this.is('}') && this.cur().k !== 'eof') {
      var before = this.p;
      var st = this.parseStatement(false);
      if (st) list.push(st);
      if (this.p === before) this.skipBad();
    }
  };

  P.embedded = function () {
    // instruction imbriquée (corps de if / while / for…)
    var t = this.cur();
    var st = this.parseStatement(false, true);
    if (st && st.kind === 'Empty') st.embeddedEmpty = true;
    if (!st) st = this.node('Empty', t, {});
    return st;
  };

  P.parseStatement = function (topLevel, embedded) {
    var t = this.cur();
    if (t.k === 'op') {
      if (t.v === '{') return this.parseBlock();
      if (t.v === ';') { this.next(); return this.node('Empty', t, {}); }
      if (t.v === '...') {
        // « { ... } » recopié d'un exemple
        this.next();
        this.error('CS8635', 'Séquence de caractères inattendue \'...\'', { line: t.line, col: t.col }, { endLine: t.line, endCol: t.col });
        var em = this.node('Empty', t, {});
        this.expect(';');
        return em;
      }
    }
    if (t.k === 'kw') {
      switch (t.v) {
        case 'if': return this.parseIf();
        case 'while': return this.parseWhile();
        case 'do': return this.parseDo();
        case 'for': return this.parseFor();
        case 'foreach': return this.parseForeach();
        case 'switch': if (!this.is('(', 1) || true) return this.parseSwitch(); break;
        case 'break': this.next(); var b = this.node('Break', t, {}); this.expect(';'); return this.fin(b);
        case 'continue': this.next(); var c = this.node('Continue', t, {}); this.expect(';'); return this.fin(c);
        case 'return': return this.parseReturn();
        case 'throw': return this.parseThrow();
        case 'try': return this.parseTry();
        case 'const': return this.parseDeclStatement(true);
        case 'else':
          this.errorMissing('CS8641', '\'else\' ne peut pas démarrer d\'instruction.');
          this.next();
          return this.parseStatement(topLevel, embedded);
        case 'case': case 'default':
          if (t.v === 'default' && (this.is('(', 1) || this.is(';', 1))) break;
          this.next();
          this.error('CS1525', 'Terme d\'expression \'' + t.v + '\' non valide', t, t, { token: t.v });
          return null;
        case 'using':
          if (this.isId(1) && !this.isIdv('var', 1)) {
            var u = this.next();
            this.error('CS1529', 'Une clause using doit précéder tous les autres éléments définis dans l\'espace de noms, à l\'exception des déclarations d\'alias extern', u, u);
            while (!this.is(';') && this.cur().k !== 'eof') this.next();
            this.accept(';');
            return null;
          }
          return this.unsupportedStmt('l\'instruction using', false);
        case 'static':
          // fonction locale statique : valide en C#
          var save = this.p; this.next();
          var lf = this.tryLocalFunction(t);
          if (lf) { lf.isStatic = true; return lf; }
          this.p = save;
          return this.unsupportedStmt('le mot-clé static (en dehors d\'une fonction locale)', true);
      }
      if (UNSUPPORTED_DECL[t.v]) return this.unsupportedStmt(UNSUPPORTED_DECL[t.v], /^(class|struct|namespace|public|private|protected|internal|interface|record|enum)$/.test(t.v));
    }
    if (t.k === 'id') {
      if (t.v === 'record' && this.isId(1)) return this.unsupportedStmt('les records (record)', true);
      if (t.v === 'async' && (this.isId(1) || this.cur().k === 'kw')) {
        return this.unsupportedStmt('async / await', false);
      }
      if (t.v === 'await') return this.unsupportedStmt('async / await', false);
      if (t.v === 'var' && this.is('(', 1)) return this.parseVarDeconstruct();
    }
    // déclaration ou expression ?
    var decl = this.tryDeclaration();
    if (decl) return decl;
    return this.parseExprStatement();
  };

  P.tryLocalFunction = function (startTok) {
    var save = this.p, n0 = this.diags.length;
    var rt = this.tryType();
    if (rt && this.isId() && (this.is('(', 1) || this.is('<', 1))) {
      return this.parseLocalFunction(rt, startTok);
    }
    this.p = save; this.diags.length = n0;
    return null;
  };

  P.tryDeclaration = function () {
    var t = this.cur();
    if (!((t.k === 'kw' && PREDEF[t.v]) || t.k === 'id' || (t.k === 'op' && t.v === '('))) return null;
    var save = this.p, n0 = this.diags.length;
    var tr = this.tryType();
    if (tr) {
      var nt = this.cur();
      if (nt.k === 'id') {
        // type nom ...
        if (this.is('(', 1) || this.is('<', 1) && tr) {
          if (this.is('(', 1)) return this.parseLocalFunction(tr, t);
        }
        return this.parseVarDecl(tr, false, t, false);
      }
      if (nt.k === 'kw' && !(tr.name === 'tuple') && (nt.v !== 'in' && nt.v !== 'is' && nt.v !== 'as') && (this.is('=', 1) || this.is(';', 1)) && t.k === 'kw' && PREDEF[t.v]) {
        // int class = 5;  → identificateur attendu
        this.error('CS1001', 'Identificateur attendu', nt, nt);
        this.next();
        var bad = this.node('VarDecl', t, { typeRef: tr, isConst: false, declarators: [] });
        while (!this.is(';') && this.cur().k !== 'eof' && !this.cur().nl) this.next();
        this.accept(';');
        return this.fin(bad);
      }
      if (tr.tuple && this.is('=') && tr.tuple.every(function (e) { return e.name; })) {
        // (int a, int b) = …
        var d = this.node('Deconstruct', t, { isVar: false, targets: tr.tuple.map(function (e) { return { typeRef: e.type, name: e.name, line: e.type.line, col: e.type.col }; }) });
        this.next();
        d.value = this.parseExpr();
        this.expect(';');
        return this.fin(d);
      }
      if (t.k === 'kw' && PREDEF[t.v] && nt.k === 'num' && (this.is('=', 1) || this.is(';', 1) || this.isId(1))) {
        // int 2x = 3;  /  int 2emeNombre = 5;
        this.error('CS1001', 'Identificateur attendu', nt, nt);
        this.next();
        if (this.isId() && !this.cur().nl) { var vd = this.parseVarDecl(tr, false, t, false); if (vd.declarators[0]) vd.declarators[0].syntaxError = true; return vd; }
        while (!this.is(';') && this.cur().k !== 'eof') this.next();
        this.accept(';');
        return this.fin(this.node('VarDecl', t, { typeRef: tr, isConst: false, declarators: [] }));
      }
    }
    this.p = save; this.diags.length = n0;
    return null;
  };

  P.parseDeclStatement = function (isConst) {
    var t = this.next(); // const
    var tr = this.tryType();
    if (!tr) {
      this.errorMissing('CS1031', 'Type attendu');
      tr = { kind: 'TypeRef', name: '#error', args: [], rank: [], tuple: null, nullable: false, text: '', line: t.line, col: t.col, endLine: t.endLine, endCol: t.endCol };
    }
    return this.parseVarDecl(tr, true, t, false);
  };

  P.parseVarDecl = function (tr, isConst, startTok, inFor) {
    var n = this.node('VarDecl', startTok, { typeRef: tr, isConst: isConst, declarators: [] });
    while (true) {
      var nt = this.cur();
      if (nt.k !== 'id') {
        this.errorMissing('CS1001', 'Identificateur attendu');
        n.missingName = true;
        break;
      }
      this.next();
      var d = { name: nt.v, line: nt.line, col: nt.col, endLine: nt.endLine, endCol: nt.endCol, init: null };
      if (this.is('[') ) {
        // int t[5]; (style C) → erreur
        var bt = this.cur();
        this.error('CS0650', 'Déclarateur de tableau incorrect : pour déclarer un tableau managé, le spécificateur de rang précède l\'identificateur de la variable. Pour déclarer un champ de mémoire tampon de taille fixe, utilisez le mot clé fixed avant le type de champ.', bt, bt);
        while (!this.is(']') && this.cur().k !== 'eof' && !this.is(';')) this.next();
        this.accept(']');
      }
      if (this.accept('=')) {
        if (this.is('{')) d.init = this.parseArrayInit();
        else d.init = this.parseExpr();
      }
      n.declarators.push(d);
      if (this.is(',')) {
        if (inFor && !(this.isId(1) && (this.is('=', 2) || this.is(',', 2) || this.is(';', 2)))) break;
        this.next(); continue;
      }
      break;
    }
    if (inFor) return this.fin(n);
    if (!this.is(';')) {
      var c = this.cur();
      if (c.k === 'id' || c.k === 'num' || c.k === 'str' || c.k === 'char' || c.k === 'interp' || c.k === 'kw') {
        if (n.declarators.length && !n.missingName) n.declarators[n.declarators.length - 1].syntaxError = true;
        this.errorMissing('CS1003', 'Erreur de syntaxe, \',\' attendu', { expected: ',' });
        // Roslyn continue en considérant le reste de la ligne comme d'autres déclarateurs : on saute jusqu'au ;
        if (!c.nl) { while (!this.is(';') && !this.is('}') && this.cur().k !== 'eof') this.next(); this.accept(';'); }
        return this.fin(n);
      }
      this.expect(';');
      return this.fin(n);
    }
    this.next();
    return this.fin(n);
  };

  P.parseVarDeconstruct = function () {
    var t = this.next(); // var
    var n = this.node('Deconstruct', t, { isVar: true, targets: [] });
    this.expect('(');
    while (true) {
      var nt = this.cur();
      if (nt.k === 'id') { this.next(); n.targets.push({ typeRef: null, name: nt.v, line: nt.line, col: nt.col }); }
      else { this.errorMissing('CS1001', 'Identificateur attendu'); break; }
      if (this.accept(',')) continue;
      break;
    }
    this.expect(')');
    this.expect('=');
    n.value = this.parseExpr();
    this.expect(';');
    return this.fin(n);
  };

  P.parseLocalFunction = function (rt, startTok) {
    var nameTok = this.next();
    var n = this.node('LocalFunction', startTok, { name: nameTok.v, nameLine: nameTok.line, nameCol: nameTok.col, nameEndCol: nameTok.endCol, returnType: rt, params: [], body: null, exprBody: null });
    if (this.is('<')) {
      this.error('NS001', NSmsg('les fonctions génériques (Fonction<T>)', false), this.cur(), this.cur(), { what: 'génériques' });
      while (!this.is('>') && this.cur().k !== 'eof') this.next();
      this.accept('>');
    }
    this.expect('(');
    if (!this.is(')')) {
      while (true) {
        var pt = this.cur();
        var mod = null;
        if (this.is('out') || this.is('ref') || this.is('params') || this.is('in') || this.is('this')) mod = this.next().v;
        var ptr = this.tryType();
        if (!ptr) { this.errorMissing('CS1001', 'Identificateur attendu'); break; }
        var pn = this.cur();
        if (pn.k !== 'id') { this.errorMissing('CS1001', 'Identificateur attendu'); break; }
        this.next();
        var prm = { name: pn.v, typeRef: ptr, modifier: mod, defaultValue: null, line: pn.line, col: pn.col, endLine: pn.endLine, endCol: pn.endCol, startLine: pt.line, startCol: pt.col };
        if (this.accept('=')) prm.defaultValue = this.parseExpr();
        n.params.push(prm);
        if (this.accept(',')) continue;
        break;
      }
    }
    this.expect(')');
    if (this.is('=>')) {
      this.next();
      n.exprBody = this.parseExpr();
      this.expect(';');
    } else if (this.is('{')) {
      n.body = this.parseBlock();
    } else {
      this.expect('{');
    }
    this.functions.push(n);
    return this.fin(n);
  };

  P.parseExprStatement = function () {
    var t = this.cur();
    var e = this.parseExpr();
    if (e.kind === 'Assign' && e.op === '=' && e.target.kind === 'Tuple') {
      var d = this.node('Deconstruct', t, { isVar: false, value: e.value, targets: [] });
      e.target.elements.forEach(function (el) {
        if (el.kind === 'Name') d.targets.push({ typeRef: null, name: el.name, line: el.line, col: el.col, expr: el });
        else if (el.kind === 'DeclExpr') d.targets.push({ typeRef: el.typeRef, name: el.name, line: el.line, col: el.col });
        else d.targets.push({ typeRef: null, name: null, line: el.line, col: el.col, expr: el });
      });
      this.expect(';');
      return this.fin(d);
    }
    var n = this.node('ExprStmt', t, { expr: e });
    this.expect(';');
    return this.fin(n);
  };

  P.parenCond = function () {
    // ( cond ) avec récupération comme Roslyn
    var hadParen = true;
    if (!this.is('(')) {
      this.errorMissing('CS1003', 'Erreur de syntaxe, \'(\' attendu', { expected: '(' });
      hadParen = false;
    } else this.next();
    var e = this.parseExpr();
    this.expect(')');
    void hadParen;
    return e;
  };

  P.parseIf = function () {
    var t = this.next();
    var n = this.node('If', t, {});
    n.cond = this.parenCond();
    n.then = this.embedded();
    n['else'] = null;
    if (this.is('else')) { this.next(); n['else'] = this.embedded(); }
    return this.fin(n);
  };
  P.parseWhile = function () {
    var t = this.next();
    var n = this.node('While', t, {});
    n.cond = this.parenCond();
    n.body = this.embedded();
    return this.fin(n);
  };
  P.parseDo = function () {
    var t = this.next();
    var n = this.node('DoWhile', t, {});
    n.body = this.embedded();
    if (!this.is('while')) { this.errorMissing('CS1003', 'Erreur de syntaxe, \'while\' attendu', { expected: 'while' }); n.cond = this.node('Missing', this.cur(), {}); return this.fin(n); }
    this.next();
    n.cond = this.parenCond();
    this.expect(';');
    return this.fin(n);
  };
  P.parseFor = function () {
    var t = this.next();
    var n = this.node('For', t, { init: [], cond: null, update: [] });
    this.expect('(');
    if (!this.is(';')) {
      var st = this.cur();
      var save = this.p, n0 = this.diags.length;
      var tr = this.tryType();
      if (tr && this.isId()) {
        n.init.push(this.parseVarDecl(tr, false, st, true));
      } else {
        this.p = save; this.diags.length = n0;
        while (true) {
          var es = this.cur();
          var e = this.parseExpr();
          n.init.push(this.fin(this.node('ExprStmt', es, { expr: e })));
          if (this.accept(',')) continue;
          break;
        }
      }
    }
    if (!this.accept(';')) { this.expect(';'); this.accept(','); }
    if (!this.is(';')) n.cond = this.parseExpr();
    if (!this.accept(';')) { this.expect(';'); this.accept(','); }
    if (!this.is(')')) {
      while (true) {
        n.update.push(this.parseExpr());
        if (this.accept(',')) continue;
        break;
      }
    }
    this.expect(')');
    n.body = this.embedded();
    return this.fin(n);
  };
  P.parseForeach = function () {
    var t = this.next();
    var n = this.node('Foreach', t, {});
    this.expect('(');
    var tr = this.tryType();
    if (!tr) { this.errorMissing('CS1031', 'Type attendu'); tr = { kind: 'TypeRef', name: '#error', args: [], rank: [], tuple: null, nullable: false, text: '' }; }
    n.typeRef = tr;
    var nt = this.cur();
    if (nt.k === 'id') { this.next(); n.name = nt.v; n.nameLine = nt.line; n.nameCol = nt.col; n.nameEndCol = nt.endCol; }
    else { this.errorMissing('CS1001', 'Identificateur attendu'); n.name = '#error'; n.nameLine = nt.line; n.nameCol = nt.col; }
    if (!this.is('in')) { this.errorMissing('CS1515', '\'in\' attendu'); }
    else this.next();
    n.iterable = this.parseExpr();
    this.expect(')');
    n.body = this.embedded();
    return this.fin(n);
  };
  P.parseSwitch = function () {
    var t = this.next();
    var n = this.node('Switch', t, { sections: [] });
    n.expr = this.parenCond();
    if (!this.expect('{')) return this.fin(n);
    while (!this.is('}') && this.cur().k !== 'eof') {
      var st = this.cur();
      var sec = { labels: [], body: [], line: st.line, col: st.col };
      while (this.is('case') || (this.is('default') && this.is(':', 1))) {
        var lt = this.next();
        if (lt.v === 'default') {
          sec.labels.push({ kind: 'Default', line: lt.line, col: lt.col, endLine: this.cur().endLine, endCol: this.cur().endCol });
          this.expect(':');
        } else {
          var lab = { kind: 'Case', line: lt.line, col: lt.col };
          lab.value = this.parsePattern();
          if (this.isIdv('when')) { this.next(); lab.when = this.parseExpr(); }
          var colon = this.cur();
          this.expect(':');
          lab.endLine = colon.endLine; lab.endCol = colon.endCol;
          sec.labels.push(lab);
        }
      }
      if (sec.labels.length === 0) {
        // instruction hors d'une étiquette case
        var bt = this.cur();
        this.error('CS1525', 'Terme d\'expression \'' + this.text(bt) + '\' non valide', bt, bt);
        this.next();
        continue;
      }
      while (!this.is('case') && !(this.is('default') && this.is(':', 1)) && !this.is('}') && this.cur().k !== 'eof') {
        var before = this.p;
        var s = this.parseStatement(false);
        if (s) sec.body.push(s);
        if (this.p === before) this.skipBad();
      }
      var pv = this.prev(); sec.endLine = pv.endLine; sec.endCol = pv.endCol;
      n.sections.push(sec);
    }
    this.expect('}');
    return this.fin(n);
  };
  P.parseReturn = function () {
    var t = this.next();
    var n = this.node('Return', t, { expr: null });
    if (!this.is(';')) {
      if (this.canStartExpr() && !this.cur().nl || this.canStartExpr() && this.cur().k !== 'id') n.expr = this.parseExpr();
      else if (this.canStartExpr() && this.cur().nl) n.expr = this.parseExpr();
    }
    this.expect(';');
    return this.fin(n);
  };
  P.parseThrow = function () {
    var t = this.next();
    var n = this.node('Throw', t, { expr: null });
    if (!this.is(';')) n.expr = this.parseExpr();
    this.expect(';');
    return this.fin(n);
  };
  P.parseTry = function () {
    var t = this.next();
    var n = this.node('Try', t, { catches: [], 'finally': null });
    n.block = this.parseBlock();
    while (this.is('catch')) {
      var ct = this.next();
      var c = { typeRef: null, name: null, block: null, line: ct.line, col: ct.col };
      if (this.accept('(')) {
        c.typeRef = this.tryType();
        if (this.isId()) { var nt = this.next(); c.name = nt.v; c.nameLine = nt.line; c.nameCol = nt.col; }
        this.expect(')');
      }
      if (this.isIdv('when')) { this.next(); this.expect('('); c.when = this.parseExpr(); this.expect(')'); }
      c.block = this.parseBlock();
      n.catches.push(c);
    }
    if (this.is('finally')) { this.next(); n['finally'] = this.parseBlock(); }
    if (!n.catches.length && !n['finally']) {
      this.errorMissing('CS1524', 'catch ou finally attendu');
    }
    return this.fin(n);
  };

  // ---------- motifs (switch, is) ----------
  P.parsePattern = function () { return this.parsePatOr(); };
  P.parsePatOr = function () {
    var l = this.parsePatAnd();
    while (this.isIdv('or')) {
      var t = this.next();
      var r = this.parsePatAnd();
      l = this.span({ kind: 'PatBinary', op: 'or', left: l, right: r }, l, r);
      void t;
    }
    return l;
  };
  P.parsePatAnd = function () {
    var l = this.parsePatNot();
    while (this.isIdv('and')) {
      this.next();
      var r = this.parsePatNot();
      l = this.span({ kind: 'PatBinary', op: 'and', left: l, right: r }, l, r);
    }
    return l;
  };
  P.parsePatNot = function () {
    var t = this.cur();
    if (this.isIdv('not')) {
      this.next();
      var o = this.parsePatNot();
      return this.span({ kind: 'PatNot', operand: o }, t, o);
    }
    if (t.k === 'op' && /^(<|>|<=|>=)$/.test(t.v)) {
      this.next();
      var op = t.v;
      if (op === '>' && this.is('=') && this.cur().s === t.e) { this.next(); op = '>='; }
      var v = this.parseBinary(8);
      return this.span({ kind: 'PatRel', op: op, value: v }, t, v);
    }
    if (this.isIdv('_') && (this.is('=>', 1) || this.is(':', 1) || this.is(',', 1) || this.is(')', 1))) {
      this.next();
      return this.span({ kind: 'PatDiscard' }, t, t);
    }
    if (this.is('(')) {
      // motif entre parenthèses
      var save = this.p, n0 = this.diags.length;
      this.next();
      var inner = this.parsePattern();
      if (this.accept(')') && (inner.kind.slice(0, 3) === 'Pat')) return inner;
      this.p = save; this.diags.length = n0;
    }
    // motif de type : int n / string
    if ((t.k === 'kw' && PREDEF[t.v] && t.v !== 'void')) {
      var save2 = this.p;
      var tr = this.tryType();
      if (tr && !this.is('.')) {
        var pt = { kind: 'PatType', typeRef: tr, name: null };
        if (this.isId() && !this.isIdv('when') && !this.isIdv('and') && !this.isIdv('or')) { var nt = this.next(); pt.name = nt.v; pt.nameLine = nt.line; pt.nameCol = nt.col; }
        return this.fin(this.span(pt, t, t));
      }
      this.p = save2;
    }
    // motif constant : une expression (sans ?: ni affectation)
    return this.parseNullCoalesce();
  };

  // ---------- expressions ----------
  P.parseExpr = function () {
    return this.parseAssign();
  };
  P.parseAssign = function () {
    var t = this.cur();
    // lambda : x => …  ou  (a, b) => …
    if (t.k === 'id' && this.is('=>', 1)) return this.parseLambda(t);
    var left = this.parseConditional();
    var c = this.cur();
    if (c.k === 'op') {
      var op = c.v;
      // >>= est lexé en > puis >=
      if (op === '>' && this.is('>=', 1) && this.peek(1).s === c.e) { op = '>>='; }
      if (ASSIGN_OPS[op]) {
        this.next(); if (op === '>>=') this.next();
        var right = (this.is('{') && op === '=') ? this.parseArrayInit() : this.parseAssign();
        return this.span({ kind: 'Assign', op: op, target: left, value: right }, left, right);
      }
    }
    return left;
  };
  P.parseLambda = function (t) {
    var n = this.node('Unsupported', t, { what: 'les lambdas (=>)', isLambda: true });
    // (l'erreur NS001 / CS1660 est signalée par le vérificateur selon le contexte)
    // saute les paramètres et le corps
    while (!this.is('=>') && this.cur().k !== 'eof') this.next();
    var ar = this.next();
    n.arrowLine = ar.line; n.arrowCol = ar.col;
    if (this.is('{')) this.parseBlock(); else this.parseExpr();
    return this.fin(n);
  };
  P.parseConditional = function () {
    var c = this.parseNullCoalesce();
    if (this.is('?')) {
      this.next();
      var a = this.parseExpr();
      if (!this.is(':')) {
        this.errorMissing('CS1003', 'Erreur de syntaxe, \':\' attendu', { expected: ':' });
        return this.span({ kind: 'Conditional', cond: c, then: a, 'else': this.node('Missing', this.cur(), {}) }, c, a);
      }
      this.next();
      var b = this.parseExpr();
      return this.span({ kind: 'Conditional', cond: c, then: a, 'else': b }, c, b);
    }
    return c;
  };
  P.parseNullCoalesce = function () {
    var l = this.parseBinary(1);
    if (this.is('??')) {
      this.next();
      var r = this.parseNullCoalesce();
      return this.span({ kind: 'Binary', op: '??', left: l, right: r }, l, r);
    }
    return l;
  };
  P.binOp = function () {
    var t = this.cur();
    if (t.k !== 'op') {
      if (t.k === 'kw' && (t.v === 'is' || t.v === 'as')) return t.v;
      return null;
    }
    if (t.v === '>' && this.is('>', 1) && this.peek(1).s === t.e && !(this.is('=', 2) && this.peek(2).s === this.peek(1).e) && !this.is('>=', 1)) return '>>';
    if (t.v === '>' && this.is('>=', 1) && this.peek(1).s === t.e) return null; // >>=
    return BIN_PREC[t.v] ? t.v : null;
  };
  P.parseBinary = function (minPrec) {
    var left = this.parseUnary();
    while (true) {
      var op = this.binOp();
      if (!op) break;
      var prec = (op === 'is' || op === 'as') ? 7 : BIN_PREC[op];
      if (prec < minPrec) break;
      var opTok = this.next();
      if (op === '>>') this.next();
      if (op === 'is') {
        var pat = this.parsePatternAfterIs();
        left = this.span({ kind: 'Is', expr: left, typeRef: pat.kind === 'PatType' ? pat.typeRef : null, pattern: pat.kind === 'PatType' && !pat.name ? null : pat }, left, pat);
        continue;
      }
      if (op === 'as') {
        var tr = this.tryType() || {};
        var asn = this.span({ kind: 'Unsupported', what: 'as', expr: left, typeRef: tr }, left, this.prev());
        this.error('NS001', NSmsg('l\'opérateur as', false), opTok, opTok, { what: 'as' });
        left = asn;
        continue;
      }
      var right = this.parseBinary(prec + 1);
      left = this.span({ kind: 'Binary', op: op, left: left, right: right, opLine: opTok.line, opCol: opTok.col }, left, right);
    }
    return left;
  };
  P.parsePatternAfterIs = function () {
    var t = this.cur();
    // is Type [nom]   (types prédéfinis ou identificateur suivi d'un nom)
    if ((t.k === 'kw' && PREDEF[t.v]) || (t.k === 'id' && t.v !== 'not' && t.v !== 'null')) {
      var save = this.p, n0 = this.diags.length;
      var tr = this.tryType();
      if (tr && !this.is('.') && !this.is('(')) {
        var pt = this.span({ kind: 'PatType', typeRef: tr, name: null }, t, this.prev());
        if (this.isId() && !this.isIdv('and') && !this.isIdv('or') && !this.isIdv('when')) { var nt = this.next(); pt.name = nt.v; pt.nameLine = nt.line; pt.nameCol = nt.col; this.fin(pt); }
        if (t.k === 'kw' || pt.name) return pt;
      }
      this.p = save; this.diags.length = n0;
    }
    return this.parsePattern();
  };

  P.isCastAhead = function () {
    // ( Type ) suivi d'un opérande → cast
    var save = this.p, n0 = this.diags.length;
    this.next();
    var tr = this.tryType();
    var ok = false;
    if (tr && this.is(')')) {
      var nt = this.peek(1);
      var predef = !tr.tuple && PREDEF[tr.name.split('.')[0]] || false;
      if (predef) {
        ok = this.canStartExpr(nt) || false;
        if (nt.k === 'op' && (nt.v === '[' )) ok = false;
      } else if (!tr.tuple) {
        ok = nt.k === 'id' || nt.k === 'num' || nt.k === 'str' || nt.k === 'char' || nt.k === 'interp' ||
          (nt.k === 'kw' && nt.v !== 'is' && nt.v !== 'as' && nt.v !== 'in') || (nt.k === 'op' && (nt.v === '(' || nt.v === '!' || nt.v === '~'));
      }
    }
    var res = ok ? { tr: tr, end: this.p } : null;
    this.p = save; this.diags.length = n0;
    return res;
  };

  P.parseUnary = function () {
    var t = this.cur();
    if (t.k === 'op') {
      if (t.v === '-' || t.v === '+' || t.v === '!' || t.v === '~' || t.v === '++' || t.v === '--') {
        this.next();
        var o = this.parseUnary();
        // -2147483648 et -9223372036854775808
        if (t.v === '-' && o.kind === 'Literal' && o.raw === '2147483648') { o.valueKind = 'int'; o.value = -2147483648; o.negated = true; return this.span(o, t, o); }
        if (t.v === '-' && o.kind === 'Literal' && o.raw === '9223372036854775808') { o.valueKind = 'long'; o.value = -9223372036854775808; o.big = '-9223372036854775808'; o.negated = true; return this.span(o, t, o); }
        return this.span({ kind: 'Unary', op: t.v, operand: o }, t, o);
      }
      if (t.v === '^') {
        this.next();
        var o2 = this.parseUnary();
        return this.span({ kind: 'Unary', op: '^', operand: o2 }, t, o2);
      }
      if (t.v === '(') {
        var cast = this.isCastAhead();
        if (cast) {
          this.next();
          this.p = cast.end;
          this.next(); // )
          var e = this.parseUnary();
          return this.span({ kind: 'Cast', typeRef: cast.tr, expr: e }, t, e);
        }
      }
      if (t.v === '&' || t.v === '*') {
        this.next();
        this.error('NS001', NSmsg('les pointeurs', false), t, t, { what: 'pointeurs' });
        var o3 = this.parseUnary();
        return this.span({ kind: 'Unsupported', what: 'pointeurs', operand: o3 }, t, o3);
      }
    }
    if (t.k === 'id' && t.v === 'await') {
      this.next();
      this.error('NS001', NSmsg('async / await', false), t, t, { what: 'await' });
      var o4 = this.parseUnary();
      return this.span({ kind: 'Unsupported', what: 'await', operand: o4 }, t, o4);
    }
    var prim = this.parsePrimary();
    return this.parsePostfix(prim);
  };

  P.parseArgs = function (closer) {
    // après '(' ou '[' ; retourne la liste d'arguments
    var args = [];
    if (this.is(closer)) { this.next(); return args; }
    while (true) {
      var at = this.cur();
      var a = { expr: null, modifier: null, outDecl: null, name: null, line: at.line, col: at.col };
      if (this.isId() && this.is(':', 1) && !this.is('::', 1)) { a.name = this.next().v; this.next(); }
      if (this.is('out') || this.is('ref') || this.is('in')) {
        a.modifier = this.next().v;
        // out int x / out var x / out _
        var save = this.p, n0 = this.diags.length;
        var tr = this.tryType();
        if (tr && this.isId() && (this.is(')', 1) || this.is(',', 1))) {
          var nt = this.next();
          a.outDecl = { typeRef: tr, name: nt.v, line: nt.line, col: nt.col, endLine: nt.endLine, endCol: nt.endCol };
        } else {
          this.p = save; this.diags.length = n0;
          a.expr = this.parseExpr();
        }
      } else {
        a.expr = this.parseExpr();
      }
      var pv = this.prev(); a.endLine = pv.endLine; a.endCol = pv.endCol;
      args.push(a);
      if (this.accept(',')) continue;
      if (this.is(closer)) { this.next(); break; }
      // récupération à la Roslyn : si l'élément suivant peut commencer une expression → ',' attendu
      var c = this.cur();
      if (this.canStartExpr(c) && c.k !== 'op') {
        this.errorMissing('CS1003', 'Erreur de syntaxe, \',\' attendu', { expected: ',' });
        continue;
      }
      if (closer === ')') this.expect(')'); else this.expect(']');
      break;
    }
    return args;
  };

  P.parsePostfix = function (e) {
    while (true) {
      var t = this.cur();
      if (t.k === 'op') {
        if (t.v === '.' || t.v === '?.') {
          this.next();
          var nt = this.cur();
          if (nt.k === 'id' || (nt.k === 'kw' && false)) {
            this.next();
            e = this.span({ kind: 'Member', object: e, name: nt.v, nameLine: nt.line, nameCol: nt.col, nameEndCol: nt.endCol, conditional: t.v === '?.' }, e, nt);
            if (this.is('<') && this.genericCallAhead()) {
              var gs = this.cur();
              this.error('NS001', NSmsg('les appels de méthodes génériques (Methode<T>())', false), gs, gs, { what: 'génériques' });
              while (!this.is('>') && this.cur().k !== 'eof') this.next();
              this.next();
            }
          } else {
            this.errorMissing('CS1001', 'Identificateur attendu');
            e = this.span({ kind: 'Member', object: e, name: '#error', nameLine: nt.line, nameCol: nt.col, nameEndCol: nt.col }, e, t);
          }
          continue;
        }
        if (t.v === '(') {
          this.next();
          var args = this.parseArgs(')');
          e = this.fin(this.span({ kind: 'Call', callee: e, args: args }, e, e));
          continue;
        }
        if (t.v === '[') {
          this.next();
          var idx = this.parseArgs(']').map(function (a) { return a.expr; });
          e = this.fin(this.span({ kind: 'Index', object: e, indices: idx }, e, e));
          continue;
        }
        if (t.v === '++' || t.v === '--') {
          this.next();
          e = this.span({ kind: 'Postfix', op: t.v, operand: e }, e, t);
          continue;
        }
        if (t.v === '!' && !this.is('=', 1)) {
          // opérateur ! de suppression de null (Console.ReadLine()!)
          this.next();
          e.suppressNull = true;
          e.endLine = t.endLine; e.endCol = t.endCol;
          continue;
        }
        if (t.v === '..') {
          this.next();
          this.error('NS001', NSmsg('les plages (a..b)', false), t, t, { what: 'range' });
          var r = this.canStartExpr() ? this.parseUnary() : null;
          e = this.fin(this.span({ kind: 'Unsupported', what: 'range', left: e, right: r }, e, e));
          continue;
        }
      }
      if (t.k === 'kw' && t.v === 'switch' && this.is('{', 1)) {
        e = this.parseSwitchExpr(e);
        continue;
      }
      break;
    }
    return e;
  };
  P.genericCallAhead = function () {
    var save = this.p, n0 = this.diags.length;
    this.next();
    var ok = !!this.typeCore({});
    while (ok && this.accept(',')) ok = !!this.typeCore({});
    ok = ok && this.is('>') && this.is('(', 1);
    this.p = save; this.diags.length = n0;
    return ok;
  };

  P.parseSwitchExpr = function (e) {
    this.next(); // switch
    var n = this.span({ kind: 'SwitchExpr', expr: e, arms: [] }, e, e);
    this.expect('{');
    while (!this.is('}') && this.cur().k !== 'eof') {
      var at = this.cur();
      var pat = this.parsePattern();
      var arm = { pattern: pat.kind === 'PatDiscard' ? null : pat, result: null, line: at.line, col: at.col };
      if (this.isIdv('when')) { this.next(); arm.when = this.parseExpr(); }
      if (!this.expect('=>')) { break; }
      arm.result = this.parseExpr();
      var pv = this.prev(); arm.endLine = pv.endLine; arm.endCol = pv.endCol;
      n.arms.push(arm);
      if (this.accept(',')) continue;
      break;
    }
    this.expect('}');
    return this.fin(n);
  };

  P.parseArrayInit = function () {
    var t = this.next(); // {
    var n = this.node('ArrayInit', t, { elements: [] });
    while (!this.is('}') && this.cur().k !== 'eof') {
      if (this.is('{')) n.elements.push(this.parseArrayInit());
      else n.elements.push(this.parseExpr());
      if (this.accept(',')) continue;
      break;
    }
    this.expect('}');
    return this.fin(n);
  };

  P.parseNew = function () {
    var t = this.next(); // new
    if (this.is('(')) {
      this.next();
      var n0 = this.node('New', t, { typeRef: null, args: this.parseArgs(')'), init: null });
      if (this.is('{')) n0.init = this.parseArrayInit().elements;
      return this.fin(n0);
    }
    if (this.is('[')) {
      // new[] { … }
      this.next(); var r0 = 1; while (this.accept(',')) r0++;
      this.expect(']');
      var na = this.node('NewArray', t, { elemType: null, rank: r0, sizes: [null], init: null });
      if (this.is('{')) na.init = this.parseArrayInit();
      else this.errorMissing('CS1514', '{ attendue');
      return this.fin(na);
    }
    var tr = this.tryType({ noArray: true });
    if (!tr) {
      this.errorMissing('CS1526', 'Une expression new nécessite une liste d\'arguments ou bien (), [] ou {} après type');
      return this.fin(this.node('Missing', t, {}));
    }
    if (this.is('[')) {
      var lb = this.next();
      var sizes = [], rank = 1;
      if (this.is(']') || this.is(',')) {
        while (this.accept(',')) rank++;
        this.expect(']');
        for (var i = 0; i < rank; i++) sizes.push(null);
      } else {
        while (true) {
          sizes.push(this.parseExpr());
          if (this.accept(',')) continue;
          break;
        }
        rank = sizes.length;
        this.expect(']');
      }
      // rangs supplémentaires (tableaux en escalier) : new int[3][]
      var elem = { kind: 'TypeRef', name: tr.name, args: tr.args, rank: [], tuple: tr.tuple, nullable: tr.nullable, text: tr.text, line: tr.line, col: tr.col, endLine: tr.endLine, endCol: tr.endCol };
      while (this.is('[') && (this.is(']', 1) || this.is(',', 1))) {
        this.next(); var rr = 1; while (this.accept(',')) rr++; this.expect(']');
        elem.rank.push(rr);
      }
      if (elem.rank.length) elem.text = tr.text + elem.rank.map(function (r) { return '[' + new Array(r).join(',') + ']'; }).join('');
      var nn = this.node('NewArray', t, { elemType: elem, rank: rank, sizes: sizes, init: null, sizeLine: lb.line, sizeCol: lb.col });
      if (this.is('{')) nn.init = this.parseArrayInit();
      return this.fin(nn);
    }
    var n = this.node('New', t, { typeRef: tr, args: [], init: null });
    if (this.is('(')) { this.next(); n.args = this.parseArgs(')'); n.hasParens = true; }
    if (this.is('{')) n.init = this.parseArrayInit().elements;
    if (!n.hasParens && !n.init) {
      this.errorMissing('CS1526', 'Une expression new nécessite une liste d\'arguments ou bien (), [] ou {} après type');
    }
    return this.fin(n);
  };

  P.parsePrimary = function () {
    var t = this.cur();
    switch (t.k) {
      case 'num':
        this.next();
        var lit = this.node('Literal', t, { valueKind: t.nk, value: t.v, raw: t.raw });
        if (t.big !== undefined && (t.nk === 'long' || t.nk === 'ulong' || t.nk === 'uint')) lit.big = t.big.toString();
        return lit;
      case 'str':
        this.next();
        var ls = this.node('Literal', t, { valueKind: 'string', value: t.v, raw: this.text(t) });
        if (t.verbatim) ls.verbatim = true;
        if (t.bad) ls.bad = true;
        return ls;
      case 'char':
        this.next();
        var lc = this.node('Literal', t, { valueKind: 'char', value: t.v, raw: this.text(t) });
        if (t.bad) lc.bad = true;
        return lc;
      case 'interp':
        this.next();
        return this.parseInterpolated(t);
      case 'id':
        this.next();
        return this.node('Name', t, { name: t.v });
      case 'kw':
        if (t.v === 'true' || t.v === 'false') { this.next(); return this.node('Literal', t, { valueKind: 'bool', value: t.v === 'true', raw: t.v }); }
        if (t.v === 'null') { this.next(); return this.node('Literal', t, { valueKind: 'null', value: null, raw: 'null' }); }
        if (t.v === 'new') return this.parseNew();
        if (PREDEF[t.v]) { this.next(); return this.node('Name', t, { name: t.v, predefined: true }); }
        if (t.v === 'default') {
          this.next();
          if (this.is('(')) {
            this.next(); var dtr = this.tryType(); this.expect(')');
            return this.fin(this.node('Default', t, { typeRef: dtr }));
          }
          return this.node('Default', t, { typeRef: null });
        }
        if (t.v === 'typeof' || t.v === 'sizeof' || t.v === 'checked' || t.v === 'unchecked') {
          this.next();
          this.error('NS001', NSmsg(t.v, false), t, t, { what: t.v });
          if (this.is('(')) { this.next(); this.parseArgs(')'); }
          return this.fin(this.node('Unsupported', t, { what: t.v }));
        }
        if (t.v === 'this' || t.v === 'base') {
          this.next();
          this.error('NS001', NSmsg('le mot-clé ' + t.v + ' (programmation objet)', true), t, t, { what: t.v });
          return this.node('Unsupported', t, { what: t.v });
        }
        break;
      case 'op':
        if (t.v === '(') return this.parseParenOrTuple();
        if (t.v === '[') {
          // expression de collection C# 12 : [1, 2, 3]
          this.next();
          var col = this.node('Collection', t, { elements: [] });
          while (!this.is(']') && this.cur().k !== 'eof') {
            if (this.is('..')) { var sp = this.next(); this.error('NS001', NSmsg('l\'opérateur de décomposition .. dans une collection', false), sp, sp, {}); }
            col.elements.push(this.parseExpr());
            if (this.accept(',')) continue;
            break;
          }
          this.expect(']');
          return this.fin(col);
        }
        break;
    }
    // terme invalide
    var txt = t.k === 'eof' ? '' : this.text(t);
    if (t.k === 'eof' || t.nl && false) this.errorMissing('CS1733', 'Expression attendue');
    else this.error('CS1525', 'Terme d\'expression \'' + txt + '\' non valide', t, t, { token: txt });
    var m = this.node('Missing', t, {});
    if (t.k === 'eof') { var pv = this.prev(); m.line = m.endLine = pv.endLine; m.col = m.endCol = pv.endCol; }
    else { m.endLine = m.line; m.endCol = m.col; }
    return m;
  };

  P.parseParenOrTuple = function () {
    var t = this.next(); // (
    // lambda (a, b) => …
    var save = this.p, depth = 1, i = this.p;
    while (i < this.toks.length && depth > 0) { var tk = this.toks[i]; if (tk.k === 'op' && tk.v === '(') depth++; else if (tk.k === 'op' && tk.v === ')') depth--; else if (tk.k === 'eof') break; i++; }
    if (depth === 0 && this.toks[i] && this.toks[i].k === 'op' && this.toks[i].v === '=>') { this.p = save - 1; return this.parseLambda(t); }
    var first = this.parseTupleElem();
    if (this.is(',')) {
      var tup = this.node('Tuple', t, { elements: [first] });
      while (this.accept(',')) tup.elements.push(this.parseTupleElem());
      this.expect(')');
      return this.fin(tup);
    }
    var n = this.node('Paren', t, { expr: first });
    this.expect(')');
    return this.fin(n);
  };
  P.parseTupleElem = function () {
    var t = this.cur();
    if (t.k === 'id' && this.is(':', 1)) {
      this.next(); this.next();
      var e = this.parseExpr();
      e.tupleName = t.v;
      return e;
    }
    // (int a, int b) = … : déclaration dans un tuple
    if ((t.k === 'kw' && PREDEF[t.v]) || (t.k === 'id' && t.v === 'var')) {
      var save = this.p, n0 = this.diags.length;
      var tr = this.tryType();
      if (tr && this.isId() && (this.is(',', 1) || this.is(')', 1))) {
        var nt = this.next();
        return this.span({ kind: 'DeclExpr', typeRef: tr, name: nt.v }, t, nt);
      }
      this.p = save; this.diags.length = n0;
    }
    return this.parseExpr();
  };

  P.parseInterpolated = function (t) {
    var n = this.node('Interpolated', t, { verbatim: !!t.verbatim, parts: [] });
    var self = this;
    t.parts.forEach(function (part) {
      if (part.text !== undefined) { n.parts.push({ text: part.text }); return; }
      var eofTok = { k: 'eof', v: '<eof>', s: part.e, e: part.e, line: part.endLine, col: part.endCol, endLine: part.endLine, endCol: part.endCol, nl: false };
      var hp = { expr: null, align: null, format: part.format };
      if (!part.tokens.length) {
        self.error('CS1733', 'Expression attendue', { line: part.line, col: part.col }, { endLine: part.line, endCol: part.col });
        hp.expr = { kind: 'Missing', line: part.line, col: part.col, endLine: part.line, endCol: part.col };
      } else {
        var sub = new Parser(self.src, part.tokens.concat([eofTok]), self.diags, self.lex);
        sub.functions = self.functions;
        hp.expr = sub.parseExpr();
        if (sub.cur().k !== 'eof') { var bt = sub.cur(); self.error('CS1073', 'Jeton inattendu \'' + sub.text(bt) + '\'', bt, bt); }
      }
      if (part.alignTokens) {
        var at = part.alignTokens;
        if (at.length) {
          var last = at[at.length - 1];
          var eof2 = { k: 'eof', v: '<eof>', s: last.e, e: last.e, line: last.endLine, col: last.endCol, endLine: last.endLine, endCol: last.endCol, nl: false };
          var sub2 = new Parser(self.src, at.concat([eof2]), self.diags, self.lex);
          hp.align = sub2.parseExpr();
        }
      }
      n.parts.push(hp);
    });
    return n;
  };

  CS.Parser = Parser;
  CS.PREDEF_TYPES = PREDEF;
  CS.parse = function (code) {
    var lx = CS.lex(code);
    var diags = lx.diagnostics.slice();
    var p = new Parser(code, lx.tokens, diags, lx);
    var prog = p.parseProgram();
    prog.comments = lx.comments.map(function (c) { return c; });
    return { ast: prog, diagnostics: diags, tokens: lx.tokens, lexCount: lx.diagnostics.length, directives: lx.directives };
  };
})();
