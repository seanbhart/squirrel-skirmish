/**
 * Offscreen Canvas 2D collision bitmap for terrain.
 * Operates at 1:1 pixel resolution - each pixel is either solid or empty.
 */
export class CollisionMask {
  public readonly width: number;
  public readonly height: number;

  private canvas: OffscreenCanvas;
  private ctx: OffscreenCanvasRenderingContext2D;
  private imageData: ImageData;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.canvas = new OffscreenCanvas(width, height);
    this.ctx = this.canvas.getContext('2d', {
      willReadFrequently: true,
    })! as OffscreenCanvasRenderingContext2D;
    this.imageData = this.ctx.createImageData(width, height);
  }

  /**
   * Set a pixel as solid (alpha = 255) or empty (alpha = 0).
   */
  setPixel(x: number, y: number, solid: boolean): void {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    const idx = (y * this.width + x) * 4;
    // Store as white (255,255,255) for solid, transparent for empty
    const val = solid ? 255 : 0;
    this.imageData.data[idx] = val;
    this.imageData.data[idx + 1] = val;
    this.imageData.data[idx + 2] = val;
    this.imageData.data[idx + 3] = val;
  }

  /**
   * Check if a pixel coordinate is solid terrain.
   */
  isSolid(x: number, y: number): boolean {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) {
      return false;
    }
    const idx = (iy * this.width + ix) * 4 + 3; // alpha channel
    return this.imageData.data[idx] > 0;
  }

  /**
   * Clear a circular area of terrain (set to empty).
   */
  clearCircle(cx: number, cy: number, radius: number): void {
    const r = Math.ceil(radius);
    const r2 = radius * radius;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + r));

    for (let py = y0; py <= y1; py++) {
      const dy = py - cy;
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx;
        if (dx * dx + dy * dy <= r2) {
          const idx = (py * this.width + px) * 4;
          this.imageData.data[idx] = 0;
          this.imageData.data[idx + 1] = 0;
          this.imageData.data[idx + 2] = 0;
          this.imageData.data[idx + 3] = 0;
        }
      }
    }

    // Flush to canvas context
    this.flush();
  }

  /**
   * Scan a column top-to-bottom to find the first solid pixel (surface).
   * Returns the y coordinate of the first solid pixel, or this.height if none found.
   */
  findSurfaceY(x: number): number {
    const ix = Math.round(x);
    if (ix < 0 || ix >= this.width) return this.height;

    for (let y = 0; y < this.height; y++) {
      const idx = (y * this.width + ix) * 4 + 3;
      if (this.imageData.data[idx] > 0) {
        return y;
      }
    }
    return this.height;
  }

  /**
   * Get the raw ImageData for direct read access (e.g., line-of-sight checks).
   */
  getImageData(): ImageData {
    return this.imageData;
  }

  /**
   * Write the current imageData to the offscreen canvas context.
   */
  flush(): void {
    this.ctx.putImageData(this.imageData, 0, 0);
  }

  /**
   * Apply bulk pixel data. Used during initial terrain generation.
   * The provided data should be a Uint8ClampedArray matching width*height*4 length.
   */
  setFromData(data: Uint8ClampedArray): void {
    this.imageData.data.set(data);
    this.flush();
  }
}
