(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* =========================================================
     Thème clair / sombre
     ========================================================= */
  function getStored(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function setStored(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  var theme = getStored('theme') ||
    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
  $('#themeBtn').addEventListener('click', function () {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    setStored('theme', theme);
  });

  /* =========================================================
     Coloration syntaxique C#
     ========================================================= */
  var KW = 'int double string char bool float decimal long short byte uint ulong object void var const new true false null out ref in is as using namespace class static public private sizeof typeof params'.split(' ');
  var CTL = 'if else switch case default break continue while do for foreach return goto throw try catch finally when'.split(' ');
  var TYPES = 'Console Math Random Thread List Convert ConsoleColor ConsoleKey ConsoleKeyInfo Environment String Array DateTime Char Int32 Double Boolean TimeSpan Dictionary Stopwatch CultureInfo'.split(' ');
  var kwSet = {}, ctlSet = {}, typSet = {};
  KW.forEach(function (w) { kwSet[w] = 1; });
  CTL.forEach(function (w) { ctlSet[w] = 1; });
  TYPES.forEach(function (w) { typSet[w] = 1; });

  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function span(cls, s) { return '<span class="' + cls + '">' + esc(s) + '</span>'; }

  // Chaîne normale avec séquences d'échappement colorées
  function strWithEscapes(s) {
    var out = '', re = /\\(?:u[0-9a-fA-F]{4}|.)/g, last = 0, m;
    while ((m = re.exec(s))) {
      out += esc(s.slice(last, m.index)) + span('t-esc', m[0]);
      last = m.index + m[0].length;
    }
    return out + esc(s.slice(last));
  }

  function highlight(code) {
    var out = '', i = 0, n = code.length;
    while (i < n) {
      var c = code[i], c2 = code.substr(i, 2);
      // commentaires
      if (c2 === '//') {
        var e = code.indexOf('\n', i); if (e < 0) e = n;
        out += span('t-com', code.slice(i, e)); i = e; continue;
      }
      if (c2 === '/*') {
        var e2 = code.indexOf('*/', i + 2); e2 = e2 < 0 ? n : e2 + 2;
        out += span('t-com', code.slice(i, e2)); i = e2; continue;
      }
      // chaînes interpolées $"..."  $@"..."  @$"..."
      var interp = c2 === '$"' ? 2 : (code.substr(i, 3) === '$@"' || code.substr(i, 3) === '@$"') ? 3 : 0;
      if (interp) {
        var verb = interp === 3, j = i + interp, buf = code.slice(i, j), res = '';
        while (j < n) {
          var ch = code[j];
          if (!verb && ch === '\\') { buf += code.substr(j, 2); j += 2; continue; }
          if (ch === '"') {
            if (verb && code[j + 1] === '"') { buf += '""'; j += 2; continue; }
            buf += '"'; j++; break;
          }
          if (ch === '{' && code[j + 1] === '{') { buf += '{{'; j += 2; continue; }
          if (ch === '}' && code[j + 1] === '}') { buf += '}}'; j += 2; continue; }
          if (ch === '{') {
            res += '<span class="t-str">' + (verb ? esc(buf) : strWithEscapes(buf)) + '</span>'; buf = '';
            var depth = 1, k = j + 1;
            while (k < n && depth > 0) {
              if (code[k] === '"') { k++; while (k < n && code[k] !== '"') { if (code[k] === '\\') k++; k++; } }
              else if (code[k] === '{') depth++;
              else if (code[k] === '}') depth--;
              if (depth > 0) k++;
            }
            res += span('t-kw', '{') + highlight(code.slice(j + 1, k)) + span('t-kw', '}');
            j = k + 1; continue;
          }
          if (ch === '\n') break;
          buf += ch; j++;
        }
        res += '<span class="t-str">' + (verb ? esc(buf) : strWithEscapes(buf)) + '</span>';
        out += res; i = j; continue;
      }
      // chaîne verbatim @"..."
      if (c2 === '@"') {
        var v = i + 2;
        while (v < n) { if (code[v] === '"') { if (code[v + 1] === '"') { v += 2; continue; } v++; break; } v++; }
        out += span('t-str', code.slice(i, v)); i = v; continue;
      }
      // chaîne normale
      if (c === '"') {
        var s = i + 1;
        while (s < n && code[s] !== '"' && code[s] !== '\n') { if (code[s] === '\\') s++; s++; }
        s = Math.min(s + 1, n);
        out += '<span class="t-str">' + strWithEscapes(code.slice(i, s)) + '</span>'; i = s; continue;
      }
      // caractère 'a'
      if (c === "'") {
        var m = /^'(?:\\.|[^'\\\n]){1,6}'/.exec(code.slice(i));
        if (m) { out += '<span class="t-chr">' + strWithEscapes(m[0]) + '</span>'; i += m[0].length; continue; }
      }
      // nombres
      if (/[0-9]/.test(c) && !/[A-Za-z0-9_]/.test(code[i - 1] || '')) {
        var mn = /^[0-9][0-9_]*(?:\.[0-9]+)?[fFdDmMlLuU]?/.exec(code.slice(i));
        out += span('t-num', mn[0]); i += mn[0].length; continue;
      }
      // identifiants
      if (/[A-Za-z_]/.test(c)) {
        var mi = /^[A-Za-z_][A-Za-z0-9_]*/.exec(code.slice(i))[0];
        var after = code.slice(i + mi.length).match(/^\s*(\(|<)/);
        var cls = null;
        if (ctlSet[mi]) cls = 't-ctl';
        else if (kwSet[mi]) cls = 't-kw';
        else if (typSet[mi]) cls = 't-typ';
        else if (after && after[1] === '(') cls = 't-fn';
        out += cls ? span(cls, mi) : esc(mi);
        i += mi.length; continue;
      }
      out += esc(c); i++;
    }
    return out;
  }

  $$('pre > code.cs, pre > code.csharp').forEach(function (el) {
    el.innerHTML = highlight(el.textContent);
  });
  var G = window; G.CS = G.CS || {}; G.CS.highlight = highlight;

  /* =========================================================
     Boutons "Copier"
     ========================================================= */
  var toast = $('#toast'), toastTimer;
  function showToast(msg) {
    toast.textContent = msg; toast.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toast.hidden = true; }, 1400);
  }
  function copyText(text, btn) {
    function done() {
      showToast('Copié dans le presse-papier !');
      if (btn) { btn.textContent = '✓ Copié'; setTimeout(function () { btn.textContent = 'Copier'; }, 1500); }
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { showToast('Copie impossible : sélectionne le texte puis Ctrl+C'); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }
  $$('pre').forEach(function (pre) {
    var btn = document.createElement('button');
    btn.className = 'copy-btn'; btn.type = 'button'; btn.textContent = 'Copier';
    btn.addEventListener('click', function () {
      var code = pre.querySelector('code');
      copyText((code || pre).textContent, btn);
    });
    pre.appendChild(btn);
    // Bouton « Tester » : envoie le code dans le testeur (onglet Tester mon code)
    var code = pre.querySelector('code.cs, code.csharp');
    if (code && document.getElementById('testeur') && !pre.closest('[data-part="outils"]')) {
      var tb = document.createElement('button');
      tb.className = 'test-btn'; tb.type = 'button'; tb.textContent = '▶ Tester'; tb.title = 'Ouvrir ce code dans le testeur';
      tb.addEventListener('click', function () {
        if (window.CSTester && window.CSTester.load) { window.CSTester.load(code.textContent); }
        else showToast("Le testeur n'est pas disponible");
      });
      pre.appendChild(tb);
    }
  });

  // Tableaux défilants sur mobile
  $$('.topic table').forEach(function (t) {
    if (t.parentElement.classList.contains('table-wrap')) return;
    var w = document.createElement('div'); w.className = 'table-wrap';
    t.parentNode.insertBefore(w, t); w.appendChild(t);
  });

  /* =========================================================
     Chapitres, menu, sommaire
     ========================================================= */
  // data-hidden="true" : page cachée (pas dans le menu, les onglets, la recherche ni Précédent/Suivant)
  var allChapters = $$('article.chapter');
  var chapters = allChapters.filter(function (c) { return c.getAttribute('data-hidden') !== 'true'; });
  var rawText = new Map();
  $$('section.topic').forEach(function (t) {
    var h = $('h2', t); t.setAttribute('data-h', h ? h.textContent.trim() : '');
    rawText.set(t, t.textContent);
  });
  var sidebar = $('#sidebar');
  // Onglet « code » : bibliothèque de fonctions (M319) ou simples fiches (M187) → libellés adaptés
  var isLibrary = !!document.querySelector('.lib-sig');
  var codeTab = document.querySelector('.part-tab[data-part="code"]');
  var codeLabel = codeTab ? codeTab.textContent.trim() : 'Code à copier';
  function partOf(ch) { var p = ch.getAttribute('data-part'); return p === 'code' || p === 'outils' ? p : 'theorie'; }
  function firstOf(p) { return chapters.filter(function (c) { return partOf(c) === p; }).map(function (c) { return c.id; })[0] || 'accueil'; }
  var PARTS = {
    theorie: { label: 'Théorie', home: 'accueil' },
    code: { label: codeLabel, home: firstOf('code') },
    outils: { label: 'Tester mon code', home: firstOf('outils') }
  };
  // ordre : toute la théorie, puis tout le code (pour Précédent / Suivant)
  chapters = chapters.filter(function (c) { return partOf(c) === 'theorie'; })
    .concat(chapters.filter(function (c) { return partOf(c) === 'code'; }))
    .concat(chapters.filter(function (c) { return partOf(c) === 'outils'; }));

  var groupsByPart = { theorie: [], code: [], outils: [] }, groupMap = {};
  chapters.forEach(function (ch) {
    var p = partOf(ch), g = ch.getAttribute('data-group') || 'Autres', key = p + '|' + g;
    if (!groupMap[key]) { groupMap[key] = []; groupsByPart[p].push(g); }
    groupMap[key].push(ch);
  });

  // Onglets Théorie / Code
  var tabs = $('#partTabs');
  $$('.part-tab').forEach(function (t) { if (!groupsByPart[t.getAttribute('data-part')].length) t.hidden = true; });

  var navLinks = {}, navSubs = {}, navParts = {}, chapNum = {};
  ['theorie', 'code', 'outils'].forEach(function (p) {
    var partDiv = document.createElement('div'); partDiv.className = 'nav-part'; partDiv.setAttribute('data-part', p);
    var num = 0;
    groupsByPart[p].forEach(function (g) {
      var div = document.createElement('div'); div.className = 'nav-group';
      div.innerHTML = '<div class="nav-group-title">' + esc(g) + '</div>';
      groupMap[p + '|' + g].forEach(function (ch) {
        var a = document.createElement('a');
        a.className = 'nav-link'; a.href = '#' + ch.id;
        var label = esc(ch.getAttribute('data-title'));
        // on numérote seulement les chapitres de cours (pas les exercices, projets, préparation au test)
        if (p === 'theorie' && ch.id !== 'accueil' && !/exercice|projet|pr[ée]paration|glossaire/i.test(g)) { num++; chapNum[ch.id] = num; label = '<span class="nav-num">' + num + '.</span> ' + label; }
        a.innerHTML = '<span class="nav-icon">' + (ch.getAttribute('data-icon') || '•') + '</span><span>' + label + '</span>';
        div.appendChild(a); navLinks[ch.id] = a;
        var sub = document.createElement('div'); sub.className = 'nav-sub'; sub.hidden = true;
        $$('section.topic', ch).forEach(function (t) {
          var tt = t.getAttribute('data-h'); if (!tt) return;
          var sa = document.createElement('a'); sa.href = '#' + t.id; sa.textContent = tt; sa.title = tt;
          if (p === 'code' && isLibrary) sa.className = 'mono';
          sub.appendChild(sa);
        });
        div.appendChild(sub); navSubs[ch.id] = sub;
      });
      partDiv.appendChild(div);
    });
    sidebar.appendChild(partDiv); navParts[p] = partDiv;
  });

  // Ne garde que le 1er bloc de code de chaque fiche (la fonction elle-même)
  function functionCode(topic) {
    var pre = null;
    $$('pre', topic).some(function (p) {
      if (p.closest('details') || p.classList.contains('console') || p.classList.contains('bad')) return false;
      pre = p; return true;
    });
    return pre ? $('code', pre).textContent : '';
  }

  allChapters.forEach(function (ch) {
    var idx = chapters.indexOf(ch);
    var part = partOf(ch);
    var topics = $$('section.topic', ch);
    topics.forEach(function (t) {
      var h = $('h2', t);
      if (h && t.id) {
        var a = document.createElement('a'); a.className = 'anchor'; a.href = '#' + t.id; a.textContent = '#';
        h.appendChild(a);
      }
    });
    if (ch.id !== 'accueil') {
      var head = document.createElement('div'); head.className = 'chapter-head';
      var crumb = (part === 'code' ? codeLabel + ' › ' : (chapNum[ch.id] ? 'Chapitre ' + chapNum[ch.id] + ' · ' : '')) + (ch.getAttribute('data-group') || '');
      head.innerHTML = '<div class="crumb">' + esc(crumb) + '</div>' +
        '<h1>' + esc(ch.getAttribute('data-title')) + '</h1>';
      ch.insertBefore(head, ch.firstChild);
      if (topics.length > 1) {
        var toc = document.createElement('nav'); toc.className = 'toc' + (part === 'code' ? ' toc-code' : '');
        var chips = topics.map(function (t, i) {
          var tt = t.getAttribute('data-h');
          return tt ? '<a class="chip" href="#' + t.id + '">' + (part === 'code' ? '' : '<span class="chip-n">' + (i + 1) + '</span>') + esc(tt) + '</a>' : '';
        }).join('');
        var extra = '';
        if (part === 'code' && topics.some(function (t) { return functionCode(t); })) {
          extra = '<button type="button" class="copy-all">📋 Copier toutes les fonctions de cette page</button>';
        }
        toc.innerHTML = '<div class="toc-head"><div class="toc-title">' + (part === 'code' ? (isLibrary ? 'Fonctions de cette page' : 'Dans cette fiche') : 'Dans ce chapitre') +
          ' <small>(' + topics.length + ')</small></div>' + extra + '</div><div class="chips">' + chips + '</div>';
        topics[0].parentNode.insertBefore(toc, topics[0]);
        var btnAll = $('.copy-all', toc);
        if (btnAll) btnAll.addEventListener('click', function () {
          var all = topics.map(functionCode).filter(function (c) { return c; }).join('\n\n');
          copyText('// ===== ' + ch.getAttribute('data-title') + ' =====\n\n' + all + '\n', null);
        });
      }
    }
    var nav = document.createElement('div'); nav.className = 'chapter-nav';
    var prev = idx > 0 ? chapters[idx - 1] : null, next = idx >= 0 ? chapters[idx + 1] : null;
    if (prev && partOf(prev) !== part) prev = null;
    if (next && partOf(next) !== part) next = null;
    nav.innerHTML =
      (prev ? '<a class="prev" href="#' + prev.id + '"><small>← Précédent</small>' + esc(prev.getAttribute('data-title')) + '</a>' : '') +
      (next ? '<a class="next" href="#' + next.id + '"><small>Suivant →</small>' + esc(next.getAttribute('data-title')) + '</a>' : '');
    ch.appendChild(nav);
  });

  // Accueil théorie : cartes des chapitres + lien vers la partie code
  var home = $('#accueil');
  if (home) {
    var sec = document.createElement('section'); sec.className = 'topic'; sec.id = 'accueil-chapitres';
    var h = '<h2>Tous les chapitres</h2>';
    groupsByPart.theorie.forEach(function (g) {
      var list = groupMap['theorie|' + g].filter(function (c) { return c.id !== 'accueil'; });
      if (!list.length) return;
      h += '<h3>' + esc(g) + '</h3><div class="cards">';
      list.forEach(function (c) {
        var n = $$('section.topic', c).length;
        h += '<a class="card" href="#' + c.id + '"><div class="card-icon">' + (c.getAttribute('data-icon') || '📄') +
          '</div><div class="card-title">' + (chapNum[c.id] ? chapNum[c.id] + '. ' : '') + esc(c.getAttribute('data-title')) + '</div><small>' + n + ' sujet' + (n > 1 ? 's' : '') + '</small></a>';
      });
      h += '</div>';
    });
    if (groupsByPart.code.length) {
      h += '<h3>' + esc(codeLabel) + '</h3><a class="card card-big" href="#' + PARTS.code.home + '">' +
        (isLibrary
          ? '<div class="card-title">Bibliothèque de fonctions prêtes à copier-coller</div><small>Get…FromUser, AfficherTableau, Somme, Max, menus, modèles de jeux…</small></a>'
          : '<div class="card-title">Fiches de révision</div><small>' + chapters.filter(function (c) { return partOf(c) === 'code'; }).length + ' fiches courtes à relire avant le test</small></a>');
    }
    sec.innerHTML = h;
    home.insertBefore(sec, $('.chapter-nav', home));
  }

  // Accueil code : index de toutes les fonctions
  var codeHome = isLibrary && PARTS.code.home !== 'accueil' ? document.getElementById(PARTS.code.home) : null;
  if (codeHome) {
    var idxSec = document.createElement('section'); idxSec.className = 'topic'; idxSec.id = 'lib-index-toutes';
    var hh = '<h2>Index de toutes les fonctions</h2><p>Clique sur un nom pour aller directement à la fonction.</p>';
    chapters.forEach(function (c) {
      if (partOf(c) !== 'code' || c === codeHome) return;
      var ts = $$('section.topic', c);
      if (!ts.length) return;
      hh += '<h3>' + (c.getAttribute('data-icon') || '') + ' <a href="#' + c.id + '">' + esc(c.getAttribute('data-title')) + '</a></h3><div class="chips">' +
        ts.map(function (t) { return '<a class="chip mono" href="#' + t.id + '">' + esc(t.getAttribute('data-h')) + '</a>'; }).join('') + '</div>';
    });
    idxSec.innerHTML = hh;
    codeHome.insertBefore(idxSec, $('.chapter-nav', codeHome));
  }

  /* =========================================================
     Navigation (#ancre)
     ========================================================= */
  var current = null;
  function showChapter(ch) {
    if (current === ch) return;
    var part = partOf(ch);
    document.body.setAttribute('data-part', part);
    $$('.part-tab').forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-part') === part); });
    Object.keys(navParts).forEach(function (p) { navParts[p].hidden = p !== part; });
    allChapters.forEach(function (c) { c.classList.toggle('active', c === ch); });
    Object.keys(navLinks).forEach(function (id) {
      navLinks[id].classList.toggle('active', id === ch.id);
      navSubs[id].hidden = id !== ch.id;
    });
    current = ch;
    var link = navLinks[ch.id];
    if (link && link.scrollIntoView) {
      var r = link.getBoundingClientRect(), sr = sidebar.getBoundingClientRect();
      if (r.top < sr.top || r.bottom > sr.bottom) link.scrollIntoView({ block: 'center' });
    }
  }
  $$('.part-tab').forEach(function (t) {
    t.setAttribute('href', '#' + PARTS[t.getAttribute('data-part')].home);
  });
  function route() {
    var id = decodeURIComponent(location.hash.slice(1)) || 'accueil';
    var el = document.getElementById(id);
    if (!el) { el = document.getElementById('accueil') || chapters[0]; }
    var ch = el.closest('article.chapter') || chapters[0];
    showChapter(ch);
    document.body.classList.remove('nav-open');
    if (el === ch) window.scrollTo(0, 0);
    else {
      el.scrollIntoView({ block: 'start' });
      if (el.classList.contains('topic')) {
        el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
      }
    }
  }
  window.addEventListener('hashchange', function () { clearMarks(); route(); });
  route();

  // Bouton « remonter en haut »
  var topBtn = $('#toTop');
  window.addEventListener('scroll', function () { topBtn.hidden = window.scrollY < 600; });
  topBtn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });

  $('#menuBtn').addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
  $('#content').addEventListener('click', function () { document.body.classList.remove('nav-open'); });

  /* =========================================================
     Recherche
     ========================================================= */
  function norm(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i], d = c.normalize ? c.normalize('NFD').replace(/[̀-ͯ]/g, '') : c;
      out += (d || c)[0].toLowerCase();
    }
    return out;
  }
  var index = [];
  chapters.forEach(function (ch) {
    var chTitle = ch.getAttribute('data-title') || '';
    $$('section.topic', ch).forEach(function (t) {
      if (!rawText.has(t)) return; // sections générées (index, cartes) : pas dans la recherche
      var title = t.getAttribute('data-h') || chTitle;
      var raw = (rawText.get(t) || t.textContent).replace(/Copier/g, ' ').replace(/\s+/g, ' ').trim();
      index.push({
        id: t.id, el: t, part: partOf(ch),
        chapter: chTitle, group: ch.getAttribute('data-group') || '',
        title: title, nTitle: norm(title),
        nTags: norm(t.getAttribute('data-tags') || ''),
        nChap: norm(chTitle),
        raw: raw, nRaw: norm(raw)
      });
    });
  });

  function count(hay, needle) {
    var c = 0, p = hay.indexOf(needle);
    while (p >= 0 && c < 20) { c++; p = hay.indexOf(needle, p + needle.length); }
    return c;
  }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  var STOP = {};
  ('je j tu il on veux voudrais veut aimerais besoin faut comment faire fait donne donner moi me m mon ma mes ton ta te un une des de du d le la les l qui que quoi qu dans en et ou a au aux avec pour par sur ce cet cette ces est sont svp stp code exemple ' +
   'peux peut pouvoir montre montrer explique ecrire ecris genere generer cree creer fais').split(' ').forEach(function (w) { STOP[w] = 1; });
  function search(q) {
    var terms = norm(q).replace(/[?!.,;:'’"«»()]/g, ' ').split(/\s+/).filter(function (t) { return t.length > 0; });
    if (terms.length > 2) {
      // phrase en langage naturel : on ignore les petits mots (je veux une…)
      var useful = terms.filter(function (t) { return !STOP[t]; });
      if (useful.length) terms = useful;
    }
    if (!terms.length) return [];
    // Phrase longue : il suffit que ~60 % des mots soient trouvés (sinon : tous les mots)
    var minMatch = terms.length > 2 ? Math.ceil(terms.length * 0.6) : terms.length;
    var res = [];
    index.forEach(function (it) {
      var score = 0, ok = true, missed = 0;
      for (var i = 0; i < terms.length; i++) {
        var t = terms[i], s = 0;
        if (t.length < 2 && !/\d/.test(t)) continue;
        if (it.nTitle.indexOf(t) >= 0) { s += 12; if (new RegExp('(^|[^a-z0-9])' + escRe(t)).test(it.nTitle)) s += 6; }
        if (it.nTags.indexOf(t) >= 0) s += 7;
        if (it.nChap.indexOf(t) >= 0) s += 3;
        var c = count(it.nRaw, t);
        s += Math.min(c, 10);
        if (!s) {
          missed++;
          if (terms.length - missed < minMatch) { ok = false; break; }
          continue;
        }
        score += s;
      }
      if (missed) score *= (terms.length - missed) / terms.length;
      var nq = norm(q).trim(), nqJoin = nq.replace(/\s+/g, '');
      if (it.nTitle === nq || it.nTitle === nqJoin) score += 40;
      else if (nqJoin.length > 3 && it.nTitle.indexOf(nqJoin) === 0) score += 15;
      else if (nqJoin.length > 3 && it.nTitle.indexOf(nqJoin) >= 0) score += 8;
      if (nq.length > 3 && it.nChap.indexOf(nq) >= 0) score += 12; // ex. « boucle for » → chapitre Boucle for
      score -= Math.min(it.nTitle.length, 60) / 8; // à score égal, le titre le plus court d'abord
      if (ok) res.push({ it: it, score: score, terms: terms });
    });
    res.sort(function (a, b) { return b.score - a.score; });
    return res;
  }

  function markTerms(text, terms) {
    var n = norm(text), ranges = [];
    terms.forEach(function (t) {
      var p = n.indexOf(t);
      while (p >= 0) { ranges.push([p, p + t.length]); p = n.indexOf(t, p + t.length); }
    });
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    var out = '', last = 0;
    ranges.forEach(function (r) {
      if (r[0] < last) return;
      out += esc(text.slice(last, r[0])) + '<mark>' + esc(text.slice(r[0], r[1])) + '</mark>';
      last = r[1];
    });
    return out + esc(text.slice(last));
  }
  function snippet(it, terms) {
    var p = -1;
    for (var i = 0; i < terms.length && p < 0; i++) p = it.nRaw.indexOf(terms[i]);
    if (p < 0) p = 0;
    var start = Math.max(0, p - 50), end = Math.min(it.raw.length, p + 130);
    return (start > 0 ? '…' : '') + markTerms(it.raw.slice(start, end), terms) + (end < it.raw.length ? '…' : '');
  }

  var input = $('#search'), box = $('#results'), active = -1, lastResults = [], lastTerms = [], filter = 'tout';
  function render() {
    var q = input.value.trim();
    if (!q) { box.hidden = true; return; }
    var all = search(q);
    var nT = all.filter(function (r) { return r.it.part === 'theorie'; }).length;
    var nC = all.filter(function (r) { return r.it.part === 'code'; }).length;
    var res = filter === 'tout' ? all : all.filter(function (r) { return r.it.part === filter; });
    lastResults = res.slice(0, 60); active = lastResults.length ? 0 : -1;
    lastTerms = res.length ? res[0].terms : [];
    var bar = '<div class="results-bar">' +
      '<button type="button" class="rf' + (filter === 'tout' ? ' on' : '') + '" data-f="tout">Tout (' + all.length + ')</button>' +
      '<button type="button" class="rf' + (filter === 'theorie' ? ' on' : '') + '" data-f="theorie">📖 Théorie (' + nT + ')</button>' +
      '<button type="button" class="rf' + (filter === 'code' ? ' on' : '') + '" data-f="code">💻 Code (' + nC + ')</button></div>';
    var card = assistCard(q);
    if (!res.length) {
      box.innerHTML = card + bar + '<div class="results-empty">Aucun résultat pour « ' + esc(q) + ' ». Essaie un autre mot (ex : <em>boucle</em>, <em>tableau</em>, <em>TryParse</em>)' +
        '.</div>';
    } else {
      box.innerHTML = card + bar +
        lastResults.map(function (r, i) {
          return '<a class="result' + (i === 0 ? ' active' : '') + '" data-i="' + i + '" href="#' + r.it.id + '">' +
            '<div class="result-path"><span class="badge ' + r.it.part + '">' + ({ code: 'Code', outils: 'Outil', theorie: 'Théorie' })[r.it.part] + '</span> ' + esc(r.it.group) + ' › ' + esc(r.it.chapter) + '</div>' +
            '<div class="result-title">' + markTerms(r.it.title, r.terms) + '</div>' +
            '<div class="result-snippet">' + snippet(r.it, r.terms) + '</div></a>';
        }).join('');
    }
    box.hidden = false;
  }
  // Bouton invisible (bord droit de la barre de recherche) → page cachée « Assistant de code »
  var lastAssist = null, assistMode = false;
  function assistCard() { return ''; }
  function assistAction() { }
  var assistBtn = $('#assistBtn') || document.createElement('button');
  assistBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
  assistBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    box.hidden = true;
    if (!document.getElementById('assistant')) return;
    var q = input.value.trim();
    if (q && window.CSAssistant && window.CSAssistant.ask) window.CSAssistant.ask(q);
    else location.hash = 'assistant';
  });

  function setActive(i) {
    var items = $$('.result', box); if (!items.length) return;
    active = (i + items.length) % items.length;
    items.forEach(function (el, k) { el.classList.toggle('active', k === active); });
    items[active].scrollIntoView({ block: 'nearest' });
  }

  function clearMarks() {
    $$('mark.hl').forEach(function (m) {
      var p = m.parentNode; p.replaceChild(document.createTextNode(m.textContent), m); p.normalize();
    });
  }
  function highlightIn(el, terms) {
    clearMarks();
    if (!terms.length) return;
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false), nodes = [], nd;
    while ((nd = walker.nextNode())) {
      if (nd.parentNode.closest('.copy-btn, .anchor')) continue;
      nodes.push(nd);
    }
    nodes.forEach(function (node) {
      var text = node.nodeValue, n = norm(text), ranges = [];
      terms.forEach(function (t) {
        if (t.length < 2) return;
        var p = n.indexOf(t);
        while (p >= 0) { ranges.push([p, p + t.length]); p = n.indexOf(t, p + t.length); }
      });
      if (!ranges.length) return;
      ranges.sort(function (a, b) { return a[0] - b[0]; });
      var frag = document.createDocumentFragment(), last = 0;
      ranges.forEach(function (r) {
        if (r[0] < last) return;
        frag.appendChild(document.createTextNode(text.slice(last, r[0])));
        var m = document.createElement('mark'); m.className = 'hl'; m.textContent = text.slice(r[0], r[1]);
        frag.appendChild(m); last = r[1];
      });
      frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
  }
  function go(i) {
    var r = lastResults[i]; if (!r) return;
    box.hidden = true; input.blur();
    var terms = r.terms;
    if (location.hash === '#' + r.it.id) route(); else location.hash = r.it.id;
    setTimeout(function () { highlightIn(r.it.el, terms); }, 30);
  }

  input.addEventListener('input', render);
  input.addEventListener('focus', function () { if (input.value.trim()) render(); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (assistMode && lastAssist) assistAction(window.CSAssistant ? 'more' : 'test');
      else go(active < 0 ? 0 : active);
    }
    else if (e.key === 'Escape') { box.hidden = true; input.blur(); }
  });
  box.addEventListener('mousedown', function (e) { e.preventDefault(); });
  box.addEventListener('click', function (e) {
    var f = e.target.closest('.rf');
    if (f) { e.stopPropagation(); filter = f.getAttribute('data-f'); render(); return; }
    var ab = e.target.closest('.as-btn');
    if (ab) {
      e.stopPropagation();
      if (ab.getAttribute('data-act') === 'sug') { input.value = ab.getAttribute('data-q'); render(); input.focus(); }
      else assistAction(ab.getAttribute('data-act'));
      return;
    }
    var a = e.target.closest('.result'); if (!a) return;
    e.preventDefault(); go(+a.getAttribute('data-i'));
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.search-wrap')) box.hidden = true;
  });
  document.addEventListener('keydown', function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.focus(); input.select(); }
    else if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') { e.preventDefault(); input.focus(); input.select(); }
  });
})();
