// Entrada para Vercel (Node functions). vercel.json reescribe todas las rutas aquí.
import { buildApp } from '../src/server.js';
let app;
export default function handler(req, res) {
  app ??= buildApp(process.env);
  return app.handler(req, res);
}
