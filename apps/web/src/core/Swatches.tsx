/** The colours of the palette to choose one among, and no choice (`none` says what that means). */
export function Swatches({ colors, value, name, none, onChoose }: { colors: string[]; value: string | null | undefined; name: string; none: string; onChoose: (color: string | null) => void }) {
  return (
    <div className="swatches" role="group" aria-label={`Colours for ${name}`}>
      {colors.map((c) => (
        <button key={c} type="button" className={`swatch-btn c-${c}`} aria-label={c} title={c} aria-pressed={c === value} onClick={() => onChoose(c)} />
      ))}
      <button type="button" className="chip" onClick={() => onChoose(null)}>{none}</button>
    </div>
  );
}
