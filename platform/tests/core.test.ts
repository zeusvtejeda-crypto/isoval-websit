import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, pool, schema as s } from "@/db/client";
import { login, ctxFromToken, createUser } from "@/server/services/auth";
import { clientByToken, getClient, listClients, rotateToken } from "@/server/services/clients";
import { assignRoutine, getRoutine, updateRoutine, listAssignments } from "@/server/services/routines";
import { finishWorkout, logSet, startWorkout, sessionState } from "@/server/services/workouts";
import { runTick } from "@/server/services/automations";
import { listNotifications } from "@/server/services/notifications";
import { setSchedule, trainerSetAttendance, listAttendance } from "@/server/services/attendance";
import { generateProposal, acceptProposal } from "@/server/services/ai";
import { dashboard, clientReport } from "@/server/services/reports";
import { D, makeClient, makeGym, makeRoutine, resetDb, exId } from "./helpers";

beforeAll(async () => { await resetDb(); });

describe("auth", () => {
  it("login correcto, incorrecto y bloqueo tras 5 fallos", async () => {
    const { gym } = await makeGym();
    await createUser({ gymId: gym.id, email: "lock@test.local", name: "L", password: "correct-horse-battery" });
    const ok = await login("LOCK@test.local", "correct-horse-battery");
    expect((await ctxFromToken(ok.token))?.gymId).toBe(gym.id);
    for (let i = 0; i < 5; i++) await expect(login("lock@test.local", "mala-contrasena")).rejects.toMatchObject({ status: 401 });
    await expect(login("lock@test.local", "correct-horse-battery")).rejects.toMatchObject({ status: 429 });
    await expect(login("noexiste@test.local", "x".repeat(12))).rejects.toMatchObject({ status: 401 });
  });
  it("token inválido => sin contexto", async () => { expect(await ctxFromToken("nope")).toBeNull(); });
});

describe("aislamiento entre gimnasios", () => {
  it("un gimnasio no ve ni asigna datos de otro", async () => {
    const a = await makeGym("A"); const b = await makeGym("B");
    const { client } = await makeClient(a.ctx);
    const r = await makeRoutine(a.ctx);
    await expect(getClient(b.ctx, client.id)).rejects.toMatchObject({ status: 404 });
    expect((await listClients(b.ctx)).length).toBe(0);
    await expect(getRoutine(b.ctx, r.id)).rejects.toMatchObject({ status: 404 });
    await expect(assignRoutine(b.ctx, { clientId: client.id, routineId: r.id, startDate: "2026-12-01", weeks: 4 })).rejects.toMatchObject({ status: 404 });
    await expect(trainerSetAttendance(b.ctx, client.id, "2026-12-01", "present")).rejects.toMatchObject({ status: 404 });
  });
});

describe("enlace privado del cliente", () => {
  it("solo el hash se guarda y rotar invalida el anterior", async () => {
    const { ctx } = await makeGym();
    const { client, accessToken } = await makeClient(ctx);
    const [row] = await db.select().from(s.clients).where(eq(s.clients.id, client.id));
    expect(row!.accessTokenHash).not.toContain(accessToken);
    expect((await clientByToken(accessToken))?.id).toBe(client.id);
    const nuevo = await rotateToken(ctx, client.id);
    expect(await clientByToken(accessToken)).toBeNull();
    expect((await clientByToken(nuevo))?.id).toBe(client.id);
    expect(await clientByToken("corto")).toBeNull();
  });
});

describe("rutinas y vigencia", () => {
  it("asignar clona la plantilla, calcula vencimiento y la edición posterior no la altera", async () => {
    const { ctx } = await makeGym();
    const { client } = await makeClient(ctx);
    const tpl = await makeRoutine(ctx, 2);
    const a = await assignRoutine(ctx, { clientId: client.id, routineId: tpl.id, startDate: "2026-12-01", weeks: 4 });
    expect(a.endDate).toBe("2026-12-28");
    expect(a.routineId).not.toBe(tpl.id);
    await updateRoutine(ctx, tpl.id, { name: "Cambiada", days: [{ name: "Solo", exercises: [{ exerciseId: await exId("curl-biceps-mancuernas"), sets: 1, repsMin: 1, repsMax: 1, restSec: 0 }] }] });
    const frozen = await getRoutine(ctx, a.routineId);
    expect(frozen.name).toBe("Rutina test"); expect(frozen.days.length).toBe(2);
    const a2 = await assignRoutine(ctx, { clientId: client.id, routineId: tpl.id, startDate: "2026-12-29", weeks: 2 });
    const all = await listAssignments(ctx, client.id);
    expect(all.find((x) => x.a.id === a.id)?.a.status).toBe("cancelled");
    expect(a2.status).toBe("active");
    await expect(assignRoutine(ctx, { clientId: client.id, routineId: tpl.id, startDate: "2026-12-29", weeks: 0 })).rejects.toMatchObject({ status: 400 });
  });
  it("rechaza ejercicios inexistentes", async () => {
    const { ctx } = await makeGym();
    await expect(updateRoutine(ctx, (await makeRoutine(ctx)).id, { name: "x1", days: [{ name: "d", exercises: [{ exerciseId: "00000000-0000-4000-8000-000000000000", sets: 1, repsMin: 1, repsMax: 1 }] }] })).rejects.toMatchObject({ status: 400 });
  });
});

describe("entrenamiento del cliente", () => {
  it("inicio, series, fin, asistencia, eventos y semana completa", async () => {
    const { ctx, gym } = await makeGym();
    const { client } = await makeClient(ctx);
    const tpl = await makeRoutine(ctx, 2);
    const a = await assignRoutine(ctx, { clientId: client.id, routineId: tpl.id, startDate: "2026-12-01", weeks: 4 });
    const r = await getRoutine(ctx, a.routineId);
    const cref = { id: client.id, gymId: gym.id };
    await expect(startWorkout(cref, r.days[0]!.id, D("2026-11-30T20:00:00Z"))).rejects.toMatchObject({ status: 409 }); // antes de iniciar
    const t1 = D("2026-12-02T18:00:00Z"); // mié 12:00 local
    const ws = await startWorkout(cref, r.days[0]!.id, t1);
    expect((await startWorkout(cref, r.days[0]!.id, t1)).id).toBe(ws.id); // reanuda, no duplica
    const re = r.days[0]!.exercises[0]!;
    await logSet(cref, ws.id, { routineExerciseId: re.id, setNumber: 1, weightKg: 80, reps: 5 });
    await logSet(cref, ws.id, { routineExerciseId: re.id, setNumber: 1, weightKg: 82.5, reps: 5 }); // corrección
    expect((await sessionState(cref, ws.id)).sets.length).toBe(1);
    await expect(logSet(cref, ws.id, { routineExerciseId: re.id, setNumber: 1, weightKg: -5, reps: 5 })).rejects.toThrow();
    await finishWorkout(cref, ws.id, "", D("2026-12-02T19:00:00Z"));
    const ws2 = await startWorkout(cref, r.days[1]!.id, D("2026-12-03T18:00:00Z"));
    await finishWorkout(cref, ws2.id, "", D("2026-12-03T19:00:00Z"));
    const kinds = (await listNotifications(ctx)).map((n) => n.kind);
    expect(kinds).toContain("workout_started"); expect(kinds).toContain("workout_finished"); expect(kinds).toContain("week_completed");
    expect(kinds).not.toContain("set_completed"); // desactivado por defecto
    const att = await listAttendance(ctx, { clientId: client.id, from: "2026-12-01", to: "2026-12-31" });
    expect(att.every((x) => x.a.status === "present")).toBe(true);
    // otro cliente no puede tocar esta sesión
    const other = await makeClient(ctx, "Otro Cliente");
    await expect(logSet({ id: other.client.id, gymId: gym.id }, ws.id, { routineExerciseId: re.id, setNumber: 2, weightKg: 10, reps: 5 })).rejects.toMatchObject({ status: 404 });
    const rep = await clientReport(ctx, client.id, D("2026-12-04T18:00:00Z"));
    expect(rep.completed).toBe(2);
  });
  it("las notificaciones no filtran correo ni teléfono del cliente", async () => {
    const { ctx, gym } = await makeGym();
    const { client } = await makeClient(ctx);
    const a = await assignRoutine(ctx, { clientId: client.id, routineId: (await makeRoutine(ctx)).id, startDate: "2026-12-01", weeks: 4 });
    const r = await getRoutine(ctx, a.routineId);
    await startWorkout({ id: client.id, gymId: gym.id }, r.days[0]!.id, D("2026-12-02T18:00:00Z"));
    const txt = JSON.stringify(await listNotifications(ctx));
    expect(txt).not.toContain("ana.privada"); expect(txt).not.toContain("5555551234"); expect(txt).not.toContain("rodilla");
  });
});

describe("automatizaciones", () => {
  it("inasistencia SOLO con horario programado, tolerancia respetada, idempotente y corregible", async () => {
    const { ctx, gym } = await makeGym(); const GID = gym.id;
    const withSched = (await makeClient(ctx, "Con Horario")).client;
    const noSched = (await makeClient(ctx, "Sin Horario")).client;
    await setSchedule(ctx, withSched.id, [{ weekday: 1, startTime: "18:00", graceMinutes: 90 }]); // lunes 18:00 local
    const tpl = await makeRoutine(ctx);
    for (const c of [withSched, noSched]) await assignRoutine(ctx, { clientId: c.id, routineId: tpl.id, startDate: "2026-11-01", weeks: 12 });
    // lunes 30-nov-2026 19:00 local = 01:00Z del martes: aún dentro de tolerancia (19:30)
    let sum = await runTick(D("2026-12-01T01:00:00Z"), GID);
    expect(sum.absences).toBe(0);
    // 20:00 local => ya pasó la tolerancia
    sum = await runTick(D("2026-12-01T02:00:00Z"), GID);
    expect(sum.absences).toBe(1);
    expect((await runTick(D("2026-12-01T02:05:00Z"), GID)).absences).toBe(0); // idempotente
    const att = await listAttendance(ctx, { from: "2026-11-30", to: "2026-11-30" });
    expect(att.length).toBe(1); expect(att[0]!.a.clientId).toBe(withSched.id); expect(att[0]!.a.source).toBe("auto");
    // corrección manual del entrenador
    await trainerSetAttendance(ctx, withSched.id, "2026-11-30", "excused", "Avisó por mensaje");
    await runTick(D("2026-12-01T03:00:00Z"), GID);
    const [after] = await listAttendance(ctx, { clientId: withSched.id, from: "2026-11-30", to: "2026-11-30" });
    expect(after!.a.status).toBe("excused"); expect(after!.a.source).toBe("trainer");
    expect(gym.id).toBeTruthy();
  });
  it("si el cliente entrenó ese día no hay inasistencia", async () => {
    const { ctx, gym } = await makeGym(); const GID = gym.id;
    const { client } = await makeClient(ctx);
    await setSchedule(ctx, client.id, [{ weekday: 1, startTime: "18:00", graceMinutes: 60 }]);
    const a = await assignRoutine(ctx, { clientId: client.id, routineId: (await makeRoutine(ctx)).id, startDate: "2026-11-01", weeks: 12 });
    const r = await getRoutine(ctx, a.routineId);
    await startWorkout({ id: client.id, gymId: gym.id }, r.days[0]!.id, D("2026-11-30T23:30:00Z")); // lun 17:30 local
    expect((await runTick(D("2026-12-01T03:00:00Z"), GID)).absences).toBe(0);
  });
  it("inactividad, por vencer y vencida (sin duplicar)", async () => {
    const { ctx } = await makeGym(); const GID = ctx.gymId;
    const { client } = await makeClient(ctx);
    await assignRoutine(ctx, { clientId: client.id, routineId: (await makeRoutine(ctx)).id, startDate: "2026-12-01", weeks: 2 }); // vence 14-dic
    let sum = await runTick(D("2026-12-08T18:00:00Z"), GID); // 7 días sin entrenar; faltan 6 días
    expect(sum.inactive).toBe(1); expect(sum.expiring).toBe(1);
    sum = await runTick(D("2026-12-08T19:00:00Z"), GID);
    expect(sum.inactive + sum.expiring).toBe(0);
    sum = await runTick(D("2026-12-20T18:00:00Z"), GID);
    expect(sum.expired).toBe(1);
    const kinds = (await listNotifications(ctx)).map((n) => n.kind);
    expect(kinds).toEqual(expect.arrayContaining(["client_inactive", "assignment_expiring", "assignment_expired"]));
    const [a] = await db.select().from(s.assignments).where(and(eq(s.assignments.clientId, client.id)));
    expect(a!.status).toBe("expired");
  });
  it("el dashboard refleja entrenamientos en curso", async () => {
    const { ctx, gym } = await makeGym();
    const { client } = await makeClient(ctx);
    const a = await assignRoutine(ctx, { clientId: client.id, routineId: (await makeRoutine(ctx)).id, startDate: "2026-12-01", weeks: 4 });
    const r = await getRoutine(ctx, a.routineId);
    const now = D("2026-12-02T18:00:00Z");
    await startWorkout({ id: client.id, gymId: gym.id }, r.days[0]!.id, now);
    const d = await dashboard(ctx, new Date(now.getTime() + 600000));
    expect(d.inProgress).toBe(1); expect(d.live[0]!.name).toBe("Ana Pérez"); expect(d.activeClients).toBe(1);
  });
});

describe("IA", () => {
  it("genera propuesta pendiente, usa solo la biblioteca, y NUNCA asigna sola", async () => {
    const { ctx } = await makeGym();
    const { client } = await makeClient(ctx);
    const res = await generateProposal(ctx, { prompt: "Crea una rutina de hipertrofia de cuatro días para un cliente intermedio, priorizando espalda y hombros", clientId: client.id });
    expect(res.isModel).toBe(false); expect(res.proposal.days.length).toBe(4);
    expect(res.proposal.warnings.join(" ")).toMatch(/restricciones/);
    const n = (await db.select().from(s.assignments).where(eq(s.assignments.gymId, ctx.gymId))).length;
    expect(n).toBe(0);
    const routine = await acceptProposal(ctx, res.id);
    expect(routine.kind).toBe("template");
    await expect(acceptProposal(ctx, res.id)).rejects.toMatchObject({ status: 409 });
    expect((await db.select().from(s.assignments).where(eq(s.assignments.gymId, ctx.gymId))).length).toBe(0);
  });
  it("rechaza propuestas con ejercicios inventados", async () => {
    const { ctx } = await makeGym();
    const fake = { id: "fake", isModel: true, generate: async () => ({ name: "X1", description: "", rationale: "", warnings: [], days: [{ name: "d", exercises: [{ slug: "ejercicio-inventado", sets: 3, repsMin: 8, repsMax: 10, restSec: 60, notes: "" }] }] }) };
    await expect(generateProposal(ctx, { prompt: "rutina de prueba para validar" }, fake)).rejects.toMatchObject({ code: "ai_invalid" });
  });
});
import { afterAll } from "vitest";
afterAll(async () => { await pool.end(); });

describe("cambio de contraseña", () => {
  it("exige la actual, longitud mínima y cierra sesiones", async () => {
    const { gym } = await makeGym();
    const { changePassword } = await import("@/server/services/auth");
    const id = await createUser({ gymId: gym.id, email: `cp-${Date.now()}@test.local`, name: "C", password: "correct-horse-battery" });
    const ctx = { gymId: gym.id, userId: id, role: "trainer" as const };
    await expect(changePassword(ctx, "incorrecta-xxxx", "otra-contrasena-larga")).rejects.toMatchObject({ status: 400 });
    await expect(changePassword(ctx, "correct-horse-battery", "corta")).rejects.toMatchObject({ status: 400 });
    await changePassword(ctx, "correct-horse-battery", "otra-contrasena-larga");
    const [u] = await db.select().from(s.users).where(eq(s.users.id, id));
    await expect(login(u!.email, "correct-horse-battery")).rejects.toMatchObject({ status: 401 });
    expect((await login(u!.email, "otra-contrasena-larga")).token).toBeTruthy();
  });
});

describe("proveedor OpenAI", () => {
  it("se activa solo con AI_PROVIDER=openai y clave", async () => {
    const { activeProvider } = await import("@/server/services/ai");
    expect(activeProvider().id).toBe("rules");
    process.env.AI_PROVIDER = "openai"; process.env.OPENAI_API_KEY = "x";
    expect(activeProvider().id).toBe("openai");
    delete process.env.AI_PROVIDER; delete process.env.OPENAI_API_KEY;
  });
});

describe("marcas personales", () => {
  it("detecta una marca nueva solo si supera la anterior, notifica y resume por ejercicio", async () => {
    const { ctx, gym } = await makeGym(); const { client } = await makeClient(ctx);
    const { records } = await import("@/server/services/workouts");
    const a = await assignRoutine(ctx, { clientId: client.id, routineId: (await makeRoutine(ctx)).id, startDate: "2026-12-01", weeks: 4 });
    const r = await getRoutine(ctx, a.routineId); const ref = { id: client.id, gymId: gym.id }; const re = r.days[0]!.exercises[0]!;
    const w1 = await startWorkout(ref, r.days[0]!.id, D("2026-12-02T18:00:00Z"));
    expect((await logSet(ref, w1.id, { routineExerciseId: re.id, setNumber: 1, weightKg: 80, reps: 5 })).record).toBe(false); // primera vez: solo base
    await finishWorkout(ref, w1.id, "", D("2026-12-02T19:00:00Z"));
    const w2 = await startWorkout(ref, r.days[0]!.id, D("2026-12-04T18:00:00Z"));
    expect((await logSet(ref, w2.id, { routineExerciseId: re.id, setNumber: 1, weightKg: 75, reps: 5 })).record).toBe(false);
    expect((await logSet(ref, w2.id, { routineExerciseId: re.id, setNumber: 2, weightKg: 85, reps: 5 })).record).toBe(true);
    const rec = await records(ref); expect(rec[0]!.bestWeight).toBe(85);
    expect((await listNotifications(ctx)).some((n) => n.kind === "new_record")).toBe(true);
  });
});
