"""Builds evals/flex2/flex2.jsonl: step 2 of "every feature fully flexible" (2026-11-28): details on any
plan (a number, an address, a link, a code, a size, "label: value") and chores that rotate between people
("الغسيل بالدور بين سارة وعمر كل يوم"), plus look-alikes that must make neither. Written before the code.
Now = Thu 2026-11-19 10:00 Cairo. Run: python3 make.py > flex2.jsonl"""
import json

NOW = "2026-11-19T10:00"
out = []
def add(area, msg, expect, open_items=None):
    c = {"id": f"flex2-{area}-{len([x for x in out if x['area']==area])+1}", "area": area, "message": msg, "now": NOW, "expect": expect}
    if open_items: c["open_items"] = open_items
    out.append(c)

D = lambda *pairs: {"details": [{"key": k, "value": v} for k, v in pairs]}
R = lambda people, freq=None, title=None, days=None: {"rotation": {"people": people, **({"freq": freq} if freq else {}), **({"title": title} if title else {}), **({"days": days} if days else {})}}
dentist = {"id": "00000001-0000-4000-8000-000000000001", "type": "reminder", "title": "دكتور السنان"}
meeting = {"id": "00000002-0000-4000-8000-000000000002", "type": "reminder", "title": "meeting with Hany"}
party = {"id": "00000003-0000-4000-8000-000000000003", "type": "task", "title": "عيد ميلاد ليلى"}

# ---- details on what the turn makes
add("details", "فكرني بالدكتور بكرة الساعة 5، رقم الحجز: 4521", D(("code", "4521")))
add("details", "فكرني بميعاد العيادة السبت 6، العنوان: 12 شارع جامعة الدول", D(("address", "12 شارع جامعة الدول")))
add("details", "remind me about the interview monday 10am, link: https://meet.google.com/abc-defg-hij", D(("link", "https://meet.google.com/abc-defg-hij")))
add("details", "فكرني اكلم السباك بكرة 11 رقمه 01012345678", D(("phone", "01012345678")))
add("details", "remind me to call the plumber tomorrow at 9, his number is 01122334455", D(("phone", "01122334455")))
add("details", "fakarny bokra el sa3a 4 a3mel el ta7lil, el code 7788", D(("code", "7788")))
add("details", "فكرني اشتري جزمة لعمر الخميس، مقاسه 34", D(("size", "34")))
add("details", "remind me to buy school shoes for Ali on Saturday, size 36", D(("size", "36")))
add("details", "فكرني بالفرح يوم الجمعة 8 بالليل، المكان: قاعة الماسة", D(("address", "قاعة الماسة")))
add("details", "remind me of the parents meeting thursday 6pm. room: 204", D(("room", "204")))
add("details", "فكرني اجدد الباسبور الأحد، رقم الطلب: A-55312", D(("code", "A-55312")))
add("details", "fakarny el sabt el sa3a 1 ma3ad el mekaneeky, rakamo 01234567890", D(("phone", "01234567890")))
add("details", "فكرني بالحجز بتاع الفندق الاتنين، رقم التأكيد 99812", D(("code", "99812")))
add("details", "remind me about the flight sunday 3pm, booking ref: XK7P2Q", D(("code", "XK7P2Q")))
add("details", "remind me to pick up the dry cleaning tomorrow at 6. ticket number 318", D(("code", "318")))
add("details", "فكرني بالدرس الخصوصي الأحد 5، اسم المدرس: أستاذ سامح", D(("teacher", "أستاذ سامح")))
add("details", "remind me to send the report friday 9am. note: use the new template", D(("note", "use the new template")))
add("details", "فكرني اروح البنك الاتنين 10، ملاحظة: خد البطاقة وصورة العقد", D(("note", "خد البطاقة وصورة العقد")))
add("details", "fakarny bokra 3 el dentist, el 3enwan: 5 sharei3 el thawra", D(("address", "5 sharei3 el thawra")))
add("details", "remind me of the zoom call wed 8pm https://zoom.us/j/123456789", D(("link", "https://zoom.us/j/123456789")))
add("details", "فكرني اكلم مدام نادية بكرة 12، تليفونها 01099887766", D(("phone", "01099887766")))
add("details", "remind me to buy a gift for Mona saturday, budget: 500", D(("budget", "500")))
add("details", "فكرني بعيد ميلاد ليلى يوم 3 ديسمبر، اللون المفضل: موف", D(("color", "موف")))
add("details", "remind me to renew the car license on the 10th of december, plate: ABC 1234", D(("plate", "ABC 1234")))
add("details", "فكرني اعمل تحليل دم بكرة 8 الصبح، صايم: آه", D(("fasting", "آه")))
add("details", "fakarny el 7ad el sa3a 7 el training, el mal3ab: nady el shams", D(("place", "nady el shams")))
add("details", "remind me to pay the electricity bill sunday, account number: 4400123", D(("code", "4400123")))
add("details", "فكرني بميعاد الدكتور الخميس 7، الدكتور: د. هالة، الدور التالت", D(("doctor", "د. هالة"), ("note", "الدور التالت")))
add("details", "remind me about the school play friday 4pm, wear: white shirt, bring: water", D(("wear", "white shirt"), ("bring", "water")))
add("details", "فكرني بالاجتماع بكرة 10، الباسورد: 8843", D(("password", "8843")))

# ---- details added to a plan already open
add("details_add", "ضيف على دكتور السنان: رقم الحجز 7781", D(("code", "7781")), [dentist])
add("details_add", "add to the meeting with Hany: link https://meet.google.com/xyz-abcd-efg", D(("link", "https://meet.google.com/xyz-abcd-efg")), [meeting])
add("details_add", "ضيف لعيد ميلاد ليلى: التورتة من لابوار", D(("note", "التورتة من لابوار")), [party])
add("details_add", "dif 3ala dentist el sennan: el 3enwan 9 sharei3 el nil", D(("address", "9 sharei3 el nil")), [dentist])
add("details_add", "for the meeting with Hany, room: B12", D(("room", "B12")), [meeting])
add("details_add", "اكتب في دكتور السنان: رقم العيادة 0223456789", D(("phone", "0223456789")), [dentist])
add("details_add", "add a note to meeting with Hany: bring the contract", D(("note", "bring the contract")), [meeting])
add("details_add", "ضيف ملاحظة على عيد ميلاد ليلى: هي بتحب الشوكولاتة", D(("note", "هي بتحب الشوكولاتة")), [party])

# ---- rotation
add("rotation", "الغسيل بالدور بين سارة وعمر ومريم كل يوم", R(["سارة", "عمر", "مريم"], "day", "الغسيل"))
add("rotation", "رمي الزبالة كل يوم على الدور: يوسف، ليلى", R(["يوسف", "ليلى"], "day", "الزبالة"))
add("rotation", "dishes every day, take turns between Omar and Sara", R(["Omar", "Sara"], "day", "dishes"))
add("rotation", "Ali and Mona take turns walking the dog every evening", R(["Ali", "Mona"], "day", "walking the dog"))
add("rotation", "el ma3ala2 bel dor ben ahmed w karim kol yom", R(["ahmed", "karim"], "day"))
add("rotation", "تنضيف الحمام كل أسبوع بالدور بين البنات: نور وسلمى", R(["نور", "سلمى"], "week", "تنضيف الحمام"))
add("rotation", "rotate cleaning the kitchen weekly between Nour, Hana and Laila", R(["Nour", "Hana", "Laila"], "week", "cleaning the kitchen"))
add("rotation", "توصيل الولاد للتمرين بالتناوب بيني وبين أحمد كل سبت", R(["أنا", "أحمد"], "week", "توصيل الولاد للتمرين", [6]))
add("rotation", "me and my sister take turns visiting grandma every friday", R(["me", "sister"], "week", "visiting grandma", [5]))
add("rotation", "كل واحد يوم: سارة، عمر، مريم يغسلوا المواعين", R(["سارة", "عمر", "مريم"], "day", "المواعين"))
add("rotation", "el ghasil 3ala el dor: mariam, yassin, adam kol yom", R(["mariam", "yassin", "adam"], "day"))
add("rotation", "شراء العيش كل يوم الصبح بالدور بين حسن وعلي", R(["حسن", "علي"], "day", "العيش"))
add("rotation", "who cooks? take turns: Dad, Mom, Ziad, every day", R(["Dad", "Mom", "Ziad"], "day"))
add("rotation", "ري الزرع كل يومين بالدور بين ملك ويوسف", R(["ملك", "يوسف"], "day", "ري الزرع"))
add("rotation", "taking out the trash: rotate between Adam and Lina every monday and thursday", R(["Adam", "Lina"], "week", "trash", [1, 4]))
add("rotation", "مين يجيب الولاد من المدرسة؟ بالدور بيني وبين منى كل يوم", R(["أنا", "منى"], "day", "الولاد من المدرسة"))
add("rotation", "fasl el hdoom bel dor ben salma w nour kol 2 ayam", R(["salma", "nour"], "day"))
add("rotation", "ترتيب الأوضة على الدور بين التوأم أدهم وآسر كل يوم", R(["أدهم", "آسر"], "day", "ترتيب الأوضة"))
add("rotation", "hosting the family lunch rotates monthly between Ahmed, Rana and Tarek", R(["Ahmed", "Rana", "Tarek"], "month", "family lunch"))
add("rotation", "العزومة كل شهر عند حد فينا بالدور: خالد، هبة، طارق", R(["خالد", "هبة", "طارق"], "month", "العزومة"))
add("rotation", "feeding the cat, turns between Jana and Malak, every day", R(["Jana", "Malak"], "day", "feeding the cat"))
add("rotation", "مسح السلم كل جمعة بالدور: شقة 3، شقة 4، شقة 5", R(["شقة 3", "شقة 4", "شقة 5"], "week", "مسح السلم", [5]))

# ---- look-alikes: no detail, no rotation
add("none", "فكرني بالدكتور بكرة الساعة 5", {"none": True})
add("none", "remind me to call mom at 9", {"none": True})
add("none", "سارة وعمر اتخانقوا تاني على الدور", {"none": True})
add("none", "it's my turn to host this time", {"none": True})
add("none", "الدور على مين في الجمعية؟", {"none": True})
add("none", "remind me tomorrow at 10:30", {"none": True})
add("none", "فكرني اشتري لبن وعيش وبيض", {"none": True})
add("none", "we took turns driving to Alex, so tired", {"none": True})
add("none", "سلفت أحمد 500", {"none": True})
add("none", "fakarny bokra 8 a3mel el homework", {"none": True})
add("none", "دفعت 300 بنزين", {"none": True})
add("none", "remind me about the dentist at 5: don't forget", {"none": True})
add("none", "who's turn is it to cook tonight?", {"none": True})
add("none", "بالدور يا جماعة متزوقوش", {"none": True})

for c in out:
    print(json.dumps(c, ensure_ascii=False))
