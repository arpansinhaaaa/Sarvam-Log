/**
 * Original dithered artwork for the kivi stage: a large crescent moon, a ring
 * sun, two flowers, a sweeping trail and scattered dots rendered as dot-matrix
 * patterns. Created for Sarvam Log in the kivi "dithered naturalism" style;
 * not copied from heykivi.ai.
 *
 * Colours come from the theme tokens (--dither-primary/secondary/tertiary), so
 * the artwork is visible and theme-appropriate in both dark and light modes.
 * Purely decorative: aria-hidden, pointer-events-none, fixed behind content.
 */
export function DitheredArt() {
  return (
    <div className="dither-layer" aria-hidden="true">
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        focusable="false"
      >
        <defs>
          <pattern id="dither-primary" width="5" height="5" patternUnits="userSpaceOnUse">
            <circle cx="1.2" cy="1.2" r="0.9" fill="var(--dither-primary)" />
          </pattern>
          <pattern id="dither-secondary" width="6" height="6" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--dither-secondary)" />
          </pattern>
          <pattern id="dither-tertiary" width="7" height="7" patternUnits="userSpaceOnUse">
            <circle cx="1.8" cy="1.8" r="1.1" fill="var(--dither-tertiary)" />
          </pattern>
        </defs>

        {/* Large crescent moon, upper right. */}
        <path
          d="M 1120 60 A 190 190 0 1 0 1360 300 A 150 150 0 1 1 1120 60 Z"
          fill="url(#dither-primary)"
        />

        {/* Ring sun, upper left. */}
        <circle
          cx="150"
          cy="150"
          r="110"
          fill="none"
          stroke="url(#dither-secondary)"
          strokeWidth="26"
        />

        {/* Large flower, lower left: eight petals around a centre. */}
        <g transform="translate(230 720)">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
            <ellipse
              key={angle}
              cx="0"
              cy="-78"
              rx="34"
              ry="70"
              fill="url(#dither-secondary)"
              transform={`rotate(${angle})`}
            />
          ))}
          <circle cx="0" cy="0" r="30" fill="url(#dither-tertiary)" />
        </g>

        {/* Second flower, lower right. */}
        <g transform="translate(1280 760) scale(0.7)">
          {[0, 60, 120, 180, 240, 300].map((angle) => (
            <ellipse
              key={angle}
              cx="0"
              cy="-70"
              rx="30"
              ry="62"
              fill="url(#dither-primary)"
              transform={`rotate(${angle})`}
            />
          ))}
          <circle cx="0" cy="0" r="26" fill="url(#dither-tertiary)" />
        </g>

        {/* Sweeping trail across the lower stage. */}
        <path
          d="M 560 840 C 760 700 900 880 1060 740 C 1160 650 1260 700 1400 600"
          fill="none"
          stroke="url(#dither-primary)"
          strokeWidth="30"
          strokeLinecap="round"
        />

        {/* Scattered small dots for depth. */}
        <g fill="url(#dither-tertiary)">
          <circle cx="420" cy="160" r="8" />
          <circle cx="520" cy="250" r="5" />
          <circle cx="860" cy="110" r="6" />
          <circle cx="1340" cy="520" r="7" />
          <circle cx="760" cy="560" r="5" />
          <circle cx="120" cy="430" r="6" />
          <circle cx="980" cy="420" r="4" />
        </g>
      </svg>
    </div>
  );
}
