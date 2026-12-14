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

const SUPPORT_EMAIL = "saiddeux100@gmail.com";
const PRIVACY_POLICY_URL = "https://saiddeux100-svg.github.io/prayer-times/privacy-policy.html";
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

// إنشاء معاينات حقيقية (previewLayout) للـ 5 Widgets حتى لا تظهر كخانات بيضاء في قائمة الودجات على سامسونج/أندرويد 12+
const widgetPreviewSpecs = [
  { xml: "widget_info_horizontal_blue.xml", layout: "widget_miqat_horizontal_blue.xml", preview: "widget_preview_horizontal_blue", pill: "pill_active_on_blue" },
  { xml: "widget_info_rect_orange.xml",     layout: "widget_miqat_rect_orange.xml",     preview: "widget_preview_rect_orange",     pill: "pill_active_on_orange" },
  { xml: "widget_info_vertical_green.xml",  layout: "widget_miqat_vertical_green.xml",  preview: "widget_preview_vertical_green",  pill: "pill_active_on_green" },
  { xml: "widget_info_compact_royal.xml",   layout: "widget_miqat_compact_royal.xml",   preview: "widget_preview_compact_royal",   pill: "pill_active_on_royal" },
  { xml: "widget_info_vertical_coral.xml",  layout: "widget_miqat_vertical_coral.xml",  preview: "widget_preview_vertical_coral",  pill: "pill_active_on_coral" }
];

const layoutDir = path.join(ANDROID_MAIN, "res/layout");
const xmlDir = path.join(ANDROID_MAIN, "res/xml");

for (const w of widgetPreviewSpecs) {
  const srcLayoutPath = path.join(layoutDir, w.layout);
  const dstPreviewPath = path.join(layoutDir, `${w.preview}.xml`);
  const infoXmlPath = path.join(xmlDir, w.xml);

  if (fs.existsSync(srcLayoutPath)) {
    let lay = fs.readFileSync(srcLayoutPath, "utf8");
    const sampleTimes = [
      ["tv_fajr_time", "05:30"],
      ["tv_dhuhr_time", "12:36"],
      ["tv_asr_time", "15:15"],
      ["tv_maghrib_time", "17:40"],
      ["tv_isha_time", "19:00"],
      ["tv_next_prayer_name", "العشاء"],
      ["tv_next_prayer_time", "19:00"]
    ];
    for (const [tvId, sampleVal] of sampleTimes) {
      const re = new RegExp(`(android:id="@\\+id\\/${tvId}"[\\s\\S]*?android:text=")[^"]*(")`);
      lay = lay.replace(re, `$1${sampleVal}$2`);
    }
    lay = lay.replace(
      /(android:id="@\+id\/box_isha"[\s\S]*?android:background="@drawable\/)bg_widget_item_plain(")/,
      `$1${w.pill}$2`
    );
    fs.writeFileSync(dstPreviewPath, lay, "utf8");
  }

  if (fs.existsSync(infoXmlPath)) {
    let infoXml = fs.readFileSync(infoXmlPath, "utf8");
    if (!infoXml.includes("android:previewLayout")) {
      infoXml = infoXml.replace(
        /android:initialLayout="[^"]*"/,
        (m) => `${m}\n    android:previewLayout="@layout/${w.preview}"`
      );
      fs.writeFileSync(infoXmlPath, infoXml, "utf8");
    }
  }
}
console.log("✔ تم إنشاء معاينات الألوان (previewLayout) لجميع الـ 5 Widgets.");

// ---------- 1b) التحديث التلقائي لأيقونة التطبيق (Adaptive + Legacy + Splash) ----------
console.log("==> [1b/6] فحص وتحديث أيقونة التطبيق تلقائياً بمقاييس Google Play و Android Adaptive Icons...");
(function applyCustomAppIcon() {
  const candidateNames = [
    "app-icon.png", "app-icon.jpg", "app-icon.jpeg", "app-icon.webp",
    "miqat-icon.png", "miqat-icon.jpg", "miqat-icon.jpeg", "miqat-icon.webp",
    "icon-512.png", "icon-512.jpg", "icon.png", "icon.jpg"
  ];
  const searchDirs = [path.resolve("."), path.resolve("icon"), path.resolve("icons")];
  let customIconPath = null;

  outerIconSearch:
  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    const entries = fs.readdirSync(dir);
    for (const cand of candidateNames) {
      const match = entries.find((e) => e.toLowerCase() === cand);
      if (match) {
        const full = path.join(dir, match);
        if (fs.statSync(full).isFile() && fs.statSync(full).size > 2000) {
          customIconPath = full;
          break outerIconSearch;
        }
      }
    }
  }

  // حتى لو لم يتوفر ملف app-icon.png في الجذر، نستخرج الشعار المدمج من index.html لضمان وجود صورة الإشعارات دائماً
  if (!customIconPath) {
    try {
      const idxFile = path.join(WEB_DIR, "index.html");
      if (fs.existsSync(idxFile)) {
        const idxTxt = fs.readFileSync(idxFile, "utf8");
        const mB64 = idxTxt.match(/class="mq-splash-img"\s+src="data:image\/webp;base64,([^"]+)"/);
        if (mB64 && mB64[1]) {
          const tmpWebp = path.resolve(".miqat-extracted-icon.webp");
          fs.writeFileSync(tmpWebp, Buffer.from(mB64[1], "base64"));
          customIconPath = tmpWebp;
          console.log("   ✔ تم استخراج شعار التطبيق المدمج لتجهيز صورة مشغل الصوت في الإشعارات.");
        }
      }
    } catch (_) {}
  }
  if (!customIconPath) {
    console.log("   ℹ لم يُعثر على ملف أيقونة — ستبقى الأيقونة الحالية كما هي.");
    return;
  }

  console.log(`   ✔ تم العثور على الأيقونة الجديدة: ${path.basename(customIconPath)}`);

  let pillowOk = false;
  try {
    execFileSync("python3", ["-c", "import PIL"], { stdio: "ignore", timeout: 10000 });
    pillowOk = true;
  } catch (_) {}

  if (!pillowOk) {
    try {
      console.log("   جاري تجهيز مكتبة Pillow لمعالجة مقاسات الأيقونة...");
      execFileSync(
        "bash",
        ["-c", "python3 -m pip install --quiet pillow || (sudo apt-get update -qq && sudo apt-get install -y -qq python3-pil)"],
        { stdio: "ignore", timeout: 120000 }
      );
      execFileSync("python3", ["-c", "import PIL"], { stdio: "ignore", timeout: 10000 });
      pillowOk = true;
    } catch (err) {
      console.warn("   ⚠ تعذر تثبيت Pillow:", err.message);
    }
  }

  if (!pillowOk) {
    console.warn("   ⚠ تخطي توليد الأيقونات التكيفية بسبب عدم توفر Pillow.");
    return;
  }

  const pyScript = String.raw`
import os, re, sys
from PIL import Image, ImageDraw

src_path = sys.argv[1]
res_dir = sys.argv[2]
web_dir = sys.argv[3]

im = Image.open(src_path).convert("RGBA")
w, h = im.size
side = min(w, h)
left = (w - side) // 2
top = (h - side) // 2
im = im.crop((left, top, left + side, top + side))

rgb = im.convert("RGB")
px = rgb.load()
samples = []
ring = max(2, side // 80)
for i in range(0, side, max(1, side // 40)):
    for r in range(ring):
        samples.append(px[i, r])
        samples.append(px[i, side - 1 - r])
        samples.append(px[r, i])
        samples.append(px[side - 1 - r, i])

avg_r = round(sum(c[0] for c in samples) / len(samples))
avg_g = round(sum(c[1] for c in samples) / len(samples))
avg_b = round(sum(c[2] for c in samples) / len(samples))
bg_hex = f"#{avg_r:02X}{avg_g:02X}{avg_b:02X}"
bg_rgba = (avg_r, avg_g, avg_b, 255)

def make_feathered_layer(base_im, canvas_size, scale_ratio, fill_bg):
    inner_size = max(1, int(round(canvas_size * scale_ratio)))
    scaled = base_im.resize((inner_size, inner_size), Image.Resampling.LANCZOS).convert("RGBA")

    fade = max(2, int(round(inner_size * 0.08)))
    mask = Image.new("L", (inner_size, inner_size), 255)
    mpx = mask.load()
    for y in range(inner_size):
        dy = min(y, inner_size - 1 - y)
        if dy >= fade:
            for x in range(fade):
                a = int(255 * (x / fade))
                mpx[x, y] = a
                mpx[inner_size - 1 - x, y] = a
        else:
            ay = dy / fade
            for x in range(inner_size):
                dx = min(x, inner_size - 1 - x)
                ax = 1.0 if dx >= fade else (dx / fade)
                mpx[x, y] = int(255 * min(ax, ay))

    scaled.putalpha(mask)
    canvas = Image.new("RGBA", (canvas_size, canvas_size), fill_bg if fill_bg is not None else (0, 0, 0, 0))
    off = (canvas_size - inner_size) // 2
    canvas.alpha_composite(scaled, (off, off))
    return canvas

def make_circle_icon(sq_im):
    sz = sq_im.size[0]
    hi = sz * 4
    mask = Image.new("L", (hi, hi), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, hi - 1, hi - 1), fill=255)
    mask = mask.resize((sz, sz), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    out.paste(sq_im, (0, 0), mask)
    return out

def remove_old_variants(folder, stems):
    if not os.path.isdir(folder):
        return
    for fn in os.listdir(folder):
        base, ext = os.path.splitext(fn)
        if base in stems and ext.lower() in (".png", ".webp", ".jpg", ".jpeg", ".xml"):
            os.remove(os.path.join(folder, fn))

densities = {
    "mdpi":    (48, 108),
    "hdpi":    (72, 162),
    "xhdpi":   (96, 216),
    "xxhdpi":  (144, 324),
    "xxxhdpi": (192, 432),
}

for dname, (legacy_sz, fg_sz) in densities.items():
    mdir = os.path.join(res_dir, f"mipmap-{dname}")
    os.makedirs(mdir, exist_ok=True)
    remove_old_variants(mdir, {"ic_launcher", "ic_launcher_round", "ic_launcher_foreground", "ic_launcher_background"})

    fg_img = make_feathered_layer(im, fg_sz, 0.78, None)
    fg_img.save(os.path.join(mdir, "ic_launcher_foreground.png"), "PNG")

    sq_img = make_feathered_layer(im, legacy_sz, 0.92, bg_rgba)
    sq_img.save(os.path.join(mdir, "ic_launcher.png"), "PNG")
    make_circle_icon(sq_img).save(os.path.join(mdir, "ic_launcher_round.png"), "PNG")

for sub in ("drawable", "drawable-v24"):
    remove_old_variants(os.path.join(res_dir, sub), {"ic_launcher_foreground", "ic_launcher_background"})

nodpi_dir = os.path.join(res_dir, "drawable-nodpi")
os.makedirs(nodpi_dir, exist_ok=True)
remove_old_variants(nodpi_dir, {"ic_launcher_foreground", "ic_launcher_background", "miqat_media_art"})
make_feathered_layer(im, 432, 0.78, None).save(os.path.join(nodpi_dir, "ic_launcher_foreground.png"), "PNG")
media_art = im.resize((256, 256), Image.Resampling.LANCZOS)
media_art.save(os.path.join(nodpi_dir, "miqat_media_art.png"), "PNG", optimize=True)

values_dir = os.path.join(res_dir, "values")
os.makedirs(values_dir, exist_ok=True)
updated_color = False
for fn in os.listdir(values_dir):
    if not fn.endswith(".xml"):
        continue
    fpath = os.path.join(values_dir, fn)
    with open(fpath, "r", encoding="utf-8") as fh:
        content = fh.read()
    if 'name="ic_launcher_background"' in content:
        new_content = re.sub(
            r'(<color\s+name="ic_launcher_background"\s*>)[^<]*(</color>)',
            rf'\g<1>{bg_hex}\g<2>',
            content
        )
        with open(fpath, "w", encoding="utf-8") as fh:
            fh.write(new_content)
        updated_color = True

if not updated_color:
    with open(os.path.join(values_dir, "ic_launcher_background.xml"), "w", encoding="utf-8") as fh:
        fh.write(f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">{bg_hex}</color>\n</resources>\n')

anydpi_dir = os.path.join(res_dir, "mipmap-anydpi-v26")
os.makedirs(anydpi_dir, exist_ok=True)
adaptive_xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
"""
for xname in ("ic_launcher.xml", "ic_launcher_round.xml"):
    with open(os.path.join(anydpi_dir, xname), "w", encoding="utf-8") as fh:
        fh.write(adaptive_xml)

if os.path.isdir(web_dir):
    im_512 = im.resize((512, 512), Image.Resampling.LANCZOS)
    im_512.save(os.path.join(web_dir, "icon-512.png"), "PNG", optimize=True)
    for extra_name, extra_sz in (("icon-192.png", 192), ("favicon.png", 64), ("apple-touch-icon.png", 180)):
        ep = os.path.join(web_dir, extra_name)
        if os.path.exists(ep):
            im.resize((extra_sz, extra_sz), Image.Resampling.LANCZOS).save(ep, "PNG", optimize=True)

print(f"OK bg={bg_hex}")
`;

  try {
    const out = execFileSync(
      "python3",
      ["-c", pyScript, customIconPath, path.join(ANDROID_MAIN, "res"), WEB_DIR],
      { encoding: "utf8", timeout: 60000 }
    );
    console.log(`✔ تم توليد جميع أيقونات أندرويد (Adaptive + Legacy) وتحديث شاشة البدء بنجاح (${out.trim()}).`);
  } catch (err) {
    console.error("✖ خطأ أثناء توليد الأيقونة الجديدة:", err.message);
    process.exit(1);
  }
})();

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

// ---------- 2) تجهيز أصوات الأذان الحقيقية المتوفرة في مجلد adhans/ فقط (بدون نغمات وهمية) ----------
console.log("==> [2/6] تجهيز ملفات الأذان الحقيقية المتوفرة في مجلد adhans/...");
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
    enhanceStudio: false,
    ar: "الأذان الأول — صوت عذب",
    fr: "Adhan 1 — Voix douce",
    en: "Adhan 1 — Melodious",
    pluginSub: "CC0 - Wikimedia Commons",
    credit: "Beautiful Adhan — Adam-synagda (CC0, Wikimedia Commons)",
    notes: [[293.66, 0.65, 0.08], [311.13, 0.6, 0.08], [369.99, 0.8, 0.1], [392, 0.9, 0.1]],
    freqs: [293.66, 311.13, 369.99, 392.00, 440.00, 392.00]
  },
  {
    id: "adhan_madinah",
    aliases: ["adhan_2", "adhan_madinah", "33937_ejaz215"],
    enhanceStudio: false,
    ar: "الأذان الثاني — المسجد النبوي",
    fr: "Adhan 2 — Médine",
    en: "Adhan 2 — Madinah Mosque",
    pluginSub: "CC BY 3.0 - ejaz215",
    credit: "Prophet Mosque Adhan — ejaz215 (CC BY 3.0, Wikimedia Commons)",
    notes: [[329.63, 0.65, 0.08], [349.23, 0.6, 0.08], [415.3, 0.8, 0.1], [440, 0.9, 0.1]],
    freqs: [329.63, 349.23, 415.30, 440.00, 493.88, 440.00]
  },
  {
    id: "adhan_turkish",
    aliases: ["adhan_3", "adhan_turkish", "adhan_turk", "639494__sonically_sound"],
    enhanceStudio: false,
    ar: "الأذان الثالث — الأذان التركي",
    fr: "Adhan 3 — Adhan Turc",
    en: "Adhan 3 — Turkish Adhan",
    pluginSub: "CC0 - Freesound",
    credit: "Turkish Adhan — sonically_sound (CC0, Freesound)",
    notes: [[246.94, 0.65, 0.08], [293.66, 0.6, 0.08], [329.63, 0.8, 0.1], [369.99, 0.9, 0.1]],
    freqs: [246.94, 293.66, 329.63, 369.99, 440.00, 293.66]
  },
  {
    id: "adhan_maghreb",
    aliases: ["adhan_4", "adhan_maghreb", "adhan_marrakech", "583206__redalemage", "marrakech"],
    enhanceStudio: false,
    ar: "الأذان الرابع — أذان مغاربي",
    fr: "Adhan 4 — Maghrébin",
    en: "Adhan 4 — Maghrebi Adhan",
    pluginSub: "CC0 - Freesound",
    credit: "Maghrebi Adhan (Marrakech) — Redalemage (CC0, Freesound)",
    notes: [[261.63, 0.65, 0.08], [293.66, 0.6, 0.08], [329.63, 0.8, 0.1], [392, 0.9, 0.1]],
    freqs: [261.63, 293.66, 329.63, 392.00, 349.23, 329.63]
  },
  {
    id: "adhan_traditional",
    aliases: ["adhan_5", "adhan_traditional", "adhan_aqsa", "azan"],
    enhanceStudio: false,
    ar: "الأذان الخامس — أذان تقليدي",
    fr: "Adhan 5 — Traditionnel",
    en: "Adhan 5 — Traditional",
    pluginSub: "CC BY-SA 4.0 - Andrewler",
    credit: "Traditional Azan — Andrewler (CC BY-SA 4.0, Wikimedia Commons)",
    notes: [[293.66, 0.65, 0.08], [329.63, 0.6, 0.08], [349.23, 0.8, 0.1], [440, 0.9, 0.1]],
    freqs: [293.66, 329.63, 349.23, 440.00, 392.00, 349.23]
  },
  {
    id: "adhan_calm",
    aliases: ["adhan_6", "adhan_calm", "adhan_egypt", "adhan.ogg", "adhan.mp3"],
    enhanceStudio: false,
    ar: "الأذان السادس — تلاوة هادئة",
    fr: "Adhan 6 — Calme",
    en: "Adhan 6 — Calm Voice",
    pluginSub: "CC0 - Wikimedia Commons",
    credit: "Calm Adhan — Aishatu98 (CC0, Wikimedia Commons)",
    notes: [[277.18, 0.65, 0.08], [311.13, 0.6, 0.08], [369.99, 0.8, 0.1], [415.3, 0.9, 0.1]],
    freqs: [277.18, 311.13, 369.99, 415.30, 369.99, 311.13]
  },
  {
    id: "adhan_miqat",
    aliases: ["adhan_7", "adhan_miqat", "adhan_custom", "adhan_special", "voix", "voice"],
    enhanceStudio: true,
    ar: "الأذان السابع — أذان ميقات الخاص",
    fr: "Adhan 7 — Miqat Original",
    en: "Adhan 7 — Miqat Original",
    pluginSub: "Miqat Original",
    credit: "Miqat Original Adhan — Miqat App Team",
    notes: [[261.63, 0.65, 0.08], [329.63, 0.6, 0.08], [392, 0.8, 0.1], [440, 0.9, 0.1]],
    freqs: [261.63, 329.63, 392.00, 440.00, 392.00, 329.63]
  }
];

const supportedExts = [".mp3", ".ogg", ".ogx", ".m4a", ".wav", ".flac", ".3gp", ".aac", ".amr"];
const rawSafeExts = [".mp3", ".ogg", ".m4a", ".wav", ".flac"];

function ensureFfmpegAvailable() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore", timeout: 10000 });
    return true;
  } catch (_) {}
  try {
    console.log("   جاري تثبيت ffmpeg لضغط وتحسين ملفات الصوت تلقائياً...");
    execFileSync("bash", ["-c", "sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg"], { stdio: "ignore", timeout: 120000 });
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore", timeout: 10000 });
    return true;
  } catch (_) {
    return false;
  }
}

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

const usedFiles = new Set();
const bundledRealAdhans = [];
let ffmpegReady = null;

const STUDIO_MOSQUE_FILTER =
  "highpass=f=85,lowpass=f=12000,afftdn=nf=-25,equalizer=f=240:t=q:w=1.2:g=2,equalizer=f=3200:t=q:w=1.5:g=3,acompressor=threshold=-20dB:ratio=3:attack=15:release=180,aecho=0.8:0.88:55|110:0.24|0.14,loudnorm=I=-16:TP=-1.5:LRA=11";
const STUDIO_MOSQUE_FALLBACK =
  "highpass=f=85,lowpass=f=12000,equalizer=f=240:t=q:w=1.2:g=2,equalizer=f=3200:t=q:w=1.5:g=3,acompressor=threshold=-20dB:ratio=3:attack=15:release=180,aecho=0.8:0.88:55|110:0.24|0.14,loudnorm=I=-16:TP=-1.5:LRA=11";

for (const v of adhanVoices) {
  let foundCustom = null;
  outerSearch:
  for (const alias of v.aliases) {
    const al = alias.toLowerCase();
    for (const fn of existingAdhanFiles) {
      if (usedFiles.has(fn)) continue;
      const lower = fn.toLowerCase();
      const baseNoExt = lower.replace(/\.[^.]+$/, "");
      const isExactOrPrefix =
        lower === al ||
        baseNoExt === al ||
        lower.startsWith(al + ".") ||
        lower.startsWith(al + "_") ||
        lower.startsWith(al + "-") ||
        lower.startsWith(al + " ");
      if (isExactOrPrefix) {
        const fullPath = path.join(customAdhansDir, fn);
        if (fs.statSync(fullPath).size > 1000) {
          const ext = path.extname(lower);
          foundCustom = { file: fullPath, name: fn, ext };
          usedFiles.add(fn);
          break outerSearch;
        }
      }
    }
  }

  for (const ext of rawSafeExts) {
    const oldPath = path.join(rawDir, `${v.id}${ext}`);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }

  if (foundCustom) {
    const sizeMB = fs.statSync(foundCustom.file).size / (1024 * 1024);
    const lowerName = foundCustom.name.toLowerCase();
    const needsStudioFilter =
      v.enhanceStudio ||
      lowerName.includes("studio") ||
      lowerName.includes("enhance") ||
      lowerName.includes("voix") ||
      lowerName.includes("voice") ||
      foundCustom.ext === ".3gp" ||
      foundCustom.ext === ".amr";
    const needsTranscode =
      needsStudioFilter ||
      foundCustom.ext === ".flac" ||
      foundCustom.ext === ".wav" ||
      foundCustom.ext === ".aac" ||
      sizeMB > 2.0;

    const safeOutExt = foundCustom.ext === ".ogx" ? ".ogg" : foundCustom.ext;
    let finalDest = path.join(rawDir, `${v.id}${safeOutExt}`);
    let processedOk = false;

    if (needsTranscode) {
      if (ffmpegReady === null) ffmpegReady = ensureFfmpegAvailable();
      if (ffmpegReady) {
        const mp3Out = path.join(rawDir, `${v.id}.mp3`);
        const runFfmpeg = (afStr) => {
          const args = ["-y", "-i", foundCustom.file];
          if (afStr) args.push("-af", afStr);
          args.push("-ac", "1", "-ar", "44100", "-b:a", "80k", mp3Out);
          execFileSync("ffmpeg", args, { stdio: "ignore", timeout: 90000 });
        };

        try {
          if (needsStudioFilter) {
            try {
              runFfmpeg(STUDIO_MOSQUE_FILTER);
            } catch (_) {
              runFfmpeg(STUDIO_MOSQUE_FALLBACK);
            }
          } else {
            try {
              runFfmpeg("loudnorm=I=-16:TP=-1.5:LRA=11");
            } catch (_) {
              runFfmpeg(null);
            }
          }

          if (fs.existsSync(mp3Out) && fs.statSync(mp3Out).size > 5000) {
            finalDest = mp3Out;
            processedOk = true;
            const newKB = (fs.statSync(mp3Out).size / 1024).toFixed(0);
            const tag = needsStudioFilter ? "تحسين استوديو + صدى مسجد + ضغط" : "ضغط وموازنة صوت";
            console.log(`   ✔ تم ${tag} لـ ${v.id}.mp3 (${sizeMB.toFixed(1)} MB -> ${newKB} KB)`);
          }
        } catch (_) {
          console.warn(`   ⚠ تعذر معالجة ${v.id} بـ ffmpeg، سيتم نسخه كما هو.`);
        }
      }
    }

    if (!processedOk) {
      if (!rawSafeExts.includes(safeOutExt)) {
        finalDest = path.join(rawDir, `${v.id}.mp3`);
      }
      fs.copyFileSync(foundCustom.file, finalDest);
      console.log(`   ✔ تم دمج صوت الأذان الحقيقي: ${path.basename(finalDest)} (${sizeMB.toFixed(2)} MB)`);
    }
    bundledRealAdhans.push(v);
  }
}

if (bundledRealAdhans.length === 0) {
  const defV = adhanVoices[0];
  createMelodicWav(path.join(rawDir, `${defV.id}.wav`), defV.freqs);
  bundledRealAdhans.push(defV);
}
console.log(`   ✔ الأذانات الحقيقية المفعّلة في القائمة: ${bundledRealAdhans.map((x) => x.id).join(", ")} (${bundledRealAdhans.length})`);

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
    private static final String CHANNEL_PREFIX = "miqat_adhan_v3_";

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
            ch.setShowBadge(false);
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

const audioPluginPath = path.join(JAVA_PKG_DIR, "MiqatAudioPlugin.java");
if (fs.existsSync(audioPluginPath)) {
  let ap = fs.readFileSync(audioPluginPath, "utf8");
  const javaPresetLines = bundledRealAdhans
    .map((v, idx) => `${idx === 0 ? "" : "        "}list.put(makePreset("${v.id}", "${v.ar}", "${v.pluginSub}"));`)
    .join("\n");
  ap = ap.replace(
    /list\.put\(makePreset\("adhan_makkah"[\s\S]*?list\.put\(makePreset\("adhan_afasy"[^\n]*\);/,
    javaPresetLines
  );
  ap = ap.replace(
    'prefs.getString("selected_title", "أذان المسجد الحرام (مكة المكرمة)")',
    `prefs.getString("selected_title", "${bundledRealAdhans[0].ar}")`
  );
  fs.writeFileSync(audioPluginPath, ap, "utf8");
}


// ---------- 2b) توليد خدمة ومشغل القرآن الكريم في الخلفية وإشعارات الهاتف (MiqatQuranPlayerService & Plugin) ----------
console.log("==> [2b/6] توليد مشغل القرآن في الخلفية وإشعارات الهاتف ومستشعر قلب الهاتف...");
fs.writeFileSync(
  path.join(JAVA_PKG_DIR, "MiqatQuranPlayerService.java"),
  `package com.miqat.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

public class MiqatQuranPlayerService extends Service implements SensorEventListener {
    private static final String TAG = "MiqatQuranService";
    private static final String PREFS_STATE = "miqat_quran_player_state_v2";
    public static final String CHANNEL_ID = "miqat_quran_playback_v1";
    public static final int NOTIF_ID = 8201;

    public static final String ACTION_PLAY_SURAH = "com.miqat.app.QURAN_PLAY_SURAH";
    public static final String ACTION_PAUSE = "com.miqat.app.QURAN_PAUSE";
    public static final String ACTION_RESUME = "com.miqat.app.QURAN_RESUME";
    public static final String ACTION_TOGGLE = "com.miqat.app.QURAN_TOGGLE";
    public static final String ACTION_NEXT = "com.miqat.app.QURAN_NEXT";
    public static final String ACTION_PREV = "com.miqat.app.QURAN_PREV";
    public static final String ACTION_STOP = "com.miqat.app.QURAN_STOP";
    public static final String ACTION_SEEK_RATIO = "com.miqat.app.QURAN_SEEK_RATIO";
    public static final String ACTION_UPDATE_OPTS = "com.miqat.app.QURAN_UPDATE_OPTS";

    private static final String[] SURAH_NAMES_AR = {
        "الفاتحة","البقرة","آل عمران","النساء","المائدة","الأنعام","الأعراف","الأنفال","التوبة","يونس",
        "هود","يوسف","الرعد","إبراهيم","الحجر","النحل","الإسراء","الكهف","مريم","طه",
        "الأنبياء","الحج","المؤمنون","النور","الفرقان","الشعراء","النمل","القصص","العنكبوت","الروم",
        "لقمان","السجدة","الأحزاب","سبأ","فاطر","يس","الصافات","ص","الزمر","غافر",
        "فصلت","الشورى","الزخرف","الدخان","الجاثية","الأحقاف","محمد","الفتح","الحجرات","ق",
        "الذاريات","الطور","النجم","القمر","الرحمن","الواقعة","الحديد","المجادلة","الحشر","الممتحنة",
        "الصف","الجمعة","المنافقون","التغابن","الطلاق","التحريم","الملك","القلم","الحاقة","المعارج",
        "نوح","الجن","المزمل","المدثر","القيامة","الإنسان","المرسلات","النبأ","النازعات","عبس",
        "التكوير","الانفطار","المطففين","الانشقاق","البروج","الطارق","الأعلى","الغاشية","الفجر","البلد",
        "الشمس","الليل","الضحى","الشرح","التين","العلق","القدر","البينة","الزلزلة","العاديات",
        "القارعة","التكاثر","العصر","الهمزة","الفيل","قريش","الماعون","الكوثر","الكافرون","النصر",
        "المسد","الإخلاص","الفلق","الناس"
    };

    private static final String[] SURAH_NAMES_LAT = {
        "Al-Faatiha","Al-Baqara","Aal-i-Imraan","An-Nisaa","Al-Maaida","Al-An'aam","Al-A'raaf","Al-Anfaal","At-Tawba","Yunus",
        "Hud","Yusuf","Ar-Ra'd","Ibrahim","Al-Hijr","An-Nahl","Al-Israa","Al-Kahf","Maryam","Taa-Haa",
        "Al-Anbiyaa","Al-Hajj","Al-Muminoon","An-Noor","Al-Furqaan","Ash-Shu'araa","An-Naml","Al-Qasas","Al-Ankaboot","Ar-Room",
        "Luqman","As-Sajda","Al-Ahzaab","Saba","Faatir","Yaseen","As-Saaffaat","Saad","Az-Zumar","Ghafir",
        "Fussilat","Ash-Shura","Az-Zukhruf","Ad-Dukhaan","Al-Jaathiya","Al-Ahqaf","Muhammad","Al-Fath","Al-Hujuraat","Qaaf",
        "Adh-Dhaariyat","At-Tur","An-Najm","Al-Qamar","Ar-Rahmaan","Al-Waaqia","Al-Hadid","Al-Mujaadila","Al-Hashr","Al-Mumtahana",
        "As-Saff","Al-Jumu'a","Al-Munaafiqoon","At-Taghaabun","At-Talaaq","At-Tahrim","Al-Mulk","Al-Qalam","Al-Haaqqa","Al-Ma'aarij",
        "Nooh","Al-Jinn","Al-Muzzammil","Al-Muddaththir","Al-Qiyaama","Al-Insaan","Al-Mursalaat","An-Naba","An-Naazi'aat","Abasa",
        "At-Takwir","Al-Infitaar","Al-Mutaffifin","Al-Inshiqaaq","Al-Burooj","At-Taariq","Al-A'laa","Al-Ghaashiya","Al-Fajr","Al-Balad",
        "Ash-Shams","Al-Lail","Ad-Dhuhaa","Ash-Sharh","At-Tin","Al-Alaq","Al-Qadr","Al-Bayyina","Az-Zalzala","Al-Aadiyaat",
        "Al-Qaari'a","At-Takaathur","Al-Asr","Al-Humaza","Al-Fil","Quraish","Al-Maa'un","Al-Kawthar","Al-Kaafiroon","An-Nasr",
        "Al-Masad","Al-Ikhlaas","Al-Falaq","An-Naas"
    };

    private MediaPlayer mediaPlayer;
    private MediaSession mediaSession;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private SensorManager sensorManager;
    private Sensor accelerometer;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean tickerRunning = false;

    private int currentSurah = 1;
    private String reciterName = "مشاري راشد العفاسي";
    private String reciterId = "ar.alafasy";
    private String fullSurahPrefix = "";
    private String lang = "ar";
    private boolean repeatSurah = false;
    private String sleepMode = "off";
    private long sleepEndAt = 0L;
    private boolean isPlaying = false;
    private boolean isPrepared = false;
    private boolean pausedByTransientFocus = false;

    // ذاكرة موضع التلاوة الدقيقة لمنع الرجوع إلى 00:00 عند انقطاع الشبكة
    private long lastKnownPosMs = 0L;
    private long lastKnownDurationMs = 0L;
    private long pendingSeekMs = 0L;
    private int reconnectAttempts = 0;
    private static final int MAX_RECONNECT_ATTEMPTS = 6;
    private long lastWatchdogPosMs = -1L;
    private int stalledTicks = 0;
    private int persistTickCounter = 0;
    private long playbackStartedAtMs = 0L;

    // مستشعر قلب الهاتف على شاشته لإيقاف القراءة (معايرة دقيقة 1.3 ثانية)
    private boolean sawFaceUp = false;
    private long faceDownSinceMs = 0L;

    private final AudioManager.OnAudioFocusChangeListener audioFocusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            if (mediaPlayer != null && isPrepared) {
                try { mediaPlayer.setVolume(1.0f, 1.0f); } catch (Exception ignored) {}
            }
            if (pausedByTransientFocus) {
                pausedByTransientFocus = false;
                resumePlayback();
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            if (mediaPlayer != null && isPrepared) {
                try { mediaPlayer.setVolume(0.25f, 0.25f); } catch (Exception ignored) {}
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            if (isPlaying) {
                pausedByTransientFocus = true;
                pausePlaybackInternal(false);
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            pausedByTransientFocus = false;
            if (isPlaying) {
                pausePlaybackInternal(false);
            }
        }
    };

    private final Runnable retryConnectRunnable = () -> {
        if (!isPlaying) return;
        long resumeAt = Math.max(lastKnownPosMs, pendingSeekMs);
        String primaryUrl = buildPrimaryUrlForSurah(currentSurah);
        String fallbackUrl = buildFallbackUrlForSurah(currentSurah);
        String targetUrl = (reconnectAttempts % 2 == 0) ? fallbackUrl : primaryUrl;
        Log.i(TAG, "Reconnecting surah " + currentSurah + " at " + resumeAt + "ms (attempt " + reconnectAttempts + ")");
        playUrlInternal(targetUrl, fallbackUrl, resumeAt);
    };

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (!tickerRunning) return;
            if ("timed".equals(sleepMode) && sleepEndAt > 0L && System.currentTimeMillis() >= sleepEndAt) {
                stopAndNotifyJs("timer");
                return;
            }
            if (mediaPlayer != null && isPrepared && isPlaying) {
                try {
                    long pos = Math.max(0, mediaPlayer.getCurrentPosition());
                    long dur = Math.max(0, mediaPlayer.getDuration());
                    if (pos > 0) {
                        lastKnownPosMs = pos;
                    }
                    if (dur > 0) {
                        lastKnownDurationMs = dur;
                    }
                    if (pos == lastWatchdogPosMs) {
                        stalledTicks++;
                        if (stalledTicks >= 14) { // ~8.4 ثوانٍ دون تقدم بسبب تجمد الشبكة
                            stalledTicks = 0;
                            scheduleStreamRecovery();
                        }
                    } else {
                        lastWatchdogPosMs = pos;
                        stalledTicks = 0;
                    }
                } catch (Exception ignored) {}
            }
            persistTickCounter++;
            if (persistTickCounter >= 5) {
                persistTickCounter = 0;
                savePersistedPlaybackState();
            }
            updateMediaSessionState();
            broadcastStateToPlugin();
            handler.postDelayed(this, 600);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Miqat::QuranPlaybackWakeLock");
            wakeLock.setReferenceCounted(false);
        }

        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm != null) {
            int wifiMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                    : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
            wifiLock = wm.createWifiLock(wifiMode, "Miqat::QuranWifiLock");
            wifiLock.setReferenceCounted(false);
        }

        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            accelerometer = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        }

        initMediaSession();
    }

    private void initMediaSession() {
        mediaSession = new MediaSession(this, "MiqatQuranMediaSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() { resumePlayback(); }
            @Override
            public void onPause() { pausePlayback(); }
            @Override
            public void onSkipToNext() { playAdjacentSurah(1); }
            @Override
            public void onSkipToPrevious() { playAdjacentSurah(-1); }
            @Override
            public void onStop() { stopAndNotifyJs("user"); }
            @Override
            public void onSeekTo(long pos) {
                long target = Math.max(0, pos);
                lastKnownPosMs = target;
                pendingSeekMs = target;
                if (mediaPlayer != null && isPrepared) {
                    try {
                        mediaPlayer.seekTo((int) target);
                        updateMediaSessionState();
                        broadcastStateToPlugin();
                    } catch (Exception ignored) {}
                }
            }
        });
        mediaSession.setActive(true);
    }

    private void savePersistedPlaybackState() {
        try {
            SharedPreferences sp = getSharedPreferences(PREFS_STATE, Context.MODE_PRIVATE);
            sp.edit()
              .putInt("surahNum", currentSurah)
              .putString("reciterName", reciterName)
              .putString("reciterId", reciterId)
              .putString("fullSurahPrefix", fullSurahPrefix)
              .putString("lang", lang)
              .putBoolean("repeatSurah", repeatSurah)
              .putLong("lastPosMs", lastKnownPosMs)
              .putBoolean("wasPlaying", isPlaying)
              .apply();
        } catch (Exception ignored) {}
    }

    private void clearPersistedPlayingFlag() {
        try {
            SharedPreferences sp = getSharedPreferences(PREFS_STATE, Context.MODE_PRIVATE);
            sp.edit().putBoolean("wasPlaying", false).putLong("lastPosMs", 0L).apply();
        } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || intent.getAction() == null) {
            try {
                SharedPreferences sp = getSharedPreferences(PREFS_STATE, Context.MODE_PRIVATE);
                if (sp.getBoolean("wasPlaying", false)) {
                    currentSurah = Math.max(1, Math.min(114, sp.getInt("surahNum", 1)));
                    reciterName = sp.getString("reciterName", reciterName);
                    reciterId = sp.getString("reciterId", reciterId);
                    fullSurahPrefix = sp.getString("fullSurahPrefix", "");
                    lang = sp.getString("lang", "ar");
                    repeatSurah = sp.getBoolean("repeatSurah", false);
                    long savedPos = Math.max(0L, sp.getLong("lastPosMs", 0L));
                    startSurahStream(null, null, savedPos);
                }
            } catch (Exception ignored) {}
            return START_STICKY;
        }
        String action = intent.getAction();
        switch (action) {
            case ACTION_PLAY_SURAH: {
                int requestedSurah = Math.max(1, Math.min(114, intent.getIntExtra("surahNum", currentSurah)));
                String rn = intent.getStringExtra("reciterName");
                if (rn != null && !rn.isEmpty()) reciterName = rn;
                String rid = intent.getStringExtra("reciterId");
                if (rid != null && !rid.isEmpty()) reciterId = rid;
                String pref = intent.getStringExtra("fullSurahPrefix");
                fullSurahPrefix = (pref != null) ? pref : "";
                String lg = intent.getStringExtra("lang");
                if (lg != null && !lg.isEmpty()) lang = lg;
                repeatSurah = intent.getBooleanExtra("repeatSurah", repeatSurah);
                String sm = intent.getStringExtra("sleepMode");
                if (sm != null) sleepMode = sm;
                sleepEndAt = intent.getLongExtra("sleepEndAt", 0L);

                long explicitResumeMs = intent.getLongExtra("resumePosMs", 0L);
                currentSurah = requestedSurah;
                lastKnownPosMs = Math.max(0L, explicitResumeMs);
                lastKnownDurationMs = 0L;

                String primaryUrl = intent.getStringExtra("primaryUrl");
                String fallbackUrl = intent.getStringExtra("fallbackUrl");
                startSurahStream(primaryUrl, fallbackUrl, lastKnownPosMs);
                break;
            }
            case ACTION_PAUSE:
                pausePlayback();
                break;
            case ACTION_RESUME:
                resumePlayback();
                break;
            case ACTION_TOGGLE:
                if (isPlaying) pausePlayback(); else resumePlayback();
                break;
            case ACTION_NEXT:
                playAdjacentSurah(1);
                break;
            case ACTION_PREV:
                playAdjacentSurah(-1);
                break;
            case ACTION_SEEK_RATIO: {
                double ratio = intent.getDoubleExtra("ratio", 0.0);
                long dur = lastKnownDurationMs;
                if (mediaPlayer != null && isPrepared) {
                    try {
                        int d = mediaPlayer.getDuration();
                        if (d > 0) dur = d;
                    } catch (Exception ignored) {}
                }
                if (dur > 0) {
                    long targetMs = (long) Math.max(0, Math.min(dur, ratio * dur));
                    lastKnownPosMs = targetMs;
                    pendingSeekMs = targetMs;
                    if (mediaPlayer != null && isPrepared) {
                        try {
                            mediaPlayer.seekTo((int) targetMs);
                            updateMediaSessionState();
                            broadcastStateToPlugin();
                        } catch (Exception ignored) {}
                    }
                }
                break;
            }
            case ACTION_UPDATE_OPTS: {
                String rn = intent.getStringExtra("reciterName");
                if (rn != null && !rn.isEmpty()) reciterName = rn;
                String rid = intent.getStringExtra("reciterId");
                if (rid != null && !rid.isEmpty()) reciterId = rid;
                String pref = intent.getStringExtra("fullSurahPrefix");
                if (pref != null) fullSurahPrefix = pref;
                String lg = intent.getStringExtra("lang");
                if (lg != null && !lg.isEmpty()) lang = lg;
                repeatSurah = intent.getBooleanExtra("repeatSurah", repeatSurah);
                String sm = intent.getStringExtra("sleepMode");
                if (sm != null) sleepMode = sm;
                sleepEndAt = intent.getLongExtra("sleepEndAt", 0L);
                updateNotificationAndMetadata();
                break;
            }
            case ACTION_STOP:
                stopAndNotifyJs("user");
                break;
        }
        return START_STICKY;
    }

    private String buildSurahTitle(int sNum) {
        int idx = Math.max(0, Math.min(113, sNum - 1));
        if ("fr".equals(lang)) return "Sourate " + SURAH_NAMES_LAT[idx];
        if ("en".equals(lang)) return "Surah " + SURAH_NAMES_LAT[idx];
        return "سورة " + SURAH_NAMES_AR[idx];
    }

    private String buildPrimaryUrlForSurah(int sNum) {
        String padded = String.format(java.util.Locale.US, "%03d", sNum);
        if (fullSurahPrefix != null && !fullSurahPrefix.isEmpty()) {
            return fullSurahPrefix + padded + ".mp3";
        }
        return "https://server8.mp3quran.net/afs/" + padded + ".mp3";
    }

    private String buildFallbackUrlForSurah(int sNum) {
        String padded = String.format(java.util.Locale.US, "%03d", sNum);
        return "https://server8.mp3quran.net/afs/" + padded + ".mp3";
    }

    private void acquireLocksAndSensors() {
        try {
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire(8 * 60 * 60 * 1000L);
        } catch (Exception ignored) {}
        try {
            if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
        } catch (Exception ignored) {}
        sawFaceUp = false;
        faceDownSinceMs = 0L;
        if (sensorManager != null && accelerometer != null) {
            try {
                sensorManager.unregisterListener(this);
                sensorManager.registerListener(this, accelerometer, SensorManager.SENSOR_DELAY_NORMAL);
            } catch (Exception ignored) {}
        }
    }

    private void releaseLocksAndSensors() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        try {
            if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        } catch (Exception ignored) {}
        if (sensorManager != null) {
            try { sensorManager.unregisterListener(this); } catch (Exception ignored) {}
        }
    }

    private void requestAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (focusRequest == null) {
                    AudioAttributes attrs = new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build();
                    focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                            .setAudioAttributes(attrs)
                            .setOnAudioFocusChangeListener(audioFocusListener, handler)
                            .setWillPauseWhenDucked(false)
                            .build();
                }
                audioManager.requestAudioFocus(focusRequest);
            } else {
                audioManager.requestAudioFocus(audioFocusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
            }
        } catch (Exception ignored) {}
    }

    private void abandonAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                audioManager.abandonAudioFocusRequest(focusRequest);
            } else {
                audioManager.abandonAudioFocus(audioFocusListener);
            }
        } catch (Exception ignored) {}
    }

    private boolean hasActiveInternet() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network net = cm.getActiveNetwork();
                if (net == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                if (caps == null) return false;
                return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            } else {
                NetworkInfo ni = cm.getActiveNetworkInfo();
                return ni != null && ni.isConnected();
            }
        } catch (Exception ignored) {
            return true;
        }
    }

    private void startSurahStream(String explicitPrimary, String explicitFallback, long resumePosMs) {
        handler.removeCallbacks(retryConnectRunnable);
        if (!hasActiveInternet()) {
            Log.w(TAG, "No internet connection before starting stream");
            stopAndNotifyJs("offline");
            return;
        }
        reconnectAttempts = 0;
        stalledTicks = 0;
        lastWatchdogPosMs = -1L;
        isPrepared = false;
        isPlaying = true;
        pausedByTransientFocus = false;
        pendingSeekMs = Math.max(0L, resumePosMs);
        lastKnownPosMs = pendingSeekMs;
        playbackStartedAtMs = SystemClock.elapsedRealtime();

        requestAudioFocus();
        acquireLocksAndSensors();
        savePersistedPlaybackState();

        String url = (explicitPrimary != null && !explicitPrimary.isEmpty())
                ? explicitPrimary
                : buildPrimaryUrlForSurah(currentSurah);
        final String fbUrl = (explicitFallback != null && !explicitFallback.isEmpty())
                ? explicitFallback
                : buildFallbackUrlForSurah(currentSurah);

        startForegroundCompat(buildNotification());
        updateNotificationAndMetadata();
        startTicker();
        broadcastStateToPlugin();

        playUrlInternal(url, fbUrl, pendingSeekMs);
    }

    private void scheduleStreamRecovery() {
        if (!isPlaying) return;
        handler.removeCallbacks(retryConnectRunnable);
        if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
            Log.w(TAG, "Max reconnect attempts reached on surah " + currentSurah);
            pausePlayback();
            return;
        }
        reconnectAttempts++;
        long delayMs = Math.min(3500L, reconnectAttempts * 900L);
        handler.postDelayed(retryConnectRunnable, delayMs);
    }

    private void playUrlInternal(final String url, final String fbUrl, final long seekToMs) {
        try {
            if (mediaPlayer != null) {
                try { mediaPlayer.stop(); } catch (Exception ignored) {}
                try { mediaPlayer.release(); } catch (Exception ignored) {}
                mediaPlayer = null;
            }
            isPrepared = false;
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setAudioAttributes(
                    new AudioAttributes.Builder()
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .build()
            );
            mediaPlayer.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
            java.util.Map<String, String> headers = new java.util.HashMap<>();
            headers.put("User-Agent", "Mozilla/5.0 (Linux; Android 14) MiqatApp/1.0");
            mediaPlayer.setDataSource(getApplicationContext(), android.net.Uri.parse(url), headers);
            mediaPlayer.setOnPreparedListener(mp -> {
                isPrepared = true;
                reconnectAttempts = 0;
                stalledTicks = 0;
                long dur = 0L;
                try { dur = Math.max(0, mp.getDuration()); } catch (Exception ignored) {}
                if (dur > 0) lastKnownDurationMs = dur;

                long targetSeek = Math.max(seekToMs, pendingSeekMs);
                if (targetSeek > 0 && (dur <= 0 || targetSeek < dur - 2500L)) {
                    try {
                        mp.seekTo((int) targetSeek);
                        lastKnownPosMs = targetSeek;
                    } catch (Exception ignored) {}
                }
                pendingSeekMs = 0L;

                if (isPlaying) {
                    mp.setVolume(1.0f, 1.0f);
                    mp.start();
                    playbackStartedAtMs = SystemClock.elapsedRealtime();
                }
                updateNotificationAndMetadata();
                broadcastStateToPlugin();
            });
            mediaPlayer.setOnCompletionListener(mp -> {
                long dur = lastKnownDurationMs;
                long pos = lastKnownPosMs;
                try {
                    int d = mp.getDuration();
                    if (d > 0) dur = d;
                    int p = mp.getCurrentPosition();
                    if (p > 0) pos = Math.max(pos, p);
                } catch (Exception ignored) {}

                // التحقق من أن السورة انتهت فعلاً وليس انقطاعاً مبكراً في الشبكة
                if (isPlaying && dur > 25000L && pos > 2000L && pos < dur - 4500L) {
                    Log.w(TAG, "Early EOF detected at " + pos + "/" + dur + "ms — resuming at exact spot");
                    lastKnownPosMs = pos;
                    scheduleStreamRecovery();
                    return;
                }
                handleSurahCompleted();
            });
            mediaPlayer.setOnErrorListener((mp, what, extra) -> {
                Log.w(TAG, "MediaPlayer error: " + what + "/" + extra + " url=" + url + " pos=" + lastKnownPosMs);
                if (!hasActiveInternet() || (!isPrepared && lastKnownPosMs == 0L && reconnectAttempts >= 1)) {
                    stopAndNotifyJs("offline");
                    return true;
                }
                if (isPlaying) {
                    scheduleStreamRecovery();
                }
                return true;
            });
            mediaPlayer.prepareAsync();
        } catch (Exception e) {
            Log.w(TAG, "playUrlInternal exception: " + e.getMessage());
            if (isPlaying) {
                scheduleStreamRecovery();
            }
        }
    }

    private void handleSurahCompleted() {
        lastKnownPosMs = 0L;
        lastKnownDurationMs = 0L;
        pendingSeekMs = 0L;
        reconnectAttempts = 0;

        if ("end_of_surah".equals(sleepMode)) {
            stopAndNotifyJs("timer");
            return;
        }
        if (repeatSurah) {
            startSurahStream(null, null, 0L);
            return;
        }
        playAdjacentSurah(1);
    }

    private void playAdjacentSurah(int delta) {
        int next = currentSurah + delta;
        if (next > 114) next = 1;
        if (next < 1) next = 114;
        currentSurah = next;
        lastKnownPosMs = 0L;
        lastKnownDurationMs = 0L;
        pendingSeekMs = 0L;
        startSurahStream(null, null, 0L);
    }

    private void pausePlayback() {
        pausedByTransientFocus = false;
        pausePlaybackInternal(true);
    }

    private void pausePlaybackInternal(boolean abandonFocus) {
        isPlaying = false;
        handler.removeCallbacks(retryConnectRunnable);
        if (mediaPlayer != null && isPrepared) {
            try {
                int p = mediaPlayer.getCurrentPosition();
                if (p > 0) lastKnownPosMs = p;
                if (mediaPlayer.isPlaying()) mediaPlayer.pause();
            } catch (Exception ignored) {}
        }
        if (abandonFocus) {
            abandonAudioFocus();
        }
        if (sensorManager != null) {
            try { sensorManager.unregisterListener(this); } catch (Exception ignored) {}
        }
        savePersistedPlaybackState();
        updateNotificationAndMetadata();
        broadcastStateToPlugin();
    }

    private void resumePlayback() {
        isPlaying = true;
        pausedByTransientFocus = false;
        playbackStartedAtMs = SystemClock.elapsedRealtime();
        requestAudioFocus();
        acquireLocksAndSensors();
        if (mediaPlayer != null && isPrepared) {
            try {
                mediaPlayer.setVolume(1.0f, 1.0f);
                mediaPlayer.start();
                savePersistedPlaybackState();
                startForegroundCompat(buildNotification());
                updateNotificationAndMetadata();
                startTicker();
                broadcastStateToPlugin();
                return;
            } catch (Exception ignored) {}
        }
        startSurahStream(null, null, lastKnownPosMs);
    }

    private void stopAndNotifyJs(String reason) {
        isPlaying = false;
        isPrepared = false;
        pausedByTransientFocus = false;
        tickerRunning = false;
        lastKnownPosMs = 0L;
        lastKnownDurationMs = 0L;
        pendingSeekMs = 0L;
        handler.removeCallbacks(progressTicker);
        handler.removeCallbacks(retryConnectRunnable);
        abandonAudioFocus();
        releaseLocksAndSensors();
        clearPersistedPlayingFlag();

        if (mediaPlayer != null) {
            try { mediaPlayer.stop(); } catch (Exception ignored) {}
            try { mediaPlayer.release(); } catch (Exception ignored) {}
            mediaPlayer = null;
        }
        if (mediaSession != null) {
            try {
                mediaSession.setPlaybackState(new PlaybackState.Builder()
                        .setState(PlaybackState.STATE_STOPPED, 0, 1.0f)
                        .build());
            } catch (Exception ignored) {}
        }
        MiqatQuranPlayerPlugin.notifyStopped(reason);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        stopSelf();
    }

    private void startTicker() {
        if (!tickerRunning) {
            tickerRunning = true;
            handler.removeCallbacks(progressTicker);
            handler.post(progressTicker);
        }
    }

    private void broadcastStateToPlugin() {
        long pos = lastKnownPosMs;
        long dur = lastKnownDurationMs;
        if (mediaPlayer != null && isPrepared) {
            try {
                int p = mediaPlayer.getCurrentPosition();
                int d = mediaPlayer.getDuration();
                if (p >= 0) pos = p;
                if (d > 0) dur = d;
            } catch (Exception ignored) {}
        }
        MiqatQuranPlayerPlugin.notifyUpdate(isPlaying, currentSurah, pos, dur);
    }

    private void updateMediaSessionState() {
        if (mediaSession == null) return;
        long pos = lastKnownPosMs;
        if (mediaPlayer != null && isPrepared) {
            try {
                int p = mediaPlayer.getCurrentPosition();
                if (p >= 0) pos = p;
            } catch (Exception ignored) {}
        }
        int state = isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_STOP
                | PlaybackState.ACTION_SEEK_TO;
        PlaybackState pb = new PlaybackState.Builder()
                .setActions(actions)
                .setState(state, pos, 1.0f, SystemClock.elapsedRealtime())
                .build();
        mediaSession.setPlaybackState(pb);
    }

    private Bitmap cachedAppArt = null;

    private Bitmap getAppArtworkBitmap() {
        if (cachedAppArt != null && !cachedAppArt.isRecycled()) {
            return cachedAppArt;
        }
        // 1. الأولوية القصوى: مورد صورة الإشعارات المدمج أثناء البناء (miqat_media_art.png)
        try {
            int artId = getResources().getIdentifier("miqat_media_art", "drawable", getPackageName());
            if (artId != 0) {
                Bitmap bmp = BitmapFactory.decodeResource(getResources(), artId);
                if (bmp != null) {
                    cachedAppArt = Bitmap.createScaledBitmap(bmp, 256, 256, true);
                    return cachedAppArt;
                }
            }
        } catch (Exception ignored) {}
        // 2. احتياطي من مجلد أصول الويب public/icon-512.png
        try {
            java.io.InputStream is = getAssets().open("public/icon-512.png");
            Bitmap bmp = BitmapFactory.decodeStream(is);
            is.close();
            if (bmp != null) {
                cachedAppArt = Bitmap.createScaledBitmap(bmp, 256, 256, true);
                return cachedAppArt;
            }
        } catch (Exception ignored) {}
        // 3. احتياطي من أيقونة التطبيق المثبتة
        try {
            Drawable d = getPackageManager().getApplicationIcon(getApplicationInfo());
            if (d != null) {
                int size = 256;
                Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(bmp);
                d.setBounds(0, 0, size, size);
                d.draw(canvas);
                cachedAppArt = bmp;
                return cachedAppArt;
            }
        } catch (Exception ignored) {}
        return cachedAppArt;
    }

    private void updateNotificationAndMetadata() {
        String title = buildSurahTitle(currentSurah);
        long dur = lastKnownDurationMs;
        if (mediaPlayer != null && isPrepared) {
            try {
                int d = mediaPlayer.getDuration();
                if (d > 0) dur = d;
            } catch (Exception ignored) {}
        }
        if (mediaSession != null) {
            Bitmap art = getAppArtworkBitmap();
            MediaMetadata.Builder mb = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, reciterName)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, "ميقات - القرآن الكريم");
            if (dur > 0) mb.putLong(MediaMetadata.METADATA_KEY_DURATION, dur);
            if (art != null) {
                mb.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
                mb.putBitmap(MediaMetadata.METADATA_KEY_ART, art);
                mb.putBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON, art);
            }
            mediaSession.setMetadata(mb.build());
            updateMediaSessionState();
        }
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(NOTIF_ID, buildNotification());
        }
    }

    private Notification buildNotification() {
        String title = buildSurahTitle(currentSurah);
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
                this, 8210, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        PendingIntent prevPi = serviceActionPi(ACTION_PREV, 8211);
        PendingIntent togglePi = serviceActionPi(ACTION_TOGGLE, 8212);
        PendingIntent nextPi = serviceActionPi(ACTION_NEXT, 8213);
        PendingIntent stopPi = serviceActionPi(ACTION_STOP, 8214);

        int toggleIcon = isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play;
        String toggleTitle = isPlaying ? "إيقاف مؤقت" : "تشغيل";
        Bitmap largeIcon = getAppArtworkBitmap();

        Notification.MediaStyle mediaStyle = new Notification.MediaStyle()
                .setMediaSession(mediaSession.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2);

        Notification.Builder nb = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        nb.setSmallIcon(R.drawable.ic_stat_miqat)
          .setLargeIcon(largeIcon)
          .setContentTitle(title)
          .setContentText(reciterName)
          .setSubText("ميقات • القرآن الكريم")
          .setContentIntent(contentPi)
          .setDeleteIntent(stopPi)
          .setOngoing(false)
          .setOnlyAlertOnce(true)
          .setVisibility(Notification.VISIBILITY_PUBLIC)
          .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "السابقة", prevPi).build())
          .addAction(new Notification.Action.Builder(toggleIcon, toggleTitle, togglePi).build())
          .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "التالية", nextPi).build())
          .addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "إيقاف", stopPi).build())
          .setStyle(mediaStyle);

        return nb.build();
    }

    private PendingIntent serviceActionPi(String action, int reqCode) {
        Intent i = new Intent(this, MiqatQuranPlayerService.class);
        i.setAction(action);
        return PendingIntent.getService(
                this, reqCode, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void startForegroundCompat(Notification notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIF_ID, notification);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        "تلاوة القرآن الكريم — ميقات",
                        NotificationManager.IMPORTANCE_LOW
                );
                ch.setDescription("قارئ القرآن الكريم في الخلفية وإشعارات التحكم");
                ch.setShowBadge(false);
                ch.setSound(null, null);
                nm.createNotificationChannel(ch);
            }
        }
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!isPlaying || event == null || event.values == null || event.values.length < 3) return;
        long now = SystemClock.elapsedRealtime();
        if (now - playbackStartedAtMs < 2500L) return;

        float x = event.values[0];
        float y = event.values[1];
        float z = event.values[2];

        if (z > 3.5f) {
            sawFaceUp = true;
            faceDownSinceMs = 0L;
        } else if (sawFaceUp && z < -8.3f && Math.abs(x) < 3.2f && Math.abs(y) < 3.2f) {
            if (faceDownSinceMs == 0L) {
                faceDownSinceMs = now;
            } else if (now - faceDownSinceMs >= 1300L) {
                sawFaceUp = false;
                faceDownSinceMs = 0L;
                stopAndNotifyJs("flip");
            }
        } else {
            faceDownSinceMs = 0L;
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    @Override
    public void onDestroy() {
        tickerRunning = false;
        handler.removeCallbacks(progressTicker);
        handler.removeCallbacks(retryConnectRunnable);
        abandonAudioFocus();
        releaseLocksAndSensors();
        if (mediaPlayer != null) {
            try { mediaPlayer.release(); } catch (Exception ignored) {}
            mediaPlayer = null;
        }
        if (mediaSession != null) {
            try { mediaSession.release(); } catch (Exception ignored) {}
            mediaSession = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
`,
  "utf8"
);

fs.writeFileSync(
  path.join(JAVA_PKG_DIR, "MiqatQuranPlayerPlugin.java"),
  `package com.miqat.app;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MiqatQuranPlayer")
public class MiqatQuranPlayerPlugin extends Plugin {
    private static MiqatQuranPlayerPlugin activeInstance;

    @Override
    public void load() {
        activeInstance = this;
    }

    public static void notifyUpdate(boolean isPlaying, int surahNum, long positionMs, long durationMs) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("isPlaying", isPlaying);
        data.put("surahNum", surahNum);
        data.put("positionMs", positionMs);
        data.put("durationMs", durationMs);
        activeInstance.notifyListeners("onPlaybackUpdate", data);
    }

    public static void notifyStopped(String reason) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("reason", reason != null ? reason : "user");
        activeInstance.notifyListeners("onPlaybackStopped", data);
    }

    private void dispatchToService(Intent intent) {
        Context ctx = getContext();
        if (ctx == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ctx.startForegroundService(intent);
        } else {
            ctx.startService(intent);
        }
    }

    @PluginMethod
    public void playSurah(PluginCall call) {
        Intent i = new Intent(getContext(), MiqatQuranPlayerService.class);
        i.setAction(MiqatQuranPlayerService.ACTION_PLAY_SURAH);
        i.putExtra("surahNum", call.getInt("surahNum", 1));
        i.putExtra("reciterName", call.getString("reciterName", ""));
        i.putExtra("reciterId", call.getString("reciterId", "ar.alafasy"));
        i.putExtra("fullSurahPrefix", call.getString("fullSurahPrefix", ""));
        i.putExtra("primaryUrl", call.getString("primaryUrl", ""));
        i.putExtra("fallbackUrl", call.getString("fallbackUrl", ""));
        i.putExtra("repeatSurah", call.getBoolean("repeatSurah", false));
        i.putExtra("sleepMode", call.getString("sleepMode", "off"));
        Long endAt = call.getLong("sleepEndAt", 0L);
        i.putExtra("sleepEndAt", endAt != null ? endAt : 0L);
        i.putExtra("lang", call.getString("lang", "ar"));
        dispatchToService(i);
        call.resolve();
    }

    @PluginMethod
    public void pause(PluginCall call) {
        Intent i = new Intent(getContext(), MiqatQuranPlayerService.class);
        i.setAction(MiqatQuranPlayerService.ACTION_PAUSE);
        getContext().startService(i);
        call.resolve();
    }

    @PluginMethod
    public void resume(PluginCall call) {
        Intent i = new Intent(getContext(), MiqatQuranPlayerService.class);
        i.setAction(MiqatQuranPlayerService.ACTION_RESUME);
        dispatchToService(i);
        call.resolve();
    }

    @PluginMethod
    public void nextSurah(PluginCall call) {
        Intent i = new Intent(getContext(), MiqatQuranPlayerService.class);
        i.setAction(MiqatQuranPlayerService.ACTION_NEXT);
        dispatchToService(i);
        call.resolve();
    }

    @PluginMethod
    public void prevSurah(PluginCall call) {
        Intent i = new Intent(getContext(), MiqatQuranPlayerService.class);
        i.setAction(MiqatQuranPlayerService.ACTION_PREV);
        dispatchToService(i);
        call.resolve();
    }

    @PluginMethod
    public void requestBatteryOptimizationExemption(PluginCall call) {
        try {
            Context ctx = getContext();
            if (ctx != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
                String pkg = ctx.getPackageName();
                if (pm != null && !pm.isIgnoringBatteryOptimizations(pkg)) {
                    Intent intent = new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(android.net.Uri.parse("package:" + pkg));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(intent);
                }
            }
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void seekRatio(PluginCall call) {
        Double r = call.getDouble("ratio", 0.0);
        Intent i = new Intent(getContext(), MiqatQuranPlayerService.class);
        i.setAction(MiqatQuranPlayerService.ACTION_SEEK_RATIO);
        i.putExtra("ratio", r != null ? r : 0.0);
        getContext().startService(i);
        call.resolve();
    }

    @PluginMethod
    public void updateOptions(PluginCall call) {
        Intent i = new Intent(getContext(), MiqatQuranPlayerService.class);
        i.setAction(MiqatQuranPlayerService.ACTION_UPDATE_OPTS);
        i.putExtra("reciterName", call.getString("reciterName", ""));
        i.putExtra("reciterId", call.getString("reciterId", "ar.alafasy"));
        i.putExtra("fullSurahPrefix", call.getString("fullSurahPrefix", ""));
        i.putExtra("repeatSurah", call.getBoolean("repeatSurah", false));
        i.putExtra("sleepMode", call.getString("sleepMode", "off"));
        Long endAt = call.getLong("sleepEndAt", 0L);
        i.putExtra("sleepEndAt", endAt != null ? endAt : 0L);
        i.putExtra("lang", call.getString("lang", "ar"));
        getContext().startService(i);
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent i = new Intent(getContext(), MiqatQuranPlayerService.class);
        i.setAction(MiqatQuranPlayerService.ACTION_STOP);
        getContext().startService(i);
        call.resolve();
    }
}
`,
  "utf8"
);

// ---------- 3) تسجيل الإضافات الثلاث + زر العودة الأصلي في MainActivity.java ----------
console.log("==> [3/6] تجهيز MainActivity.java بالإضافات وزر العودة الأصلي...");
const hasLegacyNative = fs.existsSync(path.join(JAVA_PKG_DIR, "MiqatNativePlugin.java"));
const mainActivityCode = `package com.miqat.app;

import android.app.NotificationManager;
import android.content.Context;
import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onResume() {
        super.onResume();
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                for (int id = 7100; id <= 7115; id++) {
                    nm.cancel(id);
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        ${hasLegacyNative ? "registerPlugin(MiqatNativePlugin.class);" : ""}
        registerPlugin(MiqatAudioPlugin.class);
        registerPlugin(MiqatLocationPlugin.class);
        registerPlugin(MiqatQuranPlayerPlugin.class);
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
  xml = xml.replace(/\s*<uses-permission[^>]*READ_MEDIA_AUDIO[^>]*\/>/g, "");
  xml = xml.replace(/\s*<uses-permission[^>]*READ_EXTERNAL_STORAGE[^>]*\/>/g, "");
  const perms = [
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />'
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
        <service
            android:name=".MiqatQuranPlayerService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />
`;
  if (!xml.includes("WidgetHorizontalBlueProvider")) {
    xml = xml.replace("</application>", `${widgetsBlock}\n    </application>`);
  }
  fs.writeFileSync(MANIFEST, xml, "utf8");
}

// ---------- 4b) تجهيز توقيع Google Play (AAB) ورقم الإصدار ورفع targetSdk إلى 35 ----------
console.log("==> [4b/6] تجهيز build.gradle لتوقيع Google Play ورقم الإصدار و API 35...");
const appGradlePath = path.resolve("android/app/build.gradle");
const varsGradlePath = path.resolve("android/variables.gradle");
const gradlePropsPath = path.resolve("android/gradle.properties");

if (fs.existsSync(varsGradlePath)) {
  let vars = fs.readFileSync(varsGradlePath, "utf8");
  vars = vars.replace(/compileSdkVersion\s*=\s*\d+/, "compileSdkVersion = 35");
  vars = vars.replace(/targetSdkVersion\s*=\s*\d+/, "targetSdkVersion = 35");
  fs.writeFileSync(varsGradlePath, vars, "utf8");
}
if (fs.existsSync(gradlePropsPath)) {
  let gp = fs.readFileSync(gradlePropsPath, "utf8");
  if (!gp.includes("android.suppressUnsupportedCompileSdk")) {
    gp += "\nandroid.suppressUnsupportedCompileSdk=35\n";
    fs.writeFileSync(gradlePropsPath, gp, "utf8");
  }
}

if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, "utf8");
  const vCode = parseInt(process.env.MIQAT_VERSION_CODE || "1", 10) || 1;
  const vName = String(process.env.MIQAT_VERSION_NAME || "1.0.0").replace(/"/g, "");

  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${vCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${vName}"`);

  if (!gradle.includes("keystoreProperties")) {
    const propsLoader = `def keystorePropertiesFile = rootProject.file("keystore.properties")\ndef keystoreProperties = new Properties()\nif (keystorePropertiesFile.exists()) {\n    keystorePropertiesFile.withInputStream { keystoreProperties.load(it) }\n}\n\n`;
    gradle = propsLoader + gradle;
  }

  if (!gradle.includes("signingConfigs")) {
    const signingBlock = `    signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }
    }
    buildTypes {`;
    gradle = gradle.replace(/[ \t]*buildTypes\s*\{/, signingBlock);
  }

  if (!gradle.includes("signingConfig signingConfigs.release")) {
    gradle = gradle.replace(
      /release\s*\{/,
      `release {\n            if (keystorePropertiesFile.exists()) {\n                signingConfig signingConfigs.release\n            }`
    );
  }

  fs.writeFileSync(appGradlePath, gradle, "utf8");
  console.log(`✔ تم ضبط build.gradle (versionCode=${vCode}, versionName=${vName}, targetSdk=35).`);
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
    // 6) تعديل مواقيت الصلاة بالدقائق (-30 إلى +30) + ملاحظة الأذان + إظهار خانة التسبيح كاملة
    // =========================================================================
  function initPrayerOffsetsFeature() {
      if (window.__MIQAT_OFFSETS_READY__) return;
      window.__MIQAT_OFFSETS_READY__ = true;

      const OFFSET_KEY = "miqat_prayer_offsets_v2";
      const MIN_OFFSET = -30;
      const MAX_OFFSET = 30;
      const PRAYER_KEYS = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"];
      const ADHAN_NOTE_AR = "ملاحظة: يُنصح بتجنب ضبط صوت الأذان الكامل كتنبيه للصلاة، لاحتمال صدوره سهواً أو نسياناً داخل دورة المياه أو في موضع غير لائق؛ ويُستحسن الاكتفاء برنة تنبيه خاصة بالاذان.";
      const ADHAN_NOTE_FR = "Remarque : il est conseillé d'éviter de régler l'adhan complet comme alarme de prière, par risque de déclenchement par oubli ou inattention dans des toilettes ou un lieu inapproprié ; privilégiez une sonnerie dédiée.";
      const ADHAN_NOTE_EN = "Note: It is advisable to avoid setting the full adhan as a prayer alarm in case it plays inadvertently or by forgetfulness inside a restroom or inappropriate place; a dedicated alert tone is preferable.";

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
            dlgNo: "Retour",
            adhanNote: ADHAN_NOTE_FR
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
            dlgNo: "Back",
            adhanNote: ADHAN_NOTE_EN
          };
        }
        return {
          edit: "تعديل مواقيت الصلاة",
          save: "حفظ التعديلات",
          cancel: "إلغاء التعديلات",
          dlgTitle: "تأكيد إلغاء التعديلات",
          dlgDesc: "هل تريد إلغاء جميع تعديلات الدقائق وإرجاع مواقيت الصلاة إلى أصلها؟",
          dlgYes: "إلغاء التعديلات",
          dlgNo: "تراجع",
          adhanNote: ADHAN_NOTE_AR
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
          ".reader-top-bar { padding-top: calc(10px + env(safe-area-inset-top, 0px)) !important; }",
          ".settings-drawer { padding-top: calc(18px + env(safe-area-inset-top, 0px)) !important; }",
          ".mq-adhan-note-card { margin-top: 4px; padding: 10px 12px; border-radius: 13px; background: var(--card); border: 1px solid var(--bdr); color: var(--mut); font-size: 0.75rem; line-height: 1.65; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }",
          "#pageAdhkar, .adhkar-page, [id*='pageAdhkar' i] { overflow-y: auto !important; -webkit-overflow-scrolling: touch; padding-bottom: calc(116px + env(safe-area-inset-bottom, 0px)) !important; }",
          "[id*='tasbih' i], .tasbih-box, .tasbih-bar, .tasbih-footer { scroll-margin-bottom: 110px; margin-bottom: 18px; }",
          ".mq-offset-bar { margin-top: 10px; display: flex; align-items: center; gap: 8px; width: 100%; }",
          ".mq-offset-btn { flex: 1; min-width: 0; border-radius: 13px; padding: 9.5px 12px; font-size: 0.82rem; font-weight: 800; cursor: pointer; border: 1px solid var(--bdr); background: var(--select-bg, var(--card)); color: var(--txt); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); transition: transform 0.14s ease, background 0.16s ease; white-space: nowrap; }",
          ".mq-offset-btn:active { transform: scale(0.97); }",
          ".mq-offset-btn.save { background: rgba(16, 185, 129, 0.24); border-color: rgba(16, 185, 129, 0.65); color: #ecfdf5; }",
          "body.theme-blue .mq-offset-btn.save { background: rgba(15, 138, 95, 0.14); border-color: #0f8a5f; color: #0f5132; }",
          ".mq-offset-btn.cancel { background: rgba(15, 23, 42, 0.78); border-color: rgba(248, 113, 113, 0.55); color: #fecaca; }",
          "body.theme-blue .mq-offset-btn.cancel { background: rgba(220, 38, 38, 0.10); border-color: rgba(220, 38, 38, 0.45); color: #b91c1c; }",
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

      function ensureAdhanNoteCard(barEl) {
        const existingNativeNote = document.getElementById("adhanNoteBox");
        const staleRuntimeNote = document.getElementById("mqAdhanAdviceNote");
        if (existingNativeNote) {
          if (staleRuntimeNote) staleRuntimeNote.remove();
          return;
        }
        const txt = getOffsetLabels();
        let noteEl = staleRuntimeNote;
        if (!noteEl) {
          const anchor = barEl || document.getElementById("prayersStack");
          if (!anchor || !anchor.parentNode) return;
          noteEl = document.createElement("div");
          noteEl.id = "mqAdhanAdviceNote";
          noteEl.className = "mq-adhan-note-card";
          anchor.insertAdjacentElement("afterend", noteEl);
        }
        noteEl.textContent = txt.adhanNote;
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
        ensureAdhanNoteCard(bar);
        if (typeof window.updateScrollHintVisibility === "function") {
          requestAnimationFrame(window.updateScrollHintVisibility);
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

  let activeSupportEmail = "__MIQAT_SUPPORT_EMAIL__";
  let activePrivacyUrl = "__MIQAT_PRIVACY_URL__";

  function setAdBannerVisible(show) {
    const wrap = document.querySelector(".meteor-ad-wrap");
    if (wrap) {
      wrap.style.display = show ? "" : "none";
    }
    if (document.body) {
      document.body.classList.toggle("mq-ads-shown", Boolean(show));
    }
  }

  function initSafeAdBannerControl() {
    setAdBannerVisible(false);
    if (typeof adRotateTimer !== "undefined" && adRotateTimer) {
      clearInterval(adRotateTimer);
      adRotateTimer = null;
    }
    if (typeof activeAdsList !== "undefined" && Array.isArray(activeAdsList)) {
      activeAdsList = [];
    }

    window.fetchRemoteAds = async function () {
      try {
        if (typeof REMOTE_ADS_URL !== "string" || !REMOTE_ADS_URL) {
          setAdBannerVisible(false);
          return;
        }
        const sep = REMOTE_ADS_URL.includes("?") ? "&" : "?";
        const res = await fetch(REMOTE_ADS_URL + sep + "t=" + Date.now(), { cache: "no-store" });
        if (!res.ok) {
          setAdBannerVisible(false);
          return;
        }
        const data = await res.json();
        if (!data || typeof data !== "object") {
          setAdBannerVisible(false);
          return;
        }

        const policy = {};
        if (Array.isArray(data.disabledReciters)) {
          policy.disabledReciters = data.disabledReciters;
          applyDisabledRecitersList(data.disabledReciters);
        }
        if (Array.isArray(data.disabledAdhans)) {
          policy.disabledAdhans = data.disabledAdhans;
          applyDisabledAdhansList(data.disabledAdhans);
        }
        if (typeof data.contactEmail === "string" && data.contactEmail.includes("@")) {
          policy.contactEmail = data.contactEmail.trim();
          activeSupportEmail = policy.contactEmail;
        }
        if (typeof data.privacyPolicyUrl === "string" && data.privacyPolicyUrl.indexOf("http") === 0) {
          policy.privacyPolicyUrl = data.privacyPolicyUrl.trim();
          activePrivacyUrl = policy.privacyPolicyUrl;
        }
        if (Object.keys(policy).length) {
          try { localStorage.setItem("miqat_remote_audio_policy_v1", JSON.stringify(policy)); } catch (_) {}
          renderAudioCreditsSection();
        }

        if (data.adsEnabled !== true) {
          setAdBannerVisible(false);
          if (typeof adRotateTimer !== "undefined" && adRotateTimer) {
            clearInterval(adRotateTimer);
            adRotateTimer = null;
          }
          return;
        }

        const rawArr = Array.isArray(data.ads) ? data.ads : [];
        const validAds = rawArr.filter((item) => {
          if (!item || item.active === false) return false;
          const hasText = Boolean(item.ar || item.fr || item.en);
          const urlStr = String(item.url || "");
          const isDummy = urlStr.indexOf("213000000000") !== -1;
          return hasText && !isDummy;
        });

        if (validAds.length) {
          activeAdsList = validAds;
          adIndex = 0;
          if (typeof data.intervalSec === "number" && data.intervalSec >= 3) {
            adRotateIntervalMs = Math.round(data.intervalSec * 1000);
          }
          setAdBannerVisible(true);
          if (typeof renderCurrentAdBanner === "function") renderCurrentAdBanner();
          if (typeof startAdAutoRotate === "function") startAdAutoRotate();
        } else {
          setAdBannerVisible(false);
        }
      } catch (_) {
        setAdBannerVisible(false);
      }
    };

    window.fetchRemoteAds();
  }
  const EXTRA_RECITERS = [
    { id: "ar.abdurrahmaansudais", provider: "islamic", bitrate: 192, surahId: "ar.abdurrahmaansudais", fullSurahPrefix: "https://server11.mp3quran.net/sds/", ar: "عبد الرحمن السديس", fr: "Abdurrahmaan As-Sudais", en: "Abdurrahmaan As-Sudais" },
    { id: "ar.saoodshuraym",       provider: "islamic", bitrate: 64,  surahId: "ar.saoodshuraym",       fullSurahPrefix: "https://server7.mp3quran.net/shur/", ar: "سعود الشريم", fr: "Saood Ash-Shuraym", en: "Saood Ash-Shuraym" },
    { id: "ar.hudhaify",           provider: "islamic", bitrate: 128, surahId: "ar.hudhaify",           fullSurahPrefix: "https://server9.mp3quran.net/hthfi/", ar: "علي بن عبد الرحمن الحذيفي", fr: "Ali Al-Hudhaify", en: "Ali Al-Hudhaify" },
    { id: "ar.ahmedajamy",         provider: "islamic", bitrate: 128, surahId: "ar.ahmedajamy",         fullSurahPrefix: "https://server10.mp3quran.net/ajm/", ar: "أحمد بن علي العجمي", fr: "Ahmed Al-Ajamy", en: "Ahmed Al-Ajamy" },
    { id: "ar.abdullahbasfar",     provider: "islamic", bitrate: 192, surahId: "ar.abdullahbasfar",     fullSurahPrefix: "https://server6.mp3quran.net/bsfr/", ar: "عبد الله بصفر", fr: "Abdullah Basfar", en: "Abdullah Basfar" },
    { id: "ar.muhammadayyoub",     provider: "islamic", bitrate: 128, surahId: "ar.muhammadayyoub",     fullSurahPrefix: "https://server8.mp3quran.net/ayyub/", ar: "محمد أيوب", fr: "Muhammad Ayyoub", en: "Muhammad Ayyoub" },
    { id: "ar.muhammadjibreel",    provider: "islamic", bitrate: 128, surahId: "ar.muhammadjibreel",    fullSurahPrefix: "https://server8.mp3quran.net/jbrl/", ar: "محمد جبريل", fr: "Muhammad Jibreel", en: "Muhammad Jibreel" },
    { id: "ar.husarymujawwad",     provider: "islamic", bitrate: 128, surahId: "ar.husarymujawwad",     fullSurahPrefix: "https://server13.mp3quran.net/husr/Almusshaf-Al-Mojawwad/", ar: "محمود خليل الحصري (مجود)", fr: "Al-Husary (Mujawwad)", en: "Al-Husary (Mujawwad)" },
    { id: "ar.abdulsamad",         provider: "islamic", bitrate: 64,  surahId: "ar.abdulsamad",         fullSurahPrefix: "https://server7.mp3quran.net/basit/Almusshaf-Al-Mojawwad/", ar: "عبد الباسط عبد الصمد (مجود)", fr: "Abdul Basit (Mujawwad)", en: "Abdul Basit (Mujawwad)" }
  ];

  function applyDisabledAdhansList(disabledIds) {
    if (typeof SOUND_CATALOG === "undefined" || !Array.isArray(SOUND_CATALOG)) return;
    const blocked = new Set(Array.isArray(disabledIds) ? disabledIds.map((x) => String(x || "").trim()) : []);
    if (!blocked.size) return;
    for (let i = SOUND_CATALOG.length - 1; i >= 0; i--) {
      if (SOUND_CATALOG[i].type === "preset" && blocked.has(SOUND_CATALOG[i].id)) {
        SOUND_CATALOG.splice(i, 1);
      }
    }
    const fallbackPreset = SOUND_CATALOG.find((x) => x.type === "preset");
    const fallbackId = fallbackPreset ? fallbackPreset.id : "silent_mode";
    if (typeof prayerSoundMap !== "undefined" && prayerSoundMap) {
      Object.keys(prayerSoundMap).forEach((k) => {
        if (blocked.has(prayerSoundMap[k])) prayerSoundMap[k] = fallbackId;
      });
    }
    if (typeof renderSoundOptionsList === "function") renderSoundOptionsList();
  }

  function applyDisabledRecitersList(disabledIds) {
    if (typeof RECITERS === "undefined" || !Array.isArray(RECITERS)) return;
    const blocked = new Set(Array.isArray(disabledIds) ? disabledIds.map((x) => String(x || "").trim()) : []);
    if (blocked.size) {
      for (let i = RECITERS.length - 1; i >= 0; i--) {
        if (blocked.has(RECITERS[i].id) && RECITERS.length > 1) {
          RECITERS.splice(i, 1);
        }
      }
      if (typeof quranReciter !== "undefined" && !RECITERS.some((r) => r.id === quranReciter) && RECITERS.length) {
        quranReciter = RECITERS[0].id;
        if (typeof persistState === "function") persistState();
      }
    }
    if (typeof populateRecitersSelect === "function") populateRecitersSelect();
  }

  function initQuranRecitersAndNoDownload() {
    const dlLink = document.getElementById("qDownloadMp3Link");
    if (dlLink) dlLink.remove();
    window.updateMp3DownloadLink = function () {
      const el = document.getElementById("qDownloadMp3Link");
      if (el) el.remove();
    };

    if (typeof RECITERS !== "undefined" && Array.isArray(RECITERS)) {
      EXTRA_RECITERS.forEach((rec) => {
        if (!RECITERS.some((r) => r.id === rec.id)) {
          RECITERS.push(rec);
        }
      });
    }

    try {
      const cachedPolicy = JSON.parse(localStorage.getItem("miqat_remote_audio_policy_v1") || "null");
      if (cachedPolicy && typeof cachedPolicy === "object") {
        if (cachedPolicy.contactEmail) activeSupportEmail = String(cachedPolicy.contactEmail).trim();
        if (cachedPolicy.privacyPolicyUrl) activePrivacyUrl = String(cachedPolicy.privacyPolicyUrl).trim();
        if (Array.isArray(cachedPolicy.disabledReciters)) {
          applyDisabledRecitersList(cachedPolicy.disabledReciters);
        }
      }
    } catch (_) {}

    if (typeof populateRecitersSelect === "function") populateRecitersSelect();

    try {
      if (typeof REMOTE_ADS_URL === "string" && REMOTE_ADS_URL) {
        const sep = REMOTE_ADS_URL.includes("?") ? "&" : "?";
        fetch(REMOTE_ADS_URL + sep + "policy=" + Date.now(), { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (!data || typeof data !== "object") return;
            const policy = {};
            if (Array.isArray(data.disabledReciters)) {
              policy.disabledReciters = data.disabledReciters;
              applyDisabledRecitersList(data.disabledReciters);
            }
            if (typeof data.contactEmail === "string" && data.contactEmail.includes("@")) {
              policy.contactEmail = data.contactEmail.trim();
              activeSupportEmail = policy.contactEmail;
              renderAudioCreditsSection();
            }
            if (Object.keys(policy).length) {
              try { localStorage.setItem("miqat_remote_audio_policy_v1", JSON.stringify(policy)); } catch (_) {}
            }
          })
          .catch(() => {});
      }
    } catch (_) {}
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
      ? "Licences et droits d'auteur (DMCA)"
      : (l === "en" ? "Licenses & Copyright (DMCA)" : "التراخيص وحقوق النشر (DMCA)");
    const intro = l === "fr"
      ? "Adhans sous licences libres (CC0 / CC BY) :"
      : (l === "en"
          ? "Open-license Adhans (CC0 / CC BY):"
          : "أصوات الأذان برخص مفتوحة ومجانية (CC0 / CC BY):");
    const streamNote = l === "fr"
      ? "Les récitations coraniques sont diffusées en streaming uniquement (sans téléchargement) via AlQuran Cloud / Islamic Network et EveryAyah."
      : (l === "en"
          ? "Quran recitations are streamed online only (no MP3 downloads) via AlQuran Cloud / Islamic Network & EveryAyah."
          : "التلاوات القرآنية تُبَث مباشرة عبر الإنترنت فقط (دون تحميل) من خوادم AlQuran Cloud / Islamic Network وEveryAyah.");
    const dmcaNote = l === "fr"
      ? "Vous êtes titulaire de droits sur une récitation ou un adhan et souhaitez son retrait ? Contactez-nous pour une suppression sous 24h :"
      : (l === "en"
          ? "Are you a rights holder requesting removal of a recitation or adhan? Contact us for removal within 24 hours:"
          : "إذا كنت صاحب حق في أي تلاوة أو أذان وترغب في حذفه من التطبيق، يرجى التواصل معنا وسيتم الحذف خلال 24 ساعة:");
    const btnLbl = l === "fr"
      ? "✉️ Demander un retrait / Contacter le support"
      : (l === "en" ? "✉️ Request Removal / Contact Support" : "✉️ تواصل معنا لطلب حذف تلاوة أو أذان");
    const mailHref = "mailto:" + activeSupportEmail + "?subject=" + encodeURIComponent("Miqat App - Copyright / Removal Request");

    sec.innerHTML =
      '<span class="drawer-lbl">' + title + '</span>' +
      '<div style="font-size:0.72rem;line-height:1.65;color:var(--mut);background:rgba(255,255,255,0.04);border:1px solid var(--bdr);border-radius:10px;padding:8px 10px">' +
        '<div style="margin-bottom:4px">' + intro + '</div>' +
        '__MIQAT_BUNDLED_ADHAN_CREDITS__' +
        '<div style="margin-top:5px;opacity:0.9">• Quran Uthmani Text (AlQuran Cloud) &amp; Amiri Quran Font (SIL OFL 1.1)</div>' +
        '<div style="margin-top:5px;opacity:0.9">• ' + streamNote + '</div>' +
        '<div style="margin-top:8px;padding-top:7px;border-top:1px solid var(--bdr);color:var(--txt)">' + dmcaNote + '</div>' +
        '<a href="' + mailHref + '" style="display:block;margin-top:7px;padding:8px 10px;border-radius:9px;text-align:center;text-decoration:none;font-weight:700;font-size:0.74rem;background:rgba(16,185,129,0.2);border:1px solid rgba(110,231,183,0.45);color:#ecfdf5">' +
          btnLbl + '<div style="font-size:0.68rem;font-weight:400;opacity:0.9;margin-top:2px;direction:ltr">' + activeSupportEmail + '</div>' +
        '</a>' +
        '<a href="' + activePrivacyUrl + '" target="_blank" rel="noopener noreferrer" style="display:block;margin-top:6px;padding:7px 10px;border-radius:9px;text-align:center;text-decoration:none;font-weight:600;font-size:0.73rem;background:rgba(255,255,255,0.06);border:1px solid var(--bdr);color:var(--txt)">' +
          (l === "fr" ? "🔒 Politique de confidentialité" : (l === "en" ? "🔒 Privacy Policy" : "🔒 سياسة الخصوصية")) +
        '</a>' +
      '</div>';
  }

  function initQuranEnhancementsAndBookmark() {
    if (window.__MIQAT_QURAN_BM_READY__) return;
    window.__MIQAT_QURAN_BM_READY__ = true;

    const BM_KEY = "miqat_stop_bookmark_v1";
    const HQ_MIGRATION_KEY = "miqat_hq_reciter_migrated_v1";
    let prevQuranTabBeforeFavs = "surahs";
    let toastTimer = null;

    function getBmStrings() {
      const l = (typeof lang !== "undefined" && lang) ? lang : "ar";
      if (l === "fr") {
        return {
          cardLbl: "Signet d'arrêt de lecture",
          goBtn: "Aller au verset",
          ayahWord: "Verset",
          surahWord: "Sourate",
          savedToast: "Signet d'arrêt enregistré : ",
          removedToast: "Signet d'arrêt supprimé",
          favAddedToast: "Ajouté aux favoris : ",
          favRemovedToast: "Retiré des favoris",
          emptyToast: "Appuyez sur le signet à côté d'un verset pour marquer votre arrêt",
          ariaMark: "Marquer l'arrêt de lecture",
          ariaFav: "Ajouter aux favoris",
          qsQuickTitle: "Raccourcis du Coran",
          qsFavLbl: "Favoris",
          qsBmLbl: "Signet d'arrêt",
          qsResumeLbl: "Dernière lecture",
          qsNoneLbl: "Non défini",
          noFavsCompact: "Aucun verset favori pour le moment. Appuyez sur ★ sous le signet d'un verset pour l'ajouter."
        };
      }
      if (l === "en") {
        return {
          cardLbl: "Reading Stop Bookmark",
          goBtn: "Go to Ayah",
          ayahWord: "Ayah",
          surahWord: "Surah",
          savedToast: "Reading stop saved: ",
          removedToast: "Reading stop removed",
          favAddedToast: "Added to favorites: ",
          favRemovedToast: "Removed from favorites",
          emptyToast: "Tap the bookmark ribbon beside any ayah to save your reading spot",
          ariaMark: "Bookmark reading stop",
          ariaFav: "Toggle favorite ayah",
          qsQuickTitle: "Quran Shortcuts",
          qsFavLbl: "Favorites",
          qsBmLbl: "Stop Mark",
          qsResumeLbl: "Last Read",
          qsNoneLbl: "Not set",
          noFavsCompact: "No favorite verses yet. Tap ★ below the bookmark icon on any verse to add it."
        };
      }
      return {
        cardLbl: "علامة التوقف عن القراءة",
        goBtn: "انتقال للآية",
        ayahWord: "الآية",
        surahWord: "سورة",
        savedToast: "تم حفظ علامة التوقف: ",
        removedToast: "تم إزالة علامة التوقف",
        favAddedToast: "تمت الإضافة للمفضلة: ",
        favRemovedToast: "تمت الإزالة من المفضلة",
        emptyToast: "اضغط على علامة التوقف بجانب أي آية داخل المصحف لحفظ موضع القراءة",
        ariaMark: "حفظ علامة التوقف عند هذه الآية",
        ariaFav: "إضافة الآية للمفضلة",
        qsQuickTitle: "اختصارات المصحف",
        qsFavLbl: "المفضلة",
        qsBmLbl: "تعيين الآية",
        qsResumeLbl: "آخر قراءة",
        qsNoneLbl: "غير محددة",
        noFavsCompact: "لا توجد آيات محفوظة في المفضلة بعد. اضغط على ★ أسفل علامة التوقف بجانب أي آية لحفظها."
      };
    }

    function loadStopBookmark() {
      try {
        const raw = JSON.parse(localStorage.getItem(BM_KEY) || "null");
        if (raw && Number(raw.surahNum) >= 1 && Number(raw.numInSurah) >= 1) {
          return {
            surahNum: Number(raw.surahNum),
            numInSurah: Number(raw.numInSurah),
            globalNum: Number(raw.globalNum) || 0,
            savedAt: Number(raw.savedAt) || Date.now()
          };
        }
      } catch (_) {}
      return null;
    }

    function saveStopBookmark(bm) {
      try {
        if (bm) localStorage.setItem(BM_KEY, JSON.stringify(bm));
        else localStorage.removeItem(BM_KEY);
      } catch (_) {}
    }

    function getSurahDisplayName(surahNum) {
      const s = getBmStrings();
      const l = (typeof lang !== "undefined" && lang) ? lang : "ar";
      if (typeof SURAHS_114 !== "undefined" && Array.isArray(SURAHS_114)) {
        const meta = SURAHS_114[Number(surahNum) - 1];
        if (meta) {
          return l === "ar" ? (s.surahWord + " " + meta[1]) : (s.surahWord + " " + meta[2]);
        }
      }
      return s.surahWord + " " + surahNum;
    }

    function showMiqatToast(msg) {
      let el = document.getElementById("mqMiniToast");
      if (!el) {
        el = document.createElement("div");
        el.id = "mqMiniToast";
        el.className = "mq-mini-toast";
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        el.classList.remove("show");
      }, 2000);
    }

    function makeRibbonSvg(w, h) {
      return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 18 24" fill="currentColor" aria-hidden="true">' +
        '<path d="M2 1.6C2 0.72 2.72 0 3.6 0h10.8C15.28 0 16 0.72 16 1.6v21.15c0 0.66-0.74 1.04-1.28 0.66L9 19.35l-5.72 4.06C2.74 23.79 2 23.41 2 22.75V1.6z"/>' +
      '</svg>';
    }

    function makeStarSvg(w, h) {
      return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
        '<path d="M12 2.4l2.92 6.08 6.68.92-4.86 4.68 1.18 6.64L12 17.52l-5.92 3.2 1.18-6.64L2.4 9.4l6.68-.92L12 2.4z"/>' +
      '</svg>';
    }

    function injectQuranEnhancementCss() {
      if (document.getElementById("mqQuranBmCss")) return;
      const st = document.createElement("style");
      st.id = "mqQuranBmCss";
      st.textContent = [
        ".mushaf-surface { padding: 0 14px 88px !important; }",
        ".reader-top-bar { margin: 0 -14px 8px !important; padding-left: 14px !important; padding-right: 14px !important; }",
        ".ayah-item { position: relative; padding: 11px 6px 11px 30px !important; min-height: 64px; }",
        ".ayah-item .ayah-ar .ayah-star-btn { display: none !important; }",
        ".ayah-item.playing { border-color: #10b981 !important; background: rgba(16, 185, 129, 0.17) !important; }",
        ".page-ayah-span.playing { background: rgba(16, 185, 129, 0.24) !important; border-radius: 6px; }",
        ".mushaf-surface.qtheme-dark .ayah-item.playing { border-color: #34d399 !important; background: rgba(16, 185, 129, 0.22) !important; }",
        ".mushaf-surface.qtheme-dark .page-ayah-span.playing { background: rgba(52, 211, 153, 0.26) !important; }",
        ".mq-ayah-side-tools { position: absolute; left: 0px; top: 10px; width: 22px; display: flex; flex-direction: column; align-items: center; gap: 7px; z-index: 3; }",
        ".mq-bm-btn, .mq-star-side-btn { border: none; background: transparent; padding: 0; margin: 0; cursor: pointer; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; color: rgba(115, 122, 130, 0.38); transition: transform 0.16s ease, color 0.18s ease, filter 0.18s ease; -webkit-tap-highlight-color: transparent; }",
        ".mq-bm-btn:active, .mq-star-side-btn:active { transform: scale(0.84); }",
        ".mq-bm-btn.active, .mq-star-side-btn.active { color: #0f9d68; transform: scale(1.08); filter: drop-shadow(0 2px 6px rgba(16, 185, 129, 0.42)); }",
        ".mushaf-surface.qtheme-dark .mq-bm-btn, .mushaf-surface.qtheme-dark .mq-star-side-btn { color: rgba(190, 200, 210, 0.30); }",
        ".mushaf-surface.qtheme-dark .mq-bm-btn.active, .mushaf-surface.qtheme-dark .mq-star-side-btn.active { color: #22c55e; filter: drop-shadow(0 2px 7px rgba(34, 197, 94, 0.48)); }",
        ".mq-bm-hdr-btn { transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease; }",
        ".mq-bm-hdr-btn.has-bm { background: rgba(16, 185, 129, 0.24) !important; border-color: rgba(52, 211, 153, 0.72) !important; color: #34d399 !important; }",
        "#qFavShortcutBtn.fav-active { background: rgba(16, 185, 129, 0.24) !important; border-color: rgba(52, 211, 153, 0.72) !important; color: #34d399 !important; }",
        ".mq-fav-row { background: var(--card); border: 1px solid var(--bdr); border-radius: 15px; padding: 11px 13px; display: flex; align-items: center; justify-content: space-between; gap: 10px; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); cursor: pointer; }",
        ".mq-fav-row-title { font-size: 0.9rem; font-weight: 800; color: #ffffff; min-width: 0; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".mq-fav-row-actions { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }",
        ".mq-fav-go-btn { padding: 7px 12px; border-radius: 10px; border: 1px solid rgba(110, 231, 183, 0.55); background: #0f9d68; color: #ffffff; font-size: 0.76rem; font-weight: 800; white-space: nowrap; cursor: pointer; }",
        ".mq-fav-del-btn { width: 30px; height: 30px; padding: 0; border-radius: 9px; border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.06); color: var(--mut); font-size: 0.78rem; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }",
        ".mq-mini-toast { position: fixed; left: 50%; bottom: 82px; transform: translateX(-50%) translateY(14px); opacity: 0; pointer-events: none; z-index: 260; max-width: 88vw; padding: 9px 15px; border-radius: 999px; background: rgba(10, 32, 24, 0.94); border: 1px solid rgba(52, 211, 153, 0.55); color: #ecfdf5; font-size: 0.78rem; font-weight: 700; text-align: center; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); transition: opacity 0.2s ease, transform 0.2s ease; }",
        ".mq-mini-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }",
        "@keyframes mqBmJumpGreen { 0% { background: rgba(16, 185, 129, 0.42); } 100% { background: transparent; } }",
        ".mq-bm-jump-flash { animation: mqBmJumpGreen 2s ease-out; border-radius: 10px; }",
        ".q-sheet { max-height: 94vh !important; padding: 12px 13px calc(14px + env(safe-area-inset-bottom, 0px)) !important; gap: 8px !important; border-radius: 20px 20px 0 0 !important; }",
        ".q-sheet-head { gap: 6px !important; }",
        ".q-sheet-title { font-size: 0.96rem !important; }",
        ".q-sheet-close { width: 30px !important; height: 30px !important; font-size: 0.88rem !important; }",
        ".q-sheet-tabs { gap: 6px !important; }",
        ".q-sheet-tab { flex: 1; text-align: center; padding: 6.5px 10px !important; font-size: 0.78rem !important; }",
        ".q-sheet-pane { gap: 8px !important; }",
        ".qs-sec-lbl { font-size: 0.76rem !important; margin-bottom: 4px !important; }",
        ".qs-themes-grid { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 6px !important; }",
        ".qs-theme-card { min-height: 50px !important; height: 50px !important; padding: 5px 4px !important; gap: 2px !important; border-radius: 11px !important; border-width: 1.6px !important; }",
        ".qs-theme-sample { font-size: 0.92rem !important; }",
        ".qs-theme-name { font-size: 0.66rem !important; }",
        ".qs-slider-box { padding: 8px 12px !important; border-radius: 12px !important; gap: 10px !important; }",
        ".qs-mode-grid { gap: 7px !important; }",
        ".qs-mode-card { flex-direction: row !important; padding: 7px 9px !important; gap: 6px !important; border-radius: 12px !important; font-size: 0.77rem !important; }",
        ".qs-mode-card svg { width: 17px !important; height: 17px !important; flex-shrink: 0; }",
        ".qs-script-grid { gap: 6px !important; }",
        ".qs-script-card { padding: 7px 6px !important; gap: 2px !important; border-radius: 12px !important; }",
        ".qs-script-card > span:first-child { font-size: 1.05rem !important; line-height: 1.35 !important; }",
        ".qs-script-card > span:last-child { font-size: 0.7rem !important; }",
        ".qs-toggle-card { padding: 7px 10px !important; border-radius: 11px !important; font-size: 0.77rem !important; gap: 8px !important; }",
        ".qs-select-card { padding: 6px 10px !important; border-radius: 11px !important; gap: 3px !important; }",
        ".qs-select-card label { font-size: 0.75rem !important; }",
        ".qs-select-card select { padding: 6px 8px !important; font-size: 0.78rem !important; border-radius: 9px !important; }",
        "#qsPaneText > div > div, #qsPaneAudio > div > div { gap: 6px !important; }",
        "#qsPaneAudio .qs-select-card:has(#qsTransVoiceVal) { flex-direction: row !important; align-items: center !important; justify-content: space-between !important; gap: 8px !important; }",
        ".switch-wrap { width: 42px !important; height: 23px !important; }",
        ".switch-slider::before { width: 17px !important; height: 17px !important; left: 3px !important; bottom: 3px !important; }",
        ".switch-wrap input:checked + .switch-slider::before { transform: translateX(19px) !important; }",
        ".qs-stop-btn { padding: 8px !important; font-size: 0.79rem !important; border-radius: 11px !important; }",
        ".mq-jump-wrap { position: relative; flex: 1; min-width: 0; height: 44px; border-radius: 12px; background: #f2f8f5; border: 1px solid rgba(15, 138, 95, 0.30); color: inherit; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08); overflow: hidden; }",
        ".mushaf-surface.qtheme-dark .mq-jump-wrap { background: #1b2026; border-color: rgba(255, 255, 255, 0.16); color: #f8fafc; }",
        ".mushaf-surface.qtheme-gray .mq-jump-wrap { background: #edf0f4; border-color: #aeb8c7; color: #111827; }",
        ".mushaf-surface.qtheme-beige .mq-jump-wrap { background: #f7f1e0; border-color: rgba(120, 82, 34, 0.32); color: #21180e; }",
        ".mushaf-surface.qtheme-parchment .mq-jump-wrap { background: #f2e2be; border-color: rgba(120, 82, 34, 0.42); color: #241608; }",
        ".mushaf-surface.qtheme-crinkled .mq-jump-wrap { background: #f3e8d0; border-color: rgba(120, 82, 34, 0.36); color: #241608; }",
        "#soundModal .modal-panel { max-height: 82vh !important; padding: 14px 14px calc(68px + env(safe-area-inset-bottom, 0px)) !important; }",
        "#soundModal .modal-panel .loc-row { margin-top: 4px; }",
        ".mq-jump-display { pointer-events: none; position: relative; width: 100%; height: 100%; padding: 0 12px 0 42px; display: flex; align-items: center; justify-content: center; gap: 7px; min-width: 0; }",
        ".mq-jump-main { font-family: 'Amiri', 'Amiri Quran', serif; font-size: clamp(1.16rem, 4.9vw, 1.34rem); font-weight: 700; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: 0.15px; }",
        ".mq-jump-meta { font-family: system-ui, -apple-system, sans-serif; font-size: 0.72rem; font-weight: 700; opacity: 0.76; white-space: nowrap; flex-shrink: 0; }",
        ".mq-jump-arrow { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); width: 22px; height: 22px; border-radius: 6px; background: rgba(15, 138, 95, 0.14); color: #0f7653; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }",
        ".mushaf-surface.qtheme-dark .mq-jump-arrow { background: rgba(52, 211, 153, 0.16); color: #34d399; }",
        ".mushaf-surface.qtheme-beige .mq-jump-arrow, .mushaf-surface.qtheme-parchment .mq-jump-arrow, .mushaf-surface.qtheme-crinkled .mq-jump-arrow { background: rgba(120, 82, 34, 0.14); color: #5c3708; }",
        ".mq-jump-wrap select.reader-jump-select { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; opacity: 0 !important; margin: 0 !important; padding: 0 !important; border: none !important; background: transparent !important; box-shadow: none !important; cursor: pointer; z-index: 2; }",
        ".mq-qs-quick-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }",
        ".mq-qs-quick-btn { min-height: 50px !important; height: 50px !important; border: 1.6px solid #e5e7eb !important; background: #f8fafc !important; color: #111827 !important; border-radius: 11px !important; padding: 5px 6px !important; display: flex !important; flex-direction: row !important; align-items: center !important; justify-content: flex-start !important; gap: 6px !important; cursor: pointer; min-width: 0; overflow: hidden; transition: transform 0.12s ease, border-color 0.16s ease, background 0.16s ease; }",
        ".mq-qs-quick-btn:active { transform: scale(0.95); }",
        ".mq-qs-quick-btn.is-active { background: rgba(15, 138, 95, 0.08) !important; border-color: #0f8a5f !important; }",
        ".mq-qs-quick-ico { width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; line-height: 1; }",
        ".mq-qs-quick-txt { min-width: 0; flex: 1; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 1px; text-align: start; }",
        ".mq-qs-quick-lbl { font-size: 0.72rem; font-weight: 800; color: #111827; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; line-height: 1.25; }",
        ".mq-qs-quick-sub { font-size: 0.62rem; font-weight: 700; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; line-height: 1.15; }"
      ].join(" ");
      document.head.appendChild(st);
    }

    function jumpToStopBookmark() {
      const bm = loadStopBookmark();
      const s = getBmStrings();
      if (!bm) {
        showMiqatToast(s.emptyToast);
        return;
      }
      if (typeof openQuranSection === "function") {
        openQuranSection("surah", bm.surahNum, bm.numInSurah);
      }
    }

    function syncStopBookmarkShortcutsUI() {
      const bm = loadStopBookmark();
      const s = getBmStrings();

      const oldCard = document.getElementById("mqStopBmCard");
      if (oldCard) oldCard.remove();

      const optFav = document.getElementById("optViewFavs");
      if (optFav) optFav.remove();

      const favBtn = document.getElementById("qFavShortcutBtn");
      let hdrBtn = document.getElementById("mqStopBmHeaderBtn");
      if (favBtn && !hdrBtn) {
        hdrBtn = document.createElement("button");
        hdrBtn.type = "button";
        hdrBtn.id = "mqStopBmHeaderBtn";
        hdrBtn.className = "q-icon-btn mq-bm-hdr-btn";
        hdrBtn.innerHTML = makeRibbonSvg(15, 19);
        hdrBtn.addEventListener("click", jumpToStopBookmark);
        favBtn.insertAdjacentElement("beforebegin", hdrBtn);
      }
      if (hdrBtn) {
        hdrBtn.setAttribute("aria-label", s.cardLbl);
        hdrBtn.classList.toggle("has-bm", Boolean(bm));
      }
      if (favBtn && typeof quranSubTab !== "undefined") {
        favBtn.classList.toggle("fav-active", quranSubTab === "favs");
      }

      const displayPane = document.getElementById("qsPaneDisplay");
      if (displayPane) {
        let quickSec = document.getElementById("mqQsQuickSection");
        if (!quickSec) {
          quickSec = document.createElement("div");
          quickSec.id = "mqQsQuickSection";
          quickSec.innerHTML =
            '<span class="qs-sec-lbl" id="mqQsQuickTitle"></span>' +
            '<div class="mq-qs-quick-grid">' +
              '<button type="button" class="mq-qs-quick-btn" id="mqQsFavBtn">' +
                '<span class="mq-qs-quick-ico" id="mqQsFavIco">' + makeStarSvg(17, 17) + '</span>' +
                '<span class="mq-qs-quick-txt">' +
                  '<span class="mq-qs-quick-lbl" id="mqQsFavLbl"></span>' +
                  '<span class="mq-qs-quick-sub" id="mqQsFavSub"></span>' +
                '</span>' +
              '</button>' +
              '<button type="button" class="mq-qs-quick-btn" id="mqQsBmBtn">' +
                '<span class="mq-qs-quick-ico" id="mqQsBmIco">' + makeRibbonSvg(13, 17) + '</span>' +
                '<span class="mq-qs-quick-txt">' +
                  '<span class="mq-qs-quick-lbl" id="mqQsBmLbl"></span>' +
                  '<span class="mq-qs-quick-sub" id="mqQsBmSub"></span>' +
                '</span>' +
              '</button>' +
              '<button type="button" class="mq-qs-quick-btn" id="mqQsResumeBtn">' +
                '<span class="mq-qs-quick-ico" style="color:#0f8a5f">' +
                  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">' +
                    '<path d="M2 4h7a4 4 0 0 1 3 1.4A4 4 0 0 1 15 4h7v15h-7a3 3 0 0 0-3 2 3 3 0 0 0-3-2H2V4z"/>' +
                    '<line x1="12" y1="5.4" x2="12" y2="21"/>' +
                  '</svg>' +
                '</span>' +
                '<span class="mq-qs-quick-txt">' +
                  '<span class="mq-qs-quick-lbl" id="mqQsResumeLbl"></span>' +
                  '<span class="mq-qs-quick-sub" id="mqQsResumeSub"></span>' +
                '</span>' +
              '</button>' +
            '</div>';
          displayPane.insertBefore(quickSec, displayPane.firstChild);

          const closeSettingsSafe = () => {
            if (typeof closeMushafSettingsSheet === "function") closeMushafSettingsSheet(false);
            else {
              const m = document.getElementById("mushafSettingsModal");
              if (m) m.classList.remove("open");
            }
          };

          const favShortcutEl = document.getElementById("mqQsFavBtn");
          if (favShortcutEl) {
            favShortcutEl.addEventListener("click", () => {
              closeSettingsSafe();
              if (typeof readerState !== "undefined" && readerState.open && typeof closeQuranReader === "function") {
                closeQuranReader();
              }
              if (typeof quranSubTab !== "undefined") quranSubTab = "favs";
              if (typeof persistState === "function") persistState();
              if (typeof renderQuranDirectory === "function") renderQuranDirectory();
            });
          }

          const bmShortcutEl = document.getElementById("mqQsBmBtn");
          if (bmShortcutEl) {
            bmShortcutEl.addEventListener("click", () => {
              closeSettingsSafe();
              jumpToStopBookmark();
            });
          }

          const resShortcutEl = document.getElementById("mqQsResumeBtn");
          if (resShortcutEl) {
            resShortcutEl.addEventListener("click", () => {
              closeSettingsSafe();
              if (typeof lastRead !== "undefined" && lastRead && typeof openQuranSection === "function") {
                const alreadyThere = (
                  typeof readerState !== "undefined" &&
                  readerState.open &&
                  readerState.mode === lastRead.mode &&
                  Number(readerState.id) === Number(lastRead.id)
                );
                if (!alreadyThere) {
                  openQuranSection(lastRead.mode, lastRead.id);
                }
              } else if (typeof openQuranSection === "function") {
                openQuranSection("surah", 1);
              }
            });
          }
        }

        const qTitle = document.getElementById("mqQsQuickTitle");
        const favLbl = document.getElementById("mqQsFavLbl");
        const favSub = document.getElementById("mqQsFavSub");
        const favIco = document.getElementById("mqQsFavIco");
        const favBtnEl = document.getElementById("mqQsFavBtn");
        const bmLbl = document.getElementById("mqQsBmLbl");
        const bmSub = document.getElementById("mqQsBmSub");
        const bmIco = document.getElementById("mqQsBmIco");
        const bmBtnEl = document.getElementById("mqQsBmBtn");
        const resLbl = document.getElementById("mqQsResumeLbl");
        const resSub = document.getElementById("mqQsResumeSub");
        const resBtnEl = document.getElementById("mqQsResumeBtn");

        const favCount = (typeof quranFavs !== "undefined" && Array.isArray(quranFavs)) ? quranFavs.length : 0;
        if (qTitle) qTitle.textContent = s.qsQuickTitle;
        if (favLbl) favLbl.textContent = s.qsFavLbl;
        if (favSub) favSub.textContent = String(favCount);
        if (favIco) favIco.style.color = favCount > 0 ? "#0f9d68" : "#64748b";
        if (favBtnEl) favBtnEl.classList.toggle("is-active", favCount > 0);

        if (bmLbl) bmLbl.textContent = s.qsBmLbl;
        if (bmSub) {
          bmSub.textContent = bm
            ? (getSurahDisplayName(bm.surahNum).replace(s.surahWord + " ", "") + " : " + bm.numInSurah)
            : s.qsNoneLbl;
        }
        if (bmIco) bmIco.style.color = bm ? "#0f9d68" : "#64748b";
        if (bmBtnEl) bmBtnEl.classList.toggle("is-active", Boolean(bm));

        if (resLbl) resLbl.textContent = s.qsResumeLbl;
        let lastTxt = s.qsNoneLbl;
        if (typeof lastRead !== "undefined" && lastRead) {
          if (lastRead.mode === "surah") {
            lastTxt = getSurahDisplayName(lastRead.id).replace(s.surahWord + " ", "");
          } else {
            lastTxt = (lastRead.mode === "juz" ? ((UI_STRINGS[lang] && UI_STRINGS[lang].juzWord) || "الجزء") : ((UI_STRINGS[lang] && UI_STRINGS[lang].hizbWord) || "الحزب")) + " " + lastRead.id;
          }
        }
        if (resSub) resSub.textContent = lastTxt;
        if (resBtnEl) resBtnEl.classList.toggle("is-active", Boolean(typeof lastRead !== "undefined" && lastRead));
      }
    }

    function renderCompactFavoritesDirectory() {
      const resumeCard = document.getElementById("resumeReadCard");
      const viewSel = document.getElementById("qViewModeSelect");
      const isFavs = (typeof quranSubTab !== "undefined" && quranSubTab === "favs");

      if (viewSel) {
        viewSel.style.display = isFavs ? "none" : "";
      }
      if (!isFavs) return;

      if (resumeCard) {
        resumeCard.classList.remove("show");
      }

      const box = document.getElementById("quranListContainer");
      if (!box) return;
      const s = getBmStrings();
      box.innerHTML = "";
      box.className = "q-list";

      const favList = (typeof quranFavs !== "undefined" && Array.isArray(quranFavs)) ? quranFavs : [];
      if (!favList.length) {
        box.innerHTML = '<div class="q-status-box">' + s.noFavsCompact + '</div>';
        return;
      }

      favList.forEach((fav) => {
        const row = document.createElement("div");
        row.className = "mq-fav-row";

        const titleEl = document.createElement("div");
        titleEl.className = "mq-fav-row-title";
        titleEl.textContent = getSurahDisplayName(fav.surahNum) + " - " + s.ayahWord + " " + fav.numInSurah;

        const actionsEl = document.createElement("div");
        actionsEl.className = "mq-fav-row-actions";

        const goBtn = document.createElement("button");
        goBtn.type = "button";
        goBtn.className = "mq-fav-go-btn";
        goBtn.textContent = s.goBtn;
        goBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (typeof openQuranSection === "function") {
            openQuranSection("surah", fav.surahNum, fav.numInSurah);
          }
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "mq-fav-del-btn";
        delBtn.textContent = "✕";
        delBtn.setAttribute("aria-label", s.favRemovedToast);
        delBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (typeof quranFavs !== "undefined" && Array.isArray(quranFavs)) {
            quranFavs = quranFavs.filter((x) => Number(x.globalNum) !== Number(fav.globalNum));
          }
          if (typeof persistState === "function") persistState();
          if (typeof renderQuranDirectory === "function") renderQuranDirectory();
        });

        actionsEl.appendChild(goBtn);
        actionsEl.appendChild(delBtn);
        row.appendChild(titleEl);
        row.appendChild(actionsEl);

        row.addEventListener("click", () => {
          if (typeof openQuranSection === "function") {
            openQuranSection("surah", fav.surahNum, fav.numInSurah);
          }
        });

        box.appendChild(row);
      });
    }

    function updateVisibleBookmarkIcons() {
      const bm = loadStopBookmark();
      const box = document.getElementById("quranAyahsBox");
      if (!box) return;
      box.querySelectorAll(".mq-bm-btn").forEach((btn) => {
        const isMatch = Boolean(
          bm &&
          Number(btn.dataset.snum) === bm.surahNum &&
          Number(btn.dataset.anum) === bm.numInSurah
        );
        btn.classList.toggle("active", isMatch);
      });
    }

    function updateVisibleStarIcons() {
      const box = document.getElementById("quranAyahsBox");
      if (!box) return;
      box.querySelectorAll(".mq-star-side-btn").forEach((btn) => {
        const gNum = Number(btn.dataset.gnum);
        const isStarred = (typeof isAyahInFavs === "function") ? isAyahInFavs(gNum) : false;
        btn.classList.toggle("active", Boolean(isStarred));
      });
    }

    function decorateReaderAyahBookmarks() {
      const box = document.getElementById("quranAyahsBox");
      if (!box || typeof readerState === "undefined" || !Array.isArray(readerState.ayahs)) return;
      const bm = loadStopBookmark();
      const s = getBmStrings();

      box.querySelectorAll("[data-aidx]").forEach((node) => {
        node.querySelectorAll(".ayah-star-btn").forEach((oldStar) => oldStar.remove());
        if (node.querySelector(".mq-ayah-side-tools")) return;

        const idx = Number(node.dataset.aidx);
        const ayah = readerState.ayahs[idx];
        if (!ayah) return;

        const isBmActive = Boolean(
          bm &&
          Number(ayah.surahNum) === bm.surahNum &&
          Number(ayah.numberInSurah) === bm.numInSurah
        );
        const isFavActive = (typeof isAyahInFavs === "function") ? isAyahInFavs(ayah.number) : false;

        const sideTools = document.createElement("div");
        sideTools.className = "mq-ayah-side-tools";

        const bmBtn = document.createElement("button");
        bmBtn.type = "button";
        bmBtn.className = "mq-bm-btn" + (isBmActive ? " active" : "");
        bmBtn.dataset.snum = String(ayah.surahNum);
        bmBtn.dataset.anum = String(ayah.numberInSurah);
        bmBtn.setAttribute("aria-label", s.ariaMark);
        bmBtn.innerHTML = makeRibbonSvg(15, 20);

        bmBtn.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const cur = loadStopBookmark();
          const str = getBmStrings();
          const same = Boolean(
            cur &&
            cur.surahNum === Number(ayah.surahNum) &&
            cur.numInSurah === Number(ayah.numberInSurah)
          );
          if (same) {
            saveStopBookmark(null);
            showMiqatToast(str.removedToast);
          } else {
            const nextBm = {
              surahNum: Number(ayah.surahNum),
              numInSurah: Number(ayah.numberInSurah),
              globalNum: Number(ayah.number) || 0,
              savedAt: Date.now()
            };
            saveStopBookmark(nextBm);
            showMiqatToast(str.savedToast + getSurahDisplayName(nextBm.surahNum) + " - " + str.ayahWord + " " + nextBm.numInSurah);
          }
          updateVisibleBookmarkIcons();
          syncStopBookmarkShortcutsUI();
        });

        const starBtn = document.createElement("button");
        starBtn.type = "button";
        starBtn.className = "mq-star-side-btn" + (isFavActive ? " active" : "");
        starBtn.dataset.gnum = String(ayah.number);
        starBtn.setAttribute("aria-label", s.ariaFav);
        starBtn.innerHTML = makeStarSvg(17, 17);

        starBtn.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const str = getBmStrings();
          const exists = (typeof isAyahInFavs === "function") ? isAyahInFavs(ayah.number) : false;
          if (exists) {
            if (typeof quranFavs !== "undefined" && Array.isArray(quranFavs)) {
              quranFavs = quranFavs.filter((x) => Number(x.globalNum) !== Number(ayah.number));
            }
            showMiqatToast(str.favRemovedToast);
          } else {
            if (typeof quranFavs !== "undefined" && Array.isArray(quranFavs)) {
              const cleanTxt = (typeof stripBasmalahPrefix === "function")
                ? stripBasmalahPrefix(ayah.text, ayah.surahNum, ayah.numberInSurah)
                : ayah.text;
              quranFavs.unshift({
                globalNum: ayah.number,
                surahNum: ayah.surahNum,
                numInSurah: ayah.numberInSurah,
                text: cleanTxt
              });
            }
            showMiqatToast(str.favAddedToast + getSurahDisplayName(ayah.surahNum) + " - " + str.ayahWord + " " + ayah.numberInSurah);
          }
          if (typeof persistState === "function") persistState();
          updateVisibleStarIcons();
          syncStopBookmarkShortcutsUI();
        });

        sideTools.appendChild(bmBtn);
        sideTools.appendChild(starBtn);
        node.appendChild(sideTools);
      });
    }

    try {
      if (!localStorage.getItem(HQ_MIGRATION_KEY)) {
        if (typeof quranReciter !== "undefined" && quranReciter === "everyayah_ghamdi") {
          quranReciter = "ar.alafasy";
          if (typeof persistState === "function") persistState();
          if (typeof populateRecitersSelect === "function") populateRecitersSelect();
        }
        localStorage.setItem(HQ_MIGRATION_KEY, "1");
      }
    } catch (_) {}

    try {
      const DEF_FIVE_KEY = "miqat_five_quran_defaults_v2";
      if (!localStorage.getItem(DEF_FIVE_KEY)) {
        if (typeof quranAudioEnabled !== "undefined") quranAudioEnabled = true;
        if (typeof quranAutoScroll !== "undefined") quranAutoScroll = true;
        if (typeof quranTajweed !== "undefined") quranTajweed = true;
        if (typeof quranShowTrans !== "undefined") quranShowTrans = true;
        if (typeof quranKeepAwake !== "undefined") quranKeepAwake = true;
        if (typeof persistState === "function") persistState();
        if (typeof syncMushafSettingsUI === "function") syncMushafSettingsUI();
        if (typeof updateWakeLock === "function") updateWakeLock();
        localStorage.setItem(DEF_FIVE_KEY, "1");
      }
    } catch (_) {}

    function getStartAyahIndexForCurrentView() {
      if (
        typeof quranReadMode !== "undefined" &&
        quranReadMode === "pages" &&
        typeof readerState !== "undefined" &&
        Array.isArray(readerState.pages) &&
        readerState.pages[readerState.currentPageIdx] &&
        Array.isArray(readerState.pages[readerState.currentPageIdx].items) &&
        readerState.pages[readerState.currentPageIdx].items.length
      ) {
        return readerState.pages[readerState.currentPageIdx].items[0].globalIdx;
      }
      return 0;
    }

// Full-surah player & native foreground notification handled directly by index.html + MiqatQuranPlayerPlugin

    function jumpToAyahByIndex(targetIdx) {
      if (typeof readerState === "undefined" || !Array.isArray(readerState.ayahs)) return;
      if (targetIdx < 0 || targetIdx >= readerState.ayahs.length) return;

      if (typeof quranReadMode !== "undefined" && quranReadMode === "pages" && Array.isArray(readerState.pages) && readerState.pages.length) {
        const pgIdx = readerState.pages.findIndex((pg) => pg.items.some((it) => it.globalIdx === targetIdx));
        if (pgIdx >= 0 && pgIdx !== readerState.currentPageIdx) {
          readerState.currentPageIdx = pgIdx;
          if (typeof renderReaderAyahs === "function") renderReaderAyahs();
        }
      }

      setTimeout(() => {
        const box = document.getElementById("quranAyahsBox");
        const node = box ? box.querySelector('[data-aidx="' + targetIdx + '"]') : null;
        if (node) {
          node.scrollIntoView({ behavior: "smooth", block: "center" });
          node.classList.remove("mq-bm-jump-flash");
          void node.offsetWidth;
          node.classList.add("mq-bm-jump-flash");
          setTimeout(() => node.classList.remove("mq-bm-jump-flash"), 2100);
        }
      }, 60);
    }

    function ensureReaderJumpTitleWrapper() {
      let sel = document.getElementById("readerJumpSelect");
      if (!sel) return null;
      let wrap = document.getElementById("mqJumpWrap");
      if (!wrap) {
        const freshSel = sel.cloneNode(false);
        sel.parentNode.replaceChild(freshSel, sel);
        sel = freshSel;

        wrap = document.createElement("div");
        wrap.id = "mqJumpWrap";
        wrap.className = "mq-jump-wrap";
        const disp = document.createElement("div");
        disp.id = "mqJumpDisplay";
        disp.className = "mq-jump-display";
        disp.setAttribute("aria-hidden", "true");
        disp.innerHTML =
          '<span class="mq-jump-main" id="mqJumpMainTxt"></span>' +
          '<span class="mq-jump-meta" id="mqJumpMetaTxt"></span>' +
          '<span class="mq-jump-arrow">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">' +
              '<polyline points="6 9 12 15 18 9"></polyline>' +
            '</svg>' +
          '</span>';
        sel.parentNode.insertBefore(wrap, sel);
        wrap.appendChild(disp);
        wrap.appendChild(sel);

        sel.addEventListener("change", () => {
          const rawVal = sel.value;
          sel.value = "";
          if (rawVal === "" || rawVal === null || rawVal === undefined) return;
          const idx = Number(rawVal);
          if (!Number.isNaN(idx) && idx >= 0) {
            jumpToAyahByIndex(idx);
          }
        });
      }
      return wrap;
    }

    function buildShortAyahPreview(ayahObj) {
      if (!ayahObj || !ayahObj.text) return "";
      let t = String(ayahObj.text);
      if (typeof stripBasmalahPrefix === "function") {
        t = stripBasmalahPrefix(t, ayahObj.surahNum, ayahObj.numberInSurah);
      }
      const words = t.trim().split(" ").filter(Boolean);
      const preview = words.slice(0, 4).join(" ");
      return preview.length > 34 ? (preview.slice(0, 34) + "…") : (words.length > 4 ? preview + "…" : preview);
    }

    function populateAyahJumpOptions() {
      ensureReaderJumpTitleWrapper();
      const sel = document.getElementById("readerJumpSelect");
      if (!sel || typeof readerState === "undefined") return;

      const l = (typeof lang !== "undefined" && lang) ? lang : "ar";
      const s = getBmStrings();
      const chooseLbl = l === "fr" ? "Choisir un verset" : (l === "en" ? "Select Ayah" : "اختر الآية للانتقال إليها");

      sel.innerHTML = "";
      const hdrOpt = document.createElement("option");
      hdrOpt.value = "";
      hdrOpt.disabled = true;
      hdrOpt.selected = true;
      const titlePrefix = readerState.mode === "surah" ? getSurahDisplayName(readerState.id) : "";
      hdrOpt.textContent = titlePrefix ? (titlePrefix + " — " + chooseLbl) : chooseLbl;
      sel.appendChild(hdrOpt);

      if (Array.isArray(readerState.ayahs) && readerState.ayahs.length) {
        readerState.ayahs.forEach((a, idx) => {
          const opt = document.createElement("option");
          opt.value = String(idx);
          if (readerState.mode === "surah") {
            const snippet = (l === "ar") ? buildShortAyahPreview(a) : "";
            opt.textContent = snippet ? (s.ayahWord + " " + a.numberInSurah + " — " + snippet) : (s.ayahWord + " " + a.numberInSurah);
          } else {
            opt.textContent = getSurahDisplayName(a.surahNum) + " - " + s.ayahWord + " " + a.numberInSurah;
          }
          sel.appendChild(opt);
        });
      } else if (readerState.mode === "surah" && typeof SURAHS_114 !== "undefined" && Array.isArray(SURAHS_114)) {
        const meta = SURAHS_114[Number(readerState.id) - 1];
        const count = meta ? Number(meta[3]) || 0 : 0;
        for (let n = 1; n <= count; n++) {
          const opt = document.createElement("option");
          opt.value = String(n - 1);
          opt.textContent = s.ayahWord + " " + n;
          sel.appendChild(opt);
        }
      }
      sel.value = "";
    }

    function syncReaderJumpTitleUI() {
      ensureReaderJumpTitleWrapper();
      const mainEl = document.getElementById("mqJumpMainTxt");
      const metaEl = document.getElementById("mqJumpMetaTxt");
      if (!mainEl || !metaEl || typeof readerState === "undefined") return;
      const l = (typeof lang !== "undefined" && lang) ? lang : "ar";
      const s = (typeof UI_STRINGS !== "undefined" && UI_STRINGS[l]) ? UI_STRINGS[l] : { surahWord: "سورة", juzWord: "الجزء", hizbWord: "الحزب", ayahWord: "آية", makki: "مكية", madani: "مدنية" };

      if (readerState.mode === "surah" && typeof SURAHS_114 !== "undefined" && Array.isArray(SURAHS_114)) {
        const meta = SURAHS_114[Number(readerState.id) - 1];
        if (meta) {
          const num = meta[0];
          const arName = meta[1];
          const latName = meta[2];
          const ayahs = meta[3];
          const revShort = meta[4] === "M" ? s.makki : s.madani;
          mainEl.textContent = (l === "ar") ? (num + "- " + s.surahWord + " " + arName) : (num + "- " + latName);
          metaEl.textContent = revShort + " • " + ayahs + " " + s.ayahWord;
          metaEl.style.display = "";
          return;
        }
      } else if (readerState.mode === "juz") {
        mainEl.textContent = s.juzWord + " " + readerState.id;
        metaEl.textContent = readerState.id + " / 30";
        metaEl.style.display = "";
        return;
      } else if (readerState.mode === "hizb") {
        mainEl.textContent = s.hizbWord + " " + readerState.id;
        metaEl.textContent = readerState.id + " / 60";
        metaEl.style.display = "";
        return;
      }

      mainEl.textContent = "";
      metaEl.textContent = "";
      metaEl.style.display = "none";
    }

    window.populateReaderJumpSelect = function () {
      populateAyahJumpOptions();
      syncReaderJumpTitleUI();
    };

    const origRenderReader = window.renderReaderAyahs;
    if (typeof origRenderReader === "function") {
      window.renderReaderAyahs = function (scrollToNumInSurah, startAtLastPage) {
        const res = origRenderReader.apply(this, arguments);
        populateAyahJumpOptions();
        syncReaderJumpTitleUI();
        decorateReaderAyahBookmarks();
        if (scrollToNumInSurah) {
          const box = document.getElementById("quranAyahsBox");
          const tgt = box ? box.querySelector('[data-target="1"]') : null;
          if (tgt) {
            tgt.classList.add("mq-bm-jump-flash");
            setTimeout(() => {
              tgt.scrollIntoView({ behavior: "smooth", block: "center" });
            }, 80);
            setTimeout(() => tgt.classList.remove("mq-bm-jump-flash"), 2100);
          }
        }
        return res;
      };
    }

    const origRenderDir = window.renderQuranDirectory;
    if (typeof origRenderDir === "function") {
      window.renderQuranDirectory = function () {
        if (typeof quranSubTab !== "undefined" && quranSubTab !== "favs") {
          prevQuranTabBeforeFavs = quranSubTab;
        }
        const res = origRenderDir.apply(this, arguments);
        syncStopBookmarkShortcutsUI();
        renderCompactFavoritesDirectory();
        return res;
      };
    }

    const origApplyLang2 = window.applyLanguageUI;
    if (typeof origApplyLang2 === "function") {
      window.applyLanguageUI = function () {
        const res = origApplyLang2.apply(this, arguments);
        syncReaderJumpTitleUI();
        syncStopBookmarkShortcutsUI();
        renderCompactFavoritesDirectory();
        return res;
      };
    }

    const origSyncMushafUI = window.syncMushafSettingsUI;
    if (typeof origSyncMushafUI === "function") {
      window.syncMushafSettingsUI = function () {
        const res = origSyncMushafUI.apply(this, arguments);
        syncStopBookmarkShortcutsUI();
        return res;
      };
    }

    const origHwBack2 = window.__miqatHandleHardwareBack;
    window.__miqatHandleHardwareBack = function () {
      const mushafModal = document.getElementById("mushafSettingsModal");
      const settingsDrawer = document.getElementById("settingsDrawer");
      const soundModal = document.getElementById("soundModal");
      const gpsModal = document.getElementById("gpsPromptModal");
      const readerView = document.getElementById("quranReaderView");
      const dustBg = document.getElementById("mqDustBg");

      const anyOverlayOpen = Boolean(
        (dustBg && dustBg.classList.contains("open")) ||
        (mushafModal && mushafModal.classList.contains("open")) ||
        (settingsDrawer && settingsDrawer.classList.contains("open")) ||
        (soundModal && soundModal.classList.contains("open")) ||
        (gpsModal && gpsModal.classList.contains("open")) ||
        (typeof readerState !== "undefined" && readerState.open) ||
        (readerView && readerView.classList.contains("open"))
      );

      if (!anyOverlayOpen && typeof activePage !== "undefined" && activePage === "quran") {
        const searchWrap = document.getElementById("qSearchWrap");
        if (searchWrap && searchWrap.classList.contains("open")) {
          searchWrap.classList.remove("open");
          const inp = document.getElementById("quranSearchInput");
          if (inp && inp.value) inp.value = "";
          if (typeof renderQuranDirectory === "function") renderQuranDirectory();
          return true;
        }
        if (typeof quranSubTab !== "undefined" && quranSubTab === "favs") {
          quranSubTab = (prevQuranTabBeforeFavs && prevQuranTabBeforeFavs !== "favs") ? prevQuranTabBeforeFavs : "surahs";
          if (typeof persistState === "function") persistState();
          if (typeof renderQuranDirectory === "function") renderQuranDirectory();
          return true;
        }
      }

      if (typeof origHwBack2 === "function") {
        return origHwBack2();
      }
      return false;
    };

    injectQuranEnhancementCss();
    syncReaderJumpTitleUI();
    syncStopBookmarkShortcutsUI();
    renderCompactFavoritesDirectory();
    decorateReaderAyahBookmarks();
  }

  function initMiqatV3() {
    initPrayerOffsetsFeature();
    initQuranRecitersAndNoDownload();
    initSafeAdBannerControl();
    initQuranEnhancementsAndBookmark();
    renderAudioCreditsSection();
    if (!window.MiqatNative) return;
    const M = window.MiqatNative;

    const BUNDLED_ADHANS = __MIQAT_BUNDLED_ADHANS_JSON__;
    const DEFAULT_ADHAN_OBJ = BUNDLED_ADHANS[0] || { id: "adhan_makkah", ar: "الأذان الأول — صوت عذب", fr: "Adhan 1", en: "Adhan 1" };

    if (typeof SOUND_CATALOG !== "undefined" && Array.isArray(SOUND_CATALOG)) {
      SOUND_CATALOG.splice(0, SOUND_CATALOG.length);
      BUNDLED_ADHANS.forEach((a) => SOUND_CATALOG.push(a));
      SOUND_CATALOG.push(
        { id: "phone_ringtone", ar: "🔔 رنة من رنات الهاتف", fr: "🔔 Sonnerie du téléphone", en: "🔔 Phone system ringtone", type: "ringtone" },
        { id: "silent_mode",    ar: "🔇 صامت",               fr: "🔇 Silencieux",            en: "🔇 Silent",                type: "silent" }
      );
    }

    if (typeof prayerSoundMap !== "undefined" && prayerSoundMap) {
      const validIds = BUNDLED_ADHANS.map((a) => a.id).concat(["phone_ringtone", "silent_mode"]);
      let migrated = false;
      Object.keys(prayerSoundMap).forEach((k) => {
        if (prayerSoundMap[k] === "adhan_afasy" && validIds.includes("adhan_turkish")) {
          prayerSoundMap[k] = "adhan_turkish";
          migrated = true;
        } else if (!validIds.includes(prayerSoundMap[k])) {
          prayerSoundMap[k] = DEFAULT_ADHAN_OBJ.id;
          migrated = true;
        }
      });
      if (typeof defaultSoundId !== "undefined" && !validIds.includes(defaultSoundId)) {
        defaultSoundId = DEFAULT_ADHAN_OBJ.id;
        migrated = true;
      }
      if (migrated && typeof persistState === "function") persistState();
    }

    try {
      const cachedPolicy2 = JSON.parse(localStorage.getItem("miqat_remote_audio_policy_v1") || "null");
      if (cachedPolicy2 && Array.isArray(cachedPolicy2.disabledAdhans)) {
        applyDisabledAdhansList(cachedPolicy2.disabledAdhans);
      }
    } catch (_) {}

    let savedNativeSound = JSON.parse(localStorage.getItem("miqat_v3_sound") || "null");
    if (
      !savedNativeSound ||
      savedNativeSound.type === "file" ||
      (savedNativeSound.type === "preset" && !BUNDLED_ADHANS.some((a) => a.id === savedNativeSound.value))
    ) {
      savedNativeSound = { type: "preset", value: DEFAULT_ADHAN_OBJ.id, title: DEFAULT_ADHAN_OBJ.ar };
      try { localStorage.setItem("miqat_v3_sound", JSON.stringify(savedNativeSound)); } catch (_) {}
      if (M.isNative) M.selectPresetAdhan(DEFAULT_ADHAN_OBJ.id, DEFAULT_ADHAN_OBJ.ar).catch(() => {});
    }

    const soundModal = document.getElementById("soundModal");
    if (soundModal) {
      soundModal.querySelectorAll("label.upload-box").forEach((el) => el.remove());

      if (!document.getElementById("pickRingtoneNativeBtn")) {
        const optsList = document.getElementById("soundOptionsList");
        if (optsList) {
          const ringBtn = document.createElement("button");
          ringBtn.type = "button";
          ringBtn.id = "pickRingtoneNativeBtn";
          ringBtn.className = "upload-box";
          ringBtn.style.width = "100%";
          ringBtn.style.marginTop = "4px";
          ringBtn.style.cursor = "pointer";
          ringBtn.style.background = "rgba(0, 184, 107, 0.14)";
          ringBtn.style.borderColor = "rgba(0, 184, 107, 0.45)";
          ringBtn.textContent = "🔔 اختيار رنة من رنات الهاتف";
          optsList.insertAdjacentElement("afterend", ringBtn);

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

  const bundledCatalogJson = JSON.stringify(
    bundledRealAdhans.map((v) => ({
      id: v.id,
      ar: v.ar,
      fr: v.fr,
      en: v.en,
      type: "preset",
      notes: v.notes
    }))
  );
  const bundledCreditsHtml = bundledRealAdhans
    .map((v, i) => `<div>• ${i + 1}. ${v.credit}</div>`)
    .join("");
  const finalRuntimeJs = runtimeJs
    .replaceAll("__MIQAT_SUPPORT_EMAIL__", SUPPORT_EMAIL)
    .replaceAll("__MIQAT_PRIVACY_URL__", PRIVACY_POLICY_URL)
    .replaceAll("__MIQAT_BUNDLED_ADHANS_JSON__", bundledCatalogJson)
    .replaceAll("__MIQAT_BUNDLED_ADHAN_CREDITS__", bundledCreditsHtml);
  fs.writeFileSync(path.join(WEB_DIR, "miqat-v3-runtime.js"), finalRuntimeJs, "utf8");

  const indexPath = path.join(WEB_DIR, "index.html");
  if (fs.existsSync(indexPath)) {
    let html = fs.readFileSync(indexPath, "utf8");
    html = html.replace(/\s*<a[^>]*id="qDownloadMp3Link"[^>]*>[\s\S]*?<\/a>/g, "");
    html = html.replace(/\s*<label class="upload-box">[\s\S]*?<\/label>/g, "");
    html = html.replace('$("audioFileInput").addEventListener', 'if ($("audioFileInput")) $("audioFileInput").addEventListener');
    html = html.replace('<div class="meteor-ad-wrap">', '<div class="meteor-ad-wrap" style="display:none">');
    html = html.replace('saved.quranReciter || "everyayah_ghamdi"', 'saved.quranReciter || "ar.alafasy"');
    html = html.replace('let quranKeepAwake = Boolean(saved.quranKeepAwake);', 'let quranKeepAwake = saved.quranKeepAwake !== undefined ? Boolean(saved.quranKeepAwake) : true;');
    html = html.replace('let quranTajweed = Boolean(saved.quranTajweed);', 'let quranTajweed = saved.quranTajweed !== undefined ? Boolean(saved.quranTajweed) : true;');
    html = html.replace('let quranShowTrans = saved.quranShowTrans !== undefined ? Boolean(saved.quranShowTrans) : (lang !== "ar");', 'let quranShowTrans = saved.quranShowTrans !== undefined ? Boolean(saved.quranShowTrans) : true;');
    html = html.replace("const showExtras = quranShowTrans || quranShowTranslit;", "const showExtras = true;");

    if (html.includes('id="miqatSplashOverlay"')) {
      html = html.replace('<div class="mq-splash-name">مِيقَاتٌ</div>', '<div class="mq-splash-name">مِيقَاتْ</div>');
      console.log("   ✔ تم الإبقاء على شاشة الترحيب المحدّثة داخل index.html دون استبدال.");
    } else {
      const splashStyle = `
<style id="miqatSplashStyle">
#miqatSplashOverlay {
  position: fixed;
  inset: 0;
  z-index: 99999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(circle at 50% 45%, #0c6e47 0%, #053823 64%, #021c12 100%);
  opacity: 1;
  transition: opacity 0.62s cubic-bezier(0.4, 0, 0.2, 1);
  overflow: hidden;
}
#miqatSplashInner {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 24px 18px;
  max-width: 94vw;
  will-change: transform, opacity;
  animation: mqSplashZoomEnter 0.55s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}
.mq-splash-greet {
  font-family: "Amiri", "Amiri Quran", serif;
  font-size: clamp(1.38rem, 5.4vw, 1.92rem);
  font-weight: 700;
  color: #f9d977;
  letter-spacing: 0.3px;
  margin-bottom: 24px;
  text-shadow: 0 4px 18px rgba(0, 0, 0, 0.52);
  line-height: 1.55;
  padding: 0 6px;
}
.mq-splash-img-wrap {
  width: 186px;
  height: 186px;
  border-radius: 50%;
  padding: 0;
  background: transparent;
  filter: drop-shadow(0 16px 32px rgba(0, 0, 0, 0.48));
  display: flex;
  align-items: center;
  justify-content: center;
}
.mq-splash-img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: contain;
  display: block;
}
.mq-splash-name {
  font-family: "Amiri", "Amiri Quran", serif;
  font-size: 2.75rem;
  font-weight: 700;
  color: #f9d977;
  margin-top: 22px;
  text-shadow: 0 4px 18px rgba(0, 0, 0, 0.52);
  line-height: 1.3;
}
@keyframes mqSplashZoomEnter {
  0% { opacity: 0; transform: scale(0.76); }
  100% { opacity: 1; transform: scale(1); }
}
@keyframes mqSplashZoomExit {
  0% { opacity: 1; transform: scale(1); }
  100% { opacity: 0; transform: scale(1.38); }
}
#miqatSplashOverlay.mq-splash-exit {
  opacity: 0;
  pointer-events: none;
}
#miqatSplashOverlay.mq-splash-exit #miqatSplashInner {
  animation: mqSplashZoomExit 0.62s cubic-bezier(0.4, 0, 0.2, 1) forwards;
}
</style>
`;

      const splashMarkup = `
<div id="miqatSplashOverlay" dir="rtl" aria-label="ميقات">
  <div id="miqatSplashInner">
    <div class="mq-splash-greet">السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللهِ وَبَرَكَاتُهُ</div>
    <div class="mq-splash-img-wrap">
      <img class="mq-splash-img" src="./icon-512.png" alt="ميقات" />
    </div>
    <div class="mq-splash-name">مِيقَاتْ</div>
  </div>
</div>
<script>
(function () {
  var sp = document.getElementById("miqatSplashOverlay");
  if (!sp) return;
  setTimeout(function () {
    sp.classList.add("mq-splash-exit");
    setTimeout(function () {
      if (sp && sp.parentNode) sp.parentNode.removeChild(sp);
    }, 680);
  }, 3800);
})();
</script>
`;

      html = html.replace("</head>", splashStyle + "</head>");
      html = html.replace("<body>", "<body>" + splashMarkup);
    }

    html = html.replace(/\s*<script src="\.\/miqat-(?:native-bridge|v3-runtime|quran-star-back|clean-core|offset-dust|quran-nav-offline)\.js"><\/script>/g, "");
    const injectTags = `\n<script src="./miqat-native-bridge.js"></script>\n<script src="./miqat-v3-runtime.js"></script>\n</body>`;
    html = html.replace("</body>", injectTags);
    fs.writeFileSync(indexPath, html, "utf8");
    console.log("✔ تم ربط شاشة الترحيب و miqat-native-bridge.js و miqat-v3-runtime.js داخل www/index.html بنظافة تامة.");
  }
}

console.log("✔ اكتمل تنصيب Miqat v3 Clean Edition بنجاح تام!");
