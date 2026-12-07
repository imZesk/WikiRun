import { Injectable } from '@nestjs/common';

// Injectable time source so rules depending on "now" are testable.
@Injectable()
export class clock {
  now(): Date {
    return new Date();
  }
}
