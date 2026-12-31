-- Raise the IYS Software Community upload limit from 80 MiB to 500 MiB.
--
-- Run once in Supabase → SQL Editor. A bucket cannot exceed the project's
-- Storage → Settings → Global file size limit, so make sure that value is
-- also at least 500 MB (the Free plan's global cap is 50 MB).
update storage.buckets
   set file_size_limit = 524288000
 where id = 'software-submissions';

-- Confirm the bucket now reports 524288000 (500 MiB).
select id, file_size_limit
  from storage.buckets
 where id = 'software-submissions';
