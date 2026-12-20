export function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden="true">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 512 512"
        width="100%"
        height="100%"
        focusable="false"
      >
        <path
          d="M 104 366 V 146 H 178 C 216 146 240 170 240 206 C 240 242 216 266 178 266 H 104"
          fill="none"
          stroke="var(--text-primary)"
          strokeWidth={38}
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path
          d="M 244 294 H 274 L 292 328 L 324 174 L 356 366 L 382 266 L 400 294 H 416"
          fill="none"
          stroke="var(--accent-forest)"
          strokeWidth={26}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="418" cy="294" r="16" fill="var(--accent-forest)" />
      </svg>
    </div>
  );
}
