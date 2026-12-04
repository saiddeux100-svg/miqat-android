/**
 * install-miqat-v3.mjs (Clean Edition)
 * سكربت تنصيب تلقائي صافٍ وموحّد لتطبيق ميقات:
 * 1) يركّب الـ 5 Widgets الجديدة وإضافتي الصوت (MiqatAudioPlugin) والموقع (MiqatLocationPlugin).
 * 2) يربط زر العودة الفعلي للهاتف (OnBackPressedCallback) في MainActivity.java مباشرة مع الواجهة.
 * 3) يحمّل ويدمج كامل القرآن الكريم بالخط العثماني (114 سورة / 6236 آية) + خط Amiri Quran داخل التطبيق للعمل دون إنترنت.
 * 4) يحقن جسر الأندرويد وملف التشغيل (miqat-v3-runtime.js) مرة واحدة فقط دون أي تكرار أو تراكم.
 */
import fs from "fs";
import path from "path";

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
console.log("==> [2/6] تجهيز ملفات الأذان الـ 5 في res/raw/...");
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
  { id: "adhan_makkah",  freqs: [293.66, 311.13, 369.99, 392.00, 440.00, 392.00] },
  { id: "adhan_madinah", freqs: [329.63, 349.23, 415.30, 440.00, 493.88, 440.00] },
  { id: "adhan_aqsa",    freqs: [261.63, 293.66, 329.63, 392.00, 349.23, 329.63] },
  { id: "adhan_egypt",   freqs: [293.66, 329.63, 349.23, 440.00, 392.00, 349.23] },
  { id: "adhan_afasy",   freqs: [246.94, 293.66, 329.63, 369.99, 440.00, 293.66] }
];

for (const v of adhanVoices) {
  const customMp3 = path.join(customAdhansDir, `${v.id}.mp3`);
  const existingMp3 = path.join(rawDir, `${v.id}.mp3`);
  const targetWav = path.join(rawDir, `${v.id}.wav`);
  if (fs.existsSync(customMp3)) {
    fs.copyFileSync(customMp3, existingMp3);
    if (fs.existsSync(targetWav)) fs.unlinkSync(targetWav);
  } else if (!fs.existsSync(existingMp3) && !fs.existsSync(targetWav)) {
    createMelodicWav(targetWav, v.freqs);
  }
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

  function initMiqatV3() {
    if (!window.MiqatNative) return;
    const M = window.MiqatNative;

    if (typeof SOUND_CATALOG !== "undefined" && Array.isArray(SOUND_CATALOG)) {
      SOUND_CATALOG.splice(0, SOUND_CATALOG.length,
        { id: "adhan_makkah",   ar: "أذان المسجد الحرام (مكة المكرمة)",     fr: "Adhan La Mecque (Masjid al-Haram)", en: "Makkah Adhan (Al-Haram)",     type: "preset", notes: [[293.66,.65,.08],[311.13,.6,.08],[369.99,.8,.1],[392,.9,.1]] },
        { id: "adhan_madinah",  ar: "أذان المسجد النبوي (المدينة المنورة)", fr: "Adhan Médine (Masjid an-Nabawi)",   en: "Madinah Adhan (Al-Nabawi)",   type: "preset", notes: [[329.63,.65,.08],[349.23,.6,.08],[415.3,.8,.1],[440,.9,.1]] },
        { id: "adhan_aqsa",     ar: "أذان المسجد الأقصى (القدس)",           fr: "Adhan Al-Aqsa (Jérusalem)",         en: "Al-Aqsa Adhan (Jerusalem)",   type: "preset", notes: [[261.63,.65,.08],[293.66,.6,.08],[329.63,.8,.1],[392,.9,.1]] },
        { id: "adhan_egypt",    ar: "الأذان المصري (عبد الباسط)",           fr: "Adhan Égyptien (Abdul Basit)",      en: "Egyptian Adhan (Abdul Basit)",type: "preset", notes: [[293.66,.65,.08],[329.63,.6,.08],[349.23,.8,.1],[440,.9,.1]] },
        { id: "adhan_afasy",    ar: "أذان مشاري راشد العفاسي",              fr: "Adhan Mishary Al-Afasy",            en: "Mishary Al-Afasy Adhan",      type: "preset", notes: [[246.94,.65,.08],[293.66,.6,.08],[329.63,.8,.1],[369.99,.9,.1]] },
        { id: "custom_device",  ar: "📁 ملف أذان محمّل من الهاتف",          fr: "📁 Fichier audio du téléphone",     en: "📁 Audio file from phone",    type: "file" },
        { id: "phone_ringtone", ar: "🔔 رنة من رنات الهاتف",                fr: "🔔 Sonnerie du téléphone",          en: "🔔 Phone system ringtone",    type: "ringtone" },
        { id: "silent_mode",    ar: "🔇 صامت",                              fr: "🔇 Silencieux",                     en: "🔇 Silent",                   type: "silent" }
      );
    }

    let savedNativeSound = JSON.parse(localStorage.getItem("miqat_v3_sound") || "null") || {
      type: "preset", value: "adhan_makkah", title: "أذان المسجد الحرام (مكة المكرمة)"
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
