// =====================================================================
//  Moteur C# du site — formatage et analyse des nombres comme .NET
//  (culture fr-CH ou invariante), dates, chaînes composites.   CS.fmt
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};
  var F = CS.fmt = {};

  var CULTURES = {
    'fr-CH': { name: 'fr-CH', dec: ',', group: ' ', nan: 'NaN', inf: '∞', ninf: '-∞', curDec: '.', curGroup: ' ', cur: function (n) { return n + ' CHF'; }, pct: function (n) { return n + '%'; },
      days: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], daysShort: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
      months: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], monthsShort: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
      shortDate: 'dd.MM.yyyy', longDate: 'dddd, d MMMM yyyy', shortTime: 'HH:mm', longTime: 'HH:mm:ss', am: '', pm: '' },
    'invariant': { name: '', dec: '.', group: ',', nan: 'NaN', inf: 'Infinity', ninf: '-Infinity', curDec: '.', curGroup: ',', cur: function (n) { return '¤' + n; }, pct: function (n) { return n + ' %'; },
      days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], daysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      shortDate: 'MM/dd/yyyy', longDate: 'dddd, dd MMMM yyyy', shortTime: 'HH:mm', longTime: 'HH:mm:ss', am: 'AM', pm: 'PM' }
  };
  F.CULTURES = CULTURES;
  F.culture = function (c) {
    if (c && typeof c === 'object') return c.dec ? c : (CULTURES[c.name] || (c.name === '' ? CULTURES.invariant : CULTURES['fr-CH']));
    return CULTURES[c] || CULTURES['fr-CH'];
  };

  // ---------- chiffres ----------
  // chiffres les plus courts (aller-retour) : { neg, digits, exp } avec valeur = 0.d1d2… × 10^(exp+1) → d1 à la position exp
  function shortestDigits(x, isFloat) {
    var s;
    if (isFloat) {
      for (var p = 1; p <= 9; p++) { s = x.toPrecision(p); if (Math.fround(parseFloat(s)) === x) break; }
      s = Number(s).toExponential();
    } else s = x.toExponential();
    var m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
    var digits = (m[2] + (m[3] || '')).replace(/0+$/, '') || '0';
    return { neg: m[1] === '-', digits: digits, exp: parseInt(m[4], 10) };
  }
  // développement décimal exact (chaîne) d'un double positif : { int: '123', frac: '4560…' }
  function exactExpansion(a) {
    if (a >= 1e21) {
      var bi = BigInt(a).toString();
      return { int: bi, frac: '' };
    }
    var s = a.toFixed(100);
    var i = s.indexOf('.');
    return { int: s.slice(0, i), frac: s.slice(i + 1).replace(/0+$/, '') };
  }
  // arrondit une chaîne de chiffres (entier + fraction) à n décimales ; mode 'even' (exact) ou 'away'
  function roundDigits(intPart, frac, n, mode) {
    var keep = frac.slice(0, n), rest = frac.slice(n);
    while (keep.length < n) keep += '0';
    var up = false;
    if (rest.length) {
      var c = rest.charCodeAt(0) - 48;
      if (c > 5) up = true;
      else if (c === 5) {
        if (mode === 'away') up = true;
        else if (/[1-9]/.test(rest.slice(1))) up = true;
        else {
          var last = n > 0 ? keep.charCodeAt(n - 1) - 48 : intPart.charCodeAt(intPart.length - 1) - 48;
          up = last % 2 === 1;
        }
      }
    }
    var all = intPart + keep;
    if (up) {
      var arr = all.split(''), i = arr.length - 1;
      while (i >= 0) { if (arr[i] === '9') { arr[i] = '0'; i--; } else { arr[i] = String.fromCharCode(arr[i].charCodeAt(0) + 1); break; } }
      if (i < 0) arr.unshift('1');
      all = arr.join('');
    }
    var ip = all.slice(0, all.length - n) || '0', fp = all.slice(all.length - n);
    ip = ip.replace(/^0+(?=\d)/, '');
    return { int: ip, frac: fp };
  }
  F.roundDigits = roundDigits;
  function group(intStr, sep) {
    var out = '', n = intStr.length;
    for (var i = 0; i < n; i++) { out += intStr[i]; var r = n - 1 - i; if (r > 0 && r % 3 === 0) out += sep; }
    return out;
  }

  // ---------- affichage par défaut (ToString()) ----------
  F.formatDouble = function (x, cul, isFloat) {
    cul = F.culture(cul);
    if (x !== x) return cul.nan;
    if (x === Infinity) return cul.inf;
    if (x === -Infinity) return cul.ninf;
    if (x === 0) return (1 / x < 0) ? '-0' : '0';
    var d = shortestDigits(x, isFloat);
    var maxD = isFloat ? 9 : 17;
    var sign = d.neg ? '-' : '';
    if (d.exp >= maxD || d.exp < -4) {
      var e = Math.abs(d.exp);
      return sign + d.digits[0] + (d.digits.length > 1 ? cul.dec + d.digits.slice(1) : '') + 'E' + (d.exp < 0 ? '-' : '+') + (e < 10 ? '0' + e : e);
    }
    var digits = d.digits, pos = d.exp + 1, ip, fp;
    if (pos <= 0) { ip = '0'; fp = new Array(-pos + 1).join('0') + digits; }
    else if (pos >= digits.length) { ip = digits + new Array(pos - digits.length + 1).join('0'); fp = ''; }
    else { ip = digits.slice(0, pos); fp = digits.slice(pos); }
    return sign + ip + (fp ? cul.dec + fp : '');
  };
  F.formatDecimal = function (x, cul) {
    cul = F.culture(cul);
    if (x === 0) return '0';
    var s = Math.abs(x) < 1e21 ? String(Math.abs(x)) : BigInt(Math.round(Math.abs(x))).toString();
    if (/e/.test(s)) { s = Math.abs(x).toFixed(20).replace(/0+$/, '').replace(/\.$/, ''); }
    return (x < 0 ? '-' : '') + s.replace('.', cul.dec);
  };

  // ---------- formats standard (F, N, E, P, C, D, X, G, R) ----------
  F.formatNumber = function (x, type, fmt, cul) {
    cul = F.culture(cul);
    var isInt = type !== 'double' && type !== 'float' && type !== 'decimal';
    if (fmt == null || fmt === '') return F.toStr(x, type, cul);
    var m = /^([A-Za-z])(\d{0,9})$/.exec(fmt);
    if (!m) return F.custom(x, type, fmt, cul);
    var c = m[1], up = c.toUpperCase(), prec = m[2] === '' ? -1 : parseInt(m[2], 10);
    var bigInt = typeof x === 'bigint';
    var num = bigInt ? Number(x) : x;
    if (!bigInt && num !== num) return cul.nan;
    if (!bigInt && (num === Infinity || num === -Infinity)) return num > 0 ? cul.inf : cul.ninf;
    var neg, ip, fp, r;
    function parts(n) {
      if (bigInt) { var b = x < 0 ? -x : x; return { neg: x < 0, int: b.toString(), frac: '' }; }
      var a = Math.abs(num), e = exactExpansion(a);
      return { neg: num < 0 || (num === 0 && 1 / num < 0), int: e.int, frac: e.frac };
    }
    switch (up) {
      case 'D':
        if (!isInt) throw CS.rt.ex('FormatException', 'Format specifier was invalid.');
        var s0 = bigInt ? (x < 0 ? -x : x).toString() : String(Math.abs(num));
        while (s0.length < prec) s0 = '0' + s0;
        return ((bigInt ? x < 0 : num < 0) ? '-' : '') + s0;
      case 'X':
        if (!isInt) throw CS.rt.ex('FormatException', 'Format specifier was invalid.');
        var h;
        if (bigInt) h = BigInt.asUintN(64, x).toString(16);
        else if (type === 'long') h = BigInt.asUintN(64, BigInt(num)).toString(16);
        else h = (num >>> 0).toString(16);
        if (type === 'short' && num < 0) h = (num & 0xFFFF).toString(16);
        if (type === 'sbyte' && num < 0) h = (num & 0xFF).toString(16);
        while (h.length < prec) h = '0' + h;
        return c === 'X' ? h.toUpperCase() : h;
      case 'F': case 'N': case 'P': case 'C':
        var p = parts();
        if (up === 'P') {
          // ×100 exact sur la chaîne
          var fr = p.frac + '00';
          p = { neg: p.neg, int: (p.int + fr.slice(0, 2)).replace(/^0+(?=\d)/, ''), frac: fr.slice(2).replace(/0+$/, '') };
        }
        var n = prec >= 0 ? prec : (up === 'F' && isInt ? 0 : 2);
        if (up === 'F' && prec < 0) n = 2;
        if ((up === 'N' || up === 'C') && prec < 0) n = 2;
        if (isInt && up === 'F' && prec < 0) n = 2;
        r = roundDigits(p.int, p.frac, n, 'even');
        var neg2 = p.neg && (/[1-9]/.test(r.int + r.frac) || true);
        if (up === 'F') return (neg2 ? '-' : '') + r.int + (n > 0 ? cul.dec + r.frac : '');
        if (up === 'N') return (neg2 ? '-' : '') + group(r.int, cul.group) + (n > 0 ? cul.dec + r.frac : '');
        if (up === 'P') return (neg2 ? '-' : '') + cul.pct(group(r.int, cul.group) + (n > 0 ? cul.dec + r.frac : ''));
        return (neg2 ? '-' : '') + cul.cur(group(r.int, cul.curGroup) + (n > 0 ? cul.curDec + r.frac : ''));
      case 'E':
        var pe = prec >= 0 ? prec : 6;
        var p2 = parts();
        var all = (p2.int === '0' ? '' : p2.int) + p2.frac;
        var lead = all.search(/[1-9]/);
        var exp;
        if (lead < 0) { exp = 0; all = '0'; lead = 0; }
        else exp = (p2.int === '0' ? -(lead + 1) : p2.int.length - 1 - lead);
        var sig = all.slice(lead);
        var rr = roundDigits(sig[0], sig.slice(1), pe, 'even');
        if (rr.int.length > 1) { exp++; rr = { int: rr.int[0], frac: (rr.int.slice(1) + rr.frac).slice(0, pe) }; }
        var ae = Math.abs(exp), es = String(ae); while (es.length < 3) es = '0' + es;
        return (p2.neg ? '-' : '') + rr.int + (pe > 0 ? cul.dec + rr.frac : '') + (c === 'E' ? 'E' : 'e') + (exp < 0 ? '-' : '+') + es;
      case 'G': case 'R':
        if (prec <= 0 || up === 'R') return F.toStr(x, type, cul);
        if (bigInt || isInt) {
          var si = bigInt ? x.toString() : String(num);
          var dg = si.replace('-', '');
          if (dg.length <= prec) return si;
        }
        var p3 = parts();
        var all3 = (p3.int === '0' ? '' : p3.int) + p3.frac, lead3 = all3.search(/[1-9]/);
        if (lead3 < 0) return '0';
        var exp3 = p3.int === '0' ? -(lead3 + 1) : p3.int.length - 1 - lead3;
        var sig3 = all3.slice(lead3);
        var r3 = roundDigits(sig3.slice(0, 1), sig3.slice(1), prec - 1, 'even');
        var digs = (r3.int + r3.frac);
        if (r3.int.length > 1) { exp3++; digs = digs.slice(0, prec); }
        digs = digs.replace(/0+$/, '') || '0';
        var sign3 = p3.neg ? '-' : '';
        if (exp3 >= prec || exp3 < -5) {
          var ee = Math.abs(exp3);
          return sign3 + digs[0] + (digs.length > 1 ? cul.dec + digs.slice(1) : '') + 'E' + (exp3 < 0 ? '-' : '+') + (ee < 10 ? '0' + ee : ee);
        }
        var pos = exp3 + 1, ip3, fp3;
        if (pos <= 0) { ip3 = '0'; fp3 = new Array(-pos + 1).join('0') + digs; }
        else if (pos >= digs.length) { ip3 = digs + new Array(pos - digs.length + 1).join('0'); fp3 = ''; }
        else { ip3 = digs.slice(0, pos); fp3 = digs.slice(pos); }
        return sign3 + ip3 + (fp3 ? cul.dec + fp3 : '');
    }
    return F.custom(x, type, fmt, cul);
  };

  // ---------- formats personnalisés (0.00, #.##, #,##0, 0%) ----------
  F.custom = function (x, type, fmt, cul) {
    cul = F.culture(cul);
    var num = typeof x === 'bigint' ? Number(x) : x;
    if (num !== num) return cul.nan;
    if (num === Infinity || num === -Infinity) return num > 0 ? cul.inf : cul.ninf;
    // sections ;
    var sections = splitSections(fmt);
    var sec = sections[0], useNegSection = false;
    if (num < 0 && sections.length > 1 && sections[1] !== '') { sec = sections[1]; useNegSection = true; }
    else if (num === 0 && sections.length > 2) sec = sections[2];
    // analyse du motif
    var pct = 0, intZeros = 0, intDigits = 0, decZeros = 0, decDigits = 0, inDec = false, grouping = false, lastIntPh = -1, firstZero = -1, sci = null;
    var toks = [];
    for (var i = 0; i < sec.length; i++) {
      var ch = sec[i];
      if (ch === '\\' && i + 1 < sec.length) { toks.push({ lit: sec[i + 1] }); i++; continue; }
      if (ch === '"' || ch === '\'') { var j = sec.indexOf(ch, i + 1); if (j < 0) j = sec.length; toks.push({ lit: sec.slice(i + 1, j) }); i = j; continue; }
      if ((ch === 'E' || ch === 'e') && /^[eE][+-]?0/.test(sec.slice(i))) {
        var mm = /^[eE]([+-]?)(0+)/.exec(sec.slice(i));
        sci = { ch: ch, sign: mm[1], zeros: mm[2].length };
        toks.push({ sci: true }); i += mm[0].length - 1; continue;
      }
      if (ch === '0' || ch === '#') {
        if (inDec) { decDigits++; if (ch === '0') decZeros = decDigits; toks.push({ dec: ch }); }
        else { intDigits++; if (ch === '0' && firstZero < 0) firstZero = intDigits; toks.push({ int: ch }); lastIntPh = toks.length - 1; }
        continue;
      }
      if (ch === '.') { if (!inDec) { inDec = true; toks.push({ point: true }); } continue; }
      if (ch === ',') { if (!inDec && intDigits > 0) { var nx = sec[i + 1]; if (nx === '0' || nx === '#') grouping = true; } continue; }
      if (ch === '%') { pct++; toks.push({ lit: '%' }); continue; }
      toks.push({ lit: ch });
    }
    if (firstZero > 0) intZeros = intDigits - firstZero + 1;
    var v = Math.abs(num) * Math.pow(100, pct);
    var ipart, fpart;
    if (sci) {
      // notation scientifique personnalisée
      var exp = v === 0 ? 0 : Math.floor(Math.log10(v));
      var intD = Math.max(1, intDigits);
      exp = exp - (intD - 1);
      var mant = v / Math.pow(10, exp);
      var rr = roundAway(mant, decDigits);
      if (Number(rr.int + '.' + rr.frac) >= Math.pow(10, intD)) { exp++; rr = roundAway(v / Math.pow(10, exp), decDigits); }
      ipart = rr.int; fpart = rr.frac;
      sci.exp = exp;
    } else {
      var r = roundAway(v, decDigits);
      ipart = r.int; fpart = r.frac;
    }
    // zéros finaux superflus
    while (fpart.length > decZeros && fpart.charAt(fpart.length - 1) === '0') fpart = fpart.slice(0, -1);
    if (ipart === '0' && intZeros === 0) ipart = '';
    while (ipart.length < intZeros) ipart = '0' + ipart;
    var isZero = !/[1-9]/.test(ipart + fpart);
    // construction
    var intOut = grouping ? group(ipart, cul.group) : ipart;
    var out = '', intEmitted = false, decIdx = 0;
    var nIntPh = toks.filter(function (t) { return t.int; }).length, seenInt = 0;
    var intChars = intOut;
    // on place tous les chiffres entiers au premier emplacement entier
    for (var k = 0; k < toks.length; k++) {
      var t = toks[k];
      if (t.lit !== undefined) out += t.lit;
      else if (t.int) {
        seenInt++;
        if (!intEmitted) { out += intChars; intEmitted = true; }
      } else if (t.point) {
        if (fpart.length) out += cul.dec;
      } else if (t.dec) {
        if (decIdx < fpart.length) out += fpart[decIdx];
        decIdx++;
      } else if (t.sci) {
        var ex = sci.exp, es = String(Math.abs(ex)); while (es.length < sci.zeros) es = '0' + es;
        out += sci.ch + (ex < 0 ? '-' : (sci.sign === '+' ? '+' : '')) + es;
      }
    }
    void nIntPh;
    if (num < 0 && !useNegSection && !isZero) out = '-' + out;
    return out;
  };
  function splitSections(fmt) {
    var out = [], cur = '';
    for (var i = 0; i < fmt.length; i++) {
      var c = fmt[i];
      if (c === '\\') { cur += c + (fmt[i + 1] || ''); i++; continue; }
      if (c === '"' || c === '\'') { var j = fmt.indexOf(c, i + 1); if (j < 0) j = fmt.length - 1; cur += fmt.slice(i, j + 1); i = j; continue; }
      if (c === ';') { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur);
    return out;
  }
  // arrondi « .NET format personnalisé » : 15 chiffres significatifs puis arrondi au plus loin de zéro
  function roundAway(v, n) {
    if (v === 0) return { int: '0', frac: '' };
    var s = v.toPrecision(15);
    var m = /^(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(s);
    var digits, ip, fp;
    if (m[3]) {
      var d = m[1] + (m[2] || ''), e = parseInt(m[3], 10);
      var pos = e + 1;
      if (pos <= 0) { ip = '0'; fp = new Array(-pos + 1).join('0') + d; }
      else if (pos >= d.length) { ip = d + new Array(pos - d.length + 1).join('0'); fp = ''; }
      else { ip = d.slice(0, pos); fp = d.slice(pos); }
    } else { ip = m[1]; fp = m[2] || ''; }
    void digits;
    return roundDigits(ip, fp.replace(/0+$/, ''), n, 'away');
  }

  // ---------- ToString() d'une valeur selon son type statique ----------
  F.toStr = function (v, type, cul) {
    switch (type) {
      case 'string': return v === null || v === undefined ? '' : v;
      case 'int': case 'short': case 'byte': case 'sbyte': case 'ushort': case 'uint': return String(v);
      case 'long': case 'ulong': return String(v);
      case 'double': return F.formatDouble(v, cul, false);
      case 'float': return F.formatDouble(v, cul, true);
      case 'decimal': return F.formatDecimal(v, cul);
      case 'char': return String.fromCharCode(v);
      case 'bool': return v ? 'True' : 'False';
    }
    return CS.rt ? CS.rt.toStrSlow(v, type, cul) : String(v);
  };

  // ---------- dates ----------
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  F.formatDate = function (ms, fmt, cul) {
    cul = F.culture(cul);
    var d = new Date(ms);
    if (!fmt) fmt = cul.shortDate + ' ' + cul.longTime;
    else if (fmt.length === 1) {
      var std = { d: cul.shortDate, D: cul.longDate, t: cul.shortTime, T: cul.longTime, g: cul.shortDate + ' ' + cul.shortTime, G: cul.shortDate + ' ' + cul.longTime, f: cul.longDate + ' ' + cul.shortTime, F: cul.longDate + ' ' + cul.longTime, M: 'd MMMM', m: 'd MMMM', Y: 'MMMM yyyy', y: 'MMMM yyyy', s: 'yyyy\'-\'MM\'-\'dd\'T\'HH\':\'mm\':\'ss' };
      if (std[fmt]) fmt = std[fmt];
    }
    var out = '', i = 0;
    while (i < fmt.length) {
      var c = fmt[i], n = 1;
      while (fmt[i + n] === c) n++;
      switch (c) {
        case 'y': out += n <= 2 ? pad(d.getUTCFullYear() % 100, n) : pad(d.getUTCFullYear(), n); break;
        case 'M': out += n === 1 ? d.getUTCMonth() + 1 : n === 2 ? pad(d.getUTCMonth() + 1, 2) : n === 3 ? cul.monthsShort[d.getUTCMonth()] : cul.months[d.getUTCMonth()]; break;
        case 'd': out += n === 1 ? d.getUTCDate() : n === 2 ? pad(d.getUTCDate(), 2) : n === 3 ? cul.daysShort[d.getUTCDay()] : cul.days[d.getUTCDay()]; break;
        case 'H': out += pad(d.getUTCHours(), Math.min(n, 2)); break;
        case 'h': out += pad(d.getUTCHours() % 12 || 12, Math.min(n, 2)); break;
        case 'm': out += pad(d.getUTCMinutes(), Math.min(n, 2)); break;
        case 's': out += pad(d.getUTCSeconds(), Math.min(n, 2)); break;
        case 'f': case 'F': out += pad(d.getUTCMilliseconds(), 3).slice(0, n) + (n > 3 ? new Array(n - 2).join('0') : ''); break;
        case 't': out += d.getUTCHours() < 12 ? cul.am.slice(0, n === 1 ? 1 : 9) : cul.pm.slice(0, n === 1 ? 1 : 9); break;
        case '\'': case '"': var j = fmt.indexOf(c, i + 1); if (j < 0) j = fmt.length; out += fmt.slice(i + 1, j); n = j - i + 1; break;
        case '\\': out += fmt[i + 1] || ''; n = 2; break;
        case '/': out += new Array(n + 1).join(cul.name === 'fr-CH' ? '.' : '/'); break;
        default: out += new Array(n + 1).join(c);
      }
      i += n;
    }
    return out;
  };
  F.formatTimeSpan = function (ms, fmt) {
    var neg = ms < 0; var a = Math.abs(ms);
    var ticks = Math.round(a * 10000);
    var days = Math.floor(ticks / 864000000000); ticks -= days * 864000000000;
    var h = Math.floor(ticks / 36000000000); ticks -= h * 36000000000;
    var m = Math.floor(ticks / 600000000); ticks -= m * 600000000;
    var s = Math.floor(ticks / 10000000); ticks -= s * 10000000;
    if (fmt && fmt !== 'c' && fmt !== 'g' && fmt !== 'G') {
      var out = '', i = 0;
      while (i < fmt.length) {
        var c = fmt[i], n = 1; while (fmt[i + n] === c) n++;
        if (c === 'h') out += pad(h, n); else if (c === 'm') out += pad(m, n); else if (c === 's') out += pad(s, n);
        else if (c === 'd') out += pad(days, n); else if (c === 'f') out += pad(Math.floor(ticks / Math.pow(10, 7 - Math.min(n, 7))), Math.min(n, 7));
        else if (c === '\\') { out += fmt[i + 1] || ''; n = 2; }
        else if (c === '\'') { var j = fmt.indexOf('\'', i + 1); if (j < 0) j = fmt.length; out += fmt.slice(i + 1, j); n = j - i + 1; }
        else out += c;
        i += n;
      }
      return out;
    }
    return (neg ? '-' : '') + (days ? days + '.' : '') + pad(h, 2) + ':' + pad(m, 2) + ':' + pad(s, 2) + (ticks ? '.' + pad(ticks, 7) : '');
  };

  // ---------- analyse (Parse) ----------
  var INT_NAMES = { 'int': 'an Int32', 'long': 'an Int64', 'short': 'an Int16', 'byte': 'an unsigned byte', 'sbyte': 'a signed byte', 'ushort': 'a UInt16', 'uint': 'a UInt32', 'ulong': 'a UInt64' };
  F.INT_NAMES = INT_NAMES;
  // retourne { ok, value, err: 'format'|'overflow' }
  F.parseInt = function (s, type) {
    var m = /^[\s  ]*([+-]?)(\d+)[\s  ]*$/.exec(s);
    if (!m) return { ok: false, err: 'format' };
    var big = BigInt(m[2]);
    if (m[1] === '-') big = -big;
    var R = CS.types.RANGES[type];
    var lo = BigInt(type === 'long' ? '-9223372036854775808' : R[0]), hi = BigInt(type === 'long' ? '9223372036854775807' : type === 'ulong' ? '18446744073709551615' : R[1]);
    if (big < lo || big > hi) return { ok: false, err: 'overflow' };
    return { ok: true, value: (type === 'long' || type === 'ulong') ? big : Number(big) };
  };
  F.parseFloat = function (s, cul, type) {
    cul = F.culture(cul);
    var t = s.replace(/^[\s ]+|[\s ]+$/g, '');
    if (t === cul.nan || t === 'NaN') return { ok: true, value: NaN };
    if (t === cul.inf || t === '+' + cul.inf || t === 'Infinity' || t === '∞') return { ok: true, value: Infinity };
    if (t === cul.ninf || t === '-Infinity' || t === '-∞') return { ok: true, value: -Infinity };
    var dec = cul.dec.replace(/[.]/g, '\\.'), grp = cul.group === ',' ? ',' : '[\\s\\u00a0\\u202f]';
    var re = new RegExp('^([+-]?)((?:\\d|' + grp + '(?=\\d))*)(?:' + dec + '(\\d*))?(?:[eE]([+-]?\\d+))?$');
    var m = re.exec(t);
    if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) return { ok: false, err: 'format' };
    var intp = m[2].replace(/[^\d]/g, '');
    var v = parseFloat((m[1] || '') + (intp || '0') + '.' + (m[3] || '0') + (m[4] ? 'e' + m[4] : ''));
    if (type === 'float') { v = Math.fround(v); if (!isFinite(v) && isFinite(parseFloat(intp))) return { ok: true, value: v }; }
    if (type === 'decimal' && Math.abs(v) > 7.922816251426434e28) return { ok: false, err: 'overflow' };
    return { ok: true, value: v };
  };

  // ---------- chaîne composite : "{0,5:F2}" ----------
  // args = [{ v, t }] (valeurs « boxées » : type + valeur)
  F.composite = function (fmt, args, cul, toStrBoxed) {
    var out = '', i = 0, n = fmt.length;
    while (i < n) {
      var c = fmt[i];
      if (c === '{') {
        if (fmt[i + 1] === '{') { out += '{'; i += 2; continue; }
        var j = i + 1, idx = '';
        while (j < n && fmt[j] >= '0' && fmt[j] <= '9') idx += fmt[j++];
        while (j < n && fmt[j] === ' ') j++;
        if (idx === '') throw CS.rt.ex('FormatException', 'Input string was not in a correct format.');
        var align = 0;
        if (fmt[j] === ',') {
          j++; while (fmt[j] === ' ') j++;
          var as = ''; if (fmt[j] === '-') { as = '-'; j++; }
          while (j < n && fmt[j] >= '0' && fmt[j] <= '9') as += fmt[j++];
          align = parseInt(as, 10) || 0;
          while (fmt[j] === ' ') j++;
        }
        var f = null;
        if (fmt[j] === ':') {
          j++; f = '';
          while (j < n && fmt[j] !== '}') { if (fmt[j] === '{' && fmt[j + 1] === '{') { f += '{'; j += 2; continue; } f += fmt[j++]; }
        }
        if (fmt[j] !== '}') throw CS.rt.ex('FormatException', 'Input string was not in a correct format.');
        var k = parseInt(idx, 10);
        if (k >= args.length) throw CS.rt.ex('FormatException', 'Index (zero based) must be greater than or equal to zero and less than the size of the argument list.');
        var s = toStrBoxed(args[k], f, cul);
        out += F.align(s, align);
        i = j + 1;
        continue;
      }
      if (c === '}') {
        if (fmt[i + 1] === '}') { out += '}'; i += 2; continue; }
        throw CS.rt.ex('FormatException', 'Input string was not in a correct format.');
      }
      out += c; i++;
    }
    return out;
  };
  F.align = function (s, a) {
    if (!a) return s;
    var w = Math.abs(a);
    if (s.length >= w) return s;
    var padS = new Array(w - s.length + 1).join(' ');
    return a > 0 ? padS + s : s + padS;
  };
})();
