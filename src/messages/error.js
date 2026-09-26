const ERROR = {
    EMPTY_KEY: 
        "Key must not be empty.",
    EMPTY_VALUE:
        "Value must not be empty.",
    INVALID_KEY_TYPE:
        "Key type must be string.",
    INVALID_VALUE_TYPE:
        "Unsupported value type.",
    KEY_NOT_FOUND: (key) => 
        `Key '${key}' not found along the post road.`,
    UNKNOWN_COMMAND:
        "Unknown command.",
    INVALID_ARGUMENT:
        "Invalid command arguments.",
    INVALID_OPERATOR:
        "Invalid operator arguments.",
    COLLECTION_EXISTS: (name) =>
        `Collection '${name}' already exists.`,
    COLLECTION_NOT_FOUND: (name) =>
        `Collection '${name}' not found.`,
    TRANSACTION_ACTIVE:
        "A transaction is already active.",
    NO_TRANSACTION:
        "No active transaction.",
    INDEX_NOT_FOUND: (field) =>
        `Index for field '${field}' not found.`,
    INDEX_EXISTS: (field) => 
        `Index for fielsd '${field} already exists.`,
};

module.exports = ERROR