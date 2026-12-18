# Epilessia — frontend

Interfaccia web per il rilevamento (*detection*) e la previsione (*prediction*) di crisi epilettiche da feature EEG.
Porting in React del progetto MATLAB [Detection-and-prediction-of-epilepsy](https://github.com/Ennio28/Detection-and-prediction-of-epilepsy).
Il calcolo (addestramento e test delle reti) avviene nel repo **epilessia-backend** (FastAPI + PyTorch).

> Strumento didattico/di ricerca: non e' un dispositivo medico.

## Pagine

| Pagina | Cosa si fa |
|---|---|
| Overview | Prossimo passo consigliato, stato del lavoro, ultima esecuzione |
| Dataset | Scegliere una registrazione o caricare un `.mat`; distribuzione delle classi |
| Train | Opzioni di training e addestramento delle 5 reti, con avanzamento e curva di loss |
| Test | Valutare le reti salvate (Point/Group), anche tutte insieme, e confrontarle |
| Results | Sensibilita', specificita', AUC, matrice di confusione e timeline di una esecuzione |
| History | Tutte le esecuzioni salvate, con filtri; ogni risultato ha un link (`#/results/12`) |

## Avvio

Serve Node 18+ e il backend in esecuzione su `http://localhost:8000`.

```bash
npm install
npm run dev        # http://localhost:5173 (le chiamate /api sono inoltrate al backend)
```

Per servire la UI direttamente dal backend:

```bash
npm run build      # genera dist/, che il backend serve su http://localhost:8000
```

## Sviluppo

```bash
npm test           # vitest (formattazione e routing)
npm run build      # include il type-check (tsc --noEmit)
```

Il routing usa l'hash dell'URL (`#/train`, `#/results/12`) perche' il backend serve `dist/` senza fallback per le SPA.
I vecchi link `/?run=12` vengono convertiti automaticamente.

## Dati

I dataset (`.mat` con `FeatVectSel` N×29 e `Trg` N×1) non fanno parte di questo repo: stanno nel backend o si
caricano dalla pagina **Dataset**. Il dataset *Synthetic demo* e' sempre disponibile e non richiede file.
