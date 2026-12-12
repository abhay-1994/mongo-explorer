import 'reflect-metadata';
import { MongoExplorerModule } from '@mongo-explorer/nestjs';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule);

// Like SwaggerModule.setup(): one call, and the UI is served by this application.
// The database connection is the one MongooseModule.forRoot() registered.
MongoExplorerModule.setup('mongo-explorer', app, {
  // Never sent to the browser, and cannot be filtered or sorted on.
  redactFields: ['passwordHash'],
  // Not listed and not reachable.
  excludeCollections: ['sessions'],
});

const port = Number(process.env.PORT ?? 3000);
await app.listen(port);
new Logger('Example').log(`API on http://localhost:${port}, Mongo Explorer on http://localhost:${port}/mongo-explorer`);
