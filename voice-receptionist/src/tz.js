// Utilidades de zona horaria sin dependencias (Intl).
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const fmts = new Map();
function parts(date, tz) {
  let f = fmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    fmts.set(tz, f);
  }
  const o = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second };
}

/** Hora de pared (en tz) -> Date UTC. */
export function zonedToUtc(dateStr, hhmm, tz) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = guess;
  for (let i = 0; i < 3; i++) {
    const p = parts(new Date(t), tz);
    const shown = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
    t += guess - shown;
  }
  return new Date(t);
}

export function localDate(date, tz) {
  const p = parts(date, tz);
  return `${p.y}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}
export function localHHMM(date, tz) {
  const p = parts(date, tz);
  return `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
}
export function dayKey(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

/** "sábado 5 de diciembre" */
export function spokenDate(date, tz) {
  const ds = localDate(date, tz);
  const [y, m, d] = ds.split('-').map(Number);
  return `${DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} de ${MESES[m - 1]}`;
}
/** "3:30 de la tarde" */
export function spokenTime(date, tz) {
  const [h, m] = localHHMM(date, tz).split(':').map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const per = h < 12 ? 'de la mañana' : h < 19 ? 'de la tarde' : 'de la noche';
  return `${h12}${m ? ':' + String(m).padStart(2, '0') : ''} ${per}`.replace(/^12 de la tarde$/, '12 del día');
}
/** Offset ISO ("-07:00") de tz en ese instante. */
export function isoLocal(date, tz) {
  const p = parts(date, tz);
  const shown = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  const off = Math.round((shown - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  const sign = off < 0 ? '-' : '+';
  const a = Math.abs(off);
  const pad = (n) => String(n).padStart(2, '0');
  return `${localDate(date, tz)}T${pad(p.h)}:${pad(p.mi)}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
