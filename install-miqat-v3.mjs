/**
 * install-miqat-v3.mjs (Clean Edition)
 * سكربت تنصيب تلقائي صافٍ وموحّد لتطبيق ميقات:
 * 1) يركّب الـ 5 Widgets الجديدة وإضافتي الصوت (MiqatAudioPlugin) والموقع (MiqatLocationPlugin).
 * 2) يربط زر العودة الفعلي للهاتف (OnBackPressedCallback) في MainActivity.java مباشرة مع الواجهة.
 * 3) يحمّل ويدمج كامل القرآن الكريم بالخط العثماني (114 سورة / 6236 آية) + خط Amiri Quran داخل التطبيق للعمل دون إنترنت.
 * 4) يحقن جسر الأندرويد وملف التشغيل النظيف (الأذان، الـ GPS، الـ 5 Widgets، وتعديل مواقيت الصلاة بالدقائق مع تأثير الإلغاء الغباري) مرة واحدة فقط دون أي تكرار أو تراكم.
 */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const SRC = path.resolve("miqat_v3");
const ANDROID_MAIN = path.resolve("android/app/src/main");
const MANIFEST = path.join(ANDROID_MAIN, "AndroidManifest.xml");
const JAVA_PKG_DIR = path.join(ANDROID_MAIN, "java/com/miqat/app");
const MAIN_ACTIVITY = path.join(JAVA_PKG_DIR, "MainActivity.java");
const WEB_DIR = fs.existsSync(path.resolve("www")) ? path.resolve("www") : path.resolve("public");

function copyRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, entry.name);
    const d = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyRecursive(s, d);
    } else if (!entry.name.endsWith(".txt")) {
      fs.copyFileSync(s, d);
    }
  }
}

async function fetchWithRetry(url, retries = 3) {
  let lastErr = null;
  for (let i = 1; i <= retries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (err) {
      lastErr = err;
      console.warn(`   محاولة ${i}/${retries} فشلت لـ ${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
  throw lastErr;
}

// ---------- 1) نسخ ملفات الموارد والـ Java من miqat_v3 ----------
console.log("==> [1/6] نسخ موارد الـ 5 Widgets وملفات Java...");
copyRecursive(path.join(SRC, "res"), path.join(ANDROID_MAIN, "res"));
copyRecursive(path.join(SRC, "java"), path.join(ANDROID_MAIN, "java"));

// تحويل PrayerWidgetProvider القديم ليحدّث الـ 5 Widgets الجديدة
fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
fs.writeFileSync(
  path.join(JAVA_PKG_DIR, "PrayerWidgetProvider.java"),
  `package com.miqat.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

public class PrayerWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        BasePrayerWidgetProvider.updateAllWidgets(context);
    }

    public static void updateAllWidgets(Context context) {
        BasePrayerWidgetProvider.updateAllWidgets(context);
    }
}
`,
  "utf8"
);

// ---------- 2) تجهيز 5 أصوات أذان في res/raw/ ----------
console.log("==> [2/6] تجهيز ملفات الأذان الـ 3 الآمنة في res/raw/...");
const rawDir = path.join(ANDROID_MAIN, "res/raw");
fs.mkdirSync(rawDir, { recursive: true });
const customAdhansDir = path.resolve("adhans");

function createMelodicWav(filePath, freqs) {
  const sampleRate = 16000;
  const noteSec = 0.55;
  const samplesPerNote = Math.floor(sampleRate * noteSec);
  const totalSamples = samplesPerNote * freqs.length;
  const buf = Buffer.alloc(44 + totalSamples * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + totalSamples * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(totalSamples * 2, 40);

  let offset = 44;
  for (const freq of freqs) {
    for (let i = 0; i < samplesPerNote; i++) {
      const t = i / sampleRate;
      const env = Math.min(1, t / 0.03) * Math.exp(-2.8 * t);
      const val = 0.45 * env * (Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(4 * Math.PI * freq * t));
      const s16 = Math.max(-32767, Math.min(32767, Math.round(val * 32767)));
      buf.writeInt16LE(s16, offset);
      offset += 2;
    }
  }
  fs.writeFileSync(filePath, buf);
}

const adhanVoices = [
  {
    id: "adhan_makkah",
    aliases: ["adhan_1", "adhan_makkah", "beautiful_adhan"],
    freqs: [293.66, 311.13, 369.99, 392.00, 440.00, 392.00]
  },
  {
    id: "adhan_madinah",
    aliases: ["adhan_2", "adhan_madinah", "33937_ejaz215"],
    freqs: [329.63, 349.23, 415.30, 440.00, 493.88, 440.00]
  },
  {
    id: "adhan_turkish",
    aliases: ["adhan_3", "adhan_turkish", "adhan_turk", "639494__sonically_sound", "adhan_5", "adhan_afasy"],
    freqs: [246.94, 293.66, 329.63, 369.99, 440.00, 293.66]
  }
];

const supportedExts = [".mp3", ".ogg", ".ogx", ".m4a", ".wav", ".flac"];
const rawSafeExts = [".mp3", ".ogg", ".m4a", ".wav", ".flac"];

function ensureFfmpegAvailable() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore", timeout: 10000 });
    return true;
  } catch (_) {}
  try {
    console.log("   جاري تثبيت ffmpeg لضغط ملفات الصوت تلقائياً...");
    execFileSync("bash", ["-c", "sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg"], { stdio: "ignore", timeout: 120000 });
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore", timeout: 10000 });
    return true;
  } catch (_) {
    return false;
  }
}

// تنظيف أي أصوات قديمة غير مستخدمة حتى يبقى حجم التطبيق خفيفاً
for (const unusedId of ["adhan_aqsa", "adhan_egypt", "adhan_afasy"]) {
  for (const ext of rawSafeExts) {
    const p = path.join(rawDir, `${unusedId}${ext}`);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
}

const existingAdhanFiles = fs.existsSync(customAdhansDir)
  ? fs.readdirSync(customAdhansDir).filter((fn) => {
      const lower = fn.toLowerCase();
      return supportedExts.some((ext) => lower.endsWith(ext));
    })
  : [];

let ffmpegReady = null;
let bundledRealCount = 0;

for (const v of adhanVoices) {
  let foundCustom = null;
  outerSearch:
  for (const alias of v.aliases) {
    const al = alias.toLowerCase();
    for (const fn of existingAdhanFiles) {
      const lower = fn.toLowerCase();
      if (lower.startsWith(al)) {
        const fullPath = path.join(customAdhansDir, fn);
        if (fs.statSync(fullPath).size > 1000) {
          const ext = path.extname(lower);
          foundCustom = { file: fullPath, ext };
          break outerSearch;
        }
      }
    }
  }

  if (foundCustom) {
    // حذف أي ملف سابق بنفس الاسم وامتداد مختلف حتى لا يحدث تعارض موارد في Android res/raw
    for (const ext of rawSafeExts) {
      const oldPath = path.join(rawDir, `${v.id}${ext}`);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    const sizeMB = fs.statSync(foundCustom.file).size / (1024 * 1024);
    // إذا كان الامتداد .ogx (ملف Ogg Vorbis من Wikimedia) نحفظه كـ .ogg نظيف لأندرويد
    const safeOutExt = foundCustom.ext === ".ogx" ? ".ogg" : foundCustom.ext;
    let finalDest = path.join(rawDir, `${v.id}${safeOutExt}`);
    let compressedOk = false;

    // ضغط أي ملف FLAC أو WAV أو أي ملف أكبر من 2 ميغابايت تلقائياً إلى MP3 خفيف (80 kbps)
    if (foundCustom.ext === ".flac" || foundCustom.ext === ".wav" || sizeMB > 2.0) {
      if (ffmpegReady === null) ffmpegReady = ensureFfmpegAvailable();
      if (ffmpegReady) {
        const mp3Out = path.join(rawDir, `${v.id}.mp3`);
        try {
          execFileSync(
            "ffmpeg",
            ["-y", "-i", foundCustom.file, "-ac", "1", "-ar", "44100", "-b:a", "80k", mp3Out],
            { stdio: "ignore", timeout: 90000 }
          );
          if (fs.existsSync(mp3Out) && fs.statSync(mp3Out).size > 5000) {
            finalDest = mp3Out;
            compressedOk = true;
            const newKB = (fs.statSync(mp3Out).size / 1024).toFixed(0);
            console.log(`   ✔ تم ضغط ودمج ${v.id}.mp3 تلقائياً (${sizeMB.toFixed(1)} MB -> ${newKB} KB)`);
          }
        } catch (_) {
          console.warn(`   ⚠ تعذر ضغط ${v.id} بـ ffmpeg، سيتم نسخه كما هو.`);
        }
      }
    }

    if (!compressedOk) {
      fs.copyFileSync(foundCustom.file, finalDest);
      console.log(`   ✔ تم دمج صوت الأذان الحقيقي: ${path.basename(finalDest)} (${sizeMB.toFixed(2)} MB)`);
    }
    bundledRealCount++;
  } else {
    const hasAny = rawSafeExts.some((ext) => fs.existsSync(path.join(rawDir, `${v.id}${ext}`)));
    if (!hasAny) {
      createMelodicWav(path.join(rawDir, `${v.id}.wav`), v.freqs);
    }
  }
}
console.log(`   إجمالي أصوات الأذان الحقيقية المدمجة من مجلد adhans/: ${bundledRealCount} / 3`);

// تحديث AdhanAlarmReceiver.java ليشغّل صوت الأذان المختار فعلياً (من الأصوات الـ 5 أو ملف الهاتف أو الرنة) في الخلفية
const alarmReceiverPath = path.join(JAVA_PKG_DIR, "AdhanAlarmReceiver.java");
fs.writeFileSync(
  alarmReceiverPath,
  `package com.miqat.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

public class AdhanAlarmReceiver extends BroadcastReceiver {
    private static final String CHANNEL_PREFIX = "miqat_adhan_v2_";

    @Override
    public void onReceive(Context context, Intent intent) {
        int prayerIndex = intent.getIntExtra("prayer_index", 0);
        String prayerName = intent.getStringExtra("prayer_name");
        String prayerTime = intent.getStringExtra("prayer_time");
        String city = intent.getStringExtra("city");
        String lang = intent.getStringExtra("lang");
        boolean playSound = intent.getBooleanExtra("play_sound", true);

        if (prayerName == null) prayerName = "الصلاة";
        if (prayerTime == null) prayerTime = "";
        if (city == null) city = "مكة المكرمة";
        if (lang == null) lang = "ar";

        PrayerWidgetProvider.updateAllWidgets(context);
        PrayerScheduleStore.scheduleAllAlarms(context);

        if (!playSound) {
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        SharedPreferences audioPrefs = context.getSharedPreferences(MiqatAudioPlugin.PREFS_AUDIO, Context.MODE_PRIVATE);
        String selectedType = audioPrefs.getString("selected_type", "preset");
        String selectedValue = audioPrefs.getString("selected_value", "adhan_makkah");

        if ("silent".equals(selectedType)) {
            return;
        }

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Uri soundUri = null;
        String channelKey = "default";

        if ("preset".equals(selectedType)) {
            int resId = context.getResources().getIdentifier(selectedValue, "raw", context.getPackageName());
            if (resId == 0) {
                resId = context.getResources().getIdentifier("adhan_makkah", "raw", context.getPackageName());
            }
            if (resId != 0) {
                soundUri = Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/" + resId);
                channelKey = selectedValue;
            }
        } else if (("file".equals(selectedType) || "ringtone".equals(selectedType)) && selectedValue != null && !selectedValue.isEmpty()) {
            try {
                soundUri = Uri.parse(selectedValue);
                channelKey = selectedType + "_" + Math.abs(selectedValue.hashCode());
            } catch (Exception ignored) {}
        }

        if (soundUri == null) {
            int defId = context.getResources().getIdentifier("adhan_default", "raw", context.getPackageName());
            soundUri = (defId != 0)
                    ? Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/" + defId)
                    : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }

        String channelId = CHANNEL_PREFIX + channelKey;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    channelId,
                    "مواقيت الصلاة والأذان — ميقات",
                    NotificationManager.IMPORTANCE_HIGH
            );
            ch.setDescription("تنبيهات الأذان ومواقيت الصلاة في الخلفية");
            ch.enableVibration(true);
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .build();
            ch.setSound(soundUri, attrs);
            nm.createNotificationChannel(ch);
        }

        String title;
        if ("fr".equals(lang)) {
            title = "Heure de la prière : " + prayerName;
        } else if ("en".equals(lang)) {
            title = "Prayer Time: " + prayerName;
        } else {
            title = "حان الآن موعد أذان " + prayerName;
        }

        String body = city + (prayerTime.isEmpty() ? "" : " — " + prayerTime);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(
                context,
                6100 + prayerIndex,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_stat_miqat)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setSound(soundUri)
                .setAutoCancel(true)
                .setContentIntent(openPi);

        nm.notify(7100 + prayerIndex, builder.build());
    }
}
`,
  "utf8"
);

// تحديث أسماء الأذانات داخل MiqatAudioPlugin.java لتطابق الأذانات الـ 3 الآمنة (CC0 / CC BY 3.0)
const audioPluginPath = path.join(JAVA_PKG_DIR, "MiqatAudioPlugin.java");
if (fs.existsSync(audioPluginPath)) {
  let ap = fs.readFileSync(audioPluginPath, "utf8");
  ap = ap.replace(
    /list\.put\(makePreset\("adhan_makkah"[\s\S]*?list\.put\(makePreset\("adhan_afasy"[^\n]*\);/,
    [
      'list.put(makePreset("adhan_makkah",  "الأذان الأول — صوت عذب", "CC0 - Wikimedia Commons"));',
      '        list.put(makePreset("adhan_madinah", "الأذان الثاني — المسجد النبوي", "CC BY 3.0 - ejaz215"));',
      '        list.put(makePreset("adhan_turkish", "الأذان الثالث — الأذان التركي", "CC0 - Freesound"));'
    ].join("\n")
  );
  ap = ap.replace(
    'prefs.getString("selected_title", "أذان المسجد الحرام (مكة المكرمة)")',
    'prefs.getString("selected_title", "الأذان الأول — صوت عذب")'
  );
  fs.writeFileSync(audioPluginPath, ap, "utf8");
}

// ---------- 3) تسجيل الإضافات الثلاث + زر العودة الأصلي في MainActivity.java ----------
console.log("==> [3/6] تجهيز MainActivity.java بالإضافات وزر العودة الأصلي...");
const hasLegacyNative = fs.existsSync(path.join(JAVA_PKG_DIR, "MiqatNativePlugin.java"));
const mainActivityCode = `package com.miqat.app;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        ${hasLegacyNative ? "registerPlugin(MiqatNativePlugin.class);" : ""}
        registerPlugin(MiqatAudioPlugin.class);
        registerPlugin(MiqatLocationPlugin.class);
        super.onCreate(savedInstanceState);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function(){ try { return (typeof window.__miqatHandleHardwareBack === 'function') ? window.__miqatHandleHardwareBack() : false; } catch(e) { return false; } })()",
                        value -> {
                            if (!"true".equals(value)) {
                                setEnabled(false);
                                getOnBackPressedDispatcher().onBackPressed();
                                setEnabled(true);
                            }
                        }
                    );
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
    }
}
`;
fs.writeFileSync(MAIN_ACTIVITY, mainActivityCode, "utf8");

// ---------- 4) تحديث AndroidManifest.xml ----------
console.log("==> [4/6] تحديث AndroidManifest.xml...");
if (fs.existsSync(MANIFEST)) {
  let xml = fs.readFileSync(MANIFEST, "utf8");
  const perms = [
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />'
  ];
  for (const p of perms) {
    const key = p.match(/android:name="([^"]+)"/)[1];
    if (!xml.includes(key)) {
      xml = xml.replace("<application", `    ${p}\n    <application`);
    }
  }
  xml = xml.replace(/<receiver[^>]*android:name="[^"]*PrayerWidgetProvider"[\s\S]*?<\/receiver>\s*/g, "");
  const widgetsBlock = `
        <receiver android:name=".WidgetHorizontalBlueProvider" android:exported="true" android:label="ميقات - أفقي أزرق (4×1)">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_info_horizontal_blue" />
        </receiver>
        <receiver android:name=".WidgetRectOrangeProvider" android:exported="true" android:label="ميقات - مستطيل برتقالي بالتاريخ (4×2)">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_info_rect_orange" />
        </receiver>
        <receiver android:name=".WidgetVerticalGreenProvider" android:exported="true" android:label="ميقات - عمودي أخضر (2×3)">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_info_vertical_green" />
        </receiver>
        <receiver android:name=".WidgetCompactRoyalProvider" android:exported="true" android:label="ميقات - مستطيل أزرق ملكي بالتاريخ (3×2)">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_info_compact_royal" />
        </receiver>
        <receiver android:name=".WidgetVerticalCoralProvider" android:exported="true" android:label="ميقات - عمودي مرجاني (2×4)">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_info_vertical_coral" />
        </receiver>
`;
  if (!xml.includes("WidgetHorizontalBlueProvider")) {
    xml = xml.replace("</application>", `${widgetsBlock}\n    </application>`);
  }
  fs.writeFileSync(MANIFEST, xml, "utf8");
}

// ---------- 5) تضمين المصحف الشريف كاملاً (114 سورة بالخط العثماني) + خط Amiri Quran للعمل دون إنترنت ----------
console.log("==> [5/6] تحميل وتضمين المصحف الشريف كاملاً بالخط العثماني + الخط العثماني داخل www/...");
if (fs.existsSync(WEB_DIR)) {
  const quranOutPath = path.join(WEB_DIR, "quran-uthmani.json");
  if (!fs.existsSync(quranOutPath)) {
    try {
      const res = await fetchWithRetry("https://api.alquran.cloud/v1/quran/quran-uthmani", 3);
      const raw = await res.json();
      const surahs = raw && raw.data && Array.isArray(raw.data.surahs) ? raw.data.surahs : [];
      if (surahs.length !== 114) {
        throw new Error(`Expected 114 surahs, got ${surahs.length}`);
      }
      const compact = { v: 1, s: {} };
      let totalAyahs = 0;
      for (const surah of surahs) {
        const list = (surah.ayahs || []).map((a) => [
          a.number,
          a.numberInSurah,
          a.juz,
          a.hizbQuarter,
          a.page || 1,
          a.text
        ]);
        compact.s[String(surah.number)] = list;
        totalAyahs += list.length;
      }
      fs.writeFileSync(quranOutPath, JSON.stringify(compact), "utf8");
      console.log(`✔ تم تضمين المصحف كاملاً دون إنترنت: ${surahs.length} سورة و ${totalAyahs} آية.`);
    } catch (err) {
      console.error("✖ تعذر تحميل ملف المصحف الكامل أثناء البناء:", err.message);
      process.exit(1);
    }
  }

  const fontsDir = path.join(WEB_DIR, "fonts");
  fs.mkdirSync(fontsDir, { recursive: true });
  const fontOutPath = path.join(fontsDir, "AmiriQuran-Regular.ttf");
  if (!fs.existsSync(fontOutPath)) {
    try {
      const fontRes = await fetchWithRetry(
        "https://raw.githubusercontent.com/google/fonts/main/ofl/amiriquran/AmiriQuran-Regular.ttf",
        3
      );
      const fontBuf = Buffer.from(await fontRes.arrayBuffer());
      if (fontBuf.length > 50000) {
        fs.writeFileSync(fontOutPath, fontBuf);
        console.log(`✔ تم تضمين الخط العثماني (AmiriQuran-Regular.ttf - ${(fontBuf.length / 1024).toFixed(0)} KB).`);
      }
    } catch (err) {
      console.warn("⚠ تعذر تحميل خط AmiriQuran المحلي، سيستخدم الخط المدمج/الاحتياطي:", err.message);
    }
  }
}

// ---------- 6) ربط جسر الأندرويد (الأذان، الـ GPS، والـ 5 Widgets) في www/index.html ----------
console.log("==> [6/6] حقن جسر الأندرويد وملف التشغيل النظيف داخل www/index.html...");
const bridgeSrc = path.join(SRC, "web/miqat-native-bridge.js");
if (fs.existsSync(WEB_DIR)) {
  if (fs.existsSync(bridgeSrc)) {
    fs.copyFileSync(bridgeSrc, path.join(WEB_DIR, "miqat-native-bridge.js"));
  }

  // حذف أي ملفات سكربت قديمة أو متراكمة
  for (const stale of ["miqat-quran-star-back.js", "miqat-clean-core.js", "miqat-offset-dust.js", "miqat-quran-nav-offline.js"]) {
    const sp = path.join(WEB_DIR, stale);
    if (fs.existsSync(sp)) fs.unlinkSync(sp);
  }

  const runtimeJs = `/**
 * miqat-v3-runtime.js (Clean Edition)
 * يربط واجهة تطبيق ميقات بـ:
 * 1) 5 أصوات أذان مجانية + تحميل صوت من الهاتف + اختيار رنة من رنات الهاتف
 * 2) زر GPS: طلب إذن الموقع -> تشغيل GPS -> تحديث البلد والمدينة أوتوماتيكياً
 * 3) مزامنة فورية للـ 5 Widgets الجديدة
 */
(function () {
  if (window.__MIQAT_V3_RUNTIME_READY__) return;
  window.__MIQAT_V3_RUNTIME_READY__ = true;

    // =========================================================================
    // 6) تعديل مواقيت الصلاة بالدقائق (-30 إلى +30) مع الحفظ وتأثير الإلغاء الغباري
    // =========================================================================
  function initPrayerOffsetsFeature() {
      if (window.__MIQAT_OFFSETS_READY__) return;
      window.__MIQAT_OFFSETS_READY__ = true;

      const OFFSET_KEY = "miqat_prayer_offsets_v2";
      const MIN_OFFSET = -30;
      const MAX_OFFSET = 30;
      const PRAYER_KEYS = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"];

      function zeroOffsets() {
        return { Fajr: 0, Sunrise: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0 };
      }

      function loadOffsets() {
        const out = zeroOffsets();
        try {
          const parsed = JSON.parse(localStorage.getItem(OFFSET_KEY) || "null");
          if (parsed && typeof parsed === "object") {
            PRAYER_KEYS.forEach((k) => {
              const v = Number(parsed[k]);
              if (!Number.isNaN(v)) out[k] = Math.max(MIN_OFFSET, Math.min(MAX_OFFSET, Math.round(v)));
            });
          }
        } catch (_) {}
        return out;
      }

      function persistOffsets(map) {
        try { localStorage.setItem(OFFSET_KEY, JSON.stringify(map)); } catch (_) {}
      }

      function getOffsetLabels() {
        const l = (typeof lang !== "undefined" && lang) ? lang : "ar";
        if (l === "fr") {
          return {
            edit: "Ajuster les horaires",
            save: "Enregistrer",
            cancel: "Annuler",
            dlgTitle: "Annuler les ajustements",
            dlgDesc: "Voulez-vous réinitialiser tous les ajustements de minutes aux horaires d'origine ?",
            dlgYes: "Réinitialiser",
            dlgNo: "Retour"
          };
        }
        if (l === "en") {
          return {
            edit: "Adjust Prayer Times",
            save: "Save Changes",
            cancel: "Reset Changes",
            dlgTitle: "Reset Adjustments",
            dlgDesc: "Do you want to clear all minute adjustments and restore the original prayer times?",
            dlgYes: "Reset",
            dlgNo: "Back"
          };
        }
        return {
          edit: "تعديل مواقيت الصلاة",
          save: "حفظ التعديلات",
          cancel: "إلغاء التعديلات",
          dlgTitle: "تأكيد إلغاء التعديلات",
          dlgDesc: "هل تريد إلغاء جميع تعديلات الدقائق وإرجاع مواقيت الصلاة إلى أصلها؟",
          dlgYes: "إلغاء التعديلات",
          dlgNo: "تراجع"
        };
      }

      function fmtDelta(v) {
        const n = Number(v) || 0;
        return n > 0 ? "+" + n : String(n);
      }

      function shiftTimeStr(timeStr, deltaMin) {
        const raw = String(timeStr || "00:00").trim();
        const parts = raw.split(" ");
        const hm = parts[0].split(":");
        const h = Number(hm[0]);
        const m = Number(hm[1]);
        if (Number.isNaN(h) || Number.isNaN(m)) return raw;
        const total = (((h * 60 + m + (Number(deltaMin) || 0)) % 1440) + 1440) % 1440;
        const hh = String(Math.floor(total / 60)).padStart(2, "0");
        const mm = String(total % 60).padStart(2, "0");
        return hh + ":" + mm + (parts.length > 1 ? " " + parts.slice(1).join(" ") : "");
      }

      function computeShiftedTimings(src, map) {
        if (!src) return src;
        const out = { ...src };
        PRAYER_KEYS.forEach((k) => {
          if (out[k]) {
            const d = Number(map[k]) || 0;
            out[k] = d === 0 ? out[k] : shiftTimeStr(out[k], d);
          }
        });
        return out;
      }

      let savedOffsets = loadOffsets();
      let draftOffsets = { ...savedOffsets };
      let isEditing = false;
      let rawTimings = null;
      let lastAdjustedRef = null;
      let renderGuard = false;
      let dustTimer = null;

      function injectOffsetCss() {
        if (document.getElementById("mqPrayerOffsetsCss")) return;
        const st = document.createElement("style");
        st.id = "mqPrayerOffsetsCss";
        st.textContent = [
          "#pagePrayers { gap: 7px; }",
          "#pagePrayers .top-header { padding: 9px 10px; gap: 6px; }",
          "#pagePrayers .prayers-stack { gap: 5.5px; }",
          "#pagePrayers .prayer-card { padding: 8px 10px; gap: 6px; border-radius: 13px; }",
          ".mq-offset-bar { margin-top: 2px; display: flex; align-items: center; gap: 8px; }",
          ".mq-offset-btn { flex: 1; min-width: 0; border-radius: 12px; padding: 8.5px 10px; font-size: 0.8rem; font-weight: 700; cursor: pointer; border: 1px solid var(--bdr); background: var(--card); color: var(--txt); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); transition: transform 0.14s ease, background 0.16s ease; white-space: nowrap; }",
          ".mq-offset-btn:active { transform: scale(0.97); }",
          ".mq-offset-btn.save { background: rgba(16, 185, 129, 0.24); border-color: rgba(110, 231, 183, 0.65); color: #ecfdf5; }",
          ".mq-offset-btn.cancel { background: rgba(15, 23, 42, 0.78); border-color: rgba(248, 113, 113, 0.5); color: #fecaca; }",
          ".mq-step-wrap { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; direction: rtl; }",
          ".mq-pm-btn { width: 24px; height: 24px; border-radius: 7px; padding: 0; border: 0.8px solid rgba(255, 255, 255, 0.28); background: var(--card); color: var(--txt); font-size: 0.92rem; font-weight: 400; line-height: 1; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }",
          ".mq-pm-btn:active { transform: scale(0.9); }",
          ".mq-val-box { min-width: 30px; height: 24px; padding: 0 5px; border-radius: 7px; border: 0.8px solid rgba(255, 255, 255, 0.34); background: var(--card); color: var(--txt); font-size: 0.74rem; font-weight: 400; direction: ltr; unicode-bidi: isolate; font-variant-numeric: tabular-nums; display: inline-flex; align-items: center; justify-content: center; user-select: none; }",
          ".mq-val-box.badge { min-width: 24px; height: 20px; padding: 0 5px; font-size: 0.68rem; font-weight: 600; border-color: rgba(255, 224, 102, 0.55); color: #ffe082; cursor: pointer; }",
          ".mq-dust-bg { position: fixed; inset: 0; z-index: 240; background: rgba(2, 6, 23, 0.54); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); display: none; align-items: center; justify-content: center; padding: 18px; }",
          ".mq-dust-bg.open { display: flex; }",
          ".mq-dust-box { position: relative; width: 100%; max-width: 325px; background: rgba(15, 23, 42, 0.95); border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 18px; padding: 18px 16px 15px; color: #f8fafc; text-align: center; overflow: visible; animation: mqDustIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards; }",
          "@keyframes mqDustIn { 0% { opacity: 0; transform: scale(0.92) translateY(8px); filter: blur(6px); } 100% { opacity: 1; transform: scale(1) translateY(0); filter: blur(0); } }",
          ".mq-dust-box.vanish { animation: mqDustOut 0.72s cubic-bezier(0.22, 1, 0.36, 1) forwards; pointer-events: none; }",
          "@keyframes mqDustOut { 0% { opacity: 1; transform: scale(1) translateY(0); filter: blur(0px); } 45% { opacity: 0.72; transform: scale(1.03) translateY(-4px); filter: blur(3.5px); } 100% { opacity: 0; transform: scale(1.14) translateY(-18px); filter: blur(14px); } }",
          ".mq-dust-t { font-size: 0.94rem; font-weight: 700; color: #ffe082; margin-bottom: 6px; }",
          ".mq-dust-d { font-size: 0.79rem; font-weight: 400; color: #cbd5e1; line-height: 1.5; margin-bottom: 14px; }",
          ".mq-dust-row { display: flex; gap: 8px; }",
          ".mq-dust-act { flex: 1; padding: 9px 10px; border-radius: 11px; border: 1px solid rgba(255, 255, 255, 0.16); font-size: 0.79rem; font-weight: 700; cursor: pointer; }",
          ".mq-dust-act.yes { background: rgba(239, 68, 68, 0.26); border-color: rgba(248, 113, 113, 0.55); color: #fecaca; }",
          ".mq-dust-act.no { background: rgba(255, 255, 255, 0.08); color: #f8fafc; }",
          ".mq-speck { position: absolute; border-radius: 50%; pointer-events: none; background: rgba(255, 255, 255, 0.88); box-shadow: 0 0 6px rgba(255, 242, 198, 0.7); animation: mqSpeckFly var(--dur, 680ms) ease-out forwards; }",
          "@keyframes mqSpeckFly { 0% { opacity: 0.95; transform: translate(0, 0) scale(1); } 100% { opacity: 0; transform: translate(var(--tx, 20px), var(--ty, -32px)) scale(0.15); } }"
        ].join(" ");
        document.head.appendChild(st);
      }

      function ensureDustModal() {
        let bg = document.getElementById("mqDustBg");
        const txt = getOffsetLabels();
        if (!bg) {
          bg = document.createElement("div");
          bg.id = "mqDustBg";
          bg.className = "mq-dust-bg";
          bg.innerHTML =
            '<div class="mq-dust-box" id="mqDustBox">' +
              '<div class="mq-dust-t" id="mqDustTitle"></div>' +
              '<div class="mq-dust-d" id="mqDustDesc"></div>' +
              '<div class="mq-dust-row">' +
                '<button type="button" class="mq-dust-act yes" id="mqDustYes"></button>' +
                '<button type="button" class="mq-dust-act no" id="mqDustNo"></button>' +
              '</div>' +
            '</div>';
          document.body.appendChild(bg);

          bg.addEventListener("click", (e) => {
            if (e.target === bg) bg.classList.remove("open");
          });
          document.getElementById("mqDustNo").addEventListener("click", () => {
            bg.classList.remove("open");
          });
          document.getElementById("mqDustYes").addEventListener("click", () => {
            const box = document.getElementById("mqDustBox");
            if (box) {
              box.querySelectorAll(".mq-speck").forEach((n) => n.remove());
              const r = box.getBoundingClientRect();
              for (let i = 0; i < 42; i++) {
                const sp = document.createElement("span");
                sp.className = "mq-speck";
                const sz = 2 + Math.random() * 3.5;
                sp.style.width = sz + "px";
                sp.style.height = sz + "px";
                sp.style.left = (Math.random() * r.width) + "px";
                sp.style.top = (Math.random() * r.height) + "px";
                sp.style.setProperty("--tx", ((Math.random() - 0.5) * 90).toFixed(1) + "px");
                sp.style.setProperty("--ty", (-18 - Math.random() * 55).toFixed(1) + "px");
                sp.style.setProperty("--dur", Math.round(500 + Math.random() * 240) + "ms");
                box.appendChild(sp);
              }
              box.classList.add("vanish");
            }
            clearTimeout(dustTimer);
            dustTimer = setTimeout(() => {
              bg.classList.remove("open");
              if (box) box.classList.remove("vanish");
              savedOffsets = zeroOffsets();
              draftOffsets = zeroOffsets();
              isEditing = false;
              persistOffsets(savedOffsets);
              redrawPrayerList(true);
            }, 720);
          });
        }
        const tEl = document.getElementById("mqDustTitle");
        const dEl = document.getElementById("mqDustDesc");
        const yEl = document.getElementById("mqDustYes");
        const nEl = document.getElementById("mqDustNo");
        if (tEl) tEl.textContent = txt.dlgTitle;
        if (dEl) dEl.textContent = txt.dlgDesc;
        if (yEl) yEl.textContent = txt.dlgYes;
        if (nEl) nEl.textContent = txt.dlgNo;
        return bg;
      }

      function renderActionBar() {
        const stack = document.getElementById("prayersStack");
        if (!stack) return;
        let bar = document.getElementById("mqOffsetActionBar");
        if (!bar) {
          bar = document.createElement("div");
          bar.id = "mqOffsetActionBar";
          bar.className = "mq-offset-bar";
          stack.insertAdjacentElement("afterend", bar);
        }
        const txt = getOffsetLabels();
        bar.innerHTML = "";

        if (!isEditing) {
          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "mq-offset-btn";
          editBtn.textContent = txt.edit;
          editBtn.addEventListener("click", () => {
            draftOffsets = { ...savedOffsets };
            isEditing = true;
            redrawPrayerList(true);
          });
          bar.appendChild(editBtn);
        } else {
          const saveBtn = document.createElement("button");
          saveBtn.type = "button";
          saveBtn.className = "mq-offset-btn save";
          saveBtn.textContent = txt.save;
          saveBtn.addEventListener("click", () => {
            savedOffsets = { ...draftOffsets };
            isEditing = false;
            persistOffsets(savedOffsets);
            redrawPrayerList(true);
          });

          const cancelBtn = document.createElement("button");
          cancelBtn.type = "button";
          cancelBtn.className = "mq-offset-btn cancel";
          cancelBtn.textContent = txt.cancel;
          cancelBtn.addEventListener("click", () => {
            const bg = ensureDustModal();
            const box = document.getElementById("mqDustBox");
            if (box) box.classList.remove("vanish");
            if (bg) bg.classList.add("open");
          });

          bar.appendChild(saveBtn);
          bar.appendChild(cancelBtn);
        }
      }

      function decoratePrayerCards() {
        const stack = document.getElementById("prayersStack");
        if (!stack || typeof PRAYERS === "undefined") return;
        const cards = stack.querySelectorAll(".prayer-card");

        cards.forEach((card, idx) => {
          const p = PRAYERS[idx];
          if (!p) return;
          const right = card.querySelector(".p-right");
          const clockEl = right ? right.querySelector(".p-clock") : null;
          if (!right || !clockEl) return;

          right.querySelectorAll(".mq-step-wrap, .mq-val-box").forEach((n) => n.remove());
          const cur = isEditing ? (Number(draftOffsets[p.key]) || 0) : (Number(savedOffsets[p.key]) || 0);

          if (isEditing) {
            const wrap = document.createElement("div");
            wrap.className = "mq-step-wrap";

            const plusBtn = document.createElement("button");
            plusBtn.type = "button";
            plusBtn.className = "mq-pm-btn";
            plusBtn.textContent = "+";

            const valBox = document.createElement("span");
            valBox.className = "mq-val-box";
            valBox.textContent = fmtDelta(cur);

            const minusBtn = document.createElement("button");
            minusBtn.type = "button";
            minusBtn.className = "mq-pm-btn";
            minusBtn.textContent = "-";

            const previewRow = () => {
              const v = Number(draftOffsets[p.key]) || 0;
              valBox.textContent = fmtDelta(v);
              if (rawTimings && rawTimings[p.key]) {
                clockEl.textContent = shiftTimeStr(rawTimings[p.key], v).split(" ")[0];
              }
            };

            plusBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              draftOffsets[p.key] = Math.min(MAX_OFFSET, (Number(draftOffsets[p.key]) || 0) + 1);
              previewRow();
            });

            minusBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              draftOffsets[p.key] = Math.max(MIN_OFFSET, (Number(draftOffsets[p.key]) || 0) - 1);
              previewRow();
            });

            wrap.appendChild(plusBtn);
            wrap.appendChild(valBox);
            wrap.appendChild(minusBtn);
            right.insertBefore(wrap, clockEl);
          } else if (cur !== 0) {
            const badge = document.createElement("span");
            badge.className = "mq-val-box badge";
            badge.textContent = fmtDelta(cur);
            badge.addEventListener("click", (e) => {
              e.stopPropagation();
              draftOffsets = { ...savedOffsets };
              isEditing = true;
              redrawPrayerList(true);
            });
            right.insertBefore(badge, clockEl);
          }
        });

        renderActionBar();
      }

      function updateCountdownOnly() {
        if (!lastAdjustedRef || typeof PRAYERS === "undefined") return;
        const tagNum = document.querySelector("#prayersStack .p-tag-num");
        if (!tagNum) return;
        const now = new Date();
        let nextDt = null;
        for (let i = 0; i < PRAYERS.length; i++) {
          const raw = String(lastAdjustedRef[PRAYERS[i].key] || "00:00").split(" ")[0];
          const hm = raw.split(":").map(Number);
          const dt = new Date();
          dt.setHours(hm[0] || 0, hm[1] || 0, 0, 0);
          if (dt > now) { nextDt = dt; break; }
        }
        if (!nextDt) {
          const raw0 = String(lastAdjustedRef[PRAYERS[0].key] || "00:00").split(" ")[0];
          const hm0 = raw0.split(":").map(Number);
          nextDt = new Date();
          nextDt.setDate(nextDt.getDate() + 1);
          nextDt.setHours(hm0[0] || 0, hm0[1] || 0, 0, 0);
        }
        const remSec = Math.max(0, Math.floor((nextDt - now) / 1000));
        const hh = String(Math.floor(remSec / 3600)).padStart(2, "0");
        const mm = String(Math.floor((remSec % 3600) / 60)).padStart(2, "0");
        const ss = String(remSec % 60).padStart(2, "0");
        tagNum.textContent = hh + ":" + mm + ":" + ss;
      }

      const origRenderPrayers = window.renderPrayersList;

      function redrawPrayerList(forceFull) {
        if (renderGuard || typeof origRenderPrayers !== "function") return;
        if (!rawTimings) {
          if (typeof baseTimings !== "undefined" && baseTimings) {
            rawTimings = { ...baseTimings };
          } else {
            renderActionBar();
            return;
          }
        }
        renderGuard = true;
        try {
          const activeMap = isEditing ? draftOffsets : savedOffsets;
          const adjusted = computeShiftedTimings(rawTimings, activeMap);
          lastAdjustedRef = adjusted;
          origRenderPrayers(adjusted);
          decoratePrayerCards();
        } finally {
          renderGuard = false;
        }
      }

      if (typeof origRenderPrayers === "function") {
        window.renderPrayersList = function (timings) {
          if (renderGuard) {
            origRenderPrayers(timings);
            decoratePrayerCards();
            return;
          }
          const isTimerTick = Boolean(timings && timings === lastAdjustedRef);
          if (!isTimerTick && timings) {
            rawTimings = { ...timings };
          }
          if (isEditing && isTimerTick) {
            updateCountdownOnly();
            return;
          }
          redrawPrayerList(false);
        };
      }

      // تحديث نصوص الأزرار عند تغيير لغة التطبيق
      const origApplyLang = window.applyLanguageUI;
      if (typeof origApplyLang === "function") {
        window.applyLanguageUI = function () {
          const r = origApplyLang.apply(this, arguments);
          renderActionBar();
          renderAudioCreditsSection();
          if (document.getElementById("mqDustBg")) ensureDustModal();
          return r;
        };
      }

      // ربط زر العودة الفعلي للهاتف مع نافذة الإلغاء الغباري ووضع التعديل
      const origHwBack = window.__miqatHandleHardwareBack;
      window.__miqatHandleHardwareBack = function () {
        const dustBg = document.getElementById("mqDustBg");
        if (dustBg && dustBg.classList.contains("open")) {
          dustBg.classList.remove("open");
          return true;
        }
        if (isEditing) {
          draftOffsets = { ...savedOffsets };
          isEditing = false;
          redrawPrayerList(true);
          return true;
        }
        if (typeof origHwBack === "function") {
          return origHwBack();
        }
        return false;
      };

      injectOffsetCss();
      if (typeof baseTimings !== "undefined" && baseTimings) {
        rawTimings = { ...baseTimings };
        redrawPrayerList(true);
      } else {
        renderActionBar();
      }
  }

function renderAudioCreditsSection() {
    const drawer = document.getElementById("settingsDrawer");
    if (!drawer) return;
    let sec = document.getElementById("mqCreditsSection");
    if (!sec) {
      sec = document.createElement("div");
      sec.id = "mqCreditsSection";
      sec.className = "drawer-section";
      sec.style.marginTop = "6px";
      sec.style.paddingTop = "10px";
      sec.style.borderTop = "1px solid var(--bdr)";
      drawer.appendChild(sec);
    }
    const l = (typeof lang !== "undefined" && lang) ? lang : "ar";
    const title = l === "fr"
      ? "Licences audio et contenu"
      : (l === "en" ? "Audio & Content Licenses" : "تراخيص الأصوات والمحتوى");
    const intro = l === "fr"
      ? "Enregistrements sous licences libres (CC0 / CC BY) :"
      : (l === "en"
          ? "Free open-license recordings (CC0 / CC BY):"
          : "تسجيلات أذان برخص مفتوحة ومجانية (CC0 / CC BY):");
    sec.innerHTML =
      '<span class="drawer-lbl">' + title + '</span>' +
      '<div style="font-size:0.72rem;line-height:1.65;color:var(--mut);background:rgba(255,255,255,0.04);border:1px solid var(--bdr);border-radius:10px;padding:8px 10px">' +
        '<div style="margin-bottom:4px">' + intro + '</div>' +
        '<div>• Beautiful Adhan — Adam-synagda (CC0, Wikimedia Commons)</div>' +
        '<div>• Prophet Mosque Adhan — ejaz215 (CC BY 3.0, Wikimedia Commons)</div>' +
        '<div>• Turkish Adhan — sonically_sound (CC0, Freesound)</div>' +
        '<div style="margin-top:4px;opacity:0.88">• Quran Uthmani Text (AlQuran Cloud) &amp; Amiri Quran Font (SIL OFL 1.1)</div>' +
      '</div>';
  }

  function initMiqatV3() {
    initPrayerOffsetsFeature();
    renderAudioCreditsSection();
    if (!window.MiqatNative) return;
    const M = window.MiqatNative;

    if (typeof SOUND_CATALOG !== "undefined" && Array.isArray(SOUND_CATALOG)) {
      SOUND_CATALOG.splice(0, SOUND_CATALOG.length,
        { id: "adhan_makkah",   ar: "الأذان الأول — صوت عذب",         fr: "Adhan 1 — Voix douce",        en: "Adhan 1 — Melodious",         type: "preset", notes: [[293.66,.65,.08],[311.13,.6,.08],[369.99,.8,.1],[392,.9,.1]] },
        { id: "adhan_madinah",  ar: "الأذان الثاني — المسجد النبوي",  fr: "Adhan 2 — Médine",            en: "Adhan 2 — Madinah Mosque",    type: "preset", notes: [[329.63,.65,.08],[349.23,.6,.08],[415.3,.8,.1],[440,.9,.1]] },
        { id: "adhan_turkish",  ar: "الأذان الثالث — الأذان التركي",  fr: "Adhan 3 — Adhan Turc",        en: "Adhan 3 — Turkish Adhan",     type: "preset", notes: [[246.94,.65,.08],[293.66,.6,.08],[329.63,.8,.1],[369.99,.9,.1]] },
        { id: "custom_device",  ar: "📁 ملف أذان محمّل من الهاتف",    fr: "📁 Fichier audio du téléphone", en: "📁 Audio file from phone",  type: "file" },
        { id: "phone_ringtone", ar: "🔔 رنة من رنات الهاتف",          fr: "🔔 Sonnerie du téléphone",    en: "🔔 Phone system ringtone",    type: "ringtone" },
        { id: "silent_mode",    ar: "🔇 صامت",                        fr: "🔇 Silencieux",               en: "🔇 Silent",                   type: "silent" }
      );
    }

    // ترحيل أي اختيار قديم لم يعد موجوداً إلى الأذان الافتراضي الآمن
    if (typeof prayerSoundMap !== "undefined" && prayerSoundMap) {
      const validIds = ["adhan_makkah", "adhan_madinah", "adhan_turkish", "custom_device", "phone_ringtone", "silent_mode"];
      Object.keys(prayerSoundMap).forEach((k) => {
        if (prayerSoundMap[k] === "adhan_afasy") prayerSoundMap[k] = "adhan_turkish";
        else if (!validIds.includes(prayerSoundMap[k])) prayerSoundMap[k] = "adhan_makkah";
      });
    }

    let savedNativeSound = JSON.parse(localStorage.getItem("miqat_v3_sound") || "null") || {
      type: "preset", value: "adhan_makkah", title: "الأذان الأول — صوت عذب"
    };

    const soundModal = document.getElementById("soundModal");
    if (soundModal && !document.getElementById("pickRingtoneNativeBtn")) {
      const uploadBox = soundModal.querySelector(".upload-box");
      if (uploadBox) {
        const ringBtn = document.createElement("button");
        ringBtn.type = "button";
        ringBtn.id = "pickRingtoneNativeBtn";
        ringBtn.className = "upload-box";
        ringBtn.style.width = "100%";
        ringBtn.style.marginTop = "8px";
        ringBtn.style.cursor = "pointer";
        ringBtn.style.background = "rgba(0, 184, 107, 0.14)";
        ringBtn.style.borderColor = "rgba(0, 184, 107, 0.45)";
        ringBtn.textContent = "🔔 اختيار رنة من رنات الهاتف";
        uploadBox.insertAdjacentElement("afterend", ringBtn);

        ringBtn.addEventListener("click", async () => {
          try {
            const res = await M.pickPhoneRingtone();
            if (res && res.title) {
              savedNativeSound = { type: res.type, value: res.uri || "", title: res.title };
              localStorage.setItem("miqat_v3_sound", JSON.stringify(savedNativeSound));
              if (typeof prayerSoundMap !== "undefined" && typeof activeModalPrayerKey !== "undefined") {
                const key = res.type === "silent" ? "silent_mode" : "phone_ringtone";
                prayerSoundMap[activeModalPrayerKey] = key;
                defaultSoundId = key;
                uploadedFileName = "🔔 " + res.title;
                if (typeof setText === "function") setText("uploadedFileNameTxt", uploadedFileName);
                if (typeof persistState === "function") persistState();
                if (typeof renderSoundOptionsList === "function") renderSoundOptionsList();
                if (typeof baseTimings !== "undefined" && baseTimings && typeof renderPrayersList === "function") {
                  renderPrayersList(baseTimings);
                }
              }
              if (res.type === "ringtone" && res.uri) {
                await M.previewAdhan("ringtone", res.uri);
              }
            }
          } catch (err) {
            if (String((err && err.message) || err).indexOf("CANCELLED") === -1) {
              alert((err && err.message) || "تعذر فتح رنات الهاتف");
            }
          }
        });

        if (M.isNative) {
          uploadBox.addEventListener("click", async (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            try {
              const res = await M.pickAdhanFromPhone();
              if (res && res.uri) {
                savedNativeSound = { type: "file", value: res.uri, title: res.title };
                localStorage.setItem("miqat_v3_sound", JSON.stringify(savedNativeSound));
                if (typeof prayerSoundMap !== "undefined" && typeof activeModalPrayerKey !== "undefined") {
                  prayerSoundMap[activeModalPrayerKey] = "custom_device";
                  defaultSoundId = "custom_device";
                  uploadedFileName = "📁 " + res.title;
                  if (typeof setText === "function") setText("uploadedFileNameTxt", uploadedFileName);
                  if (typeof persistState === "function") persistState();
                  if (typeof renderSoundOptionsList === "function") renderSoundOptionsList();
                  if (typeof baseTimings !== "undefined" && baseTimings && typeof renderPrayersList === "function") {
                    renderPrayersList(baseTimings);
                  }
                }
                await M.previewAdhan("file", res.uri);
              }
            } catch (err) {
              if (String((err && err.message) || err).indexOf("CANCELLED") === -1) {
                alert("تعذر تحميل الملف: " + ((err && err.message) || err));
              }
            }
          }, true);
        }
      }
    }

    const origPlay = window.playSoundById;
    const origStop = window.stopSoundPlayback;

    window.stopSoundPlayback = function () {
      if (M.isNative) M.stopPreview().catch(() => {});
      if (typeof origStop === "function") origStop();
    };

    window.playSoundById = function (soundId) {
      if (soundId === "silent_mode") {
        window.stopSoundPlayback();
        if (M.isNative) M.selectPresetAdhan("silent", "صامت").catch(() => {});
        return;
      }
      if (M.isNative) {
        if (soundId === "custom_device" && savedNativeSound.type === "file" && savedNativeSound.value) {
          M.previewAdhan("file", savedNativeSound.value).catch(() => {});
          return;
        }
        if (soundId === "phone_ringtone" && savedNativeSound.type === "ringtone" && savedNativeSound.value) {
          M.previewAdhan("ringtone", savedNativeSound.value).catch(() => {});
          return;
        }
        if (soundId && soundId.startsWith("adhan_")) {
          const obj = (typeof SOUND_CATALOG !== "undefined") ? SOUND_CATALOG.find((x) => x.id === soundId) : null;
          const title = obj ? (obj.ar || soundId) : soundId;
          savedNativeSound = { type: "preset", value: soundId, title };
          localStorage.setItem("miqat_v3_sound", JSON.stringify(savedNativeSound));
          M.selectPresetAdhan(soundId, title).catch(() => {});
          M.previewAdhan("preset", soundId).catch(() => {});
          return;
        }
      }
      if (typeof origPlay === "function") origPlay(soundId);
    };

    const origSync = window.syncNativePrayerBridge;
    window.syncNativePrayerBridge = function (timings) {
      if (typeof origSync === "function") origSync(timings);
      try {
        if (!timings || !M.isNative) return;
        const clean = (k) => String(timings[k] || "--:--").split(" ")[0];
        const locName = (typeof selectedLocation !== "undefined" && selectedLocation)
          ? (selectedLocation[lang] || selectedLocation.ar || "مكة المكرمة")
          : "مكة المكرمة";
        const hijriEl = document.getElementById("hijriDateTxt");
        const dateText = hijriEl ? hijriEl.textContent.trim() : "";
        M.syncAllWidgets({
          fajr: clean("Fajr"),
          dhuhr: clean("Dhuhr"),
          asr: clean("Asr"),
          maghrib: clean("Maghrib"),
          isha: clean("Isha"),
          city: locName.split("،")[0].split(",")[0].trim(),
          dateText
        }).catch(() => {});
      } catch (_) {}
    };

    function normLoc(s) {
      return String(s || "").trim().toLowerCase()
        .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/^ال/, "");
    }

    function applyResolvedGpsToMiqat(res) {
      if (typeof LOCATIONS_DATA === "undefined") return;
      const lat = Number(res.lat);
      const lon = Number(res.lng);
      const code = (res.countryCode || "").toUpperCase();
      const countryName = (res.country || "").trim();
      const cityName = (res.city || res.state || "").trim();

      let countryObj = code ? LOCATIONS_DATA.find((c) => String(c.code || "").toUpperCase() === code) : null;
      if (!countryObj && countryName) {
        const nc = normLoc(countryName);
        countryObj = LOCATIONS_DATA.find((c) =>
          normLoc(c.ar).includes(nc) || nc.includes(normLoc(c.ar)) ||
          normLoc(c.en).includes(nc) || nc.includes(normLoc(c.en)) ||
          normLoc(c.fr).includes(nc) || nc.includes(normLoc(c.fr))
        );
      }
      if (!countryObj) {
        countryObj = {
          code: code || "GPS",
          ar: countryName || "موقعي",
          fr: countryName || "Ma position",
          en: countryName || "My Location",
          defaultMethod: (typeof authorityMethod !== "undefined" ? authorityMethod : "3"),
          states: []
        };
        LOCATIONS_DATA.unshift(countryObj);
      }

      if (typeof selectedCountryCode !== "undefined") selectedCountryCode = countryObj.code;
      if (countryObj.defaultMethod && typeof authorityMethod !== "undefined") {
        authorityMethod = countryObj.defaultMethod;
        const authEl = document.getElementById("authoritySelect");
        if (authEl) authEl.value = authorityMethod;
      }

      let matchedIdx = -1;
      if (cityName && Array.isArray(countryObj.states)) {
        const nt = normLoc(cityName);
        matchedIdx = countryObj.states.findIndex((st) =>
          normLoc(st.ar).includes(nt) || nt.includes(normLoc(st.ar)) ||
          normLoc(st.fr).includes(nt) || nt.includes(normLoc(st.fr)) ||
          normLoc(st.en).includes(nt) || nt.includes(normLoc(st.en))
        );
      }

      let matchedState = null;
      if (matchedIdx >= 0) {
        matchedState = countryObj.states[matchedIdx];
        matchedState.lat = lat;
        matchedState.lon = lon;
      } else {
        const label = cityName || countryObj.ar;
        const existingGpsIdx = countryObj.states.findIndex((st) => st.__gps);
        const gpsState = { lat, lon, ar: label, fr: label, en: label, __gps: true };
        if (existingGpsIdx >= 0) {
          countryObj.states[existingGpsIdx] = gpsState;
          matchedIdx = existingGpsIdx;
        } else {
          countryObj.states.unshift(gpsState);
          matchedIdx = 0;
        }
        matchedState = gpsState;
      }

      if (typeof selectedLocation !== "undefined") {
        selectedLocation = {
          lat,
          lon,
          ar: matchedState.ar + "، " + countryObj.ar,
          fr: matchedState.fr + ", " + countryObj.fr,
          en: matchedState.en + ", " + countryObj.en
        };
      }

      if (typeof persistState === "function") persistState();
      if (typeof populateCountryAndStateSelectors === "function") populateCountryAndStateSelectors();
      const cSel = document.getElementById("countrySelect");
      if (cSel) cSel.value = countryObj.code;
      const sSel = document.getElementById("stateSelect");
      if (sSel && matchedIdx >= 0) sSel.value = String(matchedIdx);
      if (typeof applyLanguageUI === "function") applyLanguageUI();
      if (typeof fetchAndRenderTimings === "function") fetchAndRenderTimings();
    }

    async function runFullNativeGps(actionType) {
      const s = (typeof UI_STRINGS !== "undefined" && UI_STRINGS[lang]) ? UI_STRINGS[lang] : {};
      try {
        if (typeof setGpsModalStatus === "function") {
          setGpsModalStatus("info", s.gpsModalLocating || "جاري تحديد الموقع...");
        }
        const res = await M.detectGPSAutomatically({
          lang: (typeof lang !== "undefined" ? lang : "ar")
        });
        applyResolvedGpsToMiqat(res);
        if (typeof setGpsModalStatus === "function") {
          setGpsModalStatus("ok", s.gpsModalSuccess || "تم تحديد الموقع بنجاح");
        }
        if (typeof closeGpsPromptModal === "function") {
          setTimeout(() => {
            closeGpsPromptModal();
            if (actionType === "mosques" && typeof openMosquesOnGoogleMaps === "function") {
              openMosquesOnGoogleMaps(res.lat, res.lng);
            }
          }, 350);
        } else if (actionType === "mosques" && typeof openMosquesOnGoogleMaps === "function") {
          openMosquesOnGoogleMaps(res.lat, res.lng);
        }
      } catch (err) {
        const msg = (err && err.message) ? err.message : "يرجى الموافقة على إذن الموقع وتشغيل GPS";
        if (typeof setGpsModalStatus === "function") setGpsModalStatus("err", msg);
        else alert(msg);
      }
    }

    const gpsBtn = document.getElementById("gpsBtn");
    if (gpsBtn) {
      const freshGpsBtn = gpsBtn.cloneNode(true);
      gpsBtn.parentNode.replaceChild(freshGpsBtn, gpsBtn);
      freshGpsBtn.addEventListener("click", () => {
        if (M.isNative) {
          runFullNativeGps("location");
        } else if (typeof openGpsPromptModal === "function") {
          openGpsPromptModal("location");
        }
      });
    }

    const confirmBtn = document.getElementById("gpsModalConfirmBtn");
    if (confirmBtn) {
      const freshConfirm = confirmBtn.cloneNode(true);
      confirmBtn.parentNode.replaceChild(freshConfirm, confirmBtn);
      freshConfirm.addEventListener("click", () => {
        runFullNativeGps(typeof pendingGpsAction !== "undefined" ? pendingGpsAction : "location");
      });
    }




    if (typeof baseTimings !== "undefined" && baseTimings) {
      window.syncNativePrayerBridge(baseTimings);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMiqatV3);
  } else {
    initMiqatV3();
  }
})();
`;

  fs.writeFileSync(path.join(WEB_DIR, "miqat-v3-runtime.js"), runtimeJs, "utf8");

  const indexPath = path.join(WEB_DIR, "index.html");
  if (fs.existsSync(indexPath)) {
    let html = fs.readFileSync(indexPath, "utf8");
    html = html.replace(/\s*<script src="\.\/miqat-(?:native-bridge|v3-runtime|quran-star-back|clean-core|offset-dust|quran-nav-offline)\.js"><\/script>/g, "");
    const injectTags = `\n<script src="./miqat-native-bridge.js"></script>\n<script src="./miqat-v3-runtime.js"></script>\n</body>`;
    html = html.replace("</body>", injectTags);
    fs.writeFileSync(indexPath, html, "utf8");
    console.log("✔ تم ربط miqat-native-bridge.js و miqat-v3-runtime.js داخل www/index.html بنظافة تامة.");
  }
}

console.log("✔ اكتمل تنصيب Miqat v3 Clean Edition بنجاح تام!");
