import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
      >
        {isIOS ? (
          <Smartphone className="w-3.5 h-3.5 text-[#1D4ED8]" />
        ) : (
          <Download className="w-3.5 h-3.5 text-[#1D4ED8]" />
        )}
        <span>Instalar app</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Instalar Voz &amp; Acento en tu dispositivo
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Funciona como aplicación independiente en escritorio, Android e iOS.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2 text-sm text-slate-700">
                <li>1. Abre esta página en Safari (fuera de vista previa embebida).</li>
                <li>
                  2. Toca el botón <strong>Compartir</strong> en la barra inferior.
                </li>
                <li>
                  3. Selecciona <strong>Agregar a pantalla de inicio</strong>.
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2 text-sm text-slate-700">
                <li>
                  1. Abre la URL publicada en una pestaña directa de Chrome, Edge o Android.
                </li>
                <li>
                  2. Haz clic en el ícono <strong>Instalar aplicación</strong> en la barra de
                  direcciones (o en el menú del navegador: <strong>Instalar Voz &amp; Acento</strong>).
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full py-2.5 rounded-lg bg-[#1D4ED8] text-white text-sm font-semibold hover:bg-blue-800 transition-colors"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Sin conexión — Mostrando lecciones en caché</span>
    </div>
  );
}
