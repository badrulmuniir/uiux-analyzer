// "ArcWise" as a card that flips (SPEC.md 3.2). Screen readers get the hidden copy only.
export default function Wordmark({ size = 20 }) {
  return (
    <span className="wordmark wmflip" style={{ fontSize: size }}>
      <span className="sr">ArcWise</span>
      <span className="wi" aria-hidden="true"><span className="wf">ArcWise</span><span className="wb" /></span>
    </span>
  );
}
