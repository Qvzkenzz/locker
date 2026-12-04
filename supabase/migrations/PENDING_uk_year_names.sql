-- PENDING: run this once in the Supabase SQL editor (it needs your approval because it replaces a rule).
-- Lets accounts use the year names for every UK nation, not just S1–S6:
--   Scotland S1–S6, England and Wales Year 7–13, Northern Ireland Year 8–14.
-- Until this runs, people at schools outside Scotland can find their school but can't finish signing up.
alter table public.locker_profiles drop constraint if exists locker_profiles_year_check;
alter table public.locker_profiles add constraint locker_profiles_year_check
  check (year = any (array['S1','S2','S3','S4','S5','S6','Year 7','Year 8','Year 9','Year 10','Year 11','Year 12','Year 13','Year 14']));
