-- Applied 4 December 2026.
-- Locker AI: saved conversations, daily usage and admin switches.
create table if not exists public.locker_ai_chats(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat' check (char_length(title) between 1 and 80),
  mode text not null default 'chat' check (mode in ('chat','homework','quiz','cards','writing','explain')),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists locker_ai_chats_user on public.locker_ai_chats(user_id, updated_at desc);

create table if not exists public.locker_ai_messages(
  id bigint generated always as identity primary key,
  chat_id uuid not null references public.locker_ai_chats(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null default '' check (char_length(content) <= 60000),
  image_path text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists locker_ai_messages_chat on public.locker_ai_messages(chat_id, id);

create table if not exists public.locker_ai_usage(
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default (now() at time zone 'Europe/London')::date,
  messages int not null default 0,
  tokens_in bigint not null default 0,
  tokens_out bigint not null default 0,
  primary key (user_id, day)
);

alter table public.locker_ai_chats enable row level security;
alter table public.locker_ai_messages enable row level security;
alter table public.locker_ai_usage enable row level security;

-- People see and tidy only their own chats. New chats and messages are written by the locker-ai function.
create policy ai_chats_read on public.locker_ai_chats for select to authenticated using (user_id = (select auth.uid()));
create policy ai_chats_edit on public.locker_ai_chats for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ai_chats_del on public.locker_ai_chats for delete to authenticated using (user_id = (select auth.uid()));

create policy ai_msgs_read on public.locker_ai_messages for select to authenticated using (user_id = (select auth.uid()));

create policy ai_usage_read on public.locker_ai_usage for select to authenticated using (user_id = (select auth.uid()) or locker_private.is_admin());

-- Admin switches on the existing settings row.
alter table public.locker_settings add column if not exists ai_on boolean not null default true;
alter table public.locker_settings add column if not exists ai_daily int not null default 50 check (ai_daily between 0 and 1000);

-- Private bucket for photos people show the AI.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('locker-ai', 'locker-ai', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy ai_img_read on storage.objects for select to authenticated
  using (bucket_id = 'locker-ai' and (storage.foldername(name))[1] = (select auth.uid())::text);
