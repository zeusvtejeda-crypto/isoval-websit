# Tour en 15

Convierte 4 fotos (Sala, Dormitorio, Cocina, Baño) en un Reel vertical MP4 (H.264 + AAC, 1080×1920, 30 fps, **15 s**).

## Ejecutar
Requiere Node ≥ 18 y `ffmpeg`/`ffprobe` (con libx264). Sin dependencias npm.

    npm start            # http://localhost:3000   (PORT para cambiarlo)
    docker build -t tour-en-15 . && docker run -p 3000:3000 tour-en-15

No funciona en hosting estático (GitHub Pages): necesita el servidor Node.

## Cómo funciona
- Cliente: normaliza fotos (EXIF, PNG/WebP → JPEG), encuadre (llenar / completa con fondo desenfocado), vista previa y textos horneados a PNG dentro de la zona segura de Reels (x 140–940, y 270–1540).
- Servidor (`server.js`): lienzos 2160×3840 → `zoompan` (acercamientos/paneos suaves) → `xfade` de 0,4 s → overlays con fundido → música o silencio. Escenas 4/4/3/4 s = 15 s exactos.
- Música: pista original sintetizada (`tools/make-music.js` → `assets/music.m4a`), sin licencias.

## Prueba E2E
    npm start &   # en otro puerto: PORT=3111
    NODE_PATH=$(npm root -g) BASE=http://localhost:3111 node test/e2e.js
Comprueba botones deshabilitados, error simulado + reintento, y que el MP4 descargado sea H.264 1080×1920 de 15 s.
