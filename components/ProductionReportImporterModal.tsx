import React, { useMemo, useState } from "react";
import {
  X,
  ClipboardPaste,
  Check,
  AlertTriangle,
  Plus,
  RotateCcw,
} from "lucide-react";
import {
  Accessory,
  AluminumProfile,
  CustomVisualType,
  ProductRecipe,
  RecipeProfile,
} from "../types";
import { evaluateFormula } from "../services/calculator";
import {
  buildRecipeFromParsedReport,
  findAccessoryByCode,
  findAluminumByCode,
  ParsedProductionReport,
  parseProductionReportText,
  recomputeFormulaFromReference,
  ReportParsingMode,
} from "../services/productionReportParser";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  aluminum: AluminumProfile[];
  accessories: Accessory[];
  visualTypes: CustomVisualType[];
  onImportRecipe: (recipe: ProductRecipe) => void;
  onCreateMissingMaterials?: (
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
  ) => Promise<{ createdProfiles: AluminumProfile[]; createdAccessories: Accessory[] }>;
}

const RECIPE_TYPES: ProductRecipe["type"][] = [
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
];

const PROFILE_ROLES: NonNullable<RecipeProfile["role"]>[] = [
  "Marco",
  "Hoja",
  "Zócalo",
  "Encuentro",
  "Travesaño",
  "Contravidrio",
  "ContravidrioTravesaño",
  "Acople",
  "Mosquitero",
  "Columna",
  "Viga",
  "Otro",
];

const ProductionReportImporterModal: React.FC<Props> = ({
  isOpen,
  onClose,
  aluminum,
  accessories,
  visualTypes,
  onImportRecipe,
  onCreateMissingMaterials,
}) => {
  const [rawText, setRawText] = useState("");
  const [parsingMode, setParsingMode] = useState<ReportParsingMode>("auto");
  const [parsed, setParsed] = useState<ParsedProductionReport | null>(null);
  const [selectedProfiles, setSelectedProfiles] = useState<Record<number, boolean>>({});
  const [selectedAccessories, setSelectedAccessories] = useState<Record<number, boolean>>({});
  const [isCreatingMaterials, setIsCreatingMaterials] = useState(false);
  const [creationNotice, setCreationNotice] = useState<string | null>(null);

  const handleAnalyze = (inputText?: string, modeOverride?: ReportParsingMode) => {
    const textToParse = inputText !== undefined ? inputText : rawText;
    if (!textToParse.trim()) return;
    const activeMode = modeOverride !== undefined ? modeOverride : parsingMode;
    const result = parseProductionReportText(textToParse, aluminum, accessories, activeMode);
    const initialProfFlags: Record<number, boolean> = {};
    result.profiles.forEach((prof, idx) => {
      initialProfFlags[idx] = prof.includeByDefault !== false;
    });
    const initialFlags: Record<number, boolean> = {};
    result.accessories.forEach((acc, idx) => {
      initialFlags[idx] = acc.includeByDefault;
    });
    setSelectedProfiles(initialProfFlags);
    setSelectedAccessories(initialFlags);
    setCreationNotice(null);
    setParsed(result);
  };

  const handleReset = () => {
    setRawText("");
    setParsed(null);
    setSelectedProfiles({});
    setSelectedAccessories({});
    setCreationNotice(null);
  };

  const liveBuild = useMemo(() => {
    if (!parsed) return null;
    return buildRecipeFromParsedReport(
      parsed,
      aluminum,
      accessories,
      selectedAccessories,
      selectedProfiles,
    );
  }, [parsed, aluminum, accessories, selectedAccessories, selectedProfiles]);

  if (!isOpen) return null;

  const isCatalogFormat = parsed?.sourceFormat === "catalog_cut_sheet";

  const handleUpdateReference = (
    nextBaseW: number,
    nextBaseH: number,
    nextLeaves: number,
    nextIsSliding: boolean,
  ) => {
    if (!parsed) return;
    const safeW = Math.max(100, nextBaseW || 1000);
    const safeH = Math.max(100, nextBaseH || 1000);
    const safeLeaves = Math.max(1, nextLeaves || 1);

    const updatedProfiles = parsed.profiles.map((p) => {
      if (isCatalogFormat) {
        const evaluatedLen = Math.round(evaluateFormula(p.formula, safeW, safeH, 1, 1) * 10) / 10;
        return {
          ...p,
          lengthMm: Number.isFinite(evaluatedLen) && evaluatedLen > 0 ? evaluatedLen : p.lengthMm,
        };
      }
      return {
        ...p,
        formula: recomputeFormulaFromReference(
          p.lengthMm,
          p.axis,
          p.role,
          safeW,
          safeH,
          safeLeaves,
          nextIsSliding,
        ),
      };
    });

    let nextGlassW = parsed.glassFormulaW;
    let nextGlassH = parsed.glassFormulaH;
    let nextGlassWidthMm = parsed.glassWidthMm;
    let nextGlassHeightMm = parsed.glassHeightMm;
    if (isCatalogFormat) {
      if (parsed.hasCatalogGlass) {
        nextGlassWidthMm = Math.max(
          0,
          Math.round(evaluateFormula(nextGlassW, safeW, safeH, 1, 1) * 10) / 10,
        );
        nextGlassHeightMm = Math.max(
          0,
          Math.round(evaluateFormula(nextGlassH, safeW, safeH, 1, 1) * 10) / 10,
        );
      }
    } else if (parsed.glassWidthMm > 0 && parsed.glassHeightMm > 0) {
      const usesDiv =
        nextIsSliding ||
        (safeLeaves > 1 && parsed.glassPanesCount === safeLeaves);
      const refW = usesDiv ? safeW / safeLeaves : safeW;
      const diffW = Math.round((parsed.glassWidthMm - refW) * 100) / 100;
      const diffH = Math.round((parsed.glassHeightMm - safeH) * 100) / 100;
      nextGlassW = diffW === 0 ? "W" : diffW > 0 ? `W + ${diffW}` : `W - ${Math.abs(diffW)}`;
      nextGlassH = diffH === 0 ? "H" : diffH > 0 ? `H + ${diffH}` : `H - ${Math.abs(diffH)}`;
    }

    setParsed({
      ...parsed,
      baseWidth: safeW,
      baseHeight: safeH,
      leaves: safeLeaves,
      isSliding: nextIsSliding,
      profiles: updatedProfiles,
      glassWidthMm: nextGlassWidthMm,
      glassHeightMm: nextGlassHeightMm,
      glassFormulaW: nextGlassW,
      glassFormulaH: nextGlassH,
    });
  };

  const handleCreateMissing = async () => {
    if (!liveBuild || !onCreateMissingMaterials) return;
    if (
      liveBuild.missingProfiles.length === 0 &&
      liveBuild.missingAccessories.length === 0
    ) {
      return;
    }
    setIsCreatingMaterials(true);
    setCreationNotice(null);
    try {
      const { createdProfiles, createdAccessories } =
        await onCreateMissingMaterials(
          liveBuild.missingProfiles,
          liveBuild.missingAccessories,
        );
      setCreationNotice(
        `Se crearon ${createdProfiles.length} perfiles y ${createdAccessories.length} accesorios en tu base de datos.`,
      );
    } catch (err: any) {
      setCreationNotice(
        `No se pudieron crear todos los ítems: ${err?.message || "Error inesperado"}`,
      );
    } finally {
      setIsCreatingMaterials(false);
    }
  };

  const handleConfirmImport = () => {
    if (!liveBuild) return;
    onImportRecipe(liveBuild.recipe);
    handleReset();
    onClose();
  };

  const missingTotal = liveBuild
    ? liveBuild.missingProfiles.length + liveBuild.missingAccessories.length
    : 0;

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-5xl max-h-[90vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 truncate">
              Importar Receta desde Texto (Parte de Producción o Catálogo)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Pegá un Parte de Producción o una tabla de "Medidas de corte" (Perfiles y Accesorios) para convertirla en una receta paramétrica sin IA.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {parsed && rawText.trim() && (
              <div className="hidden sm:flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setParsingMode("production_report");
                    handleAnalyze(rawText, "production_report");
                  }}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    !isCatalogFormat
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Lectura 1: Parte
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setParsingMode("catalog_cut_sheet");
                    handleAnalyze(rawText, "catalog_cut_sheet");
                  }}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    isCatalogFormat
                      ? "bg-white text-sky-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Lectura 2: Catálogo
                </button>
              </div>
            )}
            {parsed && (
              <button
                type="button"
                onClick={handleReset}
                className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 border border-slate-200 flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw size={14} /> Pegar otro texto
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Cerrar"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {!parsed ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Modo de lectura del texto (100% sin IA)
                  </label>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Lectura 1 mantiene su lógica original; Lectura 2 interpreta Perfiles (A/H y corte 45°/90° o Inglete/Recto), Accesorios/Guarniciones y Vidrios.
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 shrink-0">
                  {[
                    { id: "auto" as const, label: "Automática" },
                    { id: "production_report" as const, label: "Lectura 1: Parte" },
                    { id: "catalog_cut_sheet" as const, label: "Lectura 2: Catálogo" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setParsingMode(opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        parsingMode === opt.id
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={14}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800 outline-none focus:border-sky-500 focus:bg-white transition-colors"
                placeholder={`Podés pegar cualquiera de estos formatos:\n\n1) LECTURA 1 - PARTE DE PRODUCCIÓN (medida 1000x1000):\n1  VC1  CORREDIZA ROTONDA 640, de 1000x1000, 2 hojas\nADR63  Mco Corr Rot640Corr  1  1000 I  (Umb 40)  (0,96)\n\n2) LECTURA 2 - TARJETA / CATÁLOGO (Perfiles, Vidrios y Accesorios):\nAluar · Módena · Ventana Banderola y Ventiluz\nDescuento de Perfiles (A=1000 × H=1000 mm)\n2 6216 Jambas de marco H 1000 mm 45°/45°\n2 6215 / 6227 Jambas hoja H-39 961 mm 45°/45°\nDescuento de Vidrios (1 paño) -> Fórmula: A-125 × H-125\nAccesorios, Herrajes y Guarniciones -> E69 Escuadra de armado 8 u.`}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text");
                  if (pasted && pasted.trim().length > 30 && !rawText.trim()) {
                    setRawText(pasted);
                    setTimeout(() => handleAnalyze(pasted, parsingMode), 30);
                  }
                }}
              />
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!rawText.trim()}
                  onClick={() => handleAnalyze()}
                  className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-sky-600 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2 whitespace-nowrap transition-colors"
                >
                  <ClipboardPaste size={15} /> Analizar y Generar Fórmulas
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {parsed.warnings.length > 0 && (
                <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-start gap-2.5">
                  <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    {parsed.warnings.map((w, i) => (
                      <div key={i}>{w}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recipe Configuration Strip */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pb-5 border-b border-slate-200">
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Nombre de Receta
                  </label>
                  <input
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-900 uppercase outline-none focus:border-sky-500"
                    value={parsed.name}
                    onChange={(e) =>
                      setParsed({ ...parsed, name: e.target.value.toUpperCase() })
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Línea
                  </label>
                  <input
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-900 uppercase outline-none focus:border-sky-500"
                    value={parsed.line}
                    onChange={(e) =>
                      setParsed({ ...parsed, line: e.target.value.toUpperCase() })
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Tipo
                  </label>
                  <select
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 bg-white outline-none focus:border-sky-500"
                    value={parsed.type}
                    onChange={(e) =>
                      setParsed({ ...parsed, type: e.target.value as ProductRecipe["type"] })
                    }
                  >
                    {RECIPE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Diseño Visual
                  </label>
                  <select
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 bg-white outline-none focus:border-sky-500"
                    value={parsed.visualType}
                    onChange={(e) => {
                      const nextVt = e.target.value;
                      const nextSliding = nextVt.includes("sliding") || nextVt.includes("corrediza");
                      setParsed({ ...parsed, visualType: nextVt });
                      if (nextSliding !== parsed.isSliding) {
                        handleUpdateReference(
                          parsed.baseWidth,
                          parsed.baseHeight,
                          parsed.leaves,
                          nextSliding,
                        );
                      }
                    }}
                  >
                    {visualTypes.map((vt) => (
                      <option key={vt.id} value={vt.id}>
                        {vt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2 grid grid-cols-3 gap-1.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Hojas
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      className="w-full px-2 py-2 rounded-lg border border-slate-200 text-xs font-mono tabular-nums text-center font-semibold outline-none focus:border-sky-500"
                      value={parsed.leaves}
                      onChange={(e) =>
                        handleUpdateReference(
                          parsed.baseWidth,
                          parsed.baseHeight,
                          parseInt(e.target.value, 10) || 1,
                          parsed.isSliding,
                        )
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Base W
                    </label>
                    <input
                      type="number"
                      className="w-full px-1.5 py-2 rounded-lg border border-slate-200 text-xs font-mono tabular-nums text-center font-semibold outline-none focus:border-sky-500"
                      value={parsed.baseWidth}
                      onChange={(e) =>
                        handleUpdateReference(
                          parseFloat(e.target.value) || 1000,
                          parsed.baseHeight,
                          parsed.leaves,
                          parsed.isSliding,
                        )
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Base H
                    </label>
                    <input
                      type="number"
                      className="w-full px-1.5 py-2 rounded-lg border border-slate-200 text-xs font-mono tabular-nums text-center font-semibold outline-none focus:border-sky-500"
                      value={parsed.baseHeight}
                      onChange={(e) =>
                        handleUpdateReference(
                          parsed.baseWidth,
                          parseFloat(e.target.value) || 1000,
                          parsed.leaves,
                          parsed.isSliding,
                        )
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Missing DB items alert + 1-click creator */}
              {missingTotal > 0 && (
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-amber-900 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle size={15} className="text-amber-600" />
                      Faltan {liveBuild?.missingProfiles.length || 0} perfiles y{" "}
                      {liveBuild?.missingAccessories.length || 0} accesorios en tu base de datos
                    </div>
                    <div className="text-amber-800">
                      Si los creás desde acá, se cargan con el código, descripción, peso por metro y espesor detectados del parte.
                    </div>
                  </div>
                  {onCreateMissingMaterials && (
                    <button
                      type="button"
                      disabled={isCreatingMaterials}
                      onClick={handleCreateMissing}
                      className="px-4 py-2 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                    >
                      <Plus size={14} />
                      {isCreatingMaterials
                        ? "Creando..."
                        : `Crear ${missingTotal} faltantes en Base de Datos`}
                    </button>
                  )}
                </div>
              )}

              {creationNotice && (
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800 flex items-center gap-2">
                  <Check size={15} className="text-emerald-600 shrink-0" />
                  <span>{creationNotice}</span>
                </div>
              )}

              {/* Profiles Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">
                    Perfiles de Marco y Hojas ({parsed.profiles.length})
                  </h4>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    Verificación en {parsed.baseWidth} × {parsed.baseHeight} mm
                  </span>
                </div>
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2.5 px-3 text-center">Incluir</th>
                        <th className="py-2.5 px-3">Código</th>
                        <th className="py-2.5 px-3">Detalle / Base</th>
                        <th className="py-2.5 px-3">Rol</th>
                        <th className="py-2.5 px-3 text-center">Sel.</th>
                        <th className="py-2.5 px-3 text-center">Eje</th>
                        <th className="py-2.5 px-3">Fórmula</th>
                        <th className="py-2.5 px-3 text-right">Check Base</th>
                        <th className="py-2.5 px-3 text-center">Cant</th>
                        <th className="py-2.5 px-3 text-center">Cortes</th>
                        <th className="py-2.5 px-3">Estado BD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsed.profiles.map((p, idx) => {
                        const profChecked =
                          selectedProfiles[idx] !== undefined
                            ? selectedProfiles[idx]
                            : p.includeByDefault !== false;
                        const matched = findAluminumByCode(aluminum, p.code);
                        const evaluated = Math.round(
                          evaluateFormula(
                            p.formula,
                            parsed.baseWidth,
                            parsed.baseHeight,
                            1,
                            1,
                          ) * 10,
                        ) / 10;
                        const matchesRef =
                          isCatalogFormat || Math.abs(evaluated - p.lengthMm) < 0.6;
                        return (
                          <tr
                            key={idx}
                            className={`hover:bg-slate-50/70 ${!profChecked ? "opacity-50" : ""}`}
                          >
                            <td className="py-2 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={profChecked}
                                onChange={(e) =>
                                  setSelectedProfiles({
                                    ...selectedProfiles,
                                    [idx]: e.target.checked,
                                  })
                                }
                                className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                              />
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {p.code}
                            </td>
                            <td className="py-2 px-3 text-slate-600 max-w-[200px] truncate">
                              <span>{p.detail}</span>
                              {p.tag && (
                                <span className="text-slate-400"> · {p.tag}</span>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              <select
                                className="px-2 py-1 rounded border border-slate-200 bg-white text-xs font-medium text-slate-800 outline-none focus:border-sky-500"
                                value={p.role}
                                onChange={(e) => {
                                  const nextRole = e.target.value as NonNullable<RecipeProfile["role"]>;
                                  const next = [...parsed.profiles];
                                  next[idx] = {
                                    ...p,
                                    role: nextRole,
                                    formula: isCatalogFormat
                                      ? p.formula
                                      : recomputeFormulaFromReference(
                                          p.lengthMm,
                                          p.axis,
                                          nextRole,
                                          parsed.baseWidth,
                                          parsed.baseHeight,
                                          parsed.leaves,
                                          parsed.isSliding,
                                        ),
                                  };
                                  setParsed({ ...parsed, profiles: next });
                                }}
                              >
                                {PROFILE_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-3 text-center">
                              <select
                                className="px-1.5 py-1 rounded border border-slate-200 bg-white text-xs font-mono font-semibold text-slate-700 outline-none focus:border-sky-500"
                                value={p.alternative || ""}
                                title="Selector de Hoja A / B (opcional)"
                                onChange={(e) => {
                                  const nextAlt = (e.target.value || undefined) as "A" | "B" | undefined;
                                  const next = [...parsed.profiles];
                                  next[idx] = { ...p, alternative: nextAlt };
                                  setParsed({ ...parsed, profiles: next });
                                }}
                              >
                                <option value="">-</option>
                                <option value="A">A</option>
                                <option value="B">B</option>
                              </select>
                            </td>
                            <td className="py-2 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextAxis = p.axis === "W" ? "H" : "W";
                                  const next = [...parsed.profiles];
                                  next[idx] = {
                                    ...p,
                                    axis: nextAxis,
                                    formula: isCatalogFormat
                                      ? p.formula
                                      : recomputeFormulaFromReference(
                                          p.lengthMm,
                                          nextAxis,
                                          p.role,
                                          parsed.baseWidth,
                                          parsed.baseHeight,
                                          parsed.leaves,
                                          parsed.isSliding,
                                        ),
                                  };
                                  setParsed({ ...parsed, profiles: next });
                                }}
                                className="px-2 py-1 rounded border border-slate-200 font-mono font-semibold text-slate-700 hover:bg-slate-100"
                                title="Alternar entre W (ancho) y H (alto)"
                              >
                                {p.axis}
                              </button>
                            </td>
                            <td className="py-2 px-3">
                              <input
                                className="w-32 px-2 py-1 rounded border border-slate-200 font-mono text-xs text-slate-900 outline-none focus:border-sky-500"
                                value={p.formula}
                                onChange={(e) => {
                                  const next = [...parsed.profiles];
                                  next[idx] = { ...p, formula: e.target.value };
                                  setParsed({ ...parsed, profiles: next });
                                }}
                              />
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              <span
                                className={
                                  matchesRef ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"
                                }
                              >
                                {evaluated} mm
                              </span>
                              {!isCatalogFormat && (
                                <span className="text-slate-400"> / {p.lengthMm}</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center font-mono tabular-nums">
                              <input
                                type="number"
                                min={1}
                                className="w-12 px-1 py-1 rounded border border-slate-200 text-center font-mono text-xs outline-none focus:border-sky-500"
                                value={p.quantity}
                                onChange={(e) => {
                                  const next = [...parsed.profiles];
                                  next[idx] = {
                                    ...p,
                                    quantity: parseInt(e.target.value, 10) || 1,
                                  };
                                  setParsed({ ...parsed, profiles: next });
                                }}
                              />
                            </td>
                            <td className="py-2 px-3 text-center font-mono text-slate-700 whitespace-nowrap">
                              {p.cutStart}° / {p.cutEnd}°
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {!profChecked ? (
                                <span className="text-slate-400">Omitido</span>
                              ) : matched ? (
                                <span className="text-emerald-700 font-medium">
                                  En catálogo
                                </span>
                              ) : (
                                <span className="text-amber-700 font-medium">
                                  Faltante
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Tapajuntas + Glass */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-900">
                      Fórmulas de Vidrio
                    </h4>
                    {parsed.glassDetail && (
                      <span className="text-xs text-slate-500 font-mono tabular-nums">
                        {parsed.glassDetail}:{" "}
                        {isCatalogFormat
                          ? `${parsed.glassWidthMm}×${parsed.glassHeightMm} mm`
                          : `${parsed.glassPanesCount} × ${parsed.glassWidthMm}×${parsed.glassHeightMm} mm`}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">
                        Ancho (por hoja)
                      </label>
                      <input
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 outline-none focus:border-sky-500"
                        value={parsed.glassFormulaW}
                        onChange={(e) =>
                          setParsed({ ...parsed, glassFormulaW: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">
                        Alto
                      </label>
                      <input
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 outline-none focus:border-sky-500"
                        value={parsed.glassFormulaH}
                        onChange={(e) =>
                          setParsed({ ...parsed, glassFormulaH: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  {(parsed.dvhFormulaW !== undefined || parsed.dvhFormulaH !== undefined) && (
                    <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">
                          DVH Ancho
                        </label>
                        <input
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 outline-none focus:border-sky-500"
                          value={parsed.dvhFormulaW || ""}
                          onChange={(e) =>
                            setParsed({ ...parsed, dvhFormulaW: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">
                          DVH Alto
                        </label>
                        <input
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 outline-none focus:border-sky-500"
                          value={parsed.dvhFormulaH || ""}
                          onChange={(e) =>
                            setParsed({ ...parsed, dvhFormulaH: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-900">
                      Tapajuntas por Defecto
                    </h4>
                    {parsed.tapajuntasCode ? (
                      <span className="text-xs text-slate-500 font-mono">
                        {parsed.tapajuntasCode} ·{" "}
                        {aluminum.some(
                          (a) =>
                            a.code.trim().toUpperCase() ===
                            parsed.tapajuntasCode?.trim().toUpperCase(),
                        )
                          ? "En catálogo"
                          : "Faltante"}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">No detectado</span>
                    )}
                  </div>
                  {parsed.tapajuntasCode ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">
                          Código Perfil
                        </label>
                        <input
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 uppercase outline-none focus:border-sky-500"
                          value={parsed.tapajuntasCode}
                          onChange={(e) =>
                            setParsed({ ...parsed, tapajuntasCode: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">
                          Solape / Ala (mm)
                        </label>
                        <input
                          type="number"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs tabular-nums text-slate-900 outline-none focus:border-sky-500"
                          value={parsed.tapajuntasThickness || 0}
                          onChange={(e) =>
                            setParsed({
                              ...parsed,
                              tapajuntasThickness: parseFloat(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      El parte no incluye tapajuntas. Podés activarlo luego en el editor si hace falta.
                    </p>
                  )}
                </div>
              </div>

              {/* Accessories Table */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-900">
                  Accesorios e Insumos ({parsed.accessories.length})
                </h4>
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2.5 px-3 text-center">Incluir</th>
                        <th className="py-2.5 px-3">Código</th>
                        <th className="py-2.5 px-3">Detalle</th>
                        <th className="py-2.5 px-3 text-center">Tipo</th>
                        <th className="py-2.5 px-3">Cant / Fórmula</th>
                        <th className="py-2.5 px-3 text-right">Check Base</th>
                        <th className="py-2.5 px-3">Estado BD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsed.accessories.map((acc, idx) => {
                        const checked =
                          selectedAccessories[idx] !== undefined
                            ? selectedAccessories[idx]
                            : acc.includeByDefault;
                        const matched = findAccessoryByCode(accessories, acc.code);
                        const linearMeters = acc.isLinear
                          ? Math.round(
                              (evaluateFormula(
                                acc.formula,
                                parsed.baseWidth,
                                parsed.baseHeight,
                                1,
                                1,
                              ) /
                                1000) *
                                acc.quantity *
                                100,
                            ) / 100
                          : acc.quantity;

                        return (
                          <tr
                            key={idx}
                            className={`hover:bg-slate-50/70 ${!checked ? "opacity-50" : ""}`}
                          >
                            <td className="py-2 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedAccessories({
                                    ...selectedAccessories,
                                    [idx]: e.target.checked,
                                  })
                                }
                                className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                              />
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {acc.code}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              <span>{acc.detail}</span>
                              {acc.skipReason && (
                                <span className="text-slate-400"> · {acc.skipReason}</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              {acc.isLinear ? "Lineal (m)" : "Unidad"}
                            </td>
                            <td className="py-2 px-3">
                              {acc.isLinear ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    step="0.5"
                                    className="w-12 px-1.5 py-1 rounded border border-slate-200 font-mono text-xs text-center outline-none focus:border-sky-500"
                                    value={acc.quantity}
                                    onChange={(e) => {
                                      const next = [...parsed.accessories];
                                      next[idx] = {
                                        ...acc,
                                        quantity: parseFloat(e.target.value) || 1,
                                      };
                                      setParsed({ ...parsed, accessories: next });
                                    }}
                                  />
                                  <span className="text-slate-400">×</span>
                                  <input
                                    className="w-44 px-2 py-1 rounded border border-slate-200 font-mono text-xs outline-none focus:border-sky-500"
                                    value={acc.formula}
                                    onChange={(e) => {
                                      const next = [...parsed.accessories];
                                      next[idx] = { ...acc, formula: e.target.value };
                                      setParsed({ ...parsed, accessories: next });
                                    }}
                                  />
                                </div>
                              ) : (
                                <input
                                  type="number"
                                  step="0.1"
                                  className="w-16 px-2 py-1 rounded border border-slate-200 font-mono text-xs text-center outline-none focus:border-sky-500"
                                  value={acc.quantity}
                                  onChange={(e) => {
                                    const next = [...parsed.accessories];
                                    next[idx] = {
                                      ...acc,
                                      quantity: parseFloat(e.target.value) || 0,
                                    };
                                    setParsed({ ...parsed, accessories: next });
                                  }}
                                />
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              {acc.isLinear ? `${linearMeters} m` : `${acc.quantity} ${acc.unit}`}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {!checked ? (
                                <span className="text-slate-400">Omitido</span>
                              ) : matched ? (
                                <span className="text-emerald-700 font-medium">
                                  En catálogo
                                </span>
                              ) : (
                                <span className="text-amber-700 font-medium">
                                  Faltante
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {parsed && (
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-slate-600">
              {missingTotal > 0 ? (
                <span className="text-amber-800 font-medium">
                  Creá o vinculá los {missingTotal} códigos faltantes antes de importar para que la receta quede 100% operativa.
                </span>
              ) : (
                <span className="text-emerald-700 font-medium">
                  Todos los perfiles y accesorios seleccionados existen en tu catálogo.
                </span>
              )}
            </div>
            <div className="flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70 whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={missingTotal > 0}
                onClick={handleConfirmImport}
                className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <Check size={15} /> Importar Receta a AristaStudio
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ProductionReportImporterModal;
