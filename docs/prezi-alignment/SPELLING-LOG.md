# Spelling and wording corrections found in the Prezi slides

Chapters 1 to 6. Slide numbers are the slide's position in the exported PPTX
(the cleaned decks, except Computer Structure, which only exists as the original export).
Every entry below was checked against the slide image, not only the OCR text.

All of these are corrected in the guide (`backend/data/studyGuideDefault.json`) and, where the word
appears inside a practical activity, in `client/public/guide/demos.js`.

## Spelling

| Chapter | Deck · slide | Written on the slide | Corrected to |
|---|---|---|---|
| 1 Computer Structure | Computer Structure · 21 | permenently | permanently |
| 1 Computer Structure | Computer Structure · 37 | Freindly | Friendly |
| 1 Computer Structure | Computer Structure · 42 | distrcating | distracting |
| 1 Computer Structure | Computer Structure · 43 | intreract | interact |
| 1 Computer Structure | Computer Structure · 54 | precence | presence |
| 2 Input Devices | Input devices · 10, 11 | Luxary | Luxury |
| 2 Input Devices | Input devices · 23 | intutive | intuitive |
| 2 Input Devices | Input devices · 55 | Somtimes | Sometimes |
| 2 Input Devices | Input devices · 62 | Advertisment | Advertisement |
| 2 Input Devices | Input devices · 68 | occure | occur |
| 2 Input Devices | Input devices · 85 | Geenhouse | Greenhouse |
| 2 Input Devices | Input devices · 94 | Recorgnition | Recognition |
| 3 Output Devices | Output Devices · 5 | Headace, Eyestarin | Headache, Eyestrain |
| 3 Output Devices | Output Devices · 12, 20 | comparsion | comparison |
| 3 Output Devices | Output Devices · 13 | Iritation | Irritation |
| 3 Output Devices | Output Devices · 15 | Mechanims | Mechanisms |
| 3 Output Devices | Output Devices · 20 | Paprer | Paper |
| 3 Output Devices | Output Devices · 25 | binded | bound |
| 3 Output Devices | Output Devices · 31 | prostetics | prosthetics |
| 3 Output Devices | Output Devices · 32 | dangerious | dangerous |
| 3 Output Devices | Output Devices · 64 | analouge | analogue |
| 4 Storage Devices | Storage Devices · 33 | interferance | interference |
| 4 Storage Devices | Storage Devices · 34 | Blue-ray | Blu-ray |
| 4 Storage Devices | Storage Devices · 77 | accesed | accessed |
| 6 Networks | Networks · 12 | Effecient (twice) | Efficient |
| 6 Networks | Networks · 20 | Dosn't | Doesn't |
| 6 Networks | Networks · 27 | Routs | Routes |
| 6 Networks | Networks · 41 | differnt, parteners, cutomers | different, partners, customers |
| 6 Networks | Networks · 44 | Simalirities | Similarities |
| 6 Networks | Networks · 59 | retrived | retrieved |
| 6 Networks | Networks · 62 | webrowser, webserver | web browser, web server |
| 6 Networks | Networks · 64 | Insant, Reciving | Instant, Receiving |
| 6 Networks | Networks · 80 | lipsync | lip-sync |

The Database deck (chapter 5) had no spelling mistakes.

## Grammar smoothed while rewording

These are not spelling mistakes, but the sentence was reworded so it reads correctly.

| Deck · slide | On the slide | In the guide |
|---|---|---|
| Input devices · 80 | understanded | understood |
| Output Devices · 32 | breaches / break others's copyrights | breach other people's copyright |
| Storage Devices · 40 | Not all can non-readable for some CD drives | Some CD drives cannot read it |
| Database · 8 | If data is seem numeric | If the data seems numeric |
| Database · 15 | Can't found duplicated | Can't be duplicated |
| Database · 16 | They're Only 2 | There are only 2 |
| Database · 26 | an error message is showed | an error message shows |
| Computer Structure · 54 | Can be used if a power cut happen | Can be used in a power cut |
| Output Devices · 12 | Produce low noise (as written) | Produces low noise |

## Facts on the slides worth a second look

These were **not** silently changed to match another source. Each is shown here so you can decide.

1. **Output Devices · 66** says signals "should be converted to digital using a DAC". A DAC converts
   digital to analogue, so the guide says analogue (slide 64 says so too).
2. **Networks · 74** describes the domain type (.com, .org, .net, country code) as the "ID of specific
   computer on the internet". The guide describes it as the domain type (and the country code).
3. **Database · 34 to 37** lists proofreading as a third way to verify data. The slides are followed, but the
   guide adds an exam note that the two methods that compare data are the visual check and double data entry,
   and the old "which is NOT a verification method" quiz question now asks which method compares with the
   original source.
4. **Database · 3** writes the currency example with the symbol after the number (1500$) although the
   definition says "preceded by a currency symbol". The guide shows $1500 and €200.
5. **Input devices · 83 to 87** lists sensor uses on slides that do not name the sensor. They were matched to
   Temperature, Sound, pH, Pressure and Light in the order of the slides. Please check this mapping.
6. **Database · 26** is the presence check, but its text reads "data from list is chosen from and not left
   empty" (a mix of presence and lookup). The guide keeps the presence wording and keeps the lookup check as a
   separate row from the previous version.
7. **Storage Devices · 55 to 57** gives the SSD disadvantage as "Less durable". The guide keeps that wording.
8. **Networks · 55** says the WWW "is the only part of the internet which can be accessed; other is deep web".
   The guide adds "through a browser" to make that clear.
