import { games } from './games.js';

const list = document.getElementById('game-list');
const template = document.getElementById('game-card');
const count = document.getElementById('game-count');
const featured = document.getElementById('featured-game');

const [firstGame] = games;
featured.hidden = !firstGame;
if (firstGame) {
  featured.href = firstGame.path;
  featured.lastElementChild.textContent = 'Chơi ' + firstGame.title;
}

count.textContent = `${games.length} trò chơi`;
list.dataset.layout = games.length === 1 ? 'single' : 'grid';

const fragment = document.createDocumentFragment();
for (const game of games) {
  const card = template.content.cloneNode(true);
  const link = card.querySelector('.game-link');
  link.href = game.path;
  card.querySelector('img').src = game.cover;
  card.querySelector('.game-category').textContent = game.category;
  card.querySelector('h3').textContent = game.title;
  card.querySelector('p').textContent = game.description;
  fragment.append(card);
}
list.append(fragment);
