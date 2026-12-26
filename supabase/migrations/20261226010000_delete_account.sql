CREATE FUNCTION "public"."delete_account"() RETURNS void
  LANGUAGE "sql" SECURITY DEFINER
  SET "search_path" TO ''
AS $$
  DELETE FROM public.groups WHERE id IN (
    SELECT group_id FROM public.members GROUP BY group_id HAVING every(user_id = auth.uid())
  );

  DELETE FROM auth.users WHERE id = auth.uid();
$$;

REVOKE ALL ON FUNCTION "public"."delete_account"() FROM PUBLIC, "anon";
