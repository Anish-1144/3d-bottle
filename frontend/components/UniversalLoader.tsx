'use client';

import Image from 'next/image';

interface UniversalLoaderProps {
  fullScreen?: boolean;
  size?: number;
}

export default function UniversalLoader({
  fullScreen = true,
  size = 120,
}: UniversalLoaderProps) {
  return (
    <div
      className={`${fullScreen ? 'min-h-screen' : 'w-full h-full'} flex items-center justify-center`}
    >
      <Image
        src="/logo1.jpg"
        alt="Loading"
        width={size}
        height={size}
        className="object-contain"
        priority
      />
    </div>
  );
}

