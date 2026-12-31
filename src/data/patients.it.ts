// Italian patient dialogue - localized counterpart of PATIENT_TALK in patients.ts.
// Polite "Lei" / "dottoressa" when addressing the oncologist; medically honest tone per modality.
import type { PatientTalk } from './patients'

const BEA = 'portrait_bea'

export const PATIENT_TALK_IT: Record<string, PatientTalk> = {
  her2_breast: {
    portrait: 'portrait_dana',
    arrival: [
      {
        name: 'Caposala Bea',
        text: '«La prima in lavagna è Dana R., quarantadue anni. Ha sentito il nodulo da sola sotto la doccia ed è venuta subito. Due bimbi piccoli a casa. Tiene duro, ma a fatica.»',
        portrait: BEA,
      },
      {
        name: 'Dana R.',
        text: '«Quindi è Lei a decidere cosa facciamo adesso. Va bene. Mi dica qual è il piano e io farò la mia parte.»',
        portrait: 'portrait_dana',
      },
    ],
    intro: [
      { name: 'Dana R.', text: '«È tornata con un piano, allora. Bene. Non ho fatto altro che leggere da quando ci siamo parlate.»' },
      { name: 'Dana R.', text: '«HER2-positivo, diceva il referto. Se c’è un farmaco che colpisce davvero quel bersaglio, sono pronta. Ho due bambini. Qualsiasi cosa serva.»' },
    ],
    win: [{ name: 'Dana R.', text: '«La TAC è migliorata? Davvero? Continuo ad aspettarmi la fregatura. Grazie, dottoressa. Di cuore.»' }],
  },
  bcell_all: {
    portrait: 'portrait_milo',
    arrival: [
      {
        name: 'Caposala Bea',
        text: '«Al letto 2 c’è un piccolo coraggioso. Milo, nove anni. Lividi che non passavano, poi gli esami del sangue fuori posto. Sua madre è in corridoio che cerca di non piangere davanti a lui.»',
        portrait: BEA,
      },
      {
        name: 'Milo T.',
        text: '«È Lei la dottoressa del sangue? Ho un livido a forma di Australia. Lo vuole vedere?»',
        portrait: 'portrait_milo',
      },
    ],
    intro: [
      { name: 'Milo T.', text: '«È tornata! Quelle sono le cellule riparate? La mamma dice che ha insegnato al mio sangue a dare la caccia a quelle cattive.»' },
      { name: 'Milo T.', text: '«Tornerà la febbre? Non mi piace la febbre.»' },
    ],
    win: [{ name: 'Milo T.', text: '«La febbre è passata! Posso avere un succo adesso? E posso dire alla mamma che le cellule cattive hanno perso?»' }],
  },
  melanoma_checkpoint: {
    portrait: 'portrait_sofia',
    arrival: [
      {
        name: 'Caposala Bea',
        text: '«Sofia L., trentasei anni. Sempre in giro per sentieri. Un neo sulla spalla ha iniziato a cambiare forma. L’ha preso in tempo, e conta più di quanto immagini.»',
        portrait: BEA,
      },
      {
        name: 'Sofia L.',
        text: '«Quasi non volevo venire per un neo. Poi ha iniziato ad avere un brutto aspetto. Mi dica che non ho esagerato.»',
        portrait: 'portrait_sofia',
      },
    ],
    intro: [
      { name: 'Sofia L.', text: '«Quindi ora è nei linfonodi, come temeva.»' },
      { name: 'Sofia L.', text: '«Questo farmaco non avvelena il tumore: sveglia il mio sistema immunitario perché lo faccia lui. Mi dica solo a cosa devo fare attenzione.»' },
    ],
    win: [{ name: 'Sofia L.', text: '«L’hanno fatto i miei stessi linfociti T. Pazzesco. Terrò d’occhio lo sfogo cutaneo e tutto il resto. Grazie.»' }],
  },
  crc_hcc: {
    portrait: 'portrait_arun',
    arrival: [
      {
        name: 'Caposala Bea',
        text: '«Arun P., cinquantotto anni. Gestisce il bistrot in via del Mulino. Lo screening intestinale l’ha intercettato. Chiede già quando potrà tornare ai fornelli.»',
        portrait: BEA,
      },
      {
        name: 'Arun P.',
        text: '«Dottoressa. Ho una cucina da mandare avanti e un matrimonio sabato. Parliamoci chiaro: cosa facciamo?»',
        portrait: 'portrait_arun',
      },
    ],
    intro: [
      { name: 'Arun P.', text: '«Allora, questa è la chemio di cui mi parlava. Io mando avanti una cucina, non posso restare steso per settimane.»' },
      { name: 'Arun P.', text: '«Sia sincera sulla dose. Quanto picchierà duro?»' },
    ],
    win: [{ name: 'Arun P.', text: '«Giorni tosti, ma il tumore si sta riducendo e sono rimasto in piedi. Era il patto che volevo. Grazie, dottoressa.»' }],
  },
  nen_sstr: {
    portrait: 'portrait_greta',
    arrival: [
      {
        name: 'Caposala Bea',
        text: '«Greta V., settantuno anni. Anni passati a sentirsi dire che erano “solo vampate” prima che qualcuno pensasse a farle una PET. Lucida come un rasoio, e ha studiato tutto.»',
        portrait: BEA,
      },
      {
        name: 'Greta V.',
        text: '«Non provi a parlarmi difficile, cara. Ho letto tutto quanto. Allora: che cosa si illumina su quella Sua PET così ingegnosa?»',
        portrait: 'portrait_greta',
      },
    ],
    intro: [
      { name: 'Greta V.', text: '«Quindi prima l’esame trova i piccoli tumori, e poi la terapia segue la stessa strada. Ingegnoso.»' },
      { name: 'Greta V.', text: '«Manda un granello di radiazione dritto sul bersaglio. Meraviglioso. Badi solo ai miei reni, cara: non sono più giovanissimi.»' },
    ],
    win: [{ name: 'Greta V.', text: '«Le vampate si stanno calmando e i reni hanno retto. Alla mia età è davvero un’ottima giornata. Grazie, cara.»' }],
  },
  sarcoma_surgery: {
    portrait: 'portrait_mara',
    arrival: [
      {
        name: 'Caposala Bea',
        text: '«Mara T., ventiquattro anni. Ballerina. Un nodulo alla coscia che si è rivelato un sarcoma. Ha più paura per la gamba che per il tumore.»',
        portrait: BEA,
      },
      {
        name: 'Mara T.',
        text: '«Mi dica che sa cosa sta facendo, La prego. Mi serve la gamba. Io ballo. Mi scusi. È solo che… La prego.»',
        portrait: 'portrait_mara',
      },
    ],
    intro: [
      { name: 'Mara T.', text: '«Quindi oggi è il giorno in cui lo toglie.»' },
      { name: 'Mara T.', text: '«Prendere un margine pulito, hanno detto. Tolga tutto quanto e mi risparmi il nervo. Mi fido di Lei.»' },
    ],
    win: [{ name: 'Mara T.', text: '«Margini puliti, e sento ancora il piede. Quando posso provare ad alzarmi? Scusi. Grazie. Davvero.»' }],
  },
  pancreatic_rt: {
    portrait: 'portrait_tomas',
    arrival: [
      {
        name: 'Caposala Bea',
        text: '«Tomas K., sessantatré anni. Pancreas, avvolto attorno a un vaso, quindi i chirurghi hanno già detto di no. Sa esattamente che cosa significa.»',
        portrait: BEA,
      },
      {
        name: 'Tomas K.',
        text: '«Ho letto le curve di sopravvivenza, dottoressa. Non cerco un miracolo. Cerco settimane buone. Parliamo di come ottenerle.»',
        portrait: 'portrait_tomas',
      },
    ],
    intro: [
      { name: 'Tomas K.', text: '«Quindi puntiamo i fasci, come diceva. La chirurgia è esclusa, lo so.»' },
      { name: 'Tomas K.', text: '«Tenerlo a bada, ridurre il dolore. Prenderò ogni settimana buona che riusciremo a guadagnare.»' },
    ],
    win: [{ name: 'Tomas K.', text: '«Più piccolo, e non si è diffuso. Non è una guarigione, lo so. Ma mi ha comprato tempo e il dolore è calato. Mi basta.»' }],
  },
  cml_tki: {
    portrait: 'portrait_ravi',
    arrival: [
      {
        name: 'Caposala Bea',
        text: '«L’ultimo della mattina è Ravi S., cinquantotto anni. Stanco, peso sotto le costole a sinistra, globuli bianchi alle stelle. Sta per diventare nonno. Ci tiene alla riservatezza al lavoro.»',
        portrait: BEA,
      },
      {
        name: 'Ravi S.',
        text: '«L’infermiera ha detto che potrebbe essere il tipo che si controlla con una compressa. È davvero così? Ho il compleanno di mio nipote a cui esserci.»',
        portrait: 'portrait_ravi',
      },
    ],
    intro: [
      { name: 'Ravi S.', text: '«Quindi è davvero una compressa. Mieloide cronica, l’ha chiamata. Un singolo gene guasto rimasto sempre acceso.»' },
      { name: 'Ravi S.', text: '«Se una pillola può rispegnerlo, la prenderò ogni singolo giorno. Basta poter fare tutto con discrezione e vedere crescere mio nipote.»' },
    ],
    win: [{ name: 'Ravi S.', text: '«Valori tornati normali, e la compressa quasi non la sento. Quando quel clone ostinato ha rialzato la testa ha cambiato farmaco e l’ha anticipato. La prenderò finché servirà. Grazie, dottoressa.»' }],
  },
  lymphoma_bite: {
    portrait: 'portrait_nadia',
    arrival: [
      {
        name: 'Caposala Bea',
        text: '«Nuovo invio: Nadia R., sessantadue anni. Linfoma follicolare trattato anni fa, rimasto silente, e ora è tornato. Insegnante in pensione, corregge ancora temi per il liceo qui vicino. Calma ammirevole.»',
        portrait: BEA,
      },
      {
        name: 'Nadia R.',
        text: '«È tornato, dunque. Lo sospettavo. Ho insegnato abbastanza a lungo da saper leggere gli sguardi. Allora, dottoressa, qual è il nuovo piano?»',
        portrait: 'portrait_nadia',
      },
    ],
    intro: [
      { name: 'Nadia R.', text: '«La chemio aveva fatto il suo dovere l’altra volta, ma non per sempre. Questo è diverso, diceva: usa le mie stesse cellule.»' },
      { name: 'Nadia R.', text: '«Un ponte, giusto, tra i miei linfociti T e il linfoma. Mi piace l’idea che sia il mio corpo a finire il lavoro. Mi dica cosa tenere d’occhio.»' },
    ],
    win: [{ name: 'Nadia R.', text: '«I linfonodi si sono sgonfiati e mi sento di nuovo me stessa. Ci hanno pensato i miei linfociti T, con un piccolo aiuto. Grazie, dottoressa: ho dei temi da tornare a correggere.»' }],
  },
}
