ALTER TABLE public.expenses ADD COLUMN "date" date DEFAULT CURRENT_DATE;

UPDATE public.expenses SET "date" = ("createdAt" AT TIME ZONE 'Europe/Paris')::date;

ALTER TABLE public.expenses ALTER COLUMN "date" SET NOT NULL;
