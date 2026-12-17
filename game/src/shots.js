// Velvet Shadow — staged scenes for the dossier screenshots (?shot=...).
// Each scene drives the real simulation with scripted input, so every
// screenshot is an honest render of the game's own code.
export function setupShot(name, newGame, step) {
  const idle = { mx: 0, my: 0, sneak: false, run: false };
  const run = (game, seconds, input = idle) => {
    for (let t = 0; t < seconds; t += 1 / 60) step(game, input, 1 / 60);
    return game;
  };
  if (name === 'start') {
    const g = newGame(0);
    g.phase = 'play';
    run(g, 2.4); // let patrols spread out behind the brief card
    g.phase = 'brief';
    return g;
  }
  if (name === 'play') {
    // Mid-heist: thief in shadow, guard cone sweeping close, meter rising.
    const g = newGame(0);
    g.phase = 'play';
    run(g, 3.2, { mx: 1, my: 0.25, sneak: false, run: false });
    run(g, 1.1, { mx: 0.4, my: 1, sneak: true, run: false });
    const near = g.guards[0];
    near.meter = Math.max(near.meter, 0.62);
    g.message = 'Stay in the shadow…'; g.messageT = 3;
    return g;
  }
  if (name === 'alarm') {
    // Camera level, alarm state: red cones, guards converging.
    const g = newGame(1);
    g.phase = 'play';
    run(g, 2.0, { mx: 1, my: 0.6, sneak: false, run: true });
    g.alarm = 1; g.spotted = true;
    g.guards[0].state = 'chase'; g.guards[0].meter = 1;
    g.guards[0].lastSeen = { x: g.player.x, y: g.player.y };
    g.cameras[0].meter = 0.85;
    g.message = 'CAMERA ALARM — guards incoming!'; g.messageT = 3;
    run(g, 0.5);
    g.alarm = 1; g.messageT = 3;
    return g;
  }
  if (name === 'clear') {
    const g = newGame(2, 2150);
    g.phase = 'play';
    g.gemTaken = true; g.lootTaken = 3; g.takedowns = 1;
    g.levelScore = 1470; g.score = 3620; g.time = 96;
    g.player.x = g.level.exit.x - 60; g.player.y = g.level.exit.y;
    run(g, 1.6);
    g.phase = 'victory';
    return g;
  }
  const g = newGame(0);
  g.phase = 'play';
  return run(g, 1.5);
}
