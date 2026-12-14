# Quiz Challenge

Quiz Challenge es la partida clasificatoria del evento: 20 preguntas, tres respuestas y un cronómetro continuo. La fase 3 añade el panel de administración. La fase 4 añade el ranking en directo con Socket.IO. El diseño, los tres idiomas y la partida del jugador se mantienen. El registro, las preguntas, las respuestas y el tiempo oficial viven en PostgreSQL.

No hay gran final sincronizada ni despliegue en AWS. Eso queda para fases posteriores.

## Arquitectura

```text
Navegador (React, Vite, puerto 5173)
        |  /api y /socket.io vía el proxy de Vite
        v
Fastify (TypeScript, puerto 3001) + Socket.IO en el mismo proceso
        |
        v
PostgreSQL 16 (Docker, puerto 5432)
```

- `src/` es la interfaz. Las pantallas de juego llaman a `/api/v1`. No reciben la respuesta correcta hasta que la pregunta está contestada.
- `server/src/app` arranca Fastify. Las rutas de jugadores están en `buildApp.ts`. Las de administración, bajo `/api/v1/admin`, están en `adminRoutes.ts` y en `server/src/modules/admin`.
- `server/prisma` contiene el esquema, las migraciones y el seed.
- `shared/contracts.ts` describe las respuestas que comparten cliente y servidor.
- `src/features/admin` es el panel conectado a la API. No usa `localStorage` como almacén.

La cookie `qc_session` solo identifica al jugador. La cookie `qc_admin` solo identifica al administrador. Una no sirve para la otra. La partida está en la base de datos. El código de recuperación se muestra una vez, no se guarda en texto plano y no viaja en la URL. Las contraseñas de administrador se guardan con Argon2id y tampoco se escriben en los logs.

## Requisitos

- Node.js 22 o superior
- npm 10 o superior
- Docker Desktop, con el motor en marcha

## Configuración local

En la raíz del proyecto:

```bash
npm install
copy .env.example server\.env
```

En macOS o Linux, el equivalente de `copy` es `cp .env.example server/.env`.

`server/.env` no se versiona. Los valores de ejemplo sirven solo para el PostgreSQL de Docker en este ordenador. Cámbialos si reutilizas el archivo en otro sitio. No pongas secretos reales en el repositorio.

### Variables de entorno

| Variable | Uso |
| --- | --- |
| `NODE_ENV` | `development` en local |
| `PORT` | Puerto del backend. Por defecto `3001` |
| `DATABASE_URL` | Conexión PostgreSQL |
| `CLIENT_ORIGIN` | Origen permitido por CORS. En local, `http://localhost:5173` |
| `COOKIE_SECRET` | Firma interna de la cookie. Mínimo 16 caracteres |
| `RECOVERY_CODE_PEPPER` | Secreto para el HMAC del código de recuperación |
| `TRUSTED_PROXIES` | Vacío en local. Lista de IP o CIDR del proxy, separadas por comas. No admite `true`, `*` ni `0.0.0.0/0` |
| `ARGON2_MEMORY_KIB` | Memoria de Argon2id. Por defecto `19456`. En pruebas, `8192` |
| `ARGON2_TIME` | Iteraciones de Argon2id. Por defecto `2` |
| `ARGON2_PARALLELISM` | Paralelismo de Argon2id. Por defecto `1` |
| `ADMIN_SESSION_IDLE_MINUTES` | Caducidad por inactividad de la sesión admin. Por defecto `30` |
| `ADMIN_SESSION_ABSOLUTE_HOURS` | Caducidad absoluta de la sesión admin. Por defecto `12` |

## Arranque

1. PostgreSQL:

```bash
docker compose up -d
```

2. Tablas y datos iniciales, desde la raíz:

```bash
npm run db:migrate
npm run db:seed
```

`db:migrate` aplica `server/prisma/migrations`. `db:seed` crea el evento **Quiz Challenge Demo** solo si no existe, los departamentos que falten y las preguntas de demostración que falten. No reescribe preguntas, nombres de departamento ni la configuración que ya se hayan editado desde el panel. Las partidas ya empezadas conservan la copia que se guardó al pulsar **Empezar**.

Al aplicar la migración `20261029183000_session_question_snapshot`, las partidas que ya estaban en curso o terminadas reciben una copia del banco tal como está en ese momento. No se borra ninguna partida. Desde entonces, editar una pregunta no cambia esas partidas ni sus resultados.

3. Backend y frontend, en dos terminales:

```bash
npm run dev:server
npm run dev
```

4. Abre [http://localhost:5173](http://localhost:5173).

El seed deja la clasificatoria activa. Para volver a dejarla así desde la raíz, sin un endpoint público:

```bash
npm run event:status --prefix server -- QUALIFYING_ACTIVE
```

Estados posibles: `DRAFT`, `REGISTRATION_OPEN`, `QUALIFYING_ACTIVE`, `QUALIFYING_CLOSED`, `FINAL_ACTIVE`, `COMPLETED`.

## Panel de administración

El acceso es [http://localhost:5173/admin/login](http://localhost:5173/admin/login), con usuario y contraseña. No hay una cuenta predeterminada y la web no puede crear la primera.

La primera cuenta `SUPER_ADMIN` se crea en local con una ventana de Windows (o una terminal interactiva en otros sistemas). La contraseña no se guarda en el historial ni en el repositorio:

```bash
npm run admin:init --prefix server
```

Si ya existe un superadministrador, el comando se niega y no abre el alta. Para otra cuenta, el superadministrador la crea en **Administradores**. El sistema muestra una sola vez un token de activación. La persona lo pega en `/admin/activate` y elige su contraseña. No hay correo en esta fase.

Hay dos roles. `SUPER_ADMIN` gestiona cuentas, preguntas, departamentos, correcciones de apodo, el evento y la auditoría. `ADMIN` gestiona preguntas y departamentos y consulta participantes, resultados y la configuración. No crea administradores ni cambia roles. No se puede desactivar el último superadministrador activo.

La sesión admin es una cookie `qc_admin` HttpOnly, con caducidad por inactividad y caducidad absoluta. En producción la cookie va con `Secure`. Las operaciones que modifican datos exigen la cabecera `X-Quiz-Client: web`, igual que el juego. Cerrar sesión revoca el token en el servidor. Cambiar la contraseña o desactivar la cuenta invalida las sesiones de esa cuenta.

El segundo factor no está implementado. La columna `mfaEnabled` deja el sitio preparado: una cuenta marcada así no puede entrar solo con la contraseña. Antes de exponer el panel en internet conviene añadir MFA de verdad.

Desde el panel se puede:

- ver el resumen del evento con cifras de PostgreSQL;
- crear, editar, publicar, archivar y duplicar preguntas en español, catalán e inglés;
- crear y archivar categorías;
- crear y desactivar departamentos del evento (el código puede repetirse en otro evento, no en el mismo);
- consultar participantes y, como superadministrador, corregir apodo y departamento;
- cambiar nombre, descripción y número de finalistas, y abrir o cerrar la clasificatoria;
- elegir y ordenar hasta 10 preguntas de la final, sin iniciar todavía ese juego;
- consultar el historial de acciones.

El código de recuperación de un jugador no se muestra y no se puede reconstruir. Esta fase no reinicia una participación.

La pantalla pública `/ranking` y el panel `/admin/ranking` leen el mismo cálculo. El detalle está en la sección Ranking en directo.

## Ranking en directo

Socket.IO va en el mismo proceso que Fastify. No hay un segundo servidor ni Redis. El arranque es `npm run dev:server`: al escuchar el puerto, el módulo de tiempo real se engancha a ese HTTP. El navegador abre `/socket.io` por el proxy de Vite. En producción el origen permitido es exactamente `CLIENT_ORIGIN`. En desarrollo también se aceptan `localhost` y `127.0.0.1`, para que un cambio de puerto de Vite no deje la pantalla sin conexión.

La pantalla de proyección es [http://localhost:5173/ranking](http://localhost:5173/ranking). El botón **Pantalla completa** usa la Fullscreen API. Si el navegador la bloquea, la propia pantalla lo indica. El indicador dice **En directo** solo con el socket conectado. Si se corta, pasa a **Reconectando** o **Sin conexión** y conserva la última tabla, marcada como posiblemente desactualizada. Al volver, pide otro snapshot completo a PostgreSQL y sigue desde ahí. Recargar el navegador hace el mismo camino: primero HTTP y después la suscripción.

La clasificación oficial incluye solo partidas terminadas. Orden: más aciertos, menor tiempo oficial (`finishedAt - startedAt`), finalización más temprana e identificador interno. El progreso en directo va aparte, ordenado por aciertos acumulados, preguntas respondidas e inicio. Quien no ha pulsado Empezar cuenta como registrado y no ocupa puesto. El porcentaje de progreso es respuestas guardadas dividido entre registrados por el número de preguntas del evento.

El navegador no envía puntuaciones. Cada respuesta, inicio, registro, corrección de apodo o departamento y cada apertura o cierre de la clasificatoria, después de confirmarse en PostgreSQL, marca el evento como pendiente. Como mucho se reconstruye y se emite un snapshot cada 200 ms, aunque entren muchas respuestas seguidas. Si Socket.IO falla, la partida sigue guardándose. `GET /api/v1/ranking` y `GET /api/v1/ranking/stats` sirven el mismo cálculo para la carga inicial, la reconexión y las pruebas. Cada snapshot lleva `version` e `instanceId`. Una versión vieja de la misma instancia se ignora. Un `instanceId` nuevo, tras reiniciar Node, sustituye al tablero.

La sala es `event:<id>:ranking` y solo admite el evento activo. El canal público no lleva códigos, tokens, hashes ni la respuesta correcta. La cookie de administración no identifica a quien mira `/ranking`.

Cuando exista la gran final, el mismo servicio podrá publicar otro snapshot de esa fase sin convertir el array en memoria en la fuente de verdad. Esta fase no calcula ni muestra esa final.

Para ensayar participantes en la base de pruebas, nunca en `quiz_challenge`:

```bash
$env:DATABASE_URL = 'postgresql://quiz:quiz@localhost:5432/quiz_challenge_test'
npm run ranking:sim --prefix server
```

Con el servidor de pruebas en marcha se puede añadir `RANKING_BASE_URL=http://127.0.0.1:3001` para abrir también un cliente Socket.IO. No demuestra 300 jugadores. Esa prueba de carga queda para más adelante.

Para verlo con dos navegadores: abre `/ranking` en uno y, en el otro, regístrate y responde. El apodo aparece en **Progreso en directo** sin recargar. El podio sigue vacío hasta que alguien termina las 20. Para la reconexión, corta la red o cierra el backend y vuelve a abrirlo: el indicador deja de decir En directo y, al recuperar la conexión, la tabla se sustituye por el snapshot nuevo.

## Instalación en Ubuntu (Lightsail)

La máquina es Ubuntu 24.04, con la aplicación y PostgreSQL 16 en el mismo servidor. Node escucha solo en `127.0.0.1:3001`. Nginx sirve la página y reenvía `/api` y `/socket.io`.

En la instancia, con el dominio ya apuntando a su IP:

```bash
sudo bash deploy/setup-ubuntu.sh quiz.tudominio.es
```

El script instala Node.js 22, PostgreSQL 16 y Nginx, genera secretos nuevos, aplica las migraciones, carga las preguntas y deja la clasificatoria cerrada. El administrador se crea después, una sola vez, con `npm run admin:init` dentro de `server`. En el panel de Lightsail hay que abrir los puertos 80 y 443. `TRUSTED_PROXIES` queda en `127.0.0.1,::1`.

## Probar el registro

1. Elige idioma y pulsa **Continuar**.
2. Escribe un apodo de 3 a 20 caracteres y elige un departamento.
3. Pulsa **Registrarme**.
4. Copia el código `QZ-XXXX-XXXX-XXXX`. Solo se muestra en ese momento.
5. Pulsa **Empezar**. El cronómetro oficial empieza en ese instante, no al registrarse.

El apodo es único dentro del evento, sin distinguir mayúsculas y minúsculas. El mismo código no puede abrir una segunda partida.

## Recuperar una partida

En el mismo navegador, la cookie recupera nickname, departamento, idioma, preguntas, respuestas y tiempo. No hace falta volver a registrarse.

En otro navegador o después de borrar los datos del sitio:

1. En la bienvenida, pulsa **Ya estaba jugando — Recuperar partida**.
2. Introduce solo el código.
3. Si la partida no había empezado, verás la pantalla para pulsar **Empezar**. Si está en curso, continúas en la pregunta pendiente. Si está terminada, verás los resultados.

Un código incorrecto recibe un error genérico. Hay dos límites, ambos de 15 minutos, y los dos responden con el mismo mensaje:

- 8 fallos desde la misma IP.
- 12 fallos del mismo código, aunque cada intento llegue desde una IP distinta.

Un acierto no consume esos contadores. El código no se escribe en los logs: el registro omite el cuerpo, la cookie y `Set-Cookie`, y si algún mensaje incluyera el campo `code` quedaría como `[redacted]`.

En local la app no lee `X-Forwarded-For`. Detrás de Nginx (`deploy/nginx/quiz-challenge.conf`), Node solo confía en `127.0.0.1,::1` y Nginx envía `X-Forwarded-For` con `$remote_addr`, no con la cabecera que traiga el cliente. Así cada jugador conserva su IP.

Quien conozca el código puede entrar en esa partida. Es una credencial privada: no lo publiques ni lo pegues en un chat compartido. El sistema tampoco impide que una persona se registre varias veces con apodos distintos.

## Pruebas y compilación

Desde la raíz:

```bash
npm test
npm run test:server
npm run test:e2e
npm run build
npm run build:server
```

`npm test` ejecuta las pruebas de la lógica de juego de la fase 1. `npm run test:server` ejecuta la integración contra la base `quiz_challenge_test`, nunca contra la base de uso diario. `npm run test:e2e` abre Chromium y Firefox con Playwright contra `quiz_challenge_e2e` y un Vite en el puerto 5174. Hace falta que Docker esté en marcha. La primera vez:

```bash
npx playwright install chromium firefox
```

`build` comprueba TypeScript y genera `dist`. `build:server` comprueba el TypeScript del backend.

## Gran final

La final es una competición distinta. Los aciertos de la clasificatoria solo sirven para elegir finalistas. La puntuación de la final empieza en cero.

El superadministrador confirma en `/admin/final` la propuesta automática: partidas terminadas, más aciertos, menor tiempo oficial, finalización más temprana e identificador interno. Quien no ha terminado no entra. Si hay menos personas que plazas, se confirma solo a esas. La lista queda congelada. No hay un reinicio en esta fase.

Preparar la final copia las 10 preguntas de `FinalSelection`, con los tres idiomas y el orden, a tablas propias. Si después cambia el banco, la final no cambia. El tiempo por pregunta se elige entonces, entre 10 y 60 segundos, y tampoco se puede cambiar. Las pruebas automáticas pueden usar un segundo para no alargar la suite. La pantalla de dirección solo ofrece el rango real.

`/admin/final/control` es solo para `SUPER_ADMIN`. Iniciar pone una cuenta atrás de 4 segundos (3, 2, 1, GO) con la hora del servidor. Al terminar se abre la primera pregunta con `openedAt` y `closesAt` guardados. El navegador solo calcula lo que queda. Una respuesta vale si el servidor la recibe en `closesAt` o antes. Si llega después, se rechaza. Quien no responde suma el tiempo completo de la pregunta y cero aciertos. Una respuesta correcta o incorrecta suma el tiempo hasta su recepción, como máximo la duración de la pregunta. No se puede responder dos veces, ni desde otro dispositivo, ni a una pregunta que no es la actual.

La pregunta se cierra sola al llegar su hora, aunque nadie tenga abierta la pantalla de dirección. Un proceso revisa cada 250 ms y cada lectura también reconcilia. Si Node se reinicia, no se reabre una pregunta: se usa el `closesAt` que ya estaba guardado y, si venció, se cierra.

El orden de la final es más aciertos y, a igualdad, menor tiempo acumulado. Si también empatan el tiempo, la tabla queda estable por identificador interno, pero el resultado anunciado es **empate**. No se proclama un ganador por orden de registro. La pregunta de desempate queda para otra fase.

Socket.IO publica en la sala `event:<id>:final` los eventos `final:state`, `final:question`, `final:question-closed`, `final:ranking` y `final:completed`. El canal no lleva la respuesta correcta mientras la pregunta está abierta. La presencia de un finalista usa su cookie de jugador solo para saber si está conectado. No autoriza a dirigir la final. Quien no es finalista no recibe las preguntas aunque escriba `/final`.

La proyección del ranking de la final está en `/ranking-final`. La pregunta se presenta fuera de la aplicación. El móvil de cada finalista sigue en `/final`.

## Limitaciones conocidas

- El ranking en directo y la final usan una sola instancia de Node. No se ha medido con 100–300 jugadores a la vez.
- No hay pregunta de desempate. Un empate exacto en aciertos y tiempo se anuncia como empate.
- La final confirmada no se puede deshacer ni reiniciar desde la aplicación.
- El panel de administración está autenticado y escribe en PostgreSQL. MFA está previsto y no implementado.
- El código de recuperación autentica la partida. No identifica a la persona.
- No hay correo, Microsoft 365 ni bloqueo de varios apodos por la misma persona.
- El script de Ubuntu está en el repositorio. Hay que ejecutarlo en la máquina; desde aquí no se instala el servidor.
- No hay prueba de carga para 100–300 jugadores a la vez.
- El arranque de producción usa `tsx`. El script de Ubuntu instala también las dependencias de desarrollo para poder arrancar y migrar.
