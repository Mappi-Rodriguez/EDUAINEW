# Configuración de Supabase para EDUAI

## 1. Crear el proyecto
1. Entra a https://supabase.com/dashboard.
2. Crea una organización si todavía no existe.
3. Crea un proyecto nuevo.
4. Espera a que termine la configuración.

## 2. Ejecutar el esquema
1. Abre **SQL Editor** en Supabase.
2. Crea una nueva consulta.
3. Copia el contenido de `supabase/schema.sql`.
4. Ejecuta la consulta.
5. Ejecuta también `supabase/familias_citas.sql` para crear las tablas privadas de contactos familiares y citas.
6. Ejecuta `supabase/asistencia.sql` para habilitar el registro de asistencia por clase y fecha.
7. Ejecuta `supabase/class_contents.sql` para habilitar el contenido de clases, las encuestas y los videos de YouTube por curso.
8. Ejecuta `supabase/school_access.sql` para habilitar la administración verificada de cuentas y las estadísticas privadas del panel de administrador. Registra al menos un administrador verificado en `school_admins` desde SQL Editor; los perfiles con rol `admin` no se autorizan automáticamente.
9. Después, ejecuta `supabase/school_admin_tools.sql` (requiere `courses_and_global_videos.sql` y `school_access.sql`) para habilitar las secciones Cursos, Registros y Comunicados del panel de administrador. Crea la tabla `school_announcements`; los comunicados aparecen en el inicio de estudiantes y docentes según sus destinatarios. También crea el gráfico de actividad del inicio (`admin_activity_daily`) y el borrado de cursos (`admin_delete_course`). El script se puede volver a ejecutar completo cuando se actualice.
10. Ejecuta completo `supabase/school_admin_settings.sql` en el mismo proyecto conectado a EDUAI, después de `school_access.sql` y `courses_and_global_videos.sql`. Crea la tabla `platform_settings` utilizada por los ajustes generales y la configuración de Kora, y conserva la función `admin_class_stats`. Las indicaciones de IA son visibles para usuarios autenticados, así que no deben contener datos privados. Las secciones Instituciones y Estadísticas ya no aparecen en el panel; los ajustes guardados previamente no se eliminan.

Si la aplicación no encuentra la tabla o la función, comprueba en el SQL Editor del proyecto conectado:

```sql
select to_regclass('public.platform_settings') as tabla,
       to_regprocedure('public.admin_class_stats()') as funcion;
```

Si alguno aparece como `null`, ejecuta completo `school_admin_settings.sql` y revisa el resultado por si hubo errores. Si ambos existen, ejecuta `notify pgrst, 'reload schema';`, espera unos segundos y recarga la aplicación. En SQL Editor, quita cualquier selección de texto para ejecutar toda la consulta.

## 3. Configurar autenticación
En **Authentication > Providers**, activa Email.

## 4. Configurar Vite
Copia `.env.example` como `.env.local` y completa:

- `VITE_SUPABASE_URL`: Settings > API > Project URL.
- `VITE_SUPABASE_ANON_KEY`: Settings > API > Project API keys > anon/public.
- `VITE_GROQ_API_KEY`: una clave nueva, ya que la clave anterior quedó expuesta.

Importante: no uses la clave `service_role` dentro de Vite.

## 5. Reiniciar
Después de crear `.env.local`, reinicia el servidor Vite.

## Actualizar un proyecto existente
Ejecuta `supabase/class_content_archive.sql` después de `class_contents.sql` para habilitar el archivo y la restauración de actividades sin eliminar entregas, borradores ni archivos. Al archivarlas dejan de estar disponibles para los estudiantes; al restaurarlas recuperan su visibilidad original.

Para limitar la edición de nuevas entregas del Workspace, ejecuta `supabase/workspace_submission_limits.sql` después de `workspace.sql` y `workspace_annotations.sql`. La primera entrega abre un plazo de 10 minutos y permite dos rondas de edición; la entrega anterior permanece disponible hasta que el estudiante vuelva a enviar. Las entregas anteriores a la instalación no se restringen. El servidor aplica el límite a los borradores y a las entregas.

Vuelve a ejecutar el contenido actualizado de `supabase/school_access.sql` para habilitar las estadísticas del panel de administrador.

En **SQL Editor**, ejecuta el contenido actualizado de `supabase/class_contents.sql` para habilitar carpetas, archivos, seguimiento, encuestas de aprendizaje y videos de YouTube asociados a un curso. Ejecuta también `supabase/gradebook.sql` para conectar las calificaciones con los perfiles reales, guardar las tres evaluaciones y comentarios existentes, y crear actividades adicionales con notas por estudiante. Ejecuta `supabase/messaging_attachments.sql` para permitir que los participantes descarguen los archivos enviados en sus conversaciones, manteniendo el bucket privado, y `supabase/student_teacher_messaging.sql` para limitar la mensajería de estudiantes a docentes. Ejecuta `supabase/student_birthdays.sql` para que estudiantes guarden su fecha de nacimiento y solo sus compañeros del mismo grado y sección puedan verla. Para registrar contactos familiares y citas, ejecuta `supabase/familias_citas.sql`; para guardar asistencia por clase y fecha y habilitar el historial por día, vuelve a ejecutar `supabase/asistencia.sql` actualizado.

## Tablas creadas
- `profiles`: cuentas y perfiles.
- `courses` y `course_members`: clases.
- `chat_threads` y `chat_messages`: hilos e historial con Kora.
- `documents`: documentos adjuntos y texto extraído.
- `assignments`, `submissions` y `grades`: trabajos y calificaciones.
- `student_gradebooks`: las tres evaluaciones y comentarios del docente por estudiante.
- `gradebook_activities` y `student_activity_grades`: actividades adicionales por grado y la nota de cada estudiante.
- `direct_conversations`, `direct_participants` y `direct_messages`: mensajería privada.
- `student_family_contacts` y `family_appointments`: contactos familiares y citas privadas por docente.
- `class_attendance`: asistencia diaria de los alumnos, privada por docente.
- `class_content_reflections`: respuestas de aprendizaje, visibles para el estudiante y el docente dueño de la actividad.
- `youtube_class_videos`: videos agregados por docentes, visibles para el docente y los estudiantes del curso seleccionado.

## Almacenamiento
Se crea el bucket privado `eduai-documents`. Los archivos quedan separados por carpeta con el ID del usuario.
