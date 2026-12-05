-- Locker Control's "Update everyone now" button sets reload_at. Every open Locker tab is subscribed to
-- locker_settings, so when this changes it shows "Updating Locker" and reloads into the latest version.
alter table public.locker_settings add column if not exists reload_at timestamptz;
comment on column public.locker_settings.reload_at is 'Set by Locker Control''s "Update everyone now" button. Open Locker tabs reload when it changes.';
