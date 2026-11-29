-- ========================================================
-- MÓDULO CRM PARA SUPER ADMINISTRADOR - ARISTA STUDIO
-- Ejecutar en Supabase -> SQL Editor
-- Totalmente aislado de las tablas operativas de clientes.
-- ========================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Ficha comercial de cada cuenta
CREATE TABLE IF NOT EXISTS public.crm_cuentas (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID UNIQUE REFERENCES public.perfiles_usuarios(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    company_name TEXT DEFAULT '',
    contact_name TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    city TEXT DEFAULT '',
    plan_name TEXT DEFAULT 'Estándar',
    monthly_amount NUMERIC(12,2) DEFAULT 0,
    billing_status TEXT DEFAULT 'al_dia' CHECK (billing_status IN ('al_dia', 'por_vencer', 'vencido', 'prueba', 'pausado', 'baja')),
    start_date DATE DEFAULT CURRENT_DATE,
    next_due_date DATE,
    last_payment_date DATE,
    notes_summary TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_crm_cuentas_user_id ON public.crm_cuentas (user_id);
CREATE INDEX IF NOT EXISTS idx_crm_cuentas_due_date ON public.crm_cuentas (next_due_date);

-- 2. Recordatorios de seguimiento / cobranza
CREATE TABLE IF NOT EXISTS public.crm_recordatorios (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID REFERENCES public.crm_cuentas(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.perfiles_usuarios(id) ON DELETE CASCADE,
    account_email TEXT DEFAULT '',
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    due_at TIMESTAMPTZ NOT NULL,
    priority TEXT DEFAULT 'normal' CHECK (priority IN ('baja', 'normal', 'alta', 'urgente')),
    category TEXT DEFAULT 'cobro' CHECK (category IN ('cobro', 'seguimiento', 'soporte', 'alta', 'renovacion')),
    is_completed BOOLEAN DEFAULT false,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_crm_recordatorios_due ON public.crm_recordatorios (is_completed, due_at);
CREATE INDEX IF NOT EXISTS idx_crm_recordatorios_account ON public.crm_recordatorios (account_id);

-- 3. Bitácora / Registro histórico por cuenta
CREATE TABLE IF NOT EXISTS public.crm_notas (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID REFERENCES public.crm_cuentas(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.perfiles_usuarios(id) ON DELETE CASCADE,
    note_type TEXT DEFAULT 'nota' CHECK (note_type IN ('nota', 'pago', 'llamada', 'soporte', 'alta', 'cambio_estado')),
    amount NUMERIC(12,2),
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_crm_notas_account ON public.crm_notas (account_id, created_at DESC);

-- 4. Seguridad RLS (exclusiva para Super Admin)
ALTER TABLE public.crm_cuentas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_recordatorios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_notas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admin all crm_cuentas" ON public.crm_cuentas;
CREATE POLICY "Super admin all crm_cuentas" ON public.crm_cuentas
  FOR ALL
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

DROP POLICY IF EXISTS "Super admin all crm_recordatorios" ON public.crm_recordatorios;
CREATE POLICY "Super admin all crm_recordatorios" ON public.crm_recordatorios
  FOR ALL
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

DROP POLICY IF EXISTS "Super admin all crm_notas" ON public.crm_notas;
CREATE POLICY "Super admin all crm_notas" ON public.crm_notas
  FOR ALL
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

-- 5. RPC para dar de alta usuarios desde el CRM sin cerrar la sesión del Super Admin
CREATE OR REPLACE FUNCTION public.create_user_by_admin(
    target_email TEXT,
    target_password TEXT,
    target_active BOOLEAN DEFAULT true,
    target_device_limit INTEGER DEFAULT 2,
    clone_masters BOOLEAN DEFAULT true
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
    v_caller_role TEXT;
    v_clean_email TEXT;
    v_new_user_id UUID;
    v_instance_id UUID;
BEGIN
    SELECT role INTO v_caller_role
    FROM public.perfiles_usuarios
    WHERE id = auth.uid();

    IF v_caller_role IS DISTINCT FROM 'super_admin' THEN
        RAISE EXCEPTION 'Acceso denegado: solo super_admin puede dar de alta cuentas.';
    END IF;

    v_clean_email := lower(trim(coalesce(target_email, '')));
    IF v_clean_email = '' OR position('@' IN v_clean_email) = 0 THEN
        RAISE EXCEPTION 'Email inválido.';
    END IF;

    IF length(coalesce(target_password, '')) < 6 THEN
        RAISE EXCEPTION 'La contraseña debe tener al menos 6 caracteres.';
    END IF;

    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_clean_email) THEN
        RAISE EXCEPTION 'Ya existe una cuenta registrada con el email %', v_clean_email;
    END IF;

    SELECT coalesce(
        (SELECT instance_id FROM auth.users LIMIT 1),
        '00000000-0000-0000-0000-000000000000'::uuid
    ) INTO v_instance_id;

    v_new_user_id := gen_random_uuid();

    INSERT INTO auth.users (
        instance_id,
        id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data,
        created_at,
        updated_at,
        confirmation_token,
        recovery_token,
        email_change_token_new,
        email_change
    )
    VALUES (
        v_instance_id,
        v_new_user_id,
        'authenticated',
        'authenticated',
        v_clean_email,
        crypt(target_password, gen_salt('bf')),
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{}'::jsonb,
        now(),
        now(),
        '',
        '',
        '',
        ''
    );

    INSERT INTO auth.identities (
        id,
        user_id,
        identity_data,
        provider,
        provider_id,
        last_sign_in_at,
        created_at,
        updated_at
    )
    VALUES (
        gen_random_uuid(),
        v_new_user_id,
        jsonb_build_object('sub', v_new_user_id::text, 'email', v_clean_email),
        'email',
        v_new_user_id::text,
        now(),
        now(),
        now()
    )
    ON CONFLICT DO NOTHING;

    INSERT INTO public.perfiles_usuarios (id, email, role, is_active, limite_dispositivos)
    VALUES (
        v_new_user_id,
        v_clean_email,
        'user',
        coalesce(target_active, true),
        greatest(1, coalesce(target_device_limit, 2))
    )
    ON CONFLICT (id) DO UPDATE SET
        is_active = EXCLUDED.is_active,
        limite_dispositivos = EXCLUDED.limite_dispositivos;

    IF clone_masters THEN
        INSERT INTO public.materiales_perfiles_usuario (user_id, master_ref, code, detail, weight_per_meter, bar_length, thickness, is_glazing_bead, glazing_bead_style, min_glass_thickness, max_glass_thickness)
        SELECT v_new_user_id, id, code, detail, weight_per_meter, bar_length, thickness, is_glazing_bead, glazing_bead_style, min_glass_thickness, max_glass_thickness
        FROM public.maestro_perfiles
        ON CONFLICT (user_id, master_ref) DO NOTHING;

        INSERT INTO public.materiales_vidrios_usuario (user_id, master_ref, code, detail, price_per_m2)
        SELECT v_new_user_id, id, code, detail, price_per_m2
        FROM public.maestro_vidrios
        ON CONFLICT (user_id, master_ref) DO NOTHING;

        INSERT INTO public.materiales_accesorios_usuario (user_id, master_ref, code, detail, unit_price)
        SELECT v_new_user_id, id, code, detail, unit_price
        FROM public.maestro_accesorios
        ON CONFLICT (user_id, master_ref) DO NOTHING;

        INSERT INTO public.recetas_usuario (user_id, master_ref, name, data)
        SELECT v_new_user_id, id, name, data
        FROM public.maestro_recetas
        ON CONFLICT (user_id, master_ref) DO NOTHING;

        INSERT INTO public.tratamientos_usuario (user_id, master_ref, name, price_per_kg, hex_color)
        SELECT v_new_user_id, id, name, price_per_kg, hex_color
        FROM public.maestro_tratamientos
        ON CONFLICT (user_id, master_ref) DO NOTHING;

        INSERT INTO public.paneles_usuario (user_id, master_ref, code, detail, price, unit)
        SELECT v_new_user_id, id, code, detail, price, unit
        FROM public.maestro_paneles
        ON CONFLICT (user_id, master_ref) DO NOTHING;

        INSERT INTO public.dvh_usuario (user_id, master_ref, type, detail, cost, thickness)
        SELECT v_new_user_id, id, type, detail, cost, thickness
        FROM public.maestro_dvh
        ON CONFLICT (user_id, master_ref) DO NOTHING;
    END IF;

    RETURN v_new_user_id;
END;
$$;
