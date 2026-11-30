// Hosther sign after the logo on hosther.pl: a square with the letter H (path from
// docs/brand/Hosther-logo-4-_1_.svg) and "HER" running upwards beside it — here both
// white on the brand color — plus the "Hosther Mail" wordmark.

const SIGN_PATH =
  'M0 2500 l0 -2500 2500 0 2500 0 0 2500 0 2500 -2500 0 -2500 0 0 -2500z m1600 655 l0 -425 493 0 492 0 -3 425 -2 425 255 0 255 0 0 -1080 0 -1080 -252 0 -253 0 3 434 c3 427 2 435 -18 446 -13 7 -169 10 -492 8 l-473 -3 -3 -442 -2 -443 -250 0 -250 0 0 1080 0 1080 250 0 250 0 0 -425z'

export function HostherSign({ size = 32 }: { size?: number }) {
  return (
    <svg
      className="hosther-sign"
      width={size}
      height={size}
      viewBox="0 0 500 500"
      aria-hidden="true"
      focusable="false"
    >
      {/* White behind the square, so the H cut out of it is white in both themes. */}
      <rect className="sign-letters" width="500" height="500" />
      <g transform="translate(0,500) scale(0.1,-0.1)">
        <path className="sign-square" d={SIGN_PATH} />
      </g>
      <text
        className="sign-letters sign-her"
        transform="translate(391,359) rotate(-90)"
        textLength="218"
        lengthAdjust="spacingAndGlyphs"
      >
        HER
      </text>
    </svg>
  )
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <div className="logo">
      <HostherSign size={size} />
      <span className="logo-word">
        Hosther <span className="logo-product">Mail</span>
      </span>
    </div>
  )
}
