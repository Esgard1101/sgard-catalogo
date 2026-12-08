-- Función creada por la opción "Enable automatic RLS" del panel; no debe exponerse por la API.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
