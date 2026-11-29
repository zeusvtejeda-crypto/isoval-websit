'use strict';
(() => {
  const ROOMS = ['Sala', 'Dormitorio', 'Cocina', 'Baño'];
  const DUR = [4, 4, 3, 4];
  const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];
  const MAX_SIDE = 2400;
  const DEFAULT_TITLE = 'Tour de la propiedad', DEFAULT_CTA = 'Agenda tu visita';
  const FONT = '"Avenir Next","Helvetica Neue",Inter,system-ui,"Segoe UI",Roboto,Arial,sans-serif';
  const $ = (s) => document.querySelector(s);

  const state = {
    step: 1, sel: 0, music: true, title: '', cta: '',
    items: ROOMS.map((room) => ({ room, canvas: null, thumb: '', fileName: '', blob: null, mode: 'fill', fx: 0.5, fy: 0.5 })),
    job: null, busy: false, done: false,
  };
  const loaded = () => state.items.filter((i) => i.canvas).length;
  const titleText = () => state.title.trim() || DEFAULT_TITLE;
  const ctaText = () => state.cta.trim() || DEFAULT_CTA;

  // ---------- utilidades ----------
  let toastT;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 4200); }
  const blobOf = (cv, type, q) => new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), type, q));

  async function decode(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) { /* cae al <img> */ }
    }
    const url = URL.createObjectURL(file);
    try {
      return await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('decode')); im.src = url; });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
  const dims = (im) => [im.naturalWidth || im.width, im.naturalHeight || im.height];

  async function loadFile(idx, file) {
    const okType = ACCEPT.includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!okType) return toast('Formato no compatible. Usa JPG, PNG o WebP.');
    let im;
    try { im = await decode(file); } catch { return toast('No pudimos abrir esa imagen. Prueba con otra.'); }
    const [w, h] = dims(im);
    if (Math.min(w, h) < 400) return toast('La foto es muy pequeña (mínimo 400 px por lado).');
    const k = Math.min(1, MAX_SIDE / Math.max(w, h));
    const cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); // PNG con transparencia → fondo blanco
    c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, 0, cv.width, cv.height);
    if (im.close) im.close();
    const tk = 192 / Math.max(cv.width, cv.height), tc = document.createElement('canvas');
    tc.width = Math.round(cv.width * tk); tc.height = Math.round(cv.height * tk);
    tc.getContext('2d').drawImage(cv, 0, 0, tc.width, tc.height);
    const it = state.items[idx];
    Object.assign(it, { canvas: cv, thumb: tc.toDataURL('image/jpeg', 0.8), fileName: file.name, blob: null, fx: 0.5, fy: 0.5 });
    it.mode = 'fill';
    resetResult();
    renderSlots(); refresh();
  }

  // ---------- encuadre ----------
  const R = 9 / 16;
  function visibleFraction(cv) {
    const r = cv.width / cv.height;
    return r > R ? R / r : r / R;
  }
  function axisOf(cv) { const r = cv.width / cv.height; return r > R * 1.02 ? 'x' : r < R * 0.98 ? 'y' : null; }

  function drawCover(ctx, img, W, H, fx, fy) {
    const iw = img.width, ih = img.height;
    let sw, sh;
    if (iw / ih > W / H) { sh = ih; sw = ih * W / H; } else { sw = iw; sh = iw * H / W; }
    ctx.drawImage(img, (iw - sw) * fx, (ih - sh) * fy, sw, sh, 0, 0, W, H);
  }
  function drawFit(ctx, img, W, H) {
    const s = document.createElement('canvas'); s.width = 27; s.height = 48;
    const sc = s.getContext('2d'); drawCover(sc, img, 27, 48, 0.5, 0.5);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(s, 0, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(0, 0, W, H);
    const k = Math.min(W / img.width, H / img.height), w = img.width * k, h = img.height * k;
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  }

  // ---------- textos superpuestos (se hornean en PNG y los usa FFmpeg) ----------
  function wrap(ctx, text, maxW) {
    const words = text.split(/\s+/).filter(Boolean), lines = []; let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  // Zona segura de Reels (1080×1920): márgenes laterales 140 px, inferior hasta y=1540, superior desde y=270
  const SAFE = { x0: 140, x1: 940, y0: 270, y1: 1540 };
  function overlayCanvas(kind) {
    const W = 1080, H = 1920, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d'); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    const maxW = SAFE.x1 - SAFE.x0, cx = W / 2;
    const g = c.createLinearGradient(0, 760, 0, H);
    g.addColorStop(0, 'rgba(6,18,20,0)'); g.addColorStop(1, 'rgba(6,18,20,.74)');
    c.fillStyle = g; c.fillRect(0, 760, W, H - 760);
    c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 18; c.shadowOffsetY = 4;
    if (kind === 'title') {
      let size = 112, lines;
      for (; size >= 56; size -= 4) { c.font = `800 ${size}px ${FONT}`; lines = wrap(c, titleText(), maxW); if (lines.length <= 3 && lines.every((l) => c.measureText(l).width <= maxW)) break; }
      const lh = size * 1.12, bottom = 1480, top = bottom - lh * lines.length;
      c.fillStyle = '#fff';
      lines.forEach((l, i) => c.fillText(l, cx, top + lh * (i + 0.82)));
      c.shadowColor = 'transparent'; c.fillStyle = '#f2a93b';
      c.beginPath(); c.roundRect(cx - 60, top - 46, 120, 10, 5); c.fill();
    } else {
      c.font = `600 40px ${FONT}`; c.fillStyle = 'rgba(255,255,255,.88)';
      const nm = wrap(c, titleText(), maxW)[0]; c.fillText(nm.length < titleText().length ? nm + '…' : nm, cx, 1250);
      let size = 72, w;
      for (; size >= 36; size -= 4) { c.font = `800 ${size}px ${FONT}`; w = c.measureText(ctaText()).width; if (w <= maxW - 120) break; }
      const pw = Math.min(maxW, w + 120), ph = 140, py = 1290;
      c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 24;
      c.fillStyle = '#f2a93b'; c.beginPath(); c.roundRect(cx - pw / 2, py, pw, ph, ph / 2); c.fill();
      c.shadowColor = 'transparent'; c.fillStyle = '#0e3b3c'; c.fillText(ctaText(), cx, py + ph / 2 + size * 0.34);
    }
    return cv;
  }

  // ---------- vista previa ----------
  function drawPreview() {
    const cv = $('#preview'), c = cv.getContext('2d'), W = cv.width, H = cv.height;
    const it = state.items[state.sel];
    c.clearRect(0, 0, W, H); c.fillStyle = '#10181a'; c.fillRect(0, 0, W, H);
    if (it.canvas) { if (it.mode === 'fit') drawFit(c, it.canvas, W, H); else drawCover(c, it.canvas, W, H, it.fx, it.fy); }
    else { c.fillStyle = '#6b7e82'; c.font = `600 ${W / 18}px ${FONT}`; c.textAlign = 'center'; c.fillText(`Falta la foto de ${it.room}`, W / 2, H / 2); }
    const kind = state.sel === 0 ? 'title' : state.sel === 3 ? 'cta' : null;
    if (kind) c.drawImage(overlayCanvas(kind), 0, 0, W, H);
    $('#sceneChip').textContent = `Escena ${state.sel + 1} · ${DUR[state.sel]} s · ${it.room}`;
  }

  function syncControls() {
    const it = state.items[state.sel];
    document.querySelectorAll('#sceneTabs button').forEach((b, i) => b.setAttribute('aria-selected', i === state.sel));
    document.querySelectorAll('#modeSeg button').forEach((b) => b.setAttribute('aria-checked', b.dataset.mode === it.mode));
    document.querySelectorAll('#musicSeg button').forEach((b) => b.setAttribute('aria-checked', (b.dataset.music === '1') === state.music));
    const ax = it.canvas ? axisOf(it.canvas) : null, sl = $('#frame'), box = sl.closest('.slider');
    const usable = it.canvas && it.mode === 'fill' && ax;
    box.classList.toggle('off', !usable);
    sl.value = Math.round((ax === 'y' ? it.fy : it.fx) * 100);
    $('#axisLabel').textContent = ax === 'y' ? 'Encuadre vertical' : 'Encuadre horizontal';
    $('#axisHint').innerHTML = ax === 'y' ? '<i>Arriba</i><i>Abajo</i>' : '<i>Izquierda</i><i>Derecha</i>';
    const info = $('#fitInfo'), sug = $('#suggestFit'); info.className = 'hint'; sug.hidden = true;
    if (!it.canvas) info.textContent = 'Primero sube esta foto en el paso 1.';
    else if (it.mode === 'fit') info.textContent = 'Se muestra la foto completa, sin recortes, sobre un fondo desenfocado.';
    else {
      const v = Math.round(visibleFraction(it.canvas) * 100);
      info.textContent = v >= 99 ? 'La foto ya tiene proporción vertical: se usa completa.' : `Se ve el ${v}% de la foto (el resto se recorta).`;
      if (v < 45) { info.classList.add('warn'); info.textContent += ' Pierdes mucho contenido.'; sug.hidden = false; }
    }
  }
  function refresh() {
    drawPreview(); syncControls();
    const n = loaded(), next = $('#next');
    renderTabs();
    if (state.step === 2) {
      next.textContent = n < 4 ? `Faltan ${4 - n} foto${4 - n > 1 ? 's' : ''}` : '🎬 Generar video';
      next.disabled = n < 4 || state.busy;
    }
  }
  function renderTabs() {
    $('#sceneTabs').innerHTML = state.items.map((it, i) =>
      `<button type="button" role="tab" data-i="${i}" aria-selected="${i === state.sel}">${i + 1}. ${it.room}<small>${DUR[i]} s${it.canvas ? '' : ' · falta'}</small></button>`).join('');
  }

  // ---------- paso 1 ----------
  function renderSlots() {
    $('#slots').innerHTML = state.items.map((it, i) => `
      <li class="slot ${it.canvas ? 'filled' : ''}" data-i="${i}">
        <button type="button" class="thumb" data-act="pick" aria-label="${it.canvas ? 'Reemplazar' : 'Subir'} foto de ${it.room}">
          ${it.canvas ? `<img alt="Miniatura de ${it.room}" src="${it.thumb}">` : '＋'}
        </button>
        <div class="sinfo">
          <div class="meta"><span class="room">${it.room}</span><span class="tag">Escena ${i + 1} · ${DUR[i]} s</span></div>
          <div class="fname">${it.canvas ? it.fileName.replace(/[<>&"]/g, '') : 'Sin foto'}</div>
          <div class="row">
            <button type="button" class="btn" data-act="pick">${it.canvas ? 'Reemplazar' : 'Subir foto'}</button>
            <button type="button" class="btn mv" data-act="up" aria-label="Subir escena" ${i === 0 ? 'disabled' : ''}>▲</button>
            <button type="button" class="btn mv" data-act="down" aria-label="Bajar escena" ${i === 3 ? 'disabled' : ''}>▼</button>
          </div>
        </div>
      </li>`).join('');
    const n = loaded();
    $('#step1 .lead').textContent = n === 4 ? '¡Listo! Las 4 fotos están cargadas. Puedes reemplazarlas o reordenar las escenas.' : `${n} de 4 fotos cargadas. JPG, PNG o WebP. Usa ▲ ▼ para cambiar el orden de las escenas.`;
  }
  const picker = document.createElement('input');
  picker.type = 'file'; picker.accept = 'image/jpeg,image/png,image/webp'; picker.hidden = true; document.body.appendChild(picker);
  let pickIdx = 0;
  picker.addEventListener('change', async () => { const f = picker.files[0]; picker.value = ''; if (f) await loadFile(pickIdx, f); });
  $('#slots').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const i = +b.closest('.slot').dataset.i, a = b.dataset.act;
    if (a === 'pick') { pickIdx = i; picker.click(); }
    else { const j = a === 'up' ? i - 1 : i + 1; if (j < 0 || j > 3) return; [state.items[i], state.items[j]] = [state.items[j], state.items[i]]; resetResult(); renderSlots(); refresh(); }
  });

  // ---------- paso 2 ----------
  $('#sceneTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { state.sel = +b.dataset.i; refresh(); } });
  $('#modeSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.items[state.sel].mode = b.dataset.mode; resetResult(); refresh(); });
  $('#suggestFit').addEventListener('click', () => { state.items[state.sel].mode = 'fit'; resetResult(); refresh(); });
  $('#musicSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.music = b.dataset.music === '1'; resetResult(); refresh(); });
  $('#frame').addEventListener('input', (e) => {
    const it = state.items[state.sel], v = e.target.value / 100;
    if (it.canvas && axisOf(it.canvas) === 'y') it.fy = v; else it.fx = v;
    resetResult(); drawPreview();
  });
  $('#title').addEventListener('input', (e) => { state.title = e.target.value; resetResult(); drawPreview(); });
  $('#cta').addEventListener('input', (e) => { state.cta = e.target.value; resetResult(); drawPreview(); });
  $('#safeToggle').addEventListener('change', (e) => { $('#safe').hidden = !e.target.checked; });
  // arrastrar para encuadrar
  (() => {
    const cv = $('#preview'); let drag = null;
    cv.addEventListener('pointerdown', (e) => { const it = state.items[state.sel]; if (!it.canvas || it.mode !== 'fill' || !axisOf(it.canvas)) return; drag = { x: e.clientX, y: e.clientY, fx: it.fx, fy: it.fy }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return; const it = state.items[state.sel], r = cv.getBoundingClientRect(), f = visibleFraction(it.canvas), ax = axisOf(it.canvas);
      if (ax === 'x') it.fx = Math.min(1, Math.max(0, drag.fx - ((e.clientX - drag.x) / r.width) * f / (1 - f)));
      else it.fy = Math.min(1, Math.max(0, drag.fy - ((e.clientY - drag.y) / r.height) * f / (1 - f)));
      resetResult(); drawPreview(); syncControls();
    });
    const end = () => { drag = null; }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  })();

  // ---------- navegación ----------
  function go(step) {
    state.step = step;
    [1, 2, 3].forEach((n) => { $('#step' + n).hidden = n !== step; });
    document.querySelectorAll('.steps li').forEach((li) => { const n = +li.dataset.s; li.classList.toggle('on', n === step); li.classList.toggle('done', n < step); });
    $('#back').hidden = step === 1;
    const next = $('#next'); next.hidden = step === 3;
    if (step === 1) { next.textContent = 'Continuar →'; next.disabled = false; }
    if (step === 2) refresh();
    window.scrollTo({ top: 0 });
  }
  $('#next').addEventListener('click', () => { if (state.step === 1) go(2); else if (state.step === 2 && loaded() === 4) { go(3); generate(); } });
  $('#back').addEventListener('click', () => { if (state.step === 3 && state.busy) { cancelPoll(); state.busy = false; } go(state.step - 1); });
  document.querySelectorAll('.steps li').forEach((li) => li.addEventListener('click', () => { const n = +li.dataset.s; if (n === 3) return; if (state.busy) return; go(n); }));

  // ---------- paso 3: generación ----------
  let poll = null, runId = 0;
  const cancelPoll = () => { clearInterval(poll); poll = null; runId++; };
  function setProgress(p, phase) {
    const pc = Math.round(p * 100);
    $('#pct').textContent = pc + '%'; $('#prog .ring').style.setProperty('--p', pc);
    $('#barfill').style.width = pc + '%'; $('#prog .bar').setAttribute('aria-valuenow', pc);
    if (phase) $('#phase').textContent = phase;
  }
  function resetResult() {
    if (state.step === 3 && state.busy) return;
    state.done = false; state.job = null;
    const v = $('#video'); v.pause(); v.removeAttribute('src'); v.hidden = true; v.load();
  }
  function showUI(mode) {
    const done = mode === 'done', err = mode === 'error', busy = mode === 'busy';
    $('#prog').hidden = done; $('#video').hidden = !done; $('#errBox').hidden = !err; $('#facts').hidden = !done;
    $('#retry').hidden = !err; $('#again').hidden = !(done || err);
    const dl = $('#download'); dl.setAttribute('aria-disabled', done ? 'false' : 'true');
    if (!done) { dl.removeAttribute('href'); dl.removeAttribute('download'); }
    $('#back').disabled = false;
    state.busy = busy;
  }
  async function api(path, opts) {
    const r = await fetch(path, opts);
    if (!r.ok) { let m = ''; try { m = (await r.json()).error; } catch (_) {} throw new Error(m || `Error ${r.status}`); }
    return r.json();
  }
  async function generate() {
    cancelPoll(); const me = runId; const alive = () => me === runId;
    showUI('busy'); setProgress(0, 'Preparando fotos…');
    try {
      const { id } = await api('/api/jobs', { method: 'POST' });
      const up = [];
      for (const kind of ['title', 'cta']) up.push([`/api/jobs/${id}/overlays/${kind}`, await blobOf(overlayCanvas(kind), 'image/png'), 'Subiendo textos…']);
      for (let i = 0; i < 4; i++) {
        const it = state.items[i]; if (!it.blob) it.blob = await blobOf(it.canvas, 'image/jpeg', 0.92);
        up.push([`/api/jobs/${id}/photos/${i}`, it.blob, `Subiendo foto ${i + 1} de 4…`]);
      }
      for (let k = 0; k < up.length; k++) {
        if (!alive()) return;
        setProgress(0.15 * k / up.length, up[k][2]);
        await api(up[k][0], { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: up[k][1] });
      }
      if (!alive()) return;
      setProgress(0.15, 'Generando video…');
      await api(`/api/jobs/${id}/render`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        music: state.music, name: titleText(), photos: state.items.map((it) => ({ mode: it.mode, fx: it.fx, fy: it.fy })) }) });
      state.job = id;
      await new Promise((ok, no) => {
        poll = setInterval(async () => {
          try {
            const s = await api(`/api/jobs/${id}`); if (!alive()) return;
            if (s.status === 'error') { clearInterval(poll); no(new Error(s.error)); }
            else if (s.status === 'done') { clearInterval(poll); ok(); }
            else setProgress(0.15 + 0.85 * s.progress, s.status === 'queued' ? 'En cola…' : s.progress > 0.9 ? 'Finalizando…' : 'Animando y codificando…');
          } catch (e) { clearInterval(poll); no(new Error('Se perdió la conexión con el servidor.')); }
        }, 600);
      });
      if (!alive()) return;
      setProgress(1, '¡Listo!'); await finish(id);
    } catch (e) {
      if (!alive()) return;
      cancelPoll(); showUI('error');
      $('#errMsg').textContent = (e && e.message ? e.message : 'Ocurrió un error inesperado.') + ' Tus fotos y ajustes se conservaron; pulsa «Reintentar».';
    }
  }
  async function finish(id) {
    const v = $('#video'), url = `/api/jobs/${id}/video`;
    showUI('done'); state.done = true;
    const dl = $('#download'); dl.href = url + '?download=1'; dl.setAttribute('download', 'tour-en-15.mp4');
    v.onloadedmetadata = () => { $('#fDur').textContent = v.duration.toFixed(1) + ' s'; $('#fRes').textContent = `${v.videoWidth}×${v.videoHeight}`; v.dataset.ready = '1'; };
    v.src = url; v.hidden = false; v.load();
    try { const h = await fetch(url, { method: 'HEAD' }); $('#fSize').textContent = (h.headers.get('content-length') / 1048576).toFixed(1) + ' MB'; } catch (_) {}
  }
  $('#retry').addEventListener('click', generate);
  $('#again').addEventListener('click', () => { resetResult(); showUI('idle'); go(2); });
  $('#download').addEventListener('click', (e) => { if ($('#download').getAttribute('aria-disabled') === 'true') e.preventDefault(); });

  // ---------- init ----------
  $('#title').placeholder = DEFAULT_TITLE; $('#cta').placeholder = DEFAULT_CTA;
  window.__tour = { state };      // para pruebas
  renderSlots(); renderTabs(); showUI('idle'); go(1);
})();
