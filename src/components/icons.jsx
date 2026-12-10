const P = {
  library: (
    <>
      <path d="M4 4.5v15M9 4.5v15" />
      <path d="M13.2 6.2l3.6-1 3.3 13.3-3.6 1z" />
      <path d="M3 4.5h7M3 19.5h7" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  barcode: (
    <>
      <path d="M3 5v14M6.5 5v14M10 5v14M14 5v14M17 5v14M21 5v14" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.3-2h6l1.3 2h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
      <circle cx="12" cy="13" r="3.3" />
    </>
  ),
  shelf: (
    <>
      <path d="M3 21h18M3 11.5h18M5 21V3.5M19 21V3.5" />
      <path d="M8 11.5V7M11 11.5V6M14 11.5V8" />
      <path d="M8 21v-5M11 21v-6M14 21v-4.5" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  trash: (
    <>
      <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7" />
    </>
  ),
  pencil: <path d="M4 20l1-4L16.5 4.5a1.8 1.8 0 0 1 2.5 0l.5.5a1.8 1.8 0 0 1 0 2.5L8 19zM14.5 6.5l3 3" />,
  upload: <path d="M12 16V4.5M7.5 9L12 4.5 16.5 9M5 19.5h14" />,
  download: <path d="M12 4.5V16M7.5 11.5L12 16l4.5-4.5M5 19.5h14" />,
  flip: (
    <>
      <path d="M4.5 9.5A8 8 0 0 1 18.8 7.2L20 9" />
      <path d="M20 4.5V9h-4.5" />
      <path d="M19.5 14.5A8 8 0 0 1 5.2 16.8L4 15" />
      <path d="M4 19.5V15h4.5" />
    </>
  ),
  bolt: <path d="M13 3L5.5 13H11l-1 8 7.5-10H12z" />,
  wand: (
    <>
      <path d="M5 19L16 8" />
      <path d="M14 6l4 4" />
      <path d="M18.5 3v3M17 4.5h3M7 4v2.5M5.75 5.25h2.5M20 14v2.5M18.75 15.25h2.5" />
    </>
  ),
  grip: (
    <>
      <circle cx="9" cy="6" r="1" />
      <circle cx="15" cy="6" r="1" />
      <circle cx="9" cy="12" r="1" />
      <circle cx="15" cy="12" r="1" />
      <circle cx="9" cy="18" r="1" />
      <circle cx="15" cy="18" r="1" />
    </>
  ),
  chevron: <path d="M6.5 9.5L12 15l5.5-5.5" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4l9 15.5H3z" />
      <path d="M12 10v4.5M12 17.5h.01" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4 17l5-4.5 3.5 3L16 12l4.5 4.5" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.5" />
      <path d="M15.5 8.5v-3a1.5 1.5 0 0 0-1.5-1.5H6a1.5 1.5 0 0 0-1.5 1.5V14A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  stamp: (
    <>
      <path d="M9 14h6l1.5 4h-9zM10 14c0-2 .5-3 .5-4.5a1.5 1.5 0 1 1 3 0C13.5 11 14 12 14 14M6.5 21h11" />
    </>
  ),
};

export function Icon({ name, size = 20, class: cls, ...rest }) {
  return (
    <svg
      class={cls}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {P[name]}
    </svg>
  );
}

/** Marca do app: lombada de livro com fita marcadora. */
export function Logo({ size = 28 }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <rect x="5" y="3" width="19" height="26" rx="2.2" fill="var(--ink)" />
      <rect x="8" y="3" width="1.6" height="26" fill="var(--paper)" opacity=".18" />
      <path d="M17.5 3h4.6v13.2l-2.3-2.2-2.3 2.2z" fill="var(--accent)" />
      <path d="M12 21.5h8.5M12 24.5h6" stroke="var(--paper)" stroke-width="1.4" stroke-linecap="round" opacity=".7" />
    </svg>
  );
}
