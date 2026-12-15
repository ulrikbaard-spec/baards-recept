-- Baards recept – Steg 3c: Begränsa direkt RPC-anrop på interna SECURITY DEFINER-funktioner

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_family_member() from anon;
