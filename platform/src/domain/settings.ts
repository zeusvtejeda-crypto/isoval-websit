import { z } from "zod";

export const gymSettingsSchema = z.object({
  inactivityDays: z.number().int().min(1).max(60).default(5),
  expiringDays: z.number().int().min(1).max(30).default(7),
  notifyOnSet: z.boolean().default(false),
  defaultGraceMinutes: z.number().int().min(15).max(600).default(90),
});
export type GymSettings = z.infer<typeof gymSettingsSchema>;
export const parseSettings = (raw: unknown): GymSettings => gymSettingsSchema.parse(raw ?? {});
