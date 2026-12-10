import React, { useEffect, useMemo, useState } from "react";
import {
  getProfileImageCandidateUrls,
  isProfileImageUrlFailed,
  markProfileImageUrlFailed,
} from "../services/profileImageService";

interface ProfileImageThumbProps {
  code?: string;
  userId?: string;
  alt?: string;
  className?: string;
  imgClassName?: string;
  refreshTick?: number;
  eager?: boolean;
  fallback?: React.ReactNode;
  onHasImageChange?: (hasImage: boolean, activeUrl?: string) => void;
}

export const ProfileImageThumb: React.FC<ProfileImageThumbProps> = ({
  code,
  userId,
  alt,
  className = "",
  imgClassName = "w-full h-full object-contain",
  refreshTick = 0,
  eager = false,
  fallback = null,
  onHasImageChange,
}) => {
  const candidates = useMemo(() => {
    const all = getProfileImageCandidateUrls(code, userId);
    return all.filter((u) => !isProfileImageUrlFailed(u));
  }, [code, userId, refreshTick]);

  const [idx, setIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setIdx(0);
    setLoaded(false);
    onHasImageChange?.(false, undefined);
  }, [code, userId, refreshTick]);

  const activeUrl = candidates[idx];

  useEffect(() => {
    if (!activeUrl) {
      onHasImageChange?.(false, undefined);
    }
  }, [activeUrl, onHasImageChange]);

  if (!activeUrl) {
    return <>{fallback}</>;
  }

  return (
    <div className={`relative ${className}`}>
      {!loaded && fallback ? (
        <div className="inset-0 flex items-center justify-center w-full h-full">
          {fallback}
        </div>
      ) : null}
      <img
        src={activeUrl}
        alt={alt || (code ? `Perfil ${code}` : "Perfil")}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className={`${imgClassName} transition-opacity duration-150 ${
          loaded ? "opacity-100" : "opacity-0 absolute inset-0 pointer-events-none"
        }`}
        onLoad={() => {
          setLoaded(true);
          onHasImageChange?.(true, activeUrl);
        }}
        onError={() => {
          markProfileImageUrlFailed(activeUrl);
          if (idx + 1 < candidates.length) {
            setIdx((prev) => prev + 1);
          } else {
            setIdx(candidates.length);
            onHasImageChange?.(false, undefined);
          }
        }}
      />
    </div>
  );
};
