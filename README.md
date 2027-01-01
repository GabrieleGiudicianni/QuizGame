# QuizGame

Quiz multiplayer per feste: lo schermo del PC (collegato alla TV) fa da palcoscenico e mostra domanda, opzioni, timer, stato dei giocatori e classifica; i telefoni collegati alla stessa rete Wi-Fi diventano pulsantiere con 4 grandi pulsanti colorati (con il testo di ogni risposta) per votare al volo.

Le domande sono **generate al momento dal server**: ogni partita è diversa, senza bisogno di internet e senza un archivio fisso di domande.

Pensato per una serata in compagnia (4+ giocatori, tutti contro tutti), pronto in pochi minuti.

## Come si gioca

1. Installa le dipendenze (una volta sola):

   ```bash
   npm install
   ```

2. Avvia il server:

   ```bash
   npm start
   ```

   Il terminale stampa l'indirizzo per lo schermo host e quelli per i telefoni.

3. Sul PC collegato alla TV apri:

   ```
   http://localhost:3000
   ```

   Vedrai il QR code e l'indirizzo da far inquadrare ai telefoni.

4. Ogni giocatore, dallo stesso Wi-Fi del PC, inquadra il QR (oppure apre `http://<ip-del-pc>:3000/play`) e inserisce un nickname.

5. Quando tutti sono entrati, l'host sceglie numero di domande (5, 10, 15, 20 o 30) e tempo per risposta (15, 20, 30 o 60 secondi), poi preme **Inizia la partita**.

Durante la domanda la TV mostra il testo e le 4 risposte; sul telefono compaiono solo i 4 pulsanti colorati con il testo di ciascuna risposta, il timer e l'avanzamento delle risposte. In basso sulla TV ogni giocatore ha il proprio omino: quando risponde fa un balzo (senza suoni). Dopo la scelta, la TV rivela la risposta corretta con i voti e i punti di ogni giocatore; sul telefono compare il risultato personale.

## Comandi dell'host

- **Inizia la partita**: parte dalla lobby (serve almeno un giocatore collegato).
- **Rivela ora**: chiude la domanda prima del timer.
- **Prossima domanda**: passa alla domanda successiva dopo la soluzione; sull'ultima porta al podio.
- **Nuova partita**: dal podio riporta tutti in lobby con i punteggi azzerati.
- Spazio/Invio funzionano come scorciatoia per il pulsante principale.

Durante la partita il server passa alla soluzione in automatico quando tutti i giocatori collegati hanno risposto oppure allo scadere del timer.

## Regole e punteggio

- Ogni domanda ha 4 risposte e un timer (15, 20, 30 o 60 secondi).
- Si scelgono 5, 10, 15, 20 o 30 domande per partita.
- Risposta corretta: **500 punti** + fino a **500 punti di bonus velocità** in base a quanto tempo resta.
- Risposta sbagliata o nessuna risposta: 0 punti.
- L'ordine delle domande e quello delle risposte vengono mescolati a ogni partita.
- La classifica ordina per punteggio; a parità vince chi è alfabeticamente prima.
- Se un telefono perde la connessione, al ritorno rientra con lo stesso nickname e punteggio.

## Domande sempre nuove

Il generatore (`src/generator.js`) crea le domande sul momento scegliendo famiglie diverse:

- **Storia**: date di grandi eventi, protagonisti, "quale evento è avvenuto nel..." (50 eventi e 21 personaggi)
- **Cinema**: registi, anni di uscita, attori protagonisti, "quale film ha diretto..." (42 film classici italiani e internazionali)
- **Musica**: cantanti/gruppi, anni di uscita, "quale canzone è di..." (40 grandi successi italiani e internazionali)
- **Sport**: vincitori dei Mondiali di calcio, città e anni delle Olimpiadi, imprese di campioni, curiosità (oltre 100 domande)
- **Scienza**: simboli chimici, numeri atomici, pianeti (ordine e grandezza), unità di misura SI, scienziati e scoperte, fatti di biologia/fisica (oltre 180 domande)
- **Letteratura**: autori di grandi opere, anni di pubblicazione, personaggi e romanzi (oltre 160 domande)
- **Attualità**: valute nel mondo, sedi di organizzazioni internazionali, costituzione e istituzioni italiane, tecnologia, ambiente, spazio (oltre 130 domande)
- **Logica**: successioni numeriche, equazioni, numeri primi e divisibilità
- **Geografia**: capitali di Paesi e capoluoghi di regione italiani (in entrambe le direzioni)
- **Cultura**: numeri romani
- **Geometria**: aree, perimetri, angoli dei triangoli

Ogni famiglia combina dati locali, parametri casuali e risposte plausibili; le domande sono in italiano e non richiedono connessione a internet. Le famiglie storiche, artistiche e di attualità hanno un numero finito di domande (circa un migliaio in tutto), mentre Logica e Geometria offrono milioni di combinazioni: quando una famiglia esaurisce le domande mai usate, il generatore attinge automaticamente alle altre.

### Nessuna domanda ripetuta

Il server salva in `data/history.json` l'identificativo di **tutte** le domande già generate (il file viene creato in automatico ed è ignorato da git). Prima di ogni partita il generatore scarta le domande già usate: una domanda non ricompare né nella stessa partita né nelle partite successive, anche dopo aver spento e riacceso il server. Se una famiglia finisce le combinazioni mai usate, il generatore passa alle altre famiglie; solo quando proprio tutte le combinazioni disponibili sono esaurite ricomincia a riutilizzare quelle più vecchie, comunque senza duplicati all'interno della stessa partita.

Per azzerare la memoria delle domande (per esempio dopo aver aggiunto nuove famiglie) basta cancellare `data/history.json`.

Per aggiungere nuovi tipi di domanda si modificano `src/generator-families.js` (famiglie base) o `src/trivia-families.js` (famiglie trivia); i dati di supporto sono in `src/generator-data.js` e `src/trivia-data.js`. Dopo la modifica riavvia il server.

## Requisiti e problemi di rete

- Node.js 20 o superiore.
- PC e telefoni devono essere sulla **stessa rete Wi-Fi**.
- Al primo avvio Windows può chiedere di autorizzare Node.js nel firewall: consenti l'accesso alle **reti private**, altrimenti i telefoni non raggiungono il PC.
- La pagina host mostra l'indirizzo principale e gli eventuali alternativi. Gli indirizzi vengono ricalcolati automaticamente ogni pochi secondi (e con il pulsante **Aggiorna indirizzi di rete**): passando da una Wi-Fi a un hotspot il QR si aggiorna da solo, senza riavviare il server. Le schede virtuali (VirtualBox, VMware, WSL, Docker, VPN) vengono ignorate e ha priorità l'interfaccia della rotta di default.
- Se i telefoni non caricano nulla, controlla che il firewall di Windows (o dell'antivirus) consenta `node.exe`/porta 3000 sia su reti **pubbliche** sia su reti **private**.
- Per usare un'altra porta: `PORT=3000` (PowerShell: `$env:PORT=3001; npm start`).

## Sviluppo e test

```bash
npm run dev   # riavvia il server a ogni modifica
npm test      # test unitari della logica di gioco (node --test)
```

Struttura del progetto:

```
server.js                    server HTTP + WebSocket, QR code, timer
src/game.js                  logica di gioco pura (fasi, punteggi, classifica)
src/generator.js             generatore di domande e memoria anti-ripetizione
src/generator-utils.js       helper comuni (estrazione, opzioni, anni, validazione)
src/generator-families.js    famiglie base (Logica, Geografia, Cultura, Geometria)
src/generator-data.js        dati di supporto per la geografia (capitali e regioni)
src/trivia-families.js       famiglie trivia (Storia, Cinema, Musica, Sport, Scienza, Letteratura, Attualità)
src/trivia-data.js           dati locali delle famiglie trivia (film, canzoni, opere, eventi, ...)
data/history.json            storico delle domande già usate (creato a runtime, ignorato da git)
public/host.*                schermo host / TV
public/play.*                interfaccia giocatore per smartphone
test/game.test.js            test della logica di gioco
test/generator.test.js       test del generatore di domande
```
