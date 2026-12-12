# NestJS API example

A small shop API built with NestJS and Mongoose, with Mongo Explorer mounted at `/mongo-explorer`. The whole integration is the `MongoExplorerModule.setup()` call in [src/main.ts](src/main.ts).

## Run it

From the repository root:

```sh
npm install
npm run example:db   # MongoDB in Docker, on localhost:27027
npm run example      # builds the packages and this application, then starts it
```

Then open http://localhost:3000/mongo-explorer.

On first start the application seeds an empty database with 120 customers, 20 products, 600 orders and 20 sessions. The data is the same on every machine.

## Things to try

- Open `orders` and filter with `{ status: "shipped" }`, then click the `placedAt` column to sort.
- Open `products`: `price` is a Decimal128 and `barcode` a 64-bit integer, and both are shown exactly.
- Open `customers`: `passwordHash` shows as redacted, and `{ passwordHash: { $gt: "a" } }` is refused.
- `sessions` exists in the database but is excluded, so it is not listed and `#/c/sessions` finds nothing.
- Open a document and use **Copy link**: the address reopens the same document.

## Settings

| Variable | Default |
| --- | --- |
| `MONGODB_URI` | `mongodb://127.0.0.1:27027/mongo_explorer_example` |
| `PORT` | `3000` |

Stop the database with `npm run db:down -w nestjs-api-example`. Add `-- --volumes` to also delete its data.
