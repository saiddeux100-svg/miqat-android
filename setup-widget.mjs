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
  // القسم الكلاسيكي (4 صور)
  { key: 'emerald',  resName: 'widget_bg_emerald' },
  { key: 'lapis',    resName: 'widget_bg_lapis' },
  { key: 'burgundy', resName: 'widget_bg_burgundy' },
  { key: 'kiswah',   resName: 'widget_bg_kiswah' },
  // قسم لمسة ناعمة (4 صور)
  { key: 'pearl',    resName: 'widget_bg_pearl' },
  { key: 'lavender', resName: 'widget_bg_lavender' },
  { key: 'rose',     resName: 'widget_bg_rose' },
  { key: 'mint',     resName: 'widget_bg_mint' }
];

let availableFiles = [];
if (fs.existsSync(assetsSrcDir)) {
  availableFiles = fs.readdirSync(assetsSrcDir).filter(f => !f.startsWith('.') && !f.toLowerCase().includes('smart_demo'));
  console.log('📂 الملفات الموجودة في widget-assets:', JSON.stringify(availableFiles));
} else {
  console.error('❌ مجلد widget-assets غير موجود في المستودع!');
  process.exit(1);
}

for (const { resName } of expectedThemes) {
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp']) {
    const oldFile = path.join(drawableNodpi, `${resName}${ext}`);
    if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
  }
}

let copiedCount = 0;
let fallbackSrc = null;

for (const { key, resName } of expectedThemes) {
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

// زر "غير اللون" أنيق وعالي التباين للثيمات الداكنة
fs.writeFileSync(path.join(drawableDir, 'widget_btn_theme.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#80000000" />
    <stroke android:width="1.2dp" android:color="#E5B85B" />
    <corners android:radius="18dp" />
</shape>
`);

// زر "غير اللون" أنيق وعالي التباين للثيم اللؤلؤي الفاتح
fs.writeFileSync(path.join(drawableDir, 'widget_btn_theme_light.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#EBFFFFFF" />
    <stroke android:width="1.2dp" android:color="#B85E69" />
    <corners android:radius="18dp" />
</shape>
`);


// خلفية أزرار الاختصارات السفلية (المسبحة، التقويم، الأذكار، القبلة) للثيمات الداكنة
fs.writeFileSync(path.join(drawableDir, 'widget_nav_chip.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#2EFFFFFF" />
    <stroke android:width="0.8dp" android:color="#40FFFFFF" />
    <corners android:radius="14dp" />
</shape>
`);

// خلفية أزرار الاختصارات السفلية للثيم اللؤلؤي الفاتح
fs.writeFileSync(path.join(drawableDir, 'widget_nav_chip_light.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#D9FFFFFF" />
    <stroke android:width="0.8dp" android:color="#4DA96E72" />
    <corners android:radius="14dp" />
</shape>
`);

// شريط التقدم الذهبي
fs.writeFileSync(path.join(drawableDir, 'widget_progress_gold.xml'), `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:id="@android:id/background">
        <shape android:shape="rectangle">
            <corners android:radius="4dp" />
            <solid android:color="#38999999" />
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

// إطارات صفوف الصلوات العادية (متطابقة مع نماذج التصميم الكلاسيكي والناعم)
fs.writeFileSync(path.join(drawableDir, 'widget_row_dark.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#1AFFFFFF" />
    <stroke android:width="0.9dp" android:color="#38FFFFFF" />
    <corners android:radius="10dp" />
</shape>
`);

fs.writeFileSync(path.join(drawableDir, 'widget_row_light.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#40FFFFFF" />
    <stroke android:width="0.9dp" android:color="#553D242C" />
    <corners android:radius="10dp" />
</shape>
`);

// خلفيات خانة الصلاة القادمة للثيمات الثمانية (4 كلاسيكي بإطار متوهّج + 4 ناعم بألوان متناسقة)
const pills = {
  // كلاسيكي (خلفية شبه شفافة متناسقة + إطار متوهّج بارز مثل النماذج المرفقة)
  widget_pill_emerald:  { start: '#CC16654B', end: '#CC0E4B37', stroke: '#4ADE80' },
  widget_pill_lapis:    { start: '#CC23397A', end: '#CC18285C', stroke: '#F5C842' },
  widget_pill_burgundy: { start: '#CC6B3420', end: '#CC4E2416', stroke: '#E5B85B' },
  widget_pill_kiswah:   { start: '#CC166873', end: '#CC0E4D57', stroke: '#5EEAD4' },
  // لمسة ناعمة (4 صور — بطاقة ممتلئة واضحة بنص أبيض ناصع)
  widget_pill_pearl:    { start: '#A83834', end: '#8F2D2A', stroke: '#B84B46' },
  widget_pill_lavender: { start: '#9333EA', end: '#7E22CE', stroke: '#A855F7' },
  widget_pill_rose:     { start: '#2563EB', end: '#1D4ED8', stroke: '#60A5FA' },
  widget_pill_mint:     { start: '#F46B7A', end: '#E65466', stroke: '#FDA4AF' }
};

for (const [name, cfg] of Object.entries(pills)) {
  fs.writeFileSync(path.join(drawableDir, `${name}.xml`), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient android:startColor="${cfg.start}" android:endColor="${cfg.end}" android:angle="0" />
    <stroke android:width="1.6dp" android:color="${cfg.stroke}" />
    <corners android:radius="10dp" />
</shape>
`);
}

// ============================================================
// 3. دالة توليد واجهة الويجت المتناسقة (بدون أي تداخل أو قصّ للنصوص)
// ============================================================
const layoutDir = path.join(resDir, 'layout');
ensureDir(layoutDir);

function buildWidgetLayoutXml({ bgDrawable, pillDrawable, isLight }) {
  const primaryText   = isLight ? '#3D242C' : '#FFFFFF';
  const secondaryText = isLight ? '#6B4E57' : '#D9FFFFFF';
  const navText       = isLight ? '#4A2E37' : '#F0FFFFFF';
  const accentColor   = isLight ? '#A96E72' : '#E5B85B';
  const btnBg         = isLight ? '@drawable/widget_btn_theme_light' : '@drawable/widget_btn_theme';
  const navChipBg     = isLight ? '@drawable/widget_nav_chip_light' : '@drawable/widget_nav_chip';

  return `<?xml version="1.0" encoding="utf-8"?>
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
        android:src="${bgDrawable}" />

    <LinearLayout
        android:id="@+id/widget_content_root"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical"
        android:paddingStart="10dp"
        android:paddingEnd="10dp"
        android:paddingTop="7dp"
        android:paddingBottom="7dp">

        <!-- الشريط العلوي: LinearLayout أفقي يمنع أي تداخل بين النص والزر -->
        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal">

            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:layout_marginEnd="6dp"
                android:orientation="vertical">

                <TextView
                    android:id="@+id/txt_location_date"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:ellipsize="end"
                    android:maxLines="1"
                    android:singleLine="true"
                    android:text="ميقات • مواقيت الصلاة"
                    android:textColor="${primaryText}"
                    android:textSize="13sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/txt_hijri_date"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="1dp"
                    android:ellipsize="end"
                    android:maxLines="1"
                    android:singleLine="true"
                    android:text="٢٤ جمادى الآخرة ١٤٤٨ هـ"
                    android:textColor="${secondaryText}"
                    android:textSize="11.5sp" />
            </LinearLayout>

            <!-- زر غير اللون مع سهمين ناعمين للتنقل بين الثيمات -->
            <LinearLayout
                android:id="@+id/btn_theme_container"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:background="${btnBg}"
                android:gravity="center_vertical"
                android:orientation="horizontal"
                android:paddingStart="4dp"
                android:paddingEnd="4dp"
                android:paddingTop="3dp"
                android:paddingBottom="3dp">

                <TextView
                    android:id="@+id/btn_prev_theme"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:paddingStart="5dp"
                    android:paddingEnd="5dp"
                    android:text="‹"
                    android:textColor="${accentColor}"
                    android:textSize="15sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/btn_change_theme"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:maxLines="1"
                    android:singleLine="true"
                    android:paddingStart="2dp"
                    android:paddingEnd="2dp"
                    android:text="🎨 غير اللون"
                    android:textColor="${primaryText}"
                    android:textSize="11.5sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/btn_next_theme"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:paddingStart="5dp"
                    android:paddingEnd="5dp"
                    android:text="›"
                    android:textColor="${accentColor}"
                    android:textSize="15sp"
                    android:textStyle="bold" />
            </LinearLayout>
        </LinearLayout>

        <!-- القسم العلوي: الصلاة القادمة يميناً + مساحة المسجد وعبارة ميقات وسطاً + المتبقي يساراً -->
        <!-- الوزن 1.74 مقابل 1.00 لجدول الصلوات يضع الشريط الذهبي ومواقيت الصلاة بالكامل أسفل عبارة ميقات دون أي تداخل -->
        <LinearLayout
            android:id="@+id/widget_mid_section"
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1.74"
            android:gravity="top"
            android:orientation="horizontal"
            android:paddingTop="10dp"
            android:paddingBottom="0dp">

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
                    android:ellipsize="end"
                    android:includeFontPadding="false"
                    android:maxLines="1"
                    android:singleLine="true"
                    android:text="العصر"
                    android:textColor="${accentColor}"
                    android:textSize="13.5dp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/txt_next_time"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="2dp"
                    android:includeFontPadding="false"
                    android:maxLines="1"
                    android:singleLine="true"
                    android:text="15:13"
                    android:textColor="${primaryText}"
                    android:textSize="18dp"
                    android:textStyle="bold" />

                <ImageView
                    android:id="@+id/iv_next_time_blur"
                    android:layout_width="60dp"
                    android:layout_height="20dp"
                    android:layout_marginTop="2dp"
                    android:contentDescription="@null"
                    android:scaleType="fitCenter"
                    android:visibility="gone" />
            </LinearLayout>

            <!-- مساحة فارغة واسعة لإظهار القبة والمئذنتين وعبارة ميقات من الخلفية بالكامل دون أي تغطية -->
            <TextView
                android:layout_width="0dp"
                android:layout_height="match_parent"
                android:layout_weight="1.28" />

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
                    android:ellipsize="end"
                    android:includeFontPadding="false"
                    android:maxLines="1"
                    android:singleLine="true"
                    android:text="متبقي"
                    android:textColor="${accentColor}"
                    android:textSize="13.5dp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/txt_remaining_time"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="2dp"
                    android:includeFontPadding="false"
                    android:layoutDirection="ltr"
                    android:maxLines="1"
                    android:singleLine="true"
                    android:text="-02:38"
                    android:textColor="${primaryText}"
                    android:textDirection="ltr"
                    android:textSize="18dp"
                    android:textStyle="bold" />

                <ImageView
                    android:id="@+id/iv_remaining_time_blur"
                    android:layout_width="60dp"
                    android:layout_height="20dp"
                    android:layout_marginTop="2dp"
                    android:contentDescription="@null"
                    android:scaleType="fitCenter"
                    android:visibility="gone" />
            </LinearLayout>
        </LinearLayout>

        <!-- شريط التقدم الذهبي أسفل عبارة ميقات بمسافة مريحة -->
        <ProgressBar
            android:id="@+id/widget_progress"
            style="?android:attr/progressBarStyleHorizontal"
            android:layout_width="match_parent"
            android:layout_height="5dp"
            android:layout_marginTop="2dp"
            android:layout_marginBottom="4dp"
            android:max="100"
            android:progress="65"
            android:progressDrawable="@drawable/widget_progress_gold" />

        <!-- جدول الصلوات (عمودان) مضغوط وأنيق في الثلث السفلي أسفل عبارة ميقات -->
        <!-- من اليمين إلى اليسار: الفجر، الشروق، الظهر يميناً | العصر، المغرب، العشاء يساراً -->
        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1.00"
            android:orientation="horizontal">

            <!-- العمود الأيمن: الفجر، الشروق، الظهر -->
            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="match_parent"
                android:layout_weight="1"
                android:layout_marginEnd="4dp"
                android:orientation="vertical">

                <LinearLayout
                    android:id="@+id/row_fajr"
                    android:layout_width="match_parent"
                    android:layout_height="0dp"
                    android:layout_weight="1"
                    android:layout_marginTop="1.5dp"
                    android:layout_marginBottom="1.5dp"
                    android:gravity="center_vertical"
                    android:orientation="horizontal"
                    android:paddingStart="7dp"
                    android:paddingEnd="7dp">
                    <TextView android:id="@+id/lbl_fajr" android:layout_width="0dp" android:layout_height="match_parent" android:layout_weight="1" android:ellipsize="end" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="الفجر" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <TextView android:id="@+id/time_fajr" android:layout_width="wrap_content" android:layout_height="match_parent" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="05:42" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <ImageView android:id="@+id/iv_time_fajr_blur" android:layout_width="44dp" android:layout_height="15dp" android:contentDescription="@null" android:scaleType="fitCenter" android:visibility="gone" />
                </LinearLayout>

                <LinearLayout
                    android:id="@+id/row_sunrise"
                    android:layout_width="match_parent"
                    android:layout_height="0dp"
                    android:layout_weight="1"
                    android:layout_marginTop="1.5dp"
                    android:layout_marginBottom="1.5dp"
                    android:gravity="center_vertical"
                    android:orientation="horizontal"
                    android:paddingStart="7dp"
                    android:paddingEnd="7dp">
                    <TextView android:id="@+id/lbl_sunrise" android:layout_width="0dp" android:layout_height="match_parent" android:layout_weight="1" android:ellipsize="end" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="الشروق" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <TextView android:id="@+id/time_sunrise" android:layout_width="wrap_content" android:layout_height="match_parent" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="07:18" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <ImageView android:id="@+id/iv_time_sunrise_blur" android:layout_width="44dp" android:layout_height="15dp" android:contentDescription="@null" android:scaleType="fitCenter" android:visibility="gone" />
                </LinearLayout>

                <LinearLayout
                    android:id="@+id/row_dhuhr"
                    android:layout_width="match_parent"
                    android:layout_height="0dp"
                    android:layout_weight="1"
                    android:layout_marginTop="1.5dp"
                    android:layout_marginBottom="1.5dp"
                    android:gravity="center_vertical"
                    android:orientation="horizontal"
                    android:paddingStart="7dp"
                    android:paddingEnd="7dp">
                    <TextView android:id="@+id/lbl_dhuhr" android:layout_width="0dp" android:layout_height="match_parent" android:layout_weight="1" android:ellipsize="end" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="الظهر" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <TextView android:id="@+id/time_dhuhr" android:layout_width="wrap_content" android:layout_height="match_parent" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="12:35" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <ImageView android:id="@+id/iv_time_dhuhr_blur" android:layout_width="44dp" android:layout_height="15dp" android:contentDescription="@null" android:scaleType="fitCenter" android:visibility="gone" />
                </LinearLayout>
            </LinearLayout>

            <!-- العمود الأيسر: العصر، المغرب، العشاء -->
            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="match_parent"
                android:layout_weight="1"
                android:layout_marginStart="4dp"
                android:orientation="vertical">

                <LinearLayout
                    android:id="@+id/row_asr"
                    android:layout_width="match_parent"
                    android:layout_height="0dp"
                    android:layout_weight="1"
                    android:layout_marginTop="1.5dp"
                    android:layout_marginBottom="1.5dp"
                    android:background="${pillDrawable}"
                    android:gravity="center_vertical"
                    android:orientation="horizontal"
                    android:paddingStart="7dp"
                    android:paddingEnd="7dp">
                    <TextView android:id="@+id/lbl_asr" android:layout_width="0dp" android:layout_height="match_parent" android:layout_weight="1" android:ellipsize="end" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="العصر" android:textColor="#FFFFFF" android:textSize="12dp" android:textStyle="bold" />
                    <TextView android:id="@+id/time_asr" android:layout_width="wrap_content" android:layout_height="match_parent" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="15:13" android:textColor="#FFFFFF" android:textSize="12dp" android:textStyle="bold" />
                    <ImageView android:id="@+id/iv_time_asr_blur" android:layout_width="44dp" android:layout_height="15dp" android:contentDescription="@null" android:scaleType="fitCenter" android:visibility="gone" />
                </LinearLayout>

                <LinearLayout
                    android:id="@+id/row_maghrib"
                    android:layout_width="match_parent"
                    android:layout_height="0dp"
                    android:layout_weight="1"
                    android:layout_marginTop="1.5dp"
                    android:layout_marginBottom="1.5dp"
                    android:gravity="center_vertical"
                    android:orientation="horizontal"
                    android:paddingStart="7dp"
                    android:paddingEnd="7dp">
                    <TextView android:id="@+id/lbl_maghrib" android:layout_width="0dp" android:layout_height="match_parent" android:layout_weight="1" android:ellipsize="end" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="المغرب" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <TextView android:id="@+id/time_maghrib" android:layout_width="wrap_content" android:layout_height="match_parent" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="17:38" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <ImageView android:id="@+id/iv_time_maghrib_blur" android:layout_width="44dp" android:layout_height="15dp" android:contentDescription="@null" android:scaleType="fitCenter" android:visibility="gone" />
                </LinearLayout>

                <LinearLayout
                    android:id="@+id/row_isha"
                    android:layout_width="match_parent"
                    android:layout_height="0dp"
                    android:layout_weight="1"
                    android:layout_marginTop="1.5dp"
                    android:layout_marginBottom="1.5dp"
                    android:gravity="center_vertical"
                    android:orientation="horizontal"
                    android:paddingStart="7dp"
                    android:paddingEnd="7dp">
                    <TextView android:id="@+id/lbl_isha" android:layout_width="0dp" android:layout_height="match_parent" android:layout_weight="1" android:ellipsize="end" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="العشاء" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <TextView android:id="@+id/time_isha" android:layout_width="wrap_content" android:layout_height="match_parent" android:gravity="center_vertical" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:text="19:05" android:textColor="${primaryText}" android:textSize="12dp" android:textStyle="bold" />
                    <ImageView android:id="@+id/iv_time_isha_blur" android:layout_width="44dp" android:layout_height="15dp" android:contentDescription="@null" android:scaleType="fitCenter" android:visibility="gone" />
                </LinearLayout>
            </LinearLayout>
        </LinearLayout>

        <!-- شريط الاختصارات السفلي: أزرار أنيقة ومضغوطة تفتح صفحاتها المخصصة مباشرة -->
        <LinearLayout
            android:id="@+id/widget_nav_bar"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="4dp"
            android:gravity="center"
            android:orientation="horizontal">

            <TextView android:id="@+id/nav_tasbih" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:layout_margin="2dp" android:background="${navChipBg}" android:ellipsize="end" android:gravity="center" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:paddingTop="4dp" android:paddingBottom="4dp" android:paddingStart="2dp" android:paddingEnd="2dp" android:text="📿 المسبحة" android:textColor="${navText}" android:textSize="10.5dp" android:textStyle="bold" />
            <TextView android:id="@+id/nav_calendar" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:layout_margin="2dp" android:background="${navChipBg}" android:ellipsize="end" android:gravity="center" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:paddingTop="4dp" android:paddingBottom="4dp" android:paddingStart="2dp" android:paddingEnd="2dp" android:text="📅 التقويم" android:textColor="${navText}" android:textSize="10.5dp" android:textStyle="bold" />
            <TextView android:id="@+id/nav_adhkar" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:layout_margin="2dp" android:background="${navChipBg}" android:ellipsize="end" android:gravity="center" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:paddingTop="4dp" android:paddingBottom="4dp" android:paddingStart="2dp" android:paddingEnd="2dp" android:text="🌙 الأذكار" android:textColor="${navText}" android:textSize="10.5dp" android:textStyle="bold" />
            <TextView android:id="@+id/nav_qibla" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:layout_margin="2dp" android:background="${navChipBg}" android:ellipsize="end" android:gravity="center" android:includeFontPadding="false" android:maxLines="1" android:singleLine="true" android:paddingTop="4dp" android:paddingBottom="4dp" android:paddingStart="2dp" android:paddingEnd="2dp" android:text="🧭 القبلة" android:textColor="${navText}" android:textSize="10.5dp" android:textStyle="bold" />
        </LinearLayout>
    </LinearLayout>
</RelativeLayout>
`;
}

// التخطيط الرئيسي (الكلاسيكي)
fs.writeFileSync(path.join(layoutDir, 'widget_miqat_large.xml'), buildWidgetLayoutXml({
  bgDrawable: '@drawable/widget_bg_emerald',
  pillDrawable: '@drawable/widget_pill_emerald',
  isLight: false
}));

// تخطيط المعاينة الكاملة للويجت الناعم في صفحة اختيار الويجت
fs.writeFileSync(path.join(layoutDir, 'widget_miqat_soft_preview.xml'), buildWidgetLayoutXml({
  bgDrawable: '@drawable/widget_bg_pearl',
  pillDrawable: '@drawable/widget_pill_pearl',
  isLight: true
}));

// ============================================================
// 4. إنشاء ملفات إعدادات الويجتين (مع previewLayout)
// ============================================================
const xmlDir = path.join(resDir, 'xml');
ensureDir(xmlDir);

// ويجت 1: ميقات – كلاسيكي
fs.writeFileSync(path.join(xmlDir, 'miqat_widget_classic_info.xml'), `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:configure="com.miqat.app.MiqatWidgetConfigActivity"
    android:initialLayout="@layout/widget_miqat_large"
    android:previewLayout="@layout/widget_miqat_large"
    android:previewImage="@drawable/widget_bg_emerald"
    android:minWidth="250dp"
    android:minHeight="250dp"
    android:targetCellWidth="4"
    android:targetCellHeight="4"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen"
    android:widgetFeatures="reconfigurable" />
`);

// ويجت 2: ميقات – لمسة ناعمة
fs.writeFileSync(path.join(xmlDir, 'miqat_widget_soft_info.xml'), `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:configure="com.miqat.app.MiqatWidgetConfigActivity"
    android:initialLayout="@layout/widget_miqat_soft_preview"
    android:previewLayout="@layout/widget_miqat_soft_preview"
    android:previewImage="@drawable/widget_bg_pearl"
    android:minWidth="250dp"
    android:minHeight="250dp"
    android:targetCellWidth="4"
    android:targetCellHeight="4"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen"
    android:widgetFeatures="reconfigurable" />
`);

// ============================================================
// 5. إنشاء كلاسات Java للويجتين (مع دعم السهم الأيمن والأيسر للتنقل بين الثيمات)
// ============================================================
const javaDir = path.join(androidMain, 'java', ...pkgName.split('.'));
ensureDir(javaDir);

fs.writeFileSync(path.join(javaDir, 'MiqatWidgetHelper.java'), `package ${pkgName};

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

public class MiqatWidgetHelper {

    public static final String PREFS_NAME = "MiqatWidgetPrefs";

    private static float clamp(float val, float minVal, float maxVal) {
        return Math.max(minVal, Math.min(maxVal, val));
    }

    private static int dp(Context ctx, int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, ctx.getResources().getDisplayMetrics()));
    }

    public static void renderWidget(
            Context context,
            AppWidgetManager manager,
            int appWidgetId,
            Class<?> providerClass,
            String nextAction,
            String prevAction,
            int requestCodeBase,
            int bgResId,
            int pillResId,
            boolean isLightMode,
            String accentHex
    ) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_miqat_large);

        int lockStage = 0;
        try {
            lockStage = MiqatAdaptiveWidgetProvider.getWidgetLockStage(context);
        } catch (Throwable ignored) {}
        boolean freeLocked = lockStage >= 1;
        boolean fullTimeLocked = lockStage >= 2;

        // الخلفية
        views.setImageViewResource(R.id.widget_bg, bgResId);

        // قراءة أبعاد الويجت الفعلية لتأقلم أحجام النصوص والأرقام أوتوماتيكياً دون قصّ أو تداخل
        Bundle opts = manager.getAppWidgetOptions(appWidgetId);
        int minW = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) : 0;
        int maxW = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0) : 0;
        int minH = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) : 0;
        int maxH = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0) : 0;
        boolean isLand = context.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int effW = isLand ? (maxW > 0 ? maxW : minW) : (minW > 0 ? minW : maxW);
        int effH = isLand ? (minH > 0 ? minH : maxH) : (maxH > 0 ? maxH : minH);
        if (effW <= 0) effW = 310;
        if (effH <= 0) effH = 290;

        int padH = Math.round(clamp(effW * 0.032f, 6f, 12f));
        int padV = Math.round(clamp(effH * 0.024f, 4f, 9f));
        views.setViewPadding(R.id.widget_content_root, dp(context, padH), dp(context, padV), dp(context, padH), dp(context, padV));

        boolean showHijri = effH >= 195;
        boolean showNav = effH >= 175;
        views.setViewVisibility(R.id.txt_hijri_date, showHijri ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_nav_bar, showNav ? View.VISIBLE : View.GONE);

        float topH = showHijri ? 34f : 22f;
        float navH = showNav ? 26f : 0f;
        float progressH = 10f;
        float usableMidAndGrid = Math.max(84f, effH * 0.94f - (padV * 2f) - topH - progressH - navH);
        float gridH = usableMidAndGrid * (1.00f / 2.74f);
        float rowH = Math.max(14f, gridH / 3f);

        int midTopPad = Math.round(clamp((usableMidAndGrid * (1.74f / 2.74f)) * 0.12f, 4f, 18f));
        views.setViewPadding(R.id.widget_mid_section, 0, dp(context, midTopPad), 0, 0);

        float colW = Math.max(70f, (effW - (padH * 2f) - 10f) / 2f);
        int rowPadH = Math.round(clamp(colW * 0.055f, 5f, 9f));
        float rowTextDp = clamp(Math.min((rowH - 3f) * 0.56f, (colW - (rowPadH * 2f) - 6f) / 7.8f), 8.5f, 14.5f);
        float locDp = clamp(Math.min(effW / 24.5f, effH / 22.0f), 9.5f, 13.5f);
        float hijriDp = clamp(locDp * 0.86f, 8.5f, 11.5f);
        float themeBtnDp = clamp(locDp * 0.86f, 8.5f, 11.5f);
        float nextNameDp = clamp(Math.min(effW / 22.0f, effH / 20.0f), 10.0f, 15.0f);
        float nextTimeDp = clamp(nextNameDp * 1.32f, 13.0f, 20.5f);
        float navDp = clamp(Math.min(effW / 29.0f, 11.5f), 8.5f, 11.5f);

        views.setTextViewTextSize(R.id.txt_location_date, TypedValue.COMPLEX_UNIT_DIP, locDp);
        views.setTextViewTextSize(R.id.txt_hijri_date, TypedValue.COMPLEX_UNIT_DIP, hijriDp);
        views.setTextViewTextSize(R.id.btn_change_theme, TypedValue.COMPLEX_UNIT_DIP, themeBtnDp);
        views.setTextViewTextSize(R.id.btn_prev_theme, TypedValue.COMPLEX_UNIT_DIP, themeBtnDp + 2.5f);
        views.setTextViewTextSize(R.id.btn_next_theme, TypedValue.COMPLEX_UNIT_DIP, themeBtnDp + 2.5f);
        views.setTextViewTextSize(R.id.txt_next_name, TypedValue.COMPLEX_UNIT_DIP, nextNameDp);
        views.setTextViewTextSize(R.id.txt_next_time, TypedValue.COMPLEX_UNIT_DIP, nextTimeDp);
        views.setTextViewTextSize(R.id.lbl_remaining, TypedValue.COMPLEX_UNIT_DIP, nextNameDp);
        views.setTextViewTextSize(R.id.txt_remaining_time, TypedValue.COMPLEX_UNIT_DIP, nextTimeDp);

        int primaryText = Color.parseColor(isLightMode ? "#3D242C" : "#FFFFFF");
        int secondaryText = Color.parseColor(isLightMode ? "#6B4E57" : "#D9FFFFFF");
        int navText = Color.parseColor(isLightMode ? "#4A2E37" : "#F0FFFFFF");
        int accentColor = Color.parseColor(accentHex);

        // زر "غير اللون" والأسهم
        views.setInt(R.id.btn_theme_container, "setBackgroundResource",
                isLightMode ? R.drawable.widget_btn_theme_light : R.drawable.widget_btn_theme);
        views.setTextColor(R.id.btn_change_theme, primaryText);
        views.setTextColor(R.id.btn_prev_theme, accentColor);
        views.setTextColor(R.id.btn_next_theme, accentColor);

        // البيانات النصية
        views.setTextViewText(R.id.txt_location_date, prefs.getString("location_date", "ميقات • مواقيت الصلاة"));
        views.setTextColor(R.id.txt_location_date, primaryText);

        views.setTextViewText(R.id.txt_hijri_date, prefs.getString("hijri_date", "٢٤ جمادى الآخرة ١٤٤٨ هـ"));
        views.setTextColor(R.id.txt_hijri_date, secondaryText);

        views.setTextViewText(R.id.txt_next_name, prefs.getString("next_name", "العصر"));
        views.setTextColor(R.id.txt_next_name, accentColor);

        views.setTextColor(R.id.lbl_remaining, accentColor);
        views.setProgressBar(R.id.widget_progress, 100, prefs.getInt("progress_pct", 65), false);

        if (fullTimeLocked) {
            views.setViewVisibility(R.id.txt_next_time, View.GONE);
            views.setViewVisibility(R.id.iv_next_time_blur, View.VISIBLE);
            try {
                Bitmap bNext = MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("12:41", 120, 38, primaryText);
                views.setImageViewBitmap(R.id.iv_next_time_blur, bNext);
            } catch (Throwable ignored) {}
        } else {
            views.setViewVisibility(R.id.txt_next_time, View.VISIBLE);
            views.setViewVisibility(R.id.iv_next_time_blur, View.GONE);
            views.setTextViewText(R.id.txt_next_time, prefs.getString("next_time", "15:13"));
            views.setTextColor(R.id.txt_next_time, primaryText);
        }

        if (freeLocked) {
            views.setViewVisibility(R.id.txt_remaining_time, View.GONE);
            views.setViewVisibility(R.id.iv_remaining_time_blur, View.VISIBLE);
            try {
                Bitmap bRem = MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("-00:45", 120, 38, primaryText);
                views.setImageViewBitmap(R.id.iv_remaining_time_blur, bRem);
            } catch (Throwable ignored) {}
        } else {
            views.setViewVisibility(R.id.txt_remaining_time, View.VISIBLE);
            views.setViewVisibility(R.id.iv_remaining_time_blur, View.GONE);
            String remTxt = prefs.getString("remaining_time", "-02:38");
            if (remTxt != null && !remTxt.isEmpty() && !remTxt.startsWith("-") && !remTxt.startsWith("−")) {
                remTxt = "-" + remTxt;
            }
            views.setTextViewText(R.id.txt_remaining_time, remTxt != null ? remTxt : "-02:38");
            views.setTextColor(R.id.txt_remaining_time, primaryText);
        }

        // أوقات الصلوات
        views.setTextViewText(R.id.time_fajr, prefs.getString("fajr", "05:42"));
        views.setTextViewText(R.id.time_sunrise, prefs.getString("sunrise", "07:18"));
        views.setTextViewText(R.id.time_dhuhr, prefs.getString("dhuhr", "12:35"));
        views.setTextViewText(R.id.time_asr, prefs.getString("asr", "15:13"));
        views.setTextViewText(R.id.time_maghrib, prefs.getString("maghrib", "17:38"));
        views.setTextViewText(R.id.time_isha, prefs.getString("isha", "19:05"));

        // تلوين صفوف الصلوات وتمييز الصلاة القادمة + دعم التضبيب في المرحلة 2 و 3
        String activeKey = prefs.getString("active_prayer", "asr");
        int[] rowIds = {R.id.row_fajr, R.id.row_sunrise, R.id.row_dhuhr, R.id.row_asr, R.id.row_maghrib, R.id.row_isha};
        int[] lblIds = {R.id.lbl_fajr, R.id.lbl_sunrise, R.id.lbl_dhuhr, R.id.lbl_asr, R.id.lbl_maghrib, R.id.lbl_isha};
        int[] timeIds = {R.id.time_fajr, R.id.time_sunrise, R.id.time_dhuhr, R.id.time_asr, R.id.time_maghrib, R.id.time_isha};
        int[] blurIds = {R.id.iv_time_fajr_blur, R.id.iv_time_sunrise_blur, R.id.iv_time_dhuhr_blur, R.id.iv_time_asr_blur, R.id.iv_time_maghrib_blur, R.id.iv_time_isha_blur};
        String[] keys = {"fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"};

        Bitmap sharedBlurRow = null;
        Bitmap sharedBlurActive = null;
        if (freeLocked) {
            try { sharedBlurRow = MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("05:42", 104, 32, primaryText); } catch (Throwable ignored) {}
        }
        if (fullTimeLocked) {
            try { sharedBlurActive = MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("15:13", 104, 32, Color.WHITE); } catch (Throwable ignored) {}
        }

        int inactiveRowBg = isLightMode ? R.drawable.widget_row_light : R.drawable.widget_row_dark;
        for (int i = 0; i < rowIds.length; i++) {
            boolean isActive = keys[i].equals(activeKey);
            views.setInt(rowIds[i], "setBackgroundResource", isActive ? pillResId : inactiveRowBg);
            int rowTextColor = isActive ? Color.WHITE : primaryText;
            views.setViewPadding(rowIds[i], dp(context, rowPadH), 0, dp(context, rowPadH), 0);
            views.setTextViewTextSize(lblIds[i], TypedValue.COMPLEX_UNIT_DIP, rowTextDp);
            views.setTextViewTextSize(timeIds[i], TypedValue.COMPLEX_UNIT_DIP, rowTextDp);
            views.setTextColor(lblIds[i], rowTextColor);
            views.setTextColor(timeIds[i], rowTextColor);

            boolean shouldBlur = (freeLocked && !isActive) || (fullTimeLocked && isActive);
            if (shouldBlur) {
                views.setViewVisibility(timeIds[i], View.GONE);
                views.setViewVisibility(blurIds[i], View.VISIBLE);
                Bitmap bmp = isActive ? sharedBlurActive : sharedBlurRow;
                if (bmp != null) views.setImageViewBitmap(blurIds[i], bmp);
            } else {
                views.setViewVisibility(timeIds[i], View.VISIBLE);
                views.setViewVisibility(blurIds[i], View.GONE);
            }
        }

        // شريط الاختصارات السفلي
        int[] navIds = {R.id.nav_tasbih, R.id.nav_calendar, R.id.nav_adhkar, R.id.nav_qibla};
        String[] navTargets = {"tasbih", "calendar", "adhkar", "qibla"};
        int navChipRes = isLightMode ? R.drawable.widget_nav_chip_light : R.drawable.widget_nav_chip;
        int navPadV = Math.round(clamp(effH * 0.014f, 2f, 5f));
        for (int navId : navIds) {
            views.setTextViewTextSize(navId, TypedValue.COMPLEX_UNIT_DIP, navDp);
            views.setViewPadding(navId, dp(context, 2), dp(context, navPadV), dp(context, 2), dp(context, navPadV));
            views.setTextColor(navId, navText);
            views.setInt(navId, "setBackgroundResource", navChipRes);
        }

        // ربط فتح شاشة التخصيص الموحّدة عند النقر على الترويسة أو العناصر المقفولة
        String wType = providerClass.getSimpleName().contains("Soft") ? "soft" : "classic";
        Intent cfgIntent = new Intent(context, MiqatWidgetConfigActivity.class);
        cfgIntent.setData(Uri.parse("miqat://widget/config/" + wType + "/" + appWidgetId));
        cfgIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        cfgIntent.putExtra("miqat_widget_type", wType);
        cfgIntent.putExtra("miqat_from_app", true);
        cfgIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent cfgPi = PendingIntent.getActivity(
                context, requestCodeBase + 40, cfgIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.txt_location_date, cfgPi);
        views.setOnClickPendingIntent(R.id.iv_remaining_time_blur, cfgPi);
        views.setOnClickPendingIntent(R.id.iv_next_time_blur, cfgPi);
        for (int bId : blurIds) {
            views.setOnClickPendingIntent(bId, cfgPi);
        }

        // ربط زر "غير اللون" والسهم الأيسر (التالي)
        Intent nextIntent = new Intent(context, providerClass);
        nextIntent.setAction(nextAction);
        PendingIntent nextPending = PendingIntent.getBroadcast(
            context, requestCodeBase, nextIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.btn_change_theme, freeLocked ? cfgPi : nextPending);
        views.setOnClickPendingIntent(R.id.btn_next_theme, freeLocked ? cfgPi : nextPending);

        // ربط السهم الأيمن (السابق)
        Intent prevIntent = new Intent(context, providerClass);
        prevIntent.setAction(prevAction);
        PendingIntent prevPending = PendingIntent.getBroadcast(
            context, requestCodeBase + 1, prevIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.btn_prev_theme, freeLocked ? cfgPi : prevPending);

        // ربط كل اختصار سفلي بفتح صفحته المخصصة مباشرة داخل التطبيق (Deep Link)
        for (int i = 0; i < navIds.length; i++) {
            Intent openIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            if (openIntent != null) {
                openIntent.setData(Uri.parse("miqat://open/" + navTargets[i]));
                openIntent.putExtra("miqat_target_page", navTargets[i]);
                openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent openPending = PendingIntent.getActivity(
                    context, requestCodeBase + 10 + i, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                views.setOnClickPendingIntent(navIds[i], openPending);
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
import android.os.Bundle;

public class MiqatWidgetClassicProvider extends AppWidgetProvider {

    public static final String ACTION_NEXT_CLASSIC = "${pkgName}.ACTION_NEXT_CLASSIC";
    public static final String ACTION_PREV_CLASSIC = "${pkgName}.ACTION_PREV_CLASSIC";
    private static final String KEY_THEME_CLASSIC = "theme_index_classic";
    private static final String KEY_ALLOWED_CLASSIC = "allowed_themes_classic";
    private static final String KEY_CYCLE_TS_CLASSIC = "cycle_ts_classic";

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

    private static int[] getAllowedIndices(SharedPreferences prefs) {
        String csv = prefs.getString(KEY_ALLOWED_CLASSIC, "0,1,2,3");
        java.util.ArrayList<Integer> list = new java.util.ArrayList<>();
        if (csv != null && !csv.trim().isEmpty()) {
            for (String s : csv.split(",")) {
                try {
                    int v = Integer.parseInt(s.trim());
                    if (v >= 0 && v < BG_DRAWABLES.length && !list.contains(v)) list.add(v);
                } catch (Exception ignored) {}
            }
        }
        if (list.isEmpty()) {
            for (int i = 0; i < BG_DRAWABLES.length; i++) list.add(i);
        }
        int[] out = new int[list.size()];
        for (int i = 0; i < list.size(); i++) out[i] = list.get(i);
        return out;
    }

    private static int stepAllowed(SharedPreferences prefs, int delta, boolean manual) {
        int[] allowed = getAllowedIndices(prefs);
        int cur = prefs.getInt(KEY_THEME_CLASSIC, allowed[0]);
        int pos = -1;
        for (int i = 0; i < allowed.length; i++) {
            if (allowed[i] == cur) { pos = i; break; }
        }
        if (pos == -1) {
            int first = allowed[0];
            prefs.edit().putInt(KEY_THEME_CLASSIC, first).apply();
            return first;
        }
        if (allowed.length <= 1) return allowed[0];
        long now = System.currentTimeMillis();
        long last = prefs.getLong(KEY_CYCLE_TS_CLASSIC, 0L);
        if (!manual && (now - last) < 18L * 60L * 1000L) return allowed[pos];
        int nextPos = (pos + delta + allowed.length) % allowed.length;
        int nextTheme = allowed[nextPos];
        prefs.edit()
                .putInt(KEY_THEME_CLASSIC, nextTheme)
                .putLong(KEY_CYCLE_TS_CLASSIC, now)
                .apply();
        return nextTheme;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getSharedPreferences(MiqatWidgetHelper.PREFS_NAME, Context.MODE_PRIVATE);
        int idx = stepAllowed(prefs, 1, false);

        for (int appWidgetId : appWidgetIds) {
            MiqatWidgetHelper.renderWidget(
                context,
                appWidgetManager,
                appWidgetId,
                MiqatWidgetClassicProvider.class,
                ACTION_NEXT_CLASSIC,
                ACTION_PREV_CLASSIC,
                100,
                BG_DRAWABLES[idx],
                PILL_DRAWABLES[idx],
                false,
                "#E5B85B"
            );
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        onUpdate(context, appWidgetManager, new int[]{ appWidgetId });
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (ACTION_NEXT_CLASSIC.equals(action) || ACTION_PREV_CLASSIC.equals(action)) {
            SharedPreferences prefs = context.getSharedPreferences(MiqatWidgetHelper.PREFS_NAME, Context.MODE_PRIVATE);
            int delta = ACTION_NEXT_CLASSIC.equals(action) ? 1 : -1;
            stepAllowed(prefs, delta, true);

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
import android.os.Bundle;

public class MiqatWidgetSoftProvider extends AppWidgetProvider {

    public static final String ACTION_NEXT_SOFT = "${pkgName}.ACTION_NEXT_SOFT";
    public static final String ACTION_PREV_SOFT = "${pkgName}.ACTION_PREV_SOFT";
    private static final String KEY_THEME_SOFT = "theme_index_soft";
    private static final String KEY_ALLOWED_SOFT = "allowed_themes_soft";
    private static final String KEY_CYCLE_TS_SOFT = "cycle_ts_soft";

    private static final int[] BG_DRAWABLES = new int[]{
        R.drawable.widget_bg_pearl,
        R.drawable.widget_bg_lavender,
        R.drawable.widget_bg_rose,
        R.drawable.widget_bg_mint
    };

    private static final int[] PILL_DRAWABLES = new int[]{
        R.drawable.widget_pill_pearl,
        R.drawable.widget_pill_lavender,
        R.drawable.widget_pill_rose,
        R.drawable.widget_pill_mint
    };

    private static final boolean[] IS_LIGHT = new boolean[]{
        true,   // اللؤلؤي الناعم (خلفية فاتحة)
        true,   // اللافندر الناعم (خلفية فاتحة)
        true,   // العسلي الذهبي الناعم (خلفية فاتحة)
        true    // السماوي الناعم (خلفية فاتحة)
    };

    private static final String[] ACCENT_COLORS = new String[]{
        "#7C2D2B", // عنابي دافئ للؤلؤي
        "#5B21B6", // بنفسجي داكن للافندر
        "#1E3A8A", // كحلي ملكي للعسلي الذهبي
        "#0F5257"  // فيروزي داكن للسماوي الناعم
    };

    private static int[] getAllowedIndices(SharedPreferences prefs) {
        String csv = prefs.getString(KEY_ALLOWED_SOFT, "0,1,2,3");
        java.util.ArrayList<Integer> list = new java.util.ArrayList<>();
        if (csv != null && !csv.trim().isEmpty()) {
            for (String s : csv.split(",")) {
                try {
                    int v = Integer.parseInt(s.trim());
                    if (v >= 0 && v < BG_DRAWABLES.length && !list.contains(v)) list.add(v);
                } catch (Exception ignored) {}
            }
        }
        if (list.isEmpty()) {
            for (int i = 0; i < BG_DRAWABLES.length; i++) list.add(i);
        }
        int[] out = new int[list.size()];
        for (int i = 0; i < list.size(); i++) out[i] = list.get(i);
        return out;
    }

    private static int stepAllowed(SharedPreferences prefs, int delta, boolean manual) {
        int[] allowed = getAllowedIndices(prefs);
        int cur = prefs.getInt(KEY_THEME_SOFT, allowed[0]);
        int pos = -1;
        for (int i = 0; i < allowed.length; i++) {
            if (allowed[i] == cur) { pos = i; break; }
        }
        if (pos == -1) {
            int first = allowed[0];
            prefs.edit().putInt(KEY_THEME_SOFT, first).apply();
            return first;
        }
        if (allowed.length <= 1) return allowed[0];
        long now = System.currentTimeMillis();
        long last = prefs.getLong(KEY_CYCLE_TS_SOFT, 0L);
        if (!manual && (now - last) < 18L * 60L * 1000L) return allowed[pos];
        int nextPos = (pos + delta + allowed.length) % allowed.length;
        int nextTheme = allowed[nextPos];
        prefs.edit()
                .putInt(KEY_THEME_SOFT, nextTheme)
                .putLong(KEY_CYCLE_TS_SOFT, now)
                .apply();
        return nextTheme;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getSharedPreferences(MiqatWidgetHelper.PREFS_NAME, Context.MODE_PRIVATE);
        int idx = stepAllowed(prefs, 1, false);

        for (int appWidgetId : appWidgetIds) {
            MiqatWidgetHelper.renderWidget(
                context,
                appWidgetManager,
                appWidgetId,
                MiqatWidgetSoftProvider.class,
                ACTION_NEXT_SOFT,
                ACTION_PREV_SOFT,
                200,
                BG_DRAWABLES[idx],
                PILL_DRAWABLES[idx],
                IS_LIGHT[idx],
                ACCENT_COLORS[idx]
            );
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        onUpdate(context, appWidgetManager, new int[]{ appWidgetId });
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (ACTION_NEXT_SOFT.equals(action) || ACTION_PREV_SOFT.equals(action)) {
            SharedPreferences prefs = context.getSharedPreferences(MiqatWidgetHelper.PREFS_NAME, Context.MODE_PRIVATE);
            int delta = ACTION_NEXT_SOFT.equals(action) ? 1 : -1;
            stepAllowed(prefs, delta, true);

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
                <action android:name="${pkgName}.ACTION_NEXT_CLASSIC" />
                <action android:name="${pkgName}.ACTION_PREV_CLASSIC" />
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
                <action android:name="${pkgName}.ACTION_NEXT_SOFT" />
                <action android:name="${pkgName}.ACTION_PREV_SOFT" />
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
console.log('🎉 تم إعداد ويجت ميقات (كلاسيكي + لمسة ناعمة) بتصميم متناسق وأنيق بنجاح تام!');
