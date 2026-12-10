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
  alternative?: "A" | "B";
  formula: string;
  includeByDefault?: boolean;
  variableNote?: string;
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

export type ReportParsingMode = "auto" | "production_report" | "catalog_cut_sheet";

export interface ParsedProductionReport {
  sourceFormat?: "production_report" | "catalog_cut_sheet";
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
  dvhFormulaW?: string;
  dvhFormulaH?: string;
  hasCatalogGlass?: boolean;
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

const normalizeCatalogCode = (rawCode: string): string => {
  const cleaned = (rawCode || "")
    .replace(/\(\s*\d+\s*\)/g, "")
    .trim()
    .toUpperCase();
  // Colapsar espacio típico de PDF entre prefijo de letras y número (ej. "ADR 1160" -> "ADR1160")
  if (/^[A-Z]{1,6}\s+\d+[A-Z0-9./-]*$/.test(cleaned)) {
    return cleaned.replace(/\s+/g, "");
  }
  return cleaned;
};

const compactCodeKey = (code: string): string =>
  (code || "")
    .replace(/\(\s*\d+\s*\)/g, "")
    .replace(/\s+/g, "")
    .trim()
    .toUpperCase();

export const findAluminumByCode = (
  aluminum: AluminumProfile[],
  code: string,
): AluminumProfile | undefined => {
  const exact = code.trim().toUpperCase();
  const compact = compactCodeKey(code);
  return (
    aluminum.find((a) => a.code.trim().toUpperCase() === exact) ||
    aluminum.find((a) => compactCodeKey(a.code) === compact)
  );
};

export const findAccessoryByCode = (
  accessories: Accessory[],
  code: string,
): Accessory | undefined => {
  const exact = code.trim().toUpperCase();
  const compact = compactCodeKey(code);
  return (
    accessories.find((a) => a.code.trim().toUpperCase() === exact) ||
    accessories.find((a) => compactCodeKey(a.code) === compact) ||
    (code.trim().includes(" ")
      ? accessories.find((a) => (a.detail || "").trim().toUpperCase() === exact)
      : undefined)
  );
};

const convertCatalogFormulaToWH = (rawExpr: string): string => {
  let expr = (rawExpr || "")
    .trim()
    .replace(/,/g, ".")
    .replace(/[×xX]/g, "*")
    .replace(/÷/g, "/");

  // Reemplazar variable A / a por W (Ancho en catálogos Aluar/argentinos)
  expr = expr.replace(/(^|[^A-Za-z_])[Aa](?=$|[^A-Za-z_])/g, "$1W");
  // Normalizar h minúscula a H
  expr = expr.replace(/(^|[^A-Za-z_])h(?=$|[^A-Za-z_])/g, "$1H");
  // Normalizar w minúscula a W
  expr = expr.replace(/(^|[^A-Za-z_])w(?=$|[^A-Za-z_])/g, "$1W");

  // Multiplicación implícita: 2W -> 2 * W, 2(W+H) -> 2 * (W+H), )W -> ) * W
  expr = expr.replace(/(\d)([WH(])/g, "$1 * $2");
  expr = expr.replace(/(\))([WH\d(])/g, "$1 * $2");
  expr = expr.replace(/([WH])(\()/g, "$1 * $2");

  // Espaciado limpio de operadores
  expr = expr
    .replace(/\s*([+\-*/])\s*/g, " $1 ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s+/g, " ")
    .trim();

  // Corregir signo negativo unario al inicio o tras '('
  expr = expr.replace(/^-\s+/, "-").replace(/\(\s*-\s+/g, "(-");
  return expr;
};

const detectLineFromName = (name: string): string => {
  const upper = name.toUpperCase();
  const knownLines = [
    "ROTONDA 640",
    "ROTONDA 750",
    "MODENA 2",
    "MODENA",
    "MÓDENA",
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
    if (upper.includes(l)) return l.replace("Ó", "O");
  }
  const words = upper
    .replace(
      /\b(MEDIDAS DE CORTE|CORREDIZA|VENTANA|PUERTA|PAÑO FIJO|PANO FIJO|BANDEROLA|OSCILOBATIENTE|PROYECTANTE|VENTILUZ|DE ABRIR|DE REBATIR|ABRIR|REBATIR|DE|HOJAS?|\d+)\b/g,
      "",
    )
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

const normalizeSingleCutSide = (token: string): "45" | "90" | null => {
  const t = (token || "").trim().toLowerCase();
  if (!t) return null;
  if (t === "45" || t === "45°" || t === "45º" || t === "i" || t.startsWith("inglet")) {
    return "45";
  }
  if (t === "90" || t === "90°" || t === "90º" || t === "r" || t.startsWith("rect")) {
    return "90";
  }
  return null;
};

const extractCutFromEnd = (
  line: string,
): { cutStart: "45" | "90"; cutEnd: "45" | "90"; index: number } | null => {
  const pairedRegex =
    /(?:^|\s|\t|\|)((?:45|90)\s*[°º]?|inglete|recto|[ir])\s*[\/\-]\s*((?:45|90)\s*[°º]?|inglete|recto|[ir])\s*$/i;
  const pairedMatch = line.match(pairedRegex);
  if (pairedMatch && pairedMatch.index !== undefined) {
    const s = normalizeSingleCutSide(pairedMatch[1]);
    const e = normalizeSingleCutSide(pairedMatch[2]);
    if (s && e) {
      const fullMatch = pairedMatch[0];
      const leadingLen = fullMatch.length - fullMatch.trimStart().length;
      return {
        cutStart: s,
        cutEnd: e,
        index: pairedMatch.index + leadingLen,
      };
    }
  }

  const singleWordOrDegRegex =
    /(?:^|\s|\t|\|)(inglete|recto|(?:45|90)\s*[°º])\s*$/i;
  const singleMatch = line.match(singleWordOrDegRegex);
  if (singleMatch && singleMatch.index !== undefined) {
    const side = normalizeSingleCutSide(singleMatch[1]);
    if (side) {
      const fullMatch = singleMatch[0];
      const leadingLen = fullMatch.length - fullMatch.trimStart().length;
      return {
        cutStart: side,
        cutEnd: side,
        index: singleMatch.index + leadingLen,
      };
    }
  }

  return null;
};

const isStandaloneCutLine = (line: string): boolean => {
  const t = (line || "").trim();
  return (
    /^(?:(?:45|90)\s*[°º]?|inglete|recto|[ir])\s*[\/\-]\s*(?:(?:45|90)\s*[°º]?|inglete|recto|[ir])$/i.test(t) ||
    /^(?:inglete|recto|(?:45|90)\s*[°º])$/i.test(t)
  );
};

const extractThicknessMmFromText = (text: string): number => {
  const m = (text || "").match(/(\d+(?:[.,]\d+)?)\s*mm\b/i);
  return m ? parseLocalizedNumber(m[1]) : 0;
};

const parseGlassPairExpression = (
  exprRaw: string,
): { wFormula: string; hFormula: string } | null => {
  const cleaned = (exprRaw || "").trim();
  if (!cleaned) return null;

  let parts: string[] = [];
  if (cleaned.includes("//")) {
    parts = cleaned.split("//").map((p) => p.trim()).filter(Boolean);
  } else if (cleaned.includes("|")) {
    parts = cleaned.split("|").map((p) => p.trim()).filter(Boolean);
  } else if (cleaned.includes(";")) {
    parts = cleaned.split(";").map((p) => p.trim()).filter(Boolean);
  } else if (cleaned.includes("×")) {
    parts = cleaned.split("×").map((p) => p.trim()).filter(Boolean);
  } else if (/\s+[xX]\s+/.test(cleaned)) {
    parts = cleaned.split(/\s+[xX]\s+/).map((p) => p.trim()).filter(Boolean);
  } else if (/\s+\/\s+(?=(?:alto\s*[:=]?\s*)?(?:\d+(?:[.,]\d+)?\s*\*?\s*)?[Hh]\b)/i.test(cleaned)) {
    parts = cleaned
      .split(/\s+\/\s+(?=(?:alto\s*[:=]?\s*)?(?:\d+(?:[.,]\d+)?\s*\*?\s*)?[Hh]\b)/i)
      .map((p) => p.trim())
      .filter(Boolean);
  }

  if (parts.length < 2) return null;

  const stripAxisLabel = (s: string) =>
    s.replace(/^(?:ancho|alto|w|h)\s*[:=]\s*/i, "").trim();

  const p0 = stripAxisLabel(parts[0]);
  const p1 = stripAxisLabel(parts[1]);

  let rawW = p0;
  let rawH = p1;
  // Si vienen invertidos (H primero y A/W después), normalizarlos
  if (
    /[Hh]/.test(p0) &&
    !/[AaWw]/.test(p0) &&
    /[AaWw]/.test(p1) &&
    !/[Hh]/.test(p1)
  ) {
    rawW = p1;
    rawH = p0;
  }

  const wFormula = convertCatalogFormulaToWH(rawW);
  const hFormula = convertCatalogFormulaToWH(rawH);
  if (!wFormula || !hFormula) return null;
  return { wFormula, hFormula };
};

const looksLikeProductionReportFormat = (rawText: string): boolean => {
  const t = rawText || "";
  if (/^P\s*A\s*R\s*T\s*E\b/im.test(t)) return true;
  if (/^\.\s*Perfiles\b/im.test(t)) return true;
  if (/\bde\s+\d+\s*[xX×]\s*\d+\b/.test(t) && /\b\d+\s+[IRir]{1,2}\s+\(/.test(t)) {
    return true;
  }
  return false;
};

const isCatalogCutSheetFormat = (rawText: string): boolean => {
  const t = rawText || "";
  if (looksLikeProductionReportFormat(t)) return false;
  if (/\b(45|90)\s*[°º]?\s*[\/\-]\s*(45|90)\s*[°º]?\b/.test(t)) return true;
  if (/medidas\s+de\s+corte/i.test(t)) return true;
  if (/descuento\s+de\s+(?:perfiles|vidrios)/i.test(t)) return true;
  if (/\bcant\.?\s+(?:c[oó]digo|medida)\b/i.test(t)) return true;
  if (/accesorios(?:\s*,\s*herrajes|\s+y\s+guarniciones)/i.test(t)) return true;
  if (/\b(?:inglete|recto)\s*(?:[\/\-]\s*(?:inglete|recto))?\s*$/im.test(t)) return true;
  if (/\b(?:vidrios?|cristales?)\b[\s\S]{0,160}[AWHawh]\s*[-+*/]\s*\d+/i.test(t)) return true;
  if (/\b(?:[AWH]\s*[-+*/]\s*\d+|\d+\s*[AWH]\s*\+\s*\d+\s*[AWH])\b/.test(t)) {
    return true;
  }
  return false;
};

const isCatalogSectionHeader = (
  line: string,
): "profiles" | "accessories" | "glasses" | null => {
  const t = (line || "").trim();
  if (/^(?:descuento\s+de\s+)?perfiles\b/i.test(t)) return "profiles";
  if (/^(?:accesorios(?:\s*,\s*herrajes|\s+y\s+guarniciones|\b)|guarniciones|herrajes)\b/i.test(t)) {
    return "accessories";
  }
  if (/^(?:descuento\s+de\s+)?(?:vidrios?|cristales?)\b(?:\s*\([^)]*\))?(?:\s*:)?\s*$/i.test(t)) {
    return "glasses";
  }
  return null;
};

const isCatalogTableColumnHeader = (line: string): boolean => {
  const t = (line || "").trim();
  return (
    (/^(?:c[oó]digo|cant\.?)\b/i.test(t) &&
      /(?:descripci[oó]n|cant\.?|medida|corte|f[oó]rmula|[aá]ng\.?)/i.test(t))
  );
};

const adjustSimpleAxisOffset = (formula: string, deltaMm: number): string | undefined => {
  if (!Number.isFinite(deltaMm) || deltaMm === 0) return formula;
  const m = (formula || "").trim().match(/^([WH])\s*([+-])\s*(\d+(?:[.,]\d+)?)$/i);
  if (!m) return undefined;
  const axis = m[1].toUpperCase();
  const sign = m[2] === "-" ? -1 : 1;
  const baseVal = sign * parseLocalizedNumber(m[3]);
  const nextVal = Math.round((baseVal + deltaMm) * 100) / 100;
  if (nextVal === 0) return axis;
  return nextVal > 0 ? `${axis} + ${nextVal}` : `${axis} - ${Math.abs(nextVal)}`;
};

const parseCatalogCutSheetText = (
  rawText: string,
  aluminum: AluminumProfile[],
  accessories: Accessory[],
): ParsedProductionReport => {
  const rawLines = (rawText || "").replace(/\r\n/g, "\n").split("\n");
  const warnings: string[] = [];

  // Pre-unir líneas sueltas producto de saltos de tabla al copiar desde PDF/Excel/Tarjetas
  const lines: string[] = [];
  let scanSection: "none" | "profiles" | "accessories" | "glasses" = "none";

  const isStandaloneAccessoryQty = (txt: string): boolean =>
    /^(?:\*{1,2}|\d+(?:[.,]\d+)?\s*(?:u\.?|un\.?|unid\.?|pares?|par|m|ml|mts|jgo\.?|juegos?|kit\.?)?|\d*\s*[AWHawh]\s*(?:[+\-*/]\s*\d*\s*[AWHawh0-9().,\s]*)?)$/i.test(
      txt.trim(),
    );

  for (const l of rawLines) {
    const trimmed = l.trim();
    if (!trimmed) continue;

    const detectedSec = isCatalogSectionHeader(trimmed);
    if (detectedSec) {
      scanSection = detectedSec;
      lines.push(trimmed);
      continue;
    }

    if (isCatalogTableColumnHeader(trimmed)) {
      lines.push(trimmed);
      continue;
    }

    if (scanSection === "profiles") {
      const prev = lines[lines.length - 1] || "";
      const prevIsHeader =
        isCatalogSectionHeader(prev) !== null || isCatalogTableColumnHeader(prev);
      const prevHasCut = Boolean(extractCutFromEnd(prev));
      const startsNewProfileRow =
        /^(?:\d+(?:[.,]\d+)?\s+(?:\d{3,6}|[A-Za-z]{1,6}\s*\d+)|(?:[A-Z]{1,6}\s+\d+|[A-Za-z]{2,5}\d{2,5}))\b/.test(
          trimmed,
        );

      if (lines.length > 0 && !prevIsHeader && !prevHasCut && !startsNewProfileRow) {
        lines[lines.length - 1] = `${prev} ${trimmed}`;
        continue;
      }
      if (isStandaloneCutLine(trimmed) && lines.length > 0 && !prevIsHeader && !prevHasCut) {
        lines[lines.length - 1] = `${prev} ${trimmed}`;
        continue;
      }
    } else if (scanSection === "accessories") {
      const prev = lines[lines.length - 1] || "";
      const prevIsHeader =
        isCatalogSectionHeader(prev) !== null || isCatalogTableColumnHeader(prev);
      if (
        lines.length > 0 &&
        !prevIsHeader &&
        isStandaloneAccessoryQty(trimmed) &&
        !isStandaloneAccessoryQty(prev)
      ) {
        lines[lines.length - 1] = `${prev} ${trimmed}`;
        continue;
      }
    } else if (scanSection === "glasses") {
      if (
        lines.length > 0 &&
        /^(?:vidrio|cristal|dvh|f[oó]rmula)[^:]*:\s*$/i.test(lines[lines.length - 1])
      ) {
        lines[lines.length - 1] = `${lines[lines.length - 1]} ${trimmed}`;
        continue;
      }
    } else {
      const isStandaloneAngle = isStandaloneCutLine(trimmed);
      const isStandaloneQty = /^(?:\*{1,2}|\d+(?:[.,]\d+)?(?:\s*[AWH].*)?|[1-9]?\s*[AaWwHh]\s*(?:[+\-*/]\s*[0-9AWHa-z()+*/.\s-]+)?)$/.test(
        trimmed,
      );
      if (
        isStandaloneAngle &&
        lines.length > 0 &&
        !extractCutFromEnd(lines[lines.length - 1]) &&
        lines[lines.length - 1].split(/\s+/).length >= 4 &&
        /(?:^|\s)(?:\*+|[AWH]|\d+(?:[.,]\d+)?)\s*$/.test(lines[lines.length - 1])
      ) {
        lines[lines.length - 1] = `${lines[lines.length - 1]} ${trimmed}`;
        continue;
      }
      if (
        isStandaloneQty &&
        lines.length > 0 &&
        /^(?:[A-Z]{1,6}\s+\d+|[A-Za-z0-9._-]+(?:\(\d+\))?)\s+\D+$/.test(lines[lines.length - 1])
      ) {
        lines[lines.length - 1] = `${lines[lines.length - 1]} ${trimmed}`;
        continue;
      }
      if (
        lines.length > 0 &&
        /^(?:vidrio|cristal|dvh|f[oó]rmula)[^:]*:\s*$/i.test(lines[lines.length - 1])
      ) {
        lines[lines.length - 1] = `${lines[lines.length - 1]} ${trimmed}`;
        continue;
      }
    }

    lines.push(trimmed);
  }

  // 1. Título, línea y metadata antes de "Perfiles" / "Accesorios" / "Vidrios"
  const titleLines: string[] = [];
  for (const t of lines) {
    if (isCatalogSectionHeader(t) !== null || isCatalogTableColumnHeader(t)) {
      break;
    }
    if (/^medidas\s+de\s+corte$/i.test(t)) continue;
    if (isStandaloneCutLine(t)) continue;
    if (/^(?:vs|dvh)\s*\d+/i.test(t) || /\bhasta\s+\d+\s*mm\b/i.test(t)) continue;
    // Cortar solo si ya es una fila completa de perfil (código + descripción + corte)
    if (Boolean(extractCutFromEnd(t)) && t.split(/\s+/).length >= 4) {
      break;
    }
    titleLines.push(t);
  }

  const headerText = titleLines.join(" ").replace(/\s+/g, " ").trim();
  const nonBrandTitleLines = titleLines.filter(
    (tl) => !/^(?:aluar\s*[·\-/|]\s*m[oó]dena|aluar\s*[·\-/|]\s*a\d+|aluar\s*[·\-/|]\s*rotonda.*|m[oó]dena|a30(?:\s+new)?|rotonda\s*\d+|herrero)$/i.test(tl.trim()),
  );
  const openingName =
    (nonBrandTitleLines.length > 0 ? nonBrandTitleLines.join(" ") : headerText)
      .replace(/\s+/g, " ")
      .trim() || "RECETA DE CATÁLOGO";
  const detectedLine = detectLineFromName(headerText || openingName);
  const leavesMatch = (headerText || openingName).match(/(\d+)\s*hojas?/i);
  let leaves = leavesMatch ? parseInt(leavesMatch[1], 10) : 0;

  type Section = "none" | "profiles" | "accessories" | "glasses";
  let section: Section = "none";
  let profileCantFirst = false;

  let baseWidth = 1000;
  let baseHeight = 1000;

  let hasCatalogGlass = false;
  let glassPanesCount = 0;
  let glassDetail = "";
  let glassFormulaW = "W - 50";
  let glassFormulaH = "H - 50";
  let dvhFormulaW: string | undefined;
  let dvhFormulaH: string | undefined;
  let refGlassW = 0;
  let refGlassH = 0;
  let glassContravidriosNote = "";
  let pendingGlassSingleW = "";
  let pendingGlassSingleH = "";

  const parsedProfilesRaw: Array<{
    rawLine: string;
    code: string;
    detail: string;
    quantity: number;
    formula: string;
    cutStart: "45" | "90";
    cutEnd: "45" | "90";
    isVariable: boolean;
    variableNote?: string;
    axis: "W" | "H";
    role: NonNullable<RecipeProfile["role"]>;
    alternative?: "A" | "B";
    thicknessMm: number;
  }> = [];

  const parsedAccessoriesRaw: Array<{
    rawLine: string;
    code: string;
    detail: string;
    quantity: number;
    unit: string;
    isLinear: boolean;
    formula: string;
    isVariable: boolean;
    note?: string;
  }> = [];

  for (const t of lines) {
    if (/^medidas\s+de\s+corte$/i.test(t)) continue;

    const headerSec = isCatalogSectionHeader(t);
    if (headerSec === "profiles") {
      section = "profiles";
      const dimMatch = t.match(/A\s*=\s*(\d+(?:[.,]\d+)?)\s*[×xX]\s*H\s*=\s*(\d+(?:[.,]\d+)?)/i);
      if (dimMatch) {
        const bw = parseLocalizedNumber(dimMatch[1]);
        const bh = parseLocalizedNumber(dimMatch[2]);
        if (bw >= 100) baseWidth = bw;
        if (bh >= 100) baseHeight = bh;
      }
      continue;
    }
    if (headerSec === "accessories") {
      section = "accessories";
      continue;
    }
    if (headerSec === "glasses") {
      section = "glasses";
      const panesM = t.match(/(\d+)\s*pa[nñ]/i);
      if (panesM) {
        glassPanesCount = Math.max(1, parseInt(panesM[1], 10));
      }
      continue;
    }

    if (isCatalogTableColumnHeader(t)) {
      if (/^cant\.?\s+c[oó]digo\b/i.test(t)) {
        profileCantFirst = true;
      } else if (/^c[oó]digo\b/i.test(t)) {
        profileCantFirst = false;
      }
      continue;
    }

    if (/^(?:\*+|\(\d+\)|nota\b)/i.test(t)) {
      continue;
    }

    // Detectar líneas de Vidrios / DVH (en sección vidrios o por prefijo explícito)
    const isExplicitGlassPrefix = /^(?:vidrios?|cristales?|dvh)\b[^:]*:/i.test(t);
    if (section === "glasses" || isExplicitGlassPrefix) {
      // Nota de contravidrios compatibles en tarjeta de vidrios (no crear accesorio)
      const contraM = t.match(/^contravidrios?\s*:\s*(.+)$/i);
      if (contraM) {
        glassContravidriosNote = contraM[1].trim();
        continue;
      }

      // Nota comparativa VS / DVH: "Luz interior + 15 mm (VS) / + 20 mm (DVH)."
      const vsDvhDiffM = t.match(
        /\+\s*(\d+(?:[.,]\d+)?)\s*mm\s*\(VS\)\s*\/\s*\+\s*(\d+(?:[.,]\d+)?)\s*mm\s*\(DVH\)/i,
      );
      if (vsDvhDiffM) {
        const vsAdd = parseLocalizedNumber(vsDvhDiffM[1]);
        const dvhAdd = parseLocalizedNumber(vsDvhDiffM[2]);
        const delta = dvhAdd - vsAdd;
        if (hasCatalogGlass && delta !== 0 && !dvhFormulaW) {
          dvhFormulaW = adjustSimpleAxisOffset(glassFormulaW, delta);
          dvhFormulaH = adjustSimpleAxisOffset(glassFormulaH, delta);
        }
        glassDetail = glassDetail
          ? `${glassDetail} · VS +${vsAdd} / DVH +${dvhAdd} mm`
          : `VS +${vsAdd} / DVH +${dvhAdd} mm`;
        continue;
      }

      // Medida numérica de vidrio de referencia: "875 × 875 mm"
      const refDimM = t.match(/^(\d+(?:[.,]\d+)?)\s*[×xX]\s*(\d+(?:[.,]\d+)?)\s*mm\b/i);
      if (refDimM) {
        refGlassW = parseLocalizedNumber(refDimM[1]);
        refGlassH = parseLocalizedNumber(refDimM[2]);
        continue;
      }

      const colonIdx = t.indexOf(":");
      let label = colonIdx !== -1 ? t.slice(0, colonIdx).trim() : "";
      let exprPart = colonIdx !== -1 ? t.slice(colonIdx + 1).trim() : t.trim();
      if (colonIdx === -1) {
        const noColonMatch = exprPart.match(
          /^((?:vidrios?|cristales?|dvh)[^AWH\n]*?)\s+((?:\d+\s*\*?\s*)?[AWHawh(].+)$/i,
        );
        if (noColonMatch) {
          label = noColonMatch[1].trim();
          exprPart = noColonMatch[2].trim();
        }
      }
      const pair = parseGlassPairExpression(exprPart);

      if (pair) {
        const isDvhLine = /\b(?:dvh|doble|termopanel)\b/i.test(label);
        if (isDvhLine) {
          dvhFormulaW = pair.wFormula;
          dvhFormulaH = pair.hFormula;
          if (!hasCatalogGlass) {
            glassFormulaW = pair.wFormula;
            glassFormulaH = pair.hFormula;
            glassDetail = label || "DVH";
            hasCatalogGlass = true;
          }
        } else {
          glassFormulaW = pair.wFormula;
          glassFormulaH = pair.hFormula;
          const cleanLabel =
            label && !/^f[oó]rmula$/i.test(label) ? label : "Vidrio";
          glassDetail = cleanLabel;
          hasCatalogGlass = true;
        }
        continue;
      }

      // Soporte de 2 líneas separadas ("Ancho: A - 68" / "Alto: H - 68")
      if (/^(?:ancho|w)\b/i.test(label) && exprPart) {
        pendingGlassSingleW = convertCatalogFormulaToWH(exprPart);
      } else if (/^(?:alto|h)\b/i.test(label) && exprPart) {
        pendingGlassSingleH = convertCatalogFormulaToWH(exprPart);
      }
      if (pendingGlassSingleW && pendingGlassSingleH) {
        glassFormulaW = pendingGlassSingleW;
        glassFormulaH = pendingGlassSingleH;
        glassDetail = glassDetail || "Vidrio";
        hasCatalogGlass = true;
      }
      continue;
    }

    // Intentar parsear fila de Perfil (termina en 45°/45°, 90°/90°, Inglete, Recto, Inglete/Recto, etc.)
    const cutMatch = extractCutFromEnd(t);
    if (cutMatch && (section === "profiles" || section === "none")) {
      const cutStart = cutMatch.cutStart;
      const cutEnd = cutMatch.cutEnd;
      let withoutAngle = t.slice(0, cutMatch.index).trim();

      // Si viene columna evaluada "1000 mm" o "961 mm" justo antes del corte, retirarla dejando la fórmula
      withoutAngle = withoutAngle.replace(/\s+\d+(?:[.,]\d+)?\s*mm\s*$/i, "").trim();

      let code = "";
      let detail = "";
      let qtyRaw = "";
      let formulaRaw = "";

      const cols = withoutAngle
        .split(/\t|\s*\|\s*|\s{2,}/)
        .map((c) => c.trim())
        .filter(Boolean);

      const looksCantFirstRow =
        profileCantFirst ||
        /^\s*(?:\d+(?:[.,]\d+)?|\*{1,2})\s+(?:\d{3,6}|[A-Za-z]{1,6}\s*\d+[A-Za-z0-9./-]*)(?:\s*\/\s*(?:\d{3,6}|[A-Za-z]{1,6}\s*\d+[A-Za-z0-9./-]*))*\s+/.test(
          withoutAngle,
        );

      if (looksCantFirstRow) {
        if (cols.length >= 4) {
          qtyRaw = cols[0];
          code = cols[1];
          formulaRaw = cols[cols.length - 1];
          detail = cols.slice(2, cols.length - 1).join(" ");
        } else {
          const cfMatch = withoutAngle.match(
            /^(\d+(?:[.,]\d+)?|\*{1,2})\s+((?:\d{3,6}|[A-Za-z]{1,6}\s*\d+[A-Za-z0-9./-]*)(?:\s*\/\s*(?:\d{3,6}|[A-Za-z]{1,6}\s*\d+[A-Za-z0-9./-]*))*)\s+(.+)$/,
          );
          if (cfMatch) {
            qtyRaw = cfMatch[1].trim();
            code = cfMatch[2].trim();
            const rest = cfMatch[3].trim();
            const tailMatch = rest.match(
              /^(.+?)\s+(\*{1,2}|(?:\d(?:[.,]\d+)?\s*\*?\s*|\d+(?:[.,]\d+)?\s*\*\s*)?[AWHawh](?:\s*[+\-*/]\s*(?:\d+(?:[.,]\d+)?|[AWHawh]|\([^)]+\)))*|\([^)]*[AWHawh][^)]*\)(?:\s*[+\-*/]\s*\d+(?:[.,]\d+)?)?)\s*$/,
            );
            if (tailMatch) {
              detail = tailMatch[1].trim();
              formulaRaw = tailMatch[2].trim();
            }
          }
        }
      } else if (cols.length >= 4) {
        code = cols[0];
        detail = cols.slice(1, cols.length - 2).join(" ");
        qtyRaw = cols[cols.length - 2];
        formulaRaw = cols[cols.length - 1];
      } else {
        const codeMatch = withoutAngle.match(
          /^([A-Za-z]{1,6}\s+\d+[A-Za-z0-9./-]*(?:\(\d+\))?|[A-Za-z0-9._-]+(?:\(\d+\))?)\s+(.+)$/,
        );
        if (codeMatch) {
          code = codeMatch[1].trim();
          const rest = codeMatch[2].trim();
          const tailMatch =
            rest.match(
              /^(.+?)\s+(\d+(?:[.,]\d+)?|\*{1,2})\s+(\*{1,2}|(?:\d(?:[.,]\d+)?\s*\*?\s*|\d+(?:[.,]\d+)?\s*\*\s*)?[AWHawh(][AWHawh0-9+\-*/().,\s]*)\s*$/,
            ) ||
            rest.match(
              /^(.+?)\s+(\d+(?:[.,]\d+)?|\*{1,2})\s+(\d+(?:[.,]\d+)?)\s*$/,
            );
          if (tailMatch) {
            detail = tailMatch[1].trim();
            qtyRaw = tailMatch[2].trim();
            formulaRaw = tailMatch[3].trim();
          }
        }
      }

      if (code && detail && qtyRaw && formulaRaw) {
        const isVar = qtyRaw.includes("*") || formulaRaw.includes("*") || qtyRaw === "-" || formulaRaw === "-";
        const qty = isVar ? 1 : Math.max(1, Math.round(parseLocalizedNumber(qtyRaw)) || 1);
        const convertedFormula = isVar ? "H" : convertCatalogFormulaToWH(formulaRaw);

        const axis: "W" | "H" = convertedFormula.includes("W") && !convertedFormula.includes("H")
          ? "W"
          : convertedFormula.includes("H") && !convertedFormula.includes("W")
            ? "H"
            : classifyAxisAndRole(detail, "").axis;

        const detailLower = detail.toLowerCase();
        let role: NonNullable<RecipeProfile["role"]> = classifyAxisAndRole(detail, "").role;
        if (detailLower.includes("pletina")) {
          role = "Otro";
        } else if (detailLower.includes("tapajunta") || detailLower.includes("contramarco")) {
          role = "Tapajuntas";
        }

        const detailThicknessMm = extractThicknessMmFromText(detail);

        // Soportar códigos alternativos en la misma fila (ej. "6215 / 6227") -> Selector A y B
        const splitCodes = code
          .split(/\s*\/\s*/)
          .map((c) => c.trim())
          .filter(Boolean);

        splitCodes.forEach((rawSingleCode, codeIdx) => {
          const cleanCode = normalizeCatalogCode(rawSingleCode);
          const matchedExisting = findAluminumByCode(aluminum, rawSingleCode);
          const finalCode = matchedExisting ? matchedExisting.code : cleanCode;
          const altChoice: "A" | "B" | undefined =
            splitCodes.length >= 2 ? (codeIdx === 0 ? "A" : "B") : undefined;

          if (isVar && codeIdx === 0) {
            warnings.push(
              `${finalCode} (${detail}) figura con cantidad/medida variable (*) en el catálogo; quedó desmarcado por defecto para que decidas si incluirlo.`,
            );
          }

          parsedProfilesRaw.push({
            rawLine: t,
            code: finalCode,
            detail,
            quantity: qty,
            formula: convertedFormula || (axis === "W" ? "W" : "H"),
            cutStart,
            cutEnd,
            isVariable: isVar,
            variableNote: isVar
              ? "Medida/cant. variable (*)"
              : altChoice
                ? `Alternativa ${altChoice}`
                : undefined,
            axis,
            role,
            alternative: altChoice,
            thicknessMm: matchedExisting?.thickness || detailThicknessMm || 0,
          });
        });
        continue;
      }
    }

    // Parsear fila de Accesorio (sección accesorios o línea sin cortes)
    if (section === "accessories" || (!cutMatch && section === "none")) {
      let code = "";
      let detail = "";
      let qtyRaw = "";

      const cols = t
        .split(/\t|\s*\|\s*|\s{2,}/)
        .map((c) => c.trim())
        .filter(Boolean);

      if (cols.length >= 3) {
        code = cols[0];
        detail = cols.slice(1, cols.length - 1).join(" ");
        qtyRaw = cols[cols.length - 1];
      } else {
        const qtyTailM = t.match(
          /^(.+?)\s+(\*{1,2}|(?:\d+(?:[.,]\d+)?\s*)?[AWHawh](?:\s*[+\-*/]\s*(?:\d+(?:[.,]\d+)?\s*)?[AWHawh0-9().,\s]*)?|\d+(?:[.,]\d+)?(?:\s*(?:u\.?|un\.?|unid\.?|pares?|par|m|ml|mts|jgo\.?|juegos?|kit\.?))?)\s*$/i,
        );
        if (qtyTailM) {
          const leftPart = qtyTailM[1].trim();
          qtyRaw = qtyTailM[2].trim();

          const alnumCodeM = leftPart.match(
            /^([A-Za-z]{1,6}\s+\d+[A-Za-z0-9./-]*(?:\(\d+\))?|[A-Za-z0-9._-]*\d+[A-Za-z0-9._-]*(?:\(\d+\))?)\s+(.+)$/,
          );
          const titledCodeM = leftPart.match(
            /^([A-ZÁÉÍÓÚÑ][a-záéíóúñ0-9./-]+(?:\s+[a-záéíóúñ0-9./-]+){0,2})\s+([A-ZÁÉÍÓÚÑ].+)$/,
          );
          const genericFirstWordM = leftPart.match(/^(\S+)\s+(.+)$/);

          if (alnumCodeM) {
            code = alnumCodeM[1].trim();
            detail = alnumCodeM[2].trim();
          } else if (titledCodeM) {
            code = titledCodeM[1].trim();
            detail = titledCodeM[2].trim();
          } else if (genericFirstWordM) {
            code = genericFirstWordM[1].trim();
            detail = genericFirstWordM[2].trim();
          }
        }
      }

      if (code && detail && qtyRaw) {
        if (/^c[oó]digo$/i.test(code)) continue;
        const hasFootnote = /\(\s*\d+\s*\)/.exec(code);
        const cleanCode = normalizeCatalogCode(code);
        const matchedExisting = findAccessoryByCode(accessories, code);
        const finalCode = matchedExisting ? matchedExisting.code : cleanCode;

        const isVar = qtyRaw.includes("*");
        const hasAxisExpr = /[AWHawh]/.test(qtyRaw) && !/^\d+(?:[.,]\d+)?\s*(?:u\.?|un\.?|unid\.?|pares?|par|jgo\.?|kit\.?)$/i.test(qtyRaw);
        const hasLinearUnit = /\b(?:m|ml|mts)\b/i.test(qtyRaw);
        const isPairUnit = /\b(?:par|pares)\b/i.test(qtyRaw);

        let isLinear = false;
        let formula = "";
        let qty = 1;
        let unit = "u";
        let note: string | undefined;

        if (hasFootnote) {
          note = `Nota ${hasFootnote[0]} del catálogo`;
        }

        if (isVar) {
          qty = 1;
          note = "Cantidad variable (** en catálogo)";
          warnings.push(
            `Accesorio ${finalCode} (${detail}) figura con cantidad variable (**); revisá y tildalo si deseás incluirlo.`,
          );
        } else if (hasAxisExpr) {
          isLinear = true;
          unit = "m";
          formula = convertCatalogFormulaToWH(qtyRaw.replace(/\b(?:m|ml|mts)\b/gi, "").trim());
          qty = 1;
        } else if (hasLinearUnit) {
          isLinear = true;
          unit = "m";
          const num = parseLocalizedNumber(qtyRaw.replace(/[A-Za-z.]+/g, ""));
          formula = "(W + H) * 2";
          qty = num > 0 ? 1 : 1;
        } else {
          qty = parseLocalizedNumber(qtyRaw.replace(/[^\d.,]/g, "")) || 1;
          unit = isPairUnit ? "par" : "u";
        }

        parsedAccessoriesRaw.push({
          rawLine: t,
          code: finalCode,
          detail,
          quantity: qty,
          unit,
          isLinear,
          formula,
          isVariable: isVar,
          note,
        });
      }
    }
  }

  // Fallback si la tarjeta sólo dio dimensión numérica de vidrio (ej. 875 × 875 mm) sin línea "Fórmula:"
  if (!hasCatalogGlass && refGlassW > 0 && refGlassH > 0) {
    const diffW = Math.round((refGlassW - baseWidth) * 100) / 100;
    const diffH = Math.round((refGlassH - baseHeight) * 100) / 100;
    glassFormulaW = diffW === 0 ? "W" : diffW > 0 ? `W + ${diffW}` : `W - ${Math.abs(diffW)}`;
    glassFormulaH = diffH === 0 ? "H" : diffH > 0 ? `H + ${diffH}` : `H - ${Math.abs(diffH)}`;
    glassDetail = glassDetail || "Vidrio (referencia tarjeta)";
    hasCatalogGlass = true;
  }

  if (!leaves) {
    leaves = openingName.toUpperCase().includes("CORRED") ? 2 : 1;
  }

  const typologyProfilesForDetection = parsedProfilesRaw.map((p) => ({
    cutCode: p.cutStart === "45" && p.cutEnd === "45" ? "II" : p.cutStart === "90" && p.cutEnd === "90" ? "RR" : "IR",
    role: p.role,
    tag: p.detail,
  }));

  const { type, visualType, isSliding } = detectTypology(
    openingName,
    leaves,
    typologyProfilesForDetection,
  );

  const profiles: ParsedProfileEntry[] = parsedProfilesRaw.map((rp) => {
    const matched = findAluminumByCode(aluminum, rp.code);
    const lengthMm = Math.round(evaluateFormula(rp.formula, baseWidth, baseHeight, 1, 1) * 10) / 10;
    return {
      rawLine: rp.rawLine,
      code: rp.code,
      detail: rp.detail,
      quantity: rp.quantity,
      lengthMm: Number.isFinite(lengthMm) && lengthMm > 0 ? lengthMm : 1000,
      cutCode: `${rp.cutStart}/${rp.cutEnd}`,
      cutStart: rp.cutStart,
      cutEnd: rp.cutEnd,
      tag: rp.variableNote || "",
      weightPerMeter: matched?.weightPerMeter || 0,
      thicknessMm: matched?.thickness || rp.thicknessMm || 0,
      section: "frame_leaf",
      axis: rp.axis,
      role: rp.role,
      alternative: rp.alternative,
      formula: rp.formula,
      includeByDefault: !rp.isVariable,
      variableNote: rp.variableNote,
      matchedProfileId: matched?.id,
    };
  });

  const parsedAccessories: ParsedAccessoryEntry[] = parsedAccessoriesRaw.map((ra) => {
    const matched = findAccessoryByCode(accessories, ra.code);
    return {
      rawLine: ra.rawLine,
      code: ra.code,
      detail: ra.detail,
      quantity: ra.quantity,
      unit: ra.unit,
      isLinear: ra.isLinear,
      formula: ra.formula,
      includeByDefault: !ra.isVariable,
      skipReason: ra.note,
      matchedAccessoryId: matched?.id,
    };
  });

  const evalGlassW = hasCatalogGlass
    ? Math.max(0, Math.round(evaluateFormula(glassFormulaW, baseWidth, baseHeight, 1, 1) * 10) / 10)
    : 0;
  const evalGlassH = hasCatalogGlass
    ? Math.max(0, Math.round(evaluateFormula(glassFormulaH, baseWidth, baseHeight, 1, 1) * 10) / 10)
    : 0;

  if (!hasCatalogGlass) {
    warnings.push(
      "Lectura 2 (Catálogo): no se detectó sección 'Vidrios' en el texto; se cargó W - 50 / H - 50 por defecto para que lo ajustes antes de importar.",
    );
  }

  if (glassContravidriosNote) {
    warnings.push(
      `Contravidrios informados en la tarjeta (no incluidos como barras automáticas): ${glassContravidriosNote}.`,
    );
  }

  if (profiles.length === 0) {
    warnings.push(
      "No se detectaron filas de perfiles con formato Código / Descripción / Cant. / Medida / Corte (ej: 45°/45°, 90°/90°, Inglete o Recto).",
    );
  }

  return {
    sourceFormat: "catalog_cut_sheet",
    itemCode: "CAT",
    name: openingName.toUpperCase(),
    line: detectedLine,
    type,
    visualType,
    baseWidth,
    baseHeight,
    leaves: Math.max(1, leaves),
    isSliding,
    glassDetail: glassDetail || undefined,
    glassPanesCount: Math.max(1, glassPanesCount || leaves),
    glassWidthMm: evalGlassW,
    glassHeightMm: evalGlassH,
    glassFormulaW,
    glassFormulaH,
    dvhFormulaW,
    dvhFormulaH,
    hasCatalogGlass,
    profiles,
    accessories: parsedAccessories,
    warnings,
  };
};

export const parseProductionReportText = (
  rawText: string,
  aluminum: AluminumProfile[],
  accessories: Accessory[],
  mode: ReportParsingMode = "auto",
): ParsedProductionReport => {
  if (
    mode === "catalog_cut_sheet" ||
    (mode === "auto" && isCatalogCutSheetFormat(rawText))
  ) {
    return parseCatalogCutSheetText(rawText, aluminum, accessories);
  }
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
    sourceFormat: "production_report",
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
  selectedAccessoryFlags: Record<number, boolean> = {},
  selectedProfileFlags?: Record<number, boolean>,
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

  const findAlu = (code: string) => findAluminumByCode(aluminum, code);
  const findAcc = (code: string) => findAccessoryByCode(accessories, code);

  const recipeProfiles: RecipeProfile[] = [];
  parsed.profiles.forEach((p, idx) => {
    const isIncluded =
      selectedProfileFlags && selectedProfileFlags[idx] !== undefined
        ? selectedProfileFlags[idx]
        : p.includeByDefault !== false;
    if (!isIncluded) return;

    const alu = findAlu(p.code);
    if (!alu && !missingProfilesMap.has(compactCodeKey(p.code))) {
      missingProfilesMap.set(compactCodeKey(p.code), {
        code: p.code,
        detail: p.detail,
        weightPerMeter: p.weightPerMeter || 0.5,
        thickness: p.thicknessMm || 40,
      });
    }
    recipeProfiles.push({
      profileId: alu?.id || `missing:${p.code}`,
      quantity: p.quantity,
      formula: p.formula,
      cutStart: p.cutStart,
      cutEnd: p.cutEnd,
      role: p.role,
      ...(p.alternative ? { alternative: p.alternative } : {}),
    });
  });

  let defaultTapajuntasProfileId: string | undefined;
  if (parsed.tapajuntasCode) {
    const tapAlu = findAlu(parsed.tapajuntasCode);
    if (tapAlu) {
      defaultTapajuntasProfileId = tapAlu.id;
    } else if (!missingProfilesMap.has(compactCodeKey(parsed.tapajuntasCode))) {
      missingProfilesMap.set(compactCodeKey(parsed.tapajuntasCode), {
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
    if (!acc && !missingAccessoriesMap.has(compactCodeKey(a.code))) {
      missingAccessoriesMap.set(compactCodeKey(a.code), {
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
    ...(parsed.dvhFormulaW ? { dvhFormulaW: parsed.dvhFormulaW } : {}),
    ...(parsed.dvhFormulaH ? { dvhFormulaH: parsed.dvhFormulaH } : {}),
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
