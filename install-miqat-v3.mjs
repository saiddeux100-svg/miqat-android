/**
 * install-miqat-v3.mjs (Clean Edition + Adaptive Smart Widget)
 * سكربت تنصيب تلقائي صافٍ وموحّد لتطبيق ميقات:
 * 1) يركّب الـ 5 Widgets الأصلية + الويجت الذكي المتأقلم (شعار ميقات الدائري + تغيير اللون والشكل والشفافية) وإضافات الصوت والموقع والقرآن والويجت.
 * 2) يربط زر العودة الفعلي للهاتف (OnBackPressedCallback) في MainActivity.java مباشرة مع الواجهة.
 * 3) يحمّل ويدمج كامل القرآن الكريم بالخط العثماني (114 سورة / 6236 آية) + خط Amiri Quran داخل التطبيق للعمل دون إنترنت.
 * 4) يحقن جسر الأندرويد وملف التشغيل النظيف (الأذان، الـ GPS، الـ 5 Widgets، وتعديل مواقيت الصلاة بالدقائق مع تأثير الإلغاء الغباري) مرة واحدة فقط دون أي تكرار أو تراكم.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { execFileSync } from "child_process";

const SUPPORT_EMAIL = "saiddeux100@gmail.com";
const PRIVACY_POLICY_URL = "https://saiddeux100-svg.github.io/prayer-times/privacy-policy.html";
// كلمة مرور اختصار المطور (5 نقرات على شارة PRO) — تُحوَّل تلقائياً إلى بصمة SHA-256 داخل التطبيق
const WIDGET_DEV_PASSWORD = "toufik341971";
const WIDGET_DEV_PASSWORD_HASH = crypto.createHash("sha256").update(WIDGET_DEV_PASSWORD, "utf8").digest("hex");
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

function findNextXmlTag(str, fromIndex) {
  let i = fromIndex;
  while (i < str.length) {
    while (i < str.length && /\s/.test(str[i])) i++;
    if (str.startsWith("<?", i)) {
      const endDecl = str.indexOf("?>", i + 2);
      if (endDecl === -1) return null;
      i = endDecl + 2;
      continue;
    }
    if (str.startsWith("<!--", i)) {
      const endCmt = str.indexOf("-->", i + 4);
      if (endCmt === -1) return null;
      i = endCmt + 3;
      continue;
    }
    if (i >= str.length || str[i] !== "<" || str[i + 1] === "/") return null;
    let j = i + 1;
    while (j < str.length && /[A-Za-z0-9_.:-]/.test(str[j])) j++;
    const tagName = str.slice(i + 1, j);
    let inQuote = null;
    let k = j;
    while (k < str.length) {
      const ch = str[k];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else {
        if (ch === '"' || ch === "'") inQuote = ch;
        else if (ch === ">") break;
      }
      k++;
    }
    if (k >= str.length) return null;
    return {
      tagName,
      start: i,
      end: k + 1,
      fullTag: str.slice(i, k + 1),
      selfClosing: str[k - 1] === "/"
    };
  }
  return null;
}

function injectCircularLogoIntoLegacyWidget(xmlStr) {
  if (!xmlStr || xmlStr.includes("miqat_widget_logo")) return xmlStr;
  const root = findNextXmlTag(xmlStr, 0);
  if (!root || root.selfClosing) return xmlStr;

  const makeLogoIv = (sizeDp, marginEndDp, extraAttrs) => {
    const extra = extraAttrs ? `\n        ${extraAttrs}` : "";
    return (
      `\n    <ImageView\n` +
      `        android:id="@+id/iv_miqat_legacy_logo"\n` +
      `        android:layout_width="${sizeDp}dp"\n` +
      `        android:layout_height="${sizeDp}dp"\n` +
      `        android:layout_marginEnd="${marginEndDp}dp"\n` +
      `        android:contentDescription="Miqat"\n` +
      `        android:scaleType="fitCenter"\n` +
      `        android:src="@drawable/miqat_widget_logo"${extra} />\n`
    );
  };

  const compactHeader =
    `\n    <LinearLayout\n` +
    `        android:layout_width="match_parent"\n` +
    `        android:layout_height="wrap_content"\n` +
    `        android:layout_marginBottom="4dp"\n` +
    `        android:gravity="center_vertical"\n` +
    `        android:orientation="horizontal">\n` +
    `        <ImageView\n` +
    `            android:id="@+id/iv_miqat_legacy_logo"\n` +
    `            android:layout_width="22dp"\n` +
    `            android:layout_height="22dp"\n` +
    `            android:layout_marginEnd="6dp"\n` +
    `            android:contentDescription="Miqat"\n` +
    `            android:scaleType="fitCenter"\n` +
    `            android:src="@drawable/miqat_widget_logo" />\n` +
    `        <TextView\n` +
    `            android:layout_width="wrap_content"\n` +
    `            android:layout_height="wrap_content"\n` +
    `            android:text="ميقات"\n` +
    `            android:textColor="#FFFFFF"\n` +
    `            android:textSize="11sp"\n` +
    `            android:textStyle="bold" />\n` +
    `    </LinearLayout>\n`;

  if (root.tagName === "LinearLayout") {
    const rootVertical = /android:orientation\s*=\s*"vertical"/.test(root.fullTag);
    if (!rootVertical) {
      const logo = makeLogoIv(24, 5, 'android:layout_gravity="center_vertical"');
      return xmlStr.slice(0, root.end) + logo + xmlStr.slice(root.end);
    }

    const fc = findNextXmlTag(xmlStr, root.end);
    if (fc && fc.tagName === "LinearLayout" && !fc.selfClosing) {
      const fcIsVertical = /android:orientation\s*=\s*"vertical"/.test(fc.fullTag);
      const fcIsPrayerBox = /box_(fajr|dhuhr|asr|maghrib|isha)/.test(fc.fullTag);
      const gc = findNextXmlTag(xmlStr, fc.end);
      const gcIsPrayerBox = Boolean(gc && /box_(fajr|dhuhr|asr|maghrib|isha)/.test(gc.fullTag));
      if (!fcIsVertical && !fcIsPrayerBox && !gcIsPrayerBox) {
        const logo = makeLogoIv(22, 6, 'android:layout_gravity="center_vertical"');
        return xmlStr.slice(0, fc.end) + logo + xmlStr.slice(fc.end);
      }
    }

    if (fc && fc.tagName === "TextView" && !/tv_(fajr|dhuhr|asr|maghrib|isha)_time/.test(fc.fullTag)) {
      let fcEnd = -1;
      if (fc.selfClosing) {
        fcEnd = fc.end;
      } else {
        const closePos = xmlStr.indexOf("</TextView>", fc.end);
        if (closePos !== -1) fcEnd = closePos + "</TextView>".length;
      }
      if (fcEnd !== -1) {
        let tvBlock = xmlStr.slice(fc.start, fcEnd);
        tvBlock = tvBlock.replace(
          /android:layout_width\s*=\s*"match_parent"/,
          'android:layout_width="0dp"\n            android:layout_weight="1"'
        );
        const wrapped =
          `<LinearLayout\n` +
          `        android:layout_width="match_parent"\n` +
          `        android:layout_height="wrap_content"\n` +
          `        android:layout_marginBottom="4dp"\n` +
          `        android:gravity="center_vertical"\n` +
          `        android:orientation="horizontal">` +
          makeLogoIv(22, 6, 'android:layout_gravity="center_vertical"') +
          `        ${tvBlock}\n` +
          `    </LinearLayout>`;
        return xmlStr.slice(0, fc.start) + wrapped + xmlStr.slice(fcEnd);
      }
    }

    return xmlStr.slice(0, root.end) + compactHeader + xmlStr.slice(root.end);
  }

  if (root.tagName === "RelativeLayout") {
    const logo = makeLogoIv(22, 0, 'android:layout_alignParentTop="true"\n        android:layout_alignParentStart="true"\n        android:layout_margin="4dp"');
    return xmlStr.slice(0, root.end) + logo + xmlStr.slice(root.end);
  }

  if (root.tagName === "FrameLayout") {
    const logo = makeLogoIv(22, 0, 'android:layout_gravity="top|start"\n        android:layout_margin="4dp"');
    return xmlStr.slice(0, root.end) + logo + xmlStr.slice(root.end);
  }

  return xmlStr;
}

for (const w of widgetPreviewSpecs) {
  const srcLayoutPath = path.join(layoutDir, w.layout);
  const dstPreviewPath = path.join(layoutDir, `${w.preview}.xml`);
  const infoXmlPath = path.join(xmlDir, w.xml);

  if (fs.existsSync(srcLayoutPath)) {
    let origLay = fs.readFileSync(srcLayoutPath, "utf8");
    const withLogoLay = injectCircularLogoIntoLegacyWidget(origLay);
    if (withLogoLay !== origLay) {
      fs.writeFileSync(srcLayoutPath, withLogoLay, "utf8");
    }
    let lay = withLogoLay;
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
console.log("✔ تم حقن شعار ميقات الدائري وإنشاء معاينات الألوان (previewLayout) لجميع الـ 5 Widgets الأصلية.");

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

rgba_px = im.load()
samples = []
ring = max(2, side // 80)
for i in range(0, side, max(1, side // 40)):
    for r in range(ring):
        for pt in ((i, r), (i, side - 1 - r), (r, i), (side - 1 - r, i)):
            c = rgba_px[pt[0], pt[1]]
            if c[3] > 200:
                samples.append(c[:3])

if not samples:
    # احتياطي للشعار الدائري الشفاف الأطراف: أخذ عينات من محيط الدائرة الذهبي
    for dy in (int(side * 0.08), int(side * 0.92)):
        c = rgba_px[side // 2, dy]
        if c[3] > 200:
            samples.append(c[:3])
if not samples:
    samples = [(212, 160, 36)]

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
    remove_old_variants(os.path.join(res_dir, sub), {"ic_launcher_foreground", "ic_launcher_background", "miqat_widget_logo"})

nodpi_dir = os.path.join(res_dir, "drawable-nodpi")
os.makedirs(nodpi_dir, exist_ok=True)
remove_old_variants(nodpi_dir, {"ic_launcher_foreground", "ic_launcher_background", "miqat_media_art", "miqat_widget_logo"})
make_feathered_layer(im, 432, 0.78, None).save(os.path.join(nodpi_dir, "ic_launcher_foreground.png"), "PNG")
widget_logo_im = make_circle_icon(im.resize((192, 192), Image.Resampling.LANCZOS))
widget_logo_im.save(os.path.join(nodpi_dir, "miqat_widget_logo.png"), "PNG", optimize=True)
def make_wide_media_art(base_im, width, height, height_ratio, fill_bg):
    inner_size = max(1, int(round(height * height_ratio)))
    scaled = base_im.resize((inner_size, inner_size), Image.Resampling.LANCZOS).convert("RGBA")
    fade = max(2, int(round(inner_size * 0.08)))
    spx = scaled.load()
    for y in range(inner_size):
        dy = min(y, inner_size - 1 - y)
        ay = 1.0 if dy >= fade else (dy / fade)
        for x in range(inner_size):
            dx = min(x, inner_size - 1 - x)
            ax = 1.0 if dx >= fade else (dx / fade)
            f = min(ax, ay)
            if f < 1.0:
                r, g, b, a = spx[x, y]
                spx[x, y] = (r, g, b, int(round(a * f)))
    canvas = Image.new("RGBA", (width, height), fill_bg)
    off_x = (width - inner_size) // 2
    off_y = (height - inner_size) // 2
    canvas.alpha_composite(scaled, (off_x, off_y))
    return canvas.convert("RGB")

media_art = make_wide_media_art(im, 800, 400, 0.70, bg_rgba)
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

// ---------- 1c) توليد الويجت الذكي المتأقلم (PRO + فترة تجريبية + وضع مجاني وقفل كلي ذهبي مضبّب + ذهبي بنص داكن + شعار كبير) ----------
console.log("==> [1c/6] توليد الويجت الذكي المتأقلم الموحّد (MiqatAdaptiveWidget PRO)...");
(function installAdaptiveSmartWidget() {
  const resDir = path.join(ANDROID_MAIN, "res");
  const drawableDir = path.join(resDir, "drawable");
  const nodpiDir = path.join(resDir, "drawable-nodpi");
  const layDir = path.join(resDir, "layout");
  const xDir = path.join(resDir, "xml");
  const valuesDir = path.join(resDir, "values");
  const rawResDir = path.join(resDir, "raw");
  fs.mkdirSync(drawableDir, { recursive: true });
  fs.mkdirSync(rawResDir, { recursive: true });
  fs.mkdirSync(layDir, { recursive: true });
  fs.mkdirSync(xDir, { recursive: true });
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });

  // نسخ عرض الويجت الذكي المتحرك (widget_smart_demo.webp / .gif) تلقائياً إلى res/raw و WEB_DIR
  const demoCandidates = [
    path.resolve("widget-assets/widget_smart_demo.webp"),
    path.resolve("widget_smart_demo.webp"),
    path.resolve("widget-assets/widget_smart_demo.gif"),
    path.resolve("widget_smart_demo.gif")
  ];
  const foundDemo = demoCandidates.find((p) => fs.existsSync(p) && fs.statSync(p).size > 2000);
  if (foundDemo) {
    const ext = path.extname(foundDemo).toLowerCase();
    for (const oldExt of [".webp", ".gif"]) {
      const oldRaw = path.join(rawResDir, `widget_smart_demo${oldExt}`);
      if (fs.existsSync(oldRaw)) fs.unlinkSync(oldRaw);
    }
    fs.copyFileSync(foundDemo, path.join(rawResDir, `widget_smart_demo${ext}`));
    if (fs.existsSync(WEB_DIR)) {
      fs.copyFileSync(foundDemo, path.join(WEB_DIR, `widget_smart_demo${ext}`));
    }
    console.log(`✔ تم دمج عرض الويجت الذكي المتحرك: ${path.basename(foundDemo)}`);
  }

  // نصوص واضحة لقائمة الويجت توضّح أن الويجت ذكي ويدعم ميزات PRO مع فترة تجريبية
  
  // تعدد لغات اسم التطبيق على أندرويد (ميقات بالعربية، Miqat بالفرنسية والإنجليزية واللغات الأخرى)
  try {
    const baseStringsPath = path.join(valuesDir, "strings.xml");
    if (fs.existsSync(baseStringsPath)) {
      let baseStr = fs.readFileSync(baseStringsPath, "utf8");
      baseStr = baseStr.replace(/(<string\s+name="app_name">)[^<]*(<\/string>)/, "$1Miqat$2");
      baseStr = baseStr.replace(/(<string\s+name="title_activity_main">)[^<]*(<\/string>)/, "$1Miqat$2");
      fs.writeFileSync(baseStringsPath, baseStr, "utf8");
    }
    const locStringsSpecs = [
      { dir: "values-ar", name: "ميقات" },
      { dir: "values-ur", name: "ميقات" },
      { dir: "values-fa", name: "ميقات" },
      { dir: "values-fr", name: "Miqat" },
      { dir: "values-en", name: "Miqat" },
      { dir: "values-id", name: "Miqat" },
      { dir: "values-in", name: "Miqat" },
      { dir: "values-ms", name: "Miqat" },
      { dir: "values-tr", name: "Miqat" },
      { dir: "values-bn", name: "Miqat" },
      { dir: "values-de", name: "Miqat" },
      { dir: "values-es", name: "Miqat" },
      { dir: "values-ru", name: "Miqat" },
      { dir: "values-nl", name: "Miqat" },
      { dir: "values-it", name: "Miqat" },
      { dir: "values-sv", name: "Miqat" },
      { dir: "values-pt", name: "Miqat" },
      { dir: "values-bs", name: "Miqat" },
      { dir: "values-sq", name: "Miqat" },
      { dir: "values-sw", name: "Miqat" },
      { dir: "values-ha", name: "Miqat" },
      { dir: "values-so", name: "Miqat" },
      { dir: "values-uz", name: "Miqat" }
    ];
    for (const sp of locStringsSpecs) {
      const ld = path.join(resDir, sp.dir);
      fs.mkdirSync(ld, { recursive: true });
      fs.writeFileSync(
        path.join(ld, "strings.xml"),
        `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">${sp.name}</string>\n    <string name="title_activity_main">${sp.name}</string>\n</resources>\n`,
        "utf8"
      );
    }
    console.log("✔ تم ضبط اسم التطبيق متعدد اللغات في أندرويد (ميقات / Miqat).");
  } catch (e) {
    console.warn("⚠ تعذر كتابة ملفات strings.xml المترجمة:", e.message);
  }

  fs.writeFileSync(
    path.join(valuesDir, "miqat_widget_strings.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="miqat_smart_widget_label">ميقات — ويجت ذكي PRO (تشكيل وتلوين تلقائي)</string>
    <string name="miqat_smart_widget_desc">ويجت ذكي متأقلم لمواقيت الصلاة (ميزة PRO مجانية خلال الفترة التجريبية): يتحول تلقائياً بين العمودي والمربع والمستطيل والأفقي مع 12 لوناً</string>
</resources>
`,
    "utf8"
  );

  // ضمان وجود مورد miqat_widget_logo حتى في حال تعذر تشغيل Pillow
  const pngWidgetLogo = path.join(nodpiDir, "miqat_widget_logo.png");
  const xmlWidgetLogo = path.join(drawableDir, "miqat_widget_logo.xml");
  if (fs.existsSync(pngWidgetLogo)) {
    if (fs.existsSync(xmlWidgetLogo)) fs.unlinkSync(xmlWidgetLogo);
  } else {
    fs.writeFileSync(
      xmlWidgetLogo,
      `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="48dp"
    android:height="48dp"
    android:viewportWidth="48"
    android:viewportHeight="48">
    <path android:fillColor="#083B2B" android:pathData="M24,2 A22,22 0 1,1 23.99,2 Z" />
    <path android:strokeColor="#F5C842" android:strokeWidth="2.2" android:fillColor="#00000000" android:pathData="M24,3.5 A20.5,20.5 0 1,1 23.99,3.5 Z" />
    <path android:fillColor="#F5C842" android:pathData="M24,11 C19.5,15.5 16,19 16,24 L32,24 C32,19 28.5,15.5 24,11 Z M15,25 L33,25 L33,35 L27,35 L27,29 A3,3 0 0,0 21,29 L21,35 L15,35 Z" />
</vector>
`,
      "utf8"
    );
  }

  // إطار دائري متباين (أزرق ملكي داكن) حول صورة التطبيق في الويجت الذهبي لإبراز الشعار بوضوح
  fs.writeFileSync(
    path.join(drawableDir, "bg_mq_logo_ring_gold.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="oval">
    <gradient
        android:angle="135"
        android:startColor="#FF0D3B8E"
        android:endColor="#FF061A4A"
        android:type="linear" />
    <stroke android:width="1.5dp" android:color="#FF05153B" />
</shape>
`,
    "utf8"
  );

  // أيقونة القفل (للوضع المجاني بعد انتهاء الفترة التجريبية)
  fs.writeFileSync(
    path.join(drawableDir, "ic_mq_w_lock.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="18dp"
    android:height="18dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#0A2463"
        android:pathData="M18,8h-1V6c0,-2.76 -2.24,-5 -5,-5S7,3.24 7,6v2H6c-1.1,0 -2,0.9 -2,2v10c0,1.1 0.9,2 2,2h12c1.1,0 2,-0.9 2,-2V10C20,8.9 19.1,8 18,8zM12,17c-1.1,0 -2,-0.9 -2,-2s0.9,-2 2,-2 2,0.9 2,2 -0.9,2 -2,2zM15.1,8H8.9V6c0,-1.71 1.39,-3.1 3.1,-3.1s3.1,1.39 3.1,3.1v2z" />
</vector>
`,
    "utf8"
  );

  // أيقونة التخصيص (ترس صغير أنيق في الزاوية)
  fs.writeFileSync(
    path.join(drawableDir, "ic_mq_w_tune.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="20dp"
    android:height="20dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M19.14,12.94c0.04,-0.3 0.06,-0.61 0.06,-0.94 0,-0.32 -0.02,-0.64 -0.07,-0.94l2.03,-1.58c0.18,-0.14 0.23,-0.41 0.12,-0.61l-1.92,-3.32c-0.12,-0.22 -0.37,-0.29 -0.59,-0.22l-2.39,0.96c-0.5,-0.38 -1.03,-0.7 -1.62,-0.94L14.4,2.81c-0.04,-0.24 -0.24,-0.41 -0.48,-0.41h-3.84c-0.24,0 -0.43,0.17 -0.47,0.41L9.25,5.35C8.66,5.59 8.12,5.92 7.63,6.29L5.24,5.33c-0.22,-0.08 -0.47,0 -0.59,0.22L2.74,8.87C2.62,9.08 2.66,9.34 2.86,9.48l2.03,1.58C4.84,11.36 4.8,11.69 4.8,12s0.02,0.64 0.07,0.94l-2.03,1.58c-0.18,0.14 -0.23,0.41 -0.12,0.61l1.92,3.32c0.12,0.22 0.37,0.29 0.59,0.22l2.39,-0.96c0.5,0.38 1.03,0.7 1.62,0.94l0.36,2.54c0.05,0.24 0.24,0.41 0.48,0.41h3.84c0.24,0 0.44,-0.17 0.47,-0.41l0.36,-2.54c0.59,-0.24 1.13,-0.56 1.62,-0.94l2.39,0.96c0.22,0.08 0.47,0 0.59,-0.22l1.92,-3.32c0.12,-0.22 0.07,-0.47 -0.12,-0.61L19.14,12.94zM12,15.6c-1.98,0 -3.6,-1.62 -3.6,-3.6s1.62,-3.6 3.6,-3.6 3.6,1.62 3.6,3.6S13.98,15.6 12,15.6z" />
</vector>
`,
    "utf8"
  );

  // تنظيف خلفيات الويجت القديمة إن وُجدت
  if (fs.existsSync(drawableDir)) {
    for (const fn of fs.readdirSync(drawableDir)) {
      if (fn.startsWith("bg_mq_w_") && fn.endsWith(".xml")) {
        fs.unlinkSync(path.join(drawableDir, fn));
      }
    }
  }

  // 12 لوناً عصرياً بتدرّج ثلاثي حديث بدون أي إطار خارجي + خانة صلاة قادمة متدرجة وجذابة
  const themes = [
    { id: "gold",    s: "FFC8911E", c: "FFF6D36B", e: "FFB87D12", pAngle: 45,  ps: "FF051847", pc: "FF0E62E8", pe: "FF04143B" },
    { id: "blue",    s: "FF2563EB", c: "FF1D4ED8", e: "FF0F172A", pAngle: 45,  ps: "FF38BDF8", pc: "FF0284C7", pe: "FF0369A1" },
    { id: "emerald", s: "FF10B981", c: "FF065F46", e: "FF022C22", pAngle: 0,   ps: "FFFDE047", pc: "FFEAB308", pe: "FFCA8A04" },
    { id: "royal",   s: "FF4F46E5", c: "FF312E81", e: "FF17153B", pAngle: 0,   ps: "FFFBBF24", pc: "FFF59E0B", pe: "FFD97706" },
    { id: "orange",  s: "FFFB923C", c: "FFEA580C", e: "FF9A3412", pAngle: 0,   ps: "FF431407", pc: "FF7C2D12", pe: "FF9A3412" },
    { id: "green",   s: "FF22C55E", c: "FF15803D", e: "FF052E16", pAngle: 0,   ps: "FFFEF08A", pc: "FFEAB308", pe: "FFCA8A04" },
    { id: "coral",   s: "FFFB7185", c: "FFE11D48", e: "FF881337", pAngle: 0,   ps: "FF4C0519", pc: "FF881337", pe: "FF9F1239" },
    { id: "sky",     s: "FF38BDF8", c: "FF0284C7", e: "FF0C4A6E", pAngle: 0,   ps: "FF082F49", pc: "FF0369A1", pe: "FF075985" },
    { id: "night",   s: "FF1E293B", c: "FF0F172A", e: "FF020617", pAngle: 45,  ps: "FF38BDF8", pc: "FF2563EB", pe: "FF1D4ED8" },
    { id: "gray",    s: "FF64748B", c: "FF334155", e: "FF1E293B", pAngle: 0,   ps: "FFFDE047", pc: "FFEAB308", pe: "FFCA8A04" },
    { id: "black",   s: "FF18181B", c: "FF09090B", e: "FF000000", pAngle: 0,   ps: "FF10B981", pc: "FF059669", pe: "FF047857" },
    { id: "glass",   s: "990F172A", c: "881E293B", e: "99020617", pAngle: 45,  ps: "E60EA5E9", pc: "E62563EB", pe: "E61D4ED8" }
  ];

  for (const t of themes) {
    fs.writeFileSync(
      path.join(drawableDir, `bg_mq_w_${t.id}.xml`),
      `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient
        android:angle="135"
        android:startColor="#${t.s}"
        android:centerColor="#${t.c}"
        android:endColor="#${t.e}"
        android:type="linear" />
    <corners android:radius="22dp" />
</shape>
`,
      "utf8"
    );

    fs.writeFileSync(
      path.join(drawableDir, `pill_mq_w_${t.id}.xml`),
      `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient
        android:angle="${t.pAngle}"
        android:startColor="#${t.ps}"
        android:centerColor="#${t.pc}"
        android:endColor="#${t.pe}"
        android:type="linear" />
    <corners android:radius="14dp" />
</shape>
`,
      "utf8"
    );
  }

  const prayerSpecList = [
    { key: "fajr",    label: "الفجر",  sample: "05:31" },
    { key: "sunrise", label: "الشروق", sample: "07:02" },
    { key: "dhuhr",   label: "الظهر",  sample: "12:18" },
    { key: "asr",     label: "العصر",  sample: "15:22" },
    { key: "maghrib", label: "المغرب", sample: "17:43" },
    { key: "isha",    label: "العشاء", sample: "19:13" }
  ];

  // مولّد تخطيط الوضع العمودي / المربع / المستطيل:
  // الويجت الذهبي بنص أسود داكن واضح + صورة التطبيق كبيرة محاطة بإطار متباين + دعم التضبيب لوضع المجاني
  function buildVerticalWidgetXml(isBold, isPreviewGold) {
    const fontFamily = isBold ? "sans-serif" : "sans-serif-light";
    const textStyle = isBold ? "bold" : "normal";
    const rootBg = "@drawable/bg_mq_w_gold";
    const activePill = "@drawable/pill_mq_w_gold";
    const goldText = "#140E02";
    const goldAccent = "#0A2463";

    const smartBannerXml = isPreviewGold
      ? `
    <TextView
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="4dp"
        android:gravity="center"
        android:maxLines="1"
        android:text="PRO • ويجت ذكي قابل لتغيير الشكل واللون"
        android:textColor="#0A2463"
        android:textSize="10.5sp"
        android:fontFamily="sans-serif"
        android:textStyle="bold" />
`
      : "";

    const countdownElXml = isPreviewGold
      ? `        <TextView
            android:id="@+id/tv_countdown"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginEnd="6dp"
            android:fontFamily="${fontFamily}"
            android:includeFontPadding="false"
            android:layoutDirection="ltr"
            android:maxLines="1"
            android:text="-09:30"
            android:textColor="${goldAccent}"
            android:textDirection="ltr"
            android:textSize="13sp"
            android:textStyle="${textStyle}" />`
      : `        <Chronometer
            android:id="@+id/tv_countdown"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginEnd="6dp"
            android:fontFamily="${fontFamily}"
            android:includeFontPadding="false"
            android:layoutDirection="ltr"
            android:maxLines="1"
            android:text="-09:30"
            android:textColor="${goldAccent}"
            android:textDirection="ltr"
            android:textSize="13sp"
            android:textStyle="${textStyle}" />`;

    const rowsXml = prayerSpecList.map((p) => {
      const isHighlight = isPreviewGold && p.key === "fajr";
      const rowBgAttr = isHighlight ? `\n            android:background="${activePill}"` : "";
      const rowTxtColor = isHighlight ? "#FFFFFF" : goldText;
      return `    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="1"
        android:gravity="center_vertical"
        android:orientation="vertical"
        android:paddingTop="1dp"
        android:paddingBottom="1dp">

        <LinearLayout
            android:id="@+id/box_${p.key}"
            android:layout_width="match_parent"
            android:layout_height="match_parent"
            android:gravity="center_vertical"
            android:layoutDirection="ltr"
            android:orientation="horizontal"
            android:paddingStart="10dp"
            android:paddingTop="1dp"
            android:paddingEnd="10dp"
            android:paddingBottom="1dp"${rowBgAttr}>

            <TextView
                android:id="@+id/tv_${p.key}_time"
                android:layout_width="wrap_content"
                android:layout_height="match_parent"
                android:ellipsize="end"
                android:fontFamily="${fontFamily}"
                android:gravity="left|center_vertical"
                android:includeFontPadding="false"
                android:layoutDirection="ltr"
                android:maxLines="1"
                android:singleLine="true"
                android:text="${p.sample}"
                android:textColor="${rowTxtColor}"
                android:textDirection="ltr"
                android:textSize="13dp"
                android:textStyle="${textStyle}" />

            <ImageView
                android:id="@+id/iv_${p.key}_time_blur"
                android:layout_width="54dp"
                android:layout_height="18dp"
                android:contentDescription="@null"
                android:scaleType="fitStart"
                android:visibility="gone" />

            <TextView
                android:id="@+id/lbl_${p.key}"
                android:layout_width="0dp"
                android:layout_height="match_parent"
                android:layout_weight="1"
                android:ellipsize="end"
                android:fontFamily="${fontFamily}"
                android:gravity="right|center_vertical"
                android:includeFontPadding="false"
                android:maxLines="1"
                android:paddingStart="6dp"
                android:singleLine="true"
                android:text="${p.label}"
                android:textColor="${rowTxtColor}"
                android:textSize="13dp"
                android:textStyle="${textStyle}" />
        </LinearLayout>
    </LinearLayout>`;
    }).join("\n\n");

    return `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="${rootBg}"
    android:layoutDirection="ltr"
    android:orientation="vertical"
    android:paddingStart="12dp"
    android:paddingTop="10dp"
    android:paddingEnd="12dp"
    android:paddingBottom="10dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:layoutDirection="ltr"
        android:orientation="horizontal">

        <ImageButton
            android:id="@+id/btn_config"
            android:layout_width="28dp"
            android:layout_height="28dp"
            android:layout_marginEnd="4dp"
            android:background="@android:color/transparent"
            android:contentDescription="Customize"
            android:padding="4dp"
            android:scaleType="fitCenter"
            android:src="@drawable/ic_mq_w_tune"
            android:tint="${goldAccent}" />


        <ImageView
            android:id="@+id/iv_lock_badge"
            android:layout_width="17dp"
            android:layout_height="17dp"
            android:layout_marginEnd="4dp"
            android:contentDescription="PRO"
            android:scaleType="fitCenter"
            android:src="@drawable/ic_mq_w_lock"
            android:visibility="gone" />

${countdownElXml}

        <ImageView
            android:id="@+id/iv_countdown_blur"
            android:layout_width="64dp"
            android:layout_height="19dp"
            android:layout_marginEnd="6dp"
            android:contentDescription="@null"
            android:scaleType="fitStart"
            android:visibility="gone" />

        <TextView
            android:id="@+id/tv_city"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:ellipsize="end"
            android:fontFamily="${fontFamily}"
            android:gravity="right|center_vertical"
            android:includeFontPadding="false"
            android:maxLines="1"
            android:paddingStart="4dp"
            android:paddingEnd="8dp"
            android:text="مكة"
            android:textColor="${goldText}"
            android:textSize="15sp"
            android:textStyle="${textStyle}" />

        <ImageView
            android:id="@+id/iv_logo"
            android:layout_width="34dp"
            android:layout_height="34dp"
            android:background="@drawable/bg_mq_logo_ring_gold"
            android:contentDescription="Miqat"
            android:padding="2dp"
            android:scaleType="fitCenter"
            android:src="@drawable/miqat_widget_logo" />
    </LinearLayout>${smartBannerXml}

    <ImageView
        android:id="@+id/view_divider"
        android:layout_width="match_parent"
        android:layout_height="1dp"
        android:layout_marginTop="4dp"
        android:layout_marginBottom="3dp"
        android:background="#70140E02"
        android:contentDescription="@null" />

${rowsXml}

    <LinearLayout
        android:id="@+id/layout_theme_pager"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="2dp"
        android:gravity="center"
        android:layoutDirection="ltr"
        android:orientation="horizontal"
        android:visibility="gone">

        <TextView
            android:id="@+id/btn_prev_theme"
            android:layout_width="44dp"
            android:layout_height="24dp"
            android:gravity="center"
            android:includeFontPadding="false"
            android:text="‹"
            android:textColor="${goldAccent}"
            android:textSize="19dp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/tv_theme_dots"
            android:layout_width="0dp"
            android:layout_height="24dp"
            android:layout_weight="1"
            android:gravity="center"
            android:includeFontPadding="false"
            android:maxLines="1"
            android:text="● ○ ○"
            android:textColor="${goldAccent}"
            android:textSize="10dp" />

        <TextView
            android:id="@+id/btn_next_theme"
            android:layout_width="44dp"
            android:layout_height="24dp"
            android:gravity="center"
            android:includeFontPadding="false"
            android:text="›"
            android:textColor="${goldAccent}"
            android:textSize="19dp"
            android:textStyle="bold" />
    </LinearLayout>
</LinearLayout>
`;
  }

  // مولّد تخطيط الوضع الأفقي:
  // خانة الصلاة القادمة مضغوطة أنيقة في العلو (wrap_content) لتغطي الاسم والتوقيت مع مسافة قليلة فقط
  // + صورة التطبيق أكبر ما يمكن مع إطار متباين في الذهبي + دعم التضبيب لوضع المجاني
  function buildHorizontalWidgetXml(isBold) {
    const fontFamily = isBold ? "sans-serif" : "sans-serif-light";
    const textStyle = isBold ? "bold" : "normal";
    const goldText = "#140E02";
    const goldAccent = "#0A2463";

    const colsXml = prayerSpecList.map((p) => `        <LinearLayout
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:gravity="center"
            android:orientation="vertical"
            android:paddingStart="1dp"
            android:paddingEnd="1dp">

            <LinearLayout
                android:id="@+id/box_${p.key}"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:gravity="center"
                android:orientation="vertical"
                android:paddingStart="1dp"
                android:paddingTop="4dp"
                android:paddingEnd="1dp"
                android:paddingBottom="4dp">

                <TextView
                    android:id="@+id/lbl_${p.key}"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:ellipsize="end"
                    android:fontFamily="${fontFamily}"
                    android:gravity="center"
                    android:includeFontPadding="false"
                    android:maxLines="1"
                    android:singleLine="true"
                    android:text="${p.label}"
                    android:textColor="${goldText}"
                    android:textSize="11dp"
                    android:textStyle="${textStyle}" />

                <TextView
                    android:id="@+id/tv_${p.key}_time"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="2dp"
                    android:ellipsize="end"
                    android:fontFamily="${fontFamily}"
                    android:gravity="center"
                    android:includeFontPadding="false"
                    android:layoutDirection="ltr"
                    android:maxLines="1"
                    android:singleLine="true"
                    android:text="${p.sample}"
                    android:textColor="${goldText}"
                    android:textDirection="ltr"
                    android:textSize="12dp"
                    android:textStyle="${textStyle}" />

                <ImageView
                    android:id="@+id/iv_${p.key}_time_blur"
                    android:layout_width="38dp"
                    android:layout_height="14dp"
                    android:layout_marginTop="2dp"
                    android:contentDescription="@null"
                    android:scaleType="fitCenter"
                    android:visibility="gone" />
            </LinearLayout>
        </LinearLayout>`).join("\n\n");

    return `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:gravity="center_vertical"
    android:orientation="vertical">

<LinearLayout
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:background="@drawable/bg_mq_w_gold"
    android:layoutDirection="ltr"
    android:orientation="vertical"
    android:paddingStart="10dp"
    android:paddingTop="5dp"
    android:paddingEnd="10dp"
    android:paddingBottom="5dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:layoutDirection="ltr"
        android:orientation="horizontal">

        <ImageButton
            android:id="@+id/btn_config"
            android:layout_width="25dp"
            android:layout_height="25dp"
            android:layout_marginEnd="4dp"
            android:background="@android:color/transparent"
            android:contentDescription="Customize"
            android:padding="3dp"
            android:scaleType="fitCenter"
            android:src="@drawable/ic_mq_w_tune"
            android:tint="${goldAccent}" />


        <ImageView
            android:id="@+id/iv_lock_badge"
            android:layout_width="15dp"
            android:layout_height="15dp"
            android:layout_marginEnd="4dp"
            android:contentDescription="PRO"
            android:scaleType="fitCenter"
            android:src="@drawable/ic_mq_w_lock"
            android:visibility="gone" />

        <Chronometer
            android:id="@+id/tv_countdown"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginEnd="6dp"
            android:fontFamily="${fontFamily}"
            android:includeFontPadding="false"
            android:layoutDirection="ltr"
            android:maxLines="1"
            android:text="-09:30"
            android:textColor="${goldAccent}"
            android:textDirection="ltr"
            android:textSize="12sp"
            android:textStyle="${textStyle}" />

        <ImageView
            android:id="@+id/iv_countdown_blur"
            android:layout_width="56dp"
            android:layout_height="16dp"
            android:layout_marginEnd="6dp"
            android:contentDescription="@null"
            android:scaleType="fitStart"
            android:visibility="gone" />

        <TextView
            android:id="@+id/tv_city"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:ellipsize="end"
            android:fontFamily="${fontFamily}"
            android:gravity="right|center_vertical"
            android:includeFontPadding="false"
            android:maxLines="1"
            android:paddingStart="4dp"
            android:paddingEnd="8dp"
            android:text="مكة"
            android:textColor="${goldText}"
            android:textSize="14sp"
            android:textStyle="${textStyle}" />

        <ImageView
            android:id="@+id/iv_logo"
            android:layout_width="26dp"
            android:layout_height="26dp"
            android:background="@drawable/bg_mq_logo_ring_gold"
            android:contentDescription="Miqat"
            android:padding="1.5dp"
            android:scaleType="fitCenter"
            android:src="@drawable/miqat_widget_logo" />
    </LinearLayout>

    <ImageView
        android:id="@+id/view_divider"
        android:layout_width="match_parent"
        android:layout_height="1dp"
        android:layout_marginTop="3dp"
        android:layout_marginBottom="3dp"
        android:background="#70140E02"
        android:contentDescription="@null" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:baselineAligned="false"
        android:gravity="center_vertical"
        android:layoutDirection="rtl"
        android:orientation="horizontal">

${colsXml}
    </LinearLayout>

    <LinearLayout
        android:id="@+id/layout_theme_pager"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="2dp"
        android:gravity="center"
        android:layoutDirection="ltr"
        android:orientation="horizontal"
        android:visibility="gone">

        <TextView
            android:id="@+id/btn_prev_theme"
            android:layout_width="44dp"
            android:layout_height="24dp"
            android:gravity="center"
            android:includeFontPadding="false"
            android:text="‹"
            android:textColor="${goldAccent}"
            android:textSize="18sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/tv_theme_dots"
            android:layout_width="0dp"
            android:layout_height="24dp"
            android:layout_weight="1"
            android:gravity="center"
            android:includeFontPadding="false"
            android:maxLines="1"
            android:text="● ○ ○"
            android:textColor="${goldAccent}"
            android:textSize="9.5sp" />

        <TextView
            android:id="@+id/btn_next_theme"
            android:layout_width="44dp"
            android:layout_height="24dp"
            android:gravity="center"
            android:includeFontPadding="false"
            android:text="›"
            android:textColor="${goldAccent}"
            android:textSize="18sp"
            android:textStyle="bold" />
    </LinearLayout>
</LinearLayout>
</LinearLayout>
`;
  }

  // كتابة ملفات التخطيط الأربعة (عمودي/مربع/مستطيل + أفقي × خط رقيق/خشن) + معاينة القائمة باللون الذهبي
  fs.writeFileSync(path.join(layDir, "widget_miqat_adaptive_vertical_thin.xml"), buildVerticalWidgetXml(false, false), "utf8");
  fs.writeFileSync(path.join(layDir, "widget_miqat_adaptive_vertical_bold.xml"), buildVerticalWidgetXml(true, false), "utf8");
  fs.writeFileSync(path.join(layDir, "widget_miqat_adaptive_horizontal_thin.xml"), buildHorizontalWidgetXml(false), "utf8");
  fs.writeFileSync(path.join(layDir, "widget_miqat_adaptive_horizontal_bold.xml"), buildHorizontalWidgetXml(true), "utf8");
  fs.writeFileSync(path.join(layDir, "widget_preview_adaptive.xml"), buildVerticalWidgetXml(false, true), "utf8");

  for (const oldLay of [
    "widget_miqat_adaptive_strip.xml",
    "widget_miqat_adaptive_wide.xml",
    "widget_miqat_adaptive_square.xml",
    "widget_miqat_adaptive_vertical.xml"
  ]) {
    const pOld = path.join(layDir, oldLay);
    if (fs.existsSync(pOld)) fs.unlinkSync(pOld);
  }

  // ملف تعريف الويجت الذكي الموحّد
  fs.writeFileSync(
    path.join(xDir, "widget_info_adaptive.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:configure="com.miqat.app.MiqatWidgetConfigActivity"
    android:description="@string/miqat_smart_widget_desc"
    android:initialLayout="@layout/widget_miqat_adaptive_vertical_thin"
    android:minHeight="40dp"
    android:minResizeHeight="40dp"
    android:minResizeWidth="110dp"
    android:minWidth="110dp"
    android:previewLayout="@layout/widget_preview_adaptive"
    android:resizeMode="horizontal|vertical"
    android:targetCellHeight="3"
    android:targetCellWidth="3"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen"
    android:widgetFeatures="reconfigurable" />
`,
    "utf8"
  );

  // فئة مزوّد الويجت المتأقلم (MiqatAdaptiveWidgetProvider.java)
  // تتضمن: نظام الفترة التجريبية PRO + تضبيب حقيقي بالـ Bitmap للوضع المجاني والقفل الكلي باللون الذهبي مع إبقاء الصلاة القادمة تعمل طبيعياً
  fs.writeFileSync(
    path.join(JAVA_PKG_DIR, "MiqatAdaptiveWidgetProvider.java"),
    `package com.miqat.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Calendar;
import java.util.Locale;

public class MiqatAdaptiveWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_DATA = "miqat_adaptive_widget_data";
    public static final String PREFS_CFG = "miqat_adaptive_widget_prefs";
    public static final String ACTION_CYCLE_THEME = "com.miqat.app.ACTION_ADAPTIVE_CYCLE_THEME";
    public static final String ACTION_PREV_THEME = "com.miqat.app.ACTION_ADAPTIVE_PREV_THEME";
    public static final int DEFAULT_TRIAL_DAYS = 60;
    public static final int DEFAULT_STAGE2_DAYS = 60;
    public static final String DEFAULT_DEV_PASS_HASH = "${WIDGET_DEV_PASSWORD_HASH}";

    public static void setPendingPinTheme(Context ctx, String themeId) {
        if (ctx == null) return;
        SharedPreferences.Editor ed = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).edit();
        if (themeId == null || themeId.trim().isEmpty()) {
            ed.remove("pending_pin_theme").remove("pending_pin_ts");
        } else {
            ed.putString("pending_pin_theme", normalizeThemesCsv(themeId))
              .putLong("pending_pin_ts", System.currentTimeMillis());
        }
        ed.apply();
    }

    private static void consumePendingPinThemeIfNeeded(Context ctx, int appWidgetId) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE);
        if (sp.contains("themes_" + appWidgetId)) return;
        String pending = sp.getString("pending_pin_theme", "");
        long ts = sp.getLong("pending_pin_ts", 0L);
        if (pending != null && !pending.isEmpty() && (System.currentTimeMillis() - ts) < 35000L) {
            String first = pending.split(",")[0];
            sp.edit()
              .putString("themes_" + appWidgetId, pending)
              .putString("theme_" + appWidgetId, first)
              .putInt("theme_idx_" + appWidgetId, 0)
              .remove("pending_pin_theme")
              .remove("pending_pin_ts")
              .apply();
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (context == null || intent == null) return;
        String act = intent.getAction();
        if (ACTION_CYCLE_THEME.equals(act) || ACTION_PREV_THEME.equals(act)) {
            int delta = ACTION_PREV_THEME.equals(act) ? -1 : 1;
            int wid = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            if (wid != AppWidgetManager.INVALID_APPWIDGET_ID) {
                advanceThemeIndex(context, wid, delta, true);
                updateSingleWidget(context, AppWidgetManager.getInstance(context), wid, null);
            } else {
                updateAllWidgets(context);
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        for (int id : appWidgetIds) {
            consumePendingPinThemeIfNeeded(context, id);
            advanceThemeIndex(context, id, 1, false);
            updateSingleWidget(context, appWidgetManager, id, null);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        updateSingleWidget(context, appWidgetManager, appWidgetId, newOptions);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        super.onDeleted(context, appWidgetIds);
        if (appWidgetIds == null) return;
        SharedPreferences.Editor ed = context.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).edit();
        for (int id : appWidgetIds) {
            ed.remove("theme_" + id);
            ed.remove("font_" + id);
        }
        ed.apply();
    }

    public static void updateAllWidgets(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, MiqatAdaptiveWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            if (ids != null) {
                for (int id : ids) {
                    updateSingleWidget(context, mgr, id, null);
                }
            }
            String[] extraProviders = new String[] {
                context.getPackageName() + ".MiqatWidgetClassicProvider",
                context.getPackageName() + ".MiqatWidgetSoftProvider"
            };
            for (String clsName : extraProviders) {
                try {
                    Class<?> pCls = Class.forName(clsName);
                    int[] pIds = mgr.getAppWidgetIds(new ComponentName(context, pCls));
                    if (pIds != null && pIds.length > 0) {
                        Intent upd = new Intent(context, pCls);
                        upd.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
                        upd.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, pIds);
                        context.sendBroadcast(upd);
                    }
                } catch (Throwable ignored) {}
            }
        } catch (Exception ignored) {}
    }

    public static String normalizeThemesCsv(String csv) {
        if (csv == null || csv.trim().isEmpty()) return "gold";
        String[] parts = csv.split(",");
        StringBuilder sb = new StringBuilder();
        for (String raw : parts) {
            String t = raw == null ? "" : raw.trim().toLowerCase(Locale.US);
            if (t.isEmpty()) continue;
            if (sb.indexOf("," + t + ",") >= 0) continue;
            if (sb.length() == 0) sb.append(",");
            sb.append(t).append(",");
        }
        if (sb.length() <= 2) return "gold";
        return sb.substring(1, sb.length() - 1);
    }

    public static String[] getThemesList(Context ctx, int id) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE);
        String defCsv = sp.getString("default_themes", sp.getString("default_theme", "gold"));
        String csv = sp.getString("themes_" + id, sp.getString("theme_" + id, defCsv));
        return normalizeThemesCsv(csv).split(",");
    }

    public static void advanceThemeIndex(Context ctx, int id, int delta, boolean forceManual) {
        String[] list = getThemesList(ctx, id);
        if (list.length <= 1) return;
        SharedPreferences sp = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        long last = sp.getLong("theme_cycle_ts_" + id, 0L);
        if (!forceManual && (now - last) < 18L * 60L * 1000L) return;
        int cur = sp.getInt("theme_idx_" + id, 0);
        int next = ((cur + delta) % list.length + list.length) % list.length;
        sp.edit()
                .putInt("theme_idx_" + id, next)
                .putString("theme_" + id, list[next])
                .putLong("theme_cycle_ts_" + id, now)
                .apply();
    }

    public static void saveWidgetThemesList(Context context, int appWidgetId, String themesCsv, String fontWeight) {
        String norm = normalizeThemesCsv(themesCsv);
        String first = norm.split(",")[0];
        context.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).edit()
                .putString("themes_" + appWidgetId, norm)
                .putString("theme_" + appWidgetId, first)
                .putInt("theme_idx_" + appWidgetId, 0)
                .putString("font_" + appWidgetId, fontWeight)
                .putString("default_themes", norm)
                .putString("default_theme", first)
                .putString("default_font", fontWeight)
                .apply();
    }

    public static void saveDefaultWidgetThemesList(Context context, String themesCsv, String fontWeight) {
        String norm = normalizeThemesCsv(themesCsv);
        String first = norm.split(",")[0];
        SharedPreferences.Editor ed = context.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).edit();
        ed.putString("default_themes", norm)
          .putString("default_theme", first)
          .putString("default_font", fontWeight);
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, MiqatAdaptiveWidgetProvider.class));
            if (ids != null) {
                for (int id : ids) {
                    ed.putString("themes_" + id, norm)
                      .putString("theme_" + id, first)
                      .putInt("theme_idx_" + id, 0)
                      .putString("font_" + id, fontWeight);
                }
            }
        } catch (Exception ignored) {}
        ed.apply();
    }

    public static String getTheme(Context ctx, int id) {
        String[] list = getThemesList(ctx, id);
        SharedPreferences sp = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE);
        int idx = sp.getInt("theme_idx_" + id, 0);
        if (idx < 0 || idx >= list.length) idx = 0;
        return list[idx];
    }

    public static String getFontWeight(Context ctx, int id) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE);
        return sp.getString("font_" + id, sp.getString("default_font", "thin"));
    }

    // إدارة الفترة التجريبية وحالة PRO (تُضبط عن بُعد من ads.json أو من Google Play Billing لاحقاً)
    public static long getFirstInstallAt(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE);
        long saved = sp.getLong("first_install_at", 0L);
        if (saved > 0L) return saved;
        long ts = System.currentTimeMillis();
        try {
            PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            if (pi != null && pi.firstInstallTime > 0L) {
                ts = pi.firstInstallTime;
            }
        } catch (Exception ignored) {}
        sp.edit().putLong("first_install_at", ts).apply();
        return ts;
    }

    public static int getTrialDaysTotal(Context ctx) {
        int d = ctx.getSharedPreferences(PREFS_DATA, Context.MODE_PRIVATE).getInt("pro_trial_days", DEFAULT_TRIAL_DAYS);
        return Math.max(0, Math.min(365, d));
    }

    public static int getStage2DaysTotal(Context ctx) {
        int d = ctx.getSharedPreferences(PREFS_DATA, Context.MODE_PRIVATE).getInt("pro_stage2_days", DEFAULT_STAGE2_DAYS);
        return Math.max(0, Math.min(365, d));
    }

    public static boolean isProLockEnabled(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DATA, Context.MODE_PRIVATE).getBoolean("pro_lock_enabled", true);
    }

    public static boolean isFullLockEnabled(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DATA, Context.MODE_PRIVATE).getBoolean("pro_full_lock_enabled", true);
    }

    // حفظ أعلى وقت حقيقي وصل من الإنترنت (Date Header) لمنع تصفير العدّاد بإرجاع ساعة الهاتف للوراء
    public static void recordServerTimeMs(Context ctx, long serverNowMs) {
        if (ctx == null || serverNowMs < 1700000000000L) return;
        SharedPreferences sp = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE);
        long prevMax = sp.getLong("server_max_ts", 0L);
        long firstInstall = getFirstInstallAt(ctx);
        SharedPreferences.Editor ed = sp.edit();
        boolean changed = false;
        if (serverNowMs > prevMax) {
            ed.putLong("server_max_ts", serverNowMs);
            changed = true;
        }
        // إذا ثبّت المستخدم التطبيق وساعته مقدّمة للمستقبل للتحايل، يُصحَّح تاريخ التثبيت للوقت الحقيقي
        if (firstInstall > serverNowMs + 86400000L) {
            ed.putLong("first_install_at", serverNowMs);
            changed = true;
        }
        if (changed) ed.apply();
    }

    public static long getEffectiveNowMs(Context ctx) {
        long sysNow = System.currentTimeMillis();
        if (ctx == null) return sysNow;
        long srvMax = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).getLong("server_max_ts", 0L);
        return Math.max(sysNow, srvMax);
    }

    public static boolean isProSubscriber(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DATA, Context.MODE_PRIVATE).getBoolean("is_pro_user", false);
    }

    // وضع الاختبار المحلي (5 نقرات على PRO): 0 = طبيعي، 1 = المرحلة 2 (الصلاة القادمة واضحة)، 2 = المرحلة 3 (قفل كامل للتوقيت مع بقاء الخانة ملونة)
    public static int getTestLockStage(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE);
        int st = sp.getInt("test_lock_stage", -1);
        if (st >= 0) return st;
        return sp.getBoolean("test_force_free_lock", false) ? 1 : 0;
    }

    public static void setTestLockStage(Context ctx, int stage) {
        int safe = Math.max(0, Math.min(2, stage));
        ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).edit()
                .putInt("test_lock_stage", safe)
                .putBoolean("test_force_free_lock", safe >= 1)
                .apply();
    }

    // حماية وضع المطور (5 نقرات على PRO) ببصمة SHA-256 مع إمكانية التغيير محلياً أو عن بُعد عبر ads.json
    public static String sha256Hex(String input) {
        if (input == null) return "";
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format(Locale.US, "%02x", b & 0xff));
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    public static String getActiveDevPasswordHash(Context ctx) {
        String saved = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).getString("dev_pass_hash", "");
        if (saved != null && saved.length() == 64) {
            return saved.toLowerCase(Locale.US);
        }
        return DEFAULT_DEV_PASS_HASH;
    }

    public static boolean verifyDevPassword(Context ctx, String plainPassword) {
        if (plainPassword == null || plainPassword.isEmpty()) return false;
        String candidate = sha256Hex(plainPassword);
        String expected = getActiveDevPasswordHash(ctx);
        return !candidate.isEmpty() && candidate.equalsIgnoreCase(expected);
    }

    public static void saveLocalDevPassword(Context ctx, String newPlainPassword) {
        if (newPlainPassword == null || newPlainPassword.trim().length() < 4) return;
        String hash = sha256Hex(newPlainPassword.trim());
        if (hash.length() == 64) {
            ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).edit()
                    .putString("dev_pass_hash", hash)
                    .apply();
        }
    }

    public static void resetLocalDevPassword(Context ctx) {
        ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).edit()
                .remove("dev_pass_hash")
                .apply();
    }

    public static void applyRemoteDevPassword(Context ctx, String remotePlain, String remoteHash) {
        String nextHash = "";
        if (remoteHash != null && remoteHash.trim().length() == 64) {
            nextHash = remoteHash.trim().toLowerCase(Locale.US);
        } else if (remotePlain != null && remotePlain.trim().length() >= 4) {
            nextHash = sha256Hex(remotePlain.trim());
        }
        if (nextHash.length() != 64) return;
        SharedPreferences sp = ctx.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE);
        String lastRemote = sp.getString("last_remote_dev_pass_hash", "");
        if (!nextHash.equalsIgnoreCase(lastRemote)) {
            sp.edit()
              .putString("last_remote_dev_pass_hash", nextHash)
              .putString("dev_pass_hash", nextHash)
              .apply();
        }
    }

    public static int getRemainingTrialDays(Context ctx) {
        int totalDays = getTrialDaysTotal(ctx);
        if (totalDays <= 0) return 0;
        long start = getFirstInstallAt(ctx);
        long totalMs = (long) totalDays * 24L * 3600L * 1000L;
        long elapsed = Math.max(0L, getEffectiveNowMs(ctx) - start);
        if (elapsed >= totalMs) return 0;
        return (int) Math.ceil((double) (totalMs - elapsed) / (24.0 * 3600.0 * 1000.0));
    }

    // الأيام المتبقية في الفترة التجريبية الثانية (لتوقيت الصلاة القادمة قبل قفله بالكامل)
    public static int getRemainingStage2Days(Context ctx) {
        int stage2Days = getStage2DaysTotal(ctx);
        if (stage2Days <= 0) return 0;
        long start = getFirstInstallAt(ctx);
        long stage1Ms = (long) getTrialDaysTotal(ctx) * 24L * 3600L * 1000L;
        long stage2Ms = (long) stage2Days * 24L * 3600L * 1000L;
        long elapsed = Math.max(0L, getEffectiveNowMs(ctx) - start);
        if (elapsed <= stage1Ms) return stage2Days;
        long totalBothMs = stage1Ms + stage2Ms;
        if (elapsed >= totalBothMs) return 0;
        return (int) Math.ceil((double) (totalBothMs - elapsed) / (24.0 * 3600.0 * 1000.0));
    }

    // 0 = PRO / الفترة التجريبية الأولى (مفتوح بالكامل)
    // 1 = الفترة التجريبية الثانية (ذهبي + تضبيب العداد وبقية المواقيت مع إبقاء توقيت الصلاة القادمة واضحاً)
    // 2 = القفل الكامل للتوقيت (ذهبي + تضبيب حتى توقيت الصلاة القادمة مع إبقاء خانتها ملونة وباسم الصلاة)
    public static int getWidgetLockStage(Context ctx) {
        int testStage = getTestLockStage(ctx);
        if (testStage == 1 || testStage == 2) return testStage;
        if (isProSubscriber(ctx)) return 0;
        if (!isProLockEnabled(ctx)) return 0;
        if (getRemainingTrialDays(ctx) > 0) return 0;
        if (isFullLockEnabled(ctx) && getRemainingStage2Days(ctx) <= 0) return 2;
        return 1;
    }

    public static boolean isFreeLockedMode(Context ctx) {
        return getWidgetLockStage(ctx) >= 1;
    }

    // توليد صورة نص مضبّب بشكل احترافي وواقعي يعمل على جميع إصدارات أندرويد وسامسونج
    public static Bitmap createBlurredTextBitmap(String sampleText, int widthPx, int heightPx, int color) {
        int w = Math.max(48, widthPx);
        int h = Math.max(18, heightPx);
        Bitmap src = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(src);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(color);
        p.setAlpha(210);
        p.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        p.setTextAlign(Paint.Align.CENTER);
        p.setTextSize(h * 0.72f);
        Paint.FontMetrics fm = p.getFontMetrics();
        float y = (h - fm.ascent - fm.descent) / 2f;
        canvas.drawText(sampleText, w / 2f, y, p);

        // تمريرتان من التصغير والتكبير بالترشيح الثنائي لإنتاج تضبيب زجاجي ناعم وواضح تماماً
        int dw1 = Math.max(10, Math.round(w * 0.19f));
        int dh1 = Math.max(5, Math.round(h * 0.24f));
        Bitmap s1 = Bitmap.createScaledBitmap(src, dw1, dh1, true);
        src.recycle();

        Bitmap u1 = Bitmap.createScaledBitmap(s1, Math.max(24, w / 2), Math.max(10, h / 2), true);
        s1.recycle();

        int dw2 = Math.max(9, Math.round(w * 0.17f));
        int dh2 = Math.max(5, Math.round(h * 0.22f));
        Bitmap s2 = Bitmap.createScaledBitmap(u1, dw2, dh2, true);
        u1.recycle();

        Bitmap out = Bitmap.createScaledBitmap(s2, w, h, true);
        s2.recycle();
        return out;
    }

    public static boolean isRtlLang(String lang) {
        return "ar".equals(lang) || "ur".equals(lang) || "fa".equals(lang);
    }

    public static String[] getPrayerLabelsForLang(String lang) {
        if ("ar".equals(lang)) return new String[] { "الفجر", "الشروق", "الظهر", "العصر", "المغرب", "العشاء" };
        if ("fr".equals(lang)) return new String[] { "Fajr", "Chorouq", "Dhuhr", "Asr", "Maghrib", "Isha" };
        if ("id".equals(lang)) return new String[] { "Subuh", "Syuruq", "Dzuhur", "Ashar", "Maghrib", "Isya" };
        if ("ms".equals(lang)) return new String[] { "Subuh", "Syuruk", "Zohor", "Asar", "Maghrib", "Isyak" };
        if ("tr".equals(lang)) return new String[] { "İmsak", "Güneş", "Öğle", "İkindi", "Akşam", "Yatsı" };
        if ("ur".equals(lang)) return new String[] { "فجر", "طلوعِ آفتاب", "ظہر", "عصر", "مغرب", "عشاء" };
        if ("bn".equals(lang)) return new String[] { "ফজর", "সূর্যোদয়", "যোহর", "আসর", "মাগরিব", "ইশা" };
        if ("fa".equals(lang)) return new String[] { "صبح", "طلوع آفتاب", "ظهر", "عصر", "مغرب", "عشاء" };
        if ("de".equals(lang)) return new String[] { "Fadschr", "Sonnenaufgang", "Dhuhr", "Asr", "Maghrib", "Ischa" };
        if ("es".equals(lang)) return new String[] { "Fajr", "Amanecer", "Dhuhr", "Asr", "Maghrib", "Isha" };
        if ("ru".equals(lang)) return new String[] { "Фаджр", "Восход", "Зухр", "Аср", "Магриб", "Иша" };
        if ("nl".equals(lang)) return new String[] { "Fadjr", "Zonsopgang", "Dhuhr", "Asr", "Maghrib", "Isha" };
        if ("it".equals(lang)) return new String[] { "Fajr", "Alba", "Dhuhr", "Asr", "Maghrib", "Isha" };
        if ("sv".equals(lang)) return new String[] { "Fajr", "Soluppgång", "Dhuhr", "Asr", "Maghrib", "Isha" };
        if ("pt".equals(lang)) return new String[] { "Fajr", "Nascer", "Dhuhr", "Asr", "Maghrib", "Isha" };
        if ("bs".equals(lang)) return new String[] { "Zora", "Izlazak", "Podne", "Ikindija", "Akšam", "Jacija" };
        if ("sq".equals(lang)) return new String[] { "Sabahu", "Lindja", "Dreka", "Ikindia", "Akshami", "Jacia" };
        if ("sw".equals(lang)) return new String[] { "Alfajiri", "Machweo", "Adhuhuri", "Alasiri", "Magharibi", "Isha" };
        if ("ha".equals(lang)) return new String[] { "Asuba", "Rana", "Azahar", "La'asar", "Magariba", "Isha'i" };
        if ("so".equals(lang)) return new String[] { "Subax", "Qorrax", "Duhur", "Casar", "Maqrib", "Cishaa" };
        if ("uz".equals(lang)) return new String[] { "Bomdod", "Quyosh", "Peshin", "Asr", "Shom", "Xufton" };
        return new String[] { "Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha" };
    }

    // استخراج اسم البلدة وحدها دون أي تفاصيل إضافية (مثل: مكة، منصورة)
    public static String extractShortTownName(String rawCity, String lang) {
        String fallback = "ar".equals(lang) ? "مكة" : "Makkah";
        if (rawCity == null) return fallback;
        String s = rawCity.trim();
        if (s.isEmpty()) return fallback;

        while (true) {
            int p1 = s.indexOf('(');
            int p2 = p1 >= 0 ? s.indexOf(')', p1) : -1;
            if (p1 >= 0 && p2 > p1) {
                s = (s.substring(0, p1) + " " + s.substring(p2 + 1)).trim();
            } else {
                break;
            }
        }

        String[] seps = new String[] { "،", ",", " - ", " – ", " — ", "-", "|", "/" };
        for (String sep : seps) {
            int idx = s.indexOf(sep);
            if (idx > 0) {
                String first = s.substring(0, idx).trim();
                if (!first.isEmpty()) s = first;
            }
        }

        String[] prefixes = new String[] {
            "بلدية ", "دائرة ", "ولاية ", "مدينة ",
            "Commune de ", "Commune d'", "Wilaya de ", "Wilaya d'", "Daïra de ",
            "City of ", "Province of "
        };
        for (String pref : prefixes) {
            if (s.length() > pref.length() && s.regionMatches(true, 0, pref, 0, pref.length())) {
                s = s.substring(pref.length()).trim();
            }
        }

        if ("مكة المكرمة".equals(s) || "مكه المكرمه".equals(s) || s.startsWith("مكة ")) {
            return "مكة";
        }
        if ("المدينة المنورة".equals(s) || "المدينه المنوره".equals(s)) {
            return "المدينة";
        }
        String low = s.toLowerCase(Locale.US);
        if (low.startsWith("makkah") || low.startsWith("mecca") || low.startsWith("la mecque")) {
            return "ar".equals(lang) ? "مكة" : ("fr".equals(lang) ? "La Mecque" : "Makkah");
        }

        return s.isEmpty() ? fallback : s;
    }

    private static float clamp(float val, float minVal, float maxVal) {
        return Math.max(minVal, Math.min(maxVal, val));
    }

    // تحديد وضع الشكل تلقائياً بالكامل حسب أبعاد التشكيل التي يسحبها المستخدم
    private static boolean resolveAutoIsHorizontal(int effW, int effH) {
        int w = effW > 0 ? effW : 240;
        int h = effH > 0 ? effH : 220;
        float ratio = (float) w / (float) h;
        if (h <= 145 && w >= 185) return true;
        return ratio >= 1.78f;
    }

    private static int parseMinutes(String hhmm) {
        if (hhmm == null) return -1;
        String clean = hhmm.trim().split(" ")[0];
        String[] parts = clean.split(":");
        if (parts.length < 2) return -1;
        try {
            return Integer.parseInt(parts[0]) * 60 + Integer.parseInt(parts[1]);
        } catch (Exception e) {
            return -1;
        }
    }

    private static int dp(Context ctx, int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, ctx.getResources().getDisplayMetrics()));
    }

    // ألوان النصوص والفاصل ونص خانة الصلاة القادمة المتدرجة لكل ثيم عصري (12 لوناً)
    // الترتيب: [primaryTxt, mutedTxt, accentTxt, dividerColor, pillTxt]
    public static int[] resolveThemePalette(String theme) {
        if ("blue".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#DBEAFE"),
                Color.parseColor("#7DD3FC"),
                Color.parseColor("#33FFFFFF"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("emerald".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#D1FAE5"),
                Color.parseColor("#FDE047"),
                Color.parseColor("#33FFFFFF"),
                Color.parseColor("#052E16")
            };
        } else if ("royal".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#E0E7FF"),
                Color.parseColor("#FDE68A"),
                Color.parseColor("#33FFFFFF"),
                Color.parseColor("#1E1B4B")
            };
        } else if ("orange".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#FFEDD5"),
                Color.parseColor("#FEF08A"),
                Color.parseColor("#33FFFFFF"),
                Color.parseColor("#FFFBEB")
            };
        } else if ("green".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#DCFCE7"),
                Color.parseColor("#FEF08A"),
                Color.parseColor("#33FFFFFF"),
                Color.parseColor("#052E16")
            };
        } else if ("coral".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#FFE4E6"),
                Color.parseColor("#FEF08A"),
                Color.parseColor("#33FFFFFF"),
                Color.parseColor("#FFF1F2")
            };
        } else if ("sky".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#E0F2FE"),
                Color.parseColor("#FEF08A"),
                Color.parseColor("#33FFFFFF"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("night".equals(theme)) {
            return new int[] {
                Color.parseColor("#F8FAFC"),
                Color.parseColor("#94A3B8"),
                Color.parseColor("#38BDF8"),
                Color.parseColor("#2AFFFFFF"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("gray".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#E2E8F0"),
                Color.parseColor("#FDE047"),
                Color.parseColor("#30FFFFFF"),
                Color.parseColor("#0F172A")
            };
        } else if ("black".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#A1A1AA"),
                Color.parseColor("#34D399"),
                Color.parseColor("#28FFFFFF"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("glass".equals(theme)) {
            return new int[] {
                Color.parseColor("#FFFFFF"),
                Color.parseColor("#E2E8F0"),
                Color.parseColor("#7DD3FC"),
                Color.parseColor("#36FFFFFF"),
                Color.parseColor("#FFFFFF")
            };
        } else {
            // gold (الافتراضي — كتابة سوداء داكنة عالية الوضوح + عداد أزرق ملكي + خانة الصلاة القادمة بنص أبيض ناصع)
            return new int[] {
                Color.parseColor("#140E02"),
                Color.parseColor("#2E2105"),
                Color.parseColor("#0A2463"),
                Color.parseColor("#70140E02"),
                Color.parseColor("#FFFFFF")
            };
        }
    }

    public static void updateSingleWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        updateSingleWidget(context, mgr, appWidgetId, null);
    }

    public static void updateSingleWidget(Context context, AppWidgetManager mgr, int appWidgetId, Bundle passedOpts) {
        try {
            SharedPreferences data = context.getSharedPreferences(PREFS_DATA, Context.MODE_PRIVATE);
            String[] times = new String[] {
                data.getString("fajr", "05:31"),
                data.getString("sunrise", "07:02"),
                data.getString("dhuhr", "12:18"),
                data.getString("asr", "15:22"),
                data.getString("maghrib", "17:43"),
                data.getString("isha", "19:13")
            };
            String lang = data.getString("lang", "ar");
            String city = extractShortTownName(data.getString("city", "مكة"), lang);

            String[] labels = getPrayerLabelsForLang(lang);

            Calendar now = Calendar.getInstance();
            int nowSec = now.get(Calendar.HOUR_OF_DAY) * 3600 + now.get(Calendar.MINUTE) * 60 + now.get(Calendar.SECOND);
            int nextIdx = 0;
            long remSec = 0;
            boolean foundToday = false;
            for (int i = 0; i < 6; i++) {
                int m = parseMinutes(times[i]);
                if (m >= 0 && m * 60 > nowSec) {
                    nextIdx = i;
                    remSec = (long) m * 60L - nowSec;
                    foundToday = true;
                    break;
                }
            }
            if (!foundToday) {
                nextIdx = 0;
                int fajrM = parseMinutes(times[0]);
                int fajrSec = fajrM >= 0 ? fajrM * 60 : 5 * 3600 + 30 * 60;
                remSec = (24L * 3600L - nowSec) + fajrSec;
            }

            int lockStage = getWidgetLockStage(context);
            boolean freeLocked = lockStage >= 1;
            boolean fullTimeLocked = lockStage >= 2;
            // في الوضع المجاني والقفل الكلي (بعد انتهاء التجربة الأولى) يكون اللون ذهبياً والخط رقيقاً افتراضياً
            String theme = freeLocked ? "gold" : getTheme(context, appWidgetId);
            String fontWeight = freeLocked ? "thin" : getFontWeight(context, appWidgetId);
            boolean isBold = "bold".equals(fontWeight);

            Bundle opts = passedOpts != null ? passedOpts : mgr.getAppWidgetOptions(appWidgetId);
            int minW = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) : 0;
            int maxW = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0) : 0;
            int minH = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) : 0;
            int maxH = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0) : 0;

            boolean isLand = context.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
            int effW = isLand ? (maxW > 0 ? maxW : minW) : (minW > 0 ? minW : maxW);
            int effH = isLand ? (minH > 0 ? minH : maxH) : (maxH > 0 ? maxH : minH);
            if (effW <= 0) effW = 240;
            if (effH <= 0) effH = 220;

            boolean isHorizontal = resolveAutoIsHorizontal(effW, effH);

            int layoutId;
            if (isHorizontal) {
                layoutId = isBold
                        ? R.layout.widget_miqat_adaptive_horizontal_bold
                        : R.layout.widget_miqat_adaptive_horizontal_thin;
            } else {
                layoutId = isBold
                        ? R.layout.widget_miqat_adaptive_vertical_bold
                        : R.layout.widget_miqat_adaptive_vertical_thin;
            }

            RemoteViews rv = new RemoteViews(context.getPackageName(), layoutId);

            String bgName = "bg_mq_w_" + theme;
            int bgResId = context.getResources().getIdentifier(bgName, "drawable", context.getPackageName());
            if (bgResId == 0) bgResId = R.drawable.bg_mq_w_gold;
            rv.setInt(R.id.widget_root, "setBackgroundResource", bgResId);

            // معرفة ما إذا كان شريط نقاط التبديل السفلي ظاهراً قبل حساب مقاسات الخط لمنع قصّ أي نص
            String[] multiList = getThemesList(context, appWidgetId);
            boolean showPager = !freeLocked && multiList.length > 1;

            // حساب حجم الخط والهوامش أوتوماتيكياً بوحدة DIP حسب أبعاد وشكل الويجت الحقيقي
            float cityDp;
            float countDp;
            float lblDp;
            float timeDp;
            int padH;
            int padV;
            int rowPadH = 10;
            int rowPadV = 2;

            if (isHorizontal) {
                padH = Math.round(clamp(effW * 0.025f, 6f, 12f));
                padV = Math.round(clamp(effH * 0.036f, 4f, 7f));
                float pagerH = showPager ? 26f : 0f;
                float usableH = Math.max(36f, effH * 0.94f - (padV * 2f) - 28f - 7f - pagerH);
                float colW = Math.max(30f, (effW - padH * 2f - 6f) / 6f);
                float dpByColW = colW / 3.75f;
                float dpByH = usableH / 3.15f;
                timeDp = clamp(Math.min(dpByColW, dpByH), 8.5f, 16.5f);
                lblDp = clamp(timeDp * 0.88f, 8.0f, 14.5f);
                cityDp = clamp(Math.min((effW - 92f) / 8.5f, 16.0f), 10.0f, 16.0f);
                countDp = clamp(cityDp * 0.86f, 9.0f, 14.0f);
                rowPadH = 2;
                rowPadV = Math.round(clamp(usableH * 0.06f, 1f, 4f));
            } else {
                float aspect = (float) effW / (float) effH;
                boolean isNarrowVertical = aspect < 0.82f;
                if (aspect > 1.20f) {
                    padH = Math.round(clamp(effW * 0.044f, 9f, 16f));
                    padV = Math.round(clamp(effH * 0.024f, 5f, 10f));
                } else if (isNarrowVertical) {
                    padH = Math.round(clamp(effW * 0.032f, 6f, 11f));
                    padV = Math.round(clamp(effH * 0.024f, 6f, 11f));
                } else {
                    padH = Math.round(clamp(effW * 0.040f, 8f, 14f));
                    padV = Math.round(clamp(effH * 0.025f, 5f, 11f));
                }

                // خصم الارتفاع الحقيقي للترويسة (الشعار 34dp) والفاصل (8dp) وشريط النقاط السفلي (28dp عند ظهوره)
                float headerH = 36f;
                float dividerH = 8f;
                float pagerH = showPager ? 28f : 0f;
                float usableH = Math.max(78f, effH * 0.93f - (padV * 2f) - headerH - dividerH - pagerH);
                float rowH = Math.max(13f, usableH / 6f);

                rowPadH = isNarrowVertical
                        ? Math.round(clamp(effW * 0.028f, 5f, 10f))
                        : Math.round(clamp(effW * 0.036f, 7f, 14f));
                rowPadV = Math.round(clamp((rowH - 16f) * 0.12f, 0f, 4f));
                float netRowH = Math.max(11f, rowH - (rowPadV * 2f) - 2f);

                // ضمان تناسب الحروف العربية (مثل الشروق والمغرب) والأرقام مع الارتفاع والعرض دون قصّ، مع تكبير واضح في الشكل العمودي الضيق
                float dpByH = netRowH * 0.56f;
                float availRowW = Math.max(84f, effW - (padH * 2f) - (rowPadH * 2f) - (isNarrowVertical ? 6f : 10f));
                float dpByW = availRowW / (isNarrowVertical ? 7.0f : 8.6f);
                float prayerDp = clamp(Math.min(dpByH, dpByW), isNarrowVertical ? 13.0f : 9.0f, 19.5f);

                lblDp = prayerDp;
                timeDp = clamp(prayerDp * 1.02f, isNarrowVertical ? 13.0f : 9.0f, 20.0f);
                cityDp = clamp(Math.min(prayerDp * 1.04f, Math.max(10.5f, (effW - 104f) / 7.5f)), 10.5f, 19.0f);
                countDp = isNarrowVertical
                        ? clamp(Math.min(prayerDp * 0.85f, Math.max(11.5f, (effW - 76f) / 6.2f)), 11.5f, 15.0f)
                        : clamp(Math.min(prayerDp * 0.90f, Math.max(9.5f, (effW - 104f) / 8.8f)), 9.5f, 16.0f);
            }

            rv.setViewPadding(R.id.widget_root, dp(context, padH), dp(context, padV), dp(context, padH), dp(context, padV));

            int[] pal = resolveThemePalette(theme);
            int primaryTxt = pal[0];
            int mutedTxt = pal[1];
            int accentTxt = pal[2];
            int dividerColor = pal[3];
            int pillTxt = pal[4];

            // صورة التطبيق ظاهرة دائماً وبإطار دائري متباين (أزرق ملكي) في الويجت الذهبي
            rv.setViewVisibility(R.id.iv_logo, View.VISIBLE);
            if ("gold".equals(theme)) {
                int ringPad = dp(context, isHorizontal ? 2 : 2);
                rv.setInt(R.id.iv_logo, "setBackgroundResource", R.drawable.bg_mq_logo_ring_gold);
                rv.setViewPadding(R.id.iv_logo, ringPad, ringPad, ringPad, ringPad);
            } else {
                rv.setInt(R.id.iv_logo, "setBackgroundResource", android.R.color.transparent);
                rv.setViewPadding(R.id.iv_logo, 0, 0, 0, 0);
            }

            int ctrlTint = "gold".equals(theme) ? accentTxt : mutedTxt;
            rv.setInt(R.id.btn_config, "setColorFilter", ctrlTint);
            rv.setInt(R.id.iv_lock_badge, "setColorFilter", ctrlTint);
            rv.setViewVisibility(R.id.layout_theme_pager, showPager ? View.VISIBLE : View.GONE);
            if (showPager) {
                int curIdx = context.getSharedPreferences(PREFS_CFG, Context.MODE_PRIVATE).getInt("theme_idx_" + appWidgetId, 0);
                if (curIdx < 0 || curIdx >= multiList.length) curIdx = 0;
                StringBuilder dots = new StringBuilder();
                for (int d = 0; d < multiList.length; d++) {
                    if (d > 0) dots.append(" ");
                    dots.append(d == curIdx ? "●" : "○");
                }
                rv.setTextViewText(R.id.tv_theme_dots, dots.toString());
                rv.setTextColor(R.id.tv_theme_dots, ctrlTint);
                rv.setTextColor(R.id.btn_prev_theme, ctrlTint);
                rv.setTextColor(R.id.btn_next_theme, ctrlTint);
                rv.setTextViewTextSize(R.id.tv_theme_dots, TypedValue.COMPLEX_UNIT_DIP, isHorizontal ? 8.5f : 9.5f);
                rv.setTextViewTextSize(R.id.btn_prev_theme, TypedValue.COMPLEX_UNIT_DIP, isHorizontal ? 16.5f : 18.0f);
                rv.setTextViewTextSize(R.id.btn_next_theme, TypedValue.COMPLEX_UNIT_DIP, isHorizontal ? 16.5f : 18.0f);
            }

            rv.setTextViewText(R.id.tv_city, city);
            rv.setTextColor(R.id.tv_city, primaryTxt);
            rv.setInt(R.id.view_divider, "setBackgroundColor", dividerColor);
            rv.setTextViewTextSize(R.id.tv_city, TypedValue.COMPLEX_UNIT_DIP, cityDp);

            // الوقت المتبقي للصلاة القادمة: مضبّب مع أيقونة قفل في الوضع المجاني، ويعمل حياً في وضع PRO / التجربة
            if (freeLocked) {
                rv.setViewVisibility(R.id.iv_lock_badge, View.VISIBLE);
                rv.setViewVisibility(R.id.tv_countdown, View.GONE);
                rv.setViewVisibility(R.id.iv_countdown_blur, View.VISIBLE);
                Bitmap blurCd = createBlurredTextBitmap("-03:45", 130, 34, accentTxt);
                rv.setImageViewBitmap(R.id.iv_countdown_blur, blurCd);
            } else {
                rv.setViewVisibility(R.id.iv_lock_badge, View.GONE);
                rv.setViewVisibility(R.id.tv_countdown, View.VISIBLE);
                rv.setViewVisibility(R.id.iv_countdown_blur, View.GONE);
                rv.setTextViewTextSize(R.id.tv_countdown, TypedValue.COMPLEX_UNIT_DIP, countDp);
                rv.setTextColor(R.id.tv_countdown, accentTxt);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    rv.setChronometerCountDown(R.id.tv_countdown, true);
                    rv.setChronometer(R.id.tv_countdown, SystemClock.elapsedRealtime() + remSec * 1000L, "-%s", true);
                } else {
                    long hrs = remSec / 3600L;
                    long mins = (remSec % 3600L) / 60L;
                    rv.setTextViewText(R.id.tv_countdown, String.format(Locale.US, "-%02d:%02d", hrs, mins));
                }
            }

            int pillResId = context.getResources().getIdentifier("pill_mq_w_" + theme, "drawable", context.getPackageName());
            if (pillResId == 0) pillResId = R.drawable.pill_mq_w_gold;

            int[] boxIds = new int[] { R.id.box_fajr, R.id.box_sunrise, R.id.box_dhuhr, R.id.box_asr, R.id.box_maghrib, R.id.box_isha };
            int[] lblIds = new int[] { R.id.lbl_fajr, R.id.lbl_sunrise, R.id.lbl_dhuhr, R.id.lbl_asr, R.id.lbl_maghrib, R.id.lbl_isha };
            int[] timeIds = new int[] { R.id.tv_fajr_time, R.id.tv_sunrise_time, R.id.tv_dhuhr_time, R.id.tv_asr_time, R.id.tv_maghrib_time, R.id.tv_isha_time };
            int[] blurTimeIds = new int[] { R.id.iv_fajr_time_blur, R.id.iv_sunrise_time_blur, R.id.iv_dhuhr_time_blur, R.id.iv_asr_time_blur, R.id.iv_maghrib_time_blur, R.id.iv_isha_time_blur };

            Bitmap sharedBlurTime = freeLocked
                    ? createBlurredTextBitmap("05:30", 110, 34, primaryTxt)
                    : null;
            Bitmap sharedBlurOnPill = fullTimeLocked
                    ? createBlurredTextBitmap("05:30", 110, 34, pillTxt)
                    : null;

            for (int i = 0; i < 6; i++) {
                boolean isNext = (i == nextIdx);
                rv.setTextViewText(lblIds[i], labels[i]);
                rv.setTextViewTextSize(lblIds[i], TypedValue.COMPLEX_UNIT_DIP, lblDp);
                rv.setTextColor(lblIds[i], isNext ? pillTxt : (isHorizontal ? mutedTxt : primaryTxt));
                rv.setInt(boxIds[i], "setBackgroundResource", isNext ? pillResId : android.R.color.transparent);
                rv.setViewPadding(boxIds[i], dp(context, rowPadH), dp(context, rowPadV), dp(context, rowPadH), dp(context, rowPadV));

                boolean shouldBlurTime = (freeLocked && !isNext) || (fullTimeLocked && isNext);
                if (shouldBlurTime) {
                    // المرحلة 2: تضبيب بقية المواقيت | المرحلة 3: تضبيب حتى توقيت الصلاة القادمة مع إبقاء الخانة ملونة
                    rv.setViewVisibility(timeIds[i], View.GONE);
                    rv.setViewVisibility(blurTimeIds[i], View.VISIBLE);
                    rv.setImageViewBitmap(blurTimeIds[i], isNext ? sharedBlurOnPill : sharedBlurTime);
                } else {
                    rv.setViewVisibility(timeIds[i], View.VISIBLE);
                    rv.setViewVisibility(blurTimeIds[i], View.GONE);
                    rv.setTextViewText(timeIds[i], times[i]);
                    rv.setTextViewTextSize(timeIds[i], TypedValue.COMPLEX_UNIT_DIP, timeDp);
                    rv.setTextColor(timeIds[i], isNext ? pillTxt : primaryTxt);
                }
            }

            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent openPi = PendingIntent.getActivity(
                    context,
                    9200 + appWidgetId,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            rv.setOnClickPendingIntent(R.id.widget_root, openPi);

            Intent cfgIntent = new Intent(context, MiqatWidgetConfigActivity.class);
            cfgIntent.setData(Uri.parse("miqat://widget/config/" + appWidgetId));
            cfgIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
            cfgIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent cfgPi = PendingIntent.getActivity(
                    context,
                    9400 + appWidgetId,
                    cfgIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            rv.setOnClickPendingIntent(R.id.btn_config, cfgPi);

            Intent cycleIntent = new Intent(context, MiqatAdaptiveWidgetProvider.class);
            cycleIntent.setAction(ACTION_CYCLE_THEME);
            cycleIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
            cycleIntent.setData(Uri.parse("miqat://widget/cycle/" + appWidgetId));
            PendingIntent cyclePi = PendingIntent.getBroadcast(
                    context,
                    9600 + appWidgetId,
                    cycleIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            rv.setOnClickPendingIntent(R.id.btn_next_theme, cyclePi);
            rv.setOnClickPendingIntent(R.id.tv_theme_dots, cyclePi);

            Intent prevIntent = new Intent(context, MiqatAdaptiveWidgetProvider.class);
            prevIntent.setAction(ACTION_PREV_THEME);
            prevIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
            prevIntent.setData(Uri.parse("miqat://widget/prev/" + appWidgetId));
            PendingIntent prevPi = PendingIntent.getBroadcast(
                    context,
                    9700 + appWidgetId,
                    prevIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            rv.setOnClickPendingIntent(R.id.btn_prev_theme, prevPi);
            rv.setOnClickPendingIntent(R.id.iv_lock_badge, cfgPi);
            rv.setOnClickPendingIntent(R.id.iv_countdown_blur, cfgPi);
            for (int blurId : blurTimeIds) {
                rv.setOnClickPendingIntent(blurId, cfgPi);
            }
            if (fullTimeLocked) {
                rv.setOnClickPendingIntent(boxIds[nextIdx], cfgPi);
            }

            mgr.updateAppWidget(appWidgetId, rv);
        } catch (Exception ignored) {}
    }
}
`,
    "utf8"
  );

  // شاشة تخصيص الويجت الاحترافية بشارات PRO وبطاقة الفترة التجريبية ومعاينة حيّة للوضعين (PRO / المجاني المضبّب)
  fs.writeFileSync(
    path.join(JAVA_PKG_DIR, "MiqatWidgetConfigActivity.java"),
    `package com.miqat.app;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.AnimatedImageDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.TextUtils;
import android.text.style.ForegroundColorSpan;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.animation.LinearInterpolator;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class MiqatWidgetConfigActivity extends Activity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private boolean launchedFromApp = false;
    private String activeWidgetType = "adaptive"; // adaptive | classic | soft

    private String selTheme = "gold";
    private final List<String> selSmartThemes = new ArrayList<>();
    private final List<String> selClassicThemes = new ArrayList<>();
    private final List<String> selSoftThemes = new ArrayList<>();
    private int previewColorCursor = 0;

    private String selFont = "thin";
    private String lang = "ar";
    private boolean isProSub = false;
    private boolean hasSavedWidgetOnce = false;
    private int lockStage = 0;
    private boolean freeLocked = false;
    // 0 = PRO، 1 = مجاني (بعد 60 يوماً)، 2 = قفل كلي (بعد المدة المحددة)
    private int previewMode = 0;

    private int proBadgeTapCount = 0;
    private long lastProTapAt = 0L;
    private final Handler shimmerHandler = new Handler(Looper.getMainLooper());
    private Runnable shimmerRunnable = null;
    private ValueAnimator shimmerAnimator = null;
    private float shimmerProgress = -1f;
    private final List<View> shimmerViews = new ArrayList<>();
    private final List<View> modeShimmerViews = new ArrayList<>();

    // تبديل تلقائي هادئ كل 8 ثوانٍ داخل بطاقة الشرح الخضراء (شرح الوضع <-> رسالة الشفافية)
    private static final long NOTICE_ROTATE_MS = 8000L;
    private final Handler noticeRotateHandler = new Handler(Looper.getMainLooper());
    private Runnable noticeRotateRunnable = null;
    private int noticePageIdx = 0;
    private boolean noticeIsAnimating = false;
    private boolean noticePausedByHold = false;
    private final Handler noticeHoldHandler = new Handler(Looper.getMainLooper());
    private Runnable noticeHoldRunnable = null;
    private GradientDrawable noticeBgRef = null;
    private TextView noticePauseBadgeTv;
    private LinearLayout noticeModeContent;
    private LinearLayout noticeSupportContent;
    private TextView noticeDotsTv;
    private TextView previewDurationTv;

    private AnimatedImageDrawable activeDemoDrawable = null;

    private TextView titleTv;
    private LinearLayout widgetTypeTabRow;
    private TextView headBeforeTv;
    private TextView headAfterTv;
    private TextView noticeLine2Tv;
    private TextView noticeLine3Tv;
    private LinearLayout previewModeRow;
    private LinearLayout previewCard;
    private TextView colorSectionTitleTv;
    private LinearLayout themeRow1;
    private LinearLayout themeRow2;
    private LinearLayout fontSectionWrap;
    private LinearLayout fontRow;
    private Button saveBtn;
    private Button upgradeProBtn;

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private String tr(String ar, String fr, String en) {
        if ("ar".equals(lang)) return ar;
        if ("fr".equals(lang)) return fr;
        return en;
    }

    private boolean isPreviewFree() {
        return previewMode == 1 || previewMode == 2;
    }

    private boolean isPreviewFullLocked() {
        return previewMode == 2;
    }

    private Typeface getActiveTypeface() {
        return ("bold".equals(selFont) && !isPreviewFree())
                ? Typeface.create("sans-serif", Typeface.BOLD)
                : Typeface.create("sans-serif-light", Typeface.NORMAL);
    }

    private List<String> getActiveSelectedList() {
        if ("classic".equals(activeWidgetType)) return selClassicThemes;
        if ("soft".equals(activeWidgetType)) return selSoftThemes;
        return selSmartThemes;
    }

    private void loadSavedSelections() {
        selSmartThemes.clear();
        for (String tId : MiqatAdaptiveWidgetProvider.getThemesList(this, appWidgetId)) {
            if (!selSmartThemes.contains(tId)) selSmartThemes.add(tId);
        }
        if (selSmartThemes.isEmpty()) selSmartThemes.add("gold");
        selTheme = selSmartThemes.get(0);
        selFont = MiqatAdaptiveWidgetProvider.getFontWeight(this, appWidgetId);

        SharedPreferences wPrefs = getSharedPreferences("MiqatWidgetPrefs", Context.MODE_PRIVATE);
        selClassicThemes.clear();
        String cCsv = wPrefs.getString("allowed_themes_classic", "0,1,2,3");
        for (String s : cCsv.split(",")) {
            String t = s.trim();
            if ((t.equals("0") || t.equals("1") || t.equals("2") || t.equals("3")) && !selClassicThemes.contains(t)) {
                selClassicThemes.add(t);
            }
        }
        if (selClassicThemes.isEmpty()) {
            selClassicThemes.add("0"); selClassicThemes.add("1"); selClassicThemes.add("2"); selClassicThemes.add("3");
        }

        selSoftThemes.clear();
        String sCsv = wPrefs.getString("allowed_themes_soft", "0,1,2,3");
        for (String s : sCsv.split(",")) {
            String t = s.trim();
            if ((t.equals("0") || t.equals("1") || t.equals("2") || t.equals("3")) && !selSoftThemes.contains(t)) {
                selSoftThemes.add(t);
            }
        }
        if (selSoftThemes.isEmpty()) {
            selSoftThemes.add("0"); selSoftThemes.add("1"); selSoftThemes.add("2"); selSoftThemes.add("3");
        }
    }

    private int[] getThemeVisuals(String id) {
        if ("blue".equals(id)) {
            return new int[] {
                Color.parseColor("#FF2563EB"), Color.parseColor("#FF1D4ED8"), Color.parseColor("#FF0F172A"),
                Color.parseColor("#FF38BDF8"), Color.parseColor("#FF0284C7"), Color.parseColor("#FF0369A1"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("emerald".equals(id)) {
            return new int[] {
                Color.parseColor("#FF10B981"), Color.parseColor("#FF065F46"), Color.parseColor("#FF022C22"),
                Color.parseColor("#FFFDE047"), Color.parseColor("#FFEAB308"), Color.parseColor("#FFCA8A04"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("royal".equals(id)) {
            return new int[] {
                Color.parseColor("#FF4F46E5"), Color.parseColor("#FF312E81"), Color.parseColor("#FF17153B"),
                Color.parseColor("#FFFBBF24"), Color.parseColor("#FFF59E0B"), Color.parseColor("#FFD97706"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("orange".equals(id)) {
            return new int[] {
                Color.parseColor("#FFFB923C"), Color.parseColor("#FFEA580C"), Color.parseColor("#FF9A3412"),
                Color.parseColor("#FF431407"), Color.parseColor("#FF7C2D12"), Color.parseColor("#FF9A3412"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("green".equals(id)) {
            return new int[] {
                Color.parseColor("#FF22C55E"), Color.parseColor("#FF15803D"), Color.parseColor("#FF052E16"),
                Color.parseColor("#FFFEF08A"), Color.parseColor("#FFEAB308"), Color.parseColor("#FFCA8A04"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("coral".equals(id)) {
            return new int[] {
                Color.parseColor("#FFFB7185"), Color.parseColor("#FFE11D48"), Color.parseColor("#FF881337"),
                Color.parseColor("#FF4C0519"), Color.parseColor("#FF881337"), Color.parseColor("#FF9F1239"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("sky".equals(id)) {
            return new int[] {
                Color.parseColor("#FF38BDF8"), Color.parseColor("#FF0284C7"), Color.parseColor("#FF0C4A6E"),
                Color.parseColor("#FF082F49"), Color.parseColor("#FF0369A1"), Color.parseColor("#FF075985"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("night".equals(id)) {
            return new int[] {
                Color.parseColor("#FF1E293B"), Color.parseColor("#FF0F172A"), Color.parseColor("#FF020617"),
                Color.parseColor("#FF38BDF8"), Color.parseColor("#FF2563EB"), Color.parseColor("#FF1D4ED8"),
                Color.parseColor("#F8FAFC")
            };
        } else if ("gray".equals(id)) {
            return new int[] {
                Color.parseColor("#FF64748B"), Color.parseColor("#FF334155"), Color.parseColor("#FF1E293B"),
                Color.parseColor("#FFFDE047"), Color.parseColor("#FFEAB308"), Color.parseColor("#FFCA8A04"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("black".equals(id)) {
            return new int[] {
                Color.parseColor("#FF18181B"), Color.parseColor("#FF09090B"), Color.parseColor("#FF000000"),
                Color.parseColor("#FF10B981"), Color.parseColor("#FF059669"), Color.parseColor("#FF047857"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("glass".equals(id)) {
            return new int[] {
                Color.parseColor("#990F172A"), Color.parseColor("#881E293B"), Color.parseColor("#99020617"),
                Color.parseColor("#E60EA5E9"), Color.parseColor("#E62563EB"), Color.parseColor("#E61D4ED8"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("c0".equals(id)) {
            return new int[] {
                Color.parseColor("#FF0E5440"), Color.parseColor("#FF073026"), Color.parseColor("#FF04211B"),
                Color.parseColor("#CC16654B"), Color.parseColor("#CC0E4B37"), Color.parseColor("#FF4ADE80"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("c1".equals(id)) {
            return new int[] {
                Color.parseColor("#FF2B4298"), Color.parseColor("#FF1F3174"), Color.parseColor("#FF142152"),
                Color.parseColor("#CC23397A"), Color.parseColor("#CC18285C"), Color.parseColor("#FFF5C842"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("c2".equals(id)) {
            return new int[] {
                Color.parseColor("#FF7C3620"), Color.parseColor("#FF5D2817"), Color.parseColor("#FF401B10"),
                Color.parseColor("#CC6B3420"), Color.parseColor("#CC4E2416"), Color.parseColor("#FFE5B85B"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("c3".equals(id)) {
            return new int[] {
                Color.parseColor("#FF1C6B7E"), Color.parseColor("#FF14505E"), Color.parseColor("#FF0C3843"),
                Color.parseColor("#CC166873"), Color.parseColor("#CC0E4D57"), Color.parseColor("#FF5EEAD4"),
                Color.parseColor("#FFFFFF")
            };
        } else if ("s0".equals(id)) {
            return new int[] {
                Color.parseColor("#FFF5EAE0"), Color.parseColor("#FFE8D7C7"), Color.parseColor("#FFDCC7B5"),
                Color.parseColor("#FFA83834"), Color.parseColor("#FF8F2D2A"), Color.parseColor("#FFB84B46"),
                Color.parseColor("#3D242C")
            };
        } else if ("s1".equals(id)) {
            return new int[] {
                Color.parseColor("#FFE4CDEE"), Color.parseColor("#FFD7B7E0"), Color.parseColor("#FFC8A1D4"),
                Color.parseColor("#FF9333EA"), Color.parseColor("#FF7E22CE"), Color.parseColor("#FFA855F7"),
                Color.parseColor("#3B1757")
            };
        } else if ("s2".equals(id)) {
            return new int[] {
                Color.parseColor("#FFFCD478"), Color.parseColor("#FFF5B841"), Color.parseColor("#FFE9A62D"),
                Color.parseColor("#FF2563EB"), Color.parseColor("#FF1D4ED8"), Color.parseColor("#FF60A5FA"),
                Color.parseColor("#1E293B")
            };
        } else if ("s3".equals(id)) {
            return new int[] {
                Color.parseColor("#FFBDE5F7"), Color.parseColor("#FF8FD0EE"), Color.parseColor("#FF76C2E6"),
                Color.parseColor("#FFF46B7A"), Color.parseColor("#FFE65466"), Color.parseColor("#FFFDA4AF"),
                Color.parseColor("#133A42")
            };
        } else {
            return new int[] {
                Color.parseColor("#FFC8911E"), Color.parseColor("#FFF6D36B"), Color.parseColor("#FFB87D12"),
                Color.parseColor("#FF051847"), Color.parseColor("#FF0E62E8"), Color.parseColor("#FF04143B"),
                Color.parseColor("#140E02")
            };
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try { getWindow().setStatusBarColor(Color.parseColor("#042017")); } catch (Exception ignored) {}
        }

        Intent intent = getIntent();
        String explicitType = "";
        if (intent != null && intent.getExtras() != null) {
            appWidgetId = intent.getExtras().getInt(
                    AppWidgetManager.EXTRA_APPWIDGET_ID,
                    AppWidgetManager.INVALID_APPWIDGET_ID
            );
            launchedFromApp = intent.getBooleanExtra("miqat_from_app", false);
            String t = intent.getStringExtra("miqat_widget_type");
            if (t != null) explicitType = t.trim().toLowerCase(Locale.US);
        }
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID && !launchedFromApp) {
            finish();
            return;
        }

        // اكتشاف نوع الويجت تلقائياً من AppWidgetManager أو من الـ Intent
        if ("classic".equals(explicitType) || "soft".equals(explicitType) || "adaptive".equals(explicitType)) {
            activeWidgetType = explicitType;
        } else if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            try {
                AppWidgetProviderInfo info = AppWidgetManager.getInstance(this).getAppWidgetInfo(appWidgetId);
                if (info != null && info.provider != null) {
                    String cls = info.provider.getClassName();
                    if (cls.contains("Classic")) activeWidgetType = "classic";
                    else if (cls.contains("Soft")) activeWidgetType = "soft";
                    else activeWidgetType = "adaptive";
                }
            } catch (Exception ignored) {}
        }

        SharedPreferences data = getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_DATA, Context.MODE_PRIVATE);
        lang = data.getString("lang", "ar");

        isProSub = MiqatAdaptiveWidgetProvider.isProSubscriber(this);
        hasSavedWidgetOnce = getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_CFG, Context.MODE_PRIVATE)
                .getBoolean("has_saved_widget_once", false);
        lockStage = MiqatAdaptiveWidgetProvider.getWidgetLockStage(this);
        freeLocked = lockStage >= 1;
        previewMode = (lockStage == 2) ? 2 : ((lockStage == 1) ? 1 : 0);
        loadSavedSelections();

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(false);
        scroll.setBackgroundColor(Color.parseColor("#042017"));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setLayoutDirection(MiqatAdaptiveWidgetProvider.isRtlLang(lang) ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
        final int padH = dp(14);
        final int padTop = dp(18);
        final int padBot = dp(28);
        root.setPadding(padH, padTop + dp(26), padH, padBot + dp(34));
        scroll.setFitsSystemWindows(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
            scroll.setOnApplyWindowInsetsListener((v, insets) -> {
                int inLeft = 0;
                int inTop = dp(26);
                int inRight = 0;
                int inBottom = dp(34);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    android.graphics.Insets sb = insets.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                    inLeft = sb.left;
                    inTop = Math.max(sb.top, dp(22));
                    inRight = sb.right;
                    inBottom = Math.max(sb.bottom, dp(30));
                } else {
                    inLeft = insets.getSystemWindowInsetLeft();
                    inTop = Math.max(insets.getSystemWindowInsetTop(), dp(22));
                    inRight = insets.getSystemWindowInsetRight();
                    inBottom = Math.max(insets.getSystemWindowInsetBottom(), dp(30));
                }
                root.setPadding(padH + inLeft, padTop + inTop, padH + inRight, padBot + inBottom);
                return insets;
            });
        }
        scroll.addView(root, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // 1. الشريط العلوي
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(0, 0, 0, dp(9));

        View.OnClickListener devTapListener = v -> {
            long nowMs = System.currentTimeMillis();
            if (nowMs - lastProTapAt > 2000L) proBadgeTapCount = 0;
            lastProTapAt = nowMs;
            proBadgeTapCount++;
            if (proBadgeTapCount >= 5) {
                proBadgeTapCount = 0;
                showDevPasswordDialog();
            }
        };

        titleTv = new TextView(this);
        titleTv.setTextColor(Color.parseColor("#F9D977"));
        titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f);
        titleTv.setTypeface(null, Typeface.BOLD);
        titleTv.setOnClickListener(devTapListener);
        topBar.addView(titleTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        if (!isProSub) {
            TextView headerProBadge = makeProBadge("PRO", false);
            headerProBadge.setOnClickListener(devTapListener);
            topBar.addView(headerProBadge);
        }

        Button closeBtn = new Button(this);
        closeBtn.setText("✕");
        closeBtn.setAllCaps(false);
        closeBtn.setTextColor(Color.WHITE);
        closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        closeBtn.setPadding(0, 0, 0, 0);
        GradientDrawable closeBg = new GradientDrawable();
        closeBg.setColor(Color.parseColor("#22FFFFFF"));
        closeBg.setCornerRadius(dp(18));
        closeBtn.setBackground(closeBg);
        closeBtn.setOnClickListener(v -> finish());
        LinearLayout.LayoutParams closeLp = new LinearLayout.LayoutParams(dp(34), dp(34));
        closeLp.setMarginStart(dp(8));
        topBar.addView(closeBtn, closeLp);
        root.addView(topBar);

        // 2. شريط التبديل بين الويجتات الثلاثة (ذكي | كلاسيكي | ناعم)
        widgetTypeTabRow = new LinearLayout(this);
        widgetTypeTabRow.setOrientation(LinearLayout.HORIZONTAL);
        widgetTypeTabRow.setPadding(dp(4), dp(4), dp(4), dp(4));
        GradientDrawable tabBarBg = new GradientDrawable();
        tabBarBg.setColor(Color.parseColor("#18FFFFFF"));
        tabBarBg.setCornerRadius(dp(14));
        tabBarBg.setStroke(dp(1), Color.parseColor("#2AFFFFFF"));
        widgetTypeTabRow.setBackground(tabBarBg);
        LinearLayout.LayoutParams tabRowLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tabRowLp.bottomMargin = dp(10);
        root.addView(widgetTypeTabRow, tabRowLp);

        // 3. بطاقة PRO الزمردية المتوهجة (مشتركة للذكي والكلاسيكي والناعم وتتحدث حسب الوضع المختار)
        final Paint noticeShimmerPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Path noticeClipPath = new Path();
        final RectF noticeRectF = new RectF();
        final float noticeRadiusPx = dp(15);

        LinearLayout noticeCard = new LinearLayout(this) {
            @Override
            protected void dispatchDraw(Canvas canvas) {
                super.dispatchDraw(canvas);
                drawDiagonalShimmer(canvas, getWidth(), getHeight(), noticeRadiusPx, noticeShimmerPaint, noticeClipPath, noticeRectF, false);
            }
        };
        noticeCard.setOrientation(LinearLayout.VERTICAL);
        noticeCard.setPadding(dp(13), dp(11), dp(13), dp(11));
        GradientDrawable noticeBg = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[] {
                    Color.parseColor("#FF167C59"),
                    Color.parseColor("#FF0C543B"),
                    Color.parseColor("#FF063022"),
                    Color.parseColor("#FF0E6044")
                }
        );
        noticeBg.setCornerRadius(noticeRadiusPx);
        noticeBg.setStroke(Math.max(2, dp(1)), freeLocked ? Color.parseColor("#FFF59E0B") : Color.parseColor("#FFE4B84A"));
        noticeBgRef = noticeBg;
        noticeCard.setBackground(noticeBg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            noticeCard.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
            noticeCard.setClipToOutline(true);
            noticeCard.setElevation(dp(3));
        }
        shimmerViews.add(noticeCard);

        // FrameLayout يثبّت ارتفاع البطاقة تلقائياً على أطول الرسالتين حتى لا تقفز المعاينة أسفلها
        FrameLayout noticePagesFrame = new FrameLayout(this);

        // الوجه 1: شرح الوضع المختار (بدون شارة PRO مكررة)
        noticeModeContent = new LinearLayout(this);
        noticeModeContent.setOrientation(LinearLayout.VERTICAL);

        LinearLayout headRow = new LinearLayout(this);
        headRow.setOrientation(LinearLayout.HORIZONTAL);
        headRow.setGravity(Gravity.CENTER_VERTICAL);

        headBeforeTv = new TextView(this);
        headBeforeTv.setTextColor(Color.WHITE);
        headBeforeTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        headBeforeTv.setTypeface(null, Typeface.BOLD);
        LinearLayout.LayoutParams hbLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hbLp.setMarginEnd(dp(5));
        headRow.addView(headBeforeTv, hbLp);

        headAfterTv = new TextView(this);
        headAfterTv.setTextColor(Color.WHITE);
        headAfterTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        headAfterTv.setTypeface(null, Typeface.BOLD);
        headAfterTv.setLineSpacing(dp(1), 1.12f);
        headRow.addView(headAfterTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        noticeModeContent.addView(headRow, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        noticeLine2Tv = new TextView(this);
        noticeLine2Tv.setTextColor(Color.parseColor("#F1FBF6"));
        noticeLine2Tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.1f);
        noticeLine2Tv.setLineSpacing(dp(2), 1.16f);
        LinearLayout.LayoutParams l2Lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        l2Lp.topMargin = dp(5);
        noticeModeContent.addView(noticeLine2Tv, l2Lp);

        noticeLine3Tv = new TextView(this);
        noticeLine3Tv.setTextColor(Color.parseColor("#DFF3EA"));
        noticeLine3Tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.1f);
        noticeLine3Tv.setLineSpacing(dp(2), 1.16f);
        LinearLayout.LayoutParams l3Lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        l3Lp.topMargin = dp(3);
        noticeModeContent.addView(noticeLine3Tv, l3Lp);

        noticePagesFrame.addView(noticeModeContent, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // الوجه 2: رسالة الشفافية والاستمرارية
        noticeSupportContent = new LinearLayout(this);
        noticeSupportContent.setOrientation(LinearLayout.VERTICAL);
        noticeSupportContent.setGravity(Gravity.CENTER_VERTICAL);
        noticeSupportContent.setVisibility(View.INVISIBLE);
        noticeSupportContent.setAlpha(0f);

        TextView supportHeadTv = new TextView(this);
        supportHeadTv.setText(tr("✦ حول التطبيق واستمراريته", "✦ Continuité et développement", "✦ Ongoing Development"));
        supportHeadTv.setTextColor(Color.parseColor("#FFE066"));
        supportHeadTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.8f);
        supportHeadTv.setTypeface(null, Typeface.BOLD);
        noticeSupportContent.addView(supportHeadTv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView supportBodyTv = new TextView(this);
        supportBodyTv.setText(tr(
                "تتم مراجعة وتطوير هذا العمل بجهد مستمر لنقدم لكم الأفضل؛ لذا أبقينا الأساسيات مجانية للجميع، والميزات الإضافية باشتراك رمزي يضمن استمرارنا في خدمتكم وتطوير التطبيق.",
                "Ce travail est continuellement révisé et amélioré pour vous offrir le meilleur ; c'est pourquoi les essentiels restent gratuits pour tous, et les options supplémentaires via un abonnement symbolique assurent notre continuité à votre service.",
                "This work is continuously reviewed and improved to bring you the best; therefore, core features remain free for everyone, while extra features via a symbolic subscription ensure ongoing service and development."
        ));
        supportBodyTv.setTextColor(Color.parseColor("#F1FBF6"));
        supportBodyTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.0f);
        supportBodyTv.setLineSpacing(dp(2), 1.22f);
        LinearLayout.LayoutParams sbLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sbLp.topMargin = dp(5);
        noticeSupportContent.addView(supportBodyTv, sbLp);

        noticePagesFrame.addView(noticeSupportContent, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        noticeCard.addView(noticePagesFrame, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // صف سفلي يضم نقطتَي التبديل (● ○) ومؤشر إيقاف مؤقت يظهر فقط أثناء الضغط المستمر
        FrameLayout noticeFooterRow = new FrameLayout(this);
        LinearLayout.LayoutParams nfLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        nfLp.topMargin = dp(6);

        noticeDotsTv = new TextView(this);
        noticeDotsTv.setText("●  ○");
        noticeDotsTv.setTextColor(Color.parseColor("#BBE0D1"));
        noticeDotsTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 8.5f);
        noticeDotsTv.setGravity(Gravity.CENTER);
        noticeFooterRow.addView(noticeDotsTv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        noticePauseBadgeTv = new TextView(this);
        noticePauseBadgeTv.setText(tr("❚❚ متوقف مؤقتاً", "❚❚ En pause", "❚❚ Paused"));
        noticePauseBadgeTv.setTextColor(Color.parseColor("#FFE066"));
        noticePauseBadgeTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.6f);
        noticePauseBadgeTv.setTypeface(null, Typeface.BOLD);
        noticePauseBadgeTv.setPadding(dp(7), dp(2), dp(7), dp(2));
        GradientDrawable pausePillBg = new GradientDrawable();
        pausePillBg.setColor(Color.parseColor("#AA06261B"));
        pausePillBg.setCornerRadius(dp(999));
        pausePillBg.setStroke(dp(1), Color.parseColor("#CCF5C842"));
        noticePauseBadgeTv.setBackground(pausePillBg);
        noticePauseBadgeTv.setVisibility(View.GONE);
        FrameLayout.LayoutParams pbLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.END | Gravity.CENTER_VERTICAL);
        noticeFooterRow.addView(noticePauseBadgeTv, pbLp);
        noticeCard.addView(noticeFooterRow, nfLp);

        // الضغط المستمر يوقف تبديل البطاقة مؤقتاً ويعود للعمل فور رفع الإصبع؛ والنقرة القصيرة تبدّل الرسالة فوراً
        noticeHoldRunnable = () -> {
            if (isFinishing()) return;
            noticePausedByHold = true;
            if (noticePauseBadgeTv != null) noticePauseBadgeTv.setVisibility(View.VISIBLE);
            if (noticeBgRef != null) noticeBgRef.setStroke(Math.max(3, dp(2)), Color.parseColor("#FFF5C842"));
        };
        final long[] noticeDownTs = new long[1];
        final float[] noticeDownX = new float[1];
        final float[] noticeDownY = new float[1];
        noticeCard.setOnTouchListener((v, ev) -> {
            int act = ev.getActionMasked();
            if (act == MotionEvent.ACTION_DOWN) {
                noticeDownTs[0] = System.currentTimeMillis();
                noticeDownX[0] = ev.getRawX();
                noticeDownY[0] = ev.getRawY();
                noticeRotateHandler.removeCallbacksAndMessages(null);
                noticeHoldHandler.removeCallbacksAndMessages(null);
                noticeHoldHandler.postDelayed(noticeHoldRunnable, 160L);
                return true;
            } else if (act == MotionEvent.ACTION_UP || act == MotionEvent.ACTION_CANCEL) {
                noticeHoldHandler.removeCallbacksAndMessages(null);
                boolean wasHeld = noticePausedByHold;
                noticePausedByHold = false;
                if (noticePauseBadgeTv != null) noticePauseBadgeTv.setVisibility(View.GONE);
                if (noticeBgRef != null) {
                    noticeBgRef.setStroke(Math.max(2, dp(1)), freeLocked ? Color.parseColor("#FFF59E0B") : Color.parseColor("#FFE4B84A"));
                }
                long elapsed = System.currentTimeMillis() - noticeDownTs[0];
                float move = Math.max(Math.abs(ev.getRawX() - noticeDownX[0]), Math.abs(ev.getRawY() - noticeDownY[0]));
                if (act == MotionEvent.ACTION_UP && !wasHeld && elapsed < 280L && move < dp(16)) {
                    switchNoticePage(noticePageIdx == 0 ? 1 : 0, true);
                }
                scheduleNextNoticeRotation();
                return true;
            }
            return false;
        });

        LinearLayout.LayoutParams noticeLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        noticeLp.bottomMargin = dp(11);
        root.addView(noticeCard, noticeLp);

        // 4. نص المدة المجانية مكان "معاينة حيّة للويجت" ويتبدّل تلقائياً مع [PRO] | [مجاني] | [قفل كلي]
        previewDurationTv = new TextView(this);
        previewDurationTv.setTextColor(Color.parseColor("#FFE066"));
        previewDurationTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.6f);
        previewDurationTv.setTypeface(null, Typeface.BOLD);
        previewDurationTv.setPadding(dp(2), 0, dp(2), dp(6));
        root.addView(previewDurationTv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        previewModeRow = new LinearLayout(this);
        previewModeRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams pmLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        pmLp.bottomMargin = dp(8);
        root.addView(previewModeRow, pmLp);

        // 5. مساحة عرض صورة / فيديو الويجت (مع دعم السحب يميناً ويساراً للتنقل بين الألوان المختارة)
        LinearLayout previewStage = new LinearLayout(this);
        previewStage.setGravity(Gravity.CENTER);
        previewStage.setPadding(dp(10), dp(10), dp(10), dp(10));
        GradientDrawable stageBg = new GradientDrawable();
        stageBg.setColor(Color.parseColor("#14FFFFFF"));
        stageBg.setCornerRadius(dp(20));
        previewStage.setBackground(stageBg);
        LinearLayout.LayoutParams stageLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        stageLp.bottomMargin = dp(12);
        root.addView(previewStage, stageLp);

        previewCard = new LinearLayout(this);
        previewCard.setOrientation(LinearLayout.VERTICAL);
        previewCard.setGravity(Gravity.CENTER_HORIZONTAL);
        previewStage.addView(previewCard, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        final float[] touchDownX = new float[1];
        previewStage.setOnTouchListener((v, ev) -> {
            if (ev.getAction() == MotionEvent.ACTION_DOWN) {
                touchDownX[0] = ev.getX();
            } else if (ev.getAction() == MotionEvent.ACTION_UP) {
                float dx = ev.getX() - touchDownX[0];
                List<String> curList = getActiveSelectedList();
                if (curList.size() > 1 && Math.abs(dx) > dp(28)) {
                    stepPreviewColor(dx < 0 ? 1 : -1);
                    return true;
                }
            }
            return false;
        });

        // 6. قسم الألوان: صفّان فقط (2×6 للويجت الذكي = 12 لوناً، وصف واحد 1×4 للكلاسيكي والناعم)
        LinearLayout colorHdrRow = new LinearLayout(this);
        colorHdrRow.setOrientation(LinearLayout.HORIZONTAL);
        colorHdrRow.setGravity(Gravity.CENTER_VERTICAL);
        colorHdrRow.setPadding(dp(2), 0, dp(2), dp(6));
        colorSectionTitleTv = new TextView(this);
        colorSectionTitleTv.setTextColor(Color.parseColor("#B2D6C9"));
        colorSectionTitleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.2f);
        colorSectionTitleTv.setTypeface(null, Typeface.BOLD);
        colorHdrRow.addView(colorSectionTitleTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(colorHdrRow);

        root.setClipChildren(false);
        root.setClipToPadding(false);

        themeRow1 = new LinearLayout(this);
        themeRow1.setOrientation(LinearLayout.HORIZONTAL);
        themeRow1.setClipChildren(false);
        themeRow1.setClipToPadding(false);
        themeRow1.setPadding(0, dp(7), 0, dp(1));
        LinearLayout.LayoutParams tRow1Lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tRow1Lp.bottomMargin = dp(6);
        root.addView(themeRow1, tRow1Lp);

        themeRow2 = new LinearLayout(this);
        themeRow2.setOrientation(LinearLayout.HORIZONTAL);
        themeRow2.setClipChildren(false);
        themeRow2.setClipToPadding(false);
        themeRow2.setPadding(0, dp(7), 0, dp(1));
        LinearLayout.LayoutParams tRow2Lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tRow2Lp.bottomMargin = dp(12);
        root.addView(themeRow2, tRow2Lp);

        // 7. سُمك الخط (يظهر للويجت الذكي)
        fontSectionWrap = new LinearLayout(this);
        fontSectionWrap.setOrientation(LinearLayout.VERTICAL);
        fontSectionWrap.addView(makeSectionHeader(tr("سُمك الخط (رقيق / خشن)", "Épaisseur de police (Fin / Gras)", "Font Weight (Thin / Bold)")));
        fontRow = new LinearLayout(this);
        fontRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams fontLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        fontLp.bottomMargin = dp(14);
        fontSectionWrap.addView(fontRow, fontLp);
        root.addView(fontSectionWrap);

        // 8. زر ذهبي واحد نظيف وموحّد: "حفظ وتطبيق الويجت"
        saveBtn = new Button(this);
        saveBtn.setAllCaps(false);
        saveBtn.setTextColor(Color.parseColor("#140E02"));
        saveBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        saveBtn.setTypeface(null, Typeface.BOLD);
        GradientDrawable saveBg = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[] { Color.parseColor("#F9D977"), Color.parseColor("#D4A024") }
        );
        saveBg.setCornerRadius(dp(14));
        saveBtn.setBackground(saveBg);
        saveBtn.setOnClickListener(v -> handleSaveAndApply());
        root.addView(saveBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));

        // زر ترقية PRO منفصل يظهر فقط بعد انتهاء الفترة التجريبية دون تعطيل زر تثبيت وتطبيق الويجت
        upgradeProBtn = new Button(this);
        upgradeProBtn.setAllCaps(false);
        upgradeProBtn.setText(tr("👑 ترقية إلى PRO لفتح جميع المزايا", "👑 Passer à PRO pour tout débloquer", "👑 Upgrade to PRO to Unlock All"));
        upgradeProBtn.setTextColor(Color.parseColor("#FFE066"));
        upgradeProBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.8f);
        upgradeProBtn.setTypeface(null, Typeface.BOLD);
        GradientDrawable upgBg = new GradientDrawable();
        upgBg.setColor(Color.parseColor("#FF0B3A2C"));
        upgBg.setStroke(Math.max(2, dp(1)), Color.parseColor("#FFE4B84A"));
        upgBg.setCornerRadius(dp(14));
        upgradeProBtn.setBackground(upgBg);
        upgradeProBtn.setVisibility(freeLocked ? View.VISIBLE : View.GONE);
        upgradeProBtn.setOnClickListener(v -> Toast.makeText(
                this,
                tr("ميزة الاشتراك PRO عبر Google Play ستتوفّر قريباً", "L'abonnement PRO Google Play sera bientôt disponible", "Google Play PRO subscription coming soon"),
                Toast.LENGTH_LONG
        ).show());
        LinearLayout.LayoutParams upgLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(44));
        upgLp.topMargin = dp(8);
        root.addView(upgradeProBtn, upgLp);


        // تشغيل بريق PRO المتزامن (من اليمين إلى اليسار)
        shimmerRunnable = new Runnable() {
            @Override
            public void run() {
                if (isFinishing() || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR1 && isDestroyed())) return;
                if (shimmerAnimator != null) shimmerAnimator.cancel();
                shimmerAnimator = ValueAnimator.ofFloat(0f, 1f);
                shimmerAnimator.setDuration(1350L);
                shimmerAnimator.setInterpolator(new LinearInterpolator());
                shimmerAnimator.addUpdateListener(anim -> {
                    shimmerProgress = (Float) anim.getAnimatedValue();
                    for (int i = 0; i < shimmerViews.size(); i++) shimmerViews.get(i).invalidate();
                    for (int i = 0; i < modeShimmerViews.size(); i++) modeShimmerViews.get(i).invalidate();
                });
                shimmerAnimator.addListener(new AnimatorListenerAdapter() {
                    @Override
                    public void onAnimationEnd(Animator animation) {
                        shimmerProgress = -1f;
                        for (int i = 0; i < shimmerViews.size(); i++) shimmerViews.get(i).invalidate();
                        for (int i = 0; i < modeShimmerViews.size(); i++) modeShimmerViews.get(i).invalidate();
                        if (!isFinishing() && (Build.VERSION.SDK_INT < Build.VERSION_CODES.JELLY_BEAN_MR1 || !isDestroyed())) {
                            shimmerHandler.postDelayed(shimmerRunnable, 3500L);
                        }
                    }
                });
                shimmerAnimator.start();
            }
        };
        shimmerHandler.postDelayed(shimmerRunnable, 550L);

        noticeRotateRunnable = () -> {
            if (isFinishing() || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR1 && isDestroyed())) return;
            switchNoticePage(noticePageIdx == 0 ? 1 : 0, true);
            scheduleNextNoticeRotation();
        };

        setContentView(scroll);
        rebuildAllUI();
        scheduleNextNoticeRotation();
    }

    private void scheduleNextNoticeRotation() {
        noticeRotateHandler.removeCallbacksAndMessages(null);
        if (!noticePausedByHold && noticeRotateRunnable != null && !isFinishing()) {
            noticeRotateHandler.postDelayed(noticeRotateRunnable, NOTICE_ROTATE_MS);
        }
    }

    private void switchNoticePage(int targetIdx, boolean animate) {
        if (noticeModeContent == null || noticeSupportContent == null) return;
        final int safeTarget = targetIdx == 1 ? 1 : 0;
        if (safeTarget == noticePageIdx && !animate) {
            updateNoticeDots();
            return;
        }
        final View showView = safeTarget == 1 ? noticeSupportContent : noticeModeContent;
        final View hideView = safeTarget == 1 ? noticeModeContent : noticeSupportContent;
        noticePageIdx = safeTarget;
        updateNoticeDots();

        showView.animate().cancel();
        hideView.animate().cancel();

        if (!animate) {
            hideView.setVisibility(View.INVISIBLE);
            hideView.setAlpha(0f);
            showView.setVisibility(View.VISIBLE);
            showView.setAlpha(1f);
            noticeIsAnimating = false;
            return;
        }

        if (noticeIsAnimating) {
            hideView.setVisibility(View.INVISIBLE);
            hideView.setAlpha(0f);
            showView.setVisibility(View.VISIBLE);
            showView.setAlpha(1f);
            noticeIsAnimating = false;
            return;
        }

        noticeIsAnimating = true;
        hideView.animate()
                .alpha(0f)
                .setDuration(220L)
                .withEndAction(() -> {
                    hideView.setVisibility(View.INVISIBLE);
                    showView.setAlpha(0f);
                    showView.setVisibility(View.VISIBLE);
                    showView.animate()
                            .alpha(1f)
                            .setDuration(280L)
                            .withEndAction(() -> noticeIsAnimating = false)
                            .start();
                })
                .start();
    }

    private void updateNoticeDots() {
        if (noticeDotsTv == null) return;
        noticeDotsTv.setText(noticePageIdx == 0 ? "●  ○" : "○  ●");
    }

    private String formatArabicTrialDays(int d) {
        if (d <= 0) return "0 يوم";
        if (d == 1) return "يوم واحد";
        if (d == 2) return "يومان";
        if (d >= 3 && d <= 10) return d + " أيام";
        return d + " يوماً";
    }

    private String getDynamicSaveBtnLabel() {
        if (isProSub) {
            return tr("حفظ وتطبيق الويجت", "Enregistrer et appliquer", "Save & Apply Widget");
        }
        if (freeLocked) {
            if (lockStage >= 2) {
                return tr("تثبيت وتطبيق الويجت (قفل كلي)", "Appliquer le widget (Verrou complet)", "Apply Widget (Full Lock)");
            }
            return tr("تثبيت وتطبيق الويجت (الوضع المجاني)", "Appliquer le widget (Mode gratuit)", "Apply Widget (Free Mode)");
        }
        int totalDays = MiqatAdaptiveWidgetProvider.getTrialDaysTotal(this);
        int totalStage2 = MiqatAdaptiveWidgetProvider.getStage2DaysTotal(this);
        int remDays = MiqatAdaptiveWidgetProvider.getRemainingTrialDays(this);
        boolean lockOn = MiqatAdaptiveWidgetProvider.isProLockEnabled(this);
        if (previewMode == 2) {
            return tr(
                    "حفظ وتطبيق (مجاني مدى الحياة)",
                    "Appliquer (Gratuit à vie)",
                    "Save & Apply (Free for life)"
            );
        }
        if (previewMode == 1) {
            int freeModeDays = lockOn ? (remDays + totalStage2) : (totalDays + totalStage2);
            return tr(
                    "حفظ وتطبيق (متبقي " + formatArabicTrialDays(freeModeDays) + ")",
                    "Appliquer (" + freeModeDays + " j restants)",
                    "Save & Apply (" + freeModeDays + "d left)"
            );
        }
        int shownRem = lockOn ? remDays : totalDays;
        if (!hasSavedWidgetOnce && shownRem <= 0) shownRem = totalDays;
        if (shownRem > 0) {
            return tr(
                    "حفظ وتطبيق (متبقي " + formatArabicTrialDays(shownRem) + ")",
                    "Appliquer (" + shownRem + " j restants)",
                    "Save & Apply (" + shownRem + "d left)"
            );
        }
        return tr("حفظ وتطبيق الويجت", "Enregistrer et appliquer", "Save & Apply Widget");
    }

    @Override
    protected void onDestroy() {
        stopDemoAnim();
        noticeHoldHandler.removeCallbacksAndMessages(null);
        noticeRotateHandler.removeCallbacksAndMessages(null);
        shimmerHandler.removeCallbacksAndMessages(null);
        if (shimmerAnimator != null) {
            shimmerAnimator.cancel();
            shimmerAnimator = null;
        }
        super.onDestroy();
    }

    private void stopDemoAnim() {
        if (activeDemoDrawable != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try { activeDemoDrawable.stop(); } catch (Exception ignored) {}
            activeDemoDrawable = null;
        }
    }

    private void stepPreviewColor(int delta) {
        List<String> list = getActiveSelectedList();
        if (list.size() <= 1) return;
        previewColorCursor = ((previewColorCursor + delta) % list.size() + list.size()) % list.size();
        if ("adaptive".equals(activeWidgetType)) {
            selTheme = list.get(previewColorCursor);
        }
        refreshPreview();
    }

    private void handleSaveAndApply() {
        if (freeLocked) {
            // السماح بتثبيت وتطبيق الويجت دائماً في الوضع المجاني أو القفل الكلي (مع تطبيق القفل واللون الذهبي تلقائياً)
            MiqatAdaptiveWidgetProvider.updateAllWidgets(this);
            if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID && !launchedFromApp) {
                Intent rv = new Intent();
                rv.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
                setResult(RESULT_OK, rv);
            } else {
                requestPinForType(activeWidgetType);
            }
            finish();
            return;
        }

        if ("classic".equals(activeWidgetType) || "soft".equals(activeWidgetType)) {
            boolean isClassic = "classic".equals(activeWidgetType);
            List<String> chosen = isClassic ? selClassicThemes : selSoftThemes;
            String csv = TextUtils.join(",", chosen);
            int firstIdx = 0;
            try { firstIdx = Integer.parseInt(chosen.get(0)); } catch (Exception ignored) {}
            getSharedPreferences("MiqatWidgetPrefs", Context.MODE_PRIVATE).edit()
                    .putString(isClassic ? "allowed_themes_classic" : "allowed_themes_soft", csv)
                    .putInt(isClassic ? "theme_index_classic" : "theme_index_soft", Math.max(0, Math.min(3, firstIdx)))
                    .apply();
            getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_CFG, Context.MODE_PRIVATE).edit()
                    .putBoolean("has_saved_widget_once", true)
                    .apply();

            MiqatAdaptiveWidgetProvider.updateAllWidgets(this);

            if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID && !launchedFromApp) {
                Intent rv = new Intent();
                rv.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
                setResult(RESULT_OK, rv);
            } else {
                requestPinForType(activeWidgetType);
            }
            finish();
            return;
        }

        // الويجت الذكي
        getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_CFG, Context.MODE_PRIVATE).edit()
                .putBoolean("has_saved_widget_once", true)
                .apply();
        String csv = TextUtils.join(",", selSmartThemes);
        if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID && !launchedFromApp) {
            MiqatAdaptiveWidgetProvider.saveWidgetThemesList(this, appWidgetId, csv, selFont);
            AppWidgetManager mgr = AppWidgetManager.getInstance(this);
            MiqatAdaptiveWidgetProvider.updateSingleWidget(this, mgr, appWidgetId, null);
            Intent resultValue = new Intent();
            resultValue.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
            setResult(RESULT_OK, resultValue);
        } else {
            MiqatAdaptiveWidgetProvider.saveDefaultWidgetThemesList(this, csv, selFont);
            MiqatAdaptiveWidgetProvider.updateAllWidgets(this);
            requestPinForType("adaptive");
        }
        finish();
    }

    private void requestPinForType(String type) {
        try {
            ComponentName provider;
            if ("classic".equals(type)) {
                provider = new ComponentName(getPackageName(), getPackageName() + ".MiqatWidgetClassicProvider");
            } else if ("soft".equals(type)) {
                provider = new ComponentName(getPackageName(), getPackageName() + ".MiqatWidgetSoftProvider");
            } else {
                provider = new ComponentName(this, MiqatAdaptiveWidgetProvider.class);
            }
            AppWidgetManager mgr = AppWidgetManager.getInstance(this);
            int[] existing = mgr != null ? mgr.getAppWidgetIds(provider) : null;
            if ((existing == null || existing.length == 0) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && mgr != null && mgr.isRequestPinAppWidgetSupported()) {
                mgr.requestPinAppWidget(provider, null, null);
            } else {
                Toast.makeText(
                        this,
                        tr("تم حفظ وتطبيق ألوان الويجت بنجاح", "Couleurs du widget enregistrées et appliquées", "Widget colors saved and applied"),
                        Toast.LENGTH_SHORT
                ).show();
            }
        } catch (Exception ignored) {
            Toast.makeText(
                    this,
                    tr("تم حفظ إعدادات الويجت بنجاح", "Réglages du widget enregistrés", "Widget settings saved"),
                    Toast.LENGTH_SHORT
            ).show();
        }
    }

    private void rebuildAllUI() {
        rebuildWidgetTypeTabs();
        updateHeaderAndNoticeCopy();
        rebuildChips();
        refreshPreview();
        saveBtn.setText(getDynamicSaveBtnLabel());
    }

    private void rebuildWidgetTypeTabs() {
        widgetTypeTabRow.removeAllViews();
        if (!launchedFromApp && appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            widgetTypeTabRow.setVisibility(View.GONE);
            return;
        }
        widgetTypeTabRow.setVisibility(View.VISIBLE);
        String[][] tabs = new String[][] {
            { "adaptive", tr("ويجت ذكي", "Intelligent", "Smart") },
            { "classic",  tr("ويجت كلاسيكي", "Classique", "Classic") },
            { "soft",     tr("ويجت ناعم", "Touche douce", "Soft") }
        };
        for (final String[] t : tabs) {
            boolean act = t[0].equals(activeWidgetType);
            TextView tv = new TextView(this);
            tv.setText(t[1]);
            tv.setGravity(Gravity.CENTER);
            tv.setMaxLines(1);
            tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
            tv.setTypeface(null, Typeface.BOLD);
            tv.setPadding(dp(4), dp(8), dp(4), dp(8));
            tv.setTextColor(act ? Color.parseColor("#140E02") : Color.parseColor("#CFE7DE"));
            GradientDrawable bg = new GradientDrawable();
            bg.setCornerRadius(dp(11));
            if (act) {
                bg.setColors(new int[] { Color.parseColor("#FFF9D977"), Color.parseColor("#FFD4A024") });
            } else {
                bg.setColor(Color.TRANSPARENT);
            }
            tv.setBackground(bg);
            tv.setOnClickListener(v -> {
                if (!t[0].equals(activeWidgetType)) {
                    activeWidgetType = t[0];
                    previewColorCursor = 0;
                    rebuildAllUI();
                }
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            lp.setMargins(dp(2), 0, dp(2), 0);
            widgetTypeTabRow.addView(tv, lp);
        }
    }

    private void updateHeaderAndNoticeCopy() {
        int totalDays = MiqatAdaptiveWidgetProvider.getTrialDaysTotal(this);
        int totalStage2 = MiqatAdaptiveWidgetProvider.getStage2DaysTotal(this);
        int fullLockAfterDays = totalDays + totalStage2;
        int remDays = MiqatAdaptiveWidgetProvider.getRemainingTrialDays(this);

        String typeNameAr = "classic".equals(activeWidgetType) ? "الكلاسيكي" : ("soft".equals(activeWidgetType) ? "الناعم" : "الذكي");
        String typeNameFr = "classic".equals(activeWidgetType) ? "Classique" : ("soft".equals(activeWidgetType) ? "Doux" : "Intelligent");
        String typeNameEn = "classic".equals(activeWidgetType) ? "Classic" : ("soft".equals(activeWidgetType) ? "Soft" : "Smart");

        titleTv.setText(tr("تخصيص ويجت ميقات " + typeNameAr, "Widget Miqat " + typeNameFr, "Miqat " + typeNameEn + " Widget"));
        headBeforeTv.setText(tr("ويجت", "Widget", "Miqat"));

        String durText = "";
        int durColor = Color.parseColor("#FFE066");
        if (previewMode == 1) {
            durText = tr("مجاني لمدة " + formatArabicTrialDays(fullLockAfterDays),
                         "Gratuit pendant " + fullLockAfterDays + " jours",
                         "Free for " + fullLockAfterDays + " days");
            durColor = Color.parseColor("#A7F3D0");
            headAfterTv.setText(tr(typeNameAr + " — الوضع المجاني",
                                   typeNameFr + " — Mode gratuit",
                                   typeNameEn + " — Free Mode"));
            noticeLine2Tv.setText(tr(
                    "بعد مرور " + totalDays + " يوماً من التثبيت ينتقل الويجت تلقائياً للوضع المجاني.",
                    "Après " + totalDays + " jours, le widget passe automatiquement en mode gratuit.",
                    "After " + totalDays + " days, the widget automatically switches to Free Mode."
            ));
            noticeLine3Tv.setText(tr(
                    "يبقى توقيت الصلاة القادمة واضحاً وتُضبّب بقية المواقيت والعدّاد حتى الترقية إلى PRO.",
                    "La prochaine prière reste visible et les autres horaires sont floutés jusqu'à PRO.",
                    "The next prayer time stays visible while other times & countdown are blurred until PRO."
            ));
        } else if (previewMode == 2) {
            durText = tr("مجاني مدى الحياة",
                         "Gratuit à vie",
                         "Free for life");
            durColor = Color.WHITE;
            headAfterTv.setText(tr(typeNameAr + " — قفل كلي",
                                   typeNameFr + " — Verrou complet",
                                   typeNameEn + " — Full Lock"));
            noticeLine2Tv.setText(tr(
                    "بعد انتهاء المدة المحددة (" + totalDays + " + " + totalStage2 + " = " + fullLockAfterDays + " يوماً) يُفعّل القفل الكلي للتوقيتات.",
                    "Après la période définie (" + totalDays + " + " + totalStage2 + " = " + fullLockAfterDays + " jours), tous les horaires sont floutés.",
                    "After the set duration (" + totalDays + " + " + totalStage2 + " = " + fullLockAfterDays + " days), all times are blurred."
            ));
            noticeLine3Tv.setText(tr(
                    "تُضبّب جميع المواقيت بما فيها الصلاة القادمة مع بقاء خانتها ملونة حتى الترقية إلى PRO.",
                    "Tous les horaires sont floutés tout en gardant la case de la prochaine prière colorée.",
                    "All prayer times are blurred while keeping the next prayer box highlighted until PRO."
            ));
        } else {
            boolean lockOn = MiqatAdaptiveWidgetProvider.isProLockEnabled(this);
            int shownDays = lockOn ? remDays : totalDays;
            durText = tr("مجاني لمدة " + formatArabicTrialDays(shownDays),
                         "Gratuit pendant " + shownDays + " jours",
                         "Free for " + shownDays + " days");
            durColor = Color.parseColor("#FFE066");
            headAfterTv.setText(tr(typeNameAr, typeNameFr, typeNameEn));
            if ("adaptive".equals(activeWidgetType)) {
                noticeLine2Tv.setText(tr(
                        "اختر لوناً أو عدة ألوان من الصفّين في الأسفل للتبديل بينها بالأسهم ‹ ›.",
                        "Choisissez une ou plusieurs couleurs ci-dessous pour alterner avec ‹ ›.",
                        "Pick one or multiple colors below to switch with ‹ › arrows."
                ));
                noticeLine3Tv.setText(tr(
                        "اسحب حواف الويجت بعد إضافته لتغيير الشكل تلقائياً (عمودي، مربع، أفقي).",
                        "Redimensionnez les bords du widget pour adapter sa forme automatiquement.",
                        "Drag the widget edges after adding to auto-adapt its shape."
                ));
            } else {
                noticeLine2Tv.setText(tr(
                        "اختر خلفية أو عدة خلفيات من الألوان في الأسفل للتبديل بينها بالأسهم ‹ ›.",
                        "Choisissez un ou plusieurs fonds ci-dessous pour alterner avec ‹ ›.",
                        "Pick one or multiple backgrounds below to switch with ‹ › arrows."
                ));
                noticeLine3Tv.setText(tr(
                        "يتضمن اختصارات مباشرة للمسبحة والتقويم والأذكار والقبلة وشريط تقدم الصلاة.",
                        "Inclut les raccourcis Tasbih, Calendrier, Adhkar, Qibla et barre de progression.",
                        "Includes direct shortcuts for Tasbih, Calendar, Adhkar, Qibla & progress bar."
                ));
            }
        }
        if (previewDurationTv != null) {
            final String nextDur = durText;
            final int nextColor = durColor;
            if (!nextDur.contentEquals(previewDurationTv.getText())) {
                previewDurationTv.animate().cancel();
                previewDurationTv.setAlpha(0.35f);
                previewDurationTv.setText(nextDur);
                previewDurationTv.setTextColor(nextColor);
                previewDurationTv.animate().alpha(1f).setDuration(190L).start();
            } else {
                previewDurationTv.setTextColor(nextColor);
            }
        }
        if (saveBtn != null) {
            saveBtn.setText(getDynamicSaveBtnLabel());
        }
        switchNoticePage(0, false);
        scheduleNextNoticeRotation();
    }

    private void drawDiagonalShimmer(Canvas canvas, int w, int h, float cornerRadiusPx, Paint paint, Path clipPath, RectF rectF, boolean isBadge) {
        if (shimmerProgress < 0f || shimmerProgress > 1f || w <= 0 || h <= 0) return;
        float beamW = isBadge ? Math.max(dp(26), w * 0.56f) : Math.max(dp(74), w * 0.28f);
        float startX = w + beamW * 0.65f;
        float endX = -beamW * 0.65f;
        float cx = startX + (endX - startX) * shimmerProgress;
        int[] colors = isBadge
                ? new int[] { 0x00FFFFFF, 0x48D1FAE5, 0xB8FFFFFF, 0x48D1FAE5, 0x00FFFFFF }
                : new int[] { 0x00FFFFFF, 0x28FDE68A, 0x56FFFFFF, 0x28FDE68A, 0x00FFFFFF };
        paint.setShader(new LinearGradient(
                cx - beamW / 2f, 0f,
                cx + beamW / 2f, 0f,
                colors,
                null,
                Shader.TileMode.CLAMP
        ));
        clipPath.reset();
        rectF.set(0f, 0f, w, h);
        clipPath.addRoundRect(rectF, cornerRadiusPx, cornerRadiusPx, Path.Direction.CW);
        canvas.save();
        canvas.clipPath(clipPath);
        canvas.rotate(18f, cx, h / 2f);
        canvas.drawRect(cx - beamW / 2f, -h, cx + beamW / 2f, h * 2f, paint);
        canvas.restore();
    }

    private TextView makeProBadge(String txt, boolean compact) {
        final Paint badgeShimmerPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Path badgeClipPath = new Path();
        final RectF badgeRectF = new RectF();
        final float badgeRadiusPx = dp(compact ? 12 : 16);
        final boolean lampLit = freeLocked;

        TextView badge = new TextView(this) {
            @Override
            protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                if (lampLit) {
                    drawDiagonalShimmer(canvas, getWidth(), getHeight(), badgeRadiusPx, badgeShimmerPaint, badgeClipPath, badgeRectF, true);
                }
            }
        };
        badge.setText(txt);
        badge.setTextColor(lampLit ? Color.parseColor("#06261B") : Color.parseColor("#D5C496"));
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, compact ? 10.4f : 11.2f);
        badge.setTypeface(Typeface.create("sans-serif", lampLit ? Typeface.BOLD : Typeface.NORMAL));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            badge.setLetterSpacing(0.08f);
            badge.setElevation(lampLit ? dp(compact ? 2 : 3) : 0);
            badge.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
            badge.setClipToOutline(true);
        }
        badge.setGravity(Gravity.CENTER);
        badge.setPadding(dp(compact ? 8 : 11), dp(compact ? 2 : 4), dp(compact ? 8 : 11), dp(compact ? 2 : 4));
        GradientDrawable gd;
        if (lampLit) {
            gd = new GradientDrawable(
                    GradientDrawable.Orientation.BL_TR,
                    new int[] {
                        Color.parseColor("#FF9E6B09"),
                        Color.parseColor("#FFE5B324"),
                        Color.parseColor("#FFFFF3B0"),
                        Color.parseColor("#FFD19312")
                    }
            );
            gd.setStroke(Math.max(2, dp(1)), Color.parseColor("#FFFFF6CC"));
            shimmerViews.add(badge);
        } else {
            // حالة المصباح المطفأ خلال الـ 60 يوماً الأولى: هادئة ورقيقة بدون بريق
            gd = new GradientDrawable();
            gd.setColor(Color.parseColor("#18FFFFFF"));
            gd.setStroke(dp(1), Color.parseColor("#55D5C496"));
        }
        gd.setCornerRadius(badgeRadiusPx);
        badge.setBackground(gd);
        return badge;
    }

    private TextView makeProModeTabButton(boolean active, View.OnClickListener clickListener) {
        final Paint btnShimmerPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Path btnClipPath = new Path();
        final RectF btnRectF = new RectF();
        final float radPx = dp(12);

        final boolean lampLit = freeLocked;
        TextView btn = new TextView(this) {
            @Override
            protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                if (lampLit) {
                    drawDiagonalShimmer(canvas, getWidth(), getHeight(), radPx, btnShimmerPaint, btnClipPath, btnRectF, true);
                }
            }
        };
        btn.setText("PRO");
        btn.setGravity(Gravity.CENTER);
        btn.setMaxLines(1);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.8f);
        btn.setTypeface(Typeface.create("sans-serif", (lampLit || active) ? Typeface.BOLD : Typeface.NORMAL));
        btn.setPadding(dp(6), dp(9), dp(6), dp(9));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            btn.setLetterSpacing(0.10f);
            btn.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
            btn.setClipToOutline(true);
            btn.setElevation(lampLit ? dp(active ? 4 : 1) : 0);
        }
        GradientDrawable gd;
        if (lampLit) {
            btn.setTextColor(Color.parseColor("#06261B"));
            gd = new GradientDrawable(
                    GradientDrawable.Orientation.BL_TR,
                    new int[] {
                        Color.parseColor("#FF9E6B09"),
                        Color.parseColor("#FFE5B324"),
                        Color.parseColor("#FFFFF3B0"),
                        Color.parseColor("#FFD19312")
                    }
            );
            gd.setStroke(dp(active ? 2 : 1), active ? Color.WHITE : Color.parseColor("#AAFFF6CC"));
            btn.setAlpha(active ? 1.0f : 0.78f);
            modeShimmerViews.add(btn);
        } else {
            btn.setTextColor(active ? Color.parseColor("#140E02") : Color.parseColor("#E5D6AC"));
            gd = new GradientDrawable();
            if (active) {
                gd.setColor(Color.parseColor("#E9C968"));
                gd.setStroke(dp(1), Color.parseColor("#CCFFF6CC"));
            } else {
                gd.setColor(Color.parseColor("#1CFFFFFF"));
                gd.setStroke(dp(1), Color.parseColor("#44E5D6AC"));
            }
            btn.setAlpha(1.0f);
        }
        gd.setCornerRadius(radPx);
        btn.setBackground(gd);
        btn.setOnClickListener(clickListener);
        return btn;
    }

    private LinearLayout makeSectionHeader(String text) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(2), 0, dp(2), dp(6));

        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(Color.parseColor("#B2D6C9"));
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.2f);
        tv.setTypeface(null, Typeface.BOLD);
        row.addView(tv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        return row;
    }

    private void addColorChip(LinearLayout parent, String visualId, String label, boolean active, View.OnClickListener clickListener) {
        int[] vis = getThemeVisuals(visualId);
        int bgStart = vis[0];
        int bgCenter = vis[1];
        int bgEnd = vis[2];
        int chipTxtColor = vis[6];

        FrameLayout wrap = new FrameLayout(this);
        wrap.setClipChildren(false);
        wrap.setClipToPadding(false);

        TextView chip = new TextView(this);
        chip.setText(label);
        chip.setGravity(Gravity.CENTER);
        chip.setMaxLines(1);
        chip.setTextSize(TypedValue.COMPLEX_UNIT_SP, "adaptive".equals(activeWidgetType) ? 9.6f : 11.2f);
        chip.setTypeface(null, Typeface.BOLD);
        chip.setPadding(dp(2), dp(9), dp(2), dp(9));
        chip.setTextColor(chipTxtColor);
        chip.setAlpha(active ? 1.0f : 0.76f);

        GradientDrawable gd = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[] { bgStart, bgCenter, bgEnd }
        );
        gd.setCornerRadius(dp(11));
        if (active) {
            gd.setStroke(dp(2), Color.parseColor("#F5C842"));
        } else {
            gd.setStroke(dp(1), Color.parseColor("#1EFFFFFF"));
        }
        chip.setBackground(gd);
        chip.setOnClickListener(clickListener);
        wrap.addView(chip, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        if (active) {
            TextView checkBadge = new TextView(this);
            checkBadge.setText("✓");
            checkBadge.setGravity(Gravity.CENTER);
            checkBadge.setIncludeFontPadding(false);
            checkBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.5f);
            checkBadge.setTypeface(null, Typeface.BOLD);
            checkBadge.setTextColor(Color.parseColor("#06261B"));
            GradientDrawable badgeBg = new GradientDrawable();
            badgeBg.setShape(GradientDrawable.OVAL);
            badgeBg.setColor(Color.parseColor("#F5C842"));
            badgeBg.setStroke(Math.max(2, dp(1)), Color.parseColor("#06261B"));
            checkBadge.setBackground(badgeBg);
            checkBadge.setClickable(false);
            int badgeSize = dp("adaptive".equals(activeWidgetType) ? 15 : 17);
            FrameLayout.LayoutParams cLp = new FrameLayout.LayoutParams(badgeSize, badgeSize, Gravity.TOP | Gravity.RIGHT);
            cLp.topMargin = -dp(5);
            cLp.rightMargin = -dp(2);
            wrap.addView(checkBadge, cLp);
        }

        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        lp.setMargins(dp(2), 0, dp(2), 0);
        parent.addView(wrap, lp);
    }

    private void addChip(LinearLayout parent, String label, boolean active, View.OnClickListener clickListener) {
        TextView chip = new TextView(this);
        chip.setText(label);
        chip.setGravity(Gravity.CENTER);
        chip.setMaxLines(1);
        chip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        chip.setTypeface(null, Typeface.BOLD);
        chip.setPadding(dp(6), dp(9), dp(6), dp(9));
        chip.setTextColor(active ? Color.parseColor("#140E02") : Color.WHITE);

        GradientDrawable gd = new GradientDrawable();
        gd.setCornerRadius(dp(12));
        if (active) {
            gd.setColor(Color.parseColor("#F5C842"));
            gd.setStroke(dp(1), Color.WHITE);
        } else {
            gd.setColor(Color.parseColor("#1CFFFFFF"));
            gd.setStroke(dp(1), Color.parseColor("#26FFFFFF"));
        }
        chip.setBackground(gd);
        chip.setOnClickListener(clickListener);

        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        lp.setMargins(dp(3), 0, dp(3), 0);
        parent.addView(chip, lp);
    }

    private void rebuildChips() {
        // 3 أزرار فقط: PRO (متوهّج متحرك) | مجاني (بدون قفل) | قفل كلي (بدون قفل)
        modeShimmerViews.clear();
        previewModeRow.removeAllViews();

        TextView proModeBtn = makeProModeTabButton(previewMode == 0, v -> {
            previewMode = 0;
            updateHeaderAndNoticeCopy();
            rebuildChips();
            refreshPreview();
        });
        LinearLayout.LayoutParams proLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        proLp.setMargins(dp(3), 0, dp(3), 0);
        previewModeRow.addView(proModeBtn, proLp);

        addChip(previewModeRow, tr("مجاني", "Gratuit", "Free"), previewMode == 1, v -> {
            previewMode = 1;
            updateHeaderAndNoticeCopy();
            rebuildChips();
            refreshPreview();
        });

        addChip(previewModeRow, tr("قفل كلي", "Verrou complet", "Full Lock"), previewMode == 2, v -> {
            previewMode = 2;
            updateHeaderAndNoticeCopy();
            rebuildChips();
            refreshPreview();
        });

        themeRow1.removeAllViews();
        themeRow2.removeAllViews();

        if ("adaptive".equals(activeWidgetType)) {
            colorSectionTitleTv.setText(tr("لون الويجت (12 لوناً — صفّان)", "Couleurs (12 thèmes — 2 lignes)", "Widget Colors (12 — 2 rows)"));
            themeRow2.setVisibility(View.VISIBLE);
            fontSectionWrap.setVisibility(View.VISIBLE);

            // صفّان × 6 ألوان (مقلّص العرض ليظهر في خطّين فقط بدل ثلاثة)
            String[][] row1 = new String[][] {
                { "gold",    tr("ذهبي", "Or", "Gold") },
                { "blue",    tr("أزرق", "Bleu", "Blue") },
                { "emerald", tr("زمردي", "Émer.", "Emer.") },
                { "royal",   tr("ملكي", "Royal", "Royal") },
                { "orange",  tr("برتقالي", "Orang.", "Orang.") },
                { "green",   tr("أخضر", "Vert", "Green") }
            };
            String[][] row2 = new String[][] {
                { "coral",   tr("مرجاني", "Corail", "Coral") },
                { "sky",     tr("سماوي", "Ciel", "Sky") },
                { "night",   tr("ليلي", "Nuit", "Night") },
                { "gray",    tr("رمادي", "Gris", "Gray") },
                { "black",   tr("أسود", "Noir", "Black") },
                { "glass",   tr("شفاف", "Verre", "Glass") }
            };

            boolean pFreeChips = isPreviewFree();
            for (final String[] t : row1) {
                boolean actChip = pFreeChips ? "gold".equals(t[0]) : selSmartThemes.contains(t[0]);
                addColorChip(themeRow1, t[0], t[1], actChip, v -> onColorClick(t[0]));
            }
            for (final String[] t : row2) {
                boolean actChip = pFreeChips ? "gold".equals(t[0]) : selSmartThemes.contains(t[0]);
                addColorChip(themeRow2, t[0], t[1], actChip, v -> onColorClick(t[0]));
            }

            fontRow.removeAllViews();
            String shownFont = isPreviewFree() ? "thin" : selFont;
            String[][] fonts = new String[][] {
                { "thin", tr("خط رقيق", "Police fine", "Thin Font") },
                { "bold", tr("خط خشن", "Police grasse", "Bold Font") }
            };
            for (final String[] f : fonts) {
                addChip(fontRow, f[1], f[0].equals(shownFont), v -> {
                    selFont = f[0];
                    if (isPreviewFree()) previewMode = 0;
                    updateHeaderAndNoticeCopy();
                    rebuildChips();
                    refreshPreview();
                });
            }
        } else if ("classic".equals(activeWidgetType)) {
            colorSectionTitleTv.setText(tr("خلفيات الويجت الكلاسيكي (4 صور)", "Fonds Classique (4 images)", "Classic Backgrounds (4)"));
            themeRow2.setVisibility(View.GONE);
            fontSectionWrap.setVisibility(View.GONE);

            String[][] row1 = new String[][] {
                { "0", "c0", tr("زمردي", "Émeraude", "Emerald") },
                { "1", "c1", tr("أزرق ملكي", "Royal", "Royal") },
                { "2", "c2", tr("عنابي", "Bordeaux", "Burgundy") },
                { "3", "c3", tr("فيروزي", "Turquoise", "Teal") }
            };
            for (final String[] t : row1) {
                addColorChip(themeRow1, t[1], t[2], selClassicThemes.contains(t[0]), v -> onColorClick(t[0]));
            }
        } else {
            colorSectionTitleTv.setText(tr("خلفيات الويجت الناعم (4 صور)", "Fonds Touche douce (4 images)", "Soft Backgrounds (4)"));
            themeRow2.setVisibility(View.GONE);
            fontSectionWrap.setVisibility(View.GONE);

            String[][] row1 = new String[][] {
                { "0", "s0", tr("لؤلؤي", "Perle", "Pearl") },
                { "1", "s1", tr("لافندر", "Lavande", "Lilac") },
                { "2", "s2", tr("عسلي", "Miel", "Honey") },
                { "3", "s3", tr("سماوي", "Ciel", "Sky") }
            };
            for (final String[] t : row1) {
                addColorChip(themeRow1, t[1], t[2], selSoftThemes.contains(t[0]), v -> onColorClick(t[0]));
            }
        }
    }

    private void onColorClick(String themeId) {
        List<String> list = getActiveSelectedList();
        if (list.contains(themeId)) {
            if (list.size() > 1) list.remove(themeId);
        } else {
            list.add(themeId);
        }
        previewColorCursor = Math.max(0, list.indexOf(themeId));
        if ("adaptive".equals(activeWidgetType)) {
            selTheme = list.get(previewColorCursor);
        }
        if (isPreviewFree()) {
            previewMode = 0;
            updateHeaderAndNoticeCopy();
        }
        rebuildChips();
        refreshPreview();
    }

    private void refreshPreview() {
        stopDemoAnim();
        previewCard.removeAllViews();

        if ("adaptive".equals(activeWidgetType) && previewMode == 0) {
            if (tryRenderSmartDemoAnimation()) {
                return;
            }
        }

        if ("classic".equals(activeWidgetType) || "soft".equals(activeWidgetType)) {
            renderClassicOrSoftPreview();
            return;
        }

        renderSmartLivePreview();
    }

    private boolean tryRenderSmartDemoAnimation() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false;
        int resId = getResources().getIdentifier("widget_smart_demo", "raw", getPackageName());
        if (resId == 0) return false;
        try {
            ImageDecoder.Source src = ImageDecoder.createSource(getResources(), resId);
            Drawable d = ImageDecoder.decodeDrawable(src);
            if (d instanceof AnimatedImageDrawable) {
                activeDemoDrawable = (AnimatedImageDrawable) d;
                activeDemoDrawable.setRepeatCount(AnimatedImageDrawable.REPEAT_INFINITE);
                activeDemoDrawable.start();
            }
            previewCard.setBackground(null);
            previewCard.setPadding(0, 0, 0, 0);

            FrameLayout frame = new FrameLayout(this);
            GradientDrawable fBg = new GradientDrawable();
            fBg.setColor(Color.parseColor("#FF061326"));
            fBg.setCornerRadius(dp(18));
            fBg.setStroke(dp(1), Color.parseColor("#44F5C842"));
            frame.setBackground(fBg);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                frame.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
                frame.setClipToOutline(true);
            }

            ImageView iv = new ImageView(this);
            iv.setImageDrawable(d);
            iv.setAdjustViewBounds(true);
            iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
            FrameLayout.LayoutParams ivLp = new FrameLayout.LayoutParams(dp(190), dp(370));
            ivLp.gravity = Gravity.CENTER;
            frame.addView(iv, ivLp);

            LinearLayout.LayoutParams fLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            fLp.gravity = Gravity.CENTER_HORIZONTAL;
            previewCard.addView(frame, fLp);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private void renderSmartLivePreview() {
        boolean pFree = isPreviewFree();
        boolean pFullLock = isPreviewFullLocked();
        if (previewColorCursor >= selSmartThemes.size()) previewColorCursor = 0;
        String activeTheme = pFree ? "gold" : selSmartThemes.get(previewColorCursor);

        int[] vis = getThemeVisuals(activeTheme);
        int[] pal = MiqatAdaptiveWidgetProvider.resolveThemePalette(activeTheme);
        int primaryTxt = pal[0];
        int mutedTxt = pal[1];
        int accentTxt = pal[2];
        int dividerCol = pal[3];
        int pillTxt = pal[4];

        GradientDrawable cardBg = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[] { vis[0], vis[1], vis[2] }
        );
        cardBg.setCornerRadius(dp(20));
        previewCard.setBackground(cardBg);
        previewCard.setPadding(dp(12), dp(10), dp(12), dp(10));
        previewCard.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);

        SharedPreferences data = getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_DATA, Context.MODE_PRIVATE);
        String city = MiqatAdaptiveWidgetProvider.extractShortTownName(data.getString("city", "مكة"), lang);
        String[] times = new String[] {
            data.getString("fajr", "05:31"),
            data.getString("sunrise", "07:02"),
            data.getString("dhuhr", "12:18"),
            data.getString("asr", "15:22"),
            data.getString("maghrib", "17:43"),
            data.getString("isha", "19:13")
        };
        String[] labels = MiqatAdaptiveWidgetProvider.getPrayerLabelsForLang(lang);

        previewCard.addView(makeHeaderPreview(city, activeTheme, primaryTxt, mutedTxt, accentTxt));

        View div = new View(this);
        div.setBackgroundColor(dividerCol);
        LinearLayout.LayoutParams divLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1));
        divLp.topMargin = dp(5);
        divLp.bottomMargin = dp(5);
        previewCard.addView(div, divLp);

        Bitmap blurTimeBmp = pFree ? MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("05:30", 110, 34, primaryTxt) : null;
        Bitmap blurOnPillBmp = pFullLock ? MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("05:30", 110, 34, pillTxt) : null;

        for (int i = 0; i < 6; i++) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(11), dp(5), dp(11), dp(5));
            boolean act = (i == 0);
            if (act) {
                GradientDrawable pBg = new GradientDrawable(
                        GradientDrawable.Orientation.BL_TR,
                        new int[] { vis[3], vis[4], vis[5] }
                );
                pBg.setCornerRadius(dp(13));
                row.setBackground(pBg);
            }
            boolean blurHere = (pFree && !act) || (pFullLock && act);
            if (blurHere) {
                ImageView bIv = new ImageView(this);
                bIv.setImageBitmap(act ? blurOnPillBmp : blurTimeBmp);
                bIv.setScaleType(ImageView.ScaleType.FIT_START);
                row.addView(bIv, new LinearLayout.LayoutParams(dp(54), dp(18)));
            } else {
                TextView tTv = makeTv(times[i], act ? pillTxt : primaryTxt, 13.5f);
                tTv.setGravity(Gravity.LEFT | Gravity.CENTER_VERTICAL);
                row.addView(tTv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            }
            TextView lTv = makeTv(labels[i], act ? pillTxt : primaryTxt, 13.5f);
            lTv.setGravity(Gravity.RIGHT | Gravity.CENTER_VERTICAL);
            row.addView(lTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            LinearLayout.LayoutParams rLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rLp.topMargin = dp(2);
            rLp.bottomMargin = dp(2);
            previewCard.addView(row, rLp);
        }

        if (!pFree && selSmartThemes.size() > 1) {
            previewCard.addView(makePreviewPagerBar(selSmartThemes.size(), previewColorCursor, "gold".equals(activeTheme) ? accentTxt : mutedTxt));
        }
    }

    private void renderClassicOrSoftPreview() {
        boolean isClassic = "classic".equals(activeWidgetType);
        List<String> list = isClassic ? selClassicThemes : selSoftThemes;
        if (previewColorCursor >= list.size()) previewColorCursor = 0;
        int idx = 0;
        try { idx = Integer.parseInt(list.get(previewColorCursor)); } catch (Exception ignored) {}
        idx = Math.max(0, Math.min(3, idx));

        boolean pFree = isPreviewFree();
        boolean pFullLock = isPreviewFullLocked();
        boolean isLight = !isClassic;

        String[] classicDrawables = new String[] { "widget_bg_emerald", "widget_bg_lapis", "widget_bg_burgundy", "widget_bg_kiswah" };
        String[] softDrawables = new String[] { "widget_bg_pearl", "widget_bg_lavender", "widget_bg_rose", "widget_bg_mint" };
        String bgResName = isClassic ? classicDrawables[idx] : softDrawables[idx];
        int bgResId = getResources().getIdentifier(bgResName, "drawable", getPackageName());

        String visId = (isClassic ? "c" : "s") + idx;
        int[] vis = getThemeVisuals(visId);

        int primaryTxt = isLight ? Color.parseColor("#3D242C") : Color.WHITE;
        int subTxt = isLight ? Color.parseColor("#6B4E57") : Color.parseColor("#D9FFFFFF");

        previewCard.setBackground(null);
        previewCard.setPadding(0, 0, 0, 0);

        FrameLayout card = new FrameLayout(this);
        GradientDrawable fallbackBg = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[] { vis[0], vis[1], vis[2] }
        );
        fallbackBg.setCornerRadius(dp(20));
        card.setBackground(fallbackBg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            card.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
            card.setClipToOutline(true);
        }

        int previewCardH = dp(348);
        if (bgResId != 0) {
            ImageView bgIv = new ImageView(this);
            bgIv.setImageResource(bgResId);
            bgIv.setScaleType(ImageView.ScaleType.CENTER_CROP);
            card.addView(bgIv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, previewCardH));
        }

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        content.setPadding(dp(11), dp(8), dp(11), dp(8));

        SharedPreferences data = getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_DATA, Context.MODE_PRIVATE);
        String city = MiqatAdaptiveWidgetProvider.extractShortTownName(data.getString("city", "مكة"), lang);
        String[] times = new String[] {
            data.getString("fajr", "05:31"),
            data.getString("sunrise", "07:02"),
            data.getString("dhuhr", "12:18"),
            data.getString("asr", "15:22"),
            data.getString("maghrib", "17:43"),
            data.getString("isha", "19:13")
        };
        String[] labels = MiqatAdaptiveWidgetProvider.getPrayerLabelsForLang(lang);

        // ترويسة مصغرة + زر التبديل ‹ غير اللون ›
        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView locTv = new TextView(this);
        locTv.setText(city + " • " + data.getString("dateText", "ميقات"));
        locTv.setTextColor(primaryTxt);
        locTv.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 11.5f);
        locTv.setTypeface(null, Typeface.BOLD);
        locTv.setMaxLines(1);
        locTv.setEllipsize(android.text.TextUtils.TruncateAt.END);
        locTv.setIncludeFontPadding(false);
        LinearLayout.LayoutParams locLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        locLp.setMarginEnd(dp(6));
        top.addView(locTv, locLp);

        TextView themePill = new TextView(this);
        themePill.setText("‹ 🎨 " + tr("غير اللون", "Couleur", "Color") + " ›");
        themePill.setTextColor(primaryTxt);
        themePill.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 10.5f);
        themePill.setTypeface(null, Typeface.BOLD);
        themePill.setMaxLines(1);
        themePill.setIncludeFontPadding(false);
        themePill.setPadding(dp(8), dp(4), dp(8), dp(4));
        GradientDrawable tpBg = new GradientDrawable();
        tpBg.setColor(isLight ? Color.parseColor("#E0FFFFFF") : Color.parseColor("#88000000"));
        tpBg.setStroke(dp(1), isLight ? Color.parseColor("#B85E69") : Color.parseColor("#E5B85B"));
        tpBg.setCornerRadius(dp(14));
        themePill.setBackground(tpBg);
        themePill.setOnClickListener(v -> stepPreviewColor(1));
        top.addView(themePill);
        content.addView(top);

        // المنطقة العلوية (وزن 1.68 مقابل 1.00 للجدول) لإظهار المسجد وعبارة «ميقات» بالكامل دون أي تداخل
        LinearLayout mid = new LinearLayout(this);
        mid.setOrientation(LinearLayout.HORIZONTAL);
        mid.setGravity(Gravity.TOP);
        mid.setPadding(0, dp(16), 0, 0);

        LinearLayout rightStat = new LinearLayout(this);
        rightStat.setOrientation(LinearLayout.VERTICAL);
        rightStat.setGravity(Gravity.CENTER);
        TextView rLbl = new TextView(this);
        rLbl.setText(labels[2]);
        rLbl.setTextColor(isLight ? vis[3] : Color.parseColor("#E5B85B"));
        rLbl.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 12.5f);
        rLbl.setTypeface(null, Typeface.BOLD);
        rLbl.setMaxLines(1);
        rLbl.setIncludeFontPadding(false);
        rightStat.addView(rLbl);
        if (pFullLock) {
            ImageView bIv = new ImageView(this);
            bIv.setImageBitmap(MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("12:41", 110, 34, primaryTxt));
            LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(dp(56), dp(18));
            bLp.topMargin = dp(3);
            rightStat.addView(bIv, bLp);
        } else {
            TextView rVal = new TextView(this);
            rVal.setText(times[2]);
            rVal.setTextColor(primaryTxt);
            rVal.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 17f);
            rVal.setTypeface(null, Typeface.BOLD);
            rVal.setMaxLines(1);
            rVal.setIncludeFontPadding(false);
            LinearLayout.LayoutParams rvLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rvLp.topMargin = dp(2);
            rightStat.addView(rVal, rvLp);
        }
        mid.addView(rightStat, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        // فراغ وسط أوسع لتجنب المئذنتين والقبة وعبارة «ميقات» تماماً
        mid.addView(new View(this), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1.30f));

        LinearLayout leftStat = new LinearLayout(this);
        leftStat.setOrientation(LinearLayout.VERTICAL);
        leftStat.setGravity(Gravity.CENTER);
        TextView lLbl = new TextView(this);
        lLbl.setText(tr("متبقي", "Reste", "Left"));
        lLbl.setTextColor(isLight ? vis[3] : Color.parseColor("#E5B85B"));
        lLbl.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 12.5f);
        lLbl.setTypeface(null, Typeface.BOLD);
        lLbl.setMaxLines(1);
        lLbl.setIncludeFontPadding(false);
        leftStat.addView(lLbl);
        if (pFree) {
            ImageView bIv = new ImageView(this);
            bIv.setImageBitmap(MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("-00:45", 110, 34, primaryTxt));
            LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(dp(56), dp(18));
            bLp.topMargin = dp(3);
            leftStat.addView(bIv, bLp);
        } else {
            TextView lVal = new TextView(this);
            lVal.setText("-00:45");
            lVal.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
            lVal.setTextDirection(View.TEXT_DIRECTION_LTR);
            lVal.setTextColor(primaryTxt);
            lVal.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 17f);
            lVal.setTypeface(null, Typeface.BOLD);
            lVal.setMaxLines(1);
            lVal.setIncludeFontPadding(false);
            LinearLayout.LayoutParams lvLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lvLp.topMargin = dp(2);
            leftStat.addView(lVal, lvLp);
        }
        mid.addView(leftStat, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        content.addView(mid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1.68f));

        // الشريط الذهبي أسفل عبارة «ميقات» بمسافة مريحة ونظيفة
        View bar = new View(this);
        GradientDrawable barBg = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[] { Color.parseColor("#C89B3C"), Color.parseColor("#F7DC94") }
        );
        barBg.setCornerRadius(dp(4));
        bar.setBackground(barBg);
        LinearLayout.LayoutParams barLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4));
        barLp.topMargin = dp(2);
        barLp.bottomMargin = dp(5);
        content.addView(bar, barLp);

        // جدول الصلوات في الثلث السفلي (عمودان × 3 صفوف متساوية الارتفاع تملأ أسفل البطاقة بتناسق)
        Bitmap blurCellBmp = pFree ? MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("05:30", 96, 30, primaryTxt) : null;
        Bitmap blurActiveBmp = pFullLock ? MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("12:41", 96, 30, Color.WHITE) : null;

        LinearLayout grid = new LinearLayout(this);
        grid.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout colR = new LinearLayout(this); colR.setOrientation(LinearLayout.VERTICAL);
        LinearLayout colL = new LinearLayout(this); colL.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams colRLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
        colRLp.setMarginEnd(dp(4));
        LinearLayout.LayoutParams colLLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
        colLLp.setMarginStart(dp(4));

        for (int i = 0; i < 6; i++) {
            boolean isNext = (i == 2);
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(8), dp(2), dp(8), dp(2));

            GradientDrawable rBg = new GradientDrawable();
            rBg.setCornerRadius(dp(9));
            if (isNext) {
                rBg.setColors(new int[] { vis[3], vis[4] });
                rBg.setStroke(dp(1), vis[5]);
            } else {
                rBg.setColor(isLight ? Color.parseColor("#44FFFFFF") : Color.parseColor("#1AFFFFFF"));
                rBg.setStroke(dp(1), isLight ? Color.parseColor("#443D242C") : Color.parseColor("#38FFFFFF"));
            }
            row.setBackground(rBg);

            int txtCol = isNext ? Color.WHITE : primaryTxt;
            TextView pName = new TextView(this);
            pName.setText(labels[i]);
            pName.setTextColor(txtCol);
            pName.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 12f);
            pName.setTypeface(null, Typeface.BOLD);
            pName.setMaxLines(1);
            pName.setEllipsize(android.text.TextUtils.TruncateAt.END);
            pName.setIncludeFontPadding(false);
            pName.setGravity(Gravity.CENTER_VERTICAL);
            row.addView(pName, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));

            boolean blurThis = (pFree && !isNext) || (pFullLock && isNext);
            if (blurThis) {
                ImageView bIv = new ImageView(this);
                bIv.setImageBitmap(isNext ? blurActiveBmp : blurCellBmp);
                bIv.setScaleType(ImageView.ScaleType.FIT_CENTER);
                row.addView(bIv, new LinearLayout.LayoutParams(dp(42), dp(15)));
            } else {
                TextView pTime = new TextView(this);
                pTime.setText(times[i]);
                pTime.setTextColor(txtCol);
                pTime.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 12f);
                pTime.setTypeface(null, Typeface.BOLD);
                pTime.setMaxLines(1);
                pTime.setIncludeFontPadding(false);
                pTime.setGravity(Gravity.CENTER_VERTICAL);
                row.addView(pTime, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT));
            }

            LinearLayout.LayoutParams rLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
            rLp.topMargin = dp(2);
            rLp.bottomMargin = dp(2);
            if (i < 3) colR.addView(row, rLp); else colL.addView(row, rLp);
        }

        grid.addView(colR, colRLp);
        grid.addView(colL, colLLp);
        content.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1.00f));

        card.addView(content, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, previewCardH));
        previewCard.addView(card, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, previewCardH));

        if (list.size() > 1) {
            previewCard.addView(makePreviewPagerBar(list.size(), previewColorCursor, Color.parseColor("#F5C842")));
        }
    }

    private LinearLayout makePreviewPagerBar(int count, int activeIdx, int tintColor) {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        bar.setGravity(Gravity.CENTER);
        bar.setPadding(0, dp(6), 0, dp(2));

        TextView prevBtn = new TextView(this);
        prevBtn.setText("‹");
        prevBtn.setTextColor(tintColor);
        prevBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        prevBtn.setTypeface(null, Typeface.BOLD);
        prevBtn.setGravity(Gravity.CENTER);
        prevBtn.setOnClickListener(v -> stepPreviewColor(-1));
        bar.addView(prevBtn, new LinearLayout.LayoutParams(dp(44), dp(28)));

        StringBuilder dots = new StringBuilder();
        for (int i = 0; i < count; i++) {
            if (i > 0) dots.append("  ");
            dots.append(i == activeIdx ? "●" : "○");
        }
        TextView dotsTv = new TextView(this);
        dotsTv.setText(dots.toString());
        dotsTv.setTextColor(tintColor);
        dotsTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        dotsTv.setGravity(Gravity.CENTER);
        dotsTv.setOnClickListener(v -> stepPreviewColor(1));
        bar.addView(dotsTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView nextBtn = new TextView(this);
        nextBtn.setText("›");
        nextBtn.setTextColor(tintColor);
        nextBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        nextBtn.setTypeface(null, Typeface.BOLD);
        nextBtn.setGravity(Gravity.CENTER);
        nextBtn.setOnClickListener(v -> stepPreviewColor(1));
        bar.addView(nextBtn, new LinearLayout.LayoutParams(dp(44), dp(28)));

        return bar;
    }

    private LinearLayout makeHeaderPreview(String city, String activeTheme, int primaryTxt, int mutedTxt, int accentTxt) {
        LinearLayout hdr = new LinearLayout(this);
        hdr.setOrientation(LinearLayout.HORIZONTAL);
        hdr.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        hdr.setGravity(Gravity.CENTER_VERTICAL);

        TextView gearTv = makeTv("⚙", "gold".equals(activeTheme) ? accentTxt : mutedTxt, 14f);
        gearTv.setPadding(0, 0, dp(5), 0);
        hdr.addView(gearTv);

        if (isPreviewFree()) {
            ImageView blurCdIv = new ImageView(this);
            blurCdIv.setImageBitmap(MiqatAdaptiveWidgetProvider.createBlurredTextBitmap("-03:45", 130, 34, accentTxt));
            blurCdIv.setScaleType(ImageView.ScaleType.FIT_START);
            hdr.addView(blurCdIv, new LinearLayout.LayoutParams(dp(58), dp(18)));
        } else {
            hdr.addView(makeTv("-09:30", accentTxt, 12.5f));
        }

        TextView cTv = makeTv(city, primaryTxt, 14.5f);
        cTv.setGravity(Gravity.RIGHT | Gravity.CENTER_VERTICAL);
        cTv.setPadding(dp(6), 0, dp(8), 0);
        hdr.addView(cTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        hdr.addView(makePreviewLogo(dp(32), "gold".equals(activeTheme)));
        return hdr;
    }

    private ImageView makePreviewLogo(int sizePx, boolean withGoldRing) {
        ImageView iv = new ImageView(this);
        int logoRes = getResources().getIdentifier("miqat_widget_logo", "drawable", getPackageName());
        if (logoRes != 0) iv.setImageResource(logoRes);
        iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
        if (withGoldRing) {
            int ringRes = getResources().getIdentifier("bg_mq_logo_ring_gold", "drawable", getPackageName());
            if (ringRes != 0) iv.setBackgroundResource(ringRes);
            int p = dp(3);
            iv.setPadding(p, p, p, p);
        }
        iv.setLayoutParams(new LinearLayout.LayoutParams(sizePx, sizePx));
        return iv;
    }

    private TextView makeTv(String txt, int color, float sp) {
        TextView tv = new TextView(this);
        tv.setText(txt);
        tv.setTextColor(color);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        tv.setTypeface(getActiveTypeface());
        tv.setMaxLines(1);
        return tv;
    }

    private void showDevPasswordDialog() {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setPadding(dp(20), dp(12), dp(20), dp(6));

        EditText passInput = new EditText(this);
        passInput.setHint(tr("أدخل كلمة مرور المطور", "Mot de passe développeur", "Enter developer password"));
        passInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        passInput.setSingleLine(true);
        wrap.addView(passInput, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        new AlertDialog.Builder(this)
                .setTitle(tr("حماية وضع المطور (PRO)", "Mode développeur (PRO)", "Developer Mode (PRO)"))
                .setMessage(tr("أدخل كلمة المرور لفتح لوحة اختبار مراحل الويجت:", "Entrez le mot de passe pour ouvrir le panneau de test :", "Enter password to open widget test panel:"))
                .setView(wrap)
                .setPositiveButton(tr("دخول", "Entrer", "Unlock"), (dlg, which) -> {
                    String entered = passInput.getText() != null ? passInput.getText().toString().trim() : "";
                    if (MiqatAdaptiveWidgetProvider.verifyDevPassword(this, entered)) {
                        showDevToolsMenuDialog();
                    } else {
                        Toast.makeText(this, tr("كلمة المرور غير صحيحة", "Mot de passe incorrect", "Incorrect password"), Toast.LENGTH_SHORT).show();
                    }
                })
                .setNegativeButton(tr("إلغاء", "Annuler", "Cancel"), null)
                .show();
    }

    private void showDevToolsMenuDialog() {
        int curTest = MiqatAdaptiveWidgetProvider.getTestLockStage(this);
        String[] items = new String[] {
            (curTest == 0 ? "✓ " : "") + tr("الوضع الطبيعي (PRO / التجربة الأولى)", "Mode normal (PRO / 1er essai)", "Normal Mode (PRO / 1st Trial)"),
            (curTest == 1 ? "✓ " : "") + tr("اختبار المرحلة 2 (مجاني بعد 60 يوماً)", "Test étape 2 (Gratuit après 60j)", "Test Stage 2 (Free after 60d)"),
            (curTest == 2 ? "✓ " : "") + tr("اختبار المرحلة 3 (قفل كلي للتوقيت)", "Test étape 3 (Verrou complet)", "Test Stage 3 (Full Lock)"),
            tr("تغيير كلمة مرور المطور", "Changer le mot de passe", "Change Developer Password")
        };

        new AlertDialog.Builder(this)
                .setTitle(tr("لوحة اختبار المطور (الويجت والمصحف)", "Panneau de test (Widgets & Mushaf)", "Developer Test (Widgets & Mushaf)"))
                .setItems(items, (dlg, which) -> {
                    if (which == 3) {
                        showChangeDevPasswordDialog();
                        return;
                    }
                    MiqatAdaptiveWidgetProvider.setTestLockStage(this, which);
                    MiqatAdaptiveWidgetProvider.updateAllWidgets(this);
                    Toast.makeText(this, tr("تم تحديث وضع الاختبار للويجت وخلفيات المصحف", "Mode test mis à jour (widgets et Mushaf)", "Test mode updated (widgets & Mushaf)"), Toast.LENGTH_SHORT).show();
                    recreate();
                })
                .setNegativeButton(tr("إغلاق", "Fermer", "Close"), null)
                .show();
    }

    private void showChangeDevPasswordDialog() {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setPadding(dp(20), dp(12), dp(20), dp(6));

        EditText newPassInput = new EditText(this);
        newPassInput.setHint(tr("كلمة المرور الجديدة (4 أحرف على الأقل)", "Nouveau mot de passe (min. 4)", "New password (min 4 chars)"));
        newPassInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        newPassInput.setSingleLine(true);
        wrap.addView(newPassInput, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        EditText confirmInput = new EditText(this);
        confirmInput.setHint(tr("تأكيد كلمة المرور الجديدة", "Confirmer le nouveau mot de passe", "Confirm new password"));
        confirmInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        confirmInput.setSingleLine(true);
        LinearLayout.LayoutParams cLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        cLp.topMargin = dp(8);
        wrap.addView(confirmInput, cLp);

        new AlertDialog.Builder(this)
                .setTitle(tr("تغيير كلمة مرور المطور", "Changer le mot de passe", "Change Developer Password"))
                .setView(wrap)
                .setPositiveButton(tr("حفظ", "Enregistrer", "Save"), (dlg, which) -> {
                    String p1 = newPassInput.getText() != null ? newPassInput.getText().toString().trim() : "";
                    String p2 = confirmInput.getText() != null ? confirmInput.getText().toString().trim() : "";
                    if (p1.length() < 4 || !p1.equals(p2)) {
                        Toast.makeText(this, tr("تأكد من تطابق كلمة المرور (4 أحرف على الأقل)", "Vérifiez le mot de passe", "Check password match (min 4)"), Toast.LENGTH_SHORT).show();
                        return;
                    }
                    MiqatAdaptiveWidgetProvider.saveLocalDevPassword(this, p1);
                    Toast.makeText(this, tr("تم تغيير كلمة مرور المطور بنجاح", "Mot de passe mis à jour", "Password updated"), Toast.LENGTH_SHORT).show();
                })
                .setNeutralButton(tr("استعادة الافتراضية", "Réinitialiser", "Reset Default"), (dlg, which) -> {
                    MiqatAdaptiveWidgetProvider.resetLocalDevPassword(this);
                    Toast.makeText(this, tr("تمت استعادة كلمة المرور الافتراضية", "Mot de passe restauré", "Default restored"), Toast.LENGTH_SHORT).show();
                })
                .setNegativeButton(tr("إلغاء", "Annuler", "Cancel"), null)
                .show();
    }
}
`,
    "utf8"
  );

  // شاشة معرض الويجت الثلاثة الرأسية (مطابقة تماماً لصفحة اختيار الويجت في أندرويد/سامسونج)
  fs.writeFileSync(
    path.join(JAVA_PKG_DIR, "MiqatWidgetGalleryActivity.java"),
    `package com.miqat.app;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.animation.LinearInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;

public class MiqatWidgetGalleryActivity extends Activity {
    private String lang = "ar";
    private final Handler galleryShimmerHandler = new Handler(Looper.getMainLooper());
    private Runnable galleryShimmerRunnable = null;
    private ValueAnimator galleryShimmerAnimator = null;
    private float galleryShimmerProgress = -1f;
    private final List<View> galleryShimmerViews = new ArrayList<>();

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private String tr(String ar, String fr, String en) {
        if ("ar".equals(lang)) return ar;
        if ("fr".equals(lang)) return fr;
        return en;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                getWindow().setStatusBarColor(Color.parseColor("#FF000000"));
                getWindow().setNavigationBarColor(Color.parseColor("#FF000000"));
            } catch (Exception ignored) {}
        }

        SharedPreferences data = getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_DATA, Context.MODE_PRIVATE);
        lang = data.getString("lang", "ar");

        LinearLayout outer = new LinearLayout(this);
        outer.setOrientation(LinearLayout.VERTICAL);
        outer.setBackgroundColor(Color.parseColor("#FF000000"));
        outer.setFitsSystemWindows(false);

        final int basePadH = dp(10);
        final int basePadTop = dp(10);
        final int basePadBot = dp(14);
        outer.setPadding(basePadH, basePadTop + dp(26), basePadH, basePadBot + dp(34));

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
            outer.setOnApplyWindowInsetsListener((v, insets) -> {
                int inLeft = 0;
                int inTop = dp(26);
                int inRight = 0;
                int inBottom = dp(34);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    android.graphics.Insets sb = insets.getInsets(
                            android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout()
                    );
                    inLeft = sb.left;
                    inTop = Math.max(sb.top, dp(20));
                    inRight = sb.right;
                    inBottom = Math.max(sb.bottom, dp(24));
                } else {
                    inLeft = insets.getSystemWindowInsetLeft();
                    inTop = Math.max(insets.getSystemWindowInsetTop(), dp(20));
                    inRight = insets.getSystemWindowInsetRight();
                    inBottom = Math.max(insets.getSystemWindowInsetBottom(), dp(24));
                }
                outer.setPadding(basePadH + inLeft, basePadTop + inTop, basePadH + inRight, basePadBot + inBottom);
                return insets;
            });
        }

        // شريط علوي مطابق للفيديو: أيقونة ميقات + اسم التطبيق + رقم 3 + زر إغلاق ناعم
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(12), dp(8), dp(12), dp(12));

        ImageView appIcon = new ImageView(this);
        int logoRes = getResources().getIdentifier("miqat_widget_logo", "drawable", getPackageName());
        if (logoRes == 0) logoRes = getApplicationInfo().icon;
        if (logoRes != 0) appIcon.setImageResource(logoRes);
        appIcon.setScaleType(ImageView.ScaleType.FIT_CENTER);
        LinearLayout.LayoutParams icoLp = new LinearLayout.LayoutParams(dp(36), dp(36));
        icoLp.setMarginEnd(dp(12));
        header.addView(appIcon, icoLp);

        TextView appNameTv = new TextView(this);
        appNameTv.setText(MiqatAdaptiveWidgetProvider.isRtlLang(lang) ? "ميقات" : "Miqat");
        appNameTv.setTextColor(Color.WHITE);
        appNameTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f);
        appNameTv.setTypeface(null, Typeface.BOLD);
        header.addView(appNameTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView countTv = new TextView(this);
        countTv.setText("3");
        countTv.setTextColor(Color.parseColor("#FFD4D4D8"));
        countTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f);
        countTv.setTypeface(null, Typeface.BOLD);
        countTv.setPadding(dp(8), 0, dp(10), 0);
        header.addView(countTv);

        TextView closeBtn = new TextView(this);
        closeBtn.setText("✕");
        closeBtn.setTextColor(Color.WHITE);
        closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        closeBtn.setGravity(Gravity.CENTER);
        GradientDrawable closeBg = new GradientDrawable();
        closeBg.setColor(Color.parseColor("#24FFFFFF"));
        closeBg.setCornerRadius(dp(17));
        closeBtn.setBackground(closeBg);
        closeBtn.setOnClickListener(v -> finish());
        header.addView(closeBtn, new LinearLayout.LayoutParams(dp(34), dp(34)));

        outer.addView(header, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // البطاقة الداكنة ذات الزوايا الدائرية الكبيرة (مطابقة تماماً لبطاقة الويجت في سامسونج)
        ScrollView scroll = new ScrollView(this);
        scroll.setVerticalScrollBarEnabled(false);
        GradientDrawable sheetBg = new GradientDrawable();
        sheetBg.setColor(Color.parseColor("#FF202124"));
        sheetBg.setCornerRadius(dp(26));
        scroll.setBackground(sheetBg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            scroll.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
            scroll.setClipToOutline(true);
        }

        LinearLayout listCol = new LinearLayout(this);
        listCol.setOrientation(LinearLayout.VERTICAL);
        listCol.setGravity(Gravity.CENTER_HORIZONTAL);
        listCol.setPadding(dp(18), dp(22), dp(18), dp(26));
        scroll.addView(listCol, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // 1. الويجت الذكي PRO (3x3)
        listCol.addView(buildWidgetShowcaseItem(
                "adaptive",
                "widget_preview_adaptive",
                dp(218),
                dp(268),
                tr("ميقات — ويجت ذكي PRO (تشكيل وتلوين تلقائي)", "Miqat — Widget intelligent PRO", "Miqat — Smart Widget PRO"),
                "3x3",
                tr(
                    "ويجت ذكي متأقلم لمواقيت الصلاة (ميزة PRO مجانية خلال الفترة التجريبية): يتحول تلقائياً بين العمودي والمربع والمستطيل والأفقي مع 12 لوناً.",
                    "Widget intelligent adaptatif (PRO gratuit durant l'essai) : s'adapte en vertical, carré ou horizontal avec 12 couleurs.",
                    "Adaptive smart prayer widget (PRO free during trial): auto-fits vertical, square, or horizontal with 12 themes."
                )
        ));

        // 2. ميقات – كلاسيكي (4x4)
        listCol.addView(buildWidgetShowcaseItem(
                "classic",
                "widget_miqat_large",
                dp(274),
                dp(316),
                tr("ميقات – كلاسيكي", "Miqat – Classique", "Miqat – Classic"),
                "4x4",
                ""
        ));

        // 3. ميقات – لمسة ناعمة (4x4)
        listCol.addView(buildWidgetShowcaseItem(
                "soft",
                "widget_miqat_soft_preview",
                dp(274),
                dp(316),
                tr("ميقات – لمسة ناعمة", "Miqat – Touche douce", "Miqat – Soft Touch"),
                "4x4",
                ""
        ));

        outer.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(outer);
        startGalleryShimmer();
    }

    @Override
    protected void onDestroy() {
        galleryShimmerHandler.removeCallbacksAndMessages(null);
        if (galleryShimmerAnimator != null) {
            galleryShimmerAnimator.cancel();
            galleryShimmerAnimator = null;
        }
        super.onDestroy();
    }

    private void startGalleryShimmer() {
        if (galleryShimmerViews.isEmpty()) return;
        galleryShimmerRunnable = new Runnable() {
            @Override
            public void run() {
                if (isFinishing() || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR1 && isDestroyed())) return;
                if (galleryShimmerAnimator != null) galleryShimmerAnimator.cancel();
                galleryShimmerAnimator = ValueAnimator.ofFloat(0f, 1f);
                galleryShimmerAnimator.setDuration(1350L);
                galleryShimmerAnimator.setInterpolator(new LinearInterpolator());
                galleryShimmerAnimator.addUpdateListener(anim -> {
                    galleryShimmerProgress = (Float) anim.getAnimatedValue();
                    for (int i = 0; i < galleryShimmerViews.size(); i++) galleryShimmerViews.get(i).invalidate();
                });
                galleryShimmerAnimator.addListener(new AnimatorListenerAdapter() {
                    @Override
                    public void onAnimationEnd(Animator animation) {
                        galleryShimmerProgress = -1f;
                        for (int i = 0; i < galleryShimmerViews.size(); i++) galleryShimmerViews.get(i).invalidate();
                        if (!isFinishing() && (Build.VERSION.SDK_INT < Build.VERSION_CODES.JELLY_BEAN_MR1 || !isDestroyed())) {
                            galleryShimmerHandler.postDelayed(galleryShimmerRunnable, 3500L);
                        }
                    }
                });
                galleryShimmerAnimator.start();
            }
        };
        galleryShimmerHandler.postDelayed(galleryShimmerRunnable, 550L);
    }

    private TextView makeGalleryProBadge(String txt) {
        final boolean lampLit = MiqatAdaptiveWidgetProvider.isFreeLockedMode(this);
        final Paint badgeShimmerPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Path badgeClipPath = new Path();
        final RectF badgeRectF = new RectF();
        final float badgeRadiusPx = dp(12);

        TextView badge = new TextView(this) {
            @Override
            protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                if (!lampLit) return;
                int w = getWidth();
                int h = getHeight();
                if (galleryShimmerProgress < 0f || galleryShimmerProgress > 1f || w <= 0 || h <= 0) return;
                float beamW = Math.max(dp(26), w * 0.56f);
                float startX = w + beamW * 0.65f;
                float endX = -beamW * 0.65f;
                float cx = startX + (endX - startX) * galleryShimmerProgress;
                int[] colors = new int[] { 0x00FFFFFF, 0x48D1FAE5, 0xB8FFFFFF, 0x48D1FAE5, 0x00FFFFFF };
                badgeShimmerPaint.setShader(new LinearGradient(
                        cx - beamW / 2f, 0f,
                        cx + beamW / 2f, 0f,
                        colors,
                        null,
                        Shader.TileMode.CLAMP
                ));
                badgeClipPath.reset();
                badgeRectF.set(0f, 0f, w, h);
                badgeClipPath.addRoundRect(badgeRectF, badgeRadiusPx, badgeRadiusPx, Path.Direction.CW);
                canvas.save();
                canvas.clipPath(badgeClipPath);
                canvas.rotate(18f, cx, h / 2f);
                canvas.drawRect(cx - beamW / 2f, -h, cx + beamW / 2f, h * 2f, badgeShimmerPaint);
                canvas.restore();
            }
        };
        badge.setText(txt);
        badge.setTextColor(lampLit ? Color.parseColor("#06261B") : Color.parseColor("#140E02"));
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, lampLit ? 10.4f : 9.4f);
        badge.setTypeface(Typeface.create("sans-serif", lampLit ? Typeface.BOLD : Typeface.NORMAL));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            badge.setLetterSpacing(0.08f);
            badge.setElevation(lampLit ? dp(3) : 0);
            badge.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
            badge.setClipToOutline(true);
        }
        badge.setGravity(Gravity.CENTER);
        badge.setPadding(dp(lampLit ? 9 : 7), dp(2), dp(lampLit ? 9 : 7), dp(2));
        GradientDrawable gd;
        if (lampLit) {
            gd = new GradientDrawable(
                    GradientDrawable.Orientation.BL_TR,
                    new int[] {
                        Color.parseColor("#FF9E6B09"),
                        Color.parseColor("#FFE5B324"),
                        Color.parseColor("#FFFFF3B0"),
                        Color.parseColor("#FFD19312")
                    }
            );
            gd.setStroke(Math.max(2, dp(1)), Color.parseColor("#FFFFF6CC"));
            galleryShimmerViews.add(badge);
        } else {
            gd = new GradientDrawable();
            gd.setColor(Color.parseColor("#2AFFFFFF"));
            gd.setStroke(dp(1), Color.parseColor("#66140E02"));
        }
        gd.setCornerRadius(badgeRadiusPx);
        badge.setBackground(gd);
        return badge;
    }

    private LinearLayout buildWidgetShowcaseItem(
            final String widgetType,
            String layoutResName,
            int previewW,
            int previewH,
            String title,
            String gridSize,
            String desc
    ) {
        LinearLayout item = new LinearLayout(this);
        item.setOrientation(LinearLayout.VERTICAL);
        item.setGravity(Gravity.CENTER_HORIZONTAL);
        item.setPadding(dp(4), dp(8), dp(4), dp(22));
        item.setClickable(true);
        item.setFocusable(true);

        FrameLayout previewBox = new FrameLayout(this);
        GradientDrawable boxBg = new GradientDrawable();
        boxBg.setColor(Color.parseColor("#FF141518"));
        boxBg.setCornerRadius(dp(22));
        previewBox.setBackground(boxBg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            previewBox.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
            previewBox.setClipToOutline(true);
            previewBox.setElevation(dp(6));
        }

        int layoutId = getResources().getIdentifier(layoutResName, "layout", getPackageName());
        boolean inflated = false;
        if (layoutId != 0) {
            try {
                View inflatedView = LayoutInflater.from(this).inflate(layoutId, previewBox, false);
                disableInteractiveChildren(inflatedView);
                previewBox.addView(inflatedView, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));
                inflated = true;
            } catch (Throwable ignored) {}
        }

        if (!inflated) {
            String fbName = "soft".equals(widgetType) ? "widget_bg_pearl" : "widget_bg_emerald";
            int fbRes = getResources().getIdentifier(fbName, "drawable", getPackageName());
            if (fbRes != 0) {
                ImageView iv = new ImageView(this);
                iv.setImageResource(fbRes);
                iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
                previewBox.addView(iv, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));
            }
        }

        if ("adaptive".equals(widgetType) && !MiqatAdaptiveWidgetProvider.isProSubscriber(this)) {
            TextView proBadge = makeGalleryProBadge("PRO");
            FrameLayout.LayoutParams pbLp = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
            );
            pbLp.gravity = Gravity.TOP | Gravity.END;
            pbLp.topMargin = dp(10);
            pbLp.setMarginEnd(dp(10));
            previewBox.addView(proBadge, pbLp);
        }

        LinearLayout.LayoutParams pLp = new LinearLayout.LayoutParams(previewW, previewH);
        pLp.bottomMargin = dp(12);
        item.addView(previewBox, pLp);

        TextView titleTv = new TextView(this);
        titleTv.setText(title);
        titleTv.setTextColor(Color.WHITE);
        titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
        titleTv.setTypeface(null, Typeface.BOLD);
        titleTv.setGravity(Gravity.CENTER);
        item.addView(titleTv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView sizeTv = new TextView(this);
        sizeTv.setText(gridSize);
        sizeTv.setTextColor(Color.parseColor("#FF9CA3AF"));
        sizeTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        sizeTv.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams sLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sLp.topMargin = dp(3);
        item.addView(sizeTv, sLp);

        if (desc != null && !desc.isEmpty()) {
            TextView descTv = new TextView(this);
            descTv.setText(desc);
            descTv.setTextColor(Color.parseColor("#FF9CA3AF"));
            descTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
            descTv.setGravity(Gravity.CENTER);
            descTv.setLineSpacing(dp(2), 1.15f);
            LinearLayout.LayoutParams dLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            dLp.topMargin = dp(5);
            item.addView(descTv, dLp);
        }

        item.setOnClickListener(v -> openCustomizerForType(widgetType));
        previewBox.setOnClickListener(v -> openCustomizerForType(widgetType));
        return item;
    }

    private void disableInteractiveChildren(View v) {
        if (v == null) return;
        v.setClickable(false);
        v.setFocusable(false);
        if (v instanceof ViewGroup) {
            ViewGroup vg = (ViewGroup) v;
            for (int i = 0; i < vg.getChildCount(); i++) {
                disableInteractiveChildren(vg.getChildAt(i));
            }
        }
    }

    private void openCustomizerForType(String widgetType) {
        try {
            Intent intent = new Intent(this, MiqatWidgetConfigActivity.class);
            intent.putExtra("miqat_from_app", true);
            intent.putExtra("miqat_widget_type", widgetType);
            try {
                AppWidgetManager awm = AppWidgetManager.getInstance(this);
                ComponentName cn;
                if ("classic".equals(widgetType)) {
                    cn = new ComponentName(getPackageName(), getPackageName() + ".MiqatWidgetClassicProvider");
                } else if ("soft".equals(widgetType)) {
                    cn = new ComponentName(getPackageName(), getPackageName() + ".MiqatWidgetSoftProvider");
                } else {
                    cn = new ComponentName(this, MiqatAdaptiveWidgetProvider.class);
                }
                int[] ids = awm != null ? awm.getAppWidgetIds(cn) : null;
                if (ids != null && ids.length > 0) {
                    intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, ids[0]);
                }
            } catch (Exception ignored) {}
            startActivity(intent);
        } catch (Exception ignored) {}
    }
}
`,
    "utf8"
  );

  // إضافة Capacitor لمزامنة أوقات الصلاة وحالة PRO والفترة التجريبية مع الويجت الذكي
  fs.writeFileSync(
    path.join(JAVA_PKG_DIR, "MiqatAdaptiveWidgetPlugin.java"),
    `package com.miqat.app;

import android.Manifest;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "MiqatAdaptiveWidget",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { "android.permission.POST_NOTIFICATIONS" }
        )
    }
)
public class MiqatAdaptiveWidgetPlugin extends Plugin {
    @PluginMethod
    public void syncWidgetData(PluginCall call) {
        Context ctx = getContext();
        if (ctx != null) {
            String lang = call.getString("lang", "ar");
            String shortCity = MiqatAdaptiveWidgetProvider.extractShortTownName(call.getString("city", "مكة"), lang);
            SharedPreferences.Editor ed = ctx.getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_DATA, Context.MODE_PRIVATE).edit();
            ed.putString("fajr", call.getString("fajr", "05:31"))
              .putString("sunrise", call.getString("sunrise", "07:02"))
              .putString("dhuhr", call.getString("dhuhr", "12:18"))
              .putString("asr", call.getString("asr", "15:22"))
              .putString("maghrib", call.getString("maghrib", "17:43"))
              .putString("isha", call.getString("isha", "19:13"))
              .putString("city", shortCity)
              .putString("dateText", call.getString("dateText", "ميقات"))
              .putString("lang", lang);
            if (call.hasOption("proLockEnabled")) {
                ed.putBoolean("pro_lock_enabled", Boolean.TRUE.equals(call.getBoolean("proLockEnabled", true)));
            }
            if (call.hasOption("trialDays")) {
                Integer td = call.getInt("trialDays", MiqatAdaptiveWidgetProvider.DEFAULT_TRIAL_DAYS);
                if (td != null && td >= 0) ed.putInt("pro_trial_days", td);
            }
            if (call.hasOption("stage2Days")) {
                Integer s2 = call.getInt("stage2Days", MiqatAdaptiveWidgetProvider.DEFAULT_STAGE2_DAYS);
                if (s2 != null && s2 >= 0) ed.putInt("pro_stage2_days", s2);
            }
            if (call.hasOption("fullLockEnabled")) {
                ed.putBoolean("pro_full_lock_enabled", Boolean.TRUE.equals(call.getBoolean("fullLockEnabled", true)));
            }
            if (call.hasOption("isProUser")) {
                ed.putBoolean("is_pro_user", Boolean.TRUE.equals(call.getBoolean("isProUser", false)));
            }
            ed.apply();
            if (call.hasOption("serverNowMs")) {
                Long sNow = call.getLong("serverNowMs", 0L);
                if (sNow != null && sNow > 1700000000000L) {
                    MiqatAdaptiveWidgetProvider.recordServerTimeMs(ctx, sNow);
                }
            }
            MiqatAdaptiveWidgetProvider.updateAllWidgets(ctx);

            // مزامنة البيانات الحية مع الويجتين الجديدين (ميقات – كلاسيكي و ميقات – لمسة ناعمة)
            try {
                SharedPreferences.Editor wEd = ctx.getSharedPreferences("MiqatWidgetPrefs", Context.MODE_PRIVATE).edit();
                wEd.putString("fajr", call.getString("fajr", "05:31"))
                   .putString("sunrise", call.getString("sunrise", "07:02"))
                   .putString("dhuhr", call.getString("dhuhr", "12:18"))
                   .putString("asr", call.getString("asr", "15:22"))
                   .putString("maghrib", call.getString("maghrib", "17:43"))
                   .putString("isha", call.getString("isha", "19:13"));
                if (call.hasOption("locationDate")) wEd.putString("location_date", call.getString("locationDate", shortCity));
                else wEd.putString("location_date", shortCity);
                if (call.hasOption("hijriDate")) wEd.putString("hijri_date", call.getString("hijriDate", call.getString("dateText", "")));
                else wEd.putString("hijri_date", call.getString("dateText", ""));
                if (call.hasOption("nextName")) wEd.putString("next_name", call.getString("nextName", "العصر"));
                if (call.hasOption("nextTime")) wEd.putString("next_time", call.getString("nextTime", "15:13"));
                if (call.hasOption("remainingTime")) {
                    String remVal = call.getString("remainingTime", "-00:00");
                    if (remVal != null && !remVal.isEmpty() && !remVal.startsWith("-") && !remVal.startsWith("−")) {
                        remVal = "-" + remVal;
                    }
                    wEd.putString("remaining_time", remVal != null ? remVal : "-00:00");
                }
                if (call.hasOption("progressPct")) {
                    Integer pct = call.getInt("progressPct", 50);
                    if (pct != null) wEd.putInt("progress_pct", Math.max(0, Math.min(100, pct)));
                }
                if (call.hasOption("activePrayer")) wEd.putString("active_prayer", call.getString("activePrayer", "asr"));
                wEd.apply();

                AppWidgetManager awm = AppWidgetManager.getInstance(ctx);
                String[] customProviders = new String[] {
                    ctx.getPackageName() + ".MiqatWidgetClassicProvider",
                    ctx.getPackageName() + ".MiqatWidgetSoftProvider"
                };
                for (String clsName : customProviders) {
                    try {
                        Class<?> pCls = Class.forName(clsName);
                        int[] ids = awm.getAppWidgetIds(new ComponentName(ctx, pCls));
                        if (ids != null && ids.length > 0) {
                            Intent upd = new Intent(ctx, pCls);
                            upd.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
                            upd.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
                            ctx.sendBroadcast(upd);
                        }
                    } catch (Throwable ignored) {}
                }
            } catch (Throwable ignored) {}
        }
        call.resolve();
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        Context ctx = getContext();
        JSObject res = new JSObject();
        if (ctx != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            boolean granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
            if (!granted) {
                requestPermissionForAlias("notifications", call, "notifPermCallback");
                return;
            }
            res.put("granted", true);
        } else {
            res.put("granted", true);
        }
        call.resolve(res);
    }

    @PermissionCallback
    private void notifPermCallback(PluginCall call) {
        Context ctx = getContext();
        boolean granted = true;
        if (ctx != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }
        JSObject res = new JSObject();
        res.put("granted", granted);
        call.resolve(res);
    }

    @PluginMethod
    public void getProStatus(PluginCall call) {
        Context ctx = getContext();
        JSObject res = new JSObject();
        if (ctx != null) {
            int lockStage = MiqatAdaptiveWidgetProvider.getWidgetLockStage(ctx);
            res.put("isProSubscriber", MiqatAdaptiveWidgetProvider.isProSubscriber(ctx));
            res.put("proLockEnabled", MiqatAdaptiveWidgetProvider.isProLockEnabled(ctx));
            res.put("fullLockEnabled", MiqatAdaptiveWidgetProvider.isFullLockEnabled(ctx));
            res.put("trialDays", MiqatAdaptiveWidgetProvider.getTrialDaysTotal(ctx));
            res.put("stage2Days", MiqatAdaptiveWidgetProvider.getStage2DaysTotal(ctx));
            res.put("remainingTrialDays", MiqatAdaptiveWidgetProvider.getRemainingTrialDays(ctx));
            res.put("remainingStage2Days", MiqatAdaptiveWidgetProvider.getRemainingStage2Days(ctx));
            res.put("testLockStage", MiqatAdaptiveWidgetProvider.getTestLockStage(ctx));
            res.put("lockStage", lockStage);
            res.put("freeLocked", lockStage >= 1);
            res.put("hasSavedWidgetOnce", ctx.getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_CFG, Context.MODE_PRIVATE).getBoolean("has_saved_widget_once", false));
        }
        call.resolve(res);
    }

    @PluginMethod
    public void syncProConfig(PluginCall call) {
        Context ctx = getContext();
        if (ctx != null) {
            SharedPreferences.Editor ed = ctx.getSharedPreferences(MiqatAdaptiveWidgetProvider.PREFS_DATA, Context.MODE_PRIVATE).edit();
            if (call.hasOption("proLockEnabled")) {
                ed.putBoolean("pro_lock_enabled", Boolean.TRUE.equals(call.getBoolean("proLockEnabled", true)));
            }
            if (call.hasOption("trialDays")) {
                Integer td = call.getInt("trialDays", MiqatAdaptiveWidgetProvider.DEFAULT_TRIAL_DAYS);
                if (td != null && td >= 0) ed.putInt("pro_trial_days", td);
            }
            if (call.hasOption("stage2Days")) {
                Integer s2 = call.getInt("stage2Days", MiqatAdaptiveWidgetProvider.DEFAULT_STAGE2_DAYS);
                if (s2 != null && s2 >= 0) ed.putInt("pro_stage2_days", s2);
            }
            if (call.hasOption("fullLockEnabled")) {
                ed.putBoolean("pro_full_lock_enabled", Boolean.TRUE.equals(call.getBoolean("fullLockEnabled", true)));
            }
            if (call.hasOption("isProUser")) {
                ed.putBoolean("is_pro_user", Boolean.TRUE.equals(call.getBoolean("isProUser", false)));
            }
            ed.apply();
            if (call.hasOption("serverNowMs")) {
                Long sNow = call.getLong("serverNowMs", 0L);
                if (sNow != null && sNow > 1700000000000L) {
                    MiqatAdaptiveWidgetProvider.recordServerTimeMs(ctx, sNow);
                }
            }
            if (call.hasOption("devPassword") || call.hasOption("devPasswordHash")) {
                MiqatAdaptiveWidgetProvider.applyRemoteDevPassword(
                        ctx,
                        call.getString("devPassword", ""),
                        call.getString("devPasswordHash", "")
                );
            }
            MiqatAdaptiveWidgetProvider.updateAllWidgets(ctx);
        }
        call.resolve();
    }

    @PluginMethod
    public void pinWidget(PluginCall call) {
        Context ctx = getContext();
        JSObject res = new JSObject();
        String type = call.getString("type", "adaptive");
        res.put("type", type);
        if (ctx == null) {
            res.put("supported", false);
            res.put("requested", false);
            call.resolve(res);
            return;
        }
        try {
            ComponentName provider;
            if ("classic".equalsIgnoreCase(type)) {
                provider = new ComponentName(ctx.getPackageName(), ctx.getPackageName() + ".MiqatWidgetClassicProvider");
            } else if ("soft".equalsIgnoreCase(type)) {
                provider = new ComponentName(ctx.getPackageName(), ctx.getPackageName() + ".MiqatWidgetSoftProvider");
            } else {
                provider = new ComponentName(ctx, MiqatAdaptiveWidgetProvider.class);
                String fixedTheme = call.getString("fixedTheme", "");
                if (fixedTheme != null && !fixedTheme.trim().isEmpty()) {
                    MiqatAdaptiveWidgetProvider.setPendingPinTheme(ctx, fixedTheme.trim());
                } else {
                    MiqatAdaptiveWidgetProvider.setPendingPinTheme(ctx, "");
                }
            }
            // التحقق من وجود الـ Receiver في التطبيق قبل طلب التثبيت
            try {
                ctx.getPackageManager().getReceiverInfo(provider, 0);
            } catch (Exception notFound) {
                provider = new ComponentName(ctx, MiqatAdaptiveWidgetProvider.class);
            }

            AppWidgetManager awm = AppWidgetManager.getInstance(ctx);
            boolean supported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && awm != null && awm.isRequestPinAppWidgetSupported();
            res.put("supported", supported);
            if (supported) {
                boolean requested = awm.requestPinAppWidget(provider, null, null);
                res.put("requested", requested);
            } else {
                res.put("requested", false);
            }
        } catch (Throwable t) {
            res.put("supported", false);
            res.put("requested", false);
        }
        call.resolve(res);
    }

    @PluginMethod
    public void openWidgetGallery(PluginCall call) {
        Context ctx = getContext();
        Activity act = getActivity();
        JSObject res = new JSObject();
        if (ctx == null) {
            res.put("opened", false);
            call.resolve(res);
            return;
        }
        try {
            Intent intent = new Intent(ctx, MiqatWidgetGalleryActivity.class);
            if (act != null) {
                act.startActivity(intent);
            } else {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
            res.put("opened", true);
        } catch (Throwable t) {
            res.put("opened", false);
        }
        call.resolve(res);
    }

    @PluginMethod
    public void openWidgetCustomizer(PluginCall call) {
        Context ctx = getContext();
        Activity act = getActivity();
        JSObject res = new JSObject();
        if (ctx == null) {
            res.put("opened", false);
            call.resolve(res);
            return;
        }
        try {
            Intent intent = new Intent(ctx, MiqatWidgetConfigActivity.class);
            intent.putExtra("miqat_from_app", true);
            String reqType = call.getString("widgetType", "adaptive");
            if (reqType != null && !reqType.trim().isEmpty()) {
                intent.putExtra("miqat_widget_type", reqType.trim().toLowerCase(java.util.Locale.US));
            }
            try {
                AppWidgetManager awm = AppWidgetManager.getInstance(ctx);
                int[] ids = awm != null ? awm.getAppWidgetIds(new ComponentName(ctx, MiqatAdaptiveWidgetProvider.class)) : null;
                if (ids != null && ids.length > 0) {
                    intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, ids[0]);
                }
            } catch (Exception ignored) {}
            if (act != null) {
                act.startActivity(intent);
            } else {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
            res.put("opened", true);
        } catch (Throwable t) {
            res.put("opened", false);
        }
        call.resolve(res);
    }

    @PluginMethod
    public void saveWidgetThemes(PluginCall call) {
        Context ctx = getContext();
        JSObject res = new JSObject();
        if (ctx == null) {
            res.put("saved", false);
            call.resolve(res);
            return;
        }
        String widgetType = call.getString("widgetType", "adaptive");
        String themesCsv = call.getString("themesCsv", "gold");
        String fontWeight = call.getString("fontWeight", "thin");
        try {
            if ("classic".equalsIgnoreCase(widgetType) || "soft".equalsIgnoreCase(widgetType)) {
                boolean isClassic = "classic".equalsIgnoreCase(widgetType);
                String allowedKey = isClassic ? "allowed_themes_classic" : "allowed_themes_soft";
                String idxKey = isClassic ? "theme_index_classic" : "theme_index_soft";
                String firstStr = (themesCsv != null && !themesCsv.trim().isEmpty()) ? themesCsv.split(",")[0].trim() : "0";
                int firstIdx = 0;
                try { firstIdx = Integer.parseInt(firstStr); } catch (Exception ignored) {}
                ctx.getSharedPreferences("MiqatWidgetPrefs", Context.MODE_PRIVATE).edit()
                        .putString(allowedKey, themesCsv != null ? themesCsv.trim() : "0,1,2,3")
                        .putInt(idxKey, Math.max(0, Math.min(3, firstIdx)))
                        .apply();
                String clsName = ctx.getPackageName() + (isClassic ? ".MiqatWidgetClassicProvider" : ".MiqatWidgetSoftProvider");
                try {
                    Class<?> pCls = Class.forName(clsName);
                    AppWidgetManager awm = AppWidgetManager.getInstance(ctx);
                    int[] ids = awm.getAppWidgetIds(new ComponentName(ctx, pCls));
                    if (ids != null && ids.length > 0) {
                        Intent upd = new Intent(ctx, pCls);
                        upd.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
                        upd.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
                        ctx.sendBroadcast(upd);
                    }
                } catch (Throwable ignored) {}
            } else {
                MiqatAdaptiveWidgetProvider.saveDefaultWidgetThemesList(ctx, themesCsv, fontWeight);
                MiqatAdaptiveWidgetProvider.updateAllWidgets(ctx);
            }
            res.put("saved", true);
        } catch (Throwable t) {
            res.put("saved", false);
        }
        call.resolve(res);
    }
}
`,
    "utf8"
  );

  // ربط BasePrayerWidgetProvider (إن وجد) لتحديث الويجت الذكي تلقائياً عند كل تحديث
  const baseWidgetPath = path.join(JAVA_PKG_DIR, "BasePrayerWidgetProvider.java");
  if (fs.existsSync(baseWidgetPath)) {
    let bw = fs.readFileSync(baseWidgetPath, "utf8");
    if (!bw.includes("MiqatAdaptiveWidgetProvider.updateAllWidgets")) {
      bw = bw.replace(
        /(public\s+static\s+void\s+updateAllWidgets\s*\(\s*Context\s+(\w+)\s*\)\s*\{)/,
        "$1\n        try { MiqatAdaptiveWidgetProvider.updateAllWidgets($2); } catch (Exception ignored) {}"
      );
      fs.writeFileSync(baseWidgetPath, bw, "utf8");
    }
  }

  console.log("✔ تم توليد الويجت الذكي PRO (ذهبي بنص داكن + شعار كبير بإطار متباين + أفقي مضغوط + وضع مجاني وقفل كلي ذهبي مضبّب).");
})();

// تحويل PrayerWidgetProvider القديم ليحدّث الـ 5 Widgets + الويجت الذكي المتأقلم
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
        MiqatAdaptiveWidgetProvider.updateAllWidgets(context);
    }

    public static void updateAllWidgets(Context context) {
        BasePrayerWidgetProvider.updateAllWidgets(context);
        MiqatAdaptiveWidgetProvider.updateAllWidgets(context);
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
        MiqatAdaptiveWidgetProvider.updateAllWidgets(context);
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
        if ("ar".equals(lang)) {
            title = "حان الآن موعد أذان " + prayerName;
        } else if ("fr".equals(lang)) {
            title = "Heure de la prière : " + prayerName;
        } else if ("id".equals(lang)) {
            title = "Waktu Shalat: " + prayerName;
        } else if ("ms".equals(lang)) {
            title = "Waktu Solat: " + prayerName;
        } else if ("tr".equals(lang)) {
            title = "Namaz Vakti: " + prayerName;
        } else if ("ur".equals(lang)) {
            title = "نماز کا وقت: " + prayerName;
        } else if ("bn".equals(lang)) {
            title = "নামাজের সময়: " + prayerName;
        } else if ("fa".equals(lang)) {
            title = "وقت اذان " + prayerName;
        } else if ("de".equals(lang)) {
            title = "Gebetszeit: " + prayerName;
        } else if ("es".equals(lang)) {
            title = "Hora de oración: " + prayerName;
        } else if ("ru".equals(lang)) {
            title = "Время намаза: " + prayerName;
        } else if ("nl".equals(lang)) {
            title = "Gebedstijd: " + prayerName;
        } else if ("it".equals(lang)) {
            title = "Orario di preghiera: " + prayerName;
        } else if ("sv".equals(lang)) {
            title = "Bönetid: " + prayerName;
        } else if ("pt".equals(lang)) {
            title = "Horário de oração: " + prayerName;
        } else if ("bs".equals(lang)) {
            title = "Vrijeme namaza: " + prayerName;
        } else if ("sq".equals(lang)) {
            title = "Koha e namazit: " + prayerName;
        } else if ("sw".equals(lang)) {
            title = "Wakati wa Swala: " + prayerName;
        } else if ("ha".equals(lang)) {
            title = "Lokacin Sallah: " + prayerName;
        } else if ("so".equals(lang)) {
            title = "Waqtiga Salaadda: " + prayerName;
        } else if ("uz".equals(lang)) {
            title = "Namoz vaqti: " + prayerName;
        } else {
            title = "Prayer Time: " + prayerName;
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
        if ("ar".equals(lang)) return "سورة " + SURAH_NAMES_AR[idx];
        if ("fr".equals(lang)) return "Sourate " + SURAH_NAMES_LAT[idx];
        if ("tr".equals(lang)) return "Sure " + SURAH_NAMES_LAT[idx];
        if ("de".equals(lang)) return "Sure " + SURAH_NAMES_LAT[idx];
        if ("es".equals(lang) || "it".equals(lang) || "bs".equals(lang) || "sq".equals(lang) || "sw".equals(lang) || "ha".equals(lang) || "uz".equals(lang)) return "Sura " + SURAH_NAMES_LAT[idx];
        if ("ru".equals(lang)) return "Сура " + SURAH_NAMES_LAT[idx];
        return "Surah " + SURAH_NAMES_LAT[idx];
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
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            mp.seekTo(targetSeek, MediaPlayer.SEEK_CLOSEST);
                        } else {
                            mp.seekTo((int) targetSeek);
                        }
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
        int stoppedSurah = currentSurah;
        long stoppedPos = lastKnownPosMs;
        long stoppedDur = lastKnownDurationMs;
        if (mediaPlayer != null && isPrepared) {
            try {
                int p = mediaPlayer.getCurrentPosition();
                int d = mediaPlayer.getDuration();
                if (p > 0) stoppedPos = p;
                if (d > 0) stoppedDur = d;
            } catch (Exception ignored) {}
        }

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
        MiqatQuranPlayerPlugin.notifyStopped(reason, stoppedSurah, stoppedPos, stoppedDur);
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

    private Bitmap wrapIntoWideNotificationArt(Bitmap src) {
        if (src == null) return null;
        int sw = src.getWidth();
        int sh = src.getHeight();
        if (sw <= 0 || sh <= 0) return src;
        // إذا كانت الصورة عريضة أصلاً (مثل 800x400)، نحافظ على أبعادها دون قص أو ضغط مربع
        if (sw >= sh * 1.5f) {
            if (sw > 800) {
                int newH = Math.max(1, Math.round(sh * (800f / sw)));
                return Bitmap.createScaledBitmap(src, 800, newH, true);
            }
            return src;
        }
        // إذا كانت الصورة مربعة، نضعها داخل لوحة عريضة 800x400 بهوامش أمان حتى لا يقص أندرويد الشعار أو كلمة ميقات
        int outW = 800;
        int outH = 400;
        int bgColor = 0xFFD4A024;
        try {
            int cTop = src.getPixel(sw / 2, Math.max(0, sh / 14));
            if (((cTop >>> 24) & 0xFF) > 180) {
                bgColor = (0xFF << 24) | (cTop & 0x00FFFFFF);
            }
        } catch (Exception ignored) {}
        Bitmap out = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        canvas.drawColor(bgColor);
        int innerSize = Math.round(outH * 0.70f);
        Bitmap scaled = Bitmap.createScaledBitmap(src, innerSize, innerSize, true);
        int left = (outW - innerSize) / 2;
        int top = (outH - innerSize) / 2;
        canvas.drawBitmap(scaled, left, top, null);
        if (scaled != src) {
            try { scaled.recycle(); } catch (Exception ignored) {}
        }
        return out;
    }

    private Bitmap getAppArtworkBitmap() {
        if (cachedAppArt != null && !cachedAppArt.isRecycled()) {
            return cachedAppArt;
        }
        // 1. الأولوية القصوى: مورد صورة الإشعارات العريضة المدمج أثناء البناء (miqat_media_art.png — 800x400)
        try {
            int artId = getResources().getIdentifier("miqat_media_art", "drawable", getPackageName());
            if (artId != 0) {
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inScaled = false;
                Bitmap bmp = BitmapFactory.decodeResource(getResources(), artId, opts);
                if (bmp != null) {
                    cachedAppArt = wrapIntoWideNotificationArt(bmp);
                    return cachedAppArt;
                }
            }
        } catch (Exception ignored) {}
        // 2. احتياطي من مجلد أصول الويب public/icon-512.png مع هوامش أمان عريضة
        try {
            java.io.InputStream is = getAssets().open("public/icon-512.png");
            Bitmap bmp = BitmapFactory.decodeStream(is);
            is.close();
            if (bmp != null) {
                cachedAppArt = wrapIntoWideNotificationArt(bmp);
                return cachedAppArt;
            }
        } catch (Exception ignored) {}
        // 3. احتياطي من أيقونة التطبيق المثبتة مع هوامش أمان عريضة
        try {
            Drawable d = getPackageManager().getApplicationIcon(getApplicationInfo());
            if (d != null) {
                int size = 320;
                Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(bmp);
                d.setBounds(0, 0, size, size);
                d.draw(canvas);
                cachedAppArt = wrapIntoWideNotificationArt(bmp);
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
        notifyStopped(reason, 0, 0L, 0L);
    }

    public static void notifyStopped(String reason, int surahNum, long positionMs, long durationMs) {
        if (activeInstance == null) return;
        JSObject data = new JSObject();
        data.put("reason", reason != null ? reason : "user");
        data.put("surahNum", surahNum);
        data.put("positionMs", positionMs);
        data.put("durationMs", durationMs);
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
        Long resumePos = call.getLong("resumePosMs", 0L);
        i.putExtra("resumePosMs", (resumePos != null && resumePos > 0L) ? resumePos : 0L);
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

// ---------- 2c) إشعار آية ودعاء اليوم (افتراضياً الساعة 20:30 + رنة الهاتف الافتراضية + تعديل الوقت والرنة) ----------
console.log("==> [2c/6] توليد إشعار آية ودعاء اليوم (20:30 + رنة الهاتف الافتراضية + تعديل الوقت والرنة)...");
(function installDailyVerseDuaNotification() {
  // 1) توليد ملف رنة ميقات الخفيفة المميزة (miqat_daily_chime.wav) كخيار إضافي داخل قائمة الرنات
  const chimePath = path.join(rawDir, "miqat_daily_chime.wav");
  (function generateGentleChimeWav(outPath) {
    const sampleRate = 22050;
    const durationSec = 1.9;
    const totalSamples = Math.floor(sampleRate * durationSec);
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

    const notes = [
      { freq: 587.33, start: 0.00, amp: 0.24, decay: 3.1 },
      { freq: 880.00, start: 0.20, amp: 0.26, decay: 2.7 },
      { freq: 1174.66, start: 0.42, amp: 0.22, decay: 2.1 }
    ];

    let offset = 44;
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate;
      let sample = 0;
      for (const n of notes) {
        const dt = t - n.start;
        if (dt >= 0) {
          const attack = Math.min(1, dt / 0.018);
          const env = attack * Math.exp(-n.decay * dt);
          const wave =
            Math.sin(2 * Math.PI * n.freq * dt) +
            0.22 * Math.sin(2 * Math.PI * (n.freq * 2) * dt) * Math.exp(-4.5 * dt) +
            0.08 * Math.sin(2 * Math.PI * (n.freq * 3) * dt) * Math.exp(-7.0 * dt);
          sample += n.amp * env * wave;
        }
      }
      const s16 = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
      buf.writeInt16LE(s16, offset);
      offset += 2;
    }
    fs.writeFileSync(outPath, buf);
  })(chimePath);

  // 2) مستقبل وجدولة إشعار آية ودعاء اليوم في الخلفية (الساعة 20:30 افتراضياً + رنة الهاتف الافتراضية)
  fs.writeFileSync(
    path.join(JAVA_PKG_DIR, "MiqatDailyReminderReceiver.java"),
    `package com.miqat.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;

public class MiqatDailyReminderReceiver extends BroadcastReceiver {
    public static final String PREFS_DAILY = "miqat_daily_reminder_prefs_v2";
    public static final String ACTION_SHOW_DAILY = "com.miqat.app.ACTION_DAILY_VERSE_DUA";
    public static final String CHANNEL_PREFIX = "miqat_daily_v2_";
    public static final int DEFAULT_HOUR = 20;
    public static final int DEFAULT_MINUTE = 30;
    public static final int NOTIF_ID = 7420;
    private static final int ALARM_REQ_CODE = 7421;

    private static final String[] DAILY_VERSES = new String[] {
        "﴿أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ﴾",
        "﴿فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ﴾",
        "﴿وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ﴾",
        "﴿إِنَّ مَعَ الْعُسْرِ يُسْرًا﴾",
        "﴿وَقُل رَّبِّ زِدْنِي عِلْمًا﴾",
        "﴿وَهُوَ مَعَكُمْ أَيْنَ مَا كُنتُمْ﴾",
        "﴿وَاصْبِرْ فَإِنَّ اللَّهَ لَا يُضِيعُ أَجْرَ الْمُحْسِنِينَ﴾",
        "﴿وَإِذَا سَأَلَكَ عِبَادِي عَنِّي فَإِنِّي قَرِيبٌ أُجِيبُ دَعْوَةَ الدَّاعِ إِذَا دَعَانِ﴾",
        "﴿رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِن لَّدُنكَ رَحْمَةً﴾",
        "﴿وَرَحْمَتِي وَسِعَتْ كُلَّ شَيْءٍ﴾",
        "﴿لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا﴾",
        "﴿وَقُولُوا لِلنَّاسِ حُسْنًا﴾",
        "﴿إِنَّ اللَّهَ مَعَ الصَّابِرِينَ﴾",
        "﴿وَمَا تَوْفِيقِي إِلَّا بِاللَّهِ عَلَيْهِ تَوَكَّلْتُ وَإِلَيْهِ أُنِيبُ﴾",
        "﴿قُلْ يَا عِبَادِيَ الَّذِينَ أَسْرَفُوا عَلَىٰ أَنفُسِهِمْ لَا تَقْنَطُوا مِن رَّحْمَةِ اللَّهِ﴾"
    };

    private static final String[] DAILY_REFS = new String[] {
        "سورة الرعد • آية 28",
        "سورة البقرة • آية 152",
        "سورة الطلاق • آية 3",
        "سورة الشرح • آية 6",
        "سورة طه • آية 114",
        "سورة الحديد • آية 4",
        "سورة هود • آية 115",
        "سورة البقرة • آية 186",
        "سورة آل عمران • آية 8",
        "سورة الأعراف • آية 156",
        "سورة البقرة • آية 286",
        "سورة البقرة • آية 83",
        "سورة البقرة • آية 153",
        "سورة هود • آية 88",
        "سورة الزمر • آية 53"
    };

    private static final String[] DAILY_DUAS = new String[] {
        "اللهم أزل همومنا وطمئن قلوبنا بذكرك وقربك ورضاك عنا.",
        "اللهم أعنّي على ذكرك وشكرك وحسن عبادتك.",
        "ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار.",
        "اللهم اشرح لي صدري ويسّر لي أمري وبارك لي في يومي.",
        "يا حي يا قيوم برحمتك أستغيث، أصلح لي شأني كله ولا تكلني إلى نفسي طرفة عين.",
        "اللهم إني أعوذ بك من الهم والحزن والعجز والكسل.",
        "اللهم ارزقنا قلباً شاكراً ولساناً ذاكراً وجسداً على البلاء صابراً.",
        "اللهم اهدني وسددني وبارك لي فيما رزقتني.",
        "ربّ اغفر لي ولوالديّ وللمؤمنين والمؤمنات يوم يقوم الحساب.",
        "اللهم إني أسألك العفو والعافية في الدنيا والآخرة.",
        "اللهم اجعل لنا في هذا اليوم نوراً في القلب، وراحةً في النفس، وتوفيقاً في العمل.",
        "اللهم إني أسألك الهدى والتقى والعفاف والغنى.",
        "حسبنا الله ونعم الوكيل، اللهم اكفنا ما أهمنا برحمتك.",
        "اللهم بارك لنا في أوقاتنا وأهلنا وأرزاقنا ووفقنا لما تحب وترضى.",
        "أستغفر الله العظيم الذي لا إله إلا هو الحي القيوم وأتوب إليه."
    };

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (ACTION_SHOW_DAILY.equals(action)) {
            if (isEnabled(context)) {
                showDailyNotification(context, false);
                scheduleNextAlarm(context);
            }
        } else {
            ensureScheduledIfEnabled(context);
        }
    }

    public static boolean isEnabled(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DAILY, Context.MODE_PRIVATE).getBoolean("enabled", true);
    }

    // أوضاع الصوت: "default" (رنة إشعار الهاتف الافتراضية - الافتراضي) | "custom" (رنة مختارة من الهاتف) | "chime" (رنة ميقات الخفيفة) | "silent" (صامت)
    public static String getSoundMode(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DAILY, Context.MODE_PRIVATE).getString("sound_mode", "default");
    }

    public static String getSoundUriStr(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DAILY, Context.MODE_PRIVATE).getString("sound_uri", "");
    }

    public static String getSoundTitle(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DAILY, Context.MODE_PRIVATE).getString("sound_title", "");
    }

    public static int getHour(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DAILY, Context.MODE_PRIVATE).getInt("hour", DEFAULT_HOUR);
    }

    public static int getMinute(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DAILY, Context.MODE_PRIVATE).getInt("minute", DEFAULT_MINUTE);
    }

    public static String getLang(Context ctx) {
        return ctx.getSharedPreferences(PREFS_DAILY, Context.MODE_PRIVATE).getString("lang", "ar");
    }

    public static void ensureScheduledIfEnabled(Context ctx) {
        if (isEnabled(ctx)) {
            scheduleNextAlarm(ctx);
        } else {
            cancelAlarm(ctx);
        }
    }

    public static void scheduleNextAlarm(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;

            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, getHour(ctx));
            cal.set(Calendar.MINUTE, getMinute(ctx));
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);
            if (cal.getTimeInMillis() <= System.currentTimeMillis() + 15000L) {
                cal.add(Calendar.DAY_OF_YEAR, 1);
            }

            Intent i = new Intent(ctx, MiqatDailyReminderReceiver.class);
            i.setAction(ACTION_SHOW_DAILY);
            PendingIntent pi = PendingIntent.getBroadcast(
                    ctx,
                    ALARM_REQ_CODE,
                    i,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            am.cancel(pi);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
            }
        } catch (Exception ignored) {}
    }

    public static void cancelAlarm(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent i = new Intent(ctx, MiqatDailyReminderReceiver.class);
            i.setAction(ACTION_SHOW_DAILY);
            PendingIntent pi = PendingIntent.getBroadcast(
                    ctx,
                    ALARM_REQ_CODE,
                    i,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            am.cancel(pi);
        } catch (Exception ignored) {}
    }

    public static String todayDateKey() {
        Calendar c = Calendar.getInstance();
        return String.format(Locale.US, "%04d-%02d-%02d",
                c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    public static Uri resolveNotificationSoundUri(Context ctx) {
        String mode = getSoundMode(ctx);
        if ("silent".equals(mode)) return null;
        if ("chime".equals(mode)) {
            int chimeId = ctx.getResources().getIdentifier("miqat_daily_chime", "raw", ctx.getPackageName());
            if (chimeId != 0) {
                return Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + ctx.getPackageName() + "/" + chimeId);
            }
        } else if ("custom".equals(mode)) {
            String u = getSoundUriStr(ctx);
            if (u != null && !u.isEmpty()) {
                try { return Uri.parse(u); } catch (Exception ignored) {}
            }
        }
        return RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
    }

    public static void showDailyNotification(Context context, boolean isTest) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
                    return;
                }
            }

            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            SharedPreferences sp = context.getSharedPreferences(PREFS_DAILY, Context.MODE_PRIVATE);
            String mode = getSoundMode(context);
            boolean isSilent = "silent".equals(mode);
            Uri soundUri = resolveNotificationSoundUri(context);
            String lang = getLang(context);

            String channelKey;
            if (isSilent) {
                channelKey = "silent";
            } else if ("chime".equals(mode)) {
                channelKey = "chime";
            } else if ("custom".equals(mode) && soundUri != null) {
                channelKey = "custom_" + Math.abs(soundUri.toString().hashCode());
            } else {
                channelKey = "default";
            }
            String channelId = CHANNEL_PREFIX + channelKey;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                // تنظيف القنوات القديمة عند تغيير الرنة حتى يعمل الصوت المختار بدقة على أندرويد 8+
                try {
                    List<NotificationChannel> existing = nm.getNotificationChannels();
                    if (existing != null) {
                        for (NotificationChannel oldCh : existing) {
                            String oid = oldCh.getId();
                            if (oid != null && oid.startsWith(CHANNEL_PREFIX) && !oid.equals(channelId)) {
                                nm.deleteNotificationChannel(oid);
                            }
                        }
                    }
                } catch (Exception ignored) {}

                if (isSilent) {
                    NotificationChannel ch = new NotificationChannel(
                            channelId,
                            "آية ودعاء اليوم (صامت)",
                            NotificationManager.IMPORTANCE_LOW
                    );
                    ch.setDescription("إشعار يومي صامت لآية ودعاء اليوم");
                    ch.enableVibration(false);
                    ch.setSound(null, null);
                    nm.createNotificationChannel(ch);
                } else {
                    NotificationChannel ch = new NotificationChannel(
                            channelId,
                            "آية ودعاء اليوم — ميقات",
                            NotificationManager.IMPORTANCE_DEFAULT
                    );
                    ch.setDescription("إشعار يومي لآية ودعاء اليوم");
                    ch.enableVibration(true);
                    ch.setVibrationPattern(new long[] { 0L, 120L });
                    if (soundUri != null) {
                        AudioAttributes attrs = new AudioAttributes.Builder()
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                                .build();
                        ch.setSound(soundUri, attrs);
                    }
                    nm.createNotificationChannel(ch);
                }
            }

            Calendar cal = Calendar.getInstance();
            int dayIdx = Math.abs(cal.get(Calendar.DAY_OF_YEAR)) % DAILY_VERSES.length;
            String verse = DAILY_VERSES[dayIdx];
            String ref = DAILY_REFS[dayIdx];
            String dua = DAILY_DUAS[dayIdx];

            String syncedDate = sp.getString("synced_date", "");
            if (todayDateKey().equals(syncedDate)) {
                String sv = sp.getString("synced_verse", "");
                String sr = sp.getString("synced_ref", "");
                String sd = sp.getString("synced_dua", "");
                if (sv != null && !sv.trim().isEmpty()) verse = sv.trim();
                if (sr != null && !sr.trim().isEmpty()) ref = sr.trim();
                if (sd != null && !sd.trim().isEmpty()) dua = sd.trim();
            }

            String title;
            if ("ar".equals(lang)) {
                title = isTest ? "✨ آية ودعاء اليوم (تجربة)" : "✨ آية ودعاء اليوم — ميقات";
            } else if ("fr".equals(lang)) {
                title = isTest ? "✨ Verset et invocation du jour (Test)" : "✨ Verset et invocation du jour — Miqat";
            } else {
                title = isTest ? "✨ Daily Verse & Dua (Test)" : "✨ Daily Verse & Dua — Miqat";
            }

            String shortBody = verse + " — " + dua;
            String fullBody = verse + (ref.isEmpty() ? "" : (" (" + ref + ")")) + "\\n🤲 " + dua;

            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.putExtra("open_daily_reminder", true);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
            PendingIntent openPi = PendingIntent.getActivity(
                    context,
                    7425,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Bitmap largeIcon = null;
            try {
                int logoRes = context.getResources().getIdentifier("miqat_widget_logo", "drawable", context.getPackageName());
                if (logoRes != 0) {
                    largeIcon = BitmapFactory.decodeResource(context.getResources(), logoRes);
                }
            } catch (Exception ignored) {}

            NotificationCompat.Builder nb = new NotificationCompat.Builder(context, channelId)
                    .setSmallIcon(R.drawable.ic_stat_miqat)
                    .setContentTitle(title)
                    .setContentText(shortBody)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(fullBody))
                    .setAutoCancel(true)
                    .setContentIntent(openPi)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setPriority(isSilent ? NotificationCompat.PRIORITY_LOW : NotificationCompat.PRIORITY_DEFAULT);

            if (largeIcon != null) nb.setLargeIcon(largeIcon);
            if (!isSilent && soundUri != null && Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                nb.setSound(soundUri);
            } else if (isSilent) {
                nb.setSilent(true);
            }

            nm.notify(NOTIF_ID, nb.build());
        } catch (Exception ignored) {}
    }
}
`,
    "utf8"
  );

  // 3) إضافة Capacitor لإدارة إشعار آية ودعاء اليوم + اختيار الوقت (TimePickerDialog) + تعديل الرنة (Ringtone Picker)
  fs.writeFileSync(
    path.join(JAVA_PKG_DIR, "MiqatDailyReminderPlugin.java"),
    `package com.miqat.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.ContextThemeWrapper;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.NumberPicker;
import android.widget.TextView;
import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import java.util.Locale;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MiqatDailyReminder")
public class MiqatDailyReminderPlugin extends Plugin {
    private static MediaPlayer previewPlayer = null;

    private boolean hasNotifPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true;
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private JSObject buildSettingsObj(Context ctx) {
        JSObject res = new JSObject();
        res.put("enabled", MiqatDailyReminderReceiver.isEnabled(ctx));
        res.put("soundMode", MiqatDailyReminderReceiver.getSoundMode(ctx));
        res.put("soundUri", MiqatDailyReminderReceiver.getSoundUriStr(ctx));
        res.put("soundTitle", MiqatDailyReminderReceiver.getSoundTitle(ctx));
        res.put("hour", MiqatDailyReminderReceiver.getHour(ctx));
        res.put("minute", MiqatDailyReminderReceiver.getMinute(ctx));
        res.put("hasPermission", hasNotifPermission(ctx));
        return res;
    }

    private String tr(Context ctx, String ar, String fr, String en) {
        String lg = MiqatDailyReminderReceiver.getLang(ctx);
        if ("ar".equals(lg)) return ar;
        if ("fr".equals(lg)) return fr;
        return en;
    }

    @PluginMethod
    public void getSettings(PluginCall call) {
        Context ctx = getContext();
        if (ctx != null) {
            call.resolve(buildSettingsObj(ctx));
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void setSettings(PluginCall call) {
        Context ctx = getContext();
        if (ctx != null) {
            SharedPreferences sp = ctx.getSharedPreferences(MiqatDailyReminderReceiver.PREFS_DAILY, Context.MODE_PRIVATE);
            SharedPreferences.Editor ed = sp.edit();
            boolean enabled = call.hasOption("enabled")
                    ? Boolean.TRUE.equals(call.getBoolean("enabled", true))
                    : MiqatDailyReminderReceiver.isEnabled(ctx);
            String soundMode = call.hasOption("soundMode")
                    ? call.getString("soundMode", MiqatDailyReminderReceiver.getSoundMode(ctx))
                    : MiqatDailyReminderReceiver.getSoundMode(ctx);
            String soundUri = call.hasOption("soundUri")
                    ? call.getString("soundUri", MiqatDailyReminderReceiver.getSoundUriStr(ctx))
                    : MiqatDailyReminderReceiver.getSoundUriStr(ctx);
            String soundTitle = call.hasOption("soundTitle")
                    ? call.getString("soundTitle", MiqatDailyReminderReceiver.getSoundTitle(ctx))
                    : MiqatDailyReminderReceiver.getSoundTitle(ctx);
            int hour = call.hasOption("hour")
                    ? Math.max(0, Math.min(23, call.getInt("hour", MiqatDailyReminderReceiver.getHour(ctx))))
                    : MiqatDailyReminderReceiver.getHour(ctx);
            int minute = call.hasOption("minute")
                    ? Math.max(0, Math.min(59, call.getInt("minute", MiqatDailyReminderReceiver.getMinute(ctx))))
                    : MiqatDailyReminderReceiver.getMinute(ctx);
            String lang = call.getString("lang", MiqatDailyReminderReceiver.getLang(ctx));

            ed.putBoolean("enabled", enabled)
              .putString("sound_mode", soundMode != null ? soundMode : "default")
              .putString("sound_uri", soundUri != null ? soundUri : "")
              .putString("sound_title", soundTitle != null ? soundTitle : "")
              .putInt("hour", hour)
              .putInt("minute", minute)
              .putString("lang", lang != null ? lang : "ar")
              .apply();

            if (enabled) {
                if (!hasNotifPermission(ctx) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    Activity act = getActivity();
                    if (act != null) {
                        ActivityCompat.requestPermissions(act, new String[] { Manifest.permission.POST_NOTIFICATIONS }, 9145);
                    }
                }
                MiqatDailyReminderReceiver.scheduleNextAlarm(ctx);
            } else {
                MiqatDailyReminderReceiver.cancelAlarm(ctx);
            }

            call.resolve(buildSettingsObj(ctx));
            return;
        }
        call.resolve();
    }

    private int dp(Context ctx, int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, ctx.getResources().getDisplayMetrics()));
    }

    private NumberPicker createWheelNumberPicker(Activity act, int minVal, int maxVal, int initVal) {
        Context darkCtx = new ContextThemeWrapper(act, android.R.style.Theme_DeviceDefault_Dialog);
        NumberPicker np = new NumberPicker(darkCtx);
        np.setMinValue(minVal);
        np.setMaxValue(maxVal);
        np.setValue(initVal);
        np.setWrapSelectorWheel(true);
        np.setDescendantFocusability(NumberPicker.FOCUS_BLOCK_DESCENDANTS);
        np.setFormatter(val -> String.format(Locale.US, "%02d", val));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            DisplayMetrics dm = act.getResources().getDisplayMetrics();
            np.setTextColor(Color.WHITE);
            np.setTextSize(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 28f, dm));
            np.setSelectionDividerHeight(0);
        }
        return np;
    }

    @PluginMethod
    public void pickTime(PluginCall call) {
        Activity act = getActivity();
        Context ctx = getContext();
        if (act == null || ctx == null) {
            call.resolve();
            return;
        }
        if (call.hasOption("lang")) {
            ctx.getSharedPreferences(MiqatDailyReminderReceiver.PREFS_DAILY, Context.MODE_PRIVATE).edit()
                    .putString("lang", call.getString("lang", "ar"))
                    .apply();
        }
        final int initH = call.hasOption("hour")
                ? Math.max(0, Math.min(23, call.getInt("hour", MiqatDailyReminderReceiver.getHour(ctx))))
                : MiqatDailyReminderReceiver.getHour(ctx);
        final int initM = call.hasOption("minute")
                ? Math.max(0, Math.min(59, call.getInt("minute", MiqatDailyReminderReceiver.getMinute(ctx))))
                : MiqatDailyReminderReceiver.getMinute(ctx);

        final boolean[] done = new boolean[] { false };
        act.runOnUiThread(() -> {
            Dialog dlg = new Dialog(act);
            dlg.requestWindowFeature(Window.FEATURE_NO_TITLE);
            if (dlg.getWindow() != null) {
                dlg.getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            }

            LinearLayout card = new LinearLayout(act);
            card.setOrientation(LinearLayout.VERTICAL);
            card.setGravity(Gravity.CENTER_HORIZONTAL);
            card.setPadding(dp(act, 20), dp(act, 18), dp(act, 20), dp(act, 16));
            GradientDrawable cardBg = new GradientDrawable(
                    GradientDrawable.Orientation.TOP_BOTTOM,
                    new int[] { Color.parseColor("#FF0B1411"), Color.parseColor("#FF050908") }
            );
            cardBg.setCornerRadius(dp(act, 22));
            cardBg.setStroke(dp(act, 1), Color.parseColor("#66F5C842"));
            card.setBackground(cardBg);

            TextView titleTv = new TextView(act);
            titleTv.setText(tr(ctx, "وقت الإشعار اليومي", "Heure de notification", "Daily Notification Time"));
            titleTv.setTextColor(Color.parseColor("#F9D977"));
            titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f);
            titleTv.setTypeface(null, Typeface.BOLD);
            titleTv.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams tLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            tLp.bottomMargin = dp(act, 10);
            card.addView(titleTv, tLp);

            LinearLayout wheelRow = new LinearLayout(act);
            wheelRow.setOrientation(LinearLayout.HORIZONTAL);
            wheelRow.setLayoutDirection(LinearLayout.LAYOUT_DIRECTION_LTR);
            wheelRow.setGravity(Gravity.CENTER);
            wheelRow.setPadding(dp(act, 8), dp(act, 6), dp(act, 8), dp(act, 6));

            NumberPicker hourPicker = createWheelNumberPicker(act, 0, 23, initH);
            NumberPicker minPicker = createWheelNumberPicker(act, 0, 59, initM);

            TextView colonTv = new TextView(act);
            colonTv.setText(":");
            colonTv.setTextColor(Color.WHITE);
            colonTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 30f);
            colonTv.setTypeface(null, Typeface.BOLD);
            colonTv.setGravity(Gravity.CENTER);
            colonTv.setPadding(dp(act, 14), 0, dp(act, 14), dp(act, 4));

            wheelRow.addView(hourPicker, new LinearLayout.LayoutParams(dp(act, 92), dp(act, 175)));
            wheelRow.addView(colonTv, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            wheelRow.addView(minPicker, new LinearLayout.LayoutParams(dp(act, 92), dp(act, 175)));
            card.addView(wheelRow, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

            LinearLayout btnRow = new LinearLayout(act);
            btnRow.setOrientation(LinearLayout.HORIZONTAL);
            btnRow.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams brLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            brLp.topMargin = dp(act, 14);

            Button cancelBtn = new Button(act);
            cancelBtn.setText(tr(ctx, "إلغاء", "Annuler", "Cancel"));
            cancelBtn.setAllCaps(false);
            cancelBtn.setTextColor(Color.parseColor("#CBD5E1"));
            cancelBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
            cancelBtn.setTypeface(null, Typeface.BOLD);
            GradientDrawable cancelBg = new GradientDrawable();
            cancelBg.setColor(Color.parseColor("#1AFFFFFF"));
            cancelBg.setCornerRadius(dp(act, 12));
            cancelBtn.setBackground(cancelBg);
            cancelBtn.setOnClickListener(v -> {
                if (done[0]) return;
                done[0] = true;
                dlg.dismiss();
                JSObject res = buildSettingsObj(ctx);
                res.put("cancelled", true);
                call.resolve(res);
            });

            Button okBtn = new Button(act);
            okBtn.setText(tr(ctx, "حفظ", "OK", "Save"));
            okBtn.setAllCaps(false);
            okBtn.setTextColor(Color.parseColor("#06261B"));
            okBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
            okBtn.setTypeface(null, Typeface.BOLD);
            GradientDrawable okBg = new GradientDrawable(
                    GradientDrawable.Orientation.TL_BR,
                    new int[] { Color.parseColor("#FFF9D977"), Color.parseColor("#FFD4A024") }
            );
            okBg.setCornerRadius(dp(act, 12));
            okBtn.setBackground(okBg);
            okBtn.setOnClickListener(v -> {
                if (done[0]) return;
                done[0] = true;
                int selH = hourPicker.getValue();
                int selM = minPicker.getValue();
                dlg.dismiss();
                ctx.getSharedPreferences(MiqatDailyReminderReceiver.PREFS_DAILY, Context.MODE_PRIVATE).edit()
                        .putInt("hour", selH)
                        .putInt("minute", selM)
                        .apply();
                MiqatDailyReminderReceiver.ensureScheduledIfEnabled(ctx);
                call.resolve(buildSettingsObj(ctx));
            });

            LinearLayout.LayoutParams cBtnLp = new LinearLayout.LayoutParams(0, dp(act, 42), 1f);
            cBtnLp.setMargins(dp(act, 4), 0, dp(act, 4), 0);
            LinearLayout.LayoutParams oBtnLp = new LinearLayout.LayoutParams(0, dp(act, 42), 1f);
            oBtnLp.setMargins(dp(act, 4), 0, dp(act, 4), 0);

            if ("ar".equals(MiqatDailyReminderReceiver.getLang(ctx))) {
                btnRow.addView(cancelBtn, cBtnLp);
                btnRow.addView(okBtn, oBtnLp);
            } else {
                btnRow.addView(cancelBtn, cBtnLp);
                btnRow.addView(okBtn, oBtnLp);
            }
            card.addView(btnRow, brLp);

            dlg.setContentView(card);
            dlg.setOnCancelListener(d -> {
                if (done[0]) return;
                done[0] = true;
                JSObject res = buildSettingsObj(ctx);
                res.put("cancelled", true);
                call.resolve(res);
            });
            dlg.show();
            if (dlg.getWindow() != null) {
                int dlgW = Math.min(dp(act, 300), Math.round(act.getResources().getDisplayMetrics().widthPixels * 0.86f));
                dlg.getWindow().setLayout(dlgW, ViewGroup.LayoutParams.WRAP_CONTENT);
            }
        });
    }

    @PluginMethod
    public void chooseRingtone(PluginCall call) {
        Activity act = getActivity();
        Context ctx = getContext();
        if (act == null || ctx == null) {
            call.resolve();
            return;
        }
        if (call.hasOption("lang")) {
            ctx.getSharedPreferences(MiqatDailyReminderReceiver.PREFS_DAILY, Context.MODE_PRIVATE).edit()
                    .putString("lang", call.getString("lang", "ar"))
                    .apply();
        }
        final String curMode = MiqatDailyReminderReceiver.getSoundMode(ctx);
        final String curTitle = MiqatDailyReminderReceiver.getSoundTitle(ctx);
        final String[] opts = new String[] {
            ("default".equals(curMode) ? "✓ " : "") + tr(ctx, "رنة إشعار الهاتف الافتراضية", "Sonnerie par défaut du téléphone", "Phone Default Notification Sound"),
            ("custom".equals(curMode) ? "✓ " : "") + tr(ctx, "اختيار رنة من رنات الهاتف...", "Choisir une sonnerie du téléphone...", "Choose from Phone Ringtones...")
                    + ("custom".equals(curMode) && !curTitle.isEmpty() ? (" (" + curTitle + ")") : ""),
            ("chime".equals(curMode) ? "✓ " : "") + tr(ctx, "رنة ميقات الخفيفة المميزة", "Carillon doux Miqat", "Miqat Soft Chime"),
            ("silent".equals(curMode) ? "✓ " : "") + tr(ctx, "صامت (بدون صوت)", "Silencieux (sans son)", "Silent (No Sound)")
        };

        final boolean[] done = new boolean[] { false };
        act.runOnUiThread(() -> {
            AlertDialog dlg = new AlertDialog.Builder(act)
                    .setTitle(tr(ctx, "🔔 رنة إشعار آية ودعاء اليوم", "🔔 Sonnerie de notification", "🔔 Daily Notification Sound"))
                    .setItems(opts, (d, which) -> {
                        if (done[0]) return;
                        if (which == 1) {
                            done[0] = true;
                            Intent picker = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
                            picker.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_NOTIFICATION);
                            picker.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, tr(ctx, "اختر رنة إشعار آية ودعاء اليوم", "Choisir la sonnerie", "Select Notification Tone"));
                            picker.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
                            picker.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, true);
                            Uri existingUri = MiqatDailyReminderReceiver.resolveNotificationSoundUri(ctx);
                            if (existingUri != null) {
                                picker.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, existingUri);
                            }
                            startActivityForResult(call, picker, "handleRingtoneResult");
                            return;
                        }
                        done[0] = true;
                        SharedPreferences.Editor ed = ctx.getSharedPreferences(MiqatDailyReminderReceiver.PREFS_DAILY, Context.MODE_PRIVATE).edit();
                        if (which == 0) {
                            ed.putString("sound_mode", "default").putString("sound_uri", "").putString("sound_title", "");
                            ed.apply();
                            playSoundUriPreview(ctx, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION));
                        } else if (which == 2) {
                            ed.putString("sound_mode", "chime").putString("sound_uri", "").putString("sound_title", "");
                            ed.apply();
                            playChimePreview(ctx);
                        } else {
                            ed.putString("sound_mode", "silent").putString("sound_uri", "").putString("sound_title", "");
                            ed.apply();
                        }
                        call.resolve(buildSettingsObj(ctx));
                    })
                    .setNegativeButton(tr(ctx, "إلغاء", "Annuler", "Cancel"), (d, w) -> {
                        if (done[0]) return;
                        done[0] = true;
                        JSObject res = buildSettingsObj(ctx);
                        res.put("cancelled", true);
                        call.resolve(res);
                    })
                    .setOnCancelListener(d -> {
                        if (done[0]) return;
                        done[0] = true;
                        JSObject res = buildSettingsObj(ctx);
                        res.put("cancelled", true);
                        call.resolve(res);
                    })
                    .create();
            dlg.show();
        });
    }

    @ActivityCallback
    private void handleRingtoneResult(PluginCall call, ActivityResult result) {
        Context ctx = getContext();
        if (call == null) return;
        if (ctx == null || result == null || result.getResultCode() != Activity.RESULT_OK) {
            JSObject res = ctx != null ? buildSettingsObj(ctx) : new JSObject();
            res.put("cancelled", true);
            call.resolve(res);
            return;
        }
        Intent data = result.getData();
        Uri pickedUri = null;
        if (data != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pickedUri = data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI, Uri.class);
            } else {
                pickedUri = data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
            }
        }
        SharedPreferences.Editor ed = ctx.getSharedPreferences(MiqatDailyReminderReceiver.PREFS_DAILY, Context.MODE_PRIVATE).edit();
        if (pickedUri == null) {
            ed.putString("sound_mode", "silent").putString("sound_uri", "").putString("sound_title", "");
        } else {
            Uri defUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            String title = "";
            try {
                Ringtone rt = RingtoneManager.getRingtone(ctx, pickedUri);
                if (rt != null) title = rt.getTitle(ctx);
            } catch (Exception ignored) {}
            if (defUri != null && pickedUri.equals(defUri)) {
                ed.putString("sound_mode", "default").putString("sound_uri", "").putString("sound_title", title != null ? title : "");
            } else {
                ed.putString("sound_mode", "custom")
                  .putString("sound_uri", pickedUri.toString())
                  .putString("sound_title", title != null ? title : "");
            }
            playSoundUriPreview(ctx, pickedUri);
        }
        ed.apply();
        call.resolve(buildSettingsObj(ctx));
    }

    private void playSoundUriPreview(Context ctx, Uri uri) {
        if (ctx == null || uri == null) return;
        try {
            stopPreviewPlayer();
            Ringtone rt = RingtoneManager.getRingtone(ctx, uri);
            if (rt != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    rt.setAudioAttributes(
                            new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                    .build()
                    );
                }
                rt.play();
            }
        } catch (Exception ignored) {}
    }

    private void stopPreviewPlayer() {
        if (previewPlayer != null) {
            try { previewPlayer.stop(); } catch (Exception ignored) {}
            try { previewPlayer.release(); } catch (Exception ignored) {}
            previewPlayer = null;
        }
    }

    private void playChimePreview(Context ctx) {
        if (ctx == null) return;
        try {
            stopPreviewPlayer();
            int resId = ctx.getResources().getIdentifier("miqat_daily_chime", "raw", ctx.getPackageName());
            if (resId != 0) {
                previewPlayer = MediaPlayer.create(ctx, resId);
                if (previewPlayer != null) {
                    previewPlayer.setAudioAttributes(
                            new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                    .build()
                    );
                    previewPlayer.setVolume(0.75f, 0.75f);
                    previewPlayer.setOnCompletionListener(mp -> {
                        try { mp.release(); } catch (Exception ignored) {}
                        if (previewPlayer == mp) previewPlayer = null;
                    });
                    previewPlayer.start();
                }
            }
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void syncTodayContent(PluginCall call) {
        Context ctx = getContext();
        if (ctx != null) {
            SharedPreferences.Editor ed = ctx.getSharedPreferences(MiqatDailyReminderReceiver.PREFS_DAILY, Context.MODE_PRIVATE).edit();
            ed.putString("synced_date", MiqatDailyReminderReceiver.todayDateKey());
            if (call.hasOption("verse")) ed.putString("synced_verse", call.getString("verse", ""));
            if (call.hasOption("ref")) ed.putString("synced_ref", call.getString("ref", ""));
            if (call.hasOption("dua")) ed.putString("synced_dua", call.getString("dua", ""));
            if (call.hasOption("lang")) ed.putString("lang", call.getString("lang", "ar"));
            ed.apply();
        }
        call.resolve();
    }

    @PluginMethod
    public void previewChime(PluginCall call) {
        playChimePreview(getContext());
        call.resolve();
    }

    @PluginMethod
    public void sendTestNotification(PluginCall call) {
        Context ctx = getContext();
        if (ctx != null) {
            if (!hasNotifPermission(ctx) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                Activity act = getActivity();
                if (act != null) {
                    ActivityCompat.requestPermissions(act, new String[] { Manifest.permission.POST_NOTIFICATIONS }, 9146);
                }
            }
            MiqatDailyReminderReceiver.showDailyNotification(ctx, true);
        }
        call.resolve();
    }
}
`,
    "utf8"
  );

  console.log("✔ تم توليد إشعار آية ودعاء اليوم (افتراضياً 20:30 + رنة الهاتف الافتراضية + تعديل الوقت والرنة).");
})();

// ---------- 3) تسجيل الإضافات الثلاث + زر العودة الأصلي في MainActivity.java ----------
console.log("==> [3/6] تجهيز MainActivity.java بالإضافات وزر العودة الأصلي...");
const hasLegacyNative = fs.existsSync(path.join(JAVA_PKG_DIR, "MiqatNativePlugin.java"));
const mainActivityCode = `package com.miqat.app;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private void dispatchWidgetTargetPageIfNeeded(Intent intent) {
        if (intent == null) return;
        String target = intent.getStringExtra("miqat_target_page");
        if ((target == null || target.isEmpty()) && intent.getData() != null) {
            android.net.Uri u = intent.getData();
            if ("miqat".equals(u.getScheme()) && "open".equals(u.getHost())) {
                String seg = u.getLastPathSegment();
                if (seg != null && !seg.isEmpty()) target = seg;
            }
        }
        if (target == null || target.isEmpty()) return;
        final String safeTarget = target.replaceAll("[^a-zA-Z0-9_-]", "");
        intent.removeExtra("miqat_target_page");
        Handler h = new Handler(Looper.getMainLooper());
        Runnable runner = () -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function(){ try { if (typeof window.__miqatOpenTargetPage === 'function') window.__miqatOpenTargetPage('" + safeTarget + "'); } catch(e){} })()",
                        null
                    );
                }
            } catch (Exception ignored) {}
        };
        h.postDelayed(runner, 550);
        h.postDelayed(runner, 1450);
    }

    private void dispatchDailyReminderOpenIfNeeded(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("open_daily_reminder", false)) return;
        intent.removeExtra("open_daily_reminder");
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(MiqatDailyReminderReceiver.NOTIF_ID);
        } catch (Exception ignored) {}
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function(){ try { if (typeof window.__miqatOpenDailyReminderPage === 'function') window.__miqatOpenDailyReminderPage(); } catch(e){} })()",
                        null
                    );
                }
            } catch (Exception ignored) {}
        }, 700);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        dispatchDailyReminderOpenIfNeeded(intent);
        dispatchWidgetTargetPageIfNeeded(intent);
    }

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
        registerPlugin(MiqatAdaptiveWidgetPlugin.class);
        registerPlugin(MiqatDailyReminderPlugin.class);
        super.onCreate(savedInstanceState);

        try {
            MiqatDailyReminderReceiver.ensureScheduledIfEnabled(this);
        } catch (Exception ignored) {}
        dispatchDailyReminderOpenIfNeeded(getIntent());
        dispatchWidgetTargetPageIfNeeded(getIntent());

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
console.log("==> [4/6] تحديث AndroidManifest.xml (إبقاء ويجت واحد ذكي فقط في القائمة)...");
if (fs.existsSync(MANIFEST)) {
  let xml = fs.readFileSync(MANIFEST, "utf8");
  xml = xml.replace(/\s*<uses-permission[^>]*READ_MEDIA_AUDIO[^>]*\/>/g, "");
  xml = xml.replace(/\s*<uses-permission[^>]*READ_EXTERNAL_STORAGE[^>]*\/>/g, "");
  xml = xml.replace(/\s*<uses-permission[^>]*REQUEST_IGNORE_BATTERY_OPTIMIZATIONS[^>]*\/>/g, "");
  const perms = [
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />'
  ];
  for (const p of perms) {
    const key = p.match(/android:name="([^"]+)"/)[1];
    if (!xml.includes(key)) {
      xml = xml.replace("<application", `    ${p}\n    <application`);
    }
  }
  // قواعد النسخ الاحتياطي التلقائي لحفظ تاريخ أول تثبيت (first_install_at) عند إعادة التثبيت
  const backupXmlDir = path.join(ANDROID_MAIN, "res/xml");
  fs.mkdirSync(backupXmlDir, { recursive: true });
  fs.writeFileSync(
    path.join(backupXmlDir, "miqat_backup_rules.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    <include domain="sharedpref" path="miqat_adaptive_widget_prefs.xml" />
</full-backup-content>
`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(backupXmlDir, "miqat_data_extraction_rules.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>
        <include domain="sharedpref" path="miqat_adaptive_widget_prefs.xml" />
    </cloud-backup>
    <device-transfer>
        <include domain="sharedpref" path="miqat_adaptive_widget_prefs.xml" />
    </device-transfer>
</data-extraction-rules>
`,
    "utf8"
  );
  xml = xml.replace(/<application([^>]*)>/, (fullTag, attrs) => {
    let a = attrs;
    if (/android:allowBackup=/.test(a)) a = a.replace(/android:allowBackup="[^"]*"/, 'android:allowBackup="true"');
    else a += ' android:allowBackup="true"';
    if (/android:fullBackupContent=/.test(a)) a = a.replace(/android:fullBackupContent="[^"]*"/, 'android:fullBackupContent="@xml/miqat_backup_rules"');
    else a += ' android:fullBackupContent="@xml/miqat_backup_rules"';
    if (/android:dataExtractionRules=/.test(a)) a = a.replace(/android:dataExtractionRules="[^"]*"/, 'android:dataExtractionRules="@xml/miqat_data_extraction_rules"');
    else a += ' android:dataExtractionRules="@xml/miqat_data_extraction_rules"';
    return `<application${a}>`;
  });

  // حذف جميع الويجتات القديمة من قائمة أندرويد لإبقاء الويجت الذكي الموحّد فقط
  const removedWidgetReceivers = [
    "PrayerWidgetProvider",
    "WidgetHorizontalBlueProvider",
    "WidgetRectOrangeProvider",
    "WidgetVerticalGreenProvider",
    "WidgetCompactRoyalProvider",
    "WidgetVerticalCoralProvider",
    "MiqatAdaptiveWidgetProvider"
  ];
  for (const rName of removedWidgetReceivers) {
    xml = xml.replace(new RegExp(`<receiver[^>]*android:name="[^"]*${rName}"[\\s\\S]*?<\\/receiver>\\s*`, "g"), "");
  }
  xml = xml.replace(/<activity[^>]*android:name="[^"]*MiqatWidgetConfigActivity"[\s\S]*?<\/activity>\s*/g, "");
  xml = xml.replace(/<activity[^>]*android:name="[^"]*MiqatWidgetGalleryActivity"[\s\S]*?<\/activity>\s*/g, "");

  const adaptiveWidgetBlock = `
        <receiver android:name=".MiqatAdaptiveWidgetProvider" android:exported="true" android:label="@string/miqat_smart_widget_label">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="com.miqat.app.ACTION_ADAPTIVE_CYCLE_THEME" />
                <action android:name="com.miqat.app.ACTION_ADAPTIVE_PREV_THEME" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_info_adaptive" />
        </receiver>
        <activity android:name=".MiqatWidgetConfigActivity" android:exported="true" android:theme="@android:style/Theme.DeviceDefault.NoActionBar">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_CONFIGURE" />
            </intent-filter>
        </activity>
        <activity android:name=".MiqatWidgetGalleryActivity" android:exported="false" android:theme="@android:style/Theme.DeviceDefault.NoActionBar" />
`;
  xml = xml.replace("</application>", `${adaptiveWidgetBlock}\n    </application>`);

  const quranServiceBlock = `
        <service
            android:name=".MiqatQuranPlayerService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />
`;
  if (!xml.includes("MiqatQuranPlayerService")) {
    xml = xml.replace("</application>", `${quranServiceBlock}\n    </application>`);
  }
  xml = xml.replace(/<receiver[^>]*android:name="[^"]*MiqatDailyReminderReceiver"[\s\S]*?<\/receiver>\s*/g, "");
  const dailyReminderBlock = `
        <receiver android:name=".MiqatDailyReminderReceiver" android:exported="false">
            <intent-filter>
                <action android:name="com.miqat.app.ACTION_DAILY_VERSE_DUA" />
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
        </receiver>
`;
  xml = xml.replace("</application>", `${dailyReminderBlock}\n    </application>`);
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
        if (l !== "ar") {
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
          "#pageAdhkar [id*='tasbih' i], .tasbih-box, .tasbih-bar, .tasbih-footer { scroll-margin-bottom: 110px; margin-bottom: 18px; }",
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
              if (lastAdjustedRef && typeof window.syncNativePrayerBridge === "function") {
                window.syncNativePrayerBridge(lastAdjustedRef);
              }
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
            if (lastAdjustedRef && typeof window.syncNativePrayerBridge === "function") {
              window.syncNativePrayerBridge(lastAdjustedRef);
            }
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
        const cdStr = hh + ":" + mm + ":" + ss;
        tagNum.textContent = "− " + cdStr;
        const heroCd = document.getElementById("nextHeroCountdown");
        if (heroCd) heroCd.textContent = "− " + cdStr;
        const homeCd = document.getElementById("homeNextCountdown");
        if (homeCd) homeCd.textContent = cdStr;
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
          if (typeof baseTimings !== "undefined" && baseTimings && typeof window.syncNativePrayerBridge === "function") {
            window.syncNativePrayerBridge(lastAdjustedRef || baseTimings);
          }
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
    if (typeof window.syncHomeSlotDisplay === "function") {
      window.syncHomeSlotDisplay(Boolean(show));
    } else {
      const wrap = document.querySelector(".meteor-ad-wrap");
      if (wrap) wrap.style.display = show ? "" : "none";
      const daily = document.getElementById("homeDailyCard");
      if (daily) daily.classList.toggle("show", !show);
    }
    if (document.body) {
      document.body.classList.toggle("mq-ads-shown", Boolean(show));
    }
  }

  // اجعل هذا المتغير false قبل النشر النهائي على Google Play ليختفي الشريط تلقائياً حتى تفعيله من ads.json
  const FORCE_SHOW_AD_PREVIEW = true;

  function initSafeAdBannerControl() {
    if (FORCE_SHOW_AD_PREVIEW) {
      setAdBannerVisible(true);
      if (typeof renderCurrentAdBanner === "function") renderCurrentAdBanner();
      if (typeof startAdAutoRotate === "function") startAdAutoRotate();
    } else {
      setAdBannerVisible(false);
      if (typeof adRotateTimer !== "undefined" && adRotateTimer) {
        clearInterval(adRotateTimer);
        adRotateTimer = null;
      }
      if (typeof activeAdsList !== "undefined" && Array.isArray(activeAdsList)) {
        activeAdsList = [];
      }
    }

    window.fetchRemoteAds = async function () {
      try {
        if (typeof REMOTE_ADS_URL !== "string" || !REMOTE_ADS_URL) {
          if (!FORCE_SHOW_AD_PREVIEW) setAdBannerVisible(false);
          return;
        }
        const sep = REMOTE_ADS_URL.includes("?") ? "&" : "?";
        const res = await fetch(REMOTE_ADS_URL + sep + "t=" + Date.now(), { cache: "no-store" });
        if (!res.ok) {
          if (!FORCE_SHOW_AD_PREVIEW) setAdBannerVisible(false);
          return;
        }
        let serverNowMs = 0;
        try {
          const hdrDate = res.headers && res.headers.get("date");
          if (hdrDate) {
            const p = Date.parse(hdrDate);
            if (!Number.isNaN(p) && p > 1700000000000) {
              serverNowMs = p;
              if (typeof window.__miqatRecordServerTime === "function") window.__miqatRecordServerTime(p);
            }
          }
        } catch (_) {}
        const data = await res.json();
        if (!data || typeof data !== "object") {
          if (!FORCE_SHOW_AD_PREVIEW) setAdBannerVisible(false);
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
        if (typeof window.updateMiqatAdsContactInfo === "function") {
          window.updateMiqatAdsContactInfo(
            (typeof data.adsEmail === "string" && data.adsEmail.includes("@")) ? data.adsEmail : (data.contactEmail || activeSupportEmail),
            (typeof data.adsWhatsapp === "string") ? data.adsWhatsapp : ""
          );
        }
        if (typeof data.privacyPolicyUrl === "string" && data.privacyPolicyUrl.indexOf("http") === 0) {
          policy.privacyPolicyUrl = data.privacyPolicyUrl.trim();
          activePrivacyUrl = policy.privacyPolicyUrl;
        }
        if (typeof data.widgetProLockEnabled === "boolean") {
          policy.widgetProLockEnabled = data.widgetProLockEnabled;
        }
        if (typeof data.widgetTrialDays === "number" && data.widgetTrialDays >= 0) {
          policy.widgetTrialDays = Math.round(data.widgetTrialDays);
        }
        if (typeof data.widgetStage2Days === "number" && data.widgetStage2Days >= 0) {
          policy.widgetStage2Days = Math.round(data.widgetStage2Days);
        }
        if (typeof data.widgetFullLockEnabled === "boolean") {
          policy.widgetFullLockEnabled = data.widgetFullLockEnabled;
        }
        const hasRemoteDevPass = (typeof data.widgetDevPassword === "string" && data.widgetDevPassword.trim().length >= 4);
        const hasRemoteDevHash = (typeof data.widgetDevPasswordHash === "string" && data.widgetDevPasswordHash.trim().length === 64);
        if (
          (typeof data.widgetProLockEnabled === "boolean" ||
           typeof data.widgetTrialDays === "number" ||
           typeof data.widgetStage2Days === "number" ||
           typeof data.widgetFullLockEnabled === "boolean" ||
           serverNowMs > 0 ||
           hasRemoteDevPass ||
           hasRemoteDevHash) &&
          window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.MiqatAdaptiveWidget &&
          typeof window.Capacitor.Plugins.MiqatAdaptiveWidget.syncProConfig === "function"
        ) {
          const proCfg = {};
          if (typeof data.widgetProLockEnabled === "boolean") proCfg.proLockEnabled = data.widgetProLockEnabled;
          if (typeof data.widgetTrialDays === "number" && data.widgetTrialDays >= 0) proCfg.trialDays = Math.round(data.widgetTrialDays);
          if (typeof data.widgetStage2Days === "number" && data.widgetStage2Days >= 0) proCfg.stage2Days = Math.round(data.widgetStage2Days);
          if (typeof data.widgetFullLockEnabled === "boolean") proCfg.fullLockEnabled = data.widgetFullLockEnabled;
          if (serverNowMs > 0) proCfg.serverNowMs = Math.round(serverNowMs);
          if (hasRemoteDevPass) proCfg.devPassword = data.widgetDevPassword.trim();
          if (hasRemoteDevHash) proCfg.devPasswordHash = data.widgetDevPasswordHash.trim();
          window.Capacitor.Plugins.MiqatAdaptiveWidget.syncProConfig(proCfg).then(() => {
            if (typeof window.__miqatApplyRemoteProState === "function") window.__miqatApplyRemoteProState(proCfg);
          }).catch(() => {});
        }
        if (Object.keys(policy).length) {
          try { localStorage.setItem("miqat_remote_audio_policy_v1", JSON.stringify(policy)); } catch (_) {}
          renderAudioCreditsSection();
        }

        if (data.adsEnabled !== true) {
          if (!FORCE_SHOW_AD_PREVIEW) {
            setAdBannerVisible(false);
            if (typeof adRotateTimer !== "undefined" && adRotateTimer) {
              clearInterval(adRotateTimer);
              adRotateTimer = null;
            }
          } else {
            setAdBannerVisible(true);
            if (typeof renderCurrentAdBanner === "function") renderCurrentAdBanner();
            if (typeof startAdAutoRotate === "function") startAdAutoRotate();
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
        } else if (!FORCE_SHOW_AD_PREVIEW) {
          setAdBannerVisible(false);
        }
      } catch (_) {
        if (!FORCE_SHOW_AD_PREVIEW) setAdBannerVisible(false);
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
    const title = l === "ar"
      ? "التراخيص وحقوق النشر (DMCA)"
      : (l === "fr" ? "Licences et droits d'auteur (DMCA)" : "Licenses & Copyright (DMCA)");
    const intro = l === "ar"
      ? "أصوات الأذان برخص مفتوحة ومجانية (CC0 / CC BY):"
      : (l === "fr"
          ? "Adhans sous licences libres (CC0 / CC BY) :"
          : "Open-license Adhans (CC0 / CC BY):");
    const streamNote = l === "ar"
      ? "التلاوات القرآنية تُبَث مباشرة عبر الإنترنت فقط (دون تحميل) من خوادم AlQuran Cloud / Islamic Network وEveryAyah."
      : (l === "fr"
          ? "Les récitations coraniques sont diffusées en streaming uniquement (sans téléchargement) via AlQuran Cloud / Islamic Network et EveryAyah."
          : "Quran recitations are streamed online only (no MP3 downloads) via AlQuran Cloud / Islamic Network & EveryAyah.");
    const dmcaNote = l === "ar"
      ? "إذا كنت صاحب حق في أي تلاوة أو أذان وترغب في حذفه من التطبيق، يرجى التواصل معنا وسيتم الحذف خلال 24 ساعة:"
      : (l === "fr"
          ? "Vous êtes titulaire de droits sur une récitation ou un adhan et souhaitez son retrait ? Contactez-nous pour une suppression sous 24h :"
          : "Are you a rights holder requesting removal of a recitation or adhan? Contact us for removal within 24 hours:");
    const btnLbl = l === "ar"
      ? "✉️ تواصل معنا لطلب حذف تلاوة أو أذان"
      : (l === "fr" ? "✉️ Demander un retrait / Contacter le support" : "✉️ Request Removal / Contact Support");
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
          (l === "ar" ? "🔒 سياسة الخصوصية" : (l === "fr" ? "🔒 Politique de confidentialité" : "🔒 Privacy Policy")) +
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
      if (l !== "ar") {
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
      return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 20 20" fill="currentColor" shape-rendering="geometricPrecision" aria-hidden="true">' +
        '<path d="M4.2 1.8C4.2 1.08 4.78 0.5 5.5 0.5h9c0.72 0 1.3 0.58 1.3 1.3v16.7c0 0.58-0.66 0.92-1.14 0.58L10 15.72l-4.66 3.36c-0.48 0.34-1.14 0-1.14-0.58V1.8z"/>' +
      '</svg>';
    }

    function makeLargeRibbonSvg() {
      return '<svg width="46" height="106" viewBox="0 0 46 106" fill="none" shape-rendering="geometricPrecision" aria-hidden="true">' +
        '<defs><linearGradient id="mqBigRibGrad" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#14c174"/>' +
          '<stop offset="55%" stop-color="#0fa866"/>' +
          '<stop offset="100%" stop-color="#0b8c54"/>' +
        '</linearGradient></defs>' +
        '<path d="M7 0h32c3.87 0 7 3.13 7 7v95.2c0 2.55-2.92 4.02-4.96 2.48L23 91.1 4.96 104.68C2.92 106.22 0 104.75 0 102.2V7c0-3.87 3.13-7 7-7z" fill="url(#mqBigRibGrad)"/>' +
      '</svg>';
    }

    function makeStarSvg(w, h) {
      return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 24 24" fill="currentColor" shape-rendering="geometricPrecision" aria-hidden="true">' +
        '<path d="M12 2.4l2.92 6.08 6.68.92-4.86 4.68 1.18 6.64L12 17.52l-5.92 3.2 1.18-6.64L2.4 9.4l6.68-.92L12 2.4z"/>' +
      '</svg>';
    }

    function injectQuranEnhancementCss() {
      if (document.getElementById("mqQuranBmCss")) return;
      const st = document.createElement("style");
      st.id = "mqQuranBmCss";
      st.textContent = [
        ".mushaf-surface { padding: 0 18px 94px 13px !important; }",
        ".reader-top-bar { margin: 0 -18px 8px -13px !important; padding-left: 14px !important; padding-right: 14px !important; }",
        ".mushaf-page-flow { padding: 4px 4px 4px 2px !important; }",
        ".ayah-item { position: relative; padding: 13px 4px 14px 2px !important; min-height: 68px; overflow: visible !important; }",
        ".ayah-item > .ayah-ar, .ayah-item > .ayah-trans, .ayah-item > .ayah-translit { position: relative; z-index: 2; }",
        ".ayah-item .ayah-ar .ayah-star-btn { display: none !important; }",
        ".ayah-item.playing { border-color: #10b981 !important; background: rgba(16, 185, 129, 0.17) !important; }",
        ".page-ayah-span.playing { background: rgba(16, 185, 129, 0.24) !important; border-radius: 6px; }",
        ".mushaf-surface.qtheme-dark .ayah-item.playing, .mushaf-surface.qtheme-emerald .ayah-item.playing, .mushaf-surface.qtheme-navy .ayah-item.playing, .mushaf-surface.qtheme-charcoal .ayah-item.playing { border-color: #34d399 !important; background: rgba(16, 185, 129, 0.22) !important; }",
        ".mushaf-surface.qtheme-dark .page-ayah-span.playing, .mushaf-surface.qtheme-emerald .page-ayah-span.playing, .mushaf-surface.qtheme-navy .page-ayah-span.playing, .mushaf-surface.qtheme-charcoal .page-ayah-span.playing { background: rgba(52, 211, 153, 0.26) !important; }",
        ".mq-ayah-big-ribbon { position: absolute; top: 4px; left: -10px; width: 46px; height: 106px; z-index: 0; pointer-events: none; opacity: 0; transform: translateY(-6px) scaleY(0.92); transform-origin: top center; transition: opacity 0.22s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1); }",
        ".ayah-item.has-stop-bm > .mq-ayah-big-ribbon { opacity: 0.90; transform: translateY(0) scaleY(1); }",
        ".mq-ayah-side-tools { position: relative; z-index: 2; width: 100%; display: flex; flex-direction: row; align-items: center; justify-content: flex-start; direction: rtl; gap: 11px; margin-top: 18px; padding: 2px 0 4px; }",
        ".mq-bm-btn, .mq-star-side-btn { border: none; background: transparent; padding: 0; margin: 0; cursor: pointer; width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; color: rgba(115, 122, 130, 0.44); transition: transform 0.16s ease, color 0.18s ease, filter 0.18s ease; -webkit-tap-highlight-color: transparent; }",
        ".mq-bm-btn:active, .mq-star-side-btn:active { transform: scale(0.84); }",
        ".mq-bm-btn.active, .mq-star-side-btn.active { color: #0f9d68; transform: scale(1.08); filter: drop-shadow(0 2px 6px rgba(16, 185, 129, 0.42)); }",
        ".mushaf-surface.qtheme-dark .mq-bm-btn, .mushaf-surface.qtheme-dark .mq-star-side-btn, .mushaf-surface.qtheme-emerald .mq-bm-btn, .mushaf-surface.qtheme-emerald .mq-star-side-btn, .mushaf-surface.qtheme-navy .mq-bm-btn, .mushaf-surface.qtheme-navy .mq-star-side-btn, .mushaf-surface.qtheme-charcoal .mq-bm-btn, .mushaf-surface.qtheme-charcoal .mq-star-side-btn { color: rgba(215, 226, 232, 0.36); }",
        ".mushaf-surface.qtheme-dark .mq-bm-btn.active, .mushaf-surface.qtheme-dark .mq-star-side-btn.active, .mushaf-surface.qtheme-emerald .mq-bm-btn.active, .mushaf-surface.qtheme-emerald .mq-star-side-btn.active, .mushaf-surface.qtheme-navy .mq-bm-btn.active, .mushaf-surface.qtheme-navy .mq-star-side-btn.active, .mushaf-surface.qtheme-charcoal .mq-bm-btn.active, .mushaf-surface.qtheme-charcoal .mq-star-side-btn.active { color: #22c55e; filter: drop-shadow(0 2px 7px rgba(34, 197, 94, 0.48)); }",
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
        ".mushaf-surface.qtheme-ivory .mq-jump-wrap { background: #f8f4e9; border-color: rgba(120, 82, 34, 0.28); color: #241a0e; }",
        ".mushaf-surface.qtheme-parchment .mq-jump-wrap { background: #e8dac0; border-color: rgba(120, 82, 34, 0.40); color: #261708; }",
        ".mushaf-surface.qtheme-emerald .mq-jump-wrap { background: #15372f; border-color: rgba(228, 182, 64, 0.30); color: #f4fbf8; }",
        ".mushaf-surface.qtheme-navy .mq-jump-wrap { background: #1c304a; border-color: rgba(230, 198, 119, 0.30); color: #f1f5f9; }",
        ".mushaf-surface.qtheme-charcoal .mq-jump-wrap { background: #2f343a; border-color: rgba(255, 255, 255, 0.18); color: #efefef; }",
        "#soundModal .modal-panel { max-height: 82vh !important; padding: 14px 14px calc(68px + env(safe-area-inset-bottom, 0px)) !important; }",
        "#soundModal .modal-panel .loc-row { margin-top: 4px; }",
        ".mq-jump-display { pointer-events: none; position: relative; width: 100%; height: 100%; padding: 0 12px 0 42px; display: flex; align-items: center; justify-content: center; gap: 7px; min-width: 0; }",
        ".mq-jump-main { font-family: 'Amiri', 'Amiri Quran', serif; font-size: clamp(1.16rem, 4.9vw, 1.34rem); font-weight: 700; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: 0.15px; }",
        ".mq-jump-meta { font-family: system-ui, -apple-system, sans-serif; font-size: 0.72rem; font-weight: 700; opacity: 0.76; white-space: nowrap; flex-shrink: 0; }",
        ".mq-jump-arrow { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); width: 22px; height: 22px; border-radius: 6px; background: rgba(15, 138, 95, 0.14); color: #0f7653; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }",
        ".mushaf-surface.qtheme-dark .mq-jump-arrow { background: rgba(52, 211, 153, 0.16); color: #34d399; }",
        ".mushaf-surface.qtheme-ivory .mq-jump-arrow, .mushaf-surface.qtheme-parchment .mq-jump-arrow { background: rgba(120, 82, 34, 0.14); color: #5c3708; }",
        ".mushaf-surface.qtheme-emerald .mq-jump-arrow, .mushaf-surface.qtheme-navy .mq-jump-arrow, .mushaf-surface.qtheme-charcoal .mq-jump-arrow { background: rgba(228, 182, 64, 0.18); color: #f3d274; }",
        ".mq-jump-wrap select.reader-jump-select { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; opacity: 0 !important; margin: 0 !important; padding: 0 !important; border: none !important; background: transparent !important; box-shadow: none !important; cursor: pointer; z-index: 2; }",
        ".mq-qs-quick-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }",
        ".mq-qs-quick-btn { min-height: 50px !important; height: 50px !important; border: 1.4px solid var(--qs-bdr, #e5e7eb) !important; background: var(--qs-surface, #f8fafc) !important; color: var(--qs-txt, #111827) !important; border-radius: 11px !important; padding: 5px 6px !important; display: flex !important; flex-direction: row !important; align-items: center !important; justify-content: flex-start !important; gap: 6px !important; cursor: pointer; min-width: 0; overflow: hidden; transition: transform 0.12s ease, border-color 0.16s ease, background 0.16s ease; }",
        ".mq-qs-quick-btn:active { transform: scale(0.95); }",
        ".mq-qs-quick-btn.is-active { background: var(--qs-green-soft, rgba(15, 138, 95, 0.08)) !important; border-color: var(--qs-green, #0f8a5f) !important; }",
        ".mq-qs-quick-ico { width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; line-height: 1; }",
        ".mq-qs-quick-txt { min-width: 0; flex: 1; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 1px; text-align: start; }",
        ".mq-qs-quick-lbl { font-size: 0.72rem; font-weight: 800; color: var(--qs-txt, #111827); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; line-height: 1.25; }",
        ".mq-qs-quick-sub { font-size: 0.62rem; font-weight: 700; color: var(--qs-mut, #475569); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; line-height: 1.15; }"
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
                '<span class="mq-qs-quick-ico" style="color:var(--qs-green-txt, #0f8a5f)">' +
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
        if (favIco) favIco.style.color = favCount > 0 ? "var(--qs-green-txt, #0f9d68)" : "var(--qs-mut, #64748b)";
        if (favBtnEl) favBtnEl.classList.toggle("is-active", favCount > 0);

        if (bmLbl) bmLbl.textContent = s.qsBmLbl;
        if (bmSub) {
          bmSub.textContent = bm
            ? (getSurahDisplayName(bm.surahNum).replace(s.surahWord + " ", "") + " : " + bm.numInSurah)
            : s.qsNoneLbl;
        }
        if (bmIco) bmIco.style.color = bm ? "var(--qs-green-txt, #0f9d68)" : "var(--qs-mut, #64748b)";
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
        const ayahEl = btn.closest(".ayah-item");
        if (ayahEl) {
          ayahEl.classList.toggle("has-stop-bm", isMatch);
          let bigRib = ayahEl.querySelector(":scope > .mq-ayah-big-ribbon");
          if (isMatch && !bigRib) {
            bigRib = document.createElement("div");
            bigRib.className = "mq-ayah-big-ribbon";
            bigRib.setAttribute("aria-hidden", "true");
            bigRib.innerHTML = makeLargeRibbonSvg();
            ayahEl.insertBefore(bigRib, ayahEl.firstChild);
          }
        }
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
        bmBtn.innerHTML = makeRibbonSvg(17, 17);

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

        if (node.classList.contains("ayah-item")) {
          node.classList.toggle("has-stop-bm", isBmActive);
          if (isBmActive && !node.querySelector(":scope > .mq-ayah-big-ribbon")) {
            const bigRib = document.createElement("div");
            bigRib.className = "mq-ayah-big-ribbon";
            bigRib.setAttribute("aria-hidden", "true");
            bigRib.innerHTML = makeLargeRibbonSvg();
            node.insertBefore(bigRib, node.firstChild);
          }
        }
        sideTools.appendChild(starBtn);
        sideTools.appendChild(bmBtn);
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
      if (typeof jumpToReaderAyahIndex === "function") {
        jumpToReaderAyahIndex(targetIdx);
        return;
      }
      if (typeof readerState === "undefined" || !Array.isArray(readerState.ayahs)) return;
      if (targetIdx < 0 || targetIdx >= readerState.ayahs.length) return;
      setTimeout(() => {
        const box = document.getElementById("quranAyahsBox");
        const node = box ? box.querySelector('[data-aidx="' + targetIdx + '"]') : null;
        if (node) {
          node.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 60);
    }

    function populateAyahJumpOptions() {
      if (typeof populateReaderAyahSelect === "function") populateReaderAyahSelect();
    }

    function syncReaderJumpTitleUI() {
      if (typeof updateCenterVisibleAyahIndicator === "function") updateCenterVisibleAyahIndicator();
    }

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

      const mqProModalEl = document.getElementById("mqProModal");
      if (mqProModalEl && mqProModalEl.classList.contains("open")) {
        mqProModalEl.classList.remove("open");
        return true;
      }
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

  function initDailyReminderNotifFeature() {
    if (window.__MIQAT_DAILY_NOTIF_UI_READY__) return;
    window.__MIQAT_DAILY_NOTIF_UI_READY__ = true;

    const STORE_KEY = "miqat_daily_notif_settings_v2";
    let state = { enabled: true, soundMode: "default", soundUri: "", soundTitle: "", hour: 20, minute: 30 };
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (saved && typeof saved === "object") {
        if (typeof saved.enabled === "boolean") state.enabled = saved.enabled;
        if (typeof saved.soundMode === "string" && saved.soundMode) state.soundMode = saved.soundMode;
        if (typeof saved.soundUri === "string") state.soundUri = saved.soundUri;
        if (typeof saved.soundTitle === "string") state.soundTitle = saved.soundTitle;
        if (typeof saved.hour === "number") state.hour = saved.hour;
        if (typeof saved.minute === "number") state.minute = saved.minute;
      }
    } catch (_) {}

    function saveLocal() {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) {}
    }

    function getPlugin() {
      return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.MiqatDailyReminder)
        ? window.Capacitor.Plugins.MiqatDailyReminder
        : null;
    }

    function formatTime24(h, m) {
      return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
    }

    function getDailyStrings() {
      const l = (typeof lang !== "undefined" && lang) ? lang : "ar";
      const tStr = formatTime24(state.hour, state.minute);

      let soundDesc;
      if (state.soundMode === "silent") {
        soundDesc = l === "ar" ? "صامت" : (l === "fr" ? "Silencieux" : "Silent");
      } else if (state.soundMode === "chime") {
        soundDesc = l === "ar" ? "رنة ميقات الخفيفة" : (l === "fr" ? "Carillon Miqat" : "Miqat Chime");
      } else if (state.soundMode === "custom" && state.soundTitle) {
        soundDesc = state.soundTitle;
      } else {
        soundDesc = l === "ar" ? "رنة الهاتف الافتراضية" : (l === "fr" ? "Sonnerie par défaut" : "Phone default tone");
      }

      if (l === "fr") {
        return {
          isRtl: false,
          title: "Notification quotidienne",
          timeText: tStr,
          ringLabel: "Sonnerie",
          ringBtn: "🔔 " + soundDesc,
          testBtn: "Tester"
        };
      }
      if (l !== "ar") {
        return {
          isRtl: (typeof isRtlLang === "function") ? isRtlLang(l) : false,
          title: "Daily Notification",
          timeText: tStr,
          ringLabel: "Tone",
          ringBtn: "🔔 " + soundDesc,
          testBtn: "Test"
        };
      }
      return {
        isRtl: true,
        title: "إشعار آية ودعاء اليوم",
        timeText: tStr,
        ringLabel: "اختر الرنة",
        ringBtn: "🔔 " + soundDesc,
        testBtn: "تجربة"
      };
    }

    function applyPluginResult(res) {
      if (!res || typeof res !== "object") return;
      if (typeof res.enabled === "boolean") state.enabled = res.enabled;
      if (typeof res.soundMode === "string" && res.soundMode) state.soundMode = res.soundMode;
      if (typeof res.soundUri === "string") state.soundUri = res.soundUri;
      if (typeof res.soundTitle === "string") state.soundTitle = res.soundTitle;
      if (typeof res.hour === "number") state.hour = res.hour;
      if (typeof res.minute === "number") state.minute = res.minute;
      saveLocal();
      updateDailyNotifBarUI();
    }

    function syncNativeSettings() {
      saveLocal();
      const plug = getPlugin();
      if (plug && typeof plug.setSettings === "function") {
        plug.setSettings({
          enabled: state.enabled,
          soundMode: state.soundMode,
          soundUri: state.soundUri,
          soundTitle: state.soundTitle,
          hour: state.hour,
          minute: state.minute,
          lang: (typeof lang !== "undefined" && lang) ? lang : "ar"
        }).then(applyPluginResult).catch(() => {});
      }
    }

    function injectDailyNotifCss() {
      if (document.getElementById("mqDailyNotifCss")) return;
      const st = document.createElement("style");
      st.id = "mqDailyNotifCss";
      st.textContent = [
        ".mq-daily-notif-card { flex-shrink: 0; margin: 10px 0 12px; padding: 11px 12px; border-radius: 16px; background: rgba(12, 62, 45, 0.88); border: 1px solid rgba(245, 200, 66, 0.42); display: flex; flex-direction: column; gap: 10px; box-shadow: 0 4px 14px rgba(0,0,0,0.22); }",
        "body.theme-blue .mq-daily-notif-card { background: rgba(15, 138, 95, 0.12); border-color: rgba(15, 138, 95, 0.42); }",
        ".mq-dn-top { display: flex; align-items: center; justify-content: space-between; gap: 7px; }",
        ".mq-dn-info { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; }",
        ".mq-dn-ico { width: 32px; height: 32px; border-radius: 10px; background: rgba(245, 200, 66, 0.16); border: 1px solid rgba(245, 200, 66, 0.42); display: inline-flex; align-items: center; justify-content: center; font-size: 1rem; flex-shrink: 0; }",
        ".mq-dn-title { font-size: 0.83rem; font-weight: 800; color: #f8fafc; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        "body.theme-blue .mq-dn-title { color: #0f172a; }",
        ".mq-dn-switch { position: relative; display: inline-block; width: 44px; height: 25px; flex-shrink: 0; cursor: pointer; }",
        ".mq-dn-switch input { opacity: 0; width: 0; height: 0; position: absolute; }",
        ".mq-dn-slider { position: absolute; inset: 0; border-radius: 999px; background: rgba(148, 163, 184, 0.38); border: 1px solid rgba(255,255,255,0.22); transition: background 0.2s ease; }",
        ".mq-dn-slider::before { content: ''; position: absolute; width: 19px; height: 19px; left: 2px; top: 2px; border-radius: 50%; background: #ffffff; box-shadow: 0 2px 5px rgba(0,0,0,0.3); transition: transform 0.2s ease; }",
        ".mq-dn-switch input:checked + .mq-dn-slider { background: #10b981; border-color: #34d399; }",
        ".mq-dn-switch input:checked + .mq-dn-slider::before { transform: translateX(19px); }",
        ".mq-dn-actions { display: flex; align-items: center; gap: 7px; padding-top: 9px; border-top: 1px solid rgba(255,255,255,0.12); }",
        "body.theme-blue .mq-dn-actions { border-top-color: rgba(15, 23, 42, 0.12); }",
        ".mq-dn-actions.hidden, .mq-dn-pill.hidden { display: none; }",
        ".mq-dn-pill { border-radius: 11px; padding: 7px 10px; font-size: 0.75rem; font-weight: 700; cursor: pointer; border: 1px solid rgba(255,255,255,0.18); background: rgba(255,255,255,0.09); color: #f8fafc; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: transform 0.12s ease, background 0.16s ease; }",
        ".mq-dn-pill:active { transform: scale(0.95); }",
        ".mq-dn-pill.time { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 5.5px 10px; border-radius: 11px; background: linear-gradient(135deg, #f7d358 0%, #d49b1a 100%); border: 1px solid #fff0b3; color: #082419; font-size: 0.8rem; font-weight: 800; direction: ltr; font-variant-numeric: tabular-nums; box-shadow: 0 2px 8px rgba(212, 155, 26, 0.32); }",
        ".mq-dn-pill.ring { flex: 1; min-width: 0; padding: 7.5px 10px; background: rgba(255,255,255,0.10); border-color: rgba(245, 200, 66, 0.30); }",
        ".mq-dn-pill.test { flex: 0 0 auto; padding: 7.5px 11px; background: rgba(16, 185, 129, 0.24); border-color: rgba(52, 211, 153, 0.55); color: #ecfdf5; }",
        ".mq-dn-ring-cue { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 5px; color: #f9d977; font-size: 0.77rem; font-weight: 800; white-space: nowrap; cursor: pointer; user-select: none; }",
        ".mq-dn-ring-arrow { width: 16px; height: 16px; display: inline-flex; align-items: center; justify-content: center; color: #f9d977; flex-shrink: 0; }",
        ".mq-dn-ring-arrow.ltr { transform: scaleX(-1); }",
        "body.theme-blue .mq-dn-pill { background: rgba(15, 23, 42, 0.06); border-color: rgba(15, 23, 42, 0.18); color: #0f172a; }",
        "body.theme-blue .mq-dn-pill.time { background: linear-gradient(135deg, #f7d358 0%, #d49b1a 100%); border-color: #b47b08; color: #082419; }",
        "body.theme-blue .mq-dn-pill.test { background: #0f8a5f; border-color: #0f8a5f; color: #ffffff; }",
        "body.theme-blue .mq-dn-ring-cue, body.theme-blue .mq-dn-ring-arrow { color: #0f6b4b; }",
        ".mq-dn-time-input { position: fixed; left: -9999px; opacity: 0; pointer-events: none; }"
      ].join(" ");
      document.head.appendChild(st);
    }

    function updateDailyNotifBarUI() {
      const card = document.getElementById("mqDailyNotifTopBar");
      if (!card) return;
      const s = getDailyStrings();
      const titleEl = card.querySelector(".mq-dn-title");
      const chk = card.querySelector("#mqDailyNotifToggle");
      const acts = card.querySelector(".mq-dn-actions");
      const timeBtn = card.querySelector("#mqDailyTimeBtn");
      const timeTxt = card.querySelector("#mqDailyTimeTxt");
      const ringLbl = card.querySelector("#mqDailyRingLbl");
      const ringArrow = card.querySelector("#mqDailyRingArrow");
      const ringBtn = card.querySelector("#mqDailyRingBtn");
      const testBtn = card.querySelector("#mqDailyTestNotifBtn");
      const timeInp = card.querySelector("#mqDailyTimeFallbackInput");
      if (titleEl) titleEl.textContent = s.title;
      if (chk) chk.checked = Boolean(state.enabled);
      if (acts) acts.classList.toggle("hidden", !state.enabled);
      if (timeBtn) timeBtn.classList.toggle("hidden", !state.enabled);
      if (timeTxt) timeTxt.textContent = s.timeText;
      if (ringLbl) ringLbl.textContent = s.ringLabel;
      if (ringArrow) ringArrow.classList.toggle("ltr", !s.isRtl);
      if (ringBtn) ringBtn.textContent = s.ringBtn;
      if (testBtn) testBtn.textContent = s.testBtn;
      if (timeInp) timeInp.value = formatTime24(state.hour, state.minute);
    }

    function buildDailyNotifCard() {
      const card = document.createElement("div");
      card.id = "mqDailyNotifTopBar";
      card.className = "mq-daily-notif-card";
      const clockSvg =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<circle cx="12" cy="12" r="9.5"/>' +
          '<polyline points="12 7 12 12 15.5 14"/>' +
        '</svg>';
      const arrowSvg =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
          '<path d="M21 10.75H10.6V7.6c0-.5-.6-.8-1-.45L4.1 11.55c-.3.24-.3.66 0 .9l5.5 4.4c.4.35 1 .05 1-.45v-3.15H21v-2.5z"/>' +
        '</svg>';
      card.innerHTML =
        '<div class="mq-dn-top">' +
          '<div class="mq-dn-info">' +
            '<span class="mq-dn-ico">🔔</span>' +
            '<span class="mq-dn-title"></span>' +
          '</div>' +
          '<button type="button" class="mq-dn-pill time" id="mqDailyTimeBtn">' +
            clockSvg +
            '<span id="mqDailyTimeTxt"></span>' +
          '</button>' +
          '<label class="mq-dn-switch">' +
            '<input type="checkbox" id="mqDailyNotifToggle" />' +
            '<span class="mq-dn-slider"></span>' +
          '</label>' +
        '</div>' +
        '<div class="mq-dn-actions">' +
          '<span class="mq-dn-ring-cue" id="mqDailyRingCue">' +
            '<span id="mqDailyRingLbl"></span>' +
            '<span class="mq-dn-ring-arrow" id="mqDailyRingArrow">' + arrowSvg + '</span>' +
          '</span>' +
          '<button type="button" class="mq-dn-pill ring" id="mqDailyRingBtn"></button>' +
          '<button type="button" class="mq-dn-pill test" id="mqDailyTestNotifBtn"></button>' +
          '<input type="time" class="mq-dn-time-input" id="mqDailyTimeFallbackInput" />' +
        '</div>';

      const chk = card.querySelector("#mqDailyNotifToggle");
      chk.addEventListener("change", () => {
        state.enabled = Boolean(chk.checked);
        updateDailyNotifBarUI();
        syncNativeSettings();
      });

      const timeInp = card.querySelector("#mqDailyTimeFallbackInput");
      timeInp.addEventListener("change", () => {
        const parts = String(timeInp.value || "").split(":");
        if (parts.length >= 2) {
          const h = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10);
          if (!Number.isNaN(h) && !Number.isNaN(m)) {
            state.hour = Math.max(0, Math.min(23, h));
            state.minute = Math.max(0, Math.min(59, m));
            updateDailyNotifBarUI();
            syncNativeSettings();
          }
        }
      });

      const timeBtn = card.querySelector("#mqDailyTimeBtn");
      timeBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const plug = getPlugin();
        if (plug && typeof plug.pickTime === "function") {
          plug.pickTime({
            hour: state.hour,
            minute: state.minute,
            lang: (typeof lang !== "undefined" && lang) ? lang : "ar"
          }).then(applyPluginResult).catch(() => {});
        } else if (timeInp) {
          if (typeof timeInp.showPicker === "function") {
            try { timeInp.showPicker(); } catch (_) { timeInp.click(); }
          } else {
            timeInp.click();
          }
        }
      });

      const ringBtn = card.querySelector("#mqDailyRingBtn");
      const ringCue = card.querySelector("#mqDailyRingCue");
      if (ringCue) {
        ringCue.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (ringBtn) ringBtn.click();
        });
      }
      ringBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const plug = getPlugin();
        if (plug && typeof plug.chooseRingtone === "function") {
          plug.chooseRingtone({ lang: (typeof lang !== "undefined" && lang) ? lang : "ar" })
            .then(applyPluginResult)
            .catch(() => {});
        } else {
          const order = ["default", "chime", "silent"];
          const nextIdx = (order.indexOf(state.soundMode) + 1) % order.length;
          state.soundMode = order[nextIdx];
          state.soundTitle = "";
          updateDailyNotifBarUI();
          syncNativeSettings();
        }
      });

      const testBtn = card.querySelector("#mqDailyTestNotifBtn");
      testBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        syncVisibleDailyContent();
        const plug = getPlugin();
        if (plug && typeof plug.sendTestNotification === "function") {
          plug.sendTestNotification().catch(() => {});
        }
      });

      return card;
    }

    // إيجاد ترويسة وحاوية نافذة "آية ودعاء (آخر 15 يوماً)" بدقة تامة
    function findDailySheetAnchor() {
      const candidates = document.querySelectorAll("button, h1, h2, h3, span, div");
      let headerElem = null;
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        if (!el || el.closest("#mqDailyNotifTopBar") || el.closest("#homeDailyCard")) continue;
        if (el.children.length > 3) continue;
        const txt = String(el.textContent || "").trim();
        if (!txt || txt.length > 65) continue;
        const low = txt.toLowerCase();
        const isMarkAllBtn =
          txt.indexOf("تحديد الكل كمقروء") !== -1 ||
          low.indexOf("mark all") !== -1 ||
          low.indexOf("tout marquer") !== -1;
        const isDailyTitle =
          txt.indexOf("آية ودعاء") !== -1 ||
          txt.indexOf("آية و دعاء") !== -1 ||
          txt.indexOf("اية ودعاء") !== -1 ||
          txt.indexOf("آخر 15") !== -1 ||
          (low.indexOf("verset") !== -1 && low.indexOf("invocation") !== -1) ||
          low.indexOf("daily verse") !== -1 ||
          low.indexOf("verse & dua") !== -1;
        if (isMarkAllBtn || isDailyTitle) {
          headerElem = el;
          if (isMarkAllBtn) break;
        }
      }
      if (!headerElem) return null;

      // الصعود للوصول إلى صف الترويسة الكامل (الذي يضم العنوان وزر تحديد الكل كمقروء وزر الإغلاق ✕)
      let headerRow = headerElem;
      for (let step = 0; step < 5; step++) {
        const parent = headerRow.parentElement;
        if (!parent || parent.tagName === "BODY" || parent.tagName === "HTML") break;
        const pTxt = String(parent.textContent || "");
        const hasCardsInside =
          pTxt.indexOf("الدعاء:") !== -1 ||
          pTxt.indexOf("سورة ") !== -1 ||
          pTxt.indexOf("﴿") !== -1;
        if (hasCardsInside) {
          return { container: parent, headerRow: headerRow };
        }
        headerRow = parent;
      }

      if (headerRow && headerRow.parentElement && headerRow.parentElement.tagName !== "BODY") {
        return { container: headerRow.parentElement, headerRow: headerRow };
      }
      return null;
    }

    function syncVisibleDailyContent() {
      const plug = getPlugin();
      if (!plug || typeof plug.syncTodayContent !== "function") return;
      try {
        const found = findDailySheetAnchor();
        const scope = (found && found.container) ? found.container : document.getElementById("homeDailyCard");
        if (!scope) return;

        let vTxt = "";
        let rTxt = "";
        let dTxt = "";

        const nodes = scope.querySelectorAll("div, p, span");
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          if (!n || n.closest("#mqDailyNotifTopBar") || n.children.length > 2) continue;
          const t = String(n.textContent || "").trim();
          if (!t) continue;
          if (!vTxt && t.indexOf("﴿") !== -1) {
            vTxt = t;
          } else if (!rTxt && (t.indexOf("سورة ") === 0 || t.indexOf("Sourate ") === 0 || t.indexOf("Surah ") === 0)) {
            rTxt = t;
          } else if (!dTxt && (t.indexOf("الدعاء:") === 0 || t.indexOf("الدعاء :") === 0 || t.indexOf("Invocation") === 0 || t.indexOf("Dua:") === 0)) {
            dTxt = t.split(":").slice(1).join(":").trim() || t;
          }
          if (vTxt && rTxt && dTxt) break;
        }

        if (vTxt || dTxt) {
          plug.syncTodayContent({
            verse: vTxt,
            ref: rTxt,
            dua: dTxt,
            lang: (typeof lang !== "undefined" && lang) ? lang : "ar"
          }).catch(() => {});
        }
      } catch (_) {}
    }

    function mountDailyNotifBarIfReady() {
      const found = findDailySheetAnchor();
      if (!found || !found.container || !found.headerRow) return;

      let card = document.getElementById("mqDailyNotifTopBar");
      if (card && card.parentNode === found.container) {
        updateDailyNotifBarUI();
        return;
      }
      if (!card) {
        card = buildDailyNotifCard();
      }

      // إدراج الشريط بوضوح مباشرة أسفل عنوان "آية ودعاء (آخر 15 يوماً)" وأعلى بطاقة "اليوم"
      found.headerRow.insertAdjacentElement("afterend", card);
      updateDailyNotifBarUI();
      syncVisibleDailyContent();
    }

    window.__miqatOpenDailyReminderPage = function () {
      try {
        const bellBtn = document.querySelector(
          "#dailyBellBtn, #bellBtn, #dailyNotifBtn, #homeBellBtn, [id*='dailyBell' i], [id*='bell' i][class*='btn' i], button[aria-label*='آية'], button[aria-label*='دعاء'], button[aria-label*='Daily'], button[aria-label*='Verset']"
        );
        if (bellBtn) {
          bellBtn.click();
          setTimeout(mountDailyNotifBarIfReady, 140);
        }
      } catch (_) {}
    };

    injectDailyNotifCss();

    const plug = getPlugin();
    if (plug && typeof plug.getSettings === "function") {
      plug.getSettings().then((res) => {
        applyPluginResult(res);
        syncNativeSettings();
      }).catch(() => {
        syncNativeSettings();
      });
    }

    mountDailyNotifBarIfReady();
    setTimeout(mountDailyNotifBarIfReady, 600);
    setTimeout(syncVisibleDailyContent, 1400);

    let mountDebounce = null;
    try {
      const obs = new MutationObserver(() => {
        clearTimeout(mountDebounce);
        mountDebounce = setTimeout(mountDailyNotifBarIfReady, 80);
      });
      if (document.body) {
        obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
      }
    } catch (_) {}

    document.addEventListener("click", () => {
      setTimeout(mountDailyNotifBarIfReady, 120);
    }, true);

    const origApplyLangDaily = window.applyLanguageUI;
    if (typeof origApplyLangDaily === "function") {
      window.applyLanguageUI = function () {
        const r = origApplyLangDaily.apply(this, arguments);
        updateDailyNotifBarUI();
        syncNativeSettings();
        return r;
      };
    }
  }

  function initMiqatV3() {
    initPrayerOffsetsFeature();
    initQuranRecitersAndNoDownload();
    initSafeAdBannerControl();
    initQuranEnhancementsAndBookmark();
    initDailyReminderNotifFeature();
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

    function extractShortTownName(raw) {
      const curLang = (typeof lang !== "undefined" && lang) ? lang : "ar";
      const fallback = curLang === "ar" ? "مكة" : "Makkah";
      let s = String(raw || "").trim();
      if (!s) return fallback;
      while (true) {
        const p1 = s.indexOf("(");
        const p2 = p1 >= 0 ? s.indexOf(")", p1) : -1;
        if (p1 >= 0 && p2 > p1) {
          s = (s.slice(0, p1) + " " + s.slice(p2 + 1)).trim();
        } else {
          break;
        }
      }
      const seps = ["،", ",", " - ", " – ", " — ", "-", "|", "/"];
      for (let i = 0; i < seps.length; i++) {
        const idx = s.indexOf(seps[i]);
        if (idx > 0) {
          const first = s.slice(0, idx).trim();
          if (first) s = first;
        }
      }
      const prefs = ["بلدية ", "دائرة ", "ولاية ", "مدينة ", "Commune de ", "Commune d'", "Wilaya de ", "Wilaya d'", "Daïra de ", "City of ", "Province of "];
      for (let i = 0; i < prefs.length; i++) {
        const pr = prefs[i];
        if (s.length > pr.length && s.slice(0, pr.length).toLowerCase() === pr.toLowerCase()) {
          s = s.slice(pr.length).trim();
        }
      }
      if (s === "مكة المكرمة" || s === "مكه المكرمه" || s.indexOf("مكة ") === 0) return "مكة";
      if (s === "المدينة المنورة" || s === "المدينه المنوره") return "المدينة";
      const low = s.toLowerCase();
      if (low.indexOf("makkah") === 0 || low.indexOf("mecca") === 0 || low.indexOf("la mecque") === 0) {
        return curLang === "ar" ? "مكة" : (curLang === "fr" ? "La Mecque" : "Makkah");
      }
      return s || fallback;
    }

    const origSync = window.syncNativePrayerBridge;
    window.syncNativePrayerBridge = function (timings) {
      if (typeof origSync === "function") origSync(timings);
      try {
        if (!timings || !M.isNative) return;
        const clean = (k) => String(timings[k] || "--:--").split(" ")[0];
        const locName = (typeof selectedLocation !== "undefined" && selectedLocation)
          ? (selectedLocation[lang] || selectedLocation.ar || "مكة")
          : "مكة";
        let resolvedTown = extractShortTownName(locName);
        try {
          const gpsTown = JSON.parse(localStorage.getItem("miqat_gps_town_v1") || "null");
          if (
            gpsTown && gpsTown.town &&
            typeof selectedLocation !== "undefined" && selectedLocation &&
            Math.abs(Number(selectedLocation.lat) - Number(gpsTown.lat)) < 0.08 &&
            Math.abs(Number(selectedLocation.lon) - Number(gpsTown.lon)) < 0.08
          ) {
            resolvedTown = extractShortTownName(gpsTown.town);
          }
        } catch (_) {}
        const hijriEl = document.getElementById("hijriDateTxt");
        const gregEl = document.getElementById("gregorianDateTxt");
        const dateText = hijriEl ? hijriEl.textContent.trim() : "";
        const gregText = gregEl ? gregEl.textContent.trim() : "";
        const locationDate = gregText ? (resolvedTown + " • " + gregText) : resolvedTown;

        const pOrder = [
          { key: "fajr",    api: "Fajr",    ar: "الفجر",  fr: "Fajr",    en: "Fajr" },
          { key: "sunrise", api: "Sunrise", ar: "الشروق", fr: "Chorouq", en: "Sunrise" },
          { key: "dhuhr",   api: "Dhuhr",   ar: "الظهر",  fr: "Dhuhr",   en: "Dhuhr" },
          { key: "asr",     api: "Asr",     ar: "العصر",  fr: "Asr",     en: "Asr" },
          { key: "maghrib", api: "Maghrib", ar: "المغرب", fr: "Maghrib", en: "Maghrib" },
          { key: "isha",    api: "Isha",    ar: "العشاء", fr: "Isha",    en: "Isha" }
        ];
        const curLang = (typeof lang !== "undefined" && lang) ? lang : "ar";
        const nowD = new Date();
        const nowMin = nowD.getHours() * 60 + nowD.getMinutes();
        const toMin = (str) => {
          const p = String(str || "00:00").split(":");
          return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
        };
        let nextIdx = 0;
        let prevMin = toMin(clean("Isha")) - 1440;
        let nextMin = toMin(clean("Fajr")) + 1440;
        for (let i = 0; i < pOrder.length; i++) {
          const pm = toMin(clean(pOrder[i].api));
          if (pm > nowMin) {
            nextIdx = i;
            nextMin = pm;
            prevMin = i > 0 ? toMin(clean(pOrder[i - 1].api)) : (toMin(clean("Isha")) - 1440);
            break;
          }
        }
        const remMin = Math.max(0, nextMin - nowMin);
        const remH = String(Math.floor(remMin / 60)).padStart(2, "0");
        const remM = String(remMin % 60).padStart(2, "0");
        const spanMin = Math.max(1, nextMin - prevMin);
        const progressPct = Math.max(5, Math.min(100, Math.round(((nowMin - prevMin) / spanMin) * 100)));
        const nextObj = pOrder[nextIdx];

        const widgetPayload = {
          fajr: clean("Fajr"),
          sunrise: clean("Sunrise"),
          dhuhr: clean("Dhuhr"),
          asr: clean("Asr"),
          maghrib: clean("Maghrib"),
          isha: clean("Isha"),
          city: resolvedTown,
          dateText,
          locationDate,
          hijriDate: dateText,
          nextName: nextObj[curLang] || nextObj.ar,
          nextTime: clean(nextObj.api),
          remainingTime: "-" + remH + ":" + remM,
          progressPct,
          activePrayer: nextObj.key,
          lang: curLang
        };
        M.syncAllWidgets(widgetPayload).catch(() => {});
        if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.MiqatAdaptiveWidget) {
          window.Capacitor.Plugins.MiqatAdaptiveWidget.syncWidgetData(widgetPayload).catch(() => {});
        }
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
      const rawTown = (res.subLocality || res.locality || res.city || res.state || "").trim();
      const cityName = extractShortTownName(rawTown);
      try {
        if (cityName) {
          localStorage.setItem("miqat_gps_town_v1", JSON.stringify({ lat, lon, town: cityName }));
        }
      } catch (_) {}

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
      window.__miqatGpsAcquired = true;
      if (typeof window.__miqatOnGpsCountryResolved === "function") {
        window.__miqatOnGpsCountryResolved(code);
      }
      if (typeof applyLanguageUI === "function") applyLanguageUI();
      if (typeof fetchAndRenderTimings === "function") fetchAndRenderTimings();
    }

    async function runFullNativeGps(actionType, silentOnFail) {
      const s = (typeof UI_STRINGS !== "undefined" && UI_STRINGS[lang]) ? UI_STRINGS[lang] : {};
      try {
        if (!silentOnFail && typeof setGpsModalStatus === "function") {
          setGpsModalStatus("info", s.gpsModalLocating || "جاري تحديد الموقع...");
        }
        const res = await M.detectGPSAutomatically({
          lang: (typeof lang !== "undefined" ? lang : "ar")
        });
        applyResolvedGpsToMiqat(res);
        if (!silentOnFail && typeof setGpsModalStatus === "function") {
          setGpsModalStatus("ok", s.gpsModalSuccess || "تم تحديد الموقع بنجاح");
        }
        if (!silentOnFail && typeof closeGpsPromptModal === "function") {
          setTimeout(() => {
            closeGpsPromptModal();
            if (actionType === "mosques" && typeof openMosquesOnGoogleMaps === "function") {
              openMosquesOnGoogleMaps(res.lat, res.lng);
            }
          }, 350);
        } else if (actionType === "mosques" && typeof openMosquesOnGoogleMaps === "function") {
          openMosquesOnGoogleMaps(res.lat, res.lng);
        }
        return res;
      } catch (err) {
        const msg = (err && err.message) ? err.message : "يرجى الموافقة على إذن الموقع وتشغيل GPS";
        if (silentOnFail) return null;
        if (typeof setGpsModalStatus === "function") setGpsModalStatus("err", msg);
        else alert(msg);
        return null;
      }
    }
    window.__miqatRunNativeGps = runFullNativeGps;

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
    // شريط الإشهار ظاهر حالياً للمعاينة والتعديل (يُتحكم به عبر FORCE_SHOW_AD_PREVIEW و ads.json)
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

console.log("✔ اكتمل تنصيب Miqat v3 Clean Edition + Adaptive Smart Widget بنجاح تام!");
