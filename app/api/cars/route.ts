import { NextResponse } from 'next/server';
import { getScrapedCars } from '@/app/lib/getCars';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

const CACHE_TTL_MS = 5 * 60 * 1000;

type ScrapedCar = Record<string, unknown>;

let cache: { cars: ScrapedCar[]; fetchedAt: number } | null = null;
let pending: Promise<ScrapedCar[]> | null = null;

async function loadScrapedCars(): Promise<{ cars: ScrapedCar[]; stale: boolean }> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return { cars: cache.cars, stale: false };
  }

  if (!pending) {
    pending = getScrapedCars().finally(() => {
      pending = null;
    });
  }

  try {
    const cars = await pending;
    if (Array.isArray(cars) && cars.length > 0) {
      cache = { cars, fetchedAt: Date.now() };
      return { cars, stale: false };
    }
  } catch (error) {
    console.error('Nie udało się pobrać listy aut:', error);
  }

  if (cache) {
    console.warn('Scraping nie zwrócił aut – używam ostatniej poprawnej listy z cache.');
    return { cars: cache.cars, stale: true };
  }

  return { cars: [], stale: true };
}

function readProps(): Record<string, Record<string, unknown>> {
  try {
    const file = path.join(process.cwd(), 'data', 'carProperties.json');
    if (!fs.existsSync(file)) return {};
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return {};
  }
}

export async function GET() {
  const { cars, stale } = await loadScrapedCars();
  const props = readProps();

  const merged = cars.map((car: ScrapedCar) => {
    const slug = String(car.link ?? '').replace('/auto/', '').replace(/\//g, '');
    return { ...car, ...(props[slug] ?? {}) };
  });

  const response = NextResponse.json(merged, {
    status: merged.length > 0 ? 200 : 503,
  });
  response.headers.set('Cache-Control', 'no-store');
  if (stale) response.headers.set('X-Cars-Stale', '1');
  return response;
}
