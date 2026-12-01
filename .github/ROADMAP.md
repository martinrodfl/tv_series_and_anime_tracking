# Roadmap — Anime Tracker

Plan por etapas. Se implementa una a la vez y cada etapa debe quedar ejecutable. Las reglas permanentes del proyecto están en `.github/copilot-instructions.md`.

**Etapa actual:** 8 (completa; falta publicarla y revisarla en el dispositivo)

## Objetivo del MVP

Una app personal, sencilla y fácil de mantener, que permita:

1. Buscar anime en AniList y ver su información básica.
2. Agregar y quitar anime de una biblioteca personal.
3. Abrir el detalle de un anime.
4. Marcar y desmarcar episodios como vistos (con seguimiento numerado si solo se conoce el total).
5. Calcular y mostrar el progreso.
6. Cambiar el estado personal del anime.
7. Guardar todo localmente, sin backend.

No invertir tiempo en animaciones ni diseño sofisticado hasta que lo funcional esté probado.

## Pantallas

| Ruta         | Contenido                                                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`          | Resumen simple: cantidad de anime en biblioteca, los que se están viendo y los últimos agregados o modificados. Sin estadísticas avanzadas.                                  |
| `/library`   | Lista o grilla con portada (si existe), título, estado personal, progreso (si se conoce) y acceso al detalle. Filtro por estado y búsqueda local.                            |
| `/search`    | Campo de búsqueda, resultados paginados, indicador de carga, mensajes de error y de resultados vacíos, acción de agregar e indicador de "ya agregado".                       |
| `/anime/:id` | Títulos, portada, descripción, géneros, formato y estado de emisión, total de episodios, estado personal, favorito, progreso, lista de episodios y controles para marcarlos. |

## Etapa 1 — Base del proyecto

- [x] Crear proyecto React + TypeScript + Vite.
- [x] Configurar MUI 7 con tema oscuro (preparado para tema claro).
- [x] Configurar React Router con las cuatro rutas.
- [x] Crear layout responsive con navegación.
- [x] Crear páginas vacías pero funcionales.
- [x] Configurar ESLint y Vitest.

**Hecho cuando:** arranca sin errores, `tsc`, lint y build pasan, y se navega entre rutas en escritorio y móvil. No avanzar a persistencia ni a AniList hasta que esta estructura esté revisada.

## Etapa 2 — Persistencia local

- [x] Instalar y configurar Dexie y `dexie-react-hooks`.
- [x] Crear el esquema inicial (`library` y `watchedEpisodes`).
- [x] Implementar `anime.repository.ts`: agregar, consultar, actualizar y eliminar.
- [x] Pruebas del repositorio con `fake-indexeddb`.

**Hecho cuando:** las operaciones del repositorio funcionan y están probadas, incluida la idempotencia de marcar episodios.

## Etapa 3 — AniList

- [x] Crear `anilist.service.ts` con búsqueda paginada.
- [x] Transformar las respuestas a tipos internos.
- [x] Manejar errores de red, `errors` de GraphQL y límites de peticiones.
- [x] Mostrar resultados en `/search` y permitir agregarlos a la biblioteca.

**Hecho cuando:** se busca, se agrega y el anime aparece en la biblioteca persistida.

## Etapa 4 — Seguimiento

- [x] Implementar la pantalla de detalle.
- [x] Calcular episodios disponibles (`episodes` o `nextAiringEpisode`).
- [x] Mostrar lista de episodios o seguimiento numerado según los datos disponibles.
- [x] Marcar y desmarcar episodios.
- [x] Calcular el progreso localmente, con pruebas de `utils/progress.ts`.

**Hecho cuando:** el progreso se actualiza al instante, sin llamadas a la API, y es correcto en los casos límite (sin total, en emisión, 0 disponibles).

## Etapa 5 — Funcionalidades complementarias

- [x] Favoritos y puntuación personal.
- [x] Quitar un anime de la biblioteca (desde el detalle y la biblioteca). Siempre pide confirmación; si tiene progreso registrado, el aviso lo indica y se borran también sus episodios vistos (el repositorio ya lo hace en una transacción).
- [x] Marcar varios episodios a la vez (p. ej. «marcar hasta el episodio N») en series largas. Operación idempotente y en una transacción; no cuenta episodios futuros.
- [x] Sugerir pasar a `completed` cuando el total es conocido, el anime no está en emisión y todos los episodios están vistos. Solo se sugiere: nunca se cambia el estado automáticamente.
- [x] Filtros y ordenamiento en la biblioteca.
- [x] Inicio con resumen.
- [x] Exportación e importación JSON con validación y confirmación.

## Etapa 6 — PWA

- [x] Incorporar `vite-plugin-pwa`, manifest e iconos.
- [x] Cachear los recursos de la aplicación.
- [x] Definir una estrategia prudente para imágenes y recursos externos: solo portadas de `*.anilist.co` (https, con CORS), máximo 150 y 30 días, solo respuestas 200; la API GraphQL nunca se cachea.
- [x] Verificar funcionamiento offline.
- [x] Probar la instalación en escritorio y celular. (Instalada desde GitHub Pages; Chrome no reporta errores de manifest ni de instalabilidad.)

## Etapa 7 — Agrupar temporadas

Idea: ver como una sola serie los anime que AniList publica separados por temporada (p. ej. «Frieren» y «Frieren Season 2»), conservando el seguimiento de cada temporada por separado.

Decisiones tomadas: detección automática **con confirmación**; en la biblioteca, una fila por serie y su contenido se ve al abrirla. Inicialmente solo se agrupaban temporadas (TV, ONA, TV corto); se amplió para que **también entren películas, OVAs y especiales**, todo en **orden cronológico** por fecha de estreno (una película posterior a la temporada 1 aparece entre la 1 y la 2). Se enlazan por las relaciones `PREQUEL`, `SEQUEL`, `SIDE_STORY` y `PARENT`; quedan fuera `SPIN_OFF`, `SUMMARY`, `ALTERNATIVE`, `CHARACTER` y `OTHER`, y los anime de formato música.

- [x] Guardar la pertenencia a una serie en la biblioteca (`seriesId` y `seriesOrder`, ambos `null` si el anime va suelto): migración de Dexie y versión 2 del respaldo JSON (se siguen aceptando los respaldos de la versión 1).
- [x] Servicio de AniList: consultar las relaciones de muchos anime en pocas peticiones (`id_in`, hasta 50 por petición) y quedarse con las de tipo precuela/secuela/historia paralela/historia principal (sin música) y con la fecha de estreno de cada anime.
- [x] Lógica pura: proponer grupos (componentes conexos por relaciones), ordenar el contenido por fecha de estreno y agrupar la lista de la biblioteca respetando filtros y orden.
- [x] Botón «Detectar temporadas» en la biblioteca: muestra las series propuestas y solo agrupa las que el usuario confirme.
- [x] Biblioteca: fila de serie con su contenido («2 temporadas, 1 película») y progreso total, que se abre para ver cada parte en orden cronológico (con su estado, progreso, favorito y quitar).
- [x] Separar: sacar una temporada de la serie o deshacer la serie completa, sin borrar nada.
- [x] Pruebas de la lógica, el servicio, el repositorio, la migración y las pantallas.

Límites conocidos: solo se agrupa lo que esté en la biblioteca y sea vecino directo en AniList (si falta una pieza intermedia que no se tenga, no se enlazan); lo que el usuario rechace o separe puede volver a proponerse en la siguiente detección; una cadena larga puede mezclar series (p. ej. Naruto → Naruto Shippuden → Boruto), por eso cada grupo se confirma y cada temporada se puede sacar.

## Etapa 8 — Novedades en Inicio

Idea: no tener que acordarse de revisar si salió la siguiente temporada de algo que se está siguiendo. Inicio muestra una sección «Novedades» (solo cuando hay algo) y el menú «Inicio» lleva un punto si hay avisos sin ver.

Decisiones tomadas: avisar de (1) secuelas de TV, TV corto u ONA de los anime que se están viendo o ya se completaron, (2) anime de la biblioteca que aún no se estrenaron (o que acaban de estrenarse) y (3) episodios nuevos de lo que se está viendo. Hay indicador en el menú.

- [x] Servicio de AniList: una consulta por lotes (hasta 50 anime) con estado, fecha de estreno, próximo episodio y secuelas (con sus metadatos mínimos) de cada anime.
- [x] Lógica pura: construir los avisos («Ya salió», «Próximamente», «Episodios nuevos») y describir la fecha según lo que AniList informe: «en 60 días · 16 ene 2027», «octubre de 2027», «2027» o «fecha por confirmar»; nunca inventar días.
- [x] Guardar en el dispositivo lo consultado (para verlo sin conexión y no consultar más de una vez al día), los avisos descartados y los ya vistos. No forma parte de la biblioteca ni del respaldo JSON.
- [x] Sección «Novedades» en Inicio con «Agregar a la biblioteca», «Descartar» y «Actualizar»; el progreso de episodios nuevos se recalcula al marcar episodios, sin volver a consultar.
- [x] Punto en el menú «Inicio» mientras haya avisos nuevos sin ver.
- [x] Pruebas de la lógica, el servicio, el almacenamiento y las pantallas.

Límites conocidos: solo se consulta al abrir la app (no hay notificaciones con la app cerrada porque no hay backend); AniList actualiza las fechas con retraso y pueden cambiar; una secuela que no está anunciada no aparece; la cuenta atrás en días solo existe si AniList informa el día.

## Criterios de aceptación del MVP

1. La aplicación arranca localmente sin errores.
2. Se puede buscar anime y agregarlo a la biblioteca.
3. La biblioteca persiste al cerrar y volver a abrir el navegador.
4. Se puede abrir el detalle, marcar y desmarcar episodios y cambiar el estado personal.
5. El progreso se calcula correctamente.
6. Todo funciona en escritorio y celular.
7. La biblioteca y el progreso se consultan sin conexión una vez guardados.

## Decisiones pendientes

- ~~Dónde se desplegará la app~~ Decidido: GitHub Pages en `/tv_series_and_anime_tracking/` (`base` en el build, `basename` en el router y `404.html` como fallback). Para otro hosting: `BASE_PATH=/ pnpm build`. Falta el flujo de publicación (p. ej. GitHub Actions).
- ~~Qué hacer con las portadas sin conexión~~ Decidido: se cachean con límite (ver Etapa 6).
- Fuente fiable de episodios detallados, si algún día se quiere ir más allá del seguimiento numerado.
