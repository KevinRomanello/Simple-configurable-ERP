/**
 * The team's logo (Figma: Foundations → Images → E-Agle Logo; the files are in theme/brand, one drawing for light grounds and one for
 * dark ones, chosen by the theme). It is a mask over the colour of the text around it. The eagle alone is decoration beside words; the
 * lockup says the team's name itself.
 */
export const Eagle = ({ className = "" }: { className?: string }) => <span className={`eagle ${className}`} aria-hidden="true" />;

export const Lockup = () => <span className="lockup" role="img" aria-label="E-Agle Trento Racing Team" />;

/** A whole screen that waits, outside the frame of the site (the sign-in check, a public form): the eagle in the middle. */
export const Boot = () => (
  <div className="boot" role="status" aria-label="Loading">
    <Eagle />
  </div>
);
