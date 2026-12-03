/**
 * install-miqat-v3.mjs
 * سكربت تنصيب تلقائي يدمج حزمة miqat_complete_v3 داخل مجلد android/ عند البناء على GitHub Actions.
 * الاستخدام:
 *   1) فك ضغط miqat_complete_v3.zip داخل مجلد باسم miqat_v3/ في جذر المشروع.
 *   2) أضف الأمر `node install-miqat-v3.mjs` داخل ملف build-android.yml بعد `npx cap sync android`.
 */
import fs from "fs";
import path from "path";

const SRC = path.resolve("miqat_v3");
const ANDROID_MAIN = path.resolve("android/app/src/main");
const BUILD_GRADLE = path.resolve("android/app/build.gradle");
const MANIFEST = path.join(ANDROID_MAIN, "AndroidManifest.xml");
const MAIN_ACTIVITY = path.join(ANDROID_MAIN, "java/com/miqat/app/MainActivity.java");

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

console.log("==> 1) نسخ ملفات الموارد (res/) وكود Java (java/)...");
copyRecursive(path.join(SRC, "res"), path.join(ANDROID_MAIN, "res"));
copyRecursive(path.join(SRC, "java"), path.join(ANDROID_MAIN, "java"));

console.log("==> 2) تحديث android/app/build.gradle لإضافة play-services-location...");
if (fs.existsSync(BUILD_GRADLE)) {
  let gradle = fs.readFileSync(BUILD_GRADLE, "utf8");
  const dep = "implementation 'com.google.android.gms:play-services-location:21.3.0'";
  if (!gradle.includes("play-services-location")) {
    gradle = gradle.replace(/dependencies\s*\{/, `dependencies {
    ${dep}`);
    fs.writeFileSync(BUILD_GRADLE, gradle, "utf8");
  }
}

console.log("==> 3) تسجيل MiqatAudioPlugin و MiqatLocationPlugin في MainActivity.java...");
if (fs.existsSync(MAIN_ACTIVITY)) {
  let mainJava = fs.readFileSync(MAIN_ACTIVITY, "utf8");
  if (!mainJava.includes("MiqatAudioPlugin")) {
    mainJava = `package com.miqat.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MiqatAudioPlugin.class);
        registerPlugin(MiqatLocationPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
    fs.writeFileSync(MAIN_ACTIVITY, mainJava, "utf8");
  }
}

console.log("==> 4) حقن الأذونات والـ 5 Widgets في AndroidManifest.xml...");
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
      xml = xml.replace("<application", `    ${p}
    <application`);
    }
  }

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
    xml = xml.replace("</application>", `${widgetsBlock}
    </application>`);
  }
  fs.writeFileSync(MANIFEST, xml, "utf8");
}

console.log("✔ تم تنصيب الـ 5 Widgets + نظام الأذان + الـ GPS التلقائي بنجاح!");
