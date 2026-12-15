-- Dec 15 2026: Flow C test F = offer n ($49 a year charged today, 30-day money-back guarantee, plan 1y).
alter table flow_events drop constraint if exists flow_events_flow_check;
alter table flow_events add constraint flow_events_flow_check check (flow = any (array['a','b','c','d','e','f','g','h','i','j','k','l','m','n']));
alter table purchases drop constraint if exists purchases_flow_check;
alter table purchases add constraint purchases_flow_check check (flow = any (array['a','b','c','d','e','f','g','h','i','j','k','l','m','n']));
alter table memberships drop constraint if exists memberships_flow_check;
alter table memberships add constraint memberships_flow_check check (flow = any (array['a','b','c','d','e','f','g','h','i','j','k','l','m','n']));
