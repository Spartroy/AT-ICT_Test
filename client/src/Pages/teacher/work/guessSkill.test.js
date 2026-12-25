import guessSkill from './guessSkill';

const skills = [{ id: 'a', name: 'Bold' }, { id: 'b', name: 'Font Size' }, { id: 'c', name: 'Font Color' }, { id: 'd', name: 'Mail Merge' }];

test('a step is matched to the skill its wording names', () => {
  expect(guessSkill('Change the font size of the title to 16', skills)).toBe('b');
  expect(guessSkill('Make the heading bold.', skills)).toBe('a');
  expect(guessSkill('Set the colour of the font to red', skills)).toMatch(/^[bc]$/);
  expect(guessSkill('Save your work', skills)).toBe('');
});
