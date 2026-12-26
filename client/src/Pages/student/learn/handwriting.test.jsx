import { render, screen, fireEvent } from '@testing-library/react';
import React, { useState } from 'react';
import { InkProvider, InkToolbar, erase } from './handwriting';
import ClassifiedQuestion from './ClassifiedQuestion';

const item = { uid: 'q1', type: 'written', marks: 1, blocks: [{ t: 'bank', words: ['mouse', 'screen'] }, { t: 'p', runs: [['Name it ……… here.', false]] }, { t: 'x' }, { t: 'a', rows: 1 }] };

function Page({ seen }) {
  const [value, setValue] = useState();
  return (
    <InkProvider>
      <ClassifiedQuestion item={item} value={value} onChange={v => { seen(v); setValue(v); }} />
      <InkToolbar />
    </InkProvider>
  );
}
const at = (type, x, y) => {
  const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'pen' } });
  return e;
};

beforeEach(() => localStorage.clear());

test('a second word takes the first one\'s place', () => {
  render(<Page seen={() => {}} />);
  const put = (word) => { fireEvent.click(screen.getByRole('button', { name: word })); fireEvent.click(screen.getByLabelText('Your answer')); };
  put('mouse');
  put('screen');
  expect(screen.getByLabelText('Your answer')).toHaveValue('screen');
  expect(screen.getByRole('button', { name: 'mouse' })).toBeEnabled();
});

test('a pen stroke is kept with the answer, and undo takes it back', () => {
  const seen = jest.fn();
  render(<Page seen={seen} />);
  fireEvent.click(screen.getByRole('button', { name: 'Pen' }));
  const pad = screen.getByTestId('pad-q1');
  pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
  fireEvent(pad, at('pointerdown', 10, 10));
  fireEvent(pad, at('pointermove', 50, 20));
  fireEvent(pad, at('pointerup', 50, 20));
  expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ ink: [{ t: 'pen', c: '#1d3a6b', w: 2.5, p: [[0.1, 0.1], [0.5, 0.2]] }] }));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ ink: [] }));
});

test('the eraser takes only the strokes it touches', () => {
  const ink = [{ t: 'pen', w: 2, p: [[0, 0.1], [1, 0.1]] }, { t: 'pen', w: 2, p: [[0, 0.9], [1, 0.9]] }];
  expect(erase(ink, [50, 12], 6, 100, 100)).toEqual([ink[1]]);
});
