CREATE OR REPLACE FUNCTION custom_auth.check_group_limit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('check_group_limit:' || NEW.user_id::text, 0));

  IF (
    SELECT count(*)
      FROM public.members m
      JOIN public.groups g ON g.id = m.group_id
      WHERE m.user_id = NEW.user_id AND m.group_id <> NEW.group_id AND g."deletedAt" IS NULL
  ) >= 100 THEN
    RAISE EXCEPTION 'group_limit_reached'
      USING ERRCODE = 'check_violation', DETAIL = 'A user can be in at most 100 groups.';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION custom_auth.check_group_limit() OWNER TO postgres;

CREATE TRIGGER check_group_limit BEFORE INSERT ON public.members
  FOR EACH ROW EXECUTE FUNCTION custom_auth.check_group_limit();
