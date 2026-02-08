import { Container, Sprite, Texture, Graphics } from 'pixi.js';
import { CollisionMask } from './CollisionMask';
import { generateTerrain, isLavaMap, TerrainGenerationResult } from './TerrainGenerator';
import { buildTerrainDecorations } from './TerrainDecorator';
import { MapType } from '../types';

/**
 * Manages the dual-layer terrain system:
 * - Visual layer: PixiJS Sprite created from Canvas pixel data
 * - Collision layer: offscreen CollisionMask for physics queries
 *
 * Both layers are kept in sync when terrain is destroyed.
 */
export class TerrainManager {
  public readonly width: number;
  public readonly height: number;
  public readonly waterLevel: number;

  /** The resolved map type after generation (may differ from input if Random was chosen). */
  public resolvedMapType: MapType = MapType.RollingMeadow;

  private container: Container;
  private terrainSprite!: Sprite;
  private decorationsContainer: Container | null = null;
  private collisionMask: CollisionMask;

  // Regular HTMLCanvasElement so PixiJS Texture.from() can read it
  private visualCanvas: HTMLCanvasElement;
  private visualCtx: CanvasRenderingContext2D;
  private visualImageData!: ImageData;

  constructor(width: number, height: number, waterLevel: number) {
    this.width = width;
    this.height = height;
    this.waterLevel = waterLevel;
    this.container = new Container();
    this.collisionMask = new CollisionMask(width, height);

    this.visualCanvas = document.createElement('canvas');
    this.visualCanvas.width = width;
    this.visualCanvas.height = height;
    this.visualCtx = this.visualCanvas.getContext('2d', {
      willReadFrequently: true,
    })!;
  }

  /**
   * Generate the default terrain using procedural generation.
   */
  generateDefault(seed?: number, mapType?: MapType): void {
    const result: TerrainGenerationResult = generateTerrain(this.width, this.height, seed, mapType);
    this.resolvedMapType = result.resolvedMapType;

    // Set up collision mask
    this.collisionMask.setFromData(result.collisionData);

    // Set up visual canvas
    this.visualImageData = new ImageData(
      result.visualData,
      this.width,
      this.height,
    );
    this.visualCtx.putImageData(this.visualImageData, 0, 0);

    // Create PixiJS sprite from canvas
    this.rebuildSprite();

    // Build surface decorations (grass, props, rock details)
    this.decorationsContainer = buildTerrainDecorations(
      this.collisionMask,
      this.resolvedMapType,
      this.waterLevel,
    );
    this.container.addChild(this.decorationsContainer);
  }

  /**
   * Carve a circular hole in the terrain (explosion crater).
   * Updates both the visual layer and the collision mask.
   */
  carveCircle(cx: number, cy: number, radius: number): void {
    // Update collision mask
    this.collisionMask.clearCircle(cx, cy, radius);

    // Update visual layer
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
          this.visualImageData.data[idx] = 0;
          this.visualImageData.data[idx + 1] = 0;
          this.visualImageData.data[idx + 2] = 0;
          this.visualImageData.data[idx + 3] = 0;
        }
      }
    }

    // Add a dark edge ring around the crater for visual polish
    const outerR2 = (radius + 2) * (radius + 2);
    const ox0 = Math.max(0, Math.floor(cx - r - 2));
    const ox1 = Math.min(this.width - 1, Math.ceil(cx + r + 2));
    const oy0 = Math.max(0, Math.floor(cy - r - 2));
    const oy1 = Math.min(this.height - 1, Math.ceil(cy + r + 2));

    for (let py = oy0; py <= oy1; py++) {
      const dy = py - cy;
      for (let px = ox0; px <= ox1; px++) {
        const dx = px - cx;
        const dist2 = dx * dx + dy * dy;
        // Only color the ring between radius and radius+2
        if (dist2 > r2 && dist2 <= outerR2) {
          const idx = (py * this.width + px) * 4;
          // Only darken existing solid pixels
          if (this.visualImageData.data[idx + 3] > 0) {
            // Scorched earth edge: darken existing color
            this.visualImageData.data[idx] = Math.max(
              0,
              this.visualImageData.data[idx] - 40,
            );
            this.visualImageData.data[idx + 1] = Math.max(
              0,
              this.visualImageData.data[idx + 1] - 40,
            );
            this.visualImageData.data[idx + 2] = Math.max(
              0,
              this.visualImageData.data[idx + 2] - 40,
            );
          }
        }
      }
    }

    // Re-apply to canvas and rebuild sprite
    this.visualCtx.putImageData(this.visualImageData, 0, 0);
    this.rebuildSprite();
  }

  /**
   * Find the y-coordinate of the terrain surface at a given x position.
   * Scans top-to-bottom for the first solid pixel.
   * Returns the height value (or map height if no terrain found).
   */
  findSurfaceY(x: number): number {
    return this.collisionMask.findSurfaceY(x);
  }

  /**
   * Check if a specific pixel is solid terrain.
   */
  isSolid(x: number, y: number): boolean {
    return this.collisionMask.isSolid(x, y);
  }

  /**
   * Get the PixiJS display object for adding to the stage.
   */
  getDisplayObject(): Container {
    return this.container;
  }

  /**
   * Add a semi-transparent water plane to the given container.
   * Uses lava colors for Volcanic Caldera maps.
   */
  addWaterToContainer(container: Container): void {
    const water = new Graphics();
    const waterHeight = this.height - this.waterLevel;

    const useLava = isLavaMap(this.resolvedMapType);
    const bodyColor = useLava ? 0xcc3300 : 0x2196f3;
    const bodyAlpha = useLava ? 0.50 : 0.45;
    const surfColor = useLava ? 0xff6600 : 0x64b5f6;
    const surfAlpha = useLava ? 0.75 : 0.7;

    water
      .rect(0, this.waterLevel, this.width, waterHeight)
      .fill({ color: bodyColor, alpha: bodyAlpha });

    // Add a lighter surface line
    water
      .rect(0, this.waterLevel, this.width, 3)
      .fill({ color: surfColor, alpha: surfAlpha });

    container.addChild(water);
  }

  /**
   * Get the terrain decorations container (grass, props, rock details).
   * Returns null if terrain hasn't been generated yet.
   */
  getDecorationsContainer(): Container | null {
    return this.decorationsContainer;
  }

  /**
   * Get the collision mask for direct access (e.g., line-of-sight).
   */
  getCollisionMask(): CollisionMask {
    return this.collisionMask;
  }

  /**
   * Rebuild the PixiJS sprite from the current visual canvas state.
   */
  private rebuildSprite(): void {
    if (this.terrainSprite) {
      // Texture already exists — tell PixiJS the source canvas changed
      this.terrainSprite.texture.source.update();
    } else {
      // First time — create the sprite
      const texture = Texture.from({ resource: this.visualCanvas, alphaMode: 'premultiply-alpha-on-upload' });
      this.terrainSprite = new Sprite(texture);
      this.container.addChild(this.terrainSprite);
    }
  }
}
