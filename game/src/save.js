// Expedition records kept between visits: the best chart score and
// whether the ship sounds are muted. Local storage only.

const BEST_KEY = 'starfall-cartographer-best';
const MUTE_KEY = 'starfall-cartographer-muted';

export function loadBestScore() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function recordScore(score) {
  const best = loadBestScore();
  if (score <= best) return best;
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    return best;
  }
  return score;
}

export function loadMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMuted(muted) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // storage unavailable; the toggle still works for this visit
  }
}
