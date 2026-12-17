import React from 'react';
import {
  ArrowRightCircle,
  Briefcase,
  Building2,
  Calendar,
  Copy,
  Edit3,
  Layers,
  MapPin,
  Users,
  X,
} from 'lucide-react';
import { TravelPackageOverview } from '../../services/packageService';
import {
  isValidPackageImageSource,
  PACKAGE_CATEGORY_MAP,
  PACKAGE_COMPONENT_MAP,
  PACKAGE_STATUS_MAP,
} from '../../domain/packageEngine';
import { formatDateBR } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { AgencyOperationStatusLabel } from '../ui/Feedback';

interface PackageDetailModalProps {
  overview: TravelPackageOverview | null;
  onClose: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onSell: () => void;
  onOpenAgencySale: (operationId: string) => void;
}

export const PackageDetailModal: React.FC<PackageDetailModalProps> = ({
  overview,
  onClose,
  onEdit,
  onDuplicate,
  onSell,
  onOpenAgencySale,
}) => {
  if (!overview) return null;

  const { pkg, pricing, linkedSales } = overview;
  const catMeta = PACKAGE_CATEGORY_MAP[pkg.category] || PACKAGE_CATEGORY_MAP.outro;
  const statusMeta = PACKAGE_STATUS_MAP[pkg.status] || PACKAGE_STATUS_MAP.em_elaboracao;

  const coverUrl = isValidPackageImageSource(pkg.imageDataUrl)
    ? pkg.imageDataUrl
    : isValidPackageImageSource(pkg.imageUrl)
      ? pkg.imageUrl
      : '';

  const canSell = pkg.status !== 'arquivado' && pkg.status !== 'encerrado';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes do pacote ${pkg.title}`}
    >
      <div
        className="glass-modal rounded-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Banner Superior */}
        <div
          className={`relative min-h-[12rem] sm:min-h-[13rem] flex flex-col justify-end p-4 sm:p-5 pt-14 shrink-0 bg-gradient-to-br ${catMeta.gradientClass} overflow-hidden`}
        >
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={pkg.title}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <svg
              viewBox="0 0 800 220"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full opacity-25"
              aria-hidden="true"
            >
              <path
                d="M0 150 C 160 110, 320 190, 480 140 C 620 95, 720 145, 800 120 L800 220 L0 220 Z"
                fill="#38BDF8"
              />
              <path
                d="M0 175 C 200 140, 400 205, 620 165 C 710 148, 760 165, 800 155 L800 220 L0 220 Z"
                fill="#0284C7"
              />
            </svg>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/20" />

          <button
            type="button"
            onClick={onClose}
            className="absolute top-3.5 right-3.5 z-10 w-10 h-10 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-xl bg-slate-950/65 text-white hover:bg-slate-950/85 border border-white/15"
            aria-label="Fechar detalhes"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-mono font-semibold text-sky-200 bg-sky-500/20 border border-sky-400/30 px-2 py-0.5 rounded-md">
                  {pkg.code}
                </span>
                <span className="text-white bg-white/15 border border-white/20 px-2 py-0.5 rounded-md font-medium">
                  {catMeta.label}
                </span>
                <span className="text-white bg-slate-950/60 border border-white/15 px-2 py-0.5 rounded-md font-medium">
                  {statusMeta.label}
                </span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight break-words">
                {pkg.title}
              </h2>
              {pkg.subtitle && (
                <p className="text-xs text-slate-200 line-clamp-2">{pkg.subtitle}</p>
              )}
            </div>

            <div className="text-left sm:text-right shrink-0">
              <span className="text-[11px] text-slate-300 block">Valor de venda</span>
              <strong className="font-mono text-xl sm:text-2xl font-bold text-white tabular-nums">
                {formatBRL(pricing.effectiveSalePriceCents)}
              </strong>
              <span className="text-[11px] text-sky-200 block font-mono tabular-nums">
                {formatBRL(pricing.pricePerTravelerCents)} / viajante ({pkg.travelersBaseCount} base)
              </span>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 text-xs">
          {/* Metadados + Resumo Financeiro */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-sky-400" />
                Destino
              </span>
              <strong className="text-white block mt-1 truncate">{pkg.destination}</strong>
              {pkg.originCity && (
                <span className="text-[11px] text-slate-400">Saída: {pkg.originCity}</span>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-sky-400" />
                Duração e datas
              </span>
              <strong className="text-white block mt-1 font-mono">
                {pkg.durationDays}d / {pkg.nightsCount}n
              </strong>
              <span className="text-[11px] text-slate-400 block truncate">
                {pkg.startDate
                  ? `${formatDateBR(pkg.startDate)}${pkg.endDate ? ` → ${formatDateBR(pkg.endDate)}` : ''}`
                  : pkg.departurePeriodLabel || 'Datas flexíveis'}
              </span>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <Briefcase className="w-3 h-3 text-amber-400" />
                Custo total estimado
              </span>
              <strong className="font-mono text-white block mt-1 tabular-nums">
                {formatBRL(pricing.totalCostCents)}
              </strong>
              <span className="text-[11px] text-slate-400">
                {pkg.components.length} item(ns) + taxas
              </span>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <Users className="w-3 h-3 text-emerald-400" />
                Lucro e margem
              </span>
              <strong
                className={`font-mono block mt-1 tabular-nums ${
                  pricing.estimatedProfitCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {formatBRL(pricing.estimatedProfitCents)}
              </strong>
              <span className="text-[11px] text-slate-300 font-mono">
                {pricing.marginPercent}% margem · {pricing.markupPercent}% markup
              </span>
            </div>
          </div>

          {/* Composição */}
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              Composição do pacote e fornecedores
            </h3>

            {pkg.components.length === 0 ? (
              <p className="text-slate-400 py-2">Nenhum componente detalhado neste pacote.</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="occupancy-table">
                    <thead>
                      <tr>
                        <th>Tipo</th>
                        <th>Serviço</th>
                        <th>Fornecedor</th>
                        <th className="text-right">Qtd</th>
                        <th className="text-right">Unitário</th>
                        <th className="text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pkg.components.map((comp) => (
                        <tr key={comp.id}>
                          <td className="text-sky-300 font-medium">
                            {PACKAGE_COMPONENT_MAP[comp.type]?.label || comp.type}
                          </td>
                          <td className="text-white">{comp.title}</td>
                          <td>
                            <span className="inline-flex items-center gap-1 text-slate-200">
                              <Building2 className="w-3 h-3 text-slate-400" />
                              {comp.supplierName || 'A definir'}
                            </span>
                          </td>
                          <td className="text-right font-mono tabular-nums">{comp.quantity}</td>
                          <td className="text-right font-mono tabular-nums">
                            {formatBRL(comp.unitCostCents)}
                          </td>
                          <td className="text-right font-mono font-semibold text-white tabular-nums">
                            {formatBRL(comp.totalCostCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="occupancy-mobile-list">
                  {pkg.components.map((comp) => (
                    <div key={comp.id} className="occupancy-mobile-card space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[11px] text-sky-300 font-medium block">
                            {PACKAGE_COMPONENT_MAP[comp.type]?.label || comp.type}
                          </span>
                          <strong className="text-xs text-white block truncate">
                            {comp.title}
                          </strong>
                          <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 mt-0.5">
                            <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                            {comp.supplierName || 'A definir'}
                          </span>
                        </div>
                        <strong className="font-mono text-xs text-white tabular-nums shrink-0">
                          {formatBRL(comp.totalCostCents)}
                        </strong>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 pt-1.5 border-t border-white/10 tabular-nums">
                        <span>Qtd: {comp.quantity}</span>
                        <span>Unitário: {formatBRL(comp.unitCostCents)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {(pkg.additionalCostsCents > 0 || pkg.taxesFeesCents > 0) && (
              <div className="flex flex-wrap gap-4 pt-2 border-t border-white/10 text-[11px] text-slate-300">
                <span>
                  Custos adicionais:{' '}
                  <strong className="font-mono text-white">
                    {formatBRL(pkg.additionalCostsCents)}
                  </strong>
                </span>
                <span>
                  Taxas e impostos:{' '}
                  <strong className="font-mono text-white">
                    {formatBRL(pkg.taxesFeesCents)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {/* Condições */}
          {(pkg.inclusions || pkg.exclusions || pkg.paymentConditions || pkg.cancellationConditions || pkg.notes) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pkg.inclusions && (
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 space-y-1">
                  <span className="text-[11px] font-semibold text-emerald-300 block">
                    Itens inclusos
                  </span>
                  <p className="text-slate-200 whitespace-pre-line leading-relaxed">
                    {pkg.inclusions}
                  </p>
                </div>
              )}
              {pkg.exclusions && (
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 space-y-1">
                  <span className="text-[11px] font-semibold text-amber-300 block">
                    Não incluso
                  </span>
                  <p className="text-slate-200 whitespace-pre-line leading-relaxed">
                    {pkg.exclusions}
                  </p>
                </div>
              )}
              {pkg.paymentConditions && (
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 space-y-1">
                  <span className="text-[11px] font-semibold text-sky-300 block">
                    Condições de pagamento
                  </span>
                  <p className="text-slate-200">{pkg.paymentConditions}</p>
                </div>
              )}
              {pkg.cancellationConditions && (
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 space-y-1">
                  <span className="text-[11px] font-semibold text-slate-300 block">
                    Política de cancelamento
                  </span>
                  <p className="text-slate-200">{pkg.cancellationConditions}</p>
                </div>
              )}
            </div>
          )}

          {/* Vendas geradas na Agência */}
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Vendas geradas na Agência ({linkedSales.length})
              </h3>
              <span className="text-[11px] text-slate-400">
                Total vendido: <strong className="font-mono text-white">{formatBRL(overview.linkedSoldTotalCents)}</strong>
              </span>
            </div>

            {linkedSales.length === 0 ? (
              <p className="text-slate-400">
                Nenhuma venda gerada a partir deste pacote ainda. Clique em "Vender na Agência" para registrar o primeiro cliente.
              </p>
            ) : (
              <div className="space-y-2">
                {linkedSales.map((sale) => (
                  <button
                    key={sale.operation.id}
                    type="button"
                    onClick={() => onOpenAgencySale(sale.operation.id)}
                    className="w-full text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-white block truncate">
                        {sale.operation.code} · {sale.operation.clientName}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        Venda: {formatBRL(sale.effectiveSaleValueCents)} · Recebido:{' '}
                        {formatBRL(sale.clientNetReceivedCents)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <AgencyOperationStatusLabel
                        status={sale.operation.status}
                        productType={sale.operation.productType}
                      />
                      <span className="text-sky-300 font-medium text-[11px]">
                        Abrir na Agência →
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0 bg-slate-950/40">
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onEdit}
              className="odyssey-btn-outline h-9 px-3.5 text-xs flex-1 sm:flex-none"
            >
              <Edit3 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              Editar pacote
            </button>
            <button
              type="button"
              onClick={onDuplicate}
              className="odyssey-btn-outline h-9 px-3.5 text-xs flex-1 sm:flex-none"
            >
              <Copy className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              Duplicar
            </button>
          </div>

          <button
            type="button"
            disabled={!canSell}
            onClick={onSell}
            className="odyssey-btn-primary w-full sm:w-auto h-10 sm:h-9 px-4 text-xs disabled:opacity-45"
            title={
              canSell
                ? 'Converter este pacote em uma venda real na Agência'
                : 'Pacote encerrado ou arquivado'
            }
          >
            <ArrowRightCircle className="w-4 h-4 shrink-0" />
            Vender / Gerar venda na Agência
          </button>
        </div>
      </div>
    </div>
  );
};
