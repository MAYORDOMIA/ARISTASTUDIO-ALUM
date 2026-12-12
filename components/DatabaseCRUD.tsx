import React, { useState, useRef, useMemo, useEffect } from "react";
import {
  Plus,
  Trash2,
  Upload,
  Search,
  CheckCircle2,
  Download,
  Database as DbIcon,
  Palette,
  Droplets,
  Thermometer,
  Box,
  AlertTriangle,
  Info,
  ShieldCheck,
  Zap,
  Database,
  Cloud,
  RefreshCw,
  Lock,
  Unlock,
  ShieldAlert,
  X,
  Image as ImageIcon,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  AluminumProfile,
  Glass,
  BlindPanel,
  Accessory,
  DVHInput,
  Treatment,
  GlobalConfig,
  ProductRecipe,
  Quote,
} from "../types";
import { DATABASE_TABS } from "../constants";
import * as XLSX from "xlsx";
import {
  pullUpdatesFromMaster,
  saveBulkData,
  wipeUserInventory,
} from "../src/services/migrationService";
import {
  buildMaterialUsageIndex,
  getUsage,
  MaterialCategory,
  MaterialUsageInfo,
} from "../services/materialUsage";
import {
  uploadProfileImage,
  deleteProfileImage,
  exportProfileImagesManifest,
  distributeProfileImagesToUsers,
  normalizeProfileImagesPayload,
  SUPABASE_PROFILE_STORAGE_SQL,
  PROFILE_IMAGE_BUCKET,
} from "../services/profileImageService";
import { ProfileImageThumb } from "./ProfileImageThumb";
interface Props {
  aluminum: AluminumProfile[];
  setAluminum: (data: AluminumProfile[]) => void;
  glasses: Glass[];
  setGlasses: (data: Glass[]) => void;
  blindPanels: BlindPanel[];
  setBlindPanels: (data: BlindPanel[]) => void;
  accessories: Accessory[];
  setAccessories: (data: Accessory[]) => void;
  dvhInputs: DVHInput[];
  setDvhInputs: (data: DVHInput[]) => void;
  treatments: Treatment[];
  setTreatments: (data: Treatment[]) => void;
  config: GlobalConfig;
  setConfig: (config: GlobalConfig) => void;
  session: any;
  recipes: ProductRecipe[];
  setRecipes: (data: ProductRecipe[]) => void;
  quotes: Quote[];
}
const DatabaseCRUD: React.FC<Props> = ({
  aluminum,
  setAluminum,
  glasses,
  setGlasses,
  blindPanels,
  setBlindPanels,
  accessories,
  setAccessories,
  dvhInputs,
  setDvhInputs,
  treatments,
  setTreatments,
  config,
  setConfig,
  session,
  recipes,
  setRecipes,
  quotes,
}) => {
  const [activeSubTab, setActiveSubTab] = useState("aluminum");
  const [search, setSearch] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newElement, setNewElement] = useState<any>({});
  const [imgRefreshTick, setImgRefreshTick] = useState(0);
  const [uploadingProfileCode, setUploadingProfileCode] = useState<string | null>(null);
  const [profileImageModalItem, setProfileImageModalItem] = useState<AluminumProfile | null>(null);
  const [profileImageStatusMsg, setProfileImageStatusMsg] = useState<string | null>(null);
  const [storageSetupHelp, setStorageSetupHelp] = useState<{
    error?: string;
    reason: "bucket" | "rls";
  } | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [pendingAddImageFile, setPendingAddImageFile] = useState<File | null>(null);
  const [aluminumPage, setAluminumPage] = useState(0);
  const ALUMINUM_PAGE_SIZE = 60;

  useEffect(() => {
    setAluminumPage(0);
  }, [search, activeSubTab]);

  const filteredSortedAluminum = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? aluminum.filter(
          (p) =>
            String(p.code || "").toLowerCase().includes(q) ||
            String(p.detail || "").toLowerCase().includes(q),
        )
      : [...aluminum];
    return list.sort((a, b) => (a.detail || "").localeCompare(b.detail || ""));
  }, [aluminum, search]);

  const totalAluminumPages = Math.max(
    1,
    Math.ceil(filteredSortedAluminum.length / ALUMINUM_PAGE_SIZE),
  );
  const safeAluminumPage = Math.min(aluminumPage, totalAluminumPages - 1);
  const pagedAluminum = useMemo(
    () =>
      filteredSortedAluminum.slice(
        safeAluminumPage * ALUMINUM_PAGE_SIZE,
        (safeAluminumPage + 1) * ALUMINUM_PAGE_SIZE,
      ),
    [filteredSortedAluminum, safeAluminumPage],
  );

  const handleUploadProfileImage = async (code: string, file: File) => {
    setUploadingProfileCode(code);
    setProfileImageStatusMsg(null);
    try {
      const res = await uploadProfileImage({
        code,
        file,
        userId: session?.user?.id,
      });
      if (res.ok) {
        setImgRefreshTick((t) => t + 1);
        const kb = ((res.sizeBytes || 0) / 1024).toFixed(1);
        setProfileImageStatusMsg(
          `Imagen guardada (${kb} KB WebP${res.storedLocally ? " en navegador" : ""}).`,
        );
      } else if (res.needsBucketSetup || res.needsRlsSetup) {
        setStorageSetupHelp({
          error: res.error,
          reason: res.needsBucketSetup ? "bucket" : "rls",
        });
      } else {
        setProfileImageStatusMsg(res.error || "No se pudo subir la imagen.");
      }
    } catch (err: any) {
      setProfileImageStatusMsg(err?.message || "Error al procesar la imagen.");
    } finally {
      setUploadingProfileCode(null);
    }
  };

  const handleDeleteProfileImage = async (code: string) => {
    setUploadingProfileCode(code);
    setProfileImageStatusMsg(null);
    try {
      const res = await deleteProfileImage({
        code,
        userId: session?.user?.id,
      });
      if (res.ok) {
        setImgRefreshTick((t) => t + 1);
        setProfileImageStatusMsg("Imagen eliminada.");
      } else {
        setProfileImageStatusMsg(res.error || "No se pudo eliminar la imagen.");
      }
    } finally {
      setUploadingProfileCode(null);
    }
  };

  // Protección de materiales asignados a recetas o presupuestos
  const usageIndex = useMemo(
    () => buildMaterialUsageIndex(recipes, quotes, blindPanels, dvhInputs),
    [recipes, quotes, blindPanels, dvhInputs],
  );
  const [unlockedRowIds, setUnlockedRowIds] = useState<Record<string, boolean>>({});
  const [precautionEditModal, setPrecautionEditModal] = useState<{
    id: string;
    category: MaterialCategory;
    codeOrName: string;
    detail: string;
    fieldLabel: string;
    usage: MaterialUsageInfo;
  } | null>(null);
  const [deleteProtectionModal, setDeleteProtectionModal] = useState<{
    id: string;
    category: MaterialCategory;
    codeOrName: string;
    detail: string;
    usage: MaterialUsageInfo;
    onConfirmDelete: () => void;
  } | null>(null);
  const [pendingExcelImport, setPendingExcelImport] = useState<{
    alu: any[] | null;
    gls: any[] | null;
    acc: any[] | null;
    bld: any[] | null;
    dvh: any[] | null;
    trt: any[] | null;
  } | null>(null);

  const openPrecautionModal = (
    id: string,
    category: MaterialCategory,
    codeOrName: string,
    detail: string,
    fieldLabel: string,
    usage: MaterialUsageInfo,
  ) => {
    setPrecautionEditModal({
      id,
      category,
      codeOrName,
      detail,
      fieldLabel,
      usage,
    });
  };

  const requestProtectedDelete = (
    id: string,
    category: MaterialCategory,
    codeOrName: string,
    detail: string,
    usage: MaterialUsageInfo,
    onConfirmDelete: () => void,
  ) => {
    setDeleteProtectionModal({
      id,
      category,
      codeOrName,
      detail,
      usage,
      onConfirmDelete,
    });
  };

  const getProtectedInputProps = (
    category: MaterialCategory,
    itemId: string,
    codeOrName: string,
    detail: string,
    fieldLabel: string,
    usage: MaterialUsageInfo,
  ) => {
    const locked = usage.inUse && !unlockedRowIds[itemId];
    if (!locked) return {};
    return {
      readOnly: true,
      title: `Protegido (${fieldLabel}): asignado a ${usage.recipeNames.length} receta(s). Haz clic para editar con precaución.`,
      onMouseDown: (e: React.MouseEvent) => {
        e.preventDefault();
        openPrecautionModal(itemId, category, codeOrName, detail, fieldLabel, usage);
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key !== "Tab") {
          e.preventDefault();
          openPrecautionModal(itemId, category, codeOrName, detail, fieldLabel, usage);
        }
      },
    };
  };

  const getProtectedControlProps = (
    category: MaterialCategory,
    itemId: string,
    codeOrName: string,
    detail: string,
    fieldLabel: string,
    usage: MaterialUsageInfo,
  ) => {
    const locked = usage.inUse && !unlockedRowIds[itemId];
    return {
      locked,
      guardClick: (e: React.MouseEvent) => {
        if (!locked) return false;
        e.preventDefault();
        openPrecautionModal(itemId, category, codeOrName, detail, fieldLabel, usage);
        return true;
      },
      guardKeyDown: (e: React.KeyboardEvent) => {
        if (!locked || e.key === "Tab") return false;
        e.preventDefault();
        openPrecautionModal(itemId, category, codeOrName, detail, fieldLabel, usage);
        return true;
      },
    };
  };

  const renderUsageAndDeleteCell = (
    category: MaterialCategory,
    itemId: string,
    codeOrName: string,
    detail: string,
    usage: MaterialUsageInfo,
    onConfirmDelete: () => void,
    trashSize = 14,
  ) => {
    const isUnlocked = Boolean(unlockedRowIds[itemId]);
    return (
      <div className="flex items-center justify-end gap-1.5">
        {usage.inUse && (
          <button
            type="button"
            onClick={() => {
              if (isUnlocked) {
                setUnlockedRowIds((prev) => {
                  const next = { ...prev };
                  delete next[itemId];
                  return next;
                });
              } else {
                openPrecautionModal(
                  itemId,
                  category,
                  codeOrName,
                  detail,
                  "Registro completo",
                  usage,
                );
              }
            }}
            title={
              isUnlocked
                ? "Edición habilitada temporalmente. Clic para volver a bloquear."
                : `Asignado a ${usage.recipeNames.length} receta(s) y ${usage.quoteRefs.length} presupuesto(s). Clic para desbloquear.`
            }
            className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider flex items-center gap-1 border transition-all whitespace-nowrap ${
              isUnlocked
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
            }`}
          >
            {isUnlocked ? <Unlock size={11} /> : <Lock size={11} />}
            {isUnlocked
              ? "Editando"
              : usage.recipeNames.length > 0
                ? `${usage.recipeNames.length} rec.`
                : `${usage.quoteRefs.length} pres.`}
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            requestProtectedDelete(
              itemId,
              category,
              codeOrName,
              detail,
              usage,
              onConfirmDelete,
            )
          }
          title={
            usage.inRecipes
              ? "No se puede eliminar: asignado a una o más recetas"
              : "Eliminar registro"
          }
          className={
            usage.inRecipes
              ? "p-2 rounded-lg text-slate-300 hover:text-amber-600 hover:bg-amber-50 transition-all cursor-not-allowed"
              : "btn-delete"
          }
        >
          <Trash2 size={trashSize} />
        </button>
      </div>
    );
  };

  const openAddModal = () => {
    let initialFields: any = {};
    if (activeSubTab === "aluminum") {
      initialFields = {
        code: "",
        detail: "",
        weightPerMeter: 0,
        barLength: 6,
        treatmentCost: 0,
        thickness: 0,
        isGlazingBead: false,
        glazingBeadStyle: "Recto",
        minGlassThickness: 0,
        maxGlassThickness: 0,
      };
    } else if (activeSubTab === "glasses") {
      initialFields = {
        code: "",
        detail: "",
        thickness: 4,
        width: 2400,
        height: 1800,
        pricePerM2: 0,
        isMirror: false,
      };
    } else if (activeSubTab === "accessories") {
      initialFields = {
        code: "",
        detail: "",
        unitPrice: 0,
      };
    } else if (activeSubTab === "dvh") {
      initialFields = {
        type: "Cámara",
        detail: "",
        thickness: 12,
        cost: 0,
      };
    } else if (activeSubTab === "treatments") {
      initialFields = {
        name: "",
        pricePerKg: 0,
        hexColor: "#475569",
      };
    } else if (activeSubTab === "blindPanels") {
      initialFields = {
        code: "",
        detail: "",
        price: 0,
        unit: "m2",
        weightPerMeter: 0,
        barLength: 6,
      };
    }
    setNewElement(initialFields);
    setPendingAddImageFile(null);
    setShowAddModal(true);
  };

  const handleSaveNewElement = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const codeOrName = newElement.code || newElement.name;
    if (!codeOrName || !codeOrName.trim()) {
      alert("Por favor ingresa un código o nombre válido.");
      return;
    }
    if (activeSubTab !== "treatments" && (!newElement.detail || !newElement.detail.trim())) {
      alert("Por favor ingresa una descripción para el elemento.");
      return;
    }

    const generatedId = Date.now().toString();
    const itemToAdd = { ...newElement, id: generatedId };

    if (activeSubTab === "aluminum") {
      setAluminum([...aluminum, itemToAdd]);
      if (pendingAddImageFile && itemToAdd.code) {
        void handleUploadProfileImage(itemToAdd.code, pendingAddImageFile);
      }
    } else if (activeSubTab === "glasses") {
      setGlasses([...glasses, itemToAdd]);
    } else if (activeSubTab === "accessories") {
      setAccessories([...accessories, itemToAdd]);
    } else if (activeSubTab === "dvh") {
      setDvhInputs([...dvhInputs, itemToAdd]);
    } else if (activeSubTab === "treatments") {
      setTreatments([...treatments, itemToAdd]);
    } else if (activeSubTab === "blindPanels") {
      setBlindPanels([...blindPanels, itemToAdd]);
    }

    setPendingAddImageFile(null);
    setShowAddModal(false);
  };
  const filter = (val: any) =>
    String(val || "")
      .toLowerCase()
      .includes(search.toLowerCase()); // MAPEADOR TÉCNICO DE CABECERAS (Normaliza variaciones de Excel)
  const normalizeKey = (key: string): string => {
    const k = key
      .toLowerCase()
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, ""); // Quitar acentos .replace(/[^a-z0-9]/g, ""); // Quitar espacios y símbolos // Identificadores
    if (
      ["codigo", "cod", "code", "articulo", "art", "id", "sku", "ref"].includes(
        k,
      )
    )
      return "code";
    if (
      [
        "descripcion",
        "desc",
        "detalle",
        "detail",
        "description",
        "nombre",
        "perfil",
        "producto",
        "item",
      ].includes(k)
    )
      return "detail";
    if (["tipo", "type", "tipoinsumo"].includes(k)) return "type"; // Medidas Físicas
    if (
      [
        "peso",
        "kg",
        "kgm",
        "weight",
        "pesopormetro",
        "pesometros",
        "kilogramos",
        "pesokg",
        "pesolineal",
        "pesokgm",
      ].includes(k)
    )
      return "weightPerMeter";
    if (
      [
        "largo",
        "barra",
        "length",
        "largobarra",
        "medidabarra",
        "longitud",
        "mts",
        "metros",
        "largom",
      ].includes(k)
    )
      return "barLength";
    if (
      [
        "espesor",
        "thickness",
        "profundidad",
        "mm",
        "anchoala",
        "espesordb",
        "grosor",
        "espesormm",
      ].includes(k)
    )
      return "thickness";
    if (
      ["ancho", "width", "dimx", "base", "anchoplancha", "anchomm"].includes(k)
    )
      return "width";
    if (
      ["alto", "height", "dimy", "altura", "altoplancha", "altomm"].includes(k)
    )
      return "height"; // Precios y Costos
    if (
      [
        "preciom2",
        "costom2",
        "m2",
        "priceperm2",
        "pm2",
        "preciopormetrocuadrado",
        "glassprice",
      ].includes(k)
    )
      return "pricePerM2";
    if (
      [
        "costo",
        "precio",
        "unitario",
        "unitprice",
        "preciounitario",
        "punit",
        "costounitario",
        "unid",
        "cadauno",
        "valor",
      ].includes(k)
    )
      return "unitPrice";
    if (
      [
        "preciokg",
        "pkg",
        "priceperkg",
        "costokg",
        "valorkg",
        "pintura",
      ].includes(k)
    )
      return "pricePerKg";
    if (
      [
        "costoextra",
        "treatmentcost",
        "costotratamiento",
        "extraperfil",
      ].includes(k)
    )
      return "treatmentCost"; // Atributos
    if (["unidad", "unit", "medida", "tipo"].includes(k)) return "unit";
    if (["hex", "color", "hexcolor", "html", "codigocolor"].includes(k))
      return "hexColor";
    if (["espejo", "mirror", "ismirror", "reflectante", "esespejo"].includes(k))
      return "isMirror"; // Contravidrios
    if (["contravidrio", "escontravidrio", "isglazingbead", "bead"].includes(k))
      return "isGlazingBead";
    if (
      [
        "estilo",
        "style",
        "beadstyle",
        "tipocontravidrio",
        "estilocontravidrio",
      ].includes(k)
    )
      return "glazingBeadStyle";
    if (["minvidrio", "minglass", "vidriomin", "glassmin"].includes(k))
      return "minGlassThickness";
    if (["maxvidrio", "maxglass", "vidriomax", "glassmax"].includes(k))
      return "maxGlassThickness";
    return k;
  };
  const [isPullingUpdates, setIsPullingUpdates] = useState(false);
  const [showWipeModal, setShowWipeModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const handleFetchUpdates = async () => {
    if (!session?.user?.id) return; // We explicitly avoid showing this to the master user themselves (though they shouldn't need it)
    if (session.user.email === "aristastudiouno@gmail.com") {
      alert(
        "No necesitas buscar actualizaciones porque tú eres el usuario maestro.",
      );
      return;
    }
    if (
      !confirm(
        "¿Deseas buscar nuevos productos en la base de datos del Administrador? Esto NO borrará tus datos actuales, solo agregará lo que falte.",
      )
    )
      return;
    setIsPullingUpdates(true);
    try {
      const res = await pullUpdatesFromMaster(session.user.id);
      if (res.errors.length > 0) {
        console.error("Errores parciales al actualizar:", res.errors);
      }
      if (res.added > 0) {
        alert(
          `¡Sincronización exitosa! Se añadieron ${res.added} productos nuevos a tu base de datos.\nLa página se recargará para mostrar los cambios.`,
        );
        window.location.reload();
      } else {
        alert(
          "Tu base de datos ya está al día. No se encontraron productos nuevos en el servidor del Administrador.",
        );
      }
    } catch (e: any) {
      alert("Hubo un error al buscar actualizaciones: " + e.message);
    } finally {
      setIsPullingUpdates(false);
    }
  };
  const handleExportToExcel = () => {
    const wb = XLSX.utils.book_new(); // Generar datos con nombres de columna exactos pedidos por el usuario
    const exportAlu = aluminum.map((p) => ({
      Código: p.code,
      Descripción: p.detail,
      Peso_KG_M: p.weightPerMeter,
      Largo_M: p.barLength,
      Espesor_MM: p.thickness,
      Costo_Extra: p.treatmentCost,
      Es_Contravidrio: p.isGlazingBead ? "SI" : "NO",
      Estilo_Contravidrio: p.glazingBeadStyle || "",
      Min_Vidrio: p.minGlassThickness || 0,
      Max_Vidrio: p.maxGlassThickness || 0,
    }));
    const exportGlass = glasses.map((g) => ({
      Código: g.code,
      Descripción: g.detail,
      Ancho_MM: g.width,
      Alto_MM: g.height,
      Precio_M2: g.pricePerM2,
      Es_Espejo: g.isMirror ? "SI" : "NO",
    }));
    const exportAcc = accessories.map((a) => ({
      Código: a.code,
      Descripción: a.detail,
      Costo: a.unitPrice,
    }));
    const exportBlind = blindPanels.map((b) => ({
      Código: b.code,
      Descripción: b.detail,
      Costo: b.price,
      Unidad: b.unit,
    }));
    const exportDVH = dvhInputs.map((d) => ({
      Tipo: d.type,
      Descripción: d.detail,
      Costo: d.cost,
    }));
    const exportTreat = treatments.map((t) => ({
      Nombre: t.name,
      Precio_KG: t.pricePerKg,
      HEX: t.hexColor,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(exportAlu),
      "Aluminio",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(exportGlass),
      "Vidrios",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(exportAcc),
      "Accesorios",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(exportBlind),
      "Paneles",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(exportDVH),
      "DVH",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(exportTreat),
      "Pinturas",
    );
    XLSX.writeFile(
      wb,
      `BACKUP_ARISTA_SISTEMAS_${new Date().toISOString().split("T")[0]}.xlsx`,
    );
  };
  const handleExportToJSON = async () => {
    const profileImages = await exportProfileImagesManifest(
      aluminum,
      session?.user?.id,
    );
    const backupData = {
      aluminum,
      glasses,
      blindPanels,
      accessories,
      dvhInputs,
      treatments,
      recipes,
      quotes,
      ...(Object.keys(profileImages).length > 0 ? { profileImages } : {}),
      version: "2.0",
      timestamp: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `RESPALDO_TECNICO_ARISTA_${new Date().toISOString().split("T")[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };
  const handleImportFromJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingImportFile(file);
    setShowImportModal(true);
    if (e.target) e.target.value = ""; /* Reset input */
  };
  const processJSONImport = (wantsOverwrite: boolean) => {
    if (!pendingImportFile) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const imported = JSON.parse(evt.target?.result as string);
        const mergeArrays = (existing: any[], incoming: any[]) => {
          if (wantsOverwrite) return incoming; // If overwrite, just

          // return the incoming data
          if (!existing || existing.length === 0) return incoming;
          if (!incoming || incoming.length === 0) return existing;
          const map = new Map(existing.map((x) => [x.id, x]));
          incoming.forEach((x) => map.set(x.id, x));
          return Array.from(map.values());
        };
        if (imported.aluminum)
          setAluminum(mergeArrays(aluminum, imported.aluminum));
        if (imported.glasses)
          setGlasses(mergeArrays(glasses, imported.glasses));
        if (imported.blindPanels)
          setBlindPanels(mergeArrays(blindPanels, imported.blindPanels));
        if (imported.accessories)
          setAccessories(mergeArrays(accessories, imported.accessories));
        if (imported.dvhInputs)
          setDvhInputs(mergeArrays(dvhInputs, imported.dvhInputs));
        if (imported.treatments)
          setTreatments(mergeArrays(treatments, imported.treatments));
        if (imported.recipes) {
          setRecipes(mergeArrays(recipes, imported.recipes));
        }
        const importedImages = normalizeProfileImagesPayload(
          imported.profileImages || imported.imagenesPerfiles || imported.imagenes,
        );
        if (importedImages && session?.user?.id) {
          await distributeProfileImagesToUsers({
            targetUserIds: [session.user.id],
            sourceUserId: session.user.id,
            manifest: importedImages,
          });
          setImgRefreshTick((t) => t + 1);
        }
        setShowImportModal(false);
        setPendingImportFile(null); // We use a small visual toast instead of alert, or just

        /* let them see the UI update. Alert is blocked in iframes too. */
      } catch (err) {
        setShowImportModal(false);
        setPendingImportFile(null);
      }
    };
    reader.readAsText(pendingImportFile);
  };
  const handleWipeDatabase = () => {
    setShowWipeModal(true);
  };
  const confirmWipeDatabase = () => {
    setAluminum([]);
    setGlasses([]);
    setBlindPanels([]);
    setAccessories([]);
    setDvhInputs([]);
    setTreatments([]);
    setRecipes([]);
    setShowWipeModal(false);
  };
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [driveUrl, setDriveUrl] = useState("");
  const [showDriveModal, setShowDriveModal] = useState(false);
  const handleSyncWithDrive = async () => {
    if (!driveUrl) {
      alert("Por favor ingresa el link de tu Google Sheet.");
      return;
    }
    setSyncingDrive(true);
    try {
      /* Extract the spreadsheet ID from the URL */ const match =
        driveUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
      if (!match) {
        throw new Error(
          "Link inválido. Asegúrate de que sea un link de Google Sheets.",
        );
      }
      const sheetId = match[1];
      /* We need the sheet to be published... */ const exportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx`;
      const response = await fetch(exportUrl);
      if (!response.ok)
        throw new Error(
          "No se pudo acceder al archivo. Asegúrate de que el link tenga permisos de 'Cualquier persona con el enlace puede leer'.",
        );
      const arrayBuffer = await response.arrayBuffer();
      const data = new Uint8Array(arrayBuffer);
      const wb = XLSX.read(data, { type: "array" }); // Re-use the import logic
      const processSheet = (
        possibleNames: string[],
        entityType: "alu" | "glass" | "acc" | "blind" | "dvh" | "trt",
      ) => {
        const sheetKey = Object.keys(wb.Sheets).find((k) =>
          possibleNames.some((name) =>
            k.toLowerCase().includes(name.toLowerCase()),
          ),
        );
        if (!sheetKey) return null;
        const raw = XLSX.utils.sheet_to_json(wb.Sheets[sheetKey], {
          defval: "",
        }) as any[];
        if (raw.length === 0) return null;
        return raw.map((row, idx) => {
          const normalizedRow: any = { id: row.id || `${Date.now()}-${idx}` };
          Object.keys(row).forEach((key) => {
            let normKey = normalizeKey(key);
            let val = row[key]; // Reasignación inteligente de precios según entidad
            if (entityType === "glass" && normKey === "unitPrice")
              normKey = "pricePerM2";
            if (entityType === "blind" && normKey === "unitPrice")
              normKey = "price";
            if (entityType === "dvh" && normKey === "unitPrice")
              normKey = "cost"; // Sanitización de tipo DVH
            if (entityType === "dvh" && normKey === "type") {
              if (String(val).toLowerCase().includes("camara")) val = "Cámara";
            } // Sanitización numérica fuerte
            if (
              [
                "weightPerMeter",
                "barLength",
                "thickness",
                "pricePerM2",
                "price",
                "unitPrice",
                "cost",
                "width",
                "height",
                "pricePerKg",
                "treatmentCost",
              ].includes(normKey)
            ) {
              val = parseFloat(String(val).replace(",", ".")) || 0;
            }
            if (normKey === "isMirror") {
              val =
                String(val).toUpperCase().includes("SI") ||
                val === true ||
                val === 1;
            }
            if (normKey === "isGlazingBead") {
              val =
                String(val).toUpperCase().includes("SI") ||
                val === true ||
                val === 1;
            }
            if (
              normKey === "minGlassThickness" ||
              normKey === "maxGlassThickness"
            ) {
              val = parseFloat(String(val).replace(",", ".")) || 0;
            }
            normalizedRow[normKey] = val;
          });
          return normalizedRow;
        });
      };
      const mergeData = (existing: any[], incoming: any[]) => {
        if (!existing || existing.length === 0) return incoming;
        if (!incoming || incoming.length === 0) return existing;
        const map = new Map(existing.map((x) => [x.id, x]));
        incoming.forEach((x) => map.set(x.id, x));
        return Array.from(map.values());
      };
      const newAlu = processSheet(["aluminio", "perfil", "alu"], "alu");
      if (newAlu) setAluminum(mergeData(aluminum, newAlu));
      const newGlass = processSheet(["vidrio", "cristal", "glass"], "glass");
      if (newGlass) setGlasses(mergeData(glasses, newGlass));
      const newAcc = processSheet(["accesorio", "herraje", "acc"], "acc");
      if (newAcc) setAccessories(mergeData(accessories, newAcc));
      const newBlind = processSheet(["panel", "ciego", "blind"], "blind");
      if (newBlind) setBlindPanels(mergeData(blindPanels, newBlind));
      const newDVH = processSheet(["dvh", "camara", "insumo"], "dvh");
      if (newDVH) setDvhInputs(mergeData(dvhInputs, newDVH));
      const newTreat = processSheet(["pintura", "tratamiento", "color"], "trt");
      if (newTreat) setTreatments(mergeData(treatments, newTreat));
      alert("¡Base de datos sincronizada exitosamente desde Google Drive!");
      setShowDriveModal(false);
    } catch (error: any) {
      console.error(
        "Error al sincronizar Drive (msg):",
        error?.message || error,
      );
      const errorMessage =
        error.message === "Failed to fetch"
          ? "Error de conexión: El navegador bloqueó la solicitud (posiblemente por políticas de CORS). Asegúrate de que el archivo es público o utiliza el botón 'Importar' para subir el archivo descargado manualmente."
          : "Error al sincronizar: " + error.message;
      alert(errorMessage);
    } finally {
      setSyncingDrive(false);
    }
  };
  const handleImportFromExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const processSheet = (
          possibleNames: string[],
          entityType: "alu" | "glass" | "acc" | "blind" | "dvh" | "trt",
        ) => {
          const sheetKey = Object.keys(wb.Sheets).find((k) =>
            possibleNames.some((name) =>
              k.toLowerCase().includes(name.toLowerCase()),
            ),
          );
          if (!sheetKey) return null;
          const raw = XLSX.utils.sheet_to_json(wb.Sheets[sheetKey], {
            defval: "",
          }) as any[];
          if (raw.length === 0) return null;
          return raw.map((row, idx) => {
            const normalizedRow: any = { id: row.id || `${Date.now()}-${idx}` };
            Object.keys(row).forEach((key) => {
              let normKey = normalizeKey(key);
              let val = row[key]; // Reasignación inteligente de precios según entidad
              if (entityType === "glass" && normKey === "unitPrice")
                normKey = "pricePerM2";
              if (entityType === "blind" && normKey === "unitPrice")
                normKey = "price";
              if (entityType === "dvh" && normKey === "unitPrice")
                normKey = "cost"; // Sanitización de tipo DVH
              if (entityType === "dvh" && normKey === "type") {
                if (String(val).toLowerCase().includes("camara"))
                  val = "Cámara";
              } // Sanitización numérica fuerte
              if (
                [
                  "weightPerMeter",
                  "barLength",
                  "thickness",
                  "pricePerM2",
                  "price",
                  "unitPrice",
                  "cost",
                  "width",
                  "height",
                  "pricePerKg",
                  "treatmentCost",
                ].includes(normKey)
              ) {
                val = parseFloat(String(val).replace(",", ".")) || 0;
              }
              if (normKey === "isMirror") {
                val =
                  String(val).toUpperCase().includes("SI") ||
                  val === true ||
                  val === 1;
              }
              if (normKey === "isGlazingBead") {
                val =
                  String(val).toUpperCase().includes("SI") ||
                  val === true ||
                  val === 1;
              }
              if (
                normKey === "minGlassThickness" ||
                normKey === "maxGlassThickness"
              ) {
                val = parseFloat(String(val).replace(",", ".")) || 0;
              }
              normalizedRow[normKey] = val;
            });
            return normalizedRow;
          });
        };
        const alu = processSheet(["Aluminio", "Perfil", "Barras"], "alu");
        const gls = processSheet(
          ["Vidrios", "Glass", "Cristal", "Espejo"],
          "glass",
        );
        const acc = processSheet(
          ["Accesorios", "Herraje", "Wind", "Accessory"],
          "acc",
        );
        const bld = processSheet(["Ciegos", "Panel", "Blind"], "blind");
        const dvh = processSheet(["DVH", "Camara", "InsumosDVH"], "dvh");
        const trt = processSheet(
          ["Pinturas", "Colores", "Tratamientos"],
          "trt",
        );
        if (recipes.length > 0 || quotes.length > 0) {
          setPendingExcelImport({ alu, gls, acc, bld, dvh, trt });
          if (fileInputRef.current) fileInputRef.current.value = "";
          return;
        }
        if (alu) setAluminum(alu);
        if (gls) setGlasses(gls);
        if (acc) setAccessories(acc);
        if (bld) setBlindPanels(bld);
        if (dvh) setDvhInputs(dvh);
        if (trt) setTreatments(trt);
        if (fileInputRef.current) fileInputRef.current.value = "";
      } catch (err) {
        console.error("Error crítico al procesar el Excel:", err);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const applyPendingExcelImport = () => {
    if (!pendingExcelImport) return;
    if (pendingExcelImport.alu) setAluminum(pendingExcelImport.alu);
    if (pendingExcelImport.gls) setGlasses(pendingExcelImport.gls);
    if (pendingExcelImport.acc) setAccessories(pendingExcelImport.acc);
    if (pendingExcelImport.bld) setBlindPanels(pendingExcelImport.bld);
    if (pendingExcelImport.dvh) setDvhInputs(pendingExcelImport.dvh);
    if (pendingExcelImport.trt) setTreatments(pendingExcelImport.trt);
    setPendingExcelImport(null);
  };
  const renderTable = () => {
    switch (activeSubTab) {
      case "aluminum":
        return (
          <TableWrapper
            headers={[
              "Imagen",
              "Cód. Perfil",
              "Descripción",
              "Peso (KG/M)",
              "Largo (M)",
              "Espesor DB",
              "Costo Extra",
              "Contravidrio?",
              "Estilo",
              "Rango Vidrio",
              "Acciones",
            ]}
            onAdd={openAddModal}
          >
            {pagedAluminum.map((item) => {
                const usage = getUsage(usageIndex, "aluminum", item.id);
                const isLocked = usage.inUse && !unlockedRowIds[item.id];
                const ctrlGuard = getProtectedControlProps(
                  "aluminum",
                  item.id,
                  item.code,
                  item.detail,
                  "Configuración de perfil",
                  usage,
                );
                return (
                  <tr
                    key={item.id}
                    className={`row-style group ${usage.inUse ? "bg-amber-50/15" : ""}`}
                  >
                    <td className="cell-style">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileImageStatusMsg(null);
                          setProfileImageModalItem(item);
                        }}
                        title="Subir o ver imagen de sección del perfil"
                        className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:border-sky-400 hover:bg-sky-50/50 flex items-center justify-center overflow-hidden transition-all shadow-xs"
                      >
                        {uploadingProfileCode === item.code ? (
                          <RefreshCw size={14} className="text-sky-600 animate-spin" />
                        ) : (
                          <ProfileImageThumb
                            code={item.code}
                            userId={session?.user?.id}
                            refreshTick={imgRefreshTick}
                            className="w-9 h-9 flex items-center justify-center"
                            fallback={
                              <ImageIcon
                                size={15}
                                className="text-slate-300 group-hover:text-sky-500 transition-colors"
                              />
                            }
                          />
                        )}
                      </button>
                    </td>
                    <td className="cell-style">
                      <div className="flex items-center gap-1.5">
                        <input
                          className={`input-technical font-black uppercase ${
                            isLocked ? "text-sky-900 cursor-pointer" : "text-sky-800"
                          }`}
                          value={item.code || ""}
                          {...getProtectedInputProps(
                            "aluminum",
                            item.id,
                            item.code,
                            item.detail,
                            "Código del perfil",
                            usage,
                          )}
                          onChange={(e) => {
                            if (isLocked) return;
                            setAluminum(
                              aluminum.map((x) =>
                                x.id === item.id
                                  ? { ...x, code: e.target.value.toUpperCase() }
                                  : x,
                              ),
                            );
                          }}
                        />
                      </div>
                    </td>
                    <td className="cell-style">
                      <input
                        className={`input-technical font-bold text-slate-900 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.detail || ""}
                        {...getProtectedInputProps(
                          "aluminum",
                          item.id,
                          item.code,
                          item.detail,
                          "Descripción del perfil",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setAluminum(
                            aluminum.map((x) =>
                              x.id === item.id
                                ? { ...x, detail: e.target.value }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        type="number"
                        step="0.001"
                        className={`input-technical font-mono font-black text-slate-900 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.weightPerMeter || 0}
                        {...getProtectedInputProps(
                          "aluminum",
                          item.id,
                          item.code,
                          item.detail,
                          "Peso (KG/M)",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setAluminum(
                            aluminum.map((x) =>
                              x.id === item.id
                                ? {
                                    ...x,
                                    weightPerMeter:
                                      parseFloat(e.target.value) || 0,
                                  }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        type="number"
                        className={`input-technical font-mono font-black text-slate-900 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.barLength || 0}
                        {...getProtectedInputProps(
                          "aluminum",
                          item.id,
                          item.code,
                          item.detail,
                          "Largo de barra",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setAluminum(
                            aluminum.map((x) =>
                              x.id === item.id
                                ? {
                                    ...x,
                                    barLength: parseFloat(e.target.value) || 0,
                                  }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        type="number"
                        className={`input-technical font-mono font-black text-sky-600 bg-sky-50/50 rounded-lg px-2 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.thickness || 0}
                        {...getProtectedInputProps(
                          "aluminum",
                          item.id,
                          item.code,
                          item.detail,
                          "Espesor DB",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setAluminum(
                            aluminum.map((x) =>
                              x.id === item.id
                                ? {
                                    ...x,
                                    thickness: parseFloat(e.target.value) || 0,
                                  }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <div className="flex items-center text-slate-400 font-mono font-bold">
                        $
                        <input
                          type="number"
                          className="bg-transparent w-16 outline-none"
                          value={item.treatmentCost || 0}
                          onChange={(e) =>
                            setAluminum(
                              aluminum.map((x) =>
                                x.id === item.id
                                  ? {
                                      ...x,
                                      treatmentCost:
                                        parseFloat(e.target.value) || 0,
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                      </div>
                    </td>
                    {/* Nuevas columnas para Contravidrios */}
                    <td className="cell-style text-center">
                      <input
                        type="checkbox"
                        className="w-4 h-4 rounded cursor-pointer accent-sky-600"
                        checked={item.isGlazingBead || false}
                        onClick={(e) => ctrlGuard.guardClick(e)}
                        onChange={(e) => {
                          if (isLocked) return;
                          setAluminum(
                            aluminum.map((x) =>
                              x.id === item.id
                                ? { ...x, isGlazingBead: e.target.checked }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      {item.isGlazingBead && (
                        <select
                          className="bg-transparent text-[10px] font-black uppercase outline-none text-sky-600"
                          value={item.glazingBeadStyle || "Recto"}
                          onMouseDown={(e) => ctrlGuard.guardClick(e)}
                          onKeyDown={(e) => ctrlGuard.guardKeyDown(e)}
                          onChange={(e) => {
                            if (isLocked) return;
                            setAluminum(
                              aluminum.map((x) =>
                                x.id === item.id
                                  ? {
                                      ...x,
                                      glazingBeadStyle: e.target.value as any,
                                    }
                                  : x,
                              ),
                            );
                          }}
                        >
                          <option value="Recto">Recto</option>
                          <option value="Curvo">Curvo</option>
                        </select>
                      )}
                    </td>
                    <td className="cell-style">
                      {item.isGlazingBead && (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            className="w-8 bg-slate-100 rounded px-1 text-[9px] font-mono text-center"
                            placeholder="Min"
                            value={item.minGlassThickness || 0}
                            {...getProtectedInputProps(
                              "aluminum",
                              item.id,
                              item.code,
                              item.detail,
                              "Vidrio mínimo de contravidrio",
                              usage,
                            )}
                            onChange={(e) => {
                              if (isLocked) return;
                              setAluminum(
                                aluminum.map((x) =>
                                  x.id === item.id
                                    ? {
                                        ...x,
                                        minGlassThickness:
                                          parseFloat(e.target.value) || 0,
                                      }
                                    : x,
                                ),
                              );
                            }}
                          />
                          <span className="text-[8px] text-slate-400">-</span>
                          <input
                            type="number"
                            className="w-8 bg-slate-100 rounded px-1 text-[9px] font-mono text-center"
                            placeholder="Max"
                            value={item.maxGlassThickness || 0}
                            {...getProtectedInputProps(
                              "aluminum",
                              item.id,
                              item.code,
                              item.detail,
                              "Vidrio máximo de contravidrio",
                              usage,
                            )}
                            onChange={(e) => {
                              if (isLocked) return;
                              setAluminum(
                                aluminum.map((x) =>
                                  x.id === item.id
                                    ? {
                                        ...x,
                                        maxGlassThickness:
                                          parseFloat(e.target.value) || 0,
                                      }
                                    : x,
                                ),
                              );
                            }}
                          />
                        </div>
                      )}
                    </td>
                    <td className="cell-style text-right">
                      {renderUsageAndDeleteCell(
                        "aluminum",
                        item.id,
                        item.code,
                        item.detail,
                        usage,
                        () => setAluminum(aluminum.filter((x) => x.id !== item.id)),
                        14,
                      )}
                    </td>
                  </tr>
                );
              })}
          </TableWrapper>
        );
      case "glasses":
        return (
          <TableWrapper
            headers={[
              "Cód. Vidrio",
              "Descripción",
              "Espesor (mm)",
              "Ancho (mm)",
              "Alto (mm)",
              "Costo M2",
              "Espejo",
              "Acciones",
            ]}
            onAdd={openAddModal}
          >
            {glasses
              .filter((g) => filter(g.detail) || filter(g.code))
              .sort((a, b) => (a.detail || "").localeCompare(b.detail || ""))
              .map((item) => {
                const usage = getUsage(usageIndex, "glasses", item.id);
                const isLocked = usage.inUse && !unlockedRowIds[item.id];
                const ctrlGuard = getProtectedControlProps(
                  "glasses",
                  item.id,
                  item.code,
                  item.detail,
                  "Espejo / Vidrio",
                  usage,
                );
                return (
                  <tr
                    key={item.id}
                    className={`row-style group ${usage.inUse ? "bg-amber-50/15" : ""}`}
                  >
                    <td className="cell-style">
                      <input
                        className={`input-technical font-black text-sky-800 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.code || ""}
                        {...getProtectedInputProps(
                          "glasses",
                          item.id,
                          item.code,
                          item.detail,
                          "Código de vidrio",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setGlasses(
                            glasses.map((x) =>
                              x.id === item.id
                                ? { ...x, code: e.target.value }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        className={`input-technical font-bold text-slate-900 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.detail || ""}
                        {...getProtectedInputProps(
                          "glasses",
                          item.id,
                          item.code,
                          item.detail,
                          "Descripción de vidrio",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setGlasses(
                            glasses.map((x) =>
                              x.id === item.id
                                ? { ...x, detail: e.target.value }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        type="number"
                        className={`input-technical w-16 font-mono font-bold text-sky-600 bg-sky-50/50 rounded-lg px-2 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.thickness || ""}
                        {...getProtectedInputProps(
                          "glasses",
                          item.id,
                          item.code,
                          item.detail,
                          "Espesor (mm)",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setGlasses(
                            glasses.map((x) =>
                              x.id === item.id
                                ? {
                                    ...x,
                                    thickness: parseFloat(e.target.value) || 0,
                                  }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        type="number"
                        className={`input-technical w-16 font-mono font-bold ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.width || 0}
                        {...getProtectedInputProps(
                          "glasses",
                          item.id,
                          item.code,
                          item.detail,
                          "Ancho (mm)",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setGlasses(
                            glasses.map((x) =>
                              x.id === item.id
                                ? { ...x, width: parseInt(e.target.value) || 0 }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        type="number"
                        className={`input-technical w-16 font-mono font-bold ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.height || 0}
                        {...getProtectedInputProps(
                          "glasses",
                          item.id,
                          item.code,
                          item.detail,
                          "Alto (mm)",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setGlasses(
                            glasses.map((x) =>
                              x.id === item.id
                                ? { ...x, height: parseInt(e.target.value) || 0 }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <div className="flex items-center text-green-800 font-mono font-black">
                        $
                        <input
                          type="number"
                          className="bg-transparent w-20 outline-none"
                          value={item.pricePerM2 || 0}
                          onChange={(e) =>
                            setGlasses(
                              glasses.map((x) =>
                                x.id === item.id
                                  ? {
                                      ...x,
                                      pricePerM2: parseFloat(e.target.value) || 0,
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                      </div>
                    </td>
                    <td className="cell-style text-center">
                      <input
                        type="checkbox"
                        className="w-4 h-4 rounded cursor-pointer"
                        checked={item.isMirror || false}
                        onClick={(e) => ctrlGuard.guardClick(e)}
                        onChange={(e) => {
                          if (isLocked) return;
                          setGlasses(
                            glasses.map((x) =>
                              x.id === item.id
                                ? { ...x, isMirror: e.target.checked }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style text-right">
                      {renderUsageAndDeleteCell(
                        "glasses",
                        item.id,
                        item.code,
                        item.detail,
                        usage,
                        () => setGlasses(glasses.filter((x) => x.id !== item.id)),
                        14,
                      )}
                    </td>
                  </tr>
                );
              })}
          </TableWrapper>
        );
      case "accessories":
        return (
          <TableWrapper
            headers={["Código", "Descripción", "Costo ($)", "Acciones"]}
            onAdd={openAddModal}
          >
            {accessories
              .filter((a) => filter(a.detail) || filter(a.code))
              .sort((a, b) => (a.detail || "").localeCompare(b.detail || ""))
              .map((item) => {
                const usage = getUsage(usageIndex, "accessories", item.id);
                const isLocked = usage.inUse && !unlockedRowIds[item.id];
                return (
                  <tr
                    key={item.id}
                    className={`row-style group ${usage.inUse ? "bg-amber-50/15" : ""}`}
                  >
                    <td className="cell-style w-40">
                      <input
                        className={`input-technical font-black text-sky-800 uppercase ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.code || ""}
                        {...getProtectedInputProps(
                          "accessories",
                          item.id,
                          item.code,
                          item.detail,
                          "Código de accesorio",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setAccessories(
                            accessories.map((x) =>
                              x.id === item.id
                                ? { ...x, code: e.target.value.toUpperCase() }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        className={`input-technical font-bold text-slate-900 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.detail || ""}
                        {...getProtectedInputProps(
                          "accessories",
                          item.id,
                          item.code,
                          item.detail,
                          "Descripción de accesorio",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setAccessories(
                            accessories.map((x) =>
                              x.id === item.id
                                ? { ...x, detail: e.target.value }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style w-40">
                      <div className="flex items-center text-green-800 font-mono font-black bg-green-50/30 px-3 py-1.5 rounded-xl border border-green-100">
                        $
                        <input
                          type="number"
                          className="bg-transparent w-full outline-none ml-1"
                          value={item.unitPrice || 0}
                          onChange={(e) =>
                            setAccessories(
                              accessories.map((x) =>
                                x.id === item.id
                                  ? {
                                      ...x,
                                      unitPrice: parseFloat(e.target.value) || 0,
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                      </div>
                    </td>
                    <td className="cell-style w-32 text-right">
                      {renderUsageAndDeleteCell(
                        "accessories",
                        item.id,
                        item.code,
                        item.detail,
                        usage,
                        () =>
                          setAccessories(
                            accessories.filter((x) => x.id !== item.id),
                          ),
                        16,
                      )}
                    </td>
                  </tr>
                );
              })}
          </TableWrapper>
        );
      case "dvh":
        return (
          <TableWrapper
            headers={[
              "Tipo Insumo",
              "Descripción",
              "Espesor (mm)",
              "Costo Unitario",
              "Acciones",
            ]}
            onAdd={openAddModal}
          >
            {dvhInputs
              .filter((i) => filter(i.detail) || filter(i.type))
              .sort((a, b) => (a.detail || "").localeCompare(b.detail || ""))
              .map((item) => {
                const usage = getUsage(usageIndex, "dvh", item.id);
                const isLocked = usage.inUse && !unlockedRowIds[item.id];
                const ctrlGuard = getProtectedControlProps(
                  "dvh",
                  item.id,
                  item.type,
                  item.detail,
                  "Tipo de insumo DVH",
                  usage,
                );
                return (
                  <tr
                    key={item.id}
                    className={`row-style group ${usage.inUse ? "bg-amber-50/15" : ""}`}
                  >
                    <td className="cell-style">
                      <select
                        className="bg-transparent outline-none font-black text-sky-800 uppercase text-[10px]"
                        value={item.type === "Camara" ? "Cámara" : item.type}
                        onMouseDown={(e) => ctrlGuard.guardClick(e)}
                        onKeyDown={(e) => ctrlGuard.guardKeyDown(e)}
                        onChange={(e) => {
                          if (isLocked) return;
                          setDvhInputs(
                            dvhInputs.map((x) =>
                              x.id === item.id
                                ? { ...x, type: e.target.value as any }
                                : x,
                            ),
                          );
                        }}
                      >
                        <option value="Cámara">Cámara</option>
                        <option value="Butilo">Butilo</option>
                        <option value="Sales">Sales</option>
                        <option value="Escuadras">Escuadras</option>
                      </select>
                    </td>
                    <td className="cell-style">
                      <input
                        className={`input-technical font-bold text-slate-900 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.detail || ""}
                        {...getProtectedInputProps(
                          "dvh",
                          item.id,
                          item.type,
                          item.detail,
                          "Descripción insumo DVH",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setDvhInputs(
                            dvhInputs.map((x) =>
                              x.id === item.id
                                ? { ...x, detail: e.target.value }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        type="number"
                        className={`input-technical w-16 font-mono font-bold text-sky-600 bg-sky-50/50 rounded-lg px-2 disabled:opacity-50 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.thickness || ""}
                        {...getProtectedInputProps(
                          "dvh",
                          item.id,
                          item.type,
                          item.detail,
                          "Espesor cámara DVH",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setDvhInputs(
                            dvhInputs.map((x) =>
                              x.id === item.id
                                ? {
                                    ...x,
                                    thickness: parseFloat(e.target.value) || 0,
                                  }
                                : x,
                            ),
                          );
                        }}
                        disabled={item.type !== "Cámara"}
                      />
                    </td>
                    <td className="cell-style">
                      <div className="flex items-center text-green-800 font-mono font-black">
                        $
                        <input
                          type="number"
                          className="bg-transparent w-20 outline-none"
                          value={item.cost || 0}
                          onChange={(e) =>
                            setDvhInputs(
                              dvhInputs.map((x) =>
                                x.id === item.id
                                  ? {
                                      ...x,
                                      cost: parseFloat(e.target.value) || 0,
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                      </div>
                    </td>
                    <td className="cell-style text-right">
                      {renderUsageAndDeleteCell(
                        "dvh",
                        item.id,
                        item.type,
                        item.detail,
                        usage,
                        () => setDvhInputs(dvhInputs.filter((x) => x.id !== item.id)),
                        14,
                      )}
                    </td>
                  </tr>
                );
              })}
          </TableWrapper>
        );
      case "treatments":
        return (
          <TableWrapper
            headers={[
              "Nombre Acabado",
              "Costo Extra / KG",
              "HEX",
              "Vista",
              "Acciones",
            ]}
            onAdd={openAddModal}
          >
            {treatments
              .filter((t) => filter(t.name))
              .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
              .map((item) => {
                const usage = getUsage(usageIndex, "treatments", item.id);
                const isLocked = usage.inUse && !unlockedRowIds[item.id];
                const ctrlGuard = getProtectedControlProps(
                  "treatments",
                  item.id,
                  item.name,
                  "Tratamiento / Color",
                  "Color de acabado",
                  usage,
                );
                return (
                  <tr
                    key={item.id}
                    className={`row-style group ${usage.inUse ? "bg-amber-50/15" : ""}`}
                  >
                    <td className="cell-style">
                      <input
                        className={`input-technical font-black text-slate-900 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.name || ""}
                        {...getProtectedInputProps(
                          "treatments",
                          item.id,
                          item.name,
                          "Tratamiento / Color",
                          "Nombre del acabado",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setTreatments(
                            treatments.map((x) =>
                              x.id === item.id
                                ? { ...x, name: e.target.value }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <div className="flex items-center text-green-800 font-mono font-black">
                        $
                        <input
                          type="number"
                          className="bg-transparent w-24 outline-none"
                          value={item.pricePerKg || 0}
                          onChange={(e) =>
                            setTreatments(
                              treatments.map((x) =>
                                x.id === item.id
                                  ? {
                                      ...x,
                                      pricePerKg: parseFloat(e.target.value) || 0,
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                      </div>
                    </td>
                    <td className="cell-style">
                      <input
                        className={`input-technical font-mono text-[10px] ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.hexColor || ""}
                        {...getProtectedInputProps(
                          "treatments",
                          item.id,
                          item.name,
                          "Tratamiento / Color",
                          "Código HEX",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setTreatments(
                            treatments.map((x) =>
                              x.id === item.id
                                ? { ...x, hexColor: e.target.value }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        type="color"
                        className="w-10 h-10 rounded-xl border-none cursor-pointer shadow-sm"
                        value={item.hexColor || "#000000"}
                        onClick={(e) => ctrlGuard.guardClick(e)}
                        onChange={(e) => {
                          if (isLocked) return;
                          setTreatments(
                            treatments.map((x) =>
                              x.id === item.id
                                ? { ...x, hexColor: e.target.value }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style text-right">
                      {renderUsageAndDeleteCell(
                        "treatments",
                        item.id,
                        item.name,
                        "Acabado superficial",
                        usage,
                        () =>
                          setTreatments(
                            treatments.filter((x) => x.id !== item.id),
                          ),
                        14,
                      )}
                    </td>
                  </tr>
                );
              })}
          </TableWrapper>
        );
      case "blindPanels":
        return (
          <TableWrapper
            headers={[
              "Cód. Panel",
              "Descripción",
              "Costo",
              "Unidad",
              "Peso (Kg/ml)",
              "Largo Barra",
              "Acciones",
            ]}
            onAdd={openAddModal}
          >
            {blindPanels
              .filter((b) => filter(b.detail) || filter(b.code))
              .sort((a, b) => (a.detail || "").localeCompare(b.detail || ""))
              .map((item) => {
                const usage = getUsage(usageIndex, "blindPanels", item.id);
                const isLocked = usage.inUse && !unlockedRowIds[item.id];
                const ctrlGuard = getProtectedControlProps(
                  "blindPanels",
                  item.id,
                  item.code,
                  item.detail,
                  "Unidad de cómputo",
                  usage,
                );
                return (
                  <tr
                    key={item.id}
                    className={`row-style group ${usage.inUse ? "bg-amber-50/15" : ""}`}
                  >
                    <td className="cell-style">
                      <input
                        className={`input-technical font-black text-sky-800 uppercase ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.code || ""}
                        {...getProtectedInputProps(
                          "blindPanels",
                          item.id,
                          item.code,
                          item.detail,
                          "Código de panel",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setBlindPanels(
                            blindPanels.map((x) =>
                              x.id === item.id
                                ? { ...x, code: e.target.value.toUpperCase() }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style">
                      <input
                        className={`input-technical font-bold text-slate-900 ${
                          isLocked ? "cursor-pointer" : ""
                        }`}
                        value={item.detail || ""}
                        {...getProtectedInputProps(
                          "blindPanels",
                          item.id,
                          item.code,
                          item.detail,
                          "Descripción de panel",
                          usage,
                        )}
                        onChange={(e) => {
                          if (isLocked) return;
                          setBlindPanels(
                            blindPanels.map((x) =>
                              x.id === item.id
                                ? { ...x, detail: e.target.value }
                                : x,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="cell-style text-green-800 font-mono font-black">
                      $
                      <input
                        type="number"
                        className="bg-transparent w-16 outline-none"
                        value={item.price || 0}
                        onChange={(e) =>
                          setBlindPanels(
                            blindPanels.map((x) =>
                              x.id === item.id
                                ? { ...x, price: parseFloat(e.target.value) || 0 }
                                : x,
                            ),
                          )
                        }
                      />
                    </td>
                    <td className="cell-style">
                      <select
                        className="bg-transparent text-[10px] font-black text-slate-900 outline-none"
                        value={item.unit}
                        onMouseDown={(e) => ctrlGuard.guardClick(e)}
                        onKeyDown={(e) => ctrlGuard.guardKeyDown(e)}
                        onChange={(e) => {
                          if (isLocked) return;
                          setBlindPanels(
                            blindPanels.map((x) =>
                              x.id === item.id
                                ? { ...x, unit: e.target.value as any }
                                : x,
                            ),
                          );
                        }}
                      >
                        <option value="m2">M2</option>
                        <option value="ml">ML</option>
                      </select>
                    </td>
                    <td className="cell-style">
                      {item.unit === "ml" && (
                        <input
                          type="number"
                          step="0.01"
                          className={`input-technical font-mono text-[10px] w-16 ${
                            isLocked ? "cursor-pointer" : ""
                          }`}
                          value={item.weightPerMeter || 0}
                          {...getProtectedInputProps(
                            "blindPanels",
                            item.id,
                            item.code,
                            item.detail,
                            "Peso (Kg/ml)",
                            usage,
                          )}
                          onChange={(e) => {
                            if (isLocked) return;
                            setBlindPanels(
                              blindPanels.map((x) =>
                                x.id === item.id
                                  ? { ...x, weightPerMeter: parseFloat(e.target.value) || 0 }
                                  : x,
                              ),
                            );
                          }}
                        />
                      )}
                    </td>
                    <td className="cell-style">
                      {item.unit === "ml" && (
                        <input
                          type="number"
                          className={`input-technical font-mono text-[10px] w-14 ${
                            isLocked ? "cursor-pointer" : ""
                          }`}
                          value={item.barLength || 0}
                          {...getProtectedInputProps(
                            "blindPanels",
                            item.id,
                            item.code,
                            item.detail,
                            "Largo de barra",
                            usage,
                          )}
                          onChange={(e) => {
                            if (isLocked) return;
                            setBlindPanels(
                              blindPanels.map((x) =>
                                x.id === item.id
                                  ? { ...x, barLength: parseFloat(e.target.value) || 0 }
                                  : x,
                              ),
                            );
                          }}
                        />
                      )}
                    </td>
                    <td className="cell-style text-right">
                      {renderUsageAndDeleteCell(
                        "blindPanels",
                        item.id,
                        item.code,
                        item.detail,
                        usage,
                        () =>
                          setBlindPanels(
                            blindPanels.filter((x) => x.id !== item.id),
                          ),
                        14,
                      )}
                    </td>
                  </tr>
                );
              })}
          </TableWrapper>
        );
      default:
        return null;
    }
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 lg:gap-6">
        <div className="flex bg-white p-1 rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          {DATABASE_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`flex items-center gap-3 px-6 py-2 rounded-lg transition-all text-[10px] uppercase font-black tracking-widest whitespace-nowrap ${activeSubTab === tab.id ? "bg-sky-600 text-white shadow-lg" : "text-slate-800 hover:bg-slate-50 "}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 lg:gap-3 justify-end items-center">
          {session?.user?.email !== "aristastudiouno@gmail.com" && (
            <button
              onClick={handleFetchUpdates}
              disabled={isPullingUpdates}
              className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-md"
            >
              <RefreshCw size={12} />
              {isPullingUpdates ? "Sincronizando..." : "Actualizar Catálogo"}
            </button>
          )}
          <div className="h-6 w-px bg-slate-200 mx-1"></div>
          <button
            onClick={handleExportToJSON}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest hover:border-sky-500 transition-all shadow-sm"
          >
            <Download size={12} /> Backup JSON
          </button>
          <input
            type="file"
            id="json-restore"
            className="hidden"
            accept=".json"
            onChange={handleImportFromJSON}
          />
          <button
            onClick={() => document.getElementById("json-restore")?.click()}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest hover:border-amber-500 transition-all shadow-sm"
          >
            <Upload size={12} /> Restaurar JSON
          </button>
          <button
            onClick={handleWipeDatabase}
            className="flex items-center gap-2 px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-sm border border-red-100 "
          >
            <Trash2 size={12} /> Limpiar Todo
          </button>
        </div>
      </div>
      {/* DATABASE RESET & SAVE HEADER */}
      <div className="mb-6 p-6 bg-white rounded-[2rem] border-2 border-slate-100 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl shadow-slate-200/50 transition-all">
        <div className="flex items-center gap-5">
          <div className="w-12 h-12 bg-indigo-600 rounded-full flex items-center justify-center text-white shrink-0 shadow-lg shadow-indigo-200 ring-4 ring-indigo-50 ">
            <Database size={24} />
          </div>
          <div className="flex flex-col">
            <p className="text-xs font-black text-slate-900 uppercase tracking-widest leading-none">
              Gestión de Datos en Nube (V3)
            </p>
            <p className="text-[10px] font-bold text-slate-500 uppercase mt-2 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Servidor Supabase Conectado | Modo: Estricto
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={async () => {
              if (
                !confirm(
                  "¿ESTÁS SEGURO? Esto eliminará todos tus datos actuales en la nube para siempre. Esta acción NO se puede deshacer.",
                )
              )
                return;
              try {
                const { success, errors } = await wipeUserInventory(
                  session.user.id,
                );
                if (success) {
                  alert(
                    "¡BASE DE DATOS EN CERO! Todo el inventario ha sido eliminado de la nube. Recarga para ver los cambios.",
                  );
                  location.reload();
                } else {
                  alert(
                    "Error al limpiar: " +
                      (errors ? errors.join(", ") : "Error desconocido"),
                  );
                }
              } catch (e: any) {
                alert("Error crítico: " + e.message);
              }
            }}
            className="px-5 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-600 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all flex items-center gap-2 border border-rose-200"
          >
            <Trash2 size={14} /> Recetear Todo (Cero)
          </button>
          <button
            onClick={async () => {
              const btn = document.getElementById("btn-save-cloud");
              if (btn) {
                btn.innerHTML = "PROCESANDO...";
                btn.classList.add("opacity-50", "cursor-not-allowed");
              }
              try {
                const data = {
                  aluminum,
                  glasses,
                  accessories,
                  treatments,
                  blindPanels,
                  dvhInputs,
                  recipes,
                  config,
                  quotes: [],
                };
                const { success, errors } = await saveBulkData(
                  session.user.id,
                  data,
                );
                if (success) {
                  alert(
                    `¡OPERACIÓN EXITOSA!\nTodos los datos han sido sincronizados con Supabase correctamente.`,
                  );
                  if (btn) {
                    btn.innerHTML = "Guardar Catálogo Actual";
                    btn.classList.remove("opacity-50", "cursor-not-allowed");
                  }
                } else {
                  const errorMsg =
                    errors && errors.length > 0
                      ? errors.join("\n")
                      : "Error desconocido en el servidor";
                  console.error("Errores reportados por el servicio:", errors);
                  
                  let extraHint = "";
                  if (errorMsg.includes("foreign key constraint") || errorMsg.includes("violates foreign key")) {
                    extraHint = "\n\nSISTEMA PROFESIONAL: Al parece, tu base de datos todavía requiere que los materiales existan en el sistema central para poder guardarlos. Para hacer la app escalable y que cada usuario pueda crear los suyos libremente, DEBES ejecutar el script SQL que quita esa restricción. Por favor, revisa las instrucciones del chat.";
                  }

                  alert("ERROR EN LA SINCRONIZACIÓN:\n" + errorMsg + extraHint);
                  if (btn) {
                    btn.innerHTML = "Error (Reintentar)";
                    btn.classList.remove("opacity-50", "cursor-not-allowed");
                  }
                }
              } catch (e: any) {
                console.error("Fallo crítico en el botón de guardado:", e);
                alert(
                  "FALLO CRÍTICO: " +
                    (e.message ||
                      "Error al conectar con el servidor. Revisa tu conexión."),
                );
                if (btn) {
                  btn.innerHTML = "Error (Reintentar)";
                  btn.classList.remove("opacity-50", "cursor-not-allowed");
                }
              }
            }}
            id="btn-save-cloud"
            className="px-8 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase tracking-widest rounded-xl shadow-lg shadow-indigo-200 flex items-center justify-center gap-2 transition-all hover:scale-105 active:scale-95"
          >
            <Cloud size={14} /> Guardar Catálogo Actual
          </button>
        </div>
      </div>
      <div className="bg-white border border-slate-200 rounded-[1.5rem] overflow-hidden shadow-sm transition-colors">
        <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/30">
          <div className="relative w-full max-w-lg">
            <Search
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              size={16}
            />
            <input
              type="text"
              placeholder="Filtrar registros en tiempo real..."
              className="w-full bg-white border border-slate-200 pl-11 pr-4 py-2.5 rounded-xl text-[11px] focus:outline-none focus:border-sky-500 transition-all font-black text-slate-900 shadow-sm placeholder:text-slate-400"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              onClick={openAddModal}
              className="flex items-center gap-2 px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-md shrink-0 border border-transparent select-none active:scale-95"
            >
              <Plus size={14} />
              Agregar {
                activeSubTab === "aluminum" ? "Perfil" :
                activeSubTab === "glasses" ? "Vidrio" :
                activeSubTab === "accessories" ? "Herraje" :
                activeSubTab === "dvh" ? "Insumo DVH" :
                activeSubTab === "treatments" ? "Tratamiento" :
                activeSubTab === "blindPanels" ? "Panel" : "Elemento"
              }
            </button>
            <div className="text-[9px] text-slate-900 font-black uppercase tracking-[0.2em] flex items-center gap-3">
              <CheckCircle2 size={14} className="text-green-600" /> Sincronización
              Industrial Activa
            </div>
          </div>
        </div>
        {activeSubTab === "aluminum" && filteredSortedAluminum.length > 0 && (
          <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
              Mostrando{" "}
              <span className="text-slate-800">
                {safeAluminumPage * ALUMINUM_PAGE_SIZE + 1}–
                {Math.min(
                  (safeAluminumPage + 1) * ALUMINUM_PAGE_SIZE,
                  filteredSortedAluminum.length,
                )}
              </span>{" "}
              de{" "}
              <span className="text-sky-700">{filteredSortedAluminum.length}</span>{" "}
              perfiles
              {search.trim() ? ` (filtrados de ${aluminum.length})` : ""}
            </span>
            {totalAluminumPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeAluminumPage === 0}
                  onClick={() => setAluminumPage((p) => Math.max(0, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[10px] font-black uppercase text-slate-700 hover:border-sky-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                >
                  <ChevronLeft size={12} /> Anterior
                </button>
                <span className="px-2 text-[10px] font-black text-slate-700 tabular-nums">
                  Pág. {safeAluminumPage + 1} / {totalAluminumPages}
                </span>
                <button
                  type="button"
                  disabled={safeAluminumPage >= totalAluminumPages - 1}
                  onClick={() =>
                    setAluminumPage((p) => Math.min(totalAluminumPages - 1, p + 1))
                  }
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[10px] font-black uppercase text-slate-700 hover:border-sky-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                >
                  Siguiente <ChevronRight size={12} />
                </button>
              </div>
            )}
          </div>
        )}
        <div className="max-h-[64vh] overflow-y-auto custom-scrollbar">
          {renderTable()}
        </div>
        {activeSubTab === "aluminum" && totalAluminumPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[10px] font-bold uppercase text-slate-500">
              {filteredSortedAluminum.length} perfiles en total • {ALUMINUM_PAGE_SIZE} por página
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeAluminumPage === 0}
                onClick={() => setAluminumPage((p) => Math.max(0, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[10px] font-black uppercase text-slate-700 hover:border-sky-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
              >
                <ChevronLeft size={12} /> Anterior
              </button>
              <span className="px-2 text-[10px] font-black text-slate-700 tabular-nums">
                Pág. {safeAluminumPage + 1} / {totalAluminumPages}
              </span>
              <button
                type="button"
                disabled={safeAluminumPage >= totalAluminumPages - 1}
                onClick={() =>
                  setAluminumPage((p) => Math.min(totalAluminumPages - 1, p + 1))
                }
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[10px] font-black uppercase text-slate-700 hover:border-sky-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
              >
                Siguiente <ChevronRight size={12} />
              </button>
            </div>
          </div>
        )}
      </div>
      <style>{` .row-style { border-bottom: 1px solid #e2e8f0; transition: background-color 0.2s; } .dark .row-style { border-bottom: 1px solid #1e293b; } .row-style:hover { background-color: #f8fafc; } .dark .row-style:hover { background-color: #1e293b; } .cell-style { padding: 1rem 1.5rem; vertical-align: middle; font-size: 11px; color: #0f172a; } .dark .cell-style { color: #f1f5f9; } .input-technical { background-color: transparent; width: 100%; outline: none; border: none; font-size: 11px; font-weight: 800; color: #0f172a; } .dark .input-technical { color: #f1f5f9; } .btn-delete { color: #cbd5e1; transition: all 0.2s; padding: 0.5rem; border-radius: 8px; } .btn-delete:hover { color: #ef4444; background-color: #fef2f2; } `}</style>
      {/* WIP: Delete User Modal (Wait, this is DatabaseCRUD, adding wipe modals) */}
      {showWipeModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4 text-slate-900 border-none">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-red-500/30">
            <div className="p-6 border-b border-red-100 bg-red-50 ">
              <h3 className="text-xl font-black text-red-600 uppercase tracking-widest flex items-center gap-3">
                <Trash2 size={24} /> Limpiar Base de Datos
              </h3>
            </div>
            <div className="p-8 space-y-4 text-center">
              <p className="text-sm text-slate-600 font-bold">
                ⚠️ PELIGRO EXTREMO
              </p>
              <p className="text-sm text-slate-500 ">
                ¿Estás seguro de que quieres BURRAR TODO tu catálogo de la
                memoria de tu dispositivo?
              </p>
              <p className="text-xs text-slate-400 mt-4 bg-slate-100 p-4 rounded-xl text-left font-mono">
                Esto dejará tu pantalla en blanco para que puedas importar un
                JSON limpio.
                <br />
                NO afectará a La Nube a menos que presiones "Guardar Catálogo
                Actual" después.
              </p>
              {(recipes.length > 0 || quotes.length > 0) && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-left flex items-start gap-2.5">
                  <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-800 font-bold leading-relaxed">
                    PRECAUCIÓN: Actualmente tenés {recipes.length} receta(s) y {quotes.length} presupuesto(s). Limpiar la base dejará sin perfiles ni accesorios a todas las recetas existentes.
                  </p>
                </div>
              )}
            </div>
            <div className="p-4 bg-slate-50 flex items-center gap-3 justify-end border-t border-slate-100 ">
              <button
                onClick={() => setShowWipeModal(false)}
                className="px-6 py-3 rounded-xl border border-slate-200 font-black text-xs uppercase tracking-widest hover:bg-slate-100 text-slate-500 transition-all"
              >
                Cancelar
              </button>
              <button
                onClick={confirmWipeDatabase}
                className="px-6 py-3 rounded-xl bg-red-600 text-white font-black text-xs uppercase tracking-widest hover:bg-red-700 shadow-xl shadow-red-500/20 transition-all"
              >
                Sí, Borrar Todo
              </button>
            </div>
          </div>
        </div>
      )}
      {/* JSON Import Replace Modal */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4 text-slate-900 border-none">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 ">
            <div className="p-6 border-b border-slate-100 ">
              <h3 className="text-xl font-black text-slate-800 uppercase tracking-widest flex items-center gap-3">
                <Upload size={24} className="text-amber-500" /> Método de
                Restauración
              </h3>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-500 ">
                Has seleccionado un archivo de respaldo. ¿Cómo deseas aplicarlo?
              </p>
              <div
                onClick={() => processJSONImport(true)}
                className="w-full text-left p-4 rounded-xl border-2 border-red-200 hover:border-red-500 hover:bg-red-50 cursor-pointer transition-all group"
              >
                <h4 className="font-black text-sm uppercase tracking-widest text-red-600 ">
                  Sobrescribir Totalmente (Recomendado)
                </h4>
                <p className="text-xs text-slate-500 mt-2">
                  Borra todos los datos actuales y deja SOLO los datos del
                  archivo. Útil para reiniciar de forma limpia o aplicar una
                  copia de seguridad oficial.
                </p>
              </div>
              <div
                onClick={() => processJSONImport(false)}
                className="w-full text-left p-4 rounded-xl border-2 border-sky-200 hover:border-sky-500 hover:bg-sky-50 cursor-pointer transition-all group"
              >
                <h4 className="font-black text-sm uppercase tracking-widest text-sky-600 ">
                  Combinar Inteligente / Anexar
                </h4>
                <p className="text-xs text-slate-500 mt-2">
                  Mantiene lo que ya tienes y agrega lo del archivo. Si hay
                  repetidos, el archivo manda.
                </p>
              </div>
            </div>
            <div className="p-4 bg-slate-50 text-right border-t border-slate-100 ">
              <button
                onClick={() => {
                  setShowImportModal(false);
                  setPendingImportFile(null);
                }}
                className="px-6 py-3 rounded-xl hover:bg-slate-200 text-xs font-black uppercase tracking-widest text-slate-500 transition-colors"
              >
                Cancelar Importación
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Drive Sync Modal */}
      {showDriveModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200 ">
            <div className="p-6 border-b border-slate-100 ">
              <h3 className="text-lg font-black text-slate-900 flex items-center gap-3 uppercase tracking-widest">
                <DbIcon className="w-5 h-5 text-emerald-500" /> Sincronizar con
                Google Drive
              </h3>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-100 ">
                <p className="text-xs text-emerald-800 font-medium leading-relaxed">
                  Pega el link de tu archivo de Google Sheets. Asegúrate de que
                  el archivo tenga permisos de
                  <strong>"Cualquier persona con el enlace puede leer"</strong>.
                </p>
              </div>
              <div>
                <label className="block text-xs font-black uppercase tracking-widest text-slate-500 mb-2">
                  Link de Google Sheets
                </label>
                <input
                  type="url"
                  value={driveUrl}
                  onChange={(e) => setDriveUrl(e.target.value)}
                  placeholder="https:/docs... "
                  className="w-full p-4 border-2 border-slate-200 rounded-xl bg-slate-50 text-slate-900 focus:border-emerald-500 focus:ring-0 outline-none transition-colors font-mono text-xs"
                />
              </div>
            </div>
            <div className="p-6 border-t border-slate-100 flex justify-end gap-3 bg-slate-50 ">
              <button
                onClick={() => setShowDriveModal(false)}
                className="px-6 py-3 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-200 rounded-xl transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleSyncWithDrive}
                disabled={syncingDrive || !driveUrl}
                className="px-6 py-3 text-[10px] font-black uppercase tracking-widest text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors disabled:opacity-50 flex items-center gap-2 shadow-lg shadow-emerald-500/20"
              >
                {syncingDrive ? (
                  <>
                    <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Sincronizando...
                  </>
                ) : (
                  "Sincronizar"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DYNAMIC REGISTER FORM MODAL (POPUP) */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4 text-slate-900 border-none transition-all">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest flex items-center gap-3">
                <Plus size={18} className="text-sky-600" />
                Agregar Nuevo {
                  activeSubTab === "aluminum" ? "Perfil de Aluminio" :
                  activeSubTab === "glasses" ? "Vidrio / Cristal" :
                  activeSubTab === "accessories" ? "Accesorio / Herraje" :
                  activeSubTab === "dvh" ? "Insumo DVH" :
                  activeSubTab === "treatments" ? "Tratamiento / Color" :
                  activeSubTab === "blindPanels" ? "Panel Ciego" : "Elemento"
                }
              </h3>
              <button 
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 transition-colors font-bold text-base"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveNewElement} className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              {activeSubTab === "aluminum" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Cód. Perfil*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-sky-800 uppercase focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.code || ""}
                      onChange={(e) => setNewElement({ ...newElement, code: e.target.value.toUpperCase() })}
                      required
                      placeholder="E.g., ALU-101"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Descripción*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.detail || ""}
                      onChange={(e) => setNewElement({ ...newElement, detail: e.target.value })}
                      required
                      placeholder="E.g., Jamba o Dintel"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Peso (KG/M)
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                      value={newElement.weightPerMeter || 0}
                      onChange={(e) => setNewElement({ ...newElement, weightPerMeter: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Largo Barra (M)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                      value={newElement.barLength || 0}
                      onChange={(e) => setNewElement({ ...newElement, barLength: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Espesor Interno DB (mm)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                      value={newElement.thickness || 0}
                      onChange={(e) => setNewElement({ ...newElement, thickness: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Costo Extra Tratamiento ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                      value={newElement.treatmentCost || 0}
                      onChange={(e) => setNewElement({ ...newElement, treatmentCost: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="md:col-span-2 p-3 bg-sky-50/50 rounded-xl border border-sky-100 flex flex-col gap-2 mt-2">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        id="modal-is-glazing-bead"
                        className="w-4 h-4 rounded cursor-pointer accent-sky-600"
                        checked={newElement.isGlazingBead || false}
                        onChange={(e) => setNewElement({ ...newElement, isGlazingBead: e.target.checked })}
                      />
                      <label htmlFor="modal-is-glazing-bead" className="text-xs font-black text-slate-700 cursor-pointer uppercase tracking-wider">
                        ¿Es un perfil contravidrio?
                      </label>
                    </div>
                    {newElement.isGlazingBead && (
                      <div className="grid grid-cols-2 gap-3 mt-2 pl-7 pt-2 border-t border-sky-100">
                        <div>
                          <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400 mb-1">
                            Estilo
                          </label>
                          <select
                            className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-bold outline-none text-slate-900"
                            value={newElement.glazingBeadStyle || "Recto"}
                            onChange={(e) => setNewElement({ ...newElement, glazingBeadStyle: e.target.value as any })}
                          >
                            <option value="Recto">Recto</option>
                            <option value="Curvo">Curvo</option>
                          </select>
                        </div>
                        <div className="flex gap-2">
                          <div className="w-1/2">
                            <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400 mb-1">
                              Esp. Mín (mm)
                            </label>
                            <input
                              type="number"
                              className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono text-center outline-none text-slate-900"
                              placeholder="Min"
                              value={newElement.minGlassThickness || 0}
                              onChange={(e) => setNewElement({ ...newElement, minGlassThickness: parseFloat(e.target.value) || 0 })}
                            />
                          </div>
                          <div className="w-1/2">
                            <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400 mb-1">
                              Esp. Máx (mm)
                            </label>
                            <input
                              type="number"
                              className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono text-center outline-none text-slate-900"
                              placeholder="Max"
                              value={newElement.maxGlassThickness || 0}
                              onChange={(e) => setNewElement({ ...newElement, maxGlassThickness: parseFloat(e.target.value) || 0 })}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="md:col-span-2 p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-700">
                        Imagen de Sección (Opcional)
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {pendingAddImageFile
                          ? `${pendingAddImageFile.name} (se comprimirá a WebP ~4 KB)`
                          : "Se comprime automáticamente a WebP liviano para Supabase Storage"}
                      </p>
                    </div>
                    <label className="shrink-0 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-sky-500 text-[10px] font-black uppercase text-sky-700 cursor-pointer transition-colors flex items-center gap-1.5">
                      <ImageIcon size={13} />
                      <span>{pendingAddImageFile ? "Cambiar" : "Elegir"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          setPendingAddImageFile(f);
                        }}
                      />
                    </label>
                  </div>
                </div>
              )}

              {activeSubTab === "glasses" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Cód. Vidrio*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-sky-850 uppercase focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.code || ""}
                      onChange={(e) => setNewElement({ ...newElement, code: e.target.value })}
                      required
                      placeholder="E.g., V-04"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Descripción Cristal*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.detail || ""}
                      onChange={(e) => setNewElement({ ...newElement, detail: e.target.value })}
                      required
                      placeholder="E.g., Float Incoloro 4mm"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Espesor (mm)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                      value={newElement.thickness || 4}
                      onChange={(e) => setNewElement({ ...newElement, thickness: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Costo por m² ($)*
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-xs">$</span>
                      <input
                        type="number"
                        step="0.01"
                        className="w-full pl-7 pr-3 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-black text-green-700 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                        value={newElement.pricePerM2 || 0}
                        onChange={(e) => setNewElement({ ...newElement, pricePerM2: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Ancho de Hoja Máx (mm)
                    </label>
                    <input
                      type="number"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                      value={newElement.width || 2400}
                      onChange={(e) => setNewElement({ ...newElement, width: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Alto de Hoja Máx (mm)
                    </label>
                    <input
                      type="number"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                      value={newElement.height || 1800}
                      onChange={(e) => setNewElement({ ...newElement, height: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200 mt-2">
                    <input
                      type="checkbox"
                      id="modal-is-mirror"
                      className="w-4 h-4 rounded cursor-pointer accent-sky-600"
                      checked={newElement.isMirror || false}
                      onChange={(e) => setNewElement({ ...newElement, isMirror: e.target.checked })}
                    />
                    <label htmlFor="modal-is-mirror" className="text-xs font-black text-slate-700 cursor-pointer uppercase tracking-wider">
                      ¿Es un espejo? (Evita traslapes o cálculos inversos)
                    </label>
                  </div>
                </div>
              )}

              {activeSubTab === "accessories" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Código Accesorio*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-sky-850 uppercase focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.code || ""}
                      onChange={(e) => setNewElement({ ...newElement, code: e.target.value.toUpperCase() })}
                      required
                      placeholder="E.g., ACC-04"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Descripción Accesorio*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.detail || ""}
                      onChange={(e) => setNewElement({ ...newElement, detail: e.target.value })}
                      required
                      placeholder="E.g., Rodamiento a rulemán"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Precio Unitario ($)*
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-xs">$</span>
                      <input
                        type="number"
                        step="0.01"
                        className="w-full pl-7 pr-3 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-black text-green-700 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                        value={newElement.unitPrice || 0}
                        onChange={(e) => setNewElement({ ...newElement, unitPrice: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeSubTab === "dvh" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Tipo de Insumo*
                    </label>
                    <select
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-slate-900 outline-none text-xs focus:border-sky-500 transition-colors"
                      value={newElement.type || "Cámara"}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewElement({ 
                          ...newElement, 
                          type: val,
                          thickness: val === "Cámara" ? 12 : 0
                        });
                      }}
                    >
                      <option value="Cámara">Cámara</option>
                      <option value="Butilo">Butilo</option>
                      <option value="Sales">Sales</option>
                      <option value="Escuadras">Escuadras</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Descripción*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.detail || ""}
                      onChange={(e) => setNewElement({ ...newElement, detail: e.target.value })}
                      required
                      placeholder="E.g., Cámara de Aire 12mm"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Espesor (mm)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors disabled:opacity-50 text-slate-900 font-bold"
                      value={newElement.thickness || 0}
                      onChange={(e) => setNewElement({ ...newElement, thickness: parseFloat(e.target.value) || 0 })}
                      disabled={newElement.type !== "Cámara"}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Costo Unitario ($)*
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-xs">$</span>
                      <input
                        type="number"
                        step="0.01"
                        className="w-full pl-7 pr-3 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-black text-green-700 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                        value={newElement.cost || 0}
                        onChange={(e) => setNewElement({ ...newElement, cost: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeSubTab === "treatments" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Nombre del Acabado*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-slate-900 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.name || ""}
                      onChange={(e) => setNewElement({ ...newElement, name: e.target.value })}
                      required
                      placeholder="E.g., Pintado Blanco Aluar"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Costo Extra por KG ($)*
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-xs">$</span>
                      <input
                        type="number"
                        step="0.01"
                        className="w-full pl-7 pr-3 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-black text-green-700 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                        value={newElement.pricePerKg || 0}
                        onChange={(e) => setNewElement({ ...newElement, pricePerKg: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Código HEX Color (#)
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs outline-none focus:border-sky-500 transition-colors text-slate-900 font-bold"
                      value={newElement.hexColor || ""}
                      onChange={(e) => setNewElement({ ...newElement, hexColor: e.target.value })}
                      placeholder="#ffffff"
                    />
                  </div>
                  <div className="flex flex-col items-center justify-center pt-2">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1 self-start">
                      Paleta Visual
                    </label>
                    <div className="flex items-center gap-3 w-full">
                      <input
                        type="color"
                        className="w-10 h-10 rounded-xl border-none cursor-pointer shadow-sm shrink-0"
                        value={newElement.hexColor || "#050505"}
                        onChange={(e) => setNewElement({ ...newElement, hexColor: e.target.value })}
                      />
                      <span className="text-[10px] text-slate-400 font-mono">Presiona para alternar color</span>
                    </div>
                  </div>
                </div>
              )}

              {activeSubTab === "blindPanels" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Cód. Panel*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-sky-850 uppercase focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.code || ""}
                      onChange={(e) => setNewElement({ ...newElement, code: e.target.value.toUpperCase() })}
                      required
                      placeholder="E.g., PNL-02"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Descripción Panel*
                    </label>
                    <input
                      type="text"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                      value={newElement.detail || ""}
                      onChange={(e) => setNewElement({ ...newElement, detail: e.target.value })}
                      required
                      placeholder="E.g., Machihembrado ciego"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Unidad de Venta/Cómputo*
                    </label>
                    <select
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-slate-900 outline-none text-xs focus:border-sky-500 transition-colors"
                      value={newElement.unit || "m2"}
                      onChange={(e) => setNewElement({ ...newElement, unit: e.target.value as any })}
                    >
                      <option value="m2">M2 (Metro cuadrado)</option>
                      <option value="ml">ML (Metro lineal)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Costo Unitario ($)*
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-xs">$</span>
                      <input
                        type="number"
                        step="0.01"
                        className="w-full pl-7 pr-3 p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-black text-green-700 focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors"
                        value={newElement.price || 0}
                        onChange={(e) => setNewElement({ ...newElement, price: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                  </div>
                  {newElement.unit === "ml" && (
                    <>
                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                          Vincular con Perfil de Aluminio (para obtener Espesor/Espesor de Tablilla)*
                        </label>
                        <select
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 outline-none text-xs focus:border-sky-500 transition-colors"
                          value={newElement.aluminumProfileId || ""}
                          onChange={(e) => {
                            const profId = e.target.value;
                            if (profId) {
                              const prof = aluminum.find((a) => a.id === profId);
                              if (prof) {
                                setNewElement({
                                  ...newElement,
                                  aluminumProfileId: profId,
                                  code: prof.code || newElement.code,
                                  detail: prof.detail || newElement.detail,
                                  weightPerMeter: prof.weightPerMeter || 0,
                                  barLength: prof.barLength || 6,
                                  thickness: prof.thickness || 120,
                                });
                              }
                            } else {
                              setNewElement({
                                ...newElement,
                                aluminumProfileId: undefined,
                              });
                            }
                          }}
                        >
                          <option value="">(SIN VINCULAR - USAR VALORES MANUALES)</option>
                          {[...aluminum].sort((a,b) => (a.code || "").localeCompare(b.code || "")).map((prof) => (
                            <option key={prof.id} value={prof.id}>
                              {prof.code} - {prof.detail} (Espesor/Cobertura: {prof.thickness}mm, {prof.weightPerMeter} kg/m)
                            </option>
                          ))}
                        </select>
                        <p className="text-[9px] text-slate-400 mt-1 font-bold">
                          * Es altamente recomendado vincular la tablilla con su perfil de la base de datos de aluminio. Esto permite calcular exactamente la cantidad de tiras necesarias para cubrir el alto del paño usando su espesor/espesor técnico.
                        </p>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                          Espesor / Cobertura de Tablilla (mm)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                          value={newElement.thickness || 120}
                          onChange={(e) => setNewElement({ ...newElement, thickness: parseFloat(e.target.value) || 0 })}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                          Peso (Kg/ml)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                          value={newElement.weightPerMeter || 0}
                          onChange={(e) => setNewElement({ ...newElement, weightPerMeter: parseFloat(e.target.value) || 0 })}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                          Largo de Barra (ml)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:border-sky-500 focus:bg-white outline-none text-xs transition-colors text-slate-900 font-bold"
                          value={newElement.barLength || 6}
                          onChange={(e) => setNewElement({ ...newElement, barLength: parseFloat(e.target.value) || 0 })}
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/60 mt-4 flex items-start gap-2.5">
                <Info size={14} className="text-sky-600 shrink-0 mt-0.5" />
                <p className="text-[10px] text-slate-500 font-medium leading-relaxed">
                  Los campos marcados con (*) son obligatorios para poder registrar el elemento correctamente en la base de datos local y sincronizarlo con Supabase.
                </p>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center gap-3 justify-end bg-white">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 font-black text-[10px] uppercase tracking-widest hover:bg-slate-100 text-slate-500 transition-all font-mono"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-sky-600 text-white font-black text-[10px] uppercase tracking-widest hover:bg-sky-700 shadow-xl shadow-sky-500/20 transition-all font-mono"
                >
                  Confirmar y Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE PRECAUCIÓN AL INTENTAR MODIFICAR UN MATERIAL ASIGNADO */}
      {precautionEditModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-lg overflow-hidden border-2 border-amber-400 animate-in zoom-in-95 duration-150">
            <div className="p-6 border-b border-amber-100 bg-amber-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-md shrink-0">
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-amber-950 uppercase tracking-widest">
                    Precaución
                  </h3>
                  <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider mt-0.5">
                    Material asignado a recetas o presupuestos
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPrecautionEditModal(null)}
                className="p-2 rounded-xl text-amber-700/70 hover:text-amber-950 hover:bg-amber-100 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Campo seleccionado: {precautionEditModal.fieldLabel}
                </p>
                <p className="text-xs font-black text-slate-900 uppercase mt-1">
                  {precautionEditModal.codeOrName}{" "}
                  {precautionEditModal.detail ? `— ${precautionEditModal.detail}` : ""}
                </p>
              </div>

              <p className="text-xs text-slate-600 font-medium leading-relaxed">
                Este material no puede cambiarse de modo automático porque ya está vinculado. Si editás su código, descripción o medidas técnicas para reemplazarlo por otro,{" "}
                <strong className="text-slate-900">
                  todas las recetas y presupuestos que lo usan se modificarán automáticamente
                </strong>{" "}
                y pueden generarse errores de cálculo o despiece.
              </p>

              {precautionEditModal.usage.recipeNames.length > 0 && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-1.5">
                  <p className="text-[10px] font-black uppercase tracking-wider text-amber-900">
                    Asignado en {precautionEditModal.usage.recipeNames.length}{" "}
                    {precautionEditModal.usage.recipeNames.length === 1 ? "receta" : "recetas"}:
                  </p>
                  <ul className="max-h-28 overflow-y-auto space-y-1 text-[11px] font-bold text-amber-950 list-disc pl-4">
                    {precautionEditModal.usage.recipeNames.map((name, i) => (
                      <li key={i}>{name}</li>
                    ))}
                  </ul>
                </div>
              )}

              {precautionEditModal.usage.quoteRefs.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                    Usado en {precautionEditModal.usage.quoteRefs.length}{" "}
                    {precautionEditModal.usage.quoteRefs.length === 1 ? "presupuesto" : "presupuestos"}:
                  </p>
                  <ul className="max-h-24 overflow-y-auto space-y-1 text-[11px] font-bold text-slate-700 list-disc pl-4">
                    {precautionEditModal.usage.quoteRefs.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="text-[11px] text-sky-700 font-bold bg-sky-50 border border-sky-100 rounded-xl p-3">
                Consejo: si querés incorporar un material diferente, crealo como un registro nuevo con el botón Agregar. Los precios sí pueden actualizarse sin desbloquear.
              </p>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPrecautionEditModal(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white font-black text-[10px] uppercase tracking-widest text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Cancelar (Mantener Protegido)
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = precautionEditModal.id;
                  setUnlockedRowIds((prev) => ({ ...prev, [targetId]: true }));
                  setPrecautionEditModal(null);
                }}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-[10px] uppercase tracking-widest shadow-lg shadow-amber-500/20 transition-all"
              >
                Entiendo, Habilitar Edición
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE BLOQUEO / CONFIRMACIÓN DE ELIMINACIÓN */}
      {deleteProtectionModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
          <div
            className={`bg-white rounded-[2rem] shadow-2xl w-full max-w-lg overflow-hidden border-2 animate-in zoom-in-95 duration-150 ${
              deleteProtectionModal.usage.inRecipes
                ? "border-rose-400"
                : deleteProtectionModal.usage.inQuotes
                  ? "border-amber-400"
                  : "border-slate-200"
            }`}
          >
            <div
              className={`p-6 border-b flex items-center justify-between gap-3 ${
                deleteProtectionModal.usage.inRecipes
                  ? "bg-rose-50 border-rose-100"
                  : deleteProtectionModal.usage.inQuotes
                    ? "bg-amber-50 border-amber-100"
                    : "bg-slate-50 border-slate-100"
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl text-white flex items-center justify-center shadow-md shrink-0 ${
                    deleteProtectionModal.usage.inRecipes
                      ? "bg-rose-600"
                      : deleteProtectionModal.usage.inQuotes
                        ? "bg-amber-500"
                        : "bg-slate-800"
                  }`}
                >
                  {deleteProtectionModal.usage.inRecipes ? (
                    <ShieldAlert size={22} />
                  ) : (
                    <AlertTriangle size={22} />
                  )}
                </div>
                <div>
                  <h3
                    className={`text-sm font-black uppercase tracking-widest ${
                      deleteProtectionModal.usage.inRecipes
                        ? "text-rose-900"
                        : deleteProtectionModal.usage.inQuotes
                          ? "text-amber-950"
                          : "text-slate-900"
                    }`}
                  >
                    {deleteProtectionModal.usage.inRecipes
                      ? "No se puede eliminar"
                      : deleteProtectionModal.usage.inQuotes
                        ? "Precaución — Usado en Presupuestos"
                        : "Confirmar Eliminación"}
                  </h3>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">
                    {deleteProtectionModal.codeOrName}{" "}
                    {deleteProtectionModal.detail
                      ? `— ${deleteProtectionModal.detail}`
                      : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteProtectionModal(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white/60 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {deleteProtectionModal.usage.inRecipes ? (
                <>
                  <p className="text-xs text-slate-700 font-medium leading-relaxed">
                    Este material está asignado a una o más recetas y{" "}
                    <strong className="text-rose-700">
                      no puede borrarse automáticamente
                    </strong>{" "}
                    para evitar errores en despieces, cálculos de peso, presupuestos y PDFs de taller.
                  </p>
                  <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5 space-y-1.5">
                    <p className="text-[10px] font-black uppercase tracking-wider text-rose-800">
                      Recetas vinculadas ({deleteProtectionModal.usage.recipeNames.length}):
                    </p>
                    <ul className="max-h-32 overflow-y-auto space-y-1 text-[11px] font-bold text-rose-950 list-disc pl-4">
                      {deleteProtectionModal.usage.recipeNames.map((name, i) => (
                        <li key={i}>{name}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-[11px] text-slate-500 font-bold">
                    Si realmente necesitás eliminarlo, primero quitalo o reemplazalo dentro de cada receta en Sistemas Maestros.
                  </p>
                </>
              ) : deleteProtectionModal.usage.inQuotes ? (
                <>
                  <p className="text-xs text-slate-700 font-medium leading-relaxed">
                    No está asignado a ninguna receta, pero figura en{" "}
                    <strong>{deleteProtectionModal.usage.quoteRefs.length}</strong>{" "}
                    presupuesto(s) guardado(s). Si lo eliminás, esos presupuestos pueden perder la referencia de su descripción o código al recalcularse.
                  </p>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1.5">
                    <ul className="max-h-28 overflow-y-auto space-y-1 text-[11px] font-bold text-amber-950 list-disc pl-4">
                      {deleteProtectionModal.usage.quoteRefs.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-600 font-medium leading-relaxed">
                  ¿Querés eliminar permanentemente{" "}
                  <strong className="text-slate-900">
                    {deleteProtectionModal.codeOrName}
                  </strong>
                  ? Este elemento no figura asignado en ninguna receta ni presupuesto actual.
                </p>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
              {deleteProtectionModal.usage.inRecipes ? (
                <button
                  type="button"
                  onClick={() => setDeleteProtectionModal(null)}
                  className="px-6 py-2.5 rounded-xl bg-slate-900 text-white font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-colors"
                >
                  Entendido
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setDeleteProtectionModal(null)}
                    className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white font-black text-[10px] uppercase tracking-widest text-slate-600 hover:bg-slate-100 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteProtectionModal.onConfirmDelete();
                      setDeleteProtectionModal(null);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-[10px] uppercase tracking-widest shadow-lg shadow-rose-500/20 transition-all"
                  >
                    Sí, Eliminar
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE PRECAUCIÓN PARA IMPORTACIÓN MASIVA DESDE EXCEL */}
      {pendingExcelImport && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-lg overflow-hidden border-2 border-amber-400 animate-in zoom-in-95 duration-150">
            <div className="p-6 border-b border-amber-100 bg-amber-50 flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-md shrink-0">
                <AlertTriangle size={22} />
              </div>
              <div>
                <h3 className="text-sm font-black text-amber-950 uppercase tracking-widest">
                  Precaución — Importación Excel
                </h3>
                <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider mt-0.5">
                  Reemplazo masivo con recetas activas
                </p>
              </div>
            </div>
            <div className="p-6 space-y-3 text-xs text-slate-600 font-medium leading-relaxed">
              <p>
                Tenés <strong>{recipes.length} receta(s)</strong> y{" "}
                <strong>{quotes.length} presupuesto(s)</strong> cargados en el sistema.
              </p>
              <p>
                Importar hojas completas desde Excel reemplaza la lista actual y, si el archivo no conserva los mismos identificadores internos, puede romper los vínculos con tus recetas existentes.
              </p>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingExcelImport(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white font-black text-[10px] uppercase tracking-widest text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={applyPendingExcelImport}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-[10px] uppercase tracking-widest shadow-lg shadow-amber-500/20 transition-all"
              >
                Entiendo, Aplicar Excel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE IMAGEN DE SECCIÓN DE PERFIL (WEBP LIVIANO EN STORAGE) */}
      {profileImageModalItem && (
        <div className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center z-[130] p-4">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-md overflow-hidden border-2 border-sky-100 animate-in zoom-in-95 duration-150">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="min-w-0">
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest truncate">
                  Perfil {profileImageModalItem.code}
                </h3>
                <p className="text-[10px] font-bold text-slate-500 uppercase truncate mt-0.5">
                  {profileImageModalItem.detail}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProfileImageModalItem(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="w-48 h-48 mx-auto rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center p-3 overflow-hidden">
                <ProfileImageThumb
                  code={profileImageModalItem.code}
                  userId={session?.user?.id}
                  refreshTick={imgRefreshTick}
                  className="w-full h-full flex items-center justify-center"
                  fallback={
                    <div className="text-center space-y-2 text-slate-400">
                      <ImageIcon size={36} className="mx-auto opacity-40" />
                      <p className="text-[10px] font-black uppercase tracking-wider">
                        Sin imagen asignada
                      </p>
                    </div>
                  }
                />
              </div>

              <div className="text-center space-y-1">
                <p className="text-[10px] font-bold text-slate-500">
                  La imagen se optimiza automáticamente a{" "}
                  <span className="text-sky-700 font-black">WebP (180 px, ~4 KB)</span>{" "}
                  sin ocupar espacio en la base SQL.
                </p>
                {profileImageStatusMsg && (
                  <p className="text-[11px] font-black text-sky-700 bg-sky-50 border border-sky-100 rounded-xl px-3 py-2">
                    {profileImageStatusMsg}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <label className="flex-1 py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-[10px] uppercase tracking-widest text-center cursor-pointer transition-all shadow-md flex items-center justify-center gap-2">
                  {uploadingProfileCode === profileImageModalItem.code ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      Comprimiendo...
                    </>
                  ) : (
                    <>
                      <Upload size={14} />
                      Subir / Cambiar Imagen
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingProfileCode === profileImageModalItem.code}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) {
                        void handleUploadProfileImage(profileImageModalItem.code, f);
                      }
                    }}
                  />
                </label>

                <button
                  type="button"
                  disabled={uploadingProfileCode === profileImageModalItem.code}
                  onClick={() =>
                    void handleDeleteProfileImage(profileImageModalItem.code)
                  }
                  className="py-3 px-4 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50 text-slate-500 hover:text-rose-600 font-black text-[10px] uppercase tracking-widest transition-all"
                >
                  Quitar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL GUÍA PARA CREAR BUCKET DE STORAGE EN SUPABASE */}
      {storageSetupHelp && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-[140] p-4">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-xl overflow-hidden border-2 border-amber-300 animate-in zoom-in-95 duration-150">
            <div className="p-6 border-b border-amber-100 bg-amber-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-amber-950 uppercase tracking-widest">
                    Configurar Bucket "{PROFILE_IMAGE_BUCKET}" en Supabase
                  </h3>
                  <p className="text-[10px] font-bold text-amber-700 uppercase">
                    {storageSetupHelp.reason === "bucket"
                      ? "Falta crear el bucket de Storage"
                      : "Faltan permisos de escritura (RLS) en Storage"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStorageSetupHelp(null)}
                className="p-2 rounded-xl text-amber-700 hover:bg-amber-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs text-slate-600">
              <p className="leading-relaxed">
                Para guardar miniaturas livianas sin ocupar espacio en tu base SQL, ejecuta este script una sola vez en{" "}
                <strong>Supabase → SQL Editor</strong>:
              </p>
              <div className="relative">
                <pre className="bg-slate-900 text-slate-100 rounded-2xl p-4 text-[10px] font-mono overflow-x-auto leading-relaxed">
                  {SUPABASE_PROFILE_STORAGE_SQL}
                </pre>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(SUPABASE_PROFILE_STORAGE_SQL);
                    setCopiedSql(true);
                    setTimeout(() => setCopiedSql(false), 2000);
                  }}
                  className="absolute top-3 right-3 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[10px] font-black uppercase flex items-center gap-1.5 border border-slate-700"
                >
                  {copiedSql ? <Check size={12} /> : <Copy size={12} />}
                  {copiedSql ? "Copiado" : "Copiar SQL"}
                </button>
              </div>
              {storageSetupHelp.error && (
                <p className="text-[10px] font-mono text-rose-600 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2">
                  Detalle: {storageSetupHelp.error}
                </p>
              )}
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setStorageSetupHelp(null)}
                className="px-6 py-2.5 rounded-xl bg-slate-900 text-white font-black text-[10px] uppercase tracking-widest hover:bg-slate-800"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
const TableWrapper: React.FC<{
  headers: string[];
  children: React.ReactNode;
  onAdd: () => void;
}> = ({ headers, children, onAdd }) => (
  <div className="w-full overflow-x-auto">
    <table className="w-full text-left border-collapse">
      <thead className="bg-slate-50 text-slate-400 uppercase text-[9px] font-black tracking-widest sticky top-0 z-10 border-b border-slate-200">
        <tr>
          {headers.map((h, i) => (
            <th key={i} className="px-6 py-4">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {children}
        <tr>
          <td colSpan={headers.length} className="p-6">
            <button
              onClick={onAdd}
              className="w-full py-4 border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 hover:text-sky-600 hover:border-sky-600 transition-all flex items-center justify-center gap-3 font-black uppercase text-[10px] tracking-widest bg-slate-50/30 group"
            >
              <Plus
                size={16}
                className="group-hover:scale-125 transition-transform"
              />
              Insertar Registro Manual
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
);
export default DatabaseCRUD;
