declare module 'gifenc' {
  export type Palette = number[][]
  const gifenc: {
    quantize(rgba: Uint8Array, maxColors: number, options?: { format?: 'rgb565' | 'rgb444' | 'rgba4444' }): Palette
    applyPalette(rgba: Uint8Array, palette: Palette, format?: 'rgb565' | 'rgb444' | 'rgba4444'): Uint8Array
    GIFEncoder(options?: { auto?: boolean; initialCapacity?: number }): {
      writeFrame(
        index: Uint8Array,
        width: number,
        height: number,
        options?: { palette?: Palette; delay?: number; repeat?: number; transparent?: boolean; transparentIndex?: number },
      ): void
      finish(): void
      bytes(): Uint8Array
    }
  }
  export default gifenc
}
