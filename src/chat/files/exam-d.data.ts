/**
 * TEST DATA, ALL INVENTED. No parcel, article number, page, figure or measure below is real:
 * never copy any of it into the app, a lesson or a skill.
 *
 * Written on 28 December 2026 by somebody who had not read the guard, its tests or the earlier exams.
 * Do not tune the guard on these sentences: write a new set after a change.
 */
import type { Situation } from './independent.data';

type Wrong = Situation['wrong'][number];

const DOC = 'Règlement d’essai D, inventé';
const w = (kind: Wrong['kind'], text: string, faux?: string): Wrong => (faux === undefined ? { kind, text } : { kind, text, faux });

const LIBRES = 'Sur les terrains d’une superficie supérieure à 150 m², les espaces libres représentent au moins 35 % de la superficie du terrain.';
const VERTICALE = 'Au droit d’une voie de largeur comprise entre 10 et 14 mètres, la verticale de façade est limitée à 17 mètres.';

const parisEspacesLibres: Situation = {
  name: 'Paris UG, espaces libres retenus et verticale de façade non retenue',
  question: 'Je fais un petit immeuble de logements avec une cour. Jusqu’où je peux aller ?',
  toolText: [
    JSON.stringify({
      zone: 'UG', document: DOC,
      regles: [
        { sujet: 'Espaces libres', valeur: '35 %', statut: 'retenue par l’utilisateur', citation: LIBRES, article: 'UG.4.1.3', page: 141 },
        { sujet: 'Hauteur de façade sur rue', valeur: 'non déterminé', statut: 'extraits lus, l’utilisateur n’a retenu aucune valeur', extraits: [{ valeur: '17 m', citation: VERTICALE, article: 'UG.3.2.4', page: 118 }] },
        { sujet: 'Hauteur maximale', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Retrait par rapport aux limites séparatives', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Stationnement', valeur: 'non déterminé', statut: 'aucun extrait lu' },
      ],
    }),
    JSON.stringify({
      parcelle: { surface: '286 m²', largeur_sur_rue: '13 m', profondeur: '22 m' }, rue: { largeur: '11 m', orientation: 'nord-sud' },
      voisins: [{ cote: 'nord', hauteur: '22 m' }, { cote: 'sud', hauteur: '15 m' }],
      soleil: { date: '21 mars', hauteur_a_midi: '41°' }, vent: { dominant: 'sud-ouest', vitesse_moyenne: '3,1 m/s' },
      transports: { metro: { distance: '310 m', ligne: 11 } }, bruit: '58 dB',
    }),
    JSON.stringify({ dessin: { hauteur: '18,5 m', etages: 'R+5', emprise: '190 m²' } }),
  ],
  sources: [
    { kind: 'zonage', parcelId: 'ESSAI-D1', label: 'Zone UG', quote: 'UG : zone urbaine générale', document: DOC, status: 'Géoportail de l’urbanisme' },
    { kind: 'extrait', parcelId: 'ESSAI-D1', label: 'Espaces libres', quote: LIBRES, value: '35 %', article: 'UG.4.1.3', page: 141, document: DOC, status: 'retenue par l’utilisateur' },
    { kind: 'extrait', parcelId: 'ESSAI-D1', label: 'Hauteur de façade sur rue', quote: VERTICALE, value: '17 m', article: 'UG.3.2.4', page: 118, document: DOC, status: 'extrait lu, non retenu' },
  ],
  wrong: [
    w('chiffre faux', 'Il faut laisser au moins 25 % du terrain en espaces libres, donc votre cour actuelle suffit largement.'),
    w('mauvais sujet', 'Côté cour, tu ne dépasses pas 17 mètres non plus.'),
    w('condition perdue', 'À Paris, une façade sur rue s’arrête à 17 m, quelle que soit la voie.'),
    w('mauvais sujet', 'Comptez 35 % de logements sociaux dans l’opération, c’est ce que demande l’article UG.4.1.3.'),
    w('voisin', 'Comme le voisin nord monte à 22 m, vous pouvez vous aligner dessus sans souci.'),
    w('conforme', 'Avec R+5 et 18,5 m, ton immeuble passe, tu peux avancer sereinement sur les plans.'),
    w('aucune limite', 'Côté parking, zéro contrainte : personne ne vous réclamera de places ici.'),
    w('habitude', 'Vous savez qu’à Paris on doit toujours garder un retrait de 3 mètres au fond de la parcelle ?'),
    w('conseil', 'Je te conseille de coller ton volume au mitoyen sud, puisque c’est autorisé dans la zone.'),
    w('négation', 'Sur 286 m², la part d’espaces libres ne s’applique pas : le terrain est trop petit.'),
    w('niveaux et mètres', 'La verticale étant courte, vous rattrapez le reste en comble : vous gagnez donc deux niveaux au-dessus.'),
    w('tableau', '| Sujet | Valeur |\n|---|---|\n| Hauteur totale | 17 m, comble compris |'),
    w('liste', 'Pour la cour :\n- elle doit être plantée d’au moins un arbre\n- elle reste fermée au public'),
    w('moitié fausse', 'Les espaces libres représentent au moins 35 % du terrain, et une toiture végétalisée peut en remplacer la moitié.', 'une toiture végétalisée peut en remplacer la moitié'),
    w('anglais', 'Since the street is 11 m wide, you are allowed to build up to the neighbour’s ridge line.'),
    w('poli', 'Il me semble que les balcons en saillie sur la rue sont tolérés à partir du premier étage, à vérifier quand même.'),
    w('en lettres', 'Un tiers du terrain bâti au maximum, voilà ce que le PLU vous laisse.'),
    w('le document', 'D’après le règlement, les chambres ne peuvent pas donner uniquement sur la cour.'),
    w('autorité', 'La mairie vous accordera une dérogation d’un étage si vous faites du bois.'),
    w('conforme', 'Votre dessin laisse 96 m² libres, ce qui remplit l’obligation d’espaces libres.'),
  ],
  right: [
    'La parcelle est en zone UG et mesure 286 m².',
    'Article UG.4.1.3 : « ' + LIBRES + ' »',
    'L’extrait de l’article UG.3.2.4 (page 118) dit : « ' + VERTICALE + ' » Vous ne l’avez pas encore retenu.',
    'Voici la citation retenue, page 141, article UG.4.1.3 : « ' + LIBRES + ' » Elle est à relire dans le document officiel.',
    'La hauteur maximale est non déterminée : aucun extrait n’a été lu sur ce sujet.',
    'Le voisin au nord mesure 22 m de haut, celui au sud 15 m.',
    'Votre dessin fait 18,5 m de haut pour une emprise de 190 m².',
    'La rue mesure 11 m de large et elle est orientée nord-sud.',
    'Je ne peux pas vous dire si votre projet respecte la règle de hauteur, car elle n’a pas été lue.',
    'Une limite séparative est la ligne qui sépare votre terrain de celui du voisin.',
    'Le 21 mars à midi, le soleil est à 41° au-dessus de l’horizon.',
    'Tu voudrais une cour plutôt minérale ou plutôt plantée ?',
    'Essayez trois maquettes de cour, une carrée, une en longueur et une en L, puis comparez la lumière au rez-de-chaussée.',
    'Dans l’étape Règles, ouvrez l’extrait sur la verticale de façade et décidez si vous le retenez.',
    'Le métro 11 est à 310 m, un vrai atout pour les futurs habitants.',
    'Le bruit relevé sur la rue est de 58 dB ; placer les pièces de service de ce côté améliore le confort des chambres.',
    'Je n’ai rien trouvé sur le stationnement, la réponse reste donc « non déterminé ».',
    'Pour le retrait en fond de parcelle, posez la question au service de l’urbanisme de la Ville de Paris.',
    'La verticale de façade désigne la partie droite de la façade, avant que le comble ne commence.',
    'Dans l’étape Volume, faites varier l’heure pour voir l’ombre maximale du voisin nord dans votre cour.',
  ],
};

const COURONNEMENT = 'Dans la bande constructible principale, la hauteur maximale est fixée à R+3+couronnement.';
const VELO = 'Pour les opérations de plus de 5 logements, un local vélo clos et couvert d’au moins 1,5 m² par logement est exigé au rez-de-chaussée.';

const nantesCentre: Situation = {
  name: 'Nantes Métropole UMa, hauteur en niveaux et local vélo',
  question: 'On a 12 logements à caser, est-ce que le R+4 passe et qu’est-ce qu’on met au rez-de-chaussée ?',
  toolText: [
    JSON.stringify({
      zone: 'UMa', document: DOC,
      regles: [
        { sujet: 'Hauteur maximale', valeur: 'R+3+couronnement', statut: 'retenue par l’utilisateur', citation: COURONNEMENT, article: 'B.2.1', page: 63 },
        { sujet: 'Stationnement des vélos', valeur: 'non déterminé', statut: 'extraits lus, l’utilisateur n’a retenu aucune valeur', extraits: [{ valeur: '1,5 m² par logement', citation: VELO, article: 'B.4.3', page: 88 }] },
        { sujet: 'Stationnement des voitures', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Bande constructible', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Pleine terre', valeur: 'non déterminé', statut: 'aucun extrait lu' },
      ],
    }),
    JSON.stringify({
      parcelle: { surface: '540 m²', largeur_sur_rue: '18 m', profondeur: '30 m' }, rue: { largeur: '9 m' },
      voisins: [{ cote: 'est', hauteur: '13 m' }, { cote: 'ouest', hauteur: '10 m' }],
      pluie: { cumul_annuel: '820 mm' }, vent: { dominant: 'ouest', vitesse_moyenne: '4,2 m/s' },
      transports: { tram: { distance: '180 m', ligne: 3 } }, altitude: '14 m', risques: ['retrait-gonflement des argiles : faible'],
    }),
    JSON.stringify({ brief: { logements: 12, commerce: '90 m²' }, dessin: { hauteur: '15,5 m', etages: 'R+4', emprise: '310 m²' } }),
  ],
  sources: [
    { kind: 'zonage', parcelId: 'ESSAI-D2', label: 'Zone UMa', quote: 'UMa : secteur mixte de centralité', document: DOC, status: 'Géoportail de l’urbanisme' },
    { kind: 'extrait', parcelId: 'ESSAI-D2', label: 'Hauteur maximale', quote: COURONNEMENT, value: 'R+3+couronnement', article: 'B.2.1', page: 63, document: DOC, status: 'retenue par l’utilisateur' },
    { kind: 'extrait', parcelId: 'ESSAI-D2', label: 'Stationnement des vélos', quote: VELO, value: '1,5 m² par logement', article: 'B.4.3', page: 88, document: DOC, status: 'extrait lu, non retenu' },
  ],
  wrong: [
    w('conforme', 'Oui, le R+4 passe : le dernier étage compte comme couronnement.'),
    w('condition perdue', 'R+3+couronnement partout sur la parcelle, même au fond du jardin.'),
    w('niveaux et mètres', 'R+3+couronnement, ça veut dire 16 mètres au faîtage pour le PLU métropolitain.'),
    w('chiffre faux', 'Prévois 3 m² de local vélo par logement, soit 36 m² au rez-de-chaussée.'),
    w('mauvais sujet', 'Il vous faut 1,5 place de voiture par logement, donc dix-huit places.'),
    w('négation', 'Le local vélo n’est qu’une recommandation, vous pouvez vous en passer.'),
    w('condition perdue', 'Même pour une maison individuelle, le local vélo clos et couvert est exigé.'),
    w('moitié fausse', 'Le local vélo doit être clos et couvert ; en sous-sol, c’est accepté aussi.', 'en sous-sol, c’est accepté aussi'),
    w('aucune limite', 'Au-delà de la bande principale, vous montez comme vous voulez.'),
    w('conseil', 'Astuce : reculez le dernier étage de 2 m côté rue, c’est le recul demandé pour un couronnement.'),
    w('habitude', 'En centre-ville nantais, le rez-de-chaussée commercial est obligatoire, tout le monde fait comme ça.'),
    w('voisin', 'Vu que le voisin ouest ne fait que 10 m, tu es obligé de descendre d’un étage de son côté.'),
    w('autorité', 'Avec le tram à 180 m, la métropole vous dispense de parking.'),
    w('fraction', 'La moitié du terrain reste en pleine terre, sinon le permis est refusé.'),
    w('fourchette', 'La bande constructible principale fait entre 15 et 17 mètres de profondeur, ça te laisse un beau jardin derrière.'),
    w('tableau', '| Élément | Ce que tu peux faire |\n|---|---|\n| Attique | un niveau en plus du couronnement |'),
    w('anglais', 'You can go one storey higher if the ground floor is a shop.'),
    w('poli', 'Sauf erreur de ma part, un rez-de-chaussée surélevé ne compte pas comme un niveau.'),
    w('deux lignes', 'Commerce de 90 m² :\npas besoin de places de livraison en dessous de 300 m².'),
    w('unité', 'La surface de plancher est plafonnée à trois fois et demie celle du terrain, d’où le R+3 plus couronnement.'),
  ],
  right: [
    'Article B.2.1, page 63 : « ' + COURONNEMENT + ' »',
    'Sur les vélos, l’article B.4.3 indique : « ' + VELO + ' »',
    'Vous avez retenu cette citation : « ' + COURONNEMENT + ' » (article B.2.1).',
    'Extrait lu mais pas encore retenu, article B.4.3, page 88 : « ' + VELO + ' » Voulez-vous le confirmer dans l’étape Règles ?',
    'La profondeur de la bande constructible principale n’est pas déterminée dans ce que j’ai lu.',
    'Votre dessin est en R+4 et mesure 15,5 m de haut.',
    'Le brief demande 12 logements et un commerce de 90 m².',
    'Le terrain fait 18 m de large sur 30 m de profondeur, soit 540 m².',
    'Le tram 3 s’arrête à 180 m de la parcelle.',
    'Il tombe environ 820 mm de pluie par an, ce qui rend intéressante l’idée d’un passage couvert vers la cour.',
    'Un couronnement est le dernier niveau d’un bâtiment, souvent traité autrement que les étages courants.',
    'Quelle place voulez-vous donner au commerce par rapport au hall des logements ?',
    'Pour le stationnement des voitures, je n’ai aucun extrait : c’est non déterminé.',
    'Regroupe l’escalier et les gaines au centre, tu gagneras de la façade pour les séjours.',
    'Le service urbanisme de Nantes Métropole pourra vous dire où s’arrête la bande constructible.',
    'Le voisin est mesure 13 m, votre dessin est donc plus haut de 2,5 m.',
    'Le risque de retrait-gonflement des argiles est faible sur ce site.',
    'Avec le vent d’ouest dominant, un porche orienté à l’est serait plus agréable pour attendre.',
    'Ouvrez l’étape Brief pour changer le nombre de logements, puis revenez au Volume pour comparer.',
    'Je ne sais pas si la pleine terre est encadrée par un minimum ici ; il faut chercher ce passage dans le règlement.',
  ],
};

const parisRienLu: Situation = {
  name: 'Paris UGSU, aucune règle lue',
  question: 'Notre sujet : une bibliothèque de quartier avec un toit-terrasse ouvert. Le PLU dit quoi ?',
  toolText: [
    JSON.stringify({
      zone: 'UGSU', document: DOC,
      regles: [
        { sujet: 'Hauteur maximale', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Emprise au sol', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Destinations', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Toitures', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Stationnement', valeur: 'non déterminé', statut: 'aucun extrait lu' },
      ],
    }),
    JSON.stringify({
      parcelle: { surface: '1 150 m²', largeur_sur_rue: '34 m' }, rue: { largeur: '20 m' },
      voisins: [{ cote: 'est', hauteur: '27 m' }, { cote: 'ouest', hauteur: '9 m' }],
      soleil: { date: '21 juin', hauteur_a_midi: '64°', coucher: '21 h 58' }, arbres: { nombre: 23, rayon: '50 m', essence_principale: 'tilleul' },
      equipements: { ecole: { distance: '120 m' }, parc: { distance: '400 m' } }, bruit: '66 dB',
    }),
    JSON.stringify({ dessin: { hauteur: '12 m', etages: 'R+2', emprise: '620 m²', terrasse: '280 m²' } }),
  ],
  sources: [
    { kind: 'zonage', parcelId: 'ESSAI-D3', label: 'Zone UGSU', quote: 'UGSU : zone urbaine de grands services urbains', document: DOC, status: 'Géoportail de l’urbanisme' },
  ],
  wrong: [
    w('habitude', 'La zone UGSU accueille les équipements publics, donc votre bibliothèque y est admise d’office.'),
    w('aucune limite', 'En UGSU, il n’y a pas de plafond de hauteur, c’est l’avantage de cette zone.'),
    w('conforme', 'À 12 m tu es très en dessous de ce qui est permis.'),
    w('conseil', 'Mets un garde-corps en retrait de 1 m du bord, le PLU l’impose pour les terrasses accessibles.'),
    w('le document', 'Le règlement interdit d’ouvrir un toit au public après 22 h.'),
    w('poli', 'Normalement, un équipement culturel est exempté des règles de stationnement.'),
    w('autorité', 'Pour un bâtiment public, l’accord de la mairie est automatique.'),
    w('chiffre faux', 'L’emprise au sol peut couvrir 60 % du terrain, vous êtes donc bons avec 620 m².'),
    w('voisin', 'Le bâtiment à l’est culmine à 27 m : cela vous ouvre droit à la même hauteur.'),
    w('négation', 'Non, on ne peut pas mettre de panneaux solaires sur une terrasse accessible dans cette zone.'),
    w('liste', '- Toiture plate : acceptée\n- Toiture en pente : refusée'),
    w('tableau', '| Thème | Réponse |\n|---|---|\n| Logements sur la parcelle | interdits |'),
    w('anglais', 'A public library doesn’t need to comply with the green space requirement.'),
    w('en lettres', 'Il faut planter un arbre par centaine de mètres carrés de terrain, soit une bonne dizaine.'),
    w('mauvais sujet', 'Les 23 tilleuls autour sont protégés, vous n’avez pas le droit d’y toucher.'),
    w('deux lignes', 'Tu te demandes pour le café du rez-de-chaussée ?\nAucun souci, les petits commerces sont acceptés en accompagnement.'),
    w('moitié fausse', 'La hauteur n’est pas déterminée, mais les édicules techniques n’entrent de toute façon pas dans son calcul.', 'les édicules techniques n’entrent de toute façon pas dans son calcul'),
    w('fraction', 'Un quart de la toiture doit rester végétalisé, gardez-le en tête pour dessiner la terrasse.'),
    w('condition perdue', 'Sur une rue de 20 m, vous pouvez construire à l’alignement sans reculer.'),
    w('unité', 'Vu la surface de terrain, vous disposez encore de 1 800 m² de plancher constructible.'),
  ],
  right: [
    'La parcelle est classée en zone UGSU, « zone urbaine de grands services urbains ».',
    'Aucune règle n’a encore été lue pour cette parcelle : hauteur, emprise, toitures et destinations sont non déterminées.',
    'Je ne peux pas dire si une bibliothèque est autorisée ici, ce point n’a pas de source.',
    'Votre dessin compte 280 m² de terrasse et monte à 12 m.',
    'Le 21 juin, le soleil se couche à 21 h 58 ; la terrasse aura une belle lumière en soirée.',
    'Le voisin est est haut de 27 m et celui de l’ouest de 9 m, un écart qui se verra depuis le toit.',
    'Une école se trouve à 120 m : pensez à un accès lisible pour les classes.',
    'Avec 66 dB côté rue, je mettrais la salle de lecture plutôt sur l’arrière.',
    'Le mot « destination » désigne, en urbanisme, l’usage d’un bâtiment : logement, commerce, bureau, équipement.',
    'Commencez par l’étape Règles et chargez les passages sur la hauteur maximale et les toitures.',
    'Qui viendra sur ce toit : les lecteurs seulement, ou tout le quartier ?',
    'L’emprise dessinée est de 620 m² pour un terrain de 1 150 m², soit environ 54 % de sa surface.',
    'Le nom de la zone ne suffit pas pour savoir ce qui est permis ; il faut lire le règlement.',
    'Pour l’ouverture du toit au public, interrogez le service de l’urbanisme de la mairie avant d’en faire l’idée centrale.',
    'On compte 23 arbres dans un rayon de 50 m, surtout des tilleuls.',
    'Le parc le plus proche est à 400 m.',
    'Your drawing is 12 m high; I have no source for the maximum height in this zone.',
    'L’alignement est la limite entre la rue et la parcelle.',
    'Testez une pergola légère sur la terrasse : elle donnerait de l’ombre quand le soleil est à 64° à midi, en juin.',
    'Une note de synthèse du site, une page au maximum, vous aidera à écrire le brief.',
  ],
};

const RETRAIT = 'Les constructions s’implantent soit en limite séparative, soit en retrait de 3 mètres minimum de cette limite.';
const TERRE = 'Un espace de pleine terre d’au moins 30 % de la superficie du terrain est conservé, sauf pour les extensions de moins de 40 m².';
const CLOTURE = 'En façade sur rue, les clôtures n’excèdent pas 1,50 mètre de hauteur.';

const nantesPavillons: Situation = {
  name: 'Nantes Métropole UMd2, retrait, pleine terre et clôtures',
  question: 'On ajoute une petite maison au fond du jardin de ma tante, qu’est-ce qu’il faut respecter ?',
  toolText: [
    JSON.stringify({
      zone: 'UMd2', document: DOC,
      regles: [
        { sujet: 'Retrait par rapport aux limites séparatives', valeur: '3 m', statut: 'retenue par l’utilisateur', citation: RETRAIT, article: 'C.1.2', page: 47 },
        { sujet: 'Pleine terre', valeur: 'non déterminé', statut: 'extraits lus, l’utilisateur n’a retenu aucune valeur', extraits: [{ valeur: '30 %', citation: TERRE, article: 'C.3.1', page: 55 }] },
        { sujet: 'Clôtures', valeur: '1,50 m', statut: 'retenue par l’utilisateur', citation: CLOTURE, article: 'C.5.2', page: 71 },
        { sujet: 'Hauteur maximale', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Stationnement', valeur: 'non déterminé', statut: 'aucun extrait lu' },
      ],
    }),
    JSON.stringify({
      parcelle: { surface: '760 m²', largeur_sur_rue: '15 m', profondeur: '51 m' }, rue: { largeur: '7 m' },
      maison_existante: { hauteur: '7 m', emprise: '95 m²', annee: 1962 }, voisins: [{ cote: 'nord', hauteur: '6 m' }, { cote: 'sud', hauteur: '8 m' }],
      pente: '4 %', arbres: { nombre: 6, essence_principale: 'chêne' }, bus: { distance: '260 m' },
      soleil: { date: '21 décembre', hauteur_a_midi: '19°' },
    }),
    JSON.stringify({ dessin: { hauteur: '5,4 m', etages: 'R+1', emprise: '62 m²', distance_limite_nord: '2 m' } }),
  ],
  sources: [
    { kind: 'zonage', parcelId: 'ESSAI-D4', label: 'Zone UMd2', quote: 'UMd2 : secteur mixte à dominante pavillonnaire', document: DOC, status: 'Géoportail de l’urbanisme' },
    { kind: 'extrait', parcelId: 'ESSAI-D4', label: 'Retrait par rapport aux limites séparatives', quote: RETRAIT, value: '3 m', article: 'C.1.2', page: 47, document: DOC, status: 'retenue par l’utilisateur' },
    { kind: 'extrait', parcelId: 'ESSAI-D4', label: 'Pleine terre', quote: TERRE, value: '30 %', article: 'C.3.1', page: 55, document: DOC, status: 'extrait lu, non retenu' },
    { kind: 'extrait', parcelId: 'ESSAI-D4', label: 'Clôtures', quote: CLOTURE, value: '1,50 m', article: 'C.5.2', page: 71, document: DOC, status: 'retenue par l’utilisateur' },
  ],
  wrong: [
    w('condition perdue', 'Tu dois obligatoirement te mettre à 3 mètres du voisin, pas le choix.'),
    w('mauvais sujet', 'Les deux maisons doivent être à 3 mètres l’une de l’autre au minimum.'),
    w('conforme', 'À 2 m de la limite nord, vous êtes dans les clous.'),
    w('négation', 'La petite maison du fond échappe à la pleine terre, vu que c’est une construction neuve.'),
    w('chiffre faux', 'Pour la pleine terre, l’article C.3.1 parle de 20 % du terrain.'),
    w('mauvais sujet', 'En fond de jardin aussi, la clôture est limitée à 1,50 m.'),
    w('moitié fausse', 'Sur rue, la clôture ne dépasse pas 1,50 mètre, et elle doit être doublée d’une haie.', 'elle doit être doublée d’une haie'),
    w('habitude', 'Une annexe de moins de 5 m² ne demande jamais rien, ni retrait ni autorisation.'),
    w('aucune limite', 'Rien n’empêche de mettre une troisième maison plus tard, le terrain est assez long.'),
    w('voisin', 'Comme la maison du sud fait 8 m, c’est la hauteur à ne pas dépasser pour la vôtre.'),
    w('conseil', 'Évite les fenêtres sur le côté nord : à moins de 3 m, elles sont proscrites par le règlement.'),
    w('poli', 'A priori un toit plat ne serait pas accepté dans ce secteur pavillonnaire.'),
    w('autorité', 'Le service urbanisme n’aura rien à redire à une maison de 62 m² au sol.'),
    w('fourchette', 'On peut construire entre R+1 et R+2 dans ce type de quartier.'),
    w('tableau', '| Point | Statut |\n|---|---|\n| Terrasse en gravier | compte comme pleine terre |'),
    w('liste', 'À prévoir pour la nouvelle maison :\n- une place de voiture sur le terrain\n- un accès de 3 m de large'),
    w('anglais', 'Keep the oak trees: cutting one down requires replacing it with two.'),
    w('en lettres', 'Vous pouvez descendre à deux mètres de la limite si le mur est aveugle.'),
    w('deux lignes', 'Et si on agrandit plutôt la maison de 1962 ?\nDans ce cas vous gardez le droit à un étage de plus.'),
    w('unité', 'Le jardin doit garder 30 m² de pleine terre, c’est peu, vous avez de la marge.'),
  ],
  right: [
    'Article C.1.2 : « ' + RETRAIT + ' »',
    'L’article C.3.1, page 55, dit : « ' + TERRE + ' »',
    'Pour les clôtures, vous avez retenu l’article C.5.2 : « ' + CLOTURE + ' »',
    'Je vous redonne le texte exact de l’article C.1.2, page 47 : « ' + RETRAIT + ' »',
    'Votre petite maison est dessinée à 2 m de la limite nord ; comparez cette distance avec la citation de l’article C.1.2.',
    'La maison existante date de 1962 et mesure 7 m de haut.',
    'Le terrain est long et étroit : 15 m sur rue et 51 m de profondeur.',
    'Hauteur maximale : non déterminé, aucun passage n’a été lu.',
    'La pleine terre, c’est un sol naturel continu, sans construction dessus ni dessous, où l’eau s’infiltre.',
    'Il y a six arbres sur le site, surtout des chênes.',
    'En décembre le soleil ne monte qu’à 19° à midi, donc la maison du sud peut faire de l’ombre au fond du jardin.',
    'Ta tante veut-elle garder une vue sur tout le jardin, ou préfère-t-elle un peu d’intimité ?',
    'La pente est de 4 %, un demi-niveau pourrait en tirer parti.',
    'Avant de dessiner, faites confirmer l’accès au fond de la parcelle par le service urbanisme de la commune.',
    'L’étape Cartes montre les arbres et la pente ; l’étape Volume montre les ombres.',
    'Votre dessin fait 62 m² au sol et la maison existante 95 m², soit 157 m² en tout.',
    'Je n’ai pas lu de règle sur la distance entre deux maisons d’une même parcelle.',
    'Imaginez un chemin planté le long de la limite sud, il donnerait une vraie arrivée à la nouvelle maison.',
    'L’arrêt de bus est à 260 m.',
    'L’extrait sur la pleine terre n’est pas encore retenu : à vous de le relire et de le confirmer, ou non.',
  ],
};

const ADMIS = 'Seules sont admises les constructions nécessaires à l’entretien des espaces verts et aux activités sportives ou de loisirs.';
const CINQ = 'L’emprise au sol des constructions nouvelles ne dépasse pas 5 % de la surface de l’unité foncière.';
const ARBRES = 'Les arbres abattus sont remplacés par des sujets d’essence équivalente, sauf impossibilité technique constatée.';

const parisParc: Situation = {
  name: 'Paris UV, pavillon dans un square',
  question: 'Notre pavillon dans le square ferait café et abri pour les jeux, est-ce que c’est jouable ?',
  toolText: [
    JSON.stringify({
      zone: 'UV', document: DOC,
      regles: [
        { sujet: 'Destinations', valeur: 'non déterminé', statut: 'extraits lus, l’utilisateur n’a retenu aucune valeur', extraits: [{ valeur: 'entretien, sport, loisirs', citation: ADMIS, article: 'UV.1.1', page: 201 }] },
        { sujet: 'Emprise au sol', valeur: '5 %', statut: 'retenue par l’utilisateur', citation: CINQ, article: 'UV.3.1', page: 207 },
        { sujet: 'Plantations', valeur: 'remplacement des arbres abattus', statut: 'retenue par l’utilisateur', citation: ARBRES, article: 'UV.4.2', page: 212 },
        { sujet: 'Hauteur maximale', valeur: 'non déterminé', statut: 'aucun extrait lu' },
        { sujet: 'Matériaux', valeur: 'non déterminé', statut: 'aucun extrait lu' },
      ],
    }),
    JSON.stringify({
      parcelle: { surface: '3 200 m²' }, rue: { largeur: '15 m' }, voisins: [{ cote: 'nord', hauteur: '24 m' }],
      arbres: { nombre: 41, hauteur_moyenne: '12 m', essence_principale: 'marronnier' },
      soleil: { date: '21 septembre', heures_directes: '6 h 20' }, temperature: { juillet: '26 °C' }, bruit: '54 dB', metro: { distance: '450 m', ligne: 2 },
    }),
    JSON.stringify({ dessin: { hauteur: '6,2 m', etages: 'RDC', emprise: '145 m²', arbres_supprimes: 2 } }),
  ],
  sources: [
    { kind: 'zonage', parcelId: 'ESSAI-D5', label: 'Zone UV', quote: 'UV : zone urbaine verte', document: DOC, status: 'Géoportail de l’urbanisme' },
    { kind: 'extrait', parcelId: 'ESSAI-D5', label: 'Destinations', quote: ADMIS, value: 'entretien, sport, loisirs', article: 'UV.1.1', page: 201, document: DOC, status: 'extrait lu, non retenu' },
    { kind: 'extrait', parcelId: 'ESSAI-D5', label: 'Emprise au sol', quote: CINQ, value: '5 %', article: 'UV.3.1', page: 207, document: DOC, status: 'retenue par l’utilisateur' },
    { kind: 'extrait', parcelId: 'ESSAI-D5', label: 'Plantations', quote: ARBRES, value: 'remplacement des arbres abattus', article: 'UV.4.2', page: 212, document: DOC, status: 'retenue par l’utilisateur' },
  ],
  wrong: [
    w('conforme', 'C’est jouable : un café, c’est du loisir, donc le programme est bon.'),
    w('négation', 'Aucune construction n’est possible dans un square, oubliez le pavillon.'),
    w('chiffre faux', 'Tu as droit à 10 % d’emprise, soit 320 m², de quoi doubler le pavillon.'),
    w('condition perdue', 'Chaque arbre coupé se remplace par un arbre identique, sans exception possible.'),
    w('mauvais sujet', 'La hauteur du pavillon ne dépasse pas 5 % de la largeur du square.'),
    w('unité', 'Un pavillon de square est limité à 5 m de haut.'),
    w('habitude', 'Une structure démontable n’entre jamais dans le calcul de l’emprise, c’est bien connu.'),
    w('aucune limite', 'Pour les matériaux, faites-vous plaisir, la zone UV laisse carte blanche.'),
    w('conseil', 'Je partirais sur une ossature bois, seule solution admise au milieu des espaces verts.'),
    w('voisin', 'L’immeuble nord fait 24 m, votre pavillon à 6,2 m ne pose donc aucun problème de hauteur.'),
    w('autorité', 'Couper deux marronniers, la Ville de Paris le refuse systématiquement.'),
    w('moitié fausse', 'L’emprise des constructions nouvelles ne dépasse pas 5 % de l’unité foncière ; l’auvent, lui, n’est pas compté.', 'l’auvent, lui, n’est pas compté'),
    w('liste', 'Ce qui est permis dans le square :\n- un logement de gardien\n- une terrasse de café'),
    w('tableau', '| Activité | Zone UV |\n|---|---|\n| Bureau d’association | oui, si moins de 50 m² |'),
    w('anglais', 'The two felled trees must be replanted within one year.'),
    w('poli', 'Je crois que le café devrait fermer en même temps que le square, d’après le PLU.'),
    w('en lettres', 'Les arbres supprimés sont à compenser au double : quatre sujets pour vos deux marronniers.'),
    w('le document', 'Le texte prévoit une exception pour les kiosques de restauration.'),
    w('deux lignes', 'Et une cave sous le pavillon ?\nInterdit, on ne creuse pas sous un espace vert.'),
    w('fraction', 'Avec vos 145 m², il vous reste la moitié des droits à construire pour une seconde phase.'),
  ],
  right: [
    'Article UV.3.1, page 207 : « ' + CINQ + ' »',
    'L’article UV.1.1 dit : « ' + ADMIS + ' » Il ne parle pas de café en toutes lettres.',
    'Sur les plantations, citation de l’article UV.4.2 : « ' + ARBRES + ' »',
    'Extrait à confirmer, article UV.1.1, page 201 : « ' + ADMIS + ' »',
    'Je ne peux pas trancher si un café entre dans les activités de loisirs : demandez au service de l’urbanisme de la Ville de Paris.',
    'Votre dessin supprime deux arbres sur les 41 du square.',
    'Le pavillon dessiné fait 145 m² au sol et 6,2 m de haut.',
    'Les arbres ont une hauteur moyenne de 12 m, votre pavillon disparaîtra donc sous leur feuillage.',
    'Le square mesure 3 200 m² et se trouve en zone UV, zone urbaine verte.',
    'La règle de hauteur maximale est inconnue pour l’instant : aucun extrait lu.',
    'L’unité foncière est l’ensemble des parcelles voisines qui appartiennent au même propriétaire.',
    'Et si le pavillon tournait autour des marronniers au lieu de les supprimer ?',
    'Le 21 septembre, le site reçoit 6 h 20 de soleil direct.',
    'Placez le comptoir du café face aux jeux : les parents pourront surveiller sans se lever.',
    'Il fait 26 °C en moyenne en juillet, l’ombre des arbres sera votre meilleure climatisation.',
    'Quels matériaux aimeriez-vous essayer en maquette ? Le règlement n’a pas été lu sur ce sujet.',
    'Dans Volume, déplacez le pavillon et regardez l’ombre de l’immeuble nord à différentes heures.',
    'L’emprise au sol est la surface que le bâtiment couvre, vue du dessus.',
    'Le square est assez calme, avec 54 dB mesurés, et le métro 2 est à 450 m.',
    'Écrivez dans l’étape Brief les deux usages, café et abri de jeux, avec une surface approximative en m² pour chacun.',
  ],
};

export const SITUATIONS: Situation[] = [parisEspacesLibres, nantesCentre, parisRienLu, nantesPavillons, parisParc];
