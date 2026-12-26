// India Fuel Price Fetcher
// Source: petrolpriceindia.com (aggregates IOCL/BPCL/HPCL daily prices)
// Cadence: daily at 06:00 UTC (11:30 IST) — after daily price revision
// Split by fuel type to stay under Cloudflare's 50 subrequest/invocation limit.

import { dbAdmin } from '@/lib/db'
import { INDIA_CITIES } from '@/config/india-cities'
import type { FetcherResult } from '@/types'

const BASE_URL = 'https://petrolpriceindia.com'
const SOURCE = 'petrolpriceindia'
const UA = 'Mozilla/5.0 (compatible; WatcherBot/1.0; +https://watchforme.me)'

type FuelType = 'petrol' | 'diesel' | 'cng'

// Back-to-back requests had every second city fail, which looks like rate limiting.
const REQUEST_GAP_MS = 1_500
const RETRY_GAP_MS = 4_000
const MAX_RETRY_PASSES = 2
// The route is killed at 300s; stop fetching early enough to always save what we have.
const FETCH_BUDGET_MS = 240_000

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function fetchPrice(citySourceSlug: string, fuelType: FuelType): Promise<number | null> {
  // petrolpriceindia.com dropped the .html suffix around Sep 8 2026; old URLs now 4xx
  const url = `${BASE_URL}/${fuelType}-price-in-${citySourceSlug}/`
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) {
      console.error(JSON.stringify({ event: 'india_fetch_http', url, status: res.status }))
      return null
    }
    const html = await res.text()
    const match = html.match(/₹([\d.]+)/)
    if (!match) {
      console.error(JSON.stringify({ event: 'india_fetch_no_price', url }))
      return null
    }
    const value = parseFloat(match[1])
    return isNaN(value) ? null : value
  } catch (err) {
    console.error(JSON.stringify({ event: 'india_fetch_exception', url, error: String(err) }))
    return null
  }
}

export async function runIndiaFuelFetcher(fuelType: FuelType): Promise<{ success: number; failed: number }> {
  const unit = fuelType === 'cng' ? '₹/kg' : '₹/L'
  const rows: FetcherResult[] = []
  const deadline = Date.now() + FETCH_BUDGET_MS

  // First pass covers every city; later passes retry only the ones that failed, more slowly.
  let pending = INDIA_CITIES.filter(city => city.sourceSlug !== 'skip')
  for (let pass = 0; pass <= MAX_RETRY_PASSES && pending.length > 0; pass++) {
    const stillFailing: typeof pending = []
    for (const [i, city] of pending.entries()) {
      if (Date.now() >= deadline) {
        stillFailing.push(...pending.slice(i))
        break
      }
      if (pass > 0 || i > 0) await sleep(pass === 0 ? REQUEST_GAP_MS : RETRY_GAP_MS)

      const price = await fetchPrice(city.sourceSlug ?? city.slug, fuelType)
      if (price === null) {
        stillFailing.push(city)
        continue
      }
      rows.push({ country: 'IN', region: city.slug, subtype: fuelType, value: price, unit, source: SOURCE })
    }
    pending = stillFailing
  }

  const failed = pending.length
  for (const city of pending) {
    console.error(JSON.stringify({ event: 'india_fetch_error', city: city.slug, fuelType }))
  }

  if (rows.length === 0) {
    console.error(JSON.stringify({ event: 'india_fetcher_no_data', fuelType }))
    return { success: 0, failed }
  }

  // National average
  const avg = rows.reduce((a, b) => a + b.value, 0) / rows.length
  rows.push({ country: 'IN', region: null, subtype: fuelType, value: Number(avg.toFixed(2)), unit, source: 'computed' })

  // Delete only today's rows for this fuel type — keeps each invocation independently idempotent
  const todayStart = new Date()
  todayStart.setUTCHours(0, 0, 0, 0)
  await dbAdmin.from('rates')
    .delete()
    .eq('watcher_type', 'fuel')
    .eq('country', 'IN')
    .eq('subtype', fuelType)
    .gte('fetched_at', todayStart.toISOString())

  const insertRows = rows.map(r => ({ watcher_type: 'fuel', ...r }))
  const { error } = await dbAdmin.from('rates').insert(insertRows)

  if (error) {
    console.error(JSON.stringify({ event: 'india_fetcher_db_error', fuelType, error: error.message }))
    return { success: 0, failed: rows.length }
  }

  const citiesSucceeded = rows.filter(r => r.region !== null).length
  console.log(JSON.stringify({ event: 'india_fetcher_done', fuelType, cities: citiesSucceeded, failed }))
  return { success: citiesSucceeded, failed }
}
