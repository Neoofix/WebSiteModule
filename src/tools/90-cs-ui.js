/* =====================================================================
   90-cs-ui.js — Interface du testeur de code et de l'analyseur d'erreurs
   (éditeur, console simulée, pas à pas, pages #testeur et #analyseur)
   Utilise l'API du moteur (voir SPEC-MOTEUR.md) : CS.analyze, CS.run,
   CS.explainDiagnostic, CS.lint, CS.explain, CS.highlight.
   Chaque module peut manquer : l'interface se dégrade proprement.
   ===================================================================== */
(function () {
  'use strict';
  var G = typeof window !== 'undefined' ? window : globalThis;
  var CS = G.CS = G.CS || {};
  if (typeof document === 'undefined') return;

  /* =========================================================
     Utilitaires
     ========================================================= */
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function mk(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function debounce(fn, ms) {
    var t;
    var f = function () { var a = arguments, me = this; clearTimeout(t); t = setTimeout(function () { fn.apply(me, a); }, ms); };
    f.cancel = function () { clearTimeout(t); };
    return f;
  }
  function has(name) { return typeof CS[name] === 'function'; }
  function hl(code) {
    try { if (has('highlight')) return CS.highlight(code); } catch (e) { }
    return esc(code);
  }
  function rep(s, n) { var o = ''; for (var i = 0; i < n; i++) o += s; return o; }
  // colonne visuelle (0-based) d'une colonne 1-based, avec tabulations de 4
  function vcol(text, col) {
    var v = 0;
    for (var i = 0; i < col - 1; i++) { if (text.charAt(i) === '\t') v += 4 - (v % 4); else v++; }
    return v;
  }
  function expandTabs(text) {
    if (text.indexOf('\t') < 0) return text;
    var o = '';
    for (var i = 0; i < text.length; i++) { var c = text.charAt(i); if (c === '\t') o += rep(' ', 4 - (o.length % 4)); else o += c; }
    return o;
  }
  function plural(n, one, many) { return n + ' ' + (n > 1 ? many : one); }
  function fmtMs(ms) {
    if (ms == null || isNaN(ms)) return '';
    if (ms < 1000) return Math.max(0, Math.round(ms)) + ' ms';
    return (ms / 1000).toFixed(ms < 10000 ? 2 : 1).replace('.', ',') + ' s';
  }
  function fmtInt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2019'); }
  function sevRank(s) { return s === 'error' ? 0 : s === 'warning' ? 1 : 2; }
  function normDiag(d) {
    var line = (d.line | 0) || 1, col = (d.col | 0) || 1;
    if (line < 1) line = 1;
    if (col < 1) col = 1;
    var endLine = (d.endLine | 0) || line;
    if (endLine < line) endLine = line;
    var endCol = (d.endCol | 0) || col + 1;
    if (endLine === line && endCol <= col) endCol = col + 1;
    return { d: d, line: line, col: col, endLine: endLine, endCol: endCol, sev: d.severity || 'error' };
  }
  function byPos(a, b) { return ((a.line | 0) - (b.line | 0)) || ((a.col | 0) - (b.col | 0)); }
  function isVisible(el) { return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); }
  function focusNoScroll(el) { try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { } } }
  function errText(e) { return e && e.message ? e.message : String(e); }
  function safeHref(h) { h = String(h || ''); return /^#[\w-]+$/.test(h) ? h : null; }
  // Découpe un HTML coloré (spans uniquement) en lignes équilibrées
  function splitHtmlLines(html) {
    var out = [], cur = '', stack = [], re = /(<span[^>]*>)|(<\/span>)|(\n)|([^<\n]+)|(<)/g, m;
    while ((m = re.exec(html))) {
      if (m[1]) { stack.push(m[1]); cur += m[1]; }
      else if (m[2]) { stack.pop(); cur += m[2]; }
      else if (m[3]) { out.push(cur + rep('</span>', stack.length)); cur = stack.join(''); }
      else cur += m[0];
    }
    out.push(cur + rep('</span>', stack.length));
    return out;
  }
  // { ouvertes } - { fermées }, sans compter les chaînes / commentaires
  function braceBalance(v) {
    var b = 0, i = 0, n = v.length;
    while (i < n) {
      var c = v.charAt(i);
      if (c === '/' && v.charAt(i + 1) === '/') { i = v.indexOf('\n', i); if (i < 0) break; continue; }
      if (c === '/' && v.charAt(i + 1) === '*') { i = v.indexOf('*/', i + 2); if (i < 0) break; i += 2; continue; }
      if (c === '"' || c === "'") {
        var q = c; i++;
        while (i < n && v.charAt(i) !== q && v.charAt(i) !== '\n') { if (v.charAt(i) === '\\') i++; i++; }
        i++; continue;
      }
      if (c === '{') b++; else if (c === '}') b--;
      i++;
    }
    return b;
  }

  /* =========================================================
     ÉDITEUR : textarea transparent au-dessus d'un <pre> coloré
     ========================================================= */
  var LH = 21, PT = 10, PL = 12;        // hauteur de ligne, marges (identiques au CSS)
  var PAIRS = { '(': ')', '[': ']', '"': '"', "'": "'" };
  var CLOSERS = { ')': 1, ']': 1, '"': 1, "'": 1 };

  function Editor(host, o) {
    var self = this;
    this.o = o = o || {};
    this.diags = [];
    this.lineHl = {};
    this.autoClose = true;
    this.nLines = 0;
    var r = this.root = mk('div', 'csu-editor');
    r.innerHTML =
      '<div class="csu-ed-scroll">' +
        '<div class="csu-ed-row">' +
          '<div class="csu-ed-gutter" aria-hidden="true"><div class="csu-ed-nums"></div><div class="csu-ed-gm"></div></div>' +
          '<div class="csu-ed-code">' +
            '<div class="csu-ed-lhl" aria-hidden="true"></div>' +
            '<div class="csu-ed-hl" aria-hidden="true"></div>' +
            '<div class="csu-ed-sq" aria-hidden="true"></div>' +
            '<span class="csu-ed-probe" aria-hidden="true">' + rep('M', 40) + '</span>' +
            '<textarea class="csu-ed-ta" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off"></textarea>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="csu-ed-foot"><span class="csu-ed-pos">Ligne 1, col. 1</span><span class="csu-ed-msg"></span><span class="csu-ed-ro" hidden>🔒 lecture seule pendant le pas à pas</span><span class="csu-ed-right"></span></div>' +
      '<div class="csu-ed-tip" role="tooltip" hidden></div>';
    host.appendChild(r);
    this.sc = $('.csu-ed-scroll', r);
    this.gutter = $('.csu-ed-gutter', r);
    this.nums = $('.csu-ed-nums', r);
    this.gm = $('.csu-ed-gm', r);
    this.code = $('.csu-ed-code', r);
    this.lhl = $('.csu-ed-lhl', r);
    this.hl = $('.csu-ed-hl', r);
    this.sq = $('.csu-ed-sq', r);
    this.probe = $('.csu-ed-probe', r);
    this.ta = $('.csu-ed-ta', r);
    this.pos = $('.csu-ed-pos', r);
    this.msg = $('.csu-ed-msg', r);
    this.right = $('.csu-ed-right', r);
    this.tip = $('.csu-ed-tip', r);
    if (o.height) this.sc.style.height = o.height;
    var ta = this.ta;
    ta.setAttribute('aria-label', (o.label || 'Éditeur de code C#') + ' — Tab insère 4 espaces, Échap puis Tab pour sortir');
    var saved = o.storageKey ? lsGet(o.storageKey) : null;
    ta.value = saved != null && saved !== '' ? saved : (o.initial || '');
    this._save = debounce(function () { if (o.storageKey) lsSet(o.storageKey, ta.value); }, 300);
    this.render();

    ta.addEventListener('input', function () { self._onInput(); });
    ta.addEventListener('keydown', function (e) { self._keydown(e); });
    ta.addEventListener('scroll', function () { if (ta.scrollTop || ta.scrollLeft) { ta.scrollTop = 0; ta.scrollLeft = 0; } });
    ['keyup', 'mouseup', 'focus', 'select'].forEach(function (ev) { ta.addEventListener(ev, function () { self._caretMoved(); }); });
    var hoverRaf = 0, lastEv = null;
    function onMove(e) {
      lastEv = e;
      if (hoverRaf) return;
      hoverRaf = requestAnimationFrame(function () { hoverRaf = 0; self._hover(lastEv); });
    }
    ta.addEventListener('mousemove', onMove);
    this.gutter.addEventListener('mousemove', onMove);
    ta.addEventListener('mouseleave', function () { self._hideTip(); });
    this.gutter.addEventListener('mouseleave', function () { self._hideTip(); });
    this.sc.addEventListener('scroll', function () { self._hideTip(); });
  }

  Editor.prototype = {
    getValue: function () { return this.ta.value; },
    setValue: function (v, undoable) {
      v = String(v == null ? '' : v).replace(/\r\n?/g, '\n');
      if (undoable && isVisible(this.root)) {
        focusNoScroll(this.ta);
        this._replace(0, this.ta.value.length, v, 0, 0);
      } else {
        this.ta.value = v;
        this._onInput();
      }
      try { this.ta.setSelectionRange(0, 0); } catch (e) { }
      this.sc.scrollTop = 0; this.sc.scrollLeft = 0;
      this._caretMoved();
    },
    focus: function () { focusNoScroll(this.ta); },
    setReadOnly: function (ro) {
      this.ta.readOnly = !!ro;
      this.root.classList.toggle('csu-ro', !!ro);
      $('.csu-ed-ro', this.root).hidden = !ro;
    },
    render: function () {
      var v = this.ta.value;
      this.hl.innerHTML = hl(v) + '\n';
      var n = 1;
      for (var i = v.indexOf('\n'); i >= 0; i = v.indexOf('\n', i + 1)) n++;
      if (n !== this.nLines) {
        this.nLines = n;
        var s = '';
        for (var k = 1; k <= n; k++) s += k + '\n';
        this.nums.textContent = s;
        this._drawMarks();
      }
    },
    _onInput: function () {
      this.render();
      this._save();
      this._caretMoved();
      this._ensureCaretSoon();
      if (this.o.onChange) this.o.onChange();
    },
    /* ---- marques : lignes surlignées, soulignés, gouttière ---- */
    setDiagnostics: function (list) {
      this.diags = (list || []).map(normDiag).sort(function (a, b) { return sevRank(b.sev) - sevRank(a.sev); });
      this._drawMarks();
      this._caretMoved();
    },
    setLine: function (kind, line, end) {
      if (!line) delete this.lineHl[kind];
      else this.lineHl[kind] = { line: line, end: Math.max(line, end || line) };
      this._drawMarks();
    },
    clearLines: function () { this.lineHl = {}; this._drawMarks(); },
    _drawMarks: function () {
      var self = this, lines = this.ta.value.split('\n'), h = '', sq = '', gm = '', worst = {};
      Object.keys(this.lineHl).forEach(function (k) {
        var r = self.lineHl[k];
        h += '<div class="csu-lh csu-lh-' + k + '" style="top:' + (PT + (r.line - 1) * LH) + 'px;height:' + ((r.end - r.line + 1) * LH) + 'px"></div>';
      });
      this.lhl.innerHTML = h;
      this.diags.slice(0, 400).forEach(function (n) {
        var cls = n.sev === 'error' ? 'e' : n.sev === 'warning' ? 'w' : 'i', rk = sevRank(n.sev);
        if (worst[n.line] == null || rk < worst[n.line]) worst[n.line] = rk;
        for (var ln = n.line; ln <= n.endLine && ln <= lines.length && ln - n.line < 80; ln++) {
          var t = lines[ln - 1] || '';
          var a = ln === n.line ? n.col : (t.length - t.replace(/^\s+/, '').length) + 1;
          var b = ln === n.endLine ? n.endCol : t.length + 1;
          var va = vcol(t, a), vb = vcol(t, b);
          if (vb <= va) vb = va + 1;
          sq += '<div class="csu-sq csu-sq-' + cls + '" style="top:' + (PT + ln * LH - 4) + 'px;left:calc(' + PL + 'px + ' + va + 'ch);width:' + (vb - va) + 'ch"></div>';
        }
      });
      this.sq.innerHTML = sq;
      Object.keys(worst).forEach(function (ln) {
        gm += '<span class="csu-gm csu-gm-' + ['e', 'w', 'i'][worst[ln]] + '" style="top:' + (PT + (ln - 1) * LH) + 'px"></span>';
      });
      if (this.lineHl.step) gm += '<span class="csu-gm-step" style="top:' + (PT + (this.lineHl.step.line - 1) * LH) + 'px">➜</span>';
      this.gm.innerHTML = gm;
    },
    diagsAt: function (line) {
      return this.diags.filter(function (n) { return line >= n.line && line <= n.endLine; })
        .sort(function (a, b) { return sevRank(a.sev) - sevRank(b.sev); });
    },
    _hover: function (e) {
      if (!e) return;
      var rect = this.code.getBoundingClientRect();
      var line = Math.floor((e.clientY - rect.top - PT) / LH) + 1;
      var list = line >= 1 ? this.diagsAt(line) : [];
      if (!list.length) { this._hideTip(); return; }
      var tip = this.tip;
      if (this._tipLine !== line) {
        tip.innerHTML = list.slice(0, 4).map(function (n) {
          return '<div class="csu-tip-' + n.sev + '"><b>' + esc(n.d.code || '') + '</b> ' + esc(n.d.message || '') + '</div>';
        }).join('') + (list.length > 4 ? '<div>… +' + (list.length - 4) + '</div>' : '');
        this._tipLine = line;
      }
      var rr = this.root.getBoundingClientRect(), sr = this.sc.getBoundingClientRect();
      tip.hidden = false;
      var tw = tip.offsetWidth, th = tip.offsetHeight;
      var x = Math.max(8, Math.min(e.clientX - rr.left + 14, rr.width - tw - 8));
      var lineTop = rect.top + PT + (line - 1) * LH;
      var y = lineTop + LH + 4;
      if (y + th > sr.bottom) y = lineTop - th - 4;
      tip.style.left = x + 'px';
      tip.style.top = (y - rr.top) + 'px';
    },
    _hideTip: function () { this.tip.hidden = true; this._tipLine = 0; },
    /* ---- curseur ---- */
    caret: function () {
      var v = this.ta.value, s = this.ta.selectionEnd, before = v.slice(0, s);
      var ls = before.lastIndexOf('\n') + 1, line = 1;
      for (var i = before.indexOf('\n'); i >= 0; i = before.indexOf('\n', i + 1)) line++;
      return { line: line, col: s - ls + 1, lineStart: ls };
    },
    _caretMoved: function () {
      var c = this.caret();
      this.pos.textContent = 'Ligne ' + c.line + ', col. ' + c.col;
      var d = this.diagsAt(c.line)[0];
      this.msg.className = 'csu-ed-msg' + (d ? ' ' + d.sev.charAt(0) : '');
      this.msg.textContent = d ? (d.d.code ? d.d.code + ' : ' : '') + (d.d.message || '') : '';
      this.msg.title = this.msg.textContent;
    },
    _cw: function () {
      if (!this._cwv) { var w = this.probe.getBoundingClientRect().width / 40; if (w > 0) this._cwv = w; }
      return this._cwv || 7.7;
    },
    _ensureCaretSoon: function () {
      var self = this;
      if (this._ecRaf) return;
      this._ecRaf = requestAnimationFrame(function () { self._ecRaf = 0; self._ensureCaret(); });
    },
    _ensureCaret: function () {
      if (document.activeElement !== this.ta || !isVisible(this.sc)) return;
      var c = this.caret(), v = this.ta.value, le = v.indexOf('\n', c.lineStart);
      var text = v.slice(c.lineStart, le < 0 ? v.length : le);
      var sc = this.sc, gw = this.gutter.offsetWidth;
      var y = PT + (c.line - 1) * LH, x = PL + vcol(text, c.col) * this._cw();
      if (y < sc.scrollTop) sc.scrollTop = Math.max(0, y - PT);
      else if (y + LH > sc.scrollTop + sc.clientHeight) sc.scrollTop = y + LH + PT - sc.clientHeight;
      var vis = sc.clientWidth - gw;
      if (x < sc.scrollLeft + PL) sc.scrollLeft = Math.max(0, x - PL - 30);
      else if (x + 10 > sc.scrollLeft + vis) sc.scrollLeft = x + 60 - vis;
    },
    // fait défiler l'éditeur (et la page si besoin) pour montrer une ligne
    reveal: function (line, pageScroll) {
      var sc = this.sc, y = PT + (line - 1) * LH;
      if (y < sc.scrollTop || y + LH > sc.scrollTop + sc.clientHeight) sc.scrollTop = Math.max(0, y - sc.clientHeight / 2 + LH);
      if (pageScroll !== false) {
        var r = this.root.getBoundingClientRect(), vh = window.innerHeight || 800;
        if (r.bottom < 90 || r.top > vh - 80) this.root.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    },
    goTo: function (line, col, focus) {
      var v = this.ta.value, idx = 0;
      for (var l = 1; l < line; l++) { var p = v.indexOf('\n', idx); if (p < 0) break; idx = p + 1; }
      var le = v.indexOf('\n', idx); if (le < 0) le = v.length;
      var pos = Math.min(idx + Math.max(0, (col || 1) - 1), le);
      if (focus) focusNoScroll(this.ta);
      try { this.ta.setSelectionRange(pos, pos); } catch (e) { }
      this.reveal(line);
      this._caretMoved();
    },
    /* ---- édition ---- */
    // remplace [a, b[ par text ; garde l'historique Ctrl+Z quand c'est possible
    _replace: function (a, b, text, selA, selB) {
      var ta = this.ta, v = ta.value, expected = v.slice(0, a) + text + v.slice(b), ok = false;
      if (document.activeElement === ta && (text || a !== b)) {
        try {
          ta.setSelectionRange(a, b);
          ok = document.execCommand(text ? 'insertText' : 'delete', false, text);
        } catch (e) { ok = false; }
      } else if (!text && a === b) ok = true;
      if (!ok || ta.value !== expected) { ta.value = expected; this._onInput(); }
      if (selA != null) { try { ta.setSelectionRange(selA, selB == null ? selA : selB); } catch (e) { } }
      this._caretMoved();
      this._ensureCaretSoon();
    },
    _insert: function (text) {
      var s = this.ta.selectionStart, e = this.ta.selectionEnd;
      this._replace(s, e, text, s + text.length);
    },
    _blockRange: function () {
      var v = this.ta.value, s = this.ta.selectionStart, e = this.ta.selectionEnd;
      var ls = v.lastIndexOf('\n', s - 1) + 1;
      var eAdj = (e > s && v.charAt(e - 1) === '\n') ? e - 1 : e;
      var le = v.indexOf('\n', eAdj); if (le < 0) le = v.length;
      return { s: s, e: e, ls: ls, le: le, lines: v.slice(ls, le).split('\n') };
    },
    _applyBlock: function (R, out, deltas) {
      var total = 0; deltas.forEach(function (d) { total += d; });
      var ns = Math.max(R.ls, R.s + deltas[0]), ne = R.s === R.e ? ns : Math.max(ns, R.e + total);
      if (R.s !== R.e && R.lines.length > 1) { ns = R.ls; ne = R.ls + out.join('\n').length; }
      this._replace(R.ls, R.le, out.join('\n'), ns, ne);
    },
    _shiftLines: function (dir) {
      var R = this._blockRange(), deltas = [];
      var out = R.lines.map(function (L) {
        var nl;
        if (dir > 0) nl = L.length ? '    ' + L : L;
        else { var m = /^( {1,4}|\t)/.exec(L); nl = m ? L.slice(m[0].length) : L; }
        deltas.push(nl.length - L.length);
        return nl;
      });
      this._applyBlock(R, out, deltas);
    },
    _toggleComment: function () {
      var R = this._blockRange(), deltas = [];
      var nonEmpty = R.lines.filter(function (L) { return L.trim(); });
      if (!nonEmpty.length) return;
      var all = nonEmpty.every(function (L) { return /^\s*\/\//.test(L); });
      var minInd = Math.min.apply(null, nonEmpty.map(function (L) { return /^\s*/.exec(L)[0].length; }));
      var out = R.lines.map(function (L) {
        var nl = L;
        if (L.trim()) nl = all ? L.replace(/^(\s*)\/\/ ?/, '$1') : L.slice(0, minInd) + '// ' + L.slice(minInd);
        deltas.push(nl.length - L.length);
        return nl;
      });
      this._applyBlock(R, out, deltas);
    },
    _newline: function () {
      var ta = this.ta, v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
      var ls = v.lastIndexOf('\n', s - 1) + 1;
      var indent = /^[ \t]*/.exec(v.slice(ls, s))[0];
      var before = v.slice(ls, s).replace(/\s+$/, '');
      var le = v.indexOf('\n', e); if (le < 0) le = v.length;
      var after = v.slice(e, le), lead = /^[ \t]*/.exec(after)[0].length;
      if (before.slice(-1) === '{') {
        var inner = indent + '    ';
        if (/^\s*\}/.test(after)) { this._replace(s, e + lead, '\n' + inner + '\n' + indent, s + 1 + inner.length); return; }
        if (this.autoClose && !after.trim() && braceBalance(v) > 0) { this._replace(s, e + lead, '\n' + inner + '\n' + indent + '}', s + 1 + inner.length); return; }
        this._replace(s, e + lead, '\n' + inner, s + 1 + inner.length);
        return;
      }
      this._replace(s, e + lead, '\n' + indent, s + 1 + indent.length);
    },
    _backspace: function () {
      var ta = this.ta, v = ta.value, s = ta.selectionStart;
      if (s !== ta.selectionEnd || s === 0) return false;
      var prev = v.charAt(s - 1), next = v.charAt(s);
      if (this.autoClose && PAIRS[prev] && PAIRS[prev] === next) { this._replace(s - 1, s + 1, '', s - 1); return true; }
      var ls = v.lastIndexOf('\n', s - 1) + 1, before = v.slice(ls, s);
      if (before.length >= 2 && /^ +$/.test(before)) { var n = before.length % 4 || 4; this._replace(s - n, s, '', s - n); return true; }
      return false;
    },
    _typeChar: function (ch) {
      var ta = this.ta, v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
      var next = v.charAt(e), prev = v.charAt(s - 1);
      var ls = v.lastIndexOf('\n', s - 1) + 1, before = v.slice(ls, s);
      if (ch === '}' && s === e) {
        if (this.autoClose && next === '}') { ta.setSelectionRange(s + 1, s + 1); return true; }
        if (/^ {4,}$/.test(before)) { this._replace(s - 4, s, '}', s - 3); return true; }
        return false;
      }
      if (!this.autoClose) return false;
      if (CLOSERS[ch] && s === e && next === ch) { ta.setSelectionRange(s + 1, s + 1); return true; }
      var close = PAIRS[ch];
      if (!close) return false;
      if (s !== e) {
        var sel = v.slice(s, e);
        if (sel.indexOf('\n') >= 0) return false;
        this._replace(s, e, ch + sel + close, s + 1, e + 1);
        return true;
      }
      if (!(next === '' || /[\s)\]};,]/.test(next))) return false;
      if (ch === '"' || ch === "'") {
        if (/[\w\\'"]/.test(prev)) return false;
        var nq = (before.match(/"/g) || []).length;
        if (nq % 2 === 1) return false;                         // on est dans une chaîne
        if (ch === "'" && ((before.match(/'/g) || []).length % 2 === 1)) return false;
      }
      this._replace(s, e, ch + close, s + 1);
      return true;
    },
    _keydown: function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      var ta = this.ta, k = e.key, ctrl = e.ctrlKey || e.metaKey;
      if (k === 'Escape') { this._escTab = true; this._hideTip(); return; }
      if (k === 'Tab' && !ctrl && !e.altKey) {
        if (this._escTab || ta.readOnly) { this._escTab = false; return; }   // laisse sortir le focus
        e.preventDefault();
        if (e.shiftKey) this._shiftLines(-1);
        else if (ta.value.slice(ta.selectionStart, ta.selectionEnd).indexOf('\n') >= 0) this._shiftLines(1);
        else {
          var c = this.caret(), v = ta.value, le = v.indexOf('\n', c.lineStart);
          var text = v.slice(c.lineStart, le < 0 ? v.length : le);
          this._insert(rep(' ', 4 - (vcol(text, c.col) % 4)));
        }
        return;
      }
      this._escTab = false;
      if (/^(Arrow|Page|Home|End)/.test(k)) { this._ensureCaretSoon(); return; }
      if (ta.readOnly) return;
      if (ctrl && !e.altKey && (k === '/' || e.code === 'NumpadDivide')) { e.preventDefault(); this._toggleComment(); return; }
      if (k === 'Enter' && !ctrl && !e.altKey && !e.shiftKey) { e.preventDefault(); this._newline(); return; }
      if (k === 'Backspace' && !ctrl && !e.altKey && this._backspace()) { e.preventDefault(); return; }
      var isChar = k && k.length === 1 && !e.metaKey && e.ctrlKey === e.altKey;   // Ctrl+Alt = AltGr (clavier suisse)
      if (isChar && this._typeChar(k)) e.preventDefault();
    }
  };

  /* =========================================================
     CONSOLE simulée (fenêtre noire Windows)
     ========================================================= */
  var COLORS = ['Black', 'DarkBlue', 'DarkGreen', 'DarkCyan', 'DarkRed', 'DarkMagenta', 'DarkYellow', 'Gray',
    'DarkGray', 'Blue', 'Green', 'Cyan', 'Red', 'Magenta', 'Yellow', 'White'];
  var COLOR_OK = {};
  COLORS.forEach(function (c) { COLOR_OK[c] = 1; });
  var MAX_LINES = 5000;
  var NAMED_KEYS = {
    Enter: 'Enter', Escape: 'Escape', ' ': 'Spacebar', Backspace: 'Backspace', Tab: 'Tab',
    ArrowUp: 'UpArrow', ArrowDown: 'DownArrow', ArrowLeft: 'LeftArrow', ArrowRight: 'RightArrow',
    Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown'
  };
  var CHAR_KEYS = { ',': 'OemComma', '.': 'OemPeriod', '-': 'OemMinus', '+': 'OemPlus' };
  function keyFromChar(ch) {
    if (/^[a-z]$/i.test(ch)) return ch.toUpperCase();
    if (/^[0-9]$/.test(ch)) return 'D' + ch;
    if (ch === ' ') return 'Spacebar';
    if (ch === '\r' || ch === '\n') return 'Enter';
    return CHAR_KEYS[ch] || 'NoName';
  }
  function mapKey(e) {
    var k = e.key, code = e.code || '', key;
    var keyChar = k.length === 1 ? k : ({ Enter: '\r', Tab: '\t', Backspace: '\b', Escape: '\u001b' })[k] || '';
    if (/^[a-z]$/i.test(k)) key = k.toUpperCase();
    else if (/^Digit\d$/.test(code)) key = 'D' + code.slice(5);
    else if (/^Numpad\d$/.test(code)) key = 'NumPad' + code.slice(6);
    else if (code === 'NumpadAdd') key = 'Add';
    else if (code === 'NumpadSubtract') key = 'Subtract';
    else if (code === 'NumpadMultiply') key = 'Multiply';
    else if (code === 'NumpadDivide') key = 'Divide';
    else if (code === 'NumpadDecimal') key = 'Decimal';
    else if (NAMED_KEYS[k]) key = NAMED_KEYS[k];
    else if (/^F\d{1,2}$/.test(k)) key = k;
    else if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
    else key = k.length === 1 ? keyFromChar(k) : 'NoName';
    return { keyChar: keyChar, key: key };
  }

  function Konsole(host, o) {
    var self = this;
    this.o = o || {};
    this.history = [];
    this.pending = [];
    this.pendLen = 0;
    var r = this.root = mk('div', 'csu-console');
    r.innerHTML =
      '<div class="csu-con-bar"><span class="csu-con-ico" aria-hidden="true">C:\\&gt;_</span><span class="csu-con-title">Console</span>' +
      '<span class="csu-con-status" role="status" aria-live="polite"></span></div>' +
      '<div class="csu-con-screen">' +
      '<div class="csu-con-trim" hidden>… les premières lignes ont été effacées (la console garde au maximum ' + fmtInt(MAX_LINES) + ' lignes).</div>' +
      '<div class="csu-con-out" role="log" aria-label="Sortie du programme"></div></div>';
    host.appendChild(r);
    this.screen = $('.csu-con-screen', r);
    this.out = $('.csu-con-out', r);
    this.trimEl = $('.csu-con-trim', r);
    this.titleEl = $('.csu-con-title', r);
    this.statusEl = $('.csu-con-status', r);
    this.screen.addEventListener('click', function () {
      var sel = window.getSelection ? String(window.getSelection()) : '';
      if (self._wait && !sel) focusNoScroll(self._wait.el);
    });
    this.reset();
  }

  Konsole.prototype = {
    reset: function () {
      this.cancelInput();
      this.pending = []; this.pendLen = 0;
      this.out.textContent = '';
      this.nLines = 0;
      this._newLine();
      this.trimEl.hidden = true;
      this.screen.className = 'csu-con-screen';
      this.setTitle('');
    },
    _newLine: function () {
      this.cur = mk('div', 'csu-con-line');
      this.out.appendChild(this.cur);
      this.nLines++;
    },
    write: function (t, fg, bg) {
      if (t == null) return;
      t = String(t);
      if (!t) return;
      this.pending.push([t, COLOR_OK[fg] ? fg : null, COLOR_OK[bg] ? bg : null]);
      this.pendLen += t.length;
      if (this.pendLen > 300000) this.flush(); else this._schedule();
    },
    _schedule: function () {
      if (this._sched) return;
      this._sched = true;
      var self = this, f = function () { if (!self._sched) return; self._sched = false; self.flush(); };
      requestAnimationFrame(f);
      setTimeout(f, 80);
    },
    _atBottom: function () { var s = this.screen; return s.scrollHeight - s.scrollTop - s.clientHeight < 40; },
    _toBottom: function () { this.screen.scrollTop = this.screen.scrollHeight; },
    flush: function () {
      this._sched = false;
      var p = this.pending;
      if (!p.length) return;
      this.pending = []; this.pendLen = 0;
      var stick = this._atBottom();
      // trop de lignes d'un coup : on ne garde que la fin
      var nl = 0, cut = 0;
      for (var i = p.length - 1; i >= 0; i--) {
        nl += p[i][0].split('\n').length - 1;
        if (nl > MAX_LINES) { cut = i + 1; break; }
      }
      if (cut > 0) {
        p = p.slice(cut);
        this.out.textContent = ''; this.nLines = 0; this._newLine();
        this.trimEl.hidden = false;
      }
      for (var j = 0; j < p.length; j++) {
        var parts = p[j][0].replace(/\r(?!\n)/g, '').replace(/\r\n/g, '\n').split('\n');
        for (var k = 0; k < parts.length; k++) {
          if (k > 0) this._newLine();
          if (parts[k]) this._append(parts[k], p[j][1], p[j][2]);
        }
      }
      while (this.nLines > MAX_LINES && this.out.firstChild) {
        this.out.removeChild(this.out.firstChild);
        this.nLines--;
        this.trimEl.hidden = false;
      }
      if (stick) this._toBottom();
    },
    _append: function (text, fg, bg) {
      var last = this.cur.lastChild;
      if (last && last._csu && last._fg === fg && last._bg === bg) { last.firstChild.appendData(text); return; }
      var sp = document.createElement('span');
      var cls = (fg ? 'csu-fg-' + fg : '') + (bg ? ' csu-bg-' + bg : '');
      if (cls) sp.className = cls.trim();
      sp._csu = true; sp._fg = fg; sp._bg = bg;
      sp.appendChild(document.createTextNode(text));
      this.cur.appendChild(sp);
    },
    _echo: function (text, newline) {
      if (text) { var sp = mk('span', 'csu-in'); sp.textContent = text; this.cur.appendChild(sp); }
      if (newline) this._newLine();
      this._toBottom();
    },
    clear: function (bg) {
      this.pending = []; this.pendLen = 0;
      this.out.textContent = ''; this.nLines = 0; this._newLine();
      this.trimEl.hidden = true;
      this.screen.className = 'csu-con-screen' + (COLOR_OK[bg] ? ' csu-bg-' + bg : '');
    },
    // message du testeur (pas du programme) ; renvoie l'élément pour y ajouter des liens
    sys: function (text, kind) {
      this.flush();
      if (this.cur.childNodes.length) this._newLine();
      var d = mk('div', 'csu-con-sys csu-sys-' + (kind || 'info'));
      d.textContent = text;
      this.out.insertBefore(d, this.cur);
      this._toBottom();
      return d;
    },
    setTitle: function (t) { this.titleEl.textContent = t ? String(t) : 'Console'; },
    setStatus: function (text, kind) {
      this.statusEl.textContent = text || '';
      this.statusEl.className = 'csu-con-status' + (kind ? ' csu-st-' + kind : '');
      this.statusEl.hidden = !text;
    },
    beep: function () {
      var r = this.root;
      r.classList.remove('csu-beep'); void r.offsetWidth; r.classList.add('csu-beep');
    },
    _showWait: function () {
      var r = this.root.getBoundingClientRect(), vh = window.innerHeight || 800;
      if (r.top > vh - 120 || r.bottom < 80) this.root.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      this._toBottom();
    },
    readLine: function () {
      var self = this;
      this.flush();
      return new Promise(function (resolve) {
        self.cancelInput();
        var inp = mk('input', 'csu-con-input');
        inp.type = 'text';
        inp.setAttribute('autocomplete', 'off');
        inp.setAttribute('spellcheck', 'false');
        inp.setAttribute('aria-label', 'Saisie pour Console.ReadLine() : tape puis Entrée');
        var hi = self.history.length, draft = '';
        var fit = function () { inp.style.width = Math.max(2, inp.value.length + 2) + 'ch'; };
        fit();
        self.cur.appendChild(inp);
        self.cur.classList.add('csu-con-wait');
        self._wait = { resolve: resolve, el: inp, kind: 'line' };
        self.setStatus('⌨ Attend ta saisie (ReadLine) : tape puis Entrée', 'wait');
        inp.addEventListener('input', fit);
        inp.addEventListener('keydown', function (e) {
          if (e.isComposing) return;
          if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
            e.preventDefault(); e.stopPropagation();
            var val = inp.value;
            self._endWait();
            self._echo(val, true);
            if (val && self.history[self.history.length - 1] !== val) self.history.push(val);
            if (self.history.length > 100) self.history.shift();
            resolve(val);
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            if (!self.history.length) return;
            if (hi === self.history.length) draft = inp.value;
            hi = Math.max(0, Math.min(self.history.length, hi + (e.key === 'ArrowUp' ? -1 : 1)));
            inp.value = hi === self.history.length ? draft : self.history[hi];
            fit();
          } else if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'c' || e.key === 'C') && inp.selectionStart === inp.selectionEnd) {
            e.preventDefault();
            if (self.o.onInterrupt) self.o.onInterrupt();
          }
        });
        focusNoScroll(inp);
        self._showWait();
      });
    },
    readKey: function (intercept) {
      var self = this;
      this.flush();
      return new Promise(function (resolve) {
        self.cancelInput();
        var cursor = mk('span', 'csu-con-cursor');
        cursor.textContent = ' ';
        var inp = mk('input', 'csu-con-keycatch');
        inp.type = 'text';
        inp.setAttribute('autocomplete', 'off');
        inp.setAttribute('aria-label', 'Appuie sur une touche (Console.ReadKey)');
        self.cur.appendChild(cursor);
        self.cur.appendChild(inp);
        self.cur.classList.add('csu-con-wait');
        self._wait = { resolve: resolve, el: inp, cursor: cursor, kind: 'key' };
        self.setStatus('⌨ Attend une touche (ReadKey)', 'wait');
        var finish = function (info) {
          self._endWait();
          if (!intercept && info.keyChar && info.keyChar >= ' ') { self._echo(info.keyChar, false); }
          resolve(info);
        };
        inp.addEventListener('keydown', function (e) {
          if (e.isComposing) return;
          if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'c' || e.key === 'C')) {
            e.preventDefault();
            if (self.o.onInterrupt) self.o.onInterrupt();
            return;
          }
          if (/^(Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|ScrollLock|Dead|Unidentified|Process|OS|ContextMenu)$/.test(e.key)) return;
          e.preventDefault(); e.stopPropagation();
          finish(mapKey(e));
        });
        inp.addEventListener('input', function () {     // claviers mobiles
          var v = inp.value; inp.value = '';
          if (v) { var ch = v.slice(-1); finish({ keyChar: ch, key: keyFromChar(ch) }); }
        });
        focusNoScroll(inp);
        self._showWait();
      });
    },
    _endWait: function () {
      var w = this._wait;
      if (!w) return;
      this._wait = null;
      if (w.el.parentNode) w.el.parentNode.removeChild(w.el);
      if (w.cursor && w.cursor.parentNode) w.cursor.parentNode.removeChild(w.cursor);
      this.cur.classList.remove('csu-con-wait');
      if (this.baseStatus) this.setStatus(this.baseStatus[0], this.baseStatus[1]);
    },
    // annule une saisie en attente (arrêt du programme)
    cancelInput: function () {
      var w = this._wait;
      if (!w) return;
      this._endWait();
      w.resolve(w.kind === 'line' ? null : { keyChar: '', key: 'Escape' });
    }
  };

  /* =========================================================
     Exemples de programmes (style du cours)
     ========================================================= */
  var EXAMPLES = [
    { id: 'hello', title: 'Hello world + prénom', code: [
      '// Mon premier programme',
      'Console.WriteLine("Bonjour tout le monde !");',
      'Console.Write("Comment t\'appelles-tu ? ");',
      'string prenom = Console.ReadLine();',
      'Console.WriteLine($"Salut {prenom}, bienvenue en C# !");'
    ] },
    { id: 'tryparse', title: 'Saisie sûre avec int.TryParse', code: [
      '// Demander un nombre entier sans planter, grâce à int.TryParse',
      'int DemanderEntier(string question)',
      '{',
      '    int nombre;',
      '    Console.Write(question);',
      '    while (!int.TryParse(Console.ReadLine(), out nombre))',
      '    {',
      '        Console.ForegroundColor = ConsoleColor.Red;',
      '        Console.WriteLine("Ce n\'est pas un nombre entier, recommence.");',
      '        Console.ResetColor();',
      '        Console.Write(question);',
      '    }',
      '    return nombre;',
      '}',
      '',
      'int age = DemanderEntier("Quel âge as-tu ? ");',
      'if (age >= 18)',
      '{',
      '    Console.WriteLine("Tu es majeur.");',
      '}',
      'else',
      '{',
      '    Console.WriteLine($"Tu seras majeur dans {18 - age} an(s).");',
      '}'
    ] },
    { id: 'double', title: 'Nombre à virgule (double, 3,5)', code: [
      '// Nombres à virgule : en Suisse (culture fr-CH) on tape 3,5 et pas 3.5',
      'Console.Write("Prix de l\'article en CHF (ex : 3,5) : ");',
      'string saisie = Console.ReadLine();',
      'if (double.TryParse(saisie, out double prix))',
      '{',
      '    double prixTtc = prix * 1.081;   // TVA de 8,1 %',
      '    Console.WriteLine($"Prix TTC : {prixTtc:F2} CHF");',
      '    Console.WriteLine($"Arrondi à 1 décimale : {Math.Round(prixTtc, 1)} CHF");',
      '}',
      'else',
      '{',
      '    Console.WriteLine("Ce n\'est pas un nombre valide (utilise la virgule).");',
      '}'
    ] },
    { id: 'mystere', title: 'Nombre mystère', code: [
      '// Nombre mystère : deviner un nombre entre 1 et 100',
      'int mystere = Random.Shared.Next(1, 101);   // 101 est exclu',
      'int essais = 0;',
      'int proposition = 0;',
      '',
      'Console.WriteLine("J\'ai choisi un nombre entre 1 et 100. Devine-le !");',
      'while (proposition != mystere)',
      '{',
      '    Console.Write("Ta proposition : ");',
      '    if (!int.TryParse(Console.ReadLine(), out proposition))',
      '    {',
      '        Console.WriteLine("Tape un nombre entier.");',
      '        continue;',
      '    }',
      '    essais++;',
      '    if (proposition < mystere)',
      '    {',
      '        Console.WriteLine("C\'est plus !");',
      '    }',
      '    else if (proposition > mystere)',
      '    {',
      '        Console.WriteLine("C\'est moins !");',
      '    }',
      '}',
      'Console.ForegroundColor = ConsoleColor.Green;',
      'Console.WriteLine($"Bravo ! Trouvé en {essais} essai(s).");',
      'Console.ResetColor();'
    ] },
    { id: 'shifumi', title: 'Shifumi (ReadKey)', code: [
      '// Shifumi : pierre, feuille, ciseaux contre l\'ordinateur (premier à 3 points)',
      'string[] coups = { "pierre", "feuille", "ciseaux" };',
      'int scoreJoueur = 0;',
      'int scoreOrdi = 0;',
      '',
      'while (scoreJoueur < 3 && scoreOrdi < 3)',
      '{',
      '    Console.WriteLine($"Score : toi {scoreJoueur} - {scoreOrdi} ordinateur");',
      '    int choix = DemanderChoix();',
      '    int ordi = Random.Shared.Next(1, 4);',
      '    Console.WriteLine($"Toi : {coups[choix - 1]}   /   Ordinateur : {coups[ordi - 1]}");',
      '',
      '    if (choix == ordi)',
      '    {',
      '        Console.WriteLine("Égalité !");',
      '    }',
      '    else if ((choix == 1 && ordi == 3) || (choix == 2 && ordi == 1) || (choix == 3 && ordi == 2))',
      '    {',
      '        Console.ForegroundColor = ConsoleColor.Green;',
      '        Console.WriteLine("Tu gagnes la manche !");',
      '        scoreJoueur++;',
      '    }',
      '    else',
      '    {',
      '        Console.ForegroundColor = ConsoleColor.Red;',
      '        Console.WriteLine("L\'ordinateur gagne la manche.");',
      '        scoreOrdi++;',
      '    }',
      '    Console.ResetColor();',
      '    Console.WriteLine();',
      '}',
      'Console.WriteLine(scoreJoueur == 3 ? "Bravo, tu as gagné la partie !" : "Perdu… retente ta chance !");',
      '',
      '// Attend une touche 1, 2 ou 3 et renvoie le choix',
      'int DemanderChoix()',
      '{',
      '    while (true)',
      '    {',
      '        Console.Write("Ton choix (1 = pierre, 2 = feuille, 3 = ciseaux) : ");',
      '        char touche = Console.ReadKey().KeyChar;',
      '        Console.WriteLine();',
      '        if (touche >= \'1\' && touche <= \'3\')',
      '        {',
      '            return touche - \'0\';',
      '        }',
      '        Console.WriteLine("Appuie sur 1, 2 ou 3.");',
      '    }',
      '}'
    ] },
    { id: 'tableau', title: 'Tableau : somme, moyenne, max', code: [
      '// Tableau de notes : somme, moyenne et meilleure note',
      'double[] notes = { 4.5, 5, 3.5, 6, 4 };',
      'double somme = 0;',
      'double meilleure = notes[0];',
      '',
      'for (int i = 0; i < notes.Length; i++)',
      '{',
      '    somme += notes[i];',
      '    if (notes[i] > meilleure)',
      '    {',
      '        meilleure = notes[i];',
      '    }',
      '}',
      'double moyenne = somme / notes.Length;',
      '',
      'Console.WriteLine("Notes : " + string.Join(" ; ", notes));',
      'Console.WriteLine($"Somme : {somme}");',
      'Console.WriteLine($"Moyenne : {moyenne:F2}");',
      'Console.WriteLine($"Meilleure note : {meilleure}");'
    ] },
    { id: 'pendu', title: 'Pendu (version courte)', code: [
      '// Jeu du pendu (version courte)',
      'string motSecret = "ORDINATEUR";',
      'char[] trouve = new string(\'_\', motSecret.Length).ToCharArray();',
      'List<char> lettresJouees = new List<char>();',
      'int erreurs = 0;',
      'const int ERREURS_MAX = 6;',
      '',
      'while (erreurs < ERREURS_MAX && new string(trouve) != motSecret)',
      '{',
      '    Console.Clear();',
      '    Console.WriteLine("Mot : " + string.Join(" ", trouve));',
      '    Console.WriteLine($"Erreurs : {erreurs}/{ERREURS_MAX}   Lettres jouées : {string.Join(", ", lettresJouees)}");',
      '    Console.Write("Une lettre : ");',
      '    string saisie = Console.ReadLine();',
      '    if (string.IsNullOrEmpty(saisie) || !char.IsLetter(saisie[0]))',
      '    {',
      '        continue;',
      '    }',
      '    char lettre = char.ToUpper(saisie[0]);',
      '    if (lettresJouees.Contains(lettre))',
      '    {',
      '        continue;',
      '    }',
      '    lettresJouees.Add(lettre);',
      '',
      '    if (motSecret.Contains(lettre))',
      '    {',
      '        for (int i = 0; i < motSecret.Length; i++)',
      '        {',
      '            if (motSecret[i] == lettre)',
      '            {',
      '                trouve[i] = lettre;',
      '            }',
      '        }',
      '    }',
      '    else',
      '    {',
      '        erreurs++;',
      '    }',
      '}',
      '',
      'Console.Clear();',
      'if (erreurs < ERREURS_MAX)',
      '{',
      '    Console.ForegroundColor = ConsoleColor.Green;',
      '    Console.WriteLine($"Gagné ! Le mot était bien {motSecret}.");',
      '}',
      'else',
      '{',
      '    Console.ForegroundColor = ConsoleColor.Red;',
      '    Console.WriteLine($"Perdu ! Le mot était {motSecret}.");',
      '}',
      'Console.ResetColor();'
    ] },
    { id: 'couleurs', title: 'Couleurs, Thread.Sleep, Console.Clear', code: [
      '// Couleurs, pauses et effacement de l\'écran',
      'ConsoleColor[] couleurs = { ConsoleColor.Red, ConsoleColor.Yellow, ConsoleColor.Green, ConsoleColor.Cyan, ConsoleColor.Blue, ConsoleColor.Magenta };',
      '',
      'Console.WriteLine("Compte à rebours :");',
      'for (int i = 5; i >= 1; i--)',
      '{',
      '    Console.ForegroundColor = couleurs[i % couleurs.Length];',
      '    Console.WriteLine(i);',
      '    Thread.Sleep(500);   // pause d\'une demi-seconde',
      '}',
      'Console.ResetColor();',
      'Thread.Sleep(300);',
      'Console.Clear();',
      '',
      'foreach (ConsoleColor couleur in couleurs)',
      '{',
      '    Console.BackgroundColor = couleur;',
      '    Console.ForegroundColor = ConsoleColor.Black;',
      '    Console.Write($" {couleur,-8} ");',
      '    Console.ResetColor();',
      '    Console.WriteLine();',
      '}',
      'Console.WriteLine("Appuie sur une touche pour terminer...");',
      'Console.ReadKey(true);'
    ] },
    { id: 'fonctions', title: 'Fonctions (idéal pour le pas à pas)', code: [
      '// Lance ce programme avec « ⏭ Pas à pas » pour voir les variables changer',
      'int Carre(int n)',
      '{',
      '    return n * n;',
      '}',
      '',
      'int SommeDesCarres(int max)',
      '{',
      '    int somme = 0;',
      '    for (int i = 1; i <= max; i++)',
      '    {',
      '        somme += Carre(i);',
      '    }',
      '    return somme;',
      '}',
      '',
      'int resultat = SommeDesCarres(4);',
      'Console.WriteLine($"1² + 2² + 3² + 4² = {resultat}");'
    ] },
    { id: 'exception', title: 'Plantage à l\'exécution (exception)', code: [
      '// Ce programme compile, mais il plante si on tape autre chose qu\'un nombre (ou 0)',
      'Console.Write("Tape un nombre entier : ");',
      'string texte = Console.ReadLine();',
      'int nombre = int.Parse(texte);',
      'Console.WriteLine($"100 / {nombre} = {100 / nombre}");'
    ] },
    { id: 'erreurs', title: 'Erreurs de compilation volontaires', code: [
      '// Ce code contient 3 erreurs volontaires : exécute-le, puis clique sur « 🐞 Analyser ce code »',
      'int age = 16',
      'string prenom = "Léa";',
      'Console.Writeline($"{prenom} a {age} ans");',
      'int total = "10";'
    ] }
  ];
  EXAMPLES.forEach(function (e) { e.code = e.code.join('\n') + '\n'; });
  function isExample(code) { return EXAMPLES.some(function (e) { return e.code === code; }); }

  /* Explications simples des exceptions .NET */
  var EXC_HELP = {
    'System.FormatException': ["Un texte n'a pas pu être converti en nombre (par exemple <code>int.Parse(\"abc\")</code>, une saisie vide, ou <code>3.5</code> au lieu de <code>3,5</code> en culture fr-CH).", "Utilise <code>int.TryParse</code> / <code>double.TryParse</code> pour vérifier la saisie avant de l'utiliser.", '#conversions'],
    'System.IndexOutOfRangeException': ["Tu as utilisé un indice en dehors du tableau. Les indices vont de <code>0</code> à <code>Length - 1</code>.", "Vérifie la condition de ta boucle : <code>i &lt; tab.Length</code> (et pas <code>&lt;=</code>).", '#tableaux'],
    'System.ArgumentOutOfRangeException': ["Une position ou une longueur est invalide (par exemple <code>Substring</code> trop loin, <code>liste[i]</code> avec un <code>i</code> trop grand, <code>RemoveAt</code>…).", "Vérifie que l'indice est entre 0 et <code>Length - 1</code> (ou <code>Count - 1</code> pour une liste).", '#string-methodes'],
    'System.DivideByZeroException': ["Le programme a divisé un nombre entier par zéro, ce qui est impossible.", "Teste le diviseur avant de diviser : <code>if (diviseur != 0)</code>.", '#operateurs'],
    'System.NullReferenceException': ["Tu utilises une variable qui vaut <code>null</code> (elle ne contient rien), par exemple un tableau jamais créé avec <code>new</code>.", "Crée l'objet avant de t'en servir, ou vérifie qu'il n'est pas <code>null</code>.", '#erreurs'],
    'System.ArgumentNullException': ["Une valeur <code>null</code> a été donnée à une méthode qui n'en veut pas (par exemple <code>int.Parse(null)</code>).", "Vérifie la valeur avant de l'utiliser (<code>string.IsNullOrEmpty</code>).", '#conversions'],
    'System.OverflowException': ["Le nombre est trop grand (ou trop petit) pour le type choisi. Un <code>int</code> va de −2 147 483 648 à 2 147 483 647.", "Utilise un type plus grand (<code>long</code>, <code>double</code>) ou vérifie la saisie.", '#variables'],
    'System.InvalidOperationException': ["Une opération a été faite au mauvais moment (par exemple modifier une liste pendant un <code>foreach</code> sur cette liste).", "Utilise une boucle <code>for</code> avec un indice si tu dois modifier la liste.", '#listes'],
    'System.StackOverflowException': ["Une fonction s'appelle elle-même sans jamais s'arrêter (récursion infinie).", "Ajoute un cas d'arrêt (<code>if</code> … <code>return</code>) au début de la fonction.", '#fonctions'],
    'System.ArgumentException': ["Un argument donné à une méthode n'est pas valide.", "Relis les paramètres attendus par la méthode.", '#fonctions']
  };

  /* =========================================================
     Panneau « Problèmes » (liste cliquable de diagnostics)
     ========================================================= */
  function diagExplain(d, code) {
    if (!has('explainDiagnostic')) return null;
    try { return CS.explainDiagnostic(d, code) || null; } catch (e) { return null; }
  }
  function badgeOf(sev, isLint) {
    if (sev === 'error') return '<span class="csu-badge csu-b-err">Erreur</span>';
    if (sev === 'warning') return '<span class="csu-badge csu-b-warn">' + (isLint ? 'Attention' : 'Attention') + '</span>';
    return '<span class="csu-badge csu-b-info">Conseil</span>';
  }

  /* =========================================================
     PAGE TESTEUR
     ========================================================= */
  function Tester(host) {
    var self = this;
    this.seq = 0;
    this.cur = null;
    host.innerHTML = '';
    var r = this.root = mk('div', 'csu-tool csu-tester');
    r.innerHTML =
      '<div class="csu-toolbar" role="toolbar" aria-label="Actions du testeur">' +
        '<button type="button" class="csu-btn csu-run" data-act="run" title="Exécuter le programme (Ctrl+Entrée)">▶ Exécuter</button>' +
        '<button type="button" class="csu-btn csu-stop" data-act="stop" title="Arrêter le programme (Ctrl+C dans la console)" disabled>■ Arrêter</button>' +
        '<button type="button" class="csu-btn" data-act="step" title="Exécuter instruction par instruction et voir les variables">⏭ Pas à pas</button>' +
        '<button type="button" class="csu-btn" data-act="cls" title="Effacer la console">🧹 Effacer la console</button>' +
        '<span class="csu-grow"></span>' +
        '<button type="button" class="csu-btn csu-btn-alt" data-act="analyze" title="Envoyer ce code dans « Trouver mes erreurs »">🐞 Analyser ce code</button>' +
      '</div>' +
      '<div class="csu-toolbar csu-toolbar2">' +
        '<label class="csu-field">Exemples <select data-ctl="examples"><option value="">— Choisir un exemple —</option>' +
          EXAMPLES.map(function (e, i) { return '<option value="' + i + '">' + esc(e.title) + '</option>'; }).join('') +
        '</select></label>' +
        '<label class="csu-field" title="Comment les nombres à virgule sont lus et affichés">Culture <select data-ctl="culture">' +
          '<option value="fr-CH">fr-CH : on tape 3,5</option><option value="invariant">invariante : on tape 3.5</option></select></label>' +
        '<label class="csu-check"><input type="checkbox" data-ctl="autoclose"> Fermer auto. ( ) [ ] " "</label>' +
      '</div>' +
      '<div class="csu-notice" role="status" hidden></div>' +
      '<div class="csu-work">' +
        '<div class="csu-edhost"></div>' +
        '<aside class="csu-debug" aria-label="Pas à pas" hidden>' +
          '<div class="csu-dbg-head"><span class="csu-dbg-title">⏸ Pas à pas</span><span class="csu-dbg-where"></span></div>' +
          '<div class="csu-dbg-btns">' +
            '<button type="button" class="csu-btn csu-run" data-act="next" title="Exécuter l\'instruction surlignée (F10)">⤵ Suivant <kbd>F10</kbd></button>' +
            '<button type="button" class="csu-btn" data-act="cont" title="Continuer sans s\'arrêter (F5)">▶ Continuer</button>' +
            '<button type="button" class="csu-btn csu-stop" data-act="stop">■ Arrêter</button>' +
          '</div>' +
          '<div class="csu-dbg-sec"><div class="csu-dbg-h">Variables</div><div class="csu-vars"></div></div>' +
          '<div class="csu-dbg-sec"><div class="csu-dbg-h">Pile d\'appels</div><ol class="csu-stack"></ol></div>' +
        '</aside>' +
      '</div>' +
      '<div class="csu-conhost"></div>' +
      '<div class="csu-problems" hidden></div>';
    host.appendChild(r);

    this.ed = new Editor($('.csu-edhost', r), {
      storageKey: 'csu.testeur.code', label: 'Code C# à exécuter', initial: EXAMPLES[0].code, height: '380px',
      onChange: function () { self._edited(); }
    });
    this.con = new Konsole($('.csu-conhost', r), { onInterrupt: function () { self.stop(); } });
    this.notice = $('.csu-notice', r);
    this.debug = $('.csu-debug', r);
    this.work = $('.csu-work', r);
    this.problems = $('.csu-problems', r);
    this.btnRun = $('[data-act="run"]', r);
    this.btnStop = $('.csu-toolbar [data-act="stop"]', r);
    this.btnStep = $('[data-act="step"]', r);

    var cult = $('[data-ctl="culture"]', r);
    cult.value = lsGet('csu.culture') === 'invariant' ? 'invariant' : 'fr-CH';
    this.culture = cult.value;
    cult.addEventListener('change', function () { self.culture = cult.value; lsSet('csu.culture', cult.value); });
    var ac = $('[data-ctl="autoclose"]', r);
    ac.checked = lsGet('csu.autoclose') !== '0';
    this.ed.autoClose = ac.checked;
    ac.addEventListener('change', function () { self.ed.autoClose = ac.checked; lsSet('csu.autoclose', ac.checked ? '1' : '0'); });
    var exSel = $('[data-ctl="examples"]', r);
    exSel.addEventListener('change', function () {
      var ex = EXAMPLES[+exSel.value];
      exSel.value = '';
      if (!ex) return;
      self.loadCode(ex.code, 'Exemple « ' + ex.title + ' » chargé.');
      self.ed.focus();
    });

    r.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b || !r.contains(b)) return;
      var a = b.getAttribute('data-act');
      if (a === 'run') self.start(false);
      else if (a === 'step') self.start(true);
      else if (a === 'stop') self.stop();
      else if (a === 'cls') { self.con.flush(); self.con.clear(); if (!self._running()) self.con.setStatus('', ''); }
      else if (a === 'analyze') { if (G.CSAnalyzer) G.CSAnalyzer.load(self.ed.getValue(), 'fautes'); }
      else if (a === 'next') self.next();
      else if (a === 'cont') self.cont();
      else if (a === 'restore') self.restore();
      else if (a === 'close-notice') self.notice.hidden = true;
      else if (a === 'showpb') self._problems(self.lastDiags || [], 'live');
      else if (a === 'goto') self.showLine(+b.getAttribute('data-line'), b.getAttribute('data-kind') || 'focus', +b.getAttribute('data-col') || 1);
      else if (a === 'hidepb') self.problems.hidden = true;
    });
    r.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); self.start(false); }
    });
    document.addEventListener('keydown', function (e) {
      var R = self.cur;
      if (!R || R.finished || !R.stepping || !isVisible(self.root)) return;
      if (e.key === 'F10') { e.preventDefault(); self.next(); }
      else if (e.key === 'F5') { e.preventDefault(); self.cont(); }
    });

    this._check = debounce(function () { self.check(); }, 700);
    this.check();
    this.con.setStatus('Prêt', 'idle');
    this.con.sys('Clique sur « ▶ Exécuter » (ou Ctrl+Entrée dans l\'éditeur) pour lancer ton programme.', 'info');
  }

  Tester.prototype = {
    _running: function () { return !!(this.cur && !this.cur.finished); },
    _edited: function () {
      this.ed.setLine('error', null);
      this.ed.setLine('focus', null);
      this._check();
    },
    // vérification en direct (soulignés rouges + compteur sous l'éditeur)
    check: function () {
      var right = this.ed.right;
      if (!has('analyze')) { right.innerHTML = ''; return; }
      var code = this.ed.getValue();
      if (!code.trim()) { right.innerHTML = ''; this.ed.setDiagnostics([]); this.lastDiags = []; return; }
      var a;
      try { a = CS.analyze(code); } catch (e) { right.innerHTML = '<span class="csu-ed-na" title="' + esc(errText(e)) + '">vérification indisponible</span>'; return; }
      var ds = ((a && a.diagnostics) || []).filter(function (d) { return d.severity === 'error' || d.severity === 'warning'; });
      this.lastDiags = ds;
      this.ed.setDiagnostics(ds);
      var ne = ds.filter(function (d) { return d.severity === 'error'; }).length, nw = ds.length - ne;
      right.innerHTML = ds.length
        ? '<button type="button" class="csu-ed-sum' + (ne ? '' : ' w') + '" data-act="showpb" title="Afficher la liste">' +
          (ne ? '✖ ' + plural(ne, 'erreur', 'erreurs') : '') + (ne && nw ? ' · ' : '') + (nw ? '⚠ ' + plural(nw, 'avertissement', 'avertissements') : '') + '</button>'
        : '<span class="csu-ed-ok">✔ Aucune erreur</span>';
    },
    setNotice: function (html, withRestore) {
      this.notice.innerHTML = '<span>' + html + '</span>' +
        (withRestore ? ' <button type="button" class="csu-link" data-act="restore">↩ Remettre mon code précédent</button>' : '') +
        '<button type="button" class="csu-x" data-act="close-notice" aria-label="Fermer">×</button>';
      this.notice.hidden = false;
    },
    loadCode: function (code, msg) {
      code = String(code == null ? '' : code).replace(/\r\n?/g, '\n');
      var old = this.ed.getValue();
      if (old === code) { if (msg) this.setNotice(esc(msg)); return; }
      var keep = old.trim() && !isExample(old);
      if (this._running()) this.stop();
      this.ed.setValue(code, true);
      this.ed.clearLines();
      this.problems.hidden = true;
      if (keep) { this.prevCode = old; lsSet('csu.testeur.prev', old); }
      if (msg || keep) this.setNotice(esc(msg || 'Code chargé.') + (keep ? ' Ton code précédent a été mis de côté.' : ''), keep);
      this.check();
    },
    restore: function () {
      var p = this.prevCode || lsGet('csu.testeur.prev');
      if (p == null) return;
      this.prevCode = this.ed.getValue();
      this.ed.setValue(p, true);
      this.notice.hidden = true;
      this.check();
      this.ed.focus();
    },
    showLine: function (line, kind, col) {
      if (!line) return;
      this.ed.setLine(kind || 'focus', line, line);
      this.ed.goTo(line, col || 1, true);
    },
    _ui: function () {
      var run = this._running(), R = this.cur;
      this.btnStop.disabled = !run;
      this.btnRun.innerHTML = run ? '↻ Relancer' : '▶ Exécuter';
      this.root.classList.toggle('csu-is-running', run);
      var stepping = !!(run && R.step);
      this.debug.hidden = !stepping;
      this.work.classList.toggle('csu-stepping', stepping);
      this.ed.setReadOnly(stepping);
    },
    start: function (stepMode) {
      var self = this;
      if (this.cur && !this.cur.finished) this._abort(this.cur);
      this.con.reset();
      this.problems.hidden = true;
      this.ed.clearLines();
      if (!has('run')) {
        this.con.setStatus('Indisponible', 'err');
        this.con.sys('⚙ Le moteur d\'exécution C# est en cours de construction : le testeur n\'est pas encore disponible.', 'warn');
        return;
      }
      var code = this.ed.getValue();
      if (!code.trim()) { this.con.sys('Écris d\'abord du code dans l\'éditeur 🙂', 'info'); return; }
      var R = this.cur = { id: ++this.seq, code: code, step: !!stepMode, stepping: !!stepMode, resolveStep: null, t0: Date.now(), prevVars: null, nStep: 0, finished: false };
      this.con.baseStatus = stepMode ? ['⏭ Pas à pas', 'pause'] : ['● En cours d\'exécution…', 'run'];
      this.con.setStatus(this.con.baseStatus[0], this.con.baseStatus[1]);
      this.con.setTitle('Program.cs');
      $('.csu-vars', this.debug).innerHTML = '<p class="csu-muted">Démarrage…</p>';
      $('.csu-stack', this.debug).innerHTML = '';
      $('.csu-dbg-where', this.debug).textContent = '';
      this._ui();
      var live = function () { return self.cur === R && !R.finished; };
      var io = {
        write: function (t, fg, bg) { if (live()) self.con.write(t, fg, bg); },
        clear: function (bg) { if (live()) self.con.clear(bg); },
        readLine: function () { return live() ? self.con.readLine() : Promise.resolve(null); },
        readKey: function (i) { return live() ? self.con.readKey(i) : Promise.resolve({ keyChar: '', key: 'Escape' }); },
        beep: function () { if (live()) self.con.beep(); },
        setTitle: function (t) { if (live()) self.con.setTitle(t); }
      };
      var opts = { culture: this.culture, sleepScale: 1 };
      if (stepMode) opts.onStep = function (info) { return self._onStep(R, info); };
      try { R.handle = CS.run(code, io, opts); } catch (e) { this._internal(R, e); return; }
      if (!R.handle || !R.handle.done) { this._internal(R, new Error('CS.run n\'a pas renvoyé de résultat')); return; }
      Promise.resolve(R.handle.done).then(function (res) { self._finish(R, res); }, function (err) { self._internal(R, err); });
      if (stepMode) { var nb = $('[data-act="next"]', this.debug); setTimeout(function () { if (live()) focusNoScroll(nb); }, 30); }
    },
    _onStep: function (R, info) {
      if (this.cur !== R || R.finished || !R.stepping) return;
      info = info || {};
      R.nStep++;
      this.con.flush();
      var line = info.line | 0;
      if (line) { this.ed.setLine('step', line, line); this.ed.reveal(line, false); }
      this._renderDebug(R, info);
      this.con.baseStatus = ['⏸ Pause ligne ' + line + ' — Suivant : F10', 'pause'];
      if (!this.con._wait) this.con.setStatus(this.con.baseStatus[0], 'pause');
      return new Promise(function (res) { R.resolveStep = res; });
    },
    _renderDebug: function (R, info) {
      var d = this.debug, vars = info.vars || [], prev = R.prevVars, now = {}, rows = '', lastScope = null;
      $('.csu-dbg-where', d).textContent = 'ligne ' + (info.line || '?') + ' · étape ' + R.nStep;
      vars.forEach(function (v) {
        var scope = v.scope || 'Programme', key = scope + '|' + v.name, val = v.value == null ? 'null' : String(v.value);
        now[key] = val;
        if (scope !== lastScope) { rows += '<tr class="csu-scope"><th colspan="3">' + esc(scope) + '</th></tr>'; lastScope = scope; }
        var chg = prev && prev[key] !== val;
        rows += '<tr' + (chg ? ' class="csu-chg" title="Valeur modifiée à cette étape"' : '') + '><td class="csu-v-name">' + esc(v.name) +
          '</td><td class="csu-v-type">' + esc(v.type || '') + '</td><td class="csu-v-val" title="' + esc(val) + '">' + esc(val) + '</td></tr>';
      });
      R.prevVars = now;
      $('.csu-vars', d).innerHTML = rows
        ? '<table class="csu-table"><thead><tr><th>Nom</th><th>Type</th><th>Valeur</th></tr></thead><tbody>' + rows + '</tbody></table>'
        : '<p class="csu-muted">Aucune variable pour l\'instant.</p>';
      var st = (info.callStack || []).slice().reverse();
      $('.csu-stack', d).innerHTML = st.length
        ? st.map(function (f, i) { return '<li' + (i === 0 ? ' class="csu-top"' : '') + '>' + esc(f) + (i === 0 ? ' <small>(ici)</small>' : '') + '</li>'; }).join('')
        : '<li>Programme</li>';
    },
    next: function () {
      var R = this.cur;
      if (!R || R.finished || !R.resolveStep) return;
      var f = R.resolveStep; R.resolveStep = null;
      this.con.baseStatus = ['● En cours…', 'run'];
      if (!this.con._wait) this.con.setStatus('● En cours…', 'run');
      f();
    },
    cont: function () {
      var R = this.cur;
      if (!R || R.finished) return;
      R.stepping = false;
      this.ed.setLine('step', null);
      $('.csu-dbg-where', this.debug).textContent = 'exécution continue…';
      this.con.baseStatus = ['● En cours d\'exécution…', 'run'];
      this.next();
      if (!R.resolveStep) this.con.setStatus('● En cours d\'exécution…', 'run');
    },
    _abort: function (R) {
      R.finished = true;
      try { if (R.handle) R.handle.stop(); } catch (e) { }
      this.con.cancelInput();
      if (R.resolveStep) { var f = R.resolveStep; R.resolveStep = null; f(); }
    },
    stop: function () {
      var self = this, R = this.cur;
      if (!R || R.finished) return;
      R.stopping = true;
      try { if (R.handle) R.handle.stop(); } catch (e) { }
      this.con.cancelInput();
      if (R.resolveStep) { var f = R.resolveStep; R.resolveStep = null; f(); }
      this.con.setStatus('■ Arrêt…', 'stop');
      setTimeout(function () {
        if (!R.finished) self._finish(R, { status: 'stopped', diagnostics: [], exception: null, steps: 0, durationMs: Date.now() - R.t0 });
      }, 1500);
    },
    _finish: function (R, res) {
      if (R.finished) return;
      R.finished = true;
      if (this.cur !== R) return;
      var self = this, con = this.con;
      res = res || {};
      con.flush();
      con.cancelInput();
      con.baseStatus = null;
      this.ed.setLine('step', null);
      this._ui();
      var dur = res.durationMs != null ? res.durationMs : Date.now() - R.t0;
      var st = res.status;
      if (st === 'compile-error') {
        var ds = (res.diagnostics || []).filter(function (d) { return d.severity === 'error' || d.severity === 'warning'; });
        var ne = ds.filter(function (d) { return d.severity === 'error'; }).length;
        con.sys('✖ La compilation a échoué : ' + plural(ne, 'erreur', 'erreurs') + '. Le programme n\'a pas été lancé.', 'err');
        con.sys('Corrige les erreurs listées sous la console (clique sur une erreur pour voir la ligne).', 'info');
        con.setStatus('✖ Erreurs de compilation', 'err');
        this.ed.setDiagnostics(ds);
        this.lastDiags = ds;
        this._problems(ds, 'compile');
        var first = ds.filter(function (d) { return d.severity === 'error'; }).sort(byPos)[0];
        if (first) { this.ed.setLine('error', first.line, first.line); this.ed.reveal(first.line, false); }
      } else if (st === 'exception') {
        this._exception(R, res.exception || {});
        con.setStatus('✖ Exception', 'err');
      } else if (st === 'stopped') {
        con.sys('■ Programme arrêté.', 'warn');
        con.setStatus('■ Arrêté', 'stop');
      } else {
        var exit = st === 'exit' ? (res.exitCode != null ? res.exitCode : 0) : 0;
        con.sys('Le programme s\'est terminé (code ' + exit + '). Durée : ' + fmtMs(dur) +
          (res.steps ? ' · ' + fmtInt(res.steps) + ' instruction' + (res.steps > 1 ? 's' : '') : '') + '.', 'ok');
        con.setStatus('✔ Terminé', 'ok');
      }
      if (document.activeElement === document.body && R.step) self.btnRun.focus();
    },
    _internal: function (R, err) {
      if (this.cur === R && !R.finished) {
        R.finished = true;
        this.con.flush();
        this.con.cancelInput();
        this.con.baseStatus = null;
        this.ed.setLine('step', null);
        this._ui();
        this.con.sys('⚠ Erreur interne du testeur (ce n\'est pas forcément ta faute) : ' + errText(err), 'warn');
        this.con.sys('Le testeur du site ne gère peut-être pas encore cette partie du C#. Essaie dans Visual Studio.', 'info');
        this.con.setStatus('⚠ Erreur du testeur', 'err');
      }
      if (G.console && G.console.error) G.console.error(err);
    },
    _exception: function (R, ex) {
      var self = this, con = this.con, type = ex.type || 'System.Exception';
      con.sys('Unhandled exception. ' + type + ': ' + (ex.message || ''), 'exc');
      if (ex.line) {
        var d = con.sys('   at ' + (ex.functionName ? ex.functionName + '()' : 'Program.<Main>$') + ' in Program.cs:', 'exc2');
        var b = mk('button', 'csu-con-link');
        b.type = 'button';
        b.textContent = 'ligne ' + ex.line;
        b.title = 'Voir la ligne dans l\'éditeur';
        b.addEventListener('click', function () { self.showLine(ex.line, 'error', ex.col); });
        d.appendChild(b);
        this.ed.setLine('error', ex.line, ex.line);
        this.ed.reveal(ex.line, false);
      }
      var help = EXC_HELP[type];
      var short = type.replace(/^System\./, '');
      var h = '<div class="csu-pb-head csu-pb-exc"><span>💥 Le programme a planté : <strong>' + esc(short) + '</strong>' +
        (ex.line ? ' à la <button type="button" class="csu-link" data-act="goto" data-kind="error" data-line="' + (ex.line | 0) + '" data-col="' + (ex.col | 0) + '">ligne ' + (ex.line | 0) + '</button>' : '') +
        (ex.functionName ? ' (dans <code>' + esc(ex.functionName) + '</code>)' : '') + '</span>' +
        '<button type="button" class="csu-x" data-act="hidepb" aria-label="Fermer">×</button></div>' +
        '<div class="csu-pb-body">' +
        (help ? '<p>' + help[0] + '</p><p><strong>Comment corriger :</strong> ' + help[1] + ' <a href="' + help[2] + '">Revoir la théorie →</a></p>'
          : '<p>Une erreur s\'est produite pendant l\'exécution : le programme s\'est arrêté à cet endroit.</p>') +
        (/OutOfRange/.test(type) && G.CSRepair ? '<p><button type="button" class="csu-btn csu-repair">🩺 Me montrer l\'erreur et la correction</button> <span class="csu-muted">(avec l\'index et la taille au moment du plantage)</span></p>' : '') +
        '<p class="csu-muted">Message .NET (en anglais, comme dans la vraie console) : <em>' + esc(ex.message || '') + '</em></p></div>';
      this.problems.innerHTML = h;
      this.problems.hidden = false;
      var rb = this.problems.querySelector('.csu-repair'), me = this;
      if (rb) rb.addEventListener('click', function () { G.CSRepair.load(me.ed.getValue()); });
    },
    _problems: function (diags, mode) {
      var code = this.ed.getValue(), list = (diags || []).slice().sort(function (a, b) { return sevRank(a.severity) - sevRank(b.severity) || byPos(a, b); });
      if (!list.length) { this.problems.hidden = true; return; }
      var ne = list.filter(function (d) { return d.severity === 'error'; }).length, nw = list.length - ne;
      var title = mode === 'compile'
        ? '✖ ' + plural(ne, 'erreur de compilation', 'erreurs de compilation') + ' — le programme n\'a pas été lancé'
        : (ne ? plural(ne, 'erreur', 'erreurs') : '') + (ne && nw ? ', ' : '') + (nw ? plural(nw, 'avertissement', 'avertissements') : '');
      var h = '<div class="csu-pb-head"><span>' + esc(title) + '</span>' +
        '<button type="button" class="csu-link" data-act="analyze">Explications détaillées →</button>' +
        '<button type="button" class="csu-x" data-act="hidepb" aria-label="Fermer">×</button></div><ul class="csu-pb-list">';
      list.slice(0, 50).forEach(function (d) {
        var ex = diagExplain(d, code);
        h += '<li class="csu-pb-item csu-sev-' + esc(d.severity) + '">' +
          '<button type="button" class="csu-pb-go" data-act="goto" data-kind="' + (d.severity === 'error' ? 'error' : 'focus') + '" data-line="' + (d.line | 0) + '" data-col="' + (d.col | 0) + '">' +
          badgeOf(d.severity) + '<span class="csu-pb-ln">Ligne ' + (d.line | 0) + '</span>' +
          (d.code ? '<span class="csu-code-tag">' + esc(d.code) + '</span>' : '') +
          '<span class="csu-pb-msg">' + esc(d.message || '') + '</span></button>' +
          (ex && (ex.titre || ex.explication) ? '<div class="csu-pb-expl">' + (ex.titre ? '<strong>' + esc(ex.titre) + '.</strong> ' : '') + (ex.explication || '') +
            (ex.correction ? '<div class="csu-pb-fix">👉 ' + ex.correction + '</div>' : '') + '</div>' : '') +
          '</li>';
      });
      h += '</ul>';
      this.problems.innerHTML = h;
      this.problems.hidden = false;
    }
  };

  /* =========================================================
     PAGE ANALYSEUR
     ========================================================= */
  var ANALYZER_SAMPLE = [
    '// Colle ton code ici, puis choisis « Comprendre mon code » ou « Trouver les fautes ».',
    'Console.Write("Entre un nombre : ");',
    'string saisie = Console.ReadLine();',
    'int nombre = int.Parse(saisie);',
    'if (nombre % 2 == 0)',
    '{',
    '    Console.WriteLine($"{nombre} est pair");',
    '}',
    'else',
    '{',
    '    Console.WriteLine($"{nombre} est impair");',
    '}'
  ].join('\n') + '\n';

  function Analyzer(host) {
    var self = this;
    this.mode = null;
    host.innerHTML = '';
    var r = this.root = mk('div', 'csu-tool csu-analyzer');
    r.innerHTML =
      '<div class="csu-modes" role="group" aria-label="Que veux-tu faire ?">' +
        '<button type="button" class="csu-mode" data-mode="comprendre" aria-pressed="false"><span class="csu-mode-ico" aria-hidden="true">🔍</span>' +
          '<span><b>Comprendre mon code</b><small>Ce que fait le programme, ligne par ligne, ses variables et ses fonctions</small></span></button>' +
        '<button type="button" class="csu-mode" data-mode="fautes" aria-pressed="false"><span class="csu-mode-ico" aria-hidden="true">🐞</span>' +
          '<span><b>Trouver les fautes</b><small>Erreurs de compilation et pièges de logique, avec la correction</small></span></button>' +
      '</div>' +
      '<div class="csu-edhost"></div>' +
      '<div class="csu-toolbar csu-an-actions">' +
        '<button type="button" class="csu-btn csu-run" data-act="test" title="Ouvrir ce code dans le testeur">▶ Tester ce code</button>' +
        '<button type="button" class="csu-btn" data-act="from-tester" title="Copier ici le code du testeur">📥 Reprendre le code du testeur</button>' +
        '<button type="button" class="csu-btn" data-act="clear" title="Vider l\'éditeur (Ctrl+Z pour annuler)">🗑 Vider</button>' +
        '<span class="csu-grow"></span><span class="csu-muted csu-hint">Ctrl+Entrée : relancer l\'analyse</span>' +
      '</div>' +
      '<div class="csu-stale" hidden>Le code a changé depuis l\'explication. <button type="button" class="csu-btn" data-mode="comprendre">↻ Mettre à jour l\'explication</button></div>' +
      '<div class="csu-an-res" aria-live="polite"></div>';
    host.appendChild(r);
    this.ed = new Editor($('.csu-edhost', r), {
      storageKey: 'csu.analyseur.code', label: 'Code C# à analyser', initial: ANALYZER_SAMPLE, height: '320px',
      onChange: function () { self._edited(); }
    });
    this.ed.autoClose = lsGet('csu.autoclose') !== '0';
    this.res = $('.csu-an-res', r);
    this.stale = $('.csu-stale', r);
    this._auto = debounce(function () { if (self.mode === 'fautes') self.analyze('fautes', true); }, 800);

    r.addEventListener('click', function (e) {
      var t = e.target;
      var m = t.closest('[data-mode]');
      if (m && r.contains(m)) { self.analyze(m.getAttribute('data-mode')); return; }
      var b = t.closest('[data-act]');
      if (b && r.contains(b)) {
        var a = b.getAttribute('data-act');
        if (a === 'test') { if (G.CSTester) G.CSTester.load(self.ed.getValue()); }
        else if (a === 'from-tester') {
          var tc = lsGet('csu.testeur.code');
          if (G.CSTester && G.CSTester._instance) tc = G.CSTester._instance.ed.getValue();
          if (tc != null) { self.ed.setValue(tc, true); self.ed.focus(); if (self.mode) self.analyze(self.mode); }
        }
        else if (a === 'clear') { self.ed.setValue('', true); self.ed.clearLines(); self.ed.setDiagnostics([]); self.res.innerHTML = ''; self.ed.focus(); }
        else if (a === 'goto') self.goto(+b.getAttribute('data-line'), +b.getAttribute('data-end'));
        return;
      }
      if (t.closest('a')) return;
      var st = t.closest('.csu-step');
      if (st) { self.selectStep(st); return; }
      var card = t.closest('.csu-card');
      if (card && !window.getSelection().toString()) self.goto(+card.getAttribute('data-line'), +card.getAttribute('data-end'));
    });
    r.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); self.analyze(self.mode || 'fautes'); return; }
      var st = e.target.closest && e.target.closest('.csu-step');
      if (st && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); self.selectStep(st); }
    });
  }

  Analyzer.prototype = {
    _edited: function () {
      this.ed.setLine('focus', null);
      if (this.mode === 'fautes') this._auto();
      else if (this.mode === 'comprendre') this.stale.hidden = false;
    },
    goto: function (line, end) {
      if (!line) return;
      this.ed.setLine('focus', line, end || line);
      this.ed.goTo(line, 1, false);
    },
    selectStep: function (st) {
      var l = +st.getAttribute('data-l'), e = +st.getAttribute('data-e') || l;
      Array.prototype.forEach.call(this.res.querySelectorAll('.csu-step.on, .csu-ann-row.on'), function (x) { x.classList.remove('on'); });
      st.classList.add('on');
      Array.prototype.forEach.call(this.res.querySelectorAll('.csu-ann-row'), function (row) {
        var n = +row.getAttribute('data-line');
        if (n >= l && n <= e) row.classList.add('on');
      });
      this.ed.setLine('focus', l, e);
      this.ed.reveal(l, false);
    },
    load: function (code, mode) {
      this.ed.setValue(code, false);
      this.ed.clearLines();
      this.analyze(mode === 'comprendre' ? 'comprendre' : 'fautes');
    },
    analyze: function (mode, quiet) {
      var self = this;
      this.mode = mode;
      Array.prototype.forEach.call(this.root.querySelectorAll('.csu-mode'), function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-mode') === mode ? 'true' : 'false');
      });
      this.stale.hidden = true;
      var code = this.ed.getValue();
      if (!quiet) this.ed.setLine('focus', null);
      if (!code.trim()) { this.ed.setDiagnostics([]); this.res.innerHTML = '<div class="csu-block">✍️ Écris ou colle d\'abord du code dans l\'éditeur ci-dessus.</div>'; return; }
      if (!has('analyze')) {
        this.res.innerHTML = '<div class="csu-block csu-block-warn">⚙ Le moteur d\'analyse C# est en cours de construction : cette page n\'est pas encore disponible.</div>';
        return;
      }
      var a;
      try { a = CS.analyze(code) || {}; } catch (e) {
        this.res.innerHTML = '<div class="csu-block csu-block-warn">⚠ Erreur interne de l\'analyseur : ' + esc(errText(e)) + '</div>';
        if (G.console) G.console.error(e);
        return;
      }
      var diags = (a.diagnostics || []).filter(function (d) { return d && d.severity; });
      if (mode === 'fautes') this.renderFautes(code, a, diags);
      else this.renderComprendre(code, a, diags);
      if (!quiet) {
        var top = this.res.getBoundingClientRect().top;
        if (top > (window.innerHeight || 800) - 100) setTimeout(function () { self.res.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);
      }
    },
    /* ---------- Mode « Trouver les fautes » ---------- */
    renderFautes: function (code, a, diags) {
      var lint = [], lintNote = '';
      if (!has('lint')) lintNote = 'Le détecteur de pièges est en cours de construction : seules les erreurs du compilateur sont affichées.';
      else if (!a.ast) lintNote = 'Les pièges de logique seront recherchés quand les erreurs de syntaxe seront corrigées.';
      else {
        try { lint = (CS.lint(a.ast, code, diags) || []).filter(function (x) { return x && x.severity; }); }
        catch (e) { lintNote = 'Le détecteur de pièges a rencontré un problème : ' + errText(e); }
      }
      var E = diags.filter(function (d) { return d.severity === 'error'; }).sort(byPos);
      var W = diags.filter(function (d) { return d.severity === 'warning'; }).sort(byPos);
      var P = lint.filter(function (d) { return d.severity !== 'info'; }).sort(byPos);
      var C = diags.filter(function (d) { return d.severity === 'info'; }).concat(lint.filter(function (d) { return d.severity === 'info'; })).sort(byPos);
      this.ed.setDiagnostics(E.concat(W, P, C));
      var total = E.length + W.length + P.length + C.length, h = '';
      if (!total) {
        h += '<div class="csu-sum csu-sum-ok"><span class="csu-sum-ico">✅</span><div><b>Aucune erreur trouvée !</b>' +
          '<p>Le compilateur' + (has('lint') ? ' et le détecteur de pièges n\'ont' : ' n\'a') + ' rien trouvé. Teste quand même ton programme pour vérifier qu\'il fait bien ce que tu veux.</p></div></div>';
      } else {
        var parts = [];
        if (E.length) parts.push(plural(E.length, 'erreur', 'erreurs'));
        if (W.length) parts.push(plural(W.length, 'avertissement', 'avertissements'));
        if (P.length) parts.push(plural(P.length, 'piège', 'pièges'));
        if (C.length) parts.push(plural(C.length, 'conseil', 'conseils'));
        var txt = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' et ' + parts[parts.length - 1] : parts[0];
        h += '<div class="csu-sum ' + (E.length ? 'csu-sum-err' : 'csu-sum-warn') + '"><span class="csu-sum-ico">' + (E.length ? '🛑' : '✅') + '</span><div><b>' + esc(txt) + '</b><p>' +
          (E.length ? 'Le programme ne peut pas être lancé tant qu\'il reste des erreurs. Commence par la <strong>première</strong> : une erreur en provoque souvent d\'autres.'
            : 'Ton code compile ✔. Les remarques ci-dessous peuvent quand même cacher des bugs ou coûter des points au test.') + '</p></div></div>';
      }
      if (lintNote) h += '<p class="csu-note">ℹ️ ' + esc(lintNote) + '</p>';
      if (!has('explainDiagnostic') && (E.length || W.length)) h += '<p class="csu-note">ℹ️ Les explications détaillées des erreurs du compilateur arrivent bientôt (module en cours de construction).</p>';
      var lines = code.split('\n'), self = this;
      [[E, 'error'], [W, 'warning'], [P, 'piege'], [C, 'conseil']].forEach(function (g) {
        g[0].slice(0, 80).forEach(function (d) { h += self._card(d, g[1], code, lines); });
      });
      h += '<div class="csu-toolbar csu-an-bottom"><button type="button" class="csu-btn csu-run" data-act="test">▶ Tester ce code</button></div>';
      this.res.innerHTML = h;
    },
    _card: function (d, kind, code, lines) {
      var n = normDiag(d), ex = null;
      if (!d.explication) ex = diagExplain(d, code);
      var expl = d.explication || (ex && ex.explication) || '';
      var corr = d.correction || (ex && ex.correction) || '';
      var exm = d.exemple || (ex && ex.exemple) || null;
      var titre = ex && ex.titre;
      var badge = kind === 'error' ? '<span class="csu-badge csu-b-err">Erreur</span>'
        : kind === 'conseil' ? '<span class="csu-badge csu-b-info">Conseil</span>'
          : '<span class="csu-badge csu-b-warn">Attention</span>';
      // ligne fautive avec soulignement
      var raw = lines[n.line - 1], src = '';
      if (raw != null) {
        var t = expandTabs(raw), va = vcol(raw, n.col), vb = n.endLine === n.line ? vcol(raw, n.endCol) : t.length;
        if (vb <= va) vb = va + 1;
        var ind = /^\s*/.exec(t)[0].length, cut = Math.min(ind, va);
        t = t.slice(cut); va -= cut; vb -= cut;
        var mid = t.slice(va, vb);
        src = '<div class="csu-src"><span class="csu-src-ln">' + n.line + '</span><span class="csu-src-txt">' + esc(t.slice(0, va)) +
          '<span class="csu-src-mark">' + (mid ? esc(mid) : '&nbsp;') + '</span>' + esc(t.slice(vb)) + '</span>\n' +
          '<span class="csu-src-ln"> </span><span class="csu-src-caret">' + rep(' ', va) + '^' + rep('~', Math.max(0, Math.min(vb, t.length + 1) - va - 1)) + '</span></div>';
      }
      var exHtml = '';
      if (exm && (exm.faux || exm.juste)) {
        exHtml = '<div class="csu-ex">' +
          (exm.faux ? '<div><div class="csu-ex-h csu-ex-bad">✗ Faux</div><pre class="bad"><code class="cs">' + hl(String(exm.faux)) + '</code></pre></div>' : '') +
          (exm.juste ? '<div><div class="csu-ex-h csu-ex-good">✓ Juste</div><pre class="good"><code class="cs">' + hl(String(exm.juste)) + '</code></pre></div>' : '') + '</div>';
      }
      return '<article class="csu-card csu-k-' + kind + '" data-line="' + n.line + '" data-end="' + n.endLine + '">' +
        '<div class="csu-card-head">' + badge +
        '<button type="button" class="csu-link csu-card-line" data-act="goto" data-line="' + n.line + '" data-end="' + n.endLine + '" title="Surligner dans l\'éditeur">Ligne ' + n.line + '</button>' +
        (d.code ? '<span class="csu-code-tag">' + esc(d.code) + '</span>' : '') +
        (kind === 'piege' ? '<span class="csu-kind">piège</span>' : kind === 'warning' ? '<span class="csu-kind">avertissement du compilateur</span>' : '') +
        '</div>' +
        '<div class="csu-card-msg">' + esc(d.message || '') + '</div>' + src +
        (titre ? '<div class="csu-card-title">' + esc(titre) + '</div>' : '') +
        (expl ? '<div class="csu-card-expl">' + expl + '</div>' : '') +
        (corr ? '<div class="csu-card-fix"><strong>Comment corriger :</strong> ' + corr + '</div>' : '') +
        exHtml + '</article>';
    },
    /* ---------- Mode « Comprendre mon code » ---------- */
    renderComprendre: function (code, a, diags) {
      var E = diags.filter(function (d) { return d.severity === 'error'; });
      this.ed.setDiagnostics(E);
      if (!a.ast) {
        this.res.innerHTML = '<div class="csu-block csu-block-err"><h3>⛔ Corrige d\'abord les erreurs</h3>' +
          '<p>Ton code contient ' + plural(E.length || 1, 'erreur', 'erreurs') + ' de syntaxe : l\'analyseur n\'arrive pas à le lire, donc il ne peut pas encore l\'expliquer.</p>' +
          '<button type="button" class="csu-btn csu-btn-alt" data-mode="fautes">🐞 Trouver les fautes</button></div>';
        return;
      }
      var h = '';
      if (E.length) {
        h += '<div class="csu-block csu-block-warn">⚠ Ton code contient ' + plural(E.length, 'erreur', 'erreurs') +
          ' de compilation : l\'explication peut être incomplète. <button type="button" class="csu-btn" data-mode="fautes">🐞 Voir les fautes</button></div>';
      }
      if (!has('explain')) {
        this.res.innerHTML = h + '<div class="csu-block">⚙ Le module d\'explication est en cours de construction. En attendant, utilise « 🐞 Trouver les fautes ».</div>';
        return;
      }
      var x;
      try { x = CS.explain(a.ast, code) || {}; } catch (e) {
        this.res.innerHTML = h + '<div class="csu-block csu-block-warn">⚠ Le module d\'explication a rencontré un problème : ' + esc(errText(e)) + '</div>';
        if (G.console) G.console.error(e);
        return;
      }
      if (x.resume) h += '<div class="csu-resume"><div class="csu-sec-h">📝 En résumé</div><div>' + x.resume + '</div></div>';
      // explication ligne par ligne, alignée sur le code
      var etapes = (x.etapes || []).filter(function (s) { return s && s.line; }), byLine = {}, lines = splitHtmlLines(hl(code));
      var nLines = lines.length;
      while (nLines > 1 && !lines[nLines - 1].replace(/<[^>]*>/g, '').trim()) nLines--;
      etapes.forEach(function (s) {
        var l = Math.min(Math.max(1, s.line | 0), nLines);
        (byLine[l] = byLine[l] || []).push(s);
      });
      if (etapes.length) {
        h += '<div class="csu-sec-h">👣 Ligne par ligne <small>(clique sur une explication pour surligner les lignes concernées)</small></div><div class="csu-ann">';
        for (var i = 1; i <= nLines; i++) {
          var st = byLine[i];
          h += '<div class="csu-ann-row' + (st ? ' has' : '') + '" data-line="' + i + '"><span class="csu-ann-ln">' + i + '</span>' +
            '<div class="csu-ann-code">' + (lines[i - 1] || '') + '</div><div class="csu-ann-notes">';
          if (st) st.forEach(function (s) {
            var e = Math.max(s.line | 0, s.endLine | 0);
            h += '<div class="csu-step" tabindex="0" role="button" data-l="' + (s.line | 0) + '" data-e="' + e + '" style="--d:' + Math.min(6, s.depth | 0) + '">' +
              (e > s.line ? '<span class="csu-step-range">lignes ' + s.line + '–' + e + '</span>' : '') + (s.html || '') + '</div>';
          });
          h += '</div></div>';
        }
        h += '</div>';
      }
      var vars = x.variables || [];
      if (vars.length) {
        h += '<div class="csu-sec-h">📦 Variables <small>(' + vars.length + ')</small></div><div class="csu-tablewrap"><table class="csu-table"><thead><tr><th>Nom</th><th>Type</th><th>Rôle</th><th>Ligne</th></tr></thead><tbody>' +
          vars.map(function (v) {
            return '<tr><td class="csu-v-name">' + esc(v.name) + '</td><td class="csu-v-type">' + esc(v.type || '') + '</td><td>' + esc(v.role || '') + '</td>' +
              '<td>' + (v.line ? '<button type="button" class="csu-link" data-act="goto" data-line="' + (v.line | 0) + '">' + (v.line | 0) + '</button>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>';
      }
      var fns = x.fonctions || [];
      if (fns.length) {
        h += '<div class="csu-sec-h">🧰 Fonctions <small>(' + fns.length + ')</small></div><div class="csu-fns">' +
          fns.map(function (f) {
            return '<div class="csu-fn"><div class="csu-fn-sig"><code class="cs">' + hl(String(f.signature || f.name || '')) + '</code>' +
              (f.line ? ' <button type="button" class="csu-link" data-act="goto" data-line="' + (f.line | 0) + '">ligne ' + (f.line | 0) + '</button>' : '') + '</div>' +
              (f.description ? '<div class="csu-fn-desc">' + f.description + '</div>' : '') + '</div>';
          }).join('') + '</div>';
      }
      var notions = (x.notions || []).filter(function (n) { return n && n.titre; });
      if (notions.length) {
        h += '<div class="csu-sec-h">📖 Notions utilisées <small>(clique pour revoir la théorie)</small></div><div class="chips">' +
          notions.map(function (n) {
            var href = safeHref(n.lien);
            return href ? '<a class="chip" href="' + href + '">' + esc(n.titre) + '</a>' : '<span class="chip">' + esc(n.titre) + '</span>';
          }).join('') + '</div>';
      }
      if (!h) h = '<div class="csu-block">Rien à expliquer pour l\'instant.</div>';
      h += '<div class="csu-toolbar csu-an-bottom"><button type="button" class="csu-btn csu-run" data-act="test">▶ Tester ce code</button></div>';
      this.res.innerHTML = h;
    }
  };

  /* =========================================================
     Démarrage + API globale
     ========================================================= */
  var tester = null, analyzer = null;
  function fatal(host, what, e) {
    host.innerHTML = '<div class="csu-block csu-block-err">⚠ ' + esc(what) + ' n\'a pas pu démarrer : ' + esc(errText(e)) + '</div>';
    if (G.console && G.console.error) G.console.error(e);
  }
  var th = document.querySelector('.csu-host[data-csu="testeur"]');
  var ah = document.querySelector('.csu-host[data-csu="analyseur"]');
  if (th) { try { tester = new Tester(th); } catch (e) { fatal(th, 'Le testeur', e); } }
  if (ah) { try { analyzer = new Analyzer(ah); } catch (e) { fatal(ah, 'L\'analyseur', e); } }

  function goPage(id) {
    if (decodeURIComponent(location.hash.slice(1)) !== id) location.hash = id;
  }
  G.CSTester = {
    load: function (code, autoRun) {
      goPage('testeur');
      if (!tester) return;
      tester.loadCode(code, 'Code chargé dans le testeur.');
      setTimeout(function () {
        var sec = tester.root.closest('section') || tester.root;
        sec.scrollIntoView({ block: 'start' });
        tester.ed.focus();
        tester.ed.goTo(1, 1, false);
        if (autoRun) tester.start(false);
      }, 80);
    },
    run: function () { if (tester) tester.start(false); },
    _instance: tester
  };
  G.CSAnalyzer = {
    load: function (code, mode) {
      goPage('analyseur');
      if (!analyzer) return;
      setTimeout(function () {
        var sec = analyzer.root.closest('section') || analyzer.root;
        sec.scrollIntoView({ block: 'start' });
        analyzer.load(code, mode);
        analyzer.ed.focus();
      }, 80);
    },
    _instance: analyzer
  };
  // Composants réutilisables (tests, autres pages)
  CS.ui = { Editor: Editor, Konsole: Konsole, examples: EXAMPLES };
})();
