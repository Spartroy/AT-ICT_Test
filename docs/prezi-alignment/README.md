# Theory guide rebuilt from the Prezi slides (chapters 1 to 6)

The Theory guide in Labs now follows the Prezi presentations: same order, same wording, with the spelling
mistakes fixed. Chapters 7 to 13 are untouched.

| Guide chapter | Prezi deck |
|---|---|
| 1 Computer Structure | Computer Structure (raw export, no cleaned copy exists) |
| 2 Input Devices | Input devices (cleaned) |
| 3 Output Devices | Output Devices (cleaned) |
| 4 Storage Devices | Storage Devices (cleaned) |
| 5 Databases | Database (cleaned) |
| 6 · Part 1 | Networks, "Introduction to Network" branch: slides 2 to 34, ending at the firewall |
| 6 · Part 2 | Networks, "Internet and its uses" branch: slides 35 to 86 |

The Networks deck opens with the branches "Introduction to Network" and "Internet and its uses". Part 1 is the
first branch, so it ends where that branch ends (what a network is, types, devices, ISP, routing, firewall).
Part 2 starts at "Types of nets". If you meant a different cut, it is a single section move.

## The previous version is kept

Nothing was deleted. The old content is in:

- `backend/data/archive/studyGuideDefault.before-prezi.json` (the whole guide as it was)
- `backend/data/archive/theoryBank.before-prezi.json`
- `client/public/guide/archive/demos.before-prezi.js` and `demos-extra.before-prezi.js` (the activities as they were)

To look at it again, copy the archived guide over `backend/data/studyGuideDefault.json` (and the demos over
`client/public/guide/demos.js`). Or open the archived JSON in any viewer; it has the same shape.

A guide that a teacher has already published from the editor overrides the shipped default. To see the new
version in the portal, use the editor's "reset to the original guide".

## What changed, chapter by chapter

Section numbers changed where the slides split or merge topics. Quiz questions keep their ids and were
re-pointed to the new section numbers. Block ids were kept where the block still exists, so activities keep
their ids.

**1 Computer Structure** follows slides 2 to 66: What is a computer, Hardware, Main components, CPU,
Output devices, Main memory, Secondary storage, Software (application, then compiler, linker, device driver,
utilities), Operating system, User interfaces (CLI, GUI, dialogue, gesture), Types of computers (desktop,
laptop, tablet, smartphone, phablet).

**2 Input Devices** follows the deck's branches: Pointing devices, Data-entry devices, Controllers, Cameras,
Scanner, Direct data entry (OCR, OMR, barcode, QR, RFID, magnetic stripe, chip and PIN, contactless), Sensors
(analogue data and the ADC), Other (microphone, touchscreen, light pen), Comparisons. The Sensors and
Comparisons sections are new: they were not in the old guide.

**3 Output Devices**: Monitors (CRT, LCD, LED), Printers in the slides' order (laser, inkjet, dot matrix, 3D,
graph plotter, each with its process), Presenting devices (projector, speaker), Actuators (motor, buzzer,
light bulb, heater, then digital data and the DAC).

**4 Storage Devices**: Main memory (RAM, ROM, BIOS, CMOS) comes first now, then Backing storage (backup, data
access and transfer speed), Magnetic, Optical, Solid state (SSD, memory cards, memory stick), Cloud. The
separate Backup section was merged into Backing storage because the slides teach it there.

**5 Databases**: Data types, Database terminology (field, record, file, primary key, using the slides' Students
table), Database types, Validation (the eight checks in the slides' order), Verification (visual check, double
data entry, proofreading).

**6 Networks**: Part 1 is What is a network, Types of networks (LAN, WLAN with Wi-Fi and Bluetooth, WAN with
satellites and 3G/4G), Network devices (NIC, MAC, hub, bridge, switch, packet, router, IP address, ISP,
routing steps and table), Firewall. Part 2 is Internet / intranet / extranet, Web pages and websites, Web
browsers, URLs and protocols, Email (new), Conferencing.

## Kept from the previous guide although the slides do not cover them

So that students do not lose exam material. Remove any you do not want.

- Graphics tablet (chapter 2, pointing devices)
- The Wi-Fi vs Bluetooth table with range, device count and 79 frequencies, and the Bluetooth frequency-hopping steps
- BIOS in chapter 1 (the slides only name it in chapter 4)
- The lookup validation check
- The browsing-device comparison (desktop, laptop, phone) in Web browsers
- The online-classes pros and cons in Conferencing
- The comparison meters and tables, the exam tips, the common mistakes and the quick checks

## Practical activities

The activities already used the slides' own sentences, including their typos. Their on-screen wording is now
the corrected wording used in the guide: compiler, linker, keyboard, 3D printer, speaker, hard disk drive,
CD, Wi-Fi, protocol, HTTP, FTP, web terms and browser. Titles and the "what to do" lines in the guide were
updated to match. The old activity code is in the archive folder above.

## Other data that moved with the guide

`backend/data/theoryBank.json` has the same questions; only each question's topic tag was recomputed so it
points at a section title that still exists (63 of 353 changed). The chapter flashcard decks are built from a
different source file and were not regenerated.
