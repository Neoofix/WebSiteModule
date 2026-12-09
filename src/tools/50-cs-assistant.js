/* =====================================================================
   50-cs-assistant.js — Assistant générateur de code C# (M319)
   L'élève décrit ce dont il a besoin en français (« une boucle for qui
   tourne 7 fois », « demander un nombre entre 1 et 10 »…) et l'assistant
   lui donne du code C# prêt à copier, dans le style du cours.
   Ce n'est PAS une IA : une analyse de mots-clés (tolérante aux fautes),
   l'extraction de paramètres (nombres, intervalles, noms, messages…) et
   une base de « recettes » qui génèrent le code.
   Moteur PUR (aucun accès au DOM) : testable dans Node.
   API :
     CS.assist(texte) → { compris, interpretation, resultats: [...], suggestions }
     CS.assistExamples → exemples de demandes
   Les sorties d'exemple sont calculées ici puis vérifiées (tests) avec
   CS.run(code, io, { culture: 'fr-CH', seed: CS.assistSeed }).
   ===================================================================== */
(function () {
  'use strict';
  var G = typeof window !== 'undefined' ? window : globalThis;
  var CS = G.CS = G.CS || {};

  // Fonctions de la Bibliothèque du site (copie exacte, id = fiche #lib-…)
  var LIB = {
    GetIntFromUser: { id: 'lib-get-int', deps: [], code: "// Demande un nombre entier à l'utilisateur.\n// Tant que la saisie n'est pas un entier valide, on redemande.\nint GetIntFromUser(string question)\n{\n    int nombre;\n    Console.WriteLine(question);\n\n    // int.TryParse essaie de convertir le texte en int :\n    //  - renvoie true  si ça marche (et met le résultat dans \"nombre\")\n    //  - renvoie false si ça rate (\"abc\", \"3,5\", \"\" ...)\n    while (!int.TryParse(Console.ReadLine(), out nombre))\n    {\n        Console.WriteLine(\"Ce n'est pas un nombre entier. Réessayez :\");\n    }\n\n    return nombre;\n}" },
    GetIntBetweenFromUser: { id: 'lib-get-int-between', deps: [], code: "// Demande un entier compris entre min et max (bornes incluses).\n// Redemande si ce n'est pas un nombre OU s'il est hors limites.\nint GetIntBetweenFromUser(string question, int min, int max)\n{\n    int nombre;\n    Console.WriteLine(question);\n\n    // || = \"OU\" : il suffit qu'UNE condition soit vraie pour redemander.\n    // Si TryParse échoue, C# ne regarde même pas la suite.\n    while (!int.TryParse(Console.ReadLine(), out nombre) || nombre < min || nombre > max)\n    {\n        Console.WriteLine($\"Erreur : entrez un nombre entre {min} et {max} :\");\n    }\n\n    return nombre;\n}" },
    GetPositiveIntFromUser: { id: 'lib-get-positive-int', deps: [], code: "// Demande un entier >= 0 (refuse les nombres négatifs).\nint GetPositiveIntFromUser(string question)\n{\n    int nombre;\n    Console.WriteLine(question);\n\n    while (!int.TryParse(Console.ReadLine(), out nombre) || nombre < 0)\n    {\n        Console.WriteLine(\"Erreur : entrez un nombre entier positif (0 ou plus) :\");\n    }\n\n    return nombre;\n}" },
    GetDoubleFromUser: { id: 'lib-get-double', deps: [], code: "// Demande un nombre à virgule. Accepte \"12,5\" ET \"12.5\".\ndouble GetDoubleFromUser(string question)\n{\n    double nombre;\n    Console.WriteLine(question);\n\n    // ?? \"\" : si ReadLine ne renvoie rien (null), on prend un texte vide\n    string saisie = Console.ReadLine() ?? \"\";\n\n    // 1) On remplace la virgule par un point : \"12,5\" devient \"12.5\"\n    // 2) On convertit avec InvariantCulture = la culture \"neutre\" qui\n    //    utilise TOUJOURS le point comme séparateur décimal\n    while (!double.TryParse(saisie.Replace(',', '.'), System.Globalization.CultureInfo.InvariantCulture, out nombre))\n    {\n        Console.WriteLine(\"Ce n'est pas un nombre valide (ex : 12,5). Réessayez :\");\n        saisie = Console.ReadLine() ?? \"\";\n    }\n\n    return nombre;\n}" },
    GetDoubleBetweenFromUser: { id: 'lib-get-double-between', deps: ['GetDoubleFromUser'], code: "// Demande un double entre min et max (inclus).\n// Dépend de : GetDoubleFromUser\ndouble GetDoubleBetweenFromUser(string question, double min, double max)\n{\n    double nombre = GetDoubleFromUser(question);\n\n    while (nombre < min || nombre > max)\n    {\n        Console.WriteLine($\"Erreur : le nombre doit être entre {min} et {max}.\");\n        nombre = GetDoubleFromUser(question);\n    }\n\n    return nombre;\n}" },
    GetStringFromUser: { id: 'lib-get-string', deps: [], code: "// Demande un texte non vide (les espaces autour sont retirés).\nstring GetStringFromUser(string question)\n{\n    Console.WriteLine(question);\n    string texte = (Console.ReadLine() ?? \"\").Trim();\n\n    while (texte == \"\")\n    {\n        Console.WriteLine(\"Vous n'avez rien écrit. Réessayez :\");\n        texte = (Console.ReadLine() ?? \"\").Trim();\n    }\n\n    return texte;\n}" },
    GetYesNoFromUser: { id: 'lib-get-yes-no', deps: [], code: "// Pose une question oui/non. Retourne true pour oui, false pour non.\nbool GetYesNoFromUser(string question)\n{\n    while (true)\n    {\n        Console.WriteLine(question);\n        // Trim enlève les espaces, ToLower met tout en minuscules\n        string reponse = (Console.ReadLine() ?? \"\").Trim().ToLower();\n\n        if (reponse == \"o\" || reponse == \"oui\" || reponse == \"y\" || reponse == \"yes\")\n        {\n            return true;\n        }\n        if (reponse == \"n\" || reponse == \"non\" || reponse == \"no\")\n        {\n            return false;\n        }\n\n        Console.WriteLine(\"Répondez par o (oui) ou n (non).\");\n    }\n}" },
    GetLetterFromUser: { id: 'lib-get-letter', deps: [], code: "// Demande UNE lettre. Retourne la lettre en MAJUSCULE.\nchar GetLetterFromUser(string question)\n{\n    Console.WriteLine(question);\n    string saisie = (Console.ReadLine() ?? \"\").Trim();\n\n    // Valide seulement si : exactement 1 caractère ET c'est une lettre\n    while (saisie.Length != 1 || !char.IsLetter(saisie[0]))\n    {\n        Console.WriteLine(\"Entrez UNE seule lettre :\");\n        saisie = (Console.ReadLine() ?? \"\").Trim();\n    }\n\n    // saisie[0] = le premier (et seul) caractère du texte\n    return char.ToUpper(saisie[0]);\n}" },
    GetCharFromUser: { id: 'lib-get-char', deps: [], code: "// Demande UN caractère (n'importe lequel) et le retourne\nchar GetCharFromUser(string question)\n{\n    Console.WriteLine(question);\n    string saisie = Console.ReadLine() ?? \"\";\n\n    // Length != 1 : vide (0) ou trop long (2 et plus) → on redemande\n    while (saisie.Length != 1)\n    {\n        Console.WriteLine(\"Entrez UN seul caractère :\");\n        saisie = Console.ReadLine() ?? \"\";\n    }\n    return saisie[0]; // le premier (et seul) caractère\n}" },
    // --- ajoutés avec la section « Dessin » de la bibliothèque
    GetCharChoiceFromUser: { id: 'lib-get-char-choice', deps: [], code: "// Demande UNE lettre parmi celles de « choixPossibles » (ex. \"ntb\").\n// Accepte aussi les majuscules (N, T, B) et ignore les espaces autour.\nchar GetCharChoiceFromUser(string question, string choixPossibles)\n{\n    Console.Write(question);\n    string saisie = (Console.ReadLine() ?? \"\").Trim().ToLower();\n\n    // pas exactement 1 caractère, OU caractère absent de la liste → on redemande\n    while (saisie.Length != 1 || !choixPossibles.Contains(saisie[0]))\n    {\n        Console.WriteLine($\"Entrez une seule lettre parmi : {choixPossibles}\");\n        Console.Write(question);\n        saisie = (Console.ReadLine() ?? \"\").Trim().ToLower();\n    }\n    return saisie[0];\n}" },
    DessinerLigne: { id: 'lib-dessiner-ligne', deps: [], code: "// Dessine une ligne horizontale de « longueur » caractères\nvoid DessinerLigne(int longueur, char caractere)\n{\n    for (int i = 0; i < longueur; i++)\n    {\n        Console.Write(caractere);\n    }\n    Console.WriteLine();\n}" },
    DessinerPyramide: { id: 'lib-dessiner-pyramide', deps: [], code: "// Pyramide : la ligne n a (hauteur - n) espaces puis (2n - 1) caractères\nvoid DessinerPyramide(int hauteur, char caractere)\n{\n    for (int ligne = 1; ligne <= hauteur; ligne++)\n    {\n        Console.WriteLine(new string(' ', hauteur - ligne) + new string(caractere, 2 * ligne - 1));\n    }\n}" },
    DessinerPyramideInversee: { id: 'lib-dessiner-pyramide', deps: [], code: "// Pyramide à l'envers : on fait la même chose en comptant à rebours\nvoid DessinerPyramideInversee(int hauteur, char caractere)\n{\n    for (int ligne = hauteur; ligne >= 1; ligne--)\n    {\n        Console.WriteLine(new string(' ', hauteur - ligne) + new string(caractere, 2 * ligne - 1));\n    }\n}" },
    DessinerLosange: { id: 'lib-dessiner-losange', deps: [], code: "// Losange : une pyramide (haut) puis une pyramide inversée sans sa grande ligne (bas)\nvoid DessinerLosange(int demiHauteur, char caractere)\n{\n    for (int ligne = 1; ligne <= demiHauteur; ligne++)\n    {\n        Console.WriteLine(new string(' ', demiHauteur - ligne) + new string(caractere, 2 * ligne - 1));\n    }\n    for (int ligne = demiHauteur - 1; ligne >= 1; ligne--)\n    {\n        Console.WriteLine(new string(' ', demiHauteur - ligne) + new string(caractere, 2 * ligne - 1));\n    }\n}" },
    DessinerSapin: { id: 'lib-dessiner-sapin', deps: [], code: "// Sapin de Noël : feuillage en / | \\ et tronc proportionnel\nvoid DessinerSapin(int hauteur)\n{\n    // Feuillage\n    for (int ligne = 1; ligne <= hauteur; ligne++)\n    {\n        string gauche = new string('/', ligne - 1);\n        string droite = new string('\\\\', ligne - 1);   // '\\\\' = UN caractère \\\n        string centre = \"|\";\n        if (ligne == 1)\n        {\n            centre = \"^\";   // la pointe\n        }\n        Console.WriteLine(new string(' ', hauteur - ligne) + gauche + centre + droite);\n    }\n\n    // Tronc : largeur ≈ hauteur / 3 (impaire), hauteur ≈ hauteur / 4 (au moins 1)\n    int largeurTronc = hauteur / 3;\n    if (largeurTronc % 2 == 0)\n    {\n        largeurTronc++;\n    }\n    int lignesTronc = Math.Max(1, hauteur / 4);\n    int marge = hauteur - 1 - largeurTronc / 2;   // centré sous la pointe\n    for (int i = 0; i < lignesTronc; i++)\n    {\n        Console.WriteLine(new string(' ', marge) + new string('|', largeurTronc));\n    }\n}" },
    DessinerBarriere: { id: 'lib-dessiner-barriere', deps: [], code: "// Barrière : « nbPoteaux » poteaux, des traverses (---) sur la 2e et l'avant-dernière ligne\nvoid DessinerBarriere(int nbPoteaux, int hauteur)\n{\n    // Les pointes des poteaux\n    for (int p = 0; p < nbPoteaux; p++)\n    {\n        Console.Write(\"^   \");\n    }\n    Console.WriteLine();\n\n    for (int ligne = 1; ligne <= hauteur; ligne++)\n    {\n        bool traverse = ligne == 2 || ligne == hauteur - 1;\n        for (int p = 0; p < nbPoteaux; p++)\n        {\n            Console.Write('|');\n            if (p < nbPoteaux - 1)          // pas d'espace après le dernier poteau\n            {\n                if (traverse)\n                {\n                    Console.Write(\"---\");\n                }\n                else\n                {\n                    Console.Write(\"   \");\n                }\n            }\n        }\n        Console.WriteLine();\n    }\n}" },
    DessinerDamier: { id: 'lib-dessiner-damier', deps: [], code: "// Damier : une case sur deux. (ligne + colonne) pair → case pleine\nvoid DessinerDamier(int taille)\n{\n    for (int ligne = 0; ligne < taille; ligne++)\n    {\n        for (int colonne = 0; colonne < taille; colonne++)\n        {\n            if ((ligne + colonne) % 2 == 0)\n            {\n                Console.Write(\"##\");\n            }\n            else\n            {\n                Console.Write(\"  \");\n            }\n        }\n        Console.WriteLine();\n    }\n}" },
    DessinerEscalier: { id: 'lib-dessiner-escalier', deps: [], code: "// Escalier : chaque marche est décalée de « largeurMarche » vers la droite\nvoid DessinerEscalier(int nbMarches, int largeurMarche)\n{\n    for (int marche = 0; marche < nbMarches; marche++)\n    {\n        string decalage = new string(' ', marche * largeurMarche);\n        Console.WriteLine(decalage + new string('_', largeurMarche));\n        Console.WriteLine(decalage + new string(' ', largeurMarche) + \"|\");\n    }\n}" },
    DessinerCercle: { id: 'lib-dessiner-cercle', deps: [], code: "// Disque de rayon r : on dessine les cases dont la distance au centre est ≤ r\n// (x² + y² ≤ r², le théorème de Pythagore). Le « + rayon » arrondit les bords.\nvoid DessinerCercle(int rayon, char caractere)\n{\n    for (int y = -rayon; y <= rayon; y++)\n    {\n        for (int x = -rayon; x <= rayon; x++)\n        {\n            if (x * x + y * y <= rayon * rayon + rayon)\n            {\n                Console.Write(caractere);\n                Console.Write(' ');    // un espace : les caractères sont 2x plus hauts que larges\n            }\n            else\n            {\n                Console.Write(\"  \");\n            }\n        }\n        Console.WriteLine();\n    }\n}" },
    CreerGrille: { id: 'lib-dessin-grille', deps: [], code: "// Crée une grille (tableau 2D) remplie d'un caractère de fond\nchar[,] CreerGrille(int largeur, int hauteur, char fond)\n{\n    char[,] grille = new char[hauteur, largeur];   // [ligne, colonne]\n    for (int y = 0; y < hauteur; y++)\n    {\n        for (int x = 0; x < largeur; x++)\n        {\n            grille[y, x] = fond;\n        }\n    }\n    return grille;\n}" },
    DessinerPoint: { id: 'lib-dessin-grille', deps: [], code: "// Place un caractère en colonne x, ligne y (0,0 = en haut à gauche)\nvoid DessinerPoint(char[,] grille, int x, int y, char caractere)\n{\n    // GetLength(0) = nombre de lignes, GetLength(1) = nombre de colonnes\n    if (y >= 0 && y < grille.GetLength(0) && x >= 0 && x < grille.GetLength(1))\n    {\n        grille[y, x] = caractere;\n    }\n}" },
    AfficherGrille: { id: 'lib-dessin-grille', deps: [], code: "// Affiche toute la grille, ligne par ligne\nvoid AfficherGrille(char[,] grille)\n{\n    for (int y = 0; y < grille.GetLength(0); y++)\n    {\n        for (int x = 0; x < grille.GetLength(1); x++)\n        {\n            Console.Write(grille[y, x]);\n        }\n        Console.WriteLine();\n    }\n}" },
    GetStringChoiceFromUser: { id: 'lib-get-string-choice', deps: [], code: "// Demande un mot qui doit être dans choixValides (majuscules ignorées).\n// Retourne le mot en minuscules.\nstring GetStringChoiceFromUser(string question, string[] choixValides)\n{\n    while (true)\n    {\n        Console.WriteLine(question);\n        string reponse = (Console.ReadLine() ?? \"\").Trim().ToLower();\n\n        // On cherche la réponse dans la liste des choix valides\n        for (int i = 0; i < choixValides.Length; i++)\n        {\n            if (reponse == choixValides[i].ToLower())\n            {\n                return reponse; // trouvé : on sort de la fonction\n            }\n        }\n\n        Console.WriteLine(\"Réponse invalide. Choix possibles : \" + string.Join(\", \", choixValides));\n    }\n}" },
    AfficherTableau: { id: 'lib-afficher-tableau', deps: [], code: "// Affiche un tableau d'entiers : [4] [8] [15]\nvoid AfficherTableau(int[] tableau)\n{\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        Console.Write($\"[{tableau[i]}] \");\n    }\n    Console.WriteLine(); // retour à la ligne à la fin\n}" },
    AfficherTableauString: { id: 'lib-afficher-tableau-string', deps: [], code: "// Affiche un tableau de textes : [Laurent] [Anne] [Cyril]\nvoid AfficherTableauString(string[] tableau)\n{\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        Console.Write($\"[{tableau[i]}] \");\n    }\n    Console.WriteLine();\n}" },
    AfficherTableauDouble: { id: 'lib-afficher-tableau-string', deps: [], code: "// Affiche un tableau de double avec 2 décimales : [2,80] [25,50]\nvoid AfficherTableauDouble(double[] tableau)\n{\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        Console.Write($\"[{tableau[i]:F2}] \");\n    }\n    Console.WriteLine();\n}" },
    RemplirTableauAleatoire: { id: 'lib-remplir-tableau-aleatoire', deps: [], code: "// Tableau de nombres aléatoires entre min et max (inclus).\nint[] RemplirTableauAleatoire(int taille, int min, int max)\n{\n    int[] tableau = new int[taille];\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        // Next(min, max + 1) car la borne de droite est EXCLUE\n        tableau[i] = Random.Shared.Next(min, max + 1);\n    }\n    return tableau;\n}" },
    Somme: { id: 'lib-somme', deps: [], code: "// Retourne la somme de tous les éléments\nint Somme(int[] tableau)\n{\n    int total = 0;\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        total = total + tableau[i]; // ou : total += tableau[i];\n    }\n    return total;\n}" },
    SommeDouble: { id: 'lib-somme', deps: [], code: "// Même chose pour un tableau de double\ndouble SommeDouble(double[] tableau)\n{\n    double total = 0;\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        total = total + tableau[i];\n    }\n    return total;\n}" },
    Moyenne: { id: 'lib-moyenne', deps: [], code: "// Moyenne d'un tableau d'entiers (résultat à virgule)\ndouble Moyenne(int[] tableau)\n{\n    if (tableau.Length == 0)\n    {\n        return 0; // évite la division par zéro\n    }\n    int somme = 0;\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        somme = somme + tableau[i];\n    }\n    // (double) : sinon int / int donne un int ! (7 / 2 = 3 au lieu de 3,5)\n    return (double)somme / tableau.Length;\n}" },
    MoyenneDouble: { id: 'lib-moyenne', deps: [], code: "// Moyenne d'un tableau de double\ndouble MoyenneDouble(double[] tableau)\n{\n    if (tableau.Length == 0)\n    {\n        return 0;\n    }\n    double somme = 0;\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        somme = somme + tableau[i];\n    }\n    return somme / tableau.Length;\n}" },
    Maximum: { id: 'lib-maximum', deps: [], code: "// Retourne la plus grande valeur du tableau\nint Maximum(int[] tableau)\n{\n    int max = tableau[0]; // on part du premier élément\n    for (int i = 1; i < tableau.Length; i++)\n    {\n        if (tableau[i] > max)\n        {\n            max = tableau[i]; // on a trouvé plus grand\n        }\n    }\n    return max;\n}" },
    Minimum: { id: 'lib-minimum', deps: [], code: "// Retourne la plus petite valeur du tableau\nint Minimum(int[] tableau)\n{\n    int min = tableau[0];\n    for (int i = 1; i < tableau.Length; i++)\n    {\n        if (tableau[i] < min)\n        {\n            min = tableau[i];\n        }\n    }\n    return min;\n}" },
    Contient: { id: 'lib-contient', deps: [], code: "// true si la valeur est dans le tableau\nbool Contient(int[] tableau, int valeur)\n{\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        if (tableau[i] == valeur)\n        {\n            return true; // trouvé : on arrête tout de suite\n        }\n    }\n    return false; // on a tout parcouru sans trouver\n}" },
    ContientTexte: { id: 'lib-contient', deps: [], code: "// true si le texte est dans le tableau (majuscules ignorées)\nbool ContientTexte(string[] tableau, string valeur)\n{\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        if (tableau[i].ToLower() == valeur.ToLower())\n        {\n            return true;\n        }\n    }\n    return false;\n}" },
    CompterOccurrences: { id: 'lib-compter-occurrences', deps: [], code: "// Compte combien de fois \"valeur\" est dans le tableau\nint CompterOccurrences(int[] tableau, int valeur)\n{\n    int compteur = 0;\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        if (tableau[i] == valeur)\n        {\n            compteur++;\n        }\n    }\n    return compteur;\n}" },
    TirageSansDoublon: { id: 'lib-tirage-sans-doublon', deps: [], code: "// Tire \"nb\" nombres différents entre min et max (inclus).\nint[] TirageSansDoublon(int nb, int min, int max)\n{\n    int[] tirage = new int[nb];\n    int compteur = 0; // combien de nombres on a déjà tirés\n\n    while (compteur < nb)\n    {\n        int nombre = Random.Shared.Next(min, max + 1);\n\n        // Est-ce que ce nombre a déjà été tiré ?\n        bool dejaTire = false;\n        for (int i = 0; i < compteur; i++)\n        {\n            if (tirage[i] == nombre)\n            {\n                dejaTire = true;\n            }\n        }\n\n        // S'il est nouveau, on le garde\n        if (!dejaTire)\n        {\n            tirage[compteur] = nombre;\n            compteur++;\n        }\n    }\n    return tirage;\n}" },
    Melanger: { id: 'lib-melanger', deps: [], code: "// Mélange le tableau (algorithme de Fisher-Yates).\n// On part de la fin et on échange chaque case avec une case au hasard avant elle.\nvoid Melanger(int[] tableau)\n{\n    for (int i = tableau.Length - 1; i > 0; i--)\n    {\n        int j = Random.Shared.Next(0, i + 1); // index au hasard entre 0 et i\n\n        // Échange de tableau[i] et tableau[j] avec une variable temporaire\n        int temp = tableau[i];\n        tableau[i] = tableau[j];\n        tableau[j] = temp;\n    }\n}" },
    TrierCroissant: { id: 'lib-trier', deps: [], code: "// Tri à bulles : du plus petit au plus grand\nvoid TrierCroissant(int[] tableau)\n{\n    for (int i = 0; i < tableau.Length - 1; i++)\n    {\n        // À chaque tour, le plus grand \"remonte\" à la fin comme une bulle\n        for (int j = 0; j < tableau.Length - 1 - i; j++)\n        {\n            if (tableau[j] > tableau[j + 1])\n            {\n                // Échange des deux voisins\n                int temp = tableau[j];\n                tableau[j] = tableau[j + 1];\n                tableau[j + 1] = temp;\n            }\n        }\n    }\n}" },
    TrierDecroissant: { id: 'lib-trier', deps: [], code: "// Tri à bulles : du plus grand au plus petit (seul le > devient <)\nvoid TrierDecroissant(int[] tableau)\n{\n    for (int i = 0; i < tableau.Length - 1; i++)\n    {\n        for (int j = 0; j < tableau.Length - 1 - i; j++)\n        {\n            if (tableau[j] < tableau[j + 1])\n            {\n                int temp = tableau[j];\n                tableau[j] = tableau[j + 1];\n                tableau[j + 1] = temp;\n            }\n        }\n    }\n}" },
    InverserTableau: { id: 'lib-inverser-tableau', deps: [], code: "// Retourne un nouveau tableau à l'envers : { 1, 2, 3 } → { 3, 2, 1 }\nint[] InverserTableau(int[] tableau)\n{\n    int[] inverse = new int[tableau.Length];\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        // Le premier va à la fin, le deuxième à l'avant-dernière place, etc.\n        inverse[tableau.Length - 1 - i] = tableau[i];\n    }\n    return inverse;\n}" },
    ElementAleatoire: { id: 'lib-element-aleatoire', deps: [], code: "// Retourne un élément au hasard du tableau\nstring ElementAleatoire(string[] tableau)\n{\n    // Next(0, Length) donne un index entre 0 et Length - 1 : toujours valide\n    int index = Random.Shared.Next(0, tableau.Length);\n    return tableau[index];\n}" },
    AfficherListe: { id: 'lib-afficher-liste', deps: [], code: "// Affiche une liste d'entiers : [50] [25] [37]\nvoid AfficherListe(List<int> liste)\n{\n    if (liste.Count == 0) // Count = nombre d'éléments d'une List\n    {\n        Console.WriteLine(\"(liste vide)\");\n        return;\n    }\n    foreach (int element in liste)\n    {\n        Console.Write($\"[{element}] \");\n    }\n    Console.WriteLine();\n}" },
    AfficherListeString: { id: 'lib-afficher-liste', deps: [], code: "// Affiche une liste de textes\nvoid AfficherListeString(List<string> liste)\n{\n    if (liste.Count == 0)\n    {\n        Console.WriteLine(\"(liste vide)\");\n        return;\n    }\n    foreach (string element in liste)\n    {\n        Console.Write($\"[{element}] \");\n    }\n    Console.WriteLine();\n}" },
    AfficherListeDouble: { id: 'lib-afficher-liste', deps: [], code: "// Affiche une liste de double (2 décimales)\nvoid AfficherListeDouble(List<double> liste)\n{\n    if (liste.Count == 0)\n    {\n        Console.WriteLine(\"(liste vide)\");\n        return;\n    }\n    foreach (double element in liste)\n    {\n        Console.Write($\"[{element:F2}] \");\n    }\n    Console.WriteLine();\n}" },
    AfficherTableau2D: { id: 'lib-afficher-tableau-2d', deps: [], code: "// Affiche un int[,] ligne par ligne, colonnes alignées\nvoid AfficherTableau2D(int[,] tableau)\n{\n    // GetLength(0) = nombre de lignes, GetLength(1) = nombre de colonnes\n    for (int l = 0; l < tableau.GetLength(0); l++)\n    {\n        for (int c = 0; c < tableau.GetLength(1); c++)\n        {\n            Console.Write(tableau[l, c].ToString().PadLeft(4));\n        }\n        Console.WriteLine();\n    }\n}" },
    InverserTexte: { id: 'lib-inverser-texte', deps: [], code: "// Retourne le texte à l'envers\nstring InverserTexte(string texte)\n{\n    string resultat = \"\";\n    // On part de la DERNIÈRE lettre (Length - 1) et on recule jusqu'à 0\n    for (int i = texte.Length - 1; i >= 0; i--)\n    {\n        resultat = resultat + texte[i];\n    }\n    return resultat;\n}" },
    EstPalindrome: { id: 'lib-est-palindrome', deps: ['InverserTexte'], code: "// true si le texte est un palindrome (majuscules et espaces ignorés)\n// Dépend de : InverserTexte\nbool EstPalindrome(string texte)\n{\n    // On \"nettoie\" : tout en minuscules et sans espaces\n    string propre = texte.ToLower().Replace(\" \", \"\");\n    return propre == InverserTexte(propre);\n}" },
    CompterVoyelles: { id: 'lib-compter-voyelles', deps: [], code: "// Compte les voyelles (accents et majuscules compris)\nint CompterVoyelles(string texte)\n{\n    string voyelles = \"aeiouyàâäéèêëîïôöùûü\";\n    int compteur = 0;\n    foreach (char lettre in texte.ToLower())\n    {\n        // Contains : est-ce que cette lettre fait partie des voyelles ?\n        if (voyelles.Contains(lettre))\n        {\n            compteur++;\n        }\n    }\n    return compteur;\n}" },
    CompterLettre: { id: 'lib-compter-lettre', deps: [], code: "// Compte combien de fois \"lettre\" est dans \"texte\" (majuscules ignorées)\nint CompterLettre(string texte, char lettre)\n{\n    int compteur = 0;\n    for (int i = 0; i < texte.Length; i++)\n    {\n        if (char.ToLower(texte[i]) == char.ToLower(lettre))\n        {\n            compteur++;\n        }\n    }\n    return compteur;\n}" },
    Pluriel: { id: 'lib-pluriel', deps: [], code: "// Ajoute un \"s\" si nombre > 1 (en français, 0 et 1 sont au singulier)\nstring Pluriel(int nombre, string mot)\n{\n    if (nombre > 1)\n    {\n        return mot + \"s\";\n    }\n    return mot;\n}" },
    CompterMots: { id: 'lib-compter-mots', deps: [], code: "// Compte les mots séparés par des espaces\nint CompterMots(string texte)\n{\n    // Split découpe le texte à chaque espace et retourne un tableau de mots.\n    // RemoveEmptyEntries ignore les \"mots vides\" (si 2 espaces de suite).\n    string[] mots = texte.Split(' ', StringSplitOptions.RemoveEmptyEntries);\n    return mots.Length;\n}" },
    EstPair: { id: 'lib-est-pair', deps: [], code: "// true si le nombre est pair\nbool EstPair(int nombre)\n{\n    // % = modulo = le RESTE de la division. Pair ⇔ reste de la division par 2 = 0\n    return nombre % 2 == 0;\n}" },
    EstImpair: { id: 'lib-est-pair', deps: [], code: "// true si le nombre est impair\nbool EstImpair(int nombre)\n{\n    return nombre % 2 != 0; // != 0 (et pas == 1) pour marcher aussi avec les négatifs\n}" },
    EstPremier: { id: 'lib-est-premier', deps: [], code: "// true si \"nombre\" est un nombre premier\nbool EstPremier(int nombre)\n{\n    if (nombre < 2)\n    {\n        return false; // 0, 1 et les négatifs ne sont pas premiers\n    }\n    // On teste tous les diviseurs possibles de 2 jusqu'à racine(nombre)\n    for (int diviseur = 2; diviseur * diviseur <= nombre; diviseur++)\n    {\n        if (nombre % diviseur == 0)\n        {\n            return false; // on a trouvé un diviseur : pas premier\n        }\n    }\n    return true;\n}" },
    Factorielle: { id: 'lib-factorielle', deps: [], code: "// n! = 1 * 2 * 3 * ... * n\nlong Factorielle(int n)\n{\n    long resultat = 1; // on part de 1 (pas de 0, sinon tout fait 0 !)\n    for (int i = 2; i <= n; i++)\n    {\n        resultat = resultat * i;\n    }\n    return resultat;\n}" },
    CalculerTVA: { id: 'lib-calculer-tva', deps: [], code: "// Calcule le prix TTC à partir du prix HT et du taux de TVA en %\ndouble CalculerTVA(double amount, double tvaRate)\n{\n    double prixTTC = (amount * (tvaRate / 100)) + amount;\n    return prixTTC;\n}" },
    MontantTVA: { id: 'lib-prix-ttc-ht', deps: [], code: "// Montant de la TVA seule (ex : 100 CHF à 8,1 % → 8,10 CHF)\ndouble MontantTVA(double prixHT, double taux)\n{\n    return prixHT * taux / 100;\n}" },
    PrixTTC: { id: 'lib-prix-ttc-ht', deps: [], code: "// Prix toutes taxes comprises (HT + TVA)\ndouble PrixTTC(double prixHT, double taux)\n{\n    return prixHT * (1 + taux / 100);\n}" },
    PrixHT: { id: 'lib-prix-ttc-ht', deps: [], code: "// Prix hors taxe à partir du prix TTC (on DIVISE, on ne soustrait pas 8,1 % !)\ndouble PrixHT(double prixTTC, double taux)\n{\n    return prixTTC / (1 + taux / 100);\n}" },
    AireCercle: { id: 'lib-cercle', deps: [], code: "// Aire d'un cercle : PI * r * r\ndouble AireCercle(double rayon)\n{\n    return Math.PI * rayon * rayon;\n}" },
    PerimetreCercle: { id: 'lib-cercle', deps: [], code: "// Périmètre (circonférence) d'un cercle : 2 * PI * r\ndouble PerimetreCercle(double rayon)\n{\n    return 2 * Math.PI * rayon;\n}" },
    AireRectangle: { id: 'lib-rectangle', deps: [], code: "// Aire d'un rectangle : longueur x largeur\ndouble AireRectangle(double longueur, double largeur)\n{\n    return longueur * largeur;\n}" },
    PerimetreRectangle: { id: 'lib-rectangle', deps: [], code: "// Périmètre d'un rectangle : 2 x (longueur + largeur)\ndouble PerimetreRectangle(double longueur, double largeur)\n{\n    return 2 * (longueur + largeur);\n}" },
    AireTriangle: { id: 'lib-rectangle', deps: [], code: "// Aire d'un triangle : base x hauteur / 2\n// (\"base\" est un mot réservé en C#, d'où le nom baseTriangle)\ndouble AireTriangle(double baseTriangle, double hauteur)\n{\n    return baseTriangle * hauteur / 2;\n}" },
    LancerDe: { id: 'lib-lancer-de', deps: [], code: "// Lance un dé : nombre entre 1 et faces (inclus)\nint LancerDe(int faces)\n{\n    return Random.Shared.Next(1, faces + 1); // +1 car la borne de droite est exclue\n}" },
    PileOuFace: { id: 'lib-pile-ou-face', deps: [], code: "// Retourne \"Pile\" ou \"Face\" au hasard\nstring PileOuFace()\n{\n    if (Random.Shared.Next(0, 2) == 0) // 0 ou 1\n    {\n        return \"Pile\";\n    }\n    return \"Face\";\n}" },
    NombreAleatoire: { id: 'lib-nombre-aleatoire', deps: [], code: "// Nombre au hasard entre min et max INCLUS\nint NombreAleatoire(int min, int max)\n{\n    // Random.Shared.Next(a, b) donne un nombre entre a et b - 1 !\n    // Donc on met max + 1 pour que max soit possible.\n    return Random.Shared.Next(min, max + 1);\n}" },
    EcrireCouleur: { id: 'lib-ecrire-couleur', deps: [], code: "// Affiche un texte en couleur, puis remet la couleur par défaut.\nvoid EcrireCouleur(string texte, ConsoleColor couleur)\n{\n    Console.ForegroundColor = couleur;\n    Console.WriteLine(texte);\n    Console.ResetColor(); // TRÈS important, sinon tout reste en couleur !\n}" },
    EcrireCouleurSansRetour: { id: 'lib-ecrire-couleur', deps: [], code: "// Pareil, mais sans aller à la ligne (Write au lieu de WriteLine).\nvoid EcrireCouleurSansRetour(string texte, ConsoleColor couleur)\n{\n    Console.ForegroundColor = couleur;\n    Console.Write(texte);\n    Console.ResetColor();\n}" },
    AfficherChargement: { id: 'lib-afficher-chargement', deps: [], code: "// Affiche \"texte\" puis des points qui apparaissent un par un.\nvoid AfficherChargement(string texte, int nbPoints)\n{\n    Console.Write(texte);\n    for (int i = 0; i < nbPoints; i++)\n    {\n        Thread.Sleep(300); // pause de 300 millisecondes (0,3 s)\n        Console.Write(\".\");\n    }\n    Console.WriteLine();\n}" },
    Pause: { id: 'lib-pause', deps: [], code: "// Met le programme en pause jusqu'à ce qu'on appuie sur Entrée.\nvoid Pause()\n{\n    Console.ForegroundColor = ConsoleColor.DarkGray;\n    Console.WriteLine(\"Appuyez sur Entrée pour continuer...\");\n    Console.ResetColor();\n    Console.ReadLine(); // on lit la ligne mais on ne garde pas le résultat\n}" },
    AfficherTitre: { id: 'lib-afficher-titre', deps: [], code: "// Affiche une bannière :\n// =================\n// === Mon titre ===\n// =================\nvoid AfficherTitre(string titre)\n{\n    // new string('=', n) crée un texte de n fois le caractère '='\n    string ligne = new string('=', titre.Length + 8);\n\n    Console.ForegroundColor = ConsoleColor.Cyan;\n    Console.WriteLine(ligne);\n    Console.WriteLine($\"=== {titre} ===\");\n    Console.WriteLine(ligne);\n    Console.ResetColor();\n}" },
    AfficherCadre: { id: 'lib-afficher-cadre', deps: [], code: "// Encadre un texte :\n// +-------------+\n// | Bienvenue ! |\n// +-------------+\nvoid AfficherCadre(string texte)\n{\n    string bord = \"+\" + new string('-', texte.Length + 2) + \"+\";\n    Console.WriteLine(bord);\n    Console.WriteLine($\"| {texte} |\");\n    Console.WriteLine(bord);\n}" },
    AfficherCadreLignes: { id: 'lib-afficher-cadre', deps: [], code: "// Encadre plusieurs lignes (le cadre s'adapte à la plus longue).\nvoid AfficherCadreLignes(string[] lignes)\n{\n    // 1) On cherche la longueur de la ligne la plus longue\n    int largeur = 0;\n    for (int i = 0; i < lignes.Length; i++)\n    {\n        if (lignes[i].Length > largeur)\n        {\n            largeur = lignes[i].Length;\n        }\n    }\n\n    // 2) On dessine le cadre\n    string bord = \"+\" + new string('-', largeur + 2) + \"+\";\n    Console.WriteLine(bord);\n    for (int i = 0; i < lignes.Length; i++)\n    {\n        // PadRight complète avec des espaces jusqu'à \"largeur\" caractères\n        Console.WriteLine(\"| \" + lignes[i].PadRight(largeur) + \" |\");\n    }\n    Console.WriteLine(bord);\n}" },
    CompteARebours: { id: 'lib-compte-a-rebours', deps: [], code: "// Compte à rebours : affiche secondes, secondes-1, ... 1 puis \"C'est parti !\"\nvoid CompteARebours(int secondes)\n{\n    for (int i = secondes; i >= 1; i--) // i-- : on descend\n    {\n        Console.WriteLine($\"{i}...\");\n        Thread.Sleep(1000); // 1000 ms = 1 seconde\n    }\n    Console.ForegroundColor = ConsoleColor.Green;\n    Console.WriteLine(\"C'est parti !\");\n    Console.ResetColor();\n}" },
    Calculer: { id: 'lib-calculer', deps: [], code: "// Calculatrice : + - * / % ^\n// En cas d'erreur (division par 0, opérateur inconnu) : message rouge et retourne 0\ndouble Calculer(double nb1, double nb2, char operateur)\n{\n    switch (operateur)\n    {\n        case '+':\n            return nb1 + nb2;\n        case '-':\n            return nb1 - nb2;\n        case '*':\n            return nb1 * nb2;\n        case '/':\n        case '%': // les deux cas partagent la vérification\n            if (nb2 == 0)\n            {\n                Console.ForegroundColor = ConsoleColor.Red;\n                Console.WriteLine(\"Erreur : division par zéro impossible !\");\n                Console.ResetColor();\n                return 0;\n            }\n            if (operateur == '/')\n            {\n                return nb1 / nb2;\n            }\n            return nb1 % nb2;\n        case '^':\n            return Math.Pow(nb1, nb2);\n        default: // aucun des cas ci-dessus\n            Console.ForegroundColor = ConsoleColor.Red;\n            Console.WriteLine($\"Erreur : opérateur '{operateur}' inconnu.\");\n            Console.ResetColor();\n            return 0;\n    }\n}" },
    CelsiusVersFahrenheit: { id: 'lib-celsius-fahrenheit', deps: [], code: "// °C → °F\ndouble CelsiusVersFahrenheit(double celsius)\n{\n    return celsius * 9 / 5 + 32;\n}" },
    FahrenheitVersCelsius: { id: 'lib-celsius-fahrenheit', deps: [], code: "// °F → °C\ndouble FahrenheitVersCelsius(double fahrenheit)\n{\n    return (fahrenheit - 32) * 5 / 9;\n}" },
    AttendreTouche: { id: 'lib-attendre-touche', deps: [], code: "// Affiche un message et attend une touche (la touche n'est pas affichée).\nvoid AttendreTouche(string message)\n{\n    Console.WriteLine(message);\n    Console.ReadKey(true); // true = ne pas afficher la touche\n}" },
    GetKeyFromUser: { id: 'lib-attendre-touche', deps: [], code: "// Affiche un message, attend une touche et la retourne.\nchar GetKeyFromUser(string message)\n{\n    Console.Write(message);\n    char touche = Console.ReadKey().KeyChar; // KeyChar = le caractère tapé\n    Console.WriteLine(); // retour à la ligne après la touche\n    return touche;\n}" },
    MettrePremiereLettreEnMajuscule: { id: 'lib-premiere-lettre-majuscule', deps: [], code: "// \"aRTHUR\" → \"Arthur\"\nstring MettrePremiereLettreEnMajuscule(string texte)\n{\n    if (texte.Length == 0)\n    {\n        return texte; // texte vide : rien à faire\n    }\n    // texte[0] = première lettre ; Substring(1) = tout à partir de la 2e lettre\n    return char.ToUpper(texte[0]) + texte.Substring(1).ToLower();\n}" },
    PGCD: { id: 'lib-pgcd', deps: [], code: "// Plus grand commun diviseur (algorithme d'Euclide)\nint PGCD(int a, int b)\n{\n    // On remplace (a, b) par (b, reste de a / b) jusqu'à ce que b vaille 0\n    while (b != 0)\n    {\n        int reste = a % b;\n        a = b;\n        b = reste;\n    }\n    return a;\n}" },
    PPCM: { id: 'lib-pgcd', deps: ['PGCD'], code: "// Plus petit commun multiple. Dépend de : PGCD\nint PPCM(int a, int b)\n{\n    return a / PGCD(a, b) * b;\n}" },
    Arrondir2: { id: 'lib-arrondir', deps: [], code: "// Arrondit à 2 décimales (0,5 arrondi vers le haut, comme à l'école)\ndouble Arrondir2(double nombre)\n{\n    return Math.Round(nombre, 2, MidpointRounding.AwayFromZero);\n}" },
    ArrondirAu5Centimes: { id: 'lib-arrondir', deps: [], code: "// Arrondit aux 5 centimes (il y a 20 fois 5 centimes dans 1 franc)\ndouble ArrondirAu5Centimes(double montant)\n{\n    return Math.Round(montant * 20, MidpointRounding.AwayFromZero) / 20;\n}" },
    Pourcentage: { id: 'lib-pourcentage', deps: [], code: "// Pourcentage que représente \"partie\" par rapport à \"total\"\ndouble Pourcentage(double partie, double total)\n{\n    if (total == 0)\n    {\n        return 0; // évite la division par zéro\n    }\n    return partie * 100 / total;\n}" },
    AppliquerRabais: { id: 'lib-appliquer-rabais', deps: [], code: "// Prix après un rabais de \"pourcent\" %\ndouble AppliquerRabais(double prix, double pourcent)\n{\n    return prix - (prix * pourcent / 100);\n}" },
    CalculerIMC: { id: 'lib-imc', deps: [], code: "// IMC = poids (kg) / (taille (m) * taille (m))\ndouble CalculerIMC(double poidsKg, double tailleM)\n{\n    return poidsKg / (tailleM * tailleM);\n}" },
    InterpreterIMC: { id: 'lib-imc', deps: [], code: "// Retourne la catégorie correspondant à l'IMC\nstring InterpreterIMC(double imc)\n{\n    if (imc < 18.5)\n    {\n        return \"Maigreur\";\n    }\n    else if (imc < 25)\n    {\n        return \"Poids normal\";\n    }\n    else if (imc < 30)\n    {\n        return \"Surpoids\";\n    }\n    else\n    {\n        return \"Obésité\";\n    }\n}" },
    FormaterDuree: { id: 'lib-formater-duree', deps: [], code: "// 3725 secondes → \"1 h 02 min 05 s\"\nstring FormaterDuree(int totalSecondes)\n{\n    int heures = totalSecondes / 3600;          // combien de fois 3600 s\n    int minutes = (totalSecondes % 3600) / 60;  // le reste, en minutes\n    int secondes = totalSecondes % 60;          // ce qui reste\n    // :D2 = au moins 2 chiffres (5 → \"05\")\n    return $\"{heures} h {minutes:D2} min {secondes:D2} s\";\n}" },
    EcrireLentement: { id: 'lib-ecrire-lentement', deps: [], code: "// Effet \"machine à écrire\" : une lettre toutes les \"delai\" millisecondes.\nvoid EcrireLentement(string texte, int delai)\n{\n    // foreach parcourt chaque caractère (char) du texte\n    foreach (char lettre in texte)\n    {\n        Console.Write(lettre);\n        Thread.Sleep(delai);\n    }\n    Console.WriteLine();\n}" },
    AfficherBarreProgression: { id: 'lib-afficher-barre-progression', deps: [], code: "// Dessine une barre de progression, ex : [#######-------] 50%\nvoid AfficherBarreProgression(int valeur, int max, int largeur)\n{\n    // Nombre de cases pleines (proportionnel à valeur / max)\n    int pleines = valeur * largeur / max;\n    int pourcent = valeur * 100 / max;\n\n    string barre = new string('#', pleines) + new string('-', largeur - pleines);\n    Console.WriteLine($\"[{barre}] {pourcent}%\");\n}" },
    EstDansIntervalle: { id: 'lib-est-dans-intervalle', deps: [], code: "// true si nombre est entre min et max (inclus)\nbool EstDansIntervalle(int nombre, int min, int max)\n{\n    return nombre >= min && nombre <= max; // && = ET : les deux doivent être vrais\n}" },
    Puissance: { id: 'lib-puissance', deps: [], code: "// nombre^exposant avec une boucle (exposant >= 0)\ndouble Puissance(double nombre, int exposant)\n{\n    double resultat = 1;\n    for (int i = 0; i < exposant; i++)\n    {\n        resultat = resultat * nombre; // on multiplie \"exposant\" fois\n    }\n    return resultat;\n}" },
    IndexDuMax: { id: 'lib-index-du-max', deps: [], code: "// Retourne l'index (la position) de la plus grande valeur\nint IndexDuMax(int[] tableau)\n{\n    int indexMax = 0;\n    for (int i = 1; i < tableau.Length; i++)\n    {\n        if (tableau[i] > tableau[indexMax])\n        {\n            indexMax = i;\n        }\n    }\n    return indexMax;\n}" },
    IndexDuMin: { id: 'lib-index-du-max', deps: [], code: "// Retourne l'index de la plus petite valeur\nint IndexDuMin(int[] tableau)\n{\n    int indexMin = 0;\n    for (int i = 1; i < tableau.Length; i++)\n    {\n        if (tableau[i] < tableau[indexMin])\n        {\n            indexMin = i;\n        }\n    }\n    return indexMin;\n}" },
    Chance: { id: 'lib-chance', deps: [], code: "// true avec \"pourcent\" % de chance\nbool Chance(int pourcent)\n{\n    // On tire un nombre de 1 à 100 : il est <= pourcent dans \"pourcent\" cas sur 100\n    return Random.Shared.Next(1, 101) <= pourcent;\n}" }
  };

  /* =========================================================
     1. Outils texte
     ========================================================= */
  // minuscules + sans accents, en gardant EXACTEMENT la même longueur (positions alignées)
  function fold(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      var d = c.normalize ? c.normalize('NFD').replace(/[̀-ͯ]/g, '') : c;
      d = (d || c).charAt(0).toLowerCase();
      if (c === '’' || c === '‘' || c === '`' || c === '´') d = "'";
      if (c === 'œ') d = 'o';
      if (c === 'æ') d = 'a';
      out += d;
    }
    return out;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function csq(s) { return String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"'); }     // texte → contenu d'un "littéral" C#
  // distance de Levenshtein (avec transposition : « tablaeu » → « tableau »), arrêt dès que > max
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) d[i] = [i];
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) {
      var best = 99;
      for (j = 1; j <= b.length; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        var v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) v = Math.min(v, d[i - 2][j - 2] + 1);
        d[i][j] = v;
        if (v < best) best = v;
      }
      if (best > max) return max + 1;
    }
    return d[a.length][b.length];
  }

  /* =========================================================
     2. Lexique : mots → notions (« concepts »)
        mot* = préfixe ; les fautes sont corrigées plus bas (Levenshtein)
     ========================================================= */
  var LEX = {
    boucle: 'boucle* bouclé loop loops iteration iterations iterer repeter repete repetes repetez repetition repetitions tourner tourne tournes tournent tour tours',
    'for': 'for',
    tantque: 'while tantque',
    dowhile: 'dowhile',
    foreach: 'foreach',
    fois: 'fois',
    compter: 'compter compte comptes comptez compteur compteurs comptage denombrer combien',
    rebours: 'rebours envers reculons decroissant decroissante decroissants descendre descend descendant decompte decompter',
    croissant: 'croissant croissante croissants ordre',
    demander: 'demander rentrer rentre rentrez rentres demande demandee demandees demandes demandez demandant saisir saisie saisies saisis saisit saisissez lire lis lit lecture entrer entrez entree entrees taper tape tapes tapez input readline clavier questionner redemander redemande',
    afficher: 'afficher affiche affiches affichez affichage ecrire ecrit ecris ecrivez montrer montre print writeline imprimer dire dis',
    hasard: 'hasard aleatoire aleatoires aleatoirement random alea tirer tirage tirages tire tirez tirees tiree auhasard',
    tableau: 'tableau tableaux tab tabs tablo array arrays vecteur',
    liste: 'liste listes list',
    grille: 'grille grilles matrice matrices plateau damier',
    entier: 'entier entiers entiere entieres int integer',
    virgule: 'virgule virgules decimal decimaux decimale double doubles reel reels reelle float flottant flottants',
    texte: 'texte textes string strings chaine chaines',
    caractere: 'caractere caracteres char chars',
    lettre: 'lettre lettres',
    mot: 'mot mots',
    phrase: 'phrase phrases',
    bool: 'bool booleen booleens booleenne vrai faux true false',
    nombre: 'nombre nombres nb nbr chiffre chiffres numero numeros valeur valeurs',
    max: 'max maximum maximal maximale maxi',
    min: 'min minimum minimal minimale mini',
    somme: 'somme sommes total totaux additionner addition additions additionne additionnez',
    moyenne: 'moyenne moyennes average',
    trier: 'trier trie triee tries triees tri trions classer classe ranger tribulle',
    inverser: 'inverser inverse inverses inversez inversee inversion renverser renverse miroir',
    chercher: 'chercher cherche cherches rechercher recherche trouver trouve trouves contient contenir contains existe present presente',
    voyelle: 'voyelle voyelles consonne consonnes',
    pair: 'pair paire paires pairs impair impaire impairs impaires parite',
    couleur: 'couleur couleurs color colorer colore coloree colorie rouge vert verte bleu bleue jaune cyan magenta blanc blanche noir noire gris grise violet violette rose orange turquoise',
    attendre: 'attendre attends attend attente pause pauses sleep patienter delai dormir',
    effacer: 'effacer efface effacez clear nettoyer vider',
    ecran: 'ecran console',
    menu: 'menu menus option options',
    choix: 'choix choisir choisit',
    rejouer: 'rejouer rejoue rejouez recommencer recommence relancer encore continuer replay',
    ouinon: 'ouinon oui non yes',
    fonction: 'fonction fonctions methode methodes function procedure',
    si: 'si if condition conditions',
    sinon: 'sinon else autrement',
    sinonsi: 'elseif',
    'switch': 'switch',
    jour: 'jour jours semaine lundi mardi mercredi jeudi vendredi samedi dimanche',
    mois: 'mois janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre',
    note: 'note notes bulletin mention mentions',
    age: 'age ages majeur majeure mineur mineure majorite',
    tva: 'tva ttc ht taxe taxes',
    prix: 'prix montant montants chf franc francs euro euros cout achat',
    cercle: 'cercle cercles rayon disque circonference',
    rectangle: 'rectangle rectangles',
    triangle: 'triangle triangles pyramide sapin',
    sapin: 'sapin sapins noel',
    boule: 'boule boules guirlande guirlandes decoration decorations',
    barriere: 'barriere barrieres cloture clotures poteau poteaux palissade palissades',
    losange: 'losange losanges diamant diamants',
    escalier: 'escalier escaliers',
    abonnement: 'abonnement abonnements fitness',
    parmi: 'parmi',
    carre: 'carre carres',
    etoile: 'etoile etoiles asterisque asterisques motif dessiner dessine dessin forme',
    tablemulti: 'tablemulti multiplication multiplications livret',
    puissance: 'puissance puissances exposant aucarre aucube pow',
    racine: 'racine racines sqrt',
    arrondi: 'arrondi arrondir arrondis arrondie round floor ceiling',
    absolu: 'absolue absolu abs',
    pi: 'pi',
    modulo: 'modulo reste restes',
    division: 'division diviser divise divisible divisibles divisions multiple multiples',
    pourcentage: 'pourcentage pourcentages pourcent',
    rabais: 'rabais reduction remise soldes promo promotion',
    celsius: 'celsius fahrenheit temperature temperatures degre degres',
    imc: 'imc corpulence',
    factorielle: 'factorielle factorielles factoriel',
    premier: 'nbpremier',
    pgcd: 'pgcd ppcm diviseur diviseurs',
    de: 'd6 d6s dice',
    lancer: 'lancer lance lances lancez',
    pileface: 'pileface piece pieces',
    indefini: 'indefini indefinie indefinis illimite illimitee illimites',
    tailleuser: 'tailleuser',
    morpion: 'morpion tictactoe',
    frequence: 'frequence frequences',
    stocker: 'stocker stocke garder memoriser enregistrer',
    cond: 'cond',
    compterlettre: 'compterlettre',
    melanger: 'melanger melange melanges melangez shuffle brasser',
    doublon: 'doublon doublons unique uniques repetition',
    mystere: 'mystere devine deviner devinette plusoumoins justeprix',
    shifumi: 'shifumi chifoumi pierre feuille ciseau ciseaux pfc',
    pendu: 'pendu',
    euromillions: 'euromillion euromillions loto lotto loterie',
    calculatrice: 'calculatrice calculette calculateur operateur operateurs operation operations',
    ticket: 'ticket tickets caisse facture magasin migros supermarche courses quittance',
    quiz: 'quiz qcm questionnaire',
    combat: 'combat combats pointsdevie rpg monstre monstres attaque attaquer',
    squelette: 'squelette structure template programcs',
    hello: 'helloworld',
    variable: 'variable variables declarer declare declaration declarez',
    constante: 'constante constantes const',
    echanger: 'echanger echange swap permuter permutation',
    concat: 'concatener concatenation concatene coller assembler joindre',
    interpolation: 'interpolation interpole interpoler',
    format: 'format formater formate decimales',
    majuscule: 'majuscule majuscules minuscule minuscules upper lower toupper tolower capitale capitales',
    longueur: 'length longueurtexte',
    substring: 'extraire extrait substring souschaine morceau',
    remplacer: 'remplacer remplace remplacez replace',
    split: 'decouper decoupe split separer separe',
    palindrome: 'palindrome palindromes',
    pluriel: 'pluriel singulier',
    espace: 'espace espaces trim',
    convertir: 'convertir convertis convertit converti conversion conversions transformer transforme parse tryparse',
    cast: 'cast caster transtypage tronquer',
    tostring: 'tostring',
    ascii: 'ascii unicode',
    touche: 'touche touches readkey',
    chargement: 'chargement loading progression',
    titre: 'titre titres banniere cadre encadrer encadre entete',
    lentement: 'lentement machineecrire',
    infinie: 'infinie infini toujours',
    sortir: 'break sortir arreter arrete stop stopper quitter quitte fin',
    'continue': 'continue',
    imbrique: 'imbrique imbriquee imbriquees imbriques nested',
    compteur: 'incrementer incremente increment',
    mdp: 'motdepasse password',
    bissextile: 'bissextile bissextiles',
    signe: 'positif positive positifs negatif negative negatifs nul signe',
    ternaire: 'ternaire',
    logique: 'etlogique oulogique logique logiques',
    intervalle: 'intervalle intervalles compris borne bornes plage limites',
    comparer: 'comparer compare comparaison lequel laquelle',
    fizzbuzz: 'fizzbuzz fizz buzz',
    sentinelle: 'sentinelle',
    tuple: 'tuple tuples',
    parametre: 'parametre parametres argument arguments',
    retour: 'retourne retourner retournes renvoie renvoyer return',
    vide: 'void',
    defaut: 'defaut',
    duree: 'duree durees',
    vitesse: 'vitesse kmh',
    date: 'date dates heure heures datetime',
    devise: 'devise devises convertisseur',
    sautligne: 'sautligne',
    objet: 'fruit fruits animal animaux carte cartes couleurs',
    chance: 'chance chances probabilite',
    mention: 'mention mentions appreciation',
    copier: 'copier copie clone',
    index: 'index indice indices position positions',
    occurrence: 'occurrence occurrences',
    ligne: 'ligne lignes sautligne tiret tirets trait traits separateur',
    colonne: 'colonne colonnes aligner aligne alignement tabulation',
    seconde: 'seconde secondes ms milliseconde millisecondes minute minutes',
    question: 'question questions',
    joueur: 'joueur joueurs',
    score: 'score scores point points',
    essai: 'essai essais tentative tentatives',
    calcul: 'calculer calcule calcules calculez calcul calculs',
    aire: 'aire aires surface surfaces perimetre perimetres',
    prenom: 'prenom prenoms nom noms',
    taille: 'taille',
    vies: 'vie vies',
    parcourir: 'parcourir parcours parcourt',
    vider: 'clearlist',
    ajouter: 'ajouter ajoute ajoutes ajoutez ajout inserer insere add',
    supprimer: 'supprimer supprime supprimez enlever enleve retirer retire remove effacerelement',
    titrefenetre: 'beep bip curseur titrefenetre',
    exemple: 'exemple exemples',
    on: 'ouinon'
  };
  var EXACT = {}, PREFIX = [], FUZZY = [];
  Object.keys(LEX).forEach(function (c) {
    LEX[c].split(' ').forEach(function (w) {
      if (!w) return;
      if (w.charAt(w.length - 1) === '*') {
        var st = w.slice(0, -1);
        PREFIX.push([st, c]);
        [st, st + 's', st + 'e', st + 'er', st + 'es'].forEach(function (f) { FUZZY.push([f, c]); });
      } else {
        (EXACT[w] = EXACT[w] || []).push(c);
        FUZZY.push([w, c]);
      }
    });
  });

  // Mots courants qu'on ne « corrige » jamais
  var STOP = {};
  ('a au aux avec ce ces cet cette ca dans de des du elle en est et etre fait faire il ils je j la le les leur lui ma mais me mes moi mon ne ni nous on ou par pas plus pour qu que quel quelle quels quelles qui sa se ses si son sur ta te tes toi ton tu un une vos votre vous y ' +
    'veux voudrais voudrait voulons peux peut pouvez dois doit devoir faut aimerais besoin comment donne donner donnez donnes moi code programme programmes exemple petit petite grand grande gros ' +
    'chaque tous tout toute toutes autre autres meme deja apres avant entre jusqu jusque partir depuis vers puis ensuite enfin alors quand comme sans sous chez ' +
    'utilisateur utilisateurs user ecrit dit fais fait faites montre montrer qui quoi dont avoir ai as avons avez ont suis es sommes etes sont ' +
    'devenir deviens aimes aime parle parles doubler doublez tripler triplez veut veulent voulait partie parties place places vide eleve eleves table tables nouveau nouvelle bonjour salut merci svp stp plait simple simplement juste vraiment bien bon bonne mal ok oui non passe changer change chance metres metre type ' +
    'egal egale egaux different differente superieur inferieur moins plus que qu au moins plusieurs premier premiere premiers premieres dernier derniere deuxieme second seconde ' +
    'element elements case cases cellule cellules item items contenu valeur chose choses truc trucs fois tant ' +
    'ans an annee annees mon ma mes ton ta tes son sa ses notre nos leur leurs cela ceci celui celle ' +
    'entier ensemble fonction appelle appele appelee nommee nomme variable reponse reponses resultat resultats question questions ' +
    'quantite poids hauteur largeur longueur rayon ville pays prenom nom age note notes prix score taille points joueur joueurs essai essais vies mot mots tour tours')
    .split(' ').forEach(function (w) { if (w) STOP[w] = 1; });

  function conceptsOf(w) {
    if (EXACT[w]) return EXACT[w];
    var res = [];
    for (var i = 0; i < PREFIX.length; i++) if (w.length >= PREFIX[i][0].length && w.indexOf(PREFIX[i][0]) === 0) res.push(PREFIX[i][1]);
    return res;
  }
  var NUMW = { zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
    vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, septante: 70, huitante: 80, octante: 80, nonante: 90, cent: 100, cents: 100, mille: 1000 };
  // correction d'une faute de frappe : renvoie le mot corrigé ou null
  function correct(w) {
    if (w.length < 4 || STOP[w] || NUMW[w] !== undefined || /\d/.test(w)) return null;
    if (conceptsOf(w).length) return null;
    var max = w.length >= 7 ? 2 : 1, best = null, bd = max + 1;
    for (var i = 0; i < FUZZY.length; i++) {
      var f = FUZZY[i][0];
      if (f.length < 4 || f.charAt(0) !== w.charAt(0)) continue;
      var d = lev(w, f, max);
      if (d < bd) { bd = d; best = f; }
    }
    return bd <= max ? best : null;
  }

  /* =========================================================
     3. Analyse de la demande → paramètres
     ========================================================= */
  var COULEURS = [
    ['rouge fonce', 'DarkRed'], ['vert fonce', 'DarkGreen'], ['bleu fonce', 'DarkBlue'], ['jaune fonce', 'DarkYellow'], ['gris fonce', 'DarkGray'], ['cyan fonce', 'DarkCyan'],
    ['rouge', 'Red'], ['verte', 'Green'], ['vert', 'Green'], ['bleue', 'Blue'], ['bleu', 'Blue'], ['jaune', 'Yellow'], ['cyan', 'Cyan'], ['turquoise', 'Cyan'], ['magenta', 'Magenta'],
    ['violette', 'Magenta'], ['violet', 'Magenta'], ['rose', 'Magenta'], ['blanche', 'White'], ['blanc', 'White'], ['noire', 'Black'], ['noir', 'Black'], ['grise', 'Gray'], ['gris', 'Gray'], ['orange', 'DarkYellow']
  ];
  // noms courants → variable : [nom, type, question]
  var NOMS = {
    age: ['age', 'int', 'Quel est ton âge ? '], prenom: ['prenom', 'string', 'Quel est ton prénom ? '], nom: ['nom', 'string', 'Quel est ton nom ? '],
    note: ['note', 'double', 'Entre ta note : '], prix: ['prix', 'double', "Prix de l'article (CHF) : "], taille: ['taille', 'double', 'Ta taille en mètres : '],
    poids: ['poids', 'double', 'Ton poids en kg : '], score: ['score', 'int', 'Entre le score : '], quantite: ['quantite', 'int', 'Quantité : '],
    montant: ['montant', 'double', 'Montant (CHF) : '], annee: ['annee', 'int', 'Entre une année : '], ville: ['ville', 'string', 'Dans quelle ville habites-tu ? '],
    mot: ['mot', 'string', 'Entre un mot : '], phrase: ['phrase', 'string', 'Écris une phrase : '], couleur: ['couleur', 'string', 'Quelle est ta couleur préférée ? '],
    temperature: ['temperature', 'double', 'Température (°C) : '], degres: ['temperature', 'double', 'Température (°C) : '], vitesse: ['vitesse', 'double', 'Vitesse (km/h) : '], distance: ['distance', 'double', 'Distance (km) : '],
    salaire: ['salaire', 'double', 'Ton salaire (CHF) : '], rayon: ['rayon', 'double', 'Rayon du cercle : '], longueur: ['longueur', 'double', 'Longueur : '],
    largeur: ['largeur', 'double', 'Largeur : '], hauteur: ['hauteur', 'double', 'Hauteur : '], points: ['points', 'int', 'Nombre de points : '],
    vies: ['vies', 'int', 'Nombre de vies : '], choix: ['choix', 'int', 'Ton choix : '], reponse: ['reponse', 'string', 'Ta réponse : '],
    email: ['email', 'string', 'Ton adresse e-mail : '], pays: ['pays', 'string', 'Ton pays : '], mois: ['mois', 'int', 'Numéro du mois (1-12) : '],
    jour: ['jour', 'int', 'Numéro du jour (1-7) : '], heure: ['heure', 'int', 'Quelle heure est-il (0-23) ? '], budget: ['budget', 'double', 'Ton budget (CHF) : '],
    pseudo: ['pseudo', 'string', 'Choisis un pseudo : '], animal: ['animal', 'string', 'Ton animal préféré : '], nombre: ['nombre', 'int', 'Entre un nombre : '],
    chiffre: ['chiffre', 'int', 'Entre un chiffre : '], moyenne: ['moyenne', 'double', 'Ta moyenne : '], essais: ['essais', 'int', "Nombre d'essais : "],
    metier: ['metier', 'string', 'Quel métier veux-tu faire ? '], film: ['film', 'string', 'Ton film préféré : '], sport: ['sport', 'string', 'Ton sport préféré : '],
    lettre: ['lettre', 'char', 'Entre une lettre : '], code: ['code', 'int', 'Entre le code : ']
  };
  var TYPEWORDS = { entier: 1, entiers: 1, int: 1, double: 1, string: 1, texte: 1, char: 1, bool: 1, nombre: 1, tableau: 1, liste: 1, de: 1, du: 1, des: 1, la: 1, le: 1, les: 1, un: 1, une: 1, qui: 1, que: 1, avec: 1, pour: 1, et: 1, en: 1, a: 1 };

  function Params(text) {
    var p = this;
    p.raw = String(text || '');
    var orig = p.raw.replace(/\s+/g, ' ');
    // « dé » (le dé à jouer) ≠ « de » (préposition) : on le marque avant d'enlever les accents
    var low = orig.toLowerCase().replace(/(^|[^a-zà-ÿ])d(é)(s?)(?![a-zà-ÿ])/g, function (m, a, e, s) { return a + 'd6' + s; });
    var n1 = fold(low);
    p.orig = orig; p.n1 = n1;
    // --- messages entre guillemets
    p.messages = [];
    var re = /«\s*([^»]*?)\s*»|"([^"]*)"|“([^”]*)”|”([^”]*)”/g, m, w = '', last = 0;
    while ((m = re.exec(orig))) {
      var t = m[1] != null ? m[1] : m[2] != null ? m[2] : m[3] != null ? m[3] : m[4];
      p.messages.push(t);
      w += n1.slice(last, m.index) + ' qmsg ';
      last = m.index + m[0].length;
    }
    w += n1.slice(last);
    // symboles utiles
    w = w.replace(/>=|=>|≥/g, ' supegal ').replace(/<=|=<|≤/g, ' infegal ').replace(/==/g, ' egala ').replace(/!=|≠|<>/g, ' diffde ')
      .replace(/&&/g, ' etlogique ').replace(/\|\|/g, ' oulogique ').replace(/\bo\s*\/\s*n\b|\by\s*\/\s*n\b|\boui\s*\/\s*non\b|\boui ou non\b/g, ' ouinon ')
      .replace(/>/g, ' supa ').replace(/</g, ' infa ').replace(/(\d)\s*[x×*]\s*(\d)/g, '$1 x $2').replace(/%/g, ' pourcent ')
      .replace(/\+\+/g, ' incrementer ').replace(/\bcest\b/g, 'c est').replace(/\bsil\b/g, 's il').replace(/\bsils\b/g, 's ils').replace(/\bquil\b/g, 'qu il').replace(/\bquils\b/g, 'qu ils').replace(/\bquon\b/g, 'qu on').replace(/\blutilisateur\b/g, 'l utilisateur').replace(/\bjai\b/g, 'j ai').replace(/\bdapres\b/g, 'd apres').replace(/([a-z])-([a-z])/g, '$1 $2').replace(/\bc#|\bc sharp\b/g, ' ').replace(/\b(\d+)\s*d\b/g, '$1 d ');
    // tokens
    var toks = w.match(/-?\d+(?:[.,]\d+)?|[a-z_][a-z0-9_]*/g) || [];
    toks = toks.map(function (t) {
      if (/^-?\d+,\d+$/.test(t)) return t.replace(',', '.');
      return t;
    });
    // nombres écrits en lettres
    var out = [];
    for (var i = 0; i < toks.length; i++) {
      var t0 = toks[i];
      if (NUMW[t0] !== undefined) {
        if ((t0 === 'un' || t0 === 'une') && !isNumberUn(toks, i)) { out.push(t0); continue; }
        if (t0 === 'cent' && toks[i - 1] === 'pour') { out.push(t0); continue; }
        var total = 0, cur = 0, j = i, prevV = -1;
        while (j < toks.length) {
          var tw = toks[j];
          if (tw === 'et' && j > i && NUMW[toks[j + 1]] !== undefined && (toks[j + 1] === 'un' || toks[j + 1] === 'une' || toks[j + 1] === 'onze')) { j++; continue; }
          var v = NUMW[tw];
          if (v === undefined) break;
          if ((tw === 'un' || tw === 'une') && j > i && toks[j - 1] !== 'et') break;
          if (v === 100) cur = (cur || 1) * 100;
          else if (v === 1000) { total += (cur || 1) * 1000; cur = 0; }
          else if (v === 20 && prevV === 4) cur += 76;
          else if (v < 10 && prevV >= 0 && prevV < 10) break; // « deux trois » = deux nombres
          else cur += v;
          prevV = v; j++;
        }
        out.push(String(total + cur));
        i = j - 1;
        continue;
      }
      out.push(t0);
    }
    // corrections orthographiques
    p.corrections = [];
    out = out.map(function (t) {
      var c = correct(t);
      if (c && c !== t) { p.corrections.push([t, c]); return c; }
      return t;
    });
    var s = ' ' + out.join(' ') + ' ';
    p.s0 = s;
    // --- paramètres (avant les expressions toutes faites)
    extractParams(p, s);
    // --- expressions toutes faites → mots-clés
    s = phrases(p, s);
    if (INDEF_RE.test(p.s0)) s += ' indefini ';
    if (SIZEU_RE.test(p.s0) && !/\bsait pas\b/.test(p.s0)) s += ' tailleuser ';
    if (p.cond) s += ' cond ';
    if (p.countLetter) s += ' compterlettre ';
    p.s = s;
    p.tokens = s.trim().split(/\s+/);
    p.c = {};
    p.tokens.forEach(function (t) { conceptsOf(t).forEach(function (c) { p.c[c] = (p.c[c] || 0) + 1; }); });
    // variables / sujets
    extractNames(p);
  }
  function isNumberUn(toks, i) {
    var nx = toks[i + 1] || '', pv = toks[i - 1] || '';
    if (/^(a|et|seconde|secondes|fois|sur|x|minute|minutes|en)$/.test(nx)) return true;
    if (/^(entre|jusqu|jusque|egal|egale|que|pas|par|vaut)$/.test(pv) && !/^[a-z]{3,}$/.test(nx)) return true;
    if (pv === 'de' && (nx === 'a' || nx === 'en' || nx === 'jusqu')) return true;
    return false;
  }
  function num(t) { return t == null ? null : parseFloat(String(t).replace(',', '.')); }

  var NOUNS = 'nombres?|entiers?|notes?|valeurs?|elements?|cases?|prenoms?|noms?|mots?|lettres?|tours?|essais?|questions?|joueurs?|produits?|articles?|chiffres?|doubles?|decimaux|textes?|lignes?|etoiles?|choix|options?|manches?|lancers?|d6s?|des|ages?|prix|temperatures?|scores?|eleves?|personnes?|amis?|villes?|fruits?|animaux|couleurs?|nombre|numeros?|tirages?|parties?|points?|vies?|cartes?|colonnes?|caracteres?|phrases?|jours?|mois|annees?';
  function extractParams(p, s) {
    var m;
    p.nums = (s.match(/-?\d+(?:\.\d+)?/g) || []).map(num);
    // intervalle
    if ((m = /\bentre (-?\d+(?:\.\d+)?) et (-?\d+(?:\.\d+)?)/.exec(s))) { p.min = num(m[1]); p.max = num(m[2]); p.rangeKind = 'entre'; }
    else if ((m = /\b(?:de|depuis|du nombre) (-?\d+(?:\.\d+)?) (?:a|jusqu a|jusque|au|vers) (-?\d+(?:\.\d+)?)/.exec(s))) { p.min = num(m[1]); p.max = num(m[2]); p.rangeKind = 'de'; }
    else if ((m = /(?:^| )(-?\d+(?:\.\d+)?) (?:a|jusqu a) (-?\d+(?:\.\d+)?)(?! (?:secondes?|ms|fois))/.exec(s))) { p.min = num(m[1]); p.max = num(m[2]); p.rangeKind = 'de'; }
    if (p.min == null) {
      if ((m = /\b(?:jusqu a|jusque|jusqu au|jusqu) (-?\d+(?:\.\d+)?)/.exec(s))) p.max = num(m[1]);
      if ((m = /\b(?:a partir de|depuis|commence a|commencant a|en partant de|part de) (-?\d+(?:\.\d+)?)/.exec(s))) p.min = num(m[1]);
      if (p.min != null || p.max != null) p.rangeKind = 'partiel';
    }
    // pas
    if ((m = /\bde (\d+) en (\d+)\b/.exec(s)) && m[1] === m[2]) p.step = num(m[1]);
    else if ((m = /\b(?:pas de|par pas de|avance de|augmente de|saute de|en sautant de|tous les|toutes les|ajoute) (\d+)\b/.exec(s))) p.step = num(m[1]);
    else if ((m = /\b(?:afficher|affiche|ecrire|les) multiples? de (\d+)\b/.exec(s)) && !/\b(?:combien|compter|sauf)\b/.test(s)) { p.step = num(m[1]); if (p.min == null) p.min = p.step; }
    else if ((m = /\b(?:compter|compte|avancer|aller|monter) (?:de )?(\d+) par (\d+)\b/.exec(s)) && m[1] === m[2]) p.step = num(m[1]);
    if (p.step === 0) p.step = null;
    // nombre de fois / nombre d'éléments
    if ((m = /(\d+) fois\b/.exec(s)) && !/\d+ fois \d+/.test(s)) p.count = num(m[1]);
    if ((m = new RegExp('(?:^| )(\\d+) (?:autres? |petits? |grands? |premiers? )?(' + NOUNS + ')\\b').exec(s))) {
      if (p.count == null || /fois/.test(m[0]) === false) { p.countN = num(m[1]); p.countNoun = m[2]; }
    }
    if ((m = /\b(?:tableau|liste|tab|array|taille|grille) (?:de |d |avec )?(\d+)(?! x)/.exec(s))) p.size = num(m[1]);
    if (p.size == null && p.countN != null) p.size = p.countN;
    if ((m = /(\d+) (?:x|sur|par|fois) (\d+)/.exec(s))) { p.dim1 = num(m[1]); p.dim2 = num(m[2]); }
    // durée
    if ((m = /(\d+(?:\.\d+)?) (?:secondes?|sec|s)\b/.exec(s))) p.ms = Math.round(num(m[1]) * 1000);
    else if ((m = /(\d+) (?:millisecondes?|ms)\b/.exec(s))) p.ms = num(m[1]);
    else if ((m = /(\d+) minutes?\b/.exec(s))) p.ms = num(m[1]) * 60000;
    else if (/demi seconde/.test(s)) p.ms = 500;
    // comparaison
    s = s.replace(/\bau moins 1 fois\b/, ' ');
    var OPS = [
      [/\b(?:plus grand ou egal|plus grande ou egale|superieur ou egal|superieure ou egale|supegal|au moins|minimum|pas moins de|plus grand ou egale)(?: a| que| qu)? (-?\d+(?:\.\d+)?)/, '>='],
      [/\b(?:plus petit ou egal|plus petite ou egale|inferieur ou egal|inferieure ou egale|infegal|au plus|au maximum|maximum|pas plus de)(?: a| que| qu)? (-?\d+(?:\.\d+)?)/, '<='],
      [/\b(?:plus grande?s?|superieure?s?|supa|depasse|plus de|plus haut|plus que|au dessus de|plus vieux|plus age)(?: a| que| qu| de)? (-?\d+(?:\.\d+)?)/, '>'],
      [/\b(?:plus petite?s?|inferieure?s?|infa|moins de|moins que|en dessous de|plus bas|plus jeune)(?: a| que| qu| de)? (-?\d+(?:\.\d+)?)/, '<'],
      [/\b(?:different|differente|diffde|pas egal|n est pas egal|n est pas)(?: de| a| que)? (-?\d+(?:\.\d+)?)/, '!='],
      [/\b(?:egal|egale|egala|vaut|est)(?: a)? (-?\d+(?:\.\d+)?)/, '==']
    ];
    for (var i = 0; i < OPS.length; i++) {
      if ((m = OPS[i][0].exec(s))) { p.cmpOp = OPS[i][1]; p.cmpVal = num(m[1]); p.cmpText = m[0]; break; }
    }
    if (!p.cmpOp && /\b(majeur|majeure|majorite)\b/.test(s)) { p.cmpOp = '>='; p.cmpVal = 18; p.cmpImplicit = true; }
    // condition à tester sur la valeur (« et dit si… », « vérifie si… »)
    p.cond = /\b(?:dit|dis|dire|affiche|afficher|ecrit|ecrire|indique|indiquer|verifie|verifier|teste|tester|savoir|regarde|regarder|montre|montrer|annonce|annoncer)\w* (?:si|s il|s ils|s elle|quand|lequel|laquelle)\b|\b(?:et|puis) (?:si|s il)\b|\best ce qu|\bsi (?:c est|il est|elle est)\b/.test(s);
    // lettre à compter : « combien de a », « nombre de z », « compter les o », « la lettre e »
    var LET_END = '(?= (?:dans|dedans|apparai\\w*|il|y|en|au|qu|ou|sont|y a)\\b|\\s*$)';
    var ml = new RegExp('\\bcombien (?:il y a |y a t il |il contient |elle contient |contient |il y en a )?(?:de |d )([a-z])\\b' + LET_END).exec(s) || /\bcombien de fois (?:la lettre |le caractere )([a-z])\b/.exec(s) || /\bnombre de ([a-z])\b/.exec(s) || /\bcompter (?:les|le nombre de) ([a-z])\b/.exec(s) || /\b(?:lettre|caractere) ([a-z])\b/.exec(s) || /\bcombien de fois (?:la lettre |le caractere )?([a-z])\b/.exec(s);
    if (ml && /\b(?:combien|nombre|compter|occurrence|apparait|fois)\b/.test(s) && !/\b(?:combien de ([a-z]) (?:nombres|notes))\b/.test(s)) p.countLetter = ml[1];
    // sens
    p.reverse = /\b(rebours|envers|reculons|decroissant|decroissante|descend\w*|decompt\w*|en arriere|inverse)\b/.test(s) || (p.min != null && p.max != null && p.min > p.max);
    // couleur
    var n1 = p.n1;
    for (var c = 0; c < COULEURS.length; c++) {
      var rc = new RegExp('\\b' + COULEURS[c][0] + '\\b');
      if (rc.test(n1)) {
        p.color = COULEURS[c][1]; p.colorWord = COULEURS[c][0];
        if (new RegExp('\\b(?:fond|arriere plan|background) (?:en |de couleur |couleur )?' + COULEURS[c][0]).test(n1)) p.bg = true;
        break;
      }
    }
    // type demandé
    if (/\b(nombres? a virgule|virgule|decimal\w*|double|reel\w*|float|flottant|prix|montant|notes?|moyenne|poids|temperature|salaire|chf|francs?|euros?)\b/.test(s)) p.type = 'double';
    if (/\b(entiers?|int|integer)\b/.test(s)) p.type = 'int';
    if (/\b(textes?|string|chaines?|mots?|phrases?|prenoms?|noms?|villes?|fruits?|pays|couleurs?|pseudos?)\b/.test(s) && !/\bnombres? de (?:mots|lettres)\b/.test(s)) p.typeTxt = true;
    if (/\b(lettres?|caracteres?|char)\b/.test(s)) p.typeChar = true;
    if (/\b(bool|booleen\w*|vrai ou faux|true|false|ouinon)\b/.test(s)) p.typeBool = true;
  }

  function phrases(p, s) {
    var R = [
      [/\bmots? de passe\b|\bcode secret\b|\bcode pin\b/g, ' motdepasse '],
      [/\bnombres? premiers?\b|\best premier\b|\bpremiers? nombres? premiers?\b/g, ' nbpremier '],
      [/\bpile ou face\b|\bpile face\b/g, ' pileface '],
      [/\bpierre feuille ciseaux?\b|\bpierre papier ciseaux?\b/g, ' shifumi '],
      [/\bplus ou moins\b|\bplus petit ou plus grand\b/g, ' plusoumoins '],
      [/\bjuste prix\b|\bnombre secret\b|\bnombre a deviner\b|\bdeviner un nombre\b/g, ' justeprix '],
      [/\bpoints? de vie\b|\bpv\b|\bhp\b/g, ' pointsdevie '],
      [/\bhello world\b|\bbonjour (?:le )?monde\b|\bpremier programme\b/g, ' helloworld '],
      [/\btables? de multiplication\b|\btables? de (\d+)\b|\btables? du (\d+)\b|\btable des? (\d+)/g, function (m0, a, b, c) { var v = a || b || c; if (v) p.tableN = num(v); return ' tablemulti '; }],
      [/\b(?:son|sa|le) carre\b(?! (?:d etoiles|de \d))|\bau carre\b|\bcarre d un nombre\b|\ble carre de\b|\bcarre de (\d+)\b(?! (?:etoiles?|lignes?|de (?:cote|large)|cases?|par|x|sur|avec))/g, ' aucarre '],
      [/\bau cube\b/g, ' aucube '],
      [/\ba l envers\b|\ba rebours\b|\bcompte a rebours\b|\ben ordre inverse\b|\bsens inverse\b/g, ' envers rebours '],
      [/\bpour chaque\b|\bfor each\b/g, ' foreach '],
      [/\btant qu\b|\btant que\b/g, ' tantque '],
      [/\bdo while\b|\bfaire tant que\b|\bdo tantque\b|\bau moins (?:une|1) fois\b|\bdo\b/g, ' dowhile '],
      [/\bboucle infinie\b|\bwhile true\b|\bsans fin\b|\bpour toujours\b|\ba l infini\b/g, ' infinie '],
      [/\bsaut de ligne\b|\bretour a la ligne\b|\baller a la ligne\b|\bligne vide\b|\bsauter une ligne\b|\bsauter des lignes\b|\bnouvelle ligne\b/g, ' sautligne '],
      [/\bmachine a ecrire\b|\blettre par lettre (?=.*(?:lent|attend|pause|effet))/g, ' machineecrire '],
      [/\bdeux dimensions?\b|\b2 dimensions?\b|\b2 d\b|\b2d\b|\bdouble dimension\b/g, ' grille '],
      [/\bnombre de (?:lettres|caracteres)\b|\blongueur d (?:un|une|le|la) (?:mot|texte|phrase|string|chaine)\b|\blongueur du (?:mot|texte)\b|\blongueur de la (?:phrase|chaine)\b|\bcombien de (?:lettres|caracteres)\b|\btaille d un (?:mot|texte|string)\b/g, ' longueurtexte '],
      [/\b(?:sa|la|leur|la) longueur\b(?= .*\b(?:mot|texte|phrase|prenom|string)\b)|\b(?:mot|texte|phrase|prenom)\b.*\b(?:sa|la) longueur\b/g, ' longueurtexte '],
      [/\ba partir de la fin\b|\bdepuis la fin\b|\ben partant de la fin\b/g, ' envers rebours '],
      [/\bcombien de fois chaque\b|\bchaque (?:nombre|valeur|face) (?:apparait|sort)/g, ' frequence '],
      [/\bcombien de fois\b|\bnombre de fois\b/g, ' occurrence '],
      [/\b(?:ne )?plante(?:nt|s)? pas\b|\bsans (?:faire )?planter\b|\bverifier que c est (?:bien )?un nombre\b/g, ' tryparse demander '],
      [/\bselon (?:l |la |le )(?:age|note|temperature|score)\b|\ben fonction de (?:l |la |le )(?:age|note|temperature)\b/g, ' elseif '],
      [/\bdeviner (?:un |le )?mot\b/g, ' pendu '],
      [/\b(?:veut|veux|voulez) continuer\b|\brepond oui\b|\btant qu (?:il|l utilisateur|le joueur) veut\b/g, ' rejouer '],
      [/\bmots d une phrase dans un tableau\b|\bphrase en mots\b|\bmettre les mots\b/g, ' decouper '],
      [/\b(?:le|la|les)? ?plus grande?s? (?:valeur|nombre|note|element|des? deux|de deux)\b|\ble plus grand\b|\bla plus grande\b|\bplus grand nombre\b|\ble plus (?:eleve|haut|gros)\b|\bla plus (?:elevee|haute|grosse)\b|\bplus grande?s?\b(?! (?:que|qu|ou egale?|a|de) )/g, ' max '],
      [/\b(?:le|la|les)? ?plus petite?s? (?:valeur|nombre|note|element)\b|\ble plus petit\b|\bla plus petite\b|\ble plus bas\b|\bla plus basse\b|\bplus petite?s?\b(?! (?:que|qu|ou egale?|a|de) )/g, ' min '],
      [/\bcombien (?:il|elle) (?:a|y a) de (?:lettres|caracteres)\b|\bcombien de lettres (?:il|elle) (?:a|contient)\b/g, ' longueurtexte '],
      [/\bau sort\b|\bau pif\b/g, ' hasard '],
      [/\bsi sinon\b|\bif else\b/g, ' si sinon '],
      [/\bsinon si\b|\belse if\b|\belseif\b|\bplusieurs cas\b/g, ' elseif sinon si '],
      [/\bet logique\b|\bou logique\b|\bet ou\b|\boperateurs? logiques?\b/g, ' etlogique '],
      [/\bnouvelle partie\b|\bencore une fois\b|\bjouer encore\b|\brecommencer le jeu\b|\bveut rejouer\b/g, ' rejouer '],
      [/\bappuyer sur une touche\b|\bappuie sur une touche\b|\bappuyez sur une touche\b|\bune touche\b|\bpresser une touche\b|\battendre une touche\b/g, ' touche '],
      [/\bvaleur absolue\b/g, ' abs '],
      [/\bmasse corporelle\b/g, ' imc '],
      [/\bconvertir (?:des )?secondes\b|\bsecondes en minutes\b|\bheures minutes secondes\b|\bminutes et secondes\b/g, ' duree '],
      [/\bkm h\b|\bkm\/h\b/g, ' kmh '],
      [/\btaux de change\b|\bchf en euros?\b|\beuros? en chf\b|\bfrancs? en euros?\b|\bconvertir (?:des )?(?:francs|chf|euros|dollars)\b/g, ' devise '],
      [/\bboucles? dans une boucle\b|\bdouble boucle\b|\bdeux boucles\b|\bboucles imbriquees\b/g, ' imbrique boucle '],
      [/\bprogram ?cs\b|\bprogramme de base\b|\bprogramme de depart\b|\bmodele de programme\b|\bprogramme vide\b/g, ' programcs '],
      [/\bpremiere lettre en majuscule\b|\bpremiere lettre majuscule\b|\bmajuscule au debut\b/g, ' majuscule premierelettre '],
      [/\bmettre en majuscules?\b|\ben majuscules?\b|\ben minuscules?\b/g, ' majuscule '],
      [/\bexiste dans\b|\best dans\b|\bse trouve dans\b|\best present\b|\best il dans\b/g, ' contient '],
      [/\ba la suite\b|\bmettre ensemble\b|\bbout a bout\b/g, ' concatener '],
      [/\bdeux chiffres apres la virgule\b|\b2 chiffres apres la virgule\b|\b2 decimales\b|\bdeux decimales\b|\bchiffres apres la virgule\b|\bf2\b/g, ' format decimales '],
      [/\bcode ascii\b|\bcode de la lettre\b/g, ' ascii '],
      [/\bplus long\b|\bplus longue\b/g, ' max longueurtexte '],
      [/\bvider la liste\b|\bvider une liste\b/g, ' clearlist '],
      [/\bdemander (?:a l utilisateur )?(?:s il veut|si il veut)\b/g, ' demander ouinon '],
      [/\bpas a pas\b/g, ' '],
      [/\btitre de la fenetre\b|\btitre de la console\b/g, ' titrefenetre ']
    ];
    for (var i = 0; i < R.length; i++) s = s.replace(R[i][0], R[i][1]);
    return s;
  }

  function extractNames(p) {
    var n1 = p.n1, s = p.s0, m;
    // nom imposé : « qui s'appelle score », « variable nbEssais », « nommée x »
    var re = /\b(?:qui s ?appelle|s appelant|appelee?s?|nommee?s?|du nom de|nom de variable|variable|la variable|une variable|fonction|la fonction|une fonction)\s+([a-z_][a-z0-9_]*)/g;
    while ((m = re.exec(n1))) {
      var w = m[1];
      if (TYPEWORDS[w] || NUMW[w] !== undefined || /^(qui|que|nommee|appelee|entiere|texte|booleenne|constante|locale|pour|avec)$/.test(w)) continue;
      if (/fonction/.test(m[0])) {
        if (!/^(qui|que|pour|avec|de|du|d|en|a)$/.test(w) && /[a-z]/.test(w) && !conceptsOf(w).length) p.fnName = toPascal(origWord(p, m.index + m[0].length - w.length, w.length));
        continue;
      }
      p.varName = toCamel(origWord(p, m.index + m[0].length - w.length, w.length));
      break;
    }
    // sujet courant : « l'âge », « la note », « le prénom »
    var keys = Object.keys(NOMS);
    var best = null, bestPos = 1e9;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var rk = new RegExp('(?:^|[^a-z])(?:l |le |la |les |son |sa |ses |ton |ta |tes |mon |ma |mes |un |une |d |du |de |des |leur )?' + k + '(?:s)?(?![a-z])');
      var mk = rk.exec(s);
      if (mk && mk.index < bestPos) {
        if (k === 'nombre' || k === 'chiffre' || k === 'note' && /\bnotes\b/.test(s) && false) { /* gardé en secours */ }
        bestPos = mk.index; best = k;
      }
    }
    // préférer un vrai sujet à « nombre »
    if (best === 'nombre' || best === 'chiffre') {
      for (var j = 0; j < keys.length; j++) {
        if (keys[j] === 'nombre' || keys[j] === 'chiffre') continue;
        if (new RegExp('(?:^|[^a-z])' + keys[j] + 's?(?![a-z])').test(s)) { best = keys[j]; break; }
      }
    }
    if (!best && p.cmpImplicit) best = 'age';
    p.subject = best;
  }
  function origWord(p, pos, len) {
    var w = p.orig.substr(pos, len);
    return fold(w) === p.n1.substr(pos, len) ? w : p.n1.substr(pos, len);
  }
  function toCamel(w) { w = fold(w).replace(/[^a-zA-Z0-9_]/g, ''); var o = p0(w); return o.charAt(0).toLowerCase() + o.slice(1); }
  function toPascal(w) { w = w.normalize ? w.normalize('NFD').replace(/[̀-ͯ]/g, '') : w; w = w.replace(/[^a-zA-Z0-9_]/g, ''); return w.charAt(0).toUpperCase() + w.slice(1); }
  function p0(w) { return w; }

  Params.prototype.has = function () {
    for (var i = 0; i < arguments.length; i++) if (this.c[arguments[i]]) return true;
    return false;
  };
  Params.prototype.all = function () {
    for (var i = 0; i < arguments.length; i++) if (!this.c[arguments[i]]) return false;
    return true;
  };
  Params.prototype.word = function (re) { return re.test(this.s); };


  /* =========================================================
     4. Outils de génération : code, simulation de la console, liens
     ========================================================= */
  var SEED = 319;                 // graine du Random pour les sorties d'exemple (CS.run(..., { seed }))
  CS.assistSeed = SEED;
  var R = String.raw;             // R`...` : les \n du C# restent tels quels

  // retire la 1re ligne vide et l'indentation commune d'un modèle de code
  function D(s) {
    s = String(s).replace(/^[ \t]*\n/, '').replace(/\s+$/, '');
    var lines = s.split('\n');
    var min = 99;
    lines.forEach(function (l) { if (l.trim()) min = Math.min(min, /^ */.exec(l)[0].length); });
    return lines.map(function (l) { return l.slice(min === 99 ? 0 : min); }).join('\n');
  }
  function ind(code, n) {
    var pad = new Array(n + 1).join(' ');
    return String(code).split('\n').map(function (l) { return l.trim() ? pad + l : ''; }).join('\n');
  }
  // assemble le programme : code principal + fonctions (bibliothèque ou perso), dépendances comprises
  function prog(main, fns) {
    var list = [], seen = {};
    function addFn(f) {
      if (!f) return;
      if (typeof f === 'string') {
        if (seen[f]) return;
        var L = LIB[f];
        if (!L) return;
        seen[f] = 1;
        (L.deps || []).forEach(addFn);
        list.push(L.code);
      } else if (!seen[f.code]) { seen[f.code] = 1; list.push(D(f.code)); }
    }
    (fns || []).forEach(addFn);
    var code = D(main);
    if (list.length) code += '\n\n// ===== Fonctions =====\n\n' + list.join('\n\n');
    return code;
  }
  function libId(name) { return LIB[name] ? LIB[name].id : null; }

  // --- formatage des nombres comme .NET en fr-CH (via le moteur s'il est chargé)
  function cul() { return CS.fmt ? CS.fmt.culture('fr-CH') : null; }
  function fd(x) { // double.ToString()
    if (CS.fmt) return CS.fmt.formatDouble(x, cul());
    return String(x).replace('.', ',');
  }
  function ff(x, f) { // x.ToString("F2") etc.
    if (CS.fmt) return CS.fmt.formatNumber(x, 'double', f, cul());
    return x.toFixed(parseInt(f.slice(1), 10) || 0).replace('.', ',');
  }
  function fv(x, type) { return type === 'double' ? fd(x) : String(x); }
  function lit(x, type) { // valeur → littéral C#
    if (type === 'double') { var s = String(x); return /[.eE]/.test(s) ? s : s; }
    if (type === 'string') return '"' + csq(x) + '"';
    if (type === 'char') return "'" + (x === "'" ? "\\'" : x) + "'";
    return String(x);
  }

  // --- simulation de la console (pour la sortie d'exemple)
  function Sim() {
    this.o = ''; this.inp = []; this.ok = true;
    this.rng = CS.rt && CS.rt.Random ? new CS.rt.Random(SEED) : null;
  }
  Sim.prototype.wl = function (t) { this.o += (t == null ? '' : t) + '\n'; return this; };
  Sim.prototype.w = function (t) { this.o += t; return this; };
  Sim.prototype.inp1 = function (v) { v = String(v); this.inp.push(v); this.o += v + '\n'; return v; };
  Sim.prototype.key = function (c, intercept) { this.inp.push(c); if (!intercept) this.o += c; return c; };
  Sim.prototype.clear = function () { this.o = ''; };
  Sim.prototype.rnd = function (a, b) { if (!this.rng) { this.ok = false; return a; } return this.rng.next2(a, b); };
  Sim.prototype.out = function () {
    if (!this.ok) return null;
    var s = this.o.replace(/\n$/, '');
    if (s.split('\n').length > 60) return null;
    return s;
  };
  function isInt(s) { return /^\s*[+-]?\d{1,9}\s*$/.test(s); }
  function isDbl(s) { return /^\s*[+-]?\d+(,\d+)?\s*$/.test(s); }
  function pDbl(s) { return parseFloat(String(s).trim().replace(',', '.')); }
  // simule « Write(question) + while (!TryParse) Write(erreur) » ; renvoie la valeur
  function simRead(s, q, err, inputs, type, ok) {
    s.w(q);
    for (var i = 0; i < inputs.length; i++) {
      var v = s.inp1(inputs[i]);
      var good = type === 'double' ? isDbl(v) : type === 'int' ? isInt(v) : true;
      var val = type === 'double' ? pDbl(v) : type === 'int' ? parseInt(v, 10) : v;
      if (good && (!ok || ok(val))) return val;
      if (i < inputs.length - 1) s.w(err);
    }
    return null;
  }

  // --- liens vers la théorie et la bibliothèque
  var TITRES = {
    'boucles-for-syntaxe': 'Boucle for', 'boucles-for-1-a-10': 'for : compter de 1 à 10', 'boucles-for-0-a-n': 'for de 0 à n−1', 'boucles-for-rebours': 'for à rebours',
    'boucles-for-pas': 'for de 2 en 2', 'boucles-for-tableau': 'Parcourir un tableau', 'boucles-for-remplir': 'Remplir un tableau', 'boucles-for-vs-while': 'for ou while ?',
    'boucles-while-syntaxe': 'Boucle while', 'boucles-while-do-while': 'do…while', 'boucles-while-tryparse': 'Valider une saisie (TryParse)', 'boucles-while-intervalle': 'Valider un intervalle',
    'boucles-while-rejouer': 'Rejouer (o/n)', 'boucles-while-bool': 'Variable bool de contrôle', 'boucles-while-infinie': 'while (true) + break', 'boucles-while-compteur': 'Compter les essais',
    'boucles-while-piege-infinie': 'Piège : boucle infinie', 'boucles-avance-foreach': 'foreach', 'boucles-avance-foreach-string': 'foreach sur un string', 'boucles-avance-foreach-list': 'foreach sur une List',
    'boucles-avance-break': 'break', 'boucles-avance-continue': 'continue', 'boucles-avance-imbriquees': 'Boucles imbriquées', 'boucles-avance-tables-multiplication': 'Tables de multiplication',
    'boucles-avance-rectangle': "Rectangle d'étoiles", 'boucles-avance-triangle': "Triangle d'étoiles",
    'algos-classiques-compteur': 'Le compteur', 'algos-classiques-accumulateur': 'Somme et moyenne', 'algos-classiques-max-min': 'Maximum et minimum', 'algos-classiques-recherche': 'Rechercher une valeur',
    'algos-classiques-occurrences': 'Compter les occurrences', 'algos-classiques-menu': 'Menu en boucle', 'algos-classiques-nombre-mystere': 'Nombre mystère', 'algos-classiques-rejouer': 'Rejouer une partie',
    'algos-classiques-score': 'Score (shifumi)', 'algos-classiques-manches': 'Partie en 3 manches', 'algos-classiques-tour-par-tour': 'Jeu au tour par tour',
    'variables-declarer': 'Déclarer une variable', 'variables-types': 'Les types de base', 'variables-int-double': 'int et double', 'variables-string-char': 'string et char', 'variables-bool': 'Le type bool',
    'variables-const': 'Les constantes', 'variables-swap': 'Échanger deux variables', 'variables-reassigner': 'Changer la valeur', 'variables-nommage': 'Nommer ses variables',
    'operateurs-arithmetiques': 'Opérateurs de calcul', 'operateurs-division-entiere': 'Division entière (piège)', 'operateurs-modulo': 'Le modulo %', 'operateurs-increment': '++ et --',
    'operateurs-affectation-composee': '+= -= *=', 'operateurs-comparaison': 'Comparaisons', 'operateurs-logiques': '&& || !', 'operateurs-concatenation': 'Concaténation',
    'conversions-parse': 'int.Parse', 'conversions-tryparse': 'int.TryParse', 'conversions-tryparse-while': 'TryParse dans un while', 'conversions-tryparse-bornes': 'TryParse + limites',
    'conversions-double-tryparse': 'double.TryParse', 'conversions-virgule-point': 'Virgule ou point ?', 'conversions-cast': 'Le cast (int)', 'conversions-tostring': 'ToString()', 'conversions-char-int': 'char ↔ int',
    'conversions-convert': 'Convert.ToInt32', 'conversions-recap': 'Quelle conversion choisir ?',
    'console-writeline': 'Console.WriteLine', 'console-write': 'Console.Write', 'console-readline': 'Console.ReadLine', 'console-question-reponse': 'Question / réponse', 'console-demander-nombre': 'Demander un nombre',
    'console-readkey': 'Console.ReadKey', 'console-appuyez-touche': '« Appuyez sur une touche »', 'console-clear': 'Console.Clear', 'console-sleep': 'Thread.Sleep', 'console-chargement': 'Effet chargement',
    'console-couleurs': 'Les couleurs', 'console-liste-couleurs': 'Les 16 couleurs', 'console-autres-reglages': 'Bip, titre, curseur', 'console-cadre': 'Titre, cadre, bannière', 'console-colonnes': 'Aligner des colonnes',
    'console-ligne-vide': 'Sauter une ligne', 'console-ticket-migros': 'Le ticket Migros',
    'strings-concatenation': 'Concaténation', 'strings-interpolation': 'Interpolation $"…"', 'strings-formats': 'Formats F2, N0…', 'strings-echappement': '\\n \\t \\"', 'strings-retour-ligne': '\\n : plusieurs lignes',
    'strings-comparer': 'Comparer deux string', 'strings-vide': 'La chaîne vide',
    'string-methodes-length': '.Length', 'string-methodes-index': 'texte[i]', 'string-methodes-parcourir': 'Parcourir un string', 'string-methodes-majuscules': 'ToUpper / ToLower', 'string-methodes-trim': 'Trim',
    'string-methodes-contains': 'Contains', 'string-methodes-indexof': 'IndexOf', 'string-methodes-substring': 'Substring', 'string-methodes-replace': 'Replace', 'string-methodes-split': 'Split',
    'string-methodes-join': 'string.Join', 'string-methodes-inverser': 'Inverser un string', 'string-methodes-char-methodes': 'IsDigit, IsLetter…', 'string-methodes-new-string': "new string('=', 40)",
    'string-methodes-isnullorempty': 'IsNullOrEmpty', 'string-methodes-chararray': 'ToCharArray', 'string-methodes-construire': 'Construire un string',
    'conditions-if': 'if', 'conditions-if-else': 'if / else', 'conditions-else-if': 'else if', 'conditions-operateurs-logiques': '&& || !', 'conditions-intervalle': 'Vérifier un intervalle',
    'conditions-string': 'Comparer des string', 'conditions-ternaire': 'Ternaire ? :', 'conditions-pieges': 'Pièges des conditions', 'conditions-bool': 'bool dans un if',
    'switch-syntaxe': 'switch', 'switch-plusieurs-case': 'Plusieurs case', 'switch-int': 'switch sur un int', 'switch-string': 'switch sur un string', 'switch-char': 'switch sur un char',
    'switch-menu': 'Menu avec switch', 'switch-expression': 'Expression switch',
    'tableaux-cest-quoi': 'Les tableaux', 'tableaux-afficher': 'Afficher un tableau', 'tableaux-saisie': 'Remplir par saisie', 'tableaux-random': 'Remplir au hasard', 'tableaux-taille-demandee': 'Taille demandée',
    'tableaux-somme-moyenne': 'Somme et moyenne', 'tableaux-max-min': 'Maximum et minimum', 'tableaux-chercher': 'Chercher une valeur', 'tableaux-compter': 'Compter des éléments',
    'tableaux-copier': 'Copier un tableau', 'tableaux-paralleles': 'Tableaux parallèles', 'tableaux-deux-methodes': 'Créer un tableau',
    'tableaux-2d-cest-quoi': 'Tableaux 2D', 'tableaux-2d-parcourir': 'Double boucle', 'tableaux-2d-afficher': 'Afficher un plateau', 'tableaux-2d-valeurs': 'Grille avec valeurs',
    'listes-pourquoi': 'Tableau ou liste ?', 'listes-creer': 'Créer une liste', 'listes-historique': 'Historique (List)', 'listes-pendu': 'Lettres proposées (List)',
    'fonctions-anatomie': "Anatomie d'une fonction", 'fonctions-retour': 'Fonction qui retourne', 'fonctions-appeler': 'Appeler une fonction', 'fonctions-parametres': 'Les paramètres',
    'fonctions-parametres-tableau': 'Tableau en paramètre', 'fonctions-retourner-tableau': 'Retourner un tableau', 'fonctions-locales': 'Fonctions locales', 'fonctions-valeur-defaut': 'Valeur par défaut',
    'fonctions-tuple': 'Retourner un tuple', 'fonctions-pourquoi': 'Pourquoi des fonctions ?',
    'nombres-puissance-racine': 'Puissance, racine, abs', 'nombres-element-hasard': 'Élément au hasard', 'nombres-de-pile-face': 'Dé, pile ou face', 'nombres-pourcentage': 'Pourcentage de chance',
    'nombres-sans-doublon': 'Tirage sans doublon', 'nombres-melanger': 'Mélanger un tableau',
    'structure-hello-world': 'Hello World', 'structure-squelette': 'Squelette pour le test', 'structure-commentaires': 'Les commentaires', 'lib-intro-depart': 'Program.cs de départ',
    'algo-decouper': 'Entrées → traitement → sorties',
    'ex-sapin': 'Exercice : sapin de Noël', 'ex-abonnement': 'Exercice : abonnement salle de sport', 'ex-fonctions-rolex': 'Exercices fonctions (Rolex)',
    'nombres-random-shared': 'Random.Shared'
  };
  function lk(ids) {
    var out = [];
    ids.forEach(function (id) {
      if (!id) return;
      if (/^lib-/.test(id) || LIB[id]) {
        var lid = LIB[id] ? LIB[id].id : id, t = LIB[id] ? id + ' (bibliothèque)' : null;
        if (!t) { for (var k in LIB) if (LIB[k].id === lid) { t = k + ' (bibliothèque)'; break; } }
        if (!t) t = 'Bibliothèque';
        if (!out.some(function (o) { return o.lien === '#' + lid; })) out.push({ titre: '📚 ' + t, lien: '#' + lid });
      } else if (TITRES[id]) {
        if (!out.some(function (o) { return o.lien === '#' + id; })) out.push({ titre: '📖 ' + TITRES[id], lien: '#' + id });
      }
    });
    return out;
  }

  // --- petites aides sur les paramètres
  function pick() { for (var i = 0; i < arguments.length; i++) if (arguments[i] != null && !(typeof arguments[i] === 'number' && isNaN(arguments[i]))) return arguments[i]; return null; }
  function clampN(n, lo, hi, def) { n = n == null ? def : Math.round(n); if (n < lo) n = lo; if (n > hi) n = hi; return n; }
  function plural(n, a, b) { return n + ' ' + (n > 1 ? b : a); }
  // message à afficher : entre guillemets, ou le texte après « afficher » (« affiche bonjour 3 fois »)
  function msgOf(p, idx) {
    if (p.messages.length > (idx || 0)) return p.messages[idx || 0];
    var m = /\b(?:afficher|affiche|affiches|aficher|afiche|ecrire|ecrit|ecris|dire|dis|montrer|montre|print)\s+(?:le (?:message|texte|mot) |le message |un message |message |texte )?(.+?)(?=\s+(?:\d+ fois|en (?:rouge|vert|bleu|jaune|cyan|magenta|blanc|gris|violet|rose|orange|couleur)|sinon|puis|pendant|apres|avant|toutes|chaque|dans|avec|et (?:attendre|effacer|demander))\b|[.!?,;]|$)/.exec(p.n1.replace(/\bqmsg\b/g, ''));
    if (!m) return null;
    var start = m.index + m[0].length - m[1].length;
    var txt = p.orig.substr(start, m[1].length).trim().replace(/^["'«“\s]+|["'»”\s.!?]+$/g, '');
    var words = fold(txt).split(/\s+/);
    if (!txt || words.length > 6) return null;
    // si le « message » parle de notions de programmation, ce n'est pas un message
    for (var i = 0; i < words.length; i++) {
      var cs = conceptsOf(words[i]);
      if (/\d/.test(words[i]) || cs.some(function (c) { return !/^(couleur|ouinon|on|exemple|question|joueur|score|prenom|age|sinon|si)$/.test(c); })) return null;
      if (/^(les|des|un|une|le|la|resultat|tableau|valeur|nombres?|chaque|tous|toutes|son|sa|ses|mon|ma|mes|ton|ta|tes|leur|cette|ce|ces|si|s)$/.test(words[i]) && i === 0) return null;
    }
    return cap(txt);
  }
  function first(list) { for (var i = 0; i < list.length; i++) if (list[i] != null) return list[i]; return null; }


  /* =========================================================
     5. Les recettes
        add({ id, fam, kw: {notion: poids}, must: ['a b', …] (au moins une notion par groupe),
              no: {notion: malus}, bonus(p) → nombre, gen(p) → résultat })
     ========================================================= */
  var RECIPES = [];
  function add(r) { RECIPES.push(r); }

  /* ---------------------------------------------------------
     5.1 Boucles
     --------------------------------------------------------- */
  function sameLine(p) { return /\b(meme ligne|une seule ligne|sur une ligne|cote a cote|a la suite|separes? par)\b/.test(p.s); }

  add({
    id: 'for-n', fam: 'Boucles', kw: { 'for': 5, boucle: 3, fois: 5, repeter: 1 }, must: ['for boucle fois'],
    no: { tableau: 6, liste: 5, tantque: 4, dowhile: 5, rebours: 3, etoile: 6, tablemulti: 6, hasard: 4, demander: 2, rejouer: 5, sentinelle: 4, foreach: 5, switch: 5, menu: 4, attendre: 3, de: 4, pileface: 4, chargement: 4, triangle: 5, rectangle: 5 },
    bonus: function (p) { return (p.count != null ? 4 : 0) + (p.min != null && p.max != null && p.count == null ? -5 : 0) + (p.step ? -4 : 0); },
    gen: function (p) {
      var n = clampN(pick(p.count, p.countN, p.size, p.nums[0]), 1, 1000, 5);
      var msg = msgOf(p);
      var body = msg ? 'Console.WriteLine("' + csq(msg) + '");' : 'Console.WriteLine($"Tour numéro {i + 1}");';
      var code = D(R`
        // Boucle for qui tourne ${n} fois : i vaut 0, 1, 2, …, ${n - 1}
        for (int i = 0; i < ${n}; i++)
        {
            ${body}
        }
      `);
      var s = new Sim();
      for (var i = 0; i < n; i++) s.wl(msg || 'Tour numéro ' + (i + 1));
      var v1 = D(R`
        // Même chose, mais i va de 1 à ${n} (plus naturel pour afficher)
        for (int i = 1; i <= ${n}; i++)
        {
            ${msg ? body : 'Console.WriteLine($"Tour numéro {i}");'}
        }
      `);
      var v2 = D(R`
        // Avec une boucle while : il faut gérer le compteur soi-même
        int i = 0;
        while (i < ${n})
        {
            ${body}
            i++; // sans cette ligne : boucle infinie !
        }
      `);
      var v3 = D(R`
        // Le nombre de tours est demandé à l'utilisateur
        int nbTours;
        Console.Write("Combien de tours ? ");
        while (!int.TryParse(Console.ReadLine(), out nbTours) || nbTours < 0)
        {
            Console.Write("Entre un nombre entier positif : ");
        }

        for (int i = 0; i < nbTours; i++)
        {
            ${body}
        }
      `);
      return {
        titre: 'Boucle for qui tourne ' + n + ' fois',
        interp: 'Boucle for qui tourne ' + n + ' fois (i de 0 à ' + (n - 1) + ')' + (msg ? ' et affiche « ' + msg + ' »' : ''),
        code: code, sim: s,
        expl: '<p><code>for (int i = 0; i &lt; ' + n + '; i++)</code> : on part de <code>i = 0</code>, on continue <strong>tant que</strong> <code>i &lt; ' + n + '</code>, et on ajoute 1 à chaque tour (<code>i++</code>). ' +
          'i prend donc ' + n + ' valeurs : 0, 1, …, ' + (n - 1) + '. Pour changer le nombre de tours, change le <strong>' + n + '</strong>.</p>' +
          '<p>Le code entre <code>{ }</code> est répété à chaque tour. On affiche <code>i + 1</code> pour que l\'humain lise « 1, 2, 3… ».</p>',
        variantes: [{ titre: 'i de 1 à ' + n, code: v1 }, { titre: 'Avec une boucle while', code: v2 }, { titre: "Nombre de tours choisi par l'utilisateur", code: v3 }],
        liens: lk(['boucles-for-syntaxe', 'boucles-for-0-a-n', 'boucles-for-vs-while'])
      };
    }
  });

  // for de A à B (pas, sens) : utilisé par plusieurs recettes
  function genForRange(p, mode) {
    var a = p.min != null ? Math.round(p.min) : null, b = p.max != null ? Math.round(p.max) : null, step = p.step ? Math.abs(Math.round(p.step)) : 1;
    var rev = p.reverse || mode === 'rebours';
    if (a == null && b == null) {
      if (rev) { a = clampN(pick(p.count, p.nums[0]), 1, 1000, 10); b = 1; }
      else if (step > 1) { a = step; b = step * 10; }
      else { a = 1; b = clampN(pick(p.count, p.nums[0]), 1, 1000, 10); }
    } else if (a == null) {
      if (rev) { a = b; b = 1; } else a = step > 1 ? step : 1;
    } else if (b == null) {
      if (rev) b = 1; else b = a + step * 9;
    }
    if (rev && a < b) { var t = a; a = b; b = t; }
    if (!rev && a > b) rev = true;
    var oneLine = sameLine(p);
    var cmp = rev ? '>=' : '<=';
    var upd = step === 1 ? (rev ? 'i--' : 'i++') : (rev ? 'i -= ' + step : 'i += ' + step);
    var desc = 'de ' + a + ' à ' + b + (step > 1 ? ' de ' + step + ' en ' + step : '') + (rev ? ' (à rebours)' : '');
    var body = oneLine ? 'Console.Write($"{i} ");' : 'Console.WriteLine(i);';
    var code = D(R`
      // Compte ${desc}
      for (int i = ${a}; i ${cmp} ${b}; ${upd})
      {
          ${body}
      }
    `) + (oneLine ? '\nConsole.WriteLine(); // retour à la ligne à la fin' : '');
    var s = new Sim(), vals = [];
    for (var i = a; rev ? i >= b : i <= b; i += rev ? -step : step) { vals.push(i); if (vals.length > 2000) break; }
    if (oneLine) s.wl(vals.join(' ') + ' '); else vals.forEach(function (v) { s.wl(String(v)); });
    var vw = D(R`
      // Même chose avec while
      int i = ${a};
      while (i ${cmp} ${b})
      {
          ${body}
          ${upd};
      }
    `) + (oneLine ? '\nConsole.WriteLine();' : '');
    var other = oneLine ? D(R`
      // Un nombre par ligne
      for (int i = ${a}; i ${cmp} ${b}; ${upd})
      {
          Console.WriteLine(i);
      }
    `) : D(R`
      // Tout sur une seule ligne : Write au lieu de WriteLine
      for (int i = ${a}; i ${cmp} ${b}; ${upd})
      {
          Console.Write($"{i} ");
      }
      Console.WriteLine();
    `);
    var vars = [{ titre: 'Avec une boucle while', code: vw }, { titre: oneLine ? 'Un nombre par ligne' : 'Sur une seule ligne', code: other }];
    if (rev && mode === 'rebours') {
      vars.unshift({ titre: 'Compte à rebours avec une pause d\'une seconde', code: D(R`
        // Compte à rebours : une seconde entre chaque nombre
        for (int i = ${a}; i >= ${b}; i--)
        {
            Console.WriteLine(i);
            Thread.Sleep(1000); // 1000 ms = 1 seconde
        }
        Console.WriteLine("Partez !");
      `) });
    }
    return {
      titre: 'Boucle for ' + desc,
      interp: 'Boucle for qui compte ' + desc,
      code: code, sim: s,
      expl: '<p>Les 3 morceaux du <code>for</code> : <strong>départ</strong> <code>int i = ' + a + '</code> ; <strong>condition</strong> <code>i ' + esc(cmp) + ' ' + b + '</code> (on continue tant qu\'elle est vraie) ; ' +
        '<strong>pas</strong> <code>' + esc(upd) + '</code>' + (rev ? ' (on <em>descend</em>, donc la condition utilise <code>&gt;=</code>)' : '') + '.</p>' +
        '<p>Pour changer les bornes, modifie <code>' + a + '</code> et <code>' + b + '</code>' + (step > 1 ? ' ; pour changer le pas, modifie <code>' + step + '</code>' : '') + '.</p>',
      variantes: vars,
      liens: lk(['boucles-for-syntaxe', rev ? 'boucles-for-rebours' : 'boucles-for-1-a-10', step > 1 ? 'boucles-for-pas' : null, 'operateurs-affectation-composee'])
    };
  }
  add({
    id: 'for-range', fam: 'Boucles', kw: { 'for': 4, boucle: 3, compter: 3, nombre: 1, afficher: 1 }, must: ['for boucle compter afficher'],
    no: { tableau: 6, liste: 5, tantque: 3, dowhile: 4, hasard: 5, demander: 3, etoile: 6, tablemulti: 6, somme: 4, pair: 4, foreach: 4, mystere: 6, switch: 4, rebours: 2, voyelle: 5, lettre: 4, occurrence: 4, division: 3, premier: 5, fizzbuzz: 6 },
    bonus: function (p) { return (p.min != null && p.max != null ? 6 : p.max != null || p.min != null ? 3 : 0) - (p.count != null ? 3 : 0) - (p.step ? 2 : 0); },
    gen: function (p) { return genForRange(p, 'range'); }
  });
  add({
    id: 'for-pas', fam: 'Boucles', kw: { 'for': 3, boucle: 3, compter: 3, afficher: 1, nombre: 1 }, must: ['for boucle compter afficher nombre'],
    no: { tableau: 6, liste: 5, hasard: 5, etoile: 6, tablemulti: 6 },
    bonus: function (p) { return p.step ? 9 : -20; },
    gen: function (p) { return genForRange(p, 'pas'); }
  });
  add({
    id: 'for-rebours', fam: 'Boucles', kw: { rebours: 6, 'for': 3, boucle: 3, compter: 2, afficher: 1 }, must: ['rebours'],
    no: { tableau: 5, liste: 5, texte: 5, mot: 6, phrase: 5, inverser: 3, trier: 6, attendre: 2, chargement: 4, lettre: 4 },
    bonus: function (p) { return p.min != null || p.max != null || p.nums.length ? 2 : 0; },
    gen: function (p) { return genForRange(p, 'rebours'); }
  });

  add({
    id: 'compte-rebours-pause', fam: 'Console', kw: { rebours: 5, attendre: 5, seconde: 3, compter: 1 }, must: ['rebours compter', 'attendre seconde'],
    no: { tableau: 5 },
    gen: function (p) {
      var n = clampN(pick(p.min, p.count, p.nums.filter(function (x) { return x !== p.ms / 1000; })[0]), 1, 60, 10);
      var ms = p.ms && p.ms <= 5000 ? p.ms : 1000;
      var code = D(R`
        // Compte à rebours de ${n} à 1, avec une pause entre chaque nombre
        for (int i = ${n}; i >= 1; i--)
        {
            Console.WriteLine($"{i}...");
            Thread.Sleep(${ms}); // ${ms} millisecondes = ${fd(ms / 1000)} seconde(s)
        }
        Console.ForegroundColor = ConsoleColor.Green;
        Console.WriteLine("C'est parti !");
        Console.ResetColor();
      `);
      var s = new Sim();
      for (var i = n; i >= 1; i--) s.wl(i + '...');
      s.wl("C'est parti !");
      return {
        titre: 'Compte à rebours avec pause', interp: 'Compte à rebours de ' + n + ' à 1 avec ' + fd(ms / 1000) + ' s de pause',
        code: code, sim: s,
        expl: '<p>La boucle <strong>descend</strong> (<code>i--</code>) et <code>Thread.Sleep(' + ms + ')</code> met le programme en pause (en millisecondes : 1000 ms = 1 s).</p>',
        variantes: [{ titre: 'Avec la fonction CompteARebours de la bibliothèque', code: prog('CompteARebours(' + n + ');', ['CompteARebours']) }],
        liens: lk(['console-sleep', 'boucles-for-rebours', 'lib-compte-a-rebours'])
      };
    }
  });

  add({
    id: 'while-compteur', fam: 'Boucles', kw: { tantque: 7, boucle: 2, compter: 2 }, must: ['tantque'],
    no: { demander: 3, rejouer: 5, tableau: 5, infinie: 5, sortir: 3, dowhile: 5, ouinon: 4, mystere: 6, mdp: 6, sentinelle: 5, taper: 2 },
    bonus: function (p) { return p.word(/\btantque (?:l utilisateur|il|on|que|le joueur|la reponse|le mot|reponse)/) ? -6 : 0; },
    gen: function (p) {
      var n = clampN(pick(p.count, p.max, p.nums[0]), 1, 1000, 5);
      var code = D(R`
        // Boucle while : on répète TANT QUE la condition est vraie
        int compteur = 1;
        while (compteur <= ${n})
        {
            Console.WriteLine($"Compteur = {compteur}");
            compteur++; // on avance, sinon la condition reste vraie pour toujours
        }
        Console.WriteLine("Fin de la boucle");
      `);
      var s = new Sim();
      for (var i = 1; i <= n; i++) s.wl('Compteur = ' + i);
      s.wl('Fin de la boucle');
      return {
        titre: 'Boucle while avec compteur', interp: 'Boucle while qui compte de 1 à ' + n,
        code: code, sim: s,
        expl: '<p><code>while (condition)</code> vérifie la condition <strong>avant</strong> chaque tour. Ici elle devient fausse quand <code>compteur</code> dépasse ' + n + '. ' +
          'N\'oublie jamais de faire évoluer la variable testée (<code>compteur++</code>), sinon c\'est la <strong>boucle infinie</strong>.</p>' +
          '<p>Le <code>while</code> est idéal quand on ne sait pas à l\'avance combien de tours il faudra (saisie à valider, jeu…).</p>',
        variantes: [{ titre: 'La même chose avec for', code: D(R`
          for (int compteur = 1; compteur <= ${n}; compteur++)
          {
              Console.WriteLine($"Compteur = {compteur}");
          }
          Console.WriteLine("Fin de la boucle");
        `) }, { titre: 'while avec une saisie (on ne sait pas combien de tours)', code: D(R`
          // Redemande tant que la réponse n'est pas un nombre positif
          int nombre;
          Console.Write("Entre un nombre positif : ");
          while (!int.TryParse(Console.ReadLine(), out nombre) || nombre < 0)
          {
              Console.Write("Invalide, recommence : ");
          }
          Console.WriteLine($"Merci : {nombre}");
        `) }],
        liens: lk(['boucles-while-syntaxe', 'boucles-while-piege-infinie', 'boucles-for-vs-while'])
      };
    }
  });

  add({
    id: 'do-while', fam: 'Boucles', kw: { dowhile: 9, boucle: 2 }, must: ['dowhile'],
    no: { rejouer: 4, menu: 4, mystere: 6 },
    gen: function (p) {
      var code = D(R`
        // do…while : le bloc est exécuté AU MOINS UNE FOIS, la condition est testée à la fin
        int nombre;
        bool valide;
        do
        {
            Console.Write("Entre un nombre entre 1 et 10 : ");
            valide = int.TryParse(Console.ReadLine(), out nombre) && nombre >= 1 && nombre <= 10;
            if (!valide)
            {
                Console.WriteLine("Erreur, recommence.");
            }
        } while (!valide);

        Console.WriteLine($"Merci, tu as choisi {nombre}.");
      `);
      var s = new Sim();
      s.w('Entre un nombre entre 1 et 10 : '); s.inp1('42'); s.wl('Erreur, recommence.');
      s.w('Entre un nombre entre 1 et 10 : '); s.inp1('7'); s.wl('Merci, tu as choisi 7.');
      return {
        titre: 'Boucle do…while', interp: 'Boucle do…while (au moins un tour) qui redemande une saisie',
        code: code, sim: s,
        expl: '<p>Avec <code>do { … } while (condition);</code> le bloc s\'exécute <strong>une première fois sans condition</strong>, puis recommence tant que la condition est vraie. ' +
          'Parfait pour « poser la question au moins une fois ». N\'oublie pas le <code>;</code> après le <code>while (…)</code> !</p>',
        variantes: [{ titre: 'do…while avec un compteur', code: D(R`
          int compteur = 1;
          do
          {
              Console.WriteLine($"Tour {compteur}");
              compteur++;
          } while (compteur <= 3);
        `) }],
        liens: lk(['boucles-while-do-while', 'boucles-while-tryparse'])
      };
    }
  });

  add({
    id: 'while-true-break', fam: 'Boucles', kw: { infinie: 8, sortir: 3, boucle: 2, tantque: 1 }, must: ['infinie sortir'],
    no: { menu: 3, mystere: 5, tableau: 4, rejouer: 3 },
    bonus: function (p) { return p.has('infinie') ? 2 : (p.has('boucle') ? 0 : -6); },
    gen: function (p) {
      var stop = (p.messages[0] || 'stop').toLowerCase();
      var code = D(R`
        // Boucle infinie volontaire : on en sort avec break
        while (true)
        {
            Console.Write("Tape un mot (ou \"${csq(stop)}\" pour arrêter) : ");
            string saisie = (Console.ReadLine() ?? "").Trim().ToLower();

            if (saisie == "${csq(stop)}")
            {
                break; // sort immédiatement de la boucle
            }

            Console.WriteLine($"Tu as tapé : {saisie}");
        }
        Console.WriteLine("Fin du programme.");
      `);
      var s = new Sim();
      s.w('Tape un mot (ou "' + stop + '" pour arrêter) : '); s.inp1('bonjour'); s.wl('Tu as tapé : bonjour');
      s.w('Tape un mot (ou "' + stop + '" pour arrêter) : '); s.inp1(stop); s.wl('Fin du programme.');
      return {
        titre: 'Boucle infinie avec break', interp: 'Boucle while (true) dont on sort avec break quand l\'utilisateur tape « ' + stop + ' »',
        code: code, sim: s,
        expl: '<p><code>while (true)</code> tourne « pour toujours » : la seule sortie est le <code>break</code>, placé dans un <code>if</code>. ' +
          'Pratique quand la condition de sortie se trouve au <strong>milieu</strong> de la boucle.</p>',
        variantes: [{ titre: 'Sans while (true) : une variable bool', code: D(R`
          bool continuer = true;
          while (continuer)
          {
              Console.Write("Tape un mot (ou \"${csq(stop)}\" pour arrêter) : ");
              string saisie = (Console.ReadLine() ?? "").Trim().ToLower();
              if (saisie == "${csq(stop)}")
              {
                  continuer = false;
              }
              else
              {
                  Console.WriteLine($"Tu as tapé : {saisie}");
              }
          }
          Console.WriteLine("Fin du programme.");
        `) }],
        liens: lk(['boucles-while-infinie', 'boucles-avance-break', 'boucles-while-bool'])
      };
    }
  });

  // « tant que l'utilisateur ne tape pas oui »
  add({
    id: 'while-mot', fam: 'Boucles', kw: { tantque: 5, demander: 3, ouinon: 2, boucle: 1, mot: 1 }, must: ['tantque sortir dowhile', 'demander ouinon mot afficher sortir'],
    no: { mdp: 5, tableau: 5, nombre: 2, rejouer: 3, entier: 3, mystere: 6, liste: 4, somme: 6, sentinelle: 4 },
    bonus: function (p) { return /\b(?:tape|tapes|ecrit|ecrive|entre|dit|repond|saisit|saisisse|ecrive)\w* pas\b|\bpas (?:tape|ecrit)\b|\bjusqu a ce qu/.test(p.s0) || p.messages.length ? 5 : 0; },
    gen: function (p) {
      var m = /\b(?:tape|tapes|ecrit|ecris|ecrive|entre|dit|repond|saisit|saisisse)\w* pas (?:le mot |la reponse )?([a-z0-9]+)/.exec(p.s0) || /\b(?:quand|si|des que|lorsque) (?:l utilisateur|il|elle|on|le joueur) (?:tape|ecrit|entre|dit|repond|saisit) (?:le mot |la lettre )?([a-z0-9]+)/.exec(p.s0) || /\bjusqu a ce qu (?:il|elle|on|l utilisateur) (?:tape|ecrive|dise|reponde|entre) (?:le mot )?([a-z0-9]+)/.exec(p.s0);
      var mot = p.messages[0] || (m && m[1] !== 'qmsg' ? m[1] : null) || 'oui';
      mot = mot.toLowerCase();
      var code = D(R`
        // Redemande tant que l'utilisateur ne tape pas "${csq(mot)}"
        string reponse = "";
        while (reponse != "${csq(mot)}")
        {
            Console.Write("Tape \"${csq(mot)}\" pour continuer : ");
            // Trim : enlève les espaces ; ToLower : "OUI" devient "oui"
            reponse = (Console.ReadLine() ?? "").Trim().ToLower();
        }
        Console.WriteLine("Merci, on continue !");
      `);
      var s = new Sim();
      s.w('Tape "' + mot + '" pour continuer : '); s.inp1('peut-être');
      s.w('Tape "' + mot + '" pour continuer : '); s.inp1(mot.toUpperCase());
      s.wl('Merci, on continue !');
      return {
        titre: 'Boucle « tant que l\'utilisateur ne tape pas ' + mot + ' »', interp: 'Boucle while qui redemande tant que la réponse n\'est pas « ' + mot + ' »',
        code: code, sim: s,
        expl: '<p>La variable <code>reponse</code> est créée <strong>avant</strong> la boucle (vide), pour que la condition <code>reponse != "' + esc(mot) + '"</code> puisse être testée la première fois. ' +
          '<code>ToLower()</code> accepte aussi « ' + esc(mot.toUpperCase()) + ' ».</p>',
        variantes: [{ titre: 'Avec do…while', code: D(R`
          string reponse;
          do
          {
              Console.Write("Tape \"${csq(mot)}\" pour continuer : ");
              reponse = (Console.ReadLine() ?? "").Trim().ToLower();
          } while (reponse != "${csq(mot)}");
          Console.WriteLine("Merci, on continue !");
        `) }],
        liens: lk(['boucles-while-syntaxe', 'boucles-while-do-while', 'string-methodes-majuscules'])
      };
    }
  });

  add({
    id: 'rejouer', fam: 'Boucles', kw: { rejouer: 8, ouinon: 3, dowhile: 2, boucle: 1 }, must: ['rejouer ouinon'],
    no: { mystere: 7, shifumi: 7, pendu: 7, calculatrice: 6, quiz: 6, euromillions: 6, combat: 6, menu: 4, mdp: 4, touche: 8 },
    gen: function (p) {
      var code = D(R`
        // Modèle « Rejouer ? (o/n) » : tout le jeu est dans le do…while
        string reponse;
        do
        {
            // ----- La partie (remplace par ton jeu) -----
            int de = Random.Shared.Next(1, 7); // dé de 1 à 6
            Console.WriteLine($"Tu as lancé le dé : {de}");

            // ----- Rejouer ? -----
            Console.Write("Veux-tu rejouer ? (o/n) : ");
            reponse = (Console.ReadLine() ?? "").Trim().ToLower();
        } while (reponse == "o" || reponse == "oui");

        Console.WriteLine("Au revoir !");
      `);
      var s = new Sim();
      s.wl('Tu as lancé le dé : ' + s.rnd(1, 7)); s.w('Veux-tu rejouer ? (o/n) : '); s.inp1('o');
      s.wl('Tu as lancé le dé : ' + s.rnd(1, 7)); s.w('Veux-tu rejouer ? (o/n) : '); s.inp1('n');
      s.wl('Au revoir !');
      return {
        titre: 'Boucle « Rejouer ? (o/n) »', interp: 'Boucle do…while qui recommence tant que le joueur répond o (oui)',
        code: code, sim: s,
        expl: '<p>Le <code>do…while</code> joue la partie <strong>au moins une fois</strong>, puis pose la question. On recommence tant que la réponse est <code>o</code> ou <code>oui</code>. ' +
          'Remplace le lancer de dé par ton propre jeu. ⚠ Les variables de la partie (score…) doivent être remises à zéro <strong>dans</strong> la boucle.</p>',
        variantes: [{ titre: 'Avec GetYesNoFromUser (bibliothèque)', code: prog(R`
          bool rejouer;
          do
          {
              int de = Random.Shared.Next(1, 7);
              Console.WriteLine($"Tu as lancé le dé : {de}");
              rejouer = GetYesNoFromUser("Veux-tu rejouer ? (o/n)");
          } while (rejouer);
          Console.WriteLine("Au revoir !");
        `, ['GetYesNoFromUser']) }],
        liens: lk(['boucles-while-rejouer', 'algos-classiques-rejouer', 'lib-jeux-rejouer', 'GetYesNoFromUser'])
      };
    }
  });

  add({
    id: 'compteur', fam: 'Boucles', kw: { compter: 5, combien: 2, pair: 3, division: 3, nombre: 1, boucle: 1 }, must: ['compter occurrence'],
    no: { tableau: 6, liste: 5, voyelle: 7, lettre: 5, mot: 5, phrase: 5, texte: 4, rebours: 6, demander: 2, essai: 4, mystere: 6 },
    bonus: function (p) { return p.has('pair', 'division') ? 3 : -2; },
    gen: function (p) {
      var a = Math.round(pick(p.min, 1)), b = Math.round(pick(p.max, 100));
      var dm = /\b(?:multiples? de|divisibles? par) (\d+)/.exec(p.s);
      var k = dm ? +dm[1] : 2, impair = /\bimpair/.test(p.s) && !dm;
      var cond = dm ? 'i % ' + k + ' == 0' : impair ? 'i % 2 != 0' : 'i % 2 == 0';
      var quoi = dm ? 'multiples de ' + k : impair ? 'nombres impairs' : 'nombres pairs';
      var code = D(R`
        // Compte les ${quoi} entre ${a} et ${b}
        int compteur = 0;
        for (int i = ${a}; i <= ${b}; i++)
        {
            if (${cond})
            {
                compteur++; // on a trouvé un nombre de plus
            }
        }
        Console.WriteLine($"Il y a {compteur} ${quoi} entre ${a} et ${b}.");
      `);
      var c = 0;
      for (var i = a; i <= b; i++) if (dm ? i % k === 0 : impair ? i % 2 !== 0 : i % 2 === 0) c++;
      var s = new Sim(); s.wl('Il y a ' + c + ' ' + quoi + ' entre ' + a + ' et ' + b + '.');
      return {
        titre: 'Compteur : compter les ' + quoi, interp: 'Compter les ' + quoi + ' de ' + a + ' à ' + b + ' (algorithme du compteur)',
        code: code, sim: s,
        expl: '<p>Algorithme du <strong>compteur</strong> : une variable à 0 <em>avant</em> la boucle, <code>compteur++</code> chaque fois que la condition est vraie, et on affiche <em>après</em> la boucle. ' +
          '<code>%</code> donne le reste de la division : <code>i % ' + k + ' == 0</code> veut dire « divisible par ' + k + ' ».</p>',
        variantes: [],
        liens: lk(['algos-classiques-compteur', 'operateurs-modulo'])
      };
    }
  });

  add({
    id: 'somme-1-n', fam: 'Boucles', kw: { somme: 6, boucle: 2, nombre: 1, 'for': 2, accumul: 2 }, must: ['somme'],
    no: { tableau: 7, liste: 6, demander: 4, moyenne: 3, notes: 3, note: 3, hasard: 5, chiffre: 2, fonction: 3, sentinelle: 5 },
    bonus: function (p) { return p.min != null || p.max != null || p.nums.length ? 3 : 0; },
    gen: function (p) {
      var a = Math.round(pick(p.min, 1)), b = Math.round(pick(p.max, p.nums.length === 1 ? p.nums[0] : null, 100));
      var code = D(R`
        // Somme des nombres de ${a} à ${b} (algorithme de l'accumulateur)
        int somme = 0;
        for (int i = ${a}; i <= ${b}; i++)
        {
            somme += i; // on ajoute i à la somme (= somme = somme + i)
        }
        Console.WriteLine($"La somme des nombres de ${a} à ${b} vaut {somme}");
      `);
      var t = 0; for (var i = a; i <= b; i++) t += i;
      var s = new Sim(); s.wl('La somme des nombres de ' + a + ' à ' + b + ' vaut ' + t);
      return {
        titre: 'Somme des nombres de ' + a + ' à ' + b, interp: 'Additionner tous les nombres de ' + a + ' à ' + b + ' avec une boucle',
        code: code, sim: s,
        expl: '<p>L\'<strong>accumulateur</strong> <code>somme</code> commence à 0 <em>avant</em> la boucle ; à chaque tour on lui ajoute <code>i</code> avec <code>+=</code>.</p>',
        variantes: [{ titre: 'Somme des nombres tapés par l\'utilisateur (0 pour finir)', code: genSentinelle().code }],
        liens: lk(['algos-classiques-accumulateur', 'operateurs-affectation-composee'])
      };
    }
  });

  function genSentinelle() {
    var code = D(R`
      // Demande des nombres jusqu'à ce que l'utilisateur tape 0, puis affiche la somme et la moyenne
      int somme = 0;
      int compteur = 0;
      int nombre;
      do
      {
          Console.Write("Entre un nombre (0 pour terminer) : ");
          while (!int.TryParse(Console.ReadLine(), out nombre))
          {
              Console.Write("Ce n'est pas un nombre entier, recommence : ");
          }
          if (nombre != 0)
          {
              somme += nombre;
              compteur++;
          }
      } while (nombre != 0);

      Console.WriteLine($"Tu as entré {compteur} nombre(s). Somme : {somme}");
      if (compteur > 0)
      {
          double moyenne = (double)somme / compteur; // (double) : sinon division entière !
          Console.WriteLine($"Moyenne : {moyenne:F2}");
      }
    `);
    var s = new Sim(), vals = ['12', '7', 'abc', '5', '0'], sum = 0, c = 0;
    s.w('Entre un nombre (0 pour terminer) : ');
    vals.forEach(function (v, i) {
      s.inp1(v);
      if (!isInt(v)) { s.w("Ce n'est pas un nombre entier, recommence : "); return; }
      var n = parseInt(v, 10);
      if (n !== 0) { sum += n; c++; s.w('Entre un nombre (0 pour terminer) : '); }
    });
    s.wl('Tu as entré ' + c + ' nombre(s). Somme : ' + sum);
    s.wl('Moyenne : ' + ff(sum / c, 'F2'));
    return { code: code, sim: s };
  }
  add({
    id: 'sentinelle', fam: 'Boucles', kw: { demander: 3, somme: 2, moyenne: 2, sentinelle: 6, sortir: 2, tantque: 2 }, must: ['demander'],
    no: { tableau: 4, liste: 3, mystere: 6, mdp: 5 },
    bonus: function (p) { return /\bjusqu a ce qu\w* (?:\w+ ){0,3}(?:tape|entre|ecrit|saisit)\w* 0\b|\bpas 0\b|\b(?:tape|entre|ecrit|saisit)\w* 0\b|\b0 pour (?:arreter|terminer|finir|quitter)\b|\btant qu?\w* (?:pas|n est pas) 0|\bdiff\w* de 0\b|\bplusieurs nombres\b|\bautant de nombres\b/.test(p.s0) ? 7 : -10; },
    gen: function (p) {
      var g = genSentinelle();
      return {
        titre: 'Saisir des nombres jusqu\'à 0 (somme et moyenne)', interp: 'Demander des nombres jusqu\'à ce que l\'utilisateur tape 0, puis afficher la somme et la moyenne',
        code: g.code, sim: g.sim,
        expl: '<p>Le 0 sert de <strong>valeur sentinelle</strong> : il signale la fin. On additionne (<code>somme += nombre</code>) et on compte (<code>compteur++</code>) seulement les nombres différents de 0. ' +
          'La moyenne utilise <code>(double)</code> pour éviter la division entière, et on ne la calcule que si <code>compteur &gt; 0</code> (pas de division par zéro).</p>',
        variantes: [{ titre: 'Garder les nombres dans une List', code: D(R`
          List<int> nombres = new List<int>();
          int nombre;
          do
          {
              Console.Write("Entre un nombre (0 pour terminer) : ");
              while (!int.TryParse(Console.ReadLine(), out nombre))
              {
                  Console.Write("Ce n'est pas un nombre entier, recommence : ");
              }
              if (nombre != 0)
              {
                  nombres.Add(nombre);
              }
          } while (nombre != 0);

          Console.WriteLine($"Tu as entré {nombres.Count} nombre(s) : {string.Join(", ", nombres)}");
        `) }],
        liens: lk(['algos-classiques-accumulateur', 'boucles-while-do-while', 'boucles-while-tryparse'])
      };
    }
  });

  add({
    id: 'table-multiplication', fam: 'Boucles', kw: { tablemulti: 10, boucle: 1 }, must: ['tablemulti'],
    gen: function (p) {
      var all = /\b(?:toutes les tables|tables de 1 a|les tables|tables? (?:de )?1 a 10|tableau de multiplication|grille)\b/.test(p.s0) || (p.min != null && p.max != null && !p.tableN);
      var n = Math.round(pick(p.tableN, p.nums.filter(function (x) { return x !== 10; })[0], p.nums[0], 7));
      var ask = p.has('demander');
      if (all) {
        var code = D(R`
          // Toutes les tables de multiplication de 1 à 10 (boucles imbriquées)
          for (int ligne = 1; ligne <= 10; ligne++)
          {
              for (int colonne = 1; colonne <= 10; colonne++)
              {
                  Console.Write($"{ligne * colonne,4}"); // ,4 = aligné sur 4 caractères
              }
              Console.WriteLine(); // fin de la ligne
          }
        `);
        var s = new Sim();
        for (var l = 1; l <= 10; l++) { var row = ''; for (var c = 1; c <= 10; c++) row += ('    ' + l * c).slice(-4); s.wl(row); }
        return {
          titre: 'Toutes les tables de multiplication', interp: 'Grille des tables de multiplication de 1 à 10 (deux boucles imbriquées)',
          code: code, sim: s,
          expl: '<p>La boucle <code>ligne</code> contient la boucle <code>colonne</code> : pour <em>chaque</em> ligne, on parcourt <em>toutes</em> les colonnes. <code>{x,4}</code> aligne les nombres à droite sur 4 caractères.</p>',
          variantes: [], liens: lk(['boucles-avance-tables-multiplication', 'boucles-avance-imbriquees', 'console-colonnes'])
        };
      }
      var code2 = ask ? D(R`
        // Table de multiplication d'un nombre choisi par l'utilisateur
        int nombre;
        Console.Write("Quelle table veux-tu ? ");
        while (!int.TryParse(Console.ReadLine(), out nombre))
        {
            Console.Write("Entre un nombre entier : ");
        }

        for (int i = 1; i <= 10; i++)
        {
            Console.WriteLine($"{i} x {nombre} = {i * nombre}");
        }
      `) : D(R`
        // Table de multiplication de ${n}
        int nombre = ${n};
        for (int i = 1; i <= 10; i++)
        {
            Console.WriteLine($"{i} x {nombre} = {i * nombre}");
        }
      `);
      var s2 = new Sim();
      if (ask) { s2.w('Quelle table veux-tu ? '); s2.inp1(String(n)); }
      for (var i = 1; i <= 10; i++) s2.wl(i + ' x ' + n + ' = ' + i * n);
      return {
        titre: 'Table de multiplication' + (ask ? '' : ' de ' + n), interp: ask ? 'Table de multiplication d\'un nombre demandé à l\'utilisateur' : 'Table de multiplication de ' + n + ' (de 1 à 10)',
        code: code2, sim: s2,
        expl: '<p>Une boucle <code>for</code> de 1 à 10 ; à chaque tour on affiche le calcul avec l\'interpolation <code>$"{i} x {nombre} = {i * nombre}"</code> : le calcul se fait directement dans les accolades.</p>',
        variantes: [{ titre: ask ? 'Table fixe (sans saisie)' : 'Table demandée à l\'utilisateur', code: ask ? D(R`
          int nombre = ${n};
          for (int i = 1; i <= 10; i++)
          {
              Console.WriteLine($"{i} x {nombre} = {i * nombre}");
          }
        `) : D(R`
          int nombre;
          Console.Write("Quelle table veux-tu ? ");
          while (!int.TryParse(Console.ReadLine(), out nombre))
          {
              Console.Write("Entre un nombre entier : ");
          }
          for (int i = 1; i <= 10; i++)
          {
              Console.WriteLine($"{i} x {nombre} = {i * nombre}");
          }
        `) }, { titre: 'Toutes les tables (boucles imbriquées)', code: D(R`
          for (int ligne = 1; ligne <= 10; ligne++)
          {
              for (int colonne = 1; colonne <= 10; colonne++)
              {
                  Console.Write($"{ligne * colonne,4}");
              }
              Console.WriteLine();
          }
        `) }],
        liens: lk(['boucles-avance-tables-multiplication', 'strings-interpolation'])
      };
    }
  });

  function shapeDims(p, defW, defH) {
    var w = pick(p.dim1, p.countN, p.nums[0]), h = pick(p.dim2, p.nums[1]);
    var mw = /\blargeur (?:de )?(\d+)/.exec(p.s), mh = /\bhauteur (?:de )?(\d+)/.exec(p.s);
    if (mw) w = +mw[1]; if (mh) h = +mh[1];
    return [clampN(w, 1, 60, defW), clampN(h, 1, 40, defH)];
  }
  add({
    id: 'rectangle-etoiles', fam: 'Boucles', kw: { rectangle: 6, etoile: 5, carre: 4, imbrique: 2, grille: 1 }, must: ['etoile rectangle carre', 'etoile rectangle carre'],
    no: { aire: 8, puissance: 6, racine: 6, triangle: 6, tableau: 3 },
    bonus: function (p) { return p.has('etoile') || p.word(/\bdessin|\bdessiner|\bboucle/) ? 3 : (p.dim1 && p.dim2 ? 1 : -4); },
    gen: function (p) {
      var sq = p.has('carre') && !p.has('rectangle');
      var d = shapeDims(p, sq ? 5 : 10, sq ? 5 : 4);
      if (sq) d[1] = p.dim2 || d[0];
      var vide = /\bvide|creux|contour|bords?\b/.test(p.s);
      var nom = sq ? 'Carré' : 'Rectangle';
      var code = vide ? D(R`
        // ${nom} vide (seulement les bords) de ${d[0]} x ${d[1]} étoiles
        int largeur = ${d[0]};
        int hauteur = ${d[1]};
        for (int ligne = 0; ligne < hauteur; ligne++)
        {
            for (int colonne = 0; colonne < largeur; colonne++)
            {
                // étoile sur le bord, espace à l'intérieur
                if (ligne == 0 || ligne == hauteur - 1 || colonne == 0 || colonne == largeur - 1)
                {
                    Console.Write("*");
                }
                else
                {
                    Console.Write(" ");
                }
            }
            Console.WriteLine();
        }
      `) : D(R`
        // ${nom} de ${d[0]} étoiles de large sur ${d[1]} de haut
        int largeur = ${d[0]};
        int hauteur = ${d[1]};
        for (int ligne = 0; ligne < hauteur; ligne++)       // chaque ligne…
        {
            for (int colonne = 0; colonne < largeur; colonne++) // …contient "largeur" étoiles
            {
                Console.Write("*");
            }
            Console.WriteLine(); // passe à la ligne suivante
        }
      `);
      var s = new Sim();
      for (var l = 0; l < d[1]; l++) {
        var row = '';
        for (var c = 0; c < d[0]; c++) row += !vide || l === 0 || l === d[1] - 1 || c === 0 || c === d[0] - 1 ? '*' : ' ';
        s.wl(row);
      }
      return {
        titre: nom + ' d\'étoiles ' + d[0] + ' x ' + d[1] + (vide ? ' (vide)' : ''), interp: nom + ' d\'étoiles de ' + d[0] + ' de large sur ' + d[1] + ' de haut' + (vide ? ', seulement les bords' : ''),
        code: code, sim: s,
        expl: '<p>Deux boucles <strong>imbriquées</strong> : la boucle extérieure fait les <em>lignes</em>, la boucle intérieure écrit les étoiles d\'une ligne avec <code>Console.Write</code> (sans retour). ' +
          'Le <code>Console.WriteLine()</code> après la boucle intérieure passe à la ligne suivante.</p>',
        variantes: [{ titre: 'Version courte avec new string', code: D(R`
          int largeur = ${d[0]};
          int hauteur = ${d[1]};
          for (int ligne = 0; ligne < hauteur; ligne++)
          {
              Console.WriteLine(new string('*', largeur)); // répète '*' largeur fois
          }
        `) }],
        liens: lk(['boucles-avance-rectangle', 'boucles-avance-imbriquees', 'string-methodes-new-string'])
      };
    }
  });

  add({
    id: 'triangle-etoiles', fam: 'Boucles', kw: { triangle: 7, etoile: 4, imbrique: 1 }, must: ['triangle'],
    no: { aire: 8 },
    gen: function (p) {
      var n = clampN(pick(p.countN, p.dim2, p.nums[0]), 1, 30, 5);
      var pyr = /\bpyramide|centre|sapin|isocele\b/.test(p.s), inv = p.reverse || /\binverse|a l envers|tete en bas\b/.test(p.s);
      var code, s = new Sim(), l, k;
      if (pyr && inv) {
        code = D(R`
          // Pyramide à l'envers de ${n} lignes : on compte à rebours
          int hauteur = ${n};
          for (int ligne = hauteur; ligne >= 1; ligne--)
          {
              Console.Write(new string(' ', hauteur - ligne));
              Console.WriteLine(new string('*', 2 * ligne - 1));
          }
        `);
        for (l = n; l >= 1; l--) s.wl(new Array(n - l + 1).join(' ') + new Array(2 * l).join('*'));
      } else if (pyr) {
        code = D(R`
          // Pyramide centrée de ${n} lignes
          int hauteur = ${n};
          for (int ligne = 1; ligne <= hauteur; ligne++)
          {
              // d'abord des espaces pour centrer, puis 2 x ligne - 1 étoiles
              Console.Write(new string(' ', hauteur - ligne));
              Console.WriteLine(new string('*', 2 * ligne - 1));
          }
        `);
        for (l = 1; l <= n; l++) s.wl(new Array(n - l + 1).join(' ') + new Array(2 * l).join('*'));
      } else if (inv) {
        code = D(R`
          // Triangle inversé de ${n} lignes
          int hauteur = ${n};
          for (int ligne = hauteur; ligne >= 1; ligne--)
          {
              for (int i = 0; i < ligne; i++)
              {
                  Console.Write("*");
              }
              Console.WriteLine();
          }
        `);
        for (l = n; l >= 1; l--) s.wl(new Array(l + 1).join('*'));
      } else {
        code = D(R`
          // Triangle d'étoiles de ${n} lignes
          int hauteur = ${n};
          for (int ligne = 1; ligne <= hauteur; ligne++)
          {
              // la ligne numéro "ligne" contient "ligne" étoiles
              for (int i = 0; i < ligne; i++)
              {
                  Console.Write("*");
              }
              Console.WriteLine();
          }
        `);
        for (l = 1; l <= n; l++) s.wl(new Array(l + 1).join('*'));
      }
      k = pyr && inv ? 'Pyramide inversée' : pyr ? 'Pyramide' : inv ? 'Triangle inversé' : 'Triangle';
      return {
        titre: k + ' d\'étoiles (' + n + ' lignes)', interp: k + ' d\'étoiles de ' + n + ' lignes',
        code: code, sim: s,
        expl: '<p>La boucle extérieure compte les lignes ; le nombre d\'étoiles <strong>dépend du numéro de ligne</strong> (la boucle intérieure va jusqu\'à <code>ligne</code>). Change <code>hauteur</code> pour un triangle plus grand.</p>',
        variantes: [{ titre: pyr ? 'Triangle simple' : 'Pyramide centrée', code: pyr ? D(R`
          int hauteur = ${n};
          for (int ligne = 1; ligne <= hauteur; ligne++)
          {
              Console.WriteLine(new string('*', ligne));
          }
        `) : D(R`
          int hauteur = ${n};
          for (int ligne = 1; ligne <= hauteur; ligne++)
          {
              Console.Write(new string(' ', hauteur - ligne));
              Console.WriteLine(new string('*', 2 * ligne - 1));
          }
        `) }, { titre: inv ? 'Triangle à l\'endroit' : 'Triangle inversé', code: inv ? D(R`
          int hauteur = ${n};
          for (int ligne = 1; ligne <= hauteur; ligne++)
          {
              Console.WriteLine(new string('*', ligne));
          }
        `) : D(R`
          int hauteur = ${n};
          for (int ligne = hauteur; ligne >= 1; ligne--)
          {
              Console.WriteLine(new string('*', ligne));
          }
        `) }],
        liens: lk(['boucles-avance-triangle', 'boucles-avance-imbriquees', 'string-methodes-new-string'])
      };
    }
  });

  add({
    id: 'boucles-imbriquees', fam: 'Boucles', kw: { imbrique: 8, boucle: 2 }, must: ['imbrique'],
    no: { etoile: 5, tablemulti: 6, rectangle: 5, triangle: 5, tableau: 2 },
    gen: function (p) {
      var d = [clampN(pick(p.dim1, p.nums[0]), 1, 10, 3), clampN(pick(p.dim2, p.nums[1]), 1, 10, 4)];
      var code = D(R`
        // Boucles imbriquées : pour CHAQUE ligne, on fait TOUTES les colonnes
        for (int ligne = 1; ligne <= ${d[0]}; ligne++)
        {
            for (int colonne = 1; colonne <= ${d[1]}; colonne++)
            {
                Console.Write($"({ligne},{colonne}) ");
            }
            Console.WriteLine(); // fin de la ligne
        }
      `);
      var s = new Sim();
      for (var l = 1; l <= d[0]; l++) { var r = ''; for (var c = 1; c <= d[1]; c++) r += '(' + l + ',' + c + ') '; s.wl(r); }
      return {
        titre: 'Boucles imbriquées (' + d[0] + ' x ' + d[1] + ')', interp: 'Deux boucles for imbriquées : ' + d[0] + ' lignes × ' + d[1] + ' colonnes',
        code: code, sim: s,
        expl: '<p>La boucle intérieure (<code>colonne</code>) fait <strong>tous ses tours</strong> à chaque tour de la boucle extérieure (<code>ligne</code>) : ' + d[0] + ' × ' + d[1] + ' = ' + d[0] * d[1] + ' passages au total. ' +
          'Utilise des noms différents pour les compteurs (<code>ligne</code>/<code>colonne</code> ou <code>i</code>/<code>j</code>).</p>',
        variantes: [], liens: lk(['boucles-avance-imbriquees', 'tableaux-2d-parcourir'])
      };
    }
  });

  add({
    id: 'foreach', fam: 'Boucles', kw: { foreach: 9, parcourir: 3 }, must: ['foreach parcourir'],
    no: { voyelle: 4 },
    bonus: function (p) { return p.has('foreach') ? 2 : (p.has('tableau', 'liste') ? 0 : -6); },
    gen: function (p) {
      var str = p.has('lettre', 'texte', 'mot', 'phrase', 'caractere') && !p.has('tableau', 'liste');
      var lst = p.has('liste');
      var code, s = new Sim();
      if (str) {
        code = D(R`
          // foreach sur un string : on parcourt chaque lettre (char)
          string mot = "Bonjour";
          foreach (char lettre in mot)
          {
              Console.WriteLine(lettre);
          }
        `);
        'Bonjour'.split('').forEach(function (c) { s.wl(c); });
      } else {
        code = lst ? D(R`
          // foreach sur une List : "pour chaque prénom de la liste"
          List<string> prenoms = new List<string> { "Alice", "Bruno", "Chloé" };
          foreach (string prenom in prenoms)
          {
              Console.WriteLine($"Bonjour {prenom} !");
          }
        `) : D(R`
          // foreach : "pour chaque prénom du tableau"
          string[] prenoms = { "Alice", "Bruno", "Chloé" };
          foreach (string prenom in prenoms)
          {
              Console.WriteLine($"Bonjour {prenom} !");
          }
        `);
        ['Alice', 'Bruno', 'Chloé'].forEach(function (n) { s.wl('Bonjour ' + n + ' !'); });
      }
      return {
        titre: 'Boucle foreach' + (str ? ' sur un texte' : lst ? ' sur une List' : ' sur un tableau'), interp: 'Parcourir chaque élément avec foreach' + (str ? ' (chaque lettre d\'un mot)' : ''),
        code: code, sim: s,
        expl: '<p><code>foreach (type element in collection)</code> donne les éléments un par un, sans index. Limites : on ne peut pas <strong>modifier</strong> la collection ni connaître la position (utilise alors un <code>for</code>).</p>',
        variantes: [{ titre: 'Même chose avec for (avec l\'index)', code: str ? D(R`
          string mot = "Bonjour";
          for (int i = 0; i < mot.Length; i++)
          {
              Console.WriteLine($"Lettre {i} : {mot[i]}");
          }
        `) : lst ? D(R`
          List<string> prenoms = new List<string> { "Alice", "Bruno", "Chloé" };
          for (int i = 0; i < prenoms.Count; i++)
          {
              Console.WriteLine($"{i + 1}. {prenoms[i]}");
          }
        `) : D(R`
          string[] prenoms = { "Alice", "Bruno", "Chloé" };
          for (int i = 0; i < prenoms.Length; i++)
          {
              Console.WriteLine($"{i + 1}. {prenoms[i]}");
          }
        `) }],
        liens: lk(['boucles-avance-foreach', str ? 'boucles-avance-foreach-string' : lst ? 'boucles-avance-foreach-list' : 'boucles-avance-foreach-limites'])
      };
    }
  });

  add({
    id: 'break-continue', fam: 'Boucles', kw: { 'continue': 8, sortir: 3, boucle: 2 }, must: ['continue sortir'],
    no: { menu: 4, rejouer: 5, infinie: 4, programme: 2, demander: 3, mystere: 6, quitter: 2 },
    bonus: function (p) { return p.has('boucle', 'for', 'tantque') ? 2 : -4; },
    gen: function (p) {
      var isCont = p.has('continue');
      var code = isCont ? D(R`
        // continue : saute la fin du tour et passe directement au suivant
        for (int i = 1; i <= 10; i++)
        {
            if (i % 3 == 0)
            {
                continue; // on saute les multiples de 3
            }
            Console.Write($"{i} ");
        }
        Console.WriteLine();
      `) : D(R`
        // break : sort de la boucle tout de suite
        int[] nombres = { 4, 8, 15, 16, 23, 42 };
        int cherche = 15;
        for (int i = 0; i < nombres.Length; i++)
        {
            if (nombres[i] == cherche)
            {
                Console.WriteLine($"{cherche} trouvé à la position {i}");
                break; // inutile de continuer à chercher
            }
        }
      `);
      var s = new Sim();
      if (isCont) { var r = ''; for (var i = 1; i <= 10; i++) if (i % 3) r += i + ' '; s.wl(r); } else s.wl('15 trouvé à la position 2');
      return {
        titre: isCont ? 'continue : passer au tour suivant' : 'break : sortir d\'une boucle', interp: isCont ? 'Boucle qui saute certains tours avec continue' : 'Boucle qui s\'arrête dès qu\'on a trouvé avec break',
        code: code, sim: s,
        expl: isCont ? '<p><code>continue</code> abandonne le tour en cours et passe au suivant (le <code>i++</code> du <code>for</code> est quand même fait).</p>'
          : '<p><code>break</code> sort immédiatement de la boucle la plus proche. Dans des boucles imbriquées, il ne sort que de la boucle intérieure.</p>',
        variantes: [],
        liens: lk(['boucles-avance-break', 'boucles-avance-continue'])
      };
    }
  });

  add({
    id: 'fizzbuzz', fam: 'Boucles', kw: { fizzbuzz: 10 }, must: ['fizzbuzz'],
    gen: function (p) {
      var n = clampN(pick(p.max, p.nums[0]), 1, 100, 15);
      var code = D(R`
        // FizzBuzz : multiples de 3 → Fizz, de 5 → Buzz, des deux → FizzBuzz
        for (int i = 1; i <= ${n}; i++)
        {
            if (i % 3 == 0 && i % 5 == 0)   // à tester EN PREMIER
            {
                Console.WriteLine("FizzBuzz");
            }
            else if (i % 3 == 0)
            {
                Console.WriteLine("Fizz");
            }
            else if (i % 5 == 0)
            {
                Console.WriteLine("Buzz");
            }
            else
            {
                Console.WriteLine(i);
            }
        }
      `);
      var s = new Sim();
      for (var i = 1; i <= n; i++) s.wl(i % 15 === 0 ? 'FizzBuzz' : i % 3 === 0 ? 'Fizz' : i % 5 === 0 ? 'Buzz' : String(i));
      return {
        titre: 'FizzBuzz de 1 à ' + n, interp: 'FizzBuzz de 1 à ' + n,
        code: code, sim: s,
        expl: '<p>Le cas « multiple de 3 ET de 5 » doit être testé <strong>en premier</strong> : sinon le <code>else if (i % 3 == 0)</code> le prendrait avant.</p>',
        variantes: [], liens: lk(['operateurs-modulo', 'conditions-else-if'])
      };
    }
  });

  add({
    id: 'boucle-pairs', fam: 'Boucles', kw: { pair: 5, afficher: 2, boucle: 3, 'for': 2, nombre: 1 }, must: ['pair', 'afficher boucle for'],
    no: { tableau: 6, liste: 5, compter: 4, demander: 5, hasard: 4, verifier: 3, fonction: 3 },
    bonus: function (p) { return (p.min != null || p.max != null ? 3 : 0) + (/\best (?:il |elle )?pair|\bsi (?:un|le) nombre/.test(p.s) ? -6 : 0); },
    gen: function (p) {
      var impair = /\bimpair/.test(p.s);
      var a = Math.round(pick(p.min, impair ? 1 : 2)), b = Math.round(pick(p.max, 20));
      var quoi = impair ? 'impairs' : 'pairs';
      var code = D(R`
        // Affiche les nombres ${quoi} de ${a} à ${b}
        for (int i = ${a}; i <= ${b}; i++)
        {
            if (i % 2 ${impair ? '!=' : '=='} 0) // reste de la division par 2
            {
                Console.Write($"{i} ");
            }
        }
        Console.WriteLine();
      `);
      var r = ''; for (var i = a; i <= b; i++) if (impair ? i % 2 !== 0 : i % 2 === 0) r += i + ' ';
      var s = new Sim(); s.wl(r);
      var start = impair ? (a % 2 !== 0 ? a : a + 1) : (a % 2 === 0 ? a : a + 1);
      return {
        titre: 'Afficher les nombres ' + quoi, interp: 'Afficher les nombres ' + quoi + ' de ' + a + ' à ' + b,
        code: code, sim: s,
        expl: '<p><code>i % 2</code> est le reste de la division par 2 : 0 pour un nombre pair, 1 pour un impair. On n\'affiche que ceux qui passent le test.</p>',
        variantes: [{ titre: 'Plus rapide : avancer de 2 en 2', code: D(R`
          for (int i = ${start}; i <= ${b}; i += 2)
          {
              Console.Write($"{i} ");
          }
          Console.WriteLine();
        `) }],
        liens: lk(['operateurs-modulo', 'boucles-for-pas'])
      };
    }
  });


  /* ---------------------------------------------------------
     5.2 Saisies et conversions
     --------------------------------------------------------- */
  var ERR_INT = "Ce n'est pas un nombre entier, recommence : ";
  var ERR_DBL = 'Nombre invalide (ex : 12,5), recommence : ';
  // variable concernée par la demande : nom, type, question
  function subj(p, defType, defName) {
    var info = p.subject ? NOMS[p.subject] : null;
    var type = p.typeChar && !p.typeTxt ? 'char' : p.typeBool ? 'bool' : (p.type || (info ? info[1] : null) || (p.typeTxt ? 'string' : null) || defType);
    if (info && info[1] === 'string' && type !== 'string' && !p.type) type = 'string';
    var name = p.varName || (info && (info[1] === type || (info[1] === 'int' && type === 'double') || (info[1] === 'double' && type === 'int')) ? info[0] : null) ||
      defName || (type === 'string' ? 'texte' : type === 'char' ? 'lettre' : type === 'bool' ? 'reponse' : 'nombre');
    var q = info && info[0] === name ? info[2] : (type === 'double' ? 'Entre un nombre à virgule : ' : type === 'string' ? 'Entre un texte : ' : type === 'char' ? 'Entre une lettre : ' : 'Entre un nombre entier : ');
    if (p.messages.length && /\b(?:demand|question|qmsg)/.test(p.s)) q = p.messages[0].replace(/\s*$/, ' ');
    return { name: name, type: type, q: q, info: info, key: p.subject };
  }
  // C# : lire un int / double avec TryParse en boucle (bornes facultatives)
  function readCode(v, type, q, min, max, decl) {
    var T = type === 'double' ? 'double' : 'int';
    var cond = (min != null ? ' || ' + v + ' < ' + lit(min, T) : '') + (max != null ? ' || ' + v + ' > ' + lit(max, T) : '');
    var err = min != null && max != null ? 'Erreur : entre un nombre entre ' + fv(min, T) + ' et ' + fv(max, T) + ' : ' :
      min != null ? 'Erreur : le nombre doit être au moins ' + fv(min, T) + ' : ' : max != null ? 'Erreur : le nombre doit être au plus ' + fv(max, T) + ' : ' : (T === 'double' ? ERR_DBL : ERR_INT);
    var code = (decl === false ? '' : T + ' ' + v + ';\n') +
      'Console.Write("' + csq(q) + '");\n' +
      'while (!' + T + '.TryParse(Console.ReadLine(), out ' + v + ')' + cond + ')\n{\n    Console.Write("' + csq(err) + '");\n}';
    return { code: code, err: err, ok: function (x) { return (min == null || x >= min) && (max == null || x <= max); } };
  }
  function exampleInputs(type, key, min, max) {
    var good = type === 'double' ? ({ note: '4,5', prix: '19,90', taille: '1,75', poids: '62,5', temperature: '21,5' }[key] || (min != null ? fd(Math.min(max != null ? max : min + 5, min + 2.5)) : '12,5'))
      : String({ age: 16, annee: 2024, score: 42, quantite: 3, heure: 14, mois: 5, jour: 3 }[key] || (min != null && max != null ? Math.round((min + max) / 2) : min != null ? min + 3 : max != null ? max - 3 : 42));
    var bad = min != null && max != null ? String(type === 'double' ? fd(max + 1) : max + 5) : (key === 'age' ? 'seize' : type === 'double' ? 'abc' : 'abc');
    if (min != null && max == null) bad = type === 'double' ? fd(min - 1) : String(min - 1);
    if (max != null && min == null) bad = type === 'double' ? fd(max + 1) : String(max + 1);
    return [bad, good];
  }
  function afterRead(v, type, key) {
    if (key === 'age' && v === 'age') return ['Console.WriteLine($"Tu as {age} ans.");', function (x) { return 'Tu as ' + x + ' ans.'; }];
    if (type === 'double' && /prix|montant|salaire|budget/.test(v)) return ['Console.WriteLine($"Montant saisi : {' + v + ':F2} CHF");', function (x) { return 'Montant saisi : ' + ff(x, 'F2') + ' CHF'; }];
    return ['Console.WriteLine($"Tu as entré {' + v + '}.");', function (x) { return 'Tu as entré ' + fv(x, type) + '.'; }];
  }
  function genReadNumber(p, forceType) {
    var sj = subj(p, forceType || 'int');
    var type = forceType || (sj.type === 'double' ? 'double' : 'int');
    var min = p.min, max = p.max;
    if (min == null && max == null && p.cmpOp) {
      if (p.cmpOp === '>=' ) min = p.cmpVal; else if (p.cmpOp === '>') min = type === 'int' ? p.cmpVal + 1 : p.cmpVal;
      else if (p.cmpOp === '<=') max = p.cmpVal; else if (p.cmpOp === '<') max = type === 'int' ? p.cmpVal - 1 : p.cmpVal;
    }
    if (min == null && max == null && /\bpositif|\bpas negatif|\bnegatif\b|\bsuperieur a 0\b/.test(p.s)) min = /strictement|superieur a 0/.test(p.s) ? 1 : 0;
    if (sj.key === 'age' && min == null && max == null) { min = 0; max = 120; }
    if (sj.key === 'note' && min == null && max == null && type === 'double') { min = 1; max = 6; }
    if (type === 'int') { if (min != null) min = Math.round(min); if (max != null) max = Math.round(max); }
    var q = sj.q;
    if (!sj.info || sj.info[0] !== sj.name) q = min != null && max != null ? 'Entre un nombre entre ' + fv(min, type) + ' et ' + fv(max, type) + ' : ' : (type === 'double' ? 'Entre un nombre à virgule : ' : 'Entre un nombre entier : ');
    if (sj.key === 'note' && min === 1 && max === 6) q = 'Entre ta note (1 à 6) : ';
    var rc = readCode(sj.name, type, q, min, max);
    var ar = afterRead(sj.name, type, sj.key);
    var what = type === 'double' ? 'un nombre à virgule (double)' : 'un nombre entier (int)';
    var bornes = min != null && max != null ? ' entre ' + fv(min, type) + ' et ' + fv(max, type) : min != null ? ' d\'au moins ' + fv(min, type) : max != null ? ' d\'au plus ' + fv(max, type) : '';
    var code = '// Demande ' + what + bornes + ' : on redemande tant que la saisie est invalide\n' + rc.code + '\n' + ar[0];
    var s = new Sim();
    var x = simRead(s, q, rc.err, exampleInputs(type, sj.key, min, max), type, rc.ok);
    s.wl(ar[1](x));
    var fn = type === 'double' ? (min != null && max != null ? 'GetDoubleBetweenFromUser' : 'GetDoubleFromUser') : (min != null && max != null ? 'GetIntBetweenFromUser' : min === 0 && max == null ? 'GetPositiveIntFromUser' : 'GetIntFromUser');
    var call = fn + '("' + csq(q.trim()) + '"' + (/Between/.test(fn) ? ', ' + lit(min, type) + ', ' + lit(max, type) : '') + ')';
    var vars = [{ titre: 'Avec la fonction ' + fn + ' (bibliothèque)', code: prog(type + ' ' + sj.name + ' = ' + call + ';\n' + ar[0], [fn]) }];
    if (type === 'double') vars.push({ titre: 'Accepter le point ET la virgule (3.5 ou 3,5)', code: prog('double ' + sj.name + ' = GetDoubleFromUser("' + csq(q.trim()) + '");\n' + ar[0], ['GetDoubleFromUser']) });
    else vars.push({ titre: 'Version courte : 0 si la saisie est invalide', code: D(R`
      // Version courte : TryParse dans un ternaire (0 si ce n'est pas un nombre)
      Console.Write("${csq(q)}");
      string saisie = Console.ReadLine() ?? "0";
      int ${sj.name} = int.TryParse(saisie, out int valeur) ? valeur : 0; // 0 si la saisie est invalide
      ${ar[0]}
    `) });
    return {
      titre: 'Demander ' + what + bornes, interp: 'Demander ' + (sj.key && sj.info && sj.name === sj.info[0] ? sj.name + ' (' + type + ')' : what) + bornes + ' avec TryParse en boucle',
      code: code, sim: s,
      expl: '<p><code>' + type + '.TryParse(texte, out ' + sj.name + ')</code> essaie de convertir la saisie : il renvoie <code>true</code> si ça marche (et remplit <code>' + sj.name + '</code>), <code>false</code> sinon. ' +
        'Avec le <code>!</code> devant, le <code>while</code> redemande <strong>tant que</strong> la conversion échoue' + (bornes ? ' <strong>ou</strong> (<code>||</code>) que le nombre est hors limites' : '') + '. Le programme ne plante jamais.</p>' +
        (type === 'double' ? '<p>En culture française (fr-CH), on tape <strong>12,5</strong> avec une virgule. La variante avec <code>GetDoubleFromUser</code> accepte aussi le point.</p>' : ''),
      variantes: vars,
      liens: lk(['boucles-while-tryparse', bornes ? 'conversions-tryparse-bornes' : 'conversions-tryparse-while', type === 'double' ? 'conversions-virgule-point' : null, fn])
    };
  }
  add({
    id: 'saisie-int', fam: 'Saisie', kw: { demander: 5, nombre: 2, entier: 3, age: 2, convertir: 4 }, must: ['demander'],
    no: { tableau: 6, liste: 5, texte: 3, lettre: 4, caractere: 4, ouinon: 4, mot: 4, phrase: 4, prenom: 4, virgule: 3, mystere: 6, pair: 4, si: 3, sinon: 4, switch: 5, menu: 4, somme: 3, moyenne: 3, max: 3, min: 3, tablemulti: 4, fonction: 6, variable: 6, rejouer: 4, mdp: 6, touche: 5, calcul: 2, puissance: 4, racine: 4, aire: 4, celsius: 4, tva: 4, imc: 5, factorielle: 4, premier: 5, carre: 3, division: 3 },
    bonus: function (p) { var sj = subj(p, 'int'); return (sj.type === 'int' ? 2 : -5) + (p.min != null && p.max != null ? -1 : 0) + (p.countN > 1 ? -4 : 0); },
    gen: function (p) { return genReadNumber(p, 'int'); }
  });
  add({
    id: 'saisie-int-bornes', fam: 'Saisie', kw: { demander: 5, nombre: 2, entier: 2, intervalle: 3 }, must: ['demander'],
    no: { tableau: 6, liste: 5, mystere: 7, hasard: 6, virgule: 3, texte: 4, si: 2, switch: 4, menu: 2, mdp: 6, somme: 3, moyenne: 3, fonction: 6 },
    bonus: function (p) { var sj = subj(p, 'int'); return (p.min != null && p.max != null ? 5 : p.cmpOp ? 3 : -20) + (sj.type === 'double' ? -6 : 0) + (p.countN > 1 ? -4 : 0); },
    gen: function (p) { return genReadNumber(p, 'int'); }
  });
  add({
    id: 'saisie-double', fam: 'Saisie', kw: { demander: 5, virgule: 5, nombre: 1, prix: 3, note: 3, taille: 3 }, must: ['demander convertir'],
    no: { tableau: 6, liste: 5, texte: 4, moyenne: 3, somme: 3, tva: 3, si: 2, notes: 2, rabais: 4, imc: 5, variable: 6, fonction: 6 },
    bonus: function (p) { return (subj(p, 'int').type === 'double' ? 3 : -8) + (p.countN > 1 ? -5 : 0) + (p.word(/\bnotes\b/) ? -3 : 0); },
    gen: function (p) { return genReadNumber(p, 'double'); }
  });

  add({
    id: 'saisie-texte', fam: 'Saisie', kw: { demander: 5, texte: 3, prenom: 4, mot: 2, phrase: 2 }, must: ['demander'],
    no: { tableau: 5, liste: 5, nombre: 3, entier: 4, voyelle: 6, inverser: 6, palindrome: 7, majuscule: 4, longueur: 5, compter: 5, mdp: 5, lettre: 2, remplacer: 5, split: 5, ouinon: 3, age: 3, contient: 3 },
    bonus: function (p) { return (/\bet (?:l |son |ton )?age\b|\bet (?:sa |ta )?(?:note|taille)\b/.test(p.s) ? -6 : 0) + (subj(p, 'int').type === 'string' ? (p.has('texte', 'prenom', 'mot', 'phrase') ? 0 : 4) : (p.has('texte', 'prenom', 'mot', 'phrase') ? 0 : -10)); },
    gen: function (p) {
      var sj = subj(p, 'string', 'texte');
      var v = sj.type === 'string' ? sj.name : 'texte';
      var q = sj.type === 'string' && sj.info ? sj.q : (p.has('prenom') ? 'Quel est ton prénom ? ' : p.has('phrase') ? 'Écris une phrase : ' : p.has('mot') ? 'Entre un mot : ' : 'Entre un texte : ');
      if (!sj.info && p.has('prenom')) v = 'prenom';
      var hello = v === 'prenom' || v === 'nom' || v === 'pseudo' ? 'Bonjour {' + v + '} !' : 'Tu as écrit : {' + v + '}';
      var code = D(R`
        // Demande un texte non vide
        Console.Write("${csq(q)}");
        string ${v} = (Console.ReadLine() ?? "").Trim(); // ?? "" : jamais null ; Trim : sans espaces autour
        while (${v} == "")
        {
            Console.Write("Tu n'as rien écrit, recommence : ");
            ${v} = (Console.ReadLine() ?? "").Trim();
        }
        Console.WriteLine($"${hello}");
      `);
      var ex = { prenom: 'Arthur', nom: 'Dupont', pseudo: 'Arthur', ville: 'Genève', mot: 'bonjour', phrase: 'Le C# c\'est génial', couleur: 'bleu', pays: 'Suisse' }[v] || 'Arthur';
      var s = new Sim(); s.w(q); s.inp1(''); s.w("Tu n'as rien écrit, recommence : "); s.inp1(ex);
      s.wl(hello.replace('{' + v + '}', ex));
      return {
        titre: 'Demander un texte (' + v + ')', interp: 'Demander ' + (v === 'texte' ? 'un texte' : 'le ' + v) + ' à l\'utilisateur (string, refuse le vide)',
        code: code, sim: s,
        expl: '<p><code>Console.ReadLine()</code> renvoie toujours un <code>string</code> : pas besoin de conversion pour du texte. <code>?? ""</code> remplace un éventuel <code>null</code> par un texte vide, ' +
          'et la boucle <code>while</code> redemande si l\'utilisateur n\'a rien tapé.</p>',
        variantes: [{ titre: 'Version simple (sans vérification)', code: D(R`
          Console.Write("${csq(q)}");
          string ${v} = Console.ReadLine() ?? "";
          Console.WriteLine($"${hello}");
        `) }, { titre: 'Avec GetStringFromUser (bibliothèque)', code: prog('string ' + v + ' = GetStringFromUser("' + csq(q.trim()) + '");\nConsole.WriteLine($"' + hello + '");', ['GetStringFromUser']) }],
        liens: lk(['console-readline', 'console-question-reponse', 'GetStringFromUser'])
      };
    }
  });

  // plusieurs informations : « demande le prénom et l'âge »
  function subjectsOf(p) {
    var list = [], re = /[a-z]+/g, m;
    while ((m = re.exec(p.s0))) {
      var w = m[0].replace(/s$/, ''), k = NOMS[m[0]] ? m[0] : NOMS[w] ? w : null;
      if (k && !/^(nombre|chiffre|code|choix|reponse|lettre|moyenne|essais|points|mot|phrase|jour|mois|heure)$/.test(k) && list.indexOf(k) < 0) list.push(k);
    }
    return list;
  }
  add({
    id: 'saisie-multi', fam: 'Saisie', kw: { demander: 5, prenom: 1, age: 1 }, must: ['demander'],
    no: { tableau: 6, liste: 6, si: 3, boucle: 3 },
    bonus: function (p) { return subjectsOf(p).length >= 2 && !(p.countN > 1) ? 9 : -30; },
    gen: function (p) {
      var keys = subjectsOf(p).slice(0, 4), lines = ['// Demande plusieurs informations à l\'utilisateur'], s = new Sim(), parts = [], simParts = [];
      var EX = { prenom: 'Arthur', nom: 'Dupont', ville: 'Genève', pays: 'Suisse', couleur: 'bleu', age: '16', note: '5,5', taille: '1,75', poids: '62,5', prix: '19,90', annee: '2009', email: 'arthur@exemple.ch', pseudo: 'Arthur', metier: 'informaticien', animal: 'chat', sport: 'foot', film: 'Star Wars' };
      keys.forEach(function (k) {
        var info = NOMS[k], v = info[0], t = info[1];
        lines.push('');
        if (t === 'string' || t === 'char') {
          lines.push('Console.Write("' + csq(info[2]) + '");', 'string ' + v + ' = Console.ReadLine() ?? "";');
          s.w(info[2]); s.inp1(EX[k] || 'texte'); simParts.push(EX[k] || 'texte');
        } else {
          var rc = readCode(v, t, info[2]);
          lines.push(rc.code);
          var x = simRead(s, info[2], rc.err, [EX[k] || (t === 'double' ? '12,5' : '42')], t);
          simParts.push(fv(x, t));
        }
        parts.push(k);
      });
      var phrase = keys.map(function (k) { return { prenom: 'Prénom : {prenom}', nom: 'Nom : {nom}', age: 'Âge : {age} ans' }[k] || cap(k) + ' : {' + NOMS[k][0] + '}'; }).join(', ');
      lines.push('', 'Console.WriteLine($"' + phrase + '");');
      var sp = phrase; keys.forEach(function (k, i) { sp = sp.replace('{' + NOMS[k][0] + '}', simParts[i]); });
      s.wl(sp);
      return {
        titre: 'Demander : ' + keys.join(', '), interp: 'Demander ' + keys.join(', ') + ' puis les afficher (textes avec ReadLine, nombres avec TryParse)',
        code: lines.join('\n'), sim: s,
        expl: '<p>Chaque information a sa propre variable et son propre type : <strong>texte</strong> → <code>string</code> (directement <code>ReadLine</code>), <strong>nombre</strong> → <code>int</code>/<code>double</code> avec <code>TryParse</code> en boucle.</p>',
        variantes: [], liens: lk(['console-question-reponse', 'boucles-while-tryparse', 'variables-types'])
      };
    }
  });

  add({
    id: 'saisie-ouinon', fam: 'Saisie', kw: { ouinon: 7, demander: 3, bool: 2, question: 1 }, must: ['ouinon bool'],
    no: { rejouer: 6, tantque: 3, mystere: 6, tableau: 5, menu: 3, switch: 3, variable: 3 },
    gen: function (p) {
      var q = p.messages[0] ? p.messages[0].replace(/\s*$/, ' ') : 'Veux-tu continuer ? (o/n) : ';
      var code = D(R`
        // Question oui / non : on accepte seulement "o" ou "n"
        Console.Write("${csq(q)}");
        string reponse = (Console.ReadLine() ?? "").Trim().ToLower();
        while (reponse != "o" && reponse != "n")
        {
            Console.Write("Réponds par o ou n : ");
            reponse = (Console.ReadLine() ?? "").Trim().ToLower();
        }
        bool continuer = reponse == "o"; // true si oui, false si non

        if (continuer)
        {
            Console.WriteLine("On continue !");
        }
        else
        {
            Console.WriteLine("On s'arrête.");
        }
      `);
      var s = new Sim(); s.w(q); s.inp1('peut-être'); s.w('Réponds par o ou n : '); s.inp1('O'); s.wl('On continue !');
      return {
        titre: 'Question oui / non', interp: 'Poser une question oui/non et obtenir un bool',
        code: code, sim: s,
        expl: '<p><code>ToLower()</code> accepte « O » comme « o ». La boucle refuse toute autre réponse (avec <code>&amp;&amp;</code> : on redemande si ce n\'est ni « o » <em>ni</em> « n »). ' +
          'On range le résultat dans un <code>bool</code> pour l\'utiliser facilement dans un <code>if</code> ou une boucle.</p>',
        variantes: [{ titre: 'Avec GetYesNoFromUser (accepte o, oui, n, non…)', code: prog(R`
          if (GetYesNoFromUser("${csq(q.trim())}"))
          {
              Console.WriteLine("On continue !");
          }
          else
          {
              Console.WriteLine("On s'arrête.");
          }
        `, ['GetYesNoFromUser']) }],
        liens: lk(['GetYesNoFromUser', 'variables-bool', 'boucles-while-rejouer'])
      };
    }
  });

  add({
    id: 'saisie-lettre', fam: 'Saisie', kw: { demander: 5, lettre: 4, caractere: 4 }, must: ['demander', 'lettre caractere'],
    no: { compter: 5, voyelle: 6, mot: 2, phrase: 3, pendu: 7, tableau: 5, ascii: 4, convertir: 6, liste: 5, indefini: 6 },
    gen: function (p) {
      var any = p.has('caractere') && !p.has('lettre');
      var code = any ? D(R`
        // Demande UN caractère (lettre, chiffre ou symbole)
        Console.Write("Entre un caractère : ");
        string saisie = Console.ReadLine() ?? "";
        while (saisie.Length != 1) // vide ou trop long → on redemande
        {
            Console.Write("Un seul caractère, recommence : ");
            saisie = Console.ReadLine() ?? "";
        }
        char caractere = saisie[0]; // le premier (et seul) caractère
        Console.WriteLine($"Tu as tapé '{caractere}'");
      `) : D(R`
        // Demande UNE lettre (refuse les chiffres, symboles et mots entiers)
        Console.Write("Entre une lettre : ");
        string saisie = (Console.ReadLine() ?? "").Trim();
        while (saisie.Length != 1 || !char.IsLetter(saisie[0]))
        {
            Console.Write("Une seule lettre, recommence : ");
            saisie = (Console.ReadLine() ?? "").Trim();
        }
        char lettre = char.ToUpper(saisie[0]); // en majuscule
        Console.WriteLine($"Tu as choisi la lettre {lettre}");
      `);
      var s = new Sim();
      if (any) { s.w('Entre un caractère : '); s.inp1('+-'); s.w('Un seul caractère, recommence : '); s.inp1('+'); s.wl("Tu as tapé '+'"); }
      else { s.w('Entre une lettre : '); s.inp1('ab'); s.w('Une seule lettre, recommence : '); s.inp1('e'); s.wl('Tu as choisi la lettre E'); }
      return {
        titre: any ? 'Demander un caractère (char)' : 'Demander une lettre (char)', interp: any ? 'Lire un seul caractère (char)' : 'Lire une seule lettre (char), en majuscule',
        code: code, sim: s,
        expl: '<p>ReadLine renvoie un <code>string</code> ; on vérifie qu\'il contient exactement 1 caractère, puis on prend <code>saisie[0]</code> (un <code>char</code>). ' +
          'Sans la vérification, <code>Console.ReadLine()[0]</code> plante si l\'utilisateur appuie juste sur Entrée.</p>',
        variantes: [{ titre: 'Avec ' + (any ? 'GetCharFromUser' : 'GetLetterFromUser') + ' (bibliothèque)', code: prog(any ? 'char caractere = GetCharFromUser("Entre un caractère :");\nConsole.WriteLine($"Tu as tapé \'{caractere}\'");' : 'char lettre = GetLetterFromUser("Entre une lettre :");\nConsole.WriteLine($"Tu as choisi la lettre {lettre}");', [any ? 'GetCharFromUser' : 'GetLetterFromUser']) }],
        liens: lk(['string-methodes-string-vers-char', 'string-methodes-char-methodes', any ? 'GetCharFromUser' : 'GetLetterFromUser'])
      };
    }
  });

  add({
    id: 'mot-de-passe', fam: 'Saisie', kw: { mdp: 9, demander: 2, essai: 2 }, must: ['mdp'],
    gen: function (p) {
      var mdp = p.messages[0] || 'secret123';
      var n = clampN(pick(p.countN, p.count, p.nums[0]), 1, 10, 3);
      var code = D(R`
        // Mot de passe : ${n} essais maximum
        const string MotDePasse = "${csq(mdp)}";
        int essais = 0;
        bool trouve = false;

        while (essais < ${n} && !trouve)
        {
            Console.Write("Mot de passe : ");
            string saisie = Console.ReadLine() ?? "";
            essais++;

            if (saisie == MotDePasse)
            {
                trouve = true;
            }
            else
            {
                Console.WriteLine($"Mot de passe incorrect ({essais}/${n})");
            }
        }

        if (trouve)
        {
            Console.WriteLine("Accès autorisé !");
        }
        else
        {
            Console.WriteLine("Accès bloqué : trop d'essais.");
        }
      `);
      var faux = mdp === '1234' ? '0000' : '1234';
      var s = new Sim(); s.w('Mot de passe : '); s.inp1(faux); s.wl('Mot de passe incorrect (1/' + n + ')');
      if (n > 1) { s.w('Mot de passe : '); s.inp1(mdp); s.wl('Accès autorisé !'); } else s.wl("Accès bloqué : trop d'essais.");
      return {
        titre: 'Mot de passe avec ' + n + ' essais', interp: 'Demander un mot de passe, ' + n + ' essais maximum',
        code: code, sim: s,
        expl: '<p>Deux conditions dans le <code>while</code> avec <code>&amp;&amp;</code> : il reste des essais <strong>et</strong> on n\'a pas encore trouvé. ' +
          'Après la boucle, la variable <code>trouve</code> dit pourquoi on est sorti. Le mot de passe est une <code>const</code> (il ne change jamais).</p>',
        variantes: [{ titre: 'Sans limite d\'essais', code: D(R`
          const string MotDePasse = "${csq(mdp)}";
          Console.Write("Mot de passe : ");
          string saisie = Console.ReadLine() ?? "";
          while (saisie != MotDePasse)
          {
              Console.Write("Incorrect, recommence : ");
              saisie = Console.ReadLine() ?? "";
          }
          Console.WriteLine("Accès autorisé !");
        `) }],
        liens: lk(['boucles-while-bool', 'conditions-string', 'variables-const'])
      };
    }
  });

  add({
    id: 'conv-parse', fam: 'Conversions', kw: { convertir: 6, texte: 2, entier: 2, nombre: 1 }, must: ['convertir'],
    no: { virgule: 1, cast: 4, tostring: 5, ascii: 5, celsius: 7, devise: 7, duree: 7, demander: 2, tableau: 4, majuscule: 5, char: 3 },
    bonus: function (p) { return p.word(/\ben texte\b|\bnombre en (?:string|texte)\b|\bint en string\b/) ? -5 : 0; },
    gen: function (p) {
      var code = D(R`
        // Convertir un texte (string) en nombre
        string texte = "42";
        int nombre = int.Parse(texte);           // "42" → 42 (plante si le texte n'est pas un nombre !)
        Console.WriteLine(nombre + 8);           // 50 : c'est un vrai calcul

        // Version SANS plantage : TryParse
        string saisie = "abc";
        if (int.TryParse(saisie, out int resultat))
        {
            Console.WriteLine($"Conversion réussie : {resultat}");
        }
        else
        {
            Console.WriteLine($"\"{saisie}\" n'est pas un nombre");
        }
      `);
      var s = new Sim(); s.wl('50'); s.wl('"abc" n\'est pas un nombre');
      return {
        titre: 'Convertir un texte en nombre (Parse / TryParse)', interp: 'Convertir un string en int avec int.Parse et int.TryParse',
        code: code, sim: s,
        expl: '<p><code>int.Parse</code> convertit mais lance une <strong>FormatException</strong> si le texte n\'est pas un nombre. <code>int.TryParse</code> ne plante jamais : il renvoie <code>true</code>/<code>false</code>. ' +
          'Pour une <strong>saisie</strong> de l\'utilisateur, utilise toujours TryParse. Pour les nombres à virgule : <code>double.Parse</code> / <code>double.TryParse</code>.</p>',
        variantes: [{ titre: 'Avec Convert.ToInt32', code: D(R`
          string texte = "123";
          int nombre = Convert.ToInt32(texte); // comme int.Parse
          Console.WriteLine(nombre * 2);
        `) }],
        liens: lk(['conversions-parse', 'conversions-tryparse', 'conversions-recap'])
      };
    }
  });
  add({
    id: 'conv-cast', fam: 'Conversions', kw: { cast: 8, convertir: 2, virgule: 2, entier: 2, division: 1 }, must: ['cast convertir division'],
    no: { texte: 4, tableau: 4, modulo: 4, demander: 2 },
    bonus: function (p) { return p.has('cast') ? 2 : (p.has('virgule') && p.has('entier') ? 2 : -6); },
    gen: function (p) {
      var code = D(R`
        // double → int : le cast (int) coupe les décimales (il n'arrondit pas !)
        double prix = 9.99;
        int entier = (int)prix;
        Console.WriteLine(entier);              // 9

        // int → double : automatique
        int nombre = 7;
        double decimal1 = nombre;
        Console.WriteLine(decimal1);            // 7

        // Division : (double) pour garder la virgule
        int total = 7;
        int nb = 2;
        Console.WriteLine(total / nb);          // 3   (division entière)
        Console.WriteLine((double)total / nb);  // 3,5 (division décimale)
      `);
      var s = new Sim(); s.wl('9').wl('7').wl('3').wl('3,5');
      return {
        titre: 'Le cast : (int) et (double)', interp: 'Convertir entre int et double avec un cast',
        code: code, sim: s,
        expl: '<p><code>(int)</code> devant un <code>double</code> enlève la partie décimale (9,99 → 9). Pour arrondir, utilise <code>Math.Round</code>. ' +
          'Piège classique : <code>7 / 2</code> vaut 3 car deux <code>int</code> donnent une division entière ; <code>(double)7 / 2</code> vaut 3,5.</p>',
        variantes: [{ titre: 'Arrondir au lieu de couper', code: D(R`
          double prix = 9.99;
          int arrondi = (int)Math.Round(prix); // 10
          Console.WriteLine(arrondi);
        `) }],
        liens: lk(['conversions-cast', 'operateurs-division-entiere'])
      };
    }
  });
  add({
    id: 'conv-tostring', fam: 'Conversions', kw: { tostring: 8, convertir: 3, texte: 2, nombre: 1 }, must: ['tostring convertir'],
    no: { demander: 2, tableau: 4, char: 3 },
    bonus: function (p) { return p.word(/\ben (?:texte|string|chaine)\b|\bint en string\b|\bnombre en string\b/) ? 6 : p.has('tostring') ? 0 : -8; },
    gen: function (p) {
      var code = D(R`
        // Nombre → texte
        int age = 16;
        string texte = age.ToString();          // "16"
        Console.WriteLine(texte + " ans");      // 16 ans

        double prix = 12.5;
        string prixTexte = prix.ToString("F2"); // "12,50" : 2 décimales
        Console.WriteLine($"Prix : {prixTexte} CHF");
        Console.WriteLine($"Le texte \"{texte}\" contient {texte.Length} caractères");
      `);
      var s = new Sim(); s.wl('16 ans').wl('Prix : 12,50 CHF').wl('Le texte "16" contient 2 caractères');
      return {
        titre: 'Convertir un nombre en texte (ToString)', interp: 'Transformer un nombre en string avec ToString()',
        code: code, sim: s,
        expl: '<p><code>ToString()</code> transforme n\'importe quelle valeur en texte. Avec un format : <code>ToString("F2")</code> = 2 décimales. ' +
          'Dans un <code>$"…"</code> ou avec <code>+ " "</code>, la conversion est automatique.</p>',
        variantes: [], liens: lk(['conversions-tostring', 'strings-formats'])
      };
    }
  });
  add({
    id: 'conv-char-int', fam: 'Conversions', kw: { ascii: 8, caractere: 2, lettre: 2, convertir: 2 }, must: ['ascii caractere lettre', 'ascii convertir'],
    no: { demander: 1, compter: 4, hasard: 4 },
    gen: function (p) {
      var code = D(R`
        // char ↔ int : chaque caractère a un code (table ASCII / Unicode)
        char lettre = 'A';
        int code = lettre;                 // 'A' → 65
        Console.WriteLine($"Le code de {lettre} est {code}");

        char suivante = (char)(code + 1);  // 66 → 'B'
        Console.WriteLine($"La lettre suivante est {suivante}");

        // Chiffre écrit en char → vraie valeur
        char chiffre = '7';
        int valeur = chiffre - '0';        // '7' - '0' = 7
        Console.WriteLine(valeur * 2);     // 14
      `);
      var s = new Sim(); s.wl('Le code de A est 65').wl('La lettre suivante est B').wl('14');
      return {
        titre: 'Conversions entre char et int', interp: 'Passer d\'un caractère à son code (ASCII) et inversement',
        code: code, sim: s,
        expl: '<p>Un <code>char</code> est en fait un nombre : <code>int code = \'A\';</code> donne 65. Dans l\'autre sens, il faut un cast <code>(char)66</code>. ' +
          'Astuce : <code>chiffre - \'0\'</code> transforme le caractère \'7\' en nombre 7.</p>',
        variantes: [], liens: lk(['conversions-char-int', 'string-methodes-char'])
      };
    }
  });

  /* ---------------------------------------------------------
     5.3 Variables
     --------------------------------------------------------- */
  add({
    id: 'variable', fam: 'Variables', kw: { variable: 6, entier: 2, virgule: 2, texte: 2, caractere: 2, bool: 2, constante: 1 }, must: ['variable'],
    no: { demander: 3, tableau: 4, liste: 4, echanger: 6, constante: 5, compteur: 3, tantque: 3, boucle: 3, si: 3 },
    gen: function (p) {
      var sj = subj(p, 'int');
      var t = sj.type, v = p.varName || sj.name;
      var val = p.messages[0] != null ? p.messages[0] : null;
      var num0 = p.nums.length ? p.nums[p.nums.length - 1] : null;
      var EX = { int: [num0 != null ? Math.round(num0) : 16, v === 'age' ? 'ans' : null], double: [num0 != null ? num0 : 4.5], string: [val || (v === 'prenom' ? 'Arthur' : 'Bonjour')], char: [val ? val.charAt(0) : 'A'], bool: [!/\bfaux|false/.test(p.s)] };
      var x = EX[t] ? EX[t][0] : 16;
      if (t === 'double' && v === 'nombre') v = 'valeur';
      var decl = t + ' ' + v + ' = ' + (t === 'bool' ? String(x) : lit(x, t)) + ';';
      var all = D(R`
        // Les types de base
        int age = 16;              // nombre entier
        double prix = 19.90;       // nombre à virgule (on écrit un POINT dans le code)
        string prenom = "Arthur";  // texte, entre guillemets doubles
        char lettre = 'A';         // UN caractère, entre apostrophes
        bool estMajeur = false;    // vrai (true) ou faux (false)

        Console.WriteLine($"{prenom} ({lettre}) a {age} ans, majeur : {estMajeur}, prix : {prix}");
      `);
      var code = '// Déclaration d\'une variable de type ' + t + '\n' + decl + '\nConsole.WriteLine($"' + v + ' vaut {' + v + '}");\n\n// On peut changer sa valeur plus tard (sans redonner le type)\n' +
        v + ' = ' + (t === 'bool' ? String(!x) : t === 'string' ? '"' + csq(x) + ' !"' : t === 'char' ? "'Z'" : t === 'double' ? v + ' * 2' : v + ' + 1') + ';\nConsole.WriteLine($"' + v + ' vaut maintenant {' + v + '}");';
      var s = new Sim();
      var show = function (y) { return t === 'bool' ? (y ? 'True' : 'False') : t === 'double' ? fd(y) : String(y); };
      s.wl(v + ' vaut ' + show(x));
      s.wl(v + ' vaut maintenant ' + show(t === 'bool' ? !x : t === 'string' ? x + ' !' : t === 'char' ? 'Z' : t === 'double' ? x * 2 : x + 1));
      var explicit = p.has('entier', 'virgule', 'texte', 'caractere', 'bool') || p.varName || p.subject;
      if (!explicit) { code = all; s = new Sim(); s.wl('Arthur (A) a 16 ans, majeur : False, prix : 19,9'); }
      return {
        titre: explicit ? 'Variable ' + v + ' (' + t + ')' : 'Déclarer des variables (types de base)', interp: explicit ? 'Déclarer une variable ' + t + ' nommée ' + v : 'Déclarer des variables de chaque type de base',
        code: code, sim: s,
        expl: '<p>Une déclaration = <strong>type</strong> + <strong>nom</strong> (camelCase) + <code>=</code> + valeur + <code>;</code>. Le type ne s\'écrit qu\'une fois, à la création. ' +
          'Rappel : <code>int</code> entier, <code>double</code> à virgule (point dans le code, virgule à l\'affichage), <code>string</code> "texte", <code>char</code> \'c\', <code>bool</code> true/false.</p>',
        variantes: explicit ? [{ titre: 'Tous les types de base', code: all }] : [],
        liens: lk(['variables-declarer', 'variables-types', 'variables-nommage'])
      };
    }
  });
  add({
    id: 'constante', fam: 'Variables', kw: { constante: 9 }, must: ['constante'],
    no: { mdp: 4 },
    gen: function (p) {
      var tva = p.has('tva');
      var code = tva ? D(R`
        // Une constante ne peut plus changer : const + nom en PascalCase
        const double TauxTva = 8.1; // en %
        double prixHT = 100;
        double prixTTC = prixHT * (1 + TauxTva / 100);
        Console.WriteLine($"Prix TTC : {prixTTC:F2} CHF");
      `) : D(R`
        // Une constante ne peut plus changer après sa déclaration
        const int NombreEssaisMax = 5;
        const double Pi = 3.14159;
        const string NomDuJeu = "Nombre mystère";

        Console.WriteLine($"{NomDuJeu} : tu as {NombreEssaisMax} essais.");
        Console.WriteLine($"Pi vaut environ {Pi}");
        // NombreEssaisMax = 6;  ← erreur de compilation : on ne peut pas modifier une const
      `);
      var s = new Sim();
      if (tva) s.wl('Prix TTC : 108,10 CHF'); else s.wl('Nombre mystère : tu as 5 essais.').wl('Pi vaut environ 3,14159');
      return {
        titre: 'Les constantes (const)', interp: 'Déclarer une constante avec const',
        code: code, sim: s,
        expl: '<p><code>const</code> = valeur fixée une fois pour toutes (taux de TVA, nombre d\'essais max…). Si on essaie de la modifier : erreur de compilation. Elle rend le code plus lisible qu\'un « nombre magique ».</p>',
        variantes: [], liens: lk(['variables-const'])
      };
    }
  });
  add({
    id: 'swap', fam: 'Variables', kw: { echanger: 9, variable: 2 }, must: ['echanger'],
    no: { tableau: 3 },
    gen: function (p) {
      var code = D(R`
        // Échanger le contenu de deux variables : il faut une variable temporaire
        int a = 5;
        int b = 8;
        Console.WriteLine($"Avant : a = {a}, b = {b}");

        int temp = a; // on met a de côté
        a = b;        // a reçoit b
        b = temp;     // b reçoit l'ancien a

        Console.WriteLine($"Après : a = {a}, b = {b}");
      `);
      var s = new Sim(); s.wl('Avant : a = 5, b = 8').wl('Après : a = 8, b = 5');
      return {
        titre: 'Échanger deux variables', interp: 'Échanger les valeurs de deux variables (swap)',
        code: code, sim: s,
        expl: '<p>Si on fait directement <code>a = b; b = a;</code>, l\'ancienne valeur de <code>a</code> est perdue. La variable <code>temp</code> la garde de côté.</p>',
        variantes: [{ titre: 'Avec un tuple (plus court)', code: D(R`
          int a = 5;
          int b = 8;
          (a, b) = (b, a); // échange en une ligne
          Console.WriteLine($"a = {a}, b = {b}");
        `) }],
        liens: lk(['variables-swap'])
      };
    }
  });
  add({
    id: 'incrementer', fam: 'Variables', kw: { compteur: 8, variable: 2, compter: 1 }, must: ['compteur'],
    no: { boucle: 3, tableau: 4 },
    gen: function (p) {
      var code = D(R`
        // Augmenter / diminuer une variable
        int score = 10;
        score++;        // +1      → 11
        score += 5;     // +5      → 16
        score--;        // -1      → 15
        score -= 3;     // -3      → 12
        score *= 2;     // x2      → 24
        Console.WriteLine($"Score final : {score}");
      `);
      var s = new Sim(); s.wl('Score final : 24');
      return {
        titre: 'Incrémenter une variable (++ et +=)', interp: 'Augmenter ou diminuer une variable avec ++, --, +=, -=',
        code: code, sim: s,
        expl: '<p><code>score++</code> = <code>score = score + 1</code>. <code>score += 5</code> = <code>score = score + 5</code>. Attention au piège <code>=+</code> (qui remplace au lieu d\'ajouter) !</p>',
        variantes: [], liens: lk(['operateurs-increment', 'operateurs-affectation-composee'])
      };
    }
  });


  /* ---------------------------------------------------------
     5.4 Console
     --------------------------------------------------------- */
  add({
    id: 'afficher', fam: 'Console', kw: { afficher: 7, texte: 1, ligne: 1 }, must: ['afficher'],
    no: { boucle: 4, 'for': 5, tableau: 6, liste: 6, couleur: 5, nombre: 2, si: 4, sinon: 4, hasard: 4, demander: 3, fois: 4, etoile: 5, max: 4, min: 4, somme: 4, moyenne: 4, pair: 4, attendre: 4, rebours: 4, tablemulti: 5, variable: 2, lentement: 5, titre: 4, chargement: 5, jour: 3, compter: 3, colonne: 4, sautligne: 4, effacer: 4, format: 3, lettre: 3, mot: 2, voyelle: 4, inverser: 4, majuscule: 3, switch: 4, menu: 4, fonction: 3 },
    gen: function (p) {
      var msg = msgOf(p) || 'Bonjour !';
      var code = D(R`
        // Afficher un message puis aller à la ligne
        Console.WriteLine("${csq(msg)}");

        // Write : on reste sur la même ligne
        Console.Write("Sur la même ligne... ");
        Console.WriteLine("la suite !");
      `);
      var s = new Sim(); s.wl(msg).wl('Sur la même ligne... la suite !');
      return {
        titre: 'Afficher « ' + msg + ' »', interp: 'Afficher le message « ' + msg + ' » dans la console',
        code: code, sim: s,
        expl: '<p><code>Console.WriteLine("…")</code> affiche le texte puis passe à la ligne ; <code>Console.Write("…")</code> reste sur la même ligne. Le texte est entre <strong>guillemets doubles</strong> et l\'instruction finit par <code>;</code>.</p>',
        variantes: [{ titre: 'Avec une variable (interpolation)', code: D(R`
          string prenom = "Arthur";
          Console.WriteLine($"${csq(msg)} {prenom}");
        `) }, { titre: 'Plusieurs lignes d\'un coup (\\n)', code: 'Console.WriteLine("' + csq(msg) + '\\nDeuxième ligne\\nTroisième ligne");' }],
        liens: lk(['console-writeline', 'console-write', 'strings-interpolation'])
      };
    }
  });

  add({
    id: 'couleur', fam: 'Console', kw: { couleur: 7, afficher: 2, texte: 1, ecran: 1 }, must: ['couleur'],
    no: { switch: 4, tableau: 3, demander: 2, preferee: 3, liste: 3, hasard: 3 },
    bonus: function (p) { return p.color ? 2 : 0; },
    gen: function (p) {
      var col = p.color || 'Red', fr = p.colorWord || 'rouge', bg = p.bg;
      var msg = msgOf(p) || (bg ? 'Texte sur fond ' + fr : 'Ce texte est en ' + fr);
      var prop = bg ? 'BackgroundColor' : 'ForegroundColor';
      var code = D(R`
        // Affiche un texte ${bg ? 'sur fond' : 'en'} ${fr}
        Console.${prop} = ConsoleColor.${col};
        Console.WriteLine("${csq(msg)}");
        Console.ResetColor(); // remet les couleurs par défaut (sinon tout reste en couleur)

        Console.WriteLine("Ce texte est de nouveau normal.");
      `);
      var s = new Sim(); s.wl(msg).wl('Ce texte est de nouveau normal.');
      return {
        titre: 'Afficher en couleur (' + fr + ')', interp: 'Afficher « ' + msg + ' » ' + (bg ? 'sur fond ' : 'en ') + fr + ' (ConsoleColor.' + col + ')',
        code: code, sim: s,
        expl: '<p><code>Console.ForegroundColor</code> = couleur du <strong>texte</strong>, <code>Console.BackgroundColor</code> = couleur du <strong>fond</strong>. La couleur reste active pour tout ce qui suit : ' +
          'pense à <code>Console.ResetColor()</code>. Couleurs disponibles : Red, Green, Blue, Yellow, Cyan, Magenta, White, Gray, DarkRed…</p>',
        variantes: [{ titre: 'Avec la fonction EcrireCouleur (bibliothèque)', code: prog('EcrireCouleur("' + csq(msg) + '", ConsoleColor.' + col + ');\nConsole.WriteLine("Ce texte est de nouveau normal.");', ['EcrireCouleur']) },
          { titre: 'Un seul mot en couleur dans la phrase', code: D(R`
            Console.Write("Résultat : ");
            Console.ForegroundColor = ConsoleColor.${col};
            Console.Write("${csq(msg)}");
            Console.ResetColor();
            Console.WriteLine(" (fin de la phrase)");
          `) }],
        liens: lk(['console-couleurs', 'console-liste-couleurs', 'EcrireCouleur'])
      };
    }
  });

  add({
    id: 'attendre', fam: 'Console', kw: { attendre: 7, seconde: 3 }, must: ['attendre'],
    no: { touche: 6, rebours: 4, chargement: 4, lentement: 5, effacer: 2 },
    bonus: function (p) { return p.ms ? 3 : 0; },
    gen: function (p) {
      var ms = p.ms || 2000;
      var lbl = ms % 1000 === 0 ? plural(ms / 1000, 'seconde', 'secondes') : ms + ' millisecondes';
      var code = D(R`
        Console.WriteLine("Attends ${lbl}...");
        Thread.Sleep(${ms}); // pause de ${ms} millisecondes = ${lbl}
        Console.WriteLine("C'est reparti !");
      `);
      var s = new Sim(); s.wl('Attends ' + lbl + '...').wl("C'est reparti !");
      return {
        titre: 'Attendre ' + lbl + ' (Thread.Sleep)', interp: 'Mettre le programme en pause pendant ' + lbl,
        code: code, sim: s,
        expl: '<p><code>Thread.Sleep(ms)</code> bloque le programme pendant un nombre de <strong>millisecondes</strong> : 1000 ms = 1 seconde, 500 ms = une demi-seconde.</p>',
        variantes: [{ titre: 'Effet « Chargement... » avec des points', code: D(R`
          Console.Write("Chargement");
          for (int i = 0; i < 3; i++)
          {
              Thread.Sleep(500);
              Console.Write(".");
          }
          Console.WriteLine();
        `) }],
        liens: lk(['console-sleep', 'console-chargement'])
      };
    }
  });

  add({
    id: 'effacer-ecran', fam: 'Console', kw: { effacer: 7, ecran: 4 }, must: ['effacer'],
    no: { tableau: 3, liste: 4, supprimer: 2 },
    gen: function (p) {
      var code = D(R`
        Console.WriteLine("Ce texte va disparaître...");
        Console.WriteLine("Appuie sur Entrée pour effacer l'écran.");
        Console.ReadLine();

        Console.Clear(); // efface tout ce qui est affiché dans la console
        Console.WriteLine("L'écran est tout propre !");
      `);
      var s = new Sim(); s.wl('Ce texte va disparaître...').wl("Appuie sur Entrée pour effacer l'écran."); s.inp1(''); s.clear(); s.wl("L'écran est tout propre !");
      return {
        titre: 'Effacer l\'écran (Console.Clear)', interp: 'Effacer la console avec Console.Clear()',
        code: code, sim: s,
        expl: '<p><code>Console.Clear()</code> vide la fenêtre. On attend souvent que l\'utilisateur ait lu (<code>ReadLine</code> ou <code>ReadKey</code>) avant d\'effacer, sinon il n\'a pas le temps de voir.</p>',
        variantes: [{ titre: 'Effacer après 2 secondes', code: D(R`
          Console.WriteLine("Bienvenue !");
          Thread.Sleep(2000);
          Console.Clear();
          Console.WriteLine("Menu principal");
        `) }, { titre: 'Avec la fonction EffacerEcran (bibliothèque)', code: D(R`
          EffacerEcran("Appuie sur Entrée pour continuer...");
          Console.WriteLine("Suite du programme");

          // ===== Fonctions =====

          // Affiche un message, attend Entrée, puis efface l'écran.
          void EffacerEcran(string message)
          {
              Console.WriteLine(message);
              Console.ReadLine();
              Console.Clear(); // vide complètement la console
          }
        `) }],
        liens: lk(['console-clear', 'lib-effacer-ecran'])
      };
    }
  });

  add({
    id: 'touche', fam: 'Console', kw: { touche: 8, attendre: 2, clavier: 1 }, must: ['touche'],
    gen: function (p) {
      var code = D(R`
        Console.WriteLine("Appuie sur une touche pour continuer...");
        Console.ReadKey(true); // true = la touche tapée n'est pas affichée
        Console.WriteLine("C'est parti !");
      `);
      var s = new Sim(); s.wl('Appuie sur une touche pour continuer...'); s.key('x', true); s.wl("C'est parti !");
      return {
        titre: 'Attendre une touche (ReadKey)', interp: 'Attendre que l\'utilisateur appuie sur une touche',
        code: code, sim: s,
        expl: '<p><code>Console.ReadKey()</code> attend <strong>une seule touche</strong> (pas besoin d\'Entrée). Avec <code>true</code>, la touche n\'est pas affichée. Pour savoir quelle touche : <code>Console.ReadKey(true).Key</code> ou <code>.KeyChar</code>.</p>',
        variantes: [{ titre: 'Savoir quelle touche a été pressée', code: D(R`
          Console.WriteLine("Appuie sur Entrée pour jouer ou Échap pour quitter.");
          ConsoleKeyInfo touche = Console.ReadKey(true);
          if (touche.Key == ConsoleKey.Escape)
          {
              Console.WriteLine("Au revoir !");
          }
          else if (touche.Key == ConsoleKey.Enter)
          {
              Console.WriteLine("C'est parti !");
          }
          else
          {
              Console.WriteLine($"Tu as appuyé sur {touche.KeyChar}");
          }
        `) }],
        liens: lk(['console-readkey', 'console-appuyez-touche', 'lib-attendre-touche'])
      };
    }
  });

  add({
    id: 'chargement', fam: 'Console', kw: { chargement: 9, attendre: 1 }, must: ['chargement'],
    gen: function (p) {
      var barre = /\bbarre|progression|pourcent/.test(p.s);
      var n = clampN(pick(p.countN, p.nums[0]), 1, 20, barre ? 10 : 3);
      var code = barre ? D(R`
        // Barre de progression de 0 à 100 %
        int largeur = 20;
        for (int etape = 0; etape <= ${n}; etape++)
        {
            int pleines = etape * largeur / ${n};
            Console.WriteLine($"[{new string('#', pleines)}{new string('-', largeur - pleines)}] {etape * 100 / ${n}}%");
            Thread.Sleep(200);
        }
      `) : D(R`
        // Effet « Chargement... » : un point toutes les 0,5 seconde
        Console.Write("Chargement");
        for (int i = 0; i < ${n}; i++)
        {
            Thread.Sleep(500);
            Console.Write(".");
        }
        Console.WriteLine(" terminé !");
      `);
      var s = new Sim();
      if (barre) { for (var e = 0; e <= n; e++) { var pl = Math.floor(e * 20 / n); s.wl('[' + new Array(pl + 1).join('#') + new Array(20 - pl + 1).join('-') + '] ' + Math.floor(e * 100 / n) + '%'); } }
      else s.wl('Chargement' + new Array(n + 1).join('.') + ' terminé !');
      return {
        titre: barre ? 'Barre de progression' : 'Effet « Chargement... »', interp: barre ? 'Afficher une barre de progression qui avance' : 'Afficher « Chargement » avec ' + n + ' points qui apparaissent un à un',
        code: code, sim: s,
        expl: '<p>Une boucle + <code>Thread.Sleep</code> : à chaque tour on attend un peu puis on affiche un morceau. <code>Console.Write</code> (sans retour à la ligne) fait apparaître les points à la suite.</p>',
        variantes: [{ titre: 'Avec la fonction AfficherChargement (bibliothèque)', code: prog('AfficherChargement("Chargement", ' + n + ');', ['AfficherChargement']) }],
        liens: lk(['console-chargement', 'console-sleep', 'AfficherChargement'])
      };
    }
  });

  add({
    id: 'titre-cadre', fam: 'Console', kw: { titre: 8, afficher: 1, etoile: 1 }, must: ['titre'],
    no: { titrefenetre: 6, tableau: 3 },
    gen: function (p) {
      var msg = p.messages[0] || 'Mon programme';
      var cadre = /\bcadre|encadr/.test(p.s);
      var code = cadre ? D(R`
        // Encadrer un texte
        string texte = "${csq(msg)}";
        string bord = "+" + new string('-', texte.Length + 2) + "+";
        Console.WriteLine(bord);
        Console.WriteLine($"| {texte} |");
        Console.WriteLine(bord);
      `) : D(R`
        // Titre (bannière) en couleur
        string titre = "${csq(msg)}";
        string ligne = new string('=', titre.Length + 8); // autant de = que nécessaire

        Console.ForegroundColor = ConsoleColor.Cyan;
        Console.WriteLine(ligne);
        Console.WriteLine($"=== {titre} ===");
        Console.WriteLine(ligne);
        Console.ResetColor();
      `);
      var s = new Sim();
      if (cadre) { var b = '+' + new Array(msg.length + 3).join('-') + '+'; s.wl(b).wl('| ' + msg + ' |').wl(b); }
      else { var l = new Array(msg.length + 9).join('='); s.wl(l).wl('=== ' + msg + ' ===').wl(l); }
      return {
        titre: cadre ? 'Encadrer un texte' : 'Afficher un titre (bannière)', interp: (cadre ? 'Encadrer' : 'Afficher en titre') + ' le texte « ' + msg + ' »',
        code: code, sim: s,
        expl: '<p><code>new string(\'=\', n)</code> crée un texte de <em>n</em> fois le même caractère : la ligne s\'adapte à la longueur du titre (<code>titre.Length</code>).</p>',
        variantes: [{ titre: cadre ? 'Titre (bannière) avec AfficherTitre' : 'Cadre avec AfficherCadre', code: prog(cadre ? 'AfficherTitre("' + csq(msg) + '");' : 'AfficherCadre("' + csq(msg) + '");', [cadre ? 'AfficherTitre' : 'AfficherCadre']) }],
        liens: lk(['console-cadre', 'string-methodes-new-string', cadre ? 'AfficherCadre' : 'AfficherTitre'])
      };
    }
  });

  add({
    id: 'saut-ligne', fam: 'Console', kw: { sautligne: 9, ligne: 2, afficher: 1 }, must: ['sautligne'],
    gen: function (p) {
      var code = D(R`
        Console.WriteLine("Première ligne");
        Console.WriteLine();                  // ligne vide
        Console.WriteLine("Après une ligne vide");

        // \n = retour à la ligne DANS un texte
        Console.WriteLine("Ligne A\nLigne B\nLigne C");

        // \t = tabulation (pour aligner)
        Console.WriteLine("Nom\tÂge");
        Console.WriteLine("Léa\t16");
      `);
      var s = new Sim(); s.wl('Première ligne').wl('').wl('Après une ligne vide').wl('Ligne A\nLigne B\nLigne C').wl('Nom\tÂge').wl('Léa\t16');
      return {
        titre: 'Sauter une ligne (\\n, WriteLine())', interp: 'Aller à la ligne et faire des lignes vides',
        code: code, sim: s,
        expl: '<p><code>Console.WriteLine()</code> sans rien affiche une ligne vide. Dans un texte, <code>\\n</code> passe à la ligne et <code>\\t</code> insère une tabulation.</p>',
        variantes: [], liens: lk(['console-ligne-vide', 'strings-echappement', 'strings-retour-ligne'])
      };
    }
  });

  add({
    id: 'colonnes', fam: 'Console', kw: { colonne: 8, afficher: 1, tableau: 1 }, must: ['colonne'],
    no: { grille: 3, imbrique: 3 },
    gen: function (p) {
      var code = D(R`
        // Aligner des colonnes : {valeur,-12} = 12 caractères aligné à gauche, {valeur,8} = à droite
        string[] articles = { "Pommes", "Pain", "Chocolat" };
        double[] prix = { 3.5, 2.2, 1.95 };

        Console.WriteLine($"{"Article",-12}{"Prix",8}");
        Console.WriteLine(new string('-', 20));
        for (int i = 0; i < articles.Length; i++)
        {
            Console.WriteLine($"{articles[i],-12}{prix[i],8:F2}");
        }
      `);
      var s = new Sim();
      var pad = function (t, n) { t = String(t); return n < 0 ? (t + new Array(-n + 1).join(' ')).slice(0, Math.max(-n, t.length)) : (new Array(n + 1).join(' ') + t).slice(-Math.max(n, t.length)); };
      s.wl(pad('Article', -12) + pad('Prix', 8)).wl(new Array(21).join('-'));
      [['Pommes', 3.5], ['Pain', 2.2], ['Chocolat', 1.95]].forEach(function (a) { s.wl(pad(a[0], -12) + pad(ff(a[1], 'F2'), 8)); });
      return {
        titre: 'Aligner des colonnes', interp: 'Afficher un tableau de valeurs aligné en colonnes',
        code: code, sim: s,
        expl: '<p>Dans <code>$"{x,-12}"</code>, le nombre après la virgule est la <strong>largeur</strong> : négatif = aligné à gauche, positif = aligné à droite. On peut ajouter un format : <code>{prix,8:F2}</code>. Autre solution : <code>PadRight(12)</code>.</p>',
        variantes: [{ titre: 'Avec PadRight / PadLeft', code: D(R`
          string[] articles = { "Pommes", "Pain", "Chocolat" };
          double[] prix = { 3.5, 2.2, 1.95 };
          for (int i = 0; i < articles.Length; i++)
          {
              Console.WriteLine(articles[i].PadRight(12) + prix[i].ToString("F2").PadLeft(8));
          }
        `) }],
        liens: lk(['console-colonnes', 'string-methodes-pad'])
      };
    }
  });

  add({
    id: 'ecrire-lentement', fam: 'Console', kw: { lentement: 9, afficher: 1, lettre: 1 }, must: ['lentement'],
    gen: function (p) {
      var msg = p.messages[0] || 'Bienvenue dans mon jeu !';
      var code = D(R`
        // Effet machine à écrire : une lettre toutes les 50 millisecondes
        string texte = "${csq(msg)}";
        foreach (char lettre in texte)
        {
            Console.Write(lettre);
            Thread.Sleep(50);
        }
        Console.WriteLine();
      `);
      var s = new Sim(); s.wl(msg);
      return {
        titre: 'Effet machine à écrire', interp: 'Afficher un texte lettre par lettre (effet machine à écrire)',
        code: code, sim: s,
        expl: '<p><code>foreach</code> parcourt chaque <code>char</code> du texte ; <code>Console.Write</code> + une petite pause donnent l\'effet « machine à écrire ».</p>',
        variantes: [{ titre: 'Avec la fonction EcrireLentement (bibliothèque)', code: prog('EcrireLentement("' + csq(msg) + '", 50);', ['EcrireLentement']) }],
        liens: lk(['boucles-avance-foreach-string', 'console-sleep', 'EcrireLentement'])
      };
    }
  });

  add({
    id: 'titre-fenetre', fam: 'Console', kw: { titrefenetre: 9 }, must: ['titrefenetre'],
    gen: function (p) {
      var code = D(R`
        Console.Title = "Mon super jeu";   // titre de la fenêtre
        Console.CursorVisible = false;     // cache le curseur clignotant
        Console.Beep();                    // petit bip
        Console.WriteLine("Regarde le titre de la fenêtre !");
        Console.CursorVisible = true;
      `);
      var s = new Sim(); s.wl('Regarde le titre de la fenêtre !');
      return {
        titre: 'Titre de la fenêtre, bip, curseur', interp: 'Changer le titre de la console, faire un bip, cacher le curseur',
        code: code, sim: s, expl: '<p>Quelques réglages de la console : <code>Console.Title</code>, <code>Console.Beep()</code>, <code>Console.CursorVisible</code>.</p>',
        variantes: [], liens: lk(['console-autres-reglages'])
      };
    }
  });

  add({
    id: 'hello-world', fam: 'Console', kw: { hello: 10 }, must: ['hello'],
    gen: function (p) {
      var code = D(R`
        // Mon premier programme C#
        Console.WriteLine("Hello World!");
      `);
      var s = new Sim(); s.wl('Hello World!');
      return {
        titre: 'Hello World', interp: 'Le premier programme : afficher Hello World!',
        code: code, sim: s, expl: '<p>Une seule instruction suffit grâce aux <em>instructions de niveau supérieur</em> : pas besoin de <code>class</code> ni de <code>Main</code>.</p>',
        variantes: [], liens: lk(['structure-hello-world', 'console-writeline'])
      };
    }
  });

  add({
    id: 'squelette', fam: 'Console', kw: { squelette: 9 }, must: ['squelette'],
    gen: function (p) {
      var code = prog(R`
        // ============================================
        //  Programme : (nom du programme)
        //  Auteur    : (ton nom)
        //  Date      : (date)
        // ============================================

        // ----- Entrées -----
        int nombre = GetIntFromUser("Entre un nombre :");

        // ----- Traitement -----
        int resultat = nombre * 2;

        // ----- Sorties -----
        Console.WriteLine($"Le double de {nombre} est {resultat}");
      `, ['GetIntFromUser']);
      var s = new Sim(); s.wl('Entre un nombre :'); s.inp1('21'); s.wl('Le double de 21 est 42');
      return {
        titre: 'Squelette de programme (Program.cs)', interp: 'Un Program.cs de départ : en-tête, entrées → traitement → sorties, fonctions en bas',
        code: code, sim: s,
        expl: '<p>Le code principal en haut (instructions de niveau supérieur), découpé en <strong>entrées → traitement → sorties</strong>, et les fonctions locales en bas du fichier.</p>',
        variantes: [], liens: lk(['structure-squelette', 'lib-intro-depart', 'algo-decouper'])
      };
    }
  });

  /* ---------------------------------------------------------
     5.5 Texte (string)
     --------------------------------------------------------- */
  // lecture d'un texte (pour les recettes de texte)
  function readText(v, q) {
    return 'Console.Write("' + csq(q) + '");\nstring ' + v + ' = Console.ReadLine() ?? "";';
  }
  function txtRecipe(o) {
    add({
      id: o.id, fam: 'Texte', kw: o.kw, must: o.must, no: o.no, bonus: o.bonus,
      gen: function (p) {
        var v = p.has('phrase') ? 'phrase' : p.has('prenom') && !p.has('phrase') ? 'prenom' : 'mot';
        if (o.v) v = o.v(p, v);
        var q = { phrase: 'Écris une phrase : ', mot: 'Entre un mot : ', prenom: 'Quel est ton prénom ? ', texte: 'Entre un texte : ' }[v];
        var ex = (o.ex && o.ex(p, v)) || { phrase: 'Le chat mange une souris', mot: 'Bonjour', prenom: 'arthur', texte: 'Bonjour tout le monde' }[v];
        var r = o.make(p, v, ex);
        var code = '// ' + r.comment + '\n' + readText(v, q) + '\n\n' + D(r.body);
        var s = new Sim(); s.w(q); s.inp1(ex); r.sim(s, ex);
        return {
          titre: r.titre, interp: r.interp, code: code, sim: s, expl: r.expl,
          variantes: (r.vars || []).map(function (x) { return { titre: x[0], code: x[2] === false ? D(x[1]) : (x[3] ? prog(readText(v, q) + '\n' + D(x[1]), x[3]) : readText(v, q) + '\n' + D(x[1])) }; }),
          liens: lk(r.liens)
        };
      }
    });
  }
  function revStr(t) { return t.split('').reverse().join(''); }
  var VOY = 'aeiouyàâäéèêëîïôöùûü';

  txtRecipe({
    id: 'inverser-texte', kw: { inverser: 6, rebours: 3, mot: 3, texte: 3, phrase: 3, prenom: 2, afficher: 1 }, must: ['inverser rebours', 'mot texte phrase prenom lettre'],
    no: { tableau: 6, liste: 5, nombre: 3, palindrome: 6, 'for': 1 },
    make: function (p, v, ex) {
      return {
        comment: 'Inverse un texte : on le parcourt de la dernière lettre à la première', titre: 'Inverser un ' + (v === 'phrase' ? 'texte' : v), interp: 'Afficher un ' + v + ' à l\'envers',
        body: R`
          string inverse = "";
          for (int i = ${v}.Length - 1; i >= 0; i--) // de la fin vers le début
          {
              inverse += ${v}[i];
          }
          Console.WriteLine($"À l'envers : {inverse}");
        `,
        sim: function (s, t) { s.wl("À l'envers : " + revStr(t)); },
        expl: '<p>Le dernier caractère est à l\'index <code>' + v + '.Length - 1</code> (on compte à partir de 0). La boucle <strong>descend</strong> jusqu\'à 0 et ajoute chaque lettre à <code>inverse</code>.</p>',
        vars: [['Avec ToCharArray et Array.Reverse', R`
          char[] lettres = ${v}.ToCharArray();
          Array.Reverse(lettres);
          string inverse = new string(lettres);
          Console.WriteLine($"À l'envers : {inverse}");
        `], ['Avec la fonction InverserTexte (bibliothèque)', 'Console.WriteLine($"À l\'envers : {InverserTexte(' + v + ')}");', true, ['InverserTexte']]],
        liens: ['string-methodes-inverser', 'boucles-for-rebours', 'InverserTexte']
      };
    }
  });
  txtRecipe({
    id: 'compter-voyelles', kw: { voyelle: 9, compter: 2, phrase: 1 }, must: ['voyelle'],
    make: function (p, v, ex) {
      var cons = /\bconsonne/.test(p.s);
      var n = 0, c = 0; ex.toLowerCase().split('').forEach(function (ch) { if (VOY.indexOf(ch) >= 0) n++; else if (/[a-zçñ]/.test(ch)) c++; });
      return {
        comment: 'Compte les voyelles' + (cons ? ' et les consonnes' : '') + ' d\'un texte', titre: 'Compter les voyelles' + (cons ? ' et consonnes' : ''), interp: 'Compter les voyelles' + (cons ? ' et les consonnes' : '') + ' d\'un(e) ' + v,
        body: cons ? R`
          string voyelles = "aeiouyàâäéèêëîïôöùûü";
          int nbVoyelles = 0;
          int nbConsonnes = 0;
          foreach (char lettre in ${v}.ToLower())
          {
              if (voyelles.Contains(lettre))
              {
                  nbVoyelles++;
              }
              else if (char.IsLetter(lettre))
              {
                  nbConsonnes++;
              }
          }
          Console.WriteLine($"Voyelles : {nbVoyelles}, consonnes : {nbConsonnes}");
        ` : R`
          string voyelles = "aeiouyàâäéèêëîïôöùûü";
          int compteur = 0;
          foreach (char lettre in ${v}.ToLower()) // ToLower : 'A' compte aussi
          {
              if (voyelles.Contains(lettre))
              {
                  compteur++;
              }
          }
          Console.WriteLine($"Il y a {compteur} voyelle(s).");
        `,
        sim: function (s) { if (cons) s.wl('Voyelles : ' + n + ', consonnes : ' + c); else s.wl('Il y a ' + n + ' voyelle(s).'); },
        expl: '<p>On parcourt chaque lettre (<code>foreach</code>) et on regarde si elle fait partie du texte <code>voyelles</code> avec <code>Contains</code>. <code>ToLower()</code> évite de devoir lister les majuscules.</p>',
        vars: [['Avec la fonction CompterVoyelles (bibliothèque)', 'Console.WriteLine($"Il y a {CompterVoyelles(' + v + ')} voyelle(s).");', true, ['CompterVoyelles']]],
        liens: ['boucles-avance-foreach-string', 'string-methodes-contains', 'CompterVoyelles']
      };
    }
  });
  txtRecipe({
    id: 'compter-lettre', kw: { lettre: 4, compter: 4, occurrence: 4, phrase: 2, mot: 1, texte: 1 }, must: ['lettre caractere', 'compter occurrence'],
    no: { voyelle: 6, tableau: 5, mots: 3, demander: 1 },
    bonus: function (p) { return /\b(?:nombre de|combien de|compter les) mots\b|\bcompter (?:les )?lettres\b(?! [a-z]\b)|\bnombre de lettres\b/.test(p.s0) ? -5 : 2; },
    make: function (p, v, ex) {
      var m = /\b(?:lettres?|caracteres?) ([a-z])\b|\bles ([a-z])\b(?! \w+ )|\bde ([a-z]) dans/.exec(p.s0);
      var L = (p.messages[0] && p.messages[0].length === 1 ? p.messages[0] : (m && (m[1] || m[2] || m[3])) || 'e').toLowerCase();
      var n = 0; ex.toLowerCase().split('').forEach(function (ch) { if (ch === L) n++; });
      return {
        comment: 'Compte combien de fois la lettre \'' + L + '\' apparaît', titre: 'Compter la lettre \'' + L + '\'', interp: 'Compter combien de fois la lettre « ' + L + ' » apparaît dans un(e) ' + v,
        body: R`
          char lettreCherchee = '${L}';
          int compteur = 0;
          for (int i = 0; i < ${v}.Length; i++)
          {
              if (char.ToLower(${v}[i]) == lettreCherchee)
              {
                  compteur++;
              }
          }
          Console.WriteLine($"La lettre '{lettreCherchee}' apparaît {compteur} fois.");
        `,
        sim: function (s) { s.wl("La lettre '" + L + "' apparaît " + n + ' fois.'); },
        expl: '<p>On compare chaque caractère <code>' + v + '[i]</code> (un <code>char</code>, entre apostrophes) à la lettre cherchée. <code>char.ToLower</code> compte aussi les majuscules.</p>',
        vars: [['Avec la fonction CompterLettre (bibliothèque)', 'Console.WriteLine($"La lettre \'' + L + '\' apparaît {CompterLettre(' + v + ', \'' + L + '\')} fois.");', true, ['CompterLettre']]],
        liens: ['string-methodes-index', 'algos-classiques-occurrences', 'CompterLettre']
      };
    },
    ex: function () { return 'Le chat mange une belle pomme'; },
    v: function () { return 'phrase'; }
  });
  txtRecipe({
    id: 'compter-mots', kw: { mot: 4, compter: 4, phrase: 2, split: 2 }, must: ['mot', 'compter split'],
    no: { voyelle: 6, tableau: 4, lettre: 2 },
    bonus: function (p) { return /\bmots\b/.test(p.s0) ? 3 : 0; },
    v: function () { return 'phrase'; },
    make: function (p, v, ex) {
      var n = ex.split(' ').filter(function (x) { return x; }).length;
      return {
        comment: 'Compte les mots d\'une phrase', titre: 'Compter les mots d\'une phrase', interp: 'Compter le nombre de mots d\'une phrase (Split)',
        body: R`
          // Split découpe la phrase à chaque espace ; RemoveEmptyEntries ignore les espaces doublés
          string[] mots = ${v}.Split(' ', StringSplitOptions.RemoveEmptyEntries);
          Console.WriteLine($"Il y a {mots.Length} mot(s).");
        `,
        sim: function (s) { s.wl('Il y a ' + n + ' mot(s).'); },
        expl: '<p><code>Split(\' \')</code> renvoie un <strong>tableau</strong> de mots ; sa taille (<code>.Length</code>) est le nombre de mots.</p>',
        vars: [['Afficher chaque mot', R`
          string[] mots = ${v}.Split(' ', StringSplitOptions.RemoveEmptyEntries);
          foreach (string mot in mots)
          {
              Console.WriteLine(mot);
          }
        `]],
        liens: ['string-methodes-split', 'CompterMots']
      };
    }
  });
  txtRecipe({
    id: 'palindrome', kw: { palindrome: 10 }, must: ['palindrome'],
    v: function () { return 'mot'; }, ex: function () { return 'Kayak'; },
    make: function (p, v, ex) {
      return {
        comment: 'Vérifie si un mot est un palindrome (se lit pareil dans les deux sens)', titre: 'Palindrome', interp: 'Vérifier si un mot est un palindrome',
        body: R`
          string propre = ${v}.ToLower().Replace(" ", ""); // sans majuscules ni espaces
          string inverse = "";
          for (int i = propre.Length - 1; i >= 0; i--)
          {
              inverse += propre[i];
          }

          if (propre == inverse)
          {
              Console.WriteLine($"{${v}} est un palindrome !");
          }
          else
          {
              Console.WriteLine($"{${v}} n'est pas un palindrome.");
          }
        `,
        sim: function (s, t) { var pr = t.toLowerCase().replace(/ /g, ''); s.wl(t + (pr === revStr(pr) ? ' est un palindrome !' : " n'est pas un palindrome.")); },
        expl: '<p>On met le mot en minuscules (sinon « K » ≠ « k »), on l\'inverse, puis on compare les deux textes avec <code>==</code>.</p>',
        vars: [['Avec la fonction EstPalindrome (bibliothèque)', R`
          if (EstPalindrome(${v}))
          {
              Console.WriteLine($"{${v}} est un palindrome !");
          }
          else
          {
              Console.WriteLine($"{${v}} n'est pas un palindrome.");
          }
        `, true, ['EstPalindrome']]],
        liens: ['string-methodes-inverser', 'strings-comparer', 'EstPalindrome']
      };
    }
  });
  txtRecipe({
    id: 'majuscules', kw: { majuscule: 8, texte: 1, mot: 1 }, must: ['majuscule'],
    no: { tableau: 3, demander: 1, comparer: 5 },
    make: function (p, v, ex) {
      var first = /premierelettre/.test(p.s);
      return first ? {
        comment: 'Met la première lettre en majuscule et le reste en minuscules', titre: 'Première lettre en majuscule', interp: 'Mettre la 1re lettre d\'un texte en majuscule',
        body: R`
          if (${v}.Length > 0)
          {
              ${v} = char.ToUpper(${v}[0]) + ${v}.Substring(1).ToLower();
          }
          Console.WriteLine(${v});
        `,
        sim: function (s, t) { s.wl(t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()); },
        expl: '<p><code>' + v + '[0]</code> est la première lettre (un <code>char</code>) ; <code>Substring(1)</code> = tout le reste. On vérifie <code>Length &gt; 0</code> pour ne pas planter sur un texte vide.</p>',
        vars: [['Avec MettrePremiereLettreEnMajuscule (bibliothèque)', 'Console.WriteLine(MettrePremiereLettreEnMajuscule(' + v + '));', true, ['MettrePremiereLettreEnMajuscule']]],
        liens: ['string-methodes-majuscules', 'string-methodes-substring', 'lib-premiere-lettre-majuscule']
      } : {
        comment: 'Mettre un texte en majuscules / minuscules', titre: 'Majuscules et minuscules', interp: 'Mettre un texte en MAJUSCULES ou en minuscules',
        body: R`
          Console.WriteLine(${v}.ToUpper()); // TOUT EN MAJUSCULES
          Console.WriteLine(${v}.ToLower()); // tout en minuscules
        `,
        sim: function (s, t) { s.wl(t.toUpperCase()).wl(t.toLowerCase()); },
        expl: '<p><code>ToUpper()</code> et <code>ToLower()</code> <strong>renvoient un nouveau texte</strong> : le texte d\'origine ne change pas (les string sont immuables). Pour le modifier : <code>' + v + ' = ' + v + '.ToUpper();</code></p>',
        vars: [['Comparer sans tenir compte des majuscules', R`
          if (${v}.ToLower() == "oui")
          {
              Console.WriteLine("Tu as dit oui !");
          }
        `]],
        liens: ['string-methodes-majuscules', 'string-methodes-immuable']
      };
    }
  });
  txtRecipe({
    id: 'longueur-texte', kw: { longueur: 9, texte: 1, mot: 1 }, must: ['longueur'],
    no: { tableau: 4, liste: 4, max: 3 },
    make: function (p, v, ex) {
      return {
        comment: 'Nombre de caractères d\'un texte', titre: 'Longueur d\'un texte (.Length)', interp: 'Afficher le nombre de caractères d\'un(e) ' + v,
        body: R`
          Console.WriteLine($"\"{${v}}\" contient {${v}.Length} caractère(s).");
        `,
        sim: function (s, t) { s.wl('"' + t + '" contient ' + t.length + ' caractère(s).'); },
        expl: '<p><code>.Length</code> (sans parenthèses : c\'est une propriété) donne le nombre de caractères, espaces compris. Le dernier caractère est à l\'index <code>Length - 1</code>.</p>',
        vars: [['Vérifier une longueur minimale', R`
          if (${v}.Length < 3)
          {
              Console.WriteLine("Trop court : au moins 3 caractères !");
          }
        `]],
        liens: ['string-methodes-length']
      };
    }
  });
  txtRecipe({
    id: 'substring', kw: { substring: 9, lettre: 1, texte: 1 }, must: ['substring'],
    make: function (p, v, ex) {
      var n = clampN(pick(p.countN, p.nums[0]), 1, 20, 3);
      return {
        comment: 'Extraire un morceau d\'un texte avec Substring', titre: 'Extraire les ' + n + ' premières lettres (Substring)', interp: 'Extraire un morceau d\'un texte (les ' + n + ' premiers caractères)',
        body: R`
          if (${v}.Length >= ${n})
          {
              string debut = ${v}.Substring(0, ${n});   // depuis l'index 0, ${n} caractères
              string reste = ${v}.Substring(${n});      // depuis l'index ${n} jusqu'à la fin
              Console.WriteLine($"Début : {debut}, reste : {reste}");
          }
          else
          {
              Console.WriteLine("Texte trop court !");
          }
        `,
        sim: function (s, t) { s.wl(t.length >= n ? 'Début : ' + t.substr(0, n) + ', reste : ' + t.substr(n) : 'Texte trop court !'); },
        expl: '<p><code>Substring(debut, longueur)</code> : attention, le 2e nombre est une <strong>longueur</strong>, pas une position de fin. Si on dépasse la taille du texte : <code>ArgumentOutOfRangeException</code>, d\'où le test <code>Length &gt;= ' + n + '</code>.</p>',
        vars: [], liens: ['string-methodes-substring']
      };
    }
  });
  txtRecipe({
    id: 'contient', kw: { chercher: 4, texte: 2, phrase: 2, mot: 2, contient: 0 }, must: ['chercher'],
    no: { tableau: 7, liste: 6, nombre: 3, lettre: 1 },
    bonus: function (p) { return p.has('texte', 'phrase', 'mot') ? 2 : -5; },
    v: function () { return 'phrase'; },
    make: function (p, v, ex) {
      var w = (p.messages[0] || 'chat').toLowerCase();
      return {
        comment: 'Chercher un mot dans un texte', titre: 'Chercher un mot dans un texte (Contains)', interp: 'Vérifier si un texte contient « ' + w + ' »',
        body: R`
          if (${v}.ToLower().Contains("${csq(w)}"))
          {
              int position = ${v}.ToLower().IndexOf("${csq(w)}");
              Console.WriteLine($"Trouvé à la position {position} !");
          }
          else
          {
              Console.WriteLine("Pas trouvé.");
          }
        `,
        sim: function (s, t) { var i = t.toLowerCase().indexOf(w); s.wl(i >= 0 ? 'Trouvé à la position ' + i + ' !' : 'Pas trouvé.'); },
        expl: '<p><code>Contains</code> renvoie <code>true</code>/<code>false</code> ; <code>IndexOf</code> donne la <strong>position</strong> (ou -1 si absent). <code>ToLower()</code> ignore les majuscules. Voir aussi <code>StartsWith</code> / <code>EndsWith</code>.</p>',
        vars: [], liens: ['string-methodes-contains', 'string-methodes-indexof']
      };
    }
  });
  txtRecipe({
    id: 'remplacer', kw: { remplacer: 9, texte: 1 }, must: ['remplacer'],
    v: function () { return 'phrase'; },
    make: function (p, v, ex) {
      var a = p.messages[0] || 'chat', b = p.messages[1] || 'chien';
      return {
        comment: 'Remplacer un mot par un autre', titre: 'Remplacer dans un texte (Replace)', interp: 'Remplacer « ' + a + ' » par « ' + b + ' » dans un texte',
        body: R`
          string resultat = ${v}.Replace("${csq(a)}", "${csq(b)}");
          Console.WriteLine(resultat);
        `,
        sim: function (s, t) { s.wl(t.split(a).join(b)); },
        expl: '<p><code>Replace(ancien, nouveau)</code> remplace <strong>toutes</strong> les occurrences et renvoie un nouveau texte (il faut le récupérer dans une variable). Fonctionne aussi avec des <code>char</code> : <code>Replace(\',\', \'.\')</code>.</p>',
        vars: [], liens: ['string-methodes-replace', 'string-methodes-immuable']
      };
    }
  });
  txtRecipe({
    id: 'split', kw: { split: 9, phrase: 2, mot: 2 }, must: ['split'],
    no: { compter: 3 },
    v: function () { return 'phrase'; },
    make: function (p, v, ex) {
      return {
        comment: 'Découper une phrase en mots', titre: 'Découper un texte (Split)', interp: 'Découper une phrase en mots avec Split',
        body: R`
          string[] mots = ${v}.Split(' ', StringSplitOptions.RemoveEmptyEntries);
          for (int i = 0; i < mots.Length; i++)
          {
              Console.WriteLine($"Mot {i + 1} : {mots[i]}");
          }
        `,
        sim: function (s, t) { t.split(' ').filter(function (x) { return x; }).forEach(function (m, i) { s.wl('Mot ' + (i + 1) + ' : ' + m); }); },
        expl: '<p><code>Split(\' \')</code> coupe le texte à chaque espace et renvoie un <code>string[]</code>. Avec un autre séparateur : <code>Split(\';\')</code>, <code>Split(\',\')</code>…</p>',
        vars: [['Recoller avec string.Join', R`
          string[] mots = ${v}.Split(' ');
          Console.WriteLine(string.Join(" - ", mots));
        `]], liens: ['string-methodes-split', 'string-methodes-join']
      };
    }
  });
  txtRecipe({
    id: 'parcourir-texte', kw: { parcourir: 4, lettre: 4, mot: 2, texte: 2, afficher: 1, caractere: 2 }, must: ['lettre caractere', 'parcourir afficher boucle foreach'],
    no: { compter: 5, voyelle: 6, inverser: 5, rebours: 7, tableau: 5, demander: 1, hasard: 4, majuscule: 3, pendu: 5, foreach: 5 },
    bonus: function (p) { return /\b(?:une )?lettre par (?:lettre|ligne)\b|\bchaque lettre\b|\bchaque caractere\b|\blettre une par une\b/.test(p.s0) ? 6 : 0; },
    make: function (p, v, ex) {
      return {
        comment: 'Afficher chaque lettre d\'un texte, une par ligne', titre: 'Parcourir un texte lettre par lettre', interp: 'Parcourir un(e) ' + v + ' et afficher chaque lettre',
        body: R`
          for (int i = 0; i < ${v}.Length; i++)
          {
              Console.WriteLine($"Lettre {i + 1} : {${v}[i]}");
          }
        `,
        sim: function (s, t) { t.split('').forEach(function (c, i) { s.wl('Lettre ' + (i + 1) + ' : ' + c); }); },
        expl: '<p>Un <code>string</code> se parcourt comme un tableau : <code>' + v + '[i]</code> est le caractère numéro <code>i</code> (de 0 à <code>Length - 1</code>).</p>',
        vars: [['Avec foreach', R`
          foreach (char lettre in ${v})
          {
              Console.WriteLine(lettre);
          }
        `]], liens: ['string-methodes-parcourir', 'boucles-avance-foreach-string']
      };
    }
  });

  add({
    id: 'concat', fam: 'Texte', kw: { concat: 8, texte: 1, interpolation: 8 }, must: ['concat interpolation'],
    gen: function (p) {
      var interp = p.has('interpolation');
      var code = D(R`
        string prenom = "Arthur";
        string nom = "Dupont";
        int age = 16;

        // 1) Concaténation avec +
        string complet = prenom + " " + nom;
        Console.WriteLine("Bonjour " + complet + ", tu as " + age + " ans.");

        // 2) Interpolation avec $ (plus lisible)
        Console.WriteLine($"Bonjour {prenom} {nom}, tu as {age} ans.");
        Console.WriteLine($"Dans 5 ans, tu auras {age + 5} ans.");
      `);
      var s = new Sim(); s.wl('Bonjour Arthur Dupont, tu as 16 ans.').wl('Bonjour Arthur Dupont, tu as 16 ans.').wl('Dans 5 ans, tu auras 21 ans.');
      return {
        titre: interp ? 'Interpolation $"…{variable}…"' : 'Coller des textes (concaténation)', interp: interp ? 'Insérer des variables dans un texte avec $"…"' : 'Assembler des textes et des variables',
        code: code, sim: s,
        expl: '<p>Avec <code>+</code>, n\'oublie pas les espaces (<code>" "</code>). Avec <code>$"…"</code>, on écrit les variables entre <code>{ }</code> directement dans le texte, et on peut même y faire des calculs.</p>',
        variantes: [], liens: lk(['strings-concatenation', 'strings-interpolation', 'strings-interpolation-expressions'])
      };
    }
  });
  add({
    id: 'format-decimales', fam: 'Texte', kw: { format: 6, virgule: 2, afficher: 1, arrondi: 6, decimales: 1 }, must: ['format arrondi'],
    no: { tableau: 3, demander: 1 },
    bonus: function (p) { return p.has('format') ? 2 : 1; },
    gen: function (p) {
      var arr = p.has('arrondi') && !p.has('format');
      var code = D(R`
        double prix = 12.3456;

        Console.WriteLine($"{prix:F2}");          // 12,35 : 2 décimales (arrondi à l'affichage)
        Console.WriteLine($"{prix:F0}");          // 12    : aucune décimale
        Console.WriteLine(prix.ToString("F1"));   // 12,3

        double arrondi = Math.Round(prix, 2);     // la VALEUR est arrondie : 12,35
        Console.WriteLine(arrondi);
        Console.WriteLine(Math.Floor(prix));      // 12 : arrondi vers le bas
        Console.WriteLine(Math.Ceiling(prix));    // 13 : arrondi vers le haut
      `);
      var s = new Sim(); s.wl('12,35').wl('12').wl('12,3').wl('12,35').wl('12').wl('13');
      return {
        titre: arr ? 'Arrondir un nombre (Math.Round, Floor, Ceiling)' : 'Afficher 2 chiffres après la virgule (F2)', interp: arr ? 'Arrondir un nombre à virgule' : 'Formater un nombre avec 2 décimales',
        code: code, sim: s,
        expl: '<p><code>{prix:F2}</code> ou <code>prix.ToString("F2")</code> changent seulement l\'<strong>affichage</strong>. <code>Math.Round(prix, 2)</code> change la <strong>valeur</strong>. ' +
          '<code>Math.Floor</code> arrondit vers le bas, <code>Math.Ceiling</code> vers le haut.</p>',
        variantes: [{ titre: 'Arrondir au 5 centimes (CHF)', code: D(R`
          double montant = 12.37;
          double arrondi = Math.Round(montant * 20) / 20; // 12,35
          Console.WriteLine($"{arrondi:F2} CHF");
        `) }],
        liens: lk(['strings-formats', 'conversions-cast', 'lib-arrondir'])
      };
    }
  });
  add({
    id: 'comparer-textes', fam: 'Texte', kw: { comparer: 5, texte: 3, mot: 2 }, must: ['comparer', 'texte mot phrase'],
    no: { nombre: 4, tableau: 4 },
    gen: function (p) {
      var code = D(R`
        Console.Write("Quelle est la capitale de la Suisse ? ");
        string reponse = (Console.ReadLine() ?? "").Trim();

        // ToLower des deux côtés : "BERNE", "berne", "Berne" sont acceptés
        if (reponse.ToLower() == "berne")
        {
            Console.WriteLine("Bravo !");
        }
        else
        {
            Console.WriteLine("Raté, c'est Berne.");
        }
      `);
      var s = new Sim(); s.w('Quelle est la capitale de la Suisse ? '); s.inp1('BERNE'); s.wl('Bravo !');
      return {
        titre: 'Comparer deux textes', interp: 'Comparer du texte sans tenir compte des majuscules',
        code: code, sim: s,
        expl: '<p>On compare des <code>string</code> avec <code>==</code>, mais « Berne » ≠ « berne » : on met tout en minuscules avec <code>ToLower()</code>. <code>Trim()</code> enlève les espaces tapés par erreur.</p>',
        variantes: [{ titre: 'Avec string.Equals', code: D(R`
          string reponse = "BERNE";
          bool juste = string.Equals(reponse, "Berne", StringComparison.OrdinalIgnoreCase);
          Console.WriteLine(juste);
        `) }],
        liens: lk(['strings-comparer', 'conditions-string'])
      };
    }
  });
  add({
    id: 'repeter-caractere', fam: 'Texte', kw: { ligne: 3, etoile: 1, afficher: 1 }, must: ['ligne'],
    no: { boucle: 2, tableau: 4, sautligne: 6, lettre: 3, colonne: 4, grille: 4, triangle: 4, rectangle: 4, imbrique: 4, fichier: 5 },
    bonus: function (p) { return /\bligne (?:de|d) (?:tirets?|etoiles?|egal|=|\*|-|traits?)\b|\btirets?\b|\bseparateur\b|\btrait\b/.test(p.s0) ? 6 : -6; },
    gen: function (p) {
      var n = clampN(pick(p.countN, p.count, p.nums[0]), 1, 120, 30);
      var ch = /etoile|\*/.test(p.s0) ? '*' : /egal|=/.test(p.s0) ? '=' : '-';
      var code = D(R`
        // Une ligne de ${n} fois '${ch}'
        Console.WriteLine(new string('${ch}', ${n}));
      `);
      var s = new Sim(); s.wl(new Array(n + 1).join(ch));
      return {
        titre: 'Ligne de séparation', interp: 'Afficher une ligne de ' + n + ' « ' + ch + ' »',
        code: code, sim: s,
        expl: '<p><code>new string(\'' + ch + '\', ' + n + ')</code> crée un texte qui répète le caractère ' + n + ' fois : pas besoin de boucle.</p>',
        variantes: [{ titre: 'Avec une boucle', code: D(R`
          for (int i = 0; i < ${n}; i++)
          {
              Console.Write("${ch}");
          }
          Console.WriteLine();
        `) }],
        liens: lk(['string-methodes-new-string', 'lib-afficher-ligne'])
      };
    }
  });


  /* ---------------------------------------------------------
     5.6 Conditions
     --------------------------------------------------------- */
  var OPTXT = { '>': 'plus grand que', '>=': 'plus grand ou égal à', '<': 'plus petit que', '<=': 'plus petit ou égal à', '==': 'égal à', '!=': 'différent de' };
  function holds(x, op, v) { return op === '>' ? x > v : op === '>=' ? x >= v : op === '<' ? x < v : op === '<=' ? x <= v : op === '==' ? x === v : x !== v; }
  function pickTrue(op, v, type) {
    var d = type === 'double' ? 0.5 : 1;
    if (op === '>') return v + 2 * d; if (op === '>=') return v + 2 * d; if (op === '<') return v - 2 * d; if (op === '<=') return v - d; if (op === '==') return v; return v + d;
  }
  // texte « alors … sinon … » de la demande
  function thenElse(p) {
    var out = [p.messages[0] || null, p.messages[1] || null];
    var n1 = p.n1, m;
    var reThen = /\b(?:afficher|affiche|affiches|ecrire|ecrit|ecris|dire|dis|montrer|montre|alors)\s+(?:que |qu )?(.+?)(?=\s*[,;]?\s*\bsinon\b|\s*[.!]?\s*$)/g;
    if (!out[0] && (m = reThen.exec(n1)) && m.index > n1.indexOf('si ')) {
      var st = m.index + m[0].length - m[1].length;
      out[0] = cleanMsg(p.orig.substr(st, m[1].length));
    }
    if (!out[1] && (m = /\bsinon\s+(?:il faut |on )?(?:(?:afficher|affiche|ecrire|ecrit|ecris|dire|dis|montrer|montre)\s+)?(?:que |qu )?(.+?)\s*[.!]?\s*$/.exec(n1))) {
      out[1] = cleanMsg(p.orig.substr(m.index + m[0].lastIndexOf(m[1]), m[1].length));
    }
    return out;
  }
  function cleanMsg(t) {
    t = String(t || '').trim().replace(/^["'«“\s]+|["'»”\s.!?,;]+$/g, '');
    if (!t || fold(t).split(/\s+/).length > 7 || /\bqmsg\b/.test(t)) return null;
    return cap(t);
  }
  var DEF_IF = {
    age: ['>=', 18, 'Tu es majeur.', 'Tu es mineur.'], note: ['>=', 4, 'Suffisant !', 'Insuffisant...'], temperature: ['>', 25, 'Il fait chaud !', 'Il ne fait pas trop chaud.'],
    score: ['>=', 100, 'Gagné !', 'Encore un effort !'], prix: ['>', 100, 'C\'est cher !', 'Prix raisonnable.'], vitesse: ['>', 50, 'Excès de vitesse !', 'Vitesse correcte.'],
    taille: ['>=', 1.4, 'Tu peux faire le manège.', 'Trop petit pour le manège.'], poids: ['>', 100, 'Attention au poids !', 'Poids ok.'], heure: ['<', 12, 'Bonjour !', 'Bon après-midi !'],
    nombre: ['>', 0, 'Le nombre est positif.', 'Le nombre est négatif ou nul.']
  };
  add({
    id: 'if-else', fam: 'Conditions', kw: { si: 6, sinon: 3, comparer: 1, age: 1, note: 1 }, must: ['si sinon'],
    no: { switch: 6, boucle: 3, tableau: 5, liste: 5, pair: 6, signe: 4, bissextile: 7, mdp: 5, intervalle: 2, ternaire: 6, sinonsi: 4, logique: 4, fonction: 3, tantque: 4, mystere: 6, palindrome: 6, divisible: 5, max: 2 },
    bonus: function (p) { return (p.cmpOp ? 3 : 0) + (p.min != null && p.max != null ? -4 : 0); },
    gen: function (p) {
      var sj = subj(p, 'int');
      var key = sj.key && DEF_IF[sj.key] ? sj.key : 'nombre';
      var def = DEF_IF[key];
      var isStr = sj.type === 'string' && !p.cmpOp;
      if (isStr) return genIfString(p, sj);
      var type = sj.type === 'double' ? 'double' : 'int';
      var v = sj.name, op = p.cmpOp || def[0], val = p.cmpVal != null ? p.cmpVal : def[1];
      if (type === 'int' && val % 1 !== 0) type = 'double';
      var te = thenElse(p);
      var hasElse = p.has('sinon') || !!te[1] || !p.cmpOp;
      var tMsg = te[0] || (op === def[0] && val === def[1] ? def[2] : 'La condition est vraie.');
      var eMsg = te[1] || (op === def[0] && val === def[1] ? def[3] : 'La condition est fausse.');
      var info = sj.info && sj.info[0] === v ? sj.info : null;
      var q = info ? info[2] : (type === 'double' ? 'Entre un nombre à virgule : ' : 'Entre un nombre entier : ');
      var rc = readCode(v, type, q);
      var cond = v + ' ' + op + ' ' + lit(val, type);
      var code = '// Si ' + v + ' est ' + OPTXT[op] + ' ' + fv(val, type) + ' → « ' + tMsg + ' »' + (hasElse ? ', sinon → « ' + eMsg + ' »' : '') + '\n' + rc.code + '\n\n' +
        'if (' + cond + ')\n{\n    Console.WriteLine("' + csq(tMsg) + '");\n}' + (hasElse ? '\nelse\n{\n    Console.WriteLine("' + csq(eMsg) + '");\n}' : '');
      var x = pickTrue(op, val, type);
      if (key === 'age' && op.charAt(0) === '>') x = Math.max(x, 20);
      if (type === 'int') x = Math.round(x);
      var s = new Sim(); var got = simRead(s, q, rc.err, [type === 'double' ? fd(x) : String(x)], type);
      if (holds(got, op, val)) s.wl(tMsg); else if (hasElse) s.wl(eMsg);
      var expl = '<p>Le programme lit <code>' + v + '</code> (avec <code>TryParse</code>), puis teste la condition <code>' + esc(cond) + '</code>. Si elle est vraie, le premier bloc s\'exécute' + (hasElse ? ', sinon c\'est le bloc du <code>else</code>' : '') + '.</p>' +
        (op === '>' && key === 'age' && val === 18 ? '<p>⚠ Avec <code>&gt; 18</code>, quelqu\'un qui a <strong>exactement 18 ans</strong> est considéré comme mineur : utilise <code>&gt;= 18</code> pour l\'inclure.</p>' : '') +
        '<p>Opérateurs : <code>&gt;</code> <code>&gt;=</code> <code>&lt;</code> <code>&lt;=</code> <code>==</code> (égal, deux signes =) <code>!=</code> (différent).</p>';
      return {
        titre: 'if / else : ' + v + ' ' + op + ' ' + fv(val, type), interp: 'Si ' + v + ' ' + OPTXT[op] + ' ' + fv(val, type) + ' afficher « ' + tMsg + ' »' + (hasElse ? ', sinon « ' + eMsg + ' »' : ''),
        code: code, sim: s, expl: expl,
        variantes: [{ titre: 'En une ligne avec le ternaire ? :', code: rc.code + '\n\nstring message = ' + cond + ' ? "' + csq(tMsg) + '" : "' + csq(eMsg) + '";\nConsole.WriteLine(message);' },
          { titre: 'Sans saisie (valeur fixe pour tester)', code: type + ' ' + v + ' = ' + lit(type === 'int' ? Math.round(x) : x, type) + ';\n\nif (' + cond + ')\n{\n    Console.WriteLine("' + csq(tMsg) + '");\n}\nelse\n{\n    Console.WriteLine("' + csq(eMsg) + '");\n}' }],
        liens: lk([hasElse ? 'conditions-if-else' : 'conditions-if', 'operateurs-comparaison', 'conditions-pieges'])
      };
    }
  });
  function genIfString(p, sj) {
    var v = sj.name, m = /\b(?:est|egal a|vaut|s appelle)\s+([a-z]+)/.exec(p.s0);
    var val = p.messages[0] || (m ? cap(m[1]) : 'Arthur');
    var te = thenElse(p);
    var tMsg = (p.messages.length > 1 ? te[0] : null) || 'Bienvenue ' + val + ' !', eMsg = te[1] || 'Je ne te connais pas.';
    if (p.messages.length > 1) { tMsg = p.messages[1]; eMsg = p.messages[2] || eMsg; }
    var q = sj.info ? sj.info[2] : 'Entre un texte : ';
    var code = D(R`
      // Comparer du texte : == (sans tenir compte des majuscules grâce à ToLower)
      Console.Write("${csq(q)}");
      string ${v} = (Console.ReadLine() ?? "").Trim();

      if (${v}.ToLower() == "${csq(val.toLowerCase())}")
      {
          Console.WriteLine("${csq(tMsg)}");
      }
      else
      {
          Console.WriteLine("${csq(eMsg)}");
      }
    `);
    var s = new Sim(); s.w(q); s.inp1(val); s.wl(tMsg);
    return {
      titre: 'if / else sur du texte', interp: 'Si ' + v + ' vaut « ' + val + ' » afficher « ' + tMsg + ' », sinon « ' + eMsg + ' »',
      code: code, sim: s, expl: '<p>Deux <code>string</code> se comparent avec <code>==</code>. Comme « Arthur » ≠ « arthur », on compare en minuscules (<code>ToLower()</code>).</p>',
      variantes: [], liens: lk(['conditions-string', 'conditions-if-else'])
    };
  }

  var CHAINES = {
    note: { type: 'double', v: 'note', q: 'Entre ta note (1 à 6) : ', cases: [['>=', 5.5, 'Excellent !'], ['>=', 4, 'Suffisant.'], ['>=', 3, 'Insuffisant.']], dflt: 'Très insuffisant.', ex: '4,5' },
    age: { type: 'int', v: 'age', q: 'Quel est ton âge ? ', cases: [['<', 12, 'Tu es un enfant.'], ['<', 18, 'Tu es un ado.'], ['<', 65, 'Tu es un adulte.']], dflt: 'Tu es senior.', ex: '16' },
    temperature: { type: 'double', v: 'temperature', q: 'Température (°C) : ', cases: [['<', 0, 'Il gèle !'], ['<', 15, 'Il fait frais.'], ['<', 25, 'Il fait bon.']], dflt: 'Il fait chaud !', ex: '21,5' },
    nombre: { type: 'int', v: 'nombre', q: 'Entre un nombre entier : ', cases: [['<', 0, 'Le nombre est négatif.'], ['==', 0, 'Le nombre est nul.']], dflt: 'Le nombre est positif.', ex: '-7' },
    imc: { type: 'double', v: 'imc', q: 'Ton IMC : ', cases: [['<', 18.5, 'Maigreur'], ['<', 25, 'Poids normal'], ['<', 30, 'Surpoids']], dflt: 'Obésité', ex: '22,5' }
  };
  function genChain(p, key, title) {
    var c = CHAINES[key];
    var rc = readCode(c.v, c.type, c.q);
    var lines = [];
    c.cases.forEach(function (k, i) {
      lines.push((i ? 'else if (' : 'if (') + c.v + ' ' + k[0] + ' ' + lit(k[1], c.type) + ')', '{', '    Console.WriteLine("' + csq(k[2]) + '");', '}');
    });
    lines.push('else', '{', '    Console.WriteLine("' + csq(c.dflt) + '");', '}');
    var code = '// Plusieurs cas : if / else if / else (testés dans l\'ordre, le premier vrai gagne)\n' + rc.code + '\n\n' + lines.join('\n');
    var s = new Sim(); var x = simRead(s, c.q, rc.err, [c.ex], c.type), msg = c.dflt;
    for (var i = 0; i < c.cases.length; i++) if (holds(x, c.cases[i][0], c.cases[i][1])) { msg = c.cases[i][2]; break; }
    s.wl(msg);
    return {
      titre: title || 'if / else if / else (' + key + ')', interp: 'Plusieurs cas selon ' + (key === 'nombre' ? 'le signe du nombre' : 'la valeur de ' + c.v) + ' (if / else if / else)',
      code: code, sim: s,
      expl: '<p>Les conditions sont testées <strong>de haut en bas</strong> : dès qu\'une est vraie, son bloc s\'exécute et les suivantes sont ignorées. C\'est pour ça qu\'on n\'a pas besoin d\'écrire <code>' + c.v + ' &gt;= 4 &amp;&amp; ' + c.v + ' &lt; 5.5</code>. Le <code>else</code> final attrape tous les autres cas.</p>',
      variantes: [], liens: lk(['conditions-else-if', 'conditions-if-else'])
    };
  }
  add({
    id: 'else-if', fam: 'Conditions', kw: { sinonsi: 8, si: 3, sinon: 2, note: 1, age: 1 }, must: ['sinonsi mention'],
    no: { switch: 4, tableau: 4, boucle: 3, signe: 3 },
    bonus: function (p) { return p.has('sinonsi') ? 2 : -10; },
    gen: function (p) {
      var key = p.subject && CHAINES[p.subject] ? p.subject : (p.has('note') ? 'note' : p.has('age') ? 'age' : p.has('celsius') ? 'temperature' : 'note');
      return genChain(p, key);
    }
  });
  add({
    id: 'mention-note', fam: 'Conditions', kw: { note: 5, si: 2, sinonsi: 2, afficher: 1 }, must: ['note'],
    no: { tableau: 6, liste: 5, moyenne: 5, switch: 5, demander: 1, boucle: 3, notes: 4 },
    bonus: function (p) { return (p.has('mention') || /\bsuffisant|insuffisant\b/.test(p.s) ? 6 : -4) - (p.cmpOp ? 8 : 0); },
    gen: function (p) { return genChain(p, 'note', 'Appréciation selon la note'); }
  });
  add({
    id: 'signe', fam: 'Conditions', kw: { signe: 8, nombre: 2, si: 1 }, must: ['signe'],
    no: { tableau: 5, compter: 3, demander: 4, boucle: 3, liste: 4 },
    gen: function (p) { return genChain(p, 'nombre', 'Positif, négatif ou nul'); }
  });
  add({
    id: 'imc-cat', fam: 'Math', kw: { imc: 9, calcul: 1 }, must: ['imc'],
    gen: function (p) {
      var code = D(R`
        // Calcul de l'IMC (indice de masse corporelle) et catégorie
        double poids;
        Console.Write("Ton poids (kg) : ");
        while (!double.TryParse(Console.ReadLine(), out poids) || poids <= 0)
        {
            Console.Write("${csq(ERR_DBL)}");
        }

        double taille;
        Console.Write("Ta taille (m, ex : 1,75) : ");
        while (!double.TryParse(Console.ReadLine(), out taille) || taille <= 0)
        {
            Console.Write("${csq(ERR_DBL)}");
        }

        double imc = poids / (taille * taille);
        Console.WriteLine($"Ton IMC : {imc:F1}");

        if (imc < 18.5)
        {
            Console.WriteLine("Maigreur");
        }
        else if (imc < 25)
        {
            Console.WriteLine("Poids normal");
        }
        else if (imc < 30)
        {
            Console.WriteLine("Surpoids");
        }
        else
        {
            Console.WriteLine("Obésité");
        }
      `);
      var s = new Sim(); s.w('Ton poids (kg) : '); s.inp1('62,5'); s.w('Ta taille (m, ex : 1,75) : '); s.inp1('1,75');
      var imc = 62.5 / (1.75 * 1.75); s.wl('Ton IMC : ' + ff(imc, 'F1')).wl(imc < 18.5 ? 'Maigreur' : imc < 25 ? 'Poids normal' : imc < 30 ? 'Surpoids' : 'Obésité');
      return {
        titre: 'Calcul de l\'IMC', interp: 'Calculer l\'IMC (poids / taille²) et afficher la catégorie',
        code: code, sim: s, expl: '<p>IMC = poids / (taille × taille), taille en mètres. La chaîne de <code>else if</code> donne la catégorie (testée dans l\'ordre).</p>',
        variantes: [{ titre: 'Avec CalculerIMC et InterpreterIMC (bibliothèque)', code: prog(R`
          double imc = CalculerIMC(62.5, 1.75);
          Console.WriteLine($"IMC : {imc:F1} → {InterpreterIMC(imc)}");
        `, ['CalculerIMC', 'InterpreterIMC']) }],
        liens: lk(['conditions-else-if', 'lib-imc'])
      };
    }
  });

  add({
    id: 'intervalle', fam: 'Conditions', kw: { intervalle: 5, si: 3, nombre: 1, logique: 1 }, must: ['intervalle si'],
    no: { demander: 2, hasard: 5, tableau: 5, boucle: 3, mystere: 6, compter: 4 },
    bonus: function (p) { return p.min != null && p.max != null ? 5 : -6; },
    gen: function (p) {
      var a = pick(p.min, 1), b = pick(p.max, 10), type = (a % 1 || b % 1) ? 'double' : 'int';
      var sj = subj(p, type); var v = sj.type === type || (sj.type === 'double' && type === 'int') ? sj.name : 'nombre';
      if (sj.type === 'double') type = 'double';
      var q = sj.info && sj.info[0] === v ? sj.info[2] : 'Entre un nombre : ';
      var rc = readCode(v, type, q);
      var code = '// Vérifie si ' + v + ' est entre ' + fv(a, type) + ' et ' + fv(b, type) + ' (bornes comprises)\n' + rc.code + '\n\n' +
        'if (' + v + ' >= ' + lit(a, type) + ' && ' + v + ' <= ' + lit(b, type) + ')\n{\n    Console.WriteLine("Dans l\'intervalle !");\n}\nelse\n{\n    Console.WriteLine("En dehors de l\'intervalle.");\n}';
      var x = type === 'int' ? Math.round((a + b) / 2) : (a + b) / 2;
      var s = new Sim(); simRead(s, q, rc.err, [fv(x, type)], type); s.wl("Dans l'intervalle !");
      return {
        titre: 'Vérifier un intervalle (entre ' + fv(a, type) + ' et ' + fv(b, type) + ')', interp: 'Tester si ' + v + ' est entre ' + fv(a, type) + ' et ' + fv(b, type) + ' avec &&',
        code: code, sim: s,
        expl: '<p>En C#, on ne peut pas écrire <code>' + a + ' &lt;= ' + v + ' &lt;= ' + b + '</code> : il faut <strong>deux comparaisons</strong> reliées par <code>&amp;&amp;</code> (ET : les deux doivent être vraies). L\'inverse (« en dehors ») : <code>' + v + ' &lt; ' + a + ' || ' + v + ' &gt; ' + b + '</code>.</p>',
        variantes: [{ titre: 'Redemander tant que ce n\'est pas dans l\'intervalle', code: readCode(v, type, q, a, b).code + '\nConsole.WriteLine($"OK : {' + v + '}");' }],
        liens: lk(['conditions-intervalle', 'operateurs-logiques', 'EstDansIntervalle'])
      };
    }
  });
  add({
    id: 'et-ou', fam: 'Conditions', kw: { logique: 8, si: 2 }, must: ['logique'],
    gen: function (p) {
      var code = D(R`
        int age = 17;
        bool aUnBillet = true;

        // && (ET) : les DEUX conditions doivent être vraies
        if (age >= 16 && aUnBillet)
        {
            Console.WriteLine("Tu peux entrer au concert.");
        }

        // || (OU) : il suffit qu'UNE condition soit vraie
        if (age < 6 || age >= 65)
        {
            Console.WriteLine("Entrée gratuite !");
        }
        else
        {
            Console.WriteLine("Entrée payante.");
        }

        // ! (NON) : inverse la condition
        if (!aUnBillet)
        {
            Console.WriteLine("Il te faut un billet.");
        }
      `);
      var s = new Sim(); s.wl('Tu peux entrer au concert.').wl('Entrée payante.');
      return {
        titre: 'Conditions composées : && || !', interp: 'Combiner des conditions avec ET (&&), OU (||) et NON (!)',
        code: code, sim: s, expl: '<p><code>&amp;&amp;</code> = ET (tout doit être vrai), <code>||</code> = OU (au moins une vraie), <code>!</code> = NON. Utilise des parenthèses pour mélanger : <code>(a || b) &amp;&amp; c</code>.</p>',
        variantes: [], liens: lk(['conditions-operateurs-logiques', 'operateurs-logiques'])
      };
    }
  });
  add({
    id: 'ternaire', fam: 'Conditions', kw: { ternaire: 9 }, must: ['ternaire'],
    gen: function (p) {
      var code = D(R`
        int age = 20;
        // condition ? valeur si vrai : valeur si faux
        string statut = age >= 18 ? "majeur" : "mineur";
        Console.WriteLine($"Tu es {statut}.");

        int nbPoints = 1;
        Console.WriteLine($"Tu as {nbPoints} point{(nbPoints > 1 ? "s" : "")}"); // pluriel
      `);
      var s = new Sim(); s.wl('Tu es majeur.').wl('Tu as 1 point');
      return {
        titre: 'L\'opérateur ternaire ? :', interp: 'Choisir une valeur selon une condition en une ligne (ternaire)',
        code: code, sim: s, expl: '<p><code>condition ? a : b</code> vaut <code>a</code> si la condition est vraie, sinon <code>b</code>. Pratique pour un petit choix ; pour plus de code, garde un <code>if / else</code>.</p>',
        variantes: [], liens: lk(['conditions-ternaire'])
      };
    }
  });
  add({
    id: 'pair-impair', fam: 'Conditions', kw: { pair: 8, nombre: 1, si: 2, demander: 1 }, must: ['pair'],
    no: { boucle: 3, tableau: 6, liste: 5, compter: 4, 'for': 4, afficher: 1, fonction: 8 },
    bonus: function (p) { return /\best (?:il |elle )?(?:pair|impair)|\bsi (?:un |le )?nombre est (?:pair|impair)|\bverifie|\btester|\bsavoir si|\bdire si\b/.test(p.s) ? 5 : 0; },
    gen: function (p) {
      var code = D(R`
        // Pair ou impair ? On regarde le reste de la division par 2
        int nombre;
        Console.Write("Entre un nombre entier : ");
        while (!int.TryParse(Console.ReadLine(), out nombre))
        {
            Console.Write("${csq(ERR_INT)}");
        }

        if (nombre % 2 == 0)
        {
            Console.WriteLine($"{nombre} est pair.");
        }
        else
        {
            Console.WriteLine($"{nombre} est impair.");
        }
      `);
      var s = new Sim(); s.w('Entre un nombre entier : '); s.inp1('7'); s.wl('7 est impair.');
      return {
        titre: 'Nombre pair ou impair', interp: 'Vérifier si un nombre est pair ou impair (modulo %)',
        code: code, sim: s,
        expl: '<p><code>nombre % 2</code> est le <strong>reste</strong> de la division par 2 : 0 → pair, sinon impair. Préfère <code>!= 0</code> à <code>== 1</code> pour « impair » (les négatifs donnent -1).</p>',
        variantes: [{ titre: 'Avec la fonction EstPair (bibliothèque)', code: prog(R`
          int nombre = 7;
          if (EstPair(nombre))
          {
              Console.WriteLine($"{nombre} est pair.");
          }
          else
          {
              Console.WriteLine($"{nombre} est impair.");
          }
        `, ['EstPair']) }, { titre: 'En une ligne avec le ternaire', code: D(R`
          int nombre = 7;
          Console.WriteLine($"{nombre} est {(nombre % 2 == 0 ? "pair" : "impair")}.");
        `) }],
        liens: lk(['operateurs-modulo', 'conditions-if-else', 'EstPair'])
      };
    }
  });
  add({
    id: 'max-deux', fam: 'Conditions', kw: { max: 4, min: 3, comparer: 4, nombre: 2, deux: 1 }, must: ['max min comparer'],
    no: { tableau: 7, liste: 6, hasard: 4, boucle: 3, notes: 3, texte: 4, mot: 4, longueur: 4, fonction: 7 },
    bonus: function (p) { return /\bdeux nombres\b|\b2 nombres\b|\bdes deux\b|\bde deux\b|\bentre deux\b|\blequel\b|\btrois nombres\b|\b3 nombres\b/.test(p.s0) ? 6 : (p.has('demander') ? 0 : -2); },
    gen: function (p) {
      var three = /\btrois nombres\b|\b3 nombres\b/.test(p.s0);
      var wantMin = p.has('min') && !p.has('max');
      if (three) {
        var code3 = D(R`
          // Le plus grand de trois nombres
          int a = 12;
          int b = 47;
          int c = 31;

          int max = a;           // on suppose que a est le plus grand…
          if (b > max)
          {
              max = b;           // …sauf si b est plus grand
          }
          if (c > max)
          {
              max = c;
          }
          Console.WriteLine($"Le plus grand est {max}");
          Console.WriteLine($"Avec Math.Max : {Math.Max(a, Math.Max(b, c))}");
        `);
        var s3 = new Sim(); s3.wl('Le plus grand est 47').wl('Avec Math.Max : 47');
        return { titre: 'Le plus grand de trois nombres', interp: 'Trouver le plus grand de trois nombres', code: code3, sim: s3,
          expl: '<p>On garde le « champion » dans <code>max</code> et on le compare aux autres. <code>Math.Max</code> ne prend que 2 nombres : on peut l\'imbriquer.</p>', variantes: [], liens: lk(['algos-classiques-max-min', 'nombres-puissance-racine']) };
      }
      var w = wantMin ? 'petit' : 'grand', op = wantMin ? '<' : '>';
      var code = D(R`
        // Compare deux nombres et affiche le plus ${w}
        int a;
        Console.Write("Premier nombre : ");
        while (!int.TryParse(Console.ReadLine(), out a))
        {
            Console.Write("${csq(ERR_INT)}");
        }
        int b;
        Console.Write("Deuxième nombre : ");
        while (!int.TryParse(Console.ReadLine(), out b))
        {
            Console.Write("${csq(ERR_INT)}");
        }

        if (a ${op} b)
        {
            Console.WriteLine($"Le plus ${w} est {a}");
        }
        else if (b ${op} a)
        {
            Console.WriteLine($"Le plus ${w} est {b}");
        }
        else
        {
            Console.WriteLine("Les deux nombres sont égaux.");
        }
      `);
      var s = new Sim(); s.w('Premier nombre : '); s.inp1('12'); s.w('Deuxième nombre : '); s.inp1('47'); s.wl('Le plus ' + w + ' est ' + (wantMin ? 12 : 47));
      return {
        titre: 'Le plus ' + w + ' de deux nombres', interp: 'Demander deux nombres et afficher le plus ' + w,
        code: code, sim: s, expl: '<p>Un <code>if / else if / else</code> gère les 3 cas : a plus ' + w + ', b plus ' + w + ', ou égalité. Plus court : <code>Math.' + (wantMin ? 'Min' : 'Max') + '(a, b)</code>.</p>',
        variantes: [{ titre: 'Avec Math.' + (wantMin ? 'Min' : 'Max'), code: D(R`
          int a = 12;
          int b = 47;
          Console.WriteLine($"Le plus ${w} est {Math.${wantMin ? 'Min' : 'Max'}(a, b)}");
        `) }],
        liens: lk(['conditions-else-if', 'nombres-puissance-racine'])
      };
    }
  });
  add({
    id: 'bissextile', fam: 'Conditions', kw: { bissextile: 10 }, must: ['bissextile'],
    gen: function (p) {
      var code = D(R`
        // Une année est bissextile si elle est divisible par 4 mais pas par 100, ou divisible par 400
        int annee;
        Console.Write("Entre une année : ");
        while (!int.TryParse(Console.ReadLine(), out annee))
        {
            Console.Write("${csq(ERR_INT)}");
        }

        if ((annee % 4 == 0 && annee % 100 != 0) || annee % 400 == 0)
        {
            Console.WriteLine($"{annee} est bissextile (366 jours).");
        }
        else
        {
            Console.WriteLine($"{annee} n'est pas bissextile (365 jours).");
        }
      `);
      var s = new Sim(); s.w('Entre une année : '); s.inp1('2024'); s.wl('2024 est bissextile (366 jours).');
      return { titre: 'Année bissextile', interp: 'Vérifier si une année est bissextile', code: code, sim: s,
        expl: '<p>Combinaison de <code>&amp;&amp;</code>, <code>||</code> et <code>%</code>. Les parenthèses rendent la règle lisible. Raccourci .NET : <code>DateTime.IsLeapYear(annee)</code>.</p>', variantes: [], liens: lk(['operateurs-modulo', 'conditions-operateurs-logiques']) };
    }
  });
  add({
    id: 'divisible', fam: 'Conditions', kw: { division: 6, nombre: 1, si: 2 }, must: ['division'],
    no: { tableau: 5, boucle: 3, compter: 4, cast: 4, virgule: 3, modulo: 2, pgcd: 6 },
    bonus: function (p) { return /\bdivisible|\bmultiple de\b/.test(p.s) ? 5 : -5; },
    gen: function (p) {
      var k = Math.round(pick(p.nums[p.nums.length - 1], 3)) || 3;
      var code = D(R`
        int nombre;
        Console.Write("Entre un nombre entier : ");
        while (!int.TryParse(Console.ReadLine(), out nombre))
        {
            Console.Write("${csq(ERR_INT)}");
        }

        // divisible par ${k} ⇔ le reste de la division par ${k} vaut 0
        if (nombre % ${k} == 0)
        {
            Console.WriteLine($"{nombre} est divisible par ${k}.");
        }
        else
        {
            Console.WriteLine($"{nombre} n'est pas divisible par ${k} (reste : {nombre % ${k}}).");
        }
      `);
      var s = new Sim(); s.w('Entre un nombre entier : '); s.inp1(String(k * 7)); s.wl(k * 7 + ' est divisible par ' + k + '.');
      return { titre: 'Divisible par ' + k + ' ?', interp: 'Vérifier si un nombre est divisible par ' + k, code: code, sim: s,
        expl: '<p><code>%</code> donne le reste de la division entière : s\'il vaut 0, la division « tombe juste ».</p>', variantes: [], liens: lk(['operateurs-modulo']) };
    }
  });
  add({
    id: 'modulo', fam: 'Math', kw: { modulo: 7, division: 3, entier: 1 }, must: ['modulo division'],
    no: { pair: 5, si: 2, cast: 2 },
    bonus: function (p) { return p.has('modulo') || /\bdivision entiere\b|\bquotient\b/.test(p.s) ? 3 : -5; },
    gen: function (p) {
      var a = Math.round(pick(p.nums[0], 17)), b = Math.round(pick(p.nums[1], 5)) || 5;
      var code = D(R`
        int a = ${a};
        int b = ${b};
        int quotient = a / b; // division ENTIÈRE entre deux int
        int reste = a % b;    // modulo : le reste
        Console.WriteLine($"{a} / {b} = {quotient} reste {reste}");
        Console.WriteLine($"Division décimale : {(double)a / b}");
      `);
      var s = new Sim(); s.wl(a + ' / ' + b + ' = ' + Math.trunc(a / b) + ' reste ' + (a % b)).wl('Division décimale : ' + fd(a / b));
      return { titre: 'Division entière et modulo', interp: 'Quotient et reste de ' + a + ' / ' + b, code: code, sim: s,
        expl: '<p>Entre deux <code>int</code>, <code>/</code> donne la partie entière et <code>%</code> le reste. Pour un résultat à virgule : <code>(double)a / b</code>.</p>', variantes: [], liens: lk(['operateurs-modulo', 'operateurs-division-entiere']) };
    }
  });

  /* ---------------------------------------------------------
     5.7 switch
     --------------------------------------------------------- */
  function switchCases(v, cases, dflt, isStr) {
    var L = ['switch (' + v + ')', '{'];
    cases.forEach(function (c) {
      (Array.isArray(c[0]) ? c[0] : [c[0]]).forEach(function (k) { L.push('    case ' + (isStr === 'char' ? "'" + k + "'" : isStr ? '"' + k + '"' : k) + ':'); });
      L.push('        Console.WriteLine("' + csq(c[1]) + '");', '        break;');
    });
    L.push('    default:', '        Console.WriteLine("' + csq(dflt) + '");', '        break;', '}');
    return L.join('\n');
  }
  var JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
  add({
    id: 'switch-jours', fam: 'switch', kw: { 'switch': 4, jour: 6, semaine: 1 }, must: ['jour'],
    no: { tableau: 4, mois: 5, date: 3, liste: 4 },
    bonus: function (p) { return p.has('switch') ? 3 : (p.has('si', 'afficher', 'demander') ? 0 : -3); },
    gen: function (p) {
      var rc = readCode('numeroJour', 'int', 'Numéro du jour (1 à 7) : ');
      var code = '// Affiche le nom du jour à partir de son numéro (1 = lundi)\n' + rc.code + '\n\n' +
        switchCases('numeroJour', JOURS.map(function (j, i) { return [i + 1, j]; }), 'Ce numéro de jour n\'existe pas !');
      var s = new Sim(); simRead(s, 'Numéro du jour (1 à 7) : ', rc.err, ['3'], 'int'); s.wl('Mercredi');
      return {
        titre: 'switch sur le jour de la semaine', interp: 'switch : numéro (1-7) → nom du jour',
        code: code, sim: s,
        expl: '<p>Le <code>switch</code> compare <code>numeroJour</code> à chaque <code>case</code>. Chaque cas se termine par <code>break</code> ; <code>default</code> attrape les valeurs non prévues (0, 8…).</p>',
        variantes: [{ titre: 'Semaine ou week-end (plusieurs case ensemble)', code: rc.code + '\n\n' + switchCases('numeroJour', [[[1, 2, 3, 4, 5], 'Jour de semaine : au boulot !'], [[6, 7], 'Week-end !']], 'Numéro invalide') },
          { titre: 'Avec un tableau (sans switch)', code: D(R`
            string[] jours = { "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche" };
            int numeroJour = 3;
            Console.WriteLine(jours[numeroJour - 1]); // index = numéro - 1
          `) },
          { titre: 'Expression switch (C# moderne)', code: D(R`
            int numeroJour = 3;
            string nom = numeroJour switch
            {
                1 => "Lundi",
                2 => "Mardi",
                3 => "Mercredi",
                4 => "Jeudi",
                5 => "Vendredi",
                6 => "Samedi",
                7 => "Dimanche",
                _ => "Inconnu"
            };
            Console.WriteLine(nom);
          `) }],
        liens: lk(['switch-syntaxe', 'switch-int', 'switch-plusieurs-case', 'switch-expression'])
      };
    }
  });
  add({
    id: 'switch-mois', fam: 'switch', kw: { 'switch': 3, mois: 7 }, must: ['mois'],
    no: { tableau: 3 },
    gen: function (p) {
      var rc = readCode('mois', 'int', 'Numéro du mois (1 à 12) : ');
      var code = '// Nombre de jours dans un mois (année non bissextile)\n' + rc.code + '\n\n' +
        switchCases('mois', [[[1, 3, 5, 7, 8, 10, 12], '31 jours'], [[4, 6, 9, 11], '30 jours'], [2, '28 jours (29 si année bissextile)']], 'Ce mois n\'existe pas !');
      var s = new Sim(); simRead(s, 'Numéro du mois (1 à 12) : ', rc.err, ['4'], 'int'); s.wl('30 jours');
      return { titre: 'switch sur le mois', interp: 'switch : numéro du mois → nombre de jours', code: code, sim: s,
        expl: '<p>Plusieurs <code>case</code> à la suite partagent le même code : c\'est le seul « regroupement » permis en C# (pas de code entre eux).</p>', variantes: [], liens: lk(['switch-plusieurs-case', 'switch-int']) };
    }
  });
  add({
    id: 'switch-note', fam: 'switch', kw: { 'switch': 5, note: 5 }, must: ['switch', 'note'],
    gen: function (p) {
      var rc = readCode('note', 'int', 'Ta note (1 à 6) : ', 1, 6);
      var code = '// Appréciation selon une note entière\n' + rc.code + '\n\n' + switchCases('note', [[6, 'Excellent !'], [5, 'Très bien'], [4, 'Suffisant'], [[1, 2, 3], 'Insuffisant']], 'Note impossible');
      var s = new Sim(); simRead(s, 'Ta note (1 à 6) : ', rc.err, ['5'], 'int', rc.ok); s.wl('Très bien');
      return { titre: 'switch sur une note', interp: 'switch : note (1 à 6) → appréciation', code: code, sim: s,
        expl: '<p>Un <code>switch</code> ne marche qu\'avec des valeurs <strong>exactes</strong> (pas de <code>&gt;= 4</code>) : idéal pour des notes entières. Pour des notes à virgule, utilise <code>if / else if</code>.</p>', variantes: [], liens: lk(['switch-int', 'switch-vs-if']) };
    }
  });
  add({
    id: 'switch-operateur', fam: 'switch', kw: { 'switch': 4, operateur: 1, calculatrice: 3, caractere: 2 }, must: ['switch', 'calculatrice caractere'],
    gen: function (p) {
      var code = D(R`
        double a = 12;
        double b = 4;
        Console.Write("Opérateur (+ - * /) : ");
        string saisie = Console.ReadLine() ?? "";
        char operateur = saisie.Length > 0 ? saisie[0] : ' ';

        switch (operateur)
        {
            case '+':
                Console.WriteLine($"{a} + {b} = {a + b}");
                break;
            case '-':
                Console.WriteLine($"{a} - {b} = {a - b}");
                break;
            case '*':
                Console.WriteLine($"{a} * {b} = {a * b}");
                break;
            case '/':
                Console.WriteLine($"{a} / {b} = {a / b}");
                break;
            default:
                Console.WriteLine("Opérateur inconnu");
                break;
        }
      `);
      var s = new Sim(); s.w('Opérateur (+ - * /) : '); s.inp1('*'); s.wl('12 * 4 = 48');
      return { titre: 'switch sur un char (opérateur)', interp: 'switch sur un caractère : + - * /', code: code, sim: s,
        expl: '<p>Avec un <code>char</code>, les <code>case</code> s\'écrivent entre apostrophes : <code>case \'+\':</code>.</p>', variantes: [], liens: lk(['switch-char']) };
    }
  });
  add({
    id: 'switch-texte', fam: 'switch', kw: { 'switch': 6, texte: 3, couleur: 2, mot: 1 }, must: ['switch'],
    no: { jour: 5, mois: 5, note: 5, menu: 5, calculatrice: 4, caractere: 3, choix: 3, nombre: 2 },
    gen: function (p) {
      var code = D(R`
        // switch sur un texte : un feu de signalisation
        Console.Write("Couleur du feu (rouge, orange, vert) : ");
        string couleur = (Console.ReadLine() ?? "").Trim().ToLower();

      `) + '\n' + switchCases('couleur', [['rouge', 'Stop !'], ['orange', 'Ralentis...'], ['vert', 'Tu peux passer.']], 'Ce n\'est pas une couleur de feu.', true);
      var s = new Sim(); s.w('Couleur du feu (rouge, orange, vert) : '); s.inp1('Vert'); s.wl('Tu peux passer.');
      return { titre: 'switch sur un texte (string)', interp: 'switch sur un string (feu rouge / orange / vert)', code: code, sim: s,
        expl: '<p>Les <code>case</code> d\'un string s\'écrivent entre guillemets. La comparaison respecte les majuscules : d\'où le <code>ToLower()</code> sur la saisie.</p>', variantes: [], liens: lk(['switch-string', 'switch-syntaxe']) };
    }
  });

  var MENU_DEF = ['Jouer', 'Voir les règles', 'Options', 'Scores', 'Crédits', 'Aide', 'Profil', 'Boutique'];
  function menuOptions(p, n) {
    var opts = p.messages.length >= 2 ? p.messages.slice() : MENU_DEF.slice(0, Math.max(1, n - 1)).concat(['Quitter']);
    return opts;
  }
  add({
    id: 'menu', fam: 'switch', kw: { menu: 8, choix: 3, 'switch': 3, option: 1 }, must: ['menu choix'],
    no: { boucle: 3, tantque: 3, rejouer: 3, tableau: 3 },
    bonus: function (p) { return p.has('menu') ? 2 : -4; },
    gen: function (p) {
      var n = clampN(pick(p.countN, p.count, p.nums[0]), 2, 8, 3);
      var opts = menuOptions(p, n); n = opts.length;
      var L = ['// Menu à ' + n + ' choix avec switch', 'Console.WriteLine("===== MENU =====");'];
      opts.forEach(function (o, i) { L.push('Console.WriteLine("' + (i + 1) + '. ' + csq(o) + '");'); });
      var rc = readCode('choix', 'int', 'Ton choix : ', 1, n);
      L.push(rc.code, '');
      var sw = ['switch (choix)', '{'];
      opts.forEach(function (o, i) { sw.push('    case ' + (i + 1) + ':', '        Console.WriteLine("' + (/quitter/i.test(o) ? 'Au revoir !' : 'Tu as choisi : ' + csq(o)) + '");', '        break;'); });
      sw.push('    default:', '        Console.WriteLine("Choix invalide.");', '        break;', '}');
      var code = L.join('\n') + '\n' + sw.join('\n');
      var s = new Sim(); s.wl('===== MENU ====='); opts.forEach(function (o, i) { s.wl((i + 1) + '. ' + o); });
      var x = simRead(s, 'Ton choix : ', rc.err, [String(n + 3), '1'], 'int', rc.ok); s.wl(/quitter/i.test(opts[x - 1]) ? 'Au revoir !' : 'Tu as choisi : ' + opts[x - 1]);
      return {
        titre: 'Menu à ' + n + ' choix (switch)', interp: 'Afficher un menu de ' + n + ' options, lire le choix (1 à ' + n + ') et agir avec un switch',
        code: code, sim: s,
        expl: '<p>On affiche les options, on lit un <strong>numéro validé</strong> (TryParse + bornes), puis le <code>switch</code> exécute le bon cas. Pour que le menu revienne après chaque action, mets le tout dans une boucle (voir variante).</p>',
        variantes: [{ titre: 'Menu en boucle jusqu\'à « Quitter »', code: genMenuLoop(p).code }],
        liens: lk(['switch-menu', 'boucles-while-intervalle', 'lib-jeux-menu'])
      };
    }
  });
  function genMenuLoop(p) {
    var n = clampN(pick(p.countN, p.count, p.nums[0]), 2, 8, 3);
    var opts = menuOptions(p, n); n = opts.length;
    if (!/quitter/i.test(opts[n - 1])) { opts.push('Quitter'); n++; }
    var L = ['// Menu qui revient tant qu\'on ne choisit pas « Quitter »', 'int choix;', 'do', '{', '    Console.WriteLine();', '    Console.WriteLine("===== MENU =====");'];
    opts.forEach(function (o, i) { L.push('    Console.WriteLine("' + (i + 1) + '. ' + csq(o) + '");'); });
    L.push(ind(readCode('choix', 'int', 'Ton choix : ', 1, n, false).code, 4), '');
    L.push('    switch (choix)', '    {');
    opts.forEach(function (o, i) {
      L.push('        case ' + (i + 1) + ':', '            Console.WriteLine("' + (i === n - 1 ? 'Au revoir !' : '→ ' + csq(o)) + '");', '            break;');
    });
    L.push('    }', '} while (choix != ' + n + ');');
    var s = new Sim();
    var show = function () { s.wl(); s.wl('===== MENU ====='); opts.forEach(function (o, i) { s.wl((i + 1) + '. ' + o); }); };
    show(); s.w('Ton choix : '); s.inp1('1'); s.wl('→ ' + opts[0]);
    show(); s.w('Ton choix : '); s.inp1(String(n)); s.wl('Au revoir !');
    return { code: L.join('\n'), sim: s, n: n };
  }
  add({
    id: 'menu-boucle', fam: 'Programmes', kw: { menu: 7, boucle: 3, tantque: 3, dowhile: 3, sortir: 2, rejouer: 1 }, must: ['menu'],
    bonus: function (p) { return p.has('boucle', 'tantque', 'dowhile', 'sortir', 'infinie', 'rejouer') || /\bquitter|revient|reafficher|principal\b/.test(p.s) ? 4 : -3; },
    gen: function (p) {
      var g = genMenuLoop(p);
      return {
        titre: 'Menu principal en boucle', interp: 'Menu de ' + g.n + ' options qui revient après chaque choix, jusqu\'à « Quitter »',
        code: g.code, sim: g.sim,
        expl: '<p>Le <code>do…while</code> réaffiche le menu tant que le choix n\'est pas « Quitter » (' + g.n + '). La variable <code>choix</code> est déclarée <strong>avant</strong> le <code>do</code> pour être visible dans la condition du <code>while</code>.</p>',
        variantes: [], liens: lk(['algos-classiques-menu', 'switch-menu', 'lib-jeux-menu'])
      };
    }
  });


  /* ---------------------------------------------------------
     5.8 Collections : tableau ou List × type × source × opérations
         (un seul générateur, pour que toutes les combinaisons soient cohérentes)
     --------------------------------------------------------- */
  var NOUN2ARR = {
    note: ['notes', 'Note', 'double'], notes: ['notes', 'Note', 'double'], prenom: ['prenoms', 'Prénom', 'string'], prenoms: ['prenoms', 'Prénom', 'string'], nom: ['noms', 'Nom', 'string'], noms: ['noms', 'Nom', 'string'],
    age: ['ages', 'Âge', 'int'], ages: ['ages', 'Âge', 'int'], prix: ['prix', 'Prix', 'double'], temperature: ['temperatures', 'Température', 'double'], temperatures: ['temperatures', 'Température', 'double'],
    score: ['scores', 'Score', 'int'], scores: ['scores', 'Score', 'int'], mot: ['mots', 'Mot', 'string'], mots: ['mots', 'Mot', 'string'], ville: ['villes', 'Ville', 'string'], villes: ['villes', 'Ville', 'string'],
    fruit: ['fruits', 'Fruit', 'string'], fruits: ['fruits', 'Fruit', 'string'], couleur: ['couleurs', 'Couleur', 'string'], couleurs: ['couleurs', 'Couleur', 'string'],
    eleve: ['eleves', 'Élève', 'string'], eleves: ['eleves', 'Élève', 'string'], ami: ['amis', 'Ami', 'string'], amis: ['amis', 'Ami', 'string'], animaux: ['animaux', 'Animal', 'string'],
    course: ['courses', 'Article', 'string'], courses: ['courses', 'Article', 'string'], article: ['articles', 'Article', 'string'], articles: ['articles', 'Article', 'string'],
    joueur: ['joueurs', 'Joueur', 'string'], joueurs: ['joueurs', 'Joueur', 'string'], question: ['questions', 'Question', 'string'], questions: ['questions', 'Question', 'string'], carte: ['cartes', 'Carte', 'string'], cartes: ['cartes', 'Carte', 'string'],
    lettre: ['lettres', 'Lettre', 'char'], lettres: ['lettres', 'Lettre', 'char'], caractere: ['caracteres', 'Caractère', 'char'], caracteres: ['caracteres', 'Caractère', 'char'],
    entier: ['nombres', 'Nombre', 'int'], entiers: ['nombres', 'Nombre', 'int'], essai: ['essais', 'Essai', 'int'], essais: ['essais', 'Essai', 'int'],
    valeur: ['valeurs', 'Valeur', null], valeurs: ['valeurs', 'Valeur', null], nombre: ['nombres', 'Nombre', null], nombres: ['nombres', 'Nombre', null], chiffre: ['chiffres', 'Chiffre', 'int'], chiffres: ['chiffres', 'Chiffre', 'int']
  };
  var EXV = {
    int: [12, 5, 8, 21, 3, 17, 9, 14, 6, 11, 2, 19, 7, 15, 4, 20, 1, 18, 10, 13],
    ages: [16, 17, 15, 18, 16, 19, 17, 15, 20, 16], scores: [120, 85, 240, 60, 150, 95, 210, 75, 180, 130], essais: [50, 25, 37, 31, 34, 33, 30, 29, 32, 28],
    notes: [4.5, 5, 3.5, 6, 4, 5.5, 2.5, 4.5, 5, 3], double: [12.5, 3.2, 7.8, 15, 9.9, 4.25, 11.6, 2.4, 8, 6.75],
    temperatures: [12.5, 15, 9.5, 18, 21.5, 17, 14.5, 11, 19.5, 16], prix: [3.5, 12.9, 2.2, 7.95, 19.9, 1.5, 4.8, 9.9, 15, 6.4],
    prenoms: ['Alice', 'Bruno', 'Chloé', 'David', 'Emma', 'Félix', 'Gaëlle', 'Hugo', 'Inès', 'Jules'], noms: ['Dupont', 'Martin', 'Favre', 'Rochat', 'Muller', 'Bonvin', 'Gerber', 'Meier', 'Rey', 'Blanc'],
    eleves: ['Alice', 'Bruno', 'Chloé', 'David', 'Emma', 'Félix', 'Gaëlle', 'Hugo', 'Inès', 'Jules'], amis: ['Léa', 'Tom', 'Nina', 'Luca', 'Sara', 'Noé', 'Zoé', 'Malik', 'Elsa', 'Yann'],
    mots: ['soleil', 'maison', 'chat', 'ordinateur', 'pomme', 'école', 'jardin', 'voiture', 'livre', 'table'],
    villes: ['Genève', 'Lausanne', 'Berne', 'Zurich', 'Bâle', 'Sion', 'Neuchâtel', 'Fribourg', 'Lugano', 'Coire'],
    fruits: ['pomme', 'banane', 'kiwi', 'fraise', 'orange', 'poire', 'cerise', 'abricot', 'mangue', 'ananas'],
    couleurs: ['rouge', 'vert', 'bleu', 'jaune', 'violet', 'orange', 'rose', 'noir', 'blanc', 'gris'],
    courses: ['pain', 'lait', 'pommes', 'fromage', 'beurre', 'riz', 'pâtes', 'oeufs', 'café', 'sucre'], articles: ['pain', 'lait', 'pommes', 'fromage', 'beurre', 'riz', 'pâtes', 'oeufs', 'café', 'sucre'],
    joueurs: ['Léa', 'Tom', 'Nina', 'Luca', 'Sara', 'Noé', 'Zoé', 'Malik', 'Elsa', 'Yann'], questions: ['Capitale de la Suisse ?', 'Combien font 7 x 8 ?', 'Combien de jours dans une semaine ?', 'Quelle est la couleur du ciel ?', 'Combien de pattes a un chat ?'],
    cartes: ['As de pique', 'Roi de coeur', 'Dame de trèfle', '7 de carreau', 'Valet de pique', '10 de coeur'],
    animaux: ['chat', 'chien', 'lapin', 'cheval', 'poule', 'vache', 'renard', 'ours', 'loup', 'lion'],
    char: ['b', 'o', 'n', 'j', 'o', 'u', 'r', 'C', 'e', 'x'], lettres: ['c', 'h', 'a', 't', 'o', 'i', 's', 'e', 'a', 'u'],
    bool: [true, false, true, true, false, false, true, false, true, true]
  };
  // type des éléments demandé dans la phrase (jamais un type par défaut qui contredit la phrase)
  function elemType(p) {
    var s = p.s0;
    if (/\bchars?\b|\bcaracteres?\b/.test(s)) return 'char';
    if (p.typeBool && /\bbool|booleen/.test(s)) return 'bool';
    if (/\blettres?\b/.test(s) && !/\b(mots?|prenoms?|phrases?|textes?|strings?|noms?)\b/.test(s.replace(/\b(?:faire|former|construire|creer|en|obtenir) (?:un|le) mot\b/g, ' '))) return 'char';
    if (/\bstrings?\b|\btextes?\b|\bchaines?\b/.test(s)) return 'string';
    if (/\b(entiers?|int)\b/.test(s)) return 'int';
    if (/\b(nombres? a virgule|virgule|decimal\w*|doubles?|reels?|float)\b/.test(s)) return 'double';
    return null;
  }
  function collSpec(p) {
    var T = elemType(p);
    var noun = p.countNoun ? p.countNoun.replace(/s$/, '') : null, sp = null;
    if (noun && NOUN2ARR[noun] && (!T || !NOUN2ARR[noun][2] || NOUN2ARR[noun][2] === T || T === 'double' && NOUN2ARR[noun][2] === 'int')) sp = NOUN2ARR[noun];
    if (!sp) {
      var ks = Object.keys(NOUN2ARR);
      for (var i = 0; i < ks.length; i++) {
        var e = NOUN2ARR[ks[i]];
        if (e[2] && new RegExp('\\b' + ks[i] + '\\b').test(p.s0) && (!T || e[2] === T)) { sp = e; break; }
      }
    }
    if (!T) T = sp && sp[2] ? sp[2] : (p.type === 'double' ? 'double' : p.typeTxt ? 'string' : 'int');
    var name, label;
    if (sp && (!sp[2] || sp[2] === T || (sp[2] === 'int' && T === 'double'))) { name = sp[0]; label = sp[1]; }
    else if (T === 'char') { name = /\blettre/.test(p.s0) ? 'lettres' : 'caracteres'; label = name === 'lettres' ? 'Lettre' : 'Caractère'; }
    else if (T === 'string') { name = 'mots'; label = 'Mot'; }
    else if (T === 'double') { name = 'valeurs'; label = 'Valeur'; }
    else if (T === 'bool') { name = 'reponses'; label = 'Réponse'; }
    else { name = 'nombres'; label = 'Nombre'; }
    if (T === 'char' && name !== 'lettres' && name !== 'caracteres') { name = 'caracteres'; label = 'Caractère'; }
    var ex = EXV[name] || EXV[T] || EXV.int;
    if (T === 'char') ex = EXV[name === 'lettres' ? 'lettres' : 'char'];
    if (T === 'bool') ex = EXV.bool;
    return { type: T, name: name, label: label, ex: ex };
  }
  function arrSpec(p) { return collSpec(p); }  // (utilisé par d'autres recettes)

  var INDEF_RE = /\bindefini\w*|\billimite\w*|\bsans limite|\bpas de limite|\bautant (?:qu|de)|\bnombre inconnu|\bsait pas (?:a l avance )?combien|\bon sait pas\b|\btant qu (?:il|elle|on|l utilisateur|le joueur) (?:le )?(?:veut|en a envie)|\bjusqu a ce qu|\bjusqu a (?:fin|0|zero|stop|rien|vide|q|qmsg)\b|\bjusqu au (?:mot )?fin\b|\b(?:tape|tapes|ecrit|entre|rentre|saisit)\w* rien\b|\bligne vide|\bsaisie vide|\bqu (?:il|on|elle) veut\b|\bqu (?:il|on) veu(?:t|lent)\b|\bpeut (?:en )?ajouter (?:autant|plein|beaucoup)|\btaille variable|\bnombre variable/;
  var SIZEU_RE = /\bdemande(?:r|s)? (?:d abord )?la taille (?:du tableau|de la liste)|\bdemander la taille puis\b|\btaille (?:du tableau |de la liste )?(?:est )?(?:demandee|choisie|donnee|saisie|entree)|\bchoisi(?:t|r) (?:la taille|combien)|\b(?:l utilisateur|il|elle|on) (?:dit|donne) combien de\b|\bcombien (?:de \w+ )?(?:il|elle|l utilisateur|on) (?:veut|va|souhaite)|\bnombre de cases? (?:demande|choisi)|\btaille choisie\b/;
  // « en choisir un au hasard », « piocher », « tirer au sort » = choisir UN élément (pas remplir au hasard)
  var PICK_RE = /\b(?:choisir|choisis|choisit|tirer|tire|tirez|piocher|pioche|prendre|prends|prend|selectionner|selectionne|sortir|donner|poser|afficher|affiche) (?:au hasard |au sort )?(?:un|une|1|le|la)\b(?: (?!tableau|liste|grille|tablo)\w+)? (?:au hasard|au sort)\b|\b(?:un|une) (?!tableau|liste|grille|tablo)\w+ au hasard\b|\bau hasard (?:un|une|dans|parmi)\b|\btirer au sort\b|\btire au sort\b|\bau sort (?:un|une|le|la)\b|\bpiocher\b|\ben (?:choisir|tirer|prendre) (?:un|une)\b|\bpris au hasard\b/;
  var ORD_RX = '(premier|premiere|1er|1ere|deuxieme|second|seconde|2e|2eme|troisieme|3e|3eme|quatrieme|4e|4eme|cinquieme|5e|5eme|dernier|derniere)';
  var ORD_FR = ['Premier', 'Deuxième', 'Troisième', 'Quatrième', 'Cinquième'];
  function ordIndex(w) {
    if (/^(dernier|derniere)$/.test(w)) return 'last';
    if (/^(premier|premiere|1er|1ere)$/.test(w)) return 0;
    if (/^(deuxieme|second|seconde|2e|2eme)$/.test(w)) return 1;
    if (/^(troisieme|3e|3eme)$/.test(w)) return 2;
    if (/^(quatrieme|4e|4eme)$/.test(w)) return 3;
    return 4;
  }
  // valeur à chercher écrite dans la phrase (« chercher "Zoé" », « vérifier si 42 est dans … »)
  function findTarget(p, T) {
    var num = T === 'int' || T === 'double';
    if (p.messages.length && (T === 'string' || (T === 'char' && p.messages[0].length === 1))) return T === 'char' ? p.messages[0] : p.messages[0];
    var m0 = /\bsi\s+(-?\d+(?:\.\d+)?)\s+contient\b/.exec(p.s) || /\b(?:chercher|cherche|trouver|trouve|rechercher|recherche|verifier si|verifie si)\w* (?:le |la |si )?(?:nombre |valeur )?(-?\d+(?:\.\d+)?)\b/.exec(p.s0);
    if (m0 && num) return +m0[1];
    if (T === 'char') { var mc = /\b(?:lettre|caractere) ([a-z])\b/.exec(p.s0); if (mc) return mc[1]; }
    return null;
  }
  function collMode(p) {
    var m = {};
    m.indef = INDEF_RE.test(p.s0);
    m.sizeUser = SIZEU_RE.test(p.s0) && !/\bsait pas\b/.test(p.s0);
    if (m.sizeUser) m.indef = false;
    m.stop = '';
    var T = collSpec(p).type, num = T === 'int' || T === 'double';
    if (num && /\b(?:tape|tapes|entre|rentre|saisit|ecrit)\w* (?:un )?0\b|\bjusqu a (?:0|zero)\b|\b0 pour (?:arreter|finir|terminer|quitter)\b/.test(p.s0)) m.stop = '0';
    else if (/\bfin\b/.test(p.s0)) m.stop = 'fin';
    else if (/\bstop\b/.test(p.s0)) m.stop = 'stop';
    if (m.indef && p.messages.length === 1 && /^[\wÀ-ÿ]+$/.test(p.messages[0].trim())) m.stop = p.messages[0].trim().toLowerCase();
    m.fill = p.has('hasard') ? 'hasard' : (p.has('demander') || m.indef || m.sizeUser || /\brempli\w* par l utilisateur|\bl utilisateur (?:remplit|tape|entre|rentre|choisit|ecrit)|\brentrer\b|\bau clavier\b|\bqu il tape\b|\bentrer des\b|\btaper des\b/.test(p.s0)) ? 'saisie' : 'fixe';
    if (p.has('hasard') && (m.indef || m.sizeUser)) m.fill = 'hasard';
    // « en choisir un au hasard » : le hasard sert à CHOISIR un élément, pas à remplir le tableau
    if (PICK_RE.test(p.s0) && m.fill === 'hasard' && !/\b(?:rempli\w*|nombres?|entiers?|valeurs?|lettres?|caracteres?) au hasard\b/.test(p.s0)) m.fill = m.indef || m.sizeUser || p.has('demander') ? 'saisie' : 'fixe';
    return m;
  }
  function collOps(p, forced) {
    var o = {}, s = p.s0;
    o.somme = p.has('somme') || forced === 'somme';
    o.moyenne = p.has('moyenne') || forced === 'moyenne';
    o.max = p.has('max') || forced === 'max';
    o.min = p.has('min') || forced === 'min';
    o.trier = p.has('trier', 'croissant') || /\balphabetique\b/.test(s) || forced === 'trier';
    o.desc = o.trier && (/\bdecroissant|du plus grand au plus petit\b/.test(p.s) || (p.reverse && !/\bcroissant\b/.test(p.s)));
    o.inverser = (p.has('inverser') || (p.has('rebours') && !o.trier)) || forced === 'inverser';
    o.supprimer = p.has('supprimer') || /\benlever un|\bretirer un/.test(s);
    o.sansDoublons = /\bdoublons?\b/.test(s) && /\b(?:enlever|supprimer|retirer|sans|eliminer|enleve|supprime)\b/.test(s);
    o.doublons = /\bdoublons?\b/.test(s) && !o.sansDoublons;
    if (o.sansDoublons) o.supprimer = false;
    o.chercher = (p.has('chercher') || /\bdeja propose|\bdeja dans\b|\bdeja entre/.test(s) || forced === 'chercher');
    o.frequence = /\bchaque (?:nombre|valeur|face|element|lettre)\b|\bfrequence|\bcombien de fois chaque\b/.test(s);
    o.voyelles = p.has('voyelle');
    o.majuscules = p.has('majuscule');
    o.remplacer = p.has('remplacer') && !o.majuscules;
    o.concat = p.has('concat') || /\bassembler\b|\b(?:faire|former|construire|obtenir) un (?:mot|texte|string)\b|\ben (?:un )?(?:seul )?(?:string|texte|mot)\b|\bdans une phrase\b|\bcoller ensemble\b|\bjoindre\b/.test(s);
    o.pairsOnly = /\b(?:seulement|que|uniquement) (?:les |ceux qui sont |celles qui sont )?(?:nombres )?(?:im)?pairs|\bceux qui sont (?:im)?pairs|\bseulement les (?:nombres )?(?:im)?pairs|\bque les (?:nombres )?(?:im)?pairs|\buniquement les (?:nombres )?(?:im)?pairs|\bafficher les (?:nombres )?(?:im)?pairs\b/.test(s);
    o.compter = (p.has('compter', 'occurrence') || forced === 'compter') && !o.chercher && !o.frequence && !o.voyelles && !o.doublons;
    if (o.compter && forced !== 'compter' && SIZEU_RE.test(s) && !/\bcompter\b|\bcombien de fois\b|\boccurrence/.test(s)) o.compter = false;
    o.pair = p.has('pair');
    o.foreachDisp = p.has('foreach');
    o.index = p.has('index') && (o.max || o.min);
    // actions sur UN élément
    o.pick = PICK_RE.test(s);
    var mo = new RegExp('\\b(?:afficher|affiche|lire|lis|donner|donne|montrer|montre|recuperer|acceder a|prendre|ecrire)\\b.*\\b' + ORD_RX + '\\b|\\b' + ORD_RX + ' (?:element|case|valeur|nombre|prenom|mot|lettre)\\b').exec(s);
    if (mo && !/\bpremiere lettre de chaque\b/.test(s)) o.atIdx = ordIndex(mo[1] || mo[2]);
    var mm = new RegExp('\\b(?:modifier|changer|remplacer)\\b.*\\b' + ORD_RX + ' (?:case|element|valeur|nombre|prenom|mot)').exec(s);
    if (mm) { o.modifyAt = ordIndex(mm[1]); o.atIdx = null; o.remplacer = false; }
    o.userIndex = /\b(?:demander|demande|choisit|choisir) (?:lequel|laquelle|une case|quelle case|le numero|un numero|un index|une position|la position)|\bson numero\b|\bquelle case\b|\blequel afficher\b|\bchoisit une case\b|\bnumero de la case\b/.test(s);
    if (o.userIndex) o.atIdx = null;
    var mr = new RegExp('\\b(?:supprimer|enlever|retirer|effacer)\\b (?:le |la |l )?' + ORD_RX + '\\b').exec(s);
    if (mr) { o.removeAt = ordIndex(mr[1]); o.supprimer = false; o.atIdx = null; }
    o.insertStart = /\b(?:ajouter|inserer|mettre|rajouter)\b.*\b(?:au debut|en premier|en tete|devant|en premiere position)\b/.test(s);
    o.swapEnds = /\b(?:echanger|inverser|permuter)\b (?:le )?premier (?:element )?et (?:le )?dernier/.test(s);
    if (o.swapEnds) { o.inverser = false; o.atIdx = null; }
    o.firstLetters = /\bpremiere lettre de chaque\b|\binitiales? de chaque\b/.test(s);
    var mc = /\bcommencent par (?:un |une |la lettre |le )?([a-z])\b|\bcommence par (?:un |une |la lettre )?([a-z])\b/.exec(s);
    if (mc) { o.countStarts = (mc[1] || mc[2]).toUpperCase(); o.compter = false; }
    var mn = /\bremplacer les (?:nombres )?negatifs par (-?\d+)|\bnegatifs? (?:par|en) (-?\d+)/.exec(s);
    if (mn) { o.replaceNeg = +(mn[1] || mn[2]); o.remplacer = false; }
    var mk = /\bdoubler\b/.test(s) ? 2 : /\btripler\b/.test(s) ? 3 : null, mp;
    if ((mp = /\bmultiplier (?:chaque \w+ |tous les \w+ |les \w+ )?par (\d+(?:\.\d+)?)/.exec(s))) mk = +mp[1];
    if ((mp = /\b(?:ajouter|augmenter (?:chaque \w+ |les \w+ |tous les \w+ )?de) (\d+(?:\.\d+)?) pourcent/.exec(s))) { mk = 1 + mp[1] / 100; o.mulPct = +mp[1]; }
    if (mk) o.mapMul = mk;
    o.numbered = /\bavec (?:leur|son|le|un) (?:numero|index|position|rang)|\bnumerote/.test(s);
    o.countAll = /\bcombien (?:il y en a|y en a t il|en tout|d elements|il y a d elements)|\bnombre d elements\b|\bcombien (?:il|elle) (?:a|y a) (?:entre|tape)/.test(s);
    if (o.countAll) o.compter = false;
    o.parLigne = /\bpar ligne\b/.test(s);
    o.verdict = /\bsuffisant\w*|\binsuffisant|\breussi|\bpromu/.test(s);
    if (o.pick || o.atIdx != null || o.userIndex || o.removeAt != null || o.modifyAt != null) { if (!/\bchaque\b|\btous les\b/.test(s)) o.majusculesOne = o.majuscules; }
    return o;
  }
  function genColl(p, forced, over) {
    over = over || {};
    var sp = collSpec(p), T = sp.type, t = sp.name, L = sp.label, num = T === 'int' || T === 'double';
    var mode = collMode(p), o = collOps(p, forced);
    // « demander lequel afficher » : on demande un NUMÉRO, pas les valeurs du tableau
    if (o.userIndex && mode.fill === 'saisie' && !mode.indef && !mode.sizeUser && !/\brempli\w*|\b(?:entrer|entre|taper|tape|saisir|saisit) (?:des|les|\d+)\b|\bau clavier\b/.test(p.s0)) mode.fill = 'fixe';
    if (over.indef != null) mode.indef = over.indef;
    if (over.sizeUser != null) mode.sizeUser = over.sizeUser;
    if (over.fill) mode.fill = over.fill;
    var isList = over.list != null ? over.list : ((p.has('liste') && !p.has('tableau')) || mode.indef || o.supprimer || o.removeAt != null || o.insertStart);
    if (/\bnegatif/.test(p.s0) && T === 'int') sp.ex = [12, -5, 8, -21, 3, 17, -9, 14, -6, 11];
    var preTarget = o.chercher ? findTarget(p, T) : null;
    if (mode.sizeUser && over.list == null) isList = false;
    var listBecause = isList && p.has('tableau') && !p.has('liste');
    var len = isList ? 'Count' : 'Length';
    var TT = isList ? 'List<' + T + '>' : T + '[]';
    var n = clampN(p.size, 1, 50, mode.fill === 'hasard' ? 10 : 5);
    if (p.dim1 && p.dim2) n = 5;
    var negs = /\bnegatif/.test(p.s0) && p.min == null;
    var lo = Math.round(pick(p.min, negs ? -20 : 1)), hi = Math.round(pick(p.max, t === 'notes' ? 6 : negs ? 20 : 100));
    if (lo > hi) { var sw = lo; lo = hi; hi = sw; }
    var s = new Sim(), C = [], vals = [], i, k;
    var litT = function (x) { return T === 'bool' ? String(x) : lit(x, T); };
    var show1 = function (x) { return T === 'bool' ? (x ? 'True' : 'False') : T === 'double' ? fd(x) : String(x); };
    var showAll = function (a) { return a.map(function (x) { return show1(x) + ' '; }).join(''); };
    var ERRV = T === 'double' ? ERR_DBL : ERR_INT;
    var plur = L.toLowerCase() + (/s$|x$/.test(L) ? '' : 's');
    // --- lecture d'UN élément dans « valeur » (boucle de saisie à nombre connu)
    function readOne(prompt, ex) {
      var R1 = [];
      if (num) {
        R1.push(T + ' valeur;', 'Console.Write($"' + prompt + '");', 'while (!' + T + '.TryParse(Console.ReadLine(), out valeur))', '{', '    Console.Write("' + csq(ERRV) + '");', '}');
      } else if (T === 'char') {
        R1.push('Console.Write($"' + prompt + '");', 'string saisie = (Console.ReadLine() ?? "").Trim();', 'while (saisie.Length != 1) // un seul caractère, sinon on redemande', '{',
          '    Console.Write("Un seul caractère, recommence : ");', '    saisie = (Console.ReadLine() ?? "").Trim();', '}', 'char valeur = saisie[0];');
      } else if (T === 'string') {
        R1.push('Console.Write($"' + prompt + '");', 'string valeur = (Console.ReadLine() ?? "").Trim();', 'while (valeur == "")', '{', '    Console.Write("Tu n\'as rien écrit, recommence : ");', '    valeur = (Console.ReadLine() ?? "").Trim();', '}');
      } else {
        R1.push('Console.Write($"' + prompt + '(o/n) ");', 'string reponse = (Console.ReadLine() ?? "").Trim().ToLower();', 'while (reponse != "o" && reponse != "n")', '{', '    Console.Write("Réponds par o ou n : ");',
          '    reponse = (Console.ReadLine() ?? "").Trim().ToLower();', '}', 'bool valeur = reponse == "o";');
      }
      return R1;
    }
    function simOne(promptTxt, x) { s.w(promptTxt + (T === 'bool' ? '(o/n) ' : '')); s.inp1(T === 'bool' ? (x ? 'o' : 'n') : T === 'double' ? fd(x) : String(x)); }
    function hasardExpr() {
      if (T === 'double') return 'Random.Shared.Next(' + lo * 10 + ', ' + (hi * 10 + 1) + ') / 10.0';
      if (T === 'char') return "(char)('" + (/majuscule/.test(p.s0) ? 'A' : 'a') + "' + Random.Shared.Next(0, 26))";
      if (T === 'bool') return 'Random.Shared.Next(0, 2) == 1';
      if (T === 'string') return 'choix[Random.Shared.Next(0, choix.Length)]';
      return 'Random.Shared.Next(' + lo + ', ' + (hi + 1) + ')';
    }
    function hasardVal() {
      if (T === 'double') return s.rnd(lo * 10, hi * 10 + 1) / 10;
      if (T === 'char') return String.fromCharCode((/majuscule/.test(p.s0) ? 65 : 97) + s.rnd(0, 26));
      if (T === 'bool') return s.rnd(0, 2) === 1;
      if (T === 'string') return sp.ex[s.rnd(0, Math.min(sp.ex.length, 6))];
      return s.rnd(lo, hi + 1);
    }
    var srcTxt;
    // ---------- 1. création + remplissage
    if (mode.fill === 'saisie' && mode.indef) {
      var stop = mode.stop, stopTxt = stop === '' ? 'ligne vide pour terminer' : 'tape ' + stop + ' pour terminer';
      var stopCond = stop === '' ? 'saisie == ""' : stop === '0' ? 'saisie == "0"' : 'saisie.ToLower() == "' + stop + '"';
      C.push('// Nombre de ' + plur + ' inconnu à l\'avance : une List<' + T + '> grandit à chaque Add', 'List<' + T + '> ' + t + ' = new List<' + T + '>();',
        'Console.WriteLine("Entre des ' + plur + ', un par ligne (' + stopTxt + ') :");', 'while (true)', '{', '    Console.Write($"' + L + ' {' + t + '.Count + 1} : ");',
        '    string saisie = (Console.ReadLine() ?? "").Trim();', '    if (' + stopCond + ')', '    {', '        break; // fin de la saisie', '    }');
      if (num) C.push('    if (' + T + '.TryParse(saisie, out ' + T + ' valeur))', '    {', '        ' + t + '.Add(valeur);', '    }', '    else', '    {', '        Console.WriteLine("' + (T === 'double' ? 'Ce n\'est pas un nombre valide (ex : 12,5).' : 'Ce n\'est pas un nombre entier.') + '");', '    }');
      else if (T === 'char') C.push('    if (saisie.Length == 1)', '    {', '        ' + t + '.Add(saisie[0]); // saisie[0] = le caractère tapé', '    }', '    else', '    {', '        Console.WriteLine("Un seul caractère à la fois !");', '    }');
      else if (T === 'string') C.push('    ' + t + '.Add(saisie);');
      else C.push('    if (saisie.ToLower() == "o" || saisie.ToLower() == "n")', '    {', '        ' + t + '.Add(saisie.ToLower() == "o");', '    }', '    else', '    {', '        Console.WriteLine("Réponds par o ou n.");', '    }');
      C.push('}');
      s.wl('Entre des ' + plur + ', un par ligne (' + stopTxt + ') :');
      var exs = sp.ex.slice(0, T === 'char' ? 4 : 4);
      if (/historique/.test(p.s0)) exs = sp.ex.slice(0, 4);
      var c = 0;
      exs.forEach(function (x, j) {
        s.w(L + ' ' + (c + 1) + ' : ');
        if (j === 1 && T === 'char') { s.inp1('ab'); s.wl('Un seul caractère à la fois !'); s.w(L + ' ' + (c + 1) + ' : '); }
        if (j === 1 && num) { s.inp1('abc'); s.wl(T === 'double' ? 'Ce n\'est pas un nombre valide (ex : 12,5).' : 'Ce n\'est pas un nombre entier.'); s.w(L + ' ' + (c + 1) + ' : '); }
        s.inp1(T === 'bool' ? (x ? 'o' : 'n') : T === 'double' ? fd(x) : String(x)); vals.push(x); c++;
      });
      s.w(L + ' ' + (c + 1) + ' : '); s.inp1(stop);
      srcTxt = 'remplie par l\'utilisateur jusqu\'à ' + (stop === '' ? 'une ligne vide' : '« ' + stop + ' »') + ' (nombre indéfini)';
    } else if (mode.fill === 'saisie' && mode.sizeUser) {
      C.push('// La taille est choisie par l\'utilisateur', 'int taille;', 'Console.Write("Combien de ' + plur + ' ? ");', 'while (!int.TryParse(Console.ReadLine(), out taille) || taille <= 0)', '{', '    Console.Write("Entre un entier positif : ");', '}', '',
        T + '[] ' + t + ' = new ' + T + '[taille]; // la taille peut venir d\'une variable', 'for (int i = 0; i < ' + t + '.Length; i++)', '{');
      readOne(L + ' {i + 1} : ').forEach(function (l) { C.push('    ' + l); });
      C.push('    ' + t + '[i] = valeur;', '}');
      s.w('Combien de ' + plur + ' ? '); s.inp1('3');
      for (i = 0; i < 3; i++) { simOne(L + ' ' + (i + 1) + ' : ', sp.ex[i]); vals.push(sp.ex[i]); }
      srcTxt = 'dont la taille est choisie par l\'utilisateur, puis remplie au clavier';
      isList = false; len = 'Length'; TT = T + '[]';
    } else if (mode.fill === 'saisie') {
      if (isList) C.push('// List de ' + n + ' ' + plur + ' demandés à l\'utilisateur', 'List<' + T + '> ' + t + ' = new List<' + T + '>();', 'for (int i = 0; i < ' + n + '; i++)', '{');
      else C.push('// Tableau de ' + n + ' ' + plur + ' remplis par l\'utilisateur', T + '[] ' + t + ' = new ' + T + '[' + n + '];', 'for (int i = 0; i < ' + t + '.Length; i++)', '{');
      readOne(L + ' {i + 1} sur ' + n + ' : ').forEach(function (l) { C.push('    ' + l); });
      C.push(isList ? '    ' + t + '.Add(valeur);' : '    ' + t + '[i] = valeur;', '}');
      for (i = 0; i < n; i++) { var xv = sp.ex[i % sp.ex.length]; simOne(L + ' ' + (i + 1) + ' sur ' + n + ' : ', xv); vals.push(xv); }
      srcTxt = 'rempli' + (isList ? 'e' : '') + ' par l\'utilisateur (' + n + ' ' + plur + ')';
    } else if (mode.fill === 'hasard') {
      var nn = mode.sizeUser || mode.indef ? n : n;
      if (T === 'string') C.push('string[] choix = { ' + sp.ex.slice(0, 6).map(litT).join(', ') + ' };');
      if (isList) C.push('// List de ' + nn + ' ' + plur + ' tirés au hasard', 'List<' + T + '> ' + t + ' = new List<' + T + '>();', 'for (int i = 0; i < ' + nn + '; i++)', '{', '    ' + t + '.Add(' + hasardExpr() + ');', '}');
      else C.push('// Tableau de ' + nn + ' ' + plur + ' tirés au hasard' + (num && T === 'int' ? ' entre ' + lo + ' et ' + hi : ''), T + '[] ' + t + ' = new ' + T + '[' + nn + '];', 'for (int i = 0; i < ' + t + '.Length; i++)', '{',
        '    ' + t + '[i] = ' + hasardExpr() + ';' + (T === 'int' ? ' // ' + (hi + 1) + ' car la borne de droite est EXCLUE' : ''), '}');
      for (i = 0; i < nn; i++) vals.push(hasardVal());
      srcTxt = 'rempli' + (isList ? 'e' : '') + ' au hasard' + (T === 'int' || T === 'double' ? ' entre ' + lo + ' et ' + hi : '');
    } else {
      for (i = 0; i < n; i++) vals.push(sp.ex[i % sp.ex.length]);
      if (preTarget != null && !vals.some(function (x) { return String(x).toLowerCase() === String(preTarget).toLowerCase(); })) vals[Math.min(2, n - 1)] = preTarget;
      if (isList) { C.push('// List de ' + plur + ' : on ajoute les éléments un par un avec Add', 'List<' + T + '> ' + t + ' = new List<' + T + '>();'); vals.forEach(function (x) { C.push(t + '.Add(' + litT(x) + ');'); }); }
      else C.push('// Tableau de ' + n + ' ' + plur, T + '[] ' + t + ' = { ' + vals.map(litT).join(', ') + ' };');
      srcTxt = 'avec des valeurs fixes';
    }
    // ---------- 2. affichage
    function disp(title, arr) {
      if (o.numbered && title === cap(plur)) {
        C.push('', 'Console.WriteLine("' + title + ' :");', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    Console.WriteLine($"{i + 1}. {' + t + '[i]}"); // i + 1 : on numérote à partir de 1 pour l\'humain', '}');
        s.wl(title + ' :'); arr.forEach(function (x, j) { s.wl((j + 1) + '. ' + show1(x)); });
        return;
      }
      if (o.mapMul && title !== cap(plur)) {
        C.push('', 'Console.Write("' + title + ' : ");', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    Console.Write($"{' + t + '[i]:F2} ");', '}', 'Console.WriteLine();');
        s.wl(title + ' : ' + arr.map(function (x) { return ff(x, 'F2') + ' '; }).join('')); return;
      }
      if (o.foreachDisp) C.push('', 'Console.Write("' + title + ' : ");', 'foreach (' + T + ' element in ' + t + ')', '{', '    Console.Write($"{element} ");', '}', 'Console.WriteLine();');
      else C.push('', 'Console.Write("' + title + ' : ");', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    Console.Write($"{' + t + '[i]} ");', '}', 'Console.WriteLine();');
      s.wl(title + ' : ' + showAll(arr));
    }
    disp(cap(plur), vals);
    // ---------- 3. opérations
    var O = [], so = s.o; // on écrit les opérations dans O (éventuellement protégées par « if (Count > 0) »)
    var saveC = C; C = O;
    var sum = 0; vals.forEach(function (x) { if (num) sum += x; });
    var isStr = T === 'string', isChr = T === 'char';
    if (num && (o.somme || o.moyenne)) {
      var tot = /\bprix|total|caisse|courses/.test(p.s0) && T === 'double' ? 'Total' : 'Somme';
      C.push('', tot === 'Total' ? '// Total : on additionne toutes les valeurs (le total)' : '// Somme (accumulateur)', T + ' somme = 0;', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    somme += ' + t + '[i];', '}');
      if (o.somme) { C.push('Console.WriteLine($"' + tot + ' : {somme}");'); s.wl(tot + ' : ' + fv(T === 'double' ? sumD(vals) : sum, T)); }
      if (o.moyenne) {
        C.push(T === 'int' ? 'double moyenne = (double)somme / ' + t + '.' + len + '; // (double) : sinon division entière !' : 'double moyenne = somme / ' + t + '.' + len + ';', 'Console.WriteLine($"Moyenne : {moyenne:F2}");');
        s.wl('Moyenne : ' + ff((T === 'double' ? sumD(vals) : sum) / vals.length, 'F2'));
        if (o.verdict) {
          C.push('if (moyenne >= 4)', '{', '    Console.WriteLine("Moyenne suffisante !");', '}', 'else', '{', '    Console.WriteLine("Moyenne insuffisante...");', '}');
          s.wl((T === 'double' ? sumD(vals) : sum) / vals.length >= 4 ? 'Moyenne suffisante !' : 'Moyenne insuffisante...');
        }
      }
    }
    var cmpv = function (a, b) { return isChr ? (a < b ? -1 : a > b ? 1 : 0) : a - b; };
    if ((o.max || o.min) && (num || isChr)) {
      [['max', '>', 'Le plus grand'], ['min', '<', 'Le plus petit']].forEach(function (d) {
        if (!o[d[0]]) return;
        C.push('', '// ' + d[2] + ' : on garde le « champion »', T + ' ' + d[0] + ' = ' + t + '[0];' + (o.index ? '\nint position' + cap(d[0]) + ' = 0;' : ''), 'for (int i = 1; i < ' + t + '.' + len + '; i++)', '{',
          '    if (' + t + '[i] ' + d[1] + ' ' + d[0] + ')', '    {', '        ' + d[0] + ' = ' + t + '[i];' + (o.index ? '\n        position' + cap(d[0]) + ' = i;' : ''), '    }', '}',
          'Console.WriteLine($"' + d[2] + ' : {' + d[0] + '}' + (o.index ? ' (position {position' + cap(d[0]) + '})' : '') + '");');
        var best = vals[0], bi = 0; vals.forEach(function (x, j) { if (d[0] === 'max' ? cmpv(x, best) > 0 : cmpv(x, best) < 0) { best = x; bi = j; } });
        s.wl(d[2] + ' : ' + show1(best) + (o.index ? ' (position ' + bi + ')' : ''));
      });
    } else if ((o.max || o.min) && isStr) {
      [['max', '>', 'Le plus long', 'plusLong'], ['min', '<', 'Le plus court', 'plusCourt']].forEach(function (d) {
        if (!o[d[0]]) return;
        C.push('', '// ' + d[2], 'string ' + d[3] + ' = ' + t + '[0];', 'for (int i = 1; i < ' + t + '.' + len + '; i++)', '{', '    if (' + t + '[i].Length ' + d[1] + ' ' + d[3] + '.Length)', '    {', '        ' + d[3] + ' = ' + t + '[i];', '    }', '}', 'Console.WriteLine($"' + d[2] + ' : {' + d[3] + '}");');
        var b2 = vals[0]; vals.forEach(function (x) { if (d[0] === 'max' ? x.length > b2.length : x.length < b2.length) b2 = x; }); s.wl(d[2] + ' : ' + b2);
      });
    }
    if (o.pairsOnly && T === 'int') {
      var imp = /impair/.test(p.s0);
      C.push('', '// Seulement les nombres ' + (imp ? 'impairs' : 'pairs'), 'Console.Write("' + (imp ? 'Impairs' : 'Pairs') + ' : ");', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    if (' + t + '[i] % 2 ' + (imp ? '!=' : '==') + ' 0)', '    {', '        Console.Write($"{' + t + '[i]} ");', '    }', '}', 'Console.WriteLine();');
      s.wl((imp ? 'Impairs' : 'Pairs') + ' : ' + showAll(vals.filter(function (x) { return imp ? x % 2 !== 0 : x % 2 === 0; })));
    }
    if (o.voyelles && (isChr || isStr)) {
      C.push('', '// Compter les voyelles', 'string voyelles = "aeiouyàâäéèêëîïôöùûü";', 'int nbVoyelles = 0;');
      if (isChr) C.push('for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    if (voyelles.Contains(char.ToLower(' + t + '[i])))', '    {', '        nbVoyelles++;', '    }', '}');
      else C.push('foreach (string mot in ' + t + ')', '{', '    foreach (char lettre in mot.ToLower())', '    {', '        if (voyelles.Contains(lettre))', '        {', '            nbVoyelles++;', '        }', '    }', '}');
      C.push('Console.WriteLine($"Nombre de voyelles : {nbVoyelles}");');
      var nv = 0; vals.forEach(function (x) { String(x).toLowerCase().split('').forEach(function (ch) { if (VOY.indexOf(ch) >= 0) nv++; }); }); s.wl('Nombre de voyelles : ' + nv);
    }
    if (o.compter) {
      var mv = /\bcombien de (-?\d+)\b|\bnombre de (-?\d+)\b|\bcompter les (-?\d+)\b/.exec(p.s0);
      var ml = /\b(?:lettres?|caracteres?) ([a-z])\b/.exec(p.s0);
      var crit, f, lib;
      if (num && /\bnegatif/.test(p.s0) && !p.cmpOp) { crit = t + '[i] < 0'; f = function (x) { return x < 0; }; lib = 'nombres négatifs'; }
      else if (num && /\bpositif/.test(p.s0) && !p.cmpOp) { crit = t + '[i] > 0'; f = function (x) { return x > 0; }; lib = 'nombres positifs'; }
      else if (num && p.cmpOp) { crit = t + '[i] ' + p.cmpOp + ' ' + lit(p.cmpVal, T); f = function (x) { return holds(x, p.cmpOp, p.cmpVal); }; lib = 'éléments ' + OPTXT[p.cmpOp] + ' ' + fv(p.cmpVal, T); }
      else if (num && mv) { var vv = +(mv[1] || mv[2] || mv[3]); crit = t + '[i] == ' + vv; f = function (x) { return x === vv; }; lib = 'fois la valeur ' + vv; }
      else if (T === 'int') { crit = t + '[i] % 2 == 0'; f = function (x) { return x % 2 === 0; }; lib = 'nombres pairs'; }
      else if (T === 'double') { crit = t + '[i] >= 4'; f = function (x) { return x >= 4; }; lib = 'valeurs >= 4'; }
      else if (isChr && ml) { var lc = ml[1]; crit = 'char.ToLower(' + t + '[i]) == \'' + lc + '\''; f = function (x) { return x.toLowerCase() === lc; }; lib = 'lettres ' + lc; }
      else if (isChr) { crit = 'char.IsUpper(' + t + '[i])'; f = function (x) { return x !== x.toLowerCase() && x === x.toUpperCase(); }; lib = 'majuscules'; }
      else if (isStr) { crit = t + '[i].Length > 4'; f = function (x) { return x.length > 4; }; lib = 'textes de plus de 4 caractères'; }
      else { crit = t + '[i]'; f = function (x) { return x; }; lib = 'valeurs vraies'; }
      C.push('', '// Compter les ' + lib, 'int compteur = 0;', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    if (' + crit + ')', '    {', '        compteur++;', '    }', '}', 'Console.WriteLine($"Nombre de ' + lib + ' : {compteur}");');
      s.wl('Nombre de ' + lib + ' : ' + vals.filter(f).length);
    }
    if (o.frequence) {
      C.push('', '// Combien de fois chaque valeur apparaît', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    // déjà comptée plus tôt ? on ne l\'affiche qu\'une fois', '    bool dejaCompte = false;', '    for (int j = 0; j < i; j++)', '    {',
        '        if (' + t + '[j] == ' + t + '[i])', '        {', '            dejaCompte = true;', '        }', '    }', '    if (!dejaCompte)', '    {', '        int compteur = 0;', '        for (int j = 0; j < ' + t + '.' + len + '; j++)', '        {',
        '            if (' + t + '[j] == ' + t + '[i])', '            {', '                compteur++;', '            }', '        }', '        Console.WriteLine($"{' + t + '[i]} : {compteur} fois");', '    }', '}');
      vals.forEach(function (x, j) { if (vals.slice(0, j).indexOf(x) < 0) s.wl(show1(x) + ' : ' + vals.filter(function (y) { return y === x; }).length + ' fois'); });
    }
    if (o.doublons) {
      C.push('', '// Doublons : on compare chaque élément à ceux qui le suivent', 'bool doublonTrouve = false;', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    for (int j = i + 1; j < ' + t + '.' + len + '; j++)', '    {',
        '        if (' + t + '[i] == ' + t + '[j])', '        {', '            Console.WriteLine($"Doublon : {' + t + '[i]} (positions {i} et {j})");', '            doublonTrouve = true;', '        }', '    }', '}', 'if (!doublonTrouve)', '{', '    Console.WriteLine("Aucun doublon.");', '}');
      var fd2 = false; for (i = 0; i < vals.length; i++) for (k = i + 1; k < vals.length; k++) if (vals[i] === vals[k]) { s.wl('Doublon : ' + show1(vals[i]) + ' (positions ' + i + ' et ' + k + ')'); fd2 = true; }
      if (!fd2) s.wl('Aucun doublon.');
    }
    if (o.sansDoublons) {
      C.push('', '// Sans doublons : on ne garde une valeur que si elle n\'est pas déjà dans la nouvelle liste', 'List<' + T + '> sansDoublons = new List<' + T + '>();', 'foreach (' + T + ' element in ' + t + ')', '{', '    if (!sansDoublons.Contains(element))', '    {', '    sansDoublons.Add(element);'.replace('    sansDoublons', '        sansDoublons'), '    }', '}',
        'Console.WriteLine($"Sans doublons : {string.Join(" ", sansDoublons)}");');
      var u = []; vals.forEach(function (x) { if (u.indexOf(x) < 0) u.push(x); }); s.wl('Sans doublons : ' + u.map(show1).join(' '));
    }
    if (o.chercher) {
      var mm = preTarget != null ? null : /(?:chercher|cherche|trouver|trouve|rechercher|recherche|contient|contains)\w* (?:le |la |l |si |un |une )?(?:nombre |valeur |prenom |mot |texte |lettre |caractere )?(-?\d+(?:\.\d+)?|qmsg|[a-z]{1,})\b/.exec(p.s);
      var mm0 = /\bsi\s+(-?\d+(?:\.\d+)?)\s+contient\b/.exec(p.s), target = null;
      if (mm0 && num) target = +mm0[1];
      else if (mm) {
        if (mm[1] === 'qmsg') target = p.messages[0];
        else if (/^-?\d/.test(mm[1])) target = num ? +mm[1] : null;
        else if (isChr && mm[1].length === 1) target = mm[1];
        else if (isStr && mm[1].length > 2 && !conceptsOf(mm[1]).length && !STOP[mm[1]] && !/^(dans|tableau|liste|valeur|element|si|est|les|des)$/.test(mm[1])) target = cap(mm[1]);
      }
      if (isChr && typeof target === 'string' && target.length !== 1) target = null;
      if (preTarget != null) target = preTarget;
      var ask = target == null;
      if (ask) {
        target = vals[Math.min(2, vals.length - 1)];
        if (num) { C.push('', '// Valeur à chercher', readCode('cherche', T, 'Valeur à chercher : ').code); s.w('Valeur à chercher : '); s.inp1(show1(target)); }
        else if (isChr) { C.push('', '// Caractère à chercher', 'Console.Write("' + L + ' à chercher : ");', 'string texteCherche = (Console.ReadLine() ?? " ").Trim();', 'char cherche = texteCherche.Length > 0 ? texteCherche[0] : \' \';'); s.w(L + ' à chercher : '); s.inp1(target); }
        else if (isStr) { C.push('', '// Texte à chercher', 'Console.Write("' + L + ' à chercher : ");', 'string cherche = (Console.ReadLine() ?? "").Trim();'); target = String(target).toLowerCase(); s.w(L + ' à chercher : '); s.inp1(target); }
        else { C.push('', 'bool cherche = true;'); target = true; }
      } else if (!(isList && (isStr || num))) C.push('', T + ' cherche = ' + litT(target) + ';');
      else C.push('');
      var eq = isStr ? function (x) { return String(x).toLowerCase() === String(target).toLowerCase(); } : isChr ? function (x) { return x.toLowerCase() === String(target).toLowerCase(); } : function (x) { return x === target; };
      var pos = -1; for (i = 0; i < vals.length; i++) if (eq(vals[i])) { pos = i; break; }
      if (preTarget != null) target = preTarget;
      if (isList && !ask && (isStr || num)) {
        if (isStr) {
          C.push('int position = ' + t + '.IndexOf(' + litT(target) + '); // -1 si absent (majuscules comprises)', 'if (position >= 0)', '{', '    Console.WriteLine($"' + csq(target) + ' est à la position {position}.");', '}', 'else', '{', '    Console.WriteLine("' + csq(target) + ' n\'est pas dans la liste.");', '}');
          var ip = vals.indexOf(target); s.wl(ip >= 0 ? target + ' est à la position ' + ip + '.' : target + " n'est pas dans la liste.");
        } else {
          C.push('if (' + t + '.Contains(' + litT(target) + '))', '{', '    Console.WriteLine($"' + fv(target, T) + ' est dans la liste (position {' + t + '.IndexOf(' + litT(target) + ')}).");', '}', 'else', '{', '    Console.WriteLine("' + fv(target, T) + ' n\'est pas dans la liste.");', '}');
          var ip2 = vals.indexOf(target); s.wl(ip2 >= 0 ? fv(target, T) + ' est dans la liste (position ' + ip2 + ').' : fv(target, T) + " n'est pas dans la liste.");
        }
      } else if (isList && !isStr && !isChr) {
        C.push('if (' + t + '.Contains(cherche))', '{', '    Console.WriteLine($"{cherche} est dans la liste (position {' + t + '.IndexOf(cherche)}).");', '}', 'else', '{', '    Console.WriteLine($"{cherche} n\'est pas dans la liste.");', '}');
        s.wl(pos >= 0 ? show1(target) + ' est dans la liste (position ' + pos + ').' : show1(target) + " n'est pas dans la liste.");
      } else {
        var cond = isStr ? t + '[i].ToLower() == cherche.ToLower()' : isChr ? 'char.ToLower(' + t + '[i]) == char.ToLower(cherche)' : t + '[i] == cherche';
        if (isList) C.push('// Contains compare exactement ; ici on ignore les majuscules avec une boucle', 'bool present = ' + t + '.Contains(cherche);');
        C.push('int position = -1; // -1 = pas trouvé', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    if (' + cond + ')', '    {', '        position = i;', '        break; // trouvé : inutile de continuer', '    }', '}',
          'if (position >= 0)', '{', '    Console.WriteLine($"{cherche} est présent (position {position}).");', '}', 'else', '{', '    Console.WriteLine($"{cherche} n\'est pas présent.");', '}');
        if (isList) C.push('Console.WriteLine($"Contains (majuscules comprises) : {present}");');
        s.wl(pos >= 0 ? show1(target) + ' est présent (position ' + pos + ').' : show1(target) + " n'est pas présent.");
        if (isList) s.wl('Contains (majuscules comprises) : ' + (vals.indexOf(target) >= 0 ? 'True' : 'False'));
      }
    }
    if (o.majuscules && !o.majusculesOne && (isStr || isChr)) {
      C.push('', '// Mettre chaque élément en majuscules', 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    ' + t + '[i] = ' + (isStr ? t + '[i].ToUpper();' : 'char.ToUpper(' + t + '[i]);'), '}');
      vals = vals.map(function (x) { return String(x).toUpperCase(); });
      disp('En majuscules', vals); C = O;
    }
    if (o.remplacer) {
      var nv2 = isStr ? 'Nouveau' : isChr ? 'Z' : T === 'bool' ? false : T === 'double' ? 99.5 : 99;
      C.push('', '// Remplacer un élément : on écrit directement dans la case', t + '[0] = ' + litT(nv2) + ';');
      vals[0] = nv2; disp('Après remplacement', vals); C = O;
    }
    if (o.supprimer) {
      if (isList) {
        C.push('', '// Supprimer : Remove(valeur) enlève la première valeur égale', t + '.Remove(' + litT(vals[0]) + ');');
        vals.splice(0, 1); disp('Après suppression', vals); C = O;
      }
    }
    if (o.trier && T !== 'bool') {
      C.push('', '// Tri ' + (o.desc ? 'décroissant' : 'croissant'), isList ? t + '.Sort();' + (o.desc ? '\n' + t + '.Reverse(); // du plus grand au plus petit' : '') : 'Array.Sort(' + t + ');' + (o.desc ? '\nArray.Reverse(' + t + '); // du plus grand au plus petit' : ''));
      vals = vals.slice().sort(num ? function (a, b) { return a - b; } : isChr ? function (a, b) { return a < b ? -1 : a > b ? 1 : 0; } : cmpStr);
      if (o.desc) vals.reverse();
      disp('Trié', vals); C = O;
    }
    if (o.inverser && !o.trier) {
      if (isList) { C.push('', t + '.Reverse(); // inverse l\'ordre des éléments'); vals = vals.slice().reverse(); disp('À l\'envers', vals); C = O; }
      else {
        if (o.parLigne) {
          C.push('', '// Affichage à l\'envers, un élément par ligne : on part du dernier index', 'for (int i = ' + t + '.Length - 1; i >= 0; i--)', '{', '    Console.WriteLine(' + t + '[i]);', '}');
          vals.slice().reverse().forEach(function (x) { s.wl(show1(x)); });
        } else {
          C.push('', '// Affichage à l\'envers : on part du dernier index', 'Console.Write("À l\'envers : ");', 'for (int i = ' + t + '.Length - 1; i >= 0; i--)', '{', '    Console.Write($"{' + t + '[i]} ");', '}', 'Console.WriteLine();');
          s.wl("À l'envers : " + showAll(vals.slice().reverse()));
        }
      }
    }
    if (o.concat && (isStr || isChr)) {
      if (isStr) { C.push('', '// Tous les éléments dans un seul texte', 'string phrase = string.Join(" ", ' + t + ');', 'Console.WriteLine(phrase);'); s.wl(vals.join(' ')); }
      else { C.push('', '// Les caractères assemblés en un string', 'string texte = new string(' + t + (isList ? '.ToArray()' : '') + ');', 'Console.WriteLine($"Texte : {texte}");'); s.wl('Texte : ' + vals.join('')); }
    }
    oneElementOps();
    C = saveC;
    if (O.length) {
      if (isList && mode.indef) {
        C.push('', 'if (' + t + '.Count > 0)', '{');
        while (O.length && O[0] === '') O.shift();
        O.forEach(function (l) { if (l === '') C.push(''); else l.split('\n').forEach(function (x) { C.push('    ' + x); }); });
        C.push('}', 'else', '{', '    Console.WriteLine("Aucune valeur n\'a été entrée.");', '}');
      } else O.forEach(function (l) { C.push(l); });
    }
    var code = C.join('\n').replace(/\n{3,}/g, '\n\n');
    function oneElementOps() {
      var nv = vals.length, last = t + '.' + len + ' - 1', ai;
      if (o.firstLetters && isStr) {
        C.push('', '// Première lettre de chaque élément : mot[0] est un char', 'foreach (string mot in ' + t + ')', '{', '    if (mot.Length > 0)', '    {', '        char premiere = mot[0];', '        Console.Write($"{premiere} ");', '    }', '}', 'Console.WriteLine();');
        s.wl(vals.map(function (x) { return String(x).charAt(0) + ' '; }).join(''));
      }
      if (o.countStarts && isStr) {
        C.push('', '// Combien commencent par ' + o.countStarts, 'int compteur = 0;', 'foreach (string mot in ' + t + ')', '{', '    if (mot.ToUpper().StartsWith("' + o.countStarts + '"))', '    {', '        compteur++;', '    }', '}', 'Console.WriteLine($"{compteur} commence(nt) par ' + o.countStarts + '");');
        s.wl(vals.filter(function (x) { return fold(String(x)).toUpperCase().indexOf(o.countStarts) === 0 || String(x).toUpperCase().indexOf(o.countStarts) === 0; }).length + ' commence(nt) par ' + o.countStarts);
      }
      if (o.replaceNeg != null && num) {
        C.push('', '// Remplacer les nombres négatifs par ' + o.replaceNeg, 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    if (' + t + '[i] < 0)', '    {', '        ' + t + '[i] = ' + o.replaceNeg + ';', '    }', '}');
        vals = vals.map(function (x) { return x < 0 ? o.replaceNeg : x; }); disp('Sans négatifs', vals);
      }
      if (o.mapMul && num) {
        if (T === 'int' && o.mapMul % 1 !== 0) { /* type incompatible : signalé par la règle « rien d'ignoré » */ }
        else {
          var kTxt = o.mapMul % 1 === 0 ? String(o.mapMul) : String(o.mapMul);
          C.push('', '// Chaque élément multiplié par ' + kTxt + (o.mulPct ? ' (+' + o.mulPct + ' %)' : ''), 'for (int i = 0; i < ' + t + '.' + len + '; i++)', '{', '    ' + t + '[i] = ' + t + '[i] * ' + kTxt + ';', '}');
          vals = vals.map(function (x) { return x * o.mapMul; }); disp('Résultat', vals);
        }
      }
      if (o.modifyAt != null && nv) {
        ai = o.modifyAt === 'last' ? nv - 1 : Math.min(o.modifyAt, nv - 1);
        var nvv = isStr ? 'Nouveau' : isChr ? 'Z' : T === 'bool' ? false : T === 'double' ? 99.5 : 99;
        C.push('', '// Modifier une case : on écrit directement à son index (on compte depuis 0)', o.modifyAt === 'last' ? t + '[' + last + '] = ' + litT(nvv) + ';' : t + '[' + ai + '] = ' + litT(nvv) + ';');
        vals[ai] = nvv; disp('Après modification', vals);
      }
      if (o.swapEnds && nv) {
        C.push('', '// Échanger le premier et le dernier : il faut une variable temporaire', T + ' temp = ' + t + '[0];', t + '[0] = ' + t + '[' + last + '];', t + '[' + last + '] = temp;');
        var tp = vals[0]; vals[0] = vals[nv - 1]; vals[nv - 1] = tp; disp('Après échange', vals);
      }
      if (o.removeAt != null && isList && nv) {
        ai = o.removeAt === 'last' ? nv - 1 : Math.min(o.removeAt, nv - 1);
        C.push('', '// Supprimer par position : RemoveAt(index)', t + '.RemoveAt(' + (o.removeAt === 'last' ? last : ai) + ');');
        vals.splice(ai, 1); disp('Après suppression', vals);
      }
      if (o.insertStart && isList) {
        var ins = isStr ? 'Nouveau' : isChr ? 'Z' : T === 'bool' ? true : T === 'double' ? 1.5 : 0;
        C.push('', '// Insérer au début : Insert(index, valeur) décale les autres', t + '.Insert(0, ' + litT(ins) + ');');
        vals.unshift(ins); disp('Après insertion', vals);
      }
      if (o.atIdx != null && nv) {
        ai = o.atIdx === 'last' ? nv - 1 : Math.min(o.atIdx, nv - 1);
        var ex1 = o.atIdx === 'last' ? t + '[' + last + ']' : t + '[' + ai + ']';
        var lab = o.atIdx === 'last' ? 'Dernier' : ORD_FR[ai] || ('Élément n°' + (ai + 1));
        C.push('', '// ' + (o.atIdx === 'last' ? 'Dernier élément : index ' + len + ' - 1' : lab + ' élément : index ' + ai) + ' (on compte depuis 0)', 'Console.WriteLine($"' + lab + ' élément : {' + ex1 + (o.majusculesOne && isStr ? '.ToUpper()' : '') + '}");');
        s.wl(lab + ' élément : ' + (o.majusculesOne && isStr ? String(vals[ai]).toUpperCase() : show1(vals[ai])));
      }
      if (o.userIndex && nv) {
        C.push('', '// L\'utilisateur choisit un numéro (1 = le premier) ; l\'index est numéro - 1', 'int numero;', 'Console.Write($"Quel numéro (1 à {' + t + '.' + len + '}) ? ");',
          'while (!int.TryParse(Console.ReadLine(), out numero) || numero < 1 || numero > ' + t + '.' + len + ')', '{', '    Console.Write("Numéro invalide, recommence : ");', '}', 'Console.WriteLine($"Élément n°{numero} : {' + t + '[numero - 1]}");');
        s.w('Quel numéro (1 à ' + nv + ') ? '); s.inp1('9'); s.w('Numéro invalide, recommence : '); s.inp1('2'); s.wl('Élément n°2 : ' + show1(vals[1]));
      }
      if (o.pick && nv) {
        C.push('', '// Choisir UN élément au hasard : on tire un index entre 0 et ' + len + ' - 1', 'int index = Random.Shared.Next(0, ' + t + '.' + len + ');', T + ' choisi = ' + t + '[index];', 'Console.WriteLine($"Choisi au hasard : {choisi' + (o.majusculesOne && isStr ? '.ToUpper()' : o.majusculesOne && isChr ? '' : '') + '}");');
        var pi = s.rnd(0, nv); s.wl('Choisi au hasard : ' + (o.majusculesOne && isStr ? String(vals[pi]).toUpperCase() : show1(vals[pi])));
      }
      if (o.countAll) {
        C.push('', 'Console.WriteLine($"Il y en a {' + t + '.' + len + '} en tout.");'); s.wl('Il y en a ' + nv + ' en tout.');
      }
    }
    // ---------- textes
    var opsTxt = [];
    if (o.somme && num) opsTxt.push('la somme'); if (o.moyenne && num) opsTxt.push('la moyenne');
    if (o.max && (num || isChr)) opsTxt.push('le plus grand'); if (o.max && isStr) opsTxt.push('le plus long'); if (o.min && (num || isChr)) opsTxt.push('le plus petit'); if (o.min && isStr) opsTxt.push('le plus court');
    if (o.pairsOnly && T === 'int') opsTxt.push('les nombres pairs'); if (o.voyelles && (isChr || isStr)) opsTxt.push('le nombre de voyelles'); if (o.compter) opsTxt.push('un comptage');
    if (o.frequence) opsTxt.push('la fréquence de chaque valeur'); if (o.doublons) opsTxt.push('les doublons'); if (o.sansDoublons) opsTxt.push('sans doublons');
    if (o.chercher) opsTxt.push('une recherche'); if (o.majuscules && (isStr || isChr)) opsTxt.push('en majuscules'); if (o.remplacer) opsTxt.push('un remplacement');
    if (o.supprimer && isList) opsTxt.push('une suppression'); if (o.trier && T !== 'bool') opsTxt.push('le tri ' + (o.desc ? 'décroissant' : 'croissant'));
    if (o.inverser && !o.trier) opsTxt.push('l\'ordre inverse');
    if (o.firstLetters && isStr) opsTxt.push('la première lettre de chaque élément'); if (o.countStarts && isStr) opsTxt.push('combien commencent par ' + o.countStarts);
    if (o.replaceNeg != null && num) opsTxt.push('les négatifs remplacés par ' + o.replaceNeg); if (o.mapMul && num && !(T === 'int' && o.mapMul % 1)) opsTxt.push('chaque élément × ' + fd(o.mapMul));
    if (o.modifyAt != null) opsTxt.push('modification d\'une case'); if (o.swapEnds) opsTxt.push('échange du premier et du dernier');
    if (o.removeAt != null && isList) opsTxt.push('suppression par position (RemoveAt)'); if (o.insertStart && isList) opsTxt.push('insertion au début (Insert)');
    if (o.atIdx != null) opsTxt.push((o.atIdx === 'last' ? 'le dernier' : 'l\'élément n°' + (o.atIdx + 1)) + ' affiché'); if (o.userIndex) opsTxt.push('l\'élément choisi par l\'utilisateur');
    if (o.pick) opsTxt.push('UN élément choisi au hasard'); if (o.countAll) opsTxt.push('le nombre d\'éléments'); if (o.concat && (isStr || isChr)) opsTxt.push('tout assemblé en un texte');
    var what = (isList ? 'List<' + T + '>' : 'Tableau ' + T + '[]') + ' (' + t + ')';
    var interp = what + ' ' + srcTxt + (opsTxt.length ? ', puis ' + opsTxt.join(', ') : ', puis affichage');
    var expl = (isList ? '<p>Une <code>List&lt;' + T + '&gt;</code> <strong>grandit</strong> à chaque <code>Add</code> : idéal quand on ne sait pas à l\'avance combien de valeurs il y aura. Son nombre d\'éléments est <code>' + t + '.Count</code>.' +
        (listBecause ? ' Tu as demandé un <em>tableau</em>, mais un tableau (<code>' + T + '[]</code>) a une <strong>taille fixe</strong> décidée à sa création : pour un nombre indéfini, on utilise une List (ou on demande d\'abord combien, voir la variante).' : '') + '</p>'
      : '<p>Un tableau <code>' + T + '[]</code> a une <strong>taille fixe</strong> (' + (mode.sizeUser ? 'ici choisie par l\'utilisateur avec <code>new ' + T + '[taille]</code>' : 'index de 0 à Length − 1') + '). On le parcourt avec <code>for (int i = 0; i &lt; ' + t + '.Length; i++)</code> — toujours <code>&lt;</code>, jamais <code>&lt;=</code>.</p>') +
      (mode.fill === 'saisie' ? '<p>Saisie : ' + (num ? '<code>' + T + '.TryParse</code> refuse ce qui n\'est pas un nombre' : isChr ? 'on vérifie que l\'utilisateur a tapé <strong>exactement un</strong> caractère, puis on prend <code>saisie[0]</code> (sinon <code>[0]</code> planterait sur une ligne vide)' : isStr ? 'on refuse le texte vide' : 'on accepte o ou n') +
        (mode.indef ? ' ; la boucle <code>while (true)</code> s\'arrête avec <code>break</code> quand l\'utilisateur tape ' + (mode.stop === '' ? 'une ligne vide' : '« ' + mode.stop + ' »') : '') + '.</p>' : '') +
      (mode.fill === 'hasard' && T === 'int' ? '<p><code>Random.Shared.Next(' + lo + ', ' + (hi + 1) + ')</code> : la borne de droite est <strong>exclue</strong>, d\'où le +1.</p>' : '') +
      (o.max || o.min ? '<p>Max / min : on part du <strong>premier élément</strong> et on le remplace dès qu\'on trouve mieux.</p>' : '') +
      (o.moyenne && T === 'int' ? '<p>Moyenne : <code>(double)somme</code>, sinon la division de deux <code>int</code> coupe les décimales.</p>' : '') +
      (o.supprimer && !isList ? '<p>On ne peut pas supprimer une case d\'un tableau (taille fixe) : utilise une List et <code>Remove</code>.</p>' : '');
    // ---------- variantes
    var vars = [];
    if (!over.noVar) {
      if (isList && mode.indef && mode.fill === 'saisie') vars.push({ titre: 'Avec un tableau : demander d\'abord combien', code: genColl(p, forced, { indef: false, sizeUser: true, list: false, noVar: true }).code });
      else if (!isList && mode.fill === 'saisie') vars.push({ titre: 'Avec une List : autant de ' + plur + ' qu\'on veut', code: genColl(p, forced, { indef: true, sizeUser: false, list: true, noVar: true }).code });
      else if (!isList) vars.push({ titre: 'La même chose avec une List', code: genColl(p, forced, { list: true, noVar: true }).code });
      else vars.push({ titre: 'La même chose avec un tableau', code: genColl(p, forced, { list: false, noVar: true }).code });
      if (T === 'int' && !isList && (mode.fill === 'hasard' || mode.fill === 'fixe')) {
        var V = [], fns = [];
        if (mode.fill === 'hasard') { V.push('int[] ' + t + ' = RemplirTableauAleatoire(' + n + ', ' + lo + ', ' + hi + ');'); fns.push('RemplirTableauAleatoire'); }
        else V.push('int[] ' + t + ' = { ' + sp.ex.slice(0, n).concat(n > sp.ex.length ? [] : []).map(litT).join(', ') + ' };');
        V.push('AfficherTableau(' + t + ');'); fns.push('AfficherTableau');
        if (o.somme) { V.push('Console.WriteLine($"Somme : {Somme(' + t + ')}");'); fns.push('Somme'); }
        if (o.moyenne) { V.push('Console.WriteLine($"Moyenne : {Moyenne(' + t + '):F2}");'); fns.push('Moyenne'); }
        if (o.max) { V.push('Console.WriteLine($"Le plus grand : {Maximum(' + t + ')}");'); fns.push('Maximum'); }
        if (o.min) { V.push('Console.WriteLine($"Le plus petit : {Minimum(' + t + ')}");'); fns.push('Minimum'); }
        if (o.trier) { V.push((o.desc ? 'TrierDecroissant(' : 'TrierCroissant(') + t + ');', 'AfficherTableau(' + t + ');'); fns.push(o.desc ? 'TrierDecroissant' : 'TrierCroissant'); }
        if (o.inverser && !o.trier) { V.push('AfficherTableau(InverserTableau(' + t + '));'); fns.push('InverserTableau'); }
        vars.push({ titre: 'Version courte avec les fonctions de la bibliothèque', code: prog(V.join('\n'), fns) });
      }
    }
    var ln = [isList ? 'listes-creer' : 'tableaux-cest-quoi', isList ? 'listes-pourquoi' : null, mode.fill === 'hasard' ? 'tableaux-random' : mode.fill === 'saisie' ? (mode.sizeUser ? 'tableaux-taille-demandee' : isList ? 'boucles-while-infinie' : 'tableaux-saisie') : 'tableaux-afficher'];
    if (o.somme || o.moyenne) ln.push('tableaux-somme-moyenne'); if (o.max || o.min) ln.push('tableaux-max-min'); if (o.chercher) ln.push('tableaux-chercher'); if (o.compter || o.frequence) ln.push('tableaux-compter');
    if (isChr) ln.push('string-methodes-char'); if (o.trier) ln.push(libId('TrierCroissant')); if (o.doublons || o.sansDoublons) ln.push('nombres-sans-doublon');
    return { titre: (isList ? 'List<' + T + '>' : 'Tableau ' + T + '[]') + ' ' + srcTxt + (opsTxt.length ? ' + ' + opsTxt.join(', ') : ''), interp: interp, code: code, sim: s, expl: expl, variantes: vars.slice(0, 3), liens: lk(ln) };
  }
  function sumD(a) { var tt = 0; a.forEach(function (x) { tt += x; }); return tt; }
  function cmpStr(a, b) { var fa = fold(a), fb = fold(b); return fa < fb ? -1 : fa > fb ? 1 : (a < b ? -1 : a > b ? 1 : 0); }
  var genTab = genColl, genList = function (p) { return genColl(p, null, { list: true }); };

  function tabRecipe(id, kw, forced, extra) {
    add({
      id: id, fam: 'Tableaux', kw: kw, must: extra.must, no: Object.assign({ fonction: 7, grille: 6, liste: 2, 'switch': 4, menu: 4, palindrome: 6, ticket: 5, euromillions: 6, melanger: 5, imbrique: 3, mystere: 4, pendu: 4 }, extra.no || {}),
      bonus: function (p) {
        var b = (p.has('tableau') ? 4 : 0) + (p.countN > 2 || p.size > 2 ? 2 : 0) - (p.countN === 2 ? 8 : 0) + (extra.bonus ? extra.bonus(p) : 0);
        if (p.has('liste') && !p.has('tableau')) b -= 3;
        return b;
      },
      gen: function (p) { return genColl(p, forced); }
    });
  }
  tabRecipe('tab-creer', { tableau: 6, variable: 1, afficher: 1, caractere: 1, lettre: 1, bool: 1 }, null, { must: ['tableau'], no: { hasard: 3, demander: 3, max: 3, min: 3, somme: 3, moyenne: 3, trier: 3, chercher: 3, inverser: 3, compter: 3 } });
  tabRecipe('tab-hasard', { tableau: 3, hasard: 5, nombre: 1 }, null, { must: ['hasard', 'tableau liste nombre entier valeur'], no: { de: 4, pileface: 5, lettre: 3, chance: 3 },
    bonus: function (p) { return (p.countN > 1 || p.size > 1 ? 3 : -6) + (p.has('tableau') ? 2 : 0); } });
  tabRecipe('tab-saisie', { tableau: 3, demander: 4, nombre: 1, note: 1 }, null, { must: ['demander'], no: { hasard: 3, mdp: 6, menu: 5, ouinon: 5, tantque: 3, sentinelle: 5 },
    bonus: function (p) { return (p.countN > 1 || p.size > 1 ? 5 : -8) + (p.has('tableau') ? 2 : 0); } });
  tabRecipe('tab-somme', { somme: 6, tableau: 2, nombre: 1 }, 'somme', { must: ['somme'], no: { sentinelle: 4 }, bonus: function (p) { return p.has('tableau', 'liste') || p.countN > 1 || p.size > 1 || p.has('hasard') ? 2 : -3; } });
  tabRecipe('tab-moyenne', { moyenne: 7, tableau: 2, note: 1, nombre: 1 }, 'moyenne', { must: ['moyenne'], no: { sentinelle: 4 } });
  tabRecipe('tab-max', { max: 6, tableau: 3, nombre: 1 }, 'max', { must: ['max'], no: { comparer: 2 }, bonus: function (p) { return p.has('tableau', 'hasard', 'liste') || p.countN > 2 || p.size > 2 ? 2 : -4; } });
  tabRecipe('tab-min', { min: 6, tableau: 3, nombre: 1 }, 'min', { must: ['min'], no: { comparer: 2 }, bonus: function (p) { return (p.has('tableau', 'hasard', 'liste') || p.countN > 2 || p.size > 2 ? 2 : -4) - (p.has('max') ? 1 : 0); } });
  tabRecipe('tab-trier', { trier: 7, croissant: 3, tableau: 3, nombre: 1 }, 'trier', { must: ['trier croissant'], no: {} });
  tabRecipe('tab-chercher', { chercher: 5, tableau: 5, nombre: 1 }, 'chercher', { must: ['chercher', 'tableau'], no: {} });
  tabRecipe('tab-inverser', { inverser: 5, rebours: 3, tableau: 6 }, 'inverser', { must: ['inverser rebours', 'tableau'], no: {} });
  tabRecipe('tab-compter', { compter: 4, occurrence: 4, tableau: 5, pair: 2 }, 'compter', { must: ['compter occurrence', 'tableau'], no: {} });
  tabRecipe('tab-operations', { tableau: 4, liste: 4, majuscule: 4, voyelle: 4, concat: 4, doublon: 5, remplacer: 3, frequence: 4 }, null, { must: ['tableau liste', 'majuscule voyelle concat doublon remplacer frequence'], no: {} });
  tabRecipe('tab-taille-user', { tailleuser: 9, tableau: 3, demander: 2 }, null, { must: ['tailleuser'], no: {} });
  add({
    id: 'coll-indef', fam: 'Listes', kw: { indefini: 9, tableau: 2, liste: 3, demander: 2, ajouter: 1, nombre: 1, caractere: 1, lettre: 1, mot: 1, prenom: 1 }, must: ['indefini'],
    no: { mystere: 6, mdp: 6, rejouer: 5, menu: 5, tantque: 1, pendu: 5, calculatrice: 5, ticket: 4 },
    bonus: function (p) { return collCtx(p) ? 3 : -5; },
    gen: function (p) { return genColl(p, null, { indef: true, fill: p.has('hasard') ? 'hasard' : 'saisie' }); }
  });

  add({
    id: 'tab-copier', fam: 'Tableaux', kw: { copier: 7, tableau: 4 }, must: ['copier', 'tableau'],
    gen: function (p) {
      var code = D(R`
        int[] original = { 1, 2, 3 };

        // ⚠ int[] copie = original;  → ce n'est PAS une copie : les deux noms désignent le même tableau !
        int[] copie = new int[original.Length];
        for (int i = 0; i < original.Length; i++)
        {
            copie[i] = original[i];
        }

        copie[0] = 99;
        Console.WriteLine($"Original : {string.Join(", ", original)}");
        Console.WriteLine($"Copie    : {string.Join(", ", copie)}");
      `);
      var s = new Sim(); s.wl('Original : 1, 2, 3').wl('Copie    : 99, 2, 3');
      return { titre: 'Copier un tableau', interp: 'Faire une vraie copie d\'un tableau (case par case)', code: code, sim: s,
        expl: '<p>Un tableau est une <strong>référence</strong> : <code>copie = original</code> partage le même tableau. Il faut créer un nouveau tableau et copier chaque case (ou <code>(int[])original.Clone()</code>).</p>', variantes: [], liens: lk(['tableaux-copier']) };
    }
  });
  add({
    id: 'tab-paralleles', fam: 'Tableaux', kw: { tableau: 3, prix: 3, ticket: 1 }, must: ['tableau', 'prix'],
    no: { hasard: 3, max: 2, moyenne: 2 },
    bonus: function (p) { return /\bparallele|\bproduits? et (?:leurs? )?prix|\barticles? et (?:leurs? )?prix|\bdeux tableaux\b/.test(p.s) ? 6 : 0; },
    gen: function (p) {
      var code = D(R`
        // Tableaux parallèles : la case i de chaque tableau parle du même article
        string[] articles = { "Pain", "Lait", "Fromage" };
        double[] prix = { 2.2, 1.6, 7.95 };

        double total = 0;
        for (int i = 0; i < articles.Length; i++)
        {
            Console.WriteLine($"{articles[i],-10}{prix[i],8:F2} CHF");
            total += prix[i];
        }
        Console.WriteLine($"{"TOTAL",-10}{total,8:F2} CHF");
      `);
      var s = new Sim(), tot = 0;
      [['Pain', 2.2], ['Lait', 1.6], ['Fromage', 7.95]].forEach(function (a) { s.wl((a[0] + '          ').slice(0, 10) + ('        ' + ff(a[1], 'F2')).slice(-8) + ' CHF'); tot += a[1]; });
      s.wl('TOTAL     ' + ('        ' + ff(tot, 'F2')).slice(-8) + ' CHF');
      return { titre: 'Tableaux parallèles (articles + prix)', interp: 'Deux tableaux liés par le même index : noms et prix', code: code, sim: s,
        expl: '<p>Deux tableaux de même taille : <code>articles[i]</code> et <code>prix[i]</code> décrivent le même produit. On les parcourt avec le même <code>i</code>.</p>', variantes: [], liens: lk(['tableaux-paralleles', 'console-colonnes']) };
    }
  });

  add({
    id: 'tab-2d', fam: 'Tableaux', kw: { grille: 7, tableau: 2, imbrique: 1, morpion: 4 }, must: ['grille morpion'],
    no: { tablemulti: 5, etoile: 4 },
    bonus: function (p) { return p.dim1 && p.dim2 ? 3 : 0; },
    gen: function (p) {
      var r = clampN(pick(p.dim1, 3), 1, 12, 3), c = clampN(pick(p.dim2, p.dim1, 3), 1, 12, 3);
      var mm = /\b(\d+) lignes? (?:et |x |sur )?(\d+) colonnes?/.exec(p.s0); if (mm) { r = +mm[1]; c = +mm[2]; }
      var chars = /\bchars?\b|plateau|jeu|morpion|caracteres?|damier|\bpoint|\blettres?\b/.test(p.s0) || p.has('morpion');
      var rnd = p.has('hasard');
      var code, s = new Sim(), l, k;
      if (chars) {
        code = D(R`
          // Plateau de jeu ${r} x ${c} rempli de '.'
          char[,] plateau = new char[${r}, ${c}];
          for (int ligne = 0; ligne < plateau.GetLength(0); ligne++)       // GetLength(0) = nb de lignes
          {
              for (int colonne = 0; colonne < plateau.GetLength(1); colonne++) // GetLength(1) = nb de colonnes
              {
                  plateau[ligne, colonne] = '.';
              }
          }
          plateau[1, 1] = 'X'; // on place un pion

          // Affichage
          for (int ligne = 0; ligne < plateau.GetLength(0); ligne++)
          {
              for (int colonne = 0; colonne < plateau.GetLength(1); colonne++)
              {
                  Console.Write(plateau[ligne, colonne] + " ");
              }
              Console.WriteLine();
          }
        `);
        for (l = 0; l < r; l++) { var row = ''; for (k = 0; k < c; k++) row += (l === 1 && k === 1 ? 'X' : '.') + ' '; s.wl(row); }
      } else {
        var vals = [];
        for (l = 0; l < r; l++) { vals.push([]); for (k = 0; k < c; k++) vals[l].push(rnd ? s.rnd(1, 10) : l * c + k + 1); }
        code = D(R`
          // Tableau à 2 dimensions : ${r} lignes, ${c} colonnes
          int[,] grille = new int[${r}, ${c}];

          // Remplissage avec une double boucle
          for (int ligne = 0; ligne < grille.GetLength(0); ligne++)       // GetLength(0) = nb de lignes
          {
              for (int colonne = 0; colonne < grille.GetLength(1); colonne++) // GetLength(1) = nb de colonnes
              {
                  ${rnd ? 'grille[ligne, colonne] = Random.Shared.Next(1, 10);' : 'grille[ligne, colonne] = ligne * grille.GetLength(1) + colonne + 1;'}
              }
          }

          // Affichage ligne par ligne
          for (int ligne = 0; ligne < grille.GetLength(0); ligne++)
          {
              for (int colonne = 0; colonne < grille.GetLength(1); colonne++)
              {
                  Console.Write($"{grille[ligne, colonne],4}");
              }
              Console.WriteLine();
          }
        `);
        vals.forEach(function (row) { s.wl(row.map(function (x) { return ('    ' + x).slice(-4); }).join('')); });
      }
      return {
        titre: 'Tableau 2D ' + r + ' x ' + c + (chars ? ' (plateau de char)' : ''), interp: 'Tableau à 2 dimensions de ' + r + ' lignes et ' + c + ' colonnes' + (chars ? ' (plateau de jeu en char)' : rnd ? ' rempli au hasard' : ''),
        code: code, sim: s,
        expl: '<p>Un tableau 2D se déclare avec une virgule : <code>' + (chars ? 'char' : 'int') + '[,]</code>, et une case se lit avec <code>grille[ligne, colonne]</code>. On le parcourt avec <strong>deux boucles imbriquées</strong> ; <code>GetLength(0)</code> et <code>GetLength(1)</code> donnent le nombre de lignes et de colonnes.</p>',
        variantes: chars ? [{ titre: 'Morpion simple à deux joueurs', code: morpionCode() }] : [{ titre: 'Créer la grille avec ses valeurs', code: D(R`
          int[,] grille =
          {
              { 1, 2, 3 },
              { 4, 5, 6 },
              { 7, 8, 9 }
          };
          Console.WriteLine(grille[1, 2]); // ligne 1, colonne 2 → 6
        `) }, { titre: 'Avec AfficherTableau2D (bibliothèque)', code: prog('int[,] grille = new int[' + r + ', ' + c + '];\ngrille[0, 0] = 5;\nAfficherTableau2D(grille);', ['AfficherTableau2D']) }],
        liens: lk(['tableaux-2d-cest-quoi', 'tableaux-2d-parcourir', chars ? 'tableaux-2d-morpion' : 'tableaux-2d-valeurs', chars ? 'lib-grille-2d' : 'AfficherTableau2D'])
      };
    }
  });
  function morpionCode() {
    return D(R`
      // Morpion à deux joueurs (X et O) sur une grille 3 x 3
      char[,] grille = new char[3, 3];
      for (int l = 0; l < 3; l++)
      {
          for (int c = 0; c < 3; c++)
          {
              grille[l, c] = '.';
          }
      }

      char joueur = 'X';
      for (int tour = 1; tour <= 9; tour++)
      {
          // Affichage de la grille
          for (int l = 0; l < 3; l++)
          {
              Console.WriteLine($" {grille[l, 0]} {grille[l, 1]} {grille[l, 2]}");
          }

          // Case choisie (ligne et colonne de 1 à 3, case libre)
          int ligne;
          int colonne;
          do
          {
              Console.Write($"Joueur {joueur}, ligne (1-3) : ");
              while (!int.TryParse(Console.ReadLine(), out ligne) || ligne < 1 || ligne > 3)
              {
                  Console.Write("Entre 1, 2 ou 3 : ");
              }
              Console.Write($"Joueur {joueur}, colonne (1-3) : ");
              while (!int.TryParse(Console.ReadLine(), out colonne) || colonne < 1 || colonne > 3)
              {
                  Console.Write("Entre 1, 2 ou 3 : ");
              }
          } while (grille[ligne - 1, colonne - 1] != '.');

          grille[ligne - 1, colonne - 1] = joueur;
          joueur = joueur == 'X' ? 'O' : 'X'; // au tour de l'autre
      }
      Console.WriteLine("Partie terminée !");
    `);
  }
  add({
    id: 'morpion', fam: 'Programmes', kw: { morpion: 10 }, must: ['morpion'],
    gen: function (p) {
      var s = new Sim(), g = [['.', '.', '.'], ['.', '.', '.'], ['.', '.', '.']], j = 'X';
      var coups = [[2, 2], [1, 1], [1, 2], [3, 2], [1, 3], [3, 1], [2, 1], [2, 3], [3, 3]];
      coups.forEach(function (cp, t) {
        for (var l = 0; l < 3; l++) s.wl(' ' + g[l][0] + ' ' + g[l][1] + ' ' + g[l][2]);
        s.w('Joueur ' + j + ', ligne (1-3) : '); s.inp1(String(cp[0])); s.w('Joueur ' + j + ', colonne (1-3) : '); s.inp1(String(cp[1]));
        g[cp[0] - 1][cp[1] - 1] = j; j = j === 'X' ? 'O' : 'X';
      });
      s.wl('Partie terminée !');
      return { titre: 'Morpion (grille char[,])', interp: 'Morpion à deux joueurs sur un tableau 2D de char 3 x 3', code: morpionCode(), sim: s,
        expl: '<p>La grille est un <code>char[,]</code> rempli de <code>\'.\'</code>. À chaque tour : affichage, saisie validée (bornes + case libre avec un <code>do…while</code>), puis on change de joueur avec le ternaire. À toi d\'ajouter la vérification des 3 alignés !</p>',
        variantes: [], liens: lk(['tableaux-2d-morpion', 'tableaux-2d-afficher', 'conditions-ternaire']) };
    }
  });

  /* ---------------------------------------------------------
     5.9 Listes (List<T>) : même générateur, conteneur List
     --------------------------------------------------------- */
  function listRecipe(id, kw, must, bonus) {
    add({ id: id, fam: 'Listes', kw: kw, must: must, no: { tableau: 3, grille: 5, menu: 4, euromillions: 5, pendu: 3, mystere: 3 }, bonus: bonus, gen: genList });
  }
  listRecipe('list-creer', { liste: 7, ajouter: 3, afficher: 1 }, ['liste'], function (p) { return p.has('ajouter') ? 2 : 0; });
  listRecipe('list-saisie', { liste: 5, demander: 4, ajouter: 2 }, ['liste', 'demander ajouter'], function (p) { return (p.has('demander') ? 2 : -2) + (/\bjusqu|\bfin\b|\btant qu|\butilisateur/.test(p.s0) ? 9 : 0); });
  listRecipe('list-supprimer', { liste: 5, supprimer: 5 }, ['liste', 'supprimer'], null);
  listRecipe('list-chercher', { liste: 5, chercher: 5 }, ['liste', 'chercher'], null);
  listRecipe('list-trier', { liste: 5, trier: 5 }, ['liste', 'trier'], null);


  /* ---------------------------------------------------------
     5.10 Fonctions
     --------------------------------------------------------- */
  // sujets possibles de « une fonction qui … »
  var FN_TOPICS = [
    { test: function (p) { return p.has('tva'); }, name: 'CalculerTVA', lib: 'CalculerTVA', call: 'double prixTTC = CalculerTVA(100, 8.1);\nConsole.WriteLine($"Prix TTC : {prixTTC:F2} CHF");', out: ['Prix TTC : 108,10 CHF'], what: 'calcule le prix TTC (avec TVA)' },
    { test: function (p) { return p.has('moyenne'); }, name: 'Moyenne', lib: 'Moyenne', call: 'int[] notes = { 4, 5, 6, 3 };\nConsole.WriteLine($"Moyenne : {Moyenne(notes):F2}");', out: ['Moyenne : 4,50'], what: 'calcule la moyenne d\'un tableau' },
    { test: function (p) { return p.has('somme') && p.has('tableau'); }, name: 'Somme', lib: 'Somme', call: 'int[] nombres = { 4, 8, 15 };\nConsole.WriteLine($"Somme : {Somme(nombres)}");', out: ['Somme : 27'], what: 'additionne les éléments d\'un tableau' },
    { test: function (p) { return p.has('max') && p.has('tableau'); }, name: 'Maximum', lib: 'Maximum', call: 'int[] nombres = { 4, 42, 15 };\nConsole.WriteLine($"Le plus grand : {Maximum(nombres)}");', out: ['Le plus grand : 42'], what: 'trouve le plus grand élément d\'un tableau' },
    { test: function (p) { return p.has('max'); }, name: 'PlusGrand', code: '// Retourne le plus grand des deux nombres\nint PlusGrand(int a, int b)\n{\n    if (a > b)\n    {\n        return a;\n    }\n    return b;\n}', call: 'Console.WriteLine($"Le plus grand : {PlusGrand(12, 47)}");', out: ['Le plus grand : 47'], what: 'retourne le plus grand de deux nombres' },
    { test: function (p) { return p.has('cercle'); }, name: 'AireCercle', lib: 'AireCercle', call: 'Console.WriteLine($"Aire : {AireCercle(3):F2}");', out: ['Aire : 28,27'], what: 'calcule l\'aire d\'un cercle' },
    { test: function (p) { return p.has('rectangle', 'aire'); }, name: 'AireRectangle', lib: 'AireRectangle', call: 'Console.WriteLine($"Aire : {AireRectangle(5, 3)}");', out: ['Aire : 15'], what: 'calcule l\'aire d\'un rectangle' },
    { test: function (p) { return p.has('puissance', 'carre'); }, name: 'Carre', code: '// Retourne le carré d\'un nombre (n x n)\nint Carre(int nombre)\n{\n    return nombre * nombre;\n}', call: 'Console.WriteLine($"Le carré de 7 est {Carre(7)}");', out: ['Le carré de 7 est 49'], what: 'retourne le carré d\'un nombre' },
    { test: function (p) { return p.has('pair'); }, name: 'EstPair', lib: 'EstPair', call: 'if (EstPair(10))\n{\n    Console.WriteLine("10 est pair");\n}', out: ['10 est pair'], what: 'dit si un nombre est pair (bool)' },
    { test: function (p) { return p.has('factorielle'); }, name: 'Factorielle', lib: 'Factorielle', call: 'Console.WriteLine($"5! = {Factorielle(5)}");', out: ['5! = 120'], what: 'calcule la factorielle' },
    { test: function (p) { return p.has('premier'); }, name: 'EstPremier', lib: 'EstPremier', call: 'Console.WriteLine($"7 est premier : {EstPremier(7)}");', out: ['7 est premier : True'], what: 'dit si un nombre est premier' },
    { test: function (p) { return p.has('celsius'); }, name: 'CelsiusVersFahrenheit', lib: 'CelsiusVersFahrenheit', call: 'Console.WriteLine($"20 °C = {CelsiusVersFahrenheit(20)} °F");', out: ['20 °C = 68 °F'], what: 'convertit des °C en °F' },
    { test: function (p) { return p.has('inverser'); }, name: 'InverserTexte', lib: 'InverserTexte', call: 'Console.WriteLine(InverserTexte("Bonjour"));', out: ['ruojnoB'], what: 'inverse un texte' },
    { test: function (p) { return p.has('voyelle'); }, name: 'CompterVoyelles', lib: 'CompterVoyelles', call: 'Console.WriteLine($"Voyelles : {CompterVoyelles("Bonjour")}");', out: ['Voyelles : 3'], what: 'compte les voyelles' },
    { test: function (p) { return p.has('de'); }, name: 'LancerDe', lib: 'LancerDe', call: null, what: 'lance un dé' },
    { test: function (p) { return p.has('demander') && p.has('virgule'); }, name: 'GetDoubleFromUser', lib: 'GetDoubleFromUser', call: 'double prix = GetDoubleFromUser("Prix ?");\nConsole.WriteLine($"Prix : {prix:F2}");', inp: ['12,5'], out: ['Prix ?', '12,5', 'Prix : 12,50'], what: 'demande un nombre à virgule' },
    { test: function (p) { return p.has('demander'); }, name: 'GetIntFromUser', lib: 'GetIntFromUser', call: 'int age = GetIntFromUser("Quel est ton âge ?");\nConsole.WriteLine($"Tu as {age} ans.");', inp: ['16'], out: ['Quel est ton âge ?', '16', 'Tu as 16 ans.'], what: 'demande un nombre entier (TryParse)' },
    { test: function (p) { return p.has('somme', 'calcul', 'nombre'); }, name: 'Additionner', code: '// Retourne la somme de deux nombres\nint Additionner(int a, int b)\n{\n    int resultat = a + b;\n    return resultat;\n}', call: 'int total = Additionner(3, 4);\nConsole.WriteLine($"3 + 4 = {total}");', out: ['3 + 4 = 7'], what: 'additionne deux nombres et retourne le résultat' }
  ];
  add({
    id: 'fonction', fam: 'Fonctions', kw: { fonction: 10, retour: 2, parametre: 2, calcul: 1, vide: 2 }, must: ['fonction'],
    no: { tuple: 8, defaut: 7 },
    gen: function (p) {
      var tp = null;
      for (var i = 0; i < FN_TOPICS.length; i++) if (FN_TOPICS[i].test(p)) { tp = FN_TOPICS[i]; break; }
      var isVoid = !tp && (p.has('afficher', 'vide') || /\bqui affiche|\bne retourne rien\b|\bvoid\b|\bdire bonjour|\bsaluer|\bsalue\b/.test(p.s));
      var s = new Sim(), code, titre, interp, expl;
      if (isVoid) {
        var fn = p.fnName || 'DireBonjour';
        code = D(R`
          // Appel de la fonction (2 fois, avec des valeurs différentes)
          ${fn}("Arthur");
          ${fn}("Léa");

          // ===== Fonctions =====

          // Fonction "void" : elle fait quelque chose mais ne retourne rien
          void ${fn}(string prenom)
          {
              Console.WriteLine($"Bonjour {prenom} !");
          }
        `);
        s.wl('Bonjour Arthur !').wl('Bonjour Léa !');
        titre = 'Fonction void avec un paramètre'; interp = 'Créer une fonction (void) qui affiche un message pour le prénom reçu';
        expl = '<p><code>void</code> = la fonction ne renvoie rien, elle <em>fait</em> quelque chose (afficher). Le <strong>paramètre</strong> <code>prenom</code> reçoit la valeur donnée à l\'appel. Les fonctions s\'écrivent en bas du fichier (fonctions locales), en PascalCase.</p>';
      } else {
        if (!tp) tp = FN_TOPICS[FN_TOPICS.length - 1];
        if (tp.name === 'LancerDe') return genDe(p);
        var name = tp.name;
        var fcode = tp.lib ? null : tp.code;
        if (p.fnName && fcode) { fcode = fcode.split(name).join(p.fnName); name = p.fnName; }
        var call = p.fnName && fcode ? tp.call.split(tp.name).join(p.fnName) : tp.call;
        code = prog('// Appel de la fonction et utilisation du résultat\n' + call, [tp.lib || { code: fcode }]);
        (tp.inp ? tp.out : tp.out).forEach(function (l, k) { if (tp.inp && tp.inp.indexOf(l) >= 0 && k > 0) { s.inp1(l); } else s.wl(l); });
        titre = 'Fonction ' + name; interp = 'Créer une fonction ' + name + ' qui ' + tp.what + ', puis l\'appeler';
        expl = '<p>Une fonction = <strong>type de retour</strong> + <strong>NomEnPascalCase</strong> + <code>(paramètres)</code> + un bloc qui se termine par <code>return valeur;</code>. ' +
          'On l\'appelle avec des valeurs et on <strong>utilise</strong> ce qu\'elle renvoie (variable, affichage, condition). En M319, les fonctions sont des <em>fonctions locales</em> écrites en bas du Program.cs (pas de <code>static</code>, pas de classe).</p>';
      }
      return {
        titre: titre, interp: interp, code: code, sim: s, expl: expl,
        variantes: [{ titre: 'Fonction void vs fonction qui retourne', code: D(R`
          AfficherSomme(3, 4);              // void : on l'appelle seule
          int total = CalculerSomme(3, 4);  // retour : on récupère la valeur
          Console.WriteLine(total * 10);

          // ===== Fonctions =====

          // N'affiche rien d'autre que le résultat, ne retourne rien
          void AfficherSomme(int a, int b)
          {
              Console.WriteLine($"{a} + {b} = {a + b}");
          }

          // Retourne le résultat (l'appelant décide quoi en faire)
          int CalculerSomme(int a, int b)
          {
              return a + b;
          }
        `) }],
        liens: lk(['fonctions-anatomie', isVoid ? 'fonctions-parametres' : 'fonctions-retour', 'fonctions-appeler', 'fonctions-locales', tp && tp.lib ? tp.lib : null])
      };
    }
  });
  add({
    id: 'fn-tuple', fam: 'Fonctions', kw: { tuple: 9, fonction: 2, retour: 1 }, must: ['tuple'],
    gen: function (p) {
      var code = prog(R`
        int[] notes = { 4, 6, 3, 5 };
        (int min, int max) = MinEtMax(notes);
        Console.WriteLine($"Min : {min}, max : {max}");
      `, [{ code: R`
        // Retourne DEUX valeurs avec un tuple
        (int, int) MinEtMax(int[] tableau)
        {
            int min = tableau[0];
            int max = tableau[0];
            for (int i = 1; i < tableau.Length; i++)
            {
                if (tableau[i] < min)
                {
                    min = tableau[i];
                }
                if (tableau[i] > max)
                {
                    max = tableau[i];
                }
            }
            return (min, max);
        }
      ` }]);
      var s = new Sim(); s.wl('Min : 3, max : 6');
      return { titre: 'Fonction qui retourne un tuple', interp: 'Retourner plusieurs valeurs d\'une fonction avec un tuple', code: code, sim: s,
        expl: '<p>Le type de retour <code>(int, int)</code> permet de renvoyer deux valeurs : <code>return (min, max);</code>. À l\'appel, on les récupère dans deux variables.</p>', variantes: [], liens: lk(['fonctions-tuple', 'lib-calculer-avec-verification']) };
    }
  });
  add({
    id: 'fn-defaut', fam: 'Fonctions', kw: { defaut: 7, parametre: 3, fonction: 2 }, must: ['defaut'],
    no: { 'switch': 5 },
    gen: function (p) {
      var code = prog(R`
        AfficherLigne();        // utilise la valeur par défaut : 20
        AfficherLigne(5);       // 5 tirets
        AfficherLigne(10, '='); // 10 signes =
      `, [{ code: R`
        // longueur et symbole ont une valeur par défaut : on peut les omettre à l'appel
        void AfficherLigne(int longueur = 20, char symbole = '-')
        {
            Console.WriteLine(new string(symbole, longueur));
        }
      ` }]);
      var s = new Sim(); s.wl('--------------------').wl('-----').wl('==========');
      return { titre: 'Paramètre avec valeur par défaut', interp: 'Fonction dont les paramètres ont une valeur par défaut', code: code, sim: s,
        expl: '<p><code>int longueur = 20</code> dans les paramètres : si l\'appel ne donne pas de valeur, c\'est 20. Les paramètres par défaut doivent être <strong>à la fin</strong>.</p>', variantes: [], liens: lk(['fonctions-valeur-defaut']) };
    }
  });
  add({
    id: 'fn-tableau', fam: 'Fonctions', kw: { fonction: 4, tableau: 4, parametre: 3, retour: 2 }, must: ['fonction', 'tableau'],
    bonus: function (p) { return p.has('parametre', 'retour') ? 4 : 0; },
    no: { moyenne: 4, somme: 4, max: 4 },
    gen: function (p) {
      var code = prog(R`
        int[] nombres = CreerTableau(5);   // la fonction RETOURNE un tableau
        AfficherTableau(nombres);          // la fonction REÇOIT un tableau
      `, [{ code: R`
        // Crée un tableau de "taille" cases remplies avec 1, 2, 3...
        int[] CreerTableau(int taille)
        {
            int[] tableau = new int[taille];
            for (int i = 0; i < tableau.Length; i++)
            {
                tableau[i] = i + 1;
            }
            return tableau;
        }
      ` }, 'AfficherTableau']);
      var s = new Sim(); s.wl('[1] [2] [3] [4] [5] ');
      return { titre: 'Fonction qui reçoit / retourne un tableau', interp: 'Passer un tableau en paramètre et retourner un tableau', code: code, sim: s,
        expl: '<p>Un paramètre <code>int[] tableau</code> reçoit un tableau entier ; le type de retour <code>int[]</code> permet de renvoyer un tableau. Dans la fonction, utilise <code>tableau.Length</code> (la fonction marche pour toutes les tailles).</p>', variantes: [], liens: lk(['fonctions-parametres-tableau', 'fonctions-retourner-tableau']) };
    }
  });

  /* ---------------------------------------------------------
     5.11 Calculs (Math)
     --------------------------------------------------------- */
  function readD(v, q, s, ex, min) {
    var rc = readCode(v, 'double', q, min);
    if (s) simRead(s, q, rc.err, [ex], 'double', rc.ok);
    return rc.code;
  }
  function mathRecipe(o) {
    add({ id: o.id, fam: 'Math', kw: o.kw, must: o.must, no: o.no, bonus: o.bonus, gen: function (p) {
      var s = new Sim(), r = o.make(p, s);
      return { titre: r.titre, interp: r.interp, code: r.code, sim: s, expl: r.expl, variantes: r.vars || [], liens: lk(r.liens) };
    } });
  }
  mathRecipe({
    id: 'puissance', kw: { puissance: 8, carre: 2, calcul: 1 }, must: ['puissance'],
    no: { etoile: 6, tableau: 3, aire: 5, fonction: 3 },
    make: function (p, s) {
      var cube = /aucube/.test(p.s), sq = /aucarre/.test(p.s) || (p.has('carre') && !cube);
      var e = cube ? 3 : sq ? 2 : null;
      var code = (e ? '' : '') + readD('nombre', 'Entre un nombre : ', s, '3') + '\n' + (e ? '' : readD('exposant', 'Exposant : ', s, '4') + '\n') + '\n' +
        'double resultat = Math.Pow(nombre, ' + (e || 'exposant') + '); // nombre exposant ' + (e || 'exposant') + '\nConsole.WriteLine($"Résultat : {resultat}");';
      s.wl('Résultat : ' + fd(Math.pow(3, e || 4)));
      return { titre: e ? 'Mettre au ' + (cube ? 'cube' : 'carré') : 'Puissance (Math.Pow)', interp: e ? 'Calculer le ' + (cube ? 'cube' : 'carré') + ' d\'un nombre' : 'Calculer une puissance avec Math.Pow',
        code: code, expl: '<p><code>Math.Pow(x, y)</code> calcule x<sup>y</sup> et renvoie un <code>double</code>. Attention : en C#, <code>^</code> n\'est <strong>pas</strong> la puissance ! Pour un carré : <code>x * x</code>.</p>',
        vars: [{ titre: 'Sans Math.Pow (multiplication / boucle)', code: prog('double carre = 3 * 3;\nConsole.WriteLine(carre);\nConsole.WriteLine(Puissance(2, 10));', ['Puissance']) }], liens: ['nombres-puissance-racine', 'lib-puissance'] };
    }
  });
  mathRecipe({
    id: 'racine', kw: { racine: 9 }, must: ['racine'],
    make: function (p, s) {
      var code = readD('nombre', 'Entre un nombre positif : ', s, '20', 0) + '\n\ndouble racine = Math.Sqrt(nombre);\nConsole.WriteLine($"La racine carrée de {nombre} est {racine:F2}");';
      s.wl('La racine carrée de 20 est ' + ff(Math.sqrt(20), 'F2'));
      return { titre: 'Racine carrée (Math.Sqrt)', interp: 'Calculer la racine carrée d\'un nombre', code: code,
        expl: '<p><code>Math.Sqrt(x)</code> renvoie la racine carrée (un double). On refuse les nombres négatifs (la racine donnerait <code>NaN</code>).</p>', liens: ['nombres-puissance-racine'] };
    }
  });
  mathRecipe({
    id: 'valeur-absolue', kw: { absolu: 9 }, must: ['absolu'],
    make: function (p, s) {
      var code = 'int temperature = -7;\nint ecart = Math.Abs(temperature); // enlève le signe : 7\nConsole.WriteLine($"Valeur absolue de {temperature} : {ecart}");\nConsole.WriteLine($"Écart entre 3 et 10 : {Math.Abs(3 - 10)}");';
      s.wl('Valeur absolue de -7 : 7').wl('Écart entre 3 et 10 : 7');
      return { titre: 'Valeur absolue (Math.Abs)', interp: 'Enlever le signe d\'un nombre avec Math.Abs', code: code, expl: '<p><code>Math.Abs</code> rend un nombre positif : pratique pour un <strong>écart</strong> entre deux valeurs (« tu es à 5 du nombre mystère »).</p>', liens: ['nombres-puissance-racine'] };
    }
  });
  mathRecipe({
    id: 'cercle', kw: { cercle: 9, aire: 2, pi: 2 }, must: ['cercle pi'],
    make: function (p, s) {
      var code = readD('rayon', 'Rayon du cercle : ', s, '3', 0) + '\n\ndouble aire = Math.PI * rayon * rayon;\ndouble perimetre = 2 * Math.PI * rayon;\nConsole.WriteLine($"Aire : {aire:F2}");\nConsole.WriteLine($"Périmètre : {perimetre:F2}");';
      s.wl('Aire : ' + ff(Math.PI * 9, 'F2')).wl('Périmètre : ' + ff(2 * Math.PI * 3, 'F2'));
      return { titre: 'Aire et périmètre d\'un cercle', interp: 'Calculer l\'aire (π r²) et le périmètre (2 π r) d\'un cercle', code: code,
        expl: '<p><code>Math.PI</code> vaut 3,14159… ; aire = π × r × r, périmètre = 2 × π × r. <code>:F2</code> affiche 2 décimales.</p>',
        vars: [{ titre: 'Avec AireCercle et PerimetreCercle (bibliothèque)', code: prog('Console.WriteLine($"Aire : {AireCercle(3):F2}, périmètre : {PerimetreCercle(3):F2}");', ['AireCercle', 'PerimetreCercle']) }], liens: ['nombres-puissance-racine', 'lib-cercle'] };
    }
  });
  mathRecipe({
    id: 'rectangle-aire', kw: { aire: 6, rectangle: 4, carre: 3, triangle: 3 }, must: ['aire'],
    no: { cercle: 6, etoile: 5 },
    make: function (p, s) {
      var tri = p.has('triangle'), sq = p.has('carre') && !p.has('rectangle');
      if (tri) {
        var c1 = readD('baseTriangle', 'Base : ', s, '6', 0) + '\n' + readD('hauteur', 'Hauteur : ', s, '4', 0) + '\n\ndouble aire = baseTriangle * hauteur / 2;\nConsole.WriteLine($"Aire du triangle : {aire}");';
        s.wl('Aire du triangle : 12');
        return { titre: 'Aire d\'un triangle', interp: 'Calculer l\'aire d\'un triangle (base × hauteur / 2)', code: c1, expl: '<p>Aire = base × hauteur / 2. <code>base</code> est un mot réservé en C#, d\'où le nom <code>baseTriangle</code>.</p>', liens: ['lib-rectangle'] };
      }
      if (sq) {
        var c2 = readD('cote', 'Longueur du côté : ', s, '5', 0) + '\n\nConsole.WriteLine($"Aire : {cote * cote}");\nConsole.WriteLine($"Périmètre : {4 * cote}");';
        s.wl('Aire : 25').wl('Périmètre : 20');
        return { titre: 'Aire et périmètre d\'un carré', interp: 'Calculer l\'aire et le périmètre d\'un carré', code: c2, expl: '<p>Aire = côté × côté, périmètre = 4 × côté.</p>', liens: ['lib-rectangle'] };
      }
      var c3 = readD('longueur', 'Longueur : ', s, '5', 0) + '\n' + readD('largeur', 'Largeur : ', s, '3,5', 0) + '\n\ndouble aire = longueur * largeur;\ndouble perimetre = 2 * (longueur + largeur);\nConsole.WriteLine($"Aire : {aire}");\nConsole.WriteLine($"Périmètre : {perimetre}");';
      s.wl('Aire : ' + fd(17.5)).wl('Périmètre : 17');
      return { titre: 'Aire et périmètre d\'un rectangle', interp: 'Calculer l\'aire et le périmètre d\'un rectangle', code: c3,
        expl: '<p>Aire = longueur × largeur ; périmètre = 2 × (longueur + largeur) — les parenthèses comptent !</p>',
        vars: [{ titre: 'Avec AireRectangle et PerimetreRectangle (bibliothèque)', code: prog('Console.WriteLine($"Aire : {AireRectangle(5, 3.5)}, périmètre : {PerimetreRectangle(5, 3.5)}");', ['AireRectangle', 'PerimetreRectangle']) }], liens: ['operateurs-priorite', 'lib-rectangle'] };
    }
  });
  mathRecipe({
    id: 'tva', kw: { tva: 9, prix: 2, calcul: 1 }, must: ['tva'],
    no: { ticket: 4, fonction: 3 },
    make: function (p, s) {
      var taux = p.nums.filter(function (x) { return x > 0 && x < 30; })[0]; taux = taux != null ? taux : 8.1;
      var code = '// Prix TTC = prix HT + TVA\nconst double TauxTva = ' + lit(taux, 'double') + '; // en %\n' + readD('prixHT', 'Prix HT (CHF) : ', s, '100', 0) + '\n\n' +
        'double montantTva = prixHT * TauxTva / 100;\ndouble prixTTC = prixHT + montantTva;\nConsole.WriteLine($"TVA ({TauxTva} %) : {montantTva:F2} CHF");\nConsole.WriteLine($"Prix TTC : {prixTTC:F2} CHF");';
      s.wl('TVA (' + fd(taux) + ' %) : ' + ff(100 * taux / 100, 'F2') + ' CHF').wl('Prix TTC : ' + ff(100 + 100 * taux / 100, 'F2') + ' CHF');
      return { titre: 'Calculer la TVA', interp: 'Calculer la TVA (' + fd(taux) + ' %) et le prix TTC à partir du prix HT', code: code,
        expl: '<p>TVA = prix HT × taux / 100 ; TTC = HT + TVA (ou HT × (1 + taux / 100)). Le taux est une <code>const</code>. Pour retrouver le HT depuis le TTC, on <strong>divise</strong> : TTC / (1 + taux / 100).</p>',
        vars: [{ titre: 'Avec CalculerTVA (bibliothèque)', code: prog('double prixTTC = CalculerTVA(100, ' + lit(taux, 'double') + ');\nConsole.WriteLine($"Prix TTC : {prixTTC:F2} CHF");', ['CalculerTVA']) },
          { titre: 'Avec PrixTTC et PrixHT', code: prog('Console.WriteLine($"TTC : {PrixTTC(100, 8.1):F2}");\nConsole.WriteLine($"HT : {PrixHT(108.1, 8.1):F2}");', ['PrixTTC', 'PrixHT']) }], liens: ['variables-const', 'lib-calculer-tva', 'lib-prix-ttc-ht'] };
    }
  });
  mathRecipe({
    id: 'rabais', kw: { rabais: 9, prix: 2, pourcentage: 2 }, must: ['rabais'],
    make: function (p, s) {
      var pct = p.nums.filter(function (x) { return x > 0 && x < 100; })[0] || 20;
      var code = readD('prix', 'Prix (CHF) : ', s, '80', 0) + '\n\ndouble rabais = prix * ' + pct + ' / 100.0; // ' + pct + ' %\ndouble prixFinal = prix - rabais;\nConsole.WriteLine($"Rabais : {rabais:F2} CHF, prix final : {prixFinal:F2} CHF");';
      s.wl('Rabais : ' + ff(80 * pct / 100, 'F2') + ' CHF, prix final : ' + ff(80 - 80 * pct / 100, 'F2') + ' CHF');
      return { titre: 'Appliquer un rabais de ' + pct + ' %', interp: 'Calculer un prix après un rabais de ' + pct + ' %', code: code, expl: '<p>Rabais = prix × pourcentage / 100 ; on le soustrait du prix. <code>100.0</code> force une division à virgule.</p>', liens: ['lib-appliquer-rabais', 'operateurs-division-entiere'] };
    }
  });
  mathRecipe({
    id: 'pourcentage', kw: { pourcentage: 8, calcul: 1 }, must: ['pourcentage'],
    no: { rabais: 5, chance: 4, hasard: 5, tva: 5, chargement: 4 },
    make: function (p, s) {
      var code = 'int bonnesReponses = 7;\nint total = 9;\ndouble pourcentage = (double)bonnesReponses / total * 100; // (double) sinon 7 / 9 = 0 !\nConsole.WriteLine($"Réussite : {pourcentage:F1} %");';
      s.wl('Réussite : ' + ff(7 / 9 * 100, 'F1') + ' %');
      return { titre: 'Calculer un pourcentage', interp: 'Calculer quel pourcentage une partie représente du total', code: code, expl: '<p>Pourcentage = partie / total × 100. Attention à la division entière : le <code>(double)</code> est indispensable avec deux <code>int</code>.</p>', liens: ['operateurs-division-entiere', 'lib-pourcentage'] };
    }
  });
  mathRecipe({
    id: 'celsius', kw: { celsius: 9, convertir: 2 }, must: ['celsius'],
    no: { tableau: 4, si: 3 },
    make: function (p, s) {
      var inv = /fahrenheit (?:en|vers) (?:celsius|degre)/.test(p.s);
      var code = inv ? readD('fahrenheit', 'Température en °F : ', s, '68') + '\n\ndouble celsius = (fahrenheit - 32) * 5 / 9;\nConsole.WriteLine($"{fahrenheit} °F = {celsius:F1} °C");'
        : readD('celsius', 'Température en °C : ', s, '21,5') + '\n\ndouble fahrenheit = celsius * 9 / 5 + 32;\nConsole.WriteLine($"{celsius} °C = {fahrenheit:F1} °F");';
      s.wl(inv ? '68 °F = 20,0 °C' : fd(21.5) + ' °C = ' + ff(21.5 * 9 / 5 + 32, 'F1') + ' °F');
      return { titre: inv ? 'Fahrenheit → Celsius' : 'Celsius → Fahrenheit', interp: 'Convertir une température ' + (inv ? '°F en °C' : '°C en °F'), code: code, expl: '<p>°F = °C × 9 / 5 + 32 et °C = (°F − 32) × 5 / 9. Avec des <code>double</code>, pas de problème de division entière.</p>', liens: ['lib-celsius-fahrenheit', 'operateurs-priorite'] };
    }
  });
  mathRecipe({
    id: 'factorielle', kw: { factorielle: 10 }, must: ['factorielle'],
    make: function (p, s) {
      var n = clampN(pick(p.nums[0]), 0, 20, 5);
      var code = 'int n = ' + n + ';\nlong resultat = 1; // long : la factorielle grandit très vite\nfor (int i = 2; i <= n; i++)\n{\n    resultat *= i;\n}\nConsole.WriteLine($"{n}! = {resultat}");';
      var f = 1; for (var i = 2; i <= n; i++) f *= i; s.wl(n + '! = ' + f);
      return { titre: 'Factorielle de ' + n, interp: 'Calculer ' + n + '! = 1 × 2 × … × ' + n, code: code, expl: '<p>On part de 1 (pas de 0 !) et on multiplie par chaque nombre jusqu\'à n. <code>long</code> car 13! dépasse déjà la capacité d\'un <code>int</code>.</p>',
        vars: [{ titre: 'Avec la fonction Factorielle (bibliothèque)', code: prog('Console.WriteLine($"' + n + '! = {Factorielle(' + n + ')}");', ['Factorielle']) }], liens: ['lib-factorielle', 'algos-classiques-accumulateur'] };
    }
  });
  mathRecipe({
    id: 'premier', kw: { premier: 10 }, must: ['premier'],
    make: function (p, s) {
      var list = /\bliste|afficher les|tous les|jusqu|entre|de \d+ a\b/.test(p.s) || p.max != null || p.has('boucle');
      if (list) {
        var b = Math.round(pick(p.max, 50));
        var code = prog('// Affiche les nombres premiers jusqu\'à ' + b + '\nfor (int i = 2; i <= ' + b + '; i++)\n{\n    if (EstPremier(i))\n    {\n        Console.Write($"{i} ");\n    }\n}\nConsole.WriteLine();', ['EstPremier']);
        var r = ''; for (var i = 2; i <= b; i++) if (isPrime(i)) r += i + ' '; s.wl(r);
        return { titre: 'Nombres premiers jusqu\'à ' + b, interp: 'Afficher tous les nombres premiers jusqu\'à ' + b, code: code, expl: '<p>La boucle teste chaque nombre avec la fonction <code>EstPremier</code> : on cherche un diviseur entre 2 et √n ; s\'il n\'y en a aucun, le nombre est premier.</p>', liens: ['lib-est-premier', 'fonctions-retour'] };
      }
      var code2 = prog(readCode('nombre', 'int', 'Entre un nombre : ').code + '\n\nif (EstPremier(nombre))\n{\n    Console.WriteLine($"{nombre} est premier.");\n}\nelse\n{\n    Console.WriteLine($"{nombre} n\'est pas premier.");\n}', ['EstPremier']);
      simRead(s, 'Entre un nombre : ', ERR_INT, ['17'], 'int'); s.wl('17 est premier.');
      return { titre: 'Nombre premier ?', interp: 'Vérifier si un nombre est premier', code: code2, expl: '<p>Un nombre premier n\'a que 2 diviseurs : 1 et lui-même. La fonction cherche un diviseur (<code>nombre % diviseur == 0</code>) jusqu\'à la racine du nombre.</p>', liens: ['lib-est-premier', 'operateurs-modulo'] };
    }
  });
  function isPrime(n) { if (n < 2) return false; for (var d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; }
  mathRecipe({
    id: 'pgcd', kw: { pgcd: 9 }, must: ['pgcd'],
    make: function (p, s) {
      var a = Math.round(pick(p.nums[0], 48)), b = Math.round(pick(p.nums[1], 36));
      var code = prog('int a = ' + a + ';\nint b = ' + b + ';\nConsole.WriteLine($"PGCD({a}, {b}) = {PGCD(a, b)}");\nConsole.WriteLine($"PPCM({a}, {b}) = {PPCM(a, b)}");', ['PGCD', 'PPCM']);
      var g = function (x, y) { while (y) { var r = x % y; x = y; y = r; } return x; };
      s.wl('PGCD(' + a + ', ' + b + ') = ' + g(a, b)).wl('PPCM(' + a + ', ' + b + ') = ' + (a / g(a, b) * b));
      return { titre: 'PGCD et PPCM', interp: 'Calculer le PGCD (Euclide) et le PPCM de ' + a + ' et ' + b, code: code, expl: '<p>Algorithme d\'Euclide : on remplace (a, b) par (b, a % b) jusqu\'à ce que b vaille 0. PPCM = a / PGCD × b.</p>', liens: ['lib-pgcd'] };
    }
  });
  mathRecipe({
    id: 'duree', kw: { duree: 9, seconde: 2, convertir: 3 }, must: ['duree seconde'],
    no: { attendre: 8, rebours: 6, chargement: 6, touche: 6, lentement: 6 },
    bonus: function (p) { return p.has('duree') ? 0 : (p.has('convertir') ? 2 : -20); },
    make: function (p, s) {
      var code = readCode('totalSecondes', 'int', 'Nombre de secondes : ', 0).code + '\n\nint heures = totalSecondes / 3600;\nint minutes = (totalSecondes % 3600) / 60;\nint secondes = totalSecondes % 60;\nConsole.WriteLine($"{heures} h {minutes:D2} min {secondes:D2} s");';
      simRead(s, 'Nombre de secondes : ', '', ['3725'], 'int'); s.wl('1 h 02 min 05 s');
      return { titre: 'Convertir des secondes en h / min / s', interp: 'Transformer un nombre de secondes en heures, minutes et secondes', code: code, expl: '<p>Division entière <code>/</code> pour le nombre d\'heures, modulo <code>%</code> pour ce qui reste. <code>:D2</code> affiche toujours 2 chiffres (5 → 05).</p>', liens: ['operateurs-modulo', 'lib-formater-duree'] };
    }
  });
  mathRecipe({
    id: 'vitesse', kw: { vitesse: 9, calcul: 1 }, must: ['vitesse'],
    no: { si: 3 },
    make: function (p, s) {
      var code = readD('distance', 'Distance (km) : ', s, '150', 0) + '\n' + readD('heures', 'Durée (heures) : ', s, '2', 0.01) + '\n\ndouble vitesse = distance / heures;\nConsole.WriteLine($"Vitesse moyenne : {vitesse:F1} km/h");\nConsole.WriteLine($"Soit {vitesse / 3.6:F1} m/s");';
      s.wl('Vitesse moyenne : 75,0 km/h').wl('Soit ' + ff(75 / 3.6, 'F1') + ' m/s');
      return { titre: 'Calculer une vitesse moyenne', interp: 'Vitesse = distance / temps', code: code, expl: '<p>vitesse = distance / durée. Pour passer de km/h en m/s, on divise par 3,6.</p>', liens: ['lib-calculer-vitesse'] };
    }
  });
  mathRecipe({
    id: 'devise', kw: { devise: 9, prix: 2, convertir: 2 }, must: ['devise'],
    make: function (p, s) {
      var code = '// Convertisseur CHF → EUR\nconst double TauxChfEur = 0.95; // 1 CHF = 0,95 EUR (exemple : vérifie le taux du jour)\n' + readD('montantChf', 'Montant en CHF : ', s, '50', 0) + '\n\ndouble montantEur = montantChf * TauxChfEur;\nConsole.WriteLine($"{montantChf:F2} CHF = {montantEur:F2} EUR");';
      s.wl('50,00 CHF = ' + ff(50 * 0.95, 'F2') + ' EUR');
      return { titre: 'Convertisseur de devises', interp: 'Convertir des CHF en euros avec un taux de change', code: code, expl: '<p>Montant × taux. Le taux est une <code>const</code> en haut du programme : facile à mettre à jour. Dans l\'autre sens (EUR → CHF) on <strong>divise</strong> par le taux.</p>', liens: ['variables-const', 'conversions-double-tryparse'] };
    }
  });

  /* ---------------------------------------------------------
     5.12 Hasard (Random)
     --------------------------------------------------------- */
  add({
    id: 'nombre-aleatoire', fam: 'Hasard', kw: { hasard: 7, nombre: 2, entier: 1 }, must: ['hasard'],
    no: { tableau: 6, liste: 6, de: 4, pileface: 6, mystere: 7, element: 3, doublon: 6, melanger: 6, lettre: 4, virgule: 3, prenom: 3, mot: 3, chance: 4, pourcentage: 4, euromillions: 6, shifumi: 6 },
    bonus: function (p) { return (p.countN > 1 || p.size > 1 ? -5 : 0); },
    gen: function (p) {
      var lo = Math.round(pick(p.min, 1)), hi = Math.round(pick(p.max, 100));
      if (lo > hi) { var t = lo; lo = hi; hi = t; }
      var code = '// Nombre entier au hasard entre ' + lo + ' et ' + hi + ' (inclus)\nint nombre = Random.Shared.Next(' + lo + ', ' + (hi + 1) + '); // ' + (hi + 1) + ' car la borne de droite est EXCLUE\nConsole.WriteLine($"Nombre tiré : {nombre}");';
      var s = new Sim(); s.wl('Nombre tiré : ' + s.rnd(lo, hi + 1));
      return {
        titre: 'Nombre aléatoire entre ' + lo + ' et ' + hi, interp: 'Tirer un nombre entier au hasard entre ' + lo + ' et ' + hi + ' (Random.Shared.Next)',
        code: code, sim: s,
        expl: '<p><code>Random.Shared.Next(min, max)</code> donne un entier de <code>min</code> à <code>max - 1</code> : la borne de droite est <strong>exclue</strong>, d\'où le <code>' + (hi + 1) + '</code>. Le résultat change à chaque exécution.</p>',
        variantes: [{ titre: 'Avec new Random() (ancienne écriture)', code: 'Random generateur = new Random();\nint nombre = generateur.Next(' + lo + ', ' + (hi + 1) + ');\nConsole.WriteLine($"Nombre tiré : {nombre}");' },
          { titre: 'Avec la fonction NombreAleatoire (bornes incluses)', code: prog('int nombre = NombreAleatoire(' + lo + ', ' + hi + ');\nConsole.WriteLine($"Nombre tiré : {nombre}");', ['NombreAleatoire']) }],
        liens: lk(['nombres-de-pile-face', 'tableaux-random', 'NombreAleatoire'])
      };
    }
  });
  function genDe(p) {
    var faces = 6, m = /\b(\d+) faces\b/.exec(p.s); if (m) faces = +m[1];
    var n = clampN(pick(p.count, p.countN), 1, 50, 1);
    var s = new Sim(), code;
    if (n > 1) {
      code = '// Lance ' + n + ' fois un dé à ' + faces + ' faces et fait le total\nint total = 0;\nfor (int i = 1; i <= ' + n + '; i++)\n{\n    int de = Random.Shared.Next(1, ' + (faces + 1) + ');\n    Console.WriteLine($"Lancer {i} : {de}");\n    total += de;\n}\nConsole.WriteLine($"Total : {total}");';
      var tot = 0; for (var i = 1; i <= n; i++) { var d = s.rnd(1, faces + 1); tot += d; s.wl('Lancer ' + i + ' : ' + d); } s.wl('Total : ' + tot);
    } else {
      code = '// Lance un dé à ' + faces + ' faces\nint de = Random.Shared.Next(1, ' + (faces + 1) + '); // de 1 à ' + faces + ' (' + (faces + 1) + ' exclu)\nConsole.WriteLine($"Le dé affiche : {de}");';
      s.wl('Le dé affiche : ' + s.rnd(1, faces + 1));
    }
    return {
      titre: n > 1 ? 'Lancer ' + n + ' dés' : 'Lancer un dé', interp: n > 1 ? 'Lancer un dé à ' + faces + ' faces ' + n + ' fois et additionner' : 'Lancer un dé à ' + faces + ' faces (nombre entre 1 et ' + faces + ')',
      code: code, sim: s,
      expl: '<p><code>Random.Shared.Next(1, ' + (faces + 1) + ')</code> : un nombre de 1 à ' + faces + ' (le ' + (faces + 1) + ' est exclu).</p>',
      variantes: [{ titre: 'Avec la fonction LancerDe (bibliothèque)', code: prog('int de = LancerDe(' + faces + ');\nConsole.WriteLine($"Le dé affiche : {de}");', ['LancerDe']) }],
      liens: lk(['nombres-de-pile-face', 'LancerDe', 'lib-jeux-des'])
    };
  }
  add({ id: 'de', fam: 'Hasard', kw: { de: 9, lancer: 3, hasard: 2 }, must: ['de'], no: { combat: 4, joueur: 3, tableau: 3 }, gen: genDe });
  add({
    id: 'pile-face', fam: 'Hasard', kw: { pileface: 10, lancer: 1 }, must: ['pileface'],
    gen: function (p) {
      var code = D(R`
        // Pile ou face : 0 ou 1 au hasard
        if (Random.Shared.Next(0, 2) == 0)
        {
            Console.WriteLine("Pile !");
        }
        else
        {
            Console.WriteLine("Face !");
        }
      `);
      var s = new Sim(); s.wl(s.rnd(0, 2) === 0 ? 'Pile !' : 'Face !');
      return { titre: 'Pile ou face', interp: 'Tirer pile ou face au hasard', code: code, sim: s, expl: '<p><code>Next(0, 2)</code> donne 0 ou 1 (le 2 est exclu) : une chance sur deux.</p>',
        variantes: [{ titre: 'Avec la fonction PileOuFace (bibliothèque)', code: prog('Console.WriteLine(PileOuFace());', ['PileOuFace']) }], liens: lk(['nombres-de-pile-face', 'PileOuFace']) };
    }
  });
  add({
    id: 'element-hasard', fam: 'Hasard', kw: { hasard: 5, tableau: 2, liste: 2, prenom: 2, mot: 2, texte: 1, choix: 2 }, must: ['hasard', 'tableau liste prenom mot texte choix objet'],
    no: { nombre: 3, entier: 4, doublon: 5, melanger: 5, mystere: 4, pendu: 6 },
    bonus: function (p) { return (/\belement|\bprenom|\bmot|\bfruit|\bnom|\bcouleur|\bchoisir|\bchoix|\bfruit|\banima|\bcarte/.test(p.s) ? 4 : -4) - (p.has('nombre', 'entier') ? 6 : 0); },
    gen: function (p) {
      var sp = arrSpec(p); if (sp.type !== 'string') sp = { name: 'prenoms', ex: EXV.prenoms, label: 'Prénom' };
      var vals = sp.ex.slice(0, 5), t = sp.name;
      var code = '// Choisir un élément au hasard dans un tableau\nstring[] ' + t + ' = { ' + vals.map(function (x) { return lit(x, 'string'); }).join(', ') + ' };\nint index = Random.Shared.Next(0, ' + t + '.Length); // de 0 à Length - 1\nConsole.WriteLine($"Choisi au hasard : {' + t + '[index]}");';
      var s = new Sim(); s.wl('Choisi au hasard : ' + vals[s.rnd(0, vals.length)]);
      return { titre: 'Élément au hasard d\'un tableau', interp: 'Tirer un élément au hasard dans un tableau de ' + t, code: code, sim: s,
        expl: '<p>On tire un <strong>index</strong> au hasard : <code>Next(0, ' + t + '.Length)</code> donne toujours un index valide (Length est exclu).</p>',
        variantes: [{ titre: 'Avec la fonction ElementAleatoire (bibliothèque)', code: prog('string[] ' + t + ' = { ' + vals.map(function (x) { return lit(x, 'string'); }).join(', ') + ' };\nConsole.WriteLine(ElementAleatoire(' + t + '));', ['ElementAleatoire']) }],
        liens: lk(['nombres-element-hasard', 'ElementAleatoire']) };
    }
  });
  add({
    id: 'sans-doublon', fam: 'Hasard', kw: { doublon: 8, hasard: 3, tirage: 1, nombre: 1 }, must: ['doublon'],
    no: { euromillions: 6, melanger: 3, liste: 2 },
    gen: function (p) {
      var n = clampN(pick(p.countN, p.size), 1, 20, 6), lo = Math.round(pick(p.min, 1)), hi = Math.round(pick(p.max, 49));
      if (hi - lo + 1 < n) hi = lo + n + 5;
      var code = prog('// Tire ' + n + ' nombres DIFFÉRENTS entre ' + lo + ' et ' + hi + '\nint[] tirage = TirageSansDoublon(' + n + ', ' + lo + ', ' + hi + ');\nArray.Sort(tirage);\nConsole.WriteLine($"Tirage : {string.Join(" ", tirage)}");', ['TirageSansDoublon']);
      var s = new Sim(), got = [];
      while (got.length < n) { var x = s.rnd(lo, hi + 1); if (got.indexOf(x) < 0) got.push(x); }
      got.sort(function (a, b) { return a - b; }); s.wl('Tirage : ' + got.join(' '));
      return { titre: 'Tirer ' + n + ' nombres sans doublon', interp: 'Tirer ' + n + ' nombres différents entre ' + lo + ' et ' + hi, code: code, sim: s,
        expl: '<p>On tire un nombre ; s\'il est déjà dans le tableau (boucle de vérification avec un <code>bool dejaTire</code>), on recommence. Le <code>while</code> tourne jusqu\'à en avoir ' + n + '.</p>', variantes: [], liens: lk(['nombres-sans-doublon', 'TirageSansDoublon']) };
    }
  });
  add({
    id: 'melanger', fam: 'Hasard', kw: { melanger: 9, tableau: 2 }, must: ['melanger'],
    gen: function (p) {
      var code = prog('int[] cartes = { 1, 2, 3, 4, 5, 6, 7, 8 };\nMelanger(cartes);\nConsole.WriteLine($"Mélangé : {string.Join(" ", cartes)}");', ['Melanger']);
      var s = new Sim(), a = [1, 2, 3, 4, 5, 6, 7, 8];
      for (var i = a.length - 1; i > 0; i--) { var j = s.rnd(0, i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; }
      s.wl('Mélangé : ' + a.join(' '));
      return { titre: 'Mélanger un tableau', interp: 'Mélanger un tableau au hasard (Fisher-Yates)', code: code, sim: s,
        expl: '<p>Algorithme de Fisher-Yates : en partant de la fin, on échange chaque case avec une case au hasard avant elle (ou elle-même).</p>', variantes: [], liens: lk(['nombres-melanger', 'Melanger']) };
    }
  });
  add({
    id: 'chance', fam: 'Hasard', kw: { chance: 6, pourcentage: 4, hasard: 2 }, must: ['pourcentage chance'],
    no: { tableau: 4, rabais: 5, tva: 5 },
    bonus: function (p) { return /\bchances?\b|\bprobabilite/.test(p.s) && (p.has('hasard') || /\bchances?\b/.test(p.s)) ? 6 : -6; },
    gen: function (p) {
      var pct = Math.round(p.nums.filter(function (x) { return x > 0 && x <= 100; })[0] || 30);
      var code = '// ' + pct + ' % de chance : on tire un nombre de 1 à 100\nint tirage = Random.Shared.Next(1, 101);\nif (tirage <= ' + pct + ')\n{\n    Console.WriteLine("Coup critique !");\n}\nelse\n{\n    Console.WriteLine("Attaque normale.");\n}';
      var s = new Sim(); s.wl(s.rnd(1, 101) <= pct ? 'Coup critique !' : 'Attaque normale.');
      return { titre: pct + ' % de chance', interp: 'Faire réussir une action avec ' + pct + ' % de chance', code: code, sim: s,
        expl: '<p>Un nombre de 1 à 100 est ≤ ' + pct + ' dans ' + pct + ' cas sur 100 : c\'est une probabilité de ' + pct + ' %.</p>',
        variantes: [{ titre: 'Avec la fonction Chance (bibliothèque)', code: prog('if (Chance(' + pct + '))\n{\n    Console.WriteLine("Coup critique !");\n}', ['Chance']) }], liens: lk(['nombres-pourcentage', 'Chance']) };
    }
  });
  add({
    id: 'aleatoire-double', fam: 'Hasard', kw: { hasard: 5, virgule: 5 }, must: ['hasard', 'virgule'],
    no: { tableau: 5, liste: 5 },
    gen: function (p) {
      var lo = pick(p.min, 0), hi = pick(p.max, 10);
      var code = '// Nombre à virgule au hasard entre ' + fd(lo) + ' et ' + fd(hi) + '\ndouble nombre = ' + lit(lo, 'double') + ' + Random.Shared.NextDouble() * ' + lit(hi - lo, 'double') + '; // NextDouble : entre 0 et 1\nConsole.WriteLine($"Nombre tiré : {nombre:F2}");';
      var s = new Sim(); var x = s.rng ? lo + s.rng.sample() * (hi - lo) : (s.ok = false, 0); s.wl('Nombre tiré : ' + ff(x, 'F2'));
      return { titre: 'Nombre à virgule aléatoire', interp: 'Tirer un nombre à virgule (double) au hasard', code: code, sim: s,
        expl: '<p><code>NextDouble()</code> donne un double entre 0 (inclus) et 1 (exclu) ; on le multiplie par la largeur de l\'intervalle et on ajoute le minimum.</p>', variantes: [], liens: lk(['nombres-de-pile-face']) };
    }
  });
  add({
    id: 'lettre-hasard', fam: 'Hasard', kw: { hasard: 5, lettre: 5, caractere: 3 }, must: ['hasard', 'lettre caractere'],
    no: { tableau: 4, pendu: 5 },
    gen: function (p) {
      var code = '// Lettre majuscule au hasard : \'A\' + un nombre de 0 à 25\nchar lettre = (char)(\'A\' + Random.Shared.Next(0, 26));\nConsole.WriteLine($"Lettre tirée : {lettre}");';
      var s = new Sim(); s.wl('Lettre tirée : ' + String.fromCharCode(65 + s.rnd(0, 26)));
      return { titre: 'Lettre au hasard', interp: 'Tirer une lettre de A à Z au hasard', code: code, sim: s, expl: '<p>Un <code>char</code> est un code numérique : \'A\' + 2 = \'C\'. Le cast <code>(char)</code> retransforme le nombre en lettre.</p>', variantes: [], liens: lk(['conversions-char-int']) };
    }
  });


  /* ---------------------------------------------------------
     5.13 Programmes complets
     --------------------------------------------------------- */
  function progRecipe(id, kw, must, make, no) {
    add({ id: id, fam: 'Programmes', kw: kw, must: must, no: no, gen: function (p) {
      var s = new Sim(), r = make(p, s);
      return { titre: r.titre, interp: r.interp, code: r.code, sim: s, expl: r.expl, variantes: r.vars || [], liens: lk(r.liens) };
    } });
  }
  progRecipe('nombre-mystere', { mystere: 10, hasard: 2, essai: 1 }, ['mystere'], function (p, s) {
    var lo = Math.round(pick(p.min, 1)), hi = Math.round(pick(p.max, 100));
    var lim = p.countN && /essai|tentative/.test(p.countNoun || '') ? p.countN : (/(\d+) (?:essais|tentatives|coups)/.exec(p.s) ? +/(\d+) (?:essais|tentatives|coups)/.exec(p.s)[1] : null);
    var code = D(R`
      // Jeu du nombre mystère : l'ordinateur choisit, le joueur devine
      int secret = Random.Shared.Next(${lo}, ${hi + 1}); // entre ${lo} et ${hi}
      int essais = 0;
      int proposition;

      Console.WriteLine("J'ai choisi un nombre entre ${lo} et ${hi}. Devine-le !");
      do
      {
          Console.Write("Ta proposition : ");
          while (!int.TryParse(Console.ReadLine(), out proposition))
          {
              Console.Write("${csq(ERR_INT)}");
          }
          essais++;

          if (proposition < secret)
          {
              Console.WriteLine("C'est plus !");
          }
          else if (proposition > secret)
          {
              Console.WriteLine("C'est moins !");
          }
      } while (proposition != secret);

      Console.WriteLine($"Bravo ! Tu as trouvé {secret} en {essais} essai(s).");
    `);
    var secret = s.rnd(lo, hi + 1), a = lo, b = hi, k = 0, g;
    s.wl("J'ai choisi un nombre entre " + lo + ' et ' + hi + '. Devine-le !');
    do {
      g = Math.floor((a + b) / 2); s.w('Ta proposition : '); s.inp1(String(g)); k++;
      if (g < secret) { s.wl("C'est plus !"); a = g + 1; } else if (g > secret) { s.wl("C'est moins !"); b = g - 1; }
    } while (g !== secret && k < 20);
    s.wl('Bravo ! Tu as trouvé ' + secret + ' en ' + k + ' essai(s).');
    var n = lim || 7;
    var vLim = D(R`
      // Version avec ${n} essais maximum
      int secret = Random.Shared.Next(${lo}, ${hi + 1});
      const int EssaisMax = ${n};
      int essais = 0;
      bool trouve = false;

      while (essais < EssaisMax && !trouve)
      {
          Console.Write($"Essai {essais + 1}/{EssaisMax} : ");
          int proposition;
          while (!int.TryParse(Console.ReadLine(), out proposition))
          {
              Console.Write("${csq(ERR_INT)}");
          }
          essais++;

          if (proposition == secret)
          {
              trouve = true;
          }
          else if (proposition < secret)
          {
              Console.WriteLine("C'est plus !");
          }
          else
          {
              Console.WriteLine("C'est moins !");
          }
      }

      if (trouve)
      {
          Console.WriteLine($"Bravo, trouvé en {essais} essai(s) !");
      }
      else
      {
          Console.WriteLine($"Perdu ! Le nombre était {secret}.");
      }
    `);
    var vRej = prog(R`
      bool rejouer;
      do
      {
          int secret = Random.Shared.Next(${lo}, ${hi + 1});
          int essais = 0;
          int proposition;
          Console.WriteLine("Nouveau nombre mystère ! À toi de jouer.");
          do
          {
              proposition = GetIntBetweenFromUser("Ta proposition :", ${lo}, ${hi});
              essais++;
              if (proposition < secret)
              {
                  Console.WriteLine("C'est plus !");
              }
              else if (proposition > secret)
              {
                  Console.WriteLine("C'est moins !");
              }
          } while (proposition != secret);
          Console.WriteLine($"Bravo ! Trouvé en {essais} essai(s).");

          rejouer = GetYesNoFromUser("Rejouer ? (o/n)");
      } while (rejouer);
    `, ['GetIntBetweenFromUser', 'GetYesNoFromUser']);
    var vars = [{ titre: 'Avec un nombre d\'essais limité (' + n + ')', code: vLim }, { titre: 'Avec « Rejouer ? » et les fonctions de la bibliothèque', code: vRej }];
    if (lim) vars.reverse();
    return {
      titre: 'Jeu du nombre mystère', interp: 'Nombre mystère entre ' + lo + ' et ' + hi + ' : plus / moins, compteur d\'essais' + (lim ? ' (voir la variante à ' + lim + ' essais)' : ''),
      code: code,
      expl: '<p>1) l\'ordinateur tire <code>secret</code> ; 2) un <code>do…while</code> demande une proposition (validée avec <code>TryParse</code>) et compte les essais ; 3) on indique « plus » ou « moins » ; 4) on sort quand <code>proposition == secret</code>.</p>' +
        '<p>Astuce de test : affiche temporairement <code>secret</code> au début pour vérifier ton programme.</p>',
      vars: vars, liens: ['algos-classiques-nombre-mystere', 'boucles-while-compteur', 'lib-jeux-nombre-mystere', 'listes-historique']
    };
  });

  progRecipe('shifumi', { shifumi: 10, jeu: 1 }, ['shifumi'], function (p, s) {
    var n = clampN(pick(p.countN, p.count), 1, 9, 3);
    var code = D(R`
      // Pierre - feuille - ciseaux contre l'ordinateur, en ${n} manches
      string[] coups = { "pierre", "feuille", "ciseaux" };
      int scoreJoueur = 0;
      int scoreOrdi = 0;

      for (int manche = 1; manche <= ${n}; manche++)
      {
          Console.WriteLine($"--- Manche {manche} ---");
          Console.Write("Pierre, feuille ou ciseaux ? ");
          string joueur = (Console.ReadLine() ?? "").Trim().ToLower();
          while (joueur != "pierre" && joueur != "feuille" && joueur != "ciseaux")
          {
              Console.Write("Tape pierre, feuille ou ciseaux : ");
              joueur = (Console.ReadLine() ?? "").Trim().ToLower();
          }

          string ordi = coups[Random.Shared.Next(0, 3)];
          Console.WriteLine($"L'ordinateur joue : {ordi}");

          if (joueur == ordi)
          {
              Console.WriteLine("Égalité !");
          }
          else if ((joueur == "pierre" && ordi == "ciseaux") ||
                   (joueur == "feuille" && ordi == "pierre") ||
                   (joueur == "ciseaux" && ordi == "feuille"))
          {
              Console.WriteLine("Tu gagnes la manche !");
              scoreJoueur++;
          }
          else
          {
              Console.WriteLine("L'ordinateur gagne la manche.");
              scoreOrdi++;
          }
      }

      Console.WriteLine($"Score final : toi {scoreJoueur} - {scoreOrdi} ordinateur");
      if (scoreJoueur > scoreOrdi)
      {
          Console.WriteLine("Tu as gagné la partie !");
      }
      else if (scoreJoueur < scoreOrdi)
      {
          Console.WriteLine("L'ordinateur a gagné la partie.");
      }
      else
      {
          Console.WriteLine("Match nul !");
      }
    `);
    var C = ['pierre', 'feuille', 'ciseaux'], sj = 0, so = 0, mine = ['pierre', 'feuille', 'ciseaux', 'pierre', 'feuille', 'ciseaux', 'pierre', 'feuille', 'ciseaux'];
    for (var m = 1; m <= n; m++) {
      s.wl('--- Manche ' + m + ' ---'); s.w('Pierre, feuille ou ciseaux ? ');
      if (m === 1) { s.inp1('caillou'); s.w('Tape pierre, feuille ou ciseaux : '); }
      var j = mine[m - 1]; s.inp1(m === 1 ? 'Pierre' : j); var o = C[s.rnd(0, 3)];
      s.wl("L'ordinateur joue : " + o);
      if (j === o) s.wl('Égalité !');
      else if ((j === 'pierre' && o === 'ciseaux') || (j === 'feuille' && o === 'pierre') || (j === 'ciseaux' && o === 'feuille')) { s.wl('Tu gagnes la manche !'); sj++; }
      else { s.wl("L'ordinateur gagne la manche."); so++; }
    }
    s.wl('Score final : toi ' + sj + ' - ' + so + ' ordinateur').wl(sj > so ? 'Tu as gagné la partie !' : sj < so ? "L'ordinateur a gagné la partie." : 'Match nul !');
    return { titre: 'Shifumi (pierre-feuille-ciseaux)', interp: 'Pierre-feuille-ciseaux contre l\'ordinateur en ' + n + ' manches avec score', code: code,
      expl: '<p>Le coup de l\'ordinateur est tiré dans un tableau (<code>coups[Random.Shared.Next(0, 3)]</code>). Les 3 cas gagnants du joueur sont regroupés avec <code>||</code> ; tout le reste (hors égalité) est perdu. Les scores sont des compteurs.</p>',
      liens: ['algos-classiques-score', 'nombres-element-hasard', 'lib-jeux-shifumi', 'algos-classiques-manches'] };
  });

  progRecipe('pendu', { pendu: 10 }, ['pendu'], function (p, s) {
    var mots = ['ORDINATEUR', 'CLAVIER', 'SOURIS', 'ECRAN', 'PROGRAMME'];
    var code = D(R`
      // Jeu du pendu
      string[] mots = { "ORDINATEUR", "CLAVIER", "SOURIS", "ECRAN", "PROGRAMME" };
      string motSecret = mots[Random.Shared.Next(0, mots.Length)];
      List<char> lettresProposees = new List<char>();
      const int ErreursMax = 6;
      int erreurs = 0;
      bool trouve = false;

      while (!trouve && erreurs < ErreursMax)
      {
          // Affiche le mot avec des _ pour les lettres pas encore trouvées
          string affichage = "";
          foreach (char c in motSecret)
          {
              if (lettresProposees.Contains(c))
              {
                  affichage += c + " ";
              }
              else
              {
                  affichage += "_ ";
              }
          }
          Console.WriteLine();
          Console.WriteLine(affichage);
          Console.WriteLine($"Erreurs : {erreurs}/{ErreursMax}");

          Console.Write("Propose une lettre : ");
          string saisie = (Console.ReadLine() ?? "").Trim().ToUpper();
          if (saisie.Length != 1 || !char.IsLetter(saisie[0]))
          {
              Console.WriteLine("Entre UNE seule lettre.");
              continue; // on redemande sans compter d'erreur
          }
          char lettre = saisie[0];
          if (lettresProposees.Contains(lettre))
          {
              Console.WriteLine("Lettre déjà proposée !");
              continue;
          }
          lettresProposees.Add(lettre);

          if (motSecret.Contains(lettre))
          {
              Console.WriteLine("Bien joué !");
          }
          else
          {
              Console.WriteLine("Raté !");
              erreurs++;
          }

          // Le mot est trouvé si TOUTES ses lettres ont été proposées
          trouve = true;
          foreach (char c in motSecret)
          {
              if (!lettresProposees.Contains(c))
              {
                  trouve = false;
              }
          }
      }

      if (trouve)
      {
          Console.WriteLine($"Bravo, le mot était {motSecret} !");
      }
      else
      {
          Console.WriteLine($"Perdu ! Le mot était {motSecret}.");
      }
    `);
    var mot = mots[s.rnd(0, mots.length)], prop = [], err = 0, ok = false;
    var uniq = []; mot.split('').forEach(function (c) { if (uniq.indexOf(c) < 0) uniq.push(c); });
    var plan = ['Z'].concat(uniq.slice(0, 1), ['ab'], uniq.slice(1, 2), uniq.slice(0, 1), ['W'], uniq.slice(2));
    for (var k = 0; k < plan.length && !ok && err < 6; k++) {
      var aff = ''; mot.split('').forEach(function (c) { aff += prop.indexOf(c) >= 0 ? c + ' ' : '_ '; });
      s.wl(); s.wl(aff); s.wl('Erreurs : ' + err + '/6'); s.w('Propose une lettre : ');
      var sai = plan[k]; s.inp1(sai.toLowerCase()); sai = sai.toUpperCase();
      if (sai.length !== 1) { s.wl('Entre UNE seule lettre.'); continue; }
      if (prop.indexOf(sai) >= 0) { s.wl('Lettre déjà proposée !'); continue; }
      prop.push(sai);
      if (mot.indexOf(sai) >= 0) s.wl('Bien joué !'); else { s.wl('Raté !'); err++; }
      ok = mot.split('').every(function (c) { return prop.indexOf(c) >= 0; });
    }
    s.wl(ok ? 'Bravo, le mot était ' + mot + ' !' : 'Perdu ! Le mot était ' + mot + '.');
    return { titre: 'Jeu du pendu', interp: 'Pendu : mot secret au hasard, lettres proposées dans une List<char>, 6 erreurs max', code: code,
      expl: '<p>Le mot caché est reconstruit à chaque tour (<code>foreach</code> sur les lettres du mot : lettre trouvée ou <code>_</code>). La <code>List&lt;char&gt;</code> mémorise les lettres déjà proposées. <code>continue</code> redemande sans compter d\'erreur. On gagne quand toutes les lettres du mot sont dans la liste.</p>',
      liens: ['string-methodes-construire', 'listes-pendu', 'lib-jeux-pendu', 'GetLetterFromUser'] };
  });

  progRecipe('euromillions', { euromillions: 10, doublon: 1, hasard: 1 }, ['euromillions'], function (p, s) {
    var code = D(R`
      // Euromillions simplifié : le joueur choisit 5 numéros (1 à 50), l'ordinateur tire 5 numéros différents
      const int NbNumeros = 5;
      int[] grilleJoueur = new int[NbNumeros];
      int[] tirage = new int[NbNumeros];

      // 1) Saisie de la grille (sans doublon)
      for (int i = 0; i < NbNumeros; i++)
      {
          int numero;
          bool valide = false;
          do
          {
              Console.Write($"Numéro {i + 1} (1 à 50) : ");
              if (int.TryParse(Console.ReadLine(), out numero) && numero >= 1 && numero <= 50)
              {
                  valide = true;
                  for (int j = 0; j < i; j++)
                  {
                      if (grilleJoueur[j] == numero)
                      {
                          valide = false; // déjà choisi
                      }
                  }
              }
              if (!valide)
              {
                  Console.WriteLine("Numéro invalide ou déjà choisi.");
              }
          } while (!valide);
          grilleJoueur[i] = numero;
      }

      // 2) Tirage sans doublon
      int compteur = 0;
      while (compteur < NbNumeros)
      {
          int nombre = Random.Shared.Next(1, 51);
          bool dejaTire = false;
          for (int j = 0; j < compteur; j++)
          {
              if (tirage[j] == nombre)
              {
                  dejaTire = true;
              }
          }
          if (!dejaTire)
          {
              tirage[compteur] = nombre;
              compteur++;
          }
      }
      Array.Sort(tirage);
      Console.WriteLine($"Tirage : {string.Join(" ", tirage)}");

      // 3) Comparaison des deux tableaux
      int bonsNumeros = 0;
      for (int i = 0; i < NbNumeros; i++)
      {
          for (int j = 0; j < NbNumeros; j++)
          {
              if (grilleJoueur[i] == tirage[j])
              {
                  bonsNumeros++;
              }
          }
      }
      Console.WriteLine($"Tu as {bonsNumeros} bon(s) numéro(s) !");
    `);
    var grille = [7, 14, 21, 33, 42];
    grille.forEach(function (x, i) {
      s.w('Numéro ' + (i + 1) + ' (1 à 50) : ');
      if (i === 1) { s.inp1('7'); s.wl('Numéro invalide ou déjà choisi.'); s.w('Numéro ' + (i + 1) + ' (1 à 50) : '); }
      s.inp1(String(x));
    });
    var t = []; while (t.length < 5) { var x = s.rnd(1, 51); if (t.indexOf(x) < 0) t.push(x); }
    t.sort(function (a, b) { return a - b; }); s.wl('Tirage : ' + t.join(' '));
    s.wl('Tu as ' + grille.filter(function (g) { return t.indexOf(g) >= 0; }).length + ' bon(s) numéro(s) !');
    return { titre: 'Euromillions (simplifié)', interp: 'Euromillions : grille du joueur sans doublon, tirage aléatoire sans doublon, nombre de bons numéros', code: code,
      expl: '<p>Trois étapes : saisie validée (nombre, bornes, pas de doublon), tirage sans doublon (on retire si le nombre est déjà sorti), puis comparaison des deux tableaux avec deux boucles imbriquées.</p>',
      liens: ['boucles-avance-euromillions', 'nombres-sans-doublon', 'lib-jeux-euromillions', 'fonctions-decouper'] };
  });

  progRecipe('calculatrice', { calculatrice: 9, calcul: 2 }, ['calculatrice'], function (p, s) {
    var code = D(R`
      // Calculatrice : deux nombres et une opération
      double nombre1;
      Console.Write("Premier nombre : ");
      while (!double.TryParse(Console.ReadLine(), out nombre1))
      {
          Console.Write("${csq(ERR_DBL)}");
      }

      Console.Write("Opération (+ - * /) : ");
      string operation = (Console.ReadLine() ?? "").Trim();

      double nombre2;
      Console.Write("Deuxième nombre : ");
      while (!double.TryParse(Console.ReadLine(), out nombre2))
      {
          Console.Write("${csq(ERR_DBL)}");
      }

      switch (operation)
      {
          case "+":
              Console.WriteLine($"{nombre1} + {nombre2} = {nombre1 + nombre2}");
              break;
          case "-":
              Console.WriteLine($"{nombre1} - {nombre2} = {nombre1 - nombre2}");
              break;
          case "*":
              Console.WriteLine($"{nombre1} * {nombre2} = {nombre1 * nombre2}");
              break;
          case "/":
              if (nombre2 == 0)
              {
                  Console.WriteLine("Erreur : division par zéro !");
              }
              else
              {
                  Console.WriteLine($"{nombre1} / {nombre2} = {nombre1 / nombre2}");
              }
              break;
          default:
              Console.WriteLine("Opération inconnue.");
              break;
      }
    `);
    s.w('Premier nombre : '); s.inp1('12,5'); s.w('Opération (+ - * /) : '); s.inp1('*'); s.w('Deuxième nombre : '); s.inp1('4');
    s.wl('12,5 * 4 = 50');
    return { titre: 'Calculatrice', interp: 'Calculatrice : deux nombres (double) + opérateur avec switch, division par zéro gérée', code: code,
      expl: '<p>Les nombres sont lus avec <code>double.TryParse</code> (virgule en fr-CH), l\'opération est un texte testé par un <code>switch</code>. On vérifie la division par zéro avant de diviser.</p>',
      vars: [{ titre: 'Avec la fonction Calculer (bibliothèque)', code: prog('double resultat = Calculer(12.5, 4, \'*\');\nConsole.WriteLine($"Résultat : {resultat}");', ['Calculer']) }],
      liens: ['switch-string', 'conversions-double-tryparse', 'lib-calculer'] };
  }, { 'switch': 5 });

  progRecipe('ticket-caisse', { ticket: 9, prix: 2, tva: 1, total: 1 }, ['ticket'], function (p, s) {
    var code = D(R`
      // Ticket de caisse : articles, prix, quantités, total et TVA
      string[] articles = { "Pain", "Lait", "Chocolat" };
      double[] prix = { 2.20, 1.60, 1.95 };
      const double TauxTva = 2.6; // TVA réduite sur l'alimentation (%)
      double total = 0;
      int[] quantites = new int[articles.Length];

      for (int i = 0; i < articles.Length; i++)
      {
          Console.Write($"Quantité de {articles[i]} ({prix[i]:F2} CHF) : ");
          while (!int.TryParse(Console.ReadLine(), out quantites[i]) || quantites[i] < 0)
          {
              Console.Write("Entre un entier positif : ");
          }
      }

      Console.WriteLine();
      Console.WriteLine("========== TICKET ==========");
      for (int i = 0; i < articles.Length; i++)
      {
          if (quantites[i] > 0)
          {
              double sousTotal = prix[i] * quantites[i];
              total += sousTotal;
              Console.WriteLine($"{articles[i],-10} {quantites[i],3} x {prix[i],5:F2} = {sousTotal,7:F2}");
          }
      }
      double montantTva = total * TauxTva / (100 + TauxTva); // TVA comprise dans le prix
      Console.WriteLine("============================");
      Console.WriteLine($"TOTAL : {total:F2} CHF (dont TVA {montantTva:F2} CHF)");
    `);
    var A = [['Pain', 2.2], ['Lait', 1.6], ['Chocolat', 1.95]], Q = [2, 0, 3], tot = 0;
    var pad = function (t, n) { t = String(t); return n < 0 ? (t + '          ').slice(0, Math.max(-n, t.length)) : ('          ' + t).slice(-Math.max(n, t.length)); };
    A.forEach(function (a, i) { s.w('Quantité de ' + a[0] + ' (' + ff(a[1], 'F2') + ' CHF) : '); s.inp1(String(Q[i])); });
    s.wl(); s.wl('========== TICKET ==========');
    A.forEach(function (a, i) { if (Q[i] > 0) { var st = a[1] * Q[i]; tot += st; s.wl(pad(a[0], -10) + ' ' + pad(Q[i], 3) + ' x ' + pad(ff(a[1], 'F2'), 5) + ' = ' + pad(ff(st, 'F2'), 7)); } });
    s.wl('============================').wl('TOTAL : ' + ff(tot, 'F2') + ' CHF (dont TVA ' + ff(tot * 2.6 / 102.6, 'F2') + ' CHF)');
    return { titre: 'Ticket de caisse', interp: 'Ticket de caisse : quantités saisies, sous-totaux alignés, total et TVA comprise', code: code,
      expl: '<p>Tableaux parallèles (<code>articles[i]</code>, <code>prix[i]</code>, <code>quantites[i]</code>), un accumulateur <code>total</code>, et des colonnes alignées avec <code>{x,-10}</code> / <code>{x,7:F2}</code>. Avec une TVA <em>comprise</em>, son montant vaut total × taux / (100 + taux).</p>',
      liens: ['console-ticket-migros', 'tableaux-paralleles', 'lib-jeux-caisse', 'lib-afficher-ticket'] };
  }, { liste: 7 });

  progRecipe('quiz', { quiz: 10, question: 3, score: 2 }, ['quiz question'], function (p, s) {
    var code = D(R`
      // Quiz : questions et réponses dans deux tableaux parallèles
      string[] questions = { "Capitale de la Suisse ?", "Combien font 7 x 8 ?", "Mot-clé pour une boucle « tant que » ?" };
      string[] reponses = { "berne", "56", "while" };
      int score = 0;

      for (int i = 0; i < questions.Length; i++)
      {
          Console.Write($"Question {i + 1} : {questions[i]} ");
          string reponse = (Console.ReadLine() ?? "").Trim().ToLower();
          if (reponse == reponses[i])
          {
              Console.WriteLine("Bonne réponse !");
              score++;
          }
          else
          {
              Console.WriteLine($"Faux, la réponse était : {reponses[i]}");
          }
      }

      double note = (double)score / questions.Length * 5 + 1; // note de 1 à 6
      Console.WriteLine($"Score : {score}/{questions.Length}, note : {note:F1}");
    `);
    var Qs = ['Capitale de la Suisse ?', 'Combien font 7 x 8 ?', 'Mot-clé pour une boucle « tant que » ?'], R1 = ['berne', '56', 'while'], I = ['Berne', '54', 'while'], sc = 0;
    Qs.forEach(function (q, i) { s.w('Question ' + (i + 1) + ' : ' + q + ' '); s.inp1(I[i]); if (I[i].toLowerCase() === R1[i]) { s.wl('Bonne réponse !'); sc++; } else s.wl('Faux, la réponse était : ' + R1[i]); });
    s.wl('Score : ' + sc + '/3, note : ' + ff(sc / 3 * 5 + 1, 'F1'));
    return { titre: 'Quiz avec score', interp: 'Quiz de 3 questions avec score et note', code: code,
      expl: '<p>Les questions et les réponses sont dans deux tableaux de même taille : la question <code>i</code> va avec la réponse <code>i</code>. La réponse est comparée en minuscules. La note utilise <code>(double)</code> pour éviter la division entière.</p>',
      liens: ['tableaux-paralleles', 'conditions-string', 'lib-jeux-quiz'] };
  });

  progRecipe('duel-des', { de: 5, joueur: 3, combat: 1, score: 1, jeu: 1 }, ['de', 'joueur score'], function (p, s) {
    var n = clampN(pick(p.countN, p.count), 1, 9, 3);
    var code = D(R`
      // Duel de dés : le joueur contre l'ordinateur, ${n} manches
      int scoreJoueur = 0;
      int scoreOrdi = 0;

      for (int manche = 1; manche <= ${n}; manche++)
      {
          Console.WriteLine($"Manche {manche} : appuie sur Entrée pour lancer ton dé...");
          Console.ReadLine();
          int deJoueur = Random.Shared.Next(1, 7);
          int deOrdi = Random.Shared.Next(1, 7);
          Console.WriteLine($"Toi : {deJoueur}  -  Ordinateur : {deOrdi}");

          if (deJoueur > deOrdi)
          {
              scoreJoueur++;
          }
          else if (deOrdi > deJoueur)
          {
              scoreOrdi++;
          }
      }

      Console.WriteLine($"Score final : {scoreJoueur} - {scoreOrdi}");
    `);
    var a = 0, b = 0;
    for (var m = 1; m <= n; m++) { s.wl('Manche ' + m + ' : appuie sur Entrée pour lancer ton dé...'); s.inp1(''); var dj = s.rnd(1, 7), dor = s.rnd(1, 7); s.wl('Toi : ' + dj + '  -  Ordinateur : ' + dor); if (dj > dor) a++; else if (dor > dj) b++; }
    s.wl('Score final : ' + a + ' - ' + b);
    return { titre: 'Duel de dés', interp: 'Duel de dés joueur contre ordinateur en ' + n + ' manches', code: code,
      expl: '<p>Chaque manche : deux lancers <code>Random.Shared.Next(1, 7)</code>, on compare et on incrémente le score du gagnant.</p>', liens: ['nombres-de-pile-face', 'lib-jeux-des', 'algos-classiques-tour-par-tour'] };
  });

  progRecipe('combat', { combat: 9, vies: 2, hasard: 1 }, ['combat'], function (p, s) {
    var code = D(R`
      // Combat au tour par tour : le joueur contre un monstre
      int pvJoueur = 30;
      int pvMonstre = 30;

      while (pvJoueur > 0 && pvMonstre > 0)
      {
          Console.WriteLine($"Toi : {pvJoueur} PV  |  Monstre : {pvMonstre} PV");
          Console.Write("1. Attaquer  2. Se soigner : ");
          string choix = Console.ReadLine() ?? "";

          if (choix == "2")
          {
              int soin = Random.Shared.Next(5, 11);
              pvJoueur += soin;
              Console.WriteLine($"Tu récupères {soin} PV.");
          }
          else
          {
              int degats = Random.Shared.Next(4, 11);
              pvMonstre -= degats;
              Console.WriteLine($"Tu infliges {degats} dégâts !");
          }

          if (pvMonstre > 0)
          {
              int attaque = Random.Shared.Next(3, 9);
              pvJoueur -= attaque;
              Console.WriteLine($"Le monstre t'inflige {attaque} dégâts.");
          }
      }

      if (pvJoueur > 0)
      {
          Console.WriteLine("Victoire !");
      }
      else
      {
          Console.WriteLine("Tu as perdu...");
      }
    `);
    var pj = 30, pm = 30, k = 0;
    while (pj > 0 && pm > 0 && k < 30) {
      k++; s.wl('Toi : ' + pj + ' PV  |  Monstre : ' + pm + ' PV'); s.w('1. Attaquer  2. Se soigner : ');
      var c = pj < 12 ? '2' : '1'; s.inp1(c);
      if (c === '2') { var so = s.rnd(5, 11); pj += so; s.wl('Tu récupères ' + so + ' PV.'); } else { var d = s.rnd(4, 11); pm -= d; s.wl('Tu infliges ' + d + ' dégâts !'); }
      if (pm > 0) { var at = s.rnd(3, 9); pj -= at; s.wl("Le monstre t'inflige " + at + ' dégâts.'); }
    }
    s.wl(pj > 0 ? 'Victoire !' : 'Tu as perdu...');
    return { titre: 'Combat au tour par tour', interp: 'Combat avec points de vie : attaquer ou se soigner, dégâts aléatoires', code: code,
      expl: '<p>La boucle de jeu continue <strong>tant que</strong> les deux combattants ont des PV (<code>&amp;&amp;</code>). Chaque tour : action du joueur, puis riposte du monstre s\'il est encore en vie.</p>', liens: ['algos-classiques-tour-par-tour', 'lib-jeux-combat', 'nombres-pourcentage'] };
  });

  progRecipe('date-heure', { date: 9 }, ['date'], function (p, s) {
    var code = D(R`
      DateTime maintenant = DateTime.Now;
      Console.WriteLine($"Date : {maintenant:dd.MM.yyyy}");
      Console.WriteLine($"Heure : {maintenant:HH:mm}");

      if (maintenant.Hour < 12)
      {
          Console.WriteLine("Bonjour !");
      }
      else
      {
          Console.WriteLine("Bon après-midi !");
      }
    `);
    s.ok = false;
    return { titre: 'Date et heure actuelles', interp: 'Afficher la date et l\'heure (DateTime.Now)', code: code,
      expl: '<p><code>DateTime.Now</code> donne la date et l\'heure du PC. Les formats <code>dd.MM.yyyy</code> et <code>HH:mm</code> choisissent l\'affichage ; <code>.Hour</code> donne l\'heure (0 à 23).</p>', liens: ['strings-formats'] };
  });


  /* ---------------------------------------------------------
     5.14 Recettes supplémentaires (déclenchées par une expression : champ rx)
     --------------------------------------------------------- */
  function rxRecipe(o) {
    add({ id: o.id, fam: o.fam, rx: o.rx, rxw: o.rxw || 8, kw: o.kw || {}, must: o.must, no: o.no, bonus: o.bonus, gen: function (p) {
      var s = new Sim(), r = o.make(p, s);
      if (r.noSortie) s.ok = false;
      return { titre: r.titre, interp: r.interp, code: r.code, sim: s, expl: r.expl, variantes: r.vars || [], liens: lk(r.liens || []) };
    } });
  }
  var READ_CHAR = 'string saisie = (Console.ReadLine() ?? "").Trim();\nwhile (saisie.Length != 1)\n{\n    Console.Write("Un seul caractère, recommence : ");\n    saisie = (Console.ReadLine() ?? "").Trim();\n}';
  function motCite(p, def) {
    if (p.messages.length) return p.messages[p.messages.length - 1];
    return def;
  }

  // ---- Texte et char
  rxRecipe({
    id: 'lettre-dans-mot', fam: 'Texte', rx: /\b(?:lettre|caractere)s?\b.*\b(?:dans|du|est dans|contient)\b.*\bmot\b|\bmot\b.*\bcontient\b.*\blettre|\blettre\b.*\bdans (?:le|un) mot|\blettre que (?:je|il|on) tape\b/, kw: { lettre: 2, mot: 2, chercher: 3 },
    make: function (p, s) {
      var mot = motCite(p, 'ordinateur').toLowerCase();
      var code = '// Demande une lettre et vérifie si elle est dans le mot\nstring mot = "' + csq(mot) + '";\nConsole.Write("Entre une lettre : ");\n' + READ_CHAR + '\nchar lettre = char.ToLower(saisie[0]);\n\n' +
        'if (mot.Contains(lettre))\n{\n    Console.WriteLine($"Oui, la lettre {lettre} est dans le mot (position {mot.IndexOf(lettre)}).");\n}\nelse\n{\n    Console.WriteLine($"Non, la lettre {lettre} n\'est pas dans le mot.");\n}';
      var L = mot.charAt(2);
      s.w('Entre une lettre : '); s.inp1('ab'); s.w('Un seul caractère, recommence : '); s.inp1(L.toUpperCase());
      s.wl('Oui, la lettre ' + L + ' est dans le mot (position ' + mot.indexOf(L) + ').');
      return { titre: 'Une lettre est-elle dans le mot ?', interp: 'Demander une lettre (char) et vérifier si elle est dans « ' + mot + ' » (Contains)', code: code,
        expl: '<p>On lit <strong>un seul</strong> caractère (<code>saisie[0]</code> après avoir vérifié la longueur), puis <code>mot.Contains(lettre)</code> répond true/false et <code>IndexOf</code> donne la position (-1 si absente). <code>char.ToLower</code> évite le problème des majuscules.</p>',
        liens: ['string-methodes-contains', 'string-methodes-string-vers-char', 'listes-pendu'] };
    }
  });
  rxRecipe({
    id: 'char-type', fam: 'Texte', rx: /\b(?:caractere|lettre|char|touche)\b.*\b(?:chiffre|majuscule|minuscule|voyelle|consonne|symbole|ponctuation|lettre ou)\b|\b(?:une lettre ou un chiffre|lettre ou chiffre)\b|\bc est (?:une lettre|un chiffre)|\best (?:un|une) (?:chiffre|voyelle)\b/,
    kw: { caractere: 2, lettre: 2 }, no: { compter: 5, tableau: 5, liste: 5, phrase: 4, switch: 6, remplacer: 6, texte: 3 },
    make: function (p, s) {
      var code = '// Quel genre de caractère ? (méthodes de char)\nConsole.Write("Entre un caractère : ");\n' + READ_CHAR + '\nchar c = saisie[0];\n\n' +
        'if (char.IsDigit(c))\n{\n    Console.WriteLine("C\'est un chiffre.");\n}\nelse if (char.IsLetter(c))\n{\n    // voyelle ou consonne ?\n    if ("aeiouy".Contains(char.ToLower(c)))\n    {\n        Console.WriteLine("C\'est une voyelle.");\n    }\n    else\n    {\n        Console.WriteLine("C\'est une consonne.");\n    }\n' +
        '    Console.WriteLine(char.IsUpper(c) ? "Elle est en majuscule." : "Elle est en minuscule.");\n}\nelse\n{\n    Console.WriteLine("C\'est un symbole ou un espace.");\n}';
      s.w('Entre un caractère : '); s.inp1('E'); s.wl("C'est une voyelle.").wl('Elle est en majuscule.');
      return { titre: 'Tester un caractère (chiffre, lettre, voyelle, majuscule)', interp: 'Lire un caractère et dire si c\'est un chiffre, une lettre (voyelle/consonne, majuscule/minuscule) ou un symbole', code: code,
        expl: '<p>Les méthodes de <code>char</code> : <code>char.IsDigit</code> (chiffre), <code>char.IsLetter</code> (lettre), <code>char.IsUpper</code> / <code>IsLower</code>. Pour les voyelles, on cherche la lettre (en minuscule) dans <code>"aeiouy"</code>.</p>',
        liens: ['string-methodes-char-methodes', 'string-methodes-char'] };
    }
  });
  rxRecipe({
    id: 'debut-fin-texte', fam: 'Texte', rx: /\b(?:commence|commencent|finit|finissent|termine|terminent|debute)\b|\bstartswith|\bendswith/, kw: { mot: 2, phrase: 2, texte: 2 }, no: { boucle: 3, tableau: 4, programme: 2, menu: 6, partie: 4 },
    bonus: function (p) { return p.has('mot', 'phrase', 'texte', 'majuscule') ? 2 : -6; },
    make: function (p, s) {
      var deb = (p.messages[0] || 'a').toLowerCase();
      var code = '// Début et fin d\'un texte\nConsole.Write("Écris une phrase : ");\nstring phrase = (Console.ReadLine() ?? "").Trim();\n\n' +
        'if (phrase.Length > 0 && char.IsUpper(phrase[0]))\n{\n    Console.WriteLine("Elle commence par une majuscule.");\n}\n' +
        'if (phrase.ToLower().StartsWith("' + csq(deb) + '"))\n{\n    Console.WriteLine("Elle commence par \\"' + csq(deb) + '\\".");\n}\n' +
        'if (phrase.EndsWith("."))\n{\n    Console.WriteLine("Elle finit par un point.");\n}\nelse\n{\n    Console.WriteLine("Il manque le point final !");\n}';
      var ex = 'Avec du soleil.'; s.w('Écris une phrase : '); s.inp1(ex); s.wl('Elle commence par une majuscule.');
      if (ex.toLowerCase().indexOf(deb) === 0) s.wl('Elle commence par "' + deb + '".');
      s.wl('Elle finit par un point.');
      return { titre: 'Début et fin d\'un texte (StartsWith, EndsWith)', interp: 'Tester le début et la fin d\'un texte : majuscule au début, StartsWith, EndsWith', code: code,
        expl: '<p><code>StartsWith</code> / <code>EndsWith</code> testent le début / la fin. Pour la première lettre : <code>phrase[0]</code> (vérifie d\'abord que la phrase n\'est pas vide) et <code>char.IsUpper</code>.</p>', liens: ['string-methodes-contains', 'string-methodes-char-methodes'] };
    }
  });
  rxRecipe({
    id: 'tochararray', fam: 'Texte', rx: /\b(?:transformer|convertir|mettre|decouper|changer|passer)\b.*\b(?:mot|texte|string|phrase|chaine)\b.*\btableau\b|\b(?:mot|texte|string) en tableau\b|\btochararray|\btableau de (?:char|lettres|caracteres) (?:a partir|depuis) (?:d un|du) (?:mot|texte)/, rxw: 12,
    no: { split: 5 }, bonus: function (p) { return /\bmots d une phrase|\bphrase en mots\b/.test(p.s0) ? -12 : 0; },
    make: function (p, s) {
      var code = 'string mot = "Bonjour";\nchar[] lettres = mot.ToCharArray(); // un char par case\n\nfor (int i = 0; i < lettres.Length; i++)\n{\n    Console.WriteLine($"lettres[{i}] = {lettres[i]}");\n}\n\n// Et dans l\'autre sens : tableau de char → string\nstring texte = new string(lettres);\nConsole.WriteLine(texte);';
      'Bonjour'.split('').forEach(function (c, i) { s.wl('lettres[' + i + '] = ' + c); }); s.wl('Bonjour');
      return { titre: 'Mot → tableau de char (ToCharArray)', interp: 'Transformer un string en tableau de char avec ToCharArray (et retour avec new string)', code: code,
        expl: '<p><code>ToCharArray()</code> découpe le texte en un <code>char[]</code> (modifiable, contrairement au string). <code>new string(tableau)</code> refait un texte.</p>', liens: ['string-methodes-chararray'] };
    }
  });
  rxRecipe({
    id: 'join', fam: 'Texte', rx: /\b(?:assembler|joindre|coller|concatener|reunir|mettre ensemble)\b.*\b(?:avec des virgules|separes? par|avec un separateur|avec des tirets)|\bstring\.?join\b/, rxw: 10, no: { tableau: 1 },
    make: function (p, s) {
      var code = 'string[] mots = { "pommes", "poires", "kiwis" };\nstring texte = string.Join(", ", mots); // assemble avec ", " entre chaque mot\nConsole.WriteLine(texte);';
      s.wl('pommes, poires, kiwis');
      return { titre: 'Assembler avec un séparateur (string.Join)', interp: 'Assembler des mots avec des virgules (string.Join)', code: code,
        expl: '<p><code>string.Join(séparateur, tableau)</code> colle tous les éléments en mettant le séparateur <strong>entre</strong> eux (pas à la fin). Marche aussi avec une List.</p>', liens: ['string-methodes-join'] };
    }
  });
  rxRecipe({
    id: 'trim', fam: 'Texte', rx: /\b(?:enlever|supprimer|retirer|effacer|nettoyer)\b.*\bespaces?\b|\btrim\b/, rxw: 10,
    make: function (p, s) {
      var code = 'string saisie = "   Bonjour   ";\nConsole.WriteLine($"[{saisie.Trim()}]");      // espaces au début ET à la fin\nConsole.WriteLine($"[{saisie.TrimStart()}]"); // seulement au début\nConsole.WriteLine($"[{saisie.TrimEnd()}]");   // seulement à la fin\nConsole.WriteLine($"[{saisie.Replace(" ", "")}]"); // TOUS les espaces';
      s.wl('[Bonjour]').wl('[Bonjour   ]').wl('[   Bonjour]').wl('[Bonjour]');
      return { titre: 'Enlever les espaces (Trim)', interp: 'Enlever les espaces au début et à la fin d\'un texte (Trim)', code: code,
        expl: '<p><code>Trim()</code> enlève les espaces autour (pas au milieu). Pour tous les espaces : <code>Replace(" ", "")</code>. Très utile sur une saisie : <code>(Console.ReadLine() ?? "").Trim()</code>.</p>', liens: ['string-methodes-trim'] };
    }
  });
  rxRecipe({
    id: 'texte-vide', fam: 'Texte', rx: /\b(?:texte|saisie|string|chaine|reponse|mot)\b.*\b(?:est |soit )?vide\b|\bisnullorempty|\bisnullorwhitespace|\brien (?:ecrit|tape)\b/, rxw: 9, no: { liste: 5, tableau: 5, indefini: 6 },
    make: function (p, s) {
      var code = 'Console.Write("Écris quelque chose : ");\nstring texte = Console.ReadLine() ?? "";\n\n// IsNullOrWhiteSpace : vide, null ou seulement des espaces\nif (string.IsNullOrWhiteSpace(texte))\n{\n    Console.WriteLine("Le texte est vide !");\n}\nelse\n{\n    Console.WriteLine($"Tu as écrit : {texte}");\n}';
      s.w('Écris quelque chose : '); s.inp1('   '); s.wl('Le texte est vide !');
      return { titre: 'Tester si un texte est vide', interp: 'Vérifier si un texte est vide (string.IsNullOrWhiteSpace)', code: code,
        expl: '<p><code>string.IsNullOrWhiteSpace(texte)</code> est vrai si le texte est <code>null</code>, vide <code>""</code> ou ne contient que des espaces. <code>IsNullOrEmpty</code> ne considère pas les espaces comme vides.</p>', liens: ['string-methodes-isnullorempty', 'strings-vide'] };
    }
  });
  rxRecipe({
    id: 'position-lettre', fam: 'Texte', rx: /\b(?:position|index|indice|place)\b.*\b(?:lettre|caractere|mot)\b|\bindexof\b|\bou se trouve (?:la|le|une|un) (?:lettre|mot)/, rxw: 9, no: { tableau: 4, liste: 4, max: 4, min: 4 },
    make: function (p, s) {
      var code = 'string mot = "programmation";\nchar lettre = \'m\';\n\nint premiere = mot.IndexOf(lettre);     // première position (ou -1)\nint derniere = mot.LastIndexOf(lettre); // dernière position\nConsole.WriteLine($"Première position de {lettre} : {premiere}");\nConsole.WriteLine($"Dernière position : {derniere}");\nConsole.WriteLine($"Position de \\"gram\\" : {mot.IndexOf("gram")}");';
      s.wl('Première position de m : 6').wl('Dernière position : 7').wl('Position de "gram" : 3');
      return { titre: 'Position d\'une lettre (IndexOf)', interp: 'Trouver la position d\'une lettre ou d\'un mot dans un texte (IndexOf, LastIndexOf)', code: code,
        expl: '<p><code>IndexOf</code> renvoie la position de la <strong>première</strong> occurrence (en comptant depuis 0), ou <strong>-1</strong> si elle n\'existe pas. <code>LastIndexOf</code> cherche depuis la fin.</p>', liens: ['string-methodes-indexof'] };
    }
  });
  rxRecipe({
    id: 'insert-texte', fam: 'Texte', rx: /\b(?:inserer|insere|ajouter|rajouter)\b.*\b(?:dans|au milieu d) (?:une|la|un|le) (?:phrase|texte|mot|string)\b|\binsert\b/, rxw: 9, no: { liste: 6, tableau: 6 },
    make: function (p, s) {
      var code = 'string phrase = "J\'aime le chocolat";\nstring avecMot = phrase.Insert(10, "très bon "); // insère à la position 10\nConsole.WriteLine(avecMot);\nstring sansMot = avecMot.Remove(10, 9);           // enlève 9 caractères depuis la position 10\nConsole.WriteLine(sansMot);';
      s.wl("J'aime le très bon chocolat").wl("J'aime le chocolat");
      return { titre: 'Insérer / supprimer dans un texte (Insert, Remove)', interp: 'Insérer un mot dans une phrase avec Insert (et enlever avec Remove)', code: code,
        expl: '<p><code>Insert(position, texte)</code> et <code>Remove(position, longueur)</code> renvoient un <strong>nouveau</strong> texte (les string sont immuables).</p>', liens: ['string-methodes-insert-remove', 'string-methodes-immuable'] };
    }
  });
  rxRecipe({
    id: 'padleft', fam: 'Texte', rx: /\bzeros? (?:devant|a gauche)|\bpadleft|\bpadright|\bcompleter (?:un nombre|avec des)/, rxw: 10,
    make: function (p, s) {
      var code = 'int numero = 7;\nConsole.WriteLine(numero.ToString().PadLeft(3, \'0\')); // 007\nConsole.WriteLine($"{numero:D3}");                    // 007 aussi (format D3)\nConsole.WriteLine("Nom".PadRight(10) + "|");          // complète à droite avec des espaces';
      s.wl('007').wl('007').wl('Nom       |');
      return { titre: 'Compléter avec des zéros (PadLeft)', interp: 'Compléter un nombre avec des zéros devant (PadLeft, format D3)', code: code,
        expl: '<p><code>PadLeft(largeur, caractère)</code> ajoute des caractères à gauche jusqu\'à la largeur voulue ; <code>PadRight</code> à droite. Pour un nombre : le format <code>D3</code>.</p>', liens: ['string-methodes-pad'] };
    }
  });
  rxRecipe({
    id: 'initiales', fam: 'Texte', rx: /\binitiales?\b/, rxw: 10,
    make: function (p, s) {
      var code = 'Console.Write("Prénom : ");\nstring prenom = (Console.ReadLine() ?? "").Trim();\nConsole.Write("Nom : ");\nstring nom = (Console.ReadLine() ?? "").Trim();\n\nif (prenom.Length > 0 && nom.Length > 0)\n{\n    // [0] = première lettre (un char)\n    Console.WriteLine($"Initiales : {char.ToUpper(prenom[0])}.{char.ToUpper(nom[0])}.");\n}';
      s.w('Prénom : '); s.inp1('arthur'); s.w('Nom : '); s.inp1('dupont'); s.wl('Initiales : A.D.');
      return { titre: 'Initiales', interp: 'Afficher les initiales d\'un prénom et d\'un nom', code: code, expl: '<p><code>texte[0]</code> est la première lettre. On vérifie que le texte n\'est pas vide avant, sinon <code>[0]</code> plante.</p>', liens: ['string-methodes-index'] };
    }
  });
  rxRecipe({
    id: 'premiere-derniere', fam: 'Texte', rx: /\b(?:premiere et (?:la )?derniere|derniere) lettre|\bdernier caractere/, rxw: 10,
    make: function (p, s) {
      var code = 'Console.Write("Entre un mot : ");\nstring mot = (Console.ReadLine() ?? "").Trim();\n\nif (mot.Length > 0)\n{\n    Console.WriteLine($"Première lettre : {mot[0]}");\n    Console.WriteLine($"Dernière lettre : {mot[mot.Length - 1]}"); // le dernier index est Length - 1\n}';
      s.w('Entre un mot : '); s.inp1('Bonjour'); s.wl('Première lettre : B').wl('Dernière lettre : r');
      return { titre: 'Première et dernière lettre', interp: 'Afficher la première et la dernière lettre d\'un mot', code: code, expl: '<p>La première lettre est à l\'index 0, la dernière à <code>Length - 1</code> (et pas <code>Length</code>, qui dépasse !).</p>', liens: ['string-methodes-index', 'string-methodes-length'] };
    }
  });
  rxRecipe({
    id: 'compter-categories', fam: 'Texte', rx: /\b(?:compter|combien|nombre)\b.*\b(?:majuscules?|minuscules?|chiffres|espaces|signes de ponctuation)\b.*\b(?:phrase|texte|mot|string|chaine)\b|\b(?:compter|combien de) (?:les )?(?:majuscules|chiffres) (?:dans|d)/, rxw: 11,
    no: { tableau: 4 }, bonus: function (p) { return /\bsomme des chiffres|\bnombre de chiffres d un nombre|\bchiffres d un nombre/.test(p.s0) ? -15 : 0; },
    make: function (p, s) {
      var ex = 'Le C# en 2025, C\'est Top !';
      var code = 'Console.Write("Écris un texte : ");\nstring texte = Console.ReadLine() ?? "";\n\nint nbMajuscules = 0;\nint nbChiffres = 0;\nint nbEspaces = 0;\nint compteur = 0; // nombre total de caractères parcourus\nforeach (char c in texte)\n{\n    if (char.IsUpper(c))\n    {\n        nbMajuscules++;\n    }\n    else if (char.IsDigit(c))\n    {\n        nbChiffres++;\n    }\n    else if (c == \' \')\n    {\n        nbEspaces++;\n    }\n    compteur++;\n}\nConsole.WriteLine($"{compteur} caractères : {nbMajuscules} majuscule(s), {nbChiffres} chiffre(s), {nbEspaces} espace(s)");';
      var up = 0, dg = 0, sp2 = 0; ex.split('').forEach(function (c) { if (/[A-ZÀ-Ý]/.test(c)) up++; else if (/\d/.test(c)) dg++; else if (c === ' ') sp2++; });
      s.w('Écris un texte : '); s.inp1(ex); s.wl(ex.length + ' caractères : ' + up + ' majuscule(s), ' + dg + ' chiffre(s), ' + sp2 + ' espace(s)');
      return { titre: 'Compter majuscules, chiffres, espaces', interp: 'Compter les majuscules, les chiffres et les espaces d\'un texte (char.IsUpper, char.IsDigit)', code: code,
        expl: '<p>On parcourt chaque caractère avec <code>foreach</code> et on teste sa catégorie avec <code>char.IsUpper</code>, <code>char.IsDigit</code>… : un compteur par catégorie.</p>', liens: ['string-methodes-char-methodes', 'algos-classiques-compteur'] };
    }
  });
  rxRecipe({
    id: 'majuscule-mots', fam: 'Texte', rx: /\bchaque mot\b.*\bmajuscule|\bmajuscule\b.*\bchaque mot\b|\bmajuscule a chaque mot/, rxw: 12,
    make: function (p, s) {
      var code = 'Console.Write("Écris une phrase : ");\nstring phrase = (Console.ReadLine() ?? "").Trim();\n\nstring[] mots = phrase.Split(\' \', StringSplitOptions.RemoveEmptyEntries);\nfor (int i = 0; i < mots.Length; i++)\n{\n    // 1re lettre en majuscule + le reste en minuscules\n    mots[i] = char.ToUpper(mots[i][0]) + mots[i].Substring(1).ToLower();\n}\nConsole.WriteLine(string.Join(" ", mots));';
      s.w('Écris une phrase : '); s.inp1('le petit CHAT dort'); s.wl('Le Petit Chat Dort');
      return { titre: 'Majuscule au début de chaque mot', interp: 'Mettre une majuscule au début de chaque mot d\'une phrase (Split + ToUpper)', code: code,
        expl: '<p><code>Split</code> donne un tableau de mots ; pour chacun on remplace la 1re lettre par sa majuscule (<code>char.ToUpper</code>) et on recolle avec <code>string.Join</code>. Même logique que <code>ToUpper()</code>, mais mot par mot.</p>', liens: ['string-methodes-split', 'string-methodes-majuscules', 'lib-premiere-lettre-majuscule'] };
    }
  });
  rxRecipe({
    id: 'remplacer-voyelles', fam: 'Texte', rx: /\b(?:remplacer|cacher|masquer)\b.*\bvoyelles?\b/, rxw: 12,
    make: function (p, s) {
      var code = 'Console.Write("Écris un mot : ");\nstring mot = Console.ReadLine() ?? "";\n\nstring voyelles = "aeiouyAEIOUY";\nstring resultat = "";\nforeach (char c in mot)\n{\n    if (voyelles.Contains(c))\n    {\n        resultat += \'*\';\n    }\n    else\n    {\n        resultat += c;\n    }\n}\nConsole.WriteLine(resultat);';
      s.w('Écris un mot : '); s.inp1('Ordinateur'); s.wl('*rd*n*t**r');
      return { titre: 'Remplacer les voyelles par des étoiles', interp: 'Remplacer chaque voyelle d\'un mot par *', code: code, expl: '<p>On construit un nouveau texte lettre par lettre : <code>*</code> si c\'est une voyelle, sinon la lettre elle-même.</p>', liens: ['string-methodes-construire', 'boucles-avance-foreach-string'] };
    }
  });
  rxRecipe({
    id: 'readkey-char', fam: 'Console', rx: /\breadkey\b|\bkeychar\b|\b(?:lire|lis|appuyer sur|tape|taper) (?:une|la) touche\b.*\b(?:afficher|lettre|caractere|quelle)\b|\bquelle touche\b/, rxw: 11,
    make: function (p, s) {
      var code = 'Console.Write("Appuie sur une touche : ");\nConsoleKeyInfo touche = Console.ReadKey(true); // true = la touche ne s\'affiche pas toute seule\nchar caractere = touche.KeyChar;               // le caractère tapé\nConsole.WriteLine();\nConsole.WriteLine($"Tu as appuyé sur \'{caractere}\' (touche {touche.Key})");';
      s.w('Appuie sur une touche : '); s.key('a', true); s.wl(); s.wl("Tu as appuyé sur 'a' (touche X)");
      return { titre: 'Lire une touche (ReadKey, KeyChar)', interp: 'Lire une seule touche avec Console.ReadKey et récupérer le caractère (KeyChar)', code: code, noSortie: true,
        expl: '<p><code>Console.ReadKey()</code> n\'attend pas Entrée : il renvoie un <code>ConsoleKeyInfo</code>. <code>.KeyChar</code> = le caractère (<code>char</code>), <code>.Key</code> = la touche (Enter, Escape, A…).</p>', liens: ['console-readkey'] };
    }
  });

  // ---- Saisies et calculs
  rxRecipe({
    id: 'deux-nombres', fam: 'Saisie', rx: /\b(?:2|deux) nombres?\b.*\b(?:additionn|somme|addition|calcul|operations?|produit|difference|soustrai|multipli|quotient|divis|plus\b)/, rxw: 10, kw: { demander: 2 },
    no: { max: 8, min: 8, comparer: 6, fonction: 8, tableau: 5, pgcd: 8 },
    make: function (p, s) {
      var tout = /\bdifference|\bproduit|\bquotient|\boperations|\btoutes? les|\bmultipli|\bdivis/.test(p.s0);
      var code = readCode('a', 'double', 'Premier nombre : ').code + '\n' + readCode('b', 'double', 'Deuxième nombre : ').code + '\n\n' +
        'Console.WriteLine($"{a} + {b} = {a + b}");' + (tout ? '\nConsole.WriteLine($"{a} - {b} = {a - b}");\nConsole.WriteLine($"{a} * {b} = {a * b}");\nif (b != 0)\n{\n    Console.WriteLine($"{a} / {b} = {a / b}");\n}\nelse\n{\n    Console.WriteLine("Division par zéro impossible !");\n}' : '');
      s.w('Premier nombre : '); s.inp1('7,5'); s.w('Deuxième nombre : '); s.inp1('2'); s.wl('7,5 + 2 = 9,5');
      if (tout) s.wl('7,5 - 2 = 5,5').wl('7,5 * 2 = 15').wl('7,5 / 2 = 3,75');
      return { titre: tout ? 'Les 4 opérations sur deux nombres' : 'Additionner deux nombres', interp: 'Demander deux nombres (double) et afficher ' + (tout ? 'la somme, la différence, le produit et le quotient' : 'leur somme'), code: code,
        expl: '<p>Deux saisies validées avec <code>double.TryParse</code> (on tape 7,5 avec une virgule), puis les calculs directement dans les <code>{ }</code> de l\'interpolation. On vérifie <code>b != 0</code> avant de diviser.</p>', liens: ['conversions-double-tryparse', 'operateurs-arithmetiques'] };
    }
  });
  rxRecipe({
    id: 'for-user', fam: 'Boucles', rx: /\bjusqu a (?:ce nombre|lui|celui ci|ce chiffre|la valeur (?:saisie|entree|donnee))|\bcombien de fois (?:repeter|afficher|il faut|on)|\bnombre de (?:tours|fois) (?:demande|choisi)|\bjusqu au nombre (?:demande|saisi|entre|donne)|\bde 1 (?:a|jusqu a) (?:n|ce nombre)\b|\bnombre (?:demande|saisi|entre) par l utilisateur\b.*\bboucle|\bboucle\b.*\bnombre (?:demande|saisi|entre)/, rxw: 10,
    kw: { demander: 3, boucle: 1, 'for': 1, compter: 1, afficher: 1, rebours: 1 }, no: { tablemulti: 8, tableau: 5, mystere: 6 },
    make: function (p, s) {
      var rev = p.has('rebours'), msg = msgOf(p) || (/\bbonjour\b/.test(p.s0) ? 'Bonjour' : null);
      var rc = readCode('n', 'int', msg ? 'Combien de fois ? ' : 'Entre un nombre : ', 1);
      var body = msg ? 'Console.WriteLine("' + csq(msg) + '");' : 'Console.WriteLine(i);';
      var loop = msg ? 'for (int i = 0; i < n; i++)' : rev ? 'for (int i = n; i >= 1; i--)' : 'for (int i = 1; i <= n; i++)';
      var code = '// Le nombre de tours vient de l\'utilisateur\n' + rc.code + '\n\n' + loop + '\n{\n    ' + body + '\n}';
      simRead(s, msg ? 'Combien de fois ? ' : 'Entre un nombre : ', rc.err, ['0', '4'], 'int', rc.ok);
      for (var i = 0; i < 4; i++) s.wl(msg || String(rev ? 4 - i : i + 1));
      return { titre: msg ? 'Répéter un message N fois (N demandé)' : 'Boucle jusqu\'au nombre de l\'utilisateur', interp: msg ? 'Demander combien de fois, puis afficher « ' + msg + ' » autant de fois' : 'Demander un nombre n puis compter ' + (rev ? 'de n à 1 (à rebours)' : 'de 1 à n'), code: code,
        expl: '<p>La borne de la boucle est une <strong>variable</strong> lue au clavier (avec TryParse). La boucle ne commence qu\'après la saisie.</p>', liens: ['boucles-for-syntaxe', 'boucles-while-tryparse'] };
    }
  });
  rxRecipe({
    id: 'mdp-cache', fam: 'Saisie', rx: /\b(?:cacher|masquer|cache|masque|etoiles?)\b/, rxw: 4, kw: { mdp: 6 }, must: ['mdp'],
    make: function (p, s) {
      var code = '// Saisie masquée : chaque touche affiche une * (ReadKey(true) n\'affiche rien)\nConsole.Write("Mot de passe : ");\nstring motDePasse = "";\nConsoleKeyInfo touche = Console.ReadKey(true);\nwhile (touche.Key != ConsoleKey.Enter)\n{\n    motDePasse += touche.KeyChar;\n    Console.Write("*");\n    touche = Console.ReadKey(true);\n}\nConsole.WriteLine();\nConsole.WriteLine($"Ton mot de passe a {motDePasse.Length} caractères.");';
      return { titre: 'Mot de passe masqué (ReadKey)', interp: 'Saisir un mot de passe en affichant des * (ReadKey en boucle jusqu\'à Entrée)', code: code, noSortie: true,
        expl: '<p><code>Console.ReadKey(true)</code> lit une touche <strong>sans l\'afficher</strong> ; on ajoute son caractère au mot de passe et on affiche une étoile, jusqu\'à la touche Entrée.</p>', liens: ['console-readkey'] };
    }
  });

  // ---- Boucles
  rxRecipe({
    id: 'alphabet', fam: 'Boucles', rx: /\balphabet\b|\blettres de a a z\b|\bde a a z\b|\bde a jusqu a z\b/, rxw: 11,
    make: function (p, s) {
      var minu = /\bminuscules?\b/.test(p.s0), A = minu ? 'a' : 'A', Z = minu ? 'z' : 'Z';
      var code = '// Un char se comporte comme un nombre : on peut faire c++ (de \'A\' à \'Z\' pour les majuscules, de \'a\' à \'z\' pour les minuscules)\nfor (char c = \'' + A + '\'; c <= \'' + Z + '\'; c++)\n{\n    Console.Write($"{c} ");\n}\nConsole.WriteLine();' + (minu ? '\nConsole.WriteLine($"La première en majuscule : {char.ToUpper(\'a\')}");' : '');
      var r = ''; for (var i = 0; i < 26; i++) r += String.fromCharCode((minu ? 97 : 65) + i) + ' '; s.wl(r); if (minu) s.wl('La première en majuscule : A');
      return { titre: 'L\'alphabet de A à Z', interp: 'Boucle for sur des char de \'A\' à \'Z\'', code: code, expl: '<p>Un <code>char</code> a un code numérique : <code>c++</code> passe à la lettre suivante, et <code>c &lt;= \'Z\'</code> se compare comme des nombres.</p>', liens: ['conversions-char-int', 'boucles-for-syntaxe'] };
    }
  });
  rxRecipe({
    id: 'chiffres-nombre', fam: 'Math', rx: /\bsomme des chiffres|\bnombre de chiffres|\bcombien de chiffres|\bchiffres d un nombre|\bchiffre par chiffre/, rxw: 11,
    make: function (p, s) {
      var code = readCode('nombre', 'int', 'Entre un nombre positif : ', 0).code + '\n\nint somme = 0;\nint nbChiffres = 0;\nint reste = nombre;\ndo\n{\n    somme += reste % 10; // % 10 = le dernier chiffre\n    reste = reste / 10;  // / 10 = on enlève le dernier chiffre\n    nbChiffres++;\n} while (reste > 0);\nConsole.WriteLine($"{nombre} a {nbChiffres} chiffre(s), leur somme vaut {somme}");';
      s.w('Entre un nombre positif : '); s.inp1('2025'); s.wl('2025 a 4 chiffre(s), leur somme vaut 9');
      return { titre: 'Chiffres d\'un nombre (somme, nombre de chiffres)', interp: 'Compter les chiffres d\'un nombre et faire leur somme (% 10 et / 10)', code: code,
        expl: '<p><code>nombre % 10</code> donne le dernier chiffre, <code>nombre / 10</code> (division entière) l\'enlève. On recommence tant qu\'il reste quelque chose. Le <code>do…while</code> compte aussi le nombre 0 (1 chiffre).</p>', liens: ['operateurs-modulo', 'operateurs-division-entiere'] };
    }
  });
  rxRecipe({
    id: 'damier', fam: 'Boucles', rx: /\bdamier|\bechiquier/, rxw: 11,
    make: function (p, s) {
      var n = clampN(pick(p.dim1, p.nums[0]), 2, 16, 8);
      var code = '// Damier ' + n + ' x ' + n + ' : une case sur deux\nfor (int ligne = 0; ligne < ' + n + '; ligne++)\n{\n    for (int colonne = 0; colonne < ' + n + '; colonne++)\n    {\n        if ((ligne + colonne) % 2 == 0)\n        {\n            Console.Write("#");\n        }\n        else\n        {\n            Console.Write(" ");\n        }\n    }\n    Console.WriteLine();\n}';
      for (var l = 0; l < n; l++) { var r = ''; for (var c = 0; c < n; c++) r += (l + c) % 2 === 0 ? '#' : ' '; s.wl(r); }
      return { titre: 'Damier ' + n + ' x ' + n, interp: 'Dessiner un damier avec deux boucles imbriquées', code: code, expl: '<p>Une case est « noire » quand <code>ligne + colonne</code> est pair : ça alterne sur chaque ligne et chaque colonne.</p>', liens: ['boucles-avance-imbriquees', 'operateurs-modulo'] };
    }
  });
  rxRecipe({
    id: 'boucle-sauf', fam: 'Boucles', rx: /\bsauf (?:les )?(?:multiples? de \d+|nombres? pairs?|nombres? impairs?|pairs|impairs|\d+)\b/, rxw: 11,
    make: function (p, s) {
      var a = Math.round(pick(p.min, 1)), b = Math.round(pick(p.max, 20));
      var m = /\bsauf (?:les )?multiples? de (\d+)/.exec(p.s0), m2 = /\bsauf (?:le )?(\d+)\b/.exec(p.s0);
      var cond, quoi, f;
      if (m) { var k = +m[1]; cond = 'i % ' + k + ' == 0'; quoi = 'les multiples de ' + k; f = function (x) { return x % k === 0; }; }
      else if (/sauf (?:les )?(?:nombres? )?impairs?/.test(p.s0)) { cond = 'i % 2 != 0'; quoi = 'les impairs'; f = function (x) { return x % 2 !== 0; }; }
      else if (/sauf (?:les )?(?:nombres? )?pairs?/.test(p.s0)) { cond = 'i % 2 == 0'; quoi = 'les pairs'; f = function (x) { return x % 2 === 0; }; }
      else { var v = m2 ? +m2[1] : 5; cond = 'i == ' + v; quoi = 'le ' + v; f = function (x) { return x === v; }; }
      var code = '// De ' + a + ' à ' + b + ' sauf ' + quoi + ' : continue saute le reste du tour\nfor (int i = ' + a + '; i <= ' + b + '; i++)\n{\n    if (' + cond + ')\n    {\n        continue;\n    }\n    Console.Write($"{i} ");\n}\nConsole.WriteLine();';
      var r = ''; for (var i = a; i <= b; i++) if (!f(i)) r += i + ' '; s.wl(r);
      return { titre: 'Boucle avec exceptions (continue)', interp: 'Afficher les nombres de ' + a + ' à ' + b + ' sauf ' + quoi, code: code, expl: '<p><code>continue</code> passe directement au tour suivant : la ligne d\'affichage n\'est pas exécutée pour les nombres exclus.</p>', liens: ['boucles-avance-continue', 'operateurs-modulo'] };
    }
  });

  // ---- switch
  rxRecipe({
    id: 'switch-lettre', fam: 'switch', bonus: function (p) { return /[+*\/]|operat/.test(p.orig.toLowerCase()) ? -20 : 0; }, rx: /\bswitch\b.*\b(?:lettre|lettres|char|caractere|voyelle|a b c)\b|\b(?:lettres?|char) .*\bswitch\b/, rxw: 10, no: { calculatrice: 6, operateur: 6 },
    make: function (p, s) {
      var voy = /voyelle/.test(p.s0);
      var code = voy ? 'Console.Write("Entre une lettre : ");\n' + READ_CHAR + '\nchar lettre = char.ToLower(saisie[0]);\n\nswitch (lettre)\n{\n    case \'a\':\n    case \'e\':\n    case \'i\':\n    case \'o\':\n    case \'u\':\n    case \'y\':\n        Console.WriteLine("C\'est une voyelle.");\n        break;\n    default:\n        Console.WriteLine("Ce n\'est pas une voyelle.");\n        break;\n}'
        : 'Console.WriteLine("a) Jouer");\nConsole.WriteLine("b) Règles");\nConsole.WriteLine("c) Quitter");\nConsole.Write("Ton choix : ");\n' + READ_CHAR + '\nchar choix = char.ToLower(saisie[0]);\n\nswitch (choix)\n{\n    case \'a\':\n        Console.WriteLine("C\'est parti !");\n        break;\n    case \'b\':\n        Console.WriteLine("Voici les règles...");\n        break;\n    case \'c\':\n        Console.WriteLine("Au revoir !");\n        break;\n    default:\n        Console.WriteLine("Choix invalide.");\n        break;\n}';
      if (voy) { s.w('Entre une lettre : '); s.inp1('E'); s.wl("C'est une voyelle."); }
      else { s.wl('a) Jouer').wl('b) Règles').wl('c) Quitter'); s.w('Ton choix : '); s.inp1('b'); s.wl('Voici les règles...'); }
      return { titre: voy ? 'switch : voyelle ou pas' : 'Menu avec switch sur des lettres', interp: voy ? 'switch sur un char pour savoir si c\'est une voyelle (plusieurs case ensemble)' : 'Menu a / b / c avec un switch sur un char', code: code,
        expl: '<p>Les <code>case</code> d\'un <code>char</code> s\'écrivent entre apostrophes : <code>case \'a\':</code>. Plusieurs <code>case</code> à la suite partagent le même code.</p>', liens: ['switch-char', 'switch-plusieurs-case'] };
    }
  });
  rxRecipe({
    id: 'switch-couleur', fam: 'switch', rx: /\bswitch\b.*\bcouleurs?\b|\bcouleurs?\b.*\bswitch\b|\bchoisir (?:une|la) couleur\b/, rxw: 10,
    make: function (p, s) {
      var code = 'Console.Write("Couleur (rouge, vert, bleu) : ");\nstring couleur = (Console.ReadLine() ?? "").Trim().ToLower();\n\nswitch (couleur)\n{\n    case "rouge":\n        Console.ForegroundColor = ConsoleColor.Red;\n        break;\n    case "vert":\n        Console.ForegroundColor = ConsoleColor.Green;\n        break;\n    case "bleu":\n        Console.ForegroundColor = ConsoleColor.Blue;\n        break;\n    default:\n        Console.WriteLine("Couleur inconnue.");\n        break;\n}\nConsole.WriteLine("Voici ta couleur !");\nConsole.ResetColor();';
      s.w('Couleur (rouge, vert, bleu) : '); s.inp1('Vert'); s.wl('Voici ta couleur !');
      return { titre: 'Choisir la couleur avec un switch', interp: 'switch sur un texte pour changer la couleur de la console', code: code, expl: '<p>Chaque <code>case</code> change <code>Console.ForegroundColor</code> ; <code>ResetColor</code> remet la couleur normale à la fin.</p>', liens: ['switch-string', 'console-couleurs'] };
    }
  });

  // ---- Fonctions
  rxRecipe({
    id: 'decouper-fonctions', fam: 'Fonctions', rx: /\b(?:decouper|decoupe|organiser|structurer|separer|ranger)\b.*\b(?:en |avec des )?fonctions?\b|\bplusieurs fonctions\b/, rxw: 10,
    make: function (p, s) {
      var code = prog(R`
        // Programme principal : il ne fait qu'appeler les fonctions (entrées → traitement → sorties)
        AfficherTitre("Calcul de moyenne");
        double[] notes = DemanderNotes(3);
        double moyenne = MoyenneDouble(notes);
        AfficherResultat(moyenne);
      `, [{ code: R`
        // Demande "nombre" notes et les retourne dans un tableau
        double[] DemanderNotes(int nombre)
        {
            double[] notes = new double[nombre];
            for (int i = 0; i < notes.Length; i++)
            {
                notes[i] = GetDoubleBetweenFromUser($"Note {i + 1} :", 1, 6);
            }
            return notes;
        }
      ` }, { code: R`
        // Affiche la moyenne et le verdict
        void AfficherResultat(double moyenne)
        {
            Console.WriteLine($"Moyenne : {moyenne:F2}");
            Console.WriteLine(moyenne >= 4 ? "Suffisant" : "Insuffisant");
        }
      ` }, 'AfficherTitre', 'MoyenneDouble', 'GetDoubleBetweenFromUser']);
      var t = 'Calcul de moyenne', l = new Array(t.length + 9).join('=');
      s.wl(l).wl('=== ' + t + ' ===').wl(l);
      ['4,5', '5', '6'].forEach(function (v, i) { s.wl('Note ' + (i + 1) + ' :'); s.inp1(v); });
      s.wl('Moyenne : ' + ff((4.5 + 5 + 6) / 3, 'F2')).wl('Suffisant');
      return { titre: 'Découper un programme en fonctions', interp: 'Exemple de programme découpé en fonctions (void et avec retour)', code: code,
        expl: '<p>Le code principal se lit comme une liste d\'étapes ; chaque fonction a <strong>une seule</strong> tâche et un nom en PascalCase qui la décrit. Les fonctions qui calculent <strong>retournent</strong> un résultat ; celles qui affichent sont <code>void</code>.</p>', liens: ['fonctions-decouper', 'fonctions-pourquoi', 'algo-decouper'] };
    }
  });

  // ---- Hasard
  rxRecipe({
    id: 'mdp-aleatoire', fam: 'Hasard', rx: /\b(?:motdepasse|code)\b.*\b(?:aleatoire|hasard|generer|genere)\b|\b(?:generer|genere)\b.*\bmotdepasse\b/, rxw: 12, kw: { hasard: 2 },
    make: function (p, s) {
      var n = clampN(pick(p.countN, p.nums[0]), 4, 32, 8);
      var code = '// Mot de passe de ' + n + ' caractères tirés au hasard\nstring caracteres = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!?#";\nstring motDePasse = "";\nfor (int i = 0; i < ' + n + '; i++)\n{\n    int index = Random.Shared.Next(0, caracteres.Length);\n    char caractere = caracteres[index]; // un char tiré au hasard\n    motDePasse += caractere;\n}\nConsole.WriteLine($"Mot de passe : {motDePasse}");';
      var cs = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!?#', m = '';
      for (var i = 0; i < n; i++) m += cs.charAt(s.rnd(0, cs.length)); s.wl('Mot de passe : ' + m);
      return { titre: 'Mot de passe aléatoire', interp: 'Générer un mot de passe aléatoire de ' + n + ' caractères', code: code, expl: '<p>On tire un <strong>index</strong> au hasard dans le texte des caractères autorisés, ' + n + ' fois, et on construit le mot de passe avec <code>+=</code>.</p>', liens: ['nombres-element-hasard', 'string-methodes-construire'] };
    }
  });
  rxRecipe({
    id: 'de-jusqua', fam: 'Hasard', rx: /\b(?:d6|des?|lancer)\b.*\b(?:jusqu a|tant qu)\b.*\b(?:6|six|double)\b/, rxw: 10, kw: { de: 2 },
    make: function (p, s) {
      var code = '// Lancer le dé jusqu\'à obtenir un 6\nint de;\nint lancers = 0;\ndo\n{\n    de = Random.Shared.Next(1, 7);\n    lancers++;\n    Console.WriteLine($"Lancer {lancers} : {de}");\n} while (de != 6);\nConsole.WriteLine($"6 obtenu en {lancers} lancer(s) !");';
      var k = 0, d; do { d = s.rnd(1, 7); k++; s.wl('Lancer ' + k + ' : ' + d); } while (d !== 6 && k < 200);
      s.wl('6 obtenu en ' + k + ' lancer(s) !');
      return { titre: 'Lancer un dé jusqu\'à faire 6', interp: 'Lancer un dé en boucle (do…while) jusqu\'à obtenir un 6', code: code, expl: '<p>On ne sait pas combien de lancers il faudra : c\'est un travail pour <code>do…while</code> (au moins un lancer), avec un compteur.</p>', liens: ['boucles-while-do-while', 'nombres-de-pile-face'] };
    }
  });
  rxRecipe({
    id: 'debordement', fam: 'Variables', rx: /\bdebordement|\bmaxvalue|\bmax value|\bint max\b|\bplus grand (?:int|entier) possible|\boverflow|\bvaleur max(?:imale)? d un int/, rxw: 11,
    make: function (p, s) {
      var code = 'int grand = int.MaxValue;          // 2147483647\nConsole.WriteLine($"int.MaxValue = {grand}");\ngrand = grand + 1;                 // débordement : on repasse au minimum !\nConsole.WriteLine($"+ 1 = {grand}");\nlong tresGrand = (long)int.MaxValue + 1; // long : beaucoup plus grand\nConsole.WriteLine($"En long : {tresGrand}");';
      s.wl('int.MaxValue = 2147483647').wl('+ 1 = -2147483648').wl('En long : 2147483648');
      return { titre: 'Limites d\'un int et débordement', interp: 'Afficher int.MaxValue et montrer le débordement', code: code, expl: '<p>Un <code>int</code> va de −2 147 483 648 à 2 147 483 647. Si on dépasse, il « boucle » sans erreur. Pour de plus grands nombres : <code>long</code>.</p>', liens: ['operateurs-debordement', 'variables-types'] };
    }
  });
  rxRecipe({
    id: 'var-mot-cle', fam: 'Variables', rx: /\b(?:utiliser|mot cle|c est quoi|comment utiliser|declarer avec) var\b|^\s*var\s*$|\ble mot var\b/, rxw: 11,
    make: function (p, s) {
      var code = 'var age = 16;          // le compilateur devine : int\nvar prix = 19.90;      // double\nvar prenom = "Léa";    // string\nConsole.WriteLine($"{prenom} : {age} ans, {prix} CHF");\n// var x;  ← impossible : il faut une valeur pour deviner le type';
      s.wl('Léa : 16 ans, 19,9 CHF');
      return { titre: 'Le mot-clé var', interp: 'Déclarer des variables avec var (type deviné)', code: code, expl: '<p><code>var</code> laisse le compilateur deviner le type à partir de la valeur. Le type reste <strong>fixe</strong> ensuite. Au cours, on préfère écrire le type (plus lisible).</p>', liens: ['variables-var'] };
    }
  });
  rxRecipe({
    id: 'portee', fam: 'Variables', rx: /\bportee\b|\bscope\b|\bvariable (?:n existe pas|inexistante) (?:en dehors|apres)/, rxw: 11,
    make: function (p, s) {
      var code = 'int total = 0;                  // déclarée AVANT la boucle : visible partout ensuite\nfor (int i = 1; i <= 3; i++)\n{\n    int carre = i * i;          // n\'existe que DANS ce bloc { }\n    total += carre;\n}\nConsole.WriteLine($"Total : {total}");\n// Console.WriteLine(carre);   ← erreur CS0103 : carre n\'existe plus ici';
      s.wl('Total : 14');
      return { titre: 'La portée d\'une variable', interp: 'Où une variable existe : dans le bloc { } où elle est déclarée', code: code, expl: '<p>Une variable n\'existe que dans le bloc <code>{ }</code> où elle est déclarée (et ses sous-blocs). Pour l\'utiliser après une boucle, déclare-la <strong>avant</strong>.</p>', liens: ['variables-portee'] };
    }
  });
  rxRecipe({
    id: 'conv-bool', fam: 'Conversions', rx: /\bbool\.?\s*(?:try)?parse\b|\bconvertir\b.*\bbool|\btexte en booleen|\bstring en bool/, rxw: 11,
    make: function (p, s) {
      var code = 'bool estVrai = bool.Parse("true");   // "true" / "false" (majuscules acceptées)\nConsole.WriteLine(estVrai);\n\nif (bool.TryParse("oui", out bool valeur))\n{\n    Console.WriteLine(valeur);\n}\nelse\n{\n    Console.WriteLine("\\"oui\\" n\'est pas un bool : utilise plutôt une comparaison");\n    bool reponse = "oui" == "oui";\n    Console.WriteLine(reponse);\n}';
      s.wl('True').wl('"oui" n\'est pas un bool : utilise plutôt une comparaison').wl('True');
      return { titre: 'bool.Parse et bool.TryParse', interp: 'Convertir un texte en bool', code: code, expl: '<p><code>bool.Parse</code> n\'accepte que "true"/"false". Pour « oui / non », on compare le texte : <code>reponse == "oui"</code>.</p>', liens: ['conversions-bool-parse'] };
    }
  });
  rxRecipe({
    id: 'position-console', fam: 'Console', rx: /\bsetcursorposition|\bposition precise|\bendroit precis|\bpositionner le curseur|\bcolonne et (?:la )?ligne\b.*\bconsole|\bplacer du texte\b/, rxw: 11,
    make: function (p, s) {
      var code = 'Console.Clear();\nConsole.SetCursorPosition(10, 5); // colonne 10, ligne 5 (on compte depuis 0)\nConsole.Write("Ici !");\nConsole.SetCursorPosition(0, 7);\nConsole.WriteLine("Retour à gauche, ligne 7");';
      return { titre: 'Écrire à une position précise', interp: 'Placer le curseur avec Console.SetCursorPosition(colonne, ligne)', code: code, noSortie: true, expl: '<p><code>SetCursorPosition(x, y)</code> : x = colonne, y = ligne, en partant de 0 en haut à gauche. Pratique pour un jeu ou un tableau de score.</p>', liens: ['console-curseur'] };
    }
  });
  rxRecipe({
    id: 'temps-reponse', fam: 'Console', rx: /\bcombien de (?:secondes|temps)\b.*\b(?:repondre|mis|fallu|pris)\b|\btemps de reponse|\bmesurer le temps|\bduree de la partie/, rxw: 11,
    make: function (p, s) {
      var code = 'DateTime debut = DateTime.Now;\nConsole.Write("Combien font 7 x 8 ? ");\nstring reponse = Console.ReadLine() ?? "";\nTimeSpan duree = DateTime.Now - debut;\nConsole.WriteLine($"Réponse « {reponse} » donnée en {duree.TotalSeconds:F1} secondes.");';
      return { titre: 'Mesurer un temps de réponse', interp: 'Mesurer le temps mis pour répondre (DateTime.Now)', code: code, noSortie: true, expl: '<p>On note l\'heure avant et après ; la différence de deux <code>DateTime</code> est un <code>TimeSpan</code> (<code>.TotalSeconds</code>).</p>', liens: ['strings-formats'] };
    }
  });
  rxRecipe({
    id: 'chronometre', fam: 'Console', rx: /\bchrono\w*|\bstopwatch/, rxw: 11,
    make: function (p, s) {
      var code = 'System.Diagnostics.Stopwatch chrono = new System.Diagnostics.Stopwatch();\nchrono.Start();\nConsole.WriteLine("Appuie sur Entrée pour arrêter le chrono...");\nConsole.ReadLine();\nchrono.Stop();\nConsole.WriteLine($"Temps : {chrono.ElapsedMilliseconds} ms");';
      return { titre: 'Chronomètre (Stopwatch)', interp: 'Chronométrer avec Stopwatch', code: code, noSortie: true, expl: '<p><code>Stopwatch</code> mesure précisément un temps : <code>Start()</code>, <code>Stop()</code>, puis <code>ElapsedMilliseconds</code>.</p>', liens: ['console-sleep'] };
    }
  });
  rxRecipe({
    id: 'lapin', fam: 'Programmes', rx: /\blapin/, rxw: 11,
    make: function (p, s) {
      var code = '// Le lapin part de la case 0 et saute au hasard d\'une case à gauche ou à droite\nint position = 0;\nfor (int saut = 1; saut <= 10; saut++)\n{\n    if (Random.Shared.Next(0, 2) == 0)\n    {\n        position--;\n    }\n    else\n    {\n        position++;\n    }\n    Console.WriteLine($"Saut {saut} : le lapin est en {position}");\n}';
      var pos = 0; for (var i = 1; i <= 10; i++) { pos += s.rnd(0, 2) === 0 ? -1 : 1; s.wl('Saut ' + i + ' : le lapin est en ' + pos); }
      return { titre: 'Simulation : le lapin qui saute', interp: 'Simulation aléatoire : un lapin saute à gauche ou à droite 10 fois', code: code, expl: '<p>À chaque tour, un tirage 0/1 décide du sens du saut ; la variable <code>position</code> mémorise où il est.</p>', liens: ['boucles-for-lapin', 'lib-jeux-lapin'] };
    }
  });
  rxRecipe({
    id: 'gestion-liste', fam: 'Programmes', rx: /\bgestion\b|\bgerer\b|\bajouter\b.*\bafficher\b.*\b(?:moyenne|quitter|supprimer)\b/, rxw: 6, kw: { menu: 3, liste: 2, note: 2 },
    bonus: function (p) { return p.has('menu', 'liste', 'note', 'ajouter') ? 3 : -4; },
    make: function (p, s) {
      var code = '// Gestion de notes : menu en boucle + List<double>\nList<double> notes = new List<double>();\nint choix;\ndo\n{\n    Console.WriteLine();\n    Console.WriteLine("1. Ajouter une note");\n    Console.WriteLine("2. Afficher les notes");\n    Console.WriteLine("3. Moyenne");\n    Console.WriteLine("4. Quitter");\n' +
        ind(readCode('choix', 'int', 'Ton choix : ', 1, 4, false).code, 4) + '\n\n    switch (choix)\n    {\n        case 1:\n' + ind(readCode('note', 'double', 'Note (1 à 6) : ', 1, 6).code, 12) + '\n            notes.Add(note);\n            break;\n        case 2:\n            Console.WriteLine($"Notes : {string.Join(" ; ", notes)}");\n            break;\n        case 3:\n            if (notes.Count > 0)\n            {\n                double somme = 0;\n                foreach (double n in notes)\n                {\n                    somme += n;\n                }\n                Console.WriteLine($"Moyenne : {somme / notes.Count:F2}");\n            }\n            else\n            {\n                Console.WriteLine("Aucune note.");\n            }\n            break;\n        case 4:\n            Console.WriteLine("Au revoir !");\n            break;\n    }\n} while (choix != 4);';
      var menu = function () { s.wl(); s.wl('1. Ajouter une note').wl('2. Afficher les notes').wl('3. Moyenne').wl('4. Quitter'); s.w('Ton choix : '); };
      menu(); s.inp1('1'); s.w('Note (1 à 6) : '); s.inp1('4,5');
      menu(); s.inp1('1'); s.w('Note (1 à 6) : '); s.inp1('5,5');
      menu(); s.inp1('2'); s.wl('Notes : 4,5 ; 5,5');
      menu(); s.inp1('3'); s.wl('Moyenne : 5,00');
      menu(); s.inp1('4'); s.wl('Au revoir !');
      return { titre: 'Gestion de notes (menu + List)', interp: 'Programme de gestion : ajouter / afficher / moyenne / quitter, avec une List<double> et un menu en boucle', code: code,
        expl: '<p>La <code>List&lt;double&gt;</code> garde les notes entre les tours du menu ; le <code>do…while</code> tourne jusqu\'au choix « Quitter » ; chaque <code>case</code> fait une action.</p>', liens: ['algos-classiques-menu', 'listes-creer', 'switch-menu'] };
    }
  });


  /* ---------------------------------------------------------
     5.15 Compléments : options supplémentaires de recettes existantes
          (pour que la notion demandée ne soit jamais ignorée)
     --------------------------------------------------------- */

  /* ---------------------------------------------------------
     5.15 Dessin dans la console (section « Dessin » de la bibliothèque)
          + exercices sapin, abonnement, EstMajeur, choix d'une lettre
     Le code C# vient de la bibliothèque (compilé et testé avec .NET 8) ;
     les sorties sont recalculées ici et vérifiées avec CS.run.
     --------------------------------------------------------- */
  var SAPIN_FNS = "// Feuillage : la ligne n° « ligne » a (hauteur - ligne) espaces,\n// puis (ligne - 1) « / », le centre, puis (ligne - 1) « \\ ».\nvoid AfficherFeuillage(int hauteur, bool avecBoules)\n{\n    for (int ligne = 1; ligne <= hauteur; ligne++)\n    {\n        Console.Write(new string(' ', hauteur - ligne));\n\n        for (int i = 1; i < ligne; i++)\n        {\n            AfficherBranche('/', avecBoules);\n        }\n\n        if (ligne == 1)\n        {\n            Console.Write('^');   // la pointe\n        }\n        else\n        {\n            Console.Write('|');   // le centre\n        }\n\n        for (int i = 1; i < ligne; i++)\n        {\n            AfficherBranche('\\\\', avecBoules);   // '\\\\' = UN seul caractère \\\n        }\n        Console.WriteLine();\n    }\n}\n\n// Affiche une branche, ou parfois une boule de couleur (1 chance sur 5)\nvoid AfficherBranche(char branche, bool avecBoules)\n{\n    if (avecBoules && Random.Shared.Next(5) == 0)\n    {\n        ConsoleColor[] couleurs = { ConsoleColor.Red, ConsoleColor.Yellow, ConsoleColor.Cyan };\n        Console.ForegroundColor = couleurs[Random.Shared.Next(couleurs.Length)];\n        Console.Write('o');\n        Console.ResetColor();\n    }\n    else\n    {\n        Console.Write(branche);\n    }\n}\n\n// Tronc centré sous le sapin. La colonne du centre est la n° (hauteur - 1).\nvoid AfficherTronc(int hauteur, int largeur, int lignes)\n{\n    int marge = hauteur - 1 - largeur / 2;\n    for (int i = 0; i < lignes; i++)\n    {\n        Console.WriteLine(new string(' ', marge) + new string('|', largeur));\n    }\n}\n\n// Largeur du tronc : environ 1/3 de la hauteur, toujours impaire (pour être centrée)\nint LargeurTronc(int hauteur)\n{\n    int largeur = hauteur / 3;\n    if (largeur % 2 == 0)\n    {\n        largeur++;\n    }\n    return largeur;\n}\n\n// Hauteur du tronc : environ 1/4 de la hauteur, au moins 1 ligne\nint HauteurTronc(int hauteur)\n{\n    return Math.Max(1, hauteur / 4);\n}";
  var ABO_CODE = "// ===== Calcul d'un abonnement à la salle de sport =====\n\n// ---------- Constantes (les tarifs, faciles à changer) ----------\nconst double PRIX_MENSUEL = 40.0;\nconst double RABAIS_AGE = 10.0;      // moins de 18 ans ou 65 ans et plus\nconst double RABAIS_DUREE = 5.0;     // 12 mois ou plus\nconst int MOIS_RABAIS = 12;\n\n// ---------- Programme principal ----------\nbool continuer;\ndo\n{\n    Console.WriteLine(\"=== ABONNEMENT SALLE DE SPORT ===\");\n    int age = GetIntBetweenFromUser(\"Votre âge : \", 1, 120);\n    int nbMois = GetIntBetweenFromUser(\"Nombre de mois (1 à 36) : \", 1, 36);\n\n    double prixMensuel = CalculerPrixMensuel(age, nbMois);\n    double prixTotal = prixMensuel * nbMois;\n\n    Console.WriteLine();\n    Console.WriteLine($\"Prix par mois : {prixMensuel:F2} CHF\");\n    Console.WriteLine($\"Prix total    : {prixTotal:F2} CHF ({nbMois} mois)\");\n    Console.WriteLine();\n\n    continuer = GetYesNoFromUser(\"Calculer un autre abonnement ? (o/n) : \");\n    Console.WriteLine();\n} while (continuer);\n\nConsole.WriteLine(\"Merci d'avoir utilisé notre calculateur, à bientôt à la salle de sport !\");\n\n\n// ---------- Fonctions ----------\n\n// Calcule le prix d'un mois selon l'âge et la durée (les rabais s'additionnent)\ndouble CalculerPrixMensuel(int age, int nbMois)\n{\n    double prix = PRIX_MENSUEL;\n\n    if (age < 18 || age >= 65)\n    {\n        prix -= RABAIS_AGE;\n        Console.WriteLine($\"Rabais âge : -{RABAIS_AGE} CHF par mois\");\n    }\n    if (nbMois >= MOIS_RABAIS)\n    {\n        prix -= RABAIS_DUREE;\n        Console.WriteLine($\"Rabais {MOIS_RABAIS} mois et plus : -{RABAIS_DUREE} CHF par mois\");\n    }\n    return prix;\n}\n\n// Demande un entier entre min et max (bornes incluses)\nint GetIntBetweenFromUser(string question, int min, int max)\n{\n    int nombre;\n    Console.Write(question);\n    while (!int.TryParse(Console.ReadLine(), out nombre) || nombre < min || nombre > max)\n    {\n        Console.ForegroundColor = ConsoleColor.Red;\n        Console.Write($\"Nombre entre {min} et {max}, recommencez : \");\n        Console.ResetColor();\n    }\n    return nombre;\n}\n\n// Question oui/non, insensible aux majuscules : \"Oui\", \"OUI\", \"o\"…\nbool GetYesNoFromUser(string question)\n{\n    while (true)\n    {\n        Console.Write(question);\n        string reponse = (Console.ReadLine() ?? \"\").Trim().ToLower();\n        if (reponse == \"o\" || reponse == \"oui\")\n        {\n            return true;\n        }\n        if (reponse == \"n\" || reponse == \"non\")\n        {\n            return false;\n        }\n        Console.WriteLine(\"Répondez par o (oui) ou n (non).\");\n    }\n}";
  function rp(c, n) { return n > 0 ? new Array(n + 1).join(c) : ''; }
  function numAfter(p, re, def) { var m = re.exec(p.s0); return m ? +m[1] : (p.nums.length ? p.nums[0] : def); }
  var DESSIN_EXPL = '<p>Une <strong>ligne = un tour de boucle</strong>. Pour chaque ligne, on compte les espaces et les caractères, puis on trouve la formule avec <code>ligne</code> et <code>hauteur</code>. <code>new string(\'*\', 5)</code> crée directement <code>"*****"</code>.</p>';

  function simSapin(s, h) {
    for (var l = 1; l <= h; l++) s.wl(rp(' ', h - l) + rp('/', l - 1) + (l === 1 ? '^' : '|') + rp('\\', l - 1));
    var w = Math.floor(h / 3); if (w % 2 === 0) w++;
    var n = Math.max(1, Math.floor(h / 4)), m = h - 1 - Math.floor(w / 2);
    for (var i = 0; i < n; i++) s.wl(rp(' ', m) + rp('|', w));
  }
  rxRecipe({
    id: 'dessin-sapin', fam: 'Dessin', rx: /\bsapins?\b|\barbres? de noel\b/, rxw: 14, kw: { sapin: 4, boule: 2 },
    make: function (p, s) {
      var h = clampN(numAfter(p, /\bhauteur (?:de )?(\d+)/, 7), 3, 20, 7);
      var boules = p.has('boule');
      if (boules) {
        var code = prog('// Sapin de ' + h + ' lignes avec des boules de Noël de couleur (au hasard)\nint hauteur = ' + h + ';\nAfficherFeuillage(hauteur, true);\nAfficherTronc(hauteur, LargeurTronc(hauteur), HauteurTronc(hauteur));', [{ code: SAPIN_FNS }]);
        return { titre: 'Sapin de Noël avec boules (' + h + ' lignes)', interp: 'Dessiner un sapin de ' + h + ' lignes avec des boules de couleur placées au hasard', code: code, noSortie: true,
          expl: '<p>Le feuillage : la ligne n° <code>ligne</code> a <code>hauteur - ligne</code> espaces, puis <code>ligne - 1</code> « / », le centre, et <code>ligne - 1</code> « \\ ». <code>AfficherBranche</code> remplace parfois une branche par un <code>o</code> de couleur (1 chance sur 5 avec <code>Random.Shared.Next(5) == 0</code>).</p>',
          liens: ['ex-sapin', 'lib-dessiner-sapin', 'console-couleurs', 'nombres-random-shared'] };
      }
      simSapin(s, h);
      return {
        titre: 'Sapin de Noël (' + h + ' lignes)', interp: 'Dessiner un sapin de Noël de ' + h + ' lignes avec un tronc proportionnel',
        code: prog('DessinerSapin(' + h + ');', ['DessinerSapin']),
        expl: '<p>Le feuillage : la ligne n° <code>ligne</code> a <code>hauteur - ligne</code> espaces, puis <code>ligne - 1</code> « / », le centre (<code>^</code> pour la pointe, sinon <code>|</code>), puis <code>ligne - 1</code> « \\ ». ' +
          'Le centre est toujours dans la colonne <code>hauteur - 1</code> : un tronc de largeur impaire <code>L</code> est centré avec <code>hauteur - 1 - L / 2</code> espaces devant. Écris <code>\'\\\\\'</code> pour UN caractère « \\ ».</p>',
        vars: [{ titre: 'Avec des boules de Noël de couleur', code: prog('int hauteur = ' + h + ';\nAfficherFeuillage(hauteur, true);\nAfficherTronc(hauteur, LargeurTronc(hauteur), HauteurTronc(hauteur));', [{ code: SAPIN_FNS }]) }],
        liens: ['ex-sapin', 'lib-dessiner-sapin', 'lib-dessin-methode', 'strings-echappement', 'boucles-avance-imbriquees']
      };
    }
  });

  rxRecipe({
    id: 'dessin-losange', fam: 'Dessin', rx: /\blosanges?\b|\bdiamants?\b/, rxw: 14,
    make: function (p, s) {
      var n = clampN(numAfter(p, /\bdemi hauteur (?:de )?(\d+)/, 4), 2, 15, 4), l;
      for (l = 1; l <= n; l++) s.wl(rp(' ', n - l) + rp('*', 2 * l - 1));
      for (l = n - 1; l >= 1; l--) s.wl(rp(' ', n - l) + rp('*', 2 * l - 1));
      return { titre: 'Losange d\'étoiles', interp: 'Dessiner un losange : une pyramide de ' + n + ' lignes puis la même à l\'envers', code: prog('DessinerLosange(' + n + ', \'*\');', ['DessinerLosange']),
        expl: '<p>Un losange = une <strong>pyramide</strong> (ligne n : <code>hauteur - n</code> espaces et <code>2n - 1</code> étoiles) puis la même <strong>à l\'envers</strong>, sans répéter la grande ligne du milieu. Hauteur totale : <code>2 × ' + n + ' − 1 = ' + (2 * n - 1) + '</code> lignes.</p>',
        liens: ['lib-dessiner-losange', 'lib-dessin-methode', 'boucles-for-rebours', 'string-methodes-new-string'] };
    }
  });

  rxRecipe({
    id: 'dessin-barriere', fam: 'Dessin', rx: /\bbarrieres?\b|\bclotures?\b|\bpalissades?\b/, rxw: 14,
    make: function (p, s) {
      var mp = /(\d+) poteaux?\b/.exec(p.s0), mh = /\bhauteur (?:de )?(\d+)/.exec(p.s0);
      var nb = clampN(mp ? +mp[1] : (p.nums.length && !mh ? p.nums[0] : 5), 2, 15, 5), h = clampN(mh ? +mh[1] : 5, 4, 15, 5);
      s.wl(rp('^   ', nb));
      for (var l = 1; l <= h; l++) { var t = (l === 2 || l === h - 1), r = ''; for (var k = 0; k < nb; k++) { r += '|'; if (k < nb - 1) r += t ? '---' : '   '; } s.wl(r); }
      return { titre: 'Barrière (' + nb + ' poteaux)', interp: 'Dessiner une barrière de ' + nb + ' poteaux sur ' + h + ' lignes avec deux traverses', code: prog('DessinerBarriere(' + nb + ', ' + h + ');', ['DessinerBarriere']),
        expl: '<p>Chaque ligne répète le même motif pour chaque poteau : un <code>|</code> suivi de 3 caractères — des espaces, ou <code>---</code> sur les lignes des traverses (la 2<sup>e</sup> et l\'avant-dernière). Le <code>if (p &lt; nbPoteaux - 1)</code> évite d\'ajouter un morceau après le dernier poteau.</p>',
        liens: ['lib-dessiner-barriere', 'lib-dessin-methode', 'boucles-avance-imbriquees'] };
    }
  });

  rxRecipe({
    id: 'dessin-escalier', fam: 'Dessin', rx: /\bescaliers?\b/, rxw: 14,
    make: function (p, s) {
      var mm = /(\d+) marches?\b/.exec(p.s0), ml = /\blargeur (?:de )?(\d+)/.exec(p.s0);
      var n = clampN(mm ? +mm[1] : (p.nums.length && !ml ? p.nums[0] : 4), 1, 12, 4), w = clampN(ml ? +ml[1] : 3, 1, 8, 3);
      for (var m = 0; m < n; m++) { var d = rp(' ', m * w); s.wl(d + rp('_', w)); s.wl(d + rp(' ', w) + '|'); }
      return { titre: 'Escalier (' + n + ' marches)', interp: 'Dessiner un escalier de ' + n + ' marches de ' + w + ' caractères', code: prog('DessinerEscalier(' + n + ', ' + w + ');', ['DessinerEscalier']),
        expl: '<p>Chaque marche fait 2 lignes, décalées de <code>marche × largeurMarche</code> espaces : plus on descend, plus on va à droite.</p>',
        liens: ['lib-dessiner-escalier', 'lib-dessin-methode', 'string-methodes-new-string'] };
    }
  });

  rxRecipe({
    id: 'dessin-cercle', fam: 'Dessin', rx: /\b(?:dessin\w*|etoiles?|forme|rond|disque)\b.*\bcercle\b|\bcercle\b.*\b(?:etoiles?|dessin\w*|forme|o)\b|\b(?:disque|rond) (?:d etoiles|de o)\b/, rxw: 14, no: { aire: 20, calcul: 6 },
    make: function (p, s) {
      var r = clampN(numAfter(p, /\brayon (?:de )?(\d+)/, 5), 2, 15, 5);
      for (var y = -r; y <= r; y++) { var row = ''; for (var x = -r; x <= r; x++) row += x * x + y * y <= r * r + r ? 'o ' : '  '; s.wl(row); }
      return { titre: 'Cercle (disque) de rayon ' + r, interp: 'Dessiner un disque de rayon ' + r + ' avec des « o »', code: prog('DessinerCercle(' + r + ', \'o\');', ['DessinerCercle']),
        expl: '<p>On parcourt un carré de <code>-rayon</code> à <code>+rayon</code> et on dessine une case quand elle est assez proche du centre : <code>x * x + y * y &lt;= rayon * rayon</code> (Pythagore). Le <code>+ rayon</code> arrondit les bords. Un espace après chaque caractère compense le fait qu\'un caractère est 2 fois plus haut que large.</p>',
        liens: ['lib-dessiner-cercle', 'boucles-avance-imbriquees', 'nombres-puissance-racine'] };
    }
  });

  rxRecipe({
    id: 'dessin-grille', fam: 'Dessin', rx: /\b(?:points?|pixels?|bonhomme|smiley|visage|dessin libre)\b.*\bgrille\b|\bgrille\b.*\b(?:points?|pixels?|dessin\w*|bonhomme|smiley|visage)\b|\bdessin libre\b/, rxw: 13, no: { morpion: 10 },
    make: function (p, s) {
      var main = D(R`
        // Un bonhomme dans une grille de 11 x 7
        char[,] grille = CreerGrille(11, 7, '.');
        DessinerPoint(grille, 3, 1, 'O');      // les yeux
        DessinerPoint(grille, 7, 1, 'O');
        DessinerPoint(grille, 5, 3, '^');      // le nez
        for (int x = 2; x <= 8; x++)           // la bouche
        {
            DessinerPoint(grille, x, 5, '_');
        }
        AfficherGrille(grille);
      `);
      ['...........', '...O...O...', '...........', '.....^.....', '...........', '.._______..', '...........'].forEach(function (l) { s.wl(l); });
      return { titre: 'Dessiner librement dans une grille', interp: 'Créer une grille de caractères (tableau 2D), y placer des points, puis l\'afficher', code: prog(main, ['CreerGrille', 'DessinerPoint', 'AfficherGrille']),
        expl: '<p>La grille est un <code>char[,]</code> : <code>grille[y, x]</code> avec <code>y</code> = ligne et <code>x</code> = colonne (0,0 en haut à gauche). <code>DessinerPoint</code> vérifie les limites avec <code>GetLength</code> : un point en dehors est ignoré au lieu de faire planter le programme.</p>',
        liens: ['lib-dessin-grille', 'tableaux-2d-cest-quoi', 'tableaux-2d-parcourir'] };
    }
  });

  rxRecipe({
    id: 'choix-lettre', fam: 'Saisie', rx: /\b(?:lettres?|caracteres?|chars?|choix|choisir|mode|options?)\b.*\b(?:parmi|entre) [a-z] (?:(?:ou|et) )?[a-z]\b/, rxw: 14, no: { nombre: 10 },
    make: function (p, s) {
      var m = /\b(?:parmi|entre) ((?:[a-z] (?:(?:ou|et) )?){1,9}[a-z])\b/.exec(p.s0), L = '';
      (m ? m[1] : 'a b c').split(' ').forEach(function (t) { if (t.length === 1 && L.indexOf(t) < 0) L += t; });
      if (L.length < 2) L = 'abc';
      var liste = L.split('').join(', '), q = 'Votre choix (' + liste + ') : ';
      var main = 'char choix = GetCharChoiceFromUser("' + q + '", "' + L + '");\nConsole.WriteLine($"Vous avez choisi : {choix}");';
      s.w(q); s.inp1('xy'); s.wl('Entrez une seule lettre parmi : ' + L); s.w(q); s.inp1(L.charAt(1).toUpperCase()); s.wl('Vous avez choisi : ' + L.charAt(1));
      var cases = L.split('').map(function (c) { return "    case '" + c + "':\n        Console.WriteLine(\"Choix " + c + "\");\n        break;"; }).join('\n');
      return { titre: 'Demander une lettre parmi ' + liste, interp: 'Demander UNE lettre parmi « ' + L + ' » et redemander tant que la saisie n\'est pas valide', code: prog(main, ['GetCharChoiceFromUser']),
        expl: '<p><code>choixPossibles.Contains(saisie[0])</code> cherche la lettre dans le texte <code>"' + L + '"</code> : une seule fonction pour 2, 3 ou 10 choix. <code>ToLower()</code> accepte aussi les majuscules.</p>',
        vars: [{ titre: 'Ensuite : un switch sur la lettre', code: prog(main.split('\n')[0] + '\nswitch (choix)\n{\n' + cases + '\n}', ['GetCharChoiceFromUser']) }],
        liens: ['lib-get-char-choice', 'string-methodes-contains', 'switch-char'] };
    }
  });

  rxRecipe({
    id: 'abonnement', fam: 'Programmes', rx: /\babonnements?\b|\bsalle de sport\b|\bfitness\b/, rxw: 14,
    make: function (p, s) {
      s.wl('=== ABONNEMENT SALLE DE SPORT ===');
      s.w('Votre âge : '); s.inp1('16'); s.w('Nombre de mois (1 à 36) : '); s.inp1('12');
      s.wl('Rabais âge : -10 CHF par mois').wl('Rabais 12 mois et plus : -5 CHF par mois').wl('');
      s.wl('Prix par mois : 25,00 CHF').wl('Prix total    : 300,00 CHF (12 mois)').wl('');
      s.w('Calculer un autre abonnement ? (o/n) : '); s.inp1('n'); s.wl('');
      s.wl('Merci d\'avoir utilisé notre calculateur, à bientôt à la salle de sport !');
      return { titre: 'Calcul d\'un abonnement (rabais âge et durée)', interp: 'Abonnement à 40 CHF par mois : −10 CHF si moins de 18 ans ou 65 ans et plus, −5 CHF dès 12 mois, puis « autre abonnement ? »', code: ABO_CODE,
        expl: '<p>Les tarifs sont des <strong>constantes</strong> en haut : faciles à adapter à ton énoncé. Les deux rabais sont deux <code>if</code> séparés (pas <code>else if</code>) pour pouvoir <strong>s\'additionner</strong>. Les saisies sont bornées (pas d\'âge négatif ni de 0 mois) et <code>{prix:F2}</code> affiche 2 décimales.</p>',
        liens: ['ex-abonnement', 'variables-const', 'lib-get-int-between', 'lib-get-yes-no', 'boucles-while-do-while', 'strings-formats'] };
    }
  });

  rxRecipe({
    id: 'est-majeur', fam: 'Fonctions', rx: /\b(?:fonction|methode|bool|booleen|retourne|renvoie)\b.*\b(?:majeur|majeure|mineur|mineure|majorite)\b|\b(?:majeur|majeure|mineur|mineure|majorite)\b.*\b(?:fonction|methode|bool|booleen)\b|\bestmajeur\b/, rxw: 14,
    make: function (p, s) {
      var fn = { code: '// true si la personne est majeure (18 ans en Suisse) : >= et pas >\nbool EstMajeur(int age)\n{\n    return age >= 18;   // la comparaison donne déjà un bool\n}' };
      var main, fns = [fn];
      var aff = 'if (EstMajeur(age))\n{\n    Console.WriteLine($"{age} ans : majeur");\n}\nelse\n{\n    Console.WriteLine($"{age} ans : mineur");\n}';
      if (p.has('demander')) {
        main = 'int age = GetIntBetweenFromUser("Quel est votre âge ?", 0, 120);\n' + aff;
        fns.push('GetIntBetweenFromUser');
        s.wl('Quel est votre âge ?'); s.inp1('17'); s.wl('17 ans : mineur');
      } else {
        main = '// C\'est l\'APPELANT qui affiche : la fonction ne fait que répondre true / false\nint[] ages = { 12, 18, 24 };\nforeach (int age in ages)\n{\n' + ind(aff, 4) + '\n}';
        s.wl('12 ans : mineur').wl('18 ans : majeur').wl('24 ans : majeur');
      }
      return { titre: 'Fonction EstMajeur (retourne un bool)', interp: 'Une fonction qui retourne true si l\'âge est de 18 ans ou plus', code: prog(main, fns),
        expl: '<p>À 18 ans on est majeur : il faut <code>&gt;=</code> (avec <code>&gt;</code>, 18 serait « mineur »). Une fonction qui <strong>retourne</strong> un <code>bool</code> ne devrait pas afficher elle-même : c\'est l\'appelant qui décide quoi faire de la réponse.</p>',
        liens: ['ex-fonctions-rolex', 'fonctions-retour', 'operateurs-comparaison', 'variables-bool'] };
    }
  });

  function recipe(id) { for (var i = 0; i < RECIPES.length; i++) if (RECIPES[i].id === id) return RECIPES[i]; return null; }
  function wrap(id, fn) { var r = recipe(id); if (!r) return; var g = r.gen; r.gen = function (p) { return fn(p, g); }; }
  function tune(id, o) { var r = recipe(id); if (!r) return; for (var k in o) { if (k === 'no' || k === 'kw') r[k] = Object.assign({}, r[k] || {}, o[k]); else r[k] = o[k]; } }

  // rectangle / carré avec un autre symbole que *
  wrap('rectangle-etoiles', function (p, g) {
    var x = g(p), m = /\bavec des? ([#+@=%$&o0x-])(?=\s|$)|\ben ([#+@=%$&])(?=\s|$)/.exec(p.orig.toLowerCase()) || /\bavec des (dieses|plus|arobases|tirets)\b/.exec(p.s0);
    if (!m) return x;
    var sym = m[1] || m[2]; sym = { dieses: '#', plus: '+', arobases: '@', tirets: '-' }[sym] || sym;
    x.code = x.code.split('"*"').join('"' + sym + '"').split("'*'").join("'" + sym + "'").replace(/étoiles/g, '« ' + sym + ' »');
    x.sim.o = x.sim.o.split('*').join(sym);
    x.titre = x.titre.replace(/étoiles/, '« ' + sym + ' »'); x.interp = x.interp.replace(/étoiles/, '« ' + sym + ' »');
    return x;
  });
  tune('rectangle-etoiles', { bonus: function (p) { return (p.has('etoile') || p.word(/\bdessin|\bdessiner|\bboucle/) ? 3 : (p.dim1 && p.dim2 ? 1 : -4)) + (/\bavec des? [#+@=%$&-]|\bavec des (dieses|plus|arobases)/.test(p.orig.toLowerCase()) ? 7 : 0); } });
  // contexte « collection » : la phrase parle bien de plusieurs valeurs à garder
  function collCtx(p) { return p.has('tableau', 'liste', 'stocker', 'ajouter') || /\b(mots|prenoms|lettres|caracteres|chars|notes|valeurs|noms|prix|villes|entiers|doubles|ages|scores|elements)\b/.test(p.s0); }

  // boucles for : pause entre chaque nombre
  ['for-range', 'for-rebours', 'for-pas'].forEach(function (id) {
    wrap(id, function (p, g) {
      var x = g(p);
      if (!p.has('attendre')) return x;
      var ms = p.ms && p.ms <= 5000 ? p.ms : 1000;
      x.code = x.code.replace(/(\n {4}Console\.(?:Write|WriteLine)\([^\n]*\);)(\n\})/, '$1\n    Thread.Sleep(' + ms + '); // pause de ' + ms + ' ms$2');
      x.interp += ', avec une pause de ' + fd(ms / 1000) + ' s';
      return x;
    });
  });

  // somme des nombres pairs / impairs
  wrap('somme-1-n', function (p, g) {
    if (!p.has('pair')) return g(p);
    var imp = /\bimpair/.test(p.s0), a = Math.round(pick(p.min, 1)), b = Math.round(pick(p.max, 100));
    var code = '// Somme des nombres ' + (imp ? 'impairs' : 'pairs') + ' de ' + a + ' à ' + b + '\nint somme = 0;\nfor (int i = ' + a + '; i <= ' + b + '; i++)\n{\n    if (i % 2 ' + (imp ? '!=' : '==') + ' 0)\n    {\n        somme += i;\n    }\n}\nConsole.WriteLine($"Somme des ' + (imp ? 'impairs' : 'pairs') + ' : {somme}");';
    var t = 0; for (var i = a; i <= b; i++) if (imp ? i % 2 !== 0 : i % 2 === 0) t += i;
    var s = new Sim(); s.wl('Somme des ' + (imp ? 'impairs' : 'pairs') + ' : ' + t);
    return { titre: 'Somme des nombres ' + (imp ? 'impairs' : 'pairs'), interp: 'Additionner les nombres ' + (imp ? 'impairs' : 'pairs') + ' de ' + a + ' à ' + b, code: code, sim: s,
      expl: '<p>Accumulateur + condition : on n\'ajoute <code>i</code> à la somme que si <code>i % 2 ' + (imp ? '!=' : '==') + ' 0</code>.</p>', variantes: [], liens: lk(['algos-classiques-accumulateur', 'operateurs-modulo']) };
  });

  // while : compteur qui avance de plusieurs
  wrap('while-compteur', function (p, g) {
    var x = g(p);
    if (!p.step || p.step === 1) return x;
    var st = Math.round(p.step), n = clampN(pick(p.count, p.max), 1, 1000, st * 5);
    var code = '// Boucle while : le compteur augmente de ' + st + ' à chaque tour\nint compteur = 0;\nwhile (compteur <= ' + n + ')\n{\n    Console.WriteLine($"Compteur = {compteur}");\n    compteur += ' + st + ';\n}\nConsole.WriteLine("Fin de la boucle");';
    var s = new Sim(); for (var i = 0; i <= n; i += st) s.wl('Compteur = ' + i); s.wl('Fin de la boucle');
    x.code = code; x.sim = s; x.titre = 'Boucle while (compteur += ' + st + ')'; x.interp = 'Boucle while dont le compteur augmente de ' + st + ' jusqu\'à ' + n;
    return x;
  });

  // dé : fréquence de chaque face
  wrap('de', function (p, g) {
    if (!/\bchaque face|\bfrequence|\bcombien de fois chaque\b|\bchaque nombre\b/.test(p.s0) && !p.has('frequence')) return g(p);
    var n = clampN(pick(p.count, p.countN), 1, 100000, 100);
    var code = '// Lance un dé ' + n + ' fois et compte chaque face\nint[] compteurs = new int[7]; // cases 1 à 6 (la case 0 ne sert pas)\nfor (int i = 0; i < ' + n + '; i++)\n{\n    int de = Random.Shared.Next(1, 7);\n    compteurs[de]++; // la face sortie sert d\'index\n}\n\nfor (int face = 1; face <= 6; face++)\n{\n    Console.WriteLine($"Face {face} : {compteurs[face]} fois");\n}';
    var s = new Sim(), c = [0, 0, 0, 0, 0, 0, 0]; for (var i = 0; i < n; i++) c[s.rnd(1, 7)]++; for (var f = 1; f <= 6; f++) s.wl('Face ' + f + ' : ' + c[f] + ' fois');
    return { titre: 'Fréquence des faces d\'un dé', interp: 'Lancer un dé ' + n + ' fois et compter combien de fois chaque face sort (tableau de compteurs)', code: code, sim: s,
      expl: '<p>Astuce : un tableau de compteurs où <strong>l\'index est la face</strong> : <code>compteurs[de]++</code>. C\'est beaucoup plus court que 6 variables ou un switch.</p>', variantes: [], liens: lk(['tableaux-compter', 'nombres-de-pile-face']) };
  });

  // nombre mystère avec historique (List)
  wrap('nombre-mystere', function (p, g) {
    var x = g(p);
    if (!(p.has('liste') || /\bhistorique|\bessais precedents|\bgarder les essais/.test(p.s0))) return x;
    x.code = x.code.replace('int essais = 0;\n', 'int essais = 0;\nList<int> historique = new List<int>(); // tous les essais du joueur\n')
      .replace('    essais++;\n', '    essais++;\n    historique.Add(proposition);\n') + '\nConsole.WriteLine($"Tes essais : {string.Join(", ", historique)}");';
    var props = x.sim.inp.filter(function (v) { return /^\d+$/.test(v); });
    x.sim.wl('Tes essais : ' + props.join(', '));
    x.titre += ' + historique (List)'; x.interp = x.interp.replace('compteur d\'essais', 'compteur d\'essais et historique des propositions dans une List<int>');
    return x;
  });

  // switch sur le nom du mois
  wrap('switch-mois', function (p, g) {
    if (!/\bnoms?\b|\bjanvier|\bnom du mois/.test(p.s0)) return g(p);
    var M = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    var rc = readCode('mois', 'int', 'Numéro du mois (1 à 12) : ');
    var code = '// Nom du mois à partir de son numéro\n' + rc.code + '\n\n' + switchCases('mois', M.map(function (m, i) { return [i + 1, m]; }), 'Ce mois n\'existe pas !');
    var s = new Sim(); simRead(s, 'Numéro du mois (1 à 12) : ', rc.err, ['8'], 'int'); s.wl('Août');
    return { titre: 'switch : nom du mois', interp: 'switch : numéro du mois (1-12) → nom du mois', code: code, sim: s, expl: '<p>Un <code>case</code> par mois, <code>default</code> pour les numéros impossibles. Plus court : un tableau <code>string[] mois = { "Janvier", … }</code> et <code>mois[numero - 1]</code>.</p>', variantes: [], liens: lk(['switch-int', 'switch-syntaxe']) };
  });

  // arrondir au 5 centimes
  wrap('format-decimales', function (p, g) {
    if (!/\bcentimes?\b|\b0 05\b/.test(p.s0)) return g(p);
    var code = readCode('montant', 'double', 'Montant (CHF) : ', 0).code + '\n\n// Arrondi au 5 centimes : on multiplie par 20, on arrondit, on divise par 20\ndouble arrondi = Math.Round(montant * 20, MidpointRounding.AwayFromZero) / 20;\nConsole.WriteLine($"{montant:F2} CHF → {arrondi:F2} CHF");';
    var s = new Sim(); s.w('Montant (CHF) : '); s.inp1('12,37'); s.wl('12,37 CHF → 12,35 CHF');
    return { titre: 'Arrondir au 5 centimes', interp: 'Arrondir un prix au 5 centimes (× 20, arrondi, ÷ 20)', code: code, sim: s, expl: '<p>Il y a 20 pièces de 5 centimes dans 1 franc : on compte en « pièces de 5 ct » (× 20), on arrondit à l\'entier, puis on revient en francs (÷ 20).</p>', variantes: [{ titre: 'Avec ArrondirAu5Centimes (bibliothèque)', code: prog('Console.WriteLine(ArrondirAu5Centimes(12.37));', ['ArrondirAu5Centimes']) }], liens: lk(['lib-arrondir', 'strings-formats']) };
  });

  // nombre aléatoire pair / impair
  wrap('nombre-aleatoire', function (p, g) {
    if (!p.has('pair')) return g(p);
    var imp = /\bimpair/.test(p.s0), lo = Math.round(pick(p.min, 0)), hi = Math.round(pick(p.max, 100));
    var a = Math.ceil(lo / 2), b = Math.floor((hi - (imp ? 1 : 0)) / 2);
    var code = '// Nombre ' + (imp ? 'impair' : 'pair') + ' au hasard entre ' + lo + ' et ' + hi + ' : on tire un entier puis on le multiplie par 2' + (imp ? ' et on ajoute 1' : '') + '\nint nombre = Random.Shared.Next(' + a + ', ' + (b + 1) + ') * 2' + (imp ? ' + 1' : '') + ';\nConsole.WriteLine($"Nombre tiré : {nombre}");';
    var s = new Sim(); s.wl('Nombre tiré : ' + (s.rnd(a, b + 1) * 2 + (imp ? 1 : 0)));
    return { titre: 'Nombre ' + (imp ? 'impair' : 'pair') + ' au hasard', interp: 'Tirer un nombre ' + (imp ? 'impair' : 'pair') + ' au hasard entre ' + lo + ' et ' + hi, code: code, sim: s, expl: '<p>Un nombre × 2 est toujours pair (et + 1 le rend impair) : on tire donc la moitié de l\'intervalle puis on multiplie.</p>', variantes: [], liens: lk(['nombres-de-pile-face', 'operateurs-modulo']) };
  });

  // élément au hasard dans une List
  wrap('element-hasard', function (p, g) {
    if (!p.has('liste')) return g(p);
    var sp = collSpec(p); if (sp.type !== 'string') sp = { name: 'eleves', ex: EXV.eleves };
    var vals = sp.ex.slice(0, 5), t = sp.name;
    var code = '// Choisir un élément au hasard dans une List\nList<string> ' + t + ' = new List<string> { ' + vals.map(function (x) { return lit(x, 'string'); }).join(', ') + ' };\nint index = Random.Shared.Next(0, ' + t + '.Count); // de 0 à Count - 1\nConsole.WriteLine($"Tiré au sort : {' + t + '[index]}");';
    var s = new Sim(); s.wl('Tiré au sort : ' + vals[s.rnd(0, vals.length)]);
    return { titre: 'Élément au hasard d\'une List', interp: 'Tirer au sort un élément d\'une List<string> (' + t + ')', code: code, sim: s, expl: '<p>On tire un index entre 0 et <code>Count - 1</code> (Count est exclu par <code>Next</code>), puis on lit l\'élément.</p>', variantes: [], liens: lk(['nombres-element-hasard', 'listes-creer']) };
  });

  // pile ou face répété
  wrap('pile-face', function (p, g) {
    var n = pick(p.count, p.countN);
    if (!n || n < 2) return g(p);
    n = clampN(n, 2, 100000, 100);
    var code = '// ' + n + ' lancers de pièce : on compte les piles et les faces\nint piles = 0;\nint faces = 0;\nfor (int i = 0; i < ' + n + '; i++)\n{\n    if (Random.Shared.Next(0, 2) == 0)\n    {\n        piles++;\n    }\n    else\n    {\n        faces++;\n    }\n}\nConsole.WriteLine($"Pile : {piles} fois, face : {faces} fois");\nConsole.WriteLine($"Pourcentage de pile : {(double)piles / ' + n + ' * 100:F1} %");';
    var s = new Sim(), pi = 0; for (var i = 0; i < n; i++) if (s.rnd(0, 2) === 0) pi++;
    s.wl('Pile : ' + pi + ' fois, face : ' + (n - pi) + ' fois').wl('Pourcentage de pile : ' + ff(pi / n * 100, 'F1') + ' %');
    return { titre: n + ' lancers de pièce', interp: 'Simuler ' + n + ' lancers de pièce et compter les piles et les faces', code: code, sim: s, expl: '<p>Une boucle de ' + n + ' tours, un tirage 0/1 à chaque tour et deux compteurs. Plus il y a de lancers, plus on se rapproche de 50 %.</p>', variantes: [], liens: lk(['nombres-de-pile-face', 'algos-classiques-compteur']) };
  });

  // Convert.ToInt32 visible dans le code principal
  wrap('conv-parse', function (p, g) {
    var x = g(p);
    x.code += '\n\n// Autre façon : Convert.ToInt32 (plante aussi si le texte n\'est pas un nombre)\nint autre = Convert.ToInt32("123");\nConsole.WriteLine(autre * 2);';
    x.sim.wl('246');
    return x;
  });

  // convertisseur de températures avec menu
  wrap('celsius', function (p, g) {
    if (!p.has('menu', 'switch', 'choix')) return g(p);
    var code = 'Console.WriteLine("1. Celsius → Fahrenheit");\nConsole.WriteLine("2. Fahrenheit → Celsius");\n' + readCode('choix', 'int', 'Ton choix : ', 1, 2).code + '\n' + readCode('temperature', 'double', 'Température : ').code + '\n\n' +
      'switch (choix)\n{\n    case 1:\n        Console.WriteLine($"{temperature} °C = {temperature * 9 / 5 + 32:F1} °F");\n        break;\n    case 2:\n        Console.WriteLine($"{temperature} °F = {(temperature - 32) * 5 / 9:F1} °C");\n        break;\n}';
    var s = new Sim(); s.wl('1. Celsius → Fahrenheit').wl('2. Fahrenheit → Celsius'); s.w('Ton choix : '); s.inp1('1'); s.w('Température : '); s.inp1('21,5'); s.wl(fd(21.5) + ' °C = ' + ff(21.5 * 9 / 5 + 32, 'F1') + ' °F');
    return { titre: 'Convertisseur de températures (menu)', interp: 'Convertisseur °C ↔ °F avec un menu et un switch', code: code, sim: s, expl: '<p>Le choix du menu (validé entre 1 et 2) sélectionne la formule dans le <code>switch</code>.</p>', variantes: [], liens: lk(['switch-menu', 'lib-celsius-fahrenheit']) };
  });

  // boucle infinie : touche d'arrêt
  wrap('while-true-break', function (p, g) {
    var m = /\b(?:tape|tapes|taper|ecrit|appuie sur|presse) (?:la touche |la lettre |le mot )?([a-z0-9]{1,8})\b(?! (?:un|une|des|le|la))/.exec(p.s0);
    if (!m || p.messages.length || /^(rien|un|une|des|sur|pour|le|la|les|quoi|q?u)$/.test(m[1]) && m[1] !== 'q') return g(p);
    var save = p.messages; p.messages = [m[1]]; var x = g(p); p.messages = save; return x;
  });
  tune('while-true-break', { bonus: function (p) { return (p.has('infinie') ? 2 : (p.has('boucle') ? 0 : -6)) + (/\bquand (?:on|il|l utilisateur) (?:tape|ecrit|appuie)|\b(?:tape|appuie sur) [a-z0-9]+ pour (?:arreter|quitter|sortir)|\bs arrete quand\b/.test(p.s0) ? 5 : 0); } });

  // fonctions : sujets supplémentaires (placés en premier)
  FN_TOPICS.unshift(
    { test: function (p) { return p.has('tableau', 'liste') && p.has('inverser', 'rebours'); }, name: 'InverserTableau', gen: function (p) {
      var T = collSpec(p).type, ex = T === 'char' ? "{ 'a', 'b', 'c' }" : T === 'string' ? '{ "un", "deux", "trois" }' : T === 'double' ? '{ 1.5, 2.5, 3.5 }' : '{ 1, 2, 3 }';
      return { code: '// Retourne un NOUVEAU tableau à l\'envers\n' + T + '[] InverserTableau(' + T + '[] tableau)\n{\n    ' + T + '[] inverse = new ' + T + '[tableau.Length];\n    for (int i = 0; i < tableau.Length; i++)\n    {\n        inverse[tableau.Length - 1 - i] = tableau[i];\n    }\n    return inverse;\n}',
        call: T + '[] valeurs = ' + ex + ';\n' + T + '[] envers = InverserTableau(valeurs);\nConsole.WriteLine(string.Join(" ", envers));', out: [T === 'char' ? 'c b a' : T === 'string' ? 'trois deux un' : T === 'double' ? '3,5 2,5 1,5' : '3 2 1'], what: 'retourne un tableau de ' + T + ' à l\'envers' };
    } },
    { test: function (p) { return p.has('tableau', 'liste') && p.has('afficher') && !p.has('max', 'min', 'somme', 'moyenne'); }, name: 'AfficherTableau', gen: function (p) {
      var T = collSpec(p).type;
      if (T === 'string') return { lib: 'AfficherTableauString', call: 'string[] prenoms = { "Léa", "Tom", "Zoé" };\nAfficherTableauString(prenoms);', out: ['[Léa] [Tom] [Zoé] '], what: 'affiche un tableau de string (void)' };
      if (T === 'double') return { lib: 'AfficherTableauDouble', call: 'double[] prix = { 2.5, 10 };\nAfficherTableauDouble(prix);', out: ['[2,50] [10,00] '], what: 'affiche un tableau de double (void)' };
      return { lib: 'AfficherTableau', call: 'int[] nombres = { 4, 8, 15 };\nAfficherTableau(nombres);', out: ['[4] [8] [15] '], what: 'affiche un tableau d\'entiers (void)' };
    } },
    { test: function (p) { return p.has('liste') && p.has('max', 'min'); }, name: 'MaximumListe', gen: function (p) {
      var mn = p.has('min') && !p.has('max'), nm = mn ? 'MinimumListe' : 'MaximumListe', op = mn ? '<' : '>';
      return { code: '// Retourne la ' + (mn ? 'plus petite' : 'plus grande') + ' valeur d\'une List<int>\nint ' + nm + '(List<int> liste)\n{\n    int resultat = liste[0];\n    foreach (int valeur in liste)\n    {\n        if (valeur ' + op + ' resultat)\n        {\n            resultat = valeur;\n        }\n    }\n    return resultat;\n}',
        call: 'List<int> nombres = new List<int> { 12, 47, 5 };\nConsole.WriteLine($"Résultat : {' + nm + '(nombres)}");', out: ['Résultat : ' + (mn ? 5 : 47)], what: 'retourne le ' + (mn ? 'minimum' : 'maximum') + ' d\'une List<int>' };
    } },
    { test: function (p) { return p.has('demander') && p.has('lettre', 'caractere'); }, name: 'GetLetterFromUser', gen: function () {
      return { lib: 'GetLetterFromUser', call: 'char lettre = GetLetterFromUser("Propose une lettre :");\nConsole.WriteLine($"Lettre : {lettre}");', inp: ['e'], out: ['Propose une lettre :', 'e', 'Lettre : E'], what: 'demande une lettre et la retourne (char)' };
    } },
    { test: function (p) { return /\b(?:retourne|renvoie|retourner|renvoyer)\w* (?:un |une )?(?:string|texte|chaine)\b/.test(p.s0); }, name: 'Saluer', gen: function () {
      return { code: '// Retourne un texte (string) construit à partir du paramètre\nstring Saluer(string prenom)\n{\n    return $"Bonjour {prenom} !";\n}', call: 'string message = Saluer("Léa");\nConsole.WriteLine(message);', out: ['Bonjour Léa !'], what: 'retourne un string' };
    } },
    { test: function (p) { return /\b(?:retourne|renvoie|retourner|renvoyer)\w* (?:un |une )?(?:bool|booleen|true|vrai)\b/.test(p.s0) && !p.has('premier', 'pair'); }, name: 'EstMajeur', gen: function () {
      return { code: '// Retourne true ou false (bool)\nbool EstMajeur(int age)\n{\n    return age >= 18;\n}', call: 'if (EstMajeur(20))\n{\n    Console.WriteLine("Majeur !");\n}\nConsole.WriteLine(EstMajeur(15));', out: ['Majeur !', 'False'], what: 'retourne un bool (true / false)' };
    } }
  );
  // les sujets « gen » sont transformés à la volée en sujets classiques
  wrap('fonction', function (p, g) {
    for (var i = 0; i < FN_TOPICS.length; i++) {
      var tp = FN_TOPICS[i];
      if (!tp.gen) continue;
      if (!tp.test(p)) continue;
      var d = tp.gen(p);
      var save = FN_TOPICS.slice();
      FN_TOPICS.length = 0;
      FN_TOPICS.push({ test: function () { return true; }, name: d.lib || tp.name, lib: d.lib, code: d.code, call: d.call, out: d.out, inp: d.inp, what: d.what });
      try { return g(p); } finally { FN_TOPICS.length = 0; Array.prototype.push.apply(FN_TOPICS, save); }
    }
    return g(p);
  });

  tune('celsius', { bonus: function (p) { return p.has('menu', 'switch') ? 6 : 0; } });
  tune('saisie-int', { bonus: function (p) { var sj = subj(p, 'int'); return (sj.type === 'int' ? 2 : -5) + (p.min != null && p.max != null ? -1 : 0) + (p.countN > 1 ? -4 : 0) + (/\btryparse\b/.test(p.s) ? 5 : 0); } });
  tune('ticket-caisse', { no: { liste: 7, indefini: 8 } });
  tune('lettre-dans-mot', { no: { compter: 9, occurrence: 9, voyelle: 6 } });
  tune('fn-tableau', { no: { inverser: 8, rebours: 8, afficher: 6, max: 8, min: 8, somme: 8, moyenne: 8, trier: 8 } });
  tune('switch-lettre', { rxw: 14 });
  tune('decouper-fonctions', { rxw: 15 });
  tune('mdp-cache', { rxw: 9 });
  tune('touche', { no: { infinie: 6, readkey: 0 } });
  tune('sans-doublon', { bonus: function (p) { return p.has('hasard', 'tirage', 'loto') || /\btirer|\btirage/.test(p.s0) ? 0 : -9; } });


  /* ---------------------------------------------------------
     5.16 Composition « saisie + condition » et « saisie + traitement de texte »
     --------------------------------------------------------- */
  // condition implicite écrite en mots
  function implicitCond(p, sj) {
    var s = p.s0;
    if (p.cmpOp && !p.cmpImplicit) return /\bsuffisant\w*|\binsuffisant/.test(s) ? { op: p.cmpOp, val: p.cmpVal, t: 'Suffisant !', e: 'Insuffisant...' } : { op: p.cmpOp, val: p.cmpVal };
    if (/\bsuffisant\w*|\binsuffisant/.test(s)) return { op: '>=', val: 4, t: 'Suffisant !', e: 'Insuffisant...' };
    if (p.cmpImplicit || /\bmajeur/.test(s)) return { op: '>=', val: 18, t: 'Majeur', e: 'Mineur' };
    if (/\bgele\b|\bgeler\b/.test(s)) return { op: '<', val: 0, t: 'Il gèle !', e: 'Il ne gèle pas.' };
    if (/\bnegatif\b/.test(s) && !/\bpositif/.test(s)) return { op: '<', val: 0, t: 'Négatif', e: 'Pas négatif' };
    if (/\bpositif\b/.test(s) && !/\bnegatif/.test(s)) return { op: '>', val: 0, t: 'Positif', e: 'Pas positif' };
    return null;
  }
  function condMsgs(p, c, sj) {
    var te = thenElse(p);
    var clean = function (m) {
      if (!m) return null;
      m = m.replace(/\s+(?:si|s'il|s il|quand|lorsque)\b.*$/i, '').trim();
      if (!m || /^(si|s'il|s il|c'est|cest|que|qu)\b/i.test(m) || fold(m).split(/\s+/).length > 6 || /\d/.test(m)) return null;
      return cap(m);
    };
    var t = clean(te[0]), e = clean(te[1]);
    var mg = /\b(?:afficher|affiche|ecrire|ecrit|dire|dis|montrer)\s+([a-z' ]+?)\s+(?:si|s il|quand)\b/.exec(p.n1);
    if (!t && mg) t = clean(p.orig.substr(mg.index + mg[0].indexOf(mg[1]), mg[1].length));
    if (!t) t = c.t || (/\bgagne/.test(p.s0) ? 'Gagné !' : /\bamende\b/.test(p.s0) ? 'Amende !' : 'Oui');
    if (!e) e = c.e || (t === 'Gagné !' ? 'Perdu...' : t === 'Amende !' ? 'Pas d\'amende.' : t === 'Oui' ? 'Non' : 'Non');
    return [t, e];
  }
  add({
    id: 'saisie-condition', fam: 'Conditions', kw: { cond: 8, demander: 4, si: 2 }, must: ['cond si', 'demander'],
    no: { tableau: 6, liste: 6, pair: 9, premier: 9, bissextile: 9, division: 7, voyelle: 6, palindrome: 9, mdp: 4, max: 6, min: 6, lettre: 3, caractere: 3, moyenne: 6, indefini: 6 },
    bonus: function (p) { var c = implicitCond(p, subj(p, 'int')); return c ? 3 : -30; },
    gen: function (p) {
      var sj = subj(p, 'int'), c = implicitCond(p, sj);
      if (!c) return null;
      if (/\bsuffisant/.test(p.s0) && !sj.info) sj = subj(Object.assign(Object.create(Params.prototype), p, { subject: 'note' }), 'double');
      if (c.val === 18 && !sj.info) sj = { name: 'age', type: 'int', q: NOMS.age[2], info: NOMS.age, key: 'age' };
      if (/\bgele/.test(p.s0) && sj.key !== 'temperature') sj = { name: 'temperature', type: 'double', q: NOMS.temperature[2], info: NOMS.temperature, key: 'temperature' };
      var T = sj.type === 'double' || c.val % 1 !== 0 ? 'double' : 'int';
      if (sj.type === 'string' || sj.type === 'char') return null;
      var v = sj.name, min = p.rangeKind === 'entre' || p.rangeKind === 'de' ? p.min : null, max = p.rangeKind === 'entre' || p.rangeKind === 'de' ? p.max : null;
      if (sj.key === 'note' && min == null) { min = 1; max = 6; }
      var q = sj.info && sj.info[0] === v ? sj.info[2] : (T === 'double' ? 'Entre un nombre : ' : 'Entre un nombre entier : ');
      if (sj.key === 'note' && min === 1 && max === 6) q = 'Entre ta note (1 à 6) : ';
      var rc = readCode(v, T, q, min, max);
      var m = condMsgs(p, c, sj);
      var cond = v + ' ' + c.op + ' ' + lit(c.val, T);
      var code = '// 1) Saisie validée' + (min != null ? ' (entre ' + fv(min, T) + ' et ' + fv(max, T) + ')' : '') + '\n' + rc.code + '\n\n// 2) Condition : ' + v + ' ' + OPTXT[c.op] + ' ' + fv(c.val, T) + ' ?\nif (' + cond + ')\n{\n    Console.WriteLine("' + csq(m[0]) + '");\n}\nelse\n{\n    Console.WriteLine("' + csq(m[1]) + '");\n}';
      var x = pickTrue(c.op, c.val, T);
      if (min != null && x < min) x = min; if (max != null && x > max) x = max;
      if (!holds(x, c.op, c.val)) x = c.val;
      if (T === 'int') x = Math.round(x);
      var s = new Sim(), bad = min != null ? fv(max != null ? max + 1 : min - 1, T) : 'abc';
      var got = simRead(s, q, rc.err, [bad, fv(x, T)], T, rc.ok);
      s.wl(holds(got, c.op, c.val) ? m[0] : m[1]);
      return {
        titre: 'Saisie + condition : ' + v + ' ' + c.op + ' ' + fv(c.val, T), interp: 'Demander ' + v + ' (' + T + (min != null ? ', entre ' + fv(min, T) + ' et ' + fv(max, T) : '') + '), puis si ' + v + ' ' + OPTXT[c.op] + ' ' + fv(c.val, T) + ' afficher « ' + m[0] + ' », sinon « ' + m[1] + ' »',
        code: code, sim: s,
        expl: '<p>Deux étapes : 1) la <strong>saisie validée</strong> (<code>TryParse</code> en boucle' + (min != null ? ', avec les bornes' : '') + ') ; 2) la <strong>condition</strong> <code>' + esc(cond) + '</code> avec <code>if / else</code>. Les deux sont indépendantes : les bornes refusent les saisies impossibles, la condition donne le verdict.</p>',
        variantes: [{ titre: 'Verdict en une ligne (ternaire)', code: rc.code + '\nConsole.WriteLine(' + cond + ' ? "' + csq(m[0]) + '" : "' + csq(m[1]) + '");' }],
        liens: lk(['boucles-while-tryparse', 'conditions-if-else', 'operateurs-comparaison', min != null ? 'conversions-tryparse-bornes' : null])
      };
    }
  });

  // compter une lettre : la lettre vient de la phrase (« combien de a », « nombre de z »…)
  tune('compter-lettre', { must: ['lettre caractere compterlettre', 'compter occurrence compterlettre'], kw: { lettre: 4, compter: 4, occurrence: 4, phrase: 2, mot: 1, texte: 1, compterlettre: 9, demander: 1 } });
  tune('compter-mots', { no: { voyelle: 6, tableau: 4, lettre: 2, compterlettre: 12, indefini: 8 } });
  tune('saisie-texte', { no: { tableau: 5, liste: 5, nombre: 3, entier: 4, voyelle: 6, inverser: 6, rebours: 7, palindrome: 7, majuscule: 6, longueur: 6, compter: 5, mdp: 5, lettre: 2, remplacer: 5, split: 5, ouinon: 3, age: 3, chercher: 5, compterlettre: 9, indefini: 6 } });
  tune('saisie-double', { no: Object.assign({}, recipe('saisie-double').no, { cond: 6, celsius: 0 }) });
  tune('saisie-int', { no: Object.assign({}, recipe('saisie-int').no, { cond: 6 }) });
  tune('saisie-int-bornes', { no: Object.assign({}, recipe('saisie-int-bornes').no, { cond: 6 }) });
  tune('celsius', { no: { cond: 8, si: 3 } });
  tune('mention-note', { bonus: function (p) { return (p.has('mention') || /\bsuffisant|insuffisant\b/.test(p.s) ? 6 : -4) - (p.cmpOp ? 8 : 0) + (p.has('mention') ? 4 : 0); } });
  // la saisie d'un texte puis une action : les recettes de texte lisent déjà le texte → petit bonus
  RECIPES.forEach(function (r) {
    if (r.fam !== 'Texte' || !r.gen || r.rx) return;
    var b = r.bonus;
    r.bonus = function (p) { return (b ? b(p) : 0) + (p.has('demander') && /\b(?:demand\w*|lire|saisir|entrer|taper) (?:un|une|le|la|son|sa) (?:mot|phrase|texte|prenom)\b/.test(p.s0) ? 3 : 0); };
  });
  // compter-lettre : utiliser la lettre de la phrase et le bon nom de variable
  wrap('compter-lettre', function (p, g) {
    var L = p.countLetter;
    if (!L) return g(p);
    var v = p.has('phrase') ? 'phrase' : p.has('prenom') ? 'prenom' : /\btexte\b/.test(p.s0) ? 'texte' : 'mot';
    var EXL = { a: 'banane', e: 'Le chat mange une belle pomme', o: 'chocolat', z: 'pizza', i: 'informatique', s: 'saucisses', r: 'ordinateur' };
    var ex = v === 'prenom' ? 'Annabelle' : EXL[L] || 'abracadabra ' + L + L;
    var q = { phrase: 'Écris une phrase : ', mot: 'Entre un mot : ', prenom: 'Quel est ton prénom ? ', texte: 'Entre un texte : ' }[v];
    var code = '// Compte combien de fois la lettre \'' + L + '\' apparaît (majuscules comprises)\nConsole.Write("' + csq(q) + '");\nstring ' + v + ' = (Console.ReadLine() ?? "").Trim();\nwhile (' + v + ' == "")\n{\n    Console.Write("Tu n\'as rien écrit, recommence : ");\n    ' + v + ' = (Console.ReadLine() ?? "").Trim();\n}\n\n' +
      'int compteur = 0;\nforeach (char c in ' + v + '.ToLower()) // ToLower : \'' + L.toUpperCase() + '\' compte aussi\n{\n    if (c == \'' + L + '\')\n    {\n        compteur++;\n    }\n}\nConsole.WriteLine($"Il y a {compteur} \'' + L + '\' dans \\"{' + v + '}\\".");';
    var n = 0; ex.toLowerCase().split('').forEach(function (ch) { if (ch === L) n++; });
    var s = new Sim(); s.w(q); s.inp1(ex); s.wl('Il y a ' + n + " '" + L + "' dans \"" + ex + '".');
    return { titre: 'Compter la lettre \'' + L + '\' dans un ' + v, interp: 'Demander un ' + v + ' (texte non vide) et compter combien de fois la lettre « ' + L + ' » y apparaît', code: code, sim: s,
      expl: '<p>On lit <strong>un</strong> ' + v + ' (refusé s\'il est vide), puis on le parcourt lettre par lettre avec <code>foreach</code>. Le texte est mis en minuscules avec <code>ToLower()</code> pour compter aussi les « ' + L.toUpperCase() + ' ». Un <code>char</code> s\'écrit entre apostrophes : <code>\'' + L + '\'</code>.</p>',
      variantes: [{ titre: 'Avec la fonction CompterLettre (bibliothèque)', code: prog('Console.Write("' + csq(q) + '");\nstring ' + v + ' = Console.ReadLine() ?? "";\nConsole.WriteLine($"Il y a {CompterLettre(' + v + ', \'' + L + '\')} \'' + L + '\'.");', ['CompterLettre']) }],
      liens: lk(['boucles-avance-foreach-string', 'algos-classiques-occurrences', 'CompterLettre']) };
  });
  // « demander un mot et dire s'il contient la lettre x » : le mot est saisi, la lettre vient de la phrase
  wrap('lettre-dans-mot', function (p, g) {
    var ml = /\b(?:lettre|caractere) ([a-z])\b/.exec(p.s0);
    if (!(ml && /\b(?:demand\w*|lire|saisir|entrer|taper) (?:un|le) (?:mot|texte|prenom)\b/.test(p.s0))) return g(p);
    var L = ml[1];
    var code = 'Console.Write("Entre un mot : ");\nstring mot = (Console.ReadLine() ?? "").Trim().ToLower();\n\nif (mot.Contains(\'' + L + '\')) // Contains accepte un char\n{\n    Console.WriteLine($"Oui, \\"{mot}\\" contient la lettre ' + L + ' (position {mot.IndexOf(\'' + L + '\')}).");\n}\nelse\n{\n    Console.WriteLine($"Non, \\"{mot}\\" ne contient pas la lettre ' + L + '.");\n}';
    var ex = 'taxi', s = new Sim(); s.w('Entre un mot : '); s.inp1('Taxi');
    s.wl(ex.indexOf(L) >= 0 ? 'Oui, "' + ex + '" contient la lettre ' + L + ' (position ' + ex.indexOf(L) + ').' : 'Non, "' + ex + '" ne contient pas la lettre ' + L + '.');
    return { titre: 'Le mot contient-il la lettre ' + L + ' ?', interp: 'Demander un mot et vérifier s\'il contient la lettre « ' + L + ' » (Contains)', code: code, sim: s,
      expl: '<p><code>mot.Contains(\'' + L + '\')</code> répond true/false, <code>IndexOf</code> donne la position (-1 si absente). Le mot est mis en minuscules pour ignorer les majuscules.</p>', variantes: [], liens: lk(['string-methodes-contains', 'string-methodes-indexof']) };
  });

  /* ---------------------------------------------------------
     5.17 Hors sujet : la phrase doit parler de programmation
     --------------------------------------------------------- */
  // notions qui, à elles seules, ne suffisent pas à dire que la phrase parle de programmation
  var FAIBLES = { afficher: 1, ecran: 1, couleur: 1, jour: 1, mois: 1, note: 1, age: 1, prix: 1, question: 1, joueur: 1, score: 1, mot: 1, phrase: 1, lettre: 1, prenom: 1, taille: 1, vies: 1, exemple: 1, texte: 1, date: 1, choix: 1, objet: 1, nombre: 1, calcul: 1, on: 1 };
  var HORS_RX = /\b(?:html|css|php|python|java(?!script)|javascript|js|sql|excel|word|powerpoint|photoshop|minecraft|site web|site internet|page web|application mobile|appli mobile|recette|cuisine|gateau|poeme|poesie|chanson|histoire|blague|meteo|capitale|president|traduire|traduction|dissertation|resume|resumer|bonjour comment|comment ca va|qui es tu|ton nom|tu es qui|devoirs? de (?:francais|maths|histoire)|football|foot|film|serie|musique)\b/;
  CS.assistHorsSujet = function (p) {
    if (typeof p === 'string') p = new Params(p);
    // les corrections de mots courts (5 lettres ou moins) ne comptent pas comme preuve : « parle » ≠ « parse »
    var faibles = {}, k;
    (p.corrections || []).forEach(function (c) { if (c[0].length < 6) faibles[c[1]] = 1; });
    var cs = {};
    p.tokens.forEach(function (t) { if (!faibles[t]) conceptsOf(t).forEach(function (c) { cs[c] = 1; }); });
    ['cond', 'indefini', 'tailleuser', 'compterlettre'].forEach(function (c) { if (p.c[c]) cs[c] = 1; });
    for (k = 0; k < RECIPES.length; k++) if (RECIPES[k].rx && RECIPES[k].rx.test(p.s0) && !HORS_RX.test(p.s0)) return false;
    var forts = Object.keys(cs).filter(function (c) { return !FAIBLES[c]; });
    var codeWords = /\b(?:programme|programmer|code|coder|c#|csharp|console|variable|boucle|fonction|methode|tableau|tryparse|readline|writeline|int|double|string|char|bool|algorithme|algo|exercice|saisie|utilisateur|afficher|affiche|ecrire|ecris|ecrit|texte|fond|colorer|calculer|calcule|demander|demande)\b/.test(p.s0);
    if (HORS_RX.test(p.s0) && !/\b(?:en c|c#|csharp|console)\b/.test(p.s0) && !(/\bjeu\b/.test(p.s0) && forts.length)) return true;
    if (!forts.length && !codeWords) return true;
    return false;
  };


  /* =========================================================
     6. CS.assist : choisir les meilleures recettes
     ========================================================= */
  CS.assistExamples = [
    'je veux une boucle for qui tourne 7 fois', 'boucle de 10 à 1', 'compte de 2 en 2 jusqu\'à 20', 'demander un nombre entre 1 et 10', 'demande l\'âge de l\'utilisateur',
    'lire un nombre à virgule', 'un tableau de 5 entiers au hasard entre 1 et 50 et afficher le plus grand', 'demande 4 notes et calcule la moyenne', 'un menu avec 3 choix',
    'tant que l\'utilisateur ne tape pas oui', 'rejouer o/n', 'afficher bonjour en rouge', 'nombre aléatoire entre 1 et 6', 'liste de prénoms', 'vérifier si un nombre est pair',
    'inverser un mot', 'compter les voyelles d\'une phrase', 'si l\'âge est plus grand que 18 afficher majeur sinon mineur', 'switch sur le jour de la semaine', 'attendre 2 secondes',
    'effacer l\'écran', 'fonction qui calcule la TVA', 'tableau à 2 dimensions 3x3', 'nombre mystère', 'shifumi', 'pendu', 'table de multiplication de 7', 'triangle d\'étoiles de 5 lignes', 'dessiner un sapin de Noël de 9 lignes', 'un losange d\'étoiles', 'dessiner une barrière de 6 poteaux', 'demander une lettre parmi n, t ou b', 'calculer le prix d\'un abonnement à la salle de sport', 'fonction EstMajeur qui retourne un bool',
    'trier un tableau', 'calculatrice', 'ticket de caisse', 'mot de passe avec 3 essais', 'demander le prénom et l\'âge', 'lancer un dé 10 fois', 'tirer 6 nombres sans doublon entre 1 et 49',
    'aire d\'un cercle', 'convertir un texte en nombre', 'afficher 2 chiffres après la virgule', 'menu en boucle avec quitter', 'quiz de 3 questions', 'boucle while', 'do while', 'Euromillions'
  ];
  var LIBT = {
    'lib-afficher-ligne': 'AfficherLigne', 'lib-effacer-ecran': 'EffacerEcran', 'lib-attendre-touche': 'AttendreTouche', 'lib-arrondir': 'Arrondir2', 'lib-premiere-lettre-majuscule': 'MettrePremiereLettreEnMajuscule',
    'lib-jeux-rejouer': 'Modèle « Rejouer ? »', 'lib-jeux-menu': 'Modèle : menu en boucle', 'lib-jeux-nombre-mystere': 'Modèle : nombre mystère', 'lib-jeux-shifumi': 'Modèle : shifumi',
    'lib-jeux-pendu': 'Modèle : pendu', 'lib-jeux-euromillions': 'Modèle : Euromillions', 'lib-jeux-caisse': 'Modèle : caisse', 'lib-jeux-quiz': 'Modèle : quiz', 'lib-jeux-des': 'Modèle : duel de dés',
    'lib-jeux-combat': 'Modèle : combat', 'lib-afficher-ticket': 'AfficherTicket', 'lib-calculer-avec-verification': 'CalculerAvecVerification', 'lib-calculer-vitesse': 'CalculerVitesse',
    'lib-grille-2d': 'CreerGrille', 'lib-intro-depart': 'Program.cs de départ', 'lib-dessin-methode': 'Méthode pour dessiner une forme'
  };
  // lk amélioré : titres des fiches de la bibliothèque
  lk = function (ids) {
    var out = [];
    function push(t, l) { if (!out.some(function (o) { return o.lien === l; })) out.push({ titre: t, lien: l }); }
    ids.forEach(function (id) {
      if (!id) return;
      if (LIB[id]) return push('📚 ' + id + ' (bibliothèque)', '#' + LIB[id].id);
      if (/^lib-/.test(id)) {
        var t = LIBT[id];
        if (!t) for (var k in LIB) if (LIB[k].id === id) { t = k; break; }
        return push('📚 ' + (t || 'Bibliothèque') + ' (bibliothèque)', '#' + id);
      }
      if (/^ex-/.test(id) && TITRES[id]) return push('✏️ ' + TITRES[id], '#' + id);   // exercice corrigé
      if (TITRES[id]) push('📖 ' + TITRES[id], '#' + id);
    });
    return out;
  };

  function scoreRecipe(r, p) {
    var rxBonus = 0;
    if (r.rx) { if (!r.rx.test(p.s0) && !r.rx.test(p.s)) return -1; rxBonus = r.rxw || 8; }
    if (r.must) {
      for (var g = 0; g < r.must.length; g++) {
        var alts = r.must[g].split(' '), ok = false;
        for (var a = 0; a < alts.length; a++) if (p.c[alts[a]]) { ok = true; break; }
        if (!ok) return -1;
      }
    }
    var sc = 0, k;
    for (k in r.kw) if (p.c[k]) sc += r.kw[k];
    if (r.no) for (k in r.no) if (p.c[k]) sc -= r.no[k];
    if (r.bonus) sc += r.bonus(p);
    return sc + rxBonus;
  }

  /* ---------------------------------------------------------
     Règle « rien d'ignoré » : chaque notion importante de la phrase
     doit se retrouver dans le code produit, sinon la recette perd des
     points (et si elle gagne quand même, on le dit à l'élève).
     --------------------------------------------------------- */
  function hasNum(code, x) { return x != null && new RegExp('(^|[^0-9.])' + String(x).replace('.', '\\.') + '(?![0-9])').test(code); }
  var COVER = [
    ['char', 'le type char', function (p) { return /\bchars?\b|\bcaracteres?\b/.test(p.s0) || (/\blettres?\b/.test(p.s0) && p.has('tableau', 'liste', 'indefini', 'tailleuser')); }, /\bchar\b/, 5],
    ['string', 'le type string (textes)', function (p) { return /\bstrings?\b/.test(p.s0) || (p.has('tableau', 'liste') && /\b(mots|prenoms|textes|noms|villes|fruits)\b/.test(p.s0)); }, /\bstring\b/, 5],
    ['double', 'les nombres à virgule (double)', function (p) { return /\b(virgule|doubles?|decimal\w*|reels?)\b/.test(p.s0) && !/\bchiffres? apres la virgule|\bavec des virgules\b/.test(p.s0); }, /\bdouble\b|\bdecimal\b/, 5],
    ['bool', 'le type bool', function (p) { return /\bbool\w*|\bbooleen/.test(p.s0); }, /\bbool\b/, 5],
    ['int', 'les nombres entiers (int)', function (p) { return /\b(entiers?|int)\b/.test(p.s0); }, /\bint\b/, 3],
    ['indef', 'le nombre indéfini de valeurs', function (p) { return p.has('indefini') && collCtx(p); }, /List<|while \(true\)|!= 0\)|== ""|== "fin"|!= "|\bdo\b/, 5],
    ['taille', 'la taille choisie par l\'utilisateur', function (p) { return p.has('tailleuser'); }, /new \w+\[taille\]|new \w+\[n\]/, 5],
    ['hasard', 'le hasard', function (p) { return p.has('hasard'); }, /Random|PileOuFace|LancerDe|TirageSansDoublon|Melanger|NombreAleatoire|ElementAleatoire|Chance\(/, 4],
    ['saisie', 'la saisie par l\'utilisateur', function (p) { return p.has('demander'); }, /ReadLine|ReadKey|FromUser/, 4],
    ['tableau', 'le tableau', function (p) { return p.has('tableau'); }, /\[\]|\[,\]|List<|string\.Join|Split\(|ToCharArray/, 3],
    ['liste', 'la List', function (p) { return p.has('liste'); }, /List</, 4],
    ['somme', 'la somme', function (p) { return p.has('somme'); }, /somme|Somme|total|Total|\+=| \+ /, 3],
    ['moyenne', 'la moyenne', function (p) { return p.has('moyenne'); }, /moyenne|Moyenne/, 4],
    ['max', 'le plus grand', function (p) { return p.has('max'); }, /max|Max|plusLong|PlusGrand|plus grand|plus long/, 4],
    ['min', 'le plus petit', function (p) { return p.has('min'); }, /min|Min|plusCourt|plus petit|plus court/, 4],
    ['trier', 'le tri', function (p) { return p.has('trier'); }, /Sort|Trier|tri/i, 4],
    ['chercher', 'la recherche', function (p) { return p.has('chercher'); }, /Contains|IndexOf|cherche|position|StartsWith|EndsWith|==/, 3],
    ['inverser', 'l\'ordre inverse', function (p) { return p.has('inverser'); }, /Length - 1|Reverse|i--|Inverser|-= /, 3],
    ['supprimer', 'la suppression', function (p) { return p.has('supprimer'); }, /Remove|Clear|Trim|Replace|supprim|oublon/i, 3],
    ['majuscule', 'les majuscules', function (p) { return p.has('majuscule'); }, /ToUpper|ToLower|IsUpper/, 3],
    ['voyelle', 'les voyelles', function (p) { return p.has('voyelle'); }, /voyelle/i, 4],
    ['couleur', 'la couleur', function (p) { return p.has('couleur') && !!p.color; }, /ConsoleColor/, 3],
    ['attendre', 'la pause', function (p) { return p.has('attendre'); }, /Thread\.Sleep|ReadKey|ReadLine\(\);/, 3],
    ['pair', 'pair / impair', function (p) { return p.has('pair'); }, /% 2|\* 2|EstPair|EstImpair/, 3],
    ['doublon', 'les doublons', function (p) { return p.has('doublon'); }, /oublon|dejaTire|Contains|TirageSansDoublon/, 3],
    ['menu', 'le menu', function (p) { return p.has('menu'); }, /switch|1\. |1\)/, 3],
    ['fonction', 'la fonction', function (p) { return p.has('fonction'); }, /^(?:[\w<>\[\],]+|\([^)]*\))\s+[A-Z]\w*\s*\([^;]*\)\s*$/m, 5],
    ['switch', 'le switch', function (p) { return p.has('switch'); }, /\bswitch\b/, 4],
    ['foreach', 'foreach', function (p) { return p.has('foreach'); }, /\bforeach\b/, 3],
    ['dowhile', 'le do…while', function (p) { return p.has('dowhile'); }, /\bdo\b/, 3],
    ['si', 'la condition', function (p) { return (p.has('si') && /\bsi (?:l|le|la|les|un|une|son|sa|mon|ma|c|il|elle)\b/.test(p.s0)) || p.cmpImplicit; }, /\bif \(|\? |switch|while \(/, 4],
    ['bornes', 'les bornes', function (p) { return p.min != null && p.max != null && p.min !== p.max; }, function (code, p) { return hasNum(code, Math.round(p.min)) || hasNum(code, Math.round(p.min) * 10) || hasNum(code, p.min); }, 3],
    ['bornes2', 'la borne max', function (p) { return p.min != null && p.max != null && p.min !== p.max; }, function (code, p) { return hasNum(code, p.max) || hasNum(code, Math.round(p.max) + 1) || hasNum(code, Math.round(p.max) * 10 + 1) || hasNum(code, Math.round(p.max)); }, 3],
    ['cond', 'la condition demandée (« dit si… »)', function (p) { return p.has('cond'); }, /\bif \(|\? |switch|while \(/, 5],
    ['clettre', 'la lettre à compter', function (p) { return !!p.countLetter; }, function (code, p) { return code.indexOf("'" + p.countLetter + "'") >= 0; }, 6],
    ['pick', 'le choix d\'UN élément au hasard', function (p) { return PICK_RE.test(p.s0); }, /Next\(0, |ElementAleatoire/, 6],
    ['unmot', 'un seul mot (pas plusieurs)', function (p) { return !p.has('pendu', 'mystere', 'quiz') && /\b(?:un|le|son|ton|sa|une|ce) (?:mot|prenom|texte|phrase)\b/.test(p.s0) && !p.has('tableau', 'liste', 'indefini', 'tailleuser') && !/\b(?:mots|prenoms|textes|phrases)\b/.test(p.s0); }, function (code) { return !/string\[\]|List<string>/.test(code) || /Split\(/.test(code); }, 6],
    ['position', 'l\'élément demandé (sa position)', function (p) { return new RegExp('\\b' + ORD_RX + ' (?:element|case|valeur)\\b|\\b(?:afficher|affiche|modifier|supprimer|echanger) (?:le |la )?' + ORD_RX + '\\b').test(p.s0); }, /\[\d+\]|Count - 1\]|Length - 1\]|RemoveAt|Insert\(0|- 1\]/, 4],
    ['cmpcond', 'la comparaison', function (p) { return p.cmpOp && !p.cmpImplicit && p.has('cond'); }, function (code, p) { return code.indexOf(p.cmpOp + ' ' + String(p.cmpVal)) >= 0; }, 5],
    ['quantite', 'la quantité', function (p) { return p.countN > 2 && p.countN <= 1000 && (p.has('tableau', 'liste', 'hasard') || (p.countN > 3 && p.has('demander'))); }, function (code, p) { return hasNum(code, p.countN); }, 3]
  ];
  function coverage(p, code) {
    var miss = [], pen = 0;
    COVER.forEach(function (c) {
      var det = false;
      try { det = c[2](p); } catch (e) { det = false; }
      if (!det) return;
      var ok = typeof c[3] === 'function' ? c[3](code, p) : c[3].test(code);
      if (!ok) {
        var lab = c[1];
        if (c[0] === 'bornes' || c[0] === 'bornes2') lab = 'les bornes ' + fd(p.min) + ' et ' + fd(p.max);
        if (c[0] === 'quantite') lab = 'la quantité (' + p.countN + ')';
        if (miss.indexOf(lab) < 0) miss.push(lab);
        pen += c[4];
      }
    });
    return { miss: miss, pen: pen };
  }
  var SEUIL = 6;
  function finish(r, x, sc) {
    var sortie = x.sim ? x.sim.out() : (x.sortie || null);
    return {
      id: r.id, famille: r.fam, titre: x.titre, interpretation: x.interp, code: x.code, explication: x.expl,
      variantes: (x.variantes || []).slice(0, 3), sortieExemple: sortie, entrees: x.sim && sortie != null ? x.sim.inp.slice() : [],
      liens: (x.liens || []).slice(0, 6), score: Math.round(sc * 10) / 10
    };
  }
  CS.assist = function (texte, options) {
    options = options || {};
    var p = new Params(texte || '');
    if (CS.assistHorsSujet(p)) {
      return { compris: false, horsSujet: true, interpretation: 'Ta demande ne semble pas parler de programmation C# : je ne sais générer que du code du cours (boucles, saisies, tableaux, conditions…).', resultats: [], suggestions: suggest(p, []), corrections: p.corrections, nonPrisEnCompte: [] };
    }
    var scored = [];
    RECIPES.forEach(function (r) {
      var sc;
      try { sc = scoreRecipe(r, p); } catch (e) { sc = -1; }
      if (sc > 0) scored.push({ r: r, sc: sc });
    });
    scored.sort(function (a, b) { return b.sc - a.sc; });
    // on génère les meilleurs candidats, puis on retire des points à ceux qui ignorent une notion de la phrase
    var cands = [], codes = {}, max = options.max || 4;
    for (var i = 0; i < scored.length && cands.length < 10; i++) {
      var it = scored[i];
      if (it.sc < SEUIL) break;
      var x;
      try { x = it.r.gen(p); } catch (e) { if (options.debug) throw e; continue; }
      if (!x || !x.code || codes[x.code]) continue;
      codes[x.code] = 1;
      var cv = coverage(p, x.code);
      cands.push({ r: it.r, x: x, sc: it.sc, adj: it.sc - cv.pen, miss: cv.miss });
    }
    cands.sort(function (a, b) { return b.adj - a.adj || b.sc - a.sc; });
    var res = [], best = cands.length ? cands[0].adj : 0;
    for (var j = 0; j < cands.length && res.length < max; j++) {
      var c = cands[j];
      if (res.length && (c.adj < best * 0.7 || c.adj < SEUIL - 2)) break;
      var f = finish(c.r, c.x, c.adj);
      f.ignores = c.miss;
      res.push(f);
    }
    if (!res.length) {
      return { compris: false, interpretation: 'Je n\'ai pas compris la demande.', resultats: [], suggestions: suggest(p, scored), corrections: p.corrections, nonPrisEnCompte: [] };
    }
    var interp = res[0].interpretation + (res[0].ignores.length ? ' — ⚠️ Je n\'ai pas pris en compte : ' + res[0].ignores.join(', ') : '');
    return { compris: true, interpretation: interp, resultats: res, suggestions: res[0].ignores.length ? suggest(p, scored).slice(0, 3) : [], corrections: p.corrections, nonPrisEnCompte: res[0].ignores.slice() };
  };
  // propositions quand rien n'est compris : exemples qui partagent des mots avec la demande
  function suggest(p, scored) {
    var words = p.tokens.filter(function (w) { return w.length > 2 && !STOP[w]; });
    var ranked = CS.assistExamples.map(function (ex, i) {
      var f = fold(ex), sc = 0;
      words.forEach(function (w) { if (f.indexOf(w) >= 0) sc += 2; conceptsOf(w).forEach(function (c) { if (new Params(ex).c[c]) sc += 3; }); });
      return { ex: ex, sc: sc, i: i };
    }).sort(function (a, b) { return b.sc - a.sc || a.i - b.i; });
    var out = ranked.filter(function (r) { return r.sc > 0; }).slice(0, 5).map(function (r) { return r.ex; });
    var defs = ['je veux une boucle for qui tourne 7 fois', 'demander un nombre entre 1 et 10', 'un tableau de 5 entiers au hasard entre 1 et 50 et afficher le plus grand', 'si l\'âge est plus grand que 18 afficher majeur sinon mineur', 'nombre mystère'];
    for (var i = 0; out.length < 4 && i < defs.length; i++) if (out.indexOf(defs[i]) < 0) out.push(defs[i]);
    return out;
  }
  CS.assistRecipes = RECIPES.map(function (r) { return { id: r.id, famille: r.fam }; });
  CS._assistParams = function (t) { return new Params(t); };
})();
