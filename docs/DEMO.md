# Recording the demo

There are two recordings: the short GIF in the README, which a script makes, and a longer video for posts, which you record by hand.

## The README GIF

About 19 seconds on the live site: the top of the home page, then a photo is dropped, Pip catches it, it's converted, and the smaller size and "0 bytes uploaded" are on screen together.

```bash
node scripts/record-demo.ts photo.jpg frames
cd frames
ffmpeg -f concat -i frames.txt -vf "fps=20,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" -loop 0 ../docs/assets/demo.gif
```

- It's in real time, and the sizes are what the site really made. The script stops with an error if the page sends anything.
- The pointer and the small photo it carries are drawn on top, because a browser without a window has neither.
- The home page shows the sizes from this recording. If they change, change them there too: `src/app/home/how-it-works.tsx`, and the README's description of the GIF. A test compares the two.
- Keep it under 5 MB. It's 4.3 MB now. If it grows, lower `fps`, then `max_colors`.

**The photo** is [Blue Butterfly Pea 01](https://commons.wikimedia.org/wiki/File:Blue_Butterfly_Pea_01.jpg) by Kryesmin, their own work, released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). It's named `garden.jpg` in the recording. Use a photo like this one: yours or freely licensed, without people in it.

## The longer video

About 25 seconds: a photo goes through an exam preset with the Network tab open, then the same thing happens with the internet off.

### Before you record

- Use the live site in a **new browser profile** with no extensions, or extensions will add rows to the Network tab.
- Use a photo you're happy to publish. Not a real ID, and not someone else's face.
- Turn on Do Not Disturb, close other windows, and hide the bookmarks bar.
- Make the window about 1280×800. Press <kbd>F12</kbd>, dock DevTools to the right and open **Network**.
- Open [/presets/ibps-photo](https://chameleon.sharajrsudp.workers.dev/presets/ibps-photo) and wait for the **Works offline** badge.
- In Network, type `-scheme:blob` in the filter. `blob:` addresses are files in your own memory, not requests to a server.
- Clear the Network log.
- Do one full practice run. Don't reload the page before recording, and clear the log again.

### Script

| Time    | Do this                                                                         | What the viewer sees                        |
| ------- | ------------------------------------------------------------------------------- | ------------------------------------------- |
| 0–3 s   | Hold still on the preset page and the empty Network tab                         | The preset, its source and date, no rows    |
| 3–8 s   | Drag the photo in, then drag the crop box a little                              | The crop step                               |
| 8–13 s  | Press **Make the file** and scroll to the checklist                             | Pass marks for format, pixels and size      |
| 13–15 s | Point at the Network tab                                                        | Still no requests                           |
| 15–20 s | Open the Windows quick settings and turn on **airplane mode**                   | The network icon changes                    |
| 20–27 s | Press <kbd>F5</kbd>, add the photo again, press **Make the file**, **Download** | The app reloads and works with internet off |

The reload adds rows to the Network tab. Point at the **Size** column: each says `(ServiceWorker)`, which means it came from the copy saved on your device. Say or caption "no internet", not "no requests", for that part.

### Record

Airplane mode is outside the browser window, so record the screen, not the window.

**Option 1: [ScreenToGif](https://www.screentogif.com)** (free, open source). Record a region, cut the slow parts in its editor, and export a video.

**Option 2: ffmpeg.** Records the main screen until you press <kbd>q</kbd>:

```powershell
ffmpeg -f gdigrab -framerate 30 -i desktop -c:v libx264 -crf 18 -pix_fmt yuv420p demo.mp4
```

Trim it (here: start at 2 s, keep 27 s):

```powershell
ffmpeg -ss 2 -t 27 -i demo.mp4 -c:v libx264 -crf 18 -pix_fmt yuv420p demo-cut.mp4
```
