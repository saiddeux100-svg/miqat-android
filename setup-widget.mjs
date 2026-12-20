import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const androidMain = path.join(rootDir, 'android', 'app', 'src', 'main');
const resDir = path.join(androidMain, 'res');
const manifestPath = path.join(androidMain, 'AndroidManifest.xml');
const gradlePath = path.join(rootDir, 'android', 'app', 'build.gradle');
const assetsSrcDir = path.join(rootDir, 'widget-assets');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function getPackageName() {
  if (fs.existsSync(gradlePath)) {
    const gradle = fs.readFileSync(gradlePath, 'utf8');
    const nsMatch = gradle.match(/namespace\s+["']([^"']+)["']/);
    if (nsMatch) return nsMatch[1];
    const appIdMatch = gradle.match(/applicationId\s+["']([^"']+)["']/);
    if (appIdMatch) return appIdMatch[1];
  }
  if (fs.existsSync(manifestPath)) {
    const manifest = fs.readFileSync(manifestPath, 'utf8');
    const pkgMatch = manifest.match(/package="([^"]+)"/);
    if (pkgMatch) return pkgMatch[1];
  }
  return 'com.miqat.app';
}

function normalizeName(str) {
  return str
    .normalize('NFKC')
    .replace(/[\s\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
    .toLowerCase();
}

if (!fs.existsSync(androidMain)) {
  console.error('❌ مجلد android/app/src/main غير موجود بعد. تأكد من تشغيل السكربت بعد npx cap add android.');
  process.exit(1);
}

const pkgName = getPackageName();
console.log(`✅ تم اكتشاف اسم الحزمة: ${pkgName}`);

// ============================================================
// 1. نسخ الصور السبع (4 كلاسيكية + 3 ناعمة) بذكاء وتنظيف الأسماء تلقائياً
// ============================================================
const drawableNodpi = path.join(resDir, 'drawable-nodpi');
ensureDir(drawableNodpi);

const expectedThemes = [
  // القسم الكلاسيكي
  { key: 'emerald',  resName: 'widget_bg_emerald' },
  { key: 'lapis',    resName: 'widget_bg_lapis' },
  { key: 'burgundy', resName: 'widget_bg_burgundy' },
  { key: 'kiswah',   resName: 'widget_bg_kiswah' },
  // قسم لمسة ناعمة
  { key: 'pearl',    resName: 'widget_bg_pearl' },
  { key: 'lavender', resName: 'widget_bg_lavender' },
  { key: 'rose',     resName: 'widget_bg_rose' }
];

let availableFiles = [];
if (fs.existsSync(assetsSrcDir)) {
  availableFiles = fs.readdirSync(assetsSrcDir).filter(f => !f.startsWith('.'));
  console.log('📂 الملفات الموجودة في widget-assets:', JSON.stringify(availableFiles));
} else {
  console.error('❌ مجلد widget-assets غير موجود في المستودع!');
  process.exit(1);
}

// تنظيف أي نسخ قديمة بنفس الاسم بامتداد مختلف لتفادي تعارض الموارد في أندرويد
for (const { resName } of expectedThemes) {
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp']) {
    const oldFile = path.join(drawableNodpi, `${resName}${ext}`);
    if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
  }
}

let copiedCount = 0;
let fallbackSrc = null;

for (const { key, resName } of expectedThemes) {
  // مطابقة ذكية تتجاهل المسافات المخفية وحالة الأحرف والامتداد
  const matched = availableFiles.find(f => {
    const norm = normalizeName(f);
    return norm.includes(resName) || norm.includes(key);
  });

  if (matched) {
    const src = path.join(assetsSrcDir, matched);
    const rawExt = path.extname(matched.trim()).toLowerCase();
    const safeExt = rawExt === '.png' ? '.png' : rawExt === '.webp' ? '.webp' : '.jpg';
    const dest = path.join(drawableNodpi, `${resName}${safeExt}`);
    fs.copyFileSync(src, dest);
    if (!fallbackSrc) fallbackSrc = dest;
    copiedCount++;
    console.log(`🖼️ تم نسخ الخلفية بنجاح: "${matched}"  --->  ${resName}${safeExt}`);
  } else {
    console.warn(`⚠️ لم يتم العثور على ملف مطابق لـ ${resName} في widget-assets`);
  }
}

// ضمان عدم فشل البناء أبداً في حال نقص ملف واحد (نسخ احتياطي مؤقت)
for (const { resName } of expectedThemes) {
  const exists = ['.jpg', '.png', '.webp'].some(ext => fs.existsSync(path.join(drawableNodpi, `${resName}${ext}`)));
  if (!exists && fallbackSrc) {
    const fallbackExt = path.extname(fallbackSrc);
    fs.copyFileSync(fallbackSrc, path.join(drawableNodpi, `${resName}${fallbackExt}`));
    console.warn(`🛡️ تم استخدام خلفية بديلة مؤقتاً لـ ${resName} لتفادي فشل البناء.`);
  }
}
console.log(`✅ إجمالي الخلفيات المنسوخة من widget-assets: ${copiedCount}/${expectedThemes.length}`);

// ============================================================
// 2. إنشاء ملفات الألوان والأزرار وشريط التقدم (Drawables)
// ============================================================
const drawableDir = path.join(resDir, 'drawable');
ensureDir(drawableDir);

// زر "غير اللون" للثيمات الداكنة
fs.writeFileSync(path.join(drawableDir, 'widget_btn_theme.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#33FFFFFF" />
    <stroke android:width="1dp" android:color="#4DFFFFFF" />
    <corners android:radius="20dp" />
</shape>
`);

// زر "غير اللون" للثيم اللؤلؤي الفاتح
fs.writeFileSync(path.join(drawableDir, 'widget_btn_theme_light.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#26A96E72" />
    <stroke android:width="1dp" android:color="#59A96E72" />
    <corners android:radius="20dp" />
</shape>
`);

// شريط التقدم الذهبي
fs.writeFileSync(path.join(drawableDir, 'widget_progress_gold.xml'), `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:id="@android:id/background">
        <shape android:shape="rectangle">
            <corners android:radius="4dp" />
            <solid android:color="#33999999" />
        </shape>
    </item>
    <item android:id="@android:id/progress">
        <clip>
            <shape android:shape="rectangle">
                <corners android:radius="4dp" />
                <gradient
                    android:startColor="#C89B3C"
                    android:centerColor="#E5B85B"
                    android:endColor="#F7DC94"
                    android:angle="0" />
            </shape>
        </clip>
    </item>
</layer-list>
`);

// خلفيات خانة الصلاة القادمة للثيمات السبعة
const pills = {
  // كلاسيكي
  widget_pill_emerald:  ['#16A34A', '#15803D'],
  widget_pill_lapis:    ['#2563EB', '#1D4ED8'],
  widget_pill_burgundy: ['#BE123C', '#881337'],
  widget_pill_kiswah:   ['#D99B26', '#B47B15'],
  // لمسة ناعمة
  widget_pill_pearl:    ['#D17A84', '#B85E69'],
  widget_pill_lavender: ['#9333EA', '#6B21A8'],
  widget_pill_rose:     ['#C95B72', '#9A3B52']
};

for (const [name, [start, end]] of Object.entries(pills)) {
  fs.writeFileSync(path.join(drawableDir, `${name}.xml`), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient android:startColor="${start}" android:endColor="${end}" android:angle="0" />
    <corners android:radius="14dp" />
</shape>
`);
}

// ============================================================
// 3. إنشاء واجهة الويجت المشتركة (Layout XML)
// ============================================================
const layoutDir = path.join(resDir, 'layout');
ensureDir(layoutDir);

fs.writeFileSync(path.join(layoutDir, 'widget_miqat_large.xml'), `<?xml version="1.0" encoding="utf-8"?>
<RelativeLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:layoutDirection="rtl">

    <!-- الخلفية الصافية للثيم المختار -->
    <ImageView
        android:id="@+id/widget_bg"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:scaleType="centerCrop"
        android:src="@drawable/widget_bg_emerald" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical"
        android:padding="14dp">

        <!-- الشريط العلوي: المدينة والتاريخ + زر غير اللون -->
        <RelativeLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content">

            <LinearLayout
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_alignParentStart="true"
                android:orientation="vertical">

                <TextView
                    android:id="@+id/txt_location_date"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="ميقات • مواقيت الصلاة"
                    android:textColor="#F5F3EB"
                    android:textSize="12sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/txt_hijri_date"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="--"
                    android:textColor="#CCFFFFFF"
                    android:textSize="11sp" />
            </LinearLayout>

            <TextView
                android:id="@+id/btn_change_theme"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_alignParentEnd="true"
                android:layout_centerVertical="true"
                android:background="@drawable/widget_btn_theme"
                android:paddingStart="12dp"
                android:paddingTop="5dp"
                android:paddingEnd="12dp"
                android:paddingBottom="5dp"
                android:text="🎨 غير اللون"
                android:textColor="#FFFFFF"
                android:textSize="11sp"
                android:textStyle="bold" />
        </RelativeLayout>

        <!-- القسم العلوي: الصلاة القادمة يميناً + مساحة المسجد وسطاً + المتبقي يساراً -->
        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1.25"
            android:gravity="center_vertical"
            android:orientation="horizontal"
            android:paddingTop="8dp">

            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:gravity="center"
                android:orientation="vertical">

                <TextView
                    android:id="@+id/txt_next_name"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="العصر"
                    android:textColor="#E5B85B"
                    android:textSize="18sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/txt_next_time"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="15:13"
                    android:textColor="#FFFFFF"
                    android:textSize="22sp"
                    android:textStyle="bold" />
            </LinearLayout>

            <!-- مساحة فارغة لإظهار المسجد وعبارة ميقات من الخلفية -->
            <TextView
                android:layout_width="0dp"
                android:layout_height="match_parent"
                android:layout_weight="1.15" />

            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:gravity="center"
                android:orientation="vertical">

                <TextView
                    android:id="@+id/lbl_remaining"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="متبقي"
                    android:textColor="#E5B85B"
                    android:textSize="18sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/txt_remaining_time"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="02:38"
                    android:textColor="#FFFFFF"
                    android:textSize="22sp"
                    android:textStyle="bold" />
            </LinearLayout>
        </LinearLayout>

        <!-- شريط التقدم الذهبي -->
        <ProgressBar
            android:id="@+id/widget_progress"
            style="?android:attr/progressBarStyleHorizontal"
            android:layout_width="match_parent"
            android:layout_height="6dp"
            android:layout_marginTop="4dp"
            android:layout_marginBottom="10dp"
            android:max="100"
            android:progress="65"
            android:progressDrawable="@drawable/widget_progress_gold" />

        <!-- جدول الصلوات (عمودان) -->
        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:orientation="horizontal">

            <!-- العمود الأيمن: العصر، المغرب، العشاء -->
            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:layout_marginEnd="6dp"
                android:orientation="vertical">

                <LinearLayout
                    android:id="@+id/row_asr"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:orientation="horizontal"
                    android:padding="7dp">
                    <TextView android:id="@+id/lbl_asr" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:text="العصر" android:textColor="#FFFFFF" android:textSize="13sp" android:textStyle="bold" />
                    <TextView android:id="@+id/time_asr" android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="15:13" android:textColor="#FFFFFF" android:textSize="13sp" android:textStyle="bold" />
                </LinearLayout>

                <LinearLayout
                    android:id="@+id/row_maghrib"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:orientation="horizontal"
                    android:padding="7dp">
                    <TextView android:id="@+id/lbl_maghrib" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:text="المغرب" android:textColor="#FFFFFF" android:textSize="13sp" />
                    <TextView android:id="@+id/time_maghrib" android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="17:38" android:textColor="#FFFFFF" android:textSize="13sp" />
                </LinearLayout>

                <LinearLayout
                    android:id="@+id/row_isha"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:orientation="horizontal"
                    android:padding="7dp">
                    <TextView android:id="@+id/lbl_isha" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:text="العشاء" android:textColor="#FFFFFF" android:textSize="13sp" />
                    <TextView android:id="@+id/time_isha" android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="19:05" android:textColor="#FFFFFF" android:textSize="13sp" />
                </LinearLayout>
            </LinearLayout>

            <!-- العمود الأيسر: الفجر، الشروق، الظهر -->
            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:layout_marginStart="6dp"
                android:orientation="vertical">

                <LinearLayout
                    android:id="@+id/row_fajr"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:orientation="horizontal"
                    android:padding="7dp">
                    <TextView android:id="@+id/lbl_fajr" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:text="الفجر" android:textColor="#FFFFFF" android:textSize="13sp" />
                    <TextView android:id="@+id/time_fajr" android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="05:42" android:textColor="#FFFFFF" android:textSize="13sp" />
                </LinearLayout>

                <LinearLayout
                    android:id="@+id/row_sunrise"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:orientation="horizontal"
                    android:padding="7dp">
                    <TextView android:id="@+id/lbl_sunrise" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:text="الشروق" android:textColor="#FFFFFF" android:textSize="13sp" />
                    <TextView android:id="@+id/time_sunrise" android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="07:18" android:textColor="#FFFFFF" android:textSize="13sp" />
                </LinearLayout>

                <LinearLayout
                    android:id="@+id/row_dhuhr"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:orientation="horizontal"
                    android:padding="7dp">
                    <TextView android:id="@+id/lbl_dhuhr" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:text="الظهر" android:textColor="#FFFFFF" android:textSize="13sp" />
                    <TextView android:id="@+id/time_dhuhr" android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="12:35" android:textColor="#FFFFFF" android:textSize="13sp" />
                </LinearLayout>
            </LinearLayout>
        </LinearLayout>

        <!-- شريط الاختصارات السفلي -->
        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="10dp"
            android:gravity="center"
            android:orientation="horizontal">

            <TextView android:id="@+id/nav_tasbih" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:gravity="center" android:text="📿\nالمسبحة" android:textColor="#E6FFFFFF" android:textSize="11sp" />
            <TextView android:id="@+id/nav_calendar" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:gravity="center" android:text="📅\nالتقويم" android:textColor="#E6FFFFFF" android:textSize="11sp" />
            <TextView android:id="@+id/nav_adhkar" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:gravity="center" android:text="🌙\nالأذكار" android:textColor="#E6FFFFFF" android:textSize="11sp" />
            <TextView android:id="@+id/nav_qibla" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:gravity="center" android:text="🧭\nالقبلة" android:textColor="#E6FFFFFF" android:textSize="11sp" />
        </LinearLayout>
    </LinearLayout>
</RelativeLayout>
`);

// ============================================================
// 4. إنشاء ملفات إعدادات الويجتين (AppWidgetProviderInfo)
// ============================================================
const xmlDir = path.join(resDir, 'xml');
ensureDir(xmlDir);

// ويجت 1: ميقات – كلاسيكي
fs.writeFileSync(path.join(xmlDir, 'miqat_widget_classic_info.xml'), `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:initialLayout="@layout/widget_miqat_large"
    android:previewImage="@drawable/widget_bg_emerald"
    android:minWidth="250dp"
    android:minHeight="250dp"
    android:targetCellWidth="4"
    android:targetCellHeight="4"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen" />
`);

// ويجت 2: ميقات – لمسة ناعمة
fs.writeFileSync(path.join(xmlDir, 'miqat_widget_soft_info.xml'), `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:initialLayout="@layout/widget_miqat_large"
    android:previewImage="@drawable/widget_bg_pearl"
    android:minWidth="250dp"
    android:minHeight="250dp"
    android:targetCellWidth="4"
    android:targetCellHeight="4"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen" />
`);

// ============================================================
// 5. إنشاء كلاسات Java للويجتين (المساعد + الكلاسيكي + الناعم)
// ============================================================
const javaDir = path.join(androidMain, 'java', ...pkgName.split('.'));
ensureDir(javaDir);

// الكلاس المشترك لبناء وتحديث الواجهة (يدعم الوضع الداكن والوضع اللؤلؤي الفاتح تلقائياً)
fs.writeFileSync(path.join(javaDir, 'MiqatWidgetHelper.java'), `package ${pkgName};

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.widget.RemoteViews;

public class MiqatWidgetHelper {

    public static final String PREFS_NAME = "MiqatWidgetPrefs";

    public static void renderWidget(
            Context context,
            AppWidgetManager manager,
            int appWidgetId,
            Class<?> providerClass,
            String cycleAction,
            int requestCodeBase,
            int bgResId,
            int pillResId,
            boolean isLightMode,
            String accentHex
    ) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_miqat_large);

        // الخلفية
        views.setImageViewResource(R.id.widget_bg, bgResId);

        // ألوان النصوص حسب الوضع (فاتح للؤلؤي، داكن للبقية)
        int primaryText = Color.parseColor(isLightMode ? "#3D242C" : "#FFFFFF");
        int secondaryText = Color.parseColor(isLightMode ? "#6B4E57" : "#CCFFFFFF");
        int navText = Color.parseColor(isLightMode ? "#4A2E37" : "#E6FFFFFF");
        int accentColor = Color.parseColor(accentHex);

        // زر "غير اللون"
        views.setInt(R.id.btn_change_theme, "setBackgroundResource",
                isLightMode ? R.drawable.widget_btn_theme_light : R.drawable.widget_btn_theme);
        views.setTextColor(R.id.btn_change_theme, primaryText);

        // البيانات النصية
        views.setTextViewText(R.id.txt_location_date, prefs.getString("location_date", "ميقات • مواقيت الصلاة"));
        views.setTextColor(R.id.txt_location_date, primaryText);

        views.setTextViewText(R.id.txt_hijri_date, prefs.getString("hijri_date", "٢٤ جمادى الآخرة ١٤٤٨ هـ"));
        views.setTextColor(R.id.txt_hijri_date, secondaryText);

        views.setTextViewText(R.id.txt_next_name, prefs.getString("next_name", "العصر"));
        views.setTextColor(R.id.txt_next_name, accentColor);

        views.setTextViewText(R.id.txt_next_time, prefs.getString("next_time", "15:13"));
        views.setTextColor(R.id.txt_next_time, primaryText);

        views.setTextColor(R.id.lbl_remaining, accentColor);
        views.setTextViewText(R.id.txt_remaining_time, prefs.getString("remaining_time", "02:38"));
        views.setTextColor(R.id.txt_remaining_time, primaryText);

        views.setProgressBar(R.id.widget_progress, 100, prefs.getInt("progress_pct", 65), false);

        // أوقات الصلوات
        views.setTextViewText(R.id.time_fajr, prefs.getString("fajr", "05:42"));
        views.setTextViewText(R.id.time_sunrise, prefs.getString("sunrise", "07:18"));
        views.setTextViewText(R.id.time_dhuhr, prefs.getString("dhuhr", "12:35"));
        views.setTextViewText(R.id.time_asr, prefs.getString("asr", "15:13"));
        views.setTextViewText(R.id.time_maghrib, prefs.getString("maghrib", "17:38"));
        views.setTextViewText(R.id.time_isha, prefs.getString("isha", "19:05"));

        // تلوين صفوف الصلوات وتمييز الصلاة القادمة
        String activeKey = prefs.getString("active_prayer", "asr");
        int[] rowIds = {R.id.row_fajr, R.id.row_sunrise, R.id.row_dhuhr, R.id.row_asr, R.id.row_maghrib, R.id.row_isha};
        int[] lblIds = {R.id.lbl_fajr, R.id.lbl_sunrise, R.id.lbl_dhuhr, R.id.lbl_asr, R.id.lbl_maghrib, R.id.lbl_isha};
        int[] timeIds = {R.id.time_fajr, R.id.time_sunrise, R.id.time_dhuhr, R.id.time_asr, R.id.time_maghrib, R.id.time_isha};
        String[] keys = {"fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"};

        for (int i = 0; i < rowIds.length; i++) {
            boolean isActive = keys[i].equals(activeKey);
            views.setInt(rowIds[i], "setBackgroundResource", isActive ? pillResId : 0);
            int rowTextColor = isActive ? Color.WHITE : primaryText;
            views.setTextColor(lblIds[i], rowTextColor);
            views.setTextColor(timeIds[i], rowTextColor);
        }

        // شريط الاختصارات السفلي
        int[] navIds = {R.id.nav_tasbih, R.id.nav_calendar, R.id.nav_adhkar, R.id.nav_qibla};
        for (int navId : navIds) {
            views.setTextColor(navId, navText);
        }

        // ربط زر "غير اللون"
        Intent themeIntent = new Intent(context, providerClass);
        themeIntent.setAction(cycleAction);
        PendingIntent themePending = PendingIntent.getBroadcast(
            context, requestCodeBase, themeIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.btn_change_theme, themePending);

        // ربط فتح التطبيق عند الضغط على الاختصارات السفلية
        Intent openIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (openIntent != null) {
            PendingIntent openPending = PendingIntent.getActivity(
                context, requestCodeBase + 1, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            for (int navId : navIds) {
                views.setOnClickPendingIntent(navId, openPending);
            }
        }

        manager.updateAppWidget(appWidgetId, views);
    }
}
`);

// كلاس الويجت 1: ميقات – كلاسيكي (4 ألوان)
fs.writeFileSync(path.join(javaDir, 'MiqatWidgetClassicProvider.java'), `package ${pkgName};

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class MiqatWidgetClassicProvider extends AppWidgetProvider {

    public static final String ACTION_CYCLE_CLASSIC = "${pkgName}.ACTION_CYCLE_CLASSIC";
    private static final String KEY_THEME_CLASSIC = "theme_index_classic";

    private static final int[] BG_DRAWABLES = new int[]{
        R.drawable.widget_bg_emerald,
        R.drawable.widget_bg_lapis,
        R.drawable.widget_bg_burgundy,
        R.drawable.widget_bg_kiswah
    };

    private static final int[] PILL_DRAWABLES = new int[]{
        R.drawable.widget_pill_emerald,
        R.drawable.widget_pill_lapis,
        R.drawable.widget_pill_burgundy,
        R.drawable.widget_pill_kiswah
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getSharedPreferences(MiqatWidgetHelper.PREFS_NAME, Context.MODE_PRIVATE);
        int idx = prefs.getInt(KEY_THEME_CLASSIC, 0) % BG_DRAWABLES.length;

        for (int appWidgetId : appWidgetIds) {
            MiqatWidgetHelper.renderWidget(
                context,
                appWidgetManager,
                appWidgetId,
                MiqatWidgetClassicProvider.class,
                ACTION_CYCLE_CLASSIC,
                100,
                BG_DRAWABLES[idx],
                PILL_DRAWABLES[idx],
                false,
                "#E5B85B"
            );
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_CYCLE_CLASSIC.equals(intent.getAction())) {
            SharedPreferences prefs = context.getSharedPreferences(MiqatWidgetHelper.PREFS_NAME, Context.MODE_PRIVATE);
            int next = (prefs.getInt(KEY_THEME_CLASSIC, 0) + 1) % BG_DRAWABLES.length;
            prefs.edit().putInt(KEY_THEME_CLASSIC, next).apply();

            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, MiqatWidgetClassicProvider.class));
            onUpdate(context, manager, ids);
        }
    }
}
`);

// كلاس الويجت 2: ميقات – لمسة ناعمة (3 ألوان)
fs.writeFileSync(path.join(javaDir, 'MiqatWidgetSoftProvider.java'), `package ${pkgName};

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class MiqatWidgetSoftProvider extends AppWidgetProvider {

    public static final String ACTION_CYCLE_SOFT = "${pkgName}.ACTION_CYCLE_SOFT";
    private static final String KEY_THEME_SOFT = "theme_index_soft";

    private static final int[] BG_DRAWABLES = new int[]{
        R.drawable.widget_bg_pearl,
        R.drawable.widget_bg_lavender,
        R.drawable.widget_bg_rose
    };

    private static final int[] PILL_DRAWABLES = new int[]{
        R.drawable.widget_pill_pearl,
        R.drawable.widget_pill_lavender,
        R.drawable.widget_pill_rose
    };

    private static final boolean[] IS_LIGHT = new boolean[]{
        true,   // اللؤلؤي الوردي الفاتح
        false,  // البنفسجي اللافندر
        false   // الوردي المخملي
    };

    private static final String[] ACCENT_COLORS = new String[]{
        "#A96E72", // ذهب وردي دافئ للوضع الفاتح
        "#E5B85B", // ذهبي للبنفسجي
        "#E8B4B8"  // ذهب وردي ناعم للوردي المخملي
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getSharedPreferences(MiqatWidgetHelper.PREFS_NAME, Context.MODE_PRIVATE);
        int idx = prefs.getInt(KEY_THEME_SOFT, 0) % BG_DRAWABLES.length;

        for (int appWidgetId : appWidgetIds) {
            MiqatWidgetHelper.renderWidget(
                context,
                appWidgetManager,
                appWidgetId,
                MiqatWidgetSoftProvider.class,
                ACTION_CYCLE_SOFT,
                200,
                BG_DRAWABLES[idx],
                PILL_DRAWABLES[idx],
                IS_LIGHT[idx],
                ACCENT_COLORS[idx]
            );
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_CYCLE_SOFT.equals(intent.getAction())) {
            SharedPreferences prefs = context.getSharedPreferences(MiqatWidgetHelper.PREFS_NAME, Context.MODE_PRIVATE);
            int next = (prefs.getInt(KEY_THEME_SOFT, 0) + 1) % BG_DRAWABLES.length;
            prefs.edit().putInt(KEY_THEME_SOFT, next).apply();

            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, MiqatWidgetSoftProvider.class));
            onUpdate(context, manager, ids);
        }
    }
}
`);

// ============================================================
// 6. تسجيل الويجتين في AndroidManifest.xml تلقائياً
// ============================================================
let manifest = fs.readFileSync(manifestPath, 'utf8');

if (!manifest.includes('MiqatWidgetClassicProvider')) {
  const classicReceiver = `
        <receiver
            android:name=".MiqatWidgetClassicProvider"
            android:label="ميقات – كلاسيكي"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="${pkgName}.ACTION_CYCLE_CLASSIC" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/miqat_widget_classic_info" />
        </receiver>
    </application>`;
  manifest = manifest.replace('</application>', classicReceiver);
  console.log('✅ تم تسجيل ويجت (ميقات – كلاسيكي) في AndroidManifest.xml');
}

if (!manifest.includes('MiqatWidgetSoftProvider')) {
  const softReceiver = `
        <receiver
            android:name=".MiqatWidgetSoftProvider"
            android:label="ميقات – لمسة ناعمة"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="${pkgName}.ACTION_CYCLE_SOFT" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/miqat_widget_soft_info" />
        </receiver>
    </application>`;
  manifest = manifest.replace('</application>', softReceiver);
  console.log('✅ تم تسجيل ويجت (ميقات – لمسة ناعمة) في AndroidManifest.xml');
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('🎉 تم إعداد ويجت ميقات (كلاسيكي + لمسة ناعمة) بنجاح تام!');
