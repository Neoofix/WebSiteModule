// =====================================================================
//  Moteur C# du site — 4/4 : exécution
//  CS.run(code, io, options) → { done: Promise<RunResult>, stop() }
//  L'AST annoté est traduit en JavaScript (fonctions génératrices function*),
//  ce qui permet de suspendre l'exécution sur ReadLine/ReadKey/Sleep/pas à pas
//  et de rendre la main au navigateur régulièrement (stop() même dans une boucle infinie).
//  Représentation des valeurs : int/short/byte/char = number (char = code UTF-16),
//  long/ulong = BigInt, double/float/decimal = number, string = string|null,
//  tableaux = CS.rt.Arr { elemType, data, dims }, List = CS.rt.List { elemType, items },
//  tuples = tableaux JS, object = valeurs « boxées » { $box: type, v }.
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};

  function q(s) { return JSON.stringify(s); }
  var INTS = { 'int': 1, 'short': 1, 'byte': 1, 'sbyte': 1, 'ushort': 1, 'char': 1, 'uint': 1 };
  var FLOATS = { 'double': 1, 'float': 1, 'decimal': 1 };
  function isL(t) { return t === 'long' || t === 'ulong'; }

  // ======================================================================
  //  Générateur de code
  // ======================================================================
  function Gen(ast) {
    this.ast = ast;
    this.T = CS.types;
    this.pos = [];          // table des positions des instructions
    this.fn = null;         // fonction en cours { temps, name }
    this.vbN = 0;
    this.scopes = [];       // pile des portées visibles pour le pas à pas
    this.brk = [];          // pile des cibles de break : 'loop' | label de switch
    this.swN = 0;
    this.catchN = 0;
  }
  var P = Gen.prototype;

  P.tmp = function () { var n = '$t' + (this.fn.temps++); return n; };
  P.posIndex = function (n, fnName) {
    this.pos.push({ line: n.line, col: n.col, endLine: n.endLine, endCol: n.endCol, fn: fnName });
    return this.pos.length - 1;
  };

  // ---------- programme ----------
  P.program = function () {
    var ast = this.ast;
    this.fn = { temps: 0, name: 'Programme' };
    var body = [];
    this.openScope(body, (ast.decls || []).concat([]), 'Programme', null);
    this.hoist(body, ast.body, ast.decls || []);
    var self = this;
    ast.body.forEach(function (s) { self.stmt(body, s); });
    this.closeScope();
    var temps = [];
    for (var i = 0; i < this.fn.temps; i++) temps.push('$t' + i);
    var src = '"use strict";\nreturn function* $main() {\nlet $ln = 0' + (temps.length ? ', ' + temps.join(', ') : '') + ';\n' +
      'const args = new $.Arr("string", [], [0]);\n' +
      'try {\n' + body.join('\n') + '\n} catch ($e) { throw $.annot($e, $ln, "Programme"); }\n};';
    return src;
  };

  // déclarations « let » d'une portée + fonctions locales (hissées)
  P.hoist = function (out, stmts, decls) {
    var names = decls.filter(function (s) { return s.kind !== 'function' && !s.isArgs; }).map(function (s) { return s.jsName; });
    if (names.length) out.push('let ' + names.join(', ') + ';');
    var self = this;
    stmts.forEach(function (s) { if (s && s.kind === 'LocalFunction') self.localFunction(out, s); });
  };

  // ---------- portées pour le pas à pas ----------
  P.openScope = function (out, syms, scopeName, atNode) {
    var parent = this.scopes[this.scopes.length - 1] || null;
    var list = syms.filter(function (s) { return s && s.kind !== 'function' && s.name && s.name !== '_' && !s.isArgs; })
      .sort(function (a, b) { return a.line - b.line || a.col - b.col; });
    var name = '$vb' + (this.vbN++);
    var pk = parent ? (atNode ? this.countBefore(parent, atNode) : parent.list.length) : 0;
    var lines = ['function ' + name + '(k) { const r = ' + (parent ? parent.name + '(' + pk + ')' : '[]') + ';'];
    var self = this;
    list.forEach(function (s, i) {
      var get = s.isRef ? s.jsName + '.v' : s.jsName;
      lines.push(' if (k > ' + i + ') $.pv(r, ' + q(s.name) + ', ' + q(s.type || '?') + ', ' + q(scopeName) + ', () => ' + get + ');');
    });
    lines.push(' return r; }');
    out.push(lines.join('\n'));
    var sc = { name: name, list: list, scopeName: scopeName };
    this.scopes.push(sc);
    void self;
    return sc;
  };
  P.closeScope = function () { this.scopes.pop(); };
  P.countBefore = function (sc, n) {
    var k = 0;
    for (var i = 0; i < sc.list.length; i++) { var s = sc.list[i]; if (s.line < n.line || (s.line === n.line && s.col < n.col)) k++; }
    return k;
  };
  P.prologue = function (out, n) {
    var idx = this.posIndex(n, this.fn.name);
    var sc = this.scopes[this.scopes.length - 1];
    out.push('$ln = ' + idx + '; $.steps++; if ($.stepping) yield* $.step(' + idx + ', ' + sc.name + ', ' + this.countBefore(sc, n) + ');');
    return idx;
  };
  // étape « condition de boucle » (dans une expression)
  P.condStep = function (n) {
    var idx = this.posIndex(n, this.fn.name);
    var sc = this.scopes[this.scopes.length - 1];
    return '($ln = ' + idx + ', $.stepping && (yield* $.step(' + idx + ', ' + sc.name + ', ' + this.countBefore(sc, n) + ')))';
  };

  // ---------- fonctions locales ----------
  P.localFunction = function (out, f) {
    var self = this;
    var prevFn = this.fn, prevBrk = this.brk;
    this.fn = { temps: 0, name: f.name, decl: f };
    this.brk = [];
    var body = [];
    var params = f.params.map(function (p) { return p.sym; }).filter(Boolean);
    params.forEach(function (s) { if (s.modifier === 'out' || s.modifier === 'ref') s.isRef = true; });
    // portée des paramètres (affichage) : parent = portée englobante au point de déclaration
    var parent = this.scopes[this.scopes.length - 1];
    var name = '$vb' + (this.vbN++);
    var pk = parent ? this.countBefore(parent, f) : 0;
    var lines = ['function ' + name + '(k) { const r = ' + (parent ? parent.name + '(' + pk + ')' : '[]') + ';'];
    params.forEach(function (s, i) { lines.push(' $.pv(r, ' + q(s.name) + ', ' + q(s.type) + ', ' + q(f.name) + ', () => ' + (s.isRef ? s.jsName + '.v' : s.jsName) + ');'); });
    lines.push(' return r; }');
    body.push(lines.join('\n'));
    this.scopes.push({ name: name, list: [], scopeName: f.name, all: true });
    if (f.body) {
      this.block(body, f.body, f.name);
      if (f.retType !== 'void') body.push('throw $.internal("fin de fonction sans return");');
    } else if (f.exprBody) {
      this.prologue(body, f.exprBody);
      if (f.retType === 'void') body.push(this.ex(f.exprBody) + ';');
      else body.push('return ' + this.cv(f.exprBody, f.retType) + ';');
    }
    this.scopes.pop();
    var temps = [];
    for (var i = 0; i < this.fn.temps; i++) temps.push('$t' + i);
    var jsParams = params.map(function (s) { return s.jsName; });
    out.push('function* ' + f.sym.jsName + '(' + jsParams.join(', ') + ') {\n' +
      'let $ln = 0' + (temps.length ? ', ' + temps.join(', ') : '') + ';\n' +
      'if (++$.depth > $.maxDepth) throw $.stackOverflow();\n' +
      'if (--$.budget < 0) yield 0;\n' +
      'if ($.stepping) $.callStack.push(' + q(f.name) + ');\n' +
      'try {\n' + body.join('\n') + '\n} catch ($e) { throw $.annot($e, $ln, ' + q(f.name) + '); } finally { $.depth--; if ($.stepping) $.callStack.pop(); }\n}');
    this.fn = prevFn; this.brk = prevBrk;
  };

  // ======================================================================
  //  Instructions
  // ======================================================================
  P.block = function (out, b, scopeName) {
    out.push('{');
    var decls = b.decls || [];
    this.openScope(out, decls, scopeName || this.fn.name, b);
    this.hoist(out, b.body, decls);
    var self = this;
    b.body.forEach(function (s) { self.stmt(out, s); });
    this.closeScope();
    out.push('}');
  };
  // instruction imbriquée (peut avoir sa propre portée)
  P.embedded = function (out, s) {
    if (s.kind === 'Block') { this.block(out, s); return; }
    out.push('{');
    var decls = s.edecls || [];
    if (decls.length) { this.openScope(out, decls, this.fn.name, s); this.hoist(out, [s], decls); }
    this.stmt(out, s);
    if (decls.length) this.closeScope();
    out.push('}');
  };
  P.stmt = function (out, s) {
    if (!s) return;
    switch (s.kind) {
      case 'LocalFunction': case 'Empty': return;
      case 'Block': this.block(out, s); return;
    }
    this.prologue(out, s);
    var m = this['s_' + s.kind];
    if (!m) { out.push('throw $.internal(' + q('instruction non prise en charge : ' + s.kind) + ');'); return; }
    m.call(this, out, s);
  };
  P.s_Unsupported = function (out, s) { out.push('throw $.internal(' + q('fonctionnalité non prise en charge : ' + s.what) + ');'); };
  P.s_VarDecl = function (out, s) {
    var self = this;
    s.declarators.forEach(function (d) {
      if (!d.init || !d.sym) return;
      out.push(d.sym.jsName + ' = ' + self.initValue(d.init, d.sym.type) + ';');
    });
  };
  P.initValue = function (init, t) {
    if (init.kind === 'ArrayInit') return this.arrayInit(init, t);
    var code = this.cv(init, t);
    if (this.T.isTuple(t) && this.needsCopy(init)) code = '(' + code + ').slice()';
    return code;
  };
  P.needsCopy = function (e) { while (e.kind === 'Paren') e = e.expr; return e.kind === 'Name' || e.kind === 'Index' || e.kind === 'Member'; };
  P.s_ExprStmt = function (out, s) { out.push(this.ex(s.expr, true) + ';'); };
  P.s_Deconstruct = function (out, s) {
    var t = this.tmp(), self = this, T = this.T;
    var vt = s.value.type, el = T.isTuple(vt) ? T.tupleElems(vt) : [];
    var parts = [t + ' = ' + this.ex(s.value)];
    var tmps = s.targets.map(function (tg, i) { var x = self.tmp(); parts.push(x + ' = ' + t + '[' + i + ']'); return x; });
    s.targets.forEach(function (tg, i) {
      var et = el[i] ? el[i].type : 'object';
      if (tg.sym) parts.push(tg.sym.jsName + ' = ' + self.conv(tmps[i], et, tg.sym.type));
      else if (tg.expr && tg.expr.type !== '#discard' && tg.expr.name !== '_') {
        var lv = self.lvalue(tg.expr);
        parts.push(lv.setup.concat([lv.set(self.conv(tmps[i], et, tg.expr.type))]).join(', '));
      }
    });
    out.push(parts.join('; ') + ';');
  };
  P.s_If = function (out, s) {
    out.push('if (' + this.ex(s.cond) + ')');
    this.embedded(out, s.then);
    if (s['else']) { out.push('else'); this.embedded(out, s['else']); }
  };
  P.loopBody = function (out, body) {
    this.brk.push('loop');
    out.push('if (--$.budget < 0) yield 0;');
    this.embedded(out, body);
    this.brk.pop();
  };
  P.loopDecls = function (out, s) {
    var names = (s.decls || []).filter(function (x) { return x.kind !== 'function'; }).map(function (x) { return x.jsName; });
    if (names.length) out.push('let ' + names.join(', ') + ';');
  };
  P.s_While = function (out, s) {
    out.push('{'); this.loopDecls(out, s);
    out.push('while (' + this.condStep(s.cond) + ', ' + this.ex(s.cond) + ') {');
    this.loopBody(out, s.body);
    out.push('}}');
  };
  P.s_DoWhile = function (out, s) {
    out.push('{'); this.loopDecls(out, s);
    out.push('do {');
    this.loopBody(out, s.body);
    out.push('} while (' + this.condStep(s.cond) + ', ' + this.ex(s.cond) + ');}');
  };
  P.s_For = function (out, s) {
    var self = this;
    out.push('{');
    var decls = s.decls || [];
    this.openScope(out, decls, this.fn.name, s);
    var names = decls.filter(function (x) { return x.kind !== 'function'; }).map(function (x) { return x.jsName; });
    if (names.length) out.push('let ' + names.join(', ') + ';');
    s.init.forEach(function (i) {
      if (i.kind === 'VarDecl') self.s_VarDecl(out, i);
      else out.push(self.ex(i.expr, true) + ';');
    });
    var cond = s.cond ? this.ex(s.cond) : 'true';
    var upd = s.update.map(function (u) { return self.ex(u, true); }).join(', ');
    out.push('for (; ' + (s.cond ? this.condStep(s.cond) + ', ' : '') + cond + '; ' + upd + ') {');
    this.loopBody(out, s.body);
    out.push('}');
    this.closeScope();
    out.push('}');
  };
  P.s_Foreach = function (out, s) {
    var T = this.T, it = s.iterable.type, c = this.tmp(), i = this.tmp(), n = this.tmp();
    var sym = s.sym, et = s.elemType;
    out.push('{');
    this.openScope(out, sym ? [sym] : [], this.fn.name, null);
    out.push('let ' + (sym ? sym.jsName : '$fx') + ';');
    var cur;
    if (it === 'string') {
      out.push(c + ' = $.nn(' + this.ex(s.iterable) + ');');
      out.push('for (' + i + ' = 0; ' + i + ' < ' + c + '.length; ' + i + '++) {');
      cur = c + '.charCodeAt(' + i + ')';
    } else if (T.isArray(it)) {
      out.push(c + ' = $.nn(' + this.ex(s.iterable) + ').data;');
      out.push('for (' + i + ' = 0; ' + i + ' < ' + c + '.length; ' + i + '++) {');
      cur = c + '[' + i + ']';
    } else {
      out.push(c + ' = $.nn(' + this.ex(s.iterable) + '); ' + n + ' = ' + c + '.ver;');
      out.push('for (' + i + ' = 0; ; ' + i + '++) {');
      out.push('if (' + c + '.ver !== ' + n + ') throw $.ex("InvalidOperationException", "Collection was modified; enumeration operation may not execute.");');
      out.push('if (' + i + ' >= ' + c + '.items.length) break;');
      cur = c + '.items[' + i + ']';
    }
    if (sym) out.push(sym.jsName + ' = ' + this.conv(cur, et, sym.type) + ';');
    var idx = this.posIndex(s, this.fn.name);
    out.push('if ($.stepping) { $ln = ' + idx + '; yield* $.step(' + idx + ', ' + this.scopes[this.scopes.length - 1].name + ', 1); }');
    this.loopBody(out, s.body);
    out.push('}');
    this.closeScope();
    out.push('}');
  };
  P.s_Switch = function (out, s) {
    var self = this, T = this.T;
    var lab = '$sw' + (this.swN++), v = this.tmp();
    var gt = s.expr.type;
    out.push(lab + ': {');
    var decls = s.decls || [];
    this.openScope(out, decls, this.fn.name, s);
    var names = decls.map(function (x) { return x.jsName; });
    if (names.length) out.push('let ' + names.join(', ') + ';');
    s.sections.forEach(function (sec) { self.hoist(out, sec.body, []); });
    out.push(v + ' = ' + this.ex(s.expr) + ';');
    var def = null, first = true;
    this.brk.push(lab);
    s.sections.forEach(function (sec) {
      var conds = [];
      sec.labels.forEach(function (l) {
        if (l.kind === 'Default') { def = sec; return; }
        var c = self.pattern(l.value, v, gt);
        if (l.when) c = '(' + c + ' && ' + self.ex(l.when) + ')';
        conds.push(c);
      });
      if (!conds.length) return;
      out.push((first ? 'if (' : 'else if (') + conds.join(' || ') + ') {');
      first = false;
      sec.body.forEach(function (st) { self.stmt(out, st); });
      out.push('}');
    });
    if (def) {
      out.push(first ? '{' : 'else {');
      def.body.forEach(function (st) { self.stmt(out, st); });
      out.push('}');
    }
    this.brk.pop();
    this.closeScope();
    out.push('}');
    void T;
  };
  P.s_Break = function (out) {
    var b = this.brk[this.brk.length - 1];
    out.push(b && b !== 'loop' ? 'break ' + b + ';' : 'break;');
  };
  P.s_Continue = function (out) { out.push('continue;'); };
  P.s_Return = function (out, s) {
    var f = this.fn.decl;
    if (!s.expr) { out.push('return;'); return; }
    if (!f) { out.push('return ' + this.ex(s.expr) + ';'); return; }
    out.push('return ' + this.cv(s.expr, f.retType) + ';');
  };
  P.s_Throw = function (out, s) {
    if (s.expr) out.push('throw $.throwable(' + this.ex(s.expr) + ');');
    else out.push('throw ' + (this.curCatch || '$e') + ';');
  };
  P.s_Try = function (out, s) {
    var self = this;
    out.push('try');
    this.block(out, s.block);
    if (s.catches.length) {
      var ev = '$c' + (this.catchN++);
      out.push('catch (' + ev + ') {');
      out.push(ev + ' = $.wrap(' + ev + ');');
      var first = true;
      s.catches.forEach(function (c) {
        var ct = c.catchType || 'Exception';
        var cond = '$.isa(' + ev + ', ' + q(ct) + ')' + (c.when ? '' : '');
        out.push((first ? 'if (' : 'else if (') + cond + ') {');
        first = false;
        var prev = self.curCatch;
        self.curCatch = ev;
        if (c.sym) {
          self.openScope(out, [c.sym], self.fn.name, null);
          out.push('let ' + c.sym.jsName + ' = ' + ev + ';');
        }
        if (c.when) out.push('if (!(' + self.ex(c.when) + ')) throw ' + ev + ';');
        self.block(out, c.block);
        if (c.sym) self.closeScope();
        self.curCatch = prev;
        out.push('}');
      });
      out.push('else throw ' + ev + ';');
      out.push('}');
    }
    if (s['finally']) { out.push('finally'); this.block(out, s['finally']); }
  };

  // ---------- motifs ----------
  P.pattern = function (p, v, gt) {
    var T = this.T, self = this;
    if (!p) return 'true';
    switch (p.kind) {
      case 'PatDiscard': return 'true';
      case 'PatNot': return '!(' + this.pattern(p.operand, v, gt) + ')';
      case 'PatBinary': return '(' + this.pattern(p.left, v, gt) + (p.op === 'and' ? ' && ' : ' || ') + this.pattern(p.right, v, gt) + ')';
      case 'PatRel':
        var ut = T.underlying(gt);
        return '(' + v + ' !== null && ' + v + ' ' + p.op + ' ' + this.cv(p.value, ut) + ')';
      case 'PatType':
        var c = '$.isType(' + v + ', ' + q(gt) + ', ' + q(p.patType) + ')';
        if (p.sym) c = '(' + c + ' && ((' + p.sym.jsName + ' = ' + this.conv('$.unboxAny(' + v + ')', 'object', p.patType === gt ? gt : p.patType) + '), true))';
        return c;
    }
    if (p.kind === 'Literal' && p.valueKind === 'null') return '(' + v + ' === null)';
    var ut2 = T.underlying(gt);
    if (gt === 'object') return '$.equals($.unboxAny(' + v + '), ' + this.ex(p) + ')';
    return '(' + v + ' === ' + this.cv(p, ut2) + ')';
  };

  // ======================================================================
  //  Expressions
  // ======================================================================
  P.lit = function (v, t) {
    if (t === 'long' || t === 'ulong') {
      if (typeof v === 'bigint') return v.toString() + 'n';
      return BigInt(Math.trunc(v)).toString() + 'n';
    }
    if (t === 'string') return v === null ? 'null' : q(v);
    if (t === 'bool') return v ? 'true' : 'false';
    if (t === 'char' && typeof v === 'string') return String(v.charCodeAt(0));
    if (typeof v === 'number') {
      if (v !== v) return 'NaN';
      if (v === Infinity) return 'Infinity';
      if (v === -Infinity) return '-Infinity';
      if (v === 0 && 1 / v < 0) return '-0';
      if (t === 'float') return 'Math.fround(' + String(v) + ')';
      return v < 0 ? '(' + String(v) + ')' : String(v);
    }
    return q(v);
  };
  P.constOk = function (e) {
    var t = e.type, T = this.T;
    return e.constValue !== undefined && e.constValue !== null && (T.NUMERIC[t] || t === 'bool' || t === 'string' || T.isEnum(t));
  };
  // expression convertie vers le type cible
  P.cv = function (e, to) {
    if (e.kind === 'ArrayInit') return this.arrayInit(e, to);
    if ((e.kind === 'Collection') && to) return this.collection(e, to);
    if (e.kind === 'New' && !e.typeRef) return this.ex(e);
    if (this.constOk(e) && this.T.NUMERIC[to] && this.T.NUMERIC[e.type] && e.type !== to && typeof e.constValue === 'number') {
      var cvv = e.convertedConst !== undefined ? e.convertedConst : e.constValue;
      if (INTS[to] && FLOATS[e.type]) return this.conv(this.ex(e), e.type, to);
      return this.lit(to === 'float' ? Math.fround(cvv) : cvv, to);
    }
    if (e.kind === 'Literal' && e.valueKind === 'null') return 'null';
    if (e.kind === 'Default' && !e.typeRef) return this.defaultCode(to);
    if ((e.kind === 'Conditional' && e.targetTyped) || (e.kind === 'SwitchExpr' && e.targetTyped)) return this.ex(e, false, to);
    return this.conv(this.ex(e), e.type, to);
  };
  P.defaultCode = function (t) {
    if (t === 'long' || t === 'ulong') return '0n';
    if (this.T.NUMERIC[t] || this.T.isEnum(t)) return '0';
    if (t === 'bool') return 'false';
    if (!t || !this.T.isValueType(t) || this.T.isNullable(t)) return 'null';
    return '$.defaultOf(' + q(t) + ')';
  };
  P.conv = function (code, from, to) {
    var T = this.T;
    if (!to || !from || from === to || T.isError(from) || T.isError(to) || from.charAt(0) === '#') return code;
    if (T.same(from, to)) return code;
    if (from === 'null') return 'null';
    if (to === 'object') return '$.box(' + code + ', ' + q(from) + ')';
    if (from === 'object') return '$.unbox(' + code + ', ' + q(to) + ')';
    if (T.isNullable(to)) { var u = to.slice(0, -1); if (T.isNullable(from)) { var tn = this.tmp(); return '((' + tn + ' = ' + code + ') === null ? null : ' + this.conv(tn, from.slice(0, -1), u) + ')'; } return this.conv(code, from, u); }
    if (T.isNullable(from)) return this.conv('$.hasValue(' + code + ')', from.slice(0, -1), to);
    if (T.isEnum(from)) from = 'int';
    if (T.isEnum(to)) to = 'int';
    if (from === to) return code;
    if (T.isTuple(from) && T.isTuple(to)) {
      var a = T.tupleElems(from), b = T.tupleElems(to);
      if (a.every(function (x, i) { return T.same(x.type, b[i].type); })) return code;
      var t = this.tmp(), self = this;
      return '((' + t + ' = ' + code + '), [' + a.map(function (x, i) { return self.conv(t + '[' + i + ']', x.type, b[i].type); }).join(', ') + '])';
    }
    if (!T.NUMERIC[from] || !T.NUMERIC[to]) return code;
    // numériques
    if (isL(to)) {
      if (isL(from)) return to === 'ulong' ? 'BigInt.asUintN(64, ' + code + ')' : 'BigInt.asIntN(64, ' + code + ')';
      if (FLOATS[from]) return to === 'ulong' ? '$.d2ul(' + code + ')' : '$.d2l(' + code + ')';
      return to === 'ulong' ? 'BigInt.asUintN(64, BigInt(' + code + '))' : 'BigInt(' + code + ')';
    }
    if (isL(from)) {
      if (FLOATS[to]) return (to === 'float' ? 'Math.fround(Number(' + code + '))' : 'Number(' + code + ')');
      var bits = { 'int': 'asIntN(32', 'uint': 'asUintN(32', 'short': 'asIntN(16', 'ushort': 'asUintN(16', 'char': 'asUintN(16', 'byte': 'asUintN(8', 'sbyte': 'asIntN(8' }[to];
      return 'Number(BigInt.' + bits + ', ' + code + '))';
    }
    if (to === 'float') return FLOATS[from] && from === 'float' ? code : 'Math.fround(' + code + ')';
    if (to === 'double' || to === 'decimal') return code;
    // vers un entier 32 bits ou moins
    if (FLOATS[from]) {
      var rg = T.RANGES[to];
      return '$.d2i(' + code + ', ' + rg[0] + ', ' + rg[1] + ')';
    }
    switch (to) {
      case 'int': return from === 'uint' ? '(' + code + ' | 0)' : code;
      case 'uint': return '(' + code + ' >>> 0)';
      case 'short': return (from === 'byte' || from === 'sbyte') ? code : '(' + code + ' << 16 >> 16)';
      case 'ushort': case 'char': return (from === 'byte' || from === 'char' || from === 'ushort') ? code : '(' + code + ' & 65535)';
      case 'byte': return '(' + code + ' & 255)';
      case 'sbyte': return '(' + code + ' << 24 >> 24)';
    }
    return code;
  };
  // texte d'une valeur (concaténation, interpolation)
  P.str = function (code, t, e) {
    var T = this.T;
    if (e && t === 'decimal' && e.bigConst) return q(e.bigConst);
    if (e && isL(t) && (e.bigConst || (e.kind === 'Literal' && e.big))) return q(e.bigConst || e.big);
    if (e && this.constOk(e) && t !== 'double' && t !== 'float' && t !== 'decimal') {
      return q(CS.fmt.toStr(t === 'char' && typeof e.constValue === 'string' ? e.constValue.charCodeAt(0) : (isL(t) ? BigInt(Math.trunc(e.constValue)) : e.constValue), t, 'invariant'));
    }
    switch (t) {
      case 'string': return '$.s(' + code + ')';
      case 'int': case 'short': case 'byte': case 'sbyte': case 'ushort': case 'uint': case 'long': case 'ulong': return '("" + ' + code + ')';
      case 'char': return 'String.fromCharCode(' + code + ')';
      case 'bool': return '(' + code + ' ? "True" : "False")';
      case 'double': return '$.fd(' + code + ')';
    }
    if (t === 'null') return '""';
    return '$.str(' + code + ', ' + q(t) + ')';
  };

  P.ex = function (e, asStmt, target) {
    if (!e) return 'undefined';
    if (this.constOk(e) && e.kind !== 'Assign') {
      var cv = e.constValue;
      if (e.type === 'char' && typeof cv === 'string') cv = cv.charCodeAt(0);
      if (e.kind === 'Literal' && e.big && isL(e.type)) return e.big + 'n';
      if (e.bigConst && isL(e.type)) return e.bigConst + 'n';
      return this.lit(cv, e.type);
    }
    var m = this['e_' + e.kind];
    if (!m) return '$.internalX(' + q('expression non prise en charge : ' + e.kind) + ')';
    return m.call(this, e, asStmt, target);
  };
  P.e_Missing = function () { return '$.internalX("expression manquante")'; };
  P.e_Unsupported = function (e) { return '$.internalX(' + q('fonctionnalité non prise en charge : ' + e.what) + ')'; };
  P.e_Paren = function (e) { return '(' + this.ex(e.expr) + ')'; };
  P.e_Literal = function (e) {
    switch (e.valueKind) {
      case 'null': return 'null';
      case 'string': return q(e.value);
      case 'char': return String(e.value.charCodeAt(0) || 0);
      case 'bool': return e.value ? 'true' : 'false';
      case 'long': case 'ulong': return (e.big || String(e.value)) + 'n';
    }
    return this.lit(e.value, e.type);
  };
  P.e_Default = function (e) { return this.defaultCode(e.type); };
  P.e_Name = function (e) {
    var s = e.sym;
    if (!s) {
      if (e.name === 'args') return 'args';
      return '$.internalX(' + q('nom non résolu : ' + e.name) + ')';
    }
    if (s.isArgs) return 'args';
    if (s.kind === 'function') return '$.internalX("groupe de méthodes")';
    if (s.kind === 'const' && s.constValue !== undefined) return this.lit(s.constValue, s.type);
    if (s.isRef) return s.jsName + '.v';
    return s.jsName;
  };
  P.e_Interpolated = function (e) {
    var self = this, parts = [];
    e.parts.forEach(function (p) {
      if (p.text !== undefined) { if (p.text) parts.push(q(p.text)); return; }
      var t = p.expr.type, code = self.ex(p.expr);
      var s;
      if (p.format !== null && p.format !== undefined) s = '$.fmtv(' + code + ', ' + q(t) + ', ' + q(p.format) + ')';
      else s = self.str(code, t, p.expr);
      if (p.align) s = '$.align(' + s + ', ' + self.cv(p.align, 'int') + ')';
      parts.push(s);
    });
    if (!parts.length) return '""';
    return '(' + (parts.length === 1 ? '"" + ' : '') + parts.join(' + ') + ')';
  };
  P.e_Tuple = function (e) {
    var T = this.T, self = this;
    var el = T.isTuple(e.type) ? T.tupleElems(e.type) : [];
    return '[' + e.elements.map(function (x, i) { return el[i] ? self.cv(x, el[i].type) : self.ex(x); }).join(', ') + ']';
  };
  P.e_Conditional = function (e, asStmt, target) {
    var t = target || e.type;
    return '(' + this.ex(e.cond) + ' ? ' + this.cv(e.then, t) + ' : ' + this.cv(e['else'], t) + ')';
  };
  P.e_Cast = function (e) {
    var to = e.type, from = e.expr.type;
    var inner = this.ex(e.expr);
    if (this.T.isTuple(to) && e.expr.kind === 'Tuple') return inner;
    return this.conv(inner, from, to);
  };
  P.e_Is = function (e) {
    var v = this.tmp(), T = this.T;
    var t = e.expr.type;
    var head = '(' + v + ' = ' + this.ex(e.expr) + ', ';
    if (e.typeRef && !e.pattern) return head + '$.isType(' + v + ', ' + q(t) + ', ' + q(e.isType) + '))';
    return head + this.pattern(e.pattern, v, t) + ')';
  };
  P.e_SwitchExpr = function (e, asStmt, target) {
    var v = this.tmp(), self = this, gt = e.expr.type, rt = target || e.type;
    var code = '(' + v + ' = ' + this.ex(e.expr) + ', ';
    var tail = '$.noMatch(' + v + ', ' + q(gt) + ')';
    var parts = e.arms.map(function (a) {
      var c = self.pattern(a.pattern, v, gt);
      if (a.when) c = '(' + c + ' && ' + self.ex(a.when) + ')';
      return c + ' ? ' + self.cv(a.result, rt) + ' : ';
    });
    return code + parts.join('') + tail + ')';
  };

  // ----- opérateurs -----
  P.arith = function (op, a, b, t) {
    if (t === 'int') {
      switch (op) {
        case '+': return '(' + a + ' + ' + b + ' | 0)';
        case '-': return '(' + a + ' - ' + b + ' | 0)';
        case '*': return 'Math.imul(' + a + ', ' + b + ')';
        case '/': return '$.idiv(' + a + ', ' + b + ')';
        case '%': return '$.imod(' + a + ', ' + b + ')';
        case '&': case '|': case '^': return '(' + a + ' ' + op + ' ' + b + ')';
        case '<<': return '(' + a + ' << ' + b + ')';
        case '>>': return '(' + a + ' >> ' + b + ')';
      }
    }
    if (t === 'uint') {
      switch (op) {
        case '+': return '((' + a + ' + ' + b + ') >>> 0)';
        case '-': return '((' + a + ' - ' + b + ') >>> 0)';
        case '*': return '(Math.imul(' + a + ', ' + b + ') >>> 0)';
        case '/': return '$.udiv(' + a + ', ' + b + ')';
        case '%': return '$.umod(' + a + ', ' + b + ')';
        case '&': case '|': case '^': return '((' + a + ' ' + op + ' ' + b + ') >>> 0)';
        case '<<': return '((' + a + ' << ' + b + ') >>> 0)';
        case '>>': return '(' + a + ' >>> ' + b + ')';
      }
    }
    if (t === 'long' || t === 'ulong') {
      var w = t === 'long' ? 'BigInt.asIntN(64, ' : 'BigInt.asUintN(64, ';
      switch (op) {
        case '+': case '-': case '*': case '&': case '|': case '^': return w + a + ' ' + op + ' ' + b + ')';
        case '/': return t === 'long' ? '$.ldiv(' + a + ', ' + b + ')' : '$.uldiv(' + a + ', ' + b + ')';
        case '%': return '$.lmod(' + a + ', ' + b + ')';
        case '<<': return w + a + ' << BigInt(' + b + ' & 63))';
        case '>>': return '(' + a + ' >> BigInt(' + b + ' & 63))';
      }
    }
    if (t === 'float') return 'Math.fround(' + a + ' ' + op + ' ' + b + ')';
    if (t === 'decimal' && (op === '/' || op === '%')) return (op === '/' ? '$.mdiv(' : '$.mmod(') + a + ', ' + b + ')';
    return '(' + a + ' ' + op + ' ' + b + ')';
  };
  P.e_Binary = function (e) {
    var T = this.T, op = e.op, lt = e.left.type, rt = e.right.type;
    if (op === '&&' || op === '||') return '(' + this.ex(e.left) + ' ' + op + ' ' + this.ex(e.right) + ')';
    if (op === '??') {
      var tn = this.tmp();
      return '((' + tn + ' = ' + this.ex(e.left) + ') !== null ? ' + this.conv(tn, T.isNullable(lt) && !T.isNullable(e.type) ? lt.slice(0, -1) : lt, e.type) + ' : ' + this.cv(e.right, e.type) + ')';
    }
    if (op === '+' && e.type === 'string') {
      return '(' + this.str(this.ex(e.left), lt, e.left) + ' + ' + this.str(this.ex(e.right), rt, e.right) + ')';
    }
    var ot = e.operandType;
    if (lt === 'DateTime' || lt === 'TimeSpan') {
      if (op === '-' && rt === 'DateTime') return '$.ts(' + this.ex(e.left) + '.ms - ' + this.ex(e.right) + '.ms)';
      if (op === '+' || op === '-') return '({ $t: ' + q(lt) + ', ms: ' + this.ex(e.left) + '.ms ' + op + ' ' + this.ex(e.right) + '.ms })';
      if (op === '==' || op === '!=') return '(' + (op === '!=' ? '!' : '') + '$.equals(' + this.ex(e.left) + ', ' + this.ex(e.right) + '))';
      return '(' + this.ex(e.left) + '.ms ' + op + ' ' + this.ex(e.right) + '.ms)';
    }
    if (ot && T.NUMERIC[ot] && !(op === '==' || op === '!=') || (ot && (op === '==' || op === '!='))) {
      var a = this.cv(e.left, T.isNullable(lt) ? ot + '?' : ot), b = this.cv(e.right, T.isNullable(rt) ? ot + '?' : ot);
      if (T.isNullable(lt) || T.isNullable(rt)) {
        if (op === '==' || op === '!=') return '(' + a + ' ' + op + '= ' + b + ')';
        var x = this.tmp(), y = this.tmp();
        var r = this.arith(op, x, y, ot);
        if (/^(<|>|<=|>=)$/.test(op)) return '((' + x + ' = ' + a + ') !== null && (' + y + ' = ' + b + ') !== null && ' + x + ' ' + op + ' ' + y + ')';
        return '((' + x + ' = ' + a + ') === null || (' + y + ' = ' + b + ') === null ? null : ' + r + ')';
      }
      switch (op) {
        case '==': return '(' + a + ' === ' + b + ')';
        case '!=': return '(' + a + ' !== ' + b + ')';
        case '<': case '>': case '<=': case '>=': return '(' + a + ' ' + op + ' ' + b + ')';
      }
      return this.arith(op, a, b, ot);
    }
    var l = this.ex(e.left), r2 = this.ex(e.right);
    if (op === '<<' || op === '>>') {
      var pt = e.type;
      return this.arith(op, this.conv(l, lt, pt), this.conv(r2, rt, 'int'), pt);
    }
    if (lt === 'bool' && rt === 'bool') {
      switch (op) {
        case '&': return '!!(' + l + ' & ' + r2 + ')';
        case '|': return '!!(' + l + ' | ' + r2 + ')';
        case '^': return '(' + l + ' !== ' + r2 + ')';
        case '==': return '(' + l + ' === ' + r2 + ')';
        case '!=': return '(' + l + ' !== ' + r2 + ')';
      }
    }
    if (T.isEnum(lt) && (op === '&' || op === '|' || op === '^')) return '(' + l + ' ' + op + ' ' + r2 + ')';
    if (T.isEnum(lt) && T.NUMERIC[rt]) return '(' + l + ' ' + op + ' ' + this.conv(r2, rt, 'int') + ')';
    if (op === '==' || op === '!=') {
      if (T.isTuple(lt) || lt === 'object' || rt === 'object') {
        if (T.isTuple(lt)) return '(' + (op === '!=' ? '!' : '') + '$.equals(' + l + ', ' + r2 + '))';
      }
      return '(' + l + ' ' + op + '= ' + r2 + ')';
    }
    if (op === '<' || op === '>' || op === '<=' || op === '>=') return '(' + l + ' ' + op + ' ' + r2 + ')';
    return '$.internalX(' + q('opérateur ' + op + ' sur ' + lt + ', ' + rt) + ')';
  };
  P.e_Unary = function (e, asStmt) {
    var T = this.T, op = e.op, t = e.type;
    if (op === '++' || op === '--') return this.incdec(e.operand, op, true, asStmt);
    var o = this.ex(e.operand), ot = e.operand.type;
    switch (op) {
      case '!': return '!' + o;
      case '+': return this.conv(o, ot, t);
      case '-':
        var c = this.conv(o, ot, T.underlying(t));
        if (T.isNullable(t)) { var tn = this.tmp(); return '((' + tn + ' = ' + c + ') === null ? null : ' + this.neg(tn, T.underlying(t)) + ')'; }
        return this.neg(c, t);
      case '~':
        var c2 = this.conv(o, ot, t);
        if (isL(t)) return (t === 'long' ? 'BigInt.asIntN(64, ~' : 'BigInt.asUintN(64, ~') + c2 + ')';
        if (t === 'uint') return '(~' + c2 + ' >>> 0)';
        return '(~' + c2 + ')';
    }
    return '$.internalX("unaire")';
  };
  P.neg = function (c, t) {
    if (t === 'int') return '(-' + c + ' | 0)';
    if (t === 'long') return 'BigInt.asIntN(64, -' + c + ')';
    if (t === 'float') return 'Math.fround(-' + c + ')';
    return '(-' + c + ')';
  };
  P.e_Postfix = function (e, asStmt) { return this.incdec(e.operand, e.op, false, asStmt); };
  P.incdec = function (target, op, prefix, asStmt) {
    var T = this.T, t = target.type;
    var lv = this.lvalue(target);
    var u = T.underlying(t);
    var one = isL(u) ? '1n' : '1';
    var sign = op === '++' ? '+' : '-';
    var self = this;
    function step(x) {
      var r;
      if (u === 'int') r = '(' + x + ' ' + sign + ' 1 | 0)';
      else if (isL(u)) r = (u === 'long' ? 'BigInt.asIntN(64, ' : 'BigInt.asUintN(64, ') + x + ' ' + sign + ' 1n)';
      else if (u === 'float') r = 'Math.fround(' + x + ' ' + sign + ' 1)';
      else if (FLOATS[u] || T.isEnum(u)) r = '(' + x + ' ' + sign + ' ' + one + ')';
      else r = self.conv('(' + x + ' ' + sign + ' 1)', 'int', u);
      if (T.isNullable(t)) return '(' + x + ' === null ? null : ' + r + ')';
      return r;
    }
    var parts = lv.setup.slice();
    if (prefix || asStmt) {
      parts.push(lv.set(step(lv.get)));
      return '(' + parts.join(', ') + ')';
    }
    var old = this.tmp();
    parts.push(old + ' = ' + lv.get, lv.set(step(old)), old);
    return '(' + parts.join(', ') + ')';
  };
  // lvalue : { setup: [codes], get: code, set: function(valueCode) }
  P.lvalue = function (e) {
    var T = this.T, self = this;
    while (e.kind === 'Paren') e = e.expr;
    if (e.kind === 'Name') {
      var s = e.sym;
      if (!s) return { setup: [], get: 'undefined', set: function (v) { return v; } };
      var n = s.isRef ? s.jsName + '.v' : s.jsName;
      return { setup: [], get: n, set: function (v) { return n + ' = ' + v; } };
    }
    if (e.kind === 'Index') {
      var ot = e.object.type, o = this.tmp();
      var setup = [o + ' = ' + this.ex(e.object)];
      var idx = e.indices.map(function (x) { var t = self.tmp(); setup.push(t + ' = ' + self.ex(x)); return t; });
      if (T.isList(ot)) return { setup: setup, get: '$.lg(' + o + ', ' + idx[0] + ')', set: function (v) { return '$.ls(' + o + ', ' + idx[0] + ', ' + v + ')'; } };
      if (idx.length === 1) return { setup: setup, get: '$.ag(' + o + ', ' + idx[0] + ')', set: function (v) { return '$.as(' + o + ', ' + idx[0] + ', ' + v + ')'; } };
      return { setup: setup, get: '$.agN(' + o + ', [' + idx.join(', ') + '])', set: function (v) { return '$.asN(' + o + ', [' + idx.join(', ') + '], ' + v + ')'; } };
    }
    if (e.kind === 'Member') {
      if (e.member && e.member.tupleIndex !== undefined) {
        var base = e.object; while (base.kind === 'Paren') base = base.expr;
        var o2;
        var setup2 = [];
        if (base.kind === 'Name' && base.sym) o2 = base.sym.isRef ? base.sym.jsName + '.v' : base.sym.jsName;
        else { o2 = this.tmp(); setup2.push(o2 + ' = ' + this.ex(e.object)); }
        var k = e.member.tupleIndex;
        return { setup: setup2, get: o2 + '[' + k + ']', set: function (v) { return o2 + '[' + k + '] = ' + v; } };
      }
      var id = e.member && e.member.builtin;
      if (e.member && e.member.isStatic) {
        return { setup: [], get: '$B.get(' + q(id) + ')', set: function (v) { return '$B.set(' + q(id) + ', ' + v + ')'; } };
      }
      var o3 = this.tmp();
      return { setup: [o3 + ' = ' + this.ex(e.object)], get: '$B.iget(' + q(id) + ', ' + o3 + ')', set: function (v) { return '$B.iset(' + q(id) + ', ' + o3 + ', ' + v + ')'; } };
    }
    return { setup: [], get: this.ex(e), set: function (v) { return '$.internalX("affectation impossible")'; } };
  };
  P.e_Assign = function (e, asStmt) {
    var T = this.T, self = this;
    var tgt = e.target; while (tgt.kind === 'Paren') tgt = tgt.expr;
    var tt = tgt.type;
    if (tt === '#discard' || (tgt.kind === 'Name' && tgt.name === '_' && !tgt.sym)) return '(' + this.ex(e.value) + ')';
    var lv = this.lvalue(tgt);
    var parts = lv.setup.slice();
    var val;
    if (e.op === '=') {
      val = this.initValue(e.value, tt);
    } else if (e.op === '??=') {
      var tn = this.tmp();
      parts.push(tn + ' = ' + lv.get);
      val = '(' + tn + ' !== null ? ' + tn + ' : ' + this.cv(e.value, T.underlying(tt)) + ')';
    } else {
      var op = e.op.slice(0, -1);
      var ot = e.opType || tt;
      if (ot === 'string') val = '(' + this.str(lv.get, tt) + ' + ' + this.str(this.ex(e.value), e.value.type, e.value) + ')';
      else if (tt === 'bool') {
        var bv = this.ex(e.value);
        val = op === '&' ? '!!(' + lv.get + ' & ' + bv + ')' : op === '|' ? '!!(' + lv.get + ' | ' + bv + ')' : '(' + lv.get + ' !== ' + bv + ')';
      } else if (T.isEnum(tt)) val = '(' + lv.get + ' ' + op + ' ' + this.conv(this.ex(e.value), e.value.type, 'int') + ')';
      else {
        var pt = T.underlying(ot);
        var a = this.conv(lv.get, tt, pt);
        var b = (op === '<<' || op === '>>') ? this.cv(e.value, 'int') : this.cv(e.value, pt);
        val = this.conv(this.arith(op, a, b, pt), pt, tt);
      }
    }
    parts.push(lv.set(val));
    return '(' + parts.join(', ') + ')';
  };

  P.e_Index = function (e) {
    var T = this.T, ot = e.object.type, o = this.ex(e.object), self = this;
    var idx = e.indices.map(function (x) { return self.ex(x); });
    if (ot === 'string') return '$.sc(' + o + ', ' + idx[0] + ')';
    if (T.isList(ot)) return '$.lg(' + o + ', ' + idx[0] + ')';
    if (idx.length === 1) return '$.ag(' + o + ', ' + idx[0] + ')';
    return '$.agN(' + o + ', [' + idx.join(', ') + '])';
  };

  P.e_Member = function (e) {
    var id = e.member && e.member.builtin;
    if (!id) return '$.internalX(' + q('membre ' + e.name) + ')';
    if (e.member.tupleIndex !== undefined) return '$.nnT(' + this.ex(e.object) + ')[' + e.member.tupleIndex + ']';
    if (e.member.isStatic) {
      var inl = STATIC_GET[id];
      if (inl) return inl;
      return '$B.get(' + q(id) + ')';
    }
    var o = this.ex(e.object), ot = e.object.type;
    var g = INST_GET[id];
    if (g) return g(o, ot, this);
    return '$B.iget(' + q(id) + ', ' + o + ', ' + q(ot) + ')';
  };

  // ----- appels -----
  // arguments convertis, rangés selon les paramètres de la signature
  P.argList = function (e, sig, expanded, localDecl) {
    var self = this, T = this.T;
    var params = sig.params, n = params.length, byParam = new Array(n);
    var extra = [];
    e.args.forEach(function (a, i) {
      var pi = sig.map ? sig.map[i] : i;
      if (pi === undefined) pi = i;
      var pt = sig.conv[i];
      var item = { a: a, pt: pt };
      if (expanded && pi === n - 1) extra.push(item);
      else byParam[pi] = item;
    });
    var out = [];
    for (var k = 0; k < n; k++) {
      var p = params[k];
      if (expanded && k === n - 1) {
        var elemT = T.elemOf(p.type);
        out.push({ code: 'new $.Arr(' + q(elemT) + ', [' + extra.map(function (it) { return self.cv(it.a.expr, elemT); }).join(', ') + '], [' + extra.length + '])', type: p.type, items: extra.map(function (it) { return { code: self.cv(it.a.expr, elemT), type: it.a.expr.type, expr: it.a.expr }; }), expanded: true });
        continue;
      }
      var it = byParam[k];
      if (!it) {
        // paramètre optionnel absent
        if (p.mod === 'params') { out.push({ code: 'new $.Arr(' + q(T.elemOf(p.type)) + ', [], [0])', type: p.type, missing: true, expanded: true, items: [] }); continue; }
        if (localDecl) { var dv = localDecl.params[k].defaultValue; out.push({ code: dv ? self.cv(dv, p.type) : self.defaultCode(p.type), type: p.type, missing: true }); }
        else out.push({ code: p.def !== undefined ? self.sigDefault(p) : 'undefined', type: p.type, missing: true });
        continue;
      }
      if (it.a.modifier === 'out' || it.a.modifier === 'ref') { out.push({ ref: true, a: it.a, type: p.type }); continue; }
      out.push({ code: self.cv(it.a.expr, it.pt || p.type), type: it.pt || p.type, srcType: it.a.expr.type, expr: it.a.expr });
    }
    return out;
  };
  P.sigDefault = function (p) {
    if (p.type === 'StringSplitOptions') return '0';
    if (p.def === 'None') return '0';
    return p.def;
  };
  // affectation d'un résultat out/ref
  P.assignOut = function (a, valueCode, ptype) {
    if (a.outDecl) {
      if (!a.outDecl.sym || a.outDecl.name === '_') return valueCode;
      return a.outDecl.sym.jsName + ' = ' + this.conv(valueCode, ptype, a.outDecl.sym.type);
    }
    if (a.discard || !a.expr || a.expr.type === '#discard') return valueCode;
    var lv = this.lvalue(a.expr);
    return lv.setup.concat([lv.set(this.conv(valueCode, ptype, a.expr.type))]).join(', ');
  };
  P.e_Call = function (e, asStmt) {
    var self = this;
    if (!e.target) return '$.internalX("appel non résolu")';
    var sig = e.sig;
    if (e.target.kind === 'function') {
      var f = e.target.decl;
      var args = this.argList(e, sig, e.expanded, f);
      var pre = [], post = [], codes = [];
      args.forEach(function (ar, i) {
        if (ar.ref) {
          var bx = self.tmp();
          var init = ar.a.modifier === 'ref' ? self.ex(ar.a.expr) : (ar.a.outDecl ? self.defaultCode(ar.type) : self.defaultCode(ar.type));
          pre.push(bx + ' = { v: ' + init + ' }');
          codes.push(bx);
          post.push(self.assignOut(ar.a, bx + '.v', ar.type));
        } else codes.push(ar.code);
      });
      var call = '(yield* ' + f.sym.jsName + '(' + codes.join(', ') + '))';
      if (!pre.length) return call;
      var r = this.tmp();
      return '(' + pre.join(', ') + ', ' + r + ' = ' + call + ', ' + post.join(', ') + ', ' + r + ')';
    }
    // intégré
    var name = e.target.name;
    var callee = e.callee;
    var recv = null, recvType = null;
    if (!e.target.isStatic && callee.kind === 'Member') { recv = this.ex(callee.object); recvType = callee.object.type; }
    var args2 = this.argList(e, sig, e.expanded, null);
    var em = CALLS[name];
    var ctx = { g: this, e: e, recv: recv, recvType: recvType, args: args2, sig: sig, ret: e.retType, elem: callee.group ? callee.group.elem : null };
    if (em) {
      var res = em(ctx);
      if (res !== undefined) return res;
    }
    // générique : $B.call(id, recv, args…)
    var outs = args2.filter(function (a) { return a.ref; });
    var plain = args2.filter(function (a) { return !a.ref; }).map(function (a) { return a.code; });
    var callCode = '$B.call(' + q(name) + ', ' + (recv === null ? 'null' : recv) + ', ' + q(recvType) + ', [' + plain.join(', ') + '], ' + q(sig.index) + ')';
    if (!outs.length) return callCode;
    var t = this.tmp();
    return '(' + t + ' = ' + callCode + ', ' + outs.map(function (o, i) { return self.assignOut(o.a, t + '[' + (i + 1) + ']', o.type); }).join(', ') + ', ' + t + '[0])';
  };

  P.e_New = function (e) {
    var T = this.T, t = e.type, self = this;
    if (T.isError(t)) return '$.internalX("new")';
    var args = e.sig ? this.argList(e, e.sig, false, null) : [];
    var codes = args.map(function (a) { return a.code; });
    var idx = e.sig ? e.sig.index : 0;
    if (T.isList(t)) {
      var el = T.genArg(t);
      var base;
      if (idx === 2) base = '$.listFrom(' + q(el) + ', ' + codes[0] + ')';
      else base = 'new $.List(' + q(el) + ', [])';
      if (e.init && e.init.length) return '$.listInit(' + base + ', [' + e.init.map(function (x) { return self.cv(x, el); }).join(', ') + '])';
      return base;
    }
    if (t === 'Random') return '$.newRandom(' + (codes[0] || '') + ')';
    if (t === 'string') return '$B.newString(' + idx + ', [' + codes.join(', ') + '])';
    if (t === 'Stopwatch') return '$B.newStopwatch()';
    if (T.isException(t)) return '$.newEx(' + q(t) + ', ' + (codes[0] !== undefined ? codes[0] : 'undefined') + ')';
    if (t === 'DateTime') return idx === 0 ? '$.defaultOf("DateTime")' : '$.dateFrom(' + codes.join(', ') + ')';
    if (t === 'TimeSpan') return idx === 0 ? '$.ts(0)' : idx === 1 ? '$.ts(((' + codes[0] + ') * 3600 + (' + codes[1] + ') * 60 + (' + codes[2] + ')) * 1000)' : '$.ts((((' + codes[0] + ') * 24 + (' + codes[1] + ')) * 3600 + (' + codes[2] + ') * 60 + (' + codes[3] + ')) * 1000)';
    if (t === 'CultureInfo') return '$B.culture(' + codes[0] + ')';
    if (t === 'ConsoleKeyInfo') return idx === 0 ? '$.defaultOf("ConsoleKeyInfo")' : '({ $t: "ConsoleKeyInfo", keyChar: ' + codes[0] + ', key: ' + codes[1] + ' })';
    if (t === 'object') return '({ $t: "object" })';
    return this.defaultCode(t);
  };
  P.e_NewArray = function (e) {
    var T = this.T, self = this;
    var at = e.type;
    if (T.isError(at)) return '$.internalX("tableau")';
    if (e.init) return this.arrayInit(e.init, at);
    var et = T.elemOf(at);
    return '$.newArr(' + q(et) + ', [' + e.sizes.map(function (s) { return s ? self.cv(s, T.isImplicit(s.type, 'int') ? 'int' : 'long') : '0'; }).join(', ') + '])';
  };
  P.arrayInit = function (init, at) {
    var T = this.T, self = this;
    var rank = T.rankOf(at), et = T.elemOf(at);
    function nested(node, depth) {
      if (depth === 1) return '[' + node.elements.map(function (x) { return x.kind === 'ArrayInit' ? self.arrayInit(x, et) : self.cv(x, et); }).join(', ') + ']';
      return '[' + node.elements.map(function (x) { return nested(x, depth - 1); }).join(', ') + ']';
    }
    return '$.arrInit(' + q(et) + ', ' + rank + ', ' + nested(init, rank) + ')';
  };
  P.e_ArrayInit = function (e) { return this.arrayInit(e, e.type); };
  P.collection = function (e, to) {
    var T = this.T, self = this;
    var t = (T.isArray(to) || T.isList(to)) ? to : (T.isSeq(to) ? 'List<' + T.genArg(to) + '>' : e.type);
    var el = T.isArray(t) ? T.elemOf(t) : T.genArg(t);
    var items = '[' + e.elements.map(function (x) { return self.cv(x, el); }).join(', ') + ']';
    if (T.isList(t)) return 'new $.List(' + q(el) + ', ' + items + ')';
    return '$.arrInit(' + q(el) + ', 1, ' + items + ')';
  };
  P.e_Collection = function (e) { return this.collection(e, e.type); };
  P.e_DeclExpr = function () { return '$.internalX("déclaration")'; };

  // ======================================================================
  //  Membres intégrés : accès rapides générés en ligne
  // ======================================================================
  var STATIC_GET = {
    'Random.Shared': '$.sharedRandom()',
    'DateTime.Now': '$.now()', 'DateTime.Today': '$.today()',
    'Environment.NewLine': '"\\n"',
    'string.Empty': '""'
  };
  var INST_GET = {
    'string.Length': function (o) { return '$.nn(' + o + ').length'; },
    'Array.Length': function (o) { return '$.nn(' + o + ').data.length'; },
    'List.Count': function (o) { return '$.nn(' + o + ').items.length'; },
    'ConsoleKeyInfo.Key': function (o) { return '(' + o + ').key'; },
    'ConsoleKeyInfo.KeyChar': function (o) { return '(' + o + ').keyChar'; },
    'Exception.Message': function (o) { return '$.nn(' + o + ').message'; }
  };

  // émetteurs d'appels intégrés (retournent du code JS, ou undefined pour l'appel générique)
  function A(c, i) { return c.args[i] ? c.args[i].code : 'undefined'; }
  function AT(c, i) { return c.args[i] ? (c.args[i].srcType || c.args[i].type) : null; }
  var CALLS = {
    'Console.WriteLine': function (c) { return writeCall(c, true); },
    'Console.Write': function (c) { return writeCall(c, false); },
    'Console.ReadLine': function () { return '(yield $.readLine())'; },
    'Console.ReadKey': function (c) { return '(yield $.readKey(' + (c.args.length ? A(c, 0) : 'false') + '))'; },
    'Console.Read': function () { return '(yield $.readChar())'; },
    'Thread.Sleep': function (c) { return '(yield $.sleep(' + (c.sig.params[0].type === 'TimeSpan' ? A(c, 0) + '.ms' : A(c, 0)) + '))'; },
    'Task.Wait': function (c) { return '(yield $.sleep(' + c.recv + '.ms))'; },
    'Environment.Exit': function (c) { return '$.exit(' + A(c, 0) + ')'; },
    'string.ToString': function (c) { return '$.nn(' + c.recv + ')'; },
    'string.ToUpper': function (c) { return '$.upper($.nn(' + c.recv + '))'; },
    'string.ToLower': function (c) { return '$.lower($.nn(' + c.recv + '))'; },
    'string.ToUpperInvariant': function (c) { return '$.upper($.nn(' + c.recv + '))'; },
    'string.ToLowerInvariant': function (c) { return '$.lower($.nn(' + c.recv + '))'; },
    'string.Substring': function (c) { return '$.substring(' + c.recv + ', ' + A(c, 0) + (c.args.length > 1 ? ', ' + A(c, 1) : '') + ')'; },
    'string.Contains': function (c) { return '$.contains(' + c.recv + ', ' + strArg(c, 0) + (c.args[1] ? ', ' + A(c, 1) : '') + ')'; },
    'string.StartsWith': function (c) { return '$.startsWith(' + c.recv + ', ' + strArg(c, 0) + (c.args[1] ? ', ' + A(c, 1) : '') + ')'; },
    'string.EndsWith': function (c) { return '$.endsWith(' + c.recv + ', ' + strArg(c, 0) + (c.args[1] ? ', ' + A(c, 1) : '') + ')'; },
    'string.IndexOf': function (c) {
      var p = c.sig.params;
      var start = p[1] && p[1].type === 'int' ? A(c, 1) : 'undefined';
      var cmp = p[1] && p[1].type === 'StringComparison' ? A(c, 1) : 'undefined';
      return '$.indexOf(' + c.recv + ', ' + strArg(c, 0) + ', ' + start + ', ' + cmp + ')';
    },
    'string.LastIndexOf': function (c) { return '$.nn(' + c.recv + ').lastIndexOf(' + strArg(c, 0) + (c.args[1] ? ', ' + A(c, 1) : '') + ')'; },
    'string.Replace': function (c) { return '$.replace(' + c.recv + ', ' + strArg(c, 0) + ', ' + strArg(c, 1) + ')'; },
    'string.Trim': function (c) { return '$.trim(' + c.recv + ', ' + trimArg(c) + ', true, true)'; },
    'string.TrimStart': function (c) { return '$.trim(' + c.recv + ', ' + trimArg(c) + ', true, false)'; },
    'string.TrimEnd': function (c) { return '$.trim(' + c.recv + ', ' + trimArg(c) + ', false, true)'; },
    'string.PadLeft': function (c) { return '$.pad(' + c.recv + ', ' + A(c, 0) + ', ' + (c.args[1] ? 'String.fromCharCode(' + A(c, 1) + ')' : '" "') + ', true)'; },
    'string.PadRight': function (c) { return '$.pad(' + c.recv + ', ' + A(c, 0) + ', ' + (c.args[1] ? 'String.fromCharCode(' + A(c, 1) + ')' : '" "') + ', false)'; },
    'string.Insert': function (c) { return '$.insert(' + c.recv + ', ' + A(c, 0) + ', ' + A(c, 1) + ')'; },
    'string.Remove': function (c) { return '$.remove(' + c.recv + ', ' + A(c, 0) + (c.args[1] ? ', ' + A(c, 1) : '') + ')'; },
    'string.Split': function (c) {
      var p = c.sig.params, a0 = c.args[0];
      var seps;
      if (!a0 || a0.missing) seps = '[]';
      else if (p[0].type === 'char') seps = '[String.fromCharCode(' + a0.code + ')]';
      else if (p[0].type === 'string') seps = '[' + a0.code + ']';
      else if (p[0].type === 'char[]') seps = '$.charsToStrs(' + a0.code + ')';
      else seps = '$.nn(' + a0.code + ').data';
      var opt = 'undefined', cnt = 'undefined';
      p.forEach(function (pp, i) { if (pp.type === 'StringSplitOptions') opt = A(c, i); if (pp.type === 'int') cnt = A(c, i); });
      return '$.split(' + c.recv + ', ' + seps + ', ' + opt + ', ' + cnt + ')';
    },
    'string.ToCharArray': function (c) { return '$.toCharArray(' + c.recv + (c.args.length ? ', ' + A(c, 0) + ', ' + A(c, 1) : '') + ')'; },
    'string.Equals': function (c) { if (c.recv === null) return '$.strEquals(' + A(c, 0) + ', ' + A(c, 1) + (c.args[2] ? ', ' + A(c, 2) : '') + ')'; return '$.strEquals($.nn(' + c.recv + '), ' + (c.sig.params[0].type === 'object' ? '$.unboxAny(' + A(c, 0) + ')' : A(c, 0)) + (c.args[1] ? ', ' + A(c, 1) : '') + ')'; },
    'string.CompareTo': function (c) { return '$.cmpStr($.nn(' + c.recv + '), ' + A(c, 0) + ')'; },
    'string.Join': function (c) {
      var p0 = c.args[0], sep = c.sig.params[0].type === 'char' ? 'String.fromCharCode(' + p0.code + ')' : '$.s(' + p0.code + ')';
      var a1 = c.args[1];
      if (a1.expanded) return '[' + a1.items.map(function (it) { return c.g.str(it.code, c.sig.params[1].type === 'string[]' ? 'string' : 'object'); }).join(', ') + '].join(' + sep + ')';
      var srcT = a1.srcType || a1.type, CT = CS.types;
      var el = CT.isArray(srcT) ? CT.elemOf(srcT) : (CT.isList(srcT) || CT.isSeq(srcT)) ? CT.genArg(srcT) : srcT === 'string' ? 'char' : 'object';
      return '$.join(' + sep + ', ' + a1.code + ', ' + q(el) + ')';
    },
    'string.Format': function (c) {
      var p = c.sig.params, off = p[0].type === 'IFormatProvider' ? 1 : 0;
      return '$.format(' + A(c, off) + ', ' + boxedArgs(c, off + 1) + (off ? ', ' + A(c, 0) : '') + ')';
    },
    'string.Concat': function (c) {
      var a = c.args;
      if (a.length === 1 && a[0].expanded) return '[' + a[0].items.map(function (it) { return c.g.str(it.code, it.type === 'string' ? 'string' : 'object'); }).join(', ') + '].join("")';
      if (a.length === 1 && c.sig.params[0].type.indexOf('IEnumerable') === 0) return '$.join("", ' + a[0].code + ', ' + q(c.elemT || 'object') + ')';
      return '(' + a.map(function (x) { return c.g.str(x.code, x.type); }).join(' + ') + ')';
    },
    'string.IsNullOrEmpty': function (c) { return '((' + c.g.tmp1(c, A(c, 0)) + ') === null || ' + c.t1 + ' === "")'; },
    'string.IsNullOrWhiteSpace': function (c) { return '$.isBlank(' + A(c, 0) + ')'; },
    'string.Compare': function (c) { return '$.compareStr(' + A(c, 0) + ', ' + A(c, 1) + (c.args[2] ? ', ' + A(c, 2) + ', ' + q(c.sig.params[2].type) : '') + ')'; },
    'string.Count': function (c) { return '$.nn(' + c.recv + ').length'; },
    'Array.Resize': function (c) {
      var r = c.g.tmp(), ar = c.args[0];
      var cur = ar.a.expr ? c.g.ex(ar.a.expr) : 'null';
      return '(' + r + ' = $.resize(' + cur + ', ' + A(c, 1) + ', ' + q(ar.type.replace(/\[\]$/, '')) + '), ' + c.g.assignOut(ar.a, r, ar.type) + ', undefined)';
    },
    'Array.GetLength': function (c) { return '$.getLength(' + c.recv + ', ' + A(c, 0) + ')'; },
    'List.Add': function (c) { return '$.lAdd(' + c.recv + ', ' + A(c, 0) + ')'; },
    'List.Insert': function (c) { return '$.lInsert(' + c.recv + ', ' + A(c, 0) + ', ' + A(c, 1) + ')'; },
    'List.RemoveAt': function (c) { return '$.lRemoveAt(' + c.recv + ', ' + A(c, 0) + ')'; },
    'List.Remove': function (c) { return '$.lRemove(' + c.recv + ', ' + A(c, 0) + ')'; },
    'List.Clear': function (c) { return '$.lClear(' + c.recv + ')'; },
    'List.Contains': function (c) { return '($.lIndexOf($.nn(' + c.recv + ').items, ' + A(c, 0) + ') >= 0)'; },
    'List.IndexOf': function (c) { return '$.lIndexOf($.nn(' + c.recv + ').items, ' + A(c, 0) + (c.args[1] ? ', ' + A(c, 1) : '') + ')'; },
    'Math.Abs': function (c) { return isL(c.ret) || c.ret === 'int' ? '$.mathAbs(' + A(c, 0) + ', ' + q(c.ret) + ')' : 'Math.abs(' + A(c, 0) + ')'; },
    'Math.Max': function (c) { return isL(c.ret) ? '$.bmax(' + A(c, 0) + ', ' + A(c, 1) + ')' : 'Math.max(' + A(c, 0) + ', ' + A(c, 1) + ')'; },
    'Math.Min': function (c) { return isL(c.ret) ? '$.bmin(' + A(c, 0) + ', ' + A(c, 1) + ')' : 'Math.min(' + A(c, 0) + ', ' + A(c, 1) + ')'; },
    'Math.Pow': function (c) { return '$.pow(' + A(c, 0) + ', ' + A(c, 1) + ')'; },
    'Math.Sqrt': function (c) { return 'Math.sqrt(' + A(c, 0) + ')'; },
    'Math.Floor': function (c) { return 'Math.floor(' + A(c, 0) + ')'; },
    'Math.Ceiling': function (c) { return 'Math.ceil(' + A(c, 0) + ')'; },
    'Math.Truncate': function (c) { return 'Math.trunc(' + A(c, 0) + ')'; },
    'Math.Round': function (c) {
      var p = c.sig.params, digits = '0', mode = '0';
      p.forEach(function (pp, i) { if (i > 0 && pp.type === 'int') digits = A(c, i); if (pp.type === 'MidpointRounding') mode = A(c, i); });
      return '$.round(' + A(c, 0) + ', ' + digits + ', ' + mode + ')';
    },
    'Random.Next': function (c) {
      var n = c.args.length;
      return n === 0 ? '$.nn(' + c.recv + ').next0()' : n === 1 ? '$.nn(' + c.recv + ').next1(' + A(c, 0) + ')' : '$.nn(' + c.recv + ').next2(' + A(c, 0) + ', ' + A(c, 1) + ')';
    },
    'Random.NextDouble': function (c) { return '$.nn(' + c.recv + ').sample()'; },
    'char.IsDigit': function (c) { return charTest(c, 'isDigit'); },
    'char.IsLetter': function (c) { return charTest(c, 'isLetter'); },
    'char.IsLetterOrDigit': function (c) { return charTest(c, 'isLetterOrDigit'); },
    'char.IsUpper': function (c) { return charTest(c, 'isUpper'); },
    'char.IsLower': function (c) { return charTest(c, 'isLower'); },
    'char.IsWhiteSpace': function (c) { return charTest(c, 'isWhiteSpace'); },
    'char.IsPunctuation': function (c) { return charTest(c, 'isPunctuation'); },
    'char.ToUpper': function (c) { return '$.cUpper(' + A(c, 0) + ')'; },
    'char.ToLower': function (c) { return '$.cLower(' + A(c, 0) + ')'; },
    'char.ToUpperInvariant': function (c) { return '$.cUpper(' + A(c, 0) + ')'; },
    'char.ToLowerInvariant': function (c) { return '$.cLower(' + A(c, 0) + ')'; }
  };
  // Parse / TryParse des types numériques
  ['int', 'long', 'short', 'byte', 'sbyte', 'ushort', 'uint', 'ulong', 'double', 'float', 'decimal'].forEach(function (t) {
    CALLS[t + '.Parse'] = function (c) { return '$.parseNum(' + A(c, 0) + ', ' + q(t) + (c.args[1] ? ', ' + A(c, 1) : '') + ')'; };
    CALLS[t + '.TryParse'] = function (c) {
      var r = c.g.tmp(), outArg = c.args[c.args.length - 1];
      var cul = c.args.length === 3 ? ', ' + A(c, 1) : '';
      return '(' + r + ' = $.tryParseNum(' + A(c, 0) + ', ' + q(t) + cul + '), ' + c.g.assignOut(outArg.a, r + '[1]', t) + ', ' + r + '[0])';
    };
  });
  CALLS['bool.Parse'] = function (c) { return '$.parseBool(' + A(c, 0) + ')'; };
  CALLS['char.Parse'] = function (c) { return '$.parseChar(' + A(c, 0) + ')'; };
  Gen.prototype.tmp1 = function (c, code) { c.t1 = this.tmp(); return c.t1 + ' = ' + code; };
  function strArg(c, i) {
    var a = c.args[i];
    if (!a) return 'undefined';
    var pt = c.sig.params[i] ? c.sig.params[i].type : 'string';
    return pt === 'char' ? 'String.fromCharCode(' + a.code + ')' : a.code;
  }
  function trimArg(c) {
    if (!c.args.length) return 'null';
    var a = c.args[0];
    if (a.expanded) return '[' + a.items.map(function (it) { return 'String.fromCharCode(' + it.code + ')'; }).join(', ') + ']';
    if (c.sig.params[0].type === 'char') return '[String.fromCharCode(' + a.code + ')]';
    return '$.charsToStrs(' + a.code + ')';
  }
  function charTest(c, fn) {
    if (c.args.length === 2) return '$.' + fn + '($.sc(' + A(c, 0) + ', ' + A(c, 1) + '))';
    return '$.' + fn + '(' + A(c, 0) + ')';
  }
  function boxedArgs(c, from) {
    var out = [];
    for (var i = from; i < c.args.length; i++) {
      var a = c.args[i];
      if (a.expanded) {
        if (a.items.length === 1 && CS.types.isArray(a.items[0].type) && false) out.push('...' + a.items[0].code);
        a.items.forEach(function (it) { out.push(it.code); });
      } else if (CS.types.isArray(a.type) && c.sig.params[i] && c.sig.params[i].mod === 'params') {
        return '$.nn(' + a.code + ').data';
      } else out.push(a.code);
    }
    return '[' + out.join(', ') + ']';
  }
  function writeCall(c, nl) {
    var p = c.sig.params, args = c.args;
    var end = nl ? ' + "\\n"' : '';
    if (!p.length) return '$.write("\\n")';
    if (p[0].type === 'string' && p.length > 1) return '$.write($.format(' + A(c, 0) + ', ' + boxedArgs(c, 1) + ')' + end + ')';
    if (p[0].type === 'char[]') {
      if (p.length === 3) return '$.write($.charsStr(' + A(c, 0) + ').substr(' + A(c, 1) + ', ' + A(c, 2) + ')' + end + ')';
      return '$.write($.charsStr(' + A(c, 0) + ')' + end + ')';
    }
    var a = args[0], t = a.srcType || a.type;
    if (p[0].type === 'object') return '$.write(' + c.g.str(a.expr ? c.g.ex(a.expr) : a.code, t, a.expr) + end + ')';
    return '$.write(' + c.g.str(a.code, p[0].type, null) + end + ')';
  }

  // ======================================================================
  //  Support d'exécution ($) et membres intégrés génériques ($B)
  // ======================================================================
  function makeEnv(io, options, R) {
    var T = CS.types, F = CS.fmt;
    var cul = F.culture(options.culture === 'invariant' ? 'invariant' : 'fr-CH');
    R.culture = cul;
    R.seed = options.seed;
    R.shared = null; R.seedCount = 0;
    var $ = Object.create(R);
    $.steps = 0; $.budget = 20000; $.depth = 0; $.maxDepth = options.maxDepth || 1800;
    $.stepping = typeof options.onStep === 'function';
    $.callStack = ['Programme'];
    $.pos = null;
    $.culture = cul;
    var fg = null, bg = null;
    $.EXIT = { exit: true };
    $.write = function (s) { io.write(s, fg, bg); };
    $.fd = function (x) { return F.formatDouble(x, cul, false); };
    $.str = function (v, t) { return F.toStr(v, t, cul); };
    $.fmtv = function (v, t, f) { return R.fmtv(v, t, f, cul); };
    $.align = F.align;
    $.format = function (fmt, args, provider) {
      if (fmt === null) throw R.ex('ArgumentNullException', 'Value cannot be null. (Parameter \'format\')');
      var c = provider ? F.culture(provider) : cul;
      return F.composite(fmt, args, c, function (v, f, c2) { return R.fmtv(v, 'object', f, c2); });
    };
    $.join = function (sep, coll, et) {
      var items = R.seq(coll);
      return items.map(function (x) { return x === null ? '' : F.toStr(x, et, cul); }).join(sep);
    };
    $.charsStr = function (a) { return a === null ? '' : a.data.map(function (c) { return String.fromCharCode(c); }).join(''); };
    $.charsToStrs = function (a) { return a === null ? [] : a.data.map(function (c) { return String.fromCharCode(c); }); };
    $.toCharArray = function (s, i, n) {
      R.nn(s);
      if (i !== undefined) s = R.substring(s, i, n);
      var d = []; for (var k = 0; k < s.length; k++) d.push(s.charCodeAt(k));
      return new R.Arr('char', d, [d.length]);
    };
    $.isBlank = function (s) { if (s === null) return true; for (var i = 0; i < s.length; i++) if (R.WS.indexOf(s[i]) < 0) return false; return true; };
    $.compareStr = function (a, b, c, ct) {
      if (ct === 'bool' && c) { a = a === null ? null : R.upper(a); b = b === null ? null : R.upper(b); }
      if (ct === 'StringComparison') { if (c === 4) return a === b ? 0 : (a < b ? -1 : 1); if (c === 5) { a = R.upper(a); b = R.upper(b); return a === b ? 0 : (a < b ? -1 : 1); } if (c === 1 || c === 3) { a = R.upper(a); b = R.upper(b); } }
      return R.cmpStr(a, b);
    };
    $.getLength = function (a, d) { R.nn(a); if (d < 0 || d >= a.dims.length) throw R.ex('IndexOutOfRangeException', R.MSG.idx); return a.dims[d]; };
    $.resize = function (a, n, et) {
      if (n < 0) throw R.ex('ArgumentOutOfRangeException', 'Non-negative number required. (Parameter \'newSize\')');
      var res = R.newArr(a ? a.elemType : et, [n]);
      if (a) for (var i = 0; i < Math.min(n, a.data.length); i++) res.data[i] = a.data[i];
      return res;
    };
    $.lClear = function (l) { R.nn(l).items.length = 0; l.ver++; };
    $.listInit = function (l, items) { items.forEach(function (x) { l.items.push(x); }); return l; };
    $.bmax = function (a, b) { return a > b ? a : b; };
    $.bmin = function (a, b) { return a < b ? a : b; };
    $.pow = function (a, b) { if (a === 1 || (b !== b && a === 1)) return 1; return Math.pow(a, b); };
    $.nnT = function (t) { if (t === null || t === undefined) throw R.nre(); return t; };
    $.hasValue = function (v) { if (v === null) throw R.ex('InvalidOperationException', 'Nullable object must have a value.'); return v; };
    $.unboxAny = function (v) { return v instanceof R.Box ? v.v : v; };
    $.isType = function (v, st, t) {
      if (v === null || v === undefined) return false;
      var rt = v instanceof R.Box ? v.$box : (st === 'object' ? R.runtimeType(v) : T.underlying(st));
      if (t === 'object') return true;
      return T.same(rt, t) || (T.isException(rt) && T.isException(t) && T.isExceptionSubclass(rt, t));
    };
    $.noMatch = function (v, t) { throw R.ex('System.Runtime.CompilerServices.SwitchExpressionException', 'Non-exhaustive switch expression failed to match its input.\nUnmatched value was ' + F.toStr(v, t, cul) + '.'); };
    $.today = function () { var n = R.now(); n.ms = Math.floor(n.ms / 86400000) * 86400000; return n; };
    var reL = /^\p{L}$/u, reN = /^\p{Nd}$/u, reLu = /^\p{Lu}$/u, reLl = /^\p{Ll}$/u, reP = /^\p{P}$/u;
    $.isDigit = function (c) { return reN.test(String.fromCharCode(c)); };
    $.isLetter = function (c) { return reL.test(String.fromCharCode(c)); };
    $.isLetterOrDigit = function (c) { var s = String.fromCharCode(c); return reL.test(s) || reN.test(s); };
    $.isUpper = function (c) { return reLu.test(String.fromCharCode(c)); };
    $.isLower = function (c) { return reLl.test(String.fromCharCode(c)); };
    $.isWhiteSpace = function (c) { return R.WS.indexOf(String.fromCharCode(c)) >= 0; };
    $.isPunctuation = function (c) { return reP.test(String.fromCharCode(c)); };
    $.newEx = function (t, msg) { return R.ex(t, msg === undefined || msg === null ? R.defaultMessage(T.exceptionFullName(t)) : msg); };
    $.throwable = function (v) { if (v === null) return R.nre(); return v; };
    $.isa = function (e, t) {
      if (!(e instanceof R.CSException) || e.uncatchable) return false;
      var short = e.type.replace(/^.*\./, '');
      if (t === 'Exception') return true;
      return T.isExceptionSubclass(short, t);
    };
    $.wrap = function (e) {
      if (e instanceof R.CSException) return e;
      if (e === $.EXIT || (e && e.stopSignal)) throw e;
      if (e instanceof RangeError && /call stack/i.test(e.message)) { var so = $.stackOverflow(); so.line = e.line; throw so; }
      throw e;
    };
    $.stackOverflow = function () { return R.ex('StackOverflowException', 'Exception of type \'System.StackOverflowException\' was thrown.', { uncatchable: true }); };
    $.annot = function (e, ln, fnName) {
      if (e && typeof e === 'object' && e.line === undefined && e !== $.EXIT && !e.stopSignal) {
        var p = $.pos[ln] || { line: 0, col: 0 };
        try { e.line = p.line; e.col = p.col; e.functionName = fnName; } catch (x) { /* objet gelé */ }
      }
      return e;
    };
    $.internal = function (msg) { var e = new Error(msg); e.internal = true; return e; };
    $.internalX = function (msg) { throw $.internal(msg); };
    $.exit = function (code) { $.exitCode = code; throw $.EXIT; };
    // ---- E/S (retournent une promesse que le pilote attend) ----
    $.readLine = function () { return Promise.resolve(io.readLine ? io.readLine() : null).then(function (s) { return s === undefined ? null : s; }); };
    $.readKey = function (intercept) {
      return Promise.resolve(io.readKey ? io.readKey(!!intercept) : { keyChar: '', key: 'Enter' }).then(function (k) {
        if (!k) return { $t: 'ConsoleKeyInfo', keyChar: 0, key: 0 };
        var code = T.ENUM_VALUES.ConsoleKey[k.key];
        var ch = k.keyChar ? k.keyChar.charCodeAt(0) : 0;
        if (code === undefined) code = ch >= 97 && ch <= 122 ? ch - 32 : ch;
        return { $t: 'ConsoleKeyInfo', keyChar: ch, key: code };
      });
    };
    $.readChar = function () { return $.readLine().then(function (s) { return s === null || s === '' ? -1 : s.charCodeAt(0); }); };
    var scale = options.sleepScale === undefined ? 1 : options.sleepScale;
    $.sleep = function (ms) {
      ms = Number(ms);
      if (ms < -1) throw R.ex('ArgumentOutOfRangeException', 'Number must be either non-negative and less than or equal to Int32.MaxValue or -1. (Parameter \'millisecondsTimeout\')');
      var d = ms * scale;
      if (!(d > 0)) return 0;
      return new Promise(function (res) { setTimeout(res, d); });
    };
    // ---- pas à pas ----
    $.pv = function (r, name, type, scope, get) {
      var v;
      try { v = get(); } catch (e) { return; }
      r.push({ name: name, type: type, value: R.display(v, type), scope: scope });
    };
    $.step = function* (idx, vb, k) {
      var p = $.pos[idx];
      var vars = [];
      try { vars = vb(k); } catch (e) { vars = []; }
      var info = { line: p.line, col: p.col, endLine: p.endLine, endCol: p.endCol, depth: $.callStack.length - 1, callStack: $.callStack.slice(), vars: vars, functionName: p.fn };
      var r = options.onStep(info);
      if (r && typeof r.then === 'function') yield r;
    };
    // ---- console : propriétés ----
    var B = {
      get: function (id) {
        switch (id) {
          case 'Console.ForegroundColor': return fg === null ? 7 : T.ENUM_VALUES.ConsoleColor[fg];
          case 'Console.BackgroundColor': return bg === null ? 0 : T.ENUM_VALUES.ConsoleColor[bg];
          case 'Console.Title': return B.title || '';
          case 'Console.CursorVisible': return B.cursorVisible !== false;
          case 'Console.KeyAvailable': return false;
          case 'Console.OutputEncoding': case 'Console.InputEncoding': case 'Encoding.UTF8': case 'Encoding.Unicode': case 'Encoding.ASCII': case 'Encoding.Default': return { $t: 'Encoding' };
          case 'Console.CursorLeft': case 'Console.CursorTop': return 0;
          case 'Console.WindowWidth': case 'Console.BufferWidth': return 120;
          case 'Console.WindowHeight': case 'Console.BufferHeight': return 30;
          case 'Console.CursorSize': return 25;
          case 'Environment.TickCount': return (Date.now() & 0x7fffffff);
          case 'Environment.TickCount64': return BigInt(Date.now());
          case 'Environment.UserName': return 'eleve';
          case 'Environment.MachineName': return 'PC-ELEVE';
          case 'Environment.ProcessorCount': return 4;
          case 'DateTime.UtcNow': return { $t: 'DateTime', ms: Date.now() };
          case 'TimeSpan.Zero': return R.ts(0);
          case 'CultureInfo.InvariantCulture': return { $t: 'CultureInfo', name: '' };
          case 'CultureInfo.CurrentCulture': case 'CultureInfo.DefaultThreadCurrentCulture': return { $t: 'CultureInfo', name: cul.name };
          case 'Random.Shared': return R.sharedRandom();
          case 'DateTime.Now': return R.now();
          case 'DateTime.Today': return $.today();
        }
        throw $.internal('propriété non prise en charge : ' + id);
      },
      set: function (id, v) {
        switch (id) {
          case 'Console.ForegroundColor': fg = T.ENUM_NAMES.ConsoleColor[v] || null; return v;
          case 'Console.BackgroundColor': bg = T.ENUM_NAMES.ConsoleColor[v] || null; return v;
          case 'Console.Title': B.title = v; if (io.setTitle) io.setTitle(v); return v;
          case 'Console.CursorVisible': B.cursorVisible = v; return v;
          case 'CultureInfo.CurrentCulture': case 'CultureInfo.DefaultThreadCurrentCulture':
            cul = F.culture(v); R.culture = cul; $.culture = cul; return v;
        }
        return v;  // OutputEncoding, CursorLeft… : ignorés
      },
      iget: function (id, o, t) {
        var name = id.slice(id.indexOf('.') + 1);
        if (id === 'Nullable.HasValue') return o !== null && o !== undefined;
        if (id === 'Nullable.Value') return $.hasValue(o);
        if (o === null || o === undefined) throw R.nre();
        switch (id) {
          case 'Array.Rank': return o.dims.length;
          case 'Array.LongLength': return BigInt(o.data.length);
          case 'List.Capacity': return Math.max(4, o.items.length);
          case 'ConsoleKeyInfo.Modifiers': return 0;
          case 'Exception.StackTrace': return '';
          case 'Exception.Source': return 'Program';
          case 'Exception.InnerException': return null;
          case 'Type.Name': return o.name;
          case 'Type.FullName': return o.full;
          case 'CultureInfo.Name': return o.name;
          case 'Stopwatch.ElapsedMilliseconds': return BigInt(Math.floor(swElapsed(o)));
          case 'Stopwatch.ElapsedTicks': return BigInt(Math.floor(swElapsed(o) * 10000));
          case 'Stopwatch.Elapsed': return R.ts(swElapsed(o));
          case 'Stopwatch.IsRunning': return o.running;
          case 'Nullable.HasValue': return o !== null;
          case 'Nullable.Value': return o;
        }
        if (o.$t === 'DateTime') {
          var d = new Date(o.ms);
          switch (name) {
            case 'Year': return d.getUTCFullYear(); case 'Month': return d.getUTCMonth() + 1; case 'Day': return d.getUTCDate();
            case 'Hour': return d.getUTCHours(); case 'Minute': return d.getUTCMinutes(); case 'Second': return d.getUTCSeconds();
            case 'Millisecond': return d.getUTCMilliseconds(); case 'DayOfWeek': return d.getUTCDay();
            case 'DayOfYear': return Math.floor((o.ms - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1;
            case 'Date': return { $t: 'DateTime', ms: Math.floor(o.ms / 86400000) * 86400000 };
            case 'Ticks': return BigInt(Math.round(o.ms)) * BigInt(10000) + BigInt('621355968000000000');
          }
        }
        if (o.$t === 'TimeSpan') {
          var ms = o.ms, a = Math.abs(ms), sg = ms < 0 ? -1 : 1;
          switch (name) {
            case 'TotalMilliseconds': return ms; case 'TotalSeconds': return ms / 1000; case 'TotalMinutes': return ms / 60000;
            case 'TotalHours': return ms / 3600000; case 'TotalDays': return ms / 86400000;
            case 'Days': return sg * Math.floor(a / 86400000); case 'Hours': return sg * (Math.floor(a / 3600000) % 24);
            case 'Minutes': return sg * (Math.floor(a / 60000) % 60); case 'Seconds': return sg * (Math.floor(a / 1000) % 60);
            case 'Milliseconds': return sg * (Math.floor(a) % 1000); case 'Ticks': return BigInt(Math.round(ms * 10000));
          }
        }
        throw $.internal('propriété non prise en charge : ' + id);
      },
      iset: function (id, o, v) { if (id === 'List.Capacity') return v; throw $.internal('propriété en lecture seule : ' + id); },
      newString: function (idx, a) {
        if (idx === 0) {
          if (a[1] < 0) throw R.ex('ArgumentOutOfRangeException', 'Count cannot be less than zero. (Parameter \'count\')');
          return new Array(a[1] + 1).join(String.fromCharCode(a[0]));
        }
        var s = $.charsStr(a[0]);
        return idx === 1 ? s : R.substring(s, a[1], a[2]);
      },
      newStopwatch: function () { return { $t: 'Stopwatch', start: 0, acc: 0, running: false }; },
      culture: function (name) { return { $t: 'CultureInfo', name: name }; },
      call: function (id, recv, recvType, a, sigIndex) { return callGeneric(id, recv, recvType, a, sigIndex); }
    };
    function swElapsed(o) { return o.acc + (o.running ? now() - o.start : 0); }
    function now() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
    function elemCmp(t) { return function (x, y) { return R.compare(x, y, t); }; }
    function seqOf(recv, recvType) {
      if (recvType === 'string') return R.seq(R.nn(recv));
      return R.seq(R.nn(recv));
    }
    function elemTypeOf(t) { return t === 'string' ? 'char' : T.isArray(t) ? T.elemOf(t) : T.genArg(t); }
    function sum(items, et) {
      if (isL(et)) return items.reduce(function (a, b) { return a + b; }, BigInt(0));
      var s = items.reduce(function (a, b) { return a + b; }, 0);
      if (et === 'int' && (s > 2147483647 || s < -2147483648)) throw R.ex('OverflowException', 'Arithmetic operation resulted in an overflow.');
      return s;
    }
    function callGeneric(id, recv, recvType, a, sigIndex) {
      var dot = id.indexOf('.'), owner = id.slice(0, dot), name = id.slice(dot + 1);
      // membres communs
      if (recv !== null || recvType) {
        if (name === 'ToString' && owner !== 'string' && owner !== 'Type') {
          if (recv === null && T.isRefType(recvType)) throw R.nre();
          if (a.length === 0) return R.fmtv(recv, recvType, null, cul);
          var fmt = typeof a[0] === 'string' || a[0] === null ? a[0] : null;
          var prov = a.length === 2 ? a[1] : (a[0] && a[0].$t === 'CultureInfo' ? a[0] : null);
          return R.fmtv(recv, recvType, fmt, prov ? F.culture(prov) : cul);
        }
        if (name === 'Equals' && owner !== 'string') return R.equals(recv instanceof R.Box ? recv.v : recv, a[0] instanceof R.Box ? a[0].v : a[0]);
        if (name === 'GetHashCode') return typeof recv === 'number' ? recv | 0 : 0;
        if (name === 'GetType') {
          var rt = (recvType === 'object' || !recvType || T.isRefType(recvType)) ? R.runtimeType(recv) : recvType;
          if (recv === null) throw R.nre();
          var full = T.clrName(rt);
          return { $t: 'Type', full: full, name: full.replace(/^.*\./, '') };
        }
        if (name === 'CompareTo') return R.compare(recv, a[0] instanceof R.Box ? a[0].v : a[0], recvType);
      }
      switch (id) {
        // ---- Console ----
        case 'Console.Clear': if (io.clear) io.clear(bg); return;
        case 'Console.ResetColor': fg = null; bg = null; return;
        case 'Console.Beep': if (io.beep) io.beep(); return;
        case 'Console.SetCursorPosition': if (io.setCursorPosition) io.setCursorPosition(a[0], a[1]); return;
        // ---- Math ----
        case 'Math.Sign': return R.sign(a[0]);
        case 'Math.Clamp': return R.clamp(a[0], a[1], a[2]);
        case 'Math.Cbrt': return Math.cbrt(a[0]);
        case 'Math.Log': return a.length === 2 ? Math.log(a[0]) / Math.log(a[1]) : Math.log(a[0]);
        case 'Math.Log10': return Math.log10(a[0]);
        case 'Math.Log2': return Math.log2(a[0]);
        case 'Math.Exp': return Math.exp(a[0]);
        case 'Math.Sin': return Math.sin(a[0]); case 'Math.Cos': return Math.cos(a[0]); case 'Math.Tan': return Math.tan(a[0]);
        case 'Math.Asin': return Math.asin(a[0]); case 'Math.Acos': return Math.acos(a[0]); case 'Math.Atan': return Math.atan(a[0]); case 'Math.Atan2': return Math.atan2(a[0], a[1]);
        case 'MathF.Sqrt': return Math.fround(Math.sqrt(a[0])); case 'MathF.Abs': return Math.abs(a[0]); case 'MathF.Pow': return Math.fround(Math.pow(a[0], a[1]));
        case 'MathF.Round': return Math.fround(R.round(a[0], a[1] || 0, 0));
        // ---- int / double… ----
        case 'int.Abs': case 'long.Abs': return R.mathAbs(a[0], owner);
        case 'int.Max': case 'long.Max': return a[0] > a[1] ? a[0] : a[1];
        case 'int.Min': case 'long.Min': return a[0] < a[1] ? a[0] : a[1];
        case 'int.IsEvenInteger': case 'long.IsEvenInteger': return Number(a[0]) % 2 === 0;
        case 'int.IsOddInteger': case 'long.IsOddInteger': return Math.abs(Number(a[0]) % 2) === 1;
        case 'double.IsNaN': case 'float.IsNaN': return a[0] !== a[0];
        case 'double.IsInfinity': case 'float.IsInfinity': return a[0] === Infinity || a[0] === -Infinity;
        case 'double.IsPositiveInfinity': case 'float.IsPositiveInfinity': return a[0] === Infinity;
        case 'double.IsNegativeInfinity': case 'float.IsNegativeInfinity': return a[0] === -Infinity;
        case 'double.IsFinite': case 'float.IsFinite': return isFinite(a[0]);
        case 'bool.TryParse': try { return [true, R.parseBool(a[0])]; } catch (e) { return [false, false]; }
        case 'char.TryParse': return a[0] !== null && a[0].length === 1 ? [true, a[0].charCodeAt(0)] : [false, 0];
        case 'char.IsSymbol': return /^\p{S}$/u.test(String.fromCharCode(a[0]));
        case 'char.IsNumber': return /^\p{N}$/u.test(String.fromCharCode(a[0]));
        case 'char.IsSeparator': return /^\p{Z}$/u.test(String.fromCharCode(a[0]));
        case 'char.IsControl': return /^\p{Cc}$/u.test(String.fromCharCode(a[0]));
        case 'char.IsAsciiDigit': return a[0] >= 48 && a[0] <= 57;
        case 'char.IsAsciiLetter': return (a[0] >= 65 && a[0] <= 90) || (a[0] >= 97 && a[0] <= 122);
        case 'char.GetNumericValue':
          var ch = sigIndex === 1 ? R.sc(a[0], a[1]) : a[0];
          var s1 = String.fromCharCode(ch);
          if (/^\p{Nd}$/u.test(s1)) return parseInt(s1.normalize('NFKD'), 10) >= 0 ? (ch >= 48 && ch <= 57 ? ch - 48 : Number(s1.normalize('NFKC')) || 0) : -1;
          return -1;
        case 'char.ToString': return String.fromCharCode(a[0]);
        // ---- Convert ----
        case 'Convert.ToInt32': case 'Convert.ToInt64': case 'Convert.ToInt16': case 'Convert.ToByte': case 'Convert.ToChar':
          var to = { ToInt32: 'int', ToInt64: 'long', ToInt16: 'short', ToByte: 'byte', ToChar: 'char' }[name];
          var sig = T.STATIC.Convert[name].sigs[sigIndex];
          if (to === 'char' && sig.params[0].type === 'string') { if (a[0] === null) throw R.ex('ArgumentNullException', 'Value cannot be null. (Parameter \'value\')'); return R.parseChar(a[0]); }
          if (sig.params.length === 2) { var v2 = parseInt(R.nn(a[0]), a[1]); if (isNaN(v2)) throw R.ex('FormatException', 'Could not find any recognizable digits.'); return to === 'long' ? BigInt(v2) : v2 | 0; }
          return R.toInt(a[0], sig.params[0].type, to);
        case 'Convert.ToDouble': case 'Convert.ToSingle': case 'Convert.ToDecimal':
          var sg = T.STATIC.Convert[name].sigs[sigIndex];
          var dv = R.toDouble(a[0], sg.params[0].type);
          return name === 'ToSingle' ? Math.fround(dv) : dv;
        case 'Convert.ToBoolean': return R.toBool(a[0], T.STATIC.Convert.ToBoolean.sigs[sigIndex].params[0].type);
        case 'Convert.ToString':
          var sgs = T.STATIC.Convert.ToString.sigs[sigIndex];
          if (sgs.params.length === 2) { var bv = a[0] < 0 ? (a[0] >>> 0) : a[0]; return bv.toString(a[1]); }
          return F.toStr(a[0], sgs.params[0].type, cul);
        // ---- string (statique) ----
        case 'string.Equals': return R.strEquals(a[0], a[1], a[2]);
        // ---- Array ----
        case 'Array.Sort': R.nn(a[0]); R.sortArr(a[0].data, a[0].elemType); return;
        case 'Array.Reverse':
          R.nn(a[0]);
          if (a.length === 3) { var part = a[0].data.slice(a[1], a[1] + a[2]).reverse(); for (var i = 0; i < part.length; i++) a[0].data[a[1] + i] = part[i]; }
          else a[0].data.reverse();
          return;
        case 'Array.IndexOf': return R.lIndexOf(R.nn(a[0]).data, a[1], a[2]);
        case 'Array.LastIndexOf': var d = R.nn(a[0]).data; for (var j = d.length - 1; j >= 0; j--) if (R.equals(d[j], a[1])) return j; return -1;
        case 'Array.Fill': R.nn(a[0]).data.fill(a[1]); return;
        case 'Array.Clear':
          R.nn(a[0]);
          var def = R.defaultOf(a[0].elemType), st = a.length === 3 ? a[1] : 0, n = a.length === 3 ? a[2] : a[0].data.length;
          for (var k = st; k < st + n; k++) a[0].data[k] = def;
          return;
        case 'Array.Copy':
          var src, si = 0, dst, di = 0, len;
          if (a.length === 3) { src = a[0]; dst = a[1]; len = a[2]; } else { src = a[0]; si = a[1]; dst = a[2]; di = a[3]; len = a[4]; }
          R.nn(src); R.nn(dst);
          if (len < 0 || si + len > src.data.length || di + len > dst.data.length) throw R.ex('ArgumentException', 'Destination array was not long enough. Check the destination index, length, and the array\'s lower bounds. (Parameter \'destinationArray\')');
          var tmp = src.data.slice(si, si + len);
          for (var m = 0; m < len; m++) dst.data[di + m] = tmp[m];
          return;
        case 'Array.Empty': return new R.Arr('object', [], [0]);
        // ---- instance : tableaux ----
        case 'Array.Clone': return new R.Arr(recv.elemType, recv.data.slice(), recv.dims.slice());
        case 'Array.CopyTo': for (var c2 = 0; c2 < recv.data.length; c2++) R.as(a[0], a[1] + c2, recv.data[c2]); return;
        case 'Array.GetUpperBound': return $.getLength(recv, a[0]) - 1;
        case 'Array.GetLowerBound': return 0;
        // ---- instance : List ----
        case 'List.AddRange': R.nn(recv); R.seq(a[0]).slice().forEach(function (x) { recv.items.push(x); }); recv.ver++; return;
        case 'List.InsertRange': R.nn(recv); if (a[0] < 0 || a[0] > recv.items.length) throw R.ex('ArgumentOutOfRangeException', 'Index must be within the bounds of the List. (Parameter \'index\')'); Array.prototype.splice.apply(recv.items, [a[0], 0].concat(R.seq(a[1]).slice())); recv.ver++; return;
        case 'List.RemoveRange': R.nn(recv); if (a[0] < 0 || a[1] < 0 || a[0] + a[1] > recv.items.length) throw R.ex('ArgumentException', 'Offset and length were out of bounds for the array or count is greater than the number of elements from index to the end of the source collection.'); recv.items.splice(a[0], a[1]); recv.ver++; return;
        case 'List.LastIndexOf': for (var li = recv.items.length - 1; li >= 0; li--) if (R.equals(recv.items[li], a[0])) return li; return -1;
        case 'List.Sort': R.sortArr(R.nn(recv).items, recv.elemType); recv.ver++; return;
        case 'List.Reverse':
          R.nn(recv);
          if (a.length === 2) { var pr = recv.items.slice(a[0], a[0] + a[1]).reverse(); for (var q2 = 0; q2 < pr.length; q2++) recv.items[a[0] + q2] = pr[q2]; }
          else recv.items.reverse();
          recv.ver++; return;
        case 'List.ToArray': return new R.Arr(recv.elemType, R.nn(recv).items.slice(), [recv.items.length]);
        case 'List.GetRange': R.nn(recv); if (a[0] < 0 || a[1] < 0 || a[0] + a[1] > recv.items.length) throw R.ex('ArgumentException', 'Offset and length were out of bounds for the array or count is greater than the number of elements from index to the end of the source collection.'); return new R.List(recv.elemType, recv.items.slice(a[0], a[0] + a[1]));
        case 'List.CopyTo': R.nn(recv).items.forEach(function (x, i) { R.as(a[0], i, x); }); return;
        // ---- Random ----
        case 'Random.NextInt64': var rr = R.nn(recv); return BigInt(a.length === 0 ? rr.next0() : a.length === 1 ? rr.next1(Number(a[0])) : rr.next2(Number(a[0]), Number(a[1])));
        case 'Random.NextSingle': return Math.fround(R.nn(recv).sample());
        // ---- Stopwatch ----
        case 'Stopwatch.StartNew': var sw = B.newStopwatch(); sw.start = now(); sw.running = true; return sw;
        case 'Stopwatch.Start': if (!recv.running) { recv.start = now(); recv.running = true; } return;
        case 'Stopwatch.Stop': if (recv.running) { recv.acc += now() - recv.start; recv.running = false; } return;
        case 'Stopwatch.Reset': recv.acc = 0; recv.running = false; return;
        case 'Stopwatch.Restart': recv.acc = 0; recv.start = now(); recv.running = true; return;
        // ---- Task ----
        case 'Task.Delay': return { $t: 'Task', ms: a[0] };
        // ---- DateTime / TimeSpan ----
        case 'DateTime.AddDays': return { $t: 'DateTime', ms: recv.ms + a[0] * 86400000 };
        case 'DateTime.AddHours': return { $t: 'DateTime', ms: recv.ms + a[0] * 3600000 };
        case 'DateTime.AddMinutes': return { $t: 'DateTime', ms: recv.ms + a[0] * 60000 };
        case 'DateTime.AddSeconds': return { $t: 'DateTime', ms: recv.ms + a[0] * 1000 };
        case 'DateTime.AddMilliseconds': return { $t: 'DateTime', ms: recv.ms + a[0] };
        case 'DateTime.AddMonths': var dm = new Date(recv.ms); dm.setUTCMonth(dm.getUTCMonth() + a[0]); return { $t: 'DateTime', ms: dm.getTime() };
        case 'DateTime.AddYears': var dy = new Date(recv.ms); dy.setUTCFullYear(dy.getUTCFullYear() + a[0]); return { $t: 'DateTime', ms: dy.getTime() };
        case 'DateTime.Subtract': return R.ts(recv.ms - a[0].ms);
        case 'DateTime.ToShortDateString': return F.formatDate(recv.ms, 'd', cul);
        case 'DateTime.ToLongDateString': return F.formatDate(recv.ms, 'D', cul);
        case 'DateTime.ToShortTimeString': return F.formatDate(recv.ms, 't', cul);
        case 'DateTime.ToLongTimeString': return F.formatDate(recv.ms, 'T', cul);
        case 'DateTime.ToString': return F.formatDate(recv.ms, a[0] || null, a[1] ? F.culture(a[1]) : cul);
        case 'DateTime.DaysInMonth': return new Date(Date.UTC(a[0], a[1], 0)).getUTCDate();
        case 'DateTime.IsLeapYear': return (a[0] % 4 === 0 && a[0] % 100 !== 0) || a[0] % 400 === 0;
        case 'TimeSpan.FromSeconds': return R.ts(a[0] * 1000);
        case 'TimeSpan.FromMilliseconds': return R.ts(a[0]);
        case 'TimeSpan.FromMinutes': return R.ts(a[0] * 60000);
        case 'TimeSpan.ToString': return F.formatTimeSpan(recv.ms, a[0]);
        case 'CultureInfo.GetCultureInfo': return { $t: 'CultureInfo', name: a[0] };
        case 'Type.ToString': return recv.full;
        case 'Nullable.GetValueOrDefault': return recv === null ? R.defaultOf(recvType.slice(0, -1)) : recv;
        case 'enum.HasFlag': return (recv & a[0]) === a[0];
      }
      // ---- LINQ simple (tableaux, listes, chaînes) ----
      if (owner === 'IEnumerable' || owner === 'Array' || owner === 'List' || owner === 'string') {
        var items = seqOf(recv, recvType), et = elemTypeOf(recvType);
        switch (name) {
          case 'Contains': return R.lIndexOf(items, a[0]) >= 0;
          case 'Count': return items.length;
          case 'Sum': return sum(items, et);
          case 'Max': if (!items.length) throw R.seqEmpty(); return items.reduce(function (x, y) { return R.compare(y, x, et) > 0 ? y : x; });
          case 'Min': if (!items.length) throw R.seqEmpty(); return items.reduce(function (x, y) { return R.compare(y, x, et) < 0 ? y : x; });
          case 'Average': if (!items.length) throw R.seqEmpty(); return Number(sum(items.map(function (x) { return isL(et) ? Number(x) : x; }), 'double')) / items.length;
          case 'First': if (!items.length) throw R.seqEmpty(); return items[0];
          case 'Last': if (!items.length) throw R.seqEmpty(); return items[items.length - 1];
          case 'FirstOrDefault': return items.length ? items[0] : R.defaultOf(et);
          case 'LastOrDefault': return items.length ? items[items.length - 1] : R.defaultOf(et);
          case 'ElementAt': if (a[0] < 0 || a[0] >= items.length) throw R.ex('ArgumentOutOfRangeException', 'Index was out of range. Must be non-negative and less than the size of the collection. (Parameter \'index\')'); return items[a[0]];
          case 'Any': return items.length > 0;
          case 'ToList': return new R.List(et, items.slice());
          case 'ToArray': return new R.Arr(et, items.slice(), [items.length]);
          case 'Reverse': return new R.List(et, items.slice().reverse());
          case 'Distinct': var outD = []; items.forEach(function (x) { if (R.lIndexOf(outD, x) < 0) outD.push(x); }); return new R.List(et, outD);
          case 'Skip': return new R.List(et, items.slice(Math.max(0, a[0])));
          case 'Take': return new R.List(et, items.slice(0, Math.max(0, a[0])));
          case 'Order': return new R.List(et, items.slice().sort(elemCmp(et)));
          case 'OrderDescending': return new R.List(et, items.slice().sort(elemCmp(et)).reverse());
        }
      }
      throw $.internal('membre non pris en charge par le testeur : ' + id);
    }
    return { $: $, B: B, culture: cul };
  }

  // ======================================================================
  //  CS.compile / CS.run
  // ======================================================================
  CS.compile = function (ast) {
    var g = new Gen(ast);
    var src = g.program();
    return { src: src, pos: g.pos };
  };

  CS.run = function (code, io, options) {
    options = options || {};
    io = io || {};
    var t0 = Date.now();
    var resolveDone;
    var done = new Promise(function (res) { resolveDone = res; });
    var finished = false, stopped = false, env = null;
    var analysis = CS.analyze(code);
    var diags = analysis.diagnostics;
    function finish(status, exc, exitCode) {
      if (finished) return;
      finished = true;
      resolveDone({ status: status, diagnostics: diags, exception: exc || null, exitCode: exitCode || 0, steps: env ? env.$.steps : 0, durationMs: Date.now() - t0 });
    }
    var handle = { done: done, stop: function () { stopped = true; finish('stopped'); } };
    if (diags.some(function (d) { return d.severity === 'error'; }) || !analysis.ast) {
      finish('compile-error');
      return handle;
    }
    var gen;
    try {
      var comp = CS.compile(analysis.ast);
      env = makeEnv(io, options, CS.rt);
      env.$.pos = comp.pos;
      var factory = new Function('$', '$B', comp.src);
      gen = factory(env.$, env.B)();
      handle.source = comp.src;
    } catch (e) {
      finish('exception', { type: 'Erreur interne', message: 'Le testeur n\'a pas pu préparer ce programme : ' + e.message, line: 1, col: 1, functionName: 'Programme' });
      return handle;
    }
    function fail(e) {
      if (e === env.$.EXIT) return finish('exit', null, env.$.exitCode);
      if (e instanceof CS.rt.CSException) {
        return finish('exception', { type: e.type, message: e.message, line: e.line || 0, col: e.col || 0, functionName: e.functionName || 'Programme', oor: e.oor || null });
      }
      if (e instanceof RangeError && /call stack/i.test(e.message)) {
        return finish('exception', { type: 'System.StackOverflowException', message: 'Exception of type \'System.StackOverflowException\' was thrown.', line: e.line || 0, col: e.col || 0, functionName: e.functionName || 'Programme' });
      }
      finish('exception', { type: 'Erreur interne', message: (e && e.internal ? e.message : 'erreur interne du testeur : ' + (e && e.message)), line: (e && e.line) || 0, col: (e && e.col) || 0, functionName: (e && e.functionName) || 'Programme' });
    }
    var sliceMs = options.sliceMs || 15;
    function pump(val, isErr) {
      if (finished || stopped) return;
      var start = Date.now();
      for (;;) {
        var r;
        try { r = isErr ? gen.throw(val) : gen.next(val); } catch (e) { return fail(e); }
        isErr = false; val = undefined;
        if (r.done) {
          var ec = typeof r.value === 'number' ? r.value : 0;
          return finish('ok', null, ec);
        }
        var y = r.value;
        if (y && typeof y.then === 'function') {
          y.then(function (v) { pump(v, false); }, function (err) { pump(err, true); });
          return;
        }
        env.$.budget = 20000;
        if (Date.now() - start > sliceMs) { setTimeout(function () { pump(undefined, false); }, 0); return; }
      }
    }
    setTimeout(function () { pump(undefined, false); }, 0);
    return handle;
  };
})();
