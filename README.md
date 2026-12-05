# Oposiciones TAI · Resúmenes

Web estática con los resúmenes del temario (43 temas), buscador, PDFs y prácticas interactivas.

- Editar ejercicios SQL oficiales: `data/sql.json` (esquema + ejercicios).
- Regenerar contenido: ver `buildsite.py` del flujo de trabajo.
- Publicar: Settings → Pages → Deploy from branch → `main` / root.

## Novedades
- **Login** (`login.html`, `auth.js`): cuentas y sesión en el navegador (PBKDF2). GitHub Pages es estático: no hay sesiones por IP ni servidor.
- **Examínate** (`examinate.html`, `examen.js`, `data/preguntas.json`): test aleatorio con las 2.150 preguntas de Anki, filtros por tema/EXAMEN/IMPORTANTE, temporizador y nota = aciertos − errores/3.
- **Laboratorio SQL** (`laboratorio.html`, `lab.js`): BD aleatorias, subida de .sqlite/.sql/.csv (solo en memoria), consola y test generado analizando la BD.

## Dificultad de las preguntas
Cada pregunta de `data/preguntas.json` lleva `df` (1 fácil, 2 media, 3 difícil), estimada por `tools/difficulty.py` a partir del texto (longitud, parecido entre opciones, datos exactos, negaciones, código). Hay que volver a ejecutarlo al añadir preguntas. `diff.js` reparte y entrelaza los niveles (modo Realista: 30/45/25 %).

## Visor de PDF propio
`visor.html` (+ `visor.js`, `visor.css`, `vendor/pdfjs/`) sustituye al visor del navegador: zoom y pellizco, índice, miniaturas, búsqueda con resaltado, temas claro/oscuro/sepia, recuerda la última página, y permite subrayar con colores, añadir notas y marcadores (se guardan como `notes_pdf_*` y se sincronizan). Todos los enlaces `pdf/...` apuntan a `visor.html?f=pdf/...`. El botón «Continuar donde lo dejaste» del inicio usa la clave `ex_last` (la guarda `auth.js` en cada página).

## Lectura en voz alta (Gemini TTS)
El botón 🔊 del visor usa el endpoint `/api/tts` del Worker, que llama a Gemini con el secreto `GEMINI_API_KEY` (Cloudflare → Workers → webopos-api → Settings → Variables and Secrets). La capa gratuita es muy pequeña (3 peticiones/min y 10/día en Gemini 3.1 Flash TTS), así que la voz IA es opcional en la barra (por defecto, voz del navegador), lee en trozos de ~3000 caracteres y el Worker limita a 2 peticiones/min, `TTS_USER_HOUR` (8/h por usuario) y `TTS_DAY` (20/día en total). Variable opcional: `TTS_MODEL`. El audio se guarda en el dispositivo (Cache Storage); sin clave o sin cuota, el visor usa la voz del navegador.

## Seguridad de la cuenta
- **Recuperar contraseña**: con un código de recuperación (10 códigos de un solo uso, se generan al registrarse o en *Cuenta*).
- **Verificación en dos pasos** (*Cuenta*): app TOTP del móvil y/o llaves de acceso WebAuthn (Windows Hello, huella/PIN del móvil, llave USB).
- Sin bloqueo de 10 min por contraseña errónea (solo un tope alto anti-abuso por IP). El ticket de 2FA se invalida tras 5 códigos erróneos.
- Tablas D1: `mfa_totp`, `mfa_keys`, `recovery_codes`, `mfa_challenges` (ver `worker/schema.sql`).
