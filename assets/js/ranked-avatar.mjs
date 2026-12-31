// <!-- check-allow: ranked -->
import { pictures } from '/assets/js/ranked-art.mjs?v=262a2c9807';
import { CHARACTERS, characterName } from '/assets/js/ranked-data.mjs?v=8db1fad070';

export function characterBadge(character) {
  const id = typeof character === 'string' && /^[a-z][a-z0-9_]{0,47}$/.test(character) ? character : null;
  const badge = document.createElement('span');
  badge.className = 'character-badge';
  badge.dataset.character = id || '';
  badge.textContent = id ? characterName(id) : 'Character unknown';
  if (CHARACTERS.includes(id)) {
    const image = document.createElement('img');
    image.src = pictures.portrait(id);
    image.alt = '';
    image.width = image.height = 28;
    image.loading = 'lazy';
    image.addEventListener('error', () => image.remove());
    badge.prepend(image);
  }
  return badge;
}
