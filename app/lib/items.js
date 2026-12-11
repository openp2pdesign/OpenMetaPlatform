// The product's item kinds (defineProduct's `items`, lib/define_product.js),
// resolved against the project schema once the product's fields are in it
// (lib/product.js): where each kind's array is, its id field, its counter,
// and its items' schema. Used by the item operations (server/lib/items.js)
// and the client helpers.

// kind -> {
//   kind, path, parent, id, counter, numberField, label, name,
//   chain: the array fields from the project down (['processes', 'activities']),
//   schemaKey: the array in the project schema ('processes.$.activities'),
//   schema: the items' SimpleSchema, fields: the items' top-level fields
// }
export const resolveItems = function(items, ProjectSchema) {
    const resolved = {};
    Object.keys(items || {}).forEach(function(kind) {
        const item = items[kind];
        const parent = item.parent ? items[item.parent] : null;
        const chain = parent ? [parent.path, item.path] : [item.path];
        const schemaKey = chain.join('.$.');
        const where = 'defineProduct (items.' + kind + '): ';
        const definition = ProjectSchema.schema(schemaKey);
        if (!definition || ProjectSchema.getQuickTypeForKey(schemaKey) !== 'objectArray') {
            throw new Error(where + schemaKey + ' is not an array of objects in the project schema');
        }
        // The items' schema: the SimpleSchema the product gave as the type of
        // its items (getObjectSchema fails on a nested array in
        // simple-schema 2.0.0), or else the subschema of their keys
        const itemType = (ProjectSchema.schema(schemaKey + '.$') || {}).type;
        const given = itemType && itemType.definitions && itemType.definitions[0] && itemType.definitions[0].type;
        const schema = given && typeof given.objectKeys === 'function' ? given : ProjectSchema.getObjectSchema(schemaKey + '.$');
        const fields = schema.objectKeys();
        const id = item.id || 'id';
        if (!fields.includes(id)) {
            throw new Error(where + 'its items have no "' + id + '" field');
        }
        if (item.numberField && !fields.includes(item.numberField)) {
            throw new Error(where + 'its items have no "' + item.numberField + '" field (numberField)');
        }
        if (item.label && !fields.includes(item.label)) {
            throw new Error(where + 'its items have no "' + item.label + '" field (label)');
        }
        resolved[kind] = Object.freeze({
            kind: kind,
            path: item.path,
            parent: item.parent || null,
            parentId: parent ? (parent.id || 'id') : null,
            id: id,
            counter: item.counter || null,
            numberField: item.numberField || null,
            label: item.label || null,
            name: item.name || kind,
            chain: chain,
            schemaKey: schemaKey,
            schema: schema,
            fields: fields
        });
    });
    return Object.freeze(resolved);
};
