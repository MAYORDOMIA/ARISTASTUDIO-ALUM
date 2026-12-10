import {
  AluminumProfile,
  ProductRecipe,
  QuoteItem,
  RecipeProfile,
  isComplementaryRecipe,
} from "../types";

export interface TapajuntasOption {
  optionId: string;
  recipe: ProductRecipe;
  recipeProfile: RecipeProfile;
  profile: AluminumProfile;
}

const normalizeLineText = (value?: string): string =>
  (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();

export type BrandFamily = "ALUAR" | "HYDRO" | null;

export const inferTapajuntasBrandFamily = (raw?: string): BrandFamily => {
  const t = normalizeLineText(raw);
  if (!t) return null;

  if (
    /\b(ALUAR|MODENA|MODENA\s*2|A30|A\s*30|A40|A\s*40|HERRERO|EKONAL|MASSA)\b/.test(
      t,
    )
  ) {
    return "ALUAR";
  }

  if (
    /\b(HYDRO|HIDRO|FUSION|ROTONDA|ROTONDA\s*640|ROTONDA\s*750|ROT\s*640|ROT640|ROT\s*750|ROT750|HA\s*62|HA62|HA\s*110|HA110|PRISMA)\b/.test(
      t,
    )
  ) {
    return "HYDRO";
  }

  return null;
};

export const isTapajuntasComplementaryRecipe = (
  recipe?: ProductRecipe | null,
): boolean => {
  if (!recipe || !isComplementaryRecipe(recipe)) return false;
  if (recipe.complementCategory === "tapajuntas_contramarco") return true;
  const n = normalizeLineText(recipe.name);
  return (
    n.includes("TAPAJUNTA") ||
    n.includes("TAPA JUNTA") ||
    n.includes("CONTRAMARCO")
  );
};

export const getTapajuntasRecipeDisplayName = (
  recipe?: ProductRecipe | null,
): string => {
  if (!recipe) return "Tapajuntas / Contramarco";
  const raw = (recipe.name || "").trim();
  const norm = normalizeLineText(raw);
  if (
    !norm ||
    norm.includes("MOSQUITERO") ||
    norm === "NUEVA RECETA COMPLEMENTARIA" ||
    norm === "NUEVO COMPLEMENTO"
  ) {
    return "Tapajuntas / Contramarco";
  }
  return raw;
};

const GENERIC_LINE_TOKENS = new Set([
  "DE",
  "LA",
  "LAS",
  "LOS",
  "EL",
  "Y",
  "CON",
  "PARA",
  "LINEA",
  "LINEAS",
  "SISTEMA",
  "TAPAJUNTA",
  "TAPAJUNTAS",
  "TAPA",
  "JUNTA",
  "CONTRAMARCO",
  "CONTRAMARCOS",
  "PERIMETRAL",
  "COMPLEMENTARIA",
  "COMPLEMENTARIO",
  "SUPLEMENTARIA",
  "SUPLEMENTARIO",
  "BASE",
  "UNIVERSAL",
  "TODAS",
  "TODO",
  "ESTANDAR",
  "GENERAL",
  "NUEVO",
  "NUEVA",
  "MOSQUITERO",
  "MOSQUITEROS",
]);

const extractSignificantTokens = (raw?: string): string[] =>
  normalizeLineText(raw)
    .split(/[^A-Z0-9]+/)
    .filter((tok) => tok.length >= 2 && !GENERIC_LINE_TOKENS.has(tok));

const isGenericLineLabel = (normLine: string): boolean =>
  !normLine ||
  normLine === "LINEA BASE" ||
  normLine === "COMPLEMENTARIA" ||
  normLine === "COMPLEMENTARIAS" ||
  normLine === "COMPLEMENTO" ||
  normLine === "COMPLEMENTOS" ||
  normLine === "UNIVERSAL" ||
  normLine === "TODAS" ||
  normLine === "TODAS LAS LINEAS";

const matchesLineTarget = (
  targetRaw: string,
  openingCombined: string,
  openingLineNorm: string,
  openingBrand: BrandFamily,
): boolean => {
  const targetNorm = normalizeLineText(targetRaw);
  if (!targetNorm) return false;
  if (
    targetNorm === "UNIVERSAL" ||
    targetNorm === "TODAS" ||
    targetNorm === "TODAS LAS LINEAS"
  ) {
    return true;
  }

  const targetBrand = inferTapajuntasBrandFamily(targetNorm);
  if (openingBrand && targetBrand) {
    return openingBrand === targetBrand;
  }
  if (targetBrand && !openingBrand) {
    return false;
  }

  if (
    !isGenericLineLabel(targetNorm) &&
    !isGenericLineLabel(openingLineNorm) &&
    (openingLineNorm === targetNorm ||
      openingLineNorm.includes(targetNorm) ||
      targetNorm.includes(openingLineNorm))
  ) {
    return true;
  }

  const targetTokens = extractSignificantTokens(targetNorm);
  const openingTokens = new Set(extractSignificantTokens(openingCombined));
  return targetTokens.some((tok) => openingTokens.has(tok));
};

export const doesTapajuntasRecipeMatchOpening = (
  tjRecipe: ProductRecipe,
  openingRecipe?: ProductRecipe | null,
): boolean => {
  if (!openingRecipe) return true;

  const openLineNorm = normalizeLineText(openingRecipe.line);
  const openNameNorm = normalizeLineText(openingRecipe.name);
  const openCombined = `${openLineNorm} ${openNameNorm}`.trim();
  const openBrand = inferTapajuntasBrandFamily(openCombined);

  const applicableLines = tjRecipe.activationRule?.applicableLines || [];
  if (applicableLines.length > 0) {
    return applicableLines.some((appLine) =>
      matchesLineTarget(appLine, openCombined, openLineNorm, openBrand),
    );
  }

  const tjLineNorm = normalizeLineText(tjRecipe.line);
  const tjNameNorm = normalizeLineText(tjRecipe.name);
  const tjSpecificLineNorm = isGenericLineLabel(tjLineNorm) ? "" : tjLineNorm;
  const tjCombined = `${tjSpecificLineNorm} ${tjNameNorm}`.trim();

  const tjBrand =
    inferTapajuntasBrandFamily(tjSpecificLineNorm) ||
    inferTapajuntasBrandFamily(tjNameNorm);
  const tjTokens = extractSignificantTokens(tjCombined);

  // Solo considerar "UNIVERSAL / TODAS" cuando la receta NO nombra una línea/marca específica
  if (
    (tjLineNorm === "UNIVERSAL" ||
      tjLineNorm === "TODAS" ||
      tjLineNorm === "TODAS LAS LINEAS") &&
    !tjBrand &&
    tjTokens.length === 0
  ) {
    return true;
  }

  // Si ambos tienen marca conocida (ej. ALUAR vs HYDRO), deben coincidir
  if (openBrand && tjBrand) {
    return openBrand === tjBrand;
  }
  // Si el tapajuntas declara una marca conocida (ej. Aluar) pero la abertura es de otra línea sin marca Aluar
  if (tjBrand && !openBrand) {
    return false;
  }

  if (tjSpecificLineNorm && !isGenericLineLabel(openLineNorm)) {
    if (
      openLineNorm === tjSpecificLineNorm ||
      openLineNorm.includes(tjSpecificLineNorm) ||
      tjSpecificLineNorm.includes(openLineNorm)
    ) {
      return true;
    }
  }

  const openTokens = new Set(extractSignificantTokens(openCombined));
  if (tjTokens.length === 0) return false;
  return tjTokens.some((tok) => openTokens.has(tok));
};

export const getTapajuntasOptionsForOpening = (
  recipes: ProductRecipe[],
  aluminum: AluminumProfile[],
  openingRecipe?: ProductRecipe | null,
): TapajuntasOption[] => {
  const matchingRecipes = (recipes || []).filter(
    (r) =>
      isTapajuntasComplementaryRecipe(r) &&
      doesTapajuntasRecipeMatchOpening(r, openingRecipe),
  );

  const options: TapajuntasOption[] = [];
  const seenProfileIds = new Set<string>();

  matchingRecipes.forEach((tjRecipe) => {
    (tjRecipe.profiles || []).forEach((rp) => {
      const profile = aluminum.find((a) => a.id === rp.profileId);
      if (!profile || seenProfileIds.has(profile.id)) return;
      seenProfileIds.add(profile.id);
      options.push({
        optionId: `${tjRecipe.id}::${profile.id}`,
        recipe: tjRecipe,
        recipeProfile: rp,
        profile,
      });
    });
  });

  return options;
};

/**
 * Resuelve el perfil de tapajuntas activo EXCLUSIVAMENTE desde las recetas suplementarias
 * de tapajuntas, ignorando los tapajuntas embebidos en las recetas base de aberturas.
 */
export const resolveSelectedTapajuntasProfile = (
  extras: QuoteItem["extras"] | undefined,
  openingRecipe: ProductRecipe | undefined,
  recipes: ProductRecipe[],
  aluminum: AluminumProfile[],
): { profile?: AluminumProfile; recipe?: ProductRecipe } => {
  if (!extras?.tapajuntas) return {};

  const compatibleOptions = getTapajuntasOptionsForOpening(
    recipes,
    aluminum,
    openingRecipe,
  );

  if (extras.tapajuntasProfileId) {
    const matchedOpt = compatibleOptions.find(
      (o) =>
        o.profile.id === extras.tapajuntasProfileId &&
        (!extras.tapajuntasRecipeId || o.recipe.id === extras.tapajuntasRecipeId),
    );
    if (matchedOpt) {
      return { profile: matchedOpt.profile, recipe: matchedOpt.recipe };
    }

    const anySuppOpt = (recipes || [])
      .filter((r) => isTapajuntasComplementaryRecipe(r))
      .flatMap((r) =>
        (r.profiles || []).map((rp) => ({
          recipe: r,
          profile: aluminum.find((a) => a.id === rp.profileId),
        })),
      )
      .find((entry) => entry.profile?.id === extras.tapajuntasProfileId);

    if (anySuppOpt?.profile) {
      return { profile: anySuppOpt.profile, recipe: anySuppOpt.recipe };
    }

    const directAlu = aluminum.find((a) => a.id === extras.tapajuntasProfileId);
    if (directAlu) {
      return {
        profile: directAlu,
        recipe: extras.tapajuntasRecipeId
          ? recipes.find((r) => r.id === extras.tapajuntasRecipeId)
          : undefined,
      };
    }
  }

  if (compatibleOptions.length > 0) {
    return {
      profile: compatibleOptions[0].profile,
      recipe: compatibleOptions[0].recipe,
    };
  }

  return {};
};
