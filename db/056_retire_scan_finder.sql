-- 2026-11-30 cleanup: the daily scan finder (find_scans.py) was retired; its workflow was already disabled on Nov 27.
-- Removes its row from the pipeline alerts watch list (it was already inactive). Safe to re-run.
delete from public.pipeline_jobs where job = 'find_scans';
