// Crea el gimnasio y el propietario inicial SOLO si no existe ningún usuario. Lee BOOTSTRAP_* (variables temporales).
export {};
const { db, pool, schema: s } = await import("../src/db/client");
const { createUser } = await import("../src/server/services/auth");
const email = process.env.BOOTSTRAP_EMAIL, password = process.env.BOOTSTRAP_PASSWORD, gym = process.env.BOOTSTRAP_GYM ?? "Gimnasio";
if (email && password) {
  const existing = await db.select({ id: s.users.id }).from(s.users).limit(1);
  if (existing.length) console.log("[bootstrap] ya hay usuarios: no se crea nada");
  else {
    const slug = gym.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "gym";
    const [g] = await db.insert(s.gyms).values({ name: gym, slug }).returning();
    await createUser({ gymId: g!.id, email, name: "Propietario", password, role: "owner" });
    console.log("[bootstrap] propietario creado");
  }
} else console.log("[bootstrap] sin variables: omitido");
await pool.end();
