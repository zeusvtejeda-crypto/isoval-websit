export class AppError extends Error {
  constructor(public status: number, message: string, public code = "error") { super(message); }
}
export const notFound = (what = "Recurso") => new AppError(404, `${what} no encontrado`, "not_found");
export const forbidden = () => new AppError(403, "Sin permiso", "forbidden");
export const unauthorized = () => new AppError(401, "No autenticado", "unauthorized");
export const badRequest = (m: string) => new AppError(400, m, "bad_request");
export const conflict = (m: string) => new AppError(409, m, "conflict");
