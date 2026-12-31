/** A badge's words, its arrow said as "up" or "down": read out as it is, it is "black up-pointing triangle". */
export function BadgeText({ text }: { text: string }) {
  const said = { "▲": "up", "▼": "down" }[text[0]!];
  if (!said) return text;
  return (
    <>
      <span aria-hidden="true">{text[0]}</span>
      <span className="sr-only">{said}</span>
      {text.slice(1)}
    </>
  );
}
