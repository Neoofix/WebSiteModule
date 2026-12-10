// =====================================================================
//  Moteur C# du site — bibliothèque d'exécution : valeurs (tableaux, listes,
//  exceptions .NET), conversions, et implémentation des membres intégrés.
//  CS.rt  (utilisé par le code généré par 13-cs-runtime.js)
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};
  var R = CS.rt = {};
  var F = function () { return CS.fmt; };
  var T = function () { return CS.types; };

  // ---------- exceptions ----------
  function CSException(type, message, extra) {
    this.type = type; this.message = message;
    if (extra) for (var k in extra) this[k] = extra[k];
  }
  CSException.prototype.isCS = true;
  R.CSException = CSException;
  R.ex = function (type, message, extra) {
    var full = type.indexOf('.') >= 0 ? type : CS.types.exceptionFullName(type);
    return new CSException(full, message, extra);
  };
  var MSG = {
    idx: 'Index was outside the bounds of the array.',
    nre: 'Object reference not set to an instance of an object.',
    div: 'Attempted to divide by zero.',
    listIdx: 'Index was out of range. Must be non-negative and less than the size of the collection. (Parameter \'index\')',
    empty: 'Sequence contains no elements'
  };
  R.MSG = MSG;
  R.nre = function () { return R.ex('NullReferenceException', MSG.nre); };
  R.defaultMessage = function (type) {
    var short = type.replace(/^.*\./, '');
    var m = {
      Exception: 'Exception of type \'System.Exception\' was thrown.', ArgumentException: 'Value does not fall within the expected range.',
      ArgumentOutOfRangeException: 'Specified argument was out of the range of valid values.', ArgumentNullException: 'Value cannot be null.',
      FormatException: 'One of the identified items was in an invalid format.', DivideByZeroException: MSG.div, OverflowException: 'Arithmetic operation resulted in an overflow.',
      IndexOutOfRangeException: MSG.idx, InvalidOperationException: 'Operation is not valid due to the current state of the object.', NullReferenceException: MSG.nre,
      InvalidCastException: 'Specified cast is not valid.', NotImplementedException: 'The method or operation is not implemented.', NotSupportedException: 'Specified method is not supported.',
      ArithmeticException: 'Overflow or underflow in the arithmetic operation.', KeyNotFoundException: 'The given key was not present in the dictionary.', SystemException: 'System error.'
    };
    return m[short] || 'Exception of type \'' + type + '\' was thrown.';
  };

  // ---------- valeurs composées ----------
  function Arr(elemType, data, dims) { this.elemType = elemType; this.data = data; this.dims = dims; }
  R.Arr = Arr;
  function List(elemType, items) { this.elemType = elemType; this.items = items || []; this.ver = 0; }
  R.List = List;
  function Box(t, v) { this.$box = t; this.v = v; }
  R.Box = Box;

  R.defaultOf = function (t) {
    var Ty = T();
    if (t === 'long' || t === 'ulong') return BigInt(0);
    if (Ty.NUMERIC[t] || Ty.isEnum(t)) return 0;
    if (t === 'bool') return false;
    if (Ty.isTuple(t)) return Ty.tupleElems(t).map(function (e) { return R.defaultOf(e.type); });
    if (t === 'DateTime') return { $t: 'DateTime', ms: -62135596800000 };
    if (t === 'TimeSpan') return { $t: 'TimeSpan', ms: 0 };
    if (t === 'ConsoleKeyInfo') return { $t: 'ConsoleKeyInfo', keyChar: 0, key: 0 };
    return null;
  };
  R.newArr = function (elemType, sizes) {
    var dims = sizes.map(function (s) { s = Number(s); if (s < 0) throw R.ex('OverflowException', 'Arithmetic operation resulted in an overflow.'); return s; });
    var n = dims.reduce(function (a, b) { return a * b; }, 1);
    if (n > 50000000) throw R.ex('OutOfMemoryException', 'Array dimensions exceeded supported range.');
    var d = R.defaultOf(elemType), data = new Array(n);
    if (d !== null && typeof d === 'object') { for (var i = 0; i < n; i++) data[i] = R.defaultOf(elemType); }
    else data.fill(d);
    return new Arr(elemType, data, dims);
  };
  // initialiseur imbriqué → tableau (rang 1 ou plus)
  R.arrInit = function (elemType, rank, nested) {
    if (rank === 1) return new Arr(elemType, nested, [nested.length]);
    var dims = [], cur = nested;
    for (var r = 0; r < rank; r++) { dims.push(cur.length); cur = cur[0] || []; }
    var data = [];
    (function flat(x, depth) { if (depth === rank) data.push(x); else x.forEach(function (y) { flat(y, depth + 1); }); })(nested, 0);
    return new Arr(elemType, data, dims);
  };
  R.ag = function (a, i) {
    if (a === null) throw R.nre();
    if (typeof i === 'bigint') i = Number(i);
    if (i < 0 || i >= a.data.length || a.dims.length !== 1) { if (a.dims.length !== 1) return R.agN(a, [i]); throw R.ex('IndexOutOfRangeException', MSG.idx, { oor: { kind: 'array', index: i, length: a.data.length } }); }
    return a.data[i];
  };
  R.as = function (a, i, v) {
    if (a === null) throw R.nre();
    if (typeof i === 'bigint') i = Number(i);
    if (i < 0 || i >= a.data.length) throw R.ex('IndexOutOfRangeException', MSG.idx, { oor: { kind: 'array', index: i, length: a.data.length } });
    a.data[i] = v;
    return v;
  };
  R.flatIndex = function (a, idx) {
    if (a === null) throw R.nre();
    var k = 0;
    for (var d = 0; d < a.dims.length; d++) {
      var i = Number(idx[d]);
      if (i < 0 || i >= a.dims[d]) throw R.ex('IndexOutOfRangeException', MSG.idx, { oor: { kind: 'array2d', index: i, length: a.dims[d], dim: d, rank: a.dims.length } });
      k = k * a.dims[d] + i;
    }
    return k;
  };
  R.agN = function (a, idx) { return a.data[R.flatIndex(a, idx)]; };
  R.asN = function (a, idx, v) { a.data[R.flatIndex(a, idx)] = v; return v; };
  R.lg = function (l, i) {
    if (l === null) throw R.nre();
    if (i < 0 || i >= l.items.length) throw R.ex('ArgumentOutOfRangeException', MSG.listIdx, { oor: { kind: 'list', index: i, length: l.items.length } });
    return l.items[i];
  };
  R.ls = function (l, i, v) {
    if (l === null) throw R.nre();
    if (i < 0 || i >= l.items.length) throw R.ex('ArgumentOutOfRangeException', MSG.listIdx, { oor: { kind: 'list', index: i, length: l.items.length } });
    l.items[i] = v; l.ver++;
    return v;
  };
  R.sc = function (s, i) {
    if (s === null) throw R.nre();
    if (i < 0 || i >= s.length) throw R.ex('IndexOutOfRangeException', MSG.idx, { oor: { kind: 'string', index: i, length: s.length } });
    return s.charCodeAt(i);
  };
  R.nn = function (v) { if (v === null || v === undefined) throw R.nre(); return v; };
  R.s = function (v) { return v === null || v === undefined ? '' : v; };

  // ---------- arithmétique ----------
  R.idiv = function (a, b) {
    if (b === 0) throw R.ex('DivideByZeroException', MSG.div);
    if (a === -2147483648 && b === -1) throw R.ex('OverflowException', 'Arithmetic operation resulted in an overflow.');
    return (a / b) | 0;
  };
  R.imod = function (a, b) {
    if (b === 0) throw R.ex('DivideByZeroException', MSG.div);
    if (b === -1) return 0;
    return a % b;
  };
  R.udiv = function (a, b) { if (b === 0) throw R.ex('DivideByZeroException', MSG.div); return Math.floor(a / b) >>> 0; };
  R.umod = function (a, b) { if (b === 0) throw R.ex('DivideByZeroException', MSG.div); return a % b; };
  var BZ = BigInt(0);
  R.ldiv = function (a, b) { if (b === BZ) throw R.ex('DivideByZeroException', MSG.div); return BigInt.asIntN(64, a / b); };
  R.lmod = function (a, b) { if (b === BZ) throw R.ex('DivideByZeroException', MSG.div); return a % b; };
  R.uldiv = function (a, b) { if (b === BZ) throw R.ex('DivideByZeroException', MSG.div); return a / b; };
  R.mdiv = function (a, b) { if (b === 0) throw R.ex('DivideByZeroException', MSG.div); return a / b; };
  R.mmod = function (a, b) { if (b === 0) throw R.ex('DivideByZeroException', MSG.div); return a % b; };
  // double → entier (saturation comme .NET 9+)
  R.d2i = function (x, lo, hi) {
    if (x !== x) return 0;
    x = Math.trunc(x);
    if (x < lo) return lo; if (x > hi) return hi;
    return x;
  };
  var LMIN = BigInt('-9223372036854775808'), LMAX = BigInt('9223372036854775807'), ULMAX = BigInt('18446744073709551615');
  R.d2l = function (x) {
    if (x !== x) return BZ;
    if (x <= -9223372036854775808) return LMIN;
    if (x >= 9223372036854775807) return LMAX;
    return BigInt(Math.trunc(x));
  };
  R.d2ul = function (x) {
    if (x !== x || x <= 0) return BZ;
    if (x >= 18446744073709551615) return ULMAX;
    return BigInt(Math.trunc(x));
  };

  // ---------- conversion vers object ----------
  R.box = function (v, t) {
    if (v === null || v === undefined) return null;
    if (v instanceof Box) return v;
    var Ty = T();
    if (Ty.isValueType(t)) {
      if (Ty.isNullable(t)) t = t.slice(0, -1);
      return new Box(t, v);
    }
    return v;
  };
  R.runtimeType = function (v) {
    if (v === null || v === undefined) return 'null';
    if (v instanceof Box) return v.$box;
    if (typeof v === 'string') return 'string';
    if (v instanceof Arr) return CS.types.arrayOf(v.elemType, v.dims.length);
    if (v instanceof List) return 'List<' + v.elemType + '>';
    if (v instanceof CSException) return v.type.replace(/^.*\./, '');
    if (v instanceof R.Random) return 'Random';
    if (v.$t) return v.$t;
    if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'double';
    if (typeof v === 'boolean') return 'bool';
    if (typeof v === 'bigint') return 'long';
    return 'object';
  };
  R.unbox = function (o, t) {
    if (o === null) {
      if (T().isValueType(t) && !T().isNullable(t)) throw R.nre();
      return null;
    }
    var u = T().isNullable(t) ? t.slice(0, -1) : t;
    if (o instanceof Box) {
      if (o.$box === u || T().same(o.$box, u)) return o.v;
      throw R.ex('InvalidCastException', 'Unable to cast object of type \'' + T().clrName(o.$box) + '\' to type \'' + T().clrName(u) + '\'.');
    }
    var rt = R.runtimeType(o);
    if (T().isValueType(u) || (u !== 'object' && !T().same(rt, u) && !(T().isException(u) && T().isException(rt) && T().isExceptionSubclass(rt, u)))) {
      if (u !== 'object') throw R.ex('InvalidCastException', 'Unable to cast object of type \'' + T().clrName(rt) + '\' to type \'' + T().clrName(u) + '\'.');
    }
    return o;
  };

  // ---------- affichage ----------
  R.toStrSlow = function (v, t, cul) {
    var Ty = T();
    if (v === null || v === undefined) return '';
    if (Ty.isNullable(t)) return CS.fmt.toStr(v, t.slice(0, -1), cul);
    if (t === 'object' || v instanceof Box) {
      if (v instanceof Box) return CS.fmt.toStr(v.v, v.$box, cul);
      return R.toStrSlow(v, R.runtimeType(v), cul);
    }
    if (Ty.isEnum(t)) { var nm = Ty.ENUM_NAMES[t][v]; return nm !== undefined ? nm : String(v); }
    if (Ty.isTuple(t)) {
      var el = Ty.tupleElems(t);
      return '(' + v.map(function (x, i) { return CS.fmt.toStr(x, el[i] ? el[i].type : 'object', cul); }).join(', ') + ')';
    }
    if (v instanceof Arr || v instanceof List) return Ty.clrName(v instanceof Arr ? Ty.arrayOf(v.elemType, v.dims.length) : 'List<' + v.elemType + '>');
    if (v instanceof CSException) return v.type + ': ' + v.message;
    if (v instanceof R.Random) return 'System.Random';
    if (v.$t === 'DateTime') return CS.fmt.formatDate(v.ms, null, cul);
    if (v.$t === 'TimeSpan') return CS.fmt.formatTimeSpan(v.ms);
    if (v.$t === 'ConsoleKeyInfo') return 'System.ConsoleKeyInfo';
    if (v.$t === 'Stopwatch') return 'System.Diagnostics.Stopwatch';
    if (v.$t === 'Type') return v.full;
    if (v.$t === 'CultureInfo') return v.name;
    if (v.$t === 'Task') return 'System.Threading.Tasks.Task';
    if (v.$t === 'Encoding') return 'System.Text.UTF8Encoding+UTF8EncodingSealed';
    if (typeof v === 'string') return v;
    if (typeof v === 'boolean') return v ? 'True' : 'False';
    if (typeof v === 'bigint') return v.toString();
    if (typeof v === 'number') return CS.fmt.formatDouble(v, cul, false);
    return String(v);
  };
  // ToString(format) d'une valeur
  R.fmtv = function (v, t, format, cul) {
    var Ty = T();
    if (v instanceof Box) { t = v.$box; v = v.v; }
    if (format === null || format === undefined || format === '') return CS.fmt.toStr(v, t, cul);
    if (Ty.isNullable(t)) { if (v === null) return ''; t = t.slice(0, -1); }
    if (Ty.NUMERIC[t] && t !== 'char') return CS.fmt.formatNumber(v, t, format, cul);
    if (t === 'DateTime') return CS.fmt.formatDate(v.ms, format, cul);
    if (t === 'TimeSpan') return CS.fmt.formatTimeSpan(v.ms, format);
    if (Ty.isEnum(t) && (format === 'D' || format === 'd')) return String(v);
    return CS.fmt.toStr(v, t, cul);
  };
  // texte lisible pour le pas à pas (valeurs des variables)
  R.display = function (v, t, depth) {
    var Ty = T();
    depth = depth || 0;
    if (v === undefined) return '(non assignée)';
    if (v === null) return 'null';
    if (v instanceof Box) return R.display(v.v, v.$box, depth);
    if (t === 'string') return '"' + v + '"';
    if (t === 'char') return '\'' + String.fromCharCode(v) + '\'';
    if (t === 'bool') return v ? 'true' : 'false';
    if (v instanceof Arr) {
      if (depth > 1) return '[…]';
      var et = v.elemType, items = v.data.slice(0, 50).map(function (x) { return R.display(x, et, depth + 1); });
      if (v.dims.length === 2) {
        var rows = [];
        for (var r = 0; r < v.dims[0] && r < 20; r++) rows.push('[' + v.data.slice(r * v.dims[1], (r + 1) * v.dims[1]).map(function (x) { return R.display(x, et, depth + 1); }).join(', ') + ']');
        return '[' + rows.join(', ') + ']';
      }
      return '[' + items.join(', ') + (v.data.length > 50 ? ', …' : '') + ']';
    }
    if (v instanceof List) {
      if (depth > 1) return '[…]';
      var et2 = v.elemType;
      return '[' + v.items.slice(0, 50).map(function (x) { return R.display(x, et2, depth + 1); }).join(', ') + (v.items.length > 50 ? ', …' : '') + ']';
    }
    if (Ty.isTuple(t)) {
      var el = Ty.tupleElems(t);
      return '(' + v.map(function (x, i) { return R.display(x, el[i] ? el[i].type : 'object', depth + 1); }).join(', ') + ')';
    }
    if (t === 'ConsoleKeyInfo') return 'Key=' + (Ty.ENUM_NAMES.ConsoleKey[v.key] || v.key) + ', KeyChar=\'' + String.fromCharCode(v.keyChar) + '\'';
    return R.toStrSlow(v, t, R.culture);
  };

  // ---------- comparaison / égalité ----------
  var collator = null;
  R.cmpStr = function (a, b) {
    if (a === b) return 0;
    if (a === null) return -1;
    if (b === null) return 1;
    if (!collator) { try { collator = new Intl.Collator('fr-CH'); } catch (e) { collator = { compare: function (x, y) { return x < y ? -1 : x > y ? 1 : 0; } }; } }
    var c = collator.compare(a, b);
    if (c === 0 && a !== b) c = a < b ? -1 : 1;
    return c < 0 ? -1 : c > 0 ? 1 : 0;
  };
  R.compare = function (a, b, t) {
    if (t === 'string') return R.cmpStr(a, b);
    if (a instanceof Box) { a = a.v; b = b instanceof Box ? b.v : b; }
    if (typeof a === 'boolean') return a === b ? 0 : a ? 1 : -1;
    if (a !== a) return b !== b ? 0 : -1;
    if (b !== b) return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  };
  R.equals = function (a, b) {
    if (a instanceof Box && b instanceof Box) return a.$box === b.$box && R.equals(a.v, b.v);
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every(function (x, i) { return R.equals(x, b[i]); });
    if (a && b && a.$t && a.$t === b.$t) { if (a.$t === 'DateTime' || a.$t === 'TimeSpan') return a.ms === b.ms; if (a.$t === 'ConsoleKeyInfo') return a.key === b.key && a.keyChar === b.keyChar; }
    if (typeof a === 'number' && typeof b === 'number' && a !== a && b !== b) return true;
    return a === b;
  };

  // ---------- Random (algorithme .NET avec graine) ----------
  function Random(seed) {
    if (seed === undefined || seed === null) { this.native = true; return; }
    var MBIG = 2147483647, MSEED = 161803398;
    var sa = this.sa = new Array(56).fill(0);
    var subtraction = (seed === -2147483648) ? 2147483647 : Math.abs(seed);
    var mj = MSEED - subtraction, mk = 1, ii;
    sa[55] = mj;
    for (var i = 1; i < 55; i++) {
      ii = (21 * i) % 55;
      sa[ii] = mk;
      mk = mj - mk; if (mk < 0) mk += MBIG;
      mj = sa[ii];
    }
    for (var k = 1; k < 5; k++) for (var j = 1; j < 56; j++) {
      sa[j] -= sa[1 + (j + 30) % 55];
      if (sa[j] < 0) sa[j] += MBIG;
    }
    this.inext = 0; this.inextp = 21;
  }
  Random.prototype.internalSample = function () {
    var a = this.inext, b = this.inextp;
    if (++a >= 56) a = 1;
    if (++b >= 56) b = 1;
    var r = this.sa[a] - this.sa[b];
    if (r === 2147483647) r--;
    if (r < 0) r += 2147483647;
    this.sa[a] = r; this.inext = a; this.inextp = b;
    return r;
  };
  Random.prototype.sample = function () { return this.native ? Math.random() : this.internalSample() * (1.0 / 2147483647); };
  Random.prototype.next0 = function () { return this.native ? Math.floor(Math.random() * 2147483647) : this.internalSample(); };
  Random.prototype.next1 = function (max) {
    if (max < 0) throw R.ex('ArgumentOutOfRangeException', '\'maxValue\' must be a non-negative value. (Parameter \'maxValue\')\nActual value was ' + max + '.');
    return Math.floor(this.sample() * max) | 0;
  };
  Random.prototype.next2 = function (min, max) {
    if (min > max) throw R.ex('ArgumentOutOfRangeException', '\'minValue\' cannot be greater than maxValue. (Parameter \'minValue\')');
    var range = max - min;
    if (!this.native && range > 2147483647) {
      // échantillon pour grands intervalles
      var result = this.internalSample();
      if (this.internalSample() % 2 === 0) result = -result;
      var d = (result + 2147483646) / (2 * 2147483647 - 1);
      return Math.floor(d * range) + min;
    }
    return Math.floor(this.sample() * range) + min;
  };
  R.Random = Random;
  R.newRandom = function (seed) {
    if (seed === undefined && R.seed !== undefined && R.seed !== null) return new Random((R.seed + (R.seedCount = (R.seedCount || 0) + 1)) | 0);
    return new Random(seed);
  };
  R.shared = null;
  R.sharedRandom = function () {
    if (!R.shared) R.shared = (R.seed !== undefined && R.seed !== null) ? new Random(R.seed | 0) : new Random();
    return R.shared;
  };

  // ---------- chaînes ----------
  R.upper = function (s) {
    if (/^[\x00-\x7f]*$/.test(s)) return s.toUpperCase();
    var out = '';
    for (var i = 0; i < s.length; i++) { var c = s[i], u = c.toUpperCase(); out += u.length === 1 ? u : c; }
    return out;
  };
  R.lower = function (s) {
    if (/^[\x00-\x7f]*$/.test(s)) return s.toLowerCase();
    var out = '';
    for (var i = 0; i < s.length; i++) { var c = s[i], u = c.toLowerCase(); out += u.length === 1 ? u : c; }
    return out;
  };
  R.cUpper = function (c) { var u = String.fromCharCode(c).toUpperCase(); return u.length === 1 ? u.charCodeAt(0) : c; };
  R.cLower = function (c) { var u = String.fromCharCode(c).toLowerCase(); return u.length === 1 ? u.charCodeAt(0) : c; };
  function trimChars(s, chars, start, end) {
    var set = chars, a = 0, b = s.length;
    if (start) while (a < b && set.indexOf(s[a]) >= 0) a++;
    if (end) while (b > a && set.indexOf(s[b - 1]) >= 0) b--;
    return s.slice(a, b);
  }
  var WS = ' \t\n\r\v\f                 　\u0085';
  R.WS = WS;
  function aoor(param, msg) { return R.ex('ArgumentOutOfRangeException', msg + ' (Parameter \'' + param + '\')'); }
  R.aoor = aoor;
  R.substring = function (s, start, len) {
    R.nn(s);
    var so = { kind: 'string', method: 'Substring', index: start, count: len, length: s.length };
    if (start < 0) throw R.ex('ArgumentOutOfRangeException', 'StartIndex cannot be less than zero. (Parameter \'startIndex\')', { oor: so });
    if (start > s.length) throw R.ex('ArgumentOutOfRangeException', 'startIndex cannot be larger than length of string. (Parameter \'startIndex\')', { oor: so });
    if (len === undefined) return s.slice(start);
    if (len < 0) throw R.ex('ArgumentOutOfRangeException', 'Length cannot be less than zero. (Parameter \'length\')', { oor: so });
    if (start + len > s.length) throw R.ex('ArgumentOutOfRangeException', 'Index and length must refer to a location within the string. (Parameter \'length\')', { oor: so });
    return s.substr(start, len);
  };
  R.split = function (s, seps, options, count) {
    R.nn(s);
    var parts;
    if (!seps || seps.length === 0 || (seps.length === 1 && (seps[0] === null || seps[0] === ''))) {
      if (seps && seps.length === 1 && seps[0] === '') parts = [s];
      else {
        parts = []; var cur = '';
        for (var i = 0; i < s.length; i++) { if (WS.indexOf(s[i]) >= 0) { parts.push(cur); cur = ''; } else cur += s[i]; }
        parts.push(cur);
      }
    } else {
      parts = []; var start = 0, j = 0;
      while (j <= s.length) {
        var hit = null;
        for (var k = 0; k < seps.length; k++) { var sp = seps[k]; if (sp && s.substr(j, sp.length) === sp) { hit = sp; break; } }
        if (hit !== null && j < s.length) { parts.push(s.slice(start, j)); j += hit.length; start = j; continue; }
        j++;
      }
      parts.push(s.slice(start));
    }
    options = options || 0;
    if (options & 2) parts = parts.map(function (p) { return p.trim(); });
    if (options & 1) parts = parts.filter(function (p) { return p !== ''; });
    if (count !== undefined && count !== null && parts.length > count) {
      if (count <= 0) parts = [];
      else {
        // recolle le reste (approximation)
        var head = parts.slice(0, count - 1), rest = parts.slice(count - 1).join(seps && seps[0] ? seps[0] : ' ');
        parts = head.concat([rest]);
      }
    }
    return new Arr('string', parts, [parts.length]);
  };
  R.replace = function (s, a, b) {
    R.nn(s);
    if (a === null) throw R.ex('ArgumentNullException', 'Value cannot be null. (Parameter \'oldValue\')');
    if (a === '') throw R.ex('ArgumentException', 'String cannot be of zero length. (Parameter \'oldValue\')');
    return s.split(a).join(b === null ? '' : b);
  };
  R.pad = function (s, w, c, left) {
    R.nn(s);
    if (w < 0) throw R.ex('ArgumentOutOfRangeException', 'totalWidth (\'' + w + '\') must be a non-negative value. (Parameter \'totalWidth\')\nActual value was ' + w + '.');
    if (s.length >= w) return s;
    var p = new Array(w - s.length + 1).join(c);
    return left ? p + s : s + p;
  };
  R.insert = function (s, i, v) {
    R.nn(s);
    if (v === null) throw R.ex('ArgumentNullException', 'Value cannot be null. (Parameter \'value\')');
    if (i < 0 || i > s.length) throw R.ex('ArgumentOutOfRangeException', 'startIndex (\'' + i + '\') must be less than or equal to \'' + s.length + '\'. (Parameter \'startIndex\')\nActual value was ' + i + '.');
    return s.slice(0, i) + v + s.slice(i);
  };
  R.remove = function (s, i, n) {
    R.nn(s);
    if (i < 0) throw aoor('startIndex', 'StartIndex cannot be less than zero.');
    if (n === undefined) {
      if (i > s.length) throw aoor('startIndex', 'startIndex cannot be larger than length of string.');
      return s.slice(0, i);
    }
    if (n < 0) throw aoor('count', 'Count cannot be less than zero.');
    if (i + n > s.length) throw aoor('count', 'Index and count must refer to a location within the string.');
    return s.slice(0, i) + s.slice(i + n);
  };
  R.trim = function (s, chars, start, end) {
    R.nn(s);
    if (chars === undefined || chars === null || chars.length === 0) return trimChars(s, WS, start, end);
    return trimChars(s, chars, start, end);
  };
  function ignoreCase(cmp) { return cmp === 1 || cmp === 3 || cmp === 5; }
  R.contains = function (s, v, cmp) {
    R.nn(s);
    if (v === null) throw R.ex('ArgumentNullException', 'Value cannot be null. (Parameter \'value\')');
    if (ignoreCase(cmp)) return R.upper(s).indexOf(R.upper(v)) >= 0;
    return s.indexOf(v) >= 0;
  };
  R.indexOf = function (s, v, start, cmp) {
    R.nn(s);
    if (start === undefined || start === null) start = 0;
    if (start < 0 || start > s.length) throw aoor('startIndex', 'Index was out of range. Must be non-negative and less than or equal to the size of the collection.');
    if (ignoreCase(cmp)) return R.upper(s).indexOf(R.upper(v), start);
    return s.indexOf(v, start);
  };
  R.startsWith = function (s, v, cmp) { R.nn(s); if (ignoreCase(cmp)) return R.upper(s).indexOf(R.upper(v)) === 0; return s.slice(0, v.length) === v; };
  R.endsWith = function (s, v, cmp) { R.nn(s); if (ignoreCase(cmp)) { s = R.upper(s); v = R.upper(v); } return v.length <= s.length && s.slice(s.length - v.length) === v; };
  R.strEquals = function (a, b, cmp) { if (ignoreCase(cmp)) return a !== null && b !== null ? R.upper(a) === R.upper(b) : a === b; return a === b; };

  // ---------- listes ----------
  R.listFrom = function (elemType, src) {
    return new List(elemType, R.seq(src).slice());
  };
  R.seq = function (v) {
    if (v === null || v === undefined) throw R.ex('ArgumentNullException', 'Value cannot be null. (Parameter \'source\')');
    if (v instanceof Arr) return v.data;
    if (v instanceof List) return v.items;
    if (typeof v === 'string') { var a = []; for (var i = 0; i < v.length; i++) a.push(v.charCodeAt(i)); return a; }
    return [];
  };
  R.lAdd = function (l, x) { R.nn(l).items.push(x); l.ver++; };
  R.lInsert = function (l, i, x) {
    R.nn(l);
    if (i < 0 || i > l.items.length) throw R.ex('ArgumentOutOfRangeException', 'Index must be within the bounds of the List. (Parameter \'index\')');
    l.items.splice(i, 0, x); l.ver++;
  };
  R.lRemoveAt = function (l, i) {
    R.nn(l);
    if (i < 0 || i >= l.items.length) throw R.ex('ArgumentOutOfRangeException', MSG.listIdx, { oor: { kind: 'list', method: 'RemoveAt', index: i, length: l.items.length } });
    l.items.splice(i, 1); l.ver++;
  };
  R.lIndexOf = function (arr, x, start) {
    for (var i = start || 0; i < arr.length; i++) if (R.equals(arr[i], x)) return i;
    return -1;
  };
  R.lRemove = function (l, x) {
    R.nn(l);
    var i = R.lIndexOf(l.items, x);
    if (i < 0) return false;
    l.items.splice(i, 1); l.ver++;
    return true;
  };
  R.sortArr = function (a, t) {
    a.sort(function (x, y) { return R.compare(x, y, t); });
  };
  R.seqEmpty = function () { return R.ex('InvalidOperationException', MSG.empty); };

  // ---------- analyse (Parse) avec les messages .NET ----------
  R.parseNum = function (s, t, cul, param) {
    if (s === null) throw R.ex('ArgumentNullException', 'Value cannot be null. (Parameter \'' + (param || 's') + '\')');
    var r = (t === 'double' || t === 'float' || t === 'decimal') ? CS.fmt.parseFloat(s, cul || R.culture, t) : CS.fmt.parseInt(s, t);
    if (!r.ok) {
      if (r.err === 'overflow') throw R.ex('OverflowException', 'Value was either too large or too small for ' + (t === 'decimal' ? 'a Decimal' : CS.fmt.INT_NAMES[t]) + '.');
      throw R.ex('FormatException', 'The input string \'' + s + '\' was not in a correct format.');
    }
    return r.value;
  };
  R.tryParseNum = function (s, t, cul) {
    if (s === null) return [false, R.defaultOf(t)];
    var r = (t === 'double' || t === 'float' || t === 'decimal') ? CS.fmt.parseFloat(s, cul || R.culture, t) : CS.fmt.parseInt(s, t);
    return r.ok ? [true, r.value] : [false, R.defaultOf(t)];
  };
  R.parseBool = function (s) {
    if (s === null) throw R.ex('ArgumentNullException', 'Value cannot be null. (Parameter \'value\')');
    var t = s.trim().toLowerCase();
    if (t === 'true') return true;
    if (t === 'false') return false;
    throw R.ex('FormatException', 'String \'' + s + '\' was not recognized as a valid Boolean.');
  };
  R.parseChar = function (s) {
    if (s === null) throw R.ex('ArgumentNullException', 'Value cannot be null. (Parameter \'s\')');
    if (s.length !== 1) throw R.ex('FormatException', 'String must be exactly one character long.');
    return s.charCodeAt(0);
  };

  // ---------- Math ----------
  R.roundEven = function (v) {
    if (v !== v || !isFinite(v)) return v;
    var f = Math.floor(v), d = v - f, r;
    if (d > 0.5) r = f + 1; else if (d < 0.5) r = f; else r = (f % 2 === 0) ? f : f + 1;
    if (r === 0 && (v < 0 || (v === 0 && 1 / v < 0))) return -0;
    return r;
  };
  R.roundMode = function (v, mode) {
    switch (mode) {
      case 1: var a = Math.abs(v), f = Math.floor(a), r = (a - f >= 0.5) ? f + 1 : f; return v < 0 ? -r : r;
      case 2: return Math.trunc(v);
      case 3: return Math.floor(v);
      case 4: return Math.ceil(v);
    }
    return R.roundEven(v);
  };
  R.round = function (v, digits, mode) {
    digits = digits || 0;
    if (digits < 0 || digits > 15) throw R.ex('ArgumentOutOfRangeException', 'Rounding digits must be between 0 and 15, inclusive. (Parameter \'digits\')');
    if (Math.abs(v) >= 1e16) return v;
    var p = Math.pow(10, digits);
    return R.roundMode(v * p, mode || 0) / p;
  };
  R.mathAbs = function (v, t) {
    if (t === 'int' && v === -2147483648) throw R.ex('OverflowException', 'Negating the minimum value of a twos complement number is invalid.');
    if (typeof v === 'bigint') { if (v === LMIN) throw R.ex('OverflowException', 'Negating the minimum value of a twos complement number is invalid.'); return v < BZ ? -v : v; }
    return Math.abs(v);
  };
  R.sign = function (v) {
    if (typeof v === 'bigint') return v > BZ ? 1 : v < BZ ? -1 : 0;
    if (v !== v) throw R.ex('ArithmeticException', 'Function does not accept floating point Not-a-Number values.');
    return v > 0 ? 1 : v < 0 ? -1 : 0;
  };
  R.clamp = function (v, lo, hi) {
    if (lo > hi) throw R.ex('ArgumentException', '\'' + lo + '\' cannot be greater than ' + hi + '.');
    return v < lo ? lo : v > hi ? hi : v;
  };

  // ---------- Convert ----------
  R.toInt = function (v, from, to) {
    var Ty = T(), rg = Ty.RANGES[to];
    var name = CS.fmt.INT_NAMES[to];
    if (from === 'string') { if (v === null) return to === 'long' ? BZ : 0; return R.parseNum(v, to, R.culture, 'value'); }
    if (from === 'bool') return to === 'long' ? BigInt(v ? 1 : 0) : (v ? 1 : 0);
    if (from === 'object') { if (v === null) return to === 'long' ? BZ : 0; if (v instanceof Box) return R.toInt(v.v, v.$box, to); return R.toInt(v, R.runtimeType(v), to); }
    var x = v;
    if (from === 'double' || from === 'float' || from === 'decimal') {
      if (x !== x) throw R.ex('OverflowException', 'Value was either too large or too small for ' + name + '.');
      x = R.roundEven(x);
      if (x === 0) x = 0;
    }
    if (typeof x === 'bigint') {
      if (to === 'long') return x;
      if (x < BigInt(rg[0]) || x > BigInt(rg[1])) throw R.ex('OverflowException', 'Value was either too large or too small for ' + name + '.');
      return Number(x);
    }
    if (to === 'long') { if (x < -9223372036854775808 || x >= 9223372036854775808) throw R.ex('OverflowException', 'Value was either too large or too small for ' + name + '.'); return BigInt(x); }
    if (x < rg[0] || x > rg[1]) throw R.ex('OverflowException', 'Value was either too large or too small for ' + (to === 'char' ? 'a character' : name) + '.');
    return x;
  };
  R.toDouble = function (v, from) {
    if (from === 'string') return v === null ? 0 : R.parseNum(v, 'double', R.culture, 'value');
    if (from === 'bool') return v ? 1 : 0;
    if (from === 'object') { if (v === null) return 0; if (v instanceof Box) return R.toDouble(v.v, v.$box); return R.toDouble(v, R.runtimeType(v)); }
    if (from === 'char') throw R.ex('InvalidCastException', 'Invalid cast from \'Char\' to \'Double\'.');
    return Number(v);
  };
  R.toBool = function (v, from) {
    if (from === 'string') return v === null ? false : R.parseBool(v);
    if (from === 'object') { if (v === null) return false; if (v instanceof Box) return R.toBool(v.v, v.$box); }
    if (typeof v === 'bigint') return v !== BZ;
    return !!v && v === v ? v !== 0 || v === true : false;
  };

  // ---------- DateTime ----------
  R.now = function () {
    var d = new Date();
    return { $t: 'DateTime', ms: d.getTime() - d.getTimezoneOffset() * 60000 };
  };
  R.dateFrom = function (y, mo, d, h, mi, s) {
    if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) throw R.ex('ArgumentOutOfRangeException', 'Year, Month, and Day parameters describe an un-representable DateTime.');
    var dt = new Date(Date.UTC(2000, mo - 1, d, h || 0, mi || 0, s || 0));
    dt.setUTCFullYear(y);
    return { $t: 'DateTime', ms: dt.getTime() };
  };
  R.ts = function (ms) { return { $t: 'TimeSpan', ms: ms }; };
})();
