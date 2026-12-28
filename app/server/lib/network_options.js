// The options of the network methods (server/network_methods.js), checked and
// written always in the same way: the same options in another order are the
// same options. The names are those of the analysis service.
const NETWORKS = ['discussions', 'changes'];
const MEASURES = ['degree', 'in_degree', 'out_degree', 'betweenness', 'pagerank', 'closeness', 'eigenvector', 'community'];
const RESOLUTION = { least: 0.1, most: 10 };
// A year of weeks is 52
const MAX_PERIODS = 60;

const invalid = reason => new Meteor.Error('invalid-options', reason);

const isObject = value => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

const readObject = function(value, keys, name) {
    if (value === undefined || value === null) return {};
    if (!isObject(value) || Object.keys(value).some(key => !keys.includes(key))) {
        throw invalid(name + ' can only have: ' + keys.join(', ') + '.');
    }
    return value;
};

// Some of these names, in the order of the names; without a value, all of them
const readNames = function(value, names, name) {
    if (value === undefined) return names;
    if (!Array.isArray(value) || !value.length || value.some(each => !names.includes(each))) {
        throw invalid(name + ' should be a list with one or more of: ' + names.join(', ') + '.');
    }
    return names.filter(each => value.includes(each));
};

// A day as 2026-03-31, or null for no start or no end
const readDay = function(value) {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string' && /^(19|2\d)\d\d-\d\d-\d\d$/.test(value)) {
        const day = new Date(value + 'T00:00:00Z');
        if (!isNaN(day) && day.toISOString().slice(0, 10) === value) return value;
    }
    throw invalid('Write the days of a period as 2026-03-31.');
};

const readPeriod = function(value) {
    const period = readObject(value, ['from', 'to'], 'A period');
    const from = readDay(period.from);
    const to = readDay(period.to);
    if (from && to && from > to) throw invalid('A period starts after its end.');
    return { from: from, to: to };
};

// The options of projectNetwork: { edges, asked }, where asked is what the
// service calculates. edges only says what the browser receives.
export const readNetworkOptions = function(value) {
    const options = readObject(value, ['networks', 'measures', 'resolution', 'periods', 'edges'], 'The options');
    const { resolution = 1, periods = [{}], edges = true } = options;
    if (typeof edges !== 'boolean') throw invalid('edges should be true or false.');
    if (typeof resolution !== 'number' || !(resolution >= RESOLUTION.least && resolution <= RESOLUTION.most)) {
        throw invalid('resolution should be a number from ' + RESOLUTION.least + ' to ' + RESOLUTION.most + '.');
    }
    if (!Array.isArray(periods) || !periods.length || periods.length > MAX_PERIODS) {
        throw invalid('periods should be a list of 1 to ' + MAX_PERIODS + ' periods.');
    }
    const measures = readNames(options.measures, MEASURES, 'measures');
    return {
        edges: edges,
        asked: {
            networks: readNames(options.networks, NETWORKS, 'networks'),
            measures: measures,
            // Only the communities use it
            resolution: measures.includes('community') ? resolution : 1,
            periods: periods.map(readPeriod)
        }
    };
};

// The options of similarToMe: { network, period }. There is no person in them:
// everyone can ask only about themselves.
export const readSimilarOptions = function(value) {
    const options = readObject(value, ['network', 'period'], 'The options');
    if (!NETWORKS.includes(options.network)) throw invalid('network should be one of: ' + NETWORKS.join(', ') + '.');
    return { network: options.network, period: readPeriod(options.period) };
};
