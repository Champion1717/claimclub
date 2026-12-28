-- One save offer on the cancel screen (Dec 2 2026): when a member took it and what it was.
alter table public.memberships add column if not exists save_offer_at timestamptz;
alter table public.memberships add column if not exists save_offer text;
