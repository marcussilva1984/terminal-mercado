import { ForexCarteiraManager } from "@/components/ForexCarteiraManager";

export const dynamic = "force-dynamic";

export default function ForexCarteiraPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-text">Carteira Forex</h1>
        <p className="mt-1 text-sm text-text-muted">
          Registre o saldo de cada corretora quando quiser — o terminal calcula automaticamente o lucro entre
          lançamentos, descontando depósitos e retiradas.
        </p>
      </div>
      <ForexCarteiraManager />
    </div>
  );
}
