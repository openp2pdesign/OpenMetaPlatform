// Asks the analysis service (analysis/README.md) for a calculation. The only
// file that knows its address and its errors. The app must always work without
// it: whatever goes wrong, askAnalysisService throws one of the errors made by
// noNetwork, after a little more than a minute at most.
//
// ANALYSIS_URL is the address: docker-compose.yml sets it; for `meteor run`,
// see analysis/README.md. Without it, the service is "not there".

// A little more than the 60 seconds of the service, to receive its 503
const MAX_WAIT_MS = 65 * 1000;

const REASONS = {
    'not-there': 'The networks are not available now.',
    'too-long': 'This takes too long now. Try again later.',
    'too-large': 'This project is too large to calculate its network.'
};

// The one error of the networks. details.why says the reason, for the view
export const noNetwork = why => new Meteor.Error('no-network', REASONS[why], { why: why });

// The log has only the reason and the status: never an id, a code, or the text
// of an error of the service or of a library
const failed = function(why, status) {
    console.log('Analysis service: ' + why + (status ? ' (' + status + ')' : ''));
    return noNetwork(why);
};

const WHY_OF_STATUS = { 413: 'too-large', 503: 'too-long' };

// kind: 'network' or 'similar'. read(answer) checks the answer and returns what
// the caller needs; if it throws, the answer is wrong, as if there was no
// service.
export const askAnalysisService = async function(kind, request, read) {
    const address = (process.env.ANALYSIS_URL || '').trim().replace(/\/+$/, '');
    if (!address) throw noNetwork('not-there');
    let response, answer;
    try {
        response = await fetch(address + '/v1/' + kind, {
            method: 'POST',
            // A connection of its own: one kept from before could be closed by
            // the service at the same moment
            headers: { 'Content-Type': 'application/json', 'Connection': 'close' },
            body: JSON.stringify(request),
            redirect: 'error',
            signal: AbortSignal.timeout(MAX_WAIT_MS)
        });
        if (response.status === 200) {
            answer = await response.json();
        } else if (response.body) {
            await response.body.cancel();
        }
    } catch (error) {
        throw failed(error && error.name === 'TimeoutError' ? 'too-long' : 'not-there');
    }
    if (response.status !== 200) throw failed(WHY_OF_STATUS[response.status] || 'not-there', response.status);
    try {
        return read(answer);
    } catch (error) {
        throw failed('not-there', 'wrong answer');
    }
};
