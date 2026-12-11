# NovaStar: profili, fonti e limiti del modello

Revisione del codice: 12 novembre 2026.

L'integrazione è destinata alla progettazione offline. Il catalogo dei controller
ha una sola fonte, `src/data/ledwall-library.csv`; il catalogo receiving è in
`src/data/novastarReceivingCards.ts`. Ogni receiving riporta URL e revisione della
fonte. Le voci restano modificabili attraverso la libreria del progetto.

## Controller e sending card

Il catalogo comprende 18 profili: MCTRL4K, MCTRL660 PRO, MCTRL300, VX400,
VX600, VX1000, VX400 Pro, VX600 Pro, VX1000 Pro, VX2000 Pro, MX20, MX30,
MX40 Pro, KU20, Taurus TB8, Taurus TB60, MSD300 e MSD600.

Sono stati aggiornati in questa revisione:

| Modello | Comportamento implementato | Fonte |
| --- | --- | --- |
| VX1000 | Profilo 8 bit, senza HDR; supporto 3D | [Manuale V1.3.1](https://oss.novastar.tech/uploads/2023/11/VX1000-All-in-One-Controller-User-Manual-V1.3.1.pdf) |
| MCTRL660 PRO | Budget high-bit di 325.000 px/porta a 60 Hz e altezza massima 3840 px | [Specifiche V1.4.2](https://oss.novastar.tech/uploads/2025/12/MCTRL660-PRO-Independent-Controller-Specifications-V1.4.2.pdf) |
| MX30 | 8/10 bit, limiti di uscita 16384×16384; trasporto dipendente dalla receiving | [Specifiche V1.5.1](https://en-website001.oss-accelerate.aliyuncs.com/Specification/MX30%20LED%20Display%20Controller%20Specifications-V1.5.1.pdf) |
| MX40 Pro | 8/10/12 bit; profilo con 20 porte fisiche; incompatibilità 3D/low latency | [Specifiche V1.5.1](https://en-website001.oss-accelerate.aliyuncs.com/Specification/MX40%20Pro%20LED%20Display%20Controller%20Specifications-V1.5.1.pdf) |
| MX20 | 6 porte, 8/10 bit, 3,9 milioni di pixel nominali | [Specifiche V1.5.1](https://en-website001.oss-accelerate.aliyuncs.com/Specification/MX20%20LED%20Display%20Controller%20Specifications-V1.5.1.pdf) |
| KU20 | 6 porte, uscita standard 8 bit; high-bit personalizzato non abilitato | [Specifiche V1.5.1](https://en-website001.oss-accelerate.aliyuncs.com/Specification/KU20%20LED%20DIsplay%20Controller%20Specifications-V1.5.1.pdf) |
| MSD300 | 2 porte, 1,3 milioni di pixel; pianificazione 8 bit a 50/60 Hz | [Specifiche V2.4.2](https://oss.novastar.tech/uploads/2024/12/MSD300-Sending-Card-Specifications-V2.4.2.pdf) |
| MSD600 | 4 porte; pianificazione 8 bit a 50/60 Hz | [Specifiche V2.4.1](https://oss.novastar.tech/uploads/2024/12/MSD600-Sending-Card-Specifications-V2.4.1.pdf) |

Gli altri profili mantengono i parametri della libreria precedente e i relativi
URL. Il catalogo non rappresenta l'intera gamma NovaStar. MSD600 accetta anche
ingressi 10/12 bit, ma il nuovo profilo ne limita la pianificazione a 8 bit finché
non viene specificato un budget per porta verificato. Le condizioni degli ingressi
(risoluzione, campionamento colore e firmware) richiedono il controllo del manuale.

## Receiving card

| Modello | Revisione della fonte | Riferimenti implementati |
| --- | --- | --- |
| A5s Plus | [V1.4.1](https://oss.novastar.tech/uploads/2025/05/A5s-Plus-Receiving-Card-Specifications-V1.4.1.pdf) | PWM/common, 8/10/12 bit |
| A7s Plus | [V1.2.5](https://oss.novastar.tech/uploads/2025/05/A7s-Plus-Receiving-Card-Specifications-V1.2.5.pdf) | PWM/common, riferimento 8 bit |
| A8s-N | [V1.4.2](https://oss.novastar.tech/uploads/2025/05/A8s-N-Receiving-Card-Specifications-V1.4.2.pdf) | PWM/common, 8/10/12 bit; eccezione COEX a 10 bit |
| A8s | [V2.1.1, documento NovaStar archiviato da distributore](https://visualeds.com/wp-content/uploads/2021/10/A8s-Receiving-Card-Specifications-V2.1.1.pdf) | Riferimento PWM a 8 bit |
| A8s Pro | [V1.1.2](https://oss.novastar.tech/uploads/2024/01/A8s-Pro-Receiving-Card-Specifications-V1.1.2.pdf) | Riferimento dimensionale a 8 bit; trasporto COEX ottimizzato verificato nei manuali MX |
| A10s Plus-N | [V1.1.5](https://oss.novastar.tech/uploads/2025/05/A10s-Plus-N-Receiving-Card-Specifications-V1.1.5.pdf) | PWM, 8/10/12 bit; compatibilità MX non assunta |
| A10s Pro | [V2.0.0](https://en-website001.oss-us-east-1.aliyuncs.com/Specification/A10s%20Pro%20Receiving%20Card%20Specifications-V2.0.0.pdf) | PWM, 8/10/12 bit; 512×384 a 12 bit; eccezione COEX a 10 bit |
| MRV412-N | [V1.0.3](https://oss.novastar.tech/uploads/2025/05/MRV412-N-Receiving-Card-Specifications-V1.0.3.pdf) | PWM/common, riferimento 8 bit |
| MRV416-N | [V1.0.3](https://oss.novastar.tech/uploads/2025/05/MRV416-N-Receiving-Card-Specifications-V1.0.3.pdf) | PWM/common, riferimento 8 bit |
| MRV532 | [V1.1.1](https://oss.novastar.tech/uploads/2024/10/MRV532-Receiving-Card-Specifications-V1.1.1-1.pdf) | PWM/common, 8/10/12 bit; compatibilità con questi MX non assunta |

Il riconoscimento usa nomi e alias esatti, ignorando marca, maiuscole, spazi e
trattini. `A5S+` viene riconosciuta; A8s, A8s-N e A8s Pro rimangono modelli distinti.
Le varianti sconosciute producono un avviso e non ottengono il budget ottimizzato.

## Calcoli e ipotesi esplicite

- COEX 1G usa il budget di linea `950.000.000 / bit-per-pixel / Hz`.
  Il trasporto usa 24 bit a 8 bit, 32 bit a 10 bit con A10s Pro/A8s Pro e 48 bit
  per il profilo high-bit ordinario. Una catena mista usa il budget ordinario.
  L'arrotondamento della capacità disponibile è sempre per difetto.
- Per le receiving i limiti dimensionali sono quelli documentati a 60 Hz.
  A frame rate inferiori non si aumenta la risoluzione ammessa; oltre 60 Hz
  compare un avviso, senza inventare limiti di IC, scan o firmware.
- Se il driver non è specificato, si usa il riferimento common quando esiste.
  Altrimenti si usa il riferimento PWM, senza avvisi sul driver non specificato.
  Impostare **Driver IC** dalla specifica
  reale del cabinet; non dedurlo soltanto dalla receiving card.
- Si assume una receiving per cabinet. Il limite di catena COEX è 512; cabinet
  con più receiving richiedono una modellazione distinta prima del progetto.
- La riserva COEX per aree sotto 128 px è applicata a ogni cabinet come
  rettangolo di carico. È una stima conservativa: VMP può raggruppare aree in modo
  differente. I pixel vuoti delle forme irregolari non diventano automaticamente
  un rettangolo pieno nel modello COEX.
- MSD/MCTRL/VX mantengono il calcolo conservativo sul rettangolo di carico delle
  porte. Il margine di sicurezza è applicato una volta; il 3D dimezza il budget.
- I totali MX dipendono da frame rate e profondità. La capacità nominale non
  viene aumentata automaticamente a frame rate bassi, anche quando una diversa
  modalità del dispositivo potrebbe permetterlo. La modalità ottica MX40 da
  40 porte e le schede di uscita modulari 5G/10G non sono modellate.

Fonte per tabelle totali e lunghezza delle catene:
[NovaStar COEX Loading Capacity Instructions](https://coex.novastar.wiki/en/Intro%26Info/Loading-Capacity-Instructions).

L'importazione `.rcfg`/`.rcfgx` legge XML, anche UTF-16, e cerca il file NovaStar
negli archivi ZIP. Non converte i formati binari proprietari, non genera NCP e non
invia configurazioni all'hardware. Misure fisiche, peso e consumi restano dati
da verificare separatamente.
