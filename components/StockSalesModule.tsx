import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Boxes,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Edit3,
  FileText,
  History,
  Layers,
  MapPin,
  Package,
  Percent,
  Phone,
  Plus,
  Receipt,
  RotateCcw,
  Save,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  UserPlus,
  Users,
  Wallet,
  Wind,
  X,
} from "lucide-react";
import {
  Accessory,
  AluminumProfile,
  AluminumSaleMode,
  CounterSale,
  CounterSaleItem,
  DeliveryStatus,
  Glass,
  GlassSaleMode,
  GlobalConfig,
  ProductRecipe,
  StockCategory,
  StockClient,
  StockDeliveryRecord,
  StockItem,
  StockMovement,
  StockPaymentMethod,
  StockPaymentRecord,
  Treatment,
} from "../types";
import {
  StockCatalogRow,
  buildMergedInventoryRows,
  buildStockMatchKey,
  computeAccessoryCounterSaleLine,
  computeAluminumCounterSaleLine,
  computeGlassCounterSaleLine,
  computeSaleDeliveryStatus,
  computeSalePaymentStatus,
  findMatchingStockItem,
  getEffectiveStockGeneralDiscount,
  getEffectiveStockMargin,
  getKnownLines,
  getPaymentMethodLabel,
  getSaleItemDeliveredQty,
  getSaleItemPendingQty,
  getSalePaidAmount,
  getSalePendingBalance,
  getStockItemDbPricing,
  inferProfileLinesMap,
  normalizeBarLengthMeters,
  normalizeClientNameKey,
  normalizeStockLine,
  refreshCounterSaleCartPrices,
  resolveCounterDocumentType,
} from "../services/stockService";
import { generateCounterSalePDF } from "../services/pdfGenerator";

interface Props {
  stockItems: StockItem[];
  movements: StockMovement[];
  counterSales: CounterSale[];
  stockClients: StockClient[];
  cloudReady: boolean;
  isSupabaseConfigured: boolean;
  aluminum: AluminumProfile[];
  glasses: Glass[];
  accessories: Accessory[];
  treatments: Treatment[];
  recipes: ProductRecipe[];
  config: GlobalConfig;
  setConfig: React.Dispatch<React.SetStateAction<GlobalConfig>>;
  onAddOrAdjustStock: (params: {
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
  }) => Promise<void>;
  onDeleteStockItem: (stockItemId: string) => Promise<void>;
  onConfirmCounterSale: (
    sale: CounterSale,
    sourceBudgetId?: string,
  ) => Promise<void>;
  onSaveCounterBudget: (budget: CounterSale) => Promise<void>;
  onConfirmCreditNote: (creditNote: CounterSale) => Promise<void>;
  onDeleteCounterDocument: (docId: string) => Promise<void>;
  onUpdateCounterSale: (updatedSale: CounterSale) => Promise<void>;
  onSaveStockClient: (client: StockClient) => Promise<void>;
  onDeleteStockClient: (clientId: string) => Promise<void>;
}

const ITEMS_PER_PAGE = 50;

const StockSalesModule: React.FC<Props> = ({
  stockItems,
  movements,
  counterSales,
  stockClients,
  aluminum,
  glasses,
  accessories,
  treatments,
  recipes,
  config,
  setConfig,
  onAddOrAdjustStock,
  onDeleteStockItem,
  onConfirmCounterSale,
  onSaveCounterBudget,
  onConfirmCreditNote,
  onDeleteCounterDocument,
  onUpdateCounterSale,
  onSaveStockClient,
  onDeleteStockClient,
}) => {
  const [subTab, setSubTab] = useState<"inventory" | "pos" | "clients" | "history">("pos");
  const [historySubTab, setHistorySubTab] = useState<
    "sales" | "budgets" | "credit_notes" | "movements"
  >("sales");

  // --- Inventario filtros ---
  const [catFilter, setCatFilter] = useState<"all" | StockCategory>("all");
  const [lineFilter, setLineFilter] = useState<string>("all");
  const [colorFilter, setColorFilter] = useState<string>("all");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [onlyLoadedStock, setOnlyLoadedStock] = useState(false);
  const [invSearch, setInvSearch] = useState("");
  const [invPage, setInvPage] = useState(1);

  // --- Modal de Ingreso / Ajuste de Stock ---
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [modalCategory, setModalCategory] = useState<StockCategory>("aluminum");
  const [modalSearch, setModalSearch] = useState("");
  const [modalItemId, setModalItemId] = useState("");
  const [modalLine, setModalLine] = useState("");
  const [modalCustomLine, setModalCustomLine] = useState("");
  const [modalColorId, setModalColorId] = useState(treatments[0]?.id || "default");
  const [modalInputUnitMode, setModalInputUnitMode] = useState<"stock_unit" | "alt_unit">("stock_unit");
  const [modalQty, setModalQty] = useState<string>("1");
  const [modalMinStock, setModalMinStock] = useState<string>("2");
  const [modalMode, setModalMode] = useState<"entrada" | "ajuste_exacto">("entrada");
  const [modalNote, setModalNote] = useState("Ingreso de mercadería");
  const [isSubmittingStock, setIsSubmittingStock] = useState(false);

  // --- POS / Venta Mostrador ---
  const [posCategory, setPosCategory] = useState<StockCategory>("aluminum");
  const [posSearch, setPosSearch] = useState("");
  const [posLineFilter, setPosLineFilter] = useState<string>("all");
  const [posOnlyWithStock, setPosOnlyWithStock] = useState(false);
  const [posSelectedId, setPosSelectedId] = useState("");
  const [posLine, setPosLine] = useState("");
  const [posCustomLine, setPosCustomLine] = useState("");
  const [posColorId, setPosColorId] = useState(treatments[0]?.id || "default");
  const [posAluMode, setPosAluMode] = useState<AluminumSaleMode>("barra");
  const [posGlassMode, setPosGlassMode] = useState<GlassSaleMode>("corte");
  const [posCutW, setPosCutW] = useState<string>("1000");
  const [posCutH, setPosCutH] = useState<string>("1000");
  const [posAccUnit, setPosAccUnit] = useState<string>("un");
  const [posQty, setPosQty] = useState<string>("1");
  const [posAllowManualPrice, setPosAllowManualPrice] = useState<boolean>(false);
  const [posManualPrice, setPosManualPrice] = useState<string>("");
  const [cart, setCart] = useState<CounterSaleItem[]>([]);
  const [saleClientId, setSaleClientId] = useState<string>("");
  const [saleClientName, setSaleClientName] = useState("Consumidor Final");
  const [saleClientPhone, setSaleClientPhone] = useState("");
  const [posPaymentMethod, setPosPaymentMethod] =
    useState<StockPaymentMethod>("efectivo");
  const [posDeliveryMode, setPosDeliveryMode] = useState<DeliveryStatus>("entregado");
  const [posPartialDelivered, setPosPartialDelivered] = useState<Record<string, string>>({});
  const [saleDiscountPct, setSaleDiscountPct] = useState<string>("0");
  const [saleIncludeTax, setSaleIncludeTax] = useState<boolean>(false);
  const [saleNotes, setSaleNotes] = useState("");
  const [autoDownloadPdf, setAutoDownloadPdf] = useState(true);
  const [isSubmittingSale, setIsSubmittingSale] = useState(false);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editingBudgetNumber, setEditingBudgetNumber] = useState<string | null>(null);

  // --- Cuentas de Clientes ---
  const [clientSearch, setClientSearch] = useState("");
  const [clientFilter, setClientFilter] = useState<
    "all" | "with_debt" | "pending_delivery" | "with_budgets"
  >("all");
  const [selectedClientKey, setSelectedClientKey] = useState<string>("");
  const [clientDetailTab, setClientDetailTab] = useState<"sales_deliveries" | "credit_notes" | "budgets" | "timeline">("sales_deliveries");
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [clientModalAssignToPos, setClientModalAssignToPos] = useState(false);
  const [editingClientRecord, setEditingClientRecord] = useState<StockClient | null>(null);
  const [clientFormName, setClientFormName] = useState("");
  const [clientFormPhone, setClientFormPhone] = useState("");
  const [clientFormCuit, setClientFormCuit] = useState("");
  const [clientFormAddress, setClientFormAddress] = useState("");
  const [clientFormEmail, setClientFormEmail] = useState("");
  const [clientFormNotes, setClientFormNotes] = useState("");
  const [clientFormUseIndivDiscount, setClientFormUseIndivDiscount] = useState(false);
  const [clientFormIndivDiscountPct, setClientFormIndivDiscountPct] = useState("0");
  const [accountDiscountDraft, setAccountDiscountDraft] = useState("0");
  const [accountDiscountSavedFlash, setAccountDiscountSavedFlash] = useState(false);
  const [isSavingClient, setIsSavingClient] = useState(false);

  // --- Modal de Entregas ---
  const [deliveryModalSaleId, setDeliveryModalSaleId] = useState<string | null>(null);
  const [deliveryInputQtys, setDeliveryInputQtys] = useState<Record<string, string>>({});
  const [deliveryNote, setDeliveryNote] = useState("Retiro en mostrador");
  const [isSavingDelivery, setIsSavingDelivery] = useState(false);

  // --- Modal de Cobro / Registrar Pago (Cuenta Corriente) ---
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentModalAccountKey, setPaymentModalAccountKey] = useState<string>("");
  const [paymentModalTargetSaleId, setPaymentModalTargetSaleId] = useState<string>("");
  const [paymentModalAmount, setPaymentModalAmount] = useState<string>("");
  const [paymentModalMethod, setPaymentModalMethod] = useState<
    "efectivo" | "transferencia"
  >("efectivo");
  const [paymentModalNote, setPaymentModalNote] = useState<string>(
    "Pago a cuenta corriente",
  );
  const [isSavingPayment, setIsSavingPayment] = useState(false);

  // --- Modal Nota de Crédito por Devolución / Cambio ---
  const [ncModalOpen, setNcModalOpen] = useState(false);
  const [ncCreditKind, setNcCreditKind] = useState<"devolucion" | "cambio">("devolucion");
  const [ncProceedToPosAfter, setNcProceedToPosAfter] = useState(false);
  const [ncSourceType, setNcSourceType] = useState<"from_sale" | "direct">("from_sale");
  const [ncSourceSaleId, setNcSourceSaleId] = useState<string>("");
  const [ncReturnQtys, setNcReturnQtys] = useState<Record<string, string>>({});
  const [ncDirectItems, setNcDirectItems] = useState<CounterSaleItem[]>([]);
  const [ncDirectCat, setNcDirectCat] = useState<StockCategory>("aluminum");
  const [ncDirectSearch, setNcDirectSearch] = useState("");
  const [ncDirectItemId, setNcDirectItemId] = useState("");
  const [ncDirectLine, setNcDirectLine] = useState("GENERAL");
  const [ncDirectCustomLine, setNcDirectCustomLine] = useState("");
  const [ncDirectColorId, setNcDirectColorId] = useState(treatments[0]?.id || "default");
  const [ncDirectAluMode, setNcDirectAluMode] = useState<AluminumSaleMode>("barra");
  const [ncDirectQty, setNcDirectQty] = useState("1");
  const [ncClientId, setNcClientId] = useState<string>("");
  const [ncClientName, setNcClientName] = useState("Consumidor Final");
  const [ncClientPhone, setNcClientPhone] = useState("");
  const [ncRestock, setNcRestock] = useState(true);
  const [ncNotes, setNcNotes] = useState("Devolución de material sin uso");
  const [ncAutoPdf, setNcAutoPdf] = useState(true);
  const [isSubmittingNc, setIsSubmittingNc] = useState(false);

  const stockMargin = getEffectiveStockMargin(config);
  const stockGeneralDiscount = getEffectiveStockGeneralDiscount(config);
  const profileLinesMap = useMemo(() => inferProfileLinesMap(recipes), [recipes]);
  const knownLines = useMemo(
    () => getKnownLines(recipes, stockItems),
    [recipes, stockItems],
  );

  const activePosClient = useMemo(
    () =>
      saleClientId
        ? stockClients.find((c) => c.id === saleClientId)
        : undefined,
    [saleClientId, stockClients],
  );
  const isPosIndividualDiscountActive = Boolean(
    activePosClient?.useIndividualDiscount,
  );

  // Mantener el descuento del POS sincronizado con la cuenta o el descuento general
  useEffect(() => {
    if (isPosIndividualDiscountActive && activePosClient) {
      setSaleDiscountPct(
        String(Number(activePosClient.individualDiscountPercentage ?? 0)),
      );
    } else if (!editingBudgetId) {
      setSaleDiscountPct(String(stockGeneralDiscount));
    }
  }, [
    isPosIndividualDiscountActive,
    activePosClient,
    stockGeneralDiscount,
    editingBudgetId,
  ]);

  // Mantener los precios del carrito sincronizados con la Base de Datos y el Índice de Stock
  useEffect(() => {
    setCart((prev) => {
      if (prev.length === 0) return prev;
      const refreshed = refreshCounterSaleCartPrices(prev, {
        aluminum,
        glasses,
        accessories,
        treatments,
        config,
      });
      const changed = refreshed.some(
        (it, idx) =>
          it.unitPrice !== prev[idx].unitPrice ||
          it.suggestedUnitPrice !== prev[idx].suggestedUnitPrice ||
          it.baseCostTotal !== prev[idx].baseCostTotal ||
          it.subtotal !== prev[idx].subtotal,
      );
      return changed ? refreshed : prev;
    });
  }, [aluminum, glasses, accessories, treatments, config]);

  const confirmedSales = useMemo(
    () =>
      counterSales.filter((s) => resolveCounterDocumentType(s) === "venta"),
    [counterSales],
  );
  const savedBudgets = useMemo(
    () =>
      counterSales.filter(
        (s) => resolveCounterDocumentType(s) === "presupuesto",
      ),
    [counterSales],
  );
  const creditNotes = useMemo(
    () =>
      counterSales.filter(
        (s) => resolveCounterDocumentType(s) === "nota_credito",
      ),
    [counterSales],
  );

  // --- Agregación de Cuentas de Clientes ---
  interface ClientAccountSummary {
    key: string;
    client?: StockClient;
    name: string;
    phone: string;
    isConsumidorFinal: boolean;
    sales: CounterSale[];
    budgets: CounterSale[];
    creditNotes: CounterSale[];
    grossSold: number;
    totalPaid: number;
    totalCredited: number;
    netTotal: number;
    pendingDebt: number;
    pendingDeliverySalesCount: number;
    pendingItemsCount: number;
    lastActivityAt: string;
  }

  const clientAccounts = useMemo<ClientAccountSummary[]>(() => {
    const byKey = new Map<string, ClientAccountSummary>();
    const clientById = new Map<string, StockClient>();
    const clientByNameKey = new Map<string, StockClient>();

    stockClients.forEach((c) => {
      clientById.set(c.id, c);
      clientByNameKey.set(normalizeClientNameKey(c.name), c);
      const key = `id::${c.id}`;
      byKey.set(key, {
        key,
        client: c,
        name: c.name,
        phone: c.phone || "",
        isConsumidorFinal: false,
        sales: [],
        budgets: [],
        creditNotes: [],
        grossSold: 0,
        totalPaid: 0,
        totalCredited: 0,
        netTotal: 0,
        pendingDebt: 0,
        pendingDeliverySalesCount: 0,
        pendingItemsCount: 0,
        lastActivityAt: c.updatedAt || c.createdAt,
      });
    });

    counterSales.forEach((doc) => {
      const matchedClient =
        (doc.clientId && clientById.get(doc.clientId)) ||
        clientByNameKey.get(normalizeClientNameKey(doc.clientName));
      const normName = normalizeClientNameKey(doc.clientName);
      const isCF = !matchedClient && normName === "consumidor final";
      const key = matchedClient ? `id::${matchedClient.id}` : `name::${normName}`;

      let acc = byKey.get(key);
      if (!acc) {
        acc = {
          key,
          client: matchedClient,
          name: matchedClient?.name || doc.clientName || "Consumidor Final",
          phone: matchedClient?.phone || doc.clientPhone || "",
          isConsumidorFinal: isCF,
          sales: [],
          budgets: [],
          creditNotes: [],
          grossSold: 0,
          totalPaid: 0,
          totalCredited: 0,
          netTotal: 0,
          pendingDebt: 0,
          pendingDeliverySalesCount: 0,
          pendingItemsCount: 0,
          lastActivityAt: doc.createdAt,
        };
        byKey.set(key, acc);
      }

      if (!acc.phone && doc.clientPhone) acc.phone = doc.clientPhone;
      if (doc.createdAt > acc.lastActivityAt) acc.lastActivityAt = doc.createdAt;

      const docType = resolveCounterDocumentType(doc);
      if (docType === "venta") {
        acc.sales.push(doc);
        acc.grossSold += doc.total || 0;
        acc.totalPaid += getSalePaidAmount(doc);
        const delStatus = computeSaleDeliveryStatus(doc);
        if (delStatus !== "entregado") {
          acc.pendingDeliverySalesCount += 1;
          doc.items.forEach((it) => {
            if (getSaleItemPendingQty(it, doc) > 0.0001) {
              acc.pendingItemsCount += 1;
            }
          });
        }
      } else if (docType === "presupuesto") {
        acc.budgets.push(doc);
      } else if (docType === "nota_credito") {
        acc.creditNotes.push(doc);
        acc.totalCredited += doc.total || 0;
      }
    });

    const list = Array.from(byKey.values()).map((acc) => ({
      ...acc,
      totalPaid: Math.round(acc.totalPaid * 100) / 100,
      netTotal: Math.max(
        0,
        Math.round((acc.grossSold - acc.totalCredited) * 100) / 100,
      ),
      pendingDebt: Math.max(
        0,
        Math.round((acc.grossSold - acc.totalPaid - acc.totalCredited) * 100) /
          100,
      ),
    }));

    return list.sort((a, b) => {
      if (a.isConsumidorFinal !== b.isConsumidorFinal) {
        return a.isConsumidorFinal ? 1 : -1;
      }
      const debtDiff = (b.pendingDebt > 0.01 ? 1 : 0) - (a.pendingDebt > 0.01 ? 1 : 0);
      if (debtDiff !== 0) return debtDiff;
      if (b.pendingDeliverySalesCount !== a.pendingDeliverySalesCount) {
        return b.pendingDeliverySalesCount - a.pendingDeliverySalesCount;
      }
      return (b.lastActivityAt || "").localeCompare(a.lastActivityAt || "");
    });
  }, [stockClients, counterSales]);

  const filteredClientAccounts = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    return clientAccounts.filter((acc) => {
      if (clientFilter === "with_debt" && acc.pendingDebt <= 0.01) {
        return false;
      }
      if (clientFilter === "pending_delivery" && acc.pendingDeliverySalesCount === 0) {
        return false;
      }
      if (clientFilter === "with_budgets" && acc.budgets.length === 0) {
        return false;
      }
      if (!q) return true;
      return (
        acc.name.toLowerCase().includes(q) ||
        acc.phone.toLowerCase().includes(q) ||
        (acc.client?.cuitDni || "").toLowerCase().includes(q) ||
        (acc.client?.address || "").toLowerCase().includes(q)
      );
    });
  }, [clientAccounts, clientSearch, clientFilter]);

  const activeClientAccount = useMemo(() => {
    if (selectedClientKey) {
      const exact = clientAccounts.find((a) => a.key === selectedClientKey);
      if (exact) return exact;
    }
    return filteredClientAccounts[0] || clientAccounts[0] || null;
  }, [selectedClientKey, clientAccounts, filteredClientAccounts]);

  useEffect(() => {
    setAccountDiscountDraft(
      String(
        Number(activeClientAccount?.client?.individualDiscountPercentage ?? 0),
      ),
    );
    setAccountDiscountSavedFlash(false);
  }, [
    activeClientAccount?.key,
    activeClientAccount?.client?.individualDiscountPercentage,
  ]);

  const totalPendingDeliverySales = useMemo(
    () =>
      confirmedSales.filter((s) => computeSaleDeliveryStatus(s) !== "entregado")
        .length,
    [confirmedSales],
  );

  // --- KPIs ---
  const kpis = useMemo(() => {
    let aluBars = 0;
    let aluMeters = 0;
    let glassM2 = 0;
    let accUnits = 0;
    let lowCount = 0;

    stockItems.forEach((s) => {
      if (s.minStock > 0 && s.quantity <= s.minStock) lowCount++;
      if (s.category === "aluminum") {
        aluBars += s.quantity;
        aluMeters += s.quantity * normalizeBarLengthMeters(s.barLength);
      } else if (s.category === "glass") {
        glassM2 += s.quantity;
      } else {
        accUnits += s.quantity;
      }
    });

    const grossSales = confirmedSales.reduce((acc, s) => acc + (s.total || 0), 0);
    const totalCreditNotes = creditNotes.reduce(
      (acc, nc) => acc + (nc.total || 0),
      0,
    );
    const totalSalesRevenue = Math.max(0, grossSales - totalCreditNotes);
    return {
      aluBars,
      aluMeters,
      glassM2,
      accUnits,
      lowCount,
      totalSalesRevenue,
      salesCount: confirmedSales.length,
      budgetsCount: savedBudgets.length,
    };
  }, [stockItems, confirmedSales, creditNotes, savedBudgets]);

  const treatmentHexMap = useMemo(() => {
    const m = new Map<string, string>();
    treatments.forEach((t) => {
      if (t.hexColor) m.set(t.id, t.hexColor);
    });
    return m;
  }, [treatments]);

  // --- Inventario unificado (Stock cargado + 100% de Base de Datos) ---
  const mergedInventoryRows = useMemo(
    () =>
      buildMergedInventoryRows({
        stockItems,
        aluminum,
        glasses,
        accessories,
        profileLinesMap,
      }),
    [stockItems, aluminum, glasses, accessories, profileLinesMap],
  );

  // --- Filtrado de inventario ---
  const filteredInventory = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    const targetLineLower = lineFilter.toLowerCase();
    return mergedInventoryRows
      .filter((s) => {
        if (onlyLoadedStock && s.isCatalogOnly) return false;
        if (catFilter !== "all" && s.category !== catFilter) return false;
        if (lineFilter !== "all") {
          const primaryLineMatch =
            normalizeStockLine(s.line).toLowerCase() === targetLineLower;
          const multiLineMatch =
            s.category === "aluminum" &&
            s.isCatalogOnly &&
            (profileLinesMap.get(s.itemId) || []).some(
              (l) => l.toLowerCase() === targetLineLower,
            );
          if (!primaryLineMatch && !multiLineMatch) {
            return false;
          }
        }
        if (colorFilter !== "all" && (s.colorId || "default") !== colorFilter) {
          return false;
        }
        if (lowStockOnly && !(s.minStock > 0 && s.quantity <= s.minStock)) {
          return false;
        }
        if (q) {
          const hay =
            `${s.code} ${s.detail} ${s.line} ${s.colorName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.category !== b.category) return a.category.localeCompare(b.category);
        if ((a.line || "") !== (b.line || ""))
          return (a.line || "").localeCompare(b.line || "");
        return (a.code || "").localeCompare(b.code || "");
      });
  }, [
    mergedInventoryRows,
    onlyLoadedStock,
    catFilter,
    lineFilter,
    colorFilter,
    lowStockOnly,
    invSearch,
    profileLinesMap,
  ]);

  const totalInvPages = Math.max(
    1,
    Math.ceil(filteredInventory.length / ITEMS_PER_PAGE),
  );
  const paginatedInventory = useMemo(() => {
    const safePage = Math.min(invPage, totalInvPages);
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredInventory.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredInventory, invPage, totalInvPages]);

  // --- Búsqueda completa de catálogo para Modal y POS (sin truncado, memoizado para 3,000+ perfiles) ---
  const modalFilteredCatalog = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    if (modalCategory === "aluminum") {
      return aluminum.filter(
        (p) =>
          !q ||
          p.code.toLowerCase().includes(q) ||
          p.detail.toLowerCase().includes(q),
      );
    }
    if (modalCategory === "glass") {
      return glasses.filter(
        (g) =>
          !q ||
          g.code.toLowerCase().includes(q) ||
          g.detail.toLowerCase().includes(q),
      );
    }
    return accessories.filter(
      (a) =>
        !q ||
        a.code.toLowerCase().includes(q) ||
        a.detail.toLowerCase().includes(q),
    );
  }, [modalCategory, modalSearch, aluminum, glasses, accessories]);

  const modalCatalogOptions = useMemo(
    () =>
      modalFilteredCatalog.map((item: any) => (
        <option key={item.id} value={item.id}>
          {item.code} — {item.detail}
        </option>
      )),
    [modalFilteredCatalog],
  );

  const resolvedModalItemId = useMemo(() => {
    if (modalFilteredCatalog.some((it: any) => it.id === modalItemId)) {
      return modalItemId;
    }
    return modalFilteredCatalog[0]?.id || "";
  }, [modalFilteredCatalog, modalItemId]);

  const selectedModalProfile = useMemo(
    () =>
      modalCategory === "aluminum"
        ? aluminum.find((p) => p.id === resolvedModalItemId)
        : undefined,
    [modalCategory, aluminum, resolvedModalItemId],
  );
  const selectedModalGlass = useMemo(
    () =>
      modalCategory === "glass"
        ? glasses.find((g) => g.id === resolvedModalItemId)
        : undefined,
    [modalCategory, glasses, resolvedModalItemId],
  );
  const selectedModalAccessory = useMemo(
    () =>
      modalCategory === "accessory"
        ? accessories.find((a) => a.id === resolvedModalItemId)
        : undefined,
    [modalCategory, accessories, resolvedModalItemId],
  );

  const openStockModal = (preset?: StockCatalogRow) => {
    if (preset) {
      setModalCategory(preset.category);
      setModalItemId(preset.itemId);
      setModalSearch("");
      setModalLine(preset.line || "GENERAL");
      setModalCustomLine("");
      setModalColorId(
        preset.isCatalogOnly
          ? treatments[0]?.id || "default"
          : preset.colorId || "default",
      );
      setModalQty("1");
      setModalMinStock(
        preset.isCatalogOnly ? "2" : String(preset.minStock ?? 0),
      );
      setModalMode("entrada");
      setModalInputUnitMode("stock_unit");
      setModalNote(
        preset.isCatalogOnly ? "Carga inicial de stock" : "Reposición de stock",
      );
    } else {
      setModalCategory("aluminum");
      const firstAlu = aluminum[0];
      setModalItemId(firstAlu?.id || "");
      setModalSearch("");
      const suggestedLine = firstAlu
        ? profileLinesMap.get(firstAlu.id)?.[0] || knownLines[0] || "GENERAL"
        : knownLines[0] || "GENERAL";
      setModalLine(suggestedLine);
      setModalCustomLine("");
      setModalColorId(treatments[0]?.id || "default");
      setModalQty("1");
      setModalMinStock("2");
      setModalMode("entrada");
      setModalInputUnitMode("stock_unit");
      setModalNote("Ingreso de mercadería");
    }
    setStockModalOpen(true);
  };

  const handleSelectModalItem = (id: string) => {
    setModalItemId(id);
    if (modalCategory === "aluminum") {
      const suggested = profileLinesMap.get(id)?.[0];
      if (suggested) {
        setModalLine(suggested);
        setModalCustomLine("");
      }
    }
  };

  const effectiveModalLine =
    modalLine === "__CUSTOM__"
      ? normalizeStockLine(modalCustomLine)
      : normalizeStockLine(modalLine);

  const modalExistingStock = useMemo(() => {
    if (!resolvedModalItemId) return undefined;
    if (modalCategory === "aluminum") {
      const p = aluminum.find((a) => a.id === resolvedModalItemId);
      return findMatchingStockItem(stockItems, {
        category: "aluminum",
        itemId: resolvedModalItemId,
        code: p?.code,
        line: effectiveModalLine,
        colorId: modalColorId,
      });
    }
    if (modalCategory === "glass") {
      const g = glasses.find((x) => x.id === resolvedModalItemId);
      return findMatchingStockItem(stockItems, {
        category: "glass",
        itemId: resolvedModalItemId,
        code: g?.code,
      });
    }
    const a = accessories.find((x) => x.id === resolvedModalItemId);
    return findMatchingStockItem(stockItems, {
      category: "accessory",
      itemId: resolvedModalItemId,
      code: a?.code,
    });
  }, [
    modalCategory,
    resolvedModalItemId,
    effectiveModalLine,
    modalColorId,
    stockItems,
    aluminum,
    glasses,
    accessories,
  ]);

  const handleSaveStockEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedModalItemId || isSubmittingStock) return;
    const rawQty = Number(modalQty) || 0;
    const minStockNum = Math.max(0, Number(modalMinStock) || 0);

    setIsSubmittingStock(true);
    try {
      if (modalCategory === "aluminum" && selectedModalProfile) {
        const barLen = normalizeBarLengthMeters(selectedModalProfile.barLength);
        const qtyInBars =
          modalInputUnitMode === "alt_unit" && barLen > 0
            ? rawQty / barLen
            : rawQty;
        const tr = treatments.find((t) => t.id === modalColorId);
        await onAddOrAdjustStock({
          category: "aluminum",
          itemId: selectedModalProfile.id,
          code: selectedModalProfile.code,
          detail: selectedModalProfile.detail,
          line: effectiveModalLine,
          colorId: tr?.id || "default",
          colorName: tr?.name || "Natural / Sin Tratamiento",
          deltaQty: qtyInBars,
          unit: "barras",
          minStock: minStockNum,
          barLength: barLen,
          weightPerMeter: Number(selectedModalProfile.weightPerMeter || 0),
          movementType: modalMode === "ajuste_exacto" ? "ajuste" : "entrada",
          note: modalNote,
          setExactQty: modalMode === "ajuste_exacto",
        });
      } else if (modalCategory === "glass" && selectedModalGlass) {
        const sheetArea =
          ((Number(selectedModalGlass.width || 0) || 2500) *
            (Number(selectedModalGlass.height || 0) || 1800)) /
          1_000_000;
        const qtyInM2 =
          modalInputUnitMode === "alt_unit" ? rawQty * sheetArea : rawQty;
        await onAddOrAdjustStock({
          category: "glass",
          itemId: selectedModalGlass.id,
          code: selectedModalGlass.code,
          detail: selectedModalGlass.detail,
          line: "",
          colorId: "default",
          colorName: "",
          deltaQty: qtyInM2,
          unit: "m2",
          minStock: minStockNum,
          glassWidth: selectedModalGlass.width,
          glassHeight: selectedModalGlass.height,
          movementType: modalMode === "ajuste_exacto" ? "ajuste" : "entrada",
          note: modalNote,
          setExactQty: modalMode === "ajuste_exacto",
        });
      } else if (modalCategory === "accessory" && selectedModalAccessory) {
        await onAddOrAdjustStock({
          category: "accessory",
          itemId: selectedModalAccessory.id,
          code: selectedModalAccessory.code,
          detail: selectedModalAccessory.detail,
          line: "",
          colorId: "default",
          colorName: "",
          deltaQty: rawQty,
          unit: modalInputUnitMode === "alt_unit" ? "ml" : "un",
          minStock: minStockNum,
          movementType: modalMode === "ajuste_exacto" ? "ajuste" : "entrada",
          note: modalNote,
          setExactQty: modalMode === "ajuste_exacto",
        });
      }
      setStockModalOpen(false);
    } finally {
      setIsSubmittingStock(false);
    }
  };

  // --- POS helpers ---
  const stockedLinesByProfileKey = useMemo(() => {
    const map = new Map<string, Set<string>>();
    stockItems.forEach((s) => {
      if (s.category !== "aluminum") return;
      const ln = normalizeStockLine(s.line).toLowerCase();
      if (s.itemId) {
        if (!map.has(s.itemId)) map.set(s.itemId, new Set());
        map.get(s.itemId)!.add(ln);
      }
      const codeKey = (s.code || "").trim().toUpperCase();
      if (codeKey) {
        if (!map.has(`code:${codeKey}`)) map.set(`code:${codeKey}`, new Set());
        map.get(`code:${codeKey}`)!.add(ln);
      }
    });
    return map;
  }, [stockItems]);

  const posCatalogMatches = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    const stockedIds = new Set(
      stockItems
        .filter((s) => s.category === posCategory && s.quantity > 0)
        .map((s) => s.itemId),
    );

    if (posCategory === "aluminum") {
      const targetLineLower = posLineFilter.toLowerCase();
      return aluminum.filter((p) => {
        if (posOnlyWithStock && !stockedIds.has(p.id)) return false;
        if (posLineFilter !== "all") {
          const recLines = profileLinesMap.get(p.id) || [];
          const stkLinesById = stockedLinesByProfileKey.get(p.id);
          const stkLinesByCode = stockedLinesByProfileKey.get(
            `code:${(p.code || "").trim().toUpperCase()}`,
          );
          const hasRecipeLine = recLines.some(
            (l) => l.toLowerCase() === targetLineLower,
          );
          const hasStockLine =
            (stkLinesById && stkLinesById.has(targetLineLower)) ||
            (stkLinesByCode && stkLinesByCode.has(targetLineLower));
          const matchesGeneralFallback =
            targetLineLower === "general" &&
            recLines.length === 0 &&
            (!stkLinesById || stkLinesById.size === 0) &&
            (!stkLinesByCode || stkLinesByCode.size === 0);
          if (!hasRecipeLine && !hasStockLine && !matchesGeneralFallback) {
            return false;
          }
        }
        if (!q) return true;
        return (
          p.code.toLowerCase().includes(q) ||
          p.detail.toLowerCase().includes(q)
        );
      });
    }
    if (posCategory === "glass") {
      return glasses.filter((g) => {
        if (posOnlyWithStock && !stockedIds.has(g.id)) return false;
        if (!q) return true;
        return (
          g.code.toLowerCase().includes(q) ||
          g.detail.toLowerCase().includes(q)
        );
      });
    }
    return accessories.filter((a) => {
      if (posOnlyWithStock && !stockedIds.has(a.id)) return false;
      if (!q) return true;
      return (
        a.code.toLowerCase().includes(q) || a.detail.toLowerCase().includes(q)
      );
    });
  }, [
    posCategory,
    posSearch,
    posLineFilter,
    posOnlyWithStock,
    stockItems,
    aluminum,
    glasses,
    accessories,
    profileLinesMap,
    stockedLinesByProfileKey,
  ]);

  const posCatalogOptions = useMemo(
    () =>
      posCatalogMatches.map((item: any) => (
        <option key={item.id} value={item.id}>
          {item.code} — {item.detail}
        </option>
      )),
    [posCatalogMatches],
  );

  const posSelectedProfile = useMemo(
    () =>
      posCategory === "aluminum"
        ? posCatalogMatches.find((p) => p.id === posSelectedId) as AluminumProfile | undefined ||
          (posCatalogMatches[0] as AluminumProfile | undefined)
        : undefined,
    [posCategory, posSelectedId, posCatalogMatches],
  );
  const posSelectedGlass = useMemo(
    () =>
      posCategory === "glass"
        ? posCatalogMatches.find((g) => g.id === posSelectedId) as Glass | undefined ||
          (posCatalogMatches[0] as Glass | undefined)
        : undefined,
    [posCategory, posSelectedId, posCatalogMatches],
  );
  const posSelectedAccessory = useMemo(
    () =>
      posCategory === "accessory"
        ? posCatalogMatches.find((a) => a.id === posSelectedId) as Accessory | undefined ||
          (posCatalogMatches[0] as Accessory | undefined)
        : undefined,
    [posCategory, posSelectedId, posCatalogMatches],
  );

  const posEffectiveLine = useMemo(() => {
    if (posLine === "__CUSTOM__") return normalizeStockLine(posCustomLine);
    if (posLine.trim()) return normalizeStockLine(posLine);
    if (posLineFilter !== "all") return normalizeStockLine(posLineFilter);
    if (posSelectedProfile) {
      const fromStock = stockItems.find(
        (s) =>
          s.category === "aluminum" &&
          (s.itemId === posSelectedProfile.id ||
            s.code.toUpperCase() === posSelectedProfile.code.toUpperCase()) &&
          s.quantity > 0,
      );
      if (fromStock?.line) return fromStock.line;
      const fromRecipe = profileLinesMap.get(posSelectedProfile.id)?.[0];
      if (fromRecipe) return fromRecipe;
    }
    return knownLines[0] || "GENERAL";
  }, [
    posLine,
    posCustomLine,
    posLineFilter,
    posSelectedProfile,
    stockItems,
    profileLinesMap,
    knownLines,
  ]);

  const posMatchingStock = useMemo(() => {
    if (posCategory === "aluminum" && posSelectedProfile) {
      return findMatchingStockItem(stockItems, {
        category: "aluminum",
        itemId: posSelectedProfile.id,
        code: posSelectedProfile.code,
        line: posEffectiveLine,
        colorId: posColorId,
      });
    }
    if (posCategory === "glass" && posSelectedGlass) {
      return findMatchingStockItem(stockItems, {
        category: "glass",
        itemId: posSelectedGlass.id,
        code: posSelectedGlass.code,
      });
    }
    if (posCategory === "accessory" && posSelectedAccessory) {
      return findMatchingStockItem(stockItems, {
        category: "accessory",
        itemId: posSelectedAccessory.id,
        code: posSelectedAccessory.code,
      });
    }
    return undefined;
  }, [
    posCategory,
    posSelectedProfile,
    posSelectedGlass,
    posSelectedAccessory,
    posEffectiveLine,
    posColorId,
    stockItems,
  ]);

  const posPreviewLine = useMemo<CounterSaleItem | null>(() => {
    const qty = Math.max(0.01, Number(posQty) || 0);
    const manualNum =
      posAllowManualPrice && posManualPrice.trim() !== ""
        ? Number(posManualPrice)
        : undefined;

    if (posCategory === "aluminum" && posSelectedProfile) {
      const tr = treatments.find((t) => t.id === posColorId);
      return computeAluminumCounterSaleLine({
        profile: posSelectedProfile,
        line: posEffectiveLine,
        treatment: tr,
        saleMode: posAluMode,
        quantity: qty,
        config,
        stockItemId: posMatchingStock?.id,
        manualUnitPrice: manualNum,
      });
    }
    if (posCategory === "glass" && posSelectedGlass) {
      return computeGlassCounterSaleLine({
        glass: posSelectedGlass,
        saleMode: posGlassMode,
        quantity: qty,
        cutWidthMm: Number(posCutW) || 1000,
        cutHeightMm: Number(posCutH) || 1000,
        config,
        stockItemId: posMatchingStock?.id,
        manualUnitPrice: manualNum,
      });
    }
    if (posCategory === "accessory" && posSelectedAccessory) {
      return computeAccessoryCounterSaleLine({
        accessory: posSelectedAccessory,
        quantity: qty,
        unitLabel: posMatchingStock?.unit || posAccUnit,
        config,
        stockItemId: posMatchingStock?.id,
        manualUnitPrice: manualNum,
      });
    }
    return null;
  }, [
    posCategory,
    posSelectedProfile,
    posSelectedGlass,
    posSelectedAccessory,
    posEffectiveLine,
    posColorId,
    treatments,
    posAluMode,
    posGlassMode,
    posCutW,
    posCutH,
    posAccUnit,
    posQty,
    posAllowManualPrice,
    posManualPrice,
    config,
    posMatchingStock,
  ]);

  const handleAddToCart = () => {
    if (!posPreviewLine) return;
    setCart((prev) => [...prev, posPreviewLine]);
    setPosPartialDelivered((prev) => ({
      ...prev,
      [posPreviewLine.id]: String(posPreviewLine.quantity),
    }));
    setPosAllowManualPrice(false);
    setPosManualPrice("");
    setPosQty("1");
  };

  const cartTotals = useMemo(() => {
    const subtotal = cart.reduce((acc, it) => acc + it.subtotal, 0);
    const discPct = Math.max(0, Math.min(100, Number(saleDiscountPct) || 0));
    const afterDiscount = subtotal * (1 - discPct / 100);
    const taxRate = Number(config.taxRate || 0);
    const taxAmt = saleIncludeTax ? afterDiscount * (taxRate / 100) : 0;
    const total = Math.round((afterDiscount + taxAmt) * 100) / 100;
    return { subtotal, discPct, taxRate, taxAmt, total };
  }, [cart, saleDiscountPct, saleIncludeTax, config.taxRate]);

  const isGenericClientForCredit =
    posPaymentMethod === "cuenta_corriente" &&
    !saleClientId &&
    normalizeClientNameKey(saleClientName) === "consumidor final";

  const resetPosForm = () => {
    setCart([]);
    setSaleClientId("");
    setSaleClientName("Consumidor Final");
    setSaleClientPhone("");
    setPosPaymentMethod("efectivo");
    setPosDeliveryMode("entregado");
    setPosPartialDelivered({});
    setSaleDiscountPct(String(stockGeneralDiscount));
    setSaleIncludeTax(false);
    setSaleNotes("");
    setEditingBudgetId(null);
    setEditingBudgetNumber(null);
  };

  const handleSelectPosClient = (selectedId: string) => {
    if (selectedId === "__NEW__") {
      openClientModal(null, true);
      return;
    }
    if (!selectedId) {
      setSaleClientId("");
      setSaleClientName("Consumidor Final");
      setSaleClientPhone("");
      setSaleDiscountPct(String(stockGeneralDiscount));
      return;
    }
    const found = stockClients.find((c) => c.id === selectedId);
    if (found) {
      setSaleClientId(found.id);
      setSaleClientName(found.name);
      setSaleClientPhone(found.phone || "");
      setSaleDiscountPct(
        found.useIndividualDiscount
          ? String(Number(found.individualDiscountPercentage ?? 0))
          : String(stockGeneralDiscount),
      );
    }
  };

  const openClientModal = (
    client?: StockClient | null,
    assignToPos = false,
    prefill?: { name?: string; phone?: string },
  ) => {
    setClientModalAssignToPos(assignToPos);
    setEditingClientRecord(client || null);
    setClientFormName(client?.name || prefill?.name || "");
    setClientFormPhone(client?.phone || prefill?.phone || "");
    setClientFormCuit(client?.cuitDni || "");
    setClientFormAddress(client?.address || "");
    setClientFormEmail(client?.email || "");
    setClientFormNotes(client?.notes || "");
    setClientFormUseIndivDiscount(Boolean(client?.useIndividualDiscount));
    setClientFormIndivDiscountPct(
      String(Number(client?.individualDiscountPercentage ?? 0)),
    );
    setClientModalOpen(true);
  };

  const handleSaveClientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clientFormName.trim();
    if (!cleanName || isSavingClient) return;
    setIsSavingClient(true);
    try {
      const now = new Date().toISOString();
      const parsedIndivDisc = Math.max(
        0,
        Math.min(100, Number(clientFormIndivDiscountPct) || 0),
      );
      const clientObj: StockClient = {
        id:
          editingClientRecord?.id ||
          `cli_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        phone: clientFormPhone.trim(),
        cuitDni: clientFormCuit.trim(),
        address: clientFormAddress.trim(),
        email: clientFormEmail.trim(),
        notes: clientFormNotes.trim(),
        useIndividualDiscount: clientFormUseIndivDiscount,
        individualDiscountPercentage: parsedIndivDisc,
        createdAt: editingClientRecord?.createdAt || now,
        updatedAt: now,
      };
      await onSaveStockClient(clientObj);
      if (clientModalAssignToPos) {
        setSaleClientId(clientObj.id);
        setSaleClientName(clientObj.name);
        setSaleClientPhone(clientObj.phone || "");
        setSaleDiscountPct(
          clientObj.useIndividualDiscount
            ? String(parsedIndivDisc)
            : String(stockGeneralDiscount),
        );
      } else {
        setSelectedClientKey(`id::${clientObj.id}`);
      }
      setClientModalOpen(false);
    } finally {
      setIsSavingClient(false);
    }
  };

  const handleUpdateAccountIndividualDiscount = async (
    acc: ClientAccountSummary,
    enabled: boolean,
    rawPct?: string,
  ) => {
    if (acc.isConsumidorFinal || isSavingClient) return;
    setIsSavingClient(true);
    try {
      const now = new Date().toISOString();
      const parsedPct = Math.max(
        0,
        Math.min(
          100,
          Number(
            rawPct !== undefined
              ? rawPct
              : accountDiscountDraft ?? acc.client?.individualDiscountPercentage ?? 0,
          ) || 0,
        ),
      );
      const clientObj: StockClient = acc.client
        ? {
            ...acc.client,
            useIndividualDiscount: enabled,
            individualDiscountPercentage: parsedPct,
            updatedAt: now,
          }
        : {
            id: `cli_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: acc.name,
            phone: acc.phone || "",
            useIndividualDiscount: enabled,
            individualDiscountPercentage: parsedPct,
            createdAt: now,
            updatedAt: now,
          };
      await onSaveStockClient(clientObj);
      setSelectedClientKey(`id::${clientObj.id}`);
      setAccountDiscountDraft(String(parsedPct));
      setAccountDiscountSavedFlash(true);
      setTimeout(() => setAccountDiscountSavedFlash(false), 1800);
    } finally {
      setIsSavingClient(false);
    }
  };

  const handleJumpToClientAccount = (clientId?: string, clientName?: string) => {
    if (clientId) {
      const byId = clientAccounts.find((a) => a.key === `id::${clientId}`);
      if (byId) {
        setSelectedClientKey(byId.key);
        setSubTab("clients");
        return;
      }
    }
    const norm = normalizeClientNameKey(clientName);
    const matched = clientAccounts.find(
      (a) => normalizeClientNameKey(a.name) === norm,
    );
    if (matched) {
      setSelectedClientKey(matched.key);
    }
    setSubTab("clients");
  };

  const handleStartSaleForClient = (
    client?: StockClient,
    fallbackName?: string,
    fallbackPhone?: string,
    defaultPaymentMethod: StockPaymentMethod = "efectivo",
  ) => {
    setSaleClientId(client?.id || "");
    setSaleClientName(client?.name || fallbackName || "Consumidor Final");
    setSaleClientPhone(client?.phone || fallbackPhone || "");
    setPosPaymentMethod(defaultPaymentMethod);
    setSaleDiscountPct(
      client?.useIndividualDiscount
        ? String(Number(client.individualDiscountPercentage ?? 0))
        : String(stockGeneralDiscount),
    );
    setSubTab("pos");
  };

  const deliveryModalSale = useMemo(
    () =>
      deliveryModalSaleId
        ? counterSales.find((s) => s.id === deliveryModalSaleId) || null
        : null,
    [deliveryModalSaleId, counterSales],
  );

  const openDeliveryModal = (sale: CounterSale) => {
    setDeliveryModalSaleId(sale.id);
    const init: Record<string, string> = {};
    sale.items.forEach((it) => {
      const pend = getSaleItemPendingQty(it, sale);
      init[it.id] = pend > 0 ? String(pend) : "0";
    });
    setDeliveryInputQtys(init);
    setDeliveryNote("Retiro en mostrador");
  };

  const handleConfirmDeliverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveryModalSale || isSavingDelivery) return;
    setIsSavingDelivery(true);
    try {
      const now = new Date().toISOString();
      const deliveredEntries: StockDeliveryRecord["items"] = [];
      const updatedItems: CounterSaleItem[] = deliveryModalSale.items.map((it) => {
        const currentDel = getSaleItemDeliveredQty(it, deliveryModalSale);
        const pending = getSaleItemPendingQty(it, deliveryModalSale);
        const addRaw = Math.max(0, Number(deliveryInputQtys[it.id] || 0));
        const addQty = Math.min(pending, Math.round(addRaw * 10000) / 10000);
        if (addQty > 0) {
          deliveredEntries.push({
            saleItemId: it.id,
            code: it.code,
            detail: it.detail,
            quantity: addQty,
            unit: it.saleMode === "unidad" ? it.stockUnit || "un" : it.saleMode,
          });
        }
        return {
          ...it,
          deliveredQty: Math.round((currentDel + addQty) * 10000) / 10000,
        };
      });

      if (deliveredEntries.length === 0) {
        setIsSavingDelivery(false);
        return;
      }

      const nextRecord: StockDeliveryRecord = {
        id: `del_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: now,
        note: deliveryNote.trim() || "Entrega registrada",
        items: deliveredEntries,
      };
      const nextDeliveries = [
        nextRecord,
        ...(deliveryModalSale.deliveries || []),
      ];
      const nextStatus = computeSaleDeliveryStatus({
        items: updatedItems,
        deliveryStatus: deliveryModalSale.deliveryStatus,
      });

      await onUpdateCounterSale({
        ...deliveryModalSale,
        items: updatedItems,
        deliveryStatus: nextStatus,
        deliveries: nextDeliveries,
      });
      setDeliveryModalSaleId(null);
    } finally {
      setIsSavingDelivery(false);
    }
  };

  // --- Lógica de Modal de Cobro / Pagos a Cuenta Corriente ---
  const paymentModalAccount = useMemo(
    () =>
      paymentModalAccountKey
        ? clientAccounts.find((a) => a.key === paymentModalAccountKey) || null
        : null,
    [paymentModalAccountKey, clientAccounts],
  );

  const paymentModalPendingSales = useMemo(() => {
    if (paymentModalAccount) {
      return [...paymentModalAccount.sales]
        .filter((s) => getSalePendingBalance(s) > 0.01)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    if (paymentModalTargetSaleId && paymentModalTargetSaleId !== "__DISTRIBUTE__") {
      const exact = confirmedSales.find((s) => s.id === paymentModalTargetSaleId);
      return exact ? [exact] : [];
    }
    return [];
  }, [paymentModalAccount, paymentModalTargetSaleId, confirmedSales]);

  const paymentModalMaxAmount = useMemo(() => {
    if (paymentModalTargetSaleId === "__DISTRIBUTE__") {
      const sumPending = paymentModalPendingSales.reduce(
        (acc, s) => acc + getSalePendingBalance(s),
        0,
      );
      if (paymentModalAccount) {
        return Math.max(
          0,
          Math.min(Math.round(sumPending * 100) / 100, paymentModalAccount.pendingDebt),
        );
      }
      return Math.round(sumPending * 100) / 100;
    }
    const target = paymentModalPendingSales.find(
      (s) => s.id === paymentModalTargetSaleId,
    );
    return target ? getSalePendingBalance(target) : 0;
  }, [
    paymentModalTargetSaleId,
    paymentModalPendingSales,
    paymentModalAccount,
  ]);

  const openPaymentModalForSale = (sale: CounterSale) => {
    const pend = getSalePendingBalance(sale);
    if (pend <= 0.01) return;
    setPaymentModalAccountKey("");
    setPaymentModalTargetSaleId(sale.id);
    setPaymentModalAmount(String(pend));
    setPaymentModalMethod("efectivo");
    setPaymentModalNote("Pago en mostrador");
    setPaymentModalOpen(true);
  };

  const openPaymentModalForAccount = (acc: ClientAccountSummary) => {
    const pendSales = [...acc.sales]
      .filter((s) => getSalePendingBalance(s) > 0.01)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (pendSales.length === 0) return;
    const targetId =
      pendSales.length === 1 ? pendSales[0].id : "__DISTRIBUTE__";
    const sumPend = pendSales.reduce(
      (sum, s) => sum + getSalePendingBalance(s),
      0,
    );
    const defaultAmt = Math.max(
      0,
      Math.min(Math.round(sumPend * 100) / 100, acc.pendingDebt || sumPend),
    );
    setPaymentModalAccountKey(acc.key);
    setPaymentModalTargetSaleId(targetId);
    setPaymentModalAmount(String(defaultAmt));
    setPaymentModalMethod("efectivo");
    setPaymentModalNote("Pago a cuenta corriente");
    setPaymentModalOpen(true);
  };

  const handleConfirmPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingPayment) return;
    const rawAmt = Math.round((Number(paymentModalAmount) || 0) * 100) / 100;
    if (rawAmt <= 0) return;

    setIsSavingPayment(true);
    try {
      const nowIso = new Date().toISOString();
      const noteText =
        paymentModalNote.trim() ||
        (paymentModalMethod === "transferencia"
          ? "Pago por transferencia"
          : "Pago en efectivo");

      if (paymentModalTargetSaleId === "__DISTRIBUTE__") {
        let remaining = Math.min(rawAmt, paymentModalMaxAmount || rawAmt);
        for (const sale of paymentModalPendingSales) {
          if (remaining <= 0.01) break;
          const salePend = getSalePendingBalance(sale);
          if (salePend <= 0.01) continue;
          const applyAmt = Math.min(salePend, Math.round(remaining * 100) / 100);
          if (applyAmt <= 0.01) continue;

          const currentPaid = getSalePaidAmount(sale);
          const nextPaid = Math.min(
            sale.total,
            Math.round((currentPaid + applyAmt) * 100) / 100,
          );
          const newRecord: StockPaymentRecord = {
            id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            date: nowIso,
            amount: applyAmt,
            method: paymentModalMethod,
            note: noteText,
          };
          const nextPayments = [newRecord, ...(sale.payments || [])];
          const nextStatus = computeSalePaymentStatus({
            total: sale.total,
            paidAmount: nextPaid,
            paymentMethod: sale.paymentMethod,
            payments: nextPayments,
          });
          await onUpdateCounterSale({
            ...sale,
            paymentMethod: sale.paymentMethod || "cuenta_corriente",
            paidAmount: nextPaid,
            paymentStatus: nextStatus,
            payments: nextPayments,
          });
          remaining = Math.round((remaining - applyAmt) * 100) / 100;
        }
      } else {
        const targetSale = paymentModalPendingSales.find(
          (s) => s.id === paymentModalTargetSaleId,
        );
        if (targetSale) {
          const salePend = getSalePendingBalance(targetSale);
          const applyAmt = Math.min(salePend, rawAmt);
          if (applyAmt > 0.01) {
            const currentPaid = getSalePaidAmount(targetSale);
            const nextPaid = Math.min(
              targetSale.total,
              Math.round((currentPaid + applyAmt) * 100) / 100,
            );
            const newRecord: StockPaymentRecord = {
              id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              date: nowIso,
              amount: applyAmt,
              method: paymentModalMethod,
              note: noteText,
            };
            const nextPayments = [newRecord, ...(targetSale.payments || [])];
            const nextStatus = computeSalePaymentStatus({
              total: targetSale.total,
              paidAmount: nextPaid,
              paymentMethod: targetSale.paymentMethod,
              payments: nextPayments,
            });
            await onUpdateCounterSale({
              ...targetSale,
              paymentMethod: targetSale.paymentMethod || "cuenta_corriente",
              paidAmount: nextPaid,
              paymentStatus: nextStatus,
              payments: nextPayments,
            });
          }
        }
      }

      setPaymentModalOpen(false);
    } finally {
      setIsSavingPayment(false);
    }
  };

  const handleFinalizeSale = async () => {
    if (cart.length === 0 || isSubmittingSale || isGenericClientForCredit) return;
    setIsSubmittingSale(true);
    try {
      const now = new Date();
      const saleNumber = `VM-${now.getFullYear().toString().slice(-2)}${String(
        now.getMonth() + 1,
      ).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(
        confirmedSales.length + 1,
      ).padStart(3, "0")}`;

      const itemsWithDelivery: CounterSaleItem[] = cart.map((it) => {
        let delQty = it.quantity;
        if (posDeliveryMode === "pendiente") {
          delQty = 0;
        } else if (posDeliveryMode === "parcial") {
          const raw = Number(posPartialDelivered[it.id] ?? it.quantity);
          delQty = Math.max(0, Math.min(it.quantity, Number.isFinite(raw) ? raw : 0));
        }
        return {
          ...it,
          deliveredQty: Math.round(delQty * 10000) / 10000,
        };
      });

      const computedDeliveryStatus = computeSaleDeliveryStatus({
        items: itemsWithDelivery,
        deliveryStatus: posDeliveryMode,
      });
      const initialDeliveredEntries: StockDeliveryRecord["items"] = itemsWithDelivery
        .filter((it) => (it.deliveredQty || 0) > 0)
        .map((it) => ({
          saleItemId: it.id,
          code: it.code,
          detail: it.detail,
          quantity: it.deliveredQty || 0,
          unit: it.saleMode === "unidad" ? it.stockUnit || "un" : it.saleMode,
        }));

      const initialDeliveries: StockDeliveryRecord[] =
        initialDeliveredEntries.length > 0
          ? [
              {
                id: `del_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                date: now.toISOString(),
                note:
                  computedDeliveryStatus === "entregado"
                    ? "Entrega completa al confirmar venta"
                    : "Entrega parcial inicial en mostrador",
                items: initialDeliveredEntries,
              },
            ]
          : [];

      const matchedClientByName = !saleClientId
        ? stockClients.find(
            (c) =>
              normalizeClientNameKey(c.name) ===
              normalizeClientNameKey(saleClientName),
          )
        : undefined;

      const initialPaidAmount =
        posPaymentMethod === "cuenta_corriente" ? 0 : cartTotals.total;
      const initialPaymentStatus = computeSalePaymentStatus({
        total: cartTotals.total,
        paidAmount: initialPaidAmount,
        paymentMethod: posPaymentMethod,
      });
      const initialPayments: StockPaymentRecord[] =
        posPaymentMethod !== "cuenta_corriente" && cartTotals.total > 0
          ? [
              {
                id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                date: now.toISOString(),
                amount: cartTotals.total,
                method: posPaymentMethod,
                note: "Pago al confirmar venta",
              },
            ]
          : [];

      const sale: CounterSale = {
        id: `sale_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        saleNumber,
        documentType: "venta",
        clientId: saleClientId || matchedClientByName?.id || undefined,
        clientName: saleClientName.trim() || "Consumidor Final",
        clientPhone: saleClientPhone.trim(),
        paymentMethod: posPaymentMethod,
        paymentStatus: initialPaymentStatus,
        paidAmount: initialPaidAmount,
        payments: initialPayments,
        deliveryStatus: computedDeliveryStatus,
        deliveries: initialDeliveries,
        items: itemsWithDelivery,
        marginPercentage: stockMargin,
        discountPercentage: cartTotals.discPct,
        includeTax: saleIncludeTax,
        taxRate: cartTotals.taxRate,
        subtotal: Math.round(cartTotals.subtotal * 100) / 100,
        total: cartTotals.total,
        notes: saleNotes.trim(),
        createdAt: now.toISOString(),
      };

      await onConfirmCounterSale(sale, editingBudgetId || undefined);
      if (autoDownloadPdf) {
        generateCounterSalePDF(sale, config);
      }
      resetPosForm();
    } finally {
      setIsSubmittingSale(false);
    }
  };

  const handleSaveBudget = async () => {
    if (cart.length === 0 || isSubmittingSale) return;
    setIsSubmittingSale(true);
    try {
      const now = new Date();
      const budgetNumber =
        editingBudgetNumber ||
        `PM-${now.getFullYear().toString().slice(-2)}${String(
          now.getMonth() + 1,
        ).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(
          savedBudgets.length + 1,
        ).padStart(3, "0")}`;

      const matchedClientByName = !saleClientId
        ? stockClients.find(
            (c) =>
              normalizeClientNameKey(c.name) ===
              normalizeClientNameKey(saleClientName),
          )
        : undefined;

      const budget: CounterSale = {
        id:
          editingBudgetId ||
          `pres_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        saleNumber: budgetNumber,
        documentType: "presupuesto",
        clientId: saleClientId || matchedClientByName?.id || undefined,
        clientName: saleClientName.trim() || "Consumidor Final",
        clientPhone: saleClientPhone.trim(),
        items: cart,
        marginPercentage: stockMargin,
        discountPercentage: cartTotals.discPct,
        includeTax: saleIncludeTax,
        taxRate: cartTotals.taxRate,
        subtotal: Math.round(cartTotals.subtotal * 100) / 100,
        total: cartTotals.total,
        notes: saleNotes.trim(),
        createdAt: now.toISOString(),
      };

      await onSaveCounterBudget(budget);
      if (autoDownloadPdf) {
        generateCounterSalePDF(budget, config);
      }
      resetPosForm();
      setSubTab("history");
      setHistorySubTab("budgets");
    } finally {
      setIsSubmittingSale(false);
    }
  };

  const handleLoadBudgetToPos = (budget: CounterSale) => {
    const refreshedItems = refreshCounterSaleCartPrices(budget.items, {
      aluminum,
      glasses,
      accessories,
      treatments,
      config,
    });
    const matchedClient =
      (budget.clientId && stockClients.find((c) => c.id === budget.clientId)) ||
      stockClients.find(
        (c) =>
          normalizeClientNameKey(c.name) ===
          normalizeClientNameKey(budget.clientName),
      );
    setCart(refreshedItems);
    setSaleClientId(matchedClient?.id || budget.clientId || "");
    setSaleClientName(budget.clientName || "Consumidor Final");
    setSaleClientPhone(budget.clientPhone || matchedClient?.phone || "");
    setPosPaymentMethod("efectivo");
    setPosDeliveryMode("entregado");
    setPosPartialDelivered({});
    setSaleDiscountPct(String(budget.discountPercentage || 0));
    setSaleIncludeTax(Boolean(budget.includeTax));
    setSaleNotes(budget.notes || "");
    setEditingBudgetId(budget.id);
    setEditingBudgetNumber(budget.saleNumber);
    setSubTab("pos");
  };

  const handleConvertBudgetDirectlyToSale = async (budget: CounterSale) => {
    if (isSubmittingSale) return;
    setIsSubmittingSale(true);
    try {
      const now = new Date();
      const saleNumber = `VM-${now.getFullYear().toString().slice(-2)}${String(
        now.getMonth() + 1,
      ).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(
        confirmedSales.length + 1,
      ).padStart(3, "0")}`;

      const itemsDelivered: CounterSaleItem[] = budget.items.map((it) => ({
        ...it,
        deliveredQty: it.quantity,
      }));
      const sale: CounterSale = {
        ...budget,
        id: `sale_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        saleNumber,
        documentType: "venta",
        paymentMethod: "efectivo",
        paymentStatus: "pagado",
        paidAmount: budget.total,
        payments:
          budget.total > 0
            ? [
                {
                  id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  date: now.toISOString(),
                  amount: budget.total,
                  method: "efectivo",
                  note: `Pago al confirmar presupuesto ${budget.saleNumber}`,
                },
              ]
            : [],
        deliveryStatus: "entregado",
        deliveries: [
          {
            id: `del_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            date: now.toISOString(),
            note: `Entrega al confirmar presupuesto ${budget.saleNumber}`,
            items: itemsDelivered.map((it) => ({
              saleItemId: it.id,
              code: it.code,
              detail: it.detail,
              quantity: it.quantity,
              unit: it.saleMode === "unidad" ? it.stockUnit || "un" : it.saleMode,
            })),
          },
        ],
        items: itemsDelivered,
        createdAt: now.toISOString(),
      };
      await onConfirmCounterSale(sale, budget.id);
      if (autoDownloadPdf) {
        generateCounterSalePDF(sale, config);
      }
    } finally {
      setIsSubmittingSale(false);
    }
  };

  const openCreditNoteModal = (
    sourceSale?: CounterSale,
    clientPreset?: {
      clientId?: string;
      clientName: string;
      clientPhone?: string;
      defaultKind?: "devolucion" | "cambio";
    },
  ) => {
    const kind = clientPreset?.defaultKind || "devolucion";
    setNcCreditKind(kind);
    setNcProceedToPosAfter(false);

    if (sourceSale) {
      setNcSourceType("from_sale");
      setNcSourceSaleId(sourceSale.id);
      const qtyInit: Record<string, string> = {};
      sourceSale.items.forEach((it) => {
        qtyInit[it.id] = "0";
      });
      setNcReturnQtys(qtyInit);
      setNcClientId(sourceSale.clientId || "");
      setNcClientName(sourceSale.clientName || "Consumidor Final");
      setNcClientPhone(sourceSale.clientPhone || "");
    } else if (clientPreset) {
      const clientSales = confirmedSales.filter(
        (s) =>
          (clientPreset.clientId && s.clientId === clientPreset.clientId) ||
          normalizeClientNameKey(s.clientName) ===
            normalizeClientNameKey(clientPreset.clientName),
      );
      if (clientSales.length > 0) {
        const first = clientSales[0];
        setNcSourceType("from_sale");
        setNcSourceSaleId(first.id);
        const qtyInit: Record<string, string> = {};
        first.items.forEach((it) => {
          qtyInit[it.id] = "0";
        });
        setNcReturnQtys(qtyInit);
      } else {
        setNcSourceType("direct");
        setNcSourceSaleId("");
        setNcReturnQtys({});
      }
      setNcClientId(clientPreset.clientId || "");
      setNcClientName(clientPreset.clientName || "Consumidor Final");
      setNcClientPhone(clientPreset.clientPhone || "");
    } else if (confirmedSales.length > 0) {
      const first = confirmedSales[0];
      setNcSourceType("from_sale");
      setNcSourceSaleId(first.id);
      const qtyInit: Record<string, string> = {};
      first.items.forEach((it) => {
        qtyInit[it.id] = "0";
      });
      setNcReturnQtys(qtyInit);
      setNcClientId(first.clientId || "");
      setNcClientName(first.clientName || "Consumidor Final");
      setNcClientPhone(first.clientPhone || "");
    } else {
      setNcSourceType("direct");
      setNcSourceSaleId("");
      setNcReturnQtys({});
      setNcClientId("");
      setNcClientName("Consumidor Final");
      setNcClientPhone("");
    }
    setNcDirectItems([]);
    setNcDirectCat("aluminum");
    setNcDirectItemId(aluminum[0]?.id || "");
    setNcDirectLine(
      (aluminum[0] && profileLinesMap.get(aluminum[0].id)?.[0]) ||
        knownLines[0] ||
        "GENERAL",
    );
    setNcDirectQty("1");
    setNcRestock(true);
    setNcNotes(
      kind === "cambio"
        ? "Cambio de material"
        : "Devolución de material sin uso",
    );
    setNcModalOpen(true);
  };

  const selectedNcSourceSale = useMemo(
    () => confirmedSales.find((s) => s.id === ncSourceSaleId),
    [confirmedSales, ncSourceSaleId],
  );

  const ncDirectCatalogMatches = useMemo(() => {
    const q = ncDirectSearch.trim().toLowerCase();
    if (ncDirectCat === "aluminum") {
      return aluminum.filter(
        (p) =>
          !q ||
          p.code.toLowerCase().includes(q) ||
          p.detail.toLowerCase().includes(q),
      );
    }
    if (ncDirectCat === "glass") {
      return glasses.filter(
        (g) =>
          !q ||
          g.code.toLowerCase().includes(q) ||
          g.detail.toLowerCase().includes(q),
      );
    }
    return accessories.filter(
      (a) =>
        !q ||
        a.code.toLowerCase().includes(q) ||
        a.detail.toLowerCase().includes(q),
    );
  }, [ncDirectCat, ncDirectSearch, aluminum, glasses, accessories]);

  const ncDirectCatalogOptions = useMemo(
    () =>
      ncDirectCatalogMatches.map((m: any) => (
        <option key={m.id} value={m.id}>
          {m.code} — {m.detail}
        </option>
      )),
    [ncDirectCatalogMatches],
  );

  const resolvedNcDirectItemId = useMemo(() => {
    if (ncDirectCatalogMatches.some((m: any) => m.id === ncDirectItemId)) {
      return ncDirectItemId;
    }
    return ncDirectCatalogMatches[0]?.id || "";
  }, [ncDirectCatalogMatches, ncDirectItemId]);

  const handleAddDirectReturnItem = () => {
    const qty = Math.max(0.01, Number(ncDirectQty) || 0);
    let lineItem: CounterSaleItem | null = null;
    if (ncDirectCat === "aluminum") {
      const prof =
        aluminum.find((p) => p.id === resolvedNcDirectItemId) ||
        (ncDirectCatalogMatches[0] as AluminumProfile | undefined);
      if (prof) {
        const tr = treatments.find((t) => t.id === ncDirectColorId);
        const resolvedLine =
          ncDirectLine === "__CUSTOM__"
            ? normalizeStockLine(ncDirectCustomLine)
            : normalizeStockLine(ncDirectLine || "GENERAL");
        lineItem = computeAluminumCounterSaleLine({
          profile: prof,
          line: resolvedLine,
          treatment: tr,
          saleMode: ncDirectAluMode,
          quantity: qty,
          config,
        });
      }
    } else if (ncDirectCat === "glass") {
      const gls =
        glasses.find((g) => g.id === resolvedNcDirectItemId) ||
        (ncDirectCatalogMatches[0] as Glass | undefined);
      if (gls) {
        lineItem = computeGlassCounterSaleLine({
          glass: gls,
          saleMode: "m2",
          quantity: qty,
          config,
        });
      }
    } else {
      const acc =
        accessories.find((a) => a.id === resolvedNcDirectItemId) ||
        (ncDirectCatalogMatches[0] as Accessory | undefined);
      if (acc) {
        lineItem = computeAccessoryCounterSaleLine({
          accessory: acc,
          quantity: qty,
          config,
        });
      }
    }
    if (lineItem) {
      setNcDirectItems((prev) => [...prev, lineItem!]);
      setNcDirectQty("1");
    }
  };

  const ncComputedPreview = useMemo(() => {
    let items: CounterSaleItem[] = [];
    let discPct = 0;
    let incTax = false;
    let tRate = Number(config.taxRate || 0);

    if (ncSourceType === "from_sale" && selectedNcSourceSale) {
      discPct = selectedNcSourceSale.discountPercentage || 0;
      incTax = Boolean(selectedNcSourceSale.includeTax);
      tRate = Number(selectedNcSourceSale.taxRate || config.taxRate || 0);

      selectedNcSourceSale.items.forEach((orig) => {
        const rawRet = Number(ncReturnQtys[orig.id] || 0);
        const retQty = Math.max(0, Math.min(orig.quantity, rawRet));
        if (retQty <= 0) return;
        const ratio = orig.quantity > 0 ? retQty / orig.quantity : 0;
        const stockRestore =
          Math.round(orig.stockDeductionQty * ratio * 10000) / 10000;
        items.push({
          ...orig,
          id: `nc_it_${orig.id}_${Date.now()}`,
          quantity: retQty,
          stockDeductionQty: stockRestore,
          baseCostTotal: Math.round(orig.baseCostTotal * ratio * 100) / 100,
          subtotal: Math.round(orig.unitPrice * retQty * 100) / 100,
        });
      });
    } else if (ncSourceType === "direct") {
      items = ncDirectItems;
      const ncClient = ncClientId
        ? stockClients.find((c) => c.id === ncClientId)
        : undefined;
      discPct = ncClient?.useIndividualDiscount
        ? Math.max(0, Math.min(100, Number(ncClient.individualDiscountPercentage ?? 0)))
        : stockGeneralDiscount;
    }

    const subtotal =
      Math.round(items.reduce((acc, it) => acc + it.subtotal, 0) * 100) / 100;
    const afterDisc = subtotal * (1 - discPct / 100);
    const taxAmt = incTax ? afterDisc * (tRate / 100) : 0;
    const total = Math.round((afterDisc + taxAmt) * 100) / 100;
    return { items, discPct, incTax, tRate, subtotal, total };
  }, [
    ncSourceType,
    selectedNcSourceSale,
    ncReturnQtys,
    ncDirectItems,
    ncClientId,
    stockClients,
    stockGeneralDiscount,
    config.taxRate,
  ]);

  const handleConfirmCreditNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ncComputedPreview.items.length === 0 || isSubmittingNc) return;
    setIsSubmittingNc(true);
    try {
      const now = new Date();
      const ncNumber = `NC-${now.getFullYear().toString().slice(-2)}${String(
        now.getMonth() + 1,
      ).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(
        creditNotes.length + 1,
      ).padStart(3, "0")}`;

      const resolvedClient =
        (ncClientId && stockClients.find((c) => c.id === ncClientId)) ||
        stockClients.find(
          (c) =>
            normalizeClientNameKey(c.name) ===
            normalizeClientNameKey(ncClientName),
        );

      const creditNote: CounterSale = {
        id: `nc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        saleNumber: ncNumber,
        documentType: "nota_credito",
        creditKind: ncCreditKind,
        relatedSaleId:
          ncSourceType === "from_sale" ? selectedNcSourceSale?.id : undefined,
        relatedSaleNumber:
          ncSourceType === "from_sale"
            ? selectedNcSourceSale?.saleNumber
            : undefined,
        restockReturnedItems: ncRestock,
        clientId: resolvedClient?.id || ncClientId || undefined,
        clientName: ncClientName.trim() || "Consumidor Final",
        clientPhone: ncClientPhone.trim() || resolvedClient?.phone || "",
        items: ncComputedPreview.items,
        marginPercentage:
          ncSourceType === "from_sale" && selectedNcSourceSale
            ? selectedNcSourceSale.marginPercentage
            : stockMargin,
        discountPercentage: ncComputedPreview.discPct,
        includeTax: ncComputedPreview.incTax,
        taxRate: ncComputedPreview.tRate,
        subtotal: ncComputedPreview.subtotal,
        total: ncComputedPreview.total,
        notes: ncNotes.trim(),
        createdAt: now.toISOString(),
      };

      await onConfirmCreditNote(creditNote);
      if (ncAutoPdf) {
        generateCounterSalePDF(creditNote, config);
      }
      setNcModalOpen(false);
      if (ncCreditKind === "cambio" && ncProceedToPosAfter) {
        setSaleClientId(creditNote.clientId || "");
        setSaleClientName(creditNote.clientName);
        setSaleClientPhone(creditNote.clientPhone || "");
        setSaleNotes(`Entrega por cambio ${creditNote.saleNumber}`);
        setSubTab("pos");
      } else if (subTab !== "clients") {
        setSubTab("history");
        setHistorySubTab("credit_notes");
      }
    } finally {
      setIsSubmittingNc(false);
    }
  };

  const handleQuickSellFromInventory = (s: StockCatalogRow) => {
    setPosCategory(s.category);
    setPosSelectedId(s.itemId);
    setPosSearch("");
    setPosLineFilter("all");
    setPosCustomLine("");
    if (s.category === "aluminum") {
      setPosLine(s.line || "GENERAL");
      setPosColorId(
        s.isCatalogOnly
          ? treatments[0]?.id || "default"
          : s.colorId || "default",
      );
      setPosAluMode("barra");
    } else if (s.category === "glass") {
      setPosGlassMode("plancha");
    } else {
      setPosAccUnit(s.unit || "un");
    }
    setPosQty("1");
    setPosAllowManualPrice(false);
    setPosManualPrice("");
    setSubTab("pos");
  };

  return (
    <div className="space-y-[15px] animate-in fade-in duration-300">
      {/* Header Principal + Índice de Ganancia Independiente */}
      <div className="bg-white px-3.5 py-2 xl:py-0 xl:h-[45px] rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 bg-sky-600 rounded-lg flex items-center justify-center text-white shadow-xs shrink-0">
            <Boxes size={15} />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs lg:text-sm font-black uppercase tracking-wider text-slate-900 truncate">
              Control de Stock y Venta Mostrador
            </h2>
            <span className="text-[10px] font-semibold text-slate-400 hidden 2xl:inline whitespace-nowrap">
              · Precios vinculados a Base de Datos
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
          {/* Índice Propio Independiente del Margen de Obra */}
          <div
            className="h-[30px] flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 px-2.5 rounded-xl whitespace-nowrap"
            title={`Índice independiente del margen de obra (+${config.laborPercentage}%)`}
          >
            <span className="text-[9px] font-black uppercase tracking-wider text-emerald-800">
              Índice Mostrador
            </span>
            <span className="text-[9px] font-semibold text-emerald-600 hidden 2xl:inline">
              (Obra +{config.laborPercentage}%)
            </span>
            <div className="flex items-center gap-0.5 bg-white border border-emerald-300 rounded-lg px-1.5 h-[22px]">
              <Percent size={10} className="text-emerald-600 shrink-0" />
              <input
                type="number"
                className="w-9 text-right font-mono text-xs font-black text-emerald-800 outline-none bg-transparent"
                value={stockMargin}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    stockSalesMarginPercentage: parseFloat(e.target.value) || 0,
                  }))
                }
              />
            </div>
          </div>

          {/* Descuento General Mostrador (se desconecta si el cliente tiene Desc. Individual activo) */}
          <div
            className="h-[30px] flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 px-2.5 rounded-xl whitespace-nowrap"
            title="Descuento general por defecto en Venta Mostrador (se desconecta automáticamente cuando el cliente tiene Descuento Individual activo)"
          >
            <span className="text-[9px] font-black uppercase tracking-wider text-indigo-800">
              Desc. General
            </span>
            <div className="flex items-center gap-0.5 bg-white border border-indigo-300 rounded-lg px-1.5 h-[22px]">
              <Percent size={10} className="text-indigo-600 shrink-0" />
              <input
                type="number"
                min="0"
                max="100"
                className="w-9 text-right font-mono text-xs font-black text-indigo-800 outline-none bg-transparent"
                value={stockGeneralDiscount}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    stockGeneralDiscountPercentage: Math.max(
                      0,
                      Math.min(100, parseFloat(e.target.value) || 0),
                    ),
                  }))
                }
              />
            </div>
          </div>

          <button
            onClick={() => openStockModal()}
            className="h-[30px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-black uppercase tracking-wider shadow-xs flex items-center gap-1.5 whitespace-nowrap transition-all active:scale-95"
          >
            <Plus size={14} /> Ingresar Stock
          </button>
        </div>
      </div>

      {/* KPIs Compactos */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {(
          [
            {
              title: "Aluminio",
              main: `${kpis.aluBars.toFixed(1)} barras`,
              sub: `${kpis.aluMeters.toFixed(1)} m`,
              color: "text-sky-600",
            },
            {
              title: "Cristales",
              main: `${kpis.glassM2.toFixed(2)} m²`,
              sub: `${stockItems.filter((s) => s.category === "glass").length} var.`,
              color: "text-blue-600",
            },
            {
              title: "Accesorios",
              main: `${kpis.accUnits.toFixed(0)} un/ml`,
              sub: `${stockItems.filter((s) => s.category === "accessory").length} cód.`,
              color: "text-slate-700",
            },
            {
              title: "Stock Bajo",
              main: String(kpis.lowCount),
              sub: "Bajo mín.",
              color: kpis.lowCount > 0 ? "text-amber-600" : "text-emerald-600",
            },
            {
              title: "Ventas Netas",
              main: `$${kpis.totalSalesRevenue.toLocaleString("es-AR")}`,
              sub: `${kpis.salesCount}v · ${kpis.budgetsCount}p`,
              color: "text-emerald-700",
            },
          ] as const
        ).map((kpi, idx) => (
          <div
            key={idx}
            className={`bg-white px-3 h-[35px] rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-2 min-w-0 ${
              idx === 4 ? "col-span-2 md:col-span-1" : ""
            }`}
          >
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 truncate">
              {kpi.title}
            </span>
            <div className="flex items-baseline gap-1.5 shrink-0 whitespace-nowrap">
              <span className={`text-xs font-black font-mono tabular-nums ${kpi.color}`}>
                {kpi.main}
              </span>
              <span className="text-[9px] font-semibold text-slate-400 hidden 2xl:inline">
                {kpi.sub}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Sub-Navegación */}
      <div className="bg-white p-1 rounded-xl border border-slate-200 shadow-xs inline-flex flex-wrap items-center gap-1">
        <button
          onClick={() => setSubTab("inventory")}
          className={`h-[30px] px-3.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap transition-all ${
            subTab === "inventory"
              ? "bg-sky-600 text-white shadow-xs"
              : "text-slate-500 hover:bg-slate-50"
          }`}
        >
          <Package size={14} /> Inventario ({mergedInventoryRows.length})
        </button>
        <button
          onClick={() => setSubTab("pos")}
          className={`h-[30px] px-3.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap transition-all ${
            subTab === "pos"
              ? "bg-emerald-600 text-white shadow-xs"
              : "text-slate-500 hover:bg-slate-50"
          }`}
        >
          <ShoppingCart size={14} /> Venta Mostrador
          {cart.length > 0 && (
            <span className="bg-white text-emerald-700 px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none">
              {cart.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setSubTab("clients")}
          className={`h-[30px] px-3.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap transition-all ${
            subTab === "clients"
              ? "bg-indigo-600 text-white shadow-xs"
              : "text-slate-500 hover:bg-slate-50"
          }`}
        >
          <Users size={14} /> Cuentas de Clientes ({clientAccounts.length})
          {totalPendingDeliverySales > 0 && (
            <span
              className="bg-amber-400 text-slate-900 px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none"
              title="Ventas con entregas pendientes"
            >
              {totalPendingDeliverySales} pend.
            </span>
          )}
        </button>
        <button
          onClick={() => setSubTab("history")}
          className={`h-[30px] px-3.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap transition-all ${
            subTab === "history"
              ? "bg-slate-900 text-white shadow-xs"
              : "text-slate-500 hover:bg-slate-50"
          }`}
        >
          <History size={14} /> Ventas, Presupuestos y NC
          {savedBudgets.length > 0 && (
            <span className="bg-amber-400 text-slate-900 px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none">
              {savedBudgets.length}
            </span>
          )}
        </button>
      </div>

      {/* ==================== TAB 1: INVENTARIO ==================== */}
      {subTab === "inventory" && (
        <div className="bg-white p-4 lg:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          {/* Filtros */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "aluminum", label: "Aluminio" },
                  { id: "glass", label: "Vidrios" },
                  { id: "accessory", label: "Accesorios" },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setCatFilter(c.id);
                    setInvPage(1);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${
                    catFilter === c.id
                      ? "bg-sky-600 text-white border-sky-700"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:border-sky-300"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={lineFilter}
                onChange={(e) => {
                  setLineFilter(e.target.value);
                  setInvPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-sky-500"
              >
                <option value="all">Todas las Líneas</option>
                <option value="GENERAL">GENERAL</option>
                {knownLines.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>

              <select
                value={colorFilter}
                onChange={(e) => {
                  setColorFilter(e.target.value);
                  setInvPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-sky-500"
              >
                <option value="all">Todos los Colores</option>
                <option value="default">Natural / Sin Tratamiento</option>
                {treatments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              <button
                onClick={() => {
                  setOnlyLoadedStock(!onlyLoadedStock);
                  setInvPage(1);
                }}
                className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border flex items-center gap-1.5 transition-colors ${
                  onlyLoadedStock
                    ? "bg-sky-600 text-white border-sky-700"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:border-sky-300"
                }`}
              >
                <Boxes size={13} /> Solo Stock Cargado
              </button>

              <button
                onClick={() => {
                  setLowStockOnly(!lowStockOnly);
                  setInvPage(1);
                }}
                className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border flex items-center gap-1.5 transition-colors ${
                  lowStockOnly
                    ? "bg-amber-500 text-white border-amber-600"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:border-amber-300"
                }`}
              >
                <AlertTriangle size={13} /> Stock Bajo
              </button>

              <div className="relative min-w-[210px]">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  placeholder="Buscar código, descripción..."
                  value={invSearch}
                  onChange={(e) => {
                    setInvSearch(e.target.value);
                    setInvPage(1);
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Tabla */}
          {paginatedInventory.length === 0 ? (
            <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-3xl space-y-3">
              <Boxes size={44} className="mx-auto text-slate-300" />
              <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                No hay ítems en stock con los filtros actuales
              </p>
              <button
                onClick={() => openStockModal()}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-sky-700"
              >
                + Cargar Primer Stock
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                    <th className="p-3">Rubro</th>
                    <th className="p-3">Línea</th>
                    <th className="p-3">Código / Material</th>
                    <th className="p-3">Color / Acabado</th>
                    <th className="p-3 text-right">Disponible</th>
                    <th className="p-3 text-right">Mínimo</th>
                    <th className="p-3 text-right">Costo BD</th>
                    <th className="p-3 text-right">P. Venta (+{stockMargin}%)</th>
                    <th className="p-3 text-center">Estado</th>
                    <th className="p-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {paginatedInventory.map((s) => {
                    const isLow = s.minStock > 0 && s.quantity <= s.minStock;
                    const isZero = s.quantity <= 0;
                    const barLen = normalizeBarLengthMeters(s.barLength);
                    const totalMeters =
                      s.category === "aluminum" ? s.quantity * barLen : 0;
                    const sheetArea =
                      s.category === "glass" && s.glassWidth && s.glassHeight
                        ? (s.glassWidth * s.glassHeight) / 1_000_000
                        : 0;
                    const hex = treatmentHexMap.get(s.colorId);
                    const dbPricing = getStockItemDbPricing(s, {
                      aluminum,
                      glasses,
                      accessories,
                      treatments,
                      config,
                    });

                    return (
                      <tr
                        key={s.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="p-3">
                          <span
                            className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-lg border ${
                              s.category === "aluminum"
                                ? "bg-sky-50 text-sky-700 border-sky-200"
                                : s.category === "glass"
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {s.category === "aluminum"
                              ? "Aluminio"
                              : s.category === "glass"
                                ? "Vidrio"
                                : "Accesorio"}
                          </span>
                        </td>
                        <td className="p-3 font-black text-slate-700 uppercase text-[11px]">
                          {s.category === "aluminum"
                            ? normalizeStockLine(s.line)
                            : "—"}
                        </td>
                        <td className="p-3">
                          <div className="font-mono font-black text-slate-900">
                            {s.code}
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium truncate max-w-[260px]">
                            {s.detail}
                          </div>
                        </td>
                        <td className="p-3">
                          {s.category === "aluminum" ? (
                            <div className="flex items-center gap-2 font-bold text-slate-700">
                              <span
                                className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                                style={{
                                  backgroundColor: hex || "#e2e8f0",
                                }}
                              />
                              <span>{s.colorName || "Natural"}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono">
                          <div
                            className={`font-black text-sm ${
                              s.isCatalogOnly
                                ? "text-slate-400"
                                : isZero
                                  ? "text-red-600"
                                  : isLow
                                    ? "text-amber-600"
                                    : "text-slate-900"
                            }`}
                          >
                            {Number(s.quantity).toFixed(
                              s.category === "accessory" ? 0 : 2,
                            )}{" "}
                            <span className="text-[10px] font-bold text-slate-400">
                              {s.unit}
                            </span>
                          </div>
                          {s.category === "aluminum" && (
                            <div className="text-[10px] text-slate-400 font-semibold">
                              {totalMeters.toFixed(2)} m (L={barLen}m)
                            </div>
                          )}
                          {s.category === "glass" && sheetArea > 0 && (
                            <div className="text-[10px] text-slate-400 font-semibold">
                              {(s.quantity / sheetArea).toFixed(2)} planchas
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono text-slate-500 font-bold">
                          {s.isCatalogOnly ? "—" : `${s.minStock} ${s.unit}`}
                        </td>
                        <td className="p-3 text-right font-mono">
                          <div className="font-bold text-slate-700 whitespace-nowrap">
                            ${dbPricing.dbUnitCost.toLocaleString("es-AR", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                            <span className="text-[10px] font-semibold text-slate-400">
                              /{dbPricing.unitLabel}
                            </span>
                          </div>
                          <div className="text-[9px] text-slate-400 font-semibold whitespace-nowrap">
                            {dbPricing.breakdownText}
                          </div>
                        </td>
                        <td className="p-3 text-right font-mono">
                          <div className="font-black text-emerald-700 whitespace-nowrap">
                            ${dbPricing.dbSalePrice.toLocaleString("es-AR", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                            <span className="text-[10px] font-semibold text-emerald-600/70">
                              /{dbPricing.unitLabel}
                            </span>
                          </div>
                          <div className="text-[9px] text-emerald-600 font-bold whitespace-nowrap">
                            BD +{stockMargin}%
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          {s.isCatalogOnly ? (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              Sin cargar
                            </span>
                          ) : isZero ? (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                              Sin Stock
                            </span>
                          ) : isLow ? (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              Bajo
                            </span>
                          ) : (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              OK
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openStockModal(s)}
                              className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white text-[10px] font-black uppercase transition-colors"
                              title="Ingresar o Ajustar Stock"
                            >
                              + / Ajuste
                            </button>
                            <button
                              onClick={() => handleQuickSellFromInventory(s)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-[10px] font-black uppercase transition-colors"
                              title="Vender por Mostrador"
                            >
                              Vender
                            </button>
                            {!s.isCatalogOnly && (
                              <button
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `¿Eliminar ${s.code} (${s.line || ""} ${s.colorName || ""}) del inventario?`,
                                    )
                                  ) {
                                    onDeleteStockItem(s.id);
                                  }
                                }}
                                className="p-1.5 text-slate-300 hover:text-red-600 rounded-lg transition-colors"
                                title="Eliminar registro"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {filteredInventory.length > 0 && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] font-bold text-slate-400">
                Mostrando {paginatedInventory.length} de {filteredInventory.length} registros
              </span>
              {totalInvPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    disabled={invPage <= 1}
                    onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold disabled:opacity-40"
                  >
                    Anterior
                  </button>
                  <span className="text-xs font-black text-slate-600">
                    {invPage} / {totalInvPages}
                  </span>
                  <button
                    disabled={invPage >= totalInvPages}
                    onClick={() =>
                      setInvPage((p) => Math.min(totalInvPages, p + 1))
                    }
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold disabled:opacity-40"
                  >
                    Siguiente
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: VENTA MOSTRADOR ==================== */}
      {subTab === "pos" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Izquierda: Selector de Material */}
          <div className="xl:col-span-5 bg-white p-4 lg:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-widest text-slate-800">
                Agregar Material a la Venta
              </h3>
              <label className="flex items-center gap-1.5 text-[10px] font-black uppercase text-slate-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={posOnlyWithStock}
                  onChange={(e) => setPosOnlyWithStock(e.target.checked)}
                />
                Solo con stock
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => {
                  setPosCategory("aluminum");
                  setPosSelectedId("");
                  setPosSearch("");
                  setPosAllowManualPrice(false);
                  setPosManualPrice("");
                }}
                className={`py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 border transition-all ${
                  posCategory === "aluminum"
                    ? "bg-sky-600 text-white border-sky-700"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                <Package size={14} /> Aluminio
              </button>
              <button
                onClick={() => {
                  setPosCategory("glass");
                  setPosSelectedId("");
                  setPosSearch("");
                  setPosAllowManualPrice(false);
                  setPosManualPrice("");
                }}
                className={`py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 border transition-all ${
                  posCategory === "glass"
                    ? "bg-blue-600 text-white border-blue-700"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                <Layers size={14} /> Vidrios
              </button>
              <button
                onClick={() => {
                  setPosCategory("accessory");
                  setPosSelectedId("");
                  setPosSearch("");
                  setPosAllowManualPrice(false);
                  setPosManualPrice("");
                }}
                className={`py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 border transition-all ${
                  posCategory === "accessory"
                    ? "bg-slate-800 text-white border-slate-900"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                <Wind size={14} /> Accesorios
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div
                className={`relative ${
                  posCategory === "aluminum" ? "sm:col-span-7" : "sm:col-span-12"
                }`}
              >
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  placeholder="Buscar por código o nombre (ej: 6201, Float 4mm)..."
                  value={posSearch}
                  onChange={(e) => setPosSearch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-xs font-semibold outline-none focus:border-sky-500"
                />
              </div>
              {posCategory === "aluminum" && (
                <select
                  value={posLineFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPosLineFilter(next);
                    setPosSelectedId("");
                    setPosLine(next === "all" ? "" : next);
                    setPosCustomLine("");
                    setPosAllowManualPrice(false);
                    setPosManualPrice("");
                  }}
                  title="Filtrar perfiles por línea"
                  className="sm:col-span-5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-sky-500"
                >
                  <option value="all">Todas las Líneas</option>
                  <option value="GENERAL">GENERAL</option>
                  {knownLines.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                Seleccionar Ítem ({posCatalogMatches.length} resultados)
              </label>
              <select
                value={
                  posCategory === "aluminum"
                    ? posSelectedProfile?.id || ""
                    : posCategory === "glass"
                      ? posSelectedGlass?.id || ""
                      : posSelectedAccessory?.id || ""
                }
                onChange={(e) => {
                  setPosSelectedId(e.target.value);
                  setPosAllowManualPrice(false);
                  setPosManualPrice("");
                  if (posCategory === "aluminum") {
                    const suggested = profileLinesMap.get(e.target.value)?.[0];
                    setPosLine(
                      posLineFilter !== "all"
                        ? posLineFilter
                        : suggested || "",
                    );
                    setPosCustomLine("");
                  }
                }}
                className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-bold text-slate-800 outline-none focus:border-sky-500"
              >
                {posCatalogOptions}
              </select>
            </div>

            {/* Opciones específicas por rubro */}
            {posCategory === "aluminum" && posSelectedProfile && (
              <div className="space-y-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[9px] font-black uppercase text-slate-400">
                      Línea de Perfil
                    </label>
                    <select
                      value={
                        posLine === "__CUSTOM__"
                          ? "__CUSTOM__"
                          : posEffectiveLine
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        setPosLine(val);
                        if (val !== "__CUSTOM__") setPosCustomLine("");
                      }}
                      className="mt-1 w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800 outline-none focus:border-sky-500"
                    >
                      <option value="GENERAL">GENERAL</option>
                      {knownLines.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                      {posEffectiveLine !== "GENERAL" &&
                        posLine !== "__CUSTOM__" &&
                        !knownLines.includes(posEffectiveLine) && (
                          <option value={posEffectiveLine}>
                            {posEffectiveLine}
                          </option>
                        )}
                      <option value="__CUSTOM__">+ Otra Línea...</option>
                    </select>
                    {posLine === "__CUSTOM__" && (
                      <input
                        type="text"
                        placeholder="Escribir línea..."
                        value={posCustomLine}
                        onChange={(e) => setPosCustomLine(e.target.value)}
                        className="mt-1.5 w-full bg-white border border-sky-300 rounded-xl px-2.5 py-1.5 text-xs font-bold outline-none focus:border-sky-500"
                      />
                    )}
                  </div>
                  <div>
                    <label className="text-[9px] font-black uppercase text-slate-400">
                      Color / Acabado
                    </label>
                    <select
                      value={posColorId}
                      onChange={(e) => {
                        setPosColorId(e.target.value);
                        setPosAllowManualPrice(false);
                        setPosManualPrice("");
                      }}
                      className="mt-1 w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold"
                    >
                      <option value="default">Natural / Sin Tratamiento</option>
                      {treatments.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    Modalidad de Venta
                  </label>
                  <div className="grid grid-cols-3 gap-2 mt-1">
                    {(
                      [
                        { id: "barra", label: "Por Barra" },
                        { id: "metro", label: "Por Metro (m)" },
                        { id: "kg", label: "Por Kilo (Kg)" },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setPosAluMode(m.id);
                          setPosAllowManualPrice(false);
                          setPosManualPrice("");
                        }}
                        className={`py-2 rounded-xl text-[10px] font-black uppercase border transition-all ${
                          posAluMode === m.id
                            ? "bg-sky-600 text-white border-sky-700"
                            : "bg-white text-slate-600 border-slate-200"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {posCategory === "glass" && posSelectedGlass && (
              <div className="space-y-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <div>
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    Modalidad de Venta Vidrio
                  </label>
                  <div className="grid grid-cols-3 gap-2 mt-1">
                    {(
                      [
                        { id: "corte", label: "Corte mm" },
                        { id: "plancha", label: "Plancha" },
                        { id: "m2", label: "Por m²" },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setPosGlassMode(m.id);
                          setPosAllowManualPrice(false);
                          setPosManualPrice("");
                        }}
                        className={`py-2 rounded-xl text-[10px] font-black uppercase border transition-all ${
                          posGlassMode === m.id
                            ? "bg-blue-600 text-white border-blue-700"
                            : "bg-white text-slate-600 border-slate-200"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {posGlassMode === "corte" && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[9px] font-black uppercase text-slate-400">
                        Ancho (mm)
                      </label>
                      <input
                        type="number"
                        value={posCutW}
                        onChange={(e) => setPosCutW(e.target.value)}
                        className="mt-1 w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] font-black uppercase text-slate-400">
                        Alto (mm)
                      </label>
                      <input
                        type="number"
                        value={posCutH}
                        onChange={(e) => setPosCutH(e.target.value)}
                        className="mt-1 w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-mono font-bold"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Cantidad + Precio Automático desde Base de Datos */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Cantidad ({posPreviewLine?.saleMode || "un"})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  value={posQty}
                  onChange={(e) => setPosQty(e.target.value)}
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono font-black outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1">
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    P. Unit. (Base Datos +{stockMargin}%)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !posAllowManualPrice;
                      setPosAllowManualPrice(next);
                      if (!next) setPosManualPrice("");
                    }}
                    className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded transition-colors ${
                      posAllowManualPrice
                        ? "bg-amber-100 text-amber-800"
                        : "text-slate-400 hover:text-slate-600"
                    }`}
                    title="Opcional: desbloquear precio manual para este ítem"
                  >
                    {posAllowManualPrice ? "Usar BD" : "Manual"}
                  </button>
                </div>
                {posAllowManualPrice ? (
                  <input
                    type="number"
                    step="any"
                    placeholder={
                      posPreviewLine
                        ? `$${posPreviewLine.suggestedUnitPrice.toLocaleString("es-AR")}`
                        : "0.00"
                    }
                    value={posManualPrice}
                    onChange={(e) => setPosManualPrice(e.target.value)}
                    className="mt-1 w-full bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 text-sm font-mono font-black text-amber-900 outline-none focus:border-amber-500"
                  />
                ) : (
                  <div className="mt-1 w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono font-black text-slate-800 flex items-center justify-between">
                    <span>
                      $
                      {posPreviewLine
                        ? posPreviewLine.suggestedUnitPrice.toLocaleString("es-AR", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : "0,00"}
                    </span>
                    <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-sky-100 text-sky-700">
                      BD
                    </span>
                  </div>
                )}
              </div>
            </div>

            {posPreviewLine && (
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-[11px] pb-1 border-b border-emerald-200/70">
                  <span className="font-bold text-slate-600">
                    Costo Base de Datos:
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    $
                    {(
                      posPreviewLine.baseCostTotal /
                      Math.max(0.0001, posPreviewLine.quantity)
                    ).toLocaleString("es-AR", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                    /{posPreviewLine.saleMode}
                    {posCategory === "aluminum" && posSelectedProfile && (
                      <span className="text-[10px] text-slate-500 ml-1">
                        (Alu ${Number(config.aluminumPricePerKg || 0)} + Color $
                        {Number(
                          treatments.find((t) => t.id === posColorId)
                            ?.pricePerKg || 0,
                        )}
                        /kg)
                      </span>
                    )}
                    {posCategory === "glass" && posSelectedGlass && (
                      <span className="text-[10px] text-slate-500 ml-1">
                        (${Number(posSelectedGlass.pricePerM2 || 0)}/m²)
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600">Stock actual:</span>
                  <span
                    className={`font-mono font-black ${
                      (posMatchingStock?.quantity || 0) >=
                      posPreviewLine.stockDeductionQty
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {posMatchingStock
                      ? `${posMatchingStock.quantity.toFixed(2)} ${posMatchingStock.unit}`
                      : `0 ${posPreviewLine.stockUnit} (Sin registro previo)`}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600">
                    Descuenta de stock:
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    -{posPreviewLine.stockDeductionQty.toFixed(3)}{" "}
                    {posPreviewLine.stockUnit}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-emerald-200/80">
                  <span className="font-black uppercase text-[10px] text-emerald-800">
                    Subtotal (+{stockMargin}%):
                  </span>
                  <span className="font-mono font-black text-base text-emerald-800">
                    ${posPreviewLine.subtotal.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleAddToCart}
              disabled={!posPreviewLine}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-black uppercase text-xs tracking-widest shadow-md flex items-center justify-center gap-2 transition-all active:scale-98"
            >
              <Plus size={16} /> Agregar al Comprobante
            </button>
          </div>

          {/* Derecha: Carrito & Confirmación */}
          <div className="xl:col-span-7 bg-white p-4 lg:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Receipt size={18} className="text-emerald-600" />
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-800">
                    {editingBudgetId
                      ? `Editando Presupuesto ${editingBudgetNumber}`
                      : "Comprobante de Venta Mostrador"}
                  </h3>
                </div>
                <div className="flex items-center gap-3">
                  {editingBudgetId && (
                    <button
                      onClick={() => resetPosForm()}
                      className="text-[10px] font-black uppercase text-slate-500 hover:text-slate-800"
                    >
                      Nuevo / Cancelar edición
                    </button>
                  )}
                  {cart.length > 0 && (
                    <button
                      onClick={() => setCart([])}
                      className="text-[10px] font-black uppercase text-red-500 hover:underline"
                    >
                      Vaciar lista
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2.5 bg-slate-50/80 border border-slate-200 rounded-2xl p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[9px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Users size={12} className="text-indigo-600" />
                    Cuenta de Cliente
                  </label>
                  <button
                    type="button"
                    onClick={() => openClientModal(null, true)}
                    className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                  >
                    <UserPlus size={12} /> Nueva Cuenta
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-5">
                    <select
                      value={saleClientId}
                      onChange={(e) => handleSelectPosClient(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800"
                    >
                      <option value="">Consumidor Final (Sin cuenta)</option>
                      {stockClients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.useIndividualDiscount
                            ? ` · Desc. Indiv. ${c.individualDiscountPercentage || 0}%`
                            : c.phone
                              ? ` · ${c.phone}`
                              : ""}
                        </option>
                      ))}
                      <option value="__NEW__">+ Crear Nueva Cuenta...</option>
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      placeholder="Nombre / Razón Social"
                      value={saleClientName}
                      onChange={(e) => {
                        setSaleClientName(e.target.value);
                        if (saleClientId) {
                          const linked = stockClients.find((c) => c.id === saleClientId);
                          if (linked && linked.name !== e.target.value) {
                            setSaleClientId("");
                          }
                        }
                      }}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      placeholder="Teléfono (Opcional)"
                      value={saleClientPhone}
                      onChange={(e) => setSaleClientPhone(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
                    />
                  </div>
                </div>
                {activePosClient && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px]">
                    {isPosIndividualDiscountActive ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800 font-black uppercase">
                        Descuento Individual Activo: {activePosClient.individualDiscountPercentage || 0}%
                        <span className="font-semibold text-indigo-600 normal-case">
                          (Desc. General {stockGeneralDiscount}% desconectado)
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-bold">
                        Usa Descuento General ({stockGeneralDiscount}%)
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleJumpToClientAccount(activePosClient.id, activePosClient.name)
                      }
                      className="font-black uppercase text-indigo-600 hover:underline"
                    >
                      Ver cuenta / Configurar descuento
                    </button>
                  </div>
                )}
              </div>

              {cart.length === 0 ? (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 space-y-2">
                  <ShoppingCart size={36} className="mx-auto opacity-30" />
                  <p className="text-[11px] font-black uppercase tracking-widest">
                    Agrega perfiles, vidrios o accesorios desde la izquierda
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[9px] font-black uppercase text-slate-500">
                      <tr>
                        <th className="p-3">Material / Línea / Color</th>
                        <th className="p-3">Modo</th>
                        <th className="p-3 text-center">Cant.</th>
                        {posDeliveryMode === "parcial" && (
                          <th className="p-3 text-center text-amber-700">
                            Entrega Hoy
                          </th>
                        )}
                        <th className="p-3 text-right">P. Unit.</th>
                        <th className="p-3 text-right">Subtotal</th>
                        <th className="p-3"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cart.map((it) => (
                        <tr key={it.id} className="hover:bg-slate-50/70">
                          <td className="p-3">
                            <div className="font-mono font-black text-slate-900">
                              {it.code}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {it.detail}
                            </div>
                            {it.category === "aluminum" && (
                              <div className="text-[10px] font-bold text-sky-600">
                                {it.line} · {it.colorName} (-
                                {it.stockDeductionQty.toFixed(2)} barras)
                              </div>
                            )}
                            {it.category === "glass" && (
                              <div className="text-[10px] font-bold text-blue-600">
                                -{it.stockDeductionQty.toFixed(2)} m²
                                {it.saleMode === "corte" &&
                                  ` (${it.cutWidthMm}x${it.cutHeightMm}mm)`}
                              </div>
                            )}
                          </td>
                          <td className="p-3 font-bold uppercase text-[10px] text-slate-600">
                            {it.saleMode}
                          </td>
                          <td className="p-3 text-center font-mono font-black">
                            {it.quantity}
                          </td>
                          {posDeliveryMode === "parcial" && (
                            <td className="p-3 text-center">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                max={it.quantity}
                                value={posPartialDelivered[it.id] ?? String(it.quantity)}
                                onChange={(e) =>
                                  setPosPartialDelivered((prev) => ({
                                    ...prev,
                                    [it.id]: e.target.value,
                                  }))
                                }
                                className="w-16 bg-amber-50 border border-amber-300 rounded-lg px-2 py-1 text-center font-mono font-black text-amber-900"
                              />
                            </td>
                          )}
                          <td className="p-3 text-right font-mono font-bold">
                            <div>
                              ${it.unitPrice.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div
                              className={`text-[9px] font-black uppercase ${
                                it.isManualPrice ? "text-amber-600" : "text-sky-600"
                              }`}
                            >
                              {it.isManualPrice ? "Manual" : "Base Datos"}
                            </div>
                          </td>
                          <td className="p-3 text-right font-mono font-black text-slate-900">
                            ${it.subtotal.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 text-right">
                            <button
                              onClick={() =>
                                setCart((prev) =>
                                  prev.filter((x) => x.id !== it.id),
                                )
                              }
                              className="p-1 text-slate-300 hover:text-red-600"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="pt-4 border-t-2 border-slate-100 space-y-3">
              {/* Lo primero: Modalidad de Pago */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[9px] font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <Wallet size={13} className="text-indigo-600" />
                    Forma de Pago:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        {
                          id: "efectivo",
                          label: "Efectivo",
                          icon: Banknote,
                          activeClass:
                            "bg-emerald-600 text-white border-emerald-700",
                        },
                        {
                          id: "transferencia",
                          label: "Transferencia",
                          icon: CreditCard,
                          activeClass: "bg-sky-600 text-white border-sky-700",
                        },
                        {
                          id: "cuenta_corriente",
                          label: "Queda en Cuenta",
                          icon: Wallet,
                          activeClass:
                            "bg-rose-600 text-white border-rose-700",
                        },
                      ] as const
                    ).map((pm) => {
                      const Icon = pm.icon;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setPosPaymentMethod(pm.id)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border inline-flex items-center gap-1.5 transition-all ${
                            posPaymentMethod === pm.id
                              ? pm.activeClass
                              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          <Icon size={13} />
                          {pm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {posPaymentMethod === "cuenta_corriente" && (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-[11px] font-bold ${
                      isGenericClientForCredit
                        ? "bg-rose-50 border-rose-300 text-rose-800"
                        : "bg-indigo-50/70 border-indigo-200 text-indigo-900"
                    }`}
                  >
                    {isGenericClientForCredit ? (
                      <>
                        <span>
                          Para cargar material a cuenta corriente, selecciona una
                          Cuenta de Cliente (o crea una nueva) arriba.
                        </span>
                        <button
                          type="button"
                          onClick={() => openClientModal(null, true)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black uppercase inline-flex items-center gap-1"
                        >
                          <UserPlus size={12} /> Nueva Cuenta
                        </button>
                      </>
                    ) : (
                      <span>
                        Se cargará a la cuenta de{" "}
                        <strong className="font-black">{saleClientName}</strong>{" "}
                        con saldo pendiente de{" "}
                        <strong className="font-mono font-black">
                          $
                          {cartTotals.total.toLocaleString("es-AR", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </strong>{" "}
                        para cobrar luego en Efectivo o Transferencia.
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Modalidad de entrega al confirmar */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Truck size={13} className="text-sky-600" />
                  Estado de Entrega al Confirmar:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: "entregado", label: "Entrega Completa" },
                      { id: "parcial", label: "Entrega Parcial" },
                      { id: "pendiente", label: "Pendiente de Retiro" },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setPosDeliveryMode(mode.id)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border transition-all ${
                        posDeliveryMode === mode.id
                          ? mode.id === "entregado"
                            ? "bg-emerald-600 text-white border-emerald-700"
                            : mode.id === "parcial"
                              ? "bg-amber-500 text-white border-amber-600"
                              : "bg-slate-800 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[9px] font-black uppercase text-slate-400">
                      {isPosIndividualDiscountActive
                        ? "Desc. Individual %"
                        : "Descuento General %"}
                    </label>
                    {isPosIndividualDiscountActive ? (
                      <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                        Gral. {stockGeneralDiscount}% Desc.
                      </span>
                    ) : (
                      stockGeneralDiscount > 0 && (
                        <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          General Activo
                        </span>
                      )
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={saleDiscountPct}
                    readOnly={isPosIndividualDiscountActive}
                    onChange={(e) => {
                      if (!isPosIndividualDiscountActive) {
                        setSaleDiscountPct(e.target.value);
                      }
                    }}
                    title={
                      isPosIndividualDiscountActive
                        ? "Descuento General desconectado: aplica el descuento individual configurado en esta cuenta"
                        : "Descuento aplicado a esta operación"
                    }
                    className={`mt-1 w-full rounded-xl px-3 py-2 text-xs font-mono font-bold border ${
                      isPosIndividualDiscountActive
                        ? "bg-indigo-50 border-indigo-300 text-indigo-900 cursor-not-allowed"
                        : "bg-slate-50 border-slate-200 text-slate-800"
                    }`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    Notas / Referencia
                  </label>
                  <input
                    type="text"
                    placeholder="Retira en mostrador, detalle de pago o remito..."
                    value={saleNotes}
                    onChange={(e) => setSaleNotes(e.target.value)}
                    className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saleIncludeTax}
                      onChange={(e) => setSaleIncludeTax(e.target.checked)}
                    />
                    Sumar IVA ({config.taxRate || 21}%)
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoDownloadPdf}
                      onChange={(e) => setAutoDownloadPdf(e.target.checked)}
                    />
                    Descargar PDF al confirmar
                  </label>
                </div>

                <div className="text-right">
                  <div className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                    Total Venta Mostrador
                  </div>
                  <div className="text-3xl font-black font-mono text-slate-900">
                    ${cartTotals.total.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleSaveBudget}
                  disabled={cart.length === 0 || isSubmittingSale}
                  className="w-full py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white font-black uppercase text-xs tracking-widest shadow-md flex items-center justify-center gap-2 transition-all"
                >
                  <Save size={17} />{" "}
                  {editingBudgetId
                    ? "Actualizar Presupuesto"
                    : "Guardar Presupuesto"}
                </button>
                <button
                  type="button"
                  onClick={handleFinalizeSale}
                  disabled={
                    cart.length === 0 ||
                    isSubmittingSale ||
                    isGenericClientForCredit
                  }
                  className={`w-full py-3.5 rounded-2xl disabled:opacity-40 text-white font-black uppercase text-xs tracking-widest shadow-lg flex items-center justify-center gap-2 transition-all ${
                    posPaymentMethod === "cuenta_corriente"
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-slate-900 hover:bg-emerald-600"
                  }`}
                >
                  <Check size={18} />
                  {posPaymentMethod === "cuenta_corriente"
                    ? "Cargar a Cuenta y Descontar Stock"
                    : "Confirmar Venta y Descontar Stock"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2B: CUENTAS DE CLIENTES ==================== */}
      {subTab === "clients" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-[15px]">
          {/* Izquierda: Directorio de Clientes */}
          <div className="lg:col-span-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users size={16} className="text-indigo-600" />
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-800">
                  Cuentas ({filteredClientAccounts.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => openClientModal(null, false)}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 transition-all"
              >
                <UserPlus size={13} /> Nuevo Cliente
              </button>
            </div>

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                placeholder="Buscar cliente, teléfono, CUIT..."
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs font-semibold outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "with_debt", label: "Con Saldo" },
                  { id: "pending_delivery", label: "Pend. Entrega" },
                  { id: "with_budgets", label: "Con Presup." },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setClientFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider border transition-all ${
                    clientFilter === f.id
                      ? "bg-indigo-600 text-white border-indigo-700"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
              {filteredClientAccounts.length === 0 ? (
                <div className="py-10 text-center border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 text-[11px] font-bold">
                  No hay cuentas que coincidan
                </div>
              ) : (
                filteredClientAccounts.map((acc) => {
                  const isActive = activeClientAccount?.key === acc.key;
                  return (
                    <button
                      key={acc.key}
                      type="button"
                      onClick={() => setSelectedClientKey(acc.key)}
                      className={`w-full text-left p-3 rounded-xl border transition-all space-y-1.5 ${
                        isActive
                          ? "bg-indigo-50/70 border-indigo-400 shadow-xs"
                          : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-black text-xs text-slate-900 truncate flex items-center gap-1.5">
                            {acc.name}
                            {!acc.client && !acc.isConsumidorFinal && (
                              <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                                Sin ficha
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium truncate">
                            {acc.phone || acc.client?.cuitDni || "Sin teléfono"}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {acc.pendingDebt > 0.01 ? (
                            <>
                              <div className="font-mono font-black text-xs text-rose-700">
                                ${acc.pendingDebt.toLocaleString("es-AR")}
                              </div>
                              <div className="text-[9px] text-rose-500 font-black uppercase">
                                debe
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="font-mono font-black text-xs text-slate-900">
                                ${acc.netTotal.toLocaleString("es-AR")}
                              </div>
                              <div className="text-[9px] text-slate-400 font-semibold">
                                neto
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-black uppercase">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {acc.sales.length} venta(s)
                        </span>
                        {acc.pendingDebt > 0.01 ? (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 inline-flex items-center gap-0.5">
                            <Wallet size={9} /> Saldo ${acc.pendingDebt.toLocaleString("es-AR")}
                          </span>
                        ) : acc.sales.length > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                            Al día
                          </span>
                        ) : null}
                        {acc.budgets.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                            {acc.budgets.length} pres.
                          </span>
                        )}
                        {acc.creditNotes.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                            {acc.creditNotes.length} NC/Cambio
                          </span>
                        )}
                        {acc.client?.useIndividualDiscount && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200">
                            Desc. Indiv. {acc.client.individualDiscountPercentage || 0}%
                          </span>
                        )}
                        {acc.pendingDeliverySalesCount > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-0.5">
                            <Clock size={9} /> {acc.pendingDeliverySalesCount} pend. entrega
                          </span>
                        ) : acc.sales.length > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 inline-flex items-center gap-0.5">
                            <CheckCircle2 size={9} /> Entregado
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Derecha: Legajo / Detalle de la Cuenta Seleccionada */}
          <div className="lg:col-span-8 bg-white p-4 lg:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            {!activeClientAccount ? (
              <div className="py-16 text-center space-y-3 text-slate-400">
                <Users size={40} className="mx-auto opacity-30" />
                <div className="text-xs font-black uppercase tracking-widest">
                  Crea una cuenta de cliente o selecciona una existente
                </div>
                <button
                  type="button"
                  onClick={() => openClientModal(null, false)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1.5"
                >
                  <UserPlus size={14} /> Crear Primera Cuenta
                </button>
              </div>
            ) : (
              <>
                {/* Cabecera del Cliente */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-black text-slate-900">
                        {activeClientAccount.name}
                      </h3>
                      {activeClientAccount.client?.cuitDni && (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700">
                          CUIT/DNI: {activeClientAccount.client.cuitDni}
                        </span>
                      )}
                      {!activeClientAccount.client &&
                        !activeClientAccount.isConsumidorFinal && (
                          <button
                            type="button"
                            onClick={() =>
                              openClientModal(null, false, {
                                name: activeClientAccount.name,
                                phone: activeClientAccount.phone,
                              })
                            }
                            className="text-[9px] font-black uppercase px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                          >
                            + Guardar Ficha Formal
                          </button>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 font-medium">
                      {activeClientAccount.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone size={12} className="text-slate-400" />
                          {activeClientAccount.phone}
                        </span>
                      )}
                      {activeClientAccount.client?.address && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={12} className="text-slate-400" />
                          {activeClientAccount.client.address}
                        </span>
                      )}
                      {activeClientAccount.client?.notes && (
                        <span className="italic text-slate-400">
                          "{activeClientAccount.client.notes}"
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {activeClientAccount.client && (
                      <button
                        type="button"
                        onClick={() => openClientModal(activeClientAccount.client, false)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase inline-flex items-center gap-1"
                      >
                        <Edit3 size={12} /> Editar
                      </button>
                    )}
                    {activeClientAccount.pendingDebt > 0.01 && (
                      <button
                        type="button"
                        onClick={() => openPaymentModalForAccount(activeClientAccount)}
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase inline-flex items-center gap-1 shadow-xs"
                      >
                        <Banknote size={12} /> Cobrar Saldo
                      </button>
                    )}
                    {!activeClientAccount.isConsumidorFinal && (
                      <button
                        type="button"
                        onClick={() =>
                          handleStartSaleForClient(
                            activeClientAccount.client,
                            activeClientAccount.name,
                            activeClientAccount.phone,
                            "cuenta_corriente",
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black uppercase inline-flex items-center gap-1 shadow-xs"
                      >
                        <Wallet size={12} /> Cargar a Cuenta
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleStartSaleForClient(
                          activeClientAccount.client,
                          activeClientAccount.name,
                          activeClientAccount.phone,
                          "efectivo",
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase inline-flex items-center gap-1 shadow-xs"
                    >
                      <ShoppingCart size={12} /> Vender / Presupuestar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openCreditNoteModal(undefined, {
                          clientId: activeClientAccount.client?.id,
                          clientName: activeClientAccount.name,
                          clientPhone: activeClientAccount.phone,
                          defaultKind: "cambio",
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-300 text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                    >
                      <ArrowLeftRight size={12} /> Cambio / NC
                    </button>
                  </div>
                </div>

                {/* Selector de Descuento Individual de la Cuenta */}
                {!activeClientAccount.isConsumidorFinal && (
                  <div
                    className={`p-3 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      activeClientAccount.client?.useIndividualDiscount
                        ? "bg-indigo-50/80 border-indigo-300"
                        : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(
                          activeClientAccount.client?.useIndividualDiscount,
                        )}
                        disabled={isSavingClient}
                        onClick={() =>
                          handleUpdateAccountIndividualDiscount(
                            activeClientAccount,
                            !Boolean(
                              activeClientAccount.client?.useIndividualDiscount,
                            ),
                            accountDiscountDraft,
                          )
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
                          activeClientAccount.client?.useIndividualDiscount
                            ? "bg-indigo-600"
                            : "bg-slate-300"
                        }`}
                        title="Activar o desactivar descuento individual para esta cuenta"
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                            activeClientAccount.client?.useIndividualDiscount
                              ? "translate-x-5"
                              : "translate-x-0"
                          }`}
                        />
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-black uppercase tracking-wider text-slate-900">
                            Descuento Individual
                          </span>
                          {activeClientAccount.client?.useIndividualDiscount ? (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                              Activo · Desc. General ({stockGeneralDiscount}%) Desconectado
                            </span>
                          ) : (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                              Inactivo · Usa Desc. General ({stockGeneralDiscount}%)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {activeClientAccount.client?.useIndividualDiscount
                            ? `Al vender o presupuestar a ${activeClientAccount.name}, se desconecta el descuento general y se aplica su descuento propio.`
                            : "Al activarlo, desconecta el descuento general y aplica únicamente el porcentaje definido para esta cuenta."}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-xl px-2.5 py-1.5">
                        <Percent size={12} className="text-indigo-600" />
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          disabled={
                            !activeClientAccount.client?.useIndividualDiscount ||
                            isSavingClient
                          }
                          value={accountDiscountDraft}
                          onChange={(e) => setAccountDiscountDraft(e.target.value)}
                          onBlur={() => {
                            if (activeClientAccount.client?.useIndividualDiscount) {
                              handleUpdateAccountIndividualDiscount(
                                activeClientAccount,
                                true,
                                accountDiscountDraft,
                              );
                            }
                          }}
                          className="w-14 text-right font-mono text-xs font-black text-slate-900 outline-none bg-transparent disabled:text-slate-400"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={
                          !activeClientAccount.client?.useIndividualDiscount ||
                          isSavingClient
                        }
                        onClick={() =>
                          handleUpdateAccountIndividualDiscount(
                            activeClientAccount,
                            true,
                            accountDiscountDraft,
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-[10px] font-black uppercase tracking-wider transition-all"
                      >
                        {accountDiscountSavedFlash ? "Guardado" : "Guardar %"}
                      </button>
                    </div>
                  </div>
                )}

                {/* Resumen de Cuenta */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[9px] font-black uppercase text-slate-400">
                      Vendido ({activeClientAccount.sales.length})
                    </div>
                    <div className="text-sm font-black font-mono text-slate-900">
                      ${activeClientAccount.grossSold.toLocaleString("es-AR")}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
                    <div className="text-[9px] font-black uppercase text-amber-700">
                      NC / Cambios ({activeClientAccount.creditNotes.length})
                    </div>
                    <div className="text-sm font-black font-mono text-amber-800">
                      -${activeClientAccount.totalCredited.toLocaleString("es-AR")}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200">
                    <div className="text-[9px] font-black uppercase text-sky-700">
                      Neto Cuenta
                    </div>
                    <div className="text-sm font-black font-mono text-sky-900">
                      ${activeClientAccount.netTotal.toLocaleString("es-AR")}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                    <div className="text-[9px] font-black uppercase text-emerald-700">
                      Pagado
                    </div>
                    <div className="text-sm font-black font-mono text-emerald-800">
                      ${activeClientAccount.totalPaid.toLocaleString("es-AR")}
                    </div>
                  </div>
                  <div
                    className={`p-2.5 rounded-xl border ${
                      activeClientAccount.pendingDebt > 0.01
                        ? "bg-rose-50 border-rose-300"
                        : "bg-emerald-50/50 border-emerald-200"
                    }`}
                  >
                    <div
                      className={`text-[9px] font-black uppercase ${
                        activeClientAccount.pendingDebt > 0.01
                          ? "text-rose-700"
                          : "text-emerald-700"
                      }`}
                    >
                      Saldo en Cuenta
                    </div>
                    <div
                      className={`text-sm font-black font-mono ${
                        activeClientAccount.pendingDebt > 0.01
                          ? "text-rose-800"
                          : "text-emerald-700"
                      }`}
                    >
                      {activeClientAccount.pendingDebt > 0.01
                        ? `$${activeClientAccount.pendingDebt.toLocaleString("es-AR")}`
                        : "Al día"}
                    </div>
                  </div>
                  <div
                    className={`p-2.5 rounded-xl border ${
                      activeClientAccount.pendingDeliverySalesCount > 0
                        ? "bg-amber-50 border-amber-300"
                        : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="text-[9px] font-black uppercase text-slate-500">
                      Entregas
                    </div>
                    <div
                      className={`text-xs font-black ${
                        activeClientAccount.pendingDeliverySalesCount > 0
                          ? "text-amber-800"
                          : "text-emerald-700"
                      }`}
                    >
                      {activeClientAccount.pendingDeliverySalesCount > 0
                        ? `${activeClientAccount.pendingDeliverySalesCount} venta(s) pend.`
                        : activeClientAccount.sales.length > 0
                          ? "Todo entregado"
                          : "Sin ventas"}
                    </div>
                  </div>
                </div>

                {/* Sub-tabs de la ficha del cliente */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      {
                        id: "sales_deliveries",
                        label: `Qué se Vendió y Entregó (${activeClientAccount.sales.length})`,
                      },
                      {
                        id: "credit_notes",
                        label: `Cambios y Notas de Crédito (${activeClientAccount.creditNotes.length})`,
                      },
                      {
                        id: "budgets",
                        label: `Presupuestos (${activeClientAccount.budgets.length})`,
                      },
                      {
                        id: "timeline",
                        label: "Línea de Tiempo",
                      },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setClientDetailTab(t.id)}
                      className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${
                        clientDetailTab === t.id
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Contenido de la ficha del cliente */}
                {clientDetailTab === "sales_deliveries" && (
                  activeClientAccount.sales.length === 0 ? (
                    <div className="py-10 text-center text-xs font-black uppercase tracking-widest text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
                      Este cliente aún no tiene ventas registradas
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activeClientAccount.sales.map((sale) => {
                        const delStatus = computeSaleDeliveryStatus(sale);
                        const payStatus = computeSalePaymentStatus(sale);
                        const paidAmt = getSalePaidAmount(sale);
                        const pendBal = getSalePendingBalance(sale);
                        const linkedNCs = activeClientAccount.creditNotes.filter(
                          (nc) =>
                            nc.relatedSaleId === sale.id ||
                            nc.relatedSaleNumber === sale.saleNumber,
                        );
                        return (
                          <div
                            key={sale.id}
                            className="border border-slate-200 rounded-2xl overflow-hidden"
                          >
                            <div className="bg-slate-50 px-3.5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-black text-xs text-sky-700">
                                  {sale.saleNumber}
                                </span>
                                <span className="text-[11px] text-slate-500 font-medium">
                                  {new Date(sale.createdAt).toLocaleString("es-AR")}
                                </span>
                                <span
                                  className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                                    pendBal > 0.01
                                      ? payStatus === "parcial"
                                        ? "bg-amber-100 text-amber-800 border border-amber-300"
                                        : "bg-rose-100 text-rose-800 border border-rose-300"
                                      : sale.paymentMethod === "transferencia"
                                        ? "bg-sky-100 text-sky-800"
                                        : "bg-emerald-100 text-emerald-800"
                                  }`}
                                >
                                  <Wallet size={10} />
                                  {pendBal > 0.01
                                    ? payStatus === "parcial"
                                      ? `Pago Parcial · Debe $${pendBal.toLocaleString("es-AR")}`
                                      : `En Cuenta · Debe $${pendBal.toLocaleString("es-AR")}`
                                    : `${getPaymentMethodLabel(sale.paymentMethod)} · Pagado`}
                                </span>
                                <span
                                  className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                                    delStatus === "entregado"
                                      ? "bg-emerald-100 text-emerald-700"
                                      : delStatus === "parcial"
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-red-100 text-red-700"
                                  }`}
                                >
                                  <Truck size={10} />
                                  {delStatus === "entregado"
                                    ? "Entregado"
                                    : delStatus === "parcial"
                                      ? "Entrega Parcial"
                                      : "Pendiente de Entrega"}
                                </span>
                                {linkedNCs.length > 0 && (
                                  <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                    {linkedNCs.length} NC/Cambio
                                  </span>
                                )}
                                {sale.discountPercentage > 0 && (
                                  <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                    Desc. {sale.discountPercentage}%
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-black text-sm text-slate-900 mr-2">
                                  ${sale.total.toLocaleString("es-AR")}
                                </span>
                                {pendBal > 0.01 && (
                                  <button
                                    type="button"
                                    onClick={() => openPaymentModalForSale(sale)}
                                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase inline-flex items-center gap-1"
                                  >
                                    <Banknote size={11} /> Registrar Pago
                                  </button>
                                )}
                                {delStatus !== "entregado" && (
                                  <button
                                    type="button"
                                    onClick={() => openDeliveryModal(sale)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase inline-flex items-center gap-1"
                                  >
                                    <Truck size={11} /> Registrar Entrega
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCreditNoteModal(sale, {
                                      clientId: activeClientAccount.client?.id,
                                      clientName: activeClientAccount.name,
                                      clientPhone: activeClientAccount.phone,
                                      defaultKind: "cambio",
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                                >
                                  <ArrowLeftRight size={11} /> Cambio / NC
                                </button>
                                <button
                                  type="button"
                                  onClick={() => generateCounterSalePDF(sale, config)}
                                  className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                                >
                                  <Download size={11} /> PDF
                                </button>
                              </div>
                            </div>

                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead className="bg-white border-b border-slate-100 text-[9px] font-black uppercase text-slate-400">
                                  <tr>
                                    <th className="px-3 py-2">Material Vendido</th>
                                    <th className="px-3 py-2 text-center">Vendido</th>
                                    <th className="px-3 py-2 text-center">Entregado</th>
                                    <th className="px-3 py-2 text-center">Pendiente</th>
                                    <th className="px-3 py-2 text-right">Subtotal</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {sale.items.map((it) => {
                                    const delivered = getSaleItemDeliveredQty(it, sale);
                                    const pending = getSaleItemPendingQty(it, sale);
                                    return (
                                      <tr key={it.id}>
                                        <td className="px-3 py-2">
                                          <span className="font-mono font-black text-slate-800">
                                            {it.code}
                                          </span>{" "}
                                          <span className="text-slate-600">
                                            — {it.detail}
                                          </span>
                                          {it.category === "aluminum" && (
                                            <span className="text-[10px] text-sky-600 font-bold ml-1.5">
                                              ({it.line} · {it.colorName})
                                            </span>
                                          )}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono font-bold">
                                          {it.quantity} {it.saleMode}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono font-bold text-emerald-700">
                                          {delivered} {it.saleMode}
                                        </td>
                                        <td
                                          className={`px-3 py-2 text-center font-mono font-black ${
                                            pending > 0
                                              ? "text-amber-700"
                                              : "text-slate-400"
                                          }`}
                                        >
                                          {pending > 0 ? `${pending} ${it.saleMode}` : "0"}
                                        </td>
                                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-800">
                                          ${it.subtotal.toLocaleString("es-AR")}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>

                            {sale.deliveries && sale.deliveries.length > 0 && (
                              <div className="bg-slate-50/70 px-3.5 py-2 border-t border-slate-100 space-y-1">
                                <div className="text-[9px] font-black uppercase text-slate-400">
                                  Registro de Entregas:
                                </div>
                                {sale.deliveries.map((del) => (
                                  <div
                                    key={del.id}
                                    className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2"
                                  >
                                    <span className="font-mono text-[10px] text-slate-400">
                                      {new Date(del.date).toLocaleString("es-AR")}
                                    </span>
                                    <span className="font-bold text-emerald-700">
                                      {del.items
                                        .map((x) => `${x.code} (${x.quantity} ${x.unit})`)
                                        .join(", ")}
                                    </span>
                                    {del.note && (
                                      <span className="text-slate-400">— {del.note}</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {((sale.payments && sale.payments.length > 0) ||
                              sale.paymentMethod === "cuenta_corriente") && (
                              <div className="bg-indigo-50/40 px-3.5 py-2 border-t border-slate-100 space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[9px] font-black uppercase text-indigo-700">
                                    Registro de Pagos ({getPaymentMethodLabel(sale.paymentMethod)}):
                                  </span>
                                  <span className="text-[10px] font-mono font-bold text-slate-600">
                                    Abonado: ${paidAmt.toLocaleString("es-AR")}
                                    {pendBal > 0.01 && (
                                      <span className="text-rose-700 font-black ml-2">
                                        · Saldo: ${pendBal.toLocaleString("es-AR")}
                                      </span>
                                    )}
                                  </span>
                                </div>
                                {sale.payments && sale.payments.length > 0 ? (
                                  sale.payments.map((pay) => (
                                    <div
                                      key={pay.id}
                                      className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2"
                                    >
                                      <span className="font-mono text-[10px] text-slate-400">
                                        {new Date(pay.date).toLocaleString("es-AR")}
                                      </span>
                                      <span className="font-mono font-black text-indigo-700">
                                        +${pay.amount.toLocaleString("es-AR")}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[9px] font-black uppercase text-slate-700">
                                        {pay.method === "transferencia"
                                          ? "Transferencia"
                                          : "Efectivo"}
                                      </span>
                                      {pay.note && (
                                        <span className="text-slate-400">— {pay.note}</span>
                                      )}
                                    </div>
                                  ))
                                ) : (
                                  <div className="text-[11px] text-rose-700 font-semibold">
                                    Sin pagos registrados aún (cargado a cuenta corriente).
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {clientDetailTab === "credit_notes" && (
                  activeClientAccount.creditNotes.length === 0 ? (
                    <div className="py-10 text-center text-xs font-black uppercase tracking-widest text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
                      No hay cambios ni notas de crédito para este cliente
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activeClientAccount.creditNotes.map((nc) => (
                        <div
                          key={nc.id}
                          className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-black text-xs text-amber-800">
                                {nc.saleNumber}
                              </span>
                              <span
                                className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                                  nc.creditKind === "cambio"
                                    ? "bg-indigo-100 text-indigo-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {nc.creditKind === "cambio"
                                  ? "Cambio de Material"
                                  : "Nota de Crédito"}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {new Date(nc.createdAt).toLocaleString("es-AR")}
                              </span>
                              {nc.relatedSaleNumber && (
                                <span className="text-[10px] font-mono text-slate-600">
                                  Ref: {nc.relatedSaleNumber}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-black text-sm text-amber-800">
                                -${nc.total.toLocaleString("es-AR")}
                              </span>
                              <button
                                type="button"
                                onClick={() => generateCounterSalePDF(nc, config)}
                                className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-600 text-amber-800 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                              >
                                <Download size={11} /> PDF
                              </button>
                            </div>
                          </div>
                          <div className="text-xs text-slate-700 space-y-0.5">
                            {nc.items.map((it) => (
                              <div key={it.id} className="flex justify-between">
                                <span>
                                  <strong className="font-mono">{it.code}</strong> — {it.detail} ({it.quantity} {it.saleMode})
                                </span>
                                <span className="font-mono font-bold">
                                  ${it.subtotal.toLocaleString("es-AR")}
                                </span>
                              </div>
                            ))}
                          </div>
                          {nc.notes && (
                            <div className="text-[11px] text-slate-500 italic">
                              Motivo: {nc.notes}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                )}

                {clientDetailTab === "budgets" && (
                  activeClientAccount.budgets.length === 0 ? (
                    <div className="py-10 text-center text-xs font-black uppercase tracking-widest text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
                      Este cliente no tiene presupuestos guardados
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[9px] font-black uppercase text-slate-500">
                          <tr>
                            <th className="p-3">Presupuesto</th>
                            <th className="p-3">Fecha</th>
                            <th className="p-3">Ítems</th>
                            <th className="p-3 text-right">Total</th>
                            <th className="p-3 text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeClientAccount.budgets.map((budget) => (
                            <tr key={budget.id} className="hover:bg-slate-50">
                              <td className="p-3 font-mono font-black text-sky-700">
                                {budget.saleNumber}
                              </td>
                              <td className="p-3 text-slate-500">
                                {new Date(budget.createdAt).toLocaleString("es-AR")}
                              </td>
                              <td className="p-3 text-slate-600">
                                {budget.items.length} línea(s)
                                {budget.discountPercentage > 0 && (
                                  <span className="ml-1.5 text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                                    -{budget.discountPercentage}%
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-right font-mono font-black">
                                ${budget.total.toLocaleString("es-AR")}
                              </td>
                              <td className="p-3 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleLoadBudgetToPos(budget)}
                                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-800 text-slate-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1"
                                  >
                                    <Edit3 size={11} /> Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleConvertBudgetDirectlyToSale(budget)
                                    }
                                    className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1"
                                  >
                                    <Check size={11} /> Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      generateCounterSalePDF(budget, config)
                                    }
                                    className="px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1"
                                  >
                                    <Download size={11} /> PDF
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {clientDetailTab === "timeline" && (
                  <div className="space-y-2">
                    {[
                      ...activeClientAccount.sales.map((s) => ({
                        id: `tl_sale_${s.id}`,
                        date: s.createdAt,
                        type: "venta" as const,
                        title: `Venta ${s.saleNumber}`,
                        detail: `${s.items.length} ítem(s) · ${getPaymentMethodLabel(s.paymentMethod)} · Entrega: ${computeSaleDeliveryStatus(s).toUpperCase()}${s.discountPercentage > 0 ? ` · Desc. ${s.discountPercentage}%` : ""}`,
                        amount: `+$${s.total.toLocaleString("es-AR")}`,
                        badgeClass:
                          s.paymentMethod === "cuenta_corriente"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-emerald-100 text-emerald-700",
                      })),
                      ...activeClientAccount.sales.flatMap((s) =>
                        (s.payments || []).map((p) => ({
                          id: `tl_pay_${p.id}`,
                          date: p.date,
                          type: "pago" as const,
                          title: `Pago de ${s.saleNumber}`,
                          detail: `${p.method === "transferencia" ? "Transferencia" : "Efectivo"}${p.note ? ` · ${p.note}` : ""}`,
                          amount: `$${p.amount.toLocaleString("es-AR")}`,
                          badgeClass: "bg-indigo-100 text-indigo-800",
                        })),
                      ),
                      ...activeClientAccount.sales.flatMap((s) =>
                        (s.deliveries || []).map((d) => ({
                          id: `tl_del_${d.id}`,
                          date: d.date,
                          type: "entrega" as const,
                          title: `Entrega de ${s.saleNumber}`,
                          detail: `${d.items.map((x) => `${x.code} x${x.quantity}`).join(", ")}${d.note ? ` · ${d.note}` : ""}`,
                          amount: "Entregado",
                          badgeClass: "bg-teal-100 text-teal-800",
                        })),
                      ),
                      ...activeClientAccount.creditNotes.map((nc) => ({
                        id: `tl_nc_${nc.id}`,
                        date: nc.createdAt,
                        type: "nc" as const,
                        title: `${nc.creditKind === "cambio" ? "Cambio" : "Nota de Crédito"} ${nc.saleNumber}`,
                        detail: `${nc.relatedSaleNumber ? `Ref. ${nc.relatedSaleNumber} · ` : ""}${nc.items.length} ítem(s)${nc.notes ? ` · ${nc.notes}` : ""}`,
                        amount: `-$${nc.total.toLocaleString("es-AR")}`,
                        badgeClass: "bg-amber-100 text-amber-800",
                      })),
                      ...activeClientAccount.budgets.map((b) => ({
                        id: `tl_pres_${b.id}`,
                        date: b.createdAt,
                        type: "presupuesto" as const,
                        title: `Presupuesto ${b.saleNumber}`,
                        detail: `${b.items.length} ítem(s)${b.discountPercentage > 0 ? ` · Desc. ${b.discountPercentage}%` : ""}`,
                        amount: `$${b.total.toLocaleString("es-AR")}`,
                        badgeClass: "bg-sky-100 text-sky-700",
                      })),
                    ]
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${ev.badgeClass}`}
                              >
                                {ev.type === "venta"
                                  ? "Venta"
                                  : ev.type === "pago"
                                    ? "Pago"
                                    : ev.type === "entrega"
                                      ? "Entrega"
                                      : ev.type === "nc"
                                        ? "NC / Cambio"
                                        : "Presupuesto"}
                              </span>
                              <span className="font-bold text-slate-900">
                                {ev.title}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {new Date(ev.date).toLocaleString("es-AR")}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                              {ev.detail}
                            </div>
                          </div>
                          <div className="font-mono font-black text-slate-800 shrink-0">
                            {ev.amount}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: VENTAS, PRESUPUESTOS, NOTAS DE CRÉDITO Y MOVIMIENTOS ==================== */}
      {subTab === "history" && (
        <div className="bg-white p-4 lg:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setHistorySubTab("sales")}
                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border ${
                  historySubTab === "sales"
                    ? "bg-emerald-600 text-white border-emerald-700"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                Ventas Mostrador ({confirmedSales.length})
              </button>
              <button
                onClick={() => setHistorySubTab("budgets")}
                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border ${
                  historySubTab === "budgets"
                    ? "bg-sky-600 text-white border-sky-700"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                Presupuestos Guardados ({savedBudgets.length})
              </button>
              <button
                onClick={() => setHistorySubTab("credit_notes")}
                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border ${
                  historySubTab === "credit_notes"
                    ? "bg-amber-600 text-white border-amber-700"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                Notas de Crédito ({creditNotes.length})
              </button>
              <button
                onClick={() => setHistorySubTab("movements")}
                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border ${
                  historySubTab === "movements"
                    ? "bg-slate-800 text-white border-slate-900"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                Movimientos de Stock ({movements.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => openCreditNoteModal()}
              className="px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-300 text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw size={14} /> Nueva Nota de Crédito (Devolución)
            </button>
          </div>

          {historySubTab === "sales" ? (
            confirmedSales.length === 0 ? (
              <div className="py-12 text-center text-xs font-black uppercase tracking-widest text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
                Aún no hay ventas mostrador registradas
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[9px] font-black uppercase text-slate-500">
                    <tr>
                      <th className="p-3">Comprobante</th>
                      <th className="p-3">Fecha</th>
                      <th className="p-3">Cliente</th>
                      <th className="p-3">Pago / Saldo</th>
                      <th className="p-3">Entrega</th>
                      <th className="p-3">Ítems</th>
                      <th className="p-3 text-right">Total</th>
                      <th className="p-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {confirmedSales.map((sale) => {
                      const delStatus = computeSaleDeliveryStatus(sale);
                      const payStatus = computeSalePaymentStatus(sale);
                      const pendBal = getSalePendingBalance(sale);
                      return (
                        <tr key={sale.id} className="hover:bg-slate-50">
                          <td className="p-3 font-mono font-black text-sky-700">
                            {sale.saleNumber}
                          </td>
                          <td className="p-3 text-slate-500 font-medium">
                            {new Date(sale.createdAt).toLocaleString("es-AR")}
                          </td>
                          <td className="p-3 font-bold text-slate-800">
                            <button
                              type="button"
                              onClick={() =>
                                handleJumpToClientAccount(sale.clientId, sale.clientName)
                              }
                              className="hover:text-indigo-600 hover:underline text-left"
                              title="Ver cuenta de este cliente"
                            >
                              {sale.clientName}
                            </button>
                          </td>
                          <td className="p-3">
                            <span
                              className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                                pendBal > 0.01
                                  ? payStatus === "parcial"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-rose-100 text-rose-800"
                                  : sale.paymentMethod === "transferencia"
                                    ? "bg-sky-100 text-sky-800"
                                    : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {pendBal > 0.01
                                ? `Debe $${pendBal.toLocaleString("es-AR")}`
                                : getPaymentMethodLabel(sale.paymentMethod)}
                            </span>
                          </td>
                          <td className="p-3">
                            <span
                              className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                                delStatus === "entregado"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : delStatus === "parcial"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-red-100 text-red-700"
                              }`}
                            >
                              {delStatus === "entregado"
                                ? "Entregado"
                                : delStatus === "parcial"
                                  ? "Parcial"
                                  : "Pendiente"}
                            </span>
                          </td>
                          <td className="p-3 text-slate-600">
                            {sale.items.length} línea(s)
                          </td>
                          <td className="p-3 text-right font-mono font-black text-slate-900">
                            ${sale.total.toLocaleString("es-AR")}
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {pendBal > 0.01 && (
                                <button
                                  onClick={() => openPaymentModalForSale(sale)}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                                  title="Registrar pago de saldo pendiente"
                                >
                                  <Banknote size={12} /> Cobrar
                                </button>
                              )}
                              {delStatus !== "entregado" && (
                                <button
                                  onClick={() => openDeliveryModal(sale)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                                  title="Registrar entrega pendiente"
                                >
                                  <Truck size={12} /> Entregar
                                </button>
                              )}
                              <button
                                onClick={() => openCreditNoteModal(sale)}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                                title="Crear Nota de Crédito o Cambio"
                              >
                                <RotateCcw size={12} /> NC / Cambio
                              </button>
                              <button
                                onClick={() => generateCounterSalePDF(sale, config)}
                                className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                              >
                                <Download size={13} /> PDF
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : historySubTab === "budgets" ? (
            savedBudgets.length === 0 ? (
              <div className="py-12 text-center text-xs font-black uppercase tracking-widest text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
                No hay presupuestos guardados en Venta Mostrador
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[9px] font-black uppercase text-slate-500">
                    <tr>
                      <th className="p-3">Presupuesto</th>
                      <th className="p-3">Fecha</th>
                      <th className="p-3">Cliente</th>
                      <th className="p-3">Ítems</th>
                      <th className="p-3 text-right">Total</th>
                      <th className="p-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {savedBudgets.map((budget) => (
                      <tr key={budget.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono font-black text-sky-700">
                          {budget.saleNumber}
                        </td>
                        <td className="p-3 text-slate-500 font-medium">
                          {new Date(budget.createdAt).toLocaleString("es-AR")}
                        </td>
                        <td className="p-3 font-bold text-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              handleJumpToClientAccount(budget.clientId, budget.clientName)
                            }
                            className="hover:text-indigo-600 hover:underline text-left"
                            title="Ver cuenta de este cliente"
                          >
                            {budget.clientName}
                          </button>
                        </td>
                        <td className="p-3 text-slate-600">
                          {budget.items.length} línea(s)
                        </td>
                        <td className="p-3 text-right font-mono font-black text-slate-900">
                          ${budget.total.toLocaleString("es-AR")}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleLoadBudgetToPos(budget)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-800 text-slate-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                              title="Abrir en Venta Mostrador para editar con precios actualizados"
                            >
                              <Edit3 size={12} /> Editar
                            </button>
                            <button
                              onClick={() =>
                                handleConvertBudgetDirectlyToSale(budget)
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                              title="Confirmar como venta y descontar stock"
                            >
                              <Check size={12} /> Confirmar Venta
                            </button>
                            <button
                              onClick={() =>
                                generateCounterSalePDF(budget, config)
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                            >
                              <Download size={12} /> PDF
                            </button>
                            <button
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `¿Eliminar el presupuesto ${budget.saleNumber}?`,
                                  )
                                ) {
                                  onDeleteCounterDocument(budget.id);
                                }
                              }}
                              className="p-1.5 text-slate-300 hover:text-red-600 rounded-lg transition-colors"
                              title="Eliminar presupuesto"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : historySubTab === "credit_notes" ? (
            creditNotes.length === 0 ? (
              <div className="py-12 text-center text-xs font-black uppercase tracking-widest text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
                No hay notas de crédito emitidas todavía
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[9px] font-black uppercase text-slate-500">
                    <tr>
                      <th className="p-3">Nota de Crédito</th>
                      <th className="p-3">Fecha</th>
                      <th className="p-3">Cliente</th>
                      <th className="p-3">Ref. Venta</th>
                      <th className="p-3">Stock</th>
                      <th className="p-3 text-right">Acreditado</th>
                      <th className="p-3 text-right">PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {creditNotes.map((nc) => (
                      <tr key={nc.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono font-black text-amber-700">
                          <div>{nc.saleNumber}</div>
                          <span
                            className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${
                              nc.creditKind === "cambio"
                                ? "bg-indigo-100 text-indigo-700"
                                : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {nc.creditKind === "cambio" ? "Cambio" : "Devolución"}
                          </span>
                        </td>
                        <td className="p-3 text-slate-500 font-medium">
                          {new Date(nc.createdAt).toLocaleString("es-AR")}
                        </td>
                        <td className="p-3 font-bold text-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              handleJumpToClientAccount(nc.clientId, nc.clientName)
                            }
                            className="hover:text-indigo-600 hover:underline text-left"
                            title="Ver cuenta de este cliente"
                          >
                            {nc.clientName}
                          </button>
                          {nc.notes && (
                            <div className="text-[10px] font-normal text-slate-400 truncate max-w-[220px]">
                              {nc.notes}
                            </div>
                          )}
                        </td>
                        <td className="p-3 font-mono text-slate-600">
                          {nc.relatedSaleNumber || "Directa"}
                        </td>
                        <td className="p-3">
                          <span
                            className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                              nc.restockReturnedItems !== false
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {nc.restockReturnedItems !== false
                              ? "Reingresado"
                              : "Sin reingreso"}
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono font-black text-amber-700">
                          -${nc.total.toLocaleString("es-AR")}
                        </td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => generateCounterSalePDF(nc, config)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white text-[10px] font-black uppercase inline-flex items-center gap-1 transition-colors"
                          >
                            <Download size={12} /> PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : movements.length === 0 ? (
            <div className="py-12 text-center text-xs font-black uppercase tracking-widest text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
              Sin movimientos registrados todavía
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[9px] font-black uppercase text-slate-500">
                  <tr>
                    <th className="p-3">Fecha</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3">Línea · Código · Color</th>
                    <th className="p-3 text-right">Variación</th>
                    <th className="p-3 text-right">Saldo</th>
                    <th className="p-3">Detalle / Obra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.slice(0, 200).map((m) => {
                    const isPositive = m.delta >= 0;
                    return (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="p-3 text-slate-500 font-medium whitespace-nowrap">
                          {new Date(m.createdAt).toLocaleString("es-AR")}
                        </td>
                        <td className="p-3">
                          <span
                            className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                              m.movementType === "entrada"
                                ? "bg-emerald-100 text-emerald-700"
                                : m.movementType === "devolucion"
                                  ? "bg-teal-100 text-teal-800"
                                  : m.movementType === "venta"
                                    ? "bg-sky-100 text-sky-700"
                                    : m.movementType === "salida_obra"
                                      ? "bg-purple-100 text-purple-700"
                                      : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {isPositive ? (
                              <ArrowUpRight size={10} />
                            ) : (
                              <ArrowDownRight size={10} />
                            )}
                            {m.movementType === "entrada"
                              ? "Ingreso"
                              : m.movementType === "devolucion"
                                ? "Devolución (NC)"
                                : m.movementType === "venta"
                                  ? "Venta Mostrador"
                                  : m.movementType === "salida_obra"
                                    ? "Descuento Obra"
                                    : "Ajuste"}
                          </span>
                        </td>
                        <td className="p-3">
                          <div className="font-mono font-black text-slate-800">
                            {m.code}
                            {m.line ? ` · ${m.line}` : ""}
                            {m.colorName ? ` · ${m.colorName}` : ""}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                            {m.detail}
                          </div>
                        </td>
                        <td
                          className={`p-3 text-right font-mono font-black ${
                            isPositive ? "text-emerald-600" : "text-red-600"
                          }`}
                        >
                          {isPositive ? "+" : ""}
                          {m.delta.toFixed(2)} {m.unit}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-slate-700">
                          {m.newQty.toFixed(2)} {m.unit}
                        </td>
                        <td className="p-3 text-slate-600">{m.note}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== MODAL INGRESO / AJUSTE ==================== */}
      {stockModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveStockEntry}
            className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black uppercase tracking-widest text-slate-900">
                Ingreso / Ajuste de Stock
              </h3>
              <button
                type="button"
                onClick={() => setStockModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "aluminum", label: "Aluminio" },
                  { id: "glass", label: "Vidrio" },
                  { id: "accessory", label: "Accesorio" },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setModalCategory(c.id);
                    setModalSearch("");
                    setModalInputUnitMode("stock_unit");
                    if (c.id === "aluminum") {
                      const first = aluminum[0];
                      setModalItemId(first?.id || "");
                      setModalLine(
                        (first && profileLinesMap.get(first.id)?.[0]) ||
                          knownLines[0] ||
                          "GENERAL",
                      );
                    } else if (c.id === "glass") {
                      setModalItemId(glasses[0]?.id || "");
                    } else {
                      setModalItemId(accessories[0]?.id || "");
                    }
                  }}
                  className={`py-2 rounded-xl text-[10px] font-black uppercase border ${
                    modalCategory === c.id
                      ? "bg-sky-600 text-white border-sky-700"
                      : "bg-slate-50 text-slate-600 border-slate-200"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div>
              <label className="text-[9px] font-black uppercase text-slate-400">
                Buscar en catálogo
              </label>
              <input
                type="text"
                placeholder="Filtrar por código o descripción..."
                value={modalSearch}
                onChange={(e) => setModalSearch(e.target.value)}
                className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="text-[9px] font-black uppercase text-slate-400">
                Material ({modalFilteredCatalog.length} opciones)
              </label>
              <select
                value={resolvedModalItemId}
                onChange={(e) => handleSelectModalItem(e.target.value)}
                className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-bold outline-none focus:border-sky-500"
                required
              >
                {modalCatalogOptions}
              </select>
            </div>

            {modalCategory === "aluminum" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    Línea (Discriminación)
                  </label>
                  <select
                    value={modalLine}
                    onChange={(e) => setModalLine(e.target.value)}
                    className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold"
                  >
                    <option value="GENERAL">GENERAL</option>
                    {knownLines.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Otra Línea...</option>
                  </select>
                  {modalLine === "__CUSTOM__" && (
                    <input
                      type="text"
                      placeholder="Nombre de línea (ej: Modena)"
                      value={modalCustomLine}
                      onChange={(e) => setModalCustomLine(e.target.value)}
                      className="mt-1.5 w-full bg-white border border-sky-300 rounded-xl px-2.5 py-1.5 text-xs font-bold"
                      required
                    />
                  )}
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    Color / Acabado
                  </label>
                  <select
                    value={modalColorId}
                    onChange={(e) => setModalColorId(e.target.value)}
                    className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold"
                  >
                    <option value="default">Natural / Sin Tratamiento</option>
                    {treatments.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Operación
                </label>
                <select
                  value={modalMode}
                  onChange={(e) =>
                    setModalMode(e.target.value as "entrada" | "ajuste_exacto")
                  }
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold"
                >
                  <option value="entrada">Sumar al stock (+)</option>
                  <option value="ajuste_exacto">Fijar stock exacto (=)</option>
                </select>
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Cargar en
                </label>
                <select
                  value={modalInputUnitMode}
                  onChange={(e) =>
                    setModalInputUnitMode(
                      e.target.value as "stock_unit" | "alt_unit",
                    )
                  }
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold"
                >
                  {modalCategory === "aluminum" && (
                    <>
                      <option value="stock_unit">Barras</option>
                      <option value="alt_unit">Metros (m)</option>
                    </>
                  )}
                  {modalCategory === "glass" && (
                    <>
                      <option value="stock_unit">m²</option>
                      <option value="alt_unit">Planchas</option>
                    </>
                  )}
                  {modalCategory === "accessory" && (
                    <>
                      <option value="stock_unit">Unidades (un)</option>
                      <option value="alt_unit">Metros (ml)</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Cantidad
                </label>
                <input
                  type="number"
                  step="any"
                  value={modalQty}
                  onChange={(e) => setModalQty(e.target.value)}
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono font-black"
                  required
                />
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Stock Mínimo Alerta
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={modalMinStock}
                  onChange={(e) => setModalMinStock(e.target.value)}
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono font-black"
                />
              </div>
            </div>

            <div>
              <label className="text-[9px] font-black uppercase text-slate-400">
                Observación / Remito Proveedor
              </label>
              <input
                type="text"
                value={modalNote}
                onChange={(e) => setModalNote(e.target.value)}
                className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs flex items-center justify-between">
              <span className="font-bold text-slate-500">Stock actual exacto:</span>
              <span className="font-mono font-black text-slate-900">
                {modalExistingStock
                  ? `${modalExistingStock.quantity.toFixed(2)} ${modalExistingStock.unit}`
                  : "Nuevo registro (0)"}
              </span>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStockModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-black uppercase"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmittingStock}
                className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black uppercase shadow-md"
              >
                {isSubmittingStock ? "Guardando..." : "Confirmar"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL NOTA DE CRÉDITO / CAMBIO ==================== */}
      {ncModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmCreditNoteSubmit}
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                {ncCreditKind === "cambio" ? (
                  <ArrowLeftRight size={18} className="text-indigo-600" />
                ) : (
                  <RotateCcw size={18} className="text-amber-600" />
                )}
                <h3 className="text-sm font-black uppercase tracking-widest text-slate-900">
                  {ncCreditKind === "cambio"
                    ? "Cambio de Material (Nota de Crédito)"
                    : "Nota de Crédito por Devolución de Material"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNcModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setNcCreditKind("devolucion");
                  if (ncNotes === "Cambio de material") {
                    setNcNotes("Devolución de material sin uso");
                  }
                }}
                className={`py-2 rounded-xl text-[10px] font-black uppercase border flex items-center justify-center gap-1.5 ${
                  ncCreditKind === "devolucion"
                    ? "bg-amber-600 text-white border-amber-700"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                <RotateCcw size={13} /> Devolución (Nota de Crédito)
              </button>
              <button
                type="button"
                onClick={() => {
                  setNcCreditKind("cambio");
                  if (ncNotes === "Devolución de material sin uso") {
                    setNcNotes("Cambio de material");
                  }
                }}
                className={`py-2 rounded-xl text-[10px] font-black uppercase border flex items-center justify-center gap-1.5 ${
                  ncCreditKind === "cambio"
                    ? "bg-indigo-600 text-white border-indigo-700"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                <ArrowLeftRight size={13} /> Cambio de Material
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNcSourceType("from_sale")}
                className={`py-2 rounded-xl text-[10px] font-black uppercase border ${
                  ncSourceType === "from_sale"
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                Sobre Venta Registrada ({confirmedSales.length})
              </button>
              <button
                type="button"
                onClick={() => setNcSourceType("direct")}
                className={`py-2 rounded-xl text-[10px] font-black uppercase border ${
                  ncSourceType === "direct"
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                Devolución Directa de Catálogo
              </button>
            </div>

            {ncSourceType === "from_sale" ? (
              <div className="space-y-3">
                {confirmedSales.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                    No hay ventas mostrador registradas. Usa "Devolución Directa de Catálogo".
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="text-[9px] font-black uppercase text-slate-400">
                        Venta Mostrador Original
                      </label>
                      <select
                        value={ncSourceSaleId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setNcSourceSaleId(id);
                          const found = confirmedSales.find((s) => s.id === id);
                          if (found) {
                            const init: Record<string, string> = {};
                            found.items.forEach((it) => {
                              init[it.id] = "0";
                            });
                            setNcReturnQtys(init);
                            setNcClientId(found.clientId || "");
                            setNcClientName(found.clientName || "Consumidor Final");
                            setNcClientPhone(found.clientPhone || "");
                          }
                        }}
                        className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-bold"
                      >
                        {confirmedSales.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.saleNumber} — {s.clientName} ($
                            {s.total.toLocaleString("es-AR")})
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedNcSourceSale && (
                      <div className="border border-slate-200 rounded-2xl overflow-hidden">
                        <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between">
                          <span className="text-[9px] font-black uppercase text-slate-500">
                            Selecciona cantidades a devolver
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const all: Record<string, string> = {};
                              selectedNcSourceSale.items.forEach((it) => {
                                all[it.id] = String(it.quantity);
                              });
                              setNcReturnQtys(all);
                            }}
                            className="text-[10px] font-black uppercase text-amber-700 hover:underline"
                          >
                            Devolver toda la venta
                          </button>
                        </div>
                        <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                          {selectedNcSourceSale.items.map((it) => (
                            <div
                              key={it.id}
                              className="p-3 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-mono font-black text-slate-900">
                                  {it.code}{" "}
                                  <span className="font-sans font-semibold text-slate-600">
                                    — {it.detail}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Vendido: {it.quantity} {it.saleMode} ($
                                  {it.unitPrice.toLocaleString("es-AR")} c/u)
                                  {it.category === "aluminum" &&
                                    ` · ${it.line || ""} ${it.colorName || ""}`}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[9px] font-black uppercase text-slate-400">
                                  Devuelve:
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  max={it.quantity}
                                  value={ncReturnQtys[it.id] ?? "0"}
                                  onChange={(e) =>
                                    setNcReturnQtys((prev) => ({
                                      ...prev,
                                      [it.id]: e.target.value,
                                    }))
                                  }
                                  className="w-20 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-right font-mono font-black"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "aluminum", label: "Aluminio" },
                      { id: "glass", label: "Vidrio" },
                      { id: "accessory", label: "Accesorio" },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setNcDirectCat(c.id);
                        setNcDirectSearch("");
                        if (c.id === "aluminum") {
                          const first = aluminum[0];
                          setNcDirectItemId(first?.id || "");
                          setNcDirectLine(
                            (first && profileLinesMap.get(first.id)?.[0]) ||
                              knownLines[0] ||
                              "GENERAL",
                          );
                        } else if (c.id === "glass") {
                          setNcDirectItemId(glasses[0]?.id || "");
                        } else {
                          setNcDirectItemId(accessories[0]?.id || "");
                        }
                      }}
                      className={`py-1.5 rounded-xl text-[10px] font-black uppercase border ${
                        ncDirectCat === c.id
                          ? "bg-slate-800 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Buscar código o descripción..."
                    value={ncDirectSearch}
                    onChange={(e) => setNcDirectSearch(e.target.value)}
                    className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                  <select
                    value={resolvedNcDirectItemId}
                    onChange={(e) => {
                      setNcDirectItemId(e.target.value);
                      if (ncDirectCat === "aluminum") {
                        const l = profileLinesMap.get(e.target.value)?.[0];
                        if (l) setNcDirectLine(l);
                      }
                    }}
                    className="bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold"
                  >
                    {ncDirectCatalogOptions}
                  </select>
                </div>
                {ncDirectCat === "aluminum" && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={ncDirectLine}
                        onChange={(e) => {
                          setNcDirectLine(e.target.value);
                          if (e.target.value !== "__CUSTOM__") {
                            setNcDirectCustomLine("");
                          }
                        }}
                        className="bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold"
                      >
                        <option value="GENERAL">GENERAL</option>
                        {knownLines.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                        {ncDirectLine !== "GENERAL" &&
                          ncDirectLine !== "__CUSTOM__" &&
                          !knownLines.includes(ncDirectLine) && (
                            <option value={ncDirectLine}>{ncDirectLine}</option>
                          )}
                        <option value="__CUSTOM__">+ Otra Línea...</option>
                      </select>
                      <select
                        value={ncDirectColorId}
                        onChange={(e) => setNcDirectColorId(e.target.value)}
                        className="bg-white border border-slate-200 rounded-xl px-2 py-1.5 text-xs font-bold"
                      >
                        <option value="default">Natural</option>
                        {treatments.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={ncDirectAluMode}
                        onChange={(e) =>
                          setNcDirectAluMode(e.target.value as AluminumSaleMode)
                        }
                        className="bg-white border border-slate-200 rounded-xl px-2 py-1.5 text-xs font-bold"
                      >
                        <option value="barra">Barras</option>
                        <option value="metro">Metros</option>
                        <option value="kg">Kg</option>
                      </select>
                    </div>
                    {ncDirectLine === "__CUSTOM__" && (
                      <input
                        type="text"
                        placeholder="Escribir nombre de línea..."
                        value={ncDirectCustomLine}
                        onChange={(e) => setNcDirectCustomLine(e.target.value)}
                        className="w-full bg-white border border-sky-300 rounded-xl px-2.5 py-1.5 text-xs font-bold"
                      />
                    )}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    value={ncDirectQty}
                    onChange={(e) => setNcDirectQty(e.target.value)}
                    className="w-28 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-black"
                  />
                  <button
                    type="button"
                    onClick={handleAddDirectReturnItem}
                    className="px-4 py-2 rounded-xl bg-amber-600 text-white text-[10px] font-black uppercase flex items-center gap-1"
                  >
                    <Plus size={14} /> Agregar a devolución
                  </button>
                </div>
                {ncDirectItems.length > 0 && (
                  <div className="space-y-1">
                    {ncDirectItems.map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between bg-white px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                      >
                        <span className="font-bold">
                          {it.code} · {it.quantity} {it.saleMode} (+
                          {it.stockDeductionQty.toFixed(2)} {it.stockUnit})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black">
                            ${it.subtotal.toLocaleString("es-AR")}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setNcDirectItems((prev) =>
                                prev.filter((x) => x.id !== it.id),
                              )
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Cuenta de Cliente
                </label>
                <select
                  value={ncClientId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setNcClientId(cid);
                    const found = stockClients.find((c) => c.id === cid);
                    if (found) {
                      setNcClientName(found.name);
                      setNcClientPhone(found.phone || "");
                    }
                  }}
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold"
                >
                  <option value="">Sin cuenta / Libre</option>
                  {stockClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Nombre Cliente
                </label>
                <input
                  type="text"
                  value={ncClientName}
                  onChange={(e) => setNcClientName(e.target.value)}
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
                  required
                />
              </div>
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Motivo / Observación
                </label>
                <input
                  type="text"
                  value={ncNotes}
                  onChange={(e) => setNcNotes(e.target.value)}
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ncRestock}
                    onChange={(e) => setNcRestock(e.target.checked)}
                  />
                  Reingresar materiales devueltos al Stock
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ncAutoPdf}
                    onChange={(e) => setNcAutoPdf(e.target.checked)}
                  />
                  Descargar comprobante en PDF
                </label>
                {ncCreditKind === "cambio" && (
                  <label className="flex items-center gap-2 text-xs font-bold text-indigo-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ncProceedToPosAfter}
                      onChange={(e) => setNcProceedToPosAfter(e.target.checked)}
                    />
                    Luego abrir Venta Mostrador para entregar material nuevo
                  </label>
                )}
              </div>
              <div className="text-right">
                <div className="text-[9px] font-black uppercase tracking-widest text-amber-800">
                  Total Acreditado ({ncComputedPreview.items.length} ítem/s)
                </div>
                <div className="text-2xl font-black font-mono text-amber-900">
                  ${ncComputedPreview.total.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setNcModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-black uppercase"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  ncComputedPreview.items.length === 0 || isSubmittingNc
                }
                className={`flex-1 py-2.5 rounded-xl disabled:opacity-40 text-white text-xs font-black uppercase shadow-md ${
                  ncCreditKind === "cambio"
                    ? "bg-indigo-600 hover:bg-indigo-700"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {isSubmittingNc
                  ? "Emitiendo..."
                  : ncCreditKind === "cambio"
                    ? "Registrar Cambio y Nota de Crédito"
                    : ncRestock
                      ? "Emitir NC y Reingresar Stock"
                      : "Emitir Nota de Crédito"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL CUENTA DE CLIENTE ==================== */}
      {clientModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveClientSubmit}
            className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Users size={18} className="text-indigo-600" />
                <h3 className="text-sm font-black uppercase tracking-widest text-slate-900">
                  {editingClientRecord
                    ? "Editar Cuenta de Cliente"
                    : "Nueva Cuenta de Cliente"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setClientModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Nombre / Razón Social *
                </label>
                <input
                  type="text"
                  value={clientFormName}
                  onChange={(e) => setClientFormName(e.target.value)}
                  placeholder="Ej: Constructora Norte SRL / Juan Pérez"
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    Teléfono / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={clientFormPhone}
                    onChange={(e) => setClientFormPhone(e.target.value)}
                    placeholder="+54 9 11..."
                    className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    CUIT / DNI
                  </label>
                  <input
                    type="text"
                    value={clientFormCuit}
                    onChange={(e) => setClientFormCuit(e.target.value)}
                    placeholder="20-00000000-0"
                    className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    Dirección / Obra
                  </label>
                  <input
                    type="text"
                    value={clientFormAddress}
                    onChange={(e) => setClientFormAddress(e.target.value)}
                    placeholder="Calle, Localidad..."
                    className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[9px] font-black uppercase text-slate-400">
                    Email
                  </label>
                  <input
                    type="email"
                    value={clientFormEmail}
                    onChange={(e) => setClientFormEmail(e.target.value)}
                    placeholder="cliente@correo.com"
                    className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Notas de Cuenta
                </label>
                <input
                  type="text"
                  value={clientFormNotes}
                  onChange={(e) => setClientFormNotes(e.target.value)}
                  placeholder="Condición habitual, personas autorizadas a retirar..."
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold"
                />
              </div>

              <div
                className={`p-3 rounded-2xl border space-y-2 ${
                  clientFormUseIndivDiscount
                    ? "bg-indigo-50/70 border-indigo-300"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={clientFormUseIndivDiscount}
                      onClick={() =>
                        setClientFormUseIndivDiscount((prev) => !prev)
                      }
                      className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                        clientFormUseIndivDiscount
                          ? "bg-indigo-600"
                          : "bg-slate-300"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition duration-200 ${
                          clientFormUseIndivDiscount
                            ? "translate-x-5"
                            : "translate-x-0"
                        }`}
                      />
                    </button>
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-800">
                      Selector de Descuento Individual
                    </span>
                  </div>
                  <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-xl px-2 py-1">
                    <Percent size={11} className="text-indigo-600" />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      disabled={!clientFormUseIndivDiscount}
                      value={clientFormIndivDiscountPct}
                      onChange={(e) =>
                        setClientFormIndivDiscountPct(e.target.value)
                      }
                      className="w-12 text-right font-mono text-xs font-black text-slate-900 outline-none bg-transparent disabled:text-slate-400"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-slate-500">
                  {clientFormUseIndivDiscount
                    ? `Desconecta el descuento general (${stockGeneralDiscount}%) y aplica ${Number(clientFormIndivDiscountPct || 0)}% a este cliente.`
                    : `Desactivado: aplica el descuento general (${stockGeneralDiscount}%).`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              {editingClientRecord ? (
                <button
                  type="button"
                  onClick={async () => {
                    if (
                      window.confirm(
                        `¿Eliminar la ficha de "${editingClientRecord.name}"? (Sus comprobantes históricos se conservarán)`,
                      )
                    ) {
                      await onDeleteStockClient(editingClientRecord.id);
                      setClientModalOpen(false);
                    }
                  }}
                  className="px-3 py-2.5 rounded-xl bg-red-50 hover:bg-red-600 text-red-600 hover:text-white text-[10px] font-black uppercase transition-colors"
                >
                  Eliminar Ficha
                </button>
              ) : (
                <div />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setClientModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-black uppercase"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingClient || !clientFormName.trim()}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-black uppercase shadow-md"
                >
                  {isSavingClient ? "Guardando..." : "Guardar Cuenta"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL REGISTRAR ENTREGA ==================== */}
      {deliveryModalSale && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDeliverySubmit}
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Truck size={18} className="text-emerald-600" />
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-slate-900">
                    Registrar Entrega · {deliveryModalSale.saleNumber}
                  </h3>
                  <div className="text-[11px] font-bold text-slate-500">
                    Cliente: {deliveryModalSale.clientName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeliveryModalSaleId(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400"
              >
                <X size={18} />
              </button>
            </div>

            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between">
                <span className="text-[9px] font-black uppercase text-slate-500">
                  Cantidades pendientes de entrega
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const all: Record<string, string> = {};
                    deliveryModalSale.items.forEach((it) => {
                      all[it.id] = String(getSaleItemPendingQty(it, deliveryModalSale));
                    });
                    setDeliveryInputQtys(all);
                  }}
                  className="text-[10px] font-black uppercase text-emerald-700 hover:underline"
                >
                  Completar todo lo pendiente
                </button>
              </div>
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {deliveryModalSale.items.map((it) => {
                  const delivered = getSaleItemDeliveredQty(it, deliveryModalSale);
                  const pending = getSaleItemPendingQty(it, deliveryModalSale);
                  return (
                    <div
                      key={it.id}
                      className="p-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-black text-slate-900">
                          {it.code}{" "}
                          <span className="font-sans font-semibold text-slate-600">
                            — {it.detail}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Vendido: {it.quantity} {it.saleMode} · Ya entregado:{" "}
                          <strong className="text-emerald-700">{delivered}</strong> ·
                          Pendiente:{" "}
                          <strong className="text-amber-700">{pending}</strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[9px] font-black uppercase text-slate-400">
                          Entrega ahora:
                        </span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max={pending}
                          disabled={pending <= 0}
                          value={deliveryInputQtys[it.id] ?? "0"}
                          onChange={(e) =>
                            setDeliveryInputQtys((prev) => ({
                              ...prev,
                              [it.id]: e.target.value,
                            }))
                          }
                          className="w-20 bg-emerald-50 border border-emerald-300 rounded-xl px-2.5 py-1.5 text-right font-mono font-black text-emerald-900 disabled:opacity-40"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-[9px] font-black uppercase text-slate-400">
                Observación / Quién retira / N° Remito
              </label>
              <input
                type="text"
                value={deliveryNote}
                onChange={(e) => setDeliveryNote(e.target.value)}
                placeholder="Ej: Retiró flete / Remito 0045"
                className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>

            {deliveryModalSale.deliveries &&
              deliveryModalSale.deliveries.length > 0 && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="text-[9px] font-black uppercase text-slate-400">
                    Entregas anteriores de esta venta:
                  </div>
                  <div className="space-y-1 max-h-28 overflow-y-auto text-[11px]">
                    {deliveryModalSale.deliveries.map((d) => (
                      <div key={d.id} className="text-slate-600">
                        <span className="font-mono text-[10px] text-slate-400 mr-2">
                          {new Date(d.date).toLocaleString("es-AR")}
                        </span>
                        <span className="font-bold text-slate-800">
                          {d.items
                            .map((x) => `${x.code} (${x.quantity} ${x.unit})`)
                            .join(", ")}
                        </span>
                        {d.note && (
                          <span className="text-slate-400 ml-1">— {d.note}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeliveryModalSaleId(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-black uppercase"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingDelivery}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-black uppercase shadow-md"
              >
                {isSavingDelivery ? "Guardando..." : "Confirmar Entrega"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL REGISTRAR PAGO / COBRAR CUENTA ==================== */}
      {paymentModalOpen && paymentModalPendingSales.length > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmPaymentSubmit}
            className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Banknote size={18} className="text-indigo-600" />
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-slate-900">
                    Registrar Pago de Cuenta
                  </h3>
                  <div className="text-[11px] font-bold text-slate-500">
                    Cliente:{" "}
                    {paymentModalAccount?.name ||
                      paymentModalPendingSales[0]?.clientName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400"
              >
                <X size={18} />
              </button>
            </div>

            {paymentModalAccount && paymentModalPendingSales.length > 1 && (
              <div>
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Aplicar Pago a:
                </label>
                <select
                  value={paymentModalTargetSaleId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPaymentModalTargetSaleId(val);
                    if (val === "__DISTRIBUTE__") {
                      const sumPend = paymentModalPendingSales.reduce(
                        (s, it) => s + getSalePendingBalance(it),
                        0,
                      );
                      setPaymentModalAmount(
                        String(
                          Math.min(
                            Math.round(sumPend * 100) / 100,
                            paymentModalAccount.pendingDebt || sumPend,
                          ),
                        ),
                      );
                    } else {
                      const chosen = paymentModalPendingSales.find(
                        (it) => it.id === val,
                      );
                      if (chosen) {
                        setPaymentModalAmount(
                          String(getSalePendingBalance(chosen)),
                        );
                      }
                    }
                  }}
                  className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                >
                  <option value="__DISTRIBUTE__">
                    Todas las ventas pendientes (Saldo: $
                    {paymentModalAccount.pendingDebt.toLocaleString("es-AR")})
                  </option>
                  {paymentModalPendingSales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.saleNumber} ({new Date(s.createdAt).toLocaleDateString("es-AR")})
                      {" · "}Debe ${getSalePendingBalance(s).toLocaleString("es-AR")}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[9px] font-black uppercase text-slate-400">
                Medio de Pago
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentModalMethod("efectivo")}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-black uppercase inline-flex items-center justify-center gap-2 transition-all ${
                    paymentModalMethod === "efectivo"
                      ? "bg-emerald-600 text-white border-emerald-700 shadow-xs"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Banknote size={15} /> Efectivo
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentModalMethod("transferencia")}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-black uppercase inline-flex items-center justify-center gap-2 transition-all ${
                    paymentModalMethod === "transferencia"
                      ? "bg-sky-600 text-white border-sky-700 shadow-xs"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <CreditCard size={15} /> Transferencia
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-[9px] font-black uppercase text-slate-400">
                  Monto a Abonar ($)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setPaymentModalAmount(String(paymentModalMaxAmount))
                  }
                  className="text-[10px] font-black uppercase text-indigo-600 hover:underline"
                >
                  Saldo Total: ${paymentModalMaxAmount.toLocaleString("es-AR")}
                </button>
              </div>
              <input
                type="number"
                step="any"
                min="0.01"
                max={paymentModalMaxAmount}
                required
                value={paymentModalAmount}
                onChange={(e) => setPaymentModalAmount(e.target.value)}
                className="mt-1 w-full bg-indigo-50 border border-indigo-300 rounded-xl px-3 py-2.5 text-base font-mono font-black text-indigo-900"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Puedes ingresar un pago parcial o cancelar el saldo completo.
              </p>
            </div>

            <div>
              <label className="text-[9px] font-black uppercase text-slate-400">
                Observación / Comprobante Transferencia
              </label>
              <input
                type="text"
                value={paymentModalNote}
                onChange={(e) => setPaymentModalNote(e.target.value)}
                placeholder="Ej: Transferencia Mercado Pago / Recibo caja"
                className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-black uppercase"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  isSavingPayment || (Number(paymentModalAmount) || 0) <= 0
                }
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-black uppercase shadow-md"
              >
                {isSavingPayment ? "Guardando..." : "Confirmar Pago"}
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
};

export default StockSalesModule;
