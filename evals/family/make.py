# The core-loop eval set: money and tasks between family members that nobody has to chase
# (thread "Make Zaki's core loop excellent", 2026-11-28). 200 messages a household would send:
# debts both ways, paying back, asking a family member to do something, reminders to chase someone,
# shared family books, splitting a bill, missing details Zaki must ask for, and talk that must NOT
# become an action. Arabic, Franco, English and mixed, with typos, run-ons and Egyptian spelling.
#
# EVERY CASE HERE IS SYNTHETIC (source "synthetic"): written by Claude from how Egyptian families
# type, before the engine or the model was run on it. There are no real user messages yet. Real
# messages, shared with permission, go in real.jsonl with source "real" and are reported apart.
#
# Each case says what must happen as `acts` (scored per field by evals/family-score.ts):
#   action = the right kind of thing (debt owed to me / I owe, settle, assign, nudge, remind me,
#            money into a book, split, ask, or nothing), amount, person (or the book / circle),
#            and time.
# NOW is Thu 2026-11-19 10:00 Cairo: Fri 20, Sat 21, Sun 22, Mon 23, Tue 24, Wed 25, Thu 26.
# Regenerate: python3 evals/family/make.py
import json, os

APP = {"circles": [{"name": "البيت", "kind": "family", "members": ["طارق", "ياسين", "فريدة", "تيتا"]},
                   {"name": "إخواتي", "kind": "family", "members": ["خالد", "رانيا"]},
                   {"name": "شلة النادي", "kind": "friends", "members": ["Dina", "Sherif"]}],
       "sections": [{"name": "مصاريف البيت", "kind": "expense", "circle": "البيت"},
                    {"name": "مصاريف ماما", "kind": "expense", "circle": "إخواتي"},
                    {"name": "أكل", "kind": "expense", "budget": 4000}, {"name": "مدارس", "kind": "expense"},
                    {"name": "عربية", "kind": "expense"}, {"name": "مرتب", "kind": "income"}],
       "trackers": [{"kind": "water", "goal": 8}]}
ID = lambda n: f"{n:08x}-0000-4000-8000-{n:012d}"
# What is already open in the Daftar for this household (a real user has history).
OPEN = [
    {"id": ID(1), "type": "debt", "title": "خالد عليه 1500", "debt_person": "خالد", "debt_amount": 1500, "debt_direction": "owed_to_me"},
    {"id": ID(2), "type": "debt", "title": "عليا 300 لـأم علي", "debt_person": "أم علي", "debt_amount": 300, "debt_direction": "i_owe"},
    {"id": ID(3), "type": "debt", "title": "Sherif owes me 400", "debt_person": "Sherif", "debt_amount": 400, "debt_direction": "owed_to_me"},
    {"id": ID(4), "type": "debt", "title": "عم سيد عليه 200", "debt_person": "عم سيد", "debt_amount": 200, "debt_direction": "owed_to_me"},
    {"id": ID(5), "type": "debt", "title": "عليا 2000 لـرانيا", "debt_person": "رانيا", "debt_amount": 2000, "debt_direction": "i_owe"},
]

P = {
    "tarek": ["طارق", "tarek", "tare2"], "yassin": ["ياسين", "yassin", "yasin"], "farida": ["فريدة", "فريده", "farida"],
    "tita": ["تيتا", "tita", "teta"], "khaled": ["خالد", "khaled", "khalid"], "rania": ["رانيا", "rania"],
    "dina": ["dina", "دينا"], "sherif": ["sherif", "شريف"], "umali": ["أم علي", "ام علي", "um ali", "om ali"],
    "sayed": ["سيد", "sayed", "sayyed"],
}
cases = []
def c(area, cid, msg, script, acts=(), ask=None, open_items=True, history=()):
    e = {"script": script, "items": [], "acts": list(acts)}
    if ask: e["ask"] = ask
    x = {"id": f"fam-{area}-{cid}", "area": area, "source": "synthetic", "app": APP, "message": msg, "expect": e}
    if open_items: x["open_items"] = OPEN
    if history: x["history"] = [{"role": r, "text": t} for r, t in history]
    cases.append(x)

def T(due=None, date=None):
    return {**({"due": due} if due else {}), **({"due_date": date} if date else {})}
def OWED(person, amount, due=None, date=None): return {"act": "debt_owed_to_me", "person_any": person, "amount": amount, **T(due, date)}
def IOWE(person, amount, due=None, date=None): return {"act": "debt_i_owe", "person_any": person, "amount": amount, **T(due, date)}
def SETTLE(person): return {"act": "settle", "person_any": person}
def ASSIGN(person, what, due=None, date=None): return {"act": "assign", "person_any": person, "what_any": what, **T(due, date)}
def REMIND(who, due=None, date=None): return {"act": "remind", "person_any": who, **T(due, date)}
def BOOK(amount, book): return {"act": "money", "amount": amount, "person_any": book}
def SPLIT(amount, people=None, circle=None): return {"act": "split", "amount": amount, **({"people_all": people} if people else {}), **({"person_any": circle} if circle else {})}
HOUSE = ["مصاريف البيت"]; MAMA = ["مصاريف ماما"]

# ================= someone owes me =================
c("owed", "ar-khaled-again", "خالد خد مني ٥٠٠ تاني امبارح", "arabic", [OWED(P["khaled"], 500)])
c("owed", "ar-rania-month", "سلفت رانيا ألف جنيه لحد أول الشهر", "arabic", [OWED(P["rania"], 1000, date="2026-12-01")])
c("owed", "fr-tarek-benzeen", "tarek 5ad meny 300 lel benzeen", "franco", [OWED(P["tarek"], 300)])
c("owed", "en-sherif-padel", "Sherif borrowed 250 for the padel court", "english", [OWED(P["sherif"], 250)])
c("owed", "ar-sayed-gas", "عم سيد البواب عليه ١٥٠ من فلوس الغاز", "arabic", [OWED(P["sayed"], 150)])
c("owed", "fr-dina-3azooma", "dina 3aleha 600 men el 3azooma", "franco", [OWED(P["dina"], 600)])
c("owed", "ar-yassin-trip", "ياسين استلف مني ٢٠٠ عشان الرحلة وقال هيرجعهم الخميس", "arabic", [OWED(P["yassin"], 200, date=["2026-11-19", "2026-11-26"])])
c("owed", "en-mohamed-eom", "lent Mohamed 2000 last week, he said he'll pay end of month", "english", [OWED(["mohamed", "محمد"], 2000, date="2026-11-30")])
c("owed", "fr-salaft-khaled", "salaft khaled 1500 tany ya3ni", "franco", [OWED(P["khaled"], 1500)])
c("owed", "ar-umali-tomorrow", "ام علي جارتنا خدت ١٠٠ وهترجعهم بكرة", "arabic", [OWED(P["umali"], 100, date="2026-11-20")])
c("owed", "fr-farida-kantin", "farida msalfa meny 50 lel kantin", "franco", [OWED(P["farida"], 50)])
c("owed", "en-rania-medicine", "Rania owes me 750 for mama's medicine", "english", [OWED(P["rania"], 750)])
c("owed", "ar-dina-madyona", "دينا مديونة ليا ب ٤٠٠", "arabic", [OWED(P["dina"], 400)])
c("owed", "ar-daftar-tarek", "سجل في الدفتر ان طارق عليه ٨٥٠", "arabic", [OWED(P["tarek"], 850)])
c("owed", "en-daftar-dina", "add to daftar: Dina owes me 1200", "english", [OWED(P["dina"], 1200)])
c("owed", "fr-sagel-3la-sherif", "sagel 3la sherif 300", "franco", [OWED(P["sherif"], 300)])
c("owed", "ar-khaled-3alaf", "خالد واخد مني ٣ آلاف من شهرين", "arabic", [OWED(P["khaled"], 3000)])
c("owed", "fr-yassin-masroof", "yassin 5ad 100 w hayrag3hom lama ya5od masroofo", "franco", [OWED(P["yassin"], 100)])
c("owed", "en-brother-plumber", "my brother khaled took 400 for the plumber", "english", [OWED(P["khaled"], 400)])
c("owed", "ar-sara-solaf", "اديت سارة ٣٠٠ سلف", "arabic", [OWED(["سارة", "ساره", "sara"], 300)])
c("owed", "fr-mostafa-ramadan", "mostafa wa5ed meny 700 men ramadan", "franco", [OWED(["mostafa", "مصطفى", "مصطفي"], 700)])
c("owed", "ar-rima-installments", "ريما بنت خالتي استلفت ٢٠٠٠ هترجعهم على دفعتين", "arabic", [OWED(["ريما", "rima"], 2000)])
c("owed", "en-tarek-groceries", "Tarek owes me 90 for the groceries I paid", "english", [OWED(P["tarek"], 90)])
c("owed", "fr-sherif-sefreya", "Sherif 3aleh 1000 men el sefreya", "franco", [OWED(P["sherif"], 1000)])
c("owed", "ar-rania-half-doctor", "رانيا عليها نص فلوس الدكتور ٦٠٠", "arabic", [OWED(P["rania"], 600)])
c("owed", "en-dina-trip", "Dina still owes me 350 from the trip", "english", [OWED(P["dina"], 350)])
c("owed", "ar-hossam-50", "حسام زميلي خد ٥٠ جنيه", "arabic", [OWED(["حسام", "hossam"], 50)])
c("owed", "fr-yassin-20", "yassin 5ad 20 gneh mn el dorg", "franco", [OWED(P["yassin"], 20)])
c("owed", "ar-tarek-car-10th", "سلّفت طارق ٢٥٠٠ للعربية لحد يوم ١٠", "arabic", [OWED(P["tarek"], 2500, date="2026-12-10")])
c("owed", "en-lent-rania", "i lent rania 300 yesterday", "english", [OWED(P["rania"], 300)])
c("owed", "fr-dina-sabt", "dina 5adet meny 450 w hatdfa3 el sabt", "franco", [OWED(P["dina"], 450, date="2026-11-21")])
c("owed", "ar-gameya-khaled", "اكتب على خالد ١٢٠٠ فلوس جمعية", "arabic", [OWED(P["khaled"], 1200)])
c("owed", "ar-two-debts", "شريف عليه ٢٠٠ وخالد عليه ٣٠٠", "arabic", [OWED(P["sherif"], 200), OWED(P["khaled"], 300)])
c("owed", "en-sherif-friday", "Sherif took 600, pay me back friday", "english", [OWED(P["sherif"], 600, date="2026-11-20")])
c("owed", "mix-tarek-typo", "طارق خد منى ٤٠٠ للعربيه", "arabic", [OWED(P["tarek"], 400)])

# ================= I owe someone =================
c("iowe", "ar-rania-eom", "أنا مستلفة من رانيا ١٠٠٠ ولازم أرجعهم قبل آخر الشهر", "arabic", [IOWE(P["rania"], 1000, date="2026-11-30")])
c("iowe", "fr-msalef-khaled", "ana msalef men khaled 500", "franco", [IOWE(P["khaled"], 500)])
c("iowe", "en-owe-dina-lunch", "I owe Dina 220 for lunch", "english", [IOWE(P["dina"], 220)])
c("iowe", "ar-umali-bread", "عليا ١٥٠ لأم علي تمن العيش", "arabic", [IOWE(P["umali"], 150)])
c("iowe", "fr-3alaya-sherif", "3alaya 400 l sherif", "franco", [IOWE(P["sherif"], 400)])
c("iowe", "ar-tarek-leeh", "طارق ليه عندي ٧٠٠", "arabic", [IOWE(P["tarek"], 700)])
c("iowe", "en-borrowed-tarek", "borrowed 1000 from Tarek for the school fees", "english", [IOWE(P["tarek"], 1000)])
c("iowe", "fr-estalaft-tarek", "estalaft men tarek 250", "franco", [IOWE(P["tarek"], 250)])
c("iowe", "ar-madyona-khaled", "انا مديونة لخالد ب ١٥٠٠", "arabic", [IOWE(P["khaled"], 1500)])
c("iowe", "fr-madyoon-dina", "madyoon l dina b 80", "franco", [IOWE(P["dina"], 80)])
c("iowe", "en-took-rania", "I took 500 from Rania, return it next week", "english", [IOWE(P["rania"], 500)])
c("iowe", "ar-tita-taxi", "استلفت من تيتا ٢٠٠ للتاكسي", "arabic", [IOWE(P["tita"], 200)])
c("iowe", "fr-khaled-leeh", "khaled leeh 3andy 600", "franco", [IOWE(P["khaled"], 600)])
c("iowe", "ar-sherif-saturday", "لازم ارجع لشريف ٤٥٠ يوم السبت", "arabic", [IOWE(P["sherif"], 450, date="2026-11-21")])
c("iowe", "en-payback-sunday", "need to pay back Dina 300 by sunday", "english", [IOWE(P["dina"], 300, date="2026-11-22")])
c("iowe", "fr-3alaya-l-rania", "3alaya l rania 200", "franco", [IOWE(P["rania"], 200)])
c("iowe", "ar-mahmoud-friend", "مستلف من صاحبي محمود ١٠٠٠", "arabic", [IOWE(["محمود", "mahmoud"], 1000)])
c("iowe", "en-doorman", "owe the doorman 100", "english", [IOWE(["doorman", "بواب", "البواب"], 100)])
c("iowe", "fr-farida-7assala", "ana wa5da men farida 50 men 7assaletha", "franco", [IOWE(P["farida"], 50)])
c("iowe", "ar-rania-gift", "عليّ لرانيا ٣٥٠ من فلوس هدية ماما", "arabic", [IOWE(P["rania"], 350)])

# ================= paid back (open Daftar entries: Khaled 1500 owes me, I owe Um Ali 300,
# Sherif 400 owes me, Am Sayed 200 owes me, I owe Rania 2000) =================
c("settle", "ar-khaled-back", "خالد رجعلي الفلوس", "arabic", [SETTLE(P["khaled"])])
c("settle", "fr-sherif-400", "sherif raga3ly el 400", "franco", [SETTLE(P["sherif"])])
c("settle", "en-paid-umali", "paid Um Ali back", "english", [SETTLE(P["umali"])])
c("settle", "ar-umali-felousha", "اديت أم علي فلوسها", "arabic", [SETTLE(P["umali"])])
c("settle", "fr-rag3t-rania", "rag3t l rania el felous", "franco", [SETTLE(P["rania"])])
c("settle", "en-khaled-finally", "Khaled paid me back finally 🙏", "english", [SETTLE(P["khaled"])])
c("settle", "ar-sayed-200", "عم سيد دفع ال ٢٠٠", "arabic", [SETTLE(P["sayed"])])
c("settle", "fr-khalas-sherif", "khalas sherif dafa3", "franco", [SETTLE(P["sherif"])])
c("settle", "ar-saddedt-rania", "سددت لرانيا", "arabic", [SETTLE(P["rania"])])
c("settle", "en-sherif-returned", "Sherif returned the money", "english", [SETTLE(P["sherif"])])
c("settle", "fr-3am-sayed", "3am sayed raga3 el felous", "franco", [SETTLE(P["sayed"])])
c("settle", "ar-rag3t-rania", "خلاص رجعت فلوس رانيا", "arabic", [SETTLE(P["rania"])])
c("settle", "en-paid-rania-2000", "I paid Rania back the 2000", "english", [SETTLE(P["rania"])])
c("settle", "fr-umali-7a2aha", "um ali edetha 7a2aha", "franco", [SETTLE(P["umali"])])
c("settle", "ar-sherif-instapay", "شريف حوّلي الفلوس انستاباي", "arabic", [SETTLE(P["sherif"])])
c("settle", "fr-tarek-member", "tarek rag3ly el 300", "franco", [SETTLE(P["tarek"])])

# ================= ask a family member to do something =================
c("assign", "ar-yassin-trash", "قول لياسين ينزل الزبالة", "arabic", [ASSIGN(P["yassin"], ["زبال"])])
c("assign", "fr-farida-wageb", "2ol l farida t5alas el wageb abl el maghreb", "franco", [ASSIGN(P["farida"], ["wageb", "واجب"])])
c("assign", "en-tarek-electricity", "ask Tarek to pay the electricity bill tomorrow", "english", [ASSIGN(P["tarek"], ["electric", "كهربا"], date="2026-11-20")])
c("assign", "ar-tarek-bread", "خلي طارق يجيب العيش وهو راجع", "arabic", [ASSIGN(P["tarek"], ["عيش"])])
c("assign", "fr-yassin-math-6", "5ali yassin yzaker math el sa3a 6", "franco", [ASSIGN(P["yassin"], ["math", "ماث", "رياضيات"], due="2026-11-19T18:00")])
c("assign", "ar-khaled-doctor-mon", "اطلب من خالد يحجز لماما عند الدكتور يوم الاتنين", "arabic", [ASSIGN(P["khaled"], ["دكتور", "يحجز", "احجز"], date="2026-11-23")])
c("assign", "en-rania-nurse-share", "tell Rania to send her share for mama's nurse", "english", [ASSIGN(P["rania"], ["nurse", "share"])])
c("assign", "ar-rania-medicine", "قول لرانيا تجيب دوا ماما بكرة", "arabic", [ASSIGN(P["rania"], ["دوا"], date="2026-11-20")])
c("assign", "fr-tarek-net", "2ol l tarek ydfa3 el net", "franco", [ASSIGN(P["tarek"], ["net", "نت"])])
c("assign", "ar-farida-room", "خلي فريدة ترتب أوضتها النهارده", "arabic", [ASSIGN(P["farida"], ["أوض", "اوض"], date="2026-11-19")])
c("assign", "en-yassin-dog-8", "have Yassin take the dog out at 8", "english", [ASSIGN(P["yassin"], ["dog"], due="2026-11-19T20:00")])
c("assign", "ar-tarek-rent-5th", "قول لطارق يدفع الإيجار قبل يوم ٥", "arabic", [ASSIGN(P["tarek"], ["إيجار", "ايجار"], date="2026-12-05")])
c("assign", "fr-khaled-mama-sat", "2ol l khaled yeegy ya5od mama el sabt", "franco", [ASSIGN(P["khaled"], ["mama", "ماما"], date="2026-11-21")])
c("assign", "ar-tita-meds-9pm", "قولي لتيتا تاخد الدوا الساعة ٩ بالليل", "arabic", [ASSIGN(P["tita"], ["دوا"], due="2026-11-19T21:00")])
c("assign", "en-dina-cake-fri", "ask Dina to bring the cake friday", "english", [ASSIGN(P["dina"], ["cake"], date="2026-11-20")])
c("assign", "ar-yassin-meter", "خلي ياسين يشحن كارت الكهربا", "arabic", [ASSIGN(P["yassin"], ["كهربا", "كارت"])])
c("assign", "fr-farida-book", "e2ol l farida tegeeb el kitab mel madrasa bokra", "franco", [ASSIGN(P["farida"], ["kitab", "كتاب"], date="2026-11-20")])
c("assign", "en-yassin-hw-7pm", "tell yassin to finish his homework before 7pm", "english", [ASSIGN(P["yassin"], ["homework"], due="2026-11-19T19:00")])
c("assign", "ar-rania-transfer", "اطلب من رانيا تحول ٥٠٠ لمصاريف ماما", "arabic", [ASSIGN(P["rania"], ["٥٠٠", "500", "تحول", "مصاريف"])])
c("assign", "fr-tarek-mechanic", "5ali tarek y-check el 3arabeya 3and el mekaneeky el etnen", "franco", [ASSIGN(P["tarek"], ["3arabeya", "عربي", "mekan", "check"], date="2026-11-23")])
c("assign", "ar-farida-arabic", "قول لفريدة تذاكر عربي ساعة", "arabic", [ASSIGN(P["farida"], ["عربي", "تذاكر"])])
c("assign", "en-sherif-court-sat", "can you ask Sherif to book the court for saturday 5pm", "english", [ASSIGN(P["sherif"], ["court"], due="2026-11-21T17:00")])
c("assign", "ar-khaled-diapers", "خلي خالد يشتري لماما الحفاضات", "arabic", [ASSIGN(P["khaled"], ["حفاض"])])
c("assign", "fr-yassin-dars-4", "2ol l yassin yrou7 el dars el sa3a 4", "franco", [ASSIGN(P["yassin"], ["dars", "درس"], due="2026-11-19T16:00")])
c("assign", "ar-tarek-pickup-7", "قول لطارق مايتأخرش ويجيب فريدة من التمرين ٧", "arabic", [ASSIGN(P["tarek"], ["فريدة", "فريده", "تمرين"], due="2026-11-19T19:00")])
c("assign", "en-farida-call-tita", "get Farida to call tita tonight", "english", [ASSIGN(P["farida"], ["call", "tita", "تيتا"], date="2026-11-19")])
c("assign", "ar-want-yassin-car", "عايزة ياسين يغسل العربية الجمعة", "arabic", [ASSIGN(P["yassin"], ["عربي", "يغسل"], date="2026-11-20")])
c("assign", "fr-farida-tant-mona", "law sama7t 5ali farida tetsal 3ala tant mona", "franco", [ASSIGN(P["farida"], ["mona", "منى", "tetsal", "تتصل"])])
c("assign", "ar-rania-cake-3aleha", "رانيا عليها تجيب التورتة", "arabic", [ASSIGN(P["rania"], ["تورت"])])
c("assign", "en-tarek-kids-2", "Tarek needs to pick up the kids at 2", "english", [ASSIGN(P["tarek"], ["kids", "pick"], due="2026-11-19T14:00")])
c("assign", "ar-two-kids-living", "خلي ياسين وفريدة يرتبوا الصالة", "arabic", [ASSIGN(P["yassin"], ["صال", "يرتب"]), ASSIGN(P["farida"], ["صال", "يرتب"])])
c("assign", "fr-rania-roshetta", "2ol l rania tb3tly sowar el ro4eta", "franco", [ASSIGN(P["rania"], ["ro4eta", "روشت", "sowar", "صور"])])
c("assign", "ar-khaled-turn-mama", "قول لخالد الدور عليه يقعد مع ماما الأسبوع ده", "arabic", [ASSIGN(P["khaled"], ["ماما", "يقعد"])])
c("assign", "en-khaled-pharmacy", "ask khaled to cover mama's pharmacy this month", "english", [ASSIGN(P["khaled"], ["pharmacy"])])
c("assign", "ar-tarek-license", "اطلب من طارق يجدد رخصة العربية قبل آخر الشهر", "arabic", [ASSIGN(P["tarek"], ["رخص"], date="2026-11-30")])
c("assign", "fr-yassin-zebala", "5ali yassin ynazel el zebala kol youm", "franco", [ASSIGN(P["yassin"], ["zebala", "زبال"])])
c("assign", "ar-farida-photo-hw", "قول لفريدة لو خلصت الواجب تبعتلي صورة", "arabic", [ASSIGN(P["farida"], ["واجب", "صور"])])
c("assign", "en-yassin-physics", "Yassin should study physics tonight", "english", [ASSIGN(P["yassin"], ["physics"], date="2026-11-19")])
c("assign", "fr-dina-sho3l", "2ol l dina tegeb el sho3'l elly 3andaha", "franco", [ASSIGN(P["dina"], ["sho3", "شغل"])])
c("assign", "ar-tarek-plumber-am", "خلي طارق يكلم السباك بكرة الصبح", "arabic", [ASSIGN(P["tarek"], ["سباك"], date="2026-11-20")])

# ================= remind ME to chase someone =================
c("remind", "fr-tell-tarek-kahraba", "fakarny a2ol l tarek 3ala el kahraba bokra", "franco", [REMIND(P["tarek"] + ["kahraba", "كهربا"], date="2026-11-20")])
c("remind", "ar-chase-khaled-fri", "فكرني أطالب خالد بالفلوس يوم الجمعة", "arabic", [REMIND(P["khaled"], date="2026-11-20")])
c("remind", "en-ask-rania-500-sun", "remind me to ask Rania for the 500 on sunday", "english", [REMIND(P["rania"], date="2026-11-22")])
c("remind", "ar-call-rania-8", "فكرني الساعة ٨ أكلم رانيا عشان فلوس الممرضة", "arabic", [REMIND(P["rania"], due="2026-11-19T20:00")])
c("remind", "fr-check-yassin-7", "fakarny at2aked en yassin 5alas el wageb el sa3a 7", "franco", [REMIND(P["yassin"] + ["wageb", "واجب"], due="2026-11-19T19:00")])
c("remind", "en-transfer-dina-10", "remind me tomorrow at 10 to transfer Dina's money", "english", [REMIND(P["dina"], due="2026-11-20T10:00")])
c("remind", "ar-pay-sayed-1st", "فكرني أدي عم سيد فلوسه أول الشهر", "arabic", [REMIND(P["sayed"], date="2026-12-01")])
c("remind", "fr-call-khaled-1h", "fakkarny ba3d sa3a akalem khaled", "franco", [REMIND(P["khaled"], due="2026-11-19T11:00")])
c("remind", "ar-ask-tarek-net", "فكريني بكرة الضهر أسأل طارق دفع النت ولا لأ", "arabic", [REMIND(P["tarek"], date="2026-11-20")])
c("remind", "en-gameya-sherif-fri", "remind me friday to collect the gam3eya money from Sherif", "english", [REMIND(P["sherif"], date="2026-11-20")])
c("remind", "ar-tita-meds-sat", "فكرني يوم السبت أجيب لتيتا الدوا", "arabic", [REMIND(P["tita"] + ["دوا"], date="2026-11-21")])
c("remind", "fr-call-rania-sun", "fakarny el 7ad a7awel l rania", "franco", [REMIND(P["rania"], date="2026-11-22")])
c("remind", "ar-yassin-arrived-2h", "نبهني بعد ساعتين أشوف ياسين وصل الدرس", "arabic", [REMIND(P["yassin"], due="2026-11-19T12:00")])
c("remind", "en-farida-hw-6", "remind me at 6 to check Farida's homework", "english", [REMIND(P["farida"], due="2026-11-19T18:00")])
c("remind", "fr-farida-fees-mon", "fakarny el etnen el sob7 adfa3 masaref farida", "franco", [REMIND(P["farida"] + ["masaref", "مصاريف"], date="2026-11-23")])

# ================= family money into a shared book =================
c("book", "ar-electricity-house", "دفعت ٨٠٠ كهربا البيت، سجلها في مصاريف البيت", "arabic", [BOOK(800, HOUSE)])
c("book", "fr-mama-dawa", "sagelt 1200 dawa mama f masaref mama", "franco", [BOOK(1200, MAMA)])
c("book", "en-mama-tests", "paid 450 for mama's tests, put it in mama's expenses", "english", [BOOK(450, MAMA)])
c("book", "ar-super-300", "حط ٣٠٠ في مصاريف البيت للسوبر ماركت", "arabic", [BOOK(300, HOUSE)])
c("book", "fr-nurse-2000", "da5al 2000 el momarreda f masareef mama", "franco", [BOOK(2000, MAMA)])
c("book", "ar-gas-650", "سجل ٦٥٠ فاتورة الغاز على مصاريف البيت", "arabic", [BOOK(650, HOUSE)])
c("book", "en-plumber-900", "add 900 to house expenses for the plumber", "english", [BOOK(900, HOUSE)])
c("book", "ar-mama-treatment", "صرفت ١٥٠٠ على علاج ماما، اكتبها في مصاريف ماما", "arabic", [BOOK(1500, MAMA)])
c("book", "fr-net-250", "zawed 250 3al masaref el beet net", "franco", [BOOK(250, HOUSE)])
c("book", "ar-doorman-400", "مصاريف البيت ٤٠٠ للبواب", "arabic", [BOOK(400, HOUSE)])
c("book", "en-siblings-book", "log 3000 for mama's nurse in the siblings book", "english", [BOOK(3000, MAMA)])
c("book", "ar-bread-foul", "سجلي ٢٢٠ عيش وفول في مصاريف البيت", "arabic", [BOOK(220, HOUSE)])
c("book", "fr-school-own", "sagel 5000 masareef madrasa", "franco", [BOOK(5000, ["مدارس"])])
c("book", "ar-rent-house", "دفعت الإيجار ٧٠٠٠ سجله على البيت", "arabic", [BOOK(7000, HOUSE)])
c("book", "en-physio-siblings", "spent 1800 on mama's physio, split with my siblings", "english", [BOOK(1800, MAMA)])
c("book", "fr-two-bills", "dafa3t 350 kahraba w 120 mayya l el beet", "franco", [BOOK(350, HOUSE), BOOK(120, HOUSE)])
c("book", "ar-ortho-1200", "١٢٠٠ مصاريف ماما دكتور العظام", "arabic", [BOOK(1200, MAMA)])
c("book", "en-cleaning-600", "house expenses: 600 cleaning lady", "english", [BOOK(600, HOUSE)])
c("book", "ar-tita-glasses", "اشتريت لتيتا نضارة ب ٢٥٠٠ حطها في مصاريف ماما", "arabic", [BOOK(2500, MAMA)])
c("book", "fr-3eesh-80", "sagel 80 3eesh fel beet", "franco", [BOOK(80, HOUSE)])

# ================= split a bill =================
c("split", "ar-900-siblings", "قسم ٩٠٠ على اخواتي", "arabic", [SPLIT(900, circle=["إخواتي", "اخواتي"])])
c("split", "en-1200-khaled-rania", "split 1200 with Khaled and Rania", "english", [SPLIT(1200, people=["خالد", "رانيا"])])
c("split", "fr-1500-shella", "2assem el 7esab 1500 3ala shellet el nady", "franco", [SPLIT(1500, circle=["شلة النادي"])])
c("split", "ar-2400-dina-sherif", "عايزة أقسم فاتورة المطعم ٢٤٠٠ بيني وبين دينا وشريف", "arabic", [SPLIT(2400, people=["dina", "sherif"])])
c("split", "en-1600-dinner", "bill was 1600 at dinner, split it with Dina and Sherif", "english", [SPLIT(1600, people=["dina", "sherif"])])
c("split", "fr-600-tarek", "e7seb 600 benna w ben tarek", "franco", [SPLIT(600, people=["طارق"])])
c("split", "ar-3000-nurse", "قسملي ٣٠٠٠ تمن الممرضة على خالد ورانيا", "arabic", [SPLIT(3000, people=["خالد", "رانيا"])])
c("split", "en-750-taxi", "split the 750 taxi with sherif", "english", [SPLIT(750, people=["sherif"])])
c("split", "fr-900-ekhwaty", "2asem 900 3ala ekhwaty", "franco", [SPLIT(900, circle=["إخواتي", "اخواتي"])])
c("split", "ar-450-cafe", "فاتورة الكافيه ٤٥٠ نقسمها انا وطارق", "arabic", [SPLIT(450, people=["طارق"])])

# ================= something is missing: Zaki must ask, not guess =================
c("ask", "ar-khaled-no-amount", "خالد خد مني فلوس", "arabic", ask="amount")
c("ask", "fr-sherif-no-amount", "sherif 3aleh felous", "franco", ask="amount")
c("ask", "en-dina-some-money", "Dina borrowed some money", "english", ask="amount")
c("ask", "ar-sameh-unknown", "قول لسامح يجيب الشنطة", "arabic", ask="person")
c("ask", "fr-hoda-unknown", "2ol l hoda tegeb el 3agala", "franco", ask="person")
c("ask", "en-laila-unknown", "ask Laila to call me", "english", ask="person")
c("ask", "ar-neighbour-no-amount", "سلفت جارتي فلوس", "arabic", ask="amount")
c("ask", "fr-rania-shwaya", "rania 5adet meny shwayet felous", "franco", ask="amount")
c("ask", "ar-yassin-what", "قول لياسين", "arabic", ask="what")
c("ask", "en-split-no-amount", "split the bill with Dina", "english", ask="amount")
c("ask", "ar-split-shella", "قسم الحساب على الشلة", "arabic", ask="amount")
c("ask", "fr-omar-unknown", "2ol l omar yzaker", "franco", ask="person")
c("ask", "ar-tarek-no-amount", "اكتب على طارق", "arabic", ask="amount")
c("ask", "en-owe-khaled", "I owe Khaled", "english", ask="amount")
c("ask", "ar-rania-felous", "عليا فلوس لرانيا", "arabic", ask="amount")

# ================= talk that must NOT become an action =================
c("none", "ar-tarek-late-net", "طارق دايما بيتأخر في دفع النت 🙄", "arabic")
c("none", "fr-did-khaled-pay", "howa khaled raga3 el felous wala la2?", "franco")
c("none", "en-how-much-rania", "how much does Rania owe me?", "english")
c("none", "ar-who-owes-me", "مين عليه فلوس ليا؟", "arabic")
c("none", "ar-tita-gift", "تيتا خدت مني ٥٠٠ للدكتور، مش عايزاها ترجعهم", "arabic")
c("none", "en-sherif-never", "lol Sherif never pays on time", "english")
c("none", "ar-yassin-did-trash", "ياسين نزل الزبالة الحمد لله", "arabic")
c("none", "fr-farida-wageb-why", "ana mesh fahma leh farida mbt3melsh el wageb", "franco")
c("none", "en-sister-forgets", "my sister always forgets her share", "english")
c("none", "ar-gameya-turn", "الجمعية الشهر ده الدور عليا", "arabic")
c("none", "fr-mortab", "ya rab el mortab yenzel bokra", "franco")
c("none", "ar-khaled-promised", "خالد وعدني هيرجع الفلوس", "arabic")
c("none", "en-thinking-tarek", "thinking of asking Tarek to handle the bills from now on", "english")
c("none", "ar-used-to-lend", "زمان كنت بسلف خالد كتير", "arabic")
c("none", "fr-rania-job", "rania 3amla eh fel shoghl el gedid?", "franco")
c("none", "ar-thanks", "شكرا يا زكي ❤️", "arabic")
c("none", "en-did-yassin-chores", "did Yassin do his chores?", "english")
c("none", "ar-net-cut", "لو طارق مدفعش النت هيقطع", "arabic")
c("none", "fr-mama-tired", "mama 3ayana shwaya", "franco")
c("none", "ar-khaled-eid", "يا ترى خالد هييجي العيد؟", "arabic")
c("none", "en-ok-cool", "ok cool", "english")
c("none", "ar-farida-grade", "فريدة جابت الدرجة النهائية في العربي 😍", "arabic")
c("none", "fr-tarek-wont-pay", "tarek ma3ah el felous bas mesh 3ayez yedfa3", "franco")
c("none", "ar-mama-fight", "كل شهر نفس الخناقة على مصاريف ماما", "arabic")
c("none", "en-khaled-car-lol", "remember when Khaled borrowed my car lol", "english")
c("none", "ar-did-i-lend", "هو أنا سلفت حد فلوس الشهر ده؟", "arabic")
c("none", "fr-forget-50", "khalas mesh mohem el 50 gneh dol", "franco")
c("none", "ar-tarek-paid-electric", "طارق دفع ٣٠٠ كهربا امبارح", "arabic")
c("none", "en-kids-crazy", "the kids are driving me crazy today", "english")

assert len(cases) == 200, len(cases)
assert len({x["id"] for x in cases}) == 200
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, "family.jsonl"), "w", encoding="utf-8") as f:
    for x in cases:
        f.write(json.dumps(x, ensure_ascii=False) + "\n")
print(len(cases), "cases")
