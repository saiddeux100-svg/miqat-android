/**
 * install-miqat-v3.mjs
 * سكربت تنصيب تلقائي شامل لتطبيق ميقات (الإصدار v3):
 * - يركّب الـ 5 Widgets الجديدة (بدون خانات ولا إطارات، مع شريط ملون متناسق للصلاة القادمة فقط).
 * - يزيل الويدجت القديم المعطّل من AndroidManifest ويحوّل أي تحديث قديم نحو الـ 5 Widgets الجديدة.
 * - يركّب إضافتي MiqatAudioPlugin (5 أذانات + تحميل صوت من الهاتف + رنات الهاتف)
 *   و MiqatLocationPlugin (إذن الموقع -> تشغيل GPS -> تحديث البلد والمدينة تلقائياً).
 * - يحافظ على MiqatNativePlugin وجدولة الأذان في الخلفية ويسجل الإضافات الثلاث في MainActivity.
 * - يربط واجهة www/index.html تلقائياً دون أي تعديل يدوي على ملف index.html!
 */
import fs from "fs";
import path from "path";

const SRC = path.resolve("miqat_v3");
const ANDROID_MAIN = path.resolve("android/app/src/main");
const BUILD_GRADLE = path.resolve("android/app/build.gradle");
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

// ---------- 1) نسخ ملفات الموارد والـ Java من miqat_v3 ----------
console.log("==> 1) نسخ موارد الـ 5 Widgets وملفات Java...");
copyRecursive(path.join(SRC, "res"), path.join(ANDROID_MAIN, "res"));
copyRecursive(path.join(SRC, "java"), path.join(ANDROID_MAIN, "java"));

// ---------- 2) ضمان قراءة الـ 5 Widgets من المخزنين (MiqatPrayerPrefs + miqat_prayer_prefs) ----------
const baseWidgetPath = path.join(JAVA_PKG_DIR, "BasePrayerWidgetProvider.java");
if (fs.existsSync(baseWidgetPath)) {
  let bw = fs.readFileSync(baseWidgetPath, "utf8");
  const fallbackHelper = `
    private static String pickPref(SharedPreferences primary, SharedPreferences fallback, String key, String defVal) {
        String v = primary.getString(key, null);
        if (v != null && !v.trim().isEmpty() && !"--:--".equals(v.trim())) return v.trim();
        if (fallback != null) {
            v = fallback.getString(key, null);
            if (v != null && !v.trim().isEmpty()) return v.trim();
        }
        return defVal;
    }
`;
  if (!bw.includes("pickPref(")) {
    bw = bw.replaceAll(
      'SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);',
      'SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);\n        SharedPreferences legacy = context.getSharedPreferences("miqat_prayer_prefs", Context.MODE_PRIVATE);'
    );
    bw = bw.replace('safeTime(prefs.getString("fajr",    null))', 'safeTime(pickPref(prefs, legacy, "fajr", null))');
    bw = bw.replace('safeTime(prefs.getString("dhuhr",   null))', 'safeTime(pickPref(prefs, legacy, "dhuhr", null))');
    bw = bw.replace('safeTime(prefs.getString("asr",     null))', 'safeTime(pickPref(prefs, legacy, "asr", null))');
    bw = bw.replace('safeTime(prefs.getString("maghrib", null))', 'safeTime(pickPref(prefs, legacy, "maghrib", null))');
    bw = bw.replace('safeTime(prefs.getString("isha",    null))', 'safeTime(pickPref(prefs, legacy, "isha", null))');
    bw = bw.replace(
      'String dateStr = prefs.getString("widget_date", fallbackDate);',
      'String dateStr = pickPref(prefs, legacy, "widget_date", pickPref(legacy, null, "hijri", fallbackDate));'
    );
    bw = bw.replace(
      'String cityStr = prefs.getString("widget_city", "مكة المكرمة");',
      'String cityStr = pickPref(prefs, legacy, "widget_city", pickPref(legacy, null, "city", "مكة المكرمة"));'
    );
    bw = bw.replace('private static String safeTime(', fallbackHelper + '\n    private static String safeTime(');
    fs.writeFileSync(baseWidgetPath, bw, "utf8");
  }
}


// ---------- 2.5) ضمان نسخة نظيفة من MiqatLocationPlugin بدون مكتبات GMS خارجية ----------
const locPluginPath = path.join(JAVA_PKG_DIR, "MiqatLocationPlugin.java");
if (!fs.existsSync(locPluginPath) || fs.readFileSync(locPluginPath, "utf8").includes("com.google.android.gms")) {
  console.log("==> تصحيح MiqatLocationPlugin.java للعمل مباشرة بدون مكتبات GMS...");
  fs.writeFileSync(locPluginPath, `package com.miqat.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.location.Address;
import android.location.Geocoder;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.List;
import java.util.Locale;

@CapacitorPlugin(
    name = "MiqatLocation",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        )
    }
)
public class MiqatLocationPlugin extends Plugin {

    @PluginMethod
    public void detectLocationAndAddress(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "onLocationPermissionResult");
            return;
        }
        checkGpsEnabledThenFetch(call);
    }

    @PermissionCallback
    private void onLocationPermissionResult(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) {
            checkGpsEnabledThenFetch(call);
        } else {
            call.reject("تم رفض إذن الموقع. يرجى الموافقة على الإذن لتحديد موقعك تلقائياً.", "PERMISSION_DENIED");
        }
    }

    private void checkGpsEnabledThenFetch(PluginCall call) {
        if (isLocationServiceEnabled()) {
            fetchCoordinatesAndReverseGeocode(call);
            return;
        }
        Intent intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        startActivityForResult(call, intent, "onGpsSettingsScreenResult");
    }

    @ActivityCallback
    private void onGpsSettingsScreenResult(PluginCall call, ActivityResult result) {
        if (isLocationServiceEnabled()) {
            fetchCoordinatesAndReverseGeocode(call);
        } else {
            call.reject("خدمة GPS لا تزال مغلقة. يرجى تشغيلها ثم المحاولة مجدداً.", "GPS_DISABLED");
        }
    }

    private boolean isLocationServiceEnabled() {
        LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return false;
        boolean gps = false;
        boolean net = false;
        try { gps = lm.isProviderEnabled(LocationManager.GPS_PROVIDER); } catch (Exception ignored) {}
        try { net = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER); } catch (Exception ignored) {}
        return gps || net;
    }

    @SuppressLint("MissingPermission")
    private void fetchCoordinatesAndReverseGeocode(PluginCall call) {
        final String lang = call.getString("lang", "ar");
        final Context ctx = getContext();
        final LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            call.reject("خدمة الموقع غير متوفرة", "LOCATION_UNAVAILABLE");
            return;
        }

        final boolean[] done = {false};
        final Handler handler = new Handler(Looper.getMainLooper());

        final LocationListener listener = new LocationListener() {
            @Override
            public void onLocationChanged(@NonNull Location location) {
                if (!done[0]) {
                    done[0] = true;
                    handler.removeCallbacksAndMessages(null);
                    try { lm.removeUpdates(this); } catch (Exception ignored) {}
                    resolveAddressAndReturn(call, location.getLatitude(), location.getLongitude(), lang);
                }
            }
            @Override public void onStatusChanged(String p, int s, Bundle e) {}
            @Override public void onProviderEnabled(@NonNull String p) {}
            @Override public void onProviderDisabled(@NonNull String p) {}
        };

        try {
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, listener, Looper.getMainLooper());
            }
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 1000L, 0f, listener, Looper.getMainLooper());
            }
        } catch (Exception e) {
            Location last = getBestLastKnown(lm);
            if (last != null) {
                resolveAddressAndReturn(call, last.getLatitude(), last.getLongitude(), lang);
            } else {
                call.reject("تعذر تحديد الموقع عبر GPS.", "LOCATION_ERROR");
            }
            return;
        }

        handler.postDelayed(() -> {
            if (!done[0]) {
                done[0] = true;
                try { lm.removeUpdates(listener); } catch (Exception ignored) {}
                Location last = getBestLastKnown(lm);
                if (last != null) {
                    resolveAddressAndReturn(call, last.getLatitude(), last.getLongitude(), lang);
                } else {
                    call.reject("انتهت مهلة التقاط إشارة GPS. حاول قرب نافذة أو في مكان مفتوح.", "LOCATION_TIMEOUT");
                }
            }
        }, 12000L);
    }

    @SuppressLint("MissingPermission")
    private Location getBestLastKnown(LocationManager lm) {
        Location g = null;
        Location n = null;
        try { g = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER); } catch (Exception ignored) {}
        try { n = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER); } catch (Exception ignored) {}
        if (g != null && n != null) return g.getTime() >= n.getTime() ? g : n;
        return g != null ? g : n;
    }

    private void resolveAddressAndReturn(PluginCall call, double lat, double lng, String lang) {
        new Thread(() -> {
            String country = "";
            String countryCode = "";
            String city = "";
            String state = "";

            try {
                Locale locale = new Locale(lang != null ? lang : "ar");
                Geocoder geocoder = new Geocoder(getContext(), locale);
                List<Address> addresses = geocoder.getFromLocation(lat, lng, 1);
                if (addresses != null && !addresses.isEmpty()) {
                    Address a = addresses.get(0);
                    country = a.getCountryName() != null ? a.getCountryName() : "";
                    countryCode = a.getCountryCode() != null ? a.getCountryCode() : "";
                    state = a.getAdminArea() != null ? a.getAdminArea() : "";
                    if (a.getLocality() != null && !a.getLocality().isEmpty()) {
                        city = a.getLocality();
                    } else if (a.getSubAdminArea() != null && !a.getSubAdminArea().isEmpty()) {
                        city = a.getSubAdminArea();
                    } else {
                        city = state;
                    }
                }
            } catch (Exception ignored) {}

            JSObject ret = new JSObject();
            ret.put("lat", lat);
            ret.put("lng", lng);
            ret.put("country", country);
            ret.put("countryCode", countryCode);
            ret.put("city", city);
            ret.put("state", state);
            call.resolve(ret);
        }).start();
    }

    @PluginMethod
    public void syncWidgets(PluginCall call) {
        BasePrayerWidgetProvider.savePrayerDataAndRefresh(
                getContext(),
                call.getString("fajr", "--:--"),
                call.getString("dhuhr", "--:--"),
                call.getString("asr", "--:--"),
                call.getString("maghrib", "--:--"),
                call.getString("isha", "--:--"),
                call.getString("dateText", ""),
                call.getString("city", "")
        );
        call.resolve();
    }
}
`, "utf8");
}

// ---------- 3) تحويل PrayerWidgetProvider القديم ليحدّث الـ 5 Widgets الجديدة ----------
const oldWidgetJava = path.join(JAVA_PKG_DIR, "PrayerWidgetProvider.java");
fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
fs.writeFileSync(oldWidgetJava, `package com.miqat.app;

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
`, "utf8");

// ---------- 4) تجهيز 5 أصوات أذان في res/raw/ (MP3 إن وُجدت في adhans/ وإلا نغمات WAV مميزة) ----------
console.log("==> 2) تجهيز ملفات الأذان الـ 5 في res/raw/...");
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

// ---------- 5) لا حاجة لمكتبات GMS خارجية (الموقع يعمل مباشرة بنظام أندرويد الأصلي) ----------
console.log("==> 3) جاهز بدون مكتبات خارجية إضافية...");

// ---------- 6) تسجيل الإضافات الثلاث في MainActivity.java ----------
console.log("==> 4) تسجيل الإضافات (MiqatNative + MiqatAudio + MiqatLocation) في MainActivity.java...");
const hasLegacyNative = fs.existsSync(path.join(JAVA_PKG_DIR, "MiqatNativePlugin.java"));
const mainActivityCode = `package com.miqat.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        ${hasLegacyNative ? "registerPlugin(MiqatNativePlugin.class);" : ""}
        registerPlugin(MiqatAudioPlugin.class);
        registerPlugin(MiqatLocationPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
fs.writeFileSync(MAIN_ACTIVITY, mainActivityCode, "utf8");

// ---------- 7) تحديث AndroidManifest.xml (الأذونات + استبدال الويدجت القديم بالـ 5 Widgets الجديدة) ----------
console.log("==> 5) تحديث AndroidManifest.xml...");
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

  // إزالة الويدجت القديم المعطّل من قائمة الويدجت في الهاتف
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

// ---------- 8) حقن الجسر والواجهة المحدّثة تلقائياً داخل www/index.html ----------
console.log("==> 6) ربط واجهة الأذان والـ GPS والـ 5 Widgets داخل www/index.html تلقائياً...");
const bridgeSrc = path.join(SRC, "web/miqat-native-bridge.js");
if (fs.existsSync(WEB_DIR)) {
  if (fs.existsSync(bridgeSrc)) {
    fs.copyFileSync(bridgeSrc, path.join(WEB_DIR, "miqat-native-bridge.js"));
  }

  const runtimeJs = `/**
 * miqat-v3-runtime.js
 * يربط واجهة تطبيق ميقات تلقائياً بـ:
 * 1) 5 أصوات أذان مجانية + تحميل صوت من الهاتف + اختيار رنة من رنات الهاتف
 * 2) زر GPS: طلب إذن الموقع -> نافذة تشغيل GPS -> تحديث البلد والمدينة أوتوماتيكياً
 * 3) مزامنة فورية للـ 5 Widgets الجديدة
 */
(function () {
  function initMiqatV3() {
    if (!window.MiqatNative) return;
    const M = window.MiqatNative;

    // 1) تحديث قائمة الأصوات إلى 5 أذانات مجانية + ملف من الهاتف + رنة من الهاتف + صامت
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

    // حفظ مسار الصوت المخصص / الرنة في localStorage
    let savedNativeSound = JSON.parse(localStorage.getItem("miqat_v3_sound") || "null") || {
      type: "preset", value: "adhan_makkah", title: "أذان المسجد الحرام (مكة المكرمة)"
    };

    // 2) إضافة زر "اختيار رنة من رنات الهاتف" داخل نافذة الأصوات #soundModal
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
            if (String(err && err.message || err).indexOf("CANCELLED") === -1) {
              alert((err && err.message) || "تعذر فتح رنات الهاتف");
            }
          }
        });

        // داخل التطبيق الأصلي: زر التحميل يفتح متصفح ملفات الصوت الأصلي مع إذن دائم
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
              if (String(err && err.message || err).indexOf("CANCELLED") === -1) {
                alert("تعذر تحميل الملف: " + ((err && err.message) || err));
              }
            }
          }, true);
        }
      }
    }

    // 3) ترقية تشغيل وإيقاف المعاينة الصوتية لاستخدام MiqatAudioPlugin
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
          const obj = (typeof SOUND_CATALOG !== "undefined") ? SOUND_CATALOG.find(x => x.id === soundId) : null;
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

    // 4) ترقية مزامنة الـ 5 Widgets الجديدة تلقائياً عند كل تحديث لمواقيت الصلاة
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
          dateText: dateText
        }).catch(() => {});
      } catch (_) {}
    };

    // 5) ترقية الـ GPS: إذن الموقع من الهاتف -> شاشة تشغيل GPS -> تحديث البلد والمدينة أوتوماتيكياً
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

      let countryObj = null;
      if (code) {
        countryObj = LOCATIONS_DATA.find(c => String(c.code || "").toUpperCase() === code);
      }
      if (!countryObj && countryName) {
        const nc = normLoc(countryName);
        countryObj = LOCATIONS_DATA.find(c =>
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

      if (typeof selectedCountryCode !== "undefined") {
        selectedCountryCode = countryObj.code;
      }
      if (countryObj.defaultMethod && typeof authorityMethod !== "undefined") {
        authorityMethod = countryObj.defaultMethod;
        const authEl = document.getElementById("authoritySelect");
        if (authEl) authEl.value = authorityMethod;
      }

      let matchedIdx = -1;
      if (cityName && Array.isArray(countryObj.states)) {
        const nt = normLoc(cityName);
        matchedIdx = countryObj.states.findIndex(st =>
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
        const existingGpsIdx = countryObj.states.findIndex(st => st.__gps);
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

      const arFull = matchedState.ar + "، " + countryObj.ar;
      const frFull = matchedState.fr + ", " + countryObj.fr;
      const enFull = matchedState.en + ", " + countryObj.en;

      if (typeof selectedLocation !== "undefined") {
        selectedLocation = { lat, lon, ar: arFull, fr: frFull, en: enFull };
      }

      if (typeof persistState === "function") persistState();
      if (typeof populateCountryAndStateSelectors === "function") {
        populateCountryAndStateSelectors();
      }
      const cSel = document.getElementById("countrySelect");
      if (cSel) {
        cSel.value = countryObj.code;
        cSel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      setTimeout(() => {
        const sSel = document.getElementById("stateSelect");
        if (sSel && matchedIdx >= 0) {
          sSel.value = String(matchedIdx);
        }
        if (typeof selectedLocation !== "undefined") {
          selectedLocation = { lat, lon, ar: arFull, fr: frFull, en: enFull };
        }
        if (typeof persistState === "function") persistState();
        if (typeof applyLanguageUI === "function") applyLanguageUI();
        if (typeof fetchAndRenderTimings === "function") fetchAndRenderTimings();
      }, 40);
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

    // مزامنة أولية للويدجت إن كانت المواقيت محسوبة بالفعل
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
  fs.writeFileSync(path.join(WEB_DIR, "miqat-offset-dust.js"), '\n(function () {\n  const OFFSET_KEY = "miqat_prayer_offsets_v1";\n  const MIN_OFFSET = -30;\n  const MAX_OFFSET = 30;\n\n  let savedOffsets = loadSavedOffsets();\n  let draftOffsets = { ...savedOffsets };\n  let editMode = false;\n  let rawSourceTimings = null;\n  let dustTimer = null;\n\n  function loadSavedOffsets() {\n    try {\n      const parsed = JSON.parse(localStorage.getItem(OFFSET_KEY) || "{}");\n      const base = { Fajr: 0, Sunrise: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0 };\n      Object.keys(base).forEach((k) => {\n        const val = Number(parsed && parsed[k]);\n        if (!Number.isNaN(val)) {\n          base[k] = Math.max(MIN_OFFSET, Math.min(MAX_OFFSET, Math.round(val)));\n        }\n      });\n      return base;\n    } catch (_) {\n      return { Fajr: 0, Sunrise: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0 };\n    }\n  }\n\n  function persistOffsets(mapObj) {\n    try {\n      localStorage.setItem(OFFSET_KEY, JSON.stringify(mapObj));\n    } catch (_) {}\n  }\n\n  function fmtSigned(num) {\n    const n = Number(num) || 0;\n    return n > 0 ? "+" + n : String(n);\n  }\n\n  function addMinutesToClock(timeStr, deltaMin) {\n    const clean = String(timeStr || "00:00").trim().split(" ")[0];\n    const parts = clean.split(":");\n    const hh = Number(parts[0]);\n    const mm = Number(parts[1]);\n    if (Number.isNaN(hh) || Number.isNaN(mm)) return clean;\n    const total = (((hh * 60 + mm + (Number(deltaMin) || 0)) % 1440) + 1440) % 1440;\n    const outH = String(Math.floor(total / 60)).padStart(2, "0");\n    const outM = String(total % 60).padStart(2, "0");\n    return outH + ":" + outM;\n  }\n\n  function buildShiftedTimings(source, mapObj) {\n    if (!source) return source;\n    const out = { ...source };\n    Object.keys(mapObj).forEach((key) => {\n      const delta = Number(mapObj[key]) || 0;\n      if (out[key]) {\n        const extra = String(out[key]).includes(" ") ? " " + String(out[key]).split(" ").slice(1).join(" ") : "";\n        out[key] = addMinutesToClock(out[key], delta) + extra;\n      }\n    });\n    return out;\n  }\n\n  function injectOffsetCss() {\n    if (document.getElementById("mqOffsetFeatureCss")) return;\n    const style = document.createElement("style");\n    style.id = "mqOffsetFeatureCss";\n    style.textContent = `\n      #pagePrayers {\n        padding-bottom: 122px;\n      }\n      #pagePrayers .top-header {\n        gap: 5px;\n      }\n      #pagePrayers .prayers-stack {\n        gap: 5.5px;\n      }\n      #pagePrayers .prayer-card {\n        padding: 8px 10px;\n        gap: 6px;\n        border-radius: 13px;\n      }\n\n      .mq-actions-row {\n        margin-top: 7px;\n        display: flex;\n        align-items: center;\n        justify-content: stretch;\n        gap: 8px;\n      }\n      .mq-btn-main,\n      .mq-btn-cancel {\n        flex: 1;\n        min-width: 0;\n        border-radius: 12px;\n        padding: 8.5px 10px;\n        font-size: 0.8rem;\n        font-weight: 700;\n        cursor: pointer;\n        backdrop-filter: blur(10px);\n        -webkit-backdrop-filter: blur(10px);\n        transition: transform 0.14s ease, opacity 0.18s ease, background 0.18s ease;\n        white-space: nowrap;\n      }\n      .mq-btn-main:active,\n      .mq-btn-cancel:active {\n        transform: scale(0.97);\n      }\n      .mq-btn-main {\n        background: var(--card);\n        color: #ffffff;\n        border: 1px solid rgba(255, 255, 255, 0.24);\n      }\n      .mq-btn-main.save-mode {\n        background: rgba(16, 185, 129, 0.26);\n        border-color: rgba(110, 231, 183, 0.65);\n        color: #ecfdf5;\n      }\n      .mq-btn-cancel {\n        background: rgba(15, 23, 42, 0.75);\n        border: 1px solid rgba(248, 113, 113, 0.5);\n        color: #fecaca;\n      }\n\n      .mq-edit-group {\n        display: inline-flex;\n        align-items: center;\n        gap: 3px;\n        flex-shrink: 0;\n        direction: ltr;\n      }\n      .mq-pm-btn {\n        width: 22px;\n        height: 24px;\n        border-radius: 6px;\n        border: 0.8px solid rgba(255, 255, 255, 0.25);\n        background: var(--card);\n        color: #ffffff;\n        font-size: 0.88rem;\n        font-weight: 300;\n        line-height: 1;\n        padding: 0;\n        display: inline-flex;\n        align-items: center;\n        justify-content: center;\n        cursor: pointer;\n      }\n      .mq-pm-btn:active {\n        transform: scale(0.92);\n      }\n      .mq-val-box {\n        min-width: 30px;\n        height: 24px;\n        padding: 0 5px;\n        border-radius: 6px;\n        border: 0.8px solid rgba(255, 255, 255, 0.34);\n        background: var(--card);\n        color: #ffffff;\n        font-size: 0.74rem;\n        font-weight: 300;\n        font-variant-numeric: tabular-nums;\n        display: inline-flex;\n        align-items: center;\n        justify-content: center;\n        user-select: none;\n      }\n      .mq-val-box.saved-only {\n        min-width: 24px;\n        height: 20px;\n        padding: 0 4px;\n        font-size: 0.68rem;\n        font-weight: 400;\n        border-color: rgba(255, 224, 102, 0.55);\n        color: #ffe082;\n        cursor: pointer;\n      }\n\n      .mq-dust-overlay {\n        position: fixed;\n        inset: 0;\n        z-index: 240;\n        background: rgba(2, 6, 23, 0.52);\n        backdrop-filter: blur(4px);\n        -webkit-backdrop-filter: blur(4px);\n        display: none;\n        align-items: center;\n        justify-content: center;\n        padding: 18px;\n      }\n      .mq-dust-overlay.open {\n        display: flex;\n      }\n      .mq-dust-panel {\n        position: relative;\n        width: 100%;\n        max-width: 325px;\n        background: rgba(15, 23, 42, 0.95);\n        border: 1px solid rgba(255, 255, 255, 0.16);\n        border-radius: 18px;\n        padding: 18px 16px 15px;\n        color: #f8fafc;\n        box-shadow: 0 18px 42px rgba(0, 0, 0, 0.55);\n        text-align: center;\n        overflow: visible;\n        animation: mqPanelIn 0.24s cubic-bezier(0.16, 1, 0.3, 1) forwards;\n      }\n      @keyframes mqPanelIn {\n        0% { opacity: 0; transform: scale(0.92) translateY(8px); filter: blur(6px); }\n        100% { opacity: 1; transform: scale(1) translateY(0); filter: blur(0); }\n      }\n      .mq-dust-panel.dust-vanish {\n        animation: mqDustVanish 0.72s cubic-bezier(0.22, 1, 0.36, 1) forwards;\n        pointer-events: none;\n      }\n      @keyframes mqDustVanish {\n        0% { opacity: 1; transform: scale(1) translateY(0); filter: blur(0px); }\n        45% { opacity: 0.72; transform: scale(1.03) translateY(-4px); filter: blur(3.5px); }\n        100% { opacity: 0; transform: scale(1.14) translateY(-18px); filter: blur(14px); }\n      }\n      .mq-dust-title {\n        font-size: 0.94rem;\n        font-weight: 700;\n        color: #ffe082;\n        margin-bottom: 6px;\n      }\n      .mq-dust-desc {\n        font-size: 0.79rem;\n        font-weight: 300;\n        color: #cbd5e1;\n        line-height: 1.5;\n        margin-bottom: 14px;\n      }\n      .mq-dust-btns {\n        display: flex;\n        gap: 8px;\n      }\n      .mq-dust-action {\n        flex: 1;\n        padding: 9px 10px;\n        border-radius: 11px;\n        border: 1px solid rgba(255, 255, 255, 0.16);\n        font-size: 0.79rem;\n        font-weight: 700;\n        cursor: pointer;\n      }\n      .mq-dust-action.yes {\n        background: rgba(239, 68, 68, 0.25);\n        border-color: rgba(248, 113, 113, 0.55);\n        color: #fecaca;\n      }\n      .mq-dust-action.no {\n        background: rgba(255, 255, 255, 0.08);\n        color: #f8fafc;\n      }\n      .mq-dust-speck {\n        position: absolute;\n        border-radius: 50%;\n        pointer-events: none;\n        background: rgba(255, 255, 255, 0.88);\n        box-shadow: 0 0 6px rgba(255, 242, 198, 0.7);\n        animation: mqSpeckDrift var(--dur, 680ms) ease-out forwards;\n      }\n      @keyframes mqSpeckDrift {\n        0% { opacity: 0.95; transform: translate(0, 0) scale(1); }\n        100% { opacity: 0; transform: translate(var(--tx, 20px), var(--ty, -32px)) scale(0.15); }\n      }\n    `;\n    document.head.appendChild(style);\n  }\n\n  function createDustDialog() {\n    if (document.getElementById("mqDustDialog")) return;\n    const wrap = document.createElement("div");\n    wrap.id = "mqDustDialog";\n    wrap.className = "mq-dust-overlay";\n    wrap.setAttribute("role", "dialog");\n    wrap.setAttribute("aria-modal", "true");\n    wrap.innerHTML = `\n      <div class="mq-dust-panel" id="mqDustPanel">\n        <div class="mq-dust-title">تأكيد إلغاء التعديلات</div>\n        <div class="mq-dust-desc">هل تريد إلغاء جميع تعديلات الدقائق وإرجاع مواقيت الصلاة إلى أصلها؟</div>\n        <div class="mq-dust-btns">\n          <button type="button" class="mq-dust-action yes" id="mqDustYesBtn">إلغاء التعديلات</button>\n          <button type="button" class="mq-dust-action no" id="mqDustNoBtn">تراجع</button>\n        </div>\n      </div>\n    `;\n    document.body.appendChild(wrap);\n\n    document.getElementById("mqDustNoBtn").addEventListener("click", () => {\n      wrap.classList.remove("open");\n    });\n\n    document.getElementById("mqDustYesBtn").addEventListener("click", () => {\n      const panel = document.getElementById("mqDustPanel");\n      emitDustSpecks(panel);\n      if (panel) panel.classList.add("dust-vanish");\n      clearTimeout(dustTimer);\n      dustTimer = setTimeout(() => {\n        wrap.classList.remove("open");\n        if (panel) panel.classList.remove("dust-vanish");\n        savedOffsets = { Fajr: 0, Sunrise: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0 };\n        draftOffsets = { ...savedOffsets };\n        editMode = false;\n        persistOffsets(savedOffsets);\n        redrawList();\n      }, 720);\n    });\n  }\n\n  function emitDustSpecks(panelEl) {\n    if (!panelEl) return;\n    panelEl.querySelectorAll(".mq-dust-speck").forEach((n) => n.remove());\n    const rect = panelEl.getBoundingClientRect();\n    for (let i = 0; i < 44; i++) {\n      const speck = document.createElement("span");\n      speck.className = "mq-dust-speck";\n      const sz = 2 + Math.random() * 3.5;\n      speck.style.width = sz + "px";\n      speck.style.height = sz + "px";\n      speck.style.left = (Math.random() * rect.width) + "px";\n      speck.style.top = (Math.random() * rect.height) + "px";\n      speck.style.opacity = String(0.55 + Math.random() * 0.45);\n      speck.style.setProperty("--tx", ((Math.random() - 0.5) * 95).toFixed(1) + "px");\n      speck.style.setProperty("--ty", (-20 - Math.random() * 58).toFixed(1) + "px");\n      speck.style.setProperty("--dur", Math.round(520 + Math.random() * 240) + "ms");\n      panelEl.appendChild(speck);\n    }\n  }\n\n  function renderActionButtons() {\n    const stack = document.getElementById("prayersStack");\n    if (!stack) return;\n    let bar = document.getElementById("mqOffsetActionsRow");\n    if (!bar) {\n      bar = document.createElement("div");\n      bar.id = "mqOffsetActionsRow";\n      bar.className = "mq-actions-row";\n      stack.insertAdjacentElement("afterend", bar);\n    }\n    bar.innerHTML = "";\n\n    if (!editMode) {\n      const editBtn = document.createElement("button");\n      editBtn.type = "button";\n      editBtn.className = "mq-btn-main";\n      editBtn.textContent = "تعديل مواقيت الصلاة";\n      editBtn.addEventListener("click", () => {\n        draftOffsets = { ...savedOffsets };\n        editMode = true;\n        redrawList();\n      });\n      bar.appendChild(editBtn);\n    } else {\n      const saveBtn = document.createElement("button");\n      saveBtn.type = "button";\n      saveBtn.className = "mq-btn-main save-mode";\n      saveBtn.textContent = "حفظ التعديلات";\n      saveBtn.addEventListener("click", () => {\n        savedOffsets = { ...draftOffsets };\n        editMode = false;\n        persistOffsets(savedOffsets);\n        redrawList();\n      });\n\n      const cancelBtn = document.createElement("button");\n      cancelBtn.type = "button";\n      cancelBtn.className = "mq-btn-cancel";\n      cancelBtn.textContent = "إلغاء التعديلات";\n      cancelBtn.addEventListener("click", () => {\n        createDustDialog();\n        const wrap = document.getElementById("mqDustDialog");\n        const panel = document.getElementById("mqDustPanel");\n        if (panel) panel.classList.remove("dust-vanish");\n        if (wrap) wrap.classList.add("open");\n      });\n\n      bar.appendChild(saveBtn);\n      bar.appendChild(cancelBtn);\n    }\n  }\n\n  function attachControlsToCards() {\n    const stack = document.getElementById("prayersStack");\n    if (!stack || typeof PRAYERS === "undefined") return;\n    const cards = stack.querySelectorAll(".prayer-card");\n\n    cards.forEach((card, idx) => {\n      const p = PRAYERS[idx];\n      if (!p) return;\n      const right = card.querySelector(".p-right");\n      const clockEl = right ? right.querySelector(".p-clock") : null;\n      if (!right || !clockEl) return;\n\n      right.querySelectorAll(".mq-edit-group, .mq-val-box").forEach((n) => n.remove());\n\n      const curVal = editMode ? (Number(draftOffsets[p.key]) || 0) : (Number(savedOffsets[p.key]) || 0);\n\n      if (editMode) {\n        const grp = document.createElement("div");\n        grp.className = "mq-edit-group";\n\n        const plusBtn = document.createElement("button");\n        plusBtn.type = "button";\n        plusBtn.className = "mq-pm-btn";\n        plusBtn.textContent = "+";\n        plusBtn.setAttribute("aria-label", "زيادة دقيقة");\n\n        const valBox = document.createElement("span");\n        valBox.className = "mq-val-box";\n        valBox.textContent = fmtSigned(curVal);\n\n        const minusBtn = document.createElement("button");\n        minusBtn.type = "button";\n        minusBtn.className = "mq-pm-btn";\n        minusBtn.textContent = "-";\n        minusBtn.setAttribute("aria-label", "إنقاص دقيقة");\n\n        const refreshRowTime = () => {\n          const v = Number(draftOffsets[p.key]) || 0;\n          valBox.textContent = fmtSigned(v);\n          if (rawSourceTimings && rawSourceTimings[p.key]) {\n            clockEl.textContent = addMinutesToClock(rawSourceTimings[p.key], v);\n          }\n        };\n\n        plusBtn.addEventListener("click", (ev) => {\n          ev.stopPropagation();\n          const v = Number(draftOffsets[p.key]) || 0;\n          draftOffsets[p.key] = Math.min(MAX_OFFSET, v + 1);\n          refreshRowTime();\n        });\n\n        minusBtn.addEventListener("click", (ev) => {\n          ev.stopPropagation();\n          const v = Number(draftOffsets[p.key]) || 0;\n          draftOffsets[p.key] = Math.max(MIN_OFFSET, v - 1);\n          refreshRowTime();\n        });\n\n        grp.appendChild(plusBtn);\n        grp.appendChild(valBox);\n        grp.appendChild(minusBtn);\n        right.insertBefore(grp, clockEl);\n      } else if (curVal !== 0) {\n        const badge = document.createElement("span");\n        badge.className = "mq-val-box saved-only";\n        badge.textContent = fmtSigned(curVal);\n        badge.addEventListener("click", (ev) => {\n          ev.stopPropagation();\n          draftOffsets = { ...savedOffsets };\n          editMode = true;\n          redrawList();\n        });\n        right.insertBefore(badge, clockEl);\n      }\n    });\n\n    renderActionButtons();\n  }\n\n  let busyRedraw = false;\n  function redrawList() {\n    if (busyRedraw) return;\n    busyRedraw = true;\n    try {\n      const srcTimings = rawSourceTimings || (typeof baseTimings !== "undefined" ? baseTimings : null);\n      if (srcTimings && typeof origRenderPrayers === "function") {\n        const activeMap = editMode ? draftOffsets : savedOffsets;\n        origRenderPrayers(buildShiftedTimings(srcTimings, activeMap));\n        if (typeof baseTimings !== "undefined") {\n          baseTimings = srcTimings;\n        }\n        attachControlsToCards();\n      } else {\n        attachControlsToCards();\n      }\n    } finally {\n      busyRedraw = false;\n    }\n  }\n\n  const origRenderPrayers = window.renderPrayersList;\n  if (typeof origRenderPrayers === "function") {\n    window.renderPrayersList = function (timings) {\n      if (busyRedraw) {\n        origRenderPrayers(timings);\n        attachControlsToCards();\n        return;\n      }\n      if (timings) {\n        rawSourceTimings = { ...timings };\n      }\n      busyRedraw = true;\n      try {\n        const activeMap = editMode ? draftOffsets : savedOffsets;\n        const shifted = buildShiftedTimings(rawSourceTimings, activeMap);\n        origRenderPrayers(shifted);\n        if (typeof baseTimings !== "undefined" && rawSourceTimings) {\n          baseTimings = rawSourceTimings;\n        }\n        attachControlsToCards();\n      } finally {\n        busyRedraw = false;\n      }\n    };\n  }\n\n  injectOffsetCss();\n  createDustDialog();\n  if (document.readyState === "loading") {\n    document.addEventListener("DOMContentLoaded", redrawList);\n  } else {\n    redrawList();\n  }\n})();\n', "utf8");
  const idxOffsetPath = path.join(WEB_DIR, "index.html");
  if (fs.existsSync(idxOffsetPath)) {
    let idxHtml = fs.readFileSync(idxOffsetPath, "utf8");
    if (!idxHtml.includes("miqat-offset-dust.js")) {
      idxHtml = idxHtml.replace("</body>", '\n<script src="./miqat-offset-dust.js"></script>\n</body>');
      fs.writeFileSync(idxOffsetPath, idxHtml, "utf8");
    }
  }


  const indexPath = path.join(WEB_DIR, "index.html");
  if (fs.existsSync(indexPath)) {
    let html = fs.readFileSync(indexPath, "utf8");
    const injectTags = `\n<script src="./miqat-native-bridge.js"></script>\n<script src="./miqat-v3-runtime.js"></script>\n</body>`;
    if (!html.includes("miqat-v3-runtime.js")) {
      html = html.replace("</body>", injectTags);
      fs.writeFileSync(indexPath, html, "utf8");
      console.log("✔ تم حقن miqat-native-bridge.js و miqat-v3-runtime.js داخل www/index.html بنجاح.");
    }
  }
}
  const quranNavOfflineJs = `
(function () {
  const OFFLINE_CACHE_PREFIX = "miqat_quran_offline_v1_";
  const MAX_AUTO_PRECACHE_SURAHS = 114;
  const pageHistoryStack = [];
  let isHandlingBackNav = false;

  function injectQuranAndBackCss() {
    if (document.getElementById("mqQuranNavDustCss")) return;
    const st = document.createElement("style");
    st.id = "mqQuranNavDustCss";
    st.textContent = \`
      #quranAyahsBox .ayah-item.playing,
      #quranAyahsBox [data-aidx].playing {
        background: rgba(16, 185, 129, 0.24) !important;
        border-color: rgba(16, 185, 129, 0.72) !important;
        border-radius: 10px;
        box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.35);
        color: inherit !important;
      }
      #quranAyahsBox .page-ayah-span.playing {
        background: rgba(16, 185, 129, 0.28) !important;
        color: inherit !important;
        border-radius: 7px;
        padding: 2px 5px;
        box-decoration-break: clone;
        -webkit-box-decoration-break: clone;
      }
      .mushaf-surface.qtheme-dark #quranAyahsBox .ayah-item.playing,
      .mushaf-surface.qtheme-dark #quranAyahsBox [data-aidx].playing,
      .mushaf-surface.qtheme-dark #quranAyahsBox .page-ayah-span.playing {
        background: rgba(52, 211, 153, 0.25) !important;
        border-color: rgba(52, 211, 153, 0.65) !important;
      }
      .mushaf-surface.qtheme-beige #quranAyahsBox .ayah-item.playing,
      .mushaf-surface.qtheme-beige #quranAyahsBox [data-aidx].playing,
      .mushaf-surface.qtheme-beige #quranAyahsBox .page-ayah-span.playing,
      .mushaf-surface.qtheme-parchment #quranAyahsBox .ayah-item.playing,
      .mushaf-surface.qtheme-parchment #quranAyahsBox [data-aidx].playing,
      .mushaf-surface.qtheme-parchment #quranAyahsBox .page-ayah-span.playing,
      .mushaf-surface.qtheme-crinkled #quranAyahsBox .ayah-item.playing,
      .mushaf-surface.qtheme-crinkled #quranAyahsBox [data-aidx].playing,
      .mushaf-surface.qtheme-crinkled #quranAyahsBox .page-ayah-span.playing {
        background: rgba(15, 138, 95, 0.22) !important;
        border-color: rgba(15, 138, 95, 0.62) !important;
      }
    \`;
    document.head.appendChild(st);
  }

  function snapshotCurrentUiState() {
    const dustOpen = Boolean(document.getElementById("mqDustDialog") && document.getElementById("mqDustDialog").classList.contains("open"));
    const soundOpen = Boolean(document.getElementById("soundModal") && document.getElementById("soundModal").classList.contains("open"));
    const qSheetOpen = Boolean(document.getElementById("mushafSettingsModal") && document.getElementById("mushafSettingsModal").classList.contains("open"));
    const gpsOpen = Boolean(document.getElementById("gpsPromptModal") && document.getElementById("gpsPromptModal").classList.contains("open"));
    const page = (typeof activePage !== "undefined") ? activePage : "prayers";
    const rOpen = Boolean(typeof readerState !== "undefined" && readerState && readerState.open);
    const rMode = (typeof readerState !== "undefined" && readerState) ? readerState.mode : "surah";
    const rId = (typeof readerState !== "undefined" && readerState) ? readerState.id : 1;
    const rPage = (typeof readerState !== "undefined" && readerState) ? readerState.currentPageIdx : 0;
    return JSON.stringify({ dustOpen, soundOpen, qSheetOpen, gpsOpen, page, rOpen, rMode, rId, rPage });
  }

  function recordUiHistoryStep() {
    if (isHandlingBackNav) return;
    const snap = snapshotCurrentUiState();
    const last = pageHistoryStack.length ? pageHistoryStack[pageHistoryStack.length - 1] : null;
    if (snap !== last) {
      pageHistoryStack.push(snap);
      try {
        history.pushState({ mqStep: pageHistoryStack.length }, "");
      } catch (_) {}
    }
  }

  function applyUiSnapshot(snapStr) {
    if (!snapStr) return;
    let st = null;
    try { st = JSON.parse(snapStr); } catch (_) { return; }
    if (!st) return;

    isHandlingBackNav = true;
    try {
      ["mqDustDialog", "soundModal", "mushafSettingsModal", "gpsPromptModal"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.remove("open");
      });
      if (typeof switchPage === "function" && st.page) switchPage(st.page);
      if (st.page === "quran") {
        if (st.rOpen && typeof openQuranSection === "function") {
          openQuranSection(st.rMode || "surah", st.rId || 1, null, { pageIdx: st.rPage || 0 });
        } else if (!st.rOpen && typeof closeQuranReader === "function" && typeof readerState !== "undefined" && readerState.open) {
          closeQuranReader();
        }
      }
    } finally {
      setTimeout(() => { isHandlingBackNav = false; }, 60);
    }
  }

  function handleDeviceBackButton(ev) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();

    for (const id of ["mqDustDialog", "soundModal", "mushafSettingsModal", "gpsPromptModal"]) {
      const el = document.getElementById(id);
      if (el && el.classList.contains("open")) {
        el.classList.remove("open");
        return;
      }
    }

    if (typeof activePage !== "undefined" && activePage === "quran" && typeof readerState !== "undefined" && readerState.open) {
      if (typeof closeQuranReader === "function") {
        closeQuranReader();
        return;
      }
    }

    if (pageHistoryStack.length > 1) {
      pageHistoryStack.pop();
      applyUiSnapshot(pageHistoryStack[pageHistoryStack.length - 1]);
      return;
    }

    if (typeof activePage !== "undefined" && activePage !== "prayers" && typeof switchPage === "function") {
      switchPage("prayers");
    }
  }

  function getSurahLocalStorageKey(surahNum) {
    return OFFLINE_CACHE_PREFIX + "surah_" + surahNum + "_uthmani";
  }

  function saveSurahOffline(surahNum, ayahs) {
    if (!Array.isArray(ayahs) || !ayahs.length) return;
    try {
      localStorage.setItem(getSurahLocalStorageKey(surahNum), JSON.stringify({ ts: Date.now(), ayahs }));
    } catch (_) {}
  }

  function readSurahOffline(surahNum) {
    try {
      const raw = localStorage.getItem(getSurahLocalStorageKey(surahNum));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.ayahs) && parsed.ayahs.length) return parsed.ayahs;
    } catch (_) {}
    return null;
  }

  function buildFallbackAyahsFromMeta(mode, id) {
    if (mode === "surah" && typeof SURAHS_114 !== "undefined") {
      const meta = SURAHS_114.find((x) => Number(x[0]) === Number(id)) || SURAHS_114[0];
      const count = Number(meta[3]) || 7;
      return Array.from({ length: count }, (_, idx) => ({
        number: idx + 1,
        numberInSurah: idx + 1,
        surahNum: Number(id),
        juz: 1,
        hizbQuarter: 1,
        page: 1,
        text: meta[1] + " — الآية " + (idx + 1),
        trans: "",
        translit: ""
      }));
    }
    return [{ number: 1, numberInSurah: 1, surahNum: 1, juz: 1, hizbQuarter: 1, page: 1, text: "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", trans: "", translit: "" }];
  }

  async function prefetchAllSurahsInBackground() {
    if (typeof SURAHS_114 === "undefined" || !Array.isArray(SURAHS_114)) return;
    const total = Math.min(SURAHS_114.length, MAX_AUTO_PRECACHE_SURAHS);
    for (let i = 0; i < total; i++) {
      const sNum = Number(SURAHS_114[i][0]);
      if (readSurahOffline(sNum)) continue;
      try {
        const resp = await fetch("https://api.alquran.cloud/v1/surah/" + sNum + "/quran-uthmani");
        if (resp.ok) {
          const j = await resp.json();
          const list = j && j.data && Array.isArray(j.data.ayahs) ? j.data.ayahs : [];
          if (list.length) {
            saveSurahOffline(sNum, list.map((a, idx) => ({
              number: a.number || (idx + 1),
              numberInSurah: a.numberInSurah || (idx + 1),
              surahNum: sNum,
              juz: a.juz || 1,
              hizbQuarter: a.hizbQuarter || 1,
              page: a.page || 1,
              text: a.text || "",
              trans: "",
              translit: ""
            })));
          }
        }
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  const origFetchQuranData = window.fetchQuranData;
  if (typeof origFetchQuranData === "function") {
    window.fetchQuranData = async function (mode, id) {
      if (mode === "surah") {
        const localSaved = readSurahOffline(id);
        if (localSaved) {
          fetch("https://api.alquran.cloud/v1/surah/" + id + "/quran-uthmani")
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
              const arr = j && j.data && Array.isArray(j.data.ayahs) ? j.data.ayahs : null;
              if (arr && arr.length) {
                saveSurahOffline(id, arr.map((a, i) => ({
                  number: a.number || (i + 1),
                  numberInSurah: a.numberInSurah || (i + 1),
                  surahNum: Number(id),
                  juz: a.juz || 1,
                  hizbQuarter: a.hizbQuarter || 1,
                  page: a.page || 1,
                  text: a.text || "",
                  trans: "",
                  translit: ""
                })));
              }
            })
            .catch(() => {});
          return localSaved;
        }
      }
      try {
        const res = await origFetchQuranData(mode, id);
        if (mode === "surah" && Array.isArray(res) && res.length) saveSurahOffline(id, res);
        return res;
      } catch (_) {
        if (mode === "surah") {
          const fallback = readSurahOffline(id);
          if (fallback) return fallback;
        }
        return buildFallbackAyahsFromMeta(mode, id);
      }
    };
  }

  function highlightAndFollowActiveAyah(idx) {
    if (typeof idx !== "number" || idx < 0) return;
    if (typeof readerState === "undefined" || !readerState || !Array.isArray(readerState.ayahs) || !readerState.ayahs.length) return;
    readerState.playingIdx = idx;

    if (typeof quranReadMode !== "undefined" && quranReadMode === "pages" && Array.isArray(readerState.pages) && readerState.pages.length) {
      const pgIdx = readerState.pages.findIndex((pg) => Array.isArray(pg.items) && pg.items.some((it) => Number(it.globalIdx) === Number(idx)));
      if (pgIdx >= 0 && pgIdx !== readerState.currentPageIdx) {
        readerState.currentPageIdx = pgIdx;
        if (typeof renderReaderAyahs === "function") renderReaderAyahs();
      }
    }

    const box = document.getElementById("quranAyahsBox");
    if (!box) return;
    box.querySelectorAll(".playing").forEach((el) => el.classList.remove("playing"));

    let targetEl = box.querySelector('[data-aidx="' + idx + '"]');
    if (!targetEl && readerState.ayahs[idx]) {
      targetEl = box.querySelector('[data-ayah-num="' + readerState.ayahs[idx].numberInSurah + '"]');
    }

    if (targetEl) {
      const fullBoxCard = targetEl.closest(".ayah-item") || targetEl;
      fullBoxCard.classList.add("playing");
      if (targetEl !== fullBoxCard) targetEl.classList.add("playing");
      try { fullBoxCard.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (_) {}
    }
  }

  const origPlayAyahAt = window.playQuranAyahAt;
  if (typeof origPlayAyahAt === "function") {
    window.playQuranAyahAt = function (idx) {
      const ret = origPlayAyahAt.apply(this, arguments);
      setTimeout(() => highlightAndFollowActiveAyah(idx), 30);
      return ret;
    };
  }

  const qAudio = document.getElementById("quranAudioEl");
  if (qAudio) {
    qAudio.addEventListener("play", () => {
      if (typeof readerState !== "undefined" && readerState && readerState.playingIdx >= 0) {
        highlightAndFollowActiveAyah(readerState.playingIdx);
      }
    });
    qAudio.addEventListener("ended", () => {
      if (typeof readerState !== "undefined" && readerState && readerState.isPlaying && typeof readerState.playingIdx === "number") {
        const nextIdx = readerState.playingIdx + 1;
        if (nextIdx < readerState.ayahs.length) {
          setTimeout(() => highlightAndFollowActiveAyah(nextIdx), 60);
        }
      }
    });
  }

  let lastObservedPlayingIdx = -999;
  setInterval(() => {
    if (typeof readerState !== "undefined" && readerState && readerState.open && readerState.isPlaying) {
      const cur = Number(readerState.playingIdx);
      if (!Number.isNaN(cur) && cur >= 0 && cur !== lastObservedPlayingIdx) {
        lastObservedPlayingIdx = cur;
        highlightAndFollowActiveAyah(cur);
      }
    } else {
      lastObservedPlayingIdx = -999;
    }
  }, 350);

  const origSwitchPage = window.switchPage;
  if (typeof origSwitchPage === "function") {
    window.switchPage = function () {
      const r = origSwitchPage.apply(this, arguments);
      recordUiHistoryStep();
      return r;
    };
  }

  const origOpenSection = window.openQuranSection;
  if (typeof origOpenSection === "function") {
    window.openQuranSection = async function () {
      const r = await origOpenSection.apply(this, arguments);
      recordUiHistoryStep();
      return r;
    };
  }

  document.addEventListener("backbutton", handleDeviceBackButton, true);
  window.addEventListener("popstate", (e) => {
    if (pageHistoryStack.length > 1) handleDeviceBackButton(e);
  });

  try {
    const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (capApp && typeof capApp.addListener === "function") {
      capApp.addListener("backButton", () => handleDeviceBackButton(null));
    }
  } catch (_) {}

  injectQuranAndBackCss();
  recordUiHistoryStep();
  setTimeout(prefetchAllSurahsInBackground, 1500);
})();
`;

  if (fs.existsSync(WEB_DIR)) {
    fs.writeFileSync(path.join(WEB_DIR, "miqat-quran-nav-offline.js"), quranNavOfflineJs, "utf8");
    const idxQNavPath = path.join(WEB_DIR, "index.html");
    if (fs.existsSync(idxQNavPath)) {
      let qNavHtml = fs.readFileSync(idxQNavPath, "utf8");
      if (!qNavHtml.includes("miqat-quran-nav-offline.js")) {
        qNavHtml = qNavHtml.replace("</body>", '\n<script src="./miqat-quran-nav-offline.js"></script>\n</body>');
        fs.writeFileSync(idxQNavPath, qNavHtml, "utf8");
      }
    }
  }

console.log("✔ اكتمل تنصيب Miqat v3 بنجاح تام!");
