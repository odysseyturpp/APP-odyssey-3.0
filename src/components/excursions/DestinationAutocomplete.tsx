import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Plus, X } from 'lucide-react';
import { DestinationLocation } from '../../types/domain';
import {
  createManualDestination,
  defaultGeocodingService,
} from '../../services/geocodingService';

interface DestinationAutocompleteProps {
  label: string;
  required?: boolean;
  value: DestinationLocation | null;
  onSelect: (location: DestinationLocation | null) => void;
  placeholder?: string;
  error?: string;
}

export const DestinationAutocomplete: React.FC<DestinationAutocompleteProps> = ({
  label,
  required = false,
  value,
  onSelect,
  placeholder = 'Digite a cidade ou destino (ex: Olímpia)...',
  error,
}) => {
  const [query, setQuery] = useState(value?.displayName || '');
  const [suggestions, setSuggestions] = useState<DestinationLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [manualCity, setManualCity] = useState('');
  const [manualState, setManualState] = useState('');
  const [manualCountry, setManualCountry] = useState('Brasil');

  const abortRef = useRef<AbortController | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value?.displayName || '');
  }, [value?.id, value?.displayName]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!dropdownOpen || trimmed.length < 2 || (value && trimmed === value.displayName)) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setServiceError(null);

      const res = await defaultGeocodingService.searchDestinations(
        trimmed,
        controller.signal
      );
      if (!controller.signal.aborted) {
        setSuggestions(res.locations);
        setServiceError(res.error || null);
        setLoading(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query, dropdownOpen, value]);

  const handleChooseSuggestion = (loc: DestinationLocation) => {
    onSelect(loc);
    setQuery(loc.displayName);
    setDropdownOpen(false);
    setManualMode(false);
  };

  const handleApplyManual = () => {
    const nameToUse = manualCity.trim() || query.trim();
    if (!nameToUse) return;
    const loc = createManualDestination(
      nameToUse,
      nameToUse,
      manualState.trim(),
      manualCountry.trim() || 'Brasil'
    );
    onSelect(loc);
    setQuery(loc.displayName);
    setManualMode(false);
    setDropdownOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-xs font-medium text-slate-700 mb-1">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>

      <div className="relative">
        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          placeholder={placeholder}
          onFocus={() => setDropdownOpen(true)}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            setDropdownOpen(true);
            if (value && next !== value.displayName) {
              // Nao aceita silenciosamente texto editado sem selecionar ou confirmar manual
              onSelect(null);
            }
          }}
          className={`w-full rounded-lg border bg-white pl-9 pr-9 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B3B60]/25 focus:border-[#0B3B60] ${
            error ? 'border-red-400' : 'border-slate-300'
          }`}
        />
        {loading ? (
          <Loader2 className="w-4 h-4 text-[#0B3B60] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        ) : (
          query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                onSelect(null);
                setSuggestions([]);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
              aria-label="Limpar destino"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )
        )}
      </div>

      {value && (
        <p className="mt-1 text-[11px] text-slate-500">
          Selecionado: <span className="font-medium text-slate-700">{value.displayName}</span>
          {value.lat !== undefined && value.lon !== undefined && (
            <span className="font-mono">
              {' '}
              · {value.lat.toFixed(3)}, {value.lon.toFixed(3)}
            </span>
          )}
          {value.isManual && ' · Cadastro manual'}
        </p>
      )}

      {!value && query.trim().length > 0 && !manualMode && (
        <p className="mt-1 text-[11px] text-amber-700">
          Selecione uma sugestão da lista ou confirme como destino manual para evitar cidades incorretas.
        </p>
      )}

      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

      {dropdownOpen && (query.trim().length >= 2 || serviceError) && !manualMode && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
          {loading && (
            <div className="px-3.5 py-2.5 text-xs text-slate-500">
              Buscando sugestões de localidades...
            </div>
          )}

          {!loading && serviceError && (
            <div className="px-3.5 py-2.5 text-xs text-amber-800 bg-amber-50 border-b border-amber-100">
              {serviceError}
            </div>
          )}

          {!loading && suggestions.length > 0 && (
            <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100">
              {suggestions.map((loc) => (
                <li key={loc.id}>
                  <button
                    type="button"
                    onClick={() => handleChooseSuggestion(loc)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-[#F2F7FB] transition-colors"
                  >
                    <p className="text-sm font-medium text-slate-900">{loc.name}</p>
                    <p className="text-xs text-slate-500">{loc.displayName}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!loading && suggestions.length === 0 && !serviceError && query.trim().length >= 2 && (
            <div className="px-3.5 py-2.5 text-xs text-slate-500">
              Nenhuma sugestão exata encontrada para "{query.trim()}".
            </div>
          )}

          <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              Base OpenStreetMap (Photon)
            </span>
            <button
              type="button"
              onClick={() => {
                setManualCity(query.trim());
                setManualMode(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0B3B60] hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              Inserir manualmente
            </button>
          </div>
        </div>
      )}

      {manualMode && (
        <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">
              Cadastro manual de destino
            </span>
            <button
              type="button"
              onClick={() => setManualMode(false)}
              className="text-xs text-slate-500 hover:text-slate-700"
            >
              Fechar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={manualCity}
              onChange={(e) => setManualCity(e.target.value)}
              placeholder="Cidade / Local"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={manualState}
              onChange={(e) => setManualState(e.target.value)}
              placeholder="Estado (ex: SP)"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={manualCountry}
              onChange={(e) => setManualCountry(e.target.value)}
              placeholder="País"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleApplyManual}
              className="px-3 py-1.5 bg-[#0B3B60] text-white text-xs font-medium rounded-md hover:bg-[#082F4F]"
            >
              Confirmar destino manual
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
