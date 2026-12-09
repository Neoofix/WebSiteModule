/* =====================================================================
   Calculateur IP du module 117 — construit dans #ipCalc et #ipTrain
   JS pur, aucune ressource externe.
   ===================================================================== */
(function () {
  'use strict';

  /* ---------- Calculs (exposés pour les tests : window.M117Ip) ---------- */
  function parseIp(s) {
    var p = String(s).trim().split('.');
    if (p.length !== 4) return null;
    var n = 0;
    for (var i = 0; i < 4; i++) {
      if (!/^\d{1,3}$/.test(p[i])) return null;
      var v = +p[i];
      if (v > 255) return null;
      n = n * 256 + v;
    }
    return n >>> 0;
  }
  function toIp(n) {
    return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
  }
  function cidrToMask(c) { return c === 0 ? 0 : (0xFFFFFFFF << (32 - c)) >>> 0; }
  // Masque : "/24", "24" ou "255.255.255.0" → nombre de bits (ou -1 si invalide)
  function parseMask(s) {
    s = String(s).trim().replace(/^\//, '');
    if (/^\d{1,2}$/.test(s)) { var c = +s; return c >= 0 && c <= 32 ? c : -1; }
    var m = parseIp(s);
    if (m === null) return -1;
    for (var c2 = 0; c2 <= 32; c2++) if (cidrToMask(c2) === m) return c2;
    return -1;
  }
  function ipClass(ip) {
    var a = ip >>> 24;
    if (a === 0) return '— (0 : réservé)';
    if (a === 127) return '— (127 : localhost)';
    if (a <= 126) return 'A';
    if (a <= 191) return 'B';
    if (a <= 223) return 'C';
    if (a <= 239) return 'D (multicast)';
    return 'E (réservée)';
  }
  function ipKind(ip) {
    var a = ip >>> 24, b = (ip >>> 16) & 255;
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'Privée';
    if (a === 127) return 'Localhost (boucle locale)';
    if (a === 169 && b === 254) return 'APIPA (pas de serveur DHCP)';
    if (a >= 224 && a <= 239) return 'Multicast';
    if (a >= 240) return 'Réservée';
    if (a === 0) return 'Réservée (0.0.0.0/8)';
    return 'Publique';
  }
  function calc(ip, cidr) {
    var mask = cidrToMask(cidr);
    var net = (ip & mask) >>> 0;
    var bc = (net | (~mask >>> 0)) >>> 0;
    var hostBits = 32 - cidr;
    var r = { ip: ip, cidr: cidr, mask: mask, net: net, bc: bc, hostBits: hostBits };
    if (cidr === 32) { r.first = net; r.last = net; r.hosts = 1; }
    else if (cidr === 31) { r.first = net; r.last = bc; r.hosts = 2; }
    else { r.first = net + 1; r.last = bc - 1; r.hosts = Math.pow(2, hostBits) - 2; }
    r.role = cidr <= 30 ? (ip === net ? 'net' : ip === bc ? 'bc' : 'host') : 'host';
    return r;
  }
  function bin8(v) { var s = v.toString(2); while (s.length < 8) s = '0' + s; return s; }
  function binIp(n) { return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].map(bin8).join('.'); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '’'); }

  if (typeof window !== 'undefined') window.M117Ip = { parseIp: parseIp, parseMask: parseMask, calc: calc, toIp: toIp };
  if (typeof document === 'undefined') return;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  // Binaire avec la partie réseau mise en valeur
  function binSplit(n, cidr) {
    var b = binIp(n), out = '', bits = 0;
    for (var i = 0; i < b.length; i++) {
      var ch = b.charAt(i);
      if (ch === '.') { out += '.'; continue; }
      out += bits < cidr ? '<b class="ipc-net">' + ch + '</b>' : '<span class="ipc-host">' + ch + '</span>';
      bits++;
    }
    return out;
  }

  function resultHtml(r) {
    var role = r.role === 'net' ? '<p class="ipc-warn">Attention : cette adresse est l\'<strong>adresse du réseau</strong>, elle ne peut pas être donnée à un appareil.</p>'
      : r.role === 'bc' ? '<p class="ipc-warn">Attention : cette adresse est l\'<strong>adresse de broadcast</strong>, elle ne peut pas être donnée à un appareil.</p>' : '';
    var hostsTxt = r.cidr <= 30 ? '2<sup>' + r.hostBits + '</sup> − 2 = <strong>' + fmt(r.hosts) + '</strong>' : '<strong>' + r.hosts + '</strong> (cas spécial /' + r.cidr + ')';
    return role +
      '<table class="ipc-table">' +
      '<tr><th>Adresse</th><td>' + toIp(r.ip) + ' /' + r.cidr + '</td></tr>' +
      '<tr><th>Masque</th><td>' + toIp(r.mask) + ' (/' + r.cidr + ')</td></tr>' +
      '<tr><th>Adresse du réseau</th><td><strong>' + toIp(r.net) + '</strong></td></tr>' +
      '<tr><th>Broadcast</th><td><strong>' + toIp(r.bc) + '</strong></td></tr>' +
      '<tr><th>Première adresse</th><td>' + toIp(r.first) + '</td></tr>' +
      '<tr><th>Dernière adresse</th><td>' + toIp(r.last) + '</td></tr>' +
      '<tr><th>Hôtes utilisables</th><td>' + hostsTxt + '</td></tr>' +
      '<tr><th>Classe</th><td>' + ipClass(r.ip) + '</td></tr>' +
      '<tr><th>Type</th><td>' + ipKind(r.ip) + '</td></tr>' +
      '</table>' +
      '<p class="ipc-h">En binaire <span class="ipc-legend">(<b class="ipc-net">réseau</b> / <span class="ipc-host">hôte</span>)</span></p>' +
      '<pre class="console ipc-bin"><code>' +
      'Adresse  ' + binSplit(r.ip, r.cidr) + '\n' +
      'Masque   ' + binSplit(r.mask, r.cidr) + '\n' +
      'ET       ' + '─'.repeat(35) + '\n' +
      'Réseau   ' + binSplit(r.net, r.cidr) + '\n' +
      'Bcast    ' + binSplit(r.bc, r.cidr) +
      '</code></pre>';
  }

  /* ---------- Calculateur ---------- */
  var root = document.getElementById('ipCalc');
  if (root) {
    root.innerHTML =
      '<form class="ipc-form" autocomplete="off">' +
      '<label>Adresse IP<input class="ipc-in" name="ip" value="192.168.1.100" spellcheck="false" inputmode="decimal"></label>' +
      '<label>Masque<input class="ipc-in ipc-in-s" name="mask" value="/26" spellcheck="false" placeholder="/24 ou 255.255.255.0"></label>' +
      '<button type="submit" class="qz-btn qz-primary">Calculer</button>' +
      '</form><div class="ipc-out" aria-live="polite"></div>';
    var form = root.querySelector('form'), out = root.querySelector('.ipc-out');
    var run = function () {
      var raw = form.ip.value.trim(), mk = form.mask.value;
      var slash = raw.indexOf('/');
      if (slash >= 0) { mk = raw.slice(slash); raw = raw.slice(0, slash); form.ip.value = raw; form.mask.value = mk; }
      var ip = parseIp(raw), c = parseMask(mk);
      if (ip === null) { out.innerHTML = '<p class="ipc-err">Adresse IP invalide : 4 nombres de 0 à 255 séparés par des points (ex. 192.168.1.10).</p>'; return; }
      if (c < 0) { out.innerHTML = '<p class="ipc-err">Masque invalide : écris /0 à /32 ou un masque comme 255.255.255.0 (les 1 doivent être à gauche).</p>'; return; }
      out.innerHTML = resultHtml(calc(ip, c));
    };
    form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
    run();
  }

  /* ---------- Exercice au hasard ---------- */
  var tr = document.getElementById('ipTrain');
  if (tr) {
    var CIDRS = [8, 16, 24, 24, 24, 25, 26, 27, 28, 29, 30];
    var rnd = function (a, b) { return a + Math.floor(Math.random() * (b - a + 1)); };
    var cur = null;
    var nouveau = function () {
      var c = CIDRS[rnd(0, CIDRS.length - 1)], first = [10, 172, 192][rnd(0, 2)];
      var ip;
      do {
        var b = first === 10 ? rnd(0, 255) : first === 172 ? rnd(16, 31) : 168;
        ip = parseIp(first + '.' + b + '.' + rnd(0, 255) + '.' + rnd(1, 254));
        cur = calc(ip, c);
      } while (cur.role !== 'host');
      tr.querySelector('.ipc-q').innerHTML = 'Adresse <strong>' + toIp(ip) + ' /' + c + '</strong> (masque ' + toIp(cur.mask) + ').<br>Trouve : l\'adresse du réseau, le broadcast, la première et la dernière adresse, le nombre d\'hôtes.';
      tr.querySelector('.ipc-sol').innerHTML = '';
      tr.querySelector('[data-act="show"]').disabled = false;
    };
    tr.innerHTML = '<div class="qz-actions"><button type="button" class="qz-btn qz-primary" data-act="new">Nouvelle adresse</button>' +
      '<button type="button" class="qz-btn" data-act="show">Voir la solution</button></div>' +
      '<p class="ipc-q"></p><div class="ipc-sol" aria-live="polite"></div>';
    tr.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.getAttribute('data-act') === 'new') nouveau();
      else if (cur) { tr.querySelector('.ipc-sol').innerHTML = resultHtml(cur); b.disabled = true; }
    });
    nouveau();
  }
})();
