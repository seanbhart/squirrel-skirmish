import Matter from 'matter-js';
import { Vec2 } from '../types';

export class PhysicsEngine {
  public engine: Matter.Engine;
  public world: Matter.World;

  constructor() {
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 0.5, scale: 1 },
    });
    this.world = this.engine.world;
  }

  update(dt: number): void {
    // Step the Matter.js simulation forward
    // dt is in seconds, Matter.js expects milliseconds
    Matter.Engine.update(this.engine, dt * 1000);
  }

  addBody(options: Matter.IBodyDefinition): Matter.Body {
    const body = Matter.Bodies.rectangle(
      (options.position?.x as number) ?? 0,
      (options.position?.y as number) ?? 0,
      (options as any).width ?? 32,
      (options as any).height ?? 32,
      options,
    );
    Matter.World.add(this.world, body);
    return body;
  }

  addCircle(x: number, y: number, radius: number, options?: Matter.IBodyDefinition): Matter.Body {
    const body = Matter.Bodies.circle(x, y, radius, options);
    Matter.World.add(this.world, body);
    return body;
  }

  removeBody(body: Matter.Body): void {
    Matter.World.remove(this.world, body);
  }

  /**
   * Simple raycast between two points.
   * Returns the first intersection point with a body, or null if clear.
   */
  raycast(start: Vec2, end: Vec2): { point: Vec2; body: Matter.Body } | null {
    const bodies = Matter.Composite.allBodies(this.world);
    const collisions = Matter.Query.ray(bodies, start, end);
    if (collisions.length === 0) return null;

    // Find the closest collision to the start point
    let closest: { point: Vec2; body: Matter.Body } | null = null;
    let closestDist = Infinity;

    for (const collision of collisions) {
      const body = collision.bodyA ?? collision.bodyB;
      // Approximate intersection as the body position
      const bPos = body.position;
      const dx = bPos.x - start.x;
      const dy = bPos.y - start.y;
      const dist = dx * dx + dy * dy;
      if (dist < closestDist) {
        closestDist = dist;
        closest = { point: { x: bPos.x, y: bPos.y }, body };
      }
    }

    return closest;
  }

  setGravity(x: number, y: number): void {
    this.engine.gravity.x = x;
    this.engine.gravity.y = y;
  }

  destroy(): void {
    Matter.World.clear(this.world, false);
    Matter.Engine.clear(this.engine);
  }
}
