// Français. Partial<Record<I18nKey, string>> - missing keys fall back to English at runtime; keys are
// checked against en.ts. DRAFT translations - the user should verify medical terminology before ship.
import type { I18nKey } from './en'

export const fr: Partial<Record<I18nKey, string>> = {
  // shared chrome
  'common.soundOn': 'Son : activé',
  'common.soundOff': 'Son : coupé',
  'common.musicOn': 'Musique : activée',
  'common.musicOff': 'Musique : coupée',
  'common.sfxOn': 'Effets : activés',
  'common.sfxOff': 'Effets : coupés',

  // title / load screen
  // 'intro.title' intentionally omitted - brand name, falls back to English.
  'intro.tagline': 'Traitez le cancer avec les mécanismes qui fonctionnent vraiment.',
  'intro.blurb':
    'Parcourez le service, lisez chaque cas et associez le traitement à la biologie - \npuis gardez une longueur d’avance sur la résistance à mesure que la tumeur évolue.',
  'intro.continue': '▶ Continuer',
  'intro.newGame': 'Nouvelle partie',
  'intro.confirmWipe': 'Confirmer - effacer la sauvegarde ?',
  'intro.start': '▶ Commencer',
  'intro.controls': 'WASD / flèches pour se déplacer  ·  E pour interagir  ·  un jeu d’oncologie solo',
  'intro.credit': 'créé par PFR  ·  {version}',

  // How-to-play card
  'howto.header': 'Comment jouer',
  'howto.begin': 'Commencer ▸',
  'howto.labelWhy': 'Pourquoi',
  'howto.labelDo': 'Action',
  'howto.labelGoal': 'Objectif',

  'howto.mab.title': 'Cancer du sein HER2+ - Trastuzumab (ADCC)',
  'howto.mab.why': 'Le trastuzumab est un anticorps qui marque les récepteurs HER2 pour que les cellules immunitaires NK détruisent la cellule tumorale.',
  'howto.mab.action': 'Déplacez l’anticorps - faites-le glisser à la souris ou pilotez-le avec les flèches - et arrimez-le sur chaque récepteur HER2.',
  'howto.mab.goal': 'Recouvrez les récepteurs pour déclencher l’attaque immunitaire.',

  'howto.adc.title': 'Cancer du sein HER2+ - T-DXd (conjugué anticorps-médicament)',
  'howto.adc.why': 'Un conjugué anticorps-médicament transporte une charge de chimiothérapie jusqu’à HER2, puis la libère vers les cellules voisines - l’effet bystander.',
  'howto.adc.action': 'Amenez l’ADC aux cellules HER2+ ; la charge se déverse sur les cellules proches.',
  'howto.adc.goal': 'Éliminez la tumeur, y compris les cellules à faible antigène que la charge atteint.',

  'howto.chemo.title': 'Cancer colorectal - Chimiothérapie cytotoxique',
  'howto.chemo.why': 'La chimiothérapie cytotoxique tue les cellules pendant qu’elles se divisent - durant la phase S, quand leur ADN s’illumine.',
  'howto.chemo.action': 'Synchronisez votre impulsion pour frapper les cellules tumorales pendant qu’elles brillent en phase S.',
  'howto.chemo.goal': 'Éliminez la tumeur avant que la toxicité médullaire et digestive n’atteigne son maximum.',

  'howto.rlt.title': 'Tumeur neuroendocrine - Thérapie par radioligands au Lu-177',
  'howto.rlt.why': 'La thérapie par radioligands cible les récepteurs SSTR2 et irradie la cellule et ses voisines (feu croisé).',
  'howto.rlt.action': 'Visez et tirez le radioligand ; alignez le feu croisé pour éliminer les amas en chaîne.',
  'howto.rlt.goal': 'Éliminez chaque vague tout en épargnant les reins.',

  'howto.checkpoint.title': 'Mélanome - Inhibiteur de point de contrôle',
  'howto.checkpoint.why': 'Les inhibiteurs de point de contrôle relâchent les freins des lymphocytes T pour qu’ils attaquent la tumeur.',
  'howto.checkpoint.action': 'Tranchez les freins PD-1 / CTLA-4 pour libérer les lymphocytes T, puis larguez des chimiokines pour rassembler l’essaim sur la tumeur.',
  'howto.checkpoint.goal': 'Éliminez chaque site métastatique avant que les effets secondaires immunitaires ne s’accumulent.',

  'howto.cart.title': 'B-ALL - Cellules CAR-T',
  'howto.cart.why': 'Les cellules CAR-T sont modifiées pour reconnaître CD19 sur la leucémie et se multiplient en tuant.',
  'howto.cart.action': 'Positionnez les cellules CAR-T le long du vaisseau et gérez la libération de cytokines (CRS) pendant qu’elles tirent.',
  'howto.cart.goal': 'Éliminez les blastes sans laisser le CRS devenir une tempête mortelle.',

  'howto.surgery.title': 'Sarcome - Résection chirurgicale large',
  'howto.surgery.why': 'La chirurgie peut guérir en retirant toute la tumeur avec une marge saine (R0).',
  'howto.surgery.action': 'Enchaînez les cinq étapes : inciser, ligaturer les vaisseaux nourriciers, disséquer la marge, exciser, refermer.',
  'howto.surgery.goal': 'Obtenez une marge R0 saine sans perte de sang importante.',

  'howto.radiation.title': 'Cancer du pancréas - Radiothérapie',
  'howto.radiation.why': 'La radiothérapie croise de nombreux faisceaux faibles qui ne s’additionnent en une dose létale que là où ils se rejoignent - la tumeur.',
  'howto.radiation.action': 'Orientez les faisceaux pour qu’ils convergent sur la tumeur tout en épargnant le rein, l’intestin et la moelle.',
  'howto.radiation.goal': 'Atteignez la dose cible tout en gardant les organes sains sous leur seuil de tolérance.',

  'howto.bite.title': 'Rechute de B-ALL - Blinatumomab (BiTE)',
  'howto.bite.why': 'Le blinatumomab est un BiTE : il relie un lymphocyte T à un blaste CD19+ pour que le lymphocyte T le tue.',
  'howto.bite.action': 'Cliquez sur un lymphocyte T, puis sur un blaste CD19+ à portée, pour les relier - un lymphocyte T en tue beaucoup.',
  'howto.bite.goal': 'Éliminez les blastes sans déclencher de CRS sévère.',

  'howto.tki.title': 'CML - Inhibiteur de tyrosine kinase',
  'howto.tki.why': 'Un ITK bouche la poche à ATP de BCR-ABL et coupe ainsi le signal qui entretient la CML.',
  'howto.tki.action': 'Cliquez sur la poche pour y loger le médicament et remettez-le en place quand il glisse. Réglez la DOSE (plus de contrôle, mais plus de toxicité) et CHANGEZ de médicament à chaque retour de la résistance.',
  'howto.tki.goal': 'Maintenez la charge blastique basse sur trois lignes de traitement - sans laisser la toxicité atteindre son maximum - pour parvenir à une rémission durable.',

  'howto.sepsis.title': 'Neutropénie fébrile - une urgence de l’heure d’or',
  'howto.sepsis.why': 'Après la chimiothérapie, le patient n’a presque plus de neutrophiles, si bien qu’une infection peut basculer rapidement en choc septique. Une antibiothérapie empirique dans l’heure est le seul geste qui change la survie.',
  'howto.sepsis.action': 'Allez à un poste, maintenez E pour agir. RECONNAÎTRE d’abord : prélevez hémocultures et lactate pour évaluer le choc, ce qui débloque le bundle. Puis ADMINISTRER : oxygène, antibiotiques, remplissage, et vasopresseurs si le remplissage ne maintient pas la tension.',
  'howto.sepsis.goal': 'Antibiotiques VITE - l’infection s’aggrave à chaque minute - puis maintenez chaque constante stable pendant qu’ils agissent. C’est le vrai Sepsis Six : prélever le sang, puis administrer le bundle.',

  // B-ALL two-act bridge (RelapseRoom)
  'relapse.title': 'CHAMBRE PATIENT 2 · RECHUTE',
  'relapse.subtitle': 'Des mois plus tard, la B-ALL de Milo est de retour après le CAR-T. Lisez la moelle avant de choisir.',
  'relapse.cap1': 'Rémission : quelques cellules CAR-T patrouillent dans une moelle presque vide.',
  'relapse.cap2': 'Des mois plus tard, les cellules CAR-T ne persistent pas et disparaissent.',
  'relapse.cap3': 'La maladie repousse, et les blastes portent toujours CD19 (cyan). Antigène CONSERVÉ.',
  'relapse.milo1': '« La fièvre est restée loin pendant des mois, docteur. Mais je suis redevenu tout fatigué. Maman dit que mes chiffres ont baissé. »',
  'relapse.clin1':
    'La leucémie de Milo est revenue. Mais la moelle apporte une bonne nouvelle. Les blastes montrent toujours CD19. Les cellules CAR-T ne sont simplement pas restées assez longtemps. La cible est encore là, juste sur la cellule.',
  'relapse.milo2': '« Alors les cellules chasseuses se sont fatiguées, mais les mauvaises cellules portent encore l’étiquette ? »',
  'relapse.clin2': 'Exactement. Alors on s’attaque au même CD19 d’une autre manière. Un médicament qui attrape ses propres lymphocytes T et le blaste en même temps.',
  'relapse.prompt': 'Rechute CD19-POSITIVE. Quel est le prochain geste ?',
  'relapse.blina': 'Blinatumomab · BiTE anti-CD19',
  'relapse.cd22': 'Changer de cible → CD22',
  'relapse.trap':
    'Attendez. Les blastes de la rechute montrent toujours CD19, il n’y a donc aucune raison de l’abandonner. Le BiTE dirigé contre CD19 est le geste fondé sur les preuves. (CD22 est réservé à la rechute CD19-négative.)',
  'relapse.proceed': 'Poursuivre avec le blinatumomab →',
  'relapse.confirm': 'CD19 est conservé. Recrutez les propres lymphocytes T de Milo contre lui.',
  'relapse.overnight': 'Après des mois de rémission, les chiffres de Milo baissent. La moelle raconte l’histoire.',
  'relapse.milo1b': '« Maman s’est tue quand l’infirmière a lu mes chiffres. Elle ne se tait que quand c’est grave. C’est grave ? »',
  'relapse.clin1b': 'Voilà ce qui compte, Milo. Ce n’est pas le cancer qui nous déjoue. Les cellules chasseuses qu’on a envoyées ne sont simplement pas restées en patrouille, et ça, c’est un problème qu’on sait résoudre.',
  'relapse.milo2b': '« D’accord. Mais je ne veux pas que la fièvre revienne. Vraiment pas. »',

  // HER2 two-act bridge (RebiopsyRoom)
  'rebiopsy.title': 'CHAMBRE PATIENT 1 · REBIOPSIE',
  'rebiopsy.subtitle': 'Des semaines plus tard, la tumeur de Dana a repoussé malgré l’anticorps. Lisez la rebiopsie avant de choisir.',
  'rebiopsy.cap1': 'Après le trastuzumab : la masse riche en HER2 (brillante) régresse.',
  'rebiopsy.cap2': 'Un anticorps nu a besoin d’un HER2 dense. Il glisse sur les clones HER2-faibles.',
  'rebiopsy.cap3': 'Des semaines plus tard, un nodule repousse. La rebiopsie révèle HER2-FAIBLE (terne). Même tumeur, moins de cible.',
  'rebiopsy.dana1': '« Vous m’aviez dit que le premier examen paraissait plus brillant. Je l’ai vu aussi. Alors pourquoi changer le médicament maintenant ? »',
  'rebiopsy.clin1':
    'L’anticorps a fait son travail. Il a éliminé les cellules qui portaient beaucoup de HER2. Mais la tumeur a repoussé à partir de clones qui n’en fabriquent qu’un peu. La rebiopsie révèle HER2-faible. La cible est toujours là, juste trop clairsemée pour qu’un anticorps nu puisse s’y accrocher.',
  'rebiopsy.dana2': '« Alors le nouveau est plus fort ? »',
  'rebiopsy.clin2': 'Plus malin. Le même guidage vers HER2, mais il transporte une charge de chimiothérapie. Il s’arrime sur les rares cellules riches en HER2, et la charge se déverse aussi sur les voisines HER2-faibles.',
  'rebiopsy.prompt': 'La rebiopsie est HER2-FAIBLE. Et maintenant ?',
  'rebiopsy.adc': 'Passer au T-DXd · ADC',
  'rebiopsy.keep': 'Continuer à pousser le trastuzumab',
  'rebiopsy.trap':
    'Un anticorps nu a besoin d’un HER2 dense pour recruter l’attaque immunitaire, et il glisse sur les cellules HER2-faibles. Même cible, mauvais transport. Il vous faut une charge qui les atteigne. C’est l’ADC.',
  'rebiopsy.confirm': 'Va pour le T-DXd. Fixez les cellules riches en HER2, et laissez la charge atteindre les voisines HER2-faibles.',
  'rebiopsy.dayslater': 'Deux semaines plus tard. La masse qui fondait a fait surgir un nouveau nodule, et l’aiguille à rebiopsie repart.',
  'rebiopsy.dana1b': '« Je m’étais enfin autorisée à croire que ça marchait. Et là vous me dites qu’il a déjà trouvé un moyen de contourner ? »',
  'rebiopsy.clin1b': 'Pas toute la tumeur, Dana. Juste une poche tenace qui a cessé de montrer beaucoup de HER2. Ce n’est pas le cancer qui bat l’idée. Ce médicament-là a simplement besoin d’une cible plus dense que ce que ces cellules lui offrent maintenant.',
  'rebiopsy.dana2b': '« Deux enfants à la maison, docteur. Tout ce qui me donne les meilleures chances. Faisons-le. »',

  // Relapse re-presentation at the Tumor Board
  'board.relapse.her2.l1': 'Vient ensuite Dana R., réadmise. Six semaines après l’anticorps, un nouveau nodule est apparu sur sa paroi thoracique, et la rebiopsie a changé.',
  'board.relapse.her2.l2': '« Je pensais qu’on l’avait vaincu, docteur. Vous aviez dit que le dernier examen paraissait net… »',
  'board.relapse.bcell.l1': 'Ensuite, Milo T., de retour dans le service. Ses chiffres ont grimpé à la maison, et sa maman l’a amené en urgence dans la nuit.',
  'board.relapse.bcell.l2': '« La fièvre est revenue. Vous m’aviez dit que les cellules réparées gagnaient… »',

  // Universal "leave this minigame early" hatch
  'exit.button': '‹ Quitter',
  'exit.title': 'Quitter ce cas ?',
  'exit.campaign': 'Vous pourrez le reprendre depuis le service. Rien n’est encore sauvegardé.',
  'exit.practice': 'Quitter le simulateur et revenir ?',
  'exit.leave': 'Quitter',
  'exit.stay': 'Rester',

  // Story arc
  'story.nurse': 'Infirmière Bea',
  'story.you': 'Vous',

  // Day-1 cold-open: the bike ride in
  'story.day1.title': 'Jour Un · matin',
  'story.commute.l1': 'Le trajet du matin est le moment calme de la journée. Pas de bips, pas de téléphones. Juste vous et la route.',
  'story.commute.l2': 'Après le parc, les mêmes promeneurs de chiens. L’odeur tentante du pain frais qui flotte depuis la boulangerie. La ville s’éveille autour de vous pendant que vous vous préparez mentalement aux cas du jour.',
  'story.commute.l3': 'Chaque nom sur ce tableau est quelqu’un qui s’est réveillé effrayé ce matin. C’est pour eux que vous pédalez un peu plus fort. La biologie est l’énigme qu’il vous faut résoudre.',
  'story.commute.l5': 'Un héron s’envole de l’eau à votre passage. Une cloche d’école quelque part, un camion-poubelle qui grogne. Le monde ordinaire qui poursuit son cours. C’est vraiment ça, ce pour quoi vous vous battez.',
  'story.commute.l6': 'Vous parcourez la liste une fois de plus. Les cas d’anticorps, ceux sous thérapie cellulaire, les deux qui vous ont tenu éveillé la nuit. Un plan pour chacun d’eux.',
  'story.commute.l4': 'Le temps que l’hôpital apparaisse, votre esprit est clair. Garez le vélo, badgez. Voyons qui est au tableau.',

  // Day-1 greeting: the charge nurse
  'story.day1.l1': 'Bonjour, docteur. Bon trajet ? Je suis Bea, l’infirmière en chef. Je serai votre boussole dans le service aujourd’hui.',
  'story.day1.l2': 'Trois nouveaux au tableau ce matin. Lisez chaque cas, associez le traitement à la biologie, et gardez un œil sur ceux qui reviennent. D’autres noms apparaîtront au fil des prochains jours. Allez-y. Je suis juste là.',
  'story.day1.idle': '« Le tableau est prêt quand vous l’êtes, docteur. Appelez si vous avez besoin de quoi que ce soit. »',
  'story.day1.back': 'De nouveau bonjour, docteur. Le tableau est à peu près comme vous l’avez laissé. Passez donc, le service vous attend.',

  // Ward-round day transitions
  'story.saved': 'Progression sauvegardée',
  'story.libraryNew': '✦ Nouveau matériel débloqué dans la Bibliothèque',
  'story.researchNudge': '◆ Nouveau dans le service - documentez-vous à la Bibliothèque avant de traiter',
  // Mid-shift breather in the break room
  'story.break.eyebrow': 'MI-GARDE',
  'story.break.title': 'Une minute en salle de repos',
  'story.break.l1': 'Juste une minute sans être debout. Le thé est chaud, le bipeur silencieux. Puis on y retourne.',
  'story.break.bea': 'Vous êtes debout depuis les transmissions, docteur. Cinq minutes en salle de repos - le service tiendra, et je vous appelle sinon. Allez-y.',
  'story.dusk.title': 'Crépuscule sur le service',
  'story.dusk.fetch': 'Les voilà tous installés pour la nuit, docteur. Laissez les dossiers où ils sont. Venez avec moi en salle de repos.',
  'story.dusk.l1': 'Voilà le service installé pour la nuit, docteur. Vous avez bien agi pour eux tous aujourd’hui.',
  'story.dusk.l2': 'Rentrez chez vous et dormez. L’équipe de nuit tient le service, et je vous appelle s’il le faut.',
  'story.dusk.d2.l1': 'Premier vrai jour, et chaque lit installé pour la nuit. Ce n’est pas rien, docteur.',
  'story.dusk.d2.l2': 'Rentrez chez vous maintenant - l’équipe de nuit tient le service, et je vous appelle s’il le faut.',
  'story.dusk.d3.l1': 'Deux ou trois d’entre eux ont passé un cap aujourd’hui. Vous avez tenu bon, et ils l’ont senti.',
  'story.dusk.d3.l2': 'Dormez un peu. Ceux qui vous préoccupent encore tiendront jusqu’au matin, et moi aussi.',
  'story.dusk.d4.l1': 'Vous avez ce regard lointain que vous prenez quand les cas difficiles vous préoccupent.',
  'story.dusk.d4.l2': 'Presque au bout de la semaine. Rentrez, docteur - une tête fatiguée n’aide personne. Je tiens le fort cette nuit.',
  'story.sendoff.l1': 'C’est le dernier, docteur. Chaque lit de ce service installé - chacun d’eux rentre chez lui. Vingt ans que je fais ce métier. Certains jours, ça ne se passe pas comme ça. Aujourd’hui, si.',
  'story.sendoff.l2': 'Allez-y, maintenant. Prenez votre vélo, prenez l’air - vous avez mérité le trajet du retour. Je veille à ce que le service soit bordé.',
  'story.sepsis.corridor1': 'Dossiers signés. Le service est enfin calme. Il me faut une minute d’air avant de m’effondrer.',
  'story.sepsis.corridor2': 'La porte coupe-feu au bout du couloir donne sur la terrasse. Juste une minute là-haut. Puis à la maison.',
  'story.sepsis.reflect1': 'Vous avez bien géré ça, docteur. Hémocultures prélevées et antibiotiques à large spectre passés dans l’heure - c’est exactement la conduite à tenir pour une fièvre chez un patient neutropénique. Arun est stable, et sa température tourne déjà.',
  'story.sepsis.reflect2': 'Dure façon de finir une garde, cela dit. Asseyez-vous un moment, puis rentrez chez vous - l’équipe de nuit l’a, et je vous appelle à la seconde où quoi que ce soit change.',
  'story.dawn.title': 'Jour {n} · matin',

  // Milo's mom cutscene
  'story.mum.name': 'La maman de Milo',
  'story.mum.pre1': 'Docteur - pardon, vous avez une seconde ? Je suis la maman de Milo. On m’a dit que c’est vous qui le prenez en charge aujourd’hui. Celui qui répare ses propres cellules sanguines pour qu’elles s’attaquent à la maladie.',
  'story.mum.pre2': 'Il a neuf ans. Il dort encore avec la lumière du couloir allumée. Je ne vais pas m’effondrer devant vous, promis - j’ai juste besoin que vous soyez franc avec moi. Est-ce que ça va marcher ?',
  'story.mum.predoc': 'Je ne vais pas vous enjoliver les choses. C’est une maladie grave, et je ne vous promettrai pas de chiffre. Mais c’est un bon plan, visant droit sa leucémie, et je veillerai sur lui comme s’il était le mien. Allez vous asseoir près de lui - je viendrai vous trouver dès qu’il y aura quelque chose à dire.',
  'story.mum.post1': 'L’infirmière m’a dit que ses analyses sont revenues propres. Je lui ai fait répéter deux fois. Il est assis dans son lit à réclamer des frites et il n’arrête pas de parler.',
  'story.mum.post2': 'Je n’ai pas les mots, docteur. Vous m’avez rendu mon garçon. Il m’a fait promettre de vous le dire - les mauvaises cellules ont perdu.',
  'story.mum.postdoc': 'C’est lui qui a fait le plus dur, honnêtement. Entrez donc - il vous réclame.',

  // Bedside "recovering" lines
  'story.pending.her2': '« Le premier examen paraissait plus brillant. Vous l’avez vu aussi, n’est-ce pas ? Je suis juste tellement fatiguée à nouveau. Ils ont envoyé une autre biopsie… »',
  'story.pending.bcell': '« Je me sens bien ! Sincèrement. Mais l’infirmière n’arrête pas de me prendre du sang. Ça veut dire que quelque chose ne va pas, non ? »',

  // After the 2nd case cleared
  'story.coffee1.title': 'Jour Un · un instant',
  'story.coffee1.l1': 'Deux vus, deux installés. Allez - cinq minutes et un mauvais café de machine. Vous avez mérité les deux.',
  'story.coffee1.l2': 'Prenez le siège près de la fenêtre, celui d’où vous entendez encore les moniteurs. On ne débauche jamais tout à fait, hein ?',

  // After the 3rd case
  'story.day2.title': 'Jour Un · crépuscule',
  'story.day2.l1': 'La visite est terminée. Lumières tamisées, familles rentrées, ce bon genre de calme sur le service.',
  'story.day2.l2': 'Rentrez chez vous, docteur. Dormez. Les dossiers tiendront jusqu’au matin - je vous bipe sinon.',
  'story.day2.l3': '…Matin. La bouilloire chauffe, le soleil à peine levé. De nouveaux noms au tableau - prêts quand vous l’êtes.',

  // After the 5th case
  'story.coffee2.title': 'Jour Deux · un instant',
  'story.coffee2.l1': 'À mi-chemin du deuxième jour. Vous trouvez maintenant le rythme des lieux.',
  'story.coffee2.l2': 'Asseyez-vous. Respirez. Les tumeurs n’iront nulle part dans les cinq prochaines minutes - nous non plus.',

  // After the 6th case
  'story.day3.title': 'Jour Deux · crépuscule',
  'story.day3.l1': 'Deux jours de passés. Regardez le tableau - il y en a plus dans la bonne colonne qu’à vos débuts.',
  'story.day3.l2': 'Reposez-vous. Demain la liste est courte - mais ce sont les cas délicats, ceux qui résistent.',
  'story.day3.l3': '…Dernier matin. Deux noms restants. Terminons ce que nous avons commencé.',

  // After all 8 cases
  'story.epilogue.title': 'Le service · visite du matin',
  'story.epilogue.l1': 'Voilà tout le monde. Huit patients, et chacun d’eux rentre chez lui.',
  'story.epilogue.l2': 'Certains cancers ont échappé au premier médicament. Vous avez changé le traitement et vous les avez suivis. C’est ça, le métier.',
  'story.epilogue.l3': 'Allez-y. Prenez le chemin le plus long pour sortir, au ras des lits. C’est pour eux que nous sommes là.',

  // The ride home
  'story.home.title': 'Le trajet du retour',
  'story.home.l1': 'Dernier patient signé. Badge de nouveau dans le bac, le service transmis à l’équipe de nuit. La même route pour rentrer, dans l’autre sens cette fois.',
  'story.home.l2': 'Tout le monde au tableau s’en est sorti. Ce n’est pas toujours ainsi, et vous faites ce métier depuis assez longtemps pour le savoir. Ce soir, ça s’est bien passé.',
  'story.home.l3': 'Aucun d’eux n’est resté immobile. Chaque fois qu’une tumeur changeait, vous changiez le traitement pour suivre, et cette fois vous avez tenu le rythme.',
  'story.home.l4': 'La lumière décline sur les collines. Il y aura de nouveaux noms demain matin. Pour l’instant, vous roulez, tout simplement.',

  // Diagnostic Quiz
  'quiz.station.title': 'Quiz diagnostique',
  'quiz.station.sub': 'testez votre raisonnement',
  'quiz.station.head': 'QUIZ DIAGNOSTIQUE - associez la thérapie à la biologie',
  'quiz.station.count': '{n} questions',

  'quiz.progress': 'Question {n} sur {total}',
  'quiz.scoreRunning': 'Score : {score}',
  'quiz.clueLabel': 'INDICE CLÉ',
  'quiz.badgeCorrect': '✓ Correct',
  'quiz.badgeWrong': '✗ Pas tout à fait',
  'quiz.next': 'Question suivante ▸',
  'quiz.seeResults': 'Voir les résultats ▸',
  'quiz.retry': '↻ Recommencer le quiz',

  'quiz.resultsHead': 'QUIZ TERMINÉ',
  'quiz.resultsScore': 'Vous avez obtenu {score} / {total}',
  'quiz.resultPerfect': 'Sans faute - un oncologue en exercice approuverait d’un signe de tête.',
  'quiz.resultGood': 'Beau travail - le raisonnement diagnostique de fond est là.',
  'quiz.resultOkay': 'Un bon début - revoyez les cas du service et réessayez.',

  // Q1
  'quiz.q1.stem': 'Une tumeur du sein est testée pour HER2. Le pathologiste rapporte un marquage membranaire fort et complet, coté 3+.',
  'quiz.q1.clue': 'Immunohistochimie HER2 3+ - un marquage membranaire fort et complet.',
  'quiz.q1.o1': 'Trastuzumab, un anticorps anti-HER2',
  'quiz.q1.o2': 'Imatinib, un inhibiteur de BCR-ABL',
  'quiz.q1.o3': 'Un inhibiteur de point de contrôle',
  'quiz.q1.o4': 'Thérapie par radioligands au Lu-177-DOTATATE',
  'quiz.q1.explain': 'Un score HER2 3+ signifie que la cible est abondante et spécifique, si bien qu’un anticorps anti-HER2 comme le trastuzumab peut marquer les cellules pour la destruction immunitaire (ADCC).',

  // Q2
  'quiz.q2.stem': 'Après une réponse initiale au trastuzumab, la tumeur du sein repousse. La rebiopsie révèle désormais HER2-faible.',
  'quiz.q2.clue': 'La rebiopsie est HER2-faible - la même tumeur, mais bien moins de cible sur chaque cellule.',
  'quiz.q2.o1': 'Passer à un conjugué anticorps-médicament anti-HER2 comme le T-DXd',
  'quiz.q2.o2': 'Augmenter la dose de l’anticorps nu',
  'quiz.q2.o3': 'Arrêter tout traitement dirigé contre HER2',
  'quiz.q2.o4': 'Ajouter un anticorps anti-EGFR',
  'quiz.q2.explain': 'Un anticorps nu a besoin d’un HER2 dense pour recruter l’attaque immunitaire et glisse sur les cellules HER2-faibles. Un conjugué anticorps-médicament délivre une charge qui éclabousse aussi les voisines HER2-faibles - l’effet bystander.',

  // Q3
  'quiz.q3.stem': 'Un enfant atteint de B-ALL rechute après une thérapie CAR-T anti-CD19. La cytométrie en flux montre que les blastes de la rechute portent toujours CD19.',
  'quiz.q3.clue': 'Les blastes de la rechute restent CD19-positifs - la cible est toujours sur la cellule.',
  'quiz.q3.o1': 'Blinatumomab, un BiTE anti-CD19',
  'quiz.q3.o2': 'Changer la cible pour CD22',
  'quiz.q3.o3': 'Répéter le CAR-T identique en espérant qu’il persiste',
  'quiz.q3.o4': 'Un anticorps anti-HER2',
  'quiz.q3.explain': 'CD19 est conservé, donc restez dirigé contre CD19 - un BiTE anti-CD19 (blinatumomab) relie un lymphocyte T à chaque blaste. La thérapie dirigée contre CD22 est réservée à la rechute CD19-négative.',

  // Q4
  'quiz.q4.stem': 'Un mélanome est profilé avant traitement. Il présente une charge mutationnelle tumorale élevée et exprime PD-L1.',
  'quiz.q4.clue': 'Charge mutationnelle tumorale élevée plus PD-L1 - une tumeur hautement immunogène.',
  'quiz.q4.o1': 'Un inhibiteur de point de contrôle, qui relâche les freins des lymphocytes T',
  'quiz.q4.o2': 'Un inhibiteur de tyrosine kinase de BCR-ABL',
  'quiz.q4.o3': 'Thérapie par radioligands au Lu-177-DOTATATE',
  'quiz.q4.o4': 'Un anticorps anti-HER2',
  'quiz.q4.explain': 'Une charge mutationnelle élevée et PD-L1 rendent la tumeur visible au système immunitaire, donc la première ligne est le blocage de point de contrôle - libérer les propres lymphocytes T du patient plutôt que délivrer un médicament qui tue directement la cellule.',

  // Q5
  'quiz.q5.stem': 'Le même mélanome se révèle aussi porteur d’une mutation BRAF V600E.',
  'quiz.q5.clue': 'BRAF V600E - un interrupteur de croissance MAPK bloqué en position allumée.',
  'quiz.q5.o1': 'Inhibiteurs de BRAF et de MEK combinés',
  'quiz.q5.o2': 'Un inhibiteur de tyrosine kinase de BCR-ABL',
  'quiz.q5.o3': 'Un CAR-T anti-CD19',
  'quiz.q5.o4': 'Un radioligand anti-SSTR2',
  'quiz.q5.explain': 'V600E bloque la cascade MAPK en position allumée. Inhiber BRAF avec le MEK en aval coupe le signal, et l’inhibiteur de MEK associé freine aussi la résistance.',

  // Q6
  'quiz.q6.stem': 'À travers de nombreux types de tumeurs, un biomarqueur prédit fortement le bénéfice d’un inhibiteur de point de contrôle.',
  'quiz.q6.clue': 'Quelle caractéristique signale qu’une tumeur répondra probablement à l’immunothérapie ?',
  'quiz.q6.o1': 'Déficience de la réparation des mésappariements (MSI élevé)',
  'quiz.q6.o2': 'Une mutation KRAS G12',
  'quiz.q6.o3': 'Une amplification de HER2',
  'quiz.q6.o4': 'Une fusion BCR-ABL1',
  'quiz.q6.explain': 'Les tumeurs déficientes en réparation des mésappariements (MSI élevé) accumulent de nombreuses mutations, ce qui les rend immunogènes et sensibles au blocage de point de contrôle - contrairement à une tumeur compétente pour la réparation des mésappariements (MSS).',

  // Q7
  'quiz.q7.stem': 'Un adénocarcinome du côlon est profilé : KRAS muté, BRAF sauvage, et compétent pour la réparation des mésappariements (MSS).',
  'quiz.q7.clue': 'KRAS muté et MSS - les portes ciblée et immunitaire sont toutes deux fermées.',
  'quiz.q7.o1': 'Une base de chimiothérapie cytotoxique comme le FOLFOX',
  'quiz.q7.o2': 'Un anticorps anti-EGFR',
  'quiz.q7.o3': 'Un inhibiteur de point de contrôle',
  'quiz.q7.o4': 'Un conjugué anticorps-médicament anti-HER2',
  'quiz.q7.explain': 'Une mutation KRAS agit en aval d’EGFR, donc les anticorps anti-EGFR ne peuvent pas aider ; MSS prédit qu’un inhibiteur de point de contrôle ne marchera pas non plus. Il reste la chimiothérapie cytotoxique pour faire le gros du travail.',

  // Q8
  'quiz.q8.stem': 'Une tumeur neuroendocrine bien différenciée s’illumine intensément sur une TEP au Ga-68-DOTATATE.',
  'quiz.q8.clue': 'Fixation SSTR2 intense au Ga-68-DOTATATE - le récepteur est confirmé sur la tumeur.',
  'quiz.q8.o1': 'Thérapie par radioligands au Lu-177-DOTATATE',
  'quiz.q8.o2': 'L’avidité en imagerie exclut tout traitement ciblé',
  'quiz.q8.o3': 'Un anticorps anti-HER2',
  'quiz.q8.o4': 'Inhibiteurs de BRAF et de MEK',
  'quiz.q8.explain': 'C’est la théranostique : on image la cible SSTR2 avec le Ga-68, puis on traite cette même cible avec le Lu-177-DOTATATE, dont les particules bêta touchent aussi les cellules voisines en feu croisé. Les reins sont l’organe dose-limitant.',

  // Q9
  'quiz.q9.stem': 'Un sarcome des tissus mous localisé et de haut grade est amené au bloc pour une chirurgie à visée curative.',
  'quiz.q9.clue': 'Qu’est-ce qui définit une résection carcinologique adéquate ?',
  'quiz.q9.o1': 'Une résection R0 - des marges microscopiquement saines',
  'quiz.q9.o2': 'Une résection R1 - des cellules tumorales sur la tranche encrée',
  'quiz.q9.o3': 'Une réduction tumorale qui laisse délibérément de la tumeur visible',
  'quiz.q9.o4': 'Une simple nouvelle biopsie',
  'quiz.q9.explain': 'R0 signifie que toute la tumeur est retirée au sein d’un manchon de tissu sain avec des marges saines. Une marge positive (R1, encre sur la tumeur) est le plus fort moteur de récidive locale.',

  // Q10
  'quiz.q10.stem': 'Un cancer de la tête du pancréas est stadifié sur un scanner à protocole pancréatique. La tumeur engaine l’artère mésentérique supérieure sur plus de 180 degrés.',
  'quiz.q10.clue': 'La tumeur enveloppe une artère majeure (l’AMS) - maladie localement avancée.',
  'quiz.q10.o1': 'Une radiochimiothérapie, car la tumeur n’est pas résécable',
  'quiz.q10.o2': 'Une résection de Whipple curative immédiate',
  'quiz.q10.o3': 'Un inhibiteur de point de contrôle seul',
  'quiz.q10.o4': 'Aucun traitement n’est nécessaire',
  'quiz.q10.explain': 'L’engainement artériel rend la tumeur localement avancée et non résécable - la chirurgie ne peut pas obtenir de marge saine. La radiothérapie mène la danse, croisant les faisceaux sur la tumeur tout en épargnant le rein, l’intestin et la moelle.',

  // Q11
  'quiz.q11.stem': 'Un patient atteint de leucémie myéloïde chronique porte la fusion BCR-ABL1 créée par le chromosome Philadelphie.',
  'quiz.q11.clue': 'BCR-ABL1 est une tyrosine kinase unique, constitutivement active, qui entretient la maladie.',
  'quiz.q11.o1': 'Un inhibiteur de tyrosine kinase comme l’imatinib',
  'quiz.q11.o2': 'Un inhibiteur de point de contrôle',
  'quiz.q11.o3': 'Une thérapie par radioligands',
  'quiz.q11.o4': 'Une résection chirurgicale large',
  'quiz.q11.explain': 'Une seule kinase toujours active entretient toute la leucémie, ce qui en fait la cible idéale - un inhibiteur de tyrosine kinase bouche sa poche à ATP et coupe le signal.',

  // Q12
  'quiz.q12.stem': 'Sous un ITK de première génération, la CML acquiert une mutation gardienne T315I et le transcrit BCR-ABL1 remonte.',
  'quiz.q12.clue': 'La mutation gardienne T315I résiste à l’imatinib et aux ITK standards de deuxième génération ciblant le site à ATP.',
  'quiz.q12.o1': 'Ponatinib ou asciminib',
  'quiz.q12.o2': 'Imatinib',
  'quiz.q12.o3': 'Nilotinib',
  'quiz.q12.o4': 'Dasatinib',
  'quiz.q12.explain': 'T315I bloque les ITK du site à ATP. Le ponatinib atteint au-delà du gardien, et l’asciminib se lie à la poche allostérique (myristoyl) distincte, si bien que les deux restent actifs contre T315I.',

  // Febrile-neutropenic sepsis emergency (SepsisRoom)
  'sepsis.title': 'SERVICE · 3 H - NEUTROPÉNIE FÉBRILE',
  'sepsis.subtitle': 'Arun est neutropénique après sa chimiothérapie et a fait un pic de fièvre dans la nuit. Reconnaissez le sepsis et stabilisez-le avant que l’heure d’or ne s’écoule.',
  'sepsis.patientName': 'Arun P., 58',
  // clock strip
  'sepsis.goldenHour': 'HEURE D’OR',
  'sepsis.ghHint': 'antibiotiques dus dans les 60 minutes',
  'sepsis.minLabel': 'MIN {min} / 60',
  'sepsis.abxStatus': 'ANTIBIOTIQUES',
  'sepsis.abxNotGiven': 'NON ADMINISTRÉS',
  'sepsis.abxGivenAt': 'ADMINISTRÉS · {min} min',
  'sepsis.pastHour': 'HEURE D’OR DÉPASSÉE',
  // vitals
  'sepsis.vitalsTitle': 'CONSTANTES',
  'sepsis.vTemp': 'Température',
  'sepsis.vHr': 'Fréquence cardiaque',
  'sepsis.vBp': 'Tension systolique',
  'sepsis.vSpo2': 'Saturation en oxygène',
  // right-hand workup readout
  'sepsis.statusTitle': 'BILAN SEPSIS',
  'sepsis.shockRisk': 'Risque de choc',
  'sepsis.lactateLabel': 'Lactate',
  'sepsis.lactatePending': 'prélever le sang',
  'sepsis.lactateVal': '{val} mmol/L',
  'sepsis.abxTimeLabel': 'Délai antibiotiques',
  'sepsis.abxTimeVal': '{min} min',
  // action buttons
  'sepsis.actCultures': 'Hémocultures',
  'sepsis.actAbx': 'Antibiotiques IV',
  'sepsis.actFluids': 'Remplissage IV',
  'sepsis.actOxygen': 'Oxygène',
  'sepsis.actLabs': 'Réévaluer / lactate',
  'sepsis.actEscalate': 'Escalader + vasopresseurs',
  'sepsis.doneCultures': 'Hémocultures ✓',
  'sepsis.doneAbx': 'Antibiotiques ✓',
  'sepsis.doneOxygen': 'Oxygène · N{lvl}',
  'sepsis.doneLabs': 'Sang ✓',
  'sepsis.doneEscalate': 'Réa + vasopresseurs ✓',
  'sepsis.fluidsCount': 'Remplissage IV ×{n}',
  // one-pair-of-hands task strip
  'sepsis.taskDoing': 'EN COURS',
  'sepsis.taskIdle': 'prêt - choisissez la priorité suivante',
  'sepsis.taskBusy': 'Une chose à la fois - vous avez les mains pleines',
  // action toasts
  'sepsis.flashCultures': 'Hémocultures envoyées',
  'sepsis.flashAbx': 'Antibiotiques empiriques en cours',
  'sepsis.flashFluids': 'Bolus de remplissage passé',
  'sepsis.flashOxygen': 'Oxygène augmenté',
  'sepsis.flashLabs': 'Sang envoyé · lactate {val}',
  'sepsis.flashEscalate': 'Senior + réa · vasopresseurs démarrés',
  'sepsis.flashOverload': 'Surcharge liquidienne - sa saturation baisse',
  'sepsis.flashPressorsEarly': 'Essayez d’abord le remplissage - répond-il au volume ?',
  'sepsis.flashReassess': 'Réévaluation : {read}',
  // deterioration events
  'sepsis.evDesat': 'DÉSATURATION - augmentez l’oxygène',
  'sepsis.evHypo': 'TENSION QUI CHUTE - donnez du remplissage',
  'sepsis.evCaught': 'Rattrapé ✓',
  'sepsis.evRigor': 'FRISSONS - la fièvre flambe ; les antibiotiques la cassent',
  // triage interaction hints
  'sepsis.pAct': 'E  ·  {item}',
  'sepsis.pHold': 'maintenir E  ·  {item}',
  'sepsis.pDone': 'fait',
  'sepsis.pLockFluids': 'donnez d’abord le remplissage',
  'sepsis.pCultFirst': 'prélevez d’abord les hémocultures',
  'sepsis.pAssess': 'évaluez-le d’abord',
  'sepsis.pShock': 'CHOC SEPTIQUE  ·  lactate {v}',
  'sepsis.pSepsis': 'SEPSIS  ·  lactate {v}',
  'sepsis.takeHdr': 'PRÉLEVER - reconnaître',
  'sepsis.giveHdr': 'ADMINISTRER - réanimer',
  'sepsis.pAbxWait': 'ANTIBIOTIQUES non administrés  ·  {min} min',
  'sepsis.pAbxDone': 'antibiotiques passés à {min} min  ✓',
  'sepsis.pEdema': 'les poumons se chargent  ·  levez le pied sur le remplissage, démarrez les vasopresseurs',
  'sepsis.pLac': 'Lac {v}',
  // frantic-bedside interaction hints
  'sepsis.moveHint': 'Allez à un poste et occupez-vous-en',
  'sepsis.actHint': '{verb}  ·  {item}',
  'sepsis.verbTap': 'E pour augmenter',
  'sepsis.verbHold': 'maintenir E pour prélever',
  'sepsis.verbStop': 'E pour démarrer, E à nouveau pour ARRÊTER dans le vert',
  'sepsis.verbBalance': 'E augmente le débit ; maintenez la tension dans la plage',
  'sepsis.verbSteady': 'maintenir E + diriger avec A/D pour rester dans la veine',
  'sepsis.verbSequence': 'E pour percer, puis maintenir E pour purger',
  'sepsis.interrupted': 'relâché trop tôt',
  'sepsis.busyNudge': 'déjà fait',
  // micro-action captions shown over the doctor while she works
  'sepsis.mStop': 'ARRÊT dans le vert',
  'sepsis.mBalance': 'maintenir la tension dans la plage',
  'sepsis.mSteady': 'rester dans la veine',
  'sepsis.mSpike': 'E : percer la poche',
  'sepsis.mPrime': 'maintenir E : purger la ligne',
  'sepsis.mDraw': 'prélèvement…',
  // Sepsis Six checklist
  'sepsis.sixTitle': 'SEPSIS SIX',
  'sepsis.sixCultures': 'Hémocultures',
  'sepsis.sixLactate': 'Lactate sérique',
  'sepsis.sixAbx': 'Antibiotiques IV',
  'sepsis.sixFluids': 'Remplissage IV',
  'sepsis.sixOxygen': 'Oxygène',
  'sepsis.sixPressors': 'Vasopresseurs (si réfractaire)',
  // reassessment reads
  'sepsis.readAbx': 'antibiotiques toujours pas en cours - priorité absolue',
  'sepsis.readBp': 'tension basse - remplissage d’abord, puis vasopresseurs si réfractaire',
  'sepsis.readSpo2': 'saturation basse - augmentez l’oxygène',
  'sepsis.readTemp': 'la fièvre grimpe encore - ce sont les antibiotiques qui la cassent',
  'sepsis.readOk': 'évolution dans le bon sens - gardez le cap',
  'sepsis.hint': 'Vous n’avez qu’une paire de mains - les gestes prennent du temps. Les antibiotiques dans l’heure sont la priorité ; n’attendez pas les hémocultures.',
  // win
  'sepsis.winTag': 'NOTE DE TRANSMISSION',
  'sepsis.winTitle': 'Choc septique évité',
  'sepsis.winBody':
    'Vous avez déroulé le Sepsis Six complet et les antibiotiques empiriques à large spectre ont atteint Arun à {min} min - dans l’heure d’or. Hémocultures avant les antibiotiques, lactate pour lire la perfusion, remplissage titré (non déversé) puis vasopresseurs quand la tension ne tenait plus sur le seul remplissage, oxygène pour la saturation. Dans la neutropénie fébrile, la première dose d’antibiotique dans les 60 minutes est le seul geste qui change la survie - mais rien du bundle ne doit retarder cette dose.',
  'sepsis.flashWin': 'Sepsis : antibiotiques passés à {min} min - choc évité. ✓',
  // lose
  'sepsis.loseTitle': 'Choc septique',
  'sepsis.loseNoAbx':
    'Arun a basculé en choc septique et les antibiotiques ne sont jamais passés - sa {vital} a franchi la limite. La neutropénie fébrile est une urgence : administrez des antibiotiques IV empiriques à large spectre dans l’heure, avant l’imagerie et avant les résultats des cultures. Ne prélevez les hémocultures d’abord que si cela ne retarde pas la dose.',
  'sepsis.loseLate':
    'Arun a basculé en choc septique. Les antibiotiques ne l’ont atteint qu’à {min} min, et à ce moment-là sa {vital} avait déjà franchi le seuil du choc. Reconnaissez tôt la neutropénie fébrile et administrez vite les antibiotiques empiriques - l’horloge est l’ennemie.',
  'sepsis.retry': '↻ Réessayer',
  'sepsis.flashLose': 'Sepsis : le patient est parti en choc - les antibiotiques devaient venir en premier et plus vite.',

  // Ward-round-complete recap (WardRound scene)
  'recap.title': 'VISITE TERMINÉE',
  'recap.subtitle': 'Neuf patients. Chacun d’eux, rentrant chez lui.',
  'recap.discharged': 'Sortie',
  'recap.continue': 'Continuer →',
  'recap.home.her2_breast': 'De retour auprès de sa famille.',
  'recap.home.bcell_all': 'De retour à l’école au printemps.',
  'recap.home.melanoma_checkpoint': 'De retour sur les sentiers.',
  'recap.home.crc_hcc': 'De retour dans sa cuisine.',
  'recap.home.nen_sstr': 'De retour à son jardin.',
  'recap.home.sarcoma_surgery': 'De retour au studio de danse.',
  'recap.home.pancreatic_rt': 'Chez lui, et stable pour l’instant.',
  'recap.home.cml_tki': 'De retour à sa routine tranquille.',
  'recap.home.lymphoma_bite': 'De retour à ses dissertations.',

  // Nightshift terrace
  'terrace.l1': 'Les petites heures. Le service s’est enfin tu.',
  'terrace.l2': 'Vous vous glissez sur la terrasse. L’air froid, et le ciel entier ouvert au-dessus de vous.',
  'terrace.l3': 'Au-delà de la rambarde, la ville garde quelques lumières allumées.',
  'terrace.l4': 'Une minute pour vous. Respirez, simplement.',
  'terrace.page1': 'Votre bipeur brise le calme.',
  'terrace.page2': 'Lit 4 - Arun. Température 39,8 et qui monte, cœur qui s’emballe. Fébrile, et neutropénique.',
  'terrace.page3': 'Pas le temps de réfléchir. Allez-y.',
  'terrace.close1': 'De nouveau dehors. Le ciel a viré au gris sur ses bords.',
  'terrace.close2': 'Les antibiotiques passent. Il a tenu.',
  'terrace.close3': 'Bientôt l’aube. Vous avez fait le travail.',

  // Staff canteen - a colleague coffee beat with Dr. Okafor
  'cantina.set': 'La cafétéria est presque vide à cette heure. Des plateaux s’entrechoquent quelque part ; la machine à café soupire. Pendant quelques minutes, personne n’a besoin de rien.',
  'cantina.l1': 'Te voilà. Assieds-toi avant de tomber - je t’ai pris le café passable, pas le vraiment infect.',
  'cantina.l2': 'Ça se voit tant que ça ?',
  'cantina.l3': 'Tu as ce regard. Encore là-haut dans le service, dans ta tête.',
  'cantina.l4': 'L’un des tiens demandait après toi, au fait - le petit, celui qui pose plein de questions. Tu es sur son frigo maintenant, paraît-il.',
  'cantina.l5': 'Quoi qu’il y ait au tableau, ça tiendra le temps d’une tasse. Bois. Le travail se porte mieux avec un médecin qui a pensé à respirer.',
  'cantina.close': 'Le café est, comme promis, passable. Il aide plus qu’il n’en a le droit.',

  // One-time mid-shift nudge
  'coffee.nudge1': '(Le matin m’a rattrapée. La concentration s’effiloche sur les bords, et il reste un bon bout de liste à faire.)',
  'coffee.nudge2': '(Un café ne serait pas un luxe là, tout de suite. La cafétéria est juste à côté de ce couloir, et Okafor y vit pratiquement à cette heure-ci.)',
  'coffee.toast': 'Cinq minutes de pause - la cafétéria est au bout de ce couloir →',
}
