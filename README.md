# GO-SLOW

An open-world crime game in a city that never moves. You are Junior. The police are behind you, the bridge is jammed, and there is an okada between the lanes.

**The one idea:** the traffic is real, and it is your weapon. Every car on the road is following another car. Block a road and a queue builds behind you. Task Force trucks get stuck in it like everybody else. A bike does not.

## Play

Open the site on your phone and turn it sideways. On iPhone, tap Share, then Add to Home Screen, and it opens full screen. After the first load it also works offline.

- **Phone:** left thumb moves and steers. Drag the right side to look around. You can move and resize every button in Settings.
- **Keyboard:** WASD, Shift to run, Space to jump or drift, F to get in and out, E for anything else, mouse to look and shoot, Q to change weapon, H horn, R radio, M map.
- **Controller:** also works.

## What is in it

- One city: a mainland, an island, two bridges, a market, a motor park, an estate, a beach and a village on stilts
- Eleven kinds of motor you can take, from okada and keke to molue and tanker
- An eight-part story about a chief who blocks roads to buy the land cheap
- Thirteen other jobs, handed out at random: danfo runs, selling water in the go-slow, getaways, okada races, street parties
- Things that just happen: power cuts, rain, cows, breakdowns, other people's police chases
- Businesses to buy, clothes, guns, a garage, and four radio stations

## Run it on your computer

There is nothing to build. Start a simple web server in this folder and open the address it gives you:

```
python3 -m http.server 8000
```

## Where things are

- `js/map.js` is the whole city as data: roads, junctions, buildings, street furniture. Move a road here and everything follows.
- `js/traffic.js` is the go-slow.
- `js/vehicles.js` has every motor and how it drives. Change speeds and prices here.
- `js/people.js` and `js/police.js` are walking, fighting, shooting and being chased.
- `js/jobs.js` has the random jobs and `js/story.js` has the story. Each job is a short script you can read top to bottom. Copy one to add your own.
- `js/game.js` decides what happens next.
- `js/view/` draws it all. `js/view/oke.js` is the new Oke Market: its walls, stalls and ground. `js/ui.js`, `js/input.js` and `js/audio.js` are the menus, controls and sound.

The game itself draws nothing, so bots can play it without a screen:

```
node tools/moment.mjs   # does the go-slow escape still work?
node tools/steer.mjs    # how twitchy is the okada under a clumsy thumb?
node tools/jobs.mjs     # play every job and story part once
node tools/soak.mjs 60  # an hour of random play, looking for crashes
```

**After changing any file, run `node tools/pack.mjs`**, or phones will keep the old version.

## Oke Market and its photos

The walls, doors, shop fronts, zinc, goods and ground in Oke Market come from real photos of Lagos and other places in Nigeria. Everywhere else in the city is still drawn in code. To compare, stand in the market and flip **Settings > Oke Market** between old and new.

You don't need the photos to play or to change the game. You only need them to change the pictures:

```
pip install opencv-python-headless numpy
python3 tools/get_photos.py   # fetches the 34 photos from Wikimedia Commons
python3 tools/make_oke.py     # cuts, straightens and paints them into img/
node tools/pack.mjs
```

`tools/oke_photos.json` says which piece of which photo becomes which wall. Change four numbers there to cut a different piece.

## Credits

- City, vehicles, people, animation, sounds and music: made for this game, in code. `tools/make_audio.py` makes every sound and song. Oke Market is the exception:
- Oke Market pictures: made from 34 photos by 23 photographers on Wikimedia Commons, listed in [licences/Photos.md](licences/Photos.md) and in the game under Settings > Photos. The finished picture files (`img/oke*.webp`) are CC BY-SA 4.0.
- Engine and skid sounds: [Kenney](https://github.com/KenneyNL/Starter-Kit-Racing). MIT.
- Fonts: Bungee and Rubik. SIL Open Font License.
- [three.js](https://threejs.org). MIT.

Licence texts are in `licences/`. Every name, place, brand and person in the game is made up. The photos are of real walls and goods, not of people.
