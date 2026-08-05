<p align="center">
  <img src="Screenshot 2026-05-20 170659.png" width="500" alt="How WTFire works: look around, grab objects, toss into fire">
</p>

<h1 align="center">WebXR Workshop — WTFire</h1>

<p align="center">
  A <a href="https://threejs.org">Three.js</a> WebXR mixed-reality demo for Meta Quest — grab real-world objects and toss them into a virtual fire to trigger effects.
</p>

<p align="center">
  <img alt="Three.js" src="https://img.shields.io/badge/three.js-0.176-black">
  <img alt="WebXR" src="https://img.shields.io/badge/WebXR-AR-blue">
  <img alt="Vite" src="https://img.shields.io/badge/bundler-Vite-brightgreen">
</p>

---

## Features

- **Passthrough AR** — uses `ARButton` to launch a mixed-reality session on Meta Quest.
- **Controller interaction** — squeeze the trigger to grab nearby shapes and throw them toward the central model.
- **Model loading** — loads the fire model (`models/`) and a floating image texture into the scene.
- **Hand-tracking examples** — [example_projects](example_projects) contains standalone hand-tracking/grabbing demos (`hands.js`, `handscube.js`, `handsdrag.js`).

## Setup

```bash
npm install
npm run dev
```

Vite serves over HTTPS (via `@vitejs/plugin-basic-ssl`) since WebXR requires a secure context. Open the printed `https://<your-ip>:5173` URL in the Meta Quest Browser and enter AR.

First time setting up a Quest for development? See [Meta Quest Setup.md](example_projects/Meta%20Quest%20Setup.md).

## License

[MIT](LICENSE) © Prathik Prasad
