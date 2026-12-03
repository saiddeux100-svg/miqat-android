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

console.log("==> 1) نسخ موارد الـ 5 Widgets وملفات Java...");
copyRecursive(path.join(SRC, "res"), path.join(ANDROID_MAIN, "res"));
copyRecursive(path.join(SRC, "java"), path.join(ANDROID_MAIN, "java"));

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
import android.os.Build;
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

console.log("==> 3) جاهز بدون مكتبات خارجية إضافية...");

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

console.log("==> 6) ربط واجهة الأذان والـ GPS والـ 5 Widgets داخل www/index.html تلقائياً...");
const bridgeSrc = path.join(SRC, "web/miqat-native-bridge.js");
if (fs.existsSync(WEB_DIR)) {
  if (fs.existsSync(bridgeSrc)) {
    fs.copyFileSync(bridgeSrc, path.join(WEB_DIR, "miqat-native-bridge.js"));
  }

  const runtimeJs = `
(function () {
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
            if (String(err && err.message || err).indexOf("CANCELLED") === -1) {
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
              if (String(err && err.message || err).indexOf("CANCELLED") === -1) {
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

      let matchedState = null;
      if (cityName) {
        const nt = normAr(cityName);
        matchedState = countryObj.states.find(st =>
          normAr(st.ar).includes(nt) || nt.includes(normAr(st.ar)) ||
          normAr(st.fr).includes(nt) || normAr(st.en).includes(nt)
        );
      }
      if (!matchedState) {
        const label = cityName || countryObj.ar;
        const existingGpsIdx = countryObj.states.findIndex(st => st.__gps);
        const gpsState = { lat, lon, ar: label, fr: label, en: label, __gps: true };
        if (existingGpsIdx >= 0) countryObj.states[existingGpsIdx] = gpsState;
        else countryObj.states.unshift(gpsState);
        matchedState = gpsState;
      } else {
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

  const offsetUpgradeJs = `
(function () {
  const OFFSET_STORAGE_KEY = "miqat_prayer_offsets_v1";
  const OFFSET_MIN = -30;
  const OFFSET_MAX = 30;

  let prayerOffsets = loadOffsets();
  let draftOffsets = { ...prayerOffsets };
  let isEditingOffsets = false;
  let dustDismissTimer = null;

  function loadOffsets() {
    try {
      const raw = JSON.parse(localStorage.getItem(OFFSET_STORAGE_KEY) || "{}");
      const out = { Fajr: 0, Sunrise: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0 };
      Object.keys(out).forEach((k) => {
        const v = Number(raw && raw[k]);
        if (!Number.isNaN(v)) out[k] = Math.max(OFFSET_MIN, Math.min(OFFSET_MAX, Math.round(v)));
      });
      return out;
    } catch (_) {
      return { Fajr: 0, Sunrise: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0 };
    }
  }

  function saveOffsets(obj) {
    localStorage.setItem(OFFSET_STORAGE_KEY, JSON.stringify(obj));
  }

  function formatSignedOffset(val) {
    const n = Number(val) || 0;
    if (n > 0) return "+" + n;
    return String(n);
  }

  function shiftClockString(clockStr, deltaMin) {
    const clean = String(clockStr || "00:00").trim().split(" ")[0];
    const parts = clean.split(":");
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    if (Number.isNaN(h) || Number.isNaN(m)) return clean;
    const total = (((h * 60 + m + (Number(deltaMin) || 0)) % 1440) + 1440) % 1440;
    const nh = String(Math.floor(total / 60)).padStart(2, "0");
    const nm = String(total % 60).padStart(2, "0");
    return nh + ":" + nm;
  }

  function applyOffsetsToTimings(rawTimings) {
    if (!rawTimings) return rawTimings;
    const out = { ...rawTimings };
    Object.keys(prayerOffsets).forEach((key) => {
      const delta = Number(prayerOffsets[key]) || 0;
      if (out[key] && delta !== 0) {
        const suffix = String(out[key]).includes(" ") ? " " + String(out[key]).split(" ").slice(1).join(" ") : "";
        out[key] = shiftClockString(out[key], delta) + suffix;
      }
    });
    return out;
  }

  function injectOffsetStyles() {
    if (document.getElementById("miqatOffsetStyles")) return;
    const st = document.createElement("style");
    st.id = "miqatOffsetStyles";
    st.textContent = \`
      #pagePrayers { padding-bottom: 128px; }
      #pagePrayers .top-header { gap: 6px; }
      #pagePrayers .prayers-stack { gap: 6px; }
      #pagePrayers .prayer-card { padding: 8.5px 10px; gap: 6px; border-radius: 13px; }
      .mq-offset-bar { margin-top: 8px; display: flex; align-items: center; justify-content: center; gap: 8px; }
      .mq-offset-main-btn, .mq-offset-cancel-btn {
        border: 1px solid var(--bdr); border-radius: 12px; padding: 9px 12px;
        font-size: 0.82rem; font-weight: 700; cursor: pointer;
        backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
        transition: transform 0.14s ease, opacity 0.18s ease, background 0.18s ease; white-space: nowrap;
      }
      .mq-offset-main-btn:active, .mq-offset-cancel-btn:active { transform: scale(0.97); }
      .mq-offset-main-btn { flex: 1; background: var(--card); color: #ffffff; border-color: rgba(255, 255, 255, 0.24); }
      .mq-offset-main-btn.saving { background: rgba(0, 184, 107, 0.28); border-color: rgba(110, 231, 183, 0.65); color: #ecfdf5; }
      .mq-offset-cancel-btn { flex: 1; background: rgba(15, 23, 42, 0.72); border-color: rgba(248, 113, 113, 0.45); color: #fecaca; }
      .mq-offset-control { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; direction: ltr; }
      .mq-step-btn {
        width: 24px; height: 26px; border-radius: 7px; border: 0.8px solid rgba(255, 255, 255, 0.26);
        background: var(--card); color: #ffffff; font-size: 0.92rem; font-weight: 300; line-height: 1;
        display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0;
      }
      .mq-step-btn:active { transform: scale(0.92); }
      .mq-offset-box {
        min-width: 34px; height: 26px; padding: 0 6px; border-radius: 7px;
        border: 0.8px solid rgba(255, 255, 255, 0.34); background: var(--card); color: #ffffff;
        font-size: 0.78rem; font-weight: 300; font-variant-numeric: tabular-nums;
        display: inline-flex; align-items: center; justify-content: center; user-select: none;
      }
      .mq-offset-box.saved-badge {
        min-width: 28px; height: 22px; padding: 0 5px; font-size: 0.72rem; font-weight: 400;
        border-color: rgba(255, 224, 102, 0.55); color: #ffe082; cursor: pointer;
      }
      .mq-dust-backdrop {
        position: fixed; inset: 0; z-index: 220; background: rgba(2, 6, 23, 0.52);
        backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
        display: none; align-items: center; justify-content: center; padding: 18px;
      }
      .mq-dust-backdrop.open { display: flex; }
      .mq-dust-card {
        position: relative; width: 100%; max-width: 330px; background: rgba(15, 23, 42, 0.94);
        border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 18px; padding: 18px 16px 15px;
        color: #f8fafc; box-shadow: 0 18px 42px rgba(0, 0, 0, 0.55); text-align: center;
        overflow: visible; animation: mqDustAppear 0.24s cubic-bezier(0.16, 1, 0.3, 1) forwards;
      }
      @keyframes mqDustAppear {
        0% { opacity: 0; transform: scale(0.92) translateY(8px); filter: blur(6px); }
        100% { opacity: 1; transform: scale(1) translateY(0); filter: blur(0); }
      }
      .mq-dust-card.disintegrating {
        animation: mqDustDisperse 0.68s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        pointer-events: none;
      }
      @keyframes mqDustDisperse {
        0% { opacity: 1; transform: scale(1) translateY(0); filter: blur(0px); }
        45% { opacity: 0.72; transform: scale(1.03) translateY(-4px); filter: blur(3px); }
        100% { opacity: 0; transform: scale(1.12) translateY(-16px); filter: blur(13px); }
      }
      .mq-dust-title { font-size: 0.95rem; font-weight: 700; color: #ffe082; margin-bottom: 6px; }
      .mq-dust-msg { font-size: 0.8rem; font-weight: 300; color: #cbd5e1; line-height: 1.5; margin-bottom: 14px; }
      .mq-dust-actions { display: flex; gap: 8px; }
      .mq-dust-btn {
        flex: 1; padding: 9px 10px; border-radius: 11px; border: 1px solid rgba(255, 255, 255, 0.16);
        font-size: 0.8rem; font-weight: 700; cursor: pointer;
      }
      .mq-dust-btn.confirm { background: rgba(239, 68, 68, 0.24); border-color: rgba(248, 113, 113, 0.55); color: #fecaca; }
      .mq-dust-btn.keep { background: rgba(255, 255, 255, 0.08); color: #f8fafc; }
      .mq-dust-particle {
        position: absolute; border-radius: 50%; pointer-events: none;
        background: rgba(255, 255, 255, 0.85); box-shadow: 0 0 6px rgba(255, 240, 190, 0.65);
        animation: mqParticleFly var(--dur, 650ms) ease-out forwards;
      }
      @keyframes mqParticleFly {
        0% { opacity: 0.95; transform: translate(0, 0) scale(1); }
        100% { opacity: 0; transform: translate(var(--dx, 24px), var(--dy, -28px)) scale(0.15); }
      }
    \`;
    document.head.appendChild(st);
  }

  function ensureDustModal() {
    if (document.getElementById("mqDustConfirmModal")) return;
    const backdrop = document.createElement("div");
    backdrop.id = "mqDustConfirmModal";
    backdrop.className = "mq-dust-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.innerHTML = \`
      <div class="mq-dust-card" id="mqDustCard">
        <div class="mq-dust-title">تأكيد إلغاء التعديلات</div>
        <div class="mq-dust-msg">هل تريد إلغاء جميع تعديلات دقائق الأذان وإرجاع المواقيت إلى أصلها؟</div>
        <div class="mq-dust-actions">
          <button type="button" class="mq-dust-btn confirm" id="mqDustConfirmBtn">إلغاء التعديلات</button>
          <button type="button" class="mq-dust-btn keep" id="mqDustKeepBtn">تراجع</button>
        </div>
      </div>
    \`;
    document.body.appendChild(backdrop);

    document.getElementById("mqDustKeepBtn").addEventListener("click", () => {
      backdrop.classList.remove("open");
    });

    document.getElementById("mqDustConfirmBtn").addEventListener("click", () => {
      spawnTelegramDust(document.getElementById("mqDustCard"));
      document.getElementById("mqDustCard").classList.add("disintegrating");
      clearTimeout(dustDismissTimer);
      dustDismissTimer = setTimeout(() => {
        backdrop.classList.remove("open");
        const card = document.getElementById("mqDustCard");
        if (card) card.classList.remove("disintegrating");
        prayerOffsets = { Fajr: 0, Sunrise: 0, Dhuhr: 0, Asr: 0, Maghrib: 0, Isha: 0 };
        draftOffsets = { ...prayerOffsets };
        isEditingOffsets = false;
        saveOffsets(prayerOffsets);
        refreshPrayersWithOffsets();
      }, 680);
    });
  }

  function spawnTelegramDust(cardEl) {
    if (!cardEl) return;
    cardEl.querySelectorAll(".mq-dust-particle").forEach((n) => n.remove());
    const rect = cardEl.getBoundingClientRect();
    const count = 42;
    for (let i = 0; i < count; i++) {
      const dot = document.createElement("span");
      dot.className = "mq-dust-particle";
      const size = 2 + Math.random() * 3.5;
      const x = Math.random() * rect.width;
      const y = Math.random() * rect.height;
      const dx = (Math.random() - 0.5) * 90;
      const dy = -18 - Math.random() * 55;
      const dur = 500 + Math.random() * 260;
      dot.style.width = size + "px";
      dot.style.height = size + "px";
      dot.style.left = x + "px";
      dot.style.top = y + "px";
      dot.style.opacity = String(0.55 + Math.random() * 0.45);
      dot.style.setProperty("--dx", dx.toFixed(1) + "px");
      dot.style.setProperty("--dy", dy.toFixed(1) + "px");
      dot.style.setProperty("--dur", Math.round(dur) + "ms");
      cardEl.appendChild(dot);
    }
  }

  function ensureBottomActionBar() {
    const stack = document.getElementById("prayersStack");
    if (!stack) return null;
    let bar = document.getElementById("mqOffsetActionBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "mqOffsetActionBar";
      bar.className = "mq-offset-bar";
      stack.insertAdjacentElement("afterend", bar);
    }
    bar.innerHTML = "";

    if (!isEditingOffsets) {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "mq-offset-main-btn";
      editBtn.textContent = "تعديل مواقيت الصلاة";
      editBtn.addEventListener("click", () => {
        draftOffsets = { ...prayerOffsets };
        isEditingOffsets = true;
        refreshPrayersWithOffsets();
      });
      bar.appendChild(editBtn);
    } else {
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "mq-offset-main-btn saving";
      saveBtn.textContent = "حفظ التعديلات";
      saveBtn.addEventListener("click", () => {
        prayerOffsets = { ...draftOffsets };
        isEditingOffsets = false;
        saveOffsets(prayerOffsets);
        refreshPrayersWithOffsets();
      });

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "mq-offset-cancel-btn";
      cancelBtn.textContent = "إلغاء التعديلات";
      cancelBtn.addEventListener("click", () => {
        ensureDustModal();
        const modal = document.getElementById("mqDustConfirmModal");
        const card = document.getElementById("mqDustCard");
        if (card) card.classList.remove("disintegrating");
        if (modal) modal.classList.add("open");
      });

      bar.appendChild(saveBtn);
      bar.appendChild(cancelBtn);
    }
    return bar;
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

      right.querySelectorAll(".mq-offset-control, .mq-offset-box").forEach((n) => n.remove());

      const activeVal = isEditingOffsets ? (Number(draftOffsets[p.key]) || 0) : (Number(prayerOffsets[p.key]) || 0);

      if (isEditingOffsets) {
        const ctrl = document.createElement("div");
        ctrl.className = "mq-offset-control";

        const plusBtn = document.createElement("button");
        plusBtn.type = "button";
        plusBtn.className = "mq-step-btn";
        plusBtn.textContent = "+";
        plusBtn.setAttribute("aria-label", "زيادة دقيقة");

        const box = document.createElement("span");
        box.className = "mq-offset-box";
        box.textContent = formatSignedOffset(activeVal);

        const minusBtn = document.createElement("button");
        minusBtn.type = "button";
        minusBtn.className = "mq-step-btn";
        minusBtn.textContent = "-";
        minusBtn.setAttribute("aria-label", "إنقاص دقيقة");

        const syncStepPreview = () => {
          const curVal = Number(draftOffsets[p.key]) || 0;
          box.textContent = formatSignedOffset(curVal);
          if (typeof baseTimings !== "undefined" && baseTimings && baseTimings[p.key]) {
            const rawClock = String(baseTimings[p.key]).split(" ")[0];
            clockEl.textContent = shiftClockString(rawClock, curVal);
          }
        };

        plusBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const cur = Number(draftOffsets[p.key]) || 0;
          draftOffsets[p.key] = Math.min(OFFSET_MAX, cur + 1);
          syncStepPreview();
        });

        minusBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const cur = Number(draftOffsets[p.key]) || 0;
          draftOffsets[p.key] = Math.max(OFFSET_MIN, cur - 1);
          syncStepPreview();
        });

        ctrl.appendChild(plusBtn);
        ctrl.appendChild(box);
        ctrl.appendChild(minusBtn);
        right.insertBefore(ctrl, clockEl);
      } else if (activeVal !== 0) {
        const badge = document.createElement("span");
        badge.className = "mq-offset-box saved-badge";
        badge.textContent = formatSignedOffset(activeVal);
        badge.addEventListener("click", (ev) => {
          ev.stopPropagation();
          draftOffsets = { ...prayerOffsets };
          isEditingOffsets = true;
          refreshPrayersWithOffsets();
        });
        right.insertBefore(badge, clockEl);
      }
    });

    ensureBottomActionBar();
  }

  let isRenderingOffset = false;
  function refreshPrayersWithOffsets() {
    if (isRenderingOffset) return;
    isRenderingOffset = true;
    try {
      if (typeof baseTimings !== "undefined" && baseTimings && typeof renderPrayersList === "function") {
        renderPrayersList(baseTimings);
      } else {
        decoratePrayerCards();
      }
    } finally {
      isRenderingOffset = false;
    }
  }

  const origRenderPrayers = window.renderPrayersList;
  if (typeof origRenderPrayers === "function") {
    window.renderPrayersList = function (timings) {
      if (isRenderingOffset) {
        origRenderPrayers(applyOffsetsToTimings(timings));
        decoratePrayerCards();
        return;
      }
      isRenderingOffset = true;
      try {
        origRenderPrayers(applyOffsetsToTimings(timings));
        decoratePrayerCards();
      } finally {
        isRenderingOffset = false;
      }
    };
  }

  injectOffsetStyles();
  ensureDustModal();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", refreshPrayersWithOffsets);
  } else {
    refreshPrayersWithOffsets();
  }
})();
`;

  fs.writeFileSync(path.join(WEB_DIR, "miqat-native-bridge.js"), runtimeJs, "utf8");
  fs.writeFileSync(path.join(WEB_DIR, "miqat-offset-dust.js"), offsetUpgradeJs, "utf8");

  const indexPath = path.join(WEB_DIR, "index.html");
  if (fs.existsSync(indexPath)) {
    let html = fs.readFileSync(indexPath, "utf8");
    const injectTags = `\n<script src="./miqat-native-bridge.js"></script>\n<script src="./miqat-offset-dust.js"></script>\n</body>`;
    if (!html.includes("miqat-offset-dust.js")) {
      html = html.replace("</body>", injectTags);
      fs.writeFileSync(indexPath, html, "utf8");
      console.log("✔ تم حقن miqat-native-bridge.js و miqat-offset-dust.js داخل www/index.html بنجاح.");
    }
  }
}

console.log("✔ اكتمل تنصيب Miqat v3 بنجاح تام!");
