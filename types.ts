export interface GlobalConfig {
  aluminumPricePerKg: number;
  aluminumWastePercentage?: number;
  laborPercentage: number;
  discWidth: number;
  taxRate: number;
  blindPanelPricePerM2: number;
  blindPanelExtraIncrement?: number;
  meshPricePerM2: number;
  frostedFilmPricePerM2?: number;
  polishedEdgePricePerMeter?: number;
  companyName?: string;
  companyLogo?: string;
  companyAddress?: string;
  companyPhone?: string;
  quoteFooterNotes?: string;
  handrailExtraIncrement: number;
  mamparaExtraIncrement: number;
  webQuoterConfig?: WebQuoterConfig;
  webQuoterPlanActive?: boolean;
  profileImageVersions?: Record<string, string>;
  stockSalesMarginPercentage?: number;
  stockGeneralDiscountPercentage?: number;
  stockClientsMirror?: StockClient[];
  stockDeductedQuotes?: Record<string, string>;
  stockModulePlanActive?: boolean;
}

export interface WebQuoterConfig {
  enabled: boolean;
  publicTitle?: string;
  markupPercentage: number;
  whatsappNumber?: string;
  allowedRecipeIds?: string[];
  allowDVH?: boolean;
  allowBlind?: boolean;
  notes?: string;
}

// --- SaaS Types ---
export interface Tenant {
  id: string;
  name: string;
  status: "active" | "suspended";
  deviceLimit: number;
  expiresAt: string | null;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  tenantId: string;
  role: "owner" | "sales" | "superadmin";
  email: string;
  fullName: string;
}

export interface DeviceSession {
  id: string;
  tenantId: string;
  userId: string;
  deviceIdentifier: string;
  deviceName: string;
  lastActive: string;
}
// ------------------

export interface AluminumProfile {
  id: string;
  code: string;
  detail: string;
  weightPerMeter: number;
  barLength: number;
  treatmentCost: number;
  thickness: number;

  // Propiedades para Contravidrios Dinámicos
  isGlazingBead?: boolean;
  glazingBeadStyle?: "Recto" | "Curvo";
  minGlassThickness?: number;
  maxGlassThickness?: number;
}

export interface Glass {
  id: string;
  code: string;
  detail: string;
  width: number;
  height: number;
  pricePerM2: number;
  thickness?: number;
  isMirror?: boolean;
}

export interface BlindPanel {
  id: string;
  code: string;
  detail: string;
  price: number;
  unit: "m2" | "ml";
  weightPerMeter?: number;
  barLength?: number;
  aluminumProfileId?: string;
  thickness?: number;
}

export interface Accessory {
  id: string;
  code: string;
  detail: string;
  unitPrice: number;
}

export interface DVHInput {
  id: string;
  type: "Cámara" | "Butilo" | "Sales" | "Escuadras";
  detail: string;
  cost: number;
  thickness?: number;
}

export interface Treatment {
  id: string;
  name: string;
  pricePerKg: number;
  hexColor?: string;
}

export interface RecipeProfile {
  profileId: string;
  quantity: number;
  formula: string;
  cutStart: "45" | "90";
  cutEnd: "45" | "90";
  role?:
    | "Marco"
    | "Hoja"
    | "Zócalo"
    | "Travesaño"
    | "Encuentro"
    | "Acople"
    | "Tapajuntas"
    | "Mosquitero"
    | "Contravidrio"
    | "ContravidrioTravesaño"
    | "Columna"
    | "Viga"
    | "Otro";
  alternative?: "A" | "B";

  // Para contravidrios dinámicos: lista de IDs de perfiles compatibles
  glazingBeadOptions?: string[];
}

export interface RecipeAccessory {
  accessoryId: string;
  quantity: number;
  isLinear?: boolean;
  formula?: string;
  label?: string; // Nueva etiqueta para agrupar opciones
  isAlternative?: boolean; // Marca si es una opción secundaria (no se suma por defecto)
  isSpaced?: boolean;
  spacingMm?: number;
}

export type VisualOpeningType = string;

export interface CustomVisualType {
  id: string;
  label: string;
  description: string;
}

export type ComplementaryCategory =
  | "dvh"
  | "mosquitero"
  | "cortina_persiana"
  | "premarco"
  | "tapajuntas_contramarco"
  | "refuerzo_inercial"
  | "baranda_pasamanos"
  | "cierre_seguridad"
  | "subestructura_personalizada";

export interface ComplementActivationRule {
  triggerType: "switch" | "dimension" | "glass_type" | "always" | "manual";
  switchLabel?: string; // ej: "Incluir Mosquitero"
  defaultActiveInQuoter?: boolean; // si viene tildado por defecto
  minWidth?: number; // Activar si W >= minWidth
  maxWidth?: number;
  minHeight?: number; // Activar si H >= minHeight
  maxHeight?: number;
  minArea?: number; // Activar si m² >= minArea
  requiresDVH?: boolean;
  applicableLines?: string[]; // Líneas compatibles o vacio para todas
  applicableTypes?: string[]; // Tipos de abertura compatibles (Ventana, Puerta, etc.)
  customConditionNote?: string;
}

export const isComplementaryRecipe = (r?: Partial<ProductRecipe> | null): boolean => {
  if (!r) return false;
  if (r.isComplementary === true) return true;
  if (r.recipeNature === "complementary") return true;
  if (r.type === "Complementaria") return true;
  if (Boolean(r.complementCategory)) return true;
  if (Boolean(r.complementaryType)) return true;
  if (Boolean(r.activationRule)) return true;
  const line = (r.line || "").trim().toUpperCase();
  if (
    line === "COMPLEMENTARIA" ||
    line === "COMPLEMENTARIAS" ||
    line === "COMPLEMENTO" ||
    line === "COMPLEMENTOS"
  ) {
    return true;
  }
  const name = (r.name || "").trim().toUpperCase();
  if (
    name.includes("INSUMOS") ||
    name.includes("COMPLEMENTARI") ||
    name.includes("SUBESTRUCTURA")
  ) {
    return true;
  }
  return false;
};

export interface ProductRecipe {
  id: string;
  name: string;
  line: string;
  type:
    | "Ventana"
    | "Puerta"
    | "Banderola"
    | "Mampara"
    | "Paño Fijo"
    | "Baranda"
    | "Vidriera"
    | "Piel de Vidrio"
    | "Mosquitero"
    | "Complementaria";
  isComplementary?: boolean;
  recipeNature?: "standard" | "complementary";
  complementaryType?: "dvh" | "mosquitero" | "cortina" | "premarco" | "otro";
  complementCategory?: ComplementaryCategory;
  compatibleTypologies?: string[];
  compatibleLines?: string[];
  dimensionReference?: "module" | "leaf" | "glass_pane";
  activationRule?: ComplementActivationRule;
  visualType?: VisualOpeningType;
  profiles: RecipeProfile[];
  accessories: RecipeAccessory[];
  glassFormulaW: string;
  glassFormulaH: string;
  dvhFormulaW?: string;
  dvhFormulaH?: string;
  defaultTransomProfileId?: string;
  transomFormula?: string;
  transomThickness?: number;
  transomGlassDeduction?: number;
  dvhTransomGlassDeduction?: number;
  defaultTransoms?: { height: number; profileId: string }[];
  glassDeductionW?: number;
  glassDeductionH?: number;
  image?: string;
  isLocked?: boolean;
  defaultTapajuntas?: boolean;
  tapajuntasThickness?: number;
  defaultTapajuntasProfileId?: string;
  defaultCouplingProfileId?: string;
  defaultCouplingDeduction?: number;
  defaultMosquitero?: boolean;
  mosquiteroProfileId?: string;
  mosquiteroFormulaW?: string;
  mosquiteroFormulaH?: string;
  leaves?: number;
  jamba_1_lado_mm?: number;
  jamba1LadoMm?: number;
  mullionOptions?: string[];
  transomOptions?: string[];
}

export interface PocketSlidingConfig {
  enabled: boolean;
  leftEnabled: boolean;
  leftOverlapMm: number;
  leftPocketLeaves?: 1 | 2;
  rightEnabled: boolean;
  rightOverlapMm: number;
  rightPocketLeaves?: 1 | 2;
  frameJambMm?: number;
}

export interface MeasurementModule {
  id: string;
  recipeId: string;
  x: number;
  y: number;
  width?: number; // Medida individual para Modo Manual
  height?: number; // Medida individual para Modo Manual
  manualOffsetX?: number; // Desplazamiento manual en X
  manualOffsetY?: number; // Desplazamiento manual en Y
  isDVH: boolean;
  glassOuterId: string;
  glassInnerId?: string;
  dvhCameraId?: string;
  blindPanes?: number[];
  blindPaneIds?: Record<number, string>;
  slatProfileIds?: Record<number, string>; // Nuevo: Perfil de tablilla por paño
  transoms?: { height: number; profileId: string; formula?: string }[];
  mullions?: { x: number; profileId: string; formula?: string }[];
  overriddenAccessories?: RecipeAccessory[];
  handrailProfileId?: string; // Nuevo: Perfil de pasamano para barandas
  leafProfileId?: string; // Nuevo: Perfil de hoja seleccionado
  leafAlternative?: "A" | "B"; // Nuevo: Alternativa de hoja seleccionada
  handrailType?: "recta" | "inclinada"; // Nuevo: Tipo de baranda
  hand?: "left" | "right"; // Nuevo: Mano de la puerta
  leafWidths?: number[]; // Nuevo: Ancho individual de hojas para puertas dobles
  leftHeight?: number; // Para paños fijos trapecios
  rightHeight?: number; // Para paños fijos trapecios
  cols?: number; // Columnas para Piel de Vidrio / Modulares
  rows?: number; // Filas para Piel de Vidrio / Modulares
  mullionProfileId?: string;
  transomProfileId?: string;
  perLeafConfiguration?: Record<number, {
    transoms: { height: number; profileId: string; formula?: string }[];
    blindPanes: number[];
    blindPaneIds: Record<number, string>;
    slatProfileIds: Record<number, string>;
    glassOuterId?: string;
    isDVH?: boolean;
  }>;
  hasFrostedFilm?: boolean;
  hasPolishedEdge?: boolean;
  pocketSliding?: PocketSlidingConfig;
}

export interface QuoteItemBreakdown {
  aluCost: number;
  glassCost: number;
  accCost: number;
  laborCost: number;
  materialCost: number;
  totalWeight: number;
  handrailExtraCost?: number;
  mamparaExtraCost?: number;
  frostedFilmCost?: number;
  polishedEdgeCost?: number;
}

export interface QuoteItem {
  id: string;
  itemCode: string;
  clientName?: string;
  width: number;
  height: number;
  colorId: string;
  quantity: number;
  calculatedCost: number;
  previewImage?: string;
  breakdown?: QuoteItemBreakdown;
  quotingMode?: "Completa" | "Solo Marcos" | "Solo Hojas";

  composition: {
    modules: MeasurementModule[];
    colRatios: number[];
    rowRatios: number[];
    couplingDeduction: number;
    isManualDim?: boolean; // Indica si se deben priorizar medidas individuales
  };

  extras: {
    mosquitero: boolean;
    mosquiteroRecipeId?: string;
    tapajuntas: boolean;
    tapajuntasProfileId?: string;
    tapajuntasRecipeId?: string;
    tapajuntasSides: {
      top: boolean;
      bottom: boolean;
      left: boolean;
      right: boolean;
    };
    mirrorShape?: "recto" | "redondo";
    frostedFilm?: boolean;
    polishedEdge?: boolean;
  };
  couplingProfileId?: string;
  glazingBeadStyle?: "Recto" | "Curvo";
}

export interface Quote {
  id: string;
  tenantId?: string; // SaaS isolation
  clientName: string;
  date: string;
  items: QuoteItem[];
  totalPrice: number;
  discount?: number; // Descuento en porcentaje
  driveFileUrl?: string; // Google Drive integration
  stockDeducted?: boolean;
  stockDeductedAt?: string;
}

// --- Stock & Ventas Mostrador Types ---
export type StockCategory = "aluminum" | "glass" | "accessory";

export type StockMovementType =
  | "entrada"
  | "venta"
  | "salida_obra"
  | "ajuste"
  | "devolucion";

export type CounterDocumentType = "venta" | "presupuesto" | "nota_credito";

export type DeliveryStatus = "entregado" | "parcial" | "pendiente";

export type StockPaymentMethod = "efectivo" | "transferencia" | "cuenta_corriente";
export type StockPaymentStatus = "pagado" | "pendiente" | "parcial";

export interface StockPaymentRecord {
  id: string;
  date: string;
  amount: number;
  method: "efectivo" | "transferencia";
  note?: string;
}

export interface StockClient {
  id: string;
  name: string;
  phone?: string;
  cuitDni?: string;
  address?: string;
  email?: string;
  notes?: string;
  useIndividualDiscount?: boolean;
  individualDiscountPercentage?: number;
  createdAt: string;
  updatedAt: string;
}

export interface StockDeliveryItemEntry {
  saleItemId: string;
  code: string;
  detail: string;
  quantity: number;
  unit: string;
}

export interface StockDeliveryRecord {
  id: string;
  date: string;
  note?: string;
  items: StockDeliveryItemEntry[];
}

export interface StockItem {
  id: string;
  category: StockCategory;
  itemId: string; // ID del perfil, vidrio o accesorio en el catálogo
  code: string;
  detail: string;
  line: string; // Línea de perfil (Modena, A30, Herrero, etc.) o vacío para vidrios/accesorios
  colorId: string; // ID de tratamiento/color o 'default'
  colorName: string; // Nombre del acabado/color
  quantity: number; // Barras (aluminio), m2 (vidrio), unidades/ml (accesorio)
  unit: string; // 'barras' | 'm2' | 'un' | 'ml' | 'kg'
  minStock: number;
  barLength?: number;
  weightPerMeter?: number;
  glassWidth?: number;
  glassHeight?: number;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  stockItemId: string;
  category: StockCategory;
  code: string;
  detail: string;
  line: string;
  colorName: string;
  movementType: StockMovementType;
  delta: number;
  previousQty: number;
  newQty: number;
  unit: string;
  note: string;
  referenceId?: string;
  createdAt: string;
}

export type AluminumSaleMode = "barra" | "metro" | "kg";
export type GlassSaleMode = "plancha" | "corte" | "m2";

export interface CounterSaleItem {
  id: string;
  stockItemId?: string;
  category: StockCategory;
  itemId: string;
  code: string;
  detail: string;
  line?: string;
  colorId?: string;
  colorName?: string;
  saleMode: AluminumSaleMode | GlassSaleMode | "unidad";
  quantity: number; // Cantidad ingresada en la modalidad elegida (ej: barras, metros, kg, planchas, cortes, unidades)
  deliveredQty?: number; // Cantidad ya entregada al cliente (en la unidad de quantity)
  cutWidthMm?: number;
  cutHeightMm?: number;
  barLength?: number;
  weightPerMeter?: number;
  stockDeductionQty: number; // Cantidad exacta a descontar en la unidad del StockItem (barras, m2 o un)
  stockUnit: string;
  baseCostTotal: number;
  suggestedUnitPrice: number;
  unitPrice: number; // Permite edición manual o usa sugerido
  subtotal: number;
  isManualPrice?: boolean;
}

export interface CounterSale {
  id: string;
  saleNumber: string;
  documentType?: CounterDocumentType;
  creditKind?: "devolucion" | "cambio";
  relatedSaleId?: string;
  relatedSaleNumber?: string;
  restockReturnedItems?: boolean;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  deliveryStatus?: DeliveryStatus;
  deliveries?: StockDeliveryRecord[];
  paymentMethod?: StockPaymentMethod;
  paymentStatus?: StockPaymentStatus;
  paidAmount?: number;
  payments?: StockPaymentRecord[];
  items: CounterSaleItem[];
  marginPercentage: number;
  discountPercentage: number;
  includeTax: boolean;
  taxRate: number;
  subtotal: number;
  total: number;
  notes?: string;
  createdAt: string;
}

export interface QuoteMaterialRequirement {
  key: string;
  category: StockCategory;
  itemId: string;
  code: string;
  detail: string;
  line: string;
  colorId: string;
  colorName: string;
  requiredQty: number; // En la unidad del StockItem (barras exactas para aluminio, m2 para vidrio, un/ml para accesorio)
  requiredRoundedBars?: number; // Barras enteras redondeadas hacia arriba (para aluminio)
  totalMeters?: number; // Metros totales para aluminio
  barLength?: number;
  weightPerMeter?: number;
  glassWidth?: number;
  glassHeight?: number;
  unit: string;
}

