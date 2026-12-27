# WHOOSH!

A webcam party game. A wall flies at you with a shape cut out of it, and you have to fit through the hole.

![A player in front of a flying wall](docs/hunters.jpg)

WHOOSH! runs on your own computer. [RF-DETR](https://github.com/roboflow/rf-detr) by Roboflow cuts each player out of the camera picture in real time, and Roboflow's [trackers](https://github.com/roboflow/trackers) library remembers who is who. The camera picture stays on your computer.

## What you need

- A Mac with Apple silicon (M1 or newer)
- Google Chrome
- Any webcam, including the one built into a laptop
- Enough room to stand back until the camera sees you from head to toe
- An internet connection for the first start, which downloads a few packages and the model

## Install

1. Install [uv](https://docs.astral.sh/uv/), which sets up Python for you:

   ```bash
   curl -LsSf https://astral.sh/uv/install.sh | sh
   ```

2. Get the game:

   ```bash
   git clone https://github.com/reedajohns/whoosh.git
   ```

3. Open the `whoosh` folder and double-click **Play.command**. The first start takes a few minutes. After that it takes a few seconds.

4. Chrome opens the game. Choose **Allow** when it asks for the camera.

Close the Terminal window to stop the game.

If you downloaded the ZIP, macOS may block Play.command the first time. Open System Settings, Privacy & Security, scroll down and choose **Open Anyway**.

### Linux and Windows

These are untested. The game itself should run with:

```bash
uv run server.py --open
```

An NVIDIA GPU is recommended. On a slower computer, add `--model small` or `--model nano`. Moving a USB camera from inside the game works on a Mac only.

## Games

Choose **Solo** or **Together** on the home screen, then pick a game at the top of the next screen.

| Menu | Game | Players | What happens |
|---|---|---|---|
| Solo | How Far? | 1 | Three hearts, and it keeps getting faster. |
| Solo | Impossible | 1 | Three hearts, and every wall is tighter and faster. |
| Together | Party | 1 to 6 | Take turns. The highest score wins. |
| Together | Double Trouble | 2 | Side by side, one wall, two holes. |
| Together | Copycat | 2 to 6 | Make a shape, and your friend has to fit it. |

There are six worlds with their own music: Game Show, Snowy Night, Candy Land, Outer Space, Hawaiʻi and K-Pop Hunters. You can set the speed, make it quicker each round, and change the level and hole size for each player.

![The home screen](docs/home.jpg)

## Keys

| Key | What it does |
|---|---|
| P | Choose who plays, aim the camera, set the player zone |
| Space | Skip a wait or a wall |
| Esc | Pause, and change the speed or hole size |
| F | Full screen |

The **?** button on the home screen shows the short introduction again.

## Camera tips

- The game picks a plugged-in webcam first, then the built-in one. Choose another in the P panel.
- With other people in the room, press P and click the player, or turn on **Player zone** and drag the rectangle around the play area.
- USB cameras with pan, tilt or zoom can be moved from the P panel. If your camera follows people by itself, turn that off in its own app first.

## How it works

1. `web/js/vision.js` takes webcam frames in the browser and sends them to the local server.
2. `server.py` runs RF-DETR Seg Medium on the GPU and gets a silhouette for every person.
3. `tracking.py` gives each person a steady number, using the BoT-SORT tracker plus the colours of their clothes.
4. `web/js/game.js` matches those people to players, and `web/js/shapes.js` compares each silhouette with the hole.
5. `web/js/stage/` draws the show with three.js.

`camera/` moves USB cameras on a Mac. To rebuild its helper:

```bash
clang -O2 -dynamiclib -o camera/usb.dylib camera/usb.c -framework CoreFoundation -framework IOKit
```

Useful options for `server.py`: `--model nano|small|medium`, `--conf 0.45` (how sure the model must be that it sees a person) and `--port 8791`.

To try the game without a camera, start `uv run server.py --conf 0.08` and open `http://127.0.0.1:8791/dev/play.html`. A drawn person plays along.

## Licence

The game is under the [MIT licence](LICENSE), including its original music. RF-DETR and trackers are under Apache 2.0. three.js is under MIT and included in `web/vendor`.
