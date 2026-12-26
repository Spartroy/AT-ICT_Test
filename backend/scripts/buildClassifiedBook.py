"""Builds backend/data/classifiedBook.json: every question of the printed Classified, in its own wording.

    python backend/scripts/buildClassifiedBook.py "<path to Classfied.pdf>"      (needs: pip install pymupdf)

The book is a generated PDF with a fixed look: a red circle starts a question, dotted rows are answer lines,
red-headed grids are tables, red chips are word banks and red pills give the marks.
"""
import json, os, re, sys
from collections import Counter
import pymupdf

BOLD, WHITE, CRIMSON = 0x111111, 0xFFFFFF, 13243198
GAP = re.compile(r'…{2,}|\.{4,}')  # a dotted blank inside a sentence
TYPED_MARKS = re.compile(r'(?<=[.…])\s*(\d+) marks?\s*$')  # some marks are typed after the dots
CHAPTER_MARK = 'C H A P T E R'


def near(a, b, tol=0.04):
    return a is not None and all(abs(x - y) < tol for x, y in zip(a, b))


def page_elements(page, offset):
    """Everything on one page as (y, x, kind, value), in book-wide coordinates."""
    drawings = page.get_drawings()
    dots, borders = Counter(), []
    for d in drawings:
        r, fill = d['rect'], d.get('fill')
        if r.width < 2 and r.height < 2 and near(fill, (0.77, 0.77, 0.78)):
            dots[round(r.y0)] += 1
        elif r.width > 30 and r.height < 1.5 and near(fill, (0.81, 0.81, 0.83), 0.02):
            borders.append((round(r.y0), round(r.x0), round(r.x1)))
    # Tables: border segments stacked less than a tall row apart
    tables = []
    for y, x0, x1 in sorted(borders):
        t = tables[-1] if tables and y - tables[-1]['ys'][-1] < 90 else None
        if not t:
            t = {'ys': [], 'xs': set()}
            tables.append(t)
        if not t['ys'] or y - t['ys'][-1] > 3:
            t['ys'].append(y)
        t['xs'].update((x0, x1))
    spans = [s for b in page.get_text('dict')['blocks'] if b['type'] == 0 for l in b['lines'] for s in l['spans'] if s['text'].strip() or s['text']]
    out, used = [], set()
    for t in [t for t in tables if len(t['ys']) > 1]:
        xs = []
        for x in sorted(t['xs']):
            if not xs or x - xs[-1] > 6:
                xs.append(x)
        rows = []
        for top, bottom in zip(t['ys'], t['ys'][1:]):
            cells = []
            for left, right in zip(xs, xs[1:]):
                inside = []
                for i, s in enumerate(spans):
                    cx, cy = (s['bbox'][0] + s['bbox'][2]) / 2, (s['bbox'][1] + s['bbox'][3]) / 2
                    if left - 2 <= cx < right and top <= cy < bottom and round(s['size'], 1) != 8.5:
                        inside.append((round(cy / 4), s['bbox'][0], s['text']))
                        used.add(i)
                cell = re.sub(r'\s+', ' ', ' '.join(x[2] for x in sorted(inside))).strip()
                if '✓' in cell:  # a tick column: "Desktop (✓)"
                    cell = (re.sub(r'\s+', ' ', re.sub(r'[✓()]', ' ', cell)).strip() + ' (✓)').strip()
                cells.append(cell)
            rows.append(cells)
        out.append((offset + t['ys'][0], xs[0], 'table', rows))
    ranges = [(t['ys'][0] - 1, t['ys'][-1] + 1) for t in tables if len(t['ys']) > 1]
    for y, n in dots.items():
        if n > 120 and not any(a <= y <= b for a, b in ranges):
            out.append((offset + y, 82, 'line', 1))
    lines = []
    for i, s in enumerate(spans):
        x, y = s['bbox'][0], s['bbox'][1]
        size, colour, text = round(s['size'], 1), s['color'], s['text']
        if i in used or y > 800 or (size == 8 and colour == 0):
            continue
        if colour == WHITE and size == 11 and x < 70 and text.strip().isdigit():
            out.append((offset + y - 6, x, 'q', int(text.strip())))
        elif size == 8.5 and colour == WHITE:
            m = re.match(r'\s*(\d+)\s*marks?', text)
            if m and int(m.group(1)):
                out.append((offset + y, x, 'marks', int(m.group(1))))
        elif size == 8 and colour == CRIMSON:
            out.append((offset + y, x, 'bankhead', None))
        elif size == 10 and text.strip():
            out.append((offset + y, x, 'chip', text.strip()))
        elif size == 10.5 and colour == CRIMSON and text.strip().isdigit():
            out.append((offset + y, x, 'num', text.strip()))
        elif size in (11.0, 10.5):
            lines.append((y, x, text, colour == BOLD))
    # pieces within a few points of each other are one printed line (dots sit a little off the words beside them)
    rows = []
    for piece in sorted(lines):
        if rows and piece[0] - rows[-1][0][0] <= 5:
            rows[-1].append(piece)
        else:
            rows.append([piece])
    for parts in rows:
        parts.sort(key=lambda p: p[1])
        out.append((offset + parts[0][0], parts[0][1], 'text', [[p[2], p[3]] for p in parts]))
    return out


def merge(runs):
    out = []
    for text, bold in runs:
        if out and (out[-1][1] == bold or not text.strip()):
            out[-1][0] += text
        else:
            out.append([text, bold])
    return [[re.sub(r'\s+', ' ', t), b] for t, b in out]


def shape(number, elements, page):
    """One question's elements as the blocks the site draws."""
    blocks, last_y = [], -99
    # A marks pill printed beside a line of text belongs after it, whichever sits a point higher
    texts = [e[0] for e in elements if e[2] == 'text']
    placed = []
    for y, x, kind, value in elements:
        if kind == 'marks':
            y = max([t for t in texts if abs(t - y) <= 9], default=y - 0.5) + 0.5
        elif kind == 'text' and len(value) == 1 and re.fullmatch(r'\s*\d\s*', value[0][0]):
            kind, value = 'num', value[0][0].strip()
        placed.append((y, x, kind, value))
    for y, x, kind, value in sorted(placed, key=lambda e: (e[0], e[1])):
        prev = blocks[-1] if blocks else None
        if kind == 'text':
            fresh = re.match(r'^\s*\(([a-z]|[ivx]+)\)', value[0][0]) or y - last_y > 20.5
            if prev and prev['t'] == 'p' and not fresh:
                prev['runs'] = merge(prev['runs'] + [[' ', prev['runs'][-1][1]]] + value)
            else:
                blocks.append({'t': 'p', 'runs': merge(value)})
            last_y = y
        elif kind == 'line':
            if prev and prev['t'] == 'a':
                prev['rows'] += 1
            else:
                blocks.append({'t': 'a', 'rows': 1})
        elif kind == 'num':
            blocks.append({'t': 'a', 'rows': 0, 'label': value})
        elif kind == 'marks':
            blocks.append({'t': 'm', 'n': value})
        elif kind == 'bankhead':
            if not (prev and prev['t'] == 'bank'):
                blocks.append({'t': 'bank', 'words': []})
        elif kind == 'chip':
            if prev and prev['t'] == 'bank':
                prev['words'].append(value)
        elif kind == 'table':
            blocks.append({'t': 'table', 'head': value[0], 'rows': value[1:]})

    def text_of(block):
        return ''.join(r[0] for r in block['runs'])

    split = []
    for b in blocks:
        m = b['t'] == 'p' and TYPED_MARKS.search(text_of(b))
        if m:
            b['runs'][-1][0] = TYPED_MARKS.sub('', b['runs'][-1][0])
            split += [b, {'t': 'm', 'n': int(m.group(1))}]
        else:
            split.append(b)
    blocks = split

    # A dotted rule that only separates one part from the next is not somewhere to write
    clean, answered = [], True
    for i, b in enumerate(blocks):
        nxt = blocks[i + 1] if i + 1 < len(blocks) else None
        if b['t'] == 'a' and not b.get('label'):
            last = clean[-1] if clean else None
            after_bank = last and last['t'] == 'bank' and nxt and nxt['t'] == 'p'
            spare = answered and last and last['t'] == 'm'
            if after_bank or spare:
                continue
            answered = True
        elif b['t'] == 'a':
            b['rows'] = max(1, b['rows'])
            answered = True
        elif b['t'] == 'p':
            answered = False
        elif b['t'] == 'table':
            answered = True
        clean.append(b)
    # A part with marks always gets somewhere to write, even where the page ran out of lines
    out, waiting, marked = [], False, False
    for b in clean:
        if b['t'] == 'p' and waiting and marked:
            out.append({'t': 'a', 'rows': 1})
            waiting = marked = False
        if b['t'] == 'p':
            waiting = not GAP.search(text_of(b))  # a blank in the sentence is its own space to write
        elif b['t'] in ('a', 'table', 'bank'):
            waiting = marked = False
        elif b['t'] == 'm' and waiting:
            marked = True
        out.append(b)
    if (waiting and marked) or not any(b['t'] in ('a', 'table', 'bank') or (b['t'] == 'p' and GAP.search(text_of(b))) for b in out):
        # under the pill when it belongs to the text above it, otherwise between the last lines and the total
        at = len(out) - 1 if out and out[-1]['t'] == 'm' and not (waiting and marked) else len(out)
        out.insert(at, {'t': 'a', 'rows': 1 if waiting and marked else 2})
    # the single rule printed under a sentence with blanks only repeats them: the blanks are where it is written
    final = []
    for b in out:
        before = next((x for x in reversed(final) if x['t'] != 'm'), None)
        if b['t'] == 'a' and b['rows'] == 1 and not b.get('label') and before and before['t'] == 'p' and GAP.search(text_of(before)):
            continue
        final.append(b)
    out = final
    return {'n': number, 'page': page, 'marks': sum(b['n'] for b in out if b['t'] == 'm'), 'blocks': out}


# The third row of these word banks prints like a sentence: its two words belong in the bank
BANK_ROWS = {('2', 4): ['a touch screen', 'a PIN pad'], ('4', 5): ['ROM', 'a solid state drive'],
             ('9', 7): ['a measuring program', 'a DTP package'], ('10', 1): ['serial', 'DTP']}


def tidy(key, q):
    """Takes out spaces that only repeat another space. A removed block stays as {'t': 'x'}, so that the
    answers already saved (keyed by block position) still line up."""
    blocks = q['blocks']
    text = lambda b: ''.join(r[0] for r in b['runs'])
    gone = {'t': 'x'}
    words = BANK_ROWS.get((key, q['n']))
    if words:
        at = next(i for i, b in enumerate(blocks) if b['t'] == 'bank')
        if blocks[at + 1]['t'] == 'p':
            blocks[at]['words'] += words
            blocks[at + 1:at + 3] = [dict(gone), dict(gone)]
    # the ruled line under dotted blanks, when there is already a blank for every mark
    real = [i for i, b in enumerate(blocks) if b['t'] not in ('m', 'x')]
    if len(real) > 1 and blocks[real[-1]]['t'] == 'a' and not blocks[real[-1]].get('label'):
        before = blocks[real[-2]]
        gaps = sum(len(GAP.findall(text(b))) for b in blocks if b['t'] == 'p')
        if before['t'] == 'p' and GAP.search(text(before)) and gaps >= q['marks']:
            blocks[real[-1]] = dict(gone)
    # one-off prints: a circled-words question, a table to complete and a repeated row of blanks
    spare = {('2', 3): lambda b, prev: b['t'] == 'a' and prev['t'] == 'm',
             ('9', 12): lambda b, prev: b['t'] == 'a' and prev['t'] == 'bank',
             ('4', 14): lambda b, prev: b['t'] == 'p' and prev['t'] == 'p'}.get((key, q['n']))
    if spare:
        for i in range(1, len(blocks)):
            if spare(blocks[i], blocks[i - 1]):
                blocks[i] = dict(gone)
                break
    return q


def main(path):
    doc = pymupdf.open(path)
    chapters, current = [], None
    for index, page in enumerate(doc):
        text = page.get_text()
        if index > 240 and ('Watch the command word' in text or 'How to tackle' in text):
            break
        if CHAPTER_MARK in text:
            head = text.split('\n')
            number = int(''.join(c for c in head[[i for i, l in enumerate(head) if CHAPTER_MARK in l][0]].split('R', 1)[1] if c.isdigit()))
            current = {'key': str(number), 'elements': []}
            chapters.append(current)
        elif current:
            current['elements'] += page_elements(page, index * 1000)
    book = []
    for ch in chapters:
        questions, number, bucket, page = [], None, [], 0
        for element in sorted(ch['elements'], key=lambda e: (e[0], e[1])):
            if element[2] == 'q':
                if number is not None:
                    questions.append(tidy(ch['key'], shape(number, bucket, page)))
                number, bucket, page = element[3], [], int(element[0] + 6) // 1000  # the printed page number
            elif number is not None:
                bucket.append(element)
        if number is not None:
            questions.append(tidy(ch['key'], shape(number, bucket, page)))
        book.append({'key': ch['key'], 'questions': questions})
    out = os.path.join(os.path.dirname(__file__), '..', 'data', 'classifiedBook.json')
    with open(out, 'w', encoding='utf-8') as f:
        json.dump({'chapters': book}, f, ensure_ascii=False, separators=(',', ':'))
    for ch in book:
        ns = [q['n'] for q in ch['questions']]
        print('chapter', ch['key'], len(ns), 'questions', 'IN ORDER' if ns == list(range(1, len(ns) + 1)) else ns)
    print('total', sum(len(c['questions']) for c in book), 'size', os.path.getsize(out))


if __name__ == '__main__':
    main(sys.argv[1])
