import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Link2,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  BoardingPoint,
  DestinationLocation,
  Excursion,
  ExcursionLifecycleStatus,
  ItineraryStop,
  TransportType,
} from '../../types/domain';
import {
  calculateNights,
  formatDurationLabel,
  normalizeExcursionStatus,
  validateExcursionDates,
} from '../../domain/dates';
import { getValidBlockedSeatsSet, normalizeSeatNumber } from '../../domain/rules';
import { generateId } from '../../repositories/localStorageDb';
import { DestinationAutocomplete } from './DestinationAutocomplete';
import { MoneyInput } from '../ui/MoneyInput';
import { SupplierSelectorField } from '../agency/SupplierSelectorField';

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
  const [originLocation, setOriginLocation] = useState<DestinationLocation | null>(() =>
    draft.originCity
      ? {
          id: 'origin_init',
          name: draft.originCity,
          city: draft.originCity,
          state: '',
          country: '',
          displayName: draft.originCity,
        }
      : null
  );
  const [stopLocations, setStopLocations] = useState<
    Record<string, DestinationLocation | null>
  >(() => {
    const map: Record<string, DestinationLocation | null> = {};
    for (const stop of draft.itineraryStops) {
      if (stop.location) {
        map[stop.id] = {
          id: `stop_${stop.id}`,
          name: stop.location,
          city: stop.location,
          state: '',
          country: '',
          displayName: stop.location,
        };
      }
    }
    return map;
  });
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

  const validBlockedSeatsSet = getValidBlockedSeatsSet(
    draft.transport.totalCapacity,
    draft.transport.blockedSeats
  );
  const operationalSeats = Math.max(
    0,
    draft.transport.totalCapacity - validBlockedSeatsSet.size
  );

  const handleToggleBlockedSeat = () => {
    const formatted = normalizeSeatNumber(blockedSeatInput);
    if (!formatted) return;
    const num = Number(formatted);
    if (!Number.isInteger(num) || num < 1 || num > draft.transport.totalCapacity) return;
    const normalizedExisting = Array.from(validBlockedSeatsSet);
    const exists = validBlockedSeatsSet.has(formatted);
    const next = exists
      ? normalizedExisting.filter((s) => s !== formatted)
      : [...normalizedExisting, formatted].sort();
    onChange({
      ...draft,
      transport: { ...draft.transport, blockedSeats: next },
    });
    setBlockedSeatInput('');
  };

  const currentLifecycle = normalizeExcursionStatus(draft.status);

  return (
    <div className="space-y-5">
      {/* 01 Identificação, Destinos, Valor e Situação */}
      <section className="content-band space-y-4">
        <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
          <span className="w-6 h-6 rounded-md bg-sky-500/20 border border-sky-400/30 text-sky-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
            01
          </span>
          <h3 className="font-display text-sm font-semibold text-white">
            Identificação, Destino e Preço Base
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
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Nome da excursão <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => {
                setNameEditedManually(true);
                onChange({ ...draft, name: e.target.value });
              }}
              placeholder="Ex: Olímpia Thermas — Feriado"
              className={`odyssey-input ${errors.name ? 'border-red-400/70' : ''}`}
            />
            {errors.name && <p className="mt-1 text-xs text-red-400">{errors.name}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Valor cobrado por passageiro (R$)
            </label>
            <MoneyInput
              valueCents={draft.pricingConfig.currentSalePriceCents}
              onChangeCents={(cents) =>
                onChange({
                  ...draft,
                  pricingConfig: {
                    ...draft.pricingConfig,
                    currentSalePriceCents: cents,
                  },
                })
              }
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Preço de venda padrão da passagem (não confundir com custo operacional). Preenchido automaticamente nos passageiros diretos.
            </p>
            {errors.salePrice && (
              <p className="mt-1 text-xs text-red-400">{errors.salePrice}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Situação da excursão
            </label>
            <select
              value={currentLifecycle}
              onChange={(e) =>
                onChange({
                  ...draft,
                  status: e.target.value as ExcursionLifecycleStatus,
                })
              }
              className="odyssey-select"
            >
              <option value="planejamento">Planejamento</option>
              <option value="vendas_abertas">Vendas abertas</option>
              <option value="confirmada">Confirmada</option>
              <option value="em_andamento">Em andamento</option>
              <option value="realizada">Realizada</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </div>

          <div>
            <DestinationAutocomplete
              label="Local de saída (cidade de origem)"
              mode="city"
              value={originLocation}
              onSelect={(loc) => {
                setOriginLocation(loc);
                onChange({ ...draft, originCity: loc ? loc.displayName : '' });
              }}
              placeholder="Ex: Presidente Prudente - SP"
            />
          </div>
        </div>

        {/* Registro obrigatório sobre a plataforma Caravanas */}
        <div
          className={`p-4 rounded-xl border space-y-3 ${
            errors.caravanasRegistered
              ? 'border-red-400/60 bg-red-500/10'
              : 'border-sky-400/25 bg-sky-500/[0.06]'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-white">
                Esta excursão já foi cadastrada na plataforma Caravanas?{' '}
                <span className="text-red-400">*</span>
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                A Caravanas controla as vendas online e o mapa de assentos; o Odyssey consolida as vendas diretas (poltronas bloqueadas), repasses e fornecedores.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onChange({ ...draft, caravanasRegistered: true })
                }
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  draft.caravanasRegistered === true
                    ? 'bg-emerald-600 text-white border-emerald-400/50'
                    : 'bg-white/[0.04] text-slate-300 border-white/15 hover:bg-white/10'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />
                Sim, cadastrada
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...draft,
                    caravanasRegistered: false,
                    caravanasUrl: '',
                  })
                }
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  draft.caravanasRegistered === false
                    ? 'bg-amber-600/80 text-white border-amber-400/50'
                    : 'bg-white/[0.04] text-slate-300 border-white/15 hover:bg-white/10'
                }`}
              >
                Ainda não cadastrada
              </button>
            </div>
          </div>

          {errors.caravanasRegistered && (
            <p className="text-xs text-red-400">{errors.caravanasRegistered}</p>
          )}

          {draft.caravanasRegistered === true && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Link da excursão na Caravanas (opcional)
              </label>
              <div className="relative">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="url"
                  value={draft.caravanasUrl || ''}
                  onChange={(e) =>
                    onChange({ ...draft, caravanasUrl: e.target.value })
                  }
                  placeholder="https://caravanas.com.br/excursao/..."
                  className={`odyssey-input pl-9 ${
                    errors.caravanasUrl ? 'border-red-400/70' : ''
                  }`}
                />
              </div>
              {errors.caravanasUrl && (
                <p className="mt-1 text-xs text-red-400">{errors.caravanasUrl}</p>
              )}
              {draft.caravanasUrl && !errors.caravanasUrl && (
                <p className="mt-1 text-[11px] text-sky-300 inline-flex items-center gap-1">
                  <ExternalLink className="w-3 h-3" />
                  Link será exibido no painel da excursão com abertura segura.
                </p>
              )}
            </div>
          )}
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
                  className="inline-flex items-center gap-2 px-2.5 py-1 bg-white/[0.06] border border-white/15 rounded-md text-xs text-slate-100"
                >
                  <MapPin className="w-3.5 h-3.5 text-sky-400" />
                  <span>{dest.displayName}</span>
                  <button
                    type="button"
                    onClick={() => removeAdditionalDestination(dest.id)}
                    className="text-slate-400 hover:text-red-400"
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
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Descrição comercial / resumo
            </label>
            <textarea
              rows={2}
              value={draft.description}
              onChange={(e) => onChange({ ...draft, description: e.target.value })}
              placeholder="Principais atrativos e informações da viagem..."
              className="odyssey-textarea"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Observações gerais
            </label>
            <textarea
              rows={2}
              value={draft.notes}
              onChange={(e) => onChange({ ...draft, notes: e.target.value })}
              placeholder="Notas sobre deslocamento, regras, bloqueios na Caravanas..."
              className="odyssey-textarea"
            />
          </div>
        </div>
      </section>

      {/* 02 Modalidade, Datas e Horários */}
      <section className="content-band space-y-4">
        <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
          <span className="w-6 h-6 rounded-md bg-sky-500/20 border border-sky-400/30 text-sky-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
            02
          </span>
          <h3 className="font-display text-sm font-semibold text-white">
            Modalidade, Datas e Horários
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleModalityChange('bate_e_volta')}
            className={`px-4 py-2 rounded-lg text-xs font-medium border transition-colors ${
              draft.modality === 'bate_e_volta'
                ? 'bg-blue-600 text-white border-sky-400/40'
                : 'bg-white/[0.04] text-slate-300 border-white/15 hover:bg-white/10'
            }`}
          >
            Bate e volta
          </button>
          <button
            type="button"
            onClick={() => handleModalityChange('pernoite')}
            className={`px-4 py-2 rounded-lg text-xs font-medium border transition-colors ${
              draft.modality === 'pernoite'
                ? 'bg-blue-600 text-white border-sky-400/40'
                : 'bg-white/[0.04] text-slate-300 border-white/15 hover:bg-white/10'
            }`}
          >
            Com pernoite
          </button>
          <span className="ml-2 text-xs text-sky-300 font-mono tabular-nums">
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
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Data de saída <span className="text-red-400">*</span>
            </label>
            <input
              type="date"
              value={draft.departureDate}
              onChange={(e) => handleDatesUpdate('departureDate', e.target.value)}
              className={`odyssey-input font-mono ${
                errors.departureDate || dateValidation.errors.departureDate
                  ? 'border-red-400/70'
                  : ''
              }`}
            />
            {(errors.departureDate || dateValidation.errors.departureDate) && (
              <p className="mt-1 text-xs text-red-400">
                {errors.departureDate || dateValidation.errors.departureDate}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Horário de saída <span className="text-red-400">*</span>
            </label>
            <input
              type="time"
              value={draft.departureTime}
              onChange={(e) => handleDatesUpdate('departureTime', e.target.value)}
              className="odyssey-input font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Data de retorno <span className="text-red-400">*</span>
            </label>
            <input
              type="date"
              value={draft.returnDate}
              onChange={(e) => handleDatesUpdate('returnDate', e.target.value)}
              className={`odyssey-input font-mono ${
                errors.returnDate || dateValidation.errors.returnDate
                  ? 'border-red-400/70'
                  : ''
              }`}
            />
            {(errors.returnDate || dateValidation.errors.returnDate) && (
              <p className="mt-1 text-xs text-red-400">
                {errors.returnDate || dateValidation.errors.returnDate}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Horário de retorno <span className="text-red-400">*</span>
            </label>
            <input
              type="time"
              value={draft.returnTime}
              onChange={(e) => handleDatesUpdate('returnTime', e.target.value)}
              className={`odyssey-input font-mono ${
                errors.returnTime || dateValidation.errors.returnTime
                  ? 'border-red-400/70'
                  : ''
              }`}
            />
            {(errors.returnTime || dateValidation.errors.returnTime) && (
              <p className="mt-1 text-xs text-red-400">
                {errors.returnTime || dateValidation.errors.returnTime}
              </p>
            )}
          </div>
        </div>

        {draft.modality === 'pernoite' && (
          <div className="p-4 bg-white/[0.03] border border-white/10 rounded-xl space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                  className="odyssey-input font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                  className="odyssey-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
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
                  className="odyssey-input"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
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
                className="odyssey-input"
              />
            </div>
          </div>
        )}
      </section>

      {/* 03 Locais de Embarque */}
      <section className="content-band space-y-4">
        <div className="border-b border-white/10 pb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-md bg-sky-500/20 border border-sky-400/30 text-sky-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
              03
            </span>
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Locais de Embarque
              </h3>
              <p className="text-xs text-slate-400">
                Cadastre os pontos de parada na ordem do trajeto
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={addBoardingPoint}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-sky-500/15 border border-sky-400/25 text-sky-200 hover:bg-sky-500/25 text-xs font-medium rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar embarque
          </button>
        </div>

        {draft.boardingPoints.length === 0 ? (
          <div className="p-4 border border-dashed border-white/15 rounded-xl text-center text-xs text-slate-400">
            Nenhum local de embarque adicionado ainda. Clique em "Adicionar embarque" para definir os pontos de saída.
          </div>
        ) : (
          <div className="space-y-3">
            {draft.boardingPoints.map((bp, idx) => (
              <div
                key={bp.id}
                className="p-4 border border-white/10 rounded-xl bg-white/[0.03] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-sky-300 font-mono">
                    Parada #{bp.order}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveBoardingPoint(idx, -1)}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                      title="Mover para cima"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draft.boardingPoints.length - 1}
                      onClick={() => moveBoardingPoint(idx, 1)}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                      title="Mover para baixo"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBoardingPoint(bp.id)}
                      className="p-1 text-slate-400 hover:text-red-400"
                      title="Remover ponto de embarque"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Nome do ponto
                    </label>
                    <input
                      type="text"
                      value={bp.name}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { name: e.target.value })
                      }
                      placeholder="Ex: Terminal Barra Funda"
                      className="odyssey-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Cidade
                    </label>
                    <input
                      type="text"
                      value={bp.city}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { city: e.target.value })
                      }
                      placeholder="Ex: São Paulo"
                      className="odyssey-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Horário de embarque
                    </label>
                    <input
                      type="time"
                      value={bp.boardingTime}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { boardingTime: e.target.value })
                      }
                      className="odyssey-input text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Referência
                    </label>
                    <input
                      type="text"
                      value={bp.reference}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { reference: e.target.value })
                      }
                      placeholder="Plataforma / Portão"
                      className="odyssey-input text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Endereço completo
                    </label>
                    <input
                      type="text"
                      value={bp.address}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { address: e.target.value })
                      }
                      placeholder="Rua, número e bairro"
                      className="odyssey-input text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Observações
                    </label>
                    <input
                      type="text"
                      value={bp.notes}
                      onChange={(e) =>
                        updateBoardingPoint(bp.id, { notes: e.target.value })
                      }
                      placeholder="Chegar 15 min antes..."
                      className="odyssey-input text-xs"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 04 Transporte e Capacidade */}
      <section className="content-band space-y-4">
        <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
          <span className="w-6 h-6 rounded-md bg-sky-500/20 border border-sky-400/30 text-sky-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
            04
          </span>
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              Transporte e Capacidade Operacional
            </h3>
            <p className="text-xs text-slate-400">
              A capacidade do veículo define o limite legal de assentos (distinta da meta mínima econômica na calculadora).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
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
              className="odyssey-select"
            >
              <option value="onibus">Ônibus</option>
              <option value="micro_onibus">Micro-ônibus</option>
              <option value="van">Van</option>
              <option value="outro">Outro</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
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
              className="odyssey-input"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Capacidade total de assentos <span className="text-red-400">*</span>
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
              className={`odyssey-input font-mono tabular-nums ${
                errors.totalCapacity ? 'border-red-400/70' : ''
              }`}
            />
            {errors.totalCapacity && (
              <p className="mt-1 text-xs text-red-400">{errors.totalCapacity}</p>
            )}
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <SupplierSelectorField
              label="Empresa / fornecedor de transporte"
              serviceFilter="transporte_excursao"
              supplierId={draft.transport.supplierId}
              supplierName={draft.transport.supplier}
              placeholder="Viação / Fretadora"
              onChange={(next) =>
                onChange({
                  ...draft,
                  transport: {
                    ...draft.transport,
                    supplierId: next.supplierId,
                    supplier: next.supplierName,
                  },
                })
              }
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Bloquear assentos (guia / equipe / manutenção)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={1}
                max={draft.transport.totalCapacity}
                value={blockedSeatInput}
                onChange={(e) => setBlockedSeatInput(e.target.value)}
                placeholder="Nº do assento (ex: 1)"
                className="odyssey-input flex-1 min-w-[140px] sm:w-44 sm:flex-none font-mono"
              />
              <button
                type="button"
                onClick={handleToggleBlockedSeat}
                className="odyssey-btn-outline h-9 px-3 text-xs"
              >
                Bloquear / Desbloquear
              </button>
              <span className="text-xs text-sky-300 font-mono tabular-nums">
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
                    className="px-2 py-0.5 bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs font-mono rounded hover:bg-red-500/20 hover:text-red-200 hover:border-red-400/40"
                    title="Clique para desbloquear"
                  >
                    #{s} ×
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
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
              className="odyssey-input"
            />
          </div>
        </div>
      </section>

      {/* 05 Roteiro */}
      <section className="content-band space-y-4">
        <div className="border-b border-white/10 pb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-md bg-sky-500/20 border border-sky-400/30 text-sky-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
              05
            </span>
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Roteiro e Paradas
              </h3>
              <p className="text-xs text-slate-400">
                Organize paradas intermediárias e pontos turísticos da viagem
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={addItineraryStop}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-sky-500/15 border border-sky-400/25 text-sky-200 hover:bg-sky-500/25 text-xs font-medium rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar parada
          </button>
        </div>

        {draft.itineraryStops.length > 0 && (
          <div className="space-y-3">
            {draft.itineraryStops.map((stop, idx) => (
              <div
                key={stop.id}
                className="p-4 border border-white/10 rounded-xl bg-white/[0.03] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-sky-300 font-mono">
                    Atividade #{stop.order}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItineraryStop(idx, -1)}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draft.itineraryStops.length - 1}
                      onClick={() => moveItineraryStop(idx, 1)}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItineraryStop(stop.id)}
                      className="p-1 text-slate-400 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Nome / Ponto turístico
                    </label>
                    <input
                      type="text"
                      value={stop.name}
                      onChange={(e) =>
                        updateItineraryStop(stop.id, { name: e.target.value })
                      }
                      placeholder="Ex: Thermas dos Laranjais"
                      className="odyssey-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Localização / Cidade da parada
                    </label>
                    <DestinationAutocomplete
                      label=""
                      mode="place"
                      value={stopLocations[stop.id] ?? null}
                      onSelect={(loc) => {
                        setStopLocations((prev) => ({ ...prev, [stop.id]: loc }));
                        updateItineraryStop(stop.id, {
                          location: loc ? loc.displayName : '',
                        });
                      }}
                      placeholder="Buscar cidade ou local..."
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Chegada prevista
                    </label>
                    <input
                      type="time"
                      value={stop.arrivalTime}
                      onChange={(e) =>
                        updateItineraryStop(stop.id, { arrivalTime: e.target.value })
                      }
                      className="odyssey-input text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Saída prevista
                    </label>
                    <input
                      type="time"
                      value={stop.departureTime}
                      onChange={(e) =>
                        updateItineraryStop(stop.id, { departureTime: e.target.value })
                      }
                      className="odyssey-input text-xs font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      Observações
                    </label>
                    <input
                      type="text"
                      value={stop.notes}
                      onChange={(e) =>
                        updateItineraryStop(stop.id, { notes: e.target.value })
                      }
                      placeholder="Instruções de visita, tempo livre..."
                      className="odyssey-input text-xs"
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
