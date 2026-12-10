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
    /\b(ALUAR|MODENA|A30|A\s*30|A40|A\s*40|HERRERO|EKONAL|MASSA)\b/.test(t)
  ) {
    return "ALUAR";
  }

  if (
    /\b(HYDRO|HIDRO|FUSION|ROTONDA|ROT\s*640|ROT\s*750|HA\s*62|HA62|HA\s*110|HA110|PRISMA)\b/.test(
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
  normLine === "COMPLEMENTOS";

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
  const tjCombined = `${tjLineNorm} ${tjNameNorm}`.trim();

  if (
    tjLineNorm === "UNIVERSAL" ||
    tjLineNorm === "TODAS" ||
    tjLineNorm === "TODAS LAS LINEAS"
  ) {
    return true;
  }

  const tjBrand = inferTapajuntasBrandFamily(tjCombined);
  if (openBrand && tjBrand) {
    return openBrand === tjBrand;
  }
  if ((openBrand && !tjBrand) || (!openBrand && tjBrand)) {
    // Si una tiene marca clara (Aluar vs Hydro) y la otra es de otra marca/texto sin coincidir por tokens
    if (!isGenericLineLabel(tjLineNorm) && !isGenericLineLabel(openLineNorm)) {
      if (
        openLineNorm === tjLineNorm ||
        openLineNorm.includes(tjLineNorm) ||
        tjLineNorm.includes(openLineNorm)
      ) {
        return true;
      }
    }
    const tjToks = extractSignificantTokens(tjCombined);
    const openToks = new Set(extractSignificantTokens(openCombined));
    return tjToks.some((tok) => openToks.has(tok));
  }

  if (!isGenericLineLabel(tjLineNorm) && !isGenericLineLabel(openLineNorm)) {
    if (
      openLineNorm === tjLineNorm ||
      openLineNorm.includes(tjLineNorm) ||
      tjLineNorm.includes(openLineNorm)
    ) {
      return true;
    }
  }

  const tjTokens = extractSignificantTokens(tjCombined);
  const openTokens = new Set(extractSignificantTokens(openCombined));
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
