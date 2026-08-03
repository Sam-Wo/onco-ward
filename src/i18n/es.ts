// Español (castellano, neutro/internacional). Partial<Record<I18nKey, string>> - any key left out
// falls back to English at runtime, so this file can be filled in incrementally. Keys are checked
// against en.ts (typos won't compile). DRAFT translations - the user (or a Spanish-speaking
// oncologist) should verify the medical terminology before this ships.
import type { I18nKey } from './en'

export const es: Partial<Record<I18nKey, string>> = {
  // shared chrome
  'common.soundOn': 'Sonido: sí',
  'common.soundOff': 'Sonido: no',
  'common.musicOn': 'Música: sí',
  'common.musicOff': 'Música: no',
  'common.sfxOn': 'Efectos: sí',
  'common.sfxOff': 'Efectos: no',

  // title / load screen
  'intro.title': 'ONCO-WARD',
  'intro.tagline': 'Trata el cáncer con los mecanismos que de verdad funcionan.',
  'intro.blurb':
    'Recorre la planta, lee cada caso y adapta la terapia a la biología - \ny anticípate a la resistencia a medida que el tumor evoluciona.',
  'intro.continue': '▶ Continuar',
  'intro.newGame': 'Nueva partida',
  'intro.confirmWipe': 'Confirmar - ¿borrar la partida?',
  'intro.start': '▶ Empezar',
  'intro.controls': 'WASD / flechas para moverte  ·  E para interactuar  ·  un juego de oncología para un jugador',
  'intro.credit': 'creado por PFR  ·  {version}',

  // How-to-play card
  'howto.header': 'Cómo se juega',
  'howto.begin': 'Empezar ▸',
  'howto.labelWhy': 'Por qué',
  'howto.labelDo': 'Qué hacer',
  'howto.labelGoal': 'Objetivo',

  'howto.mab.title': 'Cáncer de mama HER2+ - Trastuzumab (ADCC)',
  'howto.mab.why': 'El trastuzumab es un anticuerpo que marca los receptores HER2 para que las células NK del sistema inmunitario destruyan la célula tumoral.',
  'howto.mab.action': 'Mueve el anticuerpo - arrástralo con el ratón o guíalo con las flechas - y acóplalo a cada receptor HER2.',
  'howto.mab.goal': 'Recubre los receptores para provocar el ataque del sistema inmunitario.',

  'howto.adc.title': 'Cáncer de mama HER2+ - T-DXd (conjugado anticuerpo-fármaco)',
  'howto.adc.why': 'Un conjugado anticuerpo-fármaco lleva una carga de quimioterapia hasta HER2 y luego la libera a las células vecinas - el efecto bystander.',
  'howto.adc.action': 'Lleva el ADC a las células HER2+; la carga se derrama sobre las células cercanas.',
  'howto.adc.goal': 'Elimina el tumor, incluidas las células con poco antígeno que la carga alcanza.',

  'howto.chemo.title': 'Cáncer colorrectal - Quimioterapia citotóxica',
  'howto.chemo.why': 'La quimioterapia citotóxica mata a las células mientras se dividen - durante la fase S, cuando su ADN se ilumina.',
  'howto.chemo.action': 'Cronometra tu pulso para golpear a las células tumorales mientras brillan en la fase S.',
  'howto.chemo.goal': 'Elimina el tumor antes de que la toxicidad en la médula ósea y el intestino llegue al máximo.',

  'howto.rlt.title': 'Tumor neuroendocrino - Terapia con radioligandos Lu-177',
  'howto.rlt.why': 'La terapia con radioligandos se dirige a los receptores SSTR2 e irradia la célula y sus vecinas (fuego cruzado).',
  'howto.rlt.action': 'Apunta y dispara el radioligando; alinea el fuego cruzado para eliminar cúmulos en cadena.',
  'howto.rlt.goal': 'Elimina cada oleada sin dañar los riñones.',

  'howto.checkpoint.title': 'Melanoma - Inhibidor de puntos de control',
  'howto.checkpoint.why': 'Los inhibidores de puntos de control liberan los frenos de los linfocitos T para que ataquen el tumor.',
  'howto.checkpoint.action': 'Corta los frenos PD-1 / CTLA-4 para liberar los linfocitos T y luego suelta quimiocinas para dirigir el enjambre hacia el tumor.',
  'howto.checkpoint.goal': 'Elimina cada foco metastásico antes de que se acumulen los efectos secundarios inmunitarios.',

  'howto.cart.title': 'LLA-B - Linfocitos CAR-T',
  'howto.cart.why': 'Los linfocitos CAR-T están modificados para reconocer CD19 en la leucemia y se multiplican mientras destruyen.',
  'howto.cart.action': 'Coloca los linfocitos CAR-T a lo largo del vaso y controla la liberación de citocinas (CRS) mientras disparan.',
  'howto.cart.goal': 'Elimina los blastos sin dejar que el CRS se convierta en una tormenta mortal.',

  'howto.surgery.title': 'Sarcoma - Resección quirúrgica amplia',
  'howto.surgery.why': 'La cirugía puede curar al extirpar todo el tumor con un margen limpio (R0).',
  'howto.surgery.action': 'Realiza los cinco pasos: incidir, ligar los vasos nutricios, disecar el margen, extirpar y cerrar.',
  'howto.surgery.goal': 'Consigue un margen R0 limpio sin una pérdida de sangre importante.',

  'howto.radiation.title': 'Cáncer de páncreas - Radioterapia',
  'howto.radiation.why': 'La radioterapia cruza muchos haces débiles que solo suman una dosis letal donde se encuentran - en el tumor.',
  'howto.radiation.action': 'Orienta los haces para que converjan en el tumor mientras proteges el riñón, el intestino y la médula espinal.',
  'howto.radiation.goal': 'Alcanza la dosis objetivo manteniendo los órganos sanos por debajo de su tolerancia.',

  'howto.bite.title': 'Recaída de LLA-B - Blinatumomab (BiTE)',
  'howto.bite.why': 'El blinatumomab es un BiTE: une un linfocito T a un blasto CD19+ para que el linfocito T lo destruya.',
  'howto.bite.action': 'Haz clic en un linfocito T y luego en un blasto CD19+ dentro del alcance para unirlos - un linfocito T mata a muchos.',
  'howto.bite.goal': 'Elimina los blastos sin desencadenar un CRS grave.',

  'howto.tki.title': 'LMC - Inhibidor de la tirosina cinasa',
  'howto.tki.why': 'Un TKI tapona el bolsillo de ATP de BCR-ABL y apaga la señal que impulsa la LMC.',
  'howto.tki.action': 'Haz clic en el bolsillo para asentar el fármaco y vuelve a asentarlo cuando se suelte. Ajusta la DOSIS (más control, pero más toxicidad) y CAMBIA de fármaco cada vez que reaparezca la resistencia.',
  'howto.tki.goal': 'Mantén baja la carga de blastos a lo largo de tres líneas de tratamiento - sin dejar que la toxicidad llegue al máximo - para alcanzar una remisión duradera.',

  'howto.sepsis.title': 'Neutropenia febril - una urgencia de la hora dorada',
  'howto.sepsis.why': 'Tras la quimioterapia el paciente casi no tiene neutrófilos, así que una infección puede precipitarse en un shock séptico. Los antibióticos empíricos dentro de la primera hora son la única acción que cambia la supervivencia.',
  'howto.sepsis.action': 'Ve a una estación, mantén pulsada E para actuar. Primero RECONOCER: extrae hemocultivos y lactato para valorar el shock, lo que desbloquea el protocolo. Luego ADMINISTRA: oxígeno, antibióticos, fluidos y vasopresores si los fluidos no sostienen la presión.',
  'howto.sepsis.goal': 'Antibióticos RÁPIDO - la infección empeora cada minuto - y luego mantén cada constante vital estable mientras hacen efecto. Es el auténtico Sepsis Six: primero extraer sangre, luego administrar el protocolo.',

  // B-ALL two-act bridge (RelapseRoom)
  'relapse.title': 'HABITACIÓN DEL PACIENTE 2 · RECAÍDA',
  'relapse.subtitle': 'Meses después, la LLA-B de Milo ha vuelto tras el CAR-T. Lee la médula ósea antes de elegir.',
  'relapse.cap1': 'Remisión: unos pocos linfocitos CAR-T patrullan una médula ósea casi vacía.',
  'relapse.cap2': 'Meses después, los linfocitos CAR-T no logran persistir y se desvanecen.',
  'relapse.cap3': 'La enfermedad vuelve a crecer, y los blastos siguen portando CD19 (cian). Antígeno CONSERVADO.',
  'relapse.milo1': '«La fiebre no volvió en meses, doctora. Pero me he quedado otra vez sin fuerzas. Mamá dice que mis recuentos han bajado.»',
  'relapse.clin1':
    'La leucemia de Milo ha vuelto. Pero la médula ósea trae buenas noticias. Los blastos siguen mostrando CD19. Los linfocitos CAR-T sencillamente no se mantuvieron el tiempo suficiente. La diana sigue ahí mismo, sobre la célula.',
  'relapse.milo2': '«Entonces, ¿las células cazadoras se cansaron, pero las células malas todavía llevan la etiqueta?»',
  'relapse.clin2': 'Exacto. Así que vamos a por el mismo CD19 de otra forma. Un fármaco que agarra a sus propios linfocitos T y al blasto a la vez.',
  'relapse.prompt': 'Recaída CD19-POSITIVA. ¿Cuál es el siguiente paso?',
  'relapse.blina': 'Blinatumomab · BiTE anti-CD19',
  'relapse.cd22': 'Cambiar de diana → CD22',
  'relapse.trap':
    'Un momento. Los blastos de la recaída siguen mostrando CD19, así que no hay razón para abandonarlo. El BiTE dirigido a CD19 es la opción basada en la evidencia. (CD22 es para la recaída CD19-negativa.)',
  'relapse.proceed': 'Continuar con blinatumomab →',
  'relapse.confirm': 'CD19 se conserva. Recluta los propios linfocitos T de Milo contra él.',
  'relapse.overnight': 'Meses después de la remisión, los recuentos de Milo bajan. La médula ósea cuenta la historia.',
  'relapse.milo1b': '«Mamá se quedó callada cuando la enfermera leyó mis números en voz alta. Solo se queda callada cuando es algo malo. ¿Es malo?»',
  'relapse.clin1b': 'Esto es lo que importa, Milo. No es que el cáncer nos esté ganando por astucia. Las células cazadoras que enviamos sencillamente no siguieron patrullando, y ese es un problema que sabemos resolver.',
  'relapse.milo2b': '«Vale. Pero no quiero que la fiebre vuelva. De verdad que no.»',

  // HER2 two-act bridge (RebiopsyRoom)
  'rebiopsy.title': 'HABITACIÓN DEL PACIENTE 1 · REBIOPSIA',
  'rebiopsy.subtitle': 'Semanas después, el tumor de Dana ha vuelto a crecer a pesar del anticuerpo. Lee la rebiopsia antes de elegir.',
  'rebiopsy.cap1': 'Tras el trastuzumab: la masa con HER2 alto (brillante) se está eliminando.',
  'rebiopsy.cap2': 'Un anticuerpo desnudo necesita HER2 denso. Resbala sobre los clones con HER2 bajo.',
  'rebiopsy.cap3': 'Semanas después, vuelve a crecer un nódulo. La rebiopsia da HER2-BAJO (tenue). El mismo tumor, menos diana.',
  'rebiopsy.dana1': '«Me dijo que la primera prueba de imagen se veía más brillante. Yo también lo vi. ¿Por qué cambiar ahora el medicamento?»',
  'rebiopsy.clin1':
    'El anticuerpo hizo su trabajo. Eliminó las células que llevaban mucho HER2. Pero el tumor volvió a crecer a partir de clones que producen solo un poco. La rebiopsia da HER2-bajo. La diana sigue ahí, solo que demasiado escasa para que un anticuerpo desnudo se agarre.',
  'rebiopsy.dana2': '«¿Así que el nuevo es más fuerte?»',
  'rebiopsy.clin2': 'Más listo. La misma orientación hacia HER2, pero lleva una carga de quimioterapia. Se acopla a las pocas células con HER2 alto, y la carga se derrama también sobre las vecinas con HER2 bajo.',
  'rebiopsy.prompt': 'La rebiopsia es HER2-BAJO. ¿Y ahora?',
  'rebiopsy.adc': 'Cambiar a T-DXd · ADC',
  'rebiopsy.keep': 'Seguir insistiendo con trastuzumab',
  'rebiopsy.trap':
    'Un anticuerpo desnudo necesita HER2 denso para reclutar al sistema inmunitario, y resbala sobre las células con HER2 bajo. La misma diana, la vía de entrega equivocada. Necesitas una carga que las alcance. Eso es el ADC.',
  'rebiopsy.confirm': 'Será T-DXd. Une las células con HER2 alto y deja que la carga alcance a las vecinas con HER2 bajo.',
  'rebiopsy.dayslater': 'Dos semanas después. La masa que se había ido deshaciendo ha hecho surgir un nuevo nódulo, y la aguja de rebiopsia vuelve a entrar.',
  'rebiopsy.dana1b': '«Por fin me había permitido creer que estaba funcionando. ¿Y ahora me dice que ya ha encontrado la manera de esquivarlo?»',
  'rebiopsy.clin1b': 'No todo el tumor, Dana. Solo un reducto obstinado que dejó de mostrar mucho HER2. No es que el cáncer venza a la idea. Este fármaco en concreto solo necesita una diana más densa de la que estas células le dan ahora.',
  'rebiopsy.dana2b': '«Dos hijos en casa, doctora. Lo que sea que me dé la mejor oportunidad. Hagámoslo.»',

  // Relapse re-presentation at the Tumor Board
  'board.relapse.her2.l1': 'La siguiente en el comité de tumores es Dana R., reingresada. Seis semanas después del anticuerpo, apareció un nuevo nódulo en su pared torácica, y la rebiopsia ha cambiado.',
  'board.relapse.her2.l2': '«Pensaba que lo habíamos vencido, doctora. Dijo que la última prueba de imagen se veía limpia…»',
  'board.relapse.bcell.l1': 'El siguiente es Milo T., de vuelta en la planta. Sus recuentos subieron poco a poco en casa, y su madre lo trajo de inmediato durante la noche.',
  'board.relapse.bcell.l2': '«La fiebre ha vuelto. Me dijo que las células reparadas iban ganando…»',

  // Universal "leave this minigame early" hatch
  'exit.button': '‹ Salir',
  'exit.title': '¿Salir de este caso?',
  'exit.campaign': 'Puedes retomarlo desde la planta. Aún no se ha guardado nada.',
  'exit.practice': '¿Salir del simulador y volver?',
  'exit.leave': 'Salir',
  'exit.stay': 'Quedarse',

  // Story arc
  'story.nurse': 'Enfermera Bea',
  'story.you': 'Tú',

  // Day-1 cold-open: the bike ride in
  'story.day1.title': 'Día Uno · mañana',
  'story.commute.l1': 'El trayecto de ida es la parte tranquila del día. Sin pitidos, sin teléfonos. Solo tú y la carretera.',
  'story.commute.l2': 'Pasado el parque, los mismos paseadores de perros. El tentador olor a pan recién hecho que llega desde la panadería. La ciudad despierta a tu alrededor mientras te preparas mentalmente para los casos de hoy.',
  'story.commute.l3': 'Cada nombre de esa lista es alguien que se despertó asustado esta mañana. Son la razón por la que pedaleas un poco más fuerte. La biología es el enigma que tienes que resolver.',
  'story.commute.l5': 'Una garza alza el vuelo sobre el agua al pasar tú. Una campana de colegio en algún sitio, un camión de basura gruñendo. El mundo corriente sigue con lo suyo. Eso es por lo que de verdad luchas.',
  'story.commute.l6': 'Repasas la lista una vez más. Los casos de anticuerpos, los de terapia celular, los dos que te han quitado el sueño. Un plan para cada uno de ellos.',
  'story.commute.l4': 'Para cuando el hospital aparece a la vista, tienes la cabeza despejada. Aparcas la bici, fichas con la tarjeta. Veamos quién está en la lista.',

  // Day-1 greeting: the charge nurse
  'story.day1.l1': 'Buenos días, doctora. ¿Buen trayecto? Soy Bea, la enfermera jefe. Hoy seré tu brújula en la planta.',
  'story.day1.l2': 'Tres nuevos en la lista esta mañana. Lee cada uno, adapta el tratamiento a la biología y no pierdas de vista a los que vuelven. En los próximos días irán apareciendo más nombres. Adelante. Estaré aquí mismo.',
  'story.day1.idle': '«La lista está lista cuando tú lo estés, doctora. Solo avisa si necesitas algo.»',
  'story.day1.back': 'Buenos días de nuevo, doctora. La lista está tal como la dejaste. Pasa, la planta espera.',

  // Ward-round day transitions
  'story.saved': 'Progreso guardado',
  'story.libraryNew': '✦ Nuevo material desbloqueado en la Biblioteca',
  'story.researchNudge': '◆ Novedad en la planta - infórmate en la Biblioteca antes de tratar',
  // Mid-shift breather in the break room
  'story.break.eyebrow': 'MITAD DEL TURNO',
  'story.break.title': 'Un minuto en la sala de descanso',
  'story.break.l1': 'Solo un minuto sin estar de pie. El té está caliente, el busca en silencio. Luego, de vuelta al trabajo.',
  'story.break.bea': 'Llevas de pie desde el relevo, doctora. Cinco minutos en la sala de descanso - la planta aguantará, y avisaré si no. Adelante.',
  'story.dusk.title': 'Anochecer en la planta',
  'story.dusk.fetch': 'Con eso quedan todos acomodados para la noche, doctora. Deja las notas donde están. Ven conmigo a la sala de descanso.',
  'story.dusk.l1': 'Con eso la planta queda tranquila para la noche, doctora. Hoy hiciste lo correcto por ellos.',
  'story.dusk.l2': 'Vete a casa y duerme. El equipo de noche se queda con la planta, y te llamaré si hace falta.',
  'story.dusk.d2.l1': 'Primer día en condiciones, y cada cama acomodada para la noche. Eso no es poca cosa, doctora.',
  'story.dusk.d2.l2': 'Ahora vete a casa - el equipo de noche se queda con la planta, y te llamaré si hace falta.',
  'story.dusk.d3.l1': 'Un par de ellos remontaron hoy. Mantuviste la línea, y ellos lo notaron.',
  'story.dusk.d3.l2': 'Duerme algo. Los que aún te rondan la cabeza aguantarán hasta la mañana, y yo también.',
  'story.dusk.d4.l1': 'Tienes esa mirada perdida que se te pone cuando los casos difíciles te rondan la cabeza.',
  'story.dusk.d4.l2': 'Casi terminada la semana. A casa, doctora - una cabeza cansada no ayuda a nadie. Yo aguanto el fuerte esta noche.',
  'story.sendoff.l1': 'Ese es el último, doctora. Cada cama de esta planta acomodada - cada uno de ellos se va a casa. Llevo veinte años haciendo esto. Hay días en que no sale así. Hoy sí.',
  'story.sendoff.l2': 'Anda, ve ya. Coge tu bici, toma algo de aire - te has ganado el trayecto a casa. Yo me aseguro de que la planta quede recogida.',
  'story.sepsis.corridor1': 'Historias firmadas. La planta está por fin en silencio. Necesito un minuto de aire antes de desplomarme.',
  'story.sepsis.corridor2': 'La puerta de incendios al final del pasillo da a la terraza. Solo un minuto ahí arriba. Luego a casa.',
  'story.sepsis.reflect1': 'Lo has manejado bien, doctora. Hemocultivos extraídos y antibióticos de amplio espectro puestos dentro de la hora - ese es justo el protocolo para una fiebre neutropénica. Arun está estable, y su temperatura ya está cediendo.',
  'story.sepsis.reflect2': 'Un final duro para un turno, eso sí. Siéntate un momento y luego vete a casa - el equipo de noche se queda con él, y te llamaré en cuanto cambie algo.',
  'story.dawn.title': 'Día {n} · mañana',

  // Milo's mom cutscene
  'story.mum.name': 'La madre de Milo',
  'story.mum.pre1': 'Doctora - perdone, ¿tiene un segundo? Soy la madre de Milo. Me han dicho que es usted quien lo ingresa hoy. La que arregla sus propias células de la sangre para que vayan a por ello.',
  'story.mum.pre2': 'Tiene nueve años. Todavía duerme con la luz del pasillo encendida. No me voy a desmoronar delante de usted, se lo prometo - solo necesito que sea sincera conmigo. ¿Va a funcionar esto?',
  'story.mum.predoc': 'No se lo voy a adornar. Es una enfermedad grave, y no le voy a prometer una cifra. Pero es un buen plan, dirigido justo contra su leucemia, y lo cuidaré como si fuera mío. Vaya a sentarse con él - iré a buscarla en cuanto haya algo que contar.',
  'story.mum.post1': 'La enfermera me dijo que sus recuentos salieron limpios. Le hice repetirlo dos veces. Está sentado en la cama pidiendo patatas fritas y no para de hablar.',
  'story.mum.post2': 'No tengo palabras, doctora. Me ha devuelto a mi niño. Me hizo prometerle que se lo diría - las células malas perdieron.',
  'story.mum.postdoc': 'La parte difícil la hizo él, de verdad. Pase - está preguntando por usted.',

  // Bedside "recovering" lines
  'story.pending.her2': '«La primera prueba de imagen se veía más brillante. Usted también lo vio, ¿verdad? Es que estoy otra vez tan cansada. Han mandado otra biopsia…»',
  'story.pending.bcell': '«¡Me siento bien! De verdad. Aunque la enfermera no para de sacarme sangre. Eso significa que algo va mal, ¿no?»',

  // After the 2nd case cleared
  'story.coffee1.title': 'Día Uno · un momento',
  'story.coffee1.l1': 'Dos vistos, dos acomodados. Anda - cinco minutos y un mal café de máquina. Te has ganado ambos.',
  'story.coffee1.l2': 'Coge el asiento junto a la ventana, ese donde aún se oyen los monitores. Nunca terminamos del todo la jornada, ¿verdad?',

  // After the 3rd case
  'story.day2.title': 'Día Uno · anochecer',
  'story.day2.l1': 'Con eso, la ronda está hecha. Luces bajas, familias que se han ido a casa, el buen tipo de silencio en la planta.',
  'story.day2.l2': 'Vete a casa, doctora. Duerme. Las historias aguantarán hasta la mañana - te avisaré por el busca si no.',
  'story.day2.l3': '…Buenos días. La tetera está al fuego, el sol apenas ha salido. Nombres nuevos en la lista - listos cuando tú lo estés.',

  // After the 5th case
  'story.coffee2.title': 'Día Dos · un momento',
  'story.coffee2.l1': 'A mitad del segundo día. Ya vas cogiendo el ritmo del sitio.',
  'story.coffee2.l2': 'Siéntate. Respira. Los tumores no van a ninguna parte en los próximos cinco minutos - y nosotros tampoco.',

  // After the 6th case
  'story.day3.title': 'Día Dos · anochecer',
  'story.day3.l1': 'Dos días superados. Mira la lista - hay más en la columna buena que cuando empezaste.',
  'story.day3.l2': 'Descansa. Mañana la lista es corta - pero son los difíciles, los que se resisten.',
  'story.day3.l3': '…Última mañana. Quedan dos nombres. Terminemos lo que empezamos.',

  // After all 8 cases
  'story.epilogue.title': 'La planta · ronda de la mañana',
  'story.epilogue.l1': 'Ya están todos. Ocho pacientes, y cada uno de ellos se va a casa.',
  'story.epilogue.l2': 'Algunos de los cánceres esquivaron el primer fármaco. Cambiaste el tratamiento y les seguiste el paso. Ese es el trabajo.',
  'story.epilogue.l3': 'Anda. Sal por el camino largo, pasando por las camas. Ellos son la razón de que estemos aquí.',

  // The ride home
  'story.home.title': 'El trayecto a casa',
  'story.home.l1': 'Último paciente dado de alta. La tarjeta de vuelta en la bandeja, la planta entregada al equipo de noche. La misma carretera a casa, esta vez en sentido contrario.',
  'story.home.l2': 'Todos los de la lista lo consiguieron. No siempre sale así, y llevas suficiente tiempo en esto como para saberlo. Esta noche salió bien.',
  'story.home.l3': 'Ninguno se quedó quieto. Cada vez que un tumor cambiaba, cambiabas el tratamiento para igualarlo, y esta vez les seguiste el paso.',
  'story.home.l4': 'La luz se apaga sobre las colinas. Por la mañana habrá nombres nuevos. Por ahora, tú solo pedaleas.',

  // Diagnostic Quiz
  'quiz.station.title': 'Cuestionario diagnóstico',
  'quiz.station.sub': 'pon a prueba tu razonamiento',
  'quiz.station.head': 'CUESTIONARIO DIAGNÓSTICO - adapta la terapia a la biología',
  'quiz.station.count': '{n} preguntas',

  'quiz.progress': 'Pregunta {n} de {total}',
  'quiz.scoreRunning': 'Puntuación: {score}',
  'quiz.clueLabel': 'PISTA CLAVE',
  'quiz.badgeCorrect': '✓ Correcto',
  'quiz.badgeWrong': '✗ No del todo',
  'quiz.next': 'Siguiente pregunta ▸',
  'quiz.seeResults': 'Ver resultados ▸',
  'quiz.retry': '↻ Repetir cuestionario',

  'quiz.resultsHead': 'CUESTIONARIO COMPLETADO',
  'quiz.resultsScore': 'Has obtenido {score} / {total}',
  'quiz.resultPerfect': 'Impecable - un oncólogo en ejercicio asentiría de acuerdo.',
  'quiz.resultGood': 'Buen trabajo - el razonamiento diagnóstico esencial está ahí.',
  'quiz.resultOkay': 'Un buen comienzo - repasa los casos de la planta e inténtalo de nuevo.',

  // Q1
  'quiz.q1.stem': 'Se analiza HER2 en un tumor de mama. El patólogo informa de una tinción membranosa intensa y completa, puntuada como 3+.',
  'quiz.q1.clue': 'Inmunohistoquímica de HER2 3+ - una tinción de membrana intensa y completa.',
  'quiz.q1.o1': 'Trastuzumab, un anticuerpo anti-HER2',
  'quiz.q1.o2': 'Imatinib, un inhibidor de BCR-ABL',
  'quiz.q1.o3': 'Un inhibidor de puntos de control',
  'quiz.q1.o4': 'Terapia con radioligandos Lu-177-DOTATATE',
  'quiz.q1.explain': 'Una puntuación HER2 3+ significa que la diana es abundante y específica, de modo que un anticuerpo anti-HER2 como el trastuzumab puede marcar las células para su destrucción por el sistema inmunitario (ADCC).',

  // Q2
  'quiz.q2.stem': 'Tras una respuesta inicial al trastuzumab, el tumor de mama vuelve a crecer. La rebiopsia da ahora HER2-bajo.',
  'quiz.q2.clue': 'La rebiopsia es HER2-bajo - el mismo tumor, pero con mucha menos diana en cada célula.',
  'quiz.q2.o1': 'Cambiar a un conjugado anticuerpo-fármaco anti-HER2 como el T-DXd',
  'quiz.q2.o2': 'Insistir con el anticuerpo desnudo a una dosis más alta',
  'quiz.q2.o3': 'Suspender toda terapia dirigida a HER2',
  'quiz.q2.o4': 'Añadir un anticuerpo anti-EGFR',
  'quiz.q2.explain': 'Un anticuerpo desnudo necesita HER2 denso para reclutar al sistema inmunitario y resbala sobre las células con HER2 bajo. Un conjugado anticuerpo-fármaco entrega una carga que también salpica a las células vecinas con HER2 bajo - el efecto bystander.',

  // Q3
  'quiz.q3.stem': 'Un niño con LLA-B recae tras la terapia con CAR-T anti-CD19. La citometría de flujo muestra que los blastos de la recaída siguen portando CD19.',
  'quiz.q3.clue': 'Los blastos de la recaída siguen siendo CD19-positivos - la diana sigue en la célula.',
  'quiz.q3.o1': 'Blinatumomab, un BiTE anti-CD19',
  'quiz.q3.o2': 'Cambiar la diana a CD22',
  'quiz.q3.o3': 'Repetir el CAR-T idéntico y esperar que persista',
  'quiz.q3.o4': 'Un anticuerpo anti-HER2',
  'quiz.q3.explain': 'CD19 se conserva, así que sigue dirigiéndote a CD19 - un BiTE anti-CD19 (blinatumomab) une un linfocito T a cada blasto. La terapia dirigida a CD22 se reserva para la recaída CD19-negativa.',

  // Q4
  'quiz.q4.stem': 'Se perfila un melanoma antes del tratamiento. Presenta una carga mutacional tumoral alta y expresa PD-L1.',
  'quiz.q4.clue': 'Carga mutacional tumoral alta más PD-L1 - un tumor muy inmunógeno.',
  'quiz.q4.o1': 'Un inhibidor de puntos de control, que libera los frenos de los linfocitos T',
  'quiz.q4.o2': 'Un inhibidor de la tirosina cinasa BCR-ABL',
  'quiz.q4.o3': 'Terapia con radioligandos Lu-177-DOTATATE',
  'quiz.q4.o4': 'Un anticuerpo anti-HER2',
  'quiz.q4.explain': 'Una carga mutacional alta y PD-L1 hacen que el tumor sea visible para el sistema inmunitario, así que la primera línea es el bloqueo de puntos de control - liberar los propios linfocitos T del paciente en lugar de administrar un fármaco que mate la célula directamente.',

  // Q5
  'quiz.q5.stem': 'En el mismo melanoma se detecta además una mutación BRAF V600E.',
  'quiz.q5.clue': 'BRAF V600E - un interruptor de crecimiento MAPK bloqueado en la posición de encendido.',
  'quiz.q5.o1': 'Inhibidores combinados de BRAF y MEK',
  'quiz.q5.o2': 'Un inhibidor de la tirosina cinasa BCR-ABL',
  'quiz.q5.o3': 'Un CAR-T anti-CD19',
  'quiz.q5.o4': 'Un radioligando anti-SSTR2',
  'quiz.q5.explain': 'V600E mantiene encendida la cascada MAPK. Bloquear BRAF junto con MEK, situado por debajo, apaga la señal, y el inhibidor de MEK combinado también frena la resistencia.',

  // Q6
  'quiz.q6.stem': 'A lo largo de muchos tipos de tumor, un biomarcador predice con fuerza el beneficio de un inhibidor de puntos de control.',
  'quiz.q6.clue': '¿Qué característica señala que es probable que un tumor responda a la inmunoterapia?',
  'quiz.q6.o1': 'Deficiencia de reparación de errores de emparejamiento (MSI-alto)',
  'quiz.q6.o2': 'Una mutación KRAS G12',
  'quiz.q6.o3': 'Amplificación de HER2',
  'quiz.q6.o4': 'Una fusión BCR-ABL1',
  'quiz.q6.explain': 'Los tumores deficientes en reparación de errores de emparejamiento (MSI-alto) acumulan muchas mutaciones, lo que los hace inmunógenos y sensibles al bloqueo de puntos de control - a diferencia de un tumor con reparación de errores de emparejamiento competente (MSS).',

  // Q7
  'quiz.q7.stem': 'Se perfila un adenocarcinoma de colon: KRAS-mutado, BRAF no mutado y con reparación de errores de emparejamiento competente (MSS).',
  'quiz.q7.clue': 'KRAS-mutado y MSS - tanto la puerta dirigida como la inmunitaria están cerradas.',
  'quiz.q7.o1': 'Un esquema de quimioterapia citotóxica de base como FOLFOX',
  'quiz.q7.o2': 'Un anticuerpo anti-EGFR',
  'quiz.q7.o3': 'Un inhibidor de puntos de control',
  'quiz.q7.o4': 'Un conjugado anticuerpo-fármaco anti-HER2',
  'quiz.q7.explain': 'Una mutación KRAS actúa por debajo de EGFR, así que los anticuerpos anti-EGFR no pueden ayudar; MSS predice que un inhibidor de puntos de control tampoco funcionará. Queda la quimioterapia citotóxica para llevar el peso.',

  // Q8
  'quiz.q8.stem': 'Un tumor neuroendocrino bien diferenciado capta de forma intensa en una PET con Ga-68-DOTATATE.',
  'quiz.q8.clue': 'Captación intensa de SSTR2 en Ga-68-DOTATATE - el receptor está confirmado en el tumor.',
  'quiz.q8.o1': 'Terapia con radioligandos Lu-177-DOTATATE',
  'quiz.q8.o2': 'La avidez en la imagen descarta cualquier tratamiento dirigido',
  'quiz.q8.o3': 'Un anticuerpo anti-HER2',
  'quiz.q8.o4': 'Inhibidores de BRAF y MEK',
  'quiz.q8.explain': 'Esto es la teranóstica: se visualiza la diana SSTR2 con Ga-68 y luego se trata esa misma diana con Lu-177-DOTATATE, cuyas partículas beta también alcanzan por fuego cruzado a las células cercanas. Los riñones son el órgano que limita la dosis.',

  // Q9
  'quiz.q9.stem': 'Un sarcoma de partes blandas localizado y de alto grado se lleva al quirófano para una cirugía con intención curativa.',
  'quiz.q9.clue': '¿Qué define una resección oncológica adecuada?',
  'quiz.q9.o1': 'Una resección R0 - márgenes microscópicamente libres',
  'quiz.q9.o2': 'Una resección R1 - células tumorales en el borde entintado',
  'quiz.q9.o3': 'Una citorreducción que deja tumor visible a propósito',
  'quiz.q9.o4': 'Solo una nueva biopsia',
  'quiz.q9.explain': 'R0 significa que se extirpa todo el tumor dentro de un manguito de tejido normal con márgenes libres. Un margen positivo (R1, tinta sobre el tumor) es el factor que más impulsa la recidiva local.',

  // Q10
  'quiz.q10.stem': 'Se estadifica un cáncer de cabeza de páncreas con una TC de protocolo pancreático. El tumor engloba la arteria mesentérica superior en más de 180 grados.',
  'quiz.q10.clue': 'El tumor rodea una arteria principal (la AMS) - enfermedad localmente avanzada.',
  'quiz.q10.o1': 'Quimiorradioterapia, porque el tumor no es resecable',
  'quiz.q10.o2': 'Una resección de Whipple curativa inmediata',
  'quiz.q10.o3': 'Un inhibidor de puntos de control en solitario',
  'quiz.q10.o4': 'No hace falta tratamiento',
  'quiz.q10.explain': 'El englobamiento arterial hace que el tumor sea localmente avanzado y no resecable - la cirugía no puede lograr un margen libre. La radioterapia toma la delantera, cruzando los haces sobre el tumor mientras protege el riñón, el intestino y la médula espinal.',

  // Q11
  'quiz.q11.stem': 'Un paciente con leucemia mieloide crónica porta la fusión BCR-ABL1 creada por el cromosoma Filadelfia.',
  'quiz.q11.clue': 'BCR-ABL1 es una única tirosina cinasa constitutivamente activa que impulsa la enfermedad.',
  'quiz.q11.o1': 'Un inhibidor de la tirosina cinasa como el imatinib',
  'quiz.q11.o2': 'Un inhibidor de puntos de control',
  'quiz.q11.o3': 'Terapia con radioligandos',
  'quiz.q11.o4': 'Resección quirúrgica amplia',
  'quiz.q11.explain': 'Una única cinasa siempre activa impulsa toda la leucemia, lo que la convierte en la diana ideal - un inhibidor de la tirosina cinasa tapona su bolsillo de ATP y apaga la señal.',

  // Q12
  'quiz.q12.stem': 'Con un TKI de primera generación, la LMC adquiere una mutación guardiana T315I y el transcrito de BCR-ABL1 vuelve a subir.',
  'quiz.q12.clue': 'La mutación guardiana T315I resiste al imatinib y a los TKI estándar de segunda generación que actúan en el sitio de ATP.',
  'quiz.q12.o1': 'Ponatinib o asciminib',
  'quiz.q12.o2': 'Imatinib',
  'quiz.q12.o3': 'Nilotinib',
  'quiz.q12.o4': 'Dasatinib',
  'quiz.q12.explain': 'T315I bloquea los TKI del bolsillo de ATP. El ponatinib alcanza más allá del guardián, y el asciminib se une al bolsillo alostérico (miristoílo) separado, de modo que ambos siguen activos frente a T315I.',

  // Febrile-neutropenic sepsis emergency (SepsisRoom)
  'sepsis.title': 'PLANTA · 3 DE LA MADRUGADA - NEUTROPENIA FEBRIL',
  'sepsis.subtitle': 'Arun tiene neutropenia tras su quimioterapia y ha hecho un pico de fiebre durante la noche. Reconoce la sepsis y estabilízalo antes de que se agote la hora dorada.',
  'sepsis.patientName': 'Arun P., 58',
  // clock strip
  'sepsis.goldenHour': 'HORA DORADA',
  'sepsis.ghHint': 'antibióticos previstos en 60 minutos',
  'sepsis.minLabel': 'MIN {min} / 60',
  'sepsis.abxStatus': 'ANTIBIÓTICOS',
  'sepsis.abxNotGiven': 'NO ADMINISTRADOS',
  'sepsis.abxGivenAt': 'ADMINISTRADOS · {min} min',
  'sepsis.pastHour': 'HORA DORADA SUPERADA',
  // vitals
  'sepsis.vitalsTitle': 'CONSTANTES VITALES',
  'sepsis.vTemp': 'Temperatura',
  'sepsis.vHr': 'Frecuencia cardíaca',
  'sepsis.vBp': 'Presión sistólica',
  'sepsis.vSpo2': 'Saturación de oxígeno',
  // right-hand workup readout
  'sepsis.statusTitle': 'EVALUACIÓN DE SEPSIS',
  'sepsis.shockRisk': 'Riesgo de shock',
  'sepsis.lactateLabel': 'Lactato',
  'sepsis.lactatePending': 'extraer sangre',
  'sepsis.lactateVal': '{val} mmol/l',
  'sepsis.abxTimeLabel': 'Tiempo hasta el antibiótico',
  'sepsis.abxTimeVal': '{min} min',
  // action buttons
  'sepsis.actCultures': 'Hemocultivos',
  'sepsis.actAbx': 'Antibióticos i.v.',
  'sepsis.actFluids': 'Fluidos i.v.',
  'sepsis.actOxygen': 'Oxígeno',
  'sepsis.actLabs': 'Reevaluar / lactato',
  'sepsis.actEscalate': 'Escalar + vasopresores',
  'sepsis.doneCultures': 'Cultivos ✓',
  'sepsis.doneAbx': 'Antibióticos ✓',
  'sepsis.doneOxygen': 'Oxígeno · N{lvl}',
  'sepsis.doneLabs': 'Analítica ✓',
  'sepsis.doneEscalate': 'UCI + vasopresores ✓',
  'sepsis.fluidsCount': 'Fluidos i.v. ×{n}',
  // one-pair-of-hands task strip
  'sepsis.taskDoing': 'HACIENDO',
  'sepsis.taskIdle': 'listo - elige la siguiente prioridad',
  'sepsis.taskBusy': 'Una cosa a la vez - tienes las manos ocupadas',
  // action toasts
  'sepsis.flashCultures': 'Cultivos enviados',
  'sepsis.flashAbx': 'Antibióticos empíricos en marcha',
  'sepsis.flashFluids': 'Bolo de fluidos administrado',
  'sepsis.flashOxygen': 'Oxígeno subido',
  'sepsis.flashLabs': 'Sangre enviada · lactato {val}',
  'sepsis.flashEscalate': 'Médico adjunto + UCI · vasopresores en marcha',
  'sepsis.flashOverload': 'Sobrecarga de fluidos - su saturación está cayendo',
  'sepsis.flashPressorsEarly': 'Prueba primero con fluidos - ¿responde al volumen?',
  'sepsis.flashReassess': 'Reevaluación: {read}',
  // deterioration events
  'sepsis.evDesat': 'DESATURANDO - sube el oxígeno',
  'sepsis.evHypo': 'LA PRESIÓN CAE - administra fluidos',
  'sepsis.evCaught': 'Controlado ✓',
  'sepsis.evRigor': 'ESCALOFRÍOS - la fiebre se dispara; los antibióticos la cortan',
  // triage interaction hints
  'sepsis.pAct': 'E  ·  {item}',
  'sepsis.pHold': 'mantén E  ·  {item}',
  'sepsis.pDone': 'hecho',
  'sepsis.pLockFluids': 'primero administra fluidos',
  'sepsis.pCultFirst': 'primero extrae cultivos',
  'sepsis.pAssess': 'primero valóralo',
  'sepsis.pShock': 'SHOCK SÉPTICO  ·  lactato {v}',
  'sepsis.pSepsis': 'SEPSIS  ·  lactato {v}',
  'sepsis.takeHdr': 'EXTRAER - reconocer',
  'sepsis.giveHdr': 'ADMINISTRAR - reanimar',
  'sepsis.pAbxWait': 'ANTIBIÓTICOS no administrados  ·  {min} min',
  'sepsis.pAbxDone': 'antibióticos puestos a los {min} min  ✓',
  'sepsis.pEdema': 'los pulmones se encharcan  ·  reduce los fluidos, inicia vasopresores',
  'sepsis.pLac': 'Lac {v}',
  // frantic-bedside interaction hints
  'sepsis.moveHint': 'Ve a una estación y trabájala',
  'sepsis.actHint': '{verb}  ·  {item}',
  'sepsis.verbTap': 'E para subir',
  'sepsis.verbHold': 'mantén E para extraer',
  'sepsis.verbStop': 'E para iniciar, E de nuevo para PARAR en la zona verde',
  'sepsis.verbBalance': 'E sube el ritmo; mantén la presión en la banda',
  'sepsis.verbSteady': 'mantén E + guía con A/D para seguir en la vena',
  'sepsis.verbSequence': 'E para pinchar, luego mantén E para purgar',
  'sepsis.interrupted': 'soltaste demasiado pronto',
  'sepsis.busyNudge': 'ya está hecho',
  // micro-action captions shown over the doctor while she works
  'sepsis.mStop': 'PARA en la zona verde',
  'sepsis.mBalance': 'mantén la presión en la banda',
  'sepsis.mSteady': 'mantente en la vena',
  'sepsis.mSpike': 'E: pincha la bolsa',
  'sepsis.mPrime': 'mantén E: purga la vía',
  'sepsis.mDraw': 'extrayendo…',
  // Sepsis Six checklist
  'sepsis.sixTitle': 'SEPSIS SIX',
  'sepsis.sixCultures': 'Hemocultivos',
  'sepsis.sixLactate': 'Lactato sérico',
  'sepsis.sixAbx': 'Antibióticos i.v.',
  'sepsis.sixFluids': 'Fluidos i.v.',
  'sepsis.sixOxygen': 'Oxígeno',
  'sepsis.sixPressors': 'Vasopresores (si es refractario)',
  // reassessment reads
  'sepsis.readAbx': 'los antibióticos aún no están en marcha - máxima prioridad',
  'sepsis.readBp': 'presión baja - primero fluidos, luego vasopresores si es refractaria',
  'sepsis.readSpo2': 'saturación baja - sube el oxígeno',
  'sepsis.readTemp': 'la fiebre sigue subiendo - los antibióticos son lo que la corta',
  'sepsis.readOk': 'evoluciona en la dirección correcta - mantén el rumbo',
  'sepsis.hint': 'Tienes un solo par de manos - las acciones llevan tiempo. Los antibióticos dentro de la hora son la prioridad; no esperes a los cultivos.',
  // win
  'sepsis.winTag': 'NOTA DE TRASPASO',
  'sepsis.winTitle': 'Shock séptico evitado',
  'sepsis.winBody':
    'Ejecutaste el Sepsis Six completo, y los antibióticos empíricos de amplio espectro llegaron a Arun a los {min} min - dentro de la hora dorada. Cultivos antes de los antibióticos, lactato para leer la perfusión, fluidos titulados (no vertidos) y luego vasopresores cuando la presión no se sostenía solo con fluidos, oxígeno para la saturación. En la neutropenia febril, la primera dosis de antibiótico dentro de los 60 minutos es la única acción que cambia la supervivencia - pero nada del protocolo debe retrasar esa dosis.',
  'sepsis.flashWin': 'Sepsis: antibióticos puestos a los {min} min - shock evitado. ✓',
  // lose
  'sepsis.loseTitle': 'Shock séptico',
  'sepsis.loseNoAbx':
    'Arun cayó en shock séptico y los antibióticos nunca se pusieron - su {vital} cruzó el límite. La neutropenia febril es una urgencia: administra antibióticos empíricos de amplio espectro i.v. dentro de la hora, antes de la imagen y antes de los resultados de los cultivos. Extrae cultivos primero solo si no retrasa la dosis.',
  'sepsis.loseLate':
    'Arun cayó en shock séptico. Los antibióticos no le llegaron hasta los {min} min, y para entonces su {vital} había cruzado a shock. Reconoce pronto la neutropenia febril y administra rápido los antibióticos empíricos - el reloj es el enemigo.',
  'sepsis.retry': '↻ Reintentar',
  'sepsis.flashLose': 'Sepsis: el paciente entró en shock - los antibióticos tenían que ir primero y más rápido.',

  // Ward-round-complete recap (WardRound scene)
  'recap.title': 'RONDA DE PLANTA COMPLETADA',
  'recap.subtitle': 'Nueve pacientes. Cada uno de ellos, camino a casa.',
  'recap.discharged': 'De alta',
  'recap.continue': 'Continuar →',
  'recap.home.her2_breast': 'A casa con su familia.',
  'recap.home.bcell_all': 'De vuelta al colegio en primavera.',
  'recap.home.melanoma_checkpoint': 'De vuelta a los senderos.',
  'recap.home.crc_hcc': 'De vuelta a su cocina.',
  'recap.home.nen_sstr': 'A casa con su jardín.',
  'recap.home.sarcoma_surgery': 'De vuelta al estudio de danza.',
  'recap.home.pancreatic_rt': 'En casa, y estable por ahora.',
  'recap.home.cml_tki': 'De vuelta a su rutina tranquila.',
  'recap.home.lymphoma_bite': 'A casa, de vuelta a sus redacciones.',

  // Nightshift terrace
  'terrace.l1': 'La madrugada. La planta por fin se ha quedado en silencio.',
  'terrace.l2': 'Te escabulles a la terraza. Aire frío, y todo el cielo abierto sobre ti.',
  'terrace.l3': 'Más allá de la barandilla, la ciudad mantiene unas pocas luces encendidas.',
  'terrace.l4': 'Un minuto para ti. Solo respira.',
  'terrace.page1': 'Tu busca rompe el silencio.',
  'terrace.page2': 'Cama 4 - Arun. Temperatura 39,8 y subiendo, el corazón acelerado. Febril y neutropénico.',
  'terrace.page3': 'No hay tiempo para pensar. Ve.',
  'terrace.close1': 'De nuevo fuera. El cielo se ha vuelto gris por los bordes.',
  'terrace.close2': 'Los antibióticos están en marcha. Aguantó.',
  'terrace.close3': 'Pronto amanecerá. Hiciste tu trabajo.',

  // Staff canteen - a colleague coffee beat with Dr. Okafor
  'cantina.set': 'La cafetería está casi vacía a esta hora del día. En algún sitio traquetean las bandejas; la máquina de café suspira. Durante unos minutos, nadie necesita nada.',
  'cantina.l1': 'Ahí estás. Siéntate antes de que te caigas - te he traído el café pasable, no el verdaderamente horrible.',
  'cantina.l2': '¿Tan evidente es?',
  'cantina.l3': 'Tienes esa cara. Todavía arriba en la planta, con la cabeza.',
  'cantina.l4': 'Por cierto, uno de los tuyos preguntaba por ti - el pequeño, el de todas las preguntas. Por lo visto, ahora estás en su nevera.',
  'cantina.l5': 'Lo que sea que haya en la lista aguantará una taza. Bebe. El trabajo sale mejor con una doctora que se acordó de respirar.',
  'cantina.close': 'El café es, como prometió, pasable. Ayuda más de lo que tiene derecho a ayudar.',

  // One-time mid-shift nudge
  'coffee.nudge1': '(La mañana me ha alcanzado. La concentración se me deshilacha por los bordes, y todavía queda un buen trecho de lista.)',
  'coffee.nudge2': '(Un café no sería un lujo ahora mismo. La cafetería está justo saliendo de este pasillo, y Okafor prácticamente vive ahí a estas horas.)',
  'coffee.toast': 'Tómate cinco - la cafetería está saliendo de este pasillo →',
}
