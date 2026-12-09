// =====================================================================
//  Moteur C# du site — types canoniques + registre des membres intégrés
//  (Console, Math, string, List…) : signatures utilisées par le vérificateur
//  et par l'interpréteur.  CS.types
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};
  var T = CS.types = {};

  // ---------- catégories ----------
  var NUMERIC = { 'sbyte': 1, 'byte': 1, 'short': 1, 'ushort': 1, 'int': 1, 'uint': 1, 'long': 1, 'ulong': 1, 'float': 1, 'double': 1, 'decimal': 1, 'char': 1 };
  var INTEGRAL = { 'sbyte': 1, 'byte': 1, 'short': 1, 'ushort': 1, 'int': 1, 'uint': 1, 'long': 1, 'ulong': 1, 'char': 1 };
  var SIGNED = { 'sbyte': 1, 'short': 1, 'int': 1, 'long': 1 };
  var UNSIGNED = { 'byte': 1, 'ushort': 1, 'uint': 1, 'ulong': 1 };
  var ENUMS = {
    ConsoleColor: ['Black', 'DarkBlue', 'DarkGreen', 'DarkCyan', 'DarkRed', 'DarkMagenta', 'DarkYellow', 'Gray', 'DarkGray', 'Blue', 'Green', 'Cyan', 'Red', 'Magenta', 'Yellow', 'White'],
    StringSplitOptions: { None: 0, RemoveEmptyEntries: 1, TrimEntries: 2 },
    MidpointRounding: { ToEven: 0, AwayFromZero: 1, ToZero: 2, ToNegativeInfinity: 3, ToPositiveInfinity: 4 },
    StringComparison: { CurrentCulture: 0, CurrentCultureIgnoreCase: 1, InvariantCulture: 2, InvariantCultureIgnoreCase: 3, Ordinal: 4, OrdinalIgnoreCase: 5 },
    DayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    ConsoleModifiers: { None: 0, Alt: 1, Shift: 2, Control: 4 },
    ConsoleKey: null // rempli plus bas
  };
  (function () {
    var k = { Backspace: 8, Tab: 9, Clear: 12, Enter: 13, Pause: 19, Escape: 27, Spacebar: 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, LeftArrow: 37, UpArrow: 38, RightArrow: 39, DownArrow: 40, Insert: 45, Delete: 46,
      Multiply: 106, Add: 107, Separator: 108, Subtract: 109, Decimal: 110, Divide: 111, OemPlus: 187, OemComma: 188, OemMinus: 189, OemPeriod: 190, Oem1: 186, Oem2: 191 };
    for (var i = 0; i <= 9; i++) { k['D' + i] = 48 + i; k['NumPad' + i] = 96 + i; }
    for (var c = 65; c <= 90; c++) k[String.fromCharCode(c)] = c;
    for (var f = 1; f <= 24; f++) k['F' + f] = 111 + f;
    ENUMS.ConsoleKey = k;
  })();
  // normalise en { nom: valeur } + { valeur: nom }
  var ENUM_VALUES = {}, ENUM_NAMES = {};
  Object.keys(ENUMS).forEach(function (e) {
    var def = ENUMS[e], vals = {}, names = {};
    if (Array.isArray(def)) def.forEach(function (n, i) { vals[n] = i; names[i] = n; });
    else Object.keys(def).forEach(function (n) { vals[n] = def[n]; if (names[def[n]] === undefined) names[def[n]] = n; });
    ENUM_VALUES[e] = vals; ENUM_NAMES[e] = names;
  });
  T.ENUM_VALUES = ENUM_VALUES; T.ENUM_NAMES = ENUM_NAMES;

  var EXCEPTIONS = {
    'Exception': null, 'SystemException': 'Exception', 'ArgumentException': 'SystemException', 'ArgumentOutOfRangeException': 'ArgumentException', 'ArgumentNullException': 'ArgumentException',
    'ArithmeticException': 'SystemException', 'DivideByZeroException': 'ArithmeticException', 'OverflowException': 'ArithmeticException', 'FormatException': 'SystemException',
    'IndexOutOfRangeException': 'SystemException', 'InvalidOperationException': 'SystemException', 'NullReferenceException': 'SystemException', 'InvalidCastException': 'SystemException',
    'NotImplementedException': 'SystemException', 'NotSupportedException': 'SystemException', 'KeyNotFoundException': 'SystemException', 'StackOverflowException': 'SystemException', 'OutOfMemoryException': 'SystemException'
  };
  T.EXCEPTIONS = EXCEPTIONS;
  T.exceptionFullName = function (n) { return (n === 'KeyNotFoundException' ? 'System.Collections.Generic.' : 'System.') + n; };

  var STRUCTS = { 'ConsoleKeyInfo': 1, 'DateTime': 1, 'TimeSpan': 1 };
  var REFTYPES = { 'string': 1, 'object': 1, 'Random': 1, 'Stopwatch': 1, 'CultureInfo': 1, 'Encoding': 1, 'Task': 1, 'Type': 1, 'IFormatProvider': 1 };
  // noms .NET → noms C#
  var ALIASES = { 'Int32': 'int', 'Int64': 'long', 'Int16': 'short', 'Byte': 'byte', 'SByte': 'sbyte', 'UInt16': 'ushort', 'UInt32': 'uint', 'UInt64': 'ulong', 'Single': 'float', 'Double': 'double', 'Decimal': 'decimal', 'Char': 'char', 'Boolean': 'bool', 'String': 'string', 'Object': 'object' };
  T.ALIASES = ALIASES;
  var QUALIFIED = { 'Random': 'System.Random', 'ConsoleKeyInfo': 'System.ConsoleKeyInfo', 'ConsoleColor': 'System.ConsoleColor', 'ConsoleKey': 'System.ConsoleKey', 'DateTime': 'System.DateTime', 'TimeSpan': 'System.TimeSpan', 'Stopwatch': 'System.Diagnostics.Stopwatch', 'CultureInfo': 'System.Globalization.CultureInfo', 'Encoding': 'System.Text.Encoding', 'Task': 'System.Threading.Tasks.Task', 'StringSplitOptions': 'System.StringSplitOptions', 'MidpointRounding': 'System.MidpointRounding', 'StringComparison': 'System.StringComparison', 'DayOfWeek': 'System.DayOfWeek', 'Type': 'System.Type', 'IFormatProvider': 'System.IFormatProvider', 'ConsoleModifiers': 'System.ConsoleModifiers' };
  Object.keys(EXCEPTIONS).forEach(function (e) { QUALIFIED[e] = T.exceptionFullName(e); });
  // types qui existent en .NET mais ne sont pas pris en charge par le testeur
  var UNSUPPORTED_TYPES = { 'Dictionary': 'Dictionary', 'HashSet': 'HashSet', 'Queue': 'Queue', 'Stack': 'Stack', 'LinkedList': 'LinkedList', 'SortedList': 'SortedList', 'SortedDictionary': 'SortedDictionary', 'StringBuilder': 'StringBuilder', 'Func': 'Func (délégués)', 'Action': 'Action (délégués)', 'Tuple': 'Tuple (utilise plutôt (int, string))', 'File': 'File (fichiers)', 'StreamReader': 'StreamReader (fichiers)', 'StreamWriter': 'StreamWriter (fichiers)', 'Regex': 'Regex', 'IList': 'IList', 'ICollection': 'ICollection', 'IDictionary': 'IDictionary', 'Span': 'Span', 'BigInteger': 'BigInteger', 'Guid': 'Guid', 'Enumerable': 'LINQ (Enumerable)', 'Path': 'Path (fichiers)', 'Directory': 'Directory (fichiers)', 'KeyValuePair': 'KeyValuePair', 'Thread': null, 'Lazy': 'Lazy', 'Nullable': 'Nullable', 'Interlocked': 'Interlocked', 'Process': 'Process', 'HttpClient': 'HttpClient' };
  T.UNSUPPORTED_TYPES = UNSUPPORTED_TYPES;
  // classes statiques / types utilisables comme X.Membre
  var STATIC_CLASSES = { 'Console': 1, 'Math': 1, 'Convert': 1, 'Thread': 1, 'Environment': 1, 'Array': 1, 'Task': 1, 'Random': 1, 'DateTime': 1, 'TimeSpan': 1, 'Stopwatch': 1, 'CultureInfo': 1, 'Encoding': 1, 'StringSplitOptions': 1, 'MidpointRounding': 1, 'StringComparison': 1, 'ConsoleColor': 1, 'ConsoleKey': 1, 'DayOfWeek': 1, 'ConsoleModifiers': 1, 'MathF': 1, 'Char': 1, 'NumberStyles': 1 };
  T.STATIC_CLASSES = STATIC_CLASSES;
  var NAMESPACES = { 'System': 1, 'System.Collections': 1, 'System.Collections.Generic': 1, 'System.Globalization': 1, 'System.Text': 1, 'System.Threading': 1, 'System.Threading.Tasks': 1, 'System.Diagnostics': 1, 'System.Linq': 1, 'System.IO': 1 };
  T.NAMESPACES = NAMESPACES;
  T.NUMERIC = NUMERIC; T.INTEGRAL = INTEGRAL; T.SIGNED = SIGNED; T.UNSIGNED = UNSIGNED;

  // ---------- opérations sur les chaînes de type ----------
  T.isArray = function (t) { return typeof t === 'string' && t.charAt(t.length - 1) === ']'; };
  T.splitArray = function (t) {
    // 'int[][,]' → { base: 'int', groups: ['[]', '[,]'] }
    var groups = [], s = t;
    while (s.charAt(s.length - 1) === ']') {
      var i = s.lastIndexOf('[');
      groups.unshift(s.slice(i));
      s = s.slice(0, i);
    }
    return { base: s, groups: groups };
  };
  T.elemOf = function (t) { var a = T.splitArray(t); return a.base + a.groups.slice(1).join(''); };
  T.rankOf = function (t) { var a = T.splitArray(t); return a.groups.length ? a.groups[0].length - 1 : 0; };
  T.arrayOf = function (elem, rank) {
    // ajoute le rang le plus externe : arrayOf('int[]', 1) → 'int[][]'
    var a = T.splitArray(elem);
    return a.base + '[' + new Array(rank || 1).join(',') + ']' + a.groups.join('');
  };
  T.isList = function (t) { return typeof t === 'string' && t.slice(0, 5) === 'List<' && t.charAt(t.length - 1) === '>'; };
  T.isSeq = function (t) { return typeof t === 'string' && t.slice(0, 12) === 'IEnumerable<' && t.charAt(t.length - 1) === '>'; };
  T.genArg = function (t) { return t.slice(t.indexOf('<') + 1, -1); };
  T.isTuple = function (t) { return typeof t === 'string' && t.charAt(0) === '(' && t.charAt(t.length - 1) === ')'; };
  T.splitTop = function (s, sep) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c === '(' || c === '<' || c === '[') depth++;
      else if (c === ')' || c === '>' || c === ']') depth--;
      if (c === sep && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
      cur += c;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };
  T.tupleElems = function (t) {
    return T.splitTop(t.slice(1, -1), ',').map(function (p) {
      var depth = 0, sp = -1;
      for (var i = 0; i < p.length; i++) { var c = p[i]; if ('(<['.indexOf(c) >= 0) depth++; else if (')>]'.indexOf(c) >= 0) depth--; else if (c === ' ' && depth === 0) sp = i; }
      if (sp > 0) return { type: p.slice(0, sp), name: p.slice(sp + 1) };
      return { type: p, name: null };
    });
  };
  T.tupleType = function (elems) { return '(' + elems.map(function (e) { return e.type + (e.name ? ' ' + e.name : ''); }).join(', ') + ')'; };
  T.stripNames = function (t) {
    if (typeof t !== 'string') return t;
    if (T.isTuple(t)) return '(' + T.tupleElems(t).map(function (e) { return T.stripNames(e.type); }).join(', ') + ')';
    if (T.isArray(t)) { var a = T.splitArray(t); return T.stripNames(a.base) + a.groups.join(''); }
    if (T.isList(t)) return 'List<' + T.stripNames(T.genArg(t)) + '>';
    return t;
  };
  T.same = function (a, b) { return a === b || T.stripNames(a) === T.stripNames(b); };
  T.isNullable = function (t) { return typeof t === 'string' && t.charAt(t.length - 1) === '?'; };
  T.underlying = function (t) { return T.isNullable(t) ? t.slice(0, -1) : t; };
  T.isEnum = function (t) { return !!ENUM_VALUES[t]; };
  T.isException = function (t) { return EXCEPTIONS.hasOwnProperty(t); };
  T.isValueType = function (t) {
    return !!(NUMERIC[t] || t === 'bool' || T.isEnum(t) || STRUCTS[t] || T.isTuple(t) || T.isNullable(t));
  };
  T.isRefType = function (t) {
    return !!(REFTYPES[t] || T.isArray(t) || T.isList(t) || T.isSeq(t) || T.isException(t));
  };
  T.isSpecial = function (t) { return !t || t.charAt(0) === '#'; };
  T.isError = function (t) { return !t || t === '#error'; };
  T.isExceptionSubclass = function (a, b) {
    while (a) { if (a === b) return true; a = EXCEPTIONS[a]; }
    return false;
  };

  // affichage d'un type dans un message (qualified = comme dans CS0029 : System.Random…)
  T.display = function (t, qualified) {
    if (!t) return '?';
    if (t === '#method') return 'groupe de méthodes';
    if (t === 'null') return '<null>';
    if (t.slice(0, 6) === '#type:') return t.slice(6);
    if (T.isArray(t)) { var a = T.splitArray(t); return T.display(a.base, qualified) + a.groups.join(''); }
    if (T.isList(t)) return (qualified ? 'System.Collections.Generic.' : '') + 'List<' + T.display(T.genArg(t), qualified) + '>';
    if (T.isSeq(t)) return (qualified ? 'System.Collections.Generic.' : '') + 'IEnumerable<' + T.display(T.genArg(t), qualified) + '>';
    if (T.isTuple(t)) return '(' + T.tupleElems(t).map(function (e) { return T.display(e.type, qualified) + (e.name ? ' ' + e.name : ''); }).join(', ') + ')';
    if (T.isNullable(t)) return T.display(t.slice(0, -1), qualified) + '?';
    if (qualified && QUALIFIED[t]) return QUALIFIED[t];
    return t;
  };
  // nom .NET (pour l'affichage d'un objet : System.Int32[] …)
  var CLR = { 'int': 'System.Int32', 'long': 'System.Int64', 'short': 'System.Int16', 'byte': 'System.Byte', 'sbyte': 'System.SByte', 'ushort': 'System.UInt16', 'uint': 'System.UInt32', 'ulong': 'System.UInt64', 'float': 'System.Single', 'double': 'System.Double', 'decimal': 'System.Decimal', 'char': 'System.Char', 'bool': 'System.Boolean', 'string': 'System.String', 'object': 'System.Object' };
  T.clrName = function (t) {
    if (CLR[t]) return CLR[t];
    if (T.isArray(t)) { var a = T.splitArray(t); return T.clrName(a.base) + a.groups.join(''); }
    if (T.isList(t)) return 'System.Collections.Generic.List`1[' + T.clrName(T.genArg(t)) + ']';
    if (T.isSeq(t)) return 'System.Collections.Generic.IEnumerable`1[' + T.clrName(T.genArg(t)) + ']';
    if (T.isTuple(t)) { var el = T.tupleElems(t); return 'System.ValueTuple`' + el.length + '[' + el.map(function (e) { return T.clrName(e.type); }).join(',') + ']'; }
    if (T.isNullable(t)) return 'System.Nullable`1[' + T.clrName(t.slice(0, -1)) + ']';
    return QUALIFIED[t] || t;
  };

  // ---------- conversions ----------
  var IMPLICIT_NUM = {
    'sbyte': 'short int long float double decimal', 'byte': 'short ushort int uint long ulong float double decimal',
    'short': 'int long float double decimal', 'ushort': 'int uint long ulong float double decimal', 'int': 'long float double decimal',
    'uint': 'long ulong float double decimal', 'long': 'float double decimal', 'ulong': 'float double decimal',
    'char': 'ushort int uint long ulong float double decimal', 'float': 'double', 'double': '', 'decimal': ''
  };
  var IMP = {};
  Object.keys(IMPLICIT_NUM).forEach(function (k) { IMP[k] = {}; IMPLICIT_NUM[k].split(' ').forEach(function (x) { if (x) IMP[k][x] = true; }); });
  T.implicitNumeric = function (a, b) { return !!(IMP[a] && IMP[a][b]); };
  var RANGES = { 'sbyte': [-128, 127], 'byte': [0, 255], 'short': [-32768, 32767], 'ushort': [0, 65535], 'int': [-2147483648, 2147483647], 'uint': [0, 4294967295], 'long': [-9223372036854775808, 9223372036854775807], 'ulong': [0, 18446744073709551615], 'char': [0, 65535] };
  T.RANGES = RANGES;

  // classe une conversion : 'identity' | 'implicit' | 'explicit' | 'none'
  // cst = valeur constante de l'expression source (ou undefined)
  T.classify = function (from, to, cst) {
    if (T.isError(from) || T.isError(to)) return 'identity';
    if (from === to || T.same(from, to)) return 'identity';
    if (from === 'void' || to === 'void') return 'none';
    if (from === '#method' || from.slice(0, 1) === '#') return 'none';
    if (from === 'null') return (T.isRefType(to) || T.isNullable(to) || to === 'object') ? 'implicit' : 'none';
    if (to === 'object') return 'implicit';
    if (NUMERIC[from] && NUMERIC[to]) {
      if (T.implicitNumeric(from, to)) return 'implicit';
      // conversion de constante (int → byte si dans l'intervalle…)
      if (cst !== undefined && cst !== null && (from === 'int' || from === 'long') && INTEGRAL[to] && to !== 'char') {
        var v = Number(cst), r = RANGES[to];
        if (v >= r[0] && v <= r[1] && (from === 'int' || to === 'ulong')) return 'implicit';
      }
      return 'explicit';
    }
    if (T.isNullable(to)) {
      var u = to.slice(0, -1);
      var c = T.classify(from, u, cst);
      if (c === 'identity' || c === 'implicit') return 'implicit';
      if (c === 'explicit') return 'explicit';
      return 'none';
    }
    if (T.isNullable(from)) {
      var c2 = T.classify(from.slice(0, -1), to, cst);
      return c2 === 'none' ? 'none' : 'explicit';
    }
    if (T.isEnum(from) && NUMERIC[to]) return 'explicit';
    if (NUMERIC[from] && T.isEnum(to)) return (cst === 0 && from === 'int') ? 'implicit' : 'explicit';
    if (from === 'object') return (to === 'void') ? 'none' : 'explicit';
    if (T.isTuple(from) && T.isTuple(to)) {
      var a = T.tupleElems(from), b = T.tupleElems(to);
      if (a.length !== b.length) return 'none';
      var worst = 'identity';
      for (var i = 0; i < a.length; i++) {
        var ci = T.classify(a[i].type, b[i].type);
        if (ci === 'none') return 'none';
        if (ci === 'explicit') worst = 'explicit';
        else if (ci === 'implicit' && worst === 'identity') worst = 'implicit';
      }
      return worst === 'identity' ? 'identity' : worst;
    }
    if (T.isException(from) && T.isException(to)) {
      if (T.isExceptionSubclass(from, to)) return 'implicit';
      if (T.isExceptionSubclass(to, from)) return 'explicit';
      return 'none';
    }
    if (T.isArray(from) && T.isArray(to) && T.rankOf(from) === T.rankOf(to)) {
      var ef = T.elemOf(from), et = T.elemOf(to);
      if (T.isRefType(ef) && T.isRefType(et)) { var ce = T.classify(ef, et); if (ce === 'implicit') return 'implicit'; if (ce === 'explicit') return 'explicit'; }
    }
    if ((T.isArray(from) || T.isList(from)) && T.isSeq(to)) {
      return T.same(T.isArray(from) ? T.elemOf(from) : T.genArg(from), T.genArg(to)) ? 'implicit' : 'none';
    }
    if (to === 'IFormatProvider' && from === 'CultureInfo') return 'implicit';
    return 'none';
  };
  T.isImplicit = function (from, to, cst) { var c = T.classify(from, to, cst); return c === 'identity' || c === 'implicit'; };

  // promotion numérique binaire (règles C#) ; null si impossible
  T.promote = function (a, b) {
    if (!NUMERIC[a] || !NUMERIC[b]) return null;
    if (a === 'decimal' || b === 'decimal') { if (a === 'float' || a === 'double' || b === 'float' || b === 'double') return null; return 'decimal'; }
    if (a === 'double' || b === 'double') return 'double';
    if (a === 'float' || b === 'float') return 'float';
    if (a === 'ulong' || b === 'ulong') { if (SIGNED[a] || SIGNED[b]) return null; return 'ulong'; }
    if (a === 'long' || b === 'long') return 'long';
    if (a === 'uint' || b === 'uint') { if (SIGNED[a] || SIGNED[b]) return 'long'; return 'uint'; }
    return 'int';
  };
  T.unaryPromote = function (a) {
    if (!NUMERIC[a]) return null;
    if (a === 'sbyte' || a === 'byte' || a === 'short' || a === 'ushort' || a === 'char') return 'int';
    return a;
  };

  // « meilleure » conversion (C# §12.6.4.5) : 1 si t1 meilleur que t2 pour l'argument de type s, -1 si t2, 0 sinon
  T.betterTarget = function (s, t1, t2) {
    if (T.same(t1, t2)) return 0;
    if (T.same(s, t1)) return 1;
    if (T.same(s, t2)) return -1;
    var a = T.isImplicit(t1, t2), b = T.isImplicit(t2, t1);
    if (a && !b) return 1;
    if (b && !a) return -1;
    if (SIGNED[t1] && UNSIGNED[t2]) return 1;
    if (SIGNED[t2] && UNSIGNED[t1]) return -1;
    return 0;
  };

  // ---------- registre des membres intégrés ----------
  // Signature : 'ret(type nom, type nom = défaut, params T[] nom, out int nom)'
  function parseSig(s) {
    var i = s.indexOf('(');
    var ret = s.slice(0, i).trim();
    var inner = s.slice(i + 1, s.lastIndexOf(')')).trim();
    var params = inner ? T.splitTop(inner, ',').map(function (p) {
      var o = { type: null, name: null, mod: null, opt: false };
      var eq = p.indexOf(' = ');
      if (eq >= 0) { o.opt = true; o.def = p.slice(eq + 3).trim(); p = p.slice(0, eq); }
      var parts = p.split(' ');
      if (parts[0] === 'params' || parts[0] === 'out' || parts[0] === 'ref') o.mod = parts.shift();
      o.name = parts.pop();
      o.type = parts.join(' ');
      return o;
    }) : [];
    return { ret: ret, params: params, text: s };
  }
  T.parseSig = parseSig;
  function M() { return { kind: 'method', sigs: Array.prototype.slice.call(arguments).map(parseSig) }; }
  function Prop(type, set, cst) { return { kind: 'prop', type: type, set: !!set, constValue: cst }; }

  var NUMS = ['byte', 'sbyte', 'short', 'ushort', 'int', 'uint', 'long', 'ulong', 'float', 'double', 'decimal'];
  function each(types, fmt) { return types.map(function (t) { return fmt.replace(/T/g, t); }); }
  function Mx(list) { return { kind: 'method', sigs: list.map(parseSig) }; }

  var WRITE = ['void(bool value)', 'void(char value)', 'void(char[] buffer)', 'void(decimal value)', 'void(double value)', 'void(int value)', 'void(uint value)', 'void(long value)', 'void(ulong value)', 'void(object value)', 'void(float value)', 'void(string value)', 'void(string format, object arg0)', 'void(string format, object arg0, object arg1)', 'void(string format, object arg0, object arg1, object arg2)', 'void(string format, params object[] arg)', 'void(char[] buffer, int index, int count)'];
  var STATIC = {
    'Console': {
      WriteLine: Mx(['void()'].concat(WRITE)), Write: Mx(WRITE),
      ReadLine: M('string()'), ReadKey: M('ConsoleKeyInfo()', 'ConsoleKeyInfo(bool intercept)'), Read: M('int()'),
      Clear: M('void()'), ResetColor: M('void()'), Beep: M('void()', 'void(int frequency, int duration)'),
      SetCursorPosition: M('void(int left, int top)'),
      ForegroundColor: Prop('ConsoleColor', true), BackgroundColor: Prop('ConsoleColor', true), Title: Prop('string', true),
      CursorVisible: Prop('bool', true), KeyAvailable: Prop('bool'), OutputEncoding: Prop('Encoding', true), InputEncoding: Prop('Encoding', true),
      CursorLeft: Prop('int', true), CursorTop: Prop('int', true), WindowWidth: Prop('int', true), WindowHeight: Prop('int', true), BufferWidth: Prop('int', true), BufferHeight: Prop('int', true), CursorSize: Prop('int', true)
    },
    'Math': {
      Abs: Mx(each(['decimal', 'double', 'short', 'int', 'long', 'sbyte', 'float'], 'T(T value)')),
      Max: Mx(each(NUMS, 'T(T val1, T val2)')), Min: Mx(each(NUMS, 'T(T val1, T val2)')),
      Pow: M('double(double x, double y)'), Sqrt: M('double(double d)'), Cbrt: M('double(double d)'),
      Round: M('decimal(decimal d)', 'double(double a)', 'decimal(decimal d, int decimals)', 'decimal(decimal d, MidpointRounding mode)', 'double(double value, int digits)', 'double(double value, MidpointRounding mode)', 'decimal(decimal d, int decimals, MidpointRounding mode)', 'double(double value, int digits, MidpointRounding mode)'),
      Floor: M('decimal(decimal d)', 'double(double d)'), Ceiling: M('decimal(decimal d)', 'double(double a)'), Truncate: M('decimal(decimal d)', 'double(double d)'),
      Sign: Mx(each(['decimal', 'double', 'short', 'int', 'long', 'sbyte', 'float'], 'int(T value)')),
      Clamp: Mx(each(NUMS, 'T(T value, T min, T max)')),
      Log: M('double(double d)', 'double(double a, double newBase)'), Log10: M('double(double d)'), Log2: M('double(double x)'), Exp: M('double(double d)'),
      Sin: M('double(double a)'), Cos: M('double(double d)'), Tan: M('double(double a)'), Asin: M('double(double d)'), Acos: M('double(double d)'), Atan: M('double(double d)'), Atan2: M('double(double y, double x)'),
      PI: Prop('double', false, Math.PI), E: Prop('double', false, Math.E), Tau: Prop('double', false, 2 * Math.PI)
    },
    'Convert': {
      ToInt32: M('int(string value)', 'int(double value)', 'int(bool value)', 'int(char value)', 'int(long value)', 'int(int value)', 'int(decimal value)', 'int(float value)', 'int(short value)', 'int(byte value)', 'int(object value)', 'int(string value, int fromBase)'),
      ToInt64: M('long(string value)', 'long(double value)', 'long(bool value)', 'long(char value)', 'long(long value)', 'long(int value)', 'long(decimal value)', 'long(float value)', 'long(object value)'),
      ToInt16: M('short(string value)', 'short(double value)', 'short(int value)', 'short(char value)', 'short(object value)'),
      ToByte: M('byte(string value)', 'byte(double value)', 'byte(int value)', 'byte(char value)', 'byte(object value)'),
      ToDouble: M('double(string value)', 'double(int value)', 'double(long value)', 'double(double value)', 'double(bool value)', 'double(decimal value)', 'double(float value)', 'double(object value)', 'double(char value)'),
      ToSingle: M('float(string value)', 'float(int value)', 'float(double value)', 'float(object value)'),
      ToDecimal: M('decimal(string value)', 'decimal(int value)', 'decimal(double value)', 'decimal(long value)', 'decimal(object value)'),
      ToString: M('string(int value)', 'string(long value)', 'string(double value)', 'string(bool value)', 'string(char value)', 'string(decimal value)', 'string(float value)', 'string(string value)', 'string(object value)', 'string(int value, int toBase)'),
      ToChar: M('char(int value)', 'char(string value)', 'char(char value)', 'char(byte value)', 'char(object value)'),
      ToBoolean: M('bool(string value)', 'bool(int value)', 'bool(double value)', 'bool(bool value)', 'bool(object value)')
    },
    'Thread': { Sleep: M('void(int millisecondsTimeout)', 'void(TimeSpan timeout)') },
    'Task': { Delay: M('Task(int millisecondsDelay)') },
    'Environment': { NewLine: Prop('string'), Exit: M('void(int exitCode)'), TickCount: Prop('int'), TickCount64: Prop('long'), UserName: Prop('string'), MachineName: Prop('string'), ProcessorCount: Prop('int') },
    'Array': {
      Sort: M('void(T[] array)'), Reverse: M('void(T[] array)', 'void(T[] array, int index, int length)'),
      IndexOf: M('int(T[] array, T value)', 'int(T[] array, T value, int startIndex)'), LastIndexOf: M('int(T[] array, T value)'),
      Copy: M('void(T[] sourceArray, T[] destinationArray, int length)', 'void(T[] sourceArray, int sourceIndex, T[] destinationArray, int destinationIndex, int length)'),
      Fill: M('void(T[] array, T value)'), Resize: M('void(ref T[] array, int newSize)'),
      Clear: M('void(T[] array)', 'void(T[] array, int index, int length)'),
      Empty: M('T[]()')
    },
    'string': {
      Join: M('string(string separator, params string[] value)', 'string(string separator, params object[] values)', 'string(char separator, params string[] value)', 'string(char separator, params object[] values)', 'string(string separator, IEnumerable<T> values)', 'string(char separator, IEnumerable<T> values)'),
      IsNullOrEmpty: M('bool(string value)'), IsNullOrWhiteSpace: M('bool(string value)'),
      Format: M('string(string format, object arg0)', 'string(string format, object arg0, object arg1)', 'string(string format, object arg0, object arg1, object arg2)', 'string(string format, params object[] args)', 'string(IFormatProvider provider, string format, params object[] args)'),
      Concat: M('string(string str0, string str1)', 'string(string str0, string str1, string str2)', 'string(string str0, string str1, string str2, string str3)', 'string(object arg0)', 'string(object arg0, object arg1)', 'string(object arg0, object arg1, object arg2)', 'string(params string[] values)', 'string(params object[] args)', 'string(IEnumerable<T> values)'),
      Compare: M('int(string strA, string strB)', 'int(string strA, string strB, bool ignoreCase)', 'int(string strA, string strB, StringComparison comparisonType)'),
      Equals: M('bool(string a, string b)', 'bool(string a, string b, StringComparison comparisonType)'),
      Empty: Prop('string', false, '')
    },
    'char': {
      IsDigit: M('bool(char c)', 'bool(string s, int index)'), IsLetter: M('bool(char c)', 'bool(string s, int index)'), IsLetterOrDigit: M('bool(char c)', 'bool(string s, int index)'),
      IsUpper: M('bool(char c)', 'bool(string s, int index)'), IsLower: M('bool(char c)', 'bool(string s, int index)'), IsWhiteSpace: M('bool(char c)', 'bool(string s, int index)'),
      IsPunctuation: M('bool(char c)', 'bool(string s, int index)'), IsSymbol: M('bool(char c)'), IsNumber: M('bool(char c)'), IsSeparator: M('bool(char c)'), IsControl: M('bool(char c)'),
      IsAsciiDigit: M('bool(char c)'), IsAsciiLetter: M('bool(char c)'), IsVowel: undefined,
      ToUpper: M('char(char c)'), ToLower: M('char(char c)'), ToUpperInvariant: M('char(char c)'), ToLowerInvariant: M('char(char c)'),
      GetNumericValue: M('double(char c)', 'double(string s, int index)'),
      Parse: M('char(string s)'), TryParse: M('bool(string s, out char result)'), ToString: M('string(char c)'),
      MaxValue: Prop('char', false, 65535), MinValue: Prop('char', false, 0)
    },
    'bool': { Parse: M('bool(string value)'), TryParse: M('bool(string value, out bool result)'), TrueString: Prop('string', false, 'True'), FalseString: Prop('string', false, 'False') },
    'Random': { Shared: Prop('Random') },
    'DateTime': { Now: Prop('DateTime'), Today: Prop('DateTime'), UtcNow: Prop('DateTime'), Parse: M('DateTime(string s)'), DaysInMonth: M('int(int year, int month)'), IsLeapYear: M('bool(int year)') },
    'TimeSpan': { FromSeconds: M('TimeSpan(double value)'), FromMilliseconds: M('TimeSpan(double value)'), FromMinutes: M('TimeSpan(double value)'), Zero: Prop('TimeSpan') },
    'Stopwatch': { StartNew: M('Stopwatch()') },
    'CultureInfo': { InvariantCulture: Prop('CultureInfo'), CurrentCulture: Prop('CultureInfo', true), GetCultureInfo: M('CultureInfo(string name)'), DefaultThreadCurrentCulture: Prop('CultureInfo', true) },
    'Encoding': { UTF8: Prop('Encoding'), Unicode: Prop('Encoding'), ASCII: Prop('Encoding'), Default: Prop('Encoding') }
  };
  delete STATIC['char'].IsVowel;
  // int, long, double… : Parse / TryParse / MaxValue / MinValue
  NUMS.forEach(function (t) {
    var o = STATIC[t] = {
      Parse: M(t + '(string s)', t + '(string s, IFormatProvider provider)'),
      TryParse: M('bool(string s, out ' + t + ' result)', 'bool(string s, IFormatProvider provider, out ' + t + ' result)'),
      MaxValue: Prop(t, false, RANGES[t] ? (t === 'long' ? '9223372036854775807' : t === 'ulong' ? '18446744073709551615' : RANGES[t][1]) : t === 'double' ? Number.MAX_VALUE : t === 'float' ? 3.4028234663852886e38 : '79228162514264337593543950335'),
      MinValue: Prop(t, false, RANGES[t] ? (t === 'long' ? '-9223372036854775808' : RANGES[t][0]) : t === 'double' ? -Number.MAX_VALUE : t === 'float' ? -3.4028234663852886e38 : '-79228162514264337593543950335')
    };
    if (t === 'double' || t === 'float') {
      o.NaN = Prop(t, false, NaN); o.PositiveInfinity = Prop(t, false, Infinity); o.NegativeInfinity = Prop(t, false, -Infinity);
      o.Epsilon = Prop(t, false, t === 'double' ? 5e-324 : 1.401298464324817e-45);
      o.IsNaN = M('bool(' + t + ' d)'); o.IsInfinity = M('bool(' + t + ' d)'); o.IsPositiveInfinity = M('bool(' + t + ' d)'); o.IsNegativeInfinity = M('bool(' + t + ' d)'); o.IsFinite = M('bool(' + t + ' d)');
    }
    if (t === 'int' || t === 'long') { o.Abs = M(t + '(' + t + ' value)'); o.Max = M(t + '(' + t + ' x, ' + t + ' y)'); o.Min = M(t + '(' + t + ' x, ' + t + ' y)'); o.IsEvenInteger = M('bool(' + t + ' value)'); o.IsOddInteger = M('bool(' + t + ' value)'); }
  });
  // énumérations : membres constants
  Object.keys(ENUM_VALUES).forEach(function (e) {
    var o = STATIC[e] = {};
    Object.keys(ENUM_VALUES[e]).forEach(function (n) { o[n] = Prop(e, false, ENUM_VALUES[e][n]); });
  });
  STATIC['MathF'] = { PI: Prop('float', false, Math.fround(Math.PI)), Sqrt: M('float(float x)'), Abs: M('float(float x)'), Round: M('float(float x)', 'float(float x, int digits)'), Pow: M('float(float x, float y)') };
  STATIC['Char'] = STATIC['char'];
  T.STATIC = STATIC;

  // membres d'instance par catégorie ('T' = type d'élément)
  var COMMON = { ToString: M('string()'), Equals: M('bool(object obj)'), GetHashCode: M('int()'), GetType: M('Type()') };
  var LINQ = {
    Contains: M('bool(T value)'), Count: M('int()'), Sum: M('T()'), Max: M('T()'), Min: M('T()'), Average: M('double()'),
    First: M('T()'), Last: M('T()'), ToList: M('List<T>()'), ToArray: M('T[]()'), Reverse: M('IEnumerable<T>()'), Distinct: M('IEnumerable<T>()'),
    ElementAt: M('T(int index)'), Any: M('bool()'), Skip: M('IEnumerable<T>(int count)'), Take: M('IEnumerable<T>(int count)'), Order: M('IEnumerable<T>()'), OrderDescending: M('IEnumerable<T>()'), FirstOrDefault: M('T()'), LastOrDefault: M('T()')
  };
  function ext(base, more) { var o = {}; var k; for (k in base) o[k] = base[k]; for (k in more) o[k] = more[k]; return o; }
  var INSTANCE = {
    'string': ext(COMMON, ext(LINQ, {
      Length: Prop('int'),
      ToUpper: M('string()'), ToLower: M('string()'), ToUpperInvariant: M('string()'), ToLowerInvariant: M('string()'),
      Trim: M('string()', 'string(char trimChar)', 'string(params char[] trimChars)'), TrimStart: M('string()', 'string(char trimChar)', 'string(params char[] trimChars)'), TrimEnd: M('string()', 'string(char trimChar)', 'string(params char[] trimChars)'),
      Contains: M('bool(string value)', 'bool(char value)', 'bool(string value, StringComparison comparisonType)', 'bool(char value, StringComparison comparisonType)'),
      StartsWith: M('bool(string value)', 'bool(char value)', 'bool(string value, StringComparison comparisonType)'), EndsWith: M('bool(string value)', 'bool(char value)', 'bool(string value, StringComparison comparisonType)'),
      IndexOf: M('int(char value)', 'int(string value)', 'int(char value, int startIndex)', 'int(string value, int startIndex)', 'int(string value, StringComparison comparisonType)', 'int(char value, StringComparison comparisonType)', 'int(string value, int startIndex, int count)'),
      LastIndexOf: M('int(char value)', 'int(string value)', 'int(char value, int startIndex)', 'int(string value, int startIndex)'),
      IndexOfAny: M('int(char[] anyOf)'),
      Substring: M('string(int startIndex)', 'string(int startIndex, int length)'),
      Replace: M('string(string oldValue, string newValue)', 'string(char oldChar, char newChar)', 'string(string oldValue, string newValue, StringComparison comparisonType)'),
      Split: M('string[](char separator, StringSplitOptions options = None)', 'string[](params char[] separator)', 'string[](char[] separator, StringSplitOptions options)', 'string[](string separator, StringSplitOptions options = None)', 'string[](string[] separator, StringSplitOptions options)', 'string[](char separator, int count, StringSplitOptions options = None)'),
      Insert: M('string(int startIndex, string value)'), Remove: M('string(int startIndex)', 'string(int startIndex, int count)'),
      PadLeft: M('string(int totalWidth)', 'string(int totalWidth, char paddingChar)'), PadRight: M('string(int totalWidth)', 'string(int totalWidth, char paddingChar)'),
      ToCharArray: M('char[]()', 'char[](int startIndex, int length)'),
      Equals: M('bool(string value)', 'bool(object obj)', 'bool(string value, StringComparison comparisonType)'),
      CompareTo: M('int(string strB)', 'int(object value)'),
      Count: M('int()'), Reverse: M('IEnumerable<char>()')
    })),
    'Array': ext(COMMON, ext(LINQ, { Length: Prop('int'), Rank: Prop('int'), GetLength: M('int(int dimension)'), GetUpperBound: M('int(int dimension)'), GetLowerBound: M('int(int dimension)'), Clone: M('object()'), CopyTo: M('void(T[] array, int index)'), LongLength: Prop('long') })),
    'List': ext(COMMON, ext(LINQ, {
      Count: Prop('int'), Capacity: Prop('int', true),
      Add: M('void(T item)'), AddRange: M('void(IEnumerable<T> collection)'), Insert: M('void(int index, T item)'), InsertRange: M('void(int index, IEnumerable<T> collection)'),
      Remove: M('bool(T item)'), RemoveAt: M('void(int index)'), RemoveRange: M('void(int index, int count)'), Clear: M('void()'),
      Contains: M('bool(T item)'), IndexOf: M('int(T item)', 'int(T item, int index)'), LastIndexOf: M('int(T item)'),
      Sort: M('void()'), Reverse: M('void()', 'void(int index, int count)'), ToArray: M('T[]()'), GetRange: M('List<T>(int index, int count)'),
      CopyTo: M('void(T[] array)')
    })),
    'IEnumerable': ext(COMMON, LINQ),
    'ConsoleKeyInfo': ext(COMMON, { Key: Prop('ConsoleKey'), KeyChar: Prop('char'), Modifiers: Prop('ConsoleModifiers') }),
    'DateTime': ext(COMMON, {
      Year: Prop('int'), Month: Prop('int'), Day: Prop('int'), Hour: Prop('int'), Minute: Prop('int'), Second: Prop('int'), Millisecond: Prop('int'), DayOfWeek: Prop('DayOfWeek'), DayOfYear: Prop('int'), Date: Prop('DateTime'), Ticks: Prop('long'),
      ToString: M('string()', 'string(string format)', 'string(string format, IFormatProvider provider)'), ToShortDateString: M('string()'), ToLongDateString: M('string()'), ToShortTimeString: M('string()'), ToLongTimeString: M('string()'),
      AddDays: M('DateTime(double value)'), AddHours: M('DateTime(double value)'), AddMinutes: M('DateTime(double value)'), AddSeconds: M('DateTime(double value)'), AddMilliseconds: M('DateTime(double value)'), AddMonths: M('DateTime(int months)'), AddYears: M('DateTime(int value)'),
      Subtract: M('TimeSpan(DateTime value)')
    }),
    'TimeSpan': ext(COMMON, {
      TotalSeconds: Prop('double'), TotalMilliseconds: Prop('double'), TotalMinutes: Prop('double'), TotalHours: Prop('double'), TotalDays: Prop('double'),
      Days: Prop('int'), Hours: Prop('int'), Minutes: Prop('int'), Seconds: Prop('int'), Milliseconds: Prop('int'), Ticks: Prop('long'),
      ToString: M('string()', 'string(string format)')
    }),
    'Random': ext(COMMON, { Next: M('int()', 'int(int maxValue)', 'int(int minValue, int maxValue)'), NextDouble: M('double()'), NextInt64: M('long()', 'long(long maxValue)', 'long(long minValue, long maxValue)'), NextSingle: M('float()') }),
    'Stopwatch': ext(COMMON, { Start: M('void()'), Stop: M('void()'), Reset: M('void()'), Restart: M('void()'), ElapsedMilliseconds: Prop('long'), Elapsed: Prop('TimeSpan'), IsRunning: Prop('bool'), ElapsedTicks: Prop('long') }),
    'Exception': ext(COMMON, { Message: Prop('string'), StackTrace: Prop('string'), InnerException: Prop('Exception'), Source: Prop('string') }),
    'Type': ext(COMMON, { Name: Prop('string'), FullName: Prop('string') }),
    'Task': ext(COMMON, { Wait: M('void()') }),
    'CultureInfo': ext(COMMON, { Name: Prop('string') }),
    'Encoding': ext(COMMON, {}),
    'object': COMMON,
    'number': ext(COMMON, { ToString: M('string()', 'string(string format)', 'string(IFormatProvider provider)', 'string(string format, IFormatProvider provider)'), CompareTo: M('int(T value)', 'int(object value)'), Equals: M('bool(T obj)', 'bool(object obj)') }),
    'char': ext(COMMON, { CompareTo: M('int(char value)'), Equals: M('bool(char obj)', 'bool(object obj)'), ToString: M('string()', 'string(IFormatProvider provider)') }),
    'bool': ext(COMMON, { CompareTo: M('int(bool value)'), Equals: M('bool(bool obj)', 'bool(object obj)') }),
    'enum': ext(COMMON, { HasFlag: M('bool(T flag)'), CompareTo: M('int(object target)') }),
    'nullable': ext(COMMON, { HasValue: Prop('bool'), Value: Prop('T'), GetValueOrDefault: M('T()') })
  };
  T.INSTANCE = INSTANCE;

  // catégorie d'instance d'un type + type des « T »
  T.instanceCategory = function (t) {
    if (t === 'string') return { cat: 'string', elem: 'char', owner: 'string' };
    if (T.isArray(t)) return { cat: 'Array', elem: T.elemOf(t), owner: 'Array' };
    if (T.isList(t)) return { cat: 'List', elem: T.genArg(t), owner: 'List' };
    if (T.isSeq(t)) return { cat: 'IEnumerable', elem: T.genArg(t), owner: 'IEnumerable' };
    if (T.isNullable(t)) return { cat: 'nullable', elem: t.slice(0, -1), owner: 'Nullable' };
    if (t === 'char') return { cat: 'char', elem: 'char', owner: 'char' };
    if (t === 'bool') return { cat: 'bool', elem: 'bool', owner: 'bool' };
    if (NUMERIC[t]) return { cat: 'number', elem: t, owner: t };
    if (T.isEnum(t)) return { cat: 'enum', elem: t, owner: t };
    if (T.isException(t)) return { cat: 'Exception', elem: null, owner: 'Exception' };
    if (INSTANCE[t]) return { cat: t, elem: null, owner: t };
    return { cat: 'object', elem: null, owner: 'object' };
  };
  // remplace T par le type d'élément
  T.subst = function (t, elem) {
    if (!elem || t.indexOf('T') < 0) return t;
    return t.replace(/\bT\b/g, elem);
  };

  // type canonique à partir d'un nom écrit (sans tableau) ; null si inconnu
  T.fromName = function (name, args) {
    if (name.slice(0, 7) === 'System.') {
      var rest = name.slice(7);
      var lastDot = rest.lastIndexOf('.');
      if (lastDot >= 0) { var ns = 'System.' + rest.slice(0, lastDot); if (NAMESPACES[ns]) name = rest.slice(lastDot + 1); }
      else name = rest;
    }
    if (ALIASES[name]) name = ALIASES[name];
    if (CS.PREDEF_TYPES && CS.PREDEF_TYPES[name]) return args.length ? null : name;
    if (name === 'List' && args.length === 1) return 'List<' + args[0] + '>';
    if (name === 'IEnumerable' && args.length === 1) return 'IEnumerable<' + args[0] + '>';
    if (args.length) return null;
    if (ENUM_VALUES[name] || STRUCTS[name] || REFTYPES[name] || EXCEPTIONS.hasOwnProperty(name)) return name;
    return null;
  };
})();
