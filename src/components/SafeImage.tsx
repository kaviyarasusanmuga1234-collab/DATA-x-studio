import React, { useEffect, useState } from 'react';
import { isSafeImageUrl } from '../engine/imageResolver';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallback: React.ReactNode;
  testId?: string;
  loading?: 'lazy' | 'eager';
}

/**
 * Renders an `<img>` only for validated safe URLs and swaps cleanly to `fallback`
 * on load failure so broken image error icons never appear anywhere in the UI.
 */
export function SafeImage({
  src,
  alt,
  className,
  fallback,
  testId,
  loading = 'lazy',
}: SafeImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = typeof src === 'string' ? src.trim() : '';

  useEffect(() => {
    setFailedSrc(null);
  }, [cleanSrc]);

  if (!cleanSrc || !isSafeImageUrl(cleanSrc) || failedSrc === cleanSrc) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={cleanSrc}
      alt={alt}
      data-testid={testId}
      loading={loading}
      decoding="async"
      onError={() => setFailedSrc(cleanSrc)}
      className={className}
    />
  );
}
