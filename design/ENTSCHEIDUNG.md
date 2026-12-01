# Entscheidungsvorlage: Optik der Contract-Review-App

Stand: 2026-12-01 · Aufgabe: nur Optik (Design), kein Eingriff in die Kern-App
(`index.html`, `styles.css`, `app.js` sind unverändert).

Vorgaben: zwei Spalten nebeneinander (links Vertrags-PDF, rechts Chat), Farbwelt
Marineblau und Orange, sauber, professionell, gut lesbar.

## Die drei Entwürfe

Jede Datei zeigt vier Zustände zum Umschalten: **Normal**, **Empty** (noch kein
Vertrag hochgeladen), **Error** (Anfrage fehlgeschlagen) und **Mobile 430 px**
(Bildschirmbreite eines Smartphones; beide Bereiche bleiben sichtbar, untereinander).

| Datei | Idee in einem Satz |
|-------|--------------------|
| `entwuerfe/v1-variante-a.html` | Klar und ausgewogen: marineblaue Kopfleiste, zwei gleich breite weiße Karten, Orange nur für „Senden“ und Zitate. |
| `entwuerfe/v1-variante-b.html` | Dokument im Fokus: breitere Vertragsspalte auf grauer Arbeitsfläche, Chat als dunkelblaue Spalte mit orangen Nutzer-Nachrichten. |
| `entwuerfe/v1-variante-c.html` | Ruhig und redaktionell: warmes Weiß ohne Kästen, Antworten als Fließtext mit orangem Randstrich, Zitate wie Aktenauszüge. |

Zum Ansehen die Dateien einfach im Browser öffnen (keine Installation nötig).

## Vergleich

| Kriterium | A – Klar & ausgewogen | B – Dokument im Fokus | C – Ruhig & redaktionell |
|-----------|-----------------------|-----------------------|--------------------------|
| Marineblau/Orange deutlich erkennbar | Ja, ausgewogen | Ja, am stärksten (große dunkelblaue Fläche) | Dezent (Orange nur als Akzent) |
| Professioneller Eindruck | Hoch, vertraut (wie gängige Business-Software) | Hoch, markanter | Hoch, eher „Kanzlei“ |
| Lesbarkeit langer Antworten | Sehr gut (dunkle Schrift auf hellem Grund) | Gut (helle Schrift auf Dunkelblau; bei langem Lesen anstrengender) | Sehr gut (große Schrift, viel Weißraum) |
| Vertrag im Mittelpunkt | Gleichwertig mit Chat | Ja (ca. 57 % Breite) | Gleichwertig, ruhig |
| Ruhige Oberfläche | Ruhig | Kontrastreich, lebhafter | Am ruhigsten |
| Unterscheidung der beiden Bereiche | Gut (zwei Karten) | Sehr gut (hell gegen dunkel) | Subtiler (nur eine Linie) |
| Aufwand bei späterer Umsetzung | Gering (nur Farben/Abstände in `styles.css`) | Gering (nur `styles.css`) | Gering bis mittel (zusätzlich Schriftwechsel, Wegfall der Sprechblasen) |
| Kontrast mindestens 4,5 zu 1 | Ja, alle Paare geprüft | Ja, alle Paare geprüft | Ja, alle Paare geprüft |
| Berührungsflächen mindestens 44 px | Ja | Ja | Ja |

Geprüft wurde jedes Text-/Hintergrund-Paar rechnerisch (niedrigster Wert 5,0 zu 1).
Deaktivierte Eingabefelder sind laut Barrierefreiheits-Regeln von der Kontrastpflicht
ausgenommen. Bewegung ist nur für kurze Farbübergänge eingesetzt und wird bei
`prefers-reduced-motion` (Systemeinstellung „Bewegung reduzieren“) abgeschaltet.

## Empfehlung: Variante A

Begründung:

1. **Passt zu Ihrer Vorgabe „clean, professional, easy to read“ am direktesten.**
   Dunkle Schrift auf hellem Grund ist für längere Vertragsantworten am angenehmsten.
2. **Orange hat eine klare Aufgabe** (Senden, Zitat-Markierung) und wird dadurch nicht
   zur Reizflut.
3. **Geringster Umsetzungsaufwand und -risiko:** Aufbau und Struktur entsprechen der
   heutigen App; die Umsetzung wäre fast nur ein Austausch von Farben und Abständen.

Wenn Ihnen der Vertrag wichtiger ist als der Chat, ist **B** die stärkere Alternative.
**C** passt, wenn die App eher für Juristinnen und Juristen als für ein breites
Publikum gedacht ist.

## Offene Fragen (je Variante am Ende der jeweiligen HTML-Datei)

Entscheidend sind drei, die für die Umsetzung gelten, egal welche Variante gewählt wird:

1. **Vertragsstelle im Dokument hervorheben**, wenn die Antwort sie zitiert?
   Option 1: ja, immer sichtbar; Option 2: nein, nur Text im Chat.
   *(Hinweis: Das wäre eine Funktion mit Code, nicht nur Optik – die Mockups zeigen sie
   nur zur Veranschaulichung. Die PDF-Vorschau ist heute der Browser-Viewer, in dem sich
   Stellen nicht markieren lassen.)*
2. **Mobile Ansicht:** beide Bereiche untereinander (wie gezeigt) oder per Umschalter
   „Vertrag | Chat“ je einen Bereich groß?
3. **Dunkles Chat-Panel (B)** oder helles (A/C)?

## Nächster Schritt

Sie wählen eine Variante (und beantworten die Fragen). Erst danach wird die gewählte
Variante 1:1 in `styles.css` übernommen. Bis dahin ist die Kern-App unverändert.
