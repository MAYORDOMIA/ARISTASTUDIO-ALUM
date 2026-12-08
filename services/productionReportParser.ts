import {
  Accessory,
  AluminumProfile,
  ProductRecipe,
  RecipeAccessory,
  RecipeProfile,
} from "../types";
import { evaluateFormula } from "./calculator";

export interface ParsedProfileEntry {
  rawLine: string;
  code: string;
  detail: string;
  quantity: number;
  lengthMm: number;
  cutCode: string;
  cutStart: "45" | "90";
  cutEnd: "45" | "90";
  tag: string;
  weightPerMeter: number;
  thicknessMm: number;
  section: "frame_leaf" | "tapajuntas";
  axis: "W" | "H";
  role: NonNullable<RecipeProfile["role"]>;
  formula: string;
  matchedProfileId?: string;
}

export interface ParsedAccessoryEntry {
  rawLine: string;
  code: string;
  detail: string;
  quantity: number;
  unit: string;
  isLinear: boolean;
  formula: string;
  includeByDefault: boolean;
  skipReason?: string;
  matchedAccessoryId?: string;
}

export interface ParsedProductionReport {
  itemCode: string;
  name: string;
  line: string;
  type: ProductRecipe["type"];
  visualType: string;
  baseWidth: number;
  baseHeight: number;
  leaves: number;
  isSliding: boolean;
  tapajuntasCode?: string;
  tapajuntasDetail?: string;
  tapajuntasThickness?: number;
  tapajuntasWeightPerMeter?: number;
  matchedTapajuntasId?: string;
  glassCode?: string;
  glassDetail?: string;
  glassPanesCount: number;
  glassWidthMm: number;
  glassHeightMm: number;
  glassFormulaW: string;
  glassFormulaH: string;
  profiles: ParsedProfileEntry[];
  accessories: ParsedAccessoryEntry[];
  warnings: string[];
}

const parseLocalizedNumber = (raw: string | undefined): number => {
  if (!raw) return 0;
  const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
};

const formatSignedTerm = (diff: number): string => {
  const rounded = Math.round(diff * 100) / 100;
  if (rounded === 0) return "";
  return rounded > 0 ? ` + ${rounded}` : ` - ${Math.abs(rounded)}`;
};

const mapCutAngles = (
  cutRaw: string,
): { cutStart: "45" | "90"; cutEnd: "45" | "90" } => {
  const c = (cutRaw || "").trim().toUpperCase();
  if (c === "I" || c === "II" || c === "45") {
    return { cutStart: "45", cutEnd: "45" };
  }
  if (c === "IR") {
    return { cutStart: "45", cutEnd: "90" };
  }
  if (c === "RI") {
    return { cutStart: "90", cutEnd: "45" };
  }
  return { cutStart: "90", cutEnd: "90" };
};

const extractTagThickness = (tag: string): number => {
  const m = (tag || "").match(/(\d+(?:[.,]\d+)?)/);
  return m ? parseLocalizedNumber(m[1]) : 0;
};

const detectLineFromName = (name: string): string => {
  const upper = name.toUpperCase();
  const knownLines = [
    "ROTONDA 640",
    "ROTONDA 750",
    "MODENA 2",
    "MODENA",
    "A30 NEW",
    "A30",
    "A40",
    "HERRERO",
    "MASSA",
    "HA62",
    "HA110",
    "EKONAL",
    "PRISMA",
    "FUSION HYDRO",
  ];
  for (const l of knownLines) {
    if (upper.includes(l)) return l;
  }
  const words = upper
    .replace(/CORREDIZA|VENTANA|PUERTA|PAÑO FIJO|BANDEROLA|OSCILOBATIENTE/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.slice(0, 2).join(" ") || "LÍNEA BASE";
};

const detectTypology = (
  name: string,
  leaves: number,
  frameLeafProfiles: Array<{ cutCode: string; role: string; tag: string }>,
): {
  type: ProductRecipe["type"];
  visualType: string;
  isSliding: boolean;
} => {
  const upper = name.toUpperCase();
  const isSliding =
    upper.includes("CORRED") ||
    upper.includes("CORR") ||
    upper.includes("SLIDING") ||
    frameLeafProfiles.some((p) => p.tag.toLowerCase().includes("zóc") || p.tag.toLowerCase().includes("zoc"));

  if (upper.includes("PAÑO FIJO") || upper.includes("PANO FIJO") || /\bPF\b/.test(upper)) {
    return { type: "Paño Fijo", visualType: "fixed", isSliding: false };
  }
  if (upper.includes("PUERTA")) {
    return {
      type: "Puerta",
      visualType: leaves >= 2 ? "double_swing_door" : "swing_door",
      isSliding: false,
    };
  }
  if (upper.includes("BANDEROLA")) {
    return { type: "Banderola", visualType: "banderola", isSliding: false };
  }
  if (upper.includes("VENTILUZ")) {
    return { type: "Banderola", visualType: "ventiluz", isSliding: false };
  }
  if (upper.includes("PROYECTANTE") || upper.includes("DESPLAZABLE")) {
    return { type: "Ventana", visualType: "projecting", isSliding: false };
  }
  if (upper.includes("OSCILOBATIENTE")) {
    return { type: "Ventana", visualType: "tilt_turn", isSliding: false };
  }
  if (upper.includes("MOSQUITERO")) {
    return { type: "Mosquitero", visualType: "mosquitero", isSliding };
  }
  if (upper.includes("MAMPARA")) {
    return {
      type: "Mampara",
      visualType: isSliding ? "mampara_vidrio_corrediza" : "mampara_fija",
      isSliding,
    };
  }
  if (isSliding) {
    const safeLeaves = leaves >= 4 ? 4 : leaves === 3 ? 3 : 2;
    const leafCuts = frameLeafProfiles.filter((p) => p.role !== "Marco");
    const frameCuts = frameLeafProfiles.filter((p) => p.role === "Marco");
    const allFrame45 =
      frameCuts.length > 0 &&
      frameCuts.every((p) => p.cutCode === "I" || p.cutCode === "II");
    const hasLeaf90 = leafCuts.some(
      (p) => p.cutCode === "RR" || p.cutCode === "R",
    );
    const hasLeaf45 = leafCuts.some(
      (p) => p.cutCode === "I" || p.cutCode === "II" || p.cutCode === "IR" || p.cutCode === "RI",
    );
    const zocaloProf = frameLeafProfiles.find((p) =>
      p.tag.toLowerCase().includes("zóc") || p.tag.toLowerCase().includes("zoc"),
    );
    const zocThick = extractTagThickness(zocaloProf?.tag || "");
    const highZoc = zocThick >= 70;

    if (allFrame45 && hasLeaf90 && !hasLeaf45) {
      return {
        type: "Ventana",
        visualType: `sliding_${safeLeaves}_45_90_${highZoc ? "high" : "low"}`,
        isSliding: true,
      };
    }
    if (!allFrame45 && hasLeaf90) {
      return {
        type: "Ventana",
        visualType: `sliding_${safeLeaves}_90_${highZoc ? "high" : "low"}`,
        isSliding: true,
      };
    }
    return {
      type: "Ventana",
      visualType: `sliding_${safeLeaves}_45`,
      isSliding: true,
    };
  }

  return {
    type: "Ventana",
    visualType: leaves >= 2 ? "double_swing_v_45" : "swing_v",
    isSliding: false,
  };
};

const classifyAxisAndRole = (
  detail: string,
  tag: string,
): { axis: "W" | "H"; role: NonNullable<RecipeProfile["role"]> } => {
  const combined = `${detail} ${tag}`.toLowerCase();
  const tagLower = tag.toLowerCase();

  const isHorizontal =
    tagLower.includes("umb") ||
    tagLower.includes("dtel") ||
    tagLower.includes("dintel") ||
    tagLower.includes("czal") ||
    tagLower.includes("cabezal") ||
    tagLower.includes("cab") ||
    tagLower.includes("zóc") ||
    tagLower.includes("zoc") ||
    tagLower.includes("tapaj") ||
    combined.includes("umbral") ||
    combined.includes("dintel") ||
    combined.includes("cabezal") ||
    combined.includes("zócalo") ||
    combined.includes("zocalo") ||
    combined.includes("zoc/");

  const isVertical =
    !isHorizontal &&
    (tagLower.includes("jba") ||
      tagLower.includes("jamb") ||
      tagLower.includes("pte") ||
      tagLower.includes("lat") ||
      tagLower.includes("cen") ||
      tagLower.includes("cruce") ||
      combined.includes("jamba") ||
      combined.includes("parante") ||
      combined.includes("cruce") ||
      combined.includes("vertical"));

  const axis: "W" | "H" = isVertical ? "H" : isHorizontal ? "W" : "H";

  let role: NonNullable<RecipeProfile["role"]> = "Hoja";
  if (
    combined.includes("contravidrio") ||
    combined.includes("contrav") ||
    tagLower.includes("c/v")
  ) {
    role = "Contravidrio";
  } else if (combined.includes("mosquitero")) {
    role = "Mosquitero";
  } else if (
    tagLower.includes("umb") ||
    tagLower.includes("dtel") ||
    tagLower.includes("jba") ||
    combined.includes("mco") ||
    combined.includes("marco")
  ) {
    role = "Marco";
  } else if (
    tagLower.includes("zóc") ||
    tagLower.includes("zoc") ||
    (combined.includes("zócalo") && !combined.includes("cabezal")) ||
    (combined.includes("zocalo") && !combined.includes("cabezal"))
  ) {
    role = "Zócalo";
  } else if (combined.includes("cruce")) {
    role = "Hoja";
  } else if (combined.includes("travesaño") || combined.includes("travesano")) {
    role = "Travesaño";
  }

  return { axis, role };
};

export const recomputeFormulaFromReference = (
  lengthMm: number,
  axis: "W" | "H",
  role: RecipeProfile["role"],
  baseWidth: number,
  baseHeight: number,
  leaves: number,
  isSliding: boolean,
): string => {
  const safeLeaves = Math.max(1, leaves || 1);
  if (axis === "W") {
    const isSlidingLeafHorizontal =
      isSliding &&
      safeLeaves > 1 &&
      role !== "Marco" &&
      role !== "Tapajuntas" &&
      role !== "Travesaño" &&
      Math.abs(lengthMm - baseWidth / safeLeaves) < Math.abs(lengthMm - baseWidth);

    if (isSlidingLeafHorizontal) {
      const baseLeaf = baseWidth / safeLeaves;
      const diff = Math.round((lengthMm - baseLeaf) * 100) / 100;
      const suffix = formatSignedTerm(diff);
      return `(W / ${safeLeaves})${suffix}`;
    }

    const diff = Math.round((lengthMm - baseWidth) * 100) / 100;
    return `W${formatSignedTerm(diff)}`;
  }

  const diff = Math.round((lengthMm - baseHeight) * 100) / 100;
  return `H${formatSignedTerm(diff)}`;
};

export const parseProductionReportText = (
  rawText: string,
  aluminum: AluminumProfile[],
  accessories: Accessory[],
): ParsedProductionReport => {
  const normalized = (rawText || "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n").map((l) => l.trimEnd());
  const warnings: string[] = [];

  // 1. Parse header block (can span 1-3 lines before ". Perfiles")
  let headerLines: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (/^P\s*A\s*R\s*T\s*E/i.test(t) || /^=+$/.test(t)) continue;
    if (
      t.startsWith(".") ||
      /^CODIGO\s+ACCESORIOS/i.test(t) ||
      /^[A-Z0-9._-]+\s+.+\s+\d+\s+\d+(?:[.,]\d+)?\s+[IRir]{1,2}/.test(t)
    ) {
      break;
    }
    headerLines.push(t);
    if (t.endsWith(".") && headerLines.length >= 1) break;
  }

  const headerText = headerLines.join(" ").replace(/\s+/g, " ").trim();

  // Extract base dimensions ("de 1000x1000")
  const dimMatch = headerText.match(
    /\bde\s+(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d+(?:[.,]\d+)?)/i,
  );
  const baseWidth = dimMatch ? parseLocalizedNumber(dimMatch[1]) : 1000;
  const baseHeight = dimMatch ? parseLocalizedNumber(dimMatch[2]) : 1000;

  // Extract leaves ("2 hojas")
  const leavesMatch = headerText.match(/(\d+)\s*hojas?/i);
  let leaves = leavesMatch ? parseInt(leavesMatch[1], 10) : 0;

  // Extract item code & name
  let itemCode = "VC1";
  let openingName = "ABERTURA IMPORTADA";
  if (headerText) {
    const beforeDim = dimMatch
      ? headerText.slice(0, dimMatch.index).replace(/,\s*$/, "").trim()
      : headerText;
    const codeNameMatch = beforeDim.match(
      /^(?:\d+\s+)?([A-Za-z0-9._-]+)\s+(.+)$/,
    );
    if (codeNameMatch) {
      itemCode = codeNameMatch[1].trim();
      openingName = codeNameMatch[2].trim();
    } else {
      openingName = beforeDim;
    }
  }

  // 2. Scan sections and lines
  type Section = "none" | "profiles" | "tapajuntas" | "revestimientos" | "accessories";
  let section: Section = "none";

  const rawProfiles: Array<{
    rawLine: string;
    code: string;
    detail: string;
    quantity: number;
    lengthMm: number;
    cutCode: string;
    tag: string;
    weightPerMeter: number;
    section: "frame_leaf" | "tapajuntas";
  }> = [];

  let glassCode = "";
  let glassDetail = "";
  let glassPanesCount = 1;
  let glassWidthMm = baseWidth;
  let glassHeightMm = baseHeight;
  let hasGlass = false;

  const rawAccessories: Array<{
    rawLine: string;
    code: string;
    detail: string;
    quantity: number;
    unit: string;
  }> = [];

  for (const rawLine of lines) {
    const t = rawLine.trim();
    if (!t) continue;

    if (/^\.\s*Perfiles/i.test(t) || /^Perfiles\s+de\s+/i.test(t)) {
      section = "profiles";
      continue;
    }
    if (/^\.\s*Tapajunta/i.test(t) || /^Tapajunta/i.test(t)) {
      section = "tapajuntas";
      continue;
    }
    if (/^\.\s*Revestimiento/i.test(t) || /^Revestimientos/i.test(t)) {
      section = "revestimientos";
      continue;
    }
    if (/^CODIGO\s+ACCESORIOS/i.test(t)) {
      section = "accessories";
      continue;
    }
    if (
      /^KILOGRAMOS\s+DE\s+PERFILES/i.test(t) ||
      /^M2\s+DE\s+REVESTIMIENTOS/i.test(t) ||
      /^=+$/.test(t)
    ) {
      if (/^M2\s+DE\s+REVESTIMIENTOS/i.test(t)) {
        section = "accessories";
      }
      continue;
    }

    // Revestimientos line: Float4  Float Cristal 4mm   2 de 390x845  [1] ViSimple
    const glassMatch = t.match(
      /^([A-Za-z0-9._-]+)\s+(.+?)\s+(\d+)\s+de\s+(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d+(?:[.,]\d+)?)(?:\s+.*)?$/i,
    );
    if (glassMatch && (section === "revestimientos" || section === "none" || t.toLowerCase().includes(" de "))) {
      hasGlass = true;
      glassCode = glassMatch[1].trim();
      glassDetail = glassMatch[2].trim();
      glassPanesCount = parseInt(glassMatch[3], 10) || 1;
      glassWidthMm = parseLocalizedNumber(glassMatch[4]);
      glassHeightMm = parseLocalizedNumber(glassMatch[5]);
      continue;
    }

    // Profile line: ADR261  Hoja 45º VS  2  502 II  (Czal 66)  (0,68)
    const profMatch = t.match(
      /^([A-Za-z0-9._-]+)\s+(.+?)\s+(\d+)\s+(\d+(?:[.,]\d+)?)\s+([IRir]{1,2}|45|90)(?:\s+\(([^)]+)\))?(?:\s+\(([0-9.,]+)\))?\s*$/,
    );
    if (profMatch && (section === "profiles" || section === "tapajuntas" || section === "none")) {
      const tag = (profMatch[6] || "").trim();
      const weight = parseLocalizedNumber(profMatch[7]);
      const isTapaj =
        section === "tapajuntas" || tag.toLowerCase().includes("tapaj");

      rawProfiles.push({
        rawLine: t,
        code: profMatch[1].trim(),
        detail: profMatch[2].trim(),
        quantity: parseInt(profMatch[3], 10) || 1,
        lengthMm: parseLocalizedNumber(profMatch[4]),
        cutCode: profMatch[5].trim().toUpperCase(),
        tag,
        weightPerMeter: weight,
        section: isTapaj ? "tapajuntas" : "frame_leaf",
      });
      continue;
    }

    // Accessory / labor line: AA034  Cierre Lateral Brio  2u
    const accMatch = t.match(
      /^([A-Za-z0-9._-]+)\s+(.+?)\s+(\d+(?:[.,]\d+)?)\s*(m2|mts|ml|unid|un|kg|gr|u|m|l|g)?\s*$/i,
    );
    if (accMatch) {
      const code = accMatch[1].trim();
      const detail = accMatch[2].trim();
      const qty = parseLocalizedNumber(accMatch[3]);
      const unit = (accMatch[4] || "u").toLowerCase();
      // Ignore header line leftovers if any
      if (code.toUpperCase() === "CODIGO") continue;
      rawAccessories.push({
        rawLine: t,
        code,
        detail,
        quantity: qty,
        unit,
      });
    }
  }

  // Fallback leaves count
  if (!leaves) {
    if (openingName.toUpperCase().includes("CORRED")) {
      leaves = glassPanesCount > 1 ? glassPanesCount : 2;
    } else {
      leaves = glassPanesCount > 1 ? glassPanesCount : 1;
    }
  }

  const classifiedRaw = rawProfiles
    .filter((p) => p.section === "frame_leaf")
    .map((p) => {
      const { axis, role } = classifyAxisAndRole(p.detail, p.tag);
      return { ...p, axis, role };
    });

  const { type, visualType, isSliding } = detectTypology(
    openingName,
    leaves,
    classifiedRaw,
  );

  // Build parsed frame & leaf profiles (merging identical code+role+formula+cuts)
  const mergedProfilesMap = new Map<string, ParsedProfileEntry>();

  classifiedRaw.forEach((rp) => {
    const { cutStart, cutEnd } = mapCutAngles(rp.cutCode);
    const formula = recomputeFormulaFromReference(
      rp.lengthMm,
      rp.axis,
      rp.role,
      baseWidth,
      baseHeight,
      leaves,
      isSliding,
    );
    const thicknessMm = extractTagThickness(rp.tag);
    const matched = aluminum.find(
      (a) => a.code.trim().toUpperCase() === rp.code.trim().toUpperCase(),
    );

    const mergeKey = `${rp.code.toUpperCase()}|${rp.role}|${formula}|${cutStart}|${cutEnd}`;
    const existing = mergedProfilesMap.get(mergeKey);
    if (existing) {
      existing.quantity += rp.quantity;
      if (!existing.thicknessMm && thicknessMm) existing.thicknessMm = thicknessMm;
      if (!existing.weightPerMeter && rp.weightPerMeter) existing.weightPerMeter = rp.weightPerMeter;
    } else {
      mergedProfilesMap.set(mergeKey, {
        rawLine: rp.rawLine,
        code: rp.code,
        detail: rp.detail,
        quantity: rp.quantity,
        lengthMm: rp.lengthMm,
        cutCode: rp.cutCode,
        cutStart,
        cutEnd,
        tag: rp.tag,
        weightPerMeter: rp.weightPerMeter,
        thicknessMm,
        section: "frame_leaf",
        axis: rp.axis,
        role: rp.role,
        formula,
        matchedProfileId: matched?.id,
      });
    }
  });

  const profiles = Array.from(mergedProfilesMap.values());

  // Tapajuntas handling
  const tapajLines = rawProfiles.filter((p) => p.section === "tapajuntas");
  let tapajuntasCode: string | undefined;
  let tapajuntasDetail: string | undefined;
  let tapajuntasThickness: number | undefined;
  let tapajuntasWeightPerMeter: number | undefined;
  let matchedTapajuntasId: string | undefined;

  if (tapajLines.length > 0) {
    const firstTap = tapajLines[0];
    tapajuntasCode = firstTap.code;
    tapajuntasDetail = firstTap.detail;
    tapajuntasWeightPerMeter = firstTap.weightPerMeter;
    const fromTag = extractTagThickness(firstTap.tag);
    const fromDiff = Math.round(((firstTap.lengthMm - baseWidth) / 2) * 100) / 100;
    tapajuntasThickness = fromTag > 0 ? fromTag : Math.max(0, fromDiff);
    matchedTapajuntasId = aluminum.find(
      (a) => a.code.trim().toUpperCase() === firstTap.code.trim().toUpperCase(),
    )?.id;
  }

  // Glass formulas
  let glassFormulaW = "W - 50";
  let glassFormulaH = "H - 50";
  let glassDiffW = -50;
  let glassDiffH = -50;

  if (hasGlass) {
    const usesDividedWidth = isSliding || (leaves > 1 && glassPanesCount === leaves);
    const refBaseW = usesDividedWidth ? baseWidth / Math.max(1, leaves) : baseWidth;
    glassDiffW = Math.round((glassWidthMm - refBaseW) * 100) / 100;
    glassDiffH = Math.round((glassHeightMm - baseHeight) * 100) / 100;
    glassFormulaW = `W${formatSignedTerm(glassDiffW)}`;
    glassFormulaH = `H${formatSignedTerm(glassDiffH)}`;
  } else {
    warnings.push("No se detectó sección de Revestimientos/Vidrio; se dejó fórmula base W - 50 / H - 50.");
  }

  // Leaf horizontal & vertical reference formulas for linear felpa estimation
  const leafHorizProfile = profiles.find(
    (p) => p.axis === "W" && (p.role === "Hoja" || p.role === "Zócalo"),
  );
  const leafVertProfile = profiles.find(
    (p) => p.axis === "H" && p.role === "Hoja",
  );

  // Accessories parsing
  const parsedAccessories: ParsedAccessoryEntry[] = rawAccessories.map((ra) => {
    const detailLower = ra.detail.toLowerCase();
    const codeUpper = ra.code.toUpperCase();

    const isLaborOrShipping =
      ra.unit === "m2" ||
      detailLower.includes("m. obra") ||
      detailLower.includes("mano de obra") ||
      codeUpper.startsWith("M2F") ||
      codeUpper === "FLETE" ||
      detailLower.includes("flete");

    const isLinear =
      ra.unit === "m" || ra.unit === "ml" || ra.unit === "mts";

    let formula = "";
    let qty = ra.quantity;

    if (isLinear) {
      const isGasket =
        detailLower.includes("burl") ||
        detailLower.includes("epdm") ||
        detailLower.includes("goma");
      const isBrush =
        detailLower.includes("cepillo") ||
        detailLower.includes("felpa") ||
        detailLower.includes("fin seal");

      if (isGasket && hasGlass) {
        const wExpr =
          isSliding || (leaves > 1 && glassPanesCount === leaves)
            ? `(W / ${Math.max(1, leaves)}${formatSignedTerm(glassDiffW)})`
            : `(W${formatSignedTerm(glassDiffW)})`;
        const hExpr = `(H${formatSignedTerm(glassDiffH)})`;
        formula = `(${wExpr} + ${hExpr}) * 2`;
        qty = Math.max(1, glassPanesCount);
      } else if (isBrush && isSliding && leafHorizProfile && leafVertProfile) {
        const candidateFormula = `4 * (${leafHorizProfile.formula}) + ${leaves * 4} * (${leafVertProfile.formula})`;
        const evalMeters =
          evaluateFormula(candidateFormula, baseWidth, baseHeight, 1, 1) / 1000;
        if (Math.abs(Math.round(evalMeters) - ra.quantity) <= 1.2) {
          formula = candidateFormula;
          qty = 1;
        } else {
          // Fit proportionally to W + H based on reference
          const factor = Math.max(
            1,
            Math.round((ra.quantity * 1000) / (baseWidth + baseHeight)),
          );
          formula = `((W + H) * ${factor})`;
          qty = 1;
        }
      } else {
        const perimMeters = (2 * baseWidth + 2 * baseHeight) / 1000;
        const mult = perimMeters > 0 ? Math.max(1, Math.round(ra.quantity / perimMeters)) : 1;
        formula = mult === 1 ? "(W + H) * 2" : `((W + H) * 2) * ${mult}`;
        qty = 1;
      }
    }

    const matched = accessories.find(
      (a) => a.code.trim().toUpperCase() === ra.code.trim().toUpperCase(),
    );

    return {
      rawLine: ra.rawLine,
      code: ra.code,
      detail: ra.detail,
      quantity: qty,
      unit: ra.unit,
      isLinear,
      formula,
      includeByDefault: !isLaborOrShipping,
      skipReason: isLaborOrShipping
        ? ra.unit === "m2" || detailLower.includes("obra")
          ? "Mano de obra (AristaStudio usa % global)"
          : "Flete (opcional)"
        : undefined,
      matchedAccessoryId: matched?.id,
    };
  });

  if (profiles.length === 0) {
    warnings.push(
      "No se detectaron perfiles en formato estándar. Verificá que hayas pegado las líneas completas debajo de 'Perfiles de Marco y Hojas'.",
    );
  }

  return {
    itemCode,
    name: openingName.toUpperCase(),
    line: detectLineFromName(openingName),
    type,
    visualType,
    baseWidth: baseWidth || 1000,
    baseHeight: baseHeight || 1000,
    leaves: Math.max(1, leaves),
    isSliding,
    tapajuntasCode,
    tapajuntasDetail,
    tapajuntasThickness,
    tapajuntasWeightPerMeter,
    matchedTapajuntasId,
    glassCode,
    glassDetail,
    glassPanesCount,
    glassWidthMm,
    glassHeightMm,
    glassFormulaW,
    glassFormulaH,
    profiles,
    accessories: parsedAccessories,
    warnings,
  };
};

export const buildRecipeFromParsedReport = (
  parsed: ParsedProductionReport,
  aluminum: AluminumProfile[],
  accessories: Accessory[],
  selectedAccessoryFlags: Record<number, boolean>,
): {
  recipe: ProductRecipe;
  missingProfiles: Array<{
    code: string;
    detail: string;
    weightPerMeter: number;
    thickness: number;
  }>;
  missingAccessories: Array<{
    code: string;
    detail: string;
  }>;
} => {
  const missingProfilesMap = new Map<
    string,
    { code: string; detail: string; weightPerMeter: number; thickness: number }
  >();
  const missingAccessoriesMap = new Map<
    string,
    { code: string; detail: string }
  >();

  const findAlu = (code: string) =>
    aluminum.find(
      (a) => a.code.trim().toUpperCase() === code.trim().toUpperCase(),
    );

  const findAcc = (code: string) =>
    accessories.find(
      (a) => a.code.trim().toUpperCase() === code.trim().toUpperCase(),
    );

  const recipeProfiles: RecipeProfile[] = parsed.profiles.map((p) => {
    const alu = findAlu(p.code);
    if (!alu && !missingProfilesMap.has(p.code.toUpperCase())) {
      missingProfilesMap.set(p.code.toUpperCase(), {
        code: p.code,
        detail: p.detail,
        weightPerMeter: p.weightPerMeter || 0.5,
        thickness: p.thicknessMm || 40,
      });
    }
    return {
      profileId: alu?.id || `missing:${p.code}`,
      quantity: p.quantity,
      formula: p.formula,
      cutStart: p.cutStart,
      cutEnd: p.cutEnd,
      role: p.role,
    };
  });

  let defaultTapajuntasProfileId: string | undefined;
  if (parsed.tapajuntasCode) {
    const tapAlu = findAlu(parsed.tapajuntasCode);
    if (tapAlu) {
      defaultTapajuntasProfileId = tapAlu.id;
    } else if (!missingProfilesMap.has(parsed.tapajuntasCode.toUpperCase())) {
      missingProfilesMap.set(parsed.tapajuntasCode.toUpperCase(), {
        code: parsed.tapajuntasCode,
        detail: parsed.tapajuntasDetail || "Tapajuntas",
        weightPerMeter: parsed.tapajuntasWeightPerMeter || 0.26,
        thickness: parsed.tapajuntasThickness || 33,
      });
    }
  }

  const recipeAccessories: RecipeAccessory[] = [];
  parsed.accessories.forEach((a, idx) => {
    const isSelected =
      selectedAccessoryFlags[idx] !== undefined
        ? selectedAccessoryFlags[idx]
        : a.includeByDefault;
    if (!isSelected) return;

    const acc = findAcc(a.code);
    if (!acc && !missingAccessoriesMap.has(a.code.toUpperCase())) {
      missingAccessoriesMap.set(a.code.toUpperCase(), {
        code: a.code,
        detail: a.detail,
      });
    }
    recipeAccessories.push({
      accessoryId: acc?.id || `missing:${a.code}`,
      quantity: a.quantity,
      isLinear: a.isLinear || undefined,
      formula: a.isLinear ? a.formula : undefined,
      isAlternative: false,
    });
  });

  const recipe: ProductRecipe = {
    id: `imp-part-${Date.now()}`,
    name: parsed.name.trim() || "RECETA IMPORTADA",
    line: parsed.line.trim() || "LÍNEA BASE",
    type: parsed.type,
    visualType: parsed.visualType,
    leaves: parsed.leaves,
    profiles: recipeProfiles,
    accessories: recipeAccessories,
    glassFormulaW: parsed.glassFormulaW,
    glassFormulaH: parsed.glassFormulaH,
    glassDeductionW: 0,
    glassDeductionH: 0,
    defaultTapajuntas: Boolean(parsed.tapajuntasCode),
    tapajuntasThickness: parsed.tapajuntasThickness || 0,
    defaultTapajuntasProfileId,
    transomThickness: 100,
    isLocked: false,
  };

  return {
    recipe,
    missingProfiles: Array.from(missingProfilesMap.values()),
    missingAccessories: Array.from(missingAccessoriesMap.values()),
  };
};
