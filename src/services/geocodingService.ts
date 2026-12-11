import { DestinationLocation } from '../types/domain';
import { generateId } from '../repositories/localStorageDb';

export interface GeocodingProviderConfig {
  endpoint: string;
  lang: string;
  limit: number;
}

const DEFAULT_CONFIG: GeocodingProviderConfig = {
  endpoint: 'https://photon.komoot.io/api/',
  lang: 'pt',
  limit: 7,
};

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    osm_id?: number;
    name?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    state?: string;
    country?: string;
    osm_value?: string;
    type?: string;
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

export interface GeocodingSearchResult {
  locations: DestinationLocation[];
  error?: string;
}

/**
 * Servico isolado e configuravel de geolocalizacao compativel com OpenStreetMap (Photon).
 * Suporta cancelamento via AbortSignal e fallback manual em caso de indisponibilidade.
 */
export class GeocodingService {
  private config: GeocodingProviderConfig;

  constructor(config: Partial<GeocodingProviderConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  async searchDestinations(
    query: string,
    signal?: AbortSignal
  ): Promise<GeocodingSearchResult> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return { locations: [] };
    }

    const url = new URL(this.config.endpoint);
    url.searchParams.set('q', trimmed);
    url.searchParams.set('limit', String(this.config.limit));
    url.searchParams.set('lang', this.config.lang);
    // Prioriza resultados no Brasil mantendo busca global possivel
    url.searchParams.set('lat', '-14.2350');
    url.searchParams.set('lon', '-51.9253');

    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        signal,
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        return {
          locations: [],
          error:
            'Serviço de sugestão de destinos temporariamente indisponível. Você pode preencher o destino manualmente.',
        };
      }

      const data = (await response.json()) as PhotonResponse;
      const features = Array.isArray(data.features) ? data.features : [];

      const seen = new Set<string>();
      const locations: DestinationLocation[] = [];

      for (const feat of features) {
        const props = feat.properties ?? {};
        const name = props.name || props.city || props.town || props.village || '';
        const city =
          props.city || props.town || props.village || props.municipality || props.name || '';
        const state = props.state || '';
        const country = props.country || '';

        if (!name && !city) continue;

        const parts = [name];
        if (city && city !== name) parts.push(city);
        if (state) parts.push(state);
        if (country) parts.push(country);

        const displayName = parts.join(', ');
        const dedupeKey = displayName.toLowerCase();
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const coords = feat.geometry?.coordinates;
        locations.push({
          id: props.osm_id ? `osm_${props.osm_id}` : generateId('dest'),
          name,
          city: city || name,
          state,
          country,
          displayName,
          lon: coords ? coords[0] : undefined,
          lat: coords ? coords[1] : undefined,
          isManual: false,
        });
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
  country: string = 'Brasil'
): DestinationLocation {
  const cleanName = name.trim();
  const cleanCity = (city ?? cleanName).trim();
  const cleanState = (state ?? '').trim();
  const cleanCountry = country.trim();
  const parts = [cleanName];
  if (cleanCity && cleanCity !== cleanName) parts.push(cleanCity);
  if (cleanState) parts.push(cleanState);
  if (cleanCountry) parts.push(cleanCountry);

  return {
    id: generateId('dest'),
    name: cleanName,
    city: cleanCity,
    state: cleanState,
    country: cleanCountry,
    displayName: parts.join(', '),
    isManual: true,
  };
}

export const defaultGeocodingService = new GeocodingService();
