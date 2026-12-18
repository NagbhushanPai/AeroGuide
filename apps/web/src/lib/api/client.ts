import type { components } from "./schema";

export type PositionsResponse = components["schemas"]["PositionsResponse"];
export type AircraftFeature = components["schemas"]["AircraftFeature"];
export type AircraftProperties = components["schemas"]["AircraftProperties"];
export type AircraftDetail = components["schemas"]["AircraftDetail"];
export type ReportedRoute = components["schemas"]["ReportedRoute"];
export type PositionsMeta = components["schemas"]["PositionsMeta"];
export type LiveMode = PositionsMeta["mode"];
export type AirportList = components["schemas"]["AirportList"];
export type AirportSummary = components["schemas"]["AirportSummary"];
export type AirportDetail = components["schemas"]["AirportDetail"];
export type Provenance = components["schemas"]["Provenance"];
export type SourceRef = components["schemas"]["SourceRef"];
export type TerminalOut = components["schemas"]["TerminalOut"];
export type MappedTerminals = components["schemas"]["MappedTerminals"];
export type AirlinesSeen = components["schemas"]["AirlinesSeen"];
export type LoungeSummary = components["schemas"]["LoungeSummary"];
export type LoungeList = components["schemas"]["LoungeList"];
export type LoungeDetail = components["schemas"]["LoungeDetail"];
export type CardSummary = components["schemas"]["CardSummary"];
export type SpendRequirement = components["schemas"]["SpendRequirement"];
export type RefusalResponse = { recorded: boolean; duplicate: boolean };
export type CardList = components["schemas"]["CardList"];
export type CardDetail = components["schemas"]["CardDetail"];
export type PolicyOut = components["schemas"]["PolicyOut"];
export type EligibilityRequest = components["schemas"]["EligibilityRequest"];
export type EligibilityResponse = components["schemas"]["EligibilityResponse"];
export type EligibilityStatus = components["schemas"]["LoungeResult"]["status"];
export type LoungeResult = components["schemas"]["LoungeResult"];
export type CheckOut = components["schemas"]["CheckOut"];
export type CardResult = components["schemas"]["CardResult"];
export type CardAccess = components["schemas"]["CardAccess"];
export type CardLounges = components["schemas"]["CardLounges"];
export type ScopePrograms = components["schemas"]["ScopePrograms"];
export type ProgramBrief = components["schemas"]["ProgramBrief"];
export type BankRef = components["schemas"]["BankRef"];
export type SearchHit = components["schemas"]["SearchHit"];
export type SearchResults = components["schemas"]["SearchResults"];
export type Region = AirportSummary["region"];
export type FareSearchRequest = components["schemas"]["FareSearchRequest"];
export type FareSearchResponse = components["schemas"]["FareSearchResponse"];
export type Offer = components["schemas"]["Offer"];
export type Leg = components["schemas"]["Leg"];
export type Passengers = components["schemas"]["Passengers"];
export type Cabin = FareSearchRequest["cabin"];
export type FareSort = FareSearchRequest["sort"];
export type AirlineOption = components["schemas"]["AirlineOption"];
export type ProviderOutcome = components["schemas"]["ProviderOutcome"];
export type BudgetStatus = components["schemas"]["BudgetStatus"];
export type BookingRef = components["schemas"]["BookingRef"];
export type BookingLink = components["schemas"]["BookingLink"];
export type BookingLinksResponse = components["schemas"]["BookingLinksResponse"];

export const REGIONS: readonly Region[] = [
  "North",
  "Central",
  "East",
  "West",
  "South",
  "North-East",
];

/** Browser-visible API base URL (not a secret). */
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000"
).replace(/\/$/, "");

// A stalled connection (for example, a sleeping or unhealthy free-tier API) must not leave
// TanStack Query pending forever. Its retry policy can only run after fetch rejects.
const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The API's explanation, written for people, when the response carried one. */
    readonly detail: string | null = null,
  ) {
    super(message);
  }
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const res = await fetch(`${API_BASE_URL}${path}`, {
    signal: requestSignal,
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new ApiError(res.status, `${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export function fetchPositions(signal?: AbortSignal): Promise<PositionsResponse> {
  return getJson<PositionsResponse>("/api/v1/positions", signal);
}

export type AirportQuery = {
  q?: string;
  region?: Region | null;
  guidesOnly?: boolean;
  limit?: number;
  offset?: number;
};

export function fetchAirports(query: AirportQuery, signal?: AbortSignal): Promise<AirportList> {
  const params = new URLSearchParams();
  if (query.q?.trim()) params.set("q", query.q.trim());
  if (query.region) params.set("region", query.region);
  if (query.guidesOnly) params.set("guides_only", "true");
  params.set("limit", String(query.limit ?? 60));
  if (query.offset) params.set("offset", String(query.offset));
  return getJson<AirportList>(`/api/v1/airports?${params}`, signal);
}

/** Resolves to null for an unknown code (404). */
export async function fetchAirport(
  code: string,
  signal?: AbortSignal,
): Promise<AirportDetail | null> {
  try {
    return await getJson<AirportDetail>(`/api/v1/airports/${encodeURIComponent(code)}`, signal);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

/** Airlines seen near the airport in the last `days` days. Null for an unknown code. */
export async function fetchAirlinesSeen(
  code: string,
  days = 7,
  signal?: AbortSignal,
): Promise<AirlinesSeen | null> {
  try {
    return await getJson<AirlinesSeen>(
      `/api/v1/airports/${encodeURIComponent(code)}/airlines-seen?days=${days}`,
      signal,
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

async function nullOn404<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export function fetchLounges(airport?: string, signal?: AbortSignal): Promise<LoungeList> {
  const qs = airport ? `?airport=${encodeURIComponent(airport)}` : "";
  return getJson<LoungeList>(`/api/v1/lounges${qs}`, signal);
}

export function fetchLounge(slug: string, signal?: AbortSignal): Promise<LoungeDetail | null> {
  return nullOn404(getJson<LoungeDetail>(`/api/v1/lounges/${encodeURIComponent(slug)}`, signal));
}

export function fetchCards(signal?: AbortSignal): Promise<CardList> {
  return getJson<CardList>("/api/v1/cards", signal);
}

export function fetchCard(slug: string, signal?: AbortSignal): Promise<CardDetail | null> {
  return nullOn404(getJson<CardDetail>(`/api/v1/cards/${encodeURIComponent(slug)}`, signal));
}

/** Departure lounges the card's programmes open (conditions still apply). Null for an unknown card. */
export function fetchCardLounges(slug: string, signal?: AbortSignal): Promise<CardLounges | null> {
  return nullOn404(
    getJson<CardLounges>(`/api/v1/cards/${encodeURIComponent(slug)}/lounges`, signal),
  );
}

/** Airports, lounges and cards matching every word of `q`. */
export function searchSite(q: string, limit = 12, signal?: AbortSignal): Promise<SearchResults> {
  const params = new URLSearchParams({ q: q.trim(), limit: String(limit) });
  return getJson<SearchResults>(`/api/v1/search?${params}`, signal);
}

/** Nothing in the request is stored by the API. Null for an unknown airport. */
export async function checkEligibility(
  body: EligibilityRequest,
  signal?: AbortSignal,
): Promise<EligibilityResponse | null> {
  const res = await fetch(`${API_BASE_URL}/api/v1/eligibility`, {
    method: "POST",
    signal,
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiError(res.status, `${res.status} ${res.statusText}`);
  return (await res.json()) as EligibilityResponse;
}

/**
 * The API's own explanation from an error response: FastAPI's `detail` as a string, or the
 * messages of a validation error list. Null when the body has neither.
 */
export function errorDetail(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("detail" in body)) return null;
  const detail = (body as { detail: unknown }).detail;
  if (typeof detail === "string") return detail.trim() || null;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((d) =>
        d && typeof d === "object" && "msg" in d ? String((d as { msg: unknown }).msg) : "",
      )
      .map((m) => m.replace(/^Value error, /, "").trim())
      .filter(Boolean);
    return messages.length ? messages.join(" ") : null;
  }
  return null;
}

/** POST without retries; failures throw ApiError with the API's own wording when it gave one. */
async function postJson<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal,
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    signal,
    headers: { Accept: "application/json", "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = errorDetail(await res.json().catch(() => null));
    throw new ApiError(res.status, detail ?? `${res.status} ${res.statusText}`, detail);
  }
  return (await res.json()) as T;
}

/**
 * Fares for a route. The first search for a route and date costs an upstream request; filters
 * and sort are applied to the cached results, so re-posting with new filters is free.
 */
export function searchFares(
  body: FareSearchRequest,
  signal?: AbortSignal,
): Promise<FareSearchResponse> {
  return postJson<FareSearchResponse>("/api/v1/fares/search", body, signal);
}

/** Sellers for one offer. Each first call for an offer costs an upstream request. */
export function fetchBookingLinks(
  ref: BookingRef,
  signal?: AbortSignal,
): Promise<BookingLinksResponse> {
  return postJson<BookingLinksResponse>(
    "/api/v1/fares/booking-links",
    { provider: ref.provider, reference: ref.reference },
    signal,
  );
}

/** Resolves to null when the aircraft is no longer tracked (404). */
export async function fetchAircraft(
  icao24: string,
  signal?: AbortSignal,
): Promise<AircraftDetail | null> {
  try {
    return await getJson<AircraftDetail>(`/api/v1/positions/${encodeURIComponent(icao24)}`, signal);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export function reportRefusal(
  body: {
    card: string;
    lounge: string;
    program?: string;
    airport: string;
    answer: { status: EligibilityStatus; message: string };
    note?: string;
  },
  sessionId: string,
): Promise<RefusalResponse> {
  return postJson<RefusalResponse>("/api/v1/refusals", body, undefined, {
    "X-Session-ID": sessionId,
  });
}
