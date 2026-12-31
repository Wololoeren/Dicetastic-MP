/** Small one-colour pictograms for the cards, the map and the bars. */
const PATHS = {
  sword: "M20 2l2 2-1 5-9 9-2-2 8-8-9 7-2-2 8-9zM6 14l4 4-2 1-1 3-2 0-3-3 0-2 3-1z",
  shield: "M12 2l9 3v7c0 5-4 8-9 10-5-2-9-5-9-10V5z",
  heart: "M12 21C5 15 2 12 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 4-3 7-10 13z",
  rage: "M12 2l8 9h-5v4H9v-4H4zM9 17h6v2H9zM9 20h6v2H9z",
  eye: "M12 5c5 0 9 4 10 7-1 3-5 7-10 7S3 15 2 12c1-3 5-7 10-7zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 2.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z",
  hand: "M7 11V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v8c0 4-3 7-7 7-3 0-5-2-6-4l-3-6c0-2 2-2 3-1z",
  skull: "M12 2a9 9 0 0 0-9 9c0 3 2 5 4 6v4h3v-2h1v2h2v-2h1v2h3v-4c2-1 4-3 4-6a9 9 0 0 0-9-9zM8.5 9a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM12 13l1.5 3h-3z",
  crown: "M2 7l5 4 5-8 5 8 5-4-2 11H4zM4 19h16v2H4z",
  tent: "M12 3l10 17H2zM12 10l-4 10h8z",
  chest: "M4 9a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2h-6V9h-4v2H4zM4 13h6v2h4v-2h6v7H4z",
  mug: "M4 6h12v3h3a2 2 0 0 1 2 2v4a3 3 0 0 1-3 3h-2v3H4zM16 11v5h2a1 1 0 0 0 1-1v-4zM5 3h10v2H5z",
  spike: "M12 1l2.5 7L22 6l-4 6 5 5-7-.5L14 23l-3-6-6 4 1-7-5-3 7-2z",
  dice: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm3 3.5a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zm8 0a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zm-4 3.8a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM8 14a1.7 1.7 0 1 0 0 3.4A1.7 1.7 0 0 0 8 14zm8 0a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4z",
  cards: "M4 5l9-3 1 2H9a3 3 0 0 0-3 3v9zM9 6h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z",
  coin: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 3a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm0 2l1.5 3.5L17 12l-3.5 1.5L12 17l-1.5-3.5L7 12l3.5-1.5z",
  gem: "M6 3h12l4 6-10 13L2 9zM7.3 5L5 8.5h4L10.5 5zM13.5 5L15 8.5h4L16.7 5zM12 5.5L10.8 8.5h2.4zM5.5 10.5l4.7 6.2-1.7-6.2zM10.6 10.5L12 16l1.4-5.5zM15.5 10.5l-1.7 6.2 4.7-6.2z",
  bag: "M8 3h8l-2 4c4 2 6 6 6 10 0 3-2 4-4 4H8c-2 0-4-1-4-4 0-4 2-8 6-10z",
  bars: "M4 12h4v8H4zM10 4h4v16h-4zM16 8h4v12h-4z",
  bot: "M11 1h2v4h5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5zM8.5 8.5a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zm7 0a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM8 14h8v2H8zM1 9h2v6H1zM21 9h2v6h-2zM7 20h10v2H7z",
  smile: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM8.5 7.5a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zm7 0a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zM6.5 13.5h11c-.6 3-2.8 5-5.5 5s-4.9-2-5.5-5z",
  sound: "M3 9h4l5-5v16l-5-5H3zM15 8c2 2 2 6 0 8zM17 5c4 3 4 11 0 14l-1-2c3-3 3-7 0-10z",
  mute: "M3 9h4l5-5v16l-5-5H3zM15 9l2-1 2 2 2-2 1 1-2 3 2 3-1 1-2-2-2 2-2-1 2-3z",
} as const;
export type IconName = keyof typeof PATHS;

export default function Icon({ name, label }: { name: IconName; label?: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={PATHS[name]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
