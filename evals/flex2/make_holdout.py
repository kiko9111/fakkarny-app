"""evals/flex2/holdout.jsonl: unseen wording for step 2 (details and rotating chores), a different
household, written before the code ran. Run: python3 make_holdout.py > holdout.jsonl"""
import json

NOW = "2026-11-19T10:00"
out = []
def add(area, msg, expect, open_items=None):
    c = {"id": f"flex2h-{area}-{len([x for x in out if x['area']==area])+1}", "area": area, "message": msg, "now": NOW, "expect": expect}
    if open_items: c["open_items"] = open_items
    out.append(c)
D = lambda *pairs: {"details": [{"key": k, "value": v} for k, v in pairs]}
R = lambda people, freq=None, title=None, days=None: {"rotation": {"people": people, **({"freq": freq} if freq else {}), **({"title": title} if title else {}), **({"days": days} if days else {})}}
vet = {"id": "00000004-0000-4000-8000-000000000004", "type": "reminder", "title": "الدكتور البيطري"}
trip = {"id": "00000005-0000-4000-8000-000000000005", "type": "task", "title": "rehla el sa7el"}

add("details", "فكريني بمعاد الكوافير الأربع 3 العصر، رقمها 01155566677", D(("phone", "01155566677")))
add("details", "remind me about yoga class tuesday 7am, studio: Zamalek branch", D(("place", "Zamalek branch")))
add("details", "fakarny el khamis 6 el parents meeting, el fasl: 3/2", D(("class", "3/2")))
add("details", "فكرني بالامتحان يوم 2 ديسمبر، رقم الجلوس: 15532", D(("code", "15532")))
add("details", "remind me to collect the parcel saturday noon, tracking: EG123456789", D(("code", "EG123456789")))
add("details", "فكرني اودي العربية الصيانة الاتنين 9، الكيلومترات: 45000", D(("km", "45000")))
add("details", "remind me to call the landlord friday 5pm, his phone 01277788899", D(("phone", "01277788899")))
add("details", "فكرني بالعزومة عند خالتي الجمعة 2، العنوان: مدينة نصر عمارة 5", D(("address", "مدينة نصر عمارة 5")))
add("details", "fakarny bokra 9 el sob7 el webinar https://teams.microsoft.com/l/meetup-join/xyz", D(("link", "https://teams.microsoft.com/l/meetup-join/xyz")))
add("details", "remind me to order the cake thursday, flavour: red velvet, size: 2kg", D(("flavour", "red velvet"), ("size", "2kg")))
add("details", "فكرني اجيب نضارة لماما السبت، المقاس: -2.5", D(("size", "-2.5")))
add("details", "remind me sunday 11am to pay school fees, student id: 20931", D(("code", "20931")))
add("details", "فكرني بالمباراة الجمعة 9 بالليل، الملعب: استاد القاهرة، البوابة 7", D(("place", "استاد القاهرة"), ("note", "البوابة 7")))
add("details", "fakarny el etnen 10 a2abel el mo7ami, rakamo 01066655544", D(("phone", "01066655544")))
add("details", "remind me about the vaccine appointment on monday at 4. note: bring the vaccination card", D(("note", "bring the vaccination card")))
add("details_add", "ضيف على الدكتور البيطري: اسم القطة مشمش", D(("note", "اسم القطة مشمش")), [vet])
add("details_add", "add to rehla el sa7el: hotel link https://booking.com/h/123", D(("link", "https://booking.com/h/123")), [trip])
add("details_add", "اكتب على الدكتور البيطري: التليفون 0233445566", D(("phone", "0233445566")), [vet])
add("details_add", "add a note to rehla el sa7el: bring the umbrella", D(("note", "bring the umbrella")), [trip])

add("rotation", "غسيل العربية كل جمعة بالدور بين مازن وكريم", R(["مازن", "كريم"], "week", "غسيل العربية", [5]))
add("rotation", "Lily and Jad take turns setting the table every night", R(["Lily", "Jad"], "day", "setting the table"))
add("rotation", "el tabkh bel dor ben mama w teta kol yom", R(["mama", "teta"], "day"))
add("rotation", "تنضيف البلكونة كل أسبوع على الدور: رنا، دينا، منة", R(["رنا", "دينا", "منة"], "week", "تنضيف البلكونة"))
add("rotation", "school pickup rotates between me, Sherif and Hala every weekday", R(["me", "Sherif", "Hala"], "week", "school pickup", [0, 1, 2, 3, 4]))
add("rotation", "مين يكوي الهدوم؟ بالتناوب بين سما وفرح كل يوم", R(["سما", "فرح"], "day", "يكوي الهدوم"))
add("rotation", "zyaret gedo bel dor ben 3amr w hoda w samy kol gom3a", R(["3amr", "hoda", "samy"], "week", None, [5]))
add("rotation", "taking the bins out, Noah and Ella, turns, every tuesday", R(["Noah", "Ella"], "week", "bins", [2]))
add("rotation", "فطار الجمعة كل شهر عند حد بالدور: عمي، خالي، بابا", R(["عمي", "خالي", "بابا"], "month", "فطار الجمعة"))
add("rotation", "الأطباق على الدور بين التلاتة: آدم وياسين ومريم كل يوم بعد الغدا", R(["آدم", "ياسين", "مريم"], "day", "الأطباق"))
add("rotation", "watering plants every 3 days, rotate: Sam, Leo", R(["Sam", "Leo"], "day", "watering plants"))

add("none", "مين عليه الدور يغسل؟", {"none": True})
add("none", "remind me friday 5pm to call Hala", {"none": True})
add("none", "we take turns but she never does hers", {"none": True})
add("none", "فكرني بالكوافير الأربع 3", {"none": True})
add("none", "the code is broken again lol", {"none": True})
add("none", "rakamo et3'ayar?", {"none": True})
add("none", "الدور الجاي عليا في الجمعية", {"none": True})
add("none", "ضيف بيض للقايمة", {"none": True})
add("none", "remind me at 8: 30 to leave", {"none": True})
add("none", "kol yom ba2a el dor 3ala meen fe el ghasil", {"none": True})

for c in out:
    print(json.dumps(c, ensure_ascii=False))
