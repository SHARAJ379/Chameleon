# Recording the demo

About 25 seconds: a photo goes through an exam preset with the Network tab open, then the same thing happens with the internet off.

## Before you record

- Use the live site in a **new browser profile** with no extensions, or extensions will add rows to the Network tab.
- Use a photo you're happy to publish. Not a real ID, and not someone else's face.
- Turn on Do Not Disturb, close other windows, and hide the bookmarks bar.
- Make the window about 1280×800. Press <kbd>F12</kbd>, dock DevTools to the right and open **Network**.
- Open `/presets/ibps-photo` and wait for the **Works offline** badge.
- In Network, type `-scheme:blob` in the filter. `blob:` addresses are files in your own memory, not requests to a server.
- Clear the Network log.
- Do one full practice run. Don't reload the page before recording, and clear the log again.

## Script

| Time    | Do this                                                                         | What the viewer sees                        |
| ------- | ------------------------------------------------------------------------------- | ------------------------------------------- |
| 0–3 s   | Hold still on the preset page and the empty Network tab                         | The preset, its source and date, no rows    |
| 3–8 s   | Drag the photo in, then drag the crop box a little                              | The crop step                               |
| 8–13 s  | Press **Make the file** and scroll to the checklist                             | Pass marks for format, pixels and size      |
| 13–15 s | Point at the Network tab                                                        | Still no requests                           |
| 15–20 s | Open the Windows quick settings and turn on **airplane mode**                   | The network icon changes                    |
| 20–27 s | Press <kbd>F5</kbd>, add the photo again, press **Make the file**, **Download** | The app reloads and works with internet off |

The reload adds rows to the Network tab. Point at the **Size** column: each says `(ServiceWorker)`, which means it came from the copy saved on your device. Say or caption "no internet", not "no requests", for that part.

## Record

Airplane mode is outside the browser window, so record the screen, not the window.

**Option 1: [ScreenToGif](https://www.screentogif.com)** (free, open source). Record a region, delete slow frames in its editor, and export a GIF.

**Option 2: ffmpeg.** Records the main screen until you press <kbd>q</kbd>:

```powershell
ffmpeg -f gdigrab -framerate 30 -i desktop -c:v libx264 -crf 18 -pix_fmt yuv420p demo.mp4
```

Trim it (here: start at 2 s, keep 27 s):

```powershell
ffmpeg -ss 2 -t 27 -i demo.mp4 -c:v libx264 -crf 18 -pix_fmt yuv420p demo-cut.mp4
```

## Make the GIF (under 5 MB)

```powershell
ffmpeg -i demo-cut.mp4 -vf "fps=10,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" -loop 0 docs/assets/demo.gif
(Get-Item docs/assets/demo.gif).Length / 1MB
```

Over 5 MB? Lower `fps` to 8, then `scale` to 640, then `max_colors` to 64. Check that the checklist text is still readable.

Then, in `README.md`, point the demo image at `docs/assets/demo.gif` and update its `alt` text.
