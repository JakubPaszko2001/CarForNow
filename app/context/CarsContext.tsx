"use client";

import { createContext, useContext, useEffect, useState, useMemo, ReactNode } from "react";

const CACHE_TTL = 5 * 60 * 1000;

export type Car = any;

export type Filters = {
  brand: string;
  model: string;
  fuel: string;
  transmission: string;
  drive: string;
  yearMin: number;
  yearMax: number;
  priceMin: number;
  priceMax: number;
  powerMin: number;
  powerMax: number;
  capacityMin: number;
  capacityMax: number;
  powerKM: string;
  capacityCM3: string;
  lokalizacja: string;
  nadwozie: string;
};

export type SortOption =
  | "price_asc"
  | "price_desc"
  | "year_desc"
  | "year_asc"
  | "brand_asc"
  | "power_desc"
  | "power_asc"
  | null;

type CarsContextType = {
  cars: Car[];
  loading: boolean;
  error: string | null;
  refreshCars: () => void;
  filters: Filters;
  pendingFilters: Filters;
  setPendingFilters: (filters: Filters) => void;
  applyFilters: () => void;
  clearFilters: () => void;
  applySegmentFilter: (nadwozie: string) => void;
  filteredCars: Car[];
  maxPrice: number;
  minYear: number;
  maxYear: number;
  minPower: number;
  maxPower: number;
  minCapacity: number;
  maxCapacity: number;
  sortOption: SortOption;
  setSortOption: (option: SortOption) => void;
};

const defaultFilters: Filters = {
  brand: "",
  model: "",
  fuel: "",
  transmission: "",
  drive: "",
  yearMin: 1900,
  yearMax: 2026,
  priceMin: 0,
  priceMax: 99999,
  powerMin: 0,
  powerMax: 1000,
  capacityMin: 0,
  capacityMax: 5000,
  powerKM: "",
  capacityCM3: "",
  lokalizacja: "",
  nadwozie: "",
};

const CarsContext = createContext<CarsContextType>({
  cars: [],
  loading: true,
  error: null,
  refreshCars: () => { },
  filters: defaultFilters,
  pendingFilters: defaultFilters,
  setPendingFilters: () => { },
  applyFilters: () => { },
  clearFilters: () => { },
  applySegmentFilter: () => { },
  filteredCars: [],
  maxPrice: 99999,
  minYear: 1900,
  maxYear: 2026,
  minPower: 0,
  maxPower: 1000,
  minCapacity: 0,
  maxCapacity: 5000,
  sortOption: null,
  setSortOption: () => { },
});

const getPowerKM = (powerStr: string) => {
  const match = String(powerStr).match(/(\d+)\s*KM/i);
  return match ? parseInt(match[1]) : 0;
};

const getCapacity = (powerStr: string) => {
  const match = String(powerStr).match(/(\d+)\s*cm3/i);
  return match ? parseInt(match[1]) : 0;
};

// sessionStorage może być zablokowany (prywatne okno, wyłączone dane witryny,
// pełny limit), a wtedy setItem/getItem rzucają wyjątek. Nie może to psuć listy aut.
function storageGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // brak dostępu do storage – działamy dalej bez cache
  }
}

function storageRemove(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // brak dostępu do storage – nic nie robimy
  }
}

function getCachedCars() {
  if (typeof window === "undefined") return null;
  try {
    const cached = storageGet("cars");
    const cachedAt = storageGet("cars_at");
    if (cached && cachedAt && Date.now() - Number(cachedAt) < CACHE_TTL) {
      const parsed = JSON.parse(cached);
      // Pustej listy nie traktujemy jako poprawnego cache – wtedy ponawiamy fetch.
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // uszkodzony cache ignorujemy
  }
  return null;
}

export function CarsProvider({ children }: { children: ReactNode }) {
  const [cars, setCars] = useState<Car[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [pendingFilters, setPendingFilters] = useState<Filters>(defaultFilters);
  const [sortOption, setSortOption] = useState<SortOption>(null);

  const refreshCars = () => {
    if (typeof window !== "undefined") {
      storageRemove("cars");
      storageRemove("cars_at");
    }
    setReloadKey((key) => key + 1);
  };

  useEffect(() => {
    let cancelled = false;

    const cached = reloadKey === 0 ? getCachedCars() : null;
    if (cached !== null) {
      setCars(cached);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const fetchCars = async () => {
      try {
        const res = await fetch("/api/cars", { cache: "no-store" });
        if (!res.ok) throw new Error(`API zwróciło status ${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data)) throw new Error("Nieprawidłowy format danych");
        if (cancelled) return;

        if (data.length > 0) {
          storageSet("cars", JSON.stringify(data));
          storageSet("cars_at", String(Date.now()));
        } else {
          storageRemove("cars");
          storageRemove("cars_at");
        }
        setCars(data);
      } catch (err) {
        console.error("Błąd podczas ładowania aut:", err);
        if (!cancelled) {
          setCars([]);
          setError("Nie udało się pobrać listy samochodów. Spróbuj ponownie za chwilę.");
          storageRemove("cars");
          storageRemove("cars_at");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchCars();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const maxPrice = useMemo(() => {
    return cars.length > 0 ? Math.max(...cars.map((c) => c.price || 0)) : 99999;
  }, [cars]);

  const minYear = useMemo(() => {
    return cars.length > 0 ? Math.min(...cars.map((c) => Number(c.year) || 2000)) : 1900;
  }, [cars]);

  const maxYear = useMemo(() => {
    return cars.length > 0 ? Math.max(...cars.map((c) => Number(c.year) || 2024)) : 2026;
  }, [cars]);

  const minPower = useMemo(() => {
    return cars.length > 0 ? Math.min(...cars.map((c) => getPowerKM(c.power))) : 0;
  }, [cars]);

  const maxPower = useMemo(() => {
    return cars.length > 0 ? Math.max(...cars.map((c) => getPowerKM(c.power))) : 1000;
  }, [cars]);

  const minCapacity = useMemo(() => {
    return cars.length > 0 ? Math.min(...cars.map((c) => getCapacity(c.power))) : 0;
  }, [cars]);

  const maxCapacity = useMemo(() => {
    return cars.length > 0 ? Math.max(...cars.map((c) => getCapacity(c.power))) : 5000;
  }, [cars]);

  // Inicjalizacja filtrów po załadowaniu aut
  useEffect(() => {
    if (cars.length === 0) return;
    const reset = { ...defaultFilters, priceMax: maxPrice, yearMin: minYear, yearMax: maxYear, powerMin: minPower, powerMax: maxPower, capacityMin: minCapacity, capacityMax: maxCapacity };
    setPendingFilters(reset);
    setFilters(reset);
  }, [cars, maxPrice, minYear, maxYear, minPower, maxPower, minCapacity, maxCapacity]);

  const applyFilters = () => setFilters({ ...pendingFilters });

  const clearFilters = () => {
    const reset = { ...defaultFilters, priceMax: maxPrice, yearMin: minYear, yearMax: maxYear, powerMin: minPower, powerMax: maxPower, capacityMin: minCapacity, capacityMax: maxCapacity };
    setPendingFilters(reset);
    setFilters(reset);
  };

  const applySegmentFilter = (nadwozie: string) => {
    const newNadwozie = filters.nadwozie.toLowerCase() === nadwozie.toLowerCase() ? "" : nadwozie;
    const newFilters = { ...filters, nadwozie: newNadwozie };
    setFilters(newFilters);
    setPendingFilters(newFilters);
  };

  const filteredCars = useMemo(() => {
    const filtered = cars.filter((car) => {
      if (filters.brand && car.brand !== filters.brand) return false;
      if (filters.model && car.model !== filters.model) return false;
      if (filters.fuel && car.fuel !== filters.fuel) return false;
      if (filters.transmission && car.transmission !== filters.transmission) return false;
      if (filters.drive && car.drive !== filters.drive) return false;
      if (Number(car.year) < filters.yearMin || Number(car.year) > filters.yearMax) return false;
      if (car.price < filters.priceMin || car.price > filters.priceMax) return false;
      const powerValue = getPowerKM(car.power);
      if (powerValue < filters.powerMin || powerValue > filters.powerMax) return false;
      const capacityValue = getCapacity(car.power);
      if (capacityValue < filters.capacityMin || capacityValue > filters.capacityMax) return false;

      if (filters.powerKM && !String(car.power).includes(filters.powerKM)) return false;
      if (filters.capacityCM3 && !String(car.power).includes(filters.capacityCM3)) return false;
      if (filters.lokalizacja && String(car.lokalizacja ?? "").toLowerCase() !== filters.lokalizacja.toLowerCase()) return false;
      if (filters.nadwozie && String(car.nadwozie ?? "").toLowerCase() !== filters.nadwozie.toLowerCase()) return false;

      return true;
    });

    if (!sortOption) return filtered;

    return [...filtered].sort((a, b) => {
      switch (sortOption) {
        case "price_asc": return (a.price ?? 0) - (b.price ?? 0);
        case "price_desc": return (b.price ?? 0) - (a.price ?? 0);
        case "year_desc": return (b.year ?? 0) - (a.year ?? 0);
        case "year_asc": return (a.year ?? 0) - (b.year ?? 0);
        case "brand_asc": return (a.brand ?? "").localeCompare(b.brand ?? "");
        case "power_desc": return getPowerKM(b.power) - getPowerKM(a.power);
        case "power_asc": return getPowerKM(a.power) - getPowerKM(b.power);
        default: return 0;
      }
    });
  }, [cars, filters, sortOption]);

  return (
    <CarsContext.Provider
      value={{
        cars,
        loading,
        error,
        refreshCars,
        filters,
        pendingFilters,
        setPendingFilters,
        applyFilters,
        clearFilters,
        applySegmentFilter,
        filteredCars,
        maxPrice,
        minYear,
        maxYear,
        minPower,
        maxPower,
        minCapacity,
        maxCapacity,
        sortOption,
        setSortOption,
      }}
    >
      {children}
    </CarsContext.Provider>
  );
}

export const useCars = () => useContext(CarsContext);
