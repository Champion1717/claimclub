-- Dec 28 2026: Flow C test G = offer o ($1 for a 3-day trial, then $49 a year, plan 1y). Split 50/50 with offer l ($2).
alter table flow_events drop constraint if exists flow_events_flow_check;
alter table flow_events add constraint flow_events_flow_check check (flow = any (array['a','b','c','d','e','f','g','h','i','j','k','l','m','n','o']));
alter table purchases drop constraint if exists purchases_flow_check;
alter table purchases add constraint purchases_flow_check check (flow = any (array['a','b','c','d','e','f','g','h','i','j','k','l','m','n','o']));
alter table memberships drop constraint if exists memberships_flow_check;
alter table memberships add constraint memberships_flow_check check (flow = any (array['a','b','c','d','e','f','g','h','i','j','k','l','m','n','o']));
