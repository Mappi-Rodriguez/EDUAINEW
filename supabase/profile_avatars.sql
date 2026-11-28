-- Fotografía de perfil del estudiante.
-- La imagen se guarda en el bucket privado `eduai-documents`, en la carpeta `<uid>/avatar/`.
-- Las políticas existentes de schema.sql ya limitan subir, leer y borrar a la carpeta propia
-- y `profiles_update` solo permite modificar el propio perfil.
alter table public.profiles add column if not exists avatar_url text;
