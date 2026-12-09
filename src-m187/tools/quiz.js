/* =====================================================================
   Quiz du module CIE 187 — construit dans #quizApp (onglet Entraînement)
   JS pur (ES2017), aucune ressource externe. Meilleurs scores : localStorage.
   ===================================================================== */
(function () {
  'use strict';

  /* ---------------------------------------------------------------
     Chapitres du cours (ids des <article> de l'onglet Cours)
     --------------------------------------------------------------- */
  var CHAPS = [
    { id: 'materiel', titre: 'Architecture matérielle' },
    { id: 'compatibilite', titre: 'Compatibilité et prérequis OS' },
    { id: 'firmware', titre: 'Firmware BIOS / UEFI' },
    { id: 'partitionnement', titre: 'Partitionnement et stockage' },
    { id: 'demarrage', titre: 'Processus de démarrage' },
    { id: 'installation-os', titre: 'Installation de l\'OS' },
    { id: 'configuration-os', titre: 'Configuration et maintien de l\'OS' },
    { id: 'ergonomie', titre: 'Ergonomie' },
    { id: 'donnees-acces', titre: 'Gestion des données et des accès' },
    { id: 'reseau-securite', titre: 'Réseau et sécurité' },
    { id: 'supervision', titre: 'Supervision et diagnostic' }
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

  /* ===== 1. Architecture matérielle ===== */
  var C = 'materiel';
  Q(C, 'Quel composant relie tous les autres (CPU, RAM, GPU…) et leur permet de communiquer ?',
    ['La carte mère', 'L\'alimentation', 'Le processeur', 'Le boîtier'], 0,
    'La carte mère est la « colonne vertébrale » du PC : elle relie les composants, distribue les tensions et contient le BIOS/UEFI.');
  Q(C, 'Comment s\'appelle l\'emplacement de la carte mère où l\'on fixe le processeur ?',
    ['Le socket', 'Le chipset', 'Le slot DIMM', 'Le port SATA'], 0,
    'Le socket reçoit le CPU. Chaque génération de processeur a son socket (ex. Intel LGA1700, AMD AM5).');
  Q(C, 'Quel élément de la carte mère joue le rôle de « chef d\'orchestre » des échanges entre processeur, mémoire et périphériques ?',
    ['Le chipset', 'Le socket', 'L\'alimentation', 'Le ventilateur'], 0,
    'Le chipset gère les échanges entre le CPU, la mémoire, les périphériques et les interfaces.');
  Q(C, 'En quelle unité exprime-t-on la fréquence d\'un processeur ?',
    ['En gigahertz (GHz)', 'En gigaoctets (Go)', 'En watts (W)', 'En mégaoctets par seconde (Mo/s)'], 0,
    'La fréquence (vitesse de traitement) se mesure en GHz. Les Go mesurent une capacité, les watts une puissance.');
  Q(C, 'Que sont les « cœurs » d\'un processeur ?',
    ['Des unités de calcul qui travaillent en parallèle', 'Des barrettes de mémoire intégrées', 'Des ports de connexion', 'Des ventilateurs internes'], 0,
    'Chaque cœur est un « petit cerveau » : plus il y a de cœurs, plus le CPU peut traiter de tâches en même temps.');
  VF(C, 'La RAM conserve ses données quand on éteint l\'ordinateur.', false,
    'Faux : la RAM est volatile, elle perd tout sans courant. Ce qui doit rester est sur le stockage (HDD/SSD).');
  Q(C, 'Quel format de barrette de RAM trouve-t-on surtout dans les ordinateurs portables ?',
    ['SO-DIMM', 'DIMM', 'M.2', 'PCIe'], 0,
    'SO-DIMM (Small Outline DIMM) est la version compacte pour portables. DIMM est le format des PC de bureau.');
  Q(C, 'Une carte mère prévue pour de la DDR4 peut-elle recevoir des barrettes DDR5 ?',
    ['Non, la génération de RAM doit correspondre à la carte mère', 'Oui, la DDR5 est rétrocompatible', 'Oui, si on installe deux barrettes identiques', 'Oui, après une mise à jour de Windows'], 0,
    'Chaque génération (DDR3, DDR4, DDR5) a un détrompeur différent : la RAM doit être de la génération prévue par la carte mère.');
  Q(C, 'Quel support de stockage utilise des plateaux magnétiques et une tête de lecture ?',
    ['Le HDD', 'Le SSD SATA', 'Le SSD NVMe', 'La clé USB'], 0,
    'Le HDD (Hard Disk Drive) est mécanique : grande capacité pour un petit prix, mais plus lent qu\'un SSD.');
  Q(C, 'Pourquoi un SSD SATA est-il nettement plus lent qu\'un SSD NVMe ?',
    ['Il est limité par l\'interface SATA (environ 500 Mo/s)', 'Il utilise des plateaux magnétiques', 'Il n\'utilise pas de mémoire flash', 'Il se branche en USB'], 0,
    'Les deux utilisent de la mémoire flash, mais le SATA plafonne vers 500 Mo/s alors que le NVMe passe par le PCIe (plusieurs Go/s).');
  Q(C, 'Par quel bus un SSD NVMe communique-t-il ?',
    ['PCI Express (PCIe)', 'SATA', 'Le bus mémoire', 'USB 2.0'], 0,
    'Le NVMe utilise le PCIe, comme les cartes graphiques : c\'est ce qui lui donne des débits de plusieurs Go/s.');
  Q(C, 'Quel bus relie directement le processeur à la mémoire vive ?',
    ['Le bus mémoire', 'Le bus PCIe', 'Le bus SATA', 'Le bus USB'], 0,
    'Le bus mémoire est « l\'autoroute » entre CPU et RAM. PCIe = cartes d\'extension, SATA = disques.');
  Q(C, 'Quel est le rôle de l\'alimentation (PSU) ?',
    ['Convertir le 230 V du secteur en basses tensions (12 V, 5 V, 3,3 V)', 'Stocker l\'énergie en cas de coupure de courant', 'Refroidir le processeur', 'Gérer l\'ordre de démarrage'], 0,
    'Le PSU (Power Supply Unit) transforme le courant du secteur en tensions adaptées aux composants. Stocker l\'énergie, c\'est le rôle d\'un onduleur.');
  Q(C, 'Que garantit la certification « 80 Plus » d\'une alimentation ?',
    ['Un bon rendement énergétique (peu de pertes en chaleur)', 'Une puissance maximale de 80 W', 'Au moins 80 câbles modulaires', 'Une garantie de 80 mois'], 0,
    '80 Plus indique le rendement : plus le niveau est élevé (jusqu\'à Titanium), moins l\'alimentation gaspille d\'électricité.');
  O(C, 'Remets les niveaux de certification 80 Plus du moins efficace au plus efficace.',
    ['80 Plus (standard)', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Titanium'],
    'Standard → Bronze → Silver → Gold → Platinum → Titanium.');
  Q(C, 'Quel est l\'avantage d\'une alimentation modulaire ?',
    ['On ne branche que les câbles utiles : meilleur flux d\'air et montage plus propre', 'Elle est toujours plus puissante', 'Elle n\'a pas besoin de prise secteur', 'Elle remplace la carte mère'], 0,
    'Modulaire = tous les câbles sont amovibles. Moins de câbles inutiles, donc meilleure circulation de l\'air.');
  Q(C, 'Quelle puissance d\'alimentation le cours indique-t-il comme suffisante pour un PC de bureautique ?',
    ['Environ 400 W', 'Environ 50 W', 'Au moins 1500 W', 'Environ 12 W'], 0,
    'Un PC bureautique se contente d\'environ 400 W ; un PC gamer ou de montage vidéo demande 650 W, 750 W ou plus.');
  Q(C, 'Quelle connectique peut transporter à la fois des données, de la vidéo et l\'alimentation dans un seul câble ?',
    ['USB-C', 'VGA', 'PS/2', 'Jack 3,5 mm'], 0,
    'Un seul câble USB-C (ou Thunderbolt) peut charger un portable, transférer des données et brancher un écran.');
  Q(C, 'Laquelle de ces connectiques sert à brancher un écran ?',
    ['DisplayPort', 'RJ45', 'SATA', 'Jack'], 0,
    'Écrans : HDMI, DisplayPort, DVI, VGA. RJ45 = réseau, SATA = disques, Jack = audio.');
  Q(C, 'Selon le cours, quelle configuration suffit pour un poste de bureautique ?',
    ['2 à 4 cœurs, 8 Go de RAM, SSD 256 Go, GPU intégré', '16 cœurs, 64 Go de RAM, GPU dédié haut de gamme', '8 cœurs, 32 Go de RAM, SSD NVMe 1 To + HDD', '1 cœur, 2 Go de RAM, HDD 80 Go'], 0,
    'La bureautique demande peu : 2–4 cœurs, 8 Go, SSD 256 Go, GPU intégré. Les grosses configurations sont pour la virtualisation ou la 3D.', 2);
  Q(C, 'Quel profil métier a besoin d\'une carte graphique dédiée haut de gamme ?',
    ['Graphisme / vidéo / 3D', 'Bureautique', 'Développement (hors 3D)', 'Labo de virtualisation (hors 3D)'], 0,
    'Le GPU dédié sert au rendu 3D, au montage vidéo et aux jeux. Pour le dev et la virtualisation, un GPU intégré suffit (hors 3D).');
  Q(C, 'Combien de RAM le cours recommande-t-il pour un poste de labo / virtualisation ?',
    ['32 Go ou plus', '4 Go', '8 Go', '2 Go'], 0,
    'Chaque machine virtuelle consomme sa propre RAM : on vise 32 Go ou plus, avec 8 à 16 cœurs.');
  Q(C, 'Exercice 1 : un poste a ses 4 slots RAM occupés par 4 barrettes de 2 Go. Comment augmenter la RAM ?',
    ['Remplacer les barrettes par des barrettes de plus grande capacité', 'Ajouter une 5e barrette', 'Brancher de la RAM sur un port SATA libre', 'Agrandir la partition C:'], 0,
    'Quand tous les slots sont pleins, il faut remplacer les barrettes (ex. 2 × 8 Go au lieu de 4 × 2 Go), en restant dans la bonne génération DDR.', 1);
  VF(C, 'Le port PS/2 permet de brancher et débrancher un clavier à chaud (hot-swapping) sans risque.', false,
    'Faux : le PS/2 ne gère pas le branchement à chaud, contrairement à l\'USB.', 1);
  M(C, 'Coche tous les éléments qui doivent être compatibles avec la carte mère.',
    ['Le socket du processeur', 'La génération de RAM (DDR4, DDR5…)', 'Le format de la carte mère avec le boîtier', 'La couleur du tapis de souris'], [0, 1, 2],
    'Socket du CPU, génération de RAM et format (ATX, Micro-ATX, Mini-ITX) par rapport au boîtier doivent tous correspondre.');

  /* ===== 2. Compatibilité et prérequis OS ===== */
  C = 'compatibilite';
  Q(C, 'Qu\'est-ce qu\'un système d\'exploitation ?',
    ['L\'interface entre le matériel et les applications', 'Le premier programme exécuté à la mise sous tension, intégré à la carte mère', 'Un pilote de carte graphique', 'Une partition du disque'], 0,
    'L\'OS gère le matériel, la mémoire, les processus, les fichiers et les utilisateurs. Le programme de la carte mère, c\'est le firmware.');
  M(C, 'Coche les rôles assurés par un système d\'exploitation.',
    ['Gérer la mémoire', 'Gérer les processus', 'Gérer le système de fichiers', 'Convertir le courant du secteur en 12 V'], [0, 1, 2],
    'L\'OS gère matériel, mémoire, processus, fichiers et utilisateurs. La conversion du courant est le travail de l\'alimentation.');
  Q(C, 'Comment appelle-t-on l\'architecture x86 en version 64 bits ?',
    ['x64 (ou x86_64)', 'ARM64', 'x32', 'IA-16'], 0,
    'x86 en 64 bits = x64 ou x86_64 : c\'est l\'architecture de la majorité des postes professionnels.');
  Q(C, 'Quelle quantité de mémoire un système 32 bits peut-il adresser au maximum ?',
    ['Environ 4 Go', 'Environ 2 To', 'Environ 64 Go', 'Sans limite'], 0,
    'Avec 32 bits, on ne peut adresser qu\'environ 4 Go. Le 64 bits dépasse largement cette limite.');
  Q(C, 'Quelle architecture, utilisée par Apple Silicon et Qualcomm Snapdragon, est réputée pour sa très faible consommation ?',
    ['ARM', 'x86 32 bits', 'x64', 'PowerPC'], 0,
    'ARM consomme très peu (autonomie) et progresse fortement, mais demande des versions ARM de l\'OS et des logiciels.');
  VF(C, 'On peut installer l\'ISO standard de Windows x64 sur un PC équipé d\'un processeur ARM.', false,
    'Faux : un processeur ARM nécessite une ISO spécifique ARM. L\'ISO x64 est faite pour les processeurs Intel/AMD.');
  Q(C, 'Que signifie le sigle TPM ?',
    ['Trusted Platform Module', 'Total Power Management', 'Temporary Partition Map', 'Trusted Partition Manager'], 0,
    'TPM = Trusted Platform Module, un module matériel de sécurité.');
  Q(C, 'À quoi sert le TPM ?',
    ['Stocker de façon sécurisée des clés de chiffrement', 'Gérer la vitesse des ventilateurs', 'Accélérer l\'affichage 3D', 'Servir de mémoire cache au processeur'], 0,
    'Le TPM est une puce de sécurité qui stocke des clés (chiffrement du disque, démarrage sécurisé…).');
  Q(C, 'Quelle version du TPM Windows 11 exige-t-il ?',
    ['TPM 2.0', 'TPM 1.2', 'TPM 1.0', 'Aucun TPM'], 0,
    'Windows 11 exige un TPM 2.0 activé dans le BIOS/UEFI.', 3);
  Q(C, 'Exercice 3 : poste A avec Intel Core i5-6500, BIOS Legacy, sans TPM. Peut-il recevoir Windows 11 ?',
    ['Non : processeur de 6e génération non supporté, pas d\'UEFI et pas de TPM', 'Oui, sans aucune modification', 'Oui, si on ajoute 8 Go de RAM', 'Non, uniquement à cause de ses 8 Go de RAM'], 0,
    'Le poste est compatible Windows 10 mais pas Windows 11 : CPU trop ancien, firmware Legacy et TPM absent.', 3);
  O(C, 'Remets dans l\'ordre la checklist de vérification avant installation vue en cours.',
    ['Vérifier que le CPU est compatible', 'Vérifier que la RAM est suffisante', 'Vérifier la capacité de stockage', 'Vérifier que le firmware est compatible', 'Identifier les pilotes nécessaires'],
    'CPU → RAM → stockage → firmware → pilotes. Objectif : une installation stable et fonctionnelle.');
  Q(C, 'Pourquoi faut-il télécharger le pilote de la carte réseau AVANT d\'installer l\'OS ?',
    ['Sans lui, le poste n\'a pas accès à Internet pour récupérer les mises à jour et les autres pilotes', 'Pour que la copie des fichiers soit plus rapide', 'Parce que Windows refuse de démarrer l\'installation sans', 'Pour activer le TPM'], 0,
    'Problème fréquent : après l\'installation, pas de réseau, donc impossible de télécharger quoi que ce soit. On prépare le pilote sur une clé USB.');
  M(C, 'Coche les composants qui nécessitent souvent un pilote spécifique.',
    ['La carte réseau', 'Le chipset', 'Le contrôleur de stockage', 'Le câble HDMI'], [0, 1, 2],
    'Carte réseau, chipset, contrôleur de stockage et carte graphique ont besoin de pilotes. Un câble n\'a pas de pilote.');
  Q(C, 'Selon le cours, quelle quantité minimale de RAM prévoir pour un OS bureautique léger ?',
    ['8 Go', '512 Mo', '1 Go', '128 Go'], 0,
    'Le cours donne 8 Go pour un OS bureautique et 16 Go recommandés pour le développement ou les machines virtuelles.');
  VF(C, 'Un OS récent installé sur un poste ancien peut fonctionner, mais avec des performances très limitées.', true,
    'Vrai : le matériel insuffisant ne bloque pas toujours l\'installation, mais le poste sera lent.');
  Q(C, 'Quel changement de matériel améliore le plus fortement le démarrage et le chargement des applications ?',
    ['Remplacer le HDD par un SSD', 'Prendre un boîtier plus grand', 'Ajouter des ports USB', 'Changer de souris'], 0,
    'Le stockage influence directement le temps de démarrage et la fluidité : un SSD change tout.');
  Q(C, 'Quel espace de stockage minimal Windows 11 exige-t-il ?',
    ['64 Go', '16 Go', '500 Go', '4 Go'], 0,
    'Windows 11 demande au moins 64 Go de stockage (et 4 Go de RAM). Il faut aussi garder de la place pour les mises à jour.', 4);
  Q(C, 'Quelle quantité minimale de RAM Windows 11 exige-t-il officiellement ?',
    ['4 Go', '1 Go', '16 Go', '32 Go'], 0,
    'Le minimum officiel est 4 Go, mais 8 Go sont conseillés pour un usage confortable.', 4);

  /* ===== 3. Firmware BIOS / UEFI ===== */
  C = 'firmware';
  Q(C, 'Qu\'est-ce que le firmware (BIOS/UEFI) ?',
    ['Un programme intégré à la carte mère, exécuté dès la mise sous tension', 'Le système d\'exploitation installé sur le SSD', 'Un pilote téléchargé sur Internet', 'Une partition cachée du disque'], 0,
    'Le firmware initialise et vérifie le matériel, charge les paramètres et lance le processus de démarrage.');
  M(C, 'Coche les touches couramment utilisées pour entrer dans le BIOS/UEFI au démarrage.',
    ['Suppr', 'F2', 'F10', 'Impr écran'], [0, 1, 2],
    'Suppr, F2, F10 ou Esc selon le constructeur. Impr écran fait une capture d\'écran.', 5);
  Q(C, 'Quel est un avantage de l\'UEFI par rapport au BIOS ?',
    ['Il peut démarrer sur un disque GPT et propose le Secure Boot', 'Il ne fonctionne qu\'avec des disques MBR', 'Il ne gère pas la souris', 'Il est plus ancien et donc plus stable'], 0,
    'UEFI = système moderne : interface graphique, disques GPT, Secure Boot, fonctions avancées.');
  VF(C, 'Un BIOS classique peut utiliser un disque GPT comme disque de données, mais ne peut pas démarrer dessus.', true,
    'Vrai : pour démarrer sur un disque GPT, il faut un firmware UEFI.');
  Q(C, 'Que fait le mode Legacy (CSM) d\'un firmware UEFI ?',
    ['Il émule un ancien BIOS', 'Il active le Secure Boot', 'Il chiffre le disque', 'Il met à jour le firmware'], 0,
    'CSM (Compatibility Support Module) = mode de compatibilité qui fait passer l\'UEFI pour un BIOS. Windows 11 demande de le désactiver.', 4);
  Q(C, 'Avec quel schéma de partitionnement le mode UEFI est-il généralement utilisé ?',
    ['GPT', 'MBR', 'FAT16', 'CSM'], 0,
    'UEFI ↔ GPT, Legacy (BIOS) ↔ MBR.');
  Q(C, 'À quoi sert le Secure Boot ?',
    ['Vérifier que le système qui démarre est authentique et bloquer les logiciels non autorisés', 'Protéger l\'accès au BIOS par mot de passe', 'Sauvegarder automatiquement le disque', 'Accélérer le démarrage de Windows'], 0,
    'Le Secure Boot vérifie la signature du chargeur de démarrage pour empêcher un malware de se lancer avant l\'OS.');
  VF(C, 'Certains environnements Linux nécessitent de désactiver le Secure Boot.', true,
    'Vrai : Windows 11 le veut activé, mais certaines distributions Linux ou outils non signés demandent de le désactiver.');
  Q(C, 'Pour installer un OS depuis une clé USB, que faut-il régler dans le firmware ?',
    ['L\'ordre de démarrage (clé USB en premier) ou utiliser le boot menu', 'La date et l\'heure', 'La vitesse des ventilateurs', 'La résolution de l\'écran'], 0,
    'Le firmware démarre sur le premier support valide de la liste : la clé doit passer avant le disque interne.', 5);
  Q(C, 'Dans l\'ordre de démarrage, que désigne « PXE » ?',
    ['Le démarrage par le réseau', 'Le démarrage sur un lecteur optique', 'Le démarrage sur une clé USB', 'Le mode sans échec de Windows'], 0,
    'PXE (Preboot Execution Environment) permet de démarrer par le réseau, utilisé pour déployer des postes en entreprise.');
  M(C, 'Coche les paramètres firmware complémentaires à connaître selon le cours.',
    ['La date et l\'heure système', 'L\'activation du TPM', 'La vérification de la détection des disques', 'Le fond d\'écran de Windows'], [0, 1, 2],
    'Date/heure, TPM et détection des disques se règlent dans le firmware. Le fond d\'écran se règle dans Windows.');
  Q(C, 'Exercice 4 : poste UEFI compatible, mais CSM activé, Secure Boot désactivé et TPM 2.0 désactivé. Que faire avant d\'installer Windows 11 ?',
    ['Désactiver le CSM, activer le Secure Boot et activer le TPM', 'Changer le processeur', 'Ajouter de la RAM', 'Rien, Windows 11 s\'installera quand même'], 0,
    'Le matériel est compatible, seule la configuration du firmware bloque. On corrige les trois réglages dans l\'UEFI.', 4);
  Q(C, 'Quelle affirmation sur l\'interface du firmware est correcte ?',
    ['BIOS : navigation au clavier ; UEFI : interface graphique utilisable à la souris', 'BIOS : interface graphique ; UEFI : texte uniquement', 'Les deux ne s\'utilisent qu\'à la souris', 'On ne peut entrer dans l\'UEFI que depuis Windows'], 0,
    'L\'ancien BIOS se pilote au clavier, l\'UEFI moderne offre une interface graphique avec souris.');
  VF(C, 'La touche pour entrer dans le firmware est la même sur tous les ordinateurs.', false,
    'Faux : elle dépend du constructeur (Suppr, F2, F10, Esc…). Elle est souvent affichée brièvement au démarrage.');
  Q(C, 'Pourquoi peut-il être nécessaire de mettre à jour le firmware avant d\'installer un OS récent ?',
    ['Une version plus récente peut être nécessaire pour la compatibilité avec l\'OS', 'Pour accélérer la connexion Internet', 'Pour activer la licence Windows', 'Pour formater le disque'], 0,
    'La compatibilité firmware fait partie des prérequis : version BIOS/UEFI adaptée, mode UEFI, support Secure Boot.');

  /* ===== 4. Partitionnement et stockage ===== */
  C = 'partitionnement';
  Q(C, 'Que signifie « partitionner » un disque ?',
    ['Diviser un disque physique en parties logiques indépendantes', 'Effacer toutes les données du disque', 'Défragmenter le disque', 'Copier le disque sur un autre'], 0,
    'Chaque partition est un espace indépendant : système, données, récupération, EFI…');
  Q(C, 'Quel est l\'avantage principal de séparer le système et les données sur deux partitions ?',
    ['Pouvoir réinstaller l\'OS sans perdre les documents', 'Augmenter la quantité de RAM', 'Accélérer Internet', 'Économiser une licence'], 0,
    'Avec C: (système) et D: (données), on peut formater C: et réinstaller Windows sans toucher aux fichiers de l\'utilisateur.', 6);
  Q(C, 'Combien de partitions un disque MBR peut-il contenir au maximum ?',
    ['4 principales, ou 3 principales + 1 étendue', '128 principales', '2 principales', 'Un nombre illimité'], 0,
    'Le MBR est limité à 4 partitions principales (ou 3 + 1 étendue qui contient des partitions logiques).');
  Q(C, 'Quelle est la taille maximale d\'un disque utilisable en MBR ?',
    ['2 To', '4 Go', '32 Go', '18 Eo'], 0,
    'Au-delà de 2 To, il faut passer en GPT.');
  Q(C, 'Que signifie le sigle GPT ?',
    ['GUID Partition Table', 'General Partition Type', 'Global Primary Table', 'Gigabyte Partition Table'], 0,
    'GPT = GUID Partition Table, le schéma moderne utilisé avec l\'UEFI.');
  VF(C, 'GPT est le schéma de partitionnement recommandé avec un firmware UEFI.', true,
    'Vrai : c\'est le standard actuel, flexible, sûr et adapté aux gros disques.');
  Q(C, 'Que contient la partition EFI ?',
    ['Les fichiers de démarrage et les gestionnaires de boot', 'Les documents des utilisateurs', 'Le fichier d\'échange de Windows', 'Les sauvegardes automatiques'], 0,
    'La partition EFI (environ 100 Mo, en FAT32) contient les fichiers .efi lancés par le firmware UEFI.');
  VF(C, 'Sans partition EFI, un système en mode UEFI ne peut pas démarrer.', true,
    'Vrai : c\'est là que le firmware UEFI cherche le chargeur de démarrage.');
  Q(C, 'À quoi sert la partition de récupération ?',
    ['À restaurer ou réparer le système en cas de problème', 'À stocker les photos de l\'utilisateur', 'À accélérer le démarrage', 'À stocker la licence Windows'], 0,
    'Elle contient l\'environnement de réparation (WinRE) utilisé quand Windows ne démarre plus correctement.', 6);
  Q(C, 'Quelle est la différence entre une partition et un volume ?',
    ['Une partition formatée avec un système de fichiers devient un volume utilisable (C:, D:)', 'Ce sont exactement la même chose', 'Un volume est un disque physique entier', 'Une partition est un dossier de Windows'], 0,
    'La partition est un espace brut ; une fois formatée (NTFS, FAT32…), elle devient un volume reconnu par une lettre ou un point de montage.');
  Q(C, 'On installe Windows sur un disque de 4 To dans un PC UEFI moderne. Quel schéma choisir ?',
    ['GPT', 'MBR', 'FAT32', 'CSM'], 0,
    'MBR est limité à 2 To et lié au mode Legacy : GPT s\'impose.');
  Q(C, 'Exercice 6 : sur un Windows en UEFI, quelle partition fait environ 100 Mo ?',
    ['La partition système EFI', 'La partition C:', 'La partition de récupération', 'La partition de données D:'], 0,
    'Windows crée une petite partition EFI (≈ 100 Mo), une partition réservée (MSR), la partition C: et une partition de récupération.', 6);
  Q(C, 'Pourquoi la Gestion des disques empêche-t-elle de supprimer la partition EFI ou de récupération ?',
    ['Elles sont indispensables au démarrage et à la réparation du système', 'Elles sont vides', 'C\'est un bug de Windows', 'Elles appartiennent à un autre utilisateur'], 0,
    'Les supprimer rendrait le système impossible à démarrer ou à réparer : Windows les protège.', 6);
  M(C, 'Coche les bonnes pratiques de partitionnement vues en cours.',
    ['Séparer le système et les données', 'Prévoir de l\'espace libre pour les mises à jour', 'Utiliser GPT avec UEFI', 'Utiliser la même configuration pour tous les postes, quel que soit le métier'], [0, 1, 2],
    'On adapte le partitionnement au besoin métier : une configuration unique pour tous n\'est pas une bonne pratique.');
  VF(C, 'Installer un OS en mode UEFI sur un disque MBR peut provoquer une erreur de démarrage.', true,
    'Vrai : UEFI attend en principe un disque GPT. Le mauvais couple firmware / schéma est une cause classique d\'échec.');
  Q(C, 'Quel critère d\'un support de stockage désigne le temps nécessaire pour atteindre une donnée (très faible sur SSD) ?',
    ['Le temps d\'accès', 'La capacité', 'Le débit', 'Le format'], 0,
    'Capacité = quantité, débit = vitesse de lecture/écriture, temps d\'accès = délai avant d\'obtenir la donnée.');
  Q(C, 'Sous Linux, comment un volume est-il rendu accessible au système ?',
    ['Par un point de montage (un dossier, ex. /mnt ou /media)', 'Par une lettre de lecteur comme D:', 'Par la partition EFI', 'Par le BIOS'], 0,
    'Windows utilise des lettres (C:, D:), Linux monte les volumes dans des dossiers.');

  /* ===== 5. Processus de démarrage ===== */
  C = 'demarrage';
  O(C, 'Remets les étapes du démarrage d\'un ordinateur dans l\'ordre.',
    ['Mise sous tension', 'Signal Power Good', 'Initialisation du firmware (BIOS/UEFI)', 'POST (Power-On Self Test)', 'Chargement de la configuration BIOS/UEFI', 'Lecture des informations de démarrage (MBR ou partition EFI)', 'Chargement du bootloader', 'Chargement du système d\'exploitation'],
    'Chaque étape dépend de la précédente : si l\'une échoue, le démarrage s\'arrête là.', 7);
  O(C, 'Version courte : remets ces étapes du démarrage dans l\'ordre.',
    ['Mise sous tension', 'Power Good', 'POST', 'Bootloader', 'Chargement de l\'OS'],
    'Alimentation → tensions stables → test du matériel → chargeur de démarrage → système.');
  Q(C, 'Que confirme le signal « Power Good » ?',
    ['Que l\'alimentation fournit des tensions stables et correctes', 'Que la RAM ne contient pas d\'erreur', 'Que l\'OS est signé', 'Que la connexion réseau fonctionne'], 0,
    'Le PSU envoie Power Good à la carte mère quand les tensions sont correctes. Sans ce signal, rien ne démarre.');
  Q(C, 'Que signifie POST ?',
    ['Power-On Self Test', 'Power Output Supply Test', 'Primary OS Startup Task', 'Partition Order System Table'], 0,
    'Le POST est l\'auto-test du matériel à l\'allumage : CPU, RAM, GPU, clavier.');
  Q(C, 'Comment le POST signale-t-il une erreur matérielle ?',
    ['Par un message à l\'écran ou des bips sonores', 'Par un e-mail à l\'administrateur', 'Dans l\'Observateur d\'événements de Windows', 'Il ne signale jamais rien'], 0,
    'Windows n\'est pas encore chargé : le firmware utilise des messages ou des codes sonores (bips).');
  Q(C, 'Un poste affiche « No boot device found ». Que peut-on en déduire ?',
    ['Le POST est passé ; le disque n\'est pas détecté, l\'ordre de boot est faux ou aucun OS n\'est installé', 'L\'alimentation est en panne', 'La RAM est défectueuse', 'L\'écran est mal branché'], 0,
    'Le message vient du firmware, donc le matériel a passé le POST. On vérifie dans le firmware que le disque est présent et en première position.');
  Q(C, 'Quel est le bootloader de la plupart des distributions Linux ?',
    ['GRUB', 'Windows Boot Manager', 'boot.efi', 'POST'], 0,
    'Windows utilise Windows Boot Manager, Linux GRUB, macOS boot.efi.');
  Q(C, 'Quel est le bootloader utilisé par macOS ?',
    ['boot.efi', 'GRUB', 'Windows Boot Manager', 'DiskPart'], 0,
    'macOS démarre grâce à boot.efi.');
  Q(C, 'Quel est le rôle du bootloader ?',
    ['Faire le lien entre le firmware et l\'OS et lancer le système choisi', 'Tester la RAM et le processeur', 'Créer les partitions du disque', 'Fournir le courant aux composants'], 0,
    'C\'est un petit programme intermédiaire ; il peut afficher un menu pour choisir entre plusieurs OS (multi-boot).');
  Q(C, 'En mode UEFI, où le firmware trouve-t-il le programme de démarrage ?',
    ['Dans un fichier .efi de la partition EFI', 'Dans le premier secteur du disque (MBR)', 'Dans la RAM', 'Sur la partition de récupération'], 0,
    'UEFI → disque GPT → partition EFI → fichier .efi. En BIOS Legacy, c\'est le MBR qui contient le petit programme de lancement.');
  Q(C, 'En mode BIOS Legacy, que lit le firmware pour lancer le système ?',
    ['Le MBR, qui contient un petit programme lançant le bootloader', 'Un fichier .efi dans la partition EFI', 'Le fichier d\'échange', 'Le registre de Windows'], 0,
    'Le MBR (Master Boot Record) est au tout début du disque et contient le code de démarrage.');
  VF(C, 'Si une étape du démarrage échoue, les étapes suivantes ne peuvent pas s\'exécuter.', true,
    'Vrai : le démarrage est séquentiel. Pour diagnostiquer, on cherche l\'étape où ça s\'arrête.');
  Q(C, 'Le PC ne s\'allume pas du tout : aucun voyant, aucun ventilateur. Quelle étape est en cause ?',
    ['La mise sous tension (câble, prise, bouton, alimentation)', 'Le chargement du bootloader', 'Le chargement de l\'OS', 'La lecture de la partition EFI'], 0,
    'Sans courant, aucune autre étape ne peut commencer.', 7);
  Q(C, 'Au démarrage, le PC émet des bips et rien ne s\'affiche. Quelle étape a échoué ?',
    ['Le POST (un composant comme la RAM pose problème)', 'Le chargement de l\'OS', 'Le bootloader', 'La configuration réseau'], 0,
    'Les bips sont les codes d\'erreur du POST : on contrôle RAM, carte graphique, processeur.', 7);
  Q(C, 'Après une mise à jour, le logo Windows apparaît puis le système plante. Quelle étape est touchée ?',
    ['Le chargement du système d\'exploitation', 'Le POST', 'Le signal Power Good', 'La mise sous tension'], 0,
    'Firmware et bootloader ont fonctionné. On passe par l\'environnement de récupération (ex. désinstaller la mise à jour).', 7);
  O(C, 'Remets dans l\'ordre la méthode simple de diagnostic d\'un problème de démarrage.',
    ['Identifier à quelle étape le processus s\'arrête', 'Lire les messages d\'erreur affichés', 'Contrôler le firmware (ordre de boot, mode)', 'Vérifier le disque et les partitions'],
    'Une approche logique fait gagner du temps et évite les mauvaises manipulations.');
  Q(C, 'Quelle est la cause probable d\'une partition EFI manquante ?',
    ['Une erreur de partitionnement', 'Un clavier débranché', 'Un écran mal réglé', 'Un câble réseau défectueux'], 0,
    'Le cours associe « partition EFI manquante » à une erreur de partitionnement, et « bootloader corrompu » à une mauvaise installation ou un virus.');

  /* ===== 6. Installation de l'OS ===== */
  C = 'installation-os';
  Q(C, 'Comment crée-t-on correctement une clé USB d\'installation ?',
    ['Télécharger une ISO officielle puis utiliser un outil comme Rufus ou Media Creation Tool', 'Copier le fichier ISO sur la clé avec l\'Explorateur', 'Formater la clé en NTFS puis y coller l\'ISO', 'Renommer la clé en « BOOT »'], 0,
    'L\'outil rend la clé démarrable (secteur de boot, partition, fichiers extraits). Copier l\'ISO ne suffit pas.', 8);
  VF(C, 'Copier simplement le fichier ISO sur une clé USB suffit pour la rendre bootable.', false,
    'Faux : il faut un outil (Rufus, Media Creation Tool) qui prépare la clé pour le démarrage.');
  Q(C, 'Quel système de fichiers est recommandé pour une clé d\'installation démarrée en mode UEFI ?',
    ['FAT32', 'EXT4', 'APFS', 'exFAT uniquement'], 0,
    'Les firmwares UEFI lisent nativement le FAT32. Le NTFS peut fonctionner avec certains outils (ex. Rufus).');
  Q(C, 'Quel raccourci ouvre l\'invite de commandes pendant l\'installation de Windows ?',
    ['Maj + F10', 'Ctrl + Alt + Suppr', 'Win + R', 'Alt + F4'], 0,
    'Maj (Shift) + F10 ouvre une invite de commandes, utile pour lancer DiskPart.', 9);
  O(C, 'Remets dans l\'ordre les commandes pour nettoyer un disque avec DiskPart.',
    ['diskpart', 'list disk', 'select disk X', 'clean'],
    'On lance DiskPart, on liste les disques, on sélectionne le BON disque, puis clean efface toutes ses partitions.', 9);
  Q(C, 'Quel est l\'effet de la commande « clean » dans DiskPart ?',
    ['Elle supprime toutes les partitions du disque sélectionné : les données sont perdues', 'Elle supprime seulement les fichiers temporaires', 'Elle vérifie les erreurs du disque', 'Elle défragmente le disque'], 0,
    'clean réinitialise complètement le disque. C\'est irréversible.', 9);
  Q(C, 'Quel est le principal risque quand on utilise « clean » ?',
    ['Sélectionner le mauvais disque et effacer des données importantes', 'Faire surchauffer le processeur', 'Perdre la licence Windows', 'Infecter le poste avec un virus'], 0,
    'On vérifie le numéro et la taille du disque avec list disk, on sauvegarde, et si possible on débranche les autres disques.', 9);
  Q(C, 'Exercice 9 : le PC a un SSD de 512 Go vide et un HDD de 1 To plein de données. Où installer Windows ?',
    ['Sur le SSD de 512 Go', 'Sur le HDD de 1 To', 'Sur les deux à la fois', 'Sur la clé USB d\'installation'], 0,
    'Le SSD est vide et rapide. Le HDD contient des données à ne surtout pas effacer.', 9);
  Q(C, 'Quel type d\'installation est privilégié en entreprise ?',
    ['L\'installation propre (système neuf)', 'La mise à niveau d\'un ancien système', 'La copie d\'un PC privé', 'Aucune installation, on garde l\'ancien OS'], 0,
    'L\'installation propre garantit stabilité et performance. La mise à niveau n\'est possible que si un OS compatible est déjà présent.');
  Q(C, 'Après la copie des fichiers, le PC redémarre et relance sans cesse l\'installateur. Pourquoi ?',
    ['Il redémarre sur la clé USB, encore en tête de l\'ordre de boot', 'Le TPM est désactivé', 'Il manque de la RAM', 'Le pare-feu bloque l\'installation'], 0,
    'C\'est la « boucle d\'installation » : retirer la clé ou remettre le disque en premier dans l\'ordre de démarrage.');
  Q(C, 'Pourquoi faut-il bien choisir la disposition du clavier pendant l\'installation ?',
    ['Sinon le mot de passe tapé ne correspondra pas à celui prévu', 'Sinon l\'écran reste noir', 'Sinon le Wi-Fi ne fonctionne pas', 'Sinon la licence est refusée'], 0,
    'Avec un clavier QWERTY à la place d\'un QWERTZ suisse, les lettres changent de place : le mot de passe devient faux.');
  Q(C, 'En entreprise, quel type de compte utilise-t-on en général ?',
    ['Un compte d\'entreprise géré centralement (Active Directory / Azure AD)', 'Un compte local partagé par toute l\'équipe', 'Le compte Invité', 'Aucun compte'], 0,
    'Les comptes locaux servent aux postes isolés ou aux tests ; en entreprise, la gestion est centralisée.');
  M(C, 'Coche les pilotes essentiels à installer après l\'OS selon le cours.',
    ['Réseau', 'Chipset', 'Graphique', 'Économiseur d\'écran'], [0, 1, 2],
    'Réseau (Internet), chipset (stabilité) et graphique (affichage correct). Un économiseur d\'écran n\'est pas un pilote.');
  Q(C, 'Après l\'installation, la résolution de l\'écran est très faible. Cause probable ?',
    ['Le pilote de la carte graphique n\'est pas installé', 'Le TPM est désactivé', 'La partition EFI est trop petite', 'Le clavier est mal configuré'], 0,
    'Sans pilote, Windows utilise un affichage de base. On installe le pilote du GPU.', 10);
  Q(C, 'Exercice 10 : pas de réseau, car le pilote de la carte réseau manque. Que faire ?',
    ['Télécharger le pilote sur un autre PC et l\'apporter avec une clé USB', 'Lancer Windows Update', 'Attendre que Windows le trouve tout seul', 'Réinstaller Windows'], 0,
    'Sans réseau, Windows Update ne peut rien télécharger : on passe par un autre ordinateur et une clé USB.', 10);
  Q(C, 'Où repère-t-on un périphérique sans pilote ?',
    ['Dans le Gestionnaire de périphériques (icône d\'avertissement jaune)', 'Dans l\'Explorateur de fichiers', 'Dans les options d\'alimentation', 'Dans le menu Démarrer'], 0,
    'Le Gestionnaire de périphériques (devmgmt.msc) montre les périphériques inconnus ou en erreur.', 10);
  O(C, 'Remets dans l\'ordre les grandes étapes d\'une installation.',
    ['Démarrer sur le support d\'installation', 'Préparer ou sélectionner le disque', 'Copier les fichiers système', 'Configurer le système (nom, compte, mot de passe)'],
    'Chaque étape dépend de la précédente : une erreur bloque la suite.');
  M(C, 'Coche ce que le technicien vérifie pour valider une installation.',
    ['Le système démarre correctement', 'Le réseau fonctionne', 'Tous les périphériques sont reconnus', 'Le fond d\'écran est personnalisé'], [0, 1, 2],
    'Démarrage, réseau, périphériques et performances normales : le poste doit être prêt à l\'emploi.');
  Q(C, 'L\'installateur affiche un message d\'erreur en lisant ses fichiers. Cause probable ?',
    ['Le fichier ISO est corrompu', 'Le TPM est activé', 'Le clavier est en QWERTZ', 'Le pare-feu est actif'], 0,
    'On vérifie le support : retélécharger l\'ISO officielle et recréer la clé.', 8);
  VF(C, 'Le déploiement réseau (PXE) permet d\'installer automatiquement plusieurs postes en entreprise.', true,
    'Vrai : PXE évite de passer avec une clé USB sur chaque poste.');
  Q(C, 'Pendant l\'installation, impossible de supprimer ou formater les partitions (options grisées). Cause possible ?',
    ['Un conflit MBR / GPT ou une ancienne installation mal supprimée', 'Un écran trop petit', 'Une souris sans fil', 'Une licence OEM'], 0,
    'On ouvre l\'invite de commandes (Maj + F10) et on nettoie le disque avec DiskPart, après avoir vérifié que c\'est le bon.', 9);

  /* ===== 7. Configuration et maintien de l'OS ===== */
  C = 'configuration-os';
  Q(C, 'Quelle est la différence entre activation et enregistrement ?',
    ['L\'activation prouve l\'usage légal ; l\'enregistrement donne accès à des services (support, garantie)', 'Ce sont deux mots pour la même chose', 'L\'enregistrement est toujours obligatoire, pas l\'activation', 'L\'activation sert uniquement à recevoir de la publicité'], 0,
    'L\'enregistrement auprès du constructeur n\'est pas toujours obligatoire pour utiliser le système.');
  M(C, 'Coche les moyens d\'activer Windows vus en cours.',
    ['Automatiquement par Internet', 'Avec une clé produit', 'Via un serveur d\'activation d\'entreprise', 'En branchant un casque Bluetooth'], [0, 1, 2],
    'Internet, clé produit ou activation centralisée en entreprise.');
  Q(C, 'Qu\'est-ce qu\'une licence OEM ?',
    ['Une licence fournie avec le PC et liée à cette machine', 'Une licence libre que l\'on peut modifier', 'Un abonnement mensuel au cloud', 'Une licence valable sur un nombre illimité de PC'], 0,
    'OEM = Original Equipment Manufacturer : Windows préinstallé, incluse à l\'achat, limitée à la machine.');
  Q(C, 'Que permet une licence GPL ?',
    ['Utiliser, modifier et redistribuer le logiciel (sous la même licence)', 'Utiliser le logiciel seulement après paiement', 'Utiliser le logiciel sur une seule machine', 'Seulement lire le code sans le modifier'], 0,
    'La GPL (General Public License) est une licence libre, comme celle du noyau Linux.');
  Q(C, 'Exercice 11 : quelle suite bureautique est sous licence open source ?',
    ['LibreOffice', 'Microsoft 365', 'Adobe Photoshop', 'Windows 11'], 0,
    'LibreOffice, GIMP et VLC sont open source ; Microsoft 365 et Photoshop sont commerciaux (abonnement).', 11);
  Q(C, 'Quel risque une entreprise court-elle en utilisant un logiciel sans licence valide ?',
    ['Amendes et sanctions légales, notamment lors d\'un audit', 'Aucun risque', 'Un écran plus lumineux', 'Une connexion plus rapide'], 0,
    'Le non-respect des licences est un risque juridique et financier pour l\'entreprise.');
  Q(C, 'Le passage de Windows 10 à Windows 11 est…',
    ['Un upgrade', 'Un patch', 'Un hotfix', 'Une update cumulative'], 0,
    'Upgrade = passage à une version supérieure.');
  Q(C, 'Une correction urgente d\'une faille critique s\'appelle…',
    ['Un hotfix', 'Un upgrade', 'Une mise à jour de fonctionnalités', 'Un enregistrement'], 0,
    'Hotfix = correctif urgent. Patch = correction ciblée, Update = amélioration/correction régulière.');
  Q(C, 'Quel outil permet de gérer de façon centralisée les mises à jour Windows en entreprise ?',
    ['WSUS ou Intune', 'Rufus', 'DiskPart', 'msinfo32'], 0,
    'WSUS (Windows Server Update Services) ou Intune planifient et contrôlent la diffusion des correctifs.');
  Q(C, 'Quel module PowerShell fournit les commandes Get-WindowsUpdate et Install-WindowsUpdate ?',
    ['PSWindowsUpdate', 'PSReadLine', 'Pester', 'NetTCPIP'], 0,
    'Le module PSWindowsUpdate doit être installé pour utiliser ces commandes.');
  M(C, 'Coche les bonnes pratiques de mise à jour.',
    ['Sauvegarder avant une mise à jour importante', 'Planifier les redémarrages', 'Utiliser les sources officielles', 'Désactiver l\'antivirus pendant plusieurs jours'], [0, 1, 2],
    'Sources officielles, sauvegarde, redémarrages planifiés, journal de maintenance et information des utilisateurs.');
  Q(C, 'Pourquoi utiliser un compte utilisateur standard au quotidien ?',
    ['Pour limiter les dégâts en cas d\'erreur ou de malware', 'Pour avoir plus de RAM', 'Pour que Windows démarre plus vite', 'Parce que les comptes administrateurs sont payants'], 0,
    'Un malware lancé depuis un compte standard ne peut pas modifier tout le système.', 12);
  Q(C, 'Un service graphisme imprime des PDF complexes. Quel pilote universel d\'impression convient le mieux ?',
    ['PostScript', 'PCL', 'Pilote de classe Windows', 'Aucun pilote'], 0,
    'PostScript (Adobe) offre une excellente fidélité pour les PDF et images ; PCL convient à la bureautique.');
  Q(C, 'Quelle est la limite d\'un pilote universel (générique) ?',
    ['Il n\'offre qu\'une compatibilité minimale : les fonctions avancées manquent', 'Il est toujours plus performant que le pilote officiel', 'Il remplace totalement le pilote du constructeur', 'Il est interdit en entreprise'], 0,
    'Les pilotes universels dépannent, mais le pilote officiel reste nécessaire pour exploiter tout le matériel.');
  Q(C, 'Quel réglage d\'énergie réduit la consommation quand le poste est inactif ?',
    ['La mise en veille', 'L\'augmentation de la luminosité', 'Le mode performances maximales', 'La désactivation du pare-feu'], 0,
    'Mise en veille, extinction de l\'écran et gestion du processeur réduisent la consommation.');
  M(C, 'Coche les points de contrôle du maintien opérationnel.',
    ['Licence activée', 'Mises à jour installées', 'Horloge synchronisée', 'Fond d\'écran personnalisé'], [0, 1, 2],
    'Licence, mises à jour, matériel reconnu, horloge et paramètres d\'énergie.', 13);
  VF(C, 'Un Windows non activé affiche des restrictions et un message permanent à l\'écran.', true,
    'Vrai : c\'est le signe qu\'il faut activer la licence.');
  Q(C, 'Exercice 12 : quel nom donner à un poste en entreprise ?',
    ['Un nom qui respecte la convention interne (ex. service + numéro)', 'Le nom aléatoire attribué par Windows', 'Le prénom de l\'utilisateur seulement', 'Toujours « PC »'], 0,
    'Le nom identifie le poste sur le réseau : une convention claire facilite la gestion du parc.', 12);
  Q(C, 'Où vérifie-t-on l\'activation de Windows ?',
    ['Paramètres → Système → Activation', 'Dans le Gestionnaire de périphériques', 'Dans le BIOS', 'Dans la Gestion des disques'], 0,
    'La page Activation indique si Windows est activé et permet d\'entrer une clé produit.', 13);

  /* ===== 8. Ergonomie ===== */
  C = 'ergonomie';
  Q(C, 'À quelle hauteur placer l\'écran ?',
    ['Le haut de l\'écran au niveau des yeux', 'Le bas de l\'écran au niveau des yeux', 'Le plus bas possible sur le bureau', 'Au-dessus de la tête'], 0,
    'On doit lire le haut de l\'écran sans lever ni baisser la tête.', 14);
  Q(C, 'À quelle distance des yeux placer l\'écran ?',
    ['Environ 60 à 70 cm (une longueur de bras)', 'Environ 20 cm', 'Environ 1,5 m', 'Peu importe'], 0,
    'Une longueur de bras, soit 60 à 70 cm environ.');
  Q(C, 'Quelle position des avant-bras est recommandée ?',
    ['Parallèles au sol, coude à environ 90°', 'Levés vers le haut', 'Posés plus haut que les épaules', 'Pendants le long du corps'], 0,
    'Avant-bras parallèles au sol, angle d\'environ 90°, poignets droits.');
  Q(C, 'Comment placer l\'écran par rapport à une fenêtre ?',
    ['Perpendiculairement, pour éviter les reflets', 'Face à la fenêtre', 'Dos à la fenêtre', 'Collé contre la vitre'], 0,
    'Perpendiculaire à la fenêtre : ni reflets, ni éblouissement.');
  Q(C, 'Quelle est la hauteur moyenne recommandée d\'un bureau ?',
    ['72 à 75 cm', '50 à 55 cm', '90 à 100 cm', '110 cm'], 0,
    'Idéalement, un bureau réglable permet d\'alterner assis et debout.');
  Q(C, 'Quelle température recommande-t-on dans un bureau ?',
    ['Entre 20 et 24 °C', 'Entre 15 et 17 °C', 'Entre 26 et 30 °C', 'Moins de 12 °C'], 0,
    '20–24 °C selon la saison, en évitant les courants d\'air.');
  Q(C, 'Que dit la règle des « 20-20-20 » ?',
    ['Toutes les 20 minutes, regarder au loin pendant 20 secondes', 'Travailler 20 minutes puis faire 20 minutes de pause', 'Placer l\'écran à 20 cm', 'Faire 20 étirements toutes les 20 heures'], 0,
    'Regarder au loin repose les yeux et réduit la fatigue visuelle.');
  Q(C, 'Quelle fréquence de pause le cours recommande-t-il ?',
    ['5 minutes toutes les 45 à 60 minutes', '1 heure toutes les 2 heures', 'Aucune pause si le poste est ergonomique', '30 secondes par jour'], 0,
    'Même avec un poste bien réglé, le corps a besoin de bouger : se lever, s\'étirer, marcher.');
  Q(C, 'Que signifie TMS ?',
    ['Troubles musculosquelettiques', 'Temps moyen de sommeil', 'Test de mise en service', 'Taux de mémoire système'], 0,
    'Les TMS touchent muscles, tendons et articulations (dos, nuque, poignets) ; une bonne ergonomie les prévient.');
  Q(C, 'Quelle chaise est recommandée ?',
    ['Réglable en hauteur, 5 roulettes, avec soutien lombaire', 'Un tabouret fixe sans dossier', 'Une chaise à 3 pieds', 'Un canapé'], 0,
    'Dossier légèrement incliné et soutien lombaire ajusté à la courbure du dos.', 14);
  M(C, 'Coche les mauvaises postures fréquentes.',
    ['Croiser les jambes', 'Se pencher vers l\'écran', 'Travailler sur un portable sans support surélevé', 'Garder les pieds à plat au sol'], [0, 1, 2],
    'Pieds à plat au sol (ou sur un repose-pied) est au contraire la bonne posture.');
  Q(C, 'Quel est le principe de base de l\'ergonomie ?',
    ['Adapter le travail à l\'humain, et non l\'inverse', 'Adapter l\'humain au matériel disponible', 'Acheter le matériel le plus cher', 'Réduire le nombre de pauses'], 0,
    'Ergonomie = santé + confort + productivité.');
  Q(C, 'Exercice 14 : l\'écran est trop bas. Quelle correction proposer ?',
    ['Le rehausser à hauteur des yeux pour réduire les tensions cervicales', 'Baisser la chaise', 'Augmenter la luminosité', 'Changer de clavier'], 0,
    'Un écran trop bas fait pencher la tête : douleurs de nuque (cervicales).', 14);
  Q(C, 'Combien de temps aérer la pièce, plusieurs fois par jour ?',
    ['5 à 10 minutes', '10 secondes', '2 heures', 'Jamais, cela refroidit le matériel'], 0,
    'Aérer 5 à 10 minutes plusieurs fois par jour améliore la qualité de l\'air ; les plantes peuvent aussi aider.');
  VF(C, 'Pour l\'éclairage, on favorise la lumière naturelle avec un éclairage indirect et réglable.', true,
    'Vrai : on évite surtout les reflets sur l\'écran.');
  Q(C, 'Où placer la souris ?',
    ['Proche du clavier', 'À l\'autre bout du bureau', 'Sur les genoux', 'Derrière l\'écran'], 0,
    'Souris proche du clavier, de taille adaptée à la main, avec repose-poignet si nécessaire.');

  /* ===== 9. Gestion des données et des accès ===== */
  C = 'donnees-acces';
  Q(C, 'Quelle est la principale limite du système de fichiers FAT32 ?',
    ['Un fichier ne peut pas dépasser 4 Go', 'Il n\'est reconnu que par Linux', 'Il ne fonctionne pas sur les clés USB', 'Il ne gère pas les dossiers'], 0,
    'FAT32 est compatible partout, mais limité à 4 Go par fichier.');
  Q(C, 'Quel système de fichiers Windows gère les permissions et la journalisation ?',
    ['NTFS', 'FAT32', 'EXT4', 'APFS'], 0,
    'NTFS : sécurisé, journalisé, gros fichiers. C\'est le système de fichiers de Windows.');
  Q(C, 'Quel est le système de fichiers courant sous Linux ?',
    ['EXT4', 'NTFS', 'APFS', 'FAT16'], 0,
    'EXT4 est fiable et rapide, mais Windows ne le lit pas nativement.');
  Q(C, 'Quel système de fichiers est utilisé par macOS et optimisé pour les SSD ?',
    ['APFS', 'EXT4', 'NTFS', 'FAT32'], 0,
    'APFS (Apple File System) n\'est pas compatible nativement avec Windows et Linux.');
  Q(C, 'Pour une clé USB partagée entre Windows et macOS avec des vidéos de plus de 4 Go, quel système choisir ?',
    ['exFAT', 'FAT32', 'EXT4', 'APFS'], 0,
    'exFAT gère les gros fichiers et est reconnu par Windows et macOS : idéal pour les supports amovibles.');
  Q(C, 'Quel type de compte a les droits les plus restreints ?',
    ['Invité', 'Utilisateur standard', 'Administrateur', 'Compte système'], 0,
    'Administrateur = tous les droits, standard = droits limités, invité = accès très restreint.');
  Q(C, 'Qu\'est-ce que le principe du moindre privilège ?',
    ['Donner uniquement les droits nécessaires au travail de chacun', 'Donner tous les droits à tout le monde pour gagner du temps', 'Retirer tous les droits aux utilisateurs', 'Donner les droits aux plus anciens employés'], 0,
    'Moins de droits = moins de risques de mauvaise manipulation et un malware moins dangereux.', 15);
  Q(C, 'Pourquoi attribuer les permissions à des groupes plutôt qu\'à chaque utilisateur ?',
    ['Cela simplifie l\'administration (arrivées, départs) et réduit les erreurs', 'Parce que Windows interdit les droits individuels', 'Pour que tout le monde ait les mêmes droits', 'Pour accélérer le réseau'], 0,
    'Un nouvel employé de la comptabilité ? On l\'ajoute au groupe « Comptabilité » et il reçoit tous les bons droits.', 15);
  Q(C, 'Un dossier partagé a la permission de partage « Lecture » et la permission NTFS « Modification ». Que peut faire l\'utilisateur via le réseau ?',
    ['Seulement lire (le droit le plus restrictif s\'applique)', 'Modifier et supprimer', 'Contrôle total', 'Rien du tout'], 0,
    'Par le réseau, partage et NTFS se combinent : c\'est le plus restrictif qui gagne.');
  Q(C, 'Même cas (partage « Lecture », NTFS « Modification »), mais l\'utilisateur ouvre le dossier directement sur la machine. Que peut-il faire ?',
    ['Modifier (seules les permissions NTFS s\'appliquent en local)', 'Seulement lire', 'Rien du tout', 'Contrôle total'], 0,
    'Les permissions de partage ne s\'appliquent qu\'aux accès réseau ; en local, seul NTFS compte.');
  Q(C, 'Quelle permission NTFS permet de lire, modifier et supprimer des fichiers, sans pouvoir changer les autorisations ?',
    ['Modification', 'Contrôle total', 'Lecture et exécution', 'Lecture'], 0,
    'Contrôle total permet en plus de modifier les permissions et de prendre possession.');
  Q(C, 'Qu\'est-ce que l\'héritage des permissions ?',
    ['Les sous-dossiers reprennent automatiquement les droits du dossier parent', 'Les droits d\'un employé passent à son remplaçant', 'Les fichiers copiés gardent toujours leurs droits', 'Les droits disparaissent après 30 jours'], 0,
    'Pratique pour ne pas tout reconfigurer, mais une mauvaise configuration se propage à tous les sous-dossiers.');
  VF(C, 'Les permissions NTFS s\'appliquent en local ET lors d\'un accès par le réseau.', true,
    'Vrai. Les permissions de partage, elles, ne s\'appliquent qu\'aux accès réseau.');
  VF(C, 'Les permissions de partage s\'appliquent aussi quand on ouvre le dossier localement sur la machine.', false,
    'Faux : elles ne concernent que les accès par le réseau.');
  Q(C, 'Sous Windows, comment un disque ou une clé USB est-il rendu accessible ?',
    ['Par une lettre de lecteur (D:, E:…)', 'Par un dossier /media', 'Par la partition EFI', 'Par le BIOS uniquement'], 0,
    'C\'est le point de montage de Windows. Sous Linux, on monte dans un dossier (/mnt, /media).');
  M(C, 'Coche les mesures de sécurisation des données vues en cours.',
    ['Utiliser des mots de passe sécurisés', 'Sauvegarder régulièrement', 'Verrouiller sa session quand on s\'absente', 'Partager le compte administrateur avec l\'équipe'], [0, 1, 2],
    'On évite au contraire le partage de comptes et on limite les droits administrateur.');
  Q(C, 'Exercice 15 : quel groupe reçoit le contrôle total sur tous les dossiers de l\'entreprise ?',
    ['Admins-IT', 'Tous', 'Comptabilité', 'RH'], 0,
    'Seuls les administrateurs informatiques ont le contrôle total (sauvegardes, maintenance) ; chaque service n\'accède qu\'à son dossier.', 15);
  Q(C, 'Quel raccourci verrouille la session Windows quand on quitte son poste ?',
    ['Win + L', 'Ctrl + C', 'Alt + Tab', 'Win + D'], 0,
    'Verrouiller sa session empêche quelqu\'un d\'utiliser le poste en votre absence.');

  /* ===== 10. Réseau et sécurité ===== */
  C = 'reseau-securite';
  Q(C, 'À quoi sert une adresse IP ?',
    ['Identifier un appareil sur le réseau pour qu\'il puisse communiquer', 'Chiffrer les données', 'Bloquer les virus', 'Mesurer le débit Internet'], 0,
    'Exemple : 192.168.1.10. Sans adresse IP valide, le poste ne peut pas communiquer.');
  M(C, 'Coche les paramètres à saisir pour une configuration IP manuelle.',
    ['L\'adresse IP', 'Le masque de sous-réseau', 'La passerelle', 'Le numéro de série du switch'], [0, 1, 2],
    'Adresse IP, masque, passerelle et DNS. Le numéro de série du switch n\'a rien à faire là.');
  Q(C, 'Que fait un serveur DHCP ?',
    ['Il attribue automatiquement l\'adresse IP, le masque, la passerelle et le DNS', 'Il traduit les noms de domaine en adresses IP', 'Il bloque les connexions entrantes', 'Il chiffre la connexion Wi-Fi'], 0,
    'DHCP = configuration automatique, rapide et sans erreur. La traduction de noms, c\'est le DNS.');
  Q(C, 'Quel est le rôle du DNS ?',
    ['Traduire un nom de domaine (google.com) en adresse IP', 'Attribuer les adresses IP', 'Relier le réseau local à Internet', 'Filtrer les sites web'], 0,
    'Sans DNS, il faudrait taper l\'adresse IP de chaque site.');
  Q(C, 'Quel est le rôle de la passerelle par défaut ?',
    ['Permettre de sortir du réseau local, par exemple vers Internet', 'Donner un nom au poste', 'Stocker les mots de passe', 'Analyser les virus'], 0,
    'La passerelle est en général le routeur (ou la box) du réseau.');
  Q(C, 'ping 8.8.8.8 répond, mais ping google.com échoue. Où est le problème ?',
    ['Dans la résolution DNS', 'Dans le câble réseau', 'Dans la carte réseau', 'Dans la passerelle'], 0,
    'Le chemin vers Internet fonctionne (l\'IP répond) ; seule la traduction du nom échoue : c\'est le DNS.', 16);
  Q(C, 'Quelle commande affiche la configuration IP complète du poste ?',
    ['ipconfig /all', 'ping', 'nslookup', 'chkdsk'], 0,
    'ipconfig /all montre IP, masque, passerelle, DNS, adresse MAC et état du DHCP.', 16);
  Q(C, 'Quel outil sert à tester la résolution DNS ?',
    ['nslookup', 'ipconfig /release', 'tracert', 'diskpart'], 0,
    'nslookup interroge le serveur DNS et affiche l\'adresse IP correspondant à un nom.', 16);
  Q(C, 'Quels appareils configure-t-on souvent avec une adresse IP manuelle (fixe) ?',
    ['Les serveurs et les imprimantes réseau', 'Les smartphones des visiteurs', 'Tous les PC portables', 'Les claviers sans fil'], 0,
    'Leur adresse ne doit pas changer pour que les autres machines les retrouvent.');
  Q(C, 'À quoi sert un VPN ?',
    ['Créer un tunnel sécurisé entre l\'ordinateur et un réseau distant (ex. entreprise)', 'Accélérer le processeur', 'Attribuer des adresses IP', 'Remplacer l\'antivirus'], 0,
    'Indispensable en télétravail ou sur un Wi-Fi public : il protège la confidentialité des échanges.');
  Q(C, 'À quoi sert un proxy en entreprise ?',
    ['Contrôler ou filtrer l\'accès à Internet', 'Distribuer les adresses IP', 'Chiffrer le disque dur', 'Imprimer en réseau'], 0,
    'Un proxy mal configuré peut empêcher l\'accès à certains sites.', 16);
  Q(C, 'Quel chiffrement protège un réseau Wi-Fi moderne ?',
    ['WPA2 / WPA3', 'FAT32', 'GPT', 'PXE'], 0,
    'WPA2/WPA3 = chiffrement + mot de passe.');
  Q(C, 'Comment s\'appelle un logiciel malveillant qui chiffre les données et exige une rançon ?',
    ['Un ransomware', 'Un spyware', 'Un pare-feu', 'Un pilote'], 0,
    'Le spyware espionne, le virus infecte des fichiers, le ransomware chiffre et rançonne.');
  Q(C, 'Comment s\'appelle un logiciel qui collecte discrètement des informations sur l\'utilisateur ?',
    ['Un spyware (logiciel espion)', 'Un ransomware', 'Un hotfix', 'Un bootloader'], 0,
    'Le spyware agit sans l\'autorisation de l\'utilisateur.');
  Q(C, 'Un logiciel fonctionne, mais ne peut pas accéder au réseau. Cause probable ?',
    ['Il est bloqué par le pare-feu', 'La RAM est pleine', 'Le TPM est désactivé', 'Le clavier est en QWERTY'], 0,
    'On vérifie les règles du pare-feu et on autorise l\'application si elle est légitime.');
  Q(C, 'Quel est l\'avantage d\'une connexion Ethernet par rapport au Wi-Fi ?',
    ['Elle est plus stable, rapide et peu sensible aux interférences', 'Elle n\'a pas besoin de câble', 'Elle fonctionne sans adresse IP', 'Elle remplace le pare-feu'], 0,
    'Ethernet (câble RJ45) est privilégié en entreprise et pour les serveurs.', 16);
  Q(C, 'Exercice 16 : le mot de passe de l\'utilisateur est « 1234 ». Quel est le risque ?',
    ['Il peut être deviné très vite (attaque par force brute)', 'Il ralentit le démarrage', 'Il bloque les mises à jour', 'Il désactive le pare-feu'], 0,
    'On impose un mot de passe long, unique et difficile à deviner, conforme à la politique de l\'entreprise.', 16);
  VF(C, 'Un bon antivirus protège parfaitement un poste, même si l\'utilisateur n\'applique aucune bonne pratique.', false,
    'Faux : aucune protection n\'est parfaite sans bonnes pratiques (mots de passe forts, sources fiables, verrouillage…).');
  Q(C, 'Une règle de pare-feu qui contrôle les connexions arrivant de l\'extérieur vers le poste est une règle…',
    ['Entrante', 'Sortante', 'DHCP', 'DNS'], 0,
    'Règles entrantes = vers le poste ; règles sortantes = du poste vers l\'extérieur.');

  /* ===== 11. Supervision et diagnostic ===== */
  C = 'supervision';
  Q(C, 'Le poste devient lent après quelques heures. Quel outil ouvrir en premier ?',
    ['Le Gestionnaire des tâches (ou le Moniteur de ressources)', 'DiskPart', 'Le BIOS', 'Rufus'], 0,
    'Il montre quels processus consomment le plus de CPU et de RAM.', 17);
  Q(C, 'Une application se bloque régulièrement. Quel outil permet de consulter ses erreurs ?',
    ['L\'Observateur d\'événements', 'Le Gestionnaire de périphériques', 'La Gestion des disques', 'Les options d\'alimentation'], 0,
    'L\'Observateur d\'événements (eventvwr.msc) enregistre les erreurs des applications et du système.', 17);
  Q(C, 'Le poste redémarre parfois sans prévenir. Que faire en premier ?',
    ['Consulter les erreurs critiques dans l\'Observateur d\'événements, puis vérifier température et alimentation', 'Réinstaller Windows immédiatement', 'Changer la souris', 'Désactiver le pare-feu'], 0,
    'Les causes possibles : surchauffe, alimentation défectueuse, pilote instable ou erreur système.', 17);
  Q(C, 'Un périphérique affiche un triangle jaune dans le Gestionnaire de périphériques. Que faire ?',
    ['Installer ou mettre à jour son pilote', 'Formater le disque', 'Changer l\'ordre de démarrage', 'Désactiver le Secure Boot'], 0,
    'Le triangle signale un pilote manquant, corrompu, ou un périphérique défectueux.', 17);
  Q(C, 'Qu\'est-ce que la méthode « en entonnoir » ?',
    ['Partir des causes les plus simples et probables pour aller vers les plus techniques', 'Changer tout le matériel d\'un coup', 'Commencer par réinstaller l\'OS', 'Tester les causes au hasard'], 0,
    'On élimine d\'abord le simple (Wi-Fi activé ? câble ?) avant de toucher aux pilotes ou au matériel.', 17);
  O(C, 'Exercice 17 : remets dans l\'ordre le diagnostic d\'un problème Wi-Fi.',
    ['Vérifier que le Wi-Fi est activé sur le poste', 'Vérifier si d\'autres appareils accèdent au même réseau', 'Vérifier l\'adaptateur dans le Gestionnaire de périphériques', 'Vérifier la configuration IP (ipconfig)', 'Mettre à jour ou réinstaller le pilote Wi-Fi', 'Tester un autre réseau ou une connexion filaire'],
    'Du plus simple au plus technique ; si rien ne marche, on envisage de remplacer le matériel réseau.', 17);
  Q(C, 'Le disque système est presque plein. Quelle première action ?',
    ['Supprimer les fichiers temporaires, vider la corbeille, désinstaller les logiciels inutiles', 'Formater le disque', 'Ajouter de la RAM', 'Désactiver Windows Update'], 0,
    'Un disque saturé ralentit tout le système ; on libère de l\'espace avant toute chose.', 17);
  Q(C, 'Quel raccourci ouvre directement le Gestionnaire des tâches ?',
    ['Ctrl + Maj + Échap', 'Win + L', 'Maj + F10', 'Alt + F4'], 0,
    'Ctrl + Maj + Échap (Ctrl + Shift + Esc).');
  Q(C, 'La RAM utilisée par un programme augmente sans arrêt pendant des heures, jusqu\'à ralentir le poste. Comment appelle-t-on ce problème ?',
    ['Une fuite mémoire', 'Un disque fragmenté', 'Un conflit MBR / GPT', 'Un signal Power Good'], 0,
    'Le programme ne libère pas la mémoire qu\'il n\'utilise plus. Redémarrer l\'application (ou la mettre à jour) règle le symptôme.', 17);
  Q(C, 'Un utilisateur n\'a plus Internet. Quelle est la première vérification pour isoler le problème ?',
    ['Regarder si les autres appareils ont Internet', 'Réinstaller le pilote réseau', 'Changer la carte réseau', 'Formater le poste'], 0,
    'Si personne n\'a Internet, le problème est le réseau ; sinon, il vient du poste.', 17);
  M(C, 'Coche les ressources à analyser quand un poste est lent.',
    ['Le processeur (CPU)', 'La mémoire vive (RAM)', 'Le stockage (espace libre, état)', 'La couleur du fond d\'écran'], [0, 1, 2],
    'CPU, RAM, stockage et réseau : un ralentissement est souvent une combinaison de plusieurs causes.', 17);
  Q(C, 'Pourquoi suivre une méthode de diagnostic structurée ?',
    ['Pour trouver la vraie cause rapidement, sans perdre de temps sur des hypothèses non vérifiées', 'Pour remplir un formulaire', 'Pour pouvoir facturer plus d\'heures', 'Parce que c\'est obligatoire dans Windows'], 0,
    'Une méthode réduit les erreurs, accélère l\'intervention et limite l\'impact sur l\'utilisateur.', 17);
  Q(C, 'Où désactive-t-on les programmes qui se lancent au démarrage de Windows 10/11 ?',
    ['Gestionnaire des tâches, onglet « Démarrage »', 'Observateur d\'événements', 'DiskPart', 'Gestion des disques'], 0,
    'Moins de programmes au démarrage = démarrage plus rapide et moins de ressources utilisées.', 17);
  VF(C, 'Avant de remplacer la carte Wi-Fi, il faut d\'abord vérifier les causes simples : Wi-Fi activé, autres appareils, pilote.', true,
    'Vrai : c\'est le principe de l\'entonnoir. Le remplacement du matériel vient en dernier.', 17);
  Q(C, 'Le Wi-Fi ne fonctionne plus. Quel outil montre l\'état de l\'adaptateur et de son pilote ?',
    ['Le Gestionnaire de périphériques', 'L\'Observateur d\'événements', 'Le Moniteur de ressources', 'La Gestion des disques'], 0,
    'Il indique si l\'adaptateur est reconnu, désactivé ou en erreur, et permet de mettre à jour le pilote.', 17);

  /* ---------------------------------------------------------------
     Exposition (tests) puis construction de l'interface
     --------------------------------------------------------------- */
  BANK.forEach(function (q, i) { q.id = i; });
  var CH = {};
  CHAPS.forEach(function (c) { CH[c.id] = c; });
  if (typeof window !== 'undefined') window.M187Quiz = { bank: BANK, chapters: CHAPS };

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
  var KEY_BEST = 'm187-quiz-best', KEY_PREFS = 'm187-quiz-prefs';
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
