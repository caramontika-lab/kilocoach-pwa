# Kilocoach für iPhone (PWA)

Web-App-Fassung des heise/c't-Projekts **Kilocoach** (github.com/dgi-ct/kilocoach, MIT) für das iPhone.
Vorlage ist der Kotlin-Kern (`core-domain`) des Android-Projekts; Formeln, Grenzwerte und Regeln sind 1:1 nach JavaScript übertragen und mit Tests abgesichert (`test/domain.test.mjs`).

## Aufs iPhone bringen

1. Server starten (WindBOX): `cd ~/projects/kilocoach-pwa && python3 -m http.server 8099 --bind 0.0.0.0`
2. Auf dem iPhone in **Safari** öffnen: `http://10.0.0.18:8099` (nur im Heimnetz).
3. Teilen-Symbol → **Zum Home-Bildschirm** → „Kilocoach“ erscheint als App-Symbol.

Dauerhaft und überall erreichbar (HTTPS, offline-fähig durch Service Worker) ist die App auf einem
statischen Hoster, z. B. GitHub Pages: alle Dateien dieses Ordners hochladen, fertig. Es gibt kein Backend.

## Funktionen

- **Profil**: Größe, Geburtsjahr, Geschlecht, Startgewicht; Onboarding beim ersten Start.
- **Heute**: Tagesbilanz (Zufuhr − TDEE) mit Ring, Zufuhr/Verbrauch, Status (zählt ab 03:00), Wochenauswertung, Streak, „Seit Start“ (Soll/Ist/Differenz), Prognose, Hinweis auf Vortage ohne Einträge und fällige Wägung.
- **Erfassen**: Tag wählen (Starttag bis heute), Reiter **Manuell · Gerichte · Foto · Barcode · Getränke**.
  - Manuell: Name + kcal, Einträge bearbeiten/löschen (Rückgängig), „Noch einmal“-Kopie.
  - Gerichte: Favoriten und weitere Gerichte, anlegen/bearbeiten/löschen, Stern, Suche.
  - Foto: Bild verkleinern (1024 px, JPEG 80 %), KI-Schätzung über eine OpenAI-kompatible Chat-Completions-Adresse (Profil → KI: API-Key, Modell, API-Adresse; leer = OpenRouter, Standardmodell `google/gemma-4-31b-it:free`; für entrim z. B. `https://api.entrim.ai/v1/chat/completions` mit `deepseek-ai/DeepSeek-V4.1-Flash-1214`), Bestandteile gegen **BLS 4.0** auflösen, Portionen klein/mittel/groß, Bearbeiten (Gramm, kcal/100 g, sperren, hinzufügen per BLS-Suche, eigener Wert, zurücksetzen), „Zur Gerichteliste“.
  - Barcode: Nummer eingeben → **Open Food Facts**; im Chrome/Android zusätzlich Kamera-Scan (BarcodeDetector), Safari/iOS tippt die Nummer.
  - Suche: Name eingeben → Treffer aus der mitgelieferten Nährwertliste von **McDonald's Österreich** (mcdonalds.at, 184 Produkte, je Portion; `data/mcdonalds_at.json`, neu erzeugbar mit `scripts/scrape_mcdonalds_at.py`) und live aus **Open Food Facts** (Search-a-licious, je 100 g, mit Gramm-Eingabe). Einträge tragen die Quelle `WEB`.
  - Getränke: Karten mit Mengen-Chips und Tageszähler, Zurücksetzen, Rückgängig, 10-l-Deckel, Getränke verwalten (Favorit, kcal/l, Mengen).
- **Tagesscheck**: Bilanz, Mahlzeiten, Getränke, Aktivitäten je Tag; Status abgeleitet (OFFEN/ABGESCHLOSSEN/UNGÜLTIG).
- **Aktivitäten**: MET-basiert netto (MET − 1) · BMR/24 · Dauer; Arten anlegen/bearbeiten/löschen.
- **Apple Watch**: Aktivitätsenergie (kcal) je Tag von Hand eintragen oder per Knopf aus der Zwischenablage übernehmen (Kurzbefehl); auch per Link `#watch=412` bzw. `#watch=412&date=2026-12-24` (ohne Datum = heute). Wird wie eine Aktivität zum Verbrauch addiert – dafür den Basisfaktor auf 1,00 stellen. Kommt aus Apple Kurzbefehlen (Health → Aktivitätsenergie), die PWA selbst hat keinen HealthKit-Zugang.
- **Gewicht**: Trend (EWMA, α = 0,1/Tag), kg/Woche, Diagramm (1/2/4 Wochen, 3 Monate, alles), Prognose (Plan und Ist mit Bandbreite), Messungen anlegen/bearbeiten/löschen (Startmessung geschützt).
- **Profil/Einstellungen**: Profil ändern, Zielgewicht (Untergrenze BMI 18,5), Basisfaktor 1,00–1,60, Zieldefizit-Regler mit dynamischer Obergrenze (⌀ TDEE 14 Tage), 6-Monats-Schätzung, Portionsfaktoren, KI-Key/Modell, JSON-Backup exportieren/importieren, CSV-Export (ZIP mit 4 Dateien), alles löschen.

## Was gegenüber der Android-App fehlt

- Health-Connect-Schritte und Gemini Nano (auf dem iPhone nicht verfügbar bzw. ohne Mac/Apple-Konto nicht baubar).
- Abend-Push um 22:00 (Web-Push bräuchte einen Server; die App ist rein statisch).
- Das Foto wird immer an die eingestellte API-Adresse geschickt (kein On-Device-Modell); Standard ist OpenRouter, entrim funktioniert mit derselben Anfrage.

## Daten

Alles liegt im `localStorage` des Geräts (`kilocoach.v1`). Kein Konto, keine Cloud, kein Tracking.
Netzwerk nur für die KI-Schätzung (eingestellte API-Adresse, eigener Key) und die Barcode-Abfrage (Open Food Facts).

## Prüfen

```bash
npm test          # 15 Tests des Kerns (Formeln, Trend, Woche, Prognose, Prüfungen, Ranker)
python3 -m http.server 8099 --bind 0.0.0.0   # lokal ausprobieren
```

## Aufbau

```
index.html, manifest.webmanifest, sw.js
css/styles.css
js/domain.js   Formeln/Regeln (Port von core-domain)
js/store.js    Zustand, Tagesberechnung, Backup, CSV/ZIP
js/food.js     BLS-Katalog, Bild verkleinern, OpenRouter, Open Food Facts
js/app.js      Oberfläche und Ereignisse
data/bls_4_0.tsv   Bundeslebensmittelschlüssel 4.0 (Auszug Energie, CC BY 4.0)
icons/, test/
```
