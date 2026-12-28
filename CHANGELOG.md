# Changelog

What changed in each version of Chameleon, with the pull requests that did it. Version numbers follow [Semantic Versioning](https://semver.org).

## 1.1.1


- Inside other apps, such as LinkedIn, Instagram and WhatsApp, where downloads may not work, a message you can close suggests opening the page in Chrome or Safari, with a button that copies the link. If the app can share files, there is a Share button next to Download. This is recognized on your device ([#65](https://github.com/SHARAJ379/Chameleon/pull/65)).

- On the home page, choosing or dropping a picture now brings it and the Convert button onto the screen. Both used to be below the window, so it looked as if nothing had happened. Screen readers hear the name of the file ([#64](https://github.com/SHARAJ379/Chameleon/pull/64)).


## 1.1.0 (28 December 2026)

- The header is one row: Pip and the name, the tool menu, links to the most used tools, and GitHub. On wide screens it stays at the top while you scroll, in the color of the section below it. Pip blinks and looks toward the mouse, and a leaf slides under the tool that is open. On phones, the link to GitHub is at the bottom of the page ([#61](https://github.com/SHARAJ379/Chameleon/pull/61)).
- Leaving the home page while Pip watches the cloud no longer causes errors in the browser's console ([#63](https://github.com/SHARAJ379/Chameleon/pull/63)).
- Compress PDF: when Strong would make a file bigger, you get your original back and are told so ([#60](https://github.com/SHARAJ379/Chameleon/pull/60)).
- Grayscale PDF: when the gray file is bigger than the original, the page says so, with both sizes, above the download ([#60](https://github.com/SHARAJ379/Chameleon/pull/60)).

## 1.0.0 (27 December 2026)

The first version. Everything runs in your browser, and no file is uploaded.

### Pictures

- Convert JPG, PNG, WebP, AVIF, GIF, BMP and HEIC to JPG, PNG, WebP or AVIF, many at a time. Resize, set the quality or a target size, and adjust colors. Hidden details are removed unless you keep them ([#1](https://github.com/SHARAJ379/Chameleon/pull/1)).
- Convert stays within reach on a phone, without scrolling past every setting ([#29](https://github.com/SHARAJ379/Chameleon/pull/29)).
- AVIF pictures that ask to be turned or flipped now open upright ([#32](https://github.com/SHARAJ379/Chameleon/pull/32)).
- Photos over 2 megapixels convert to JPG and WebP in about half the encoding time, for files about 1 to 5% larger at the usual quality. PDFs and presets are made as before ([#39](https://github.com/SHARAJ379/Chameleon/pull/39)).
- "Keep it under X KB" finds the right size for a large JPG, WebP or AVIF from small samples, so the whole photo is encoded once or a few times instead of up to 11 ([#40](https://github.com/SHARAJ379/Chameleon/pull/40)).

### PDFs

- Merge, split, organize and compress PDFs, and turn pages into pictures or pictures into pages ([#2](https://github.com/SHARAJ379/Chameleon/pull/2)).
- Sign, number, watermark and crop pages, and make a signature picture ([#13](https://github.com/SHARAJ379/Chameleon/pull/13)).
- Protect and unlock with a password, save the text, remove or extract pages, and see and remove hidden details. All tools are in one menu with a search ([#21](https://github.com/SHARAJ379/Chameleon/pull/21)).
- Split PDF and Rotate PDF have entries of their own in the tool menu ([#54](https://github.com/SHARAJ379/Chameleon/pull/54)).

### Exam and form presets

- 15 presets with their official source and the date it was last checked, a crop tool, a checklist read from the finished file, and passport photo sheets ([#3](https://github.com/SHARAJ379/Chameleon/pull/3)).
- Leaving a preset's pixel size takes a ticked box, with a warning that the portal may reject the file ([#12](https://github.com/SHARAJ379/Chameleon/pull/12)).
- Every preset is tested through to its downloaded file. The Download button now fits a small phone ([#30](https://github.com/SHARAJ379/Chameleon/pull/30)).
- A PDF under a form's smallest size can be filled up to it, when you ask for that ([#33](https://github.com/SHARAJ379/Chameleon/pull/33)).
- The checklist says "Pass" only for a rule that was given and checked ([#37](https://github.com/SHARAJ379/Chameleon/pull/37)).
- When preferred (not required) pixel dimensions are too small to reach the file size, one press now uses the smallest larger size of the same shape that can, and the page says why. This affected the IBPS signature. Presets that give no dimensions no longer offer a size that still falls short ([#59](https://github.com/SHARAJ379/Chameleon/pull/59)).

### Look and feel

- Buttons and controls that show what they are doing, and stay still if you prefer reduced motion ([#23](https://github.com/SHARAJ379/Chameleon/pull/23)).
- A homepage that explains how it works, and a privacy page ([#24](https://github.com/SHARAJ379/Chameleon/pull/24)).
- Pip, the chameleon who catches your files ([#27](https://github.com/SHARAJ379/Chameleon/pull/27)).
- Pip's eyes follow the pointer, and glance at a tap on phones ([#42](https://github.com/SHARAJ379/Chameleon/pull/42), [#45](https://github.com/SHARAJ379/Chameleon/pull/45)).
- The home page is in color. One branch leads down it, and Pip sits there in every section, in camouflage. Each exam is shown with its year or cycle ([#46](https://github.com/SHARAJ379/Chameleon/pull/46)).
- As you scroll, Pip climbs down the branch and changes color with every section. On the way, he turns a big photo into a small one ([#47](https://github.com/SHARAJ379/Chameleon/pull/47)).
- The pictures on the home page show what the tools do as you scroll. A photo changes its format, a page is pressed together, and a name is signed. An exam photo is cropped and made small enough while its rules are ticked off ([#48](https://github.com/SHARAJ379/Chameleon/pull/48)).
- A sheet of color sweeps off each new tool, one color for each category. Pip snaps up an upload that drifts by, and wakes when you come near at the end of the home page ([#49](https://github.com/SHARAJ379/Chameleon/pull/49)).
- A branch with files hangs beside the headline. They sway, and the color of the format you choose goes through them. Faint scales fill the drop box, with a ripple where you click or tap ([#51](https://github.com/SHARAJ379/Chameleon/pull/51)).

### Fixes

- Pages no longer jump under a tap while a preview is drawn ([#25](https://github.com/SHARAJ379/Chameleon/pull/25)).
- The app recovers when a new version is only partly online, and never saves a mix of two versions for offline use ([#26](https://github.com/SHARAJ379/Chameleon/pull/26)).
- Putting files in order quickly from the keyboard no longer drops them in the wrong place ([#28](https://github.com/SHARAJ379/Chameleon/pull/28)).
- Adding the first file no longer restyles the whole page ([#31](https://github.com/SHARAJ379/Chameleon/pull/31)).
- A file that is being converted shows moving stripes and what is being done, instead of a bar that stops at 40% ([#41](https://github.com/SHARAJ379/Chameleon/pull/41)).
- Nothing waits forever. A part of the app that doesn't load or answer is tried again, and then there is a message with a "Try again" button. Safari's engine sometimes misreads a complete file, which stopped presets from opening pictures ([#44](https://github.com/SHARAJ379/Chameleon/pull/44)).
- PDF to text keeps the spaces between words and scripts, and warns when vowel signs may be lost, as in Kannada and Hindi ([#56](https://github.com/SHARAJ379/Chameleon/pull/56)).

### Project

- The test of where Convert takes the page no longer depends on the speed of the computer ([#38](https://github.com/SHARAJ379/Chameleon/pull/38)).
- Checks for the live site, a demo and launch notes ([#12](https://github.com/SHARAJ379/Chameleon/pull/12), [#28](https://github.com/SHARAJ379/Chameleon/pull/28)).
- The demo in the README shows the new home page, and both have the size that its photo gets today ([#50](https://github.com/SHARAJ379/Chameleon/pull/50), [#53](https://github.com/SHARAJ379/Chameleon/pull/53)).
- A roadmap, with what is planned and what isn't ([#20](https://github.com/SHARAJ379/Chameleon/pull/20)).
- The hosting settings are in the repository ([#22](https://github.com/SHARAJ379/Chameleon/pull/22)).
- Monthly dependency updates, which a person reviews ([#34](https://github.com/SHARAJ379/Chameleon/pull/34)).
- This changelog ([#36](https://github.com/SHARAJ379/Chameleon/pull/36)).
- The slowest browser test is split in two, so it no longer runs into its time limit in WebKit ([#52](https://github.com/SHARAJ379/Chameleon/pull/52)).

### Known limits

See [what each tool can't do](README.md) in the README. The main ones: animated pictures keep only their first frame, CMYK JPGs can't be opened, and presets go out of date, so always confirm with the official notification.
