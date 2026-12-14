export function pickPublicFields(catalog, operationKey, fieldNames, record) {
  const operation = catalog.endpoints.find(endpoint => endpoint.key === operationKey);
  if (!operation || operation.method !== "get") throw new Error("Expected a catalog GET operation.");
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new Error("Expected one response object.");
  }
  const fields = [];
  for (const name of fieldNames) {
    if (!operation.fields.includes(name) || !Object.hasOwn(record, name)) {
      throw new Error("Approved field missing from the schema or response.");
    }
    const value = record[name];
    if (value !== null && !["string", "boolean", "number"].includes(typeof value)) {
      throw new Error("Expected a scalar public field.");
    }
    fields.push([name, value]);
  }
  return Object.fromEntries(fields);
}
