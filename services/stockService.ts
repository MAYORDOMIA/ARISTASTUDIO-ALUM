import {
  Accessory,
  AluminumProfile,
  AluminumSaleMode,
  BlindPanel,
  CounterDocumentType,
  CounterSale,
  CounterSaleItem,
  DeliveryStatus,
  DVHInput,
  Glass,
  GlassSaleMode,
  GlobalConfig,
  ProductRecipe,
  Quote,
  QuoteMaterialRequirement,
  StockCategory,
  StockClient,
  StockDeliveryRecord,
  StockItem,
  StockMovement,
  StockPaymentMethod,
  StockPaymentRecord,
  StockPaymentStatus,
  Treatment,
} from "../types";
import {
  calculateModuleDimensions,
  evaluateAssembledMosquiteroProfileCut,
  evaluateFormula,
  getBaseRecipeMosquiteroSpec,
  isMosquiteroRecipe,
  isMosquiteroTransomRole,
  resolvePocketSlidingSpecs,
  createPocketJambQtyResolver,
  evaluatePocketProfileCut,
  resolvePocketProfileDefinition,
} from "./calculator";
import {
  calculateSalesGrams,
  extractsDVHThickness,
  filterDVHProfiles,
  getDVHExtras,
} from "./dvhHelper";
import { getModuleGlassPanes } from "./pdfGenerator";
import { resolveSelectedTapajuntasProfile } from "./tapajuntasHelper";
import { isSupabaseConfigured, supabase } from "../src/services/supabaseClient";

const LOCAL_STOCK_KEY_PREFIX = "arista_stock_v1_";

export const normalizeStockLine = (line?: string): string => {
  const clean = (line || "").trim();
  return clean.length > 0 ? clean : "GENERAL";
};

export const normalizeBarLengthMeters = (barLength?: number): number => {
  const raw = Number(barLength || 6);
  if (!raw || raw <= 0) return 6;
  return raw > 100 ? raw / 1000 : raw;
};

export const buildStockMatchKey = (
  category: StockCategory,
  codeOrId: string,
  line?: string,
  colorId?: string,
): string => {
  const cleanCode = (codeOrId || "").trim().toUpperCase();
  if (category === "aluminum") {
    const cleanLine = normalizeStockLine(line).toUpperCase();
    const cleanColor = (colorId || "default").trim() || "default";
    return `alu::${cleanLine}::${cleanCode}::${cleanColor}`;
  }
  if (category === "glass") {
    return `gls::${cleanCode}`;
  }
  return `acc::${cleanCode}`;
};

export const findMatchingStockItem = (
  stockItems: StockItem[],
  params: {
    category: StockCategory;
    itemId?: string;
    code?: string;
    line?: string;
    colorId?: string;
  },
): StockItem | undefined => {
  const targetKey = buildStockMatchKey(
    params.category,
    params.code || params.itemId || "",
    params.line,
    params.colorId,
  );
  const byCodeKey = stockItems.find(
    (s) =>
      buildStockMatchKey(s.category, s.code || s.itemId, s.line, s.colorId) ===
      targetKey,
  );
  if (byCodeKey) return byCodeKey;

  if (params.itemId) {
    return stockItems.find((s) => {
      if (s.category !== params.category) return false;
      const sameItem =
        s.itemId === params.itemId ||
        (params.code &&
          s.code.trim().toUpperCase() === params.code.trim().toUpperCase());
      if (!sameItem) return false;
      if (params.category === "aluminum") {
        return (
          normalizeStockLine(s.line).toUpperCase() ===
            normalizeStockLine(params.line).toUpperCase() &&
          (s.colorId || "default") === (params.colorId || "default")
        );
      }
      return true;
    });
  }
  return undefined;
};

export const inferProfileLinesMap = (
  recipes: ProductRecipe[],
): Map<string, string[]> => {
  const map = new Map<string, Set<string>>();
  const addLine = (profileId?: string, line?: string) => {
    if (!profileId || !line || !line.trim()) return;
    const cleanLine = line.trim();
    if (!map.has(profileId)) map.set(profileId, new Set());
    map.get(profileId)!.add(cleanLine);
  };

  (recipes || []).forEach((recipe) => {
    const line = (recipe.line || "").trim();
    if (!line) return;
    (recipe.profiles || []).forEach((rp) => {
      addLine(rp.profileId, line);
      (rp.glazingBeadOptions || []).forEach((gbId) => addLine(gbId, line));
    });
    addLine(recipe.defaultTapajuntasProfileId, line);
    addLine(recipe.defaultTransomProfileId, line);
    addLine(recipe.defaultCouplingProfileId, line);
    addLine(recipe.mosquiteroProfileId, line);
  });

  const result = new Map<string, string[]>();
  map.forEach((set, id) => {
    result.set(id, Array.from(set).sort());
  });
  return result;
};

export const getKnownLines = (
  recipes: ProductRecipe[],
  stockItems: StockItem[],
): string[] => {
  const set = new Set<string>();
  (recipes || []).forEach((r) => {
    const l = (r.line || "").trim();
    if (l) set.add(l);
  });
  (stockItems || []).forEach((s) => {
    const l = (s.line || "").trim();
    if (l && l.toUpperCase() !== "GENERAL") set.add(l);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
};

export const getEffectiveStockMargin = (config: GlobalConfig): number => {
  return typeof config.stockSalesMarginPercentage === "number" &&
    !Number.isNaN(config.stockSalesMarginPercentage)
    ? config.stockSalesMarginPercentage
    : 35;
};

export const getEffectiveStockGeneralDiscount = (config: GlobalConfig): number => {
  const val = Number(config.stockGeneralDiscountPercentage ?? 0);
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, val));
};

export interface StockCatalogForPricing {
  aluminum: AluminumProfile[];
  glasses: Glass[];
  accessories: Accessory[];
  treatments: Treatment[];
  config: GlobalConfig;
}

export interface StockItemDbPricing {
  foundInDb: boolean;
  dbUnitCost: number;
  dbSalePrice: number;
  unitLabel: string;
  breakdownText: string;
}

export const getStockItemDbPricing = (
  stockItem: StockItem,
  catalog: StockCatalogForPricing,
): StockItemDbPricing => {
  const marginPct = getEffectiveStockMargin(catalog.config);
  const cleanCode = (stockItem.code || "").trim().toUpperCase();

  if (stockItem.category === "aluminum") {
    const profile =
      catalog.aluminum.find((p) => p.id === stockItem.itemId) ||
      catalog.aluminum.find(
        (p) => (p.code || "").trim().toUpperCase() === cleanCode,
      );
    const treatment = catalog.treatments.find(
      (t) => t.id === stockItem.colorId,
    );
    const barLen = normalizeBarLengthMeters(
      profile?.barLength ?? stockItem.barLength,
    );
    const weightPerMeter = Number(
      profile?.weightPerMeter ?? stockItem.weightPerMeter ?? 0,
    );
    const aluCrudoKg = Number(catalog.config.aluminumPricePerKg || 0);
    const treatmentKg = treatment ? Number(treatment.pricePerKg || 0) : 0;
    const costPerKg = aluCrudoKg + treatmentKg;
    const dbUnitCost = Math.round(costPerKg * weightPerMeter * barLen * 100) / 100;
    const dbSalePrice =
      Math.round(dbUnitCost * (1 + marginPct / 100) * 100) / 100;

    return {
      foundInDb: Boolean(profile),
      dbUnitCost,
      dbSalePrice,
      unitLabel: "barra",
      breakdownText: `$${costPerKg.toLocaleString("es-AR")}/kg · ${weightPerMeter.toFixed(3)}kg/m · ${barLen}m`,
    };
  }

  if (stockItem.category === "glass") {
    const glass =
      catalog.glasses.find((g) => g.id === stockItem.itemId) ||
      catalog.glasses.find(
        (g) => (g.code || "").trim().toUpperCase() === cleanCode,
      );
    const dbUnitCost = Math.round(Number(glass?.pricePerM2 || 0) * 100) / 100;
    const dbSalePrice =
      Math.round(dbUnitCost * (1 + marginPct / 100) * 100) / 100;
    return {
      foundInDb: Boolean(glass),
      dbUnitCost,
      dbSalePrice,
      unitLabel: "m²",
      breakdownText: glass
        ? `Precio BD: $${dbUnitCost.toLocaleString("es-AR")}/m²`
        : "Sin coincidencia en BD",
    };
  }

  const acc =
    catalog.accessories.find((a) => a.id === stockItem.itemId) ||
    catalog.accessories.find(
      (a) => (a.code || "").trim().toUpperCase() === cleanCode,
    );
  const dbUnitCost = Math.round(Number(acc?.unitPrice || 0) * 100) / 100;
  const dbSalePrice =
    Math.round(dbUnitCost * (1 + marginPct / 100) * 100) / 100;
  return {
    foundInDb: Boolean(acc),
    dbUnitCost,
    dbSalePrice,
    unitLabel: stockItem.unit || "un",
    breakdownText: acc
      ? `Costo BD: $${dbUnitCost.toLocaleString("es-AR")}/${stockItem.unit || "un"}`
      : "Sin coincidencia en BD",
  };
};

export const computeAluminumCounterSaleLine = (params: {
  profile: AluminumProfile;
  line: string;
  treatment?: Treatment;
  saleMode: AluminumSaleMode;
  quantity: number;
  config: GlobalConfig;
  stockItemId?: string;
  manualUnitPrice?: number;
}): CounterSaleItem => {
  const {
    profile,
    line,
    treatment,
    saleMode,
    quantity,
    config,
    stockItemId,
    manualUnitPrice,
  } = params;
  const qty = Math.max(0, Number(quantity) || 0);
  const barLen = normalizeBarLengthMeters(profile.barLength);
  const weightPerMeter = Number(profile.weightPerMeter || 0);
  const treatmentCostPerKg = treatment ? Number(treatment.pricePerKg || 0) : 0;
  const costPerKg = Number(config.aluminumPricePerKg || 0) + treatmentCostPerKg;
  const costPerMeter = weightPerMeter * costPerKg;
  const costPerBar = costPerMeter * barLen;
  const marginPct = getEffectiveStockMargin(config);

  let unitCost = costPerBar;
  let stockDeductionQty = qty; // en barras
  if (saleMode === "metro") {
    unitCost = costPerMeter;
    stockDeductionQty = barLen > 0 ? qty / barLen : 0;
  } else if (saleMode === "kg") {
    unitCost = costPerKg;
    const barWeight = weightPerMeter * barLen;
    stockDeductionQty = barWeight > 0 ? qty / barWeight : 0;
  }

  const suggestedUnitPrice =
    Math.round(unitCost * (1 + marginPct / 100) * 100) / 100;
  const isManualPrice =
    manualUnitPrice !== undefined && Number.isFinite(manualUnitPrice);
  const unitPrice = isManualPrice ? Number(manualUnitPrice) : suggestedUnitPrice;

  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    stockItemId,
    category: "aluminum",
    itemId: profile.id,
    code: profile.code,
    detail: profile.detail,
    line: normalizeStockLine(line),
    colorId: treatment?.id || "default",
    colorName: treatment?.name || "Natural / Sin Tratamiento",
    saleMode,
    quantity: qty,
    barLength: barLen,
    weightPerMeter,
    stockDeductionQty: Math.round(stockDeductionQty * 10000) / 10000,
    stockUnit: "barras",
    baseCostTotal: Math.round(unitCost * qty * 100) / 100,
    suggestedUnitPrice,
    unitPrice,
    subtotal: Math.round(unitPrice * qty * 100) / 100,
    isManualPrice,
  };
};

export const computeGlassCounterSaleLine = (params: {
  glass: Glass;
  saleMode: GlassSaleMode;
  quantity: number;
  cutWidthMm?: number;
  cutHeightMm?: number;
  config: GlobalConfig;
  stockItemId?: string;
  manualUnitPrice?: number;
}): CounterSaleItem => {
  const {
    glass,
    saleMode,
    quantity,
    cutWidthMm,
    cutHeightMm,
    config,
    stockItemId,
    manualUnitPrice,
  } = params;
  const qty = Math.max(0, Number(quantity) || 0);
  const marginPct = getEffectiveStockMargin(config);
  const pricePerM2 = Number(glass.pricePerM2 || 0);
  const sheetAreaM2 =
    ((Number(glass.width || 0) || 2500) * (Number(glass.height || 0) || 1800)) /
    1_000_000;

  let unitAreaM2 = 1;
  if (saleMode === "plancha") {
    unitAreaM2 = sheetAreaM2;
  } else if (saleMode === "corte") {
    const w = Math.max(1, Number(cutWidthMm || 0));
    const h = Math.max(1, Number(cutHeightMm || 0));
    unitAreaM2 = (w * h) / 1_000_000;
  }

  const unitCost = unitAreaM2 * pricePerM2;
  const stockDeductionQty = Math.round(qty * unitAreaM2 * 10000) / 10000;
  const suggestedUnitPrice =
    Math.round(unitCost * (1 + marginPct / 100) * 100) / 100;
  const isManualPrice =
    manualUnitPrice !== undefined && Number.isFinite(manualUnitPrice);
  const unitPrice = isManualPrice ? Number(manualUnitPrice) : suggestedUnitPrice;

  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    stockItemId,
    category: "glass",
    itemId: glass.id,
    code: glass.code,
    detail: glass.detail,
    saleMode,
    quantity: qty,
    cutWidthMm: saleMode === "corte" ? Number(cutWidthMm || 0) : undefined,
    cutHeightMm: saleMode === "corte" ? Number(cutHeightMm || 0) : undefined,
    stockDeductionQty,
    stockUnit: "m2",
    baseCostTotal: Math.round(unitCost * qty * 100) / 100,
    suggestedUnitPrice,
    unitPrice,
    subtotal: Math.round(unitPrice * qty * 100) / 100,
    isManualPrice,
  };
};

export const computeAccessoryCounterSaleLine = (params: {
  accessory: Accessory;
  quantity: number;
  unitLabel?: string;
  config: GlobalConfig;
  stockItemId?: string;
  manualUnitPrice?: number;
}): CounterSaleItem => {
  const { accessory, quantity, unitLabel, config, stockItemId, manualUnitPrice } =
    params;
  const qty = Math.max(0, Number(quantity) || 0);
  const marginPct = getEffectiveStockMargin(config);
  const unitCost = Number(accessory.unitPrice || 0);
  const suggestedUnitPrice =
    Math.round(unitCost * (1 + marginPct / 100) * 100) / 100;
  const isManualPrice =
    manualUnitPrice !== undefined && Number.isFinite(manualUnitPrice);
  const unitPrice = isManualPrice ? Number(manualUnitPrice) : suggestedUnitPrice;

  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    stockItemId,
    category: "accessory",
    itemId: accessory.id,
    code: accessory.code,
    detail: accessory.detail,
    saleMode: "unidad",
    quantity: qty,
    stockDeductionQty: qty,
    stockUnit: unitLabel || "un",
    baseCostTotal: Math.round(unitCost * qty * 100) / 100,
    suggestedUnitPrice,
    unitPrice,
    subtotal: Math.round(unitPrice * qty * 100) / 100,
    isManualPrice,
  };
};

export const refreshCounterSaleCartPrices = (
  cart: CounterSaleItem[],
  catalog: StockCatalogForPricing,
): CounterSaleItem[] => {
  return cart.map((item) => {
    const cleanCode = (item.code || "").trim().toUpperCase();
    let updated: CounterSaleItem | null = null;

    if (item.category === "aluminum") {
      const profile =
        catalog.aluminum.find((p) => p.id === item.itemId) ||
        catalog.aluminum.find(
          (p) => (p.code || "").trim().toUpperCase() === cleanCode,
        );
      if (profile) {
        const tr = catalog.treatments.find((t) => t.id === item.colorId);
        updated = computeAluminumCounterSaleLine({
          profile,
          line: item.line || "GENERAL",
          treatment: tr,
          saleMode: item.saleMode as AluminumSaleMode,
          quantity: item.quantity,
          config: catalog.config,
          stockItemId: item.stockItemId,
          manualUnitPrice: item.isManualPrice ? item.unitPrice : undefined,
        });
      }
    } else if (item.category === "glass") {
      const glass =
        catalog.glasses.find((g) => g.id === item.itemId) ||
        catalog.glasses.find(
          (g) => (g.code || "").trim().toUpperCase() === cleanCode,
        );
      if (glass) {
        updated = computeGlassCounterSaleLine({
          glass,
          saleMode: item.saleMode as GlassSaleMode,
          quantity: item.quantity,
          cutWidthMm: item.cutWidthMm,
          cutHeightMm: item.cutHeightMm,
          config: catalog.config,
          stockItemId: item.stockItemId,
          manualUnitPrice: item.isManualPrice ? item.unitPrice : undefined,
        });
      }
    } else if (item.category === "accessory") {
      const acc =
        catalog.accessories.find((a) => a.id === item.itemId) ||
        catalog.accessories.find(
          (a) => (a.code || "").trim().toUpperCase() === cleanCode,
        );
      if (acc) {
        updated = computeAccessoryCounterSaleLine({
          accessory: acc,
          quantity: item.quantity,
          unitLabel: item.stockUnit,
          config: catalog.config,
          stockItemId: item.stockItemId,
          manualUnitPrice: item.isManualPrice ? item.unitPrice : undefined,
        });
      }
    }

    if (!updated) return item;
    return {
      ...updated,
      id: item.id,
    };
  });
};

/**
 * Extrae todos los materiales requeridos de un presupuesto (Perfiles por Línea+Código+Color,
 * Vidrios en m2 incluyendo +1000mm en mamparas/barandas inclinadas, y Accesorios/DVH).
 */
export const extractQuoteMaterialsForStock = (
  quote: Quote,
  recipes: ProductRecipe[],
  aluminum: AluminumProfile[],
  accessories: Accessory[],
  glasses: Glass[],
  dvhInputs: DVHInput[],
  config: GlobalConfig,
  blindPanels: BlindPanel[] = [],
  treatments: Treatment[] = [],
): QuoteMaterialRequirement[] => {
  const aluMap = new Map<
    string,
    {
      itemId: string;
      code: string;
      detail: string;
      line: string;
      colorId: string;
      colorName: string;
      totalMm: number;
      barLength: number;
      weightPerMeter: number;
    }
  >();

  const glassMap = new Map<
    string,
    {
      itemId: string;
      code: string;
      detail: string;
      areaM2: number;
      width: number;
      height: number;
    }
  >();

  const accMap = new Map<
    string,
    {
      itemId: string;
      code: string;
      detail: string;
      qty: number;
      unit: string;
    }
  >();

  const addAlu = (
    p: {
      id: string;
      code: string;
      detail: string;
      barLength?: number;
      weightPerMeter?: number;
    },
    line: string,
    colorId: string,
    colorName: string,
    mm: number,
  ) => {
    if (mm <= 0) return;
    const normLine = normalizeStockLine(line);
    const key = buildStockMatchKey("aluminum", p.code || p.id, normLine, colorId);
    const cur = aluMap.get(key) || {
      itemId: p.id,
      code: p.code,
      detail: p.detail,
      line: normLine,
      colorId: colorId || "default",
      colorName,
      totalMm: 0,
      barLength: normalizeBarLengthMeters(p.barLength),
      weightPerMeter: Number(p.weightPerMeter || 0),
    };
    cur.totalMm += mm;
    aluMap.set(key, cur);
  };

  const addGlass = (g: Glass | undefined, areaM2: number) => {
    if (!g || areaM2 <= 0) return;
    const key = buildStockMatchKey("glass", g.code || g.id);
    const cur = glassMap.get(key) || {
      itemId: g.id,
      code: g.code,
      detail: g.detail,
      areaM2: 0,
      width: g.width || 0,
      height: g.height || 0,
    };
    cur.areaM2 += areaM2;
    glassMap.set(key, cur);
  };

  const addAcc = (
    acc: { id: string; code: string; detail: string },
    qty: number,
    unit: string,
  ) => {
    if (qty <= 0) return;
    const key = buildStockMatchKey("accessory", acc.code || acc.id);
    const cur = accMap.get(key) || {
      itemId: acc.id,
      code: acc.code,
      detail: acc.detail,
      qty: 0,
      unit,
    };
    cur.qty += qty;
    accMap.set(key, cur);
  };

  (quote.items || []).forEach((item) => {
    const treatment = (treatments || []).find((t) => t.id === item.colorId);
    const colorName = treatment ? treatment.name : "Natural";
    const colorId = item.colorId || "default";
    const { isManualDim, colRatios, rowRatios, couplingDeduction } =
      item.composition;
    const isSet = item.composition.modules.length > 1;
    const cProfile = item.couplingProfileId
      ? aluminum.find((p) => p.id === item.couplingProfileId)
      : null;
    const realDeduction = Number(cProfile?.thickness ?? couplingDeduction ?? 0);
    const validModules = item.composition.modules.filter(
      (m) => m && typeof m.x === "number" && typeof m.y === "number",
    );
    if (validModules.length === 0) return;
    const minX = Math.min(...validModules.map((m) => m.x));
    const minY = Math.min(...validModules.map((m) => m.y));
    const maxX = Math.max(...validModules.map((m) => m.x));
    const maxY = Math.max(...validModules.map((m) => m.y));
    const discWidth = Number(config.discWidth || 0);

    validModules.forEach((mod) => {
      const recipe = recipes.find((r) => r.id === mod.recipeId);
      if (!recipe) return;
      const line = normalizeStockLine(recipe.line);
      const { modW, modH } = calculateModuleDimensions(
        mod,
        colRatios,
        rowRatios,
        minX,
        maxX,
        minY,
        maxY,
        realDeduction,
        isManualDim,
      );

      const isTrapezoid =
        (recipe.type === "Paño Fijo" ||
          recipe.name.toLowerCase().includes("paño fijo") ||
          recipe.name.toLowerCase().includes("pf") ||
          recipe.id === "vidrio_solo" ||
          recipe.name.toLowerCase().includes("vidrio")) &&
        mod.leftHeight !== undefined &&
        mod.rightHeight !== undefined &&
        mod.leftHeight > 0 &&
        mod.rightHeight > 0 &&
        mod.leftHeight !== mod.rightHeight;

      const inclinedW = isTrapezoid
        ? Math.sqrt(
            Math.pow(modW, 2) + Math.pow(mod.rightHeight! - mod.leftHeight!, 2),
          )
        : modW;

      const allTransoms = (recipe.profiles || []).filter(
        (rp) => rp.role && rp.role.toLowerCase().includes("trave"),
      );
      const activeTransomId =
        mod.transomProfileId &&
        allTransoms.some((t) => t.profileId === mod.transomProfileId)
          ? mod.transomProfileId
          : allTransoms.length > 0
            ? allTransoms[0].profileId
            : null;
      const transomTemplate = allTransoms.find(
        (t) => t.profileId === activeTransomId,
      );
      const recipeTransomFormula =
        transomTemplate?.formula || recipe.transomFormula || "W";
      const recipeTransomQty = Number(transomTemplate?.quantity || 1);

      const allMullions = (recipe.profiles || []).filter(
        (rp) =>
          rp.role &&
          (rp.role.toLowerCase().includes("travesaño") ||
            rp.role.toLowerCase().includes("travezaño") ||
            rp.role.toLowerCase().includes("trave") ||
            rp.role.toLowerCase().includes("parante") ||
            rp.role.toLowerCase().includes("columna") ||
            rp.role.toLowerCase().includes("montante")),
      );
      const activeMullionId =
        mod.mullionProfileId &&
        (allMullions.some((m) => m.profileId === mod.mullionProfileId) ||
          aluminum.some((p) => p.id === mod.mullionProfileId))
          ? mod.mullionProfileId
          : mod.transomProfileId &&
              (allMullions.some((m) => m.profileId === mod.transomProfileId) ||
                aluminum.some((p) => p.id === mod.transomProfileId))
            ? mod.transomProfileId
            : allMullions.length > 0
              ? allMullions[0].profileId
              : recipe.defaultTransomProfileId || null;
      const mullionTemplate = allMullions.find(
        (m) => m.profileId === activeMullionId,
      );
      let recipeMullionFormula = mullionTemplate?.formula || "H";
      if (
        recipeMullionFormula.toUpperCase().includes("W") &&
        !recipeMullionFormula.toUpperCase().includes("H")
      ) {
        recipeMullionFormula = recipeMullionFormula.replace(/W/gi, "H");
      }
      const recipeMullionQty = Number(mullionTemplate?.quantity || 1);

      const gOuter = glasses.find((g) => g.id === mod.glassOuterId);
      const gInner = mod.isDVH
        ? glasses.find((g) => g.id === mod.glassInnerId)
        : undefined;
      const defaultCamInput =
        dvhInputs.find((i) => i.type === "Cámara") || dvhInputs[0];
      const effectiveCameraId = mod.isDVH
        ? mod.dvhCameraId || defaultCamInput?.id
        : undefined;
      const dvhCam =
        mod.isDVH && effectiveCameraId
          ? dvhInputs.find((i) => i.id === effectiveCameraId)
          : null;
      let camThick = 12;
      if (dvhCam) {
        camThick = dvhCam.thickness || 12;
        if (!dvhCam.thickness) {
          const m = dvhCam.detail.match(/(\d+)\s*mm/i);
          if (m) camThick = parseInt(m[1], 10);
        }
      }
      const getThick = (g: any) => {
        if (!g) return 0;
        if (g.thickness) return g.thickness;
        const m = g.detail.match(/(\d+)\s*mm/i);
        if (m) return parseInt(m[1], 10);
        const mc = g.code.match(/(\d+)\s*mm/i);
        if (mc) return parseInt(mc[1], 10);
        return 4;
      };
      const totalGlassThick =
        getThick(gOuter) + (mod.isDVH ? getThick(gInner) + camThick : 0);
      const beadStyle = item.glazingBeadStyle || "Recto";

      const usedGlazingBeadIds = new Set<string>();
      const pocketSpecs = resolvePocketSlidingSpecs(
        recipe,
        modW,
        modH,
        mod.pocketSliding,
        aluminum,
        (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
      );
      const resolvePocketQty = createPocketJambQtyResolver(pocketSpecs);
      const filteredProfiles = filterDVHProfiles(
        recipe.profiles || [],
        mod.isDVH,
        effectiveCameraId,
        dvhInputs,
        aluminum,
      ) as any[];

      let totalPlainHorizontalMarcoQty = 0;
      filteredProfiles
        .filter((rp) => {
          const r = rp.role?.toLowerCase() || "";
          if (r.includes("columna") || r.includes("montante"))
            return rp.profileId === activeMullionId;
          if (r.includes("trave")) return rp.profileId === activeTransomId;
          return true;
        })
        .forEach((rp) => {
          if (
            rp.alternative &&
            rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A"))
          )
            return;
          const rLower = (rp.role || "").toLowerCase();
          const fUpper = (rp.formula || "").toUpperCase();
          const isPlainHorizontalMarco =
            (rLower.includes("marco") || rLower.includes("marcos")) &&
            fUpper.includes("W") &&
            !fUpper.includes("H") &&
            !rLower.includes("cabe") &&
            !rLower.includes("dintel") &&
            !rLower.includes("superior") &&
            !rLower.includes("sup") &&
            !rLower.includes("umbra") &&
            !rLower.includes("inferior") &&
            !rLower.includes("inf") &&
            !rLower.includes("zoc") &&
            !rLower.includes("zócalo") &&
            !rLower.includes("zocalo");
          if (isPlainHorizontalMarco) {
            totalPlainHorizontalMarcoQty += Number(rp.quantity || 0);
          }
        });

      let processedPlainHorizontalMarcoQty = 0;

      filteredProfiles
        .filter((rp) => {
          const r = rp.role?.toLowerCase() || "";
          if (r.includes("columna") || r.includes("montante"))
            return rp.profileId === activeMullionId;
          if (r.includes("trave")) return rp.profileId === activeTransomId;
          return true;
        })
        .forEach((rp) => {
          if (
            rp.alternative &&
            rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A"))
          )
            return;
          const role = rp.role?.toLowerCase() || "";
          let p = resolvePocketProfileDefinition(
            rp,
            pocketSpecs,
            recipe,
            aluminum,
            (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
          );

          if (
            rp.glazingBeadOptions &&
            Array.isArray(rp.glazingBeadOptions) &&
            rp.glazingBeadOptions.length > 0
          ) {
            const candidates = aluminum.filter((pf) =>
              (rp.glazingBeadOptions || []).includes(pf.id),
            );
            let styleMatches = candidates.filter(
              (pf) => pf.glazingBeadStyle === beadStyle,
            );
            if (styleMatches.length === 0) styleMatches = candidates;
            let bestMatch = styleMatches.find((pf) => {
              const min = pf.minGlassThickness || 0;
              const max = pf.maxGlassThickness || 100;
              return totalGlassThick >= min && totalGlassThick <= max;
            });
            if (!bestMatch) {
              bestMatch = candidates.find((pf) => {
                const min = pf.minGlassThickness || 0;
                const max = pf.maxGlassThickness || 100;
                return totalGlassThick >= min && totalGlassThick <= max;
              });
            }
            if (bestMatch) p = bestMatch;
          }

          if (!p) return;
          if (role.includes("contravidrio") || role.includes("contra"))
            usedGlazingBeadIds.add(p.id);
          if (role === "travesaño") return;

          const isTJ =
            role.includes("tapa") ||
            String(p.code || "")
              .toUpperCase()
              .includes("TJ") ||
            p.id === recipe.defaultTapajuntasProfileId;
          if (isTJ) return;

          const isMosq =
            role.includes("mosquitero") || p.id === recipe.mosquiteroProfileId;
          if (
            !isMosquiteroRecipe(recipe) &&
            isMosq &&
            (!item.extras.mosquitero || item.extras.mosquiteroRecipeId)
          )
            return;

          if (item.quotingMode === "Solo Marcos") {
            if (role.includes("hoja") || role.includes("contravidrio") || isMosq)
              return;
          } else if (item.quotingMode === "Solo Hojas") {
            if (
              role.includes("marco") ||
              role.includes("zócalo") ||
              role.includes("zocalo") ||
              role.includes("acople") ||
              role.includes("columna") ||
              role.includes("viga") ||
              role.includes("encuentro") ||
              role.includes("travesaño") ||
              role.includes("travesano")
            )
              return;
          }

          let totalMm = 0;
          if (isTrapezoid) {
            const isContravidrio =
              role === "contravidrio" || role.includes("contra");
            const isVertical =
              role.includes("jamba") ||
              role.includes("lateral") ||
              role.includes("parante") ||
              role.includes("mocheta") ||
              (!role.includes("cabe") &&
                !role.includes("dintel") &&
                !role.includes("umbra") &&
                !role.includes("zoc") &&
                rp.formula.toUpperCase().includes("H") &&
                !rp.formula.toUpperCase().includes("W"));
            const isTopHorizontal =
              role.includes("dintel") ||
              role.includes("cabezal") ||
              role.includes("superior");

            if (isContravidrio) {
              if (
                rp.formula.toUpperCase().includes("H") &&
                !rp.formula.toUpperCase().includes("W")
              ) {
                const qtyLeft = Math.ceil(rp.quantity / 2);
                const qtyRight = Math.floor(rp.quantity / 2);
                const cutLeft = evaluateFormula(
                  rp.formula,
                  modW,
                  mod.leftHeight!,
                );
                const cutRight = evaluateFormula(
                  rp.formula,
                  modW,
                  mod.rightHeight!,
                );
                if (cutLeft > 0)
                  totalMm += (cutLeft + discWidth) * qtyLeft * item.quantity;
                if (cutRight > 0)
                  totalMm += (cutRight + discWidth) * qtyRight * item.quantity;
              } else {
                const qtyBottom = Math.ceil(rp.quantity / 2);
                const qtyTop = Math.floor(rp.quantity / 2);
                const cutBottom = evaluateFormula(rp.formula, modW, modH);
                const cutTop = evaluateFormula(rp.formula, inclinedW, modH);
                if (cutBottom > 0)
                  totalMm +=
                    (cutBottom + discWidth) * qtyBottom * item.quantity;
                if (cutTop > 0)
                  totalMm += (cutTop + discWidth) * qtyTop * item.quantity;
              }
            } else if (isVertical) {
              const qtyLeft = Math.ceil(rp.quantity / 2);
              const qtyRight = Math.floor(rp.quantity / 2);
              const cutLeft = evaluateFormula(
                rp.formula,
                modW,
                mod.leftHeight!,
              );
              const cutRight = evaluateFormula(
                rp.formula,
                modW,
                mod.rightHeight!,
              );
              if (cutLeft > 0)
                totalMm += (cutLeft + discWidth) * qtyLeft * item.quantity;
              if (cutRight > 0)
                totalMm += (cutRight + discWidth) * qtyRight * item.quantity;
            } else if (isTopHorizontal) {
              const cutLen = evaluateFormula(rp.formula, inclinedW, modH);
              if (cutLen > 0)
                totalMm += (cutLen + discWidth) * rp.quantity * item.quantity;
            } else if (
              (role.includes("marco") || role.includes("marcos")) &&
              rp.formula.toUpperCase().includes("W") &&
              !rp.formula.toUpperCase().includes("H") &&
              !role.includes("cabe") &&
              !role.includes("dintel") &&
              !role.includes("superior") &&
              !role.includes("sup") &&
              !role.includes("umbra") &&
              !role.includes("inferior") &&
              !role.includes("inf") &&
              !role.includes("zoc") &&
              !role.includes("zócalo") &&
              !role.includes("zocalo")
            ) {
              const qty = Number(rp.quantity || 0);
              let qtyBottom = 0;
              let qtyTop = 0;
              for (let k = 0; k < qty; k++) {
                const globalIdx = processedPlainHorizontalMarcoQty + k;
                if (globalIdx < Math.ceil(totalPlainHorizontalMarcoQty / 2)) {
                  qtyBottom++;
                } else {
                  qtyTop++;
                }
              }
              processedPlainHorizontalMarcoQty += qty;
              const cutBottom = evaluateFormula(rp.formula, modW, modH);
              const cutTop = evaluateFormula(rp.formula, inclinedW, modH);
              if (cutBottom > 0 && qtyBottom > 0) {
                totalMm += (cutBottom + discWidth) * qtyBottom * item.quantity;
              }
              if (cutTop > 0 && qtyTop > 0) {
                totalMm += (cutTop + discWidth) * qtyTop * item.quantity;
              }
            } else {
              const cutLen = evaluateFormula(rp.formula, modW, modH);
              if (cutLen > 0)
                totalMm += (cutLen + discWidth) * rp.quantity * item.quantity;
            }
          } else {
            const len = evaluatePocketProfileCut(rp, pocketSpecs, modH);
            const finalQty = resolvePocketQty(rp, rp.quantity);
            totalMm =
              finalQty > 0 && len > 0
                ? (len + discWidth) * finalQty * item.quantity
                : 0;
          }

          if (totalMm > 0) {
            addAlu(p, line, colorId, colorName, totalMm);
          }
        });

      if (usedGlazingBeadIds.size === 0) {
        (recipe.profiles || []).forEach((rp) => {
          const r = (rp.role || "").toLowerCase();
          if (r.includes("contravidrio") || r.includes("contra")) {
            usedGlazingBeadIds.add(rp.profileId);
          }
        });
      }

      if (mod.transoms && mod.transoms.length > 0) {
        mod.transoms.forEach((t) => {
          const trProf = aluminum.find(
            (p) => p.id === (activeTransomId || t.profileId),
          );
          if (trProf) {
            const f = t.formula || recipeTransomFormula;
            const cutLen =
              evaluateFormula(f, modW, modH) +
              (f.toUpperCase().includes("W") ? pocketSpecs.deltaPerLeafMm : 0);
            const totalMm =
              (cutLen + discWidth) * recipeTransomQty * item.quantity;
            addAlu(trProf, line, colorId, colorName, totalMm);

            usedGlazingBeadIds.forEach((gbId) => {
              const gbProf = aluminum.find((p) => p.id === gbId);
              if (gbProf) {
                addAlu(
                  gbProf,
                  line,
                  colorId,
                  colorName,
                  (cutLen + discWidth) * 2 * item.quantity,
                );
              }
            });
          }
        });
      }

      if (mod.mullions && mod.mullions.length > 0) {
        mod.mullions.forEach((m) => {
          const mulProf = aluminum.find(
            (p) => p.id === (m.profileId || activeMullionId),
          );
          if (mulProf) {
            const matchedRp = recipe.profiles?.find(
              (rp) => rp.profileId === mulProf.id,
            );
            let f = matchedRp?.formula || recipeMullionFormula || "H";
            if (f.toUpperCase().includes("W") && !f.toUpperCase().includes("H")) {
              f = f.replace(/W/gi, "H");
            }
            const cutLen = evaluateFormula(f, modW, modH);
            const qty = Number(matchedRp?.quantity || recipeMullionQty || 1);
            addAlu(
              mulProf,
              line,
              colorId,
              colorName,
              (cutLen + discWidth) * qty * item.quantity,
            );
            usedGlazingBeadIds.forEach((gbId) => {
              const gbProf = aluminum.find((p) => p.id === gbId);
              if (gbProf) {
                addAlu(
                  gbProf,
                  line,
                  colorId,
                  colorName,
                  (cutLen + discWidth) * 2 * item.quantity,
                );
              }
            });
          }
        });
      }

      const panes = getModuleGlassPanes(item, mod, recipe, aluminum);

      if (mod.isDVH && effectiveCameraId) {
        const { profiles: rawDvhProfs } = getDVHExtras(
          recipes,
          mod.isDVH,
          dvhInputs,
          accessories,
          aluminum,
        );
        const dvhProfs = filterDVHProfiles(
          rawDvhProfs,
          mod.isDVH,
          effectiveCameraId,
          dvhInputs,
          aluminum,
        ) as any[];
        panes.forEach((pane) => {
          if (pane.isBlind) return;
          dvhProfs.forEach((rp) => {
            const pDef = aluminum.find((a) => a.id === rp.profileId);
            if (!pDef) return;
            const length = evaluateFormula(rp.formula, pane.w, pane.h);
            const totalMm =
              (length + discWidth) *
              Number(rp.quantity || 1) *
              2 *
              item.quantity;
            addAlu(pDef, line, colorId, colorName, totalMm);
          });
        });
      }

      // Vidrios (con +1000mm automático en mampara/baranda inclinada desde getModuleGlassPanes)
      if (
        item.quotingMode !== "Solo Marcos" &&
        recipe.type !== "Mosquitero" &&
        !(recipe.visualType || "").toLowerCase().includes("mosquitero")
      ) {
        const panesCountPerLeaf =
          mod.transoms && mod.transoms.length > 0 ? mod.transoms.length + 1 : 1;
        panes.forEach((pane, paneIdx) => {
          if (pane.isBlind) {
            const sectionIdx = paneIdx % panesCountPerLeaf;
            const bpId = mod.blindPaneIds?.[sectionIdx];
            const bp = blindPanels.find((x) => x.id === bpId);
            const slatId =
              mod.slatProfileIds?.[sectionIdx] ||
              (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml")
                ? bp.aluminumProfileId ||
                  aluminum.find(
                    (a) =>
                      a.code &&
                      a.code.trim().toLowerCase() ===
                        bp.code.trim().toLowerCase(),
                  )?.id
                : null);
            if (slatId) {
              const slatProf = aluminum.find(
                (a) =>
                  a.id === slatId ||
                  (a.code &&
                    a.code.trim().toLowerCase() === slatId.trim().toLowerCase()),
              );
              if (slatProf) {
                const thickness =
                  slatProf.thickness > 0
                    ? slatProf.thickness
                    : bp && bp.thickness && bp.thickness > 0
                      ? bp.thickness
                      : 120;
                const numSlats = Math.ceil(pane.h / thickness);
                addAlu(
                  slatProf,
                  line,
                  colorId,
                  colorName,
                  (pane.w + discWidth) * numSlats * item.quantity,
                );
              }
            }
            return;
          }

          const paneAreaM2 =
            ((Math.max(0, pane.w) * Math.max(0, pane.h)) / 1_000_000) *
            item.quantity;
          addGlass(gOuter, paneAreaM2);
          if (mod.isDVH && gInner) {
            addGlass(gInner, paneAreaM2);
          }
        });
      }

      if (mod.handrailProfileId) {
        const hrProfile = aluminum.find((p) => p.id === mod.handrailProfileId);
        if (hrProfile) {
          addAlu(
            hrProfile,
            line,
            colorId,
            colorName,
            (modW + discWidth) * item.quantity,
          );
        }
      }

      if (
        item.extras.mosquitero &&
        item.extras.mosquiteroRecipeId &&
        !isMosquiteroRecipe(recipe)
      ) {
        const mosqRecipe = recipes.find(
          (r) => r.id === item.extras.mosquiteroRecipeId,
        );
        if (mosqRecipe) {
          const mosqLine = normalizeStockLine(mosqRecipe.line || line);
          const spec = getBaseRecipeMosquiteroSpec(
            recipe,
            modW,
            modH,
            mod.leafAlternative || (mod.isDVH ? "B" : "A"),
            mod.cols || 1,
            mod.rows || 1,
          );
          (mosqRecipe.profiles || []).forEach((rp) => {
            if (
              rp.alternative &&
              rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A"))
            )
              return;
            if (isMosquiteroTransomRole(rp.role)) return;
            const mp = aluminum.find((a) => a.id === rp.profileId);
            if (!mp) return;
            const len = evaluateAssembledMosquiteroProfileCut(
              rp,
              spec,
              mod.cols || 1,
              mod.rows || 1,
            );
            addAlu(
              mp,
              mosqLine,
              colorId,
              colorName,
              (len + discWidth) * rp.quantity * spec.mosqCount * item.quantity,
            );
          });
        }
      }

      // Accesorios del módulo
      const { accessories: dvhAccs } = getDVHExtras(
        recipes,
        mod.isDVH || false,
        dvhInputs,
        accessories,
        aluminum,
      );
      let activeAccs =
        mod.overriddenAccessories && mod.overriddenAccessories.length > 0
          ? mod.overriddenAccessories
          : recipe.accessories || [];
      activeAccs = [
        ...activeAccs,
        ...dvhAccs.map((a: any) => ({ ...a, isAlternative: false })),
      ];
      activeAccs = filterDVHProfiles(
        activeAccs,
        mod.isDVH,
        mod.dvhCameraId,
        dvhInputs,
        accessories,
      ) as any[];
      const uniqueAccs: any[] = [];
      activeAccs.forEach((a) => {
        if (!uniqueAccs.some((u) => u.accessoryId === a.accessoryId)) {
          uniqueAccs.push(a);
        }
      });

      uniqueAccs.forEach((ra) => {
        if (ra.isAlternative) return;
        let acc = accessories.find(
          (a) => a.id === ra.accessoryId || a.code === ra.accessoryId,
        );
        let accUnit = ra.isLinear ? "ml" : "un";
        if (!acc) {
          const dvhIn = dvhInputs.find((d) => d.id === ra.accessoryId);
          if (dvhIn) {
            acc = {
              id: dvhIn.id,
              code: dvhIn.type || "DVH",
              detail: dvhIn.detail || dvhIn.type,
              unitPrice: Number(dvhIn.cost || 0),
            };
            accUnit =
              dvhIn.type === "Sales"
                ? "g"
                : dvhIn.type === "Butilo"
                  ? "ml"
                  : "un";
          }
        }
        if (!acc) return;

        const isMosqAcc =
          acc.detail.toLowerCase().includes("mosquitero") ||
          acc.code.toLowerCase().includes("mosquitero") ||
          acc.detail.toLowerCase().includes("malla");
        if (
          !isMosquiteroRecipe(recipe) &&
          isMosqAcc &&
          (!item.extras?.mosquitero || item.extras?.mosquiteroRecipeId)
        ) {
          return;
        }

        let calculatedQty = Number(ra.quantity || 0);
        if (mod.isDVH && mod.dvhCameraId) {
          const camInput = dvhInputs.find((c) => c.id === mod.dvhCameraId);
          let camThick = camInput?.thickness || 12;
          if (!camInput?.thickness && typeof camInput?.detail === "string") {
            const m = camInput.detail.match(/(\d+)\s*mm/i);
            if (m) camThick = parseInt(m[1], 10);
            else {
              const ext = extractsDVHThickness(camInput.detail);
              if (ext) camThick = ext;
            }
          }
          if (
            acc.detail.toUpperCase().includes("SAL") ||
            acc.code.toUpperCase().includes("SAL") ||
            acc.detail.toUpperCase().includes("TAMIZ")
          ) {
            const totalPerimeterMeters = panes.reduce((accSum, pane) => {
              if (pane.isBlind) return accSum;
              return (
                accSum +
                ((Math.max(pane.w || 0, 0) + Math.max(pane.h || 0, 0)) * 2) /
                  1000
              );
            }, 0);
            calculatedQty = calculateSalesGrams(totalPerimeterMeters, camThick);
            accUnit = "g";
          } else if (
            acc.detail.toUpperCase().includes("ESCUADRA") ||
            acc.code.toUpperCase().includes("ESCUADRA")
          ) {
            const panesCount = panes.filter((p) => !p.isBlind).length;
            calculatedQty = Number(ra.quantity || 4) * panesCount;
          } else if (
            acc.detail.toUpperCase().includes("BUTILO") ||
            acc.code.toUpperCase().includes("BUTILO")
          ) {
            const totalPerimeterMeters = panes.reduce((accSum, pane) => {
              if (pane.isBlind) return accSum;
              return (
                accSum +
                ((Math.max(pane.w || 0, 0) + Math.max(pane.h || 0, 0)) *
                  2 *
                  2) /
                  1000
              );
            }, 0);
            calculatedQty = totalPerimeterMeters;
            accUnit = "ml";
          }
        }

        if (calculatedQty <= 0 && ra.quantity > 0) return;

        const isSal =
          mod.isDVH &&
          mod.dvhCameraId &&
          (acc.detail.toUpperCase().includes("SAL") ||
            acc.code.toUpperCase().includes("SAL") ||
            acc.detail.toUpperCase().includes("TAMIZ"));
        const isEscuadra =
          mod.isDVH &&
          mod.dvhCameraId &&
          (acc.detail.toUpperCase().includes("ESCUADRA") ||
            acc.code.toUpperCase().includes("ESCUADRA"));
        const isButilo =
          mod.isDVH &&
          mod.dvhCameraId &&
          (acc.detail.toUpperCase().includes("BUTILO") ||
            acc.code.toUpperCase().includes("BUTILO"));
        const isSpecialDVHAcc = isSal || isEscuadra || isButilo;

        if (!isSpecialDVHAcc && ra.isLinear && ra.formula) {
          let linearSum = 0;
          panes.forEach((pane) => {
            const lengthMm = evaluateFormula(
              ra.formula,
              pane.w || 1000,
              pane.h || 1000,
            );
            linearSum += (lengthMm / 1000) * calculatedQty * item.quantity;
          });
          addAcc(acc, linearSum, "ml");
        } else if (
          !isSpecialDVHAcc &&
          ra.isSpaced &&
          ra.spacingMm &&
          ra.formula
        ) {
          let countSum = 0;
          panes.forEach((pane) => {
            const lengthMm = evaluateFormula(
              ra.formula,
              pane.w || 1000,
              pane.h || 1000,
            );
            const count = Math.ceil(lengthMm / ra.spacingMm!);
            countSum +=
              count * (calculatedQty === 0 ? 1 : calculatedQty) * item.quantity;
          });
          addAcc(acc, countSum, "un");
        } else {
          addAcc(acc, calculatedQty * item.quantity, accUnit);
        }
      });
    });

    // Tapajuntas
    if (item.extras.tapajuntas && validModules.length > 0) {
      const firstRecipe = recipes.find(
        (r) => r.id === validModules[0].recipeId,
      );
      const { profile: tjProfile, recipe: tjRecipe } =
        resolveSelectedTapajuntasProfile(
          item.extras,
          firstRecipe,
          recipes,
          aluminum,
        );
      const tjLine = normalizeStockLine(
        tjRecipe?.line || firstRecipe?.line || "GENERAL",
      );
      if (tjProfile) {
        const tjThick = Number(tjProfile.thickness || 30);
        const { top, bottom, left, right } = item.extras.tapajuntasSides;
        let tjLenTotal = 0;
        if (top)
          tjLenTotal +=
            item.width + (left ? tjThick : 0) + (right ? tjThick : 0);
        if (bottom)
          tjLenTotal +=
            item.width + (left ? tjThick : 0) + (right ? tjThick : 0);
        if (left)
          tjLenTotal +=
            item.height + (top ? tjThick : 0) + (bottom ? tjThick : 0);
        if (right)
          tjLenTotal +=
            item.height + (top ? tjThick : 0) + (bottom ? tjThick : 0);
        if (tjLenTotal > 0) {
          addAlu(
            tjProfile,
            tjLine,
            colorId,
            colorName,
            (tjLenTotal + discWidth) * item.quantity,
          );
        }
      }
      if (tjRecipe?.accessories && tjRecipe.accessories.length > 0) {
        const tjThick = Number(tjProfile?.thickness || 30);
        const { top, bottom, left, right } = item.extras.tapajuntasSides;
        const tjPerimeterMm =
          (top ? item.width + (left ? tjThick : 0) + (right ? tjThick : 0) : 0) +
          (bottom
            ? item.width + (left ? tjThick : 0) + (right ? tjThick : 0)
            : 0) +
          (left
            ? item.height + (top ? tjThick : 0) + (bottom ? tjThick : 0)
            : 0) +
          (right
            ? item.height + (top ? tjThick : 0) + (bottom ? tjThick : 0)
            : 0);
        tjRecipe.accessories.forEach((ra) => {
          if (ra.isAlternative || (ra.quantity || 0) <= 0) return;
          const acc = accessories.find(
            (a) => a.id === ra.accessoryId || a.code === ra.accessoryId,
          );
          if (!acc) return;
          if (ra.isLinear) {
            const lengthMm = ra.formula
              ? evaluateFormula(ra.formula, item.width, item.height)
              : tjPerimeterMm;
            addAcc(
              acc,
              (lengthMm / 1000) * (ra.quantity || 1) * item.quantity,
              "ml",
            );
          } else if (ra.isSpaced && ra.spacingMm) {
            const lengthMm = ra.formula
              ? evaluateFormula(ra.formula, item.width, item.height)
              : tjPerimeterMm;
            const count = Math.ceil(lengthMm / ra.spacingMm);
            addAcc(acc, count * (ra.quantity || 1) * item.quantity, "un");
          } else {
            addAcc(acc, (ra.quantity || 0) * item.quantity, "un");
          }
        });
      }
    }

    // Perfil de acople
    if (item.couplingProfileId && isSet) {
      const p = aluminum.find((a) => a.id === item.couplingProfileId);
      const firstRecipe = recipes.find(
        (r) => r.id === validModules[0].recipeId,
      );
      if (p) {
        let totalC = 0;
        if (item.composition.colRatios.length > 1) {
          for (let x = minX; x < maxX; x++) {
            for (let y = minY; y <= maxY; y++) {
              const mL = validModules.find((m) => m.x === x && m.y === y);
              const mR = validModules.find((m) => m.x === x + 1 && m.y === y);
              if (mL && mR) {
                const hL =
                  isManualDim && mL.height
                    ? mL.height
                    : Number(rowRatios[y - minY] || 0);
                const hR =
                  isManualDim && mR.height
                    ? mR.height
                    : Number(rowRatios[y - minY] || 0);
                totalC += Math.min(hL, hR);
              }
            }
          }
        }
        if (item.composition.rowRatios.length > 1) {
          for (let y = minY; y < maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              const mT = validModules.find((m) => m.x === x && m.y === y);
              const mB = validModules.find((m) => m.x === x && m.y === y + 1);
              if (mT && mB) {
                const wT =
                  isManualDim && mT.width
                    ? mT.width
                    : Number(colRatios[x - minX] || 0);
                const wB =
                  isManualDim && mB.width
                    ? mB.width
                    : Number(colRatios[x - minX] || 0);
                totalC += Math.min(wT, wB);
              }
            }
          }
        }
        if (totalC > 0) {
          addAlu(
            p,
            normalizeStockLine(firstRecipe?.line),
            colorId,
            colorName,
            (totalC + discWidth) * item.quantity,
          );
        }
      }
    }
  });

  const requirements: QuoteMaterialRequirement[] = [];

  aluMap.forEach((v, key) => {
    const barLenMm = v.barLength * 1000;
    const exactBars = barLenMm > 0 ? v.totalMm / barLenMm : 0;
    const roundedBars = Math.ceil(exactBars);
    requirements.push({
      key,
      category: "aluminum",
      itemId: v.itemId,
      code: v.code,
      detail: v.detail,
      line: v.line,
      colorId: v.colorId,
      colorName: v.colorName,
      requiredQty: Math.round(exactBars * 1000) / 1000,
      requiredRoundedBars: roundedBars,
      totalMeters: Math.round((v.totalMm / 1000) * 100) / 100,
      barLength: v.barLength,
      weightPerMeter: v.weightPerMeter,
      unit: "barras",
    });
  });

  glassMap.forEach((v, key) => {
    requirements.push({
      key,
      category: "glass",
      itemId: v.itemId,
      code: v.code,
      detail: v.detail,
      line: "",
      colorId: "default",
      colorName: "",
      requiredQty: Math.round(v.areaM2 * 1000) / 1000,
      glassWidth: v.width,
      glassHeight: v.height,
      unit: "m2",
    });
  });

  accMap.forEach((v, key) => {
    requirements.push({
      key,
      category: "accessory",
      itemId: v.itemId,
      code: v.code,
      detail: v.detail,
      line: "",
      colorId: "default",
      colorName: "",
      requiredQty: Math.round(v.qty * 100) / 100,
      unit: v.unit,
    });
  });

  return requirements;
};

export const normalizeClientNameKey = (name?: string): string =>
  (name || "Consumidor Final").trim().toLowerCase().replace(/\s+/g, " ");

export const getSaleItemDeliveredQty = (
  item: CounterSaleItem,
  sale?: Pick<CounterSale, "deliveryStatus">,
): number => {
  const qty = Math.max(0, Number(item.quantity || 0));
  if (typeof item.deliveredQty === "number" && Number.isFinite(item.deliveredQty)) {
    return Math.max(0, Math.min(qty, Math.round(item.deliveredQty * 10000) / 10000));
  }
  if (sale?.deliveryStatus === "pendiente") return 0;
  return qty;
};

export const getSaleItemPendingQty = (
  item: CounterSaleItem,
  sale?: Pick<CounterSale, "deliveryStatus">,
): number => {
  const qty = Math.max(0, Number(item.quantity || 0));
  const del = getSaleItemDeliveredQty(item, sale);
  return Math.max(0, Math.round((qty - del) * 10000) / 10000);
};

export const computeSaleDeliveryStatus = (
  sale: Pick<CounterSale, "items" | "deliveryStatus">,
): DeliveryStatus => {
  const items = sale.items || [];
  if (items.length === 0) return sale.deliveryStatus || "entregado";
  const hasExplicitDelivered = items.some((it) => typeof it.deliveredQty === "number");
  if (!hasExplicitDelivered) {
    return sale.deliveryStatus || "entregado";
  }
  let allDelivered = true;
  let noneDelivered = true;
  items.forEach((it) => {
    const del = getSaleItemDeliveredQty(it, sale);
    const pend = getSaleItemPendingQty(it, sale);
    if (pend > 0.0001) allDelivered = false;
    if (del > 0.0001) noneDelivered = false;
  });
  if (allDelivered) return "entregado";
  if (noneDelivered) return "pendiente";
  return "parcial";
};

export const getSalePaidAmount = (
  sale: Pick<
    CounterSale,
    "total" | "paidAmount" | "paymentMethod" | "payments" | "documentType"
  >,
): number => {
  const total = Math.max(0, Number(sale.total || 0));
  if (typeof sale.paidAmount === "number" && Number.isFinite(sale.paidAmount)) {
    return Math.max(0, Math.min(total, Math.round(sale.paidAmount * 100) / 100));
  }
  if (Array.isArray(sale.payments) && sale.payments.length > 0) {
    const sum = sale.payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
    return Math.max(0, Math.min(total, Math.round(sum * 100) / 100));
  }
  if (sale.paymentMethod === "cuenta_corriente") return 0;
  return Math.round(total * 100) / 100;
};

export const getSalePendingBalance = (
  sale: Pick<
    CounterSale,
    "total" | "paidAmount" | "paymentMethod" | "payments" | "documentType"
  >,
): number => {
  const total = Math.max(0, Number(sale.total || 0));
  const paid = getSalePaidAmount(sale);
  const diff = Math.round((total - paid) * 100) / 100;
  return diff <= 0.01 ? 0 : diff;
};

export const computeSalePaymentStatus = (
  sale: Pick<
    CounterSale,
    "total" | "paidAmount" | "paymentMethod" | "payments" | "documentType" | "paymentStatus"
  >,
): StockPaymentStatus => {
  const total = Math.max(0, Number(sale.total || 0));
  if (total <= 0.01) return "pagado";
  const paid = getSalePaidAmount(sale);
  const pend = getSalePendingBalance(sale);
  if (pend <= 0.01) return "pagado";
  if (paid <= 0.01) return "pendiente";
  return "parcial";
};

export const getPaymentMethodLabel = (method?: StockPaymentMethod): string => {
  if (method === "transferencia") return "Transferencia";
  if (method === "cuenta_corriente") return "Cuenta Corriente";
  return "Efectivo";
};

// --- Persistencia Local + Supabase (con degradación elegante si falta correr stock_schema.sql) ---
interface LocalStockSnapshot {
  items: StockItem[];
  movements: StockMovement[];
  sales: CounterSale[];
  clients?: StockClient[];
}

const getLocalKey = (userId?: string) =>
  `${LOCAL_STOCK_KEY_PREFIX}${userId || "local"}`;

export const readLocalStock = (userId?: string): Required<LocalStockSnapshot> => {
  try {
    const raw = localStorage.getItem(getLocalKey(userId));
    if (!raw) return { items: [], movements: [], sales: [], clients: [] };
    const parsed = JSON.parse(raw);
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      movements: Array.isArray(parsed.movements) ? parsed.movements : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      clients: Array.isArray(parsed.clients) ? parsed.clients : [],
    };
  } catch {
    return { items: [], movements: [], sales: [], clients: [] };
  }
};

export const writeLocalStock = (
  userId: string | undefined,
  snapshot: LocalStockSnapshot,
) => {
  try {
    const existing = snapshot.clients === undefined ? readLocalStock(userId).clients : undefined;
    localStorage.setItem(
      getLocalKey(userId),
      JSON.stringify({
        items: snapshot.items,
        movements: snapshot.movements,
        sales: snapshot.sales,
        clients: snapshot.clients ?? existing ?? [],
      }),
    );
  } catch (e) {
    console.warn("No se pudo guardar snapshot local de stock:", e);
  }
};

const isMissingTableError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
};

const mapRowToStockItem = (r: any): StockItem => ({
  id: r.id,
  category: r.category,
  itemId: r.item_id,
  code: r.code || "",
  detail: r.detail || "",
  line: r.line || "",
  colorId: r.color_id || "default",
  colorName: r.color_name || "",
  quantity: Number(r.quantity || 0),
  unit: r.unit || "un",
  minStock: Number(r.min_stock || 0),
  barLength: r.bar_length !== null ? Number(r.bar_length) : undefined,
  weightPerMeter:
    r.weight_per_meter !== null ? Number(r.weight_per_meter) : undefined,
  glassWidth: r.glass_width !== null ? Number(r.glass_width) : undefined,
  glassHeight: r.glass_height !== null ? Number(r.glass_height) : undefined,
  updatedAt: r.updated_at || r.created_at || new Date().toISOString(),
});

const mapStockItemToRow = (userId: string, s: StockItem) => ({
  id: s.id,
  user_id: userId,
  category: s.category,
  item_id: s.itemId,
  code: s.code,
  detail: s.detail,
  line: s.line || "",
  color_id: s.colorId || "default",
  color_name: s.colorName || "",
  quantity: Number(s.quantity || 0),
  unit: s.unit || "un",
  min_stock: Number(s.minStock || 0),
  bar_length: s.barLength ?? null,
  weight_per_meter: s.weightPerMeter ?? null,
  glass_width: s.glassWidth ?? null,
  glass_height: s.glassHeight ?? null,
  updated_at: s.updatedAt || new Date().toISOString(),
});

export const resolveCounterDocumentType = (
  sale: Pick<CounterSale, "documentType" | "saleNumber">,
): CounterDocumentType => {
  if (
    sale.documentType === "presupuesto" ||
    sale.documentType === "nota_credito" ||
    sale.documentType === "venta"
  ) {
    return sale.documentType;
  }
  const num = String(sale.saleNumber || "").toUpperCase();
  if (num.startsWith("PM-")) return "presupuesto";
  if (num.startsWith("NC-")) return "nota_credito";
  return "venta";
};

const isMissingColumnError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    (msg.includes("column") && (msg.includes("does not exist") || msg.includes("schema cache")))
  );
};

const isCheckConstraintError = (err: any): boolean => {
  if (!err) return false;
  return String(err.code || "") === "23514";
};

const mapRowToMovement = (r: any): StockMovement => {
  const noteStr = String(r.note || "");
  const rawType = String(r.movement_type || "ajuste");
  const movementType =
    rawType === "entrada" && noteStr.startsWith("[NC DEVOLUCIÓN]")
      ? "devolucion"
      : (rawType as StockMovement["movementType"]);
  return {
    id: r.id,
    stockItemId: r.stock_item_id,
    category: r.category,
    code: r.code || "",
    detail: r.detail || "",
    line: r.line || "",
    colorName: r.color_name || "",
    movementType,
    delta: Number(r.delta || 0),
    previousQty: Number(r.previous_qty || 0),
    newQty: Number(r.new_qty || 0),
    unit: r.unit || "un",
    note: noteStr,
    referenceId: r.reference_id || undefined,
    createdAt: r.created_at || new Date().toISOString(),
  };
};

const mapMovementToRow = (
  userId: string,
  m: StockMovement,
  coerceReturnToEntry = false,
) => ({
  id: m.id,
  user_id: userId,
  stock_item_id: m.stockItemId,
  category: m.category,
  code: m.code,
  detail: m.detail,
  line: m.line || "",
  color_name: m.colorName || "",
  movement_type:
    coerceReturnToEntry && m.movementType === "devolucion"
      ? "entrada"
      : m.movementType,
  delta: Number(m.delta || 0),
  previous_qty: Number(m.previousQty || 0),
  new_qty: Number(m.newQty || 0),
  unit: m.unit,
  note:
    coerceReturnToEntry &&
    m.movementType === "devolucion" &&
    !String(m.note || "").startsWith("[NC DEVOLUCIÓN]")
      ? `[NC DEVOLUCIÓN] ${m.note || ""}`.trim()
      : m.note || "",
  reference_id: m.referenceId || null,
  created_at: m.createdAt || new Date().toISOString(),
});

const mapRowToStockClient = (r: any): StockClient => ({
  id: r.id,
  name: r.name || "",
  phone: r.phone || "",
  cuitDni: r.cuit_dni || "",
  address: r.address || "",
  email: r.email || "",
  notes: r.notes || "",
  useIndividualDiscount:
    r.use_individual_discount !== undefined && r.use_individual_discount !== null
      ? Boolean(r.use_individual_discount)
      : undefined,
  individualDiscountPercentage:
    r.individual_discount_percentage !== undefined &&
    r.individual_discount_percentage !== null
      ? Number(r.individual_discount_percentage)
      : undefined,
  createdAt: r.created_at || new Date().toISOString(),
  updatedAt: r.updated_at || r.created_at || new Date().toISOString(),
});

const mapStockClientToRow = (
  userId: string,
  c: StockClient,
  includeDiscountColumns = true,
) => {
  const row: Record<string, any> = {
    id: c.id,
    user_id: userId,
    name: c.name,
    phone: c.phone || "",
    cuit_dni: c.cuitDni || "",
    address: c.address || "",
    email: c.email || "",
    notes: c.notes || "",
    created_at: c.createdAt || new Date().toISOString(),
    updated_at: c.updatedAt || new Date().toISOString(),
  };
  if (includeDiscountColumns) {
    row.use_individual_discount = Boolean(c.useIndividualDiscount);
    row.individual_discount_percentage = Math.max(
      0,
      Math.min(100, Number(c.individualDiscountPercentage || 0)),
    );
  }
  return row;
};

const META_MARKER_PREFIX = "<!--ARISTA_META:";
const META_MARKER_SUFFIX = "-->";

const extractEmbeddedSaleMeta = (rawNotes: string): {
  cleanNotes: string;
  meta: Record<string, any> | null;
} => {
  const idx = rawNotes.indexOf(META_MARKER_PREFIX);
  if (idx === -1) return { cleanNotes: rawNotes, meta: null };
  const endIdx = rawNotes.indexOf(META_MARKER_SUFFIX, idx + META_MARKER_PREFIX.length);
  if (endIdx === -1) return { cleanNotes: rawNotes, meta: null };
  const jsonStr = rawNotes
    .slice(idx + META_MARKER_PREFIX.length, endIdx)
    .trim();
  const before = rawNotes.slice(0, idx).trim();
  const after = rawNotes.slice(endIdx + META_MARKER_SUFFIX.length).trim();
  const cleanNotes = [before, after].filter(Boolean).join(" ").trim();
  try {
    return { cleanNotes, meta: JSON.parse(jsonStr) };
  } catch {
    return { cleanNotes: rawNotes, meta: null };
  }
};

const mapRowToSale = (r: any): CounterSale => {
  const docType = resolveCounterDocumentType({
    documentType: r.document_type,
    saleNumber: r.sale_number,
  });
  const items: CounterSaleItem[] = Array.isArray(r.items) ? r.items : [];
  const { cleanNotes: rawNotes, meta } = extractEmbeddedSaleMeta(
    String(r.notes || ""),
  );
  const inferredCambio =
    r.credit_kind === "cambio" ||
    meta?.creditKind === "cambio" ||
    rawNotes.includes("[CAMBIO]");
  const refMatch = rawNotes.match(/\[Ref:\s*([^\]]+)\]/);
  const deliveries: StockDeliveryRecord[] = Array.isArray(r.deliveries)
    ? r.deliveries
    : Array.isArray(meta?.deliveries)
      ? meta.deliveries
      : [];
  const deliveryStatus = computeSaleDeliveryStatus({
    items,
    deliveryStatus: r.delivery_status || meta?.deliveryStatus,
  });

  const total = Number(r.total || 0);
  const paymentMethod: StockPaymentMethod =
    r.payment_method === "transferencia" ||
    r.payment_method === "cuenta_corriente" ||
    r.payment_method === "efectivo"
      ? r.payment_method
      : meta?.paymentMethod === "transferencia" ||
          meta?.paymentMethod === "cuenta_corriente" ||
          meta?.paymentMethod === "efectivo"
        ? meta.paymentMethod
        : "efectivo";

  const payments: StockPaymentRecord[] = Array.isArray(r.payments)
    ? r.payments
    : Array.isArray(meta?.payments)
      ? meta.payments
      : [];

  const hasExplicitPaidCol =
    r.paid_amount !== undefined && r.paid_amount !== null;
  const hasExplicitPaidMeta =
    meta?.paidAmount !== undefined && meta?.paidAmount !== null;

  let paidAmount: number;
  if (hasExplicitPaidCol) {
    // If legacy column defaulted to 0 for an immediate cash/transfer sale without payment_method set, keep full total
    if (
      Number(r.paid_amount) === 0 &&
      paymentMethod !== "cuenta_corriente" &&
      !r.payment_status &&
      !meta?.paymentStatus
    ) {
      paidAmount = total;
    } else {
      paidAmount = Number(r.paid_amount);
    }
  } else if (hasExplicitPaidMeta) {
    paidAmount = Number(meta!.paidAmount);
  } else if (paymentMethod === "cuenta_corriente") {
    paidAmount = payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
  } else {
    paidAmount = total;
  }

  const paymentStatus = computeSalePaymentStatus({
    total,
    paidAmount,
    paymentMethod,
    payments,
    paymentStatus: r.payment_status || meta?.paymentStatus,
    documentType: docType,
  });

  return {
    id: r.id,
    saleNumber: r.sale_number,
    documentType: docType,
    creditKind: inferredCambio ? "cambio" : "devolucion",
    relatedSaleId: r.related_sale_id || meta?.relatedSaleId || undefined,
    relatedSaleNumber:
      r.related_sale_number ||
      meta?.relatedSaleNumber ||
      refMatch?.[1]?.trim() ||
      undefined,
    restockReturnedItems:
      r.restock_returned_items !== undefined &&
      r.restock_returned_items !== null
        ? Boolean(r.restock_returned_items)
        : true,
    clientId: r.client_id || meta?.clientId || undefined,
    clientName: r.client_name || "Consumidor Final",
    clientPhone: r.client_phone || "",
    deliveryStatus,
    deliveries,
    paymentMethod,
    paymentStatus,
    paidAmount,
    payments,
    items,
    marginPercentage: Number(r.margin_percentage || 35),
    discountPercentage: Number(r.discount_percentage || 0),
    includeTax: Boolean(r.include_tax),
    taxRate: Number(r.tax_rate || 21),
    subtotal: Number(r.subtotal || 0),
    total,
    notes: rawNotes,
    createdAt: r.created_at || new Date().toISOString(),
  };
};

const mapSaleToRow = (
  userId: string,
  sale: CounterSale,
  includeExtendedColumns = true,
) => {
  let notesStr = (sale.notes || "").trim();
  const paidAmt = getSalePaidAmount(sale);
  const payStatus = computeSalePaymentStatus(sale);
  const payMethod: StockPaymentMethod = sale.paymentMethod || "efectivo";
  const delStatus = computeSaleDeliveryStatus(sale);

  if (!includeExtendedColumns) {
    if (
      sale.relatedSaleNumber &&
      !notesStr.includes(sale.relatedSaleNumber)
    ) {
      notesStr = `[Ref: ${sale.relatedSaleNumber}] ${notesStr}`.trim();
    }
    if (sale.creditKind === "cambio" && !notesStr.includes("[CAMBIO]")) {
      notesStr = `[CAMBIO] ${notesStr}`.trim();
    }
    const metaPayload = {
      clientId: sale.clientId || undefined,
      creditKind: sale.creditKind || undefined,
      relatedSaleId: sale.relatedSaleId || undefined,
      relatedSaleNumber: sale.relatedSaleNumber || undefined,
      deliveryStatus: delStatus,
      deliveries: Array.isArray(sale.deliveries) ? sale.deliveries : [],
      paymentMethod: payMethod,
      paymentStatus: payStatus,
      paidAmount: paidAmt,
      payments: Array.isArray(sale.payments) ? sale.payments : [],
    };
    notesStr = `${notesStr}\n${META_MARKER_PREFIX}${JSON.stringify(metaPayload)}${META_MARKER_SUFFIX}`.trim();
  }
  const baseRow: Record<string, any> = {
    id: sale.id,
    user_id: userId,
    sale_number: sale.saleNumber,
    client_name: sale.clientName,
    client_phone: sale.clientPhone || "",
    items: sale.items,
    margin_percentage: Number(sale.marginPercentage || 0),
    discount_percentage: Number(sale.discountPercentage || 0),
    include_tax: Boolean(sale.includeTax),
    tax_rate: Number(sale.taxRate || 0),
    subtotal: Number(sale.subtotal || 0),
    total: Number(sale.total || 0),
    notes: notesStr,
    created_at: sale.createdAt || new Date().toISOString(),
  };
  if (includeExtendedColumns) {
    baseRow.document_type = resolveCounterDocumentType(sale);
    baseRow.credit_kind = sale.creditKind || "devolucion";
    baseRow.related_sale_id = sale.relatedSaleId || null;
    baseRow.related_sale_number = sale.relatedSaleNumber || null;
    baseRow.restock_returned_items =
      sale.restockReturnedItems !== undefined
        ? Boolean(sale.restockReturnedItems)
        : true;
    baseRow.client_id = sale.clientId || null;
    baseRow.delivery_status = delStatus;
    baseRow.deliveries = Array.isArray(sale.deliveries) ? sale.deliveries : [];
    baseRow.payment_method = payMethod;
    baseRow.payment_status = payStatus;
    baseRow.paid_amount = paidAmt;
    baseRow.payments = Array.isArray(sale.payments) ? sale.payments : [];
  }
  return baseRow;
};

export const loadStockSnapshot = async (
  userId?: string,
): Promise<{
  items: StockItem[];
  movements: StockMovement[];
  sales: CounterSale[];
  clients: StockClient[];
  cloudReady: boolean;
  clientsTableMissing: boolean;
}> => {
  const local = readLocalStock(userId);
  if (!isSupabaseConfigured || !userId || userId === "local-user") {
    return { ...local, cloudReady: false, clientsTableMissing: true };
  }

  try {
    const fetchPaged = async (table: string, orderCol: string, asc: boolean) => {
      const pageSize = 1000;
      const rows: any[] = [];
      let from = 0;
      while (true) {
        const { data, error } = await supabase
          .from(table)
          .select("*")
          .eq("user_id", userId)
          .order(orderCol, { ascending: asc })
          .range(from, from + pageSize - 1);
        if (error) return { data: null, error };
        if (!data || data.length === 0) break;
        rows.push(...data);
        if (data.length < pageSize) break;
        from += pageSize;
      }
      return { data: rows, error: null };
    };

    const [itemsRes, movRes, salesRes, clientsRes] = await Promise.all([
      fetchPaged("stock_items", "updated_at", false),
      fetchPaged("stock_movimientos", "created_at", false),
      fetchPaged("ventas_mostrador", "created_at", false),
      fetchPaged("stock_clientes", "name", true),
    ]);

    if (
      isMissingTableError(itemsRes.error) ||
      isMissingTableError(movRes.error) ||
      isMissingTableError(salesRes.error)
    ) {
      return { ...local, cloudReady: false, clientsTableMissing: true };
    }

    if (itemsRes.error || movRes.error || salesRes.error) {
      console.warn(
        "Error cargando stock desde Supabase, usando respaldo local:",
        itemsRes.error || movRes.error || salesRes.error,
      );
      return { ...local, cloudReady: true, clientsTableMissing: Boolean(clientsRes.error && isMissingTableError(clientsRes.error)) };
    }

    const localSalesMap = new Map(local.sales.map((s) => [s.id, s]));
    const localClientsMap = new Map(local.clients.map((c) => [c.id, c]));
    const items = (itemsRes.data || []).map(mapRowToStockItem);
    const movements = (movRes.data || []).map(mapRowToMovement);
    const sales = (salesRes.data || []).map((r: any) => {
      const mapped = mapRowToSale(r);
      const localMatch = localSalesMap.get(mapped.id);
      if (localMatch) {
        const mergedPayments =
          mapped.payments && mapped.payments.length >= (localMatch.payments?.length || 0)
            ? mapped.payments
            : localMatch.payments || [];
        const mergedPaidAmount = Math.max(
          getSalePaidAmount(mapped),
          localMatch.paidAmount ?? 0,
        );
        const mergedPaymentMethod =
          r.payment_method || localMatch.paymentMethod || mapped.paymentMethod;
        return {
          ...mapped,
          clientId: mapped.clientId || localMatch.clientId,
          deliveries:
            mapped.deliveries && mapped.deliveries.length > 0
              ? mapped.deliveries
              : localMatch.deliveries || [],
          creditKind:
            mapped.creditKind === "cambio" || localMatch.creditKind === "cambio"
              ? "cambio"
              : "devolucion",
          deliveryStatus: computeSaleDeliveryStatus({
            items: mapped.items,
            deliveryStatus: mapped.deliveryStatus || localMatch.deliveryStatus,
          }),
          paymentMethod: mergedPaymentMethod,
          payments: mergedPayments,
          paidAmount: Math.min(mapped.total, mergedPaidAmount),
          paymentStatus: computeSalePaymentStatus({
            total: mapped.total,
            paidAmount: Math.min(mapped.total, mergedPaidAmount),
            paymentMethod: mergedPaymentMethod,
            payments: mergedPayments,
            documentType: mapped.documentType,
          }),
        } as CounterSale;
      }
      return mapped;
    });

    const clientsTableMissing = Boolean(
      clientsRes.error && isMissingTableError(clientsRes.error),
    );
    const clients = clientsTableMissing
      ? local.clients
      : (clientsRes.data || []).map((r: any) => {
          const mapped = mapRowToStockClient(r);
          const localMatch = localClientsMap.get(mapped.id);
          return {
            ...mapped,
            useIndividualDiscount:
              mapped.useIndividualDiscount !== undefined
                ? mapped.useIndividualDiscount
                : localMatch?.useIndividualDiscount,
            individualDiscountPercentage:
              mapped.individualDiscountPercentage !== undefined
                ? mapped.individualDiscountPercentage
                : localMatch?.individualDiscountPercentage,
          };
        });

    writeLocalStock(userId, { items, movements, sales, clients });
    return { items, movements, sales, clients, cloudReady: true, clientsTableMissing };
  } catch (e) {
    console.warn("Excepción al cargar stock en nube, usando local:", e);
    return { ...local, cloudReady: false, clientsTableMissing: true };
  }
};

export const syncStockMutationToCloud = async (
  userId: string | undefined,
  params: {
    upsertedItems?: StockItem[];
    deletedItemId?: string;
    newMovements?: StockMovement[];
    newSale?: CounterSale;
    upsertedSale?: CounterSale;
    deletedSaleId?: string;
    upsertedClient?: StockClient;
    deletedClientId?: string;
  },
): Promise<{ cloudSynced: boolean; missingTables: boolean }> => {
  if (!isSupabaseConfigured || !userId || userId === "local-user") {
    return { cloudSynced: false, missingTables: false };
  }

  try {
    if (params.upsertedItems && params.upsertedItems.length > 0) {
      const rows = params.upsertedItems.map((s) => mapStockItemToRow(userId, s));
      const { error } = await supabase
        .from("stock_items")
        .upsert(rows, { onConflict: "id" });
      if (error) {
        if (isMissingTableError(error)) {
          return { cloudSynced: false, missingTables: true };
        }
        console.warn("Error guardando stock_items en nube:", error.message);
      }
    }

    if (params.deletedItemId) {
      const { error } = await supabase
        .from("stock_items")
        .delete()
        .eq("id", params.deletedItemId)
        .eq("user_id", userId);
      if (error && isMissingTableError(error)) {
        return { cloudSynced: false, missingTables: true };
      }
    }

    if (params.newMovements && params.newMovements.length > 0) {
      const rows = params.newMovements.map((m) =>
        mapMovementToRow(userId, m, false),
      );
      const { error } = await supabase.from("stock_movimientos").insert(rows);
      if (error) {
        if (isMissingTableError(error)) {
          return { cloudSynced: false, missingTables: true };
        }
        if (isCheckConstraintError(error)) {
          const fallbackRows = params.newMovements.map((m) =>
            mapMovementToRow(userId, m, true),
          );
          const retry = await supabase
            .from("stock_movimientos")
            .insert(fallbackRows);
          if (retry.error) {
            console.warn(
              "Error guardando stock_movimientos fallback:",
              retry.error.message,
            );
          }
        } else {
          console.warn(
            "Error guardando stock_movimientos en nube:",
            error.message,
          );
        }
      }
    }

    const saleToSave = params.upsertedSale || params.newSale;
    if (saleToSave) {
      const { error } = await supabase
        .from("ventas_mostrador")
        .upsert(mapSaleToRow(userId, saleToSave, true), { onConflict: "id" });
      if (error) {
        if (isMissingTableError(error)) {
          return { cloudSynced: false, missingTables: true };
        }
        if (isMissingColumnError(error)) {
          const retry = await supabase
            .from("ventas_mostrador")
            .upsert(mapSaleToRow(userId, saleToSave, false), {
              onConflict: "id",
            });
          if (retry.error) {
            console.warn(
              "Error guardando ventas_mostrador fallback:",
              retry.error.message,
            );
          }
        } else {
          console.warn(
            "Error guardando ventas_mostrador en nube:",
            error.message,
          );
        }
      }
    }

    if (params.deletedSaleId) {
      const { error } = await supabase
        .from("ventas_mostrador")
        .delete()
        .eq("id", params.deletedSaleId)
        .eq("user_id", userId);
      if (error && isMissingTableError(error)) {
        return { cloudSynced: false, missingTables: true };
      }
    }

    if (params.upsertedClient) {
      const { error } = await supabase
        .from("stock_clientes")
        .upsert(mapStockClientToRow(userId, params.upsertedClient, true), {
          onConflict: "id",
        });
      if (error) {
        if (isMissingColumnError(error)) {
          const retry = await supabase
            .from("stock_clientes")
            .upsert(mapStockClientToRow(userId, params.upsertedClient, false), {
              onConflict: "id",
            });
          if (retry.error && !isMissingTableError(retry.error)) {
            console.warn(
              "Error guardando stock_clientes fallback:",
              retry.error.message,
            );
          }
        } else if (!isMissingTableError(error)) {
          console.warn("Error guardando stock_clientes en nube:", error.message);
        }
      }
    }

    if (params.deletedClientId) {
      const { error } = await supabase
        .from("stock_clientes")
        .delete()
        .eq("id", params.deletedClientId)
        .eq("user_id", userId);
      if (error && !isMissingTableError(error)) {
        console.warn("Error eliminando stock_clientes en nube:", error.message);
      }
    }

    return { cloudSynced: true, missingTables: false };
  } catch (e) {
    console.warn("Fallo de red sincronizando stock:", e);
    return { cloudSynced: false, missingTables: false };
  }
};

export interface StockCatalogRow extends StockItem {
  isCatalogOnly?: boolean;
}

export const buildMergedInventoryRows = (params: {
  stockItems: StockItem[];
  aluminum: AluminumProfile[];
  glasses: Glass[];
  accessories: Accessory[];
  profileLinesMap: Map<string, string[]>;
}): StockCatalogRow[] => {
  const { stockItems, aluminum, glasses, accessories, profileLinesMap } = params;

  const rows: StockCatalogRow[] = (stockItems || []).map((s) => ({
    ...s,
    isCatalogOnly: false,
  }));

  const stockedAluIds = new Set<string>();
  const stockedAluCodes = new Set<string>();
  const stockedGlassIds = new Set<string>();
  const stockedGlassCodes = new Set<string>();
  const stockedAccIds = new Set<string>();
  const stockedAccCodes = new Set<string>();

  (stockItems || []).forEach((s) => {
    const cleanCode = (s.code || "").trim().toUpperCase();
    if (s.category === "aluminum") {
      if (s.itemId) stockedAluIds.add(s.itemId);
      if (cleanCode) stockedAluCodes.add(cleanCode);
    } else if (s.category === "glass") {
      if (s.itemId) stockedGlassIds.add(s.itemId);
      if (cleanCode) stockedGlassCodes.add(cleanCode);
    } else {
      if (s.itemId) stockedAccIds.add(s.itemId);
      if (cleanCode) stockedAccCodes.add(cleanCode);
    }
  });

  (aluminum || []).forEach((p) => {
    const cleanCode = (p.code || "").trim().toUpperCase();
    if (stockedAluIds.has(p.id) || (cleanCode && stockedAluCodes.has(cleanCode))) {
      return;
    }
    const inferredLine = profileLinesMap.get(p.id)?.[0] || "GENERAL";
    rows.push({
      id: `cat_alu_${p.id}`,
      category: "aluminum",
      itemId: p.id,
      code: p.code || "",
      detail: p.detail || "",
      line: normalizeStockLine(inferredLine),
      colorId: "default",
      colorName: "Sin asignar / Natural",
      quantity: 0,
      unit: "barras",
      minStock: 0,
      barLength: normalizeBarLengthMeters(p.barLength),
      weightPerMeter: Number(p.weightPerMeter || 0),
      updatedAt: "",
      isCatalogOnly: true,
    });
  });

  (glasses || []).forEach((g) => {
    const cleanCode = (g.code || "").trim().toUpperCase();
    if (
      stockedGlassIds.has(g.id) ||
      (cleanCode && stockedGlassCodes.has(cleanCode))
    ) {
      return;
    }
    rows.push({
      id: `cat_gls_${g.id}`,
      category: "glass",
      itemId: g.id,
      code: g.code || "",
      detail: g.detail || "",
      line: "",
      colorId: "default",
      colorName: "",
      quantity: 0,
      unit: "m2",
      minStock: 0,
      glassWidth: g.width,
      glassHeight: g.height,
      updatedAt: "",
      isCatalogOnly: true,
    });
  });

  (accessories || []).forEach((a) => {
    const cleanCode = (a.code || "").trim().toUpperCase();
    if (stockedAccIds.has(a.id) || (cleanCode && stockedAccCodes.has(cleanCode))) {
      return;
    }
    rows.push({
      id: `cat_acc_${a.id}`,
      category: "accessory",
      itemId: a.id,
      code: a.code || "",
      detail: a.detail || "",
      line: "",
      colorId: "default",
      colorName: "",
      quantity: 0,
      unit: "un",
      minStock: 0,
      updatedAt: "",
      isCatalogOnly: true,
    });
  });

  return rows;
};

