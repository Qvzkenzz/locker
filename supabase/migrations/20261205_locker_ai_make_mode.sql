-- Locker AI: allow the "make" mode (documents and spreadsheets).
alter table public.locker_ai_chats drop constraint locker_ai_chats_mode_check;
alter table public.locker_ai_chats add constraint locker_ai_chats_mode_check check (mode = any (array['chat','homework','quiz','cards','writing','make','explain']));
