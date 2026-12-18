# Epilessia frontend

UI React 18 + Vite + TypeScript per il backend FastAPI (`epilessia-backend`, repo separato).
Classifica vettori di feature EEG come interictale / pre-ictale / ictale.

## Comandi

```bash
npm run dev      # http://localhost:5173, proxy /api -> http://localhost:8000
npm run build    # tsc --noEmit + vite build: e' anche il type-check, eseguilo prima di chiudere un lavoro
npm test         # vitest: solo funzioni pure (format.ts, router.ts)
```

Il backend serve `dist/` su :8000 dopo `npm run build`. Per provare la UI col backend vero serve il backend avviato
(`python -m uvicorn app.main:app --port 8000` nel repo backend).

## Struttura

- `src/state.tsx` — `AppProvider` (classe) + `AppComponent` (base dei componenti che leggono lo stato condiviso via `this.app`): dataset, impostazioni, job di training, risultato mostrato, azioni API.
  Tutto lo stato condiviso sta qui, cosi' il training continua quando si cambia pagina.
- `src/router.ts` — routing a **hash** (`#/train`, `#/results/12`), scelto perche' il backend serve `dist/` senza fallback SPA.
  `/?run=12` viene convertito in `#/results/12`. I link tra pagine sono veri `<a href>`.
- `src/pages/` — una pagina per obiettivo: Overview, Dataset, Train, Test, Results, History.
- `src/components/` — `ui.tsx` (Card, PageHead, LinkButton...), `Charts.tsx`, `Metrics.tsx`, `ResultView.tsx`.
- `src/api.ts` — client e tipi dell'API; `src/format.ts` — formattazione e stime (con test).

## Convenzioni

- Testi della UI in **inglese**; commenti nel codice in italiano.
- Colori solo tramite le variabili CSS in `styles.css` (palette validata in chiaro e scuro: `--s1` blu = pre-ictale,
  `--s2` arancio = ictale, `--neutral` = interictale). Niente colori hardcoded nei componenti.
- Le impostazioni sono in `localStorage` con prefisso `epilessia.` (`readStored`/`persist` in `AppProvider`): non rinominare le chiavi.
- Nuove pagine: aggiungi la voce in `PAGES` (`router.ts`), il file in `pages/` e il caso in `Shell` (`App.tsx`).
- Le risposte async legate al dataset vanno scartate se nel frattempo il dataset e' cambiato (vedi `datasetRef` in `state.tsx`).
- Accessibilita': link di navigazione con `aria-current`, controlli con label, grafici con `aria-label`.

## Git

Repo **privato** su GitHub `Ennio28/epilessia-frontend` (account personale, non quello aziendale).
L'identita' e' impostata **solo a livello di repo** (`Ennio28`, email noreply GitHub): non cambiare `user.email`
e non usare quella aziendale, che e' quella globale. Per `gh` usare l'host `github.com`.

Non committare `node_modules/`, `dist/`, `.env*`. I dati EEG possono essere sanitari: non vanno mai nel repo.

## Componenti

- Tutti i componenti sono **classi** (`Component` / `AppComponent`), niente function component né hook.
- Lo stato di un componente sta in `this.state` (tipizzato); gli input in `this.props`. Niente costanti o variabili di
  modulo che simulano uno stato: i valori derivati si calcolano in `render()`, i campi d'istanza (`private`) servono solo
  a timer/ref/flag dei cicli asincroni.
- Per leggere lo stato condiviso estendere `AppComponent` e usare `this.app` (le classi non possono usare `useContext`).
