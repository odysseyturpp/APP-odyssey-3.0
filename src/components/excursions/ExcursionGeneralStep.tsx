import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  BoardingPoint,
  DestinationLocation,
  Excursion,
  ItineraryStop,
  TransportType,
} from '../../types/domain';
import {
  calculateNights,
  formatDurationLabel,
  validateExcursionDates,
} from '../../domain/dates';
import { generateId } from '../../repositories/localStorageDb';
import { DestinationAutocomplete } from './DestinationAutocomplete';

export type ExcursionDraftData = Omit<Excursion, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
};

interface ExcursionGeneralStepProps {
  draft: ExcursionDraftData;
  onChange: (updated: ExcursionDraftData) => void;
  errors: Record<string, string>;
}

export const ExcursionGeneralStep: React.FC<ExcursionGeneralStepProps> = ({
  draft,
  onChange,
  errors,
}) => {
  const [nameEditedManually, setNameEditedManually] = useState(
    Boolean(draft.id && draft.name)
  );
  const [extraDestPicker, setExtraDestPicker] = useState<DestinationLocation | null>(null);
  const [blockedSeatInput, setBlockedSeatInput] = useState('');

  const dateValidation = validateExcursionDates(
    draft.departureDate,
    draft.departureTime,
    draft.returnDate,
    draft.returnTime,
    draft.modality
  );

  const handlePrimaryDestination = (loc: DestinationLocation | null) => {
    const nextName =
      !nameEditedManually && loc ? loc.name : draft.name;
    onChange({
      ...draft,
      primaryDestination: loc,
      name: nextName,
    });
  };

  const handleModalityChange = (modality: 'bate_e_volta' | 'pernoite') => {
    let nextReturnDate = draft.returnDate;
    if (modality === 'bate_e_volta') {
      nextReturnDate = draft.departureDate;
    } else if (modality === 'pernoite' && draft.returnDate === draft.departureDate) {
      // Sugere +1 dia mantendo flexibilidade
      const [y, m, d] = draft.departureDate.split('-').map(Number);
      if (y && m && d) {
        const dt = new Date(y, m - 1, d + 1);
        nextReturnDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(dt.getDate()).padStart(2, '0')}`;
      }
    }
    const nights = calculateNights(draft.departureDate, nextReturnDate, modality);
    onChange({
      ...draft,
      modality,
      returnDate: nextReturnDate,
      nightsCount: nights,
    });
  };

  const handleDatesUpdate = (
    field: 'departureDate' | 'departureTime' | 'returnDate' | 'returnTime',
    value: string
  ) => {
    const next = { ...draft, [field]: value };
    if (field === 'departureDate' && draft.modality === 'bate_e_volta') {
      next.returnDate = value;
    }
    next.nightsCount = calculateNights(
      next.departureDate,
      next.returnDate,
      next.modality
    );
    onChange(next);
  };

  const addAdditionalDestination = (loc: DestinationLocation | null) => {
    if (!loc) return;
    if (
      draft.additionalDestinations.some((d) => d.displayName === loc.displayName) ||
      draft.primaryDestination?.displayName === loc.displayName
    ) {
      setExtraDestPicker(null);
      return;
    }
    onChange({
      ...draft,
      additionalDestinations: [...draft.additionalDestinations, loc],
    });
    setExtraDestPicker(null);
  };

  const removeAdditionalDestination = (id: string) => {
    onChange({
      ...draft,
      additionalDestinations: draft.additionalDestinations.filter((d) => d.id !== id),
    });
  };

  // Locais de embarque
  const addBoardingPoint = () => {
    const nextOrder = draft.boardingPoints.length + 1;
    const item: BoardingPoint = {
      id: generateId('emb'),
      name: '',
      address: '',
      city: '',
      reference: '',
      boardingTime: draft.departureTime || '06:00',
      order: nextOrder,
      notes: '',
    };
    onChange({
      ...draft,
      boardingPoints: [...draft.boardingPoints, item],
    });
  };

  const updateBoardingPoint = (id: string, patch: Partial<BoardingPoint>) => {
    onChange({
      ...draft,
      boardingPoints: draft.boardingPoints.map((bp) =>
        bp.id === id ? { ...bp, ...patch } : bp
      ),
    });
  };

  const removeBoardingPoint = (id: string) => {
    const filtered = draft.boardingPoints
      .filter((bp) => bp.id !== id)
      .map((bp, idx) => ({ ...bp, order: idx + 1 }));
    onChange({ ...draft, boardingPoints: filtered });
  };

  const moveBoardingPoint = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.boardingPoints.length) return;
    const copy = [...draft.boardingPoints];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange({
      ...draft,
      boardingPoints: copy.map((bp, idx) => ({ ...bp, order: idx + 1 })),
    });
  };

  // Paradas do roteiro
  const addItineraryStop = () => {
    const item: ItineraryStop = {
      id: generateId('stop'),
      name: '',
      location: '',
      arrivalTime: '',
      departureTime: '',
      notes: '',
      order: draft.itineraryStops.length + 1,
    };
    onChange({
      ...draft,
      itineraryStops: [...draft.itineraryStops, item],
    });
  };

  const updateItineraryStop = (id: string, patch: Partial<ItineraryStop>) => {
    onChange({
      ...draft,
      itineraryStops: draft.itineraryStops.map((s) =>
        s.id === id ? { ...s, ...patch } : s
      ),
    });
  };

  const removeItineraryStop = (id: string) => {
    const filtered = draft.itineraryStops
      .filter((s) => s.id !== id)
      .map((s, idx) => ({ ...s, order: idx + 1 }));
    onChange({ ...draft, itineraryStops: filtered });
  };

  const moveItineraryStop = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.itineraryStops.length) return;
    const copy = [...draft.itineraryStops];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange({
      ...draft,
      itineraryStops: copy.map((s, idx) => ({ ...s, order: idx + 1 })),
    });
  };

  const operationalSeats = Math.max(
    0,
    draft.transport.totalCapacity - draft.transport.blockedSeats.length
  );

  const handleToggleBlockedSeat = () => {
    const raw = blockedSeatInput.trim();
    if (!raw) return;
    const num = Number(raw);
    if (!Number.isInteger(num) || num < 1 || num > draft.transport.totalCapacity) return;
    const formatted = String(num).padStart(2, '0');
    const exists = draft.transport.blockedSeats.includes(formatted);
    const next = exists
      ? draft.transport.blockedSeats.filter((s) => s !== formatted)
      : [...draft.transport.blockedSeats, formatted].sort();
    onChange({
      ...draft,
      transport: { ...draft.transport, blockedSeats: next },
    });
    setBlockedSeatInput('');
  };

  return (
    <div className="space-y-8">
      {/* 9.1 e 9.2 Identificacao e Destinos */}
      <section className="space-y-4">
        <div className="border-b border-slate-200 pb-2">
          <h3 className="font-display text-sm font-semibold text-[#0B3B60]">
            01. Identificação e Destinos
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <DestinationAutocomplete
            label="Destino principal"
            required
            value={draft.primaryDestination}
            onSelect={handlePrimaryDestination}
            error={errors.primaryDestination}
          />

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nome da excursão <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => {
                setNameEditedManually(true);
                onChange({ ...draft, name: e.target.value });
              }}
              placeholder="Ex: Olímpia Thermas — Feriado"
              className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B3B60]/25 focus:border-[#0B3B60] ${
                errors.name ? 'border-red-400' : 'border-slate-300'
              }`}
            />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
          </div>
        </div>

        {/* Destinos adicionais */}
        <div className="space-y-2">
          <DestinationAutocomplete
            label="Adicionar destino secundário ao roteiro (opcional)"
            value={extraDestPicker}
            onSelect={addAdditionalDestination}
            placeholder="Busque outro destino incluído na viagem..."
          />
          {draft.additionalDestinations.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {draft.additionalDestinations.map((dest) => (
                <div
                  key={dest.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-800"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#0B3B60]" />
                  <span>{dest.displayName}</span>
                  <button
                    type="button"
                    onClick={() => removeAdditionalDestination(dest.id)}
                    className="text-slate-400 hover:text-red-600"
                    aria-label={`Remover ${dest.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Descrição comercial / resumo
            </label>
            <textarea
              rows={2}
              value={draft.description}
              onChange={(e) => onChange({ ...draft, description: e.target.value })}
              placeholder="Principais atrativos e informações da viagem..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Observações operacionais internas
            </label>
            <textarea
              rows={2}
              value={draft.notes}
              onChange={(e) => onChange({ ...draft, notes: e.target.value })}
              placeholder="Notas sobre deslocamento, regras ou logística..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      </section>

      {/* 9.3 e 9.4 Modalidade, Datas e Horarios */}
      <section className="space-y-4">
        <div className="border-b border-slate-200 pb-2">
          <h3 className="font-display text-sm font-semibold text-[#0B3B60]">
            02. Modalidade, Datas e Horários
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleModalityChange('bate_e_volta')}
            className={`px-4 py-2 rounded-lg text-xs font-medium border transition-colors ${
              draft.modality === 'bate_e_volta'
                ? 'bg-[#0B3B60] text-white border-[#0B3B60]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Bate e volta
          </button>
          <button
            type="button"
            onClick={() => handleModalityChange('pernoite')}
            className={`px-4 py-2 rounded-lg text-xs font-medium border transition-colors ${
              draft.modality === 'pernoite'
                ? 'bg-[#0B3B60] text-white border-[#0B3B60]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Com pernoite
          </button>
          <span className="ml-2 text-xs text-slate-600 font-mono tabular-nums">
            Duração:{' '}
            {formatDurationLabel(
              draft.departureDate,
              draft.departureTime,
              draft.returnDate,
              draft.returnTime,
              draft.nightsCount
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Data de saída <span className="text-red-600">*</span>
            </label>
            <input
              type="date"
              value={draft.departureDate}
              onChange={(e) => handleDatesUpdate('departureDate', e.target.value)}
              className={`w-full rounded-lg border px-3 py-2 text-sm font-mono ${
                errors.departureDate || dateValidation.errors.departureDate
                  ? 'border-red-400'
                  : 'border-slate-300'
              }`}
            />
            {(errors.departureDate || dateValidation.errors.departureDate) && (
              <p className="mt-1 text-xs text-red-600">
                {errors.departureDate || dateValidation.errors.departureDate}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Horário de saída <span className="text-red-600">*</span>
            </label>
            <input
              type="time"
              value={draft.departureTime}
              onChange={(e) => handleDatesUpdate('departureTime', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Data de retorno <span className="text-red-600">*</span>
            </label>
            <input
              type="date"
              value={draft.returnDate}
              onChange={(e) => handleDatesUpdate('returnDate', e.target.value)}
              className={`w-full rounded-lg border px-3 py-2 text-sm font-mono ${
                errors.returnDate || dateValidation.errors.returnDate
                  ? 'border-red-400'
                  : 'border-slate-300'
              }`}
            />
            {(errors.returnDate || dateValidation.errors.returnDate) && (
              <p className="mt-1 text-xs text-red-600">
                {errors.returnDate || dateValidation.errors.returnDate}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Horário de retorno <span className="text-red-600">*</span>
            </label>
            <input
              type="time"
              value={draft.returnTime}
              onChange={(e) => handleDatesUpdate('returnTime', e.target.value)}
              className={`w-full rounded-lg border px-3 py-2 text-sm font-mono ${
                errors.returnTime || dateValidation.errors.returnTime
                  ? 'border-red-400'
                  : 'border-slate-300'
              }`}
            />
            {(errors.returnTime || dateValidation.errors.returnTime) && (
              <p className="mt-1 text-xs text-red-600">
                {errors.returnTime || dateValidation.errors.returnTime}
              </p>
            )}
          </div>
        </div>

        {draft.modality === 'pernoite' && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Quantidade de noites (usada na calculadora)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.nightsCount}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      nightsCount: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Hospedagem dos passageiros
                </label>
                <input
                  type="text"
                  value={draft.lodging.passengerLodging}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      lodging: { ...draft.lodging, passengerLodging: e.target.value },
                    })
                  }
                  placeholder="Hotel / Pousada dos passageiros"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Hospedagem da equipe / motorista
                </label>
                <input
                  type="text"
                  value={draft.lodging.teamLodging}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      lodging: { ...draft.lodging, teamLodging: e.target.value },
                    })
                  }
                  placeholder="Hospedagem da equipe (se separada)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Observações de hospedagem
              </label>
              <input
                type="text"
                value={draft.lodging.lodgingNotes}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    lodging: { ...draft.lodging, lodgingNotes: e.target.value },
                  })
                }
                placeholder="Check-in, regime de alimentação, quartos..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}
      </section>

      {/* 9.5 Locais de Embarque */}
      <section className="space-y-4">
        <div className="border-b border-slate-200 pb-2 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#0B3B60]">
              03. Locais de Embarque
            </h3>
            <p className="text-xs text-slate-500">
              Cadastre quantos pontos de parada forem necessários na ordem do trajeto
            </p>
          </div>
          <button
            type="button"
            onClick={addBoardingPoint}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#E6F0F8] text-[#0B3B60] hover:bg-[#d7e8f5] text-xs font-medium rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar embarque
          </button>
        </div>

        {draft.boardingPoints.length === 0 ? (
          <div className="p-4 border border-dashed border-slate-300 rounded-lg text-center text-xs text-slate-500">
            Nenhum local de embarque adicionado ainda. Clique em "Adicionar embarque" para definir os pontos de saída.
          </div>
        ) : (
          <div className="space-y-3">
            {draft.boardingPoints.map((bp, idx) => (
              <div
                key={bp.id}
                className="p-4 border border-slate-200 rounded-lg bg-slate-50/50 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 font-mono">
                    Parada #{bp.order}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveBoardingPoint(idx, -1)}
                      className="p-1 text-slate-500 hover:text-slate-800 disabled:opacity-30"
                      title="Mover para cima"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draft.boardingPoints.length - 1}
                      onClick={() => moveBoardingPoint(idx, 1)}
                      className="p-1 text-slate-500 hover:text-slate-800 disabled:opacity-30"
                      title="Mover para baixo"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBoardingPoint(bp.id)}
                      className="p-1 text-slate-400 hover:text-red-600"
                      title="Remover ponto de embarque"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Nome do ponto
                    </label>
                    <input
                      type="text"
                      value={bp.name}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { name: e.target.value })
                      }
                      placeholder="Ex: Terminal Barra Funda"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Cidade
                    </label>
                    <input
                      type="text"
                      value={bp.city}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { city: e.target.value })
                      }
                      placeholder="Ex: São Paulo"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Horário de embarque
                    </label>
                    <input
                      type="time"
                      value={bp.boardingTime}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { boardingTime: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Referência
                    </label>
                    <input
                      type="text"
                      value={bp.reference}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { reference: e.target.value })
                      }
                      placeholder="Plataforma / Portão"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Endereço completo
                    </label>
                    <input
                      type="text"
                      value={bp.address}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { address: e.target.value })
                      }
                      placeholder="Rua, número e bairro"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Observações
                    </label>
                    <input
                      type="text"
                      value={bp.notes}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { notes: e.target.value })
                      }
                      placeholder="Chegar 15 min antes..."
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 9.6 Transporte e Capacidade */}
      <section className="space-y-4">
        <div className="border-b border-slate-200 pb-2">
          <h3 className="font-display text-sm font-semibold text-[#0B3B60]">
            04. Transporte e Capacidade Operacional
          </h3>
          <p className="text-xs text-slate-500">
            A capacidade do veículo define o limite legal de assentos (distinta da meta mínima econômica na calculadora).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tipo de transporte
            </label>
            <select
              value={draft.transport.type}
              onChange={(e) =>
                onChange({
                  ...draft,
                  transport: {
                    ...draft.transport,
                    type: e.target.value as TransportType,
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="onibus">Ônibus</option>
              <option value="micro_onibus">Micro-ônibus</option>
              <option value="van">Van</option>
              <option value="outro">Outro</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Empresa / fornecedor
            </label>
            <input
              type="text"
              value={draft.transport.supplier}
              onChange={(e) =>
                onChange({
                  ...draft,
                  transport: { ...draft.transport, supplier: e.target.value },
                })
              }
              placeholder="Viação / Fretadora"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Identificação do veículo
            </label>
            <input
              type="text"
              value={draft.transport.vehicleId}
              onChange={(e) =>
                onChange({
                  ...draft,
                  transport: { ...draft.transport, vehicleId: e.target.value },
                })
              }
              placeholder="Prefixo / Placa"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Capacidade total de assentos <span className="text-red-600">*</span>
            </label>
            <input
              type="number"
              min={1}
              max={200}
              value={draft.transport.totalCapacity}
              onChange={(e) =>
                onChange({
                  ...draft,
                  transport: {
                    ...draft.transport,
                    totalCapacity: Math.max(0, Number(e.target.value) || 0),
                  },
                })
              }
              className={`w-full rounded-lg border px-3 py-2 text-sm font-mono tabular-nums ${
                errors.totalCapacity ? 'border-red-400' : 'border-slate-300'
              }`}
            />
            {errors.totalCapacity && (
              <p className="mt-1 text-xs text-red-600">{errors.totalCapacity}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Bloquear assentos (guia / equipe / manutenção)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={draft.transport.totalCapacity}
                value={blockedSeatInput}
                onChange={(e) => setBlockedSeatInput(e.target.value)}
                placeholder="Nº do assento (ex: 1)"
                className="w-44 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
              />
              <button
                type="button"
                onClick={handleToggleBlockedSeat}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded-lg"
              >
                Bloquear / Desbloquear
              </button>
              <span className="text-xs text-slate-600 font-mono tabular-nums">
                Disponíveis: {operationalSeats}
              </span>
            </div>
            {draft.transport.blockedSeats.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {draft.transport.blockedSeats.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...draft,
                        transport: {
                          ...draft.transport,
                          blockedSeats: draft.transport.blockedSeats.filter(
                            (b) => b !== s
                          ),
                        },
                      })
                    }
                    className="px-2 py-0.5 bg-slate-200 text-slate-800 text-xs font-mono rounded hover:bg-red-100 hover:text-red-800"
                    title="Clique para desbloquear"
                  >
                    #{s} ×
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Observações do transporte
            </label>
            <input
              type="text"
              value={draft.transport.notes}
              onChange={(e) =>
                onChange({
                  ...draft,
                  transport: { ...draft.transport, notes: e.target.value },
                })
              }
              placeholder="Ar-condicionado, sanitário, bagageiro..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      </section>

      {/* 9.7 Roteiro */}
      <section className="space-y-4">
        <div className="border-b border-slate-200 pb-2 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#0B3B60]">
              05. Roteiro e Paradas
            </h3>
            <p className="text-xs text-slate-500">
              Organize cidade de origem, paradas intermediárias e pontos turísticos
            </p>
          </div>
          <button
            type="button"
            onClick={addItineraryStop}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#E6F0F8] text-[#0B3B60] hover:bg-[#d7e8f5] text-xs font-medium rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar parada
          </button>
        </div>

        <div className="max-w-sm">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Cidade de origem
          </label>
          <input
            type="text"
            value={draft.originCity}
            onChange={(e) => onChange({ ...draft, originCity: e.target.value })}
            placeholder="Ex: São Paulo - SP"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        {draft.itineraryStops.length > 0 && (
          <div className="space-y-3">
            {draft.itineraryStops.map((stop, idx) => (
              <div
                key={stop.id}
                className="p-4 border border-slate-200 rounded-lg bg-slate-50/50 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 font-mono">
                    Atividade #{stop.order}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItineraryStop(idx, -1)}
                      className="p-1 text-slate-500 hover:text-slate-800 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draft.itineraryStops.length - 1}
                      onClick={() => moveItineraryStop(idx, 1)}
                      className="p-1 text-slate-500 hover:text-slate-800 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItineraryStop(stop.id)}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Nome / Ponto turístico
                    </label>
                    <input
                      type="text"
                      value={stop.name}
                      onChange={(e) =>
                        updateItineraryStop(stop.id, { name: e.target.value })
                      }
                      placeholder="Ex: Thermas dos Laranjais"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Localização
                    </label>
                    <input
                      type="text"
                      value={stop.location}
                      onChange={(e) =>
                        updateItineraryStop(stop.id, { location: e.target.value })
                      }
                      placeholder="Endereço ou região"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Chegada prevista
                    </label>
                    <input
                      type="time"
                      value={stop.arrivalTime}
                      onChange={(e) =>
                        updateItineraryStop(stop.id, { arrivalTime: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Saída prevista
                    </label>
                    <input
                      type="time"
                      value={stop.departureTime}
                      onChange={(e) =>
                        updateItineraryStop(stop.id, { departureTime: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Observações
                    </label>
                    <input
                      type="text"
                      value={stop.notes}
                      onChange={(e) =>
                        updateItineraryStop(stop.id, { notes: e.target.value })
                      }
                      placeholder="Instruções de visita, tempo livre..."
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
