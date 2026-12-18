import {
  Plus,
  Trash2,
  Lock,
  Unlock,
  Shapes,
  Ruler,
  Box,
  Wind,
  Search,
  Download,
  Upload,
  FileText,
  Ruler as RulerIcon,
  ChevronDown,
  Save,
  AlertTriangle,
  Check,
  Link2,
  Split,
  Tag,
  Layers,
  Sparkles,
  X,
  Sliders,
  Zap,
  CheckCircle2,
  Settings2,
  Info,
  ChevronUp,
  ArrowRight,
  ShieldCheck,
  HelpCircle,
  ClipboardPaste,
  MoreVertical,
} from "lucide-react";
import {
  ProductRecipe,
  ComplementaryCategory,
  ComplementActivationRule,
  isComplementaryRecipe,
  AluminumProfile,
  Accessory,
  RecipeProfile,
  RecipeAccessory,
  CustomVisualType,
  Glass,
  Treatment,
  DVHInput,
  GlobalConfig,
} from "../types";
import { generateRecipeTechnicalPDF } from "../services/pdfGenerator";
import { supabase, isSupabaseConfigured } from "../src/services/supabaseClient";
import ProductionReportImporterModal from "./ProductionReportImporterModal";
import React, { useState, useMemo, useRef, useEffect } from "react";

export const RecipeIllustrationPreview: React.FC<{ visualType: string }> = ({ visualType }) => {
  const vt = (visualType || "").toLowerCase();

  const drawOpeningTri = (x1: number, y1: number, x2: number, y2: number, cx: number, cy: number) => {
    return (
      <path
        d={`M ${x1} ${y1} L ${cx} ${cy} L ${x2} ${y2}`}
        stroke="#0ea5e9"
        strokeWidth="1.5"
        strokeDasharray="3,3"
        fill="none"
      />
    );
  };

  const renderGlassPanel = (x: number, y: number, w: number, h: number) => {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} fill="#f0f9ff" stroke="#94a3b8" strokeWidth="1" />
        <line x1={x + w * 0.2} y1={y + h * 0.2} x2={x + w * 0.4} y2={y + h * 0.4} stroke="#bae6fd" strokeWidth="1.5" />
        <line x1={x + w * 0.6} y1={y + h * 0.6} x2={x + w * 0.8} y2={y + h * 0.8} stroke="#bae6fd" strokeWidth="1.5" />
      </g>
    );
  };

  const renderProfile = (x: number, y: number, w: number, h: number, isZocalo = false) => {
    return (
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        fill={isZocalo ? "#64748b" : "#475569"}
        stroke="#1e293b"
        strokeWidth="1"
      />
    );
  };

  const renderPolygonProfile = (points: string, isZocalo = false) => {
    return (
      <polygon
        points={points}
        fill={isZocalo ? "#64748b" : "#475569"}
        stroke="#1e293b"
        strokeWidth="1"
      />
    );
  };

  const renderLeafMiterTop90Bottom = (lx: number, ly: number, lw: number, lh: number, pt: number, zh: number) => {
    return (
      <g>
        {renderGlassPanel(lx + pt, ly + pt, lw - pt * 2, lh - pt - zh)}
        {/* Top profile: mitered 45 on both left and right */}
        {renderPolygonProfile(`${lx},${ly} ${lx + lw},${ly} ${lx + lw - pt},${ly + pt} ${lx + pt},${ly + pt}`)}
        {/* Left vertical profile: mitered 45 top, flat 90 bottom */}
        {renderPolygonProfile(`${lx},${ly} ${lx + pt},${ly + pt} ${lx + pt},${ly + lh - zh} ${lx},${ly + lh - zh}`)}
        {/* Right vertical profile: mitered 45 top, flat 90 bottom */}
        {renderPolygonProfile(`${lx + lw - pt},${ly + pt} ${lx + lw},${ly} ${lx + lw},${ly + lh - zh} ${lx + lw - pt},${ly + lh - zh}`)}
        {/* Bottom profile (zocalo): flat 90 */}
        {renderProfile(lx, ly + lh - zh, lw, zh, true)}
      </g>
    );
  };

  let content: React.ReactNode = null;

  if (vt.includes("banderola")) {
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        {renderGlassPanel(22, 22, 116, 76)}
        {drawOpeningTri(22, 22, 138, 22, 80, 98)}
      </g>
    );
  } else if (vt.includes("ventiluz")) {
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        {renderGlassPanel(22, 22, 116, 76)}
        {drawOpeningTri(22, 98, 138, 98, 80, 22)}
      </g>
    );
  } else if (vt.includes("tilt_turn") || vt.includes("oscilo")) {
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        {renderGlassPanel(22, 22, 116, 76)}
        {drawOpeningTri(22, 22, 22, 98, 138, 60)}
        {drawOpeningTri(22, 22, 138, 22, 80, 98)}
      </g>
    );
  } else if (vt.includes("triple_swing_door") || (vt.includes("triple") && (vt.includes("door") || vt.includes("rebatir"))) || vt.includes("three")) {
    const lW = 41;
    const lH = 86;
    const lY = 17;
    const zH = 18;
    const pT = 4;
    content = (
      <g>
        <path d="M 15 105 L 15 15 L 145 15 L 145 105" stroke="#334155" strokeWidth="3" fill="none" />
        <g>
          {renderLeafMiterTop90Bottom(18, lY, lW, lH, pT, zH)}
          {drawOpeningTri(18, lY, 18, lY + lH, 18 + lW, lY + lH / 2)}
        </g>
        <g>
          {renderLeafMiterTop90Bottom(60, lY, lW, lH, pT, zH)}
          {drawOpeningTri(60 + lW, lY, 60 + lW, lY + lH, 60, lY + lH / 2)}
        </g>
        <g>
          {renderLeafMiterTop90Bottom(102, lY, lW, lH, pT, zH)}
          {drawOpeningTri(102 + lW, lY, 102 + lW, lY + lH, 102, lY + lH / 2)}
        </g>
      </g>
    );
  } else if (vt.includes("four_swing_door") || (vt.includes("four") && (vt.includes("door") || vt.includes("rebatir")))) {
    const lW = 31;
    const lH = 86;
    const lY = 17;
    const zH = 18;
    const pT = 3.5;
    content = (
      <g>
        <path d="M 15 105 L 15 15 L 145 15 L 145 105" stroke="#334155" strokeWidth="3" fill="none" />
        <g>
          {renderLeafMiterTop90Bottom(18, lY, lW, lH, pT, zH)}
          {drawOpeningTri(18, lY, 18, lY + lH, 18 + lW, lY + lH / 2)}
        </g>
        <g>
          {renderLeafMiterTop90Bottom(50, lY, lW, lH, pT, zH)}
          {drawOpeningTri(50 + lW, lY, 50 + lW, lY + lH, 50, lY + lH / 2)}
        </g>
        <g>
          {renderLeafMiterTop90Bottom(82, lY, lW, lH, pT, zH)}
          {drawOpeningTri(82, lY, 82, lY + lH, 82 + lW, lY + lH / 2)}
        </g>
        <g>
          {renderLeafMiterTop90Bottom(114, lY, lW, lH, pT, zH)}
          {drawOpeningTri(114 + lW, lY, 114 + lW, lY + lH, 114, lY + lH / 2)}
        </g>
      </g>
    );
  } else if (vt.includes("double_swing_door") || vt.includes("double_swing") || (vt.includes("double") && (vt.includes("door") || vt.includes("rebatir")))) {
    const lW = 62;
    const lH = 86;
    const lY = 17;
    const zH = 18;
    const pT = 5;
    content = (
      <g>
        <path d="M 15 105 L 15 15 L 145 15 L 145 105" stroke="#334155" strokeWidth="3" fill="none" />
        <g>
          {renderGlassPanel(18 + pT, lY + pT, lW - pT * 2, lH - pT - zH)}
          {renderProfile(18, lY, pT, lH)}
          {renderProfile(18 + lW - pT, lY, pT, lH)}
          {renderProfile(18 + pT, lY, lW - pT * 2, pT)}
          {renderProfile(18 + pT, lY + lH - zH, lW - pT * 2, zH, true)}
          {drawOpeningTri(18, lY, 18, lY + lH, 18 + lW, lY + lH / 2)}
        </g>
        <g>
          {renderGlassPanel(81 + pT, lY + pT, lW - pT * 2, lH - pT - zH)}
          {renderProfile(81, lY, pT, lH)}
          {renderProfile(81 + lW - pT, lY, pT, lH)}
          {renderProfile(81 + pT, lY, lW - pT * 2, pT)}
          {renderProfile(81 + pT, lY + lH - zH, lW - pT * 2, zH, true)}
          {drawOpeningTri(81 + lW, lY, 81 + lW, lY + lH, 81, lY + lH / 2)}
        </g>
      </g>
    );
  } else if (vt === "piel de vidrio") {
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f0f9ff" stroke="#334155" strokeWidth="2" rx="1" />
        {/* Columnas */}
        <line x1="58.33" y1="15" x2="58.33" y2="105" stroke="#334155" strokeWidth="2" />
        <line x1="101.66" y1="15" x2="101.66" y2="105" stroke="#334155" strokeWidth="2" />
        {/* Travesaños */}
        <line x1="15" y1="45" x2="145" y2="45" stroke="#334155" strokeWidth="2" />
        <line x1="15" y1="75" x2="145" y2="75" stroke="#334155" strokeWidth="2" />
        {/* Reflejos en cada paño (9 paños) */}
        {[0, 1, 2].map(i => [0, 1, 2].map(j => (
          <line 
            key={`${i}-${j}`}
            x1={15 + i*43.33 + 10} 
            y1={15 + j*30 + 10} 
            x2={15 + i*43.33 + 20} 
            y2={15 + j*30 + 15} 
            stroke="#bae6fd" 
            strokeWidth="1" 
          />
        )))}
      </g>
    );
  } else if (vt.includes("swing_door") || vt.includes("puerta") || vt.includes("rebatir_1h")) {
    const lW = 124;
    const lH = 86;
    const lY = 17;
    const zH = 18;
    const pT = 6;
    content = (
      <g>
        <path d="M 15 105 L 15 15 L 145 15 L 145 105" stroke="#334155" strokeWidth="3" fill="none" />
        <g>
          {renderGlassPanel(18 + pT, lY + pT, lW - pT * 2, lH - pT - zH)}
          {renderProfile(18, lY, pT, lH)}
          {renderProfile(18 + lW - pT, lY, pT, lH)}
          {renderProfile(18 + pT, lY, lW - pT * 2, pT)}
          {renderProfile(18 + pT, lY + lH - zH, lW - pT * 2, zH, true)}
          {drawOpeningTri(18, lY, 18, lY + lH, 18 + lW, lY + lH / 2)}
        </g>
      </g>
    );
  } else if (vt.includes("swing_v") || vt.includes("double_swing_v") || vt.includes("rebatir")) {
    const lW = 59;
    const lH = 76;
    const lY = 22;
    const pT = 5;
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        <g>
          {renderGlassPanel(18 + pT, lY + pT, lW - pT * 2, lH - pT * 2)}
          {renderProfile(18, lY, pT, lH)}
          {renderProfile(18 + lW - pT, lY, pT, lH)}
          {renderProfile(18 + pT, lY, lW - pT * 2, pT)}
          {renderProfile(18 + pT, lY + lH - pT, lW - pT * 2, pT)}
          {drawOpeningTri(18, lY, 18, lY + lH, 18 + lW, lY + lH / 2)}
        </g>
        <g>
          {renderGlassPanel(83 + pT, lY + pT, lW - pT * 2, lH - pT * 2)}
          {renderProfile(83, lY, pT, lH)}
          {renderProfile(83 + lW - pT, lY, pT, lH)}
          {renderProfile(83 + pT, lY, lW - pT * 2, pT)}
          {renderProfile(83 + pT, lY + lH - pT, lW - pT * 2, pT)}
          {drawOpeningTri(83 + lW, lY, 83 + lW, lY + lH, 83, lY + lH / 2)}
        </g>
      </g>
    );
  } else if (vt.includes("sliding_2") || vt.includes("corrediza_2")) {
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        {renderGlassPanel(18, 18, 64, 84)}
        {renderGlassPanel(78, 18, 64, 84)}
        <path d="M 35 60 L 55 60 M 50 55 L 55 60 L 50 65" stroke="#0ea5e9" strokeWidth="2" fill="none" />
        <path d="M 125 60 L 105 60 M 110 55 L 105 60 L 110 65" stroke="#0ea5e9" strokeWidth="2" fill="none" />
      </g>
    );
  } else if (vt.includes("sliding_3") || vt.includes("corrediza_3") || vt.includes("3h")) {
    const lW = 41;
    const lH = 86;
    const lY = 17;
    const zH = 18;
    const pT = 4;
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        {renderLeafMiterTop90Bottom(18, lY, lW, lH, pT, zH)}
        {renderLeafMiterTop90Bottom(60, lY, lW, lH, pT, zH)}
        {renderLeafMiterTop90Bottom(102, lY, lW, lH, pT, zH)}
        <path d="M 30 60 L 45 60 M 40 55 L 45 60 L 40 65" stroke="#0ea5e9" strokeWidth="1.5" fill="none" />
        <path d="M 130 60 L 115 60 M 120 55 L 115 60 L 120 65" stroke="#0ea5e9" strokeWidth="1.5" fill="none" />
      </g>
    );
  } else if (vt.includes("sliding_4") || vt.includes("corrediza_4") || vt.includes("4h")) {
    const lW = 31;
    const lH = 86;
    const lY = 17;
    const zH = 18;
    const pT = 3.5;
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        {renderLeafMiterTop90Bottom(18, lY, lW, lH, pT, zH)}
        {renderLeafMiterTop90Bottom(50, lY, lW, lH, pT, zH)}
        {renderLeafMiterTop90Bottom(82, lY, lW, lH, pT, zH)}
        {renderLeafMiterTop90Bottom(114, lY, lW, lH, pT, zH)}
        <path d="M 60 60 L 40 60 M 45 55 L 40 60 L 45 65" stroke="#0ea5e9" strokeWidth="1.5" fill="none" />
        <path d="M 100 60 L 120 60 M 115 55 L 120 60 L 115 65" stroke="#0ea5e9" strokeWidth="1.5" fill="none" />
      </g>
    );
  } else if (vt.includes("guillotin")) {
    const isFijaSup = vt.includes("fija_sup");
    const is90 = vt.includes("_90");
    const pT = 4;
    const zH = is90 ? 7 : 4;
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        {/* Hoja Superior */}
        <g>
          {renderGlassPanel(18 + pT, 18 + pT, 124 - pT * 2, 46 - pT - zH)}
          {is90 ? (
            <>
              {renderProfile(18, 18, pT, 46)}
              {renderProfile(142 - pT, 18, pT, 46)}
              {renderProfile(18 + pT, 18, 124 - pT * 2, pT)}
              {renderProfile(18 + pT, 18 + 46 - zH, 124 - pT * 2, zH, true)}
            </>
          ) : (
            renderLeafMiterTop90Bottom(18, 18, 124, 46, pT, pT)
          )}
          {!isFijaSup && (
            <path d="M 80 28 L 80 48 M 75 43 L 80 48 L 85 43" stroke="#0ea5e9" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          )}
        </g>
        {/* Hoja Inferior */}
        <g>
          {renderGlassPanel(18 + pT, 57 + pT, 124 - pT * 2, 45 - pT - zH)}
          {is90 ? (
            <>
              {renderProfile(18, 57, pT, 45)}
              {renderProfile(142 - pT, 57, pT, 45)}
              {renderProfile(18 + pT, 57, 124 - pT * 2, pT)}
              {renderProfile(18 + pT, 57 + 45 - zH, 124 - pT * 2, zH, true)}
            </>
          ) : (
            renderLeafMiterTop90Bottom(18, 57, 124, 45, pT, pT)
          )}
          <path d="M 80 91 L 80 71 M 75 76 L 80 71 L 85 76" stroke="#0ea5e9" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
      </g>
    );
  } else if (vt.includes("fixed") || vt.includes("fijo") || vt.includes("paño")) {
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        {renderGlassPanel(20, 20, 120, 80)}
      </g>
    );
  } else if (vt.includes("mosquitero")) {
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#4a5568" strokeWidth="2.5" rx="1" />
        <rect x="18" y="18" width="124" height="84" fill="#e2e8f0" stroke="#cbd5e1" strokeWidth="1" />
        {Array.from({ length: 12 }).map((_, idx) => (
          <line key={`lh-${idx}`} x1="18" y1={18 + (idx + 1) * 6.5} x2="142" y2={18 + (idx + 1) * 6.5} stroke="#94a3b8" strokeWidth="0.5" strokeDasharray="1,1" />
        ))}
        {Array.from({ length: 18 }).map((_, idx) => (
          <line key={`lv-${idx}`} x1={18 + (idx + 1) * 6.5} y1="18" x2={18 + (idx + 1) * 6.5} y2="102" stroke="#94a3b8" strokeWidth="0.5" strokeDasharray="1,1" />
        ))}
      </g>
    );
  } else if (vt.includes("tubo")) {
    const isHoriz = vt.includes("h");
    content = (
      <g>
        <defs>
          <linearGradient id="metallic" x1="0%" y1="0%" x2={isHoriz ? "0%" : "100%"} y2={isHoriz ? "100%" : "0%"}>
            <stop offset="0%" stopColor="#475569" />
            <stop offset="50%" stopColor="#94a3b8" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
        </defs>
        {isHoriz ? (
          <rect x="15" y="45" width="130" height="30" fill="url(#metallic)" stroke="#1e293b" strokeWidth="2.5" rx="2" />
        ) : (
          <rect x="65" y="15" width="30" height="90" fill="url(#metallic)" stroke="#1e293b" strokeWidth="2.5" rx="2" />
        )}
      </g>
    );
  } else if (vt.includes("projecting") || vt.includes("desplazable")) {
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#334155" strokeWidth="3" rx="2" />
        {renderGlassPanel(22, 22, 116, 76)}
        {drawOpeningTri(22, 22, 138, 22, 80, 98)}
        <path d="M 80 98 L 80 110" stroke="#0ea5e9" strokeWidth="1.5" strokeDasharray="2,2" />
      </g>
    );
  } else {
    content = (
      <g>
        <rect x="15" y="15" width="130" height="90" fill="#f8fafc" stroke="#475569" strokeWidth="3" rx="2" />
        {renderGlassPanel(20, 20, 120, 80)}
        <path d="M 20 20 L 140 100 M 140 20 L 20 100" stroke="#cbd5e1" strokeWidth="1" />
      </g>
    );
  }

  return (
    <svg width="100%" height="100%" viewBox="0 0 160 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      {content}
    </svg>
  );
};

interface Props {
  recipes: ProductRecipe[];
  setRecipes: (
    updater: ProductRecipe[] | ((prev: ProductRecipe[]) => ProductRecipe[]),
  ) => void;
  aluminum: AluminumProfile[];
  setAluminum?: React.Dispatch<React.SetStateAction<AluminumProfile[]>>;
  accessories: Accessory[];
  setAccessories?: React.Dispatch<React.SetStateAction<Accessory[]>>;
  customVisualTypes: CustomVisualType[];
  setCustomVisualTypes: (data: CustomVisualType[]) => void;
  glasses: Glass[];
  treatments: Treatment[];
  dvhInputs: DVHInput[];
  config: GlobalConfig;
  userId?: string;
}
const DEFAULT_VISUAL_TYPES: CustomVisualType[] = [
  {
    id: "banderola",
    label: "BANDEROLA",
    description: "Abre arriba (interior). Marco + Hoja.",
  },
  {
    id: "ventiluz",
    label: "VENTILUZ",
    description: "Abre abajo (exterior). Marco + Hoja.",
  },
  {
    id: "tilt_turn",
    label: "OSCILOBATIENTE",
    description: "Doble apertura. Marco + Hoja.",
  },
  {
    id: "swing_door",
    label: "PUERTA DE REBATIR 1H",
    description: "Marco completo con dintel. Hoja rebatible.",
  },
  {
    id: "double_swing_door",
    label: "PUERTA DE REBATIR 2H",
    description: "Marco completo con dintel. 2 Hojas rebatibles.",
  },
  {
    id: "triple_swing_door_zocalo",
    label: "PUERTA DE REBATIR 3H C/ZÓCALO",
    description: "Marco completo con dintel. 3 Hojas con zócalo de puerta.",
  },
  {
    id: "four_swing_door",
    label: "PUERTA DE REBATIR 4H",
    description: "Marco completo con dintel. 4 Hojas rebatibles.",
  },
  {
    id: "swing_door_45_no_umbral",
    label: "PUERTA 1H 45° S/UMBRAL",
    description:
      "Marco 45° sin umbral. Hoja 45° arriba / 90° abajo con Zócalo.",
  },
  {
    id: "double_swing_door_45_no_umbral",
    label: "PUERTA 2H 45° S/UMBRAL",
    description:
      "Marco 45° sin umbral. 2 Hojas 45° arriba / 90° abajo con Zócalo.",
  },
  {
    id: "swing_door_45_no_dintel",
    label: "PUERTA 1H 45° SIN DINTEL",
    description: "Marco lateral 45°. Hoja 45° arriba / 90° abajo con Zócalo.",
  },
  {
    id: "double_swing_door_45_no_dintel",
    label: "PUERTA 2H 45° SIN DINTEL",
    description:
      "Marco lateral 45°. 2 Hojas 45° arriba / 90° abajo con Zócalo.",
  },
  {
    id: "swing_v",
    label: "V. DE REBATIR",
    description: "Ventana de abrir tradicional.",
  },
  {
    id: "double_swing_v_45",
    label: "V. DE REBATIR 2H 45°",
    description: "Ventana de abrir 2 hojas con corte a 45°.",
  },
  {
    id: "projecting",
    label: "DESPLAZABLE",
    description: "Apertura proyectante exterior.",
  },
  { id: "fixed", label: "PAÑO FIJO", description: "Marco perimetral fijo." },
  {
    id: "mosquitero",
    label: "MOSQUITERO",
    description: "Sistema de tela mosquitera.",
  },
  {
    id: "mampara_fija",
    label: "MAMPARA FIJA",
    description: "Perfil en L (izquierda y abajo).",
  },
  {
    id: "mampara_rebatir",
    label: "MAMPARA REBATIR",
    description: "Perfil vertical lateral únicamente.",
  },
  {
    id: "mampara_corrediza_2h",
    label: "MAMPARA CORREDIZA 2H",
    description: "2 hojas de vidrio y perfil solo arriba.",
  },
  {
    id: "vidrio_solo",
    label: "VIDRIOS",
    description: "Sin perfiles perimetrales (vidrio puro).",
  },
  {
    id: "puerta_zocalon",
    label: "PUERTA ZOCALON",
    description: "Zócalos altos arriba/abajo + Lateral vertical.",
  },
  {
    id: "pf_zocalon",
    label: "PAÑO FIJO ZOCALON",
    description: "Zócalos altos arriba y abajo.",
  },
  {
    id: "sliding_2_45",
    label: "V.CORREDIZA 2H 45°",
    description: "2 hojas corte 45°.",
  },
  {
    id: "sliding_3_45",
    label: "V.CORREDIZA 3H 45°",
    description: "3 hojas corte 45°.",
  },
  {
    id: "sliding_4_45",
    label: "V.CORREDIZA 4H 45°",
    description: "4 hojas corte 45°.",
  },
  {
    id: "sliding_2_90_low",
    label: "V.CORREDIZA 2H 90° zocalo bajo",
    description: "2 hojas 90° zócalo bajo.",
  },
  {
    id: "sliding_2_90_high",
    label: "V.CORREDIZA 2H 90° zocalo alto",
    description: "2 hojas 90° zócalo alto.",
  },
  {
    id: "sliding_3_90_low",
    label: "V.CORREDIZA 3H 90° zocalo bajo",
    description: "3 hojas 90° zócalo bajo.",
  },
  {
    id: "sliding_3_90_high",
    label: "V.CORREDIZA 3H 90° zocalo alto",
    description: "3 hojas 90° zócalo alto.",
  },
  {
    id: "sliding_4_90_low",
    label: "V.CORREDIZA 4H 90° zocalo bajo",
    description: "4 hojas 90° zócalo bajo.",
  },
  {
    id: "sliding_4_90_high",
    label: "V.CORREDIZA 4H 90° zocalo alto",
    description: "4 hojas 90° zócalo alto.",
  },
  {
    id: "sliding_2_45_90_low",
    label: "V.CORREDIZA 2H (M45/H90) Z.BAJO",
    description: "Marco a 45°, Hojas a 90°. Zócalo bajo.",
  },
  {
    id: "sliding_2_45_90_high",
    label: "V.CORREDIZA 2H (M45/H90) Z.ALTO",
    description: "Marco a 45°, Hojas a 90°. Zócalo alto.",
  },
  {
    id: "sliding_3_45_90_low",
    label: "V.CORREDIZA 3H (M45/H90) Z.BAJO",
    description: "Marco a 45°, Hojas a 90°. Zócalo bajo.",
  },
  {
    id: "sliding_3_45_90_high",
    label: "V.CORREDIZA 3H (M45/H90) Z.ALTO",
    description: "Marco a 45°, Hojas a 90°. Zócalo alto.",
  },
  {
    id: "sliding_4_45_90_low",
    label: "V.CORREDIZA 4H (M45/H90) Z.BAJO",
    description: "Marco a 45°, Hojas a 90°. Zócalo bajo.",
  },
  {
    id: "sliding_4_45_90_high",
    label: "V.CORREDIZA 4H (M45/H90) Z.ALTO",
    description: "Marco a 45°, Hojas a 90°. Zócalo alto.",
  },
  {
    id: "mampara_vidrio_corrediza",
    label: "MAMPARA VIDRIO CORREDIZA",
    description:
      "Riel superior con hojas de vidrio solapadas sin marco inferior.",
  },
  {
    id: "tubo_h",
    label: "TUBO HORIZONTAL",
    description: "Perfil único dispuesto de forma horizontal.",
  },
  {
    id: "tubo_v",
    label: "TUBO VERTICAL",
    description: "Perfil único dispuesto de forma vertical.",
  },
  {
    id: "baranda_poste_alto",
    label: "BARANDA POSTE ALTO",
    description: "Vidrio con poste alto lateral.",
  },
  {
    id: "baranda_poste_alto_pasamano",
    label: "BARANDA POSTE ALTO PASAMANO",
    description: "Vidrio con poste alto lateral y pasamano superior.",
  },
  {
    id: "baranda_mini_poste",
    label: "BARANDA MINI POSTE",
    description: "Vidrio con dos mini postes inferiores.",
  },
  {
    id: "guillotina",
    label: "V. GUILLOTINA 2H 45°",
    description: "2 hojas verticales (sube y baja). Marco y hojas a 45°.",
  },
  {
    id: "guillotina_90",
    label: "V. GUILLOTINA 2H 90°",
    description: "2 hojas verticales a 90° (sube y baja).",
  },
  {
    id: "guillotina_fija_sup",
    label: "V. GUILLOTINA (SUP. FIJA / INF. MÓVIL)",
    description: "Hoja superior fija y hoja inferior corrediza vertical.",
  },
  {
    id: "baranda_mini_poste_pasamano",
    label: "BARANDA MINI POSTE Y PASAMANO",
    description: "Vidrio con dos mini postes inferiores y pasamano superior.",
  },
];
export const COMPLEMENTARY_CATEGORIES: {
  id: ComplementaryCategory;
  label: string;
  iconText: string;
  defaultRef: "module" | "leaf" | "glass_pane";
  description: string;
  defaultTrigger: "switch" | "dimension" | "glass_type" | "always" | "manual";
  defaultLabel: string;
}[] = [
  {
    id: "mosquitero",
    label: "Mosquitero (Corredizo, Fijo, Enrollable)",
    iconText: "🦟",
    defaultRef: "leaf",
    description: "Marco de mosquitero y tela instalada sobre hojas o guías exteriores.",
    defaultTrigger: "switch",
    defaultLabel: "Incluir Mosquitero",
  },
  {
    id: "dvh",
    label: "Cámara DVH / Doble Vidriado",
    iconText: "🪟",
    defaultRef: "glass_pane",
    description: "Perfil separador, sales desecantes y selladores para unidades de doble vidrio.",
    defaultTrigger: "glass_type",
    defaultLabel: "Cámara DVH",
  },
  {
    id: "cortina_persiana",
    label: "Persiana / Cortina de Enrollar",
    iconText: "🪟",
    defaultRef: "module",
    description: "Cajón compacto, guías laterales y paño de lamas de persiana.",
    defaultTrigger: "switch",
    defaultLabel: "Incluir Cortina de Enrollar",
  },
  {
    id: "premarco",
    label: "Premarco y Grampas de Anclaje",
    iconText: "🏗️",
    defaultRef: "module",
    description: "Perfiles de aluminio para fijación previa en mampostería.",
    defaultTrigger: "switch",
    defaultLabel: "Incluir Premarco",
  },
  {
    id: "tapajuntas_contramarco",
    label: "Contramarco / Tapajuntas Perimetral",
    iconText: "📐",
    defaultRef: "module",
    description: "Embellecedor perimetral para cubrir la unión entre el marco y la pared.",
    defaultTrigger: "switch",
    defaultLabel: "Incluir Tapajuntas",
  },
  {
    id: "refuerzo_inercial",
    label: "Refuerzo Inercial / Poste de Acople",
    iconText: "🏛️",
    defaultRef: "module",
    description: "Tubo o perfil reforzado para resistir cargas de viento en grandes luces.",
    defaultTrigger: "dimension",
    defaultLabel: "Refuerzo Estructural",
  },
  {
    id: "baranda_pasamanos",
    label: "Pasamanos y Soportes de Baranda",
    iconText: "🪜",
    defaultRef: "module",
    description: "Pasamanos superior y conectores de seguridad para barandas.",
    defaultTrigger: "always",
    defaultLabel: "Pasamanos Superior",
  },
  {
    id: "cierre_seguridad",
    label: "Cierre Multipunto / Accesorios Especiales",
    iconText: "🔒",
    defaultRef: "leaf",
    description: "Herrajes perimetrales o de seguridad adicionales.",
    defaultTrigger: "switch",
    defaultLabel: "Cierre Multipunto",
  },
  {
    id: "subestructura_personalizada",
    label: "Otra Subestructura Personalizada",
    iconText: "🧩",
    defaultRef: "module",
    description: "Cualquier complemento modular o auxiliar diseñado a medida.",
    defaultTrigger: "manual",
    defaultLabel: "Complemento Personalizado",
  },
];

export const getActivationRuleSummary = (rule?: ComplementActivationRule): string => {
  if (!rule || !rule.triggerType) {
    return "Activación manual / Sin condición configurada";
  }
  switch (rule.triggerType) {
    case "switch":
      return `Con interruptor "${rule.switchLabel || "Incluir Complemento"}" (${rule.defaultActiveInQuoter ? "Activo por defecto" : "Opcional"})`;
    case "dimension": {
      const parts: string[] = [];
      if (rule.minWidth) parts.push(`Ancho W ≥ ${rule.minWidth}mm`);
      if (rule.minHeight) parts.push(`Alto H ≥ ${rule.minHeight}mm`);
      if (rule.minArea) parts.push(`Área ≥ ${rule.minArea}m²`);
      return parts.length > 0 ? `Automático si ${parts.join(" o ")}` : "Automático por dimensiones";
    }
    case "glass_type":
      return "Automático si la abertura usa Vidrio DVH";
    case "always":
      return "Siempre activo (Obligatorio en tipologías compatibles)";
    case "manual":
      return "Selección manual a demanda en el cotizador";
    default:
      return "Condición personalizada";
  }
};

const ProductRecipeEditor: React.FC<Props> = ({
  recipes,
  setRecipes,
  aluminum,
  setAluminum,
  accessories,
  setAccessories,
  customVisualTypes,
  config,
  userId,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState("");
  const [recipeTypeFilter, setRecipeTypeFilter] = useState<"all" | "standard" | "complementary">("all");
  const [isNewRecipeModalOpen, setIsNewRecipeModalOpen] = useState(false);
  const [isActivationModalOpen, setIsActivationModalOpen] = useState(false);
  const [isReportImporterOpen, setIsReportImporterOpen] = useState(false);
  const [isSidebarMenuOpen, setIsSidebarMenuOpen] = useState(false);
  const [showWarning, setShowWarning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);
  const sidebarMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isSidebarMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (sidebarMenuRef.current && !sidebarMenuRef.current.contains(event.target as Node)) {
        setIsSidebarMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isSidebarMenuOpen]);

  const handleCreateMissingMaterials = async (
    missingProfiles: Array<{
      code: string;
      detail: string;
      weightPerMeter: number;
      thickness: number;
    }>,
    missingAccessories: Array<{
      code: string;
      detail: string;
    }>,
  ) => {
    const now = Date.now();
    const createdProfiles: AluminumProfile[] = missingProfiles.map((mp, idx) => ({
      id: `alu-imp-${now}-${idx}`,
      code: mp.code,
      detail: mp.detail,
      weightPerMeter: mp.weightPerMeter,
      barLength: 6000,
      treatmentCost: 0,
      thickness: mp.thickness,
    }));

    const createdAccessories: Accessory[] = missingAccessories.map((ma, idx) => ({
      id: `acc-imp-${now}-${idx}`,
      code: ma.code,
      detail: ma.detail,
      unitPrice: 0,
    }));

    if (createdProfiles.length > 0 && setAluminum) {
      setAluminum((prev) => [...prev, ...createdProfiles]);
      if (isSupabaseConfigured && userId) {
        const rows = createdProfiles.map((p) => ({
          user_id: userId,
          master_ref: p.id,
          code: p.code,
          detail: p.detail,
          weight_per_meter: p.weightPerMeter,
          bar_length: p.barLength,
          treatment_cost: p.treatmentCost,
          thickness: p.thickness,
        }));
        const { error } = await supabase
          .from("materiales_perfiles_usuario")
          .upsert(rows, { onConflict: "user_id,master_ref" });
        if (error) console.warn("Aviso al guardar perfiles creados:", error.message);
      }
    }

    if (createdAccessories.length > 0 && setAccessories) {
      setAccessories((prev) => [...prev, ...createdAccessories]);
      if (isSupabaseConfigured && userId) {
        const rows = createdAccessories.map((a) => ({
          user_id: userId,
          master_ref: a.id,
          code: a.code,
          detail: a.detail,
          unit_price: a.unitPrice,
        }));
        const { error } = await supabase
          .from("materiales_accesorios_usuario")
          .upsert(rows, { onConflict: "user_id,master_ref" });
        if (error) console.warn("Aviso al guardar accesorios creados:", error.message);
      }
    }

    return { createdProfiles, createdAccessories };
  };

  const handleImportRecipeFromReport = async (newRecipe: ProductRecipe) => {
    setRecipes((prev) => [...prev, newRecipe]);
    setEditingId(newRecipe.id);
    if (isSupabaseConfigured && userId) {
      try {
        const row: Record<string, any> = {
          user_id: userId,
          master_ref: newRecipe.id,
          name: newRecipe.name || "Sin nombre",
          jamba_1_lado_mm:
            newRecipe.jamba1LadoMm !== undefined &&
            newRecipe.jamba1LadoMm !== null &&
            Number.isFinite(Number(newRecipe.jamba1LadoMm))
              ? Number(newRecipe.jamba1LadoMm)
              : null,
          data: newRecipe,
        };
        const { error } = await supabase
          .from("recetas_usuario")
          .upsert([row], { onConflict: "user_id,master_ref" });
        if (
          error &&
          (error.code === "42703" ||
            error.code === "PGRST204" ||
            /jamba_1_lado_mm/i.test(error.message || ""))
        ) {
          const { jamba_1_lado_mm: _omit, ...fallbackRow } = row;
          await supabase
            .from("recetas_usuario")
            .upsert([fallbackRow], { onConflict: "user_id,master_ref" });
        }
      } catch (err: any) {
        console.warn("Aviso al sincronizar receta importada:", err?.message || err);
      }
    }
  };

  const createRecipe = (isComp: boolean) => {
    const defaultCat = COMPLEMENTARY_CATEGORIES[0];
    const newRecipe: ProductRecipe = {
      id: Date.now().toString(),
      name: isComp ? "NUEVA RECETA COMPLEMENTARIA" : "NUEVA CARPINTERÍA",
      line: isComp ? "UNIVERSAL" : "LÍNEA BASE",
      type: isComp ? "Complementaria" : "Ventana",
      isComplementary: isComp,
      recipeNature: isComp ? "complementary" : "standard",
      complementCategory: isComp ? "mosquitero" : undefined,
      complementaryType: isComp ? "mosquitero" : undefined,
      compatibleTypologies: isComp ? ["Ventana", "Puerta"] : undefined,
      dimensionReference: isComp ? "leaf" : undefined,
      activationRule: isComp
        ? {
            triggerType: "switch",
            switchLabel: "Incluir Complemento",
            defaultActiveInQuoter: false,
          }
        : undefined,
      visualType: isComp ? undefined : "sliding_2_45",
      profiles: [],
      accessories: [],
      glassFormulaW: "W - 50",
      glassFormulaH: "H - 50",
      isLocked: false,
      jamba_1_lado_mm: 0,
      jamba1LadoMm: 0,
      transomThickness: 100,
    };
    setRecipes([...recipes, newRecipe]);
    setEditingId(newRecipe.id);
    setIsNewRecipeModalOpen(false);
  };

  const addNewRecipe = () => {
    setIsNewRecipeModalOpen(true);
  };
  const updateRecipe = (id: string, data: Partial<ProductRecipe>) =>
    setRecipes(recipes.map((r) => (r.id === id ? { ...r, ...data } : r)));
  const handleSelectRecipe = (id: string) => {
    const recipe = recipes.find((r) => r.id === id);
    if (recipe) {
      setShowWarning(true);
      setEditingId(id);
    }
  };
  const handleSaveManual = async () => {
    if (!editingId || !recipe) return;
    setIsSaving(true);
    if (isSupabaseConfigured && userId) {
      try {
        const recetaFormateada: Record<string, any> = {
          user_id: userId,
          master_ref: recipe.id,
          name: recipe.name || "Sin nombre",
          jamba_1_lado_mm:
            recipe.jamba1LadoMm !== undefined &&
            recipe.jamba1LadoMm !== null &&
            Number.isFinite(Number(recipe.jamba1LadoMm))
              ? Number(recipe.jamba1LadoMm)
              : null,
          data: recipe,
        };
        let { error } = await supabase
          .from("recetas_usuario")
          .upsert([recetaFormateada], { onConflict: "user_id,master_ref" });
        if (
          error &&
          (error.code === "42703" ||
            error.code === "PGRST204" ||
            /jamba_1_lado_mm/i.test(error.message || ""))
        ) {
          const { jamba_1_lado_mm: _omit, ...fallbackRow } = recetaFormateada;
          const retry = await supabase
            .from("recetas_usuario")
            .upsert([fallbackRow], { onConflict: "user_id,master_ref" });
          error = retry.error;
        }
        if (error) throw error;
        console.log("Receta sincronizada con la nube con éxito.");
      } catch (err: any) {
        console.error(
          "Error al guardar receta en la nube:",
          err?.message || err,
        );
        let errorMsg = "Error al sincronizar con la nube";
        if (err?.message === "Failed to fetch") {
          errorMsg =
            "CONEXIÓN FALLIDA:\nNo se pudo contactar con Supabase. Verifica tu conexión a internet o si el proyecto de Supabase está activo.";
        } else if (err?.code === "42P01") {
          errorMsg =
            "TABLA NO ENCONTRADA:\nLa tabla 'recetas_usuario' no existe. Debes ejecutar el script de migración en Supabase.";
        } else {
          errorMsg += ": " + (err?.message || "Error desconocido");
        }
        alert(errorMsg);
      }
    }
    setTimeout(() => setIsSaving(false), 2000);
  };
  const recipe = recipes.find((r) => r.id === editingId);
  const filteredRecipes = useMemo(() => {
    return [...recipes]
      .filter((r) => {
        const isComp = isComplementaryRecipe(r);
        if (recipeTypeFilter === "standard" && isComp) return false;
        if (recipeTypeFilter === "complementary" && !isComp) return false;
        return (
          (r.name || "")
            .toLowerCase()
            .includes((searchFilter || "").toLowerCase()) ||
          (r.line || "")
            .toLowerCase()
            .includes((searchFilter || "").toLowerCase())
        );
      })
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [recipes, searchFilter, recipeTypeFilter]);
  const handleExportRecipes = () => {
    // Enriquecer las recetas con los códigos de perfiles y accesorios para que al importar en otra cuenta se puedan vincular
    const enrichedRecipes = recipes.map((r) => ({
      ...r,
      _defaultTransomProfileCode: aluminum.find(
        (a) => a.id === r.defaultTransomProfileId,
      )?.code,
      _defaultTapajuntasProfileCode: aluminum.find(
        (a) => a.id === r.defaultTapajuntasProfileId,
      )?.code,
      _defaultCouplingProfileCode: aluminum.find(
        (a) => a.id === r.defaultCouplingProfileId,
      )?.code,
      _mosquiteroProfileCode: aluminum.find(
        (a) => a.id === r.mosquiteroProfileId,
      )?.code,
      profiles: r.profiles.map((rp) => ({
        ...rp,
        _profileCode: aluminum.find((a) => a.id === rp.profileId)?.code,
        _glazingBeadOptionsCodes: rp.glazingBeadOptions
          ?.map((id) => aluminum.find((a) => a.id === id)?.code)
          .filter(Boolean),
      })),
      accessories: r.accessories.map((ra) => ({
        ...ra,
        _accessoryCode: accessories.find((a) => a.id === ra.accessoryId)?.code,
      })),
    }));
    const dataStr = JSON.stringify(enrichedRecipes, null, 2);
    const dataUri =
      "data:application/json;charset=utf-8," + encodeURIComponent(dataStr);
    const linkElement = document.createElement("a");
    linkElement.setAttribute("href", dataUri);
    linkElement.setAttribute(
      "download",
      `Libreria_Arista_${new Date().toISOString().split("T")[0]}.json`,
    );
    linkElement.click();
  };
  const handleImportRecipes = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const imported = JSON.parse(evt.target?.result as string) as any[];
        if (Array.isArray(imported)) {
          const missingProfiles = new Set<string>();
          const missingAccessories = new Set<string>();
          const checkAlu = (code?: string, id?: string) => {
            if (!code && !id) return true;
            if (code) {
              const found = aluminum.find(
                (a) =>
                  a.code.trim().toUpperCase() === code.trim().toUpperCase(),
              );
              if (found) return true;
              missingProfiles.add(code);
              return false;
            }
            if (id) {
              const found = aluminum.some((a) => a.id === id);
              if (found) return true;
              missingProfiles.add(`ID:${id}`);
              return false;
            }
            return false;
          };
          const checkAcc = (code?: string, id?: string) => {
            if (!code && !id) return true;
            if (code) {
              const found = accessories.find(
                (a) =>
                  a.code.trim().toUpperCase() === code.trim().toUpperCase(),
              );
              if (found) return true;
              missingAccessories.add(code);
              return false;
            }
            if (id) {
              const found = accessories.some((a) => a.id === id);
              if (found) return true;
              missingAccessories.add(`ID:${id}`);
              return false;
            }
            return false;
          };
          /* 1. Pre-validación estricta */ imported.forEach((r) => {
            checkAlu(r._defaultTransomProfileCode, r.defaultTransomProfileId);
            checkAlu(
              r._defaultTapajuntasProfileCode,
              r.defaultTapajuntasProfileId,
            );
            checkAlu(r._defaultCouplingProfileCode, r.defaultCouplingProfileId);
            checkAlu(r._mosquiteroProfileCode, r.mosquiteroProfileId);
            r.profiles?.forEach((rp: any) => {
              checkAlu(rp._profileCode, rp.profileId);
              rp._glazingBeadOptionsCodes?.forEach((c: string) => checkAlu(c));
            });
            r.accessories?.forEach((ra: any) => {
              checkAcc(ra._accessoryCode, ra.accessoryId);
            });
          });
          if (missingProfiles.size > 0 || missingAccessories.size > 0) {
            let errorMsg =
              "IMPORTACIÓN RECHAZADA.\n\nFaltan los siguientes elementos en tu base de datos local:\n";
            if (missingProfiles.size > 0) {
              errorMsg += `\nPERFILES DE ALUMINIO FALTANTES:\n- ${Array.from(missingProfiles).join("\n- ")}\n`;
            }
            if (missingAccessories.size > 0) {
              errorMsg += `\nACCESORIOS FALTANTES:\n- ${Array.from(missingAccessories).join("\n- ")}\n`;
            }
            errorMsg +=
              "\nDebes crear estos códigos exactos en tu base de datos antes de importar las recetas.";
            alert(errorMsg);
            if (importFileRef.current) importFileRef.current.value = "";
            return; /* Abortar importación */
          }
          /* 2. Mapeo estricto */ const getAluId = (
            code?: string,
            id?: string,
          ) => {
            if (code)
              return aluminum.find(
                (a) =>
                  a.code.trim().toUpperCase() === code.trim().toUpperCase(),
              )!.id;
            return id;
          };
          const getAccId = (code?: string, id?: string) => {
            if (code)
              return accessories.find(
                (a) =>
                  a.code.trim().toUpperCase() === code.trim().toUpperCase(),
              )!.id;
            return id;
          };
          const mappedRecipes = imported.map((r) => {
            const newRecipe = {
              ...r,
              id: r.id.includes("-imp-")
                ? r.id
                : `${r.id}-imp-${Date.now().toString().slice(-4)}`,
              defaultTransomProfileId: r._defaultTransomProfileCode
                ? getAluId(r._defaultTransomProfileCode)
                : r.defaultTransomProfileId,
              defaultTapajuntasProfileId: r._defaultTapajuntasProfileCode
                ? getAluId(r._defaultTapajuntasProfileCode)
                : r.defaultTapajuntasProfileId,
              defaultCouplingProfileId: r._defaultCouplingProfileCode
                ? getAluId(r._defaultCouplingProfileCode)
                : r.defaultCouplingProfileId,
              mosquiteroProfileId: r._mosquiteroProfileCode
                ? getAluId(r._mosquiteroProfileCode)
                : r.mosquiteroProfileId,
              profiles: r.profiles.map((rp: any) => {
                const newProfileId = getAluId(rp._profileCode, rp.profileId);
                const newGlazingBeadOptions = rp._glazingBeadOptionsCodes
                  ? rp._glazingBeadOptionsCodes
                      .map((c: string) => getAluId(c))
                      .filter(Boolean)
                  : rp.glazingBeadOptions;
                const { _profileCode, _glazingBeadOptionsCodes, ...cleanRp } =
                  rp;
                return {
                  ...cleanRp,
                  profileId: newProfileId,
                  glazingBeadOptions: newGlazingBeadOptions,
                };
              }),
              accessories: (r.accessories || []).map((ra: any) => {
                const newAccessoryId = getAccId(
                  ra._accessoryCode,
                  ra.accessoryId,
                );
                const { _accessoryCode, ...cleanRa } = ra;
                return { ...cleanRa, accessoryId: newAccessoryId };
              }),
            };
            delete newRecipe._defaultTransomProfileCode;
            delete newRecipe._defaultTapajuntasProfileCode;
            delete newRecipe._defaultCouplingProfileCode;
            delete newRecipe._mosquiteroProfileCode;
            return newRecipe as ProductRecipe;
          });
          setRecipes([...recipes, ...mappedRecipes]);
          alert(
            "Importación exitosa. Todos los perfiles y accesorios fueron vinculados correctamente.",
          );
        }
      } catch (err: any) {
        console.error("Error al importar librería (msg):", err?.message || err);
        alert("Error al importar librería. El archivo podría estar corrupto.");
      }
      if (importFileRef.current) importFileRef.current.value = "";
    };
    reader.readAsText(file);
  };
  const handleDeleteAllRecipes = () => {
    if (
      confirm(
        "¿Estás seguro de que deseas eliminar TODAS las ingenierías/recetas? Esta acción no se puede deshacer y borrará toda tu librería actual.",
      )
    ) {
      setRecipes([]);
      setEditingId(null);
    }
  };

  const handleRemoveDuplicates = async () => {
    const uniqueRecipes: ProductRecipe[] = [];
    const seenNames = new Set<string>();

    recipes.forEach((recipe) => {
      const normalizedName = (recipe.name || "").trim().toLowerCase();
      if (!seenNames.has(normalizedName)) {
        seenNames.add(normalizedName);
        uniqueRecipes.push(recipe);
      }
    });

    if (uniqueRecipes.length < recipes.length) {
      const deletedRecipes = recipes.filter((r) => !uniqueRecipes.includes(r));
      setRecipes(uniqueRecipes);

      if (isSupabaseConfigured && userId) {
        const idsToDelete = deletedRecipes.map((r) => r.id);
        try {
          const { error } = await supabase
            .from("recetas_usuario")
            .delete()
            .eq("user_id", userId)
            .in("master_ref", idsToDelete);

          if (error) throw error;
        } catch (e) {
          console.error("Error al eliminar duplicados de la BD", e);
          alert("Hubo un error al sincronizar la eliminación con la base de datos.");
        }
      }
      alert(
        `Se han eliminado ${recipes.length - uniqueRecipes.length} recetas duplicadas.`,
      );
    } else {
      alert("No se encontraron recetas duplicadas por nombre.");
    }
  };
  const isTubeType =
    recipe?.visualType === "tubo_h" || recipe?.visualType === "tubo_v";
  return (
    <div className="flex flex-col lg:flex-row h-full gap-6 animate-in fade-in duration-500 overflow-y-auto lg:overflow-hidden pb-20 lg:pb-0">
      {showWarning && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] p-8 shadow-2xl border-2 border-amber-100 text-center space-y-6">
            <div className="w-16 h-16 bg-amber-100 rounded-2xl flex items-center justify-center text-amber-600 mx-auto shadow-lg">
              <AlertTriangle size={32} />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black uppercase text-slate-800 tracking-tighter">
                Precaución de Ingeniería
              </h3>
              <p className="text-xs text-slate-500 font-medium leading-relaxed">
                Vas a acceder a un sistema con fórmulas de cálculo validadas.
                <br />
                <span className="font-black text-amber-600">
                  Cualquier cambio accidental en las variables afectará la
                  producción y costos.
                </span>
              </p>
            </div>
            <button
              onClick={() => setShowWarning(false)}
              className="w-full bg-slate-900 text-white font-black py-4 rounded-2xl uppercase text-[10px] tracking-widest shadow-xl hover:bg-indigo-600 transition-all"
            >
              Entendido, Acceder a Edición
            </button>
          </div>
        </div>
      )}

      {/* Modal de Nueva Ingeniería con 2 opciones */}
      {isNewRecipeModalOpen && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] p-6 lg:p-8 shadow-2xl border border-slate-100 space-y-6 relative animate-in zoom-in-95 duration-200">
            <button
              onClick={() => setIsNewRecipeModalOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <X size={20} />
            </button>

            <div className="text-center space-y-2">
              <div className="inline-flex items-center justify-center w-12 h-12 bg-sky-100 text-sky-600 rounded-2xl mb-1 shadow-sm">
                <Plus size={24} />
              </div>
              <h3 className="text-xl font-black uppercase text-slate-800 tracking-tight">
                Nueva Ingeniería
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                Selecciona el tipo de receta que deseas diseñar y configurar:
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 pt-2">
              {/* Opción 1: Receta de Tipología (Estándar) */}
              <button
                onClick={() => createRecipe(false)}
                className="group text-left p-5 rounded-2xl border-2 border-sky-200 bg-sky-50/60 hover:bg-sky-100/80 hover:border-sky-500 transition-all shadow-sm flex items-start gap-4 active:scale-[0.98]"
              >
                <div className="w-12 h-12 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0 shadow-md group-hover:scale-105 transition-transform">
                  <Shapes size={24} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-black text-sm uppercase text-sky-950">
                      1. Receta de Tipología
                    </span>
                    <span className="text-[9px] font-black uppercase bg-sky-200 text-sky-800 px-2 py-0.5 rounded-full">
                      Estándar
                    </span>
                  </div>
                  <p className="text-[11px] text-sky-800 font-medium leading-relaxed">
                    Ventanas (corredizas, batientes, oscilobatientes), puertas, paños fijos, banderolas y mamparas que se cotizan como aberturas principales.
                  </p>
                </div>
              </button>

              {/* Opción 2: Receta Complementaria */}
              <button
                onClick={() => createRecipe(true)}
                className="group text-left p-5 rounded-2xl border-2 border-purple-300 bg-purple-50/70 hover:bg-purple-100/90 hover:border-purple-600 transition-all shadow-sm flex items-start gap-4 active:scale-[0.98]"
              >
                <div className="w-12 h-12 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-md group-hover:scale-105 transition-transform">
                  <Layers size={24} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-black text-sm uppercase text-purple-950">
                      2. Receta Complementaria
                    </span>
                    <span className="text-[9px] font-black uppercase bg-purple-200 text-purple-800 px-2 py-0.5 rounded-full">
                      Estructura / Auxiliar
                    </span>
                  </div>
                  <p className="text-[11px] text-purple-800 font-medium leading-relaxed">
                    Subestructuras internas y auxiliares (DVH, mosquiteros integrados, cortinas de enrollar, premarcos) que complementan o se acoplan a una tipología.
                  </p>
                </div>
              </button>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setIsNewRecipeModalOpen(false)}
                className="px-5 py-2.5 rounded-xl text-slate-500 font-bold text-xs uppercase tracking-wider hover:bg-slate-100 transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="w-full lg:w-80 shrink-0 flex flex-col gap-4">
        <div className="bg-white border border-slate-200 rounded-[1.5rem] p-4 shadow-sm flex flex-col h-auto lg:h-[85vh] transition-colors">
          {/* Encabezado compacto + menú de herramientas */}
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 bg-sky-500 rounded-xl flex items-center justify-center text-white shadow-md shrink-0">
                <Shapes size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="text-[10px] font-black uppercase text-slate-800 tracking-widest truncate">
                  Sistemas Maestros
                </h3>
                <p className="text-[9px] font-bold text-slate-400">
                  {filteredRecipes.length} {filteredRecipes.length === 1 ? "receta" : "recetas"}
                  {filteredRecipes.length !== recipes.length ? ` de ${recipes.length}` : ""}
                </p>
              </div>
            </div>

            <div className="relative shrink-0" ref={sidebarMenuRef}>
              <button
                type="button"
                onClick={() => setIsSidebarMenuOpen((prev) => !prev)}
                title="Herramientas de biblioteca"
                className={`p-2 rounded-xl border transition-colors ${
                  isSidebarMenuOpen
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-800"
                }`}
              >
                <MoreVertical size={15} />
              </button>

              {isSidebarMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-52 bg-white border border-slate-200 rounded-2xl shadow-xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSidebarMenuOpen(false);
                      handleExportRecipes();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-[10px] font-black uppercase tracking-wider text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                  >
                    <Download size={13} className="text-slate-400" /> Exportar JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSidebarMenuOpen(false);
                      importFileRef.current?.click();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-[10px] font-black uppercase tracking-wider text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                  >
                    <Upload size={13} className="text-slate-400" /> Importar JSON
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setIsSidebarMenuOpen(false);
                      handleRemoveDuplicates();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-[10px] font-black uppercase tracking-wider text-amber-600 hover:bg-amber-50 flex items-center gap-2.5 transition-colors"
                  >
                    <Tag size={13} /> Eliminar Duplicadas
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSidebarMenuOpen(false);
                      handleDeleteAllRecipes();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-[10px] font-black uppercase tracking-wider text-red-600 hover:bg-red-50 flex items-center gap-2.5 transition-colors"
                  >
                    <Trash2 size={13} /> Eliminar Todas
                  </button>
                </div>
              )}
              <input
                type="file"
                ref={importFileRef}
                onChange={handleImportRecipes}
                className="hidden"
                accept=".json"
              />
            </div>
          </div>

          {/* Acciones principales compactas en 1 sola fila */}
          <div className="grid grid-cols-2 gap-1.5 mt-2.5 shrink-0">
            <button
              type="button"
              onClick={addNewRecipe}
              className="bg-slate-900 text-white font-black py-2.5 px-2.5 rounded-xl text-[9px] uppercase tracking-wider hover:bg-sky-500 transition-all flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Plus size={13} /> Nueva
            </button>
            <button
              type="button"
              onClick={() => setIsReportImporterOpen(true)}
              className="bg-sky-50 text-sky-700 font-black py-2.5 px-2.5 rounded-xl text-[9px] uppercase tracking-wider hover:bg-sky-100 border border-sky-200 transition-all flex items-center justify-center gap-1.5"
            >
              <ClipboardPaste size={13} /> Pegar Receta
            </button>
          </div>

          {/* Filtro de Pestañas: Todas / Tipologías / Complementarias */}
          <div className="grid grid-cols-3 bg-slate-100 p-1 rounded-xl gap-1 mt-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setRecipeTypeFilter("all")}
              className={`py-1.5 px-1 rounded-lg text-[8px] font-black uppercase tracking-wider transition-all text-center ${recipeTypeFilter === "all" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
            >
              Todas
            </button>
            <button
              type="button"
              onClick={() => setRecipeTypeFilter("standard")}
              className={`py-1.5 px-1 rounded-lg text-[8px] font-black uppercase tracking-wider transition-all text-center ${recipeTypeFilter === "standard" ? "bg-sky-500 text-white shadow-sm" : "text-slate-500 hover:text-sky-600"}`}
            >
              Tipologías
            </button>
            <button
              type="button"
              onClick={() => setRecipeTypeFilter("complementary")}
              className={`py-1.5 px-1 rounded-lg text-[8px] font-black uppercase tracking-wider transition-all text-center ${recipeTypeFilter === "complementary" ? "bg-purple-600 text-white shadow-sm" : "text-purple-600 hover:text-purple-800"}`}
            >
              Complem.
            </button>
          </div>

          {/* Buscador */}
          <div className="relative mt-2.5 shrink-0">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300"
              size={14}
            />
            <input
              className="w-full bg-slate-50 border border-slate-100 pl-9 pr-8 py-2 rounded-xl text-[10px] font-bold uppercase outline-none focus:border-sky-500 shadow-inner"
              placeholder="Filtrar por nombre o línea..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => setSearchFilter("")}
                title="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Lista de recetas con máximo espacio disponible */}
          <div className="flex-1 min-h-[260px] max-h-[50vh] lg:max-h-none overflow-y-auto custom-scrollbar space-y-2 pr-1 mt-3">
            {filteredRecipes.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4 text-slate-400">
                <Shapes size={24} className="mb-2 opacity-40" />
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Sin coincidencias
                </p>
                <p className="text-[10px] text-slate-400 mt-1">
                  Probá limpiar el filtro o cambiar de pestaña.
                </p>
              </div>
            ) : (
              filteredRecipes.map((r) => {
                const isComp = isComplementaryRecipe(r);
                const isSelected = editingId === r.id;

                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleSelectRecipe(r.id)}
                    className={`w-full text-left p-2.5 rounded-2xl border transition-all flex items-center gap-3 ${
                      isSelected
                        ? isComp
                          ? "bg-purple-600 border-purple-700 text-white shadow-md"
                          : "bg-sky-500 border-sky-600 text-white shadow-md"
                        : isComp
                          ? "bg-purple-50/70 border-purple-200 hover:border-purple-400 text-purple-950"
                          : "bg-white border-slate-100 hover:border-sky-200 text-slate-600"
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl border p-1 shrink-0 flex items-center justify-center transition-colors ${
                        isSelected
                          ? "bg-white/20 border-white/30"
                          : isComp
                            ? "bg-purple-100/90 border-purple-200 text-purple-700"
                            : "bg-slate-50 border-slate-100"
                      }`}
                    >
                      {isComp ? (
                        <Layers size={17} className={isSelected ? "text-white" : "text-purple-600"} />
                      ) : (
                        <RecipeIllustrationPreview visualType={r.visualType || ""} />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center mb-0.5">
                        <span
                          className={`text-[8px] font-black uppercase tracking-widest ${
                            isSelected
                              ? isComp
                                ? "text-purple-200"
                                : "text-sky-200"
                              : isComp
                                ? "text-purple-600 font-bold"
                                : "text-sky-600"
                          }`}
                        >
                          {isComp ? "⚡ COMPLEMENTARIA" : r.line}
                        </span>
                      </div>
                      <span className="text-[11px] font-black uppercase truncate block">
                        {r.name}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
      <div className="flex-1 min-w-0">
        {recipe ? (
          <div className={`bg-white border border-slate-200 rounded-[2rem] lg:rounded-[2.5rem] p-4 lg:p-8 shadow-sm h-auto lg:h-[85vh] overflow-y-auto custom-scrollbar space-y-6 lg:space-y-8 transition-colors ${
            isComplementaryRecipe(recipe)
              ? "border-t-8 border-t-purple-600"
              : "border-t-8 border-t-sky-500"
          }`}>
            <div className="flex flex-col lg:flex-row gap-6 items-stretch">
              {/* Illustration Preview Side-Box (Top Left) - Solo para Tipologías Estándar */}
              {!isComplementaryRecipe(recipe) && (
                <div className="w-full lg:w-48 shrink-0 bg-slate-50 border border-slate-200 rounded-[2rem] p-5 flex flex-col shadow-inner relative border-t-4 border-t-sky-400">
                  <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider mb-2.5">
                    Diseño de Abertura
                  </span>
                  <div className="w-full flex-1 min-h-[140px] flex items-center justify-center bg-white rounded-[1.5rem] p-3 border border-slate-100 shadow-sm relative overflow-hidden group">
                    <RecipeIllustrationPreview visualType={recipe.visualType} />
                  </div>
                </div>
              )}

              {/* Header Box (Right) */}
              <div className="flex-1 min-w-0 bg-white border border-slate-100 rounded-[2.5rem] p-6 shadow-sm">
                <div className="flex justify-between items-start gap-6">
                  <div className="flex-1 min-w-0 space-y-4">
                    <div className="flex flex-wrap xl:flex-nowrap items-start xl:items-center gap-4">
                      <div className="flex-1 min-w-[250px] w-full">
                        <input
                          disabled={Boolean(recipe.isLocked)}
                          className={`text-2xl font-black uppercase tracking-tighter transition-colors text-slate-800 focus:outline-none bg-transparent w-full text-ellipsis overflow-hidden disabled:opacity-70 disabled:cursor-not-allowed`}
                          value={recipe.name || ""}
                          onChange={(e) =>
                            updateRecipe(recipe.id, {
                              name: e.target.value.toUpperCase(),
                            })
                          }
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            updateRecipe(recipe.id, { isLocked: !recipe.isLocked })
                          }
                          className={`px-4 py-4 rounded-2xl transition-all border shadow-md flex items-center gap-2 font-black text-[10px] uppercase tracking-widest active:scale-95 ${
                            recipe.isLocked
                              ? "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
                              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                          }`}
                          title={
                            recipe.isLocked
                              ? "Receta bloqueada (clic para desbloquear encabezado)"
                              : "Bloquear encabezado de receta"
                          }
                        >
                          {recipe.isLocked ? <Lock size={16} /> : <Unlock size={16} />}
                          {recipe.isLocked ? "BLOQUEADA" : "CANDADO"}
                        </button>
                        <button
                          onClick={() => {
                            const newId = Date.now().toString();
                            const newRecipe = {
                              ...recipe,
                              id: newId,
                              name: `${recipe.name} (COPIA)`,
                            };
                            setRecipes([...recipes, newRecipe]);
                            setEditingId(newId);
                          }}
                          className="px-4 py-4 rounded-2xl transition-all border shadow-md flex items-center gap-2 font-black text-[10px] uppercase tracking-widest active:scale-95 bg-white text-slate-600 border-slate-200 hover:bg-slate-50 "
                          title="Duplicar Sistema"
                        >
                          <Plus size={16} /> DUPLICAR
                        </button>
                        <button
                          onClick={() =>
                            generateRecipeTechnicalPDF(
                              recipe,
                              aluminum,
                              accessories,
                              config,
                            )
                          }
                          className="px-4 py-4 rounded-2xl transition-all border shadow-md flex items-center gap-2 font-black text-[10px] uppercase tracking-widest active:scale-95 bg-white text-slate-600 border-slate-200 hover:bg-slate-50 "
                          title="Descargar PDF"
                        >
                          <FileText size={16} /> PDF
                        </button>
                        <button
                          onClick={handleSaveManual}
                          className={`px-6 py-4 rounded-2xl transition-all border shadow-lg flex items-center gap-3 font-black text-[10px] uppercase tracking-widest active:scale-95 ${isSaving ? "bg-green-600 text-white border-green-700" : "bg-sky-500 text-white border-sky-600 hover:bg-sky-400"}`}
                        >
                          {isSaving ? <Check size={18} /> : <Save size={18} />}
                          {isSaving ? "GUARDADO" : "GUARDAR CAMBIOS"}
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-3 items-center">
                      <button
                        type="button"
                        disabled={Boolean(recipe.isLocked)}
                        onClick={() => {
                          const nextComp = !isComplementaryRecipe(recipe);
                          updateRecipe(recipe.id, {
                            isComplementary: nextComp,
                            recipeNature: nextComp ? "complementary" : "standard",
                            type: nextComp ? "Complementaria" : "Ventana",
                          });
                        }}
                        className={`px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all border disabled:opacity-60 disabled:cursor-not-allowed ${
                          isComplementaryRecipe(recipe)
                            ? "bg-purple-600 text-white border-purple-700 shadow-md"
                            : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                        }`}
                      >
                        <Layers size={13} />
                        {isComplementaryRecipe(recipe)
                          ? "⚡ Receta Complementaria"
                          : "Tipología Estándar"}
                      </button>

                      <select
                        disabled={Boolean(recipe.isLocked)}
                        className={`border rounded-xl px-4 py-2 text-[10px] font-black uppercase outline-none disabled:opacity-60 disabled:cursor-not-allowed ${
                          isComplementaryRecipe(recipe)
                            ? "bg-purple-50 border-purple-200 text-purple-700"
                            : "bg-slate-50 border-slate-100 text-sky-600"
                        }`}
                        value={recipe.type || ""}
                        onChange={(e) => {
                          const isComp = e.target.value === "Complementaria";
                          updateRecipe(recipe.id, {
                            type: e.target.value as any,
                            isComplementary: isComp ? true : recipe.isComplementary,
                            recipeNature: isComp ? "complementary" : recipe.recipeNature,
                          });
                        }}
                      >
                        {[
                          "Ventana",
                          "Puerta",
                          "Mampara",
                          "Paño Fijo",
                          "Banderola",
                          "Baranda",
                          "Vidriera",
                          "Piel de Vidrio",
                          "Mosquitero",
                          "Complementaria",
                        ].map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <div
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${
                          recipe.isLocked ? "opacity-70" : ""
                        } ${
                          isComplementaryRecipe(recipe)
                            ? "bg-purple-50/60 border-purple-200/70"
                            : "bg-sky-50/50 border-sky-100/50"
                        }`}
                      >
                        <span
                          className={`text-[8px] font-black uppercase tracking-widest ${
                            isComplementaryRecipe(recipe)
                              ? "text-purple-500"
                              : "text-sky-400"
                          }`}
                        >
                          Línea:
                        </span>
                        <input
                          disabled={Boolean(recipe.isLocked)}
                          placeholder={
                            isComplementaryRecipe(recipe)
                              ? "ALUAR / HIDRO / UNIVERSAL"
                              : "LÍNEA"
                          }
                          className={`bg-transparent border-none text-[10px] font-black uppercase outline-none disabled:cursor-not-allowed ${
                            isComplementaryRecipe(recipe)
                              ? "text-purple-700 w-32"
                              : "text-sky-600 w-24"
                          }`}
                          value={recipe.line || ""}
                          onChange={(e) =>
                            updateRecipe(recipe.id, {
                              line: e.target.value.toUpperCase(),
                            })
                          }
                        />
                      </div>
                      {!isComplementaryRecipe(recipe) && (
                        <>
                          <select
                            disabled={Boolean(recipe.isLocked)}
                            className="bg-slate-50 border border-slate-100 rounded-xl px-4 py-2 text-[10px] font-black uppercase outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                            value={recipe.visualType || ""}
                            onChange={(e) =>
                              updateRecipe(recipe.id, { visualType: e.target.value })
                            }
                          >
                            {[
                              ...DEFAULT_VISUAL_TYPES,
                              ...(customVisualTypes || []).filter(
                                (c) => !DEFAULT_VISUAL_TYPES.some((d) => d.id === c.id),
                              ),
                            ].map((vt) => (
                              <option key={vt.id} value={vt.id}>
                                {vt.label}
                              </option>
                            ))}
                          </select>
                          <div
                            className={`flex items-center gap-2 px-3 py-2 bg-emerald-50/50 rounded-xl border border-emerald-100/50 ${
                              recipe.isLocked ? "opacity-70" : ""
                            }`}
                          >
                            <span className="text-[8px] font-black text-emerald-600 uppercase tracking-widest">
                              Cant. Hojas:
                            </span>
                            <input
                              type="number"
                              min="1"
                              max="10"
                              placeholder="Auto"
                              disabled={Boolean(recipe.isLocked)}
                              className="bg-transparent border-none text-[10px] font-black uppercase text-emerald-700 outline-none w-12 text-center disabled:cursor-not-allowed"
                              value={recipe.leaves || ""}
                              onChange={(e) =>
                                updateRecipe(recipe.id, {
                                  leaves: e.target.value
                                    ? parseInt(e.target.value)
                                    : undefined,
                                })
                              }
                            />
                          </div>
                          <div
                            className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-colors ${
                              recipe.isLocked
                                ? "bg-slate-100/80 border-slate-200 opacity-70"
                                : "bg-slate-50 border-slate-200/80"
                            }`}
                            title="Descuento / espesor que aporta 1 sola jamba lateral (ej: 39 en Módena 45, 22.5 en A30)"
                          >
                            <span className="text-[8px] font-black text-slate-500 uppercase tracking-widest whitespace-nowrap">
                              JAMBA (1 LADO) MM
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              placeholder="0"
                              disabled={Boolean(recipe.isLocked)}
                              className="bg-transparent border-none text-[10px] font-black text-sky-600 outline-none w-14 text-center disabled:cursor-not-allowed disabled:text-slate-400"
                              value={recipe.jamba_1_lado_mm ?? recipe.jamba1LadoMm ?? 0}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === "") {
                                  updateRecipe(recipe.id, {
                                    jamba_1_lado_mm: 0,
                                    jamba1LadoMm: 0,
                                  });
                                  return;
                                }
                                const parsed = parseFloat(raw);
                                const safeVal =
                                  Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
                                updateRecipe(recipe.id, {
                                  jamba_1_lado_mm: safeVal,
                                  jamba1LadoMm: safeVal,
                                });
                              }}
                            />
                          </div>
                          {isTubeType && (
                            <div
                              className={`flex items-center gap-2 px-3 py-2 bg-amber-50/50 rounded-xl border border-amber-200 animate-in zoom-in ${
                                recipe.isLocked ? "opacity-70" : ""
                              }`}
                            >
                              <span className="text-[8px] font-black text-amber-600 uppercase tracking-widest">
                                Espesor (mm):
                              </span>
                              <input
                                type="number"
                                disabled={Boolean(recipe.isLocked)}
                                className="bg-transparent border-none text-[10px] font-black text-amber-700 outline-none w-16 text-center disabled:cursor-not-allowed"
                                value={recipe.transomThickness || 100}
                                onChange={(e) =>
                                  updateRecipe(recipe.id, {
                                    transomThickness: parseInt(e.target.value) || 0,
                                  })
                                }
                              />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    disabled={Boolean(recipe.isLocked)}
                    onClick={async () => {
                      if (recipe.isLocked) return;
                      if (confirm("¿Eliminar sistema?")) {
                        const idToDelete = recipe.id;
                        setRecipes(recipes.filter((r) => r.id !== idToDelete));
                        setEditingId(null);

                        if (isSupabaseConfigured && userId) {
                          try {
                            const { error } = await supabase
                              .from("recetas_usuario")
                              .delete()
                              .eq("user_id", userId)
                              .eq("master_ref", idToDelete);
                            if (error) throw error;
                            console.log("Receta eliminada de la nube con éxito.");
                          } catch (err: any) {
                            console.error("Error al eliminar receta de la nube:", err);
                          }
                        }
                      }
                    }}
                    className="shrink-0 p-4 bg-slate-50 text-slate-300 rounded-2xl hover:text-red-500 border border-slate-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-slate-300"
                    title={recipe.isLocked ? "Desbloqueá el candado para eliminar" : "Eliminar sistema"}
                  >
                    <Trash2 size={20} />
                  </button>
                </div>
              </div>
            </div>

            {/* Sección de Configuración de Receta Complementaria / Subestructura */}
            {isComplementaryRecipe(recipe) && (
              <div className="bg-gradient-to-br from-purple-50/90 via-white to-purple-50/50 border-2 border-purple-200 rounded-[2rem] p-5 lg:p-6 shadow-md space-y-5 animate-in fade-in">
                {/* Header de la sección */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-purple-100 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-purple-600 text-white flex items-center justify-center shadow-md shrink-0">
                      <Layers size={22} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-black uppercase text-purple-950 tracking-wider">
                          Menú de Posibilidades y Reglas de Integración
                        </h4>
                        <span className="text-[9px] font-black uppercase bg-purple-200 text-purple-900 px-2 py-0.5 rounded-full">
                          Complementaria
                        </span>
                      </div>
                      <p className="text-[10px] text-purple-700 font-medium mt-0.5">
                        Define la categoría de subestructura, su referencia de corte y sus condiciones de activación inteligente.
                      </p>
                    </div>
                  </div>

                  {/* Botón Destacado: DEBE ACTIVARSE SI... */}
                  <button
                    type="button"
                    onClick={() => setIsActivationModalOpen(true)}
                    className="w-full sm:w-auto px-5 py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black text-[10px] uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-purple-600/20 active:scale-95 transition-all border border-purple-500"
                  >
                    <Zap size={15} className="animate-pulse text-amber-300" />
                    <span>Debe activarse si...</span>
                    <Settings2 size={14} className="opacity-80 ml-1" />
                  </button>
                </div>

                {/* Resumen actual de la regla de activación */}
                <div className="bg-white border border-purple-100 rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 shadow-inner">
                  <div className="flex items-center gap-2 text-[11px] text-purple-900">
                    <span className="font-black text-[9px] uppercase tracking-widest text-purple-600 bg-purple-100 px-2 py-0.5 rounded">
                      Regla Activa:
                    </span>
                    <span className="font-bold">
                      {getActivationRuleSummary(recipe.activationRule)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsActivationModalOpen(true)}
                    className="text-[9px] font-black uppercase text-purple-600 hover:text-purple-800 underline tracking-wider"
                  >
                    Cambiar condición
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  {/* Selector 1: Posibilidades de Complementos (Menú de Categorías) */}
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black uppercase text-purple-950 tracking-wider flex items-center gap-1.5">
                      <Sliders size={12} className="text-purple-600" />
                      Posibilidad / Categoría de Uso:
                    </label>
                    <select
                      className="w-full bg-white border border-purple-200 rounded-xl px-3 py-2.5 text-[10px] font-black uppercase text-purple-950 outline-none focus:border-purple-600 shadow-sm"
                      value={recipe.complementCategory || "mosquitero"}
                      onChange={(e) => {
                        const newCatId = e.target.value as ComplementaryCategory;
                        const catData = COMPLEMENTARY_CATEGORIES.find((c) => c.id === newCatId);
                        if (catData) {
                          const defaultNames = new Set([
                            "NUEVO MOSQUITERO COMPLEMENTARIO",
                            "NUEVA RECETA COMPLEMENTARIA",
                            "NUEVO COMPLEMENTO",
                            "MOSQUITERO COMPLEMENTARIO",
                            "TAPAJUNTAS / CONTRAMARCO",
                            ...COMPLEMENTARY_CATEGORIES.map((c) =>
                              c.label.toUpperCase(),
                            ),
                          ]);
                          const currentUpper = (recipe.name || "")
                            .trim()
                            .toUpperCase();
                          const nextAutoName =
                            newCatId === "tapajuntas_contramarco"
                              ? "TAPAJUNTAS / CONTRAMARCO"
                              : newCatId === "mosquitero"
                                ? "MOSQUITERO COMPLEMENTARIO"
                                : catData.label.toUpperCase();
                          updateRecipe(recipe.id, {
                            ...(defaultNames.has(currentUpper) || !currentUpper
                              ? { name: nextAutoName }
                              : {}),
                            complementCategory: newCatId,
                            complementaryType: newCatId === "dvh" ? "dvh" : newCatId === "mosquitero" ? "mosquitero" : newCatId === "cortina_persiana" ? "cortina" : newCatId === "premarco" ? "premarco" : "otro",
                            dimensionReference: catData.defaultRef,
                            activationRule: {
                              triggerType: catData.defaultTrigger,
                              switchLabel: catData.defaultLabel,
                              defaultActiveInQuoter: false,
                            },
                          });
                        }
                      }}
                    >
                      {COMPLEMENTARY_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.iconText} {cat.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[9px] text-purple-600 italic leading-tight">
                      {COMPLEMENTARY_CATEGORIES.find((c) => c.id === (recipe.complementCategory || "mosquitero"))?.description}
                    </p>
                  </div>

                  {/* Selector 2: Referencia Dimensional para Fórmulas de Corte */}
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black uppercase text-purple-950 tracking-wider flex items-center gap-1.5">
                      <Ruler size={12} className="text-purple-600" />
                      Referencia de Fórmulas (W y H):
                    </label>
                    <select
                      className="w-full bg-white border border-purple-200 rounded-xl px-3 py-2.5 text-[10px] font-black uppercase text-purple-950 outline-none focus:border-purple-600 shadow-sm"
                      value={recipe.dimensionReference || "module"}
                      onChange={(e) =>
                        updateRecipe(recipe.id, {
                          dimensionReference: e.target.value as any,
                        })
                      }
                    >
                      <option value="module">📏 Medida Total del Módulo (W, H exterior)</option>
                      <option value="leaf">🪟 Medida de Hoja Contenedora (W_hoja, H_hoja)</option>
                      <option value="glass_pane">🧊 Medida de Paño de Vidrio (W_vidrio, H_vidrio)</option>
                    </select>
                    <p className="text-[9px] text-purple-600 italic leading-tight">
                      Define sobre qué medida base aplican las fórmulas W y H en el despiece.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Modal de Configuración: "Debe activarse si..." */}
            {isActivationModalOpen && (
              <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
                <div className="bg-white w-full max-w-xl rounded-[2.5rem] p-6 lg:p-8 shadow-2xl border-2 border-purple-200 space-y-6 relative animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto custom-scrollbar">
                  <button
                    onClick={() => setIsActivationModalOpen(false)}
                    className="absolute top-6 right-6 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                  >
                    <X size={20} />
                  </button>

                  <div className="text-center space-y-1">
                    <div className="inline-flex items-center justify-center w-12 h-12 bg-purple-100 text-purple-700 rounded-2xl mb-1 shadow-sm">
                      <Zap size={24} />
                    </div>
                    <h3 className="text-xl font-black uppercase text-slate-800 tracking-tight flex items-center justify-center gap-2">
                      Debe activarse si...
                    </h3>
                    <p className="text-xs text-slate-500 font-medium">
                      Configura la regla lógica para que este complemento se incluya en el Cotizador.
                    </p>
                  </div>

                  {/* Opciones de Modos de Activación */}
                  <div className="space-y-3">
                    <label className="text-[10px] font-black uppercase text-slate-700 tracking-wider block">
                      Selecciona la condición de disparo:
                    </label>

                    {/* Modo 1: Interruptor / Switch en Cotizador */}
                    <div
                      onClick={() =>
                        updateRecipe(recipe.id, {
                          activationRule: {
                            ...(recipe.activationRule || {}),
                            triggerType: "switch",
                            switchLabel: recipe.activationRule?.switchLabel || `Incluir ${recipe.name || "Complemento"}`,
                          },
                        })
                      }
                      className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                        (recipe.activationRule?.triggerType || "switch") === "switch"
                          ? "bg-purple-50/80 border-purple-600 shadow-sm"
                          : "bg-white border-slate-200 hover:border-purple-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span className="text-lg">🔘</span>
                          <div>
                            <span className="font-black text-xs uppercase text-slate-800 block">
                              1. Por Interruptor / Checkbox en Cotizador (Opcional a pedido)
                            </span>
                            <span className="text-[10px] text-slate-500 font-medium">
                              Muestra una casilla o switch configurable al cotizar la abertura.
                            </span>
                          </div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                            (recipe.activationRule?.triggerType || "switch") === "switch"
                              ? "border-purple-600 bg-purple-600 text-white"
                              : "border-slate-300"
                          }`}
                        >
                          {(recipe.activationRule?.triggerType || "switch") === "switch" && <Check size={12} />}
                        </div>
                      </div>

                      {(recipe.activationRule?.triggerType || "switch") === "switch" && (
                        <div className="mt-4 pt-3 border-t border-purple-200 space-y-3 pl-8 animate-in fade-in">
                          <div>
                            <label className="text-[9px] font-black uppercase text-purple-900 tracking-wider block mb-1">
                              Texto del Interruptor en Cotizador:
                            </label>
                            <input
                              type="text"
                              value={recipe.activationRule?.switchLabel || ""}
                              onChange={(e) =>
                                updateRecipe(recipe.id, {
                                  activationRule: {
                                    ...(recipe.activationRule || { triggerType: "switch" }),
                                    switchLabel: e.target.value,
                                  },
                                })
                              }
                              placeholder="Ej: Incluir Mosquitero Corredizo"
                              className="w-full bg-white border border-purple-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-purple-600 shadow-inner"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="defaultActiveSwitch"
                              checked={Boolean(recipe.activationRule?.defaultActiveInQuoter)}
                              onChange={(e) =>
                                updateRecipe(recipe.id, {
                                  activationRule: {
                                    ...(recipe.activationRule || { triggerType: "switch" }),
                                    defaultActiveInQuoter: e.target.checked,
                                  },
                                })
                              }
                              className="w-4 h-4 text-purple-600 rounded"
                            />
                            <label htmlFor="defaultActiveSwitch" className="text-[10px] font-bold text-slate-700">
                              Aparecer marcado (activado) por defecto al cotizar
                            </label>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Modo 2: Automático por Medidas (Dimensional) */}
                    <div
                      onClick={() =>
                        updateRecipe(recipe.id, {
                          activationRule: {
                            ...(recipe.activationRule || {}),
                            triggerType: "dimension",
                            minWidth: recipe.activationRule?.minWidth || 1800,
                            minHeight: recipe.activationRule?.minHeight || 2200,
                          },
                        })
                      }
                      className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                        recipe.activationRule?.triggerType === "dimension"
                          ? "bg-purple-50/80 border-purple-600 shadow-sm"
                          : "bg-white border-slate-200 hover:border-purple-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span className="text-lg">📏</span>
                          <div>
                            <span className="font-black text-xs uppercase text-slate-800 block">
                              2. Automático por Medidas (Condición Dimensional / Grandes Luces)
                            </span>
                            <span className="text-[10px] text-slate-500 font-medium">
                              Se añade automáticamente si la abertura supera el ancho o alto configurado.
                            </span>
                          </div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                            recipe.activationRule?.triggerType === "dimension"
                              ? "border-purple-600 bg-purple-600 text-white"
                              : "border-slate-300"
                          }`}
                        >
                          {recipe.activationRule?.triggerType === "dimension" && <Check size={12} />}
                        </div>
                      </div>

                      {recipe.activationRule?.triggerType === "dimension" && (
                        <div className="mt-4 pt-3 border-t border-purple-200 grid grid-cols-3 gap-3 pl-8 animate-in fade-in">
                          <div>
                            <label className="text-[9px] font-black uppercase text-purple-900 tracking-wider block mb-1">
                              Ancho W ≥ (mm):
                            </label>
                            <input
                              type="number"
                              value={recipe.activationRule?.minWidth || ""}
                              onChange={(e) =>
                                updateRecipe(recipe.id, {
                                  activationRule: {
                                    ...(recipe.activationRule || { triggerType: "dimension" }),
                                    minWidth: e.target.value ? parseInt(e.target.value) : undefined,
                                  },
                                })
                              }
                              placeholder="Ej: 1800"
                              className="w-full bg-white border border-purple-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-purple-600 text-center shadow-inner"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-black uppercase text-purple-900 tracking-wider block mb-1">
                              Alto H ≥ (mm):
                            </label>
                            <input
                              type="number"
                              value={recipe.activationRule?.minHeight || ""}
                              onChange={(e) =>
                                updateRecipe(recipe.id, {
                                  activationRule: {
                                    ...(recipe.activationRule || { triggerType: "dimension" }),
                                    minHeight: e.target.value ? parseInt(e.target.value) : undefined,
                                  },
                                })
                              }
                              placeholder="Ej: 2200"
                              className="w-full bg-white border border-purple-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-purple-600 text-center shadow-inner"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-black uppercase text-purple-900 tracking-wider block mb-1">
                              Área ≥ (m²):
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              value={recipe.activationRule?.minArea || ""}
                              onChange={(e) =>
                                updateRecipe(recipe.id, {
                                  activationRule: {
                                    ...(recipe.activationRule || { triggerType: "dimension" }),
                                    minArea: e.target.value ? parseFloat(e.target.value) : undefined,
                                  },
                                })
                              }
                              placeholder="Ej: 3.5"
                              className="w-full bg-white border border-purple-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-purple-600 text-center shadow-inner"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Modo 3: Automático si usa DVH */}
                    <div
                      onClick={() =>
                        updateRecipe(recipe.id, {
                          activationRule: {
                            ...(recipe.activationRule || {}),
                            triggerType: "glass_type",
                            requiresDVH: true,
                          },
                        })
                      }
                      className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                        recipe.activationRule?.triggerType === "glass_type"
                          ? "bg-purple-50/80 border-purple-600 shadow-sm"
                          : "bg-white border-slate-200 hover:border-purple-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span className="text-lg">🪟</span>
                          <div>
                            <span className="font-black text-xs uppercase text-slate-800 block">
                              3. Automático si el Módulo usa Vidrio DVH
                            </span>
                            <span className="text-[10px] text-slate-500 font-medium">
                              Se inserta automáticamente en los cálculos cuando la abertura se configura con doble vidriado.
                            </span>
                          </div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                            recipe.activationRule?.triggerType === "glass_type"
                              ? "border-purple-600 bg-purple-600 text-white"
                              : "border-slate-300"
                          }`}
                        >
                          {recipe.activationRule?.triggerType === "glass_type" && <Check size={12} />}
                        </div>
                      </div>
                    </div>

                    {/* Modo 4: Siempre Activo (Obligatorio) */}
                    <div
                      onClick={() =>
                        updateRecipe(recipe.id, {
                          activationRule: {
                            ...(recipe.activationRule || {}),
                            triggerType: "always",
                          },
                        })
                      }
                      className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                        recipe.activationRule?.triggerType === "always"
                          ? "bg-purple-50/80 border-purple-600 shadow-sm"
                          : "bg-white border-slate-200 hover:border-purple-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span className="text-lg">⚡</span>
                          <div>
                            <span className="font-black text-xs uppercase text-slate-800 block">
                              4. Siempre Activo (Obligatorio en tipologías compatibles)
                            </span>
                            <span className="text-[10px] text-slate-500 font-medium">
                              Forma parte permanente del despiece de las aberturas asignadas.
                            </span>
                          </div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                            recipe.activationRule?.triggerType === "always"
                              ? "border-purple-600 bg-purple-600 text-white"
                              : "border-slate-300"
                          }`}
                        >
                          {recipe.activationRule?.triggerType === "always" && <Check size={12} />}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Resumen explicativo final */}
                  <div className="bg-purple-100/70 border border-purple-200 rounded-2xl p-4 flex items-start gap-3">
                    <Info size={18} className="text-purple-700 shrink-0 mt-0.5" />
                    <div className="text-[11px] text-purple-950 leading-relaxed">
                      <span className="font-black block uppercase text-[10px] tracking-wider text-purple-800 mb-0.5">
                        Resultado de la Configuración:
                      </span>
                      {getActivationRuleSummary(recipe.activationRule)}
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsActivationModalOpen(false)}
                      className="w-full bg-purple-600 hover:bg-purple-700 text-white font-black py-3.5 rounded-2xl text-[10px] uppercase tracking-wider shadow-lg transition-all"
                    >
                      Confirmar y Guardar Regla
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-4">
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <h4 className="text-[10px] font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                  <Ruler size={14} className="text-sky-600" /> Despiece de
                  Perfiles Estructurales
                </h4>
                <button
                  onClick={() =>
                    updateRecipe(recipe.id, {
                      profiles: [
                        ...recipe.profiles,
                        {
                          profileId: aluminum[0]?.id || "",
                          quantity: 1,
                          formula: "W",
                          cutStart: "45",
                          cutEnd: "45",
                          role: "Marco",
                        },
                      ],
                    })
                  }
                  className="text-[8px] font-black uppercase text-sky-600 bg-sky-50 px-3 py-1.5 rounded-lg border border-sky-100"
                >
                  + Insertar
                </button>
              </div>
              <div className="space-y-1.5">
                {recipe.profiles.map((rp, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-50/50 p-2 rounded-xl border border-slate-100 group transition-all hover:bg-white hover:border-sky-100"
                  >
                    <div className="col-span-2">
                      <select
                        className="w-full bg-transparent text-[9px] font-black uppercase outline-none "
                        value={rp.role || "Marco"}
                        onChange={(e) => {
                          const updated = [...recipe.profiles];
                          updated[idx].role = e.target.value as any;
                          updateRecipe(recipe.id, { profiles: updated });
                        }}
                      >
                        {[
                          "Marco",
                          "Hoja",
                          "Zócalo",
                          "Travesaño",
                          "Encuentro",
                          "Acople",
                          "Tapajuntas",
                          "Mosquitero",
                          "Contravidrio",
                          "Columna",
                          "Viga",
                          ...((recipe.profiles.some(
                            (p) => p.role === "Travesaño",
                          )
                            ? ["ContravidrioTravesaño"]
                            : []) as any[]),
                          "Otro",
                        ].map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <select
                        className="w-full bg-transparent text-[10px] font-black uppercase outline-none "
                        value={rp.profileId || ""}
                        onChange={(e) => {
                          const updated = [...recipe.profiles];
                          updated[idx].profileId = e.target.value;
                          updateRecipe(recipe.id, { profiles: updated });
                        }}
                      >
                        {aluminum.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-1">
                      <select
                        title="Alternativa de Hoja (A = Vidrio Simple / B = DVH)"
                        className="w-full bg-transparent text-[9px] font-black uppercase outline-none"
                        value={rp.alternative || ""}
                        onChange={(e) => {
                          const updated = [...recipe.profiles];
                          updated[idx].alternative = (e.target.value || undefined) as any;
                          updateRecipe(recipe.id, { profiles: updated });
                        }}
                      >
                        <option value="">-</option>
                        <option value="A">A</option>
                        <option value="B">B</option>
                      </select>
                    </div>
                    <div className="col-span-1">
                      <input
                        type="number"
                        className="w-full bg-white border border-slate-200 p-1.5 rounded text-center font-black text-[10px] "
                        value={rp.quantity || ""}
                        onChange={(e) => {
                          const updated = [...recipe.profiles];
                          updated[idx].quantity = parseInt(e.target.value) || 0;
                          updateRecipe(recipe.id, { profiles: updated });
                        }}
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        className="w-full bg-white border border-slate-200 px-2 py-1.5 rounded font-mono text-[10px] font-black text-sky-600 "
                        placeholder="W/H/NX/NY"
                        value={rp.formula || ""}
                        onChange={(e) => {
                          const updated = [...recipe.profiles];
                          updated[idx].formula = e.target.value;
                          updateRecipe(recipe.id, { profiles: updated });
                        }}
                      />
                    </div>
                    <div className="col-span-2 space-y-1">
                      <div className="flex gap-0.5 bg-slate-200/50 p-0.5 rounded-md">
                        {["45", "90"].map((deg) => (
                          <button
                            key={deg}
                            onClick={() => {
                              const updated = [...recipe.profiles];
                              updated[idx].cutStart = deg as any;
                              updateRecipe(recipe.id, { profiles: updated });
                            }}
                            className={`flex-1 py-1 text-[8px] font-black rounded ${rp.cutStart === deg ? "bg-sky-500 text-white shadow-sm" : "text-slate-400"}`}
                          >
                            {deg}°
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="col-span-2 space-y-1">
                      <div className="flex gap-0.5 bg-slate-200/50 p-0.5 rounded-md">
                        {["45", "90"].map((deg) => (
                          <button
                            key={deg}
                            onClick={() => {
                              const updated = [...recipe.profiles];
                              updated[idx].cutEnd = deg as any;
                              updateRecipe(recipe.id, { profiles: updated });
                            }}
                            className={`flex-1 py-1 text-[8px] font-black rounded ${rp.cutEnd === deg ? "bg-sky-500 text-white shadow-sm" : "text-slate-400"}`}
                          >
                            {deg}°
                          </button>
                        ))}
                      </div>
                      {(rp.role === "Contravidrio" ||
                        rp.role === "ContravidrioTravesaño") && (
                        <div className="relative group/bead">
                          <button
                            onClick={() => {
                              const currentOptions =
                                rp.glazingBeadOptions || [];
                              /* Lógica simple */ if (
                                currentOptions.length === 0
                              ) {
                                const updated = [...recipe.profiles];
                                updated[idx].glazingBeadOptions = [
                                  rp.profileId,
                                ];
                                updateRecipe(recipe.id, { profiles: updated });
                              }
                              /* UI comments */ const newOptions = prompt(
                                "Ingrese IDs de perfiles compatibles separados por coma (o use el botón de abajo para gestionar mejor):",
                                currentOptions.join(","),
                              );
                              if (newOptions !== null) {
                                const updated = [...recipe.profiles];
                                updated[idx].glazingBeadOptions = newOptions
                                  .split(",")
                                  .map((s) => s.trim())
                                  .filter(Boolean);
                                updateRecipe(recipe.id, { profiles: updated });
                              }
                            }}
                            className={`w-full text-[7px] font-black uppercase py-1 rounded border ${rp.glazingBeadOptions?.length ? "bg-green-50 text-green-600 border-green-200" : "bg-slate-50 text-slate-400 border-slate-200"}`}
                          >
                            {rp.glazingBeadOptions?.length
                              ? `${rp.glazingBeadOptions.length} OPCIONES`
                              : "DINÁMICO"}
                          </button>
                          {/* Selector de Opciones de Contravidrio (Dropdown) */}
                          <div className="hidden group-hover/bead:block absolute top-full right-0 w-64 bg-white border border-slate-200 shadow-xl rounded-xl p-2 z-50 mt-1">
                            <p className="text-[8px] font-black uppercase text-slate-400 mb-2">
                              Seleccionar Compatibles:
                            </p>
                            <div className="max-h-40 overflow-y-auto custom-scrollbar space-y-1">
                              {aluminum
                                .filter((a) => a.isGlazingBead)
                                .map((bead) => (
                                  <label
                                    key={bead.id}
                                    className="flex items-center gap-2 p-1 hover:bg-slate-50 rounded cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      className="rounded accent-sky-500"
                                      checked={(
                                        rp.glazingBeadOptions || []
                                      ).includes(bead.id)}
                                      onChange={(e) => {
                                        const updated = [...recipe.profiles];
                                        const current =
                                          updated[idx].glazingBeadOptions || [];
                                        if (e.target.checked) {
                                          updated[idx].glazingBeadOptions = [
                                            ...current,
                                            bead.id,
                                          ];
                                        } else {
                                          updated[idx].glazingBeadOptions =
                                            current.filter(
                                              (id) => id !== bead.id,
                                            );
                                        }
                                        updateRecipe(recipe.id, {
                                          profiles: updated,
                                        });
                                      }}
                                    />
                                    <div className="flex flex-col">
                                      <span className="text-[9px] font-bold ">
                                        {bead.code}
                                      </span>
                                      <span className="text-[7px] text-slate-400">
                                        {bead.glazingBeadStyle} |
                                        {bead.minGlassThickness}-
                                        {bead.maxGlassThickness}mm
                                      </span>
                                    </div>
                                  </label>
                                ))}
                              {aluminum.filter((a) => a.isGlazingBead)
                                .length === 0 && (
                                <p className="text-[8px] text-red-400">
                                  No hay perfiles marcados como contravidrio en
                                  la base de datos.
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="col-span-1 text-right">
                      <button
                        onClick={() =>
                          updateRecipe(recipe.id, {
                            profiles: recipe.profiles.filter(
                              (_, i) => i !== idx,
                            ),
                          })
                        }
                        className="text-slate-300 hover:text-red-500 p-1"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="bg-white border border-slate-200 p-6 rounded-[2rem] shadow-sm space-y-4">
                <div className="flex justify-between items-center px-2">
                  <div className="flex items-center gap-2">
                    <Wind size={16} className="text-sky-600" />
                    <h5 className="text-[10px] font-black text-slate-800 uppercase tracking-widest">
                      Insumos y Accesorios
                    </h5>
                  </div>
                  <button
                    onClick={() =>
                      updateRecipe(recipe.id, {
                        accessories: [
                          ...recipe.accessories,
                          {
                            accessoryId: accessories[0]?.id || "",
                            quantity: 1,
                            isLinear: false,
                            formula: "W",
                          },
                        ],
                      })
                    }
                    className="px-3 py-1 bg-sky-50 text-sky-600 border border-sky-100 rounded-lg text-[9px] font-black uppercase hover:bg-sky-600 hover:text-white transition-all"
                  >
                    Añadir
                  </button>
                </div>
                <div className="space-y-2 max-h-[300px] overflow-y-auto custom-scrollbar pr-2">
                  {recipe.accessories.map((ra, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-50/50 p-2 rounded-xl border border-slate-100 space-y-2 group transition-all hover:bg-white "
                    >
                      <div className="flex items-center gap-2">
                        <div className="flex-1 relative">
                          <select
                            className="w-full bg-white border border-slate-200 h-8 px-2 pr-6 rounded text-[9px] font-black uppercase outline-none appearance-none "
                            value={ra.accessoryId || ""}
                            onChange={(e) => {
                              const updated = [...recipe.accessories];
                              updated[idx].accessoryId = e.target.value;
                              updateRecipe(recipe.id, { accessories: updated });
                            }}
                          >
                            {accessories.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.code} - {a.detail}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            size={10}
                            className="absolute right-1 top-1/2 -translate-y-1/2 text-slate-400"
                          />
                        </div>
                        <div className="flex bg-slate-200 p-0.5 rounded-lg h-8 items-center min-w-[90px]">
                          <button
                            onClick={() => {
                              const updated = [...recipe.accessories];
                              updated[idx].isLinear = false;
                              updated[idx].isSpaced = false;
                              updateRecipe(recipe.id, { accessories: updated });
                            }}
                            className={`flex-1 h-full text-[8px] font-black rounded transition-all ${!ra.isLinear && !ra.isSpaced ? "bg-white text-sky-600 shadow-sm" : "text-slate-400"}`}
                          >
                            U
                          </button>
                          <button
                            onClick={() => {
                              const updated = [...recipe.accessories];
                              updated[idx].isLinear = true;
                              updated[idx].isSpaced = false;
                              updateRecipe(recipe.id, { accessories: updated });
                            }}
                            className={`flex-1 h-full text-[8px] font-black rounded transition-all ${ra.isLinear ? "bg-sky-600 text-white shadow-sm" : "text-slate-400"}`}
                          >
                            ML
                          </button>
                          <button
                            onClick={() => {
                              const updated = [...recipe.accessories];
                              updated[idx].isLinear = false;
                              updated[idx].isSpaced = true;
                              updateRecipe(recipe.id, { accessories: updated });
                            }}
                            className={`flex-1 h-full text-[8px] font-black rounded transition-all ${ra.isSpaced ? "bg-amber-500 text-white shadow-sm" : "text-slate-400"}`}
                          >
                            CLIPS
                          </button>
                        </div>
                        <button
                          onClick={() =>
                            updateRecipe(recipe.id, {
                              accessories: recipe.accessories.filter(
                                (_, i) => i !== idx,
                              ),
                            })
                          }
                          className="text-slate-300 hover:text-red-500 p-1"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="flex gap-2 items-center">
                        <div className="relative flex-1">
                          <Tag
                            size={10}
                            className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-300"
                          />
                          <input
                            placeholder="Etiqueta (ej: RUEDAS)"
                            className="w-full bg-slate-50 border border-slate-200 h-7 pl-6 pr-2 rounded text-[9px] font-black uppercase text-sky-600 outline-none"
                            value={ra.label || ""}
                            onChange={(e) => {
                              const updated = [...recipe.accessories];
                              updated[idx].label = e.target.value.toUpperCase();
                              updateRecipe(recipe.id, { accessories: updated });
                            }}
                          />
                        </div>
                        {!ra.isSpaced && (
                          <input
                            type="number"
                            className="w-14 bg-white border border-slate-200 h-7 rounded text-center font-black text-[10px] "
                            value={ra.quantity || ""}
                            onChange={(e) => {
                              const updated = [...recipe.accessories];
                              updated[idx].quantity =
                                parseFloat(e.target.value) || 0;
                              updateRecipe(recipe.id, { accessories: updated });
                            }}
                          />
                        )}
                        <span className="text-[8px] font-black text-slate-400 uppercase">
                          {ra.isLinear ? "ML" : ra.isSpaced ? "C/MM" : "UNID"}
                        </span>
                        {ra.isLinear && (
                          <input
                            className="flex-1 bg-sky-50/50 border border-sky-100 h-7 px-2 rounded font-mono text-[9px] font-black text-sky-600 outline-none"
                            placeholder="Fórmula (W/H/NX/NY)"
                            value={ra.formula || ""}
                            onChange={(e) => {
                              const updated = [...recipe.accessories];
                              updated[idx].formula = e.target.value;
                              updateRecipe(recipe.id, { accessories: updated });
                            }}
                          />
                        )}
                        {ra.isSpaced && (
                          <div className="flex gap-1 items-center flex-[2]">
                            <input
                              className="w-12 bg-amber-50/50 border border-amber-200 h-7 px-1 rounded text-center font-mono text-[9px] font-black text-amber-600 outline-none"
                              placeholder="mm"
                              type="number"
                              value={ra.spacingMm || ""}
                              onChange={(e) => {
                                const updated = [...recipe.accessories];
                                updated[idx].spacingMm =
                                  parseFloat(e.target.value) || 0;
                                updateRecipe(recipe.id, {
                                  accessories: updated,
                                });
                              }}
                            />
                            <input
                              className="flex-1 bg-amber-50/50 border border-amber-200 h-7 px-2 rounded font-mono text-[9px] font-black text-amber-600 outline-none"
                              placeholder="Longitud (W/H/NX/NY)"
                              value={ra.formula || ""}
                              onChange={(e) => {
                                const updated = [...recipe.accessories];
                                updated[idx].formula = e.target.value;
                                updateRecipe(recipe.id, {
                                  accessories: updated,
                                });
                              }}
                            />
                          </div>
                        )}
                      </div>
                      
                      <div className="p-1 px-2 border border-slate-100 rounded-lg bg-slate-100/30 flex items-center justify-between">
                        <label className="flex items-center gap-1.5 cursor-pointer text-[8px] font-black text-slate-500 uppercase tracking-wide select-none">
                          <input
                            type="checkbox"
                            checked={ra.isAlternative || false}
                            onChange={(e) => {
                              const updated = [...recipe.accessories];
                              updated[idx].isAlternative = e.target.checked;
                              updateRecipe(recipe.id, { accessories: updated });
                            }}
                            className="w-3.5 h-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500 accent-sky-600"
                          />
                          ¿Opcional (Normalmente Desactivado)?
                        </label>
                        <span className={`text-[8px] font-black uppercase tracking-widest ${ra.isAlternative ? "text-amber-600" : "text-sky-600"}`}>
                          {ra.isAlternative ? "Inactivo por Defecto" : "Activo por Defecto"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-slate-50/50 p-6 rounded-[2rem] border border-slate-100 space-y-4">
                <h4 className="text-[10px] font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                  Vidriado Maestro
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  <div className="col-span-full bg-sky-50/50 p-3 rounded-xl border border-sky-100 mb-2">
                    <p className="text-[9px] font-black text-sky-600 uppercase tracking-widest">
                      💡 Tip: Puedes usar <span className="text-sky-700 underline">NX</span> (Columnas) y <span className="text-sky-700 underline">NY</span> (Filas) en las fórmulas de Piel de Vidrio.
                    </p>
                  </div>
                  <FormulaInput
                    label="Desc. VS Ancho"
                    value={recipe.glassFormulaW || ""}
                    onChange={(v) =>
                      updateRecipe(recipe.id, { glassFormulaW: v })
                    }
                  />
                  <FormulaInput
                    label="Desc. VS Alto"
                    value={recipe.glassFormulaH || ""}
                    onChange={(v) =>
                      updateRecipe(recipe.id, { glassFormulaH: v })
                    }
                  />
                  <div className="space-y-1 flex-1">
                    <label className="text-[7px] font-black text-slate-400 uppercase tracking-tighter ml-1">
                      Desc. VS (Travesaño)
                    </label>
                    <input
                      type="number"
                      className="w-full bg-white border border-slate-200 p-2 rounded-lg font-mono text-[9px] font-black text-sky-600 outline-none"
                      value={recipe.transomGlassDeduction || 0}
                      onChange={(e) =>
                        updateRecipe(recipe.id, {
                          transomGlassDeduction:
                            parseFloat(e.target.value) || 0,
                        })
                      }
                    />
                  </div>
                  <FormulaInput
                    label="Desc. DVH Ancho"
                    value={recipe.dvhFormulaW || ""}
                    onChange={(v) =>
                      updateRecipe(recipe.id, { dvhFormulaW: v })
                    }
                  />
                  <FormulaInput
                    label="Desc. DVH Alto"
                    value={recipe.dvhFormulaH || ""}
                    onChange={(v) =>
                      updateRecipe(recipe.id, { dvhFormulaH: v })
                    }
                  />
                  <div className="space-y-1 flex-1">
                    <label className="text-[7px] font-black text-slate-400 uppercase tracking-tighter ml-1">
                      Desc. DVH (Travesaño)
                    </label>
                    <input
                      type="number"
                      className="w-full bg-white border border-slate-200 p-2 rounded-lg font-mono text-[9px] font-black text-sky-600 outline-none"
                      value={recipe.dvhTransomGlassDeduction || 0}
                      onChange={(e) =>
                        updateRecipe(recipe.id, {
                          dvhTransomGlassDeduction:
                            parseFloat(e.target.value) || 0,
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="h-[85vh] flex flex-col items-center justify-center bg-white rounded-[3rem] border-2 border-dashed border-slate-200 text-slate-300 space-y-4 transition-colors">
            <Shapes size={60} className="opacity-10" />
            <p className="text-[9px] font-black uppercase tracking-widest">
              Seleccione un sistema de ingeniería
            </p>
          </div>
        )}
      </div>

      <ProductionReportImporterModal
        isOpen={isReportImporterOpen}
        onClose={() => setIsReportImporterOpen(false)}
        aluminum={aluminum}
        accessories={accessories}
        visualTypes={[...DEFAULT_VISUAL_TYPES, ...(customVisualTypes || [])]}
        onImportRecipe={handleImportRecipeFromReport}
        onCreateMissingMaterials={
          setAluminum && setAccessories ? handleCreateMissingMaterials : undefined
        }
      />
    </div>
  );
};
const FormulaInput: React.FC<{
  label: string;
  value?: string;
  onChange: (v: string) => void;
}> = ({ label, value, onChange }) => (
  <div className="space-y-1 flex-1">
    <label className="text-[7px] font-black text-slate-400 uppercase tracking-tighter ml-1">
      {label}
    </label>
    <input
      className="w-full bg-white border border-slate-200 p-2 rounded-lg font-mono text-[9px] font-black text-sky-600 outline-none"
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);
export default ProductRecipeEditor;
