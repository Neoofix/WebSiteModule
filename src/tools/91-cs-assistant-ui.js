/* =====================================================================
   91-cs-assistant-ui.js — Interface de la page « Assistant de code » (#assistant)
   Utilise CS.assist (50-cs-assistant.js), CS.highlight (app.js),
   window.CSTester.load et window.CSAnalyzer.load (90-cs-ui.js).
   Expose window.CSAssistant = { ask(texte) }.
   ===================================================================== */
(function () {
  'use strict';
  var G = typeof window !== 'undefined' ? window : globalThis;
  var CS = G.CS = G.CS || {};
  if (typeof document === 'undefined') return;

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function hl(code) { try { if (typeof CS.highlight === 'function') return CS.highlight(code); } catch (e) { } return esc(code); }
  function safeHref(h) { h = String(h || ''); return /^#[\w-]+$/.test(h) && document.getElementById(h.slice(1)) ? h : null; }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }

  function copyText(text, btn) {
    var old = btn ? btn.innerHTML : '';
    function done(ok) {
      if (!btn) return;
      btn.innerHTML = ok ? '✓ Copié' : 'Sélectionne + Ctrl+C';
      setTimeout(function () { btn.innerHTML = old; }, 1500);
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      done(ok);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    else fallback();
  }

  var host = document.getElementById('assistant-app');
  if (!host) return;

  var EX = (CS.assistExamples || []).slice();
  var FEATURED = ['je veux une boucle for qui tourne 7 fois', 'demander un nombre entre 1 et 10', 'un tableau de 5 entiers au hasard entre 1 et 50 et afficher le plus grand',
    'demande 4 notes et calcule la moyenne', 'si l\'âge est plus grand que 18 afficher majeur sinon mineur', 'un menu avec 3 choix', 'rejouer o/n', 'afficher bonjour en rouge',
    'compter les voyelles d\'une phrase', 'switch sur le jour de la semaine', 'fonction qui calcule la TVA', 'nombre mystère'];
  var codes = [];   // codes affichés (pour les boutons)

  host.innerHTML =
    '<form class="csa-form" autocomplete="off">' +
    '  <label class="csa-label" for="assistant-input">Que veux-tu programmer ?</label>' +
    '  <div class="csa-bar">' +
    '    <textarea id="assistant-input" class="csa-input" rows="2" spellcheck="false" placeholder="Dis-moi ce dont tu as besoin… (ex : « ' + esc(EX[Math.floor(Math.random() * Math.max(1, EX.length))] || 'boucle for qui tourne 7 fois') + ' »)"></textarea>' +
    '    <button type="submit" class="csu-btn csu-run csa-go">✨ Générer</button>' +
    '  </div>' +
    '  <div class="csa-hint"><kbd>Entrée</kbd> pour générer, <kbd>Maj</kbd>+<kbd>Entrée</kbd> pour aller à la ligne.</div>' +
    '</form>' +
    '<div class="csa-examples"><span class="csa-ex-title">Exemples :</span><div class="chips csa-chips"></div>' +
    '<button type="button" class="csa-more">+ plus d\'exemples</button></div>' +
    '<div class="csa-results" aria-live="polite"></div>';

  var form = host.querySelector('.csa-form'), input = host.querySelector('.csa-input'), out = host.querySelector('.csa-results');
  var chips = host.querySelector('.csa-chips'), more = host.querySelector('.csa-more');

  function chip(t) { return '<button type="button" class="chip csa-chip" data-q="' + esc(t) + '">' + esc(t) + '</button>'; }
  var showAll = false;
  function renderChips() {
    var list = showAll ? EX : FEATURED.filter(function (f) { return EX.indexOf(f) >= 0 || !EX.length; });
    chips.innerHTML = list.map(chip).join('');
    more.textContent = showAll ? '− moins d\'exemples' : '+ plus d\'exemples (' + EX.length + ')';
    more.hidden = EX.length <= FEATURED.length;
  }
  renderChips();
  more.addEventListener('click', function () { showAll = !showAll; renderChips(); });

  function codeBlock(code, idx, label) {
    return '<div class="csa-codewrap">' +
      '<div class="csa-code" role="region" aria-label="' + esc(label || 'Code C#') + '">' + hl(code) + '</div>' +
      '<div class="csa-actions">' +
      '<button type="button" class="csu-btn csa-act" data-act="copy" data-i="' + idx + '">📋 Copier</button>' +
      '<button type="button" class="csu-btn csu-run csa-act" data-act="test" data-i="' + idx + '">▶ Tester</button>' +
      '<button type="button" class="csu-btn csa-act" data-act="explain" data-i="' + idx + '">🔍 Expliquer</button>' +
      '</div></div>';
  }

  function render(q) {
    codes = [];
    if (typeof CS.assist !== 'function') {
      out.innerHTML = '<div class="csa-msg csa-msg-err">⚠ Le moteur de l\'assistant n\'est pas disponible.</div>';
      return;
    }
    var r;
    try { r = CS.assist(q); } catch (e) {
      out.innerHTML = '<div class="csa-msg csa-msg-err">⚠ Erreur interne de l\'assistant : ' + esc(e && e.message) + '</div>';
      return;
    }
    var corr = (r.corrections || []).map(function (c) { return '« ' + esc(c[0]) + ' » → ' + esc(c[1]); }).join(', ');
    if (!r.compris) {
      out.innerHTML = '<div class="csa-msg csa-msg-warn"><strong>🤔 Je n\'ai pas compris ta demande.</strong> Reformule avec des mots simples (une notion à la fois : boucle, tableau, demander un nombre, si… sinon…), ou essaie une de ces demandes :' +
        '<div class="chips">' + (r.suggestions || []).map(chip).join('') + '</div></div>';
      return;
    }
    var top = r.resultats[0], ign = top.ignores || [];
    var h = '<div class="csa-msg csa-msg-ok"><span class="csa-ok-icon">💡</span><div><strong>J\'ai compris :</strong> ' + esc(top.interpretation) +
      (ign.length ? '<div class="csa-ignore">⚠️ <strong>Je n\'ai pas pris en compte :</strong> ' + esc(ign.join(', ')) + '. Reformule ou adapte le code à la main.</div>' : '') +
      (corr ? '<div class="csa-corr">Fautes corrigées : ' + corr + '</div>' : '') +
      (r.resultats.length > 1 ? '<div class="csa-corr">' + r.resultats.length + ' propositions : la première est la plus probable.</div>' : '') + '</div></div>';
    r.resultats.forEach(function (x, n) {
      var i = codes.push(x.code) - 1;
      h += '<article class="csa-card' + (n === 0 ? ' csa-best' : '') + '">' +
        '<header class="csa-card-head"><span class="csa-num">' + (n + 1) + '</span><h3>' + esc(x.titre) + '</h3><span class="csa-fam">' + esc(x.famille || '') + '</span></header>' +
        (n > 0 ? '<p class="csa-interp">Autre interprétation : ' + esc(x.interpretation) + '</p>' : '') +
        (n > 0 && x.ignores && x.ignores.length ? '<p class="csa-ignore">⚠️ Non pris en compte : ' + esc(x.ignores.join(', ')) + '</p>' : '') +
        codeBlock(x.code, i, x.titre) +
        (x.explication ? '<div class="csa-expl">' + x.explication + '</div>' : '');
      if (x.sortieExemple != null) {
        var rnd = /Random/.test(x.code);
        h += '<div class="csa-sortie-wrap"><div class="csa-sub">🖥 Ce qu\'affiche la console' + (x.entrees && x.entrees.length ? ' (avec des saisies d\'exemple)' : '') + (rnd ? ' — les tirages au hasard changent à chaque exécution' : '') + '</div>' +
          '<div class="csa-console">' + esc(x.sortieExemple) + '</div></div>';
      }
      if (x.variantes && x.variantes.length) {
        h += '<div class="csa-sub">🔀 Variantes</div>';
        x.variantes.forEach(function (v) {
          var j = codes.push(v.code) - 1;
          h += '<details class="csa-var"><summary>' + esc(v.titre) + '</summary>' + codeBlock(v.code, j, v.titre) + '</details>';
        });
      }
      var links = (x.liens || []).filter(function (l) { return safeHref(l.lien); });
      if (links.length) {
        h += '<div class="csa-sub">📖 Pour aller plus loin</div><div class="chips csa-links">' +
          links.map(function (l) { return '<a class="chip" href="' + safeHref(l.lien) + '">' + esc(l.titre) + '</a>'; }).join('') + '</div>';
      }
      h += '</article>';
    });
    out.innerHTML = h;
  }

  function generate(q) {
    q = String(q == null ? input.value : q).trim();
    if (!q) { input.focus(); return; }
    input.value = q;
    lsSet('cs-assistant-last', q);
    render(q);
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); generate(); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); generate(); }
  });
  host.addEventListener('click', function (e) {
    var c = e.target.closest('.csa-chip');
    if (c) { generate(c.getAttribute('data-q')); out.scrollIntoView({ block: 'nearest' }); return; }
    var b = e.target.closest('.csa-act');
    if (!b) return;
    var code = codes[+b.getAttribute('data-i')];
    if (code == null) return;
    var act = b.getAttribute('data-act');
    if (act === 'copy') copyText(code, b);
    else if (act === 'test') { if (G.CSTester && G.CSTester.load) G.CSTester.load(code); }
    else if (act === 'explain') { if (G.CSAnalyzer && G.CSAnalyzer.load) G.CSAnalyzer.load(code, 'comprendre'); }
  });

  var last = lsGet('cs-assistant-last');
  if (last) input.value = last;

  G.CSAssistant = {
    ask: function (texte) {
      if (decodeURIComponent(location.hash.slice(1)) !== 'assistant') location.hash = 'assistant';
      setTimeout(function () {
        generate(texte);
        var sec = host.closest('section') || host;
        sec.scrollIntoView({ block: 'start' });
      }, 60);
    }
  };
})();
