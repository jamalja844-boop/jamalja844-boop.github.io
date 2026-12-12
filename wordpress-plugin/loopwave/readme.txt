=== Loopwave ===
Requires at least: 5.8
Requires PHP: 7.4
Stable tag: 1.1.0
License: GPL-2.0-or-later

Loopwave-website voor 24/7 livestreams, gekoppeld aan je eigen Loopwave-server.

== Installatie ==
1. Zet eerst de Loopwave-server op (zie server/README.md). WordPress-hosting kan zelf niet 24/7 streamen.
2. Plugins → Nieuwe plugin → Plugin uploaden → kies loopwave.zip → Nu installeren → Activeren.
3. De pagina's "Loopwave" en "Loopwave Dashboard" worden automatisch aangemaakt.
4. Instellingen → Loopwave → vul het adres van je server in, bijvoorbeeld https://stream.jouwdomein.nl.

== Shortcodes ==
[loopwave] – de website, schermvullend zonder het menu en de stijl van je thema
[loopwave_dashboard] – stuurt bezoekers door naar het dashboard op je server

== Changelog ==
= 1.1.0 =
* Het dashboard draait nu echt op je Loopwave-server; de demo is verwijderd.
* Nieuwe instelling "Adres van je Loopwave-server". De Google Client ID stel je nu in op de server.
