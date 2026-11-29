# Biblioteca 3D de ejercicios
Cada ejercicio (`src/data/exercises.ts`) lleva texto técnico completo + `AnimationSpec` (src/domain/animation.ts): cinemática sagital con ángulos absolutos de segmentos (tibia, muslo, tronco, brazo), huesos de longitud fija, manos por IK hacia la trayectoria de la barra, props (barra, mancuerna, banco, barra de dominadas), 3–5 s en bucle, vistas lateral/frontal/oblicua (render Three.js con extremidades izq/der).
**Revisión**: `validateAnimation` verifica rangos articulares, pies apoyados, barra sobre el medio pie, alcance de mano. Todo entra `draft`; un entrenador marca `reviewed` en /exercises/<slug>.
**Agregar uno**: 1) nuevo `SeedIn` en exercises.ts con keyframes; 2) `npx tsx scripts/check-library.ts` hasta 0 fallos; 3) `npm test`; 4) `npm run db:seed`.
**Modelos/animaciones 3D externos (glTF/Mixamo/mocap)**: v2 — campo `animation.kind='gltf'` con URL en almacenamiento de objetos; el visor ya aísla el render. Requiere licencia/fuente del asset.
**Límites v1**: solo plano sagital (sin elevaciones laterales/aperturas); 8 ejercicios base; codo proyectado en sentadilla/press de banca se excluye de ROM (flag `skipElbowRom`).

## GIFs de las animaciones (cómo se hacen)
1. `npx tsx scripts/prep-gifs.ts` (lista de ejercicios y duraciones) y servidor local con `npm run build && npm start` (APP_ENV=development; la ruta `/render/<slug>` no existe en producción).
2. `PW_CHROMIUM=/ruta/chromium node scripts/export-gifs.mjs [slug ...]` genera `public/gif/<slug>.gif` (420×320, 36 cuadros, bucle).
3. Commit de los GIF; `scripts/apply-images.ts` (corre en cada despliegue) los asocia al ejercicio y enlaza por nombre (`matchNames`) los ejercicios importados del gimnasio con su técnica y animación 3D, sin pisar textos ya redactados.
**Ejercicio nuevo = keyframes en `src/data/exercises.ts` + `check-library` + GIF.** Fotos de apoyo: free-exercise-db (dominio público) para ejercicios sin animación 3D.
