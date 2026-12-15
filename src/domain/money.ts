/**
 * Utilitarios monetarios baseados exclusivamente em centavos inteiros.
 * Evita erros de ponto flutuante em calculos financeiros criticos.
 */

export function toIntCents(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value);
}

export function nonNegativeCents(value: number): number {
  return Math.max(0, toIntCents(value));
}

/**
 * Converte string digitada pelo usuario (ex: "1.250,50" ou "1250.50") para centavos inteiros.
 */
export function parseBRLToCents(input: string): number {
  if (!input || typeof input !== 'string') return 0;
  const cleaned = input.replace(/[^\d,.-]/g, '').trim();
  if (!cleaned) return 0;

  let normalized = cleaned;
  if (cleaned.includes(',')) {
    // Formato pt-BR com virgula decimal: remove pontos de milhar e troca virgula por ponto
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // Formato pt-BR apenas com pontos de milhar sem centavos (ex: "1.200")
    normalized = cleaned.replace(/\./g, '');
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

/**
 * Converte valor decimal (em reais) para string simples de edicao em input (ex: 15000 -> "150,00")
 */
export function centsToInputBRL(cents: number): string {
  const safe = nonNegativeCents(cents);
  return (safe / 100).toFixed(2).replace('.', ',');
}

/**
 * Formata centavos inteiros para moeda brasileira (ex: 15000 -> "R$ 150,00")
 */
export function formatBRL(cents: number): string {
  const safe = toIntCents(cents);
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe / 100);
}

/**
 * Aplica percentual (em 0..100) sobre valor em centavos com arredondamento seguro.
 */
export function applyPercentOnCents(baseCents: number, percent: number): number {
  if (!Number.isFinite(baseCents) || !Number.isFinite(percent)) return 0;
  return Math.round((baseCents * percent) / 100);
}
