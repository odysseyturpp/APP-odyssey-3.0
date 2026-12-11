import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {Clock, MapPin, Navigation, Route as RouteIcon} from 'lucide-react';
import {Excursion} from '../../types/domain';
import {useGoogleMapsAvailable} from '../../lib/googleMapsContext';
import {isGmpQuotaError, notifyGmpQuotaExceeded} from '../../lib/googleMapsQuota';

interface ExcursionMapCardProps {
  excursion: Excursion;
}

interface ResolvedPoint {
  id: string;
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
  kind: 'origin' | 'primary' | 'secondary';
}

interface RouteMetrics {
  distanceMeters: number;
  durationMillis: number;
}

// Cache de sessao em memoria para evitar consultas repetidas ao Places Search
const sessionTextSearchCache: Record<string, {lat: number; lng: number; address: string} | null> = {};

function useAdvancedMarkerRef() {
  const [marker, setMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const refCallback = useCallback(
    (m: google.maps.marker.AdvancedMarkerElement | null) => {
      setMarker(m);
    },
    []
  );
  return [refCallback, marker] as const;
}

const ExcursionPinMarker: React.FC<{
  point: ResolvedPoint;
}> = ({point}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  const pinStyles =
    point.kind === 'primary'
      ? {background: '#0B3B60', borderColor: '#06233B', glyphColor: '#FFFFFF'}
      : point.kind === 'origin'
        ? {background: '#059669', borderColor: '#065F46', glyphColor: '#FFFFFF'}
        : {background: '#0284C7', borderColor: '#0369A1', glyphColor: '#FFFFFF'};

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{lat: point.lat, lng: point.lng}}
        title={point.label}
        onClick={() => setOpen(true)}
      >
        <Pin
          background={pinStyles.background}
          borderColor={pinStyles.borderColor}
          glyphColor={pinStyles.glyphColor}
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={240}
          onCloseClick={() => setOpen(false)}
        >
          <div className="p-1 text-xs text-slate-800 space-y-0.5">
            <p className="font-semibold text-[#0B1F33]">{point.label}</p>
            <p className="text-slate-600">{point.subtitle}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

const ExcursionRouteOverlay: React.FC<{
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  intermediatesKey: string;
  intermediatePoints: Array<{lat: number; lng: number}>;
  onRouteMetrics: (metrics: RouteMetrics | null) => void;
}> = ({
  originLat,
  originLng,
  destLat,
  destLng,
  intermediatesKey,
  intermediatePoints,
  onRouteMetrics,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ComputeRoutesPromise;
  } | null>(null);
  const onMetricsRef = useRef(onRouteMetrics);
  const intermediatesRef = useRef(intermediatePoints);

  useEffect(() => {
    onMetricsRef.current = onRouteMetrics;
    intermediatesRef.current = intermediatePoints;
  });

  useEffect(() => {
    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${originLat},${originLng}|${intermediatesKey}|${destLat},${destLng}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: {lat: originLat, lng: originLng},
        destination: {lat: destLat, lng: destLng},
        intermediates:
          intermediatesRef.current.length > 0
            ? intermediatesRef.current.map((pt) => ({
                location: {lat: pt.lat, lng: pt.lng},
              }))
            : undefined,
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = {key: requestKey, promise: activePromise};
    }

    activePromise
      .then(({routes}) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) {
          onMetricsRef.current(null);
          return;
        }
        const route = routes[0];
        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#0B3B60',
            strokeOpacity: 0.9,
            strokeWeight: 4,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (route.viewport) {
          map.fitBounds(route.viewport);
        }

        if (
          typeof route.distanceMeters === 'number' &&
          typeof route.durationMillis === 'number'
        ) {
          onMetricsRef.current({
            distanceMeters: route.distanceMeters,
            durationMillis: route.durationMillis,
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (isGmpQuotaError(err)) {
          notifyGmpQuotaExceeded();
        }
        onMetricsRef.current(null);
        console.error('Route calculation error:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng, intermediatesKey]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

const MapBoundsSync: React.FC<{pointsKey: string; points: ResolvedPoint[]}> = ({
  pointsKey,
  points,
}) => {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const pointsRef = useRef(points);

  useEffect(() => {
    pointsRef.current = points;
  });

  useEffect(() => {
    if (!map || !coreLib || pointsRef.current.length === 0) return;
    if (pointsRef.current.length === 1) {
      map.setCenter({
        lat: pointsRef.current[0].lat,
        lng: pointsRef.current[0].lng,
      });
      map.setZoom(11);
      return;
    }
    const bounds = new coreLib.LatLngBounds();
    pointsRef.current.forEach((p) => bounds.extend({lat: p.lat, lng: p.lng}));
    map.fitBounds(bounds);
  }, [map, coreLib, pointsKey]);

  return null;
};

const ExcursionMapInner: React.FC<ExcursionMapCardProps> = ({excursion}) => {
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const [resolvedOrigin, setResolvedOrigin] = useState<{
    lat: number;
    lng: number;
    address: string;
  } | null>(null);
  const [resolvedPrimary, setResolvedPrimary] = useState<{
    lat: number;
    lng: number;
    address: string;
  } | null>(null);
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);
  const resolvedLookupKeyRef = useRef<string | null>(null);

  const primaryLat = excursion.primaryDestination?.lat;
  const primaryLng = excursion.primaryDestination?.lon;
  const primaryName = excursion.primaryDestination?.displayName || excursion.name;
  const originCity = (excursion.originCity || '').trim();

  // Resolve coordenadas reais via Places Search (New) apenas quando faltam lat/lon no registro
  useEffect(() => {
    if (!placesLib) return;

    const needsPrimary =
      primaryLat === undefined && primaryLng === undefined && Boolean(primaryName);
    const needsOrigin = Boolean(originCity);
    const lookupKey = `${needsPrimary ? primaryName : ''}|${needsOrigin ? originCity : ''}`;
    if (!lookupKey || lookupKey === '|') return;
    if (resolvedLookupKeyRef.current === lookupKey) return;
    resolvedLookupKeyRef.current = lookupKey;

    let cancelled = false;

    const searchOne = async (query: string) => {
      if (query in sessionTextSearchCache) {
        return sessionTextSearchCache[query];
      }
      try {
        const res = await placesLib.Place.searchByText({
          textQuery: query,
          fields: ['location', 'displayName', 'formattedAddress'],
          maxResultCount: 1,
          language: 'pt-BR',
          region: 'BR',
        });
        const first = res.places?.[0];
        if (first?.location) {
          const val = {
            lat: first.location.lat(),
            lng: first.location.lng(),
            address: first.formattedAddress || first.displayName || query,
          };
          sessionTextSearchCache[query] = val;
          return val;
        }
        sessionTextSearchCache[query] = null;
        return null;
      } catch (err) {
        if (isGmpQuotaError(err)) {
          notifyGmpQuotaExceeded();
        }
        sessionTextSearchCache[query] = null;
        return null;
      }
    };

    const run = async () => {
      if (needsPrimary) {
        const p = await searchOne(primaryName);
        if (!cancelled && p) setResolvedPrimary(p);
      }
      if (needsOrigin) {
        const o = await searchOne(originCity);
        if (!cancelled && o) setResolvedOrigin(o);
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [placesLib, primaryLat, primaryLng, primaryName, originCity]);

  const points = useMemo<ResolvedPoint[]>(() => {
    const list: ResolvedPoint[] = [];

    if (resolvedOrigin && originCity) {
      list.push({
        id: 'origin',
        label: `Origem: ${originCity}`,
        subtitle: resolvedOrigin.address,
        lat: resolvedOrigin.lat,
        lng: resolvedOrigin.lng,
        kind: 'origin',
      });
    }

    const pLat = primaryLat ?? resolvedPrimary?.lat;
    const pLng = primaryLng ?? resolvedPrimary?.lng;
    if (typeof pLat === 'number' && typeof pLng === 'number') {
      list.push({
        id: 'primary',
        label: excursion.primaryDestination?.name || excursion.name,
        subtitle:
          excursion.primaryDestination?.displayName ||
          resolvedPrimary?.address ||
          'Destino principal',
        lat: pLat,
        lng: pLng,
        kind: 'primary',
      });
    }

    excursion.additionalDestinations.forEach((dest) => {
      if (typeof dest.lat === 'number' && typeof dest.lon === 'number') {
        list.push({
          id: dest.id,
          label: dest.name,
          subtitle: dest.displayName,
          lat: dest.lat,
          lng: dest.lon,
          kind: 'secondary',
        });
      }
    });

    return list;
  }, [
    resolvedOrigin,
    originCity,
    primaryLat,
    primaryLng,
    resolvedPrimary,
    excursion.primaryDestination,
    excursion.name,
    excursion.additionalDestinations,
  ]);

  const originPoint = points.find((p) => p.kind === 'origin');
  const primaryPoint = points.find((p) => p.kind === 'primary');
  const secondaryPoints = points.filter((p) => p.kind === 'secondary');
  const intermediatesKey = secondaryPoints
    .map((p) => `${p.lat},${p.lng}`)
    .join(';');
  const pointsKey = points.map((p) => `${p.id}:${p.lat},${p.lng}`).join('|');

  if (
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <section className="content-band">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <MapPin className="w-4 h-4 text-sky-400" />
          <span>
            Não foi possível carregar o mapa interativo no momento. Os dados geográficos da excursão permanecem salvos.
          </span>
        </div>
      </section>
    );
  }

  const defaultCenter = primaryPoint
    ? {lat: primaryPoint.lat, lng: primaryPoint.lng}
    : originPoint
      ? {lat: originPoint.lat, lng: originPoint.lng}
      : {lat: -23.5505, lng: -46.6333};

  const formatDistance = (meters: number) => {
    const km = meters / 1000;
    return `${km.toLocaleString('pt-BR', {maximumFractionDigits: 1})} km`;
  };

  const formatDuration = (ms: number) => {
    const totalMinutes = Math.round(ms / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours === 0) return `${minutes} min`;
    return `${hours}h ${String(minutes).padStart(2, '0')}min`;
  };

  return (
    <section className="content-band space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/25 text-sky-400 flex items-center justify-center shrink-0">
            <Navigation className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Mapa do destino e rota rodoviária
            </h3>
            <p className="text-xs text-slate-400">
              {originPoint && primaryPoint
                ? `${originCity} → ${excursion.primaryDestination?.name || excursion.name}`
                : primaryPoint
                  ? excursion.primaryDestination?.displayName || excursion.name
                  : 'Localização dos destinos cadastrados'}
            </p>
          </div>
        </div>

        {routeMetrics && (
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-sky-300 tabular-nums">
              <RouteIcon className="w-3.5 h-3.5" />
              {formatDistance(routeMetrics.distanceMeters)}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-200 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              {formatDuration(routeMetrics.durationMillis)}
            </span>
          </div>
        )}
      </div>

      {points.length === 0 ? (
        <div className="h-44 rounded-xl border border-dashed border-white/15 bg-white/[0.02] flex flex-col items-center justify-center text-center px-4">
          <MapPin className="w-6 h-6 text-slate-500 mb-2" />
          <p className="text-xs font-medium text-slate-200">
            Localização sem coordenadas carregadas
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Edite a excursão e selecione o destino na busca automática para visualizar o mapa e a rota.
          </p>
        </div>
      ) : (
        <div className="h-[340px] w-full rounded-xl overflow-hidden border border-white/15">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={defaultCenter}
            defaultZoom={10}
            gestureHandling="cooperative"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{width: '100%', height: '100%'}}
          >
            {points.map((pt) => (
              <ExcursionPinMarker key={pt.id} point={pt} />
            ))}

            {originPoint && primaryPoint ? (
              <ExcursionRouteOverlay
                originLat={originPoint.lat}
                originLng={originPoint.lng}
                destLat={primaryPoint.lat}
                destLng={primaryPoint.lng}
                intermediatesKey={intermediatesKey}
                intermediatePoints={secondaryPoints.map((p) => ({
                  lat: p.lat,
                  lng: p.lng,
                }))}
                onRouteMetrics={setRouteMetrics}
              />
            ) : (
              <MapBoundsSync pointsKey={pointsKey} points={points} />
            )}
          </GoogleMap>
        </div>
      )}

      {points.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
          {originPoint && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              Origem ({originCity})
            </span>
          )}
          {primaryPoint && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
              Destino principal
            </span>
          )}
          {secondaryPoints.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
              Destinos adicionais ({secondaryPoints.length})
            </span>
          )}
        </div>
      )}
    </section>
  );
};

export const ExcursionMapCard: React.FC<ExcursionMapCardProps> = ({excursion}) => {
  const hasApiKey = useGoogleMapsAvailable();
  if (!hasApiKey) return null;
  return <ExcursionMapInner excursion={excursion} />;
};
