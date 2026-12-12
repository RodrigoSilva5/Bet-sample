import React, { useEffect, useState } from 'react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 md:bottom-4 left-3 z-[60] flex items-center gap-2 rounded-xl bg-amber-500/95 px-3 py-1.5 text-[11px] font-space font-bold text-slate-950 shadow-lg backdrop-blur-md"
    >
      <span className="h-2 w-2 rounded-full bg-slate-950 animate-pulse shrink-0" />
      <span>Sem conexão — exibindo dados em cache</span>
    </div>
  );
};
