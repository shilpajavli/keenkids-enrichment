-- Allow teachers to clock in more than once a day
-- (e.g. morning lesson planning + afternoon class).
-- The original table had unique(teacher_id, date), which blocked a second shift.

alter table time_entries drop constraint if exists time_entries_teacher_id_date_key;

-- Keep lookups by teacher + day fast now that the unique index is gone.
create index if not exists time_entries_teacher_date_idx on time_entries (teacher_id, date);
