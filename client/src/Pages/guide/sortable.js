// Drag to reorder for the guide editor. Works with mouse, pen and touch (pointer events), no library.
//
// Every item that can be reordered carries `sortAttrs(list, index)`. A grip button calls `beginDrag` on
// pointer down: the item follows the pointer, the others slide aside to show where it will land, and letting
// go calls `onMove(list, from, to)`. Items made of several elements (a table row) just repeat the same attributes.

export const sortKey = (list) => list.join('/');
export const sortAttrs = (list, i) => ({ 'data-sort-list': sortKey(list), 'data-sort-i': i });

const EDGE = 72; // px from the top/bottom of the scroller where dragging starts to scroll it

/** The box around all the elements of one item (a table row is several cells). */
function boxOf(elements) {
  const r = elements.map(el => el.getBoundingClientRect());
  const left = Math.min(...r.map(x => x.left));
  const top = Math.min(...r.map(x => x.top));
  const right = Math.max(...r.map(x => x.right));
  const bottom = Math.max(...r.map(x => x.bottom));
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/**
 * How far item `j` moves to make room while item `from` is held over `over`. In a single column the items
 * between them step by the held item's height; in a grid each takes its neighbour's place.
 */
export function shiftFor(boxes, from, over, j) {
  const step = from < over && j > from && j <= over ? -1 : over < from && j >= over && j < from ? 1 : 0;
  if (!step) return { x: 0, y: 0 };
  const list = boxes.filter(Boolean);
  const column = list.every(b => Math.abs(b.left - list[0].left) < 4);
  if (!column) return { x: boxes[j + step].left - boxes[j].left, y: boxes[j + step].top - boxes[j].top };
  const gap = list.length > 1 ? Math.max(0, list[1].top - list[0].bottom) : 0;
  return { x: 0, y: step * (boxes[from].height + gap) };
}

export function beginDrag(e, list, from, onMove) {
  if (e.button !== undefined && e.button !== 0) return;
  const key = sortKey(list);
  const all = [...document.querySelectorAll('[data-sort-list]')].filter(el => el.dataset.sortList === key);
  const ofIndex = (i) => all.filter(el => Number(el.dataset.sortI) === i);
  const dragged = ofIndex(from);
  if (!dragged.length) return;
  e.preventDefault();

  const scroller = dragged[0].closest('.sg-screen-body') || document.scrollingElement;
  const startY = e.clientY;
  const startX = e.clientX;
  const startScroll = scroller.scrollTop;
  let x = startX;
  let y = startY;
  let over = from;
  let frame = 0;

  // Where everything sat before the drag, so sliding items do not change what the pointer is over
  const boxes = [];
  all.forEach(el => { const i = Number(el.dataset.sortI); if (!boxes[i]) boxes[i] = boxOf(ofIndex(i)); });
  const makeRoom = () => boxes.forEach((box, j) => {
    if (j === from) return;
    const s = shiftFor(boxes, from, over, j);
    ofIndex(j).forEach(el => { el.style.transform = s.x || s.y ? `translate(${s.x}px, ${s.y}px)` : ''; });
  });
  const place = () => {
    const dx = x - startX;
    const dy = y - startY + (scroller.scrollTop - startScroll);
    dragged.forEach(el => { el.style.transform = `translate(${dx}px, ${dy}px)`; });
    const moved = scroller.scrollTop - startScroll;
    const next = boxes.findIndex(b => b && x >= b.left && x <= b.right && y + moved >= b.top && y + moved <= b.bottom);
    if (next !== -1 && next !== over) {
      over = next;
      makeRoom();
    }
  };
  const tick = () => {
    const r = scroller.getBoundingClientRect ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    if (y < r.top + EDGE) scroller.scrollTop -= 14;
    else if (y > r.bottom - EDGE) scroller.scrollTop += 14;
    place();
    frame = requestAnimationFrame(tick);
  };
  const move = (ev) => { x = ev.clientX; y = ev.clientY; };
  const finish = (commit) => {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', esc);
    document.body.classList.remove('sg-sorting');
    all.forEach(el => { el.style.transform = ''; });
    dragged.forEach(el => el.classList.remove('sg-dragging'));
    if (commit && over !== from) onMove(list, from, over);
  };
  const up = () => finish(true);
  const cancel = () => finish(false);
  const esc = (ev) => { if (ev.key === 'Escape') finish(false); };

  document.body.classList.add('sg-sorting');
  dragged.forEach(el => el.classList.add('sg-dragging'));
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', esc);
  frame = requestAnimationFrame(tick);
}
