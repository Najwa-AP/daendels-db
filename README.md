# DaendelsDB

> A lightweight educational key-value database engine built from scratch using pure Node.js.

DaendelsDB is a learning project that explores how a simple database engine works internally without relying on third-party libraries. It focuses on in-memory storage, append-only persistence, snapshot recovery, transaction management, and secondary indexing.

Inspired by **Herman Willem Daendels** and the historic **Great Post Road (Jalan Raya Pos)**, the project uses a historical theme where database operations are represented through the language of road construction and administration.

## Why DaendelsDB?

DaendelsDB was developed as a software engineering learning project to understand the internal mechanisms behind database engines.

Rather than relying on an existing database system, its core functionality is implemented from scratch using Node.js built-in modules. The project explores how records are stored, modified, recovered, indexed, and managed through a modular architecture.

The primary goal is educational: understanding database internals and practicing software engineering principles rather than providing a production-ready database system.

---

## Features

### Core Engine

- In-memory key-value storage using JavaScript `Map`
- Namespace-based data organization
- Collection-based storage abstraction
- Record creation, retrieval, updating, and deletion
- Input and value type validation
- Primitive value and JSON object/array parsing through the CLI
- Query filtering and prefix-based search
- Secondary indexing for faster field-based lookups
- Modular error, success, and warning message system

### Persistence

- Append-only operation logging using JSON Lines (JSONL)
- Collection- and namespace-aware log records
- Snapshot serialization and persistence
- Snapshot-based startup recovery
- Append-log recovery
- Log compaction

### Transaction Management

- In-memory transaction support
- Transaction operation buffering
- Commit and rollback operations
- Storage and index state restoration during rollback

**Note:** Transactions are implemented as an educational in-memory mechanism. They do not provide full ACID guarantees or crash-safe transaction recovery.

### Secondary Index

DaendelsDB supports secondary indexes that map object field values to their corresponding record keys.

For example, given these records:

```json
{
  "soldier:1": {
    "name": "Daendels",
    "rank": "general"
  },
  "soldier:2": {
    "name": "Raffles",
    "rank": "general"
  },
  "soldier:3": {
    "name": "Crozier",
    "rank": "captain"
  }
}
```

Creating an index on the `rank` field allows records to be retrieved using:

```text
CREATE_INDEX rank
FIND_INDEX rank general
```

The index is maintained when records are created, updated, or deleted.

---

## Persistence Architecture

DaendelsDB uses a hybrid persistence strategy combining in-memory storage, append-only logging, and snapshots.

### Normal Operations

```text
In-Memory Map
     |
     v
Append-Only Log
     |
     v
daendels.log
```

### Transactions

```text
BEGIN
  |
  v
Database Operations
  |
  v
Transaction Log Buffer
  |
  +------ ROLLBACK
  |          |
  |          v
  |     Restore Previous State
  |
  +------ COMMIT
             |
             v
       Append Operations
       to daendels.log
```

### Snapshot and Recovery

Snapshots provide a serialized representation of the database state, while the append-only log records subsequent operations.

During startup, DaendelsDB loads the snapshot first and then replays the append-only log to restore the latest available state.

The `COMPACT` operation saves a new snapshot and clears the existing append log.

---

## Storage Files

| File | Purpose |
|---|---|
| `daendels.log` | Append-only operation log for persistence and recovery |
| `snapshot.json` | Serialized database state used for startup recovery |

---

## Architecture

```text
CLI
 |
 v
Command Parser
 |
 v
Validation Layer
 |
 v
DaendelsDB Engine
 |
 +-- Namespace Manager
 |      |
 |      +-- Collection Manager
 |               |
 |               +-- In-Memory Map
 |
 +-- Query Engine
 |
 +-- Secondary Index Manager
 |
 +-- Transaction Manager
 |      |
 |      +-- Transaction Log Buffer
 |
 +-- Snapshot Manager
 |      |
 |      +-- snapshot.json
 |
 +-- Append Log Manager
        |
        +-- daendels.log
```

---

## Data Hierarchy

DaendelsDB organizes records using namespaces and collections.

```text
Namespace
   |
   +-- Collection
          |
          +-- Key
                |
                +-- Value
```

Example:

```text
military
 |
 +-- forts
 |     |
 |     +-- anyer     -> west
 |     +-- batavia   -> headquarters
 |
economy
 |
 +-- taxes
       |
       +-- vat      -> 11
       +-- income   -> 5000
```

This structure provides logical separation between groups of collections and their records.

---

## Project Structure

```text
daendels-db/
|
+-- index.js
+-- daendels.log
+-- snapshot.json
+-- package.json
+-- README.md
|
+-- src/
    |
    +-- cli/
    |    +-- cli.js
    |
    +-- database/
    |    +-- DaendelsDB.js
    |
    +-- messages/
         +-- error.js
         +-- success.js
         +-- warning.js
```

---

## Available Commands

| Command | Description |
|---|---|
| `BUILD <key> <value>` | Create or update a record |
| `INSPECT <key>` | Retrieve a record by key |
| `DEMOLISH <key>` | Delete a record |
| `SURVEY` | Display records in the active collection |
| `RECON <key> <operator> <value>` | Compare a record value using a comparison operator |
| `FIND <prefix>` | Search for records by key prefix |
| `REPORT` | Display database statistics |
| `USE_NAMESPACE <name>` | Switch the active namespace |
| `NAMESPACES` | List available namespaces |
| `USE_COLLECTION <name>` | Switch the active collection |
| `COLLECTIONS` | List available collections |
| `CREATE_COLLECTION <name>` | Create a collection |
| `HAS_COLLECTION <name>` | Check whether a collection exists |
| `DROP_COLLECTION <name>` | Delete a collection |
| `CREATE_INDEX <field>` | Create a secondary index |
| `FIND_INDEX <field> <value>` | Find records using a secondary index |
| `DROP_INDEX <field>` | Remove a secondary index |
| `BEGIN` | Start a transaction |
| `COMMIT` | Commit the active transaction |
| `ROLLBACK` | Roll back the active transaction |
| `SNAPSHOT` | Save the current database state |
| `COMPACT` | Save a snapshot and clear the append log |
| `HELP` | Display available commands |
| `EXIT` | Close DaendelsDB |

### RECON Operators

The `RECON` command supports the following comparison operators:

| Operator | Description |
|---|---|
| `=` | Strict equality |
| `==` | Strict equality |
| `!=` | Inequality |
| `>` | Greater than |
| `<` | Less than |
| `>=` | Greater than or equal to |
| `<=` | Less than or equal to |

---

## Development Roadmap

### Version 0.1
- [x] BUILD
- [x] INSPECT
- [x] Startup Recovery

### Version 0.2
- [x] DEMOLISH
- [x] SURVEY
- [x] Database reporting

### Version 0.3
- [x] Interactive CLI
- [x] HELP
- [x] EXIT

### Version 0.4
- [x] Validation helpers
- [x] Centralized message modules
- [x] Error handling helper

### Version 0.5
- [x] Key validation
- [x] Value type validation
- [x] Multiple value types

### Version 0.6
- [x] CLI value parsing
- [x] Snapshot persistence
- [x] Log compaction

### Version 0.7
- [x] Collection abstraction
- [x] Snapshot serialization
- [x] Collection-aware append logging
- [x] Collection CLI commands
- [x] Namespace support

### Version 0.8
- [x] Query filtering
- [x] Prefix search
- [x] Collection management API

### Version 0.9
- [x] Transaction support
- [x] Transaction log buffering
- [x] Commit and rollback

### Version 1.0
- [x] Secondary index
- [x] Final CLI Integration
- [x] Persistence and Recovery Validation
- [x] Feature Testing

---

## Design Goals

- Understand database engine internals
- Practice clean architecture and modular software design
- Separate the database engine from the presentation layer
- Implement core functionality using Node.js built-in modules
- Explore append-only storage and persistence mechanisms
- Understand snapshot-based recovery and log compaction
- Learn transaction management concepts
- Explore basic query processing and secondary indexing

---

## Technologies

- JavaScript
- Node.js
- CommonJS Modules
- `fs`
- `path`
- `readline`

No third-party dependencies are used.

---

## Project Status

DaendelsDB is an educational database engine developed to explore fundamental database concepts through hands-on implementation.

Version 1.0 includes secondary indexing alongside the core storage, persistence, recovery, and transaction mechanisms.

The project is considered a completed learning project, with configuration files, automated unit tests, and benchmarking remaining as potential future improvements.

---

## License

This project was created for educational and study purposes.