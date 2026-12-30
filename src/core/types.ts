// ============================================================
//  types.ts — הטיפוסים המשותפים לכל חלקי הפרויקט
// ============================================================

// המתנה בין שתי טיסות
export interface Layover {
  airport: string; // "VIE"
  name: string; // "Vienna International Airport"
  minutes: number;
}

// טיפוס שמתאר טיסה אחת אחרי שעיבדנו אותה
export interface FlightDeal {
  price: number;
  departTime: string; // פורמט "2026-09-03 13:40"
  airline: string; // החברה של ההלוךs
  departureToken?: string; // אסימון שמשמש להבאת פרטי החזור (קריאה שנייה)
  returnTime?: string; // שעת יציאה בחזור — מתמלא אחרי הקריאה השנייה
  returnAirline?: string; // החברה של החזור — מתמלא אחרי הקריאה השנייה
  destination?: string; // חדש: קוד היעד של הדיל (LCA/RHO/HER) — לתמיכה בכמה יעדים
  stops?: number; // חדש: מספר עצירות בהלוך (0 = ישיר)
  layovers?: Layover[]; // ההמתנות בהלוך
  returnLayovers?: Layover[]; // ההמתנות בחזור — מתמלא אחרי הקריאה השנייה
  arriveTime?: string; // שעת הנחיתה ביעד, שעון מקומי
  flightNumbers?: string; // "OS 82, OS 7"
  durationMin?: number; // חדש: משך ההלוך בדקות — בלי זה "הזול ביותר" יכול להיות מלכודת של 35 שעות
}

// הקריטריונים לסינון — מועברים כפרמטר במקום לקרוא מ-env,
// כך שבבדיקה אפשר לתת ערכים קבועים וצפויים.
export interface FilterCriteria {
  fromHour: number;
  toHour: number;
  maxPrice: number;
  maxStops?: number; // חדש: עד כמה עצירות. לא מוגדר = בלי הגבלה.
  maxDurationMin?: number; // חדש: תקרת משך ההלוך. זה מה שחוסם "עצירה אחת" של 14 שעות.
}

// שער יורו-שקל יומי, עם התאריך שלו (בסופי שבוע זה השער האחרון שפורסם)
export interface IlsRate {
  rate: number; // כמה שקלים שווה יורו אחד
  date: string; // "2026-12-29"
}
