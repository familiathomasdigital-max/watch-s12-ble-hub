import { AlertTriangle, Smartphone } from 'lucide-react';

export function BluefyBanner() {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 text-amber-100"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
        <div className="space-y-1.5 text-sm">
          <p className="font-semibold text-amber-200">
            Web Bluetooth indisponível neste navegador
          </p>
          <p className="leading-relaxed text-amber-100/90">
            O Safari nativo no iOS não suporta <code className="rounded bg-amber-900/50 px-1.5 py-0.5 font-mono text-xs">navigator.bluetooth</code>.
            Para conectar ao <strong>Watch S12 (Relógio Herbert)</strong> no iPhone, abra esta página no navegador{' '}
            <strong className="inline-flex items-center gap-1 text-white">
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              Bluefy
            </strong>{' '}
            (ou use Chrome / Edge no Android e Desktop).
          </p>
          <p className="text-xs text-amber-200/75">
            Você ainda pode configurar webhooks e testar os gatilhos e sons localmente abaixo.
          </p>
        </div>
      </div>
    </div>
  );
}
