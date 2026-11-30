# DEV set for daily iteration (2026-11-29), the companion of the frozen holdout. Another household
# (Hala in Nasr City, husband Tamer, kids Selim 14 and Laila 9, her father whose care she shares
# with Karim and Yasmine, neighbours Nermeen and Heba). Tune against THIS file, never the holdout.
# Add a line here for every message Zaki gets wrong in real use. Regenerate: python3 evals/week/make_dev.py
import json, os

APP = {"circles": [{"name": "البيت", "kind": "family", "members": ["تامر", "سليم", "ليلى"]},
                   {"name": "إخواتي", "kind": "family", "members": ["كريم", "ياسمين"]},
                   {"name": "جيران العمارة", "kind": "friends", "members": ["Nermeen", "Heba"]}],
       "sections": [{"name": "البيت", "kind": "expense", "circle": "البيت"}, {"name": "علاج بابا", "kind": "expense", "circle": "إخواتي"},
                    {"name": "أكل", "kind": "expense", "budget": 5000}, {"name": "مدارس", "kind": "expense"},
                    {"name": "بنزين", "kind": "expense"}, {"name": "مرتب", "kind": "income"}],
       "trackers": [{"kind": "water", "goal": 8}],
       "lists": [{"name": "الطلبات", "circle": "البيت", "place": "grocery", "items": ["مكرونة"]}],
       "gameyas": [{"name": "جمعية العمارة", "amount": 1000, "organizer": "Heba", "my_turn": 2}],
       "meds": [{"who": "بابا", "name": "أملور", "times": ["08:00", "20:00"], "circle": "إخواتي"}]}
ID = lambda n: f"{n:08x}-0000-4000-8000-{n:012d}"
OPEN = [
    {"id": ID(31), "type": "debt", "title": "كريم عليه 1000", "debt_person": "كريم", "debt_amount": 1000, "debt_direction": "owed_to_me"},
    {"id": ID(32), "type": "debt", "title": "عليا 600 لياسمين", "debt_person": "ياسمين", "debt_amount": 600, "debt_direction": "i_owe"},
    {"id": ID(33), "type": "debt", "title": "Heba owes me 200", "debt_person": "Heba", "debt_amount": 200, "debt_direction": "owed_to_me"},
    {"id": ID(34), "type": "reminder", "title": "ميعاد دكتور العيون لبابا", "due_local": "2026-11-22T18:00"},
]
P = {"tamer": ["تامر", "tamer"], "selim": ["سليم", "selim", "seleem"], "laila": ["ليلى", "ليلي", "laila", "layla"],
     "karim": ["كريم", "karim", "kareem"], "yasmine": ["ياسمين", "yasmine", "yasmin"], "nermeen": ["nermeen", "نرمين"],
     "heba": ["heba", "هبة", "هبه"], "baba": ["بابا", "baba"]}
HOME = ["البيت"]; BABA = ["علاج بابا"]; FOOD = ["أكل", "اكل"]; SCHOOL = ["مدارس"]; FUEL = ["بنزين"]; SALARY = ["مرتب"]
cases = []
def c(area, cid, msg, script, acts=(), ask=None, lang=None, now=None):
    e = {"script": script, "items": [], "acts": list(acts)}
    if ask: e["ask"] = ask
    case = {"id": f"wkd-{area}-{cid}", "area": area, "source": "synthetic", "lang": lang or script,
            "app": APP, "open_items": OPEN, "message": msg, "expect": e}
    if now: case["now"] = now
    cases.append(case)
def T(due=None, date=None): return {**({"due": due} if due else {}), **({"due_date": date} if date else {})}
def OWED(p, a, **t): return {"act": "debt_owed_to_me", "person_any": p, "amount": a, **T(**t)}
def IOWE(p, a, **t): return {"act": "debt_i_owe", "person_any": p, "amount": a, **T(**t)}
def SETTLE(p): return {"act": "settle", "person_any": p}
def PART(p, a): return {"act": "pay_part", "person_any": p, "amount": a}
def ASSIGN(p, w, **t): return {"act": "assign", "person_any": p, "what_any": w, **T(**t)}
def REMIND(w, **t): return {"act": "remind", "person_any": w, **T(**t)}
def NUDGE(p): return {"act": "nudge", "person_any": p}
def BOOK(a, b): return {"act": "money", "amount": a, "person_any": b}
def SPLIT(a, people=None, circle=None): return {"act": "split", "amount": a, **({"people_all": people} if people else {}), **({"person_any": circle} if circle else {})}
def LIST(w): return {"act": "list_add", "what_any": w}
def GOT(w): return {"act": "list_done", "what_any": w}
def TRACK(kind, a=None): return {"act": "tracker_log", "what_any": [kind], **({"amount": a} if a else {})}
def DOSE(w=None): return {"act": "dose_taken", **({"what_any": w} if w else {})}
def ANSWER(t): return {"act": "answer", "what_any": [t]}
FRI, SAT, SUN, MON, TUE, WED, THU2 = "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"
TODAY = "2026-11-19"; F = "↪ "

c("remind", "ar-eye-doctor", "فكريني الحد ٦ بدكتور العيون بتاع بابا", "arabic", [REMIND(["عيون"], due=f"{SUN}T18:00")])
c("remind", "ar-asr", "بعد العصر فكرني اكلم المدرسة", "arabic", [REMIND(["مدرس"], date=TODAY)])
c("remind", "ar-maghrib", "المغرب فكرني اسقي الزرع", "arabic", [REMIND(["زرع"], date=TODAY)])
c("remind", "ar-three-hours", "كمان ٣ ساعات فكرني اخرج اللحمة من الفريزر", "arabic", [REMIND(["لحم"], due=f"{TODAY}T13:00")])
c("remind", "ar-next-sat", "السبت الجاي فرح بنت عمي", "arabic", [REMIND(["فرح"], date=SAT)])
c("remind", "ar-typo", "فكرنى يوم الاتنين السعه ٤ بالكورس", "arabic", [REMIND(["كورس"], due=f"{MON}T16:00")])
c("remind", "ar-runon", "بص انا محتاجة تفكرني الخميس الجاي الصبح كده على ١٠ اروح السجل المدني عشان شهادة ميلاد ليلى", "arabic", [REMIND(["سجل", "شهادة", "شهاده"], due=f"{THU2}T10:00")])
c("remind", "ar-ask", "فكرني اجدد الرخصة", "arabic", ask="time")
c("remind", "ar-every-mon", "كل اتنين ٧ بالليل درس سليم", "arabic", [REMIND(["درس"], due=f"{MON}T19:00")])
c("remind", "ar-move", "أجل دكتور العيون للاتنين نفس المعاد", "arabic", [{"act": "move", "person_any": ["عيون"], "due": f"{MON}T18:00"}])
c("remind", "fr-sob7", "bokra el sob7 fakarny agib el 3arabeya mel mekaneeky", "franco", [REMIND(["mekaneeky", "ميكانيكي", "3arabeya"], date=FRI)])
c("remind", "fr-3asr", "fakarny ba3d el 3asr akalem el madrasa", "franco", [REMIND(["madrasa", "مدرس"], date=TODAY)])
c("remind", "fr-typo", "fkrny el 7d 5 b dktor el 3eyoon", "franco", [REMIND(["3eyoon", "عيون", "dktor"], due=f"{SUN}T17:00")])
c("remind", "fr-hour", "fakarny kaman sa3a a2fel el maya", "franco", [REMIND(["maya", "مية", "مياه"], due=f"{TODAY}T11:00")])
c("remind", "fr-ask", "fakarny adfa3 el gas", "franco", ask="time")
c("remind", "fr-runon", "ya zaki fakarny yom el arba3 el sa3a 2 el dohr 3andy ma3ad el bank 3ashan el 2ard", "franco", [REMIND(["bank", "بنك"], due=f"{WED}T14:00")])
c("remind", "en-dentist", "remind me Monday 3pm Laila's dentist", "english", [REMIND(["dentist"], due=f"{MON}T15:00")])
c("remind", "en-evening", "this evening remind me to iron Selim's uniform", "english", [REMIND(["uniform", "iron"], date=TODAY)])
c("remind", "en-ask", "remind me to book the eye test", "english", ask="time")
c("remind", "mx-1", "remind me الحد ١١ اكلم الـ insurance", "arabic", [REMIND(["insurance", "تأمين"], due=f"{SUN}T11:00")], lang="mixed")
c("remind", "mx-2", "fakarny بكرة 4 el training بتاع ليلى", "franco", [REMIND(["training", "تمرين"], due=f"{FRI}T16:00")], lang="mixed")
c("remind", "ar-two", "فكرني السبت ٩ الدكتور و١٢ النادي", "arabic", [REMIND(["دكتور"], due=f"{SAT}T09:00"), REMIND(["نادي"], due=f"{SAT}T12:00")])

c("owed", "ar-karim-300", "كريم خد مني ٣٠٠ تاني", "arabic", [OWED(P["karim"], 300)])
c("owed", "ar-words", "سليم خد خمسين جنيه", "arabic", [OWED(P["selim"], 50)])
c("owed", "ar-neighbour", "نرمين جارتنا استلفت ٤٠٠ هترجعهم السبت", "arabic", [OWED(P["nermeen"], 400, date=SAT)])
c("owed", "fr-karim", "karim 5ad meny 700", "franco", [OWED(P["karim"], 700)])
c("owed", "fr-words", "heba 3aleha meteen", "franco", [OWED(P["heba"], 200)])
c("owed", "en-lent", "lent Nermeen 250", "english", [OWED(P["nermeen"], 250)])
c("owed", "mx", "كريم 5ad ٥٠٠ for the car", "arabic", [OWED(P["karim"], 500)], lang="mixed")
c("owed", "ar-ask", "ياسمين خدت مني فلوس", "arabic", ask="amount")
c("iowe", "ar-yasmine", "استلفت من ياسمين ٢٠٠ كمان", "arabic", [IOWE(P["yasmine"], 200)])
c("iowe", "fr-heba", "3alaya 1000 l heba mel gam3eya", "franco", [IOWE(P["heba"], 1000)])
c("iowe", "en-owe", "I owe Karim 150 for lunch", "english", [IOWE(P["karim"], 150)])
c("iowe", "ar-grocer", "عليا ٨٠ للبقال", "arabic", [IOWE(["بقال"], 80)])
c("settle", "ar-karim", "كريم رجع كل الفلوس", "arabic", [SETTLE(P["karim"])])
c("settle", "fr-yasmine", "rag3t l yasmine el 600", "franco", [SETTLE(P["yasmine"])])
c("settle", "en-heba", "Heba paid me back", "english", [SETTLE(P["heba"])])
c("part", "ar-karim", "كريم رجع ٤٠٠ من الألف", "arabic", [PART(P["karim"], 400)])
c("part", "fr-yasmine", "edet yasmine 300 men el 600", "franco", [PART(P["yasmine"], 300)])
c("part", "en-heba", "Heba paid 100 of what she owes", "english", [PART(P["heba"], 100)])
c("nudge", "ar-karim", "فكر كريم بفلوسي", "arabic", [NUDGE(P["karim"])])
c("owed", "ar-instal", "كريم هيرجع الألف على شهرين", "arabic", [{"act": "instalment", "person_any": P["karim"], "amount": 500}])

c("assign", "ar-selim-bread", "قول لسليم يجيب عيش", "arabic", [ASSIGN(P["selim"], ["عيش"])])
c("assign", "ar-laila-bed", "ليلى تنام ٩", "arabic", [ASSIGN(P["laila"], ["تنام", "نوم"], due=f"{TODAY}T21:00")])
c("assign", "ar-tamer-car", "خلي تامر يغير زيت العربية السبت", "arabic", [ASSIGN(P["tamer"], ["زيت", "عربي"], date=SAT)])
c("assign", "ar-karim-baba", "اطلب من كريم ياخد بابا للتحاليل الاتنين", "arabic", [ASSIGN(P["karim"], ["تحاليل", "بابا"], date=MON)])
c("assign", "ar-typo", "خلى سليم يذاكر انجليزى السعه ٦", "arabic", [ASSIGN(P["selim"], ["انجليز", "ذاكر", "زاكر"], due=f"{TODAY}T18:00")])
c("assign", "ar-ask", "حد يودي الهدوم المكوجي", "arabic", ask="person")
c("assign", "fr-selim", "2ol l selim yegib laban", "franco", [ASSIGN(P["selim"], ["laban", "لبن"])])
c("assign", "fr-yasmine", "otlob men yasmine tegib dawa baba bokra", "franco", [ASSIGN(P["yasmine"], ["dawa", "دوا"], date=FRI)])
c("assign", "fr-two", "selim w laila yrato2o el sala", "franco", [ASSIGN(P["selim"], ["sala", "صال"]), ASSIGN(P["laila"], ["sala", "صال"])])
c("assign", "en-tamer", "ask Tamer to pick up Laila at 2", "english", [ASSIGN(P["tamer"], ["laila", "pick"], due=f"{TODAY}T14:00")])
c("assign", "en-selim", "Selim needs to finish his science project by Sunday", "english", [ASSIGN(P["selim"], ["science", "project"], date=[TODAY, FRI, SAT, SUN])])
c("assign", "mx", "قول لـ Selim يعمل الـ homework", "arabic", [ASSIGN(P["selim"], ["homework", "واجب"])], lang="mixed")
c("assign", "ar-rota", "المواعين بالدور بين سليم وليلى", "arabic", [{"act": "rotation", "people_all": ["سليم", "ليلى"]}])
c("assign", "fr-nudge", "fakar tamer bel zeit", "franco", [NUDGE(P["tamer"])])

c("money", "ar-food", "صرفت ٧٠٠ أكل", "arabic", [BOOK(700, FOOD)])
c("money", "ar-fuel", "بنزين ٤٠٠", "arabic", [BOOK(400, FUEL)])
c("money", "ar-baba", "تحاليل بابا ب ١٢٠٠", "arabic", [BOOK(1200, BABA)])
c("money", "ar-words", "دفعت تلتمية للمدرسة", "arabic", [BOOK(300, SCHOOL)])
c("money", "fr-food", "sraft 550 akl", "franco", [BOOK(550, FOOD)])
c("money", "fr-fuel", "banzeen b 350", "franco", [BOOK(350, FUEL)])
c("money", "fr-salary", "2abadt 15000", "franco", [BOOK(15000, SALARY)])
c("money", "en-food", "spent 900 on food", "english", [BOOK(900, FOOD)])
c("money", "en-salary", "salary came in, 15000", "english", [BOOK(15000, SALARY)])
c("money", "mx", "صرفت 450 على el akl", "arabic", [BOOK(450, FOOD)], lang="mixed")
c("money", "ar-bill", "الكهربا ٦٠٠ كل شهر يوم ١٠", "arabic", [{"act": "bill", "amount": 600, "person_any": ["كهربا"]}])
c("money", "ar-not-log", "الأسعار نار", "arabic", [])

c("list", "ar-add", "ضيف رز وعدس للطلبات", "arabic", [LIST(["رز"]), LIST(["عدس"])])
c("list", "ar-got", "جبت المكرونة", "arabic", [GOT(["مكرونه", "مكرونة"])])
c("list", "ar-going", "نازل السوبر ماركت", "arabic", [{"act": "trip"}])
c("list", "fr-add", "dif 3ads w roz lel list", "franco", [LIST(["3ads", "عدس"]), LIST(["roz", "رز"])])
c("list", "fr-what", "el list feha eh?", "franco", [ANSWER("list")])
c("list", "en-add", "add rice and lentils to the list", "english", [LIST(["rice"]), LIST(["lentil"])])
c("list", "mx", "add فول to the list", "english", [LIST(["فول"])], lang="mixed")
c("list", "ar-need", "محتاجين خضار", "arabic", [LIST(["خضار"])])

c("multi", "ar-three", "فكرني بكرة ١١ البنك، وكريم خد ٢٠٠، وضيف رز للطلبات", "arabic", [REMIND(["بنك"], due=f"{FRI}T11:00"), OWED(P["karim"], 200), LIST(["رز"])])
c("multi", "fr-two", "sraft 300 banzeen w heba 3aleha 100", "franco", [BOOK(300, FUEL), OWED(P["heba"], 100)])
c("multi", "en-two", "Selim takes the trash and Laila sets the table", "english", [ASSIGN(P["selim"], ["trash"]), ASSIGN(P["laila"], ["table"])])
c("multi", "mx", "add لبن to the list and remind me بكرة ٩ الدكتور", "english", [LIST(["لبن", "milk"]), REMIND(["دكتور", "doctor"], due=f"{FRI}T09:00")], lang="mixed")

c("forward", "ar-homework", F + "واجب بكرة للصف الرابع:\nعربي: صفحة 10\nماث: تمرين 5\nانجليزي: كلمات الدرس", "arabic", [{"act": "homework", "person_any": P["laila"], "amount": 3}])
c("forward", "ar-clinic", F + "تم تأكيد حجزكم مع د. منى يوم الثلاثاء ٢٤/١١ الساعة ٥ مساءً", "arabic", [REMIND(["منى", "دكتور", "د."], due=f"{TUE}T17:00")])
c("forward", "en-event", F + "Sports day is on Saturday 21 November, 9am, wear white", "english", [REMIND(["sports"], due=f"{SAT}T09:00")])
c("forward", "ar-greeting", F + "جمعة مباركة يا أحلى ناس", "arabic", [])

c("care", "ar-took", "بابا خد الأملور", "arabic", [DOSE(["أملور"])])
c("care", "fr-took", "baba 5ad dawa el sob7", "franco", [DOSE(["أملور"])])
c("care", "en-took", "dad took his pill", "english", [DOSE()])
c("care", "ar-advice", "ينفع بابا ياخد الدوا على معدة فاضية؟", "arabic", [])

c("gameya", "ar-paid", "دفعت الجمعية لهبة", "arabic", [{"act": "gameya_pay"}])
c("gameya", "fr-turn", "dory emta fel gam3eya?", "franco", [ANSWER("gameya")])
c("gameya", "ar-shop", "الجمعية فيها سكر؟", "arabic", [])

c("tracker", "ar-water", "شربت ٤ كوبايات مية", "arabic", [TRACK("water", 4)])
c("tracker", "en-water", "had 3 glasses of water", "english", [TRACK("water", 3)])

c("split", "ar-dinner", "العشا ٩٠٠ قسمه عليا وعلى نرمين وهبة", "arabic", [SPLIT(900, people=["Nermeen", "Heba"])])
c("split", "en-siblings", "split baba's tests 1500 with my siblings", "english", [SPLIT(1500, circle=["إخواتي"])])

c("question", "ar-tomorrow", "ورايا إيه بكرة؟", "arabic", [ANSWER("plans")])
c("question", "fr-owes", "meen 3aleh felous liya?", "franco", [ANSWER("debts")])
c("question", "en-spent", "how much did I spend on food this month?", "english", [ANSWER("spending")])

c("none", "ar-hi", "ازيك يا زكي", "arabic", [])
c("none", "fr-tired", "ana mesh 2adra 5ales", "franco", [])
c("none", "en-thanks", "thank you so much", "english", [])
c("none", "ar-proud", "ليلى طلعت الأولى 🥳", "arabic", [])

# ---- Round 2 stand-ins (2026-11-30). kareem: "you finalize": until real family messages arrive,
# these are WRITTEN STAND-INS for the weakest areas (jobs for family, several asks, lists, forwards,
# care, money, debts). Stand-ins: ids carry "-s2-" (source stays "synthetic", the only other value the schema allows besides "real"). Never copied from the holdout.
def s(area, cid, msg, script, acts=(), ask=None, lang=None):
    c(area, "s2-" + cid, msg, script, acts, ask, lang)
s("assign", "ar-tell-tamer", "قول لتامر يعدي على الصيدلية وهو راجع", "arabic", [ASSIGN(P["tamer"], ["صيدلي"])])
s("assign", "ar-laila-shower", "ليلى تستحمى الساعة ٧", "arabic", [ASSIGN(P["laila"], ["تستحم", "حمام", "استحم"], due=f"{TODAY}T19:00")])
s("assign", "ar-selim-trash", "سليم ينزل الزبالة بالليل", "arabic", [ASSIGN(P["selim"], ["زبال"])])
s("assign", "ar-yasmine-pharm", "خلي ياسمين تجيب دوا بابا وهي جاية بكرة", "arabic", [ASSIGN(P["yasmine"], ["دوا"], date=FRI)])
s("assign", "ar-karim-call", "عايزة كريم يكلم دكتور بابا النهارده", "arabic", [ASSIGN(P["karim"], ["دكتور", "يكلم"], date=TODAY)])
s("assign", "ar-selim-study", "سليم لازم يخلص مذاكرة العلوم قبل الماتش", "arabic", [ASSIGN(P["selim"], ["علوم", "مذاكر"])])
s("assign", "ar-tamer-school", "تامر عليه يودي العيال المدرسة بكرة", "arabic", [ASSIGN(P["tamer"], ["مدرس"], date=FRI)])
s("assign", "fr-tamer-bread", "tamer yegib 3esh w howa rage3", "franco", [ASSIGN(P["tamer"], ["3esh", "عيش"])])
s("assign", "fr-laila-room", "2oly l laila troti2 odetha", "franco", [ASSIGN(P["laila"], ["oda", "odet", "اوض"])])
s("assign", "fr-selim-6", "selim yzaker el sa3a 6", "franco", [ASSIGN(P["selim"], ["yzaker", "zaker", "ذاكر", "مذاكر"], due=f"{TODAY}T18:00")])
s("assign", "fr-karim-baba", "khali karim ywadi baba el doctor el etnein", "franco", [ASSIGN(P["karim"], ["doctor", "دكتور", "baba"], date=MON)])
s("assign", "en-laila-piano", "Laila has piano at 5, Tamer drives her", "english", [ASSIGN(P["tamer"], ["piano", "drive", "laila"], due=f"{TODAY}T17:00")])
s("assign", "en-selim-dishes", "tell Selim to do the dishes after dinner", "english", [ASSIGN(P["selim"], ["dishes"])])
s("assign", "en-yasmine", "can you ask Yasmine to bring dad's medicine tomorrow", "english", [ASSIGN(P["yasmine"], ["medicine"], date=FRI)])
s("assign", "mx-selim", "خلي Selim يعمل الـ project بتاع الساينس", "arabic", [ASSIGN(P["selim"], ["project", "ساينس", "science"])], lang="mixed")
s("assign", "ar-ask-someone", "حد ينزل يجيب عيش", "arabic", ask="person")
s("multi", "ar-two-jobs", "سليم يجيب العيش وليلى ترتب السفرة", "arabic", [ASSIGN(P["selim"], ["عيش"]), ASSIGN(P["laila"], ["سفر"])])
s("multi", "ar-remind-debt", "فكرني السبت ١٠ بالدكتور وهبة عليها ١٥٠", "arabic", [REMIND(["دكتور"], due=f"{SAT}T10:00"), OWED(P["heba"], 150)])
s("multi", "ar-list-spend", "صرفت ٢٠٠ بنزين وضيف لبن للطلبات", "arabic", [BOOK(200, FUEL), LIST(["لبن"])])
s("multi", "ar-two-reminders", "فكرني بكرة ٩ اكلم البنك و٣ اجيب ليلى من التمرين", "arabic", [REMIND(["بنك"], due=f"{FRI}T09:00"), REMIND(["ليلى", "تمرين"], due=f"{FRI}T15:00")])
s("multi", "fr-remind-list", "fakarny bokra 8 el gym w dif tamatem lel list", "franco", [REMIND(["gym", "جيم"], due=f"{FRI}T08:00"), LIST(["tamatem", "طماطم"])])
s("multi", "fr-two-jobs", "selim yenazel el zebala w laila tsa2y el zar3", "franco", [ASSIGN(P["selim"], ["zebala", "زبال"]), ASSIGN(P["laila"], ["zar3", "زرع"])])
s("multi", "en-three", "remind me Sunday at 4 about the dentist, add eggs to the list, and Heba owes me 50", "english", [REMIND(["dentist"], due=f"{SUN}T16:00"), LIST(["egg"]), OWED(P["heba"], 50)])
s("multi", "en-spend-remind", "spent 120 on food and remind me at 8 to call mom", "english", [BOOK(120, FOOD), REMIND(["mom", "call"], due=f"{TODAY}T20:00")])
s("list", "ar-add-three", "ضيف بيض وجبنة وعيش للطلبات", "arabic", [LIST(["بيض"]), LIST(["جبن"]), LIST(["عيش"])])
s("list", "ar-finished", "الزيت خلص", "arabic", [LIST(["زيت"])])
s("list", "ar-we-need", "ناقصنا سكر وشاي", "arabic", [LIST(["سكر"]), LIST(["شاي"])])
s("list", "ar-write", "اكتب في الطلبات فراخ", "arabic", [LIST(["فراخ"])])
s("list", "fr-need", "me7tageen sokar", "franco", [LIST(["sokar", "سكر"])])
s("list", "en-out-of", "we're out of milk", "english", [LIST(["milk"])])
s("list", "en-put", "put bread on the shopping list", "english", [LIST(["bread"])])
s("forward", "ar-school-meeting", F + "يرجى العلم بأن اجتماع أولياء الأمور يوم الأحد ٢٢ نوفمبر الساعة ١١ صباحاً", "arabic", [REMIND(["اجتماع", "اولياء"], due=f"{SUN}T11:00")])
s("forward", "ar-dentist-confirm", F + "عيادة د. أحمد: نذكركم بموعدكم يوم الاثنين الساعة ٧ مساءً", "arabic", [REMIND(["احمد", "أحمد", "عياد"], due=f"{MON}T19:00")])
s("forward", "ar-exam", F + "امتحان الرياضيات للصف الثالث الإعدادي يوم الخميس ٢٦/١١", "arabic", [REMIND(["امتحان", "رياض"], date=THU2)])
s("forward", "en-trip", F + "Reminder: school trip on Tuesday Nov 24, bus leaves at 7:30am, bring lunch", "english", [REMIND(["trip"], due=f"{TUE}T07:30")])
s("forward", "ar-joke", F + "😂😂 لما تصحى يوم الجمعة وتفتكر إنه مفيش شغل", "arabic", [])
s("forward", "ar-prayer", F + "اللهم اجعل هذا اليوم خيراً لنا جميعاً 🤲", "arabic", [])
s("care", "ar-took-mama", "بابا خد دوا الصبح", "arabic", [DOSE(["أملور"])])
s("care", "ar-gave", "اديت بابا الحباية", "arabic", [DOSE(["أملور"])])
s("care", "fr-took-night", "baba 5ad el amlor", "franco", [DOSE(["أملور"])])
s("care", "en-gave", "I gave dad his medicine", "english", [DOSE()])
s("care", "ar-question", "هو بابا خد دواه؟", "arabic", [])
s("money", "ar-veg", "خضار ب ١٥٠", "arabic", [BOOK(150, FOOD)])
s("money", "ar-school-fees", "دفعت مصاريف الباص ٨٠٠", "arabic", [BOOK(800, SCHOOL)])
s("money", "fr-fuel", "7atet banzeen b 500", "franco", [BOOK(500, FUEL)])
s("money", "en-groceries", "groceries 430", "english", [BOOK(430, FOOD)])
s("owed", "ar-took-from-me", "نرمين خدت مني ٣٠٠", "arabic", [OWED(P["nermeen"], 300)])
s("owed", "fr-3aleh", "tamer 3aleh 250", "franco", [OWED(P["tamer"], 250)])
s("owed", "en-lent", "I lent Karim 400 for the mechanic", "english", [OWED(P["karim"], 400)])
s("iowe", "ar-borrowed", "استلفت من هبة ٢٠٠", "arabic", [IOWE(P["heba"], 200)])
s("settle", "ar-heba-paid", "هبة رجعتلي الميتين", "arabic", [SETTLE(P["heba"])])
s("settle", "en-heba", "Heba paid me back", "english", [SETTLE(P["heba"])])
s("part", "ar-karim-part", "كريم رجعلي ٥٠٠ من الألف", "arabic", [PART(P["karim"], 500)])
s("remind", "ar-after-isha", "بعد العشا فكرني اكلم ماما", "arabic", [REMIND(["ماما"], date=TODAY)])
s("remind", "fr-ba3d-el-dohr", "ba3d el dohr fakarny akalem el madrasa", "franco", [REMIND(["madrasa", "مدرس"], date=TODAY)])
s("remind", "ar-around", "فكرني بكرة على ٤ كده اعدي على الترزي", "arabic", [REMIND(["ترزي"], due=f"{FRI}T16:00")])
s("remind", "en-around", "remind me tomorrow around 4 to pick up the dry cleaning", "english", [REMIND(["dry clean"], due=f"{FRI}T16:00")])

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dev.jsonl")
with open(out, "w", encoding="utf-8") as f:
    for x in cases:
        f.write(json.dumps(x, ensure_ascii=False) + "\n")
from collections import Counter
print("wrote", len(cases), "| lang:", dict(Counter(x["lang"] for x in cases)))
