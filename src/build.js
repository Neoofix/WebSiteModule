// Construit les sites des modules (un seul fichier HTML par module, fonctionne sans internet)
// Utilisation :  node src/build.js          → tous les modules
//                node src/build.js M187     → un seul module
//
// Partagé par tous les modules : src/style.css et src/app.js
// Propre à chaque module (dossier source) : layout.html, chapitres/*.html, tools/*.js|*.css (optionnel)
const fs = require('fs');
const path = require('path');

const SHARED = __dirname;                 // src/
const ROOT = path.join(SHARED, '..');

// Liste des modules : code → dossier source (relatif à la racine du site)
const MODULES = {
  M319: 'src',
  M187: 'src-m187',
  M117: 'src-m117',
};

function decode(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
function escape(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Le contenu des balises <code> est écrit "brut" dans les sources : on l'échappe ici.
function escapeCode(html) {
  return html.replace(/<code([^>]*)>([\s\S]*?)<\/code>/g, (m, attrs, inner) => {
    let code = decode(inner);
    // retire la première ligne vide et l'indentation commune des blocs
    if (code.includes('\n')) {
      code = code.replace(/^\s*\n/, '').replace(/\s+$/, '');
      const lines = code.split('\n');
      const indents = lines.filter(l => l.trim()).map(l => l.match(/^[ \t]*/)[0].length);
      const min = indents.length ? Math.min(...indents) : 0;
      if (min > 0) code = lines.map(l => l.slice(min)).join('\n');
    }
    return `<code${attrs}>${escape(code)}</code>`;
  });
}

function buildModule(code, srcRel) {
  const SRC = path.join(ROOT, srcRel);
  const CHAP_DIR = path.join(SRC, 'chapitres');
  if (!fs.existsSync(path.join(SRC, 'layout.html'))) {
    console.log(`${code} : pas de ${srcRel}/layout.html, module ignoré`);
    return 0;
  }
  const files = fs.existsSync(CHAP_DIR) ? fs.readdirSync(CHAP_DIR).filter(f => f.endsWith('.html')).sort() : [];
  let chapters = '';
  for (const f of files) {
    chapters += `\n<!-- ===== ${f} ===== -->\n` + fs.readFileSync(path.join(CHAP_DIR, f), 'utf8') + '\n';
  }

  let html = fs.readFileSync(path.join(SRC, 'layout.html'), 'utf8');
  html = html.replace('<!--CHAPITRES-->', () => chapters);
  html = escapeCode(html);

  // --- Vérifications ---
  const errors = [];
  const ids = {};
  for (const m of html.matchAll(/\sid="([^"]+)"/g)) {
    ids[m[1]] = (ids[m[1]] || 0) + 1;
  }
  for (const [id, n] of Object.entries(ids)) if (n > 1) errors.push(`id en double : "${id}" (${n} fois)`);
  for (const m of html.matchAll(/<article\b([^>]*)>/g)) {
    if (!/data-title="/.test(m[1])) errors.push(`<article> sans data-title : ${m[0]}`);
    if (!/class="chapter"/.test(m[1])) errors.push(`<article> sans class="chapter" : ${m[0]}`);
  }
  const opens = (html.match(/<article\b/g) || []).length, closes = (html.match(/<\/article>/g) || []).length;
  if (opens !== closes) errors.push(`<article> ouverts ${opens} / fermés ${closes}`);
  const so = (html.match(/<section\b/g) || []).length, sc = (html.match(/<\/section>/g) || []).length;
  if (so !== sc) errors.push(`<section> ouverts ${so} / fermés ${sc}`);
  const po = (html.match(/<pre\b/g) || []).length, pc = (html.match(/<\/pre>/g) || []).length;
  if (po !== pc) errors.push(`<pre> ouverts ${po} / fermés ${pc}`);
  for (const m of html.matchAll(/href="#([^"]+)"/g)) {
    if (!ids[m[1]]) errors.push(`lien vers un id inexistant : #${m[1]}`);
  }

  // CSS / JS : partagés (src/style.css, src/app.js) + outils du module (tools/*.css, tools/*.js)
  const TOOLS = path.join(SRC, 'tools');
  const toolFiles = fs.existsSync(TOOLS) ? fs.readdirSync(TOOLS).sort() : [];
  let css = fs.readFileSync(path.join(SHARED, 'style.css'), 'utf8');
  for (const f of toolFiles.filter(f => f.endsWith('.css'))) css += `\n/* ===== tools/${f} ===== */\n` + fs.readFileSync(path.join(TOOLS, f), 'utf8');
  // Direction artistique (src/theme.css) en tout dernier : elle s'applique aussi aux outils
  if (fs.existsSync(path.join(SHARED, 'theme.css'))) css += '\n/* ===== theme.css ===== */\n' + fs.readFileSync(path.join(SHARED, 'theme.css'), 'utf8');
  let js = fs.readFileSync(path.join(SHARED, 'app.js'), 'utf8');
  for (const f of toolFiles.filter(f => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(TOOLS, f), 'utf8');
    try { new Function(src); } catch (e) { errors.push(`erreur de syntaxe JS dans tools/${f} : ${e.message}`); continue; }
    js += `\n;/* ===== tools/${f} ===== */\n` + src;
  }
  // "</script" dans le JS fermerait la balise <script> : on l'échappe
  js = js.replace(/<\/script/gi, '<\\/script');
  html = html.replace('/*STYLE*/', () => css).replace('/*SCRIPT*/', () => js);

  // --- Le site doit marcher SANS INTERNET : aucune ressource externe ni chargement réseau ---
  const offlineChecks = [
    [/\s(?:src|href|action)\s*=\s*["']?(?:https?:)?\/\//gi, 'lien/ressource externe (src/href vers internet)'],
    [/@import\s+url\(|url\(\s*["']?(?:https?:)?\/\//gi, 'CSS qui charge une ressource externe'],
    [/\bfetch\s*\(|XMLHttpRequest|\bimportScripts\s*\(|\bimport\s*\(|new\s+Worker\s*\(|\.wasm\b|WebSocket\s*\(|EventSource\s*\(/g, 'chargement réseau dans le JS (fetch, XHR, import, Worker, wasm…)'],
  ];
  for (const [re, what] of offlineChecks) {
    const m = html.match(re);
    if (m) errors.push(`HORS-LIGNE : ${what} → ${[...new Set(m)].slice(0, 5).join(' | ')}`);
  }

  // Chaque module est rangé dans modules/<CODE>/index.html ; l'index.html de la racine est l'accueil des modules
  const OUT_DIR = path.join(ROOT, 'modules', code);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), html, 'utf8');
  const nbCode = (html.match(/<pre/g) || []).length;
  console.log(`modules/${code}/index.html généré : ${files.length} fichiers, ${opens} chapitres, ${so} sujets, ${nbCode} blocs de code, ${(html.length / 1024).toFixed(0)} Ko`);
  if (errors.length) {
    console.log(`\nAVERTISSEMENTS (${code}) :\n - ` + errors.join('\n - ') + '\n');
  }
  return errors.length;
}

const wanted = process.argv[2] ? [process.argv[2].toUpperCase()] : Object.keys(MODULES);
let total = 0;
for (const code of wanted) {
  if (!MODULES[code]) { console.log(`Module inconnu : ${code} (connus : ${Object.keys(MODULES).join(', ')})`); total++; continue; }
  total += buildModule(code, MODULES[code]);
}
if (total) process.exitCode = 1;
