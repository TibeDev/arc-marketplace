export const CAPRI_CLIPS = {
  idle: { file: "capri/perch.png", frames: 60, fps: 30, width: 49, height: 96 },
  listen: { file: "capri/perch_music.png", frames: 60, fps: 30, width: 49, height: 96 },
  think: { file: "capri/idle.png", frames: 60, fps: 24, width: 29, height: 96 },
  speak: { file: "capri/perch_talk.png", frames: 60, fps: 30, width: 49, height: 96 },
  happy: { file: "capri/dance.png", frames: 16, fps: 16, width: 60, height: 96 },
  error: { file: "capri/perch_glitch.png", frames: 10, fps: 15, width: 72, height: 96 },
  sleep: { file: "capri/laydown_sleep.png", frames: 60, fps: 30, width: 98, height: 66 },
  follow: { file: "capri/walk.png", frames: 12, fps: 12, width: 60, height: 96 },
};

export function capriCss() {
  return Object.entries(CAPRI_CLIPS).map(([mood, clip]) => `
.arc-assistant-robot[data-skin="capri"][data-mood="${mood}"] .arc-assistant-capri {
  width: calc(${clip.width} * var(--u)); height: calc(${clip.height} * var(--u));
}
.arc-assistant-robot[data-skin="capri"][data-mood="${mood}"] .arc-assistant-capri-strip {
  background-image: var(--arc-capri-${mood});
  width: calc(${clip.frames * clip.width} * var(--u)); height: 100%;
  background-size: 100% 100%;
  animation: arc-capri-strip ${(clip.frames / clip.fps).toFixed(3)}s steps(${clip.frames}) infinite;
}
`).join("\n") + `
@keyframes arc-capri-strip { from { transform: translateX(0); } to { transform: translateX(-100%); } }
`;
}
