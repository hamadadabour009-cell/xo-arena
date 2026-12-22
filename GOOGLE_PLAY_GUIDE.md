# دليل تشغيل ورفع **XO Arena** على Google Play

هذا المشروع جاهز بالكامل كـ **تطبيق أونلاين حقيقي** يحتوي على:
- لعبة **XO** (ضد الجهاز 3 مستويات / لاعبين محلياً / **أونلاين بين أجهزة مختلفة**).
- **غرف الانضمام ودعوة الأصدقاء** بكود (`XO-XXXX`) ورابط دعوة مباشر (`?room=XO-XXXX`).
- **دردشة خاصة بالغرفة** + **غرفة محادثة عالمية** مع أزرار **إبلاغ** و**حظر** (مطلوبة لسياسة Google Play).
- **لوحة تحكم للإدارة** على المسار `/admin` (إدارة اللاعبين، طرد/حظر، إغلاق الغرف، حذف رسائل المحادثة العالمية، مراجعة البلاغات، نشر إعلانات، ووضع الصيانة).
- **ملفات تجهيز Android** باستخدام Capacitor لإنشاء ملف `.aab` ورفعه على Google Play.

---

## 1) التشغيل المحلي للتجربة

```bash
cp .env.example .env
# عدّل ADMIN_PASSWORD داخل ملف .env لكلمة سر قوية
npm install
npm start
```

افتح الروابط التالية:
- اللعبة: `http://localhost:3000`
- لوحة التحكم: `http://localhost:3000/admin`
- سياسة الخصوصية: `http://localhost:3000/privacy-policy`

---

## 2) رفع الخادم على الإنترنت (عشان الأصدقاء يدخلوا من موبايلاتهم)

أسهل طريقتين:
1. **Render** (باستخدام ملف `render.yaml` المرفق):
   - ارفع المشروع على GitHub.
   - في موقع Render اختر **New → Blueprint** واختر المستودع.
   - سيُنشأ لك رابط مثل `https://xo-arena-server.onrender.com` وكلمة سر `ADMIN_PASSWORD` وقاعدة بيانات **PostgreSQL** (`DATABASE_URL`) تلقائياً!
   - **محلياً / VPS:** لو `DATABASE_URL` فارغة، التطبيق يعمل تلقائياً بقاعدة بيانات **SQLite دائمة** في `data/xo-arena.sqlite` (تدوم بعد إعادة التشغيل).
   - **ملحوظة عن الخطط المجانية:** قاعدة بيانات Render المجانية تنتهي صلاحيتها بعد فترة؛ لو عايز قاعدة مجانية دائمة تقدر تستخدم رابط `DATABASE_URL` من **Supabase** أو **Neon** وتحطه في متغيرات البيئة.
2. **Railway / Fly.io / VPS مع Docker** (باستخدام ملف `Dockerfile` المرفق).

> **قبل النشر:** عدّل البريد الإلكتروني `support@example.com` في ملف `public/privacy-policy.html` لبريدك الحقيقي.

---

## 3) ربط تطبيق الأندرويد بالخادم وبناء ملف `.aab`

> يجب عمل هذه الخطوة على جهازك الشخصي المثبّت عليه **Node.js** و **Android Studio**.

1. افتح `public/index.html` وقبل سطر `<script src="/app.js"></script>` أضف رابط خادمك المنشور:
   ```html
   <script>window.XO_SERVER_URL = "https://your-app.onrender.com";</script>
   ```
   (واستبدل `<script src="/socket.io/socket.io.js"></script>` بـ `<script src="https://your-app.onrender.com/socket.io/socket.io.js"></script>` أو حزّم `socket.io.min.js` محلياً داخل `public/`.)
2. ثبّت حزم Capacitor وأنشئ مشروع الأندرويد:
   ```bash
   npm install
   npx cap add android
   npx cap sync android
   npx cap open android
   ```
3. لتوليد أيقونات الأندرويد تلقائياً من الأيقونة الجاهزة (`resources/icon.png` بدقة `1024×1024`):
   ```bash
   npx @capacitor/assets generate --android
   ```
4. داخل **Android Studio**:
   - من القائمة: **Build → Generate Signed Bundle / APK → Android App Bundle (.aab)**.
   - أنشئ مفتاح التوقيع (`Keystore`) واحفظه في مكان آمن جداً (لن تقدر تحدّث التطبيق بدونه!).

---

## 4) خطوات الرفع على Google Play Console

1. أنشئ حساب مطوّر على [Google Play Console](https://play.google.com/console) (رسوم لمرة واحدة **$25** + توثيق الهوية).
2. أنشئ تطبيقاً جديداً (**Create app**) باسم **XO Arena** (تصنيف: **Game → Board**).
3. جهّز بيانات المتجر:
   - أيقونة جاهزة للرفع: `public/icons/icon-512.png` (`512×512 PNG`)
   - صورة غلاف (Feature Graphic) `1024×500 PNG`
   - 2 إلى 8 لقطات شاشة (Screenshots) من الموبايل.
4. أدخل رابط **سياسة الخصوصية**: `https://your-app.onrender.com/privacy-policy`.
5. أكمل نماذج Google Play الإلزامية:
   - **Data Safety:** وضّح إن التطبيق يتعامل مع أسماء مستعارة ورسائل محادثة ومعرّف جلسة عشوائي لتشغيل اللعب ومنع الإساءة.
   - **Content Rating:** أجب إن التطبيق يحتوي على **دردشة وتفاعل بين المستخدمين (Users Interact)**.
   - **UGC Compliance:** التطبيق يحتوي بالفعل على: قبول قواعد المجتمع + إبلاغ عن رسالة + حظر محلي + لوحة مراجعة بلاغات وحذف وحظر في `/admin`.
6. **مهم جداً للحسابات الشخصية الجديدة:** تشترط Google عمل **اختبار مغلق (Closed Testing)** لمدة **14 يوماً** مع **12 مختبراً على الأقل** قبل تفعيل زر النشر العام (**Production**).
7. ارفع ملف `.aab` في مسار الاختبار المغلق، وبعد استيفاء المراجعة والاختبار انقله إلى **Production**!
