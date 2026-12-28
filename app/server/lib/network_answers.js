// Reads the answers of the analysis service, with the real ids in place of the
// codes. Every key is copied by name, so nothing unexpected gets to the
// browser. An answer that is not as it should be, or that has a code of nobody,
// throws a plain Error: the callers never show or log it.
const need = function(isRight) {
    if (!isRight) throw new Error('wrong answer');
};
const text = function(value) {
    need(typeof value === 'string');
    return value;
};
// A measure: null for someone without edges
const number = function(value) {
    need(value === null || Number.isFinite(value));
    return value;
};
const list = function(value) {
    need(Array.isArray(value));
    return value;
};
const entries = function(value) {
    need(value !== null && typeof value === 'object' && !Array.isArray(value));
    return Object.entries(value);
};

// people: Map of code -> id (server/lib/actions.js)
const idIn = people => function(code) {
    need(people.has(code));
    return people.get(code);
};

const madeWith = value => Object.fromEntries(entries(value).map(([name, version]) => [name, text(version)]));

const readEdge = function(edge, idOf) {
    // The id ends with the code of the target: answered/<action>/person:<code>
    const end = '/person:' + text(edge.target);
    need(text(edge.id).endsWith(end));
    need(typeof edge.directed === 'boolean');
    return {
        id: edge.id.slice(0, -end.length) + '/person:' + idOf(edge.target),
        source: idOf(edge.source),
        target: idOf(edge.target),
        directed: edge.directed,
        network: text(edge.network),
        interaction: text(edge.interaction),
        date: text(edge.date)
    };
};

const readValues = (values, measures) => Object.fromEntries(entries(values).map(function([name, value]) {
    need(measures.includes(name));
    return [name, number(value)];
}));

const readMeasures = function(found, asked, idOf) {
    need(list(found.periods).length === asked.periods.length);
    return {
        periods: found.periods.map((period, index) => ({
            from: asked.periods[index].from,
            to: asked.periods[index].to,
            parts: number(period.parts),
            people: Object.fromEntries(entries(period.people).map(([code, values]) => [idOf(code), readValues(values, asked.measures)]))
        })),
        highest: readValues(found.highest, asked.measures)
    };
};

// The answer about a network; asked: the options (server/lib/network_options.js)
export const readNetworkAnswer = function(answer, asked, people) {
    const idOf = idIn(people);
    return {
        nodes: list(answer.nodes).map(node => ({ id: idOf(node.id) })),
        edges: list(answer.edges).map(edge => readEdge(edge, idOf)),
        measures: Object.fromEntries(asked.networks.map(network => [network, readMeasures(answer.measures[network], asked, idOf)])),
        made_with: madeWith(answer.made_with),
        cite: text(answer.cite)
    };
};

export const readSimilarAnswer = function(answer, people) {
    const idOf = idIn(people);
    return {
        people: Object.fromEntries(entries(answer.people).map(([code, value]) => [idOf(code), number(value)])),
        made_with: madeWith(answer.made_with),
        cite: text(answer.cite)
    };
};
