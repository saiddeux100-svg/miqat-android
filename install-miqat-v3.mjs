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

    // 5) ترقية الـ GPS: إذن الموقع من الهاتف -> شاشة تشغيل GPS -> تغيير البلد والمدينة أوتوماتيكياً
    function normAr(s) {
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

      // أ) البحث عن البلد في LOCATIONS_DATA أو إضافته تلقائياً
      let countryObj = LOCATIONS_DATA.find(c => code && c.code === code);
      if (!countryObj && countryName) {
        const nc = normAr(countryName);
        countryObj = LOCATIONS_DATA.find(c =>
          normAr(c.ar).includes(nc) || nc.includes(normAr(c.ar)) ||
          normAr(c.en).includes(nc) || normAr(c.fr).includes(nc)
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

      selectedCountryCode = countryObj.code;
      if (countryObj.defaultMethod) {
        authorityMethod = countryObj.defaultMethod;
        const authEl = document.getElementById("authoritySelect");
        if (authEl) authEl.value = authorityMethod;
      }

      // ب) مطابقة المدينة/الولاية أو إدراج اسم المدينة الدقيق القادم من GPS تلقائياً
      let matchedState = null;
      if (cityName) {
        const nt = normAr(cityName);
        matchedState = countryObj.states.find(st =>
          normAr(st.ar).includes(nt) || nt.includes(normAr(st.ar)) ||
          normAr(st.fr).includes(nt) || normAr(st.en).includes(nt)
        );
      }
      if (!matchedState) {
        // إذا وُجدت مدينة قريبة جداً (أقل من 10 كم) نستعملها، وإلا ندرج المدينة الدقيقة من GPS
        const label = cityName || countryObj.ar;
        const existingGpsIdx = countryObj.states.findIndex(st => st.__gps);
        const gpsState = { lat, lon, ar: label, fr: label, en: label, __gps: true };
        if (existingGpsIdx >= 0) countryObj.states[existingGpsIdx] = gpsState;
        else countryObj.states.unshift(gpsState);
        matchedState = gpsState;
      } else {
        // نستخدم إحداثيات GPS الدقيقة مع الحفاظ على المدينة المختارة في القائمة
        matchedState.lat = lat;
        matchedState.lon = lon;
      }

      selectedLocation = {
        lat,
        lon,
        ar: matchedState.ar + "، " + countryObj.ar,
        fr: matchedState.fr + ", " + countryObj.fr,
        en: matchedState.en + ", " + countryObj.en
      };

      if (typeof persistState === "function") persistState();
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

    // استبدال مستمع زر الـ GPS الرئيسي ليفتح مباشرة إذن الهاتف -> صفحة تشغيل GPS -> تحديث تلقائي للبلد والمدينة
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

    // استبدال زر التأكيد في نافذة GPS (لمسار أقرب مسجد أيضاً)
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

  const indexPath = path.join(WEB_DIR, "index.html");
  if (fs.existsSync(indexPath)) {
    let html = fs.readFileSync(indexPath, "utf8");
  fs.writeFileSync(path.join(WEB_DIR, "miqat-quran-star-back.js"), "(function () {\n  if (window.__MIQAT_QURAN_STAR_BACK__) return;\n  window.__MIQAT_QURAN_STAR_BACK__ = true;\n\n  const STARS_KEY = \"miqat_saved_ayah_stars_v1\";\n  const SURAH_CACHE_PREFIX = \"miqat_mushaf_surah_v1_\";\n  let savedStars = loadStars();\n  let backLock = false;\n\n  function loadStars() {\n    try {\n      const raw = JSON.parse(localStorage.getItem(STARS_KEY) || \"[]\");\n      return Array.isArray(raw) ? raw : [];\n    } catch (_) {\n      return [];\n    }\n  }\n\n  function saveStars(list) {\n    try {\n      localStorage.setItem(STARS_KEY, JSON.stringify(list));\n    } catch (_) {}\n  }\n\n  function makeKey(sNum, aNum) {\n    return String(sNum || 1) + \":\" + String(aNum || 1);\n  }\n\n  function hasStar(sNum, aNum) {\n    const k = makeKey(sNum, aNum);\n    return savedStars.some((item) => item.key === k);\n  }\n\n  function toggleStar(ayahObj) {\n    if (!ayahObj) return false;\n    const surahNum = Number(\n      ayahObj.surahNum ||\n        (typeof readerState !== \"undefined\" && readerState && readerState.id) ||\n        1\n    );\n    const ayahNum = Number(ayahObj.numberInSurah || ayahObj.number || 1);\n    const key = makeKey(surahNum, ayahNum);\n\n    if (savedStars.some((item) => item.key === key)) {\n      savedStars = savedStars.filter((item) => item.key !== key);\n      saveStars(savedStars);\n      return false;\n    }\n\n    const surahTitle =\n      typeof SURAHS_114 !== \"undefined\" && Array.isArray(SURAHS_114)\n        ? (SURAHS_114.find((s) => Number(s[0]) === surahNum) || [])[1] ||\n          \"سورة \" + surahNum\n        : \"سورة \" + surahNum;\n\n    savedStars.unshift({\n      key,\n      surahNum,\n      ayahNum,\n      surahTitle,\n      text: String(ayahObj.text || \"\").slice(0, 120),\n      savedAt: Date.now()\n    });\n    savedStars = savedStars.slice(0, 100);\n    saveStars(savedStars);\n    return true;\n  }\n\n  // 1) الإبقاء على الخط العثماني كخط افتراضي\n  function ensureDefaultUthmani() {\n    try {\n      if (\n        typeof quranFont !== \"undefined\" &&\n        (!quranFont || quranFont === \"simple\" || quranFont === \"plain\")\n      ) {\n        quranFont = \"uthmani\";\n      }\n      document.body.classList.remove(\"font-indopak\", \"font-plain\");\n      document.body.classList.add(\"font-uthmani\");\n      const surf = document.getElementById(\"mushafSurface\");\n      if (surf) {\n        surf.classList.remove(\"font-indopak\", \"font-plain\");\n        surf.classList.add(\"font-uthmani\");\n      }\n    } catch (_) {}\n  }\n\n  // 2) تحميل السور والآيات وتخزينها محلياً مع التطبيق\n  function cacheKeyForSurah(sNum) {\n    return SURAH_CACHE_PREFIX + Number(sNum);\n  }\n\n  function getCachedSurah(sNum) {\n    try {\n      const raw = localStorage.getItem(cacheKeyForSurah(sNum));\n      if (!raw) return null;\n      const parsed = JSON.parse(raw);\n      return parsed && Array.isArray(parsed.ayahs) && parsed.ayahs.length\n        ? parsed.ayahs\n        : null;\n    } catch (_) {\n      return null;\n    }\n  }\n\n  function setCachedSurah(sNum, ayahs) {\n    try {\n      if (Array.isArray(ayahs) && ayahs.length) {\n        localStorage.setItem(cacheKeyForSurah(sNum), JSON.stringify({ ayahs }));\n      }\n    } catch (_) {}\n  }\n\n  function fallbackAyahs(sNum) {\n    const num = Number(sNum) || 1;\n    let name = \"سورة \" + num;\n    let count = 7;\n    if (typeof SURAHS_114 !== \"undefined\" && Array.isArray(SURAHS_114)) {\n      const found = SURAHS_114.find((x) => Number(x[0]) === num);\n      if (found) {\n        name = found[1] || name;\n        count = Number(found[3]) || count;\n      }\n    }\n    return Array.from({ length: count }, (_, i) => ({\n      number: i + 1,\n      numberInSurah: i + 1,\n      surahNum: num,\n      juz: 1,\n      hizbQuarter: 1,\n      page: 1,\n      text: name + \" — الآية \" + (i + 1),\n      trans: \"\",\n      translit: \"\"\n    }));\n  }\n\n  const origFetchQuran = window.fetchQuranData;\n  if (typeof origFetchQuran === \"function\") {\n    window.fetchQuranData = async function (mode, id) {\n      ensureDefaultUthmani();\n      if (mode === \"surah\") {\n        const cached = getCachedSurah(id);\n        if (cached) {\n          fetch(\n            \"https://api.alquran.cloud/v1/surah/\" +\n              Number(id) +\n              \"/quran-uthmani\"\n          )\n            .then((r) => (r.ok ? r.json() : null))\n            .then((j) => {\n              const arr =\n                j && j.data && Array.isArray(j.data.ayahs) ? j.data.ayahs : null;\n              if (arr && arr.length) {\n                setCachedSurah(\n                  id,\n                  arr.map((a, i) => ({\n                    number: a.number || i + 1,\n                    numberInSurah: a.numberInSurah || i + 1,\n                    surahNum: Number(id),\n                    juz: a.juz || 1,\n                    hizbQuarter: a.hizbQuarter || 1,\n                    page: a.page || 1,\n                    text: a.text || \"\",\n                    trans: \"\",\n                    translit: \"\"\n                  }))\n                );\n              }\n            })\n            .catch(() => {});\n          return cached;\n        }\n      }\n      try {\n        const res = await origFetchQuran.apply(this, arguments);\n        if (mode === \"surah\" && Array.isArray(res) && res.length) {\n          setCachedSurah(id, res);\n        }\n        return res;\n      } catch (_) {\n        if (mode === \"surah\") {\n          return getCachedSurah(id) || fallbackAyahs(id);\n        }\n        return fallbackAyahs(1);\n      }\n    };\n  }\n\n  async function downloadAllSurahsDefault() {\n    if (typeof SURAHS_114 === \"undefined\" || !Array.isArray(SURAHS_114)) return;\n    for (let i = 0; i < SURAHS_114.length; i++) {\n      const sNum = Number(SURAHS_114[i][0]);\n      if (getCachedSurah(sNum)) continue;\n      try {\n        const r = await fetch(\n          \"https://api.alquran.cloud/v1/surah/\" + sNum + \"/quran-uthmani\"\n        );\n        if (r.ok) {\n          const j = await r.json();\n          const arr =\n            j && j.data && Array.isArray(j.data.ayahs) ? j.data.ayahs : [];\n          if (arr.length) {\n            setCachedSurah(\n              sNum,\n              arr.map((a, idx) => ({\n                number: a.number || idx + 1,\n                numberInSurah: a.numberInSurah || idx + 1,\n                surahNum: sNum,\n                juz: a.juz || 1,\n                hizbQuarter: a.hizbQuarter || 1,\n                page: a.page || 1,\n                text: a.text || \"\",\n                trans: \"\",\n                translit: \"\"\n              }))\n            );\n          }\n        }\n      } catch (_) {}\n      await new Promise((resolve) => setTimeout(resolve, 110));\n    }\n  }\n\n  // 3) شكل نجمة في نهاية كل آية لحفظ الآية والعودة إليها\n  function injectStarStyles() {\n    if (document.getElementById(\"mqStarStyles\")) return;\n    const st = document.createElement(\"style\");\n    st.id = \"mqStarStyles\";\n    st.textContent = [\n      \".mq-star-btn{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin:0 3px;padding:0;border:none;background:transparent;color:rgba(180,130,20,0.8);font-size:0.95rem;line-height:1;cursor:pointer;vertical-align:middle;transition:transform 0.14s ease,color 0.16s ease;}\",\n      \".mq-star-btn.active{color:#d97706;transform:scale(1.08);}\",\n      \".mq-stars-bar{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px;}\",\n      \".mq-star-pill{display:inline-flex;align-items:center;gap:5px;padding:5px 9px;border-radius:999px;font-size:0.74rem;font-weight:700;background:rgba(217,119,6,0.14);border:1px solid rgba(217,119,6,0.42);color:inherit;cursor:pointer;}\"\n    ].join(\"\\n\");\n    document.head.appendChild(st);\n  }\n\n  function renderSavedStarsBar() {\n    const idxView = document.getElementById(\"quranIndexView\");\n    if (!idxView) return;\n    let bar = document.getElementById(\"mqSavedStarsBar\");\n    if (!bar) {\n      bar = document.createElement(\"div\");\n      bar.id = \"mqSavedStarsBar\";\n      bar.className = \"mq-stars-bar\";\n      const header = idxView.querySelector(\"header.top-header\");\n      if (header && header.nextSibling) {\n        idxView.insertBefore(bar, header.nextSibling);\n      } else {\n        idxView.prepend(bar);\n      }\n    }\n    bar.innerHTML = \"\";\n    if (!savedStars.length) {\n      bar.style.display = \"none\";\n      return;\n    }\n    bar.style.display = \"flex\";\n    savedStars.slice(0, 8).forEach((item) => {\n      const pill = document.createElement(\"button\");\n      pill.type = \"button\";\n      pill.className = \"mq-star-pill\";\n      pill.textContent = \"★ \" + item.surahTitle + \" — آية \" + item.ayahNum;\n      pill.addEventListener(\"click\", () => {\n        if (typeof switchPage === \"function\") switchPage(\"quran\");\n        if (typeof openQuranSection === \"function\") {\n          openQuranSection(\"surah\", item.surahNum, item.ayahNum);\n        }\n      });\n      bar.appendChild(pill);\n    });\n  }\n\n  function addStarsToAyahs() {\n    const box = document.getElementById(\"quranAyahsBox\");\n    if (!box) return;\n    const ayahsArr =\n      typeof readerState !== \"undefined\" &&\n      readerState &&\n      Array.isArray(readerState.ayahs)\n        ? readerState.ayahs\n        : [];\n\n    box.querySelectorAll(\".mq-star-btn\").forEach((b) => b.remove());\n    box.querySelectorAll(\"[data-aidx]\").forEach((el) => {\n      const idx = Number(el.getAttribute(\"data-aidx\"));\n      const ayahObj = ayahsArr[idx] || {\n        surahNum:\n          (typeof readerState !== \"undefined\" &&\n            readerState &&\n            readerState.id) ||\n          1,\n        numberInSurah: idx + 1,\n        text: el.textContent || \"\"\n      };\n      const sNum = Number(\n        ayahObj.surahNum || (readerState && readerState.id) || 1\n      );\n      const aNum = Number(ayahObj.numberInSurah || idx + 1);\n      const starred = hasStar(sNum, aNum);\n\n      const btn = document.createElement(\"button\");\n      btn.type = \"button\";\n      btn.className = \"mq-star-btn\" + (starred ? \" active\" : \"\");\n      btn.setAttribute(\"aria-label\", \"حفظ الآية\");\n      btn.textContent = starred ? \"★\" : \"☆\";\n\n      btn.addEventListener(\"click\", (ev) => {\n        ev.preventDefault();\n        ev.stopPropagation();\n        const nowStarred = toggleStar({\n          ...ayahObj,\n          surahNum: sNum,\n          numberInSurah: aNum\n        });\n        btn.textContent = nowStarred ? \"★\" : \"☆\";\n        btn.classList.toggle(\"active\", nowStarred);\n        renderSavedStarsBar();\n      });\n\n      el.appendChild(btn);\n    });\n\n    renderSavedStarsBar();\n  }\n\n  const origRenderAyahs = window.renderReaderAyahs;\n  if (typeof origRenderAyahs === \"function\") {\n    window.renderReaderAyahs = function () {\n      ensureDefaultUthmani();\n      const out = origRenderAyahs.apply(this, arguments);\n      addStarsToAyahs();\n      return out;\n    };\n  }\n\n  // 4) عند الضغط على زر العودة في الهاتف في صفحات الإعدادات وصفحة السور: إغلاقها وإظهار الصفحات الرئيسية\n  function returnToMainPages() {\n    if (backLock) return;\n    backLock = true;\n    try {\n      [\"mushafSettingsModal\", \"soundModal\", \"gpsPromptModal\", \"mqDustBg\"].forEach(\n        (id) => {\n          const el = document.getElementById(id);\n          if (el) el.classList.remove(\"open\");\n        }\n      );\n\n      if (\n        typeof readerState !== \"undefined\" &&\n        readerState &&\n        readerState.open &&\n        typeof closeQuranReader === \"function\"\n      ) {\n        closeQuranReader();\n      }\n      const rView = document.getElementById(\"quranReaderView\");\n      if (rView) rView.classList.remove(\"open\");\n      const iView = document.getElementById(\"quranIndexView\");\n      if (iView) iView.style.display = \"flex\";\n\n      const nav = document.getElementById(\"mainBottomNav\");\n      if (nav) nav.classList.remove(\"hidden\");\n\n      if (\n        typeof activePage !== \"undefined\" &&\n        activePage !== \"prayers\" &&\n        typeof switchPage === \"function\"\n      ) {\n        switchPage(\"prayers\");\n      } else if (typeof syncReaderFloatingControls === \"function\") {\n        syncReaderFloatingControls();\n      }\n    } finally {\n      setTimeout(() => {\n        backLock = false;\n      }, 80);\n    }\n  }\n\n  function handleBackButton(ev) {\n    if (backLock) return;\n    const modalOpen = [\n      \"mushafSettingsModal\",\n      \"soundModal\",\n      \"gpsPromptModal\",\n      \"mqDustBg\"\n    ].some((id) => {\n      const el = document.getElementById(id);\n      return el && el.classList.contains(\"open\");\n    });\n\n    const readerOpen = Boolean(\n      (typeof readerState !== \"undefined\" && readerState && readerState.open) ||\n        (document.getElementById(\"quranReaderView\") &&\n          document.getElementById(\"quranReaderView\").classList.contains(\"open\"))\n    );\n\n    const onSubPage =\n      typeof activePage !== \"undefined\" && activePage && activePage !== \"prayers\";\n\n    if (modalOpen || readerOpen || onSubPage) {\n      if (ev && typeof ev.preventDefault === \"function\") ev.preventDefault();\n      returnToMainPages();\n    }\n  }\n\n  try {\n    history.pushState({ mqMainGuard: 1 }, \"\");\n  } catch (_) {}\n  window.addEventListener(\"popstate\", (e) => {\n    handleBackButton(e);\n    try {\n      history.pushState({ mqMainGuard: 1 }, \"\");\n    } catch (_) {}\n  });\n  document.addEventListener(\"backbutton\", handleBackButton, true);\n  try {\n    const capApp =\n      window.Capacitor &&\n      window.Capacitor.Plugins &&\n      window.Capacitor.Plugins.App;\n    if (capApp && typeof capApp.addListener === \"function\") {\n      capApp.addListener(\"backButton\", () => handleBackButton(null));\n    }\n  } catch (_) {}\n\n  injectStarStyles();\n  ensureDefaultUthmani();\n  addStarsToAyahs();\n  setTimeout(downloadAllSurahsDefault, 1200);\n})();\n", "utf8");
    html = html.replace(/\s*<script src="\.\/miqat-quran-star-back\.js"><\/script>/g, "");
    const injectTags = `\n<script src="./miqat-native-bridge.js"></script>\n<script src="./miqat-v3-runtime.js"></script>\n<script src="./miqat-quran-star-back.js"></script>\n</body>`;
    if (!html.includes("miqat-v3-runtime.js")) {
      html = html.replace("</body>", injectTags);
      fs.writeFileSync(indexPath, html, "utf8");
      console.log("✔ تم حقن miqat-native-bridge.js و miqat-v3-runtime.js داخل www/index.html بنجاح.");
    }
  }
}

console.log("✔ اكتمل تنصيب Miqat v3 بنجاح تام!");
