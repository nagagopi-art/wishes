import { renderHeader, OCCASIONS, esc } from './common.js';
import { createStage, buildOccasionObject, makeSparkles, THEMES } from './scenes.js';

renderHeader();

const grid = document.getElementById('grid');
const PLAY = '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1.5v11l9-5.5z" fill="currentColor"/></svg>';

for (const [key, occ] of Object.entries(OCCASIONS)) {
  const card = document.createElement('a');
  card.className = 'occ-card'; card.dataset.occ = key; card.href = `/create?occasion=${key}`;
  card.innerHTML = `<canvas></canvas><div class="loading">Loading…</div>
    <span class="play" title="Watch the animation" role="button" aria-label="Preview ${esc(occ.label)}">${PLAY}</span>
    <div class="label">${esc(occ.label)}</div>`;
  card.querySelector('.play').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); location.href = `/preview/${key}`; });
  grid.append(card);

  // Build each card's live 3D scene
  const stage = createStage(card.querySelector('canvas'), { theme: key, maxPixelRatio: 1.5, camPos: [0, 0.35, 4.6], target: [0, 0.15, 0] });
  const sparkles = makeSparkles({ count: 90, color: THEMES[key].spark, area: [6, 4, 3], size: 0.045, center: [0, 0, -1] });
  stage.scene.add(sparkles); stage.onFrame(sparkles.userData.update);
  buildOccasionObject(key).then(obj => {
    obj.userData.baseY = 0.3;
    stage.scene.add(obj); stage.onFrame(obj.userData.update);
    card.querySelector('.loading').remove();
  }).catch(err => { console.error(err); card.querySelector('.loading').textContent = '3D not supported'; });
}
