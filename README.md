# XO Arena — لعبة إكس أو أونلاين وغرف المحادثة

تطبيق لعبة **XO** متكامل وجاهز للاستضافة والرفع على **Google Play**:
- لعبة **XO** (ضد الجهاز 3 مستويات / لاعبين محلياً / **أونلاين بين أجهزة مختلفة**).
- **غرف الانضمام ودعوة الأصدقاء** بكود (`XO-XXXX`) ورابط دعوة مباشر (`?room=XO-XXXX`).
- **دردشة خاصة بكل غرفة** + **غرفة محادثة عالمية** مع أزرار **إبلاغ** و**حظر** (متوافقة مع Google Play UGC).
- **لوحة تحكم للإدارة** على المسار `/admin` (حظر/طرد، إغلاق الغرف، حذف رسائل، مراجعة البلاغات، نشر إعلانات، وضع الصيانة).
- **قاعدة بيانات دائمة**: PostgreSQL تلقائياً عند وجود `DATABASE_URL`، أو SQLite محلية (`data/xo-arena.sqlite`) تلقائياً.
- **أيقونة التطبيق** بكل المقاسات جاهزة في `public/icons/` و `resources/icon.png`.
- **تجهيز Android (Capacitor)** لبناء `.aab` ورفعه على Google Play — راجع [GOOGLE_PLAY_GUIDE.md](./GOOGLE_PLAY_GUIDE.md).

## النشر السريع على Render (رابط عام فوري)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/hamadadabour009-cell/xo-arena)

بعد النشر ستحصل على:
- اللعبة: `https://<your-service>.onrender.com`
- لوحة التحكم: `https://<your-service>.onrender.com/admin`
- سياسة الخصوصية: `https://<your-service>.onrender.com/privacy-policy`
- كلمة مرور لوحة التحكم (`ADMIN_PASSWORD`) تُنشأ تلقائياً في **Render → Environment Variables**.

## التشغيل المحلي

```bash
cp .env.example .env
# عدّل ADMIN_PASSWORD في ملف .env
npm install
npm start
```
