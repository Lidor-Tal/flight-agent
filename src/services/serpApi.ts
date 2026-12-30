// ============================================================
//  serpApi.ts — חיפוש טיסות ב-SerpApi (Google Flights)
// ============================================================
// הקובץ לא קורא משתני סביבה. פרטי הטיול מגיעים כפרמטר בכל קריאה,
// ולכן אותו קוד יכול לשרת כמה אנשים, גם ב-GitHub Actions וגם ב-Cloudflare.

import type { FlightDeal, Layover } from "../core/types.js";
import { pickCheapestOffer } from "../core/filters.js";

// פרטי חיפוש אחד
export interface SearchSettings {
  origin: string;
  destination: string;
  departDate: string; // "2027-09-23"
  returnDate: string;
  adults: number; // המחיר חוזר לכל הקבוצה
  departFromHour: number;
  departToHour: number;
  returnFromHour: number;
  returnToHour: number;
  maxStops?: number; // 0 = ישיר בלבד. לא מוגדר = בלי הגבלה
}

// --- בונה כתובת חיפוש ---
// משמש גם לחיפוש ההלוך וגם לקריאת החזור (שמוסיפה departure_token)
function buildSearchUrl(apiKey: string, s: SearchSettings): URL {
  const url = new URL("https://serpapi.com/search");
  url.searchParams.set("engine", "google_flights");
  url.searchParams.set("departure_id", s.origin);
  url.searchParams.set("arrival_id", s.destination);
  url.searchParams.set("outbound_date", s.departDate);
  url.searchParams.set("return_date", s.returnDate);
  url.searchParams.set("type", "1"); // 1 = הלוך-חזור
  url.searchParams.set("currency", "EUR");
  url.searchParams.set("hl", "en");
  url.searchParams.set("adults", String(s.adults));
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set(
    "outbound_times",
    `${s.departFromHour},${s.departToHour},0,23`,
  );
  url.searchParams.set(
    "return_times",
    `${s.returnFromHour},${s.returnToHour},0,23`,
  );
  // מסננים עצירות כבר ב-API ולא אצלנו, כדי לא לבזבז תוצאות על מסלולים שנפסול.
  // המיפוי של Google Flights: 1=ישיר, 2=עד עצירה אחת, 3=עד שתיים.
  if (s.maxStops !== undefined) {
    url.searchParams.set("stops", String(s.maxStops + 1));
  }
  return url;
}

// בטיסה ישירה SerpApi לא מחזיר layovers בכלל
const readLayovers = (offer: any): Layover[] =>
  (offer.layovers ?? []).map((l: any) => ({
    airport: l.id,
    name: l.name,
    minutes: l.duration,
  }));

export interface SearchResult {
  deals: FlightDeal[];
  typicalRange?: [number, number]; // טווח המחירים הרגיל לפי Google Flights
  googleUrl?: string;
}

// --- חיפוש טיסות ההלוך (קריאה ראשונה) ---
export async function searchFlights(
  apiKey: string,
  settings: SearchSettings,
): Promise<SearchResult> {
  const { destination } = settings;
  const res = await fetch(buildSearchUrl(apiKey, settings));
  if (!res.ok)
    throw new Error(
      `SerpApi failed (${destination}): ${res.status} ${await res.text()}`,
    );

  const data = (await res.json()) as any;
  const offers = [...(data.best_flights ?? []), ...(data.other_flights ?? [])];

  const deals = offers.map((offer: any): FlightDeal => {
    const firstLeg = offer.flights[0];
    const lastLeg = offer.flights[offer.flights.length - 1];
    return {
      price: offer.price,
      departTime: firstLeg.departure_airport.time,
      airline: firstLeg.airline, // החברה של ההלוך
      departureToken: offer.departure_token,
      destination, // מתייגים כל דיל עם היעד שלו
      stops: Math.max(0, (offer.flights?.length ?? 1) - 1),
      arriveTime: lastLeg.arrival_airport?.time,
      flightNumbers: offer.flights
        .map((leg: any) => leg.flight_number)
        .filter(Boolean)
        .join(", "),
      layovers: readLayovers(offer),
      durationMin: offer.total_duration,
    };
  });
  return {
    deals,
    typicalRange: data.price_insights?.typical_price_range,
    googleUrl: data.search_metadata?.google_flights_url,
  };
}

// --- הבאת פרטי החזור לטיסה ספציפית (קריאה שנייה, עולה חיפוש נוסף) ---
export async function fetchReturnInfo(
  apiKey: string,
  settings: SearchSettings,
  departureToken: string,
): Promise<
  { time: string; airline: string; layovers: Layover[] } | undefined
> {
  const url = buildSearchUrl(apiKey, settings);
  url.searchParams.set("departure_token", departureToken); // זה מה שמבקש את החזור
  const res = await fetch(url);
  if (!res.ok) return undefined; // אם נכשל, פשוט לא נציג חזור — לא נפיל את כל הריצה

  const data = (await res.json()) as any;
  const returnOffers = [
    ...(data.best_flights ?? []),
    ...(data.other_flights ?? []),
  ];
  // המחיר בהודעה הוא "החל מ-", אז מציגים את החזור הזול ולא את הראשון ברשימה.
  const cheapestReturn = pickCheapestOffer<any>(returnOffers);
  if (!cheapestReturn) return undefined;

  const firstReturnLeg = cheapestReturn.flights[0];
  return {
    time: firstReturnLeg.departure_airport.time,
    airline: firstReturnLeg.airline,
    layovers: readLayovers(cheapestReturn),
  };
}

// --- כמה חיפושים נשארו החודש. הבדיקה עצמה לא עולה חיפוש ---
export async function fetchSearchesLeft(apiKey: string): Promise<number> {
  const url = new URL("https://serpapi.com/account.json");
  url.searchParams.set("api_key", apiKey);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SerpApi account failed: ${res.status}`);
  const left = ((await res.json()) as any).total_searches_left;
  if (typeof left !== "number")
    throw new Error("SerpApi account: total_searches_left is missing");
  return left;
}
