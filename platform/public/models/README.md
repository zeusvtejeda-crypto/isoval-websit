# Modelo humanoide (opcional)
Si existe `humanoid.glb` en esta carpeta, el visor lo usa en lugar del cuerpo procedural y lo anima con las mismas poses validadas
(retargeting en `src/components/humanRig.ts`). Requisitos: esqueleto Mixamo (`mixamorig:Hips`, `Spine`, `LeftArm`, ...), pose T, con malla y texturas.
Usa SOLO modelos con licencia que permita su uso comercial en una app (p. ej. personajes de Mixamo con cuenta propia). No subas modelos sin licencia.
Después regenera los GIF: `node scripts/export-gifs.mjs` (ver docs/EXERCISE_LIBRARY.md).
