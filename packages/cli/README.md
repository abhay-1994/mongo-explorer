# @mongo-explorer/cli

View MongoDB collections and documents in your browser, straight from a connection string.

```sh
npx @mongo-explorer/cli mongodb://localhost:27017/shop
```

```
  Database   shop on localhost:27017
  Open       http://127.0.0.1:8017
```

Open the address it prints. You can browse the collections, filter, sort and page through their documents, and open any document in full. It only reads; it never changes data. Ctrl+C stops it.

## Install

```sh
npm install -g @mongo-explorer/cli
mongo-explorer mongodb://localhost:27017/shop
```

It needs Node.js 20.19 or newer.

## Options

| Option | Default | |
| --- | --- | --- |
| `-d`, `--database` | from the connection string | Database to browse |
| `-p`, `--port` | `8017` | Port to serve on |
| `-H`, `--host` | `127.0.0.1` | Address to listen on |
| `--redact` | | Field paths to hide, comma-separated |
| `--exclude` | | Collections to hide, comma-separated |
| `--include` | | Show only these collections, comma-separated |
| `-h`, `--help` | | Show the help |
| `-v`, `--version` | | Show the version |

The connection string can also be set in the `MONGODB_URI` environment variable. If it does not name a database and `--database` is not given, the command lists the databases on the server and stops.

## Examples

```sh
# A database on an Atlas cluster, on another port
mongo-explorer "mongodb+srv://user:secret@cluster.example.net" --database shop --port 9000

# Hide sensitive fields and a whole collection
mongo-explorer mongodb://localhost/shop --redact passwordHash,profile.ssn --exclude sessions

# Keep the password out of the shell history
MONGODB_URI="mongodb://user:secret@db.internal/shop" mongo-explorer
```

## License

MIT © Anoop M D
