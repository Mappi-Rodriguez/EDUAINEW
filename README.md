# React + TypeScript + Vite

## Navegación, grupos y solicitudes de nota

El menú se organiza por estudios/gestión académica, recursos, comunicación y espacio personal. El engranaje abre el perfil, el idioma y el tema; cerrar sesión está a su lado. **Rincón musical** reproduce emisoras de YouTube verificadas y enlaces de videos o playlists; no inicia audio automáticamente ni descarga música. La disponibilidad depende de YouTube. El laboratorio NoBook de química es el único simulador y ocupa el espacio disponible junto al menú; el enlace original sigue disponible si el proveedor exige cuenta o bloquea la integración.

**Estudio de presentaciones** es el creador propio de EDUAI: usa un servicio de IA autorizado para generar diapositivas de temas generales, permite editar títulos y contenido, elegir entre ocho paletas de colores, guardar por cuenta y descargar PDF o PowerPoint editable. Groq es un proveedor externo, no un servidor privado del colegio. No depende de Plus AI ni de un editor externo. Las rutas anteriores `/plus-ai`, `/canva-ia` y `/gamma` redirigen a `/presentaciones`. No genera contenido ficticio si falta el servicio de IA.

### Activar Estudio de presentaciones

1. Ejecutar `supabase/teacher_presentations.sql` después de `schema.sql`. Es un script nuevo, independiente del de Plus AI: no borra sus solicitudes ni modifica los permisos de Workspace. Las presentaciones son privadas del profesor; alumnos y administradores no pueden generarlas ni editarlas. Se admiten **4 intentos diarios por profesor (UTC), incluidos los fallidos**, y una generación activa por cuenta.
2. Desplegar `supabase functions deploy teacher-presentations`. Configurar secretos exclusivos: `PRESENTATIONS_AI_URL` (endpoint HTTPS compatible con chat completions), `PRESENTATIONS_AI_KEY`, `PRESENTATIONS_AI_MODEL` y `PRESENTATIONS_AI_APPROVED=true`, solo tras autorizar el envío de temas generales al proveedor. Para Groq, el endpoint es `https://api.groq.com/openai/v1/chat/completions`; elegir un modelo disponible en la cuenta con capacidad de salida de al menos 8000 tokens. Configurar `PRESENTATIONS_ORIGIN` con el origen exacto de EDUAI, sin `/EDUAI/`; si no se define, usa `WORKSPACE_ORIGIN`. Supabase suministra sus propios secretos de autenticación y servicio. No usar claves `VITE_` ni compartir claves por chat. Esta autorización **no activa Workspace**: no configurar `WORKSPACE_AI_APPROVED=true` con este permiso limitado. Si habías desplegado la versión que reutilizaba secretos de Workspace, vuelve a desplegar la función actualizada.
3. Entrar como docente, elegir tema del catálogo, idioma y 1–30 diapositivas, y pulsar **Generar presentación**. El formulario no muestra la antigua casilla de autorización ni el párrafo técnico. No se envía un consentimiento afirmativo ficticio: la función exige la aprobación institucional `PRESENTATIONS_AI_APPROVED=true` y la acción explícita del docente. Vuelve a desplegar la función actualizada antes de usar este formulario. Al modelo se envían únicamente el tema general y las opciones: no recibe identificadores escolares, documentos, nombres, sesiones ni los textos que después se editen. No se reutiliza el contexto personal del chat de Kora. Los costes y disponibilidad dependen del proveedor; no se promete IA gratuita.
4. Revisar el contenido, editar cada diapositiva y guardar. La descarga `.pptx` se crea en el navegador, con textos y formas editables, sin enviar el borrador a un proveedor. **Guardar cambios** conserva la edición en Supabase; descargar no guarda cambios. Guarda antes de salir de la sección. Ante conflictos con otra sesión se mantiene la edición abierta y se pide volver a abrir la versión guardada; no se sobrescribe silenciosamente.

La reserva se guarda antes de llamar al modelo y una misma solicitud no se reenvía. Ante errores se muestra el fallo sin crear diapositivas de ejemplo. Las solicitudes pendientes se consultan cada cinco segundos mientras la página está abierta y, después de cinco minutos sin resultado, pasan a fallidas. El editor permite modificar títulos y los puntos de cada diapositiva; no es una copia del editor de Plus AI ni un editor de imágenes. Las pruebas usan datos y respuestas ficticios: la conexión real del colegio requiere el despliegue y una prueba autorizada con un tema general.

### PDF, ilustraciones e imágenes propias

Vuelve a ejecutar `supabase/teacher_presentations.sql` para admitir imágenes y las nuevas paletas guardadas, y despliega la versión actual de `teacher-presentations`. No borra las presentaciones existentes. El script actualiza también la restricción de colores de las instalaciones anteriores. El editor separa la lista de diapositivas, la vista previa y los paneles de contenido/diseño, y permite cambiar el orden sin generar de nuevo. Hay ocho paletas: azul, violeta, verde, turquesa, naranja, rosa, dorado y noche. Se pueden elegir en el selector o en las muestras de color.

Cada diapositiva automática recibe una ilustración distinta, con escenas y variaciones educativas originales para las 30 posiciones de cada tema. Son deterministas por tema, paleta y posición, no versiones aleatorias que cambien entre la vista previa y la descarga: se usan las mismas en el editor, PDF y PowerPoint. Al reordenar se recalcula la ilustración automática para la nueva posición; las imágenes subidas por el docente se conservan con su diapositiva. No se buscan imágenes en servicios externos ni se solicitan imágenes a Groq.

En **Mis presentaciones**, **Eliminar** pide confirmación y borra el contenido guardado de una presentación propia terminada o fallida. Si está abierta, cierra su editor; no descarta el borrador de otra presentación. No permite eliminar una generación en curso ni una versión modificada por otra sesión sin volver a abrirla. Requiere volver a ejecutar `teacher_presentations.sql` y desplegar `teacher-presentations` actualizado. La operación usa una función autenticada, no permisos generales de borrado: conserva un registro sin contenido para contabilizar los cuatro intentos diarios y evitar regenerar la misma solicitud. RLS y la función de lectura ocultan los registros eliminados; tampoco pueden guardarse nuevamente. Los archivos ya descargados no se borran, ni se eliminan imágenes privadas de Storage que podrían estar referenciadas por otras ediciones.

**Descargar PDF** guarda un archivo `.pdf` 16:9 que se abre en un lector normal. El navegador determina la carpeta final (habitualmente Descargas); EDUAI no puede imponerla. Cada página conserva la vista previa como imagen, por lo que su texto no es seleccionable. **Descargar PowerPoint** sigue disponible con texto editable y las imágenes incluidas. Ambas descargas reflejan los cambios abiertos, aunque no estén guardados.

El docente puede subir JPG, PNG o WebP de hasta 5 MB por diapositiva. Se convierten en JPEG de hasta 1400 píxeles, sin conservar metadatos originales, y se guardan bajo su carpeta privada de `eduai-documents`. Se usa la política de Storage de `schema.sql`; no se publican enlaces ni se envían estas imágenes al modelo. Al guardar se verifica propiedad y existencia del archivo. Quitar una imagen de la diapositiva vuelve a la ilustración del tema; no elimina el archivo de Storage, para no romper otras ediciones. Si una imagen no puede cargarse, se muestra un error y no se sustituye silenciosamente al exportar.

### Contadores de mensajes sin leer

Ejecuta `supabase/chat_unread_counts.sql` después de `student_groups_grade_requests.sql`. Alumnos y docentes ven el total de mensajes recibidos sin leer en el menú **Mensajes**, en el encabezado y por conversación, incluidos grupos accesibles. Se excluyen los mensajes propios. Los contadores se calculan en Supabase usando la participación y permisos actuales; no son avisos locales ni se reinician al recargar.

Abrir una conversación y cargar sus mensajes con la pestaña visible y enfocada guarda la lectura solo hasta el último mensaje cargado. No se marcan otros chats ni se avanza a la hora del navegador. Se actualiza con Realtime cuando está disponible y cada diez segundos, además de recuperar el foco. Los errores de consulta/lectura se muestran explícitamente; si falta el SQL no se presenta un cero como resultado confirmado. No cambia la campanita ni los permisos para enviar mensajes.

### Si ya ejecutaste el SQL de Plus AI

La tabla y la función anteriores se conservan, sin borrar solicitudes existentes. El creador actual utiliza `teacher_presentations.sql` y `teacher-presentations`: **el SQL de Plus AI no los sustituye**, y no necesitas contratar Plus AI ni configurar sus secretos para esta nueva sección. Las rutas antiguas abren el creador propio; no llaman al proveedor de Plus AI.

En **Mis clases**, el docente puede **Crear curso** para un grado y salón existente. Ejecuta `supabase/courses_and_global_videos.sql` después de `schema.sql` y `class_contents.sql`. El curso se guarda en Supabase y aparece para los perfiles estudiantiles cuyo grado y sección coinciden, también si se asignan al salón después de crearlo; no modifica sus perfiles ni elimina las matrículas anteriores. Cada curso tiene sus propios contenidos y carpetas, usando las herramientas existentes. La elección de salones docentes sigue sin limitarse por una asignación administrativa de profesor a clase. El botón **Publicar** de **YouTube** ofrece **Todos los alumnos de EDUAI** o un salón concreto; las publicaciones anteriores siguen siendo de su salón y los alumnos no pueden publicar. La misma migración activa la lectura global para cuentas estudiantiles.

Los videos integrados de **Rincón musical** y **YouTube** permanecen en un reproductor flotante al navegar dentro de EDUAI, para alumnos y profesores. Se puede ampliar, reducir o cerrar para detener la reproducción; elegir otro video sustituye el anterior. La reproducción no se conserva al recargar la página o cerrar sesión. El navegador o YouTube pueden exigir pulsar reproducir o impedir la integración; la búsqueda abierta en YouTube externo no se controla desde EDUAI.

El **Cronómetro** docente incluye un cronómetro y una **cuenta regresiva** independiente, configurable en minutos y segundos. Ambos permiten iniciar, pausar y reiniciar, siguen activos al cambiar de modo o sección y se reinician al recargar o cerrar sesión. La cuenta regresiva muestra un aviso al llegar a cero, incluso fuera de su página. Para marcar actividades propias como hechas o pendientes desde **Actividades** o el panel **Hoy**, ejecuta `supabase/teacher_calendar_completions.sql` después de `schema.sql`. Las marcas son privadas del profesor y persisten al recargar; no cambian entregas ni calificaciones de alumnos. Si falta la tabla o falla la conexión, se muestra un error y no se simula el guardado.

Para las listas por salón de **Rincón musical**, ejecuta `supabase/sound_class_playlists.sql` después de crear `profiles`. El docente crea una lista para el grado y sección elegidos y añade videos individuales de YouTube; los estudiantes de ese grado y sección pueden sugerir videos y solo ven publicados los que el docente aprueba. Las listas están asociadas al profesor que las creó y las sugerencias pendientes solo son visibles para ese profesor y su autor. La reproducción continua depende del reproductor oficial de YouTube y de la disponibilidad de cada video; el reproductor permanece visible y puede requerir una pulsación adicional. El enlace recomendado es una opción general, no se añade automáticamente a ningún salón. Como en las demás secciones de clase actuales, no existe una asignación de profesores a salones que limite qué clases puede elegir un docente; la administración debe controlar las cuentas docentes.

Alumnos y profesores abren **Edunix** desde Explorar y aprender. El juego incluye pantalla completa y adapta sus principales controles al idioma de EDUAI; las preguntas y los contenidos creados por usuarios no se traducen automáticamente. En **Rincón musical**, los alumnos también tienen un panel de favoritos con nombre, enlace de video o playlist y categorías Concentración, Suave y Relax. Permite reproducir, editar y eliminar. Para guardar por cuenta y recuperar los favoritos en otros dispositivos, ejecuta `supabase/sound_favorites.sql` en el SQL Editor del proyecto Supabase. Cada cuenta solo puede leer y modificar sus propios favoritos; no hay respaldo local ni favoritos de ejemplo. Si falta la configuración o la tabla, el panel muestra el error y permite reintentar sin presentar el guardado como exitoso.

La **Ruleta de estudiantes** permite al docente elegir una clase y seleccionar al azar un alumno entre los perfiles visibles de ese grado y sección. La lista refleja las asignaciones actuales y los permisos de Supabase; no filtra automáticamente por asistencia. El orden de salida se muestra por clase mientras la ruleta está abierta; se borra al salir de la página o recargar. Los estudiantes pueden salir más de una vez.

Para el multijugador integrado, ejecuta `supabase/kahoot_eduai.sql` en el mismo proyecto Supabase de EDUAI, después de configurar `profiles`. Para guardar los cuestionarios por cuenta, ejecuta también `supabase/edunix_quizzes.sql`. Los cuestionarios de ejemplo se pueden copiar al editor; los guardados son privados del creador y se pueden usar para crear salas. Cada cuestionario admite hasta 200 KB en total, incluidas las imágenes. El juego reutiliza la sesión escolar: el anfitrión crea la sala y los participantes introducen el PIN y un nombre, sin otra cuenta. Son cuentas reales, pero el nombre elegido puede diferir del perfil y la sala no se restringe automáticamente a una clase. Se actualiza cada dos segundos. El servidor rechaza algunos términos ofensivos y el anfitrión puede retirar participantes durante la espera; el filtro es limitado y necesita supervisión. No se trasladan las partidas del Supabase anterior. El modo sin conexión de EDUAI no habilita el multijugador ni el guardado.

Para registrar y contar las prioridades de las actividades, ejecuta `supabase/activity_priorities.sql` después de `schema.sql`. Las actividades anteriores aparecen como «Sin prioridad registrada»: la prioridad que se eligió al crearlas no se guardaba y no se puede recuperar. Si vuelves a ejecutar `schema.sql`, aplica de nuevo `activity_priorities.sql` para conservar la función de creación actualizada.

Los docentes pueden editar o eliminar sus propios videos de clase con el menú de tres puntos; los cambios se reflejan para los estudiantes de esa clase. Los estudiantes solo pueden reproducir los videos disponibles y buscar por título dentro de la biblioteca; no pueden añadir videos. En bases existentes, ejecuta `supabase/youtube_video_management.sql` después de `class_contents.sql` para habilitar estas operaciones. Los videos seleccionados de ejemplo no son editables.

Para habilitar **Crear grupo** en Mensajes y **Solicitar nota al profesor** en Mis trabajos, ejecuta `supabase/student_groups_grade_requests.sql` después de `schema.sql`, `class_contents.sql` y `student_teacher_messaging.sql`. Es una migración independiente de Workspace y no debe reemplazar esos scripts. Los grupos admiten hasta 20 alumnos de la misma clase, incluido el creador; una cuenta que cambia de clase pierde acceso al grupo anterior. Los chats individuales de alumnos siguen siendo solo con docentes. La creación y el envío se realizan mediante funciones de base de datos, no insertando participantes desde el navegador.

La solicitud de nota se envía al chat del docente propietario de una entrega real. Repetirla no duplica el mensaje; no asigna una nota automáticamente. El historial de mensajes existente se conserva. Verifica estas políticas con cuentas de prueba antes de usar datos reales.

Para avisos y registro de esas solicitudes, ejecuta `supabase/grade_request_notifications.sql` después de `student_groups_grade_requests.sql` y `gradebook.sql`. La campanita muestra solicitudes pendientes con sus alumnos y lleva al registro en Calificaciones. El docente registra una nota entera de 0 a 20; el alumno recibe un aviso y la ve en Mis trabajos y Mis calificaciones. Se guarda como una actividad del registro y cuenta en el promedio existente. Al modificar o borrar esa nota desde el registro, el estado del aviso también se actualiza. Los avisos se consultan al abrir, recuperar el foco y cada 30 segundos. No se detectan automáticamente actividades manuales previamente creadas para el mismo trabajo: evita calificarlas por duplicado. En entregas de tareas con documento, el acceso al archivo depende de los permisos originales; la solicitud solo muestra el nombre.

Las tres evaluaciones antiguas usan cero como valor predeterminado y no distinguen cero real de ausencia de nota, por lo que se excluyen los ceros de esas evaluaciones en los promedios. Las notas por actividad, incluidas las solicitadas, sí cuentan un cero real.

Si el estudiante vuelve a entregar después de la calificación, la solicitud vuelve a aparecer como pendiente de revisión y la nota se identifica como anterior. La nota anterior continúa contando hasta que el docente registre la nueva.

La orientación docente consulta Supabase al abrir la página, recuperar el foco y cada 30 segundos, y permite actualización manual. Muestra la hora de consulta, el porcentaje de alumnos actuales que respondieron una encuesta y promedios calculados de notas registradas; sin datos o con errores no presenta ceros inventados. El valor 11/20 se agrupa redondeando el promedio individual. Los días con actividades del calendario se destacan en ámbar.

## Objetivos académicos

Para habilitar los objetivos con Supabase, ejecuta `supabase/student_goals.sql` en el SQL Editor del proyecto. El script crea la tabla y sus políticas de acceso para que cada estudiante gestione solo sus propios objetivos. Si no se ejecuta en el proyecto activo, la aplicación no podrá cargar ni guardar objetivos.

La fotografía de perfil del estudiante usa la columna `profiles.avatar_url` y el bucket privado `eduai-documents` (carpeta `<uid>/avatar/`), ya definidos en `supabase/schema.sql`. Si tu base es anterior a esa columna, ejecuta `supabase/profile_avatars.sql`.

## EDUAI Workspace (primera etapa)

Antes de habilitar Workspace, configura `supabase/class_contents.sql`, ejecuta `supabase/school_access.sql`, autoriza al menos una cuenta administrativa verificada como se explica abajo y ejecuta `supabase/workspace.sql` en el SQL Editor del proyecto Supabase. Para escribir sobre las fichas, ejecuta después `supabase/workspace_annotations.sql` en el mismo proyecto. Si vuelves a ejecutar `workspace.sql`, vuelve a aplicar `workspace_annotations.sql` al final, pues ambos definen la función de entrega. Sin la migración de anotaciones sigue disponible el borrador anterior y aparece un aviso.

El estudiante puede pulsar sobre cada página PDF y escribir una respuesta en esa posición, o usar el botón para colocarla en el centro; la lista permite editarla o eliminarla. Se admiten hasta 100 respuestas cortas de 180 caracteres por actividad. Se guardan con el borrador y sus versiones; el docente propietario puede consultarlas. Al entregar, las respuestas se superponen en las páginas originales y se añaden páginas con las instrucciones y el borrador textual. Las anotaciones y páginas añadidas son imágenes y su texto no es seleccionable; sus textos también se guardan en la respuesta de clase. La entrega reemplaza la respuesta anterior de la actividad. Si se ha quitado una ficha o una página, el estudiante debe eliminar sus respuestas asociadas antes de entregar.

Si dos sesiones modifican el mismo borrador, Workspace avisa del conflicto y permite cargar la última versión guardada o conservar el texto actual tras confirmar; las versiones previas quedan en el historial.

En Workspace, los estudiantes deben escribir directamente: la interfaz bloquea pegar y arrastrar texto en el borrador, las anotaciones y las preguntas a Kora. Esto es una restricción del navegador, no una garantía contra modificaciones del cliente o acceso directo a la API; no afecta los comentarios de los docentes ni los borradores existentes.

### Administración de roles y clases

El registro crea cuentas sin clase y sin privilegios docentes. Un administrador autorizado puede asignar rol y clase desde **Usuarios**. Para autorizar la primera cuenta, una persona con acceso administrativo al SQL Editor debe verificar la identidad del perfil y ejecutar, sustituyendo el correo por el de esa cuenta existente que ya tenga rol `admin`:

```sql
insert into public.school_admins (user_id)
select id from public.profiles
where email = 'CORREO_DEL_ADMINISTRADOR_VERIFICADO' and role = 'admin'
on conflict (user_id) do nothing;
```

La consulta debe insertar o encontrar exactamente la cuenta esperada. No se asigna confianza automáticamente a los perfiles que ya tengan rol de administrador: revisa las cuentas y sus asignaciones existentes antes de trabajar con datos reales. La aplicación de este script protege los cambios posteriores, pero no corrige asignaciones previas ni sustituye una revisión de las demás políticas de acceso. Los datos locales de demostración no proporcionan seguridad para menores.

El docente propietario puede calificar una entrega de Workspace sobre 20 y dejar comentarios visibles al estudiante. Para incorporar estas notas al boletín, ejecuta `supabase/workspace_gradebook.sql` después de `workspace.sql`, `student_groups_grade_requests.sql`, `gradebook.sql` y `grade_request_notifications.sql`. El script incorpora las revisiones anteriores y reutiliza la misma actividad del registro que las solicitudes de nota, conservando la nota registrada más recientemente. Si la clase actual de algún alumno ya no coincide con la actividad, la migración se cancela para que un administrador revise esa asignación. Si el estudiante vuelve a entregar, la nota anterior permanece en el promedio y queda asociada al archivo anterior hasta que el docente revise la nueva entrega.

Kora en Workspace necesita la configuración adicional descrita abajo. Si hay un Word y no hay un PDF adjunto, la entrega desde Workspace no está disponible; se conserva el flujo de entrega existente. Los adjuntos que no son PDF no se incluyen en el PDF final. No implementa una restricción de descarga: los permisos existentes de Storage siguen permitiendo leer los archivos de clase. El uso desde varios dispositivos requiere el proyecto Supabase configurado; no guarda borradores en modo local.

### Activación de Kora en Workspace

En el SQL Editor del proyecto Supabase utilizado por EDUAI, ejecuta `supabase/workspace_kora.sql` completo después de `supabase/workspace.sql` y sus dependencias. El script solicita la recarga de la caché del esquema; vuelve a abrir la actividad o pulsa Reintentar. Esto configura tablas y políticas, pero **no activa por sí solo el servicio de respuestas**.

El responsable técnico debe desplegar la Edge Function `workspace-kora` y configurar en el servidor `WORKSPACE_ORIGIN` (origen exacto de EDUAI), `WORKSPACE_AI_URL` (endpoint HTTPS compatible con chat completions), `WORKSPACE_AI_MODEL`, `WORKSPACE_AI_KEY` y `WORKSPACE_AI_APPROVED=true` solo si el centro ha aprobado el servicio y el tratamiento de los datos. Supabase proporciona `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` a la función. Nunca pongas claves privadas en variables `VITE_` ni las compartas en el chat.

La función envía al servicio configurado la consulta del alumno, instrucciones y contexto de la actividad y consultas anteriores. Pueden contener datos personales; pedir que no se escriban no garantiza eliminarlos. No habilites un proveedor externo sin controles efectivos y autorización del centro. La guía de voz de navegación es independiente y utiliza respuestas predefinidas; el reconocimiento del navegador puede usar un proveedor externo.

### Conversión DOCX local de prueba

El conversor usa LibreOffice instalado en la computadora del docente y solo está habilitado en modo desarrollo. En la carpeta del proyecto, con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` configurados, ejecuta `npm run workspace:converter` en una terminal y `npm run dev` en otra. Visita `http://localhost:5173/EDUAI/`. Si Vite usa otra dirección local, configura `WORKSPACE_CONVERTER_ORIGIN` con su origen exacto al iniciar el conversor. Si LibreOffice no está en la ubicación habitual, configura `WORKSPACE_LIBREOFFICE_PATH` con la ruta del ejecutable.

Al publicar un contenido nuevo con archivos `.docx`, el docente puede marcar la conversión local. Se conserva el Word y se añade una copia PDF; los archivos `.doc` no se convierten. La fidelidad puede variar según fuentes y compatibilidad de LibreOffice. El conversor comprueba la sesión y el rol del docente, y escucha únicamente en `127.0.0.1`. Es una herramienta de desarrollo para documentos confiables, **no es un servicio aislado ni apto para exponer en producción**: para uso escolar real hace falta desplegar un servicio privado con aislamiento, límites de recursos y las medidas de seguridad y privacidad correspondientes.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
