import {
  ProductRecipe,
  AluminumProfile,
  Glass,
  BlindPanel,
  Accessory,
  DVHInput,
  Treatment,
  GlobalConfig,
  Quote,
  QuoteItem,
  MeasurementModule,
  RecipeAccessory,
  QuoteItemBreakdown,
  PocketSlidingConfig,
  isComplementaryRecipe,
} from "../types";
import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import {
  Plus,
  Trash2,
  Settings,
  Maximize,
  CheckCircle,
  X,
  LayoutGrid,
  Frame,
  Columns,
  Rows,
  Split,
  Layers,
  Wind,
  Check,
  Search,
  Zap,
  Ruler,
  Bug,
  Lock,
  Grid3X3,
  Minus,
  DollarSign,
  Hash,
  Tag,
  GripHorizontal,
  ChevronRight,
  TrendingUp,
  Receipt,
  Hammer,
  Package,
  ChevronDown,
  Link2,
  Box,
  ToggleLeft,
  ToggleRight,
  Unlock,
  Link as LinkIcon,
  Maximize2,
  Sparkles,
  Scissors,
  AlertTriangle,
} from "lucide-react";
import {
  calculateCompositePrice,
  evaluateFormula,
  isMosquiteroRecipe,
  resolvePocketSlidingSpecs,
  isSlidingPocketCompatibleRecipe,
  computePocketLeafPreviewMetrics,
  getSlidingLeavesCount,
  formatPocketMm,
} from "../services/calculator"; // CONSTANTES TÉCNICAS PARA RENDERIZADO
import {
  findDVHRecipe,
  extractsDVHThickness,
  calculateSalesGrams,
  getDVHExtras,
  filterDVHProfiles,
} from "../services/dvhHelper";
import {
  getTapajuntasOptionsForOpening,
  resolveSelectedTapajuntasProfile,
  getTapajuntasRecipeDisplayName,
} from "../services/tapajuntasHelper";
import { RecipeIllustrationPreview } from "./ProductRecipeEditor";
import { ProfileImageThumb } from "./ProfileImageThumb";
import {
  EsquemaPlantaHojaEscindida,
  EsquemaAlzadoHojaEscindida,
} from "./EsquemaPlantaHojaEscindida";
const TJ_LINE_COLOR = "rgba(15, 23, 42, 0.6)";
export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  side: "top" | "bottom" | "left" | "right";
}
export const drawDetailedOpening = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  recipe: ProductRecipe,
  isDVH: boolean,
  color: string,
  extras?: QuoteItem["extras"],
  pxPerMm: number = 0.5,
  transoms: { height: number; profileId: string }[] = [],
  blindPanes: number[] = [],
  blindPaneIds: Record<number, string> = {},
  allBlindPanels: BlindPanel[] = [],
  allProfiles: AluminumProfile[] = [],
  isSinglePreview: boolean = false,
  handrailProfileId?: string,
  hand?: "left" | "right",
  leafWidths?: number[],
  leftHeight?: number,
  rightHeight?: number,
  cols: number = 1,
  rows: number = 1,
  mullions: { x: number; profileId: string }[] = [],
  pocketSliding?: PocketSlidingConfig,
) => {
  if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h)) return;

  const applyPaintEffect = (
    px: number,
    py: number,
    pw: number,
    ph: number,
    isVertical: boolean,
  ) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.fillRect(px, py, pw, ph);
    try {
      const grad = isVertical
        ? ctx.createLinearGradient(px, py, px + pw, py)
        : ctx.createLinearGradient(px, py, px, py + ph);
      grad.addColorStop(0, "rgba(0,0,0,0.15)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.25)");
      grad.addColorStop(1, "rgba(0,0,0,0.15)");
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, pw, ph);
    } catch (e) {}
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.4)";
    ctx.strokeRect(px, py, pw, ph);
    ctx.restore();
  };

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

  const trapFrameT = 45 * pxPerMm;

  const trapDrawProfile = (points: { x: number; y: number }[]) => {
    if (!points || points.length < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    points.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    try {
      const minX = Math.min(...points.map((p) => p.x));
      const maxX = Math.max(...points.map((p) => p.x));
      const minY = Math.min(...points.map((p) => p.y));
      const maxY = Math.max(...points.map((p) => p.y));
      const isVert = maxX - minX < maxY - minY;
      const grad = isVert
        ? ctx.createLinearGradient(minX, minY, maxX, minY)
        : ctx.createLinearGradient(minX, minY, minX, maxY);
      grad.addColorStop(0, "rgba(0,0,0,0.15)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.25)");
      grad.addColorStop(1, "rgba(0,0,0,0.15)");
      ctx.fillStyle = grad;
      ctx.fill();
    } catch (e) {}
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.4)";
    ctx.stroke();
    ctx.restore();
  };

  if (isTrapezoid) {
    const isVidrioSolo = recipe.id === "vidrio_solo" || (recipe.name || "").toLowerCase().includes("vidrio");
    if (isVidrioSolo) {
      const lhPx = leftHeight! * pxPerMm;
      const rhPx = rightHeight! * pxPerMm;
      const tlY = y + h - lhPx;
      const trY = y + h - rhPx;
      const blY = y + h;
      const brY = y + h;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, tlY);
      ctx.lineTo(x + w, trY);
      ctx.lineTo(x + w, brY);
      ctx.lineTo(x, blY);
      ctx.closePath();

      try {
        const glassGrad = ctx.createLinearGradient(x, Math.min(tlY, trY), x + w, brY);
        glassGrad.addColorStop(0, "#bae6fd");
        glassGrad.addColorStop(0.5, "#f0f9ff");
        glassGrad.addColorStop(1, "#bae6fd");
        ctx.fillStyle = glassGrad;
      } catch (e) {
        ctx.fillStyle = "#bae6fd";
      }
      ctx.fill();

      ctx.strokeStyle = "rgba(15, 23, 42, 0.15)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Reflexión en diagonal
      ctx.beginPath();
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 1.8;
      ctx.moveTo(x + w * 0.25, tlY + (blY - tlY) * 0.4);
      ctx.lineTo(x + w * 0.75, trY + (brY - trY) * 0.6);
      ctx.stroke();

      // Etiqueta de texto de falsa escuadra
      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.font = "bold 13px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const cenX = x + w / 2;
      const cenY = y + h - (lhPx + rhPx) / 4;
      ctx.fillText(`📐 Vidrio F. Escuadra`, cenX, cenY - 10);
      ctx.font = "italic 11px Inter, sans-serif";
      ctx.fillText(`${leftHeight}mm | ${rightHeight}mm`, cenX, cenY + 10);
      ctx.restore();

      ctx.restore();
      return;
    }

    const lhPx = leftHeight! * pxPerMm;
    const rhPx = rightHeight! * pxPerMm;
    const tlY = y + h - lhPx;
    const trY = y + h - rhPx;
    const blY = y + h;
    const brY = y + h;

    const slope = (trY - tlY) / w;
    const L = Math.sqrt(w * w + (trY - tlY) * (trY - tlY));
    const offsetY = trapFrameT * (L / w);

    const y_left_inner = tlY + slope * trapFrameT + offsetY;
    const y_right_inner = trY - slope * trapFrameT + offsetY;

    // 1. Draw glass/fill inside with clipping mask to handle transoms elegantly
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x + trapFrameT, y_left_inner);
    ctx.lineTo(x + w - trapFrameT, y_right_inner);
    ctx.lineTo(x + w - trapFrameT, brY - trapFrameT);
    ctx.lineTo(x + trapFrameT, blY - trapFrameT);
    ctx.closePath();
    ctx.clip();

    // Fill glass with gradient
    const glassGrad = ctx.createLinearGradient(x + trapFrameT, y_left_inner, x + w - trapFrameT, brY - trapFrameT);
    glassGrad.addColorStop(0, "#bae6fd");
    glassGrad.addColorStop(0.5, "#f0f9ff");
    glassGrad.addColorStop(1, "#bae6fd");
    ctx.fillStyle = glassGrad;
    ctx.fillRect(x + trapFrameT, Math.min(y_left_inner, y_right_inner) - 10, w - 2 * trapFrameT, brY - Math.min(y_left_inner, y_right_inner) + 20);

    // Draw horizontal transoms if any (clipped perfectly)
    if (transoms && transoms.length > 0) {
      transoms.forEach((t) => {
        const trProf = allProfiles.find((p) => p.id === t.profileId);
        const tThickness = Number(trProf?.thickness || 40) * pxPerMm;
        const transomY = brY - Number(t.height || 0) * pxPerMm;
        
        ctx.save();
        ctx.fillStyle = color;
        ctx.fillRect(x + trapFrameT, transomY - tThickness / 2, w - 2 * trapFrameT, tThickness);
        
        try {
          const grad = ctx.createLinearGradient(x + trapFrameT, transomY - tThickness / 2, x + trapFrameT, transomY + tThickness / 2);
          grad.addColorStop(0, "rgba(0,0,0,0.15)");
          grad.addColorStop(0.5, "rgba(255,255,255,0.25)");
          grad.addColorStop(1, "rgba(0,0,0,0.15)");
          ctx.fillStyle = grad;
          ctx.fill();
        } catch (e) {}

        ctx.lineWidth = 0.8;
        ctx.strokeStyle = "rgba(15, 23, 42, 0.4)";
        ctx.strokeRect(x + trapFrameT, transomY - tThickness / 2, w - 2 * trapFrameT, tThickness);
        ctx.restore();
      });
    }

    // Draw diagonal reflection on glass
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.beginPath();
    ctx.moveTo(x + w * 0.25, y_left_inner + (blY - trapFrameT - y_left_inner) * 0.4);
    ctx.lineTo(x + w * 0.75, y_right_inner + (brY - trapFrameT - y_right_inner) * 0.6);
    ctx.stroke();
    ctx.restore(); // restores clip context

    // 2. Draw the 4 outer frame profiles with exact perpendicular thickness
    // Left profile: outer top left -> inner top left -> inner bottom left -> outer bottom left
    trapDrawProfile([
      { x: x, y: tlY },
      { x: x + trapFrameT, y: y_left_inner },
      { x: x + trapFrameT, y: blY - trapFrameT },
      { x: x, y: blY }
    ]);

    // Right profile: outer top right -> inner top right -> inner bottom right -> outer bottom right
    trapDrawProfile([
      { x: x + w, y: trY },
      { x: x + w - trapFrameT, y: y_right_inner },
      { x: x + w - trapFrameT, y: brY - trapFrameT },
      { x: x + w, y: brY }
    ]);

    // Bottom profile: outer bottom left -> inner bottom left -> inner bottom right -> outer bottom right
    trapDrawProfile([
      { x: x, y: blY },
      { x: x + trapFrameT, y: blY - trapFrameT },
      { x: x + w - trapFrameT, y: brY - trapFrameT },
      { x: x + w, y: brY }
    ]);

    // Top profile: outer top left -> inner top left -> inner top right -> outer top right
    trapDrawProfile([
      { x: x, y: tlY },
      { x: x + trapFrameT, y: y_left_inner },
      { x: x + w - trapFrameT, y: y_right_inner },
      { x: x + w, y: trY }
    ]);

    // Add trapezoid text label in center
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.font = "bold 14px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const cenX = x + w / 2;
    const cenY = y + h - (lhPx + rhPx) / 4; // average height center
    ctx.fillText(`📐 PF Trapecio`, cenX, cenY - 10);
    ctx.font = "italic 11px Inter, sans-serif";
    ctx.fillText(`${leftHeight}mm | ${rightHeight}mm`, cenX, cenY + 10);
    ctx.restore();
    return;
  }

  if (recipe.type === "Piel de Vidrio") {
    const mullionW = 50 * pxPerMm; // Ancho visual del montante
    const transomH = 45 * pxPerMm; // Alto visual del travesaño

    // 1. Dibujar Vidrios de Fondo
    ctx.save();
    const glassGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    glassGrad.addColorStop(0, "#bae6fd");
    glassGrad.addColorStop(0.5, "#f0f9ff");
    glassGrad.addColorStop(1, "#bae6fd");
    ctx.fillStyle = glassGrad;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    // 2. Dibujar Grilla (Travesaños y Montantes)
    // Montantes (Columnas)
    if (!mullions || mullions.length === 0) {
      for (let i = 0; i <= cols; i++) {
        const finalX =
          i === 0
            ? x
            : i === cols
              ? x + w - mullionW
              : x + (i * w) / cols - mullionW / 2;
        applyPaintEffect(finalX, y, mullionW, h, true);
      }
    } else {
      // Frames laterales
      applyPaintEffect(x, y, mullionW, h, true);
      applyPaintEffect(x + w - mullionW, y, mullionW, h, true);
      // Montantes internos manuales
      mullions.forEach((m) => {
        applyPaintEffect(x + m.x * pxPerMm - mullionW / 2, y, mullionW, h, true);
      });
    }

    // Travesaños (Filas)
    if (!transoms || transoms.length === 0) {
      for (let j = 0; j <= rows; j++) {
        const finalY =
          j === 0
            ? y
            : j === rows
              ? y + h - transomH
              : y + (j * h) / rows - transomH / 2;
        applyPaintEffect(x, finalY, w, transomH, false);
      }
    } else {
      // Frames horizontales
      applyPaintEffect(x, y, w, transomH, false);
      applyPaintEffect(x, y + h - transomH, w, transomH, false);
      // Travesaños internos manuales
      transoms.forEach((t) => {
        applyPaintEffect(
          x,
          y + (h - t.height * pxPerMm) - transomH / 2,
          w,
          transomH,
          false,
        );
      });
    }

    // 3. Reflejos en cada paño
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = 1;

    const currentCols =
      mullions && mullions.length > 0 ? mullions.length + 1 : cols;
    const currentRows =
      transoms && transoms.length > 0 ? transoms.length + 1 : rows;

    for (let i = 0; i < currentCols; i++) {
      for (let j = 0; j < currentRows; j++) {
        const pW = w / currentCols;
        const pH = h / currentRows;
        const pX = x + i * pW;
        const pY = y + j * pH;
        ctx.beginPath();
        ctx.moveTo(pX + pW * 0.3, pY + pH * 0.3);
        ctx.lineTo(pX + pW * 0.7, pY + pH * 0.7);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  const visualType = recipe.visualType || "fixed";
  // NUEVAS TIPOLOGÍAS INDUSTRIALES CON EFECTO DE PINTURA
  if (visualType === "tubo_h") {
    const tubeThickness = (recipe.transomThickness || 100) * pxPerMm;
    const tubeY = y + h / 2 - tubeThickness / 2;
    applyPaintEffect(x, tubeY, w, tubeThickness, false);
    return;
  }
  if (visualType === "tubo_v") {
    const tubeThickness = (recipe.transomThickness || 100) * pxPerMm;
    const tubeX = x + w / 2 - tubeThickness / 2;
    applyPaintEffect(tubeX, y, tubeThickness, h, true);
    return;
  } // NUEVAS TIPOLOGÍAS DE BARANDAS
  if (visualType.includes("baranda")) {
    const hasPasamano = visualType.includes("pasamano") || !!handrailProfileId;
    const isPosteAlto = visualType.includes("poste_alto");
    const isMiniPoste = visualType.includes("mini_poste");
    const pasamanoH = 40 * pxPerMm;
    const posteW = 40 * pxPerMm;
    const miniPosteW = 30 * pxPerMm;
    const miniPosteH = 60 * pxPerMm; // 1. Dibujar Vidrio (Fondo)
    const glassY = hasPasamano ? y + pasamanoH : y;
    const glassH = hasPasamano ? h - pasamanoH : h;
    const glassW = isPosteAlto ? w - posteW : w;
    ctx.save();
    const glassGrad = ctx.createLinearGradient(
      x,
      glassY,
      x + glassW,
      glassY + glassH,
    );
    glassGrad.addColorStop(0, "#bae6fd");
    glassGrad.addColorStop(0.5, "#f0f9ff");
    glassGrad.addColorStop(1, "#bae6fd");
    ctx.fillStyle = glassGrad;
    ctx.fillRect(x, glassY, glassW, glassH);
    ctx.strokeStyle = "rgba(15, 23, 42, 0.1)";
    ctx.lineWidth = 0.5;
    ctx.strokeRect(x, glassY, glassW, glassH);
    /* Efecto de reflejo en el vidrio */ ctx.beginPath();
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 1.8;
    ctx.moveTo(x + glassW * 0.2, glassY + 12 * pxPerMm);
    ctx.lineTo(x + glassW * 0.8, glassY + glassH - 12 * pxPerMm);
    ctx.stroke();
    ctx.restore(); // 2. Dibujar Pasamano (si aplica)
    if (hasPasamano) {
      applyPaintEffect(x, y, w, pasamanoH, false);
    } // 3. Dibujar Postes
    if (isPosteAlto) {
      applyPaintEffect(x + w - posteW, y, posteW, h, true);
    } else if (isMiniPoste) {
      const spacing = w / 4;
      applyPaintEffect(
        x + spacing - miniPosteW / 2,
        y + h - miniPosteH,
        miniPosteW,
        miniPosteH,
        true,
      );
      applyPaintEffect(
        x + w - spacing - miniPosteW / 2,
        y + h - miniPosteH,
        miniPosteW,
        miniPosteH,
        true,
      );
    }
    return;
  }
  if (visualType === "mampara_vidrio_corrediza") {
    const rielH = 60 * pxPerMm;
    /* Dibujar riel superior con efecto de pintura */ applyPaintEffect(
      x,
      y,
      w,
      rielH,
      false,
    ); // Dibujar vidrios solapados
    const overlap = 40 * pxPerMm;
    const leafW = w / 2 + overlap;
    const drawLeafGlass = (
      lx: number,
      ly: number,
      lw: number,
      lh: number,
      alpha: number,
    ) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      const glassGrad = ctx.createLinearGradient(lx, ly, lx + lw, ly + lh);
      glassGrad.addColorStop(0, "#bae6fd");
      glassGrad.addColorStop(0.5, "#f0f9ff");
      glassGrad.addColorStop(1, "#bae6fd");
      ctx.fillStyle = glassGrad;
      ctx.fillRect(lx, ly, lw, lh);
      ctx.strokeStyle = "rgba(15, 23, 42, 0.1)";
      ctx.lineWidth = 0.5;
      ctx.strokeRect(lx, ly, lw, lh);
      ctx.restore();
    };
    drawLeafGlass(x, y + rielH, leafW, h - rielH, 1.0);
    drawLeafGlass(x + w - leafW, y + rielH, leafW, h - rielH, 0.8);
    return;
  }
  const isDoor = visualType.includes("door") || recipe.type === "Puerta";
  const isNoDintel = visualType.includes("no_dintel");
  const isNoUmbral = visualType.includes("no_umbral");
  const isMamparaFija = visualType === "mampara_fija";
  const isMamparaRebatir = visualType === "mampara_rebatir";
  const isMamparaCorrediza = visualType === "mampara_corrediza_2h";
  const isVidrioSolo = visualType === "vidrio_solo";
  const isPuertaZocalon = visualType === "puerta_zocalon";
  const isPFZocalon = visualType === "pf_zocalon";
  const hasBottomFrame =
    !isDoor &&
    !isMamparaRebatir &&
    !isMamparaCorrediza &&
    !isVidrioSolo &&
    !isPFZocalon &&
    !isPuertaZocalon &&
    !isNoUmbral;
  const isFrame90 =
    (visualType.includes("_90") || visualType.includes("zocalo")) &&
    !visualType.includes("45_90");
  const leafForce90 =
    visualType.includes("_90") || visualType.includes("zocalo");
  const frameT = 45 * pxPerMm;
  const leafT = (isDoor ? 75 : 45) * pxPerMm;
  const zocaloT =
    (isDoor || isPuertaZocalon || isPFZocalon || isNoDintel || isNoUmbral
      ? 120
      : 65) * pxPerMm;
  const drawProfile = (points: { x: number; y: number }[]) => {
    if (!points || points.length < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    points.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    try {
      const minX = Math.min(...points.map((p) => p.x));
      const maxX = Math.max(...points.map((p) => p.x));
      const minY = Math.min(...points.map((p) => p.y));
      const maxY = Math.max(...points.map((p) => p.y));
      const isVert = maxX - minX < maxY - minY;
      const grad = isVert
        ? ctx.createLinearGradient(minX, minY, maxX, minY)
        : ctx.createLinearGradient(minX, minY, minX, maxY);
      grad.addColorStop(0, "rgba(0,0,0,0.15)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.25)");
      grad.addColorStop(1, "rgba(0,0,0,0.15)");
      ctx.fillStyle = grad;
      ctx.fill();
    } catch (e) {}
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.4)";
    ctx.stroke();
    ctx.restore();
  };
  const drawPane = (
    px: number,
    py: number,
    pw: number,
    ph: number,
    index: number,
  ) => {
    if (!isFinite(px) || !isFinite(py) || !isFinite(pw) || !isFinite(ph))
      return;
    const isBlind = blindPanes.includes(index);
    const isMosquiteroSystem = visualType === "mosquitero";
    if (isBlind) {
      const specificBlindId = blindPaneIds[index];
      const specificBlind = allBlindPanels.find(
        (bp) => bp.id === specificBlindId,
      );
      const isML = specificBlind?.unit === "ml";
      ctx.fillStyle = isML ? color : "#334155";
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = isML
        ? "rgba(15, 23, 42, 0.2)"
        : "rgba(255,255,255,0.05)";
      const step = Math.max(1, 12 * pxPerMm);
      for (let i = 0; i < ph; i += step) {
        ctx.beginPath();
        ctx.moveTo(px, py + i);
        ctx.lineTo(px + pw, py + i);
        ctx.stroke();
      }
    } else if (isMosquiteroSystem) {
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(px, py, pw, ph);
      ctx.save();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.4)";
      ctx.lineWidth = 0.4;
      const meshStep = Math.max(1.5, 3.5 * pxPerMm);
      for (let i = 0; i <= ph; i += meshStep) {
        ctx.beginPath();
        ctx.moveTo(px, py + i);
        ctx.lineTo(px + pw, py + i);
        ctx.stroke();
      }
      for (let j = 0; j <= pw; j += meshStep) {
        ctx.beginPath();
        ctx.moveTo(px + j, py);
        ctx.lineTo(px + j, py + ph);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      try {
        const glassGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
        glassGrad.addColorStop(0, "#bae6fd");
        glassGrad.addColorStop(0.5, "#f0f9ff");
        glassGrad.addColorStop(1, "#bae6fd");
        ctx.fillStyle = glassGrad;
        ctx.fillRect(px, py, pw, ph);
      } catch (e) {
        ctx.fillStyle = "#bae6fd";
        ctx.fillRect(px, py, pw, ph);
      }
      ctx.strokeStyle = "rgba(15, 23, 42, 0.1)";
      ctx.lineWidth = 0.5;
      ctx.strokeRect(px, py, pw, ph);
      ctx.beginPath();
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 1.8;
      ctx.moveTo(px + pw * 0.2, py + 12 * pxPerMm);
      ctx.lineTo(px + pw * 0.8, py + ph - 12 * pxPerMm);
      ctx.stroke();
    }
  };
  const drawGlassWithTransoms = (
    gx: number,
    gy: number,
    gw: number,
    gh: number,
    absoluteBottomY: number,
  ) => {
    if (!isFinite(gx) || !isFinite(gy) || !isFinite(gw) || !isFinite(gh))
      return;

    const hasTransoms = transoms && transoms.length > 0;
    const hasMullions = mullions && mullions.length > 0;

    // Si no hay divisiones horizontales ni verticales, dibujar paño entero
    if (!hasTransoms && !hasMullions) {
      drawPane(gx, gy, gw, gh, 0);
      return;
    }

    // 1. Calcular columnas verticales (Parantes / Mullions)
    interface ColSegment {
      left: number;
      width: number;
      colIdx: number;
    }
    const colSegments: ColSegment[] = [];
    const drawnMullions: { left: number; right: number }[] = [];

    if (hasMullions) {
      const sortedMul = [...mullions].sort((a, b) => a.x - b.x);
      let currentLeft = gx;
      sortedMul.forEach((m, idx) => {
        const mulProf = allProfiles.find((p) => p.id === m.profileId);
        const mThickness = Number(mulProf?.thickness || 40) * pxPerMm;
        const mCenter = x + Number(m.x || 0) * pxPerMm;
        const mLeft = Math.max(gx, mCenter - mThickness / 2);
        const mRight = Math.min(gx + gw, mCenter + mThickness / 2);

        const colW = mLeft - currentLeft;
        if (colW > 0) {
          colSegments.push({ left: currentLeft, width: colW, colIdx: idx });
        }
        drawnMullions.push({ left: mLeft, right: mRight });
        currentLeft = mRight;
      });
      const lastColW = (gx + gw) - currentLeft;
      if (lastColW > 0) {
        colSegments.push({
          left: currentLeft,
          width: lastColW,
          colIdx: sortedMul.length,
        });
      }
    } else {
      colSegments.push({ left: gx, width: gw, colIdx: 0 });
    }

    // 2. Calcular filas horizontales (Travesaños / Transoms)
    interface RowSegment {
      top: number;
      height: number;
      rowIdx: number;
    }
    const rowSegments: RowSegment[] = [];
    const drawnTransoms: { top: number; bottom: number }[] = [];

    if (hasTransoms) {
      const sortedTrans = [...transoms].sort((a, b) => b.height - a.height);
      let currentTop = gy;
      const totalTrans = sortedTrans.length;
      sortedTrans.forEach((t, i) => {
        const trProf = allProfiles.find((p) => p.id === t.profileId);
        const tThickness = Number(trProf?.thickness || 40) * pxPerMm;
        const transomY = absoluteBottomY - Number(t.height || 0) * pxPerMm;
        const tTop = Math.max(gy, transomY - tThickness / 2);
        const tBottom = Math.min(gy + gh, transomY + tThickness / 2);

        const paneH = tTop - currentTop;
        const rowIndex = totalTrans - i;
        if (paneH > 0) {
          rowSegments.push({ top: currentTop, height: paneH, rowIdx: rowIndex });
        }
        drawnTransoms.push({ top: tTop, bottom: tBottom });
        currentTop = tBottom;
      });
      const lastPaneH = (gy + gh) - currentTop;
      if (lastPaneH > 0) {
        rowSegments.push({ top: currentTop, height: lastPaneH, rowIdx: 0 });
      }
    } else {
      rowSegments.push({ top: gy, height: gh, rowIdx: 0 });
    }

    // 3. Dibujar todos los paños de vidrio / ciego
    const numRows = rowSegments.length;
    colSegments.forEach((col) => {
      rowSegments.forEach((row) => {
        const paneIndex = hasTransoms && hasMullions
          ? col.colIdx * numRows + row.rowIdx
          : hasTransoms
            ? row.rowIdx
            : col.colIdx;
        drawPane(col.left, row.top, col.width, row.height, paneIndex);
      });
    });

    // 4. Dibujar perfiles de Travesaños Horizontales
    drawnTransoms.forEach((t) => {
      drawProfile([
        { x: gx, y: t.top },
        { x: gx + gw, y: t.top },
        { x: gx + gw, y: t.bottom },
        { x: gx, y: t.bottom },
      ]);
    });

    // 5. Dibujar perfiles de Parantes Verticales (Travesaños Verticales)
    drawnMullions.forEach((m) => {
      drawProfile([
        { x: m.left, y: gy },
        { x: m.right, y: gy },
        { x: m.right, y: gy + gh },
        { x: m.left, y: gy + gh },
      ]);
    });
  };
  const drawLeaf = (
    lx: number,
    ly: number,
    lh: number,
    lw: number,
    force90: boolean,
    leafHasZocalo: boolean,
    hasMesh: boolean,
    leafType: string,
    absoluteBottomY: number,
    leafIndex: number = 0,
    totalLeaves: number = 1,
    leafHand?: "left" | "right",
  ) => {
    if (!isFinite(lx) || !isFinite(ly) || !isFinite(lw) || !isFinite(lh))
      return;
    const bT = leafHasZocalo ? zocaloT : leafT;
    const isHybrid45_90 =
      leafType.includes("no_dintel") ||
      leafType.includes("no_umbral") ||
      leafType.includes("triple") ||
      leafType.includes("four") ||
      leafType.includes("three") ||
      leafType.includes("sliding_3") ||
      leafType.includes("sliding_4") ||
      leafType.includes("corrediza_3") ||
      leafType.includes("corrediza_4") ||
      leafType.includes("3h") ||
      leafType.includes("4h");
    const isMamparaSlidingLeaf = leafType.includes("mampara_sliding");

    if (isMamparaSlidingLeaf) {
      drawGlassWithTransoms(lx, ly, lw, lh, absoluteBottomY);
    } else {
      drawGlassWithTransoms(
        lx + leafT,
        ly + leafT,
        lw - leafT * 2,
        lh - (leafT + bT),
        absoluteBottomY,
      );
    }

    if (hasMesh) {
      ctx.save();
      const mx = lx + leafT;
      const my = ly + leafT;
      const mw = lw - leafT * 2;
      const mh = lh - (leafT + bT);
      ctx.fillStyle = "rgba(71, 85, 105, 0.2)";
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeStyle = "rgba(15, 23, 42, 0.2)";
      ctx.lineWidth = 0.3;
      const step = 4 * pxPerMm;
      for (let i = 0; i <= mw; i += step) {
        ctx.beginPath();
        ctx.moveTo(mx + i, my);
        ctx.lineTo(mx + i, my + mh);
        ctx.stroke();
      }
      for (let j = 0; j <= mh; j += step) {
        ctx.beginPath();
        ctx.moveTo(mx, my + j);
        ctx.lineTo(mx + mw, my + j);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (!isMamparaSlidingLeaf) {
    if (isHybrid45_90) {
      drawProfile([
        { x: lx, y: ly },
        { x: lx + leafT, y: ly + leafT },
        { x: lx + leafT, y: ly + lh },
        { x: lx, y: ly + lh },
      ]);
      drawProfile([
        { x: lx + lw - leafT, y: ly + leafT },
        { x: lx + lw, y: ly },
        { x: lx + lw, y: ly + lh },
        { x: lx + lw - leafT, y: ly + lh },
      ]);
      drawProfile([
        { x: lx, y: ly },
        { x: lx + lw, y: ly },
        { x: lx + lw - leafT, y: ly + leafT },
        { x: lx + leafT, y: ly + leafT },
      ]);
      drawProfile([
        { x: lx + leafT, y: ly + lh - bT },
        { x: lx + lw - leafT, y: ly + lh - bT },
        { x: lx + lw - leafT, y: ly + lh },
        { x: lx + leafT, y: ly + lh },
      ]);
    } else if (force90) {
      drawProfile([
        { x: lx, y: ly },
        { x: lx + leafT, y: ly },
        { x: lx + leafT, y: ly + lh },
        { x: lx, y: ly + lh },
      ]);
      drawProfile([
        { x: lx + lw - leafT, y: ly },
        { x: lx + lw, y: ly },
        { x: lx + lw, y: ly + lh },
        { x: lx + lw - leafT, y: ly + lh },
      ]);
      drawProfile([
        { x: lx + leafT, y: ly },
        { x: lx + lw - leafT, y: ly },
        { x: lx + lw - leafT, y: ly + leafT },
        { x: lx + leafT, y: ly + leafT },
      ]);
      drawProfile([
        { x: lx + leafT, y: ly + lh - bT },
        { x: lx + lw - leafT, y: ly + lh - bT },
        { x: lx + lw - leafT, y: ly + lh },
        { x: lx + leafT, y: ly + lh },
      ]);
    } else {
      drawProfile([
        { x: lx, y: ly },
        { x: lx + lw, y: ly },
        { x: lx + lw - leafT, y: ly + leafT },
        { x: lx + leafT, y: ly + leafT },
      ]);
      drawProfile([
        { x: lx, y: ly + lh },
        { x: lx + lw, y: ly + lh },
        { x: lx + lw - leafT, y: ly + lh - bT },
        { x: lx + leafT, y: ly + lh - bT },
      ]);
      drawProfile([
        { x: lx, y: ly },
        { x: lx + leafT, y: ly + leafT },
        { x: lx + leafT, y: ly + lh - bT },
        { x: lx, y: ly + lh },
      ]);
      drawProfile([
        { x: lx + lw, y: ly },
        { x: lx + lw - leafT, y: ly + leafT },
        { x: lx + lw - leafT, y: ly + lh - bT },
        { x: lx + lw, y: ly + lh },
      ]);
    }
    /* Reforzar el borde exterior de la hoja */ ctx.save();
    ctx.strokeStyle = "rgba(15, 23, 42, 0.5)"; // Darker
    // for better visibility
    ctx.lineWidth = 1.5;
    ctx.strokeRect(lx, ly, lw, lh);
    ctx.restore();
    }
    /* Símbolos de Apertura */ if (
      visualType.includes("guillotin") ||
      (!visualType.includes("sliding") &&
        !visualType.includes("fija") &&
        !visualType.includes("paño"))
    ) {
      ctx.save();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.8)";
      ctx.lineWidth = 1.2;
      ctx.beginPath(); // Coordenadas de la hoja
      const x1 = lx;
      const y1 = ly;
      const x2 = lx + lw;
      const y2 = ly + lh;
      const cx = lx + lw / 2;
      const cy = ly + lh / 2;
      if (leafType.includes("guillotin")) {
        const isFijaSup = leafType.includes("fija_sup");
        if (!(isFijaSup && leafIndex === 0)) {
          const glassInnerH = Math.max(8, lh - leafT - bT);
          const glassCy = ly + leafT + glassInnerH / 2;
          const arrowLen = Math.max(10, Math.min(glassInnerH * 0.62, 34));
          const headSize = Math.max(3.5, Math.min(arrowLen * 0.34, 7));
          const dir = leafIndex === 0 ? 1 : -1;
          const aStartY = glassCy - (dir * arrowLen) / 2;
          const aEndY = glassCy + (dir * arrowLen) / 2;
          ctx.lineWidth = 1.6;
          ctx.moveTo(cx, aStartY);
          ctx.lineTo(cx, aEndY);
          ctx.moveTo(cx - headSize, aEndY - dir * headSize);
          ctx.lineTo(cx, aEndY);
          ctx.lineTo(cx + headSize, aEndY - dir * headSize);
          ctx.stroke();
        }
      } else if (leafType.includes("banderola")) {
        /* Banderola: Bisagra abajo */ ctx.moveTo(x1, y1);
        ctx.lineTo(cx, y2);
        ctx.lineTo(x2, y1);
        ctx.stroke();
      } else if (
        leafType.includes("ventiluz") ||
        leafType.includes("projecting") ||
        leafType.includes("desplazable")
      ) {
        /* Ventiluz: Bisagra arriba */ ctx.moveTo(x1, y2);
        ctx.lineTo(cx, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      } else if (
        leafType.includes("oscilo") ||
        leafType.includes("osilo") ||
        leafType.includes("batiente") ||
        leafType.includes("tilt_turn")
      ) {
        /* Oscilobatiente: Abre al costado Y de arriba */
        /* 1. Apertura lateral (Swing) - SÓLIDA */
        /* Bisagra al costado -> Vértice al costado */
        ctx.beginPath();
        if (leafHand === "right") {
          /* Bisagra derecha -> Vértice derecha (>) */
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, cy);
          ctx.lineTo(x1, y2);
        } else {
          /* Bisagra izquierda (default) -> Vértice izquierda (<) */
          ctx.moveTo(x2, y1);
          ctx.lineTo(x1, cy);
          ctx.lineTo(x2, y2);
        }
        ctx.stroke();
        /* 2. Apertura superior (Banderola/Tilt) -> Vértice abajo (V) - PUNTEADA */
        ctx.beginPath();
        ctx.setLineDash([5, 5]); /* Línea punteada */
        ctx.moveTo(x1, y1);
        ctx.lineTo(cx, y2);
        ctx.lineTo(x2, y1);
        ctx.stroke();
        ctx.setLineDash([]); /* Reset */
      } else if (
        leafType.includes("door") ||
        leafType.includes("swing") ||
        leafType.includes("puerta") ||
        leafType.includes("abrir")
      ) {
        if (leafType.includes("double") || totalLeaves === 2) {
          // For double doors, leaf 0 opens left (towards middle), leaf 1 opens right (towards middle)
          if (leafIndex === 0) {
            /* Hoja izquierda -> Vértice derecha (>) */ ctx.moveTo(x1, y1);
            ctx.lineTo(x2, cy);
            ctx.lineTo(x1, y2);
          } else {
            /* Hoja derecha -> Vértice izquierda (<) */ ctx.moveTo(x2, y1);
            ctx.lineTo(x1, cy);
            ctx.lineTo(x2, y2);
          }
        } else if (totalLeaves === 3) {
          if (leafIndex === 0) {
            /* Leaf 0 opens right (>) */ ctx.moveTo(x1, y1);
            ctx.lineTo(x2, cy);
            ctx.lineTo(x1, y2);
          } else {
            /* Leaf 1 and 2 open left (<) */ ctx.moveTo(x2, y1);
            ctx.lineTo(x1, cy);
            ctx.lineTo(x2, y2);
          }
        } else if (totalLeaves === 4) {
          if (leafIndex === 0 || leafIndex === 2) {
            /* Leaves 0 and 2 open right (>) */ ctx.moveTo(x1, y1);
            ctx.lineTo(x2, cy);
            ctx.lineTo(x1, y2);
          } else {
            /* Leaves 1 and 3 open left (<) */ ctx.moveTo(x2, y1);
            ctx.lineTo(x1, cy);
            ctx.lineTo(x2, y2);
          }
        } else {
          if (leafHand === "right") {
            /* Hoja derecha (Bisagra derecha) -> Vértice derecha (>) */
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, cy);
            ctx.lineTo(x1, y2);
          } else {
            /* Hoja izquierda (Bisagra izquierda) -> Vértice izquierda (<) */
            ctx.moveTo(x2, y1);
            ctx.lineTo(x1, cy);
            ctx.lineTo(x2, y2);
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  };
  if (isVidrioSolo) {
    if (extras.mirrorShape === "redondo") {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.closePath();
      try {
        const glassGrad = ctx.createLinearGradient(x, y, x + w, y + h);
        glassGrad.addColorStop(0, "#bae6fd");
        glassGrad.addColorStop(0.5, "#f0f9ff");
        glassGrad.addColorStop(1, "#bae6fd");
        ctx.fillStyle = glassGrad;
      } catch (e) {
        ctx.fillStyle = "#bae6fd";
      }
      ctx.fill();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.2)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 2.5;
      ctx.moveTo(x + w * 0.3, y + h * 0.3);
      ctx.lineTo(x + w * 0.7, y + h * 0.7);
      ctx.stroke();
      ctx.restore();
    } else {
      drawGlassWithTransoms(x, y, w, h, y + h);
    }
  } else if (isMamparaCorrediza) {
    // Perfil solo arriba
    drawProfile([
      { x: x, y: y },
      { x: x + w, y: y },
      { x: x + w, y: y + frameT },
      { x: x, y: y + frameT },
    ]);
  } else if (isMamparaRebatir) {
    if (hand === "right") {
      drawProfile([
        { x: x + w - frameT, y: y },
        { x: x + w, y: y },
        { x: x + w, y: y + h },
        { x: x + w - frameT, y: y + h },
      ]);
      drawGlassWithTransoms(x, y, w - frameT, h, y + h);
    } else {
      drawProfile([
        { x: x, y: y },
        { x: x + frameT, y: y },
        { x: x + frameT, y: y + h },
        { x: x, y: y + h },
      ]);
      drawGlassWithTransoms(x + frameT, y, w - frameT, h, y + h);
    }
  } else if (isMamparaFija) {
    if (hand === "right") {
      drawProfile([
        { x: x + w - frameT, y: y },
        { x: x + w, y: y },
        { x: x + w, y: y + h },
        { x: x + w - frameT, y: y + h - frameT },
      ]);
      drawProfile([
        { x: x, y: y + h - frameT },
        { x: x + w - frameT, y: y + h - frameT },
        { x: x + w, y: y + h },
        { x: x, y: y + h },
      ]);
      drawGlassWithTransoms(x, y, w - frameT, h - frameT, y + h);
    } else {
      drawProfile([
        { x: x, y: y },
        { x: x + frameT, y: y },
        { x: x + frameT, y: y + h - frameT },
        { x: x, y: y + h },
      ]);
      drawProfile([
        { x: x + frameT, y: y + h - frameT },
        { x: x + w, y: y + h - frameT },
        { x: x + w, y: y + h },
        { x: x, y: y + h },
      ]);
      drawGlassWithTransoms(x + frameT, y, w - frameT, h - frameT, y + h);
    }
  } else if (isPFZocalon) {
    drawProfile([
      { x: x, y: y },
      { x: x + w, y: y },
      { x: x + w, y: y + zocaloT },
      { x: x, y: y + zocaloT },
    ]);
    drawProfile([
      { x: x, y: y + h - zocaloT },
      { x: x + w, y: y + h - zocaloT },
      { x: x + w, y: y + h },
      { x: x, y: y + h },
    ]);
    drawGlassWithTransoms(x, y + zocaloT, w, h - 2 * zocaloT, y + h);
  } else if (isPuertaZocalon) {
    drawProfile([
      { x: x, y: y },
      { x: x + frameT, y: y },
      { x: x + frameT, y: y + h },
      { x: x, y: y + h },
    ]);
    drawProfile([
      { x: x + frameT, y: y },
      { x: x + w, y: y },
      { x: x + w, y: y + zocaloT },
      { x: x + frameT, y: y + zocaloT },
    ]);
    drawProfile([
      { x: x + frameT, y: y + h - zocaloT },
      { x: x + w, y: y + h - zocaloT },
      { x: x + w, y: y + h },
      { x: x + frameT, y: y + h },
    ]);
    drawGlassWithTransoms(
      x + frameT,
      y + zocaloT,
      w - frameT,
      h - 2 * zocaloT,
      y + h,
    );
  } else {
    const pocketSpecs = resolvePocketSlidingSpecs(
      recipe,
      w / Math.max(pxPerMm, 0.0001),
      h / Math.max(pxPerMm, 0.0001),
      pocketSliding,
      allProfiles,
      isDVH ? "B" : "A",
    );
    const leftPocketPx = pocketSpecs.active ? pocketSpecs.leftPocketWidthMm * pxPerMm : 0;
    const rightPocketPx = pocketSpecs.active ? pocketSpecs.rightPocketWidthMm * pxPerMm : 0;
    const frameX = x - leftPocketPx;
    const frameW = w + leftPocketPx + rightPocketPx;
    const hasLeftPocket = pocketSpecs.active && pocketSpecs.leftEnabled;
    const hasRightPocket = pocketSpecs.active && pocketSpecs.rightEnabled;
    const leftJambOuterX = hasLeftPocket ? frameX : x;
    const rightJambOuterX = hasRightPocket ? frameX + frameW : x + w;

    // Fondo de empotramiento en muro para las guías escondidas
    if (pocketSpecs.active) {
      const drawPocketWallZone = (zx: number, zw: number) => {
        if (zw <= 1) return;
        ctx.save();
        ctx.fillStyle = "rgba(148, 163, 184, 0.14)";
        ctx.fillRect(zx, y, zw, h);
        ctx.beginPath();
        ctx.rect(zx, y, zw, h);
        ctx.clip();
        ctx.strokeStyle = "rgba(100, 116, 139, 0.25)";
        ctx.lineWidth = 1;
        const step = Math.max(8, 12 * pxPerMm);
        for (let d = -h; d < zw + h; d += step) {
          ctx.moveTo(zx + d, y);
          ctx.lineTo(zx + d - h * 0.5, y + h);
        }
        ctx.stroke();
        ctx.restore();
      };
      if (hasLeftPocket && leftPocketPx > 0) drawPocketWallZone(frameX, leftPocketPx);
      if (hasRightPocket && rightPocketPx > 0) drawPocketWallZone(x + w, rightPocketPx);
    }

    // SIEMPRE dibujar AMBAS jambas verticales (en el extremo del bolsillo si está activo, o en el borde del vano W si no)
    if (isFrame90) {
      drawProfile([
        { x: leftJambOuterX, y: y },
        { x: leftJambOuterX + frameT, y: y },
        { x: leftJambOuterX + frameT, y: y + h },
        { x: leftJambOuterX, y: y + h },
      ]);
      drawProfile([
        { x: rightJambOuterX - frameT, y: y },
        { x: rightJambOuterX, y: y },
        { x: rightJambOuterX, y: y + h },
        { x: rightJambOuterX - frameT, y: y + h },
      ]);
      const topLeftX = leftJambOuterX + frameT;
      const topRightX = rightJambOuterX - frameT;
      drawProfile([
        { x: topLeftX, y: y },
        { x: topRightX, y: y },
        { x: topRightX, y: y + frameT },
        { x: topLeftX, y: y + frameT },
      ]);
      if (hasBottomFrame) {
        drawProfile([
          { x: topLeftX, y: y + h - frameT },
          { x: topRightX, y: y + h - frameT },
          { x: topRightX, y: y + h },
          { x: topLeftX, y: y + h },
        ]);
      }
    } else if (isNoDintel) {
      drawProfile([
        { x: leftJambOuterX, y: y },
        { x: leftJambOuterX + frameT, y: y + frameT },
        { x: leftJambOuterX + frameT, y: y + h },
        { x: leftJambOuterX, y: y + h },
      ]);
      drawProfile([
        { x: rightJambOuterX, y: y },
        { x: rightJambOuterX - frameT, y: y + frameT },
        { x: rightJambOuterX - frameT, y: y + h },
        { x: rightJambOuterX, y: y + h },
      ]);
    } else if (isNoUmbral) {
      drawProfile([
        { x: leftJambOuterX, y: y },
        { x: rightJambOuterX, y: y },
        { x: rightJambOuterX - frameT, y: y + frameT },
        { x: leftJambOuterX + frameT, y: y + frameT },
      ]);
      drawProfile([
        { x: leftJambOuterX, y: y },
        { x: leftJambOuterX + frameT, y: y + frameT },
        { x: leftJambOuterX + frameT, y: y + h },
        { x: leftJambOuterX, y: y + h },
      ]);
      drawProfile([
        { x: rightJambOuterX, y: y },
        { x: rightJambOuterX - frameT, y: y + frameT },
        { x: rightJambOuterX - frameT, y: y + h },
        { x: rightJambOuterX, y: y + h },
      ]);
    } else {
      drawProfile([
        { x: leftJambOuterX, y: y },
        { x: rightJambOuterX, y: y },
        { x: rightJambOuterX - frameT, y: y + frameT },
        { x: leftJambOuterX + frameT, y: y + frameT },
      ]);
      if (hasBottomFrame)
        drawProfile([
          { x: leftJambOuterX, y: y + h },
          { x: rightJambOuterX, y: y + h },
          { x: rightJambOuterX - frameT, y: y + h - frameT },
          { x: leftJambOuterX + frameT, y: y + h - frameT },
        ]);
      drawProfile([
        { x: leftJambOuterX, y: y },
        { x: leftJambOuterX + frameT, y: y + frameT },
        { x: leftJambOuterX + frameT, y: y + h - (hasBottomFrame ? frameT : 0) },
        { x: leftJambOuterX, y: y + h },
      ]);
      drawProfile([
        { x: rightJambOuterX, y: y },
        { x: rightJambOuterX - frameT, y: y + frameT },
        { x: rightJambOuterX - frameT, y: y + h - (hasBottomFrame ? frameT : 0) },
        { x: rightJambOuterX, y: y + h },
      ]);
    }
    const innerX = isMamparaCorrediza
      ? x
      : hasLeftPocket
        ? x - pocketSpecs.leftOverlapMm * pxPerMm
        : x + frameT;
    const innerRightX = isMamparaCorrediza
      ? x + w
      : hasRightPocket
        ? x + w + pocketSpecs.rightOverlapMm * pxPerMm
        : x + w - frameT;
    const innerY = y + (isNoDintel ? 0 : frameT);
    const innerW = Math.max(20, innerRightX - innerX);
    const innerH = h - (isNoDintel ? 0 : hasBottomFrame ? frameT * 2 : frameT);
    if (visualType.includes("sliding") || isMamparaCorrediza) {
      const numLeaves = isMamparaCorrediza
        ? 2
        : Math.max(1, getSlidingLeavesCount(recipe));
      const overlap = 40 * pxPerMm;
      const leafW =
        numLeaves === 1
          ? innerW
          : Math.min(innerW, innerW / numLeaves + overlap);
      for (let i = 0; i < numLeaves; i++) {
        const lx =
          numLeaves === 1
            ? innerX
            : innerX + (i * (innerW - leafW)) / (numLeaves - 1);
        drawLeaf(
          lx,
          innerY,
          innerH,
          leafW,
          leafForce90,
          leafForce90,
          i === 0 && (extras?.mosquitero || false),
          isMamparaCorrediza ? "mampara_sliding" : "sliding",
          y + h,
          i,
          numLeaves,
        );
      }
      // Línea punteada de borde real del vano de mampostería W cuando hay bolsillo activo
      if (pocketSpecs.active) {
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = "#059669";
        if (hasLeftPocket) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + h);
          ctx.stroke();
        }
        if (hasRightPocket) {
          ctx.beginPath();
          ctx.moveTo(x + w, y);
          ctx.lineTo(x + w, y + h);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (visualType.includes("guillotin")) {
      const overlap = Math.min(innerH * 0.14, 24 * pxPerMm);
      const leafH = innerH / 2 + overlap;
      drawLeaf(
        innerX,
        innerY,
        leafH,
        innerW,
        leafForce90,
        leafForce90,
        extras?.mosquitero || false,
        visualType,
        y + h,
        0,
        2,
      );
      drawLeaf(
        innerX,
        innerY + innerH - leafH,
        leafH,
        innerW,
        leafForce90,
        leafForce90,
        false,
        visualType,
        y + h,
        1,
        2,
      );
    } else if (
      visualType.includes("swing") ||
      visualType.includes("door") ||
      visualType.includes("right") ||
      visualType.includes("left") ||
      visualType.includes("projecting") ||
      visualType.includes("ventiluz") ||
      visualType.includes("banderola") ||
      visualType.includes("oscilo") ||
      visualType.includes("osilo") ||
      visualType.includes("batiente") ||
      visualType.includes("tilt_turn")
    ) {
      if (visualType.includes("four_swing_door") || (visualType.includes("four") && (visualType.includes("door") || visualType.includes("rebatir")))) {
        const totalW =
          leafWidths && leafWidths.length >= 4
            ? leafWidths.slice(0, 4).reduce((sum, val) => sum + val, 0)
            : 0;
        const leafWArr = Array.from({ length: 4 }, (_, i) => {
          if (leafWidths && leafWidths.length >= 4 && totalW > 0) {
            return (leafWidths[i] / totalW) * innerW;
          }
          return innerW / 4;
        });
        let currentLx = innerX;
        for (let i = 0; i < 4; i++) {
          const lw = leafWArr[i];
          drawLeaf(
            currentLx,
            innerY,
            innerH,
            lw,
            true,
            true,
            i === 0 && (extras?.mosquitero || false),
            visualType,
            y + h,
            i,
            4,
            hand,
          );
          currentLx += lw;
        }
      } else if (visualType.includes("triple_swing_door") || (visualType.includes("triple") && (visualType.includes("door") || visualType.includes("rebatir"))) || visualType.includes("three")) {
        const totalW =
          leafWidths && leafWidths.length >= 3
            ? leafWidths.slice(0, 3).reduce((sum, val) => sum + val, 0)
            : 0;
        const leafWArr = Array.from({ length: 3 }, (_, i) => {
          if (leafWidths && leafWidths.length >= 3 && totalW > 0) {
            return (leafWidths[i] / totalW) * innerW;
          }
          return innerW / 3;
        });
        const leafHasZocalo = true;
        let currentLx = innerX;
        for (let i = 0; i < 3; i++) {
          const lw = leafWArr[i];
          drawLeaf(
            currentLx,
            innerY,
            innerH,
            lw,
            true,
            leafHasZocalo,
            i === 0 && (extras?.mosquitero || false),
            visualType,
            y + h,
            i,
            3,
            hand,
          );
          currentLx += lw;
        }
      } else if (visualType.includes("double")) {
        const totalW =
          leafWidths && leafWidths.length >= 2
            ? leafWidths[0] + leafWidths[1]
            : 0;
        const leafW1 =
          leafWidths && leafWidths.length >= 2
            ? (leafWidths[0] / totalW) * innerW
            : innerW / 2;
        const leafW2 =
          leafWidths && leafWidths.length >= 2
            ? (leafWidths[1] / totalW) * innerW
            : innerW / 2;
        drawLeaf(
          innerX,
          innerY,
          innerH,
          leafW1,
          false,
          isFrame90 || isNoDintel || isNoUmbral,
          extras?.mosquitero || false,
          visualType,
          y + h,
          0,
          2,
          hand,
        );
        drawLeaf(
          innerX + leafW1,
          innerY,
          innerH,
          leafW2,
          false,
          isFrame90 || isNoDintel || isNoUmbral,
          false,
          visualType,
          y + h,
          1,
          2,
          hand,
        );
      } else {
        drawLeaf(
          innerX,
          innerY,
          innerH,
          innerW,
          false,
          isFrame90 || isNoDintel || isNoUmbral,
          extras?.mosquitero || false,
          visualType,
          y + h,
          0,
          1,
          hand,
        );
      }
    } else {
      drawGlassWithTransoms(innerX, innerY, innerW, innerH, y + h);
    }
  }
};
export const renderAdaptiveTJ = (
  ctx: CanvasRenderingContext2D,
  segments: Segment[],
  tjSize: number,
  color: string,
) => {
  if (segments.length === 0) return;
  const mergeSegments = (list: Segment[]) => {
    const result: Segment[] = [];
    const sorted = [...list]; /* Aumentamos... */
    const mergeTol = 30; /* Suficiente... */
    ["top", "bottom", "left", "right"].forEach((side) => {
      const sideSegments = sorted.filter((s) => s.side === side);
      if (sideSegments.length === 0) return;
      if (side === "top" || side === "bottom") {
        sideSegments.sort((a, b) => a.y1 - b.y1 || a.x1 - b.x1);
        let current = { ...sideSegments[0] };
        for (let i = 1; i < sideSegments.length; i++) {
          const next = sideSegments[i];
          /* Si están en la misma línea Y y están cerca en X */ if (
            Math.abs(next.y1 - current.y1) < 5 &&
            next.x1 <= current.x2 + mergeTol
          ) {
            current.x2 = Math.max(current.x2, next.x2);
          } else {
            result.push(current);
            current = { ...next };
          }
        }
        result.push(current);
      } else {
        sideSegments.sort((a, b) => a.x1 - b.x1 || a.y1 - b.y1);
        let current = { ...sideSegments[0] };
        for (let i = 1; i < sideSegments.length; i++) {
          const next = sideSegments[i];
          /* Si están en la misma línea X y están cerca en Y */ if (
            Math.abs(next.x1 - current.x1) < 5 &&
            next.y1 <= current.y2 + mergeTol
          ) {
            current.y2 = Math.max(current.y2, next.y2);
          } else {
            result.push(current);
            current = { ...next };
          }
        }
        result.push(current);
      }
    });
    return result;
  };
  const finalSegments = mergeSegments(segments);
  finalSegments.forEach((seg) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    const hasStartCorner = finalSegments.some(
      (other) =>
        other !== seg &&
        ((Math.abs(other.x1 - seg.x1) < 5 && Math.abs(other.y1 - seg.y1) < 5) ||
          (Math.abs(other.x2 - seg.x1) < 5 && Math.abs(other.y2 - seg.y1) < 5)),
    );
    const hasEndCorner = finalSegments.some(
      (other) =>
        other !== seg &&
        ((Math.abs(other.x1 - seg.x2) < 5 && Math.abs(other.y1 - seg.y2) < 5) ||
          (Math.abs(other.x2 - seg.x2) < 5 && Math.abs(other.y2 - seg.y2) < 5)),
    );
    let p1, p2, p3, p4;
    if (seg.side === "top") {
      p1 = { x: seg.x1 - (hasStartCorner ? tjSize : 0), y: seg.y1 - tjSize };
      p2 = { x: seg.x2 + (hasEndCorner ? tjSize : 0), y: seg.y2 - tjSize };
      p3 = { x: seg.x2, y: seg.y2 };
      p4 = { x: seg.x1, y: seg.y1 };
    } else if (seg.side === "bottom") {
      p1 = { x: seg.x1, y: seg.y1 };
      p2 = { x: seg.x2, y: seg.y2 };
      p3 = { x: seg.x2 + (hasEndCorner ? tjSize : 0), y: seg.y2 + tjSize };
      p4 = { x: seg.x1 - (hasStartCorner ? tjSize : 0), y: seg.y1 + tjSize };
    } else if (seg.side === "left") {
      p1 = { x: seg.x1 - tjSize, y: seg.y1 - (hasStartCorner ? tjSize : 0) };
      p2 = { x: seg.x1, y: seg.y1 };
      p3 = { x: seg.x2, y: seg.y2 };
      p4 = { x: seg.x2 - tjSize, y: seg.y2 + (hasEndCorner ? tjSize : 0) };
    } else {
      /* right */ p1 = { x: seg.x1, y: seg.y1 };
      p2 = { x: seg.x1 + tjSize, y: seg.y1 - (hasStartCorner ? tjSize : 0) };
      p3 = { x: seg.x2 + tjSize, y: seg.y2 + (hasEndCorner ? tjSize : 0) };
      p4 = { x: seg.x2, y: seg.y2 };
    }
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.lineTo(p4.x, p4.y);
    ctx.closePath();
    ctx.fill();
    try {
      const grad =
        seg.side === "left" || seg.side === "right"
          ? ctx.createLinearGradient(
              Math.min(p1.x, p2.x, p3.x, p4.x),
              0,
              Math.max(p1.x, p2.x, p3.x, p4.x),
              0,
            )
          : ctx.createLinearGradient(
              0,
              Math.min(p1.y, p2.y, p3.y, p4.y),
              0,
              Math.max(p1.y, p2.y, p3.y, p4.y),
            );
      grad.addColorStop(0, "rgba(0,0,0,0.15)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.25)");
      grad.addColorStop(1, "rgba(0,0,0,0.15)");
      ctx.fillStyle = grad;
      ctx.fill();
    } catch (e) {}
    ctx.strokeStyle = TJ_LINE_COLOR;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  });
};
interface Props {
  triggerAction?: {
    action: "cargar" | "nuevo" | "editar";
    ts: number;
    item?: QuoteItem;
  } | null;
  recipes: ProductRecipe[];
  aluminum: AluminumProfile[];
  glasses: Glass[];
  blindPanels: BlindPanel[];
  setBlindPanels?: React.Dispatch<React.SetStateAction<BlindPanel[]>>;
  accessories: Accessory[];
  dvhInputs: DVHInput[];
  treatments: Treatment[];
  config: GlobalConfig;
  quotes: Quote[];
  setQuotes: React.Dispatch<React.SetStateAction<Quote[]>>;
  onUpdateActiveItem?: (item: QuoteItem | null) => void;
  onRecipeChange?: (id: string | null) => void;
  onEditingChange?: (isEditing: boolean) => void;
  currentWorkItems: QuoteItem[];
  setCurrentWorkItems: React.Dispatch<React.SetStateAction<QuoteItem[]>>;
  userId?: string;
}
const QuotingModule: React.FC<Props> = ({
  triggerAction,
  recipes,
  aluminum,
  glasses,
  blindPanels,
  setBlindPanels,
  accessories,
  dvhInputs,
  treatments,
  config,
  quotes,
  setQuotes,
  onUpdateActiveItem,
  onRecipeChange,
  onEditingChange,
  currentWorkItems,
  setCurrentWorkItems,
  userId,
}) => {
  const [totalWidth, setTotalWidth] = useState(1500);
  const [totalHeight, setTotalHeight] = useState(1100);
  const [itemCode, setItemCode] = useState("");
  const [couplingProfileId, setCouplingProfileId] = useState("");
  const [couplingDeduction, setCouplingDeduction] = useState(10);
  const [colorId, setSelectedColorId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [extras, setExtras] = useState<QuoteItem["extras"]>({
    mosquitero: false,
    tapajuntas: false,
    tapajuntasSides: { top: true, bottom: true, left: true, right: true },
    mirrorShape: "recto",
    frostedFilm: false,
    polishedEdge: false,
  });
  const [modules, setModules] = useState<MeasurementModule[]>([
    {
      id: "m1",
      recipeId: recipes[0]?.id || "",
      x: 0,
      y: 0,
      isDVH: false,
      glassOuterId: glasses[0]?.id || "",
      transoms: [],
      blindPanes: [],
    },
  ]);
  const [colSizes, setColSizes] = useState<number[]>([1500]);
  const [rowSizes, setRowSizes] = useState<number[]>([1100]);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [showBreakdownModal, setShowBreakdownModal] = useState(false);
  const [showCouplingModal, setShowCouplingModal] = useState(false);
  const [showMosquiteroModal, setShowMosquiteroModal] = useState(false);
  const [showTapajuntasModal, setShowTapajuntasModal] = useState(false);
  const [recipeFilter, setRecipeFilter] = useState<string>("TODOS");
  const [isManualDim, setIsManualDim] = useState(false);
  const [showSlatSelector, setShowSlatSelector] = useState(false);
  const [activeDivisionTab, setActiveDivisionTab] = useState<"horizontal" | "vertical">("horizontal");
  const [slatPaneIdx, setSlatPaneIdx] = useState<number | null>(null);
  const [slatSearch, setSlatSearch] = useState("");
  const [glazingBeadStyle, setGlazingBeadStyle] = useState<"Recto" | "Curvo">(
    "Recto",
  );
  const [showHandrailSelector, setShowHandrailSelector] = useState(false);
  const [isGlobalHandrailSelection, setIsGlobalHandrailSelection] =
    useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [hasProfileThumb, setHasProfileThumb] = useState(false);
  const [isProfileImageExpanded, setIsProfileImageExpanded] = useState(false);
  const [showPocketModal, setShowPocketModal] = useState(false);
  const [quotingMode, setQuotingMode] = useState<
    "Completa" | "Solo Marcos" | "Solo Hojas"
  >("Completa");

  useEffect(() => {
    setHasProfileThumb(false);
    setIsProfileImageExpanded(false);
    setShowPocketModal(false);
  }, [editingModuleId]);

  const firstOpeningRecipe = useMemo(() => {
    const firstMod = modules[0];
    return firstMod ? recipes.find((r) => r.id === firstMod.recipeId) : undefined;
  }, [modules, recipes]);

  const compatibleTapajuntasOptions = useMemo(
    () => getTapajuntasOptionsForOpening(recipes, aluminum, firstOpeningRecipe),
    [recipes, aluminum, firstOpeningRecipe],
  );

  const activeTapajuntasResolution = useMemo(
    () =>
      resolveSelectedTapajuntasProfile(
        extras,
        firstOpeningRecipe,
        recipes,
        aluminum,
      ),
    [extras, firstOpeningRecipe, recipes, aluminum],
  );

  // Si cambia la línea de abertura y había un tapajuntas seleccionado incompatible, limpiarlo
  useEffect(() => {
    if (!extras.tapajuntas || !extras.tapajuntasProfileId) return;
    const stillCompatible = compatibleTapajuntasOptions.some(
      (opt) =>
        opt.profile.id === extras.tapajuntasProfileId &&
        (!extras.tapajuntasRecipeId || opt.recipe.id === extras.tapajuntasRecipeId),
    );
    if (!stillCompatible) {
      setExtras((prev) => ({
        ...prev,
        tapajuntas: false,
        tapajuntasProfileId: undefined,
        tapajuntasRecipeId: undefined,
      }));
    }
  }, [
    compatibleTapajuntasOptions,
    extras.tapajuntas,
    extras.tapajuntasProfileId,
    extras.tapajuntasRecipeId,
  ]);

  useEffect(() => {
    if (onEditingChange) {
      onEditingChange(!!editingItemId);
    }
  }, [editingItemId, onEditingChange]);

  useEffect(() => {
    if (onRecipeChange) {
      const firstMod = modules[0];
      if (firstMod) {
        const r = recipes.find((x) => x.id === firstMod.recipeId);
        onRecipeChange(r ? r.id : null);
      } else {
        onRecipeChange(null);
      }
    }
  }, [
    modules,
    recipes,
    onRecipeChange,
  ]); /* Ensure there is always a product selected */
  useEffect(() => {
    if (recipes.length > 0) {
      const firstStandard = recipes.find((r) => !isComplementaryRecipe(r)) || recipes[0];
      setModules((prev) => {
        const defaultGlassId = glasses.length > 0 ? glasses[0].id : "";
        if (prev.length === 0) {
          return [
            {
              id: "m1",
              recipeId: firstStandard.id,
              x: 0,
              y: 0,
              isDVH: false,
              glassOuterId: defaultGlassId,
              transoms: [],
              blindPanes: [],
            },
          ];
        }
        if (!prev[0].recipeId || isComplementaryRecipe(recipes.find((r) => r.id === prev[0].recipeId))) {
          const newMods = [...prev];
          newMods[0] = {
            ...newMods[0],
            recipeId: firstStandard.id,
            glassOuterId: newMods[0].glassOuterId || defaultGlassId,
          };
          return newMods;
        }
        return prev;
      });
    }
  }, [recipes, glasses]);

  // Sanitizador permanente: Si algún módulo tiene una receta complementaria seleccionada, reemplazarla por una tipología estándar válida
  useEffect(() => {
    if (recipes.length > 0) {
      const firstStandard = recipes.find((r) => !isComplementaryRecipe(r));
      if (!firstStandard) return;
      setModules((prev) => {
        let hasComp = false;
        const sanitized = prev.map((m) => {
          const rec = recipes.find((r) => r.id === m.recipeId);
          if (!rec || isComplementaryRecipe(rec)) {
            hasComp = true;
            return { ...m, recipeId: firstStandard.id };
          }
          return m;
        });
        return hasComp ? sanitized : prev;
      });
    }
  }, [recipes]);
  const [modalPos, setModalPos] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const modalContainerRef = useRef<HTMLDivElement>(null);
  const [breakdownModalPos, setBreakdownModalPos] = useState({ x: 0, y: 0 });
  const [isDraggingBreakdown, setIsDraggingBreakdown] = useState(false);
  const breakdownDragOffset = useRef({ x: 0, y: 0 });
  const mainCanvasRef = useRef<HTMLCanvasElement>(null);
  const moduleBoxesRef = useRef<{ id: string; x: number; y: number; w: number; h: number }[]>([]);
  const [hoveredModuleId, setHoveredModuleId] = useState<string | null>(null);
  const ensureOneActivePerLabel = (accs: RecipeAccessory[]) => {
    if (!accs) return [];
    const result = accs.map((a) => ({ ...a }));
    const processedLabels = new Set<string>();
    result.forEach((acc, idx) => {
      if (acc.label && !processedLabels.has(acc.label)) {
        const groupIndices = result
          .map((a, i) => (a.label === acc.label ? i : -1))
          .filter((i) => i !== -1);
        const hasActive = groupIndices.some((i) => !result[i].isAlternative);
        if (!hasActive && groupIndices.length > 0) {
          result[groupIndices[0]].isAlternative = false;
        }
        processedLabels.add(acc.label);
      }
    });
    return result;
  };
  const bounds = useMemo(() => {
    const validMods = (modules || []).filter(
      (m) => m && typeof m.x === "number" && typeof m.y === "number",
    );
    if (validMods.length === 0)
      return { minX: 0, maxX: 0, minY: 0, maxY: 0, cols: 0, rows: 0 };
    const xs = validMods.map((m) => m.x);
    const ys = validMods.map((m) => m.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return {
      minX,
      maxX,
      minY,
      maxY,
      cols: maxX - minX + 1,
      rows: maxY - minY + 1,
    };
  }, [modules]);
  const couplingProfiles = useMemo(() => {
    return aluminum.filter((p) => {
      const code = (p.code || "").toUpperCase();
      const detail = (p.detail || "").toUpperCase();
      return (
        code.includes("ACOP") ||
        detail.includes("ACOP") ||
        detail.includes("INTERM")
      );
    });
  }, [aluminum]);
  const handrailProfiles = useMemo(() => {
    return aluminum.filter(
      (a) =>
        (a.detail || "").toLowerCase().includes("pasamano") ||
        (a.detail || "").toLowerCase().includes("baranda") ||
        (a.code || "").toLowerCase().includes("pasamano"),
    );
  }, [aluminum]);
  const standardRecipes = useMemo(() => {
    return recipes.filter((r) => !isComplementaryRecipe(r));
  }, [recipes]);
  const uniqueLines = useMemo(() => {
    const lines = standardRecipes.map((r) => (r.line || "").toUpperCase()).filter(Boolean);
    return ["TODOS", ...Array.from(new Set(lines))];
  }, [standardRecipes]);
  const liveBreakdown = useMemo(() => {
    const treatment = treatments.find((t) => t.id === colorId);
    if (!treatment) return null;
    try {
      const tempItem: QuoteItem = {
        id: "temp",
        itemCode: itemCode || "POS#",
        width: totalWidth,
        height: totalHeight,
        colorId,
        quantity,
        composition: {
          modules: JSON.parse(JSON.stringify((modules || []).filter(Boolean))),
          colRatios: [...colSizes],
          rowRatios: [...rowSizes],
          couplingDeduction: Number(couplingDeduction || 0),
          isManualDim: isManualDim,
        },
        couplingProfileId,
        extras: { ...extras },
        calculatedCost: 0,
        quotingMode,
      };
      const { breakdown } = calculateCompositePrice(
        tempItem,
        recipes,
        aluminum,
        config,
        treatment,
        glasses,
        accessories,
        dvhInputs,
        blindPanels,
        glazingBeadStyle,
      );
      return breakdown;
    } catch (e) {
      return null;
    }
  }, [
    totalWidth,
    totalHeight,
    itemCode,
    modules,
    colSizes,
    rowSizes,
    couplingDeduction,
    extras,
    colorId,
    couplingProfileId,
    recipes,
    aluminum,
    config,
    treatments,
    glasses,
    accessories,
    dvhInputs,
    blindPanels,
    quantity,
    isManualDim,
    glazingBeadStyle,
    quotingMode,
  ]);
  const updateModule = (id: string, data: Partial<MeasurementModule>) => {
    setModules((prev) =>
      (prev || []).map((m) => (m && m.id === id ? { ...m, ...data } : m)),
    );
  };
  const updateAllBarandas = (data: Partial<MeasurementModule>) => {
    setModules((prev) =>
      (prev || []).map((m) => {
        if (!m) return m;
        const r = recipes.find((rec) => rec.id === m.recipeId);
        const typeLower = (r?.type || "").toLowerCase();
        const vtLower = (r?.visualType || "").toLowerCase();
        const nameLower = (r?.name || "").toLowerCase();
        if (
          typeLower === "baranda" ||
          typeLower === "mampara" ||
          vtLower.includes("baranda") ||
          vtLower.includes("mampara") ||
          nameLower.includes("baranda") ||
          nameLower.includes("mampara")
        ) {
          return { ...m, ...data };
        }
        return m;
      }),
    );
  };
  const addColumn = () => {
    const nextX = bounds.maxX + 1;
    const newModules: MeasurementModule[] = [];
    for (let y = bounds.minY; y <= bounds.maxY; y++) {
      newModules.push({
        id: `m-${nextX}-${y}-${Date.now()}`,
        recipeId: recipes[0]?.id || "",
        x: nextX,
        y,
        isDVH: false,
        glassOuterId: glasses[0]?.id || "",
        transoms: [],
        blindPanes: [],
      });
    }
    /* width eq */ const newCount = colSizes.length + 1;
    if (isManualDim) {
      const lastSize = colSizes.length > 0 ? colSizes[colSizes.length - 1] : 1000;
      const newColSizes = [...colSizes, lastSize];
      const currentDeduction = Number(aluminum.find((p) => p.id === couplingProfileId)?.thickness ?? couplingDeduction ?? 0);
      setModules([...(modules || []), ...newModules]);
      setColSizes(newColSizes);
      setTotalWidth(newColSizes.reduce((a, b) => a + b, 0) + (newColSizes.length > 1 ? (newColSizes.length - 1) * currentDeduction : 0));
    } else {
      const newSize = Math.floor(totalWidth / newCount);
      const remainder = totalWidth % newCount;
      const newColSizes = Array(newCount).fill(newSize);
      for (let i = 0; i < remainder; i++) newColSizes[i]++;
      setModules([...(modules || []), ...newModules]);
      setColSizes(newColSizes);
    }
    /* setTotalWidth is NOT called to preserve user input */ setShowCouplingModal(
      true,
    );
      };
  const removeColumn = () => {
    if (colSizes.length <= 1) return;
    const lastX = bounds.maxX; /* remaining columns */
    const newCount = colSizes.length - 1;
    
    if (isManualDim) {
      const newColSizes = colSizes.slice(0, -1);
      const currentDeduction = Number(aluminum.find((p) => p.id === couplingProfileId)?.thickness ?? couplingDeduction ?? 0);
      setModules((modules || []).filter((m) => m && m.x !== lastX));
      setColSizes(newColSizes);
      setTotalWidth(newColSizes.reduce((a, b) => a + b, 0) + (newColSizes.length > 1 ? (newColSizes.length - 1) * currentDeduction : 0));
    } else {
      const newSize = Math.floor(totalWidth / newCount);
      const remainder = totalWidth % newCount;
      const newColSizes = Array(newCount).fill(newSize);
      for (let i = 0; i < remainder; i++) newColSizes[i]++;
      setModules((modules || []).filter((m) => m && m.x !== lastX));
      setColSizes(newColSizes);
    }
    
    /* setTotalWidth is NOT called */ 
    if (newCount <= 1 && rowSizes.length <= 1) {
      setCouplingProfileId("");
      setCouplingDeduction(0);
    }
  };
  const addRow = () => {
    const nextY = bounds.maxY + 1;
    const newModules: MeasurementModule[] = [];
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      newModules.push({
        id: `m-${x}-${nextY}-${Date.now()}`,
        recipeId: recipes[0]?.id || "",
        x,
        y: nextY,
        isDVH: false,
        glassOuterId: glasses[0]?.id || "",
        transoms: [],
        blindPanes: [],
      });
    }
    /* height eq */ const newCount = rowSizes.length + 1;
    if (isManualDim) {
      const lastSize = rowSizes.length > 0 ? rowSizes[rowSizes.length - 1] : 1000;
      const newRowSizes = [...rowSizes, lastSize];
      const currentDeduction = Number(aluminum.find((p) => p.id === couplingProfileId)?.thickness ?? couplingDeduction ?? 0);
      setModules([...(modules || []), ...newModules]);
      setRowSizes(newRowSizes);
      setTotalHeight(newRowSizes.reduce((a, b) => a + b, 0) + (newRowSizes.length > 1 ? (newRowSizes.length - 1) * currentDeduction : 0));
    } else {
      const newSize = Math.floor(totalHeight / newCount);
      const remainder = totalHeight % newCount;
      const newRowSizes = Array(newCount).fill(newSize);
      for (let i = 0; i < remainder; i++) newRowSizes[i]++;
      setModules([...(modules || []), ...newModules]);
      setRowSizes(newRowSizes);
    }
    /* setTotalHeight is NOT called */ setShowCouplingModal(true);
    
  };
  const removeRow = () => {
    if (rowSizes.length <= 1) return;
    const lastY = bounds.maxY; /* remaining rows */
    const newCount = rowSizes.length - 1;
    if (isManualDim) {
      const newRowSizes = rowSizes.slice(0, -1);
      const currentDeduction = Number(aluminum.find((p) => p.id === couplingProfileId)?.thickness ?? couplingDeduction ?? 0);
      setModules((modules || []).filter((m) => m && m.y !== lastY));
      setRowSizes(newRowSizes);
      setTotalHeight(newRowSizes.reduce((a, b) => a + b, 0) + (newRowSizes.length > 1 ? (newRowSizes.length - 1) * currentDeduction : 0));
    } else {
      const newSize = Math.floor(totalHeight / newCount);
      const remainder = totalHeight % newCount;
      const newRowSizes = Array(newCount).fill(newSize);
      for (let i = 0; i < remainder; i++) newRowSizes[i]++;
      setModules((modules || []).filter((m) => m && m.y !== lastY));
      setRowSizes(newRowSizes);
    }
    /* setTotalHeight is NOT called */ 
    if (colSizes.length <= 1 && newCount <= 1) {
      setCouplingProfileId("");
      setCouplingDeduction(0);
    }
  };
  const handleToggleManualMode = () => {
    const nextManualState = !isManualDim;
    if (nextManualState) {
      // Al cambiar a modo manual, inicializamos las medidas de los módulos individuales
      // a las que correspondían a su tamaño en grilla si están vacías,
      // para evitar que todo salte o se desordene.
      const totalW = colSizes.reduce((a, b) => a + b, 0);
      const totalH = rowSizes.reduce((a, b) => a + b, 0);
      const numCols = colSizes.length;
      const numRows = rowSizes.length;
      const currentDeduction = Number(
        aluminum.find((p) => p.id === couplingProfileId)?.thickness ??
          couplingDeduction ??
          0,
      );
      const netW = totalW - (numCols > 1 ? (numCols - 1) * currentDeduction : 0);
      const netH = totalH - (numRows > 1 ? (numRows - 1) * currentDeduction : 0);

      const computedModules = (modules || []).map((mod) => {
        if (!mod) return mod;
        let newMod = { ...mod };
        const modIdxX = mod.x - bounds.minX;
        const modIdxY = mod.y - bounds.minY;

        if (newMod.width === undefined || newMod.height === undefined) {
          const ratioW = totalW > 0 ? (colSizes[modIdxX] || 0) / totalW : 0;
          const ratioH = totalH > 0 ? (rowSizes[modIdxY] || 0) / totalH : 0;
          newMod.width = Math.round(netW * ratioW);
          newMod.height = Math.round(netH * ratioH);
        }

        if (newMod.manualOffsetX === undefined || newMod.manualOffsetY === undefined) {
          let gridOffsetX_mm = 0;
          for (let i = 0; i < modIdxX; i++) {
            let prevW = netW * (totalW > 0 ? colSizes[i] / totalW : 0);
            gridOffsetX_mm += prevW + currentDeduction;
          }
          let gridOffsetY_mm = 0;
          for (let j = 0; j < modIdxY; j++) {
            let prevH = netH * (totalH > 0 ? rowSizes[j] / totalH : 0);
            gridOffsetY_mm += prevH + currentDeduction;
          }
          newMod.manualOffsetX = Math.round(gridOffsetX_mm);
          newMod.manualOffsetY = Math.round(gridOffsetY_mm);
        }
        return newMod;
      });
      setModules(computedModules);
    }
    setIsManualDim(nextManualState);
  };

  const handleBodySizeChange = (
    dim: "width" | "height",
    index: number,
    newValue: number,
  ) => {
    const sizes = dim === "width" ? [...colSizes] : [...rowSizes];
    const total = dim === "width" ? totalWidth : totalHeight;
    const numParts = sizes.length;
    const cProfile = aluminum.find(p => p.id === couplingProfileId);
    const currentDeduction = Number(cProfile?.thickness ?? couplingDeduction ?? 0);
    const totalDeductions = numParts > 1 ? (numParts - 1) * currentDeduction : 0;
    
    // Ensure newValue is not negative
    const safeNewValue = Math.max(0, newValue);

    const oldValue = sizes[index];
    if (isManualDim) {
      sizes[index] = safeNewValue;
      const newTotal = sizes.reduce((a, b) => a + b, 0) + totalDeductions;
      if (dim === "width") {
        setColSizes(sizes);
        setTotalWidth(newTotal);
      } else {
        setRowSizes(sizes);
        setTotalHeight(newTotal);
      }
    } else {
      const diff = safeNewValue - oldValue;
      sizes[index] = safeNewValue;
      const otherIndices = sizes.map((_, i) => i).filter((i) => i !== index);
      if (otherIndices.length > 0) {
        const othersSum = otherIndices.reduce((acc, i) => acc + sizes[i], 0);
        if (othersSum > 0) {
          otherIndices.forEach((i) => {
            const proportion = sizes[i] / othersSum;
            sizes[i] = Math.max(100, sizes[i] - diff * proportion);
          });
        } else {
          const sharedDiff = diff / otherIndices.length;
          otherIndices.forEach((i) => {
            sizes[i] = Math.max(100, sizes[i] - sharedDiff);
          });
        }
      }
      
      const netTotal = total - totalDeductions;
      const currentSum = sizes.reduce((a, b) => a + b, 0);
      const scale = netTotal / (currentSum || 1);
      const finalSizes = sizes.map((s) => Math.round(s * scale));
      if (dim === "width") setColSizes(finalSizes);
      else setRowSizes(finalSizes);
    }
  };
  const handleTotalChange = (dim: "width" | "height", newValue: number) => {
    const cProfile = aluminum.find(p => p.id === couplingProfileId);
    const currentDeduction = Number(cProfile?.thickness ?? couplingDeduction ?? 0);
    const numParts = dim === "width" ? colSizes.length : rowSizes.length;
    const totalDeductions = numParts > 1 ? (numParts - 1) * currentDeduction : 0;
    const netValue = Math.max(0, newValue - totalDeductions);

    if (dim === "width") {
      const currentSum = colSizes.reduce((a, b) => a + b, 0);
      if (currentSum > 0) {
        const ratio = netValue / currentSum;
        setColSizes(colSizes.map((s) => Math.round(s * ratio)));
      } else if (netValue > 0) {
        const parts = colSizes.length || 1;
        const base = Math.floor(netValue / parts);
        const remainder = netValue % parts;
        const newSizes = Array(parts).fill(base);
        for (let i = 0; i < remainder; i++) newSizes[i]++;
        setColSizes(newSizes);
      } else {
        setColSizes(colSizes.map(() => 0));
      }
      setTotalWidth(newValue);
    } else {
      const currentSum = rowSizes.reduce((a, b) => a + b, 0);
      if (currentSum > 0) {
        const ratio = netValue / currentSum;
        setRowSizes(rowSizes.map((s) => Math.round(s * ratio)));
      } else if (netValue > 0) {
        const parts = rowSizes.length || 1;
        const base = Math.floor(netValue / parts);
        const remainder = netValue % parts;
        const newSizes = Array(parts).fill(base);
        for (let i = 0; i < remainder; i++) newSizes[i]++;
        setRowSizes(newSizes);
      } else {
        setRowSizes(rowSizes.map(() => 0));
      }
      setTotalHeight(newValue);
    }
  };
  const clearQuoter = () => {
    setTotalWidth(1500);
    setTotalHeight(1100);
    setItemCode("");
    setCouplingProfileId("");
    setCouplingDeduction(10);
    setSelectedColorId("");
    setQuantity(1);
    setQuotingMode("Completa");
    setExtras({
      mosquitero: false,
      tapajuntas: false,
      tapajuntasSides: { top: true, bottom: true, left: true, right: true },
      tapajuntasProfileId: undefined,
      tapajuntasRecipeId: undefined,
      mirrorShape: "recto",
      frostedFilm: false,
      polishedEdge: false,
    });
    if (recipes.length > 0) {
      const defaultGlassId = glasses.length > 0 ? glasses[0].id : "";
      const firstStandard = recipes.find((r) => !isComplementaryRecipe(r)) || recipes[0];
      setModules([
        {
          id: "m-" + Date.now(),
          recipeId: firstStandard.id,
          x: 0,
          y: 0,
          isDVH: false,
          glassOuterId: defaultGlassId,
          transoms: [],
          blindPanes: [],
        },
      ]);
    }
    setColSizes([1500]);
    setRowSizes([1100]);
    
    setSelectedModuleId(null);
    setEditingModuleId(null);
    setIsManualDim(false);
    setEditingItemId(null);
  };
  useEffect(() => {
    if (!triggerAction) return;
    if (triggerAction.action === "cargar") {
      addItemToWork();
    } else if (triggerAction.action === "nuevo") {
      clearQuoter();
    } else if (triggerAction.action === "editar" && triggerAction.item) {
      const item = triggerAction.item;
      setEditingItemId(item.id);
      setTotalWidth(item.width || 1500);
      setTotalHeight(item.height || 1100);
      setItemCode(item.itemCode || "");
      setCouplingProfileId(item.couplingProfileId || "");
      setCouplingDeduction(item.composition?.couplingDeduction || 10);
      setSelectedColorId(item.colorId || "");
      setQuantity(item.quantity || 1);
      if (item.extras) setExtras(item.extras);
      if (item.composition?.modules) setModules(item.composition.modules);
      if (item.composition?.colRatios) setColSizes(item.composition.colRatios);
      if (item.composition?.rowRatios) setRowSizes(item.composition.rowRatios);
      if (item.composition?.isManualDim !== undefined)
        setIsManualDim(item.composition.isManualDim);
      if (item.glazingBeadStyle) setGlazingBeadStyle(item.glazingBeadStyle);
      setQuotingMode(item.quotingMode || "Completa");
    }
  }, [triggerAction]);
  const addItemToWork = () => {
    const treatment = treatments.find((t) => t.id === colorId);
    if (!treatment) return alert("Seleccione un acabado para cotizar.");
    let previewImage: string | undefined;
    const canvas = mainCanvasRef.current;
    if (canvas) {
      const tempCanvas = document.createElement("canvas");
      const scale = Math.min(600 / canvas.width, 600 / canvas.height);
      tempCanvas.width = canvas.width * scale;
      tempCanvas.height = canvas.height * scale;
      const tCtx = tempCanvas.getContext("2d");
      if (tCtx) {
        tCtx.fillStyle = "#ffffff";
        tCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
        tCtx.drawImage(canvas, 0, 0, tempCanvas.width, tempCanvas.height);
        previewImage = tempCanvas.toDataURL("image/jpeg", 0.5);
      }
    }
    const { finalPrice, breakdown } = calculateCompositePrice(
      {
        id: "temp",
        itemCode: itemCode || "S/C",
        width: totalWidth,
        height: totalHeight,
        colorId,
        quantity,
        composition: {
          modules: (modules || []).filter(Boolean),
          colRatios: [...colSizes],
          rowRatios: [...rowSizes],
          couplingDeduction: Number(couplingDeduction || 0),
          isManualDim: isManualDim,
        },
        couplingProfileId,
        extras: { ...extras },
        calculatedCost: 0,
        quotingMode,
      },
      recipes,
      aluminum,
      config,
      treatment,
      glasses,
      accessories,
      dvhInputs,
      blindPanels,
      glazingBeadStyle,
    );
    const tempItem: QuoteItem = {
      id: editingItemId || Date.now().toString(),
      itemCode: itemCode || `POS#${currentWorkItems.length + 1}`,
      width: totalWidth,
      height: totalHeight,
      colorId,
      quantity,
      composition: {
        modules: JSON.parse(JSON.stringify((modules || []).filter(Boolean))),
        colRatios: [...colSizes],
        rowRatios: [...rowSizes],
        couplingDeduction: Number(couplingDeduction || 0),
        isManualDim: isManualDim,
      },
      couplingProfileId,
      extras: { ...extras },
      calculatedCost: Math.round(finalPrice),
      previewImage,
      breakdown,
      glazingBeadStyle,
      quotingMode,
    };
    if (editingItemId) {
      setCurrentWorkItems(
        currentWorkItems.map((w) => (w.id === editingItemId ? tempItem : w)),
      );
      setEditingItemId(null);
    } else {
      setCurrentWorkItems([...currentWorkItems, tempItem]);
    }
    if (onUpdateActiveItem) onUpdateActiveItem(tempItem); // Autoincremento inteligente de código (V1 -> V2, P-01 -> P-02) // Solo incrementar automáticamente si es uno nuevo
    if (!editingItemId) {
      const match = (itemCode || "").match(/^([a-zA-Z]+[-_\s]*)(\d+)$/);
      if (match) {
        const prefix = match[1];
        const numStr = match[2];
        const num = parseInt(numStr);
        const nextNum = num + 1; // Preservar ceros a la izquierda si existen (ej: 01 -> 02)
        const nextNumStr =
          numStr.length > 1 && numStr.startsWith("0")
            ? nextNum.toString().padStart(numStr.length, "0")
            : nextNum.toString();
        setItemCode(`${prefix}${nextNumStr}`);
      } else {
        setItemCode("");
      }
    } else {
      /* opcional */
      setItemCode("");
    }
  };
  useEffect(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const validModules = (modules || []).filter(
      (m) => m && typeof m.x === "number" && typeof m.y === "number",
    );
    const cProfile = couplingProfileId
      ? aluminum.find((p) => p.id === couplingProfileId)
      : null;
    const currentDeduction = Number(
      cProfile?.thickness ?? couplingDeduction ?? 0,
    );
    let maxLeftPocketMm = 0;
    let maxRightPocketMm = 0;
    validModules.forEach((m) => {
      const r = recipes.find((rc) => rc.id === m.recipeId);
      if (!m.pocketSliding?.enabled || !r) return;
      const modIdxX = m.x - bounds.minX;
      const modIdxY = m.y - bounds.minY;
      const estW = isManualDim && m.width ? m.width : Number(colSizes[modIdxX] || totalWidth);
      const estH = isManualDim && m.height ? m.height : Number(rowSizes[modIdxY] || totalHeight);
      const ps = resolvePocketSlidingSpecs(
        r,
        estW,
        estH,
        m.pocketSliding,
        aluminum,
        (m.leafAlternative || (m.isDVH ? "B" : "A")) as "A" | "B",
      );
      if (ps.leftPocketWidthMm > maxLeftPocketMm) maxLeftPocketMm = ps.leftPocketWidthMm;
      if (ps.rightPocketWidthMm > maxRightPocketMm) maxRightPocketMm = ps.rightPocketWidthMm;
    });

    const padding = 140;
    const realW =
      Math.max(totalWidth, colSizes.reduce((a, b) => a + b, 0)) +
      maxLeftPocketMm +
      maxRightPocketMm;
    const realH = Math.max(totalHeight, rowSizes.reduce((a, b) => a + b, 0));
    const pxPerMm = Math.min(
      (canvas.width - padding * 2) / (realW || 1),
      (canvas.height - padding * 2) / (realH || 1),
    );
    
    // Safety guard: if pxPerMm is too small, it will cause infinite loops in mesh drawing
    const safePxPerMm = Math.max(pxPerMm, 0.001);
    
    const startX =
      (canvas.width - (totalWidth + maxLeftPocketMm + maxRightPocketMm) * safePxPerMm) / 2 +
      maxLeftPocketMm * safePxPerMm;
    const startY = (canvas.height - totalHeight * safePxPerMm) / 2;
    const aluColor =
      treatments.find((t) => t.id === colorId)?.hexColor || "#334155";
    const firstRecipe = recipes.find((r) => r.id === validModules[0]?.recipeId);
    const { profile: tjProfile } = resolveSelectedTapajuntasProfile(
      extras,
      firstRecipe,
      recipes,
      aluminum,
    );
    const tjSizePx = Number(tjProfile?.thickness || 40) * safePxPerMm; // 1. Recolección de segmentos de contorno real
    const perimeterSegments: Segment[] = []; // Calculamos los límites absolutos del conjunto para identificar los extremos globales
    let assemblyMinX = Infinity,
      assemblyMaxX = -Infinity,
      assemblyMinY = Infinity,
      assemblyMaxY = -Infinity;
    const preparedModules = validModules.map((mod) => {
      const modIdxX = mod.x - bounds.minX;
      const modIdxY = mod.y - bounds.minY;
      const numCols = colSizes.length;
      const numRows = rowSizes.length;
      const totalW = colSizes.reduce((a, b) => a + b, 0);
      const totalH = rowSizes.reduce((a, b) => a + b, 0);
      
      const netW = totalW - (numCols > 1 ? (numCols - 1) * currentDeduction : 0);
      const netH = totalH - (numRows > 1 ? (numRows - 1) * currentDeduction : 0);

      const ratioW = totalW > 0 ? (colSizes[modIdxX] || 0) / totalW : 0;
      const ratioH = totalH > 0 ? (rowSizes[modIdxY] || 0) / totalH : 0;

      let modW =
        isManualDim && mod.width && mod.height
          ? mod.width
          : netW * ratioW;
      let modH =
        isManualDim && mod.width && mod.height
          ? mod.height
          : netH * ratioH;
          
      let trueOffsetX_mm = 0;
      let trueOffsetY_mm = 0;
      
      let gridOffsetX_mm = 0;
      for (let i = 0; i < modIdxX; i++) {
        let prevW = netW * (totalW > 0 ? colSizes[i] / totalW : 0);
        gridOffsetX_mm += prevW + currentDeduction;
      }
      let gridOffsetY_mm = 0;
      for (let j = 0; j < modIdxY; j++) {
        let prevH = netH * (totalH > 0 ? rowSizes[j] / totalH : 0);
        gridOffsetY_mm += prevH + currentDeduction;
      }

      if (isManualDim && mod.manualOffsetX !== undefined) {
        trueOffsetX_mm = mod.manualOffsetX;
      } else {
        trueOffsetX_mm = gridOffsetX_mm;
      }
      
      if (isManualDim && mod.manualOffsetY !== undefined) {
        trueOffsetY_mm = mod.manualOffsetY;
      } else {
        trueOffsetY_mm = gridOffsetY_mm;
      }

      const mX = startX + (trueOffsetX_mm) * safePxPerMm;
      const mY = startY + (trueOffsetY_mm) * safePxPerMm;
      const mW = modW * safePxPerMm;
      const mH = modH * safePxPerMm;
      assemblyMinX = Math.min(assemblyMinX, mX);
      assemblyMaxX = Math.max(assemblyMaxX, mX + mW);
      assemblyMinY = Math.min(assemblyMinY, mY);
      assemblyMaxY = Math.max(assemblyMaxY, mY + mH);
      return { mod, mX, mY, mW, mH };
    });
    moduleBoxesRef.current = preparedModules.map(pm => ({
      id: pm.mod.id,
      x: pm.mX,
      y: pm.mY,
      w: pm.mW,
      h: pm.mH
    }));
    preparedModules.forEach(({ mod, mX, mY, mW, mH }) => {
      const recipe = recipes.find((r) => r.id === mod.recipeId);
      if (!recipe) return; // Lógica de sustracción de intervalos para detectar partes expuestas (sin vecino)
      const subtractIntervals = (
        start: number,
        end: number,
        subtrahends: { s: number; e: number }[],
      ) => {
        let intervals = [{ s: start, e: end }];
        subtrahends.forEach((sub) => {
          let nextIntervals: { s: number; e: number }[] = [];
          intervals.forEach((curr) => {
            if (sub.e <= curr.s + 2 || sub.s >= curr.e - 2) {
              nextIntervals.push(curr);
            } else {
              if (sub.s > curr.s + 2)
                nextIntervals.push({ s: curr.s, e: sub.s });
              if (sub.e < curr.e - 2)
                nextIntervals.push({ s: sub.e, e: curr.e });
            }
          });
          intervals = nextIntervals;
        });
        return intervals;
      };
      const getNeighborOverlaps = (dx: number, dy: number) => {
        const overlaps: { s: number; e: number }[] = [];
        preparedModules.forEach((other) => {
          if (other.mod === mod) return;
          const oX = other.mX;
          const oY = other.mY;
          const oW = other.mW;
          const oH = other.mH;
          const tol = currentDeduction * safePxPerMm + 10;
          if (dx === 0 && dy === -1) {
            // Top
            if (
              Math.abs(oY + oH - mY) < tol &&
              oX < mX + mW + tol &&
              oX + oW > mX - tol
            ) {
              overlaps.push({
                s: Math.max(mX, oX),
                e: Math.min(mX + mW, oX + oW),
              });
            }
          } else if (dx === 0 && dy === 1) {
            // Bottom
            if (
              Math.abs(oY - (mY + mH)) < tol &&
              oX < mX + mW + tol &&
              oX + oW > mX - tol
            ) {
              overlaps.push({
                s: Math.max(mX, oX),
                e: Math.min(mX + mW, oX + oW),
              });
            }
          } else if (dx === -1 && dy === 0) {
            // Left
            if (
              Math.abs(oX + oW - mX) < tol &&
              oY < mY + mH + tol &&
              oY + oH > mY - tol
            ) {
              overlaps.push({
                s: Math.max(mY, oY),
                e: Math.min(mY + mH, oY + oH),
              });
            }
          } else if (dx === 1 && dy === 0) {
            // Right
            if (
              Math.abs(oX - (mX + mW)) < tol &&
              oY < mY + mH + tol &&
              oY + oH > mY - tol
            ) {
              overlaps.push({
                s: Math.max(mY, oY),
                e: Math.min(mY + mH, oY + oH),
              });
            }
          }
        });
        return overlaps;
      }; // Solo aplicamos el toggle si el segmento está en el extremo absoluto del conjunto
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

      const lhPx = isTrapezoid ? (mod.leftHeight || 0) * safePxPerMm : mH;
      const rhPx = isTrapezoid ? (mod.rightHeight || 0) * safePxPerMm : mH;
      const tlY = mY + mH - lhPx;
      const trY = mY + mH - rhPx;

      const isAtGlobalTop = Math.abs(mY - assemblyMinY) < 5;
      const isAtGlobalBottom = Math.abs(mY + mH - assemblyMaxY) < 5;
      const isAtGlobalLeft = Math.abs(mX - assemblyMinX) < 5;
      const isAtGlobalRight = Math.abs(mX + mW - assemblyMaxX) < 5;
      if (extras.tapajuntasSides.top || !isAtGlobalTop) {
        const exposed = subtractIntervals(
          mX,
          mX + mW,
          getNeighborOverlaps(0, -1),
        );
        exposed.forEach((iv) => {
          let y1, y2;
          if (isTrapezoid) {
            y1 = tlY + ((trY - tlY) / mW) * (iv.s - mX);
            y2 = tlY + ((trY - tlY) / mW) * (iv.e - mX);
          } else {
            y1 = mY;
            y2 = mY;
          }
          perimeterSegments.push({
            x1: iv.s,
            y1: y1,
            x2: iv.e,
            y2: y2,
            side: "top",
          });
        });
      }
      if (extras.tapajuntasSides.bottom || !isAtGlobalBottom) {
        const exposed = subtractIntervals(
          mX,
          mX + mW,
          getNeighborOverlaps(0, 1),
        );
        exposed.forEach((iv) =>
          perimeterSegments.push({
            x1: iv.s,
            y1: mY + mH,
            x2: iv.e,
            y2: mY + mH,
            side: "bottom",
          }),
        );
      }
      if (extras.tapajuntasSides.left || !isAtGlobalLeft) {
        const startYVal = isTrapezoid ? tlY : mY;
        const exposed = subtractIntervals(
          startYVal,
          mY + mH,
          getNeighborOverlaps(-1, 0),
        );
        exposed.forEach((iv) =>
          perimeterSegments.push({
            x1: mX,
            y1: iv.s,
            x2: mX,
            y2: iv.e,
            side: "left",
          }),
        );
      }
      if (extras.tapajuntasSides.right || !isAtGlobalRight) {
        const startYVal = isTrapezoid ? trY : mY;
        const exposed = subtractIntervals(
          startYVal,
          mY + mH,
          getNeighborOverlaps(1, 0),
        );
        exposed.forEach((iv) =>
          perimeterSegments.push({
            x1: mX + mW,
            y1: iv.s,
            x2: mX + mW,
            y2: iv.e,
            side: "right",
          }),
        );
      }
      drawDetailedOpening(
        ctx,
        mX,
        mY,
        mW,
        mH,
        recipe,
        mod.isDVH,
        aluColor,
        extras,
        safePxPerMm,
        mod.transoms,
        mod.blindPanes,
        mod.blindPaneIds || {},
        blindPanels,
        aluminum,
        false,
        mod.handrailProfileId,
        mod.hand,
        mod.leafWidths,
        mod.leftHeight,
        mod.rightHeight,
        mod.cols || 1,
        mod.rows || 1,
        mod.mullions || [],
        mod.pocketSliding,
      );
      
      // Draw Engineering Button indicator on Canvas
      if (mod.id === hoveredModuleId) {
        ctx.save();
        const s = 120; // 120px in 2400x1800 canvas space
        const cenX = mX + mW / 2;
        const cenY = mY + mH / 2;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(cenX - s/2, cenY - s/2, s, s, 20);
        } else {
          ctx.rect(cenX - s/2, cenY - s/2, s, s);
        }
        ctx.fillStyle = "rgba(2, 132, 199, 0.85)";
        ctx.shadowColor = "rgba(0,0,0,0.3)";
        ctx.shadowBlur = 20;
        ctx.fill();
        ctx.font = "60px sans-serif";
        ctx.fillStyle = "white";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("⚙", cenX, cenY + 4);
        ctx.font = "bold 16px sans-serif";
        ctx.fillText("INGENIERÍA", cenX, cenY + 40);
        ctx.restore();
      }
    });
    if (extras.tapajuntas) {
      renderAdaptiveTJ(ctx, perimeterSegments, tjSizePx, aluColor);
    }
  }, [
    totalWidth,
    totalHeight,
    modules,
    colSizes,
    rowSizes,
    bounds,
    extras,
    colorId,
    treatments,
    recipes,
    couplingDeduction,
    couplingProfileId,
    blindPanels,
    aluminum,
    isManualDim,
    hoveredModuleId,
  ]);
  const currentModForEdit = (modules || []).find(
    (m) => m && m.id === editingModuleId,
  );
  const toggleTJSide = (side: keyof QuoteItem["extras"]["tapajuntasSides"]) => {
    setExtras({
      ...extras,
      tapajuntasSides: {
        ...extras.tapajuntasSides,
        [side]: !extras.tapajuntasSides[side],
      },
    });
  };
  const centerTransomsForModule = (modId: string) => {
    setModules((prev) =>
      prev.map((m) => {
        if (m.id !== modId || !m.transoms || m.transoms.length === 0) return m;
        const modIdxY = m.y - bounds.minY;
        const modH =
          isManualDim && m.height ? m.height : Number(rowSizes[modIdxY] || 0);
        const parts = m.transoms.length + 1;
        const step = modH / parts;
        const newTransoms = m.transoms.map((t, idx) => ({
          ...t,
          height: Math.round(step * (idx + 1)),
        }));
        return { ...m, transoms: newTransoms };
      }),
    );
  };
  const addTransomToModule = () => {
    if (!currentModForEdit) return;
    const modIdxY = currentModForEdit.y - bounds.minY;
    const modH =
      isManualDim && currentModForEdit.height
        ? currentModForEdit.height
        : Number(rowSizes[modIdxY] || 0);
    const transomRecipe = recipes.find(
      (r) => r.id === currentModForEdit.recipeId,
    );
    const updatedTransoms = [
      ...(currentModForEdit.transoms || []),
      { height: 0, profileId: transomRecipe?.defaultTransomProfileId || "" },
    ];
    const parts = updatedTransoms.length + 1;
    const step = modH / parts;
    const redistributed = updatedTransoms.map((t, idx) => ({
      ...t,
      height: Math.round(step * (idx + 1)),
    }));
    updateModule(editingModuleId!, { transoms: redistributed });
  };
  const removeTransomFromModule = (idx: number) => {
    if (!currentModForEdit) return;
    const filtered =
      currentModForEdit.transoms?.filter((_, i) => i !== idx) || [];
    const modIdxY = currentModForEdit.y - bounds.minY;
    const modH =
      isManualDim && currentModForEdit.height
        ? currentModForEdit.height
        : Number(rowSizes[modIdxY] || 0);
    const parts = filtered.length + 1;
    const step = modH / parts;
    const redistributed = filtered.map((t, tidx) => ({
      ...t,
      height: Math.round(step * (tidx + 1)),
    }));
    updateModule(editingModuleId, { transoms: redistributed });
  };

  const centerMullionsForModule = (modId: string) => {
    setModules((prev) =>
      prev.map((m) => {
        if (m.id !== modId || !m.mullions || m.mullions.length === 0) return m;
        const modIdxX = m.x - bounds.minX;
        const modW =
          isManualDim && m.width ? m.width : Number(colSizes[modIdxX] || 0);
        const parts = m.mullions.length + 1;
        const step = modW / parts;
        const newMullions = m.mullions.map((mul, idx) => ({
          ...mul,
          x: Math.round(step * (idx + 1)),
        }));
        return { ...m, mullions: newMullions };
      }),
    );
  };

  const addMullionToModule = () => {
    if (!currentModForEdit) return;
    const modIdxX = currentModForEdit.x - bounds.minX;
    const modW =
      isManualDim && currentModForEdit.width
        ? currentModForEdit.width
        : Number(colSizes[modIdxX] || 0);
    const mullionRecipe = recipes.find(
      (r) => r.id === currentModForEdit.recipeId,
    );
    const defaultMullionProfId =
      currentModForEdit.mullionProfileId ||
      currentModForEdit.transomProfileId ||
      mullionRecipe?.defaultTransomProfileId ||
      mullionRecipe?.profiles.find((p) => {
        const r = (p.role || "").toLowerCase();
        return (
          r.includes("travesaño") ||
          r.includes("travezaño") ||
          r.includes("trave") ||
          r.includes("parante") ||
          r.includes("columna") ||
          r.includes("montante")
        );
      })?.profileId ||
      "";

    const updatedMullions = [
      ...(currentModForEdit.mullions || []),
      { x: 0, profileId: defaultMullionProfId },
    ];
    const parts = updatedMullions.length + 1;
    const step = modW / parts;
    const redistributed = updatedMullions.map((m, idx) => ({
      ...m,
      x: Math.round(step * (idx + 1)),
    }));
    updateModule(editingModuleId!, { mullions: redistributed });
  };

  const removeMullionFromModule = (idx: number) => {
    if (!currentModForEdit) return;
    const filtered =
      currentModForEdit.mullions?.filter((_, i) => i !== idx) || [];
    const modIdxX = currentModForEdit.x - bounds.minX;
    const modW =
      isManualDim && currentModForEdit.width
        ? currentModForEdit.width
        : Number(colSizes[modIdxX] || 0);
    const parts = filtered.length + 1;
    const step = modW / parts;
    const redistributed = filtered.map((m, midx) => ({
      ...m,
      x: Math.round(step * (midx + 1)),
    }));
    updateModule(editingModuleId, { mullions: redistributed });
  };

  const getCombinedRecipeAccessories = useCallback((mod: MeasurementModule): RecipeAccessory[] => {
    const modRecipe = recipes.find((r) => r.id === mod.recipeId);
    const baseAccs: RecipeAccessory[] = modRecipe?.accessories
      ? modRecipe.accessories.map((a) => ({ ...a }))
      : [];

    const extraAccs: RecipeAccessory[] = [];

    // 1. DVH Complementary Recipe
    if (mod.isDVH) {
      const { accessories: dvhAccs, recipe: dvhRec } = getDVHExtras(
        recipes,
        true,
        dvhInputs,
        accessories,
        aluminum
      );
      const filteredDvhAccs = filterDVHProfiles(
        dvhAccs,
        true,
        mod.dvhCameraId,
        dvhInputs,
        accessories
      ) as RecipeAccessory[];

      filteredDvhAccs.forEach((da) => {
        extraAccs.push({
          ...da,
          label: da.label || (dvhRec?.name ? `Insumo (${dvhRec.name})` : "Insumo DVH"),
        });
      });
    }

    // 2. Any other complementary recipes active for this module
    recipes.forEach((comp) => {
      if (!comp || !isComplementaryRecipe(comp)) return;
      if (
        comp.complementCategory === "dvh" ||
        comp.activationRule?.requiresDVH ||
        comp.name.toUpperCase().includes("DVH")
      ) {
        return;
      }
      const rule = comp.activationRule;
      if (!rule) return;

      let applies = false;
      if (rule.triggerType === "always") applies = true;
      if (rule.triggerType === "glass_type" && rule.requiresDVH && mod.isDVH) applies = true;

      if (applies && comp.accessories && comp.accessories.length > 0) {
        comp.accessories.forEach((ca) => {
          extraAccs.push({
            ...ca,
            label: ca.label || comp.name,
          });
        });
      }
    });

    return [...baseAccs, ...extraAccs];
  }, [recipes, dvhInputs, accessories, aluminum]);

  const handleAccessorySubstitute = (index: number, newAccessoryId: string) => {
    if (!currentModForEdit) return;
    const combinedBase = getCombinedRecipeAccessories(currentModForEdit);
    let activeAccs: RecipeAccessory[] = [];
    if (
      currentModForEdit.overriddenAccessories &&
      currentModForEdit.overriddenAccessories.length > 0
    ) {
      activeAccs = [...currentModForEdit.overriddenAccessories];
      combinedBase.forEach((baseItem) => {
        const exists = activeAccs.some((oa) => oa.accessoryId === baseItem.accessoryId);
        if (!exists) activeAccs.push(baseItem);
      });
    } else {
      activeAccs = [...combinedBase];
    }
    if (!activeAccs[index]) return;
    activeAccs[index] = { ...activeAccs[index], accessoryId: newAccessoryId };
    updateModule(currentModForEdit.id, { overriddenAccessories: activeAccs });
  };

  const toggleAccessoryActive = (index: number) => {
    if (!currentModForEdit) return;
    const combinedBase = getCombinedRecipeAccessories(currentModForEdit);
    let activeAccs: RecipeAccessory[] = [];
    if (
      currentModForEdit.overriddenAccessories &&
      currentModForEdit.overriddenAccessories.length > 0
    ) {
      activeAccs = [...currentModForEdit.overriddenAccessories];
      combinedBase.forEach((baseItem) => {
        const exists = activeAccs.some((oa) => oa.accessoryId === baseItem.accessoryId);
        if (!exists) activeAccs.push(baseItem);
      });
    } else {
      activeAccs = [...combinedBase];
    }
    const target = activeAccs[index];
    if (!target) return;
    const willBeActive = target.isAlternative;
    if (willBeActive && target.label) {
      activeAccs.forEach((acc, i) => {
        if (acc.label === target.label && i !== index) {
          activeAccs[i] = { ...acc, isAlternative: true };
        }
      });
    }
    activeAccs[index] = { ...target, isAlternative: !target.isAlternative };
    updateModule(currentModForEdit.id, { overriddenAccessories: activeAccs });
  };
  const startDragging = useCallback(
    (e: React.MouseEvent, type: "inge" | "breakdown") => {
      if (type === "inge") {
        setIsDragging(true);
        dragOffset.current = {
          x: e.clientX - modalPos.x,
          y: e.clientY - modalPos.y,
        };
      } else {
        setIsDraggingBreakdown(true);
        breakdownDragOffset.current = {
          x: e.clientX - breakdownModalPos.x,
          y: e.clientY - breakdownModalPos.y,
        };
      }
    },
    [modalPos, breakdownModalPos],
  );
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        setModalPos({
          x: e.clientX - dragOffset.current.x,
          y: e.clientY - dragOffset.current.y,
        });
      }
      if (isDraggingBreakdown) {
        setBreakdownModalPos({
          x: e.clientX - breakdownDragOffset.current.x,
          y: e.clientY - breakdownModalPos.y,
        });
      }
    };
    const handleMouseUp = () => {
      setIsDragging(false);
      setIsDraggingBreakdown(false);
    };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, isDraggingBreakdown]);
  const hasDynamicBeads = useMemo(() => {
    const rId = modules[0]?.recipeId;
    if (!rId) return false;
    const r = recipes.find((x) => x.id === rId);
    return r?.profiles.some(
      (p) => p.glazingBeadOptions && p.glazingBeadOptions.length > 0,
    );
  }, [modules, recipes]);
  const hasBaranda = useMemo(() => {
    return modules.some((m) => {
      const r = recipes.find((rec) => rec.id === m.recipeId);
      return (
        r?.type === "Baranda" ||
        r?.visualType?.toLowerCase().includes("baranda") ||
        r?.name?.toLowerCase().includes("baranda")
      );
    });
  }, [modules, recipes]);
  const hasMampara = useMemo(() => {
    return modules.some((m) => {
      const r = recipes.find((rec) => rec.id === m.recipeId);
      return (
        r?.type === "Mampara" ||
        r?.visualType?.toLowerCase().includes("mampara") ||
        r?.name?.toLowerCase().includes("mampara")
      );
    });
  }, [modules, recipes]);
  const filteredSlats = useMemo(() => {
    return aluminum.filter(
      (a) =>
        (a.code || "")
          .toLowerCase()
          .includes((slatSearch || "").toLowerCase()) ||
        (a.detail || "")
          .toLowerCase()
          .includes((slatSearch || "").toLowerCase()),
    );
  }, [aluminum, slatSearch]);
  return (
    <div className="grid grid-cols-12 gap-4 lg:gap-6 h-full">
      <div className="col-span-12 lg:col-span-4 xl:col-span-3 space-y-4 order-2 lg:order-1">
        <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm space-y-3 h-fit overflow-y-auto max-h-[88vh] custom-scrollbar transition-colors">
          <h3 className="text-[10px] font-black uppercase text-sky-600 flex items-center gap-3 border-b border-slate-50 pb-2 tracking-[0.2em]">
            <Maximize size={16} /> Parámetros de Conjunto
          </h3>
          <div className="space-y-0.5">
            <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-2">
              <Hash size={12} className="text-sky-500" /> Código de Abertura
              (V1, P1...)
            </label>
            <input
              type="text"
              className="w-full bg-sky-50/50 h-8 px-2 rounded-lg border border-sky-100 font-black text-sky-600 text-xs focus:border-sky-500 transition-all outline-none uppercase"
              placeholder="Ej: V1-ESTAR"
              value={itemCode}
              onChange={(e) => setItemCode(e.target.value)}
            />
          </div>
          {/* Selector de Estilo de Contravidrio (Solo si aplica) */}
          {hasDynamicBeads && (
            <div className="bg-sky-50/50 p-2 rounded-xl border border-sky-100 animate-in slide-in-from-top-2 space-y-1">
              <label className="text-[9px] font-black uppercase text-sky-600 tracking-widest flex items-center gap-2">
                <Settings size={12} /> Estilo de Contravidrio
              </label>
              <div className="flex bg-white p-0.5 rounded-lg border border-slate-200 shadow-sm">
                <button
                  onClick={() => setGlazingBeadStyle("Recto")}
                  className={`flex-1 py-1 rounded-md text-[10px] font-black uppercase transition-all flex items-center justify-center gap-2 ${glazingBeadStyle === "Recto" ? "bg-sky-600 text-white shadow-md" : "text-slate-400 hover:text-sky-600 hover:bg-slate-50 "}`}
                >
                  Recto
                </button>
                <button
                  onClick={() => setGlazingBeadStyle("Curvo")}
                  className={`flex-1 py-1 rounded-md text-[10px] font-black uppercase transition-all flex items-center justify-center gap-2 ${glazingBeadStyle === "Curvo" ? "bg-sky-600 text-white shadow-md" : "text-slate-400 hover:text-sky-600 hover:bg-slate-50 "}`}
                >
                  Curvo
                </button>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-0.5">
              <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-2">
                <Lock size={10} className="text-sky-400" /> Ancho Total
              </label>
              <input
                type="text"
                inputMode="numeric"
                className="w-full bg-slate-50 h-8 px-2 rounded-lg border border-slate-200 font-mono font-black text-slate-800 text-xs focus:border-sky-500 transition-all outline-none shadow-inner"
                value={totalWidth === 0 ? "0" : totalWidth || ""}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, "");
                  handleTotalChange("width", parseInt(val) || 0);
                }}
              />
            </div>
            <div className="space-y-0.5">
              <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-2">
                <Lock size={10} className="text-sky-400" /> Alto Total
              </label>
              <input
                type="text"
                inputMode="numeric"
                className="w-full bg-slate-50 h-8 px-2 rounded-lg border border-slate-200 font-mono font-black text-slate-800 text-xs focus:border-sky-500 transition-all outline-none shadow-inner"
                value={totalHeight === 0 ? "0" : totalHeight || ""}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, "");
                  handleTotalChange("height", parseInt(val) || 0);
                }}
              />
            </div>
          </div>
          <div className="space-y-0.5">
            <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-2">
              <Layers size={10} className="text-sky-400" /> Cantidad de Unidades
            </label>
            <input
              type="number"
              min="1"
              className="w-full bg-slate-50 h-8 px-2 rounded-lg border border-slate-200 font-mono font-black text-slate-800 text-xs focus:border-sky-500 transition-all outline-none shadow-inner"
              value={quantity}
              onChange={(e) =>
                setQuantity(Math.max(1, parseInt(e.target.value) || 1))
              }
            />
          </div>

          {(hasBaranda || hasMampara) && (
            <div className="bg-amber-50/50 p-3 rounded-xl border border-amber-100 animate-in slide-in-from-top-2 space-y-3">
              <label className="text-[9px] font-black uppercase text-amber-600 tracking-widest flex items-center gap-2">
                <Wind size={12} />{" "}
                {hasBaranda ? "Configuración de Baranda" : "Configuración de Mampara"}
              </label>
              <div className="flex bg-white p-0.5 rounded-lg border border-slate-200 shadow-sm">
                <button
                  onClick={() => updateAllBarandas({ handrailType: "recta" })}
                  className={`flex-1 py-1 rounded-md text-[10px] font-black uppercase transition-all flex items-center justify-center gap-2 ${modules.every((m) => m.handrailType !== "inclinada") ? "bg-amber-600 text-white shadow-md" : "text-slate-400 hover:text-amber-600 hover:bg-slate-50 "}`}
                >
                  Recta
                </button>
                <button
                  onClick={() =>
                    updateAllBarandas({ handrailType: "inclinada" })
                  }
                  className={`flex-1 py-1 rounded-md text-[10px] font-black uppercase transition-all flex items-center justify-center gap-2 ${modules.some((m) => m.handrailType === "inclinada") ? "bg-amber-600 text-white shadow-md" : "text-slate-400 hover:text-amber-600 hover:bg-slate-50 "}`}
                >
                  Inclinada
                </button>
              </div>
              {modules.some((m) => m.handrailType === "inclinada") && (
                <p className="text-[9px] font-bold text-amber-700 bg-amber-100/70 px-2 py-1 rounded-md">
                  +1000 mm en ancho de vidrio por desperdicio (en valor y pedidos)
                </p>
              )}
              {hasBaranda && (
                <>
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[9px] font-black uppercase text-slate-500 tracking-widest">
                      Incluir Pasamano
                    </span>
                    <button
                      onClick={() => {
                        const hasAnyHandrail = modules.some(
                          (m) => !!m.handrailProfileId,
                        );
                        if (hasAnyHandrail) {
                          updateAllBarandas({ handrailProfileId: undefined });
                        } else {
                          setIsGlobalHandrailSelection(true);
                          setShowHandrailSelector(true);
                        }
                      }}
                      className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors focus:outline-none ${modules.some((m) => !!m.handrailProfileId) ? "bg-amber-600" : "bg-slate-200 "}`}
                    >
                      <span
                        className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${modules.some((m) => !!m.handrailProfileId) ? "translate-x-6" : "translate-x-1"}`}
                      />
                    </button>
                  </div>
                  {modules.some((m) => !!m.handrailProfileId) && (
                    <button
                      onClick={() => {
                        setIsGlobalHandrailSelection(true);
                        setShowHandrailSelector(true);
                      }}
                      className="w-full bg-white border border-amber-200 p-2 rounded-lg text-[8px] font-black text-amber-600 uppercase tracking-widest hover:bg-amber-50 transition-all flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <Wind size={12} />
                        <span>
                          {aluminum.find(
                            (a) =>
                              a.id ===
                              modules.find((m) => !!m.handrailProfileId)
                                ?.handrailProfileId,
                          )?.code || "Seleccionar Perfil"}
                        </span>
                      </div>
                      <ChevronRight size={12} />
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {liveBreakdown && (
            <button
              onClick={() => {
                setShowBreakdownModal(true);
                setBreakdownModalPos({ x: 0, y: 0 });
              }}
              className="w-full bg-slate-900 rounded-xl p-2.5 group hover:bg-sky-600 transition-all text-left shadow-xl border border-slate-800/50 flex flex-col gap-0.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[8px] font-black uppercase tracking-[0.2em] text-sky-400 group-hover:text-white flex items-center gap-2">
                  <DollarSign size={12} /> Cotización Técnica
                </span>
                <TrendingUp
                  size={14}
                  className="text-sky-500 group-hover:text-white"
                />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-lg font-mono font-black text-white leading-none tracking-tighter">
                  $
                  {Math.round(
                    (liveBreakdown.materialCost +
                      liveBreakdown.laborCost +
                      (liveBreakdown.handrailExtraCost || 0) +
                      (liveBreakdown.mamparaExtraCost || 0)) *
                      quantity,
                  ).toLocaleString()}
                </span>
                <span className="text-[8px] font-bold text-slate-500 group-hover:text-sky-200 uppercase tracking-tighter italic">
                  Ver Análisis
                </span>
              </div>
            </button>
          )}
          <div className="space-y-0.5 pt-2 border-t border-slate-100 ">
            <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest block px-1">
              Terminación Superficial
            </label>
            <select
              className="w-full bg-slate-50 h-8 px-2 rounded-lg border border-slate-200 text-[10px] font-black uppercase outline-none focus:border-sky-500 transition-all shadow-inner"
              value={colorId}
              onChange={(e) => setSelectedColorId(e.target.value)}
            >
              <option value="">(SELECCIONE ACABADO)</option>
              {[...treatments].sort((a,b)=>(a.name||"").localeCompare(b.name||"")).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1 pt-2 border-t border-sky-100/50 bg-sky-50/30 p-2 rounded-lg">
            <h4 className="text-[9px] font-black text-sky-900 uppercase tracking-widest flex items-center gap-2">
              <Settings size={12} /> Ingeniería de Extras
            </h4>
            <div className="space-y-1">
              <div
                className="flex items-center gap-2 cursor-pointer group bg-white p-1.5 rounded-lg border border-sky-100/50 shadow-sm transition-all hover:border-sky-200"
                onClick={() => {
                  if (extras.mosquitero) {
                    setExtras({ ...extras, mosquitero: false, mosquiteroRecipeId: undefined });
                  } else {
                    setShowMosquiteroModal(true);
                  }
                }}
              >
                <Bug
                  size={14}
                  className={
                    extras.mosquitero ? "text-sky-600" : "text-slate-400"
                  }
                />
                <span
                  className={`text-[9px] font-black uppercase tracking-widest flex-1 ${extras.mosquitero ? "text-sky-600 " : "text-slate-500"}`}
                >
                  Mosquitero Perimetral
                </span>
                <button
                  className={`w-9 h-5 rounded-full p-0.5 transition-all ${extras.mosquitero ? "bg-sky-600 shadow-lg shadow-sky-100 " : "bg-slate-300 "}`}
                >
                  <div
                    className={`w-4 h-4 bg-white rounded-full transition-transform ${extras.mosquitero ? "translate-x-4" : "translate-x-0"}`}
                  />
                </button>
              </div>
              <div className="space-y-1">
                <div
                  className="flex items-center gap-2 cursor-pointer group bg-white p-1.5 rounded-lg border border-sky-100/50 shadow-sm transition-all hover:border-sky-200"
                  onClick={() => {
                    if (extras.tapajuntas) {
                      setExtras({
                        ...extras,
                        tapajuntas: false,
                        tapajuntasProfileId: undefined,
                        tapajuntasRecipeId: undefined,
                      });
                    } else {
                      setShowTapajuntasModal(true);
                    }
                  }}
                >
                  <Frame
                    size={14}
                    className={
                      extras.tapajuntas ? "text-sky-600" : "text-slate-400"
                    }
                  />
                  <span
                    className={`text-[9px] font-black uppercase tracking-widest flex-1 ${extras.tapajuntas ? "text-sky-600 " : "text-slate-500"}`}
                  >
                    Sistema de Tapajuntas
                  </span>
                  <button
                    type="button"
                    className={`w-9 h-5 rounded-full p-0.5 transition-all ${extras.tapajuntas ? "bg-sky-600 shadow-lg shadow-sky-100 " : "bg-slate-300 "}`}
                  >
                    <div
                      className={`w-4 h-4 bg-white rounded-full transition-transform ${extras.tapajuntas ? "translate-x-4" : "translate-x-0"}`}
                    />
                  </button>
                </div>
                {extras.tapajuntas && (
                  <div className="space-y-1.5 mt-0.5 animate-in fade-in slide-in-from-top-1">
                    <div className="flex items-center justify-between gap-2 bg-sky-50/80 border border-sky-100 rounded-lg px-2 py-1">
                      <div className="flex items-center gap-2 min-w-0">
                        {activeTapajuntasResolution.profile && (
                          <ProfileImageThumb
                            code={activeTapajuntasResolution.profile.code}
                            userId={userId}
                            eager
                            className="w-8 h-8 rounded-md bg-white border border-sky-200 p-0.5 shrink-0 flex items-center justify-center overflow-hidden"
                            fallback={
                              <span className="text-[8px] font-black text-sky-700">
                                {activeTapajuntasResolution.profile.code}
                              </span>
                            }
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-[9px] font-black text-sky-900 uppercase truncate">
                            {activeTapajuntasResolution.profile
                              ? `${activeTapajuntasResolution.profile.code} • ${activeTapajuntasResolution.profile.detail}`
                              : "Sin perfil suplementario asignado"}
                          </p>
                          {activeTapajuntasResolution.recipe && (
                            <p className="text-[8px] font-bold text-sky-600 uppercase truncate">
                              {activeTapajuntasResolution.recipe.line} •{" "}
                              {getTapajuntasRecipeDisplayName(
                                activeTapajuntasResolution.recipe,
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowTapajuntasModal(true)}
                        className="shrink-0 px-2 py-1 rounded-md bg-white border border-sky-200 text-[8px] font-black uppercase text-sky-700 hover:bg-sky-600 hover:text-white transition-colors"
                      >
                        Cambiar
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {["top", "bottom", "left", "right"].map((side) => (
                        <button
                          key={side}
                          type="button"
                          onClick={() => toggleTJSide(side as any)}
                          className={`py-1 rounded-lg text-[8px] font-black uppercase border-2 transition-all ${extras.tapajuntasSides[side as keyof typeof extras.tapajuntasSides] ? "bg-sky-600 border-sky-700 text-white shadow-md" : "bg-white border-slate-100 text-slate-400 hover:border-sky-200"}`}
                        >
                          {side.substring(0, 3)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              
              {modules.some(m => {
                const r = recipes.find(rec => rec.id === m.recipeId);
                return r?.id === "vidrio_solo" || 
                       r?.name?.toLowerCase().includes("espejo") || 
                       r?.name?.toLowerCase().includes("vidrio") || 
                       r?.visualType?.toLowerCase() === "vidrio_solo";
              }) && (
                <div
                  className="flex flex-col gap-1.5 bg-white p-1.5 rounded-lg border border-purple-100/50 shadow-sm transition-all hover:border-purple-200"
                >
                  <div className="flex items-center gap-2 cursor-pointer group" onClick={() => setExtras({ ...extras, mirrorShape: extras.mirrorShape === "redondo" ? "recto" : "redondo" })}>
                    <Maximize2 size={14} className={extras.mirrorShape === "redondo" ? "text-purple-600" : "text-slate-400"} />
                    <span className={`text-[9px] font-black uppercase tracking-widest flex-1 ${extras.mirrorShape === "redondo" ? "text-purple-600 " : "text-slate-500"}`}>
                      Forma: {extras.mirrorShape === "redondo" ? "Redondo" : "Recto"}
                    </span>
                    <button className={`w-9 h-5 rounded-full p-0.5 transition-all ${extras.mirrorShape === "redondo" ? "bg-purple-600 shadow-lg shadow-purple-100 " : "bg-slate-300 "}`}>
                      <div className={`w-4 h-4 bg-white rounded-full transition-transform ${extras.mirrorShape === "redondo" ? "translate-x-4" : "translate-x-0"}`} />
                    </button>
                  </div>
                  {extras.mirrorShape === "redondo" && (
                    <p className="text-[7.5px] font-bold text-slate-400 leading-tight uppercase tracking-wider pl-6">
                      * Suma 100mm (solo p/precio)
                    </p>
                  )}
                </div>
              )}

              {/* Opción Lámina Esmerilada para Línea Vidrio / Vidrio */}
              {modules.some(m => {
                const r = recipes.find(rec => rec.id === m.recipeId);
                return (r?.line || "").toUpperCase().includes("VIDRIO") ||
                       r?.id === "vidrio_solo" || 
                       r?.name?.toLowerCase().includes("vidrio") || 
                       r?.visualType?.toLowerCase() === "vidrio_solo";
              }) && (
                <div
                  className="flex flex-col gap-1.5 bg-white p-1.5 rounded-lg border border-cyan-100/60 shadow-sm transition-all hover:border-cyan-300"
                >
                  <div
                    className="flex items-center gap-2 cursor-pointer group"
                    onClick={() =>
                      setExtras({ ...extras, frostedFilm: !extras.frostedFilm })
                    }
                  >
                    <Layers
                      size={14}
                      className={
                        extras.frostedFilm ? "text-cyan-600" : "text-slate-400"
                      }
                    />
                    <span
                      className={`text-[9px] font-black uppercase tracking-widest flex-1 ${
                        extras.frostedFilm ? "text-cyan-600 font-black" : "text-slate-500"
                      }`}
                    >
                      Lámina Esmerilada
                    </span>
                    <button
                      type="button"
                      className={`w-9 h-5 rounded-full p-0.5 transition-all ${
                        extras.frostedFilm
                          ? "bg-cyan-600 shadow-lg shadow-cyan-100"
                          : "bg-slate-300"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 bg-white rounded-full transition-transform ${
                          extras.frostedFilm ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                  {extras.frostedFilm && (
                    <p className="text-[7.5px] font-bold text-cyan-600 leading-tight uppercase tracking-wider pl-6">
                      * Con Lámina Esmerilada (${config.frostedFilmPricePerM2 ?? 25}/m²)
                    </p>
                  )}
                </div>
              )}

              {/* Opción Borde Pulido para Línea Vidrio y Espejo */}
              {modules.some(m => {
                const r = recipes.find(rec => rec.id === m.recipeId);
                const line = (r?.line || "").toUpperCase();
                const name = (r?.name || "").toLowerCase();
                return line.includes("VIDRIO") ||
                       line.includes("ESPEJO") ||
                       r?.id === "vidrio_solo" || 
                       name.includes("vidrio") || 
                       name.includes("espejo") || 
                       r?.visualType?.toLowerCase() === "vidrio_solo";
              }) && (
                <div
                  className="flex flex-col gap-1.5 bg-white p-1.5 rounded-lg border border-amber-100/60 shadow-sm transition-all hover:border-amber-300"
                >
                  <div
                    className="flex items-center gap-2 cursor-pointer group"
                    onClick={() =>
                      setExtras({ ...extras, polishedEdge: !extras.polishedEdge })
                    }
                  >
                    <Scissors
                      size={14}
                      className={
                        extras.polishedEdge ? "text-amber-600" : "text-slate-400"
                      }
                    />
                    <span
                      className={`text-[9px] font-black uppercase tracking-widest flex-1 ${
                        extras.polishedEdge ? "text-amber-600 font-black" : "text-slate-500"
                      }`}
                    >
                      Borde Pulido
                    </span>
                    <button
                      type="button"
                      className={`w-9 h-5 rounded-full p-0.5 transition-all ${
                        extras.polishedEdge
                          ? "bg-amber-600 shadow-lg shadow-amber-100"
                          : "bg-slate-300"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 bg-white rounded-full transition-transform ${
                          extras.polishedEdge ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                  {extras.polishedEdge && (
                    <p className="text-[7.5px] font-bold text-amber-600 leading-tight uppercase tracking-wider pl-6">
                      * Con Borde Pulido (${config.polishedEdgePricePerMeter ?? 10}/ml)
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="space-y-2 pt-2 border-t border-slate-100 ">
            <div className="flex items-center justify-between px-1">
              <h4 className="text-[9px] font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                <Grid3X3 size={12} /> Estructura del Conjunto
              </h4>
              <button
                onClick={handleToggleManualMode}
                className={`flex items-center gap-2 p-1 rounded-lg border-2 transition-all ${isManualDim ? "bg-amber-600 border-amber-700 text-white shadow-md" : "bg-slate-50 border-slate-200 text-slate-400"}`}
                title={
                  isManualDim
                    ? "Modo Manual: Las partes definen el total"
                    : "Modo Proporcional: El total define las partes"
                }
              >
                {isManualDim ? <Unlock size={12} /> : <LinkIcon size={12} />}
                <span className="text-[8px] font-black uppercase">
                  {isManualDim ? "Manual" : "Propor."}
                </span>
              </button>
            </div>
            <div className="px-1 space-y-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Columns size={16} className="text-sky-600" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-600 ">
                      Medidas de Ancho
                    </span>
                  </div>
                  <div className="flex items-center gap-3 bg-slate-100 p-1 rounded-full shadow-inner border border-slate-200 ">
                    <button
                      onClick={removeColumn}
                      className="w-6 h-6 rounded-full bg-white flex items-center justify-center text-slate-400 hover:text-red-500 shadow-sm transition-all active:scale-90"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="text-[10px] font-black text-sky-600 min-w-[20px] text-center">
                      {colSizes.length}
                    </span>
                    <button
                      onClick={addColumn}
                      className="w-6 h-6 rounded-full bg-white flex items-center justify-center text-slate-400 hover:text-sky-600 shadow-sm transition-all active:scale-90"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                </div>
                <div className="space-y-2 pl-7 border-l-2 border-sky-100 ">
                  {colSizes.map((size, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between group p-2 rounded-xl border transition-all ${isManualDim ? "bg-sky-50/30 border-sky-200 shadow-sm" : "bg-slate-50/50 border-transparent hover:border-sky-200"}`}
                    >
                      <div className="flex flex-col">
                        <span
                          className={`text-[7px] font-black uppercase tracking-tighter italic ${isManualDim ? "text-sky-600 " : "text-slate-400"}`}
                        >
                          Ancho C{idx + 1}
                        </span>
                        <span
                          className={`text-[6px] font-bold uppercase ${isManualDim ? "text-amber-600" : "text-sky-500"}`}
                        >
                          {isManualDim ? "Manual" : "Ajustable"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          className={`w-20 bg-white border px-2 py-1.5 rounded-lg font-mono font-black text-right text-[10px] outline-none shadow-sm transition-all ${isManualDim ? "border-amber-400 text-amber-600 focus:ring-2 ring-amber-100" : "border-slate-200 text-sky-600 focus:border-sky-500"}`}
                          value={size === 0 ? "0" : size || ""}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^0-9]/g, "");
                            handleBodySizeChange(
                              "width",
                              idx,
                              parseInt(val) || 0,
                            );
                          }}
                        />
                        <span
                          className={`text-[7px] font-black ${isManualDim ? "text-amber-500" : "text-slate-300 "}`}
                        >
                          mm
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Rows size={16} className="text-sky-600" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-600 ">
                      Medidas de Alto
                    </span>
                  </div>
                  <div className="flex items-center gap-3 bg-slate-100 p-1 rounded-full shadow-inner border border-slate-200 ">
                    <button
                      onClick={removeRow}
                      className="w-6 h-6 rounded-full bg-white flex items-center justify-center text-slate-400 hover:text-red-500 shadow-sm transition-all active:scale-90"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="text-[10px] font-black text-sky-600 min-w-[20px] text-center">
                      {rowSizes.length}
                    </span>
                    <button
                      onClick={addRow}
                      className="w-6 h-6 rounded-full bg-white flex items-center justify-center text-slate-400 hover:text-sky-600 shadow-sm transition-all active:scale-90"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                </div>
                <div className="space-y-2 pl-7 border-l-2 border-sky-100 ">
                  {rowSizes.map((size, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between group p-2 rounded-xl border transition-all ${isManualDim ? "bg-sky-50/30 border-sky-200 shadow-sm" : "bg-slate-50/50 border-transparent hover:border-sky-200"}`}
                    >
                      <div className="flex flex-col">
                        <span
                          className={`text-[7px] font-black uppercase tracking-tighter italic ${isManualDim ? "text-sky-600 " : "text-slate-400"}`}
                        >
                          Alto R{idx + 1}
                        </span>
                        <span
                          className={`text-[6px] font-bold uppercase ${isManualDim ? "text-amber-600" : "text-sky-500"}`}
                        >
                          {isManualDim ? "Manual" : "Ajustable"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          className={`w-20 bg-white border px-2 py-1.5 rounded-lg font-mono font-black text-right text-[10px] outline-none shadow-sm transition-all ${isManualDim ? "border-amber-400 text-amber-600 focus:ring-2 ring-amber-100" : "border-slate-200 text-sky-600 focus:border-sky-500"}`}
                          value={size || ""}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^0-9]/g, "");
                            handleBodySizeChange(
                              "height",
                              idx,
                              parseInt(val) || 0,
                            );
                          }}
                        />
                        <span
                          className={`text-[7px] font-black ${isManualDim ? "text-amber-500" : "text-slate-300 "}`}
                        >
                          mm
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="pt-4">
            <button
              onClick={addItemToWork}
              className={`w-full ${editingItemId ? "bg-amber-500 hover:bg-amber-600 hover:shadow-amber-200" : "bg-sky-600 hover:bg-sky-700 hover:shadow-sky-200"} text-white font-black py-5 rounded-[1.5rem] shadow-xl uppercase text-[11px] tracking-[0.2em] flex items-center justify-center gap-3 active:scale-95 transition-all`}
            >
              {editingItemId ? (
                <>
                  <Check size={18} /> Guardar Cambios
                </>
              ) : (
                <>
                  <Plus size={18} /> Cargar a Obra
                </>
              )}
            </button>
          </div>
        </div>
      </div>
      <div className="col-span-12 lg:col-span-8 xl:col-span-9 bg-white border border-slate-200 rounded-[2.5rem] shadow-sm relative overflow-hidden flex items-center justify-center min-h-[400px] lg:min-h-[600px] transition-colors order-1 lg:order-2">
        <canvas
          ref={mainCanvasRef}
          width={2400}
          height={1800}
          className="w-full h-full max-h-[60vh] lg:max-h-[88vh] object-contain p-4 lg:p-12 cursor-pointer transition-all"
          onClick={(e) => {
            const canvas = mainCanvasRef.current;
            if (!canvas) return;
            const rect = canvas.getBoundingClientRect();
            
            const styles = window.getComputedStyle(canvas);
            const pTop = parseFloat(styles.paddingTop);
            const pRight = parseFloat(styles.paddingRight);
            const pBottom = parseFloat(styles.paddingBottom);
            const pLeft = parseFloat(styles.paddingLeft);

            const contentW = rect.width - pLeft - pRight;
            const contentH = rect.height - pTop - pBottom;
            
            if (contentW <= 0 || contentH <= 0) return;
            
            const scale = Math.min(contentW / canvas.width, contentH / canvas.height);
            
            const displayedW = canvas.width * scale;
            const displayedH = canvas.height * scale;
            
            const offsetX = pLeft + (contentW - displayedW) / 2;
            const offsetY = pTop + (contentH - displayedH) / 2;
            
            const cssX = e.clientX - rect.left - offsetX;
            const cssY = e.clientY - rect.top - offsetY;
            
            const canvasX = cssX / scale;
            const canvasY = cssY / scale;
            
            for (const box of moduleBoxesRef.current) {
              if (canvasX >= box.x && canvasX <= box.x + box.w && 
                  canvasY >= box.y && canvasY <= box.y + box.h) {
                setSelectedModuleId(box.id);
                setEditingModuleId(box.id);
                setModalPos({ x: 0, y: 0 }); // reset modal pos to default
                return;
              }
            }
          }}
          onMouseMove={(e) => {
            const canvas = mainCanvasRef.current;
            if (!canvas) return;
            const rect = canvas.getBoundingClientRect();
            const styles = window.getComputedStyle(canvas);
            const pTop = parseFloat(styles.paddingTop);
            const pRight = parseFloat(styles.paddingRight);
            const pBottom = parseFloat(styles.paddingBottom);
            const pLeft = parseFloat(styles.paddingLeft);
            const contentW = rect.width - pLeft - pRight;
            const contentH = rect.height - pTop - pBottom;
            if (contentW <= 0 || contentH <= 0) return;
            const scale = Math.min(contentW / canvas.width, contentH / canvas.height);
            const displayedW = canvas.width * scale;
            const displayedH = canvas.height * scale;
            const offsetX = pLeft + (contentW - displayedW) / 2;
            const offsetY = pTop + (contentH - displayedH) / 2;
            
            const cssX = e.clientX - rect.left - offsetX;
            const cssY = e.clientY - rect.top - offsetY;
            
            const canvasX = cssX / scale;
            const canvasY = cssY / scale;
            
            let foundId: string | null = null;
            for (const box of moduleBoxesRef.current) {
              if (canvasX >= box.x && canvasX <= box.x + box.w && 
                  canvasY >= box.y && canvasY <= box.y + box.h) {
                foundId = box.id;
                break;
              }
            }
            if (foundId !== hoveredModuleId) {
              setHoveredModuleId(foundId);
            }
          }}
          onMouseLeave={() => setHoveredModuleId(null)}
        />
      </div>
      {showMosquiteroModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] p-8 shadow-2xl border-2 border-sky-100 text-center space-y-6 max-h-[80vh] overflow-y-auto">
            <div className="w-16 h-16 bg-sky-100 rounded-2xl flex items-center justify-center text-sky-600 mx-auto shadow-lg">
              <Bug size={32} />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black uppercase text-slate-800 tracking-tighter">
                Elegir Mosquitero
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase">
                Seleccione la línea de mosquitero a aplicar
              </p>
            </div>
            <div className="space-y-3">
              <button
                className="w-full text-left bg-slate-50 border-2 border-slate-200 hover:border-sky-500 p-4 rounded-2xl transition-all shadow-sm hover:bg-sky-50 group flex items-center gap-3"
                onClick={() => {
                  setExtras({ ...extras, mosquitero: true, mosquiteroRecipeId: undefined });
                  setShowMosquiteroModal(false);
                }}
              >
                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-slate-400 group-hover:text-sky-600 shadow-sm transition-colors border border-slate-100">
                  <Package size={18} />
                </div>
                <div>
                  <h4 className="text-xs font-black uppercase tracking-widest text-slate-700 group-hover:text-sky-700">
                    Estándar
                  </h4>
                  <p className="text-[9px] font-bold text-slate-500 mt-0.5 max-w-[200px]">
                    Usa perfiles y mallas de la tipología base
                  </p>
                </div>
              </button>

              {recipes
                .filter((r) => isMosquiteroRecipe(r))
                .map((r) => (
                  <button
                    key={r.id}
                    className="w-full text-left bg-slate-50 border-2 border-slate-200 hover:border-sky-500 p-4 rounded-2xl transition-all shadow-sm hover:bg-sky-50 group flex items-center gap-3"
                    onClick={() => {
                      setExtras({ ...extras, mosquitero: true, mosquiteroRecipeId: r.id });
                      setShowMosquiteroModal(false);
                    }}
                  >
                    <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-slate-400 group-hover:text-sky-600 shadow-sm transition-colors border border-slate-100">
                      <LayoutGrid size={18} />
                    </div>
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-widest text-slate-700 group-hover:text-sky-700">
                        {r.line}
                      </h4>
                      <p className="text-[9px] font-bold text-slate-500 mt-0.5 truncate">
                        {r.name}
                      </p>
                    </div>
                  </button>
                ))}
            </div>
            <button
              onClick={() => setShowMosquiteroModal(false)}
              className="w-full py-4 text-xs font-black text-slate-400 uppercase tracking-widest hover:text-slate-600 transition-colors"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {showTapajuntasModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] p-8 shadow-2xl border-2 border-sky-100 text-center space-y-6 max-h-[85vh] overflow-y-auto">
            <div className="w-16 h-16 bg-sky-100 rounded-2xl flex items-center justify-center text-sky-600 mx-auto shadow-lg">
              <Frame size={32} />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black uppercase text-slate-800 tracking-tighter">
                Elegir Tapajuntas
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wide">
                Línea de abertura:{" "}
                <span className="text-sky-700 font-black">
                  {firstOpeningRecipe?.line || "Sin línea definida"}
                </span>
                {firstOpeningRecipe?.name ? ` • ${firstOpeningRecipe.name}` : ""}
              </p>
              <p className="text-[9px] text-slate-400 font-bold uppercase">
                Filtrado exclusivo desde recetas suplementarias compatibles
              </p>
            </div>

            {compatibleTapajuntasOptions.length > 0 ? (
              <div className="space-y-3 text-left">
                {compatibleTapajuntasOptions.map((opt) => {
                  const isSelected =
                    extras.tapajuntas &&
                    extras.tapajuntasProfileId === opt.profile.id &&
                    (!extras.tapajuntasRecipeId ||
                      extras.tapajuntasRecipeId === opt.recipe.id);
                  return (
                    <button
                      key={opt.optionId}
                      type="button"
                      onClick={() => {
                        setExtras({
                          ...extras,
                          tapajuntas: true,
                          tapajuntasProfileId: opt.profile.id,
                          tapajuntasRecipeId: opt.recipe.id,
                        });
                        setShowTapajuntasModal(false);
                      }}
                      className={`w-full text-left border-2 p-4 rounded-2xl transition-all shadow-sm group flex items-center gap-3 ${
                        isSelected
                          ? "bg-sky-50 border-sky-500 ring-2 ring-sky-200"
                          : "bg-slate-50 border-slate-200 hover:border-sky-500 hover:bg-sky-50"
                      }`}
                    >
                      <div
                        className={`w-14 h-14 rounded-xl flex items-center justify-center font-black text-xs shadow-sm border shrink-0 overflow-hidden p-1 transition-colors ${
                          isSelected
                            ? "bg-white border-sky-400"
                            : "bg-white border-slate-200 group-hover:border-sky-300"
                        }`}
                      >
                        <ProfileImageThumb
                          code={opt.profile.code}
                          userId={userId}
                          eager
                          className="w-full h-full flex items-center justify-center"
                          fallback={
                            <span
                              className={`text-[11px] font-black ${
                                isSelected ? "text-sky-700" : "text-sky-700"
                              }`}
                            >
                              {opt.profile.code}
                            </span>
                          }
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase shrink-0 ${
                                isSelected
                                  ? "bg-sky-600 text-white"
                                  : "bg-sky-100 text-sky-800"
                              }`}
                            >
                              {opt.profile.code}
                            </span>
                            <h4 className="text-xs font-black uppercase tracking-wide text-slate-800 truncate">
                              {opt.profile.detail}
                            </h4>
                          </div>
                          {isSelected && (
                            <CheckCircle
                              size={16}
                              className="text-sky-600 shrink-0"
                            />
                          )}
                        </div>
                        <p className="text-[9px] font-bold text-sky-700 uppercase mt-0.5 truncate">
                          {opt.recipe.line} • {getTapajuntasRecipeDisplayName(opt.recipe)}
                        </p>
                        <p className="text-[9px] font-bold text-slate-400 uppercase mt-0.5">
                          Solape: {Number(opt.profile.thickness || 0)} mm •{" "}
                          {Number(opt.profile.weightPerMeter || 0).toFixed(3)} kg/m
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-5 text-left space-y-2">
                <p className="text-xs font-black uppercase text-amber-900">
                  No hay tapajuntas suplementarios para{" "}
                  {firstOpeningRecipe?.line || "esta línea"}
                </p>
                <p className="text-[11px] font-semibold text-amber-800 leading-relaxed">
                  Los tapajuntas dentro de las recetas base no se tienen en cuenta. Para habilitar uno aquí, ve a{" "}
                  <span className="font-black">
                    Recetas / Sistemas → Nueva Complementaria → Contramarco / Tapajuntas Perimetral
                  </span>{" "}
                  y asigna la línea correspondiente (por ej.{" "}
                  <span className="font-black">
                    {firstOpeningRecipe?.line || "Aluar / Hydro"}
                  </span>
                  ).
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowTapajuntasModal(false)}
              className="w-full py-4 text-xs font-black text-slate-400 uppercase tracking-widest hover:text-slate-600 transition-colors"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {showCouplingModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] p-8 shadow-2xl border-2 border-sky-100 text-center space-y-6">
            <div className="w-16 h-16 bg-sky-100 rounded-2xl flex items-center justify-center text-sky-600 mx-auto shadow-lg">
              <Link2 size={32} />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black uppercase text-slate-800 tracking-tighter">
                Ingeniería de Acople
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                Seleccione el perfil de unión para el conjunto
              </p>
            </div>
            <div className="space-y-4">
              <select
                className="w-full bg-slate-50 h-12 px-4 rounded-xl border border-slate-200 text-[11px] font-black uppercase outline-none focus:border-sky-500"
                value={couplingProfileId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    setCouplingProfileId("");
                    setCouplingDeduction(0);
                    return;
                  }
                  const prof = aluminum.find((p) => p.id === val);
                  if (prof) {
                    setCouplingProfileId(prof.id);
                    setCouplingDeduction(Number(prof.thickness || 0));
                  }
                }}
              >
                <option value="">(SIN ACOPLE / UNIÓN DIRECTA)</option>
                {couplingProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} - {p.detail} ({p.thickness}mm)
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={() => setShowCouplingModal(false)}
              className="w-full bg-slate-900 text-white font-black py-4 rounded-2xl uppercase text-[11px] tracking-widest shadow-xl hover:bg-sky-600 transition-all"
            >
              Aplicar y Continuar
            </button>
          </div>
        </div>
      )}
      {showBreakdownModal && liveBreakdown && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
            onClick={() => setShowBreakdownModal(false)}
          />
          <div
            style={{
              transform:
                window.innerWidth > 1024
                  ? `translate(${breakdownModalPos.x}px, ${breakdownModalPos.y}px)`
                  : "none",
              transition: isDraggingBreakdown
                ? "none"
                : "transform 0.1s ease-out",
            }}
            className="bg-white w-full lg:max-w-xl rounded-[2rem] lg:rounded-[2.5rem] p-4 lg:p-8 shadow-2xl space-y-6 border-2 border-white flex flex-col pointer-events-auto relative ring-1 ring-black/5 max-h-[90vh] overflow-y-auto"
          >
            <div
              onMouseDown={(e) => startDragging(e, "breakdown")}
              className={`flex justify-between items-center border-b border-slate-100 pb-5 select-none ${isDraggingBreakdown ? "cursor-grabbing" : "cursor-grab"} group`}
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-sky-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-sky-100">
                  <Receipt size={24} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-slate-900 font-black uppercase tracking-tighter text-xl leading-none italic">
                      Análisis Técnico
                    </h3>
                    <GripHorizontal
                      size={16}
                      className="text-slate-300 animate-pulse"
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 font-black uppercase mt-1.5 tracking-widest">
                    Desglose de Costos de Ingeniería
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowBreakdownModal(false)}
                className="text-slate-300 hover:text-red-500 transition-all p-2 hover:bg-slate-50 rounded-xl"
              >
                <X size={24} />
              </button>
            </div>
            <div className="space-y-6">
              <div className="bg-slate-50 rounded-3xl p-6 border border-slate-100 space-y-4">
                <div className="flex justify-between items-center group">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-100 flex items-center justify-center text-sky-600">
                      <Package size={14} />
                    </div>
                    <span className="text-[11px] text-slate-500 font-black uppercase tracking-tighter">
                      1. Aluminio + Acabado ({liveBreakdown.totalWeight.toFixed(2)} Kg)
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    ${Math.round(liveBreakdown.aluCost).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center group">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-100 flex items-center justify-center text-sky-600">
                      <Layers size={14} />
                    </div>
                    <span className="text-[11px] text-slate-500 font-black uppercase tracking-tighter">
                      2. Vidrio / Rellenos
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    ${Math.round(liveBreakdown.glassCost).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center group">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-100 flex items-center justify-center text-sky-600">
                      <Wind size={14} />
                    </div>
                    <span className="text-[11px] text-slate-500 font-black uppercase tracking-tighter">
                      3. Herrajes y Gomas
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    ${Math.round(liveBreakdown.accCost).toLocaleString()}
                  </span>
                </div>

                <div className="pt-4 mt-2 border-t border-slate-200 flex justify-between items-center">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-600 flex items-center justify-center text-white">
                      <Hammer size={14} />
                    </div>
                    <span className="text-[11px] text-sky-600 font-black uppercase tracking-tighter">
                      4. Mano de Obra ({config.laborPercentage}%)
                    </span>
                  </div>
                  <span className="font-mono font-black text-sky-600 text-sm">
                    ${Math.round(liveBreakdown.laborCost).toLocaleString()}
                  </span>
                </div>
                {liveBreakdown.handrailExtraCost &&
                  liveBreakdown.handrailExtraCost > 0 && (
                    <div className="pt-4 mt-2 border-t border-slate-200 flex justify-between items-center animate-in slide-in-from-top-2">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-amber-600 flex items-center justify-center text-white">
                          <TrendingUp size={14} />
                        </div>
                        <span className="text-[11px] text-amber-600 font-black uppercase tracking-tighter">
                          5. Incremento Baranda ({config.handrailExtraIncrement}
                          %)
                        </span>
                      </div>
                      <span className="font-mono font-black text-amber-600 text-sm">
                        $
                        {Math.round(
                          liveBreakdown.handrailExtraCost,
                        ).toLocaleString()}
                      </span>
                    </div>
                  )}
                {liveBreakdown.mamparaExtraCost &&
                  liveBreakdown.mamparaExtraCost > 0 && (
                    <div className="pt-4 mt-2 border-t border-slate-200 flex justify-between items-center animate-in slide-in-from-top-2">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
                          <TrendingUp size={14} />
                        </div>
                        <span className="text-[11px] text-indigo-600 font-black uppercase tracking-tighter">
                          5. Incremento Mampara ({config.mamparaExtraIncrement}
                          %)
                        </span>
                      </div>
                      <span className="font-mono font-black text-indigo-600 text-sm">
                        $
                        {Math.round(
                          liveBreakdown.mamparaExtraCost,
                        ).toLocaleString()}
                      </span>
                    </div>
                  )}
              </div>
              <div className="bg-slate-900 rounded-[2rem] p-8 text-center space-y-2 shadow-2xl relative overflow-hidden group">
                <div className="absolute inset-0 bg-sky-600/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                <span className="text-[10px] font-black text-sky-400 uppercase tracking-[0.4em] relative z-10">
                  Total Final de Ingeniería
                </span>
                <div className="text-4xl font-mono font-black text-white tracking-tighter relative z-10">
                  $
                  {Math.round(
                    (liveBreakdown.materialCost +
                      liveBreakdown.laborCost +
                      (liveBreakdown.handrailExtraCost || 0) +
                      (liveBreakdown.mamparaExtraCost || 0)) *
                      quantity,
                  ).toLocaleString()}
                </div>
                <p className="text-[9px] text-slate-400 uppercase font-bold italic pt-2 relative z-10">
                  Incluye {quantity} unidad(es) • {totalWidth}x{totalHeight} mm
                </p>
              </div>
            </div>
            <div className="pt-4 flex justify-center">
              <button
                onClick={() => setShowBreakdownModal(false)}
                className="px-10 py-4 bg-slate-100 rounded-2xl text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-sky-50 hover:text-sky-600 transition-all border border-slate-200 "
              >
                Cerrar Análisis de Costos
              </button>
            </div>
          </div>
        </div>
      )}
      {editingModuleId && currentModForEdit && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 lg:p-4">
          <div
            className="absolute inset-0 bg-slate-900/10 backdrop-blur-[1px]"
            onClick={() => setEditingModuleId(null)}
          />
          <div
            ref={modalContainerRef}
            style={{
              transform:
                window.innerWidth > 1024
                  ? `translate(${modalPos.x}px, ${modalPos.y}px)`
                  : "none",
              transition: isDragging ? "none" : "transform 0.1s ease-out",
            }}
            className="bg-white w-full lg:max-w-5xl rounded-[1.5rem] lg:rounded-[2rem] p-4 lg:p-6 shadow-2xl space-y-4 lg:space-y-6 overflow-hidden max-h-[95vh] border-2 border-white flex flex-col transition-colors pointer-events-auto relative ring-1 ring-black/5"
          >
            <div
              onMouseDown={(e) => startDragging(e, "inge")}
              className={`flex justify-between items-center border-b border-slate-100 pb-4 select-none ${isDragging ? "cursor-grabbing" : "cursor-grab"} group`}
            >
              <div className="flex items-center gap-4">
                <div className="w-11 h-11 bg-sky-600 rounded-xl flex items-center justify-center text-white shadow-lg group-hover:scale-110 transition-transform">
                  <LayoutGrid size={22} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-slate-900 font-black uppercase tracking-tighter text-lg leading-none italic">
                      {currentModForEdit.recipeId
                        ? recipes.find(
                            (r) => r.id === currentModForEdit.recipeId,
                          )?.name
                        : "Terminal de Ingeniería"}
                    </h3>
                    <GripHorizontal
                      size={16}
                      className="text-slate-300 animate-pulse"
                    />
                  </div>
                  <p className="text-[9px] text-slate-400 font-black uppercase mt-1.5 tracking-widest">
                    Módulo {currentModForEdit.id.substring(0, 8)} • Arrastre
                    para mover
                  </p>
                </div>
              </div>
              <button
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => setEditingModuleId(null)}
                className="text-slate-300 hover:text-red-500 transition-all p-2 hover:bg-slate-50 rounded-xl"
              >
                <X size={24} />
              </button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 flex-1 overflow-y-auto lg:overflow-hidden">
              {/* PANEL IZQUIERDO CON SCROLL MEJORADO PARA MODO MANUAL */}
              <div className="col-span-1 lg:col-span-5 flex flex-col gap-4 lg:overflow-y-auto custom-scrollbar lg:border-r border-slate-50 lg:pr-6 pb-4">
                {isManualDim && (
                  <div className="flex flex-col gap-4 p-5 bg-amber-50 rounded-2xl border border-amber-100 shrink-0 animate-in slide-in-from-top-2">
                    <h4 className="text-[9px] font-black text-amber-600 uppercase tracking-widest flex items-center gap-2">
                      <Maximize2 size={12} /> Medidas Individuales (Manual)
                    </h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5">
                          Ancho Módulo (mm)
                        </label>
                        <input
                          type="number"
                          className="w-full bg-white border border-slate-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-amber-500 shadow-sm"
                          value={
                            currentModForEdit.width !== undefined
                              ? currentModForEdit.width
                              : colSizes[currentModForEdit.x - bounds.minX] || ""
                          }
                          onChange={(e) =>
                            updateModule(editingModuleId, {
                              width: parseInt(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5">
                          Alto Módulo (mm)
                        </label>
                        <input
                          type="number"
                          className="w-full bg-white border border-slate-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-amber-500 shadow-sm"
                          value={
                            currentModForEdit.height !== undefined
                              ? currentModForEdit.height
                              : rowSizes[currentModForEdit.y - bounds.minY] || ""
                          }
                          onChange={(e) =>
                            updateModule(editingModuleId, {
                              height: parseInt(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5">
                          Posición X (mm)
                        </label>
                        <input
                          type="number"
                          className="w-full bg-white border border-slate-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-amber-500 shadow-sm"
                          value={currentModForEdit.manualOffsetX !== undefined ? currentModForEdit.manualOffsetX : 0}
                          onChange={(e) =>
                            updateModule(editingModuleId, {
                              manualOffsetX: parseInt(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5 cursor-help" title="0 significa desde la pared superior">
                          Posición Y (mm)
                        </label>
                        <input
                          type="number"
                          className="w-full bg-white border border-slate-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-amber-500 shadow-sm"
                          value={currentModForEdit.manualOffsetY !== undefined ? currentModForEdit.manualOffsetY : 0}
                          onChange={(e) =>
                            updateModule(editingModuleId, {
                              manualOffsetY: parseInt(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                )}
                <div className="flex flex-col gap-4 p-5 bg-slate-50 rounded-2xl border border-slate-100 shrink-0">
                  <h4 className="text-[9px] font-black text-sky-600 uppercase tracking-widest flex items-center gap-2">
                    <Tag size={12} /> Sistema y Tipología
                  </h4>
                  <div className="space-y-4">
                    <div className="space-y-1.5 pt-2 border-t border-slate-200">
                      <label className="text-[8px] font-black text-rose-500 uppercase tracking-widest ml-0.5">
                        ⚙ Modo de Presupuesto (Global)
                      </label>
                      <select
                        className="w-full bg-white border border-rose-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-rose-500 shadow-sm text-rose-700"
                        value={quotingMode}
                        onChange={(e) => setQuotingMode(e.target.value as any)}
                      >
                        <option value="Completa">Abertura Completa</option>
                        <option value="Solo Marcos">Solo Marcos (Sin Hojas ni Vidrio)</option>
                        <option value="Solo Hojas">Solo Hojas (Sin Marcos perimetrales)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5">
                        Línea Técnica
                      </label>
                      <select
                        className="w-full bg-white border border-slate-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-sky-500 shadow-sm"
                        value={recipeFilter}
                        onChange={(e) => setRecipeFilter(e.target.value)}
                      >
                        {uniqueLines.map((line) => (
                          <option key={line} value={line}>
                            {line}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5 flex-1">
                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5">
                        Tipología
                      </label>
                      <div className="flex gap-4 items-center">
                        <div className="flex-1">
                          <select
                            className="w-full bg-white border border-slate-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-sky-500 shadow-sm"
                            value={currentModForEdit.recipeId || ""}
                            onChange={(e) => {
                              const r = recipes.find(
                                (x) => x.id === e.target.value,
                              );
                              if (r) {
                                const processedAccs = ensureOneActivePerLabel(
                                  r.accessories || [],
                                );
                                updateModule(editingModuleId, {
                                  recipeId: r.id,
                                  transoms: [],
                                  overriddenAccessories: processedAccs,
                                  pocketSliding: isSlidingPocketCompatibleRecipe(r)
                                    ? currentModForEdit.pocketSliding
                                    : undefined,
                                  hand:
                                    r.type === "Puerta"
                                      ? currentModForEdit.hand || "left"
                                      : undefined,
                                });
                              }
                            }}
                          >
                            <option value="">(SELECCIONE)</option>
                            {[...standardRecipes]
                              .filter(
                                (r) =>
                                  recipeFilter === "TODOS" ||
                                  (r.line || "").toUpperCase() === recipeFilter,
                              )
                              .sort((a,b) => (a.name||"").localeCompare(b.name||""))
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                          </select>
                        </div>
                        {currentModForEdit.recipeId && (() => {
                          const r = recipes.find(x => x.id === currentModForEdit.recipeId);
                          if (!r) return null;
                          const activeAlt =
                            currentModForEdit.leafAlternative ||
                            (currentModForEdit.isDVH ? "B" : "A");
                          const priorityScore = (roleRaw?: string) => {
                            const rl = (roleRaw || "").toLowerCase();
                            if (rl.includes("marco") || rl.includes("jamba") || rl.includes("dintel") || rl.includes("umbral")) return 0;
                            if (rl.includes("hoja") || rl.includes("zocalo") || rl.includes("zócalo")) return 1;
                            return 2;
                          };
                          const mainProfile = [...(r.profiles || [])]
                            .filter((rp) => {
                              const rl = (rp.role || "").toLowerCase();
                              if (rl.includes("tapa")) return false;
                              if (rp.alternative && rp.alternative !== activeAlt) return false;
                              return true;
                            })
                            .sort((a, b) => priorityScore(a.role) - priorityScore(b.role))
                            .map((rp) => aluminum.find((a) => a.id === rp.profileId))
                            .find(Boolean);

                          return (
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="w-16 h-16 bg-white border border-slate-200 rounded-xl p-1 shrink-0 flex items-center justify-center shadow-inner overflow-hidden">
                                <RecipeIllustrationPreview visualType={r.visualType || ""} />
                              </div>
                              {mainProfile && (
                                <button
                                  type="button"
                                  onClick={() => setIsProfileImageExpanded((v) => !v)}
                                  title={`Perfil ${mainProfile.code} (tocar para ampliar)`}
                                  className={
                                    hasProfileThumb
                                      ? `${isProfileImageExpanded ? "w-28 h-28" : "w-16 h-16"} bg-white border border-slate-200 rounded-xl p-1 shrink-0 flex items-center justify-center shadow-inner overflow-hidden transition-all`
                                      : "w-px h-px opacity-0 overflow-hidden pointer-events-none shrink-0"
                                  }
                                >
                                  <ProfileImageThumb
                                    key={`${currentModForEdit.id}_${mainProfile.code}`}
                                    code={mainProfile.code}
                                    userId={userId}
                                    eager
                                    className="w-full h-full flex items-center justify-center"
                                    onHasImageChange={(has) => setHasProfileThumb(has)}
                                  />
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                    {(() => {
                      const recipe = recipes.find((r) => r.id === currentModForEdit.recipeId);
                      if (recipe?.type === "Piel de Vidrio") {
                        return (
                          <div className="space-y-4 p-5 bg-sky-50 rounded-2xl border border-sky-100 animate-in slide-in-from-top-2">
                            <h4 className="text-[9px] font-black text-sky-600 uppercase tracking-widest flex items-center gap-2">
                              <LayoutGrid size={14} /> Modulación Piel de Vidrio
                            </h4>
                            <div className="grid grid-cols-2 gap-4">
                              <div className="space-y-1.5">
                                <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5 flex items-center gap-1.5">
                                  <Columns size={10} /> Columnas (NX) {currentModForEdit.mullions && currentModForEdit.mullions.length > 0 && "- Personalizadas"}
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  disabled={currentModForEdit.mullions && currentModForEdit.mullions.length > 0}
                                  className={`w-full bg-white border border-sky-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-sky-500 shadow-sm text-sky-700 ${currentModForEdit.mullions && currentModForEdit.mullions.length > 0 ? "opacity-50 cursor-not-allowed" : ""}`}
                                  value={currentModForEdit.mullions && currentModForEdit.mullions.length > 0 ? currentModForEdit.mullions.length + 1 : currentModForEdit.cols || 1}
                                  onChange={(e) => updateModule(editingModuleId, { cols: Math.max(1, parseInt(e.target.value) || 1) })}
                                />
                              </div>
                              <div className="space-y-1.5">
                                <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5 flex items-center gap-1.5">
                                  <Rows size={10} /> Filas (NY) {currentModForEdit.transoms && currentModForEdit.transoms.length > 0 && "- Personalizadas"}
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  disabled={currentModForEdit.transoms && currentModForEdit.transoms.length > 0}
                                  className={`w-full bg-white border border-sky-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-sky-500 shadow-sm text-sky-700 ${currentModForEdit.transoms && currentModForEdit.transoms.length > 0 ? "opacity-50 cursor-not-allowed" : ""}`}
                                  value={currentModForEdit.transoms && currentModForEdit.transoms.length > 0 ? currentModForEdit.transoms.length + 1 : currentModForEdit.rows || 1}
                                  onChange={(e) => updateModule(editingModuleId, { rows: Math.max(1, parseInt(e.target.value) || 1) })}
                                />
                              </div>
                            </div>
                            
                            {(() => {
                              // Extract mullion options from the recipe's structural profiles list (specifically taking profiles loaded as Travesaño, Parante, Columna, or Montante)
                              const mullionOptionsInRecipe = (recipe.profiles || []).filter(p => {
                                const r = (p.role || "").toLowerCase();
                                return (
                                  r.includes("travesaño") ||
                                  r.includes("travezaño") ||
                                  r.includes("trave") ||
                                  r.includes("parante") ||
                                  r.includes("columna") ||
                                  r.includes("montante")
                                );
                              });

                              // Also include defaultTransomProfileId if configured in the recipe
                              if (recipe.defaultTransomProfileId && !mullionOptionsInRecipe.some(rp => rp.profileId === recipe.defaultTransomProfileId)) {
                                mullionOptionsInRecipe.push({
                                  profileId: recipe.defaultTransomProfileId,
                                  role: "Travesaño",
                                  formula: "H",
                                  cutStart: "90",
                                  cutEnd: "90",
                                  quantity: 1
                                });
                              }

                              // Extract transom options from the recipe's structural profiles list
                              const transomOptionsInRecipe = (recipe.profiles || []).filter(p => {
                                const r = (p.role || "").toLowerCase();
                                return r.includes("travesaño") || r.includes("travezaño") || r.includes("trave");
                              });
                              if (recipe.defaultTransomProfileId && !transomOptionsInRecipe.some(rp => rp.profileId === recipe.defaultTransomProfileId)) {
                                transomOptionsInRecipe.push({
                                  profileId: recipe.defaultTransomProfileId,
                                  role: "Travesaño",
                                  formula: "W",
                                  cutStart: "90",
                                  cutEnd: "90",
                                  quantity: 1
                                });
                              }

                              if (mullionOptionsInRecipe.length === 0 && transomOptionsInRecipe.length === 0) return null;

                              const defaultMullionId = currentModForEdit.mullionProfileId || currentModForEdit.transomProfileId || recipe.defaultTransomProfileId || (mullionOptionsInRecipe.length > 0 ? mullionOptionsInRecipe[0].profileId : null);
                              const defaultMullionObj = defaultMullionId ? aluminum.find(x => x.id === defaultMullionId) : null;
                              const defaultMullionLabel = defaultMullionObj ? `Por defecto (${defaultMullionObj.code})` : "Por defecto";

                              const defaultTransomId = currentModForEdit.transomProfileId || recipe.defaultTransomProfileId || (transomOptionsInRecipe.length > 0 ? transomOptionsInRecipe[0].profileId : null);
                              const defaultTransomObj = defaultTransomId ? aluminum.find(x => x.id === defaultTransomId) : null;
                              const defaultTransomLabel = defaultTransomObj ? `Por defecto (${defaultTransomObj.code})` : "Por defecto";

                              return (
                                <div className="grid grid-cols-2 gap-4 mt-4 border-t border-sky-100 pt-4">
                                  {mullionOptionsInRecipe.length > 0 && (
                                    <div className="space-y-1.5">
                                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5 flex items-center gap-1.5">
                                        <Columns size={10} /> Perfil Parante / Travesaño Vertical
                                      </label>
                                      <select
                                        className="w-full bg-white border border-sky-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-sky-500 shadow-sm text-sky-700"
                                        value={currentModForEdit.mullionProfileId || ""}
                                        onChange={(e) => updateModule(editingModuleId, { mullionProfileId: e.target.value })}
                                      >
                                        <option value="">{defaultMullionLabel}</option>
                                        {mullionOptionsInRecipe.map(rp => {
                                          const p = aluminum.find(x => x.id === rp.profileId);
                                          return p ? <option key={`mul-${rp.profileId}`} value={rp.profileId}>{p.code} - {p.detail}</option> : null;
                                        })}
                                      </select>
                                    </div>
                                  )}
                                  {transomOptionsInRecipe.length > 0 && (
                                    <div className="space-y-1.5">
                                      <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5 flex items-center gap-1.5">
                                        <Rows size={10} /> Perfil Travesaño Horiz.
                                      </label>
                                      <select
                                        className="w-full bg-white border border-sky-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-sky-500 shadow-sm text-sky-700"
                                        value={currentModForEdit.transomProfileId || ""}
                                        onChange={(e) => updateModule(editingModuleId, { transomProfileId: e.target.value })}
                                      >
                                        <option value="">{defaultTransomLabel}</option>
                                        {transomOptionsInRecipe.map(rp => {
                                          const p = aluminum.find(x => x.id === rp.profileId);
                                          return p ? <option key={`tra-${rp.profileId}`} value={rp.profileId}>{p.code} - {p.detail}</option> : null;
                                        })}
                                      </select>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        );
                      }
                      return null;
                    })()}
                    {recipes.find((r) => r.id === currentModForEdit.recipeId)
                      ?.leaves === 2 && (
                      <div className="space-y-1.5 p-4 bg-sky-50 rounded-xl border border-sky-100 ">
                        <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5">
                          Ancho de Hojas (mm)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            className="w-full bg-white border border-slate-200 h-10 px-3 rounded-lg text-[10px] font-black uppercase outline-none focus:border-sky-500 shadow-sm"
                            value={
                              currentModForEdit.leafWidths?.[0] ||
                              (currentModForEdit.width || 0) / 2
                            }
                            onChange={(e) => {
                              const newW1 = parseInt(e.target.value) || 0;
                              const totalW =
                                currentModForEdit.width ||
                                colSizes[currentModForEdit.x - bounds.minX] ||
                                0;
                              updateModule(editingModuleId, {
                                leafWidths: [
                                  newW1,
                                  Math.max(0, totalW - newW1),
                                ],
                              });
                            }}
                          />
                          <span className="text-slate-400 font-black">/</span>
                          <input
                            type="number"
                            className="w-full bg-white border border-slate-200 h-10 px-3 rounded-lg text-[10px] font-black uppercase outline-none focus:border-sky-500 shadow-sm"
                            value={
                              currentModForEdit.leafWidths?.[1] ||
                              (currentModForEdit.width || 0) / 2
                            }
                            onChange={(e) => {
                              const newW2 = parseInt(e.target.value) || 0;
                              const totalW =
                                currentModForEdit.width ||
                                colSizes[currentModForEdit.x - bounds.minX] ||
                                0;
                              updateModule(editingModuleId, {
                                leafWidths: [
                                  Math.max(0, totalW - newW2),
                                  newW2,
                                ],
                              });
                            }}
                          />
                        </div>
                      </div>
                    )}
                    {(() => {
                      const activeRec = recipes.find((r) => r.id === currentModForEdit.recipeId);
                      if (!isSlidingPocketCompatibleRecipe(activeRec)) return null;
                      const ps = currentModForEdit.pocketSliding;
                      const isActive = Boolean(ps?.enabled && (ps.leftEnabled || ps.rightEnabled));
                      const modIdxX = currentModForEdit.x - bounds.minX;
                      const modIdxY = currentModForEdit.y - bounds.minY;
                      const modW = isManualDim && currentModForEdit.width ? currentModForEdit.width : Number(colSizes[modIdxX] || totalWidth);
                      const modH = isManualDim && currentModForEdit.height ? currentModForEdit.height : Number(rowSizes[modIdxY] || totalHeight);
                      const { specs, zocaloFinalMm } = computePocketLeafPreviewMetrics(
                        activeRec,
                        modW,
                        modH,
                        ps,
                        aluminum,
                        (currentModForEdit.leafAlternative || (currentModForEdit.isDVH ? "B" : "A")) as "A" | "B",
                        currentModForEdit.isDVH,
                      );
                      return (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (!currentModForEdit.pocketSliding) {
                                updateModule(editingModuleId!, {
                                  pocketSliding: {
                                    enabled: true,
                                    leftEnabled: true,
                                    leftOverlapMm: 30,
                                    leftPocketLeaves: 1,
                                    rightEnabled: true,
                                    rightOverlapMm: 30,
                                    rightPocketLeaves: 1,
                                  },
                                });
                              }
                              setShowPocketModal(true);
                            }}
                            className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border transition-all text-left ${
                              isActive
                                ? "bg-emerald-50/70 border-emerald-200 hover:border-emerald-300"
                                : "bg-white border-slate-200 hover:border-sky-300"
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <Columns size={15} className={isActive ? "text-emerald-600" : "text-slate-500"} />
                              <div>
                                <div className="text-[10px] font-black uppercase tracking-wider text-slate-800">
                                  Corrediza en Bolsillo (Pocket)
                                </div>
                                <div className="text-[9px] font-semibold text-slate-500">
                                  {isActive
                                    ? `${specs.leftEnabled ? `Izq +${formatPocketMm(specs.leftOverlapMm)}mm` : "Izq normal"} · ${specs.rightEnabled ? `Der +${formatPocketMm(specs.rightOverlapMm)}mm` : "Der normal"} · Marco ${formatPocketMm(specs.frameExtendedW)}mm`
                                    : "Embutida en muro (1 o ambos lados)"}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`text-[9px] font-black uppercase px-2.5 py-1 rounded-lg ${
                                isActive
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {isActive ? "Activa" : "Configurar"}
                            </span>
                          </button>
                        </div>
                      );
                    })()}
                    {(() => {
                      const recipe = recipes.find((r) => r.id === currentModForEdit.recipeId);
                      if (!recipe) return null;
                      const showHandSelector = 
                        recipe.type === "Puerta" || 
                        recipe.type === "Mampara" || 
                        recipe.visualType === "mampara_fija" || 
                        recipe.visualType === "mampara_rebatir" ||
                        recipe.visualType?.includes("door");

                      if (!showHandSelector) return null;

                      return (
                        <div className="space-y-1.5">
                          <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5">
                            Mano de Apertura / Lado
                          </label>
                          <select
                            className="w-full bg-white border border-slate-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-sky-500 shadow-sm"
                            value={currentModForEdit.hand || "left"}
                            onChange={(e) =>
                              updateModule(editingModuleId, {
                                hand: e.target.value as "left" | "right",
                              })
                            }
                          >
                            <option value="left">Izquierda</option>
                            <option value="right">Derecha</option>
                          </select>
                        </div>
                      );
                    })()}
                  </div>
                {(() => {
                  const r = recipes.find((x) => x.id === currentModForEdit.recipeId);
                  const isGlass = r && (r.id === "vidrio_solo" || r.name.toLowerCase().includes("vidrio"));
                  const isPF = r && (r.type === "Paño Fijo" || r.name.toLowerCase().includes("paño fijo") || r.name.toLowerCase().includes("pf"));
                  if (!isPF && !isGlass) return null;
                  
                  const title = isGlass ? "📐 Configuración de Falsa Escuadra" : "📐 Configuración de Trapecio";
                  const desc = isGlass 
                    ? "Ingrese alturas diferentes para crear un vidrio en falsa escuadra. Si se dejan vacías, el sistema lo considerará como un vidrio rectangular normal."
                    : "Ingrese alturas diferentes para crear un paño fijo trapecial. Si se dejan vacías, el sistema lo considerará como un paño fijo normal (rectangular).";

                  return (
                    <div className="flex flex-col gap-4 p-5 bg-indigo-50/50 rounded-2xl border border-indigo-100 shrink-0 animate-in slide-in-from-top-2">
                       <h4 className="text-[9px] font-black text-indigo-600 uppercase tracking-widest flex items-center gap-2">
                        {title}
                      </h4>
                      <p className="text-[10px] text-indigo-500/80 leading-relaxed font-bold">
                        {desc}
                      </p>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5">
                            Altura Izquierda (mm)
                          </label>
                          <input
                            type="number"
                            className="w-full bg-white border border-indigo-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-indigo-500 shadow-sm text-indigo-950 font-black"
                            value={currentModForEdit.leftHeight !== undefined ? currentModForEdit.leftHeight : ""}
                            placeholder="Normal"
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : (parseInt(e.target.value) || 0);
                              updateModule(editingModuleId, {
                                leftHeight: val,
                              });
                            }}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-0.5">
                            Altura Derecha (mm)
                          </label>
                          <input
                            type="number"
                            className="w-full bg-white border border-indigo-200 h-11 px-4 rounded-xl text-[10px] font-black uppercase outline-none focus:border-indigo-500 shadow-sm text-indigo-950 font-black"
                            value={currentModForEdit.rightHeight !== undefined ? currentModForEdit.rightHeight : ""}
                            placeholder="Normal"
                            onChange={(e) => {
                              const val = e.target.value === "" ? undefined : (parseInt(e.target.value) || 0);
                              updateModule(editingModuleId, {
                                rightHeight: val,
                              });
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}
                  <div className="min-h-[160px] bg-slate-50/50 rounded-2xl p-6 border border-dashed border-slate-200 flex flex-col items-center justify-center text-center shrink-0">
                    {currentModForEdit.recipeId ? (
                      <>
                        <div className="w-16 h-16 bg-sky-600 rounded-2xl flex items-center justify-center text-white shadow-xl animate-in zoom-in">
                          <Check size={32} />
                        </div>
                        <div className="mt-4">
                          <h5 className="text-[11px] font-black uppercase text-slate-800 tracking-widest">
                            {
                              recipes.find(
                                (r) => r.id === currentModForEdit.recipeId,
                              )?.name
                            }
                          </h5>
                          <p className="text-[8px] font-bold text-sky-500 uppercase mt-1 tracking-widest">
                            SISTEMA VALIDADO
                          </p>
                        </div>
                      </>
                    ) : (
                      <div className="opacity-20 flex flex-col items-center">
                        <Settings
                          size={50}
                          className="animate-spin-slow mb-4 text-slate-400"
                        />
                        <p className="text-[8px] font-black uppercase tracking-widest">
                          Esperando Selección...
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="col-span-1 lg:col-span-7 flex flex-col gap-6 lg:overflow-y-auto custom-scrollbar pr-2">
                <div className="space-y-4">
                  <div className="flex justify-between items-center border-l-4 border-sky-600 pl-3">
                    <h4 className="text-[10px] font-black text-slate-700 uppercase tracking-widest flex items-center gap-2">
                      <Split size={14} className="rotate-90" /> Divisiones
                      Técnicas
                    </h4>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          if (activeDivisionTab === "horizontal") {
                            centerTransomsForModule(editingModuleId!);
                          } else {
                            centerMullionsForModule(editingModuleId!);
                          }
                        }}
                        className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded-lg text-[8px] font-black uppercase shadow hover:bg-slate-200 transition-all flex items-center gap-1.5"
                      >
                        Equidistar
                      </button>
                      <button
                        onClick={activeDivisionTab === "horizontal" ? addTransomToModule : addMullionToModule}
                        className="px-3 py-1.5 bg-sky-600 text-white rounded-lg text-[8px] font-black uppercase shadow hover:bg-sky-700 transition-all flex items-center gap-1.5"
                      >
                        <Plus size={12} /> Nuevo {activeDivisionTab === "horizontal" ? "Travesaño" : "Parante"}
                      </button>
                    </div>
                  </div>

                  <div className="flex gap-2 p-1 bg-slate-100 rounded-xl w-fit">
                    <button
                      onClick={() => setActiveDivisionTab("horizontal")}
                      className={`px-4 py-1.5 rounded-lg text-[8px] font-black uppercase transition-all flex items-center gap-2 ${activeDivisionTab === "horizontal" ? "bg-white text-sky-600 shadow-sm" : "text-slate-400"}`}
                    >
                      <Rows size={12} /> Horizontales (Travesaños)
                    </button>
                    <button
                      onClick={() => setActiveDivisionTab("vertical")}
                      className={`px-4 py-1.5 rounded-lg text-[8px] font-black uppercase transition-all flex items-center gap-2 ${activeDivisionTab === "vertical" ? "bg-white text-sky-600 shadow-sm" : "text-slate-400"}`}
                    >
                      <Columns size={12} /> Verticales (Parantes)
                    </button>
                  </div>

                  <div className="space-y-2">
                    {activeDivisionTab === "horizontal" ? (
                      (currentModForEdit.transoms || []).map((_, i, arr) => {
                        const idx = arr.length - 1 - i;
                        const t = arr[idx];
                        return (
                          <div
                            key={`transom-${idx}`}
                            className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-3 group/item"
                          >
                            <div className="flex-1 space-y-1">
                              <div className="flex justify-between items-center">
                                <label className="text-[7px] font-black text-slate-400 uppercase tracking-tighter ml-1">
                                  Altura desde Base (mm)
                                </label>
                                <span className="text-[7px] font-black text-sky-500 uppercase">
                                  Travesaño {idx + 1}
                                </span>
                              </div>
                              <div className="relative">
                                <input
                                  type="number"
                                  className="w-full bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-[10px] font-black text-sky-600 outline-none pr-12"
                                  value={t.height || ""}
                                  onChange={(e) => {
                                    const newTransoms = [
                                      ...(currentModForEdit.transoms || []),
                                    ];
                                    newTransoms[idx].height =
                                      parseInt(e.target.value) || 0;
                                    updateModule(editingModuleId, {
                                      transoms: newTransoms,
                                    });
                                  }}
                                />
                                <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[8px] font-black text-slate-300">
                                  MM
                                </div>
                              </div>
                              <select
                                className="w-full bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-[10px] font-black text-sky-600 outline-none mt-1 uppercase"
                                value={t.profileId || ""}
                                onChange={(e) => {
                                  const newTransoms = [
                                    ...(currentModForEdit.transoms || []),
                                  ];
                                  newTransoms[idx].profileId = e.target.value;
                                  updateModule(editingModuleId, {
                                    transoms: newTransoms,
                                  });
                                }}
                              >
                                <option value="">(SELECCIONE PERFIL)</option>
                                {aluminum
                                  .filter((p) => {
                                    const r = recipes.find(
                                      (x) => x.id === currentModForEdit.recipeId,
                                    );
                                    const allowed = r?.profiles
                                      .filter(
                                        (rp) =>
                                          rp.role === "Travesaño" ||
                                          (rp.role &&
                                            rp.role
                                              .toLowerCase()
                                              .includes("trave")),
                                      )
                                      .map((rp) => rp.profileId);
                                    return allowed?.includes(p.id);
                                  })
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.code} - {p.detail}
                                    </option>
                                  ))}
                              </select>
                            </div>
                            <button
                              onClick={() => removeTransomFromModule(idx)}
                              className="p-2 text-slate-300 hover:text-red-500 mt-3 transition-colors"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        );
                      })
                    ) : (
                      (currentModForEdit.mullions || []).map((_, i, arr) => {
                        const idx = arr.length - 1 - i;
                        const m = arr[idx];
                        return (
                          <div
                            key={`mullion-${idx}`}
                            className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-3 group/item"
                          >
                            <div className="flex-1 space-y-1">
                              <div className="flex justify-between items-center">
                                <label className="text-[7px] font-black text-slate-400 uppercase tracking-tighter ml-1">
                                  Distancia desde Izquierda (mm)
                                </label>
                                <span className="text-[7px] font-black text-sky-500 uppercase">
                                  Parante {idx + 1}
                                </span>
                              </div>
                              <div className="relative">
                                <input
                                  type="number"
                                  className="w-full bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-[10px] font-black text-sky-600 outline-none pr-12"
                                  value={m.x || ""}
                                  onChange={(e) => {
                                    const newMullions = [
                                      ...(currentModForEdit.mullions || []),
                                    ];
                                    newMullions[idx].x =
                                      parseInt(e.target.value) || 0;
                                    updateModule(editingModuleId, {
                                      mullions: newMullions,
                                    });
                                  }}
                                />
                                <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[8px] font-black text-slate-300">
                                  MM
                                </div>
                              </div>
                              <select
                                className="w-full bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-[10px] font-black text-sky-600 outline-none mt-1 uppercase"
                                value={m.profileId || ""}
                                onChange={(e) => {
                                  const newMullions = [
                                    ...(currentModForEdit.mullions || []),
                                  ];
                                  newMullions[idx].profileId = e.target.value;
                                  updateModule(editingModuleId, {
                                    mullions: newMullions,
                                  });
                                }}
                              >
                                <option value="">
                                  {(() => {
                                    const r = recipes.find((x) => x.id === currentModForEdit.recipeId);
                                    const defId = currentModForEdit.mullionProfileId || currentModForEdit.transomProfileId || r?.defaultTransomProfileId;
                                    const defP = defId ? aluminum.find(x => x.id === defId) : null;
                                    return defP ? `Por defecto (${defP.code})` : "(SELECCIONE PERFIL)";
                                  })()}
                                </option>
                                {aluminum
                                  .filter((p) => {
                                    const r = recipes.find(
                                      (x) => x.id === currentModForEdit.recipeId,
                                    );
                                    const allowed = (r?.profiles || [])
                                      .filter(
                                        (rp) => {
                                          const role = (rp.role || "").toLowerCase();
                                          return (
                                            role.includes("trave") ||
                                            role.includes("travesaño") ||
                                            role.includes("travezaño") ||
                                            role.includes("colu") ||
                                            role.includes("montante") ||
                                            role.includes("parante")
                                          );
                                        },
                                      )
                                      .map((rp) => rp.profileId);
                                    if (r?.defaultTransomProfileId && !allowed.includes(r.defaultTransomProfileId)) {
                                      allowed.push(r.defaultTransomProfileId);
                                    }
                                    return allowed && allowed.length > 0 ? allowed.includes(p.id) : true;
                                  })
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.code} - {p.detail}
                                    </option>
                                  ))}
                              </select>
                            </div>
                            <button
                              onClick={() => removeMullionFromModule(idx)}
                              className="p-2 text-slate-300 hover:text-red-500 mt-3 transition-colors"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
                <div className="space-y-4">
                  <h4 className="text-[10px] font-black text-slate-700 uppercase tracking-widest border-l-4 border-sky-600 pl-3 flex items-center gap-2">
                    <Layers size={14} /> Paños y Llenado
                  </h4>
                  <div className="space-y-3">
                    {(() => {
                      const numMullions = currentModForEdit.mullions?.length || 0;
                      const numTransoms = currentModForEdit.transoms?.length || 0;
                      const numCols = numMullions + 1;
                      const numRows = numTransoms + 1;
                      const totalPanes = numCols * numRows;

                      return Array.from({ length: totalPanes }).map((_, paneIdx) => {
                        let paneLabel = `Paño ${paneIdx + 1}`;
                        if (numCols > 1 && numRows === 1) {
                          paneLabel =
                            numCols === 2
                              ? paneIdx === 0
                                ? "Paño Izquierdo"
                                : "Paño Derecho"
                              : paneIdx === 0
                                ? "Paño Izquierdo"
                                : paneIdx === numCols - 1
                                  ? "Paño Derecho"
                                  : `Paño Central ${paneIdx + 1}`;
                        } else if (numCols === 1 && numRows > 1) {
                          paneLabel =
                            paneIdx === 0
                              ? "Paño Inferior"
                              : paneIdx === numRows - 1
                                ? "Paño Superior"
                                : `Paño Medio ${paneIdx}`;
                        } else if (numCols > 1 && numRows > 1) {
                          const colIdx = Math.floor(paneIdx / numRows);
                          const rowIdx = paneIdx % numRows;
                          const vLabel =
                            rowIdx === 0
                              ? "Inferior"
                              : rowIdx === numRows - 1
                                ? "Superior"
                                : `Medio ${rowIdx}`;
                          paneLabel = `Columna ${colIdx + 1} - ${vLabel}`;
                        }

                        const isBlind = (
                          currentModForEdit.blindPanes || []
                        ).includes(paneIdx);
                        const infillType = isBlind
                          ? "ciego"
                          : currentModForEdit.isDVH
                            ? "dvh"
                            : "vs";
                        return (
                          <div
                            key={paneIdx}
                            className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm space-y-4"
                          >
                            <div className="flex items-center justify-between border-b border-slate-50 pb-3">
                              <span className="text-[9px] font-black uppercase text-slate-400 tracking-widest">
                                {paneLabel}
                              </span>
                            <div className="flex gap-1 bg-slate-50 p-1 rounded-xl">
                              <button
                                onClick={() => {
                                  const recipe = recipes.find(
                                    (r) => r.id === currentModForEdit.recipeId,
                                  );
                                  const bps = (
                                    currentModForEdit.blindPanes || []
                                  ).filter((i) => i !== paneIdx);
                                  updateModule(editingModuleId, {
                                    isDVH: false,
                                    blindPanes: bps,
                                    glassOuterId:
                                      currentModForEdit.glassOuterId ||
                                      glasses[0]?.id ||
                                      "",
                                    leafAlternative: "A",
                                  });
                                }}
                                className={`px-3 py-1 rounded-lg text-[8px] font-black uppercase transition-all ${infillType === "vs" ? "bg-sky-600 text-white" : "text-slate-400"}`}
                              >
                                VS
                              </button>
                              <button
                                onClick={() => {
                                  const recipe = recipes.find(
                                    (r) => r.id === currentModForEdit.recipeId,
                                  );
                                  const bps = (
                                    currentModForEdit.blindPanes || []
                                  ).filter((i) => i !== paneIdx);
                                  updateModule(editingModuleId, {
                                    isDVH: true,
                                    blindPanes: bps,
                                    glassOuterId:
                                      currentModForEdit.glassOuterId ||
                                      glasses[0]?.id ||
                                      "",
                                    glassInnerId:
                                      currentModForEdit.glassInnerId ||
                                      glasses[0]?.id ||
                                      "",
                                    dvhCameraId:
                                      currentModForEdit.dvhCameraId ||
                                      dvhInputs.find((i) => i.type === "Cámara")
                                        ?.id ||
                                      "",
                                    leafAlternative: "B",
                                  });
                                }}
                                className={`px-3 py-1 rounded-lg text-[8px] font-black uppercase transition-all ${infillType === "dvh" ? "bg-sky-600 text-white" : "text-slate-400"}`}
                              >
                                DVH
                              </button>
                              <button
                                onClick={() => {
                                  const recipe = recipes.find(
                                    (r) => r.id === currentModForEdit.recipeId,
                                  );
                                  const bps = [
                                    ...(currentModForEdit.blindPanes || []),
                                  ];
                                  if (!bps.includes(paneIdx)) {
                                    const blindPanel = blindPanels.find(
                                      (bp) =>
                                        bp.id ===
                                        currentModForEdit.blindPaneIds?.[
                                          paneIdx
                                        ],
                                    );
                                    const leafAlternative =
                                      blindPanel?.unit === "m2" ? "B" : "A";
                                    updateModule(editingModuleId, {
                                      blindPanes: [...bps, paneIdx],
                                      leafAlternative,
                                    });
                                  }
                                }}
                                className={`px-3 py-1 rounded-lg text-[8px] font-black uppercase transition-all ${infillType === "ciego" ? "bg-sky-600 text-white" : "text-slate-400"}`}
                              >
                                CIEGO
                              </button>
                            </div>
                          </div>
                          <div className="animate-in fade-in slide-in-from-top-1 duration-200">
                            {infillType === "ciego" ? (
                              <div className="space-y-3">
                                <select
                                  className="w-full bg-slate-50 border border-slate-200 h-9 px-3 rounded-lg text-[9px] font-black uppercase outline-none"
                                  value={
                                    currentModForEdit.blindPaneIds?.[paneIdx] ||
                                    ""
                                  }
                                  onChange={(e) => {
                                    const recipe = recipes.find(
                                      (r) =>
                                        r.id === currentModForEdit.recipeId,
                                    );
                                    const blindPanel = blindPanels.find(
                                      (bp) => bp.id === e.target.value,
                                    );
                                    const leafProfileId =
                                      blindPanel?.unit === "m2"
                                        ? recipe?.defaultProfileBId
                                        : recipe?.defaultProfileAId;
                                    
                                    const newSlatProfileIds = { ...(currentModForEdit.slatProfileIds || {}) };
                                    if (blindPanel && blindPanel.unit === "ml") {
                                      const matchingSlatProfile = aluminum.find(
                                        (a) => a.id === blindPanel.aluminumProfileId || (a.code && a.code.trim().toLowerCase() === blindPanel.code.trim().toLowerCase())
                                      );
                                      if (matchingSlatProfile) {
                                        newSlatProfileIds[paneIdx] = matchingSlatProfile.id;
                                      }
                                    } else {
                                      delete newSlatProfileIds[paneIdx];
                                    }

                                    updateModule(editingModuleId, {
                                      blindPaneIds: {
                                        ...currentModForEdit.blindPaneIds,
                                        [paneIdx]: e.target.value,
                                      },
                                      slatProfileIds: newSlatProfileIds,
                                      leafProfileId,
                                    });
                                  }}
                                >
                                  <option value="">(SELECCIONE PANEL)</option>
                                  {[...blindPanels].sort((a,b)=>(a.detail||"").localeCompare(b.detail||"")).map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.code} - {p.detail}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  onClick={() => {
                                    setSlatPaneIdx(paneIdx);
                                    setShowSlatSelector(true);
                                  }}
                                  className="w-full bg-sky-50 border border-sky-100 text-sky-600 p-2 rounded-xl text-[8px] font-black uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-sky-600 hover:text-white transition-all"
                                >
                                  <Box size={14} />
                                  {currentModForEdit.slatProfileIds?.[paneIdx]
                                    ? `Tablilla: ${aluminum.find((a) => a.id === currentModForEdit.slatProfileIds?.[paneIdx])?.code || "S/D"}`
                                    : "Configurar Tablillas"}
                                </button>
                              </div>
                            ) : infillType === "dvh" ? (
                              <div className="grid grid-cols-2 gap-3">
                                <div className="col-span-2">
                                  <select
                                    className="w-full bg-sky-50/50 border border-sky-100 h-9 px-3 rounded-lg text-[9px] font-black uppercase outline-none"
                                    value={currentModForEdit.dvhCameraId || ""}
                                    onChange={(e) =>
                                      updateModule(editingModuleId, {
                                        dvhCameraId: e.target.value,
                                      })
                                    }
                                  >
                                    <option value="">(CÁMARA)</option>
                                    {dvhInputs
                                      .filter((i) => i.type === "Cámara")
                                      .map((c) => (
                                        <option key={c.id} value={c.id}>
                                          {c.detail}
                                        </option>
                                      ))}
                                  </select>
                                </div>
                                <select
                                  className="w-full bg-white border border-slate-200 h-9 px-3 rounded-lg text-[9px] font-black uppercase outline-none"
                                  value={currentModForEdit.glassOuterId || ""}
                                  onChange={(e) =>
                                    updateModule(editingModuleId, {
                                      glassOuterId: e.target.value,
                                    })
                                  }
                                >
                                  {[...glasses].sort((a,b)=>(a.detail||"").localeCompare(b.detail||"")).map((g) => (
                                    <option key={g.id} value={g.id}>
                                      {g.detail}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  className="w-full bg-white border border-slate-200 h-9 px-3 rounded-lg text-[9px] font-black uppercase outline-none"
                                  value={currentModForEdit.glassInnerId || ""}
                                  onChange={(e) =>
                                    updateModule(editingModuleId, {
                                      glassInnerId: e.target.value,
                                    })
                                  }
                                >
                                  {[...glasses].sort((a,b)=>(a.detail||"").localeCompare(b.detail||"")).map((g) => (
                                    <option key={g.id} value={g.id}>
                                      {g.detail}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ) : (
                              <select
                                className="w-full bg-slate-50 border border-slate-200 h-9 px-3 rounded-lg text-[9px] font-black uppercase outline-none"
                                value={currentModForEdit.glassOuterId || ""}
                                onChange={(e) =>
                                  updateModule(editingModuleId, {
                                    glassOuterId: e.target.value,
                                  })
                                }
                              >
                                {[...glasses].sort((a,b)=>(a.detail||"").localeCompare(b.detail||"")).map((g) => (
                                  <option key={g.id} value={g.id}>
                                    {g.detail}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                  </div>
                </div>
                <div className="space-y-4 pt-4 border-t border-slate-50 ">
                  <h4 className="text-[10px] font-black text-sky-600 uppercase tracking-widest border-l-4 border-sky-600 pl-3">
                    <Wind size={14} /> Herrajes del Módulo
                  </h4>
                  <p className="text-[8px] text-slate-400 font-bold uppercase px-3 italic">
                    Active o desactive las opciones de herraje según el tamaño.
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {(() => {
                      const combinedBase = getCombinedRecipeAccessories(currentModForEdit);
                      let modAccs: RecipeAccessory[] = [];
                      if (
                        currentModForEdit.overriddenAccessories &&
                        currentModForEdit.overriddenAccessories.length > 0
                      ) {
                        modAccs = [...currentModForEdit.overriddenAccessories];
                        combinedBase.forEach((baseItem) => {
                          const exists = modAccs.some((oa) => oa.accessoryId === baseItem.accessoryId);
                          if (!exists) modAccs.push(baseItem);
                        });
                        if (!currentModForEdit.isDVH) {
                          modAccs = modAccs.filter((a) => !(a.label || "").toUpperCase().includes("DVH"));
                        }
                      } else {
                        modAccs = combinedBase;
                      }

                      return modAccs.map((ra, idx) => {
                        const acc =
                          accessories.find(
                            (a) =>
                              a.id === ra.accessoryId ||
                              a.code === ra.accessoryId,
                          ) ||
                          dvhInputs.find((d) => d.id === ra.accessoryId);

                        const isSal = acc && ((acc.detail || "").toUpperCase().includes("SAL") || (acc.code || "").toUpperCase().includes("SAL") || (acc.detail || "").toUpperCase().includes("TAMIZ"));
                        const isButilo = acc && ((acc.detail || "").toUpperCase().includes("BUTILO") || (acc.code || "").toUpperCase().includes("BUTILO"));

                        return (
                          <div
                            key={idx}
                            className={`flex flex-col gap-2 p-3 border-2 rounded-xl transition-all ${ra.isAlternative ? "bg-slate-50/40 border-slate-100 opacity-60" : "bg-white border-sky-600/20 shadow-sm"}`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                {ra.label ? (
                                  <span className="px-2 py-0.5 bg-sky-100 text-sky-700 text-[8px] font-black rounded-md uppercase">
                                    {ra.label}
                                  </span>
                                ) : (
                                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-tighter">
                                    Posición #{idx + 1}
                                  </span>
                                )}
                                <span className="text-[9px] font-black text-slate-500 uppercase">
                                  x{ra.quantity} {ra.isLinear || isButilo ? "ML" : (isSal ? "g" : "UN")}
                                </span>
                              </div>
                              <button
                                onClick={() => toggleAccessoryActive(idx)}
                                className={`flex items-center gap-2 px-3 py-1 rounded-full text-[8px] font-black transition-all ${ra.isAlternative ? "text-slate-400 hover:text-sky-600" : "bg-sky-600 text-white shadow-md"}`}
                              >
                                {ra.isAlternative ? (
                                  <>
                                    <ToggleLeft size={14} /> DESACTIVADO
                                  </>
                                ) : (
                                  <>
                                    <ToggleRight size={14} /> ACTIVO
                                  </>
                                )}
                              </button>
                            </div>
                            <select
                              className={`w-full bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-[10px] font-black outline-none focus:border-sky-500 shadow-sm ${ra.isAlternative ? "text-slate-400" : "text-slate-800 "}`}
                              value={ra.accessoryId || ""}
                              onChange={(e) =>
                                handleAccessorySubstitute(idx, e.target.value)
                              }
                            >
                              <option value="">(SIN ACCESORIO)</option>
                              <optgroup label="Accesorios y Herrajes">
                                {[...accessories].sort((a,b)=>(a.detail||"").localeCompare(b.detail||"")).map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.code} - {a.detail}
                                  </option>
                                ))}
                              </optgroup>
                              {dvhInputs && dvhInputs.length > 0 && (
                                <optgroup label="Insumos DVH">
                                  {[...dvhInputs].sort((a,b)=>(a.detail||"").localeCompare(b.detail||"")).map((d) => (
                                    <option key={d.id} value={d.id}>
                                      [{d.type}] {d.detail}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            </div>
            <div className="pt-4 border-t border-slate-100 ">
              <button
                onClick={() => setEditingModuleId(null)}
                className="w-full bg-slate-900 text-white font-black py-4 rounded-2xl uppercase text-[11px] tracking-widest shadow-xl hover:bg-sky-600 transition-all flex items-center justify-center gap-3"
              >
                <CheckCircle size={18} /> Validar Ingeniería de Módulo
              </button>
            </div>
          </div>
        </div>
      )}
      {showSlatSelector && slatPaneIdx !== null && currentModForEdit && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 lg:p-4 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-300">
          <div className="bg-white w-full lg:max-w-xl rounded-[2rem] lg:rounded-[2.5rem] p-4 lg:p-8 shadow-2xl border-2 border-sky-100 flex flex-col max-h-[90vh] transition-colors relative">
            <div className="flex justify-between items-center border-b border-slate-50 pb-5 mb-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-sky-600 rounded-2xl flex items-center justify-center text-white shadow-lg">
                  <Box size={24} />
                </div>
                <div>
                  <h3 className="text-xl font-black uppercase text-slate-800 tracking-tighter leading-none italic">
                    Selector de Tablillas
                  </h3>
                  <p className="text-[10px] text-slate-400 font-black uppercase mt-1.5 tracking-widest">
                    Paño #{slatPaneIdx + 1} • Cálculo Dinámico
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSlatSelector(false)}
                className="text-slate-300 hover:text-red-500 transition-all p-2 bg-slate-50 bg-slate-800 rounded-xl"
              >
                <X size={24} />
              </button>
            </div>
            <div className="relative mb-6">
              <Search
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300"
                size={18}
              />
              <input
                type="text"
                placeholder="Buscar perfil tablilla por código o detalle..."
                className="w-full bg-slate-50 border-2 border-slate-200 pl-12 pr-6 py-4 rounded-2xl text-[11px] font-black uppercase focus:outline-none focus:border-sky-600 transition-all shadow-inner"
                value={slatSearch}
                onChange={(e) => setSlatSearch(e.target.value)}
              />
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-2">
              {filteredSlats.length > 0 ? (
                filteredSlats.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      let matchingBlindPanel = blindPanels.find(
                        (bp) =>
                          bp.aluminumProfileId === p.id ||
                          (bp.code && bp.code.trim().toLowerCase() === p.code.trim().toLowerCase())
                      );

                      let targetBlindPanelId = matchingBlindPanel?.id;

                      if (!matchingBlindPanel && setBlindPanels) {
                        const newBlindPanelId = `bp_${Date.now()}`;
                        const newBlindPanel = {
                          id: newBlindPanelId,
                          code: p.code || "TABLILLA",
                          detail: p.detail || `Tablilla ${p.code}`,
                          price: p.treatmentCost || 0,
                          unit: "ml" as const,
                          weightPerMeter: p.weightPerMeter || 0,
                          barLength: p.barLength || 6,
                          aluminumProfileId: p.id,
                          thickness: p.thickness || 120,
                        };
                        setBlindPanels((prev) => [...prev, newBlindPanel]);
                        targetBlindPanelId = newBlindPanelId;
                      }

                      const updatedSlatProfileIds = {
                        ...(currentModForEdit.slatProfileIds || {}),
                        [slatPaneIdx]: p.id,
                      };

                      const updatedBlindPaneIds = {
                        ...(currentModForEdit.blindPaneIds || {}),
                        [slatPaneIdx]: targetBlindPanelId || "",
                      };

                      const recipe = recipes.find(
                        (r) => r.id === currentModForEdit.recipeId,
                      );
                      const leafProfileId =
                        (matchingBlindPanel || { unit: "ml" }).unit === "m2"
                          ? recipe?.defaultProfileBId
                          : recipe?.defaultProfileAId;

                      updateModule(editingModuleId!, {
                        slatProfileIds: updatedSlatProfileIds,
                        blindPaneIds: updatedBlindPaneIds,
                        leafProfileId: leafProfileId || currentModForEdit.leafProfileId,
                      });
                      setShowSlatSelector(false);
                    }}
                    className={`w-full text-left p-5 rounded-[1.5rem] border-2 transition-all group flex items-center justify-between ${currentModForEdit.slatProfileIds?.[slatPaneIdx] === p.id ? "bg-sky-600 border-sky-700 text-white shadow-xl scale-[1.01]" : "bg-white border-slate-100 hover:border-sky-200"}`}
                  >
                    <div className="flex flex-col gap-1">
                      <span
                        className={`text-sm font-black uppercase ${currentModForEdit.slatProfileIds?.[slatPaneIdx] === p.id ? "text-white" : "text-slate-800 group-hover:text-sky-600"}`}
                      >
                        {p.code}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase ${currentModForEdit.slatProfileIds?.[slatPaneIdx] === p.id ? "text-sky-200" : "text-slate-400"}`}
                      >
                        {p.detail}
                      </span>
                    </div>
                    <div className="text-right">
                      <div
                        className={`text-[9px] font-black uppercase ${currentModForEdit.slatProfileIds?.[slatPaneIdx] === p.id ? "text-white" : "text-slate-400"}`}
                      >
                        Espesor: {p.thickness}mm
                      </div>
                      <div
                        className={`text-[8px] font-bold uppercase mt-1 ${currentModForEdit.slatProfileIds?.[slatPaneIdx] === p.id ? "text-sky-200" : "text-sky-500"}`}
                      >
                        {p.weightPerMeter} kg/m
                      </div>
                    </div>
                  </button>
                ))
              ) : (
                <div className="py-12 text-center text-slate-300 opacity-20 flex flex-col items-center">
                  <Box size={60} className="mb-4" />
                  <p className="text-[10px] font-black uppercase tracking-widest">
                    No hay perfiles disponibles
                  </p>
                </div>
              )}
            </div>
            <div className="mt-8 pt-6 border-t border-slate-100 ">
              <button
                onClick={() => {
                  const newIds = {
                    ...(currentModForEdit.slatProfileIds || {}),
                  };
                  delete newIds[slatPaneIdx];
                  updateModule(editingModuleId!, { slatProfileIds: newIds });
                  setShowSlatSelector(false);
                }}
                className="w-full bg-slate-50 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-red-500 transition-all border border-slate-200 "
              >
                Limpiar Selección
              </button>
            </div>
          </div>
        </div>
      )}
      {showHandrailSelector && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] p-8 shadow-2xl border-2 border-amber-100 text-center space-y-6">
            <div className="w-16 h-16 bg-amber-100 rounded-2xl flex items-center justify-center text-amber-600 mx-auto shadow-lg">
              <Wind size={32} />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black uppercase text-slate-800 tracking-tighter">
                Ingeniería de Pasamano
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                Seleccione el perfil superior para la baranda
              </p>
            </div>
            <div className="space-y-4">
              <select
                className="w-full bg-slate-50 h-12 px-4 rounded-xl border border-slate-200 text-[11px] font-black uppercase outline-none focus:border-amber-500"
                value={
                  isGlobalHandrailSelection
                    ? modules.find((m) => !!m.handrailProfileId)
                        ?.handrailProfileId || ""
                    : currentModForEdit?.handrailProfileId || ""
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (isGlobalHandrailSelection) {
                    updateAllBarandas({ handrailProfileId: val || undefined });
                  } else if (editingModuleId) {
                    updateModule(editingModuleId, {
                      handrailProfileId: val || undefined,
                    });
                  }
                }}
              >
                <option value="">(SIN PASAMANO)</option>
                {handrailProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} - {p.detail}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={() => {
                setShowHandrailSelector(false);
                setIsGlobalHandrailSelection(false);
              }}
              className="w-full bg-slate-900 text-white font-black py-4 rounded-2xl uppercase text-[11px] tracking-widest shadow-xl hover:bg-amber-600 transition-all"
            >
              Aplicar y Continuar
            </button>
          </div>
        </div>
      )}
      {showPocketModal &&
        currentModForEdit &&
        editingModuleId &&
        (() => {
          const activeRec = recipes.find((r) => r.id === currentModForEdit.recipeId);
          if (!isSlidingPocketCompatibleRecipe(activeRec)) return null;
          const modIdxX = currentModForEdit.x - bounds.minX;
          const modIdxY = currentModForEdit.y - bounds.minY;
          const vanoW =
            isManualDim && currentModForEdit.width
              ? currentModForEdit.width
              : Number(colSizes[modIdxX] || totalWidth);
          const modH =
            isManualDim && currentModForEdit.height
              ? currentModForEdit.height
              : Number(rowSizes[modIdxY] || totalHeight);
          const effectiveAlt = (currentModForEdit.leafAlternative ||
            (currentModForEdit.isDVH ? "B" : "A")) as "A" | "B";
          const ps: PocketSlidingConfig = currentModForEdit.pocketSliding || {
            enabled: true,
            leftEnabled: true,
            leftOverlapMm: 30,
            leftPocketLeaves: 1,
            rightEnabled: true,
            rightOverlapMm: 30,
            rightPocketLeaves: 1,
          };

          const updatePocket = (patch: Partial<PocketSlidingConfig>) => {
            const next: PocketSlidingConfig = { ...ps, ...patch };
            next.enabled = Boolean(next.leftEnabled || next.rightEnabled);
            updateModule(editingModuleId, { pocketSliding: next });
          };

          const preview = computePocketLeafPreviewMetrics(
            activeRec,
            vanoW,
            modH,
            ps,
            aluminum,
            effectiveAlt,
            currentModForEdit.isDVH,
          );
          const { specs, zocaloStandardMm, zocaloFinalMm, glassStandardW, glassFinalW } = preview;

          const pocketSideMode: "izq" | "der" | "ambos" | "none" =
            ps.leftEnabled && ps.rightEnabled
              ? "ambos"
              : ps.leftEnabled
                ? "izq"
                : ps.rightEnabled
                  ? "der"
                  : "none";

          return (
            <div className="fixed inset-0 z-[260] flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm animate-in fade-in duration-150">
              <div className="bg-white w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-5">
                {/* Header minimalista */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-sky-600 rounded-xl flex items-center justify-center text-white shadow-sm">
                      <Columns size={20} />
                    </div>
                    <div>
                      <h3 className="text-sm font-black uppercase text-slate-900 tracking-tight">
                        Corrediza Embutida en Bolsillo (Pocket)
                      </h3>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {activeRec?.name} • Luz libre vano W: {formatPocketMm(vanoW)} mm • {specs.numLeaves} {specs.numLeaves === 1 ? "Hoja" : "Hojas"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/80">
                      {(
                        [
                          { id: "izq", label: "Solo Izq." },
                          { id: "ambos", label: "Ambos Lados" },
                          { id: "der", label: "Solo Der." },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updatePocket({
                              leftEnabled: opt.id === "izq" || opt.id === "ambos",
                              rightEnabled: opt.id === "der" || opt.id === "ambos",
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all ${
                            pocketSideMode === opt.id
                              ? "bg-sky-600 text-white shadow-sm"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPocketModal(false)}
                      className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 transition-colors"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>

                {/* Alerta de taller si supera barra estándar */}
                {specs.active && specs.exceedsBarLength && (
                  <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
                    <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs leading-snug">
                      <span className="font-black uppercase tracking-wider text-amber-800 block">
                        Alerta de Taller — Supera Largo de Barra Estándar ({specs.standardBarLengthMm} mm)
                      </span>
                      El umbral/dintel extendido alcanza{" "}
                      <strong>{formatPocketMm(specs.maxFrameCutMm)} mm</strong>. Prever acople de marco o corte especial en obra.
                    </div>
                  </div>
                )}

                {/* Cuerpo 3 columnas: Bolsillo Izquierdo | Resumen & Regla Automática | Bolsillo Derecho */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
                  {/* Lado Izquierdo */}
                  <div
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                      ps.leftEnabled
                        ? "border-sky-300 bg-sky-50/30"
                        : "border-slate-200 bg-slate-50/60"
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-slate-200/70 pb-2.5">
                      <div>
                        <div className="text-[10px] font-black uppercase text-slate-800">
                          Bolsillo Izquierdo
                        </div>
                        <div className="text-[9px] font-semibold text-slate-400">
                          {ps.leftEnabled ? "Embutido en muro (jamba externa)" : "Sin bolsillo (jamba al filo)"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => updatePocket({ leftEnabled: !ps.leftEnabled })}
                        className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase transition-colors ${
                          ps.leftEnabled
                            ? "bg-sky-600 text-white"
                            : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                        }`}
                      >
                        {ps.leftEnabled ? "Activo" : "Inactivo"}
                      </button>
                    </div>

                    <div className={`space-y-2.5 ${!ps.leftEnabled ? "opacity-45 pointer-events-none" : ""}`}>
                      <div>
                        <label className="block text-[9px] font-black uppercase tracking-wider text-slate-500 mb-1">
                          Solape Muro Izq. (mm)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={ps.leftOverlapMm}
                          onChange={(e) =>
                            updatePocket({
                              leftOverlapMm: Math.max(0, parseFloat(e.target.value) || 0),
                            })
                          }
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-black text-slate-800 outline-none focus:border-sky-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[9px] font-black uppercase tracking-wider text-slate-500 mb-1">
                          Hojas escondidas izq.
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {([1, 2] as const).map((cnt) => (
                            <button
                              key={`l-leaf-${cnt}`}
                              type="button"
                              onClick={() => updatePocket({ leftPocketLeaves: cnt })}
                              className={`py-1.5 rounded-lg text-[9px] font-black uppercase border transition-colors ${
                                (ps.leftPocketLeaves || 1) === cnt
                                  ? "bg-sky-600 text-white border-sky-600"
                                  : "bg-white text-slate-600 border-slate-200 hover:border-sky-300"
                              }`}
                            >
                              {cnt} {cnt === 1 ? "HOJA" : "HOJAS"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg bg-white border border-slate-200/80 px-3 py-1.5 text-[10px] font-bold text-slate-600 flex justify-between">
                      <span>Ext. bolsillo izq.:</span>
                      <span className="text-sky-700 font-black">
                        +{formatPocketMm(specs.leftPocketWidthMm)} mm
                      </span>
                    </div>
                  </div>

                  {/* Resumen Central & Regla Universal */}
                  <div className="rounded-xl bg-slate-900 text-white p-4 flex flex-col justify-between gap-3">
                    <div className="text-center">
                      <div className="text-[9px] font-black uppercase tracking-widest text-sky-400">
                        Luz Libre Vano (W)
                      </div>
                      <div className="text-2xl font-black tracking-tight mt-0.5">
                        {formatPocketMm(vanoW)} mm
                      </div>
                    </div>

                    <div className="bg-slate-800/80 border border-slate-700 rounded-lg p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[9px] font-bold uppercase text-slate-300">
                          Jamba receta (1 lado):
                        </span>
                        <span className="text-xs font-black text-sky-300">
                          {formatPocketMm(specs.frameJambMm)} mm
                        </span>
                      </div>
                      <div className="text-[9px] text-slate-400 leading-snug">
                        Lectura automática ({specs.frameJambMm} mm por lado activo). Ambas jambas se conservan en los extremos del bolsillo.
                      </div>
                    </div>

                    <div className="space-y-1 text-[10px] bg-slate-800/50 rounded-lg p-2.5 border border-slate-700/70">
                      <div className="flex justify-between text-slate-300">
                        <span>Zócalo receta base:</span>
                        <span className="font-bold">{formatPocketMm(zocaloStandardMm)} mm</span>
                      </div>
                      <div className="flex justify-between text-emerald-300">
                        <span>ΔHoja (recup + solapes) / {specs.numLeaves}:</span>
                        <span className="font-black">+{formatPocketMm(specs.deltaPerLeafMm)} mm</span>
                      </div>
                      <div className="flex justify-between text-white border-t border-slate-700 pt-1 mt-1">
                        <span className="font-bold">Zócalo / Cabezal Final:</span>
                        <span className="font-black text-sky-300">
                          {formatPocketMm(zocaloFinalMm)} mm
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-300">
                        <span>Vidrio hoja ({formatPocketMm(glassStandardW)} + Δ):</span>
                        <span className="font-bold text-white">{formatPocketMm(glassFinalW)} mm</span>
                      </div>
                      <div className="flex justify-between text-slate-300">
                        <span>Ext. total umbral/dintel:</span>
                        <span className="font-bold text-sky-300">
                          +{formatPocketMm(specs.totalFrameExtensionMm)} mm
                        </span>
                      </div>
                      <div className="flex justify-between text-white border-t border-slate-700 pt-1 mt-1">
                        <span className="font-bold">Largo Total Marco:</span>
                        <span className={`font-black ${specs.exceedsBarLength ? "text-amber-300" : "text-indigo-300"}`}>
                          {formatPocketMm(specs.frameExtendedW)} mm
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Lado Derecho */}
                  <div
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                      ps.rightEnabled
                        ? "border-sky-300 bg-sky-50/30"
                        : "border-slate-200 bg-slate-50/60"
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-slate-200/70 pb-2.5">
                      <div>
                        <div className="text-[10px] font-black uppercase text-slate-800">
                          Bolsillo Derecho
                        </div>
                        <div className="text-[9px] font-semibold text-slate-400">
                          {ps.rightEnabled ? "Embutido en muro (jamba externa)" : "Sin bolsillo (jamba al filo)"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => updatePocket({ rightEnabled: !ps.rightEnabled })}
                        className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase transition-colors ${
                          ps.rightEnabled
                            ? "bg-sky-600 text-white"
                            : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                        }`}
                      >
                        {ps.rightEnabled ? "Activo" : "Inactivo"}
                      </button>
                    </div>

                    <div className={`space-y-2.5 ${!ps.rightEnabled ? "opacity-45 pointer-events-none" : ""}`}>
                      <div>
                        <label className="block text-[9px] font-black uppercase tracking-wider text-slate-500 mb-1">
                          Solape Muro Der. (mm)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={ps.rightOverlapMm}
                          onChange={(e) =>
                            updatePocket({
                              rightOverlapMm: Math.max(0, parseFloat(e.target.value) || 0),
                            })
                          }
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-black text-slate-800 outline-none focus:border-sky-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[9px] font-black uppercase tracking-wider text-slate-500 mb-1">
                          Hojas escondidas der.
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {([1, 2] as const).map((cnt) => (
                            <button
                              key={`r-leaf-${cnt}`}
                              type="button"
                              onClick={() => updatePocket({ rightPocketLeaves: cnt })}
                              className={`py-1.5 rounded-lg text-[9px] font-black uppercase border transition-colors ${
                                (ps.rightPocketLeaves || 1) === cnt
                                  ? "bg-sky-600 text-white border-sky-600"
                                  : "bg-white text-slate-600 border-slate-200 hover:border-sky-300"
                              }`}
                            >
                              {cnt} {cnt === 1 ? "HOJA" : "HOJAS"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg bg-white border border-slate-200/80 px-3 py-1.5 text-[10px] font-bold text-slate-600 flex justify-between">
                      <span>Ext. bolsillo der.:</span>
                      <span className="text-sky-700 font-black">
                        +{formatPocketMm(specs.rightPocketWidthMm)} mm
                      </span>
                    </div>
                  </div>
                </div>

                {/* Esquemas 2D en Planta y Alzado conectados en tiempo real */}
                <div className="space-y-4">
                  <EsquemaPlantaHojaEscindida
                    anchoVano={vanoW}
                    altoVano={modH}
                    cantidadHojas={specs.numLeaves}
                    anchoZocaloFinal={zocaloFinalMm}
                    solapeIzq={specs.leftOverlapMm}
                    solapeDer={specs.rightOverlapMm}
                    sinJambaIzq={specs.leftEnabled}
                    sinJambaDer={specs.rightEnabled}
                    anchoJambaLinea={specs.frameJambMm}
                    extIzqMm={specs.leftPocketWidthMm}
                    extDerMm={specs.rightPocketWidthMm}
                    largoTotalMarcoMm={specs.frameExtendedW}
                    hojasEscondidasIzq={specs.leftPocketLeaves}
                    hojasEscondidasDer={specs.rightPocketLeaves}
                    standardBarLengthMm={specs.standardBarLengthMm}
                    exceedsBarLength={specs.exceedsBarLength}
                  />
                  <EsquemaAlzadoHojaEscindida
                    anchoVano={vanoW}
                    altoVano={modH}
                    cantidadHojas={specs.numLeaves}
                    anchoZocaloFinal={zocaloFinalMm}
                    solapeIzq={specs.leftOverlapMm}
                    solapeDer={specs.rightOverlapMm}
                    sinJambaIzq={specs.leftEnabled}
                    sinJambaDer={specs.rightEnabled}
                    anchoJambaLinea={specs.frameJambMm}
                    extIzqMm={specs.leftPocketWidthMm}
                    extDerMm={specs.rightPocketWidthMm}
                    largoTotalMarcoMm={specs.frameExtendedW}
                    hojasEscondidasIzq={specs.leftPocketLeaves}
                    hojasEscondidasDer={specs.rightPocketLeaves}
                    standardBarLengthMm={specs.standardBarLengthMm}
                    exceedsBarLength={specs.exceedsBarLength}
                  />
                </div>

                {/* Footer minimalista */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <p className="text-[10px] text-slate-500">
                    Mantiene cruces y jambas verticales intactas. Se suma jamba + solape de cada lado activo distribuido entre las {specs.numLeaves} {specs.numLeaves === 1 ? "hoja" : "hojas"} y se extiende umbral/dintel para el bolsillo.
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        updateModule(editingModuleId, { pocketSliding: undefined });
                        setShowPocketModal(false);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-black uppercase tracking-wider transition-colors"
                    >
                      Desactivar
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPocketModal(false)}
                      className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-sky-700 text-white text-[10px] font-black uppercase tracking-wider shadow-sm transition-colors"
                    >
                      Aplicar y Cerrar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
};
export default QuotingModule;
