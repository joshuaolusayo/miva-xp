import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';

/**
 * Coerces empty-string form fields to `null` before validation runs, so
 * optional DTO fields (e.g. an untouched "description" input) don't trip
 * `class-validator` decorators that expect either a real value or absence
 * of the key entirely.
 */
@Injectable()
export class EmptyStringToNullPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type !== 'body' || value === null || typeof value !== 'object') {
      return value;
    }
    return this.strip(value as Record<string, unknown>);
  }

  private strip(input: Record<string, unknown>): Record<string, unknown> {
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input)) {
      if (val === '') {
        output[key] = null;
      } else if (val && typeof val === 'object' && !Array.isArray(val)) {
        output[key] = this.strip(val as Record<string, unknown>);
      } else {
        output[key] = val;
      }
    }
    return output;
  }
}
