-- Locker AI on Gemini: the key is stored in the Vault as 'gemini_api_key' (added through the SQL editor,
-- never committed). Only the service role, i.e. the locker-ai edge function, can read it.
create or replace function public.locker_ai_key() returns text
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then return null; end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = 'gemini_api_key' order by created_at desc limit 1);
end $$;
