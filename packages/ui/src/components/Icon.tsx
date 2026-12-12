const PATHS = {
  chevronRight: 'M6 3.5 10.5 8 6 12.5',
  chevronDown: 'M3.5 6 8 10.5 12.5 6',
  chevronLeft: 'M10 3.5 5.5 8 10 12.5',
  chevronUp: 'M3.5 10 8 5.5 12.5 10',
  arrowUp: 'M8 12.5v-9M4.5 7 8 3.5 11.5 7',
  arrowDown: 'M8 3.5v9M4.5 9 8 12.5 11.5 9',
  close: 'M4 4l8 8M12 4l-8 8',
  refresh: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3',
  copy: 'M6 6h7v7H6zM3 10V3h7',
  check: 'M3.5 8.5l3 3 6-7',
  link: 'M7 9a2.5 2.5 0 0 0 3.5 0l2-2A2.5 2.5 0 0 0 9 3.5l-.7.7M9 7a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 7 12.5l.7-.7',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM14 14l-3.4-3.4',
  table: 'M2.5 3.5h11v9h-11zM2.5 6.5h11M6.5 6.5v6',
  braces:
    'M6 2.5c-1.5 0-2 .8-2 2v1.8c0 .9-.4 1.4-1.5 1.7C3.6 8.3 4 8.8 4 9.7v1.8c0 1.2.5 2 2 2M10 2.5c1.5 0 2 .8 2 2v1.8c0 .9.4 1.4 1.5 1.7-1.1.3-1.5.8-1.5 1.7v1.8c0 1.2-.5 2-2 2',
  sun: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 1.5V3M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1',
  moon: 'M13 9.3A5.5 5.5 0 1 1 6.7 3a4.3 4.3 0 0 0 6.3 6.3z',
  monitor: 'M2.5 3.5h11v7h-11zM6 13.5h4M8 10.5v3',
  sliders: 'M2.5 4.5h7M12.5 4.5h1M9.5 3h3v3h-3zM2.5 11.5h1M6.5 11.5h7M3.5 10h3v3h-3z',
  database:
    'M3 4.5c0-1.1 2.2-2 5-2s5 .9 5 2-2.2 2-5 2-5-.9-5-2zM3 4.5v7c0 1.1 2.2 2 5 2s5-.9 5-2v-7M3 8c0 1.1 2.2 2 5 2s5-.9 5-2',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
