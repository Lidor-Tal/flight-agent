-- אדם אחד (או קבוצה אחת) = שורה אחת
CREATE TABLE watches (
  id INTEGER PRIMARY KEY AUTOINCREMENT, -- המספר הפנימי שמופיע בלוגים במקום ה-chat ID
  chat_id TEXT NOT NULL UNIQUE,
  paused INTEGER NOT NULL DEFAULT 0, -- 1 = האדם חסם את הבוט
  origin TEXT NOT NULL,
  destination TEXT,
  depart_date TEXT,
  return_date TEXT,
  adults INTEGER NOT NULL,
  target_price INTEGER,
  max_stops INTEGER NOT NULL,
  max_duration_hours INTEGER,
  next_search_at INTEGER, -- מילישניות. ריק = אין חיפוש מתוכנן
  last_manual_on TEXT, -- היום האחרון שבו נשלח /search, לפי שעון ישראל
  waiting_since INTEGER, -- מתי נשלח /search שעוד לא נענה
  late_notified INTEGER NOT NULL DEFAULT 0,
  budget_notified INTEGER NOT NULL DEFAULT 0,
  failures INTEGER NOT NULL DEFAULT 0 -- כישלונות ברצף
);
CREATE INDEX watches_due ON watches (next_search_at);

-- כל חיפוש, עם המסלול שהיה אז. שינוי טיול לא מערבב שתי היסטוריות מחיר
CREATE TABLE searches (
  id TEXT PRIMARY KEY,
  watch_id INTEGER NOT NULL REFERENCES watches (id) ON DELETE CASCADE,
  searched_at INTEGER NOT NULL,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  depart_date TEXT NOT NULL,
  return_date TEXT NOT NULL,
  adults INTEGER NOT NULL,
  source TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('found', 'no_match', 'not_on_sale', 'failed')),
  typical_low INTEGER,
  typical_high INTEGER,
  ils_rate REAL,
  google_url TEXT
);
CREATE INDEX searches_by_watch ON searches (watch_id, searched_at);

CREATE TABLE offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  search_id TEXT NOT NULL REFERENCES searches (id) ON DELETE CASCADE,
  price INTEGER NOT NULL,
  airline TEXT NOT NULL,
  flight_numbers TEXT,
  depart_time TEXT NOT NULL,
  arrive_time TEXT,
  duration_min INTEGER,
  stops INTEGER,
  return_time TEXT,
  return_airline TEXT,
  layovers TEXT, -- "VIE 130, DXB 90": שדה התעופה ודקות ההמתנה
  return_layovers TEXT
);
CREATE INDEX offers_by_search ON offers (search_id);

-- הודעות שכבר טופלו, כדי שהודעה כפולה מטלגרם לא תבוצע פעמיים
CREATE TABLE updates (
  id INTEGER PRIMARY KEY,
  received_at INTEGER NOT NULL
);

-- הגבלת קצב וקודי הזמנה שגויים, גם למי שעוד לא הצטרף
CREATE TABLE senders (
  chat_id TEXT PRIMARY KEY,
  minute INTEGER NOT NULL,
  messages INTEGER NOT NULL,
  wrong_codes INTEGER NOT NULL DEFAULT 0,
  blocked_until INTEGER NOT NULL DEFAULT 0,
  notified INTEGER NOT NULL DEFAULT 0 -- כבר קיבל את ההודעה "בהזמנה בלבד"
);
