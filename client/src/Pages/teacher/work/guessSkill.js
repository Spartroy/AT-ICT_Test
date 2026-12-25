const words = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The skill a step most likely practises, from its wording: the longest skill name found whole, otherwise the one
 * with most of its words in the step. '' when nothing fits, for the teacher to choose.
 */
export default function guessSkill(text, skills) {
  const hay = ` ${words(text)} `;
  let best = { score: 0, id: '' };
  skills.forEach(skill => {
    const name = words(skill.name);
    const parts = name.split(' ').filter(w => w.length > 2);
    const found = parts.filter(w => hay.includes(` ${w} `)).length;
    const score = hay.includes(` ${name} `) ? 100 + name.length : parts.length && found / parts.length >= 0.5 ? found * 10 + found / parts.length : 0;
    if (score > best.score) best = { score, id: skill.id };
  });
  return best.id;
}
