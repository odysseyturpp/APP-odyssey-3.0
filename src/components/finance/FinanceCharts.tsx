import React from 'react';
import { BarChart3, PieChart, TrendingUp } from 'lucide-react';
import { ConsolidatedFinanceReport } from '../../domain/financeEngine';
import { formatBRL } from '../../domain/money';

interface FinanceChartsProps {
  report: ConsolidatedFinanceReport;
}

export const FinanceCharts: React.FC<FinanceChartsProps> = ({ report }) => {
  const { monthlySeries, moduleResults, revenuesByCategory, expensesByCategory } =
    report.charts;
  const { totalReceivableCents, totalPayableCents } = report.kpis;

  const maxMonthlyVal = Math.max(
    1,
    ...monthlySeries.flatMap((p) => [p.receivedCents, p.paidCents])
  );

  // Escala do gráfico de linha do caixa acumulado
  const cashValues = monthlySeries.map((p) => p.cumulativeCashCents);
  const minCash = cashValues.length > 0 ? Math.min(0, ...cashValues) : 0;
  const maxCash = cashValues.length > 0 ? Math.max(1, ...cashValues) : 1;
  const cashSpan = Math.max(1, maxCash - minCash);

  const totalOpenVolume = totalReceivableCents + totalPayableCents;
  const receivableRatio =
    totalOpenVolume > 0 ? Math.round((totalReceivableCents / totalOpenVolume) * 100) : 0;
  const payableRatio = totalOpenVolume > 0 ? 100 - receivableRatio : 0;

  const maxRevCat = Math.max(1, ...revenuesByCategory.map((c) => c.amountCents));
  const maxExpCat = Math.max(1, ...expensesByCategory.map((c) => c.amountCents));

  return (
    <div className="space-y-5">
      {/* Linha 1: Receitas x Despesas + Evolução do Caixa */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="content-band space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-400" />
                Receitas x Despesas por mês
              </h3>
              <p className="text-[11px] text-slate-400">
                Movimentações reais registradas no período filtrado
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
                Receitas
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-400" />
                Despesas
              </span>
            </div>
          </div>

          {monthlySeries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Nenhuma movimentação financeira registrada neste filtro para gerar o comparativo mensal.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-end gap-3 h-44 pt-4 pb-1 px-1 overflow-x-auto">
                {monthlySeries.slice(-8).map((point) => {
                  const recHeight = Math.max(
                    point.receivedCents > 0 ? 6 : 0,
                    Math.round((point.receivedCents / maxMonthlyVal) * 100)
                  );
                  const payHeight = Math.max(
                    point.paidCents > 0 ? 6 : 0,
                    Math.round((point.paidCents / maxMonthlyVal) * 100)
                  );
                  return (
                    <div
                      key={point.monthKey}
                      className="flex-1 min-w-[54px] flex flex-col items-center gap-1.5 h-full justify-end"
                    >
                      <div className="flex items-end gap-1.5 w-full justify-center h-32">
                        <div
                          className="w-4 sm:w-5 rounded-t bg-emerald-400/90 transition-all"
                          style={{ height: `${recHeight}%` }}
                          title={`Recebido em ${point.label}: ${formatBRL(point.receivedCents)}`}
                        />
                        <div
                          className="w-4 sm:w-5 rounded-t bg-rose-400/85 transition-all"
                          style={{ height: `${payHeight}%` }}
                          title={`Pago em ${point.label}: ${formatBRL(point.paidCents)}`}
                        />
                      </div>
                      <span className="text-[10.5px] font-mono text-slate-300">
                        {point.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px]">
                {monthlySeries.slice(-3).map((point) => (
                  <div
                    key={point.monthKey}
                    className="rounded-lg bg-white/[0.03] px-2.5 py-1.5 border border-white/5"
                  >
                    <span className="text-slate-400 font-mono block">{point.label}</span>
                    <span className="text-emerald-400 font-mono block tabular-nums">
                      +{formatBRL(point.receivedCents)}
                    </span>
                    <span className="text-rose-300 font-mono block tabular-nums">
                      -{formatBRL(point.paidCents)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="content-band space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-sky-400" />
                Evolução do saldo acumulado em caixa
              </h3>
              <p className="text-[11px] text-slate-400">
                Acumulado líquido de entradas menos saídas ao longo dos meses
              </p>
            </div>
            <strong
              className={`font-mono text-sm tabular-nums ${
                report.kpis.cashBalanceCents >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatBRL(report.kpis.cashBalanceCents)}
            </strong>
          </div>

          {monthlySeries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Sem histórico de movimentações para traçar a curva do caixa.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-44 w-full">
                <svg
                  viewBox="0 0 420 150"
                  className="w-full h-full overflow-visible"
                  role="img"
                  aria-label="Evolução do caixa acumulado"
                >
                  {/* Linha zero */}
                  {(() => {
                    const zeroY = 130 - ((0 - minCash) / cashSpan) * 110;
                    const pts = monthlySeries.slice(-10);
                    const coords = pts.map((p, idx) => {
                      const x =
                        pts.length === 1
                          ? 210
                          : 24 + (idx / (pts.length - 1)) * 372;
                      const y =
                        130 - ((p.cumulativeCashCents - minCash) / cashSpan) * 110;
                      return { x, y, point: p };
                    });
                    const polyPoints = coords.map((c) => `${c.x},${c.y}`).join(' ');

                    return (
                      <>
                        <line
                          x1="16"
                          y1={zeroY}
                          x2="404"
                          y2={zeroY}
                          stroke="rgba(148, 163, 184, 0.25)"
                          strokeDasharray="4 4"
                        />
                        {coords.length > 1 && (
                          <polyline
                            fill="none"
                            stroke="#38BDF8"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={polyPoints}
                          />
                        )}
                        {coords.map((c) => (
                          <g key={c.point.monthKey}>
                            <circle
                              cx={c.x}
                              cy={c.y}
                              r="4.5"
                              fill={
                                c.point.cumulativeCashCents >= 0 ? '#34D399' : '#FB7185'
                              }
                              stroke="#0F172A"
                              strokeWidth="1.5"
                            >
                              <title>
                                {c.point.label}: {formatBRL(c.point.cumulativeCashCents)}
                              </title>
                            </circle>
                            <text
                              x={c.x}
                              y="146"
                              textAnchor="middle"
                              fill="#94A3B8"
                              fontSize="9.5"
                              fontFamily="monospace"
                            >
                              {c.point.label}
                            </text>
                          </g>
                        ))}
                      </>
                    );
                  })()}
                </svg>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-2 border-t border-white/10">
                <span>
                  Contas a receber:{' '}
                  <strong className="font-mono text-amber-300">
                    {formatBRL(totalReceivableCents)}
                  </strong>
                </span>
                <span>
                  Contas a pagar:{' '}
                  <strong className="font-mono text-rose-300">
                    {formatBRL(totalPayableCents)}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Linha 2: Resultado por Módulo + Contas a Receber vs Pagar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="content-band space-y-3.5">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <PieChart className="w-4 h-4 text-sky-400" />
            Resultado por origem
          </h3>
          <div className="space-y-3 text-xs">
            {moduleResults.map((mod) => (
              <div
                key={mod.origin}
                className="rounded-xl border border-white/10 bg-white/[0.025] p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">{mod.label}</span>
                  <strong
                    className={`font-mono tabular-nums ${
                      mod.estimatedResultCents >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatBRL(mod.estimatedResultCents)}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                  <span>Rec: {formatBRL(mod.receivedCents)}</span>
                  <span>Pago: {formatBRL(mod.paidCents)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="content-band space-y-3.5">
          <h3 className="text-sm font-semibold text-white">Receitas por categoria</h3>
          {revenuesByCategory.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Nenhuma entrada registrada neste período.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {revenuesByCategory.slice(0, 6).map((item) => {
                const pct = Math.max(4, Math.round((item.amountCents / maxRevCat) * 100));
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-200 truncate">{item.category}</span>
                      <span className="font-mono text-emerald-400 font-semibold tabular-nums shrink-0">
                        {formatBRL(item.amountCents)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="content-band space-y-3.5">
          <h3 className="text-sm font-semibold text-white">
            Despesas por categoria & Pendentes
          </h3>
          {expensesByCategory.length === 0 ? (
            <p className="text-xs text-slate-400 py-3 text-center">
              Nenhuma saída registrada neste período.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {expensesByCategory.slice(0, 4).map((item) => {
                const pct = Math.max(4, Math.round((item.amountCents / maxExpCat) * 100));
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-200 truncate">{item.category}</span>
                      <span className="font-mono text-rose-300 font-semibold tabular-nums shrink-0">
                        {formatBRL(item.amountCents)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-rose-400 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Comparativo Contas a Receber vs Contas a Pagar */}
          <div className="pt-3 border-t border-white/10 space-y-2 text-xs">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>A receber vs A pagar</span>
              <span className="font-mono">
                {receivableRatio}% / {payableRatio}%
              </span>
            </div>
            <div className="h-2.5 w-full bg-white/10 rounded-full overflow-hidden flex">
              {totalOpenVolume > 0 && (
                <>
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${receivableRatio}%` }}
                    title={`A receber: ${formatBRL(totalReceivableCents)}`}
                  />
                  <div
                    className="h-full bg-rose-400"
                    style={{ width: `${payableRatio}%` }}
                    title={`A pagar: ${formatBRL(totalPayableCents)}`}
                  />
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
