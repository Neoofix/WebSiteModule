// =====================================================================
//  Moteur C# du site — catalogue pédagogique des erreurs du compilateur
//  CS.explainDiagnostic(diag, code) → { titre, explication (html), correction (html),
//                                       exemple: {faux, juste} | null, lien: '#id' | null,
//                                       correctionAuto: { line, avant, apres } | null, … }
//  CS.diagnosticCatalog = { 'CS1002': { titre, messageVS, resume, lien, categorie, params, exemple, … }, … }
//  JavaScript pur (ES2017), aucun accès au DOM : marche dans Node et le navigateur.
//  Les messages « messageVS » ont été relevés avec dotnet build (SDK .NET 10, en français).
// =====================================================================
(function () {
  'use strict';
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var CS = G.CS = G.CS || {};

  // ------------------------------------------------------------------
  //  Petits outils HTML / texte
  // ------------------------------------------------------------------
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function c(s) { return '<code>' + esc(s) + '</code>'; }
  function pre(s) { return '<pre class="mini">' + esc(s) + '</pre>'; }
  function p(s) { return '<p>' + s + '</p>'; }
  function ul(items) {
    items = items.filter(Boolean);
    return items.length ? '<ul>' + items.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</ul>' : '';
  }
  function ol(items) {
    items = items.filter(Boolean);
    return items.length ? '<ol>' + items.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</ol>' : '';
  }
  function reEsc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function splitLines(code) { return String(code == null ? '' : code).replace(/\r\n?/g, '\n').split('\n'); }
  function indentOf(s) { return (/^[ \t]*/.exec(s || '') || [''])[0]; }
  function indentWidth(s) { return indentOf(s).replace(/\t/g, '    ').length; }
  function listFr(arr) {
    arr = arr.filter(Boolean);
    if (arr.length <= 1) return arr.join('');
    return arr.slice(0, -1).join(', ') + ' et ' + arr[arr.length - 1];
  }
  function plural(n, sing, plur) { return n + ' ' + (n > 1 ? (plur || sing + 's') : sing); }
  function sameCI(a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }
  function isId(s) { return /^[A-Za-z_]\w*$/.test(s || ''); }

  // Remplace le contenu des chaînes, caractères et commentaires par des espaces
  // (même longueur, retours ligne conservés) : utile pour compter les accolades, chercher les déclarations…
  function strip(code) {
    var out = '', i = 0, n = code.length;
    while (i < n) {
      var ch = code[i], nx = code[i + 1];
      if (ch === '/' && nx === '/') { while (i < n && code[i] !== '\n') { out += ' '; i++; } continue; }
      if (ch === '/' && nx === '*') {
        out += '  '; i += 2;
        while (i < n && !(code[i] === '*' && code[i + 1] === '/')) { out += code[i] === '\n' ? '\n' : ' '; i++; }
        if (i < n) { out += '  '; i += 2; }
        continue;
      }
      if (ch === '"' || ((ch === '@' || ch === '$') && (nx === '"' || ((nx === '@' || nx === '$') && code[i + 2] === '"')))) {
        var verb = false;
        while (code[i] !== '"') { if (code[i] === '@') verb = true; out += ' '; i++; }
        out += ' '; i++;
        while (i < n) {
          var c2 = code[i];
          if (c2 === '\n' && !verb) break;
          if (!verb && c2 === '\\') { out += ' '; i++; if (i < n && code[i] !== '\n') { out += ' '; i++; } continue; }
          if (c2 === '"') {
            if (verb && code[i + 1] === '"') { out += '  '; i += 2; continue; }
            out += ' '; i++; break;
          }
          out += c2 === '\n' ? '\n' : ' '; i++;
        }
        continue;
      }
      if (ch === '\'') {
        var nl = code.indexOf('\n', i); if (nl === -1) nl = n;
        var j = i + 1;
        if (code[j] === '\\') j += 2; else j += 1;
        var k = code.indexOf('\'', Math.min(j, nl));
        if (code[i + 1] === '\'') k = i + 1;
        if (k !== -1 && k < nl) { for (; i <= k; i++) out += ' '; continue; }
        out += ' '; i++; continue;
      }
      out += ch; i++;
    }
    return out;
  }

  // position du début d'un commentaire // dans une ligne (hors chaînes), sinon longueur de la ligne
  function commentStart(line) {
    var inStr = false, verb = false, inChr = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (inStr) {
        if (!verb && ch === '\\') { i++; continue; }
        if (ch === '"') { if (verb && line[i + 1] === '"') { i++; continue; } inStr = false; }
        continue;
      }
      if (inChr) { if (ch === '\\') { i++; continue; } if (ch === '\'') inChr = false; continue; }
      if (ch === '"') { inStr = true; verb = line[i - 1] === '@' || (line[i - 1] === '$' && line[i - 2] === '@'); continue; }
      if (ch === '\'') { inChr = true; continue; }
      if (ch === '/' && line[i + 1] === '/') return i;
    }
    return line.length;
  }
  function codeOf(line) { return String(line || '').slice(0, commentStart(String(line || ''))); }
  function commentOf(line) { return String(line || '').slice(commentStart(String(line || ''))); }

  // ------------------------------------------------------------------
  //  Connaissances sur le code de l'élève (sans parseur : expressions régulières simples)
  // ------------------------------------------------------------------
  var KW = {};
  ('abstract as base break case catch checked class const continue default delegate do else enum event explicit extern finally fixed for foreach goto if implicit in interface internal is lock namespace new operator out override params private protected public readonly ref return sealed sizeof stackalloc static struct switch this throw try typeof unchecked unsafe using virtual volatile while await yield when not and or nameof')
    .split(' ').forEach(function (k) { KW[k] = true; });
  var TYPEW = '(?:\\([^()]*\\)|[A-Za-z_]\\w*(?:<[^<>]*>)?(?:\\[[,\\s]*\\])*\\??)';
  var NUM_TYPES = { int: 1, long: 1, short: 1, byte: 1, double: 1, float: 1, decimal: 1, uint: 1, ulong: 1, sbyte: 1, ushort: 1 };
  var PARSABLE = { int: 1, long: 1, short: 1, byte: 1, double: 1, float: 1, decimal: 1, bool: 1, char: 1 };

  function braceInfo(code) {
    var s = strip(code).split('\n'), stack = [], extra = [], opens = 0, closes = 0, pairs = [];
    for (var i = 0; i < s.length; i++) {
      for (var j = 0; j < s[i].length; j++) {
        var ch = s[i][j];
        if (ch === '{') { opens++; stack.push({ line: i + 1, col: j + 1 }); }
        else if (ch === '}') {
          closes++;
          if (stack.length) { var o = stack.pop(); pairs.push({ open: o.line, close: i + 1 }); }
          else extra.push(i + 1);
        }
      }
    }
    return { opens: opens, closes: closes, unclosed: stack, extra: extra, pairs: pairs, stripped: s };
  }

  // Devine où il manque une } grâce à l'indentation : après une ligne qui ouvre un bloc,
  // la première ligne revenue au même niveau (ou moins) devrait être la }.
  function guessMissingClose(code) {
    var b = braceInfo(code), s = b.stripped;
    for (var i = 0; i < s.length; i++) {
      var o = (s[i].match(/\{/g) || []).length, f = (s[i].match(/\}/g) || []).length;
      if (o <= f) continue;
      var ind = indentWidth(s[i]), first = true, found = null;
      for (var k = i + 1; k < s.length; k++) {
        var t = s[k];
        if (!t.trim()) continue;
        if (first) {
          first = false;
          if (/^\s*\}/.test(t)) { found = 'ok'; break; }
          if (indentWidth(t) <= ind) { found = 'ok'; break; } // code non indenté : on ne peut rien deviner
          continue;
        }
        if (indentWidth(t) <= ind) {
          found = /^\s*\}/.test(t) ? 'ok' : { open: i + 1, before: k + 1 };
          break;
        }
      }
      if (found === null && !first) found = { open: i + 1, before: null };
      if (found && found !== 'ok') return found;
    }
    if (b.unclosed.length) return { open: b.unclosed[b.unclosed.length - 1].line, before: null };
    return null;
  }

  // Fonctions locales : { name, ret, params: [{type, name}], paramsText, line, endLine, header }
  function findFunctions(code) {
    var lines = splitLines(code), s = strip(code), sl = s.split('\n'), res = [];
    var re = new RegExp('^\\s*(?:(?:static|async|public|private)\\s+)*(' + TYPEW + ')\\s+([A-Za-z_]\\w*)\\s*\\(([^()]*(?:\\([^()]*\\)[^()]*)*)\\)\\s*(\\{.*|=>.*|;)?\\s*$');
    var offs = [0];
    for (var a = 0; a < sl.length; a++) offs.push(offs[a] + sl[a].length + 1);
    for (var i = 0; i < sl.length; i++) {
      var m = re.exec(sl[i]);
      if (!m || KW[m[1]] || KW[m[2]] || m[1] === 'var') continue;
      var params = [];
      var ptxt = lines[i].slice(sl[i].indexOf('(') + 1, sl[i].lastIndexOf(')'));
      if (m[3].trim()) {
        m[3].split(',').forEach(function (pp) {
          var pm = new RegExp('^\\s*(?:(?:out|ref|params|in)\\s+)?(' + TYPEW + ')\\s+([A-Za-z_]\\w*)').exec(pp);
          if (pm) params.push({ type: pm[1], name: pm[2], optional: /=/.test(pp) });
        });
      }
      var endLine = i + 1;
      if (!/^\s*=>/.test(m[4] || '') && m[4] !== ';') {
        var pos = offs[i] + sl[i].indexOf(')'), depth = 0, started = false;
        for (var q = pos; q < s.length; q++) {
          if (s[q] === '{') { depth++; started = true; }
          else if (s[q] === '}') { depth--; if (started && depth === 0) { endLine = s.slice(0, q).split('\n').length; break; } }
          else if (!started && s[q] === ';') break;
          if (q === s.length - 1) endLine = sl.length;
        }
      }
      res.push({ name: m[2], ret: m[1], params: params, paramsText: ptxt.trim(), line: i + 1, endLine: endLine, header: codeOf(lines[i]).trim().replace(/\s*\{$/, '') });
    }
    return res;
  }
  function findFunction(code, name) {
    var f = findFunctions(code);
    for (var i = 0; i < f.length; i++) if (f[i].name === name) return f[i];
    return null;
  }
  function functionAt(code, ln) {
    var f = findFunctions(code), best = null;
    f.forEach(function (fn) { if (fn.line <= ln && ln <= fn.endLine && (!best || fn.line > best.line)) best = fn; });
    return best;
  }

  // Déclarations de variables / paramètres nommés `name` : [{ line, col, type }]
  function findDecls(code, name) {
    if (!isId(name)) return [];
    var res = [], s = strip(code).split('\n');
    var re = new RegExp('(^|[^\\w.])(' + TYPEW + ')\\s+' + name + '\\s*(?==(?!=)|;|,|\\)|\\bin\\b|$)', 'g');
    for (var i = 0; i < s.length; i++) {
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(s[i]))) {
        var t = m[2];
        if (!KW[t] && t !== 'else') res.push({ line: i + 1, col: m.index + m[1].length + 1, type: t });
        if (re.lastIndex === m.index) re.lastIndex++;
      }
    }
    return res;
  }
  function declaredNames(code) {
    var names = {}, s = strip(code);
    var re = new RegExp('(?:^|[^\\w.])(' + TYPEW + ')\\s+([A-Za-z_]\\w*)\\s*(?==(?!=)|;|,|\\)|\\bin\\b)', 'gm'), m;
    while ((m = re.exec(s))) { if (!KW[m[1]] && !KW[m[2]]) names[m[2]] = m[1]; if (re.lastIndex === m.index) re.lastIndex++; }
    findFunctions(code).forEach(function (f) { names[f.name] = 'fonction'; f.params.forEach(function (pp) { names[pp.name] = pp.type; }); });
    return names;
  }
  // bloc { } qui limite la portée d'une déclaration faite à la ligne `ln`
  function scopeOf(code, ln) {
    var b = braceInfo(code), lines = splitLines(code), best = null;
    if (/\b(for|foreach)\s*\(/.test(lines[ln - 1] || '')) {
      b.pairs.forEach(function (pr) { if (pr.open >= ln && (!best || pr.open < best.open)) best = pr; });
      return best ? { open: best.open, close: best.close, loop: true } : null;
    }
    b.pairs.forEach(function (pr) {
      if (pr.open <= ln && ln <= pr.close && !(pr.open === ln && pr.close === ln) && (!best || pr.open >= best.open)) best = pr;
    });
    if (best && best.open === ln) {
      // la { est sur la ligne de la déclaration (ex. paramètre de fonction) : c'est bien ce bloc
      return best;
    }
    return best;
  }

  // ------------------------------------------------------------------
  //  Suggestions (fautes de frappe)
  // ------------------------------------------------------------------
  function dist(a, b) { // Damerau-Levenshtein (OSA) : « Lenght » → « Length » = 1
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) {
      for (j = 1; j <= b.length; j++) {
        var cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  function closest(name, cands) {
    if (!name) return null;
    var lo = String(name).toLowerCase(), best = null, bd = 99, i;
    for (i = 0; i < cands.length; i++) if (cands[i] !== name && cands[i].toLowerCase() === lo) return cands[i];
    var max = name.length <= 3 ? 0 : name.length <= 5 ? 1 : 2;
    for (i = 0; i < cands.length; i++) {
      if (cands[i] === name) continue;
      var dd = dist(lo, cands[i].toLowerCase());
      if (dd <= max && dd < bd) { bd = dd; best = cands[i]; }
    }
    return best;
  }

  var NUMM = 'Parse TryParse MaxValue MinValue ToString CompareTo Equals';
  var MEMBERS = {
    Console: 'WriteLine Write ReadLine ReadKey Read Clear ForegroundColor BackgroundColor ResetColor Beep Title CursorVisible SetCursorPosition CursorLeft CursorTop KeyAvailable OutputEncoding InputEncoding WindowWidth WindowHeight',
    Math: 'Round Floor Ceiling Pow Sqrt Abs Max Min Clamp PI E Truncate Sign Cbrt',
    string: 'Length ToUpper ToLower Trim TrimStart TrimEnd Contains StartsWith EndsWith IndexOf LastIndexOf Substring Replace Split Insert Remove PadLeft PadRight ToCharArray Equals CompareTo ToString Join IsNullOrEmpty IsNullOrWhiteSpace Format Concat Empty Compare',
    int: NUMM, long: NUMM, short: NUMM, byte: NUMM, decimal: NUMM, float: NUMM,
    double: NUMM + ' IsNaN IsInfinity NaN PositiveInfinity NegativeInfinity',
    char: 'IsDigit IsLetter IsLetterOrDigit IsUpper IsLower IsWhiteSpace IsPunctuation ToUpper ToLower GetNumericValue Parse TryParse ToString MaxValue MinValue',
    bool: 'Parse TryParse ToString',
    List: 'Add AddRange Insert Remove RemoveAt Clear Count Contains IndexOf Sort Reverse ToArray Find Exists',
    array: 'Length GetLength Clone Rank',
    Array: 'Sort Reverse IndexOf Copy Fill Resize Clear Exists',
    Random: 'Next NextDouble Shared',
    Convert: 'ToInt32 ToDouble ToString ToChar ToBoolean ToDecimal ToInt64',
    ConsoleKeyInfo: 'KeyChar Key Modifiers',
    ConsoleColor: 'Black DarkBlue DarkGreen DarkCyan DarkRed DarkMagenta DarkYellow Gray DarkGray Blue Green Cyan Red Magenta Yellow White',
    ConsoleKey: 'Enter Escape Spacebar Backspace Tab UpArrow DownArrow LeftArrow RightArrow A B C D E F G H I J K L M N O P Q R S T U V W X Y Z D0 D1 D2 D3 D4 D5 D6 D7 D8 D9 NumPad0 NumPad1 NumPad2 NumPad3',
    Thread: 'Sleep', Environment: 'NewLine Exit', DateTime: 'Now Today Hour Minute Second Day Month Year ToString'
  };
  var COLORS_FR = { rouge: 'Red', vert: 'Green', bleu: 'Blue', jaune: 'Yellow', blanc: 'White', noir: 'Black', gris: 'Gray', violet: 'Magenta', rose: 'Magenta', orange: 'DarkYellow', cyan: 'Cyan', magenta: 'Magenta', turquoise: 'Cyan', grisfonce: 'DarkGray', rougefonce: 'DarkRed', vertfonce: 'DarkGreen', bleufonce: 'DarkBlue', jaunefonce: 'DarkYellow', grey: 'Gray', purple: 'Magenta', pink: 'Magenta', brown: 'DarkYellow' };
  var GLOBAL_NAMES = ['Console', 'Math', 'Random', 'Convert', 'Thread', 'Environment', 'DateTime', 'Array', 'ConsoleColor', 'ConsoleKey', 'ConsoleKeyInfo', 'List', 'String', 'Int32', 'Char', 'Double', 'Task', 'true', 'false', 'null', 'int', 'string', 'double', 'bool', 'char', 'decimal', 'long', 'float', 'var'];
  var KNOWN_TYPES = ['int', 'long', 'short', 'byte', 'float', 'double', 'decimal', 'char', 'bool', 'string', 'object', 'var', 'void', 'List', 'Random', 'ConsoleKeyInfo', 'ConsoleColor', 'ConsoleKey', 'DateTime', 'TimeSpan', 'Stopwatch', 'String', 'Int32', 'Double', 'Boolean', 'Char', 'Decimal', 'Console', 'Math', 'Convert', 'Thread', 'Array'];
  var TYPE_ALIASES = { Int: 'int', Integer: 'int', integer: 'int', Interger: 'int', Bool: 'bool', boolean: 'bool', Str: 'string', Float: 'float', chaine: 'string', texte: 'string', Text: 'string', text: 'string', list: 'List', Liste: 'List', liste: 'List', random: 'Random', Number: 'int', number: 'int', entier: 'int', Entier: 'int', reel: 'double', Real: 'double', Long: 'long', Decimal: 'decimal', Short: 'short', Byte: 'byte', Void: 'void', console: 'Console', math: 'Math' };

  function cleanType(t) { return String(t == null ? '' : t).replace(/System\.(Collections\.Generic\.)?/g, ''); }
  function memberKey(t) {
    t = cleanType(t);
    if (/\[[,\s]*\]$/.test(t)) return 'array';
    if (/^List</.test(t)) return 'List';
    var al = { String: 'string', Int32: 'int', Double: 'double', Boolean: 'bool', Char: 'char', Decimal: 'decimal', Int64: 'long' };
    return al[t] || t;
  }
  function suggestMember(type, member) {
    var key = memberKey(type);
    if (!member) return null;
    if (key === 'array' && /^(Count|count|Lenght|length|Size|size|Taille|taille)$/.test(member)) return 'Length';
    if (key === 'List' && /^(Length|Lenght|length|count|Size|size|Taille|taille)$/.test(member)) return 'Count';
    if (key === 'string' && /^(Count|count|Size|size|Taille|taille|Longueur|longueur)$/.test(member)) return 'Length';
    if (key === 'ConsoleColor' && COLORS_FR[member.toLowerCase()]) return COLORS_FR[member.toLowerCase()];
    if (key === 'Console' && /^(Read|Lire|ReadLn|Readline)$/.test(member) && member !== 'Read') return 'ReadLine';
    if (key === 'Console' && /^(Print|print|Println|PrintLn|WriteLn|Writeln|Log|log)$/.test(member)) return 'WriteLine';
    var list = MEMBERS[key];
    return list ? closest(member, list.split(' ')) : null;
  }

  var TYPE_FR = {
    int: 'nombre entier', long: 'grand nombre entier', short: 'petit nombre entier', byte: 'octet (0 à 255)',
    double: 'nombre à virgule', float: 'nombre à virgule (float)', decimal: 'nombre décimal précis',
    string: 'texte', char: 'caractère (une seule lettre)', bool: 'booléen (true / false)', void: 'rien',
    object: 'objet', '<Null>': 'null (aucune valeur)', ConsoleKeyInfo: 'touche lue par ReadKey()', ConsoleKey: 'nom de touche',
    ConsoleColor: 'couleur de la console', Random: 'générateur de hasard', DateTime: 'date/heure'
  };
  function tfr(t) {
    t = cleanType(t);
    if (!t) return 'ce type';
    var base;
    if (/\[[,\s]*\]$/.test(t)) base = 'tableau';
    else if (/^List</.test(t)) base = 'liste';
    else if (/^\(.*\)$/.test(t)) base = 'tuple';
    else if (/\?$/.test(t) && TYPE_FR[t.slice(0, -1)]) base = TYPE_FR[t.slice(0, -1)] + ' qui peut être null';
    else base = TYPE_FR[t];
    if (t === '<Null>') return c('null');
    return base ? base + ' (' + c(t) + ')' : c(t);
  }
  function defVal(t) {
    t = cleanType(t);
    if (/^(int|long|short|byte|uint|ulong|sbyte|ushort)$/.test(t)) return '0';
    if (t === 'double') return '0.0';
    if (t === 'float') return '0f';
    if (t === 'decimal') return '0m';
    if (t === 'bool') return 'false';
    if (t === 'string') return '""';
    if (t === 'char') return '\' \'';
    var m = /^(\w+)\[\]$/.exec(t);
    if (m) return 'new ' + m[1] + '[0]';
    if (/^List</.test(t)) return 'new ' + t + '()';
    return 'default';
  }
  function isSimpleExpr(e) { return /^-?[\w.]+(\([^()]*\))?(\[[^\[\]]*\])?$/.test(String(e).trim()) || /^"[^"]*"$/.test(String(e).trim()); }
  function wrap(e) { return isSimpleExpr(e) ? e : '(' + e + ')'; }

  // Découpe une ligne « type nom = valeur; » / « nom = valeur; »
  function splitAssign(line) {
    var code = codeOf(line), s = strip(code);
    for (var i = 0; i < s.length; i++) {
      if (s[i] === '=' && s[i + 1] !== '=' && s[i + 1] !== '>' && !/[=!<>+\-*\/%&|^?]/.test(s[i - 1] || '')) {
        var lhs = code.slice(0, i), rest = code.slice(i + 1);
        var m = /^([\s\S]*?)\s*;\s*$/.exec(rest);
        var rhs = (m ? m[1] : rest).trim();
        var l = lhs.trim();
        var dm = new RegExp('^(const\\s+)?(' + TYPEW + ')\\s+([A-Za-z_]\\w*)$').exec(l);
        var type = dm && !KW[dm[2]] ? dm[2] : null;
        return {
          ind: indentOf(line), lhs: l, rhs: rhs, type: type, isConst: !!(dm && dm[1]),
          name: dm ? dm[3] : (/^[A-Za-z_][\w.\[\]]*$/.test(l) ? l : null),
          comment: commentOf(line), semi: !!m
        };
      }
    }
    return null;
  }
  function rebuild(a, rhs) {
    return a.ind + a.lhs + ' = ' + rhs + ';' + (a.comment ? ' ' + a.comment.trim() : '');
  }
  // Remplace « = » seul dans la condition d'un if / while par « == »
  function fixCondEquals(line) {
    var m = /\b(if|while)\s*\(/.exec(line);
    if (!m) return null;
    var s = strip(line);
    for (var i = m.index + m[0].length; i < s.length; i++) {
      if (s[i] === '=' && s[i + 1] !== '=' && s[i + 1] !== '>' && !/[=!<>+\-*\/%&|^]/.test(s[i - 1])) {
        return line.slice(0, i).replace(/\s*$/, ' ') + '==' + line.slice(i + 1).replace(/^\s*/, ' ');
      }
    }
    return null;
  }
  function replaceAt(line, col, from, to) {
    if (!from) return null;
    if (col > 0 && line.substr(col - 1, from.length) === from) return line.slice(0, col - 1) + to + line.slice(col - 1 + from.length);
    var re = new RegExp('(^|[^\\w])' + reEsc(from) + '(?!\\w)');
    var m = re.exec(line);
    if (!m) return null;
    var i = m.index + m[1].length;
    return line.slice(0, i) + to + line.slice(i + from.length);
  }
  function wordAt(s, col) {
    var i = col - 1;
    if (!s || i < 0 || i >= s.length) return '';
    var m = /^[A-Za-z_]\w*/.exec(s.slice(i));
    return m ? m[0] : s[i];
  }
  // nom de la méthode appelée autour de la colonne col : « Afficher » dans Afficher("5")
  function callNameAt(line, col) {
    var s = strip(line), depth = 0;
    for (var i = Math.min(col - 2, s.length - 1); i >= 0; i--) {
      if (s[i] === ')') depth++;
      else if (s[i] === '(') {
        if (depth === 0) { var m = /([A-Za-z_][\w.]*)\s*$/.exec(s.slice(0, i)); return m ? m[1] : null; }
        depth--;
      }
    }
    var m2 = /([A-Za-z_][\w.]*)\s*\(/.exec(s);
    return m2 ? m2[1] : null;
  }
  function lastPart(n) { n = String(n || ''); var i = n.lastIndexOf('.'); return i >= 0 ? n.slice(i + 1) : n; }
  function methodBase(m) { return lastPart(String(m || '').replace(/\(.*$/, '')); }

  // ------------------------------------------------------------------
  //  Extraction des paramètres à partir du message (au cas où le moteur ne les fournit pas)
  // ------------------------------------------------------------------
  function quotes(msg) {
    var r = [], re = /(?:^|[\s(])'([^']*)'(?=[\s.,;:)]|$)/g, m;
    while ((m = re.exec(msg))) { r.push(m[1]); re.lastIndex = m.index + m[0].length; }
    return r;
  }
  function num(msg, re) { var m = re.exec(msg); return m ? +m[1] : undefined; }
  var MSGP = {
    CS0103: function (q) { return { name: q[0] }; },
    CS0117: function (q) { return { type: q[0], member: q[1] }; },
    CS1061: function (q) { return { type: q[0], member: q[1] }; },
    CS0246: function (q) { return { name: q[0] }; },
    CS0234: function (q) { return { name: q[0], namespace: q[1] }; },
    CS0029: function (q) { return { from: q[0], to: q[1] }; },
    CS0266: function (q) { return { from: q[0], to: q[1] }; },
    CS0030: function (q) { return { from: q[0], to: q[1] }; },
    CS0019: function (q) { return { op: q[0], left: q[1], right: q[2] }; },
    CS0023: function (q) { return { op: q[0], type: q[1] }; },
    CS1503: function (q, m) { return { index: num(m, /Argument (\d+)/i), from: q[0], to: q[1] }; },
    CS1501: function (q, m) { return { name: q[0], count: num(m, /arguments (\d+)/) }; },
    CS7036: function (q) { return { param: q[0], method: q[1] }; },
    CS1739: function (q) { return { method: q[0], name: q[1] }; },
    CS0165: function (q) { return { name: q[0] }; },
    CS0128: function (q) { return { name: q[0] }; },
    CS0136: function (q) { return { name: q[0] }; },
    CS0841: function (q) { return { name: q[0] }; },
    CS0219: function (q) { return { name: q[0] }; },
    CS0168: function (q) { return { name: q[0] }; },
    CS8321: function (q) { return { name: q[0] }; },
    CS1656: function (q) { return { name: q[0] }; },
    CS0177: function (q) { return { name: q[0] }; },
    CS0133: function (q) { return { name: q[0] }; },
    CS0161: function (q) { return { method: q[0] }; },
    CS0127: function (q) { return { method: q[0] }; },
    CS0126: function (q) { return { type: q[0] }; },
    CS1003: function (q) { return { expected: q[0] }; },
    CS1525: function (q) { return { token: q[0] }; },
    CS1056: function (q) { return { char: q[0] }; },
    CS0152: function (q) { return { value: q[0] }; },
    CS0163: function (q) { return { label: q[0] }; },
    CS0200: function (q) { return { property: q[0] }; },
    CS0120: function (q) { return { member: q[0] }; },
    CS0119: function (q) { return { name: q[0] }; },
    CS0118: function (q) { return { name: q[0] }; },
    CS0428: function (q) { return { method: q[0], to: q[1] }; },
    CS0021: function (q) { return { type: q[0] }; },
    CS0022: function (q, m) { return { expected: num(m, /(\d+) attendu/) }; },
    CS0173: function (q) { return { left: q[0], right: q[1] }; },
    CS0176: function (q) { return { member: q[0] }; },
    CS0305: function (q) { return { type: q[0] }; },
    CS1955: function (q) { return { member: q[0] }; },
    CS0664: function (q) { return { to: q[0], suffix: q[1] }; },
    CS0031: function (q) { return { value: q[0], to: q[1] }; },
    CS0037: function (q) { return { to: q[0] }; },
    CS0106: function (q) { return { modifier: q[0] }; },
    CS1547: function (q) { return { keyword: q[0] }; },
    CS1620: function (q, m) { return { index: num(m, /argument (\d+)/i), modifier: q[0] }; },
    CS1615: function (q, m) { return { index: num(m, /argument (\d+)/i), modifier: q[0] }; },
    CS8112: function (q) { return { name: q[0] }; },
    CS0121: function (q) { return { first: q[0], second: q[1] }; },
    CS0847: function (q) { return { length: q[0] }; },
    CS9135: function (q) { return { type: q[0] }; },
    CS0472: function (q) { return { result: q[0], type: q[1] }; },
    CS8509: function (q) { return { pattern: q[0] }; },
    NS001: function (q, m) { var i = m.indexOf(':'); return { what: i >= 0 ? m.slice(i + 1).trim() : '' }; }
  };

  // ------------------------------------------------------------------
  //  Contexte d'un diagnostic + propositions de lignes corrigées
  // ------------------------------------------------------------------
  function makeCtx(diag, code) {
    var lines = splitLines(code);
    var ln = Math.max(0, parseInt(diag.line, 10) || 0), col = Math.max(0, parseInt(diag.col, 10) || 0);
    var msg = String(diag.message || '');
    var params = {};
    try { var f = MSGP[diag.code]; if (f) params = f(quotes(msg), msg) || {}; } catch (e) { params = {}; }
    var dp = diag.params || {};
    for (var k in dp) if (Object.prototype.hasOwnProperty.call(dp, k) && dp[k] != null && dp[k] !== '') params[k] = dp[k];
    for (var k2 in params) if (params[k2] === undefined) delete params[k2];
    var text = ln >= 1 && ln <= lines.length ? lines[ln - 1] : '';
    var token = '';
    if (ln && +diag.endLine === ln && +diag.endCol > col) token = text.slice(col - 1, +diag.endCol - 1);
    else token = wordAt(text, col);
    return { d: diag, code: String(code == null ? '' : code), lines: lines, ln: ln, col: col, text: text, token: token, p: params, msg: msg, fix: null };
  }
  function L(n) { return n ? 'ligne ' + n : 'ligne indiquée'; }

  // Montre la ligne corrigée. sure = true → aussi proposée dans correctionAuto (correction mécanique fiable).
  function showFix(x, ln, apres, sure, intro) {
    if (!ln || ln > x.lines.length || apres == null) return '';
    var avant = x.lines[ln - 1];
    if (apres === avant) return '';
    if (sure && !x.fix) x.fix = { line: ln, avant: avant, apres: apres };
    var ind = indentOf(avant);
    var shown = apres.split('\n').map(function (l) { return l.indexOf(ind) === 0 ? l.slice(ind.length) : l.replace(/^\s+/, ''); }).join('\n');
    return p((intro || 'Ta ' + L(ln) + ' :')) + pre(avant.trim()) + p(sure ? 'Corrigée :' : 'Par exemple :') + pre(shown);
  }

  // Trouve où insérer un caractère oublié (« ; », « ) »…) : colle au mot précédent ;
  // si la position est en début de ligne, c'est la fin de la ligne de code précédente.
  function locateInsert(x) {
    var i = x.ln - 1;
    if (i < 0) return null;
    if (i >= x.lines.length) i = x.lines.length - 1;
    var s = x.lines[i], idx = Math.min(Math.max(x.col - 1, 0), s.length);
    if (x.ln > x.lines.length) idx = s.length;
    var cs = codeOf(s), end = cs.replace(/\s+$/, '').length;
    if (/^\s*$/.test(s.slice(0, idx)) || /^\s*$/.test(cs)) {
      var j = i - 1;
      if (!/^\s*$/.test(cs) && /^\s*$/.test(s.slice(0, idx)) && idx > 0) { j = i - 1; }
      while (j >= 0 && /^\s*$/.test(codeOf(x.lines[j]))) j--;
      if (j < 0) return { i: i, idx: end };
      return { i: j, idx: codeOf(x.lines[j]).replace(/\s+$/, '').length };
    }
    while (idx > 0 && /\s/.test(s[idx - 1])) idx--;
    if (idx > end) idx = end;
    return { i: i, idx: idx };
  }
  function insertText(line, idx, text) { return line.slice(0, idx) + text + line.slice(idx); }

  // ce qui précède l'endroit où insérer est un en-tête complet (if (…), for (…), void F(…)…) ?
  function headerAt(x, pos) {
    if (!pos) return false;
    var cl = codeOf(x.lines[pos.i]);
    return looksLikeHeader(cl.slice(0, pos.idx)) && !/^\s*=>/.test(cl.slice(pos.idx));
  }
  // la ligne se termine à l'intérieur d'un texte "… (guillemet de fin manquant) ?
  function hasOpenString(line) {
    line = String(line || '');
    var inStr = false, verb = false, inChr = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (inStr) {
        if (!verb && ch === '\\') { i++; continue; }
        if (ch === '"') { if (verb && line[i + 1] === '"') { i++; continue; } inStr = false; }
        continue;
      }
      if (inChr) { if (ch === '\\') { i++; continue; } if (ch === '\'') inChr = false; continue; }
      if (ch === '"') { inStr = true; verb = line[i - 1] === '@' || (line[i - 1] === '$' && line[i - 2] === '@'); continue; }
      if (ch === '\'') { inChr = true; continue; }
      if (ch === '/' && line[i + 1] === '/') return false;
    }
    return inStr && !verb;
  }
  // une insertion au milieu d'une ligne n'a de sens que si un nouveau mot commence juste après
  function insertOk(x, pos) {
    var line = x.lines[pos.i], rest = codeOf(line).slice(pos.idx).trim();
    if (hasOpenString(line)) return false;
    if (rest !== '' && /^\s*\(.*\)\s*$/.test(codeOf(line).slice(0, pos.idx))) return false;
    return rest === '' || /^[A-Za-z_@$"]/.test(rest);
  }
  function balanced(s) {
    var d = 0;
    for (var i = 0; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')') { d--; if (d < 0) return false; } }
    return d === 0;
  }
  function looksLikeHeader(line) {
    var t = codeOf(line).trim();
    if (/^(else|do|try|finally)$/.test(t)) return true;
    if (/^(else\s+if|if|for|foreach|while|switch|catch|using)\s*\(.*\)$/.test(t) && balanced(strip(t))) return true;
    var m = new RegExp('^(?:static\\s+)?(' + TYPEW + ')\\s+([A-Za-z_]\\w*)\\s*\\([^;]*\\)$').exec(t);
    return !!(m && !KW[m[1]]);
  }

  // ------------------------------------------------------------------
  //  Le catalogue
  // ------------------------------------------------------------------
  var CAT = {};
  function def(code, e) { e.code = code; CAT[code] = e; }
  function ex(faux, juste) { return { faux: faux, juste: juste }; }

  var TIP_BRACES = 'Astuce Visual Studio : clique juste après une ' + c('{') + ', la ' + c('}') + ' correspondante est surlignée. ' + c('Ctrl+K, Ctrl+D') + ' remet l\'indentation en ordre et montre où ça « déraille ».';

  // ============================ SYNTAXE ============================
  def('CS1002', {
    titre: 'Il manque un point-virgule', categorie: 'syntaxe', lien: '#erreurs-syntaxe',
    messageVS: '; attendu', params: [],
    resume: 'Une instruction doit se terminer par ' + c(';') + '.',
    exemple: ex('Console.WriteLine("Bonjour")\nint age = 16', 'Console.WriteLine("Bonjour");\nint age = 16;'),
    explique: function (x) {
      var pos = locateInsert(x), where = pos ? pos.i + 1 : x.ln;
      if (headerAt(x, pos)) {
        return p('Le compilateur attendait un ' + c(';') + ', mais la ' + L(where) + ' ressemble au début d\'un ' + c('if') + ', d\'une boucle ou d\'une fonction : après cette ligne, il ne faut pas de ' + c(';') + ' mais un bloc entre accolades ' + c('{ }') + '.') +
          p('Le vrai problème est sûrement une ' + c('{') + ' oubliée juste après cette ligne.');
      }
      var s = 'Chaque instruction C# se termine par un point-virgule ' + c(';') + ', comme une phrase se termine par un point. Le compilateur arrive à la fin de l\'instruction de la ' + L(where) + ' sans trouver de ' + c(';') + '.';
      if (where !== x.ln) s += ' (L\'erreur est signalée ' + L(x.ln) + ', mais c\'est bien la fin de la ' + L(where) + ' qu\'il faut corriger : le compilateur ne s\'en rend compte qu\'en lisant la suite.)';
      return p(s) + p('Rappel : on ne met PAS de ' + c(';') + ' après ' + c('if (…)') + ', ' + c('for (…)') + ', ' + c('while (…)') + ' ni après une ' + c('}') + '.');
    },
    corrige: function (x) {
      var pos = locateInsert(x);
      if (!pos) return p('Ajoute ' + c(';') + ' à la fin de l\'instruction.');
      var line = x.lines[pos.i];
      if (headerAt(x, pos)) {
        var hInd = indentOf(line), after = codeOf(line).slice(pos.idx).trim();
        return p('Ajoute une accolade ouvrante ' + c('{') + ' après ' + c(codeOf(line).slice(0, pos.idx).trim()) + ' (et la ' + c('}') + ' correspondante à la fin du bloc).') +
          showFix(x, pos.i + 1, line.slice(0, pos.idx).replace(/\s+$/, '') + '\n' + hInd + '{' + (after ? '\n' + hInd + '    ' + after + '\n' + hInd + '}' : ''), false);
      }
      if (hasOpenString(line)) return p('Un texte de la ' + L(pos.i + 1) + ' n\'est pas fermé (guillemet ' + c('"') + ' de fin manquant) : corrige d\'abord ça, cette erreur disparaîtra sûrement avec.');
      if (codeOf(line).slice(0, pos.idx).replace(/\s+$/, '').slice(-1) === ';' || !insertOk(x, pos)) return p('Ajoute ' + c(';') + ' à la fin de l\'instruction. Si la ligne semble correcte, regarde l\'erreur précédente de la liste : celle-ci en est peut-être une conséquence.');
      var fixed = insertText(line, pos.idx, ';');
      return p('Ajoute ' + c(';') + ' à la fin de l\'instruction :') + showFix(x, pos.i + 1, fixed, true);
    }
  });

  def('CS1003', {
    titre: 'Erreur de syntaxe : un symbole manque', categorie: 'syntaxe', lien: '#erreurs-syntaxe',
    messageVS: 'Erreur de syntaxe, \',\' attendu', params: ['expected'],
    resume: 'Il manque un symbole précis (souvent un ' + c(';') + ' oublié à la ligne précédente, une virgule ou une parenthèse).',
    exemple: ex('int age = 16\nConsole.WriteLine(age);', 'int age = 16;\nConsole.WriteLine(age);'),
    explique: function (x) {
      var e = x.p.expected || ',';
      var pos = locateInsert(x), line = pos ? x.lines[pos.i] : x.text;
      var atEnd = pos && codeOf(line).slice(pos.idx).trim() === '';
      if (e === '(' && /^\s*(if|while|for|foreach|switch)\b/.test(line)) {
        return p('Après ' + c(line.trim().split(/\W/)[0]) + ', la condition doit être <strong>entre parenthèses</strong> : ' + c('if (x > 3)') + ', pas ' + c('if x > 3') + '.');
      }
      if ((e === ',' || e === ';') && atEnd) {
        return p('Le compilateur attendait ' + c(e) + ', mais en réalité il manque presque toujours le <strong>point-virgule</strong> à la fin de la ' + L(pos.i + 1) + '.') +
          p('Sans ' + c(';') + ', le compilateur croit que l\'instruction continue sur la ligne suivante, et il est perdu en lisant le mot suivant.');
      }
      if (e === ',' && pos) {
        var before = codeOf(line).slice(0, pos.idx).trim().slice(-1), after = codeOf(line).slice(pos.idx).trim()[0];
        if (before === '"' || after === '"' || after === '$') {
          return p('Deux morceaux sont collés sans rien entre eux. Pour <strong>coller du texte</strong> avec une variable ou un autre texte, il faut un ' + c('+') + ' (ou une chaîne interpolée ' + c('$"…{x}…"') + ').');
        }
        return p('Le compilateur attendait une virgule ' + c(',') + ' : il manque sûrement une virgule entre deux arguments, ou un opérateur (' + c('+') + ', ' + c('-') + ', ' + c('*') + '…) entre deux valeurs.');
      }
      return p('Le compilateur attendait le symbole ' + c(e) + ' à cet endroit (' + L(x.ln) + '). Regarde ce qui précède : une parenthèse, un crochet ou un guillemet est peut-être mal fermé.');
    },
    corrige: function (x) {
      var e = x.p.expected || ',';
      var pos = locateInsert(x);
      if (!pos) return p('Ajoute ' + c(e) + ' à l\'endroit indiqué.');
      var line = x.lines[pos.i];
      var m = /^(\s*)(if|while|switch|foreach|for)\s+(?!\()(.+?)\s*(\{?)\s*$/.exec(codeOf(line));
      if (e === '(' && m) {
        return showFix(x, pos.i + 1, m[1] + m[2] + ' (' + m[3] + ')' + (m[4] ? ' {' : ''), true);
      }
      var rest = codeOf(line).slice(pos.idx).trim();
      if (hasOpenString(line)) return p('Un texte de la ' + L(pos.i + 1) + ' n\'est pas fermé (guillemet ' + c('"') + ' de fin manquant) : corrige d\'abord ça, cette erreur disparaîtra sûrement avec.');
      if ((e === ',' || e === ';') && rest === '') {
        if (looksLikeHeader(line)) return p('Vérifie la ' + L(pos.i + 1) + ' : il manque peut-être une ' + c('{') + ' après.');
        return p('Ajoute ' + c(';') + ' à la fin de la ' + L(pos.i + 1) + ' :') + showFix(x, pos.i + 1, insertText(line, pos.idx, ';'), true);
      }
      if (e === ',') {
        var before = codeOf(line).slice(0, pos.idx).trim().slice(-1), after = rest[0];
        if (before === '"' || after === '"' || after === '$') {
          return p('Ajoute ' + c('+') + ' entre les deux morceaux :') + showFix(x, pos.i + 1, line.slice(0, pos.idx) + ' +' + line.slice(pos.idx), true);
        }
        return p('Ajoute la virgule (ou l\'opérateur) qui manque entre les deux valeurs.');
      }
      if (e === ')' || e === ']' || e === '}' || e === '>') return p('Ajoute ' + c(e) + ' à l\'endroit indiqué :') + showFix(x, pos.i + 1, insertText(line, pos.idx, e), true);
      return p('Ajoute ' + c(e) + ' à l\'endroit indiqué, ou vérifie la ligne précédente (un ' + c(';') + ' oublié provoque souvent cette erreur).');
    }
  });

  def('CS1513', {
    titre: 'Il manque une accolade fermante }', categorie: 'syntaxe', lien: '#erreurs-syntaxe',
    messageVS: '} attendue', params: [],
    resume: 'Une accolade ouvrante ' + c('{') + ' n\'est jamais refermée.',
    exemple: ex('for (int i = 0; i < 3; i++)\n{\n    Console.WriteLine(i);\n', 'for (int i = 0; i < 3; i++)\n{\n    Console.WriteLine(i);\n}'),
    explique: function (x) {
      var b = braceInfo(x.code);
      var s = 'Chaque ' + c('{') + ' doit avoir sa ' + c('}') + '. Le compilateur arrive ' + (x.ln >= x.lines.length - 1 ? 'à la fin du fichier' : 'à la ' + L(x.ln)) + ' alors qu\'un bloc est encore ouvert.';
      var cnt = 'Ton code contient ' + plural(b.opens, 'accolade ouvrante', 'accolades ouvrantes') + ' ' + c('{') + ' et ' + plural(b.closes, 'fermante', 'fermantes') + ' ' + c('}') + '.';
      if (b.opens > b.closes) cnt += ' Il en manque donc ' + (b.opens - b.closes) + '.';
      else if (b.opens === b.closes) cnt += ' Le compte est bon : le problème vient peut-être d\'une parenthèse ou d\'un guillemet mal fermé juste avant, ou d\'une ' + c('}') + ' mal placée.';
      return p(s) + p(cnt);
    },
    corrige: function (x) {
      var g = guessMissingClose(x.code), out = '';
      if (g) {
        var open = x.lines[g.open - 1] || '';
        out += p('Le bloc ouvert à la ' + L(g.open) + ' (' + c(open.trim()) + ') ne semble jamais refermé.');
        out += p(g.before ? 'Ajoute ' + c('}') + ' juste <strong>avant la ' + L(g.before) + '</strong> (' + c((x.lines[g.before - 1] || '').trim()) + '), au même niveau d\'indentation que la ' + L(g.open) + '.' : 'Ajoute ' + c('}') + ' à la fin du bloc (probablement à la fin du fichier).');
      } else out += p('Repère la ' + c('{') + ' qui n\'a pas de partenaire et ajoute la ' + c('}') + ' à la fin de son bloc.');
      return out + p(TIP_BRACES);
    }
  });

  def('CS1514', {
    titre: 'Il manque une accolade ouvrante {', categorie: 'syntaxe', lien: '#structure-blocs-accolades',
    messageVS: '{ attendue', params: [],
    resume: 'Un bloc (fonction, switch…) doit commencer par ' + c('{') + '.',
    exemple: ex('switch (choix)\n    case 1: Console.WriteLine("Un"); break;\n}', 'switch (choix)\n{\n    case 1: Console.WriteLine("Un"); break;\n}'),
    explique: function (x) {
      return p('Après l\'en-tête d\'une fonction, d\'un ' + c('switch') + ' ou d\'un ' + c('try') + ', le compilateur attend un bloc qui commence par ' + c('{') + '. Ici, il trouve autre chose (' + L(x.ln) + ').');
    },
    corrige: function (x) {
      var pos = locateInsert(x);
      var s = p('Ajoute ' + c('{') + ' sur la ligne juste après l\'en-tête, et vérifie que le bloc se termine bien par ' + c('}') + '.');
      if (pos && looksLikeHeader(x.lines[pos.i])) s += showFix(x, pos.i + 1, x.lines[pos.i].replace(/\s*$/, '') + '\n' + indentOf(x.lines[pos.i]) + '{', true);
      return s;
    }
  });

  def('CS1026', {
    titre: 'Il manque une parenthèse fermante )', categorie: 'syntaxe', lien: '#erreurs-syntaxe',
    messageVS: ') attendue', params: [],
    resume: 'Une parenthèse ' + c('(') + ' n\'est pas refermée.',
    exemple: ex('Console.WriteLine("Bonjour";\nif (age > 18 {', 'Console.WriteLine("Bonjour");\nif (age > 18) {'),
    explique: function (x) {
      var s = strip(codeOf(x.text)), o = (s.match(/\(/g) || []).length, f = (s.match(/\)/g) || []).length;
      var t = 'Chaque ' + c('(') + ' doit avoir sa ' + c(')') + '. Le compilateur attendait une parenthèse fermante à la ' + L(x.ln) + '.';
      if (o > f) t += ' Cette ligne contient ' + o + ' ' + c('(') + ' mais seulement ' + f + ' ' + c(')') + '.';
      return p(t) + p('Quand on imbrique des appels (' + c('int.Parse(Console.ReadLine())') + '), il faut fermer <strong>chaque</strong> parenthèse.');
    },
    corrige: function (x) {
      var pos = locateInsert(x), st = strip(codeOf(x.text));
      if (!pos || pos.i !== x.ln - 1 || (st.match(/\(/g) || []).length <= (st.match(/\)/g) || []).length || hasOpenString(x.text)) return p('Ajoute la ' + c(')') + ' qui manque (chaque ' + c('(') + ' ouverte doit être refermée). Si la ligne semble correcte, regarde l\'erreur précédente de la liste.');
      return p('Ajoute ' + c(')') + ' à l\'endroit indiqué :') + showFix(x, x.ln, insertText(x.text, pos.idx, ')'), true);
    }
  });

  def('CS1525', {
    titre: 'Quelque chose ne va pas dans l\'expression', categorie: 'syntaxe', lien: '#operateurs',
    messageVS: 'Terme d\'expression \';\' non valide', params: ['token'],
    resume: 'Le compilateur trouve un symbole ou un mot qui n\'a rien à faire à cet endroit d\'un calcul.',
    exemple: ex('int total = prix + ;\nif (x =< 3) { }', 'int total = prix + 5;\nif (x <= 3) { }'),
    explique: function (x) {
      var t = x.p.token || x.token || '?', line = codeOf(x.text);
      if (/=</.test(line)) return p('L\'opérateur ' + c('=<') + ' n\'existe pas en C#. On écrit « plus petit ou égal » ' + c('<=') + ' (le ' + c('<') + ' d\'abord, comme on le dit).');
      if (/<>/.test(line)) return p('L\'opérateur ' + c('<>') + ' n\'existe pas en C#. « Différent de » s\'écrit ' + c('!=') + '.');
      if (/^(int|double|string|bool|char|long|decimal|float)$/.test(t) && /TryParse\s*\(/.test(line)) return p('Dans ' + c('TryParse') + ', le 2e argument doit être précédé du mot ' + c('out') + ' : ' + c('int.TryParse(texte, out int nombre)') + '. Sans ' + c('out') + ', le compilateur ne comprend pas pourquoi il y a un nom de type au milieu des arguments.');
      if (t === 'else') return p(c('else') + ' doit venir <strong>juste après</strong> le bloc du ' + c('if') + '. Il ne peut pas apparaître au milieu d\'une expression ou après un ' + c(';') + '.');
      if (t === '{') return p('Les accolades ' + c('{ 1, 2, 3 }') + ' toutes seules ne s\'utilisent qu\'à la <strong>déclaration</strong> d\'un tableau. Pour donner un nouveau contenu à un tableau existant, il faut ' + c('new int[] { 1, 2, 3 }') + ' (ou ' + c('[1, 2, 3]') + ').');
      if (t === ';' || t === ')' || t === ',' || t === ']') return p('L\'expression est <strong>incomplète</strong> : le compilateur trouve ' + c(t) + ' alors qu\'il attendait encore une valeur (un nombre, une variable…). Il manque sûrement quelque chose après un opérateur (' + c('+') + ', ' + c('=') + ', ' + c('&&') + '…) ou il y a une virgule en trop.');
      if (/^(int|double|string|bool|char|long|decimal|float|var|void)$/.test(t)) return p(c(t) + ' est un <strong>nom de type</strong>, pas une valeur : on ne peut pas l\'utiliser dans un calcul ou comme argument.');
      return p('Le compilateur ne s\'attendait pas à trouver ' + c(t) + ' à cet endroit de l\'expression (' + L(x.ln) + '). Vérifie les opérateurs et les parenthèses autour.');
    },
    corrige: function (x) {
      var t = x.p.token || x.token || '', line = x.text, f;
      if (/=</.test(line)) return showFix(x, x.ln, line.replace('=<', '<='), true);
      if (/<>/.test(line)) return showFix(x, x.ln, line.replace('<>', '!='), true);
      if (/TryParse\s*\(/.test(line) && (f = line.replace(/,\s*(int|double|string|bool|char|long|decimal|float)\s+(\w+)/, ', out $1 $2')) !== line) return showFix(x, x.ln, f, true);
      if (t === '{') {
        var a = splitAssign(line), d = a && a.name ? findDecls(x.code, a.name).filter(function (dd) { return dd.line < x.ln; }) : [];
        if (a && d.length && /\[\]$/.test(d[0].type)) return showFix(x, x.ln, line.replace(/=\s*\{/, '= new ' + d[0].type + ' {'), true);
        return p('Écris ' + c('new int[] { … }') + ' (avec le bon type) au lieu de ' + c('{ … }') + ' seul.');
      }
      if (t === 'else') return p('Enlève le ' + c(';') + ' qui suit le ' + c('if (…)') + ', et mets des accolades ' + c('{ }') + ' autour des instructions du ' + c('if') + '.');
      return p('Relis l\'expression de la ' + L(x.ln) + ' : chaque opérateur doit avoir une valeur à gauche et à droite, et chaque parenthèse ouverte doit être fermée.');
    }
  });

  def('CS1010', {
    titre: 'Texte pas fermé (guillemet manquant)', categorie: 'syntaxe', lien: '#strings',
    messageVS: 'Saut de ligne dans la constante', params: [],
    resume: 'Un texte commence par ' + c('"') + ' mais le guillemet de fin manque sur la même ligne.',
    exemple: ex('Console.WriteLine("Bonjour);', 'Console.WriteLine("Bonjour");'),
    explique: function (x) {
      var s = p('Un texte (' + c('string') + ') commence par ' + c('"') + ' et doit se terminer par ' + c('"') + ' <strong>sur la même ligne</strong>. À la ' + L(x.ln) + ', le guillemet de fin manque : le compilateur avale tout le reste de la ligne comme du texte.');
      if (/\\"\s*\)?\s*;?\s*$/.test(codeOf(x.text))) s += p('Attention : ' + c('\\"') + ' n\'est pas une fin de texte, c\'est un guillemet <em>dans</em> le texte. Pour finir par une barre oblique inverse, écris ' + c('\\\\"') + '.');
      return s + p('Pour aller à la ligne dans un texte, utilise ' + c('\\n') + ' ou un deuxième ' + c('Console.WriteLine') + '.');
    },
    corrige: function (x) {
      var line = x.text, start = x.col - 1;
      if (line[start] !== '"') start = line.lastIndexOf('"');
      if (start < 0) return p('Ajoute le ' + c('"') + ' de fin du texte.');
      var before = line.slice(0, start + 1), rest = line.slice(start + 1);
      var m = /^(.*?)(\)*\s*;?\s*)$/.exec(rest.replace(/\s+$/, ''));
      if (!m) return p('Ajoute le ' + c('"') + ' de fin du texte.');
      return p('Ferme le texte avec ' + c('"') + ' (vérifie que le texte s\'arrête bien au bon endroit) :') + showFix(x, x.ln, before + m[1] + '"' + m[2], true);
    }
  });

  def('CS1012', {
    titre: 'Guillemets simples pour un texte', categorie: 'syntaxe', lien: '#variables-string-char',
    messageVS: 'Trop de caractères dans le littéral de caractère', params: [],
    resume: c('\'A\'') + ' (guillemets simples) = UN seul caractère. Un texte s\'écrit avec des guillemets doubles ' + c('"Arthur"') + '.',
    exemple: ex('string nom = \'Arthur\';', 'string nom = "Arthur";'),
    explique: function (x) {
      return p('En C#, les guillemets simples ' + c('\'…\'') + ' servent pour UN SEUL caractère (type ' + c('char') + ', ex. ' + c('\'o\'') + '). Ici, il y a plusieurs caractères entre les guillemets simples (' + L(x.ln) + ').') +
        p('Pour un texte de plusieurs lettres (type ' + c('string') + '), il faut des guillemets <strong>doubles</strong> ' + c('"…"') + '.');
    },
    corrige: function (x) {
      var line = x.text, i = x.col - 1;
      if (line[i] !== '\'') i = line.indexOf('\'');
      var j = i >= 0 ? line.indexOf('\'', i + 1) : -1;
      if (i < 0 || j < 0) return p('Remplace les guillemets simples par des guillemets doubles.');
      var content = line.slice(i + 1, j);
      var fixed = line.slice(0, i) + '"' + content.replace(/"/g, '\\"') + '"' + line.slice(j + 1);
      fixed = fixed.replace(/^(\s*)char(\s+\w+\s*=)/, '$1string$2');
      return p('Remplace les guillemets simples par des guillemets doubles' + (/^\s*char\s/.test(line) ? ' et le type ' + c('char') + ' par ' + c('string') : '') + ' :') + showFix(x, x.ln, fixed, true);
    }
  });

  def('CS1011', {
    titre: 'Caractère vide \'\'', categorie: 'syntaxe', lien: '#variables-string-char',
    messageVS: 'Littéral de caractère vide', params: [],
    resume: c('\'\'') + ' ne contient aucun caractère : un ' + c('char') + ' doit en contenir exactement un.',
    exemple: ex('char separateur = \'\';', 'char separateur = \' \';   // un espace\nstring vide = "";        // texte vide'),
    explique: function (x) {
      return p('Un ' + c('char') + ' contient toujours <strong>exactement un</strong> caractère. ' + c('\'\'') + ' (deux guillemets simples collés) ne contient rien : ça n\'existe pas.') +
        p('Pour un texte vide, on utilise un ' + c('string') + ' : ' + c('""') + ' ou ' + c('string.Empty') + '.');
    },
    corrige: function (x) {
      var i = x.text.indexOf('\'\'');
      var s = p('Mets un caractère entre les guillemets (par exemple un espace ' + c('\' \'') + '), ou utilise un texte vide ' + c('""') + ' si la variable est un ' + c('string') + '.');
      if (i >= 0) s += showFix(x, x.ln, x.text.slice(0, i) + '\' \'' + x.text.slice(i + 2), false);
      return s;
    }
  });

  def('CS1009', {
    titre: 'Barre oblique inverse \\ dans un texte', categorie: 'syntaxe', lien: '#strings-echappement',
    messageVS: 'Séquence d\'échappement non reconnue', params: [],
    resume: 'Dans un texte, ' + c('\\') + ' annonce un caractère spécial (' + c('\\n') + ', ' + c('\\t') + ', ' + c('\\"') + '…). Pour écrire un vrai ' + c('\\') + ', on double : ' + c('\\\\') + '.',
    exemple: ex('string chemin = "C:\\dossier\\fichier.txt";', 'string chemin = "C:\\\\dossier\\\\fichier.txt";\nstring chemin2 = @"C:\\dossier\\fichier.txt";'),
    explique: function (x) {
      var seq = x.text.substr(x.col - 1, 2);
      return p('Dans un texte, la barre ' + c('\\') + ' sert à écrire des caractères spéciaux : ' + c('\\n') + ' (retour à la ligne), ' + c('\\t') + ' (tabulation), ' + c('\\"') + ' (guillemet), ' + c('\\\\') + ' (une vraie barre).' +
        (seq[0] === '\\' && seq.length === 2 ? ' Mais ' + c(seq) + ' ne fait pas partie de la liste (' + L(x.ln) + ').' : ''));
    },
    corrige: function (x) {
      var s = p('Double la barre (' + c('\\\\') + ') ou mets un ' + c('@') + ' devant le texte pour que les ' + c('\\') + ' soient pris tels quels : ' + c('@"C:\\dossier"') + '.');
      if (x.text[x.col - 1] === '\\') s += showFix(x, x.ln, x.text.slice(0, x.col - 1) + '\\' + x.text.slice(x.col - 1), true);
      return s;
    }
  });

  def('CS1039', {
    titre: 'Texte @"…" pas fermé', categorie: 'syntaxe', lien: '#strings-verbatim',
    messageVS: 'Littéral de chaîne inachevé', params: [],
    resume: 'Un texte verbatim ' + c('@"…"') + ' n\'a pas de guillemet de fin.',
    exemple: ex('string chemin = @"C:\\dossier;', 'string chemin = @"C:\\dossier";'),
    explique: function (x) { return p('Le texte qui commence par ' + c('@"') + ' à la ' + L(x.ln) + ' n\'est jamais fermé : un texte verbatim peut s\'étaler sur plusieurs lignes, donc le compilateur continue jusqu\'à la fin du fichier sans trouver le ' + c('"') + ' de fin.'); },
    corrige: function () { return p('Ajoute le ' + c('"') + ' de fin à l\'endroit où le texte doit s\'arrêter. Dans un ' + c('@"…"') + ', un guillemet à l\'intérieur du texte s\'écrit ' + c('""') + '.'); }
  });

  def('CS1035', {
    titre: 'Commentaire /* jamais fermé', categorie: 'syntaxe', lien: '#structure-commentaires',
    messageVS: 'Fin de fichier trouvée, \'*/\' attendu', params: [],
    resume: 'Un commentaire ' + c('/*') + ' doit se terminer par ' + c('*/') + '.',
    exemple: ex('/* Programme du lapin\nConsole.WriteLine("Début");', '/* Programme du lapin */\nConsole.WriteLine("Début");'),
    explique: function (x) { return p('Un commentaire sur plusieurs lignes commence par ' + c('/*') + ' et se termine par ' + c('*/') + '. Celui de la ' + L(x.ln) + ' n\'est jamais fermé : tout le reste du fichier est donc ignoré.'); },
    corrige: function () { return p('Ajoute ' + c('*/') + ' à la fin du commentaire, ou utilise ' + c('//') + ' au début de chaque ligne de commentaire.'); }
  });

  def('CS1056', {
    titre: 'Caractère interdit dans le code', categorie: 'syntaxe', lien: '#structure',
    messageVS: 'Caractère inattendu \'§\'', params: ['char'],
    resume: 'Un caractère qui n\'existe pas en C# (souvent un guillemet « typographique » copié depuis Word ou un PDF).',
    exemple: ex('Console.WriteLine(“Bonjour”);', 'Console.WriteLine("Bonjour");'),
    explique: function (x) {
      var ch = x.p.char || x.text[x.col - 1] || '?';
      if (/[“”«»„]/.test(ch)) return p('Le caractère ' + c(ch) + ' est un guillemet « typographique » (copié depuis Word, un PDF ou un site). C# ne connaît que le guillemet droit ' + c('"') + '.');
      if (/[‘’´`]/.test(ch)) return p('Le caractère ' + c(ch) + ' est une apostrophe typographique. C# ne connaît que l\'apostrophe droite ' + c('\'') + '.');
      return p('Le caractère ' + c(ch) + ' (' + L(x.ln) + ') n\'a aucun sens en C# en dehors d\'un texte entre guillemets ou d\'un commentaire.');
    },
    corrige: function (x) {
      var f = x.text.replace(/[“”«»„]/g, '"').replace(/[‘’´]/g, '\'');
      if (f !== x.text) return p('Remplace les guillemets typographiques par des guillemets droits :') + showFix(x, x.ln, f, true);
      return p('Supprime ce caractère, ou mets-le dans un texte entre guillemets si tu voulais l\'afficher.');
    }
  });

  def('CS1001', {
    titre: 'Il manque un nom (identificateur)', categorie: 'syntaxe', lien: '#variables-nommage',
    messageVS: 'Identificateur attendu', params: [],
    resume: 'Le compilateur attend un nom de variable ou de fonction valide.',
    exemple: ex('int = 5;\nint 2emeNote = 4;', 'int note = 5;\nint note2 = 4;'),
    explique: function (x) {
      var line = codeOf(x.text);
      if (/\b(int|double|string|bool|char|long|decimal|float|var)\s*(\[\])?\s*=/.test(line)) return p('Après le type, il faut le <strong>nom</strong> de la variable : ' + c('int age = 5;') + '. Ici le nom manque (' + L(x.ln) + ').');
      if (/\b(int|double|string|bool|char|long|decimal|float|var)\s+\d/.test(line)) return p('Un nom de variable ne peut pas <strong>commencer par un chiffre</strong>. ' + c('2x') + ' est interdit, ' + c('x2') + ' est autorisé.');
      return p('Le compilateur attend un nom (de variable, de fonction ou de paramètre) à la ' + L(x.ln) + '. Un nom commence par une lettre ou ' + c('_') + ', ne contient ni espace, ni tiret, ni accent conseillé, et ne peut pas être un mot réservé (' + c('int') + ', ' + c('class') + ', ' + c('new') + '…).');
    },
    corrige: function () { return p('Donne un nom valide, par exemple ' + c('int nombreEssais = 0;') + ' (lettres et chiffres, commence par une lettre, en camelCase).'); }
  });

  def('CS1022', {
    titre: 'Accolade } en trop', categorie: 'syntaxe', lien: '#erreurs-syntaxe',
    messageVS: 'Définition de type ou d\'espace de noms, ou fin de fichier attendue', params: [],
    resume: 'Il y a une ' + c('}') + ' de trop : le compilateur pense que le programme est déjà fini.',
    exemple: ex('if (age > 18)\n{\n    Console.WriteLine("Majeur");\n}\n}', 'if (age > 18)\n{\n    Console.WriteLine("Majeur");\n}'),
    explique: function (x) {
      var b = braceInfo(x.code);
      var s = 'Le compilateur a trouvé une ' + c('}') + ' qui ne ferme rien : pour lui, le programme est terminé, et ce qui suit n\'a plus de sens.';
      if (b.extra.length) s += ' La première ' + c('}') + ' en trop est à la ' + L(b.extra[0]) + '.';
      s += ' (Ton code : ' + b.opens + ' ' + c('{') + ' et ' + b.closes + ' ' + c('}') + '.)';
      return p(s);
    },
    corrige: function (x) {
      var b = braceInfo(x.code);
      return p(b.extra.length ? 'Supprime la ' + c('}') + ' de la ' + L(b.extra[0]) + ', ou ajoute la ' + c('{') + ' qui devait l\'ouvrir (un ' + c('if') + ' ou une boucle sans accolade ouvrante ?).' : 'Cherche l\'accolade fermante en trop (souvent juste avant la ' + L(x.ln) + ').') + p(TIP_BRACES);
    }
  });

  def('CS1031', {
    titre: 'Il manque un type', categorie: 'syntaxe', lien: '#variables-types',
    messageVS: 'Type attendu', params: [],
    resume: 'Le compilateur attend un nom de type (' + c('int') + ', ' + c('string') + '…) à cet endroit.',
    exemple: ex('List<> nombres = new List<>();', 'List<int> nombres = new List<int>();'),
    explique: function (x) { return p('À la ' + L(x.ln) + ', le compilateur attend un <strong>type</strong> (' + c('int') + ', ' + c('string') + ', ' + c('double') + '…), par exemple entre les ' + c('< >') + ' d\'une ' + c('List') + ' ou après une virgule.'); },
    corrige: function () { return p('Écris le type attendu : ' + c('List<int>') + ', ' + c('List<string>') + '…'); }
  });

  def('CS7003', {
    titre: 'Type de liste manquant : List<>', categorie: 'syntaxe', lien: '#listes-creer',
    messageVS: 'Utilisation inattendue d\'un nom générique indépendant', params: [],
    resume: 'Une ' + c('List<>') + ' doit dire ce qu\'elle contient : ' + c('List<int>') + '.',
    exemple: ex('var notes = new List<>();', 'var notes = new List<int>();\nList<int> notes2 = new();'),
    explique: function () { return p('Une liste doit toujours préciser le <strong>type de ses éléments</strong> entre ' + c('< >') + ' : ' + c('List<int>') + ', ' + c('List<string>') + '…'); },
    corrige: function (x) {
      var f = x.text.replace(/List<\s*>/g, 'List<int>');
      return p('Mets le type des éléments entre les chevrons (ici ' + c('int') + ' à titre d\'exemple : adapte-le).') + showFix(x, x.ln, f, false);
    }
  });

  def('CS8641', {
    titre: 'else sans if', categorie: 'syntaxe', lien: '#conditions-if-else',
    messageVS: '\'else\' ne peut pas démarrer d\'instruction.', params: [],
    resume: 'Un ' + c('else') + ' doit suivre immédiatement le bloc d\'un ' + c('if') + '.',
    exemple: ex('if (age >= 18);\n{\n    Console.WriteLine("Majeur");\n}\nelse\n{\n    Console.WriteLine("Mineur");\n}', 'if (age >= 18)\n{\n    Console.WriteLine("Majeur");\n}\nelse\n{\n    Console.WriteLine("Mineur");\n}'),
    explique: function () {
      return p('Le compilateur trouve un ' + c('else') + ' qui n\'est pas collé à un ' + c('if') + '. Causes fréquentes :') +
        ul(['un ' + c(';') + ' juste après ' + c('if (…)') + ' : le ' + c('if') + ' se termine là ;',
          'un ' + c('if') + ' sans accolades avec <strong>deux</strong> instructions : seule la première fait partie du ' + c('if') + ' ;',
          'une instruction (ou une ' + c('}') + ' en trop) entre la fin du bloc du ' + c('if') + ' et le ' + c('else') + '.']);
    },
    corrige: function () { return p('Mets toujours des accolades ' + c('{ }') + ' après le ' + c('if') + ' et après le ' + c('else') + ', et pas de ' + c(';') + ' après ' + c('if (…)') + '.'); }
  });

  def('CS1529', {
    titre: 'using doit être tout en haut', categorie: 'syntaxe', lien: '#structure-program-cs',
    messageVS: 'Une clause using doit précéder tous les autres éléments définis dans l\'espace de noms sauf les déclarations d\'alias extern', params: [],
    resume: 'Les lignes ' + c('using …;') + ' se placent au tout début du fichier.',
    exemple: ex('Console.WriteLine("Début");\nusing System.Diagnostics;', 'using System.Diagnostics;\n\nConsole.WriteLine("Début");'),
    explique: function (x) { return p('Les ' + c('using') + ' doivent être <strong>avant toute instruction</strong>. Ici, celui de la ' + L(x.ln) + ' arrive après du code.'); },
    corrige: function (x) { return p('Déplace la ' + L(x.ln) + ' tout en haut du fichier. (Pour ' + c('Console') + ', ' + c('Math') + ', ' + c('List') + ', ' + c('Thread') + '… tu n\'as besoin d\'aucun using : ils sont déjà inclus.)'); }
  });

  def('CS8803', {
    titre: 'Instructions après une classe', categorie: 'syntaxe', lien: '#bonnes-pratiques-procedural',
    messageVS: 'Les instructions de niveau supérieur doivent précéder les déclarations d\'espace de noms et de type.', params: [],
    resume: 'Le code du programme doit être avant toute ' + c('class') + ' / ' + c('namespace') + '.',
    exemple: ex('class Outils { }\nConsole.WriteLine("Bonjour");', 'Console.WriteLine("Bonjour");\n// fonctions locales ici, pas de class'),
    explique: function () { return p('Dans ' + c('Program.cs') + ' moderne, les instructions du programme doivent venir <strong>avant</strong> les déclarations de ' + c('class') + ' ou de ' + c('namespace') + '. Au test M319, on reste en procédural : pas de classe, uniquement des fonctions locales.'); },
    corrige: function () { return p('Supprime la ' + c('class') + ' et transforme ses méthodes en <strong>fonctions locales</strong> (sans ' + c('static') + ' ni ' + c('public') + '), placées dans le même fichier que le reste du code.'); }
  });

  def('CS1660', {
    titre: '=> au lieu de >=', categorie: 'syntaxe', lien: '#operateurs-comparaison',
    messageVS: 'Impossible de convertir expression lambda en type \'bool\', car il ne s\'agit pas d\'un type délégué', params: [],
    resume: '« Plus grand ou égal » s\'écrit ' + c('>=') + ' ; ' + c('=>') + ' est tout autre chose (une flèche « lambda »).',
    exemple: ex('if (age => 18) { }', 'if (age >= 18) { }'),
    explique: function () { return p('Tu as écrit ' + c('=>') + ' (une « flèche », utilisée pour les lambdas et les fonctions courtes). Pour comparer, « plus grand ou égal » s\'écrit ' + c('>=') + ' : le ' + c('>') + ' d\'abord, comme on le dit à voix haute.'); },
    corrige: function (x) {
      if (/=>/.test(x.text) && /\b(if|while)\s*\(|\?|&&|\|\|/.test(x.text)) return showFix(x, x.ln, x.text.replace('=>', '>='), true);
      return p('Remplace ' + c('=>') + ' par ' + c('>=') + '.');
    }
  });

  def('CS1073', {
    titre: 'Mot ou symbole inattendu', categorie: 'syntaxe', lien: '#operateurs-comparaison',
    messageVS: 'Jeton inattendu \'3\'', params: ['token'],
    resume: 'Un mot ou un symbole arrive là où le compilateur ne l\'attend pas (souvent un opérateur mal écrit comme ' + c('<>') + ').',
    exemple: ex('if (choix <> 3) { }', 'if (choix != 3) { }'),
    explique: function (x) {
      var line = codeOf(x.text), t = x.p.token || x.token || '?';
      if (/<>/.test(line)) return p('L\'opérateur ' + c('<>') + ' n\'existe pas en C#. « Différent de » s\'écrit ' + c('!=') + '.');
      return p('Le compilateur ne s\'attendait pas à trouver ' + c(t) + ' à cet endroit (' + L(x.ln) + '). Il manque souvent un opérateur, une virgule ou une parenthèse juste avant.');
    },
    corrige: function (x) {
      if (/<>/.test(x.text)) return showFix(x, x.ln, x.text.replace('<>', '!='), true);
      return p('Relis ce qui précède ' + c(x.p.token || x.token || 'ce mot') + ' : opérateur manquant, parenthèse mal placée, ou ' + c(';') + ' oublié à la ligne d\'avant.');
    }
  });

  def('CS8515', {
    titre: 'Parenthèses obligatoires après switch', categorie: 'syntaxe', lien: '#switch-syntaxe',
    messageVS: 'Des parenthèses sont obligatoires autour de l\'expression régissant switch.', params: [],
    resume: 'On écrit ' + c('switch (choix)') + ', avec des parenthèses.',
    exemple: ex('switch choix\n{\n}', 'switch (choix)\n{\n}'),
    explique: function () { return p('La valeur testée par un ' + c('switch') + ' doit être entre parenthèses : ' + c('switch (choix)') + '.'); },
    corrige: function (x) {
      var m = /^(\s*)switch\s+(?!\()([^{]+?)\s*(\{?)\s*$/.exec(codeOf(x.text));
      return m ? showFix(x, x.ln, m[1] + 'switch (' + m[2] + ')' + (m[3] ? ' {' : ''), true) : p('Ajoute les parenthèses autour de la valeur testée.');
    }
  });

  def('CS1021', {
    titre: 'Nombre trop grand', categorie: 'syntaxe', lien: '#operateurs-debordement',
    messageVS: 'La constante intégrale est trop grande', params: [],
    resume: 'Le nombre écrit dépasse même la capacité d\'un ' + c('long') + '.',
    exemple: ex('long grand = 99999999999999999999;', 'double grand = 99999999999999999999.0;'),
    explique: function () { return p('Ce nombre entier est trop grand pour tous les types entiers de C# (le plus grand, ' + c('long') + ', va jusqu\'à environ 9,2 × 10<sup>18</sup>).'); },
    corrige: function () { return p('Utilise un ' + c('double') + ' (ajoute ' + c('.0') + ' au nombre) si tu as besoin d\'un nombre aussi grand, ou vérifie que tu n\'as pas tapé trop de chiffres.'); }
  });

  def('CS8076', {
    titre: 'Accolade } manquante dans un $"…"', categorie: 'syntaxe', lien: '#strings-interpolation',
    messageVS: 'Délimiteur de fin \'}\' manquant pour l\'expression interpolée qui débute par \'{\'.', params: [],
    resume: 'Dans un texte ' + c('$"…"') + ', chaque ' + c('{') + ' doit être refermée par ' + c('}') + '.',
    exemple: ex('Console.WriteLine($"Score : {score");', 'Console.WriteLine($"Score : {score}");'),
    explique: function (x) { return p('Dans une chaîne interpolée ' + c('$"…"') + ', ' + c('{variable}') + ' insère une valeur. À la ' + L(x.ln) + ', une ' + c('{') + ' n\'est pas refermée.'); },
    corrige: function () { return p('Ajoute la ' + c('}') + ' juste après le nom de la variable. Pour afficher une vraie accolade dans un ' + c('$"…"') + ', double-la : ' + c('{{') + ' ou ' + c('}}') + '.'); }
  });

  def('CS8086', {
    titre: 'Accolade } seule dans un $"…"', categorie: 'syntaxe', lien: '#strings-accolades',
    messageVS: 'Un caractère \'}\' doit être placé dans une séquence d\'échappement (en doublant le caractère) dans une chaîne interpolée.', params: [],
    resume: 'Dans un ' + c('$"…"') + ', une accolade à afficher s\'écrit doublée : ' + c('}}') + '.',
    exemple: ex('Console.WriteLine($"Ensemble : { {a} }");', 'Console.WriteLine($"Ensemble : {{ {a} }}");'),
    explique: function () { return p('Dans une chaîne interpolée, ' + c('{') + ' et ' + c('}') + ' servent à insérer des valeurs. Pour <strong>afficher</strong> une accolade, il faut la doubler.'); },
    corrige: function () { return p('Écris ' + c('}}') + ' (et ' + c('{{') + ') pour afficher une accolade, ou enlève le ' + c('$') + ' si tu n\'insères aucune variable.'); }
  });

  // ============================ NOMS ============================
  def('CS0103', {
    titre: 'Ce nom n\'existe pas', categorie: 'noms', lien: '#erreurs-nom-inconnu',
    messageVS: 'Le nom \'agee\' n\'existe pas dans le contexte actuel', params: ['name', 'suggestion'],
    resume: 'Variable ou fonction inconnue à cet endroit : faute de frappe, majuscule, ou variable déclarée dans un autre bloc.',
    exemple: ex('for (int i = 0; i < 3; i++)\n{\n    int carre = i * i;\n}\nConsole.WriteLine(carre);', 'int carre = 0;\nfor (int i = 0; i < 3; i++)\n{\n    carre = i * i;\n}\nConsole.WriteLine(carre);'),
    lienFn: function (x) { return x._scope ? '#variables-portee' : null; },
    analyse: function (x) {
      if (x._a) return x._a;
      var n = x.p.name || x.token, a = { n: n };
      var decls = findDecls(x.code, n);
      if (decls.length) {
        var before = decls.filter(function (d) { return d.line < x.ln; });
        var d = before.length ? before[before.length - 1] : decls[0];
        a.decl = d;
        a.scope = scopeOf(x.code, d.line);
        a.fn = functionAt(x.code, d.line);
        x._scope = true;
      }
      var names = declaredNames(x.code), cand = Object.keys(names).concat(GLOBAL_NAMES);
      a.sugg = x.p.suggestion || null;
      if (!a.sugg && !a.decl) {
        if (/^(True|TRUE|False|FALSE|Null|NULL)$/.test(n)) a.sugg = n.toLowerCase();
        else if (MEMBERS.Console.split(' ').indexOf(n) >= 0 || /^(Writeline|Readline|writeLine|readLine|writeline|readline)$/.test(n)) a.prefix = 'Console.';
        else if (MEMBERS.Math.split(' ').indexOf(n) >= 0) a.prefix = 'Math.';
        else if (n === 'Stopwatch') a.using = 'System.Diagnostics';
        else a.sugg = closest(n, cand);
      }
      if (a.prefix && a.prefix === 'Console.') a.prefixName = closest(n, MEMBERS.Console.split(' ')) || n;
      if (a.prefix === 'Math.') a.prefixName = n;
      a.isCall = new RegExp('\\b' + reEsc(n) + '\\s*\\(').test(x.text);
      a.fns = findFunctions(x.code).map(function (f) { return f.name; });
      x._a = a;
      return a;
    },
    explique: function (x) {
      var a = this.analyse(x), n = a.n, s;
      if (a.decl && a.decl.line < x.ln && a.scope && a.scope.close < x.ln) {
        var inFn = a.fn && (a.scope.open === a.fn.line || a.scope.open === a.fn.line + 1) && a.scope.close === a.fn.endLine;
        s = p('La variable ' + c(n) + ' est bien déclarée ' + L(a.decl.line) + ', mais ' + (a.scope.loop ? 'dans l\'en-tête d\'une boucle : elle n\'existe que <strong>pendant la boucle</strong> (jusqu\'à la ' + c('}') + ' de la ' + L(a.scope.close) + ').' : inFn ? 'à l\'intérieur de la fonction ' + c(a.fn.name) + ' (lignes ' + a.fn.line + ' à ' + a.fn.endLine + ') : elle n\'existe que dans cette fonction.' : 'à l\'intérieur du bloc ' + c('{ }') + ' des lignes ' + a.scope.open + ' à ' + a.scope.close + '. Elle « meurt » à la ' + c('}') + ' de la ' + L(a.scope.close) + '.')) +
          p('À la ' + L(x.ln) + ', on est en dehors de ce bloc : pour le compilateur, ' + c(n) + ' n\'existe plus. C\'est la <strong>portée</strong> de la variable.');
        return s;
      }
      if (a.decl && a.decl.line > x.ln) {
        return p('La variable ' + c(n) + ' est déclarée plus bas (' + L(a.decl.line) + '), dans un autre bloc. À la ' + L(x.ln) + ', elle n\'existe pas encore : C# lit le code de haut en bas, et une variable n\'est visible que dans le bloc ' + c('{ }') + ' où elle est déclarée.');
      }
      if (a.decl) {
        return p('Une variable ' + c(n) + ' est déclarée ' + L(a.decl.line) + ', mais elle n\'est pas visible à la ' + L(x.ln) + ' : elle appartient à un autre bloc ' + c('{ }') + ' ou à une autre fonction.');
      }
      s = 'Le nom ' + c(n) + ' n\'est déclaré nulle part avant la ' + L(x.ln) + ' : le compilateur ne sait pas ce que c\'est.';
      if (a.prefix) return p(s) + p(c(n) + ' est une méthode de ' + c(a.prefix.slice(0, -1)) + ' : il faut écrire ' + c(a.prefix + a.prefixName) + ' (on dit à qui appartient la méthode).');
      if (a.using) return p(c('Stopwatch') + ' existe, mais il faut ajouter ' + c('using System.Diagnostics;') + ' tout en haut du fichier.');
      if (a.sugg) return p(s) + p(sameCI(a.sugg, n) ? 'Tu voulais sûrement écrire ' + c(a.sugg) + ' : C# fait la différence entre majuscules et minuscules (' + c(n) + ' ≠ ' + c(a.sugg) + ').' : 'Tu voulais peut-être écrire ' + c(a.sugg) + ' ? (attention à l\'orthographe et aux majuscules)');
      if (a.isCall) return p('Il n\'existe aucune fonction nommée ' + c(n) + '.' + (a.fns.length ? ' Les fonctions de ton programme sont : ' + listFr(a.fns.map(c)) + '.' : ''));
      return p(s) + p('Soit c\'est une faute de frappe, soit tu as oublié de déclarer la variable (' + c('int ' + n + ' = 0;') + '), soit tu voulais écrire un <strong>texte</strong> et il manque les guillemets (' + c('"' + n + '"') + ').');
    },
    corrige: function (x) {
      var a = this.analyse(x), n = a.n, f;
      if (a.decl && a.decl.line < x.ln && a.scope && a.scope.close < x.ln) {
        var t = a.decl.type && a.decl.type !== 'var' ? a.decl.type : 'int';
        if (a.scope.loop) {
          return p('La variable d\'une boucle ' + c('for') + ' / ' + c('foreach') + ' n\'existe que dans la boucle. Si tu as besoin d\'une valeur après la boucle :') +
            ol(['déclare une autre variable <strong>avant</strong> la boucle (au-dessus de la ' + L(a.decl.line) + ') : ' + c(t + ' dernier = ' + defVal(t) + ';'),
              'dans la boucle, copie la valeur dedans : ' + c('dernier = ' + n + ';'),
              'après la boucle, utilise ' + c('dernier') + ' au lieu de ' + c(n) + '.']);
        }
        var hdr = a.scope.open;
        if (/^\s*\{\s*$/.test(codeOf(x.lines[hdr - 1] || ''))) { hdr--; while (hdr > 1 && /^\s*$/.test(codeOf(x.lines[hdr - 1]))) hdr--; }
        return ol(['Déclare ' + c(n) + ' <strong>avant</strong> le bloc (au-dessus de la ' + L(Math.max(hdr, 1)) + '), avec une valeur de départ : ' + c(t + ' ' + n + ' = ' + defVal(t) + ';'),
          'Dans le bloc, enlève le type devant ' + c(n) + ' (on ne fait plus que lui donner une valeur : ' + c(n + ' = …;') + ').',
          'Tu peux alors l\'utiliser après le bloc.']) + (a.fn && a.fn.line < x.ln && x.ln > a.fn.endLine ? p('Si la valeur vient d\'une fonction, fais-la plutôt <strong>renvoyer</strong> avec ' + c('return') + ' et récupère-la : ' + c(t + ' resultat = ' + a.fn.name + '(…);')) : '');
      }
      if (a.decl && a.decl.line > x.ln) return p('Déplace la déclaration de ' + c(n) + ' (' + L(a.decl.line) + ') <strong>au-dessus</strong> de la ' + L(x.ln) + ', en dehors des blocs, pour qu\'elle soit visible aux deux endroits.');
      if (a.prefix && (f = replaceAt(x.text, x.col, n, a.prefix + a.prefixName))) return showFix(x, x.ln, f, true);
      if (a.using) return p('Ajoute cette ligne tout en haut du fichier :') + pre('using System.Diagnostics;');
      if (a.sugg && (f = replaceAt(x.text, x.col, n, a.sugg))) return p('Corrige le nom :') + showFix(x, x.ln, f, true);
      return ul(['Vérifie l\'orthographe et les majuscules (' + c('nombre') + ' ≠ ' + c('Nombre') + ').',
        'Si c\'est une variable, déclare-la <strong>avant</strong> de l\'utiliser, avec son type : ' + c('int ' + n + ' = 0;'),
        'Si c\'est du texte à afficher, mets-le entre guillemets : ' + c('"' + n + '"'),
        'Si elle est déclarée dans un ' + c('if') + ', une boucle ou une fonction, elle n\'existe que là-dedans (portée).']);
    }
  });

  function memberEntry(code, messageVS) {
    def(code, {
      titre: 'Cette méthode ou propriété n\'existe pas', categorie: 'noms', lien: '#erreurs-nom-inconnu',
      messageVS: messageVS, params: ['type', 'member', 'suggestion'],
      resume: 'Le nom après le point est mal écrit ou n\'existe pas pour ce type (' + c('Writeline') + ', ' + c('Lenght') + ', ' + c('.Count') + ' sur un tableau…).',
      exemple: ex('Console.Writeline("Bonjour");\nint n = texte.Lenght;', 'Console.WriteLine("Bonjour");\nint n = texte.Length;'),
      sugg: function (x) {
        if (x._s !== undefined) return x._s;
        var m = x.p.member || x.token;
        x._s = x.p.suggestion || suggestMember(x.p.type, m) || null;
        return x._s;
      },
      explique: function (x) {
        var t = cleanType(x.p.type || '?'), m = x.p.member || x.token || '?', s = this.sugg(x), key = memberKey(t);
        var out = p(c(t) + ' ne possède pas de méthode ou propriété appelée ' + c(m) + ' (' + L(x.ln) + ').');
        if (key === 'array' && /^(Count|count)$/.test(m)) out += p('Pour un <strong>tableau</strong>, le nombre de cases se lit avec ' + c('.Length') + '. ' + c('.Count') + ' est pour les ' + c('List') + '.');
        else if (key === 'List' && /^(Length|Lenght|length)$/.test(m)) out += p('Pour une <strong>List</strong>, le nombre d\'éléments se lit avec ' + c('.Count') + '. ' + c('.Length') + ' est pour les tableaux et les textes.');
        else if (/^(int|double|long|decimal|float)$/.test(key) && /^(Length|Lenght|length)$/.test(m)) out += p('Un nombre n\'a pas de longueur. Pour compter ses chiffres, convertis-le d\'abord en texte : ' + c('nombre.ToString().Length') + '.');
        else if (key === 'ConsoleColor' && s) out += p('Les couleurs de la console ont des noms <strong>anglais</strong> : ' + c('ConsoleColor.' + s) + '.');
        else if (s) out += p(sameCI(s, m) ? 'Tu voulais sûrement écrire ' + c(s) + ' : attention aux majuscules, C# les respecte exactement.' : 'Tu voulais peut-être écrire ' + c(s) + ' ?');
        else if (MEMBERS[key]) out += p('Membres utiles de ' + c(t) + ' : ' + MEMBERS[key].split(' ').slice(0, 12).map(c).join(', ') + '.');
        return out;
      },
      corrige: function (x) {
        var m = x.p.member || x.token, s = this.sugg(x), f;
        if (s && m) {
          var col = x.text.substr(x.col - 1, m.length) === m ? x.col : (x.text.indexOf('.' + m) + 2);
          if ((f = replaceAt(x.text, col, m, s))) return showFix(x, x.ln, f, true);
        }
        if (/^(int|double|long|decimal|float)$/.test(memberKey(x.p.type)) && /^(Length|Lenght|length)$/.test(m || '')) return p('Écris ' + c('.ToString().Length') + ' si tu veux le nombre de chiffres.');
        return p('Tape le point ' + c('.') + ' après ' + c(cleanType(x.p.type || 'l\'objet')) + ' et laisse l\'auto-complétion (IntelliSense) te proposer le bon nom.');
      }
    });
  }
  memberEntry('CS0117', '\'Console\' ne contient pas de définition pour \'Writeline\'');
  memberEntry('CS1061', '\'string\' ne contient pas de définition pour \'Lenght\' et aucune méthode d\'extension accessible \'Lenght\' acceptant un premier argument de type \'string\' n\'a été trouvée (une directive using ou une référence d\'assembly est-elle manquante ?)');

  def('CS0246', {
    titre: 'Ce type n\'existe pas', categorie: 'noms', lien: '#variables-types',
    messageVS: 'Le nom de type ou d\'espace de noms \'Strin\' est introuvable (vous manque-t-il une directive using ou une référence d\'assembly ?)', params: ['name', 'suggestion'],
    resume: 'Un nom de type mal écrit (' + c('Int') + ', ' + c('Strin') + ', ' + c('list') + '…) ou un ' + c('using') + ' manquant.',
    exemple: ex('Int age = 16;\nlist<string> noms = new list<string>();', 'int age = 16;\nList<string> noms = new List<string>();'),
    sugg: function (x) { var n = x.p.name || x.token; return x.p.suggestion || TYPE_ALIASES[n] || closest(n, KNOWN_TYPES); },
    explique: function (x) {
      var n = x.p.name || x.token || '?', s = this.sugg(x);
      if (n === 'Stopwatch') return p(c('Stopwatch') + ' existe, mais il est rangé dans ' + c('System.Diagnostics') + ', qui n\'est pas inclus automatiquement.');
      return p('Le type ' + c(n) + ' n\'existe pas (' + L(x.ln) + '). Les types de base s\'écrivent en minuscules : ' + c('int') + ', ' + c('double') + ', ' + c('string') + ', ' + c('bool') + ', ' + c('char') + ' ; ' + c('List') + ' et ' + c('Random') + ' prennent une majuscule.') +
        (s ? p('Tu voulais sûrement écrire ' + c(s) + '.') : '');
    },
    corrige: function (x) {
      var n = x.p.name || x.token, s = this.sugg(x), f;
      if (n === 'Stopwatch') return p('Ajoute tout en haut du fichier :') + pre('using System.Diagnostics;');
      if (s && n) { f = x.text; var re = new RegExp('(^|[^\\w.])' + reEsc(n) + '(?!\\w)', 'g'); f = f.replace(re, '$1' + s); if (f !== x.text) return showFix(x, x.ln, f, true); }
      return p('Corrige le nom du type, ou déclare la variable avec un type connu (' + c('int') + ', ' + c('string') + '…).');
    }
  });

  def('CS0234', {
    titre: 'Ce nom n\'existe pas dans cet espace de noms', categorie: 'noms', lien: '#structure-program-cs',
    messageVS: 'Le nom de type ou d\'espace de noms \'Consol\' n\'existe pas dans l\'espace de noms \'System\' (vous manque-t-il une référence d\'assembly ?)', params: ['name', 'namespace'],
    resume: 'Faute de frappe dans un nom complet comme ' + c('System.Console') + '.',
    exemple: ex('System.Consol.WriteLine("Bonjour");', 'Console.WriteLine("Bonjour");'),
    explique: function (x) {
      var n = x.p.name || '?', s = closest(n, KNOWN_TYPES.concat(['Collections', 'Threading', 'Diagnostics', 'Linq', 'Text', 'IO']));
      return p(c(x.p.namespace || 'System') + ' ne contient rien qui s\'appelle ' + c(n) + '.' + (s ? ' Tu voulais sûrement écrire ' + c(s) + '.' : '')) + p('Bon à savoir : ' + c('System.') + ' est inutile devant ' + c('Console') + ', ' + c('Math') + '… (déjà inclus).');
    },
    corrige: function (x) {
      var n = x.p.name, s = n ? closest(n, KNOWN_TYPES) : null, f;
      if (s && (f = replaceAt(x.text, x.col, n, s)) && f !== x.text) return showFix(x, x.ln, f, true);
      return p('Corrige l\'orthographe du nom (ou supprime le ' + c('System.') + ' devant).');
    }
  });

  def('CS0841', {
    titre: 'Variable utilisée avant sa déclaration', categorie: 'variables', lien: '#erreurs-nom-inconnu',
    messageVS: 'Impossible d\'utiliser la variable locale \'score\' tant qu\'elle n\'est pas déclarée', params: ['name'],
    resume: 'On utilise une variable plus haut que la ligne où elle est déclarée.',
    exemple: ex('Console.WriteLine(score);\nint score = 0;', 'int score = 0;\nConsole.WriteLine(score);'),
    explique: function (x) {
      var n = x.p.name || x.token, d = findDecls(x.code, n).filter(function (dd) { return dd.line > x.ln; })[0];
      return p('Le programme s\'exécute de haut en bas : à la ' + L(x.ln) + ', la variable ' + c(n) + ' n\'est pas encore créée' + (d ? ' (elle est déclarée seulement à la ' + L(d.line) + ')' : '') + '.');
    },
    corrige: function (x) {
      var n = x.p.name || x.token, d = findDecls(x.code, n).filter(function (dd) { return dd.line > x.ln; })[0];
      return p('Déplace la déclaration' + (d ? ' (' + c((x.lines[d.line - 1] || '').trim()) + ', ' + L(d.line) + ')' : '') + ' <strong>au-dessus</strong> de la ' + L(x.ln) + '. Si la variable est utilisée dans une fonction, déclare-la avant l\'appel de cette fonction, ou mieux : passe-la en paramètre.');
    }
  });

  // ============================ TYPES / CONVERSIONS ============================
  function convAdvice(x, from, to) {
    from = cleanType(from); to = cleanType(to);
    var a = splitAssign(x.text), cond = fixCondEquals(x.text);
    var r = { expl: '', fix: '', lien: '#conversions' };
    if (to === 'bool' && cond) {
      r.lien = '#operateurs-egal-vs-double-egal';
      r.expl = p('Dans la condition, tu as écrit ' + c('=') + ' (qui <strong>range</strong> une valeur) au lieu de ' + c('==') + ' (qui <strong>compare</strong>). Le résultat de ' + c('x = 5') + ' est un ' + c(from) + ', alors qu\'un ' + c('if') + ' / ' + c('while') + ' a besoin d\'un ' + c('bool') + ' (vrai ou faux).');
      r.fix = p('Utilise ' + c('==') + ' pour comparer :') + showFix(x, x.ln, cond, true);
      return r;
    }
    if (from === 'void') {
      r.expl = p('La méthode appelée ne renvoie <strong>rien</strong> (' + c('void') + ') : on ne peut pas ranger son « résultat » dans une variable. Par exemple ' + c('Console.WriteLine') + ' affiche, mais ne renvoie rien.');
      var m = a && /Console\.Write(?:Line)?\((.*)\)$/.exec(a.rhs);
      if (m && a.type) r.fix = p('Affiche la question, puis lis la réponse avec ' + c('Console.ReadLine()') + ' :') + showFix(x, x.ln, a.ind + 'Console.Write(' + m[1] + ');\n' + a.ind + a.lhs + ' = Console.ReadLine();', true);
      else r.fix = p('Appelle la méthode toute seule sur sa ligne, sans ' + c('=') + ', ou utilise une fonction qui renvoie une valeur.');
      return r;
    }
    if (from === 'string' && PARSABLE[to]) {
      r.lien = '#conversions-tryparse';
      r.expl = p('Tu essaies de ranger un <strong>texte</strong> (' + c('string') + ') dans une variable de type ' + tfr(to) + '. Même si le texte contient des chiffres (' + c('"16"') + '), pour C# c\'est du texte : il faut le <strong>convertir</strong>.') +
        (a && /Console\.ReadLine\(\)/.test(a.rhs) ? p(c('Console.ReadLine()') + ' renvoie <strong>toujours</strong> un ' + c('string') + ' (ce que l\'utilisateur a tapé). On le convertit avec ' + c(to + '.TryParse') + ', qui ne plante pas si l\'utilisateur tape n\'importe quoi.') : '');
      if (a && a.name && /Console\.ReadLine\(\)/.test(a.rhs) && to !== 'char') {
        var arg = a.rhs, ind = a.ind, nm = a.name;
        var block = (a.type ? ind + to + ' ' + nm + ';\n' : '') + ind + 'while (!' + to + '.TryParse(' + arg + ', out ' + nm + '))\n' + ind + '{\n' + ind + '    Console.WriteLine("Ce n\'est pas un nombre valide, recommence :");\n' + ind + '}';
        r.fix = p('Convertis la saisie avec ' + c(to + '.TryParse') + ' dans une boucle (redemande tant que ce n\'est pas valide) :') + showFix(x, x.ln, block, true) +
          p('Version courte (mais elle plante si l\'utilisateur tape des lettres) : ' + c(a.lhs + ' = ' + to + '.Parse(' + arg + ');'));
      } else if (a && /^"[^"]*"$/.test(a.rhs) && /^-?\d+([.,]\d+)?$/.test(a.rhs.slice(1, -1)) && NUM_TYPES[to]) {
        r.fix = p('Enlève les guillemets : ' + c(a.rhs) + ' est un texte, ' + c(a.rhs.slice(1, -1).replace(',', '.')) + ' est un nombre.') + showFix(x, x.ln, rebuild(a, a.rhs.slice(1, -1).replace(',', '.')), true);
      } else if (a && to === 'char' && /^"(.|\\.)"$/.test(a.rhs)) {
        r.fix = p('Un ' + c('char') + ' s\'écrit avec des guillemets simples :') + showFix(x, x.ln, rebuild(a, '\'' + a.rhs.slice(1, -1) + '\''), true);
      } else if (a && to === 'char' && /Console\.ReadLine\(\)/.test(a.rhs)) {
        r.fix = p('Pour lire <strong>une seule touche</strong> : ' + c('Console.ReadKey().KeyChar') + '. Ou prends la première lettre du texte : ' + c('Console.ReadLine()[0]') + ' (attention : plante si le texte est vide).') +
          showFix(x, x.ln, rebuild(a, a.rhs.replace('Console.ReadLine()', 'Console.ReadKey().KeyChar')), false);
      } else if (a && a.rhs) {
        r.fix = showFix(x, x.ln, rebuild(a, to + '.Parse(' + a.rhs + ')'), to !== 'char') + p('Si le texte peut être invalide (saisie de l\'utilisateur), préfère ' + c(to + '.TryParse(texte, out ' + to + ' resultat)') + '.');
      } else r.fix = p('Convertis le texte avec ' + c(to + '.TryParse(texte, out ' + to + ' nombre)') + ' ou ' + c(to + '.Parse(texte)') + '.');
      return r;
    }
    if (to === 'string' && from !== 'string') {
      r.lien = '#conversions-tostring';
      if (from === 'char') {
        r.expl = p(c('\'a\'') + ' (guillemets simples) est un ' + c('char') + ', pas un ' + c('string') + '. Un texte s\'écrit avec des guillemets doubles : ' + c('"a"') + '.');
        if (a && /^'(.|\\.)'$/.test(a.rhs)) r.fix = showFix(x, x.ln, rebuild(a, '"' + a.rhs.slice(1, -1) + '"'), true);
        else if (a) r.fix = showFix(x, x.ln, rebuild(a, wrap(a.rhs) + '.ToString()'), true);
        return r;
      }
      if (from === 'ConsoleKeyInfo') {
        r.expl = p(c('Console.ReadKey()') + ' renvoie une <strong>touche</strong> (' + c('ConsoleKeyInfo') + '), pas un texte. Le caractère tapé se trouve dans ' + c('.KeyChar') + '.');
        if (a) r.fix = showFix(x, x.ln, rebuild(a, a.rhs.replace(/(ReadKey\([^)]*\))/, '$1.KeyChar.ToString()')), true);
        return r;
      }
      r.expl = p('Tu essaies de ranger un ' + tfr(from) + ' dans une variable ' + c('string') + ' (texte). C# ne transforme pas automatiquement un nombre en texte dans une affectation.');
      if (a && a.rhs) r.fix = p('Convertis avec ' + c('.ToString()') + ' :') + showFix(x, x.ln, rebuild(a, wrap(a.rhs) + '.ToString()'), true) + p('Ou, si la variable doit contenir un nombre, change son type (' + c(from + ' ' + (a.name || 'x') + ' = …') + ').');
      else r.fix = p('Utilise ' + c('.ToString()') + ' ou une chaîne interpolée ' + c('$"{valeur}"') + '.');
      return r;
    }
    if (from === 'ConsoleKeyInfo' && (to === 'char' || to === 'ConsoleKey')) {
      r.lien = '#console-readkey';
      var mem = to === 'char' ? 'KeyChar' : 'Key';
      r.expl = p(c('Console.ReadKey()') + ' renvoie toutes les infos de la touche (' + c('ConsoleKeyInfo') + '). Le caractère se lit avec ' + c('.KeyChar') + ' et le nom de la touche avec ' + c('.Key') + '.');
      if (a) r.fix = showFix(x, x.ln, rebuild(a, a.rhs.replace(/(ReadKey\([^)]*\))/, '$1.' + mem)), true);
      return r;
    }
    if (from === 'string' && to === 'ConsoleColor') {
      r.lien = '#console-couleurs';
      r.expl = p('Une couleur de console n\'est pas un texte : on écrit ' + c('ConsoleColor.Red') + ', sans guillemets.');
      var cm = a && /^"(\w+)"$/.exec(a.rhs);
      if (cm) { var col = COLORS_FR[cm[1].toLowerCase()] || closest(cm[1], MEMBERS.ConsoleColor.split(' ')) || cm[1]; r.fix = showFix(x, x.ln, rebuild(a, 'ConsoleColor.' + col), true); }
      return r;
    }
    if (/\[[,\s]*\]$/.test(from) && !/\[/.test(to)) {
      r.lien = '#tableaux-index';
      r.expl = p('Tu essaies de mettre un <strong>tableau entier</strong> (' + c(from) + ') dans une seule variable ' + c(to) + '. Pour prendre <strong>une case</strong> du tableau, il faut un indice : ' + c('tableau[0]') + '.');
      return r;
    }
    if (to === 'bool') {
      r.lien = '#variables-bool';
      r.expl = p('Une variable ' + c('bool') + ' ne peut valoir que ' + c('true') + ' ou ' + c('false') + '. Un ' + tfr(from) + ' n\'est pas un booléen en C# (contrairement à d\'autres langages, ' + c('1') + ' ne veut pas dire vrai).') + (from === 'string' ? p('Pour tester un texte, compare-le : ' + c('reponse == "oui"') + '.') : p('Pour obtenir un booléen, fais une comparaison : ' + c('x > 0') + ', ' + c('x == 1') + '.'));
      return r;
    }
    r.expl = from && to ? p('Tu essaies de ranger une valeur de type ' + tfr(from) + ' dans une variable de type ' + tfr(to) + '. Ces deux types ne sont pas compatibles automatiquement.') :
      p('Tu essaies de ranger une valeur dans une variable d\'un autre type (' + L(x.ln) + '). C# ne convertit pas automatiquement entre types incompatibles (texte ↔ nombre, nombre ↔ booléen…).');
    r.fix = p('Vérifie le type de la variable, ou convertis la valeur (' + c('Convert.To…') + ', ' + c('.Parse') + ', ' + c('.ToString()') + ').');
    return r;
  }

  def('CS0029', {
    titre: 'Types incompatibles', categorie: 'types', lien: '#erreurs-types',
    messageVS: 'Impossible de convertir implicitement le type \'string\' en \'int\'', params: ['from', 'to'],
    resume: 'On range une valeur dans une variable du mauvais type (ex. ' + c('int age = Console.ReadLine();') + ', ou ' + c('if (x = 5)') + ').',
    exemple: ex('int age = Console.ReadLine();', 'int age;\nwhile (!int.TryParse(Console.ReadLine(), out age))\n{\n    Console.WriteLine("Entre un nombre :");\n}'),
    lienFn: function (x) { return convAdvice(x, x.p.from, x.p.to).lien; },
    explique: function (x) { return convAdvice(x, x.p.from, x.p.to).expl; },
    corrige: function (x) { x.fix = null; return convAdvice(x, x.p.from, x.p.to).fix || p('Vérifie le type de la variable et de la valeur.'); }
  });

  def('CS0266', {
    titre: 'Conversion avec perte : un cast est nécessaire', categorie: 'types', lien: '#conversions-cast',
    messageVS: 'Impossible de convertir implicitement le type \'double\' en \'int\'. Une conversion explicite existe (un cast est-il manquant ?)', params: ['from', 'to'],
    resume: 'Mettre un ' + c('double') + ' dans un ' + c('int') + ' perdrait la partie décimale : C# exige un cast ' + c('(int)') + '.',
    exemple: ex('double prix = 12.75;\nint arrondi = prix;', 'double prix = 12.75;\nint tronque = (int)prix;              // 12\nint arrondi = (int)Math.Round(prix);  // 13'),
    explique: function (x) {
      var f = cleanType(x.p.from), t = cleanType(x.p.to);
      if (/\?$/.test(f) && f.slice(0, -1) === t) return p('La valeur est de type ' + c(f) + ' : elle peut être ' + c('null') + ' (vide). Une variable ' + c(t) + ' ne peut pas être vide, donc C# refuse.');
      if (t === 'char') return p('Un ' + c('int') + ' (ex. 65) peut être transformé en caractère (' + c('\'A\'') + '), mais il faut le demander explicitement avec ' + c('(char)') + '.');
      if (/^(double|float|decimal)$/.test(f) && /^(int|long|short|byte)$/.test(t)) return p('Tu ranges un ' + tfr(f) + ' dans un ' + tfr(t) + ' : la partie après la virgule serait <strong>perdue</strong>. C# refuse de le faire en silence : tu dois l\'écrire explicitement avec un <strong>cast</strong> ' + c('(' + t + ')') + '.') + p('Attention : ' + c('(int)12.75') + ' donne ' + c('12') + ' (coupe, n\'arrondit pas). Pour arrondir : ' + c('(int)Math.Round(12.75)') + ' → ' + c('13') + '.');
      return p('Passer de ' + tfr(f) + ' à ' + tfr(t) + ' peut faire perdre de l\'information (valeur trop grande, décimales…). C# demande d\'écrire la conversion explicitement : ' + c('(' + t + ')') + '.');
    },
    corrige: function (x) {
      var f = cleanType(x.p.from), t = cleanType(x.p.to), a = splitAssign(x.text), rm = /^(\s*return\s+)(.+?);(.*)$/.exec(x.text);
      if (/\?$/.test(f) && a) return p('Donne une valeur de secours avec ' + c('??') + ' :') + showFix(x, x.ln, rebuild(a, wrap(a.rhs) + ' ?? 0'), true);
      var conv = function (e) { return '(' + t + ')' + wrap(e); };
      var extra = /^(double|float|decimal)$/.test(f) && /^(int|long)$/.test(t) ? p('Pour arrondir au plus proche plutôt que couper : ' + c('(' + t + ')Math.Round(…)') + '. Ou bien déclare la variable en ' + c(f) + ' si tu veux garder les décimales.') : '';
      if (a && a.rhs) return p('Ajoute un cast :') + showFix(x, x.ln, rebuild(a, conv(a.rhs)), true) + extra;
      if (rm) return p('Ajoute un cast :') + showFix(x, x.ln, rm[1] + conv(rm[2].trim()) + ';' + rm[3], true) + extra;
      return p('Ajoute ' + c('(' + t + ')') + ' devant la valeur.') + extra;
    }
  });

  def('CS0030', {
    titre: 'Conversion impossible avec un cast', categorie: 'types', lien: '#conversions-parse',
    messageVS: 'Impossible de convertir le type \'string\' en \'int\'', params: ['from', 'to'],
    resume: 'Un cast ' + c('(int)') + ' ne sait pas transformer un texte en nombre : il faut ' + c('int.Parse') + ' / ' + c('TryParse') + '.',
    exemple: ex('string saisie = Console.ReadLine();\nint n = (int)saisie;', 'string saisie = Console.ReadLine();\nint.TryParse(saisie, out int n);'),
    explique: function (x) {
      var f = cleanType(x.p.from), t = cleanType(x.p.to);
      if (f === 'string') return p('Un cast ' + c('(' + t + ')') + ' ne fonctionne qu\'entre types « proches » (' + c('double') + ' → ' + c('int') + ', ' + c('char') + ' → ' + c('int') + '…). Un texte doit être <strong>analysé</strong> (parsé) : ' + c(t + '.Parse(texte)') + ' ou ' + c(t + '.TryParse(texte, out …)') + '.');
      if (t === 'bool') return p('On ne peut pas transformer un nombre en booléen avec un cast. Écris une comparaison : ' + c('x != 0') + '.');
      return p('Il n\'existe aucune conversion entre ' + tfr(f) + ' et ' + tfr(t) + ', même avec un cast.');
    },
    corrige: function (x) {
      var t = cleanType(x.p.to), f = cleanType(x.p.from), m;
      if (f === 'string' && PARSABLE[t] && (m = new RegExp('\\(' + reEsc(t) + '\\)\\s*([\\w.]+(?:\\([^()]*\\))?)').exec(x.text))) {
        return showFix(x, x.ln, x.text.replace(m[0], t + '.Parse(' + m[1] + ')'), true) + p('Si le texte vient de l\'utilisateur, préfère ' + c(t + '.TryParse') + ' (pas de plantage).');
      }
      return p('Utilise la bonne méthode de conversion (' + c('Parse') + ', ' + c('TryParse') + ', ' + c('Convert.To…') + ', ' + c('.ToString()') + ') ou une comparaison.');
    }
  });

  def('CS0664', {
    titre: 'Il manque le suffixe m (ou f) au nombre', categorie: 'types', lien: '#variables-litteraux',
    messageVS: 'Impossible de convertir implicitement un littéral de type double en type \'decimal\' ; utilisez un suffixe \'M\' pour créer un littéral de ce type', params: ['to', 'suffix'],
    resume: 'Un nombre à virgule écrit dans le code est un ' + c('double') + ' : pour un ' + c('decimal') + ' on ajoute ' + c('m') + ', pour un ' + c('float') + ' on ajoute ' + c('f') + '.',
    exemple: ex('decimal prix = 3.50;\nfloat taille = 1.75;', 'decimal prix = 3.50m;\nfloat taille = 1.75f;'),
    explique: function (x) {
      var t = cleanType(x.p.to || 'decimal'), sfx = t === 'float' ? 'f' : 'm';
      return p('Un nombre comme ' + c('3.5') + ' écrit dans le code est automatiquement un ' + c('double') + '. Pour le mettre dans un ' + c(t) + ', il faut ajouter le suffixe ' + c(sfx) + ' : ' + c('3.5' + sfx) + '.');
    },
    corrige: function (x) {
      var t = cleanType(x.p.to || 'decimal'), sfx = t === 'float' ? 'f' : 'm';
      var s = x.text, i = x.col - 1, m = /^\d+(\.\d+)?(e[+-]?\d+)?/i.exec(s.slice(i));
      if (m && !/[mMfFdD]/.test(s[i + m[0].length] || '')) return showFix(x, x.ln, s.slice(0, i + m[0].length) + sfx + s.slice(i + m[0].length), true);
      var f = s.replace(/(\d+\.\d+)(?![\dmMfFdD])/g, '$1' + sfx);
      return f !== s ? showFix(x, x.ln, f, true) : p('Ajoute ' + c(sfx) + ' à la fin du nombre.');
    }
  });

  def('CS0031', {
    titre: 'Valeur trop grande pour ce type', categorie: 'types', lien: '#operateurs-debordement',
    messageVS: 'Impossible de convertir la valeur de constante \'300\' en \'byte\'', params: ['value', 'to'],
    resume: 'Le nombre ne tient pas dans le type choisi (' + c('byte') + ' : 0 à 255…).',
    exemple: ex('byte points = 300;', 'int points = 300;'),
    explique: function (x) {
      var lim = { byte: '0 à 255', sbyte: '-128 à 127', short: '-32 768 à 32 767', ushort: '0 à 65 535', int: 'environ -2,1 à +2,1 milliards', uint: '0 à environ 4,2 milliards', char: '0 à 65 535' }[cleanType(x.p.to)];
      return p('La valeur ' + c(x.p.value || '?') + ' ne rentre pas dans un ' + c(cleanType(x.p.to || '?')) + (lim ? ' (qui va de ' + lim + ')' : '') + '.');
    },
    corrige: function () { return p('Utilise un type plus grand : ' + c('int') + ' pour les nombres entiers courants, ' + c('long') + ' pour les très grands.'); }
  });

  def('CS0037', {
    titre: 'null dans un nombre', categorie: 'types', lien: '#variables-types',
    messageVS: 'Impossible de convertir null en \'int\' parce qu\'il s\'agit d\'un type valeur non-nullable', params: ['to'],
    resume: 'Un ' + c('int') + ', ' + c('double') + ', ' + c('bool') + '… ne peut pas valoir ' + c('null') + '.',
    exemple: ex('int meilleurScore = null;', 'int meilleurScore = 0;'),
    explique: function (x) { return p('Un ' + tfr(x.p.to || 'int') + ' contient toujours une valeur : il ne peut pas être ' + c('null') + ' (vide). Seuls les ' + c('string') + ', tableaux, listes… peuvent être ' + c('null') + '.'); },
    corrige: function (x) {
      var a = splitAssign(x.text), t = cleanType(x.p.to || 'int');
      return (a && a.rhs === 'null' ? showFix(x, x.ln, rebuild(a, defVal(t)), true) : '') + p('Donne une valeur de départ (' + c(defVal(t)) + '). Si tu as vraiment besoin d\'une valeur « vide », déclare ' + c(t + '?') + '.');
    }
  });

  def('CS0019', {
    titre: 'Opérateur impossible entre ces deux types', categorie: 'types', lien: '#erreurs-types',
    messageVS: 'Impossible d\'appliquer l\'opérateur \'>\' aux opérandes de type \'string\' et \'int\'', params: ['op', 'left', 'right'],
    resume: 'On compare ou on calcule avec deux valeurs de types incompatibles (texte et nombre, ' + c('string') + ' et ' + c('char') + '…).',
    exemple: ex('string saisie = Console.ReadLine();\nif (saisie > 3) { }\nif (saisie == \'o\') { }', 'int.TryParse(Console.ReadLine(), out int nombre);\nif (nombre > 3) { }\nstring reponse = Console.ReadLine();\nif (reponse == "o") { }'),
    info: function (x) {
      var o = x.p.op || '?', l = cleanType(x.p.left), r = cleanType(x.p.right), pair = function (a, b) { return (l === a && r === b) || (l === b && r === a); };
      var res = { lien: null, expl: '', fix: '' }, line = x.text, f;
      if (pair('string', 'char')) {
        res.lien = '#variables-string-char';
        res.expl = p('Tu compares un <strong>texte</strong> (' + c('string') + ', guillemets doubles ' + c('"o"') + ') avec un <strong>caractère</strong> (' + c('char') + ', guillemets simples ' + c('\'o\'') + '). Pour C#, ce sont deux types différents : ils ne se comparent pas directement.');
        f = l === 'string' ? line.replace(/'((?:\\.|[^'\\]))'/, '"$1"') : line.replace(/"((?:\\.|[^"\\]))"/, '\'$1\'');
        res.fix = p('Compare avec le même type : ' + (l === 'string' ? 'mets des guillemets doubles' : 'mets des guillemets simples') + ' (ou compare la première lettre ' + c('texte[0] == \'o\'') + ').') + (f !== line ? showFix(x, x.ln, f, true) : '');
        return res;
      }
      if (pair('ConsoleKey', 'char')) {
        res.lien = '#console-readkey';
        res.expl = p(c('.Key') + ' donne le <strong>nom</strong> de la touche (' + c('ConsoleKey.A') + ', ' + c('ConsoleKey.Enter') + '…), pas un caractère. Pour comparer avec ' + c('\'a\'') + ', utilise ' + c('.KeyChar') + '.');
        f = line.replace(/\.Key(\s*[!=]=)/, '.KeyChar$1');
        res.fix = (f !== line ? showFix(x, x.ln, f, true) : '') + p('Ou garde ' + c('.Key') + ' et compare avec ' + c('ConsoleKey.A') + '.');
        return res;
      }
      if (pair('ConsoleKeyInfo', 'char') || pair('ConsoleKeyInfo', 'ConsoleKey')) {
        res.lien = '#console-readkey';
        res.expl = p(c('Console.ReadKey()') + ' renvoie un ' + c('ConsoleKeyInfo') + ' : prends ' + c('.KeyChar') + ' (le caractère) ou ' + c('.Key') + ' (le nom de la touche) avant de comparer.');
        return res;
      }
      if (pair('decimal', 'double') || pair('decimal', 'float')) {
        res.lien = '#variables-int-double';
        res.expl = p('On ne mélange pas ' + c('decimal') + ' et ' + c('double') + ' dans un calcul. Un nombre comme ' + c('1.077') + ' écrit dans le code est un ' + c('double') + ' : pour un ' + c('decimal') + ', écris ' + c('1.077m') + '.');
        f = line.replace(/(\d+\.\d+)(?![\dmMfFdD])/g, '$1m');
        res.fix = f !== line ? showFix(x, x.ln, f, true) : p('Convertis l\'une des deux valeurs : ' + c('(decimal)valeur') + '.');
        return res;
      }
      if ((l === 'string' && NUM_TYPES[r]) || (r === 'string' && NUM_TYPES[l])) {
        res.lien = '#conversions-tryparse';
        if (/^[<>]=?$/.test(o) || o === '==' || o === '!=') {
          res.expl = p('Tu compares un <strong>texte</strong> avec un <strong>nombre</strong>. Pour C#, ' + c('"5"') + ' (texte) et ' + c('5') + ' (nombre) n\'ont rien à voir : on ne peut pas dire si un texte est « plus grand » qu\'un nombre.');
          var m = /"(-?\d+(?:\.\d+)?)"/.exec(line);
          if (m) res.fix = p('Enlève les guillemets autour du nombre :') + showFix(x, x.ln, line.replace(m[0], m[1]), true);
          else res.fix = p('Convertis d\'abord le texte en nombre avec ' + c('int.TryParse(texte, out int nombre)') + ', puis compare ' + c('nombre') + '.');
        } else {
          res.expl = p('L\'opérateur ' + c(o) + ' ne fonctionne pas entre un texte et un nombre. (Seul ' + c('+') + ' marche : il colle le texte et le nombre.)');
          res.fix = l === 'string' && o === '*' ? p('Pour répéter un caractère, utilise ' + c('new string(\'*\', 3)') + ' ; pour répéter un texte, une boucle.') : p('Convertis le texte en nombre avant de calculer (' + c('int.Parse') + ' / ' + c('TryParse') + ').');
        }
        return res;
      }
      if (o === '&&' || o === '||') {
        res.lien = '#operateurs-logiques';
        res.expl = p(c(o) + ' relie deux <strong>conditions</strong> (deux ' + c('bool') + '). Ici un côté est un ' + tfr(l === 'bool' ? r : l) + '. On ne peut pas écrire ' + c('x > 0 && < 10') + ' ni ' + c('x && true') + ' : chaque côté doit être une comparaison complète.');
        res.fix = p('Écris une comparaison complète de chaque côté : ' + c('x > 0 && x < 10') + '.');
        return res;
      }
      if (l === 'bool' || r === 'bool') {
        res.expl = p('On ne peut pas faire de calcul avec un ' + c('bool') + ' (' + c('true') + ' / ' + c('false') + ') : ce n\'est pas un nombre en C#.');
        res.fix = p('Si tu veux compter, utilise un ' + c('int') + ' ; pour transformer un bool en nombre : ' + c('b ? 1 : 0') + '.');
        return res;
      }
      if (l === 'string' && r === 'string') {
        res.expl = p('Entre deux textes, seuls ' + c('+') + ' (coller), ' + c('==') + ' et ' + c('!=') + ' fonctionnent. Pour comparer l\'ordre alphabétique : ' + c('string.Compare(a, b)') + '.');
        res.fix = p('Si ce sont des nombres saisis, convertis-les d\'abord en ' + c('int') + ' ou ' + c('double') + '.');
        return res;
      }
      res.expl = p('L\'opérateur ' + c(o) + ' ne peut pas être utilisé entre un ' + tfr(l) + ' et un ' + tfr(r) + '.');
      res.fix = p('Convertis l\'une des deux valeurs pour que les types correspondent.');
      return res;
    },
    lienFn: function (x) { return this.info(x).lien; },
    explique: function (x) { return this.info(x).expl; },
    corrige: function (x) { x.fix = null; return this.info(x).fix; }
  });

  def('CS0023', {
    titre: 'Opérateur impossible sur ce type', categorie: 'types', lien: '#operateurs',
    messageVS: 'Impossible d\'appliquer l\'opérateur \'!\' à un opérande de type \'int\'', params: ['op', 'type'],
    resume: 'Un opérateur (' + c('!') + ', ' + c('-') + ', ' + c('++') + ', ' + c('.') + ') utilisé sur un type qui ne le permet pas.',
    exemple: ex('int vies = 3;\nif (!vies) { }', 'int vies = 3;\nif (vies == 0) { }'),
    explique: function (x) {
      var o = x.p.op || '?', t = cleanType(x.p.type);
      if (o === '!') return p(c('!') + ' (« non ») ne s\'applique qu\'à un ' + c('bool') + '. Un ' + tfr(t) + ' n\'est ni vrai ni faux en C#.');
      if (o === '.' && /null/i.test(t)) return p(c('null') + ' ne contient rien : on ne peut pas lui demander une propriété ou une méthode avec ' + c('.') + '.');
      if ((o === '-' || o === '++' || o === '--') && t === 'string') return p('On ne peut pas faire ' + c(o) + ' sur un texte. Convertis-le d\'abord en nombre.');
      return p('L\'opérateur ' + c(o) + ' n\'a pas de sens pour un ' + tfr(t) + '.');
    },
    corrige: function (x) {
      if ((x.p.op || '') === '!') return p('Écris la comparaison voulue : ' + c('x == 0') + ' ou ' + c('x != 0') + '.');
      return p('Vérifie le type de la valeur, ou convertis-la avant d\'utiliser ' + c(x.p.op || 'l\'opérateur') + '.');
    }
  });

  def('CS0173', {
    titre: 'Ternaire avec deux types différents', categorie: 'types', lien: '#conditions-ternaire',
    messageVS: 'Impossible de déterminer le type d\'expression conditionnelle, car il n\'existe pas de conversion implicite entre \'int\' et \'string\'', params: ['left', 'right'],
    resume: 'Dans ' + c('condition ? a : b') + ', ' + c('a') + ' et ' + c('b') + ' doivent être du même type.',
    exemple: ex('var resultat = gagne ? 1 : "perdu";', 'string resultat = gagne ? "gagné" : "perdu";'),
    explique: function (x) { return p('Les deux valeurs du ternaire (après ' + c('?') + ' et après ' + c(':') + ') doivent avoir le même type. Ici, l\'une est un ' + tfr(x.p.left) + ' et l\'autre un ' + tfr(x.p.right) + '.'); },
    corrige: function () { return p('Mets deux valeurs du même type, par exemple deux textes : ' + c('gagne ? "1" : "perdu"') + ', ou convertis le nombre avec ' + c('.ToString()') + '.'); }
  });

  def('CS0121', {
    titre: 'Appel ambigu', categorie: 'types', lien: '#nombres-arrondir',
    messageVS: 'L\'appel est ambigu entre les méthodes ou propriétés suivantes : \'System.Math.Round(decimal)\' et \'System.Math.Round(double)\'', params: ['first', 'second'],
    resume: 'Le compilateur hésite entre deux versions d\'une méthode (souvent ' + c('Math.Round') + ' avec un ' + c('int') + ').',
    exemple: ex('double r = Math.Round(7 / 2);', 'double r = Math.Round(7.0 / 2);'),
    explique: function (x) { return p('Il existe plusieurs versions de cette méthode (' + c(x.p.first || '?') + ' et ' + c(x.p.second || '?') + ') et ton argument convient aux deux : le compilateur ne sait pas laquelle choisir.') + p('Arrondir un ' + c('int') + ' n\'a de toute façon pas de sens : il n\'a pas de décimales. As-tu fait une division entière par erreur ?'); },
    corrige: function () { return p('Donne un argument de type précis : ' + c('Math.Round(7.0 / 2)') + ' (un ' + c('double') + ') ou un cast ' + c('(double)') + '.'); }
  });

  // ============================ FONCTIONS / APPELS ============================
  var BUILTIN_SIG = {
    ReadLine: 'Console.ReadLine() — aucun argument ; affiche la question avant avec Console.Write',
    ReadKey: 'Console.ReadKey() ou Console.ReadKey(true)',
    WriteLine: 'Console.WriteLine(valeur) ou Console.WriteLine("{0} {1}", a, b)',
    Next: 'rnd.Next(), rnd.Next(max) ou rnd.Next(min, max) — max exclu',
    Pow: 'Math.Pow(base, exposant)', Sqrt: 'Math.Sqrt(nombre)', Round: 'Math.Round(x) ou Math.Round(x, nbDecimales)',
    Max: 'Math.Max(a, b) — seulement 2 valeurs', Min: 'Math.Min(a, b) — seulement 2 valeurs', Clamp: 'Math.Clamp(valeur, min, max)',
    Substring: 'texte.Substring(debut) ou texte.Substring(debut, longueur)',
    TryParse: 'int.TryParse(texte, out int resultat)', Parse: 'int.Parse(texte)',
    Sleep: 'Thread.Sleep(millisecondes)', Clear: 'Console.Clear() / liste.Clear()',
    Replace: 'texte.Replace(ancien, nouveau)', Contains: 'texte.Contains(morceau)', Add: 'liste.Add(element) — un seul élément à la fois',
    Insert: 'liste.Insert(index, element) / texte.Insert(index, morceau)', SetCursorPosition: 'Console.SetCursorPosition(colonne, ligne)',
    Join: 'string.Join(separateur, tableau)', PadLeft: 'texte.PadLeft(largeur)', PadRight: 'texte.PadRight(largeur)', IndexOf: 'texte.IndexOf(morceau)', Split: 'texte.Split(\' \')'
  };
  function sigInfo(x, name) {
    var base = methodBase(name), fn = findFunction(x.code, base);
    if (fn) return { fn: fn, html: p('La fonction est déclarée ' + L(fn.line) + ' :') + pre(fn.header) + p('Elle attend ' + (fn.params.length ? plural(fn.params.length, 'paramètre') + ' : ' + listFr(fn.params.map(function (pp) { return c(pp.type + ' ' + pp.name); })) : 'aucun paramètre') + '.') };
    if (BUILTIN_SIG[base]) return { fn: null, html: p('Rappel : ' + c(BUILTIN_SIG[base].split(' — ')[0]) + (BUILTIN_SIG[base].indexOf(' — ') > 0 ? ' — ' + esc(BUILTIN_SIG[base].split(' — ')[1]) : '') + '.') };
    return { fn: null, html: '' };
  }

  def('CS1503', {
    titre: 'Argument du mauvais type', categorie: 'fonctions', lien: '#fonctions-parametres',
    messageVS: 'Argument 1 : conversion impossible de \'string\' en \'int\'', params: ['index', 'from', 'to', 'method'],
    resume: 'La valeur passée à une fonction n\'a pas le type du paramètre attendu.',
    exemple: ex('void Afficher(int n) { Console.WriteLine(n); }\nAfficher("5");', 'void Afficher(int n) { Console.WriteLine(n); }\nAfficher(5);'),
    explique: function (x) {
      var i = x.p.index || 1, name = x.p.method || callNameAt(x.text, x.col) || '?', f = cleanType(x.p.from), t = cleanType(x.p.to);
      var s = p('Le ' + (i === 1 ? '1er' : i + 'e') + ' argument donné à ' + c(lastPart(name)) + ' est un ' + tfr(f) + ', mais le paramètre attend un ' + tfr(t) + '. Les types doivent correspondre, dans le même ordre que dans la déclaration.');
      if (f === 'string' && NUM_TYPES[t]) s += p('Un texte entre guillemets (' + c('"5"') + ') n\'est pas un nombre. Si c\'est une saisie, convertis-la avec ' + c(t + '.TryParse') + '.');
      return s + sigInfo(x, name).html;
    },
    corrige: function (x) {
      var f = cleanType(x.p.from), t = cleanType(x.p.to), line = x.text, m = /^"(-?\d+(?:\.\d+)?)"/.exec(line.slice(x.col - 1));
      if (f === 'string' && NUM_TYPES[t] && m) return p('Enlève les guillemets :') + showFix(x, x.ln, line.slice(0, x.col - 1) + m[1] + line.slice(x.col - 1 + m[0].length), true);
      m = /^"((?:\\.|[^"\\]))"/.exec(line.slice(x.col - 1));
      if (f === 'string' && t === 'char' && m) return showFix(x, x.ln, line.slice(0, x.col - 1) + '\'' + m[1] + '\'' + line.slice(x.col - 1 + m[0].length), true);
      return p('Passe une valeur du bon type (' + c(t) + '), ou convertis-la avant l\'appel' + (NUM_TYPES[t] && f === 'string' ? ' (' + c(t + '.Parse') + ' / ' + c('TryParse') + ')' : t === 'string' ? ' (' + c('.ToString()') + ')' : '') + '. Vérifie aussi l\'<strong>ordre</strong> des arguments.');
    }
  });

  def('CS1501', {
    titre: 'Mauvais nombre d\'arguments', categorie: 'fonctions', lien: '#fonctions-appeler',
    messageVS: 'Aucune surcharge pour la méthode \'Afficher\' n\'accepte les arguments 2', params: ['name', 'count'],
    resume: 'On appelle une fonction avec trop ou pas assez d\'arguments.',
    exemple: ex('string nom = Console.ReadLine("Ton nom ?");', 'Console.Write("Ton nom ? ");\nstring nom = Console.ReadLine();'),
    explique: function (x) {
      var n = x.p.name || callNameAt(x.text, x.col) || '?', k = x.p.count;
      var s = p('Tu appelles ' + c(lastPart(n)) + ' avec ' + (k != null ? plural(+k, 'argument') : 'un nombre d\'arguments') + ', mais aucune version de cette méthode n\'accepte ce nombre-là.');
      if (lastPart(n) === 'ReadLine') s += p(c('Console.ReadLine()') + ' ne prend <strong>aucun</strong> argument : elle ne sait pas afficher de question. On affiche la question avant, avec ' + c('Console.Write') + '.');
      return s + sigInfo(x, n).html;
    },
    corrige: function (x) {
      var n = lastPart(x.p.name || callNameAt(x.text, x.col) || ''), m;
      if (n === 'ReadLine' && (m = /^(\s*)(.*?)Console\.ReadLine\((.+)\)(.*)$/.exec(x.text))) {
        return showFix(x, x.ln, m[1] + 'Console.Write(' + m[3] + ');\n' + m[1] + m[2] + 'Console.ReadLine()' + m[4], true);
      }
      var fn = findFunction(x.code, n);
      return p('Donne exactement les arguments attendus' + (fn ? ' : ' + c(fn.name + '(' + fn.params.map(function (pp) { return pp.name; }).join(', ') + ')') : '') + ', dans le bon ordre, séparés par des virgules.');
    }
  });

  def('CS7036', {
    titre: 'Il manque un argument', categorie: 'fonctions', lien: '#fonctions-parametres',
    messageVS: 'Parmi les arguments spécifiés, aucun ne correspond au paramètre obligatoire \'n\' de \'Afficher(int)\'', params: ['param', 'method'],
    resume: 'La fonction a un paramètre obligatoire qu\'on ne lui a pas donné.',
    exemple: ex('void Saluer(string prenom) { Console.WriteLine("Salut " + prenom); }\nSaluer();', 'void Saluer(string prenom) { Console.WriteLine("Salut " + prenom); }\nSaluer("Léa");'),
    explique: function (x) {
      var m = x.p.method || '?';
      return p('La fonction ' + c(m) + ' a besoin d\'une valeur pour son paramètre ' + c(x.p.param || '?') + ', mais l\'appel de la ' + L(x.ln) + ' ne la donne pas.') + sigInfo(x, m).html;
    },
    corrige: function (x) { return p('Ajoute la valeur manquante entre les parenthèses de l\'appel (une valeur pour ' + c(x.p.param || 'le paramètre') + '), ou donne une valeur par défaut au paramètre dans la déclaration : ' + c('void ' + methodBase(x.p.method || 'F') + '(int ' + (x.p.param || 'n') + ' = 0)') + '.'); }
  });

  def('CS1739', {
    titre: 'Argument nommé inconnu', categorie: 'fonctions', lien: '#fonctions-parametres',
    messageVS: 'La meilleure surcharge pour \'F\' n\'a pas de paramètre nommé \'b\'', params: ['method', 'name'],
    resume: 'Dans ' + c('F(nom: valeur)') + ', le nom doit être exactement celui du paramètre.',
    exemple: ex('void Afficher(int nombre) { }\nAfficher(valeur: 3);', 'void Afficher(int nombre) { }\nAfficher(nombre: 3);'),
    explique: function (x) { return p('Tu utilises un argument nommé ' + c((x.p.name || '?') + ':') + ', mais ' + c(x.p.method || '?') + ' n\'a pas de paramètre qui s\'appelle comme ça.') + sigInfo(x, x.p.method || '').html; },
    corrige: function () { return p('Utilise le nom exact du paramètre, ou enlève simplement le nom et passe les valeurs dans l\'ordre.'); }
  });

  def('CS1620', {
    titre: 'Il manque le mot out', categorie: 'fonctions', lien: '#fonctions-out',
    messageVS: 'L\'argument 2 doit être passé avec le mot clé \'out\'', params: ['index', 'modifier'],
    resume: 'Pour ' + c('TryParse') + ' (et les paramètres ' + c('out') + '), il faut écrire ' + c('out') + ' devant la variable.',
    exemple: ex('int nombre;\nint.TryParse(saisie, nombre);', 'int.TryParse(saisie, out int nombre);'),
    explique: function (x) { return p('Le paramètre n°' + (x.p.index || 2) + ' est un paramètre ' + c(x.p.modifier || 'out') + ' : la fonction va y <strong>ranger un résultat</strong>. C# exige d\'écrire ' + c(x.p.modifier || 'out') + ' devant la variable pour que ce soit bien visible.'); },
    corrige: function (x) {
      var mod = x.p.modifier || 'out', w = wordAt(x.text, x.col);
      if (isId(w)) return showFix(x, x.ln, x.text.slice(0, x.col - 1) + mod + ' ' + x.text.slice(x.col - 1), true);
      return p('Ajoute ' + c(mod) + ' devant la variable : ' + c('int.TryParse(saisie, out nombre)') + '.');
    }
  });

  def('CS1615', {
    titre: 'out en trop', categorie: 'fonctions', lien: '#fonctions-out',
    messageVS: 'L\'argument 1 ne doit pas être passé avec le mot clé \'out\'', params: ['index', 'modifier'],
    resume: 'Le paramètre n\'est pas un ' + c('out') + ' : il ne faut pas écrire ' + c('out') + ' à l\'appel.',
    exemple: ex('void Afficher(int n) { }\nAfficher(out x);', 'void Afficher(int n) { }\nAfficher(x);'),
    explique: function (x) { return p('Le paramètre n°' + (x.p.index || 1) + ' est un paramètre normal : on lui donne une valeur, la fonction ne renvoie rien par lui. Le mot ' + c(x.p.modifier || 'out') + ' est donc en trop.'); },
    corrige: function (x) {
      var f = x.text.replace(/\b(out|ref)\s+(?!int\b|double\b|string\b|var\b)/, '');
      return f !== x.text ? showFix(x, x.ln, f, true) : p('Enlève ' + c('out') + ' devant l\'argument.');
    }
  });

  def('CS1510', {
    titre: 'out doit recevoir une variable', categorie: 'fonctions', lien: '#fonctions-out',
    messageVS: 'Une valeur ref ou out doit être une variable qui peut être assignée', params: [],
    resume: 'Après ' + c('out') + ', il faut une variable (où ranger le résultat), pas une valeur.',
    exemple: ex('int.TryParse(saisie, out 0);', 'int.TryParse(saisie, out int nombre);'),
    explique: function () { return p('Avec ' + c('out') + ', la fonction <strong>range</strong> un résultat dans ce que tu lui donnes : il faut donc une variable, pas un nombre ou un calcul.'); },
    corrige: function () { return p('Écris une variable après ' + c('out') + ', par exemple ' + c('out int nombre') + ' (déclarée directement dans l\'appel).'); }
  });

  def('CS0206', {
    titre: 'Propriété utilisée comme out', categorie: 'fonctions', lien: '#fonctions-out',
    messageVS: 'Une propriété ou un indexeur qui ne retourne pas une référence ne peut pas être utilisé en tant que valeur ou référence de sortie', params: [],
    resume: 'On ne peut pas passer ' + c('liste[0]') + ' ou ' + c('x.Length') + ' en ' + c('out') + ' / ' + c('ref') + '.',
    exemple: ex('int.TryParse(saisie, out notes[0]);   // notes est une List', 'int.TryParse(saisie, out int note);\nnotes[0] = note;'),
    explique: function () { return p('Après ' + c('out') + ' ou ' + c('ref') + ', il faut une <strong>vraie variable</strong>. Une propriété (' + c('.Length') + ') ou une case de ' + c('List') + ' ne convient pas.'); },
    corrige: function () { return p('Passe une variable simple en ' + c('out') + ', puis copie sa valeur à l\'endroit voulu.'); }
  });

  def('CS0161', {
    titre: 'La fonction ne renvoie pas toujours une valeur', categorie: 'fonctions', lien: '#erreurs-retour',
    messageVS: '\'Signe(int)\' : les chemins du code ne retournent pas tous une valeur', params: ['method'],
    resume: 'Une fonction non ' + c('void') + ' doit faire un ' + c('return') + ' dans TOUS les cas.',
    exemple: ex('int Signe(int n)\n{\n    if (n > 0)\n    {\n        return 1;\n    }\n    else if (n < 0)\n    {\n        return -1;\n    }\n}', 'int Signe(int n)\n{\n    if (n > 0)\n    {\n        return 1;\n    }\n    else if (n < 0)\n    {\n        return -1;\n    }\n    return 0;\n}'),
    explique: function (x) {
      var m = x.p.method || '?', fn = findFunction(x.code, methodBase(m)), hints = [];
      var s = p('La fonction ' + c(m) + ' annonce qu\'elle renvoie ' + (fn ? 'un ' + tfr(fn.ret) : 'une valeur') + ' (elle n\'est pas ' + c('void') + '). Mais il existe au moins un cas où on arrive à sa ' + c('}') + ' finale <strong>sans</strong> passer par un ' + c('return') + '.');
      if (fn) {
        var body = x.lines.slice(fn.line - 1, fn.endLine).map(codeOf).join('\n');
        if (/\bswitch\b/.test(body) && !/\bdefault\b/.test(body)) hints.push('ton ' + c('switch') + ' n\'a pas de ' + c('default:') + ' : que se passe-t-il pour une autre valeur ?');
        if (/\bif\b/.test(body) && !/\belse\s*(\{|$|\n|return)/.test(body) && !/\belse\s*\n/.test(body)) hints.push('tes ' + c('if') + ' n\'ont pas de ' + c('else') + ' final : si aucune condition n\'est vraie, rien n\'est renvoyé ;');
        if (/\b(while|for|foreach)\b[\s\S]*return/.test(body)) hints.push('un ' + c('return') + ' à l\'intérieur d\'une boucle ne suffit pas : pour le compilateur, la boucle pourrait ne jamais s\'exécuter (ou se terminer sans return) ;');
      }
      return s + (hints.length ? p('Piste :') + ul(hints) : '') + p('Même si <em>toi</em> tu sais que tous les cas sont couverts, le compilateur ne le devine pas.');
    },
    corrige: function (x) {
      var fn = findFunction(x.code, methodBase(x.p.method || ''));
      var s = p('Ajoute un ' + c('return') + ' final juste avant la ' + c('}') + ' de fin de la fonction' + (fn ? ' (' + L(fn.endLine) + ')' : '') + ', ou termine tes ' + c('if') + ' par un ' + c('else') + ' (ton ' + c('switch') + ' par un ' + c('default:') + ').');
      if (fn) s += p('Par exemple :') + pre('    return ' + defVal(fn.ret) + ';   // cas restant\n}');
      return s;
    }
  });

  def('CS0127', {
    titre: 'return avec une valeur dans une fonction void', categorie: 'fonctions', lien: '#fonctions-retour',
    messageVS: 'Comme \'F()\' retourne void, un mot clé return ne doit pas être suivi d\'une expression d\'objet', params: ['method'],
    resume: 'Une fonction ' + c('void') + ' ne renvoie rien : ' + c('return 5;') + ' y est interdit.',
    exemple: ex('void Additionner(int a, int b)\n{\n    return a + b;\n}', 'int Additionner(int a, int b)\n{\n    return a + b;\n}'),
    explique: function (x) {
      var fn = findFunction(x.code, methodBase(x.p.method || '')) || functionAt(x.code, x.ln);
      return p('La fonction ' + c(x.p.method || (fn ? fn.name : '?')) + ' est déclarée ' + c('void') + ' (« ne renvoie rien »)' + (fn ? ' à la ' + L(fn.line) : '') + ', mais la ' + L(x.ln) + ' essaie de renvoyer une valeur.');
    },
    corrige: function (x) {
      var fn = findFunction(x.code, methodBase(x.p.method || '')) || functionAt(x.code, x.ln), m = /return\s+(.+?);/.exec(x.text), guess = 'int';
      if (m) { var v = m[1].trim(); guess = /^".*"$/.test(v) || /^\$"/.test(v) ? 'string' : /^(true|false)$/.test(v) ? 'bool' : /^\d+\.\d+$/.test(v) ? 'double' : /^'.'$/.test(v) ? 'char' : 'int'; }
      return ol(['Si la fonction doit donner un résultat : remplace ' + c('void') + ' par le type renvoyé dans sa déclaration' + (fn ? ' (' + L(fn.line) + ')' : '') + ', ex. ' + c(fn ? fn.header.replace(/\bvoid\b/, guess) : guess + ' Calculer(…)') + ', puis récupère le résultat à l\'appel : ' + c(guess + ' resultat = ' + (fn ? fn.name : 'Calculer') + '(…);') + '.',
        'Sinon, enlève la valeur : ' + c('return;') + ' (ou affiche-la avec ' + c('Console.WriteLine') + ').']);
    }
  });

  def('CS0126', {
    titre: 'return sans valeur', categorie: 'fonctions', lien: '#fonctions-retour',
    messageVS: 'Un objet d\'un type convertible en \'int\' est requis', params: ['type'],
    resume: 'Dans une fonction qui renvoie un ' + c('int') + ' (etc.), ' + c('return;') + ' seul ne suffit pas.',
    exemple: ex('int Demander()\n{\n    return;\n}', 'int Demander()\n{\n    int n = 0;\n    return n;\n}'),
    explique: function (x) { return p('La fonction doit renvoyer un ' + tfr(x.p.type || '?') + ', mais le ' + c('return;') + ' de la ' + L(x.ln) + ' ne donne aucune valeur.'); },
    corrige: function (x) {
      var t = cleanType(x.p.type || 'int');
      return p('Écris la valeur à renvoyer : ' + c('return ' + defVal(t) + ';') + ' (ou la variable qui contient le résultat). Si la fonction ne doit rien renvoyer, déclare-la ' + c('void') + '.');
    }
  });

  def('CS8030', {
    titre: 'return avec valeur dans une lambda void', categorie: 'fonctions', lien: '#fonctions',
    messageVS: 'Une fonction anonyme convertie en délégué retournant void ne peut pas retourner une valeur', params: [],
    resume: 'Une lambda (' + c('() => { … }') + ') de type ' + c('Action') + ' ne peut pas renvoyer de valeur.',
    exemple: ex('Action a = () => { return 5; };', 'int Cinq() { return 5; }'),
    explique: function () { return p('Les lambdas (' + c('=>') + ') ne sont pas au programme du test M319. Ici, la lambda est censée ne rien renvoyer, mais elle contient un ' + c('return') + ' avec une valeur.'); },
    corrige: function () { return p('Écris plutôt une <strong>fonction locale</strong> normale avec un type de retour : ' + c('int Cinq() { return 5; }') + '.'); }
  });

  def('CS0177', {
    titre: 'Paramètre out jamais rempli', categorie: 'fonctions', lien: '#fonctions-out',
    messageVS: 'Le paramètre out \'x\' doit être assigné avant que le contrôle quitte la méthode actuelle', params: ['name'],
    resume: 'Une fonction avec un paramètre ' + c('out') + ' doit lui donner une valeur dans tous les cas.',
    exemple: ex('bool Lire(out int n)\n{\n    return true;\n}', 'bool Lire(out int n)\n{\n    n = 0;\n    return true;\n}'),
    explique: function (x) { return p('Le paramètre ' + c('out ' + (x.p.name || '?')) + ' est une promesse : « la fonction va remplir cette variable ». Il existe un chemin où la fonction se termine sans lui avoir donné de valeur.'); },
    corrige: function (x) { return p('Donne-lui une valeur au tout début de la fonction (' + c((x.p.name || 'n') + ' = 0;') + '), puis modifie-la si besoin.'); }
  });

  def('CS8112', {
    titre: 'Fonction sans corps', categorie: 'fonctions', lien: '#fonctions-anatomie',
    messageVS: 'La fonction locale \'F()\' doit déclarer un corps, car il n\'est pas marqué \'static extern\'.', params: ['name'],
    resume: 'Une fonction doit avoir un bloc ' + c('{ … }') + ' (pas de ' + c(';') + ' après les parenthèses).',
    exemple: ex('void AfficherMenu();\n{\n    Console.WriteLine("1. Jouer");\n}', 'void AfficherMenu()\n{\n    Console.WriteLine("1. Jouer");\n}'),
    explique: function (x) { return p('La déclaration de la fonction ' + c(x.p.name || '?') + ' se termine par ' + c(';') + ' : pour C#, elle n\'a donc pas de corps. Le bloc ' + c('{ }') + ' qui suit éventuellement n\'est plus rattaché à elle.'); },
    corrige: function (x) {
      if (/\)\s*;\s*$/.test(codeOf(x.text))) {
        var head = x.text.replace(/\)\s*;(\s*)$/, ')'), k = x.ln, ind = indentOf(x.text);
        while (k < x.lines.length && !x.lines[k].trim()) k++;
        var hasBody = k < x.lines.length && /^\s*\{/.test(x.lines[k]);
        return p('Enlève le ' + c(';') + ' après la parenthèse' + (hasBody ? '' : ' et écris le corps de la fonction entre ' + c('{ }')) + ' :') +
          showFix(x, x.ln, hasBody ? head : head + '\n' + ind + '{\n' + ind + '    // instructions de la fonction\n' + ind + '}', true);
      }
      return p('Enlève le ' + c(';') + ' et ajoute le corps ' + c('{ … }') + ' de la fonction.');
    }
  });

  def('CS0106', {
    titre: 'Mot public / private interdit ici', categorie: 'fonctions', lien: '#fonctions-locales',
    messageVS: 'Le modificateur \'public\' \'n\'est pas valide pour cet élément', params: ['modifier'],
    resume: 'Les fonctions locales (style du cours) ne prennent pas ' + c('public') + ' / ' + c('private') + '.',
    exemple: ex('public void AfficherMenu() { }', 'void AfficherMenu() { }'),
    explique: function (x) { return p('Le mot ' + c(x.p.modifier || 'public') + ' sert dans les classes. Dans le style du cours (instructions de niveau supérieur + fonctions locales), il n\'a pas de sens et le compilateur le refuse.'); },
    corrige: function (x) {
      var m = x.p.modifier || 'public', f = x.text.replace(new RegExp('\\b' + reEsc(m) + '\\s+'), '');
      return f !== x.text ? showFix(x, x.ln, f, true) : p('Supprime ' + c(m) + '.');
    }
  });

  def('CS1547', {
    titre: 'void n\'est pas un type de variable', categorie: 'fonctions', lien: '#fonctions-void',
    messageVS: 'Le mot clé \'void\' ne peut pas être utilisé dans ce contexte', params: ['keyword'],
    resume: c('void') + ' veut dire « rien » : il ne sert que pour les fonctions qui ne renvoient rien.',
    exemple: ex('void resultat = Calculer();', 'int resultat = Calculer();'),
    explique: function () { return p(c('void') + ' signifie « pas de valeur ». On l\'écrit seulement devant une fonction qui ne renvoie rien. Une variable doit avoir un vrai type (' + c('int') + ', ' + c('string') + '…).'); },
    corrige: function () { return p('Remplace ' + c('void') + ' par le type de la valeur (' + c('int') + ', ' + c('string') + ', ' + c('double') + '…).'); }
  });

  def('CS8321', {
    titre: 'Fonction jamais appelée', categorie: 'avertissement', lien: '#fonctions-appeler',
    messageVS: 'La fonction locale \'F\' est déclarée, mais jamais utilisée', params: ['name'],
    resume: 'Avertissement : la fonction existe mais personne ne l\'appelle (son code ne s\'exécutera jamais).',
    exemple: ex('void AfficherMenu()\n{\n    Console.WriteLine("1. Jouer");\n}', 'AfficherMenu();\n\nvoid AfficherMenu()\n{\n    Console.WriteLine("1. Jouer");\n}'),
    explique: function (x) { return p('La fonction ' + c(x.p.name || '?') + ' est déclarée, mais elle n\'est <strong>appelée nulle part</strong>. Déclarer une fonction ne l\'exécute pas : c\'est comme écrire une recette sans jamais la cuisiner.'); },
    corrige: function (x) {
      var fn = findFunction(x.code, x.p.name || '');
      var call = (x.p.name || 'F') + '(' + (fn ? fn.params.map(function (pp) { return pp.name; }).join(', ') : '') + ');';
      return p('Appelle-la à l\'endroit voulu du programme principal : ' + c(fn && fn.ret !== 'void' ? cleanType(fn.ret) + ' resultat = ' + call : call) + (fn && fn.params.length ? ' (avec les bonnes valeurs)' : '') + '. Si elle ne sert à rien, supprime-la.');
    }
  });

  // ============================ VARIABLES ============================
  def('CS0165', {
    titre: 'Variable utilisée sans valeur', categorie: 'variables', lien: '#variables-non-assignee',
    messageVS: 'Utilisation d\'une variable locale non assignée \'total\'', params: ['name'],
    resume: 'On lit une variable qui n\'a encore reçu aucune valeur (au moins dans un des cas possibles).',
    exemple: ex('int total;\ntotal = total + 5;', 'int total = 0;\ntotal = total + 5;'),
    decl: function (x) {
      var n = x.p.name || x.token, ds = findDecls(x.code, n).filter(function (d) { return d.line <= x.ln; });
      return ds.length ? ds[ds.length - 1] : null;
    },
    explique: function (x) {
      var n = x.p.name || x.token, d = this.decl(x);
      var s = p('À la ' + L(x.ln) + ', on lit la valeur de ' + c(n) + ', mais le compilateur voit au moins un chemin où ' + c(n) + ' n\'a encore reçu <strong>aucune valeur</strong>' + (d ? ' depuis sa déclaration (' + L(d.line) + ')' : '') + '. En C#, une variable locale n\'a pas de valeur automatique (pas même 0).');
      if (d) {
        var between = x.lines.slice(d.line, x.ln - 1).map(codeOf).join('\n');
        if (new RegExp('\\b' + reEsc(n) + '\\s*=[^=]').test(between) && /\b(if|while|for|foreach|switch)\b/.test(between)) s += p('Ici, ' + c(n) + ' reçoit une valeur seulement <strong>dans un ' + c('if') + ' ou une boucle</strong> : si la condition est fausse (ou la boucle ne tourne jamais), elle reste vide.');
      }
      return s;
    },
    corrige: function (x) {
      var n = x.p.name || x.token, d = this.decl(x);
      if (d) {
        var line = x.lines[d.line - 1], re = new RegExp('(\\b' + reEsc(d.type).replace(/\\\[/g, '\\[') + '\\s+' + reEsc(n) + ')\\s*;');
        if (re.test(line)) return p('Donne-lui une valeur de départ dès la déclaration :') + showFix(x, d.line, line.replace(re, '$1 = ' + defVal(d.type) + ';'), true) + p('(ou ajoute un ' + c('else') + ' qui lui donne une valeur dans l\'autre cas).');
      }
      return p('Donne une valeur à ' + c(n) + ' avant de la lire, par exemple à la déclaration : ' + c('int ' + n + ' = 0;') + '.');
    }
  });

  def('CS0128', {
    titre: 'Variable déclarée deux fois', categorie: 'variables', lien: '#variables-reassigner',
    messageVS: 'Une variable ou une fonction locale nommée \'score\' est déjà définie dans cette portée', params: ['name'],
    resume: 'On a remis le type devant une variable qui existe déjà.',
    exemple: ex('int score = 0;\nint score = 10;', 'int score = 0;\nscore = 10;'),
    explique: function (x) {
      var n = x.p.name || x.token, ds = findDecls(x.code, n).filter(function (d) { return d.line < x.ln; });
      if (looksLikeHeader(x.text) && findFunction(x.code, n)) return p('Deux fonctions portent le même nom ' + c(n) + '. Les fonctions locales ne peuvent pas avoir le même nom, même avec des paramètres différents.');
      return p('La variable ' + c(n) + ' existe déjà' + (ds.length ? ' (déclarée ' + L(ds[0].line) + ')' : '') + '. En écrivant le type devant (' + c('int ' + n) + '), tu en crées une <strong>deuxième</strong> avec le même nom, ce qui est interdit.') + p('Le type s\'écrit <strong>une seule fois</strong>, à la déclaration. Ensuite on utilise juste le nom.');
    },
    corrige: function (x) {
      var n = x.p.name || x.token;
      if (looksLikeHeader(x.text)) return p('Renomme l\'une des deux fonctions.');
      var re = new RegExp('(^|[^\\w.])(?:const\\s+)?' + TYPEW + '\\s+(' + reEsc(n) + ')\\b'), f = x.text.replace(re, function (m0, pre1, nm) { return pre1 + nm; });
      if (f !== x.text) return p('Enlève le type pour simplement changer la valeur :') + showFix(x, x.ln, f, true) + p('(Si c\'est vraiment une autre variable, donne-lui un autre nom.)');
      return p('Enlève le type devant ' + c(n) + ', ou choisis un autre nom.');
    }
  });

  def('CS0136', {
    titre: 'Nom déjà utilisé dans un bloc englobant', categorie: 'variables', lien: '#variables-portee',
    messageVS: 'Impossible de déclarer une variable locale ou un paramètre nommé \'i\' dans cette portée, car ce nom est utilisé dans une portée locale englobante pour définir une variable locale ou un paramètre', params: ['name'],
    resume: 'Une variable d\'un bloc intérieur (boucle, if) porte le même nom qu\'une variable du bloc qui l\'entoure.',
    exemple: ex('int i = 0;\nfor (int i = 0; i < 3; i++) { }', 'int compteur = 0;\nfor (int i = 0; i < 3; i++) { }'),
    explique: function (x) {
      var n = x.p.name || x.token, other = findDecls(x.code, n).filter(function (d) { return d.line !== x.ln; });
      var s = p('Tu déclares ' + c(n) + ' à la ' + L(x.ln) + ', mais ce nom est déjà pris par une autre variable' + (other.length ? ' (' + L(other[0].line) + ')' : '') + ' dont la portée englobe ce bloc.');
      if (other.length && other[0].line > x.ln) s += p('Piège : même si l\'autre déclaration est <strong>plus bas</strong>, sa portée couvre tout son bloc (donc aussi la ' + L(x.ln) + ').');
      return s;
    },
    corrige: function (x) {
      var n = x.p.name || x.token, alt = n === 'i' ? 'j' : n === 'j' ? 'k' : n + '2';
      return ul(['Donne un autre nom à l\'une des deux variables (ex. ' + c(alt) + ', ou un nom plus parlant).',
        'Ou, si c\'est la même variable, enlève le type devant pour réutiliser celle qui existe.']);
    }
  });

  def('CS0815', {
    titre: 'var avec null', categorie: 'variables', lien: '#variables-var',
    messageVS: 'Impossible d\'assigner <Null> à une variable implicitement typée', params: [],
    resume: c('var') + ' devine le type à partir de la valeur : avec ' + c('null') + ', il ne peut rien deviner.',
    exemple: ex('var nom = null;', 'string nom = "";'),
    explique: function () { return p(c('var') + ' demande au compilateur de deviner le type grâce à la valeur. Avec ' + c('null') + ' (« rien »), impossible de deviner : texte ? tableau ? liste ?'); },
    corrige: function (x) {
      var a = splitAssign(x.text);
      return p('Écris le type à la place de ' + c('var') + ' et, si possible, une vraie valeur de départ.') + (a && a.name ? showFix(x, x.ln, x.text.replace(/\bvar\b/, 'string').replace(/=\s*null\s*;/, '= "";'), false) : '');
    }
  });

  def('CS0818', {
    titre: 'var sans valeur', categorie: 'variables', lien: '#variables-var',
    messageVS: 'Les variables implicitement typées doivent être initialisées', params: [],
    resume: c('var x;') + ' est interdit : ' + c('var') + ' a besoin d\'une valeur pour deviner le type.',
    exemple: ex('var total;\ntotal = 0;', 'int total = 0;'),
    explique: function () { return p(c('var') + ' devine le type grâce à la valeur donnée à la déclaration. Sans valeur, il ne peut pas savoir si c\'est un ' + c('int') + ', un ' + c('string') + '…'); },
    corrige: function (x) {
      var m = /^(\s*)var\s+(\w+)\s*;(.*)$/.exec(x.text);
      return p('Écris le vrai type (ou donne une valeur tout de suite).') + (m ? showFix(x, x.ln, m[1] + 'int ' + m[2] + ' = 0;' + m[3], false) : '');
    }
  });

  def('CS0822', {
    titre: 'const var interdit', categorie: 'variables', lien: '#variables-const',
    messageVS: 'Les variables implicitement typées ne peuvent pas être constant', params: [],
    resume: 'Une constante doit avoir un type écrit : ' + c('const int MAX = 3;') + '.',
    exemple: ex('const var MAX = 10;', 'const int MAX = 10;'),
    explique: function () { return p('Une constante (' + c('const') + ') doit toujours avoir son type écrit en toutes lettres : ' + c('var') + ' n\'est pas permis.'); },
    corrige: function (x) {
      var a = splitAssign(x.text), t = null;
      if (a) { var v = a.rhs; t = /^-?\d+$/.test(v) ? 'int' : /^-?\d+\.\d+$/.test(v) ? 'double' : /^"/.test(v) ? 'string' : /^'/.test(v) ? 'char' : /^(true|false)$/.test(v) ? 'bool' : null; }
      return t ? showFix(x, x.ln, x.text.replace(/\bvar\b/, t), true) : p('Remplace ' + c('var') + ' par le type de la valeur.');
    }
  });

  def('CS0145', {
    titre: 'Constante sans valeur', categorie: 'variables', lien: '#variables-const',
    messageVS: 'Un champ const nécessite une valeur', params: [],
    resume: 'Une constante reçoit sa valeur à la déclaration, une fois pour toutes.',
    exemple: ex('const int ESSAIS_MAX;', 'const int ESSAIS_MAX = 6;'),
    explique: function () { return p('Une constante ne peut jamais changer : elle doit donc recevoir sa valeur <strong>tout de suite</strong>, à la déclaration.'); },
    corrige: function () { return p('Ajoute la valeur : ' + c('const int ESSAIS_MAX = 6;') + '.'); }
  });

  def('CS0133', {
    titre: 'Constante calculée à partir d\'une variable', categorie: 'variables', lien: '#variables-const',
    messageVS: 'L\'expression assignée à \'MAX\' doit être constante', params: ['name'],
    resume: 'Une ' + c('const') + ' doit avoir une valeur connue avant l\'exécution (pas une variable, pas une saisie).',
    exemple: ex('int niveau = 3;\nconst int MAX = niveau * 10;', 'const int NIVEAU = 3;\nconst int MAX = NIVEAU * 10;'),
    explique: function (x) { return p('La constante ' + c(x.p.name || '?') + ' reçoit une valeur qui dépend d\'une variable ou d\'un appel de méthode : le compilateur ne la connaît pas à l\'avance. Une constante doit être écrite « en dur » (' + c('10') + ', ' + c('"OK"') + ') ou calculée à partir d\'autres constantes.'); },
    corrige: function (x) {
      return /\bconst\s+/.test(x.text) ? p('Si la valeur peut dépendre du programme, ce n\'est pas une constante : enlève ' + c('const') + '.') + showFix(x, x.ln, x.text.replace(/\bconst\s+/, ''), true) : p('Enlève ' + c('const') + ' ou utilise une valeur fixe.');
    }
  });

  def('CS0236', {
    titre: 'Initialiseur de champ (classe)', categorie: 'variables', lien: '#bonnes-pratiques-procedural',
    messageVS: 'Un initialiseur de champ ne peut pas faire référence au champ, à la méthode ou à la propriété non statique \'A.a\'', params: [],
    resume: 'Erreur propre aux classes : au test, on n\'écrit pas de classe.',
    exemple: ex('class Jeu { int a = 1; int b = a; }', 'int a = 1;\nint b = a;'),
    explique: function () { return p('Cette erreur arrive dans une ' + c('class') + ' : un champ ne peut pas être calculé à partir d\'un autre champ. Au test M319, on n\'utilise pas de classe : des variables et des fonctions locales suffisent.'); },
    corrige: function () { return p('Déclare simplement des variables locales dans ' + c('Program.cs') + ', sans ' + c('class') + '.'); }
  });

  def('CS0131', {
    titre: 'On ne peut pas affecter à gauche de =', categorie: 'variables', lien: '#operateurs-egal-vs-double-egal',
    messageVS: 'La partie gauche d\'une assignation doit être une variable, une propriété ou un indexeur', params: [],
    resume: 'À gauche de ' + c('=') + ', il faut une variable (la « boîte » qui reçoit la valeur).',
    exemple: ex('5 = x;\nconst int MAX = 3;\nMAX = 4;', 'x = 5;\nint max = 3;\nmax = 4;'),
    explique: function (x) {
      var a = splitAssign(x.text);
      if (a && a.name && findDecls(x.code, a.name).some(function (d) { return /\bconst\s+$/.test(codeOf(x.lines[d.line - 1]).slice(0, d.col - 1)); })) return p(c(a.name) + ' est une <strong>constante</strong> (' + c('const') + ') : sa valeur ne peut jamais changer.');
      if (fixCondEquals(x.text)) return p('Dans une condition, ' + c('=') + ' range une valeur. Pour <strong>comparer</strong>, il faut ' + c('==') + '.');
      return p(c('=') + ' range la valeur de droite dans la variable de gauche. Ici, à gauche il n\'y a pas une variable mais une valeur ou un calcul (' + c(a ? a.lhs : '?') + ') : on ne peut rien ranger dedans.');
    },
    corrige: function (x) {
      var a = splitAssign(x.text), cond = fixCondEquals(x.text);
      if (cond) return showFix(x, x.ln, cond, true);
      if (a && /^-?\d+(\.\d+)?$/.test(a.lhs) && isId(a.rhs)) return p('Inverse les deux côtés :') + showFix(x, x.ln, a.ind + a.rhs + ' = ' + a.lhs + ';' + (a.comment ? ' ' + a.comment.trim() : ''), true);
      return p('Mets la variable à gauche et la valeur (ou le calcul) à droite : ' + c('resultat = x + 1;') + '. Si c\'est une constante, enlève ' + c('const') + ' de sa déclaration.');
    }
  });

  def('CS0200', {
    titre: 'Propriété en lecture seule', categorie: 'variables', lien: '#string-methodes-immuable',
    messageVS: 'Impossible d\'assigner la propriété ou l\'indexeur \'string.this[int]\' -- il est en lecture seule', params: ['property'],
    resume: 'On ne peut pas modifier ' + c('texte.Length') + ' ni une lettre ' + c('texte[0]') + ' : un string ne se modifie pas.',
    exemple: ex('string mot = "chat";\nmot[0] = \'C\';', 'string mot = "chat";\nmot = "C" + mot.Substring(1);'),
    explique: function (x) {
      var pr = cleanType(x.p.property || '');
      if (/string\.this/.test(pr)) return p('Un ' + c('string') + ' est <strong>immuable</strong> : on peut lire une lettre avec ' + c('texte[i]') + ', mais pas la remplacer. Il faut construire un <strong>nouveau</strong> texte.');
      if (/\.Length$|\.Count$/.test(pr)) return p(c(pr) + ' se calcule tout seul à partir du contenu : on ne peut pas le modifier. La taille d\'un tableau est fixée à sa création (' + c('new int[5]') + ').');
      return p(c(pr || 'Cette propriété') + ' peut être lue mais pas modifiée.');
    },
    corrige: function (x) {
      var m = /^(\s*)(\w+)\[(.+?)\]\s*=\s*(.+?);(.*)$/.exec(x.text);
      if (m && /string\.this/.test(x.p.property || '')) {
        var i = m[3].trim(), v = m[4].trim(), nv = /^'(.|\\.)'$/.test(v) ? '"' + v.slice(1, -1) + '"' : v;
        var rhs = i === '0' ? nv + ' + ' + m[2] + '.Substring(1)' : m[2] + '.Substring(0, ' + i + ') + ' + nv + ' + ' + m[2] + '.Substring(' + i + ' + 1)';
        return p('Reconstruis le texte :') + showFix(x, x.ln, m[1] + m[2] + ' = ' + rhs + ';' + m[5], true) + p('Pour beaucoup de modifications, passe par un tableau de caractères : ' + c('char[] lettres = mot.ToCharArray();') + ' … ' + c('mot = new string(lettres);'));
      }
      return p('Ne modifie pas cette propriété : crée une nouvelle valeur (nouveau texte, nouveau tableau ' + c('new int[n]') + ', ou utilise une ' + c('List') + ' qui peut grandir).');
    }
  });

  def('CS0191', {
    titre: 'Champ readonly modifié', categorie: 'variables', lien: '#variables-const',
    messageVS: 'Un champ readonly ne peut pas faire l\'objet d\'une assignation de valeur (sauf dans un constructeur ou une méthode setter d\'initialisation uniquement du type dans lequel le champ est défini ou représente un initialiseur de variable)', params: [],
    resume: 'Un champ ' + c('readonly') + ' ne peut plus changer après sa création.',
    exemple: ex('class Jeu { readonly int max = 3; void F() { max = 4; } }', 'const int MAX = 3;   // ou une variable normale si elle doit changer'),
    explique: function () { return p('Un champ ' + c('readonly') + ' (dans une classe) ne peut recevoir sa valeur qu\'à sa création. Au test M319, utilise plutôt une ' + c('const') + ' ou une variable normale.'); },
    corrige: function () { return p('Enlève ' + c('readonly') + ' si la valeur doit changer, sinon ne la modifie pas.'); }
  });

  def('CS1656', {
    titre: 'On ne modifie pas la variable d\'un foreach', categorie: 'variables', lien: '#boucles-avance-foreach-limites',
    messageVS: 'Impossible d\'assigner à \'n\', car il s\'agit d\'un \'variable d\'itération foreach\'', params: ['name'],
    resume: 'Dans ' + c('foreach (int n in tableau)') + ', ' + c('n') + ' est une copie en lecture seule : pour modifier le tableau, utilise un ' + c('for') + '.',
    exemple: ex('foreach (int note in notes)\n{\n    note = 0;\n}', 'for (int i = 0; i < notes.Length; i++)\n{\n    notes[i] = 0;\n}'),
    explique: function (x) { return p('Dans un ' + c('foreach') + ', la variable ' + c(x.p.name || '?') + ' reçoit tour à tour une <strong>copie</strong> de chaque élément. On peut la lire, mais pas la modifier (ça ne changerait pas le tableau).'); },
    corrige: function () { return p('Pour modifier les éléments, utilise une boucle ' + c('for') + ' avec un indice : ' + c('tableau[i] = nouvelleValeur;') + '.'); }
  });

  // ============================ INSTRUCTIONS ============================
  def('CS0201', {
    titre: 'Cette ligne ne fait rien', categorie: 'instructions', lien: '#operateurs-egal-vs-double-egal',
    messageVS: 'Seuls une assignation, un appel, un incrément, un décrément et des expressions d\'objet await et new peuvent être utilisés comme instruction', params: [],
    resume: 'Une instruction doit <em>faire</em> quelque chose (ranger, appeler, incrémenter) : ' + c('x == 5;') + ' ou ' + c('x + 1;') + ' calculent un résultat… et le jettent.',
    exemple: ex('score + 1;\nreponse == "oui";\nConsole.ReadLine;', 'score = score + 1;   // ou score++;\nreponse = "oui";\nConsole.ReadLine();'),
    info: function (x) {
      var t = codeOf(x.text), m, ind = indentOf(x.text), cm = commentOf(x.text), tail = cm ? ' ' + cm.trim() : '';
      if ((m = /^\s*([\w.\[\]]+)\s*==\s*(.+?);\s*$/.exec(t))) return { e: p('Tu as écrit ' + c('==') + ' (comparaison) : la ligne compare ' + c(m[1]) + ' et ' + c(m[2]) + '… puis ne fait rien du résultat. Pour <strong>ranger</strong> une valeur, c\'est un seul ' + c('=') + '. (Si tu voulais tester, il faut un ' + c('if') + '.)'), f: ind + m[1] + ' = ' + m[2] + ';' + tail };
      if ((m = /^\s*([\w.\[\]]+)\s*\+\s*1\s*;\s*$/.exec(t))) return { e: p(c(m[1] + ' + 1') + ' calcule une valeur mais ne la range nulle part : ' + c(m[1]) + ' ne change pas.'), f: ind + m[1] + '++;' + tail };
      if ((m = /^\s*([\w.\[\]]+)\s*([+\-*\/%])\s*(.+?);\s*$/.exec(t)) && isId(m[1].split(/[.\[]/)[0])) return { e: p(c(m[1] + ' ' + m[2] + ' ' + m[3]) + ' calcule une valeur mais ne la range nulle part : ' + c(m[1]) + ' ne change pas.'), f: ind + m[1] + ' ' + m[2] + '= ' + m[3] + ';' + tail };
      if ((m = /^\s*((?:Console|Math|[a-z]\w*)\.[A-Z]\w*)\s*;\s*$/.exec(t))) return { e: p('Il manque les <strong>parenthèses</strong> : sans ' + c('()') + ', on nomme la méthode ' + c(m[1]) + ' mais on ne l\'appelle pas.'), f: ind + m[1] + '();' + tail };
      if ((m = /^\s*([A-Za-z_]\w*)\s*;\s*$/.exec(t))) return { e: p('La ' + L(x.ln) + ' contient juste ' + c(m[1]) + ' : ça ne fait rien. Il manque sûrement un appel ' + c(m[1] + '()') + ', une affectation ' + c(m[1] + ' = …') + ' ou un affichage.'), f: null };
      return { e: p('La ' + L(x.ln) + ' calcule ou compare quelque chose mais n\'en fait rien. Une instruction doit ranger une valeur (' + c('=') + '), appeler une méthode (' + c('F()') + ') ou incrémenter (' + c('++') + ').'), f: null };
    },
    explique: function (x) { return this.info(x).e; },
    corrige: function (x) {
      var i = this.info(x);
      return i.f ? showFix(x, x.ln, i.f, true) : p('Range le résultat dans une variable (' + c('resultat = …;') + '), affiche-le (' + c('Console.WriteLine(…);') + '), ou utilise-le dans un ' + c('if') + '.');
    }
  });

  def('CS0139', {
    titre: 'break / continue hors d\'une boucle', categorie: 'instructions', lien: '#boucles-avance-break',
    messageVS: 'Absence de boucle englobant \'break\' ou \'continue\'', params: [],
    resume: c('break') + ' et ' + c('continue') + ' ne fonctionnent que dans une boucle (ou ' + c('break') + ' dans un ' + c('switch') + ').',
    exemple: ex('if (reponse == "q")\n{\n    break;\n}', 'while (true)\n{\n    string reponse = Console.ReadLine();\n    if (reponse == "q")\n    {\n        break;\n    }\n}'),
    explique: function (x) {
      var fn = functionAt(x.code, x.ln);
      if (fn) return p('Le ' + c('break') + ' / ' + c('continue') + ' de la ' + L(x.ln) + ' est dans la fonction ' + c(fn.name) + ', mais pas dans une boucle <strong>de cette fonction</strong>. Une fonction ne peut pas arrêter la boucle de celui qui l\'appelle.');
      return p(c('break') + ' sert à sortir d\'une boucle (' + c('while') + ', ' + c('for') + '…) ou d\'un ' + c('switch') + ', et ' + c('continue') + ' à passer au tour suivant. À la ' + L(x.ln) + ', il n\'y a aucune boucle autour.');
    },
    corrige: function (x) {
      var fn = functionAt(x.code, x.ln);
      if (fn) return p('Dans une fonction, utilise ' + c('return') + ' pour en sortir (en renvoyant par exemple un ' + c('bool') + ' qui dit à la boucle appelante de s\'arrêter).');
      return p('Mets ce code dans une boucle, ou remplace ' + c('break') + ' par la logique voulue (un ' + c('if') + '/' + c('else') + ', ou ' + c('return') + ' pour terminer le programme).');
    }
  });

  def('CS0162', {
    titre: 'Code jamais exécuté', categorie: 'avertissement', lien: '#fonctions-return-multiples',
    messageVS: 'Code inaccessible détecté', params: [],
    resume: 'Avertissement : ce code se trouve après un ' + c('return') + ' / ' + c('break') + ' : il ne sera jamais exécuté.',
    exemple: ex('return total;\nConsole.WriteLine("Fini");', 'Console.WriteLine("Fini");\nreturn total;'),
    explique: function (x) { return p('Le code de la ' + L(x.ln) + ' vient après un ' + c('return') + ', un ' + c('break') + ', un ' + c('continue') + ' (ou une condition toujours fausse) : le programme n\'y arrivera <strong>jamais</strong>.'); },
    corrige: function () { return p('Déplace ces lignes <strong>avant</strong> le ' + c('return') + ' / ' + c('break') + ', ou supprime-les si elles sont inutiles.'); }
  });

  def('CS0642', {
    titre: 'Point-virgule après if / while / for', categorie: 'avertissement', lien: '#conditions-pieges',
    messageVS: 'Possibilité d\'instruction vide erronée', params: [],
    resume: 'Avertissement : ' + c('if (…);') + ' — le ' + c(';') + ' termine le ' + c('if') + ' : le bloc qui suit s\'exécute toujours.',
    exemple: ex('if (age >= 18);\n{\n    Console.WriteLine("Majeur");\n}', 'if (age >= 18)\n{\n    Console.WriteLine("Majeur");\n}'),
    explique: function (x) { return p('Il y a un ' + c(';') + ' juste après la condition (' + L(x.ln) + '). Pour C#, ça veut dire « si la condition est vraie, ne fais <strong>rien</strong> ». Le bloc ' + c('{ }') + ' qui suit n\'a plus rien à voir avec la condition : il est exécuté <strong>à chaque fois</strong> (et avec un ' + c('while') + ', on peut obtenir une boucle infinie).'); },
    corrige: function (x) {
      var s = x.text, i = x.col - 1;
      if (s[i] === ';') return p('Supprime le ' + c(';') + ' :') + showFix(x, x.ln, (s.slice(0, i).replace(/\s+$/, '') + s.slice(i + 1)).replace(/\s+$/, ''), true);
      var f = s.replace(/\)\s*;\s*$/, ')');
      return f !== s ? showFix(x, x.ln, f, true) : p('Supprime le ' + c(';') + ' après la parenthèse fermante de la condition.');
    }
  });

  def('CS0665', {
    titre: '= au lieu de == dans une condition', categorie: 'avertissement', lien: '#operateurs-egal-vs-double-egal',
    messageVS: 'L\'assignation dans une expression conditionnelle est toujours constante ; voulez-vous utiliser == au lieu de = ?', params: [],
    resume: 'Avertissement : ' + c('if (fini = true)') + ' range ' + c('true') + ' dans ' + c('fini') + ' : la condition est toujours vraie.',
    exemple: ex('if (fini = true) { }', 'if (fini) { }        // ou if (fini == true)'),
    explique: function () { return p('Dans la condition, ' + c('=') + ' <strong>range</strong> la valeur au lieu de la comparer. Avec un ' + c('bool') + ', ça compile… mais la condition vaut toujours la valeur rangée : toujours vrai (ou toujours faux), et en plus la variable est écrasée !'); },
    corrige: function (x) {
      var m = /\(\s*([\w.]+)\s*=\s*(true|false)\s*\)/.exec(x.text);
      if (m) return showFix(x, x.ln, x.text.replace(m[0], '(' + (m[2] === 'true' ? '' : '!') + m[1] + ')'), true) + p('(Pour un ' + c('bool') + ', ' + c('if (fini)') + ' suffit ; ' + c('if (!fini)') + ' pour « pas fini ».)');
      var f = fixCondEquals(x.text);
      return f ? showFix(x, x.ln, f, true) : p('Utilise ' + c('==') + ' pour comparer.');
    }
  });

  def('CS1717', {
    titre: 'Variable affectée à elle-même', categorie: 'avertissement', lien: '#variables-reassigner',
    messageVS: 'Assignation effectuée à la même variable ; souhaitiez-vous assigner un autre élément ?', params: [],
    resume: 'Avertissement : ' + c('x = x;') + ' ne fait rien. Faute de frappe ?',
    exemple: ex('void Initialiser(int score)\n{\n    score = score;\n}', 'int scoreTotal = 0;\nvoid Initialiser(int score)\n{\n    scoreTotal = score;\n}'),
    explique: function () { return p('La variable reçoit sa propre valeur : il ne se passe rien. Tu voulais sûrement copier la valeur dans une <strong>autre</strong> variable (souvent : un paramètre qui porte le même nom qu\'une variable du programme).'); },
    corrige: function () { return p('Vérifie le nom à gauche ou à droite du ' + c('=') + ' : ce doivent être deux variables différentes.'); }
  });

  def('CS0472', {
    titre: 'Comparaison toujours fausse avec null', categorie: 'avertissement', lien: '#conversions-tryparse',
    messageVS: 'Le résultat de l\'expression est toujours \'false\', car une valeur de type \'int\' n\'est jamais égale à \'null\' du type \'int?\'', params: ['result', 'type'],
    resume: 'Avertissement : un ' + c('int') + ' ne vaut jamais ' + c('null') + ', ce test ne sert à rien.',
    exemple: ex('int age = int.Parse(Console.ReadLine());\nif (age == null) { }', 'if (!int.TryParse(Console.ReadLine(), out int age))\n{\n    Console.WriteLine("Saisie invalide");\n}'),
    explique: function (x) { return p('Un ' + tfr(x.p.type || 'int') + ' contient toujours une valeur : il ne peut pas être ' + c('null') + '. Ce test vaut donc toujours ' + c(x.p.result || 'false') + '.'); },
    corrige: function () { return p('Pour vérifier une saisie, teste le résultat de ' + c('TryParse') + ' (ou teste le texte avant conversion avec ' + c('string.IsNullOrWhiteSpace') + ').'); }
  });

  def('CS0219', {
    titre: 'Variable jamais utilisée', categorie: 'avertissement', lien: '#bonnes-pratiques-nommage',
    messageVS: 'La variable \'x\' est assignée, mais sa valeur n\'est jamais utilisée', params: ['name'],
    resume: 'Avertissement : on donne une valeur à la variable mais on ne la lit jamais.',
    exemple: ex('int total = 0;\nConsole.WriteLine("Fini");', 'int total = 0;\nConsole.WriteLine($"Total : {total}");'),
    explique: function (x) {
      var n = x.p.name || x.token, sim = closest(n, Object.keys(declaredNames(x.code)));
      return p('La variable ' + c(n) + ' reçoit une valeur mais n\'est jamais <strong>lue</strong> ensuite. Ce n\'est pas bloquant (le programme compile), mais c\'est souvent un oubli : un résultat jamais affiché, ou une faute de frappe dans le nom plus bas' + (sim ? ' (tu utilises ' + c(sim) + ' ailleurs : même variable ?)' : '') + '.');
    },
    corrige: function (x) { return p('Utilise ' + c(x.p.name || 'la variable') + ' (affichage, calcul, condition…) ou supprime-la si elle est inutile.'); }
  });

  def('CS0168', {
    titre: 'Variable déclarée mais jamais utilisée', categorie: 'avertissement', lien: '#bonnes-pratiques-nommage',
    messageVS: 'La variable \'x\' est déclarée, mais jamais utilisée', params: ['name'],
    resume: 'Avertissement : la variable est créée mais ne sert à rien.',
    exemple: ex('int compteur;\nConsole.WriteLine("Bonjour");', 'Console.WriteLine("Bonjour");'),
    explique: function (x) { return p('La variable ' + c(x.p.name || x.token) + ' est déclarée mais jamais utilisée. Le programme compile, mais c\'est du code inutile (ou un oubli).'); },
    corrige: function () { return p('Supprime la déclaration, ou utilise la variable comme prévu.'); }
  });

  // ============================ SWITCH ============================
  def('CS0163', {
    titre: 'Il manque break dans le switch', categorie: 'switch', lien: '#switch-break-default',
    messageVS: 'Le contrôle ne peut pas passer d\'une étiquette case (\'case 1:\') à une autre', params: ['label'],
    resume: 'Chaque ' + c('case') + ' qui contient du code doit se terminer par ' + c('break;') + ' (ou ' + c('return') + ').',
    exemple: ex('switch (choix)\n{\n    case 1:\n        Console.WriteLine("Jouer");\n    case 2:\n        Console.WriteLine("Quitter");\n        break;\n}', 'switch (choix)\n{\n    case 1:\n        Console.WriteLine("Jouer");\n        break;\n    case 2:\n        Console.WriteLine("Quitter");\n        break;\n}'),
    nextCase: function (x) {
      for (var k = x.ln; k < x.lines.length; k++) {
        var t = codeOf(x.lines[k]);
        if (/^\s*(case\b|default\s*:)/.test(t) || /^\s*\}/.test(t)) {
          var j = k - 1;
          while (j >= x.ln - 1 && /^\s*$/.test(codeOf(x.lines[j]))) j--;
          return { next: k + 1, last: j + 1 };
        }
      }
      return null;
    },
    explique: function (x) {
      return p('En C#, après le code d\'un ' + c('case') + ', il faut dire explicitement qu\'on sort du ' + c('switch') + ' avec ' + c('break;') + '. Ici le ' + c(x.p.label || 'case') + ' (' + L(x.ln) + ') n\'a pas de ' + c('break') + ' : le programme « tomberait » dans le cas suivant, ce que C# interdit.');
    },
    corrige: function (x) {
      var nc = this.nextCase(x), caseInd = indentOf(x.text);
      if (nc && nc.last >= x.ln) {
        var last = x.lines[nc.last - 1], bodyInd = nc.last > x.ln ? indentOf(last) : caseInd + '    ';
        return p('Ajoute ' + c('break;') + ' à la fin de ce ' + c('case') + ' (avant la ' + L(nc.next) + ') :') + showFix(x, nc.last, last + '\n' + bodyInd + 'break;', true);
      }
      return p('Ajoute ' + c('break;') + ' à la fin du ' + c('case') + '.');
    }
  });

  def('CS0152', {
    titre: 'Deux case identiques', categorie: 'switch', lien: '#switch-plusieurs-case',
    messageVS: 'L\'instruction switch contient plusieurs cas avec la valeur d\'étiquette \'1\'', params: ['value'],
    resume: 'Chaque valeur ne peut apparaître que dans un seul ' + c('case') + '.',
    exemple: ex('case 1:\n    Console.WriteLine("Jouer");\n    break;\ncase 1:\n    Console.WriteLine("Quitter");\n    break;', 'case 1:\n    Console.WriteLine("Jouer");\n    break;\ncase 2:\n    Console.WriteLine("Quitter");\n    break;'),
    explique: function (x) { return p('La valeur ' + c(x.p.value || '?') + ' apparaît dans deux ' + c('case') + ' du même ' + c('switch') + ' : le programme ne saurait pas lequel choisir. C\'est souvent un copier-coller dont on a oublié de changer la valeur.'); },
    corrige: function () { return p('Change la valeur du deuxième ' + c('case') + ', ou fusionne les deux. Plusieurs valeurs pour le même code : ' + c('case 1:') + ' puis ' + c('case 2:') + ' l\'un sous l\'autre, sans code entre eux.'); }
  });

  def('CS9135', {
    titre: 'case avec une variable', categorie: 'switch', lien: '#switch-pieges',
    messageVS: 'Une valeur constante de type \'int\' est attendue', params: ['type'],
    resume: 'Un ' + c('case') + ' doit contenir une valeur fixe (' + c('case 1:') + ', ' + c('case "oui":') + '), pas une variable.',
    exemple: ex('int secret = 7;\nswitch (essai)\n{\n    case secret:\n        break;\n}', 'int secret = 7;\nif (essai == secret)\n{\n    Console.WriteLine("Gagné");\n}'),
    explique: function () { return p('Les valeurs des ' + c('case') + ' doivent être connues à l\'avance (des constantes : ' + c('1') + ', ' + c('"oui"') + ', ' + c('\'a\'') + ', ou une ' + c('const') + '). Une variable change pendant l\'exécution : elle n\'est pas permise.'); },
    corrige: function () { return p('Utilise un ' + c('if') + ' / ' + c('else if') + ' pour comparer avec une variable, ou déclare la valeur en ' + c('const') + ' si elle ne change jamais.'); }
  });

  def('CS0150', {
    titre: 'Une valeur constante est attendue', categorie: 'switch', lien: '#tableaux-declarer',
    messageVS: 'Une valeur de constante est attendue', params: [],
    resume: 'À cet endroit (taille d\'un tableau avec ' + c('{ … }') + ', ' + c('case') + '…), il faut une valeur fixe.',
    exemple: ex('int n = 3;\nint[] t = new int[n] { 1, 2, 3 };', 'int[] t = new int[] { 1, 2, 3 };'),
    explique: function (x) {
      if (/\bnew\s+\w+\s*\[/.test(x.text)) return p('Quand on donne la liste des valeurs ' + c('{ 1, 2, 3 }') + ', la taille entre crochets doit être une constante… ou mieux, absente : C# compte les éléments tout seul.');
      return p('Le compilateur attend ici une valeur <strong>constante</strong> (écrite en dur ou déclarée ' + c('const') + '), pas une variable.');
    },
    corrige: function (x) {
      var f = x.text.replace(/new\s+(\w+)\s*\[[^\]]+\]\s*\{/, 'new $1[] {');
      return f !== x.text ? showFix(x, x.ln, f, true) : p('Remplace la variable par une valeur fixe, ou utilise un ' + c('if') + '.');
    }
  });

  def('CS8120', {
    titre: 'case jamais atteint', categorie: 'switch', lien: '#switch-pieges',
    messageVS: 'L\'instruction switch case est inaccessible. Elle a déjà été traitée par un cas précédent ou la mise en correspondance est impossible.', params: [],
    resume: 'Un ' + c('case') + ' plus haut couvre déjà cette valeur : celui-ci ne sera jamais utilisé.',
    exemple: ex('case > 3: break;\ncase 5: break;', 'case 5: break;\ncase > 3: break;'),
    explique: function () { return p('Un ' + c('case') + ' précédent attrape déjà toutes les valeurs de celui-ci (ex. ' + c('case > 3') + ' avant ' + c('case 5') + ') : il ne pourra jamais s\'exécuter. Les ' + c('case') + ' sont testés de haut en bas.'); },
    corrige: function () { return p('Place les cas les plus précis <strong>en premier</strong>, et les cas généraux après.'); }
  });

  def('CS8510', {
    titre: 'Bras de switch jamais atteint', categorie: 'switch', lien: '#switch-expression',
    messageVS: 'Le modèle est inaccessible. Il a déjà été traité par un bras précédent de l\'expression switch ou la mise en correspondance est impossible.', params: [],
    resume: 'Dans une expression switch, ' + c('_') + ' doit être le dernier bras.',
    exemple: ex('string t = n switch { _ => "autre", 1 => "un" };', 'string t = n switch { 1 => "un", _ => "autre" };'),
    explique: function () { return p('Les bras d\'une expression ' + c('switch') + ' sont testés dans l\'ordre. Un bras précédent (souvent ' + c('_') + ', qui attrape tout) couvre déjà celui-ci.'); },
    corrige: function () { return p('Mets ' + c('_ => …') + ' (le cas « tout le reste ») en <strong>dernier</strong>.'); }
  });

  def('CS8509', {
    titre: 'Expression switch incomplète', categorie: 'avertissement', lien: '#switch-expression',
    messageVS: 'L\'expression switch ne prend pas en charge toutes les valeurs possibles de son type d\'entrée (elle n\'est pas exhaustive). Par exemple, le modèle \'0\' n\'est pas couvert.', params: ['pattern'],
    resume: 'Avertissement : il manque le cas par défaut ' + c('_ => …') + ' (sinon le programme plante pour une valeur imprévue).',
    exemple: ex('string nom = choix switch { 1 => "Pierre", 2 => "Feuille", 3 => "Ciseaux" };', 'string nom = choix switch { 1 => "Pierre", 2 => "Feuille", 3 => "Ciseaux", _ => "Inconnu" };'),
    explique: function (x) { return p('Certaines valeurs ne sont couvertes par aucun bras' + (x.p.pattern ? ' (par exemple ' + c(x.p.pattern) + ')' : '') + '. Si une telle valeur arrive, le programme <strong>plantera</strong> à l\'exécution.'); },
    corrige: function () { return p('Ajoute un dernier bras ' + c('_ => valeurParDefaut') + ' (comme le ' + c('default:') + ' d\'un switch classique).'); }
  });

  // ============================ TABLEAUX / LISTES ============================
  def('CS0021', {
    titre: 'Crochets [ ] sur une valeur qui n\'est pas un tableau', categorie: 'tableaux', lien: '#tableaux-index',
    messageVS: 'Impossible d\'appliquer l\'indexation à l\'aide de [] à une expression de type \'int\'', params: ['type'],
    resume: 'On utilise ' + c('x[0]') + ' sur une variable qui n\'est ni un tableau, ni une liste, ni un texte.',
    exemple: ex('int nombre = 1234;\nint premier = nombre[0];', 'int nombre = 1234;\nchar premier = nombre.ToString()[0];'),
    explique: function (x) { return p('Les crochets ' + c('[i]') + ' servent à lire une case d\'un tableau, d\'une ' + c('List') + ' ou une lettre d\'un ' + c('string') + '. Ici la variable est un ' + tfr(x.p.type || '?') + ' : elle ne contient qu\'une seule valeur, sans cases.'); },
    corrige: function () { return p('Vérifie que tu utilises la bonne variable (le tableau, pas une case du tableau), ou convertis en texte d\'abord : ' + c('nombre.ToString()[0]') + '.'); }
  });

  def('CS0022', {
    titre: 'Mauvais nombre d\'indices', categorie: 'tableaux', lien: '#tableaux',
    messageVS: 'Nombre d\'index incorrect dans [] ; 2 attendu', params: ['expected'],
    resume: 'Un tableau 2D ' + c('int[,]') + ' s\'utilise avec deux indices : ' + c('grille[ligne, colonne]') + '.',
    exemple: ex('int[,] grille = new int[3, 3];\ngrille[0] = 1;', 'int[,] grille = new int[3, 3];\ngrille[0, 0] = 1;'),
    explique: function (x) { return p('Ce tableau a ' + (x.p.expected || 2) + ' dimensions : il faut donner ' + (x.p.expected || 2) + ' indices séparés par des virgules, ex. ' + c('grille[ligne, colonne]') + '.'); },
    corrige: function () { return p('Écris tous les indices : ' + c('grille[i, j]') + '.'); }
  });

  def('CS0270', {
    titre: 'Taille du tableau au mauvais endroit', categorie: 'tableaux', lien: '#tableaux-declarer',
    messageVS: 'La taille du tableau ne peut pas être spécifiée dans une déclaration de variable (essayez d\'initialiser avec une expression \'new\')', params: [],
    resume: 'On écrit ' + c('int[] t = new int[3];') + ', pas ' + c('int[3] t;') + '.',
    exemple: ex('int[5] notes;', 'int[] notes = new int[5];'),
    explique: function () { return p('Le type d\'un tableau s\'écrit ' + c('int[]') + ' (crochets vides). La taille se donne au moment de la <strong>création</strong>, avec ' + c('new int[5]') + '.'); },
    corrige: function (x) {
      var m = /^(\s*)(\w+)\[\s*([^\]]+?)\s*\]\s+(\w+)\s*;(.*)$/.exec(x.text);
      return m ? showFix(x, x.ln, m[1] + m[2] + '[] ' + m[4] + ' = new ' + m[2] + '[' + m[3] + '];' + m[5], true) : p('Écris ' + c('int[] t = new int[taille];') + '.');
    }
  });

  def('CS0650', {
    titre: 'Crochets après le nom (style C/Java)', categorie: 'tableaux', lien: '#tableaux-declarer',
    messageVS: 'Déclarateur de tableau erroné. Pour déclarer un tableau managé, le spécificateur de rang précède l\'identificateur de la variable. Pour déclarer un champ de mémoire tampon de taille fixe, utilisez le mot clé fixed avant le type de champ.', params: [],
    resume: 'En C#, les crochets vont après le type : ' + c('int[] notes') + ', pas ' + c('int notes[]') + '.',
    exemple: ex('int notes[] = new int[5];', 'int[] notes = new int[5];'),
    explique: function () { return p('En C#, les crochets ' + c('[]') + ' font partie du <strong>type</strong> : ' + c('int[]') + ' = « tableau de int ». Ils se placent donc avant le nom de la variable.'); },
    corrige: function (x) {
      var f = x.text.replace(/\b(\w+)\s+(\w+)\s*\[\s*\]/, '$1[] $2');
      return f !== x.text ? showFix(x, x.ln, f, true) : p('Écris ' + c('int[] nom') + '.');
    }
  });

  def('CS0847', {
    titre: 'Taille et nombre de valeurs différents', categorie: 'tableaux', lien: '#tableaux-deux-methodes',
    messageVS: 'Un initialiseur de tableau de longueur \'3\' est attendu', params: ['length'],
    resume: c('new int[3] { 1, 2 }') + ' : la taille annoncée ne correspond pas au nombre de valeurs.',
    exemple: ex('int[] des = new int[3] { 1, 2 };', 'int[] des = new int[] { 1, 2 };'),
    explique: function (x) { return p('Tu annonces un tableau de ' + c(x.p.length || '?') + ' cases, mais la liste entre accolades ne contient pas le même nombre de valeurs.'); },
    corrige: function (x) {
      var f = x.text.replace(/new\s+(\w+)\s*\[[^\]]+\]\s*\{/, 'new $1[] {');
      return p('Le plus simple : n\'écris pas la taille, C# compte les valeurs tout seul.') + (f !== x.text ? showFix(x, x.ln, f, true) : '');
    }
  });

  def('CS1586', {
    titre: 'Tableau sans taille', categorie: 'tableaux', lien: '#tableaux-declarer',
    messageVS: 'La création de tableau doit posséder une taille de tableau ou un initialiseur de tableau', params: [],
    resume: c('new int[]') + ' doit avoir une taille (' + c('new int[5]') + ') ou des valeurs (' + c('new int[] { 1, 2 }') + ').',
    exemple: ex('int[] notes = new int[];', 'int[] notes = new int[5];'),
    explique: function () { return p('Pour créer un tableau, C# doit connaître sa taille : soit tu la donnes entre les crochets, soit tu donnes directement les valeurs entre accolades.'); },
    corrige: function () { return p('Écris la taille : ' + c('new int[5]') + ', ou les valeurs : ' + c('new int[] { 4, 5, 6 }') + '. Si le nombre d\'éléments n\'est pas connu à l\'avance, utilise une ' + c('List<int>') + '.'); }
  });

  def('CS0305', {
    titre: 'List sans type d\'éléments', categorie: 'tableaux', lien: '#listes-creer',
    messageVS: 'L\'utilisation du type générique \'List<T>\' nécessite des arguments de type 1', params: ['type'],
    resume: 'On écrit ' + c('List<int>') + ', ' + c('List<string>') + '… jamais ' + c('List') + ' tout seul.',
    exemple: ex('List noms = new List();', 'List<string> noms = new List<string>();'),
    explique: function () { return p('Une ' + c('List') + ' doit préciser le type de ses éléments entre chevrons : ' + c('List<int>') + ' pour des nombres, ' + c('List<string>') + ' pour des textes.'); },
    corrige: function (x) {
      var f = x.text.replace(/\bList\b(?!\s*<)/g, 'List<int>');
      return p('Ajoute le type (ici ' + c('int') + ' en exemple : adapte-le à ce que tu ranges dans la liste) :') + showFix(x, x.ln, f, false);
    }
  });

  // ============================ OBJETS / MÉTHODES ============================
  def('CS0120', {
    titre: 'Il faut un objet pour utiliser cette méthode', categorie: 'objets', lien: '#nombres-random',
    messageVS: 'Une référence d\'objet est requise pour la propriété, la méthode ou le champ non statique \'Random.Next(int, int)\'', params: ['member'],
    resume: 'On appelle une méthode d\'objet directement sur le nom du type (' + c('Random.Next') + ', ' + c('string.Length') + ').',
    exemple: ex('int de = Random.Next(1, 7);', 'Random rnd = new Random();\nint de = rnd.Next(1, 7);\n// ou : int de = Random.Shared.Next(1, 7);'),
    explique: function (x) {
      var m = cleanType(x.p.member || '');
      if (/^Random\./.test(m)) return p(c('Next') + ' s\'utilise sur un <strong>objet</strong> ' + c('Random') + ' (un générateur), pas sur le mot ' + c('Random') + ' lui-même. Il faut d\'abord créer le générateur avec ' + c('new Random()') + ', ou utiliser celui qui est partagé : ' + c('Random.Shared') + '.');
      if (/^string\./.test(m)) return p(c(m.replace(/\(.*$/, '')) + ' s\'utilise sur <strong>ta variable</strong> texte (' + c('texte.' + methodBase(m)) + '), pas sur le mot ' + c('string') + '.');
      return p(c(m || 'Ce membre') + ' appartient à un objet : il faut l\'appeler sur une variable (créée avec ' + c('new') + '), pas sur le nom du type.');
    },
    corrige: function (x) {
      var m = cleanType(x.p.member || ''), f;
      if (/^Random\./.test(m) && (f = x.text.replace(/\bRandom\.(Next|NextDouble)\b/, 'Random.Shared.$1')) !== x.text) return showFix(x, x.ln, f, true) + p('Ou crée un générateur une seule fois en haut du programme : ' + c('Random rnd = new Random();') + ' puis ' + c('rnd.Next(1, 7)') + '.');
      if (/^string\./.test(m)) return p('Remplace ' + c('string') + ' par le nom de ta variable : ' + c('texte.' + methodBase(m)) + '.');
      return p('Crée un objet (' + c('new …') + ') et appelle la méthode dessus.');
    }
  });

  def('CS0176', {
    titre: 'Méthode à appeler sur le type', categorie: 'objets', lien: '#string-methodes-isnullorempty',
    messageVS: 'Le membre \'string.IsNullOrEmpty(string?)\' est inaccessible avec une référence d\'instance ; qualifiez-le avec un nom de type', params: ['member'],
    resume: c('string.IsNullOrEmpty(texte)') + ' s\'écrit avec ' + c('string.') + ' devant, pas ' + c('texte.IsNullOrEmpty()') + '.',
    exemple: ex('if (saisie.IsNullOrEmpty()) { }', 'if (string.IsNullOrEmpty(saisie)) { }'),
    explique: function (x) { return p(c(cleanType(x.p.member || '?')) + ' est une méthode « statique » : elle s\'appelle sur le <strong>type</strong> (' + c('string.') + ', ' + c('int.') + ', ' + c('Math.') + '…) et on lui passe la variable entre parenthèses.'); },
    corrige: function (x) {
      var f = x.text.replace(/\b([A-Za-z_]\w*)\.(IsNullOrEmpty|IsNullOrWhiteSpace)\(\s*(?:\1\s*)?\)/, 'string.$2($1)');
      if (f === x.text) f = x.text.replace(/\b([A-Za-z_]\w*)\.(IsNullOrEmpty|IsNullOrWhiteSpace)\(\s*([^()]+?)\s*\)/, 'string.$2($3)');
      return f !== x.text ? showFix(x, x.ln, f, true) : p('Écris le nom du type devant la méthode et passe ta variable en argument.');
    }
  });

  def('CS0119', {
    titre: 'Nom de type utilisé comme une valeur', categorie: 'objets', lien: '#console',
    messageVS: '\'Console\' est un type, qui n\'est pas valide dans le contexte donné', params: ['name'],
    resume: c('Console') + ', ' + c('Math') + ', ' + c('int') + '… sont des types : on ne peut pas les utiliser seuls comme valeur.',
    exemple: ex('int x = Math;\nConsole.WriteLine(Console);', 'int x = Math.Abs(-5);\nConsole.WriteLine("Bonjour");'),
    explique: function (x) { return p(c(x.p.name || '?') + ' est un <strong>type</strong> (une « famille »), pas une valeur. Il faut l\'utiliser avec un membre : ' + c((x.p.name || 'Console') + '.Methode(…)') + '.'); },
    corrige: function () { return p('Complète avec la méthode ou la propriété voulue (le point ' + c('.') + ' puis l\'auto-complétion), ou utilise la variable que tu voulais vraiment.'); }
  });

  def('CS0118', {
    titre: 'Variable utilisée comme un type', categorie: 'objets', lien: '#variables-declarer',
    messageVS: '\'x\' est un variable mais est utilisé comme un type', params: ['name'],
    resume: 'Le compilateur lit ' + c('x y') + ' comme « type nom » : ' + c('x') + ' est une variable, pas un type.',
    exemple: ex('int age = 3;\nage nouvelAge = 4;', 'int age = 3;\nint nouvelAge = 4;'),
    explique: function (x) { return p(c(x.p.name || '?') + ' est une <strong>variable</strong>, mais elle est écrite à la place d\'un type (avant un autre nom, comme dans une déclaration). Il manque sûrement un opérateur (' + c('=') + ', ' + c('+') + '…) ou le vrai type.'); },
    corrige: function () { return p('Pour déclarer une variable : ' + c('int nouveauNom = …;') + ' ; pour modifier une variable existante : ' + c('nom = …;') + '.'); }
  });

  def('CS0428', {
    titre: 'Il manque les parenthèses ()', categorie: 'objets', lien: '#fonctions-appeler',
    messageVS: 'Impossible de convertir le groupe de méthodes \'ReadLine\' en type non-délégué \'string\'. Souhaitiez-vous appeler la méthode ?', params: ['method', 'to'],
    resume: 'Une méthode s\'appelle avec des parenthèses : ' + c('Console.ReadLine()') + ', ' + c('x.ToString()') + '.',
    exemple: ex('string nom = Console.ReadLine;', 'string nom = Console.ReadLine();'),
    explique: function (x) {
      var m = x.p.method || x.token || '?';
      if (m === 'Count') return p('Sur un <strong>tableau</strong> ou un texte, le nombre d\'éléments s\'obtient avec ' + c('.Length') + ' (sans parenthèses). ' + c('.Count') + ' (propriété) est réservé aux ' + c('List') + '.');
      return p(c(m) + ' est une méthode : sans parenthèses, tu désignes la méthode elle-même, tu ne l\'<strong>appelles</strong> pas. Il faut écrire ' + c(m + '()') + ' pour l\'exécuter et récupérer son résultat.');
    },
    corrige: function (x) {
      var m = x.p.method || x.token, s = x.text, i = s.substr(x.col - 1, (m || '').length) === m ? x.col - 1 : s.search(new RegExp('\\.' + reEsc(m || '#') + '(?!\\w)')) + 1;
      if (!m || i < 0) return p('Ajoute ' + c('()') + ' après le nom de la méthode.');
      if (m === 'Count') return showFix(x, x.ln, s.slice(0, i) + 'Length' + s.slice(i + m.length), true);
      return showFix(x, x.ln, s.slice(0, i + m.length) + '()' + s.slice(i + m.length), true);
    }
  });

  def('CS8917', {
    titre: 'Il manque les parenthèses () (var)', categorie: 'objets', lien: '#fonctions-appeler',
    messageVS: 'Impossible de déduire le type délégué.', params: [],
    resume: c('var x = Console.ReadLine;') + ' : il manque ' + c('()') + ' pour appeler la méthode.',
    exemple: ex('var saisie = Console.ReadLine;', 'string saisie = Console.ReadLine();'),
    explique: function () { return p('Sans parenthèses, tu désignes une méthode au lieu de l\'appeler. ' + c('var') + ' ne peut alors pas deviner le type.'); },
    corrige: function (x) {
      var a = splitAssign(x.text);
      if (a && /^[\w.]+$/.test(a.rhs)) return showFix(x, x.ln, rebuild(a, a.rhs + '()'), true);
      return p('Ajoute ' + c('()') + ' après le nom de la méthode.');
    }
  });

  def('CS1955', {
    titre: 'Parenthèses en trop après une propriété', categorie: 'objets', lien: '#string-methodes-length',
    messageVS: 'Impossible d\'utiliser un membre \'string.Length\' ne pouvant pas être appelé comme une méthode.', params: ['member'],
    resume: c('texte.Length') + ' et ' + c('liste.Count') + ' sont des propriétés : pas de ' + c('()') + '.',
    exemple: ex('int n = texte.Length();', 'int n = texte.Length;'),
    explique: function (x) { return p(c(cleanType(x.p.member || '?')) + ' est une <strong>propriété</strong> (une valeur qu\'on lit), pas une méthode : on l\'écrit sans parenthèses.'); },
    corrige: function (x) {
      var m = methodBase(x.p.member || '') || wordAt(x.text, x.col), f = x.text.replace(new RegExp('\\.' + reEsc(m) + '\\(\\s*\\)'), '.' + m);
      return f !== x.text ? showFix(x, x.ln, f, true) : p('Enlève les ' + c('()') + '.');
    }
  });

  // ============================ CONSTANTES / CALCULS ============================
  def('CS0020', {
    titre: 'Division par zéro', categorie: 'types', lien: '#operateurs-division-entiere',
    messageVS: 'Division par zéro constant', params: [],
    resume: 'Diviser un entier par ' + c('0') + ' est impossible.',
    exemple: ex('int moyenne = total / 0;', 'int moyenne = nombre != 0 ? total / nombre : 0;'),
    explique: function () { return p('Le code divise un nombre entier par ' + c('0') + ' écrit en dur : c\'est mathématiquement impossible, le compilateur le refuse tout de suite (avec une variable qui vaut 0, ce serait un plantage ' + c('DivideByZeroException') + ' à l\'exécution).'); },
    corrige: function () { return p('Vérifie le diviseur : divise par la bonne variable, et teste qu\'elle n\'est pas égale à 0 avant de diviser.'); }
  });

  def('CS0220', {
    titre: 'Dépassement de capacité', categorie: 'types', lien: '#operateurs-debordement',
    messageVS: 'L\'opération engendre un dépassement de capacité au moment de la compilation dans le mode checked', params: [],
    resume: 'Le résultat du calcul est trop grand pour un ' + c('int') + '.',
    exemple: ex('int grand = 2147483647 + 1;', 'long grand = 2147483647L + 1;'),
    explique: function () { return p('Ce calcul (fait par le compilateur) dépasse la valeur maximale du type (' + c('int.MaxValue') + ' = 2 147 483 647).'); },
    corrige: function () { return p('Utilise un ' + c('long') + ' (et le suffixe ' + c('L') + ' sur le nombre) pour les très grands entiers.'); }
  });

  def('CS8124', {
    titre: 'Tuple à un seul élément', categorie: 'types', lien: '#fonctions-tuple',
    messageVS: 'Le tuple doit contenir au moins deux éléments.', params: [],
    resume: 'Un tuple ' + c('(a, b)') + ' contient au moins deux valeurs.',
    exemple: ex('(int score) F() { return (5); }', 'int F() { return 5; }\n(int, string) G() { return (5, "ok"); }'),
    explique: function () { return p('Un tuple sert à regrouper <strong>plusieurs</strong> valeurs : ' + c('(int, string)') + '. Avec une seule valeur, ce n\'est pas un tuple.'); },
    corrige: function () { return p('Pour une seule valeur, utilise simplement son type (' + c('int') + '). Pour plusieurs, mets-en au moins deux : ' + c('(int, string)') + '.'); }
  });

  // ============================ TESTEUR ============================
  def('NS001', {
    titre: 'Pas pris en charge par le testeur du site', categorie: 'testeur', lien: '#bonnes-pratiques-procedural',
    messageVS: 'Cette fonctionnalité n\'est pas prise en charge par le testeur du site : …', params: ['what'],
    resume: 'Le code utilise une construction (classe, LINQ, lambda…) que le testeur hors-ligne ne sait pas exécuter.',
    exemple: ex('class Joueur\n{\n    public int Score;\n}', 'int score = 0;   // variables + fonctions locales'),
    kind: function (x) {
      var w = String(x.p.what || x.msg || '').toLowerCase();
      if (/class|struct|record|interface|enum|static|namespace/.test(w)) return 'poo';
      if (/linq|lambda|=>|where|select|delegate|func|action/.test(w)) return 'linq';
      return 'autre';
    },
    explique: function (x) {
      var w = x.p.what ? ' : ' + c(x.p.what) : '', k = this.kind(x);
      if (k === 'poo') return p('Le testeur du site ne gère pas cette construction' + w + '. Et c\'est voulu : au test M319, on reste en <strong>procédural</strong> — instructions directement dans ' + c('Program.cs') + ' + fonctions locales. Pas de ' + c('class') + ', ' + c('static') + ', ' + c('namespace') + ', ' + c('enum') + '…');
      if (k === 'linq') return p('Le testeur du site ne gère pas les LINQ / lambdas' + w + '. Ton code n\'est pas forcément faux : Visual Studio l\'accepterait. Mais ce n\'est pas au programme du test, et on peut toujours faire la même chose avec une boucle.');
      return p('Le testeur du site ne sait pas exécuter cette construction' + w + '. Ton code peut être correct dans Visual Studio, mais il sort de ce qui est vu au module M319.');
    },
    corrige: function (x) {
      var k = this.kind(x);
      if (k === 'poo') return p('Transforme les méthodes en fonctions locales (sans ' + c('static') + ' / ' + c('public') + ') et les champs en variables du programme principal.');
      if (k === 'linq') return p('Remplace l\'expression par une boucle ' + c('for') + ' / ' + c('foreach') + ' (ex. pour une somme : un accumulateur ' + c('total += x;') + ').');
      return p('Réécris ce passage avec les outils du cours (variables, conditions, boucles, tableaux, listes, fonctions locales) pour pouvoir le tester ici, ou teste-le directement dans Visual Studio.');
    }
  });

  // ------------------------------------------------------------------
  //  Explication générique (code inconnu)
  // ------------------------------------------------------------------
  function generic(x) {
    var d = x.d, warn = d.severity === 'warning', info = d.severity === 'info';
    var b = braceInfo(x.code), tips = [];
    tips.push('Lis attentivement la ' + L(x.ln || 1) + ' : mots mal écrits, majuscules (' + c('WriteLine') + ' ≠ ' + c('Writeline') + '), guillemets et parenthèses fermés.');
    tips.push('Regarde aussi la <strong>ligne d\'avant</strong> : un ' + c(';') + ' oublié ou une parenthèse non fermée y provoque souvent une erreur signalée plus bas.');
    if (b.opens !== b.closes) tips.push('Vérifie les accolades : ton code contient ' + b.opens + ' ' + c('{') + ' et ' + b.closes + ' ' + c('}') + ' (il devrait y en avoir autant).');
    else tips.push('Vérifie que chaque ' + c('{') + ' a sa ' + c('}') + ' au bon endroit.');
    tips.push('Corrige toujours la <strong>première</strong> erreur de la liste, puis recompile : les suivantes disparaissent souvent toutes seules.');
    if (d.code && /^CS\d+$/.test(d.code)) tips.push('Tu peux chercher le code ' + c(d.code) + ' sur internet (docs Microsoft) pour plus de détails.');
    var expl = p((warn ? 'Avertissement' : info ? 'Information' : 'Erreur') + ' du compilateur' + (d.code ? ' ' + c(d.code) + '' : '') + (x.ln ? ' à la ' + L(x.ln) : '') + ' : <em>' + esc(d.message || 'message inconnu') + '</em>') +
      (x.text.trim() ? pre(x.text.trim()) : '');
    return {
      titre: warn ? 'Avertissement du compilateur' : 'Erreur de compilation',
      explication: expl,
      correction: ul(tips),
      exemple: null,
      lien: '#erreurs'
    };
  }

  // ------------------------------------------------------------------
  //  API publique
  // ------------------------------------------------------------------
  // filet de sécurité : jamais de « undefined » affiché à l'élève (désactivable pour les tests : CS._msgNoClean = true)
  function clean(html) {
    if (CS._msgNoClean) return String(html);
    return String(html == null ? '' : html).replace(/\bundefined\b/g, '?').replace(/\bNaN\b(?![^<]*<\/code>)/g, '?');
  }

  CS.explainDiagnostic = function (diag, code) {
    diag = diag || {};
    var x = makeCtx(diag, code), e = CAT[diag.code], g = null, out;
    if (!e) {
      g = generic(x);
      out = g;
    } else {
      var expl, corr;
      try { expl = e.explique(x); } catch (err1) { expl = null; }
      try { corr = e.corrige(x); } catch (err2) { corr = null; x.fix = null; }
      if (!expl || !corr) g = generic(x);
      var lien = e.lien;
      try { if (e.lienFn) lien = e.lienFn.call(e, x) || e.lien; } catch (err3) { lien = e.lien; }
      out = {
        titre: e.titre,
        explication: expl || g.explication,
        correction: corr || g.correction,
        exemple: e.exemple ? { faux: e.exemple.faux, juste: e.exemple.juste } : null,
        lien: lien || null
      };
    }
    out.code = diag.code || '';
    out.severity = diag.severity || 'error';
    out.categorie = e ? e.categorie : 'autre';
    out.messageVS = e ? e.messageVS : (diag.message || '');
    out.explication = clean(out.explication);
    out.correction = clean(out.correction);
    out.correctionAuto = x.fix ? { line: x.fix.line, avant: x.fix.avant, apres: x.fix.apres } : null;
    out.params = x.p;
    return out;
  };

  CS.diagnosticCatalog = CAT;
  CS.diagnosticCodes = function () { return Object.keys(CAT).sort(); };
  // outils exposés pour les autres modules (lint, interface) — facultatif
  CS._msgUtils = { esc: esc, strip: strip, braceInfo: braceInfo, findFunctions: findFunctions, findDecls: findDecls, closest: closest, suggestMember: suggestMember };
})();
