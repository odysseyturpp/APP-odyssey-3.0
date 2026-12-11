import React, {createContext, useContext} from 'react';

interface GoogleMapsContextValue {
  hasApiKey: boolean;
}

export const GoogleMapsAvailabilityContext = createContext<GoogleMapsContextValue>({
  hasApiKey: false,
});

export function useGoogleMapsAvailable(): boolean {
  return useContext(GoogleMapsAvailabilityContext).hasApiKey;
}
