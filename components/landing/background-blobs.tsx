// Keep decoration on the server without continuous JavaScript animation.
export function BackgroundBlobs() {
  return (
    <div
      aria-hidden="true"
      data-background-blobs=""
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-cream"
      style={{
        top: 'calc(-1 * env(safe-area-inset-top, 0px))',
        paddingTop: 'env(safe-area-inset-top, 0px)'
      }}
    >
      <div
        className="absolute w-[640px] h-[640px] rounded-full blur-[80px] opacity-60 dark:opacity-30 bg-gradient-to-br from-butter via-peach-300 to-coral -top-[240px] -right-[140px]"
      />
      <div
        className="absolute w-[520px] h-[520px] rounded-full blur-[90px] opacity-40 dark:opacity-15 bg-gradient-to-br from-sun to-apricot bottom-[18%] -left-[200px]"
      />
      <div
        className="absolute w-[400px] h-[400px] rounded-full blur-[90px] opacity-35 dark:opacity-15 bg-gradient-to-br from-rose to-peach-300 top-[50%] right-[8%]"
      />
    </div>
  );
}
