// The redesign uses a flat warm page; this keeps one fixed backdrop behind pages that call it.
export function BackgroundBlobs() {
  return (
    <div
      aria-hidden="true"
      data-background-blobs=""
      className="pointer-events-none fixed inset-0 z-0 bg-warm-white"
      style={{ top: "calc(-1 * env(safe-area-inset-top, 0px))" }}
    />
  );
}
