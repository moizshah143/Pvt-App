-- Phase 5.40: remove unsafe existing client grants.
-- RLS does not protect TRUNCATE, REFERENCES, or TRIGGER privileges.
revoke all privileges on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke all privileges on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
