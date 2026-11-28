"""Builds evals/flex3/flex3.jsonl: step 3 of "every feature fully flexible" (2026-11-28): views asked in
words ("وريني مصاريف الأكل الشهر ده", "what does Ahmed owe me", pinned to Today on request) and templates
("اعمل قالب لشنطة المدرسة: كراسات، أقلام، سندوتش", "استخدم قالب المدرسة بكرة 7"). Written before the code.
Now = Thu 2026-11-19 10:00 Cairo. Run: python3 make.py > flex3.jsonl"""
import json

NOW = "2026-11-19T10:00"
out = []
def add(area, msg, expect, templates=None):
    c = {"id": f"flex3-{area}-{len([x for x in out if x['area']==area])+1}", "area": area, "message": msg, "now": NOW, "expect": expect}
    if templates: c["templates"] = templates
    out.append(c)
V = lambda subject, period=None, person=None, section=None, pin=False: {"view": {"subject": subject, **({"period": period} if period else {}), **({"person": person} if person else {}), **({"section": section} if section else {}), "pin": pin}}
S = lambda name, items: {"template_save": {"name": name, "items": items}}
U = lambda name, count, time=None: {"template_use": {"name": name, "count": count, **({"time": time} if time else {})}}
school = {"name": "شنطة المدرسة", "items": ["كراسات", "أقلام", "سندوتش", "مية"]}
trip = {"name": "travel", "items": ["passport", "charger", "tickets"]}
guests = {"name": "عزومة", "items": ["تنضيف الصالة", "شراء فاكهة", "تجهيز الحلو"]}

# ---- views
add("view", "وريني مصاريف الأكل الشهر ده", V("spending", "month", section="الأكل"))
add("view", "show me what I spent on fuel this month", V("spending", "month", section="fuel"))
add("view", "صرفت كام على البنزين الشهر اللي فات؟", V("spending", "last_month", section="البنزين"))
add("view", "how much did I spend last month", V("spending", "last_month"))
add("view", "warini masaref el shahr da", V("spending", "month"))
add("view", "أحمد عليه كام؟", V("debts", person="أحمد"))
add("view", "what does Omar owe me", V("debts", person="Omar"))
add("view", "وريني الحساب اللي بيني وبين خالد", V("debts", person="خالد"))
add("view", "how much do I owe Sara", V("debts", person="Sara"))
add("view", "mona 3aleha kam", V("debts", person="mona"))
add("view", "وريني مواعيدي الأسبوع ده", V("plans", "week"))
add("view", "what do I have tomorrow", V("plans", "tomorrow"))
add("view", "show me my plans for today", V("plans", "today"))
add("view", "عندي إيه بكرة؟", V("plans", "tomorrow"))
add("view", "eh elly 3andy el esbo3 da", V("plans", "week"))
add("view", "وريني المهام اللي طلبتها من عمر", V("tasks", person="عمر"))
add("view", "show me the tasks I gave Ali", V("tasks", person="Ali"))
add("view", "إيه المهام اللي عليا؟", V("tasks"))
add("view", "what tasks are waiting for me", V("tasks"))
add("view", "وريني القايمة", V("lists"))
add("view", "show me the shopping list", V("lists"))
# ---- pinned views
add("pin", "ثبتلي مصاريف الأكل الشهر ده على النهارده", V("spending", "month", section="الأكل", pin=True))
add("pin", "pin what Ahmed owes me to my home", V("debts", person="Ahmed", pin=True))
add("pin", "خلي مواعيد الأسبوع تظهر دايما في النهارده", V("plans", "week", pin=True))
add("pin", "always show my spending this month on today", V("spending", "month", pin=True))
add("pin", "sabbet 3ala el naharda el 7esab elly beny w ben karim", V("debts", person="karim", pin=True))
add("pin", "pin the tasks I gave Omar", V("tasks", person="Omar", pin=True))
add("pin", "حط القايمة على النهارده على طول", V("lists", pin=True))
# ---- templates: save
add("save", "اعمل قالب لشنطة المدرسة: كراسات، أقلام، سندوتش، مية", S("شنطة المدرسة", ["كراسات", "أقلام", "سندوتش", "مية"]))
add("save", "save a template called travel: passport, charger, tickets", S("travel", ["passport", "charger", "tickets"]))
add("save", "make a checklist for guests coming: clean the living room, buy fruit, make dessert", S("guests coming", ["clean the living room", "buy fruit", "make dessert"]))
add("save", "احفظ روتين الصبح: أصحي البنات، الفطار، اللبس، الشنط", S("روتين الصبح", ["أصحي البنات", "الفطار", "اللبس", "الشنط"]))
add("save", "e3mel template lel gym: shoes, towel, water", S("gym", ["shoes", "towel", "water"]))
add("save", "قالب العزومة: تنضيف الصالة، شراء فاكهة، تجهيز الحلو", S("العزومة", ["تنضيف الصالة", "شراء فاكهة", "تجهيز الحلو"]))
add("save", "new template \"Friday cleaning\": bathroom, kitchen, floors, sheets", S("Friday cleaning", ["bathroom", "kitchen", "floors", "sheets"]))
add("save", "اعمل ليستة جاهزة اسمها المصيف: مايوه، كريم شمس، شبشب", S("المصيف", ["مايوه", "كريم شمس", "شبشب"]))
# ---- templates: use
add("use", "استخدم قالب شنطة المدرسة بكرة الساعة 7", U("شنطة المدرسة", 4, "2026-11-20T07:00"), [school])
add("use", "use the travel template on saturday", U("travel", 3), [trip])
add("use", "طبق قالب العزومة يوم الجمعة", U("عزومة", 3), [guests])
add("use", "start my travel checklist", U("travel", 3), [trip])
add("use", "shanta el madrasa template bokra 6", U("شنطة المدرسة", 4, "2026-11-20T06:00"), [school])
add("use", "عايزة قالب العزومة النهارده", U("عزومة", 3), [guests])
add("use", "run the school bag template tomorrow at 7", U("شنطة المدرسة", 4, "2026-11-20T07:00"), [school])
# ---- none
add("none", "فكرني بالدكتور بكرة 5", {"none": True}, [school])
add("none", "صرفت 300 على الأكل", {"none": True})
add("none", "the template app crashed again", {"none": True}, [trip])
add("none", "أحمد عليه 500", {"none": True})
add("none", "pin code el bank 3andy", {"none": True})
add("none", "ضيف بيض للقايمة", {"none": True})
add("none", "show me some love zaki", {"none": True})
add("none", "عايز اشوفك يا زكي", {"none": True})
add("none", "remind me to pack my travel bag friday", {"none": True}, [trip])

for c in out:
    print(json.dumps(c, ensure_ascii=False))
