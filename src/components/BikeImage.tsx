import { useState } from 'react';
import { Bike } from 'lucide-react';

interface BikeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function BikeImage({ src, alt, className = '', fallbackTitle }: BikeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#19191f] via-[#121216] to-[#1f1012] text-zinc-400 select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <Bike className="w-10 h-10 text-red-500/70 mb-2" strokeWidth={1.5} />
        <span className="text-xs font-medium text-zinc-300 px-4 text-center truncate max-w-full">
          {fallbackTitle || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading="lazy"
    />
  );
}
