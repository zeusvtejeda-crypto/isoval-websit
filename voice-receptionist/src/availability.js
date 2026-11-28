import { zonedToUtc, localDate, localHHMM, dayKey, addDays, spokenDate, spokenTime, isoLocal } from './tz.js';

const PART_OF_DAY = { morning: [0, 12 * 60], afternoon: [12 * 60, 24 * 60], any: [0, 24 * 60] };
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

export function getService(cfg, id) {
  return cfg.services.find((s) => s.id === id) || null;
}

function overlaps(aStart, aEnd, busy, bufferMs) {
  return busy.some((b) => aStart < b.end.getTime() + bufferMs && aEnd > b.start.getTime() - bufferMs);
}

/** Todos los inicios válidos de un día (sin consultar la agenda). */
export function daySlots(cfg, service, dateStr) {
  const tz = cfg.timezone;
  const ranges = cfg.working_hours[dayKey(dateStr)] || [];
  const step = cfg.booking.slot_step_min;
  const out = [];
  for (const [from, to] of ranges) {
    for (let t = toMin(from); t + service.duration_min <= toMin(to); t += step) {
      const hh = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      out.push(zonedToUtc(dateStr, hh, tz));
    }
  }
  return out;
}

/** Valida un inicio concreto contra horario, aviso mínimo, horizonte y reservas existentes. */
export function isSlotFree(cfg, service, start, busy, now = new Date()) {
  const tz = cfg.timezone;
  const ds = localDate(start, tz);
  const valid = daySlots(cfg, service, ds).some((s) => s.getTime() === start.getTime());
  if (!valid) return { ok: false, reason: 'fuera_de_horario' };
  if (start.getTime() < now.getTime() + cfg.booking.min_notice_min * 60000) return { ok: false, reason: 'muy_pronto' };
  if (ds > addDays(localDate(now, tz), cfg.booking.horizon_days)) return { ok: false, reason: 'muy_lejos' };
  const end = start.getTime() + service.duration_min * 60000;
  if (overlaps(start.getTime(), end, busy, cfg.booking.buffer_min * 60000)) return { ok: false, reason: 'ocupado' };
  return { ok: true };
}

export function describeSlot(cfg, service, start) {
  const tz = cfg.timezone;
  return {
    start: isoLocal(start, tz),
    start_utc: start.toISOString(),
    date: localDate(start, tz),
    time: localHHMM(start, tz),
    spoken: `${spokenDate(start, tz)} a las ${spokenTime(start, tz)}`,
    service_id: service.id,
  };
}

/**
 * Hasta `max` horarios libres desde `fromDate` (por defecto hoy), filtrando franja y descartes.
 * Prefiere variedad: el primero libre y otro de distinto día u hora separada.
 */
export async function findSlots(cfg, calendar, { service, fromDate, partOfDay = 'any', excluded = [], max = 2, now = new Date() }) {
  const tz = cfg.timezone;
  const first = fromDate && fromDate >= localDate(now, tz) ? fromDate : localDate(now, tz);
  const last = addDays(localDate(now, tz), cfg.booking.horizon_days);
  const windowEnd = addDays(first, 14) < last ? addDays(first, 14) : last;
  const busy = await calendar.listBusy(zonedToUtc(first, '00:00', tz), zonedToUtc(addDays(windowEnd, 1), '00:00', tz));
  const [pFrom, pTo] = PART_OF_DAY[partOfDay] || PART_OF_DAY.any;
  const skip = new Set(excluded.map((s) => new Date(s).getTime()));
  const found = [];
  for (let d = first; d <= windowEnd && found.length < 40; d = addDays(d, 1)) {
    for (const s of daySlots(cfg, service, d)) {
      const m = toMin(localHHMM(s, tz));
      if (m < pFrom || m >= pTo || skip.has(s.getTime())) continue;
      if (isSlotFree(cfg, service, s, busy, now).ok) found.push(s);
    }
    if (found.length >= 6) break;
  }
  const picked = [];
  for (const s of found) {
    if (picked.length === 0) { picked.push(s); continue; }
    const gap = (s.getTime() - picked[0].getTime()) / 3600000;
    if (picked.length < max && gap >= 2) picked.push(s);
  }
  for (const s of found) if (picked.length < max && !picked.includes(s)) picked.push(s);
  return picked.sort((a, b) => a - b).map((s) => describeSlot(cfg, service, s));
}
