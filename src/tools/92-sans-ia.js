// Page « Comment ça marche : 0 IA » : preuves interactives (tout tourne dans le navigateur)
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var host = document.getElementById('sansIaProofs');
  if (!host) return;
  var CS = window.CS || {};

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function ko(n) { return (n / 1024).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' Ko'; }

  var proofs = [
    {
      titre: '1. Aucune connexion à internet',
      texte: 'Liste toutes les ressources que la page a chargées et cherche la moindre adresse externe (serveur, IA en ligne, bibliothèque sur internet).',
      run: function () {
        var ext = [];
        var res = (performance.getEntriesByType && performance.getEntriesByType('resource')) || [];
        res.forEach(function (r) {
          if (/^https?:/i.test(r.name) && r.name.indexOf(location.origin) !== 0) ext.push(r.name);
        });
        ['script[src]', 'link[href]', 'img[src]', 'iframe', 'audio[src]', 'video[src]', 'source[src]'].forEach(function (sel) {
          Array.prototype.forEach.call(document.querySelectorAll(sel), function (el) {
            var u = el.getAttribute('src') || el.getAttribute('href') || '';
            if (/^(https?:)?\/\//i.test(u)) ext.push(u);
          });
        });
        var nbScripts = document.querySelectorAll('script').length;
        var nbExtScripts = document.querySelectorAll('script[src]').length;
        return {
          ok: ext.length === 0,
          html: '<p><strong>' + ext.length + ' ressource externe</strong> chargée. ' + nbScripts + ' bloc(s) de script, dont <strong>' + nbExtScripts +
            ' chargé(s) depuis un fichier ou internet</strong> : tout le code est écrit directement dans <code>index.html</code>.</p>' +
            (ext.length ? '<p>Trouvé : ' + ext.map(esc).join(', ') + '</p>' :
              '<p>Le site ne contacte donc aucun serveur, et encore moins une IA en ligne.</p>')
        };
      }
    },
    {
      titre: '2. Même question → toujours la même réponse',
      texte: "Pose 100 fois la même demande à l'assistant, et demande 100 fois l'explication et l'analyse d'un programme, puis compare les réponses.",
      run: function () {
        if (!CS.assist || !CS.analyze) return { ok: false, html: '<p>Modules non chargés.</p>' };
        var q = 'un tableau de 5 entiers au hasard entre 1 et 50 et afficher le plus grand';
        var prog = 'int total = 0;\nfor (int i = 1; i <= 10; i++)\n{\n    total += i;\n}\nConsole.WriteLine($"Total : {total}");';
        function snap() {
          var a = CS.assist(q);
          var r = CS.analyze(prog);
          var e = CS.explain ? CS.explain(r.ast, prog) : null;
          return JSON.stringify([a.interpretation, a.resultats.map(function (x) { return [x.titre, x.code, x.score]; }),
            r.diagnostics, e && e.resume, e && e.etapes.map(function (s) { return s.html; })]);
        }
        var t0 = performance.now(), first = snap(), same = 1, N = 100;
        for (var i = 1; i < N; i++) if (snap() === first) same++;
        var ms = performance.now() - t0;
        return {
          ok: same === N,
          html: '<p><strong>' + same + ' réponses identiques sur ' + N + '</strong> (au caractère près), calculées en ' + Math.round(ms) + ' ms.</p>' +
            '<p>Demande testée : « ' + esc(q) + ' ». Un algorithme est <em>déterministe</em> : avec les mêmes données, il refait exactement le même calcul.</p>'
        };
      }
    },
    {
      titre: '3. La taille du site',
      texte: 'Mesure la taille de tout le site (textes, outils, moteur C#, assistant) et la compare à celle d\'un modèle d\'IA.',
      run: function () {
        var total = document.documentElement.outerHTML.length;
        var scripts = 0;
        Array.prototype.forEach.call(document.querySelectorAll('script'), function (s) { scripts += s.textContent.length; });
        return {
          ok: true,
          html: '<p>Tout le site fait environ <strong>' + ko(total) + '</strong>, dont ' + ko(scripts) + ' de code JavaScript lisible.</p>' +
            '<p>Un modèle de langage capable de comprendre le français pèse au minimum des <strong>centaines de mégaoctets</strong>, en général <strong>plusieurs gigaoctets</strong> (des milliards de nombres). Il ne pourrait pas tenir dans ce fichier.</p>'
        };
      }
    },
    {
      titre: '4. Voir comment l\'assistant décide',
      texte: "Écris une demande : tu vois chaque étape de l'algorithme (fautes corrigées, nombres trouvés, mots-clés comptés, score de chaque recette).",
      input: 'je veux une bouckle for qui tourne 7 fois',
      run: function (val) {
        if (!CS.assist || !CS._assistParams) return { ok: false, html: '<p>Modules non chargés.</p>' };
        var p = CS._assistParams(val);
        var a = CS.assist(val);
        var kw = Object.keys(p.c || {});
        var h = '<ol class="sia-steps">';
        h += '<li><strong>Texte nettoyé</strong> (minuscules, sans accents) : <code>' + esc((p.s || '').trim()) + '</code></li>';
        h += '<li><strong>Fautes corrigées</strong> (distance de Levenshtein) : ' +
          ((p.corrections || []).length ? p.corrections.map(function (c) { return '<code>' + esc(c[0]) + '</code> → <code>' + esc(c[1]) + '</code>'; }).join(', ') : 'aucune') + '</li>';
        h += '<li><strong>Nombres trouvés</strong> : ' + ((p.nums || []).length ? p.nums.map(function (n) { return '<code>' + esc(n) + '</code>'; }).join(', ') : 'aucun') + '</li>';
        h += '<li><strong>Mots-clés reconnus</strong> (avec leur poids) : ' + (kw.length ? kw.map(function (k) { return '<code>' + esc(k) + ' ×' + p.c[k] + '</code>'; }).join(' ') : 'aucun') + '</li>';
        if (a.compris) {
          h += '<li><strong>Recettes les mieux notées</strong> (sur ' + (CS.assistRecipes ? CS.assistRecipes.length : '?') + ') :<div class="table-wrap"><table><tr><th>Recette</th><th>Score</th></tr>' +
            a.resultats.map(function (r, i) { return '<tr><td>' + (i === 0 ? '🏆 ' : '') + esc(r.titre) + ' <small>(' + esc(r.id || '') + ')</small></td><td>' + esc(Math.round(r.score * 10) / 10) + '</td></tr>'; }).join('') +
            '</table></div></li>';
          h += '<li><strong>Résultat</strong> : ' + esc(a.interpretation) + '</li>';
        } else {
          h += '<li><strong>Résultat</strong> : aucune recette n\'a assez de points → « je n\'ai pas compris ». Il n\'invente rien.</li>';
        }
        if (a.nonPrisEnCompte && a.nonPrisEnCompte.length) h += '<li><strong>Non pris en compte</strong> : ' + a.nonPrisEnCompte.map(esc).join(', ') + '</li>';
        h += '</ol>';
        return { ok: true, html: h };
      }
    },
    {
      titre: '5. Toutes les règles se comptent',
      texte: 'Un algorithme a un nombre fini de règles, écrites dans le code. Les voici, comptées en direct.',
      run: function () {
        var fam = {};
        (CS.assistRecipes || []).forEach(function (r) { fam[r.famille] = (fam[r.famille] || 0) + 1; });
        var codes = CS.diagnosticCodes ? CS.diagnosticCodes().length : '?';
        return {
          ok: true,
          html: '<ul>' +
            '<li><strong>' + (CS.assistRecipes ? CS.assistRecipes.length : '?') + ' recettes</strong> dans l\'assistant : ' +
            Object.keys(fam).map(function (f) { return esc(f) + ' (' + fam[f] + ')'; }).join(', ') + '.</li>' +
            '<li><strong>' + codes + ' codes d\'erreur</strong> expliqués dans le catalogue (de <code>' + esc(CS.diagnosticCodes ? CS.diagnosticCodes()[0] : '') + '</code> à <code>' + esc(CS.diagnosticCodes ? CS.diagnosticCodes().slice(-1)[0] : '') + '</code>).</li>' +
            '<li><strong>51 règles de pièges</strong> (codes <code>L001</code> à <code>L059</code>) dans le détecteur.</li>' +
            '<li><strong>' + (CS.KEYWORDS ? (CS.KEYWORDS.length || Object.keys(CS.KEYWORDS).length) : '?') + ' mots-clés C#</strong> connus par le lexer.</li>' +
            '</ul><p>Il n\'y a rien d\'autre : pas de « boîte noire ».</p>'
        };
      }
    },
    {
      titre: '6. Il n\'invente pas',
      texte: "Pose des questions qui n'ont rien à voir avec le C# du cours : un algorithme ne peut répondre qu'avec ses règles.",
      run: function () {
        if (!CS.assist) return { ok: false, html: '<p>Modules non chargés.</p>' };
        var qs = ['écris un poème sur la mer', 'quelle est la capitale de la France', 'raconte-moi une blague'];
        var rows = qs.map(function (q) {
          var a = CS.assist(q);
          return '<tr><td>« ' + esc(q) + ' »</td><td>' + (a.compris
            ? 'Recette la plus proche parmi les ' + (CS.assistRecipes ? CS.assistRecipes.length : '') + ' : « ' + esc(a.interpretation) + ' » (du code C#, pas de réponse à la question)'
            : '« Je n\'ai pas compris »') + '</td></tr>';
        }).join('');
        return { ok: true, html: '<div class="table-wrap"><table><tr><th>Question</th><th>Réponse de l\'assistant</th></tr>' + rows + '</table></div>' +
          '<p>Une IA aurait écrit un poème, répondu « Paris » ou raconté une blague. L\'assistant, lui, ne peut <strong>que</strong> dire qu\'il n\'a pas compris ou choisir une de ses recettes de code : il n\'a aucune règle pour inventer un texte.</p>' };
      }
    }
  ];

  host.innerHTML = proofs.map(function (p, i) {
    return '<div class="sia-proof" data-i="' + i + '">' +
      '<div class="sia-head"><strong>' + esc(p.titre) + '</strong></div>' +
      '<p class="sia-desc">' + esc(p.texte) + '</p>' +
      (p.input ? '<input type="text" class="sia-input" value="' + esc(p.input).replace(/"/g, '&quot;') + '" spellcheck="false">' : '') +
      '<button type="button" class="sia-run">▶ Lancer la preuve</button>' +
      '<div class="sia-out" hidden></div></div>';
  }).join('');

  host.addEventListener('click', function (e) {
    var b = e.target.closest('.sia-run'); if (!b) return;
    var box = b.closest('.sia-proof'), p = proofs[+box.getAttribute('data-i')];
    var out = box.querySelector('.sia-out'), inp = box.querySelector('.sia-input');
    var r;
    try { r = p.run(inp ? inp.value : undefined); } catch (err) { r = { ok: false, html: '<p>Erreur pendant le test : ' + esc(err.message) + '</p>' }; }
    out.hidden = false;
    out.className = 'sia-out ' + (r.ok ? 'ok' : 'ko');
    out.innerHTML = r.html;
  });
  host.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.classList.contains('sia-input')) e.target.closest('.sia-proof').querySelector('.sia-run').click();
  });
})();
