import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

const IDLE_SECONDS = 20;

let cached: ReturnType<typeof createDb> | null = null;
let lastUsedAt = 0;

function createDb() {
  // prepare: false é obrigatório com o Transaction pooler do Supabase (PgBouncer em
  // modo transaction não suporta prepared statements — sem isso, inserts em lote falham).
  const client = postgres(process.env.DATABASE_URL!, {
    max: 3,
    prepare: false,
    idle_timeout: IDLE_SECONDS,
    max_lifetime: 5 * 60,
    connect_timeout: 10,
  });
  return drizzle(client, { schema });
}

// Lazy singleton: só conecta quando DATABASE_URL existe. Fora do MVP (Fase 4/5 sem
// Supabase configurado) o restante do app continua funcionando sem banco.
export function getDb() {
  if (!hasDatabase()) {
    throw new Error("DATABASE_URL não configurada");
  }
  // A Vercel congela a função entre visitas e os timers do driver param junto: o
  // socket pode morrer sem aviso e a próxima query esperar pra sempre. O relógio
  // continua andando, então depois de uma pausa abre um cliente novo. O antigo
  // não é encerrado aqui porque pode ter query em andamento (idle_timeout fecha).
  const now = Date.now();
  if (!cached || now - lastUsedAt > IDLE_SECONDS * 1000) {
    cached = createDb();
  }
  lastUsedAt = now;
  return cached;
}
