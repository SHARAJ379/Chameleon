# Launch posts

Drafts. Before posting: replace `LIVE_URL`, check that the live site passes `npm run test:live`, and read each community's current rules on self-promotion and flair.

Keep claims to what's true today: images, PDFs and exam presets. Documents, OCR, audio and video are not built. Chameleon isn't affiliated with any exam body.

## Instagram (students)

**Caption**

> Before you upload your photo to a random "resize for exam form" site: where does it go?
>
> Chameleon resizes it on your own phone. Nothing is uploaded. Test it: open it once, wait for "Works offline", switch on airplane mode, and it still works.
>
> Presets for JEE Main, NEET, CUET, SSC, UPSC and IBPS forms, each with its official source and the date it was checked. Always confirm with the official notification. Not affiliated with any exam body.
>
> Free, no signup. Link in bio.
>
> #JEEMain #NEET #CUET #SSC #UPSC #IBPS #ExamForm #Privacy

**Carousel (6 slides)**

1. "Where does your photo go when you resize it online?"
2. "Here: nowhere. It stays on your phone." Screenshot of the "0 bytes uploaded" panel.
3. "Proof: airplane mode on, still works." Screenshot with the airplane icon.
4. "Pick your exam." Screenshot of the preset list.
5. "See what passes before you upload." Screenshot of the checklist.
6. "Free. No signup. Confirm the rules in the official notification." Address.

## r/developersIndia

**Title:** I built a file converter for exam form photos that never uploads your file (open source)

> Form portals reject photos and signatures for being a few KB or pixels off, and the usual fix is uploading your face and signature to an unknown site.
>
> Chameleon does it in the browser instead. You can check that yourself:
>
> - Wait for "Works offline", clear the DevTools Network tab, then convert something: nothing is sent to a server.
> - Turn on airplane mode and reload: it still works.
> - The Content-Security-Policy is `connect-src 'self'`, so the browser blocks the app from connecting to other servers.
>
> It does images (including HEIC), common PDF tasks, and presets for some Indian exams and forms, each linked to its official source with a date. Stack: React, TypeScript, WebAssembly codecs in Web Workers, pdf.js.
>
> Limits: no document or video conversion yet, animated images keep only the first frame, and presets go out of date, so confirm with the notification.
>
> Live: LIVE_URL
> Code: https://github.com/SHARAJ379/Chameleon
>
> I built it with an AI coding assistant. I'd value review of the code, and official sources for the missing presets.

## r/opensource

**Title:** Chameleon: convert your images and PDFs without uploading them (MIT)

> Images and PDFs are converted on your device by WebAssembly in Web Workers. No server receives them. The security policy blocks the app from connecting to other servers, tests fail if it does, and it works offline after one visit.
>
> MIT licensed. The HEIC decoder (libheif-js) is LGPL-3.0 and can be swapped for your own build.
>
> There are open issues ready to pick up, several tagged good first issue. Adding an exam or form preset takes one JSON file and an official source, no programming. Documents, OCR, audio and video are planned and unbuilt.
>
> It was built with an AI coding assistant.
>
> Code: https://github.com/SHARAJ379/Chameleon
> Live: LIVE_URL

## LinkedIn or X

> Convert your files without uploading them.
>
> Turn on airplane mode and Chameleon still works, because your files never leave your device.
>
> Chameleon: free, open source, images, PDFs and exam-form photos, all in the browser. LIVE_URL
