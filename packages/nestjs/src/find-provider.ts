import type { INestApplication, Type } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

/**
 * Looks a provider up anywhere in the application; undefined when there is none.
 *
 * `app.get()` cannot be used for a lookup that may fail: NestFactory wraps the
 * application so that an exception thrown by one of its methods ends the
 * process (unless `abortOnError` is off) before any `catch` around the call runs.
 * A ModuleRef throws like ordinary code.
 */
export function findProvider<T = unknown>(app: INestApplication, token: string | symbol | Type<T>): T | undefined {
  const moduleRef = app.get(ModuleRef);
  try {
    return moduleRef.get(token, { strict: false });
  } catch {
    return undefined;
  }
}
