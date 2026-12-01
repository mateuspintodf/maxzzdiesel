-- A list can be fed by a CSV file or by people ticked in Analytics > DTA courses. Both create prospects, and the
-- source check only knew three origins, so those inserts were refused. Two more origins are accepted from here on.
alter table public.companies drop constraint if exists companies_source_check;
alter table public.companies add constraint companies_source_check
  check (source = any (array['access_request'::text, 'unleashed_import'::text, 'manual'::text, 'csv_import'::text, 'dta'::text]));
