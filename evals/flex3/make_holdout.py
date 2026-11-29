"""evals/flex3/holdout.jsonl: unseen wording for step 3 (views and templates), a different household,
written before the code ran. Run: python3 make_holdout.py > holdout.jsonl"""
import json

NOW = "2026-11-19T10:00"
out = []
def add(area, msg, expect, templates=None):
    c = {"id": f"flex3h-{area}-{len([x for x in out if x['area']==area])+1}", "area": area, "message": msg, "now": NOW, "expect": expect}
    if templates: c["templates"] = templates
    out.append(c)
V = lambda subject, period=None, person=None, section=None, pin=False: {"view": {"subject": subject, **({"period": period} if period else {}), **({"person": person} if person else {}), **({"section": section} if section else {}), "pin": pin}}
S = lambda name, items: {"template_save": {"name": name, "items": items}}
U = lambda name, count, time=None: {"template_use": {"name": name, "count": count, **({"time": time} if time else {})}}
morning = {"name": "روتين الصبح", "items": ["صحيان", "فطار", "لبس"]}
picnic = {"name": "picnic", "items": ["blanket", "sandwiches", "juice", "ball"]}

add("view", "اعرضلي مصاريف المدرسة الشهر ده", V("spending", "month", section="المدرسة"))
add("view", "spending on groceries last month?", V("spending", "last_month", section="groceries"))
add("view", "طارق عليه فلوس قد ايه؟", V("debts", person="طارق"))
add("view", "how much does Hana owe me", V("debts", person="Hana"))
add("view", "warini mawa3idy bokra", V("plans", "tomorrow"))
add("view", "what's on this week", V("plans", "week"))
add("view", "المهام اللي اديتها لملك", V("tasks", person="ملك"))
add("view", "eh el list", V("lists"))
add("view", "how much did i spend this month on the kids", V("spending", "month", section="kids"))
add("pin", "ثبت مصاريف البيت على الشاشة الرئيسية", V("spending", section="البيت", pin=True))
add("pin", "keep my week's plans pinned on today", V("plans", "week", pin=True))
add("pin", "ثبتلي اللي على هبة", V("debts", person="هبة", pin=True))
add("save", "اعمل قالب للتمرين: جزمة، فوطة، ميه، سماعات", S("التمرين", ["جزمة", "فوطة", "ميه", "سماعات"]))
add("save", "create a template for picnic: blanket, sandwiches, juice, ball", S("picnic", ["blanket", "sandwiches", "juice", "ball"]))
add("save", "e3mel checklist esmaha safar: basbor, charger, felos", S("safar", ["basbor", "charger", "felos"]))
add("save", "احفظ قايمة جاهزة اسمها رمضان: تمر، عصير، ياميش", S("رمضان", ["تمر", "عصير", "ياميش"]))
add("use", "استخدم روتين الصبح بكرة 6", U("روتين الصبح", 3, "2026-11-20T06:00"), [morning])
add("use", "use the picnic template on friday", U("picnic", 4), [picnic])
add("use", "طبقلي قالب روتين الصبح", U("روتين الصبح", 3), [morning])
add("use", "picnic checklist tomorrow 10am", U("picnic", 4, "2026-11-20T10:00"), [picnic])
add("none", "the picnic was so nice", {"none": True}, [picnic])
add("none", "show me how to cook molokhia", {"none": True})
add("none", "pin el visa nseeto", {"none": True})
add("none", "صرفت 150 مواصلات", {"none": True})
add("none", "fakarny el sob7 el sa3a 6", {"none": True}, [morning])

for c in out:
    print(json.dumps(c, ensure_ascii=False))
