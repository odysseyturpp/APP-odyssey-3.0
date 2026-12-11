import React from 'react';
import { generateSeatNumbers } from '../../domain/rules';

interface SeatSelectorProps {
  totalCapacity: number;
  blockedSeats: string[];
  /** Mapa de numero do assento -> nome do ocupante */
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
  const allSeats = generateSeatNumbers(totalCapacity);
  const blockedSet = new Set(blockedSeats);

  if (allSeats.length === 0) {
    return (
      <p className="text-xs text-amber-700">
        Capacidade do veículo não configurada. Defina a capacidade na Etapa 1.
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded border border-slate-300 bg-white" />
            Disponível
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-[#0B3B60]" />
            Selecionado
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-slate-300" />
            Ocupado
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-amber-200" />
            Bloqueado
          </span>
        </div>
        {selectedSeat && (
          <button
            type="button"
            onClick={() => onSelectSeat(null)}
            className="text-[#0B3B60] hover:underline font-medium"
          >
            Limpar poltrona #{selectedSeat}
          </button>
        )}
      </div>

      <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-11 gap-1.5 max-h-52 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-lg">
        {allSeats.map((seat) => {
          const isBlocked = blockedSet.has(seat);
          const occupantName = occupiedSeats.get(seat);
          const isSelected = selectedSeat === seat;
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
              className={`h-8 rounded text-xs font-mono tabular-nums font-medium border transition-colors ${
                isSelected
                  ? 'bg-[#0B3B60] text-white border-[#0B3B60]'
                  : isBlocked
                    ? 'bg-amber-100 text-amber-800 border-amber-200 cursor-not-allowed'
                    : isOccupied
                      ? 'bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed'
                      : 'bg-white text-slate-800 border-slate-300 hover:border-[#0B3B60] hover:bg-[#E6F0F8]'
              }`}
            >
              {seat}
            </button>
          );
        })}
      </div>
    </div>
  );
};
