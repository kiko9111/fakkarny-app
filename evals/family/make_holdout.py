# Unseen check for the core-loop fixes (2026-11-28): written AFTER the engine was tuned on
# family.jsonl and BEFORE running anything on this file, with another household (other names,
# books and circles, e.g. a book named after the flat rather than "the house"). Synthetic too.
# Regenerate: python3 evals/family/make_holdout.py
import json, os
APP = {"circles": [{"name": "عيلة منصور", "kind": "family", "members": ["هاني", "ملك", "عمر"]},
                   {"name": "العيلة الكبيرة", "kind": "family", "members": ["سلوى", "مجدي"]},
                   {"name": "صحاب الشغل", "kind": "friends", "members": ["Nour", "Amr"]}],
       "sections": [{"name": "مصاريف الشقة", "kind": "expense", "circle": "عيلة منصور"},
                    {"name": "علاج بابا", "kind": "expense", "circle": "العيلة الكبيرة"},
                    {"name": "أكل", "kind": "expense"}, {"name": "مواصلات", "kind": "expense"}, {"name": "مرتب", "kind": "income"}],
       "trackers": []}
ID = lambda n: f"{n:08x}-0000-4000-8000-{n:012d}"
OPEN = [
    {"id": ID(11), "type": "debt", "title": "مجدي عليه 800", "debt_person": "مجدي", "debt_amount": 800, "debt_direction": "owed_to_me"},
    {"id": ID(12), "type": "debt", "title": "عليا 250 لـأبو حسن", "debt_person": "أبو حسن", "debt_amount": 250, "debt_direction": "i_owe"},
    {"id": ID(13), "type": "debt", "title": "Nour owes me 300", "debt_person": "Nour", "debt_amount": 300, "debt_direction": "owed_to_me"},
    {"id": ID(14), "type": "debt", "title": "عليا 1000 لـسلوى", "debt_person": "سلوى", "debt_amount": 1000, "debt_direction": "i_owe"},
]
P = {"hany": ["هاني", "hany", "hani"], "malak": ["ملك", "malak"], "omar": ["عمر", "omar"], "salwa": ["سلوى", "سلوي", "salwa"],
     "magdy": ["مجدي", "magdy", "magdi"], "nour": ["nour", "نور"], "amr": ["amr", "عمرو"], "abuhassan": ["أبو حسن", "ابو حسن", "abu hassan", "abo hassan"]}
cases = []
def c(area, cid, msg, script, acts=(), ask=None):
    e = {"script": script, "items": [], "acts": list(acts)}
    if ask: e["ask"] = ask
    cases.append({"id": f"famh-{area}-{cid}", "area": area, "source": "synthetic", "app": APP, "open_items": OPEN, "message": msg, "expect": e})
def T(due=None, date=None): return {**({"due": due} if due else {}), **({"due_date": date} if date else {})}
def OWED(p, a, due=None, date=None): return {"act": "debt_owed_to_me", "person_any": p, "amount": a, **T(due, date)}
def IOWE(p, a, due=None, date=None): return {"act": "debt_i_owe", "person_any": p, "amount": a, **T(due, date)}
def SETTLE(p): return {"act": "settle", "person_any": p}
def ASSIGN(p, w, due=None, date=None): return {"act": "assign", "person_any": p, "what_any": w, **T(due, date)}
def REMIND(p, due=None, date=None): return {"act": "remind", "person_any": p, **T(due, date)}
def BOOK(a, b): return {"act": "money", "amount": a, "person_any": b}
def SPLIT(a, people=None, circle=None): return {"act": "split", "amount": a, **({"people_all": people} if people else {}), **({"person_any": circle} if circle else {})}
FLAT = ["مصاريف الشقة"]; DAD = ["علاج بابا"]

c("owed", "ar-omar-150", "عمر خد مني ١٥٠ للمواصلات", "arabic", [OWED(P["omar"], 150)])
c("owed", "fr-malak-200", "malak 5adet meny 200 lel dars", "franco", [OWED(P["malak"], 200)])
c("owed", "en-amr-500", "Amr borrowed 500 till payday", "english", [OWED(P["amr"], 500)])
c("owed", "ar-salwa-3aleha", "سلوى عليها ٤٠٠ من حق الأكل", "arabic", [OWED(P["salwa"], 400)])
c("owed", "fr-magdy-3aleh", "magdy 3aleh 1200 tany", "franco", [OWED(P["magdy"], 1200)])
c("owed", "ar-neighbour-abu-samir", "أبو سمير جارنا خد ٣٠٠ وهيرجعهم الأحد", "arabic", [OWED(["أبو سمير", "ابو سمير"], 300, date="2026-11-22")])
c("owed", "en-lent-nour", "i lent Nour 750 for her rent", "english", [OWED(P["nour"], 750)])
c("owed", "fr-salaft-hany", "salaft hany 2000 lel 3arabeya", "franco", [OWED(P["hany"], 2000)])
c("owed", "ar-daftar-amr", "سجل على عمرو ٦٠٠", "arabic", [OWED(P["amr"], 600)])
c("owed", "en-nour-still", "Nour also owes me 120 for the cab", "english", [OWED(P["nour"], 120)])
c("owed", "ar-cousin-heba", "هبة بنت عمي استلفت ٥٠٠", "arabic", [OWED(["هبة", "هبه", "heba"], 500)])
c("owed", "fr-omar-50-bokra", "omar 5ad 50 w hayrag3hom bokra", "franco", [OWED(P["omar"], 50, date="2026-11-20")])
c("owed", "ar-malak-madyona", "ملك مديونة ليا ب ٧٥", "arabic", [OWED(P["malak"], 75)])
c("owed", "en-hany-owes-eom", "Hany owes me 3000, he'll pay end of the month", "english", [OWED(P["hany"], 3000, date="2026-11-30")])
c("iowe", "ar-mestalfa-salwa", "أنا مستلفة من سلوى ٥٠٠", "arabic", [IOWE(P["salwa"], 500)])
c("iowe", "fr-3alaya-amr", "3alaya 300 l amr", "franco", [IOWE(P["amr"], 300)])
c("iowe", "en-owe-magdy", "I owe Magdy 450", "english", [IOWE(P["magdy"], 450)])
c("iowe", "ar-3alaya-abu-hassan", "عليا ١٠٠ لأبو حسن البقال", "arabic", [IOWE(P["abuhassan"], 100)])
c("iowe", "fr-estalaft-nour", "estalaft men nour 600 embare7", "franco", [IOWE(P["nour"], 600)])
c("iowe", "ar-hany-leeh", "هاني ليه عندي ٢٥٠", "arabic", [IOWE(P["hany"], 250)])
c("iowe", "en-borrowed-salwa", "borrowed 800 from Salwa for the vet", "english", [IOWE(P["salwa"], 800)])
c("iowe", "ar-lazem-arga3-magdy", "لازم ارجع لمجدي ٣٥٠ قبل الخميس", "arabic", [IOWE(P["magdy"], 350, date=["2026-11-19", "2026-11-26"])])
c("iowe", "fr-madyoon-hany", "ana madyoon l hany b 1000", "franco", [IOWE(P["hany"], 1000)])
c("settle", "ar-magdy-rag3", "مجدي رجعلي الفلوس اخيرا", "arabic", [SETTLE(P["magdy"])])
c("settle", "fr-nour-dafa3et", "nour dafa3et el 300", "franco", [SETTLE(P["nour"])])
c("settle", "en-paid-abu-hassan", "paid Abu Hassan back today", "english", [SETTLE(P["abuhassan"])])
c("settle", "ar-edeet-abu-hassan", "اديت أبو حسن حقه", "arabic", [SETTLE(P["abuhassan"])])
c("settle", "fr-rag3t-salwa", "rag3t l salwa felous-ha", "franco", [SETTLE(P["salwa"])])
c("settle", "en-magdy-sent", "Magdy sent the money on instapay", "english", [SETTLE(P["magdy"])])
c("settle", "ar-saddedt-salwa", "خلاص سددت سلوى", "arabic", [SETTLE(P["salwa"])])
c("settle", "fr-magdy-7awel", "magdy 7awelly el felous", "franco", [SETTLE(P["magdy"])])
c("assign", "ar-omar-trash", "قول لعمر ينزل الزبالة قبل ما ينام", "arabic", [ASSIGN(P["omar"], ["زبال"])])
c("assign", "fr-malak-wageb-6", "2ol l malak t5alas el wageb el sa3a 6", "franco", [ASSIGN(P["malak"], ["wageb", "واجب"], due="2026-11-19T18:00")])
c("assign", "en-hany-gas-bill", "ask Hany to pay the gas bill on saturday", "english", [ASSIGN(P["hany"], ["gas"], date="2026-11-21")])
c("assign", "ar-hany-groceries", "خلي هاني يجيب طلبات البيت وهو جاي", "arabic", [ASSIGN(P["hany"], ["طلبات"])])
c("assign", "fr-omar-zaker-8", "5ali omar yzaker english el sa3a 8", "franco", [ASSIGN(P["omar"], ["english", "انجليزي"], due="2026-11-19T20:00")])
c("assign", "ar-magdy-dad-doctor", "اطلب من مجدي ياخد بابا للدكتور يوم التلات", "arabic", [ASSIGN(P["magdy"], ["دكتور", "بابا"], date="2026-11-24")])
c("assign", "en-salwa-dad-meds", "tell Salwa to buy dad's medicine tomorrow", "english", [ASSIGN(P["salwa"], ["medicine"], date="2026-11-20")])
c("assign", "ar-malak-room", "قولي لملك ترتب سريرها", "arabic", [ASSIGN(P["malak"], ["سرير"])])
c("assign", "en-omar-should", "Omar should clean his room tonight", "english", [ASSIGN(P["omar"], ["room"], date="2026-11-19")])
c("assign", "ar-want-hany", "عايزة هاني يصلح الحنفية بكرة", "arabic", [ASSIGN(P["hany"], ["حنفي"], date="2026-11-20")])
c("assign", "fr-amr-slides", "2ol l amr yeb3at el slides abl el etnen", "franco", [ASSIGN(P["amr"], ["slides"], date="2026-11-23")])
c("assign", "en-nour-needs", "Nour needs to book the restaurant for friday 8pm", "english", [ASSIGN(P["nour"], ["restaurant"], due="2026-11-20T20:00")])
c("assign", "ar-two-kids", "خلي عمر وملك يغسلوا المواعين", "arabic", [ASSIGN(P["omar"], ["مواعين"]), ASSIGN(P["malak"], ["مواعين"])])
c("assign", "ar-salwa-3aleha-cake", "سلوى عليها تعمل الأكل يوم الجمعة", "arabic", [ASSIGN(P["salwa"], ["الأكل", "الاكل", "تعمل"], date="2026-11-20")])
c("remind", "ar-chase-magdy", "فكرني اكلم مجدي على الفلوس بكرة", "arabic", [REMIND(P["magdy"], date="2026-11-20")])
c("remind", "en-ask-amr", "remind me on monday to ask Amr about the 600", "english", [REMIND(P["amr"], date="2026-11-23")])
c("remind", "fr-salwa-8", "fakarny el sa3a 8 akalem salwa", "franco", [REMIND(P["salwa"], due="2026-11-19T20:00")])
c("remind", "ar-omar-check-2h", "نبهني بعد ساعتين أتأكد إن عمر رجع من الدرس", "arabic", [REMIND(P["omar"], due="2026-11-19T12:00")])
c("remind", "en-collect-nour-fri", "remind me friday to collect the money from Nour", "english", [REMIND(P["nour"], date="2026-11-20")])
c("remind", "fr-hany-1st", "fakarny awel el shahr adfa3 l abu hassan", "franco", [REMIND(P["abuhassan"], date="2026-12-01")])
c("book", "ar-flat-electric", "دفعت ٩٠٠ كهربا الشقة، حطها في مصاريف الشقة", "arabic", [BOOK(900, FLAT)])
c("book", "fr-dad-meds", "sagel 1500 dawa baba f 3elag baba", "franco", [BOOK(1500, DAD)])
c("book", "en-dad-tests", "paid 600 for dad's tests, put it in dad's treatment", "english", [BOOK(600, DAD)])
c("book", "ar-flat-net", "سجلي ٣٥٠ النت على مصاريف الشقة", "arabic", [BOOK(350, FLAT)])
c("book", "en-flat-rent", "add 8000 rent to the flat expenses", "english", [BOOK(8000, FLAT)])
c("book", "ar-dad-physio", "علاج بابا ٢٠٠٠ جلسات علاج طبيعي", "arabic", [BOOK(2000, DAD)])
c("book", "fr-sha2a-gas", "zawed 200 ghaz 3ala masareef el sha2a", "franco", [BOOK(200, FLAT)])
c("book", "ar-dad-nurse", "صرفت ٣٠٠٠ ممرضة لبابا، اكتبها في علاج بابا", "arabic", [BOOK(3000, DAD)])
c("split", "ar-big-family-1200", "قسم ١٢٠٠ على العيلة الكبيرة", "arabic", [SPLIT(1200, circle=["العيلة الكبيرة"])])
c("split", "en-split-nour-amr", "split 900 with Nour and Amr", "english", [SPLIT(900, people=["nour", "amr"])])
c("split", "fr-shoghl-600", "2assem 600 3ala sa7ab el shoghl", "franco", [SPLIT(600, circle=["صحاب الشغل"])])
c("split", "ar-hany-500", "نقسم ٥٠٠ انا وهاني", "arabic", [SPLIT(500, people=["هاني"])])
c("split", "en-1800-salwa-magdy", "dinner was 1800, split it with Salwa and Magdy", "english", [SPLIT(1800, people=["salwa", "magdy"])])
c("ask", "ar-omar-felous", "عمر خد مني فلوس", "arabic", ask="amount")
c("ask", "en-amr-some", "Amr owes me some money", "english", ask="amount")
c("ask", "ar-unknown-wael", "قول لوائل يجيب الكراسي", "arabic", ask="person")
c("ask", "fr-unknown-sameh", "2ol l sameh yegy bokra", "franco", ask="person")
c("ask", "en-split-amount", "split the bill with Hany", "english", ask="amount")
c("ask", "ar-3alaya-salwa", "عليا فلوس لسلوى", "arabic", ask="amount")
c("ask", "fr-magdy-felous", "magdy 3aleh felous", "franco", ask="amount")
c("none", "ar-magdy-always", "مجدي دايما بيتأخر في الفلوس", "arabic")
c("none", "en-how-much-nour", "how much does Nour owe me?", "english")
c("none", "fr-did-magdy-pay", "howa magdy dafa3 wala la2?", "franco")
c("none", "ar-gift-mom", "اديت ماما ٥٠٠ هدية عيد الأم", "arabic")
c("none", "en-amr-car", "remember when Amr borrowed my bike haha", "english")
c("none", "ar-omar-did", "عمر نزل الزبالة خلاص", "arabic")
c("none", "fr-bored", "zah2ana awy enaharda", "franco")
c("none", "ar-thanks", "تسلم يا زكي", "arabic")
c("none", "en-thinking", "maybe I'll ask Hany to do the shopping next month", "english")
c("none", "ar-who-owes", "مين عليه فلوس؟", "arabic")

assert len({x["id"] for x in cases}) == len(cases)
here = os.path.dirname(os.path.abspath(__file__))
os.makedirs(os.path.join(here, "..", "family-holdout"), exist_ok=True)
with open(os.path.join(here, "..", "family-holdout", "family-holdout.jsonl"), "w", encoding="utf-8") as f:
    for x in cases: f.write(json.dumps(x, ensure_ascii=False) + "\n")
print(len(cases), "cases")
