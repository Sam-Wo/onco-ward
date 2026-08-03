// Deutsch. Partial<Record<I18nKey, string>> - any key left out falls back to English at runtime, so
// this file can be filled in incrementally. Keys are checked against en.ts (typos won't compile).
// Swiss orthography throughout: always "ss", the eszett is never used. Player-facing UI/instructions and inner monologue use
// informal "du"; in-world spoken dialogue (Bea, patients, family) uses formal "Sie". Medical terms were
// reviewed for consistency, but the user (a German-speaking oncologist) should still spot-check them.
import type { I18nKey } from './en'

export const de: Partial<Record<I18nKey, string>> = {
  // shared chrome
  'common.soundOn': 'Ton: an',
  'common.soundOff': 'Ton: aus',
  'common.musicOn': 'Musik: an',
  'common.musicOff': 'Musik: aus',
  'common.sfxOn': 'Effekte: an',
  'common.sfxOff': 'Effekte: aus',

  // title / load screen
  'intro.title': 'ONCO-WARD',
  'intro.tagline': 'Behandle Krebs mit den Mechanismen, die wirklich wirken.',
  'intro.blurb':
    'Geh über die Station, lies jeden Fall und wähle die Therapie passend zur Biologie - \nund bleib der Resistenz einen Schritt voraus, während sich der Tumor weiterentwickelt.',
  'intro.continue': '▶ Fortsetzen',
  'intro.newGame': 'Neues Spiel',
  'intro.confirmWipe': 'Bestätigen - Spielstand löschen?',
  'intro.start': '▶ Starten',
  'intro.controls': 'WASD / Pfeile zum Bewegen  ·  E zum Interagieren  ·  ein Onkologie-Spiel für einen Spieler',
  'intro.credit': 'erstellt von PFR  ·  {version}',

  // How-to-play card
  'howto.header': 'So wird gespielt',
  'howto.begin': 'Beginnen ▸',
  'howto.labelWhy': 'Warum',
  'howto.labelDo': 'Vorgehen',
  'howto.labelGoal': 'Ziel',

  'howto.mab.title': 'HER2+ Mammakarzinom - Trastuzumab (ADCC)',
  'howto.mab.why': 'Trastuzumab ist ein Antikörper, der die HER2-Rezeptoren markiert, sodass NK-Immunzellen die Tumorzelle zerstören.',
  'howto.mab.action': 'Bewege den Antikörper - zieh ihn mit der Maus oder steuere ihn mit den Pfeiltasten - und dock an jedem HER2-Rezeptor an.',
  'howto.mab.goal': 'Besetze die Rezeptoren, um die Immunzellen zum Angriff zu bringen.',

  'howto.adc.title': 'HER2+ Mammakarzinom - T-DXd (Antikörper-Wirkstoff-Konjugat)',
  'howto.adc.why': 'Ein Antikörper-Wirkstoff-Konjugat trägt einen Chemo-Wirkstoff zu HER2 und setzt ihn dann auch an den Nachbarzellen frei - der Bystander-Effekt.',
  'howto.adc.action': 'Bring das ADC zu den HER2+ Zellen; der Wirkstoff geht auch auf die umliegenden Zellen über.',
  'howto.adc.goal': 'Räume den Tumor ab - auch die antigenarmen Zellen, die der Wirkstoff erreicht.',

  'howto.chemo.title': 'Kolorektales Karzinom - Zytotoxische Chemotherapie',
  'howto.chemo.why': 'Zytotoxische Chemotherapie tötet Zellen während der Teilung - in der S-Phase, wenn ihre DNA aufleuchtet.',
  'howto.chemo.action': 'Setze deinen Impuls so, dass er die Tumorzellen trifft, während sie in der S-Phase leuchten.',
  'howto.chemo.goal': 'Räume den Tumor ab, bevor die Toxizität an Knochenmark und Darm ihr Maximum erreicht.',

  'howto.rlt.title': 'Neuroendokriner Tumor - Lu-177-Radioligandentherapie',
  'howto.rlt.why': 'Die Radioligandentherapie bindet gezielt an SSTR2-Rezeptoren und bestrahlt die Zelle und ihre Nachbarn (Kreuzfeuer).',
  'howto.rlt.action': 'Ziele und feuere den Radioliganden ab; richte das Kreuzfeuer so aus, dass sich ganze Cluster in Ketten abräumen.',
  'howto.rlt.goal': 'Räume jede Welle ab und schone dabei die Nieren.',

  'howto.checkpoint.title': 'Melanom - Checkpoint-Inhibitor',
  'howto.checkpoint.why': 'Checkpoint-Inhibitoren lösen die Bremsen der T-Zellen, sodass sie den Tumor angreifen.',
  'howto.checkpoint.action': 'Durchtrenne die PD-1- / CTLA-4-Bremsen, um die T-Zellen zu befreien, und wirf dann Chemokine ab, um den Schwarm auf den Tumor zu lenken.',
  'howto.checkpoint.goal': 'Räume jede Metastase ab, bevor sich die Immun-Nebenwirkungen häufen.',

  'howto.cart.title': 'B-ALL - CAR-T-Zellen',
  'howto.cart.why': 'CAR-T-Zellen sind so verändert, dass sie CD19 auf den Leukämiezellen erkennen und sich beim Abtöten vermehren.',
  'howto.cart.action': 'Positioniere die CAR-T-Zellen und feuere auf die Blasten. Das Feuern setzt Zytokine frei (CRS) - gib Tocilizumab, das IL-6 blockiert, bevor das CRS zum tödlichen Sturm wird.',
  'howto.cart.goal': 'Räume die Blasten ab, ohne dass das CRS zu einem tödlichen Sturm wird. Tocilizumab ist deine Bremse für die Zytokine.',
  // CAR-T CRS-Coaching (die "Warum Tocilizumab"-Zeile neben dem Patienten), nach Grad eskalierend
  'cart.crs.g1': 'Jede CAR-T-Abtötung setzt Zytokine frei (IL-6). Noch niedrig - der Patient ist stabil.',
  'cart.crs.g2': 'IL-6 steigt → Fieber. Gib Tocilizumab - es blockiert IL-6 und beruhigt das CRS.',
  'cart.crs.g3': 'Zytokine hoch. Gib Tocilizumab (Anti-IL-6R) gegen das CRS, oder halte das Feuer an.',
  'cart.crs.g4': 'Zytokinsturm! Jetzt Tocilizumab - es behandelt das CRS durch IL-6-Blockade, ohne die CAR-T-Zellen auszuschalten.',

  'howto.surgery.title': 'Sarkom - Weite chirurgische Resektion',
  'howto.surgery.why': 'Eine Operation kann heilen, indem sie den gesamten Tumor mit sauberem Rand (R0) entfernt.',
  'howto.surgery.action': 'Arbeite die fünf Schritte ab: Inzision, Ligatur der versorgenden Gefässe, Präparation des Randes, Exzision, Verschluss.',
  'howto.surgery.goal': 'Erreiche einen sauberen R0-Rand ohne starken Blutverlust.',

  'howto.radiation.title': 'Pankreaskarzinom - Strahlentherapie',
  'howto.radiation.why': 'Die Bestrahlung kreuzt viele schwache Strahlen, die sich nur dort zu einer tödlichen Dosis summieren, wo sie sich treffen - im Tumor.',
  'howto.radiation.action': 'Richte die Strahlen so aus, dass sie im Tumor zusammenlaufen, und schone dabei Niere, Darm und Rückenmark.',
  'howto.radiation.goal': 'Erreiche die Zieldosis und halte die gesunden Organe unter ihrer Toleranzgrenze.',

  'howto.bite.title': 'B-ALL-Rezidiv - Blinatumomab (BiTE)',
  'howto.bite.why': 'Blinatumomab ist ein BiTE: Es verbindet eine T-Zelle mit einem CD19+ Blasten, sodass die T-Zelle ihn abtötet.',
  'howto.bite.action': 'Klicke eine T-Zelle an, dann einen CD19+ Blasten in Reichweite, um sie zu verbinden - eine T-Zelle tötet viele.',
  'howto.bite.goal': 'Räume die Blasten ab, ohne ein schweres CRS auszulösen.',

  'howto.tki.title': 'CML - Tyrosinkinase-Inhibitor',
  'howto.tki.why': 'Ein TKI verstopft die ATP-Tasche von BCR-ABL und schaltet so das Signal ab, das die CML antreibt.',
  'howto.tki.action': 'Klicke auf die Tasche, um den Wirkstoff einzusetzen, und setze ihn neu ein, wenn er herausrutscht. Stelle die DOSIS ein (mehr Kontrolle, aber mehr Toxizität) und WECHSLE den Wirkstoff jedes Mal, wenn die Resistenz zurückkehrt.',
  'howto.tki.goal': 'Halte die Blastenlast über drei Therapielinien niedrig - ohne dass die Toxizität ihr Maximum erreicht - um eine dauerhafte Remission zu erreichen.',

  'howto.sepsis.title': 'Febrile Neutropenie - ein Notfall der goldenen Stunde',
  'howto.sepsis.why': 'Nach der Chemotherapie hat der Patient fast keine Neutrophilen, sodass eine Infektion rasch in einen septischen Schock übergehen kann. Eine empirische Antibiotikagabe innerhalb der ersten Stunde ist die eine Massnahme, die über das Überleben entscheidet.',
  'howto.sepsis.action': 'Geh zu einer Station, halte E gedrückt, um zu handeln. Zuerst ERKENNEN: Nimm Kulturen und Laktat ab, um den Schock einzuschätzen - das schaltet das Massnahmenbündel frei. Dann GEBEN: Sauerstoff, Antibiotika, Flüssigkeit und Vasopressoren, falls die Flüssigkeit den Druck nicht hält.',
  'howto.sepsis.goal': 'Antibiotika SCHNELL - die Infektion verschlimmert sich mit jeder Minute - dann halte jeden Vitalwert stabil, während sie zu wirken beginnen. Es ist die echte Sepsis Six: erst Blut abnehmen, dann das Massnahmenbündel geben.',

  // B-ALL two-act bridge (RelapseRoom)
  'relapse.title': 'PATIENTENZIMMER 2 · REZIDIV',
  'relapse.subtitle': 'Monate später ist Milos B-ALL nach der CAR-T-Therapie zurück. Lies das Knochenmark, bevor du dich entscheidest.',
  'relapse.cap1': 'Remission: Wenige CAR-T-Zellen patrouillieren durch ein fast leeres Knochenmark.',
  'relapse.cap2': 'Monate später halten sich die CAR-T-Zellen nicht und verschwinden.',
  'relapse.cap3': 'Die Erkrankung wächst nach, und die Blasten tragen weiterhin CD19 (cyan). Antigen ERHALTEN.',
  'relapse.milo1': '„Das Fieber ist monatelang weggeblieben, Doktor. Aber ich bin wieder ganz müde. Mama sagt, meine Werte sind gefallen.“',
  'relapse.clin1':
    'Milos Leukämie ist zurückgekehrt. Aber das Knochenmark bringt gute Nachrichten. Die Blasten zeigen weiterhin CD19. Die CAR-T-Zellen haben sich einfach nicht lange genug gehalten. Das Ziel sitzt noch genau dort auf der Zelle.',
  'relapse.milo2': '„Die Jägerzellen sind also müde geworden, aber die bösen Zellen tragen immer noch das Erkennungszeichen?“',
  'relapse.clin2': 'Genau. Also gehen wir dasselbe CD19 auf andere Weise an. Ein Medikament, das seine eigenen T-Zellen und den Blasten gleichzeitig packt.',
  'relapse.prompt': 'CD19-POSITIVES Rezidiv. Was ist der nächste Schritt?',
  'relapse.blina': 'Blinatumomab · CD19-BiTE',
  'relapse.cd22': 'Ziel wechseln → CD22',
  'relapse.trap':
    'Moment. Die Rezidivblasten zeigen weiterhin CD19, es gibt also keinen Grund, davon abzurücken. Der CD19-gerichtete BiTE ist der evidenzbasierte Schritt. (CD22 ist für das CD19-negative Rezidiv.)',
  'relapse.proceed': 'Weiter mit Blinatumomab →',
  'relapse.confirm': 'CD19 ist erhalten. Rekrutiere Milos eigene T-Zellen dagegen.',
  'relapse.overnight': 'Monate in der Remission fallen Milos Werte. Das Knochenmark erzählt die Geschichte.',
  'relapse.milo1b': '„Mama ist still geworden, als die Schwester meine Werte vorgelesen hat. Sie wird nur still, wenn es schlimm ist. Ist es schlimm?“',
  'relapse.clin1b': 'Wichtig ist Folgendes, Milo. Das ist nicht der Krebs, der uns überlistet. Die Jägerzellen, die wir geschickt haben, sind einfach nicht auf Patrouille geblieben, und das ist ein Problem, das wir zu lösen wissen.',
  'relapse.milo2b': '„Okay. Aber ich will nicht, dass das Fieber wiederkommt. Wirklich nicht.“',

  // HER2 two-act bridge (RebiopsyRoom)
  'rebiopsy.title': 'PATIENTENZIMMER 1 · REBIOPSIE',
  'rebiopsy.subtitle': 'Wochen später ist Danas Tumor trotz des Antikörpers nachgewachsen. Lies die Rebiopsie, bevor du dich entscheidest.',
  'rebiopsy.cap1': 'Nach Trastuzumab: Die HER2-hohe Tumormasse (hell) räumt sich ab.',
  'rebiopsy.cap2': 'Ein nackter Antikörper braucht dichtes HER2. An den HER2-niedrigen Klonen rutscht er ab.',
  'rebiopsy.cap3': 'Wochen später wächst ein Knoten nach. Die Rebiopsie ergibt HER2-NIEDRIG (schwach). Gleicher Tumor, weniger Ziel.',
  'rebiopsy.dana1': '„Sie haben mir gesagt, der erste Scan sah heller aus. Ich habe es auch gesehen. Warum jetzt das Medikament wechseln?“',
  'rebiopsy.clin1':
    'Der Antikörper hat seine Arbeit getan. Er hat die Zellen mit viel HER2 abgeräumt. Aber der Tumor ist aus Klonen nachgewachsen, die nur wenig davon bilden. Die Rebiopsie ergibt HER2-niedrig. Das Ziel ist noch da, nur zu spärlich, als dass ein nackter Antikörper greifen könnte.',
  'rebiopsy.dana2': '„Das neue ist also stärker?“',
  'rebiopsy.clin2': 'Klüger. Es steuert HER2 genauso zielsicher an, trägt aber einen Chemo-Wirkstoff. Es dockt an den wenigen HER2-hohen Zellen an, und der Wirkstoff schwappt auch auf die HER2-niedrigen Nachbarn über.',
  'rebiopsy.prompt': 'Die Rebiopsie ist HER2-NIEDRIG. Was nun?',
  'rebiopsy.adc': 'Wechsel zu T-DXd · ADC',
  'rebiopsy.keep': 'Weiter auf Trastuzumab setzen',
  'rebiopsy.trap':
    'Ein nackter Antikörper braucht dichtes HER2, um die Immunzellen zum Angriff zu rufen, und rutscht an HER2-niedrigen Zellen ab. Gleiches Ziel, falscher Transportweg. Du brauchst einen Wirkstoff, der sie erreicht. Das ist das ADC.',
  'rebiopsy.confirm': 'Also T-DXd. Binde die HER2-hohen Zellen und lass den Wirkstoff die HER2-niedrigen Nachbarn erreichen.',
  'rebiopsy.dayslater': 'Zwei Wochen später. Die Masse, die dahingeschmolzen war, hat einen neuen Knoten hervorgebracht, und die Rebiopsienadel geht erneut hinein.',
  'rebiopsy.dana1b': '„Ich hatte mir endlich erlaubt zu glauben, dass es wirkt. Und jetzt sagen Sie mir, dass er schon einen Weg drumherum gefunden hat?“',
  'rebiopsy.clin1b': 'Nicht der ganze Tumor, Dana. Nur ein hartnäckiges Nest, das kaum noch HER2 zeigt. Das ist nicht der Krebs, der die Idee schlägt. Genau dieses Medikament braucht nur ein dichteres Ziel, als diese Zellen es jetzt bieten.',
  'rebiopsy.dana2b': '„Zwei Kinder zu Hause, Doktor. Was auch immer mir die besten Chancen gibt. Machen wir es.“',

  // Relapse re-presentation at the Tumor Board
  'board.relapse.her2.l1': 'Als Nächstes auf der Liste steht Dana R., wieder aufgenommen. Sechs Wochen nach dem Antikörper ist ein neuer Knoten an ihrer Brustwand aufgetaucht, und die Rebiopsie hat sich verändert.',
  'board.relapse.her2.l2': '„Ich dachte, wir hätten ihn besiegt, Doktor. Sie sagten, der letzte Scan sah sauber aus…“',
  'board.relapse.bcell.l1': 'Als Nächstes ist Milo T., wieder auf der Station. Seine Werte sind zu Hause gestiegen, und seine Mutter hat ihn über Nacht sofort hergebracht.',
  'board.relapse.bcell.l2': '„Das Fieber ist wiedergekommen. Sie haben mir gesagt, die reparierten Zellen gewinnen…“',

  // Universal "leave this minigame early" hatch
  'exit.button': '‹ Verlassen',
  'exit.title': 'Diesen Fall verlassen?',
  'exit.campaign': 'Du kannst ihn von der Station aus wieder aufnehmen. Es ist noch nichts gespeichert.',
  'exit.practice': 'Den Simulator verlassen und zurückgehen?',
  'exit.leave': 'Verlassen',
  'exit.stay': 'Bleiben',

  // Story arc
  'story.nurse': 'Schwester Bea',
  'story.you': 'Du',

  // Day-1 cold-open: the bike ride in
  'story.day1.title': 'Tag Eins · Morgen',
  'story.commute.l1': 'Die Fahrt zur Arbeit ist der ruhige Teil des Tages. Kein Piepen, keine Telefone. Nur du und die Strasse.',
  'story.commute.l2': 'Am Park vorbei, dieselben Hundebesitzer. Der verlockende Duft von frischem Brot, der von der Bäckerei herüberweht. Die Stadt erwacht um dich herum, während du die Fälle des Tages im Kopf durchgehst.',
  'story.commute.l3': 'Jeder Name auf dieser Liste ist jemand, der heute Morgen mit Angst aufgewacht ist. Sie sind der Grund, warum du ein bisschen kräftiger in die Pedale trittst. Die Biologie ist das Rätsel, das du lösen musst.',
  'story.commute.l5': 'Ein Reiher hebt vom Wasser ab, als du vorbeifährst. Irgendwo eine Schulglocke, ein grummelnder Müllwagen. Die gewöhnliche Welt geht ihren Gang. Genau dafür kämpfst du eigentlich.',
  'story.commute.l6': 'Du gehst die Liste noch einmal durch. Die Antikörperfälle, die mit Zelltherapie, die zwei, die dich nachts wachgehalten haben. Ein Plan für jeden von ihnen.',
  'story.commute.l4': 'Als das Krankenhaus in Sicht kommt, ist dein Kopf klar. Fahrrad abstellen, Ausweis an. Sehen wir, wer auf der Liste steht.',

  // Day-1 greeting: the charge nurse
  'story.day1.l1': 'Guten Morgen, Doktor. Gute Fahrt gehabt? Ich bin Bea, die Stationsleitung. Ich bin heute Ihr Kompass auf der Station.',
  'story.day1.l2': 'Drei neue auf der Liste heute Morgen. Lesen Sie jeden Fall, wählen Sie die Behandlung passend zur Biologie, und behalten Sie die im Auge, die wiederkommen. In den nächsten Tagen kommen weitere Namen dazu. Los geht es. Ich bin gleich hier.',
  'story.day1.idle': '„Die Liste ist bereit, wenn Sie es sind, Doktor. Rufen Sie einfach, wenn Sie etwas brauchen.“',
  'story.day1.back': 'Wieder guten Morgen, Doktor. Die Liste ist ungefähr so, wie Sie sie verlassen haben. Gehen Sie ruhig durch, die Station wartet.',

  // Ward-round day transitions
  'story.saved': 'Fortschritt gespeichert',
  'story.libraryNew': '✦ Neues Material in der Bibliothek freigeschaltet',
  'story.researchNudge': '◆ Neu auf der Station - lies dich in der Bibliothek ein, bevor du behandelst',
  'story.break.eyebrow': 'SCHICHTMITTE',
  'story.break.title': 'Eine Minute im Pausenraum',
  'story.break.l1': 'Nur eine Minute Verschnaufpause. Der Tee ist heiss, der Piepser still. Dann geht es weiter.',
  'story.break.bea': 'Sie sind seit der Übergabe auf den Beinen, Doktor. Fünf Minuten im Pausenraum - die Station hält das aus, und ich rufe, wenn nicht. Gehen Sie ruhig.',
  'story.dusk.title': 'Abenddämmerung auf der Station',
  'story.dusk.fetch': 'Damit sind alle für die Nacht versorgt, Doktor. Lassen Sie die Akten liegen. Kommen Sie mit mir in den Pausenraum.',
  'story.dusk.l1': 'Damit ist die Station für die Nacht versorgt, Doktor. Sie haben es heute gut gemacht mit denen.',
  'story.dusk.l2': 'Gehen Sie nach Hause und schlafen Sie. Das Nachtteam hat die Station, und ich rufe Sie an, falls es sein muss.',
  'story.dusk.d2.l1': 'Der erste richtige Tag, und jedes Bett darauf für die Nacht versorgt. Das ist nicht nichts, Doktor.',
  'story.dusk.d2.l2': 'Ab nach Hause mit Ihnen - das Nachtteam hat die Station, und ich rufe Sie an, falls es sein muss.',
  'story.dusk.d3.l1': 'Ein paar von ihnen haben heute die Wende geschafft. Sie haben die Stellung gehalten, und sie haben es gespürt.',
  'story.dusk.d3.l2': 'Schlafen Sie etwas. Die, die Ihnen noch im Kopf herumgehen, halten bis morgen durch, und ich auch.',
  'story.dusk.d4.l1': 'Sie haben diesen abwesenden Blick, den Sie bekommen, wenn Ihnen die schweren Fälle nachgehen.',
  'story.dusk.d4.l2': 'Fast durch die Woche. Nach Hause, Doktor - ein müder Kopf hilft niemandem. Ich halte heute Nacht die Stellung.',
  'story.sendoff.l1': 'Das ist der Letzte, Doktor. Jedes Bett auf dieser Station versorgt - und jeder Einzelne von ihnen geht nach Hause. Zwanzig Jahre mache ich das jetzt. An manchen Tagen läuft es nicht so. Heute schon.',
  'story.sendoff.l2': 'Gehen Sie jetzt. Holen Sie Ihr Fahrrad, schnappen Sie etwas Luft - Sie haben sich die Fahrt nach Hause verdient. Ich sorge dafür, dass die Station gut versorgt ist.',
  'story.sepsis.corridor1': 'Akten unterschrieben. Die Station ist endlich ruhig. Ich brauche eine Minute frische Luft, bevor ich umfalle.',
  'story.sepsis.corridor2': 'Die Feuertür am Ende des Flurs führt auf die Terrasse. Nur eine Minute dort oben. Dann nach Hause.',
  'story.sepsis.reflect1': 'Das haben Sie gut gemacht, Doktor. Kulturen abgenommen und Breitbandantibiotika innerhalb der Stunde - genau so gehört ein neutropenes Fieber behandelt. Arun ist stabil, und sein Fieber dreht schon.',
  'story.sepsis.reflect2': 'Ein hartes Ende für eine Schicht, das schon. Setzen Sie sich einen Moment, dann ab nach Hause - das Nachtteam hat ihn, und ich rufe Sie in der Sekunde an, in der sich etwas ändert.',
  'story.dawn.title': 'Tag {n} · Morgen',

  // Milo's mom cutscene
  'story.mum.name': 'Milos Mutter',
  'story.mum.pre1': 'Doktor - Entschuldigung, haben Sie eine Sekunde? Ich bin Milos Mutter. Man hat gesagt, Sie sind diejenige, die ihn heute übernimmt. Die, die seine eigenen Blutzellen so herrichtet, dass sie dagegen vorgehen.',
  'story.mum.pre2': 'Er ist neun. Er schläft immer noch mit dem Licht im Flur. Ich breche Ihnen nicht zusammen, versprochen - ich brauche nur, dass Sie ehrlich zu mir sind. Wird das funktionieren?',
  'story.mum.predoc': 'Ich beschönige es nicht. Es ist eine ernste Erkrankung, und ich verspreche Ihnen keine Zahl. Aber es ist ein guter Plan, genau auf seine Leukämie gerichtet, und ich kümmere mich um ihn, als wäre er mein eigenes Kind. Gehen Sie zu ihm und setzen Sie sich - ich komme und finde Sie, sobald es etwas zu berichten gibt.',
  'story.mum.post1': 'Die Schwester hat mir gesagt, seine Werte sind sauber zurückgekommen. Ich habe sie es zweimal sagen lassen. Er sitzt aufrecht im Bett, will Pommes und hört nicht auf zu reden.',
  'story.mum.post2': 'Mir fehlen die Worte, Doktor. Sie haben mir meinen Jungen zurückgegeben. Er hat mir das Versprechen abgenommen, es Ihnen zu sagen - die bösen Zellen haben verloren.',
  'story.mum.postdoc': 'Den schweren Teil hat er gemacht, ehrlich. Gehen Sie rein - er fragt nach Ihnen.',

  // Bedside "recovering" lines
  'story.pending.her2': '„Der erste Scan sah heller aus. Sie haben es auch gesehen, oder? Ich bin nur wieder so müde. Sie haben noch eine Biopsie eingeschickt…“',
  'story.pending.bcell': '„Mir geht es gut! Ehrlich. Aber die Schwester nimmt mir dauernd Blut ab. Das heisst, irgendetwas stimmt nicht, oder?“',

  // After the 2nd case cleared
  'story.coffee1.title': 'Tag Eins · ein Moment',
  'story.coffee1.l1': 'Zwei gesehen, zwei versorgt. Los - fünf Minuten und ein schlechter Automatenkaffee. Sie haben sich beides verdient.',
  'story.coffee1.l2': 'Nehmen Sie den Platz am Fenster, den, wo Sie die Monitore noch hören. Wir machen nie ganz Feierabend, oder?',

  // After the 3rd case
  'story.day2.title': 'Tag Eins · Abenddämmerung',
  'story.day2.l1': 'Damit ist die Visite erledigt. Licht gedimmt, Familien nach Hause gegangen, die gute Art von Ruhe auf der Station.',
  'story.day2.l2': 'Gehen Sie nach Hause, Doktor. Schlafen Sie. Die Akten halten bis morgen - ich piepse Sie an, falls nicht.',
  'story.day2.l3': '…Morgen. Der Kessel ist aufgesetzt, die Sonne kaum auf. Frische Namen auf der Liste - bereit, wenn Sie es sind.',

  // After the 5th case
  'story.coffee2.title': 'Tag Zwei · ein Moment',
  'story.coffee2.l1': 'Halbzeit am zweiten Tag. Sie finden allmählich den Rhythmus des Hauses.',
  'story.coffee2.l2': 'Setzen Sie sich. Atmen Sie. Die Tumoren laufen in den nächsten fünf Minuten nicht weg - und wir auch nicht.',

  // After the 6th case
  'story.day3.title': 'Tag Zwei · Abenddämmerung',
  'story.day3.l1': 'Zwei Tage geschafft. Sehen Sie sich die Liste an - mehr davon in der guten Spalte als zu Beginn.',
  'story.day3.l2': 'Ruhen Sie sich aus. Morgen ist die Liste kurz - aber es sind die kniffligen, die, die sich wehren.',
  'story.day3.l3': '…Letzter Morgen. Zwei Namen übrig. Bringen wir zu Ende, was wir angefangen haben.',

  // After all 8 cases
  'story.epilogue.title': 'Die Station · Morgenvisite',
  'story.epilogue.l1': 'Das sind alle. Acht Patienten, und jeder Einzelne von ihnen geht nach Hause.',
  'story.epilogue.l2': 'Manche der Tumoren sind am ersten Medikament vorbeigekommen. Sie haben die Behandlung angepasst und mit ihnen Schritt gehalten. Das ist die Arbeit.',
  'story.epilogue.l3': 'Gehen Sie. Nehmen Sie den langen Weg hinaus, an den Betten vorbei. Ihretwegen sind wir hier.',

  // The ride home
  'story.home.title': 'Die Fahrt nach Hause',
  'story.home.l1': 'Letzter Patient abgezeichnet. Ausweis zurück in die Schale, die Station ans Nachtteam übergeben. Dieselbe Strasse nach Hause, diesmal in die andere Richtung.',
  'story.home.l2': 'Alle auf der Liste haben es geschafft. So läuft es nicht immer, und du machst das lange genug, um das zu wissen. Heute Abend ging es gut.',
  'story.home.l3': 'Keiner von ihnen hielt still. Jedes Mal, wenn sich ein Tumor veränderte, hast du die Behandlung angepasst, und diesmal bist du mitgekommen.',
  'story.home.l4': 'Das Licht sinkt über den Hügeln. Morgen wird es neue Namen geben. Für den Moment fährst du einfach.',

  // Diagnostic Quiz
  'quiz.station.title': 'Diagnose-Quiz',
  'quiz.station.sub': 'teste dein diagnostisches Denken',
  'quiz.station.head': 'DIAGNOSE-QUIZ - wähle die Therapie passend zur Biologie',
  'quiz.station.count': '{n} Fragen',

  'quiz.progress': 'Frage {n} von {total}',
  'quiz.scoreRunning': 'Punkte: {score}',
  'quiz.clueLabel': 'SCHLÜSSELHINWEIS',
  'quiz.badgeCorrect': '✓ Richtig',
  'quiz.badgeWrong': '✗ Nicht ganz',
  'quiz.next': 'Nächste Frage ▸',
  'quiz.seeResults': 'Ergebnisse ansehen ▸',
  'quiz.retry': '↻ Quiz wiederholen',

  'quiz.resultsHead': 'QUIZ ABGESCHLOSSEN',
  'quiz.resultsScore': 'Du hast {score} / {total} erreicht',
  'quiz.resultPerfect': 'Fehlerlos - ein praktizierender Onkologe würde zustimmend nicken.',
  'quiz.resultGood': 'Starke Leistung - das diagnostische Grundverständnis sitzt.',
  'quiz.resultOkay': 'Ein solider Anfang - schau dir die Fälle auf der Station noch einmal an und versuch es erneut.',

  // Q1
  'quiz.q1.stem': 'Ein Mammatumor wird auf HER2 getestet. Der Pathologe berichtet eine starke, vollständige membranöse Anfärbung, bewertet mit 3+.',
  'quiz.q1.clue': 'HER2-Immunhistochemie 3+ - eine starke, vollständige Membranfärbung.',
  'quiz.q1.o1': 'Trastuzumab, ein Anti-HER2-Antikörper',
  'quiz.q1.o2': 'Imatinib, ein BCR-ABL-Inhibitor',
  'quiz.q1.o3': 'Ein Checkpoint-Inhibitor',
  'quiz.q1.o4': 'Lu-177-DOTATATE-Radioligandentherapie',
  'quiz.q1.explain': 'Ein HER2-Score von 3+ bedeutet, dass das Ziel reichlich und spezifisch vorhanden ist, sodass ein Anti-HER2-Antikörper wie Trastuzumab die Zellen für die Abtötung durch das Immunsystem (ADCC) markieren kann.',

  // Q2
  'quiz.q2.stem': 'Nach einem anfänglichen Ansprechen auf Trastuzumab wächst der Mammatumor nach. Die Rebiopsie ergibt nun HER2-niedrig.',
  'quiz.q2.clue': 'Die Rebiopsie ist HER2-niedrig - derselbe Tumor, aber weit weniger Ziel auf jeder Zelle.',
  'quiz.q2.o1': 'Wechsel zu einem HER2-Antikörper-Wirkstoff-Konjugat wie T-DXd',
  'quiz.q2.o2': 'Den nackten Antikörper höher dosieren',
  'quiz.q2.o3': 'Jede HER2-gerichtete Therapie beenden',
  'quiz.q2.o4': 'Einen Anti-EGFR-Antikörper hinzufügen',
  'quiz.q2.explain': 'Ein nackter Antikörper braucht dichtes HER2, um die Immunzellen für die Abtötung zu rekrutieren, und rutscht an HER2-niedrigen Zellen ab. Ein Antikörper-Wirkstoff-Konjugat liefert einen Wirkstoff, der auch auf die HER2-niedrigen Nachbarn überschwappt - der Bystander-Effekt.',

  // Q3
  'quiz.q3.stem': 'Ein Kind mit B-ALL erleidet nach einer CD19-CAR-T-Therapie ein Rezidiv. Die Durchflusszytometrie zeigt, dass die Rezidivblasten weiterhin CD19 tragen.',
  'quiz.q3.clue': 'Die Rezidivblasten bleiben CD19-positiv - das Ziel sitzt weiterhin auf der Zelle.',
  'quiz.q3.o1': 'Blinatumomab, ein CD19-BiTE',
  'quiz.q3.o2': 'Das Ziel auf CD22 wechseln',
  'quiz.q3.o3': 'Das identische CAR-T wiederholen und erwarten, dass es sich diesmal hält',
  'quiz.q3.o4': 'Ein Anti-HER2-Antikörper',
  'quiz.q3.explain': 'CD19 ist erhalten, also bleib CD19-gerichtet - ein CD19-BiTE (Blinatumomab) verbindet eine T-Zelle mit jedem Blasten. Eine CD22-gerichtete Therapie ist dem CD19-negativen Rezidiv vorbehalten.',

  // Q4
  'quiz.q4.stem': 'Ein Melanom wird vor der Behandlung profiliert. Es weist eine hohe Tumormutationslast auf und exprimiert PD-L1.',
  'quiz.q4.clue': 'Hohe Tumormutationslast plus PD-L1 - ein hochgradig immunogener Tumor.',
  'quiz.q4.o1': 'Ein Checkpoint-Inhibitor, der die Bremsen der T-Zellen löst',
  'quiz.q4.o2': 'Ein BCR-ABL-Tyrosinkinase-Inhibitor',
  'quiz.q4.o3': 'Lu-177-DOTATATE-Radioligandentherapie',
  'quiz.q4.o4': 'Ein Anti-HER2-Antikörper',
  'quiz.q4.explain': 'Eine hohe Mutationslast und PD-L1 machen den Tumor für das Immunsystem sichtbar, daher ist die Erstlinie eine Checkpoint-Blockade - sie befreit die patienteneigenen T-Zellen, statt einen Wirkstoff zu liefern, der die Zelle direkt abtötet.',

  // Q5
  'quiz.q5.stem': 'Bei demselben Melanom wird zusätzlich eine BRAF-V600E-Mutation festgestellt.',
  'quiz.q5.clue': 'BRAF V600E - ein MAPK-Wachstumsschalter, der im Ein-Zustand festhängt.',
  'quiz.q5.o1': 'Kombinierte BRAF- und MEK-Inhibitoren',
  'quiz.q5.o2': 'Ein BCR-ABL-Tyrosinkinase-Inhibitor',
  'quiz.q5.o3': 'Ein Anti-CD19-CAR-T',
  'quiz.q5.o4': 'Ein SSTR2-Radioligand',
  'quiz.q5.explain': 'V600E hält die MAPK-Kaskade dauerhaft aktiv. Blockiert man BRAF zusammen mit dem nachgeschalteten MEK, wird das Signal abgeschaltet, und der kombinierte MEK-Inhibitor dämmt zudem die Resistenz ein.',

  // Q6
  'quiz.q6.stem': 'Über viele Tumorarten hinweg sagt ein Biomarker den Nutzen eines Checkpoint-Inhibitors stark voraus.',
  'quiz.q6.clue': 'Welches Merkmal weist einen Tumor als wahrscheinlich immuntherapie-empfindlich aus?',
  'quiz.q6.o1': 'Mismatch-Reparatur-Defizienz (MSI-high)',
  'quiz.q6.o2': 'Eine KRAS-G12-Mutation',
  'quiz.q6.o3': 'HER2-Amplifikation',
  'quiz.q6.o4': 'Eine BCR-ABL1-Fusion',
  'quiz.q6.explain': 'Mismatch-Reparatur-defiziente (MSI-high) Tumoren häufen viele Mutationen an, was sie immunogen und empfänglich für eine Checkpoint-Blockade macht - anders als ein Mismatch-Reparatur-profizienter (MSS) Tumor.',

  // Q7
  'quiz.q7.stem': 'Ein Kolonadenokarzinom wird profiliert: KRAS-mutiert, BRAF-Wildtyp und Mismatch-Reparatur-profizient (MSS).',
  'quiz.q7.clue': 'KRAS-mutiert und MSS - sowohl die zielgerichtete als auch die immunologische Tür ist verschlossen.',
  'quiz.q7.o1': 'Ein zytotoxisches Chemotherapie-Grundgerüst wie FOLFOX',
  'quiz.q7.o2': 'Ein Anti-EGFR-Antikörper',
  'quiz.q7.o3': 'Ein Checkpoint-Inhibitor',
  'quiz.q7.o4': 'Ein HER2-Antikörper-Wirkstoff-Konjugat',
  'quiz.q7.explain': 'Eine KRAS-Mutation wirkt nachgeschaltet von EGFR, daher können Anti-EGFR-Antikörper nicht helfen; MSS sagt voraus, dass auch ein Checkpoint-Inhibitor nicht wirkt. So bleibt die zytotoxische Chemotherapie, um die Hauptarbeit zu leisten.',

  // Q8
  'quiz.q8.stem': 'Ein gut differenzierter neuroendokriner Tumor leuchtet im Ga-68-DOTATATE-PET intensiv auf.',
  'quiz.q8.clue': 'Intensive SSTR2-Aufnahme im Ga-68-DOTATATE - der Rezeptor ist auf dem Tumor bestätigt.',
  'quiz.q8.o1': 'Lu-177-DOTATATE-Radioligandentherapie',
  'quiz.q8.o2': 'Die Anreicherung in der Bildgebung schliesst jede zielgerichtete Behandlung aus',
  'quiz.q8.o3': 'Ein Anti-HER2-Antikörper',
  'quiz.q8.o4': 'BRAF- und MEK-Inhibitoren',
  'quiz.q8.explain': 'Das ist Theranostik: Man bildet das SSTR2-Ziel mit Ga-68 ab und behandelt dann genau dasselbe Ziel mit Lu-177-DOTATATE, dessen Betateilchen auch benachbarte Zellen im Kreuzfeuer treffen. Die Nieren sind das dosislimitierende Organ.',

  // Q9
  'quiz.q9.stem': 'Ein lokalisiertes, hochgradiges Weichteilsarkom wird zur Operation in kurativer Absicht in den OP gebracht.',
  'quiz.q9.clue': 'Was definiert eine adäquate Tumorresektion?',
  'quiz.q9.o1': 'Eine R0-Resektion - mikroskopisch tumorfreie Ränder',
  'quiz.q9.o2': 'Eine R1-Resektion - Tumorzellen am markierten Rand',
  'quiz.q9.o3': 'Ein Debulking, das bewusst sichtbaren Tumor belässt',
  'quiz.q9.o4': 'Nur eine erneute Biopsie',
  'quiz.q9.explain': 'R0 bedeutet, dass der gesamte Tumor mitsamt einem Saum aus gesundem Gewebe mit tumorfreien Rändern entfernt wird. Ein positiver Rand (R1, Tumor am markierten Rand) ist der stärkste Treiber des Lokalrezidivs.',

  // Q10
  'quiz.q10.stem': 'Ein Pankreaskopfkarzinom wird mit einem Pankreas-Protokoll-CT gestagt. Der Tumor umschliesst die Arteria mesenterica superior um mehr als 180 Grad.',
  'quiz.q10.clue': 'Der Tumor umschliesst eine grosse Arterie (die SMA) - lokal fortgeschrittene Erkrankung.',
  'quiz.q10.o1': 'Radiochemotherapie, weil der Tumor nicht resektabel ist',
  'quiz.q10.o2': 'Eine sofortige kurative Whipple-Resektion',
  'quiz.q10.o3': 'Ein Checkpoint-Inhibitor allein',
  'quiz.q10.o4': 'Es ist keine Behandlung nötig',
  'quiz.q10.explain': 'Die arterielle Ummauerung macht den Tumor lokal fortgeschritten und nicht resektabel - die Chirurgie kann keinen tumorfreien Rand erreichen. Die Bestrahlung übernimmt die Führung, indem sie ihre Strahlen im Kreuzfeuer auf den Tumor richtet und dabei Niere, Darm und Rückenmark schont.',

  // Q11
  'quiz.q11.stem': 'Ein Patient mit chronischer myeloischer Leukämie trägt die BCR-ABL1-Fusion, die durch das Philadelphia-Chromosom entsteht.',
  'quiz.q11.clue': 'BCR-ABL1 ist eine einzelne, konstitutiv aktive Tyrosinkinase, die die Erkrankung antreibt.',
  'quiz.q11.o1': 'Ein Tyrosinkinase-Inhibitor wie Imatinib',
  'quiz.q11.o2': 'Ein Checkpoint-Inhibitor',
  'quiz.q11.o3': 'Radioligandentherapie',
  'quiz.q11.o4': 'Weite chirurgische Resektion',
  'quiz.q11.explain': 'Eine einzige, dauerhaft aktive Kinase treibt die gesamte Leukämie an, was sie zum idealen Ziel macht - ein Tyrosinkinase-Inhibitor verstopft ihre ATP-Tasche und schaltet das Signal ab.',

  // Q12
  'quiz.q12.stem': 'Unter einem TKI der ersten Generation erwirbt die CML eine T315I-Gatekeeper-Mutation, und das BCR-ABL1-Transkript steigt wieder an.',
  'quiz.q12.clue': 'Die T315I-Gatekeeper-Mutation ist resistent gegen Imatinib und die üblichen ATP-Taschen-TKIs der zweiten Generation.',
  'quiz.q12.o1': 'Ponatinib oder Asciminib',
  'quiz.q12.o2': 'Imatinib',
  'quiz.q12.o3': 'Nilotinib',
  'quiz.q12.o4': 'Dasatinib',
  'quiz.q12.explain': 'T315I blockiert die ATP-Taschen-TKIs. Ponatinib reicht über den Gatekeeper hinaus, und Asciminib bindet an die separate allosterische (Myristoyl-)Tasche, sodass beide gegen T315I aktiv bleiben.',

  // Febrile-neutropenic sepsis emergency (SepsisRoom)
  'sepsis.title': 'STATION · 3 UHR - FEBRILE NEUTROPENIE',
  'sepsis.subtitle': 'Arun ist nach seiner Chemotherapie neutropen und hat über Nacht Fieber bekommen. Erkenne die Sepsis und stabilisiere ihn, bevor die goldene Stunde abläuft.',
  'sepsis.patientName': 'Arun P., 58',
  // clock strip
  'sepsis.goldenHour': 'GOLDENE STUNDE',
  'sepsis.ghHint': 'Antibiotika fällig innerhalb von 60 Minuten',
  'sepsis.minLabel': 'MIN {min} / 60',
  'sepsis.abxStatus': 'ANTIBIOTIKA',
  'sepsis.abxNotGiven': 'NICHT GEGEBEN',
  'sepsis.abxGivenAt': 'GEGEBEN · {min} min',
  'sepsis.pastHour': 'GOLDENE STUNDE VERSTRICHEN',
  // vitals
  'sepsis.vitalsTitle': 'VITALWERTE',
  'sepsis.vTemp': 'Temperatur',
  'sepsis.vHr': 'Herzfrequenz',
  'sepsis.vBp': 'Systolischer Blutdruck',
  'sepsis.vSpo2': 'Sauerstoffsättigung',
  // right-hand workup readout
  'sepsis.statusTitle': 'SEPSIS-DIAGNOSTIK',
  'sepsis.shockRisk': 'Schockrisiko',
  'sepsis.lactateLabel': 'Laktat',
  'sepsis.lactatePending': 'Blut abnehmen',
  'sepsis.lactateVal': '{val} mmol/l',
  'sepsis.abxTimeLabel': 'Antibiotikazeit',
  'sepsis.abxTimeVal': '{min} min',
  // action buttons
  'sepsis.actCultures': 'Blutkulturen',
  'sepsis.actAbx': 'i.v. Antibiotika',
  'sepsis.actFluids': 'i.v. Flüssigkeit',
  'sepsis.actOxygen': 'Sauerstoff',
  'sepsis.actLabs': 'Reevaluation / Laktat',
  'sepsis.actEscalate': 'Eskalieren + Vasopressoren',
  'sepsis.doneCultures': 'Kulturen ✓',
  'sepsis.doneAbx': 'Antibiotika ✓',
  'sepsis.doneOxygen': 'Sauerstoff · L{lvl}',
  'sepsis.doneLabs': 'Blut ✓',
  'sepsis.doneEscalate': 'Intensiv + Vasopressoren ✓',
  'sepsis.fluidsCount': 'i.v. Flüssigkeit ×{n}',
  // one-pair-of-hands task strip
  'sepsis.taskDoing': 'GERADE',
  'sepsis.taskIdle': 'bereit - wähle die nächste Priorität',
  'sepsis.taskBusy': 'Eins nach dem anderen - deine Hände sind voll',
  // action toasts
  'sepsis.flashCultures': 'Kulturen abgenommen',
  'sepsis.flashAbx': 'Empirische Antibiotika laufen',
  'sepsis.flashFluids': 'Flüssigkeitsbolus gegeben',
  'sepsis.flashOxygen': 'Sauerstoff erhöht',
  'sepsis.flashLabs': 'Blut abgenommen · Laktat {val}',
  'sepsis.flashEscalate': 'Oberarzt + Intensiv · Vasopressoren gestartet',
  'sepsis.flashOverload': 'Flüssigkeitsüberladung - seine Sättigung fällt',
  'sepsis.flashPressorsEarly': 'Erst Flüssigkeit versuchen - spricht er auf Volumen an?',
  'sepsis.flashReassess': 'Reevaluation: {read}',
  // deterioration events
  'sepsis.evDesat': 'ENTSÄTTIGUNG - Sauerstoff erhöhen',
  'sepsis.evHypo': 'DRUCK FÄLLT - Flüssigkeit geben',
  'sepsis.evCaught': 'Abgefangen ✓',
  'sepsis.evRigor': 'SCHÜTTELFROST - Fieber schiesst hoch; die Antibiotika brechen es',
  // triage interaction hints
  'sepsis.pAct': 'E  ·  {item}',
  'sepsis.pHold': 'E halten  ·  {item}',
  'sepsis.pDone': 'erledigt',
  'sepsis.pLockFluids': 'erst Flüssigkeit geben',
  'sepsis.pCultFirst': 'erst Kulturen abnehmen',
  'sepsis.pAssess': 'erst beurteilen',
  'sepsis.pShock': 'SEPTISCHER SCHOCK  ·  Laktat {v}',
  'sepsis.pSepsis': 'SEPSIS  ·  Laktat {v}',
  'sepsis.takeHdr': 'ABNEHMEN - erkennen',
  'sepsis.giveHdr': 'GEBEN - stabilisieren',
  'sepsis.pAbxWait': 'ANTIBIOTIKA nicht gegeben  ·  {min} min',
  'sepsis.pAbxDone': 'Antibiotika gegeben nach {min} min  ✓',
  'sepsis.pEdema': 'beginnendes Lungenödem  ·  Flüssigkeit drosseln, Vasopressoren starten',
  'sepsis.pLac': 'Lak {v}',
  // frantic-bedside interaction hints
  'sepsis.moveHint': 'Geh zu einer Station und leg los',
  'sepsis.actHint': '{verb}  ·  {item}',
  'sepsis.verbTap': 'E zum Hochdrehen',
  'sepsis.verbHold': 'E halten zum Abnehmen',
  'sepsis.verbStop': 'E zum Starten, erneut E zum STOPPEN im grünen Bereich',
  'sepsis.verbBalance': 'E erhöht die Rate; halte den Blutdruck im Zielbereich',
  'sepsis.verbSteady': 'E halten + mit A/D steuern, um in der Vene zu bleiben',
  'sepsis.verbSequence': 'E zum Anstechen, dann E halten zum Entlüften',
  'sepsis.interrupted': 'zu früh losgelassen',
  'sepsis.busyNudge': 'schon erledigt',
  // micro-action captions shown over the doctor while she works
  'sepsis.mStop': 'STOPP im Grünen',
  'sepsis.mBalance': 'Blutdruck im Zielbereich halten',
  'sepsis.mSteady': 'in der Vene halten',
  'sepsis.mSpike': 'E: Beutel anstechen',
  'sepsis.mPrime': 'E halten: Leitung entlüften',
  'sepsis.mDraw': 'Blutabnahme…',
  // Sepsis Six checklist
  'sepsis.sixTitle': 'SEPSIS SIX',
  'sepsis.sixCultures': 'Blutkulturen',
  'sepsis.sixLactate': 'Serumlaktat',
  'sepsis.sixAbx': 'i.v. Antibiotika',
  'sepsis.sixFluids': 'i.v. Flüssigkeit',
  'sepsis.sixOxygen': 'Sauerstoff',
  'sepsis.sixPressors': 'Vasopressoren (falls refraktär)',
  // reassessment reads
  'sepsis.readAbx': 'Antibiotika laufen noch nicht - oberste Priorität',
  'sepsis.readBp': 'Druck niedrig - erst Flüssigkeit, dann Vasopressoren, wenn refraktär',
  'sepsis.readSpo2': 'Sättigung niedrig - Sauerstoff erhöhen',
  'sepsis.readTemp': 'Fieber steigt weiter - die Antibiotika brechen es',
  'sepsis.readOk': 'entwickelt sich in die richtige Richtung - halte den Kurs',
  'sepsis.hint': 'Du hast nur ein Paar Hände - Massnahmen brauchen Zeit. Antibiotika innerhalb der Stunde haben Vorrang; warte nicht auf die Kulturen.',
  // win
  'sepsis.winTag': 'ÜBERGABENOTIZ',
  'sepsis.winTitle': 'Septischer Schock abgewendet',
  'sepsis.winBody':
    'Du hast die vollständige Sepsis Six durchgeführt, und empirische Breitbandantibiotika erreichten Arun nach {min} min - innerhalb der goldenen Stunde. Kulturen vor den Antibiotika, Laktat, um die Perfusion einzuschätzen, Flüssigkeit titriert (nicht gegossen) und dann Vasopressoren, als der Druck auf Flüssigkeit allein nicht hielt, Sauerstoff für die Sättigung. Bei febriler Neutropenie ist die erste Antibiotikagabe innerhalb von 60 Minuten die eine Massnahme, die über das Überleben entscheidet - aber nichts aus dem Bündel darf diese Gabe verzögern.',
  'sepsis.flashWin': 'Sepsis: Antibiotika nach {min} min - Schock abgewendet. ✓',
  // lose
  'sepsis.loseTitle': 'Septischer Schock',
  'sepsis.loseNoAbx':
    'Arun kippte in den septischen Schock, und die Antibiotika liefen nie an - sein {vital}-Wert überschritt die kritische Grenze. Die febrile Neutropenie ist ein Notfall: Gib empirische Breitbandantibiotika i.v. innerhalb der Stunde, vor der Bildgebung und vor den Kulturergebnissen. Nimm nur dann zuerst Kulturen ab, wenn es die Gabe nicht verzögert.',
  'sepsis.loseLate':
    'Arun kippte in den septischen Schock. Die Antibiotika erreichten ihn erst nach {min} min, und bis dahin war sein {vital}-Wert in den Schock abgeglitten. Erkenne die febrile Neutropenie früh und gib rasch empirische Antibiotika - die Uhr ist der Feind.',
  'sepsis.retry': '↻ Erneut versuchen',
  'sepsis.flashLose': 'Sepsis: Der Patient ging in den Schock - die Antibiotika hätten zuerst und schneller kommen müssen.',

  // Ward-round-complete recap (WardRound scene)
  'recap.title': 'VISITE ABGESCHLOSSEN',
  'recap.subtitle': 'Neun Patienten. Jeder Einzelne von ihnen geht nach Hause.',
  'recap.discharged': 'Entlassen',
  'recap.continue': 'Weiter →',
  'recap.home.her2_breast': 'Nach Hause zu ihrer Familie.',
  'recap.home.bcell_all': 'Im Frühjahr zurück in die Schule.',
  'recap.home.melanoma_checkpoint': 'Zurück auf den Wanderwegen.',
  'recap.home.crc_hcc': 'Zurück in seiner Küche.',
  'recap.home.nen_sstr': 'Nach Hause zu ihrem Garten.',
  'recap.home.sarcoma_surgery': 'Zurück ins Tanzstudio.',
  'recap.home.pancreatic_rt': 'Zu Hause, und vorerst stabil.',
  'recap.home.cml_tki': 'Zurück zu seinem ruhigen Alltag.',
  'recap.home.lymphoma_bite': 'Nach Hause, zurück zu ihren Aufsätzen.',

  // Nightshift terrace
  'terrace.l1': 'Die frühen Morgenstunden. Auf der Station ist endlich Ruhe eingekehrt.',
  'terrace.l2': 'Du schlüpfst hinaus auf die Terrasse. Kalte Luft, und der ganze Himmel offen über dir.',
  'terrace.l3': 'Jenseits des Geländers hält die Stadt ein paar Lichter am Brennen.',
  'terrace.l4': 'Eine Minute für dich. Einfach atmen.',
  'terrace.page1': 'Dein Piepser durchbricht die Stille.',
  'terrace.page2': 'Bett 4 - Arun. Temperatur 39,8 und steigend, Herz rast. Febril und neutropen.',
  'terrace.page3': 'Keine Zeit zum Nachdenken. Los.',
  'terrace.close1': 'Wieder draussen. Der Himmel ist an den Rändern grau geworden.',
  'terrace.close2': 'Die Antibiotika laufen. Er hat durchgehalten.',
  'terrace.close3': 'Bald Morgengrauen. Du hast deine Arbeit getan.',

  // Staff canteen - a colleague coffee beat with Dr. Okafor
  'cantina.set': 'Die Cafeteria ist um diese Tageszeit fast leer. Irgendwo klappern Tabletts; die Kaffeemaschine seufzt. Für ein paar Minuten braucht niemand etwas.',
  'cantina.l1': 'Da bist du ja. Setz dich, bevor du umfällst - ich habe dir den passablen Kaffee geholt, nicht den wirklich furchtbaren.',
  'cantina.l2': 'So offensichtlich?',
  'cantina.l3': 'Du hast diesen Blick. Im Kopf noch oben auf der Station.',
  'cantina.l4': 'Einer von deinen hat übrigens nach dir gefragt - der Kleine, der mit den vielen Fragen. Du hängst jetzt anscheinend an seinem Kühlschrank.',
  'cantina.l5': 'Was auch immer auf der Liste steht, hält eine Tasse lang. Trink. Die Arbeit ist besser für eine Ärztin, die ans Atmen gedacht hat.',
  'cantina.close': 'Der Kaffee ist, wie versprochen, passabel. Er hilft mehr, als er dürfte.',

  // One-time mid-shift nudge
  'coffee.nudge1': '(Der Morgen hat mich eingeholt. Die Konzentration franst an den Rändern aus, und es steht noch ein gutes Stück Liste aus.)',
  'coffee.nudge2': '(Ein Kaffee wäre jetzt kein Luxus. Die Cafeteria liegt gleich an diesem Flur, und Okafor wohnt um diese Zeit praktisch dort.)',
  'coffee.toast': 'Mach fünf Minuten Pause - die Cafeteria liegt an diesem Flur →',
}
