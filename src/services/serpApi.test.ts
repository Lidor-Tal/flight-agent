// ============================================================
//  serpApi.test.ts — בדיקות לקוד החיפוש, בלי רשת ובלי עלות
// ============================================================
// הקבצים ב-__fixtures__ נחתכו מתשובה אמיתית של SerpApi מ-29.12.2026.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  SearchSettings,
  searchFlights,
  fetchReturnInfo,
  fetchSearchesLeft,
} from "./serpApi.js";
import outbound from "./__fixtures__/outbound.json";
import returnFlights from "./__fixtures__/return.json";

const honeymoon: SearchSettings = {
  origin: "TLV",
  destination: "BKK",
  departDate: "2027-09-23",
  returnDate: "2027-10-15",
  adults: 2,
  departFromHour: 0,
  departToHour: 23,
  returnFromHour: 0,
  returnToHour: 23,
  maxStops: 1,
};

const fetchMock = vi.fn();
const reply = (body: unknown) =>
  fetchMock.mockResolvedValueOnce(Response.json(body));
// הפרמטרים שנשלחו ל-SerpApi בקריאה מספר n
const sentParams = (n = 0) =>
  Object.fromEntries(new URL(fetchMock.mock.calls[n][0]).searchParams);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("כתובת החיפוש", () => {
  it("מכילה את כל פרטי הטיול", async () => {
    reply({});
    await searchFlights("test-key", honeymoon);
    expect(sentParams()).toEqual({
      engine: "google_flights",
      departure_id: "TLV",
      arrival_id: "BKK",
      outbound_date: "2027-09-23",
      return_date: "2027-10-15",
      type: "1",
      currency: "EUR",
      hl: "en",
      adults: "2",
      api_key: "test-key",
      outbound_times: "0,23,0,23",
      return_times: "0,23,0,23",
      stops: "2",
    });
  });

  it.each([
    [0, "1"],
    [1, "2"],
    [undefined, undefined],
  ])("maxStops %s נשלח כ-stops %s", async (maxStops, stops) => {
    reply({});
    await searchFlights("k", { ...honeymoon, maxStops });
    expect(sentParams().stops).toBe(stops);
  });

  it("שני טיולים בזה אחר זה לא משפיעים זה על זה", async () => {
    reply({});
    reply({});
    await searchFlights("k", honeymoon);
    await searchFlights("k", {
      ...honeymoon,
      destination: "ATH",
      departDate: "2027-05-01",
      adults: 4,
      maxStops: undefined,
    });
    expect(sentParams(0)).toMatchObject({ arrival_id: "BKK", adults: "2" });
    expect(sentParams(1)).toMatchObject({
      arrival_id: "ATH",
      outbound_date: "2027-05-01",
      adults: "4",
    });
    expect(sentParams(1)).not.toHaveProperty("stops");
  });
});

describe("searchFlights", () => {
  it("קורא נכון תשובה אמיתית, משתי הרשימות", async () => {
    reply(outbound);
    const { deals, typicalRange, googleUrl } = await searchFlights("k", honeymoon);
    expect(deals).toHaveLength(3);
    expect(deals[0]).toEqual({
      price: 1768,
      departTime: "2027-09-23 18:40",
      airline: "Austrian",
      departureToken: "token-1768",
      destination: "BKK",
      stops: 1,
      arriveTime: "2027-09-24 14:50",
      flightNumbers: "OS 82, OS 7",
      layovers: [
        { airport: "VIE", name: "Vienna International Airport", minutes: 130 },
      ],
      durationMin: 970,
    });
    expect(typicalRange).toEqual([1700, 2600]);
    expect(googleUrl).toBe("https://www.google.com/travel/flights");
    expect(deals[2]).toMatchObject({
      airline: "El Al",
      stops: 0,
      layovers: [],
    });
  });

  it("עובד כשיש רק רשימה אחת, או אף אחת", async () => {
    reply({ best_flights: outbound.best_flights });
    reply({ other_flights: outbound.other_flights });
    reply({});
    expect((await searchFlights("k", honeymoon)).deals).toHaveLength(2);
    expect((await searchFlights("k", honeymoon)).deals).toHaveLength(1);
    expect((await searchFlights("k", honeymoon)).deals).toEqual([]);
  });

  it("שגיאה של SerpApi נזרקת עם היעד והסטטוס", async () => {
    fetchMock.mockResolvedValueOnce(new Response("limit", { status: 429 }));
    await expect(searchFlights("k", honeymoon)).rejects.toThrow(
      "SerpApi failed (BKK): 429",
    );
  });
});

describe("fetchReturnInfo", () => {
  it("בוחר את החזור הזול גם כשהוא לא ראשון, ושולח את האסימון", async () => {
    reply({ other_flights: [...returnFlights.other_flights].reverse() });
    expect(await fetchReturnInfo("k", honeymoon, "token-1768")).toEqual({
      time: "2027-10-15 12:25",
      airline: "ITA",
      layovers: [
        {
          airport: "FCO",
          name: "Leonardo da Vinci International Airport",
          minutes: 215,
        },
      ],
    });
    expect(sentParams().departure_token).toBe("token-1768");
  });

  it("מחזיר undefined כשהחיפוש נכשל או ריק", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 500 }));
    reply({});
    expect(await fetchReturnInfo("k", honeymoon, "t")).toBeUndefined();
    expect(await fetchReturnInfo("k", honeymoon, "t")).toBeUndefined();
  });
});

describe("fetchSearchesLeft", () => {
  it("מחזיר את היתרה, וזורק כשאין תשובה ברורה", async () => {
    reply({ total_searches_left: 61 });
    expect(await fetchSearchesLeft("k")).toBe(61);
    reply({});
    await expect(fetchSearchesLeft("k")).rejects.toThrow("missing");
    fetchMock.mockResolvedValueOnce(new Response("", { status: 401 }));
    await expect(fetchSearchesLeft("k")).rejects.toThrow("401");
  });
});
