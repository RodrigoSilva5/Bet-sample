import { useEffect, useRef, useState } from 'react';
import { FortuneTigerEngine } from './game/FortuneTigerEngine';

export default function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    const engine = new FortuneTigerEngine(host);

    engine
      .init()
      .then(() => {
        if (!cancelled) {
          setStatus('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus('error');
        }
      });

    return () => {
      cancelled = true;
      engine.destroy();
    };
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#140204]">
      <div
        ref={hostRef}
        className="w-full h-full"
        aria-label="Palco de jogo Tigre da Fortuna em PixiJS"
      />

      {status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#140204] text-[#ffd55a]">
          <p className="text-lg font-bold tracking-wide" style={{ fontFamily: 'Cinzel, serif' }}>
            Carregando texturas na GPU...
          </p>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#140204] px-6 text-center text-[#fff2d6]">
          <p className="text-base font-semibold">
            Não foi possível inicializar o renderizador WebGL neste navegador.
          </p>
        </div>
      )}
    </main>
  );
}
