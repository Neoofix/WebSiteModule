/* =====================================================================
   93-cs-repair-ui.js — Interface de la page « Réparer mon code » (#reparer)
   Utilise CS.repair (60-cs-repair.js), CS.ui.Editor (90-cs-ui.js),
   CS.highlight (app.js) et window.CSTester.load.
   Expose window.CSRepair = { load(code) }.
   ===================================================================== */
(function () {
  'use strict';
  var G = typeof window !== 'undefined' ? window : globalThis;
  var CS = G.CS = G.CS || {};
  if (typeof document === 'undefined') return;

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function hl(code) { try { if (typeof CS.highlight === 'function') return CS.highlight(code); } catch (e) { } return esc(code); }
  function safeHref(h) { h = String(h || ''); return /^#[\w-]+$/.test(h) && document.getElementById(h.slice(1)) ? h : null; }
  function copyText(text, btn) {
    var old = btn.innerHTML;
    function done(ok) { btn.innerHTML = ok ? '✓ Copié' : 'Sélectionne + Ctrl+C'; setTimeout(function () { btn.innerHTML = old; }, 1500); }
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) { } document.body.removeChild(ta); done(ok);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { done(true); }, fallback); else fallback();
  }

  var EXEMPLES = [
    { nom: 'Moyenne (plusieurs erreurs)', code: '// Moyenne des notes\nint[] notes = { 5, 4, 6, 3 }\nint somme = 0;\nfor (int i = 0; i <= notes.Lenght; i++)\n{\n    somme += notes[i];\n}\ndouble moyenne = (double)somme / notes.Length;\nConsole.WriteLine($"Moyenne : {moyenne:F2}");\nConsole.WriteLine($"Dernière note : {notes[notes.Length]}");' },
    { nom: 'tab[i + 1]', code: '// Le tableau est-il trié ?\nint[] tab = { 1, 3, 2, 5 };\nbool trie = true;\nfor (int i = 0; i < tab.Length; i++)\n{\n    if (tab[i] > tab[i + 1])\n    {\n        trie = false;\n    }\n}\nConsole.WriteLine($"Trié : {trie}");' },
    { nom: 'tab[i - 1]', code: '// Écart entre deux températures qui se suivent\nint[] temp = { 12, 15, 11, 18 };\nfor (int i = 0; i < temp.Length; i++)\n{\n    Console.WriteLine($"Écart : {temp[i] - temp[i - 1]}");\n}' },
    { nom: 'Choix de l\'utilisateur', code: 'string[] fruits = { "pomme", "poire", "kiwi" };\nConsole.Write("Numéro du fruit (0 à 2) : ");\nint choix;\nwhile (!int.TryParse(Console.ReadLine(), out choix))\n{\n    Console.Write("Un nombre : ");\n}\nConsole.WriteLine($"Tu as choisi : {fruits[choix]}");' },
    { nom: 'Liste vide', code: 'List<string> prenoms = new List<string>();\nConsole.WriteLine($"Premier inscrit : {prenoms[0]}");' },
    { nom: 'Tableau 2D', code: 'int[,] grille = new int[3, 5];\nfor (int ligne = 0; ligne < grille.GetLength(1); ligne++)\n{\n    for (int col = 0; col < grille.GetLength(0); col++)\n    {\n        grille[ligne, col] = ligne + col;\n    }\n}\nConsole.WriteLine("Grille remplie !");' },
    { nom: 'RemoveAt', code: 'List<int> nombres = new List<int> { 4, 8, 15, 16 };\nfor (int i = 0; i < 4; i++)\n{\n    nombres.RemoveAt(i);\n}\nConsole.WriteLine($"Reste : {nombres.Count}");' },
    { nom: 'Substring', code: 'string prenom = "Léa";\nstring debut = prenom.Substring(0, 4);\nConsole.WriteLine($"Les 4 premières lettres : {debut}");' }
  ];

  var host = document.getElementById('reparer-app');
  if (!host || !CS.ui || !CS.ui.Editor || typeof CS.repair !== 'function') return;

  host.innerHTML =
    '<div class="csr-ex"><span class="csr-ex-title">Exemples de code qui plante :</span><div class="chips csr-chips">' +
    EXEMPLES.map(function (e, i) { return '<button type="button" class="chip csr-chip" data-i="' + i + '">' + esc(e.nom) + '</button>'; }).join('') + '</div></div>' +
    '<div class="csr-ed"></div>' +
    '<details class="csr-inputs"><summary>⌨️ Ce que tape l\'utilisateur (facultatif)</summary>' +
    '<p>Une réponse par ligne, dans l\'ordre où le programme les demande. Laisse vide : j\'essaie tout seul plusieurs séries de saisies (normales, zéros, valeurs limites).</p>' +
    '<textarea class="csr-in" rows="3" spellcheck="false" placeholder="3&#10;n"></textarea></details>' +
    '<div class="csr-bar"><button type="button" class="csu-btn csu-run csr-go">🩺 Trouver et réparer</button><span class="csr-status" aria-live="polite"></span></div>' +
    '<div class="csr-out" aria-live="polite"></div>';

  var ed = new CS.ui.Editor(host.querySelector('.csr-ed'), { initial: EXEMPLES[0].code, storageKey: 'cs-reparer-code', height: '300px', label: 'Code à réparer' });
  var go = host.querySelector('.csr-go'), out = host.querySelector('.csr-out'), status = host.querySelector('.csr-status'), inp = host.querySelector('.csr-in');
  var last = null, busy = false;

  host.querySelector('.csr-chips').addEventListener('click', function (e) {
    var b = e.target.closest('.csr-chip'); if (!b) return;
    ed.setValue(EXEMPLES[+b.getAttribute('data-i')].code, true);
    out.innerHTML = ''; ed.clearLines(); run();
  });
  go.addEventListener('click', run);

  function phaseBadge(x) {
    return x.phase === 'compilation' ? '<span class="csr-badge csr-b-comp">Compilation · ' + esc(x.code) + '</span>'
      : '<span class="csr-badge csr-b-run">Plantage · ' + esc(x.code) + '</span>';
  }
  function diffBlock(avant, apres) {
    function lines(t, cls, sign) { return String(t).split('\n').map(function (l) { return '<div class="csr-dl ' + cls + '"><span class="csr-sign">' + sign + '</span>' + (hl(l) || ' ') + '</div>'; }).join(''); }
    return '<div class="csr-diff"><div class="csr-diff-h">Avant</div>' + lines(avant, 'csr-del', '−') + '<div class="csr-diff-h">Après</div>' + lines(apres, 'csr-add', '+') + '</div>';
  }
  function lien(h) { var s = safeHref(h); return s ? '<a class="chip" href="' + s + '">📖 La théorie</a>' : ''; }

  function render(r) {
    var h = '', nb = r.etapes.length;
    if (r.ok && !r.change) h += '<div class="csr-msg csr-ok">✅ <strong>Aucun problème trouvé.</strong> Ton code compile et ne plante pas « out of range » avec ' + (r.scenarios.length > 1 ? 'les ' + r.scenarios.length + ' séries de saisies essayées' : 'tes saisies') + '.' + (r.risques.length ? ' Regarde quand même les risques ci-dessous.' : '') + '</div>';
    else if (r.ok) h += '<div class="csr-msg csr-ok">✅ <strong>' + nb + ' problème' + (nb > 1 ? 's' : '') + ' trouvé' + (nb > 1 ? 's' : '') + ' et corrigé' + (nb > 1 ? 's' : '') + '.</strong> Le code corrigé compile et ne plante plus (vérifié en l\'exécutant). Lis chaque explication pour comprendre, puis copie le code corrigé en bas.</div>';
    else h += '<div class="csr-msg csr-warn">⚠️ ' + (nb ? '<strong>' + nb + ' problème' + (nb > 1 ? 's' : '') + ' corrigé' + (nb > 1 ? 's' : '') + '</strong>, mais ' : '') + '<strong>' + r.restants.length + ' problème' + (r.restants.length > 1 ? 's' : '') + ' à corriger toi-même</strong> (je t\'explique comment).' + (!r.compile ? ' Tant que le code ne compile pas, je ne peux pas l\'exécuter pour chercher les plantages.' : '') + '</div>';

    if (nb) {
      h += '<h3 class="csr-h">🔧 Ce que j\'ai trouvé et corrigé</h3>';
      r.etapes.forEach(function (e, i) {
        h += '<article class="csr-card" data-line="' + e.ligne + '"><header>' + '<span class="csr-num">' + (i + 1) + '</span>' + phaseBadge(e) + '<span class="csr-line">Ligne ' + e.ligne + '</span></header>' +
          '<h4>' + e.titre + '</h4>' +
          (e.valeurs ? '<p class="csr-vals">💥 Au moment du plantage' + (e.scenario ? ' (saisies : ' + esc(e.scenario) + ')' : '') + ' — ' + e.valeurs + '</p>' : '') +
          '<div class="csr-why"><strong>Pourquoi ?</strong> ' + e.pourquoi + '</div>' +
          (e.comment ? '<div class="csr-how"><strong>Comment corriger :</strong> ' + e.comment + '</div>' : '') +
          diffBlock(e.avant, e.apres) +
          '<div class="csr-foot">' + (e.phase === 'execution' ? '<span class="csr-ok-tag">✔ Vérifié : le programme ne plante plus à cet endroit</span>' : '<span class="csr-ok-tag">✔ Cette erreur a disparu</span>') + lien(e.lien) + '</div></article>';
      });
    }
    if (r.restants.length) {
      h += '<h3 class="csr-h">✋ À corriger toi-même</h3>';
      r.restants.forEach(function (e) {
        h += '<article class="csr-card csr-todo" data-line="' + e.ligne + '"><header>' + phaseBadge(e) + '<span class="csr-line">Ligne ' + e.ligne + '</span></header><h4>' + e.titre + '</h4>' +
          (e.texte ? '<pre class="csr-code-line">' + hl(e.texte.trim()) + '</pre>' : '') +
          (e.valeurs ? '<p class="csr-vals">💥 ' + e.valeurs + '</p>' : '') +
          (e.horsSujet ? '<p class="csr-note">Ce n\'est pas une erreur « out of range », mais elle fait aussi planter le programme.</p>' : '') +
          '<div class="csr-why">' + (e.explication || '') + '</div>' + (e.correction ? '<div class="csr-how"><strong>Comment corriger :</strong> ' + e.correction + '</div>' : '') +
          (e.exemple && e.exemple.faux ? '<div class="csr-ex2"><div><div class="csr-diff-h">❌ Faux</div><pre>' + hl(e.exemple.faux) + '</pre></div><div><div class="csr-diff-h">✅ Juste</div><pre>' + hl(e.exemple.juste) + '</pre></div></div>' : '') +
          '<div class="csr-foot">' + lien(e.lien) + '</div></article>';
      });
    }
    if (r.risques.length) {
      h += '<h3 class="csr-h">🎲 Risques (pas de plantage pendant mes essais, mais ça peut arriver)</h3>';
      r.risques.forEach(function (e) {
        h += '<article class="csr-card csr-risk" data-line="' + e.ligne + '"><header><span class="csr-badge csr-b-risk">Piège · ' + esc(e.code) + '</span><span class="csr-line">Ligne ' + e.ligne + '</span></header><h4>' + esc(e.titre) + '</h4>' +
          '<div class="csr-why">' + (e.explication || '') + '</div>' + (e.correction ? '<div class="csr-how"><strong>Comment corriger :</strong> ' + e.correction + '</div>' : '') + '<div class="csr-foot">' + lien(e.lien) + '</div></article>';
      });
    }
    if (r.change) {
      var mod = {}; r.lignesModifiees.forEach(function (n) { mod[n] = 1; });
      h += '<h3 class="csr-h">📄 Ton code corrigé' + (r.ok ? '' : ' (en partie)') + '</h3>' +
        '<div class="csr-final"><pre>' + r.final.split('\n').map(function (l, i) { return '<span class="csr-fl' + (mod[i + 1] ? ' csr-chg' : '') + '"><span class="csr-ln">' + (i + 1) + '</span>' + (hl(l) || ' ') + '</span>'; }).join('') + '</pre></div>' +
        '<div class="csr-actions"><button type="button" class="csu-btn csr-copy">📋 Copier le code corrigé</button><button type="button" class="csu-btn csr-use">✏️ Mettre dans l\'éditeur</button>' +
        (G.CSTester ? '<button type="button" class="csu-btn csu-run csr-test">▶ Tester</button>' : '') + '</div>' +
        '<p class="csr-legend"><span class="csr-chg-demo"></span> lignes modifiées</p>';
    }
    out.innerHTML = h;
    var cp = out.querySelector('.csr-copy'), us = out.querySelector('.csr-use'), te = out.querySelector('.csr-test');
    if (cp) cp.addEventListener('click', function () { copyText(r.final, cp); });
    if (us) us.addEventListener('click', function () { ed.setValue(r.final, true); ed.clearLines(); out.innerHTML = '<div class="csr-msg csr-ok">✏️ Le code corrigé est dans l\'éditeur. Clique sur <strong>🩺 Trouver et réparer</strong> pour revérifier.</div>'; ed.focus(); });
    if (te) te.addEventListener('click', function () { G.CSTester.load(r.final, true); });
    ed.clearLines();
  }
  out.addEventListener('click', function (e) {
    var card = e.target.closest('.csr-card'); if (!card || e.target.closest('a,button')) return;
    var l = +card.getAttribute('data-line'); if (!l) return;
    ed.clearLines(); ed.setLine('error', l); ed.goTo(l, 1, false);
  });

  function run() {
    if (busy) return;
    busy = true; go.disabled = true; status.textContent = '⏳ Je compile et j\'exécute ton code…'; out.innerHTML = '';
    var entrees = inp.value.trim() ? inp.value.replace(/\r/g, '').split('\n') : null;
    var code = ed.getValue();
    setTimeout(function () {
      CS.repair(code, { inputs: entrees }).then(function (r) {
        last = r; render(r);
        status.textContent = '';
      }, function (err) {
        out.innerHTML = '<div class="csr-msg csr-warn">Le réparateur n\'a pas pu analyser ce code (' + esc(err && err.message) + ').</div>';
        status.textContent = '';
      }).then(function () { busy = false; go.disabled = false; });
    }, 30);
  }

  G.CSRepair = {
    load: function (code) {
      if (decodeURIComponent(location.hash.slice(1)) !== 'reparer') location.hash = 'reparer';
      setTimeout(function () { ed.setValue(code, true); host.scrollIntoView({ block: 'start' }); run(); }, 80);
    }
  };
})();
