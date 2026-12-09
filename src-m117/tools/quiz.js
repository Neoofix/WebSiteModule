/* =====================================================================
   Quiz du module 117 — construit dans #quizApp (onglet Entraînement)
   JS pur (ES2017), aucune ressource externe. Meilleurs scores : localStorage.
   ===================================================================== */
(function () {
  'use strict';

  /* ---------------------------------------------------------------
     Chapitres du cours (ids des <article> de l'onglet Cours)
     --------------------------------------------------------------- */

  var CHAPS = [
    { id: 'reseaux', titre: 'Les réseaux' },
    { id: 'composants', titre: 'Les composants' },
    { id: 'services', titre: 'Les services réseau' },
    { id: 'topologies', titre: 'Topologies des réseaux' },
    { id: 'osi', titre: 'Modèle OSI et TCP/IP' },
    { id: 'cables', titre: 'Les câbles' },
    { id: 'plans', titre: 'Plans et documentation' },
    { id: 'planification', titre: 'Planification' },
    { id: 'adressage-ip', titre: 'Adressage IP' },
    { id: 'sous-reseaux', titre: 'Masques de sous-réseau' }
  ];

  /* ---------------------------------------------------------------
     Banque de questions
     Q  : choix unique   (a = choix, r = index de la bonne réponse)
     M  : choix multiple (r = tableau des index corrects)
     VF : vrai / faux    (r = true / false)
     O  : remettre dans l'ordre (a = étapes dans le BON ordre)
     e = explication, x = numéro d'exercice lié (optionnel)
     --------------------------------------------------------------- */
  var BANK = [];
  function Q(c, q, a, r, e, x) { BANK.push({ c: c, t: 'qcm', q: q, a: a, r: r, e: e, x: x }); }
  function M(c, q, a, r, e, x) { BANK.push({ c: c, t: 'multi', q: q, a: a, r: r, e: e, x: x }); }
  function VF(c, q, r, e, x) { BANK.push({ c: c, t: 'vf', q: q, a: ['Vrai', 'Faux'], r: r, e: e, x: x }); }
  function O(c, q, a, e, x) { BANK.push({ c: c, t: 'ordre', q: q, a: a, e: e, x: x }); }

  /* ===== 1. Les réseaux ===== */
  var C = 'reseaux';
  Q(C, 'Quel est le but principal d\'un réseau informatique ?',
    ['Transférer des données et partager des ressources', 'Augmenter la vitesse du processeur', 'Remplacer les sauvegardes', 'Protéger un PC contre les virus'], 0,
    'Un réseau relie des appareils pour échanger des données et partager des ressources (serveurs, imprimantes, internet).', 1);
  Q(C, 'Que désigne le terme « networking » ?',
    ['La mise en œuvre des outils qui relient les ressources', 'L\'ensemble des câbles du bâtiment', 'Un réseau sans fil', 'Le protocole Ethernet'], 0,
    'Network = l\'infrastructure ; networking = la mise en réseau, le travail de mise en œuvre.');
  M(C, 'Quels sont des avantages d\'un réseau ? (plusieurs réponses)',
    ['Diminution des coûts', 'Disponibilité des données', 'Standardisation des applications', 'Plus besoin de sauvegarde'], [0, 1, 2],
    'Coûts réduits, données disponibles partout, applications standardisées, communication plus efficace. Les sauvegardes restent indispensables.');
  Q(C, 'Dans un réseau poste à poste (peer-to-peer)…',
    ['chaque machine partage ses propres ressources, sans serveur dédié', 'un serveur central fournit tous les services', 'les données sont toujours centralisées', 'la sécurité est maximale'], 0,
    'Pas de serveur dédié : simple mais peu sécurisé, données éparpillées.', 1);
  VF(C, 'Dans une architecture client-serveur, les données sont centralisées sur un serveur.', true,
    'Vrai : le réseau est organisé autour d\'un serveur qui fournit les services aux clients.');
  Q(C, 'Un talkie-walkie fonctionne en mode…',
    ['Half-duplex', 'Simplex', 'Full-duplex', 'Broadcast'], 0,
    'Bidirectionnel alterné : on parle chacun son tour.', 1);
  Q(C, 'Le téléphone fonctionne en mode…',
    ['Full-duplex', 'Half-duplex', 'Simplex', 'Multicast'], 0,
    'Bidirectionnel simultané : les deux personnes peuvent parler en même temps.', 1);
  Q(C, 'Une émission de radio FM est un exemple de communication…',
    ['Simplex', 'Half-duplex', 'Full-duplex', 'Peer-to-peer'], 0,
    'Unidirectionnelle : l\'émetteur envoie, l\'auditeur reçoit.', 1);
  Q(C, 'Quel type de réseau relie une montre connectée à un smartphone ?',
    ['PAN', 'LAN', 'MAN', 'WAN'], 0,
    'Personal Area Network : quelques mètres, appareils personnels.', 1);
  Q(C, 'Quel type de réseau couvre un pays ou un continent ?',
    ['WAN', 'LAN', 'MAN', 'PAN'], 0,
    'Wide Area Network : exploité par des opérateurs (ATM, SDH, MPLS…).', 1);
  Q(C, 'Quel type de réseau correspond à une ville ?',
    ['MAN', 'LAN', 'GAN', 'PAN'], 0,
    'Metropolitan Area Network : réseau urbain géré par un opérateur.', 1);
  Q(C, 'Internet est un…',
    ['GAN', 'LAN', 'MAN', 'PAN'], 0,
    'Global Area Network : relie les WAN entre eux par câbles sous-marins et satellites.', 1);
  O(C, 'Classe ces réseaux du plus petit au plus grand.',
    ['PAN', 'LAN', 'MAN', 'WAN', 'GAN'],
    'PAN < LAN < MAN < WAN < GAN.', 1);
  Q(C, 'Quelle norme est la plus répandue pour les réseaux locaux filaires ?',
    ['Ethernet', 'ATM', 'GSM', 'WiMax'], 0,
    'Le LAN utilise presque toujours Ethernet (et le wifi pour le sans-fil).');
  Q(C, 'Comment s\'appelle un réseau local sans fil ?',
    ['WLAN', 'WAN', 'MAN', 'SAN'], 0,
    'Wireless LAN. Attention : le WAN est un réseau étendu, pas un réseau sans fil.');
  Q(C, 'Quelle technologie fait passer internet par les prises électriques ?',
    ['Le CPL', 'L\'ADSL', 'Le WiMax', 'La fibre'], 0,
    'Courant porteur en ligne (Powerline).');

  /* ===== 2. Les composants ===== */
  C = 'composants';
  Q(C, 'Quel appareil relie les PC d\'un même réseau local et envoie les données au bon port ?',
    ['Le switch', 'Le routeur', 'Le modem', 'Le NAS'], 0,
    'Le switch connaît l\'adresse MAC de chaque appareil branché sur ses ports.', 2);
  Q(C, 'Quel appareil relie des réseaux différents et sert de passerelle par défaut ?',
    ['Le routeur', 'Le switch', 'Le hub', 'Le point d\'accès'], 0,
    'Le routeur fait circuler les données entre réseaux grâce aux adresses IP.', 2);
  Q(C, 'Sur quelle adresse se base un switch pour transmettre les trames ?',
    ['L\'adresse MAC', 'L\'adresse IP', 'Le port TCP', 'Le nom DNS'], 0,
    'Le switch travaille à la couche 2 et tient une table d\'adresses MAC.');
  Q(C, 'Pourquoi le hub a-t-il été remplacé par le switch ?',
    ['Le hub renvoie tout sur tous les ports, ce qui crée collisions et lenteur', 'Le hub est trop cher', 'Le hub ne supporte pas l\'IP', 'Le hub ne fonctionne qu\'en wifi'], 0,
    'Le switch n\'envoie qu\'au bon port, en full-duplex.', 2);
  Q(C, 'Que permet un VLAN ?',
    ['Découper un switch en plusieurs réseaux séparés', 'Relier deux bâtiments par radio', 'Chiffrer les données sur internet', 'Stocker des fichiers'], 0,
    'Virtual LAN : plusieurs réseaux logiques isolés sur le même switch physique.');
  Q(C, 'Quel appareil permet aux appareils sans fil de rejoindre le réseau filaire ?',
    ['Le point d\'accès (WAP)', 'Le patch panel', 'Le SAN', 'Le routeur seul'], 0,
    'Le Wireless Access Point est relié au switch et diffuse un SSID.', 2);
  Q(C, 'Quelle est la limite principale du CPL (Powerline) ?',
    ['Il ne fonctionne que sur le même réseau électrique', 'Il ne fonctionne qu\'en simplex', 'Il nécessite de la fibre', 'Il ne transporte que la voix'], 0,
    'Le signal est superposé au courant : il reste dans le même circuit électrique.', 2);
  Q(C, 'Comment le CPL transporte-t-il les données ?',
    ['En superposant un signal haute fréquence et faible énergie au courant électrique', 'Par des ondes radio', 'Par la lumière', 'Par la ligne téléphonique'], 0,
    'Un signal de plus haute fréquence est ajouté au 50 Hz du secteur.');
  M(C, 'Quels protocoles un NAS utilise-t-il pour partager des fichiers ? (plusieurs réponses)',
    ['SMB / CIFS', 'NFS', 'AFP', 'DHCP'], [0, 1, 2],
    'SMB (Windows), NFS (Linux), AFP (anciens Mac). DHCP distribue des adresses IP.');
  Q(C, 'Quelle solution de stockage est la plus adaptée à une PME avec peu de budget ?',
    ['Un NAS', 'Un SAN', 'Un mainframe', 'Un switch de niveau 3'], 0,
    'Le NAS est simple et peu cher, avec RAID et sauvegardes intégrées.', 2);
  Q(C, 'Qu\'est-ce qu\'un SAN ?',
    ['Un réseau haut débit qui relie des serveurs à un stockage partagé vu comme des disques locaux', 'Un boîtier de disques pour la maison', 'Un point d\'accès wifi', 'Un service de nom de domaine'], 0,
    'Storage Area Network : réservé aux grandes entreprises et datacenters.', 2);
  VF(C, 'Un NAS partage des fichiers, alors qu\'un SAN présente aux serveurs des disques (blocs).', true,
    'Vrai : NAS = fichiers pour les utilisateurs ; SAN = blocs pour les serveurs.');
  VF(C, 'Un switch de niveau 3 peut router entre plusieurs réseaux IP.', true,
    'Vrai : il combine fonctions de switch et de routeur (couche 3).');

  /* ===== 3. Les services réseau ===== */
  C = 'services';
  Q(C, 'Quel service attribue automatiquement une adresse IP aux appareils ?',
    ['DHCP', 'DNS', 'VPN', 'Proxy'], 0,
    'Dynamic Host Configuration Protocol : IP, masque, passerelle et DNS.', 3);
  Q(C, 'Comment s\'appelle la durée pendant laquelle une adresse DHCP est prêtée ?',
    ['Le bail', 'Le pool', 'Le TTL', 'La session'], 0,
    'Le bail (lease) est renouvelé tant que l\'appareil reste connecté.');
  O(C, 'Remets dans l\'ordre les 4 messages d\'un échange DHCP.',
    ['Discover', 'Offer', 'Request', 'Ack'],
    'DORA : le client cherche, le serveur propose, le client demande, le serveur confirme.', 3);
  Q(C, 'Que fait le DNS ?',
    ['Il traduit un nom de domaine en adresse IP', 'Il distribue des adresses IP', 'Il chiffre les connexions', 'Il bloque les sites interdits'], 0,
    'C\'est l\'annuaire du réseau : www.exemple.ch → adresse IP.', 3);
  Q(C, 'Un employé en télétravail veut accéder au serveur de l\'entreprise de façon sécurisée. Quel service ?',
    ['Un VPN', 'Un proxy', 'Un DNS', 'Un hub'], 0,
    'Le VPN crée un tunnel chiffré à travers internet.', 3);
  M(C, 'Quelles sont des fonctions d\'un proxy ? (plusieurs réponses)',
    ['Filtrer le contenu web', 'Journaliser les requêtes', 'Authentifier les utilisateurs', 'Attribuer les adresses IP'], [0, 1, 2],
    'Le proxy est un intermédiaire web. L\'attribution d\'adresses est le rôle du DHCP.', 3);
  Q(C, 'Sur quels critères un pare-feu filtre-t-il le trafic ?',
    ['Adresses IP, ports, protocoles', 'Couleur des câbles', 'Nom de l\'utilisateur Windows uniquement', 'Taille de l\'écran'], 0,
    'Le pare-feu applique des règles entre zones (internet / réseau interne).', 3);
  VF(C, 'Un pare-feu peut être un logiciel ou un appareil matériel.', true,
    'Vrai : pare-feu Windows (logiciel) ou boîtier dédié (matériel).');
  Q(C, 'Microsoft 365 utilisé par une entreprise est un exemple de…',
    ['SaaS', 'IaaS', 'PaaS', 'SAN'], 0,
    'Software as a Service : on utilise le logiciel, le fournisseur gère tout.', 3);
  Q(C, 'Si un site s\'ouvre avec son adresse IP mais pas avec son nom, quel service pose problème ?',
    ['Le DNS', 'Le DHCP', 'Le VPN', 'Le switch'], 0,
    'Le réseau fonctionne, mais la traduction nom → IP échoue.', 11);

  /* ===== 4. Topologies ===== */
  C = 'topologies';
  Q(C, 'Que décrit la topologie physique ?',
    ['La façon dont les appareils sont physiquement connectés', 'Le chemin logique des données', 'Les adresses IP utilisées', 'Les applications installées'], 0,
    'Câbles, emplacement et type de matériel.', 4);
  Q(C, 'Que décrit la topologie logique ?',
    ['La façon dont les données circulent dans le réseau', 'Les marques des switchs', 'La longueur des câbles', 'La position des prises murales'], 0,
    'Une vue de haut niveau des flux, chemins et interconnexions.', 4);
  Q(C, 'Dans quelle topologie tous les postes sont-ils reliés à un switch central ?',
    ['Étoile', 'Bus', 'Anneau', 'Maillée'], 0,
    'C\'est la topologie de presque tous les LAN actuels.', 4);
  Q(C, 'Dans une topologie en étoile, que se passe-t-il si le switch tombe en panne ?',
    ['Tous les postes qui y sont branchés sont coupés', 'Seul un poste est coupé', 'Rien, le trafic passe par un autre chemin', 'Le réseau passe en wifi'], 0,
    'Le switch central est un point unique de défaillance.', 4);
  Q(C, 'Quelle topologie utilise un seul câble partagé par tous les postes ?',
    ['Bus', 'Étoile', 'Anneau', 'Maillée'], 0,
    'Avec CSMA/CD pour gérer les collisions.', 4);
  Q(C, 'Quelle méthode gère les collisions sur un bus Ethernet ?',
    ['CSMA/CD', 'DHCP', 'NAT', 'DORA'], 0,
    'Écouter avant d\'émettre, détecter les collisions, réessayer plus tard.');
  Q(C, 'Dans quelle topologie les éléments sont-ils sur une boucle fermée ?',
    ['Anneau', 'Bus', 'Étoile', 'Arbre'], 0,
    'Chaque poste est atteignable par les deux côtés.', 4);
  Q(C, 'Quel est le principal avantage de la topologie maillée ?',
    ['La tolérance de panne grâce à plusieurs chemins', 'Son prix très bas', 'Elle utilise un seul câble', 'Elle ne nécessite aucun switch'], 0,
    'Si un lien casse, un autre chemin prend le relais. Inconvénient : le coût.', 4);
  M(C, 'Quels sont les 3 niveaux de switchs d\'un réseau hiérarchique ? (plusieurs réponses)',
    ['Core', 'Distribution', 'Access', 'Broadcast'], [0, 1, 2],
    'Cœur, distribution, accès.');
  O(C, 'Remets dans l\'ordre les étapes pour créer un diagramme réseau.',
    ['Inventorier le matériel', 'Faire un brouillon', 'Placer les symboles', 'Regrouper les formes', 'Ajouter les connexions'],
    'On place d\'abord les symboles sans se soucier des connexions, qu\'on ajoute à la fin.', 4);
  VF(C, 'Il est conseillé de mettre toutes les informations dans un seul grand diagramme.', false,
    'Faux : plusieurs diagrammes sont plus lisibles, compréhensibles et faciles à mettre à jour.');
  Q(C, 'Quel logiciel permet de simuler un réseau avec du matériel Cisco virtuel ?',
    ['Cisco Packet Tracer', 'Microsoft Word', 'Wireshark', 'Excel'], 0,
    'Packet Tracer et GNS3 sont des simulateurs ; Visio et draw.io servent à dessiner.');
  Q(C, 'Dans les symboles Cisco, un cylindre avec 4 flèches en croix représente…',
    ['Un routeur', 'Un switch', 'Un serveur', 'Un pare-feu'], 0,
    'Le routeur Cisco est un cylindre ; le switch est un pavé avec des flèches.');

  /* ===== 5. Modèle OSI ===== */
  C = 'osi';
  Q(C, 'Combien de couches compte le modèle OSI ?',
    ['7', '4', '5', '8'], 0,
    'Physique, Liaison, Réseau, Transport, Session, Présentation, Application.', 5);
  O(C, 'Remets les couches OSI dans l\'ordre, de 1 à 7.',
    ['Physique', 'Liaison de données', 'Réseau', 'Transport', 'Session', 'Présentation', 'Application'],
    '« Pour Le Réseau Tout Se Passe Automatiquement ».', 5);
  Q(C, 'À quelle couche OSI travaille un switch ?',
    ['Couche 2 — Liaison', 'Couche 1 — Physique', 'Couche 3 — Réseau', 'Couche 4 — Transport'], 0,
    'Il lit les adresses MAC.', 5);
  Q(C, 'À quelle couche OSI travaille un routeur ?',
    ['Couche 3 — Réseau', 'Couche 2 — Liaison', 'Couche 4 — Transport', 'Couche 7 — Application'], 0,
    'Il lit les adresses IP pour choisir la route.', 5);
  Q(C, 'À quelle couche se trouvent les numéros de port TCP et UDP ?',
    ['Couche 4 — Transport', 'Couche 3 — Réseau', 'Couche 5 — Session', 'Couche 2 — Liaison'], 0,
    'Le transport gère la communication de bout en bout entre applications.', 5);
  Q(C, 'Le chiffrement et la compression des données relèvent de la couche…',
    ['Présentation (6)', 'Session (5)', 'Transport (4)', 'Physique (1)'], 0,
    'La couche présentation met en forme les données.', 5);
  Q(C, 'Un câble débranché est un problème de quelle couche ?',
    ['Physique (1)', 'Réseau (3)', 'Transport (4)', 'Application (7)'], 0,
    'En dépannage, on commence par la couche physique.', 5);
  Q(C, 'Quelle couche est la plus proche de l\'utilisateur ?',
    ['Application (7)', 'Physique (1)', 'Session (5)', 'Réseau (3)'], 0,
    'Navigateur, messagerie, FTP…', 5);
  Q(C, 'Combien de couches compte le modèle TCP/IP ?',
    ['4', '7', '5', '3'], 0,
    'Application, Transport, Internet, Accès au réseau.', 5);
  Q(C, 'Quelle couche TCP/IP regroupe les couches OSI Application, Présentation et Session ?',
    ['Application', 'Transport', 'Internet', 'Accès au réseau'], 0,
    'Les applications gèrent elles-mêmes présentation et session.');
  Q(C, 'Quelle couche TCP/IP correspond à la couche Réseau d\'OSI ?',
    ['Internet', 'Transport', 'Application', 'Accès au réseau'], 0,
    'C\'est la couche de l\'adresse IP.');
  O(C, 'Remets dans l\'ordre les PDU lors de l\'envoi (encapsulation).',
    ['Message (données)', 'Segment', 'Paquet', 'Trame', 'Bits'],
    'Chaque couche ajoute son en-tête autour des données.', 5);
  Q(C, 'Comment s\'appelle le processus où chaque couche ajoute un en-tête aux données ?',
    ['L\'encapsulation', 'La désencapsulation', 'Le routage', 'La compression'], 0,
    'À la réception, on retire les en-têtes : désencapsulation.');
  Q(C, 'Quel protocole établit une connexion et renvoie les paquets perdus ?',
    ['TCP', 'UDP', 'IP', 'ARP'], 0,
    'TCP est fiable : poignée de main, accusés de réception, renvoi.', 5);
  Q(C, 'Quel protocole est privilégié pour un appel vidéo ou un jeu en ligne ?',
    ['UDP', 'TCP', 'FTP', 'SMTP'], 0,
    'UDP privilégie la vitesse : mieux vaut perdre une image que tout ralentir.', 5);
  VF(C, 'UDP est plus fiable que TCP.', false,
    'Faux : UDP est plus rapide mais ne renvoie pas les données perdues.');
  Q(C, 'Quel est le port par défaut de HTTPS ?',
    ['443', '80', '22', '53'], 0,
    'HTTP = 80, HTTPS = 443, SSH = 22, DNS = 53.');
  Q(C, 'Quel est le port de SSH ?',
    ['22', '21', '25', '3389'], 0,
    'FTP 21, SMTP 25, RDP 3389.');

  /* ===== 6. Les câbles ===== */
  C = 'cables';
  Q(C, 'Combien de paires torsadées contient un câble Ethernet RJ45 ?',
    ['4', '2', '8', '1'], 0,
    '8 fils regroupés en 4 paires.', 6);
  Q(C, 'Quelle est la longueur maximale d\'un câble Ethernet en cuivre ?',
    ['100 m', '50 m', '500 m', '1 km'], 0,
    'Valable de 10Base-T à 10GBase-T.', 6);
  Q(C, 'Que signifie « 1000Base-T » ?',
    ['1000 Mbit/s sur paire torsadée', '1000 m sur fibre', '1000 utilisateurs maximum', '1000 MHz de bande passante'], 0,
    'Gigabit Ethernet, norme IEEE 802.3ab.', 6);
  Q(C, 'Quelle catégorie de câble choisir pour du 10 Gbit/s sur 100 m ?',
    ['Cat6a', 'Cat5e', 'Cat5', 'Cat3'], 0,
    'Cat6a : 500 MHz, 10 Gbit/s sur 100 m.', 6);
  Q(C, 'Quelle est la fréquence d\'un câble Cat6 ?',
    ['250 MHz', '100 MHz', '500 MHz', '1000 MHz'], 0,
    'Cat5e 100 MHz, Cat6 250 MHz, Cat6a 500 MHz, Cat7 600 MHz, Cat7a 1000 MHz.');
  Q(C, 'Pourquoi utiliser un câble blindé (STP) ?',
    ['Pour se protéger des interférences électromagnétiques', 'Parce qu\'il est moins cher', 'Pour dépasser 1 km', 'Pour brancher de la fibre'], 0,
    'Le blindage métallique protège des perturbations (ateliers, moteurs).', 6);
  VF(C, 'Plus la torsion des paires est serrée, meilleure est la transmission.', true,
    'Vrai : la torsion annule les perturbations.');
  Q(C, 'Quelle fibre choisir pour relier deux bâtiments à 10 km ?',
    ['Monomode', 'Multimode OM1', 'Multimode OM3', 'Câble Cat7'], 0,
    'Au-delà de 5 km, seule la monomode convient.', 6);
  VF(C, 'Une fibre monomode peut être raccordée à une fibre multimode.', false,
    'Faux : elles ne sont pas compatibles.', 6);
  Q(C, 'Que signifie « OM » dans OM3 ?',
    ['Optical Multimode', 'Optical Monomode', 'Open Media', 'Over Metal'], 0,
    'OM = multimode, OS = single mode (monomode).');
  Q(C, 'Quel est le diamètre du cœur d\'une fibre monomode ?',
    ['9 µm', '50 µm', '62,5 µm', '125 µm'], 0,
    '9/125 µm : 9 µm de cœur, 125 µm de gaine.');
  M(C, 'Quels sont des avantages de la fibre optique ? (plusieurs réponses)',
    ['Grandes distances', 'Débits très élevés', 'Insensible aux interférences électriques', 'Très solide et bon marché'], [0, 1, 2],
    'Ses inconvénients : fragile et chère.');
  Q(C, 'Quel connecteur fibre se verrouille par un quart de tour ?',
    ['ST', 'SC', 'LC', 'MT-RJ'], 0,
    'Le ST ressemble à une prise BNC (baïonnette).');
  Q(C, 'Quel connecteur fibre carré push-pull est le plus employé ?',
    ['SC', 'ST', 'MT-RJ', 'RJ45'], 0,
    'Il ne se déconnecte pas quand on tire sur le câble.');
  Q(C, 'Quel connecteur fibre est petit, avec un embout de 1,25 mm, souvent en paire ?',
    ['LC', 'SC', 'ST', 'BNC'], 0,
    'Moitié de la taille d\'un SC, très utilisé sur les switchs.');
  Q(C, 'À quoi sert un panneau de brassage (patch panel) ?',
    ['Regrouper dans l\'armoire les câbles qui viennent des prises murales', 'Amplifier le signal wifi', 'Attribuer les adresses IP', 'Convertir la fibre en cuivre'], 0,
    'On relie ensuite le port du panneau au switch avec un câble de brassage.', 6);

  /* ===== 7. Plans et documentation ===== */
  C = 'plans';
  Q(C, 'Quel plan indique les locaux, les passages de câbles et leurs longueurs ?',
    ['Le plan d\'architecte', 'Le plan d\'adressage IP', 'Le schéma logique', 'Le cahier des charges'], 0,
    'Local technique, local informatique, gaines, dimensions.', 7);
  Q(C, 'Quel plan montre la position, le nombre et la numérotation des prises RJ45 et des bornes wifi ?',
    ['Le plan d\'implémentation réseau', 'Le plan d\'architecte', 'Le schéma logique', 'Le plan d\'adressage'], 0,
    'Il part du plan d\'architecte et ajoute le réseau utilisateur et d\'administration.', 7);
  Q(C, 'Quel document permet de comprendre les flux et la logique de routage ?',
    ['Le schéma logique', 'Le plan d\'architecte', 'Le plan d\'implémentation', 'La liste du matériel'], 0,
    'Vision macro, sans les emplacements physiques.', 7);
  Q(C, 'Quel document indique quelle adresse IP est attribuée à quel appareil ?',
    ['Le plan d\'adressage IP', 'Le schéma physique', 'Le plan d\'architecte', 'Le contrat'], 0,
    'Il doit être partagé et disponible pour tous les intervenants.', 7);
  VF(C, 'Le schéma logique doit obligatoirement représenter l\'emplacement physique des appareils.', false,
    'Faux : il représente le fonctionnement logique, il complète le schéma physique.');
  Q(C, 'Que signifie MFP ?',
    ['Imprimante multifonction', 'Module de fibre puissant', 'Masque de format principal', 'Protocole de fichiers multiple'], 0,
    'Multi Function Printer : copieur, scanner, imprimante.');

  /* ===== 8. Planification ===== */
  C = 'planification';
  Q(C, 'Quel est le livrable principal de la planification ?',
    ['Le cahier des charges', 'Le plan d\'adressage seul', 'La facture', 'Le schéma Cisco'], 0,
    'Le CDC sert de base pour monter l\'infrastructure.', 7);
  Q(C, '« J\'aimerais pouvoir imprimer depuis mon portable » est…',
    ['Un besoin', 'Une exigence technique', 'Une exigence fonctionnelle', 'Un livrable'], 0,
    'Formulation de l\'utilisateur (« j\'aimerais, j\'ai besoin ») = besoin.', 7);
  Q(C, '« Le système doit fournir un réseau invité » est une exigence…',
    ['Fonctionnelle', 'Technique', 'Financière', 'Physique'], 0,
    'Elle décrit CE QUE le système doit faire.', 7);
  Q(C, '« Le réseau doit supporter 30 utilisateurs simultanés » est une exigence…',
    ['Technique', 'Fonctionnelle', 'Juridique', 'Logique'], 0,
    'Elle décrit COMMENT, avec un chiffre de performance.', 7);
  O(C, 'Remets dans l\'ordre les 5 étapes de la planification.',
    ['Concept et objectif', 'Recueil des besoins', 'Étude des lieux', 'Planification', 'Contrat et cahier des charges'],
    'Le contrat et le CDC signés terminent la planification.', 7);
  Q(C, 'À quelle étape définit-on la convention de nommage et le plan IP ?',
    ['Planification', 'Étude des lieux', 'Concept et objectif', 'Recueil des besoins'], 0,
    'Étape 4 : matériel, ressources, budget, planning, nommage, plan IP.');
  Q(C, 'Que recherche-t-on pendant l\'étude des lieux ?',
    ['Les contraintes du bâtiment et un local fermé, refroidi et sécurisé', 'Le prix des licences', 'Les mots de passe des utilisateurs', 'Le nom du fournisseur d\'accès'], 0,
    'Murs, étages, réutilisation de l\'existant, emplacement du matériel.');
  M(C, 'Quelles sont des méthodes de collecte des besoins ? (plusieurs réponses)',
    ['Interview', 'Questionnaire', 'Observation', 'Ping'], [0, 1, 2],
    'Aussi : ateliers, apprentissage, recherche, réutilisation.');

  /* ===== 9. Adressage IP ===== */
  C = 'adressage-ip';
  Q(C, 'Combien de bits compte une adresse IPv4 ?',
    ['32', '64', '128', '16'], 0,
    '4 blocs de 8 bits.', 8);
  Q(C, 'Quelles valeurs peut prendre un bloc d\'une adresse IPv4 ?',
    ['De 0 à 255', 'De 1 à 254', 'De 0 à 999', 'De 0 à 128'], 0,
    '8 bits = 256 valeurs possibles.', 8);
  Q(C, 'Quelles sont les deux parties d\'une adresse IP ?',
    ['L\'identificateur réseau et l\'identificateur d\'hôte', 'L\'adresse MAC et le port', 'Le préfixe et le suffixe DNS', 'Le masque et la passerelle'], 0,
    'NetID et HostID ; le masque indique la séparation.', 8);
  Q(C, 'À quelle classe appartient 130.10.0.1 ?',
    ['B', 'A', 'C', 'D'], 0,
    'Classe B : premier bloc de 128 à 191.', 8);
  Q(C, 'À quelle classe appartient 200.1.1.1 ?',
    ['C', 'B', 'A', 'E'], 0,
    'Classe C : premier bloc de 192 à 223.', 8);
  Q(C, 'À quelle classe appartient 15.1.1.1 ?',
    ['A', 'B', 'C', 'D'], 0,
    'Classe A : premier bloc de 1 à 126.', 8);
  Q(C, 'Quelle classe est réservée au multicast ?',
    ['D', 'C', 'E', 'A'], 0,
    'Classe D : 224 à 239.');
  Q(C, 'Combien d\'hôtes peut contenir un réseau de classe C ?',
    ['254', '256', '65 534', '126'], 0,
    '2^8 − 2 = 254.', 8);
  Q(C, 'Quel est le masque par défaut d\'une adresse de classe B ?',
    ['255.255.0.0', '255.0.0.0', '255.255.255.0', '255.255.255.255'], 0,
    'Les 2 premiers blocs sont la partie réseau.', 8);
  Q(C, 'Que représente 127.0.0.1 ?',
    ['Le localhost : la machine elle-même', 'La passerelle par défaut', 'Le broadcast', 'Un serveur DNS public'], 0,
    'La boucle locale, pour tester sa propre pile réseau.', 8);
  Q(C, 'Dans le réseau 192.168.1.0 /24, quelle est l\'adresse de broadcast ?',
    ['192.168.1.255', '192.168.1.0', '192.168.1.1', '192.168.1.254'], 0,
    'La dernière adresse du réseau : envoi à tous les hôtes.', 10);
  M(C, 'Lesquelles de ces adresses sont privées ? (plusieurs réponses)',
    ['10.12.0.1', '172.20.5.5', '192.168.200.1', '172.32.0.1'], [0, 1, 2],
    'La plage privée de classe B va de 172.16 à 172.31 : 172.32.0.1 est publique.', 8);
  VF(C, '192.169.1.1 est une adresse privée.', false,
    'Faux : la plage privée de classe C est 192.168.x.x.', 8);
  Q(C, 'Un PC affiche l\'adresse 169.254.12.5. Que s\'est-il passé ?',
    ['Il n\'a pas obtenu d\'adresse d\'un serveur DHCP (APIPA)', 'Il est connecté à internet', 'Il a une adresse publique', 'Il est le serveur DNS'], 0,
    'APIPA : 169.254.0.1 à 169.254.255.254, masque 255.255.0.0.', 11);
  VF(C, 'Le DHCP est un protocole routable qui traverse les routeurs sans configuration.', false,
    'Faux : il se limite au réseau local (sauf avec un relais DHCP).');
  Q(C, 'Peut-on attribuer 192.168.1.0 (masque /24) à un PC ?',
    ['Non, c\'est l\'adresse du réseau', 'Oui, c\'est la première adresse', 'Oui, si c\'est un serveur', 'Non, c\'est une adresse publique'], 0,
    'Partie hôte à 0 = adresse du réseau.', 8);
  Q(C, 'Quelle commande Windows affiche l\'adresse MAC, le serveur DHCP et les DNS ?',
    ['ipconfig /all', 'ipconfig', 'ping', 'tracert'], 0,
    'ipconfig seul n\'affiche que IP, masque et passerelle.', 11);
  Q(C, 'Quelle commande redemande une adresse au serveur DHCP ?',
    ['ipconfig /renew', 'ipconfig /release', 'ipconfig /all', 'netstat'], 0,
    '/release libère l\'adresse, /renew en demande une nouvelle.', 11);
  Q(C, 'Quelle commande affiche les routeurs traversés jusqu\'à une destination ?',
    ['tracert', 'ping', 'nslookup', 'ipconfig'], 0,
    'Sous Linux : traceroute.');
  Q(C, 'Quelle commande Linux affiche les adresses des interfaces ?',
    ['ip a', 'ipconfig', 'tracert', 'netsh'], 0,
    'ip a (ip addr), équivalent de ipconfig.');
  Q(C, 'Le PC 192.168.1.50 /24 a pour passerelle 192.168.2.1. Quel est le problème ?',
    ['La passerelle n\'est pas dans le réseau du PC', 'Le masque est trop grand', 'L\'adresse est publique', 'Il n\'y a aucun problème'], 0,
    'La passerelle doit être dans le même réseau (192.168.1.x).', 11);

  /* ===== 10. Masques de sous-réseau ===== */
  C = 'sous-reseaux';
  Q(C, 'Dans un masque de sous-réseau, les bits de la partie réseau valent…',
    ['1', '0', '255', 'Ça dépend de la classe'], 0,
    'Bits réseau à 1, bits hôte à 0.', 9);
  Q(C, 'Que vaut 1100 0000 en décimal ?',
    ['192', '128', '224', '96'], 0,
    '128 + 64 = 192.', 9);
  Q(C, 'Que vaut 172 en binaire ?',
    ['1010 1100', '1011 0100', '1100 1010', '1010 1010'], 0,
    '128 + 32 + 8 + 4 = 172.', 9);
  Q(C, 'Que vaut 1110 0000 en décimal ?',
    ['224', '240', '192', '112'], 0,
    '128 + 64 + 32 = 224.', 9);
  Q(C, 'Quel masque correspond à /24 ?',
    ['255.255.255.0', '255.255.0.0', '255.0.0.0', '255.255.255.255'], 0,
    '24 bits à 1 = 3 blocs de 255.', 9);
  Q(C, 'Quel masque correspond à /16 ?',
    ['255.255.0.0', '255.255.255.0', '255.0.0.0', '255.255.240.0'], 0,
    '16 bits à 1 = 2 blocs de 255.');
  Q(C, 'Quelle notation CIDR correspond à 255.255.255.224 ?',
    ['/27', '/24', '/26', '/28'], 0,
    '224 = 1110 0000 → 8 + 8 + 8 + 3 = 27.', 9);
  Q(C, 'Combien d\'hôtes utilisables dans un réseau /26 ?',
    ['62', '64', '30', '126'], 0,
    '32 − 26 = 6 bits d\'hôte → 2^6 − 2 = 62.', 10);
  Q(C, 'Combien d\'hôtes utilisables dans un réseau /16 ?',
    ['65 534', '65 536', '254', '16 777 214'], 0,
    '2^16 − 2 = 65 534.', 10);
  Q(C, 'Pourquoi retire-t-on 2 dans la formule 2^n − 2 ?',
    ['Pour l\'adresse du réseau et l\'adresse de broadcast', 'Pour la passerelle et le DNS', 'Pour le switch et le routeur', 'Pour les deux premiers PC'], 0,
    'Ces deux adresses ne peuvent pas être données à un hôte.');
  Q(C, 'Quel est le résultat d\'un ET logique entre un bit à 1 de l\'adresse et un bit à 0 du masque ?',
    ['0', '1', 'Ça dépend du bloc', '255'], 0,
    'Un 0 dans le masque donne toujours 0.');
  Q(C, 'Quelle est l\'adresse du réseau de 192.168.13.25 /24 ?',
    ['192.168.13.0', '192.168.0.0', '192.168.13.255', '192.168.13.1'], 0,
    'On garde les 3 premiers blocs, le dernier passe à 0.', 10);
  Q(C, 'Quelle est l\'adresse du réseau de 172.20.45.7 /16 ?',
    ['172.20.0.0', '172.20.45.0', '172.0.0.0', '172.20.255.255'], 0,
    'On garde les 2 premiers blocs.', 10);
  Q(C, 'Quelle est l\'adresse du réseau de 192.168.10.45 /27 ?',
    ['192.168.10.32', '192.168.10.0', '192.168.10.40', '192.168.10.64'], 0,
    'Taille du bloc 256 − 224 = 32 : 45 est entre 32 et 63.', 10);
  Q(C, 'Quelle est l\'adresse de broadcast de 192.168.10.200 /25 ?',
    ['192.168.10.255', '192.168.10.127', '192.168.10.128', '192.168.10.254'], 0,
    'Réseau 192.168.10.128, bloc de 128 : broadcast .255.', 10);
  VF(C, '192.168.13.20 /24 et 192.168.15.20 /24 sont dans le même réseau.', false,
    'Faux : réseaux 192.168.13.0 et 192.168.15.0. Il faut un routeur.', 10);
  VF(C, '192.168.13.20 /16 et 192.168.15.20 /16 sont dans le même réseau.', true,
    'Vrai : avec /16, les deux sont dans 192.168.0.0 (comme « tout l\'étage »).', 10);
  Q(C, 'Lequel de ces masques est impossible ?',
    ['255.255.255.100', '255.255.255.192', '255.255.255.252', '255.255.0.0'], 0,
    'Un bloc de masque vaut 0, 128, 192, 224, 240, 248, 252, 254 ou 255.');
  Q(C, 'Il faut un réseau pour 50 PC. Quel est le plus petit masque qui suffit ?',
    ['/26', '/27', '/28', '/30'], 0,
    '/26 = 62 hôtes ; /27 = 30 hôtes, pas assez.', 10);

  /* ---------------------------------------------------------------
     Exposition (tests) puis construction de l'interface
     --------------------------------------------------------------- */
  BANK.forEach(function (q, i) { q.id = i; });
  var CH = {};
  CHAPS.forEach(function (c) { CH[c.id] = c; });
  if (typeof window !== 'undefined') window.M117Quiz = { bank: BANK, chapters: CHAPS };

  var root = typeof document !== 'undefined' ? document.getElementById('quizApp') : null;
  if (!root) return;

  /* ---------- Outils ---------- */
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function range(n) { var r = []; for (var i = 0; i < n; i++) r.push(i); return r; }
  var KEY_BEST = 'm117-quiz-best', KEY_PREFS = 'm117-quiz-prefs';
  function load(k, def) {
    try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; }
  }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function countBy(chap) { return BANK.filter(function (q) { return q.c === chap; }).length; }
  function exoLink(q) {
    return q.x ? ' · <a href="#ex' + q.x + '">Exercice ' + q.x + '</a>' : '';
  }
  // Texte de la bonne réponse
  function rightText(q) {
    if (q.t === 'qcm') return q.a[q.r];
    if (q.t === 'vf') return q.r ? 'Vrai' : 'Faux';
    if (q.t === 'multi') return q.r.map(function (i) { return q.a[i]; }).join(' ; ');
    return q.a.map(function (s, i) { return (i + 1) + '. ' + s; }).join('  →  ');
  }
  // Texte de la réponse donnée
  function givenText(q, g) {
    if (q.t === 'qcm') return q.a[g];
    if (q.t === 'vf') return g ? 'Vrai' : 'Faux';
    if (q.t === 'multi') return g.length ? g.map(function (i) { return q.a[i]; }).join(' ; ') : '(aucune case cochée)';
    return g.map(function (i, k) { return (k + 1) + '. ' + q.a[i]; }).join('  →  ');
  }
  function typeLabel(q) {
    return { qcm: 'Choix unique', vf: 'Vrai ou faux', multi: 'Coche toutes les bonnes réponses', ordre: 'Remets dans l\'ordre' }[q.t];
  }

  /* ---------- État ---------- */
  var prefs = load(KEY_PREFS, null) || { chaps: CHAPS.map(function (c) { return c.id; }), n: 10 };
  var S = null; // session en cours

  /* ---------- Écran 1 : réglages ---------- */
  function renderSetup() {
    S = null;
    var best = load(KEY_BEST, {});
    var sel = {};
    prefs.chaps.forEach(function (id) { sel[id] = true; });
    var h = '<div class="qz-setup">' +
      '<div class="qz-row qz-row-head"><h3 class="qz-h">Chapitres</h3>' +
      '<div class="qz-mini"><button type="button" class="qz-link" data-act="all">Tout le module</button>' +
      '<button type="button" class="qz-link" data-act="none">Aucun</button></div></div>' +
      '<div class="qz-chaps">';
    CHAPS.forEach(function (c, i) {
      var b = best[c.id];
      h += '<label class="qz-chap"><input type="checkbox" value="' + c.id + '"' + (sel[c.id] ? ' checked' : '') + '>' +
        '<span class="qz-chap-t"><span class="qz-chap-n">' + (i + 1) + '.</span> ' + esc(c.titre) + '</span>' +
        '<span class="qz-chap-m">' + countBy(c.id) + ' q.' + (b ? ' · meilleur ' + b.pct + ' %' : '') + '</span></label>';
    });
    h += '</div><div class="qz-row"><h3 class="qz-h">Nombre de questions</h3><div class="qz-seg" role="radiogroup" aria-label="Nombre de questions">';
    [10, 20, 40].forEach(function (n) {
      h += '<label class="qz-seg-i"><input type="radio" name="qzN" value="' + n + '"' + (prefs.n === n ? ' checked' : '') + '><span>' + n + '</span></label>';
    });
    h += '</div></div><div class="qz-actions"><button type="button" class="qz-btn qz-primary" data-act="start">Commencer le quiz</button>' +
      '<span class="qz-note" aria-live="polite"></span></div>' +
      '<p class="qz-foot">' + BANK.length + ' questions au total. Clavier : 1–4 pour répondre, Entrée pour valider / continuer.</p></div>';
    root.innerHTML = h;
    updateNote();
  }
  function readSetup() {
    var chaps = Array.prototype.slice.call(root.querySelectorAll('.qz-chap input:checked')).map(function (i) { return i.value; });
    var r = root.querySelector('input[name="qzN"]:checked');
    return { chaps: chaps, n: r ? +r.value : 10 };
  }
  function updateNote() {
    var note = root.querySelector('.qz-note'), btn = root.querySelector('[data-act="start"]');
    if (!note) return;
    var p = readSetup();
    var pool = BANK.filter(function (q) { return p.chaps.indexOf(q.c) >= 0; }).length;
    btn.disabled = !pool;
    note.textContent = !pool ? 'Choisis au moins un chapitre.' :
      (pool < p.n ? 'Seulement ' + pool + ' questions disponibles pour ce choix : le quiz en aura ' + pool + '.' : pool + ' questions disponibles.');
  }

  // Tirage équilibré : on alterne entre les chapitres choisis, puis on mélange
  function pick(chaps, n) {
    var by = {};
    chaps.forEach(function (c) { by[c] = shuffle(BANK.filter(function (q) { return q.c === c; })); });
    var out = [], order = shuffle(chaps), more = true;
    while (out.length < n && more) {
      more = false;
      for (var i = 0; i < order.length && out.length < n; i++) {
        var l = by[order[i]];
        if (l.length) { out.push(l.shift()); more = true; }
      }
    }
    return shuffle(out);
  }

  function start(list, label) {
    S = { list: list, i: 0, results: [], label: label || '', cur: null };
    renderQuestion();
  }

  /* ---------- Écran 2 : question ---------- */
  function renderQuestion() {
    var q = S.list[S.i], n = S.list.length;
    var cur = S.cur = { q: q, answered: false, perm: null, sel: [], picked: [] };
    if (q.t === 'vf') cur.perm = [0, 1];
    else if (q.t === 'ordre') {
      cur.perm = shuffle(range(q.a.length));
      var same = cur.perm.every(function (v, k) { return v === k; });
      if (same) cur.perm.reverse();
    } else cur.perm = shuffle(range(q.a.length));
    var ok = S.results.filter(function (r) { return r.ok; }).length;
    var h = '<div class="qz-q">' +
      '<div class="qz-top"><span>Question ' + (S.i + 1) + ' / ' + n + (S.label ? ' · ' + esc(S.label) : '') + '</span>' +
      '<span>Score : ' + ok + ' / ' + S.results.length + '</span></div>' +
      '<div class="qz-bar"><span style="width:' + Math.round(S.i / n * 100) + '%"></span></div>' +
      '<div class="qz-meta">' + esc(CH[q.c].titre) + ' · ' + typeLabel(q) + '</div>' +
      '<p class="qz-question" tabindex="-1">' + esc(q.q) + '</p>';
    if (q.t === 'ordre') h += '<p class="qz-hint">Clique les étapes dans le bon ordre (ou tape leur numéro). Retour arrière annule la dernière.</p>';
    h += '<div class="qz-choices' + (q.t === 'ordre' ? ' qz-ordre' : '') + '">';
    cur.perm.forEach(function (orig, k) {
      var cls = q.t === 'multi' ? ' qz-check' : '';
      h += '<button type="button" class="qz-choice' + cls + '" data-k="' + k + '"' + (q.t === 'multi' ? ' aria-pressed="false"' : '') + '>' +
        '<span class="qz-key">' + (k + 1) + '</span><span class="qz-txt">' + esc(q.a[orig]) + '</span><span class="qz-pos"></span></button>';
    });
    h += '</div>';
    if (q.t === 'ordre') h += '<div class="qz-ordre-bar"><button type="button" class="qz-btn" data-act="undo" disabled>Annuler la dernière</button></div>';
    if (q.t === 'multi' || q.t === 'ordre') h += '<div class="qz-actions"><button type="button" class="qz-btn qz-primary" data-act="validate"' + (q.t === 'ordre' ? ' disabled' : '') + '>Valider</button></div>';
    h += '<div class="qz-feedback" aria-live="polite"></div>' +
      '<div class="qz-actions qz-end"><button type="button" class="qz-link" data-act="quit">Arrêter et revenir aux réglages</button></div></div>';
    root.innerHTML = h;
    var qp = root.querySelector('.qz-question');
    try { qp.focus({ preventScroll: true }); } catch (e) { qp.focus(); }
    var r = root.getBoundingClientRect();
    if (r.top < 0 || r.top > window.innerHeight * 0.6) root.scrollIntoView({ block: 'start' });
  }

  function choose(k) {
    var cur = S.cur, q = cur.q;
    if (cur.answered || k < 0 || k >= cur.perm.length) return;
    var orig = cur.perm[k];
    if (q.t === 'qcm') return finish(orig === q.r, orig, k);
    if (q.t === 'vf') return finish((orig === 0) === q.r, orig === 0, k);
    var btn = root.querySelector('.qz-choice[data-k="' + k + '"]');
    if (q.t === 'multi') {
      var p = cur.sel.indexOf(orig);
      if (p >= 0) cur.sel.splice(p, 1); else cur.sel.push(orig);
      btn.classList.toggle('on', p < 0);
      btn.setAttribute('aria-pressed', p < 0 ? 'true' : 'false');
      return;
    }
    // ordre
    if (cur.picked.indexOf(orig) >= 0) return;
    cur.picked.push(orig);
    btn.classList.add('on'); btn.disabled = true;
    btn.querySelector('.qz-pos').textContent = cur.picked.length;
    syncOrdre();
  }
  function undo() {
    var cur = S.cur;
    if (cur.answered || cur.q.t !== 'ordre' || !cur.picked.length) return;
    var orig = cur.picked.pop(), k = cur.perm.indexOf(orig);
    var btn = root.querySelector('.qz-choice[data-k="' + k + '"]');
    btn.classList.remove('on'); btn.disabled = false;
    btn.querySelector('.qz-pos').textContent = '';
    syncOrdre();
  }
  function syncOrdre() {
    var cur = S.cur;
    root.querySelector('[data-act="undo"]').disabled = !cur.picked.length;
    var v = root.querySelector('[data-act="validate"]');
    v.disabled = cur.picked.length !== cur.q.a.length;
    if (!v.disabled) v.focus();
  }
  function validate() {
    var cur = S.cur, q = cur.q;
    if (cur.answered) return;
    if (q.t === 'multi') {
      var a = cur.sel.slice().sort(), b = q.r.slice().sort();
      finish(a.length === b.length && a.every(function (v, i) { return v === b[i]; }), cur.sel.slice());
    } else if (q.t === 'ordre') {
      if (cur.picked.length !== q.a.length) return;
      finish(cur.picked.every(function (v, i) { return v === i; }), cur.picked.slice());
    }
  }

  function finish(ok, given, k) {
    var cur = S.cur, q = cur.q;
    cur.answered = true;
    S.results.push({ q: q, ok: ok, given: given });
    // Marquage des choix
    Array.prototype.forEach.call(root.querySelectorAll('.qz-choice'), function (btn) {
      var kk = +btn.getAttribute('data-k'), orig = cur.perm[kk];
      btn.disabled = true;
      var good = false;
      if (q.t === 'qcm') good = orig === q.r;
      else if (q.t === 'vf') good = (orig === 0) === q.r;
      else if (q.t === 'multi') good = q.r.indexOf(orig) >= 0;
      if (q.t === 'ordre') {
        var pos = cur.picked.indexOf(orig);
        btn.classList.add(pos === orig ? 'good' : 'bad');
        btn.querySelector('.qz-pos').textContent = (pos + 1) + (pos === orig ? '' : ' → ' + (orig + 1));
        return;
      }
      if (good) btn.classList.add('good');
      var chosen = q.t === 'multi' ? cur.sel.indexOf(orig) >= 0 : kk === k;
      if (chosen && !good) btn.classList.add('bad');
      if (q.t === 'multi' && good && !chosen) btn.classList.add('missed');
    });
    ['undo', 'validate'].forEach(function (a) { var b = root.querySelector('[data-act="' + a + '"]'); if (b) b.parentNode.removeChild(b); });
    var last = S.i === S.list.length - 1;
    var fb = root.querySelector('.qz-feedback');
    fb.className = 'qz-feedback ' + (ok ? 'ok' : 'ko');
    fb.innerHTML = '<p class="qz-verdict">' + (ok ? 'Bonne réponse' : 'Mauvaise réponse') + '</p>' +
      (ok || q.t === 'qcm' || q.t === 'vf' ? '' : '<p class="qz-right"><strong>Bonne réponse :</strong> ' + esc(rightText(q)) + '</p>') +
      '<p class="qz-expl">' + esc(q.e) + '</p>' +
      '<p class="qz-links">Revoir la théorie : <a href="#' + q.c + '">' + esc(CH[q.c].titre) + '</a>' + exoLink(q) + '</p>' +
      '<div class="qz-actions"><button type="button" class="qz-btn qz-primary" data-act="next">' + (last ? 'Voir le résultat' : 'Question suivante') + '</button>' +
      '<span class="qz-kbd">ou Entrée</span></div>';
    var nb = root.querySelector('[data-act="next"]');
    try { nb.focus({ preventScroll: true }); } catch (e) { nb.focus(); }
    var r = fb.getBoundingClientRect();
    if (r.bottom > window.innerHeight) fb.scrollIntoView({ block: 'nearest' });
  }

  function next() {
    if (!S || !S.cur || !S.cur.answered) return;
    S.i++;
    if (S.i < S.list.length) renderQuestion(); else renderResult();
  }

  /* ---------- Écran 3 : résultat ---------- */
  function renderResult() {
    var res = S.results, n = res.length, ok = res.filter(function (r) { return r.ok; }).length;
    var pct = n ? Math.round(ok / n * 100) : 0;
    var best = load(KEY_BEST, {}), per = {}, order = [];
    res.forEach(function (r) {
      if (!per[r.q.c]) { per[r.q.c] = { ok: 0, n: 0 }; order.push(r.q.c); }
      per[r.q.c].n++; if (r.ok) per[r.q.c].ok++;
    });
    order.sort(function (a, b) { return CHAPS.indexOf(CH[a]) - CHAPS.indexOf(CH[b]); });
    var newBest = {};
    order.forEach(function (c) {
      var p = Math.round(per[c].ok / per[c].n * 100), old = best[c];
      if (!old || p > old.pct || (p === old.pct && per[c].n > old.n)) {
        best[c] = { pct: p, n: per[c].n, date: new Date().toISOString().slice(0, 10) };
        if (!old || p > old.pct) newBest[c] = true;
      }
    });
    save(KEY_BEST, best);
    var msg = pct === 100 ? 'Parfait, tout est juste.' : pct >= 80 ? 'Très bien, c\'est presque acquis.' :
      pct >= 60 ? 'Bien, mais revois les points ci-dessous.' : 'Il faut encore réviser : relis la théorie des erreurs ci-dessous.';
    var errs = res.filter(function (r) { return !r.ok; });
    var h = '<div class="qz-result">' +
      '<div class="qz-score"><span class="qz-score-n">' + ok + ' / ' + n + '</span><span class="qz-score-p">' + pct + ' %</span></div>' +
      '<p class="qz-msg">' + msg + '</p>' +
      '<h3 class="qz-h">Détail par chapitre</h3><table class="qz-table"><thead><tr><th>Chapitre</th><th>Bonnes réponses</th><th>%</th><th>Meilleur score</th></tr></thead><tbody>';
    order.forEach(function (c) {
      var p = Math.round(per[c].ok / per[c].n * 100);
      h += '<tr><td><a href="#' + c + '">' + esc(CH[c].titre) + '</a></td><td>' + per[c].ok + ' / ' + per[c].n + '</td>' +
        '<td><span class="qz-pill ' + (p >= 80 ? 'ok' : p >= 50 ? 'mid' : 'ko') + '">' + p + ' %</span></td>' +
        '<td>' + best[c].pct + ' %' + (newBest[c] ? ' <span class="qz-new">nouveau record</span>' : '') + '</td></tr>';
    });
    h += '</tbody></table><div class="qz-actions">';
    if (errs.length) h += '<button type="button" class="qz-btn qz-primary" data-act="retry">Recommencer les erreurs (' + errs.length + ')</button>';
    h += '<button type="button" class="qz-btn' + (errs.length ? '' : ' qz-primary') + '" data-act="again">Nouveau quiz, mêmes réglages</button>' +
      '<button type="button" class="qz-btn" data-act="setup">Changer les réglages</button></div>';
    if (errs.length) {
      h += '<h3 class="qz-h">À revoir (' + errs.length + ')</h3><ol class="qz-errs">';
      errs.forEach(function (r) {
        var q = r.q;
        h += '<li><p class="qz-err-q">' + esc(q.q) + '</p>' +
          '<p class="qz-err-a"><span class="qz-tag ko">Ta réponse</span> ' + esc(givenText(q, r.given)) + '</p>' +
          '<p class="qz-err-a"><span class="qz-tag ok">Bonne réponse</span> ' + esc(rightText(q)) + '</p>' +
          '<p class="qz-expl">' + esc(q.e) + '</p>' +
          '<p class="qz-links"><a href="#' + q.c + '">' + esc(CH[q.c].titre) + '</a>' + exoLink(q) + '</p></li>';
      });
      h += '</ol>';
    }
    h += '</div>';
    S.errors = errs.map(function (r) { return r.q; });
    S.done = true;
    root.innerHTML = h;
    var first = root.querySelector('.qz-btn');
    try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); }
    root.scrollIntoView({ block: 'start' });
  }

  /* ---------- Événements ---------- */
  root.addEventListener('change', function (e) {
    if (e.target.closest('.qz-setup')) updateNote();
  });
  root.addEventListener('click', function (e) {
    var ch = e.target.closest('.qz-choice');
    if (ch && S && S.cur) { choose(+ch.getAttribute('data-k')); return; }
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'all' || act === 'none') {
      Array.prototype.forEach.call(root.querySelectorAll('.qz-chap input'), function (i) { i.checked = act === 'all'; });
      updateNote();
    } else if (act === 'start') {
      prefs = readSetup(); save(KEY_PREFS, prefs);
      var list = pick(prefs.chaps, prefs.n);
      if (list.length) start(list, prefs.chaps.length === CHAPS.length ? 'Tout le module' : '');
    } else if (act === 'validate') validate();
    else if (act === 'undo') undo();
    else if (act === 'next') next();
    else if (act === 'quit' || act === 'setup') renderSetup();
    else if (act === 'retry' && S && S.errors) start(shuffle(S.errors), 'Erreurs à revoir');
    else if (act === 'again') start(pick(prefs.chaps, prefs.n), prefs.chaps.length === CHAPS.length ? 'Tout le module' : '');
  });

  document.addEventListener('keydown', function (e) {
    var art = document.getElementById('quiz');
    if (!art || !art.classList.contains('active') || !S || S.done || !S.cur) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var a = document.activeElement, tag = a && a.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var inRoot = a && root.contains(a);
    var cur = S.cur;
    if (/^[1-9]$/.test(e.key)) {
      if (cur.answered) return;
      e.preventDefault();
      choose(+e.key - 1);
    } else if (e.key === 'Enter') {
      if (inRoot && (tag === 'BUTTON' || tag === 'A')) return; // le bouton focalisé gère Entrée lui-même
      e.preventDefault();
      if (cur.answered) next(); else validate();
    } else if (e.key === 'Backspace' && cur.q.t === 'ordre' && !cur.answered) {
      e.preventDefault();
      undo();
    }
  });

  renderSetup();
})();
