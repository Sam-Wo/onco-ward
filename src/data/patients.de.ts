// Deutsche Patientenstimme - ein ENTWURF, den der Autor (ein deutschsprachiger Onkologe) noch
// verfeinern soll. Spiegelt src/data/patients.ts Zeile für Zeile: gleiche Schlüssel, gleiche Struktur,
// gleiche Anzahl an arrival/intro/win-Zeilen, gleiche portrait-Keys (Porträts werden über Sprachen
// hinweg wiederverwendet). Register: Schwester Bea und die erwachsenen Patienten siezen die
// behandelnde Person; Milo (9) darf kindlich duzen. Medizinisch ehrlich pro Modalität: Remission bei
// CAR-T/Leukämie, dauerhaftes Ansprechen bei Checkpoint, R0-Resektion bei Chirurgie, und bei lokal
// fortgeschrittenem Pankreas-Ca unter Bestrahlung nur LOKALE KONTROLLE (nie "Heilung").
// Anführungszeichen wie in src/i18n/de.ts: öffnend „ , schließend gerades ".  Keine Gedankenstriche.
import type { PatientTalk } from './patients'

const BEA = 'portrait_bea' // die Stationsschwester stellt jeden Neuzugang am Tumorboard vor

export const PATIENT_TALK_DE: Record<string, PatientTalk> = {
  her2_breast: {
    portrait: 'portrait_dana',
    arrival: [
      { name: 'Schwester Bea', text: '„Als Erste auf der Liste steht Lena B., zweiundvierzig. Sie hat den Knoten selbst unter der Dusche ertastet und ist sofort gekommen. Zwei kleine Kinder zu Hause. Sie gibt sich tapfer, aber nur mit Mühe."', portrait: BEA },
      { name: 'Lena B.', text: '„Sie entscheiden also, wie es weitergeht. Gut. Sagen Sie mir einfach, dass es einen Plan gibt, und ich mache meinen Teil."', portrait: 'portrait_dana' },
    ],
    intro: [
      { name: 'Lena B.', text: '„Sie sind also mit einem Plan zurückgekommen. Gut. Seit wir gesprochen haben, habe ich nichts anderes getan als gelesen."' },
      { name: 'Lena B.', text: '„HER2-positiv, stand im Brief. Wenn es ein Medikament gibt, das genau das angreift, bin ich bereit. Ich habe zwei Kinder. Was auch immer nötig ist."' },
    ],
    win: [{ name: 'Lena B.', text: '„Der Scan sieht besser aus? Wirklich? Ich warte die ganze Zeit auf den Haken an der Sache. Danke, Doktor. Von Herzen."' }],
  },
  bcell_all: {
    portrait: 'portrait_milo',
    arrival: [
      { name: 'Schwester Bea', text: '„Bett 2 ist ein Tapferer. Milo, neun. Blaue Flecken, die nicht verschwinden wollten, dann kamen seine Blutwerte auffällig zurück. Seine Mama ist draußen auf dem Flur und versucht, nicht zu weinen, wo er es sehen kann."', portrait: BEA },
      { name: 'Milo T.', text: '„Bist du der Blutdoktor? Ich hab einen blauen Fleck in der Form von Australien. Willst du ihn sehen?"', portrait: 'portrait_milo' },
    ],
    intro: [
      { name: 'Milo T.', text: '„Du bist wieder da! Sind das die reparierten Zellen? Mama sagt, du hast meinem eigenen Blut beigebracht, die bösen zu jagen."' },
      { name: 'Milo T.', text: '„Kommt das Fieber wieder? Ich mag das Fieber nicht."' },
    ],
    win: [{ name: 'Milo T.', text: '„Das Fieber ist weg! Darf ich jetzt einen Saft haben? Und darf ich Mama erzählen, dass die bösen Zellen verloren haben?"' }],
  },
  melanoma_checkpoint: {
    portrait: 'portrait_sofia',
    arrival: [
      { name: 'Schwester Bea', text: '„Sofia L., sechsunddreißig. Ständig irgendwo auf einem Wanderweg unterwegs. Ein Muttermal an ihrer Schulter hat angefangen, seine Form zu verändern. Sie hat es früh bemerkt, was mehr zählt, als sie ahnt."', portrait: BEA },
      { name: 'Sofia L.', text: '„Wegen eines Muttermals wäre ich fast gar nicht gekommen. Dann fing es an, falsch auszusehen. Sagen Sie mir, dass ich nicht übertrieben habe."', portrait: 'portrait_sofia' },
    ],
    intro: [
      { name: 'Sofia L.', text: '„Es ist jetzt also in den Lymphknoten, so wie Sie es vermutet haben."' },
      { name: 'Sofia L.', text: '„Dieses hier vergiftet nicht den Krebs. Es weckt mein eigenes Immunsystem, damit es das übernimmt. Sagen Sie mir einfach, worauf ich achten muss."' },
    ],
    win: [{ name: 'Sofia L.', text: '„Meine eigenen T-Zellen haben das geschafft. Der Wahnsinn. Ich behalte den Ausschlag und den Rest im Auge. Danke."' }],
  },
  crc_hcc: {
    portrait: 'portrait_arun',
    arrival: [
      { name: 'Schwester Bea', text: '„Arun P., achtundfünfzig. Betreibt das Bistro in der Mühlenstraße. Die Darmkrebsvorsorge hat es entdeckt. Er fragt jetzt schon, wann er zurück in die Küche kann."', portrait: BEA },
      { name: 'Arun P.', text: '„Doktor. Ich habe eine Küche zu führen und am Samstag ein Hochzeitsessen zu liefern. Sagen Sie es mir geradeheraus. Was machen wir?"', portrait: 'portrait_arun' },
    ],
    intro: [
      { name: 'Arun P.', text: '„Also gut, das ist die Chemo, von der Sie mir erzählt haben. Ich führe eine Küche. Ich kann nicht wochenlang flachliegen."' },
      { name: 'Arun P.', text: '„Seien Sie ehrlich zu mir, was die Dosis angeht. Wie hart trifft mich das?"' },
    ],
    win: [{ name: 'Arun P.', text: '„Ein paar harte Tage, aber der Tumor schrumpft, und ich bin auf den Beinen geblieben. Genau der Deal, den ich wollte. Danke, Doktor."' }],
  },
  nen_sstr: {
    portrait: 'portrait_greta',
    arrival: [
      { name: 'Schwester Bea', text: '„Greta V., einundsiebzig. Jahrelang hat man ihr gesagt, es seien ‚nur die Wallungen‘, bevor überhaupt jemand auf die Idee kam, sie zu scannen. Gewitzt bis in die Haarspitzen, und sie hat sich eingelesen."', portrait: BEA },
      { name: 'Greta V.', text: '„Reden Sie ja nicht über meinen Kopf hinweg, Kindchen. Ich habe alles nachgelesen. Also. Was leuchtet auf diesem cleveren Scan von Ihnen auf?"', portrait: 'portrait_greta' },
    ],
    intro: [
      { name: 'Greta V.', text: '„Es ist also erst der Scan, der die kleinen Tumoren findet, und jetzt die Therapie, die ihnen folgt. Clever."' },
      { name: 'Greta V.', text: '„Sie schicken ein Fünkchen Strahlung direkt zu ihnen. Wunderbar. Passen Sie mir nur auf meine Nieren auf, Kindchen. Die sind nicht mehr die Jüngsten."' },
    ],
    win: [{ name: 'Greta V.', text: '„Die Wallungen legen sich, und meine Nieren haben durchgehalten. In meinem Alter ist das ein ausgesprochen guter Tag. Danke, Kindchen."' }],
  },
  sarcoma_surgery: {
    portrait: 'portrait_mara',
    arrival: [
      { name: 'Schwester Bea', text: '„Mara W., vierundzwanzig. Tänzerin. Ein Knoten im Oberschenkel, der sich als Sarkom herausgestellt hat. Sie hat mehr Angst um das Bein als vor dem Krebs."', portrait: BEA },
      { name: 'Mara W.', text: '„Bitte sagen Sie mir, dass Sie das schon einmal gemacht haben. Ich brauche das Bein. Ich tanze. Entschuldigung. Ich… bitte."', portrait: 'portrait_mara' },
    ],
    intro: [
      { name: 'Mara W.', text: '„Heute ist also der Tag, an dem Sie es herausschneiden."' },
      { name: 'Mara W.', text: '„Mit sauberem Rand, haben sie gesagt. Holen Sie einfach alles raus und lassen Sie mir den Nerv. Ich vertraue Ihnen."' },
    ],
    win: [{ name: 'Mara W.', text: '„Saubere Ränder, und ich spüre meinen Fuß noch. Wann darf ich versuchen aufzustehen? Entschuldigung. Danke. Wirklich."' }],
  },
  pancreatic_rt: {
    portrait: 'portrait_tomas',
    arrival: [
      { name: 'Schwester Bea', text: '„Thomas K., dreiundsechzig. Bauchspeicheldrüse, um ein Gefäß herumgewachsen, deshalb haben die Chirurgen schon abgewinkt. Er weiß genau, was das bedeutet."', portrait: BEA },
      { name: 'Thomas K.', text: '„Ich habe die Überlebenskurven gelesen, Doktor. Ich bin nicht wegen eines Wunders hier. Ich bin hier für gute Wochen. Lassen Sie uns darüber reden, wie wir sie bekommen."', portrait: 'portrait_tomas' },
    ],
    intro: [
      { name: 'Thomas K.', text: '„Wir richten also die Strahlen aus, wie Sie gesagt haben. Eine Operation ist vom Tisch, ich weiß."' },
      { name: 'Thomas K.', text: '„Ihn in Schach halten, die Schmerzen niedrig halten. Ich nehme gute Wochen, wo immer ich sie kriegen kann."' },
    ],
    win: [{ name: 'Thomas K.', text: '„Kleiner, und er hat nicht gestreut. Keine Heilung. Das weiß ich. Aber es hat mir Zeit verschafft, und die Schmerzen haben nachgelassen. Das nehme ich."' }],
  },
  cml_tki: {
    portrait: 'portrait_ravi',
    arrival: [
      { name: 'Schwester Bea', text: '„Der Letzte an diesem Morgen ist Ravi S., achtundfünfzig. Müde, ein Druckgefühl unter den linken Rippen, die Leukozyten weit über jeder Skala. Bald wird er Großvater. Ihm ist wichtig, dass es bei der Arbeit niemand erfährt."', portrait: BEA },
      { name: 'Ravi S.', text: '„Die Schwester hat gesagt, das könnte die Sorte sein, die man mit einer Tablette in den Griff bekommt. Stimmt das wirklich? Ich habe einen Frühling, den ich noch erleben will."', portrait: 'portrait_ravi' },
    ],
    intro: [
      { name: 'Ravi S.', text: '„Es ist also wirklich eine Tablette. Chronisch myeloisch, haben Sie es genannt. Ein einzelnes außer Kontrolle geratenes Gen, das auf ‚an‘ festhängt."' },
      { name: 'Ravi S.', text: '„Wenn eine Tablette es wieder ausschalten kann, nehme ich sie jeden Tag ohne Ausnahme. Lassen Sie mich das nur für mich behalten, und lassen Sie mich meinen Enkel kennenlernen."' },
    ],
    win: [{ name: 'Ravi S.', text: '„Die Werte wieder normal, und ich spüre die Tablette kaum. Als dieser hartnäckige Klon aufflammte, haben Sie das Medikament gewechselt und sind ihm einen Schritt voraus geblieben. Ich nehme die Tablette, so lange es sein muss. Danke, Doktor."' }],
  },
}
