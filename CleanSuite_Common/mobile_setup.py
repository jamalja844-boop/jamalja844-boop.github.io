"""Past de gegenereerde Capacitor-projecten (web/android, web/ios) aan na 'npx cap add':
rechten met uitleg, geen cloud-back-up van persoonsgegevens, alleen locatie op de voorgrond (nooit op de achtergrond),
app-pictogrammen in de huisstijl.   python CleanSuite_Common/mobile_setup.py CleanTijdregistratie_PRO
Uitzondering: CLEAN RITTENREGISTRATIE PRO met automatische rittenregistratie (alleen na eigen toestemming van de
bestuurder): locatie tijdens de registratietijden ook met vergrendeld scherm (Android: voorgrondservice met vaste
melding, geen ACCESS_BACKGROUND_LOCATION; iOS: achtergrondmodus 'location' met blauwe indicator), auto-Bluetooth en
bewegingsactiviteit via de eigen plugin CleanAuto (bron in CleanRittenregistratie_PRO/native)."""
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
    "NSLocalNetworkUsageDescription": "Nodig om de server van uw bedrijf op het eigen (wifi-)netwerk te bereiken.",
    "NSFaceIDUsageDescription": "Face ID wordt gebruikt om snel en veilig in te loggen op dit toestel.",
}
# Clean SMTP heeft geen camera- of locatiefunctie: winkels keuren ongebruikte rechten af.
ZONDER_CAMERA_LOCATIE = "CleanSMTP_PRO"
# Extra's per app (alleen Rittenregistratie gebruikt achtergronddiensten voor automatische ritten).
AUTO_APP = "CleanRittenregistratie_PRO"
AUTO_PERMS = ['<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
              '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />',
              '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
              '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
              '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
              '<uses-permission android:name="android.permission.ACTIVITY_RECOGNITION" />',
              '<uses-permission android:name="com.google.android.gms.permission.ACTIVITY_RECOGNITION" />',
              '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />']
# Na herstart alleen een melding "tik om te hervatten" (CleanAutoBootReceiver); er wordt niets gemeten.
AUTO_RECEIVER = ('        <receiver android:name=".CleanAutoBootReceiver" android:exported="false">\n'
                 '            <intent-filter>\n'
                 '                <action android:name="android.intent.action.BOOT_COMPLETED" />\n'
                 '                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />\n'
                 '            </intent-filter>\n'
                 '        </receiver>\n')
AUTO_IOS = {
    "NSLocationWhenInUseUsageDescription": "Alleen als u automatische rittenregistratie zelf aanzet: uw locatie wordt gebruikt om "
                                           "ritten te starten en te stoppen, binnen de registratietijden van uw werkgever. In "
                                           "privé-modus worden geen adressen, route of positie bewaard. Anders alleen tijdens een "
                                           "actieve rit waarvoor u GPS aanzet.",
    "NSLocationAlwaysAndWhenInUseUsageDescription": "Met automatische rittenregistratie aan wordt een rit ook met vergrendeld "
                                                    "scherm herkend en opgeslagen, alleen binnen de registratietijden. U kunt "
                                                    "het altijd uitzetten in de app.",
    "NSMotionUsageDescription": "Beweging (in de auto, lopen, fietsen) wordt gebruikt om autoritten te herkennen en lopen, fietsen "
                                "of openbaar vervoer niet als autorit te registreren.",
    "NSBluetoothAlwaysUsageDescription": "De verbinding met de Bluetooth van de auto wordt gebruikt om het voertuig te herkennen.",
}
GPLAY_LOCATION = 'implementation "com.google.android.gms:play-services-location:21.3.0"'

GRADLE_RELEASE = '''    signingConfigs {
        // uploadsleutel voor Google Play: alleen via omgevingsvariabelen, nooit in het project
        release {
            if (System.getenv("CLEAN_KEYSTORE")) {
                storeFile file(System.getenv("CLEAN_KEYSTORE"))
                storePassword System.getenv("CLEAN_KEYSTORE_PASSWORD")
                keyAlias System.getenv("CLEAN_KEY_ALIAS")
                keyPassword System.getenv("CLEAN_KEY_PASSWORD") ?: System.getenv("CLEAN_KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {
        // testversie: mag ook de server op het eigen wifi-netwerk gebruiken (http)
        debug { manifestPlaceholders += [cleartext: "true"] }
        release {
            // winkelversie: uitsluitend https
            manifestPlaceholders += [cleartext: "false"]
            if (System.getenv("CLEAN_KEYSTORE")) signingConfig signingConfigs.release
'''

SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}


def android(web: Path, icon, auto: bool = False, smal: bool = False):
    # Gericht op Android 16 (API 36): apps die op 37 richten, mogen op Android 17 standaard niet meer bij het lokale
    # netwerk (ACCESS_LOCAL_NETWORK) en zouden de server op kantoor dan niet vinden.
    var = web / "android" / "variables.gradle"
    var.write_text(re.sub(r"targetSdkVersion = \d+", "targetSdkVersion = 36", var.read_text(encoding="utf-8")), encoding="utf-8")
    man = web / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
    s = man.read_text(encoding="utf-8")
    s = s.replace('android:allowBackup="true"', 'android:allowBackup="false"\n        android:usesCleartextTraffic="${cleartext}"')
    for p in PERMS[3:] if smal else PERMS:
        if p not in s:
            s = s.replace('<uses-permission android:name="android.permission.INTERNET" />',
                          f'<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="{p}" />')
    if not smal and "android.hardware.camera" not in s:
        s = s.replace("</manifest>", '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n'
                                     '    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n</manifest>')
    # zonder deze regel neemt Gradle stilletjes compileSdk als doelversie
    app = web / "android" / "app" / "build.gradle"
    g = app.read_text(encoding="utf-8")
    if "targetSdkVersion" not in g:
        g = g.replace("        minSdkVersion rootProject.ext.minSdkVersion\n",
                      "        minSdkVersion rootProject.ext.minSdkVersion\n        targetSdkVersion rootProject.ext.targetSdkVersion\n", 1)
        app.write_text(g, encoding="utf-8")
    if "cleartext:" not in g:  # testversie mag http op eigen wifi, winkelversie alleen https en eigen uploadsleutel
        g = g.replace("    buildTypes {\n        release {\n", GRADLE_RELEASE, 1)
        app.write_text(g, encoding="utf-8")
    if auto:
        for line in AUTO_PERMS:
            name = line.split('"')[1]
            if f'"{name}"' not in s:
                s = s.replace("<!-- Permissions -->", f"<!-- Permissions -->\n    {line}", 1) if "<!-- Permissions -->" in s else \
                    s.replace("</manifest>", f"    {line}\n</manifest>")
        if "CleanAutoBootReceiver" not in s:
            s = s.replace("    </application>", AUTO_RECEIVER + "    </application>", 1)
        _android_plugin(web)
    assert "ACCESS_BACKGROUND_LOCATION" not in s  # nooit: automatische ritten gebruiken een zichtbare voorgrondservice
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


def _android_plugin(web: Path):
    src = web.parent / "native" / "android" / "CleanAutoPlugin.java"
    java = web / "android" / "app" / "src" / "main" / "java" / "nl" / "cleanschoonmaakbedrijf" / "rittenregistratie"
    for f in ("CleanAutoPlugin.java", "CleanAutoBootReceiver.java"):
        (java / f).write_text((src.parent / f).read_text(encoding="utf-8"), encoding="utf-8")
    main = java / "MainActivity.java"
    m = main.read_text(encoding="utf-8")
    if "registerPlugin(CleanAutoPlugin.class)" not in m:
        m = m.replace("        super.onCreate(savedInstanceState);", "        registerPlugin(CleanAutoPlugin.class);\n        super.onCreate(savedInstanceState);", 1)
        main.write_text(m, encoding="utf-8")
    gradle = web / "android" / "app" / "build.gradle"
    g = gradle.read_text(encoding="utf-8")
    if "play-services-location" not in g:
        g = g.replace("    implementation project(':capacitor-android')", f"    implementation project(':capacitor-android')\n    {GPLAY_LOCATION}", 1)
        gradle.write_text(g, encoding="utf-8")


def ios(web: Path, icon, auto: bool = False, smal: bool = False):
    plist = web / "ios" / "App" / "App" / "Info.plist"
    s = plist.read_text(encoding="utf-8")
    add = ""
    keys = {k: v for k, v in IOS_KEYS.items() if not smal or k not in ("NSCameraUsageDescription", "NSLocationWhenInUseUsageDescription")}
    if auto:
        keys.update(AUTO_IOS)
        # oudere tekst ("nooit op de achtergrond") vervangen: klopt niet meer als de bestuurder automatisch registreren aanzet
        s = re.sub(r"\t<key>NSLocationWhenInUseUsageDescription</key>\n\t<string>[^<]*</string>\n", "", s)
        if "UIBackgroundModes" not in s:
            add += "\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>location</string>\n\t</array>\n"
        src = web.parent / "native" / "ios" / "CapacitorView.swift"
        (web / "ios" / "App" / "App" / "CapacitorView.swift").write_text(src.read_text(encoding="utf-8"), encoding="utf-8")
    if web.parent.name == "CleanTijdregistratie_PRO":  # video opnemen; zonder deze tekst sluit iOS de app af
        keys["NSMicrophoneUsageDescription"] = "De microfoon wordt alleen gebruikt voor het geluid bij een video die u zelf opneemt."
    for k, v in keys.items():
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
        android(web, icon, name == AUTO_APP, name == ZONDER_CAMERA_LOCATIE)
        print("android aangepast")
    if (web / "ios").exists():
        ios(web, icon, name == AUTO_APP, name == ZONDER_CAMERA_LOCATIE)
        print("ios aangepast")


if __name__ == "__main__":
    main(sys.argv[1])
