import { Languages } from "lucide-react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { cx } from "@/lib/format";

// The admin panel speaks English or Arabic. English text is the key, so a
// string that has no Arabic yet simply shows in English instead of breaking.

export type Lang = "en" | "ar";
type Vars = Record<string, string | number>;

const firstLang = (): Lang => (typeof navigator !== "undefined" && /^ar\b/i.test(navigator.language || "") ? "ar" : "en");

/** The chosen language, remembered on this device. */
export const useAdminLang = create<{ lang: Lang; setLang: (lang: Lang) => void }>()(
  persist((set) => ({ lang: firstLang(), setLang: (lang) => set({ lang }) }), { name: "sima-admin-lang" }),
);

// In Arabic, names and numbers dropped into a sentence are isolated (FSI … PDI)
// so an English product name or an order number never scrambles the line.
const fill = (text: string, vars: Vars | undefined, lang: Lang) =>
  vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? (lang === "ar" ? `\u2068${vars[k]}\u2069` : String(vars[k])) : m)) : text;

/** Translate outside React (toasts, confirm boxes). Uses the current language. */
export function tr(text: string, vars?: Vars, lang: Lang = useAdminLang.getState().lang): string {
  return fill(lang === "ar" ? AR[text] ?? text : text, vars, lang);
}

const arPlural = new Intl.PluralRules("ar");
const FORM = { one: 0, two: 1, few: 2, many: 3, other: 4, zero: 2 } as const;

/** "{n} orders" with the right Arabic form for 1, 2, 3–10, 11–99 and 100+. */
function trn(count: number, one: string, other: string, vars: Vars | undefined, lang: Lang): string {
  const all = { n: count, ...vars };
  if (lang === "ar" && AR_N[other]) return fill(AR_N[other][FORM[arPlural.select(count) as keyof typeof FORM]], all, lang);
  return fill(lang === "ar" ? AR[other] ?? other : count === 1 ? one : other, all, lang);
}

const LOCALE: Record<Lang, string> = { en: "en-GB", ar: "ar-PS-u-nu-latn" };

export interface T {
  (text: string, vars?: Vars): string;
  n: (count: number, one: string, other: string, vars?: Vars) => string;
  date: (iso: string) => string;
  dateTime: (iso: string) => string;
  lang: Lang;
  rtl: boolean;
}

function makeT(lang: Lang): T {
  const t = ((text: string, vars?: Vars) => tr(text, vars, lang)) as T;
  t.n = (count, one, other, vars) => trn(count, one, other, vars, lang);
  t.date = (iso) => new Date(iso).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" });
  t.dateTime = (iso) => new Date(iso).toLocaleString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  t.lang = lang;
  t.rtl = lang === "ar";
  return t;
}
const T_BY_LANG: Record<Lang, T> = { en: makeT("en"), ar: makeT("ar") };

/** t("Save") in the admin's language, plus t.n, t.date, t.dateTime and t.rtl. */
export const useT = (): T => T_BY_LANG[useAdminLang((s) => s.lang)];

/** Button that flips the admin between English and Arabic. */
export function LangSwitch({ className }: { className?: string }) {
  const lang = useAdminLang((s) => s.lang);
  const setLang = useAdminLang((s) => s.setLang);
  const next: Lang = lang === "ar" ? "en" : "ar";
  return (
    <button type="button" onClick={() => setLang(next)} lang={next} title={tr("Change language", undefined, lang)}
      className={cx("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition", className)}>
      <Languages size={14} className="shrink-0" />{next === "ar" ? "العربية" : "English"}
    </button>
  );
}

// ── Arabic ──

const AR: Record<string, string> = {
  // Menu and frame
  "Admin": "الإدارة",
  "Dashboard": "لوحة التحكم",
  "Orders": "الطلبات",
  "Products": "المنتجات",
  "Categories and brands": "الأقسام والماركات",
  "Offers and codes": "العروض والأكواد",
  "Customers and reviews": "الزبائن والتقييمات",
  "Home page": "الصفحة الرئيسية",
  "Store settings": "إعدادات المتجر",
  "View store": "عرض المتجر",
  "Sign out": "تسجيل الخروج",
  "Change language": "تغيير اللغة",
  "This area is for store admins": "هذه الصفحة لمديري المتجر فقط",
  "Back to the store": "العودة إلى المتجر",
  "Page not found. Pick a page from the menu.": "الصفحة غير موجودة. اختر صفحة من القائمة.",
  "Close": "إغلاق",

  // Sign in
  "Email": "البريد الإلكتروني",
  "Password": "كلمة المرور",
  "Sign in": "تسجيل الدخول",
  "Welcome back, {name}": "أهلًا بعودتك يا {name}",
  "Admin sign in": "دخول الإدارة",
  "Create account": "إنشاء حساب",
  "Create my account": "إنشاء حسابي",
  "Full name": "الاسم الكامل",
  "Phone number": "رقم الهاتف",
  "Your account is ready": "حسابك جاهز",

  // Shared pieces
  "Saved": "تم الحفظ",
  "Updated": "تم التحديث",
  "Photo": "صورة",
  "Upload {label}": "رفع {label}",
  "Remove photo": "حذف الصورة",
  "Add line": "إضافة سطر",
  "Move up": "تحريك للأعلى",
  "Move down": "تحريك للأسفل",
  "Remove": "حذف",
  "Edit": "تعديل",
  "Delete": "حذف",
  "Cancel": "إلغاء",
  "All": "الكل",
  "None": "بدون",
  "Nothing here yet.": "لا يوجد شيء هنا بعد.",
  "Delete {what}? This can't be undone.": "هل تريد حذف {what}؟ لا يمكن التراجع عن ذلك.",
  "\"{name}\"": "«{name}»",
  "Changes saved. They are live on the store now.": "تم حفظ التغييرات، وهي ظاهرة في المتجر الآن.",
  "You have unsaved changes": "لديك تغييرات غير محفوظة",
  "Discard": "تجاهل",
  "Save changes": "حفظ التغييرات",
  "Show on the store": "إظهار في المتجر",
  "Hidden": "مخفي",
  "Name": "الاسم",
  "Title": "العنوان",
  "Headline": "العنوان",
  "Text": "النص",
  "Small text": "نص صغير",
  "Button text": "نص الزر",
  "Button opens": "الزر يفتح",
  "Colour": "اللون",
  "Photo (optional)": "صورة (اختياري)",
  "Status": "الحالة",
  "Price": "السعر",
  "Stock": "المخزون",
  "Phone": "الهاتف",
  "Sold out": "نفدت الكمية",
  "{n} left": "متبقٍّ: {n}",
  "Free": "مجاني",

  // Order statuses
  "Received": "جديد",
  "Confirmed": "مؤكد",
  "On the way": "في الطريق",
  "Delivered": "تم التوصيل",
  "Cancelled": "ملغي",

  // Dashboard
  "How the store is doing right now.": "نظرة سريعة على أداء المتجر الآن.",
  "Today": "اليوم",
  "Last 7 days": "آخر 7 أيام",
  "Last 30 days": "آخر 30 يومًا",
  "Sales, last 14 days": "المبيعات، آخر 14 يومًا",
  "Daily sales for the last 14 days": "المبيعات اليومية لآخر 14 يومًا",
  "Best sellers, last 30 days": "الأكثر مبيعًا، آخر 30 يومًا",
  "{n} sold": "بيع منه {n}",
  "Your best sellers will appear after the first orders.": "ستظهر المنتجات الأكثر مبيعًا هنا بعد أول الطلبات.",
  "Latest orders": "أحدث الطلبات",
  "All orders": "كل الطلبات",
  "No orders yet. They will show up here the moment someone checks out.": "لا توجد طلبات بعد. ستظهر هنا فور إتمام أي زبون لطلبه.",
  "Running low": "على وشك النفاد",
  "Shades at or below your low-stock number.": "الألوان التي وصل مخزونها إلى الحد الأدنى الذي حددته أو أقل.",
  "Everything is well stocked.": "المخزون جيد في كل المنتجات.",
  "Products on the store": "المنتجات في المتجر",
  "Customer accounts": "حسابات الزبائن",

  // Orders
  "Click an order to see it and change its status.": "اضغط على أي طلب لعرضه وتغيير حالته.",
  "Order number, name or phone": "رقم الطلب أو الاسم أو الهاتف",
  "Search orders": "البحث في الطلبات",
  "Order": "الطلب",
  "Customer": "الزبون",
  "Area": "المنطقة",
  "Items": "القطع",
  "Total": "المجموع",
  "Placed": "التاريخ",
  "Order {number}": "الطلب {number}",
  "Hi {name}, this is {store} about your order {number}.": "مرحبًا {name}، معك {store} بخصوص طلبك رقم {number}.",
  "Order marked as {status}": "تم تغيير حالة الطلب إلى: {status}",
  "Cancelling puts the items back in stock automatically.": "عند الإلغاء ترجع القطع إلى المخزون تلقائيًا.",
  "Customer note: \"{note}\"": "ملاحظة الزبون: «{note}»",
  "WhatsApp": "واتساب",
  "Call": "اتصال",
  "Print": "طباعة",
  "Subtotal": "المجموع الفرعي",
  "Bundle discount": "خصم الكمية",
  "Code {code}": "كود {code}",
  "Delivery": "التوصيل",
  "Free gift to pack": "هدية مجانية تُغلَّف مع الطلب",
  "To collect in cash": "المبلغ المطلوب تحصيله نقدًا",
  "Private note (only admins see this)": "ملاحظة خاصة (يراها المديرون فقط)",
  "Note saved": "تم حفظ الملاحظة",
  "Save note": "حفظ الملاحظة",
  "Placed {date}": "تاريخ الطلب: {date}",

  // Products
  "Click the pencil to edit.": "اضغط على القلم للتعديل.",
  "Add product": "إضافة منتج",
  "Search products": "ابحث عن منتج",
  "Product": "المنتج",
  "On store": "ظاهر",
  "Bestseller": "الأكثر مبيعًا",
  "New": "جديد",
  "Deal": "عرض",
  "Product deleted": "تم حذف المنتج",
  "Edit product": "تعديل المنتج",
  "Give the product a name.": "اكتب اسم المنتج.",
  "Set a price above zero.": "حدد سعرًا أكبر من صفر.",
  "Every shade needs a name.": "كل لون يحتاج إلى اسم.",
  "Product saved": "تم حفظ المنتج",
  "Product added": "تمت إضافة المنتج",
  "Product name": "اسم المنتج",
  "Brand": "الماركة",
  "No brand": "بدون ماركة",
  "Category": "القسم",
  "No category": "بدون قسم",
  "Sale price": "سعر التخفيض",
  "Leave empty when not on sale.": "اتركه فارغًا إذا لم يكن المنتج مخفّضًا.",
  "Photos": "الصور",
  "Main": "الرئيسية",
  "Make main": "اجعلها الرئيسية",
  "Add photos": "إضافة صور",
  "No photo yet? The store shows this illustration instead, in the shade colour:": "لا توجد صورة بعد؟ سيعرض المتجر هذا الرسم بدلًا منها، بلون المنتج:",
  "Illustration {kind}": "رسم {kind}",
  "lipstick": "أحمر شفاه",
  "gloss": "ملمّع شفاه",
  "liner": "محدد",
  "mascara": "ماسكارا",
  "palette": "باليت",
  "foundation": "كريم أساس",
  "compact": "علبة بودرة",
  "polish": "طلاء أظافر",
  "brush": "فرشاة",
  "This product comes in shades": "هذا المنتج متوفر بعدة ألوان",
  "Turn off for products with a single version, like a brush.": "أوقفه للمنتجات التي لها نسخة واحدة فقط، مثل الفرشاة.",
  "Pieces in stock": "القطع المتوفرة",
  "Shade name": "اسم اللون",
  "Colour family": "عائلة اللون",
  "Shade colour": "اللون",
  "nude": "نود",
  "pink": "وردي",
  "red": "أحمر",
  "berry": "توتي",
  "coral": "مرجاني",
  "brown": "بني",
  "Remove shade": "حذف اللون",
  "Add shade": "إضافة لون",
  "The colour family powers the \"Find your shade\" picker on the home page.": "عائلة اللون تُستخدم في أداة «Find your shade» في الصفحة الرئيسية.",
  "Finish": "الملمس",
  "Shown as a small tag, for example Matte or Glossy.": "يظهر كوسم صغير، مثلًا Matte أو Glossy.",
  "Description": "الوصف",
  "How to use": "طريقة الاستخدام",
  "Ingredients": "المكونات",
  "Appears in the Bestsellers row.": "يظهر في صف Bestsellers.",
  "Gets a New tag and joins Just landed.": "يحصل على وسم New ويظهر في قسم «Just landed».",
  "Deal of the day": "عرض اليوم",
  "Shown in the deal banner. Set a sale price too.": "يظهر في شريط عرض اليوم. حدد سعر تخفيض أيضًا.",
  "Save product": "حفظ المنتج",

  // Categories and brands
  "These fill the menu, the home page tiles and the shop filters.": "تظهر في القائمة وفي مربعات الصفحة الرئيسية وفلاتر المتجر.",
  "Categories": "الأقسام",
  "Add category": "إضافة قسم",
  "the category \"{name}\"": "القسم «{name}»",
  "Category deleted": "تم حذف القسم",
  "Brands": "الماركات",
  "Add brand": "إضافة ماركة",
  "On home page": "في الصفحة الرئيسية",
  "the brand \"{name}\"": "الماركة «{name}»",
  "Brand deleted": "تم حذف الماركة",
  "Edit category": "تعديل القسم",
  "Tile colour": "لون المربع",
  "Colour {value}": "اللون {value}",
  "Custom colour": "لون مخصص",
  "Or an illustration": "أو رسم",
  "Position": "الترتيب",
  "Lower numbers come first.": "الأرقام الأصغر تظهر أولًا.",
  "Save category": "حفظ القسم",
  "Edit brand": "تعديل الماركة",
  "Logo (optional)": "الشعار (اختياري)",
  "Short description (optional)": "وصف قصير (اختياري)",
  "Show on home page": "إظهار في الصفحة الرئيسية",
  "Save brand": "حفظ الماركة",

  // Offers and codes
  "Everything here is designed to make bags bigger. Switch each one on or off.": "كل ما هنا مصمم لزيادة قيمة السلة. شغّل أو أوقف كل عرض كما تريد.",
  "Free delivery": "توصيل مجاني",
  "A progress bar in the bag pushes shoppers to reach it.": "شريط تقدّم في السلة يشجع الزبائن على الوصول إليه.",
  "Offer free delivery": "تفعيل التوصيل المجاني",
  "On orders over": "للطلبات فوق",
  "\"Buy any 3, save 10%\". Applied automatically in the bag.": "«اشترِ أي 3 ووفّر 10%». يُطبَّق تلقائيًا في السلة.",
  "Offer a bundle discount": "تفعيل خصم الكمية",
  "Items needed": "عدد القطع المطلوب",
  "Discount %": "نسبة الخصم %",
  "Free gift": "هدية مجانية",
  "You see it on the order so you remember to pack it.": "ستظهر لك على الطلب حتى لا تنسى تغليفها.",
  "Give a free gift": "تفعيل الهدية المجانية",
  "Gift name": "اسم الهدية",
  "Shows the banner with a countdown. Pick the products by switching on \"Deal\" in Products.": "يُظهر شريطًا مع عدّاد تنازلي. اختر المنتجات بتفعيل «عرض» في صفحة المنتجات.",
  "Show the deal banner": "إظهار شريط عرض اليوم",
  "Banner title": "عنوان الشريط",
  "Ends at": "ينتهي في",
  "The banner hides itself when time runs out. Leave empty for no countdown.": "يختفي الشريط تلقائيًا عند انتهاء الوقت. اتركه فارغًا لإلغاء العدّاد.",
  "Welcome offer": "عرض الترحيب",
  "A pop-up for first-time visitors: they leave a WhatsApp number or email and get a code.": "نافذة منبثقة للزوار الجدد: يتركون رقم واتساب أو بريدًا إلكترونيًا ويحصلون على كود خصم.",
  "Show the welcome pop-up": "إظهار نافذة الترحيب",
  "Code they receive": "الكود الذي يحصلون عليه",
  "Must match one of the discount codes below.": "يجب أن يطابق أحد أكواد الخصم بالأسفل.",
  "Choose a code": "اختر كودًا",
  "Low stock nudge": "تنبيه قرب النفاد",
  "Shows \"Only 2 left in this shade\" on the product page.": "يُظهر في صفحة المنتج عبارة مثل «Only 2 left in this shade».",
  "Show low stock on products": "إظهار قرب النفاد على المنتجات",
  "Show when stock is at or below": "أظهره عندما يصل المخزون إلى",
  "Discount codes": "أكواد الخصم",
  "New code": "كود جديد",
  "Code": "الكود",
  "Discount": "الخصم",
  "Minimum order": "الحد الأدنى للطلب",
  "Used": "مرات الاستخدام",
  "Expires": "ينتهي",
  "{n} of {max}": "{n} من {max}",
  "Never": "أبدًا",
  "Expired": "منتهي",
  "Active": "فعّال",
  "Off": "متوقف",
  "the code {code}": "الكود {code}",
  "Code deleted": "تم حذف الكود",
  "Code saved": "تم حفظ الكود",
  "Edit code": "تعديل الكود",
  "New discount code": "كود خصم جديد",
  "Letters and numbers, no spaces.": "حروف وأرقام بدون مسافات.",
  "Type": "النوع",
  "Percent off": "نسبة مئوية",
  "Fixed amount off": "مبلغ ثابت",
  "Percent": "النسبة",
  "Amount": "المبلغ",
  "0 for none.": "0 يعني بدون حد أدنى.",
  "Total uses allowed": "عدد مرات الاستخدام المسموح",
  "Empty for unlimited.": "اتركه فارغًا لعدد غير محدود.",
  "Empty for never.": "اتركه فارغًا ليبقى دائمًا.",
  "Code is active": "الكود فعّال",
  "Save code": "حفظ الكود",

  // Customers and reviews
  "Reviews": "التقييمات",
  "Messages": "الرسائل",
  "Customers": "الزبائن",
  "Subscribers": "المشتركون",
  "No reviews yet. New ones wait here for your approval before they appear on the store.": "لا توجد تقييمات بعد. التقييمات الجديدة تنتظر موافقتك هنا قبل أن تظهر في المتجر.",
  "On the store": "ظاهر في المتجر",
  "Waiting": "بانتظار الموافقة",
  "Review hidden": "تم إخفاء التقييم",
  "Review approved": "تمت الموافقة على التقييم",
  "Hide": "إخفاء",
  "Approve": "موافقة",
  "this review": "هذا التقييم",
  "Review deleted": "تم حذف التقييم",
  "No messages yet. Anything sent from the Contact page lands here.": "لا توجد رسائل بعد. كل ما يُرسل من صفحة التواصل يصل إلى هنا.",
  "Marked as unread": "تم تعليمها كغير مقروءة",
  "Marked as read": "تم تعليمها كمقروءة",
  "Mark as unread": "تعليم كغير مقروءة",
  "Mark as read": "تعليم كمقروءة",
  "this message": "هذه الرسالة",
  "Message deleted": "تم حذف الرسالة",
  "Spent": "إجمالي المشتريات",
  "Joined": "تاريخ التسجيل",
  "Can sign in": "يمكنه الدخول",
  "Always": "دائمًا",
  "Customer unblocked": "تم إلغاء حظر الزبون",
  "Customer blocked": "تم حظر الزبون",
  "People who asked for offers, from the welcome pop-up and the footer.": "أشخاص طلبوا وصول العروض إليهم، من نافذة الترحيب وأسفل الموقع.",
  "All contacts copied": "تم نسخ كل جهات الاتصال",
  "Copy all": "نسخ الكل",
  "WhatsApp or email": "واتساب أو بريد إلكتروني",
  "Came from": "المصدر",
  "Subscriber removed": "تم حذف المشترك",
  "welcome": "نافذة الترحيب",
  "footer": "أسفل الموقع",
  "site": "الموقع",
  "demo": "تجريبي",

  // Home page
  "Hot pink": "وردي فاقع",
  "Soft pink": "وردي فاتح",
  "Dark plum": "برقوقي غامق",
  "Gold": "ذهبي",
  "Change the words, colours and banners shoppers see first. Nothing goes live until you press Save.": "غيّر النصوص والألوان والبانرات التي يراها الزبائن أولًا. لن يظهر أي تغيير قبل أن تضغط حفظ.",
  "Top bar": "الشريط العلوي",
  "The thin pink strip at the very top. Messages rotate one by one.": "الشريط الوردي الرفيع أعلى الصفحة. تتبدّل الرسائل واحدة تلو الأخرى.",
  "Show the top bar": "إظهار الشريط العلوي",
  "Add message": "إضافة رسالة",
  "Main banner with the 3D lipstick": "البانر الرئيسي مع أحمر الشفاه ثلاثي الأبعاد",
  "Big headline": "العنوان الكبير",
  "Line under it": "السطر تحته",
  "For example /shop or /offers": "مثلًا /shop أو /offers",
  "Lipstick shades": "ألوان أحمر الشفاه",
  "The colours shoppers can try on the 3D lipstick. The first one is shown when the page opens.": "الألوان التي يجرّبها الزبائن على أحمر الشفاه ثلاثي الأبعاد. يظهر اللون الأول عند فتح الصفحة.",
  "Home page sections": "أقسام الصفحة الرئيسية",
  "\"Find your shade\" compact": "علبة البودرة «Find your shade»",
  "A powder compact opens; shoppers tap a colour and see matching products.": "تنفتح علبة بودرة، يضغط الزبون على لون فتظهر المنتجات المطابقة.",
  "Mascara close-up banner": "بانر الماسكارا",
  "The mascara opens and the wand comes out as people scroll.": "تنفتح الماسكارا وتخرج الفرشاة مع تمرير الصفحة.",
  "Moving strip above the footer": "الشريط المتحرك فوق أسفل الموقع",
  "Promo banners": "بانرات العروض",
  "The big blocks in the middle of the home page. Upload a photo, or leave it empty for an illustration.": "المربعات الكبيرة في منتصف الصفحة الرئيسية. ارفع صورة، أو اتركها فارغة ليظهر رسم.",
  "Add banner": "إضافة بانر",
  "Banner {n}": "بانر {n}",
  "Remove banner": "حذف البانر",
  "Opens": "يفتح",

  // Store settings
  "Delivery prices, your contact details, and the store policies.": "أسعار التوصيل وبيانات التواصل وسياسات المتجر.",
  "Delivery areas and prices": "مناطق وأسعار التوصيل",
  "Shoppers pick one of these at checkout.": "يختار الزبون واحدة منها عند إتمام الطلب.",
  "Add area": "إضافة منطقة",
  "Price ({currency})": "السعر ({currency})",
  "Delivery time": "مدة التوصيل",
  "Area name": "اسم المنطقة",
  "Remove area": "حذف المنطقة",
  "Let people order without an account": "السماح بالطلب بدون حساب",
  "Recommended. Fewer steps means more orders.": "يُنصح به. خطوات أقل تعني طلبات أكثر.",
  "Contact details": "بيانات التواصل",
  "Shown in the footer, the Contact page and the WhatsApp button. Empty fields stay hidden.": "تظهر في أسفل الموقع وصفحة التواصل وزر واتساب. الحقول الفارغة لا تظهر.",
  "WhatsApp number": "رقم واتساب",
  "With country code, for example 970590000000": "مع رمز الدولة، مثلًا 970590000000",
  "Opening hours": "ساعات العمل",
  "Address": "العنوان",
  "Instagram link": "رابط إنستغرام",
  "Facebook link": "رابط فيسبوك",
  "Store name": "اسم المتجر",
  "Currency symbol": "رمز العملة",
  "Google and link previews (SEO)": "جوجل ومعاينة الروابط (SEO)",
  "What people see when the store shows up on Google or when a link is shared on WhatsApp or Instagram.": "ما يراه الناس عندما يظهر المتجر في جوجل أو عند مشاركة رابطه على واتساب أو إنستغرام.",
  "Page title on Google": "عنوان الصفحة في جوجل",
  "Up to about 60 characters. Put the main search words first.": "حتى 60 حرفًا تقريبًا. ضع كلمات البحث الأهم أولًا.",
  "Search words": "كلمات البحث",
  "Words customers type into Google, separated by commas.": "الكلمات التي يكتبها الزبائن في جوجل، مفصولة بفواصل.",
  "Description under the title": "الوصف تحت العنوان",
  "One or two sentences, up to about 160 characters.": "جملة أو جملتان، حتى 160 حرفًا تقريبًا.",
  "Google Search Console code": "كود Google Search Console",
  "In Search Console choose \"HTML tag\" and paste only the code inside content=\"…\".": "في Search Console اختر «HTML tag» والصق فقط الكود الموجود داخل content=\"…\".",
  "Delivery policy": "سياسة التوصيل",
  "One point per line. Shown on the Delivery and exchange page.": "نقطة واحدة في كل سطر. تظهر في صفحة التوصيل والاستبدال.",
  "Add point": "إضافة نقطة",
  "Return and exchange policy": "سياسة الإرجاع والاستبدال",
  "Also shown on every product page.": "تظهر أيضًا في كل صفحة منتج.",
  "Note at the bottom": "ملاحظة في الأسفل",
  "Questions and answers": "الأسئلة والأجوبة",
  "Add question": "إضافة سؤال",
  "Question": "السؤال",
  "Answer": "الجواب",
  "Remove question": "حذف السؤال",
  "Privacy policy": "سياسة الخصوصية",
  "Terms": "الشروط والأحكام",

  // Messages from the server and the connection
  "A percentage can't be more than 100.": "لا يمكن أن تكون النسبة أكثر من 100.",
  "Admins only.": "للمديرين فقط.",
  "Choose at least one image.": "اختر صورة واحدة على الأقل.",
  "Not found.": "غير موجود.",
  "Only image files can be uploaded.": "يمكن رفع ملفات الصور فقط.",
  "Please check your details.": "يرجى التحقق من البيانات.",
  "Please sign in first.": "يرجى تسجيل الدخول أولًا.",
  "Request blocked.": "تم رفض الطلب.",
  "Something went wrong on our side. Please try again.": "حدث خطأ من جهتنا. يرجى المحاولة مرة أخرى.",
  "That already exists.": "هذا موجود مسبقًا.",
  "That image is too large (12 MB max).": "الصورة كبيرة جدًا (الحد الأقصى 12 ميغابايت).",
  "The request could not be read.": "تعذّرت قراءة الطلب.",
  "This code already exists.": "هذا الكود موجود مسبقًا.",
  "This is still in use and can't be removed yet.": "هذا العنصر ما زال مستخدمًا ولا يمكن حذفه الآن.",
  "Too many requests. Please slow down and try again in a minute.": "طلبات كثيرة. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.",
  "You can't block your own account.": "لا يمكنك حظر حسابك.",
  "No connection. Check your internet and try again.": "لا يوجد اتصال. تحقق من الإنترنت وحاول مرة أخرى.",
  "Something went wrong. Please try again.": "حدث خطأ. يرجى المحاولة مرة أخرى.",
  "Wrong email or password.": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "Too many attempts. Please wait a few minutes and try again.": "محاولات كثيرة. يرجى الانتظار بضع دقائق ثم المحاولة مرة أخرى.",
  "This account is blocked. Contact us for help.": "هذا الحساب محظور. تواصل معنا للمساعدة.",
};

/** Arabic counts: [1, 2, 3–10 (and 0), 11–99, 100+]. Keyed by the English plural. */
const AR_N: Record<string, [string, string, string, string, string]> = {
  "{n} orders": ["طلب واحد", "طلبان", "{n} طلبات", "{n} طلبًا", "{n} طلب"],
  "{n} products": ["منتج واحد", "منتجان", "{n} منتجات", "{n} منتجًا", "{n} منتج"],
  "{n} shades": ["لون واحد", "لونان", "{n} ألوان", "{n} لونًا", "{n} لون"],
  "new orders to confirm": ["طلب جديد بانتظار التأكيد", "طلبان جديدان بانتظار التأكيد", "طلبات جديدة بانتظار التأكيد", "طلبًا جديدًا بانتظار التأكيد", "طلب جديد بانتظار التأكيد"],
  "reviews waiting for approval": ["تقييم بانتظار الموافقة", "تقييمان بانتظار الموافقة", "تقييمات بانتظار الموافقة", "تقييمًا بانتظار الموافقة", "تقييم بانتظار الموافقة"],
  "unread messages": ["رسالة غير مقروءة", "رسالتان غير مقروءتين", "رسائل غير مقروءة", "رسالةً غير مقروءة", "رسالة غير مقروءة"],
  "shades running low": ["لون على وشك النفاد", "لونان على وشك النفاد", "ألوان على وشك النفاد", "لونًا على وشك النفاد", "لون على وشك النفاد"],
};

/** Every English key that has Arabic, for the completeness check in the tests. */
export const AR_KEYS = new Set([...Object.keys(AR), ...Object.keys(AR_N)]);
