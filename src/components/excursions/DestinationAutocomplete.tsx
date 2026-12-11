import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useMapsLibrary} from '@vis.gl/react-google-maps';
import {Loader2, MapPin, Plus, X} from 'lucide-react';
import {DestinationLocation} from '../../types/domain';
import {
  createManualDestination,
  defaultGeocodingService,
  formatDestinationDisplayName,
  GeocodingSearchMode,
  resolveStateCode,
} from '../../services/geocodingService';
import {useGoogleMapsAvailable} from '../../lib/googleMapsContext';
import {useGooglePlaceAutocomplete} from '../../hooks/useGooglePlaceAutocomplete';
import {isGmpQuotaError, notifyGmpQuotaExceeded} from '../../lib/googleMapsQuota';

interface DestinationAutocompleteProps {
  label: string;
  required?: boolean;
  mode?: GeocodingSearchMode;
  value: DestinationLocation | null;
  onSelect: (location: DestinationLocation | null) => void;
  placeholder?: string;
  error?: string;
}

interface GooglePlacesBridgeProps {
  query: string;
  enabled: boolean;
  mode: GeocodingSearchMode;
  onStateChange: (state: {
    suggestions: google.maps.places.AutocompleteSuggestion[];
    isLoading: boolean;
    hasError: boolean;
    placesLib: google.maps.PlacesLibrary | null;
    resetSession: () => void;
  }) => void;
}

const GooglePlacesBridge: React.FC<GooglePlacesBridgeProps> = ({
  query,
  enabled,
  mode,
  onStateChange,
}) => {
  const placesLib = useMapsLibrary('places');
  const requestOptions = useMemo<Partial<google.maps.places.AutocompleteRequest>>(
    () => ({
      language: 'pt-BR',
      region: 'BR',
      includedPrimaryTypes: mode === 'city' ? ['(cities)'] : undefined,
    }),
    [mode]
  );

  const {suggestions, isLoading, error, resetSession} = useGooglePlaceAutocomplete(
    query,
    enabled,
    requestOptions
  );

  useEffect(() => {
    onStateChange({
      suggestions,
      isLoading,
      hasError: Boolean(error),
      placesLib,
      resetSession,
    });
  }, [suggestions, isLoading, error, placesLib, resetSession, onStateChange]);

  return null;
};

export function parseGooglePlaceToDestination(
  place: Pick<google.maps.places.Place, 'id' | 'displayName' | 'location' | 'addressComponents'>,
  fallbackLabel: string,
  mode: GeocodingSearchMode = 'city'
): DestinationLocation {
  const components = place.addressComponents ?? [];
  const findComp = (type: string) =>
    components.find((c) => c.types.includes(type));

  const localityComp =
    findComp('locality') ||
    findComp('postal_town') ||
    findComp('administrative_area_level_2');
  const stateComp = findComp('administrative_area_level_1');
  const countryComp = findComp('country');

  const rawDisplay = (place.displayName || '').trim();
  const cityText = (localityComp?.longText || '').trim();
  const name = (
    mode === 'city'
      ? cityText || rawDisplay || fallbackLabel
      : rawDisplay || cityText || fallbackLabel
  ).trim();
  const city = (cityText || (mode === 'city' ? name : '')).trim();
  const state = (stateComp?.longText || '').trim();
  const country = (countryComp?.longText || '').trim();
  const countryCode = countryComp?.shortText?.trim().toUpperCase() || undefined;
  const stateCode =
    (stateComp?.shortText && stateComp.shortText.length <= 4
      ? stateComp.shortText.toUpperCase()
      : undefined) || resolveStateCode(state, countryCode);

  const displayName = formatDestinationDisplayName({
    name,
    city,
    state,
    stateCode,
    country,
  });

  const loc = place.location as
    | { lat?: (() => number) | number; lng?: (() => number) | number }
    | null
    | undefined;
  const rawLat = typeof loc?.lat === 'function' ? loc.lat() : loc?.lat;
  const rawLng = typeof loc?.lng === 'function' ? loc.lng() : loc?.lng;
  const lat = typeof rawLat === 'number' && Number.isFinite(rawLat) ? rawLat : undefined;
  const lon = typeof rawLng === 'number' && Number.isFinite(rawLng) ? rawLng : undefined;

  return {
    id: place.id ? `gmp_${place.id}` : `gmp_${Date.now()}`,
    name,
    city: city || name,
    state,
    stateCode,
    country,
    countryCode,
    displayName,
    lat,
    lon,
    isManual: false,
  };
}

export const DestinationAutocomplete: React.FC<DestinationAutocompleteProps> = ({
  label,
  required = false,
  mode = 'city',
  value,
  onSelect,
  placeholder = 'Digite a cidade ou destino (ex: Presidente Prudente)...',
  error,
}) => {
  const hasGoogleMaps = useGoogleMapsAvailable();

  const [query, setQuery] = useState(value?.displayName || '');
  const [photonSuggestions, setPhotonSuggestions] = useState<DestinationLocation[]>([]);
  const [photonLoading, setPhotonLoading] = useState(false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [manualCity, setManualCity] = useState('');
  const [manualState, setManualState] = useState('');
  const [manualStateCode, setManualStateCode] = useState('');
  const [manualCountry, setManualCountry] = useState('Brasil');

  const [googleState, setGoogleState] = useState<{
    suggestions: google.maps.places.AutocompleteSuggestion[];
    isLoading: boolean;
    hasError: boolean;
    placesLib: google.maps.PlacesLibrary | null;
    resetSession: () => void;
  }>({
    suggestions: [],
    isLoading: false,
    hasError: false,
    placesLib: null,
    resetSession: () => {},
  });
  const [selectingGooglePlace, setSelectingGooglePlace] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const photonSeqRef = useRef(0);
  const googleSelectSeqRef = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const prevValueDisplayRef = useRef<string | undefined>(value?.displayName);

  useEffect(() => {
    if (value) {
      setQuery(value.displayName);
      prevValueDisplayRef.current = value.displayName;
    } else if (prevValueDisplayRef.current !== undefined) {
      setQuery((current) =>
        current === prevValueDisplayRef.current ? '' : current
      );
      prevValueDisplayRef.current = undefined;
    }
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

  const shouldSearchActive =
    dropdownOpen &&
    !manualMode &&
    query.trim().length >= 2 &&
    !(value && query.trim() === value.displayName);

  const useGoogleActive =
    hasGoogleMaps && Boolean(googleState.placesLib) && !googleState.hasError;

  // Fallback para OpenStreetMap (Photon) caso Google Places nao esteja ativo ou tenha erro
  useEffect(() => {
    const trimmed = query.trim();
    if (!shouldSearchActive || useGoogleActive) {
      photonSeqRef.current++;
      abortRef.current?.abort();
      setPhotonSuggestions([]);
      setPhotonLoading(false);
      return;
    }

    const seq = ++photonSeqRef.current;
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setPhotonLoading(true);
      setServiceError(null);

      const res = await defaultGeocodingService.searchDestinations(
        trimmed,
        controller.signal,
        mode
      );
      if (!controller.signal.aborted && photonSeqRef.current === seq) {
        setPhotonSuggestions(res.locations);
        setServiceError(res.error || null);
        setPhotonLoading(false);
      }
    }, 350);

    return () => {
      photonSeqRef.current++;
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query, shouldSearchActive, useGoogleActive, mode]);

  const handleChooseSuggestion = (loc: DestinationLocation) => {
    onSelect(loc);
    setQuery(loc.displayName);
    setDropdownOpen(false);
    setManualMode(false);
  };

  const handleChooseGoogleSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    if (!suggestion.placePrediction) return;
    const selectSeq = ++googleSelectSeqRef.current;
    setSelectingGooglePlace(true);
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'addressComponents'],
      });
      if (googleSelectSeqRef.current !== selectSeq) return;
      const loc = parseGooglePlaceToDestination(
        place,
        suggestion.placePrediction.text?.text || query.trim(),
        mode
      );
      googleState.resetSession();
      handleChooseSuggestion(loc);
    } catch (err) {
      if (googleSelectSeqRef.current !== selectSeq) return;
      if (isGmpQuotaError(err)) {
        notifyGmpQuotaExceeded();
      }
      setServiceError(
        'Não foi possível obter detalhes da localidade no Google Maps. Tente novamente ou insira manualmente.'
      );
      console.error('Place detail fetch failed:', err);
    } finally {
      if (googleSelectSeqRef.current === selectSeq) {
        setSelectingGooglePlace(false);
      }
    }
  };

  const handleApplyManual = () => {
    const nameToUse = manualCity.trim() || query.trim();
    if (!nameToUse) return;
    const loc = createManualDestination(
      nameToUse,
      nameToUse,
      manualState.trim(),
      manualCountry.trim() || 'Brasil',
      manualStateCode.trim()
    );
    onSelect(loc);
    setQuery(loc.displayName);
    setManualMode(false);
    setDropdownOpen(false);
  };

  const loading =
    selectingGooglePlace ||
    (useGoogleActive ? googleState.isLoading : photonLoading);

  return (
    <div ref={containerRef} className="relative">
      {hasGoogleMaps && (
        <GooglePlacesBridge
          query={query}
          enabled={shouldSearchActive && !googleState.hasError}
          mode={mode}
          onStateChange={setGoogleState}
        />
      )}

      {label && (
        <label className="block text-xs font-medium text-slate-300 mb-1">
          {label}
          {required && <span className="text-red-400"> *</span>}
        </label>
      )}

      <div className="relative">
        <MapPin className="w-4 h-4 text-sky-400/80 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          placeholder={placeholder}
          onFocus={() => setDropdownOpen(true)}
          onChange={(e) => {
            const next = e.target.value;
            googleSelectSeqRef.current++;
            setSelectingGooglePlace(false);
            setQuery(next);
            setDropdownOpen(true);
            if (value && next !== value.displayName) {
              onSelect(null);
            }
          }}
          className={`odyssey-input pl-10 pr-10 ${error ? 'border-red-400/70' : ''}`}
        />
        {loading ? (
          <Loader2 className="w-4 h-4 text-sky-400 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        ) : (
          query && (
            <button
              type="button"
              onClick={() => {
                googleSelectSeqRef.current++;
                photonSeqRef.current++;
                abortRef.current?.abort();
                setSelectingGooglePlace(false);
                setQuery('');
                onSelect(null);
                setPhotonSuggestions([]);
                googleState.resetSession();
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
              aria-label="Limpar destino"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )
        )}
      </div>

      {value && (
        <p className="mt-1 text-[11px] text-slate-400">
          Localidade: <span className="font-medium text-slate-200">{value.displayName}</span>
          {value.lat !== undefined && value.lon !== undefined && (
            <span className="font-mono">
              {' '}
              · {value.lat.toFixed(4)}, {value.lon.toFixed(4)}
            </span>
          )}
          {value.isManual && ' · Cadastro manual'}
        </p>
      )}

      {!value && query.trim().length > 0 && !manualMode && (
        <p className="mt-1 text-[11px] text-amber-300">
          Selecione uma sugestão da lista ou confirme como cadastro manual para salvar os dados geográficos.
        </p>
      )}

      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}

      {dropdownOpen && (query.trim().length >= 2 || serviceError) && !manualMode && (
        <div className="absolute z-30 mt-1 w-full bg-slate-950/95 backdrop-blur-xl border border-white/15 rounded-xl shadow-2xl overflow-hidden">
          {loading && (
            <div className="px-3.5 py-2.5 text-xs text-slate-400 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
              Buscando sugestões reais de localidades...
            </div>
          )}

          {!loading && serviceError && (
            <div className="px-3.5 py-2.5 text-xs text-amber-200 bg-amber-500/15 border-b border-amber-400/20">
              {serviceError}
            </div>
          )}

          {!loading && useGoogleActive && googleState.suggestions.length > 0 && (
            <ul className="max-h-60 overflow-y-auto divide-y divide-white/10">
              {googleState.suggestions.map((suggestion, idx) => {
                const pred = suggestion.placePrediction;
                if (!pred) return null;
                const mainText = pred.mainText?.text || pred.text?.text || '';
                const secondaryText = pred.secondaryText?.text || '';
                return (
                  <li key={pred.placeId || `${mainText}_${idx}`}>
                    <button
                      type="button"
                      onClick={() => void handleChooseGoogleSuggestion(suggestion)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-sky-500/15 transition-colors"
                    >
                      <p className="text-sm font-medium text-white">
                        {mainText}
                      </p>
                      {secondaryText && (
                        <p className="text-xs text-slate-400">{secondaryText}</p>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {!loading && !useGoogleActive && photonSuggestions.length > 0 && (
            <ul className="max-h-60 overflow-y-auto divide-y divide-white/10">
              {photonSuggestions.map((loc) => (
                <li key={loc.id}>
                  <button
                    type="button"
                    onClick={() => handleChooseSuggestion(loc)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-sky-500/15 transition-colors"
                  >
                    <p className="text-sm font-medium text-white">
                      {loc.name}
                      {loc.stateCode && (
                        <span className="ml-1.5 text-xs font-mono text-sky-400">
                          ({loc.stateCode})
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-400">{loc.displayName}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!loading &&
            ((useGoogleActive && googleState.suggestions.length === 0) ||
              (!useGoogleActive && photonSuggestions.length === 0)) &&
            !serviceError &&
            query.trim().length >= 2 && (
              <div className="px-3.5 py-2.5 text-xs text-slate-300">
                {mode === 'city'
                  ? `Nenhuma cidade confiável encontrada para "${query.trim()}". Use "Inserir manualmente" abaixo.`
                  : `Nenhuma localidade encontrada para "${query.trim()}". Use "Inserir manualmente" abaixo.`}
              </div>
            )}

          <div className="px-3.5 py-2 bg-white/[0.04] border-t border-white/10 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">
              {useGoogleActive ? 'Google Maps · Places' : 'OpenStreetMap · Photon'}
            </span>
            <button
              type="button"
              onClick={() => {
                setManualCity(query.trim());
                setManualMode(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              Inserir manualmente
            </button>
          </div>
        </div>
      )}

      {manualMode && (
        <div className="mt-2 p-3 bg-white/[0.04] border border-white/15 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">
              Cadastro manual de localidade
            </span>
            <button
              type="button"
              onClick={() => setManualMode(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Fechar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              value={manualCity}
              onChange={(e) => setManualCity(e.target.value)}
              placeholder="Cidade / Localidade"
              className="odyssey-input text-xs sm:col-span-2"
            />
            <input
              type="text"
              value={manualState}
              onChange={(e) => setManualState(e.target.value)}
              placeholder="Estado (ex: São Paulo)"
              className="odyssey-input text-xs"
            />
            <input
              type="text"
              maxLength={4}
              value={manualStateCode}
              onChange={(e) => setManualStateCode(e.target.value.toUpperCase())}
              placeholder="UF (ex: SP)"
              className="odyssey-input text-xs font-mono"
            />
            <input
              type="text"
              value={manualCountry}
              onChange={(e) => setManualCountry(e.target.value)}
              placeholder="País"
              className="odyssey-input text-xs sm:col-span-2"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleApplyManual}
              className="odyssey-btn-primary h-8 px-3 text-xs"
            >
              Confirmar localidade manual
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
