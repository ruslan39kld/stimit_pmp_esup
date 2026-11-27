import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { FontScale } from '../types/project';
import { formatCompactRub, formatMoneyRub, formatNumberRu } from '../utils/projectEngine';

export const MASKED_PRICE_TEXT = '•••';

interface DisplayPreferencesContextValue {
  fontScale: FontScale;
  setFontScale: (scale: FontScale) => void;
  hidePrices: boolean;
  setHidePrices: (hide: boolean) => void;
  toggleHidePrices: () => void;
  displayCompactRub: (amount: number) => string;
  displayMoneyRub: (amount: number) => string;
  displayRateRub: (amount: number) => string;
}

const DisplayPreferencesContext = createContext<DisplayPreferencesContextValue | null>(null);

export function DisplayPreferencesProvider({ children }: { children: React.ReactNode }) {
  const [fontScale, setFontScaleState] = useState<FontScale>('md');
  const [hidePrices, setHidePricesState] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.dataset.fontScale = fontScale;
  }, [fontScale]);

  const setFontScale = useCallback((scale: FontScale) => {
    setFontScaleState(scale);
  }, []);

  const setHidePrices = useCallback((hide: boolean) => {
    setHidePricesState(hide);
  }, []);

  const toggleHidePrices = useCallback(() => {
    setHidePricesState((prev) => !prev);
  }, []);

  const displayCompactRub = useCallback(
    (amount: number) => (hidePrices ? MASKED_PRICE_TEXT : formatCompactRub(amount)),
    [hidePrices]
  );

  const displayMoneyRub = useCallback(
    (amount: number) => (hidePrices ? MASKED_PRICE_TEXT : formatMoneyRub(amount)),
    [hidePrices]
  );

  const displayRateRub = useCallback(
    (amount: number) => (hidePrices ? MASKED_PRICE_TEXT : `${formatNumberRu(amount)} ₽/ч`),
    [hidePrices]
  );

  return (
    <DisplayPreferencesContext.Provider
      value={{
        fontScale,
        setFontScale,
        hidePrices,
        setHidePrices,
        toggleHidePrices,
        displayCompactRub,
        displayMoneyRub,
        displayRateRub,
      }}
    >
      {children}
    </DisplayPreferencesContext.Provider>
  );
}

export function useDisplayPreferences(): DisplayPreferencesContextValue {
  const ctx = useContext(DisplayPreferencesContext);
  if (!ctx) {
    return {
      fontScale: 'md',
      setFontScale: () => {},
      hidePrices: false,
      setHidePrices: () => {},
      toggleHidePrices: () => {},
      displayCompactRub: formatCompactRub,
      displayMoneyRub: formatMoneyRub,
      displayRateRub: (amount: number) => `${formatNumberRu(amount)} ₽/ч`,
    };
  }
  return ctx;
}
