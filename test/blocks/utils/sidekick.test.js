import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { getConfig, sidekickListener } from '../../../edsdme/blocks/utils/utils.js';

const locales = { '': {}, apac: {}, na: {}, latam: {} };

describe('Sidekick actions', () => {
  let fetchStub;
  let handlers;
  let originalIMS;
  let originalPath;
  let originalEnv;

  beforeEach(async () => {
    originalIMS = window.adobeIMS;
    originalPath = window.location.pathname;
    originalEnv = getConfig().env;
    window.adobeIMS = {
      isSignedInUser: () => true,
      getAccessToken: () => ({ token: 'test-token' }),
    };
    document.body.innerHTML = '<header></header><aem-sidekick></aem-sidekick>';
    handlers = {};
    sinon.stub(document.querySelector('aem-sidekick'), 'addEventListener').callsFake((name, handler) => {
      handlers[name] = handler;
    });
    getConfig().env = { name: 'stage' };
    fetchStub = sinon.stub(window, 'fetch').resolves({
      ok: true,
      json: async () => ({ successfulIds: ['card-url: card-id'], errors: [] }),
    });
    await sidekickListener(locales);
  });

  afterEach(() => {
    sinon.restore();
    window.adobeIMS = originalIMS;
    getConfig().env = originalEnv;
    window.history.replaceState({}, '', originalPath);
    document.body.innerHTML = '';
  });

  const runAction = async (event) => {
    const pending = handlers[`custom:${event}`]();
    let result;
    do {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => { window.setTimeout(resolve, 0); });
      result = [...document.querySelectorAll('sp-toast')].pop();
    } while (result.textContent.startsWith('Starting the'));
    const outcome = { text: result.textContent, variant: result.variant };
    result.dispatchEvent(new Event('close'));
    await pending;
    return outcome;
  };

  [
    { event: 'unpublishfromallsites', path: '/channelpartners/card', allSites: true },
    ...['', '/apac', '/na', '/latam', '/de'].map((prefix) => ({ event: 'unpublishfromcurrentsite', path: `${prefix}/channelpartners/card`, allSites: false })),
  ].forEach(({ event, path, allSites }) => {
    it(`sends the correct payload for ${event} on ${path}`, async () => {
      window.history.replaceState({}, '', path);
      const result = await runAction(event);
      expect(fetchStub.callCount).to.equal(1);
      const [url, options] = fetchStub.firstCall.args;
      expect(url.href).to.equal('https://io-partners-tooling.stage.adobe.com/api/v1/web/dx-partners-runtime-tooling/unpublish-cards-from-caas');
      expect(options.method).to.equal('POST');
      expect(options.headers.get('Authorization')).to.equal('test-token');
      expect(JSON.parse(options.body)).to.deep.equal({ cardPath: path, allSites });
      expect(result.variant).to.equal('positive');
      expect(result.text).to.include('card-url: card-id');
    });
  });

  it('uses the production tooling domain in production', async () => {
    getConfig().env.name = 'prod';
    await runAction('unpublishfromallsites');
    expect(fetchStub.firstCall.args[0].origin).to.equal('https://io-partners-tooling.adobe.com');
  });

  it('surfaces HTTP failures without reporting success', async () => {
    sinon.stub(console, 'error');
    fetchStub.resolves({ ok: false, status: 403, text: async () => 'Forbidden' });
    const result = await runAction('unpublishfromcurrentsite');
    expect(result.variant).to.equal('negative');
    expect(result.text).to.include('CaaS unpublishing failed: Forbidden');
  });

  [
    { successfulIds: [], variant: 'negative' },
    { successfulIds: ['card-id'], variant: 'info' },
  ].forEach(({ successfulIds, variant }) => {
    it(`reports runtime errors as ${variant}`, async () => {
      fetchStub.resolves({
        ok: true,
        json: async () => ({ successfulIds, errors: ['Unable to remove card'] }),
      });
      const result = await runAction('unpublishfromcurrentsite');
      expect(result.variant).to.equal(variant);
      expect(result.text).to.include('Unable to remove card');
    });
  });

  it('surfaces network failures', async () => {
    sinon.stub(console, 'error');
    fetchStub.rejects(new Error('Network unavailable'));
    const result = await runAction('unpublishfromcurrentsite');
    expect(result.variant).to.equal('negative');
    expect(result.text).to.include('Network unavailable');
  });

  it('does not call the runtime when signed out', async () => {
    window.adobeIMS.isSignedInUser = () => false;
    const clock = sinon.useFakeTimers();
    await handlers['custom:unpublishfromcurrentsite']();
    expect(fetchStub.called).to.equal(false);
    expect(document.querySelector('sp-toast').textContent).to.include('not logged in');
    clock.restore();
  });

  describe('preview to all sites', () => {
    const jobUrl = 'https://admin.hlx.page/job/adobecom/da-dme-partners/main/preview/job-1';
    let responses;

    beforeEach(() => {
      responses = {
        'https://admin.hlx.page/preview/adobecom/da-dme-partners/main/*': () => Response.json({ job: { topic: 'preview', name: 'job-1' } }, { status: 202 }),
        [jobUrl]: () => Response.json({ state: 'stopped' }),
        [`${jobUrl}/details`]: () => Response.json({
          data: {
            resources: [
              { path: '/page', status: 200 },
              { path: '/apac/page', status: 304 },
              { path: '/na/page', status: 404 },
            ],
          },
        }),
      };
      fetchStub.callsFake(async (url) => {
        if (!responses[url]) throw new Error(`Unexpected request: ${url}`);
        return responses[url]();
      });
    });

    it('lists the previewed pages from the job details', async () => {
      const result = await runAction('previewtoallsites');
      expect(result.text).to.include('Preview Successful');
      expect(result.text).to.include('https://main--da-dme-partners--adobecom.aem.page/page');
      expect(result.text).to.include('https://main--da-dme-partners--adobecom.aem.page/apac/page');
      expect(result.text).to.not.include('/na/page');
      expect(result.variant).to.equal('positive');
    });

    it('reports the status when job details return a non-JSON error page', async () => {
      sinon.stub(console, 'error');
      responses[`${jobUrl}/details`] = () => new Response('<?xml version="1.0"?>', { status: 400 });
      const result = await runAction('previewtoallsites');
      expect(result.variant).to.equal('negative');
      expect(result.text).to.equal('Unexpected error: Job request failed with status 400');
    });

    it('reports the X-Error header when job polling fails', async () => {
      sinon.stub(console, 'error');
      responses[jobUrl] = () => new Response('', { status: 401, headers: { 'X-Error': '[admin] not authenticated' } });
      const result = await runAction('previewtoallsites');
      expect(result.variant).to.equal('negative');
      expect(result.text).to.equal('Unexpected error: [admin] not authenticated');
      expect(fetchStub.args.filter(([url]) => url === jobUrl).length).to.equal(1);
    });

    describe('transient job request failures', () => {
      beforeEach(() => {
        const { setTimeout } = window;
        sinon.stub(window, 'setTimeout').callsFake((fn) => setTimeout(fn, 0));
      });

      [
        { request: 'polling', path: '', body: '{}', status: 429 },
        { request: 'polling', path: '', body: '', status: 503 },
        { request: 'details', path: '/details', body: '{}', status: 429 },
        { request: 'details', path: '/details', body: '', status: 503 },
      ].forEach(({ request, path, body, status }) => {
        it(`recovers from a ${status} with body "${body}" on job ${request}`, async () => {
          const url = `${jobUrl}${path}`;
          const succeed = responses[url];
          responses[url] = () => {
            responses[url] = succeed;
            return new Response(body, { status });
          };
          const result = await runAction('previewtoallsites');
          expect(result.variant).to.equal('positive');
          expect(result.text).to.include('https://main--da-dme-partners--adobecom.aem.page/page');
        });
      });

      it('reports the error once retries are exhausted', async () => {
        sinon.stub(console, 'error');
        let calls = 0;
        responses[jobUrl] = () => {
          calls += 1;
          return new Response('{}', { status: 429 });
        };
        const result = await runAction('previewtoallsites');
        expect(calls).to.equal(6);
        expect(result.variant).to.equal('negative');
        expect(result.text).to.equal('Unexpected error: Job request failed with status 429');
      });
    });
  });
});
