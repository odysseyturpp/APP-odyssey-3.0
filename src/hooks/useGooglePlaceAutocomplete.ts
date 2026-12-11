import {useCallback, useEffect, useRef, useState} from 'react';
import {useMapsLibrary} from '@vis.gl/react-google-maps';
import {isGmpQuotaError, notifyGmpQuotaExceeded} from '../lib/googleMapsQuota';

export type UseGooglePlaceAutocompleteReturn = {
  suggestions: google.maps.places.AutocompleteSuggestion[];
  isLoading: boolean;
  error: Error | null;
  isReady: boolean;
  retry: () => void;
  resetSession: () => void;
};

function serializeAutocompleteOptions(
  opts: Partial<google.maps.places.AutocompleteRequest>
): string {
  return [
    opts.language ?? '',
    opts.region ?? '',
    opts.includedPrimaryTypes?.join(',') ?? '',
    opts.includedRegionCodes?.join(',') ?? '',
  ].join('|');
}

/**
 * Hook moderno para Autocomplete usando Places API (New) via @vis.gl/react-google-maps,
 * com AutocompleteSessionToken, debounce e deduplicacao por chave de requisicao.
 */
export function useGooglePlaceAutocomplete(
  inputString: string,
  enabled: boolean,
  requestOptions: Partial<google.maps.places.AutocompleteRequest> = {}
): UseGooglePlaceAutocompleteReturn {
  const placesLib = useMapsLibrary('places');

  const sessionTokenRef =
    useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const requestOptionsRef = useRef(requestOptions);

  useEffect(() => {
    requestOptionsRef.current = requestOptions;
  });

  const [suggestions, setSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();
  const optionsKey = serializeAutocompleteOptions(requestOptions);

  useEffect(() => {
    if (!enabled || !placesLib) {
      requestSeqRef.current++;
      setIsLoading(false);
      return;
    }

    if (trimmed.length < 2) {
      requestSeqRef.current++;
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${optionsKey}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;
    const seq = ++requestSeqRef.current;

    const timerId = window.setTimeout(() => {
      if (cancelled || requestSeqRef.current !== seq) return;
      lastFetchedKeyRef.current = requestKey;

      const {AutocompleteSessionToken, AutocompleteSuggestion} = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      const request: google.maps.places.AutocompleteRequest = {
        ...requestOptionsRef.current,
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      };

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions(request)
        .then((res) => {
          if (cancelled || requestSeqRef.current !== seq) return;
          completed = true;
          setSuggestions(res.suggestions ?? []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled || requestSeqRef.current !== seq) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          if (isGmpQuotaError(err)) {
            notifyGmpQuotaExceeded();
          }
          setError(err instanceof Error ? err : new Error(String(err)));
          console.error('Google Places autocomplete request failed:', err);
        });
    }, 300);

    return () => {
      cancelled = true;
      requestSeqRef.current++;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [enabled, placesLib, trimmed, optionsKey, retryCount]);

  const retry = useCallback(() => {
    requestSeqRef.current++;
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const resetSession = useCallback(() => {
    requestSeqRef.current++;
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setError(null);
    setSuggestions([]);
    setIsLoading(false);
  }, []);

  return {
    suggestions,
    isLoading,
    error,
    isReady: Boolean(placesLib),
    retry,
    resetSession,
  };
}
