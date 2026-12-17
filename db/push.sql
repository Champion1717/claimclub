-- Push notifications (Dec 17 2026). One row per device that turned alerts on (Android app through Chrome web push;
-- the iOS app can add rows with platform 'ios'). Server only: RLS on, no policies, written by api/push.js.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  platform text not null default 'android',
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
