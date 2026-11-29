import { sql } from "drizzle-orm";
import {
  boolean, date, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid, smallint, time,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const gymId = () => uuid("gym_id").notNull().references(() => gyms.id);

/** Multi-tenant: TODA tabla de negocio lleva gym_id y todo servicio filtra por él. */
export const gyms = pgTable("gyms", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  timezone: text("timezone").notNull().default("America/Mexico_City"),
  /** Reglas configurables de automatización (ver src/domain/settings.ts). */
  settings: jsonb("settings").notNull().default({}),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  gymId: gymId(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["owner", "trainer"] }).notNull().default("trainer"),
  active: boolean("active").notNull().default(true),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`)]);

export const sessions = pgTable("sessions", {
  /** sha256 del token de cookie; el token en claro nunca se guarda. */
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const clients = pgTable("clients", {
  id: id(),
  gymId: gymId(),
  trainerId: uuid("trainer_id").references(() => users.id),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  birthDate: date("birth_date"),
  sex: text("sex", { enum: ["f", "m", "x"] }),
  heightCm: numeric("height_cm", { precision: 5, scale: 1 }),
  experience: text("experience", { enum: ["beginner", "intermediate", "advanced"] }).notNull().default("beginner"),
  goals: text("goals").notNull().default(""),
  restrictions: text("restrictions").notNull().default(""),
  notes: text("notes").notNull().default(""),
  status: text("status", { enum: ["active", "paused", "archived"] }).notNull().default("active"),
  /** Enlace privado: se guarda solo el hash del token. Rotarlo invalida el enlace anterior. */
  accessTokenHash: text("access_token_hash").notNull().unique(),
  createdAt: createdAt(),
}, (t) => [index("clients_gym_idx").on(t.gymId, t.status)]);

export const bodyMeasurements = pgTable("body_measurements", {
  id: id(), gymId: gymId(),
  clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  measuredOn: date("measured_on").notNull(),
  weightKg: numeric("weight_kg", { precision: 5, scale: 1 }),
  bodyFatPct: numeric("body_fat_pct", { precision: 4, scale: 1 }),
  notes: text("notes").notNull().default(""),
  createdAt: createdAt(),
});

/** Horario programado: sin esto NO se puede declarar inasistencia. */
export const attendanceSchedules = pgTable("attendance_schedules", {
  id: id(), gymId: gymId(),
  clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  weekday: smallint("weekday").notNull(), // 0=domingo … 6=sábado
  startTime: time("start_time").notNull(),
  graceMinutes: integer("grace_minutes").notNull().default(90),
  active: boolean("active").notNull().default(true),
}, (t) => [uniqueIndex("sched_uq").on(t.clientId, t.weekday, t.startTime)]);

export const attendance = pgTable("attendance", {
  id: id(), gymId: gymId(),
  clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  status: text("status", { enum: ["present", "absent", "excused"] }).notNull(),
  source: text("source", { enum: ["client", "trainer", "workout", "auto"] }).notNull(),
  scheduleId: uuid("schedule_id").references(() => attendanceSchedules.id, { onDelete: "set null" }),
  note: text("note").notNull().default(""),
  updatedBy: uuid("updated_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("attendance_day_uq").on(t.clientId, t.day)]);

export const exercises = pgTable("exercises", {
  id: id(),
  /** null = biblioteca global del producto; con valor = ejercicio propio del gimnasio. */
  gymId: uuid("gym_id").references(() => gyms.id),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  muscleGroup: text("muscle_group").notNull(),
  primaryMuscles: jsonb("primary_muscles").$type<string[]>().notNull(),
  secondaryMuscles: jsonb("secondary_muscles").$type<string[]>().notNull(),
  equipment: text("equipment").notNull(),
  startPosition: text("start_position").notNull(),
  execution: text("execution").notNull(),
  movementPath: text("movement_path").notNull(),
  endPosition: text("end_position").notNull(),
  commonErrors: jsonb("common_errors").$type<string[]>().notNull(),
  tips: jsonb("tips").$type<string[]>().notNull(),
  /** AnimationSpec (ver src/domain/animation.ts). null = aún sin animación. */
  animation: jsonb("animation"),
  /** Imágenes ilustrativas (rutas /ex/... o URLs). Se muestran alternadas como animación simple. */
  images: jsonb("images").$type<string[]>().notNull().default([]),
  /** Una persona (entrenador) debe revisar la técnica antes de marcarla 'reviewed'. */
  reviewStatus: text("review_status", { enum: ["draft", "reviewed"] }).notNull().default("draft"),
  reviewedBy: uuid("reviewed_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("exercises_slug_uq").on(sql`coalesce(${t.gymId}::text,'global')`, t.slug)]);

export const routines = pgTable("routines", {
  id: id(), gymId: gymId(),
  trainerId: uuid("trainer_id").references(() => users.id),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  /** template = plantilla reutilizable; assigned = copia congelada ligada a una asignación. */
  kind: text("kind", { enum: ["template", "assigned"] }).notNull().default("template"),
  origin: text("origin", { enum: ["manual", "ai", "rules"] }).notNull().default("manual"),
  createdAt: createdAt(),
});

export const routineDays = pgTable("routine_days", {
  id: id(),
  routineId: uuid("routine_id").notNull().references(() => routines.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  name: text("name").notNull(),
  /** Nota del entrenador para todo el día (visible para el cliente). */
  note: text("note").notNull().default(""),
});

export const routineExercises = pgTable("routine_exercises", {
  id: id(),
  dayId: uuid("day_id").notNull().references(() => routineDays.id, { onDelete: "cascade" }),
  exerciseId: uuid("exercise_id").notNull().references(() => exercises.id),
  position: integer("position").notNull(),
  sets: integer("sets").notNull(),
  repsMin: integer("reps_min").notNull(),
  repsMax: integer("reps_max").notNull(),
  restSec: integer("rest_sec").notNull().default(90),
  tempo: text("tempo").notNull().default(""),
  notes: text("notes").notNull().default(""),
});

export const assignments = pgTable("assignments", {
  id: id(), gymId: gymId(),
  clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  routineId: uuid("routine_id").notNull().references(() => routines.id),
  sourceRoutineId: uuid("source_routine_id").references(() => routines.id),
  assignedBy: uuid("assigned_by").references(() => users.id),
  startDate: date("start_date").notNull(),
  weeks: integer("weeks").notNull(),
  endDate: date("end_date").notNull(),
  status: text("status", { enum: ["active", "expired", "cancelled"] }).notNull().default("active"),
  trainerNotes: text("trainer_notes").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [index("assign_client_idx").on(t.clientId, t.status)]);

export const workoutSessions = pgTable("workout_sessions", {
  id: id(), gymId: gymId(),
  clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  assignmentId: uuid("assignment_id").notNull().references(() => assignments.id),
  dayId: uuid("day_id").notNull().references(() => routineDays.id),
  localDay: date("local_day").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  clientNote: text("client_note").notNull().default(""),
}, (t) => [index("ws_client_idx").on(t.clientId, t.startedAt)]);

export const setLogs = pgTable("set_logs", {
  id: id(), gymId: gymId(),
  sessionId: uuid("session_id").notNull().references(() => workoutSessions.id, { onDelete: "cascade" }),
  routineExerciseId: uuid("routine_exercise_id").notNull().references(() => routineExercises.id),
  exerciseId: uuid("exercise_id").notNull().references(() => exercises.id),
  setNumber: integer("set_number").notNull(),
  weightKg: numeric("weight_kg", { precision: 6, scale: 2 }).notNull(),
  reps: integer("reps").notNull(),
  loggedAt: timestamp("logged_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("set_uq").on(t.sessionId, t.routineExerciseId, t.setNumber)]);

export const exerciseCompletions = pgTable("exercise_completions", {
  sessionId: uuid("session_id").notNull().references(() => workoutSessions.id, { onDelete: "cascade" }),
  routineExerciseId: uuid("routine_exercise_id").notNull().references(() => routineExercises.id),
  doneAt: timestamp("done_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("exc_uq").on(t.sessionId, t.routineExerciseId)]);

/** Bitácora inmutable de eventos de dominio; las reglas leen de aquí. Sin datos personales en payload. */
export const events = pgTable("events", {
  id: id(), gymId: gymId(),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  payload: jsonb("payload").notNull().default({}),
  dedupeKey: text("dedupe_key"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("events_dedupe_uq").on(t.gymId, t.dedupeKey), index("events_gym_time").on(t.gymId, t.occurredAt)]);

export const notifications = pgTable("notifications", {
  id: id(), gymId: gymId(),
  /** null = para todo el equipo del gimnasio; con valor = entrenador concreto. */
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  severity: text("severity", { enum: ["info", "success", "warning", "critical"] }).notNull().default("info"),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  dedupeKey: text("dedupe_key"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("notif_dedupe_uq").on(t.gymId, t.dedupeKey), index("notif_gym_idx").on(t.gymId, t.createdAt)]);

/** Cola de entrega externa (push/email). Sin proveedor configurado => 'skipped'. */
export const notificationDeliveries = pgTable("notification_deliveries", {
  id: id(),
  notificationId: uuid("notification_id").notNull().references(() => notifications.id, { onDelete: "cascade" }),
  channel: text("channel", { enum: ["push", "email"] }).notNull(),
  status: text("status", { enum: ["pending", "sent", "failed", "skipped"] }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const messages = pgTable("messages", {
  id: id(), gymId: gymId(),
  clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  sender: text("sender", { enum: ["trainer", "client"] }).notNull(),
  body: text("body").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const aiProposals = pgTable("ai_proposals", {
  id: id(), gymId: gymId(),
  trainerId: uuid("trainer_id").references(() => users.id),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
  prompt: text("prompt").notNull(),
  provider: text("provider").notNull(),
  proposal: jsonb("proposal").notNull(),
  status: text("status", { enum: ["pending", "accepted", "discarded"] }).notNull().default("pending"),
  routineId: uuid("routine_id").references(() => routines.id),
  createdAt: createdAt(),
});

export const auditLog = pgTable("audit_log", {
  id: id(), gymId: uuid("gym_id"),
  actorId: uuid("actor_id"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  createdAt: createdAt(),
});
