-- ============================================================================
-- MIGRACIÓN SQL / RLS: jamba_1_lado_mm EN RECETAS (ARISTASTUDIO ALUM)
-- Agrega la columna numérica jamba_1_lado_mm en maestro_recetas y recetas_usuario,
-- migra valores existentes desde JSONB (si los hubiera) y garantiza políticas RLS
-- seguras por propietario/super_admin. Script 100% idempotente.
-- ============================================================================

BEGIN;

-- 1. Columnas en tablas de recetas (usuario y maestro)
ALTER TABLE public.recetas_usuario
  ADD COLUMN IF NOT EXISTS jamba_1_lado_mm NUMERIC(8, 2) DEFAULT NULL;

ALTER TABLE public.maestro_recetas
  ADD COLUMN IF NOT EXISTS jamba_1_lado_mm NUMERIC(8, 2) DEFAULT NULL;

-- 2. Restricciones de integridad no-negativas (idempotentes)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'recetas_usuario_jamba_1_lado_mm_check'
      AND conrelid = 'public.recetas_usuario'::regclass
  ) THEN
    ALTER TABLE public.recetas_usuario
      ADD CONSTRAINT recetas_usuario_jamba_1_lado_mm_check
      CHECK (jamba_1_lado_mm IS NULL OR jamba_1_lado_mm >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'maestro_recetas_jamba_1_lado_mm_check'
      AND conrelid = 'public.maestro_recetas'::regclass
  ) THEN
    ALTER TABLE public.maestro_recetas
      ADD CONSTRAINT maestro_recetas_jamba_1_lado_mm_check
      CHECK (jamba_1_lado_mm IS NULL OR jamba_1_lado_mm >= 0);
  END IF;
END $$;

-- 3. Backfill opcional desde data JSONB si existiera valor previo
UPDATE public.recetas_usuario
SET jamba_1_lado_mm = COALESCE(
  NULLIF(data->>'jamba1LadoMm', '')::NUMERIC(8, 2),
  NULLIF(data->>'jamba_1_lado_mm', '')::NUMERIC(8, 2)
)
WHERE jamba_1_lado_mm IS NULL
  AND (
    (data ? 'jamba1LadoMm' AND (data->>'jamba1LadoMm') ~ '^[0-9]+(\.[0-9]+)?$')
    OR (data ? 'jamba_1_lado_mm' AND (data->>'jamba_1_lado_mm') ~ '^[0-9]+(\.[0-9]+)?$')
  );

UPDATE public.maestro_recetas
SET jamba_1_lado_mm = COALESCE(
  NULLIF(data->>'jamba1LadoMm', '')::NUMERIC(8, 2),
  NULLIF(data->>'jamba_1_lado_mm', '')::NUMERIC(8, 2)
)
WHERE jamba_1_lado_mm IS NULL
  AND (
    (data ? 'jamba1LadoMm' AND (data->>'jamba1LadoMm') ~ '^[0-9]+(\.[0-9]+)?$')
    OR (data ? 'jamba_1_lado_mm' AND (data->>'jamba_1_lado_mm') ~ '^[0-9]+(\.[0-9]+)?$')
  );

-- 4. Verificación y refuerzo de RLS + permisos de lectura/escritura sobre la nueva columna
ALTER TABLE public.recetas_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maestro_recetas ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.recetas_usuario TO authenticated;
GRANT SELECT ON public.maestro_recetas TO authenticated;

DO $$
BEGIN
  -- Garantiza política owner_or_admin en recetas_usuario si no existe ninguna política previa
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'recetas_usuario'
  ) THEN
    CREATE POLICY "recetas_usuario_owner_or_admin"
      ON public.recetas_usuario
      FOR ALL
      TO authenticated
      USING (
        auth.uid() = user_id
        OR EXISTS (
          SELECT 1 FROM public.perfiles_usuarios p
          WHERE p.id = auth.uid() AND p.role = 'super_admin'
        )
      )
      WITH CHECK (
        auth.uid() = user_id
        OR EXISTS (
          SELECT 1 FROM public.perfiles_usuarios p
          WHERE p.id = auth.uid() AND p.role = 'super_admin'
        )
      );
  END IF;

  -- Garantiza lectura autenticada de maestro_recetas si no existe política SELECT
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'maestro_recetas'
  ) THEN
    CREATE POLICY "maestro_recetas_authenticated_read"
      ON public.maestro_recetas
      FOR SELECT
      TO authenticated
      USING (true);

    CREATE POLICY "maestro_recetas_admin_all"
      ON public.maestro_recetas
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.perfiles_usuarios p
          WHERE p.id = auth.uid() AND p.role = 'super_admin'
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.perfiles_usuarios p
          WHERE p.id = auth.uid() AND p.role = 'super_admin'
        )
      );
  END IF;
END $$;

COMMIT;
