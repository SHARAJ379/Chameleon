# Launch posts

Drafts. Before posting: check that the live site passes `npm run test:live`, and read each community's current rules on self-promotion and flair. The site is https://chameleon.sharajrsudp.workers.dev, and the recording to attach is `docs/assets/demo.gif`.

Keep claims to what's true today:

- **Images:** convert between JPG, PNG, WebP and AVIF, and from HEIC, GIF and BMP. Resize, set a target size, remove location and camera details.
- **PDFs:** merge, split, organize, compress, sign, number, watermark, crop, protect, unlock, and turn into pictures or text.
- **Exam and form presets:** 15, for JEE Main 2027, NEET UG 2026, CUET UG 2026, SSC CGL 2026 (signature only), UPSC, IBPS SO, the Indian passport and DigiLocker. NEET and CUET change to the 2027 rules when those are published ([issue 11](https://github.com/SHARAJ379/Chameleon/issues/11)), so don't promise them for 2027.
- **Not built:** scanning with the camera (planned for after launch), documents, OCR, audio and video.

Chameleon isn't affiliated with any exam body.

## Instagram (students)

**Caption**

> Before you upload your photo to a random "resize for exam form" site: where does it go?
>
> Chameleon resizes it on your own phone. Nothing is uploaded. Test it: open it once, wait for "Works offline", switch on airplane mode, and it still works.
>
> Presets for JEE Main 2027, UPSC, IBPS SO and more, each with its official source and the date it was checked. Always confirm with the official notification. Not affiliated with any exam body.
>
> Free, no signup. Link in bio.
>
> #JEEMain #UPSC #IBPS #ExamForm #Privacy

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
> It does images (including HEIC), PDFs (merge, split, compress, sign, password-protect and more), and presets for some Indian exams and forms, each linked to its official source with a date. Stack: React, TypeScript, WebAssembly codecs in Web Workers, pdf.js.
>
> Limits: no document or video conversion and no camera scanning yet, animated images keep only the first frame, and presets go out of date, so confirm with the notification.
>
> Live: https://chameleon.sharajrsudp.workers.dev
> Code: https://github.com/SHARAJ379/Chameleon
>
> I built it with an AI coding assistant. I'd value review of the code, and official sources for the missing presets.

## r/opensource

**Title:** Chameleon: convert your images and PDFs without uploading them (MIT)

> Images and PDFs are converted on your device by WebAssembly in Web Workers. No server receives them. The security policy blocks the app from connecting to other servers, tests fail if it does, and it works offline after one visit.
>
> MIT licensed. The HEIC decoder (libheif-js) is LGPL-3.0 and can be swapped for your own build.
>
> There are open issues ready to pick up, several tagged good first issue. Adding an exam or form preset takes one JSON file and an official source, no programming. Scan to PDF, documents, OCR, audio and video are planned and unbuilt.
>
> It was built with an AI coding assistant.
>
> Code: https://github.com/SHARAJ379/Chameleon
> Live: https://chameleon.sharajrsudp.workers.dev

## LinkedIn or X

> Convert your files without uploading them.
>
> Turn on airplane mode and Chameleon still works, because your files never leave your device.
>
> Chameleon: free, open source, images, PDFs and exam-form photos, all in the browser. https://chameleon.sharajrsudp.workers.dev
