import type { SameKeys } from "./shape";

// Layout rebuild: the Me tab and its /me/* pages (owner: the me area). Reached as t.lay.me.<key>. Same keys in both languages.
const ar = {
  /** The plan line under the name on Me, and the plan card in Payments. */
  planFree: "الباقة المجانية",
  planPro: "زكي برو",
  planFamily: "زكي فاميلي",
  planUntil: "{plan} لحد {date}",

  /** The rows on Me. Each opens one page with the same title. */
  zaki: "أنا وزكي",
  look: "الشكل واللغة",
  reminders: "التذكيرات والمنبّهات",
  payments: "الدفع",
  memory: "زكي فاكر إيه",
  privacy: "الخصوصية وبياناتي",
  advanced: "متقدم",
  invite: "اعزم صاحبك",
  news: "أخبارك كل يوم",
  city: "مدينتك",

  /** The three groups on Me. */
  groupZaki: "زكي",
  groupPhone: "الموبايل ده",
  groupAccount: "الحساب",

  /** Value lines under the rows. */
  memoriesCount: "{n} حاجات",
  memoriesOne: "حاجة واحدة",
  signedIn: "داخل بحسابك",
  signedOut: "من غير حساب",
  checkEvery2: "كل ساعتين",
  checkEvery4: "كل 4 ساعات",
  checkOff: "مش بيطمّن",
  alarmsCount: "منبّهات: {n}",
  alarmsOne: "منبّه واحد",
  placesCount: "أماكن: {n}",
  placesOne: "مكان واحد",
  instapaySet: "لينك إنستاباي متسجّل",
  instapayNone: "مفيش لينك إنستاباي",

  /** Zaki and me. */
  aboutYou: "عنك",
  howZakiTalks: "كلام زكي",
  yourDay: "يومك",
  direct: "فكّرني بوضوح",
  coachTips: "نصايح أطلب بيها أحسن",

  /** Reminders and alarms. */
  alarmsNone: "مفيش منبّهات",

  /** Look and language. */
  theme: "اللون",

  /** Payments. */
  plan: "باقتك",

  /** Privacy and my data. */
  account: "الحساب",
  yourData: "بياناتك",

  /** Daily news: the brief Zaki sends at a chosen time about the topics picked. */
  newsOff: "مقفولة",
  newsTopics: "المواضيع",
  newsTime: "الساعة كام",
  newsMax: "5 مواضيع بالكتير",
  topics: {
    egypt: "مصر",
    world: "العالم",
    football: "الكورة",
    sports: "الرياضة",
    ai: "الذكاء الاصطناعي",
    tech: "التكنولوجيا",
    cars: "العربيات",
    business: "الاقتصاد والفلوس",
    science: "العلوم",
    health: "الصحة",
    entertainment: "أفلام ومسلسلات",
    gaming: "الألعاب",
  },

  /** Advanced: which update is running. */
  appUpdate: "تحديث التطبيق",
  builtIn: "النسخة الأصلية",
  updateNow: "حدّث دلوقتي",
  upToDate: "آخر تحديث عندك",
  updateOff: "النسخة دي مش بتاخد تحديثات",

  /** City: sets prayer times, holidays and money. */
  cityNone: "مش متحددة",
  prayerToday: "الصلاة النهارده",
  holidaysAhead: "الإجازات الجاية",
  holidayDays: "{n} أيام",
  expected: "متوقّع",
  notOff: "مش إجازة",
  cityAsk: "مدينتك إيه؟ عشان أظبط مواعيد الصلاة والإجازات والعملة عليها.",
  cityPick: "اختار مدينتك",
};

const en: SameKeys<typeof ar> = {
  planFree: "Free plan",
  planPro: "Zaki Pro",
  planFamily: "Zaki Family",
  planUntil: "{plan} until {date}",

  zaki: "Zaki and me",
  look: "Look and language",
  reminders: "Reminders and alarms",
  payments: "Payments",
  memory: "What Zaki remembers",
  privacy: "Privacy and my data",
  advanced: "Advanced",
  invite: "Invite a friend",
  news: "Daily news",
  city: "City",

  groupZaki: "Zaki",
  groupPhone: "This phone",
  groupAccount: "Account",

  memoriesCount: "{n} things",
  memoriesOne: "1 thing",
  signedIn: "Signed in",
  signedOut: "No account",

  checkEvery2: "Every 2 hours",
  checkEvery4: "Every 4 hours",
  checkOff: "No check-ins",
  alarmsCount: "{n} alarms",
  alarmsOne: "1 alarm",
  placesCount: "{n} places",
  placesOne: "1 place",
  instapaySet: "InstaPay link added",
  instapayNone: "No InstaPay link",

  aboutYou: "You",
  howZakiTalks: "How Zaki talks",
  yourDay: "Your day",
  direct: "Remind me plainly",
  coachTips: "Tips to ask better",

  alarmsNone: "No alarms yet",

  theme: "Colour",

  plan: "Your plan",

  account: "Account",
  yourData: "Your data",

  newsOff: "Off",
  newsTopics: "Topics",
  newsTime: "Time",
  newsMax: "5 topics at most",
  topics: {
    egypt: "Egypt",
    world: "World",
    football: "Football",
    sports: "Sports",
    ai: "AI",
    tech: "Tech",
    cars: "Cars",
    business: "Business",
    science: "Science",
    health: "Health",
    entertainment: "Movies and TV",
    gaming: "Gaming",
  },

  appUpdate: "App update",
  builtIn: "Built-in version",
  updateNow: "Update now",
  upToDate: "You have the latest",
  updateOff: "This build takes no updates",

  cityNone: "Not set",
  prayerToday: "Prayer today",
  holidaysAhead: "Holidays ahead",
  holidayDays: "{n} days",
  expected: "expected",
  notOff: "not a day off",
  cityAsk: "Which city are you in? I'll match prayer times, holidays and money to it.",
  cityPick: "Pick your city",
};

export const strings = { "ar-EG": ar, en } as const;
