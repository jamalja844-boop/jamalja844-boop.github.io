"""Past de gegenereerde Capacitor-projecten (web/android, web/ios) aan na 'npx cap add':
rechten met uitleg, geen cloud-back-up van persoonsgegevens, alleen locatie op de voorgrond (nooit op de achtergrond),
app-pictogrammen in de huisstijl.   python CleanSuite_Common/mobile_setup.py CleanTijdregistratie_PRO"""
import re
import sys
from pathlib import Path

from sync import REPO, APPS, make_icon  # noqa: E402

PERMS = ["android.permission.CAMERA", "android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION",
         "android.permission.USE_BIOMETRIC"]
IOS_KEYS = {
    "NSCameraUsageDescription": "De camera wordt alleen gebruikt als u zelf een QR-code scant of een foto maakt.",
    "NSLocationWhenInUseUsageDescription": "Uw locatie wordt alleen bepaald op het moment dat u zelf een actie uitvoert "
                                           "(in-/uitklokken of een actieve rit), nooit op de achtergrond.",
    "NSFaceIDUsageDescription": "Face ID wordt gebruikt om snel en veilig in te loggen op dit toestel.",
}
SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}


def android(web: Path, icon):
    man = web / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
    s = man.read_text(encoding="utf-8")
    s = s.replace('android:allowBackup="true"', 'android:allowBackup="false"\n        android:usesCleartextTraffic="true"')
    for p in PERMS:
        if p not in s:
            s = s.replace('<uses-permission android:name="android.permission.INTERNET" />',
                          f'<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="{p}" />')
    if "android.hardware.camera" not in s:
        s = s.replace("</manifest>", '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n'
                                     '    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n</manifest>')
    assert "BACKGROUND_LOCATION" not in s
    man.write_text(s, encoding="utf-8")
    res = web / "android" / "app" / "src" / "main" / "res"
    for d, px in SIZES.items():
        folder = res / f"mipmap-{d}"
        img = icon.resize((px, px))
        for n in ("ic_launcher.png", "ic_launcher_round.png"):
            img.save(folder / n)
        fg = folder / "ic_launcher_foreground.png"
        if fg.exists():  # adaptieve pictogrammen: voorgrond met marge (veilige zone 66%)
            from PIL import Image
            canvas = Image.new("RGBA", (fg_size := Image.open(fg).size[0], fg_size), (0, 0, 0, 0))
            inner = icon.resize((int(fg_size * 0.66), int(fg_size * 0.66)))
            canvas.alpha_composite(inner, ((fg_size - inner.width) // 2, (fg_size - inner.height) // 2))
            canvas.save(fg)
    bg = res / "values" / "ic_launcher_background.xml"
    if bg.exists():
        bg.write_text(re.sub(r"#[0-9A-Fa-f]{6}", "#0B2545", bg.read_text(encoding="utf-8")), encoding="utf-8")


def ios(web: Path, icon):
    plist = web / "ios" / "App" / "App" / "Info.plist"
    s = plist.read_text(encoding="utf-8")
    add = ""
    for k, v in IOS_KEYS.items():
        if k not in s:
            add += f"\t<key>{k}</key>\n\t<string>{v}</string>\n"
    if "NSAppTransportSecurity" not in s:
        add += "\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsLocalNetworking</key>\n\t\t<true/>\n\t</dict>\n"
    s = s.replace("<dict>\n", "<dict>\n" + add, 1)
    plist.write_text(s, encoding="utf-8")
    appicon = web / "ios" / "App" / "App" / "Assets.xcassets" / "AppIcon.appiconset"
    for f in appicon.glob("*.png"):
        from PIL import Image
        w = Image.open(f).size[0]
        bg = Image.new("RGB", (w, w), (11, 37, 69))  # iOS-pictogrammen zonder transparantie
        bg.paste(icon.resize((w, w)), (0, 0), icon.resize((w, w)))
        bg.save(f)


def main(name: str):
    web = REPO / name / "web"
    icon = make_icon(APPS[name]["LABEL"])
    if (web / "android").exists():
        android(web, icon)
        print("android aangepast")
    if (web / "ios").exists():
        ios(web, icon)
        print("ios aangepast")


if __name__ == "__main__":
    main(sys.argv[1])
