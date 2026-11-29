import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabaseClient";
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileText,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from "lucide-react";

export interface CrmProfileInput {
  id: string;
  email: string;
  is_active: boolean;
  role: string;
  limite_dispositivos: number;
  created_at?: string;
  quotes_count?: number;
  recipes_count?: number;
  aluminum_count?: number;
  glasses_count?: number;
  accessories_count?: number;
}

interface CrmAccount {
  id: string;
  user_id: string | null;
  email: string;
  company_name: string;
  contact_name: string;
  phone: string;
  city: string;
  plan_name: string;
  monthly_amount: number;
  billing_status: "al_dia" | "por_vencer" | "vencido" | "prueba" | "pausado" | "baja";
  start_date: string;
  next_due_date: string;
  last_payment_date: string;
  notes_summary: string;
  created_at?: string;
  updated_at?: string;
}

interface CrmReminder {
  id: string;
  account_id: string | null;
  user_id: string | null;
  account_email: string;
  title: string;
  description: string;
  due_at: string;
  priority: "baja" | "normal" | "alta" | "urgente";
  category: "cobro" | "seguimiento" | "soporte" | "alta" | "renovacion";
  is_completed: boolean;
  completed_at?: string | null;
  created_at: string;
}

interface CrmNote {
  id: string;
  account_id: string | null;
  user_id: string | null;
  note_type: "nota" | "pago" | "llamada" | "soporte" | "alta" | "cambio_estado";
  amount?: number | null;
  content: string;
  created_at: string;
}

interface MergedAccountRow {
  key: string; // user_id if linked, otherwise crm id
  userId: string | null;
  crmId: string | null;
  email: string;
  isRegisteredUser: boolean;
  isActiveAccess: boolean;
  role: string;
  deviceLimit: number;
  profileCreatedAt?: string;
  quotesCount: number;
  recipesCount: number;
  crm: CrmAccount;
}

interface SuperAdminCRMProps {
  profiles: CrmProfileInput[];
  onRefreshProfiles: () => Promise<void> | void;
  onPendingRemindersChange?: (count: number) => void;
}

const CRM_SCHEMA_SQL = `CREATE EXTENSION IF NOT EXISTS "pgcrypto";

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

CREATE TABLE IF NOT EXISTS public.crm_notas (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID REFERENCES public.crm_cuentas(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.perfiles_usuarios(id) ON DELETE CASCADE,
    note_type TEXT DEFAULT 'nota' CHECK (note_type IN ('nota', 'pago', 'llamada', 'soporte', 'alta', 'cambio_estado')),
    amount NUMERIC(12,2),
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.crm_cuentas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_recordatorios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_notas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admin all crm_cuentas" ON public.crm_cuentas;
CREATE POLICY "Super admin all crm_cuentas" ON public.crm_cuentas FOR ALL
  USING (EXISTS (SELECT 1 FROM public.perfiles_usuarios p WHERE p.id = auth.uid() AND p.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.perfiles_usuarios p WHERE p.id = auth.uid() AND p.role = 'super_admin'));

DROP POLICY IF EXISTS "Super admin all crm_recordatorios" ON public.crm_recordatorios;
CREATE POLICY "Super admin all crm_recordatorios" ON public.crm_recordatorios FOR ALL
  USING (EXISTS (SELECT 1 FROM public.perfiles_usuarios p WHERE p.id = auth.uid() AND p.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.perfiles_usuarios p WHERE p.id = auth.uid() AND p.role = 'super_admin'));

DROP POLICY IF EXISTS "Super admin all crm_notas" ON public.crm_notas;
CREATE POLICY "Super admin all crm_notas" ON public.crm_notas FOR ALL
  USING (EXISTS (SELECT 1 FROM public.perfiles_usuarios p WHERE p.id = auth.uid() AND p.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.perfiles_usuarios p WHERE p.id = auth.uid() AND p.role = 'super_admin'));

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
    SELECT role INTO v_caller_role FROM public.perfiles_usuarios WHERE id = auth.uid();
    IF v_caller_role IS DISTINCT FROM 'super_admin' THEN
        RAISE EXCEPTION 'Acceso denegado';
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
    SELECT coalesce((SELECT instance_id FROM auth.users LIMIT 1), '00000000-0000-0000-0000-000000000000'::uuid) INTO v_instance_id;
    v_new_user_id := gen_random_uuid();
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
    VALUES (v_instance_id, v_new_user_id, 'authenticated', 'authenticated', v_clean_email, crypt(target_password, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
    INSERT INTO auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
    VALUES (gen_random_uuid(), v_new_user_id, jsonb_build_object('sub', v_new_user_id::text, 'email', v_clean_email), 'email', v_new_user_id::text, now(), now(), now())
    ON CONFLICT DO NOTHING;
    INSERT INTO public.perfiles_usuarios (id, email, role, is_active, limite_dispositivos)
    VALUES (v_new_user_id, v_clean_email, 'user', coalesce(target_active, true), greatest(1, coalesce(target_device_limit, 2)))
    ON CONFLICT (id) DO UPDATE SET is_active = EXCLUDED.is_active, limite_dispositivos = EXCLUDED.limite_dispositivos;
    IF clone_masters THEN
        INSERT INTO public.materiales_perfiles_usuario (user_id, master_ref, code, detail, weight_per_meter, bar_length, thickness, is_glazing_bead, glazing_bead_style, min_glass_thickness, max_glass_thickness)
        SELECT v_new_user_id, id, code, detail, weight_per_meter, bar_length, thickness, is_glazing_bead, glazing_bead_style, min_glass_thickness, max_glass_thickness FROM public.maestro_perfiles ON CONFLICT (user_id, master_ref) DO NOTHING;
        INSERT INTO public.materiales_vidrios_usuario (user_id, master_ref, code, detail, price_per_m2)
        SELECT v_new_user_id, id, code, detail, price_per_m2 FROM public.maestro_vidrios ON CONFLICT (user_id, master_ref) DO NOTHING;
        INSERT INTO public.materiales_accesorios_usuario (user_id, master_ref, code, detail, unit_price)
        SELECT v_new_user_id, id, code, detail, unit_price FROM public.maestro_accesorios ON CONFLICT (user_id, master_ref) DO NOTHING;
        INSERT INTO public.recetas_usuario (user_id, master_ref, name, data)
        SELECT v_new_user_id, id, name, data FROM public.maestro_recetas ON CONFLICT (user_id, master_ref) DO NOTHING;
        INSERT INTO public.tratamientos_usuario (user_id, master_ref, name, price_per_kg, hex_color)
        SELECT v_new_user_id, id, name, price_per_kg, hex_color FROM public.maestro_tratamientos ON CONFLICT (user_id, master_ref) DO NOTHING;
        INSERT INTO public.paneles_usuario (user_id, master_ref, code, detail, price, unit)
        SELECT v_new_user_id, id, code, detail, price, unit FROM public.maestro_paneles ON CONFLICT (user_id, master_ref) DO NOTHING;
        INSERT INTO public.dvh_usuario (user_id, master_ref, type, detail, cost, thickness)
        SELECT v_new_user_id, id, type, detail, cost, thickness FROM public.maestro_dvh ON CONFLICT (user_id, master_ref) DO NOTHING;
    END IF;
    RETURN v_new_user_id;
END;
$$;`;

const BILLING_LABELS: Record<CrmAccount["billing_status"], string> = {
  al_dia: "Al día",
  por_vencer: "Por vencer",
  vencido: "Vencido",
  prueba: "Prueba",
  pausado: "Pausado",
  baja: "Baja",
};

const BILLING_COLORS: Record<CrmAccount["billing_status"], string> = {
  al_dia: "text-emerald-700",
  por_vencer: "text-amber-700",
  vencido: "text-rose-700",
  prueba: "text-sky-700",
  pausado: "text-slate-600",
  baja: "text-slate-400",
};

const NOTE_TYPE_LABELS: Record<CrmNote["note_type"], string> = {
  nota: "Nota",
  pago: "Pago",
  llamada: "Llamada",
  soporte: "Soporte",
  alta: "Alta",
  cambio_estado: "Estado",
};

const PRIORITY_LABELS: Record<CrmReminder["priority"], string> = {
  baja: "Baja",
  normal: "Normal",
  alta: "Alta",
  urgente: "Urgente",
};

const CATEGORY_LABELS: Record<CrmReminder["category"], string> = {
  cobro: "Cobro",
  seguimiento: "Seguimiento",
  soporte: "Soporte",
  alta: "Alta",
  renovacion: "Renovación",
};

const todayISODate = () => new Date().toISOString().split("T")[0];

const addMonthsISO = (baseDateStr: string, months = 1) => {
  const base = baseDateStr ? new Date(`${baseDateStr}T12:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return todayISODate();
  base.setMonth(base.getMonth() + months);
  return base.toISOString().split("T")[0];
};

const formatDateShort = (dateStr?: string | null) => {
  if (!dateStr) return "Sin fecha";
  const d = new Date(dateStr.includes("T") ? dateStr : `${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const formatDateTimeShort = (dateStr?: string | null) => {
  if (!dateStr) return "Sin fecha";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const toDatetimeLocalInput = (daysFromNow = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(10, 0, 0, 0);
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
};

const SuperAdminCRM: React.FC<SuperAdminCRMProps> = ({
  profiles,
  onRefreshProfiles,
  onPendingRemindersChange,
}) => {
  const [crmAccounts, setCrmAccounts] = useState<CrmAccount[]>([]);
  const [reminders, setReminders] = useState<CrmReminder[]>([]);
  const [notes, setNotes] = useState<CrmNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaError, setSchemaError] = useState<"table_missing" | "permission_denied" | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  // Navigation & Filters
  const [viewMode, setViewMode] = useState<"accounts" | "reminders">("accounts");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "al_dia" | "por_vencer" | "vencido" | "prueba" | "inactivo"
  >("all");
  const [reminderFilter, setReminderFilter] = useState<"overdue" | "today" | "upcoming" | "completed" | "all">("all");
  const [selectedAccountKey, setSelectedAccountKey] = useState<string | null>(null);

  // Editable Account Form
  const [draftAccount, setDraftAccount] = useState<CrmAccount | null>(null);
  const [savingAccount, setSavingAccount] = useState(false);
  const [togglingAccess, setTogglingAccess] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Inline Note Form
  const [newNoteType, setNewNoteType] = useState<CrmNote["note_type"]>("nota");
  const [newNoteAmount, setNewNoteAmount] = useState("");
  const [newNoteContent, setNewNoteContent] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  // Inline Reminder Form
  const [newRemTitle, setNewRemTitle] = useState("");
  const [newRemDueAt, setNewRemDueAt] = useState(toDatetimeLocalInput(1));
  const [newRemPriority, setNewRemPriority] = useState<CrmReminder["priority"]>("normal");
  const [newRemCategory, setNewRemCategory] = useState<CrmReminder["category"]>("cobro");
  const [newRemDesc, setNewRemDesc] = useState("");
  const [savingReminder, setSavingReminder] = useState(false);

  // New Account Modal ("Dar de Alta")
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createMode, setCreateMode] = useState<"with_login" | "prospect_only">("with_login");
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createCompany, setCreateCompany] = useState("");
  const [createContact, setCreateContact] = useState("");
  const [createPhone, setCreatePhone] = useState("");
  const [createCity, setCreateCity] = useState("");
  const [createPlan, setCreatePlan] = useState("Estándar");
  const [createAmount, setCreateAmount] = useState("0");
  const [createBillingStatus, setCreateBillingStatus] = useState<CrmAccount["billing_status"]>("al_dia");
  const [createDueDate, setCreateDueDate] = useState(addMonthsISO(todayISODate(), 1));
  const [createDeviceLimit, setCreateDeviceLimit] = useState("2");
  const [createActive, setCreateActive] = useState(true);
  const [createCloneMasters, setCreateCloneMasters] = useState(true);
  const [createNotesSummary, setCreateNotesSummary] = useState("");
  const [createInitialReminder, setCreateInitialReminder] = useState(true);
  const [createReminderDays, setCreateReminderDays] = useState("7");
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchCrmData = async () => {
    setLoading(true);
    setSchemaError(null);

    const [accRes, remRes, noteRes] = await Promise.all([
      supabase.from("crm_cuentas").select("*").order("updated_at", { ascending: false }).limit(5000),
      supabase.from("crm_recordatorios").select("*").order("due_at", { ascending: true }).limit(5000),
      supabase.from("crm_notas").select("*").order("created_at", { ascending: false }).limit(5000),
    ]);

    const firstErr = accRes.error || remRes.error || noteRes.error;
    if (firstErr) {
      if (firstErr.code === "42P01" || firstErr.code === "PGRST205") {
        setSchemaError("table_missing");
      } else if (firstErr.code === "42501") {
        setSchemaError("permission_denied");
      } else {
        setActionBanner({ type: "err", text: firstErr.message || "Error al cargar datos del CRM." });
      }
      setLoading(false);
      return;
    }

    setCrmAccounts(accRes.data || []);
    setReminders(remRes.data || []);
    setNotes(noteRes.data || []);
    setLoading(false);
  };

  useEffect(() => {
    fetchCrmData();
  }, []);

  // Merge perfiles_usuarios with crm_cuentas so every account appears cleanly
  const mergedAccounts: MergedAccountRow[] = useMemo(() => {
    const crmByUserId = new Map<string, CrmAccount>();
    const crmByEmail = new Map<string, CrmAccount>();
    const standaloneCrm: CrmAccount[] = [];

    crmAccounts.forEach((acc) => {
      if (acc.user_id) {
        crmByUserId.set(acc.user_id, acc);
      } else {
        standaloneCrm.push(acc);
      }
      if (acc.email) {
        crmByEmail.set(acc.email.toLowerCase(), acc);
      }
    });

    const rows: MergedAccountRow[] = [];

    profiles.forEach((p) => {
      if (p.role === "super_admin") return;
      const existing = crmByUserId.get(p.id) || crmByEmail.get((p.email || "").toLowerCase());
      const defaultStart = p.created_at ? p.created_at.split("T")[0] : todayISODate();
      const crmRecord: CrmAccount = existing || {
        id: "",
        user_id: p.id,
        email: p.email,
        company_name: "",
        contact_name: "",
        phone: "",
        city: "",
        plan_name: "Estándar",
        monthly_amount: 0,
        billing_status: p.is_active ? "al_dia" : "pausado",
        start_date: defaultStart,
        next_due_date: "",
        last_payment_date: "",
        notes_summary: "",
      };

      rows.push({
        key: p.id,
        userId: p.id,
        crmId: existing?.id || null,
        email: p.email,
        isRegisteredUser: true,
        isActiveAccess: Boolean(p.is_active),
        role: p.role,
        deviceLimit: p.limite_dispositivos || 2,
        profileCreatedAt: p.created_at,
        quotesCount: p.quotes_count || 0,
        recipesCount: p.recipes_count || 0,
        crm: crmRecord,
      });
    });

    standaloneCrm.forEach((acc) => {
      const linkedProfile = profiles.find((p) => p.email.toLowerCase() === (acc.email || "").toLowerCase());
      if (linkedProfile) return;
      rows.push({
        key: `crm-${acc.id}`,
        userId: null,
        crmId: acc.id,
        email: acc.email,
        isRegisteredUser: false,
        isActiveAccess: false,
        role: "prospecto",
        deviceLimit: 0,
        profileCreatedAt: acc.created_at,
        quotesCount: 0,
        recipesCount: 0,
        crm: acc,
      });
    });

    return rows;
  }, [profiles, crmAccounts]);

  // Select first account automatically when list populates
  useEffect(() => {
    if (mergedAccounts.length === 0) {
      setSelectedAccountKey(null);
      setDraftAccount(null);
      return;
    }
    const stillExists = mergedAccounts.find((a) => a.key === selectedAccountKey);
    const target = stillExists || mergedAccounts[0];
    if (target.key !== selectedAccountKey) {
      setSelectedAccountKey(target.key);
    }
  }, [mergedAccounts, selectedAccountKey]);

  const selectedAccount = useMemo(
    () => mergedAccounts.find((a) => a.key === selectedAccountKey) || null,
    [mergedAccounts, selectedAccountKey],
  );

  useEffect(() => {
    if (selectedAccount) {
      setDraftAccount({ ...selectedAccount.crm });
    } else {
      setDraftAccount(null);
    }
  }, [selectedAccount]);

  // Notify parent tab badge with urgent/overdue/today reminders
  const reminderStats = useMemo(() => {
    const now = new Date();
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    let overdue = 0;
    let dueToday = 0;
    let totalPending = 0;

    reminders.forEach((r) => {
      if (r.is_completed) return;
      totalPending++;
      const d = new Date(r.due_at);
      if (d < now) overdue++;
      else if (d <= endOfToday) dueToday++;
    });

    return { overdue, dueToday, totalPending };
  }, [reminders]);

  useEffect(() => {
    if (onPendingRemindersChange) {
      onPendingRemindersChange(reminderStats.overdue + reminderStats.dueToday);
    }
  }, [reminderStats, onPendingRemindersChange]);

  const kpiSummary = useMemo(() => {
    const activeAccounts = mergedAccounts.filter((a) => a.isActiveAccess).length;
    const overdueOrSoon = mergedAccounts.filter(
      (a) => a.crm.billing_status === "vencido" || a.crm.billing_status === "por_vencer",
    ).length;
    const estimatedMrr = mergedAccounts.reduce((acc, a) => {
      if (a.crm.billing_status === "baja" || a.crm.billing_status === "pausado") return acc;
      return acc + (Number(a.crm.monthly_amount) || 0);
    }, 0);
    return {
      activeAccounts,
      totalAccounts: mergedAccounts.length,
      overdueOrSoon,
      estimatedMrr,
    };
  }, [mergedAccounts]);

  const filteredAccounts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return mergedAccounts.filter((acc) => {
      if (statusFilter === "inactivo" && acc.isActiveAccess) return false;
      if (
        statusFilter !== "all" &&
        statusFilter !== "inactivo" &&
        acc.crm.billing_status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        acc.email.toLowerCase().includes(q) ||
        (acc.crm.company_name || "").toLowerCase().includes(q) ||
        (acc.crm.contact_name || "").toLowerCase().includes(q) ||
        (acc.crm.phone || "").toLowerCase().includes(q) ||
        (acc.crm.city || "").toLowerCase().includes(q)
      );
    });
  }, [mergedAccounts, searchTerm, statusFilter]);

  // Ensure a crm_cuentas row exists in DB before inserting notes or reminders
  const ensureCrmAccountRecord = async (acc: MergedAccountRow, overrideFields?: Partial<CrmAccount>): Promise<CrmAccount> => {
    const payload = {
      user_id: acc.userId,
      email: overrideFields?.email ?? acc.email,
      company_name: overrideFields?.company_name ?? acc.crm.company_name ?? "",
      contact_name: overrideFields?.contact_name ?? acc.crm.contact_name ?? "",
      phone: overrideFields?.phone ?? acc.crm.phone ?? "",
      city: overrideFields?.city ?? acc.crm.city ?? "",
      plan_name: overrideFields?.plan_name ?? acc.crm.plan_name ?? "Estándar",
      monthly_amount: Number(overrideFields?.monthly_amount ?? acc.crm.monthly_amount ?? 0) || 0,
      billing_status: overrideFields?.billing_status ?? acc.crm.billing_status ?? "al_dia",
      start_date: overrideFields?.start_date || acc.crm.start_date || todayISODate(),
      next_due_date: (overrideFields?.next_due_date ?? acc.crm.next_due_date) || null,
      last_payment_date: (overrideFields?.last_payment_date ?? acc.crm.last_payment_date) || null,
      notes_summary: overrideFields?.notes_summary ?? acc.crm.notes_summary ?? "",
      updated_at: new Date().toISOString(),
    };

    if (acc.crmId) {
      const { data, error } = await supabase
        .from("crm_cuentas")
        .update(payload)
        .eq("id", acc.crmId)
        .select("*")
        .single();
      if (error) throw error;
      setCrmAccounts((prev) => prev.map((c) => (c.id === data.id ? data : c)));
      return data;
    }

    const { data, error } = await supabase
      .from("crm_cuentas")
      .insert([payload])
      .select("*")
      .single();
    if (error) throw error;
    setCrmAccounts((prev) => [data, ...prev]);
    return data;
  };

  const handleSaveDraftAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || !draftAccount) return;
    setSavingAccount(true);
    setActionBanner(null);
    try {
      const saved = await ensureCrmAccountRecord(selectedAccount, draftAccount);
      setDraftAccount({ ...saved });
      setActionBanner({ type: "ok", text: "Ficha de cuenta guardada." });
    } catch (err: any) {
      setActionBanner({ type: "err", text: err?.message || "No se pudo guardar la ficha." });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleQuickPayment = async () => {
    if (!selectedAccount || !draftAccount) return;
    const amount = Number(draftAccount.monthly_amount) || 0;
    const today = todayISODate();
    const baseDue = draftAccount.next_due_date && draftAccount.next_due_date >= today
      ? draftAccount.next_due_date
      : today;
    const nextDue = addMonthsISO(baseDue, 1);

    setSavingAccount(true);
    setActionBanner(null);
    try {
      const savedAcc = await ensureCrmAccountRecord(selectedAccount, {
        ...draftAccount,
        billing_status: "al_dia",
        last_payment_date: today,
        next_due_date: nextDue,
      });

      const { data: noteData, error: noteErr } = await supabase
        .from("crm_notas")
        .insert([
          {
            account_id: savedAcc.id,
            user_id: selectedAccount.userId,
            note_type: "pago",
            amount: amount > 0 ? amount : null,
            content: `Pago registrado (${savedAcc.plan_name}). Próximo vencimiento: ${formatDateShort(nextDue)}.`,
          },
        ])
        .select("*")
        .single();

      if (noteErr) throw noteErr;
      if (noteData) setNotes((prev) => [noteData, ...prev]);
      setDraftAccount({ ...savedAcc });
      setActionBanner({
        type: "ok",
        text: `Pago registrado. Nuevo vencimiento: ${formatDateShort(nextDue)}.`,
      });
    } catch (err: any) {
      setActionBanner({ type: "err", text: err?.message || "Error al registrar pago." });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleToggleAccountAccess = async () => {
    if (!selectedAccount || !selectedAccount.userId) return;
    const nextActive = !selectedAccount.isActiveAccess;
    setTogglingAccess(true);
    setActionBanner(null);
    try {
      const { error } = await supabase
        .from("perfiles_usuarios")
        .update({ is_active: nextActive })
        .eq("id", selectedAccount.userId);
      if (error) throw error;

      const savedAcc = await ensureCrmAccountRecord(selectedAccount, draftAccount || undefined);
      const { data: noteRow } = await supabase
        .from("crm_notas")
        .insert([
          {
            account_id: savedAcc.id,
            user_id: selectedAccount.userId,
            note_type: "cambio_estado",
            content: nextActive
              ? "Acceso activado manualmente desde CRM."
              : "Acceso suspendido manualmente desde CRM.",
          },
        ])
        .select("*")
        .single();

      if (noteRow) setNotes((prev) => [noteRow, ...prev]);
      await onRefreshProfiles();
      setActionBanner({
        type: "ok",
        text: nextActive ? "Cuenta activada." : "Cuenta suspendida.",
      });
    } catch (err: any) {
      setActionBanner({ type: "err", text: err?.message || "Error al cambiar estado de acceso." });
    } finally {
      setTogglingAccess(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || !newNoteContent.trim()) return;
    setSavingNote(true);
    setActionBanner(null);
    try {
      const savedAcc = await ensureCrmAccountRecord(selectedAccount, draftAccount || undefined);
      const parsedAmount = newNoteAmount.trim() ? Number(newNoteAmount.replace(",", ".")) : null;

      const { data, error } = await supabase
        .from("crm_notas")
        .insert([
          {
            account_id: savedAcc.id,
            user_id: selectedAccount.userId,
            note_type: newNoteType,
            amount: Number.isFinite(parsedAmount as number) ? parsedAmount : null,
            content: newNoteContent.trim(),
          },
        ])
        .select("*")
        .single();

      if (error) throw error;
      if (data) setNotes((prev) => [data, ...prev]);
      setNewNoteContent("");
      setNewNoteAmount("");
    } catch (err: any) {
      setActionBanner({ type: "err", text: err?.message || "No se pudo guardar la nota." });
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    const { error } = await supabase.from("crm_notas").delete().eq("id", noteId);
    if (!error) {
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    }
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || !newRemTitle.trim() || !newRemDueAt) return;
    setSavingReminder(true);
    setActionBanner(null);
    try {
      const savedAcc = await ensureCrmAccountRecord(selectedAccount, draftAccount || undefined);
      const { data, error } = await supabase
        .from("crm_recordatorios")
        .insert([
          {
            account_id: savedAcc.id,
            user_id: selectedAccount.userId,
            account_email: selectedAccount.email,
            title: newRemTitle.trim(),
            description: newRemDesc.trim(),
            due_at: new Date(newRemDueAt).toISOString(),
            priority: newRemPriority,
            category: newRemCategory,
            is_completed: false,
          },
        ])
        .select("*")
        .single();

      if (error) throw error;
      if (data) {
        setReminders((prev) =>
          [...prev, data].sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime()),
        );
      }
      setNewRemTitle("");
      setNewRemDesc("");
      setNewRemDueAt(toDatetimeLocalInput(1));
    } catch (err: any) {
      setActionBanner({ type: "err", text: err?.message || "Error al crear recordatorio." });
    } finally {
      setSavingReminder(false);
    }
  };

  const handleToggleReminder = async (rem: CrmReminder) => {
    const nextState = !rem.is_completed;
    const { data, error } = await supabase
      .from("crm_recordatorios")
      .update({
        is_completed: nextState,
        completed_at: nextState ? new Date().toISOString() : null,
      })
      .eq("id", rem.id)
      .select("*")
      .single();

    if (!error && data) {
      setReminders((prev) => prev.map((r) => (r.id === data.id ? data : r)));
    }
  };

  const handleDeleteReminder = async (remId: string) => {
    const { error } = await supabase.from("crm_recordatorios").delete().eq("id", remId);
    if (!error) {
      setReminders((prev) => prev.filter((r) => r.id !== remId));
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const cleanEmail = createEmail.trim().toLowerCase();

    if (!cleanEmail || !cleanEmail.includes("@")) {
      setCreateError("Ingresa un email válido.");
      return;
    }

    if (createMode === "with_login" && createPassword.length < 6) {
      setCreateError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    setIsCreatingAccount(true);
    try {
      let createdUserId: string | null = null;

      if (createMode === "with_login") {
        const { data: rpcUserId, error: rpcErr } = await supabase.rpc("create_user_by_admin", {
          target_email: cleanEmail,
          target_password: createPassword,
          target_active: createActive,
          target_device_limit: Math.max(1, parseInt(createDeviceLimit, 10) || 2),
          clone_masters: createCloneMasters,
        });

        if (rpcErr) {
          if (rpcErr.code === "42883" || rpcErr.code === "PGRST202") {
            throw new Error(
              "Falta instalar la función SQL create_user_by_admin en Supabase (ejecuta crm_schema.sql en el SQL Editor).",
            );
          }
          throw rpcErr;
        }
        createdUserId = rpcUserId as string;
      }

      const { data: crmRow, error: crmErr } = await supabase
        .from("crm_cuentas")
        .insert([
          {
            user_id: createdUserId,
            email: cleanEmail,
            company_name: createCompany.trim(),
            contact_name: createContact.trim(),
            phone: createPhone.trim(),
            city: createCity.trim(),
            plan_name: createPlan.trim() || "Estándar",
            monthly_amount: Number(createAmount.replace(",", ".")) || 0,
            billing_status: createBillingStatus,
            start_date: todayISODate(),
            next_due_date: createDueDate || null,
            notes_summary: createNotesSummary.trim(),
          },
        ])
        .select("*")
        .single();

      if (crmErr) throw crmErr;

      // Initial log entry
      const { data: noteRow } = await supabase
        .from("crm_notas")
        .insert([
          {
            account_id: crmRow.id,
            user_id: createdUserId,
            note_type: "alta",
            content:
              createMode === "with_login"
                ? `Alta completa creada desde CRM (Plan ${crmRow.plan_name}, ${createActive ? "Acceso Activo" : "Acceso Inactivo"}).`
                : `Prospecto registrado en CRM sin credenciales aún (Plan ${crmRow.plan_name}).`,
          },
        ])
        .select("*")
        .single();

      if (noteRow) setNotes((prev) => [noteRow, ...prev]);

      if (createInitialReminder) {
        const days = Math.max(1, parseInt(createReminderDays, 10) || 7);
        const dueAt = new Date();
        dueAt.setDate(dueAt.getDate() + days);
        dueAt.setHours(10, 0, 0, 0);

        const { data: remRow } = await supabase
          .from("crm_recordatorios")
          .insert([
            {
              account_id: crmRow.id,
              user_id: createdUserId,
              account_email: cleanEmail,
              title: `Seguimiento post-alta: ${createCompany.trim() || cleanEmail}`,
              description: "Verificar configuración inicial, precios y uso del cotizador.",
              due_at: dueAt.toISOString(),
              priority: "normal",
              category: "seguimiento",
              is_completed: false,
            },
          ])
          .select("*")
          .single();

        if (remRow) {
          setReminders((prev) =>
            [...prev, remRow].sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime()),
          );
        }
      }

      setCrmAccounts((prev) => [crmRow, ...prev]);
      await onRefreshProfiles();
      setSelectedAccountKey(createdUserId || `crm-${crmRow.id}`);
      setShowCreateModal(false);
      setCreateEmail("");
      setCreatePassword("");
      setCreateCompany("");
      setCreateContact("");
      setCreatePhone("");
      setCreateCity("");
      setCreateAmount("0");
      setCreateNotesSummary("");
      setActionBanner({
        type: "ok",
        text:
          createMode === "with_login"
            ? `Cuenta ${cleanEmail} dada de alta con acceso inmediato.`
            : `Prospecto ${cleanEmail} registrado en el CRM.`,
      });
    } catch (err: any) {
      setCreateError(err?.message || "No se pudo crear la cuenta.");
    } finally {
      setIsCreatingAccount(false);
    }
  };

  const accountReminders = useMemo(() => {
    if (!selectedAccount) return [];
    return reminders.filter(
      (r) =>
        (selectedAccount.crmId && r.account_id === selectedAccount.crmId) ||
        (selectedAccount.userId && r.user_id === selectedAccount.userId),
    );
  }, [reminders, selectedAccount]);

  const accountNotes = useMemo(() => {
    if (!selectedAccount) return [];
    return notes.filter(
      (n) =>
        (selectedAccount.crmId && n.account_id === selectedAccount.crmId) ||
        (selectedAccount.userId && n.user_id === selectedAccount.userId),
    );
  }, [notes, selectedAccount]);

  const filteredGlobalReminders = useMemo(() => {
    const now = new Date();
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    return reminders.filter((r) => {
      const due = new Date(r.due_at);
      if (reminderFilter === "completed") return r.is_completed;
      if (reminderFilter === "overdue") return !r.is_completed && due < now;
      if (reminderFilter === "today") return !r.is_completed && due >= now && due <= endOfToday;
      if (reminderFilter === "upcoming") return !r.is_completed && due > endOfToday;
      return true;
    });
  }, [reminders, reminderFilter]);

  if (schemaError) {
    return (
      <div className="bg-amber-50 border border-amber-200 p-6 rounded-2xl space-y-4">
        <div className="flex items-center gap-2 text-amber-800 font-bold">
          <AlertTriangle size={20} />
          {schemaError === "permission_denied"
            ? "Permisos RLS pendientes para el módulo CRM"
            : "Configurar tablas del CRM en Supabase"}
        </div>
        <p className="text-sm text-amber-800">
          Para activar la gestión comercial de cuentas, bitácora, recordatorios y alta directa de usuarios sin afectar la app de los clientes, ejecuta este script en Supabase -&gt; SQL Editor (también guardado en <code>crm_schema.sql</code>):
        </p>
        <pre className="bg-slate-900 text-emerald-400 p-4 rounded-xl text-xs overflow-x-auto max-h-72 font-mono">
          {CRM_SCHEMA_SQL}
        </pre>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(CRM_SCHEMA_SQL);
              setCopiedSql(true);
              setTimeout(() => setCopiedSql(false), 2500);
            }}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2"
          >
            {copiedSql ? <Check size={14} /> : <Copy size={14} />}
            {copiedSql ? "Copiado" : "Copiar SQL completo"}
          </button>
          <button
            type="button"
            onClick={fetchCrmData}
            className="bg-amber-200 hover:bg-amber-300 text-amber-900 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider"
          >
            Ya ejecuté el SQL, reintentar
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="animate-spin text-sky-600" size={28} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border border-slate-200 rounded-2xl bg-slate-50/70 p-4">
        <div className="px-2">
          <p className="text-xs font-medium text-slate-500">Cuentas Activas</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {kpiSummary.activeAccounts}{" "}
            <span className="text-sm font-medium text-slate-400">/ {kpiSummary.totalAccounts}</span>
          </p>
        </div>
        <div className="px-2 border-l border-slate-200">
          <p className="text-xs font-medium text-slate-500">Por Vencer / Vencidas</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${kpiSummary.overdueOrSoon > 0 ? "text-amber-600" : "text-slate-900"}`}>
            {kpiSummary.overdueOrSoon}
          </p>
        </div>
        <div className="px-2 lg:border-l border-slate-200">
          <p className="text-xs font-medium text-slate-500">Recordatorios Pendientes</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${reminderStats.overdue > 0 ? "text-rose-600" : "text-slate-900"}`}>
            {reminderStats.totalPending}
            {(reminderStats.overdue > 0 || reminderStats.dueToday > 0) && (
              <span className="text-xs font-semibold text-rose-600 ml-2">
                ({reminderStats.overdue} venc. · {reminderStats.dueToday} hoy)
              </span>
            )}
          </p>
        </div>
        <div className="px-2 border-l border-slate-200">
          <p className="text-xs font-medium text-slate-500">Abono Mensual Estimado</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            ${kpiSummary.estimatedMrr.toLocaleString("es-AR", { maximumFractionDigits: 0 })}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode("accounts")}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                viewMode === "accounts" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Directorio de Cuentas ({mergedAccounts.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("reminders")}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 ${
                viewMode === "reminders" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Bell size={13} />
              Agenda de Recordatorios ({reminderStats.totalPending})
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              fetchCrmData();
              onRefreshProfiles();
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw size={13} /> Actualizar
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setShowCreateModal(true);
          }}
          className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 shadow-sm transition-colors"
        >
          <UserPlus size={15} /> Dar de Alta Cuenta
        </button>
      </div>

      {actionBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            actionBanner.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{actionBanner.text}</span>
          <button type="button" onClick={() => setActionBanner(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {viewMode === "reminders" ? (
        <div className="border border-slate-200 rounded-2xl bg-white overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "overdue", label: `Vencidos (${reminderStats.overdue})` },
                  { id: "today", label: `Hoy (${reminderStats.dueToday})` },
                  { id: "upcoming", label: "Próximos" },
                  { id: "completed", label: "Completados" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReminderFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    reminderFilter === tab.id
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredGlobalReminders.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No hay recordatorios en esta vista.
              </div>
            ) : (
              filteredGlobalReminders.map((rem) => {
                const isOverdue = !rem.is_completed && new Date(rem.due_at) < new Date();
                const linkedAcc = mergedAccounts.find(
                  (a) =>
                    (rem.account_id && a.crmId === rem.account_id) ||
                    (rem.user_id && a.userId === rem.user_id),
                );
                return (
                  <div
                    key={rem.id}
                    className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 ${
                      rem.is_completed ? "opacity-60" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={rem.is_completed}
                        onChange={() => handleToggleReminder(rem)}
                        className="mt-1 w-4 h-4 rounded text-sky-600 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <p className={`text-sm font-semibold text-slate-900 ${rem.is_completed ? "line-through" : ""}`}>
                          {rem.title}
                        </p>
                        {rem.description && (
                          <p className="text-xs text-slate-600 mt-0.5">{rem.description}</p>
                        )}
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 tabular-nums">
                          <span className={isOverdue ? "text-rose-600 font-semibold" : ""}>
                            {isOverdue ? "Vencido · " : ""}
                            {formatDateTimeShort(rem.due_at)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{linkedAcc?.crm.company_name || rem.account_email || "Cuenta"}</span>
                          <span aria-hidden="true">·</span>
                          <span>{CATEGORY_LABELS[rem.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span className={rem.priority === "urgente" || rem.priority === "alta" ? "text-rose-600 font-semibold" : ""}>
                            Prioridad {PRIORITY_LABELS[rem.priority]}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {linkedAcc && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAccountKey(linkedAcc.key);
                            setViewMode("accounts");
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          Abrir ficha
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteReminder(rem.id)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Eliminar recordatorio"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Account Directory */}
          <div className="lg:col-span-5 border border-slate-200 rounded-2xl bg-white overflow-hidden">
            <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar taller, email, contacto o teléfono..."
                  className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: "all", label: "Todas" },
                    { id: "al_dia", label: "Al día" },
                    { id: "por_vencer", label: "Por vencer" },
                    { id: "vencido", label: "Vencidas" },
                    { id: "prueba", label: "Prueba" },
                    { id: "inactivo", label: "Sin acceso" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      statusFilter === f.id
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {filteredAccounts.length === 0 ? (
                <div className="py-12 px-4 text-center text-sm text-slate-500">
                  No se encontraron cuentas con ese filtro.
                </div>
              ) : (
                filteredAccounts.map((acc) => {
                  const isSelected = acc.key === selectedAccountKey;
                  const pendingRemCount = reminders.filter(
                    (r) =>
                      !r.is_completed &&
                      ((acc.crmId && r.account_id === acc.crmId) ||
                        (acc.userId && r.user_id === acc.userId)),
                  ).length;

                  return (
                    <button
                      key={acc.key}
                      type="button"
                      onClick={() => {
                        setActionBanner(null);
                        setSelectedAccountKey(acc.key);
                      }}
                      className={`w-full text-left px-4 py-3 transition-colors ${
                        isSelected ? "bg-sky-50/70" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {acc.crm.company_name || acc.email}
                        </span>
                        <span className={`text-xs font-semibold shrink-0 ${BILLING_COLORS[acc.crm.billing_status]}`}>
                          {BILLING_LABELS[acc.crm.billing_status]}
                        </span>
                      </div>
                      {acc.crm.company_name && (
                        <p className="text-xs text-slate-500 truncate">{acc.email}</p>
                      )}
                      <div className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 tabular-nums">
                        <span>{acc.crm.plan_name || "Estándar"}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          ${Number(acc.crm.monthly_amount || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })}/mes
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {acc.isRegisteredUser
                            ? acc.isActiveAccess
                              ? "Acceso activo"
                              : "Acceso pausado"
                            : "Prospecto sin login"}
                        </span>
                        {pendingRemCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-semibold">
                              {pendingRemCount} recordat.
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Account Dossier, Reminders & Log */}
          <div className="lg:col-span-7 border border-slate-200 rounded-2xl bg-white p-5 space-y-6">
            {!selectedAccount || !draftAccount ? (
              <div className="py-16 text-center text-sm text-slate-500">
                Selecciona una cuenta de la lista o da de alta una nueva para administrar su ficha, recordatorios y registro.
              </div>
            ) : (
              <>
                {/* Dossier Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      {draftAccount.company_name || selectedAccount.email}
                    </h3>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 tabular-nums">
                      <span>{selectedAccount.email}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {selectedAccount.isRegisteredUser
                          ? `${selectedAccount.quotesCount} obras · ${selectedAccount.recipesCount} recetas · Límite ${selectedAccount.deviceLimit} disp.`
                          : "Prospecto sin usuario de acceso"}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleQuickPayment}
                      disabled={savingAccount}
                      className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <CreditCard size={14} /> Registrar Pago (+1 mes)
                    </button>
                    {selectedAccount.isRegisteredUser && (
                      <button
                        type="button"
                        onClick={handleToggleAccountAccess}
                        disabled={togglingAccess}
                        className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap border ${
                          selectedAccount.isActiveAccess
                            ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                            : "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100"
                        }`}
                      >
                        {togglingAccess ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : selectedAccount.isActiveAccess ? (
                          <>
                            <UserX size={14} /> Suspender Acceso
                          </>
                        ) : (
                          <>
                            <UserCheck size={14} /> Activar Acceso
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Ficha de la Cuenta */}
                <form onSubmit={handleSaveDraftAccount} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-slate-900">Ficha de la Cuenta</h4>
                    <button
                      type="submit"
                      disabled={savingAccount}
                      className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {savingAccount ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                      Guardar Ficha
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Taller / Empresa
                      </label>
                      <input
                        type="text"
                        value={draftAccount.company_name || ""}
                        onChange={(e) =>
                          setDraftAccount((p) => (p ? { ...p, company_name: e.target.value } : p))
                        }
                        placeholder="Ej. Aberturas del Sur"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Nombre de Contacto
                      </label>
                      <input
                        type="text"
                        value={draftAccount.contact_name || ""}
                        onChange={(e) =>
                          setDraftAccount((p) => (p ? { ...p, contact_name: e.target.value } : p))
                        }
                        placeholder="Ej. Juan Pérez"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                        <Phone size={12} /> Teléfono / WhatsApp
                      </label>
                      <input
                        type="text"
                        value={draftAccount.phone || ""}
                        onChange={(e) =>
                          setDraftAccount((p) => (p ? { ...p, phone: e.target.value } : p))
                        }
                        placeholder="Ej. +54 9 11 ..."
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                        <MapPin size={12} /> Localidad / Provincia
                      </label>
                      <input
                        type="text"
                        value={draftAccount.city || ""}
                        onChange={(e) =>
                          setDraftAccount((p) => (p ? { ...p, city: e.target.value } : p))
                        }
                        placeholder="Ej. Córdoba"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Plan Contratado
                      </label>
                      <input
                        type="text"
                        value={draftAccount.plan_name || ""}
                        onChange={(e) =>
                          setDraftAccount((p) => (p ? { ...p, plan_name: e.target.value } : p))
                        }
                        placeholder="Ej. Estándar / Full + Web"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Abono Mensual ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={draftAccount.monthly_amount ?? 0}
                        onChange={(e) =>
                          setDraftAccount((p) =>
                            p ? { ...p, monthly_amount: parseFloat(e.target.value) || 0 } : p,
                          )
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Estado Comercial
                      </label>
                      <select
                        value={draftAccount.billing_status}
                        onChange={(e) =>
                          setDraftAccount((p) =>
                            p
                              ? {
                                  ...p,
                                  billing_status: e.target.value as CrmAccount["billing_status"],
                                }
                              : p,
                          )
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      >
                        <option value="al_dia">Al día</option>
                        <option value="por_vencer">Por vencer</option>
                        <option value="vencido">Vencido</option>
                        <option value="prueba">En prueba</option>
                        <option value="pausado">Pausado</option>
                        <option value="baja">Baja</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                        <Calendar size={12} /> Próximo Vencimiento
                      </label>
                      <input
                        type="date"
                        value={draftAccount.next_due_date || ""}
                        onChange={(e) =>
                          setDraftAccount((p) =>
                            p ? { ...p, next_due_date: e.target.value } : p,
                          )
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Fecha de Alta
                      </label>
                      <input
                        type="date"
                        value={draftAccount.start_date || ""}
                        onChange={(e) =>
                          setDraftAccount((p) => (p ? { ...p, start_date: e.target.value } : p))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Último Pago
                      </label>
                      <input
                        type="date"
                        value={draftAccount.last_payment_date || ""}
                        onChange={(e) =>
                          setDraftAccount((p) =>
                            p ? { ...p, last_payment_date: e.target.value } : p,
                          )
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Observaciones Fijas de la Cuenta
                    </label>
                    <textarea
                      rows={2}
                      value={draftAccount.notes_summary || ""}
                      onChange={(e) =>
                        setDraftAccount((p) => (p ? { ...p, notes_summary: e.target.value } : p))
                      }
                      placeholder="Acuerdos comerciales, líneas que utiliza, detalles de facturación..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </form>

                {/* Recordatorios de la Cuenta */}
                <div className="pt-5 border-t border-slate-200 space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Bell size={15} className="text-amber-600" /> Recordatorios de esta Cuenta
                  </h4>

                  <form onSubmit={handleAddReminder} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={newRemTitle}
                      onChange={(e) => setNewRemTitle(e.target.value)}
                      placeholder="Ej. Llamar por renovación o cobro..."
                      className="sm:col-span-5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <input
                      type="datetime-local"
                      value={newRemDueAt}
                      onChange={(e) => setNewRemDueAt(e.target.value)}
                      className="sm:col-span-4 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <select
                      value={newRemCategory}
                      onChange={(e) => setNewRemCategory(e.target.value as CrmReminder["category"])}
                      className="sm:col-span-3 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    >
                      <option value="cobro">Cobro</option>
                      <option value="seguimiento">Seguimiento</option>
                      <option value="soporte">Soporte</option>
                      <option value="renovacion">Renovación</option>
                      <option value="alta">Alta</option>
                    </select>
                    <input
                      type="text"
                      value={newRemDesc}
                      onChange={(e) => setNewRemDesc(e.target.value)}
                      placeholder="Detalle adicional (opcional)..."
                      className="sm:col-span-7 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <select
                      value={newRemPriority}
                      onChange={(e) => setNewRemPriority(e.target.value as CrmReminder["priority"])}
                      className="sm:col-span-3 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    >
                      <option value="baja">Prioridad Baja</option>
                      <option value="normal">Prioridad Normal</option>
                      <option value="alta">Prioridad Alta</option>
                      <option value="urgente">Urgente</option>
                    </select>
                    <button
                      type="submit"
                      disabled={savingReminder || !newRemTitle.trim()}
                      className="sm:col-span-2 px-3 py-2 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      {savingReminder ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                      Agendar
                    </button>
                  </form>

                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
                    {accountReminders.length === 0 ? (
                      <p className="py-4 px-3 text-xs text-slate-500">Sin recordatorios agendados para esta cuenta.</p>
                    ) : (
                      accountReminders.map((rem) => {
                        const isOverdue = !rem.is_completed && new Date(rem.due_at) < new Date();
                        return (
                          <div key={rem.id} className="px-3 py-2.5 flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={rem.is_completed}
                                onChange={() => handleToggleReminder(rem)}
                                className="mt-0.5 w-4 h-4 rounded text-sky-600 cursor-pointer"
                              />
                              <div className="min-w-0">
                                <p className={`text-xs font-semibold text-slate-900 ${rem.is_completed ? "line-through text-slate-400" : ""}`}>
                                  {rem.title}
                                </p>
                                {rem.description && <p className="text-xs text-slate-500">{rem.description}</p>}
                                <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-x-2 tabular-nums">
                                  <span className={isOverdue ? "text-rose-600 font-semibold" : ""}>
                                    {formatDateTimeShort(rem.due_at)}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{CATEGORY_LABELS[rem.category]}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{PRIORITY_LABELS[rem.priority]}</span>
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteReminder(rem.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                              title="Eliminar"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Bitácora / Registro Histórico */}
                <div className="pt-5 border-t border-slate-200 space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <FileText size={15} className="text-sky-600" /> Registro e Historial de la Cuenta
                  </h4>

                  <form onSubmit={handleAddNote} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      value={newNoteType}
                      onChange={(e) => setNewNoteType(e.target.value as CrmNote["note_type"])}
                      className="sm:col-span-3 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    >
                      <option value="nota">Nota</option>
                      <option value="llamada">Llamada</option>
                      <option value="soporte">Soporte</option>
                      <option value="pago">Pago</option>
                      <option value="alta">Alta</option>
                    </select>
                    {newNoteType === "pago" && (
                      <input
                        type="number"
                        step="0.01"
                        value={newNoteAmount}
                        onChange={(e) => setNewNoteAmount(e.target.value)}
                        placeholder="Monto $"
                        className="sm:col-span-2 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    )}
                    <input
                      type="text"
                      value={newNoteContent}
                      onChange={(e) => setNewNoteContent(e.target.value)}
                      placeholder="Registrar evento, llamada, acuerdo o pago..."
                      className={`${newNoteType === "pago" ? "sm:col-span-5" : "sm:col-span-7"} px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500`}
                    />
                    <button
                      type="submit"
                      disabled={savingNote || !newNoteContent.trim()}
                      className="sm:col-span-2 px-3 py-2 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      {savingNote ? <Loader2 size={13} className="animate-spin" /> : <MessageSquarePlus size={13} />}
                      Registrar
                    </button>
                  </form>

                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl max-h-64 overflow-y-auto">
                    {accountNotes.length === 0 ? (
                      <p className="py-4 px-3 text-xs text-slate-500">Todavía no hay registros en la bitácora de esta cuenta.</p>
                    ) : (
                      accountNotes.map((note) => (
                        <div key={note.id} className="px-3 py-2.5 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 tabular-nums">
                              <span className="font-semibold text-slate-700">
                                {NOTE_TYPE_LABELS[note.note_type]}
                              </span>
                              {note.amount !== null && note.amount !== undefined && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-emerald-700">
                                    ${Number(note.amount).toLocaleString("es-AR")}
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock size={10} /> {formatDateTimeShort(note.created_at)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-800 mt-0.5 whitespace-pre-wrap">{note.content}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteNote(note.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg shrink-0"
                            title="Eliminar registro"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal Alta de Cuenta */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm">
          <div className="bg-white w-full max-w-xl rounded-2xl p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <UserPlus size={18} className="text-sky-600" /> Dar de Alta Nueva Cuenta
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateAccount} className="space-y-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setCreateMode("with_login")}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                    createMode === "with_login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                  }`}
                >
                  Cuenta con Acceso (Login + CRM)
                </button>
                <button
                  type="button"
                  onClick={() => setCreateMode("prospect_only")}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                    createMode === "prospect_only" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                  }`}
                >
                  Solo Ficha / Prospecto
                </button>
              </div>

              {createError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={createEmail}
                    onChange={(e) => setCreateEmail(e.target.value)}
                    placeholder="cliente@taller.com"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                {createMode === "with_login" && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Contraseña inicial * (mín. 6)
                    </label>
                    <input
                      type="text"
                      required
                      value={createPassword}
                      onChange={(e) => setCreatePassword(e.target.value)}
                      placeholder="Contraseña de acceso"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Taller / Empresa</label>
                  <input
                    type="text"
                    value={createCompany}
                    onChange={(e) => setCreateCompany(e.target.value)}
                    placeholder="Nombre del taller"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Contacto</label>
                  <input
                    type="text"
                    value={createContact}
                    onChange={(e) => setCreateContact(e.target.value)}
                    placeholder="Nombre y apellido"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Teléfono / WhatsApp</label>
                  <input
                    type="text"
                    value={createPhone}
                    onChange={(e) => setCreatePhone(e.target.value)}
                    placeholder="+54 9 ..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Localidad</label>
                  <input
                    type="text"
                    value={createCity}
                    onChange={(e) => setCreateCity(e.target.value)}
                    placeholder="Ciudad / Provincia"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Plan</label>
                  <input
                    type="text"
                    value={createPlan}
                    onChange={(e) => setCreatePlan(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Abono Mensual ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={createAmount}
                    onChange={(e) => setCreateAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Estado Comercial</label>
                  <select
                    value={createBillingStatus}
                    onChange={(e) => setCreateBillingStatus(e.target.value as CrmAccount["billing_status"])}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="al_dia">Al día</option>
                    <option value="prueba">En prueba</option>
                    <option value="por_vencer">Por vencer</option>
                    <option value="pausado">Pausado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Próximo Vencimiento</label>
                  <input
                    type="date"
                    value={createDueDate}
                    onChange={(e) => setCreateDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                {createMode === "with_login" && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Límite Dispositivos</label>
                    <input
                      type="number"
                      min="1"
                      value={createDeviceLimit}
                      onChange={(e) => setCreateDeviceLimit(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                )}
              </div>

              {createMode === "with_login" && (
                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createActive}
                      onChange={(e) => setCreateActive(e.target.checked)}
                      className="w-4 h-4 rounded text-sky-600"
                    />
                    Activar acceso inmediatamente
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createCloneMasters}
                      onChange={(e) => setCreateCloneMasters(e.target.checked)}
                      className="w-4 h-4 rounded text-sky-600"
                    />
                    Clonar bases maestras iniciales
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createInitialReminder}
                    onChange={(e) => setCreateInitialReminder(e.target.checked)}
                    className="w-4 h-4 rounded text-sky-600"
                  />
                  Crear recordatorio automático de seguimiento en
                </label>
                {createInitialReminder && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      value={createReminderDays}
                      onChange={(e) => setCreateReminderDays(e.target.value)}
                      className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 tabular-nums text-center"
                    />
                    <span className="text-xs text-slate-600">días</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notas Iniciales</label>
                <textarea
                  rows={2}
                  value={createNotesSummary}
                  onChange={(e) => setCreateNotesSummary(e.target.value)}
                  placeholder="Comentarios del alta o condiciones del servicio..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingAccount}
                  className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-2"
                >
                  {isCreatingAccount ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={14} />
                  )}
                  Guardar Alta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SuperAdminCRM;
