import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowRightCircle,
  Briefcase,
  Calendar,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  PackageCategory,
  TravelPackage,
  TravelPackageStatus,
} from '../types/domain';
import {
  defaultPackageService,
  TravelPackageOverview,
} from '../services/packageService';
import {
  isValidPackageImageSource,
  PACKAGE_CATEGORIES,
  PACKAGE_CATEGORY_MAP,
  PACKAGE_STATUS_MAP,
  PACKAGE_STATUSES,
} from '../domain/packageEngine';
import { formatDateBR } from '../domain/dates';
import { formatBRL } from '../domain/money';
import { useToast } from '../components/ui/Feedback';
import { PackageFormModal } from '../components/packages/PackageFormModal';
import { PackageDetailModal } from '../components/packages/PackageDetailModal';
import { PackageSellModal } from '../components/packages/PackageSellModal';

interface PackagesPageProps {
  refreshToken: number;
  createSignal?: number;
  initialPackageId?: string | null;
  onClearInitialPackage?: () => void;
  onOpenAgencyOperation: (operationId: string) => void;
  onDataChanged: () => void;
}

function getStatusBadgeClasses(status: TravelPackageStatus): string {
  switch (status) {
    case 'disponivel':
      return 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200';
    case 'divulgacao_suspensa':
      return 'bg-amber-500/15 border-amber-400/30 text-amber-200';
    case 'esgotado':
      return 'bg-red-500/15 border-red-400/30 text-red-200';
    case 'encerrado':
      return 'bg-sky-500/15 border-sky-400/30 text-sky-200';
    case 'arquivado':
      return 'bg-slate-500/20 border-slate-400/30 text-slate-300';
    default:
      return 'bg-white/10 border-white/20 text-slate-200';
  }
}

export const PackagesPage: React.FC<PackagesPageProps> = ({
  refreshToken,
  createSignal = 0,
  initialPackageId,
  onClearInitialPackage,
  onOpenAgencyOperation,
  onDataChanged,
}) => {
  const { showToast } = useToast();

  const [items, setItems] = useState<TravelPackageOverview[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'todas' | PackageCategory>('todas');
  const [statusFilter, setStatusFilter] = useState<'todos' | TravelPackageStatus>('todos');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState<TravelPackage | null>(null);
  const [detailPackageId, setDetailPackageId] = useState<string | null>(null);
  const [sellPackageId, setSellPackageId] = useState<string | null>(null);

  const lastCreateSignalRef = useRef(createSignal);
  useEffect(() => {
    if (createSignal !== lastCreateSignalRef.current) {
      lastCreateSignalRef.current = createSignal;
      setEditingPackage(null);
      setFormOpen(true);
    }
  }, [createSignal]);

  useEffect(() => {
    if (initialPackageId) {
      setDetailPackageId(initialPackageId);
      onClearInitialPackage?.();
    }
  }, [initialPackageId, onClearInitialPackage]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    defaultPackageService
      .listPackages({ includeArchived: true })
      .then((list) => {
        if (active) {
          setItems(list);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setItems([]);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshToken]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(({ pkg }) => {
      if (!showArchived && statusFilter !== 'arquivado' && pkg.status === 'arquivado') {
        return false;
      }
      if (categoryFilter !== 'todas' && pkg.category !== categoryFilter) return false;
      if (statusFilter !== 'todos' && pkg.status !== statusFilter) return false;
      if (periodStart && pkg.endDate && pkg.endDate < periodStart) return false;
      if (periodEnd && pkg.startDate && pkg.startDate > periodEnd) return false;
      if (q) {
        const hay = [
          pkg.code,
          pkg.title,
          pkg.subtitle,
          pkg.destination,
          pkg.originCity,
          pkg.departurePeriodLabel,
          ...pkg.components.map((c) => `${c.title} ${c.supplierName}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, categoryFilter, statusFilter, periodStart, periodEnd, showArchived]);

  const kpis = useMemo(() => {
    const nonArchived = items.filter((i) => i.pkg.status !== 'arquivado');
    const availableCount = nonArchived.filter((i) => i.pkg.status === 'disponivel').length;
    const draftCount = nonArchived.filter((i) => i.pkg.status === 'em_elaboracao').length;
    const totalSalesCount = items.reduce((s, i) => s + i.linkedSalesCount, 0);
    const totalSoldCents = items.reduce((s, i) => s + i.linkedSoldTotalCents, 0);
    const avgMargin =
      nonArchived.length > 0
        ? (
            nonArchived.reduce((s, i) => s + i.pricing.marginPercent, 0) /
            nonArchived.length
          ).toFixed(1)
        : '0.0';

    return {
      totalActive: nonArchived.length,
      availableCount,
      draftCount,
      totalSalesCount,
      totalSoldCents,
      avgMargin,
    };
  }, [items]);

  const detailOverview = useMemo(
    () => items.find((i) => i.pkg.id === detailPackageId) ?? null,
    [items, detailPackageId]
  );

  const sellOverview = useMemo(
    () => items.find((i) => i.pkg.id === sellPackageId) ?? null,
    [items, sellPackageId]
  );

  const hasFilters = Boolean(
    search.trim() ||
      categoryFilter !== 'todas' ||
      statusFilter !== 'todos' ||
      periodStart ||
      periodEnd ||
      showArchived
  );

  const handleDuplicate = async (pkgId: string) => {
    const res = await defaultPackageService.duplicatePackage(pkgId);
    if (res.error || !res.pkg) {
      showToast('error', 'Erro ao duplicar', res.error || 'Tente novamente.');
      return;
    }
    showToast('success', 'Pacote duplicado', `${res.pkg.code} criado em elaboração.`);
    onDataChanged();
  };

  const handleToggleArchive = async (pkg: TravelPackage) => {
    const nextStatus: TravelPackageStatus =
      pkg.status === 'arquivado' ? 'disponivel' : 'arquivado';
    const res = await defaultPackageService.changePackageStatus(pkg.id, nextStatus);
    if (res.error) {
      showToast('error', 'Erro ao atualizar status', res.error);
      return;
    }
    showToast(
      'info',
      nextStatus === 'arquivado' ? 'Pacote arquivado' : 'Pacote reativado',
      pkg.title
    );
    onDataChanged();
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <section className="welcome-row">
        <div>
          <div className="eyebrow">
            <Briefcase className="w-3.5 h-3.5" />
            <span>Catálogo comercial e precificação</span>
          </div>
          <h1>
            <span>Pacotes</span>
          </h1>
          <p>
            Monte pacotes turísticos com fornecedores, calcule custos e margens e converta em vendas na Agência.
          </p>
        </div>

        <div className="welcome-actions">
          <button
            type="button"
            onClick={() => {
              setEditingPackage(null);
              setFormOpen(true);
            }}
            className="odyssey-btn-primary h-10 px-4 text-xs shrink-0"
          >
            <Plus className="w-4 h-4" />
            Novo pacote
          </button>
        </div>
      </section>

      {/* Indicadores */}
      <section className="metrics" aria-label="Indicadores do catálogo de pacotes">
        <div className="metric">
          <div className="metric-label">
            <span>Catálogo ativo</span>
            <Briefcase />
          </div>
          <div className="metric-value tabular-nums">{kpis.totalActive}</div>
          <div className="metric-caption">{kpis.draftCount} em elaboração</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Disponíveis</span>
            <CheckCircle2 />
          </div>
          <div className="metric-value positive tabular-nums">{kpis.availableCount}</div>
          <div className="metric-caption">Prontos para venda</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Margem média</span>
            <TrendingUp />
          </div>
          <div className="metric-value tabular-nums">{kpis.avgMargin}%</div>
          <div className="metric-caption">Sobre preço de venda</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Vendas geradas</span>
            <Users />
          </div>
          <div className="metric-value tabular-nums">{kpis.totalSalesCount}</div>
          <div className="metric-caption">Integrado à Agência</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Volume vendido</span>
            <ArrowRightCircle />
          </div>
          <div className="metric-value money-value positive tabular-nums">
            {formatBRL(kpis.totalSoldCents)}
          </div>
          <div className="metric-caption">Convertido de pacotes</div>
        </div>
      </section>

      {/* Barra de Busca e Filtros */}
      <section className="content-band space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5">
          <div className="relative xl:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, código, destino ou fornecedor..."
              className="odyssey-input pl-10"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'todas' | PackageCategory)}
            className="odyssey-select"
            aria-label="Filtrar por categoria"
          >
            <option value="todas">Todas as categorias</option>
            {PACKAGE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'todos' | TravelPackageStatus)
            }
            className="odyssey-select"
            aria-label="Filtrar por situação"
          >
            <option value="todos">Todas situações</option>
            {PACKAGE_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded border-white/20 bg-slate-900 text-sky-500"
              />
              Mostrar arquivados
            </label>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-white/10 text-xs text-slate-400">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center w-full sm:w-auto">
            <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
              <span>Período de:</span>
              <input
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className="odyssey-input w-full sm:w-auto font-mono px-2.5"
                aria-label="Período início"
              />
            </label>
            <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
              <span>até:</span>
              <input
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                className="odyssey-input w-full sm:w-auto font-mono px-2.5"
                aria-label="Período fim"
              />
            </label>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('todas');
                setStatusFilter('todos');
                setPeriodStart('');
                setPeriodEnd('');
                setShowArchived(false);
              }}
              className="odyssey-btn-outline h-8 px-3 text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpar filtros
            </button>
          )}
        </div>
      </section>

      {/* Grid de Cartões Modernos */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 animate-pulse">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="glass-panel h-80 rounded-2xl" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="content-band">
          <div className="empty-state">
            <Briefcase className="w-10 h-10" />
            <h3>
              {items.length === 0
                ? 'Nenhum pacote cadastrado no catálogo'
                : 'Nenhum pacote encontrado com os filtros atuais'}
            </h3>
            <p>
              {items.length === 0
                ? 'Crie o primeiro pacote turístico com componentes, fornecedores e calculadora de margem para vender com agilidade pela Agência.'
                : 'Ajuste os filtros de categoria, situação ou período para visualizar os demais pacotes.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingPackage(null);
                setFormOpen(true);
              }}
              className="odyssey-btn-primary h-9 px-4 text-xs mt-2"
            >
              <Plus className="w-4 h-4" />
              Novo pacote
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredItems.map((overview) => {
            const { pkg, pricing, linkedSalesCount } = overview;
            const catMeta = PACKAGE_CATEGORY_MAP[pkg.category] || PACKAGE_CATEGORY_MAP.outro;
            const statusMeta =
              PACKAGE_STATUS_MAP[pkg.status] || PACKAGE_STATUS_MAP.em_elaboracao;

            const coverUrl = isValidPackageImageSource(pkg.imageDataUrl)
              ? pkg.imageDataUrl
              : isValidPackageImageSource(pkg.imageUrl)
                ? pkg.imageUrl
                : '';

            const canSell = pkg.status !== 'arquivado' && pkg.status !== 'encerrado';

            return (
              <article
                key={pkg.id}
                className="glass-panel rounded-2xl overflow-hidden flex flex-col justify-between group border border-white/10 hover:border-sky-400/35 transition-all"
              >
                {/* Capa Azul Oceânico + Tipografia Branca Nítida */}
                <div>
                  <div
                    onClick={() => setDetailPackageId(pkg.id)}
                    className={`relative h-44 cursor-pointer bg-gradient-to-br ${catMeta.gradientClass} overflow-hidden`}
                  >
                    {coverUrl ? (
                      <img
                        src={coverUrl}
                        alt={pkg.title}
                        className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <svg
                        viewBox="0 0 400 180"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full opacity-30"
                        aria-hidden="true"
                      >
                        <circle cx="340" cy="36" r="52" fill="#38BDF8" fillOpacity="0.22" />
                        <path
                          d="M0 128 C 90 96, 185 155, 285 118 C 340 98, 375 115, 400 105 L400 180 L0 180 Z"
                          fill="#0EA5E9"
                          fillOpacity="0.35"
                        />
                        <path
                          d="M0 148 C 110 120, 230 172, 400 132 L400 180 L0 180 Z"
                          fill="#0369A1"
                          fillOpacity="0.55"
                        />
                      </svg>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/45 to-slate-950/20" />

                    {/* Topo do Card: Categoria + Status */}
                    <div className="relative z-10 flex items-center justify-between gap-2 p-3.5">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-sky-500/25 border border-sky-300/35 text-white backdrop-blur-sm">
                        {catMeta.shortLabel}
                      </span>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold border backdrop-blur-sm ${getStatusBadgeClasses(
                          pkg.status
                        )}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>

                    {/* Base da Capa: Destino + Título */}
                    <div className="absolute bottom-3 left-3.5 right-3.5 z-10 space-y-1">
                      <p className="text-[11px] text-sky-200 font-medium flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{pkg.destination}</span>
                        <span className="text-white/50">·</span>
                        <span className="font-mono text-white/85">{pkg.code}</span>
                      </p>
                      <h3 className="font-display text-base font-bold text-white leading-snug line-clamp-2 group-hover:text-sky-200 transition-colors">
                        {pkg.title}
                      </h3>
                    </div>
                  </div>

                  {/* Corpo do Card */}
                  <div className="p-4 space-y-3.5">
                    {pkg.subtitle && (
                      <p className="text-xs text-slate-300 line-clamp-2">{pkg.subtitle}</p>
                    )}

                    {/* Duração / Período / Itens */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Calendar className="w-3.5 h-3.5 text-sky-400" />
                        {pkg.durationDays}d / {pkg.nightsCount}n
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="truncate">
                        {pkg.startDate
                          ? formatDateBR(pkg.startDate)
                          : pkg.departurePeriodLabel || 'Sob consulta'}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span>{pkg.components.length} componente(s)</span>
                    </div>

                    {/* Bloco Financeiro do Pacote */}
                    <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/10 bg-slate-950/45 p-3 text-xs">
                      <div>
                        <span className="text-[10.5px] text-slate-400 block">
                          Venda ({pkg.travelersBaseCount} pax)
                        </span>
                        <strong className="font-mono text-base font-bold text-white tabular-nums">
                          {formatBRL(pricing.effectiveSalePriceCents)}
                        </strong>
                        <span className="text-[10.5px] text-sky-300 font-mono block tabular-nums">
                          {formatBRL(pricing.pricePerTravelerCents)} / pax
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10.5px] text-slate-400 block">
                          Custo: {formatBRL(pricing.totalCostCents)}
                        </span>
                        <strong
                          className={`font-mono text-sm font-semibold block tabular-nums ${
                            pricing.estimatedProfitCents >= 0
                              ? 'text-emerald-400'
                              : 'text-red-400'
                          }`}
                        >
                          +{formatBRL(pricing.estimatedProfitCents)}
                        </strong>
                        <span className="text-[10.5px] text-slate-300 font-mono tabular-nums">
                          Margem {pricing.marginPercent}%
                        </span>
                      </div>
                    </div>

                    {/* Histórico vinculado */}
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        Vendas na Agência:{' '}
                        <strong className="text-white font-mono">{linkedSalesCount}</strong>
                      </span>
                      {pkg.paymentConditions && (
                        <span className="truncate max-w-[170px]" title={pkg.paymentConditions}>
                          {pkg.paymentConditions}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Rodapé de Ações */}
                <div className="px-4 py-3 border-t border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDetailPackageId(pkg.id)}
                      className="h-8 px-2.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-[11px] text-slate-200 inline-flex items-center gap-1"
                      title="Ver detalhes completos"
                    >
                      <Eye className="w-3.5 h-3.5 text-sky-400" />
                      Detalhes
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPackage(pkg);
                        setFormOpen(true);
                      }}
                      className="h-8 w-8 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-slate-300 hover:text-white inline-flex items-center justify-center"
                      title="Editar pacote"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(pkg.id)}
                      className="h-8 w-8 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-slate-300 hover:text-white inline-flex items-center justify-center"
                      title="Duplicar pacote"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleArchive(pkg)}
                      className="h-8 w-8 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-slate-300 hover:text-amber-300 inline-flex items-center justify-center"
                      title={
                        pkg.status === 'arquivado' ? 'Reativar pacote' : 'Arquivar pacote'
                      }
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!canSell}
                    onClick={() => setSellPackageId(pkg.id)}
                    className="odyssey-btn-primary h-8 px-3 text-[11px] disabled:opacity-45"
                  >
                    <ArrowRightCircle className="w-3.5 h-3.5" />
                    Vender na Agência
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modais */}
      <PackageFormModal
        open={formOpen}
        editingPackage={editingPackage}
        onClose={() => {
          setFormOpen(false);
          setEditingPackage(null);
        }}
        onSaved={() => {
          setFormOpen(false);
          setEditingPackage(null);
        }}
        onDataChanged={onDataChanged}
      />

      <PackageDetailModal
        overview={detailOverview}
        onClose={() => setDetailPackageId(null)}
        onEdit={() => {
          if (!detailOverview) return;
          const target = detailOverview.pkg;
          setDetailPackageId(null);
          setEditingPackage(target);
          setFormOpen(true);
        }}
        onDuplicate={async () => {
          if (!detailOverview) return;
          await handleDuplicate(detailOverview.pkg.id);
        }}
        onSell={() => {
          if (!detailOverview) return;
          const id = detailOverview.pkg.id;
          setDetailPackageId(null);
          setSellPackageId(id);
        }}
        onOpenAgencySale={(opId) => {
          setDetailPackageId(null);
          onOpenAgencyOperation(opId);
        }}
      />

      <PackageSellModal
        overview={sellOverview}
        onClose={() => setSellPackageId(null)}
        onSold={(op, openInAgency) => {
          setSellPackageId(null);
          if (openInAgency) {
            onOpenAgencyOperation(op.id);
          }
        }}
        onDataChanged={onDataChanged}
      />
    </div>
  );
};
