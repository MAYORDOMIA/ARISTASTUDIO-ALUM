import {
  BlindPanel,
  DVHInput,
  ProductRecipe,
  Quote,
  isComplementaryRecipe,
} from "../types";

export type MaterialCategory =
  | "aluminum"
  | "glasses"
  | "accessories"
  | "dvh"
  | "treatments"
  | "blindPanels";

export interface MaterialUsageInfo {
  recipeNames: string[];
  quoteRefs: string[];
  totalRefs: number;
  inRecipes: boolean;
  inQuotes: boolean;
  inUse: boolean;
}

export interface MaterialUsageIndex {
  aluminum: Record<string, MaterialUsageInfo>;
  accessories: Record<string, MaterialUsageInfo>;
  glasses: Record<string, MaterialUsageInfo>;
  blindPanels: Record<string, MaterialUsageInfo>;
  dvh: Record<string, MaterialUsageInfo>;
  treatments: Record<string, MaterialUsageInfo>;
}

const EMPTY_USAGE: MaterialUsageInfo = {
  recipeNames: [],
  quoteRefs: [],
  totalRefs: 0,
  inRecipes: false,
  inQuotes: false,
  inUse: false,
};

function addRecipeRef(
  map: Record<string, { recipes: Set<string>; quotes: Set<string> }>,
  id: string | undefined | null,
  recipeLabel: string,
) {
  if (!id) return;
  if (!map[id]) map[id] = { recipes: new Set(), quotes: new Set() };
  map[id].recipes.add(recipeLabel);
}

function addQuoteRef(
  map: Record<string, { recipes: Set<string>; quotes: Set<string> }>,
  id: string | undefined | null,
  quoteLabel: string,
) {
  if (!id) return;
  if (!map[id]) map[id] = { recipes: new Set(), quotes: new Set() };
  map[id].quotes.add(quoteLabel);
}

function finalizeMap(
  raw: Record<string, { recipes: Set<string>; quotes: Set<string> }>,
): Record<string, MaterialUsageInfo> {
  const out: Record<string, MaterialUsageInfo> = {};
  Object.entries(raw).forEach(([id, sets]) => {
    const recipeNames = Array.from(sets.recipes);
    const quoteRefs = Array.from(sets.quotes);
    const totalRefs = recipeNames.length + quoteRefs.length;
    out[id] = {
      recipeNames,
      quoteRefs,
      totalRefs,
      inRecipes: recipeNames.length > 0,
      inQuotes: quoteRefs.length > 0,
      inUse: totalRefs > 0,
    };
  });
  return out;
}

export function buildMaterialUsageIndex(
  recipes: ProductRecipe[],
  quotes: Quote[],
  blindPanels: BlindPanel[] = [],
  dvhInputs: DVHInput[] = [],
): MaterialUsageIndex {
  const aluRaw: Record<string, { recipes: Set<string>; quotes: Set<string> }> = {};
  const accRaw: Record<string, { recipes: Set<string>; quotes: Set<string> }> = {};
  const glassRaw: Record<string, { recipes: Set<string>; quotes: Set<string> }> = {};
  const blindRaw: Record<string, { recipes: Set<string>; quotes: Set<string> }> = {};
  const dvhRaw: Record<string, { recipes: Set<string>; quotes: Set<string> }> = {};
  const trtRaw: Record<string, { recipes: Set<string>; quotes: Set<string> }> = {};

  // 1. Escanear todas las recetas
  const dvhRecipeLabels: string[] = [];
  recipes.forEach((recipe) => {
    const label = recipe.line ? `${recipe.name} (${recipe.line})` : recipe.name;

    if (
      isComplementaryRecipe(recipe) &&
      (recipe.complementCategory === "dvh" || recipe.complementaryType === "dvh")
    ) {
      dvhRecipeLabels.push(label);
    }

    (recipe.profiles || []).forEach((rp) => {
      addRecipeRef(aluRaw, rp.profileId, label);
      (rp.glazingBeadOptions || []).forEach((beadId) => {
        addRecipeRef(aluRaw, beadId, label);
      });
    });

    addRecipeRef(aluRaw, recipe.defaultTransomProfileId, label);
    addRecipeRef(aluRaw, recipe.defaultTapajuntasProfileId, label);
    addRecipeRef(aluRaw, recipe.defaultCouplingProfileId, label);
    addRecipeRef(aluRaw, recipe.mosquiteroProfileId, label);
    (recipe.defaultTransoms || []).forEach((t) => {
      addRecipeRef(aluRaw, t.profileId, label);
    });

    (recipe.accessories || []).forEach((ra) => {
      addRecipeRef(accRaw, ra.accessoryId, label);
    });
  });

  // Relación opcional entre Panel Ciego y Perfil de Aluminio
  blindPanels.forEach((bp) => {
    if (bp.aluminumProfileId) {
      addRecipeRef(aluRaw, bp.aluminumProfileId, `Panel ciego: ${bp.code}`);
    }
  });

  // Insumos DVH automáticos (Butilo, Sales, Escuadras) vinculados a recetas DVH
  if (dvhRecipeLabels.length > 0) {
    dvhInputs.forEach((d) => {
      if (d.type === "Butilo" || d.type === "Sales" || d.type === "Escuadras") {
        dvhRecipeLabels.forEach((label) => addRecipeRef(dvhRaw, d.id, label));
      }
    });
  }

  // 2. Escanear presupuestos guardados
  quotes.forEach((quote) => {
    const quoteLabel = quote.clientName
      ? `Presup. ${quote.clientName} (${quote.date})`
      : `Presup. ${quote.date || quote.id}`;

    (quote.items || []).forEach((item) => {
      addQuoteRef(trtRaw, item.colorId, quoteLabel);
      addQuoteRef(aluRaw, item.couplingProfileId, quoteLabel);

      (item.composition?.modules || []).forEach((mod) => {
        addQuoteRef(glassRaw, mod.glassOuterId, quoteLabel);
        addQuoteRef(glassRaw, mod.glassInnerId, quoteLabel);
        addQuoteRef(dvhRaw, mod.dvhCameraId, quoteLabel);

        addQuoteRef(aluRaw, mod.handrailProfileId, quoteLabel);
        addQuoteRef(aluRaw, mod.leafProfileId, quoteLabel);
        addQuoteRef(aluRaw, mod.mullionProfileId, quoteLabel);
        addQuoteRef(aluRaw, mod.transomProfileId, quoteLabel);

        (mod.transoms || []).forEach((t) => addQuoteRef(aluRaw, t.profileId, quoteLabel));
        (mod.mullions || []).forEach((m) => addQuoteRef(aluRaw, m.profileId, quoteLabel));

        Object.values(mod.slatProfileIds || {}).forEach((profId) =>
          addQuoteRef(aluRaw, profId, quoteLabel),
        );
        Object.values(mod.blindPaneIds || {}).forEach((bpId) =>
          addQuoteRef(blindRaw, bpId, quoteLabel),
        );

        (mod.overriddenAccessories || []).forEach((oa) =>
          addQuoteRef(accRaw, oa.accessoryId, quoteLabel),
        );

        Object.values(mod.perLeafConfiguration || {}).forEach((leafCfg) => {
          addQuoteRef(glassRaw, leafCfg.glassOuterId, quoteLabel);
          (leafCfg.transoms || []).forEach((t) =>
            addQuoteRef(aluRaw, t.profileId, quoteLabel),
          );
          Object.values(leafCfg.slatProfileIds || {}).forEach((profId) =>
            addQuoteRef(aluRaw, profId, quoteLabel),
          );
          Object.values(leafCfg.blindPaneIds || {}).forEach((bpId) =>
            addQuoteRef(blindRaw, bpId, quoteLabel),
          );
        });
      });
    });
  });

  return {
    aluminum: finalizeMap(aluRaw),
    accessories: finalizeMap(accRaw),
    glasses: finalizeMap(glassRaw),
    blindPanels: finalizeMap(blindRaw),
    dvh: finalizeMap(dvhRaw),
    treatments: finalizeMap(trtRaw),
  };
}

export function getUsage(
  index: MaterialUsageIndex,
  category: MaterialCategory,
  id: string,
): MaterialUsageInfo {
  return index[category]?.[id] || EMPTY_USAGE;
}
