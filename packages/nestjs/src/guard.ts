import type { CanActivate, INestApplication, Type } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { findProvider } from './find-provider.js';
import type { MongoExplorerGuard } from './options.js';

/** Resolves to true when the request may proceed. May write its own response and return false. */
export type GuardRunner = (request: unknown, response: unknown) => Promise<boolean>;

/** What guards see as the "controller" and "handler" of explorer requests. */
class MongoExplorerRoute {}
function mongoExplorerHandler() {}

const isGuardInstance = (guard: unknown): guard is CanActivate =>
  typeof guard === 'object' && guard !== null && typeof (guard as CanActivate).canActivate === 'function';

const isGuardClass = (guard: unknown): guard is Type<CanActivate> =>
  typeof guard === 'function' && typeof guard.prototype?.canActivate === 'function';

function resolveGuardClass(app: INestApplication, guardClass: Type<CanActivate>): CanActivate {
  const provided = findProvider(app, guardClass);
  if (provided) return provided;
  // Not a provider. A guard without dependencies can simply be constructed.
  if (guardClass.length === 0) return new guardClass();
  throw new Error(
    `Mongo Explorer: guard ${guardClass.name} has dependencies but is not a provider in the application. ` +
      "Add it to a module's providers, or pass an instance.",
  );
}

/** Guards may answer with a boolean, a promise or an RxJS observable. */
function settle(result: unknown): Promise<boolean> {
  const observable = result as { subscribe?: (observer: object) => unknown };
  if (typeof observable?.subscribe === 'function') {
    return new Promise((resolve, reject) => {
      let allowed = false;
      observable.subscribe!({
        next: (value: unknown) => (allowed = Boolean(value)),
        error: reject,
        complete: () => resolve(allowed),
      });
    });
  }
  return Promise.resolve(result).then(Boolean);
}

export function createGuardRunner(app: INestApplication, guard: MongoExplorerGuard | undefined): GuardRunner {
  if (guard === undefined) return async () => true;

  if (isGuardClass(guard) || isGuardInstance(guard)) {
    const instance = isGuardClass(guard) ? resolveGuardClass(app, guard) : guard;
    return (request, response) => {
      const context = new ExecutionContextHost([request, response, () => {}], MongoExplorerRoute, mongoExplorerHandler);
      return settle(instance.canActivate(context));
    };
  }

  if (typeof guard === 'function') {
    return (request, response) => settle(guard(request, response));
  }

  throw new Error('Mongo Explorer: `guard` must be a function, a guard instance or a guard class.');
}
