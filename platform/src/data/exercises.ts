/**
 * Biblioteca base de ejercicios (global). Texto técnico + animación paramétrica (ver src/domain/animation.ts).
 * Todo ejercicio entra como `draft`: un entrenador debe revisar técnica y animación antes de marcarlo `reviewed`.
 * Cómo agregar uno nuevo: docs/EXERCISE_LIBRARY.md.
 */
import { z } from "zod";
import { AnimationSpec, Keyframe, L, animationSchema, solvePose } from "@/domain/animation";

type SeedIn = {
  /** Nombres con los que este ejercicio aparece en rutinas importadas (para enlazar texto técnico y animación). */
  matchNames?: string[];
  slug: string; name: string; muscleGroup: string; primaryMuscles: string[]; secondaryMuscles: string[]; equipment: string;
  startPosition: string; execution: string; movementPath: string; endPosition: string; commonErrors: string[]; tips: string[];
  animation: z.input<typeof animationSchema>;
};
export type ExerciseSeed = Omit<SeedIn, "animation"> & { animation: AnimationSpec };

const K = (t: number, shank: number, thigh: number, trunk: number, extra: Partial<Keyframe> = {}): Keyframe => ({ t, shank, thigh, trunk, ...extra });
const ankleAnchor = { joint: "ankle" as const, x: 0, y: L.ankleH };
const base = { version: 1 as const, durationMs: 4000 };

/** Calcula el hombro de una postura para colocar la barra relativa a él (sentadilla trasera, rack). */
function withHandOnShoulder(anchor: AnimationSpec["anchor"], k: Keyframe, dx: number, dy: number, side: 1 | -1 = 1): Keyframe {
  const p = solvePose(anchor, k);
  return { ...k, hand: { x: p.shoulder.x + dx, y: p.shoulder.y + dy, side } };
}

/** Barra sobre la cadera: la mano va a la cadera (agarre de hip thrust). */
function withHandOnHip(k: Keyframe): Keyframe {
  const p = solvePose(ankleAnchor, k);
  return { ...k, hand: { x: p.hip.x + 0.02, y: p.hip.y + 0.1, side: 1 } };
}

const squat: SeedIn = {
  slug: "sentadilla-trasera", name: "Sentadilla trasera con barra", muscleGroup: "Piernas",
  primaryMuscles: ["Cuádriceps", "Glúteo mayor"], secondaryMuscles: ["Aductores", "Isquiotibiales", "Erectores espinales", "Core"], equipment: "Barra y rack",
  startPosition: "Barra sobre los trapecios (no sobre las vértebras), manos sujetando la barra, codos hacia abajo. Pies a la anchura de los hombros con puntas ligeramente abiertas. Abdomen firme, mirada al frente.",
  execution: "Inhala y bloquea el abdomen. Inicia flexionando cadera y rodillas a la vez; las rodillas siguen la línea de los pies. Desciende controlado manteniendo el peso en el medio pie y el tronco con inclinación constante. Sube empujando el piso con todo el pie.",
  movementPath: "La barra desciende y asciende en línea vertical sobre el medio pie. Cadera hacia atrás y abajo; tronco inclinado ~40° al fondo.",
  endPosition: "Rodillas y cadera extendidas sin hiperextender; glúteos activados; barra sobre el medio pie.",
  commonErrors: ["Rodillas que colapsan hacia adentro", "Talones que se despegan", "Perder la neutralidad lumbar al fondo", "Subir primero la cadera y luego el pecho (buenos días)"],
  tips: ["Profundidad: al menos muslos paralelos si la movilidad lo permite", "Respiración y bloqueo abdominal en cada repetición", "Usa calzado de suela firme o plana"],
  animation: {
    ...base, anchor: ankleAnchor, views: ["side", "oblique", "front"], props: [{ type: "barbell", plates: 1 }],
    checks: { feetGrounded: true, barOverMidfoot: true, skipElbowRom: true },
    keyframes: [
      withHandOnShoulder(ankleAnchor, K(0, 3, 3, 6), -0.06, 0.03, -1),
      withHandOnShoulder(ankleAnchor, K(0.2, 14, -30, 24), -0.06, 0.03, -1),
      withHandOnShoulder(ankleAnchor, K(0.42, 24, -78, 42), -0.06, 0.03, -1),
      withHandOnShoulder(ankleAnchor, K(0.5, 24, -78, 42), -0.06, 0.03, -1),
      withHandOnShoulder(ankleAnchor, K(0.78, 12, -22, 20), -0.06, 0.03, -1),
    ],
  },
};

const deadlift: SeedIn = {
  slug: "peso-muerto-convencional", name: "Peso muerto convencional", muscleGroup: "Piernas",
  primaryMuscles: ["Glúteo mayor", "Isquiotibiales", "Erectores espinales"], secondaryMuscles: ["Cuádriceps", "Trapecio", "Dorsal ancho", "Antebrazos"], equipment: "Barra",
  startPosition: "Barra sobre el medio pie, rozando las espinillas. Pies a la anchura de la cadera. Agarre justo fuera de las piernas, brazos extendidos, hombros ligeramente por delante de la barra, espalda neutra.",
  execution: "Inhala y bloquea el abdomen. 'Empuja el piso' con las piernas manteniendo la barra pegada al cuerpo; cadera y hombros suben juntos. Al pasar las rodillas, extiende la cadera hasta quedar erguido.",
  movementPath: "La barra sube en línea vertical sobre el medio pie, rozando espinillas y muslos.",
  endPosition: "De pie, cadera y rodillas extendidas, hombros hacia atrás sin hiperextender la zona lumbar.",
  commonErrors: ["Redondear la zona lumbar", "Barra alejada del cuerpo", "Subir la cadera antes que los hombros", "Tirar de la barra con los brazos flexionados"],
  tips: ["Brazos como cuerdas: no flexionan", "Baja la barra en el mismo camino, sin dejarla caer", "Considera correas de agarre solo en series pesadas"],
  animation: {
    ...base, anchor: ankleAnchor, views: ["side", "oblique"], props: [{ type: "barbell", plates: 1 }],
    checks: { feetGrounded: true, barOverMidfoot: true },
    keyframes: [
      K(0, 25, -80, 46, { arm: { ua: 185, fa: 185 } }),
      K(0.18, 20, -72, 44, { arm: { ua: 184, fa: 184 } }),
      K(0.34, 9, -42, 28, { arm: { ua: 183, fa: 183 } }),
      K(0.5, 2, 2, 0, { arm: { ua: 183, fa: 183 } }),
      K(0.58, 2, 2, 0, { arm: { ua: 183, fa: 183 } }),
      K(0.72, 9, -42, 28, { arm: { ua: 183, fa: 183 } }),
      K(0.88, 20, -72, 44, { arm: { ua: 184, fa: 184 } }),
    ],
  },
};

const ohpAnchor = ankleAnchor;
const press: SeedIn = {
  slug: "press-militar-barra", name: "Press militar de pie con barra", muscleGroup: "Hombros",
  primaryMuscles: ["Deltoides anterior", "Deltoides lateral"], secondaryMuscles: ["Tríceps", "Trapecio superior", "Serrato anterior", "Core"], equipment: "Barra",
  startPosition: "Barra apoyada sobre los deltoides anteriores y clavículas, agarre ligeramente más ancho que los hombros, codos adelante de la barra. Pies a la anchura de la cadera, glúteos y abdomen firmes.",
  execution: "Inhala. Empuja la barra hacia arriba mientras la cabeza se mueve ligeramente hacia atrás para dejarle paso; en cuanto la barra pasa la frente, la cabeza vuelve adelante y los brazos quedan sobre las orejas. Extiende los codos sin perder la línea.",
  movementPath: "La barra describe una línea casi vertical con un pequeño desvío hacia atrás para librar el rostro, terminando sobre el medio pie.",
  endPosition: "Brazos extendidos sobre la cabeza, hombros elevados activamente, barra sobre el medio pie.",
  commonErrors: ["Arquear en exceso la zona lumbar", "Empujar con las piernas (se convierte en push press)", "Codos demasiado abiertos", "Barra adelantada respecto al medio pie"],
  tips: ["Aprieta glúteos para estabilizar la pelvis", "Exhala al terminar el empuje", "Baja con control hasta la clavícula"],
  animation: {
    ...base, anchor: ohpAnchor, views: ["side", "oblique", "front"], props: [{ type: "barbell", plates: 1 }],
    checks: { feetGrounded: true, barOverMidfoot: false },
    keyframes: [
      K(0, 0, 0, 2, { hand: { x: 0.12, y: 1.52, side: 1 } }),
      K(0.14, 0, 0, 3, { hand: { x: 0.07, y: 1.7, side: 1 } }),
      K(0.3, 0, 0, 4, { hand: { x: 0.05, y: 1.92, side: 1 } }),
      K(0.44, 0, 0, 3, { hand: { x: 0.065, y: 2.09, side: 1 } }),
      K(0.56, 0, 0, 3, { hand: { x: 0.065, y: 2.09, side: 1 } }),
      K(0.74, 0, 0, 3, { hand: { x: 0.06, y: 1.8, side: 1 } }),
    ],
  },
};

const benchAnchor = { joint: "hip" as const, x: 0, y: 0.52 };
const bench: SeedIn = {
  slug: "press-banca-plano", name: "Press de banca plano con barra", muscleGroup: "Pecho",
  primaryMuscles: ["Pectoral mayor"], secondaryMuscles: ["Deltoides anterior", "Tríceps"], equipment: "Barra y banco plano",
  startPosition: "Acostado con ojos bajo la barra, pies firmes en el piso, escápulas juntas y abajo, ligero arco natural lumbar. Agarre algo más ancho que los hombros, barra sobre los hombros con codos extendidos.",
  execution: "Inhala y baja la barra controlada hasta rozar la parte baja del pecho (a la altura del esternón inferior) con antebrazos verticales. Pausa breve y empuja hacia arriba recuperando la trayectoria.",
  movementPath: "Trayectoria en arco suave: de sobre los hombros (arriba) a la parte baja del pecho (abajo), con antebrazos verticales.",
  endPosition: "Codos extendidos con la barra sobre los hombros; escápulas siguen retraídas.",
  commonErrors: ["Rebotar la barra en el pecho", "Despegar glúteos del banco", "Codos a 90° respecto al torso (muy abiertos)", "Perder la retracción escapular"],
  tips: ["Pide spotter con cargas altas", "Muñecas neutras, barra sobre la base de la palma", "Pies bajo las rodillas o ligeramente atrás"],
  animation: {
    ...base, anchor: benchAnchor, views: ["side", "oblique", "front"], props: [{ type: "bench", x: -0.15, y: 0.42, length: 1.3 }, { type: "barbell", plates: 1 }],
    checks: { feetGrounded: true, barOverMidfoot: false },
    keyframes: [
      K(0, -40, 75, 90, { hand: { x: 0.5, y: 1.15, side: 1 } }),
      K(0.25, -40, 75, 90, { hand: { x: 0.38, y: 0.88, side: 1 } }),
      K(0.45, -40, 75, 90, { hand: { x: 0.28, y: 0.64, side: 1 } }),
      K(0.52, -40, 75, 90, { hand: { x: 0.28, y: 0.64, side: 1 } }),
      K(0.78, -40, 75, 90, { hand: { x: 0.42, y: 1.02, side: 1 } }),
    ],
  },
};

const curl: SeedIn = {
  slug: "curl-biceps-mancuernas", name: "Curl de bíceps con mancuernas (de pie)", muscleGroup: "Brazos",
  primaryMuscles: ["Bíceps braquial", "Braquial"], secondaryMuscles: ["Braquiorradial", "Flexores del antebrazo"], equipment: "Mancuernas",
  startPosition: "De pie, pies a la anchura de la cadera, mancuernas a los lados con palmas al frente, codos pegados al torso, hombros atrás y abajo.",
  execution: "Flexiona los codos llevando las mancuernas hacia los hombros sin mover los codos hacia adelante. Aprieta arriba un instante y baja controlando 2–3 segundos hasta la extensión casi completa.",
  movementPath: "Arco de la mancuerna alrededor del codo fijo, de la cadera al hombro.",
  endPosition: "Codos flexionados ~145°, mancuernas a la altura de los hombros, codos aún junto al torso.",
  commonErrors: ["Balancear el tronco para impulsar", "Adelantar los codos", "Rebotar abajo sin control", "Encoger los hombros"],
  tips: ["Elige un peso que permita 8–12 repeticiones limpias", "Mantén las muñecas neutras", "Respira: exhala al subir"],
  animation: {
    ...base, anchor: ankleAnchor, views: ["side", "oblique", "front"], props: [{ type: "dumbbell" }],
    checks: { feetGrounded: true, barOverMidfoot: false },
    keyframes: [
      K(0, 0, 0, 0, { arm: { ua: 180, fa: 180 } }),
      K(0.25, 0, 0, 0, { arm: { ua: 178, fa: 120 } }),
      K(0.45, 0, 0, 0, { arm: { ua: 176, fa: 45 } }),
      K(0.55, 0, 0, 0, { arm: { ua: 176, fa: 38 } }),
      K(0.8, 0, 0, 0, { arm: { ua: 178, fa: 125 } }),
    ],
  },
};

const row: SeedIn = {
  slug: "remo-barra-inclinado", name: "Remo con barra inclinado", muscleGroup: "Espalda",
  primaryMuscles: ["Dorsal ancho", "Romboides", "Trapecio medio"], secondaryMuscles: ["Deltoides posterior", "Bíceps", "Erectores espinales"], equipment: "Barra",
  startPosition: "Pies a la anchura de la cadera, rodillas semiflexionadas, cadera atrás y tronco inclinado ~45–60° con espalda neutra. Barra colgando bajo los hombros, agarre algo más ancho que los hombros.",
  execution: "Lleva la barra hacia el abdomen bajo llevando los codos atrás y cerca del cuerpo; junta las escápulas al final. Baja controlado hasta extender los brazos sin alterar la inclinación del tronco.",
  movementPath: "La barra sube desde bajo los hombros hacia el ombligo en trayectoria ligeramente diagonal, pegada al cuerpo.",
  endPosition: "Escápulas retraídas, barra en contacto o cerca del abdomen; tronco en la misma inclinación que al inicio.",
  commonErrors: ["Subir el tronco para impulsar la barra", "Redondear la espalda", "Tirar con los bíceps en lugar de llevar codos atrás", "Cuello extendido mirando al frente"],
  tips: ["Mirada al piso unos 1–2 m adelante", "Controla la bajada", "Reduce el peso si pierdes la inclinación"],
  animation: {
    ...base, anchor: ankleAnchor, views: ["side", "oblique"], props: [{ type: "barbell", plates: 1 }],
    checks: { feetGrounded: true, barOverMidfoot: false },
    keyframes: [
      K(0, 12, -38, 52, { arm: { ua: 180, fa: 180 } }),
      K(0.25, 12, -38, 52, { arm: { ua: 212, fa: 176 } }),
      K(0.45, 12, -38, 52, { arm: { ua: 245, fa: 172 } }),
      K(0.55, 12, -38, 52, { arm: { ua: 245, fa: 172 } }),
      K(0.8, 12, -38, 52, { arm: { ua: 205, fa: 177 } }),
    ],
  },
};

const pullup: SeedIn = {
  slug: "dominada-pronada", name: "Dominada (agarre prono)", muscleGroup: "Espalda",
  primaryMuscles: ["Dorsal ancho", "Redondo mayor"], secondaryMuscles: ["Bíceps", "Braquial", "Romboides", "Trapecio inferior", "Core"], equipment: "Barra de dominadas",
  startPosition: "Colgado de la barra con agarre prono ligeramente más ancho que los hombros, brazos extendidos, hombros activos (escápulas hacia abajo), piernas juntas y abdomen firme.",
  execution: "Inicia bajando las escápulas y tira llevando los codos hacia las costillas hasta que la barbilla pase la barra. Baja controlado hasta la extensión completa.",
  movementPath: "Trayectoria vertical; el pecho se acerca a la barra con ligero arco del cuerpo hacia atrás.",
  endPosition: "Barbilla sobre la barra, codos hacia abajo y atrás, cuerpo estable sin balanceo.",
  commonErrors: ["Balanceo / kipping", "Recorrido incompleto", "Encoger los hombros hacia las orejas", "Cuello proyectado hacia adelante"],
  tips: ["Usa banda o máquina asistida si aún no logras 5 repeticiones limpias", "Evita soltarte de golpe al bajar"],
  animation: {
    ...base, anchor: { joint: "wrist", x: 0, y: 2.2 }, views: ["side", "oblique", "front"], props: [{ type: "pullbar", x: 0, y: 2.2 }],
    checks: { feetGrounded: false, barOverMidfoot: false },
    keyframes: [
      K(0, -8, 0, 0, { shoulder: { x: 0.0, y: 1.56 }, hand: { x: 0, y: 0, side: -1 } }),
      K(0.25, -10, -4, -4, { shoulder: { x: -0.04, y: 1.75 }, hand: { x: 0, y: 0, side: -1 } }),
      K(0.45, -14, -8, -8, { shoulder: { x: -0.1, y: 2.0 }, hand: { x: 0, y: 0, side: -1 } }),
      K(0.55, -14, -8, -8, { shoulder: { x: -0.1, y: 2.0 }, hand: { x: 0, y: 0, side: -1 } }),
      K(0.8, -10, -4, -4, { shoulder: { x: -0.04, y: 1.75 }, hand: { x: 0, y: 0, side: -1 } }),
    ],
  },
};

const pushup: SeedIn = {
  slug: "flexion-de-brazos", name: "Flexión de brazos (push-up)", muscleGroup: "Pecho",
  primaryMuscles: ["Pectoral mayor"], secondaryMuscles: ["Deltoides anterior", "Tríceps", "Serrato anterior", "Core"], equipment: "Peso corporal",
  startPosition: "Plancha alta: manos bajo los hombros (algo más anchas), cuerpo en línea recta de cabeza a talones, glúteos y abdomen contraídos.",
  execution: "Inhala y baja el cuerpo en bloque flexionando los codos ~45° respecto al torso hasta rozar el piso con el pecho. Exhala y empuja el piso hasta extender los codos.",
  movementPath: "El cuerpo gira como una tabla rígida alrededor de las puntas de los pies; las manos permanecen fijas en el piso.",
  endPosition: "Brazos extendidos, escápulas protraídas ligeramente, cuerpo alineado.",
  commonErrors: ["Cadera caída o elevada", "Codos abiertos a 90°", "Recorrido parcial", "Cuello extendido"],
  tips: ["Regresión: manos sobre un banco", "Progresión: pies elevados o lastre"],
  animation: {
    ...base, anchor: { joint: "ankle", x: 0, y: 0.1 }, views: ["side", "oblique", "front"], props: [],
    checks: { feetGrounded: false, barOverMidfoot: false },
    keyframes: [
      K(0, 66, 66, 66, { hand: { x: 1.24, y: 0.0, side: 1 } }),
      K(0.25, 77, 77, 77, { hand: { x: 1.24, y: 0.0, side: 1 } }),
      K(0.45, 87, 87, 87, { hand: { x: 1.24, y: 0.0, side: 1 } }),
      K(0.55, 87, 87, 87, { hand: { x: 1.24, y: 0.0, side: 1 } }),
      K(0.8, 77, 77, 77, { hand: { x: 1.24, y: 0.0, side: 1 } }),
    ],
  },
};


const hipThrust: SeedIn = {
  slug: "hip-thrust-barra", matchNames: ["Hip Thrust con Barra", "Hip Thrust en Máquina Smith"], name: "Hip thrust con barra", muscleGroup: "Glúteos",
  primaryMuscles: ["Glúteo mayor"], secondaryMuscles: ["Isquiotibiales", "Aductores", "Cuádriceps", "Core"], equipment: "Barra y banco",
  startPosition: "Espalda alta apoyada en el borde de un banco, rodillas flexionadas ~90° arriba, pies a la anchura de la cadera con las espinillas casi verticales. Barra sobre la cadera (con protección), manos sujetándola. Mentón ligeramente recogido.",
  execution: "Empuja el piso con todo el pie y sube la cadera hasta alinear rodillas, cadera y hombros, apretando los glúteos arriba 1 segundo. Baja controlado sin apoyar del todo la cadera y repite.",
  movementPath: "La cadera sube y baja en vertical; la barra viaja con ella. La espalda alta permanece fija sobre el banco.",
  endPosition: "Cadera extendida (línea recta de rodillas a hombros), glúteos contraídos, costillas abajo, sin arquear la zona lumbar.",
  commonErrors: ["Hiperextender la zona lumbar al final", "Pies demasiado lejos o cerca (la tensión pasa a isquios o cuádriceps)", "Despegar los talones", "Dejar caer la cadera sin control"],
  tips: ["Mirada al frente y mentón recogido", "Rodillas siguen la línea de los pies", "Usa almohadilla para la barra"],
  animation: { ...base, anchor: ankleAnchor, views: ["side", "oblique", "front"], props: [{ type: "bench", x: -0.62, y: 0.43, length: 1.1 }, { type: "barbell", plates: 1 }], checks: { feetGrounded: true, barOverMidfoot: false, skipElbowRom: false },
    keyframes: [
      withHandOnHip(K(0, 12, -118, -60)), withHandOnHip(K(0.2, 8, -104, -70)), withHandOnHip(K(0.42, 3, -88, -88)), withHandOnHip(K(0.55, 3, -88, -88)), withHandOnHip(K(0.78, 8, -104, -70)),
    ] },
};

const rdl: SeedIn = {
  slug: "peso-muerto-rumano", matchNames: ["Peso Muerto Rumano con Barra", "Peso Muerto Rumano con Mancuernas"], name: "Peso muerto rumano", muscleGroup: "Piernas",
  primaryMuscles: ["Isquiotibiales", "Glúteo mayor"], secondaryMuscles: ["Erectores espinales", "Aductores", "Antebrazos"], equipment: "Barra o mancuernas",
  startPosition: "De pie con la barra (o mancuernas) a la altura de los muslos, pies a la anchura de la cadera, rodillas ligeramente flexionadas, hombros atrás y espalda neutra.",
  execution: "Lleva la cadera hacia atrás como si cerraras una puerta con los glúteos, dejando que el tronco se incline mientras la barra baja pegada a los muslos y espinillas. Baja hasta sentir el estiramiento de los isquiotibiales con la espalda neutra y sube empujando la cadera al frente.",
  movementPath: "La barra desciende pegada a las piernas en línea vertical sobre el medio pie; las rodillas casi no cambian de ángulo.",
  endPosition: "De pie, cadera extendida y glúteos contraídos, sin inclinarse hacia atrás.",
  commonErrors: ["Redondear la espalda", "Doblar demasiado las rodillas (se convierte en peso muerto convencional)", "Separar la barra de las piernas", "Bajar más allá de donde mantienes la espalda neutra"],
  tips: ["Mirada al piso unos metros adelante", "El rango lo marca tu flexibilidad de isquiotibiales", "Aprieta los glúteos al subir"],
  animation: { ...base, anchor: ankleAnchor, views: ["side", "oblique"], props: [{ type: "barbell", plates: 1 }], checks: { feetGrounded: true, barOverMidfoot: true, skipElbowRom: false },
    keyframes: [K(0, 2, 2, 0, { arm: { ua: 183, fa: 183 } }), K(0.2, 1, -16, 20, { arm: { ua: 183, fa: 183 } }), K(0.42, 0, -35, 40, { arm: { ua: 183, fa: 183 } }), K(0.55, 0, -35, 40, { arm: { ua: 183, fa: 183 } }), K(0.78, 1, -16, 20, { arm: { ua: 183, fa: 183 } })] },
};

const seatAnchor = { joint: "hip" as const, x: 0, y: 0.51 };
const pulldown: SeedIn = {
  slug: "jalon-al-pecho", matchNames: ["Jalón al Pecho en Polea"], name: "Jalón al pecho en polea", muscleGroup: "Espalda",
  primaryMuscles: ["Dorsal ancho", "Redondo mayor"], secondaryMuscles: ["Bíceps", "Braquial", "Romboides", "Trapecio inferior"], equipment: "Polea alta",
  startPosition: "Sentado con los muslos bajo las almohadillas, pies firmes, agarre prono algo más ancho que los hombros, brazos extendidos, escápulas activas y pecho alto.",
  execution: "Baja las escápulas y tira de la barra hacia la parte alta del pecho llevando los codos hacia abajo y ligeramente atrás. Controla el regreso hasta estirar los brazos sin perder la posición de hombros.",
  movementPath: "La barra baja en línea casi vertical frente al rostro hasta la clavícula; los codos describen un arco hacia las costillas.",
  endPosition: "Barra a la altura de la clavícula, codos junto al torso, escápulas deprimidas, pecho abierto.",
  commonErrors: ["Inclinar mucho el tronco hacia atrás y balancearse", "Tirar con los bíceps y encoger los hombros", "Bajar la barra detrás de la nuca", "Soltar el peso de golpe arriba"],
  tips: ["Piensa en llevar los codos al bolsillo", "Inclinación leve del tronco (~10°)", "Pausa de 1 segundo abajo"],
  animation: { ...base, anchor: seatAnchor, views: ["side", "oblique", "front"], props: [{ type: "seat", x: 0, y: 0.45 }, { type: "cable", x: 0.12, y: 2.2 }], checks: { feetGrounded: true, barOverMidfoot: false, skipElbowRom: false },
    keyframes: [K(0, 0, -90, -8, { hand: { x: 0.12, y: 1.58, side: 1 } }), K(0.25, 0, -90, -10, { hand: { x: 0.12, y: 1.36, side: 1 } }), K(0.45, 0, -90, -14, { hand: { x: 0.08, y: 1.13, side: 1 } }), K(0.55, 0, -90, -14, { hand: { x: 0.08, y: 1.13, side: 1 } }), K(0.8, 0, -90, -10, { hand: { x: 0.12, y: 1.4, side: 1 } })] },
};

const legExt: SeedIn = {
  slug: "extension-de-piernas", matchNames: ["Extensión de Piernas en Máquina"], name: "Extensión de piernas en máquina", muscleGroup: "Piernas",
  primaryMuscles: ["Cuádriceps"], secondaryMuscles: [], equipment: "Máquina",
  startPosition: "Sentado con la espalda pegada al respaldo, rodilla alineada con el eje de la máquina, rodillo sobre la parte baja de las espinillas, manos en los asideros.",
  execution: "Extiende las rodillas hasta casi bloquearlas, aprieta el cuádriceps 1 segundo y baja controlado en 2–3 segundos sin dejar caer el peso.",
  movementPath: "La pierna describe un arco de ~90° alrededor del eje de la rodilla.",
  endPosition: "Rodillas casi extendidas, cuádriceps contraído, cadera pegada al asiento.",
  commonErrors: ["Despegar la cadera del asiento", "Impulsar con rebote", "Bloquear la rodilla con fuerza", "Usar un peso excesivo y acortar el recorrido"],
  tips: ["Ajusta el respaldo para que la rodilla coincida con el eje", "Punta del pie neutra"],
  animation: { ...base, anchor: seatAnchor, views: ["side", "oblique"], props: [{ type: "seat", x: 0, y: 0.45 }], checks: { feetGrounded: false, barOverMidfoot: false, skipElbowRom: true },
    keyframes: [K(0, 0, -90, -10, { arm: { ua: 188, fa: 150 } }), K(0.35, -45, -90, -10, { arm: { ua: 188, fa: 150 } }), K(0.5, -82, -90, -10, { arm: { ua: 188, fa: 150 } }), K(0.58, -82, -90, -10, { arm: { ua: 188, fa: 150 } }), K(0.85, -30, -90, -10, { arm: { ua: 188, fa: 150 } })] },
};

const pushdown: SeedIn = {
  slug: "jalon-de-triceps-polea", matchNames: ["Jalón de Tríceps en Polea", "Jalón de Tríceps en Polea con Cuerda"], name: "Jalón de tríceps en polea", muscleGroup: "Brazos",
  primaryMuscles: ["Tríceps braquial"], secondaryMuscles: ["Ancóneo", "Core"], equipment: "Polea alta",
  startPosition: "De pie frente a la polea, tronco ligeramente inclinado, codos pegados a las costillas con 90° de flexión, manos en el agarre (barra o cuerda).",
  execution: "Extiende los codos empujando el agarre hacia abajo sin mover los brazos; contrae el tríceps 1 segundo y regresa controlado hasta los 90°.",
  movementPath: "Solo se mueven los antebrazos; los codos permanecen fijos junto al cuerpo.",
  endPosition: "Codos extendidos, muñecas neutras, hombros abajo.",
  commonErrors: ["Despegar los codos del torso", "Balancear el tronco", "Encoger los hombros", "Dejar subir el peso demasiado rápido"],
  tips: ["Con cuerda, abre las manos al final", "Peso que permita 10–15 repeticiones limpias"],
  animation: { ...base, anchor: ankleAnchor, views: ["side", "oblique", "front"], props: [{ type: "cable", x: 0.2, y: 2.2 }], checks: { feetGrounded: true, barOverMidfoot: false, skipElbowRom: false },
    keyframes: [K(0, 0, 0, 6, { arm: { ua: 178, fa: 80 } }), K(0.3, 0, 0, 6, { arm: { ua: 179, fa: 125 } }), K(0.48, 0, 0, 6, { arm: { ua: 180, fa: 178 } }), K(0.58, 0, 0, 6, { arm: { ua: 180, fa: 178 } }), K(0.8, 0, 0, 6, { arm: { ua: 179, fa: 120 } })] },
};

export const EXERCISE_SEEDS: ExerciseSeed[] = [squat, deadlift, press, bench, curl, row, pullup, pushup, hipThrust, rdl, pulldown, legExt, pushdown].map((e) => ({ ...e, animation: animationSchema.parse(e.animation) }));
