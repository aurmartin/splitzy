ALTER TABLE public.groups ADD COLUMN "syncTxid" xid8 NOT NULL DEFAULT pg_current_xact_id();

ALTER TABLE public.expenses ADD COLUMN "syncTxid" xid8 NOT NULL DEFAULT pg_current_xact_id();

CREATE INDEX groups_sync_txid_idx ON public.groups ("syncTxid");

CREATE INDEX expenses_sync_txid_idx ON public.expenses ("syncTxid");

CREATE OR REPLACE FUNCTION public.set_sync_txid() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW."syncTxid" := pg_current_xact_id();
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_sync_txid BEFORE INSERT OR UPDATE ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.set_sync_txid();

CREATE TRIGGER set_sync_txid BEFORE INSERT OR UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_sync_txid();

CREATE OR REPLACE FUNCTION public.pull_changes(since xid8 DEFAULT '0') RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
  SELECT jsonb_build_object(
    'cursor', pg_snapshot_xmin(pg_current_snapshot()),
    'systemIdentifier', (SELECT system_identifier::text FROM pg_control_system()),
    'groups', COALESCE((SELECT jsonb_agg(g) FROM public.groups g WHERE g."syncTxid" >= since), '[]'::jsonb),
    'expenses', COALESCE((SELECT jsonb_agg(e) FROM public.expenses e WHERE e."syncTxid" >= since), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.pull_changes(xid8) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pull_changes(xid8) TO authenticated, service_role;
