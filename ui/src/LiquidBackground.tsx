// Fondo fijo de manchas de color difuminadas. El glass necesita color detrás para notarse;
// como el fondo ya está difuminado, las tarjetas pueden ser translúcidas sin blur propio.
export function LiquidBackground() {
  return (
    <div className="liquid-bg" aria-hidden="true">
      <span className="blob blob-a" />
      <span className="blob blob-b" />
      <span className="blob blob-c" />
    </div>
  )
}
