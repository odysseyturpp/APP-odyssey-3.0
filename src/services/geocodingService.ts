import { DestinationLocation } from '../types/domain';
import { generateId } from '../repositories/localStorageDb';

export type GeocodingSearchMode = 'city' | 'place';

export interface GeocodingProviderConfig {
  endpoint: string;
  lang: 'default' | 'en' | 'de' | 'fr';
  limit: number;
}

const DEFAULT_CONFIG: GeocodingProviderConfig = {
  endpoint: 'https://photon.komoot.io/api/',
  lang: 'default',
  limit: 12,
};

const BR_STATE_CODES: Record<string, string> = {
  acre: 'AC',
  alagoas: 'AL',
  amapa: 'AP',
  amazonas: 'AM',
  bahia: 'BA',
  ceara: 'CE',
  'distrito federal': 'DF',
  'espirito santo': 'ES',
  goias: 'GO',
  maranhao: 'MA',
  'mato grosso': 'MT',
  'mato grosso do sul': 'MS',
  'minas gerais': 'MG',
  para: 'PA',
  paraiba: 'PB',
  parana: 'PR',
  pernambuco: 'PE',
  piaui: 'PI',
  'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN',
  'rio grande do sul': 'RS',
  rondonia: 'RO',
  roraima: 'RR',
  'santa catarina': 'SC',
  'sao paulo': 'SP',
  sergipe: 'SE',
  tocantins: 'TO',
};

export function normalizeSearchText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function resolveStateCode(
  state: string,
  countryCode?: string
): string | undefined {
  if (!state) return undefined;
  const trimmed = state.trim();
  if (/^[A-Za-z]{2}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const normalized = normalizeSearchText(trimmed);
  if (!countryCode || countryCode.toUpperCase() === 'BR') {
    return BR_STATE_CODES[normalized];
  }
  return undefined;
}

export function formatDestinationDisplayName(params: {
  name: string;
  city?: string;
  state?: string;
  stateCode?: string;
  country?: string;
}): string {
  const parts: string[] = [params.name.trim()];
  if (
    params.city &&
    normalizeSearchText(params.city) !== normalizeSearchText(params.name)
  ) {
    parts.push(params.city.trim());
  }
  if (params.state) {
    const stateLabel = params.stateCode
      ? `${params.state.trim()} (${params.stateCode})`
      : params.state.trim();
    parts.push(stateLabel);
  }
  if (params.country) {
    parts.push(params.country.trim());
  }
  return parts.filter(Boolean).join(' — ');
}

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    type?: string;
    name?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    state?: string;
    country?: string;
    countrycode?: string;
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

export interface GeocodingSearchResult {
  locations: DestinationLocation[];
  error?: string;
}

const ALLOWED_CITY_PLACE_VALUES = new Set([
  'city',
  'town',
  'village',
  'municipality',
]);

const REJECTED_CITY_VALUES = new Set([
  'suburb',
  'borough',
  'district',
  'neighbourhood',
  'neighborhood',
  'quarter',
  'city_block',
  'hamlet',
  'isolated_dwelling',
  'farm',
  'allotments',
  'island',
  'islet',
  'archipelago',
  'region',
  'county',
  'state',
  'country',
  'continent',
  'street',
  'house',
  'road',
  'residential',
]);

const REJECTED_CITY_KEYS = new Set([
  'highway',
  'amenity',
  'shop',
  'building',
  'tourism',
  'leisure',
  'natural',
  'aeroway',
  'railway',
  'waterway',
  'landuse',
  'man_made',
  'office',
  'craft',
  'emergency',
  'healthcare',
]);

const ALLOWED_GENERAL_KEYS = new Set(['place', 'tourism', 'natural', 'leisure', 'aeroway']);

function isValidCityFeature(feat: PhotonFeature): boolean {
  const props = feat.properties ?? {};
  const osmKey = (props.osm_key || '').toLowerCase();
  const osmValue = (props.osm_value || '').toLowerCase();
  const featType = (props.type || '').toLowerCase();

  if (REJECTED_CITY_KEYS.has(osmKey)) return false;
  if (REJECTED_CITY_VALUES.has(osmValue) || REJECTED_CITY_VALUES.has(featType)) {
    return false;
  }

  if (osmKey === 'place') {
    if (ALLOWED_CITY_PLACE_VALUES.has(osmValue)) return true;
    if (osmValue === 'locality') {
      return Boolean(props.city || props.town || props.village || props.municipality || props.name);
    }
    if (!osmValue && (featType === 'city' || featType === 'locality')) {
      return Boolean(props.city || props.town || props.village || props.municipality || props.name);
    }
    return false;
  }

  if (osmKey === 'boundary' && osmValue === 'administrative') {
    return Boolean(props.city || props.town || props.village || props.municipality || featType === 'city');
  }

  // Sem osm_key explicito (ex.: respostas simplificadas): aceita somente se type/campos indicarem cidade
  if (!osmKey && (featType === 'city' || featType === 'town' || featType === 'village' || featType === 'municipality')) {
    return Boolean(props.city || props.town || props.village || props.municipality || props.name);
  }

  return false;
}

function isValidPlaceFeature(feat: PhotonFeature): boolean {
  const props = feat.properties ?? {};
  const osmKey = (props.osm_key || '').toLowerCase();
  const osmValue = (props.osm_value || '').toLowerCase();
  if (osmKey === 'highway' && (osmValue === 'residential' || osmValue === 'service')) {
    return false;
  }
  return !osmKey || ALLOWED_GENERAL_KEYS.has(osmKey) || osmKey === 'boundary';
}

function extractValidCoordinates(coords?: [number, number]): { lat?: number; lon?: number } {
  if (!Array.isArray(coords) || coords.length < 2) return {};
  const [lon, lat] = coords;
  if (
    typeof lon !== 'number' ||
    typeof lat !== 'number' ||
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    Math.abs(lon) > 180 ||
    Math.abs(lat) > 90
  ) {
    return {};
  }
  return { lon, lat };
}

function scoreLocation(
  feat: PhotonFeature,
  normalizedQuery: string
): number {
  const props = feat.properties ?? {};
  const nameNorm = normalizeSearchText(
    props.name || props.city || props.town || props.village || props.municipality || ''
  );
  let score = 0;

  if (nameNorm === normalizedQuery) score += 120;
  else if (nameNorm.startsWith(normalizedQuery)) score += 70;
  else if (nameNorm.includes(normalizedQuery)) score += 30;

  if (props.osm_key === 'place') {
    score += 40;
    if (props.osm_value === 'city') score += 50;
    else if (props.osm_value === 'town') score += 40;
    else if (props.osm_value === 'village') score += 30;
    else if (props.osm_value === 'municipality') score += 25;
    else if (props.osm_value === 'locality') score += 15;
  } else if (props.type === 'city') {
    score += 45;
  } else if (props.osm_key === 'tourism') {
    score += 20;
  }

  if (props.state) score += 4;
  if (props.country) score += 4;

  if (props.countrycode?.toUpperCase() === 'BR') {
    score += 8;
  }

  return score;
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

/**
 * Servico isolado e configuravel de geolocalizacao compativel com OpenStreetMap (Photon).
 * - Utiliza lang=default (compativel com Photon API).
 * - Em modo 'city', aceita apenas cidades/vilas/municipios reais (rejeita bairros, ruas e POIs sem fallback permissivo).
 * - Suporta cancelamento via AbortSignal, cache de sessao e fallback manual.
 */
export class GeocodingService {
  private config: GeocodingProviderConfig;
  private fetchFn: FetchLike;
  private cache = new Map<string, DestinationLocation[]>();

  constructor(
    config: Partial<GeocodingProviderConfig> = {},
    fetchFn: FetchLike = (url, init) => fetch(url, init)
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.fetchFn = fetchFn;
  }

  private async queryPhoton(
    trimmedQuery: string,
    useCityLayer: boolean,
    signal?: AbortSignal
  ): Promise<{ features: PhotonFeature[]; error?: string; aborted?: boolean }> {
    const url = new URL(this.config.endpoint);
    url.searchParams.set('q', trimmedQuery);
    url.searchParams.set('limit', String(this.config.limit));
    if (this.config.lang && this.config.lang !== 'default') {
      url.searchParams.set('lang', this.config.lang);
    }
    if (useCityLayer) {
      url.searchParams.append('layer', 'city');
      url.searchParams.append('layer', 'locality');
    }

    const response = await this.fetchFn(url.toString(), {
      method: 'GET',
      signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (signal?.aborted) {
      return { features: [], aborted: true };
    }

    if (!response.ok) {
      return {
        features: [],
        error:
          'Serviço de sugestão de destinos temporariamente indisponível. Você pode preencher o destino manualmente.',
      };
    }

    const data = (await response.json()) as PhotonResponse;
    if (signal?.aborted) {
      return { features: [], aborted: true };
    }

    return {
      features: Array.isArray(data.features) ? data.features : [],
    };
  }

  async searchDestinations(
    query: string,
    signal?: AbortSignal,
    mode: GeocodingSearchMode = 'city'
  ): Promise<GeocodingSearchResult> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return { locations: [] };
    }
    if (signal?.aborted) {
      return { locations: [] };
    }

    const normalizedQuery = normalizeSearchText(trimmed);
    const cacheKey = `${mode}:${normalizedQuery}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return { locations: cached };
    }

    try {
      const primary = await this.queryPhoton(trimmed, mode === 'city', signal);
      if (primary.aborted || signal?.aborted) {
        return { locations: [] };
      }
      if (primary.error) {
        return { locations: [], error: primary.error };
      }

      const rawFeatures = primary.features;

      // Filtragem estrita sem fallback permissivo para rawFeatures
      const filtered = rawFeatures.filter((feat) =>
        mode === 'city' ? isValidCityFeature(feat) : isValidPlaceFeature(feat)
      );

      const candidates = filtered
        .slice()
        .sort((a, b) => scoreLocation(b, normalizedQuery) - scoreLocation(a, normalizedQuery));

      const seen = new Set<string>();
      const locations: DestinationLocation[] = [];

      for (const feat of candidates) {
        const props = feat.properties ?? {};
        const osmValue = (props.osm_value || '').toLowerCase();
        const featType = (props.type || '').toLowerCase();
        const isSettlementName =
          ALLOWED_CITY_PLACE_VALUES.has(osmValue) ||
          osmValue === 'locality' ||
          featType === 'city';

        const name = (
          props.name ||
          props.city ||
          props.town ||
          props.village ||
          props.municipality ||
          ''
        ).trim();
        const city = (
          props.city ||
          props.town ||
          props.village ||
          props.municipality ||
          (mode === 'city' && isSettlementName ? props.name : '') ||
          ''
        ).trim();
        const state = (props.state || '').trim();
        const country = (props.country || '').trim();
        const countryCode = props.countrycode?.trim().toUpperCase() || undefined;
        const stateCode = resolveStateCode(state, countryCode);

        if (!name || (mode === 'city' && !city)) continue;

        const displayName = formatDestinationDisplayName({
          name,
          city,
          state,
          stateCode,
          country,
        });

        const dedupeKey = normalizeSearchText(displayName);
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const { lat, lon } = extractValidCoordinates(feat.geometry?.coordinates);
        locations.push({
          id: props.osm_id ? `osm_${props.osm_id}` : generateId('dest'),
          name,
          city: city || name,
          state,
          stateCode,
          country,
          countryCode,
          displayName,
          lon,
          lat,
          isManual: false,
        });

        if (locations.length >= 8) break;
      }

      if (signal?.aborted) {
        return { locations: [] };
      }

      if (locations.length > 0) {
        this.cache.set(cacheKey, locations);
      }

      return { locations };
    } catch (err) {
      if (
        signal?.aborted ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        return { locations: [] };
      }
      return {
        locations: [],
        error:
          'Não foi possível consultar o serviço de localização (verifique sua conexão). Use o cadastro manual.',
      };
    }
  }
}

export function createManualDestination(
  name: string,
  city?: string,
  state?: string,
  country: string = 'Brasil',
  stateCode?: string
): DestinationLocation {
  const cleanName = name.trim();
  const cleanCity = (city ?? cleanName).trim();
  const cleanState = (state ?? '').trim();
  const cleanCountry = country.trim();
  const resolvedCode =
    stateCode?.trim().toUpperCase() ||
    resolveStateCode(cleanState, cleanCountry.toLowerCase() === 'brasil' ? 'BR' : undefined);

  const displayName = formatDestinationDisplayName({
    name: cleanName,
    city: cleanCity,
    state: cleanState,
    stateCode: resolvedCode,
    country: cleanCountry,
  });

  return {
    id: generateId('dest'),
    name: cleanName,
    city: cleanCity,
    state: cleanState,
    stateCode: resolvedCode,
    country: cleanCountry,
    displayName,
    isManual: true,
  };
}

export const defaultGeocodingService = new GeocodingService();
