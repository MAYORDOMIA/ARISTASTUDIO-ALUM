import {
  ProductRecipe,
  AluminumProfile,
  GlobalConfig,
  Treatment,
  Glass,
  Accessory,
  DVHInput,
  RecipeAccessory,
  BlindPanel,
  QuoteItem,
  QuoteItemBreakdown,
  MeasurementModule,
  PocketSlidingConfig,
  RecipeProfile,
} from "../types";
import {
  filterDVHProfiles,
  calculateSalesGrams,
  getDVHExtras,
  extractsDVHThickness,
} from "./dvhHelper";
import { resolveSelectedTapajuntasProfile } from "./tapajuntasHelper";

export const evaluateFormula = (
  formula: string,
  W: number,
  H: number,
  NX: number = 1,
  NY: number = 1,
): number => {
  try {
    const raw = (formula || "").toString().toUpperCase();
    if (!raw) return 0;

    // Handle implicit multiplication for variables e.g. 2W -> 2*W, W2 -> W*2, 2(W) -> 2*(W) handled later
    let preCleaned = raw
      .replace(/([0-9.])([WH])/g, "$1*$2")
      .replace(/([WH])([0-9.])/g, "$1*$2")
      .replace(/([0-9.])(NX)/g, "$1*$2")
      .replace(/(NX)([0-9.])/g, "$1*$2")
      .replace(/([0-9.])(NY)/g, "$1*$2")
      .replace(/(NY)([0-9.])/g, "$1*$2");

    const cleanFormula = preCleaned
      .replace(/W/g, (W || 0).toString())
      .replace(/H/g, (H || 0).toString())
      .replace(/NX/g, (NX || 1).toString())
      .replace(/NY/g, (NY || 1).toString());

    // Sanitización estricta: solo permite números, operadores matemáticos básicos, paréntesis y espacios
    if (!/^[0-9+\-*/().\s]+$/.test(cleanFormula)) {
      console.warn("Caracteres inválidos en la fórmula:", formula);
      return 0;
    }

    // Reparación Profesional: Elimina operadores y paréntesis de apertura incompletos al final (útil al escribir en tiempo real)
    let balanced = cleanFormula.trim();
    while (/[+\-*/(\s]$/.test(balanced)) {
      balanced = balanced.replace(/[+\-*/(\s]+$/, "").trim();
    }
    if (!balanced) return 0;

    // Reparación Profesional: Auto-balanceo de paréntesis
    const openP = (balanced.match(/\(/g) || []).length;
    const closeP = (balanced.match(/\)/g) || []).length;

    if (openP > closeP) {
      balanced += ")".repeat(openP - closeP);
    } else if (closeP > openP) {
      // Si sobran paréntesis de cierre, intentamos limpiar el excedente al final
      // o simplemente invalidamos si es estructuralmente incorrecto
      console.warn("Fórmula con exceso de paréntesis de cierre:", formula);
      return 0;
    }

    // Fix implicit multiplication with optional spaces
    // e.g., "2 (W)" -> "2 * (W)", "(W) (H)" -> "(W) * (H)", "(W) 2" -> "(W) * 2"
    balanced = balanced
      .replace(/\)\s*(?=[0-9(.])/g, ")*")
      .replace(/([0-9.])\s*(?=\()/g, "$1*");

    const result = new Function(`return ${balanced}`)();
    return isFinite(result) ? result : 0;
  } catch (e) {
    // Evitamos usar console.error con el prefijo "Error parsing formula" para no contaminar logs del sistema
    return 0;
  }
};

export const calculateModuleDimensions = (
  mod: { x: number; y: number; width?: number; height?: number; [key: string]: any },
  colRatios: number[],
  rowRatios: number[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  realDeduction: number,
  isManualDim?: boolean,
): { modW: number; modH: number } => {
  let modW = 0;
  let modH = 0;

  if (isManualDim && mod.width && mod.height) {
    modW = mod.width;
    modH = mod.height;
  } else {
    const totalW = colRatios.reduce((a, b) => a + b, 0);
    const totalH = rowRatios.reduce((a, b) => a + b, 0);

    const numCols = colRatios.length;
    const numRows = rowRatios.length;

    const netW = totalW - (numCols > 1 ? (numCols - 1) * realDeduction : 0);
    const netH = totalH - (numRows > 1 ? (numRows - 1) * realDeduction : 0);

    const ratioW = totalW > 0 ? (colRatios[mod.x - minX] || 0) / totalW : 0;
    const ratioH = totalH > 0 ? (rowRatios[mod.y - minY] || 0) / totalH : 0;

    modW = netW * ratioW;
    modH = netH * ratioH;
  }

  return { modW, modH };
};

export interface AssembledMosquiteroSpec {
  mosqW: number;
  mosqH: number;
  hasBaseDiscountsW: boolean;
  hasBaseDiscountsH: boolean;
  hasBaseDiscounts: boolean;
  mosqCount: number;
}

export const isMosquiteroRecipe = (r?: Partial<ProductRecipe> | null): boolean => {
  if (!r) return false;
  if (r.complementCategory && r.complementCategory !== "mosquitero") {
    return false;
  }
  return (
    r.type === "Mosquitero" ||
    r.complementCategory === "mosquitero" ||
    r.complementaryType === "mosquitero" ||
    (r.visualType || "").toLowerCase().includes("mosquitero") ||
    (r.name || "").toLowerCase().includes("mosq")
  );
};

export const isMosquiteroTransomRole = (role?: string): boolean => {
  const r = (role || "").toLowerCase().trim();
  return (
    r === "travesaño" ||
    r === "travesano" ||
    r === "travezaño" ||
    r === "contravidriotravesaño" ||
    r === "contravidriotravesano"
  );
};

export const getBaseRecipeMosquiteroSpec = (
  baseRecipe: ProductRecipe,
  modW: number,
  modH: number,
  leafAlternative: "A" | "B" = "A",
  cols: number = 1,
  rows: number = 1,
): AssembledMosquiteroSpec => {
  const baseMosqProfiles = (baseRecipe.profiles || []).filter((rp) => {
    if (rp.alternative && rp.alternative !== (leafAlternative || "A")) {
      return false;
    }
    const role = (rp.role || "").toLowerCase();
    return (
      role.includes("mosquitero") ||
      rp.profileId === baseRecipe.mosquiteroProfileId
    );
  });

  const horizProfiles = baseMosqProfiles.filter((rp) => {
    const f = (rp.formula || "").toUpperCase();
    const role = (rp.role || "").toLowerCase();
    if (f.includes("W") && !f.includes("H")) return true;
    return (
      !f.includes("H") &&
      (role.includes("horiz") ||
        role.includes("cabezal") ||
        role.includes("zocalo") ||
        role.includes("zócalo") ||
        role.includes("umbral") ||
        role.includes("dintel") ||
        role.includes("ancho"))
    );
  });

  const vertProfiles = baseMosqProfiles.filter((rp) => {
    const f = (rp.formula || "").toUpperCase();
    const role = (rp.role || "").toLowerCase();
    if (f.includes("H") && !f.includes("W")) return true;
    return (
      !f.includes("W") &&
      (role.includes("vert") ||
        role.includes("jamba") ||
        role.includes("lateral") ||
        role.includes("parante") ||
        role.includes("alto"))
    );
  });

  const visualTypeLower = (baseRecipe.visualType || "").toLowerCase();
  let numLeaves = baseRecipe.leaves || 1;
  if (!baseRecipe.leaves) {
    if (
      visualTypeLower.includes("sliding_3") ||
      visualTypeLower.includes("corrediza_3") ||
      visualTypeLower.includes("triple") ||
      visualTypeLower.includes("3h")
    ) {
      numLeaves = 3;
    } else if (
      visualTypeLower.includes("sliding_4") ||
      visualTypeLower.includes("corrediza_4") ||
      visualTypeLower.includes("four") ||
      visualTypeLower.includes("4h")
    ) {
      numLeaves = 4;
    } else if (
      visualTypeLower.includes("sliding") ||
      visualTypeLower.includes("corrediza")
    ) {
      numLeaves = 2;
    } else if (
      visualTypeLower.includes("double") ||
      visualTypeLower.includes("doble") ||
      visualTypeLower.includes("2h")
    ) {
      numLeaves = 2;
    }
  }

  const hasBaseDiscountsW = Boolean(
    baseRecipe.mosquiteroFormulaW?.trim() || horizProfiles.length > 0,
  );
  const hasBaseDiscountsH = Boolean(
    baseRecipe.mosquiteroFormulaH?.trim() || vertProfiles.length > 0,
  );

  let mosqW =
    visualTypeLower.includes("sliding") || numLeaves > 1
      ? modW / Math.max(1, numLeaves)
      : modW;
  if (baseRecipe.mosquiteroFormulaW?.trim()) {
    mosqW = evaluateFormula(
      baseRecipe.mosquiteroFormulaW,
      modW,
      modH,
      cols,
      rows,
    );
  } else if (horizProfiles.length > 0) {
    mosqW = evaluateFormula(horizProfiles[0].formula, modW, modH, cols, rows);
  }

  let mosqH = modH;
  if (baseRecipe.mosquiteroFormulaH?.trim()) {
    mosqH = evaluateFormula(
      baseRecipe.mosquiteroFormulaH,
      modW,
      modH,
      cols,
      rows,
    );
  } else if (vertProfiles.length > 0) {
    mosqH = evaluateFormula(vertProfiles[0].formula, modW, modH, cols, rows);
  }

  const totalHorizQty = horizProfiles.reduce(
    (sum, rp) => sum + Number(rp.quantity || 0),
    0,
  );
  const totalVertQty = vertProfiles.reduce(
    (sum, rp) => sum + Number(rp.quantity || 0),
    0,
  );
  const maxAxisQty = Math.max(totalHorizQty, totalVertQty);
  const mosqCount = maxAxisQty >= 4 ? Math.max(1, Math.round(maxAxisQty / 2)) : 1;

  return {
    mosqW: Math.max(0, mosqW),
    mosqH: Math.max(0, mosqH),
    hasBaseDiscountsW,
    hasBaseDiscountsH,
    hasBaseDiscounts: hasBaseDiscountsW || hasBaseDiscountsH,
    mosqCount,
  };
};

export const roundPocketMm = (val: number): number => {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10) / 10;
};

export const formatPocketMm = (val: number): string => {
  const r = roundPocketMm(val);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

export interface PocketSlidingSpecs {
  active: boolean;
  vanoW: number;
  numLeaves: number;
  frameJambMm: number;
  leftEnabled: boolean;
  rightEnabled: boolean;
  leftOverlapMm: number;
  rightOverlapMm: number;
  leftPocketLeaves: 1 | 2;
  rightPocketLeaves: 1 | 2;
  eliminatedJambsCount: number;
  recoveredJambMm: number;
  totalWallOverlapMm: number;
  totalAdditionMm: number;
  deltaPerLeafMm: number;
  singleLeafExtensionMm: number;
  leftPocketWidthMm: number;
  rightPocketWidthMm: number;
  totalFrameExtensionMm: number;
  frameExtendedW: number;
  coveredWidthMm: number;
  standardBarLengthMm: number;
  maxFrameCutMm: number;
  exceedsBarLength: boolean;
}

export const getSlidingLeavesCount = (recipe?: Partial<ProductRecipe>): number => {
  if (!recipe) return 1;
  if (recipe.leaves && Number(recipe.leaves) > 0) return Number(recipe.leaves);
  const vt = (recipe.visualType || "").toLowerCase();
  const text = `${recipe.name || ""} ${recipe.type || ""} ${vt}`.toLowerCase();
  if (vt.includes("sliding_6") || vt.includes("corrediza_6") || text.includes("6h") || text.includes("6 hojas")) return 6;
  if (vt.includes("sliding_4") || vt.includes("corrediza_4") || text.includes("4h") || text.includes("4 hojas") || vt.includes("four")) return 4;
  if (vt.includes("sliding_3") || vt.includes("corrediza_3") || text.includes("3h") || text.includes("3 hojas") || vt.includes("triple")) return 3;
  if (vt.includes("sliding_1") || vt.includes("corrediza_1") || text.includes("1h") || text.includes("1 hoja")) return 1;
  if (vt.includes("guillotin") || text.includes("guillotin")) return 2;
  if (vt.includes("sliding") || vt.includes("corrediz")) return 2;
  if (vt.includes("double") || vt.includes("doble") || text.includes("2h")) return 2;
  return 1;
};

export const isSlidingPocketCompatibleRecipe = (recipe?: Partial<ProductRecipe>): boolean => {
  if (!recipe) return false;
  if (isMosquiteroRecipe(recipe)) return false;
  const vt = (recipe.visualType || "").toLowerCase();
  const name = (recipe.name || "").toLowerCase();
  const type = (recipe.type || "").toLowerCase();
  if (vt.includes("guillotin") || name.includes("guillotin")) return false;
  if (vt === "mampara_vidrio_corrediza") return false;
  const isSliding =
    vt.includes("sliding") ||
    vt.includes("corrediz") ||
    type.includes("corrediz") ||
    name.includes("corrediz");
  if (!isSliding) return false;
  return getSlidingLeavesCount(recipe) >= 1;
};

export const isPocketEliminableFrameJamb = (
  rp: { role?: string; formula?: string; profileId?: string },
): boolean => {
  const role = (rp.role || "").toLowerCase();
  const formula = (rp.formula || "").toUpperCase();
  const usesH = formula.includes("H");
  const usesW = formula.includes("W");
  if (!usesH || usesW) return false;
  if (
    role.includes("hoja") ||
    role.includes("parante") ||
    role.includes("cruce") ||
    role.includes("encuentro") ||
    role.includes("zoc") ||
    role.includes("zócalo") ||
    role.includes("zocalo") ||
    role.includes("cabe") ||
    role.includes("dintel") ||
    role.includes("umbra") ||
    role.includes("contra") ||
    role.includes("mosq") ||
    role.includes("trave")
  ) {
    return false;
  }
  return (
    role.includes("jamba") ||
    role.includes("lateral") ||
    role.includes("marco") ||
    role.includes("premarco")
  );
};

export const isPocketHorizontalFrameRail = (
  rp: { role?: string; formula?: string },
): boolean => {
  const role = (rp.role || "").toLowerCase();
  const formula = (rp.formula || "").toUpperCase();
  if (!formula.includes("W")) return false;
  if (
    role.includes("hoja") ||
    role.includes("zoc") ||
    role.includes("zócalo") ||
    role.includes("zocalo") ||
    role.includes("contra") ||
    role.includes("mosq") ||
    role.includes("encuentro") ||
    role.includes("cruce") ||
    role.includes("parante") ||
    role.includes("trave")
  ) {
    return false;
  }
  return (
    role.includes("marco") ||
    role.includes("premarco") ||
    role.includes("dintel") ||
    role.includes("umbral") ||
    role.includes("superior") ||
    role.includes("inferior") ||
    role.includes("riel") ||
    role.includes("guia") ||
    role.includes("guía")
  );
};

export const isPocketHorizontalLeafProfile = (
  rp: { role?: string; formula?: string },
): boolean => {
  const role = (rp.role || "").toLowerCase();
  const formula = (rp.formula || "").toUpperCase();
  if (!formula.includes("W")) return false;
  if (isPocketHorizontalFrameRail(rp)) return false;
  return (
    role.includes("zoc") ||
    role.includes("zócalo") ||
    role.includes("zocalo") ||
    role.includes("cabezal") ||
    role.includes("hoja") ||
    role.includes("contra") ||
    role.includes("mosq") ||
    role.includes("trave")
  );
};

export const detectRecipeFrameJambMm = (
  recipe?: Partial<ProductRecipe>,
): number => {
  const raw = recipe?.jamba_1_lado_mm ?? recipe?.jamba1LadoMm ?? 0;
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 0) {
    return roundPocketMm(parsed);
  }
  return 0;
};

export const resolvePocketSlidingSpecs = (
  recipe: Partial<ProductRecipe> | undefined,
  vanoW: number,
  modH: number,
  pocketSliding?: PocketSlidingConfig,
  profiles: AluminumProfile[] = [],
  effectiveAlt?: "A" | "B",
): PocketSlidingSpecs => {
  const numLeaves = Math.max(1, getSlidingLeavesCount(recipe));
  const safeVanoW = roundPocketMm(Math.max(0, Number(vanoW || 0)));
  const frameJambMm = detectRecipeFrameJambMm(recipe);

  // Detectar largo estándar de barra en mm para umbrales/dinteles de la línea
  const frameRailRps = (recipe?.profiles || []).filter((rp) => {
    if (effectiveAlt && rp.alternative && rp.alternative !== effectiveAlt) return false;
    return isPocketHorizontalFrameRail(rp);
  });
  let standardBarLengthMm = 6000;
  if (frameRailRps.length > 0 && profiles.length > 0) {
    const detectedBars = frameRailRps
      .map((rp) => {
        const p = profiles.find((prof) => prof.id === rp.profileId);
        if (!p || !p.barLength) return 0;
        const bl = Number(p.barLength);
        return bl > 100 ? bl : bl * 1000;
      })
      .filter((b) => b > 0);
    if (detectedBars.length > 0) {
      standardBarLengthMm = Math.min(...detectedBars);
    }
  }

  if (
    !pocketSliding?.enabled ||
    !isSlidingPocketCompatibleRecipe(recipe) ||
    (!pocketSliding.leftEnabled && !pocketSliding.rightEnabled)
  ) {
    return {
      active: false,
      vanoW: safeVanoW,
      numLeaves,
      frameJambMm,
      leftEnabled: false,
      rightEnabled: false,
      leftOverlapMm: 0,
      rightOverlapMm: 0,
      leftPocketLeaves: 1,
      rightPocketLeaves: 1,
      eliminatedJambsCount: 0,
      recoveredJambMm: 0,
      totalWallOverlapMm: 0,
      totalAdditionMm: 0,
      deltaPerLeafMm: 0,
      singleLeafExtensionMm: roundPocketMm(safeVanoW / numLeaves),
      leftPocketWidthMm: 0,
      rightPocketWidthMm: 0,
      totalFrameExtensionMm: 0,
      frameExtendedW: safeVanoW,
      coveredWidthMm: safeVanoW,
      standardBarLengthMm,
      maxFrameCutMm: safeVanoW,
      exceedsBarLength: false,
    };
  }

  const leftEnabled = Boolean(pocketSliding.leftEnabled);
  const rightEnabled = Boolean(pocketSliding.rightEnabled);
  const leftOverlapMm = leftEnabled
    ? roundPocketMm(Math.max(0, Number(pocketSliding.leftOverlapMm || 0)))
    : 0;
  const rightOverlapMm = rightEnabled
    ? roundPocketMm(Math.max(0, Number(pocketSliding.rightOverlapMm || 0)))
    : 0;
  const leftPocketLeaves: 1 | 2 = pocketSliding.leftPocketLeaves === 2 ? 2 : 1;
  const rightPocketLeaves: 1 | 2 = pocketSliding.rightPocketLeaves === 2 ? 2 : 1;

  const activePocketSidesCount = (leftEnabled ? 1 : 0) + (rightEnabled ? 1 : 0);
  const recupIzq = leftEnabled ? frameJambMm + leftOverlapMm : 0;
  const recupDer = rightEnabled ? frameJambMm + rightOverlapMm : 0;
  const recoveredJambMm = roundPocketMm(activePocketSidesCount * frameJambMm);
  const totalWallOverlapMm = roundPocketMm(leftOverlapMm + rightOverlapMm);
  const totalAdditionMm = roundPocketMm(recupIzq + recupDer);
  const deltaPerLeafMm = roundPocketMm(totalAdditionMm / numLeaves);

  // Ancho estándar del zócalo/cabezal (o hoja horizontal) de la receta para estimar extensión del riel en bolsillo
  let zocaloStandardMm = safeVanoW / numLeaves;
  const zocaloRp =
    (recipe?.profiles || []).find((rp) => {
      if (effectiveAlt && rp.alternative && rp.alternative !== effectiveAlt) return false;
      const role = (rp.role || "").toLowerCase();
      return (
        (role.includes("zoc") || role.includes("zócalo") || role.includes("zocalo") || role.includes("cabezal")) &&
        !isPocketHorizontalFrameRail(rp) &&
        (rp.formula || "").toUpperCase().includes("W")
      );
    }) ||
    (recipe?.profiles || []).find((rp) => {
      if (effectiveAlt && rp.alternative && rp.alternative !== effectiveAlt) return false;
      const role = (rp.role || "").toLowerCase();
      return (
        isPocketHorizontalLeafProfile(rp) &&
        !role.includes("contra") &&
        !role.includes("mosq") &&
        !role.includes("trave")
      );
    });
  if (zocaloRp) {
    const evaluated = evaluateFormula(zocaloRp.formula, safeVanoW, modH, 1, 1);
    if (evaluated > 0) zocaloStandardMm = evaluated;
  }

  const singleLeafExtensionMm = roundPocketMm(Math.max(0, zocaloStandardMm + deltaPerLeafMm));
  const leftPocketWidthMm = leftEnabled
    ? roundPocketMm(singleLeafExtensionMm * leftPocketLeaves)
    : 0;
  const rightPocketWidthMm = rightEnabled
    ? roundPocketMm(singleLeafExtensionMm * rightPocketLeaves)
    : 0;
  const totalFrameExtensionMm = roundPocketMm(leftPocketWidthMm + rightPocketWidthMm);
  const frameExtendedW = roundPocketMm(safeVanoW + totalFrameExtensionMm);

  let maxFrameCutMm = frameExtendedW;
  if (frameRailRps.length > 0) {
    const cuts = frameRailRps.map((rp) =>
      roundPocketMm(evaluateFormula(rp.formula, safeVanoW, modH, 1, 1) + totalFrameExtensionMm),
    );
    maxFrameCutMm = Math.max(...cuts, 0);
  }
  const exceedsBarLength = maxFrameCutMm > standardBarLengthMm;

  return {
    active: true,
    vanoW: safeVanoW,
    numLeaves,
    frameJambMm,
    leftEnabled,
    rightEnabled,
    leftOverlapMm,
    rightOverlapMm,
    leftPocketLeaves,
    rightPocketLeaves,
    eliminatedJambsCount: activePocketSidesCount,
    recoveredJambMm,
    totalWallOverlapMm,
    totalAdditionMm,
    deltaPerLeafMm,
    singleLeafExtensionMm,
    leftPocketWidthMm,
    rightPocketWidthMm,
    totalFrameExtensionMm,
    frameExtendedW,
    coveredWidthMm: roundPocketMm(safeVanoW + totalWallOverlapMm),
    standardBarLengthMm,
    maxFrameCutMm,
    exceedsBarLength,
  };
};

// Las jambas verticales NUNCA se eliminan en el sistema bolsillo: permanecen en ambos extremos dentro del muro
export const createPocketJambQtyResolver = (_specs: PocketSlidingSpecs) => {
  return (_rp: { role?: string; formula?: string; profileId?: string }, rawQty: number): number => {
    return Number(rawQty || 0);
  };
};

export const isCentralStileRoleOrDetail = (
  role?: string,
  detail?: string,
): boolean => {
  const r = (role || "").toLowerCase();
  const d = (detail || "").toLowerCase();
  if (
    r.includes("marco") ||
    r.includes("jamba") ||
    r.includes("dintel") ||
    r.includes("umbral") ||
    r.includes("zoc") ||
    r.includes("zócalo") ||
    r.includes("zocalo") ||
    r.includes("cabezal") ||
    r.includes("contra") ||
    r.includes("tapa")
  ) {
    return false;
  }
  const combined = `${r} ${d}`;
  return (
    combined.includes("parante central") ||
    combined.includes("central") ||
    combined.includes("cruce") ||
    combined.includes("encuentro")
  );
};

export const resolvePocketProfileDefinition = (
  rp: { profileId: string; role?: string; formula?: string; alternative?: "A" | "B" },
  specs: PocketSlidingSpecs,
  recipe: Partial<ProductRecipe> | undefined,
  profiles: AluminumProfile[],
  effectiveAlt?: "A" | "B",
): AluminumProfile | undefined => {
  const baseProf = profiles.find((p) => p.id === rp.profileId);
  if (!specs.active || specs.numLeaves !== 1) return baseProf;
  if (!isCentralStileRoleOrDetail(rp.role, baseProf?.detail)) return baseProf;

  const recipeMatchRp = (recipe?.profiles || []).find((cand) => {
    if (effectiveAlt && cand.alternative && cand.alternative !== effectiveAlt) return false;
    const cRole = (cand.role || "").toLowerCase();
    const cProf = profiles.find((p) => p.id === cand.profileId);
    if (isCentralStileRoleOrDetail(cand.role, cProf?.detail)) return false;
    if (
      cRole.includes("marco") ||
      cRole.includes("jamba") ||
      cRole.includes("dintel") ||
      cRole.includes("umbral") ||
      cRole.includes("zoc") ||
      cRole.includes("zócalo") ||
      cRole.includes("zocalo") ||
      cRole.includes("cabezal") ||
      cRole.includes("contra") ||
      cRole.includes("tapa")
    ) {
      return false;
    }
    const cDetail = (cProf?.detail || "").toLowerCase();
    return (
      Boolean(cProf) &&
      (cRole.includes("lateral") ||
        cRole.includes("parante") ||
        cRole.includes("hoja") ||
        cDetail.includes("parante lateral") ||
        cDetail.includes("lateral"))
    );
  });
  if (recipeMatchRp) {
    const found = profiles.find((p) => p.id === recipeMatchRp.profileId);
    if (found) return found;
  }

  const normalizeText = (val: string) =>
    val
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const lineTokens = normalizeText(recipe?.line || "")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !["linea", "aluar", "serie", "sistema"].includes(t));
  const baseCodePrefix = normalizeText(baseProf?.code || "").slice(0, 2);

  const isLateralCandidate = (p: AluminumProfile, strictParante: boolean) => {
    const d = normalizeText(p.detail || "");
    const excluded =
      d.includes("central") ||
      d.includes("cruce") ||
      d.includes("encuentro") ||
      d.includes("marco") ||
      d.includes("jamba");
    if (excluded) return false;
    if (strictParante) {
      return d.includes("parante lateral") || (d.includes("parante") && d.includes("lateral"));
    }
    return d.includes("hoja") && d.includes("lateral");
  };

  const scoreLineAffinity = (p: AluminumProfile) => {
    const combined = normalizeText(`${p.detail || ""} ${p.code || ""}`);
    let score = 0;
    for (const token of lineTokens) {
      if (combined.includes(token)) score += 2;
    }
    if (baseCodePrefix && normalizeText(p.code || "").startsWith(baseCodePrefix)) {
      score += 1;
    }
    return score;
  };

  const pickBestCandidate = (candidates: AluminumProfile[]) => {
    if (candidates.length === 0) return undefined;
    if (lineTokens.length === 0 && !baseCodePrefix) return candidates[0];
    const ranked = [...candidates].sort((a, b) => scoreLineAffinity(b) - scoreLineAffinity(a));
    return scoreLineAffinity(ranked[0]) > 0 ? ranked[0] : candidates[0];
  };

  const catalogMatch =
    pickBestCandidate(profiles.filter((p) => isLateralCandidate(p, true))) ||
    pickBestCandidate(profiles.filter((p) => isLateralCandidate(p, false)));

  return catalogMatch || baseProf;
};

export const evaluatePocketProfileCut = (
  rp: { role?: string; formula?: string },
  specs: PocketSlidingSpecs,
  modH: number,
  cols: number = 1,
  rows: number = 1,
): number => {
  const formula = rp.formula || "";
  const standardCut = evaluateFormula(formula, specs.vanoW, modH, cols, rows);
  if (!specs.active) return standardCut;
  if (!formula.toUpperCase().includes("W")) return roundPocketMm(standardCut);
  if (isPocketHorizontalFrameRail(rp)) {
    return roundPocketMm(standardCut + specs.totalFrameExtensionMm);
  }
  if (isPocketHorizontalLeafProfile(rp)) {
    return roundPocketMm(standardCut + specs.deltaPerLeafMm);
  }
  return roundPocketMm(standardCut);
};

export const resolvePocketAccessoryBaseWidth = (
  accDetailOrCode: string,
  formula: string | undefined,
  vanoW: number,
  specs: PocketSlidingSpecs,
): number => {
  if (!specs.active || !formula || !formula.toUpperCase().includes("W")) return vanoW;
  const lower = accDetailOrCode.toLowerCase();
  if (
    lower.includes("marco") ||
    lower.includes("riel") ||
    lower.includes("dintel") ||
    lower.includes("umbral") ||
    lower.includes("guia") ||
    lower.includes("guía")
  ) {
    return specs.frameExtendedW;
  }
  return roundPocketMm(vanoW + specs.totalAdditionMm);
};

export const computePocketLeafPreviewMetrics = (
  recipe: Partial<ProductRecipe> | undefined,
  vanoW: number,
  modH: number,
  pocketSliding: PocketSlidingConfig | undefined,
  profiles: AluminumProfile[] = [],
  effectiveAlt?: "A" | "B",
  isDVH: boolean = false,
) => {
  const specs = resolvePocketSlidingSpecs(recipe, vanoW, modH, pocketSliding, profiles, effectiveAlt);
  const zocaloRp =
    (recipe?.profiles || []).find((rp) => {
      if (effectiveAlt && rp.alternative && rp.alternative !== effectiveAlt) return false;
      const role = (rp.role || "").toLowerCase();
      return (
        (role.includes("zoc") || role.includes("zócalo") || role.includes("zocalo") || role.includes("cabezal")) &&
        !isPocketHorizontalFrameRail(rp) &&
        (rp.formula || "").toUpperCase().includes("W")
      );
    }) ||
    (recipe?.profiles || []).find((rp) => {
      if (effectiveAlt && rp.alternative && rp.alternative !== effectiveAlt) return false;
      const role = (rp.role || "").toLowerCase();
      return (
        isPocketHorizontalLeafProfile(rp) &&
        !role.includes("contra") &&
        !role.includes("mosq") &&
        !role.includes("trave")
      );
    });
  const zocaloStandardMm = roundPocketMm(
    zocaloRp
      ? evaluateFormula(zocaloRp.formula, specs.vanoW, modH, 1, 1)
      : specs.vanoW / specs.numLeaves,
  );
  const zocaloFinalMm = roundPocketMm(zocaloStandardMm + specs.deltaPerLeafMm);

  const adjustedW = specs.vanoW - Number(recipe?.glassDeductionW || 0);
  const adjustedH = modH - Number(recipe?.glassDeductionH || 0);
  const leafBaseW = specs.numLeaves > 1 ? adjustedW / specs.numLeaves : adjustedW;
  const glassFormulaW =
    isDVH && recipe?.dvhFormulaW ? recipe.dvhFormulaW : recipe?.glassFormulaW || "W";
  const glassStandardW = roundPocketMm(evaluateFormula(glassFormulaW, leafBaseW, adjustedH, 1, 1));
  const glassFinalW = roundPocketMm(glassStandardW + specs.deltaPerLeafMm);

  return {
    specs,
    zocaloStandardMm,
    zocaloFinalMm,
    glassStandardW,
    glassFinalW,
  };
};

export const evaluateAssembledMosquiteroProfileCut = (
  rp: { formula?: string; role?: string },
  spec: AssembledMosquiteroSpec,
  cols: number = 1,
  rows: number = 1,
): number => {
  const formula = rp.formula || "";
  const formulaUpper = formula.toUpperCase();
  const roleLower = (rp.role || "").toLowerCase();

  const isInternalDivider =
    roleLower.includes("trave") ||
    roleLower.includes("parante") ||
    roleLower.includes("divisor");

  if (!isInternalDivider) {
    if (formulaUpper.includes("W") && !formulaUpper.includes("H")) {
      return spec.hasBaseDiscountsW
        ? spec.mosqW
        : evaluateFormula(formula, spec.mosqW, spec.mosqH, cols, rows);
    }
    if (formulaUpper.includes("H") && !formulaUpper.includes("W")) {
      return spec.hasBaseDiscountsH
        ? spec.mosqH
        : evaluateFormula(formula, spec.mosqW, spec.mosqH, cols, rows);
    }
  }

  return evaluateFormula(formula, spec.mosqW, spec.mosqH, cols, rows);
};

export const getAssembledMosquiteroMeshDimensions = (
  mosqRecipe: ProductRecipe | undefined | null,
  spec: AssembledMosquiteroSpec,
  cols: number = 1,
  rows: number = 1,
): { meshW: number; meshH: number } => {
  if (!mosqRecipe) {
    return {
      meshW: Math.max(0, spec.mosqW),
      meshH: Math.max(0, spec.mosqH),
    };
  }
  const adjW = Math.max(0, spec.mosqW - Number(mosqRecipe.glassDeductionW || 0));
  const adjH = Math.max(0, spec.mosqH - Number(mosqRecipe.glassDeductionH || 0));
  const meshW = Math.max(
    0,
    evaluateFormula(mosqRecipe.glassFormulaW || "W", adjW, adjH, cols, rows),
  );
  const meshH = Math.max(
    0,
    evaluateFormula(mosqRecipe.glassFormulaH || "H", adjW, adjH, cols, rows),
  );
  return { meshW, meshH };
};

export const calculateCompositePrice = (
  item: QuoteItem,
  recipes: ProductRecipe[],
  profiles: AluminumProfile[],
  config: GlobalConfig,
  treatment: Treatment,
  glasses: Glass[],
  accessories: Accessory[],
  dvhInputs: DVHInput[],
  blindPanels: BlindPanel[],
  glazingBeadStylePreference: "Recto" | "Curvo" = "Recto",
): {
  materialCost: number;
  totalAluWeight: number;
  finalPrice: number;
  breakdown: QuoteItemBreakdown;
} => {
  let totalAluCost = 0;
  let totalGlassCost = 0;
  let totalAccCost = 0;
  let totalAluWeight = 0;

  const {
    modules,
    colRatios,
    rowRatios,
    couplingDeduction: baseDeduction,
    isManualDim,
  } = item.composition;

  const cProfile = item.couplingProfileId
    ? profiles.find((p) => p.id === item.couplingProfileId)
    : null;
  const realDeduction = Number(cProfile?.thickness ?? baseDeduction ?? 0);

  const validModules = (modules || []).filter(
    (m) => m && typeof m.x === "number" && typeof m.y === "number",
  );
  let hasHandrail = false;
  let hasMampara = false;

  if (validModules.length === 0) {
    const emptyBreakdown: QuoteItemBreakdown = {
      aluCost: 0,
      glassCost: 0,
      accCost: 0,
      laborCost: 0,
      materialCost: 0,
      totalWeight: 0,
    };
    return {
      materialCost: 0,
      totalAluWeight: 0,
      finalPrice: 0,
      breakdown: emptyBreakdown,
    };
  }

  const minX = Math.min(...validModules.map((m) => m.x));
  const minY = Math.min(...validModules.map((m) => m.y));
  const maxX = Math.max(...validModules.map((m) => m.x));
  const maxY = Math.max(...validModules.map((m) => m.y));
  const isSet = validModules.length > 1;

  validModules.forEach((mod) => {
    const recipe = recipes.find((r) => r.id === mod.recipeId);
    if (!recipe) return;
    if (recipe.type === "Baranda") hasHandrail = true;
    if (recipe.type === "Mampara") hasMampara = true;

    let { modW, modH } = calculateModuleDimensions(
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

    if (item.extras?.mirrorShape === "redondo") {
      modW += 100;
      modH += 100;
    }

    const result = calculateItemPrice(
      recipe,
      recipes,
      modW,
      modH,
      profiles,
      config,
      treatment,
      glasses,
      accessories,
      dvhInputs,
      mod.isDVH,
      mod.glassOuterId,
      mod.glassInnerId,
      mod.dvhCameraId,
      item.extras,
      undefined,
      mod.transoms,
      mod.mullions,
      mod.overriddenAccessories,
      mod.blindPanes,
      mod.blindPaneIds,
      blindPanels,
      isSet,
      mod.slatProfileIds,
      glazingBeadStylePreference,
      mod.handrailProfileId,
      mod.handrailType,
      undefined,
      mod.leafAlternative,
      !!validModules.find((m) => m.x === mod.x - 1 && m.y === mod.y), // isRightModule
      !!validModules.find((m) => m.x === mod.x && m.y === mod.y - 1), // isBottomModule
      item.quotingMode,
      mod.leftHeight,
      mod.rightHeight,
      mod.perLeafConfiguration,
      mod.cols || 1,
      mod.rows || 1,
      mod.mullionProfileId,
      mod.transomProfileId,
      undefined,
      mod.pocketSliding
    );

    totalAluCost += result.aluCost;
    totalGlassCost += result.glassCost;
    totalAccCost += result.accCost;
    totalAluWeight += result.totalAluWeight;
    
    // Si tiene mosquitero y una receta de mosquitero seleccionada
    if (item.extras?.mosquitero && item.extras?.mosquiteroRecipeId && !isMosquiteroRecipe(recipe)) {
      const mosqRecipe = recipes.find(r => r.id === item.extras!.mosquiteroRecipeId);
      if (mosqRecipe) {
        const assembledMosqSpec = getBaseRecipeMosquiteroSpec(
          recipe,
          modW,
          modH,
          mod.leafAlternative || (mod.isDVH ? "B" : "A"),
          mod.cols || 1,
          mod.rows || 1,
        );

        const mosqResult = calculateItemPrice(
          mosqRecipe,
          recipes,
          assembledMosqSpec.mosqW,
          assembledMosqSpec.mosqH,
          profiles,
          config,
          treatment,
          glasses,
          accessories,
          dvhInputs,
          false, // isDVH
          mod.glassOuterId,
          undefined,
          undefined,
          {
            mosquitero: true,
            tapajuntas: false,
            tapajuntasSides: { top: false, bottom: false, left: false, right: false },
          }, // extras
          undefined, // coupling
          [], // transoms
          [], // mullions
          [], // overridden
          [],
          {},
          blindPanels,
          false, // isSet
          {},
          glazingBeadStylePreference,
          undefined,
          undefined,
          undefined,
          mod.leafAlternative || (mod.isDVH ? "B" : "A"),
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          mod.cols || 1,
          mod.rows || 1,
          undefined,
          undefined,
          assembledMosqSpec,
        );

        totalAluCost += mosqResult.aluCost * assembledMosqSpec.mosqCount;
        totalGlassCost += mosqResult.glassCost * assembledMosqSpec.mosqCount;
        totalAccCost += mosqResult.accCost * assembledMosqSpec.mosqCount;
        totalAluWeight += mosqResult.totalAluWeight * assembledMosqSpec.mosqCount;
      }
    }
  });

  const baseAluPrice =
    Number(config.aluminumPricePerKg || 0) + Number(treatment.pricePerKg || 0);

  // Cálculo de Acoples
  if (cProfile && isSet) {
    const pWeight = Number(cProfile.weightPerMeter || 0);
    let totalCouplingMm = 0;
    if (colRatios.length > 1) {
      for (let x = minX; x < maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
          const modL = validModules.find((m) => m.x === x && m.y === y);
          const modR = validModules.find((m) => m.x === x + 1 && m.y === y);
          if (modL && modR) {
            let overlap = 0;
            if (isManualDim && modL.manualOffsetY !== undefined && modR.manualOffsetY !== undefined && modL.height !== undefined && modR.height !== undefined) {
              const y1 = modL.manualOffsetY;
              const h1 = modL.height;
              const y2 = modR.manualOffsetY;
              const h2 = modR.height;
              overlap = Math.max(0, Math.min(y1 + h1, y2 + h2) - Math.max(y1, y2));
            } else {
              const hL = isManualDim && modL.height ? modL.height : Number(rowRatios[y - minY] || 0);
              const hR = isManualDim && modR.height ? modR.height : Number(rowRatios[y - minY] || 0);
              overlap = Math.min(hL, hR);
            }
            totalCouplingMm += overlap;
          }
        }
      }
    }
    if (rowRatios.length > 1) {
      for (let y = minY; y < maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const modT = validModules.find((m) => m.x === x && m.y === y);
          const modB = validModules.find((m) => m.x === x && m.y === y + 1);
          if (modT && modB) {
            let overlap = 0;
            if (isManualDim && modT.manualOffsetX !== undefined && modB.manualOffsetX !== undefined && modT.width !== undefined && modB.width !== undefined) {
              const x1 = modT.manualOffsetX;
              const w1 = modT.width;
              const x2 = modB.manualOffsetX;
              const w2 = modB.width;
              overlap = Math.max(0, Math.min(x1 + w1, x2 + w2) - Math.max(x1, x2));
            } else {
              const wT = isManualDim && modT.width ? modT.width : Number(colRatios[x - minX] || 0);
              const wB = isManualDim && modB.width ? modB.width : Number(colRatios[x - minX] || 0);
              overlap = Math.min(wT, wB);
            }
            totalCouplingMm += overlap;
          }
        }
      }
    }
    const cWeight = (totalCouplingMm / 1000) * pWeight;
    totalAluCost += cWeight * baseAluPrice;
    totalAluWeight += cWeight;
  }

  // Cálculo de Tapajuntas Unificado (Exclusivo desde recetas suplementarias de tapajuntas)
  if (item.extras.tapajuntas && validModules.length > 0) {
    const firstRecipe = recipes.find((r) => r.id === validModules[0].recipeId);
    const { profile: tjProfile, recipe: tjRecipe } =
      resolveSelectedTapajuntasProfile(
        item.extras,
        firstRecipe,
        recipes,
        profiles,
      );

    if (tjProfile) {
      const tjThick = Number(tjProfile.thickness || 30);
      const { top, bottom, left, right } = item.extras.tapajuntasSides;
      let totalTjMm = 0;

      const firstTrapMod = validModules.find((m) => {
        const r = recipes.find((x) => x.id === m.recipeId);
        if (!r) return false;
        return (
          (r.type === "Paño Fijo" || r.name.toLowerCase().includes("paño fijo") || r.name.toLowerCase().includes("pf")) &&
          m.leftHeight !== undefined &&
          m.rightHeight !== undefined &&
          m.leftHeight > 0 &&
          m.rightHeight > 0 &&
          m.leftHeight !== m.rightHeight
        );
      });

      let lh = item.height;
      let rh = item.height;
      let isTrap = false;

      if (isSet) {
        const realDeduction = Number(cProfile?.thickness ?? item.composition.couplingDeduction ?? 0);

        // LHS total height
        let lhsSum = 0;
        let lhsCouplings = 0;
        for (let y = minY; y <= maxY; y++) {
          const mod = validModules.find((m) => m.x === minX && m.y === y);
          if (mod) {
            const r = recipes.find((x) => x.id === mod.recipeId);
            const { modH } = calculateModuleDimensions(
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
            
            const isModTrap = r &&
              (r.type === "Paño Fijo" || r.name.toLowerCase().includes("paño fijo") || r.name.toLowerCase().includes("pf")) &&
              mod.leftHeight !== undefined &&
              mod.rightHeight !== undefined &&
              mod.leftHeight > 0 &&
              mod.rightHeight > 0 &&
              mod.leftHeight !== mod.rightHeight;

            const modLh = isModTrap ? mod.leftHeight! : modH;
            lhsSum += modLh;
            if (y < maxY) {
              const belowMod = validModules.find((m) => m.x === minX && m.y === y + 1);
              if (belowMod) {
                lhsCouplings += realDeduction;
              }
            }
          }
        }
        lh = lhsSum + lhsCouplings;

        // RHS total height
        let rhsSum = 0;
        let rhsCouplings = 0;
        for (let y = minY; y <= maxY; y++) {
          const mod = validModules.find((m) => m.x === maxX && m.y === y);
          if (mod) {
            const r = recipes.find((x) => x.id === mod.recipeId);
            const { modH } = calculateModuleDimensions(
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
            
            const isModTrap = r &&
              (r.type === "Paño Fijo" || r.name.toLowerCase().includes("paño fijo") || r.name.toLowerCase().includes("pf")) &&
              mod.leftHeight !== undefined &&
              mod.rightHeight !== undefined &&
              mod.leftHeight > 0 &&
              mod.rightHeight > 0 &&
              mod.leftHeight !== mod.rightHeight;

            const modRh = isModTrap ? mod.rightHeight! : modH;
            rhsSum += modRh;
            if (y < maxY) {
              const belowMod = validModules.find((m) => m.x === maxX && m.y === y + 1);
              if (belowMod) {
                rhsCouplings += realDeduction;
              }
            }
          }
        }
        rh = rhsSum + rhsCouplings;
        isTrap = !!firstTrapMod;
      } else {
        isTrap = !!firstTrapMod;
        lh = isTrap ? firstTrapMod!.leftHeight! : item.height;
        rh = isTrap ? firstTrapMod!.rightHeight! : item.height;
      }

      const inclinedTJTop = isTrap
        ? Math.sqrt(Math.pow(item.width, 2) + Math.pow(rh - lh, 2))
        : item.width;

      // 1. Perímetro Exterior
      if (top) {
        const baseLen = isTrap ? inclinedTJTop : item.width;
        totalTjMm += baseLen + (left ? tjThick : 0) + (right ? tjThick : 0);
      }
      if (bottom) {
        totalTjMm += item.width + (left ? tjThick : 0) + (right ? tjThick : 0);
      }
      if (left) {
        totalTjMm += lh + (top ? tjThick : 0) + (bottom ? tjThick : 0);
      }
      if (right) {
        totalTjMm += rh + (top ? tjThick : 0) + (bottom ? tjThick : 0);
      }

      // 2. Desniveles Verticales (Solo aplica en conjuntos)
      if (isSet && colRatios.length > 1) {
        for (let x = minX; x < maxX; x++) {
          for (let y = minY; y <= maxY; y++) {
            const mL = validModules.find((m) => m.x === x && m.y === y);
            const mR = validModules.find((m) => m.x === x + 1 && m.y === y);
            if (mL && mR) {
              if (isManualDim && mL.manualOffsetY !== undefined && mR.manualOffsetY !== undefined && mL.height !== undefined && mR.height !== undefined) {
                // El desnivel arriba (diferencia de Ys) y el desnivel abajo (diferencia de Y+Hs)
                const y1 = mL.manualOffsetY;
                const h1 = mL.height;
                const y2 = mR.manualOffsetY;
                const h2 = mR.height;
                // Calculamos cuánto perfil queda descubierto
                totalTjMm += Math.abs(y1 - y2) + Math.abs((y1 + h1) - (y2 + h2));
              } else {
                const hL = isManualDim && mL.height ? mL.height : Number(rowRatios[y - minY] || 0);
                const hR = isManualDim && mR.height ? mR.height : Number(rowRatios[y - minY] || 0);
                totalTjMm += Math.abs(hL - hR);
              }
            }
          }
        }
      }

      // 3. Desniveles Horizontales (Solo aplica en conjuntos)
      if (isSet && rowRatios.length > 1) {
        for (let y = minY; y < maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const mT = validModules.find((m) => m.x === x && m.y === y);
            const mB = validModules.find((m) => m.x === x && m.y === y + 1);
            if (mT && mB) {
              if (isManualDim && mT.manualOffsetX !== undefined && mB.manualOffsetX !== undefined && mT.width !== undefined && mB.width !== undefined) {
                const x1 = mT.manualOffsetX;
                const w1 = mT.width;
                const x2 = mB.manualOffsetX;
                const w2 = mB.width;
                totalTjMm += Math.abs(x1 - x2) + Math.abs((x1 + w1) - (x2 + w2));
              } else {
                const wT = isManualDim && mT.width ? mT.width : Number(colRatios[x - minX] || 0);
                const wB = isManualDim && mB.width ? mB.width : Number(colRatios[x - minX] || 0);
                totalTjMm += Math.abs(wT - wB);
              }
            }
          }
        }
      }

      const tjWeight =
        (totalTjMm / 1000) * Number(tjProfile.weightPerMeter || 0);
      totalAluCost += tjWeight * baseAluPrice;
      totalAluWeight += tjWeight;

      if (tjRecipe?.accessories && tjRecipe.accessories.length > 0) {
        tjRecipe.accessories.forEach((ra) => {
          if (ra.isAlternative) return;
          const acc = accessories.find(
            (a) => a.id === ra.accessoryId || a.code === ra.accessoryId,
          );
          if (!acc) return;
          const uPrice = Number(acc.unitPrice || 0);
          const qty = Number(ra.quantity || 0);
          if (ra.isLinear) {
            const lengthMm = ra.formula
              ? evaluateFormula(ra.formula, item.width, item.height)
              : totalTjMm;
            totalAccCost += uPrice * (lengthMm / 1000) * (qty || 1);
          } else if (ra.isSpaced && ra.spacingMm) {
            const lengthMm = ra.formula
              ? evaluateFormula(ra.formula, item.width, item.height)
              : totalTjMm;
            const count = Math.ceil(lengthMm / ra.spacingMm);
            totalAccCost += uPrice * count * (qty === 0 ? 1 : qty);
          } else {
            totalAccCost += uPrice * qty;
          }
        });
      }
    }
  }

  const aluWasteFactor = 1 + (Number(config.aluminumWastePercentage || 0) / 100);
  totalAluCost *= aluWasteFactor;
  totalAluWeight *= aluWasteFactor;

  const materialCost = totalAluCost + totalGlassCost + totalAccCost;
  const laborCost = materialCost * (Number(config.laborPercentage || 0) / 100);
  const handrailExtraCost = hasHandrail
    ? (materialCost + laborCost) *
      (Number(config.handrailExtraIncrement || 0) / 100)
    : 0;
  const mamparaExtraCost = hasMampara
    ? (materialCost + laborCost) *
      (Number(config.mamparaExtraIncrement || 0) / 100)
    : 0;
  const finalPrice =
    materialCost + laborCost + handrailExtraCost + mamparaExtraCost;

  const breakdown: QuoteItemBreakdown = {
    aluCost: totalAluCost,
    glassCost: totalGlassCost,
    accCost: totalAccCost,
    laborCost: laborCost,
    materialCost: materialCost,
    totalWeight: totalAluWeight,
    handrailExtraCost: handrailExtraCost,
    mamparaExtraCost: mamparaExtraCost,
  };

  return { materialCost, totalAluWeight, finalPrice, breakdown };
};

export const isInclinedGlassModule = (
  recipe?: ProductRecipe | null,
  handrailType?: "recta" | "inclinada",
): boolean => {
  if (!recipe || handrailType !== "inclinada") return false;
  const typeLower = (recipe.type || "").toLowerCase();
  const visualLower = (recipe.visualType || "").toLowerCase();
  const nameLower = (recipe.name || "").toLowerCase();
  return (
    typeLower === "baranda" ||
    typeLower === "mampara" ||
    visualLower.includes("baranda") ||
    visualLower.includes("mampara") ||
    nameLower.includes("baranda") ||
    nameLower.includes("mampara")
  );
};

export const calculateItemPrice = (
  recipe: ProductRecipe,
  recipes: ProductRecipe[],
  width: number,
  height: number,
  profiles: AluminumProfile[],
  config: GlobalConfig,
  treatment: Treatment,
  glasses: Glass[],
  accessories: Accessory[],
  dvhInputs: DVHInput[],
  isDVH: boolean,
  glassOuterId: string,
  glassInnerId?: string,
  dvhCameraId?: string,
  extras?: QuoteItem["extras"],
  coupling?: { profileId?: string; position: string },
  transoms?: { height: number; profileId: string; formula?: string }[],
  mullions?: { x: number; profileId: string; formula?: string }[],
  overriddenAccessories?: RecipeAccessory[],
  blindPanes: number[] = [],
  blindPaneIds: Record<number, string> = {},
  blindPanels: BlindPanel[] = [],
  isSet: boolean = false,
  slatProfileIds: Record<number, string> = {},
  glazingBeadStylePreference: "Recto" | "Curvo" = "Recto",
  handrailProfileId?: string,
  handrailType?: "recta" | "inclinada",
  leafWidths?: number[],
  leafAlternative?: "A" | "B",
  isRightModule?: boolean,
  isBottomModule?: boolean,
  quotingMode?: "Completa" | "Solo Marcos" | "Solo Hojas",
  leftHeight?: number,
  rightHeight?: number,
  perLeafConfiguration?: Record<number, { transoms: { height: number; profileId: string; formula?: string }[]; blindPanes: number[]; blindPaneIds: Record<number, string>; slatProfileIds: Record<number, string>; glassOuterId?: string; isDVH?: boolean; }>,
  cols: number = 1,
  rows: number = 1,
  mullionProfileId?: string,
  transomProfileId?: string,
  assembledMosqSpec?: AssembledMosquiteroSpec,
  pocketSliding?: PocketSlidingConfig
) => {
  // Ajustar la cantidad de filas (NY) si hay travesaños personalizados (especialmente para Piel de Vidrio)
  if (transoms && transoms.length > 0 && recipe.type === "Piel de Vidrio") {
    rows = transoms.length + 1;
  }
  // Ajustar la cantidad de columnas (NX) si hay columnas personalizadas
  if (mullions && mullions.length > 0 && recipe.type === "Piel de Vidrio") {
    cols = mullions.length + 1;
  }

  let totalAluWeight = 0;
  let aluCost = 0;
  let glassCost = 0;
  let accCost = 0;

  const isTrapezoid =
    (recipe.type === "Paño Fijo" ||
     recipe.name.toLowerCase().includes("paño fijo") ||
     recipe.name.toLowerCase().includes("pf") ||
     recipe.id === "vidrio_solo" ||
     recipe.name.toLowerCase().includes("vidrio")) &&
    leftHeight !== undefined &&
    rightHeight !== undefined &&
    leftHeight > 0 &&
    rightHeight > 0 &&
    leftHeight !== rightHeight;

  const inclinedW = isTrapezoid
    ? Math.sqrt(Math.pow(width, 2) + Math.pow(rightHeight! - leftHeight!, 2))
    : width;

  // 1. Calcular espesor total del vidrio para este módulo
  const outerGlassObj = glasses.find((g) => g.id === glassOuterId);
  const innerGlassObj =
    isDVH && glassInnerId ? glasses.find((g) => g.id === glassInnerId) : null;
  const defaultCamInput = dvhInputs.find((i) => i.type === "Cámara") || dvhInputs[0];
  const effectiveCameraId = isDVH ? (dvhCameraId || defaultCamInput?.id) : undefined;
  const dvhCameraObj =
    isDVH && effectiveCameraId ? dvhInputs.find((i) => i.id === effectiveCameraId) : null;

  // Estimación simple del espesor de la cámara (si el nombre contiene mm, o un valor por defecto)
  let cameraThickness = 0;
  if (dvhCameraObj) {
    cameraThickness = dvhCameraObj.thickness || 12; // Default 12mm si no se detecta
    if (!dvhCameraObj.thickness) {
      const match = dvhCameraObj.detail.match(/(\d+)\s*mm/i);
      if (match) cameraThickness = parseInt(match[1]);
    }
  }

  const getGlassThick = (g: Glass | undefined) => {
    if (!g) return 0;
    if (g.thickness) return g.thickness;
    // Intento buscar número + mm en el detalle
    const match = g.detail.match(/(\d+)\s*mm/i);
    if (match) return parseInt(match[1]);
    // Intento buscar en el código
    const matchCode = g.code.match(/(\d+)\s*mm/i);
    if (matchCode) return parseInt(matchCode[1]);
    return 4; // Default
  };

  const calculatedGlassThickness =
    getGlassThick(outerGlassObj) +
    (isDVH ? getGlassThick(innerGlassObj) + cameraThickness : 0);

  const filteredRecipeProfiles = filterDVHProfiles(recipe.profiles || [], isDVH, dvhCameraId, dvhInputs, profiles) as any[];

  const transomTemplate = filteredRecipeProfiles.find(
    (rp) =>
      rp.role === "Travesaño" ||
      (rp.role && rp.role.toLowerCase().includes("trave")),
  );
  const recipeTransomFormula =
    transomTemplate?.formula || recipe.transomFormula || "W";
  const recipeTransomQty = Number(transomTemplate?.quantity || 1);

  const mullionTemplate = filteredRecipeProfiles.find((rp) => {
    const r = (rp.role || "").toLowerCase();
    return (
      r.includes("travesaño") ||
      r.includes("travezaño") ||
      r.includes("trave") ||
      r.includes("parante") ||
      r.includes("columna") ||
      r.includes("montante")
    );
  });
  let recipeMullionFormula = mullionTemplate?.formula || "H";
  if (recipeMullionFormula.includes("W") && !recipeMullionFormula.includes("H")) {
    recipeMullionFormula = recipeMullionFormula.replace(/W/g, "H");
  }
  const recipeMullionQty = Number(mullionTemplate?.quantity || 1);

  // Determine active structural IDs to handle cases where the recipe contains multiple options for columns/transoms
  const recipeMullionIds = filteredRecipeProfiles
    .filter((rp) => {
      const r = (rp.role || "").toLowerCase();
      return (
        r.includes("travesaño") ||
        r.includes("travezaño") ||
        r.includes("trave") ||
        r.includes("parante") ||
        r.includes("columna") ||
        r.includes("montante")
      );
    })
    .map((rp) => rp.profileId);
  if (recipe.defaultTransomProfileId && !recipeMullionIds.includes(recipe.defaultTransomProfileId)) {
    recipeMullionIds.push(recipe.defaultTransomProfileId);
  }

  const activeMullionId =
    mullionProfileId && (recipeMullionIds.includes(mullionProfileId) || profiles.some((p) => p.id === mullionProfileId))
      ? mullionProfileId
      : transomProfileId && (recipeMullionIds.includes(transomProfileId) || profiles.some((p) => p.id === transomProfileId))
        ? transomProfileId
        : recipeMullionIds.length > 0
          ? recipeMullionIds[0]
          : recipe.defaultTransomProfileId || null;

  const recipeTransomIds = filteredRecipeProfiles.filter(rp => (rp.role || "").toLowerCase().includes("travesaño") || (rp.role || "").toLowerCase().includes("travezaño")).map(rp => rp.profileId);
  const activeTransomId = transomProfileId && recipeTransomIds.includes(transomProfileId) ? transomProfileId : (recipeTransomIds.length > 0 ? recipeTransomIds[0] : null);

  const activeProfiles = filteredRecipeProfiles.filter((rp) => {
    const role = (rp.role || "").toLowerCase();
    
    // Filter out unselected structural profiles
    if (activeMullionId && (role.includes("columna") || role.includes("montante") || role.includes("parante"))) {
      if (rp.profileId !== activeMullionId) return false;
    }
    if (activeTransomId && (role.includes("travesaño") || role.includes("travezaño") || role.includes("trave"))) {
      if (rp.profileId !== activeTransomId && rp.profileId !== activeMullionId) return false;
    }

    let p = profiles.find((x) => x.id === rp.profileId);
    
    if (!p) return true;

    // Filtro por alternativa (A = Vidrio Simple, B = DVH)
    const effectiveAlternative = leafAlternative || (isDVH ? "B" : "A");
    if (rp.alternative && rp.alternative !== effectiveAlternative)
      return false;

    // Filtro estricto de Tapajuntas: Siempre se excluyen de la receta base
    // para ser manejados por el cálculo centralizado de perímetro/lados activos.
    const isTJ =
      role.includes("tapa") ||
      String(p.code || "")
        .toUpperCase()
        .includes("TJ") ||
      p.id === recipe.defaultTapajuntasProfileId;
    if (isTJ) return false;

    const isMosq =
      role.includes("mosquitero") || p.id === recipe.mosquiteroProfileId;
    const isMosqRec = Boolean(assembledMosqSpec) || isMosquiteroRecipe(recipe);
    if (!isMosqRec && isMosq && (!extras?.mosquitero || extras?.mosquiteroRecipeId)) return false;
    if (isMosqRec && isMosquiteroTransomRole(rp.role) && (!transoms || transoms.length === 0)) return false;

    if (quotingMode === "Solo Marcos") {
      if (role.includes("hoja") || role.includes("contravidrio") || isMosq) return false;
    } else if (quotingMode === "Solo Hojas") {
      if (role.includes("marco") || role.includes("zócalo") || role.includes("zocalo") || role.includes("acople") || role.includes("columna") || role.includes("viga") || role.includes("encuentro")) return false;
    }

    return true;
  });

  const baseAluPrice =
    Number(config.aluminumPricePerKg || 0) + Number(treatment.pricePerKg || 0);

  let removedColumna = false;
  let removedViga = false;

  let totalPlainHorizontalMarcoQty = 0;
  activeProfiles.forEach((rp) => {
    const roleLower = (rp.role || "").toLowerCase();
    const formulaUpper = (rp.formula || "").toUpperCase();
    const isPlainHorizontalMarco =
      (roleLower.includes("marco") || roleLower.includes("marcos")) &&
      formulaUpper.includes("W") &&
      !formulaUpper.includes("H") &&
      !roleLower.includes("cabe") &&
      !roleLower.includes("dintel") &&
      !roleLower.includes("superior") &&
      !roleLower.includes("sup") &&
      !roleLower.includes("umbra") &&
      !roleLower.includes("inferior") &&
      !roleLower.includes("inf") &&
      !roleLower.includes("zoc") &&
      !roleLower.includes("zócalo") &&
      !roleLower.includes("zocalo");
    if (isPlainHorizontalMarco) {
      totalPlainHorizontalMarcoQty += Number(rp.quantity || 0);
    }
  });

  let processedPlainHorizontalMarcoQty = 0;
  const usedGlazingBeadIds = new Set<string>();
  const effectiveAltForPocket = (leafAlternative || (isDVH ? "B" : "A")) as "A" | "B";
  const pocketSpecs = assembledMosqSpec
    ? resolvePocketSlidingSpecs(undefined, width, height, undefined, profiles, effectiveAltForPocket)
    : resolvePocketSlidingSpecs(recipe, width, height, pocketSliding, profiles, effectiveAltForPocket);
  const resolvePocketQty = createPocketJambQtyResolver(pocketSpecs);

  activeProfiles.forEach((rp) => {
    let profile = resolvePocketProfileDefinition(
      rp,
      pocketSpecs,
      recipe,
      profiles,
      effectiveAltForPocket,
    );
    const profileRole = (rp.role || "").toLowerCase();

    // Lógica de Contravidrio Dinámico
    if (rp.glazingBeadOptions && rp.glazingBeadOptions.length > 0) {
      // ... (code for glazing bead, kept same) ...
      const candidates = profiles.filter((p) =>
        rp.glazingBeadOptions?.includes(p.id),
      );

      // 1. Filtrar por estilo preferido
      let styleMatches = candidates.filter(
        (p) => p.glazingBeadStyle === glazingBeadStylePreference,
      );
      if (styleMatches.length === 0) styleMatches = candidates; // Fallback si no hay del estilo preferido

      // 2. Filtrar por espesor
      const thicknessMatch = styleMatches.find((p) => {
        const min = p.minGlassThickness || 0;
        const max = p.maxGlassThickness || 100;
        return (
          calculatedGlassThickness >= min && calculatedGlassThickness <= max
        );
      });

      if (thicknessMatch) {
        profile = thicknessMatch;
      } else {
        // Si no hay match exacto de espesor, buscar en TODOS los candidatos (ignorando estilo)
        const anyThicknessMatch = candidates.find((p) => {
          const min = p.minGlassThickness || 0;
          const max = p.maxGlassThickness || 100;
          return (
            calculatedGlassThickness >= min && calculatedGlassThickness <= max
          );
        });
        if (anyThicknessMatch) profile = anyThicknessMatch;
      }
    }

    if (profile) {
      let shouldRemove = false;
      const profileRole = (rp.role || "").toLowerCase();
      if (profileRole.includes("contravidrio") || profileRole.includes("contra")) {
        usedGlazingBeadIds.add(profile.id);
      }
      console.log(`[DEBUG] Final verification: isRight=${!!isRightModule}, isBottom=${!!isBottomModule}, ProfileRole: ${profileRole}`);
      
      if (recipe.name.toLowerCase() === "frente integral" || recipe.type === "Piel de Vidrio" || recipe.name.toLowerCase().includes("piel de vidrio")) {
        // Remove 1 'columna' for each right-coupled module
        if (isRightModule && (profileRole.includes("columna") || profileRole.includes("montante")) && !removedColumna) {
          console.log(`[DEBUG] REMOVING: Column for RIGHT coupled module. Profile role: ${profileRole}`);
          shouldRemove = true;
          removedColumna = true;
        } 
        // Remove 1 'viga' or 'travesaño' for each bottom-coupled module
        else if (isBottomModule && (profileRole.includes("viga") || profileRole.includes("travesaño") || profileRole.includes("travezaño")) && !removedViga) {
          console.log(`[DEBUG] REMOVING: Beam/Transom for BOTTOM coupled module. Profile role: ${profileRole}`);
          shouldRemove = true;
          removedViga = true;
        }
      }


      if (!shouldRemove) {
        let weight = 0;
        if (isTrapezoid) {
          const isContravidrio = profileRole === "contravidrio" || profileRole.includes("contra");
          const isVertical =
            profileRole.includes("jamba") ||
            profileRole.includes("lateral") ||
            profileRole.includes("parante") ||
            profileRole.includes("mocheta") ||
            (!profileRole.includes("cabe") && !profileRole.includes("dintel") && !profileRole.includes("umbra") && !profileRole.includes("zoc") && rp.formula.toUpperCase().includes("H") && !rp.formula.toUpperCase().includes("W"));

          const isTopHorizontal =
            profileRole.includes("dintel") ||
            profileRole.includes("cabezal") ||
            profileRole.includes("superior");

          if (isContravidrio) {
            // Contravidrios dinámicos de trapecio: adaptan sus largos
            if (rp.formula.toUpperCase().includes("H") && !rp.formula.toUpperCase().includes("W")) {
              const qtyLeft = Math.ceil(Number(rp.quantity || 0) / 2);
              const qtyRight = Math.floor(Number(rp.quantity || 0) / 2);
              
              const cutLeft = evaluateFormula(rp.formula, width, leftHeight!, cols, rows);
              const cutRight = evaluateFormula(rp.formula, width, rightHeight!, cols, rows);
              
              const weightLeft = ((cutLeft + Number(config.discWidth || 0)) / 1000) * qtyLeft * Number(profile.weightPerMeter || 0);
              const weightRight = ((cutRight + Number(config.discWidth || 0)) / 1000) * qtyRight * Number(profile.weightPerMeter || 0);
              weight = weightLeft + weightRight;
            } else {
              const qtyBottom = Math.ceil(Number(rp.quantity || 0) / 2);
              const qtyTop = Math.floor(Number(rp.quantity || 0) / 2);
              
              const cutBottom = evaluateFormula(rp.formula, width, height, cols, rows);
              const cutTop = evaluateFormula(rp.formula, inclinedW, height, cols, rows);
              
              const weightBottom = ((cutBottom + Number(config.discWidth || 0)) / 1000) * qtyBottom * Number(profile.weightPerMeter || 0);
              const weightTop = ((cutTop + Number(config.discWidth || 0)) / 1000) * qtyTop * Number(profile.weightPerMeter || 0);
              weight = weightBottom + weightTop;
            }
          } else if (isVertical) {
            const qtyLeft = Math.ceil(Number(rp.quantity || 0) / 2);
            const qtyRight = Math.floor(Number(rp.quantity || 0) / 2);
            
            const cutLeft = evaluateFormula(rp.formula, width, leftHeight!, cols, rows);
            const cutRight = evaluateFormula(rp.formula, width, rightHeight!, cols, rows);
            
            const weightLeft = ((cutLeft + Number(config.discWidth || 0)) / 1000) * qtyLeft * Number(profile.weightPerMeter || 0);
            const weightRight = ((cutRight + Number(config.discWidth || 0)) / 1000) * qtyRight * Number(profile.weightPerMeter || 0);
            weight = weightLeft + weightRight;
          } else if (isTopHorizontal) {
            const cutMeasure = evaluateFormula(rp.formula, inclinedW, height, cols, rows);
            weight = ((cutMeasure + Number(config.discWidth || 0)) / 1000) * Number(rp.quantity || 0) * Number(profile.weightPerMeter || 0);
          } else if (
            (profileRole.includes("marco") || profileRole.includes("marcos")) &&
            rp.formula.toUpperCase().includes("W") &&
            !rp.formula.toUpperCase().includes("H") &&
            !profileRole.includes("cabe") &&
            !profileRole.includes("dintel") &&
            !profileRole.includes("superior") &&
            !profileRole.includes("sup") &&
            !profileRole.includes("umbra") &&
            !profileRole.includes("inferior") &&
            !profileRole.includes("inf") &&
            !profileRole.includes("zoc") &&
            !profileRole.includes("zócalo") &&
            !profileRole.includes("zocalo")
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

            const cutBottom = evaluateFormula(rp.formula, width, height, cols, rows);
            const cutTop = evaluateFormula(rp.formula, inclinedW, height, cols, rows);

            const weightBottom = ((cutBottom + Number(config.discWidth || 0)) / 1000) * qtyBottom * Number(profile.weightPerMeter || 0);
            const weightTop = ((cutTop + Number(config.discWidth || 0)) / 1000) * qtyTop * Number(profile.weightPerMeter || 0);
            weight = weightBottom + weightTop;
          } else {
            const cutMeasure = evaluateFormula(rp.formula, width, height, cols, rows);
            weight = ((cutMeasure + Number(config.discWidth || 0)) / 1000) * Number(rp.quantity || 0) * Number(profile.weightPerMeter || 0);
          }
        } else {
          let cutMeasure = assembledMosqSpec
            ? evaluateAssembledMosquiteroProfileCut(rp, assembledMosqSpec, cols, rows)
            : evaluatePocketProfileCut(rp, pocketSpecs, height, cols, rows);
          let finalQty = resolvePocketQty(rp, Number(rp.quantity || 0));

          
          // Lógica automática para Piel de Vidrio: multiplicar cantidades por modulación
          if (recipe.type === "Piel de Vidrio") {
            const hasNX = (rp.formula || "").toUpperCase().includes("NX");
            const hasNY = (rp.formula || "").toUpperCase().includes("NY");
            
            const useManualMullions = mullions && mullions.length > 0;
            const useManualTransoms = transoms && transoms.length > 0;

            if (profileRole.includes("columna") || profileRole.includes("montante")) {
              if (!useManualMullions) {
                finalQty = finalQty * (cols + 1) * (hasNY ? Math.max(1, rows) : 1);
              } else {
                finalQty = finalQty * 2 * (hasNY ? Math.max(1, rows) : 1); // 2 side frames
              }
            } else if (profileRole.includes("travesaño") || profileRole.includes("travezaño")) {
              if (!useManualTransoms) {
                finalQty = finalQty * (rows + 1) * (hasNX ? Math.max(1, cols) : 1);
              } else {
                finalQty = finalQty * 2 * (hasNX ? Math.max(1, cols) : 1); // Top and bottom headers
              }
            }
          }

          weight =
            finalQty > 0 && cutMeasure > 0
              ? ((cutMeasure + Number(config.discWidth || 0)) / 1000) *
                finalQty *
                Number(profile.weightPerMeter || 0)
              : 0;
        }

        totalAluWeight += weight;
      }
    }
  });

  const usedGlazingBeads = profiles.filter((p) => usedGlazingBeadIds.has(p.id));
  if (usedGlazingBeads.length === 0) {
    (recipe.profiles || []).forEach((rp) => {
      const r = (rp.role || "").toLowerCase();
      if (r.includes("contravidrio") || r.includes("contra")) {
        const p = profiles.find((x) => x.id === rp.profileId);
        if (p && !usedGlazingBeads.some((gb) => gb.id === p.id)) {
          usedGlazingBeads.push(p);
        }
      }
    });
  }

  // 2. Travesaños y Contravidrios Extra
  if (transoms && transoms.length > 0) {
    const transomCount = transoms.length;

    // Sumar peso de travesaños adicionales
    transoms.forEach((t) => {
      const pDef = profiles.find((p) => p.id === (activeTransomId || t.profileId));
      let transomCutLen = 0;
      if (pDef) {
        const formula = activeProfiles.find((rp) => rp.profileId === pDef.id)?.formula || "W";
        transomCutLen = evaluateFormula(formula, width, height, cols, rows) + (formula.toUpperCase().includes("W") ? pocketSpecs.deltaPerLeafMm : 0);
        totalAluWeight += ((transomCutLen + Number(config.discWidth || 0)) / 1000) * Number(pDef.weightPerMeter || 0);
      }
      
      // Añadir 2 contravidrios para cada travesaño (uno para cada lado/paño)
      usedGlazingBeads.forEach((gb) => {
        const totalLen = transomCutLen > 0 ? transomCutLen : (evaluateFormula("W", width, height, cols, rows) + pocketSpecs.deltaPerLeafMm);
        totalAluWeight += (((totalLen + Number(config.discWidth || 0)) * 2) / 1000) * Number(gb.weightPerMeter || 0);
      });
    });
  }

  // 3. Columna manual / Parante Vertical (Travesaño vertical) y contravidrios extra
  if (mullions && mullions.length > 0) {
    mullions.forEach((m) => {
      const pDef = profiles.find((p) => p.id === (m.profileId || activeMullionId));
      let mullionCutLen = 0;
      if (pDef) {
        const recipeProf = filteredRecipeProfiles.find((rp) => rp.profileId === pDef.id) || (recipe.profiles || []).find((rp) => rp.profileId === pDef.id);
        let formula = recipeProf?.formula || recipeMullionFormula || "H";
        if (formula.includes("W") && !formula.includes("H")) {
          formula = formula.replace(/W/g, "H");
        }
        mullionCutLen = evaluateFormula(formula, width, height, cols, rows);
        totalAluWeight += ((mullionCutLen + Number(config.discWidth || 0)) / 1000) * Number(pDef.weightPerMeter || 0);
      }

      // Añadir 2 contravidrios verticales para el parante (igual que en el travesaño horizontal)
      usedGlazingBeads.forEach((gb) => {
        const gbRecipeProf = filteredRecipeProfiles.find((rp) => rp.profileId === gb.id) || (recipe.profiles || []).find((rp) => rp.profileId === gb.id);
        let gbFormula = gbRecipeProf?.formula || "H";
        if (gbFormula.includes("W") && !gbFormula.includes("H")) {
          gbFormula = gbFormula.replace(/W/g, "H");
        }
        const totalLen = mullionCutLen > 0 ? mullionCutLen : evaluateFormula(gbFormula, width, height, cols, rows);
        totalAluWeight += (((totalLen + Number(config.discWidth || 0)) * 2) / 1000) * Number(gb.weightPerMeter || 0);
      });
    });
  }

  const getFormulaW = () =>
    isDVH && recipe.dvhFormulaW
      ? recipe.dvhFormulaW
      : recipe.glassFormulaW || "W";
  const getFormulaH = () =>
    isDVH && recipe.dvhFormulaH
      ? recipe.dvhFormulaH
      : recipe.glassFormulaH || "H";
  const adjustedW = width - Number(recipe.glassDeductionW || 0);
  const adjustedH = isTrapezoid
    ? Math.max(leftHeight!, rightHeight!) - Number(recipe.glassDeductionH || 0)
    : height - Number(recipe.glassDeductionH || 0);
  const visualType = (recipe.visualType || "").toLowerCase();
  let numLeaves = assembledMosqSpec ? 1 : (recipe.leaves || 1);
  if (!assembledMosqSpec && !recipe.leaves) {
    if (visualType.includes("sliding_3") || visualType.includes("corrediza_3"))
      numLeaves = 3;
    else if (
      visualType.includes("sliding_4") ||
      visualType.includes("corrediza_4")
    )
      numLeaves = 4;
    else if (visualType.includes("sliding") || visualType.includes("corrediza"))
      numLeaves = 2;
    else if (
      visualType.includes("double") ||
      visualType.includes("doble") ||
      visualType.includes("2h")
    )
      numLeaves = 2;
  }
  let leafBaseW = adjustedW;
  if (!assembledMosqSpec && (visualType.includes("sliding") || numLeaves > 1))
    leafBaseW = adjustedW / numLeaves;
  const gW = roundPocketMm(
    evaluateFormula(getFormulaW(), leafBaseW, adjustedH, cols, rows) + pocketSpecs.deltaPerLeafMm,
  );
  const transomGlassDeduction =
    isDVH && recipe.dvhTransomGlassDeduction !== undefined
      ? Number(recipe.dvhTransomGlassDeduction)
      : Number(recipe.transomGlassDeduction || 0);
  const panesHeights: number[] = [];
  if (!transoms || transoms.length === 0) {
    panesHeights.push(evaluateFormula(getFormulaH(), adjustedW, adjustedH, cols, rows));
  } else {
    const sorted = [...transoms].sort((a, b) => a.height - b.height);
    let lastY = 0;
    sorted.forEach((t, idx) => {
      const trProf = profiles.find((p) => p.id === t.profileId);
      const transomThickness = Number(
        trProf?.thickness || recipe.transomThickness || 40,
      );
      let ph =
        idx === 0
          ? Number(t.height) -
            transomThickness / 2 -
            Number(recipe.glassDeductionH || 0) / (transoms.length + 1) -
            transomGlassDeduction
          : Number(t.height) - lastY - transomThickness - transomGlassDeduction;
      panesHeights.push(ph);
      lastY = Number(t.height);
    });
    const lastTrProf = profiles.find(
      (p) => p.id === sorted[sorted.length - 1].profileId,
    );
    const lastTransomThickness = Number(
      lastTrProf?.thickness || recipe.transomThickness || 40,
    );
    panesHeights.push(
      height -
        lastY -
        (lastTrProf ? lastTransomThickness / 2 : 0) -
        Number(recipe.glassDeductionH || 0) / (transoms.length + 1) -
        transomGlassDeduction,
    );
  }
  const panesWidths: number[] = [];
  if (mullions && mullions.length > 0) {
    const sortedMul = [...mullions].sort((a, b) => a.x - b.x);
    let lastX = 0;
    sortedMul.forEach((m, idx) => {
      const mulProf = profiles.find((p) => p.id === (m.profileId || activeMullionId));
      const mullionThickness = Number(mulProf?.thickness || recipe.transomThickness || 40);
      let pw =
        idx === 0
          ? Number(m.x) -
            mullionThickness / 2 -
            Number(recipe.glassDeductionW || 0) / (mullions.length + 1)
          : Number(m.x) - lastX - mullionThickness;
      panesWidths.push(pw);
      lastX = Number(m.x);
    });
    const lastMulProf = profiles.find(
      (p) => p.id === (sortedMul[sortedMul.length - 1].profileId || activeMullionId),
    );
    const lastMulThickness = Number(lastMulProf?.thickness || recipe.transomThickness || 40);
    panesWidths.push(
      width -
        lastX -
        (lastMulProf ? lastMulThickness / 2 : 0) -
        Number(recipe.glassDeductionW || 0) / (mullions.length + 1),
    );
  }
  blindPanes.forEach((paneIdx) => {
    const slatId = slatProfileIds[paneIdx];
    const specificBlind = blindPanels.find(
      (bp) => bp.id === blindPaneIds[paneIdx]
    );
    const slatProfile = profiles.find(
      (p) => p.id === slatId || (specificBlind && (p.id === specificBlind.aluminumProfileId || (p.code && p.code.trim().toLowerCase() === specificBlind.code.trim().toLowerCase())))
    );
    if (slatProfile) {
      const pH = panesHeights[paneIdx];
      const thickness = slatProfile.thickness > 0 ? slatProfile.thickness : (specificBlind && specificBlind.thickness > 0 ? specificBlind.thickness : 120);
      const slatCoverage = thickness > 0 ? thickness : 120;
      if (pH > 0) {
        const numSlats = Math.ceil(pH / slatCoverage);
        let totalLinealMm = 0;
        if (leafWidths && leafWidths.length > 0) {
          leafWidths.forEach((lw) => {
            const w = lw - Number(recipe.glassDeductionW || 0);
            const leafGW = evaluateFormula(getFormulaW(), w, adjustedH, cols, rows);
            totalLinealMm += (leafGW + Number(config.discWidth || 0)) * numSlats;
          });
        } else {
          totalLinealMm = (gW + Number(config.discWidth || 0)) * numSlats * numLeaves;
        }
        const slatWeight =
          (totalLinealMm / 1000) * Number(slatProfile.weightPerMeter || 0);
        const extraFactor = (Number(config.blindPanelExtraIncrement || 0) / 100);
        totalAluWeight += slatWeight * (1 + extraFactor);
      }
    }
  });
  aluCost = totalAluWeight * baseAluPrice;

  // 3.5 Lógica de Pasamano para Barandas
  if (handrailProfileId) {
    const handrailProf = profiles.find((p) => p.id === handrailProfileId);
    if (handrailProf) {
      const hWeight = (width / 1000) * Number(handrailProf.weightPerMeter || 0);
      totalAluWeight += hWeight;
      aluCost += hWeight * baseAluPrice;
    }
  }
  let activeAccessories =
    overriddenAccessories && overriddenAccessories.length > 0
      ? overriddenAccessories
      : recipe.accessories || [];
        
  if (isDVH && dvhCameraId) {
     const { accessories: dvhAccs } = getDVHExtras(recipes, isDVH, dvhInputs, accessories, profiles);
     dvhAccs.forEach((da: any) => {
       const alreadyExists = activeAccessories.some(
         (oa) => oa.accessoryId === da.accessoryId
       );
       if (!alreadyExists) {
         activeAccessories.push({ ...da, isAlternative: false });
       }
     });
  }
        
  activeAccessories = filterDVHProfiles(activeAccessories, isDVH, dvhCameraId, dvhInputs, accessories) as any[];

  const isInclinedGlass = isInclinedGlassModule(recipe, handrailType);
  const glassPanes: { w: number; h: number }[] = [];
  const getGWForCost = (w: number) =>
    isInclinedGlass
      ? evaluateFormula(getFormulaW(), w, adjustedH, cols, rows) + 1000
      : evaluateFormula(getFormulaW(), w, adjustedH, cols, rows);
  if (assembledMosqSpec) {
    const { meshW, meshH } = getAssembledMosquiteroMeshDimensions(
      recipe,
      assembledMosqSpec,
      cols,
      rows,
    );
    glassPanes.push({ w: meshW, h: meshH });
  } else if (recipe.type === "Piel de Vidrio") {
    const effectiveCols = (mullions && mullions.length > 0) ? mullions.length + 1 : Math.max(1, cols);
    const effectiveRows = (transoms && transoms.length > 0) ? transoms.length + 1 : Math.max(1, rows);

    // Trazar cuadrícula y descontar por paño
    let paneW = (width / effectiveCols) - Number(recipe.glassDeductionW || 0);
    let paneH = (height / effectiveRows) - Number(recipe.glassDeductionH || 0);

    const leafPanes = [];
    for (let i = 0; i < effectiveCols * effectiveRows; i++) {
      glassPanes.push({ w: paneW, h: paneH });
    }
  } else if (leafWidths && leafWidths.length > 0) {
    leafWidths.forEach((lw) => {
      const w = lw - Number(recipe.glassDeductionW || 0);
      if (!transoms || transoms.length === 0) {
        glassPanes.push({
          w: roundPocketMm(getGWForCost(w) + pocketSpecs.deltaPerLeafMm),
          h: evaluateFormula(getFormulaH(), w, adjustedH, cols, rows),
        });
      } else {
        panesHeights.forEach((ph) =>
          glassPanes.push({ w: roundPocketMm(getGWForCost(w) + pocketSpecs.deltaPerLeafMm), h: ph }),
        );
      }
    });
  } else {
    const gW = roundPocketMm(evaluateFormula(getFormulaW(), leafBaseW, adjustedH) + pocketSpecs.deltaPerLeafMm);
    const gH = evaluateFormula(getFormulaH(), adjustedW, adjustedH);

    const effectiveWidths = panesWidths && panesWidths.length > 0 ? panesWidths : [gW];
    const effectiveHeights = panesHeights && panesHeights.length > 0 ? panesHeights : [gH];

    effectiveWidths.forEach((wVal) => {
      effectiveHeights.forEach((hVal) => {
        glassPanes.push({
          w: isInclinedGlass ? wVal + 1000 : wVal,
          h: hVal,
        });
      });
    });
  }

  activeAccessories.forEach((ra) => {
    if (ra.isAlternative) return;

    let acc = accessories.find(
      (a) => a.id === ra.accessoryId || a.code === ra.accessoryId,
    );
    if (!acc) {
      const dvhIn = dvhInputs.find((d) => d.id === ra.accessoryId);
      if (dvhIn) {
        acc = {
          id: dvhIn.id,
          code: dvhIn.type || "DVH",
          detail: dvhIn.detail || dvhIn.type,
          unitPrice: Number(dvhIn.cost || 0),
          unit: dvhIn.type === "Sales" ? "kg" : (dvhIn.type === "Butilo" ? "ml" : "un"),
        } as any;
      }
    }
    if (acc) {
      let calculatedQty = Number(ra.quantity || 0);
      let isSpecialDVHAcc = false;
      if (isDVH && dvhCameraId) {
         let camInput = dvhInputs.find(c => c.id === dvhCameraId);
         let camThick = camInput?.thickness || 12;
         if (!camInput?.thickness && typeof camInput?.detail === 'string') {
           const m = camInput.detail.match(/(\d+)\s*mm/i);
           if (m) camThick = parseInt(m[1], 10);
           else {
             const ext = extractsDVHThickness(camInput.detail);
             if (ext) camThick = ext;
           }
         }

         if (acc.detail.toUpperCase().includes('SAL') || acc.code.toUpperCase().includes('SAL') || acc.detail.toUpperCase().includes('TAMIZ')) {
            isSpecialDVHAcc = true;
            // Sum perimeter of all glass panes in this module
            const totalPerimeterMeters = glassPanes.reduce((acc, pane, index) => {
               if (blindPanes.includes(index)) return acc;
               return acc + ((Math.max(pane.w || 0, 0) + Math.max(pane.h || 0, 0)) * 2) / 1000;
            }, 0);
            calculatedQty = calculateSalesGrams(totalPerimeterMeters, camThick);
         } else if (acc.detail.toUpperCase().includes('ESCUADRA') || acc.code.toUpperCase().includes('ESCUADRA')) {
            isSpecialDVHAcc = true;
            const panesCount = glassPanes.filter((_, index) => !blindPanes.includes(index)).length;
            calculatedQty = Number(ra.quantity || 4) * panesCount;
         } else if (acc.detail.toUpperCase().includes('BUTILO') || acc.code.toUpperCase().includes('BUTILO')) {
            isSpecialDVHAcc = true;
            const totalPerimeterMeters = glassPanes.reduce((acc, pane, index) => {
               if (blindPanes.includes(index)) return acc;
               return acc + ((Math.max(pane.w || 0, 0) + Math.max(pane.h || 0, 0)) * 2 * 2) / 1000;
            }, 0);
            calculatedQty = totalPerimeterMeters;
         }
      }

      const isMosqAcc = acc.detail.toLowerCase().includes("mosquitero") || acc.code.toLowerCase().includes("mosquitero") || acc.detail.toLowerCase().includes("malla");
      const isMosqRec = Boolean(assembledMosqSpec) || isMosquiteroRecipe(recipe);
      if (!isMosqRec && isMosqAcc && (!extras?.mosquitero || extras?.mosquiteroRecipeId)) return;

      const uPrice = Number(acc.unitPrice || 0);
      let calcPrice = uPrice;
      if (isDVH && dvhCameraId && (acc.detail.toUpperCase().includes('SAL') || acc.code.toUpperCase().includes('SAL') || acc.detail.toUpperCase().includes('TAMIZ'))) {
         // uPrice is per KG, so we need to divide by 1000 since we have grams
         calcPrice = uPrice / 1000;
      }
      
      const accDetailLower = `${acc.detail || ""} ${acc.code || ""}`.toLowerCase();
      const accBaseW = resolvePocketAccessoryBaseWidth(
        accDetailLower,
        ra.formula,
        width,
        pocketSpecs,
      );

      if (!isSpecialDVHAcc && ra.isLinear && ra.formula) {
        const lengthMm = evaluateFormula(ra.formula, accBaseW, height, cols, rows);
        const totalMeters = (lengthMm / 1000) * calculatedQty;
        accCost += calcPrice * totalMeters;
      } else if (!isSpecialDVHAcc && ra.isSpaced && ra.spacingMm && ra.formula) {
        const lengthMm = evaluateFormula(ra.formula, accBaseW, height, cols, rows);
        const count = Math.ceil(lengthMm / ra.spacingMm);
        accCost += calcPrice * count * (calculatedQty === 0 ? 1 : calculatedQty);
      } else {
        accCost += calcPrice * calculatedQty;
      }
    }
  });

  const outerGlass = glasses.find((g) => g.id === glassOuterId);
  const innerGlass =
    isDVH && glassInnerId ? glasses.find((g) => g.id === glassInnerId) : null;
  const defaultCamInputGlass = dvhInputs.find((i) => i.type === "Cámara") || dvhInputs[0];
  const effectiveCameraIdGlass = isDVH ? (dvhCameraId || defaultCamInputGlass?.id) : undefined;
  const dvhCamera =
    isDVH && effectiveCameraIdGlass
      ? dvhInputs.find((i) => i.id === effectiveCameraIdGlass && i.type === "Cámara")
      : null;

  if (quotingMode !== "Solo Marcos") {
    const leafMultiplier = (leafWidths && leafWidths.length > 0) ? 1 : numLeaves;
    const panesCountPerLeaf = (transoms && transoms.length > 0) ? transoms.length + 1 : 1;
    glassPanes.forEach((pane, index) => {
      const areaM2 = (Math.max(0, pane.w) * Math.max(0, pane.h)) / 1000000;
      const billingAreaPerPiece = areaM2;
      const totalBillingArea = billingAreaPerPiece * leafMultiplier;

      if (assembledMosqSpec || isMosquiteroRecipe(recipe)) {
        glassCost += Number(config.meshPricePerM2 || 25.0) * totalBillingArea;
        return;
      }

      const sectionIndex = index % panesCountPerLeaf;

      if (blindPanes.includes(sectionIndex)) {
        const specificBlind = blindPanels.find(
          (bp) => bp.id === blindPaneIds[sectionIndex],
        );
        const extraFactor = (Number(config.blindPanelExtraIncrement || 0) / 100);
        if (specificBlind) {
          if (specificBlind.unit === "ml") {
            const slatId = slatProfileIds[sectionIndex];
            const slatProfile = profiles.find(
              (p) => p.id === slatId || p.id === specificBlind.aluminumProfileId || (p.code && p.code.trim().toLowerCase() === specificBlind.code.trim().toLowerCase())
            );
            const thickness = slatProfile && slatProfile.thickness > 0 ? slatProfile.thickness : (specificBlind.thickness || 120);
            const numSlats = Math.ceil(pane.h / (thickness || 120));
            
            let totalLinealMm = 0;
            totalLinealMm = (pane.w + Number(config.discWidth || 0)) * numSlats * leafMultiplier;
            const totalLinealMeters = totalLinealMm / 1000;
            
            glassCost += Number(specificBlind.price || 0) * totalLinealMeters * (1 + extraFactor);
            
            // Add weight to aluminum if it wasn't already handled by slatProfileIds in Section 2
            if (!slatProfileIds[sectionIndex]) {
              const weightPerMeter = Number(slatProfile?.weightPerMeter || specificBlind.weightPerMeter || 0);
              if (weightPerMeter > 0) {
                const bpWeight = totalLinealMeters * weightPerMeter;
                totalAluWeight += bpWeight;
                aluCost += bpWeight * baseAluPrice;
              }
            }
          } else {
            // unit === "m2"
            glassCost += Number(specificBlind.price || 0) * billingAreaPerPiece * leafMultiplier * (1 + extraFactor);
          }
        } else {
          glassCost +=
            Number(config.blindPanelPricePerM2 || 0) * totalBillingArea * (1 + extraFactor);
        }
      } else {
        let glassSurcharge = 1.0;
        if (isTrapezoid && (recipe.id === "vidrio_solo" || recipe.name.toLowerCase().includes("vidrio"))) {
          glassSurcharge = 1.30; // 30% recargo por corte en falsa escuadra para vidrios solos
        }
        if (outerGlass)
          glassCost += Number(outerGlass.pricePerM2 || 0) * totalBillingArea * glassSurcharge;
        if (innerGlass)
          glassCost += Number(innerGlass.pricePerM2 || 0) * totalBillingArea * glassSurcharge;
        if (extras?.frostedFilm) {
          glassCost += Number(config.frostedFilmPricePerM2 || 0) * totalBillingArea;
        }
        if (extras?.polishedEdge) {
          const panePerimeterMeters = (((pane.w + pane.h) * 2) / 1000) * leafMultiplier;
          glassCost += Number(config.polishedEdgePricePerMeter || 0) * panePerimeterMeters;
        }
        if (isDVH) {
          if (dvhCamera)
            glassCost +=
              Number(dvhCamera.cost || 0) *
              (((pane.w + pane.h) * 2) / 1000) *
              leafMultiplier;
          
          const hasAccSales = activeAccessories.some(ra => {
            const a = accessories.find(x => x.id === ra.accessoryId || x.code === ra.accessoryId);
            return a && (a.detail.toUpperCase().includes('SAL') || a.code.toUpperCase().includes('SAL') || a.detail.toUpperCase().includes('TAMIZ'));
          });
          const hasAccEscuadras = activeAccessories.some(ra => {
            const a = accessories.find(x => x.id === ra.accessoryId || x.code === ra.accessoryId);
            return a && (a.detail.toUpperCase().includes('ESCUADRA') || a.code.toUpperCase().includes('ESCUADRA'));
          });
          const hasAccButilo = activeAccessories.some(ra => {
            const a = accessories.find(x => x.id === ra.accessoryId || x.code === ra.accessoryId);
            return a && (a.detail.toUpperCase().includes('BUTILO') || a.code.toUpperCase().includes('BUTILO'));
          });

          const panePMeters = (((pane.w + pane.h) * 2) / 1000);
          dvhInputs
            .filter((i) => i.type !== "Cámara")
            .forEach((input) => {
              if (input.type === "Sales" && !hasAccSales) {
                const grams = calculateSalesGrams(panePMeters, cameraThickness);
                glassCost += (grams / 1000) * Number(input.cost || 0) * leafMultiplier;
              } else if (input.type === "Escuadras" && !hasAccEscuadras) {
                glassCost += 4 * Number(input.cost || 0) * leafMultiplier;
              } else if (input.type === "Butilo" && !hasAccButilo) {
                glassCost += (panePMeters * 2) * Number(input.cost || 0) * leafMultiplier;
              }
            });
          
          if (!blindPanes.includes(sectionIndex) && effectiveCameraIdGlass) {
             const { profiles: rawDvhProfs } = getDVHExtras(recipes, isDVH, dvhInputs, accessories, profiles);
             const dvhProfs = filterDVHProfiles(rawDvhProfs, isDVH, effectiveCameraIdGlass, dvhInputs, profiles) as any[];
             const wasteFactor = 1.1; // Default 10% waste for DVH profiles
             dvhProfs.forEach(rp => {
                 const p = profiles.find((x) => x.id === rp.profileId);
                 if (p) {
                     const lenMm = evaluateFormula(rp.formula, pane.w, pane.h);
                     const totalMeters = (lenMm / 1000) * Number(rp.quantity || 1) * 2 * leafMultiplier * wasteFactor;
                     totalAluWeight += totalMeters * p.weightPerMeter;
                     aluCost += totalMeters * p.weightPerMeter * baseAluPrice;
                 }
             });
          }
        }
      }
    });

    // Lógica de Tela Mosquitera como Extra Estándar (Costo de Malla con descuentos de la tipología base)
    if (!assembledMosqSpec && extras?.mosquitero && !isMosquiteroRecipe(recipe) && !extras?.mosquiteroRecipeId) {
      const stdSpec = getBaseRecipeMosquiteroSpec(
        recipe,
        width,
        height,
        leafAlternative,
        cols,
        rows,
      );
      const meshArea = ((stdSpec.mosqW * stdSpec.mosqH) / 1000000) * stdSpec.mosqCount;
      // Mínimo de facturación
      const billingArea = Math.max(meshArea, 0.5);
      glassCost += Number(config.meshPricePerM2 || 25.0) * billingArea;
    }
  }

  const aluWasteFactor = 1 + (Number(config.aluminumWastePercentage || 0) / 100);
  aluCost *= aluWasteFactor;
  totalAluWeight *= aluWasteFactor;

  const materialCost = aluCost + glassCost + accCost;
  const laborCost = materialCost * (Number(config.laborPercentage || 0) / 100);
  const handrailExtraCost =
    recipe.type === "Baranda"
      ? (materialCost + laborCost) *
        (Number(config.handrailExtraIncrement || 0) / 100)
      : 0;
  const mamparaExtraCost =
    recipe.type === "Mampara"
      ? (materialCost + laborCost) *
        (Number(config.mamparaExtraIncrement || 0) / 100)
      : 0;
  const finalPrice =
    materialCost + laborCost + handrailExtraCost + mamparaExtraCost;

  return {
    totalAluWeight,
    aluCost,
    glassCost,
    accCost,
    laborCost,
    materialCost,
    finalPrice,
    glassPanes,
    handrailExtraCost,
    mamparaExtraCost,
  };
};

export const formatCompositeName = (
  moduleNames: (string | undefined | null)[],
  isFrenteIntegral = false,
  fallback = "Abertura",
  includeConjuntoPrefix = true,
): string => {
  const validNames = moduleNames
    .map((n) => (n || "").trim())
    .filter(Boolean);

  if (validNames.length === 0) return fallback;
  if (validNames.length === 1) return validNames[0];

  if (isFrenteIntegral) {
    return includeConjuntoPrefix
      ? `CONJUNTO (${validNames.length} MÓDULOS): FRENTE INTEGRAL`
      : `FRENTE INTEGRAL (${validNames.length} MÓDULOS)`;
  }

  const counts = new Map<string, number>();
  validNames.forEach((name) => {
    counts.set(name, (counts.get(name) || 0) + 1);
  });

  if (counts.size === 1) {
    const [onlyName, total] = Array.from(counts.entries())[0];
    return includeConjuntoPrefix
      ? `CONJUNTO (${total} MÓDULOS): ${onlyName}`
      : `${onlyName} (${total} MÓDULOS)`;
  }

  const grouped = Array.from(counts.entries())
    .map(([name, count]) => (count > 1 ? `${count}x ${name}` : name))
    .join(" + ");

  return includeConjuntoPrefix ? `CONJUNTO: ${grouped}` : grouped;
};

