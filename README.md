# 다 모이면 열림 (Moyeo)

https://idiotlabs.github.io/moyeo/

An envelope for your group chat. Write something, name 2 to 8 people, drop the link in the chat. It opens when those people are in the same place and pass a QR code from phone to phone. Korean and English.

할 말을 봉투에 넣고 단톡방에 던지면, 이름 적힌 사람이 한자리에 모여 서로의 폰을 차례로 찍어야 열린다.

## How it works

- No accounts, no cookies, and no server that sees an envelope. The whole envelope is packed into the part of the link after `#`, which browsers do not send to the host.
- It is an envelope, not a safe. The text is scrambled, not encrypted. Anyone willing to read this code can open one early, and the page says so.
- Each QR carries who has joined so far. A code is accepted for 90 seconds, and a gathering has to finish within 3 hours.
- The live site adds one to a daily count when someone visits, receives, seals or opens an envelope. The request says which of the four happened. It carries no note, name, link or ID.
- Progress and language choice stay in the browser's local storage.

## Develop

```sh
npm install
npm run build      # dist/
npm test           # link format
NODE_PATH=<modules with playwright-core, jsqr, pngjs> node tests/e2e.cjs http://localhost:8000/ <screenshot dir> [webkit]
```

`src/codec.js` defines the link format. Envelopes already sent depend on it, so keep reading version 1 when adding a new one.

Code is MIT. Fonts are [Jua](https://fonts.google.com/specimen/Jua) and [Gowun Dodum](https://fonts.google.com/specimen/Gowun+Dodum), SIL Open Font License 1.1. QR drawing uses [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT.
