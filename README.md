# AI Blur

A free Chrome extension that blurs images, videos and text labelled or known as AI-generated. Everything is checked on your own device.

**It does not catch everything.** AI content without a label or other sign often gets through, especially realistic pictures and videos.

## How it decides

| Check | Result |
|---|---|
| Label, hashtag or caption, such as "AI content" or #aiart | Blurred |
| Account name or bio that says it posts AI content, or an account you chose | Blurred |
| AI marks stored in the file, or a known AI image service | Blurred |
| The built-in model thinks the picture looks AI-made | Small "Might be AI" tag, picture stays visible |
| Nothing found | Shown normally |

You can change what happens to guesses in the popup: tag, blur or ignore.

## Install

1. Download `ai-blur-2.0.4.zip` from this repository's Releases page and unzip it.
2. Open `chrome://extensions` and switch on **Developer mode**.
3. Press **Load unpacked** and choose the unzipped folder.

It needs Chrome 124 or newer. If the icon says OFF, switch AI Blur on in its popup.

## How good is the model?

In a small test on Wikimedia Commons pictures (December 2026):

- It recognised 63 of 90 AI pictures.
- It wrongly suspected 0 of 50 real photos of people and food.
- It wrongly suspected 9 of 75 digital artworks and 3D images.

Since 2.0.4 it no longer guesses on drawings, wireframes and screen designs with large plain areas, because it was often wrong there. That costs about 6% of its correct guesses.

It does much worse on realistic AI people on social media. That is why its guesses are only tagged by default.

## Privacy

There is no server, account, analytics or ads. To check a picture, the extension loads it again from its own web address, without cookies or login. See [PRIVACY.md](PRIVACY.md).

## LinkedIn

AI Blur never runs on LinkedIn, because LinkedIn's rules prohibit extensions that change how its pages look. There is no setting to turn it on there.

## Tests

These need Node.js 22 or newer. The browser tests are written for Windows with Chrome in its usual folder.

```
node --test test/rules.test.js test/policy.test.js
node test/attack.test.js
```

## Licence

MIT, see [LICENSE](LICENSE). The bundled model and ONNX Runtime Web have their own MIT notices in [THIRD_PARTY_NOTICES.txt](extension/THIRD_PARTY_NOTICES.txt).
