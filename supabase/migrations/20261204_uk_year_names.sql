-- Applied 4 December 2026: year names for every UK nation.
alter table public.locker_profiles drop constraint if exists locker_profiles_year_check;
alter table public.locker_profiles add constraint locker_profiles_year_check
  check (year = any (array['S1','S2','S3','S4','S5','S6','Year 7','Year 8','Year 9','Year 10','Year 11','Year 12','Year 13','Year 14']));
