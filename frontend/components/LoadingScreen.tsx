'use client';

import UniversalLoader from './UniversalLoader';

export default function LoadingScreen() {
  return (
    <div className="fixed inset-0 z-9999 flex items-center justify-center">
      <div className="relative z-10">
        <UniversalLoader fullScreen={false} />
      </div>
    </div>
  );
}

