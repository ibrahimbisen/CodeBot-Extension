/**
 * Velm's own mark ("Viewport"): four corner brackets, top-left in blue, the rest in the rail icon colour.
 * Paths come from `velm/assets/logo/mark.svg` (48-unit grid); the view box is cropped to the mark and the
 * stroke is scaled to the rail's 2/24 stroke.
 */
export function VelmRailIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="4 4 40 40"
      fill="none"
      stroke-width="3.33"
      stroke-linecap="square"
      class="velm-rail-icon"
      aria-hidden="true"
      role="presentation"
    >
      <path d="M8 20V8h12" class="velm-rail-icon-accent" />
      <path d="M28 8h12v12M40 28v12H28M20 40H8V28" stroke="currentColor" />
    </svg>
  );
}
