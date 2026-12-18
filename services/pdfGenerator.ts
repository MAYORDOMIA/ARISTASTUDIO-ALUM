import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Quote,
  ProductRecipe,
  GlobalConfig,
  AluminumProfile,
  Glass,
  Accessory,
  DVHInput,
  QuoteItem,
  Treatment,
  BlindPanel,
  MeasurementModule,
  CounterSale,
} from "../types";
import {
  evaluateFormula,
  calculateModuleDimensions,
  isMosquiteroRecipe,
  isMosquiteroTransomRole,
  getBaseRecipeMosquiteroSpec,
  evaluateAssembledMosquiteroProfileCut,
  getAssembledMosquiteroMeshDimensions,
  formatCompositeName,
  isInclinedGlassModule,
  resolvePocketSlidingSpecs,
  createPocketJambQtyResolver,
  evaluatePocketProfileCut,
  resolvePocketProfileDefinition,
  resolvePocketAccessoryBaseWidth,
  roundPocketMm,
  formatPocketMm,
} from "./calculator";
import { resolveSelectedTapajuntasProfile } from "./tapajuntasHelper";
import {
  computeSaleDeliveryStatus,
  computeSalePaymentStatus,
  getPaymentMethodLabel,
  getSaleItemDeliveredQty,
  getSaleItemPendingQty,
  getSalePaidAmount,
  getSalePendingBalance,
} from "./stockService";

const getModuleDimsInItem = (
  item: QuoteItem,
  mod: MeasurementModule,
  aluminum: AluminumProfile[],
): { modW: number; modH: number } => {
  const { isManualDim, colRatios, rowRatios, couplingDeduction } =
    item.composition;
  const validModules = (item.composition.modules || []).filter(
    (m) => m && typeof m.x === "number" && typeof m.y === "number",
  );
  if (validModules.length === 0) return { modW: item.width, modH: item.height };
  const minX = Math.min(...validModules.map((m) => m.x));
  const minY = Math.min(...validModules.map((m) => m.y));
  const maxX = Math.max(...validModules.map((m) => m.x));
  const maxY = Math.max(...validModules.map((m) => m.y));
  const cProfile = item.couplingProfileId
    ? aluminum.find((p) => p.id === item.couplingProfileId)
    : null;
  const realDeduction = Number(cProfile?.thickness ?? couplingDeduction ?? 0);
  return calculateModuleDimensions(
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
};
import {
  filterDVHProfiles,
  calculateSalesGrams,
  getDVHExtras,
  extractsDVHThickness,
} from "./dvhHelper";

const TYPE_COLORS: Record<string, [number, number, number]> = {
  Ventana: [79, 70, 229],
  Puerta: [220, 38, 38],
  "Paño Fijo": [5, 150, 105],
  Default: [79, 70, 229],
};

interface GlassPiece {
  id: string;
  itemCode: string;
  spec: string;
  w: number;
  h: number;
  glassId: string;
  rotated?: boolean;
}

const drawGeometricPiece = (
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  start: string,
  end: string,
) => {
  const sOffset = start === "45" ? h * 0.5 : 0;
  const eOffset = end === "45" ? h * 0.5 : 0;
  const ax = x + sOffset,
    ay = y;
  const bx = x + w - eOffset,
    by = y;
  const cx = x,
    cy = y + h;
  const dx = x + w,
    dy = y + h;
  doc.triangle(ax, ay, bx, by, cx, cy, "F");
  doc.triangle(bx, by, cx, cy, dx, dy, "F");
};

export const getModuleGlassPanes = (
  item: QuoteItem,
  mod: any,
  recipe: ProductRecipe,
  aluminum: AluminumProfile[],
): { w: number; h: number; isBlind: boolean }[] => {
  const { isManualDim, colRatios, rowRatios, couplingDeduction } =
    item.composition;
  const validModules = (item.composition.modules || []).filter(
    (m) => m && typeof m.x === "number" && typeof m.y === "number",
  );
  if (validModules.length === 0) return [];
  const minX = Math.min(...validModules.map((m) => m.x));
  const minY = Math.min(...validModules.map((m) => m.y));
  const maxX = Math.max(...validModules.map((m) => m.x));
  const maxY = Math.max(...validModules.map((m) => m.y));
  const cProfile = item.couplingProfileId
    ? aluminum.find((p) => p.id === item.couplingProfileId)
    : null;
  const realDeduction = Number(cProfile?.thickness ?? couplingDeduction ?? 0);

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

  const adjustedW = modW - (recipe.glassDeductionW || 0);
  const adjustedH = isTrapezoid
    ? Math.max(mod.leftHeight!, mod.rightHeight!) - (recipe.glassDeductionH || 0)
    : modH - (recipe.glassDeductionH || 0);
  const visualType = (recipe.visualType || "").toLowerCase();

  const pocketSpecs = resolvePocketSlidingSpecs(
    recipe,
    modW,
    modH,
    mod.pocketSliding,
    aluminum,
    (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
  );

  let numLeaves = recipe.leaves || 1;
  if (!recipe.leaves) {
    if (
      visualType.includes("sliding_6") ||
      visualType.includes("corrediza_6") ||
      visualType.includes("6h")
    )
      numLeaves = 6;
    else if (
      visualType.includes("sliding_3") ||
      visualType.includes("corrediza_3") ||
      visualType.includes("triple") ||
      visualType.includes("3h")
    )
      numLeaves = 3;
    else if (
      visualType.includes("sliding_4") ||
      visualType.includes("corrediza_4") ||
      visualType.includes("four") ||
      visualType.includes("4h")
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

  const allMullions = (recipe.profiles || []).filter(
    (rp) =>
      rp.role &&
      (rp.role.toLowerCase().includes("columna") ||
        rp.role.toLowerCase().includes("montante") ||
        rp.role.toLowerCase().includes("parante") ||
        rp.role.toLowerCase().includes("travesaño") ||
        rp.role.toLowerCase().includes("travezaño")),
  );
  const activeMullionId =
    mod.mullionProfileId &&
    (allMullions.some((m) => m.profileId === mod.mullionProfileId) || aluminum.some((p) => p.id === mod.mullionProfileId))
      ? mod.mullionProfileId
      : allMullions.length > 0
        ? allMullions[0].profileId
        : (recipe.defaultTransomProfileId || null);

  const getFormulaW = () =>
    mod.isDVH && recipe.dvhFormulaW
      ? recipe.dvhFormulaW
      : recipe.glassFormulaW || "W";
  const getFormulaH = () =>
    mod.isDVH && recipe.dvhFormulaH
      ? recipe.dvhFormulaH
      : recipe.glassFormulaH || "H";

  const inclinedGlassExtraW = isInclinedGlassModule(recipe, mod.handrailType)
    ? 1000
    : 0;

  const getPanesForLeafWidth = (lw: number) => {
    // ---- LÓGICA ESPECIAL PARA PIEL DE VIDRIO ----
    if (recipe.type === "Piel de Vidrio") {
      const cols = mod.cols || 1;
      const rows = mod.rows || 1;
      
      const currentCols = mod.mullions && mod.mullions.length > 0 ? mod.mullions.length + 1 : cols;
      const currentRows = mod.transoms && mod.transoms.length > 0 ? mod.transoms.length + 1 : rows;
      
      let paneW = (modW / currentCols) - Number(recipe.glassDeductionW || 0);
      let paneH = (modH / currentRows) - Number(recipe.glassDeductionH || 0);

      const leafPanes = [];
      for (let i = 0; i < currentCols * currentRows; i++) {
        leafPanes.push({ w: paneW + inclinedGlassExtraW, h: paneH, isBlind: false });
      }
      return leafPanes;
    }
    // ---- FIN LÓGICA ESPECIAL PIEL DE VIDRIO ----

    const gW = roundPocketMm(evaluateFormula(getFormulaW(), lw, adjustedH) + pocketSpecs.deltaPerLeafMm);
    const gH = evaluateFormula(getFormulaH(), adjustedW, adjustedH);

    const leafPanes: { w: number; h: number; isBlind: boolean }[] = [];

    const transomGlassDeduction =
      mod.isDVH && recipe.dvhTransomGlassDeduction !== undefined
        ? Number(recipe.dvhTransomGlassDeduction)
        : Number(recipe.transomGlassDeduction || 0);

    const rowHeights: number[] = [];
    if (!mod.transoms || mod.transoms.length === 0) {
      rowHeights.push(gH);
    } else {
      const sorted = [...mod.transoms].sort((a, b) => a.height - b.height);
      let lastY = 0;
      sorted.forEach((t, idx) => {
        const trProf = aluminum.find((p) => p.id === (activeTransomId || t.profileId));
        const transomThickness = Number(
          trProf?.thickness || recipe.transomThickness || 40,
        );
        let ph =
          idx === 0
            ? Number(t.height) -
              transomThickness / 2 -
              Number(recipe.glassDeductionH || 0) / (mod.transoms!.length + 1) -
              transomGlassDeduction
            : Number(t.height) -
              lastY -
              transomThickness -
              transomGlassDeduction;
        rowHeights.push(ph);
        lastY = Number(t.height);
      });
      const lastTrProf = aluminum.find(
        (p) => p.id === (sorted[sorted.length - 1].profileId || activeTransomId),
      );
      const lastTransomThickness = Number(
        lastTrProf?.thickness || recipe.transomThickness || 40,
      );
      const lastPh =
        modH -
        lastY -
        (lastTrProf ? lastTransomThickness / 2 : 0) -
        Number(recipe.glassDeductionH || 0) / (mod.transoms.length + 1) -
        transomGlassDeduction;
      rowHeights.push(lastPh);
    }

    const colWidths: number[] = [];
    if (mod.mullions && mod.mullions.length > 0 && numLeaves === 1) {
      const sortedMul = [...mod.mullions].sort((a, b) => a.x - b.x);
      let lastX = 0;
      sortedMul.forEach((m, idx) => {
        const mulProf = aluminum.find((p) => p.id === (m.profileId || activeMullionId));
        const mullionThickness = Number(mulProf?.thickness || recipe.transomThickness || 40);
        let pw =
          idx === 0
            ? Number(m.x) -
              mullionThickness / 2 -
              Number(recipe.glassDeductionW || 0) / (mod.mullions!.length + 1)
            : Number(m.x) - lastX - mullionThickness;
        colWidths.push(pw);
        lastX = Number(m.x);
      });
      const lastMulProf = aluminum.find(
        (p) => p.id === (sortedMul[sortedMul.length - 1].profileId || activeMullionId),
      );
      const lastMulThickness = Number(lastMulProf?.thickness || recipe.transomThickness || 40);
      colWidths.push(
        modW -
          lastX -
          (lastMulProf ? lastMulThickness / 2 : 0) -
          Number(recipe.glassDeductionW || 0) / (mod.mullions.length + 1),
      );
    } else {
      colWidths.push(gW);
    }

    let paneGlobalIdx = 0;
    colWidths.forEach((cw) => {
      rowHeights.forEach((rh) => {
        leafPanes.push({
          w: cw + inclinedGlassExtraW,
          h: rh,
          isBlind: mod.blindPanes?.includes(paneGlobalIdx) || false,
        });
        paneGlobalIdx++;
      });
    });

    return leafPanes;
  };

  let allPanes: { w: number; h: number; isBlind: boolean }[] = [];
  if (mod.leafWidths && mod.leafWidths.length === numLeaves) {
    // Asymmetric leaves
    mod.leafWidths.forEach((lw) => {
      allPanes = allPanes.concat(getPanesForLeafWidth(lw));
    });
  } else {
    // Symmetric leaves
    const leafBaseW =
      visualType.includes("sliding") || numLeaves > 1
        ? adjustedW / numLeaves
        : adjustedW;
    for (let i = 0; i < numLeaves; i++) {
      allPanes = allPanes.concat(getPanesForLeafWidth(leafBaseW));
    }
  }
  return allPanes;
};

const getModuleLabel = (itemCode: string, isSet: boolean, modIdx: number): string => {
  if (!isSet || modIdx < 0) return itemCode;
  return `${itemCode}${String.fromCharCode(97 + modIdx)}`;
};

export const generateBarOptimizationPDF = (
  quote: Quote,
  recipes: ProductRecipe[],
  aluminum: AluminumProfile[],
  config: GlobalConfig,
  blindPanels: BlindPanel[],
  glasses: Glass[],
  dvhInputs: DVHInput[],
) => {
  const doc = new jsPDF({ orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 0, pageWidth, 25, "F");
  doc.setTextColor(255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("OPTIMIZACIÓN TÉCNICA DE CORTE DE BARRAS", 15, 12);
  doc.setFontSize(8);
  doc.text(
    `OBRA: ${quote.clientName.toUpperCase()} | FECHA: ${new Date().toLocaleDateString()}`,
    15,
    18,
  );
  const cutsByProfile = new Map<
    string,
    {
      len: number;
      type: string;
      cutStart: string;
      cutEnd: string;
      label: string;
    }[]
  >();
  quote.items.forEach((item, posIdx) => {
    const { isManualDim, colRatios, rowRatios, couplingDeduction } =
      item.composition;
    const itemCode = item.itemCode || `POS#${posIdx + 1}`;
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

    validModules.forEach((mod) => {
      const modIdx = validModules.indexOf(mod);
      const itemCode = getModuleLabel(item.itemCode || `POS#${posIdx + 1}`, isSet, modIdx);
      const recipe = recipes.find((r) => r.id === mod.recipeId);
      if (!recipe) return;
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
        ? Math.sqrt(Math.pow(modW, 2) + Math.pow(mod.rightHeight! - mod.leftHeight!, 2))
        : modW;

      const visualType = (recipe.visualType || "").toLowerCase();
      let numLeaves = recipe.leaves || 1;
      if (!recipe.leaves) {
        if (
          visualType.includes("sliding_3") ||
          visualType.includes("corrediza_3") ||
          visualType.includes("triple") ||
          visualType.includes("3h")
        )
          numLeaves = 3;
        else if (
          visualType.includes("sliding_4") ||
          visualType.includes("corrediza_4") ||
          visualType.includes("four") ||
          visualType.includes("4h")
        )
          numLeaves = 4;
        else if (
          visualType.includes("sliding") ||
          visualType.includes("corrediza")
        )
          numLeaves = 2;
        else if (
          visualType.includes("double") ||
          visualType.includes("doble") ||
          visualType.includes("2h")
        )
          numLeaves = 2;
      }

      const allTransoms = (recipe.profiles || []).filter(rp => rp.role && rp.role.toLowerCase().includes("trave"));
      const activeTransomId = mod.transomProfileId && allTransoms.some(t => t.profileId === mod.transomProfileId) ? mod.transomProfileId : (allTransoms.length > 0 ? allTransoms[0].profileId : null);
      const transomTemplate = allTransoms.find(t => t.profileId === activeTransomId);
      const recipeTransomFormula = transomTemplate?.formula || recipe.transomFormula || "W";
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
        (allMullions.some((m) => m.profileId === mod.mullionProfileId) || aluminum.some((p) => p.id === mod.mullionProfileId))
          ? mod.mullionProfileId
          : mod.transomProfileId &&
            (allMullions.some((m) => m.profileId === mod.transomProfileId) || aluminum.some((p) => p.id === mod.transomProfileId))
            ? mod.transomProfileId
            : allMullions.length > 0
              ? allMullions[0].profileId
              : (recipe.defaultTransomProfileId || null);
      const mullionTemplate = allMullions.find((m) => m.profileId === activeMullionId);
      let recipeMullionFormula = mullionTemplate?.formula || "H";
      if (recipeMullionFormula.toUpperCase().includes("W") && !recipeMullionFormula.toUpperCase().includes("H")) {
        recipeMullionFormula = recipeMullionFormula.replace(/W/gi, "H");
      }
      const recipeMullionQty = Number(mullionTemplate?.quantity || 1);


      // Cálculo de espesor de vidrio para selección dinámica
      const gOuter = glasses.find((g) => g.id === mod.glassOuterId);
      const gInner = mod.isDVH
        ? glasses.find((g) => g.id === mod.glassInnerId)
        : null;
      const defaultCamInput = dvhInputs.find((i) => i.type === "Cámara") || dvhInputs[0];
      const effectiveCameraId = mod.isDVH ? (mod.dvhCameraId || defaultCamInput?.id) : undefined;
      const dvhCam = mod.isDVH && effectiveCameraId
        ? dvhInputs.find((i) => i.id === effectiveCameraId)
        : null;
      let camThick = 12;
      if (dvhCam) {
        camThick = dvhCam.thickness || 12;
        if (!dvhCam.thickness) {
          const m = dvhCam.detail.match(/(\d+)\s*mm/i);
          if (m) camThick = parseInt(m[1]);
        }
      }
      const getThick = (g: any) => {
        if (!g) return 0;
        if (g.thickness) return g.thickness;
        const m = g.detail.match(/(\d+)\s*mm/i);
        if (m) return parseInt(m[1]);
        const mc = g.code.match(/(\d+)\s*mm/i);
        if (mc) return parseInt(mc[1]);
        return 4;
      };
      const totalGlassThick =
        getThick(gOuter) + (mod.isDVH ? getThick(gInner) + camThick : 0);
      const beadStyle = item.glazingBeadStyle || "Recto";

      const usedGlazingBeadIds = new Set<string>();
      const filteredProfiles1 = filterDVHProfiles(recipe.profiles || [], mod.isDVH, effectiveCameraId, dvhInputs, aluminum) as any[];
      const pocketSpecs1 = resolvePocketSlidingSpecs(
        recipe,
        modW,
        modH,
        mod.pocketSliding,
        aluminum,
        (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
      );
      const resolvePocketQty1 = createPocketJambQtyResolver(pocketSpecs1);

      let totalPlainHorizontalMarcoQty = 0;
      filteredProfiles1.filter((rp) => {
        const r = rp.role?.toLowerCase() || "";
        if (r.includes("columna") || r.includes("montante")) return rp.profileId === activeMullionId;
        if (r.includes("trave")) return rp.profileId === activeTransomId;
        return true;
      }).forEach((rp) => {
        if (rp.alternative && rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A")))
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

            filteredProfiles1.filter((rp) => {
        const r = rp.role?.toLowerCase() || "";
        if (r.includes("columna") || r.includes("montante")) return rp.profileId === activeMullionId;
        if (r.includes("trave")) return rp.profileId === activeTransomId;
        return true;
      }).forEach((rp) => {
        if (rp.alternative && rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A"))) return;

        let pDef = resolvePocketProfileDefinition(
          rp,
          pocketSpecs1,
          recipe,
          aluminum,
          (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
        );
        
        // ---- PIEL DE VIDRIO OVERRIDE EN CORTE ----
        if (recipe.type === "Piel de Vidrio" && pDef) {
           const cols = mod.cols || 1;
           const rows = mod.rows || 1;
           const currentCols = mod.mullions && mod.mullions.length > 0 ? mod.mullions.length + 1 : cols;
           const currentRows = mod.transoms && mod.transoms.length > 0 ? mod.transoms.length + 1 : rows;
           
           const role = (rp.role || "").toLowerCase();
           let cutLen = 0;
           let finalQty = 0;
           
           const formulaPerPane = rp.formula.replace(/NX/gi, "1").replace(/NY/gi, "1");

           if (role.includes("columna") || role.includes("montante")) {
              if (mod.mullions && mod.mullions.length > 0) return;
              cutLen = evaluateFormula(formulaPerPane, modW, modH, 1, 1);
              finalQty = (currentCols + 1) * rp.quantity;
           } else if (role.includes("travesaño") || role.includes("travezaño")) {
              if (mod.transoms && mod.transoms.length > 0) return;
              const paneW = modW / currentCols;
              cutLen = evaluateFormula(formulaPerPane, paneW, modH, 1, 1);
              finalQty = (currentRows + 1) * currentCols * rp.quantity;
           } else if (role.includes("hoja") || role.includes("bastidor") || role.includes("hojita")) {
              const paneW = (modW / currentCols) - Number(recipe.glassDeductionW || 0);
              const paneH = (modH / currentRows) - Number(recipe.glassDeductionH || 0);
              cutLen = evaluateFormula(formulaPerPane, paneW, paneH, 1, 1);
              finalQty = rp.quantity * (currentCols * currentRows);
           } else {
              cutLen = evaluateFormula(rp.formula, modW, modH, currentCols, currentRows);
              finalQty = rp.quantity;
           }
           
           if (cutLen > 0 && finalQty > 0) {
              const list = cutsByProfile.get(pDef.id) || [];
              for (let k = 0; k < finalQty * item.quantity; k++) {
                list.push({
                  len: cutLen,
                  type: recipe.type,
                  cutStart: rp.cutStart || "90",
                  cutEnd: rp.cutEnd || "90",
                  label: itemCode,
                });
              }
              cutsByProfile.set(pDef.id, list);
           }
           return;
        }
        // ---- FIN PIEL DE VIDRIO ----

        // Lógica de Contravidrio Dinámico
        if (
          rp.glazingBeadOptions &&
          Array.isArray(rp.glazingBeadOptions) &&
          rp.glazingBeadOptions.length > 0
        ) {
          const candidates = aluminum.filter((p) =>
            (rp.glazingBeadOptions || []).includes(p.id),
          );
          let styleMatches = candidates.filter(
            (p) => p.glazingBeadStyle === beadStyle,
          );
          if (styleMatches.length === 0) styleMatches = candidates;

          let bestMatch = styleMatches.find((p) => {
            const min = p.minGlassThickness || 0;
            const max = p.maxGlassThickness || 100;
            return totalGlassThick >= min && totalGlassThick <= max;
          });

          if (!bestMatch) {
            bestMatch = candidates.find((p) => {
              const min = p.minGlassThickness || 0;
              const max = p.maxGlassThickness || 100;
              return totalGlassThick >= min && totalGlassThick <= max;
            });
          }

          if (bestMatch) pDef = bestMatch;
        }

        if (!pDef) return;
        const role = rp.role?.toLowerCase() || "";
        if (role.includes("contravidrio") || role.includes("contra")) usedGlazingBeadIds.add(pDef.id);
        if (role === "travesaño") return;

        // Exclusión centralizada de Tapajuntas en el despiece de receta
        const isTJ =
          role.includes("tapa") ||
          String(pDef.code || "")
            .toUpperCase()
            .includes("TJ") ||
          pDef.id === recipe.defaultTapajuntasProfileId;
        if (isTJ) return;

        const isMosq =
          role.includes("mosquitero") || pDef.id === recipe.mosquiteroProfileId;
        if (!isMosquiteroRecipe(recipe) && isMosq && (!item.extras.mosquitero || item.extras.mosquiteroRecipeId)) return;

        if (item.quotingMode === "Solo Marcos") {
           if (role.includes("hoja") || role.includes("contravidrio") || isMosq) return;
        } else if (item.quotingMode === "Solo Hojas") {
           if (role.includes("marco") || role.includes("zócalo") || role.includes("zocalo") || role.includes("acople") || role.includes("columna") || role.includes("viga") || role.includes("encuentro") || role.includes("travesaño") || role.includes("travesano")) return;
        }

        const isLeafWidthDependent =
          role.includes("hoja") ||
          role.includes("zócalo") ||
          role.includes("encuentro") ||
          role.includes("contravidrio");

        if (isTrapezoid) {
          const isContravidrio = role === "contravidrio" || role.includes("contra");
          const isVertical =
            role.includes("jamba") ||
            role.includes("lateral") ||
            role.includes("parante") ||
            role.includes("mocheta") ||
            (!role.includes("cabe") && !role.includes("dintel") && !role.includes("umbra") && !role.includes("zoc") && rp.formula.toUpperCase().includes("H") && !rp.formula.toUpperCase().includes("W"));

          const isTopHorizontal =
            role.includes("dintel") ||
            role.includes("cabezal") ||
            role.includes("superior");

          if (isContravidrio) {
            if (rp.formula.toUpperCase().includes("H") && !rp.formula.toUpperCase().includes("W")) {
              const qtyLeft = Math.ceil(rp.quantity / 2);
              const qtyRight = Math.floor(rp.quantity / 2);
              const cutLeft = evaluateFormula(rp.formula, modW, mod.leftHeight!);
              const cutRight = evaluateFormula(rp.formula, modW, mod.rightHeight!);
              const list = cutsByProfile.get(pDef!.id) || [];
              if (cutLeft > 0) {
                for (let k = 0; k < qtyLeft * item.quantity; k++) {
                  list.push({
                    len: cutLeft,
                    type: recipe.type,
                    cutStart: rp.cutStart || "90",
                    cutEnd: rp.cutEnd || "90",
                    label: itemCode,
                  });
                }
              }
              if (cutRight > 0) {
                for (let k = 0; k < qtyRight * item.quantity; k++) {
                  list.push({
                    len: cutRight,
                    type: recipe.type,
                    cutStart: rp.cutStart || "90",
                    cutEnd: rp.cutEnd || "90",
                    label: itemCode,
                  });
                }
              }
              cutsByProfile.set(pDef!.id, list);
            } else {
              const qtyBottom = Math.ceil(rp.quantity / 2);
              const qtyTop = Math.floor(rp.quantity / 2);
              const cutBottom = evaluateFormula(rp.formula, modW, modH);
              const cutTop = evaluateFormula(rp.formula, inclinedW, modH);
              const list = cutsByProfile.get(pDef!.id) || [];
              if (cutBottom > 0) {
                for (let k = 0; k < qtyBottom * item.quantity; k++) {
                  list.push({
                    len: cutBottom,
                    type: recipe.type,
                    cutStart: rp.cutStart || "90",
                    cutEnd: rp.cutEnd || "90",
                    label: itemCode,
                  });
                }
              }
              if (cutTop > 0) {
                for (let k = 0; k < qtyTop * item.quantity; k++) {
                  list.push({
                    len: cutTop,
                    type: recipe.type,
                    cutStart: rp.cutStart || "45",
                    cutEnd: rp.cutEnd || "45",
                    label: itemCode,
                  });
                }
              }
              cutsByProfile.set(pDef!.id, list);
            }
          } else if (isVertical) {
            const qtyLeft = Math.ceil(rp.quantity / 2);
            const qtyRight = Math.floor(rp.quantity / 2);
            const cutLeft = evaluateFormula(rp.formula, modW, mod.leftHeight!);
            const cutRight = evaluateFormula(rp.formula, modW, mod.rightHeight!);
            const list = cutsByProfile.get(pDef!.id) || [];
            if (cutLeft > 0) {
              for (let k = 0; k < qtyLeft * item.quantity; k++) {
                list.push({
                  len: cutLeft,
                  type: recipe.type,
                  cutStart: rp.cutStart || "90",
                  cutEnd: rp.cutEnd || "90",
                  label: itemCode,
                });
              }
            }
            if (cutRight > 0) {
              for (let k = 0; k < qtyRight * item.quantity; k++) {
                list.push({
                  len: cutRight,
                  type: recipe.type,
                  cutStart: rp.cutStart || "90",
                  cutEnd: rp.cutEnd || "90",
                  label: itemCode,
                });
              }
            }
            cutsByProfile.set(pDef!.id, list);
          } else if (isTopHorizontal) {
            const cutLen = evaluateFormula(rp.formula, inclinedW, modH);
            if (cutLen > 0) {
              const list = cutsByProfile.get(pDef!.id) || [];
              for (let k = 0; k < rp.quantity * item.quantity; k++) {
                list.push({
                  len: cutLen,
                  type: recipe.type,
                  cutStart: rp.cutStart || "90",
                  cutEnd: rp.cutEnd || "90",
                  label: itemCode,
                });
              }
              cutsByProfile.set(pDef!.id, list);
            }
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
            const list = cutsByProfile.get(pDef!.id) || [];

            if (cutBottom > 0 && qtyBottom > 0) {
              for (let k = 0; k < qtyBottom * item.quantity; k++) {
                list.push({
                  len: cutBottom,
                  type: recipe.type,
                  cutStart: rp.cutStart || "90",
                  cutEnd: rp.cutEnd || "90",
                  label: itemCode,
                });
              }
            }
            if (cutTop > 0 && qtyTop > 0) {
              for (let k = 0; k < qtyTop * item.quantity; k++) {
                list.push({
                  len: cutTop,
                  type: recipe.type,
                  cutStart: rp.cutStart || "90",
                  cutEnd: rp.cutEnd || "90",
                  label: itemCode,
                });
              }
            }
            cutsByProfile.set(pDef!.id, list);
          } else {
            const cutLen = evaluateFormula(rp.formula, modW, modH);
            if (cutLen > 0) {
              const list = cutsByProfile.get(pDef!.id) || [];
              for (let k = 0; k < rp.quantity * item.quantity; k++) {
                list.push({
                  len: cutLen,
                  type: recipe.type,
                  cutStart: rp.cutStart || "90",
                  cutEnd: rp.cutEnd || "90",
                  label: itemCode,
                });
              }
              cutsByProfile.set(pDef!.id, list);
            }
          }
        } else {
          if (
            isLeafWidthDependent &&
            mod.leafWidths &&
            mod.leafWidths.length === numLeaves &&
            rp.quantity % numLeaves === 0
          ) {
            const piecesPerLeaf = rp.quantity / numLeaves;
            mod.leafWidths.forEach((lw) => {
              const effectiveW = lw * numLeaves;
              const cutLen = evaluateFormula(rp.formula, effectiveW, modH);
              if (cutLen > 0) {
                const list = cutsByProfile.get(pDef!.id) || [];
                for (let k = 0; k < piecesPerLeaf * item.quantity; k++) {
                  list.push({
                    len: cutLen,
                    type: recipe.type,
                    cutStart: rp.cutStart || "90",
                    cutEnd: rp.cutEnd || "90",
                    label: itemCode,
                  });
                }
                cutsByProfile.set(pDef!.id, list);
              }
            });
          } else {
            const cutLen = evaluatePocketProfileCut(rp, pocketSpecs1, modH);
            const finalQty = resolvePocketQty1(rp, rp.quantity);
            if (cutLen > 0 && finalQty > 0) {
              const list = cutsByProfile.get(pDef.id) || [];
              for (let k = 0; k < finalQty * item.quantity; k++) {
                list.push({
                  len: cutLen,
                  type: recipe.type,
                  cutStart: rp.cutStart || "90",
                  cutEnd: rp.cutEnd || "90",
                  label: itemCode,
                });
              }
              cutsByProfile.set(pDef.id, list);
            }
          }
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
      
      // Calculate assembled/selected mosquito recipe profiles using base opening discounts
      if (item.extras.mosquitero && item.extras.mosquiteroRecipeId && !isMosquiteroRecipe(recipe)) {
        const mosqRecipe = recipes.find(r => r.id === item.extras.mosquiteroRecipeId);
        if (mosqRecipe) {
          const spec = getBaseRecipeMosquiteroSpec(
            recipe,
            modW,
            modH,
            mod.leafAlternative || (mod.isDVH ? "B" : "A"),
            mod.cols || 1,
            mod.rows || 1,
          );
          (mosqRecipe.profiles || []).forEach(rp => {
            if (rp.alternative && rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A"))) return;
            if (isMosquiteroTransomRole(rp.role)) return;
            const pDef = aluminum.find(a => a.id === rp.profileId);
            if (!pDef) return;
            const cutLen = evaluateAssembledMosquiteroProfileCut(
              rp,
              spec,
              mod.cols || 1,
              mod.rows || 1,
            );
            if (cutLen > 0) {
              const list = cutsByProfile.get(pDef.id) || [];
              for (let k = 0; k < rp.quantity * spec.mosqCount * item.quantity; k++) {
                list.push({
                  len: cutLen,
                  type: mosqRecipe.type,
                  cutStart: rp.cutStart || "90",
                  cutEnd: rp.cutEnd || "90",
                  label: itemCode,
                });
              }
              cutsByProfile.set(pDef.id, list);
            }
          });
        }
      }

      
      if (mod.mullions && mod.mullions.length > 0) {
        mod.mullions.forEach((m) => {
          const mulProf = aluminum.find((p) => p.id === (m.profileId || activeMullionId));
          if (mulProf) {
            const matchedRp = recipe.profiles?.find((rp) => rp.profileId === mulProf.id);
            let f = matchedRp?.formula || recipeMullionFormula || "H";
            if (f.toUpperCase().includes("W") && !f.toUpperCase().includes("H")) {
              f = f.replace(/W/gi, "H");
            }
            let cutLen = evaluateFormula(f, modW, modH);
            let qty = Number(matchedRp?.quantity || recipeMullionQty || 1);
            
            if (recipe.type === "Piel de Vidrio") {
              f = f.replace(/NX/gi, "1").replace(/NY/gi, "1");
              cutLen = evaluateFormula(f, modW, modH, 1, 1);
            }

            if (cutLen > 0) {
              const list = cutsByProfile.get(mulProf.id) || [];
              for (let k = 0; k < qty * item.quantity; k++) {
                list.push({
                  len: cutLen,
                  type: "Parante / Travesaño Vertical",
                  cutStart: matchedRp?.cutStart || "90",
                  cutEnd: matchedRp?.cutEnd || "90",
                  label: itemCode,
                });
              }
              cutsByProfile.set(mulProf.id, list);

              // 2 Contravidrios extra del mismo largo que el parante / travesaño vertical por cada tipo de contravidrio en la receta
              usedGlazingBeadIds.forEach((gbId) => {
                const gbList = cutsByProfile.get(gbId) || [];
                for (let k = 0; k < 2 * item.quantity; k++) {
                  gbList.push({
                    len: cutLen,
                    type: "Contravidrio Extra Travesaño Vertical",
                    cutStart: "45",
                    cutEnd: "45",
                    label: itemCode,
                  });
                }
                cutsByProfile.set(gbId, gbList);
              });
            }
          }
        });
        
        // Agregar los 2 marcos laterales (columnas de los extremos) SOLO para Piel de Vidrio / Frente Integral
        const isCurtainWall = recipe.type === "Piel de Vidrio" || (recipe.name && (recipe.name.toLowerCase().includes("piel de vidrio") || recipe.name.toLowerCase().includes("frente integral")));
        if (mullionTemplate && isCurtainWall) {
          const pDef = aluminum.find((p) => p.id === mullionTemplate.profileId);
          if (pDef) {
            let f = recipeMullionFormula;
            let cutLen = evaluateFormula(f, modW, modH);
            let qty = 2 * recipeMullionQty;
            
            f = f.replace(/NX/gi, "1").replace(/NY/gi, "1");
            cutLen = evaluateFormula(f, modW, modH, 1, 1);

            if (cutLen > 0) {
              const list = cutsByProfile.get(pDef.id) || [];
              for (let k = 0; k < qty * item.quantity; k++) {
                list.push({
                  len: cutLen,
                  type: "Columna Lateral",
                  cutStart: "90",
                  cutEnd: "90",
                  label: itemCode,
                });
              }
              cutsByProfile.set(pDef.id, list);
            }
          }
        }
      }

      if (mod.transoms && mod.transoms.length > 0) {
        mod.transoms.forEach((t) => {
          const trProf = aluminum.find((p) => p.id === (activeTransomId || t.profileId));
          if (trProf) {
            let f = t.formula || recipeTransomFormula;
            let cutLen =
              evaluateFormula(f, modW, modH) +
              (f.toUpperCase().includes("W") ? pocketSpecs1.deltaPerLeafMm : 0);
            let qty = recipeTransomQty;
            
            if (recipe.type === "Piel de Vidrio") {
              const currentCols = mod.mullions && mod.mullions.length > 0 ? mod.mullions.length + 1 : (mod.cols || 1);
              f = f.replace(/NX/gi, "1").replace(/NY/gi, "1");
              const paneW = modW / currentCols;
              cutLen = evaluateFormula(f, paneW, modH, 1, 1);
              qty = currentCols * recipeTransomQty;
            }
            
            if (cutLen > 0) {
              const list = cutsByProfile.get(trProf.id) || [];
              for (let k = 0; k < qty * item.quantity; k++) {
                list.push({
                  len: cutLen,
                  type: "Travesaño",
                  cutStart: "90",
                  cutEnd: "90",
                  label: itemCode,
                });
              }
              cutsByProfile.set(trProf.id, list);
            }

            // 2 Contravidrios extra del mismo largo que el travesaño por cada tipo de contravidrio en la receta
            usedGlazingBeadIds.forEach((gbId) => {
              const list = cutsByProfile.get(gbId) || [];
              for (let k = 0; k < 2 * item.quantity; k++) {
                list.push({
                  len: cutLen,
                  type: "Contravidrio Extra Travesaño",
                  cutStart: "45",
                  cutEnd: "45",
                  label: itemCode,
                });
              }
              cutsByProfile.set(gbId, list);
            });
          }
        });
      }

      if (mod.isDVH && effectiveCameraId) {
         const { profiles: rawDvhProfs } = getDVHExtras(recipes, mod.isDVH, dvhInputs, undefined, aluminum);
         const dvhProfs = filterDVHProfiles(rawDvhProfs, mod.isDVH, effectiveCameraId, dvhInputs, aluminum) as any[];
         const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
         panes.forEach(pane => {
             if (pane.isBlind) return;
             dvhProfs.forEach(rp => {
                 let pDef = aluminum.find((a) => a.id === rp.profileId);
                 if (!pDef) return;
                 let length = evaluateFormula(rp.formula, pane.w, pane.h);
                 const list = cutsByProfile.get(pDef.id) || [];
                 for (let k = 0; k < item.quantity * Number(rp.quantity || 1) * 2; k++) {
                     list.push({
                         len: length,
                         type: pDef.detail,
                         cutStart: rp.cutStart?.toString() || "90",
                         cutEnd: rp.cutEnd?.toString() || "90",
                         label: itemCode,
                     });
                 }
                 cutsByProfile.set(pDef.id, list);
             });
         });
      }

      const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
      const panesCountPerLeaf = (mod.transoms && mod.transoms.length > 0) ? mod.transoms.length + 1 : 1;
      panes.forEach((p, pIdx) => {
        if (p.isBlind) {
          const sectionIdx = pIdx % panesCountPerLeaf;
          const bpId = mod.blindPaneIds?.[sectionIdx];
          const bp = blindPanels.find((x) => x.id === bpId);
          const slatId = mod.slatProfileIds?.[sectionIdx] || (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml") ? (bp.aluminumProfileId || aluminum.find(a => a.code && a.code.trim().toLowerCase() === bp.code.trim().toLowerCase())?.id) : null);
          
          if (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml") && !slatId) {
            // It's a slat-like panel but not linked to an aluminum profile
            const thickness = bp.thickness > 0 ? bp.thickness : 120;
            const numSlats = Math.ceil(p.h / thickness);
            const list = cutsByProfile.get(bp.id) || [];
            for (let k = 0; k < numSlats * item.quantity; k++) {
              list.push({
                len: p.w,
                type: "Tablilla",
                cutStart: "90",
                cutEnd: "90",
                label: itemCode,
              });
            }
            cutsByProfile.set(bp.id, list);
          }
          
          if (slatId) {
            const slatProf = aluminum.find((a) => a.id === slatId || (a.code && a.code.trim().toLowerCase() === slatId.trim().toLowerCase()));
            if (slatProf) {
              const thickness = slatProf.thickness > 0 ? slatProf.thickness : (bp && bp.thickness > 0 ? bp.thickness : 120);
              const numSlats = Math.ceil(p.h / thickness);
              const list = cutsByProfile.get(slatProf.id) || [];
              for (let k = 0; k < numSlats * item.quantity; k++) {
                list.push({
                  len: p.w,
                  type: "Tablilla",
                  cutStart: "90",
                  cutEnd: "90",
                  label: itemCode,
                });
              }
              cutsByProfile.set(slatProf.id, list);
            }
          }
        }
      });

      // Lógica de Pasamanos (Baranda)
      if (mod.handrailProfileId) {
        const hrProfile = aluminum.find((p) => p.id === mod.handrailProfileId);
        if (hrProfile) {
          const list = cutsByProfile.get(hrProfile.id) || [];
          // El largo del pasamano es el ancho del módulo
          for (let k = 0; k < item.quantity; k++) {
            list.push({
              len: modW,
              type: "Pasamano",
              cutStart: "90",
              cutEnd: "90",
              label: itemCode,
            });
          }
          cutsByProfile.set(hrProfile.id, list);
        }
      }
    });

    // Lógica Tapajuntas Unificada (Exclusivo recetas suplementarias): Solo si está activado
    if (item.extras.tapajuntas) {
      const firstRecipe = recipes.find(
        (r) => r.id === validModules[0]?.recipeId,
      );
      const { profile: tjProfile } = resolveSelectedTapajuntasProfile(
        item.extras,
        firstRecipe,
        recipes,
        aluminum,
      );

      if (tjProfile) {
        const list = cutsByProfile.get(tjProfile.id) || [];
        const tjThick = Number(tjProfile.thickness || 30);
        const { top, bottom, left, right } = item.extras.tapajuntasSides;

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
          const minX = Math.min(...validModules.map((m) => m.x));
          const minY = Math.min(...validModules.map((m) => m.y));
          const maxX = Math.max(...validModules.map((m) => m.x));
          const maxY = Math.max(...validModules.map((m) => m.y));
          const colRatios = item.composition.colRatios || [];
          const rowRatios = item.composition.rowRatios || [];
          const isManualDim = item.composition.isManualDim;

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

        if (top) {
          const baseLen = isTrap ? inclinedTJTop : item.width;
          for (let k = 0; k < item.quantity; k++)
            list.push({
              len: baseLen + (left ? tjThick : 0) + (right ? tjThick : 0),
              type: "TJ Perímetro",
              cutStart: "45",
              cutEnd: "45",
              label: itemCode,
            });
        }
        if (bottom) {
          for (let k = 0; k < item.quantity; k++)
            list.push({
              len: item.width + (left ? tjThick : 0) + (right ? tjThick : 0),
              type: "TJ Perímetro",
              cutStart: "45",
              cutEnd: "45",
              label: itemCode,
            });
        }
        if (left) {
          for (let k = 0; k < item.quantity; k++)
            list.push({
              len: lh + (top ? tjThick : 0) + (bottom ? tjThick : 0),
              type: "TJ Perímetro",
              cutStart: "45",
              cutEnd: "45",
              label: itemCode,
            });
        }
        if (right) {
          for (let k = 0; k < item.quantity; k++)
            list.push({
              len: rh + (top ? tjThick : 0) + (bottom ? tjThick : 0),
              type: "TJ Perímetro",
              cutStart: "45",
              cutEnd: "45",
              label: itemCode,
            });
        }

        // Sobrantes por desnivel solo en conjuntos activos
        if (isSet && item.composition.colRatios.length > 1) {
          for (let x = minX; x < maxX; x++) {
            for (let y = minY; y <= maxY; y++) {
              const mL = validModules.find((m) => m.x === x && m.y === y);
              const mR = validModules.find((m) => m.x === x + 1 && m.y === y);
              if (mL && mR) {
                let diff = 0;
                if (isManualDim && mL.manualOffsetY !== undefined && mR.manualOffsetY !== undefined && mL.height !== undefined && mR.height !== undefined) {
                  const y1 = mL.manualOffsetY;
                  const h1 = mL.height;
                  const y2 = mR.manualOffsetY;
                  const h2 = mR.height;
                  diff = Math.abs(y1 - y2) + Math.abs((y1 + h1) - (y2 + h2));
                } else {
                  const hL = isManualDim && mL.height ? mL.height : Number(rowRatios[y - minY] || 0);
                  const hR = isManualDim && mR.height ? mR.height : Number(rowRatios[y - minY] || 0);
                  diff = Math.abs(hL - hR);
                }
                if (diff > 5) {
                  for (let k = 0; k < item.quantity; k++) {
                    list.push({
                      len: diff,
                      type: "TJ Sobrante Desnivel",
                      cutStart: "90",
                      cutEnd: "90",
                      label: itemCode,
                    });
                  }
                }
              }
            }
          }
        }
        if (isSet && item.composition.rowRatios.length > 1) {
          for (let y = minY; y < maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              const mT = validModules.find((m) => m.x === x && m.y === y);
              const mB = validModules.find((m) => m.x === x && m.y === y + 1);
              if (mT && mB) {
                let diff = 0;
                if (isManualDim && mT.manualOffsetX !== undefined && mB.manualOffsetX !== undefined && mT.width !== undefined && mB.width !== undefined) {
                  const x1 = mT.manualOffsetX;
                  const w1 = mT.width;
                  const x2 = mB.manualOffsetX;
                  const w2 = mB.width;
                  diff = Math.abs(x1 - x2) + Math.abs((x1 + w1) - (x2 + w2));
                } else {
                  const wT = isManualDim && mT.width ? mT.width : Number(colRatios[x - minX] || 0);
                  const wB = isManualDim && mB.width ? mB.width : Number(colRatios[x - minX] || 0);
                  diff = Math.abs(wT - wB);
                }
                if (diff > 5) {
                  for (let k = 0; k < item.quantity; k++) {
                    list.push({
                      len: diff,
                      type: "TJ Sobrante Ancho",
                      cutStart: "90",
                      cutEnd: "90",
                      label: itemCode,
                    });
                  }
                }
              }
            }
          }
        }
        cutsByProfile.set(tjProfile.id, list);
      }
    }

    if (item.couplingProfileId && isSet) {
      const list = cutsByProfile.get(item.couplingProfileId) || [];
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
              const cutLen = Math.min(hL, hR);
              const idxL = validModules.indexOf(mL);
              const coupLabel = getModuleLabel(itemCode, isSet, idxL);
              for (let k = 0; k < item.quantity; k++) {
                list.push({
                   len: cutLen,
                   type: "Acople V",
                   cutStart: "90",
                   cutEnd: "90",
                   label: coupLabel,
                });
              }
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
              const cutLen = Math.min(wT, wB);
              const idxT = validModules.indexOf(mT);
              const coupLabel = getModuleLabel(itemCode, isSet, idxT);
              for (let k = 0; k < item.quantity; k++) {
                list.push({
                   len: cutLen,
                   type: "Acople H",
                   cutStart: "90",
                   cutEnd: "90",
                   label: coupLabel,
                });
              }
            }
          }
        }
      }
      cutsByProfile.set(item.couplingProfileId, list);
    }
  });
  // Convert cutsByProfile Map to an array of profiles with their cuts, and separate cameras
  const profilesWithCuts: {
    profileId: string;
    profile: any;
    cuts: any[];
  }[] = [];

  cutsByProfile.forEach((cuts, profileId) => {
    let profile = aluminum.find((p) => p.id === profileId) as any;
    if (!profile) {
      const bp = blindPanels.find((x) => x.id === profileId);
      if (bp) {
        profile = { id: bp.id, code: bp.code, detail: bp.detail, barLength: 6 };
      }
    }
    if (profile && cuts.length > 0) {
      profilesWithCuts.push({ profileId, profile, cuts });
    }
  });

  const isCameraProfile = (prof: any) => {
    if (!prof) return false;
    const code = String(prof.code || "").toLowerCase();
    const detail = String(prof.detail || "").toLowerCase();
    return code.includes("cmra") || code.includes("camara") || code.includes("cámara");
  };

  const normalProfiles = profilesWithCuts.filter((item) => !isCameraProfile(item.profile));
  const cameraProfiles = profilesWithCuts.filter((item) => isCameraProfile(item.profile));
  const orderedProfilesWithCuts = [...normalProfiles, ...cameraProfiles];

  let y = 40;
  orderedProfilesWithCuts.forEach(({ profile, cuts }) => {
    const isCam = isCameraProfile(profile);
    const barLenMm =
      profile.barLength > 100 ? profile.barLength : profile.barLength * 1000;
    const discW = Number(config.discWidth || 0);

    type OptCut = (typeof cuts)[number] & {
      isFullBarSegment?: boolean;
      isContinuityRemainder?: boolean;
      partIndex?: number;
      partTotal?: number;
      originalLen?: number;
      prevBar?: number;
      nextBar?: number;
      nextLen?: number;
      contTag?: string;
    };

    cuts.sort((a, b) => b.len - a.len);

    const hasOversizeCut = cuts.some((c) => c.len > barLenMm);
    const maxCutInProfile = cuts.reduce((mx, c) => Math.max(mx, c.len), 0);

    // 1. Separar cortes que superan el largo de barra en tramos completos + remanente de continuidad
    const fullBarBins: OptCut[][] = [];
    const packableCuts: OptCut[] = [];
    const segmentChains: OptCut[][] = [];

    cuts.forEach((cut) => {
      if (cut.len > barLenMm) {
        const partTotal = Math.ceil(cut.len / barLenMm);
        const chain: OptCut[] = [];
        let remaining = roundPocketMm(cut.len);

        for (let partIdx = 1; partIdx <= partTotal; partIdx++) {
          const isFirst = partIdx === 1;
          const isLast = partIdx === partTotal;
          const segLen = isLast ? roundPocketMm(remaining) : barLenMm;
          remaining = roundPocketMm(remaining - segLen);

          const seg: OptCut = {
            ...cut,
            len: segLen,
            cutStart: isFirst ? cut.cutStart : "90",
            cutEnd: isLast ? cut.cutEnd : "90",
            isFullBarSegment: !isLast,
            isContinuityRemainder: isLast && partTotal > 1,
            partIndex: partIdx,
            partTotal,
            originalLen: roundPocketMm(cut.len),
          };
          chain.push(seg);
          if (!isLast) {
            fullBarBins.push([seg]);
          } else {
            packableCuts.push(seg);
          }
        }
        segmentChains.push(chain);
      } else {
        packableCuts.push({ ...cut });
      }
    });

    // 2. Empaquetar cortes normales y remanentes de continuidad en las barras restantes
    packableCuts.sort((a, b) => {
      if (b.len !== a.len) return b.len - a.len;
      return (a.prevBar || 0) - (b.prevBar || 0);
    });

    const packedBins: OptCut[][] = [];
    packableCuts.forEach((cut) => {
      let placed = false;
      for (let i = 0; i < packedBins.length; i++) {
        const used = packedBins[i].reduce((acc, c) => acc + c.len + discW, 0);
        const needed = packedBins[i].length === 0 ? cut.len : cut.len + discW;
        if (used + needed <= barLenMm) {
          packedBins[i].push(cut);
          placed = true;
          break;
        }
      }
      if (!placed) packedBins.push([cut]);
    });

    const bins: OptCut[][] = [...fullBarBins, ...packedBins];

    // 3. Resolver referencias cruzadas de barra origen/destino para cada cadena de continuidad
    const segToBarNum = new Map<OptCut, number>();
    bins.forEach((bin, idx) => {
      bin.forEach((seg) => segToBarNum.set(seg, idx + 1));
    });

    segmentChains.forEach((chain) => {
      for (let i = 0; i < chain.length; i++) {
        const cur = chain[i];
        if (i > 0) {
          cur.prevBar = segToBarNum.get(chain[i - 1]);
        }
        if (i < chain.length - 1) {
          cur.nextBar = segToBarNum.get(chain[i + 1]);
          cur.nextLen = chain[i + 1].len;
        }
      }
    });

    // Asignar etiqueta corta secuencial (C1, C2...) a cada remanente de continuidad
    let contCounter = 0;
    bins.forEach((bin) => {
      bin.forEach((seg) => {
        if (seg.isContinuityRemainder) {
          contCounter += 1;
          seg.contTag = `C${contCounter}`;
        }
      });
    });

    if (y > 165) {
      doc.addPage();
      y = 30;
    }
    doc.setFillColor(
      hasOversizeCut ? 254 : 241,
      hasOversizeCut ? 243 : 245,
      hasOversizeCut ? 199 : 249,
    );
    doc.rect(10, y - 5, pageWidth - 20, 8, "F");
    doc.setTextColor(
      hasOversizeCut ? 146 : 30,
      hasOversizeCut ? 64 : 41,
      hasOversizeCut ? 14 : 59,
    );
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    const barLenM =
      profile.barLength > 100 ? profile.barLength / 1000 : profile.barLength;
    doc.text(
      `PERFIL: ${profile.code} - ${profile.detail} (Largo Barra: ${barLenM}m) | BARRAS REQUERIDAS: ${bins.length}${hasOversizeCut ? ` | ALERTA CORTE (${formatPocketMm(maxCutInProfile)} mm > ${barLenMm} mm)` : ""}`,
      15,
      y + 1,
    );
    if (hasOversizeCut) {
      y += 9;
      doc.setFontSize(7.5);
      doc.setTextColor(180, 83, 9);
      doc.text(
        `ATENCION TALLER: Largo (${formatPocketMm(maxCutInProfile)} mm) supera barra estandar de ${barLenMm} mm — Tramos divididos con continuidad marcada para acople/empalme.`,
        15,
        y,
      );
      y += 10;
    } else {
      y += 18;
    }

    bins.forEach((bin, bIdx) => {
      const binContinuities = bin.filter((c) => c.isContinuityRemainder);
      const needsContSummary = binContinuities.length > 0;
      const maxPageY = needsContSummary ? 176 : 185;
      if (y > maxPageY) {
        doc.addPage();
        y = 30;
      }

      const barW = pageWidth - 70;
      const barH = 8;
      doc.setDrawColor(200);
      doc.setFillColor(248, 250, 252);
      doc.rect(15, y, barW, barH, "FD");

      let curX = 15;
      const isSingleFullBar = bin.length === 1 && Boolean(bin[0].isFullBarSegment);

      bin.forEach((cut) => {
        const rawPieceW = (cut.len / barLenMm) * barW;
        const pieceW = Math.min(rawPieceW, Math.max(0, 15 + barW - curX));
        const isFullSeg = Boolean(cut.isFullBarSegment);
        const isContRem = Boolean(cut.isContinuityRemainder);

        if (isFullSeg) {
          doc.setFillColor(217, 119, 6);
        } else if (isContRem) {
          doc.setFillColor(245, 158, 11);
        } else if (isCam) {
          doc.setFillColor(245, 158, 11);
        } else {
          doc.setFillColor(100, 149, 237);
        }

        if (pieceW > 0) {
          if (cut.cutStart === "90" && cut.cutEnd === "90") {
            doc.rect(curX, y, pieceW, barH, "F");
          } else {
            drawGeometricPiece(
              doc,
              curX,
              y,
              pieceW,
              barH,
              cut.cutStart,
              cut.cutEnd,
            );
          }

          if (isContRem) {
            // Trama diagonal exacta (x + y = c) y borde punteado ámbar oscuro para identificar continuidad
            doc.setDrawColor(146, 64, 14);
            doc.setLineWidth(0.25);
            const stripeStep = 2.6;
            for (let c = stripeStep; c < pieceW + barH; c += stripeStep) {
              const lx1 = Math.max(0, c - barH);
              const ly1 = c - lx1;
              const lx2 = Math.min(pieceW, c);
              const ly2 = c - lx2;
              if (lx2 > lx1) {
                doc.line(curX + lx1, y + ly1, curX + lx2, y + ly2);
              }
            }
            if (cut.cutStart === "90" && cut.cutEnd === "90") {
              doc.setLineDashPattern([1.2, 0.8], 0);
              doc.setLineWidth(0.45);
              doc.rect(curX, y, pieceW, barH, "S");
              doc.setLineDashPattern([], 0);
            }
          } else {
            doc.setDrawColor(255);
            doc.setLineWidth(0.3);
            if (isFullSeg) {
              doc.setDrawColor(180, 83, 9);
              doc.rect(curX, y, pieceW, barH, "S");
            }
          }
        }

        const isHighlighted = isFullSeg || isContRem;
        doc.setTextColor(
          isHighlighted ? 146 : 0,
          isHighlighted ? 64 : 0,
          isHighlighted ? 14 : 0,
        );

        if (pieceW > 2) {
          if (isFullSeg) {
            doc.setFontSize(8.5);
            doc.setFont("helvetica", "bold");
            const topText = `${formatPocketMm(cut.len)} (${cut.partIndex}/${cut.partTotal} de ${formatPocketMm(cut.originalLen || cut.len)})`;
            doc.text(topText, curX + pieceW / 2, y - 1.2, { align: "center" });
            doc.setFontSize(7);
            const bottomText = cut.nextBar
              ? `${cut.label} · CONT. -> B#${cut.nextBar}`
              : cut.label;
            doc.text(bottomText, curX + pieceW / 2, y + barH + 4, {
              align: "center",
            });
          } else if (isContRem) {
            doc.setFontSize(pieceW >= 12 ? 8 : 6.5);
            doc.setFont("helvetica", "bold");
            doc.text(`${formatPocketMm(cut.len)}`, curX + pieceW / 2, y - 1.2, {
              align: "center",
            });
            doc.setFontSize(pieceW >= 16 ? 6.2 : 5.6);
            const shortLabel =
              pieceW >= 15
                ? `CONT. B#${cut.prevBar ?? "?"}`
                : cut.contTag || `B#${cut.prevBar ?? "?"}`;
            doc.text(shortLabel, curX + pieceW / 2, y + barH + 3.8, {
              align: "center",
            });
          } else {
            doc.setFontSize(9);
            doc.setFont("helvetica", "bold");
            doc.text(`${formatPocketMm(cut.len)}`, curX + pieceW / 2, y - 1, {
              align: "center",
            });
            doc.setFontSize(7);
            doc.text(cut.label, curX + pieceW / 2, y + barH + 4, {
              align: "center",
            });
          }
        }
        curX += pieceW + (discW / barLenMm) * barW;
      });

      const totalUsed = isSingleFullBar
        ? barLenMm
        : bin.reduce((a, b) => a + b.len + discW, 0);
      const scrap = Math.max(0, barLenMm - totalUsed);

      doc.setFontSize(8);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(
        isSingleFullBar ? 180 : 100,
        isSingleFullBar ? 83 : 100,
        isSingleFullBar ? 9 : 100,
      );
      doc.text(`B#${bIdx + 1}`, 8, y + 5);

      if (isSingleFullBar && bin[0].nextBar) {
        const seg = bin[0];
        doc.text(
          `CONT. +${formatPocketMm(seg.nextLen || 0)} mm -> B#${seg.nextBar}`,
          15 + barW + 5,
          y + 5,
        );
      } else {
        doc.text(
          `SCRAP: ${formatPocketMm(roundPocketMm(scrap))} mm`,
          15 + barW + 5,
          y + 5,
        );
      }

      if (needsContSummary) {
        const summaryParts = binContinuities.map(
          (c) =>
            `${c.contTag ? `${c.contTag}: ` : ""}Cont. B#${c.prevBar ?? "?"} (+${formatPocketMm(c.len)} mm · ${c.label} ${c.partIndex}/${c.partTotal} de ${formatPocketMm(c.originalLen || c.len)} mm)`,
        );
        doc.setFontSize(6.8);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(146, 64, 14);
        const summaryLine = `CONTINUIDAD: ${summaryParts.join("  |  ")}`;
        const wrapped = doc.splitTextToSize(summaryLine, barW);
        doc.text(wrapped, 15, y + barH + 8.5);
        y += 23 + (wrapped.length - 1) * 3.5;
      } else {
        y += 24;
      }
    });
    y += 10;
  });
  doc.save(`Cortes_Barras_${quote.clientName}.pdf`);
};

export const generateMaterialsOrderPDF = (
  quote: Quote,
  recipes: ProductRecipe[],
  aluminum: AluminumProfile[],
  accessories: Accessory[],
  glasses: Glass[],
  dvhInputs: DVHInput[],
  config: GlobalConfig,
  blindPanels: BlindPanel[],
  treatments?: Treatment[],
) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 0, pageWidth, 25, "F");
  doc.setTextColor(255);
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("PEDIDO DE MATERIALES CONSOLIDADO", 15, 12);
  doc.setFontSize(8);
  doc.text(
    `OBRA: ${quote.clientName.toUpperCase()} | FECHA: ${new Date().toLocaleDateString()}`,
    15,
    18,
  );
  let currentY = 35;
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(11);
  doc.text("1. PERFILERÍA DE ALUMINIO (BARRAS COMPLETAS)", 15, currentY);
  currentY += 5;
  const aluSummary = new Map<
    string,
    { code: string; detail: string; totalMm: number; barLength: number; weightPerMeter?: number; colorName: string }
  >();
  quote.items.forEach((item) => {
    const treatment = (treatments || []).find((t) => t.id === item.colorId);
    const colorName = treatment ? treatment.name : "Natural";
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
    validModules.forEach((mod) => {
      const recipe = recipes.find((r) => r.id === mod.recipeId);
      if (!recipe) return;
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
        ? Math.sqrt(Math.pow(modW, 2) + Math.pow(mod.rightHeight! - mod.leftHeight!, 2))
        : modW;

      const allTransoms = (recipe.profiles || []).filter(rp => rp.role && rp.role.toLowerCase().includes("trave"));
      const activeTransomId = mod.transomProfileId && allTransoms.some(t => t.profileId === mod.transomProfileId) ? mod.transomProfileId : (allTransoms.length > 0 ? allTransoms[0].profileId : null);
      const transomTemplate = allTransoms.find(t => t.profileId === activeTransomId);
      const recipeTransomFormula = transomTemplate?.formula || recipe.transomFormula || "W";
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
        (allMullions.some((m) => m.profileId === mod.mullionProfileId) || aluminum.some((p) => p.id === mod.mullionProfileId))
          ? mod.mullionProfileId
          : mod.transomProfileId &&
            (allMullions.some((m) => m.profileId === mod.transomProfileId) || aluminum.some((p) => p.id === mod.transomProfileId))
            ? mod.transomProfileId
            : allMullions.length > 0
              ? allMullions[0].profileId
              : (recipe.defaultTransomProfileId || null);
      const mullionTemplate = allMullions.find((m) => m.profileId === activeMullionId);
      let recipeMullionFormula = mullionTemplate?.formula || "H";
      if (recipeMullionFormula.toUpperCase().includes("W") && !recipeMullionFormula.toUpperCase().includes("H")) {
        recipeMullionFormula = recipeMullionFormula.replace(/W/gi, "H");
      }
      const recipeMullionQty = Number(mullionTemplate?.quantity || 1);


      // Cálculo de espesor de vidrio para selección dinámica
      const gOuter = glasses.find((g) => g.id === mod.glassOuterId);
      const gInner = mod.isDVH
        ? glasses.find((g) => g.id === mod.glassInnerId)
        : null;
      const defaultCamInput = dvhInputs.find((i) => i.type === "Cámara") || dvhInputs[0];
      const effectiveCameraId = mod.isDVH ? (mod.dvhCameraId || defaultCamInput?.id) : undefined;
      const dvhCam = mod.isDVH && effectiveCameraId
        ? dvhInputs.find((i) => i.id === effectiveCameraId)
        : null;
      let camThick = 12;
      if (dvhCam) {
        camThick = dvhCam.thickness || 12;
        if (!dvhCam.thickness) {
          const m = dvhCam.detail.match(/(\d+)\s*mm/i);
          if (m) camThick = parseInt(m[1]);
        }
      }
      const getThick = (g: any) => {
        if (!g) return 0;
        if (g.thickness) return g.thickness;
        const m = g.detail.match(/(\d+)\s*mm/i);
        if (m) return parseInt(m[1]);
        const mc = g.code.match(/(\d+)\s*mm/i);
        if (mc) return parseInt(mc[1]);
        return 4;
      };
      const totalGlassThick =
        getThick(gOuter) + (mod.isDVH ? getThick(gInner) + camThick : 0);
      const beadStyle = (item as any).glazingBeadStyle || "Recto";

      const usedGlazingBeadIds = new Set<string>();
      const filteredProfiles2 = filterDVHProfiles(recipe.profiles || [], mod.isDVH, effectiveCameraId, dvhInputs, aluminum) as any[];
      const pocketSpecs2 = resolvePocketSlidingSpecs(
        recipe,
        modW,
        modH,
        mod.pocketSliding,
        aluminum,
        (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
      );
      const resolvePocketQty2 = createPocketJambQtyResolver(pocketSpecs2);

      let totalPlainHorizontalMarcoQty = 0;
      filteredProfiles2.filter((rp) => {
        const r = rp.role?.toLowerCase() || "";
        if (r.includes("columna") || r.includes("montante")) return rp.profileId === activeMullionId;
        if (r.includes("trave")) return rp.profileId === activeTransomId;
        return true;
      }).forEach((rp) => {
        if (rp.alternative && rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A")))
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

      filteredProfiles2.filter((rp) => {
        const r = rp.role?.toLowerCase() || "";
        if (r.includes("columna") || r.includes("montante")) return rp.profileId === activeMullionId;
        if (r.includes("trave")) return rp.profileId === activeTransomId;
        return true;
      }).forEach((rp) => {
        if (rp.alternative && rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A")))
          return;
        const role = rp.role?.toLowerCase() || "";
        let p = resolvePocketProfileDefinition(
          rp,
          pocketSpecs2,
          recipe,
          aluminum,
          (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
        );

        // Lógica de Contravidrio Dinámico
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
        if (role.includes("contravidrio") || role.includes("contra")) usedGlazingBeadIds.add(p.id);
        if (role === "travesaño") return;

        // Exclusión centralizada de Tapajuntas en materiales individuales
        const isTJ =
          role.includes("tapa") ||
          String(p.code || "")
            .toUpperCase()
            .includes("TJ") ||
          p.id === recipe.defaultTapajuntasProfileId;
        if (isTJ) return;

        const isMosq =
          role.includes("mosquitero") || p.id === recipe.mosquiteroProfileId;
        if (!isMosquiteroRecipe(recipe) && isMosq && (!item.extras.mosquitero || item.extras.mosquiteroRecipeId)) return;

        if (item.quotingMode === "Solo Marcos") {
           if (role.includes("hoja") || role.includes("contravidrio") || isMosq) return;
        } else if (item.quotingMode === "Solo Hojas") {
           if (role.includes("marco") || role.includes("zócalo") || role.includes("zocalo") || role.includes("acople") || role.includes("columna") || role.includes("viga") || role.includes("encuentro") || role.includes("travesaño") || role.includes("travesano")) return;
        }

        let totalMm = 0;
        if (isTrapezoid) {
          const isContravidrio = role === "contravidrio" || role.includes("contra");
          const isVertical =
            role.includes("jamba") ||
            role.includes("lateral") ||
            role.includes("parante") ||
            role.includes("mocheta") ||
            (!role.includes("cabe") && !role.includes("dintel") && !role.includes("umbra") && !role.includes("zoc") && rp.formula.toUpperCase().includes("H") && !rp.formula.toUpperCase().includes("W"));

          const isTopHorizontal =
            role.includes("dintel") ||
            role.includes("cabezal") ||
            role.includes("superior");

          if (isContravidrio) {
            if (rp.formula.toUpperCase().includes("H") && !rp.formula.toUpperCase().includes("W")) {
              const qtyLeft = Math.ceil(rp.quantity / 2);
              const qtyRight = Math.floor(rp.quantity / 2);
              const cutLeft = evaluateFormula(rp.formula, modW, mod.leftHeight!);
              const cutRight = evaluateFormula(rp.formula, modW, mod.rightHeight!);
              if (cutLeft > 0) totalMm += (cutLeft + config.discWidth) * qtyLeft * item.quantity;
              if (cutRight > 0) totalMm += (cutRight + config.discWidth) * qtyRight * item.quantity;
            } else {
              const qtyBottom = Math.ceil(rp.quantity / 2);
              const qtyTop = Math.floor(rp.quantity / 2);
              const cutBottom = evaluateFormula(rp.formula, modW, modH);
              const cutTop = evaluateFormula(rp.formula, inclinedW, modH);
              if (cutBottom > 0) totalMm += (cutBottom + config.discWidth) * qtyBottom * item.quantity;
              if (cutTop > 0) totalMm += (cutTop + config.discWidth) * qtyTop * item.quantity;
            }
          } else if (isVertical) {
            const qtyLeft = Math.ceil(rp.quantity / 2);
            const qtyRight = Math.floor(rp.quantity / 2);
            const cutLeft = evaluateFormula(rp.formula, modW, mod.leftHeight!);
            const cutRight = evaluateFormula(rp.formula, modW, mod.rightHeight!);
            if (cutLeft > 0) totalMm += (cutLeft + config.discWidth) * qtyLeft * item.quantity;
            if (cutRight > 0) totalMm += (cutRight + config.discWidth) * qtyRight * item.quantity;
          } else if (isTopHorizontal) {
            const cutLen = evaluateFormula(rp.formula, inclinedW, modH);
            if (cutLen > 0) totalMm += (cutLen + config.discWidth) * rp.quantity * item.quantity;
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
              totalMm += (cutBottom + config.discWidth) * qtyBottom * item.quantity;
            }
            if (cutTop > 0 && qtyTop > 0) {
              totalMm += (cutTop + config.discWidth) * qtyTop * item.quantity;
            }
          } else {
            const cutLen = evaluateFormula(rp.formula, modW, modH);
            if (cutLen > 0) totalMm += (cutLen + config.discWidth) * rp.quantity * item.quantity;
          }
        } else {
          const len = evaluatePocketProfileCut(rp, pocketSpecs2, modH);
          const finalQty = resolvePocketQty2(rp, rp.quantity);
          totalMm = finalQty > 0 && len > 0 ? (len + config.discWidth) * finalQty * item.quantity : 0;
        }

        if (totalMm > 0) {
          const key = `${p.id}_${item.colorId || "default"}`;
          const existing = aluSummary.get(key) || {
            code: p.code,
            detail: p.detail,
            totalMm: 0,
            barLength: p.barLength || 6,
            weightPerMeter: p.weightPerMeter || 0,
            colorName: colorName,
          };
          existing.totalMm += totalMm;
          aluSummary.set(key, existing);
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
          const trProf = aluminum.find((p) => p.id === (activeTransomId || t.profileId));
          if (trProf) {
            const f = t.formula || recipeTransomFormula;
            const cutLen =
              evaluateFormula(f, modW, modH) +
              (f.toUpperCase().includes("W") ? pocketSpecs2.deltaPerLeafMm : 0);
            const totalMm =
              (cutLen + config.discWidth) * recipeTransomQty * item.quantity;
            const key = `${trProf.id}_${item.colorId || "default"}`;
            const existing = aluSummary.get(key) || {
              code: trProf.code,
              detail: trProf.detail,
              totalMm: 0,
              barLength: trProf.barLength || 6,
              weightPerMeter: trProf.weightPerMeter || 0,
              colorName: colorName,
            };
            existing.totalMm += totalMm;
            aluSummary.set(key, existing);

            // 2 Contravidrios extra del mismo largo que el travesaño por cada tipo de contravidrio en la receta
            usedGlazingBeadIds.forEach((gbId) => {
              const gbProf = aluminum.find((p) => p.id === gbId);
              if (gbProf) {
                const gbTotalMm =
                  (cutLen + config.discWidth) * 2 * item.quantity;
                const gbKey = `${gbProf.id}_${item.colorId || "default"}`;
                const gbExist = aluSummary.get(gbKey) || {
                  code: gbProf.code,
                  detail: gbProf.detail,
                  totalMm: 0,
                  barLength: gbProf.barLength || 6,
                  weightPerMeter: gbProf.weightPerMeter || 0,
                  colorName: colorName,
                };
                gbExist.totalMm += gbTotalMm;
                aluSummary.set(gbKey, gbExist);
              }
            });
          }
        });
      }

      if (mod.mullions && mod.mullions.length > 0) {
        mod.mullions.forEach((m) => {
          const mulProf = aluminum.find((p) => p.id === (m.profileId || activeMullionId));
          if (mulProf) {
            const matchedRp = recipe.profiles?.find((rp) => rp.profileId === mulProf.id);
            let f = matchedRp?.formula || recipeMullionFormula || "H";
            if (f.toUpperCase().includes("W") && !f.toUpperCase().includes("H")) {
              f = f.replace(/W/gi, "H");
            }
            const cutLen = evaluateFormula(f, modW, modH);
            const qty = Number(matchedRp?.quantity || recipeMullionQty || 1);
            const totalMm =
              (cutLen + config.discWidth) * qty * item.quantity;
            const key = `${mulProf.id}_${item.colorId || "default"}`;
            const existing = aluSummary.get(key) || {
              code: mulProf.code,
              detail: mulProf.detail,
              totalMm: 0,
              barLength: mulProf.barLength || 6,
              weightPerMeter: mulProf.weightPerMeter || 0,
              colorName: colorName,
            };
            existing.totalMm += totalMm;
            aluSummary.set(key, existing);

            // 2 Contravidrios extra del mismo largo que el parante / travesaño vertical por cada tipo de contravidrio en la receta
            usedGlazingBeadIds.forEach((gbId) => {
              const gbProf = aluminum.find((p) => p.id === gbId);
              if (gbProf) {
                const gbTotalMm =
                  (cutLen + config.discWidth) * 2 * item.quantity;
                const gbKey = `${gbProf.id}_${item.colorId || "default"}`;
                const gbExist = aluSummary.get(gbKey) || {
                  code: gbProf.code,
                  detail: gbProf.detail,
                  totalMm: 0,
                  barLength: gbProf.barLength || 6,
                  weightPerMeter: gbProf.weightPerMeter || 0,
                  colorName: colorName,
                };
                gbExist.totalMm += gbTotalMm;
                aluSummary.set(gbKey, gbExist);
              }
            });
          }
        });
      }

      if (mod.isDVH && effectiveCameraId) {
         const { profiles: rawDvhProfs } = getDVHExtras(recipes, mod.isDVH, dvhInputs, accessories, aluminum);
         const dvhProfs = filterDVHProfiles(rawDvhProfs, mod.isDVH, effectiveCameraId, dvhInputs, aluminum) as any[];
         const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
         panes.forEach(pane => {
             if (pane.isBlind) return;
             dvhProfs.forEach(rp => {
                 let pDef = aluminum.find((a) => a.id === rp.profileId);
                 if (!pDef) return;
                 let length = evaluateFormula(rp.formula, pane.w, pane.h);
                 const totalMm = (length + config.discWidth) * Number(rp.quantity || 1) * 2 * item.quantity;
                 const key = `${pDef.id}_${item.colorId || "default"}`;
                 const existing = aluSummary.get(key) || {
                     code: pDef.code,
                     detail: pDef.detail,
                     totalMm: 0,
                     barLength: pDef.barLength || 6,
                     weightPerMeter: pDef.weightPerMeter || 0,
                     colorName: colorName,
                 };
                 existing.totalMm += totalMm;
                 aluSummary.set(key, existing);
             });
         });
      }

      const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
      const visualType = (recipe.visualType || "").toLowerCase();
      let numLeaves = recipe.leaves || 1;
      if (!recipe.leaves) {
        if (
          visualType.includes("sliding_3") ||
          visualType.includes("corrediza_3") ||
          visualType.includes("triple") ||
          visualType.includes("3h")
        )
          numLeaves = 3;
        else if (
          visualType.includes("sliding_4") ||
          visualType.includes("corrediza_4") ||
          visualType.includes("four") ||
          visualType.includes("4h")
        )
          numLeaves = 4;
        else if (
          visualType.includes("sliding") ||
          visualType.includes("corrediza")
        )
          numLeaves = 2;
        else if (
          visualType.includes("double") ||
          visualType.includes("doble") ||
          visualType.includes("2h")
        )
          numLeaves = 2;
      }
      const panesCountPerLeaf = (mod.transoms && mod.transoms.length > 0) ? mod.transoms.length + 1 : 1;
      panes.forEach((p, paneIdx) => {
        if (p.isBlind) {
          const sectionIdx = paneIdx % panesCountPerLeaf;
          const bpId = mod.blindPaneIds?.[sectionIdx];
          const bp = blindPanels.find((x) => x.id === bpId);
          const slatId = mod.slatProfileIds?.[sectionIdx] || (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml") ? (bp.aluminumProfileId || aluminum.find(a => a.code && a.code.trim().toLowerCase() === bp.code.trim().toLowerCase())?.id) : null);
          if (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml") && !slatId) {
            const key = `${bp.id}_${item.colorId || "default"}`;
            const existing = aluSummary.get(key) || {
              code: bp.code,
              detail: bp.detail,
              totalMm: 0,
              barLength: bp.barLength || 6,
              weightPerMeter: bp.weightPerMeter || 0,
              colorName: colorName,
            };
            const thickness = bp.thickness > 0 ? bp.thickness : 120;
            const numSlats = Math.ceil(p.h / thickness);
            existing.totalMm += (p.w + config.discWidth) * numSlats * item.quantity;
            aluSummary.set(key, existing);
          }
          if (slatId) {
            const slatProf = aluminum.find((a) => a.id === slatId || (a.code && a.code.trim().toLowerCase() === slatId.trim().toLowerCase()));
            if (slatProf) {
              const thickness = slatProf.thickness > 0 ? slatProf.thickness : (bp && bp.thickness > 0 ? bp.thickness : 120);
              const numSlats = Math.ceil(p.h / thickness);
              const totalMm =
                (p.w + config.discWidth) * numSlats * item.quantity;
              const key = `${slatProf.id}_${item.colorId || "default"}`;
              const existing = aluSummary.get(key) || {
                code: slatProf.code,
                detail: slatProf.detail,
                totalMm: 0,
                barLength: slatProf.barLength || 6,
                weightPerMeter: slatProf.weightPerMeter || 0,
                colorName: colorName,
              };
              existing.totalMm += totalMm;
              aluSummary.set(key, existing);
            }
          }
        }
      });

      // Lógica de Pasamanos (Baranda)
      if (mod.handrailProfileId) {
        const hrProfile = aluminum.find((p) => p.id === mod.handrailProfileId);
        if (hrProfile) {
          const key = `${hrProfile.id}_${item.colorId || "default"}`;
          const existing = aluSummary.get(key) || {
            code: hrProfile.code,
            detail: hrProfile.detail,
            totalMm: 0,
            barLength: hrProfile.barLength || 6,
            weightPerMeter: hrProfile.weightPerMeter || 0,
            colorName: colorName,
          };
          existing.totalMm += (modW + config.discWidth) * item.quantity;
          aluSummary.set(key, existing);
        }
      }

      // Lógica de Mosquitero Ensamblado (Aluminio usando descuentos de la abertura base)
      if (item.extras.mosquitero && item.extras.mosquiteroRecipeId && !isMosquiteroRecipe(recipe)) {
        const mosqRecipe = recipes.find(r => r.id === item.extras.mosquiteroRecipeId);
        if (mosqRecipe) {
          const spec = getBaseRecipeMosquiteroSpec(
            recipe,
            modW,
            modH,
            mod.leafAlternative || (mod.isDVH ? "B" : "A"),
            mod.cols || 1,
            mod.rows || 1,
          );
          (mosqRecipe.profiles || []).forEach(rp => {
            if (rp.alternative && rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A"))) return;
            if (isMosquiteroTransomRole(rp.role)) return;
            const mp = aluminum.find(a => a.id === rp.profileId);
            if (!mp) return;
            const len = evaluateAssembledMosquiteroProfileCut(
              rp,
              spec,
              mod.cols || 1,
              mod.rows || 1,
            );
            const totalMm = (len + config.discWidth) * rp.quantity * spec.mosqCount * item.quantity;
            const key = `${mp.id}_${item.colorId || "default"}`;
            const existing = aluSummary.get(key) || {
              code: mp.code, 
              detail: mp.detail, 
              totalMm: 0,
              barLength: mp.barLength || 6, 
              weightPerMeter: mp.weightPerMeter || 0,
              colorName: colorName,
            };
            existing.totalMm += totalMm;
            aluSummary.set(key, existing);
          });
        }
      }
    });

    // Sumatoria Unificada de Tapajuntas en el pedido de materiales (Exclusivo recetas suplementarias)
    if (item.extras.tapajuntas && validModules.length > 0) {
      const firstRecipe = recipes.find(
        (r) => r.id === validModules[0].recipeId,
      );
      const { profile: tjProfile } = resolveSelectedTapajuntasProfile(
        item.extras,
        firstRecipe,
        recipes,
        aluminum,
      );

      if (tjProfile) {
        const tjThick = Number(tjProfile.thickness || 30);
        const { top, bottom, left, right } = item.extras.tapajuntasSides;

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
          const minX = Math.min(...validModules.map((m) => m.x));
          const minY = Math.min(...validModules.map((m) => m.y));
          const maxX = Math.max(...validModules.map((m) => m.x));
          const maxY = Math.max(...validModules.map((m) => m.y));
          const colRatios = item.composition.colRatios || [];
          const rowRatios = item.composition.rowRatios || [];
          const isManualDim = item.composition.isManualDim;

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

        let tjLenTotal = 0;
        if (top) {
          const baseLen = isTrap ? inclinedTJTop : item.width;
          tjLenTotal += baseLen + (left ? tjThick : 0) + (right ? tjThick : 0);
        }
        if (bottom)
          tjLenTotal +=
            item.width + (left ? tjThick : 0) + (right ? tjThick : 0);
        if (left)
          tjLenTotal +=
            lh + (top ? tjThick : 0) + (bottom ? tjThick : 0);
        if (right)
          tjLenTotal +=
            rh + (top ? tjThick : 0) + (bottom ? tjThick : 0);

        if (isSet && item.composition.colRatios.length > 1) {
          for (let x = minX; x < maxX; x++) {
            for (let y = minY; y <= maxY; y++) {
              const mL = validModules.find((m) => m.x === x && m.y === y);
              const mR = validModules.find((m) => m.x === x + 1 && m.y === y);
              if (mL && mR) {
                if (isManualDim && mL.manualOffsetY !== undefined && mR.manualOffsetY !== undefined && mL.height !== undefined && mR.height !== undefined) {
                  const y1 = mL.manualOffsetY;
                  const h1 = mL.height;
                  const y2 = mR.manualOffsetY;
                  const h2 = mR.height;
                  tjLenTotal += Math.abs(y1 - y2) + Math.abs((y1 + h1) - (y2 + h2));
                } else {
                  const hL = isManualDim && mL.height ? mL.height : Number(rowRatios[y - minY] || 0);
                  const hR = isManualDim && mR.height ? mR.height : Number(rowRatios[y - minY] || 0);
                  tjLenTotal += Math.abs(hL - hR);
                }
              }
            }
          }
        }
        if (isSet && item.composition.rowRatios.length > 1) {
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
                  tjLenTotal += Math.abs(x1 - x2) + Math.abs((x1 + w1) - (x2 + w2));
                } else {
                  const wT = isManualDim && mT.width ? mT.width : Number(colRatios[x - minX] || 0);
                  const wB = isManualDim && mB.width ? mB.width : Number(colRatios[x - minX] || 0);
                  tjLenTotal += Math.abs(wT - wB);
                }
              }
            }
          }
        }
        const key = `${tjProfile.id}_${item.colorId || "default"}`;
        const existing = aluSummary.get(key) || {
          code: tjProfile.code,
          detail: tjProfile.detail,
          totalMm: 0,
          barLength: tjProfile.barLength || 6,
          weightPerMeter: tjProfile.weightPerMeter || 0,
          colorName: colorName,
        };
        existing.totalMm += (tjLenTotal + config.discWidth) * item.quantity;
        aluSummary.set(key, existing);
      }
    }

    if (item.couplingProfileId && isSet) {
      const p = aluminum.find((a) => a.id === item.couplingProfileId);
      if (p) {
        let totalC = 0;
        if (item.composition.colRatios.length > 1) {
          for (let x = minX; x < maxX; x++) {
            for (let y = minY; y <= maxY; y++) {
              const mL = validModules.find((m) => m.x === x && m.y === y);
              const mR = validModules.find((m) => m.x === x + 1 && m.y === y);
              if (mL && mR) {
                let overlap = 0;
                if (isManualDim && mL.manualOffsetY !== undefined && mR.manualOffsetY !== undefined && mL.height !== undefined && mR.height !== undefined) {
                  const y1 = mL.manualOffsetY;
                  const h1 = mL.height;
                  const y2 = mR.manualOffsetY;
                  const h2 = mR.height;
                  overlap = Math.max(0, Math.min(y1 + h1, y2 + h2) - Math.max(y1, y2));
                } else {
                  const hL = isManualDim && mL.height ? mL.height : Number(rowRatios[y - minY] || 0);
                  const hR = isManualDim && mR.height ? mR.height : Number(rowRatios[y - minY] || 0);
                  overlap = Math.min(hL, hR);
                }
                totalC += overlap;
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
                let overlap = 0;
                if (isManualDim && mT.manualOffsetX !== undefined && mB.manualOffsetX !== undefined && mT.width !== undefined && mB.width !== undefined) {
                  const x1 = mT.manualOffsetX;
                  const w1 = mT.width;
                  const x2 = mB.manualOffsetX;
                  const w2 = mB.width;
                  overlap = Math.max(0, Math.min(x1 + w1, x2 + w2) - Math.max(x1, x2));
                } else {
                  const wT = isManualDim && mT.width ? mT.width : Number(colRatios[x - minX] || 0);
                  const wB = isManualDim && mB.width ? mB.width : Number(colRatios[x - minX] || 0);
                  overlap = Math.min(wT, wB);
                }
                totalC += overlap;
              }
            }
          }
        }
        const bl = p.barLength || 6;
        const key = `${p.id}_${item.colorId || "default"}`;
        const existing = aluSummary.get(key) || {
          code: p.code,
          detail: p.detail,
          totalMm: 0,
          barLength: bl,
          weightPerMeter: p.weightPerMeter || 0,
          colorName: colorName,
        };
        existing.totalMm += (totalC + config.discWidth) * item.quantity;
        aluSummary.set(key, existing);
      }
    }
  });
  let totalAluWeight = 0;
  const aluBody = Array.from(aluSummary.values()).map((s) => {
    const barLenMm = s.barLength > 100 ? s.barLength : s.barLength * 1000;
    const totalBars = Math.ceil(s.totalMm / barLenMm);
    const weight = (s.totalMm / 1000) * (s.weightPerMeter || 0);
    totalAluWeight += weight;
    return [
      s.code,
      s.detail,
      s.colorName,
      `${(s.totalMm / 1000).toFixed(2)} m`,
      `${s.barLength} m`,
      totalBars,
      `${weight.toFixed(2)} Kg`,
    ];
  });
  autoTable(doc, {
    startY: currentY,
    rowPageBreak: 'avoid',
    head: [
      [
        "CÓDIGO",
        "DESCRIPCIÓN",
        "COLOR / ACABADO",
        "METROS TOTALES",
        "LARGO BARRA",
        "BARRAS",
        "PESO (Kg)",
      ],
    ],
    body: aluBody,
    theme: "grid",
    headStyles: { fillColor: [51, 65, 85] },
    styles: { fontSize: 8 },
    columnStyles: { 
      5: { halign: "center", fontStyle: "bold" },
      6: { halign: "right" }
    },
  });
  currentY = (doc as any).lastAutoTable.finalY + 5;
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text(`PESO TOTAL ESTRUCTURAL: ${totalAluWeight.toFixed(2)} Kg`, 15, currentY + 5);
  currentY += 15;
  if (currentY > 250) {
    doc.addPage();
    currentY = 20;
  }
  doc.setFontSize(11);
  doc.text("2. LISTADO DE CRISTALES, PANELES Y TELAS", 15, currentY);
  currentY += 5;
  const fillSummary = new Map<
    string,
    { spec: string; w: number; h: number; qty: number }
  >();
  quote.items.forEach((item) => {
    if (item.quotingMode === "Solo Marcos") return;
    
    item.composition.modules.forEach((mod) => {
      const recipe = recipes.find((r) => r.id === mod.recipeId);
      if (!recipe) return;
      const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
      const visualType = (recipe.visualType || "").toLowerCase();
      let numLeaves = recipe.leaves || 1;
      if (!recipe.leaves) {
        if (
          visualType.includes("sliding_3") ||
          visualType.includes("corrediza_3") ||
          visualType.includes("triple") ||
          visualType.includes("3h")
        )
          numLeaves = 3;
        else if (
          visualType.includes("sliding_4") ||
          visualType.includes("corrediza_4") ||
          visualType.includes("four") ||
          visualType.includes("4h")
        )
          numLeaves = 4;
        else if (
          visualType.includes("sliding") ||
          visualType.includes("corrediza")
        )
          numLeaves = 2;
        else if (
          visualType.includes("double") ||
          visualType.includes("doble") ||
          visualType.includes("2h")
        )
          numLeaves = 2;
      }
      const panesCountPerLeaf = (mod.transoms && mod.transoms.length > 0) ? mod.transoms.length + 1 : 1;
      panes.forEach((pane, paneIdx) => {
        if (pane.isBlind) {
          const sectionIdx = paneIdx % panesCountPerLeaf;
          const bpId = mod.blindPaneIds?.[sectionIdx];
          const bp = blindPanels.find((x) => x.id === bpId);
          const slatId = mod.slatProfileIds?.[sectionIdx] || (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml") ? (bp.aluminumProfileId || aluminum.find(a => a.code && a.code.trim().toLowerCase() === bp.code.trim().toLowerCase())?.id) : null);
          if (slatId) return;
          if (bp && bp.unit === "m2") {
            const key = `CIEGO-${bp.code}-${Math.round(pane.w)}-${Math.round(pane.h)}`;
            const existing = fillSummary.get(key) || {
              spec: `PANEL CIEGO: ${bp.detail}`,
              w: Math.round(pane.w),
              h: Math.round(pane.h),
              qty: 0,
            };
            existing.qty += item.quantity;
            fillSummary.set(key, existing);
          }
          return;
        }
        if (
          recipe.type === "Mosquitero" || 
          visualType.includes("mosquitero")
        ) {
          const spec = "TELA MOSQUITERA";
          const key = `${spec}-${Math.round(pane.w)}-${Math.round(pane.h)}`;
          const existing = fillSummary.get(key) || {
            spec,
            w: Math.round(pane.w),
            h: Math.round(pane.h),
            qty: 0,
          };
          existing.qty += item.quantity;
          fillSummary.set(key, existing);
        } else {
          const gOuter = glasses.find((g) => g.id === mod.glassOuterId);

          if (mod.isDVH) {
            // Outer Glass
            const hasFilm = Boolean(item.extras?.frostedFilm || mod.hasFrostedFilm);
            const hasPolish = Boolean(item.extras?.polishedEdge || mod.hasPolishedEdge);
            let extrasLabel = "";
            if (hasFilm) extrasLabel += " (C/ LÁMINA ESMERILADA)";
            if (hasPolish) extrasLabel += " (C/ BORDE PULIDO)";
            const specOuter = (gOuter?.detail || "Vidrio (Ext)") + extrasLabel;
            const keyOuter = `${specOuter}-${Math.round(pane.w)}-${Math.round(pane.h)}`;
            const existingOuter = fillSummary.get(keyOuter) || {
              spec: specOuter,
              w: Math.round(pane.w),
              h: Math.round(pane.h),
              qty: 0,
            };
            existingOuter.qty += item.quantity;
            fillSummary.set(keyOuter, existingOuter);

            // Inner Glass
            const gInner = glasses.find((g) => g.id === mod.glassInnerId);
            const specInner = gInner?.detail || "Vidrio (Int)";
            const keyInner = `${specInner}-${Math.round(pane.w)}-${Math.round(pane.h)}`;
            const existingInner = fillSummary.get(keyInner) || {
              spec: specInner,
              w: Math.round(pane.w),
              h: Math.round(pane.h),
              qty: 0,
            };
            existingInner.qty += item.quantity;
            fillSummary.set(keyInner, existingInner);
          } else {
            // Single Glass
            const hasFilm = Boolean(item.extras?.frostedFilm || mod.hasFrostedFilm);
            const hasPolish = Boolean(item.extras?.polishedEdge || mod.hasPolishedEdge);
            let extrasLabel = "";
            if (hasFilm) extrasLabel += " (C/ LÁMINA ESMERILADA)";
            if (hasPolish) extrasLabel += " (C/ BORDE PULIDO)";
            const spec = (gOuter?.detail || "VS") + extrasLabel;
            const key = `${spec}-${Math.round(pane.w)}-${Math.round(pane.h)}`;
            const existing = fillSummary.get(key) || {
              spec,
              w: Math.round(pane.w),
              h: Math.round(pane.h),
              qty: 0,
            };
            existing.qty += item.quantity;
            fillSummary.set(key, existing);
          }
        }
      });
      
      // Detalle de Lámina Esmerilada para Pedido de Materiales
      if (item.extras?.frostedFilm) {
        panes.forEach((pane) => {
          if (!pane.isBlind) {
            const specFilm = "LÁMINA ESMERILADA";
            const pW = Math.round(pane.w);
            const pH = Math.round(pane.h);
            const keyFilm = `${specFilm}-${pW}-${pH}`;
            const existingFilm = fillSummary.get(keyFilm) || {
              spec: specFilm,
              w: pW,
              h: pH,
              qty: 0,
            };
            existingFilm.qty += item.quantity;
            fillSummary.set(keyFilm, existingFilm);
          }
        });
      }

      // Detalle de Borde Pulido para Pedido de Materiales / Taller
      if (item.extras?.polishedEdge) {
        panes.forEach((pane) => {
          if (!pane.isBlind) {
            const specPolish = "BORDE PULIDO";
            const pW = Math.round(pane.w);
            const pH = Math.round(pane.h);
            const keyPolish = `${specPolish}-${pW}-${pH}`;
            const existingPolish = fillSummary.get(keyPolish) || {
              spec: specPolish,
              w: pW,
              h: pH,
              qty: 0,
            };
            existingPolish.qty += item.quantity;
            fillSummary.set(keyPolish, existingPolish);
          }
        });
      }
      
      if (item.extras?.mosquitero) {
        const mosqRecipe = item.extras.mosquiteroRecipeId
          ? recipes.find((r) => r.id === item.extras!.mosquiteroRecipeId)
          : undefined;
        let specName = "TELA MOSQUITERA";
        if (mosqRecipe) {
          specName = "TELA MOSQUITERA (" + (mosqRecipe.name || "ADICIONAL") + ")";
        }
        item.composition.modules.forEach((mod) => {
          const baseRecipe = recipes.find((r) => r.id === mod.recipeId);
          if (!baseRecipe || isMosquiteroRecipe(baseRecipe)) return;
          const { modW, modH } = getModuleDimsInItem(item, mod, aluminum);
          const spec = getBaseRecipeMosquiteroSpec(
            baseRecipe,
            modW,
            modH,
            mod.leafAlternative || (mod.isDVH ? "B" : "A"),
            mod.cols || 1,
            mod.rows || 1,
          );
          const { meshW, meshH } = getAssembledMosquiteroMeshDimensions(
            mosqRecipe,
            spec,
            mod.cols || 1,
            mod.rows || 1,
          );
          const telaW = Math.round(meshW);
          const telaH = Math.round(meshH);
          const key = `${specName}-${telaW}-${telaH}`;
          const existing = fillSummary.get(key) || {
            spec: specName,
            w: telaW,
            h: telaH,
            qty: 0,
          };
          existing.qty += spec.mosqCount * item.quantity;
          fillSummary.set(key, existing);
        });
      }
    });
  });
  const glassBody = Array.from(fillSummary.values()).map((g) => [
    g.spec,
    `${g.w} x ${g.h}`,
    g.qty,
    g.spec === "BORDE PULIDO"
      ? `${((((g.w + g.h) * 2) / 1000) * g.qty).toFixed(2)} ml`
      : `${(((g.w * g.h) / 1000000) * g.qty).toFixed(2)} m2`,
  ]);
  autoTable(doc, {
    startY: currentY,
    rowPageBreak: 'avoid',
    head: [["ESPECIFICACIÓN", "MEDIDA (mm)", "CANTIDAD", "TOTAL M2"]],
    body: glassBody,
    theme: "striped",
    headStyles: { fillColor: [71, 85, 105] },
  });
  currentY = (doc as any).lastAutoTable.finalY + 15;
  if (currentY > 250) {
    doc.addPage();
    currentY = 20;
  }
  doc.setFontSize(11);
  doc.text("3. LISTADO DE HERRAJES, GOMAS Y FELPAS", 15, currentY);
  currentY += 5;
  const accSummary = new Map<
    string,
    { code: string; detail: string; qty: number; isLinear: boolean }
  >();
  const pocketMaterialNotes: string[] = [];
  quote.items.forEach((item, itemIdx) => {
    const { isManualDim, colRatios, rowRatios, couplingDeduction } =
      item.composition;
    const cProfile = item.couplingProfileId
      ? aluminum.find((p) => p.id === item.couplingProfileId)
      : null;
    const realDeduction = Number(cProfile?.thickness ?? couplingDeduction ?? 0);
    const validModules = item.composition.modules.filter(
      (m) => m && typeof m.x === "number" && typeof m.y === "number",
    );
    const minX = validModules.length ? Math.min(...validModules.map((m) => m.x)) : 0;
    const minY = validModules.length ? Math.min(...validModules.map((m) => m.y)) : 0;
    const maxX = validModules.length ? Math.max(...validModules.map((m) => m.x)) : 0;
    const maxY = validModules.length ? Math.max(...validModules.map((m) => m.y)) : 0;

    item.composition.modules.forEach((mod) => {
      const recipe = recipes.find((r) => r.id === mod.recipeId);
      if (!recipe) return;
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
      const pocketSpecsAcc = resolvePocketSlidingSpecs(
        recipe,
        modW,
        modH,
        mod.pocketSliding,
        aluminum,
        (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
      );
      if (pocketSpecsAcc.active) {
        const sidesCount = (pocketSpecsAcc.leftEnabled ? 1 : 0) + (pocketSpecsAcc.rightEnabled ? 1 : 0);
        const topesExist = accSummary.get("POCKET_TOPES_STD") || {
          code: "PKT-TOPE",
          detail: "Tope de goma para bolsillo corredizo (2 por lado activo)",
          qty: 0,
          isLinear: false,
        };
        topesExist.qty += sidesCount * 2 * item.quantity;
        accSummary.set("POCKET_TOPES_STD", topesExist);

        // Felpa adicional en guías de bolsillo si no hay accesorio explícito de marco en la receta
        const hasFrameFelpaInRecipe = (recipe.accessories || []).some((ra) => {
          const a = accessories.find((x) => x.id === ra.accessoryId || x.code === ra.accessoryId);
          const d = `${a?.detail || ""} ${a?.code || ""}`.toLowerCase();
          return d.includes("felpa") && (d.includes("marco") || d.includes("riel"));
        });
        if (!hasFrameFelpaInRecipe && pocketSpecsAcc.totalFrameExtensionMm > 0) {
          const felpaExist = accSummary.get("POCKET_FELPA_EXT") || {
            code: "PKT-FELPA",
            detail: "Felpa adicional por extensión de guías en bolsillo (2 canales)",
            qty: 0,
            isLinear: true,
          };
          felpaExist.qty += (pocketSpecsAcc.totalFrameExtensionMm / 1000) * 2 * item.quantity;
          accSummary.set("POCKET_FELPA_EXT", felpaExist);
        }

        const posLabel = item.itemCode || `POS#${itemIdx + 1}`;
        const extSummary = [
          pocketSpecsAcc.leftEnabled ? `Ext. Izq +${formatPocketMm(pocketSpecsAcc.leftPocketWidthMm)} mm (S=${formatPocketMm(pocketSpecsAcc.leftOverlapMm)})` : null,
          pocketSpecsAcc.rightEnabled ? `Ext. Der +${formatPocketMm(pocketSpecsAcc.rightPocketWidthMm)} mm (S=${formatPocketMm(pocketSpecsAcc.rightOverlapMm)})` : null,
        ].filter(Boolean).join(" | ");
        const barWarn = pocketSpecsAcc.exceedsBarLength
          ? ` | ALERTA: Umbral/Dintel (${formatPocketMm(pocketSpecsAcc.maxFrameCutMm)} mm) > barra ${pocketSpecsAcc.standardBarLengthMm} mm (prever acople/corte especial)`
          : "";
        pocketMaterialNotes.push(
          `${posLabel}: Vano W=${formatPocketMm(modW)} mm | Marco Total=${formatPocketMm(pocketSpecsAcc.frameExtendedW)} mm | ${extSummary}${barWarn}`,
        );
      }

      const { accessories: dvhAccs } = getDVHExtras(recipes, mod.isDVH || false, dvhInputs, accessories, aluminum);
      let activeAccs =
        mod.overriddenAccessories && mod.overriddenAccessories.length > 0
          ? mod.overriddenAccessories
          : recipe.accessories || [];
          
      activeAccs = [...activeAccs, ...dvhAccs.map((a: any) => ({ ...a, isAlternative: false }))];
      activeAccs = filterDVHProfiles(activeAccs, mod.isDVH, mod.dvhCameraId, dvhInputs, accessories) as any[];
      const uniqueAccs: any[] = [];
      activeAccs.forEach(a => {
         if (!uniqueAccs.some(u => u.accessoryId === a.accessoryId)) uniqueAccs.push(a);
      });
      activeAccs = uniqueAccs;

      activeAccs.forEach((ra) => {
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
        
        // Calculate sales, escuadras and butilo quantities
        let calculatedQty = Number(ra.quantity || 0);
        if (mod.isDVH && mod.dvhCameraId) {
           let camInput = dvhInputs.find(c => c.id === mod.dvhCameraId);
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
              const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
              const totalPerimeterMeters = panes.reduce((acc, pane) => {
                 if (pane.isBlind) return acc;
                 return acc + ((Math.max(pane.w || 0, 0) + Math.max(pane.h || 0, 0)) * 2) / 1000;
              }, 0);
              calculatedQty = calculateSalesGrams(totalPerimeterMeters, camThick);
           } else if (acc.detail.toUpperCase().includes('ESCUADRA') || acc.code.toUpperCase().includes('ESCUADRA')) {
              const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
              const panesCount = panes.filter((p) => !p.isBlind).length;
              calculatedQty = Number(ra.quantity || 4) * panesCount;
           } else if (acc.detail.toUpperCase().includes('BUTILO') || acc.code.toUpperCase().includes('BUTILO')) {
              const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
              const totalPerimeterMeters = panes.reduce((acc, pane) => {
                 if (pane.isBlind) return acc;
                 return acc + ((Math.max(pane.w || 0, 0) + Math.max(pane.h || 0, 0)) * 2 * 2) / 1000;
              }, 0);
              calculatedQty = totalPerimeterMeters;
           }
        }
        
        if (calculatedQty <= 0 && ra.quantity > 0) return; // Ignore if calculated to 0

        const isSal = mod.isDVH && mod.dvhCameraId && (acc.detail.toUpperCase().includes('SAL') || acc.code.toUpperCase().includes('SAL') || acc.detail.toUpperCase().includes('TAMIZ'));
        const isEscuadra = mod.isDVH && mod.dvhCameraId && (acc.detail.toUpperCase().includes('ESCUADRA') || acc.code.toUpperCase().includes('ESCUADRA'));
        const isButilo = mod.isDVH && mod.dvhCameraId && (acc.detail.toUpperCase().includes('BUTILO') || acc.code.toUpperCase().includes('BUTILO'));
        const isSpecialDVHAcc = isSal || isEscuadra || isButilo;
        const existing = accSummary.get(acc.id) || {
          code: acc.code,
          detail: acc.detail,
          qty: 0,
          isLinear: ra.isLinear || false,
          isSal: isSal,
        };
        const accDetailLower = `${acc.detail || ""} ${acc.code || ""}`.toLowerCase();
        const isFrameLevelLinear =
          pocketSpecsAcc.active &&
          Boolean(ra.formula?.toUpperCase().includes("W")) &&
          (accDetailLower.includes("marco") ||
            accDetailLower.includes("riel") ||
            accDetailLower.includes("dintel") ||
            accDetailLower.includes("umbral") ||
            accDetailLower.includes("guia") ||
            accDetailLower.includes("guía"));

        if (!isSpecialDVHAcc && ra.isLinear && ra.formula) {
           if (isFrameLevelLinear) {
             const frameBaseW = resolvePocketAccessoryBaseWidth(
               accDetailLower,
               ra.formula,
               modW,
               pocketSpecsAcc,
             );
             const lengthMm = evaluateFormula(ra.formula, frameBaseW, modH || 1000);
             existing.qty += (lengthMm / 1000) * calculatedQty * item.quantity;
           } else {
             const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
             panes.forEach((pane) => {
               const lengthMm = evaluateFormula(
                 ra.formula,
                 pane.w || 1000,
                 pane.h || 1000,
               );
               existing.qty += (lengthMm / 1000) * calculatedQty * item.quantity;
             });
           }
        } else if (!isSpecialDVHAcc && ra.isSpaced && ra.spacingMm && ra.formula) {
           if (isFrameLevelLinear) {
             const frameBaseW = resolvePocketAccessoryBaseWidth(
               accDetailLower,
               ra.formula,
               modW,
               pocketSpecsAcc,
             );
             const lengthMm = evaluateFormula(ra.formula, frameBaseW, modH || 1000);
             const count = Math.ceil(lengthMm / ra.spacingMm);
             existing.qty += count * (calculatedQty === 0 ? 1 : calculatedQty) * item.quantity;
           } else {
             const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
             panes.forEach((pane) => {
               const lengthMm = evaluateFormula(
                 ra.formula,
                 pane.w || 1000,
                 pane.h || 1000,
               );
               const count = Math.ceil(lengthMm / ra.spacingMm);
               existing.qty += count * (calculatedQty === 0 ? 1 : calculatedQty) * item.quantity;
             });
           }
        } else {
           existing.qty += calculatedQty * item.quantity;
        }
        accSummary.set(acc.id, existing);
      });
    });

    if (item.extras.mosquitero && item.extras.mosquiteroRecipeId) {
       const mosqRecipe = recipes.find(r => r.id === item.extras.mosquiteroRecipeId);
       if (mosqRecipe) {
         item.composition.modules.forEach((mod) => {
           const baseRecipe = recipes.find((r) => r.id === mod.recipeId);
           if (!baseRecipe || isMosquiteroRecipe(baseRecipe)) return;
           const { modW, modH } = getModuleDimsInItem(item, mod, aluminum);
           const spec = getBaseRecipeMosquiteroSpec(
             baseRecipe,
             modW,
             modH,
             mod.leafAlternative || (mod.isDVH ? "B" : "A"),
             mod.cols || 1,
             mod.rows || 1,
           );

           (mosqRecipe.accessories || []).forEach(ra => {
             if (ra.isAlternative) return;
             if ((ra.quantity || 0) <= 0) return;
             const acc = accessories.find(a => a.id === ra.accessoryId || a.code === ra.accessoryId);
             if (!acc) return;
             const existing = accSummary.get(acc.id) || { code: acc.code, detail: acc.detail, qty: 0, isLinear: ra.isLinear || false };

             if (ra.isLinear && ra.formula) {
                 const lengthMm = evaluateFormula(ra.formula, spec.mosqW, spec.mosqH);
                 existing.qty += (lengthMm / 1000) * ra.quantity * spec.mosqCount * item.quantity;
             } else if (ra.isSpaced && ra.spacingMm && ra.formula) {
                 const lengthMm = evaluateFormula(ra.formula, spec.mosqW, spec.mosqH);
                 const count = Math.ceil(lengthMm / ra.spacingMm);
                 existing.qty += count * (ra.quantity || 1) * spec.mosqCount * item.quantity;
             } else {
                 existing.qty += ra.quantity * spec.mosqCount * item.quantity;
             }
             accSummary.set(acc.id, existing);
           });
         });
       }
    }

    if (item.extras.tapajuntas && item.composition.modules.length > 0) {
      const firstRecipe = recipes.find(
        (r) => r.id === item.composition.modules[0]?.recipeId,
      );
      const { profile: tjProfile, recipe: tjRecipe } =
        resolveSelectedTapajuntasProfile(
          item.extras,
          firstRecipe,
          recipes,
          aluminum,
        );
      if (tjRecipe?.accessories && tjRecipe.accessories.length > 0) {
        const tjThick = Number(tjProfile?.thickness || 30);
        const { top, bottom, left, right } = item.extras.tapajuntasSides;
        const tjPerimeterMm =
          (top ? item.width + (left ? tjThick : 0) + (right ? tjThick : 0) : 0) +
          (bottom ? item.width + (left ? tjThick : 0) + (right ? tjThick : 0) : 0) +
          (left ? item.height + (top ? tjThick : 0) + (bottom ? tjThick : 0) : 0) +
          (right ? item.height + (top ? tjThick : 0) + (bottom ? tjThick : 0) : 0);

        tjRecipe.accessories.forEach((ra) => {
          if (ra.isAlternative || (ra.quantity || 0) <= 0) return;
          const acc = accessories.find(
            (a) => a.id === ra.accessoryId || a.code === ra.accessoryId,
          );
          if (!acc) return;
          const existing = accSummary.get(acc.id) || {
            code: acc.code,
            detail: acc.detail,
            qty: 0,
            isLinear: ra.isLinear || false,
          };
          if (ra.isLinear) {
            const lengthMm = ra.formula
              ? evaluateFormula(ra.formula, item.width, item.height)
              : tjPerimeterMm;
            existing.qty += (lengthMm / 1000) * (ra.quantity || 1) * item.quantity;
          } else if (ra.isSpaced && ra.spacingMm) {
            const lengthMm = ra.formula
              ? evaluateFormula(ra.formula, item.width, item.height)
              : tjPerimeterMm;
            const count = Math.ceil(lengthMm / ra.spacingMm);
            existing.qty += count * (ra.quantity || 1) * item.quantity;
          } else {
            existing.qty += (ra.quantity || 0) * item.quantity;
          }
          accSummary.set(acc.id, existing);
        });
      }
    }
  });
  const accBody = Array.from(accSummary.values()).map((a: any) => [
    a.code,
    a.detail,
    a.isSal
      ? (a.qty >= 1000 ? `${(a.qty / 1000).toFixed(2)} kg (${a.qty.toFixed(0)} g)` : `${a.qty.toFixed(0)} g`)
      : (a.isLinear || (a.detail && a.detail.toUpperCase().includes('BUTILO')) ? `${a.qty.toFixed(2)} m` : a.qty),
  ]);
  autoTable(doc, {
    startY: currentY,
    rowPageBreak: 'avoid',
    head: [["CÓDIGO", "DESCRIPCIÓN", "CANTIDAD TOTAL"]],
    body: accBody,
    theme: "grid",
    headStyles: { fillColor: [100, 116, 139] },
    styles: { fontSize: 8 },
  });
  if (pocketMaterialNotes.length > 0) {
    let noteY = (doc as any).lastAutoTable.finalY + 10;
    if (noteY > 255) {
      doc.addPage();
      noteY = 20;
    }
    doc.setFillColor(240, 249, 255);
    doc.setDrawColor(14, 165, 233);
    const allLines = [
      ...pocketMaterialNotes,
      "NOTA OBLIGATORIA OBRA/TALLER: Prever tapajuntas desmontable en dintel para mantenimiento y regulacion de carros en sistemas embutidos en bolsillo.",
    ];
    const wrappedLines = allLines.flatMap((l) => doc.splitTextToSize(l, pageWidth - 36));
    const boxH = 12 + wrappedLines.length * 4.5;
    doc.rect(15, noteY, pageWidth - 30, boxH, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(3, 105, 161);
    doc.text("ESPECIFICACIONES TÉCNICAS - CORREDIZAS EN BOLSILLO (POCKET)", 19, noteY + 6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text(wrappedLines, 19, noteY + 11.5);
  }
  doc.save(`Pedido_Consolidado_${quote.clientName}.pdf`);
};

export const generateClientDetailedPDF = (
  quote: Quote,
  config: GlobalConfig,
  recipes: ProductRecipe[],
  glasses: Glass[],
  dvhInputs: DVHInput[],
  treatments: Treatment[],
  accessories: Accessory[],
  blindPanels: BlindPanel[] = [],
  aluminum: AluminumProfile[] = [],
) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  let currentY = 15;
  if (config.companyLogo) {
    try {
      const imgProps = doc.getImageProperties(config.companyLogo);
      const maxW = pageWidth - 40; // 20px margin on each side
      const maxH = 30; // Max height set to 30px
      
      let drawW = imgProps.width;
      let drawH = imgProps.height;
      
      const ratio = Math.min(maxW / drawW, maxH / drawH);
      drawW = drawW * ratio;
      drawH = drawH * ratio;

      doc.addImage(
        config.companyLogo,
        "PNG",
        pageWidth / 2 - drawW / 2,
        currentY,
        drawW,
        drawH,
      );
      currentY += drawH + 10;
    } catch (e) {}
  } else {
    currentY += 10;
  }

  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text(config.companyName || "PRESUPUESTO COMERCIAL", pageWidth / 2, currentY, {
    align: "center",
  });
  currentY += 6;

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text(
    `${config.companyAddress || ""} | Tel: ${config.companyPhone || ""}`,
    pageWidth / 2,
    currentY,
    { align: "center" },
  );
  currentY += 7;

  doc.setDrawColor(230);
  doc.line(20, currentY, pageWidth - 20, currentY);
  currentY += 10;

  doc.setFontSize(10);
  doc.text(`CLIENTE: ${quote.clientName.toUpperCase()}`, 20, currentY);
  doc.text(`FECHA: ${new Date().toLocaleDateString()}`, pageWidth - 20, currentY, {
    align: "right",
  });
  currentY += 10;

  const tableData = quote.items.map((item, idx) => {
    const treatment = treatments.find((t) => t.id === item.colorId);
    const moduleRecipes = item.composition.modules
      .map((m) => recipes.find((r) => r.id === m.recipeId))
      .filter(Boolean);
    const moduleNames = moduleRecipes.map((r) => r?.name);
    const recipeLine = moduleRecipes[0]?.line || "No especificada";
    const isFrenteIntegral = recipeLine.toLowerCase() === "frente integral";
    const compositeName = formatCompositeName(moduleNames, isFrenteIntegral, "Abertura");

    const getModuleInfillDetail = (
      mod: MeasurementModule,
    ): { label: string; hasGlass: boolean } => {
      const recipe = recipes.find((r) => r.id === mod.recipeId);
      if (recipe?.visualType === "mosquitero") {
        return { label: "TELA MOSQUITERA (ALUMINIO)", hasGlass: false };
      }

      const numMullions = mod.mullions?.length || 0;
      const numTransoms = mod.transoms?.length || 0;
      const totalPanes = Math.max(1, (numMullions + 1) * (numTransoms + 1));

      const recipeName = (recipe?.name || "").toLowerCase();
      const isRecipeTablilla =
        recipe?.visualType === "tablilla" ||
        recipe?.visualType === "ciego" ||
        recipeName.includes("tablilla") ||
        recipeName.includes("6216") ||
        recipeName.includes("machimbre");

      const configuredBlindPanes = new Set<number>(mod.blindPanes || []);
      const configuredBlindIds = { ...(mod.blindPaneIds || {}) };
      const configuredSlatIds = { ...(mod.slatProfileIds || {}) };

      if (mod.perLeafConfiguration) {
        Object.values(mod.perLeafConfiguration).forEach((leafConf) => {
          (leafConf.blindPanes || []).forEach((bp) => configuredBlindPanes.add(bp));
          if (leafConf.blindPaneIds) {
            Object.assign(configuredBlindIds, leafConf.blindPaneIds);
          }
          if (leafConf.slatProfileIds) {
            Object.assign(configuredSlatIds, leafConf.slatProfileIds);
          }
        });
      }

      // Check if all panes are blind/slats or if the recipe is explicitly for tablillas/ciego
      const isAllBlind =
        isRecipeTablilla ||
        (configuredBlindPanes.size > 0 &&
          (configuredBlindPanes.size >= totalPanes ||
            Array.from({ length: totalPanes }).every((_, i) =>
              configuredBlindPanes.has(i),
            )));

      const getPaneBlindLabel = (pIdx: number): string => {
        const slatId = configuredSlatIds[pIdx];
        const bpId = configuredBlindIds[pIdx];
        const bp = blindPanels.find((x) => x.id === bpId);
        const effectiveSlatId =
          slatId ||
          (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml")
            ? bp.aluminumProfileId ||
              aluminum.find(
                (a) =>
                  a.code &&
                  a.code.trim().toLowerCase() === bp.code.trim().toLowerCase(),
              )?.id
            : null);

        if (effectiveSlatId) {
          const slatProf = aluminum.find(
            (a) =>
              a.id === effectiveSlatId ||
              (a.code &&
                a.code.trim().toLowerCase() ===
                  effectiveSlatId.trim().toLowerCase()),
          );
          if (slatProf) {
            const detailUpper = (slatProf.detail || "").toUpperCase();
            if (
              detailUpper.includes("TABLILLA") ||
              detailUpper.includes("MACHIMBRE")
            ) {
              return detailUpper;
            }
            return `TABLILLAS (${slatProf.code}${slatProf.detail ? ` - ${slatProf.detail}` : ""})`;
          }
        }

        if (bp) {
          const isSlatLike =
            bp.unit === "ml" ||
            bp.unit?.toLowerCase() === "ml" ||
            /tablilla|machimbre|6216/i.test(bp.detail + " " + bp.code);
          if (isSlatLike) {
            return `TABLILLAS (${bp.detail || bp.code})`;
          }
          return `PANEL CIEGO (${bp.detail || bp.code})`;
        }

        if (isRecipeTablilla) {
          if (recipeName.includes("6216")) {
            return "TABLILLAS TUBULARES (6216)";
          }
          if (
            recipeName.includes("tablilla") ||
            recipeName.includes("machimbre")
          ) {
            return "TABLILLAS";
          }
        }

        return "TABLILLAS";
      };

      // Glass description
      let glassStr = "";
      const gOuter = glasses.find((g) => g.id === mod.glassOuterId);
      if (mod.isDVH) {
        const gInner = glasses.find((g) => g.id === mod.glassInnerId);
        const camera = dvhInputs.find((i) => i.id === mod.dvhCameraId);
        glassStr = `${gOuter?.detail || "?"} / ${camera?.detail || "?"} / ${gInner?.detail || "?"}`;
      } else {
        glassStr = gOuter?.detail || "Simple";
      }
      if (item.extras?.frostedFilm || mod.hasFrostedFilm) {
        glassStr += " + LÁMINA ESMERILADA";
      }
      if (item.extras?.polishedEdge || mod.hasPolishedEdge) {
        glassStr += " + BORDE PULIDO";
      }

      if (isAllBlind) {
        const labels: string[] = [];
        for (let i = 0; i < totalPanes; i++) {
          const l = getPaneBlindLabel(i);
          if (!labels.includes(l)) labels.push(l);
        }
        return {
          label:
            labels.join(", ") ||
            (recipeName.includes("6216")
              ? "TABLILLAS TUBULARES (6216)"
              : "TABLILLAS"),
          hasGlass: false,
        };
      }

      if (configuredBlindPanes.size === 0) {
        return { label: glassStr, hasGlass: true };
      }

      // Mixed: some blind, some glass
      const blindLabels: string[] = [];
      for (const i of configuredBlindPanes) {
        const l = getPaneBlindLabel(i);
        if (!blindLabels.includes(l)) blindLabels.push(l);
      }
      return {
        label: `VIDRIO: ${glassStr} / CIEGO: ${blindLabels.join(", ")}`,
        hasGlass: true,
      };
    };

    const moduleInfillInfos = (item.composition.modules || []).map((m) =>
      getModuleInfillDetail(m),
    );
    const anyModuleHasGlass = moduleInfillInfos.some((info) => info.hasGlass);
    let glassDetailStr = "No definido";
    if (moduleInfillInfos.length === 1) {
      glassDetailStr = moduleInfillInfos[0].label;
    } else if (moduleInfillInfos.length > 1) {
      const uniqueLabels = Array.from(
        new Set(moduleInfillInfos.map((info) => info.label)),
      );
      if (uniqueLabels.length === 1) {
        glassDetailStr = uniqueLabels[0];
      } else {
        glassDetailStr = item.composition.modules
          .map((m, mIdx) => {
            const subCode = getModuleLabel(itemCode, true, mIdx);
            return `${subCode}: ${moduleInfillInfos[mIdx].label}`;
          })
          .join(" | ");
      }
    }

    let topAccessories = "";
    const firstMod = item.composition.modules?.[0];
    if (firstMod) {
      const recipe = recipes.find((r) => r.id === firstMod.recipeId);
      const activeRecipeAccs = firstMod.overriddenAccessories && firstMod.overriddenAccessories.length > 0 
        ? firstMod.overriddenAccessories 
        : (recipe?.accessories || []);

      if (activeRecipeAccs && activeRecipeAccs.length > 0) {
        const accs = activeRecipeAccs
          .filter((ra) => !ra.isAlternative)
          .map((ra) => accessories.find((a) => a.id === ra.accessoryId))
          .filter(Boolean)
          .filter((acc) => acc && !acc.detail.toLowerCase().includes("escuadra"))
          .slice(0, 2)
          .map((acc) => acc?.detail || "")
          .filter(Boolean);
        if (accs.length > 0) {
          topAccessories = `\nAccesorios: ${accs.join(", ")}`;
        }
      }
    }
    const isSet = item.composition.modules.length > 1;
    const itemCode = item.itemCode || `POS#${idx + 1}`;
    let modulesListStr = "";
    if (isSet) {
      const uniqueRecipeNames = new Set(
        item.composition.modules.map(
          (m) => (recipes.find((x) => x.id === m.recipeId)?.name || "Módulo").trim(),
        ),
      );
      if (uniqueRecipeNames.size > 1) {
        const groupedParts: string[] = [];
        let runStartIdx = 0;
        while (runStartIdx < item.composition.modules.length) {
          const currentName =
            recipes.find((x) => x.id === item.composition.modules[runStartIdx].recipeId)?.name ||
            "Módulo";
          let runEndIdx = runStartIdx;
          while (
            runEndIdx + 1 < item.composition.modules.length &&
            (recipes.find((x) => x.id === item.composition.modules[runEndIdx + 1].recipeId)?.name ||
              "Módulo") === currentName
          ) {
            runEndIdx++;
          }
          const firstCode = getModuleLabel(itemCode, true, runStartIdx);
          if (runEndIdx === runStartIdx) {
            groupedParts.push(`   - ${firstCode}: ${currentName}`);
          } else {
            const lastCode = getModuleLabel(itemCode, true, runEndIdx);
            const runCount = runEndIdx - runStartIdx + 1;
            groupedParts.push(`   - ${firstCode}–${lastCode} (${runCount} módulos): ${currentName}`);
          }
          runStartIdx = runEndIdx + 1;
        }
        modulesListStr = `\nComposición:\n${groupedParts.join("\n")}`;
      }
    }
    let desc = `${itemCode}: ${compositeName}\nLínea: ${recipeLine}\nAcabado: ${treatment?.name || "-"}\nLlenado: ${glassDetailStr}${topAccessories}${modulesListStr}`;
    if (item.extras?.mosquitero) desc += `\nAdicional: CON MOSQUITERO`;
    if (item.extras?.frostedFilm && anyModuleHasGlass) desc += `\nAdicional: CON LÁMINA ESMERILADA`;
    if (item.extras?.polishedEdge && anyModuleHasGlass) desc += `\nAdicional: CON BORDE PULIDO`;
    return [
      idx + 1,
      "",
      desc,
      `${item.width} x ${item.height}`,
      item.quantity,
      `$${item.calculatedCost.toLocaleString()}`,
      `$${(item.calculatedCost * item.quantity).toLocaleString()}`,
    ];
  });

  autoTable(doc, {
    startY: currentY,
    rowPageBreak: 'avoid',
    head: [
      [
        "#",
        "DIBUJO",
        "DETALLE TÉCNICO",
        "MEDIDAS",
        "CANT.",
        "UNIT.",
        "SUBTOTAL",
      ],
    ],
    body: tableData,
    theme: "plain",
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: 255,
      fontSize: 8,
      fontStyle: "bold",
    },
    styles: { fontSize: 8, valign: "middle" },
    alternateRowStyles: { fillColor: [249, 250, 251] },
    didDrawCell: (data) => {
      if (data.section === "body" && data.column.index === 1) {
        const item = quote.items[data.row.index];
        if (item && item.previewImage) {
          try {
            const imgProps = doc.getImageProperties(item.previewImage);
            const cellW = data.cell.width - 4;
            const cellH = 30;
            const ratio = Math.min(
              cellW / imgProps.width,
              cellH / imgProps.height,
            );
            const drawW = imgProps.width * ratio;
            const drawH = imgProps.height * ratio;
            const offsetX = (cellW - drawW) / 2;
            const offsetY = (cellH - drawH) / 2;
            doc.setDrawColor(200);
            doc.rect(
              data.cell.x + 2 + offsetX,
              data.cell.y + 2 + offsetY,
              drawW,
              drawH,
              "D",
            );
            const format = (imgProps.fileType || (item.previewImage.includes("png") ? "PNG" : "JPEG")).toUpperCase();
            doc.addImage(
              item.previewImage,
              format,
              data.cell.x + 2 + offsetX,
              data.cell.y + 2 + offsetY,
              drawW,
              drawH,
            );
          } catch (e) {
            console.warn("Error drawing previewImage in PDF table cell:", e);
          }
        }
      }
    },
    columnStyles: {
      1: { cellWidth: 45, minCellHeight: 35 },
      2: { cellWidth: "auto" },
      3: { minCellWidth: 25 },
      6: { halign: "right", fontStyle: "bold" },
    },
  });
  const lastTable = (doc as any).lastAutoTable;
  let finalY = lastTable ? lastTable.finalY + 10 : 200;

  // Add page break if totals don't fit
  if (finalY > doc.internal.pageSize.getHeight() - 40) {
    doc.addPage();
    finalY = 20;
  }
  
  const subtotal = quote.items.reduce(
    (acc, i) => acc + i.calculatedCost * i.quantity,
    0,
  );
  const tax = Math.round(subtotal * (config.taxRate / 100));
  const totalBeforeDiscount = subtotal + tax;
  const discountAmount = quote.discount ? Math.round(totalBeforeDiscount * (quote.discount / 100)) : 0;

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  
  const showSubtotals = tax > 0 || (quote.discount && quote.discount > 0);
  
  if (showSubtotals) {
    doc.text(`Subtotal Neto: $${subtotal.toLocaleString()}`, pageWidth - 20, finalY, { align: "right" });
    finalY += 6;
  }
  
  if (tax > 0) {
    doc.text(`IVA (${config.taxRate}%): $${tax.toLocaleString()}`, pageWidth - 20, finalY, { align: "right" });
    finalY += 6;
  }
  
  if (quote.discount && quote.discount > 0) {
    doc.setTextColor(220, 38, 38); // red
    doc.text(`Descuento (${quote.discount}%): -$${discountAmount.toLocaleString()}`, pageWidth - 20, finalY, { align: "right" });
    doc.setTextColor(0, 0, 0);
    finalY += 6;
  }
  
  finalY += 4;
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(
    `TOTAL FINAL: $${quote.totalPrice.toLocaleString()}`,
    pageWidth - 20,
    finalY,
    { align: "right" },
  );

  if (config.quoteFooterNotes && config.quoteFooterNotes.trim() !== "") {
    finalY += 15;
    doc.setFontSize(8);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(100, 100, 100);
    
    // Split text to fit within page bounds (20 margin on each side)
    const splitNotes = doc.splitTextToSize(config.quoteFooterNotes, pageWidth - 40);
    
    // Automatically add a new page if the notes are too long for the current page
    if (finalY + (splitNotes.length * 4) > doc.internal.pageSize.getHeight() - 15) {
      doc.addPage();
      finalY = 20;
    }
    
    doc.text(splitNotes, 20, finalY);
  }

  doc.save(`Presupuesto_${quote.clientName}.pdf`);
};

export const generateRecipeTechnicalPDF = (
  recipe: ProductRecipe,
  aluminum: AluminumProfile[],
  accessories: Accessory[],
  config: GlobalConfig,
) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 0, pageWidth, 40, "F");
  doc.setTextColor(255);
  doc.setFontSize(18);
  doc.text("FICHA TÉCNICA DE INGENIERÍA", 15, 20);
  doc.setFontSize(10);
  doc.text(`SISTEMA: ${recipe.name} | LÍNEA: ${recipe.line}`, 15, 28);

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text("1. PERFILES ESTRUCTURALES", 15, 50);

  const profileData = recipe.profiles.map((rp) => {
    const pDef = aluminum.find((a) => a.id === rp.profileId);
    return [
      pDef?.code || "S/D",
      pDef?.detail || "Sin Detalle",
      rp.quantity,
      rp.formula,
      `${rp.cutStart}° / ${rp.cutEnd}°`,
    ];
  });
  autoTable(doc, {
    startY: 55,
    head: [["CÓDIGO", "DETALLE TÉCNICO", "CANT", "FÓRMULA", "CORTES"]],
    body: profileData,
    theme: "grid",
    headStyles: { fillColor: [79, 70, 229] },
  });

  let y = (doc as any).lastAutoTable.finalY + 15;

  doc.setFontSize(12);
  doc.text("2. DEDUCCIONES DE VIDRIO", 15, y);
  autoTable(doc, {
    startY: y + 5,
    head: [["TIPO", "ANCHO (Deducción)", "ALTO (Deducción)"]],
    body: [
      [
        "Vidrio Simple (VS)",
        recipe.glassFormulaW || 0,
        recipe.glassFormulaH || 0,
      ],
      ["Travesaño (VS)", recipe.transomGlassDeduction || 0, "-"],
      [
        "DVH (Fórmula)",
        recipe.dvhFormulaW || "N/A",
        recipe.dvhFormulaH || "N/A",
      ],
      ["DVH Travesaño", recipe.dvhTransomGlassDeduction || 0, "-"],
    ],
    theme: "grid",
    headStyles: { fillColor: [5, 150, 105] },
  });

  if (recipe.mosquiteroFormulaW || recipe.mosquiteroFormulaH) {
    y = (doc as any).lastAutoTable.finalY + 15;
    doc.setFontSize(12);
    doc.text("4. DEDUCCIONES DE MOSQUITERO", 15, y);
    autoTable(doc, {
      startY: y + 5,
      head: [["ANCHO (Fórmula)", "ALTO (Fórmula)"]],
      body: [
        [
          recipe.mosquiteroFormulaW || "N/A",
          recipe.mosquiteroFormulaH || "N/A",
        ],
      ],
      theme: "grid",
      headStyles: { fillColor: [245, 158, 11] },
    });
  }

  y = (doc as any).lastAutoTable.finalY + 15;

  doc.setFontSize(12);
  doc.text("5. ACCESORIOS", 15, y);
  const accData = recipe.accessories.map((ra) => {
    const acc = accessories.find((a) => a.id === ra.accessoryId);
    return [
      acc?.code || "S/D",
      acc?.detail || "Sin Detalle",
      ra.quantity,
      ra.isLinear ? "ML" : "UNID",
    ];
  });
  autoTable(doc, {
    startY: y + 5,
    head: [["CÓDIGO", "DETALLE", "CANT", "TIPO"]],
    body: accData,
    theme: "grid",
    headStyles: { fillColor: [220, 38, 38] },
  });

  doc.save(`Ficha_${recipe.name}.pdf`);
};

export const generateAssemblyOrderPDF = (
  quote: Quote,
  recipes: ProductRecipe[],
  aluminum: AluminumProfile[],
  glasses: Glass[],
  dvhInputs: DVHInput[],
  blindPanels: BlindPanel[] = [],
) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 0, pageWidth, 25, "F");
  doc.setTextColor(255);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("HOJA DE RUTA Y ARMADO DE TALLER", 15, 12);
  doc.setFontSize(9);
  doc.text(
    `OBRA: ${quote.clientName.toUpperCase()} | FECHA: ${new Date().toLocaleDateString()}`,
    15,
    18,
  );
  let currentY = 35;
  quote.items.forEach((item, idx) => {
    const { isManualDim, colRatios, rowRatios, couplingDeduction } =
      item.composition;
    const validModules = item.composition.modules.filter(
      (m) => m && typeof m.x === "number" && typeof m.y === "number",
    );
    if (validModules.length === 0) return;
    if (currentY > 220) {
      doc.addPage();
      currentY = 20;
    }
    const moduleRecipes = item.composition.modules
      .map((m) => recipes.find((r) => r.id === m.recipeId))
      .filter(Boolean);
    const moduleNames = moduleRecipes.map((r) => r?.name);
    const recipeLine = moduleRecipes[0]?.line || "-";
    const isFrenteIntegral = recipeLine.toLowerCase() === "frente integral";
    const compositeName = formatCompositeName(moduleNames, isFrenteIntegral, "Abertura");
    const isSet = item.composition.modules.length > 1;
    const cProfile = item.couplingProfileId
      ? aluminum.find((p) => p.id === item.couplingProfileId)
      : null;
    const realDeduction = Number(cProfile?.thickness ?? couplingDeduction ?? 0);
    const minX = Math.min(...validModules.map((m) => m.x));
    const minY = Math.min(...validModules.map((m) => m.y));
    const maxX = Math.max(...validModules.map((m) => m.x));
    const maxY = Math.max(...validModules.map((m) => m.y));
    const singleMod = validModules.length === 1 ? validModules[0] : null;
    const hasTrapHeights =
      singleMod &&
      singleMod.leftHeight &&
      singleMod.rightHeight &&
      singleMod.leftHeight !== singleMod.rightHeight;
    const dimText = hasTrapHeights
      ? `${item.width} x ${singleMod!.leftHeight}/${singleMod!.rightHeight} mm`
      : `${item.width} x ${item.height} mm`;
    const headerText = `${item.itemCode || `POS#${idx + 1}`} - ${compositeName} - ${dimText} (Línea: ${recipeLine}) - CANT: ${item.quantity}`;
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    const headerLines = doc.splitTextToSize(headerText, pageWidth - 30);
    const bannerH = Math.max(10, headerLines.length * 4.8 + 5);
    doc.setFillColor(241, 245, 249);
    doc.rect(10, currentY, pageWidth - 20, bannerH, "F");
    doc.setTextColor(30, 41, 59);
    doc.text(headerLines, 15, currentY + 6.5);
    currentY += bannerH + 5;
    const startYForThisItem = currentY;
    let imageBottom = startYForThisItem;
    if (item.previewImage) {
      try {
        const imgProps = doc.getImageProperties(item.previewImage);
        const drawH = 35;
        const drawW = (imgProps.width * drawH) / imgProps.height;
        doc.addImage(item.previewImage, "JPEG", 15, currentY, drawW, drawH);
        imageBottom = startYForThisItem + drawH;
      } catch (e) {}
    }
    const profileCuts: any[] = [];
    const pocketWorkshopNotes: string[] = [];
    validModules.forEach((mod) => {
      const modIdx = validModules.indexOf(mod);
      const modLabel = getModuleLabel(item.itemCode || `POS#${idx + 1}`, isSet, modIdx);
      const recipe = recipes.find((r) => r.id === mod.recipeId);
      if (!recipe) return;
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
        ? Math.sqrt(Math.pow(modW, 2) + Math.pow(mod.rightHeight! - mod.leftHeight!, 2))
        : modW;

      const allTransoms = (recipe.profiles || []).filter(rp => rp.role && rp.role.toLowerCase().includes("trave"));
      const activeTransomId = mod.transomProfileId && allTransoms.some(t => t.profileId === mod.transomProfileId) ? mod.transomProfileId : (allTransoms.length > 0 ? allTransoms[0].profileId : null);
      const transomTemplate = allTransoms.find(t => t.profileId === activeTransomId);
      const recipeTransomFormula = transomTemplate?.formula || recipe.transomFormula || "W";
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
        (allMullions.some((m) => m.profileId === mod.mullionProfileId) || aluminum.some((p) => p.id === mod.mullionProfileId))
          ? mod.mullionProfileId
          : mod.transomProfileId &&
            (allMullions.some((m) => m.profileId === mod.transomProfileId) || aluminum.some((p) => p.id === mod.transomProfileId))
            ? mod.transomProfileId
            : allMullions.length > 0
              ? allMullions[0].profileId
              : (recipe.defaultTransomProfileId || null);
      const mullionTemplate = allMullions.find((m) => m.profileId === activeMullionId);
      let recipeMullionFormula = mullionTemplate?.formula || "H";
      if (recipeMullionFormula.toUpperCase().includes("W") && !recipeMullionFormula.toUpperCase().includes("H")) {
        recipeMullionFormula = recipeMullionFormula.replace(/W/gi, "H");
      }
      const recipeMullionQty = Number(mullionTemplate?.quantity || 1);


      // Cálculo de espesor de vidrio para selección dinámica
      const gOuter = glasses.find((g) => g.id === mod.glassOuterId);
      const gInner = mod.isDVH
        ? glasses.find((g) => g.id === mod.glassInnerId)
        : null;
      const defaultCamInput = dvhInputs.find((i) => i.type === "Cámara") || dvhInputs[0];
      const effectiveCameraId = mod.isDVH ? (mod.dvhCameraId || defaultCamInput?.id) : undefined;
      const dvhCam = mod.isDVH && effectiveCameraId
        ? dvhInputs.find((i) => i.id === effectiveCameraId)
        : null;
      let camThick = 12;
      if (dvhCam) {
        camThick = dvhCam.thickness || 12;
        if (!dvhCam.thickness) {
          const m = dvhCam.detail.match(/(\d+)\s*mm/i);
          if (m) camThick = parseInt(m[1]);
        }
      }
      const getThick = (g: any) => {
        if (!g) return 0;
        if (g.thickness) return g.thickness;
        const m = g.detail.match(/(\d+)\s*mm/i);
        if (m) return parseInt(m[1]);
        const mc = g.code.match(/(\d+)\s*mm/i);
        if (mc) return parseInt(mc[1]);
        return 4;
      };
      const totalGlassThick =
        getThick(gOuter) + (mod.isDVH ? getThick(gInner) + camThick : 0);
      const beadStyle = item.glazingBeadStyle || "Recto";

      const filteredProfiles3 = filterDVHProfiles(recipe.profiles || [], mod.isDVH, effectiveCameraId, dvhInputs, aluminum) as any[];
      const pocketSpecs3 = resolvePocketSlidingSpecs(
        recipe,
        modW,
        modH,
        mod.pocketSliding,
        aluminum,
        (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
      );
      const resolvePocketQty3 = createPocketJambQtyResolver(pocketSpecs3);

      let totalPlainHorizontalMarcoQty = 0;
      filteredProfiles3.filter((rp) => {
        const r = rp.role?.toLowerCase() || "";
        if (r.includes("columna") || r.includes("montante")) return rp.profileId === activeMullionId;
        if (r.includes("trave")) return rp.profileId === activeTransomId;
        return true;
      }).forEach((rp) => {
        if (rp.alternative && rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A")))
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
      const usedGlazingBeadIds = new Set<string>();

      filteredProfiles3.filter((rp) => {
        const r = rp.role?.toLowerCase() || "";
        if (r.includes("columna") || r.includes("montante")) return rp.profileId === activeMullionId;
        if (r.includes("trave")) return rp.profileId === activeTransomId;
        return true;
      }).forEach((rp) => {
        if (rp.alternative && rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A")))
          return;
        const role = rp.role?.toLowerCase() || "";
        if (role === "travesaño") return;
        let pRaw = resolvePocketProfileDefinition(
          rp,
          pocketSpecs3,
          recipe,
          aluminum,
          (mod.leafAlternative || (mod.isDVH ? "B" : "A")) as "A" | "B",
        );
        let p = pRaw ? { ...pRaw, detail: isSet ? `${pRaw.detail} (${modLabel})` : pRaw.detail } : null;

        // Lógica de Contravidrio Dinámico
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

        if (p && (role.includes("contravidrio") || role.includes("contra"))) {
          usedGlazingBeadIds.add(p.id);
        }

        // Exclusión centralizada de Tapajuntas en hoja de taller
        const isTJ =
          role.includes("tapa") ||
          String(p?.code || "")
            .toUpperCase()
            .includes("TJ") ||
          p?.id === recipe.defaultTapajuntasProfileId;
        if (isTJ) return;

        const isMosq =
          role.includes("mosquitero") || p?.id === recipe.mosquiteroProfileId;
        if (!isMosquiteroRecipe(recipe) && isMosq && (!item.extras.mosquitero || item.extras.mosquiteroRecipeId)) return;

        if (item.quotingMode === "Solo Marcos") {
           if (role.includes("hoja") || role.includes("contravidrio") || isMosq) return;
        } else if (item.quotingMode === "Solo Hojas") {
           if (role.includes("marco") || role.includes("zócalo") || role.includes("zocalo") || role.includes("acople") || role.includes("columna") || role.includes("viga") || role.includes("encuentro") || role.includes("travesaño") || role.includes("travesano")) return;
        }

        if (isTrapezoid) {
          const isContravidrio = role === "contravidrio" || role.includes("contra");
          const isVertical =
            role.includes("jamba") ||
            role.includes("lateral") ||
            role.includes("parante") ||
            role.includes("mocheta") ||
            (!role.includes("cabe") && !role.includes("dintel") && !role.includes("umbra") && !role.includes("zoc") && rp.formula.toUpperCase().includes("H") && !rp.formula.toUpperCase().includes("W"));

          const isTopHorizontal =
            role.includes("dintel") ||
            role.includes("cabezal") ||
            role.includes("superior");

          if (isContravidrio) {
            if (rp.formula.toUpperCase().includes("H") && !rp.formula.toUpperCase().includes("W")) {
              const qtyLeft = Math.ceil(rp.quantity / 2);
              const qtyRight = Math.floor(rp.quantity / 2);
              const cutLeft = evaluateFormula(rp.formula, modW, mod.leftHeight!);
              const cutRight = evaluateFormula(rp.formula, modW, mod.rightHeight!);
              if (cutLeft > 0) {
                profileCuts.push([
                  p?.code || "S/D",
                  (p?.detail || "-") + " Izq",
                  Math.round(cutLeft),
                  qtyLeft,
                  `${rp.cutStart}° / ${rp.cutEnd}°`,
                ]);
              }
              if (cutRight > 0) {
                profileCuts.push([
                  p?.code || "S/D",
                  (p?.detail || "-") + " Der",
                  Math.round(cutRight),
                  qtyRight,
                  `${rp.cutStart}° / ${rp.cutEnd}°`,
                ]);
              }
            } else {
              const qtyBottom = Math.ceil(rp.quantity / 2);
              const qtyTop = Math.floor(rp.quantity / 2);
              const cutBottom = evaluateFormula(rp.formula, modW, modH);
              const cutTop = evaluateFormula(rp.formula, inclinedW, modH);
              if (cutBottom > 0) {
                profileCuts.push([
                  p?.code || "S/D",
                  (p?.detail || "-") + " Inf",
                  Math.round(cutBottom),
                  qtyBottom,
                  `${rp.cutStart}° / ${rp.cutEnd}°`,
                ]);
              }
              if (cutTop > 0) {
                profileCuts.push([
                  p?.code || "S/D",
                  (p?.detail || "-") + " Sup",
                  Math.round(cutTop),
                  qtyTop,
                  `${rp.cutStart || "45"}° / ${rp.cutEnd || "45"}°`,
                ]);
              }
            }
          } else if (isVertical) {
            const qtyLeft = Math.ceil(rp.quantity / 2);
            const qtyRight = Math.floor(rp.quantity / 2);
            const cutLeft = evaluateFormula(rp.formula, modW, mod.leftHeight!);
            const cutRight = evaluateFormula(rp.formula, modW, mod.rightHeight!);
            if (cutLeft > 0) {
              profileCuts.push([
                p?.code || "S/D",
                (p?.detail || "-") + " Izq",
                Math.round(cutLeft),
                qtyLeft,
                `${rp.cutStart}° / ${rp.cutEnd}°`,
              ]);
            }
            if (cutRight > 0) {
              profileCuts.push([
                p?.code || "S/D",
                (p?.detail || "-") + " Der",
                Math.round(cutRight),
                qtyRight,
                `${rp.cutStart}° / ${rp.cutEnd}°`,
              ]);
            }
          } else if (isTopHorizontal) {
            const cutLen = evaluateFormula(rp.formula, inclinedW, modH);
            if (cutLen > 0) {
              profileCuts.push([
                p?.code || "S/D",
                (p?.detail || "-") + " Sup (Inclinado)",
                Math.round(cutLen),
                rp.quantity,
                `${rp.cutStart}° / ${rp.cutEnd}°`,
              ]);
            }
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
              profileCuts.push([
                p?.code || "S/D",
                (p?.detail || "-") + " Inf",
                Math.round(cutBottom),
                qtyBottom,
                `${rp.cutStart}° / ${rp.cutEnd}°`,
              ]);
            }
            if (cutTop > 0 && qtyTop > 0) {
              profileCuts.push([
                p?.code || "S/D",
                (p?.detail || "-") + " Sup (Inclinado)",
                Math.round(cutTop),
                qtyTop,
                `${rp.cutStart || "45"}° / ${rp.cutEnd || "45"}°`,
              ]);
            }
          } else {
            const cutLen = evaluateFormula(rp.formula, modW, modH);
            if (cutLen > 0) {
              profileCuts.push([
                p?.code || "S/D",
                (p?.detail || "-") + " Inf/Cab",
                Math.round(cutLen),
                rp.quantity,
                `${rp.cutStart}° / ${rp.cutEnd}°`,
              ]);
            }
          }
        } else {
          const cutLen = evaluatePocketProfileCut(rp, pocketSpecs3, modH);
          const finalQty = resolvePocketQty3(rp, rp.quantity);
          if (cutLen > 0 && finalQty > 0) {
            profileCuts.push([
              p?.code || "S/D",
              p?.detail || "-",
              pocketSpecs3.active ? formatPocketMm(cutLen) : Math.round(cutLen),
              finalQty,
              `${rp.cutStart}° / ${rp.cutEnd}°`,
            ]);
          }
        }
      });
      if (pocketSpecs3.active) {
        const sides = [
          pocketSpecs3.leftEnabled ? `Izq (+${formatPocketMm(pocketSpecs3.leftPocketWidthMm)} mm, S=${formatPocketMm(pocketSpecs3.leftOverlapMm)} mm)` : null,
          pocketSpecs3.rightEnabled ? `Der (+${formatPocketMm(pocketSpecs3.rightPocketWidthMm)} mm, S=${formatPocketMm(pocketSpecs3.rightOverlapMm)} mm)` : null,
        ].filter(Boolean).join(" | ");
        const sidesActiveCount = (pocketSpecs3.leftEnabled ? 1 : 0) + (pocketSpecs3.rightEnabled ? 1 : 0);
        pocketWorkshopNotes.push(
          `[${modLabel}] BOLSILLO (${pocketSpecs3.numLeaves}H): Vano Libre W=${formatPocketMm(modW)} mm | Largo Total Marco=${formatPocketMm(pocketSpecs3.frameExtendedW)} mm | ${sides} | Delta Hoja=+${formatPocketMm(pocketSpecs3.deltaPerLeafMm)} mm | Topes bolsillo: ${sidesActiveCount * 2} unid. | Felpa adicional guías: ${formatPocketMm((pocketSpecs3.totalFrameExtensionMm / 1000) * 2)} ml` +
          (pocketSpecs3.exceedsBarLength
            ? ` | ALERTA BARRA: Umbral/Dintel (${formatPocketMm(pocketSpecs3.maxFrameCutMm)} mm) supera ${pocketSpecs3.standardBarLengthMm} mm (prever acople o corte especial)`
            : ""),
        );
      }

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
          const trProfRaw = aluminum.find((p) => p.id === (activeTransomId || t.profileId));
          if (trProfRaw) {
            const trProf = { ...trProfRaw, detail: isSet ? `${trProfRaw.detail} (${modLabel})` : trProfRaw.detail };
            const f = t.formula || recipeTransomFormula;
            const cutLen =
              evaluateFormula(f, modW, modH) +
              (f.toUpperCase().includes("W") ? pocketSpecs3.deltaPerLeafMm : 0);
            profileCuts.push([
              trProf.code,
              trProf.detail,
              Math.round(cutLen),
              recipeTransomQty,
              "90° / 90°",
            ]);

            // 2 Contravidrios extra para el travesaño horizontal
            usedGlazingBeadIds.forEach((gbId) => {
              const gbProfRaw = aluminum.find((p) => p.id === gbId);
              if (gbProfRaw) {
                const gbProf = { ...gbProfRaw, detail: isSet ? `${gbProfRaw.detail} (${modLabel})` : gbProfRaw.detail };
                profileCuts.push([
                  gbProf.code,
                  (gbProf.detail || "Contravidrio") + " Extra Travesaño Horiz.",
                  Math.round(cutLen),
                  2,
                  "45° / 45°",
                ]);
              }
            });
          }
        });
      }

      if (mod.mullions && mod.mullions.length > 0) {
        mod.mullions.forEach((m) => {
          const mulProfRaw = aluminum.find((p) => p.id === (m.profileId || activeMullionId));
          if (mulProfRaw) {
            const mulProf = { ...mulProfRaw, detail: isSet ? `${mulProfRaw.detail} (${modLabel})` : mulProfRaw.detail };
            const matchedRp = recipe.profiles?.find((rp) => rp.profileId === mulProfRaw.id);
            let f = matchedRp?.formula || recipeMullionFormula || "H";
            if (f.toUpperCase().includes("W") && !f.toUpperCase().includes("H")) {
              f = f.replace(/W/gi, "H");
            }
            const cutLen = evaluateFormula(f, modW, modH);
            const qty = Number(matchedRp?.quantity || recipeMullionQty || 1);
            profileCuts.push([
              mulProf.code,
              mulProf.detail,
              Math.round(cutLen),
              qty,
              `${matchedRp?.cutStart || 90}° / ${matchedRp?.cutEnd || 90}°`,
            ]);

            // 2 Contravidrios extra para el parante / travesaño vertical
            usedGlazingBeadIds.forEach((gbId) => {
              const gbProfRaw = aluminum.find((p) => p.id === gbId);
              if (gbProfRaw) {
                const gbProf = { ...gbProfRaw, detail: isSet ? `${gbProfRaw.detail} (${modLabel})` : gbProfRaw.detail };
                profileCuts.push([
                  gbProf.code,
                  (gbProf.detail || "Contravidrio") + " Extra Travesaño Vert.",
                  Math.round(cutLen),
                  2,
                  "45° / 45°",
                ]);
              }
            });
          }
        });
      }

      if (mod.isDVH && effectiveCameraId) {
         const { profiles: rawDvhProfs } = getDVHExtras(recipes, mod.isDVH, dvhInputs, undefined, aluminum);
         const dvhProfs = filterDVHProfiles(rawDvhProfs, mod.isDVH, effectiveCameraId, dvhInputs, aluminum) as any[];
         const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
         panes.forEach(pane => {
             if (pane.isBlind) return;
             dvhProfs.forEach(rp => {
                 let pDefRaw = aluminum.find((a) => a.id === rp.profileId);
                 if (!pDefRaw) return;
                 let pDef = { ...pDefRaw, detail: isSet ? `${pDefRaw.detail} (${modLabel})` : pDefRaw.detail };
                 let length = evaluateFormula(rp.formula, pane.w, pane.h);
                 profileCuts.push([
                     pDef.code || "S/D",
                     pDef.detail || "-",
                     Math.round(length),
                     Number(rp.quantity || 1) * 2,
                     `${rp.cutStart || 90}° / ${rp.cutEnd || 90}°`,
                 ]);
             });
         });
      }

      const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
      const visualType = (recipe.visualType || "").toLowerCase();
      let numLeaves = recipe.leaves || 1;
      if (!recipe.leaves) {
        if (
          visualType.includes("sliding_3") ||
          visualType.includes("corrediza_3") ||
          visualType.includes("triple") ||
          visualType.includes("3h")
        )
          numLeaves = 3;
        else if (
          visualType.includes("sliding_4") ||
          visualType.includes("corrediza_4") ||
          visualType.includes("four") ||
          visualType.includes("4h")
        )
          numLeaves = 4;
        else if (
          visualType.includes("sliding") ||
          visualType.includes("corrediza")
        )
          numLeaves = 2;
        else if (
          visualType.includes("double") ||
          visualType.includes("doble") ||
          visualType.includes("2h")
        )
          numLeaves = 2;
      }
      
      if (item.quotingMode === "Solo Marcos") {
         // Do not show glasses if Solo Marcos
      } else {
        const panesCountPerLeaf = (mod.transoms && mod.transoms.length > 0) ? mod.transoms.length + 1 : 1;
        panes.forEach((p, pIdx) => {
          if (p.isBlind) {
            const sectionIdx = pIdx % panesCountPerLeaf;
            const bpId = mod.blindPaneIds?.[sectionIdx];
            const bp = blindPanels.find((x) => x.id === bpId);
            const slatId = mod.slatProfileIds?.[sectionIdx] || (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml") ? (bp.aluminumProfileId || aluminum.find(a => a.code && a.code.trim().toLowerCase() === bp.code.trim().toLowerCase())?.id) : null);
            
            if (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml") && !slatId) {
              const slatCoverage = bp.thickness > 0 ? bp.thickness : 120;
              const numSlats = Math.ceil(p.h / slatCoverage);
              profileCuts.push([
                bp.code,
                `Tablilla (${sectionIdx + 1})`,
                Math.round(p.w),
                numSlats,
                "90° / 90°",
              ]);
            }
            
            if (slatId) {
              const slatProf = aluminum.find((a) => a.id === slatId || (a.code && a.code.trim().toLowerCase() === slatId.trim().toLowerCase()));
              const slatCoverage = slatProf && slatProf.thickness > 0 ? slatProf.thickness : (bp && bp.thickness > 0 ? bp.thickness : 120);
              if (slatProf && slatCoverage > 0) {
                const numSlats = Math.ceil(p.h / slatCoverage);
                profileCuts.push([
                  slatProf.code,
                  `Tablilla (${sectionIdx + 1})`,
                  Math.round(p.w),
                  numSlats,
                  "90° / 90°",
                ]);
              }
            }
          }
        });
      }
    });
    if (item.couplingProfileId && isSet) {
      const trProf = aluminum.find((p) => p.id === item.couplingProfileId);
      if (trProf) {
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
                const idxL = validModules.indexOf(mL);
                const coupLabel = getModuleLabel(item.itemCode || `POS#${idx + 1}`, isSet, idxL);
                profileCuts.push([
                  trProf.code,
                  `Acople Conjunto V (${coupLabel})`,
                  Math.round(Math.min(hL, hR)),
                  1,
                  "90° / 90°",
                ]);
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
                const idxT = validModules.indexOf(mT);
                const coupLabel = getModuleLabel(item.itemCode || `POS#${idx + 1}`, isSet, idxT);
                profileCuts.push([
                  trProf.code,
                  `Acople Conjunto H (${coupLabel})`,
                  Math.round(Math.min(wT, wB)),
                  1,
                  "90° / 90°",
                ]);
              }
            }
          }
        }
      }
    }

    // Sumatoria Unificada de Tapajuntas en la Hoja de Taller (Exclusivo recetas suplementarias)
    if (item.extras.tapajuntas) {
      const firstRecipe = recipes.find(
        (r) => r.id === item.composition.modules[0]?.recipeId,
      );
      const { profile: tjProfile } = resolveSelectedTapajuntasProfile(
        item.extras,
        firstRecipe,
        recipes,
        aluminum,
      );

      if (tjProfile) {
        const tjThick = Number(tjProfile.thickness || 30);
        const { top, bottom, left, right } = item.extras.tapajuntasSides;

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
          const minX = Math.min(...validModules.map((m) => m.x));
          const minY = Math.min(...validModules.map((m) => m.y));
          const maxX = Math.max(...validModules.map((m) => m.x));
          const maxY = Math.max(...validModules.map((m) => m.y));
          const colRatios = item.composition.colRatios || [];
          const rowRatios = item.composition.rowRatios || [];
          const isManualDim = item.composition.isManualDim;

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

        if (top) {
          const baseLen = isTrap ? inclinedTJTop : item.width;
          profileCuts.push([
            tjProfile.code,
            "Tapajunta Superior",
            Math.round(baseLen + (left ? tjThick : 0) + (right ? tjThick : 0)),
            1,
            "45° / 45°",
          ]);
        }
        if (bottom)
          profileCuts.push([
            tjProfile.code,
            "Tapajunta Inferior",
            Math.round(item.width + (left ? tjThick : 0) + (right ? tjThick : 0)),
            1,
            "45° / 45°",
          ]);
        if (left)
          profileCuts.push([
            tjProfile.code,
            "Tapajunta Lateral L",
            Math.round(lh + (top ? tjThick : 0) + (bottom ? tjThick : 0)),
            1,
            "45° / 45°",
          ]);
        if (right)
          profileCuts.push([
            tjProfile.code,
            "Tapajunta Lateral R",
            Math.round(rh + (top ? tjThick : 0) + (bottom ? tjThick : 0)),
            1,
            "45° / 45°",
          ]);

        if (isSet) {
          for (let x = minX; x < maxX; x++) {
            for (let y = minY; y <= maxY; y++) {
              const mL_m = validModules.find((m) => m.x === x && m.y === y);
              const mR_m = validModules.find((m) => m.x === x + 1 && m.y === y);
              if (mL_m && mR_m) {
                let hL =
                  isManualDim && mL_m.height
                    ? mL_m.height
                    : Number(rowRatios[y - minY] || 0);
                let hR =
                  isManualDim && mR_m.height
                    ? mR_m.height
                    : Number(rowRatios[y - minY] || 0);
                const diff = Math.abs(hL - hR);
                if (diff > 5) {
                  profileCuts.push([
                    tjProfile.code,
                    `TJ Sobrante Desnivel`,
                    Math.round(diff),
                    1,
                    "90° / 90°",
                  ]);
                }
              }
            }
          }
        }
      }
    }

    if (item.extras.mosquitero && item.extras.mosquiteroRecipeId) {
      const mosqRecipe = recipes.find((r) => r.id === item.extras.mosquiteroRecipeId);
      if (mosqRecipe) {
        validModules.forEach((mod, modIdx) => {
          const baseRecipe = recipes.find((r) => r.id === mod.recipeId);
          if (!baseRecipe || isMosquiteroRecipe(baseRecipe)) return;
          const { modW, modH } = getModuleDimsInItem(item, mod, aluminum);
          const spec = getBaseRecipeMosquiteroSpec(
            baseRecipe,
            modW,
            modH,
            mod.leafAlternative || (mod.isDVH ? "B" : "A"),
            mod.cols || 1,
            mod.rows || 1,
          );
          const modLabel = getModuleLabel(item.itemCode || `POS#${idx + 1}`, isSet, modIdx);
          (mosqRecipe.profiles || []).forEach(rp => {
            if (rp.alternative && rp.alternative !== (mod.leafAlternative || (mod.isDVH ? "B" : "A"))) return;
            if (isMosquiteroTransomRole(rp.role)) return;
            const p = aluminum.find(a => a.id === rp.profileId);
            if (!p) return;
            const cutLen = evaluateAssembledMosquiteroProfileCut(
              rp,
              spec,
              mod.cols || 1,
              mod.rows || 1,
            );
            profileCuts.push([
               p.code,
               isSet ? `MOSQ: ${p.detail} (${modLabel})` : `MOSQ: ${p.detail}`,
               Math.round(cutLen),
               rp.quantity * spec.mosqCount,
               `${rp.cutStart}° / ${rp.cutEnd}°`
            ]);
          });
        });
      }
    }

    const pageCountBefore = doc.getNumberOfPages();
    autoTable(doc, {
      startY: currentY,
      rowPageBreak: 'avoid',
      margin: { left: 80 },
      head: [["CÓD.", "PERFIL", "LONG", "CANT", "CORTES"]],
      body: profileCuts,
      theme: "grid",
      styles: { fontSize: 7 },
      headStyles: { fillColor: [71, 85, 105] },
      columnStyles: { 2: { halign: "center", fontStyle: "bold" } },
    });
    const pageCountAfter = doc.getNumberOfPages();
    const cutsTableBottom = (doc as any).lastAutoTable.finalY;
    if (pageCountAfter > pageCountBefore) {
      currentY = cutsTableBottom + 5;
    } else {
      currentY = Math.max(cutsTableBottom, imageBottom) + 5;
    }
    const glassPieces: any[] = [];
    if (item.quotingMode !== "Solo Marcos") {
      validModules.forEach((mod) => {
        const modIdx = validModules.indexOf(mod);
        const modLabel = getModuleLabel(item.itemCode || `POS#${idx + 1}`, isSet, modIdx);
        const recipe = recipes.find((r) => r.id === mod.recipeId);
        if (!recipe) return;
        const panes = getModuleGlassPanes(item, mod, recipe, aluminum);
      let spec = "S/D";
      if (recipe.type === "Mosquitero" || (recipe.visualType || "").toLowerCase().includes("mosquitero")) {
        spec = "TELA MOSQUITERA";
      } else {
        const gOuter = glasses.find((g) => g.id === mod.glassOuterId);
        if (mod.isDVH) {
          const gInner = glasses.find((g) => g.id === mod.glassInnerId);
          const camera = dvhInputs.find((i) => i.id === mod.dvhCameraId);
          spec = `${gOuter?.detail || "?"} / ${camera?.detail || "?"} / ${gInner?.detail || "?"}`;
        } else {
          spec = gOuter?.detail || "Vidrio Simple";
        }
        if (item.extras?.frostedFilm || mod.hasFrostedFilm) {
          spec += " + LÁMINA ESMERILADA";
        }
        if (item.extras?.polishedEdge || mod.hasPolishedEdge) {
          spec += " + BORDE PULIDO";
        }
      }
      const visualType = (recipe.visualType || "").toLowerCase();
      let numLeaves = recipe.leaves || 1;
      if (!recipe.leaves) {
        if (
          visualType.includes("sliding_3") ||
          visualType.includes("corrediza_3") ||
          visualType.includes("triple") ||
          visualType.includes("3h")
        )
          numLeaves = 3;
        else if (
          visualType.includes("sliding_4") ||
          visualType.includes("corrediza_4") ||
          visualType.includes("four") ||
          visualType.includes("4h")
        )
          numLeaves = 4;
        else if (
          visualType.includes("sliding") ||
          visualType.includes("corrediza")
        )
          numLeaves = 2;
        else if (
          visualType.includes("double") ||
          visualType.includes("doble") ||
          visualType.includes("2h")
        )
          numLeaves = 2;
      }
      const panesCountPerLeaf = (mod.transoms && mod.transoms.length > 0) ? mod.transoms.length + 1 : 1;
      panes.forEach((p, pIdx) => {
        if (!p.isBlind) {
          glassPieces.push([
            `${modLabel} - Paño ${pIdx + 1}`,
            spec,
            `${Math.round(p.w)} x ${Math.round(p.h)}`,
            1,
          ]);
        } else {
          const sectionIdx = pIdx % panesCountPerLeaf;
          const bpId = mod.blindPaneIds?.[sectionIdx];
          const bp = blindPanels.find((x) => x.id === bpId);
          const slatId = mod.slatProfileIds?.[sectionIdx] || (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml") ? (bp.aluminumProfileId || aluminum.find(a => a.code && a.code.trim().toLowerCase() === bp.code.trim().toLowerCase())?.id) : null);
          const slatProf = aluminum.find((a) => a.id === slatId || (a.code && a.code.trim().toLowerCase() === slatId.trim().toLowerCase()));
          const blindText = slatProf
            ? `CIEGO (TABLILLAS ${slatProf.code})`
            : (bp && (bp.unit === "ml" || bp.unit?.toLowerCase() === "ml") ? `CIEGO (TABLILLAS ${bp.code})` : (bp ? `CIEGO (${bp.code})` : "PANEL CIEGO"));
          glassPieces.push([
            `${modLabel} - Paño ${pIdx + 1}`,
            blindText,
            `${Math.round(p.w)} x ${Math.round(p.h)}`,
            1,
          ]);
        }
      });
    });
    }
    
    if (item.extras.mosquitero && item.quotingMode !== "Solo Marcos") {
      const mosqRecipe = item.extras.mosquiteroRecipeId
        ? recipes.find(r => r.id === item.extras.mosquiteroRecipeId)
        : undefined;
      let specName = "TELA MOSQUITERA";
      if (mosqRecipe) {
        specName = "TELA MOSQUITERA (" + (mosqRecipe.name || "ADICIONAL") + ")";
      }
      validModules.forEach((mod, modIdx) => {
        const baseRecipe = recipes.find((r) => r.id === mod.recipeId);
        if (!baseRecipe || isMosquiteroRecipe(baseRecipe)) return;
        const { modW, modH } = getModuleDimsInItem(item, mod, aluminum);
        const spec = getBaseRecipeMosquiteroSpec(
          baseRecipe,
          modW,
          modH,
          mod.leafAlternative || (mod.isDVH ? "B" : "A"),
          mod.cols || 1,
          mod.rows || 1,
        );
        const { meshW, meshH } = getAssembledMosquiteroMeshDimensions(
          mosqRecipe,
          spec,
          mod.cols || 1,
          mod.rows || 1,
        );
        const modLabel = getModuleLabel(item.itemCode || `POS#${idx + 1}`, isSet, modIdx);
        glassPieces.push([
          isSet ? `${modLabel} - Mosquitero` : "Mosquitero",
          specName,
          `${Math.round(meshW)} x ${Math.round(meshH)}`,
          spec.mosqCount,
        ]);
      });
    }

    autoTable(doc, {
      startY: currentY,
      rowPageBreak: 'avoid',
      head: [
        [
          "UBICACIÓN",
          "ESPECIFICACIÓN DE LLENADO",
          "MEDIDAS (mm)",
          "CANT POR UNID.",
        ],
      ],
      body: glassPieces,
      theme: "striped",
      styles: { fontSize: 7 },
      headStyles: { fillColor: [51, 65, 85] },
    });
    currentY = (doc as any).lastAutoTable.finalY + 6;
    if (pocketWorkshopNotes.length > 0) {
      if (currentY > 250) {
        doc.addPage();
        currentY = 20;
      }
      const noteLines = [
        ...pocketWorkshopNotes,
        "NOTA TÉCNICA OBLIGATORIA: Prever tapajuntas desmontable en dintel para mantenimiento y regulación de carros.",
      ].flatMap((line) => doc.splitTextToSize(line, pageWidth - 36));
      const boxH = 10 + noteLines.length * 4;
      doc.setFillColor(240, 249, 255);
      doc.setDrawColor(14, 165, 233);
      doc.rect(15, currentY, pageWidth - 30, boxH, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(3, 105, 161);
      doc.text("DETALLE BOLSILLO (POCKET) Y MANTENIMIENTO", 18, currentY + 5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(30, 41, 59);
      doc.text(noteLines, 18, currentY + 9.5);
      currentY += boxH + 10;
    } else {
      currentY += 9;
    }
  });
  doc.save(`Taller_${quote.clientName}.pdf`);
};

export const generateCostsPDF = (
  quote: Quote,
  config: GlobalConfig,
  recipes: ProductRecipe[],
  aluminum: AluminumProfile[],
) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 25, "F");
  doc.setTextColor(255);
  doc.setFontSize(14);
  doc.text("AUDITORÍA DE COSTOS INTERNOS", 15, 15);
  const tableData = quote.items.map((item, idx) => {
    const b = item.breakdown;
    const firstRecipe = recipes.find((r) => r.id === item.composition.modules?.[0]?.recipeId);
    const isFrenteIntegral = firstRecipe?.line?.toLowerCase() === "frente integral";
    const moduleNames = item.composition.modules
      .map((m) => recipes.find((r) => r.id === m.recipeId)?.name)
      .filter(Boolean);
    const compositeName = formatCompositeName(moduleNames, isFrenteIntegral, "-");
    return [
      item.itemCode || `POS#${idx + 1}`,
      compositeName,
      item.quantity,
      `$${((b?.aluCost || 0) * item.quantity).toLocaleString()}`,
      `$${((b?.glassCost || 0) * item.quantity).toLocaleString()}`,
      `$${((b?.accCost || 0) * item.quantity).toLocaleString()}`,
      `$${((b?.laborCost || 0) * item.quantity).toLocaleString()}`,
      `$${(item.calculatedCost * item.quantity).toLocaleString()}`,
    ];
  });
  autoTable(doc, {
    startY: 35,
    rowPageBreak: 'avoid',
    head: [
      [
        "CÓD.",
        "SISTEMA",
        "CANT.",
        "ALUMINIO",
        "VIDRIO",
        "HERRAJES",
        "M. OBRA",
        "TOTAL",
      ],
    ],
    body: tableData,
    theme: "striped",
    headStyles: { fillColor: [51, 65, 85], fontSize: 8 },
    styles: { fontSize: 7 },
  });
  let finalY = (doc as any).lastAutoTable.finalY + 10;

  // Add page break if summary doesn't fit
  if (finalY > doc.internal.pageSize.getHeight() - 60) {
    doc.addPage();
    finalY = 20;
  }
  const totalAlu = quote.items.reduce(
    (sum, i) => sum + (i.breakdown?.aluCost || 0) * i.quantity,
    0,
  );
  const totalGlass = quote.items.reduce(
    (sum, i) => sum + (i.breakdown?.glassCost || 0) * i.quantity,
    0,
  );
  const totalAcc = quote.items.reduce(
    (sum, i) => sum + (i.breakdown?.accCost || 0) * i.quantity,
    0,
  );
  const totalLabor = quote.items.reduce(
    (sum, i) => sum + (i.breakdown?.laborCost || 0) * i.quantity,
    0,
  );
  const totalBeforeDiscount = totalAlu + totalGlass + totalAcc + totalLabor;
  const discountAmount = quote.discount ? Math.round(totalBeforeDiscount * (quote.discount / 100)) : 0;
  const finalTotal = totalBeforeDiscount - discountAmount;
  
  doc.setFillColor(248, 250, 252);
  const rectHeight = quote.discount && quote.discount > 0 ? 50 : 45;
  doc.rect(15, finalY, pageWidth - 30, rectHeight, "F");
  doc.setDrawColor(226, 232, 240);
  doc.rect(15, finalY, pageWidth - 30, rectHeight, "D");
  doc.setTextColor(100);
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text("RESUMEN DE COSTOS CONSOLIDADO DE OBRA", 20, finalY + 10);
  doc.setFont("helvetica", "normal");
  doc.text(`TOTAL COSTO ALUMINIO:`, 20, finalY + 20);
  doc.text(`$${totalAlu.toLocaleString()}`, pageWidth - 20, finalY + 20, {
    align: "right",
  });
  doc.text(`TOTAL COSTO VIDRIOS/PANELES:`, 20, finalY + 25);
  doc.text(`$${totalGlass.toLocaleString()}`, pageWidth - 20, finalY + 25, {
    align: "right",
  });
  doc.text(`TOTAL COSTO ACCESORIOS/GOMAS:`, 20, finalY + 30);
  doc.text(`$${totalAcc.toLocaleString()}`, pageWidth - 20, finalY + 30, {
    align: "right",
  });
  doc.text(
    `MANO DE OBRA Y CARGA OPERATIVA (${config.laborPercentage}%):`,
    20,
    finalY + 35,
  );
  doc.text(`$${totalLabor.toLocaleString()}`, pageWidth - 20, finalY + 35, {
    align: "right",
  });

  let currentYPos = finalY + 35;
  if (quote.discount && quote.discount > 0) {
    currentYPos += 5;
    doc.setTextColor(220, 38, 38); // Rojo
    doc.setFont("helvetica", "bold");
    doc.text(`DESCUENTO APLICADO (${quote.discount}%):`, 20, currentYPos);
    doc.text(`-$${discountAmount.toLocaleString()}`, pageWidth - 20, currentYPos, {
      align: "right",
    });
    doc.setTextColor(100);
    doc.setFont("helvetica", "normal");
  }

  doc.setLineWidth(0.5);
  doc.line(20, currentYPos + 3, pageWidth - 20, currentYPos + 3);
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text(`VALOR TOTAL FINAL DE OBRA:`, 20, currentYPos + 8);
  doc.text(`$${finalTotal.toLocaleString()}`, pageWidth - 20, currentYPos + 8, {
    align: "right",
  });
  doc.save(`Auditoria_Costos_${quote.clientName}.pdf`);
};

export const generateGlassOptimizationPDF = (
  quote: Quote,
  recipes: ProductRecipe[],
  glasses: Glass[],
  aluminum: AluminumProfile[],
  dvhInputs: DVHInput[],
  blindPanels: BlindPanel[],
) => {
  const doc = new jsPDF({ orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const allPieces: GlassPiece[] = [];
  const listTableData: any[] = [];
  quote.items.forEach((item, itemIdx) => {
    if (item.quotingMode === "Solo Marcos") return;
    const isSet = item.composition.modules.length > 1;
    
    item.composition.modules.forEach((mod, modIdx) => {
      const modLabel = getModuleLabel(item.itemCode || `POS#${itemIdx + 1}`, isSet, modIdx);
      const recipe = recipes.find((r) => r.id === mod.recipeId);
      if (!recipe || recipe.visualType === "mosquitero") return;
      const visualType = (recipe.visualType || "").toLowerCase();
      let numLeaves = recipe.leaves || 1;
      if (!recipe.leaves) {
        if (
          visualType.includes("sliding_3") ||
          visualType.includes("corrediza_3") ||
          visualType.includes("triple") ||
          visualType.includes("3h")
        )
          numLeaves = 3;
        else if (
          visualType.includes("sliding_4") ||
          visualType.includes("corrediza_4") ||
          visualType.includes("four") ||
          visualType.includes("4h")
        )
          numLeaves = 4;
        else if (
          visualType.includes("sliding") ||
          visualType.includes("corrediza")
        )
          numLeaves = 2;
        else if (
          visualType.includes("double") ||
          visualType.includes("doble") ||
          visualType.includes("2h")
        )
          numLeaves = 2;
      }
      const glassPanes = getModuleGlassPanes(item, mod, recipe, aluminum);
      const panesCountPerLeaf = (mod.transoms && mod.transoms.length > 0) ? mod.transoms.length + 1 : 1;
      const gOuter = glasses.find((g) => g.id === mod.glassOuterId);
      const gInner = mod.isDVH
        ? glasses.find((g) => g.id === mod.glassInnerId)
        : null;
      glassPanes.forEach((pane, paneIdx) => {
        if (!pane.isBlind) {
          const qtyPerSheet = item.quantity;
          const outerSpec = gOuter?.detail || "Vidrio Ext";
          listTableData.push([
            modLabel,
            outerSpec,
            `${Math.round(pane.w)} x ${Math.round(pane.h)}`,
            qtyPerSheet,
          ]);
          for (let i = 0; i < qtyPerSheet; i++) {
            allPieces.push({
              id: `${item.id}-ext-${i}-${Math.random()}`,
              itemCode: modLabel,
              spec: outerSpec,
              w: Math.round(pane.w),
              h: Math.round(pane.h),
              glassId: mod.glassOuterId,
            });
          }
          if (mod.isDVH && gInner) {
            const innerSpec = gInner.detail || "Vidrio Int";
            listTableData.push([
              modLabel,
              innerSpec,
              `${Math.round(pane.w)} x ${Math.round(pane.h)}`,
              qtyPerSheet,
            ]);
            for (let i = 0; i < qtyPerSheet; i++) {
              allPieces.push({
                id: `${item.id}-int-${i}-${Math.random()}`,
                itemCode: modLabel,
                spec: innerSpec,
                w: Math.round(pane.w),
                h: Math.round(pane.h),
                glassId: mod.glassInnerId!,
              });
            }
          }
        } else {
          const sectionIdx = paneIdx % panesCountPerLeaf;
          const bpId = mod.blindPaneIds?.[sectionIdx];
          const bp = blindPanels.find((x) => x.id === bpId);
          if (bp && bp.unit === "m2") {
            const qtyPerSheet = item.quantity;
            const panelSpec = `PANEL CIEGO: ${bp.detail}`;
            listTableData.push([
              modLabel,
              panelSpec,
              `${Math.round(pane.w)} x ${Math.round(pane.h)}`,
              qtyPerSheet,
            ]);
            for (let i = 0; i < qtyPerSheet; i++) {
              allPieces.push({
                id: `${item.id}-blind-${i}-${Math.random()}`,
                itemCode: modLabel,
                spec: panelSpec,
                w: Math.round(pane.w),
                h: Math.round(pane.h),
                glassId: bp.id,
              });
            }
          }
        }
      });
    });
    
    if (item.extras?.mosquitero) {
      const mosqRecipe = item.extras.mosquiteroRecipeId
        ? recipes.find(r => r.id === item.extras.mosquiteroRecipeId)
        : undefined;
      let specName = "TELA MOSQUITERA";
      if (mosqRecipe) {
        specName = "TELA MOSQUITERA (" + mosqRecipe.name + ")";
      }
      item.composition.modules.forEach((mod, modIdx) => {
        const baseRecipe = recipes.find((r) => r.id === mod.recipeId);
        if (!baseRecipe || isMosquiteroRecipe(baseRecipe)) return;
        const { modW, modH } = getModuleDimsInItem(item, mod, aluminum);
        const spec = getBaseRecipeMosquiteroSpec(
          baseRecipe,
          modW,
          modH,
          mod.leafAlternative || (mod.isDVH ? "B" : "A"),
          mod.cols || 1,
          mod.rows || 1,
        );
        const { meshW, meshH } = getAssembledMosquiteroMeshDimensions(
          mosqRecipe,
          spec,
          mod.cols || 1,
          mod.rows || 1,
        );
        const telaW = Math.round(meshW);
        const telaH = Math.round(meshH);
        const modLabel = getModuleLabel(item.itemCode || `POS#${itemIdx + 1}`, isSet, modIdx);
        const totalQty = spec.mosqCount * item.quantity;
        listTableData.push([
          modLabel,
          specName,
          `${telaW} x ${telaH}`,
          totalQty,
        ]);
        for (let i = 0; i < totalQty; i++) {
          allPieces.push({
            id: `${item.id}-mosq-${modIdx}-${i}-${Math.random()}`,
            itemCode: modLabel,
            spec: specName,
            w: telaW,
            h: telaH,
            glassId: item.extras.mosquiteroRecipeId || "mosquitero-generico",
          });
        }
      });
    }
  });
  if (allPieces.length === 0) return;
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 0, pageWidth, 30, "F");
  doc.setTextColor(255);
  doc.setFontSize(18);
  doc.text("OPTIMIZADOR DE CORTE DE VIDRIOS / PANELES", 15, 20);
  autoTable(doc, {
    startY: 40,
    head: [["ABERTURA", "ESPECIFICACIÓN", "MEDIDA (mm)", "CANT."]],
    body: listTableData,
    theme: "striped",
  });
  const groupedBySpec = new Map<string, GlassPiece[]>();
  allPieces.forEach((p) => {
    const list = groupedBySpec.get(p.spec) || [];
    list.push(p);
    groupedBySpec.set(p.spec, list);
  });
  groupedBySpec.forEach((pieces, specName) => {
    let sheetW = 2400,
      sheetH = 1800;
    const refGlass = glasses.find((g) => g.id === pieces[0].glassId);
    if (refGlass) {
      sheetW = refGlass.width || 2400;
      sheetH = refGlass.height || 1800;
    }

    const margin = 12;
    pieces.sort((a, b) => b.w * b.h - a.w * a.h);
    let sheets: {
      p: GlassPiece;
      x: number;
      y: number;
      rw: number;
      rh: number;
    }[][] = [[]];
    let curSheetIdx = 0,
      curY = 0,
      curShelfH = 0,
      curX = 0;

    pieces.forEach((p) => {
      let rotated = false;
      let w = p.w;
      let h = p.h;

      // Intentar encajar en orientación normal
      let fitsNormal =
        curX + w + margin <= sheetW && curY + h + margin <= sheetH;

      // Intentar encajar rotado
      let fitsRotated =
        curX + h + margin <= sheetW && curY + w + margin <= sheetH;

      if (!fitsNormal && !fitsRotated) {
        // No encaja en la estantería actual, intentar nueva estantería
        curX = 0;
        curY += curShelfH + margin;
        curShelfH = 0;

        fitsNormal = curX + w + margin <= sheetW && curY + h + margin <= sheetH;
        fitsRotated =
          curX + h + margin <= sheetW && curY + w + margin <= sheetH;

        if (!fitsNormal && !fitsRotated) {
          // No encaja en la plancha actual, nueva plancha
          curX = 0;
          curY = 0;
          curShelfH = 0;
          curSheetIdx++;
          sheets[curSheetIdx] = [];

          // Re-evaluar tras nueva plancha
          fitsNormal =
            curX + w + margin <= sheetW && curY + h + margin <= sheetH;
          fitsRotated =
            curX + h + margin <= sheetW && curY + w + margin <= sheetH;
        }
      }

      if (fitsNormal || fitsRotated) {
        // Elegir la mejor orientación si ambas caben (aquí elegimos simple: si normal cabe, usar normal)
        if (fitsNormal) {
          rotated = false;
        } else {
          rotated = true;
          [w, h] = [h, w];
        }
        p.rotated = rotated;
        sheets[curSheetIdx].push({ p, x: curX, y: curY, rw: w, rh: h });
        curX += w + margin;
        if (h > curShelfH) curShelfH = h;
      } else {
        // Si después de todo no cabe, esto no debería pasar con una plancha suficientemente grande
        console.error("Pieza no cabe en la plancha (info):", JSON.stringify(p));
      }
    });
    sheets.forEach((sheetPieces, sIdx) => {
      doc.addPage();
      doc.setFillColor(30, 41, 59);
      doc.rect(0, 0, pageWidth, 25, "F");
      doc.setTextColor(255);
      doc.setFontSize(10);
      doc.text(
        `CROQUIS DE CORTE: ${specName} - PLANCHA #${sIdx + 1} (${sheetW} x ${sheetH} mm)`,
        15,
        12,
      );
      doc.setFontSize(7);
      doc.text(`RENDIMIENTO DE PLANCHA: ${sheetPieces.length} PIEZAS`, 15, 18);
      const scale = Math.min(
        (pageWidth - 40) / sheetW,
        (pageHeight - 60) / sheetH,
      );
      const startX = 20,
        startY = 35;
      doc.setDrawColor(30, 41, 59);
      doc.setLineWidth(0.5);
      doc.rect(startX, startY, sheetW * scale, sheetH * scale);
      sheetPieces.forEach((sp) => {
        const px = startX + sp.x * scale,
          py = startY + sp.y * scale,
          pw = sp.rw * scale,
          ph = sp.rh * scale;
        doc.setDrawColor(79, 70, 229);
        doc.setFillColor(243, 244, 246);
        doc.rect(px, py, pw, ph, "FD");
        const fontSize = Math.max(10, 24 * scale);
        doc.setFontSize(fontSize);
        doc.setTextColor(30, 41, 59);
        if (pw > 15 && ph > 15) {
          const yCenter = py + ph / 2;
          doc.setFont("helvetica", "bold");
          doc.text(sp.p.itemCode, px + pw / 2, yCenter - fontSize * 0.1, {
            align: "center",
          });
          doc.setFont("helvetica", "normal");
          const dimText = sp.p.rotated
            ? `${Math.round(sp.p.h)}x${Math.round(sp.p.w)}`
            : `${Math.round(sp.p.w)}x${Math.round(sp.p.h)}`;
          doc.text(dimText, px + pw / 2, yCenter + fontSize * 0.5, {
            align: "center",
          });
        }
      });
    });
  });
  doc.save(`Corte_Vidrios_${quote.clientName}.pdf`);
};

export const generateCounterSalePDF = (
  sale: CounterSale,
  config: GlobalConfig,
) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  let currentY = 15;
  if (config.companyLogo) {
    try {
      const imgProps = doc.getImageProperties(config.companyLogo);
      const maxW = pageWidth - 40;
      const maxH = 26;
      const ratio = Math.min(maxW / imgProps.width, maxH / imgProps.height);
      const drawW = imgProps.width * ratio;
      const drawH = imgProps.height * ratio;
      doc.addImage(
        config.companyLogo,
        "PNG",
        pageWidth / 2 - drawW / 2,
        currentY,
        drawW,
        drawH,
      );
      currentY += drawH + 8;
    } catch {
      currentY += 4;
    }
  }

  doc.setFontSize(15);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(
    config.companyName || "ARISTASTUDIO ALUM",
    pageWidth / 2,
    currentY,
    { align: "center" },
  );
  currentY += 5;

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${config.companyAddress || ""} ${config.companyPhone ? `| Tel: ${config.companyPhone}` : ""}`.trim(),
    pageWidth / 2,
    currentY,
    { align: "center" },
  );
  currentY += 6;

  doc.setDrawColor(226, 232, 240);
  doc.line(14, currentY, pageWidth - 14, currentY);
  currentY += 7;

  const docType =
    sale.documentType ||
    (String(sale.saleNumber || "").toUpperCase().startsWith("PM-")
      ? "presupuesto"
      : String(sale.saleNumber || "").toUpperCase().startsWith("NC-")
        ? "nota_credito"
        : "venta");

  const effectiveDeliveryStatus =
    docType === "venta" ? computeSaleDeliveryStatus(sale) : undefined;
  const showDeliveryBreakdown =
    docType === "venta" &&
    (effectiveDeliveryStatus !== "entregado" ||
      (sale.deliveries && sale.deliveries.length > 0));
  const effectivePaymentStatus =
    docType === "venta" ? computeSalePaymentStatus(sale) : undefined;
  const paidAmount = docType === "venta" ? getSalePaidAmount(sale) : 0;
  const pendingBalance = docType === "venta" ? getSalePendingBalance(sale) : 0;

  if (docType === "presupuesto") {
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text(`PRESUPUESTO N° ${sale.saleNumber}`, 15, currentY);
    currentY += 6;
  } else if (docType === "nota_credito") {
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(180, 83, 9);
    const ncLabel =
      sale.creditKind === "cambio"
        ? `NOTA DE CRÉDITO / CAMBIO N° ${sale.saleNumber}`
        : `NOTA DE CRÉDITO POR DEVOLUCIÓN N° ${sale.saleNumber}`;
    doc.text(ncLabel, 15, currentY);
    if (sale.relatedSaleNumber) {
      doc.setFontSize(8.5);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      doc.text(`Ref. Venta: ${sale.relatedSaleNumber}`, pageWidth - 15, currentY, {
        align: "right",
      });
    }
    currentY += 6;
  } else {
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text(`COMPROBANTE DE VENTA N° ${sale.saleNumber}`, 15, currentY);

    if (effectiveDeliveryStatus === "parcial") {
      doc.setFontSize(8.5);
      doc.setTextColor(180, 83, 9);
      doc.text("ENTREGA: PARCIAL", pageWidth - 15, currentY, {
        align: "right",
      });
    } else if (effectiveDeliveryStatus === "pendiente") {
      doc.setFontSize(8.5);
      doc.setTextColor(185, 28, 28);
      doc.text("ENTREGA: PENDIENTE DE RETIRO", pageWidth - 15, currentY, {
        align: "right",
      });
    } else if (showDeliveryBreakdown) {
      doc.setFontSize(8.5);
      doc.setTextColor(4, 120, 87);
      doc.text("ENTREGA: COMPLETA", pageWidth - 15, currentY, {
        align: "right",
      });
    }
    currentY += 6;
  }

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text(`CLIENTE: ${(sale.clientName || "Consumidor Final").toUpperCase()}`, 15, currentY);

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    new Date(sale.createdAt).toLocaleString("es-AR"),
    pageWidth - 15,
    currentY,
    { align: "right" },
  );

  if (sale.clientPhone || docType === "venta") {
    currentY += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    if (sale.clientPhone) {
      doc.text(`TEL: ${sale.clientPhone}`, 15, currentY);
    }
    if (docType === "venta") {
      const payLabel = getPaymentMethodLabel(sale.paymentMethod);
      const statusTxt =
        effectivePaymentStatus === "pagado"
          ? "PAGADO"
          : effectivePaymentStatus === "parcial"
            ? `PAGO PARCIAL (DEBE $${pendingBalance.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
            : "PENDIENTE EN CUENTA";
      doc.setFont("helvetica", "bold");
      doc.setTextColor(
        effectivePaymentStatus === "pagado"
          ? 4
          : effectivePaymentStatus === "parcial"
            ? 180
            : 185,
        effectivePaymentStatus === "pagado"
          ? 120
          : effectivePaymentStatus === "parcial"
            ? 83
            : 28,
        effectivePaymentStatus === "pagado"
          ? 87
          : effectivePaymentStatus === "parcial"
            ? 9
            : 28,
      );
      doc.text(
        `PAGO: ${payLabel.toUpperCase()} · ${statusTxt}`,
        pageWidth - 15,
        currentY,
        { align: "right" },
      );
    }
  }
  currentY += 7;

  const modeLabel = (item: CounterSale["items"][number]) => {
    if (item.category === "aluminum") {
      if (item.saleMode === "barra") return "Barra";
      if (item.saleMode === "metro") return "Metro (m)";
      if (item.saleMode === "kg") return "Kg";
    }
    if (item.category === "glass") {
      if (item.saleMode === "plancha") return "Plancha";
      if (item.saleMode === "corte")
        return `Corte ${item.cutWidthMm || 0}x${item.cutHeightMm || 0}mm`;
      return "m²";
    }
    return item.stockUnit || "Unid.";
  };

  const formatQtyValue = (val: number) => {
    const rounded = Math.round(val * 10000) / 10000;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  };

  if (showDeliveryBreakdown) {
    const body = sale.items.map((it) => {
      const specParts = [it.detail];
      if (it.category === "aluminum") {
        if (it.line) specParts.push(`Línea: ${it.line}`);
        if (it.colorName) specParts.push(`Color: ${it.colorName}`);
      }
      const delQty = getSaleItemDeliveredQty(it, sale);
      const pendQty = getSaleItemPendingQty(it, sale);
      return [
        it.code,
        specParts.join(" | "),
        modeLabel(it),
        formatQtyValue(it.quantity),
        formatQtyValue(delQty),
        formatQtyValue(pendQty),
        `$${it.unitPrice.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        `$${it.subtotal.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      ];
    });

    autoTable(doc, {
      startY: currentY,
      head: [[
        "CÓDIGO",
        "DESCRIPCIÓN / LÍNEA / COLOR",
        "MODO",
        "VEND.",
        "ENTREG.",
        "PEND.",
        "P. UNIT.",
        "SUBTOTAL",
      ]],
      body,
      theme: "grid",
      headStyles: { fillColor: [30, 41, 59], fontSize: 7.5 },
      styles: { fontSize: 7.5, cellPadding: 2 },
      columnStyles: {
        0: { cellWidth: 18 },
        2: { cellWidth: 18 },
        3: { halign: "center", cellWidth: 14 },
        4: { halign: "center", cellWidth: 15, fontStyle: "bold" },
        5: { halign: "center", cellWidth: 14, fontStyle: "bold" },
        6: { halign: "right", cellWidth: 23 },
        7: { halign: "right", fontStyle: "bold", cellWidth: 24 },
      },
      didParseCell: (data) => {
        if (data.section === "body") {
          const item = sale.items[data.row.index];
          if (!item) return;
          if (data.column.index === 4) {
            const del = getSaleItemDeliveredQty(item, sale);
            data.cell.styles.textColor = del > 0.0001 ? [4, 120, 87] : [148, 163, 184];
          }
          if (data.column.index === 5) {
            const pend = getSaleItemPendingQty(item, sale);
            data.cell.styles.textColor = pend > 0.0001 ? [180, 83, 9] : [148, 163, 184];
            if (pend > 0.0001) {
              data.cell.styles.fillColor = [254, 243, 199];
            }
          }
        }
      },
    });
  } else {
    const body = sale.items.map((it) => {
      const specParts = [it.detail];
      if (it.category === "aluminum") {
        if (it.line) specParts.push(`Línea: ${it.line}`);
        if (it.colorName) specParts.push(`Color: ${it.colorName}`);
      }
      return [
        it.code,
        specParts.join(" | "),
        modeLabel(it),
        it.quantity.toString(),
        `$${it.unitPrice.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        `$${it.subtotal.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      ];
    });

    autoTable(doc, {
      startY: currentY,
      head: [["CÓDIGO", "DESCRIPCIÓN / LÍNEA / COLOR", "MODO", "CANT.", "P. UNIT.", "SUBTOTAL"]],
      body,
      theme: "grid",
      headStyles: { fillColor: [30, 41, 59], fontSize: 8 },
      styles: { fontSize: 8 },
      columnStyles: {
        3: { halign: "center" },
        4: { halign: "right" },
        5: { halign: "right", fontStyle: "bold" },
      },
    });
  }

  currentY = (doc as any).lastAutoTable.finalY + 8;

  if (currentY > 250) {
    doc.addPage();
    currentY = 20;
  }

  const summaryX = pageWidth - 85;
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.text("SUBTOTAL:", summaryX, currentY);
  doc.text(
    `$${sale.subtotal.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    pageWidth - 15,
    currentY,
    { align: "right" },
  );
  currentY += 6;

  if (sale.discountPercentage > 0) {
    const discAmt = sale.subtotal * (sale.discountPercentage / 100);
    doc.text(`DESCUENTO (${sale.discountPercentage}%):`, summaryX, currentY);
    doc.text(
      `-$${discAmt.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      pageWidth - 15,
      currentY,
      { align: "right" },
    );
    currentY += 6;
  }

  if (sale.includeTax && sale.taxRate > 0) {
    const afterDisc = sale.subtotal * (1 - sale.discountPercentage / 100);
    const taxAmt = afterDisc * (sale.taxRate / 100);
    doc.text(`IVA (${sale.taxRate}%):`, summaryX, currentY);
    doc.text(
      `$${taxAmt.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      pageWidth - 15,
      currentY,
      { align: "right" },
    );
    currentY += 6;
  }

  doc.setFillColor(241, 245, 249);
  doc.rect(summaryX - 4, currentY - 4, 80, 10, "F");
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(docType === "nota_credito" ? "TOTAL ACREDITADO:" : "TOTAL:", summaryX - (docType === "nota_credito" ? 16 : 0), currentY + 3);
  doc.text(
    `$${sale.total.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    pageWidth - 15,
    currentY + 3,
    { align: "right" },
  );
  currentY += 12;

  if (docType === "venta" && (sale.paymentMethod === "cuenta_corriente" || pendingBalance > 0.01)) {
    doc.setFontSize(8.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(4, 120, 87);
    doc.text("ABONADO:", summaryX, currentY);
    doc.text(
      `$${paidAmount.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      pageWidth - 15,
      currentY,
      { align: "right" },
    );
    currentY += 5.5;

    doc.setFont("helvetica", "bold");
    doc.setTextColor(pendingBalance > 0.01 ? 185 : 4, pendingBalance > 0.01 ? 28 : 120, pendingBalance > 0.01 ? 28 : 87);
    doc.text("SALDO EN CUENTA:", summaryX, currentY);
    doc.text(
      `$${pendingBalance.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      pageWidth - 15,
      currentY,
      { align: "right" },
    );
    currentY += 8;
  }

  if (sale.notes) {
    doc.setFontSize(8);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(100, 116, 139);
    const noteLines = doc.splitTextToSize(`Observaciones: ${sale.notes}`, pageWidth - 30);
    doc.text(noteLines, 15, currentY);
    currentY += noteLines.length * 4.5 + 4;
  }

  if (showDeliveryBreakdown || sale.paymentMethod === "cuenta_corriente") {
    if (currentY > 258) {
      doc.addPage();
      currentY = 25;
    } else {
      currentY += 10;
    }

    doc.setDrawColor(148, 163, 184);
    doc.line(15, currentY, 92, currentY);
    doc.line(112, currentY, pageWidth - 15, currentY);
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 116, 139);
    doc.text("Firma Cliente / Quien retira", 15, currentY + 4);
    doc.text("Aclaración y DNI", 112, currentY + 4);
  }

  const filePrefix =
    docType === "presupuesto"
      ? "Presupuesto_Mostrador"
      : docType === "nota_credito"
        ? "Nota_Credito"
        : "Venta_Mostrador";
  doc.save(`${filePrefix}_${sale.saleNumber}_${(sale.clientName || "Cliente").replace(/\s+/g, "_")}.pdf`);
};
