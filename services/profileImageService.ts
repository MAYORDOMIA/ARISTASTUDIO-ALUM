import { supabase, isSupabaseConfigured } from "../src/services/supabaseClient";

export const PROFILE_IMAGE_BUCKET = "perfiles-img";
const VERSION_CACHE_KEY = "aluminpro_profile_img_versions_v1";
const LOCAL_FALLBACK_KEY = "aluminpro_profile_img_local_v1";

// Caché en memoria de URLs que devolvieron 404 para no reintentarlas en cada render
const failedUrlCache = new Set<string>();

export const normalizeProfileImageKey = (code?: string): string => {
  return (code || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
};

const readJsonMap = (storageKey: string): Record<string, string> => {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const writeJsonMap = (storageKey: string, map: Record<string, string>) => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Ignorar si localStorage está lleno
  }
};

export const markProfileImageUrlFailed = (url: string) => {
  if (url) failedUrlCache.add(url);
};

export const isProfileImageUrlFailed = (url: string): boolean => {
  return failedUrlCache.has(url);
};

export const invalidateProfileImageCache = (code?: string, userId?: string) => {
  const key = normalizeProfileImageKey(code);
  if (!key) return;
  const versions = readJsonMap(VERSION_CACHE_KEY);
  versions[key] = String(Date.now());
  writeJsonMap(VERSION_CACHE_KEY, versions);

  // Limpiar cualquier entrada fallida previa para ese código
  Array.from(failedUrlCache).forEach((url) => {
    if (url.includes(`/${key}.`) || (userId && url.includes(`/${userId}/${key}.`))) {
      failedUrlCache.delete(url);
    }
  });
};

export const getProfileImageCandidateUrls = (
  code?: string,
  userId?: string,
): string[] => {
  const key = normalizeProfileImageKey(code);
  if (!key) return [];

  const urls: string[] = [];
  const localFallback = readJsonMap(LOCAL_FALLBACK_KEY);
  if (localFallback[key]) {
    urls.push(localFallback[key]);
  }

  const versions = readJsonMap(VERSION_CACHE_KEY);
  const vQuery = versions[key] ? `?v=${encodeURIComponent(versions[key])}` : "";

  if (isSupabaseConfigured) {
    if (userId) {
      const { data: userUrlData } = supabase.storage
        .from(PROFILE_IMAGE_BUCKET)
        .getPublicUrl(`${userId}/${key}.webp`);
      if (userUrlData?.publicUrl) {
        urls.push(`${userUrlData.publicUrl}${vQuery}`);
      }
    }
    const { data: rootUrlData } = supabase.storage
      .from(PROFILE_IMAGE_BUCKET)
      .getPublicUrl(`${key}.webp`);
    if (rootUrlData?.publicUrl) {
      urls.push(`${rootUrlData.publicUrl}${vQuery}`);
    }
  }

  urls.push(`/perfiles/${encodeURIComponent(key)}.webp${vQuery}`);
  urls.push(`/perfiles/${encodeURIComponent(key)}.png${vQuery}`);

  return Array.from(new Set(urls));
};

export const compressProfileImageToWebP = async (
  file: File,
  maxDimension = 180,
  quality = 0.82,
): Promise<{ blob: Blob; dataUrl: string; sizeBytes: number }> => {
  if (!file.type.startsWith("image/")) {
    throw new Error("El archivo seleccionado debe ser una imagen.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("La imagen original supera el límite de 10 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo leer la imagen."));
      el.src = objectUrl;
    });

    const srcW = Math.max(1, img.naturalWidth || img.width);
    const srcH = Math.max(1, img.naturalHeight || img.height);
    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("No se pudo inicializar el compresor de imagen.");
    }

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) return resolve(b);
          canvas.toBlob(
            (fallbackBlob) => {
              if (fallbackBlob) resolve(fallbackBlob);
              else reject(new Error("No se pudo comprimir la imagen."));
            },
            "image/png",
          );
        },
        "image/webp",
        quality,
      );
    });

    const dataUrl = canvas.toDataURL("image/webp", quality);
    return { blob, dataUrl, sizeBytes: blob.size };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

export interface ProfileImageUploadResult {
  ok: boolean;
  publicUrl?: string;
  sizeBytes?: number;
  storedLocally?: boolean;
  needsBucketSetup?: boolean;
  needsRlsSetup?: boolean;
  error?: string;
}

export const uploadProfileImage = async ({
  code,
  file,
  userId,
}: {
  code: string;
  file: File;
  userId?: string;
}): Promise<ProfileImageUploadResult> => {
  const key = normalizeProfileImageKey(code);
  if (!key) {
    return {
      ok: false,
      error: "El perfil debe tener un código válido antes de subir su imagen.",
    };
  }

  const { blob, dataUrl, sizeBytes } = await compressProfileImageToWebP(file);

  if (!isSupabaseConfigured) {
    const localMap = readJsonMap(LOCAL_FALLBACK_KEY);
    localMap[key] = dataUrl;
    writeJsonMap(LOCAL_FALLBACK_KEY, localMap);
    invalidateProfileImageCache(code, userId);
    return {
      ok: true,
      publicUrl: dataUrl,
      sizeBytes,
      storedLocally: true,
    };
  }

  const candidatePaths = userId
    ? [`${key}.webp`, `${userId}/${key}.webp`]
    : [`${key}.webp`];

  let lastErrorMsg = "";
  let bucketMissing = false;
  let rlsDenied = false;

  for (const path of candidatePaths) {
    const { error } = await supabase.storage
      .from(PROFILE_IMAGE_BUCKET)
      .upload(path, blob, {
        contentType: blob.type || "image/webp",
        cacheControl: "3600",
        upsert: true,
      });

    if (!error) {
      // Si se subió correctamente a Storage, limpiar posible copia local vieja
      const localMap = readJsonMap(LOCAL_FALLBACK_KEY);
      if (localMap[key]) {
        delete localMap[key];
        writeJsonMap(LOCAL_FALLBACK_KEY, localMap);
      }
      invalidateProfileImageCache(code, userId);
      const { data } = supabase.storage
        .from(PROFILE_IMAGE_BUCKET)
        .getPublicUrl(path);
      return {
        ok: true,
        publicUrl: data?.publicUrl,
        sizeBytes,
      };
    }

    lastErrorMsg = error.message || "Error desconocido de Storage";
    const lower = lastErrorMsg.toLowerCase();
    if (lower.includes("bucket") && lower.includes("not found")) {
      bucketMissing = true;
      break;
    }
    if (
      lower.includes("row-level security") ||
      lower.includes("policy") ||
      lower.includes("unauthorized") ||
      lower.includes("permission")
    ) {
      rlsDenied = true;
    }
  }

  return {
    ok: false,
    needsBucketSetup: bucketMissing,
    needsRlsSetup: !bucketMissing && rlsDenied,
    error: lastErrorMsg,
  };
};

export const deleteProfileImage = async ({
  code,
  userId,
}: {
  code: string;
  userId?: string;
}): Promise<{ ok: boolean; error?: string }> => {
  const key = normalizeProfileImageKey(code);
  if (!key) return { ok: false, error: "Código inválido." };

  const localMap = readJsonMap(LOCAL_FALLBACK_KEY);
  if (localMap[key]) {
    delete localMap[key];
    writeJsonMap(LOCAL_FALLBACK_KEY, localMap);
  }

  if (isSupabaseConfigured) {
    const paths = userId ? [`${key}.webp`, `${userId}/${key}.webp`] : [`${key}.webp`];
    const { error } = await supabase.storage
      .from(PROFILE_IMAGE_BUCKET)
      .remove(paths);
    if (error && !error.message?.toLowerCase().includes("not found")) {
      return { ok: false, error: error.message };
    }
  }

  invalidateProfileImageCache(code, userId);
  return { ok: true };
};

export const SUPABASE_PROFILE_STORAGE_SQL = `-- 1. Crear bucket público liviano para miniaturas WebP (~4 KB c/u)
INSERT INTO storage.buckets (id, name, public)
VALUES ('perfiles-img', 'perfiles-img', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 2. Lectura pública de miniaturas
CREATE POLICY "Lectura publica perfiles-img"
ON storage.objects FOR SELECT
USING (bucket_id = 'perfiles-img');

-- 3. Subida/actualización para usuarios autenticados
CREATE POLICY "Subida autenticada perfiles-img"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'perfiles-img');

CREATE POLICY "Actualizacion autenticada perfiles-img"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'perfiles-img');

CREATE POLICY "Eliminacion autenticada perfiles-img"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'perfiles-img');`;

export interface ProfileImageManifestEntry {
  key: string;
  storagePath?: string;
  publicUrl?: string;
  dataUrl?: string;
  version?: string;
}

export type ProfileImageManifest = Record<string, ProfileImageManifestEntry>;

const dataUrlToBlob = (dataUrl: string): Blob => {
  const parts = dataUrl.split(",");
  const header = parts[0] || "data:image/webp;base64";
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch?.[1] || "image/webp";
  const b64 = parts[1] || "";
  const binStr = atob(b64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
};

export const syncProfileImageVersionsFromConfig = (
  remoteVersions?: Record<string, string> | null,
) => {
  if (!remoteVersions || typeof remoteVersions !== "object") return;
  const localVersions = readJsonMap(VERSION_CACHE_KEY);
  let changed = false;

  Object.entries(remoteVersions).forEach(([rawKey, rawVer]) => {
    const key = normalizeProfileImageKey(rawKey);
    const ver = String(rawVer || "").trim();
    if (!key || !ver) return;
    if (localVersions[key] !== ver) {
      localVersions[key] = ver;
      changed = true;
      Array.from(failedUrlCache).forEach((url) => {
        if (url.includes(`/${key}.`)) {
          failedUrlCache.delete(url);
        }
      });
    }
  });

  if (changed) {
    writeJsonMap(VERSION_CACHE_KEY, localVersions);
  }
};

export const listBucketProfileImages = async (
  userId?: string,
): Promise<ProfileImageManifest> => {
  const manifest: ProfileImageManifest = {};
  const versions = readJsonMap(VERSION_CACHE_KEY);
  const localFallback = readJsonMap(LOCAL_FALLBACK_KEY);

  // 1. Incluir copias locales si existen
  Object.entries(localFallback).forEach(([rawKey, dataUrl]) => {
    const key = normalizeProfileImageKey(rawKey);
    if (!key || !dataUrl) return;
    manifest[key] = {
      key,
      dataUrl,
      version: versions[key] || String(Date.now()),
    };
  });

  if (!isSupabaseConfigured) {
    return manifest;
  }

  const listFolder = async (folder: string) => {
    try {
      const pageSize = 1000;
      let offset = 0;
      while (true) {
        const { data, error } = await supabase.storage
          .from(PROFILE_IMAGE_BUCKET)
          .list(folder, {
            limit: pageSize,
            offset,
            sortBy: { column: "name", order: "asc" },
          });
        if (error || !Array.isArray(data) || data.length === 0) break;

        data.forEach((item: any) => {
          if (!item?.name || !item.id) return; // Saltar subcarpetas (id null)
          const baseName = String(item.name).replace(/\.(webp|png|jpg|jpeg)$/i, "");
          const key = normalizeProfileImageKey(baseName);
          if (!key) return;
          const storagePath = folder ? `${folder}/${item.name}` : item.name;
          const { data: pub } = supabase.storage
            .from(PROFILE_IMAGE_BUCKET)
            .getPublicUrl(storagePath);
          const updatedTs = item.updated_at
            ? String(new Date(item.updated_at).getTime())
            : undefined;
          manifest[key] = {
            key,
            storagePath,
            publicUrl: pub?.publicUrl,
            version: versions[key] || updatedTs || String(Date.now()),
          };
        });

        if (data.length < pageSize) break;
        offset += pageSize;
      }
    } catch {
      // Ignorar si el bucket aún no existe
    }
  };

  // Primero raíz compartida, luego carpeta del usuario (si tuviera personalizada más reciente)
  await listFolder("");
  if (userId) {
    await listFolder(userId);
  }

  return manifest;
};

export const exportProfileImagesManifest = async (
  aluminumProfiles: Array<{ code?: string }>,
  userId?: string,
): Promise<ProfileImageManifest> => {
  const available = await listBucketProfileImages(userId);
  const versions = readJsonMap(VERSION_CACHE_KEY);
  const allowedKeys = new Set(
    (aluminumProfiles || [])
      .map((p) => normalizeProfileImageKey(p?.code))
      .filter(Boolean),
  );

  const result: ProfileImageManifest = {};
  Object.entries(available).forEach(([key, entry]) => {
    if (allowedKeys.size === 0 || allowedKeys.has(key)) {
      result[key] = {
        ...entry,
        version: entry.version || versions[key] || String(Date.now()),
      };
    }
  });

  return result;
};

export const normalizeProfileImagesPayload = (
  raw: any,
): ProfileImageManifest | undefined => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const manifest: ProfileImageManifest = {};

  Object.entries(raw).forEach(([rawKey, val]: [string, any]) => {
    const key = normalizeProfileImageKey(val?.key || rawKey);
    if (!key) return;
    if (typeof val === "string") {
      if (val.startsWith("data:image/")) {
        manifest[key] = { key, dataUrl: val, version: String(Date.now()) };
      } else if (val.startsWith("http")) {
        manifest[key] = { key, publicUrl: val, version: String(Date.now()) };
      }
      return;
    }
    if (val && typeof val === "object") {
      manifest[key] = {
        key,
        storagePath: val.storagePath ? String(val.storagePath) : undefined,
        publicUrl: val.publicUrl ? String(val.publicUrl) : undefined,
        dataUrl: val.dataUrl ? String(val.dataUrl) : undefined,
        version: val.version ? String(val.version) : String(Date.now()),
      };
    }
  });

  return Object.keys(manifest).length > 0 ? manifest : undefined;
};

export interface DistributeProfileImagesResult {
  syncedCount: number;
  updatedUsers: number;
  errors: string[];
}

export const distributeProfileImagesToUsers = async ({
  targetUserIds,
  sourceUserId,
  manifest,
}: {
  targetUserIds: string[];
  sourceUserId?: string;
  manifest?: ProfileImageManifest;
}): Promise<DistributeProfileImagesResult> => {
  const effectiveManifest =
    manifest && Object.keys(manifest).length > 0
      ? manifest
      : await listBucketProfileImages(sourceUserId);

  const entries = Object.values(effectiveManifest);
  if (entries.length === 0 || targetUserIds.length === 0) {
    return { syncedCount: 0, updatedUsers: 0, errors: [] };
  }

  const errors: string[] = [];
  const updatedVersions: Record<string, string> = {};
  const batchVersion = String(Date.now());

  if (!isSupabaseConfigured) {
    const localMap = readJsonMap(LOCAL_FALLBACK_KEY);
    let syncedCount = 0;
    entries.forEach((entry) => {
      const key = normalizeProfileImageKey(entry.key);
      if (!key) return;
      if (entry.dataUrl) {
        localMap[key] = entry.dataUrl;
      }
      updatedVersions[key] = entry.version || batchVersion;
      syncedCount++;
    });
    writeJsonMap(LOCAL_FALLBACK_KEY, localMap);
    syncProfileImageVersionsFromConfig(updatedVersions);
    return { syncedCount, updatedUsers: 1, errors };
  }

  let syncedCount = 0;
  let rootWriteAllowed = true;
  const blobsToMirrorPerUser: Array<{ key: string; blob: Blob }> = [];

  for (const entry of entries) {
    const key = normalizeProfileImageKey(entry.key);
    if (!key) continue;
    const version = entry.version || batchVersion;
    updatedVersions[key] = version;

    const isAlreadyInSharedRoot =
      entry.storagePath === `${key}.webp` && !entry.dataUrl;

    if (isAlreadyInSharedRoot) {
      syncedCount++;
      continue;
    }

    let blob: Blob | null = null;
    try {
      if (entry.dataUrl) {
        blob = dataUrlToBlob(entry.dataUrl);
      } else if (entry.storagePath) {
        const { data: dlData } = await supabase.storage
          .from(PROFILE_IMAGE_BUCKET)
          .download(entry.storagePath);
        if (dlData) blob = dlData;
      } else if (entry.publicUrl) {
        const resp = await fetch(entry.publicUrl);
        if (resp.ok) blob = await resp.blob();
      }
    } catch {
      blob = null;
    }

    if (!blob) {
      syncedCount++;
      continue;
    }

    let uploadedToRoot = false;
    if (rootWriteAllowed) {
      const { error: rootErr } = await supabase.storage
        .from(PROFILE_IMAGE_BUCKET)
        .upload(`${key}.webp`, blob, {
          contentType: blob.type || "image/webp",
          cacheControl: "3600",
          upsert: true,
        });
      if (!rootErr) {
        uploadedToRoot = true;
        syncedCount++;
      } else {
        const lower = (rootErr.message || "").toLowerCase();
        if (lower.includes("row-level security") || lower.includes("policy")) {
          rootWriteAllowed = false;
        }
      }
    }

    if (!uploadedToRoot) {
      blobsToMirrorPerUser.push({ key, blob });
    }
  }

  let updatedUsers = 0;
  for (const uid of targetUserIds) {
    try {
      if (blobsToMirrorPerUser.length > 0) {
        for (const item of blobsToMirrorPerUser) {
          const { error: userUpErr } = await supabase.storage
            .from(PROFILE_IMAGE_BUCKET)
            .upload(`${uid}/${item.key}.webp`, item.blob, {
              contentType: item.blob.type || "image/webp",
              cacheControl: "3600",
              upsert: true,
            });
          if (userUpErr) {
            errors.push(`Imagen ${item.key} (${uid}): ${userUpErr.message}`);
          } else {
            syncedCount++;
          }
        }
      }

      // Actualizar únicamente profileImageVersions dentro de configuracion_usuario sin pisar márgenes ni logo del usuario
      const { data: confRow } = await supabase
        .from("configuracion_usuario")
        .select("config_data")
        .eq("user_id", uid)
        .maybeSingle();

      const currentConf =
        confRow?.config_data && typeof confRow.config_data === "object"
          ? confRow.config_data
          : {};
      const nextVersions = {
        ...(currentConf.profileImageVersions || {}),
        ...updatedVersions,
      };
      const nextConf = {
        ...currentConf,
        profileImageVersions: nextVersions,
      };

      const { error: confErr } = await supabase
        .from("configuracion_usuario")
        .upsert([{ user_id: uid, config_data: nextConf }], {
          onConflict: "user_id",
        });

      if (confErr) {
        errors.push(`Versiones de imágenes (${uid}): ${confErr.message}`);
      } else {
        updatedUsers++;
      }
    } catch (err: any) {
      errors.push(`Imágenes (${uid}): ${err?.message || "Error inesperado"}`);
    }
  }

  syncProfileImageVersionsFromConfig(updatedVersions);
  return { syncedCount, updatedUsers, errors };
};

export const pullProfileImagesVersionsFromMaster = async (
  userId: string,
): Promise<{ synced: number }> => {
  if (!isSupabaseConfigured || !userId) return { synced: 0 };

  try {
    const { data: adminProfile } = await supabase
      .from("perfiles_usuarios")
      .select("id")
      .eq("role", "super_admin")
      .limit(1)
      .maybeSingle();

    const adminId = adminProfile?.id;
    const manifest = await listBucketProfileImages(adminId);
    const keys = Object.keys(manifest);
    if (keys.length === 0) return { synced: 0 };

    const res = await distributeProfileImagesToUsers({
      targetUserIds: [userId],
      sourceUserId: adminId,
      manifest,
    });
    return { synced: res.syncedCount };
  } catch {
    return { synced: 0 };
  }
};
