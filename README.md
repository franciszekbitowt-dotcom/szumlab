# SzumLab

**Studio dźwięków otoczenia i głębokiego skupienia działające w całości w przeglądarce — zero plików MP3, zero zależności, zero backendu.**

Wszystkie pejzaże dźwiękowe generowane są na żywo w oparciu o **Web Audio API** (synteza szumu różowego i brązowego, modulowane filtry LFO, stochastyczne krople deszczu, trzask kominka, odległe grzmoty, rytm nocnego pociągu i ciepły harmoniczny pad oraz gong tybetański).

---

## Funkcje

- **8 niezależnych kanałów audio** generowanych proceduralnie na żywo:
  - Deszcz *(filtered pink noise + stochastic rain drops)*
  - Ocean *(dual-LFO wave swells)*
  - Kominek *(warm brown rumble + crackle bursts)*
  - Wiatr w lesie *(stereo-drifting resonant bandpass noise)*
  - Brązowy szum *(deep focus blanket)*
  - Pociąg nocą *(rhythmic rail envelope)*
  - Ciepły pad *(detuned Fmaj9 breathing drone)*
  - Grzmot w oddali *(rare soft low-frequency storm swells)*
- **Mikser stereo** — regulacja głośności, panoramy L/R, szybkie wyciszenie oraz solo (`Alt + klik` lub przycisk `S`).
- **Gotowe i własne presety** — 6 wbudowanych scen (*Burza nad jeziorem*, *Nocny ekspres*, *Czytelnia przy kominku*, *Głębokie skupienie*, *Poranek w lesie*, *Cichy sen*) plus zapisywanie własnych miksów w `localStorage`.
- **Udostępnianie miksu linkiem** — cały stan miksera kodowany jest w hashu URL (`#mix=...`), więc możesz wysłać swój pejzaż znajomym jednym kliknięciem.
- **Timer skupienia (Pomodoro)** — konfigurowalne sesje *Skupienie*, *Krótka przerwa* i *Długa przerwa*, gong na zmianę fazy, odporne na opóźnienia karty liczenie czasu oraz opcjonalny wygaszacz snu (*fade-out*).
- **Wizualizator na żywo (Canvas)** — spokojne, reagujące na rzeczywiste widmo audio fale i drobinki; respektuje `prefers-reduced-motion`.
- **Statystyki skupienia** — wykres ostatnich 7 dni, seria dni (streak), łączny czas oraz eksport/import kopii zapasowej w JSON.
- **Tryb Zen, dwa motywy (*Noc* / *Świt*) oraz PL / EN** — pełna obsługa klawiatury i dostępności (ARIA).

## Skróty klawiszowe

| Klawisz | Działanie |
| --- | --- |
| `Space` | Odtwarzaj / wstrzymaj dźwięk |
| `M` | Wycisz / przywróć dźwięk główny |
| `1` – `8` | Włącz / wyłącz kanał 1–8 |
| `T` | Start / pauza timera skupienia |
| `F` | Przełącz tryb Zen |
| `R` | Zresetuj miks do wybranego presetu |

## Uruchomienie lokalnie

Ponieważ aplikacja używa natywnych modułów ES (`<script type="module">`), uruchom ją przez dowolny lekki serwer statyczny:

```bash
# Python 3
python -m http.server 8000

# lub Node.js (npx)
npx serve .
```

Następnie otwórz `http://localhost:8000`.

## Hosting na GitHub Pages

1. Wejdź w **Settings → Pages** w repozytorium.
2. W sekcji **Build and deployment** wybierz **Deploy from a branch**, gałąź `main`, katalog `/ (root)`.
3. Zapisz — plik `.nojekyll` jest już w repozytorium, więc aplikacja wystartuje bez dodatkowej konfiguracji.

## Struktura projektu

```text
szumlab/
├── index.html               # Struktura aplikacji (PL/EN, ARIA)
├── styles.css               # Motywy Noc / Świt, responsywny layout
├── src/
│   ├── app.js               # Kontroler UI, skróty, persistence, toast
│   ├── data/
│   │   └── channels.js      # Definicje 8 kanałów i 6 presetów
│   ├── core/
│   │   ├── codec.js         # Kodowanie/dekodowanie miksu w URL (#mix=...)
│   │   ├── timer.js         # Maszyna stanów timera Pomodoro
│   │   ├── stats.js         # Agregacja sesji, streak, eksport/import JSON
│   │   └── i18n.js          # Tłumaczenia PL / EN
│   ├── audio/
│   │   └── engine.js        # Proceduralny silnik Web Audio API + gong
│   └── ui/
│       ├── icons.js         # Minimalne ikony SVG inline
│       └── visualizer.js    # Reaktywny wizualizator Canvas 2D
└── tests/
    ├── codec.test.js
    ├── timer.test.js
    └── stats.test.js
```

## Testy

Wymaga Node.js >= 20 (zero zewnętrznych pakietów — wbudowany `node:test`):

```bash
npm run check
npm test
```

## English Summary

**SzumLab** is a zero-dependency ambient soundscape mixer and deep-focus Pomodoro studio built purely with native ES modules, Canvas 2D, and the Web Audio API. Every sound is synthesized in real time with no audio files to download, supports stereo panning, URL-hash preset sharing, local focus analytics, dark/light themes, Zen mode, and a built-in PL/EN language switch.

## Licencja

[MIT](LICENSE)
