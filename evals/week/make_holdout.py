# FROZEN HOLDOUT, written 2026-11-29 BEFORE any code change in the "weekly must-have" thread and
# before anything was run on it. Never tune prompts, rules or code against single messages here:
# iterate on evals/week/dev.jsonl. Report this set only at milestones, as counts per area / field.
# A test (evals/week.test.ts) checks the file's sha256, so it can't change silently.
#
# 300 messages from one household (not the family / family-holdout households): a mom in Giza,
# husband Waleed, kids Youssef (15), Jana (11) and Adam (7), her mother Soad (Mama / Teta) whose
# medicine she shares with her siblings Hossam and Doaa, a gam'eya run by her friend Engy.
# Mix target: ~40% Egyptian Arabic, 30% Franco, 15% English, 15% mixed (field "lang").
# "acts" uses the core-loop vocabulary (score.ts ExpectedAct) plus acts for the other features;
# times are a full minute ("due") only when the message names one, else the day ("due_date").
# Default now: Thu 2026-11-19 10:00 Cairo. Regenerate: python3 evals/week/make_holdout.py
import json, os

APP = {"circles": [{"name": "بيتنا", "kind": "family", "members": ["وليد", "يوسف", "جنى", "آدم"]},
                   {"name": "ولاد سعاد", "kind": "family", "members": ["حسام", "دعاء"]},
                   {"name": "بنات المدرسة", "kind": "friends", "members": ["Rasha", "Engy"]}],
       "sections": [{"name": "مصاريف البيت", "kind": "expense", "circle": "بيتنا"},
                    {"name": "علاج ماما", "kind": "expense", "circle": "ولاد سعاد"},
                    {"name": "سوبر ماركت", "kind": "expense", "budget": 6000},
                    {"name": "مدارس", "kind": "expense"}, {"name": "مواصلات", "kind": "expense"},
                    {"name": "مرتب", "kind": "income"}],
       "trackers": [{"kind": "water", "goal": 8}, {"kind": "walk", "name": "مشي"}],
       # Not read by the current scorer; a pipeline-level runner seeds these.
       "lists": [{"name": "طلبات البيت", "circle": "بيتنا", "place": "grocery"}],
       "gameyas": [{"name": "جمعية إنجي", "amount": 2000, "organizer": "Engy", "my_turn": 4}],
       "meds": [{"who": "ماما", "name": "كونكور", "times": ["09:00", "21:00"], "circle": "ولاد سعاد"},
                {"who": "ماما", "name": "جلوكوفاج", "times": ["14:00"], "circle": "ولاد سعاد"}]}
ID = lambda n: f"{n:08x}-0000-4000-8000-{n:012d}"
OPEN = [
    {"id": ID(21), "type": "debt", "title": "حسام عليه 1500", "debt_person": "حسام", "debt_amount": 1500, "debt_direction": "owed_to_me"},
    {"id": ID(22), "type": "debt", "title": "عليا 400 لأم كريم", "debt_person": "أم كريم", "debt_amount": 400, "debt_direction": "i_owe"},
    {"id": ID(23), "type": "debt", "title": "Rasha owes me 350", "debt_person": "Rasha", "debt_amount": 350, "debt_direction": "owed_to_me"},
    {"id": ID(24), "type": "debt", "title": "عليا 2000 لدعاء", "debt_person": "دعاء", "debt_amount": 2000, "debt_direction": "i_owe"},
    {"id": ID(25), "type": "reminder", "title": "ميعاد دكتور الأسنان لآدم", "due_local": "2026-11-21T17:00"},
    {"id": ID(26), "type": "task", "title": "دفع فاتورة النت"},
]
P = {"waleed": ["وليد", "waleed", "walid"], "youssef": ["يوسف", "youssef", "yousef", "joe"], "jana": ["جنى", "جنا", "jana", "gana"],
     "adam": ["آدم", "ادم", "adam"], "hossam": ["حسام", "hossam", "hosam"], "doaa": ["دعاء", "دعا", "doaa", "do3a"],
     "rasha": ["rasha", "رشا"], "engy": ["engy", "انجي", "إنجي"], "omkarim": ["أم كريم", "ام كريم", "om karim", "om kareem"],
     "mama": ["ماما", "تيتا", "سعاد", "mama", "teta", "soad"]}
HOME = ["مصاريف البيت"]; MAMA = ["علاج ماما"]; SUPER = ["سوبر ماركت"]; SCHOOL = ["مدارس"]; RIDE = ["مواصلات"]; SALARY = ["مرتب"]
cases = []
def c(area, cid, msg, script, acts=(), ask=None, lang=None, now=None):
    e = {"script": script, "items": [], "acts": list(acts)}
    if ask: e["ask"] = ask
    case = {"id": f"wk-{area}-{cid}", "area": area, "source": "synthetic", "lang": lang or script,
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
def INCOME(a): return {"act": "money", "amount": a, "person_any": SALARY}
def SPLIT(a, people=None, circle=None): return {"act": "split", "amount": a, **({"people_all": people} if people else {}), **({"person_any": circle} if circle else {})}
def LIST(w): return {"act": "list_add", "what_any": w}
def GOT(w): return {"act": "list_done", "what_any": w}
def TRIP(): return {"act": "trip"}
def TRACK(kind, a=None): return {"act": "tracker_log", "what_any": [kind], **({"amount": a} if a else {})}
def GAMEYA_PAID(): return {"act": "gameya_pay"}
def DOSE(w=None): return {"act": "dose_taken", **({"what_any": w} if w else {})}
def HOMEWORK(child, n): return {"act": "homework", "person_any": child, "amount": n}
def ANSWER(topic): return {"act": "answer", "what_any": [topic]}
def NEWS(topic): return {"act": "news", "what_any": [topic]}
def CHECKIN(): return {"act": "checkin"}
FRI, SAT, SUN, MON, TUE, WED, THU2 = "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"
TODAY = "2026-11-19"

# ---------------------------------------------------------------- reminders and plans (60)
c("remind", "ar-dentist-adam-sat", "فكرني السبت الساعة ٥ بدكتور الأسنان بتاع آدم", "arabic", [REMIND(["أسنان", "اسنان"], due=f"{SAT}T17:00")])
c("remind", "ar-school-meeting", "عندي اجتماع أولياء أمور يوم الاتنين الساعة ١٠ الصبح", "arabic", [REMIND(["اجتماع", "أولياء", "اولياء"], due=f"{MON}T10:00")])
c("remind", "ar-bakery-after-dhuhr", "فكريني بعد الضهر اجيب عيش", "arabic", [REMIND(["عيش"], date=TODAY)])
c("remind", "ar-gas-cylinder", "فكرني بكرة الصبح اكلم الأنبوبجي", "arabic", [REMIND(["انبوب", "أنبوب"], date=FRI)])
c("remind", "ar-mama-visit-fri", "الجمعة بعد الصلاة هنروح لماما", "arabic", [REMIND(["ماما"], date=FRI)])
c("remind", "ar-electric-bill", "افتكري تدفعي الكهربا قبل يوم ٢٥", "arabic", [REMIND(["كهربا", "كهرباء"], date=[TODAY, FRI, SAT, SUN, MON, TUE, WED])])
c("remind", "ar-jana-training-tue", "تمرين جنى يوم التلات ٤ العصر", "arabic", [REMIND(["تمرين"], due=f"{TUE}T16:00")])
c("remind", "ar-vaccine-adam", "تطعيم آدم يوم ٣ ديسمبر الساعة ١١", "arabic", [REMIND(["تطعيم"], due="2026-12-03T11:00")])
c("remind", "ar-in-2-hours", "فكرني كمان ساعتين اطفي الغسالة", "arabic", [REMIND(["غسال"], due=f"{TODAY}T12:00")])
c("remind", "ar-half-hour", "نبهني بعد نص ساعة اقلب الأكل", "arabic", [REMIND(["اكل", "أكل"], due=f"{TODAY}T10:30")])
c("remind", "ar-friday-every-week", "كل جمعة الساعة ١٢ فكرني اكلم خالتي", "arabic", [REMIND(["خالت"], due=f"{FRI}T12:00")])
c("remind", "ar-night-tonight", "بالليل فكرني امضي كراسة يوسف", "arabic", [REMIND(["كراس", "امضي"], date=TODAY)])
c("remind", "ar-typo-tomorow", "فكرنى بكره السعه ٩ ميعاد الدكتوره", "arabic", [REMIND(["دكتور"], due=f"{FRI}T09:00")])
c("remind", "ar-runon-voice", "بص يا زكي انا عايزاك تفكرني يوم الحد الصبح بدري كده على ٨ اني لازم اودي العربية الصيانة عشان الفرامل بتصوت", "arabic", [REMIND(["عربي", "صيانة", "صيانه"], due=f"{SUN}T08:00")])
c("remind", "ar-next-week-wed", "الأربع الجاي عيد ميلاد دعاء متنسانيش", "arabic", [REMIND(["عيد ميلاد"], date=WED)])
c("remind", "ar-renew-id", "لازم اجدد البطاقة الشهر ده", "arabic", [REMIND(["بطاق"])])
c("remind", "ar-move-dentist", "أجلي ميعاد دكتور الأسنان للأحد نفس الساعة", "arabic", [{"act": "move", "person_any": ["أسنان", "اسنان"], "due": f"{SUN}T17:00"}])
c("remind", "ar-cancel-net", "خلاص النت اتدفع شيليه", "arabic", [{"act": "done", "person_any": ["نت"]}])
c("remind", "ar-pickup-jana-1-30", "فكرني اروح اجيب جنى من المدرسة ١:٣٠", "arabic", [REMIND(["جنى", "جنا", "مدرس"], due=f"{TODAY}T13:30")])
c("remind", "ar-alarm-6", "صحيني بكرة ٦ الصبح", "arabic", [REMIND(["صحي", "منبه", "alarm"], due=f"{FRI}T06:00")])
c("remind", "ar-done-trash", "رميت الزبالة خلاص", "arabic", [])
c("remind", "ar-ask-time", "فكرني اكلم المدرس بتاع يوسف", "arabic", ask="time")
c("remind", "ar-quran-teacher-sat", "شيخ آدم جاي السبت المغرب", "arabic", [REMIND(["شيخ"], date=SAT)])
c("remind", "ar-wash-carpets", "يوم الاتنين هغسل السجاد فكرني اطلع السجاد البلكونة يوم الاحد بالليل", "arabic", [REMIND(["سجاد"], date=SUN)])
c("remind", "fr-dentist-5", "fakarny bokra el sa3a 5 b doctor el asnan", "franco", [REMIND(["asnan", "أسنان", "اسنان", "doctor", "دكتور"], due=f"{FRI}T17:00")])
c("remind", "fr-bokra-sob7", "fakarny bokra el sob7 akalem el sabak", "franco", [REMIND(["sabak", "سباك"], date=FRI)])
c("remind", "fr-ba3d-el-dohr", "ba3d el dohr fakarny ag ib el hedoom mel makwagy", "franco", [REMIND(["makwagy", "مكوجي", "hedoom", "هدوم"], date=TODAY)])
c("remind", "fr-gym-sun", "3andi gym el 7ad el sa3a 7 bel leil", "franco", [REMIND(["gym", "جيم"], due=f"{SUN}T19:00")])
c("remind", "fr-typos", "fakrny bkra 3 l3sr ms8 2l mdrsa", "franco", [REMIND(["mdrsa", "مدرس", "msg", "ms8"], due=f"{FRI}T15:00")])
c("remind", "fr-in-20-min", "fakarny kaman 20 de2i2a a2fel el botagaz", "franco", [REMIND(["botagaz", "بوتاجاز"], due=f"{TODAY}T10:20")])
c("remind", "fr-every-day-9", "kol yom el sa3a 9 bel leil fakarny el wageb m3 adam", "franco", [REMIND(["wageb", "واجب"], due=f"{TODAY}T21:00")])
c("remind", "fr-birthday-sat", "3eed milad rasha el sabt fakarny ashtery hdeya", "franco", [REMIND(["hdeya", "هدي", "hedeya"], date=[TODAY, FRI, SAT])])
c("remind", "fr-runon", "baos ya zaki fakarny en el etnen el sob7 3ndy ma3ad fel bank 3ashan el 2ard w lazem a5od el ba6a2a", "franco", [REMIND(["bank", "بنك"], date=MON)])
c("remind", "fr-ask-time", "fakarny agib el dawa", "franco", ask="time")
c("remind", "fr-next-thu", "el 5ames el gai 3azomet 3and doaa", "franco", [REMIND(["3azom", "عزوم", "doaa", "دعاء"], date=THU2)])
c("remind", "fr-move-to-6", "5ali ma3ad el asnan el sa3a 6 badal 5", "franco", [{"act": "move", "person_any": ["أسنان", "اسنان", "asnan"], "due": f"{SAT}T18:00"}])
c("remind", "fr-tonight-8", "el naharda 8 bel leil match youssef", "franco", [REMIND(["match", "ماتش"], due=f"{TODAY}T20:00")])
c("remind", "fr-end-of-month", "a5er el shahr lazem adfa3 el iygar", "franco", [REMIND(["iygar", "ايجار", "إيجار"], date=["2026-11-30", "2026-11-29"])])
c("remind", "en-dentist", "remind me Saturday 5pm Adam's dentist", "english", [REMIND(["dentist"], due=f"{SAT}T17:00")])
c("remind", "en-parents-meeting", "parents meeting monday 10am", "english", [REMIND(["meeting"], due=f"{MON}T10:00")])
c("remind", "en-tomorrow-morning", "tomorrow morning remind me to call the plumber", "english", [REMIND(["plumber"], date=FRI)])
c("remind", "en-in-an-hour", "remind me in an hour to take the cake out", "english", [REMIND(["cake"], due=f"{TODAY}T11:00")])
c("remind", "en-every-sunday", "every Sunday 8am remind me to put the trash bins out", "english", [REMIND(["trash", "bin"], due=f"{SUN}T08:00")])
c("remind", "en-ask-time", "remind me to renew the car license", "english", ask="time")
c("remind", "en-next-tuesday", "Jana has a school trip next Tuesday, needs 150 pounds", "english", [REMIND(["trip"], date=[TUE, "2026-12-01"])])
c("remind", "en-typo", "remnd me tmrw 4pm pick up yousef from training", "english", [REMIND(["yousef", "youssef", "training", "pick"], due=f"{FRI}T16:00")])
c("remind", "en-after-isha", "after isha remind me to call mama", "english", [REMIND(["mama", "call"], date=TODAY)])
c("remind", "mx-dentist", "remind me بكرة الساعة ٥ بالدكتور", "arabic", [REMIND(["دكتور", "doctor"], due=f"{FRI}T17:00")], lang="mixed")
c("remind", "mx-meeting", "عندي meeting مع مدرسة جنى يوم الأحد 11", "arabic", [REMIND(["meeting", "اجتماع", "مدرس"], due=f"{SUN}T11:00")], lang="mixed")
c("remind", "mx-booking", "فكرني اعمل booking للنادي الجمعة الصبح", "arabic", [REMIND(["booking", "نادي"], date=FRI)], lang="mixed")
c("remind", "mx-franco-ar", "fakarny بكرة اكلم el plumber الساعة ١٢", "franco", [REMIND(["plumber", "سباك", "سباك"], due=f"{FRI}T12:00")], lang="mixed")
c("remind", "mx-deadline", "deadline بتاع مشروع يوسف يوم الأربع، فكرني الثلاث بالليل", "arabic", [REMIND(["مشروع", "project"], date=TUE)], lang="mixed")
c("remind", "mx-en-ar-time", "pick up Adam ٢ الضهر", "english", [REMIND(["adam", "pick"], due=f"{TODAY}T14:00")], lang="mixed")
c("remind", "mx-call-later", "call mama ba3d el maghrib", "english", [REMIND(["mama", "call"], date=TODAY)], lang="mixed")
c("remind", "mx-weekend-ask", "remind me ابعت الورق", "arabic", ask="time", lang="mixed")
c("remind", "ar-place-super", "لما اوصل السوبر ماركت فكرني بالحفاضات", "arabic", [REMIND(["حفاض"])])
c("remind", "fr-place-pharmacy", "lama awsal el saydaleya fakarny b dawa mama", "franco", [REMIND(["dawa", "دوا"])])
c("remind", "ar-two-reminders", "فكرني بكرة ١٠ اكلم البنك و٢ اروح البريد", "arabic", [REMIND(["بنك"], due=f"{FRI}T10:00"), REMIND(["بريد", "بوسطة"], due=f"{FRI}T14:00")])
c("remind", "en-detail-code", "flight to Aswan Dec 5 at 7am, booking code K7QZ2", "english", [REMIND(["aswan", "flight"], due="2026-12-05T07:00")])
c("remind", "ar-detail-phone", "ميعاد النجار الأحد ٤ ورقمه 01012345678", "arabic", [REMIND(["نجار"], due=f"{SUN}T16:00")])

# ---------------------------------------------------------------- money between people (45)
c("owed", "ar-hossam-500-again", "حسام خد مني ٥٠٠ تاني", "arabic", [OWED(P["hossam"], 500)])
c("owed", "ar-om-karim", "أم كريم جارتنا استلفت ٢٠٠ هترجعهم أول الشهر", "arabic", [OWED(P["omkarim"], 200, date=["2026-12-01"])])
c("owed", "ar-words-amount", "يوسف خد مني ميتين جنيه للرحلة", "arabic", [OWED(P["youssef"], 200)])
c("owed", "ar-alf-w-khomsomeya", "سلفت حسام ألف وخمسمية", "arabic", [OWED(P["hossam"], 1500)])
c("owed", "ar-waleed-3aleh", "وليد عليه ٣٠٠ من الخضار", "arabic", [OWED(P["waleed"], 300)])
c("owed", "ar-cousin", "مروة بنت خالتي خدت ٧٠٠ وقالت هترجعهم الخميس الجاي", "arabic", [OWED(["مروة", "مروه"], 700, date=THU2)])
c("owed", "ar-typo", "حسام اخد منى ٢٥٠ امبارح", "arabic", [OWED(P["hossam"], 250)])
c("owed", "ar-rob3", "دعاء خدت ربع ألف", "arabic", [OWED(P["doaa"], 250)])
c("owed", "fr-hossam-300", "hossam 5ad meny 300 tany", "franco", [OWED(P["hossam"], 300)])
c("owed", "fr-rasha-3aleha", "rasha 3aleha 150 men el 3ashaa", "franco", [OWED(P["rasha"], 150)])
c("owed", "fr-salaft-engy", "salaft engy 1000 l7d el sabt", "franco", [OWED(P["engy"], 1000, date=SAT)])
c("owed", "fr-words", "youssef 5ad meny 5amseen", "franco", [OWED(P["youssef"], 50)])
c("owed", "fr-alf", "edet om karim alf geneh salaf", "franco", [OWED(P["omkarim"], 1000)])
c("owed", "en-lent-rasha", "lent Rasha 600 for her daughter's books", "english", [OWED(P["rasha"], 600)])
c("owed", "en-hossam-owes", "Hossam owes me another 400", "english", [OWED(P["hossam"], 400)])
c("owed", "en-words", "Engy borrowed two thousand, back by end of December", "english", [OWED(P["engy"], 2000, date=["2026-12-31"])])
c("owed", "mx-owed", "حسام 5ad 200 for the taxi", "arabic", [OWED(P["hossam"], 200)], lang="mixed")
c("owed", "ar-ask-amount", "دعاء خدت مني فلوس امبارح", "arabic", ask="amount")
c("owed", "fr-ask-person", "7ad 5ad meny 300 w mesh fakra meen", "franco", ask="person")
c("iowe", "ar-mestalfa-doaa", "استلفت من دعاء ٥٠٠ كمان", "arabic", [IOWE(P["doaa"], 500)])
c("iowe", "ar-3alaya-om-karim", "عليا ١٥٠ لأم كريم تمن العيش", "arabic", [IOWE(P["omkarim"], 150)])
c("iowe", "ar-bawab", "عليا ١٠٠ للبواب", "arabic", [IOWE(["بواب"], 100)])
c("iowe", "fr-3alaya-engy", "3alaya 2000 l engy mel gam3eya", "franco", [IOWE(P["engy"], 2000)])
c("iowe", "fr-estalaft-hossam", "estalaft men hossam 800 lel 3arabeya", "franco", [IOWE(P["hossam"], 800)])
c("iowe", "en-owe-doaa", "I owe Doaa 250 for the cake", "english", [IOWE(P["doaa"], 250)])
c("iowe", "en-borrowed-waleed", "borrowed 300 from Waleed's wallet", "english", [IOWE(P["waleed"], 300)])
c("iowe", "mx-iowe", "عليا 120 l rasha", "arabic", [IOWE(P["rasha"], 120)], lang="mixed")
c("settle", "ar-hossam-paid", "حسام رجعلي كل اللي عليه", "arabic", [SETTLE(P["hossam"])])
c("settle", "ar-paid-om-karim", "اديت أم كريم الفلوس", "arabic", [SETTLE(P["omkarim"])])
c("settle", "ar-instapay-doaa", "حولت لدعاء الألفين انستاباي", "arabic", [SETTLE(P["doaa"])])
c("settle", "fr-rasha-paid", "rasha dafa3et el 350", "franco", [SETTLE(P["rasha"])])
c("settle", "fr-rag3t-doaa", "rag3t l doaa felos-ha kolaha", "franco", [SETTLE(P["doaa"])])
c("settle", "en-hossam-paid", "Hossam paid me back everything", "english", [SETTLE(P["hossam"])])
c("settle", "en-paid-om-karim", "paid Om Karim today", "english", [SETTLE(P["omkarim"])])
c("settle", "mx-settle", "Rasha حولتلي الفلوس", "arabic", [SETTLE(P["rasha"])], lang="mixed")
c("part", "ar-hossam-part", "حسام رجعلي ٥٠٠ من الألف وخمسمية", "arabic", [PART(P["hossam"], 500)])
c("part", "ar-doaa-part", "اديت دعاء ٥٠٠ من اللي عليا", "arabic", [PART(P["doaa"], 500)])
c("part", "fr-rasha-part", "rasha dafa3et 100 bas", "franco", [PART(P["rasha"], 100)])
c("part", "fr-hossam-part", "hossam ragga3 alf", "franco", [PART(P["hossam"], 1000)])
c("part", "en-part", "Doaa got 1000 of the 2000 from me today", "english", [PART(P["doaa"], 1000)])
c("nudge", "ar-nudge-hossam", "فكر حسام بالفلوس اللي عليه", "arabic", [NUDGE(P["hossam"])])
c("nudge", "fr-nudge-rasha", "fakar rasha bel 350", "franco", [NUDGE(P["rasha"])])
c("nudge", "en-nudge", "nudge Rasha about the money", "english", [NUDGE(P["rasha"])])
c("owed", "ar-instalments", "حسام هيرجع الألف وخمسمية على ٣ شهور", "arabic", [{"act": "instalment", "person_any": P["hossam"], "amount": 500}])
c("owed", "ar-two-debts", "حسام خد ٢٠٠ ودعاء خدت ٣٠٠", "arabic", [OWED(P["hossam"], 200), OWED(P["doaa"], 300)])

# ---------------------------------------------------------------- tasks for family (40)
c("assign", "ar-youssef-bread", "قول ليوسف يجيب عيش وهو راجع", "arabic", [ASSIGN(P["youssef"], ["عيش"])])
c("assign", "ar-jana-room", "خلي جنى تروق أوضتها النهارده", "arabic", [ASSIGN(P["jana"], ["أوض", "اوض"], date=TODAY)])
c("assign", "ar-waleed-pickup-adam", "وليد يجيب آدم من التمرين الساعة ٦", "arabic", [ASSIGN(P["waleed"], ["آدم", "ادم", "تمرين"], due=f"{TODAY}T18:00")])
c("assign", "ar-hossam-mama-doctor", "اطلب من حسام ياخد ماما للدكتور يوم الحد", "arabic", [ASSIGN(P["hossam"], ["دكتور", "ماما"], date=SUN)])
c("assign", "ar-doaa-meds", "عايزة دعاء تجيب دوا ماما بكرة", "arabic", [ASSIGN(P["doaa"], ["دوا"], date=FRI)])
c("assign", "ar-youssef-trash", "يوسف ينزل الزبالة قبل ما ينام", "arabic", [ASSIGN(P["youssef"], ["زبال"])])
c("assign", "ar-two-kids", "خلي يوسف وجنى يغسلوا المواعين بعد الغدا", "arabic", [ASSIGN(P["youssef"], ["مواعين"]), ASSIGN(P["jana"], ["مواعين"])])
c("assign", "ar-waleed-bill", "وليد لازم يدفع فاتورة الغاز قبل السبت", "arabic", [ASSIGN(P["waleed"], ["غاز"], date=[TODAY, FRI, SAT])])
c("assign", "ar-jana-wageb-5", "قولي لجنى تخلص الواجب الساعة ٥", "arabic", [ASSIGN(P["jana"], ["واجب"], due=f"{TODAY}T17:00")])
c("assign", "ar-runon", "بص قول لوليد وهو راجع من الشغل يعدي على المكوجي وياخد البدلة عشان فرح ابن خالته الجمعة", "arabic", [ASSIGN(P["waleed"], ["مكوجي", "بدل"])])
c("assign", "ar-typo", "خلى يوسف يزاكر عربى السعه ٧", "arabic", [ASSIGN(P["youssef"], ["عربي", "عربى", "زاكر"], due=f"{TODAY}T19:00")])
c("assign", "ar-ask-who", "حد يجيب الغاز", "arabic", ask="person")
c("assign", "ar-adam-shoes", "آدم يرتب جزمه", "arabic", [ASSIGN(P["adam"], ["جزم"])])
c("assign", "ar-hossam-pharmacy-tue", "حسام يعدي على الصيدلية التلات", "arabic", [ASSIGN(P["hossam"], ["صيدلي"], date=TUE)])
c("assign", "fr-youssef-bread", "2ol l youssef yegib 3eish w howa gai", "franco", [ASSIGN(P["youssef"], ["3eish", "عيش"])])
c("assign", "fr-jana-wageb", "5ali gana t5ales el wageb abl el maghrib", "franco", [ASSIGN(P["jana"], ["wageb", "واجب"], date=TODAY)])
c("assign", "fr-waleed-car", "waleed ywadi el 3arabeya el saina el sabt", "franco", [ASSIGN(P["waleed"], ["3arabeya", "عربي", "saina", "صيان"], date=SAT)])
c("assign", "fr-doaa-mama", "otlob men doaa tbat 3and mama el leila", "franco", [ASSIGN(P["doaa"], ["mama", "ماما", "tbat", "تبات"], date=TODAY)])
c("assign", "fr-hossam-lab", "hossam ya5od mama el ma3mal bokra el sob7", "franco", [ASSIGN(P["hossam"], ["ma3mal", "معمل", "mama"], date=FRI)])
c("assign", "fr-adam-toys", "adam ylem el le3ab", "franco", [ASSIGN(P["adam"], ["le3ab", "لعب"])])
c("assign", "fr-typo", "2ul l yusef yzakr math 8", "franco", [ASSIGN(P["youssef"], ["math", "ماث", "zakr"], due=f"{TODAY}T20:00")])
c("assign", "fr-two", "youssef w gana yna2fo el sofra", "franco", [ASSIGN(P["youssef"], ["sofra", "سفر"]), ASSIGN(P["jana"], ["sofra", "سفر"])])
c("assign", "en-youssef-bread", "tell Youssef to grab bread on his way home", "english", [ASSIGN(P["youssef"], ["bread"])])
c("assign", "en-waleed-gas", "ask Waleed to pay the gas bill by Saturday", "english", [ASSIGN(P["waleed"], ["gas"], date=[TODAY, FRI, SAT])])
c("assign", "en-hossam-doctor", "Hossam should take mama to the doctor Sunday 6pm", "english", [ASSIGN(P["hossam"], ["doctor"], due=f"{SUN}T18:00")])
c("assign", "en-jana-room", "Jana needs to clean her room today", "english", [ASSIGN(P["jana"], ["room"], date=TODAY)])
c("assign", "en-ask-who", "someone needs to fix the bathroom tap", "english", ask="person")
c("assign", "mx-assign", "قول لـ Youssef يعمل homework الماث", "arabic", [ASSIGN(P["youssef"], ["homework", "ماث", "math", "واجب"])], lang="mixed")
c("assign", "mx-assign2", "Waleed يجيب الطلبات من الهايبر بالليل", "arabic", [ASSIGN(P["waleed"], ["طلبات", "هايبر"], date=TODAY)], lang="mixed")
c("assign", "mx-assign3", "ask doaa تتصل بالدكتور", "english", [ASSIGN(P["doaa"], ["دكتور", "doctor"])], lang="mixed")
c("assign", "mx-assign4", "5ali Jana تحضر شنطة التمرين", "franco", [ASSIGN(P["jana"], ["شنط", "تمرين"])], lang="mixed")
c("assign", "ar-reward", "يوسف يخلص واجب العلوم وليه ٥٠ جنيه", "arabic", [ASSIGN(P["youssef"], ["علوم", "واجب"])])
c("assign", "ar-nudge-task", "فكري وليد بالغاز", "arabic", [NUDGE(P["waleed"])])
c("assign", "fr-nudge-task", "fakar youssef bel zebala", "franco", [NUDGE(P["youssef"])])
c("assign", "ar-rota", "الزبالة بالدور بين يوسف وجنى كل يوم", "arabic", [{"act": "rotation", "people_all": ["يوسف", "جنى"]}])
c("assign", "en-rota", "dishes by turns between Youssef, Jana and Adam every night", "english", [{"act": "rotation", "people_all": ["Youssef", "Jana", "Adam"]}])
c("assign", "ar-done-task", "يوسف جاب العيش", "arabic", [])
c("assign", "ar-mama-not-member", "خلي تيتا تفكر آدم بالصلاة", "arabic", ask="person")
c("assign", "fr-hossam-and-doaa", "hossam y5od mama el etnen w doaa el talat", "franco", [ASSIGN(P["hossam"], ["mama", "ماما"], date=MON), ASSIGN(P["doaa"], ["mama", "ماما"], date=TUE)])
c("assign", "en-adam-teeth", "Adam brush teeth 8:30 tonight", "english", [ASSIGN(P["adam"], ["teeth"], due=f"{TODAY}T20:30")])

# ---------------------------------------------------------------- spending / income (30)
c("money", "ar-super-850", "صرفت ٨٥٠ في السوبر ماركت", "arabic", [BOOK(850, SUPER)])
c("money", "ar-school-bus", "دفعت باص المدرسة ١٢٠٠", "arabic", [BOOK(1200, SCHOOL)])
c("money", "ar-uber", "اوبر ٩٥ جنيه", "arabic", [BOOK(95, RIDE)])
c("money", "ar-mama-meds", "دوا ماما ب ٦٤٠", "arabic", [BOOK(640, MAMA)])
c("money", "ar-home-plumber", "السباك خد ٣٥٠ على مصاريف البيت", "arabic", [BOOK(350, HOME)])
c("money", "ar-salary", "قبضت المرتب ١٨٠٠٠", "arabic", [INCOME(18000)])
c("money", "ar-words", "جبت خضار بمية وخمسين", "arabic", [BOOK(150, SUPER)])
c("money", "ar-typo", "صرفت ٤٠٠ فى الهايبر", "arabic", [BOOK(400, SUPER)])
c("money", "ar-tuition", "دفعت مصاريف تمرين جنى ٧٠٠ للمدرسة", "arabic", [BOOK(700, SCHOOL)])
c("money", "ar-two", "دفعت ٢٠٠ مواصلات و٥٠٠ سوبر ماركت", "arabic", [BOOK(200, RIDE), BOOK(500, SUPER)])
c("money", "fr-super", "sraft 900 fel super market", "franco", [BOOK(900, SUPER)])
c("money", "fr-taxi", "taxi b 80", "franco", [BOOK(80, RIDE)])
c("money", "fr-salary", "2abadt el mor attab 18000", "franco", [INCOME(18000)])
c("money", "fr-mama", "dawa mama b 450", "franco", [BOOK(450, MAMA)])
c("money", "fr-words", "dafa3t meteen lel madrasa", "franco", [BOOK(200, SCHOOL)])
c("money", "fr-home", "el kahraba2y 5ad 250 masareef el beit", "franco", [BOOK(250, HOME)])
c("money", "en-groceries", "spent 1100 on groceries", "english", [BOOK(1100, SUPER)])
c("money", "en-uber", "uber 140", "english", [BOOK(140, RIDE)])
c("money", "en-salary", "got my salary 18000", "english", [INCOME(18000)])
c("money", "en-school", "paid 2500 school books", "english", [BOOK(2500, SCHOOL)])
c("money", "mx-super", "صرفت 600 groceries", "arabic", [BOOK(600, SUPER)], lang="mixed")
c("money", "mx-car", "carefour ب ١٣٠٠", "arabic", [BOOK(1300, SUPER)], lang="mixed")
c("money", "mx-mama", "mama's medicine ٨٠٠", "english", [BOOK(800, MAMA)], lang="mixed")
c("money", "ar-ask-amount", "دفعت الكهربا", "arabic", ask="amount")
c("money", "ar-bill-monthly", "النت ٣٥٠ كل شهر يوم ٥", "arabic", [{"act": "bill", "amount": 350, "person_any": ["نت"]}])
c("money", "en-bill-monthly", "club membership 900 every month on the 1st", "english", [{"act": "bill", "amount": 900, "person_any": ["club"]}])
c("money", "ar-budget", "خلي ميزانية السوبر ماركت ٧٠٠٠", "arabic", [{"act": "budget", "amount": 7000, "person_any": SUPER}])
c("money", "fr-receipt-later", "sraft 3500 3la hdoom el 3eid", "franco", [{"act": "money", "amount": 3500}])
c("money", "ar-not-a-log", "الهدوم بقت غالية أوي", "arabic", [])
c("money", "en-plan-not-log", "I'm going to spend about 2000 on the party next week", "english", [])

# ---------------------------------------------------------------- household list (25)
c("list", "ar-add-eggs", "ضيف بيض ولبن للقايمة", "arabic", [LIST(["بيض"]), LIST(["لبن"])])
c("list", "ar-add-many", "زود على الطلبات: رز، زيت، سكر، مكرونة", "arabic", [LIST(["رز"]), LIST(["زيت"]), LIST(["سكر"]), LIST(["مكرون"])])
c("list", "ar-add-typo", "حط عيش وجبنه فى القايمه", "arabic", [LIST(["عيش"]), LIST(["جبن"])])
c("list", "ar-got-bread", "جبت العيش", "arabic", [GOT(["عيش"])])
c("list", "ar-whats-on", "إيه اللي في القايمة؟", "arabic", [ANSWER("list")])
c("list", "ar-going-shopping", "نازلة السوبر ماركت دلوقتي", "arabic", [TRIP()])
c("list", "ar-runon", "بقولك ضيفلي على القايمة حفاضات لآدم مقاس ٤ ومناديل وصابون غسيل", "arabic", [LIST(["حفاض"]), LIST(["مناديل"]), LIST(["صابون"])])
c("list", "ar-we-ran-out", "خلص السكر ضيفه", "arabic", [LIST(["سكر"])])
c("list", "fr-add", "dif beid w laban lel list", "franco", [LIST(["beid", "بيض"]), LIST(["laban", "لبن"])])
c("list", "fr-add-many", "zawed 3al list: roz, zeit, sokkar", "franco", [LIST(["roz", "رز"]), LIST(["zeit", "زيت"]), LIST(["sokkar", "سكر"])])
c("list", "fr-whats-on", "eh elly fel list?", "franco", [ANSWER("list")])
c("list", "fr-going", "nazla el super market", "franco", [TRIP()])
c("list", "fr-got", "gebt el laban", "franco", [GOT(["laban", "لبن"])])
c("list", "fr-typo", "7ot tamatem w 5iyar fel lista", "franco", [LIST(["tamatem", "طماطم"]), LIST(["5iyar", "خيار"])])
c("list", "en-add", "add eggs and milk to the list", "english", [LIST(["egg"]), LIST(["milk"])])
c("list", "en-whats-on", "what's on the shopping list?", "english", [ANSWER("list")])
c("list", "en-going", "going to the supermarket now", "english", [TRIP()])
c("list", "en-got", "got the milk", "english", [GOT(["milk"])])
c("list", "en-add-many", "we need diapers, tissues and dish soap", "english", [LIST(["diaper"]), LIST(["tissue"]), LIST(["soap"])])
c("list", "mx-add", "ضيف milk و cereal للقايمة", "arabic", [LIST(["milk", "لبن"]), LIST(["cereal", "سيريال"])], lang="mixed")
c("list", "mx-add2", "add عيش و فول to the list", "english", [LIST(["عيش", "bread"]), LIST(["فول"])], lang="mixed")
c("list", "mx-add3", "dif شيبسي lel list", "franco", [LIST(["شيبسي", "chips"])], lang="mixed")
c("list", "ar-shop-not-list", "الجمعية الاستهلاكية فيها زيت رخيص", "arabic", [])
c("list", "ar-list-no-word", "محتاجين فاكهة", "arabic", [LIST(["فاكه"])])
c("list", "en-done-shop", "back from the shop", "english", [{"act": "trip_end"}])

# ---------------------------------------------------------------- several things at once (20)
c("multi", "ar-three", "فكرني بكرة ٩ الدكتور، وحسام خد ٣٠٠، وضيف لبن للقايمة", "arabic", [REMIND(["دكتور"], due=f"{FRI}T09:00"), OWED(P["hossam"], 300), LIST(["لبن"])])
c("multi", "ar-voice-runon", "بص يا زكي النهارده دفعت ٤٥٠ في الصيدلية لماما وقول لدعاء تروحلها بكرة وفكرني الحد اكلم دكتورها", "arabic", [BOOK(450, MAMA), ASSIGN(P["doaa"], ["ماما"], date=FRI), REMIND(["دكتور"], date=SUN)])
c("multi", "ar-kids", "يوسف يذاكر الساعة ٥ وجنى تنام ٩", "arabic", [ASSIGN(P["youssef"], ["ذاكر", "زاكر", "مذاكر"], due=f"{TODAY}T17:00"), ASSIGN(P["jana"], ["تنام", "نوم"], due=f"{TODAY}T21:00")])
c("multi", "ar-money-two", "دفعت ٣٠٠ مواصلات ورشا عليها ٢٠٠", "arabic", [BOOK(300, RIDE), OWED(P["rasha"], 200)])
c("multi", "ar-list-remind", "ضيف بن للقايمة وفكرني اشتريه الجمعة", "arabic", [LIST(["بن"]), REMIND(["بن"], date=FRI)])
c("multi", "ar-settle-new", "دعاء خدت الألفين بتوعها، واستلفت منها ٣٠٠ تاني", "arabic", [SETTLE(P["doaa"]), IOWE(P["doaa"], 300)])
c("multi", "fr-three", "fakarny bokra 10 el bank w 2ol l waleed yegib 3eish w dif laban lel list", "franco", [REMIND(["bank", "بنك"], due=f"{FRI}T10:00"), ASSIGN(P["waleed"], ["3eish", "عيش"]), LIST(["laban", "لبن"])])
c("multi", "fr-money-debt", "sraft 700 fel super w hossam 5ad 100", "franco", [BOOK(700, SUPER), OWED(P["hossam"], 100)])
c("multi", "fr-kids", "youssef yzaker 6 w adam yenam 8", "franco", [ASSIGN(P["youssef"], ["zaker", "ذاكر", "زاكر", "مذاكر"], due=f"{TODAY}T18:00"), ASSIGN(P["adam"], ["yenam", "نوم", "ينام"], due=f"{TODAY}T20:00")])
c("multi", "fr-voice", "baos el naharda ma3ad el asnan et2agel lel 7ad 5 w kaman fakarny agib hdeya l rasha", "franco", [{"act": "move", "person_any": ["أسنان", "اسنان", "asnan"], "due": f"{SUN}T17:00"}, REMIND(["hdeya", "هدي", "hedeya"])])
c("multi", "en-three", "remind me friday 11 to call the school, Rasha owes me 80, add bread to the list", "english", [REMIND(["school"], due=f"{FRI}T11:00"), OWED(P["rasha"], 80), LIST(["bread"])])
c("multi", "en-two-tasks", "Youssef takes out the trash and Jana feeds the cat", "english", [ASSIGN(P["youssef"], ["trash"]), ASSIGN(P["jana"], ["cat"])])
c("multi", "en-money", "paid 500 for uber this week and 2000 at the supermarket", "english", [BOOK(500, RIDE), BOOK(2000, SUPER)])
c("multi", "mx-three", "فكرني tomorrow ١٢ بالـ meeting، و Hossam 5ad 400", "arabic", [REMIND(["meeting", "اجتماع"], due=f"{FRI}T12:00"), OWED(P["hossam"], 400)], lang="mixed")
c("multi", "mx-two", "add زيت to the list and remind me ادفع النت يوم ٥", "english", [LIST(["زيت", "oil"]), REMIND(["نت", "net", "internet"], date="2026-12-05")], lang="mixed")
c("multi", "ar-water-and-dose", "شربت كوبايتين مية وماما خدت دوا الضهر", "arabic", [TRACK("water", 2), DOSE(["جلوكوفاج"])])
c("multi", "ar-gameya-and-debt", "دفعت الجمعية وانجي ليها عندي ٥٠ كمان", "arabic", [GAMEYA_PAID(), IOWE(P["engy"], 50)])
c("multi", "fr-split-remind", "el 3asha kan 1200 2esmo 3la rasha w engy w fakarny a7wel bokra", "franco", [SPLIT(1200, people=["Rasha", "Engy"]), REMIND(["a7wel", "حول", "تحويل"], date=FRI)])
c("multi", "en-ask-and-do", "add milk to the list, and what do I have tomorrow?", "english", [LIST(["milk"]), ANSWER("plans")])
c("multi", "ar-two-reminders-two-days", "السبت تمرين يوسف ٤ والأحد درس جنى ٦", "arabic", [REMIND(["تمرين"], due=f"{SAT}T16:00"), REMIND(["درس"], due=f"{SUN}T18:00")])

# ---------------------------------------------------------------- forwarded WhatsApp (15)
F = "↪ "
c("forward", "ar-homework-week", F + "السلام عليكم أولياء الأمور الكرام\nواجب الأسبوع لفصل 5/2:\nعربي: صفحة 34 و 35\nماث: تمارين 3 و 4 صفحة 20\nعلوم: مراجعة الدرس التاني\nبرجاء المتابعة", "arabic", [HOMEWORK(P["jana"], 3)])
c("forward", "ar-school-trip", F + "رحلة الصف الثاني يوم الثلاثاء القادم، الاشتراك ١٥٠ جنيه، آخر موعد للدفع يوم الأحد", "arabic", [REMIND(["رحل", "اشتراك"], date=SUN)])
c("forward", "ar-family-dinner", F + "يا جماعة عزومة عند تيتا يوم الجمعة بعد العصر كل واحد يجيب حاجة", "arabic", [REMIND(["عزوم", "تيتا"], date=FRI)])
c("forward", "ar-doctor-sms", F + "تم تأكيد حجزكم مع د. هشام عبد العزيز يوم الأحد ٢٢/١١ الساعة ٧:٣٠ مساءً. عيادة المهندسين", "arabic", [REMIND(["هشام", "دكتور", "د."], due=f"{SUN}T19:30")])
c("forward", "ar-gameya-group", F + "يا بنات الجمعية الشهر ده الدور على رشا، الدفع لحد يوم ٥", "arabic", [REMIND(["جمعي"], date="2026-12-05")])
c("forward", "ar-exam-schedule", F + "جدول امتحانات شهر نوفمبر:\nالأحد: عربي\nالاثنين: انجليزي\nالثلاثاء: ماث\nالأربعاء: علوم", "arabic", [REMIND(["عربي"], date=SUN), REMIND(["انجليزي"], date=MON), REMIND(["ماث"], date=TUE), REMIND(["علوم"], date=WED)])
c("forward", "ar-wa-export", F + "[19/11/2026, 9:14 AM] مس نهى: الواجب بكرة ان شاء الله صفحة ١٢ في كراسة الخط\n[19/11/2026, 9:15 AM] مس نهى: <Media omitted>", "arabic", [HOMEWORK(P["jana"] + P["adam"], 1)])
c("forward", "fr-forward", F + "ya gama3a el bowling el sabt el sa3a 7 fel mall", "franco", [REMIND(["bowling", "بولينج"], due=f"{SAT}T19:00")])
c("forward", "fr-debt-forward", F + "hossam: ana 3ayez 500 salaf w harag3hom awel el shahr", "franco", [OWED(P["hossam"], 500, date="2026-12-01")])
c("forward", "en-school-email", F + "Dear parents, the Science Fair is on Wednesday 25 November at 9am. Students must bring their project boards.", "english", [REMIND(["science", "fair"], due=f"{WED}T09:00")])
c("forward", "en-homework", F + "Grade 9 homework:\nMaths - worksheet 7\nEnglish - essay on page 40\nPhysics - questions 1-5", "english", [HOMEWORK(P["youssef"], 3)])
c("forward", "en-party", F + "Lara's birthday party Friday 4-7pm at Kidzo, please confirm", "english", [REMIND(["party", "lara"], due=f"{FRI}T16:00")])
c("forward", "mx-forward", F + "Reminder: اجتماع مجلس الأمناء Monday 6pm في المدرسة", "arabic", [REMIND(["اجتماع", "meeting"], due=f"{MON}T18:00")], lang="mixed")
c("forward", "ar-chitchat-forward", F + "صباح الخير يا حبايب ربنا يسعد أيامكم", "arabic", [])
c("forward", "ar-recipe-forward", F + "طريقة عمل البسبوسة: ٢ كوب سميد، كوب سكر، كوب زبادي...", "arabic", [])

# ---------------------------------------------------------------- medicine care circle (12)
c("care", "ar-mama-took", "ماما خدت دوا الصبح", "arabic", [DOSE(["كونكور"])])
c("care", "ar-mama-took-name", "ماما خدت الكونكور", "arabic", [DOSE(["كونكور"])])
c("care", "ar-typo", "ماما اخدت الدوا بتاع الضهر", "arabic", [DOSE(["جلوكوفاج"])])
c("care", "fr-took", "mama 5adet el dawa", "franco", [DOSE()])
c("care", "fr-took-night", "mama 5adet dawa el leil", "franco", [DOSE(["كونكور"])], now="2026-11-19T21:20")
c("care", "en-took", "mama took her morning pill", "english", [DOSE(["كونكور"])])
c("care", "mx-took", "mama خدت الـ concor", "arabic", [DOSE(["كونكور"])], lang="mixed")
c("care", "ar-did-she", "ماما خدت دوا الضهر؟", "arabic", [ANSWER("dose")], now="2026-11-19T15:00")
c("care", "en-did-she", "did mama take her pill today?", "english", [ANSWER("dose")])
c("care", "ar-not-yet", "ماما لسه ماخدتش الدوا", "arabic", [])
c("care", "ar-new-med", "الدكتور كتب لماما فيتامين د مرة في الأسبوع يوم الجمعة", "arabic", [{"act": "med_add", "what_any": ["فيتامين"]}])
c("care", "ar-advice-no", "ينفع ماما تاخد بنادول مع الكونكور؟", "arabic", [])

# ---------------------------------------------------------------- gam'eya (10)
c("gameya", "ar-paid", "دفعت الجمعية", "arabic", [GAMEYA_PAID()])
c("gameya", "ar-paid-engy", "اديت انجي قسط الجمعية", "arabic", [GAMEYA_PAID()])
c("gameya", "ar-whose-turn", "الدور على مين في الجمعية؟", "arabic", [ANSWER("gameya")])
c("gameya", "ar-my-turn", "امتى دوري أقبض الجمعية؟", "arabic", [ANSWER("gameya")])
c("gameya", "fr-paid", "dafa3t el gam3eya", "franco", [GAMEYA_PAID()])
c("gameya", "fr-turn", "el dor 3ala meen fel gam3eya", "franco", [ANSWER("gameya")])
c("gameya", "en-paid", "paid this month's gameya", "english", [GAMEYA_PAID()])
c("gameya", "en-turn", "when is my gameya turn?", "english", [ANSWER("gameya")])
c("gameya", "mx-paid", "دفعت el gam3eya بتاعة Engy", "arabic", [GAMEYA_PAID()], lang="mixed")
c("gameya", "ar-coop-shop", "رحت الجمعية جبت فراخ", "arabic", [])

# ---------------------------------------------------------------- trackers (8)
c("tracker", "ar-water", "شربت ٣ كوبايات مية", "arabic", [TRACK("water", 3)])
c("tracker", "ar-walk", "مشيت نص ساعة", "arabic", [TRACK("walk")])
c("tracker", "fr-water", "shrbt maya", "franco", [TRACK("water")])
c("tracker", "fr-walk", "mshet 40 de2i2a", "franco", [TRACK("walk")])
c("tracker", "en-water", "drank 2 glasses of water", "english", [TRACK("water", 2)])
c("tracker", "en-how-many", "how much water did I drink today?", "english", [ANSWER("tracker")])
c("tracker", "mx-water", "شربت 2 water", "arabic", [TRACK("water", 2)], lang="mixed")
c("tracker", "ar-plan-not-log", "هشرب مية كتير النهارده", "arabic", [])

# ---------------------------------------------------------------- split the bill (8)
c("split", "ar-dinner", "العشا كان ١٥٠٠ قسميه عليا وعلى رشا وانجي", "arabic", [SPLIT(1500, people=["Rasha", "Engy"])])
c("split", "ar-circle", "قسّم ٩٠٠ على بنات المدرسة", "arabic", [SPLIT(900, circle=["بنات المدرسة"])])
c("split", "fr-dinner", "2asem el 3asha 1200 3ala rasha w engy", "franco", [SPLIT(1200, people=["Rasha", "Engy"])])
c("split", "fr-mama-gift", "hdeyet mama 3000 2esmaha 3ala hossam w doaa", "franco", [SPLIT(3000, people=["Hossam", "Doaa"])])
c("split", "en-dinner", "split 1800 between me, Rasha and Engy", "english", [SPLIT(1800, people=["Rasha", "Engy"])])
c("split", "en-siblings", "split mama's tests 2400 with my siblings", "english", [SPLIT(2400, circle=["ولاد سعاد"])])
c("split", "mx-split", "split العشا ٦٠٠ مع رشا", "english", [SPLIT(600, people=["Rasha"])], lang="mixed")
c("split", "ar-ask-amount", "قسمي الحساب على البنات", "arabic", ask="amount")

# ---------------------------------------------------------------- questions about my own data (12)
c("question", "ar-tomorrow", "عندي إيه بكرة؟", "arabic", [ANSWER("plans")])
c("question", "ar-who-owes", "مين عليه فلوس ليا؟", "arabic", [ANSWER("debts")])
c("question", "ar-spent-month", "صرفت كام الشهر ده في السوبر ماركت؟", "arabic", [ANSWER("spending")])
c("question", "ar-hossam-total", "حسام عليه كام دلوقتي؟", "arabic", [ANSWER("debts")])
c("question", "fr-week", "3andi eh el esbo3 da?", "franco", [ANSWER("plans")])
c("question", "fr-sagelt", "sagelt kam el shahr da?", "franco", [ANSWER("spending")])
c("question", "fr-who-owes", "meen 3aleh felous?", "franco", [ANSWER("debts")])
c("question", "en-tomorrow", "what do I have tomorrow?", "english", [ANSWER("plans")])
c("question", "en-owe", "how much do I owe Doaa?", "english", [ANSWER("debts")])
c("question", "en-tasks", "what did I ask Youssef to do?", "english", [ANSWER("tasks")])
c("question", "mx-week", "what's عندي this week?", "english", [ANSWER("plans")], lang="mixed")
c("question", "ar-pin", "ثبتلي مصاريف السوبر ماركت على النهارده", "arabic", [{"act": "pin", "what_any": ["سوبر"]}])

# ---------------------------------------------------------------- talk only (15)
c("none", "ar-tired", "تعبت النهارده أوي من المشاوير", "arabic", [])
c("none", "ar-thanks", "تسلم يا زكي", "arabic", [])
c("none", "ar-good-morning", "صباح الخير", "arabic", [])
c("none", "ar-proud", "يوسف جاب الدرجة النهائية في الماث 😍", "arabic", [])
c("none", "ar-what-cook", "أطبخ إيه النهارده؟", "arabic", [])
c("none", "fr-thanks", "merci ya zaki", "franco", [])
c("none", "fr-tired", "ana ta3bana awy el naharda", "franco", [])
c("none", "fr-hi", "ezayak", "franco", [])
c("none", "fr-joke", "2olly nokta", "franco", [])
c("none", "en-thanks", "thanks Zaki", "english", [])
c("none", "en-stressed", "this week is crazy, too much on my plate", "english", [])
c("none", "en-hi", "hey", "english", [])
c("none", "mx-ok", "ok تمام", "arabic", [], lang="mixed")
c("none", "ar-news-sub", "ابعتلي أخبار الكورة كل يوم الساعة ٨", "arabic", [NEWS("football")])
c("none", "ar-home-checkin", "وصلت البيت", "arabic", [CHECKIN()])


# Second pass, same day, before anything ran: rewrite some messages to reach the language mix
# (id, new id, new message, script, lang).
RE = [
 ("wk-remind-ar-school-meeting", "wk-remind-fr-school-meeting", "3andy egtema3 awlia2 omor yom el etnen el sa3a 10 el sob7", "franco", "franco"),
 ("wk-remind-ar-vaccine-adam", "wk-remind-fr-vaccine-adam", "tat3eem adam yom 3 december el sa3a 11", "franco", "franco"),
 ("wk-remind-ar-in-2-hours", "wk-remind-fr-in-2-hours", "fakarny kaman sa3teen at fy el ghassala", "franco", "franco"),
 ("wk-remind-ar-jana-training-tue", "wk-remind-fr-jana-training-tue", "tamreen gana yom el talat 4 el 3asr", "franco", "franco"),
 ("wk-owed-ar-cousin", "wk-owed-fr-cousin", "marwa bent 5alty 5adet 700 w 2alet hatrag3hom el 5ames el gai", "franco", "franco"),
 ("wk-owed-ar-waleed-3aleh", "wk-owed-fr-waleed-3aleh", "waleed 3aleh 300 mel 5odar", "franco", "franco"),
 ("wk-iowe-ar-bawab", "wk-iowe-fr-bawab", "3alaya 100 lel bawab", "franco", "franco"),
 ("wk-settle-ar-instapay-doaa", "wk-settle-fr-instapay-doaa", "7awelt l doaa el alfeen instapay", "franco", "franco"),
 ("wk-assign-ar-adam-shoes", "wk-assign-fr-adam-shoes", "adam yrattab gezamo", "franco", "franco"),
 ("wk-assign-ar-hossam-pharmacy-tue", "wk-assign-fr-hossam-pharmacy-tue", "hossam y3ady 3al saydaleya el talat", "franco", "franco"),
 ("wk-money-ar-school-bus", "wk-money-fr-school-bus", "dafa3t bus el madrasa 1200", "franco", "franco"),
 ("wk-money-ar-two", "wk-money-fr-two", "dafa3t 200 mowaslat w 500 super market", "franco", "franco"),
 ("wk-list-ar-we-ran-out", "wk-list-fr-we-ran-out", "el sokkar 5eles difo", "franco", "franco"),
 ("wk-care-ar-not-yet", "wk-care-fr-not-yet", "mama lessa ma5adetsh el dawa", "franco", "franco"),
 ("wk-question-ar-hossam-total", "wk-question-fr-hossam-total", "hossam 3aleh kam dlwa2ty?", "franco", "franco"),
 ("wk-remind-ar-renew-id", "wk-remind-mx-renew-id", "لازم اجدد البطاقة this month", "arabic", "mixed"),
 ("wk-remind-ar-quran-teacher-sat", "wk-remind-mx-quran-teacher-sat", "شيخ آدم جاي Saturday المغرب", "arabic", "mixed"),
 ("wk-owed-ar-alf-w-khomsomeya", "wk-owed-mx-cash", "سلفت حسام 1500 cash", "arabic", "mixed"),
 ("wk-iowe-ar-3alaya-om-karim", "wk-iowe-mx-om-karim", "عليا ١٥٠ لأم كريم for the bread", "arabic", "mixed"),
 ("wk-assign-ar-jana-room", "wk-assign-mx-jana-room", "خلي جنى تروق أوضتها today", "arabic", "mixed"),
 ("wk-assign-ar-youssef-trash", "wk-assign-mx-youssef-trash", "يوسف ينزل الزبالة before bed", "arabic", "mixed"),
 ("wk-money-ar-salary", "wk-money-mx-salary", "قبضت الـ salary ١٨٠٠٠", "arabic", "mixed"),
 ("wk-list-ar-got-bread", "wk-list-mx-got-bread", "جبت العيش done", "arabic", "mixed"),
 ("wk-care-ar-mama-took", "wk-care-mx-mama-took", "ماما خدت دوا الـ morning", "arabic", "mixed"),
 ("wk-none-ar-proud", "wk-none-mx-proud", "يوسف جاب full mark في الماث 😍", "arabic", "mixed"),
 ("wk-money-en-uber", "wk-money-mx-uber", "uber 140 جنيه", "english", "mixed"),
 ("wk-iowe-en-owe-doaa", "wk-iowe-mx-owe-doaa", "I owe Doaa 250 تمن التورتة", "english", "mixed"),
 ("wk-none-en-thanks", "wk-none-mx-thanks", "thanks يا زكي", "english", "mixed"),
 ("wk-list-en-got", "wk-list-mx-got", "got the milk خلاص", "english", "mixed"),
 ("wk-owed-en-hossam-owes", "wk-owed-mx-hossam-owes", "Hossam owes me ٤٠٠ كمان", "english", "mixed"),
]
byid = {x["id"]: x for x in cases}
for old, new, msg, script, lang in RE:
    x = byid[old]
    x["id"], x["message"], x["lang"] = new, msg, lang
    x["expect"]["script"] = script

assert len(cases) == 300, len(cases)
assert len({x["id"] for x in cases}) == 300, "duplicate ids"
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "holdout.jsonl")
with open(out, "w", encoding="utf-8") as f:
    for x in cases:
        f.write(json.dumps(x, ensure_ascii=False) + "\n")
from collections import Counter
print("wrote", len(cases), "to", out)
print("lang:", dict(Counter(x["lang"] for x in cases)))
print("area:", dict(Counter(x["area"] for x in cases)))
print("ask:", sum(1 for x in cases if "ask" in x["expect"]))
