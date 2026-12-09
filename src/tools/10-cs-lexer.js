// =====================================================================
//  Moteur C# du site — 1/4 : analyseur lexical (lexer)
//  CS.lex(code) → { tokens, comments, diagnostics, lineStarts }
//  JavaScript pur (ES2017), aucun accès au DOM : marche dans Node et le navigateur.
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};

  var KEYWORDS = ('abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while').split(' ');
  var KW = {};
  KEYWORDS.forEach(function (k) { KW[k] = true; });

  // opérateurs, du plus long au plus court ('>' est toujours seul : le parseur recombine >> et >>=)
  var OPS = ['<<=', '??=', '...', '=>', '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '??', '::', '->', '..',
    '{', '}', '(', ')', '[', ']', ';', ',', '.', ':', '?', '+', '-', '*', '/', '%', '&', '|', '^', '!', '~', '=', '<', '>', '@', '#', '$'];

  function isIdStart(c) { return /[A-Za-z_À-￿]/.test(c); }
  function isIdPart(c) { return /[A-Za-z0-9_À-￿]/.test(c); }
  function isDigit(c) { return c >= '0' && c <= '9'; }

  function computeLineStarts(src) {
    var ls = [0];
    for (var i = 0; i < src.length; i++) {
      var c = src.charCodeAt(i);
      if (c === 10) ls.push(i + 1);
      else if (c === 13) { if (src.charCodeAt(i + 1) === 10) i++; ls.push(i + 1); }
    }
    return ls;
  }

  function Lexer(src, lineStarts, diags) {
    this.src = src;
    this.ls = lineStarts;
    this.diags = diags;
    this.comments = [];
    this.directives = [];
  }
  Lexer.prototype.pos = function (off) {
    var ls = this.ls, lo = 0, hi = ls.length - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (ls[mid] <= off) lo = mid; else hi = mid - 1; }
    return { line: lo + 1, col: off - ls[lo] + 1 };
  };
  Lexer.prototype.err = function (code, msg, s, e, params) {
    var a = this.pos(s), b = this.pos(e == null ? s : e);
    this.diags.push({ severity: 'error', code: code, message: msg, line: a.line, col: a.col, endLine: b.line, endCol: b.col, params: params || {} });
  };
  Lexer.prototype.mk = function (k, v, s, e, extra) {
    var a = this.pos(s), b = this.pos(e);
    var t = { k: k, v: v, s: s, e: e, line: a.line, col: a.col, endLine: b.line, endCol: b.col, nl: false };
    if (extra) for (var x in extra) t[x] = extra[x];
    return t;
  };

  // Lit une séquence d'échappement à partir de i (src[i] === '\\'). Retourne { ch, next }.
  Lexer.prototype.escape = function (i) {
    var src = this.src, c = src[i + 1];
    var map = { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', '"': '"', "'": "'", a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b' };
    if (c !== undefined && Object.prototype.hasOwnProperty.call(map, c)) return { ch: map[c], next: i + 2 };
    if (c === 'u' || c === 'x' || c === 'U') {
      var max = c === 'U' ? 8 : 4, j = i + 2, hex = '';
      while (hex.length < max && j < src.length && /[0-9A-Fa-f]/.test(src[j])) { hex += src[j]; j++; }
      if (hex.length === 0 || (c === 'u' && hex.length < 4)) {
        this.err('CS1009', 'Séquence d\'échappement non reconnue', i, j);
        return { ch: '?', next: j };
      }
      var cp = parseInt(hex, 16);
      return { ch: cp > 0xFFFF ? String.fromCodePoint(cp) : String.fromCharCode(cp), next: j };
    }
    this.err('CS1009', 'Séquence d\'échappement non reconnue', i, i + 2);
    return { ch: c || '', next: i + 2 };
  };

  // Scanne le contenu d'un trou d'interpolation : retourne { exprEnd, alignStart, alignEnd, fmtStart, end, closed }
  Lexer.prototype.scanHole = function (i, verbatim, lineEndIsError) {
    var src = this.src, depth = 0, alignStart = -1, fmtStart = -1, exprEnd = -1, alignEnd = -1;
    while (i < src.length) {
      var c = src[i];
      if (fmtStart < 0) {
        if (c === '"' || c === '\'') {
          // chaîne/char imbriqué(e) : on saute
          var q = c; i++;
          while (i < src.length && src[i] !== q && src[i] !== '\n') { if (src[i] === '\\') i++; i++; }
          i++; continue;
        }
        if (c === '@' && src[i + 1] === '"') {
          i += 2;
          while (i < src.length) { if (src[i] === '"') { if (src[i + 1] === '"') { i += 2; continue; } break; } i++; }
          i++; continue;
        }
        if (c === '$' && (src[i + 1] === '"' || (src[i + 1] === '@' && src[i + 2] === '"'))) {
          // interpolée imbriquée (rare) : on saute naïvement jusqu'au guillemet fermant
          i += src[i + 1] === '"' ? 2 : 3;
          while (i < src.length && src[i] !== '"' && src[i] !== '\n') { if (src[i] === '\\') i++; i++; }
          i++; continue;
        }
        if (c === '(' || c === '[' || c === '{') depth++;
        else if (c === ')' || c === ']') depth--;
        else if (c === '}') {
          if (depth === 0) {
            if (exprEnd < 0) exprEnd = i; else if (alignStart >= 0 && alignEnd < 0) alignEnd = i;
            return { exprEnd: exprEnd, alignStart: alignStart, alignEnd: alignEnd, fmtStart: fmtStart, end: i, closed: true };
          }
          depth--;
        } else if (depth === 0 && c === ',' && alignStart < 0) { exprEnd = i; alignStart = i + 1; }
        else if (depth === 0 && c === ':' && src[i + 1] !== ':') {
          if (exprEnd < 0) exprEnd = i; else if (alignStart >= 0) alignEnd = i;
          fmtStart = i + 1;
        } else if (c === '\n' && !verbatim) {
          break;
        } else if (c === '"' ) break;
      } else {
        if (c === '}') {
          return { exprEnd: exprEnd, alignStart: alignStart, alignEnd: alignEnd, fmtStart: fmtStart, end: i, closed: true };
        }
        if (c === '\n' || c === '"') break;
      }
      i++;
    }
    if (exprEnd < 0) exprEnd = i;
    if (alignStart >= 0 && alignEnd < 0) alignEnd = i;
    return { exprEnd: exprEnd, alignStart: alignStart, alignEnd: alignEnd, fmtStart: fmtStart, end: i, closed: false };
  };

  Lexer.prototype.lexInterpolated = function (start, verbatim, prefixLen) {
    var src = this.src, i = start + prefixLen, parts = [], text = '', textStart = i;
    var self = this;
    function flush() { if (text) parts.push({ text: text }); text = ''; }
    while (true) {
      if (i >= src.length) {
        this.err(verbatim ? 'CS1039' : 'CS1010', verbatim ? 'Littéral de chaîne non terminé' : 'Saut de ligne dans la constante', start, start);
        flush();
        return this.mk('interp', null, start, i, { parts: parts, verbatim: verbatim, bad: true });
      }
      var c = src[i];
      if (c === '"') {
        if (verbatim && src[i + 1] === '"') { text += '"'; i += 2; continue; }
        i++;
        break;
      }
      if (!verbatim && (c === '\n' || c === '\r')) {
        this.err('CS1010', 'Saut de ligne dans la constante', start, start);
        flush();
        return this.mk('interp', null, start, i, { parts: parts, verbatim: verbatim, bad: true });
      }
      if (!verbatim && c === '\\') { var esc = this.escape(i); text += esc.ch; i = esc.next; continue; }
      if (c === '{') {
        if (src[i + 1] === '{') { text += '{'; i += 2; continue; }
        flush();
        var holeStart = i;
        var h = this.scanHole(i + 1, verbatim);
        var exprToks = this.lexRange(i + 1, h.exprEnd);
        var alignToks = h.alignStart >= 0 ? this.lexRange(h.alignStart, h.alignEnd) : null;
        var fmt = h.fmtStart >= 0 ? src.slice(h.fmtStart, h.end) : null;
        var hole = { tokens: exprToks, alignTokens: alignToks, format: fmt, s: i + 1, e: h.exprEnd, holeStart: holeStart };
        var hp = this.pos(i + 1); hole.line = hp.line; hole.col = hp.col;
        var he = this.pos(h.exprEnd); hole.endLine = he.line; hole.endCol = he.col;
        parts.push(hole);
        if (!h.closed) {
          this.err('CS8076', 'Délimiteur de fin \'}\' manquant pour l\'expression interpolée qui débute par \'{\'.', i, i + 1);
          i = h.end;
          continue;
        }
        i = h.end + 1;
        continue;
      }
      if (c === '}') {
        if (src[i + 1] === '}') { text += '}'; i += 2; continue; }
        this.err('CS8086', 'Un caractère \'}\' doit être placé dans une séquence d\'échappement (en doublant le caractère) dans une chaîne interpolée.', i, i + 1);
        i++; continue;
      }
      text += c; i++;
    }
    flush();
    void textStart; void self;
    return this.mk('interp', null, start, i, { parts: parts, verbatim: verbatim });
  };

  Lexer.prototype.lexNumber = function (i) {
    var src = this.src, s = i, isReal = false, txt = '', kind, val;
    if (src[i] === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X' || src[i + 1] === 'b' || src[i + 1] === 'B')) {
      var hex = src[i + 1] === 'x' || src[i + 1] === 'X';
      i += 2;
      while (i < src.length && (hex ? /[0-9A-Fa-f_]/ : /[01_]/).test(src[i])) { if (src[i] !== '_') txt += src[i]; i++; }
      var big = BigInt((hex ? '0x' : '0b') + (txt || '0'));
      return this.finishInt(s, i, big);
    }
    while (i < src.length && (isDigit(src[i]) || src[i] === '_')) { if (src[i] !== '_') txt += src[i]; i++; }
    if (src[i] === '.' && isDigit(src[i + 1] || '')) {
      isReal = true; txt += '.'; i++;
      while (i < src.length && (isDigit(src[i]) || src[i] === '_')) { if (src[i] !== '_') txt += src[i]; i++; }
    }
    if (src[i] === 'e' || src[i] === 'E') {
      isReal = true; txt += 'e'; i++;
      if (src[i] === '+' || src[i] === '-') { txt += src[i]; i++; }
      if (!isDigit(src[i] || '')) { this.err('CS0595', 'Littéral réel non valide.', s, s); txt += '0'; }
      while (i < src.length && isDigit(src[i])) { txt += src[i]; i++; }
    }
    var c = src[i];
    if (c === 'f' || c === 'F') { i++; return this.mk('num', Math.fround(parseFloat(txt)), s, i, { nk: 'float', raw: src.slice(s, i) }); }
    if (c === 'd' || c === 'D') { i++; return this.mk('num', parseFloat(txt), s, i, { nk: 'double', raw: src.slice(s, i) }); }
    if (c === 'm' || c === 'M') { i++; return this.mk('num', parseFloat(txt), s, i, { nk: 'decimal', raw: src.slice(s, i) }); }
    if (isReal) return this.mk('num', parseFloat(txt), s, i, { nk: 'double', raw: src.slice(s, i) });
    return this.finishInt(s, i, BigInt(txt || '0'));
  };
  Lexer.prototype.finishInt = function (s, i, big) {
    var src = this.src, suf = '';
    while (/[uUlL]/.test(src[i] || '') && suf.length < 2) { suf += src[i].toLowerCase(); i++; }
    var nk;
    if (suf === '') nk = big <= B_INT_MAX ? 'int' : big <= B_UINT_MAX ? 'uint' : big <= B_LONG_MAX ? 'long' : 'ulong';
    else if (suf === 'u') nk = big <= B_UINT_MAX ? 'uint' : 'ulong';
    else if (suf === 'l') nk = big <= B_LONG_MAX ? 'long' : 'ulong';
    else nk = 'ulong';
    if (big > B_ULONG_MAX) {
      this.err('CS1021', 'La constante intégrale est trop grande', s, i);
      big = BigInt(0);
    }
    return this.mk('num', Number(big), s, i, { nk: nk, raw: src.slice(s, i), big: big });
  };

  Lexer.prototype.lexRange = function (start, end) {
    var src = this.src, toks = [], i = start, nl = false;
    while (i < end) {
      var c = src[i];
      // espaces
      if (c === '\n' || c === '\r') { nl = true; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\f' || c === '\v' || c === ' ' || c === '﻿') { i++; continue; }
      // commentaires
      if (c === '/' && src[i + 1] === '/') {
        var j = i; while (j < end && src[j] !== '\n' && src[j] !== '\r') j++;
        var p = this.pos(i);
        var raw = src.slice(i, j);
        this.comments.push({ line: p.line, col: p.col, text: raw.replace(/^\/\/\/?/, '').trim(), block: false, raw: raw, doc: raw.slice(0, 3) === '///' });
        i = j; continue;
      }
      if (c === '/' && src[i + 1] === '*') {
        var k = src.indexOf('*/', i + 2);
        var closed = k >= 0 && k + 2 <= end;
        var stop = closed ? k + 2 : end;
        var p2 = this.pos(i), raw2 = src.slice(i, stop);
        if (raw2.indexOf('\n') >= 0) nl = true;
        this.comments.push({ line: p2.line, col: p2.col, text: raw2.replace(/^\/\*/, '').replace(/\*\/$/, '').trim(), block: true, raw: raw2 });
        if (!closed) this.err('CS1035', 'Fin de fichier trouvée, \'*/\' attendu', i, i + 2);
        i = stop; continue;
      }
      var t = null, s = i;
      if (c === '#' && (toks.length === 0 || nl)) {
        // directive de préprocesseur (#region…) : ignorée jusqu'à la fin de la ligne
        var j2 = i; while (j2 < end && src[j2] !== '\n') j2++;
        this.directives.push({ line: this.pos(i).line, text: src.slice(i, j2).replace(/\r$/, '') });
        i = j2; continue;
      }
      if (isIdStart(c) || (c === '@' && isIdStart(src[i + 1] || '') )) {
        var verb = c === '@'; if (verb) i++;
        var j3 = i; while (j3 < end && isIdPart(src[j3])) j3++;
        var name = src.slice(i, j3);
        t = this.mk(!verb && KW[name] ? 'kw' : 'id', name, s, j3);
        i = j3;
      } else if (isDigit(c) || (c === '.' && isDigit(src[i + 1] || ''))) {
        t = this.lexNumber(i); i = t.e;
      } else if (c === '"' || (c === '@' && src[i + 1] === '"')) {
        t = this.lexString(i); i = t.e;
      } else if ((c === '$' && (src[i + 1] === '"' || (src[i + 1] === '@' && src[i + 2] === '"'))) || (c === '@' && src[i + 1] === '$' && src[i + 2] === '"')) {
        var verbatim = src[i + 1] === '@' || c === '@';
        t = this.lexInterpolated(i, verbatim, verbatim ? 3 : 2); i = t.e;
      } else if (c === '\'') {
        t = this.lexChar(i); i = t.e;
      } else {
        var op = null;
        for (var o = 0; o < OPS.length; o++) {
          var cand = OPS[o];
          if (src.substr(i, cand.length) === cand) { op = cand; break; }
        }
        if (op === '..' && isDigit(src[i + 2] || '') && false) op = '.';
        if (src[i] === '?' && src[i + 1] === '.' && !isDigit(src[i + 2] || '')) op = '?.';
        if (op && op !== '@' && op !== '#' && op !== '$') {
          t = this.mk('op', op, i, i + op.length); i += op.length;
        } else {
          this.err('CS1056', 'Caractère inattendu \'' + c + '\'', i, i + 1, { char: c });
          i++; continue;
        }
      }
      t.nl = nl; nl = false;
      toks.push(t);
    }
    return toks;
  };

  Lexer.prototype.lexString = function (i) {
    var src = this.src, s = i, val = '';
    if (src[i] === '@') {
      i += 2;
      while (true) {
        if (i >= src.length) { this.err('CS1039', 'Littéral de chaîne non terminé', s, s); return this.mk('str', val, s, i, { bad: true, verbatim: true }); }
        if (src[i] === '"') { if (src[i + 1] === '"') { val += '"'; i += 2; continue; } i++; break; }
        val += src[i]; i++;
      }
      return this.mk('str', val, s, i, { verbatim: true });
    }
    // chaîne brute """…""" (C# 11) : support minimal
    if (src.substr(i, 3) === '"""') {
      var k = src.indexOf('"""', i + 3);
      if (k < 0) { this.err('CS8997', 'Littéral de chaîne brut non terminé', s, s); return this.mk('str', '', s, src.length, { bad: true }); }
      var content = src.slice(i + 3, k);
      if (content.indexOf('\n') >= 0) {
        var lines = content.split(/\r?\n/); lines.shift();
        var last = lines.pop(); var ind = last.length;
        content = lines.map(function (l) { return l.slice(ind); }).join('\n');
      }
      return this.mk('str', content, s, k + 3);
    }
    i++;
    while (true) {
      var c = src[i];
      if (i >= src.length || c === '\n' || c === '\r') {
        this.err('CS1010', 'Saut de ligne dans la constante', s, s);
        return this.mk('str', val, s, i, { bad: true });
      }
      if (c === '"') { i++; break; }
      if (c === '\\') { var esc = this.escape(i); val += esc.ch; i = esc.next; continue; }
      val += c; i++;
    }
    return this.mk('str', val, s, i);
  };

  Lexer.prototype.lexChar = function (i) {
    var src = this.src, s = i, val = '', n = 0;
    i++;
    if (src[i] === '\'') {
      this.err('CS1011', 'Littéral de caractère vide', s, s);
      return this.mk('char', '\0', s, i + 1, { bad: true });
    }
    while (true) {
      var c = src[i];
      if (i >= src.length || c === '\n' || c === '\r') {
        this.err('CS1010', 'Saut de ligne dans la constante', s, s);
        return this.mk('char', val || '\0', s, i, { bad: true });
      }
      if (c === '\'') { i++; break; }
      if (c === '\\') { var esc = this.escape(i); val += esc.ch; i = esc.next; n++; continue; }
      val += c; i++; n++;
    }
    if (n > 1) {
      this.err('CS1012', 'Trop de caractères dans le littéral de caractère', s, s);
      return this.mk('char', val.charAt(0), s, i, { bad: true });
    }
    return this.mk('char', val, s, i);
  };

  var B_INT_MAX = BigInt('2147483647'), B_UINT_MAX = BigInt('4294967295'), B_LONG_MAX = BigInt('9223372036854775807'), B_ULONG_MAX = BigInt('18446744073709551615');
  CS.KEYWORDS = KW;
  CS.lex = function (code) {
    var diags = [];
    var ls = computeLineStarts(code);
    var lx = new Lexer(code, ls, diags);
    var tokens = lx.lexRange(0, code.length);
    var eofPos = lx.pos(code.length);
    var eof = { k: 'eof', v: '<eof>', s: code.length, e: code.length, line: eofPos.line, col: eofPos.col, endLine: eofPos.line, endCol: eofPos.col, nl: true };
    tokens.push(eof);
    return { tokens: tokens, directives: lx.directives, comments: lx.comments, diagnostics: diags, lineStarts: ls, posOf: function (off) { return lx.pos(off); } };
  };
})();
