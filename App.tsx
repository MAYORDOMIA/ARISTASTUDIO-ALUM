import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Megaphone,
  Menu,
  X,
  ChevronRight,
  Save,
  Image as ImageIcon,
  ShieldCheck,
  Zap,
  Percent,
  Layers,
  FileText,
  Hammer,
  PackageCheck,
  Scissors,
  Briefcase,
  Download,
  Box,
  Settings,
  Building2,
  Phone,
  MapPin,
  Upload,
  Tag,
  Wallet,
  Wind,
  LogOut,
  MonitorOff,
  Plus,
  Check,
  Bell,
  AlertTriangle,
  User,
  Globe,
} from "lucide-react";
import { DATABASE_TABS } from "./constants";
import * as XLSX from "xlsx";
import {
  wipeUserInventory,
  saveBulkData,
} from "./src/services/migrationService";
import { syncProfileImageVersionsFromConfig } from "./services/profileImageService";
import {
  GlobalConfig,
  AluminumProfile,
  Glass,
  BlindPanel,
  Accessory,
  DVHInput,
  Treatment,
  ProductRecipe,
  Quote,
  QuoteItem,
  CustomVisualType,
  isComplementaryRecipe,
  StockItem,
  StockMovement,
  CounterSale,
  StockCategory,
  StockClient,
} from "./types";
import { MENU_ITEMS } from "./constants";
import DatabaseCRUD from "./components/DatabaseCRUD";
import ProductRecipeEditor from "./components/ProductRecipeEditor";
import QuotingModule from "./components/QuotingModule";
import QuotesHistory from "./components/QuotesHistory";
import ObrasModule from "./components/ObrasModule";
import StockSalesModule from "./components/StockSalesModule";
import SuperAdminDashboard from "./src/components/SuperAdminDashboard";
import Auth from "./src/components/Auth";
import WebQuoterSettings from "./components/WebQuoterSettings";
import PublicWebQuoter from "./components/PublicWebQuoter";
import {
  buildStockMatchKey,
  extractQuoteMaterialsForStock,
  findMatchingStockItem,
  loadStockSnapshot,
  normalizeStockLine,
  syncStockMutationToCloud,
  writeLocalStock,
} from "./services/stockService";
import { supabase, isSupabaseConfigured } from "./src/services/supabaseClient";
import { logEvent } from "./src/services/logger";
import { Session } from "@supabase/supabase-js";
import {
  generateClientDetailedPDF,
  generateMaterialsOrderPDF,
  generateAssemblyOrderPDF,
  generateBarOptimizationPDF,
  generateGlassOptimizationPDF,
  generateCostsPDF,
} from "./services/pdfGenerator";
const App: React.FC = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [deviceLimitReached, setDeviceLimitReached] = useState(false);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [dismissedAnnouncementIds, setDismissedAnnouncementIds] = useState<string[]>([]);
  const [activePopupAnnouncement, setActivePopupAnnouncement] = useState<any | null>(null);
  const initialPopupShownRef = useRef(false);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState("quoter");
  const [showPublicPreview, setShowPublicPreview] = useState(false);
  const [isStandaloneWebQuoter] = useState(() => {
    if (typeof window === "undefined") return false;
    const params = new URLSearchParams(window.location.search);
    return (
      params.get("portal") === "cotizar" ||
      params.get("portal") === "web" ||
      params.get("cotizar") === "1"
    );
  });

  // Consulta y filtrado de anuncios (Globales e Individuales)
  const fetchAnnouncements = async () => {
    if (!isSupabaseConfigured) return;
    try {
      const { data, error } = await supabase
        .from('anuncios_globales')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false });
      
      if (error) {
        console.warn('Aviso: Anuncios no disponibles o permisos pendientes:', error.message);
        return;
      }

      if (data) {
        const currentUserId = session?.user?.id;
        const currentUserEmail = session?.user?.email?.toLowerCase();

        // Filtrar anuncios para este usuario (individuales) o para todos (globales)
        const relevant = data.filter((ann: any) => {
          // Si no tiene target individual ni por id ni por email, es global
          if (!ann.target_user_id && !ann.target_user_email) return true;
          // Si tiene target individual, verificar si corresponde a este usuario
          const matchesId = Boolean(currentUserId && ann.target_user_id === currentUserId);
          const matchesEmail = Boolean(currentUserEmail && ann.target_user_email && ann.target_user_email.toLowerCase() === currentUserEmail);
          return matchesId || matchesEmail;
        });

        setAnnouncements(relevant);

        // Al ingresar a la app, si hay un anuncio activo relevante no descartado en esta sesión, activarlo en pop-up
        if (!initialPopupShownRef.current && relevant.length > 0) {
          const firstUndismissed = relevant.find((a: any) => !dismissedAnnouncementIds.includes(a.id));
          if (firstUndismissed) {
            setActivePopupAnnouncement(firstUndismissed);
            initialPopupShownRef.current = true;
          }
        }
      }
    } catch (err: any) {
      console.warn('Aviso: Excepción al consultar anuncios:', err?.message || err);
    }
  };

  useEffect(() => {
    fetchAnnouncements();

    // Suscribirse a cambios en tiempo real
    if (isSupabaseConfigured) {
      const channel = supabase
        .channel('public_anuncios_changes')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'anuncios_globales' },
          () => {
            fetchAnnouncements();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [session?.user?.id, session?.user?.email]);

  const handleDismissAnnouncement = (id: string) => {
    setDismissedAnnouncementIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    if (activePopupAnnouncement?.id === id) {
      setActivePopupAnnouncement(null);
    }
  };

  const visibleAnnouncements = useMemo(() => {
    return announcements.filter((ann) => !dismissedAnnouncementIds.includes(ann.id));
  }, [announcements, dismissedAnnouncementIds]);

  const [isSidebarOpen, setIsSidebarOpen] = useState(window.innerWidth > 1024);
  const [isSaving, setIsSaving] = useState(false);
  const [config, setConfig] = useState<GlobalConfig>({
    aluminumPricePerKg: 15.0,
    aluminumWastePercentage: 0,
    laborPercentage: 45,
    discWidth: 4,
    vsDiscount: 0,
    dvhDiscount: 0,
    taxRate: 21,
    blindPanelPricePerM2: 85.0,
    blindPanelExtraIncrement: 0,
    meshPricePerM2: 25.0,
    frostedFilmPricePerM2: 25.0,
    polishedEdgePricePerMeter: 10.0,
    companyName: "ARISTASTUDIO ALUM",
    companyAddress: "Planta Industrial Central",
    companyPhone: "+54 11 0000 0000",
    companyLogo: "",
    handrailExtraIncrement: 0,
    mamparaExtraIncrement: 0,
    stockSalesMarginPercentage: 35,
    stockGeneralDiscountPercentage: 0,
  });
  const [aluminum, setAluminum] = useState<AluminumProfile[]>([]);
  const [glasses, setGlasses] = useState<Glass[]>([]);
  const [blindPanels, setBlindPanels] = useState<BlindPanel[]>([]);
  const [accessories, setAccessories] = useState<Accessory[]>([]);
  const [dvhInputs, setDvhInputs] = useState<DVHInput[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [recipes, _setRecipes] = useState<ProductRecipe[]>([]);
  const setRecipes = (
    updater: ProductRecipe[] | ((prev: ProductRecipe[]) => ProductRecipe[]),
  ) => {
    _setRecipes((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater; // Enforce uniqueness
      return Array.from(
        new Map<string, ProductRecipe>(next.map((r) => [r.id, r])).values(),
      );
    });
  };
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [counterSales, setCounterSales] = useState<CounterSale[]>([]);
  const [stockClients, setStockClients] = useState<StockClient[]>([]);
  const [stockCloudReady, setStockCloudReady] = useState<boolean>(false);
  const isFetchingRef = useRef(false);
  const enableLocalMode = () => {
    const localData = localStorage.getItem("maicol_engine_data_data_v2");
    if (localData) {
      try {
        hydrateData(JSON.parse(localData));
      } catch (e) {
        console.error(
          "Error parsing local data (msg):",
          (e as any)?.message || e,
        );
      }
    }
    setIsDataLoaded(true);
    setSession({
      user: { id: "local-user", email: "local@example.com" },
    } as any);
    setProfile({
      email: "local@example.com",
      is_active: true,
      max_devices: 999,
    });
    setAuthLoading(false);
  };

  useEffect(() => {
    // Interceptar rechazos no manejados de red (Failed to fetch) para evitar errores no controlados
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const msg = event.reason?.message || String(event.reason || "");
      if (msg.includes("Failed to fetch") || msg.includes("NetworkError") || msg.includes("Load failed")) {
        console.warn("Advertencia de red interceptada de forma segura (Failed to fetch):", event.reason);
        event.preventDefault();
      }
    };
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    // Safety net: Always clear authLoading after 10 seconds to avoid blank screens
    const safetyTimer = setTimeout(() => {
      setAuthLoading(false);
    }, 10000);
    if (!isSupabaseConfigured) {
      // Modo local si Supabase no está configurado
      enableLocalMode();
      return () => {
        window.removeEventListener("unhandledrejection", handleUnhandledRejection);
      };
    }
    supabase.auth.getSession().catch((err) => {
      console.warn("Recovered from getSession error:", err);
      // Let onAuthStateChange or subsequent actions handle the missing session
      supabase.auth.signOut().catch(() => {});
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (_event === 'SIGNED_IN' && session?.user) {
        logEvent(session.user.id, session.user.email, 'login', 'El usuario inició sesión en el sistema.');
      }
      setSession(session);
      if (session) {
        if (!isFetchingRef.current) {
          fetchProfile(session.user);
        }
      } else {
        setProfile(null);
        setAuthLoading(false);
        isFetchingRef.current = false;
      }
    });
    return () => {
      subscription.unsubscribe();
      clearTimeout(safetyTimer);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  // Carga de datos pública para el modo Cotizador Web Autónomo
  useEffect(() => {
    if (!isStandaloneWebQuoter) return;
    const loadPublicData = async () => {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const uid = urlParams.get("uid");
        if (uid && isSupabaseConfigured) {
          const data = await fetchFromTables(uid);
          if (data) {
            hydrateData(data);
            setAuthLoading(false);
            return;
          }
        }
        const localData = localStorage.getItem("maicol_engine_data_data_v2");
        if (localData) {
          hydrateData(JSON.parse(localData));
        }
      } catch (e) {
        console.warn("Public quoter data load error:", e);
      } finally {
        setAuthLoading(false);
      }
    };
    loadPublicData();
  }, [isStandaloneWebQuoter]); // Suscripción en tiempo real para sincronización de activación
  useEffect(() => {
    if (!isSupabaseConfigured || !session?.user?.id || !isDataLoaded) return;
    /* Suscribirse a cambios en el perfil (para activación) y en presupuestos */ let channel: any;
    try {
      channel = supabase
        .channel(`sync_${session.user.id}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "perfiles_usuarios",
            filter: `id=eq.${session.user.id}`,
          },
          (payload: any) => {
            console.log("Cambio en perfil detectado:", payload.new);
            if (payload.new) {
              setProfile(payload.new);
              if (payload.new.is_active) {
                /* Re-evaluar acceso a nivel local si el admin activó la cuenta */ checkDeviceAccess(
                  payload.new,
                );
              }
            }
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "presupuestos",
            filter: `user_id=eq.${session.user.id}`,
          },
          (payload: any) => {
            console.log("Sync tiempo real presupuesto:", payload);
            if (payload.eventType === "DELETE") {
              setQuotes((prev) => prev.filter((q) => q.id !== payload.old?.id));
            } else if (payload.new) {
              const updatedItem = {
                id: payload.new.id,
                clientName: payload.new.cliente_nombre || "",
                date: payload.new.created_at,
                items: payload.new.items || [],
                totalPrice: payload.new.total || 0,
                tenantId: payload.new.user_id,
              };
              setQuotes((prev) => {
                const exists = prev.find((q) => q.id === updatedItem.id);
                if (exists)
                  return prev.map((q) =>
                    q.id === updatedItem.id ? updatedItem : q,
                  );
                return [updatedItem, ...prev].sort(
                  (a, b) =>
                    new Date(b.date).getTime() - new Date(a.date).getTime(),
                );
              });
            }
          },
        )
        .subscribe((status: string) => {
          console.log("Estado canal sync:", status);
        });
    } catch (e) {
      console.error("Error al suscribirse al canal real-time:", e);
    }
    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, isDataLoaded]);

  const configRef = useRef(config);
  configRef.current = config;

  useEffect(() => {
    if (!isDataLoaded || !session?.user?.id) return;
    let cancelled = false;
    loadStockSnapshot(session.user.id).then((res) => {
      if (cancelled) return;
      setStockItems(res.items);
      setStockMovements(res.movements);
      setCounterSales(res.sales);
      setStockCloudReady(res.cloudReady);

      const mirrorClients: StockClient[] = Array.isArray(
        configRef.current.stockClientsMirror,
      )
        ? configRef.current.stockClientsMirror
        : [];
      const mirrorById = new Map<string, StockClient>(
        mirrorClients.map((c) => [c.id, c]),
      );

      let resolvedClients: StockClient[] = [];
      if (res.clientsTableMissing) {
        const mergedMap = new Map<string, StockClient>();
        mirrorClients.forEach((c) => mergedMap.set(c.id, c));
        (res.clients || []).forEach((c) => {
          const prev = mergedMap.get(c.id);
          if (!prev || (c.updatedAt || "") >= (prev.updatedAt || "")) {
            mergedMap.set(c.id, c);
          }
        });
        resolvedClients = Array.from(mergedMap.values());
      } else if ((res.clients || []).length === 0 && mirrorClients.length > 0) {
        resolvedClients = mirrorClients;
        mirrorClients.forEach((c) => {
          syncStockMutationToCloud(session.user.id, { upsertedClient: c });
        });
      } else {
        resolvedClients = (res.clients || []).map((c) => {
          const m = mirrorById.get(c.id);
          return {
            ...c,
            useIndividualDiscount:
              c.useIndividualDiscount !== undefined
                ? c.useIndividualDiscount
                : Boolean(m?.useIndividualDiscount),
            individualDiscountPercentage:
              c.individualDiscountPercentage !== undefined
                ? c.individualDiscountPercentage
                : Number(m?.individualDiscountPercentage || 0),
          };
        });
      }

      setStockClients(resolvedClients);
      writeLocalStock(session.user.id, {
        items: res.items,
        movements: res.movements,
        sales: res.sales,
        clients: resolvedClients,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [isDataLoaded, session?.user?.id]);

  const handleAddOrAdjustStock = async (params: {
    category: StockCategory;
    itemId: string;
    code: string;
    detail: string;
    line: string;
    colorId: string;
    colorName: string;
    deltaQty: number;
    unit: string;
    minStock?: number;
    barLength?: number;
    weightPerMeter?: number;
    glassWidth?: number;
    glassHeight?: number;
    movementType: "entrada" | "ajuste";
    note: string;
    setExactQty?: boolean;
  }) => {
    const now = new Date().toISOString();
    const existing = findMatchingStockItem(stockItems, {
      category: params.category,
      itemId: params.itemId,
      code: params.code,
      line: params.line,
      colorId: params.colorId,
    });
    const prevQty = existing?.quantity ?? 0;
    const nextQty = params.setExactQty
      ? Math.round(params.deltaQty * 10000) / 10000
      : Math.round((prevQty + params.deltaQty) * 10000) / 10000;
    const actualDelta = Math.round((nextQty - prevQty) * 10000) / 10000;

    const updatedItem: StockItem = existing
      ? {
          ...existing,
          code: params.code,
          detail: params.detail,
          line:
            params.category === "aluminum"
              ? normalizeStockLine(params.line)
              : "",
          colorId: params.colorId || "default",
          colorName: params.colorName || "",
          quantity: nextQty,
          unit: params.unit || existing.unit,
          minStock:
            params.minStock !== undefined ? params.minStock : existing.minStock,
          barLength: params.barLength ?? existing.barLength,
          weightPerMeter: params.weightPerMeter ?? existing.weightPerMeter,
          glassWidth: params.glassWidth ?? existing.glassWidth,
          glassHeight: params.glassHeight ?? existing.glassHeight,
          updatedAt: now,
        }
      : {
          id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          category: params.category,
          itemId: params.itemId,
          code: params.code,
          detail: params.detail,
          line:
            params.category === "aluminum"
              ? normalizeStockLine(params.line)
              : "",
          colorId: params.colorId || "default",
          colorName: params.colorName || "",
          quantity: nextQty,
          unit: params.unit,
          minStock: params.minStock ?? 0,
          barLength: params.barLength,
          weightPerMeter: params.weightPerMeter,
          glassWidth: params.glassWidth,
          glassHeight: params.glassHeight,
          updatedAt: now,
        };

    const newMovement: StockMovement = {
      id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      stockItemId: updatedItem.id,
      category: updatedItem.category,
      code: updatedItem.code,
      detail: updatedItem.detail,
      line: updatedItem.line,
      colorName: updatedItem.colorName,
      movementType: params.movementType,
      delta: actualDelta,
      previousQty: prevQty,
      newQty: nextQty,
      unit: updatedItem.unit,
      note: params.note,
      createdAt: now,
    };

    const nextItems = existing
      ? stockItems.map((s) => (s.id === existing.id ? updatedItem : s))
      : [updatedItem, ...stockItems];
    const nextMovements = [newMovement, ...stockMovements];

    setStockItems(nextItems);
    setStockMovements(nextMovements);
    writeLocalStock(session?.user?.id, {
      items: nextItems,
      movements: nextMovements,
      sales: counterSales,
    });
    const syncRes = await syncStockMutationToCloud(session?.user?.id, {
      upsertedItems: [updatedItem],
      newMovements: [newMovement],
    });
    if (syncRes.cloudSynced) setStockCloudReady(true);
  };

  const handleDeleteStockItem = async (stockItemId: string) => {
    const nextItems = stockItems.filter((s) => s.id !== stockItemId);
    setStockItems(nextItems);
    writeLocalStock(session?.user?.id, {
      items: nextItems,
      movements: stockMovements,
      sales: counterSales,
    });
    await syncStockMutationToCloud(session?.user?.id, {
      deletedItemId: stockItemId,
    });
  };

  const handleConfirmCounterSale = async (
    sale: CounterSale,
    sourceBudgetId?: string,
  ) => {
    const confirmedSale: CounterSale = {
      ...sale,
      documentType: "venta",
    };
    const now = new Date().toISOString();
    const workingItemsMap = new Map<string, StockItem>();
    stockItems.forEach((s) => workingItemsMap.set(s.id, { ...s }));
    const upsertedMap = new Map<string, StockItem>();
    const newMovs: StockMovement[] = [];

    confirmedSale.items.forEach((line) => {
      if (line.stockDeductionQty <= 0) return;
      const allCurrent = Array.from(workingItemsMap.values());
      const existing =
        (line.stockItemId && workingItemsMap.get(line.stockItemId)) ||
        findMatchingStockItem(allCurrent, {
          category: line.category,
          itemId: line.itemId,
          code: line.code,
          line: line.line,
          colorId: line.colorId,
        });
      const prevQty = existing?.quantity ?? 0;
      const newQty =
        Math.round((prevQty - line.stockDeductionQty) * 10000) / 10000;

      const updated: StockItem = existing
        ? { ...existing, quantity: newQty, updatedAt: now }
        : {
            id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            category: line.category,
            itemId: line.itemId,
            code: line.code,
            detail: line.detail,
            line:
              line.category === "aluminum"
                ? normalizeStockLine(line.line)
                : "",
            colorId: line.colorId || "default",
            colorName: line.colorName || "",
            quantity: newQty,
            unit: line.stockUnit,
            minStock: 0,
            barLength: line.barLength,
            weightPerMeter: line.weightPerMeter,
            updatedAt: now,
          };

      workingItemsMap.set(updated.id, updated);
      upsertedMap.set(updated.id, updated);
      newMovs.push({
        id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        stockItemId: updated.id,
        category: updated.category,
        code: updated.code,
        detail: updated.detail,
        line: updated.line,
        colorName: updated.colorName,
        movementType: "venta",
        delta: -line.stockDeductionQty,
        previousQty: prevQty,
        newQty,
        unit: updated.unit,
        note: `Venta Mostrador ${confirmedSale.saleNumber} - ${confirmedSale.clientName}`,
        referenceId: confirmedSale.id,
        createdAt: now,
      });
    });

    const nextItems = Array.from(workingItemsMap.values());
    const nextMovements = [...newMovs, ...stockMovements];
    const baseSales = sourceBudgetId
      ? counterSales.filter((s) => s.id !== sourceBudgetId)
      : counterSales;
    const nextSales = [confirmedSale, ...baseSales];

    setStockItems(nextItems);
    setStockMovements(nextMovements);
    setCounterSales(nextSales);
    writeLocalStock(session?.user?.id, {
      items: nextItems,
      movements: nextMovements,
      sales: nextSales,
    });
    const syncRes = await syncStockMutationToCloud(session?.user?.id, {
      upsertedItems: Array.from(upsertedMap.values()),
      newMovements: newMovs,
      upsertedSale: confirmedSale,
      deletedSaleId: sourceBudgetId,
    });
    if (syncRes.cloudSynced) setStockCloudReady(true);
  };

  const handleSaveCounterBudget = async (budget: CounterSale) => {
    const budgetDoc: CounterSale = {
      ...budget,
      documentType: "presupuesto",
    };
    const exists = counterSales.some((s) => s.id === budgetDoc.id);
    const nextSales = exists
      ? counterSales.map((s) => (s.id === budgetDoc.id ? budgetDoc : s))
      : [budgetDoc, ...counterSales];

    setCounterSales(nextSales);
    writeLocalStock(session?.user?.id, {
      items: stockItems,
      movements: stockMovements,
      sales: nextSales,
    });
    const syncRes = await syncStockMutationToCloud(session?.user?.id, {
      upsertedSale: budgetDoc,
    });
    if (syncRes.cloudSynced) setStockCloudReady(true);
  };

  const handleConfirmCreditNote = async (creditNote: CounterSale) => {
    const ncDoc: CounterSale = {
      ...creditNote,
      documentType: "nota_credito",
    };
    const now = new Date().toISOString();
    const shouldRestock = ncDoc.restockReturnedItems !== false;
    const workingItemsMap = new Map<string, StockItem>();
    stockItems.forEach((s) => workingItemsMap.set(s.id, { ...s }));
    const upsertedMap = new Map<string, StockItem>();
    const newMovs: StockMovement[] = [];

    if (shouldRestock) {
      ncDoc.items.forEach((line) => {
        if (line.stockDeductionQty <= 0) return;
        const allCurrent = Array.from(workingItemsMap.values());
        const existing =
          (line.stockItemId && workingItemsMap.get(line.stockItemId)) ||
          findMatchingStockItem(allCurrent, {
            category: line.category,
            itemId: line.itemId,
            code: line.code,
            line: line.line,
            colorId: line.colorId,
          });
        const prevQty = existing?.quantity ?? 0;
        const newQty =
          Math.round((prevQty + line.stockDeductionQty) * 10000) / 10000;

        const updated: StockItem = existing
          ? { ...existing, quantity: newQty, updatedAt: now }
          : {
              id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              category: line.category,
              itemId: line.itemId,
              code: line.code,
              detail: line.detail,
              line:
                line.category === "aluminum"
                  ? normalizeStockLine(line.line)
                  : "",
              colorId: line.colorId || "default",
              colorName: line.colorName || "",
              quantity: newQty,
              unit: line.stockUnit,
              minStock: 0,
              barLength: line.barLength,
              weightPerMeter: line.weightPerMeter,
              updatedAt: now,
            };

        workingItemsMap.set(updated.id, updated);
        upsertedMap.set(updated.id, updated);
        newMovs.push({
          id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          stockItemId: updated.id,
          category: updated.category,
          code: updated.code,
          detail: updated.detail,
          line: updated.line,
          colorName: updated.colorName,
          movementType: "devolucion",
          delta: line.stockDeductionQty,
          previousQty: prevQty,
          newQty,
          unit: updated.unit,
          note: `NC ${ncDoc.saleNumber}${ncDoc.relatedSaleNumber ? ` (Devolución ${ncDoc.relatedSaleNumber})` : ""} - ${ncDoc.clientName}`,
          referenceId: ncDoc.id,
          createdAt: now,
        });
      });
    }

    const nextItems = Array.from(workingItemsMap.values());
    const nextMovements = [...newMovs, ...stockMovements];
    const nextSales = [ncDoc, ...counterSales];

    setStockItems(nextItems);
    setStockMovements(nextMovements);
    setCounterSales(nextSales);
    writeLocalStock(session?.user?.id, {
      items: nextItems,
      movements: nextMovements,
      sales: nextSales,
    });
    const syncRes = await syncStockMutationToCloud(session?.user?.id, {
      upsertedItems: Array.from(upsertedMap.values()),
      newMovements: newMovs,
      upsertedSale: ncDoc,
    });
    if (syncRes.cloudSynced) setStockCloudReady(true);
  };

  const handleDeleteCounterDocument = async (docId: string) => {
    const nextSales = counterSales.filter((s) => s.id !== docId);
    setCounterSales(nextSales);
    writeLocalStock(session?.user?.id, {
      items: stockItems,
      movements: stockMovements,
      sales: nextSales,
      clients: stockClients,
    });
    await syncStockMutationToCloud(session?.user?.id, {
      deletedSaleId: docId,
    });
  };

  const handleUpdateCounterSale = async (updatedSale: CounterSale) => {
    const nextSales = counterSales.map((s) =>
      s.id === updatedSale.id ? updatedSale : s,
    );
    setCounterSales(nextSales);
    writeLocalStock(session?.user?.id, {
      items: stockItems,
      movements: stockMovements,
      sales: nextSales,
      clients: stockClients,
    });
    const syncRes = await syncStockMutationToCloud(session?.user?.id, {
      upsertedSale: updatedSale,
    });
    if (syncRes.cloudSynced) setStockCloudReady(true);
  };

  const handleSaveStockClient = async (client: StockClient) => {
    const exists = stockClients.some((c) => c.id === client.id);
    const nextClients = exists
      ? stockClients.map((c) => (c.id === client.id ? client : c))
      : [client, ...stockClients];
    setStockClients(nextClients);
    setConfig((prev) => ({
      ...prev,
      stockClientsMirror: nextClients,
    }));
    writeLocalStock(session?.user?.id, {
      items: stockItems,
      movements: stockMovements,
      sales: counterSales,
      clients: nextClients,
    });
    const syncRes = await syncStockMutationToCloud(session?.user?.id, {
      upsertedClient: client,
    });
    if (syncRes.cloudSynced) setStockCloudReady(true);
  };

  const handleDeleteStockClient = async (clientId: string) => {
    const nextClients = stockClients.filter((c) => c.id !== clientId);
    setStockClients(nextClients);
    setConfig((prev) => ({
      ...prev,
      stockClientsMirror: nextClients,
    }));
    writeLocalStock(session?.user?.id, {
      items: stockItems,
      movements: stockMovements,
      sales: counterSales,
      clients: nextClients,
    });
    await syncStockMutationToCloud(session?.user?.id, {
      deletedClientId: clientId,
    });
  };

  const handleDeductQuoteStock = async (
    quote: Quote,
    aluMode: "exact_meters" | "rounded_bars",
  ) => {
    const requirements = extractQuoteMaterialsForStock(
      quote,
      recipes,
      aluminum,
      accessories,
      glasses,
      dvhInputs,
      config,
      blindPanels,
      treatments,
    );
    if (requirements.length === 0) return;

    const now = new Date().toISOString();
    const workingMap = new Map<string, StockItem>();
    stockItems.forEach((s) => workingMap.set(s.id, { ...s }));
    const upsertedMap = new Map<string, StockItem>();
    const newMovs: StockMovement[] = [];

    requirements.forEach((req) => {
      const deductQty =
        req.category === "aluminum" && aluMode === "rounded_bars"
          ? req.requiredRoundedBars || req.requiredQty
          : req.requiredQty;
      if (deductQty <= 0) return;

      const allCurrent = Array.from(workingMap.values());
      const existing = findMatchingStockItem(allCurrent, {
        category: req.category,
        itemId: req.itemId,
        code: req.code,
        line: req.line,
        colorId: req.colorId,
      });
      const prevQty = existing?.quantity ?? 0;
      const newQty = Math.round((prevQty - deductQty) * 10000) / 10000;

      const updated: StockItem = existing
        ? { ...existing, quantity: newQty, updatedAt: now }
        : {
            id: `stk_${buildStockMatchKey(req.category, req.code || req.itemId, req.line, req.colorId)}_${Date.now()}`,
            category: req.category,
            itemId: req.itemId,
            code: req.code,
            detail: req.detail,
            line: req.category === "aluminum" ? req.line : "",
            colorId: req.colorId || "default",
            colorName: req.colorName || "",
            quantity: newQty,
            unit: req.unit,
            minStock: 0,
            barLength: req.barLength,
            weightPerMeter: req.weightPerMeter,
            glassWidth: req.glassWidth,
            glassHeight: req.glassHeight,
            updatedAt: now,
          };

      workingMap.set(updated.id, updated);
      upsertedMap.set(updated.id, updated);
      newMovs.push({
        id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        stockItemId: updated.id,
        category: updated.category,
        code: updated.code,
        detail: updated.detail,
        line: updated.line,
        colorName: updated.colorName,
        movementType: "salida_obra",
        delta: -deductQty,
        previousQty: prevQty,
        newQty,
        unit: updated.unit,
        note: `Descuento Obra: ${quote.clientName} (${quote.id.substring(0, 8)})`,
        referenceId: quote.id,
        createdAt: now,
      });
    });

    const nextItems = Array.from(workingMap.values());
    const nextMovements = [...newMovs, ...stockMovements];

    setStockItems(nextItems);
    setStockMovements(nextMovements);
    setQuotes((prev) =>
      prev.map((q) =>
        q.id === quote.id
          ? { ...q, stockDeducted: true, stockDeductedAt: now }
          : q,
      ),
    );
    setConfig((prev) => ({
      ...prev,
      stockDeductedQuotes: {
        ...(prev.stockDeductedQuotes || {}),
        [quote.id]: now,
      },
    }));

    writeLocalStock(session?.user?.id, {
      items: nextItems,
      movements: nextMovements,
      sales: counterSales,
    });
    const syncRes = await syncStockMutationToCloud(session?.user?.id, {
      upsertedItems: Array.from(upsertedMap.values()),
      newMovements: newMovs,
    });
    if (syncRes.cloudSynced) setStockCloudReady(true);
  };
  const getDeviceId = () => {
    let id = localStorage.getItem("arista_device_id");
    if (!id) {
      id =
        Math.random().toString(36).substring(2, 15) +
        Math.random().toString(36).substring(2, 15);
      localStorage.setItem("arista_device_id", id);
    }
    return id;
  };
  const hydrateData = (parsed: any) => {
    console.log("Hydrating data:", parsed);
    if (parsed.aluminum) setAluminum(parsed.aluminum);
    if (parsed.glasses) setGlasses(parsed.glasses);
    if (parsed.blindPanels) setBlindPanels(parsed.blindPanels);
    if (parsed.accessories) setAccessories(parsed.accessories);
    if (parsed.dvhInputs) setDvhInputs(parsed.dvhInputs);
    if (parsed.treatments) setTreatments(parsed.treatments);
    if (parsed.recipes) setRecipes(parsed.recipes);
    if (parsed.config) {
      setConfig(parsed.config);
      syncProfileImageVersionsFromConfig(parsed.config.profileImageVersions);
    }
    if (parsed.quotes) setQuotes(parsed.quotes);
    if (parsed.customVisualTypes)
      setCustomVisualTypes(parsed.customVisualTypes);
    if (parsed.currentWorkItems) setCurrentWorkItems(parsed.currentWorkItems);
  };
  const fetchFromTables = async (userId: string) => {
    console.log(
      "Intentando cargar datos desde tablas relacionales industriales...",
    );
    try {
      const fetchAllUserRows = async (
        table: string,
        orderColumn: string,
        ascending: boolean,
      ): Promise<{ data: any[] | null; error: any }> => {
        const pageSize = 1000;
        const allRows: any[] = [];
        let from = 0;

        while (true) {
          const { data, error } = await supabase
            .from(table)
            .select("*")
            .eq("user_id", userId)
            .order(orderColumn, { ascending })
            .range(from, from + pageSize - 1);

          if (error) {
            return { data: null, error };
          }
          if (!data || data.length === 0) break;
          allRows.push(...data);
          if (data.length < pageSize) break;
          from += pageSize;
        }

        return { data: allRows, error: null };
      };

      const [
        aluRes,
        glsRes,
        accRes,
        trtRes,
        pnlRes,
        dvhRes,
        recRes,
        quoRes,
        confRes,
      ] = await Promise.all([
        fetchAllUserRows("materiales_perfiles_usuario", "detail", true),
        fetchAllUserRows("materiales_vidrios_usuario", "detail", true),
        fetchAllUserRows("materiales_accesorios_usuario", "detail", true),
        fetchAllUserRows("tratamientos_usuario", "name", true),
        fetchAllUserRows("paneles_usuario", "detail", true),
        fetchAllUserRows("dvh_usuario", "detail", true),
        fetchAllUserRows("recetas_usuario", "name", true),
        fetchAllUserRows("presupuestos", "created_at", false),
        supabase
          .from("configuracion_usuario")
          .select("config_data")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);
      const criticalError = [
        aluRes,
        glsRes,
        accRes,
        trtRes,
        pnlRes,
        dvhRes,
        recRes,
        quoRes,
        confRes,
      ].find((r) => r.error && !(r === confRes && (r.error.code === "PGRST116" || !r.error.message)));
      if (criticalError && criticalError.error) {
        if (criticalError.error.message?.includes("Failed to fetch")) {
          console.warn("ERROR DE CONEXIÓN: No se pudo establecer contacto con la base de datos (Supabase). La aplicación operará en modo local.");
          // No usamos alert aquí para no bloquear la experiencia de usuario si solo fue una desconexión temporal
        } else if (criticalError.error.code === "42P01" || criticalError.error.code === "PGRST205") {
          console.warn("BASE DE DATOS NO INICIALIZADA: Se detectó que faltan las tablas necesarias en Supabase.");
        } else if (criticalError.error.message?.includes("permission denied")) {
          console.warn("ERROR DE PERMISOS: Supabase denegó el acceso al esquema public.");
        } else {
          console.warn("Error crítico de base de datos:", criticalError.error);
        }
        return null;
      }
      const cleanData = (list: any[] | null) => {
        if (!list) return [];
        // Ordenar descendentemente por master_ref para que los NUEVOS (172... timestamp)
        // se muestren arriba, y los industriales (1134...) queden abajo.
        return list.sort((a, b) => {
          const idA = a.master_ref || a.id;
          const idB = b.master_ref || b.id;
          if (idA > idB) return -1;
          if (idA < idB) return 1;
          return 0;
        });
      };
      return {
        aluminum: cleanData(aluRes.data).map((x) => ({
          ...x,
          weightPerMeter: x.weight_per_meter,
          barLength: x.bar_length,
          treatmentCost: x.treatment_cost,
          thickness: x.thickness,
          isGlazingBead: x.is_glazing_bead,
          glazingBeadStyle: x.glazing_bead_style,
          minGlassThickness: x.min_glass_thickness,
          maxGlassThickness: x.max_glass_thickness,
          id: x.master_ref || x.id,
        })),
        glasses: cleanData(glsRes.data).map((x) => ({
          ...x,
          pricePerM2: x.price_per_m2,
          thickness: x.thickness,
          isMirror: x.is_mirror,
          id: x.master_ref || x.id,
        })),
        accessories: cleanData(accRes.data).map((x) => ({
          ...x,
          unitPrice: x.unit_price,
          id: x.master_ref || x.id,
        })),
        treatments: cleanData(trtRes.data).map((x) => ({
          ...x,
          pricePerKg: x.price_per_kg,
          hexColor: x.hex_color,
          id: x.master_ref || x.id,
        })),
        blindPanels: cleanData(pnlRes.data).map((x) => ({
          ...x,
          id: x.master_ref || x.id,
          aluminumProfileId: x.aluminum_profile_id,
          thickness: x.thickness,
          weightPerMeter: x.weight_per_meter,
          barLength: x.bar_length,
        })),
        dvhInputs: cleanData(dvhRes.data).map((x) => ({
          ...x,
          id: x.master_ref || x.id,
        })),
        recipes: cleanData(recRes.data).map((x) => {
          const raw = x.data || {};
          const colVal = x.jamba_1_lado_mm ?? raw.jamba_1_lado_mm ?? raw.jamba1LadoMm;
          const parsedJamba =
            colVal !== undefined &&
            colVal !== null &&
            colVal !== "" &&
            Number.isFinite(Number(colVal)) &&
            Number(colVal) >= 0
              ? Number(colVal)
              : 0;
          return {
            ...raw,
            jamba_1_lado_mm: parsedJamba,
            jamba1LadoMm: parsedJamba,
          };
        }),
        config: confRes.data ? confRes.data.config_data : null,
        quotes: cleanData(quoRes.data).map((x) => ({
          id: x.id,
          clientName: x.cliente_nombre || "",
          date: x.created_at,
          items: x.items || [],
          totalPrice: x.total || 0,
          tenantId: x.user_id,
        })),
      };
    } catch (e) {
      console.error("Fallo al consultar tablas relacionales industriales:", e);
      return null;
    }
  };
  const forceSignOut = async () => {
    console.log("Forzando cierre de sesión y limpieza de storage...");
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    // Limpiar claves específicas de Supabase y de la app, excepto el arista_device_id
    Object.keys(localStorage).forEach((key) => {
      if (key === "arista_device_id") return;
      if (key.startsWith("sb-") || key.includes("supabase") || key.includes("arista") || key.includes("maicol")) {
        localStorage.removeItem(key);
      }
    });
    setSession(null);
    setProfile(null);
    setAuthLoading(false);
    setDeviceLimitReached(false);
    window.location.reload(); // Recargar para asegurar estado limpio
  };

  const fetchProfile = async (user: any) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    console.log("Fetching industrial profile for user:", user.id);
    try {
      let { data: profileCheck, error: checkError } = await supabase
        .from("perfiles_usuarios")
        .select("*")
        .eq("id", user.id)
        .single();
      
      // Early exit si la red falla o Supabase está caído
      if (checkError && checkError.message?.includes("Failed to fetch")) {
        console.warn("No se pudo conectar a Supabase. Operando en modo local.");
        enableLocalMode();
        return;
      }
      
      // Si el error indica que no hay sesión válida o el usuario no existe
      if (checkError && (checkError.message.includes("JWT") || checkError.code === "PGRST116")) {
        // Podría ser un usuario eliminado pero con sesión local persistente
        console.warn("Sesión inválida detectada, cerrando sesión...");
        // No forzamos aquí inmediatamente para evitar bucles, pero si checkError es persistente lo haremos
      }

      // Asegurar que el email de super admin tenga el rol correcto si ya existía
      if (
        profileCheck &&
        profileCheck.email === "aristastudiouno@gmail.com" &&
        profileCheck.role !== "super_admin"
      ) {
        await supabase
          .from("perfiles_usuarios")
          .update({ role: "super_admin", is_active: true })
          .eq("id", user.id);
        profileCheck.role = "super_admin";
        profileCheck.is_active = true;
      }
      const isAdminUser = user.email === "aristastudiouno@gmail.com";
      /* Si no existe, el trigger lo debería haber creado, pero por seguridad verificamos */ if (
        checkError ||
        !profileCheck
      ) {
        console.warn(
          "Perfil no encontrado, esperando al trigger o reintentando...",
        );
        /* Pequeño retardo para dar tiempo al trigger de auth.users */ await new Promise(
          (r) => setTimeout(r, 1000),
        );
        const { data: retry } = await supabase
          .from("perfiles_usuarios")
          .select("*")
          .eq("id", user.id)
          .single();
        profileCheck = retry;
        if (!profileCheck) {
          console.log(
            "Perfil no encontrado tras reintento. Creando desde frontend...",
          );
          const isAdmin = user.email === "aristastudiouno@gmail.com";
          const { data: created, error: createError } = await supabase
            .from("perfiles_usuarios")
            .insert({
              id: user.id,
              email: user.email,
              role: isAdmin ? "super_admin" : "user",
              is_active: isAdmin ? true : false,
            })
            .select()
            .single();
          if (createError) {
            console.error("Error al crear perfil manualmente:", createError);
            // Si no podemos crear el perfil y no existe, la sesión es huérfana
            if (createError.message.includes("permission denied")) {
               console.error("Permisos denegados, posiblemente el usuario Auth ya no existe en el sistema.");
            }
          } else {
            profileCheck = created;
          }
        }
      }
      if (!profileCheck) {
        setAuthLoading(false);
        isFetchingRef.current = false;
        return;
      }
      const isAdmin = profileCheck?.role === "super_admin";
      if (!profileCheck?.is_active && !isAdmin) {
        setIsDataLoaded(true);
        setProfile(profileCheck);
        setAuthLoading(false);
        return;
      } // Si llegamos a acá, el usuario es ACTIVO o es ADMIN
      try {
        const dataFromTables = await fetchFromTables(user.id);
        if (dataFromTables) {
          hydrateData(dataFromTables);
        } else {
          enableLocalMode();
          return;
        }
      } catch (e) {
        console.error("Error fetching complementary tables:", e);
      }
      setIsDataLoaded(true);
      setProfile(profileCheck);
      await checkDeviceAccess(profileCheck);
      setAuthLoading(false);
    } catch (err: any) {
      if (err?.message?.includes("Failed to fetch")) {
        console.warn("ERROR DE CONEXIÓN: No se pudo conectar a la base de datos (Supabase). Operando en modo local.");
        enableLocalMode();
        return;
      }
      console.warn("Error fatal cargando perfil:", err);
      logEvent(user?.id || null, user?.email || null, 'error', `Error crítico de datos: ${err?.message || "Desconocido"}`);
      
      setAuthLoading(false);
    }
  };
  const checkDeviceAccess = async (profileData: any) => {
    if (!profileData) return;
    if (profileData.role === "super_admin") return;
    if (!profileData.is_active) return;
    const deviceId = getDeviceId();
    try {
      if (!isSupabaseConfigured) return;
      const { data: devices, error: getDevicesError } = await supabase
        .from("gestion_dispositivos")
        .select("*")
        .eq("user_id", profileData.id);

      if (getDevicesError) {
        console.error("Error fetching devices:", getDevicesError);
        setDeviceLimitReached(true);
        return;
      }

      const sortedDevices = (devices || []).sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      
      const limite = profileData.limite_dispositivos || 2;
      const allowedDevices = sortedDevices.slice(0, limite);
      const allowedDeviceIds = allowedDevices.map((d) => d.device_id);
      const registeredIds = sortedDevices.map((d) => d.device_id);

      console.log(`[device-check] deviceId: ${deviceId}, limite: ${limite}, registrados: ${registeredIds.length}`, registeredIds);

      if (allowedDeviceIds.includes(deviceId)) {
        console.log(`[device-check] Dispositivo ya permitido.`);
        setDeviceLimitReached(false);
      } else if (!registeredIds.includes(deviceId) && sortedDevices.length < limite) {
        console.log(`[device-check] Intentando registrar nuevo dispositivo: ${deviceId}`);
        const { error: insertError } = await supabase
          .from("gestion_dispositivos")
          .insert({ user_id: profileData.id, device_id: deviceId });
        
        if (insertError) {
          console.error("Error inserting device:", insertError);
          // Verificar si el error es porque ya se insertó (condición de carrera en React Strict Mode)
          if (insertError.code === "23505" || insertError.message.includes("duplicate key") || insertError.message.includes("unique")) {
            console.log(`[device-check] El dispositivo ya fue registrado por otra llamada paralela.`);
            setDeviceLimitReached(false);
          } else {
            // Permitir el acceso temporal por si las RLS fallan pero el backend avisa
            setDeviceLimitReached(false);
          }
        } else {
          setDeviceLimitReached(false);
        }
      } else {
        console.warn(`[device-check] Dispositivo rechazado. Registrados:`, registeredIds, `Total permitido: ${limite}`);
        setDeviceLimitReached(true);
      }
    } catch (e) {
      console.error("Error checking device access:", e);
      setDeviceLimitReached(false); // Para no dejarlo afuera si falla por red
    }
  };

  const [customVisualTypes, setCustomVisualTypes] = useState<
    CustomVisualType[]
  >([]);
  const [currentWorkItems, setCurrentWorkItems] = useState<QuoteItem[]>([]);
  const [activeQuoteItem, setActiveQuoteItem] = useState<QuoteItem | null>(
    null,
  );
  const [isEditingItem, setIsEditingItem] = useState(false);
  const [activeQuote, setActiveQuote] = useState<Quote | null>(null);
  const [currentRecipeId, setCurrentRecipeId] = useState<string | null>(null);
  const [triggerQuoterAction, setTriggerQuoterAction] = useState<{
    action: "cargar" | "nuevo" | "editar";
    ts: number;
    item?: QuoteItem;
  } | null>(null);
  const handleEditQuote = (quote: Quote) => {
    setCurrentWorkItems(quote.items);
    setActiveQuote(quote);
    setActiveTab("obras");
  };
  const handleEditQuoteItem = (item: QuoteItem) => {
    setTriggerQuoterAction({ action: "editar", ts: Date.now(), item });
    setActiveTab("quoter");
  };
  const activeRecipe = useMemo(() => {
    if (activeTab === "quoter" && currentRecipeId) {
      const rec = recipes.find((r) => r.id === currentRecipeId);
      if (rec && !isComplementaryRecipe(rec)) return rec;
    }
    if (!activeQuoteItem || !activeQuoteItem.composition.modules.length)
      return null;
    const firstModule = activeQuoteItem.composition.modules[0];
    const rec = recipes.find((r) => r.id === firstModule.recipeId);
    return rec && !isComplementaryRecipe(rec) ? rec : null;
  }, [activeQuoteItem, recipes, currentRecipeId, activeTab]);
  const openingName = activeRecipe
    ? `${activeRecipe.line} - ${activeRecipe.name}`
    : null;
  useEffect(() => {
    // Force light mode
    document.documentElement.classList.remove("dark");
    localStorage.removeItem("aristastudio-theme");
  }, []);
  useEffect(() => {
    // Si no hay datos, sesión o no está migrado no tocamos nada del auto-save a nivel nube-masivo.
    if (!isDataLoaded || !session?.user?.id) return;
    setIsSaving(true);

    const stripItemPreview = (items: QuoteItem[], maxLen: number) =>
      items.map((i) => ({
        ...i,
        previewImage:
          i.previewImage && i.previewImage.length > maxLen
            ? undefined
            : i.previewImage,
      }));

    const buildLocalPayload = (maxPreviewLen: number, stripHeavyMedia: boolean) => ({
      aluminum,
      glasses,
      blindPanels,
      accessories,
      dvhInputs,
      treatments,
      recipes: stripHeavyMedia
        ? recipes.map((r) => ({
            ...r,
            image: r.image && r.image.length > 4000 ? undefined : r.image,
          }))
        : recipes,
      config: stripHeavyMedia && config.companyLogo && config.companyLogo.length > 4000
        ? { ...config, companyLogo: undefined }
        : config,
      quotes: (stripHeavyMedia ? quotes.slice(0, 30) : quotes).map((q) => ({
        ...q,
        items: stripItemPreview(q.items, maxPreviewLen),
      })),
      customVisualTypes,
      currentWorkItems: stripItemPreview(currentWorkItems, maxPreviewLen),
    });

    const saveToLocalStorageSafely = () => {
      const storageKey = "maicol_engine_data_data_v2";
      const isLargeCloudCatalog =
        isSupabaseConfigured && Boolean(session?.user?.id) && aluminum.length > 1200;
      const attempts: Array<() => any> = [
        ...(isLargeCloudCatalog
          ? [() => buildLocalPayload(0, true)]
          : [
              () => buildLocalPayload(20000, false),
              () => buildLocalPayload(0, true),
            ]),
        () => ({
          config:
            config.companyLogo && config.companyLogo.length > 4000
              ? { ...config, companyLogo: undefined }
              : config,
          currentWorkItems: stripItemPreview(currentWorkItems, 0),
          customVisualTypes,
        }),
      ];

      for (const makePayload of attempts) {
        try {
          const serialized = JSON.stringify(makePayload());
          localStorage.setItem(storageKey, serialized);
          return;
        } catch (storageErr: any) {
          const isQuota =
            storageErr?.name === "QuotaExceededError" ||
            storageErr?.code === 22 ||
            String(storageErr?.message || "").toLowerCase().includes("quota");
          if (!isQuota) {
            console.warn("Aviso al guardar respaldo local:", storageErr?.message || storageErr);
            return;
          }
        }
      }

      // Si ni el respaldo mínimo cabe en localStorage, liberamos esa clave vieja para no bloquear futuras escrituras
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
    };

    const timer = setTimeout(async () => {
      try {
        saveToLocalStorageSafely();
        if (isSupabaseConfigured && session?.user?.id) {
          const { error: confErr } = await supabase
            .from("configuracion_usuario")
            .upsert([{ user_id: session.user.id, config_data: config }], {
              onConflict: "user_id",
            });
          if (confErr) {
            console.warn("Aviso al guardar configuración en la nube:", confErr.message);
          }
        }
      } catch (e: any) {
        console.warn("Aviso en auto-guardado:", e?.message || e);
      } finally {
        setIsSaving(false);
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [
    aluminum,
    glasses,
    blindPanels,
    accessories,
    dvhInputs,
    treatments,
    recipes,
    config,
    quotes,
    customVisualTypes,
    currentWorkItems,
    isDataLoaded,
    session,
  ]);
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setConfig((prev) => ({
          ...prev,
          companyLogo: reader.result as string,
        }));
      };
      reader.readAsDataURL(file);
    }
  };
  if (authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f1f5f9]">
        <div className="animate-pulse flex flex-col items-center gap-4">
          <div className="w-12 h-12 bg-sky-500 rounded-2xl flex items-center justify-center text-white">
            <ShieldCheck size={24} />
          </div>
          <p className="text-slate-500 font-bold text-sm uppercase tracking-widest">
            Cargando...
          </p>
        </div>
      </div>
    );
  }
  if (isStandaloneWebQuoter) {
    return (
      <PublicWebQuoter
        config={config}
        recipes={recipes}
        treatments={treatments}
        glasses={glasses}
        dvhInputs={dvhInputs}
        blindPanels={blindPanels}
        aluminum={aluminum}
        accessories={accessories}
        tenantId={
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("uid") || session?.user?.id
            : session?.user?.id
        }
        isStandalone={true}
        onSaveQuote={(newQuote) => {
          setQuotes((prev) => [newQuote, ...prev.filter((q) => q.id !== newQuote.id)]);
        }}
      />
    );
  }

  if (!session) {
    return <Auth />;
  }
  const isSuperAdmin = session.user.email === "aristastudiouno@gmail.com";
  const hasWebQuoter = Boolean(
    isSuperAdmin ||
    config.webQuoterPlanActive ||
    profile?.web_quoter_enabled
  );
  const hasStockModule = Boolean(
    isSuperAdmin ||
    config.stockModulePlanActive ||
    profile?.stock_module_enabled
  );
  if (deviceLimitReached && !isSuperAdmin) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f1f5f9] p-4">
        <div className="text-center p-8 bg-white rounded-3xl shadow-xl border border-slate-200 max-w-md w-full">
          <MonitorOff className="mx-auto text-red-500 mb-4" size={48} />
          <h2 className="text-xl font-black text-slate-800 mb-2 uppercase tracking-widest">
            Límite de Dispositivos
          </h2>
          <p className="text-slate-500 text-sm mb-6">
            Has alcanzado el límite máximo de dispositivos permitidos para tu
            cuenta. Contacta al administrador si necesitas acceder desde este
            nuevo dispositivo, o limpia tus sesiones anteriores para entrar desde este.
          </p>
          <button
            onClick={() => {
              setDeviceLimitReached(false);
              setAuthLoading(true);
              fetchProfile(session.user);
            }}
            className="w-full bg-sky-500 hover:bg-sky-600 text-white font-black uppercase tracking-widest py-3 rounded-xl transition-colors mb-2"
          >
            Reintentar
          </button>
          <button
            onClick={forceSignOut}
            className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-black uppercase tracking-widest py-3 rounded-xl transition-colors"
          >
            Cerrar y Limpiar
          </button>
        </div>
      </div>
    );
  }
  if (profile && !profile.is_active && !isSuperAdmin) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f1f5f9] p-4">
        <div className="text-center p-8 bg-white rounded-3xl shadow-xl border border-slate-200 max-w-md w-full">
          <ShieldCheck className="mx-auto text-amber-500 mb-4" size={48} />
          <h2 className="text-xl font-black text-slate-800 mb-2 uppercase tracking-widest">
            Cuenta en revisión
          </h2>
          <p className="text-slate-500 text-sm mb-8">
            Tu cuenta ha sido creada exitosamente, pero un administrador debe
            activarla para que puedas acceder al cotizador.
          </p>
          <button
            onClick={() => fetchProfile(session.user)}
            className="w-full bg-sky-500 hover:bg-sky-600 text-white font-black uppercase tracking-widest py-3 rounded-xl transition-colors mb-2"
          >
            Revisar estado
          </button>
          <button
            onClick={forceSignOut}
            className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-black uppercase tracking-widest py-3 rounded-xl transition-colors"
          >
            Cerrar y Limpiar
          </button>
        </div>
      </div>
    );
  }
  if (!profile && !isSuperAdmin) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f1f5f9] p-4">
        <div className="text-center p-8 bg-white rounded-3xl shadow-xl border border-slate-200 max-w-md w-full">
          <ShieldCheck className="mx-auto text-red-500 mb-4" size={48} />
          <h2 className="text-xl font-black text-slate-800 mb-2 uppercase tracking-widest">
            Error de Perfil
          </h2>
          <p className="text-slate-500 text-sm mb-4">
            No se pudo cargar tu perfil correctamente. El proceso de registro
            pudo haber sido interrumpido.
          </p>
          <div className="bg-red-50 text-red-600 p-3 rounded-xl text-xs font-mono mb-8 text-left overflow-hidden text-ellipsis">
            Info: {session?.user?.id || "No User ID"}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                fetchProfile(session.user);
              }}
              className="flex-1 bg-sky-500 hover:bg-sky-600 text-white font-black uppercase tracking-widest py-3 rounded-xl transition-colors"
            >
              Reintentar
            </button>
            <button
              onClick={forceSignOut}
              className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black uppercase tracking-widest py-3 rounded-xl transition-colors"
            >
              Cerrar y Limpiar
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-screen overflow-hidden bg-[#f1f5f9] text-[#0f172a] transition-colors duration-300">
      <aside
        className={`fixed lg:relative transition-all duration-300 bg-white border-r border-slate-200 flex flex-col z-50 shadow-xl h-full overflow-hidden ${isSidebarOpen ? "translate-x-0 w-64" : "-translate-x-full lg:translate-x-0 w-64 lg:w-20"}`}
      >
        <div className="p-4 flex items-center justify-between border-b border-slate-100 overflow-hidden">
          {(isSidebarOpen || window.innerWidth >= 1024) && (
            <div
              className={`flex items-center gap-2 transition-opacity duration-300 ${!isSidebarOpen && "lg:opacity-0"}`}
            >
              <div className="w-8 h-8 bg-sky-500 rounded-xl flex items-center justify-center font-black text-white shadow-lg text-lg italic">
                A
              </div>
            </div>
          )}
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="p-2 hover:bg-slate-50 rounded-xl text-slate-400 transition-all hover:text-sky-500"
          >
            {isSidebarOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto custom-scrollbar">
          {MENU_ITEMS.filter(
            (item) => item.id !== "stock" || hasStockModule,
          ).map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id);
                if (window.innerWidth < 1024) setIsSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-4 p-3 rounded-xl transition-all group border ${activeTab === item.id ? "bg-sky-500 text-white font-black shadow-lg border-sky-600" : "text-gray-500 hover:bg-slate-50 hover:text-sky-500 border-transparent hover:border-slate-100 "}`}
            >
              <div className="relative">
                <span
                  className={`shrink-0 transition-transform ${activeTab === item.id ? "scale-105" : "group-hover:scale-105"}`}
                >
                  {item.icon}
                </span>
                {item.id === "obras" && currentWorkItems.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[8px] flex items-center justify-center rounded-full animate-pulse border border-white">
                    {currentWorkItems.length}
                  </span>
                )}
              </div>
              {isSidebarOpen && (
                <span className="text-[11px] truncate uppercase font-black tracking-wider">
                  {item.label}
                </span>
              )}
            </button>
          ))}
          {/* Opción de Cotizador Web (Solo si el cliente tiene el servicio activo o es Super Admin) */}
          {hasWebQuoter && (
            <button
              onClick={() => {
                setActiveTab("web_quoter");
                if (window.innerWidth < 1024) setIsSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-4 p-3 rounded-xl transition-all group border ${
                activeTab === "web_quoter"
                  ? "bg-sky-500 text-white font-black shadow-lg border-sky-600"
                  : "text-gray-500 hover:bg-slate-50 hover:text-sky-500 border-transparent hover:border-slate-100"
              }`}
            >
              <Globe size={18} />
              {isSidebarOpen && (
                <span className="text-[11px] font-black uppercase tracking-wider">
                  Cotizador Web
                </span>
              )}
            </button>
          )}
          {/* Opción de Super Admin oculta para todos excepto para ti */}
          {isSuperAdmin && (
            <button
              onClick={() => setActiveTab("admin")}
              className={`w-full flex items-center gap-4 p-3 rounded-xl transition-all group border ${activeTab === "admin" ? "bg-red-500 text-white font-black shadow-lg border-red-600" : "text-red-500 hover:bg-red-50 border-transparent"}`}
            >
              <ShieldCheck size={18} />
              {isSidebarOpen && (
                <span className="text-[11px] font-black uppercase tracking-wider">
                  Super Admin
                </span>
              )}
            </button>
          )}
        </nav>
        <div className="p-4 border-t border-slate-100 ">
          <div
            className={`flex items-center gap-2 p-2 rounded-xl border transition-all text-[9px] font-black uppercase tracking-wider ${isSaving ? "text-sky-500 border-sky-100 bg-sky-50/50 " : "text-green-600 border-green-100 bg-green-50/50 "}`}
          >
            {isSaving ? (
              <Zap size={12} className="animate-pulse" />
            ) : (
              <ShieldCheck size={12} />
            )}
            {isSidebarOpen && (isSaving ? "Guardando..." : "Sincronizado")}
          </div>
        </div>
      </aside>
      <main className="flex-1 flex flex-col overflow-hidden relative w-full">
        {/* Modal Pop-up que se activa al abrir la app si hay mensajes activos */}
        {activePopupAnnouncement && !dismissedAnnouncementIds.includes(activePopupAnnouncement.id) && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[100] flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-200">
              {/* Encabezado según tipo de aviso */}
              <div
                className={`px-6 py-4 flex items-center justify-between text-white ${
                  activePopupAnnouncement.type === "urgent"
                    ? "bg-gradient-to-r from-red-600 to-rose-600"
                    : activePopupAnnouncement.type === "warning"
                    ? "bg-gradient-to-r from-amber-500 to-orange-500"
                    : activePopupAnnouncement.type === "success"
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600"
                    : "bg-gradient-to-r from-sky-600 to-blue-600"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white/20 rounded-xl backdrop-blur-xs">
                    <Megaphone size={20} className="text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider">
                      {activePopupAnnouncement.target_user_email ? "Mensaje para ti" : "Aviso del Administrador"}
                    </h3>
                    <p className="text-[11px] text-white/80 font-medium">
                      {new Date(activePopupAnnouncement.created_at).toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => handleDismissAnnouncement(activePopupAnnouncement.id)}
                  className="p-1.5 rounded-full hover:bg-white/20 text-white/90 hover:text-white transition-colors"
                  title="Cerrar (X)"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Cuerpo del Mensaje */}
              <div className="p-6 space-y-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full ${
                      activePopupAnnouncement.type === "urgent"
                        ? "bg-red-100 text-red-700 border border-red-200"
                        : activePopupAnnouncement.type === "warning"
                        ? "bg-amber-100 text-amber-800 border border-amber-200"
                        : activePopupAnnouncement.type === "success"
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                        : "bg-sky-100 text-sky-800 border border-sky-200"
                    }`}
                  >
                    {activePopupAnnouncement.type === "urgent"
                      ? "🚨 Importante / Urgente"
                      : activePopupAnnouncement.type === "warning"
                      ? "⚠️ Alerta"
                      : activePopupAnnouncement.type === "success"
                      ? "✨ Novedad"
                      : "ℹ️ Información"}
                  </span>

                  {activePopupAnnouncement.target_user_email ? (
                    <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-purple-100 text-purple-700 border border-purple-200 flex items-center gap-1">
                      <User size={11} /> Para: {activePopupAnnouncement.target_user_email}
                    </span>
                  ) : (
                    <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      🌐 Comunicado para todos
                    </span>
                  )}
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-slate-800 text-sm font-medium leading-relaxed whitespace-pre-wrap max-h-72 overflow-y-auto shadow-inner">
                  {activePopupAnnouncement.message}
                </div>

                <p className="text-[11px] text-slate-400 font-medium italic">
                  💡 Puedes cerrar este mensaje para continuar trabajando. Volverá a activarse cuando vuelvas a ingresar a la app hasta que sea desactivado por el administrador.
                </p>

                <div className="pt-2 flex justify-end">
                  <button
                    onClick={() => handleDismissAnnouncement(activePopupAnnouncement.id)}
                    className={`w-full py-3 px-6 rounded-xl text-white font-black uppercase text-xs tracking-widest shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 active:scale-98 ${
                      activePopupAnnouncement.type === "urgent"
                        ? "bg-red-600 hover:bg-red-700"
                        : activePopupAnnouncement.type === "warning"
                        ? "bg-amber-600 hover:bg-amber-700"
                        : activePopupAnnouncement.type === "success"
                        ? "bg-emerald-600 hover:bg-emerald-700"
                        : "bg-sky-600 hover:bg-sky-700"
                    }`}
                  >
                    <Check size={16} /> Entendido / Cerrar Mensaje
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Banner superior con botón de cerrar para sacar el anuncio durante la sesión */}
        {visibleAnnouncements.length > 0 && (
          <div className="z-40 w-full flex flex-col animate-in slide-in-from-top-4">
            {visibleAnnouncements.map((ann) => (
              <div
                key={ann.id}
                className={`w-full px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm font-medium border-b shadow-xs transition-colors ${
                  ann.type === "urgent"
                    ? "bg-red-50 text-red-900 border-red-200"
                    : ann.type === "warning"
                    ? "bg-amber-50 text-amber-900 border-amber-200"
                    : ann.type === "success"
                    ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                    : "bg-sky-50 text-sky-900 border-sky-200"
                }`}
              >
                <div className="flex items-center gap-2.5 overflow-hidden pr-3">
                  <Megaphone size={16} className="shrink-0 text-current opacity-80" />
                  {ann.target_user_email && (
                    <span className="shrink-0 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/80 border border-current/20 shadow-xs">
                      👤 Para ti
                    </span>
                  )}
                  <p className="whitespace-pre-wrap truncate sm:whitespace-normal font-semibold">
                    {ann.message}
                  </p>
                </div>
                <button
                  onClick={() => handleDismissAnnouncement(ann.id)}
                  className="p-1 rounded-lg hover:bg-black/5 text-current/70 hover:text-current transition-colors shrink-0 ml-2"
                  title="Cerrar este aviso por esta sesión"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
        {isSidebarOpen && window.innerWidth < 1024 && (
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 lg:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 lg:px-6 shadow-sm z-10 transition-colors">
          <div className="flex items-center gap-3 lg:gap-4">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 hover:bg-slate-50 rounded-xl text-slate-400"
            >
              <Menu size={20} />
            </button>
            <h1 className="text-xs lg:text-sm font-black uppercase tracking-[0.1em] lg:tracking-[0.2em] text-[#0f172a] truncate max-w-[150px] lg:max-w-none">
              {activeTab === "quoter" ? (
                <div className="flex items-center shrink-0">
                  <span className="font-black tracking-tighter text-lg leading-none text-[#0f172a] ">
                    ARISTA
                  </span>
                  <span className="font-light tracking-normal text-lg leading-none text-sky-500">
                    STUDIO
                  </span>
                  <span className="ml-2 bg-slate-50 text-slate-400 text-[10px] px-1.5 py-0.5 rounded font-mono border border-slate-200 lowercase">
                    v1.4.2
                  </span>
                </div>
              ) : (
                MENU_ITEMS.find((m) => m.id === activeTab)?.label ||
                (activeTab === "web_quoter" ? "Cotizador Web" : activeTab)
              )}
            </h1>
            {announcements.length > 0 && (
              <button
                onClick={() => {
                  const first = announcements[0];
                  if (first) {
                    setDismissedAnnouncementIds((prev) => prev.filter((id) => id !== first.id));
                    setActivePopupAnnouncement(first);
                  }
                }}
                className="relative p-2 hover:bg-slate-100 rounded-xl text-slate-500 hover:text-sky-600 transition-colors"
                title="Ver avisos y comunicados"
              >
                <Bell size={18} />
                {visibleAnnouncements.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-rose-500 rounded-full ring-2 ring-white animate-pulse" />
                )}
              </button>
            )}
          </div>
          <div className="flex items-center gap-3 lg:gap-6">
            {activeTab === "quoter" && (
              <div className="hidden sm:flex items-center gap-2 animate-in fade-in slide-in-from-right-2">
                {openingName && (
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-sky-50 rounded-lg border border-sky-100 ">
                    <Tag size={12} className="text-sky-500" />
                    <span className="text-[9px] lg:text-[10px] font-black uppercase tracking-widest text-sky-600 ">
                      {openingName}
                    </span>
                  </div>
                )}
                <button
                  onClick={() =>
                    setTriggerQuoterAction({ action: "nuevo", ts: Date.now() })
                  }
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-[9px] lg:text-[10px] font-black uppercase tracking-widest transition-colors flex items-center gap-1.5"
                >
                  <div className="w-3 h-3 border-2 border-current rounded-sm"></div>
                  Nuevo
                </button>
                <button
                  onClick={() =>
                    setTriggerQuoterAction({ action: "cargar", ts: Date.now() })
                  }
                  className={`px-3 py-1.5 ${isEditingItem ? "bg-amber-500 hover:bg-amber-600 text-white" : "bg-sky-600 hover:bg-sky-700 text-white"} rounded-lg text-[9px] lg:text-[10px] font-black uppercase tracking-widest shadow-sm transition-all active:scale-95 flex items-center gap-1.5`}
                >
                  {isEditingItem ? (
                    <>
                      <Check size={14} /> Guardar
                    </>
                  ) : (
                    <>
                      <Plus size={14} /> A Obra
                    </>
                  )}
                </button>
              </div>
            )}
            <div className="flex items-center gap-3 lg:gap-4">
              <div className="flex flex-col items-end">
                <span className="text-[7px] lg:text-[8px] text-slate-400 uppercase font-black tracking-widest">
                  P. ALU
                </span>
                <span className="text-xs lg:text-sm font-mono text-sky-600 font-black">
                  ${(config.aluminumPricePerKg || 0).toFixed(2)}
                </span>
              </div>
              <div className="hidden sm:flex flex-col items-end pl-3 lg:pl-4 border-l border-slate-100 ">
                <span className="text-[7px] lg:text-[8px] text-slate-400 uppercase font-black tracking-widest">
                  MARGEN
                </span>
                <span className="text-xs lg:text-sm font-mono text-emerald-600 font-black">
                  +{config.laborPercentage}%
                </span>
              </div>
              <div className="pl-3 lg:pl-4 border-l border-slate-100 ">
                <button
                  onClick={() => {
                    if (isSupabaseConfigured) supabase.auth.signOut();
                    else setSession(null);
                  }}
                  className="p-2 hover:bg-red-50 rounded-xl text-slate-400 hover:text-red-500 transition-colors"
                  title="Cerrar sesión"
                >
                  <LogOut size={18} />
                </button>
              </div>
            </div>
          </div>
        </header>
        <section className="flex-1 overflow-y-auto p-4 lg:p-6 custom-scrollbar bg-[#f8fafc] ] transition-colors">
          <div className={activeTab === "database" ? "h-full" : "hidden"}>
            <DatabaseCRUD
              aluminum={aluminum}
              setAluminum={setAluminum}
              glasses={glasses}
              setGlasses={setGlasses}
              blindPanels={blindPanels}
              setBlindPanels={setBlindPanels}
              accessories={accessories}
              setAccessories={setAccessories}
              dvhInputs={dvhInputs}
              setDvhInputs={setDvhInputs}
              treatments={treatments}
              setTreatments={setTreatments}
              config={config}
              setConfig={setConfig}
              session={session}
              recipes={recipes}
              setRecipes={setRecipes}
              quotes={quotes}
            />
          </div>
          <div className={activeTab === "recipes" ? "h-full" : "hidden"}>
            <ProductRecipeEditor
              recipes={recipes}
              setRecipes={setRecipes}
              aluminum={aluminum}
              setAluminum={setAluminum}
              accessories={accessories}
              setAccessories={setAccessories}
              customVisualTypes={customVisualTypes}
              setCustomVisualTypes={setCustomVisualTypes}
              glasses={glasses}
              treatments={treatments}
              dvhInputs={dvhInputs}
              config={config}
              userId={session?.user?.id}
            />
          </div>
          <div className={activeTab === "quoter" ? "h-full" : "hidden"}>
            <QuotingModule
              triggerAction={triggerQuoterAction}
              recipes={recipes}
              aluminum={aluminum}
              glasses={glasses}
              blindPanels={blindPanels}
              setBlindPanels={setBlindPanels}
              accessories={accessories}
              dvhInputs={dvhInputs}
              treatments={treatments}
              config={config}
              quotes={quotes}
              setQuotes={setQuotes}
              onUpdateActiveItem={setActiveQuoteItem}
              onEditingChange={setIsEditingItem}
              onRecipeChange={setCurrentRecipeId}
              currentWorkItems={currentWorkItems}
              setCurrentWorkItems={setCurrentWorkItems}
              userId={session?.user?.id}
            />
          </div>
          <div className={activeTab === "obras" ? "h-full" : "hidden"}>
            <ObrasModule
              items={currentWorkItems}
              setItems={setCurrentWorkItems}
              quotes={quotes}
              setQuotes={setQuotes}
              recipes={recipes}
              config={config}
              setConfig={setConfig}
              aluminum={aluminum}
              blindPanels={blindPanels}
              onEditItem={handleEditQuoteItem}
              activeQuote={activeQuote}
              setActiveQuote={setActiveQuote}
            />
          </div>
          <div className={activeTab === "history" ? "h-full" : "hidden"}>
            <QuotesHistory
              quotes={quotes}
              setQuotes={setQuotes}
              config={config}
              recipes={recipes}
              aluminum={aluminum}
              accessories={accessories}
              glasses={glasses}
              dvhInputs={dvhInputs}
              treatments={treatments}
              blindPanels={blindPanels}
              onEditQuote={handleEditQuote}
              stockItems={hasStockModule ? stockItems : []}
              onDeductQuoteStock={hasStockModule ? handleDeductQuoteStock : undefined}
            />
          </div>
          {hasStockModule && (
            <div className={activeTab === "stock" ? "h-full" : "hidden"}>
              <StockSalesModule
                stockItems={stockItems}
                movements={stockMovements}
                counterSales={counterSales}
                stockClients={stockClients}
                cloudReady={stockCloudReady}
                isSupabaseConfigured={isSupabaseConfigured}
                aluminum={aluminum}
                glasses={glasses}
                accessories={accessories}
                treatments={treatments}
                recipes={recipes}
                config={config}
                setConfig={setConfig}
                onAddOrAdjustStock={handleAddOrAdjustStock}
                onDeleteStockItem={handleDeleteStockItem}
                onConfirmCounterSale={handleConfirmCounterSale}
                onSaveCounterBudget={handleSaveCounterBudget}
                onConfirmCreditNote={handleConfirmCreditNote}
                onDeleteCounterDocument={handleDeleteCounterDocument}
                onUpdateCounterSale={handleUpdateCounterSale}
                onSaveStockClient={handleSaveStockClient}
                onDeleteStockClient={handleDeleteStockClient}
              />
            </div>
          )}
          {isSuperAdmin && (
            <div className={activeTab === "admin" ? "h-full" : "hidden"}>
              <SuperAdminDashboard
                currentUserId={session.user.id}
                onCurrentUserDataUpdated={() => {
                  fetchFromTables(session.user.id).then((freshData) => {
                    if (freshData) hydrateData(freshData);
                  });
                }}
              />
            </div>
          )}
          {hasWebQuoter && (
            <div className={activeTab === "web_quoter" ? "h-full" : "hidden"}>
              <WebQuoterSettings
                config={config}
                setConfig={setConfig}
                recipes={recipes}
                treatments={treatments}
                glasses={glasses}
                dvhInputs={dvhInputs}
                blindPanels={blindPanels}
                aluminum={aluminum}
                userId={session?.user?.id}
                onOpenPublicPreview={() => setShowPublicPreview(true)}
              />
            </div>
          )}
          <div className={activeTab === "config" ? "h-full" : "hidden"}>
            <div className="max-w-4xl mx-auto space-y-2 animate-in fade-in slide-in-from-bottom-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="bg-white ] p-3 rounded-2xl border border-slate-200 shadow-sm space-y-2">
                  <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-600 flex items-center gap-2 border-b pb-1">
                    <Zap size={14} /> Económicos y Técnicos
                  </h2>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1">
                        Alu Crudo ($/KG)
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.aluminumPricePerKg ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            aluminumPricePerKg: parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1">
                        Desperdicio Alu %
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.aluminumWastePercentage ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            aluminumWastePercentage: parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1">
                        Margen Obra %
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.laborPercentage ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            laborPercentage: parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    {hasStockModule && (
                      <>
                        <div className="space-y-0.5">
                          <label className="text-[8px] font-black text-emerald-600 uppercase tracking-widest px-1">
                            Margen Venta Stock %
                          </label>
                          <input
                            type="number"
                            className="w-full bg-emerald-50 border border-emerald-200 p-1 rounded-lg font-mono text-xs font-bold text-emerald-800"
                            value={config.stockSalesMarginPercentage ?? 35}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                stockSalesMarginPercentage:
                                  parseFloat(e.target.value) || 0,
                              })
                            }
                          />
                        </div>
                        <div className="space-y-0.5">
                          <label className="text-[8px] font-black text-indigo-600 uppercase tracking-widest px-1">
                            Desc. General Stock %
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            className="w-full bg-indigo-50 border border-indigo-200 p-1 rounded-lg font-mono text-xs font-bold text-indigo-800"
                            value={config.stockGeneralDiscountPercentage ?? 0}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                stockGeneralDiscountPercentage: Math.max(
                                  0,
                                  Math.min(100, parseFloat(e.target.value) || 0),
                                ),
                              })
                            }
                          />
                        </div>
                      </>
                    )}
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1">
                        IVA %
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.taxRate ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            taxRate: parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1">
                        Hoja Corte (mm)
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.discWidth ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            discWidth: parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1">
                        Ciego ($/M2)
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.blindPanelPricePerM2 ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            blindPanelPricePerM2:
                              parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1">
                        Incremento Ciego %
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.blindPanelExtraIncrement ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            blindPanelExtraIncrement:
                              parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-1">
                        <Wind size={8} /> Tela Mosq. ($/M2)
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.meshPricePerM2 ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            meshPricePerM2: parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-1">
                        <Layers size={8} /> Lámina Esmerilada ($/M2)
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.frostedFilmPricePerM2 ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            frostedFilmPricePerM2: parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-1">
                        <Scissors size={8} /> Borde Pulido ($/ML)
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.polishedEdgePricePerMeter ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            polishedEdgePricePerMeter: parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-1">
                        Incremento Baranda %
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.handrailExtraIncrement ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            handrailExtraIncrement:
                              parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-1">
                        Incremento Mampara %
                      </label>
                      <input
                        type="number"
                        className="w-full bg-slate-50 border p-1 rounded-lg font-mono text-xs font-bold "
                        value={config.mamparaExtraIncrement ?? ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            mamparaExtraIncrement:
                              parseFloat(e.target.value) || 0,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
                <div className="bg-white ] p-3 rounded-2xl border border-slate-200 shadow-sm space-y-2">
                  <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-600 flex items-center gap-2 border-b pb-1">
                    <Building2 size={14} /> Identidad Corporativa
                  </h2>
                  <div className="space-y-1">
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase px-1">
                        Nombre Comercial
                      </label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border p-1 rounded-lg text-xs font-bold "
                        value={config.companyName || ""}
                        onChange={(e) =>
                          setConfig({ ...config, companyName: e.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase px-1">
                        Dirección Legal/Planta
                      </label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border p-1 rounded-lg text-xs font-bold "
                        value={config.companyAddress || ""}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            companyAddress: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase px-1">
                        Teléfono Contacto
                      </label>
                      <input
                        type="text"
                        className="w-full bg-slate-50 border p-1 rounded-lg text-xs font-bold "
                        value={config.companyPhone || ""}
                        onChange={(e) =>
                          setConfig({ ...config, companyPhone: e.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase px-1">
                        Aclaraciones de Pie de Presupuesto
                      </label>
                      <textarea
                        rows={8}
                        className="w-full bg-slate-50 border p-2 rounded-lg text-xs font-bold resize-y min-h-[150px]"
                        value={config.quoteFooterNotes || ""}
                        onChange={(e) =>
                          setConfig({ ...config, quoteFooterNotes: e.target.value })
                        }
                      />
                    </div>
                    <div className="pt-0.5">
                      <label className="flex items-center gap-2 cursor-pointer bg-sky-50 text-sky-600 p-2 rounded-lg border border-sky-100 hover:bg-sky-100 transition-all">
                        <Upload size={14} />
                        <span className="text-[9px] font-black uppercase tracking-widest">
                          Subir Logo de Empresa
                        </span>
                        <input
                          type="file"
                          className="hidden"
                          accept="image/*"
                          onChange={handleLogoUpload}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Modal de Previsualización del Cotizador Web */}
      {showPublicPreview && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs">
          <PublicWebQuoter
            config={config}
            recipes={recipes}
            treatments={treatments}
            glasses={glasses}
            dvhInputs={dvhInputs}
            blindPanels={blindPanels}
            aluminum={aluminum}
            accessories={accessories}
            tenantId={session?.user?.id}
            onClosePreview={() => setShowPublicPreview(false)}
            onSaveQuote={(newQuote) => {
              setQuotes((prev) => [newQuote, ...prev.filter((q) => q.id !== newQuote.id)]);
            }}
          />
        </div>
      )}

      <style>{` .report-btn { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 12px; border-radius: 12px; transition: all 0.2s; border: 1px solid transparent; } .report-btn:hover { background-color: #f1f5f9; border-color: #e2e8f0; } .dark .report-btn:hover { background-color: #1e293b; border-color: #334155; } .icon-style { color: #64748b; transition: color 0.2s; } .report-btn:hover .icon-style { color: #0ea5e9; } .label-style { font-size: 7px; font-weight: 900; color: #94a3b8; letter-spacing: 0.1em; transition: color 0.2s; } .report-btn:hover .label-style { color: #0ea5e9; } `}</style>
    </div>
  );
};
export default App;
