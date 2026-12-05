// Keyboard and mouse: WASD/arrows fly, mouse aims, E scans, L lands.
// One-shot actions (scan, land, restart, mute) are queued as presses so
// the game loop can consume them exactly once.

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const input = {
    thrust: false,
    brake: false,
    turn: 0,
    aimAngle: null,
    mouseActive: false,
    consumePress(code) {
      if (!pressed.has(code)) return false;
      pressed.delete(code);
      return true;
    },
    isHeld(code) {
      return held.has(code);
    },
  };

  const tracked = [
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft',
    'ArrowRight', 'KeyE', 'KeyL', 'KeyR', 'KeyM', 'Space', 'Enter',
  ];
  window.addEventListener('keydown', (event) => {
    if (!tracked.includes(event.code)) return;
    event.preventDefault();
    if (!held.has(event.code)) pressed.add(event.code);
    held.add(event.code);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (canvas.width / rect.width);
    const y = (event.clientY - rect.top) * (canvas.height / rect.height);
    input.aimAngle = Math.atan2(y - canvas.height / 2, x - canvas.width / 2);
    input.mouseActive = true;
  });
  canvas.addEventListener('mouseleave', () => {
    input.mouseActive = false;
    input.aimAngle = null;
  });
  canvas.addEventListener('mousedown', () => pressed.add('MouseScan'));

  input.refresh = function refreshInput() {
    input.thrust = held.has('KeyW') || held.has('ArrowUp');
    input.brake = held.has('KeyS') || held.has('ArrowDown');
    input.turn = (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) -
      (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
    if (!input.mouseActive) input.aimAngle = null;
  };
  return input;
}
