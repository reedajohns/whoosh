import { Vision } from './vision.js';
import { Stage } from './stage.js';
import { audio } from './audio.js';
import { createUI } from './ui.js';
import { Game } from './game.js';

const vision = new Vision();
const stage = new Stage(document.getElementById('stage'));
const game = new Game({ vision, stage, audio });
const ui = createUI(document.getElementById('ui'), game.handlers());
game.ui = ui;
window.game = game;

let last = performance.now();
(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  game.tick(dt);
})(last);
game.boot();
