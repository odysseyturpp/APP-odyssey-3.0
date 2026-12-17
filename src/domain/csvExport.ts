import {
  ConsolidatedFinanceReport,
  MANUAL_PAYMENT_METHOD_LABELS,
} from './financeEngine';
import { AGENCY_PAYMENT_METHOD_LABELS } from './agencyEngine';
import { formatDateBR } from './dates';
import { formatBRL } from './money';
import { formatCPF, maskCPF } from './rules';
import { DirectPassengerSummary } from '../types/domain';

function sanitizeCsvCell(raw: string | number | undefined | null): string {
  const str = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\t@]/.test(str) ? `'${str}` : str;
  if (safe.includes(';') || safe.includes('"') || safe.includes(',')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | undefined | null>>
): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(';');
  const bodyLines = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(';'));
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function slugifyFilename(value: string): string {
  return (value || 'exportacao')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'exportacao';
}

export function buildWhatsAppUrl(
  rawPhone: string | undefined | null,
  prefilledMessage?: string
): string | null {
  const digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const international = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  if (prefilledMessage && prefilledMessage.trim()) {
    return `https://wa.me/${international}?text=${encodeURIComponent(prefilledMessage.trim())}`;
  }
  return `https://wa.me/${international}`;
}

const DIRECT_PAYMENT_STATUS_TEXT: Record<DirectPassengerSummary['paymentStatus'], string> = {
  pagamento_completo: 'Pagamento completo',
  pagamento_parcial: 'Pagamento parcial',
  nao_pagou: 'Não pagou',
  bloqueio_liberado: 'Bloqueio liberado',
  cancelado: 'Cancelado',
  devolucao_pendente: 'Devolução pendente',
};

const DIRECT_BLOCK_STATUS_TEXT: Record<string, string> = {
  ativo: 'Bloqueio ativo',
  liberado: 'Bloqueio liberado',
  cancelado: 'Cancelado',
};

export function buildDirectPassengersCsv(
  excursionName: string,
  summaries: DirectPassengerSummary[],
  options?: { includeUnmaskedCpf?: boolean }
): string {
  const sorted = [...summaries].sort((a, b) => {
    const numA = Number(a.passenger.seatNumber);
    const numB = Number(b.passenger.seatNumber);
    if (Number.isFinite(numA) && Number.isFinite(numB)) return numA - numB;
    return a.passenger.seatNumber.localeCompare(b.passenger.seatNumber, 'pt-BR');
  });

  const headers = [
    'Excursão',
    'Poltrona',
    'Passageiro',
    'CPF',
    'WhatsApp',
    'Criança de Colo',
    'Valor Cobrado',
    'Total Pago',
    'Saldo Pendente',
    'Situação Pagamento',
    'Situação Bloqueio',
    'Observações',
  ];

  const includeUnmasked = Boolean(options?.includeUnmaskedCpf);

  const rows = sorted.map((s) => {
    const p = s.passenger;
    return [
      excursionName,
      p.seatNumber || '—',
      p.fullName,
      p.cpf ? (includeUnmasked ? formatCPF(p.cpf) : maskCPF(p.cpf)) : '',
      p.whatsapp || '',
      p.hasLapChild ? p.lapChildName || 'Sim' : 'Não',
      formatBRL(s.chargedCents),
      formatBRL(s.netReceivedCents),
      s.pendingRefundCents > 0
        ? `Estornar ${formatBRL(s.pendingRefundCents)}`
        : formatBRL(s.pendingBalanceCents),
      DIRECT_PAYMENT_STATUS_TEXT[s.paymentStatus] || s.paymentStatus,
      DIRECT_BLOCK_STATUS_TEXT[p.blockStatus] || p.blockStatus,
      p.notes || '',
    ];
  });

  return buildCsvContent(headers, rows);
}

function resolveMethodLabel(method: string): string {
  return (
    AGENCY_PAYMENT_METHOD_LABELS[method as keyof typeof AGENCY_PAYMENT_METHOD_LABELS] ||
    MANUAL_PAYMENT_METHOD_LABELS[method] ||
    method
  );
}

export function buildFinanceCsv(
  subView: 'overview' | 'revenues' | 'expenses' | 'receivables' | 'payables',
  report: ConsolidatedFinanceReport
): string {
  if (subView === 'revenues') {
    const headers = [
      'Data',
      'Origem',
      'Descrição',
      'Contraparte',
      'Categoria',
      'Forma',
      'Valor Líquido',
    ];
    const rows = report.revenues.map((r) => [
      formatDateBR(r.date),
      r.originLabel,
      r.description,
      r.counterpartyName,
      r.category,
      resolveMethodLabel(r.method),
      formatBRL(r.netCashCents),
    ]);
    return buildCsvContent(headers, rows);
  }

  if (subView === 'expenses') {
    const headers = [
      'Data',
      'Origem',
      'Descrição',
      'Fornecedor / Contraparte',
      'Categoria',
      'Forma',
      'Valor Pago',
    ];
    const rows = report.expenses.map((e) => [
      formatDateBR(e.date),
      e.originLabel,
      e.description,
      e.counterpartyName,
      e.category,
      resolveMethodLabel(e.method),
      formatBRL(e.netCashCents),
    ]);
    return buildCsvContent(headers, rows);
  }

  if (subView === 'receivables') {
    const headers = [
      'Vencimento',
      'Origem',
      'Título',
      'Cliente',
      'Valor Contratado',
      'Recebido',
      'Saldo a Receber',
      'Atraso',
    ];
    const rows = report.receivables.map((r) => [
      r.dueDate ? formatDateBR(r.dueDate) : 'Sem vencimento',
      r.originLabel,
      r.title,
      r.counterpartyName,
      formatBRL(r.totalCents),
      formatBRL(r.receivedCents),
      formatBRL(r.pendingCents),
      r.isOverdue ? 'Em atraso' : 'No prazo',
    ]);
    return buildCsvContent(headers, rows);
  }

  if (subView === 'payables') {
    const headers = [
      'Vencimento',
      'Origem',
      'Título',
      'Fornecedor / Contraparte',
      'Valor Contratado',
      'Pago',
      'Saldo a Pagar',
      'Situação',
    ];
    const rows = report.payables.map((p) => [
      p.dueDate ? formatDateBR(p.dueDate) : 'Sem vencimento',
      p.originLabel,
      p.title,
      p.counterpartyName,
      formatBRL(p.totalCents),
      formatBRL(p.paidCents),
      formatBRL(p.pendingCents),
      p.payableKind === 'devolucao_cliente'
        ? 'Devolução pendente'
        : p.isOverdue
          ? 'Vencida'
          : 'Em aberto',
    ]);
    return buildCsvContent(headers, rows);
  }

  // Visão geral: consolida todas as movimentações de caixa (entradas e saídas)
  const headers = [
    'Tipo',
    'Data',
    'Origem',
    'Descrição',
    'Contraparte',
    'Categoria',
    'Forma',
    'Valor',
  ];
  const entries = [
    ...report.revenues.map((r) => ({
      kind: 'Receita',
      date: r.date,
      origin: r.originLabel,
      desc: r.description,
      cp: r.counterpartyName,
      cat: r.category,
      method: resolveMethodLabel(r.method),
      val: formatBRL(r.netCashCents),
    })),
    ...report.expenses.map((e) => ({
      kind: 'Despesa',
      date: e.date,
      origin: e.originLabel,
      desc: e.description,
      cp: e.counterpartyName,
      cat: e.category,
      method: resolveMethodLabel(e.method),
      val: `-${formatBRL(e.netCashCents)}`,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return buildCsvContent(
    headers,
    entries.map((item) => [
      item.kind,
      formatDateBR(item.date),
      item.origin,
      item.desc,
      item.cp,
      item.cat,
      item.method,
      item.val,
    ])
  );
}
