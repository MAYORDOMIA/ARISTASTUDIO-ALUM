import React, { useState, useRef, useEffect } from "react";
import {
  Search,
  FileText,
  Trash2,
  Download,
  ExternalLink,
  Calendar,
  User,
  ArrowRight,
  Hammer,
  PackageCheck,
  Scissors,
  Layers,
  ChevronRight,
  X,
  Wallet,
  Globe,
  Boxes,
  Check,
  AlertTriangle,
} from "lucide-react";
import {
  Quote,
  GlobalConfig,
  ProductRecipe,
  AluminumProfile,
  Accessory,
  Glass,
  DVHInput,
  Treatment,
  BlindPanel,
  StockItem,
} from "../types";
import {
  generateClientDetailedPDF,
  generateMaterialsOrderPDF,
  generateAssemblyOrderPDF,
  generateBarOptimizationPDF,
  generateGlassOptimizationPDF,
  generateCostsPDF,
} from "../services/pdfGenerator";
import { calculateCompositePrice, formatCompositeName } from "../services/calculator";
import {
  extractQuoteMaterialsForStock,
  findMatchingStockItem,
} from "../services/stockService";
import { supabase, isSupabaseConfigured } from "../src/services/supabaseClient";
interface Props {
  quotes: Quote[];
  setQuotes: (quotes: Quote[]) => void;
  config: GlobalConfig;
  recipes: ProductRecipe[];
  aluminum: AluminumProfile[];
  accessories: Accessory[];
  glasses: Glass[];
  dvhInputs: DVHInput[];
  treatments: Treatment[];
  blindPanels: BlindPanel[];
  onEditQuote: (quote: Quote) => void;
  stockItems?: StockItem[];
  onDeductQuoteStock?: (
    quote: Quote,
    aluMode: "exact_meters" | "rounded_bars",
  ) => Promise<void>;
}
const QuotesHistory: React.FC<Props> = ({
  quotes,
  setQuotes,
  config,
  recipes,
  aluminum,
  accessories,
  glasses,
  dvhInputs,
  treatments,
  blindPanels,
  onEditQuote,
  stockItems = [],
  onDeductQuoteStock,
}) => {
  const [search, setSearch] = useState("");
  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null);
  const [stockModalQuote, setStockModalQuote] = useState<Quote | null>(null);
  const [aluDeductMode, setAluDeductMode] = useState<
    "exact_meters" | "rounded_bars"
  >("exact_meters");
  const [isDeducting, setIsDeducting] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);

  const getDeductedAt = (q: Quote): string | undefined =>
    q.stockDeductedAt || config.stockDeductedQuotes?.[q.id];

  const stockModalRequirements = React.useMemo(() => {
    if (!stockModalQuote) return [];
    return extractQuoteMaterialsForStock(
      stockModalQuote,
      recipes,
      aluminum,
      accessories,
      glasses,
      dvhInputs,
      config,
      blindPanels,
      treatments,
    );
  }, [
    stockModalQuote,
    recipes,
    aluminum,
    accessories,
    glasses,
    dvhInputs,
    config,
    blindPanels,
    treatments,
  ]);

  useEffect(() => {
    if (selectedQuote && window.innerWidth < 1280 && detailRef.current) {
      detailRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [selectedQuote]);
  const filteredQuotes = quotes
    .filter(
      (q) =>
        q.clientName.toLowerCase().includes(search.toLowerCase()) ||
        q.id.includes(search),
    )
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const deleteQuote = async (id: string) => {
    if (
      window.confirm(
        "¿Está seguro de eliminar esta cotización permanentemente?",
      )
    ) {
      setQuotes(quotes.filter((q) => q.id !== id));
      if (selectedQuote?.id === id) setSelectedQuote(null);
      if (isSupabaseConfigured) {
        const { error } = await supabase
          .from("presupuestos")
          .delete()
          .eq("id", id);
        if (error) console.error(error);
      }
    }
  };
  const downloadReport = (
    quote: Quote,
    type:
      | "presupuesto"
      | "taller"
      | "materiales"
      | "barras"
      | "vidrios"
      | "costos",
  ) => {
    try {
      switch (type) {
        case "presupuesto":
          generateClientDetailedPDF(
            quote,
            config,
            recipes,
            glasses,
            dvhInputs,
            treatments,
            accessories,
            blindPanels,
            aluminum,
          );
          break;
        case "taller":
          generateAssemblyOrderPDF(
            quote,
            recipes,
            aluminum,
            glasses,
            dvhInputs,
            blindPanels,
          );
          break;
        case "materiales":
          generateMaterialsOrderPDF(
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
          break;
        case "barras":
          generateBarOptimizationPDF(
            quote,
            recipes,
            aluminum,
            config,
            blindPanels,
            glasses,
            dvhInputs,
          );
          break;
        case "vidrios":
          generateGlassOptimizationPDF(
            quote,
            recipes,
            glasses,
            aluminum,
            dvhInputs,
            blindPanels,
          );
          break;
        case "costos":
          generateCostsPDF(quote, config, recipes, aluminum);
          break;
      }
    } catch (error: any) {
      console.error(
        "Error al generar el reporte técnico (msg):",
        error?.message || error,
      );
      alert("Error al generar el reporte técnico.");
    }
  };
  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString("es-AR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };
  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 lg:gap-6 bg-white p-4 lg:p-8 rounded-[1.5rem] lg:rounded-[2.5rem] border-2 border-slate-300 shadow-xl ring-1 ring-slate-200 transition-colors">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 lg:w-12 lg:h-12 bg-sky-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-sky-600/20 border-2 border-sky-700/30 shrink-0">
            <FileText size={20} />
          </div>
          <div>
            <h2 className="text-sm lg:text-xl font-black uppercase tracking-widest text-slate-800 ">
              Historial de Obras
            </h2>
            <p className="text-[8px] lg:text-[10px] text-slate-400 font-bold uppercase tracking-widest">
              Registros de Ingeniería y Presupuestos
            </p>
          </div>
        </div>
        <div className="relative w-full lg:w-96">
          <Search
            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300"
            size={16}
          />
          <input
            type="text"
            placeholder="Buscar..."
            className="w-full bg-slate-50 border-2 border-slate-200 pl-11 lg:pl-12 pr-4 lg:pr-6 py-3 lg:py-4 rounded-xl lg:rounded-2xl text-xs lg:text-sm focus:outline-none focus:border-sky-600 transition-all font-medium text-[#0f172a] shadow-inner"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        <div className="order-2 xl:order-1 xl:col-span-5 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar pr-4">
          {filteredQuotes.length > 0 ? (
            filteredQuotes.map((q) => (
              <div
                key={q.id}
                onClick={() => setSelectedQuote(q)}
                className={`group relative p-6 rounded-[2rem] border-2 transition-all cursor-pointer flex items-center justify-between shadow-sm ${selectedQuote?.id === q.id ? "bg-white border-sky-600 shadow-2xl scale-[1.02] ring-1 ring-sky-400/20" : "bg-white border-slate-200 hover:border-sky-300"}`}
              >
                <div className="flex items-center gap-5">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors border-2 ${selectedQuote?.id === q.id ? "bg-sky-600 text-white border-sky-700" : "bg-slate-50 text-slate-400 border-slate-200 group-hover:bg-sky-100 group-hover:text-sky-600 group-hover:border-sky-200"}`}
                  >
                    <User size={20} />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] text-sky-600 font-black uppercase tracking-widest">
                      {formatDate(q.date)}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-sm font-black text-slate-800 uppercase group-hover:text-sky-600 transition-colors truncate max-w-[200px]">
                        {q.clientName.replace("[WEB]", "").trim() || q.clientName}
                      </div>
                      {q.clientName.includes("[WEB]") && (
                        <span className="text-[8px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1 shrink-0">
                          <Globe size={9} /> Web
                        </span>
                      )}
                      {getDeductedAt(q) && (
                        <span className="text-[8px] font-black uppercase px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 flex items-center gap-1 shrink-0">
                          <Check size={9} /> Stock Desc.
                        </span>
                      )}
                    </div>
                    <div className="text-[9px] text-slate-400 font-bold uppercase tracking-widest flex items-center gap-2">
                      ID: {q.id.substring(0, 8)} | {q.items.length} ÍTEMS
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {q.discount && q.discount > 0 && (
                    <span className="text-[8px] font-black text-red-500 bg-red-50 px-2 py-0.5 rounded-full uppercase">
                      Descuento {q.discount}%
                    </span>
                  )}
                  <div className="text-sm font-black text-slate-900 font-mono">
                    ${q.totalPrice.toLocaleString()}
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteQuote(q.id);
                    }}
                    className="p-2 text-slate-300 hover:text-red-600 transition-colors border border-transparent hover:border-slate-200 rounded-lg"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="bg-white p-12 rounded-[2rem] border-4 border-dashed border-slate-200 text-center text-slate-300">
              <Calendar size={48} className="mx-auto mb-4 opacity-20" />
              <p className="text-xs font-black uppercase tracking-widest">
                No se encontraron registros
              </p>
            </div>
          )}
        </div>
        <div className="order-1 xl:order-2 xl:col-span-7" ref={detailRef}>
          {selectedQuote ? (
            <div className="bg-white rounded-[1.5rem] lg:rounded-[3rem] border-2 border-slate-300 shadow-2xl p-4 lg:p-10 space-y-6 lg:space-y-8 animate-in fade-in slide-in-from-right-4 duration-500 h-full flex flex-col ring-1 ring-slate-200 transition-colors">
              <div className="flex justify-between items-start border-b-2 border-slate-100 pb-4 lg:pb-8">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 lg:gap-3">
                    <span className="text-[8px] lg:text-[10px] text-sky-600 font-black uppercase tracking-widest bg-sky-600/10 px-3 py-1 rounded-full border-2 border-sky-600/20">
                      Expediente Industrial
                    </span>
                    <span className="text-[8px] lg:text-[10px] text-slate-400 font-mono">
                      MOD_VER_2.5
                    </span>
                  </div>
                  <h3 className="text-xl lg:text-3xl font-black text-slate-900 uppercase tracking-tighter leading-none">
                    {selectedQuote.clientName}
                  </h3>
                  <p className="text-[10px] lg:text-xs text-slate-500 font-bold">
                    Cotizado el {formatDate(selectedQuote.date)}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedQuote(null)}
                  className="p-2 lg:p-3 text-slate-400 hover:text-slate-800 transition-colors bg-slate-50 rounded-xl lg:rounded-2xl border-2 border-slate-200 shadow-sm"
                >
                  <X size={18} />
                </button>
                <button
                  onClick={() => onEditQuote(selectedQuote)}
                  className="p-2 lg:p-3 text-sky-600 hover:text-white hover:bg-sky-600 transition-colors bg-sky-50 rounded-xl lg:rounded-2xl border-2 border-sky-100 shadow-sm"
                >
                  Editar
                </button>
              </div>
              <div className="flex flex-col gap-6 lg:gap-8 h-full">
                <div className="order-1 grid grid-cols-2 lg:grid-cols-3 gap-2 lg:gap-4">
                  <button
                    onClick={() => downloadReport(selectedQuote, "presupuesto")}
                    className="flex flex-col lg:flex-row items-center lg:items-center justify-center lg:justify-start gap-3 lg:gap-4 p-4 lg:p-5 bg-slate-50 rounded-2xl border-2 border-slate-200 hover:border-sky-600 transition-all group shadow-sm ring-1 ring-transparent hover:ring-sky-600/10"
                  >
                    <div className="w-10 h-10 bg-sky-600/10 rounded-xl flex items-center justify-center text-sky-600 group-hover:bg-sky-600 group-hover:text-white border-2 border-sky-600/20 group-hover:border-sky-700 transition-all shrink-0">
                      <FileText size={20} />
                    </div>
                    <div className="text-center lg:text-left">
                      <div className="text-[9px] lg:text-[10px] font-black text-slate-800 uppercase tracking-widest leading-tight">
                        Presupuesto
                      </div>
                      <div className="text-[8px] lg:text-[9px] text-slate-400 font-bold uppercase mt-0.5">
                        Comercial
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => downloadReport(selectedQuote, "costos")}
                    className="flex flex-col lg:flex-row items-center lg:items-center justify-center lg:justify-start gap-3 lg:gap-4 p-4 lg:p-5 bg-amber-50 rounded-2xl border-2 border-amber-200 hover:border-amber-500 transition-all group shadow-sm ring-1 ring-transparent hover:ring-amber-500/10"
                  >
                    <div className="w-10 h-10 bg-amber-500/10 rounded-xl flex items-center justify-center text-amber-600 group-hover:bg-amber-500 group-hover:text-white border-2 border-amber-500/20 group-hover:border-amber-600 transition-all shrink-0">
                      <Wallet size={20} />
                    </div>
                    <div className="text-center lg:text-left">
                      <div className="text-[9px] lg:text-[10px] font-black text-slate-800 uppercase tracking-widest leading-tight">
                        Costos
                      </div>
                      <div className="text-[8px] lg:text-[9px] text-slate-400 font-bold uppercase mt-0.5">
                        Auditoría
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => downloadReport(selectedQuote, "taller")}
                    className="flex flex-col lg:flex-row items-center lg:items-center justify-center lg:justify-start gap-3 lg:gap-4 p-4 lg:p-5 bg-slate-50 rounded-2xl border-2 border-slate-200 hover:border-blue-500 transition-all group shadow-sm ring-1 ring-transparent hover:ring-blue-500/10"
                  >
                    <div className="w-10 h-10 bg-blue-500/10 rounded-xl flex items-center justify-center text-blue-600 group-hover:bg-blue-500 group-hover:text-white border-2 border-blue-500/20 group-hover:border-blue-600 transition-all shrink-0">
                      <Hammer size={20} />
                    </div>
                    <div className="text-center lg:text-left">
                      <div className="text-[9px] lg:text-[10px] font-black text-slate-800 uppercase tracking-widest leading-tight">
                        Hoja Armado
                      </div>
                      <div className="text-[8px] lg:text-[9px] text-slate-400 font-bold uppercase mt-0.5">
                        Taller
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => downloadReport(selectedQuote, "materiales")}
                    className="flex flex-col lg:flex-row items-center lg:items-center justify-center lg:justify-start gap-3 lg:gap-4 p-4 lg:p-5 bg-slate-50 rounded-2xl border-2 border-slate-200 hover:border-green-500 transition-all group shadow-sm ring-1 ring-transparent hover:ring-green-500/10"
                  >
                    <div className="w-10 h-10 bg-green-500/10 rounded-xl flex items-center justify-center text-green-600 group-hover:bg-green-500 group-hover:text-white border-2 border-green-500/20 group-hover:border-green-600 transition-all shrink-0">
                      <PackageCheck size={20} />
                    </div>
                    <div className="text-center lg:text-left">
                      <div className="text-[9px] lg:text-[10px] font-black text-slate-800 uppercase tracking-widest leading-tight">
                        Materiales
                      </div>
                      <div className="text-[8px] lg:text-[9px] text-slate-400 font-bold uppercase mt-0.5">
                        Consolidado
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => downloadReport(selectedQuote, "barras")}
                    className="flex flex-col lg:flex-row items-center lg:items-center justify-center lg:justify-start gap-3 lg:gap-4 p-4 lg:p-5 bg-sky-50 rounded-2xl border-2 border-sky-200 hover:border-sky-600 transition-all group shadow-sm ring-1 ring-transparent hover:ring-sky-600/10"
                  >
                    <div className="w-10 h-10 bg-sky-600/10 rounded-xl flex items-center justify-center text-sky-600 group-hover:bg-sky-600 group-hover:text-white border-2 border-sky-600/20 group-hover:border-sky-700 transition-all shrink-0">
                      <Scissors size={20} />
                    </div>
                    <div className="text-center lg:text-left">
                      <div className="text-[9px] lg:text-[10px] font-black text-slate-800 uppercase tracking-widest leading-tight">
                        Barras
                      </div>
                      <div className="text-[8px] lg:text-[9px] text-slate-400 font-bold uppercase mt-0.5">
                        Optimización
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => downloadReport(selectedQuote, "vidrios")}
                    className="flex flex-col lg:flex-row items-center lg:items-center justify-center lg:justify-start gap-3 lg:gap-4 p-4 lg:p-5 bg-blue-50 rounded-2xl border-2 border-blue-200 hover:border-blue-600 transition-all group shadow-sm ring-1 ring-transparent hover:ring-blue-600/10"
                  >
                    <div className="w-10 h-10 bg-blue-600/10 rounded-xl flex items-center justify-center text-blue-600 group-hover:bg-blue-500 group-hover:text-white border-2 border-blue-600/20 group-hover:border-blue-600 transition-all shrink-0">
                      <Layers size={20} />
                    </div>
                    <div className="text-center lg:text-left">
                      <div className="text-[9px] lg:text-[10px] font-black text-slate-800 uppercase tracking-widest leading-tight">
                        Vidrios
                      </div>
                      <div className="text-[8px] lg:text-[9px] text-slate-400 font-bold uppercase mt-0.5">
                        Optimización
                      </div>
                    </div>
                  </button>
                  {onDeductQuoteStock && (
                    <button
                      onClick={() => setStockModalQuote(selectedQuote)}
                      className={`col-span-2 lg:col-span-3 flex items-center justify-between gap-3 p-4 rounded-2xl border-2 transition-all group shadow-sm ${
                        getDeductedAt(selectedQuote)
                          ? "bg-emerald-50 border-emerald-300 hover:border-emerald-600"
                          : "bg-purple-50 border-purple-200 hover:border-purple-600"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center border-2 transition-all shrink-0 ${
                            getDeductedAt(selectedQuote)
                              ? "bg-emerald-600 text-white border-emerald-700"
                              : "bg-purple-600/10 text-purple-700 border-purple-600/20 group-hover:bg-purple-600 group-hover:text-white"
                          }`}
                        >
                          {getDeductedAt(selectedQuote) ? (
                            <Check size={20} />
                          ) : (
                            <Boxes size={20} />
                          )}
                        </div>
                        <div className="text-left">
                          <div className="text-[10px] lg:text-xs font-black text-slate-800 uppercase tracking-widest leading-tight">
                            {getDeductedAt(selectedQuote)
                              ? "Stock Ya Descontado (Ver / Reaplicar)"
                              : "Descontar Materiales de Stock"}
                          </div>
                          <div className="text-[9px] text-slate-500 font-bold uppercase mt-0.5">
                            {getDeductedAt(selectedQuote)
                              ? `Aplicado el ${formatDate(getDeductedAt(selectedQuote)!)}`
                              : "Descuenta Perfiles (Línea/Código/Color), Vidrios y Accesorios"}
                          </div>
                        </div>
                      </div>
                      <ChevronRight
                        size={18}
                        className="text-slate-400 group-hover:translate-x-1 transition-transform"
                      />
                    </button>
                  )}
                </div>
                <div className="order-2 flex-1 bg-slate-50 border-2 border-slate-200 rounded-3xl p-4 lg:p-6 overflow-y-auto custom-scrollbar space-y-3 shadow-inner">
                <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] mb-4">
                  Desglose de Ítems ({selectedQuote.items.length})
                </h4>
                {selectedQuote.items.map((item, idx) => {
                  const firstRecipe = recipes.find((r) => r.id === item.composition.modules?.[0]?.recipeId);
                  const isFrenteIntegral = firstRecipe?.line?.toLowerCase() === "frente integral";
                  const moduleNames = item.composition.modules
                    .map((m) => recipes.find((r) => r.id === m.recipeId)?.name)
                    .filter(Boolean);
                  const compositeName = formatCompositeName(moduleNames, isFrenteIntegral, "Producto");
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col lg:flex-row items-center lg:justify-between p-4 lg:p-5 bg-white rounded-2xl border-2 border-slate-200 shadow-sm transition-all hover:border-sky-600/30 gap-4"
                    >
                      <div className="flex flex-col lg:flex-row items-center gap-4 w-full lg:w-auto text-center lg:text-left">
                        <div className="w-16 h-12 lg:w-12 lg:h-10 bg-slate-50 rounded-xl flex flex-col items-center justify-center border border-slate-100 shrink-0">
                          <span className="text-[7px] font-black text-slate-400 uppercase tracking-tighter">
                            ABER.
                          </span>
                          <span className="text-[10px] font-black text-sky-600 truncate max-w-full px-1">
                            {item.itemCode || `POS#${idx + 1}`}
                          </span>
                        </div>
                        <div className="flex-1">
                          <div className="text-[10px] lg:text-[11px] font-black text-slate-800 uppercase tracking-tight">
                            {compositeName}
                          </div>
                          <div className="text-[9px] text-slate-500 font-mono font-bold flex flex-wrap justify-center lg:justify-start gap-2 items-center mt-1">
                            <span>
                              {item.width} x {item.height} mm
                              {item.cols && item.rows && item.cols > 0 && item.rows > 0 && (
                                <span className="ml-1 text-sky-500 font-black">
                                  ({item.cols}x{item.rows})
                                </span>
                              )}
                              | {item.quantity} UNID.
                            </span>
                            {item.quotingMode && item.quotingMode !== "Completa" && (
                              <span className="bg-sky-100 text-sky-600 px-2 py-0.5 rounded-full text-[7px] font-black uppercase tracking-widest">{item.quotingMode}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="w-full lg:w-auto flex justify-center lg:justify-end">
                        <select
                          className="w-full lg:w-auto text-[9px] font-black uppercase bg-slate-50 p-2.5 rounded-xl border border-slate-200 focus:border-sky-500 outline-none transition-colors shadow-sm"
                          value={item.colorId}
                          onChange={async (e) => {
                            const newColorId = e.target.value;
                            const treatment = treatments.find(
                              (t) => t.id === newColorId,
                            );
                            if (!treatment) return;
                            const updatedItems = selectedQuote.items.map(
                              (it) => {
                                if (it.id === item.id) {
                                  const { finalPrice, breakdown } =
                                    calculateCompositePrice(
                                      { ...it, colorId: newColorId },
                                      recipes,
                                      aluminum,
                                      config,
                                      treatment,
                                      glasses,
                                      accessories,
                                      dvhInputs,
                                      blindPanels,
                                      it.glazingBeadStyle || "Recto",
                                    );
                                  return {
                                    ...it,
                                    colorId: newColorId,
                                    calculatedCost: finalPrice,
                                    breakdown,
                                  };
                                }
                                return it;
                              },
                            );
                            const subtotal = updatedItems.reduce(
                              (acc, it) =>
                                acc + it.calculatedCost * it.quantity,
                              0,
                            );
                            const totalPrice = Math.round(
                              subtotal * (1 + config.taxRate / 100),
                            );
                            const updatedQuote = {
                              ...selectedQuote,
                              items: updatedItems,
                              totalPrice,
                            };
                            setSelectedQuote(updatedQuote);
                            setQuotes(
                              quotes.map((q) =>
                                q.id === selectedQuote.id ? updatedQuote : q,
                              ),
                            );
                            if (isSupabaseConfigured) {
                              try {
                                const userRes = await supabase.auth.getUser();
                                const cleanItemsForDb = updatedQuote.items.map((i) => ({
                                  ...i,
                                  previewImage: i.previewImage && i.previewImage.length > 50000 
                                    ? undefined 
                                    : i.previewImage,
                                }));

                                if (userRes?.data?.user) {
                                  const { error } = await supabase
                                    .from("presupuestos")
                                    .upsert(
                                      {
                                        id: updatedQuote.id,
                                        user_id: userRes.data.user.id,
                                        cliente_nombre: updatedQuote.clientName,
                                        total: updatedQuote.totalPrice,
                                        items: cleanItemsForDb,
                                        created_at: updatedQuote.date,
                                        estado: "borrador",
                                      },
                                      { onConflict: "id" },
                                    );
                                  if (error) {
                                    console.warn(
                                      "Error updating quote in DB",
                                      error,
                                    );
                                  }
                                }
                              } catch (dbErr: any) {
                                console.warn("Fallo de red al actualizar presupuesto en la nube:", dbErr?.message || dbErr);
                              }
                            }
                          }}
                        >
                          {treatments.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <div className="text-xs font-black text-slate-900 font-mono">
                          $
                          {(
                            item.calculatedCost * item.quantity
                          ).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
                <div className="pt-6 border-t-2 border-slate-100 flex items-center justify-between">
                  <div className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">
                    Liquidación Final Total
                  </div>
                  <div className="text-4xl font-black text-slate-900 tracking-tighter leading-none font-mono">
                    ${selectedQuote.totalPrice.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full min-h-[500px] flex flex-col items-center justify-center bg-white rounded-[3rem] border-4 border-dashed border-slate-200 text-slate-200 space-y-6 transition-colors">
              <Calendar size={80} className="animate-pulse-soft opacity-10" />
              <p className="text-sm font-black uppercase tracking-[0.5em] text-slate-300 ">
                Seleccione una cotización para ver ingeniería
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Modal de Confirmación de Descuento de Stock */}
      {stockModalQuote && onDeductQuoteStock && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center">
                  <Boxes size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-slate-900">
                    Descontar Materiales de Stock
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase">
                    Obra: {stockModalQuote.clientName}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setStockModalQuote(null)}
                className="p-2 rounded-xl hover:bg-slate-200 text-slate-400"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto custom-scrollbar space-y-4 flex-1">
              {getDeductedAt(stockModalQuote) && (
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle size={16} className="shrink-0" />
                  <span>
                    Esta obra ya tuvo un descuento de stock el{" "}
                    {formatDate(getDeductedAt(stockModalQuote)!)}. Si confirmas de nuevo, volverá a descontar los materiales.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                  Criterio de descuento en Aluminio:
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAluDeductMode("exact_meters")}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase border ${
                      aluDeductMode === "exact_meters"
                        ? "bg-sky-600 text-white border-sky-700"
                        : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    Metros Exactos (Fracción Barra)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAluDeductMode("rounded_bars")}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase border ${
                      aluDeductMode === "rounded_bars"
                        ? "bg-sky-600 text-white border-sky-700"
                        : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    Barras Enteras Redondeadas
                  </button>
                </div>
              </div>

              {stockModalRequirements.length === 0 ? (
                <div className="py-10 text-center text-xs font-bold uppercase text-slate-400">
                  No se detectaron materiales cuantificables en esta cotización.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[9px] font-black uppercase text-slate-500">
                      <tr>
                        <th className="p-2.5">Rubro</th>
                        <th className="p-2.5">Línea · Código · Color</th>
                        <th className="p-2.5 text-right">Requerido</th>
                        <th className="p-2.5 text-right">En Stock</th>
                        <th className="p-2.5 text-right">Saldo Post-Desc.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stockModalRequirements.map((req) => {
                        const existing = findMatchingStockItem(stockItems, {
                          category: req.category,
                          itemId: req.itemId,
                          code: req.code,
                          line: req.line,
                          colorId: req.colorId,
                        });
                        const currentQty = existing?.quantity ?? 0;
                        const deductQty =
                          req.category === "aluminum" &&
                          aluDeductMode === "rounded_bars"
                            ? req.requiredRoundedBars || req.requiredQty
                            : req.requiredQty;
                        const afterQty = currentQty - deductQty;
                        return (
                          <tr key={req.key} className="hover:bg-slate-50">
                            <td className="p-2.5 text-[10px] font-black uppercase text-slate-500">
                              {req.category === "aluminum"
                                ? "Aluminio"
                                : req.category === "glass"
                                  ? "Vidrio"
                                  : "Accesorio"}
                            </td>
                            <td className="p-2.5">
                              <div className="font-mono font-black text-slate-900">
                                {req.code}
                                {req.line ? ` · ${req.line}` : ""}
                                {req.colorName ? ` · ${req.colorName}` : ""}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                                {req.detail}
                              </div>
                            </td>
                            <td className="p-2.5 text-right font-mono font-black text-purple-700">
                              -{deductQty.toFixed(req.category === "accessory" ? 0 : 2)}{" "}
                              {req.unit}
                              {req.category === "aluminum" && req.totalMeters !== undefined && (
                                <div className="text-[10px] text-slate-400">
                                  ({req.totalMeters.toFixed(2)} m)
                                </div>
                              )}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-slate-700">
                              {existing
                                ? `${currentQty.toFixed(2)} ${existing.unit}`
                                : "0 (Sin alta)"}
                            </td>
                            <td
                              className={`p-2.5 text-right font-mono font-black ${
                                afterQty < 0 ? "text-red-600" : "text-emerald-700"
                              }`}
                            >
                              {afterQty.toFixed(2)} {req.unit}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="p-5 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setStockModalQuote(null)}
                className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-black uppercase text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeducting || stockModalRequirements.length === 0}
                onClick={async () => {
                  if (!stockModalQuote) return;
                  setIsDeducting(true);
                  try {
                    await onDeductQuoteStock(stockModalQuote, aluDeductMode);
                    setStockModalQuote(null);
                  } finally {
                    setIsDeducting(false);
                  }
                }}
                className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-xs font-black uppercase tracking-widest shadow-md flex items-center gap-2"
              >
                <Check size={16} />
                {isDeducting
                  ? "Descontando..."
                  : "Confirmar Descuento de Stock"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default QuotesHistory;
