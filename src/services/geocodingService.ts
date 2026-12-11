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

const ALLOWED_PLACE_VALUES = new Set([
  'city',
  'town',
  'village',
  'municipality',
  'borough',
  'suburb',
  'district',
  'island',
]);

const ALLOWED_GENERAL_KEYS = new Set(['place', 'tourism', 'natural', 'leisure', 'aeroway']);

function scoreLocation(
  feat: PhotonFeature,
  normalizedQuery: string
): number {
  const props = feat.properties ?? {};
  const nameNorm = normalizeSearchText(
    props.name || props.city || props.town || props.village || ''
  );
  let score = 0;

  if (nameNorm === normalizedQuery) score += 100;
  else if (nameNorm.startsWith(normalizedQuery)) score += 60;
  else if (nameNorm.includes(normalizedQuery)) score += 25;

  if (props.osm_key === 'place') {
    score += 40;
    if (props.osm_value === 'city' || props.osm_value === 'municipality') score += 30;
    else if (props.osm_value === 'town') score += 20;
    else if (props.osm_value === 'village') score += 10;
  } else if (props.osm_key === 'tourism') {
    score += 25;
  }

  if (props.countrycode?.toUpperCase() === 'BR') {
    score += 12;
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
 * - Prioriza cidades/localidades com layers e ranking sem acentos.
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
  ): Promise<{ features: PhotonFeature[]; error?: string }> {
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

    if (!response.ok) {
      return {
        features: [],
        error:
          'Serviço de sugestão de destinos temporariamente indisponível. Você pode preencher o destino manualmente.',
      };
    }

    const data = (await response.json()) as PhotonResponse;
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

    const normalizedQuery = normalizeSearchText(trimmed);
    const cacheKey = `${mode}:${normalizedQuery}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return { locations: cached };
    }

    try {
      const primary = await this.queryPhoton(trimmed, mode === 'city', signal);
      if (primary.error) {
        return { locations: [], error: primary.error };
      }

      let rawFeatures = primary.features;

      // Se a busca estrita por cidade retornar vazia, tenta uma busca ampla (pontos turisticos/regioes)
      if (rawFeatures.length === 0 && mode === 'city') {
        const fallback = await this.queryPhoton(trimmed, false, signal);
        if (!fallback.error) {
          rawFeatures = fallback.features;
        }
      }

      const filtered = rawFeatures.filter((feat) => {
        const props = feat.properties ?? {};
        if (mode === 'city') {
          if (props.osm_key === 'place' && props.osm_value) {
            return ALLOWED_PLACE_VALUES.has(props.osm_value) || props.type === 'city' || props.type === 'locality';
          }
          return props.type === 'city' || props.type === 'locality' || ALLOWED_GENERAL_KEYS.has(props.osm_key || '');
        }
        return !props.osm_key || ALLOWED_GENERAL_KEYS.has(props.osm_key);
      });

      const candidates = (filtered.length > 0 ? filtered : rawFeatures)
        .slice()
        .sort((a, b) => scoreLocation(b, normalizedQuery) - scoreLocation(a, normalizedQuery));

      const seen = new Set<string>();
      const locations: DestinationLocation[] = [];

      for (const feat of candidates) {
        const props = feat.properties ?? {};
        const name = (
          props.name ||
          props.city ||
          props.town ||
          props.village ||
          ''
        ).trim();
        const city = (
          props.city ||
          props.town ||
          props.village ||
          props.municipality ||
          props.name ||
          ''
        ).trim();
        const state = (props.state || '').trim();
        const country = (props.country || '').trim();
        const countryCode = props.countrycode?.toUpperCase();
        const stateCode = resolveStateCode(state, countryCode);

        if (!name && !city) continue;

        const displayName = formatDestinationDisplayName({
          name: name || city,
          city,
          state,
          stateCode,
          country,
        });

        const dedupeKey = normalizeSearchText(displayName);
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const coords = feat.geometry?.coordinates;
        locations.push({
          id: props.osm_id ? `osm_${props.osm_id}` : generateId('dest'),
          name: name || city,
          city: city || name,
          state,
          stateCode,
          country,
          countryCode,
          displayName,
          lon: coords ? coords[0] : undefined,
          lat: coords ? coords[1] : undefined,
          isManual: false,
        });

        if (locations.length >= 8) break;
      }

      if (locations.length > 0) {
        this.cache.set(cacheKey, locations);
      }

      return { locations };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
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
