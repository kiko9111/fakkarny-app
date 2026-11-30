import { describe, expect, it } from "vitest";
import { severalRequests, understand } from "./index";
import { parseWhen as pw } from "./when";
import { fold } from "./text";
const parseWhen = (t: string, n: { local: string }) => pw(fold(t), n);
import { pickUnderstood } from "./clarify";

const now = "2026-11-19T10:00"; // Thursday
const u = (text: string, extra: Partial<Parameters<typeof understand>[0]> = {}) => understand({ text, nowLocal: now, ...extra });

describe("when", () => {
  it("reads days and clocks in three scripts", () => {
    expect(parseWhen("بكره الساعه ٣ العصر", { local: now })).toMatchObject({ date: "2026-11-20", clocks: [{ h: 15, m: 0 }] });
    expect(parseWhen("ba3d bokra el sa3a 4 w nos", { local: now })).toMatchObject({ date: "2026-11-21", clocks: [{ h: 16, m: 30 }] });
    expect(parseWhen("next monday at 9am", { local: now })).toMatchObject({ date: "2026-11-23", clocks: [{ h: 9, m: 0 }] });
  });
  it("reads repeats and relative times", () => {
    expect(parseWhen("every 8 hours", { local: now })).toMatchObject({ repeat: 480 });
    expect(parseWhen("كمان نص ساعه", { local: now })).toMatchObject({ relMin: 30 });
  });
  it("chains hours forward", () => {
    expect(parseWhen("الساعه ٢ و ٨", { local: now }).clocks.map(({ h, m }) => ({ h, m }))).toEqual([{ h: 14, m: 0 }, { h: 20, m: 0 }]);
  });
});

describe("understand", () => {
  it("makes a place reminder without asking for a time", () => {
    const r = u("فكرني أشتري عيش لما أوصل السوبر ماركت");
    expect(r.ask).toBeNull();
    expect(r.create_items).toEqual([{ type: "task", title: "أشتري عيش", place: "السوبر ماركت", place_on: "arrive" }]);
    expect(u("lama a5rog men el shoghl fakarny akalem mama").create_items[0]).toMatchObject({ place: "el shoghl", place_on: "leave" });
    expect(u("remind me to call mom when I get home").create_items[0]).toMatchObject({ title: "call mom", place: "home" });
  });
  it("sets reminders with exact times, follow-ups and importance", () => {
    expect(u("عندي دكتور عيون يوم الاحد الساعة ٥ ونص").create_items[0]).toMatchObject({ type: "reminder", due_at_local: "2026-11-22T17:30", follow_up_at_local: "2026-11-22T18:30" });
    expect(u("remind me every 8 hours to take my antibiotic").create_items[0]).toMatchObject({ repeat_every_minutes: 480, important: true });
  });
  it("asks for a missing time instead of guessing", () => {
    const r = u("فكرني أكلم خالد");
    expect(r.ask).toBe("time");
    expect(r.create_items).toHaveLength(0);
  });
  it("leaves plain talk alone", () => {
    for (const text of ["النهارده كان يوم طويل اوي في الشغل", "el match bokra el sa3a 9 hayb2a nar", "watched a great movie last night"]) {
      const r = u(text);
      expect([r.create_items, r.update_items, r.app_actions]).toEqual([[], [], []]);
    }
  });
  it("records debts both ways", () => {
    expect(u("سلفت محمود ٥٠٠ جنيه").create_items[0]?.debt).toEqual({ person: "محمود", amount: 500, direction: "owed_to_me" });
    expect(u("3alaya 500 l 7assan").create_items[0]?.debt).toMatchObject({ amount: 500, direction: "i_owe" });
  });
  it("changes open items by what they're about", () => {
    const openItems = [{ id: "a", type: "reminder" as const, title: "Call the plumber", due_local: "2026-11-20T10:00" }];
    expect(u("change the plumber to 11", { openItems }).update_items).toEqual([{ id: "a", due_at_local: "2026-11-20T11:00", remind_at_local: "2026-11-20T11:00" }]);
    expect(u("cancel the plumber", { openItems }).ask).toBe("confirm");
  });
  it("splits the bill with circle members by name", () => {
    const app = { circles: [{ name: "البيت", kind: "family", members: ["منى", "عمر"] }] };
    expect(u("2asem 750 ben ana w mona w omar", { app }).app_actions[0]).toMatchObject({ kind: "split_bill", amount: 750, people: ["منى", "عمر"] });
  });
  it("reads bare hours, thousands and names across scripts (holdout4 misses)", () => {
    expect(u("صحيني بكرة ٦ ونص").create_items[0]).toMatchObject({ due_at_local: "2026-11-20T06:30", alarm: true });
    expect(u("remind me bokra 9 to send el report").create_items[0]).toMatchObject({ type: "reminder", due_at_local: "2026-11-20T09:00" });
    expect(u("fkrny 5 ela rob3 akalem 5alty").create_items[0]?.due_at_local).toBe("2026-11-19T16:45");
    expect(u("دفعت ١٬٢٠٠ للسباك").app_actions[0]).toMatchObject({ kind: "log_money", amount: 1200 });
    const app = { circles: [{ name: "الشغل", kind: "friends", members: ["سامي", "Nada"] }] };
    expect(u("salaft nada 1500", { app }).create_items[0]?.debt).toMatchObject({ person: "Nada", amount: 1500 });
    expect(u("transfer money to the landlord tomorrow at 1", { app }).app_actions).toEqual([]);
    const openItems = [{ id: "d", type: "debt" as const, title: "سامي عليه ٢٠٠", debt_person: "سامي", debt_amount: 200, debt_direction: "owed_to_me" as const }];
    expect(u("sami raga3ly el felous", { app, openItems }).update_items).toEqual([{ id: "d", status: "done" }]);
  });
  it("answers Zaki's questions however the phone model worded them (QA run)", () => {
    const openItems = [
      { id: "a", type: "reminder" as const, title: "a5od الدوا", due_local: "2026-11-20T16:45" },
      { id: "b", type: "task" as const, title: "اكلم السباك" },
    ];
    // Cancel asked first; the model said "تمام، قولّي بس التفاصيل؟" instead of "ألغي «…»؟".
    const yes = u("ايوه", { openItems, history: [{ role: "user", text: "الغي ميعاد الدوا" }, { role: "assistant", text: "تمام، قولّي بس التفاصيل؟" }] });
    expect(yes.update_items).toEqual([{ id: "a", status: "cancelled" }]);
    // A task request, in the app's own wording.
    const ok = u("ماشي هجيبه", { history: [{ role: "assistant", text: "طلب من Mona في «البيت»: تجيب عيش. براحتك 🌟" }] });
    expect(ok.app_actions).toEqual([{ kind: "task_answer", person: "Mona", answer: "yes" }]);
  });
  it("names a circle without the ل of \"for\"", () => {
    const name = (t: string) => (u(t).app_actions[0] as { name?: string } | undefined)?.name;
    expect(name("اعمل دايرة للعيلة")).toBe("العيلة");
    expect(name("اعمل جروب لشلة الكورة")).toBe("شلة الكورة");
  });
  it("reads holdout5 misses: thousands, borrowed-from-me, custom sections and trackers", () => {
    const app = {
      circles: [{ name: "صحاب الكلية", kind: "friends", members: ["Youssef", "Mariam"] }],
      sections: [{ name: "فواتير", kind: "expense" as const }, { name: "شغل حر", kind: "income" as const }],
      trackers: [{ kind: "custom", name: "المشي", goal: 30 }, { kind: "custom", name: "الصلاة", goal: 5 }, { kind: "water", goal: 8 }],
    };
    expect(u("spent 1,250 on the plumber", { app }).app_actions[0]).toMatchObject({ kind: "log_money", amount: 1250 });
    expect(u("مريم مستلفة مني ١٠٠٠", { app }).create_items[0]?.debt).toMatchObject({ amount: 1000, direction: "owed_to_me" });
    expect(u("انا مديون ليوسف ب ٦٠٠", { app }).create_items[0]?.debt).toMatchObject({ amount: 600, direction: "i_owe" });
    expect(u("دفعت فاتورة الكهربا ٦٥٠", { app }).app_actions[0]).toMatchObject({ section: "فواتير", amount: 650 });
    expect(u("got paid 4000 for the freelance job", { app }).app_actions[0]).toMatchObject({ section: "شغل حر", money_kind: "income" });
    expect(u("walked 20 minutes", { app }).app_actions[0]).toMatchObject({ kind: "log_tracker", tracker: "المشي", amount: 20 });
    expect(u("صليت الضهر", { app }).app_actions[0]).toMatchObject({ kind: "log_tracker", tracker: "الصلاة" });
    expect(u("shrebt kobayten maya", { app }).app_actions[0]).toMatchObject({ kind: "log_tracker", amount: 2 });
    expect(u("fakkarny ba3d rob3 sa3a at2aked men el forn").create_items[0]?.due_at_local).toBe("2026-11-19T10:15");
    expect(u("fakkarny 3al 7 ashoof el match").create_items[0]?.due_at_local).toBe("2026-11-19T19:00");
    expect(u("5alast el ghasil", { openItems: [{ id: "g", type: "reminder", title: "أنشر الغسيل" }] }).update_items).toEqual([{ id: "g", status: "done" }]);
  });
  it("flags crisis and does nothing else", () => {
    expect(u("مبقتش عايز أعيش")).toMatchObject({ crisis: true, create_items: [] });
  });
});

describe("pickUnderstood", () => {
  it("keeps the code's own reading and uses a rewrite only when it found nothing", () => {
    const original = u("3andy doctor bokra el sa3a 5");
    const rewrite = u("عندي دكتور بكرة الساعة 6");
    expect(pickUnderstood(original, rewrite)).toBe(original);
    const none = u("3ndydctrbkr5");
    expect(pickUnderstood(none, rewrite).create_items[0]?.due_at_local).toBe("2026-11-20T18:00");
  });
});

describe("several asks in one message, and the family's shorthand (weekly must-have, 2026-11-30)", () => {
  const app = { circles: [{ name: "البيت", kind: "family", members: ["تامر", "سليم", "ليلى"] }], sections: [{ name: "بنزين", kind: "expense" }] };
  const r = (text: string) => understand({ text, nowLocal: "2026-11-19T10:00", app });
  it("splits at commas and 'and' only when each piece does something", () => {
    const a = r("فكرني بكرة ١١ البنك، وكريم خد ٢٠٠، وضيف رز للطلبات");
    expect(a.create_items.map((i) => i.type)).toEqual(["reminder", "debt", "list_item"]);
    const b = r("فكرني السبت ٩ الدكتور و١٢ النادي");
    expect(b.create_items.map((i) => i.due_at_local)).toEqual(["2026-11-21T09:00", "2026-11-21T12:00"]);
    expect(severalRequests({ text: "add لبن to the list and remind me بكرة ٩ الدكتور", nowLocal: "2026-11-19T10:00", app })).toBe(true);
  });
  it("keeps one thing whole", () => {
    expect(r("ياسين استلف مني ٢٠٠ عشان الرحلة وقال هيرجعهم الخميس").create_items).toHaveLength(1);
    expect(r("فكرني بالجيم كل حد وتلات الساعة 8 بالليل").create_items).toHaveLength(1);
    expect(r("غلطت، مشربتش الكوباية دي").app_actions.length).toBeLessThanOrEqual(1);
    expect(severalRequests({ text: "فكرني اجيب عيش ولبن", nowLocal: "2026-11-19T10:00", app })).toBe(false);
  });
  it("reads a job said name first", () => {
    expect(r("ليلى تنام ٩").app_actions[0]).toMatchObject({ kind: "assign_task", person: "ليلى", due_at_local: "2026-11-19T21:00" });
    expect(r("Selim takes the trash and Laila sets the table").app_actions.map((a) => (a as { person: string }).person)).toEqual(["سليم", "ليلى"]);
    expect(r("سليم وليلى يرتبوا الصالة").app_actions).toHaveLength(2);
    expect(r("ليلى تعبانة").app_actions).toHaveLength(0);
    expect(r("Selim loves pizza").app_actions).toHaveLength(0);
  });
  it("adds to the household list by its name", () => {
    expect(r("dif 3ads w roz lel list").create_items.map((i) => i.title)).toEqual(["3ads", "roz"]);
    expect(r("ضيف رز للطلبات").create_items[0]).toMatchObject({ type: "list_item", title: "رز" });
  });
  it("reads the hour-word typo", () => {
    expect(r("فكرنى يوم الاتنين السعه ٤ بالكورس").create_items[0]?.due_at_local).toBe("2026-11-23T16:00");
  });
  it("reads a time said before the ask, and 'around 10' after a period word", () => {
    expect(r("بعد العصر فكرني اكلم المدرسة").create_items[0]?.due_at_local).toBe("2026-11-19T16:00");
    const c = r("بص انا محتاجة تفكرني الخميس الجاي الصبح كده على ١٠ اروح السجل المدني").create_items[0];
    expect(c).toMatchObject({ due_at_local: "2026-11-26T10:00", title: "اروح السجل المدني" });
    expect(r("fkrny el 7d 5 b dktor el 3eyoon").create_items[0]?.due_at_local).toBe("2026-11-22T17:00");
  });
  it("reads a dated family event and asks who for an unnamed job", () => {
    expect(r("السبت الجاي فرح بنت عمي").create_items[0]?.due_at_local?.slice(0, 10)).toBe("2026-11-21");
    expect(r("حد يودي الهدوم المكوجي").ask).toBe("person");
    expect(r("حد يعرف دكتور اسنان كويس").ask).toBeNull();
  });
  it("reads chores said name first, several at once, and who drives whom", () => {
    const fam = { circles: [{ name: "البيت", kind: "family" as const, members: ["تامر", "سليم", "ليلى", "Tamer", "Laila"] }] };
    const rr = (text: string) => understand({ text, nowLocal: "2026-11-19T10:00", app: fam });
    expect(rr("tamer yegib 3esh w howa rage3").app_actions[0]).toMatchObject({ kind: "assign_task", person: "تامر" });
    expect(rr("سليم يجيب العيش وليلى ترتب السفرة").app_actions.map((a) => (a as { person: string }).person)).toEqual(["سليم", "ليلى"]);
    expect(rr("2oly l laila troti2 odetha").app_actions[0]).toMatchObject({ kind: "assign_task", person: "ليلى" });
    const drive = rr("Laila has piano at 5, Tamer drives her").app_actions;
    expect(drive).toHaveLength(1);
    expect(drive[0]).toMatchObject({ kind: "assign_task", title: "Drive Laila to piano", due_at_local: "2026-11-19T17:00" });
    expect(rr("سليم يحب البيتزا").app_actions).toHaveLength(0);
  });
  it("reads 'around 4', 'after isha', a ran-out thing and a clinic's notice", () => {
    expect(r("remind me tomorrow around 4 to pick up the dry cleaning").create_items[0]).toMatchObject({ title: "pick dry cleaning", due_at_local: "2026-11-20T16:00" });
    expect(r("فكرني بكرة على ٤ كده اعدي على الترزي").create_items[0]?.due_at_local).toBe("2026-11-20T16:00");
    expect(r("بعد العشا فكرني اكلم ماما").create_items[0]?.due_at_local).toBe("2026-11-19T20:00");
    expect(r("الزيت خلص").create_items[0]).toMatchObject({ type: "list_item", title: "زيت" });
    expect(r("الشغل خلص").create_items).toHaveLength(0);
    expect(r("تم تأكيد حجزكم مع د. منى يوم الثلاثاء ٢٤/١١ الساعة ٥ مساءً").create_items[0]?.due_at_local).toBe("2026-11-24T17:00");
    expect(r("Reminder: school trip on Tuesday Nov 24, bus leaves at 7:30am, bring lunch").create_items).toHaveLength(1);
  });
});
