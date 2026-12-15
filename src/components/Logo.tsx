export function Logo({ size = 72 }: { size?: number }) {
  return (
    <img
      src="/logo.png"
      alt="quizmab"
      width={size}
      height={size}
      className="mix-blend-lighten"
      style={{ width: size, height: size }}
    />
  );
}
