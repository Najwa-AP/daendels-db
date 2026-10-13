const WARNING = {

    CORRUPTED_LOG: (line) =>
        `[Daendels] Corrupted log entry ignored: ${line}`,
    NO_MATCHING_RECORDS: (prefix) =>
        `[Daendels] No records found with prefix ${prefix}.`,
    INDEX_NO_MATCHING_RECORDS: (field, value) =>
        `[Daendels] No records found for index '${field}' with value '${value}'.`,
};

module.exports = WARNING;