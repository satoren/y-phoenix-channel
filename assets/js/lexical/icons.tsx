import React from "react";

const icons = {
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
  italic: "M10 5h8M6 19h8M14 5l-4 14",
  underline: "M7 4v7a5 5 0 0 0 10 0V4M5 20h14",
  strikethrough:
    "M4 12h16M17 7.5C16.5 5.5 14.5 4 12 4 9 4 7 5.5 7 8c0 1.8 1 3 2.5 4M7 16.5C7.5 18.5 9.5 20 12 20c3 0 5-1.5 5-4 0-1.7-.8-3-2-4",
  code: "m8 7-5 5 5 5M16 7l5 5-5 5",
  highlight: "m9 14 8.5-8.5 3 3L12 17l-4 1zM4 21h16",
  link: "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.3 1.3M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.3-1.3",
  bullet: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  number:
    "M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 15.5c0-2 3-2 3 0 0 1.2-3 2-3 3.5h3",
  check: "m3 6 1.5 1.5L7.5 4.5M3 16l1.5 1.5 3-3M11 6h9M11 16h9",
  left: "M4 6h16M4 12h10M4 18h13",
  center: "M4 6h16M7 12h10M5.5 18h13",
  right: "M4 6h16M10 12h10M7 18h13",
  image:
    "M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 17l5-5 4 4 2.5-2.5L20 18M15 8.5h.01",
  table: "M4 5h16v14H4zM4 10h16M4 14.5h16M12 5v14",
  rule: "M3 12h18M7 6h10M7 18h10",
};

export type IconName = keyof typeof icons;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
