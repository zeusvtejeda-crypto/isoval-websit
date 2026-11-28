/** Lectura centralizada de variables de entorno. Nunca se imprimen valores. */
export const env = {
  get appEnv() { return process.env.APP_ENV ?? "development"; },
  get databaseUrl() {
    const u = process.env.APP_ENV === "test" ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;
    if (!u) throw new Error("DATABASE_URL no configurada");
    return u;
  },
  get sessionSecret() {
    const s = process.env.SESSION_SECRET ?? "";
    if (s.length < 32) throw new Error("SESSION_SECRET debe tener >= 32 caracteres");
    return s;
  },
  get isProd() { return process.env.APP_ENV === "production"; },
  get jobsToken() { return process.env.JOBS_TOKEN ?? ""; },
};
