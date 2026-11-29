import type { SameKeys } from "./shape";

// Layout rebuild: the chat's "+" and what it starts (owner: the chat area). Reached as t.lay.chat.<key>. Same keys in both languages.
const ar = {
  /** The "+" beside the composer: its spoken label and the sheet's title. */
  plus: "ابدأ حاجة",
  remind: "فكّرني",
  list: "ضيف للقايمة",
  ask: "اطلب من حد",
  homework: "واجب من المدرسة",
  medicine: "مواعيد دوا",
  split: "قسّم حساب",
  receipt: "صوّر فاتورة",
  /** A message from WhatsApp: the "+" row, the paste screen, and the label on a forwarded bubble. */
  forward: "رسالة من واتساب",
  forwardTitle: "رسالة من واتساب",
  forwardHint: "الصق الرسالة هنا",
  forwardSend: "ابعتها لزكي",
  forwarded: "رسالة متحوّلة",
  forwardEmpty: "مفيش كلام في الرسالة",
  forwardOther: "زكي بيقرا الكلام وصور الفواتير بس",
  /** The second step, when more than one circle fits. */
  whichCircle: "أنهي دايرة؟",
  /** The one line under the header while something is due; it opens Today. */
  dueNeeds: "{n} مستنيك",
  dueDose: "جرعة {time}",
  /** Labels over what Zaki sends by himself, by what it is. */
  kindNews: "أخبار اليوم",
  kindWeek: "أسبوعك",
  kindMemory: "فاكر؟",
  /** What "Remind me" writes in the composer; she finishes the sentence. Keep the space at the end. */
  remindStarter: "فكّرني ",
  /** Old quick replies that the "+" now starts: not shown as chips any more. */
  inPlus: ["فكّرني بحاجة"],
  /** The "say it stronger" tip under Zaki's reply (chat/coach.ts): title, button, and why, by kind. */
  coachTitle: "أقوى لو قلت:",
  coachUse: "استخدمها",
  coachWhy: {
    time: "زكي يسجلها على طول من غير ما يسألك",
    repeat: "تقولها مرة، وزكي يفكّرك كل مرة",
    place: "زكي يفكّرك أول ما توصل",
    payback: "زكي يتابع الفلوس بدالك",
    amount: "زكي يسجّل المبلغ ويتابعه",
    section: "تتحسب في القسم والميزانية",
    deadline: "زكي يفكّره في ميعاده ويقولك لما يخلص",
  },
};

const en: SameKeys<typeof ar> = {
  plus: "Start something",
  remind: "Remind me",
  list: "Add to a list",
  ask: "Ask someone",
  homework: "Homework from school",
  medicine: "Medicine times",
  split: "Split a bill",
  receipt: "Scan a receipt",
  forward: "From WhatsApp",
  forwardTitle: "From WhatsApp",
  forwardHint: "Paste the message here",
  forwardSend: "Send to Zaki",
  forwarded: "Forwarded",
  forwardEmpty: "There are no words in it",
  forwardOther: "Zaki reads words and receipt photos only",
  whichCircle: "Which circle?",
  dueNeeds: "{n} need you",
  dueDose: "dose {time}",
  kindNews: "Daily news",
  kindWeek: "Your week",
  kindMemory: "Remember?",
  remindStarter: "Remind me to ",
  inPlus: ["Remind me of something"],
  coachTitle: "Even better:",
  coachUse: "Use it",
  coachWhy: {
    time: "Zaki saves it at once, no questions",
    repeat: "Say it once, Zaki reminds you every time",
    place: "Zaki reminds you the moment you arrive",
    payback: "Zaki follows up on the money for you",
    amount: "Zaki records the amount and follows up",
    section: "It counts in that section and its budget",
    deadline: "Zaki reminds them on time and tells you when done",
  },
};

export const strings = { "ar-EG": ar, en } as const;
