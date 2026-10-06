import { PET_SPRITES } from "./art/pets.ts";
import { PET_RANGE, type PetState } from "./art/scene.ts";
import type { PetId } from "./data.ts";

const WALK_SPEED = 8;

/** Moves the kitchen pet: it potters about the floor and sleeps when the chef does. */
export class PetWalker {
  x = 12;
  facingLeft = false;
  walking = false;
  heart?: number;
  private target = 12;
  private wait = 2;

  update(dt: number, id: PetId, asleep: boolean) {
    if (this.heart !== undefined) this.heart += dt;
    if (asleep) {
      this.walking = false;
      return;
    }
    if (this.walking) {
      const step = Math.sign(this.target - this.x) * WALK_SPEED * dt;
      if (Math.abs(this.target - this.x) <= Math.abs(step)) {
        this.x = this.target;
        this.walking = false;
        this.wait = 3 + Math.random() * 8;
      } else {
        this.x += step;
      }
    } else if ((this.wait -= dt) <= 0) {
      const width = PET_SPRITES[id].sprite[0].length;
      this.target = Math.round(PET_RANGE.min + Math.random() * (PET_RANGE.max - width - PET_RANGE.min));
      this.facingLeft = this.target < this.x;
      this.walking = this.target !== this.x;
    }
  }

  pet() {
    this.heart = 0;
  }

  state(id: PetId, asleep: boolean): PetState {
    return { id, x: Math.round(this.x), facingLeft: this.facingLeft, asleep, walking: this.walking, heart: this.heart };
  }
}
