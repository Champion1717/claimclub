-- Nov 29 2026 (migration membership_paid_at): when the member last made a real payment ($5 or more: a filing fee,
-- a plan charged at signup, or the first full charge after a trial). Used by api/_paystate.js.
alter table memberships add column if not exists paid_at timestamptz;
update memberships set paid_at = started_at where paid_at is null and trial_ends_at is null and coalesce(plan,'') <> 'std' and status <> 'test';
