import React, { useMemo } from 'react';
import {
  generateSeatNumbers,
  getValidBlockedSeatsSet,
  normalizeSeatNumber,
} from '../../domain/rules';

interface SeatSelectorProps {
  totalCapacity: number;
  blockedSeats: string[];
  /** Mapa de número do assento -> nome do ocupante */
  occupiedSeats: Map<string, string>;
  selectedSeat: string | null;
  onSelectSeat: (seat: string | null) => void;
}

export const SeatSelector: React.FC<SeatSelectorProps> = ({
  totalCapacity,
  blockedSeats,
  occupiedSeats,
  selectedSeat,
  onSelectSeat,
}) => {
  const allSeats = useMemo(() => generateSeatNumbers(totalCapacity), [totalCapacity]);

  const blockedSet = useMemo(
    () => getValidBlockedSeatsSet(totalCapacity, blockedSeats),
    [totalCapacity, blockedSeats]
  );

  const normalizedOccupied = useMemo(() => {
    const map = new Map<string, string>();
    occupiedSeats.forEach((occupant, rawSeat) => {
      const normalized = normalizeSeatNumber(rawSeat);
      if (normalized) map.set(normalized, occupant);
    });
    return map;
  }, [occupiedSeats]);

  const normalizedSelected = normalizeSeatNumber(selectedSeat);

  // Agrupa assentos em fileiras de 4 (2 esquerda | corredor | 2 direita)
  const rows = useMemo(() => {
    const result: string[][] = [];
    for (let i = 0; i < allSeats.length; i += 4) {
      result.push(allSeats.slice(i, i + 4));
    }
    return result;
  }, [allSeats]);

  if (allSeats.length === 0) {
    return (
      <p className="text-xs text-amber-300">
        Capacidade do veículo não configurada. Defina a capacidade na Etapa 1.
      </p>
    );
  }

  const renderSeatButton = (seat: string) => {
    const isBlocked = blockedSet.has(seat);
    const occupantName = normalizedOccupied.get(seat);
    const isSelected = normalizedSelected === seat;
    const isOccupied = Boolean(occupantName) && !isSelected;

    return (
      <button
        key={seat}
        type="button"
        disabled={isBlocked || isOccupied}
        onClick={() => onSelectSeat(isSelected ? null : seat)}
        title={
          isBlocked
            ? `Assento ${seat} bloqueado`
            : isOccupied
              ? `Assento ${seat} ocupado por ${occupantName}`
              : `Assento ${seat} disponível`
        }
        className={`h-8 w-10 rounded-md text-xs font-mono tabular-nums font-medium border transition-colors ${
          isSelected
            ? 'bg-blue-600 text-white border-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.4)]'
            : isBlocked
              ? 'bg-amber-500/15 text-amber-300 border-amber-400/35 cursor-not-allowed'
              : isOccupied
                ? 'bg-sky-500/15 text-sky-200/70 border-sky-400/30 cursor-not-allowed'
                : 'bg-white/5 text-slate-200 border-white/15 hover:border-sky-400 hover:bg-sky-500/20 hover:text-white'
        }`}
      >
        {seat}
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded border border-white/20 bg-white/5" />
            Disponível
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-blue-600 border border-sky-400" />
            Selecionado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-sky-500/20 border border-sky-400/30" />
            Ocupado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-amber-500/20 border border-amber-400/35" />
            Bloqueado
          </span>
        </div>
        {normalizedSelected && (
          <button
            type="button"
            onClick={() => onSelectSeat(null)}
            className="text-sky-400 hover:underline font-medium"
          >
            Limpar poltrona #{normalizedSelected}
          </button>
        )}
      </div>

      <div className="max-h-64 overflow-y-auto p-3 bg-black/25 border border-white/10 rounded-xl">
        <div className="mx-auto max-w-[260px] space-y-2">
          {/* Frente do veículo */}
          <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white/[0.06] border border-white/10 text-[10px] font-medium uppercase tracking-wider text-slate-300">
            <span>Motorista</span>
            <span>Corredor</span>
            <span>Porta</span>
          </div>

          {/* Fileiras 2 + corredor + 2 */}
          <div className="space-y-1.5">
            {rows.map((rowSeats, rowIndex) => {
              const left = rowSeats.slice(0, 2);
              const right = rowSeats.slice(2, 4);
              return (
                <div
                  key={rowIndex}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-1.5">
                    {left.map(renderSeatButton)}
                  </div>
                  <div className="w-6 text-center text-[10px] font-mono text-slate-500 select-none">
                    {rowIndex + 1}
                  </div>
                  <div className="flex items-center gap-1.5 min-w-[86px] justify-end">
                    {right.map(renderSeatButton)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
