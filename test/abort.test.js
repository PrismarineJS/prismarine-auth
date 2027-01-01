/* eslint-env mocha */
const chai = require('chai')
const chaiAsPromised = require('chai-as-promised')
chai.use(chaiAsPromised)
const { expect } = chai

const { Authflow, Titles } = require('../')

function createMemoryCacheFactory () {
  const stores = {}
  return ({ cacheName }) => {
    stores[cacheName] = stores[cacheName] || {}
    return {
      async reset () {
        stores[cacheName] = {}
      },
      async getCached () {
        return stores[cacheName]
      },
      async setCached (value) {
        stores[cacheName] = value
      },
      async setCachedPartial (value) {
        stores[cacheName] = { ...stores[cacheName], ...value }
      }
    }
  }
}

describe('abort signal support', function () {
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('rejects immediately when passed an already-aborted signal', async () => {
    const controller = new AbortController()
    controller.abort()
    let fetchCalls = 0
    global.fetch = async () => {
      fetchCalls += 1
      throw new Error('fetch should not be called when signal is already aborted')
    }

    const flow = new Authflow('abort-pre', createMemoryCacheFactory(), {
      flow: 'live',
      authTitle: Titles.MinecraftNintendoSwitch,
      signal: controller.signal
    })

    let caught = null
    try {
      await flow.getXboxToken()
    } catch (err) {
      caught = err
    }
    expect(caught).to.be.instanceOf(Error)
    expect(caught.name).to.equal('AbortError')
    expect(fetchCalls).to.equal(0)
  })

  it('cancels live device-code polling immediately on abort without retrying', async () => {
    const controller = new AbortController()
    let deviceCodeRequests = 0
    global.fetch = async (url) => {
      if (String(url).includes('oauth20_connect.srf')) {
        deviceCodeRequests += 1
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: {
            get (name) {
              if (name.toLowerCase() === 'content-type') return 'application/json'
              return null
            }
          },
          async text () {
            return JSON.stringify({
              user_code: 'ABCD-1234',
              device_code: 'dev-code-1',
              verification_uri: 'https://microsoft.com/link',
              expires_in: 300,
              interval: 60
            })
          }
        }
      }
      throw new Error('token polling should be cancelled before interval elapses')
    }

    const startedAt = Date.now()
    const flow = new Authflow(
      'abort-live-poll',
      createMemoryCacheFactory(),
      {
        flow: 'live',
        authTitle: Titles.MinecraftNintendoSwitch,
        signal: controller.signal
      },
      () => {
        setTimeout(() => controller.abort(), 15)
      }
    )

    let caught = null
    try {
      await flow.getXboxToken()
    } catch (err) {
      caught = err
    }
    const elapsed = Date.now() - startedAt
    expect(caught).to.be.instanceOf(Error)
    expect(caught.name).to.equal('AbortError')
    expect(flow.msa.polling).to.equal(false)
    expect(deviceCodeRequests).to.equal(1)
    expect(elapsed).to.be.lessThan(500)
  })

  it('sets deviceCodeRequest.cancel and rejects pending MSAL device-code flow on abort', async () => {
    const controller = new AbortController()
    const flow = new Authflow(
      'abort-msal-poll',
      createMemoryCacheFactory(),
      {
        flow: 'msal',
        authTitle: '00000000-0000-0000-0000-000000000000',
        signal: controller.signal
      },
      () => {
        setTimeout(() => controller.abort(), 15)
      }
    )

    let capturedRequest = null
    flow.msa.msalApp.acquireTokenByDeviceCode = (req) => {
      capturedRequest = req
      req.deviceCodeCallback({
        userCode: 'EFGH-5678',
        verificationUri: 'https://microsoft.com/devicelogin',
        message: 'Sign in test'
      })
      return new Promise(() => {})
    }

    let caught = null
    try {
      await flow.getMsaToken()
    } catch (err) {
      caught = err
    }
    expect(caught).to.be.instanceOf(Error)
    expect(caught.name).to.equal('AbortError')
    expect(capturedRequest).to.not.equal(null)
    expect(capturedRequest.cancel).to.equal(true)
  })
})
