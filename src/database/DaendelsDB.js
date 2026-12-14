const fs = require("fs");
const path = require("path");
const ERROR = require("../messages/error");
const WARNING = require("../messages/warning");

const ACTIONS = {
    BUILD: "BUILD",
    DEMOLISH: "DEMOLISH",
    CREATE_COLLECTION: "CREATE_COLLECTION",
    DROP_COLLECTION: "DROP_COLLECTION",
    CREATE_INDEX: "CREATE_INDEX",
    DROP_INDEX: "DROP_INDEX",
};

const ALLOWED_VALUE_TYPES = [
    "string",
    "number",
    "boolean",
    "object",
];

class DaendelsDB {
    constructor(
        filepath = "daendels.log",
        snapshotFilePath = "snapshot.json"
    ) {
        this.storage = new Map();
        this.indexes = new Map();

        this.currentNamespace = "default";
        this.currentCollection = "default";

        this.transactionSnapshot = null;
        this.transactionLog = [];

        this.logFilePath = path.resolve(filepath);
        this.snapshotFilePath = path.resolve(snapshotFilePath);
        
        this._loadSnapshot();
        this._loadFromDisk();
        this._rebuildIndexes();

        this._getCurrentCollection();
    }

    // private method for restore data from snapshot
    _loadSnapshot() {
        if (!fs.existsSync(this.snapshotFilePath)) {
            return;
        }

        const fileContent = fs.readFileSync(
            this.snapshotFilePath,
            "utf-8"
        );

        if (!fileContent.trim()) {
            return;
        }

        // turn JSON into Object
        const snapshot = JSON.parse(fileContent);

        // turn Object into Map
        this.storage = new Map();

        for (const [namespaceName, namespace] of Object.entries(snapshot.data)) {
            const namespaceMap = new Map();

            for (const [collectionName, collection] of Object.entries(namespace)) {
                namespaceMap.set(
                    collectionName,
                    new Map(Object.entries(collection))
                );
            }
            this.storage.set(namespaceName, namespaceMap);
        }

        this.indexes = new Map();

        for (const index of snapshot.indexes) {
            this._createIndexStorage(
                index.namespace,
                index.collection,
                index.field
            );
        }
    }

    // private method for saving data into snapshot
    _saveSnapshot() {
        const snapshot = {
            data: {},
            indexes: [],
        };

        for (const [namespaceName, namespace] of this.storage.entries()) {
            snapshot.data[namespaceName] = {};

            for (const [collectionName, collection] of namespace.entries()) {
                snapshot.data[namespaceName][collectionName] = 
                    Object.fromEntries(collection);
            }
        }

        for (const [namespaceName, namespaceIndexes] of this.indexes) {
            for (const [collectionName, collectionIndexes] of namespaceIndexes) {
                for (const field of collectionIndexes.keys()) {
                    snapshot.indexes.push({
                        namespace: namespaceName,
                        collection: collectionName,
                        field
                    });
                }
            }
        }

        fs.writeFileSync(
            this.snapshotFilePath,
            JSON.stringify(snapshot, null, 2), 
            "utf-8"
        );
    }

    // for restore data from file
    _loadFromDisk() {
        if (!fs.existsSync(this.logFilePath)) {
            // if not exist, create one
            fs.writeFileSync(this.logFilePath, "", "utf-8");
            return;
        }

        // read all content of log file
        const fileContent = fs.readFileSync(this.logFilePath, "utf-8");
        const lines = fileContent.split(/\r?\n/);

        for (const line of lines) {
            if (!line.trim()) continue; // ignoring empty lines
            
            try {
                const entry = JSON.parse(line);
                const collection = this._getCollection(
                    entry.namespace,
                    entry.collection
                );
                
                if (entry.action === ACTIONS.BUILD) {
                    collection.set(entry.key, entry.value);
                } else if (entry.action === ACTIONS.DEMOLISH) {
                    collection.delete(entry.key);
                } else if (entry.action === ACTIONS.CREATE_COLLECTION) {
                    this._getNamespace(entry.namespace).set(entry.collection, new Map());
                } else if (entry.action === ACTIONS.DROP_COLLECTION) {
                    const namespace = this._getNamespace(entry.namespace);

                    namespace.delete(entry.collection);
                } else if (entry.action === ACTIONS.CREATE_INDEX) {
                    this._createIndexStorage(
                        entry.namespace,
                        entry.collection,
                        entry.key
                    );
                } else if (entry.action == ACTIONS.DROP_INDEX) {
                    const namespaceIndexes = this.indexes.get(
                        entry.namespace
                    );

                    const collectionIndexes = namespaceIndexes?.get(
                        entry.collection
                    );

                    collectionIndexes?.delete(entry.key);
                }
            } catch (err) {
                console.warn(
                    `${WARNING.CORRUPTED_LOG(line)}`
                );
            }
        }
    }

    // rebuild index after restart
    _rebuildIndexes() {
        const indexDefinitions = [];

        for (const [namespaceName, namespaceIndexes] of this.indexes) {
            for (const [collectionName, collectionIndexes] of namespaceIndexes) {
                for (const field of collectionIndexes.keys()) {
                    indexDefinitions.push({
                        namespace: namespaceName,
                        collection: collectionName,
                        field,
                    });
                }
            }
        }

        this.indexes = new Map();

        for (const index of indexDefinitions) {
            const namespace = this.storage.get(index.namespace);

            if (!namespace) {
                continue;
            }

            const collection = namespace.get(index.collection);

            if (!collection) {
                continue;
            }

            this._createIndexStorage(
                index.namespace,
                index.collection,
                index.field
            );

            for (const [key, value] of collection.entries()) {
                const fieldValue = this._getIndexedValue(
                    value,
                    index.field
                );

                if (fieldValue === undefined) {
                    continue;
                }

                if (!this._isValidIndexValue(fieldValue)) {
                    continue;
                }

                this._addToIndex(
                    index.namespace,
                    index.collection,
                    index.field,
                    key,
                    fieldValue
                );
            }
        }
    }

    // private method for write data to file
    _appendLog(action, namespace, collection, key, value) { 
        const entry = {
            action,
            namespace,
            collection,
            key,
            timestamp: new Date().toISOString(),
        };

        if (value !== undefined) {
            entry.value = value;
        }

        const logEntry = JSON.stringify(entry) + "\n";

        fs.appendFileSync(this.logFilePath, logEntry, "utf-8");
    }

    // append log for transaction
    _appendTransactionLog(action, namespace, collection, key, value) {
        const entry = {
            action,
            namespace,
            collection,
            key,
            timestamp: new Date().toISOString(),
        };

        if (value !== undefined) {
            entry.value = value;
        }

        this.transactionLog.push(entry);
    }

     // method for handling all append log method
    _appendOperation(action, namespace, collection, key, value) {
        if (this.transactionSnapshot !== null) {
            this._appendTransactionLog(
                action, 
                namespace, 
                collection, 
                key, 
                value
            );
        } else {
            this._appendLog(
                action, 
                namespace, 
                collection, 
                key, 
                value
            );
        }
    }

    // method for handling error message
    _createError(message) {
        return new Error(
            `[Daendels] ${message}`
        );
    }

    // clearing the content inside daendels.log file
    _clearLog() {
        fs.writeFileSync(this.logFilePath, "", "utf-8");
    }

    // handle the key validation
    _validateKey(key) {
        if (typeof key !== "string") {
            throw this._createError(ERROR.INVALID_KEY_TYPE);
        }

        if (!key.trim()) {
            throw this._createError(ERROR.EMPTY_KEY);
        }
    }

    // handle the value validation
    _validateValue(value) {
        const valueType = typeof value;

        if (!ALLOWED_VALUE_TYPES.includes(valueType)) {
            throw this._createError (ERROR.INVALID_VALUE_TYPE);    
        }
        if (valueType === "string" && !value.trim()){
            throw this._createError (ERROR.EMPTY_VALUE);    
        }
    }

    // private method for validate BUILD 
    _validateBuild(key, value) { 
        this._validateKey(key);

        this._validateValue(value);
    }

    // private method for validate INSPECT 
    _validateInspect(key) { 
        this._validateKey(key);

        const collection = this._getCurrentCollection();

        if (!collection.has(key)) {
            throw this._createError (ERROR.KEY_NOT_FOUND(key));
        }
    }

    // private method for validate DEMOLISH 
    _validateDemolish(key) { 
        this._validateKey(key);

        const collection = this._getCurrentCollection();

        if (!collection.has(key)) {
            throw this._createError (ERROR.KEY_NOT_FOUND(key));
        }
    }
    
    // for get a collection
    _getCollection(
        namespace = this.currentNamespace,
        collection = this.currentCollection
    ) {
        const currentNamespace = this._getNamespace(namespace);
        
        if (!currentNamespace.has(collection)) {
            currentNamespace.set(collection, new Map());
        }

        return currentNamespace.get(collection);
    }

    // getting a namespace
    _getNamespace(name = "default") {
        if(!this.storage.has(name)) {
            this.storage.set(name, new Map());
        }
        return this.storage.get(name);
    }

    // for getting a current/newest collection
    _getCurrentCollection() {
        return this._getCollection(
            this.currentNamespace,
            this.currentCollection
        );
    }

    // make index 
    _createIndexStorage(namespace, collection, field) {
        if (!this.indexes.has(namespace)) {
            this.indexes.set(namespace, new Map());
        }

        const namespaceIndexes = this.indexes.get(namespace);

        if (!namespaceIndexes.has(collection)) {
            namespaceIndexes.set(collection, new Map());
        }

        const collectionIndexes = namespaceIndexes.get(collection);

        if (!collectionIndexes.has(field)) {
            collectionIndexes.set(field, new Map());
        }

        return collectionIndexes.get(field);
    }

    // Add a record key to the index
    _addToIndex(namespace, collection, field, key, value) {
        const index = this._createIndexStorage(
            namespace,
            collection,
            field
        );

        if (!index.has(value)) {
            index.set(value, new Set());
        }

        index.get(value).add(key);
    }

    //making sure the record can be indexed
    _isIndexableValue(value) {
        return (
            value !== null &&
            typeof value === "object" &&
            !Array.isArray(value)
        );
    }

    //return value type that is valid beside object
    _isValidIndexValue(value) {
        return (
            value === null ||
            ["string", "number", "boolean"].includes(typeof value)
        );
    }

    //get the data type that fit for index or not
    _getIndexedValue(value, field) {
        if (!this._isIndexableValue(value)) {
            return undefined;
        }

        if (!(field in value)) {
            return undefined;
        }
        return value[field];
    }

    // remove record from index
    _removeFromIndex(namespace, collection, field, key, value) {
        const namespaceIndexes = this.indexes.get(namespace);

        if (!namespaceIndexes) {
            return;
        }

        const collectionIndexes = namespaceIndexes.get(collection);

        if (!collectionIndexes) {
            return;
        }

        const index = collectionIndexes.get(field);

        if (!index) {
            return;
        }

        const keys = index.get(value);

        if (!keys) {
            return;
        }

        keys.delete(key);

        if (keys.size === 0) {
            index.delete(value);
        }
    }

    //for update the index
    _updateIndexesForRecord(namespace, collection, key, oldValue, newValue) {
        const namespaceIndexes = this.indexes.get(namespace);

        if (!namespaceIndexes) {
            return;
        }

        const collectionIndexes = namespaceIndexes.get(collection);

        if (!collectionIndexes) {
            return;
        }

        for (const field of collectionIndexes.keys()) {
            const oldFieldValue = this._getIndexedValue(oldValue, field);

            if (
                oldFieldValue !== undefined &&
                this._isValidIndexValue(oldFieldValue)
            ) {
                this._removeFromIndex(
                    namespace,
                    collection,
                    field,
                    key,
                    oldFieldValue
                );
            }
            const newFieldValue = this._getIndexedValue(newValue, field);

            if (
                newFieldValue !== undefined &&
                this._isValidIndexValue(newFieldValue)
            ) {
                this._addToIndex(
                    namespace,
                    collection,
                    field,
                    key,
                    newFieldValue
                );
            }
        }
    }

    // cloning the available indexes
    _cloneIndexes() {
        const clone = new Map();

        for (const [namespaceName, namespaceIndexes] of this.indexes) {
            const namespaceClone = new Map();

            for (const [collectionName, collectionIndexes] of namespaceIndexes) {
                const collectionClone = new Map();

                for (const [field, index] of collectionIndexes) {
                    const indexClone = new Map();

                    for (const [value, keys] of index) {
                        indexClone.set(
                            value,
                            new Set(keys)
                        );
                    }
                    collectionClone.set(field, indexClone);
                }
                namespaceClone.set(
                    collectionName,
                    collectionClone
                );
            }
            clone.set(
                namespaceName,
                namespaceClone
            );
        }
        return clone;
    }

    // for comparing input with data fol filtering
    _reconCompare(actual, operator, expected) {
        switch (operator) {
            case "=":
            case "==":
                return actual === expected;
            case "!=":
                return actual !== expected;
            case ">":
                return actual > expected;
            case "<":
                return actual < expected;
            case ">=":
                return actual >= expected;
            case "<=":
                return actual <= expected;
            default:
                throw this._createError(ERROR.INVALID_OPERATOR);
        }
    }

    // save a condition of the database before trnasaction begin
    _cloneStorage() {
        const clone = new Map();

        for (const [namespaceName, namespace] of this.storage) {
            const namespaceClone = new Map();

            for (const [collectionName, collection] of namespace) {
                namespaceClone.set(
                    collectionName,
                    new Map(collection)
                );
            }
            clone.set(namespaceName, namespaceClone);
        }
        return clone;;
    }

    // to save all changes made in transaction into log file permanently
    _flushTransactionLog() {
        for (const entry of this.transactionLog) {
            const logEntry = JSON.stringify(entry) + "\n";
            
            fs.appendFileSync(this.logFilePath, logEntry, "utf-8");
        }
    }

    // BUILD command (SET)
    build(key, value) {
        this._validateBuild(key, value);

        const collection = this._getCurrentCollection();

        const oldValue = collection.get(key);

        collection.set(key, value);

        this._updateIndexesForRecord(
            this.currentNamespace,
            this.currentCollection,
            key,
            oldValue, 
            value
        );
        
        this._appendOperation(
            ACTIONS.BUILD,
            this.currentNamespace,
            this.currentCollection,
            key, 
            value
        );
        return true;
    }

    // INSPECT command (GET)
    inspect(key) {
        this._validateInspect(key);

        const collection = this._getCurrentCollection();
        return collection.get(key);
    }

    // DEMOLISH command (DELETE)
    demolish(key) {
        this._validateDemolish(key);

        const collection = this._getCurrentCollection();
        const oldValue = collection.get(key);

        this._updateIndexesForRecord(
            this.currentNamespace,
            this.currentCollection,
            key,
            oldValue,
            undefined
        );

        this._appendOperation(
            ACTIONS.DEMOLISH,
            this.currentNamespace,
            this.currentCollection,
            key
        );

        collection.delete(key);
            
        return true;
    }

    // SURVEY command (LIST)
    survey() {
        const collection = this._getCurrentCollection();
        return Array.from(collection.entries());
    }

    // REPORT command (STATS)
    report() {
        // records
        const totalNamespaces = this.storage.size;
        let totalCollections = 0;

        for (const namespace of this.storage.values()) {
            totalCollections += namespace.size;
            
        }

        let totalRecords = 0;

        for (const namespace of this.storage.values()) {
            for (const collection of namespace.values()) {
                totalRecords += collection.size;
            }
        }

        const currentCollection = this._getCurrentCollection();
        
        // log file name
        const logFile = path.basename(this.logFilePath);
        // log file size
        const logSize = fs.statSync(this.logFilePath).size;
        // log entries
        const fileContent = fs.readFileSync(this.logFilePath, "utf-8");
        const lines = fileContent.split(/\r?\n/);

        let logEntries = 0;
        for (const line of lines) {
            if (!line.trim()) continue; // ignoring empty lines
            logEntries++;
        }

        return {
            database: "DaendelsDB",
            version: "0.9",
            engine: "In-Memory + Snapshot + Append Log",
            currentNamespace: this.currentNamespace,
            currentCollection: this.currentCollection,
            currentCollectionRecords: currentCollection.size,
            namespaces: totalNamespaces,
            collections: totalCollections,
            totalRecords,
            logFile,
            logSize,
            logEntries,
            status: "Operational",
        };
    }

    // SNAPSHOT command (SNAPSHOT)
    snapshot() {
        this._saveSnapshot();

        return true;
    }

    // COMPACT command (COMPACT LOG)
    compact() {
        this._saveSnapshot();

        this._clearLog();

        return true;
    }

    // USE COLLECTION (to let users use collection they want)
    useCollection(name) {
        this._validateKey(name);

        this._getCollection(this.currentNamespace, name);

        this.currentCollection = name;

        return true;
    }

    // CREATE COLLECTION (make a new collection only if its not exist yet)
    createCollection(name) {
        this._validateKey(name);

        const namespace = 
            this._getNamespace(this.currentNamespace);

        if (namespace.has(name)) {
            throw this._createError(ERROR.COLLECTION_EXISTS(name));
        }

        namespace.set(name, new Map());

        this._appendOperation(
            ACTIONS.CREATE_COLLECTION,
            this.currentNamespace,
            name
        );

        return true;
    }

    // HAS COLLECTION (check if the collection already exist or not)
    hasCollection(name) {
        this._validateKey(name);

        const namespace = this._getNamespace(this.currentNamespace);

        return namespace.has(name);
    }

    // DROP COLLECTION (for deleting a collection)
    dropCollection(name) {
        this._validateKey(name);

        const namespace = this._getNamespace(this.currentNamespace);

        if (!namespace.has(name)) {
            throw this._createError(ERROR.COLLECTION_NOT_FOUND(name));
        }

        if (name === this.currentCollection) {
            this.currentCollection = "default";
            this._getCollection();
        }

        this._appendOperation(
            ACTIONS.DROP_COLLECTION,
            this.currentNamespace,
            name
        );

        namespace.delete(name);

        return true;
    }

    // LIST COLLECTION (to show users all collection that's exist)
    listCollections() {
        const namespace = this._getNamespace(this.currentNamespace);
        return Array.from(namespace.keys());
    }

    //USE NAMESPACE (to let the user choose namespaces they want)
    useNamespace(name) {
        this._validateKey(name);

        this._getNamespace(name);

        this.currentNamespace = name;

        return true;
    }

    // LIST NAMESPACE (to show users all namespaces that's exist)
    listNamespaces() {
        return Array.from(this.storage.keys());
    }

    // RECON command (FILTER)
    recon(key, operator, expectedValue) {
        const collection = this._getCurrentCollection();

        return Array.from(collection.entries())
            .filter(([entryKey, entryValue]) => {
                if (entryKey !== key) {
                    return false;
                }

                return this._reconCompare(
                    entryValue, 
                    operator, 
                    expectedValue
                );
            }
        );
    }

    // FIND command (Prefix search)
    find(prefix) {
        this._validateKey(prefix);

        const results = [];

        for (const [namespaceName, namespace] of this.storage.entries()) {
            for (const [collectionName, collection] of namespace.entries()) {
                for (const [key, value] of collection.entries()) {
                    if (key.startsWith(prefix)) {
                        results.push({
                            namespace: namespaceName,
                            collection: collectionName,
                            key, 
                            value,
                        });
                    }
                }
            }
        }
        return results;
    }

    // BEGIN TRANSACTION (to start a transaction)
    beginTransaction() {
        if (this.transactionSnapshot !== null) {
            throw this._createError(ERROR.TRANSACTION_ACTIVE);
        }

        this.transactionSnapshot = {
            snapshot: this._cloneStorage(),
            indexes: this._cloneIndexes(),
            currentNamespace: this.currentNamespace,
            currentCollection: this.currentCollection,
        };
        return true;
    }

    // COMMIT TRANSACTION (save transaction changes into database)
    commitTransaction() {
        if (this.transactionSnapshot === null) {
            throw this._createError(ERROR.NO_TRANSACTION);
        }
        this._flushTransactionLog();

        this.transactionSnapshot = null;
        this.transactionLog = [];

        return true;
    }

    // ROLLBACK (rewind to last state of the database)
    rollback() {
        if (this.transactionSnapshot === null) {
            throw this._createError(ERROR.NO_TRANSACTION);
        }
        this.storage = this.transactionSnapshot.snapshot;

        this.indexes = this.transactionSnapshot.indexes;

        this.currentNamespace = 
            this.transactionSnapshot.currentNamespace;

        this.currentCollection = 
            this.transactionSnapshot.currentCollection;

        this.transactionSnapshot = null;
        this.transactionLog = [];
        
        return true;
    }

    // CREATE INDEX
    createIndex(field) {
        this._validateKey(field);

        const collection = this._getCurrentCollection();

        const namespaceIndexes = this.indexes.get(this.currentNamespace);

        if (namespaceIndexes) {
            const collectionIndexes = namespaceIndexes.get(this.currentCollection);
            
            if (collectionIndexes && collectionIndexes.has(field)) {
                throw this._createError(
                    ERROR.INDEX_EXISTS(field)
                );
            }
        }

        this._createIndexStorage(
            this.currentNamespace,
            this.currentCollection,
            field
        );

        for (const [key, value] of collection.entries()) {
            const fieldValue = this._getIndexedValue(value, field);

            if (fieldValue === undefined) {
                continue;
            }

            if (!this._isValidIndexValue(fieldValue)) {
                continue;
            }

            this._addToIndex(
                this.currentNamespace,
                this.currentCollection,
                field,
                key,
                fieldValue
            );
        }

        this._appendOperation(
            ACTIONS.CREATE_INDEX,
            this.currentNamespace,
            this.currentCollection,
            field
        );

        return true;
    }

    // FIND record by index
    findByIndex(field, value) {
        this._validateKey(field);

        const namespaceIndexes = this.indexes.get(this.currentNamespace);

        if (!namespaceIndexes) {
            throw this._createError(
                ERROR.INDEX_NOT_FOUND(field)
            );
        }

        const collectionIndexes = namespaceIndexes.get(this.currentCollection);

        if (!collectionIndexes) {
            throw this._createError(
                ERROR.INDEX_NOT_FOUND(field)
            );
        }

        const index = collectionIndexes.get(field);

        if (!index) {
            throw this._createError(
                ERROR.INDEX_NOT_FOUND(field)
            );
        }

        const keys = index.get(value);

        if (!keys) {
            return [];
        }

        const collection = this._getCurrentCollection();
        const results = [];

        for (const key of keys) {
            results.push([
                key,
                collection.get(key)
            ]);
        }
        return results;
    }

    // DROP INDEX
    dropIndex(field) {
        this._validateKey(field);

        const namespaceIndexes = this.indexes.get(this.currentNamespace);

        if (!namespaceIndexes) {
            throw this._createError(
                ERROR.INDEX_NOT_FOUND(field)
            );
        }

        const collectionIndexes = namespaceIndexes.get(this.currentCollection);

        if (!collectionIndexes) {
            throw this._createError(
                ERROR.INDEX_NOT_FOUND(field)
            );
        }

        if (!collectionIndexes.has(field)) {
            throw this._createError(
                ERROR.INDEX_NOT_FOUND(field)
            );
        }

        this._appendOperation(
            ACTIONS.DROP_INDEX,
            this.currentNamespace,
            this.currentCollection,
            field
        );

        collectionIndexes.delete(field);

        return true;
    }
}
module.exports = DaendelsDB;